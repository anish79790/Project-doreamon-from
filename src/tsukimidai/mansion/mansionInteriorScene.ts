import * as THREE from 'three';
import { ColliderBox } from '../config';
import {
  GAME_CONFIG,
  HOUSE4_WALL_SWITCH_CONFIGS,
  QualityTier,
  SurfaceTag,
  TimeOfDayPhase,
} from '../../config/gameConfig';
import { NAMES } from '../../config/names';
import { audioEngine } from '../../systems/audioEngine';
import { gameEventBus } from '../../systems/eventBus';
import { attractorManager } from '../../systems/attractorSystem';
import { Interactable } from '../../systems/interactable';
import {
  InteractableSummary,
  PropInteractionManager,
} from '../../systems/propInteractionSystem';
import type { CreatureMessItem, CreaturePropWorldHooks } from '../../systems/creatureBehaviors';
import {
  SwitchValidationResult,
  SwitchValidationStatus,
} from '../nobitaHouse/nobitaInteriorScene';
import {
  BuildingNavGrid,
  DoorAuditDef,
  NavAuditReport,
  NavFloorRect,
  RoomAuditDef,
} from '../../systems/navGrid';
import {
  addDoorFrameTrim,
  addWallTrimRuns,
  applyAnimeCelShadingToSubtree,
} from '../shared/animeCelShading';
import { batchStaticSubtree } from '../shared/staticSceneBatcher';
import {
  buildRecessedWindow,
  InteriorExteriorVista,
  VISTA_LIGHTING_PRESETS,
} from '../shared/interiorExteriorVista';
import {
  buildCreamLShapedSofa,
  buildDetailedKitchenCounter,
  buildPaneledWardrobe,
  buildSculptedBookshelfWithBooks,
  buildSculptedDoubleBed,
  buildShizukaStudyDesk,
  buildSlattedDeliveryCrate,
} from '../shared/detailedHouseProps';
import { SecurityAlertSnapshot, SecurityCameraSystem } from '../../systems/securityCameraSystem';
import { House4LoreNotesPropSet } from '../../story/loreNoteProps';
import { createMansionTextures, MansionTextureSet } from './mansionTextures';

// ============================================================================
// Canonical 24.0 m x 16.0 m Blueprint Constants for Suneo Honekawa's Residence
// Matches Reference Sheet Panel B (1. Ground Floor, 2. First Floor, 3. Basement) & Panel E:
//   Main Footprint: x: 0.0 .. 24.0 (24.0 m Wide), z: 0.0 .. 16.0 (16.0 m Deep)
//   South (+Z = 16.0) = Front Street / Main Entrance Double Doors / Garage Shutter / 2F Balcony
//   North (-Z = 0.0)  = Rear Garden (Tatami, Rear Dining, Kitchen, Washroom, Bathroom)
//   Levels: Basement (-2.85 m), 1F (0.25 m, 3.2 m ceiling), 2F (3.45 m, 3.0 m ceiling)
// ============================================================================
const W_MANSION = 24.0;
const D_MANSION = 16.0;

const Y_BASEMENT = -2.85;
const Y_1F = 0.25;
const Y_2F = 3.45;

// Main Grand Atrium Staircase (1F Entrance Hall z=13.8 -> North up to 2F Gallery z=10.2, x: 12.55..13.95)
const STAIR_MAIN_MIN_X = 12.55;
const STAIR_MAIN_MAX_X = 13.95;
const STAIR_MAIN_START_Z = 13.8;
const STAIR_MAIN_END_Z = 10.2;

// Basement Staircase (1F Stairwell x: 14.7..16.3, descends South top z=8.15 -> bot z=11.65)
const STAIR_BASE_MIN_X = 14.7;
const STAIR_BASE_MAX_X = 16.3;
const STAIR_BASE_TOP_Z = 8.15;
const STAIR_BASE_BOT_Z = 11.65;

interface RoomLightAnchor {
  id: string;
  label: string;
  pos: THREE.Vector3;
  color: number;
  dayIntensity: number;
  nightIntensity: number;
  distance: number;
  isOn: boolean;
  bulbMat: THREE.MeshStandardMaterial;
  shadeMat: THREE.MeshStandardMaterial;
  poolMat: THREE.MeshBasicMaterial;
}

interface WallSwitchEntry {
  id: string;
  roomId: string;
  wallId: string;
  lampId: string;
  label: string;
  floor: '1F' | '2F' | 'BASEMENT';
  worldPos: THREE.Vector3;
  normal: THREE.Vector3;
  plateObj: THREE.Group;
  rocker: THREE.Mesh;
  validationStatus: SwitchValidationStatus;
  wallDistM: number;
}

interface AnimatedDoor {
  id: string;
  label: string;
  floor: '1F' | '2F' | 'BASEMENT';
  pivot: THREE.Group;
  center: THREE.Vector3;
  closedYaw: number;
  openYaw: number;
  isOpen: boolean;
  lerp: number;
  lockedKeyId?: string;
  locked: boolean;
  colliderIndex: number;
  closedBox: ColliderBox;
}

interface CollectiblePartMesh {
  id: string;
  label: string;
  room: string;
  mesh: THREE.Group;
  pos: THREE.Vector3;
  collected: boolean;
  unlocked: () => boolean;
}

interface WindowBaySpec {
  id: string;
  s: number;
  e: number;
  sillY: number;
  headY: number;
  curtainColor: number | null;
  panesX?: number;
  panesY?: number;
  sunbeam?: boolean;
}

export interface MansionInteriorBuildOptions {
  quality?: QualityTier;
  timeOfDay?: TimeOfDayPhase;
  alreadyCollectedParts?: Set<string>;
  collectedLoreNotes?: Set<string>;
  savedState?: {
    propStates?: Record<string, boolean>;
    unlockedProps?: Record<string, boolean>;
    keysOwned?: string[];
    bookshelfOpen?: boolean;
    vaultOpen?: boolean;
    dumbwaiterFloor?: '1F' | '2F';
    securityState?: {
      camerasDisabledSec: number;
      lasersDisabledSec: number;
      disabledJunctions?: Record<string, number>;
      alarmsTriggered: number;
    };
  };
  onPickupPart?: (partId: string) => boolean;
  onGrantKey?: (keyId: string) => boolean;
  onExitHouse?: (exitKind: 'front' | 'garage' | 'trellis') => void;
  onOpenSymbolLock?: () => void;
  onAlarmTriggered?: (info: { source: 'camera' | 'laser'; id: string; position: THREE.Vector3 }) => void;
  onStateChanged?: () => void;
  onCollectLoreNote?: (noteId: string) => string | void;
}

/**
 * Full 3-Level Playable 24.0 m x 16.0 m Architectural Interior for Suneo's Mansion (house4_mansion).
 * Faithfully engineered to the Ground Floor, First Floor, Basement, and Room Reference Panels (B & E).
 */
export class MansionInteriorScene {
  public readonly scene = new THREE.Scene();
  public readonly staticColliders: ColliderBox[] = [];
  public readonly propManager: PropInteractionManager;
  public readonly loreNotes: House4LoreNotesPropSet;
  public readonly navGrid: BuildingNavGrid;
  public readonly securitySystem: SecurityCameraSystem;

  private readonly exteriorVista: InteriorExteriorVista;
  private readonly texSet: MansionTextureSet;
  private readonly roomLights: RoomLightAnchor[] = [];
  private readonly pointLightPool: THREE.PointLight[] = [];
  private readonly wallSwitches: WallSwitchEntry[] = [];
  private readonly wallSurfaces = new Map<
    string,
    { axis: 'x' | 'z'; coord: number; halfThick: number; minA: number; maxA: number; minY: number; maxY: number }
  >();
  private readonly doors: AnimatedDoor[] = [];
  private readonly doorColliderBoxes: ColliderBox[] = [];
  private readonly parts: CollectiblePartMesh[] = [];
  private readonly options: MansionInteriorBuildOptions;

  private ambientLight!: THREE.AmbientLight;
  private hemiLight!: THREE.HemisphereLight;
  private sunLight!: THREE.DirectionalLight;
  private quality: QualityTier;
  private timeOfDay: TimeOfDayPhase;

  // Keys & Mansion Puzzle States
  private readonly ownedKeys = new Set<string>();
  private trunkPopped = false;
  private trunkPivot!: THREE.Group;
  private trunkLerp = 0;
  private gloveBoxChecked = false;

  private bookshelfOpen = false;
  private bookshelfPivot!: THREE.Group;
  private bookshelfLerp = 0;
  private bookshelfColliderIdx = -1;

  private chinaCabinetOpen = false;
  private chinaDoorPivot!: THREE.Group;
  private suneoTrophyChecked = false;

  private displayCaseSolved = false;
  private displayCaseLidPivot!: THREE.Group;
  private displayCaseLerp = 0;

  private dumbwaiterFloor: '1F' | '2F' = '1F';
  private dumbwaiterDoor1FOpen = false;
  private dumbwaiterKeyTaken = false;
  private dumbwaiterTrayMesh!: THREE.Mesh;
  private dumbwaiterDoor1FPivot!: THREE.Group;
  private dumbwaiterDoor2FPivot!: THREE.Group;
  private dumbwaiterHoldAccum = 0;
  private dumbwaiterHoisting = false;

  private vaultOpen = false;
  private vaultDoorPivot!: THREE.Group;
  private vaultWheelMesh!: THREE.Group;
  private vaultLerp = 0;
  private vaultColliderIdx = -1;

  // Living Room TV Attractor (reusable noise decoy)
  private tvOn = false;
  private tvScreenMat!: THREE.MeshStandardMaterial;

  // Security & Gallery Lockdown Shutters
  private panelCooldownSec = 0;
  private junction1CooldownSec = 0;
  private junction2CooldownSec = 0;
  private alarmsTriggeredCount = 0;
  private galleryShutterMesh!: THREE.Mesh;
  private galleryShutterLerp = 0;
  private galleryShutterColliderIdx = -1;

  // Live Security Room 8-Camera Monitor Canvas
  private monitorCanvas: HTMLCanvasElement | null = null;
  private monitorCtx: CanvasRenderingContext2D | null = null;
  private monitorTex: THREE.CanvasTexture | null = null;
  private monitorRefreshTimer = 0;

  // Collector statue case highlight mesh
  private statueCaseGlassMat!: THREE.MeshPhysicalMaterial;

  // Audit & NavGrid metadata
  private readonly roomDefs: RoomAuditDef[] = [];
  private readonly doorDefs: DoorAuditDef[] = [];
  private navDebugOverlay: THREE.Group | null = null;
  private navDebugVisible = false;
  private lastSecuritySnap: SecurityAlertSnapshot;
  private collidersDirty = false;
  private colliderCacheDirty = true;
  private cachedColliders: ColliderBox[] = [];
  private cachedSightBlockers: ColliderBox[] = [];
  private lastGalleryLocked = false;
  private readonly defaultPlayerPos = new THREE.Vector3(11.7, Y_1F, 14.7);
  private readonly defaultEyePos = new THREE.Vector3(11.7, Y_1F + 1.55, 14.7);
  private readonly nearestLightBuf: Array<{ l: RoomLightAnchor; dist2: number }> = [];

  private readonly ownedGeos: THREE.BufferGeometry[] = [];
  private readonly ownedMats: THREE.Material[] = [];

  constructor(opts: MansionInteriorBuildOptions = {}) {
    this.options = opts;
    this.quality = opts.quality ?? 'medium';
    this.timeOfDay = opts.timeOfDay ?? 'day';
    this.texSet = createMansionTextures(this.quality);
    this.propManager = new PropInteractionManager();
    this.loreNotes = new House4LoreNotesPropSet();
    this.securitySystem = new SecurityCameraSystem({ conesVisible: false });
    this.securitySystem.onAlarmTriggered = (info) => {
      this.alarmsTriggeredCount++;
      this.options.onAlarmTriggered?.({
        source: info.sourceKind === 'laser' ? 'laser' : 'camera',
        id: info.sourceId,
        position: new THREE.Vector3(info.position.x, info.position.y, info.position.z),
      });
      this.options.onStateChanged?.();
    };

    if (opts.savedState?.keysOwned) {
      for (const k of opts.savedState.keysOwned) this.ownedKeys.add(k);
    }
    const ps = opts.savedState?.propStates ?? {};
    const up = opts.savedState?.unlockedProps ?? {};
    this.trunkPopped = Boolean(ps.h4_trunk_popped);
    this.trunkLerp = this.trunkPopped ? 1 : 0;
    this.gloveBoxChecked = Boolean(ps.h4_glove_box);
    this.bookshelfOpen = Boolean(opts.savedState?.bookshelfOpen ?? ps.h4_bookshelf_open);
    this.bookshelfLerp = this.bookshelfOpen ? 1 : 0;
    this.chinaCabinetOpen = Boolean(ps.h4_china_cabinet);
    this.suneoTrophyChecked = Boolean(ps.h4_suneo_trophy);
    this.displayCaseSolved = Boolean(up.h4_symbol_case);
    this.displayCaseLerp = this.displayCaseSolved ? 1 : 0;
    this.dumbwaiterFloor = opts.savedState?.dumbwaiterFloor ?? '1F';
    this.dumbwaiterDoor1FOpen = Boolean(ps.h4_dumbwaiter_opened);
    this.dumbwaiterKeyTaken = Boolean(ps.h4_dumbwaiter_key);
    this.vaultOpen = Boolean(opts.savedState?.vaultOpen ?? ps.h4_vault_open);
    this.vaultLerp = this.vaultOpen ? 1 : 0;
    this.tvOn = Boolean(ps.h4_living_tv);

    if (opts.savedState?.securityState) {
      const ss = opts.savedState.securityState;
      if (ss.camerasDisabledSec > 0) this.securitySystem.disableAllCameras(ss.camerasDisabledSec);
      if (ss.lasersDisabledSec > 0) this.securitySystem.disableAllLasers(ss.lasersDisabledSec);
      this.alarmsTriggeredCount = ss.alarmsTriggered ?? 0;
      this.junction1CooldownSec = ss.disabledJunctions?.j1 ?? 0;
      this.junction2CooldownSec = ss.disabledJunctions?.j2 ?? 0;
    }

    // Sunny anime sky & lush garden vista visible through every outer window & terrace!
    this.scene.background = new THREE.Color('#8fd2f6');
    this.scene.fog = new THREE.Fog('#cbe8fa', 30, 86);

    this.exteriorVista = new InteriorExteriorVista({
      theme: 'garden',
      houseMinX: 0,
      houseMaxX: W_MANSION,
      houseMinZ: 0,
      houseMaxZ: D_MANSION,
      groundY: -0.06,
    });
    this.scene.add(this.exteriorVista.root);

    this.buildLighting();
    this.buildShellAndRooms();
    this.buildGroundFloorProps();
    this.buildGarageAndSedan();
    this.buildUpstairsAndBalcony();
    this.buildBasementCellarAndVault();
    this.buildSecuritySystemRig();
    this.buildWallSwitches();
    this.registerHidingSpots();
    this.registerAttractors();

    this.scene.add(this.securitySystem.root);
    this.scene.add(this.loreNotes.root);
    if (opts.collectedLoreNotes) {
      this.loreNotes.setCollectedIds(opts.collectedLoreNotes);
    }

    if (opts.alreadyCollectedParts) {
      this.syncCollectedParts(opts.alreadyCollectedParts);
    }

    const batchExcludes: Array<THREE.Object3D | null | undefined> = [
      this.exteriorVista.root,
      this.securitySystem.root,
      this.loreNotes.root,
      this.trunkPivot,
      this.bookshelfPivot,
      this.chinaDoorPivot,
      this.displayCaseLidPivot,
      this.dumbwaiterTrayMesh,
      this.dumbwaiterDoor1FPivot,
      this.dumbwaiterDoor2FPivot,
      this.vaultDoorPivot,
      this.galleryShutterMesh,
    ];
    for (const d of this.doors) batchExcludes.push(d.pivot);
    for (const sw of this.wallSwitches) batchExcludes.push(sw.plateObj);
    for (const p of this.parts) batchExcludes.push(p.mesh);

    batchStaticSubtree(this.scene, {
      excludeRoots: batchExcludes,
      trackGeo: (g) => this.ownedGeos.push(g),
    });

    applyAnimeCelShadingToSubtree(this.scene, (m) => this.ownedMats.push(m));

    // Build 3-floor BuildingNavGrid covering the full 24.0 m x 16.0 m mansion footprint
    const floorRects: NavFloorRect[] = [
      // 1F full main villa
      { id: '1f_main', floor: '1F', minX: 0.12, maxX: 23.88, minZ: 0.12, maxZ: 15.88 },
      // 2F spacious perimeter & rooms (Open-to-Below Atrium void is x: 9.0..14.0, z: 10.0..14.2 -> >= 1.09m walkways!)
      { id: '2f_west', floor: '2F', minX: 0.12, maxX: 9.0, minZ: 0.12, maxZ: 15.88 },
      { id: '2f_north_gallery', floor: '2F', minX: 9.0, maxX: 15.2, minZ: 0.12, maxZ: 10.0 },
      { id: '2f_south_gallery', floor: '2F', minX: 9.0, maxX: 15.2, minZ: 14.2, maxZ: 16.0 },
      { id: '2f_east_wings', floor: '2F', minX: 14.0, maxX: 23.88, minZ: 0.12, maxZ: 15.88 },
      { id: '2f_balcony', floor: '2F', minX: 8.1, maxX: 14.7, minZ: 15.88, maxZ: 17.75 },
      // Basement footprint (Underground Storage, DIY Workshop, Warehouse + Vault, Stair Landing)
      { id: 'basement_main', floor: 'BASEMENT', minX: 4.88, maxX: 20.32, minZ: 2.08, maxZ: 13.92 },
    ];

    this.navGrid = new BuildingNavGrid({
      cellSize: 0.1,
      bounds: { minX: 0, maxX: W_MANSION + 0.04, minZ: 0, maxZ: 17.9 },
      floorRects,
      staticColliders: this.staticColliders,
      stairLink: {
        bottom: { x: 13.25, z: 14.15 },
        top: { x: 13.25, z: 9.75 },
        width: 1.35,
      },
      y1F: Y_1F,
      y2F: Y_2F,
      basementLink: {
        bottom: { x: 15.5, z: 11.95 },
        top: { x: 15.5, z: 7.45 },
        width: 1.45,
      },
      yBasement: Y_BASEMENT,
    });

    this.lastSecuritySnap = this.securitySystem.getAlertSnapshot();
    this.applyTimeOfDay(this.timeOfDay);
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.ownedGeos.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.ownedMats.push(m);
    return m;
  }

  private addStaticBox(
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    collide = true
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = Math.max(w, h, d) >= 0.32 && h >= 0.08;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    if (collide) {
      this.staticColliders.push({
        minX: x - w * 0.5,
        maxX: x + w * 0.5,
        minY: y - h * 0.5,
        maxY: y + h * 0.5,
        minZ: z - d * 0.5,
        maxZ: z + d * 0.5,
      });
    }
    return mesh;
  }

  private addPropGroup(group: THREE.Group, x: number, y: number, z: number, rotY = 0): void {
    group.position.set(x, y, z);
    group.rotation.y = rotY;
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (obj.geometry) this.ownedGeos.push(obj.geometry);
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => this.ownedMats.push(m));
        } else if (obj.material) {
          this.ownedMats.push(obj.material);
        }
      }
    });
    this.scene.add(group);
  }

  private addOuterWallWithWindows(
    axis: 'x' | 'z',
    fixedCoord: number,
    spanStart: number,
    spanEnd: number,
    yBase: number,
    wallHeight: number,
    thickness: number,
    wallMat: THREE.Material,
    inwardSign: -1 | 1,
    windows: WindowBaySpec[]
  ): void {
    const sorted = [...windows].sort((a, b) => a.s - b.s);
    const yTop = yBase + wallHeight;
    let cursor = spanStart;

    const emitBand = (segS: number, segE: number, yLo: number, yHi: number, collide: boolean) => {
      const len = segE - segS;
      const h = yHi - yLo;
      if (len <= 0.02 || h <= 0.02) return;
      const mid = (segS + segE) * 0.5;
      const cy = (yLo + yHi) * 0.5;
      if (axis === 'x') {
        this.addStaticBox(thickness, h, len, wallMat, fixedCoord, cy, mid, collide);
      } else {
        this.addStaticBox(len, h, thickness, wallMat, mid, cy, fixedCoord, collide);
      }
    };

    const winRotY =
      axis === 'z'
        ? inwardSign > 0
          ? 0
          : Math.PI
        : inwardSign > 0
          ? Math.PI * 0.5
          : -Math.PI * 0.5;

    for (const win of sorted) {
      if (win.s > cursor + 0.02) emitBand(cursor, win.s, yBase, yTop, true);
      if (win.sillY > yBase + 0.02) emitBand(win.s, win.e, yBase, win.sillY, true);
      if (yTop > win.headY + 0.02) emitBand(win.s, win.e, win.headY, yTop, false);

      const ww = win.e - win.s;
      const wh = win.headY - win.sillY;
      const mid = (win.s + win.e) * 0.5;
      if (axis === 'x') {
        this.staticColliders.push({
          minX: fixedCoord - thickness * 0.5,
          maxX: fixedCoord + thickness * 0.5,
          minY: win.sillY,
          maxY: win.headY,
          minZ: win.s,
          maxZ: win.e,
        });
      } else {
        this.staticColliders.push({
          minX: win.s,
          maxX: win.e,
          minY: win.sillY,
          maxY: win.headY,
          minZ: fixedCoord - thickness * 0.5,
          maxZ: fixedCoord + thickness * 0.5,
        });
      }

      const winMesh = buildRecessedWindow({
        width: ww,
        height: wh,
        wallThickness: thickness,
        panesX: win.panesX ?? 3,
        panesY: win.panesY ?? 2,
        curtainColor: win.curtainColor,
        sunbeam: win.sunbeam !== false,
      });
      winMesh.position.set(
        axis === 'x' ? fixedCoord : mid,
        (win.sillY + win.headY) * 0.5,
        axis === 'x' ? mid : fixedCoord
      );
      winMesh.rotation.y = winRotY;
      this.scene.add(winMesh);
      cursor = Math.max(cursor, win.e);
    }
    emitBand(cursor, spanEnd, yBase, yTop, true);
  }

  private addStaticWallWithDoor(
    axis: 'x' | 'z',
    fixedCoord: number,
    spanStart: number,
    spanEnd: number,
    doorStart: number,
    doorEnd: number,
    yFloor: number,
    wallHeight: number,
    thickness: number,
    wallMat: THREE.Material,
    trimMat: THREE.Material,
    doorId: string,
    doorLabel: string,
    floor: '1F' | '2F' | 'BASEMENT',
    lockedKeyId?: string,
    wallSurfaceKey?: string,
    swingSign: 1 | -1 = 1,
    isOpenPassageOnly = false,
    isGlassFrench = false
  ): void {
    const doorWidth = doorEnd - doorStart;
    const doorHeight = 2.16;
    const yCeil = yFloor + wallHeight;

    if (wallSurfaceKey) {
      this.wallSurfaces.set(wallSurfaceKey, {
        axis,
        coord: fixedCoord,
        halfThick: thickness * 0.5,
        minA: spanStart,
        maxA: spanEnd,
        minY: yFloor,
        maxY: yCeil,
      });
    }

    const segALen = doorStart - spanStart;
    const segBLen = spanEnd - doorEnd;
    const segAMid = (spanStart + doorStart) * 0.5;
    const segBMid = (doorEnd + spanEnd) * 0.5;
    const doorMid = (doorStart + doorEnd) * 0.5;
    const transomH = Math.max(0.25, wallHeight - doorHeight);
    const transomY = yFloor + doorHeight + transomH * 0.5;

    if (axis === 'x') {
      if (segALen > 0.05) this.addStaticBox(thickness, wallHeight, segALen, wallMat, fixedCoord, yFloor + wallHeight * 0.5, segAMid, true);
      if (segBLen > 0.05) this.addStaticBox(thickness, wallHeight, segBLen, wallMat, fixedCoord, yFloor + wallHeight * 0.5, segBMid, true);
      this.addStaticBox(thickness, transomH, doorWidth, wallMat, fixedCoord, transomY, doorMid, false);
    } else {
      if (segALen > 0.05) this.addStaticBox(segALen, wallHeight, thickness, wallMat, segAMid, yFloor + wallHeight * 0.5, fixedCoord, true);
      if (segBLen > 0.05) this.addStaticBox(segBLen, wallHeight, thickness, wallMat, segBMid, yFloor + wallHeight * 0.5, fixedCoord, true);
      this.addStaticBox(doorWidth, transomH, thickness, wallMat, doorMid, transomY, fixedCoord, false);
    }

    const trimAxis = axis === 'x' ? 'z' : 'x';
    addWallTrimRuns(this.scene, {
      axis: trimAxis,
      fixedCoord,
      wallThickness: thickness,
      spanStart,
      spanEnd,
      openings: [{ s: doorStart, e: doorEnd }],
      yFloor,
      yCeil,
      baseboardMat: trimMat,
      trackGeo: (g) => this.trackGeo(g),
    });
    addDoorFrameTrim(this.scene, {
      axis: trimAxis,
      fixedCoord,
      wallThickness: thickness,
      spanStart: doorStart,
      spanEnd: doorEnd,
      yFloor,
      doorHeight,
      trimMat,
      trackGeo: (g) => this.trackGeo(g),
    });

    this.doorDefs.push({
      id: doorId,
      name: doorLabel,
      floor,
      axis: axis === 'x' ? 'z' : 'x',
      fixedCoord,
      spanStart: doorStart,
      spanEnd: doorEnd,
    });

    if (isOpenPassageOnly) return;

    const pivot = new THREE.Group();
    const leafW = doorWidth - 0.06;
    const leafH = doorHeight - 0.04;
    const leafMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: isGlassFrench ? '#c7e3f7' : '#85532f',
        roughness: isGlassFrench ? 0.18 : 0.6,
        transparent: isGlassFrench,
        opacity: isGlassFrench ? 0.52 : 1,
      })
    );
    const panelInsetMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#6b3f20', roughness: 0.64 }));
    const brassMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#dcb85c', roughness: 0.25, metalness: 0.82 }));

    const createDoorLeaf = (w: number, dirSign: 1 | -1): THREE.Group => {
      const lg = new THREE.Group();
      const slab = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(w, leafH, 0.055)), leafMat);
      slab.position.set(dirSign * (w * 0.5), leafH * 0.5, 0);
      slab.castShadow = true;
      lg.add(slab);

      if (!isGlassFrench) {
        const upInset = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(w * 0.7, 0.72, 0.07)), panelInsetMat);
        upInset.position.set(dirSign * (w * 0.5), 1.48, 0);
        const loInset = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(w * 0.7, 0.64, 0.07)), panelInsetMat);
        loInset.position.set(dirSign * (w * 0.5), 0.55, 0);
        lg.add(upInset, loInset);
      } else {
        const sash = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.035, leafH - 0.14, 0.075)), trimMat);
        sash.position.set(dirSign * (w * 0.5), leafH * 0.5, 0);
        const hBar = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(w - 0.1, 0.035, 0.075)), trimMat);
        hBar.position.set(dirSign * (w * 0.5), leafH * 0.52, 0);
        lg.add(sash, hBar);
      }

      const knob = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.04, 8, 6)), brassMat);
      knob.position.set(dirSign * (w - 0.1), 1.0, 0.055);
      const knobBack = knob.clone();
      knobBack.position.z = -0.055;
      lg.add(knob, knobBack);
      return lg;
    };

    const closedYaw = axis === 'x' ? -Math.PI * 0.5 : 0;
    const openYaw = closedYaw + swingSign * 1.48;
    const closedBox: ColliderBox =
      axis === 'x'
        ? { minX: fixedCoord - 0.09, maxX: fixedCoord + 0.09, minY: yFloor, maxY: yFloor + doorHeight, minZ: doorStart, maxZ: doorEnd }
        : { minX: doorStart, maxX: doorEnd, minY: yFloor, maxY: yFloor + doorHeight, minZ: fixedCoord - 0.09, maxZ: fixedCoord + 0.09 };

    pivot.position.set(axis === 'x' ? fixedCoord : doorStart + 0.03, yFloor, axis === 'x' ? doorStart + 0.03 : fixedCoord);
    pivot.add(createDoorLeaf(leafW, 1));
    pivot.rotation.y = closedYaw;
    this.scene.add(pivot);

    const colliderIndex = this.doorColliderBoxes.length;
    this.doorColliderBoxes.push({ ...closedBox });

    const isLocked = lockedKeyId ? !this.ownedKeys.has(lockedKeyId) : false;
    this.doors.push({
      id: doorId,
      label: doorLabel,
      floor,
      pivot,
      center: new THREE.Vector3(axis === 'x' ? fixedCoord : doorMid, yFloor + 1.15, axis === 'x' ? doorMid : fixedCoord),
      closedYaw,
      openYaw,
      isOpen: false,
      lerp: 0,
      lockedKeyId,
      locked: isLocked,
      colliderIndex,
      closedBox,
    });
  }

  private buildLighting(): void {
    this.hemiLight = new THREE.HemisphereLight('#d6ecff', '#bca280', 0.48);
    this.scene.add(this.hemiLight);

    this.ambientLight = new THREE.AmbientLight('#fff4e2', 0.22);
    this.scene.add(this.ambientLight);

    this.sunLight = new THREE.DirectionalLight('#fff0cc', 0.92);
    this.sunLight.position.set(16, 24, 18);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);

    for (let i = 0; i < 4; i++) {
      const pl = new THREE.PointLight('#ffe8be', 0, 12, 1.7);
      this.scene.add(pl);
      this.pointLightPool.push(pl);
    }
  }

  private buildShellAndRooms(): void {
    const wallMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: this.texSet.ashlarWall ? '#ffffff' : '#f7efe0',
        ...(this.texSet.ashlarWall ? { map: this.texSet.ashlarWall } : {}),
        roughness: 0.85,
      })
    );
    const walnutMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: this.texSet.walnutWood ? '#ffffff' : '#6b4226',
        ...(this.texSet.walnutWood ? { map: this.texSet.walnutWood } : {}),
        roughness: 0.62,
      })
    );
    const oakTrimMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#704728', roughness: 0.64 }));
    const marbleMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: this.texSet.marbleFloor ? '#ffffff' : '#ece4d2',
        ...(this.texSet.marbleFloor ? { map: this.texSet.marbleFloor } : {}),
        roughness: 0.42,
      })
    );
    const parquetMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: this.texSet.parquetFloor ? '#ffffff' : '#c68f56',
        ...(this.texSet.parquetFloor ? { map: this.texSet.parquetFloor } : {}),
        roughness: 0.56,
      })
    );
    const tatamiMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: this.texSet.tatamiFloor ? '#ffffff' : '#aeb978',
        ...(this.texSet.tatamiFloor ? { map: this.texSet.tatamiFloor } : {}),
        roughness: 0.88,
      })
    );
    const bathTileMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: this.texSet.bathTile ? '#ffffff' : '#cfe5f5',
        ...(this.texSet.bathTile ? { map: this.texSet.bathTile } : {}),
        roughness: 0.34,
      })
    );
    const garMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: this.texSet.garageConcrete ? '#ffffff' : '#969da6',
        ...(this.texSet.garageConcrete ? { map: this.texSet.garageConcrete } : {}),
        roughness: 0.88,
      })
    );
    const velvetFloorMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: this.texSet.velvetRed ? '#ffffff' : '#852230',
        ...(this.texSet.velvetRed ? { map: this.texSet.velvetRed } : {}),
        roughness: 0.82,
      })
    );
    const cellarMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: this.texSet.cellarBrick ? '#ffffff' : '#847b70',
        ...(this.texSet.cellarBrick ? { map: this.texSet.cellarBrick } : {}),
        roughness: 0.9,
      })
    );
    const brassMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#dcb85c', roughness: 0.25, metalness: 0.8 }));
    const railGlassMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: '#a3d9f5',
        transparent: true,
        opacity: 0.38,
        roughness: 0.08,
        depthWrite: false,
      })
    );

    // =========================================================================
    // 1F FLOOR SLABS (split around Basement Stairwell cutout x: 14.65..16.35, z: 7.7..11.4!)
    // =========================================================================
    // West Tatami Rooms (Rear + Front)
    this.addStaticBox(4.8, 0.25, 5.2, tatamiMat, 2.4, 0.125, 2.6, false);
    this.addStaticBox(5.2, 0.25, 5.2, tatamiMat, 2.6, 0.125, 13.4, false);
    // West Living Room + Rear Dining + Kitchen (parquet)
    this.addStaticBox(8.8, 0.25, 5.6, parquetMat, 4.4, 0.125, 8.0, false);
    this.addStaticBox(9.6, 0.25, 5.2, parquetMat, 9.6, 0.125, 2.6, false);
    // Formal Dining + Grand Entrance Hall (Marble!)
    this.addStaticBox(5.75, 0.25, 5.2, marbleMat, 11.675, 0.125, 7.8, false);
    this.addStaticBox(9.35, 0.25, 5.6, marbleMat, 9.875, 0.125, 13.2, false);
    // Washroom & Bathroom (Sky-blue ceramic tile!)
    this.addStaticBox(9.6, 0.25, 4.8, bathTileMat, 19.2, 0.125, 2.4, false);
    // Storage/Study North of Basement stairwell (x: 14.55..18.8, z: 4.8..7.7)
    this.addStaticBox(4.25, 0.25, 2.9, parquetMat, 16.675, 0.125, 6.25, false);
    // East of Basement stairwell (Security Room x: 16.35..18.8, z: 7.7..11.4)
    this.addStaticBox(2.45, 0.25, 3.7, parquetMat, 17.575, 0.125, 9.55, false);
    // Strip South of Basement stairwell & Karaoke Room (x: 14.55..18.8, z: 11.4..16.0)
    this.addStaticBox(4.25, 0.25, 4.6, velvetFloorMat, 16.675, 0.125, 13.7, false);
    // Attached Garage (x: 18.8..24.0, z: 4.8..16.0)
    this.addStaticBox(5.2, 0.25, 11.2, garMat, 21.4, 0.125, 10.4, false);

    // =========================================================================
    // OUTER ENVELOPE WALLS WITH SUNNY RECESSED WINDOWS & BALCONY DOORS
    // =========================================================================
    // West Outer Wall (x = 0.0, 1F & 2F)
    this.addOuterWallWithWindows('x', 0.0, 0, D_MANSION, 0, 3.2, 0.14, wallMat, 1, [
      { id: 'h4_w_tatami_r_w', s: 1.6, e: 3.4, sillY: Y_1F + 0.65, headY: Y_1F + 2.2, curtainColor: null, panesX: 2, panesY: 2 },
      { id: 'h4_w_living_w', s: 6.5, e: 9.5, sillY: Y_1F + 0.55, headY: Y_1F + 2.35, curtainColor: 0xe8d5b0, panesX: 3, panesY: 2 },
      { id: 'h4_w_tatami_f_w', s: 12.6, e: 14.2, sillY: Y_1F + 0.65, headY: Y_1F + 2.2, curtainColor: null, panesX: 2, panesY: 2 },
    ]);
    this.addOuterWallWithWindows('x', 0.0, 0, D_MANSION, Y_2F, 3.0, 0.14, wallMat, 1, [
      { id: 'h4_w_suneo_w', s: 1.8, e: 3.6, sillY: Y_2F + 0.82, headY: Y_2F + 2.3, curtainColor: 0x9ec5e6, panesX: 2, panesY: 2 },
      { id: 'h4_w_manga_w', s: 7.0, e: 9.0, sillY: Y_2F + 0.85, headY: Y_2F + 2.3, curtainColor: 0xe6d4a8, panesX: 2, panesY: 2 },
      { id: 'h4_w_coll_w', s: 12.2, e: 14.2, sillY: Y_2F + 0.82, headY: Y_2F + 2.3, curtainColor: 0xd8b294, panesX: 2, panesY: 2 },
    ]);
    addWallTrimRuns(this.scene, { axis: 'z', fixedCoord: 0.0, wallThickness: 0.14, spanStart: 0.1, spanEnd: D_MANSION - 0.1, yFloor: Y_1F, yCeil: 3.2, baseboardMat: oakTrimMat, trackGeo: (g) => this.trackGeo(g) });
    addWallTrimRuns(this.scene, { axis: 'z', fixedCoord: 0.0, wallThickness: 0.14, spanStart: 0.1, spanEnd: D_MANSION - 0.1, yFloor: Y_2F, yCeil: 6.45, baseboardMat: oakTrimMat, trackGeo: (g) => this.trackGeo(g) });

    // North Outer Wall (z = 0.0, 1F & 2F)
    this.addOuterWallWithWindows('z', 0.0, 0, W_MANSION, 0, 3.2, 0.14, wallMat, 1, [
      { id: 'h4_w_tatami_n', s: 1.5, e: 3.3, sillY: Y_1F + 0.65, headY: Y_1F + 2.2, curtainColor: null, panesX: 2, panesY: 2 },
      { id: 'h4_w_ndining_n', s: 5.8, e: 7.8, sillY: Y_1F + 0.72, headY: Y_1F + 2.28, curtainColor: 0xe3cfab, panesX: 2, panesY: 2 },
      { id: 'h4_w_kitchen_n', s: 10.4, e: 12.8, sillY: Y_1F + 1.0, headY: Y_1F + 2.28, curtainColor: null, panesX: 3, panesY: 2 },
      { id: 'h4_w_wash_n', s: 15.8, e: 17.6, sillY: Y_1F + 1.15, headY: Y_1F + 2.28, curtainColor: null, panesX: 2, panesY: 1 },
      { id: 'h4_w_bath_n', s: 20.8, e: 22.6, sillY: Y_1F + 1.25, headY: Y_1F + 2.28, curtainColor: null, panesX: 2, panesY: 1 },
    ]);
    this.addOuterWallWithWindows('z', 0.0, 0, W_MANSION, Y_2F, 3.0, 0.14, wallMat, 1, [
      { id: 'h4_w_suneo_n', s: 2.8, e: 4.8, sillY: Y_2F + 0.85, headY: Y_2F + 2.3, curtainColor: 0x9ec5e6, panesX: 2, panesY: 2 },
      { id: 'h4_w_parents_n', s: 9.8, e: 12.4, sillY: Y_2F + 0.85, headY: Y_2F + 2.3, curtainColor: 0xe8d5b0, panesX: 3, panesY: 2 },
      { id: 'h4_w_guest_n', s: 17.6, e: 20.0, sillY: Y_2F + 0.85, headY: Y_2F + 2.3, curtainColor: 0xcbe0b8, panesX: 2, panesY: 2 },
    ]);
    addWallTrimRuns(this.scene, { axis: 'x', fixedCoord: 0.0, wallThickness: 0.14, spanStart: 0.1, spanEnd: W_MANSION - 0.1, yFloor: Y_1F, yCeil: 3.2, baseboardMat: oakTrimMat, trackGeo: (g) => this.trackGeo(g) });
    addWallTrimRuns(this.scene, { axis: 'x', fixedCoord: 0.0, wallThickness: 0.14, spanStart: 0.1, spanEnd: W_MANSION - 0.1, yFloor: Y_2F, yCeil: 6.45, baseboardMat: oakTrimMat, trackGeo: (g) => this.trackGeo(g) });

    // South Front Street Wall (z = 16.0):
    // 1F Left (x: 0..10.7) & Right (x: 12.7..24.0) framing REAL GRAND DOUBLE MAIN ENTRANCE DOORS at x: 10.7..12.7!
    this.addOuterWallWithWindows('z', D_MANSION, 0, 10.7, 0, 3.2, 0.14, wallMat, -1, [
      { id: 'h4_w_tatami_f_s', s: 1.6, e: 3.6, sillY: Y_1F + 0.65, headY: Y_1F + 2.2, curtainColor: null, panesX: 2, panesY: 2 },
      { id: 'h4_w_hall_l_s', s: 7.4, e: 9.4, sillY: Y_1F + 0.65, headY: Y_1F + 2.35, curtainColor: 0xe3cfab, panesX: 2, panesY: 2 },
    ]);
    this.addOuterWallWithWindows('z', D_MANSION, 12.7, W_MANSION, 0, 3.2, 0.14, wallMat, -1, [
      { id: 'h4_w_karaoke_s', s: 15.6, e: 17.6, sillY: Y_1F + 0.9, headY: Y_1F + 2.25, curtainColor: 0x6b21a8, panesX: 2, panesY: 2 },
    ]);
    // Grand Entrance Portico Double Doors + Transom inside South Wall (x: 10.7..12.7, z = 16.0)
    this.addStaticBox(2.0, 0.85, 0.14, wallMat, 11.7, 2.78, D_MANSION, false);
    addDoorFrameTrim(this.scene, { axis: 'x', fixedCoord: D_MANSION, wallThickness: 0.14, spanStart: 10.7, spanEnd: 12.7, yFloor: Y_1F, doorHeight: 2.35, trimMat: oakTrimMat, trackGeo: (g) => this.trackGeo(g) });
    this.addStaticBox(0.92, 2.26, 0.08, walnutMat, 11.22, Y_1F + 1.13, D_MANSION - 0.02, true);
    this.addStaticBox(0.92, 2.26, 0.08, walnutMat, 12.18, Y_1F + 1.13, D_MANSION - 0.02, true);
    this.addStaticBox(0.32, 0.95, 0.09, railGlassMat, 11.22, Y_1F + 1.5, D_MANSION - 0.02, false);
    this.addStaticBox(0.32, 0.95, 0.09, railGlassMat, 12.18, Y_1F + 1.5, D_MANSION - 0.02, false);
    this.addStaticBox(0.06, 0.24, 0.12, brassMat, 11.58, Y_1F + 1.05, D_MANSION - 0.05, false);
    this.addStaticBox(0.06, 0.24, 0.12, brassMat, 11.82, Y_1F + 1.05, D_MANSION - 0.05, false);
    this.addStaticBox(1.85, 0.02, 0.85, velvetFloorMat, 11.7, Y_1F + 0.01, D_MANSION - 0.6, false);

    // 2F South Wall (Collection Room + 2F Balcony French Doors at x=10.6..12.1 + Home Theatre South)
    this.addOuterWallWithWindows('z', D_MANSION, 0, 10.6, Y_2F, 3.0, 0.14, wallMat, -1, [
      { id: 'h4_w_coll_s', s: 2.6, e: 5.2, sillY: Y_2F + 0.82, headY: Y_2F + 2.3, curtainColor: 0xd8b294, panesX: 3, panesY: 2 },
    ]);
    this.addStaticWallWithDoor('z', D_MANSION, 10.6, 15.2, 10.7, 12.3, Y_2F, 3.0, 0.14, wallMat, oakTrimMat, 'h4_door_balcony', 'Balcony Glass Door', '2F', undefined, undefined, -1, false, true);
    this.addOuterWallWithWindows('z', D_MANSION, 15.2, W_MANSION, Y_2F, 3.0, 0.14, wallMat, -1, [
      { id: 'h4_w_theatre_s', s: 18.2, e: 20.8, sillY: Y_2F + 1.15, headY: Y_2F + 2.25, curtainColor: 0x5c1a28, panesX: 3, panesY: 1, sunbeam: false },
    ]);

    // East Outer Wall (x = 24.0, 1F & 2F)
    this.addOuterWallWithWindows('x', W_MANSION, 0, D_MANSION, 0, 3.2, 0.14, wallMat, -1, [
      { id: 'h4_w_bath_e', s: 1.6, e: 3.2, sillY: Y_1F + 1.25, headY: Y_1F + 2.28, curtainColor: null, panesX: 2, panesY: 1 },
      { id: 'h4_w_gar_e', s: 9.8, e: 12.2, sillY: Y_1F + 1.5, headY: Y_1F + 2.35, curtainColor: null, panesX: 3, panesY: 1, sunbeam: false },
    ]);
    this.addOuterWallWithWindows('x', W_MANSION, 0, D_MANSION, Y_2F, 3.0, 0.14, wallMat, -1, [
      { id: 'h4_w_guest_e', s: 1.6, e: 3.6, sillY: Y_2F + 0.85, headY: Y_2F + 2.3, curtainColor: 0xcbe0b8, panesX: 2, panesY: 2 },
      { id: 'h4_w_trophy_e', s: 6.8, e: 8.8, sillY: Y_2F + 0.85, headY: Y_2F + 2.3, curtainColor: 0x8a2434, panesX: 2, panesY: 2 },
    ]);
    addWallTrimRuns(this.scene, { axis: 'z', fixedCoord: W_MANSION, wallThickness: 0.14, spanStart: 0.1, spanEnd: D_MANSION - 0.1, yFloor: Y_1F, yCeil: 3.2, baseboardMat: oakTrimMat, trackGeo: (g) => this.trackGeo(g) });
    addWallTrimRuns(this.scene, { axis: 'z', fixedCoord: W_MANSION, wallThickness: 0.14, spanStart: 0.1, spanEnd: D_MANSION - 0.1, yFloor: Y_2F, yCeil: 6.45, baseboardMat: oakTrimMat, trackGeo: (g) => this.trackGeo(g) });

    // =========================================================================
    // 1F INTERIOR PARTITIONS (Exact Panel B.1 Layout + Switch Surface Registry!)
    // =========================================================================
    // North Row Partition (z = 5.2, x: 0.0..14.4)
    this.addStaticWallWithDoor('z', 5.2, 0.07, 4.8, 1.8, 3.1, Y_1F, 2.95, 0.14, wallMat, oakTrimMat, 'h4_door_tatami_r_s', 'Tatami Room Door', '1F', undefined, undefined, 1);
    this.addStaticWallWithDoor('z', 5.2, 4.8, 8.8, 6.1, 7.5, Y_1F, 2.95, 0.14, wallMat, oakTrimMat, 'h4_door_ndining_s', 'Rear Dining Arch', '1F', undefined, undefined, 1, true);
    this.addStaticWallWithDoor('z', 5.2, 8.8, 14.4, 10.4, 11.8, Y_1F, 2.95, 0.14, wallMat, oakTrimMat, 'h4_door_kitchen_dining', 'Kitchen Dining Door', '1F', undefined, 'h4_living_dining_wall', 1);

    // North Row Cross Walls (x=4.8 Rear Tatami, x=8.8 Rear Dining/Kitchen, x=14.4 Kitchen/Washroom, x=19.2 Washroom/Bath)
    this.addStaticWallWithDoor('x', 4.8, 0.07, 5.13, 2.0, 3.3, Y_1F, 2.95, 0.14, wallMat, oakTrimMat, 'h4_door_tatami_r_e', 'Rear Dining Door', '1F', undefined, undefined, 1);
    this.addStaticWallWithDoor('x', 8.8, 0.07, 5.13, 2.0, 3.4, Y_1F, 2.95, 0.14, wallMat, oakTrimMat, 'h4_door_ndining_kitchen', 'Kitchen Pantry Arch', '1F', undefined, undefined, 1, true);
    this.addStaticWallWithDoor('x', 14.4, 0.07, 4.73, 2.5, 3.9, Y_1F, 2.95, 0.14, wallMat, oakTrimMat, 'h4_door_hall_kitchen', 'Washroom Kitchen Door', '1F', undefined, 'h4_kitchen_east_wall', 1);
    this.wallSurfaces.set('h4_west_outer', { axis: 'x', coord: 14.47, halfThick: 0, minA: 0.07, maxA: 4.73, minY: Y_1F, maxY: 3.2 });
    this.addStaticWallWithDoor('x', 19.2, 0.07, 4.73, 2.3, 3.7, Y_1F, 2.95, 0.14, wallMat, oakTrimMat, 'h4_door_toilet_1f', 'Luxury Bathroom Door', '1F', undefined, undefined, 1);

    // Washroom/Bath South Wall (z = 4.8, x: 14.4..24.0)
    this.addStaticWallWithDoor('z', 4.8, 14.4, 18.8, 17.0, 18.4, Y_1F, 2.95, 0.14, wallMat, oakTrimMat, 'h4_door_living_study', 'Study Washroom Door', '1F', undefined, 'h4_study_north_wall', 1);
    this.addStaticBox(5.2, 2.95, 0.14, wallMat, 21.4, Y_1F + 1.475, 4.8, true);

    // Front Tatami Room Walls (x: 0..5.2, z: 10.8..16.0)
    this.addStaticWallWithDoor('z', 10.8, 0.07, 5.2, 1.8, 3.1, Y_1F, 2.95, 0.14, wallMat, oakTrimMat, 'h4_door_tatami_f_n', 'Front Tatami Door', '1F', undefined, undefined, -1);
    this.addStaticWallWithDoor('z', 10.8, 5.2, 8.8, 6.2, 7.6, Y_1F, 2.95, 0.14, wallMat, oakTrimMat, 'h4_door_living_hall', 'Living Atrium Arch', '1F', undefined, undefined, 1, true);
    this.addStaticWallWithDoor('x', 5.2, 10.8, 15.93, 12.6, 13.9, Y_1F, 2.95, 0.14, wallMat, oakTrimMat, 'h4_door_tatami_f_e', 'Front Tatami Hall Door', '1F', undefined, undefined, -1);

    // Living Room <-> Formal Dining Wall (x = 8.8, z: 5.2..10.4)
    this.addStaticWallWithDoor('x', 8.8, 5.2, 10.4, 7.4, 8.8, Y_1F, 2.95, 0.14, wallMat, oakTrimMat, 'h4_door_hall_living', 'Living Room Door', '1F', undefined, 'h4_living_west_wall', -1);

    // Formal Dining <-> Grand Entrance Hall Wide Atrium Archway (z = 10.4, x: 8.8..14.55; east stair-throat under-wall capped at 2.35m)
    this.addStaticWallWithDoor('z', 10.4, 8.8, 12.75, 10.0, 12.55, Y_1F, 2.95, 0.14, wallMat, oakTrimMat, 'h4_door_living_dining', 'Dining Atrium Arch', '1F', undefined, undefined, 1, true);
    this.addStaticBox(2.0, 2.35, 0.14, wallMat, 13.55, Y_1F + 1.175, 10.4, true);

    // Rich HD Architectural Dado / Chair-Rail Molding & Wainscot Accent Trim across Grand Hall, Living, Dining & Study
    const dadoMat = oakTrimMat;
    this.addStaticBox(5.2, 0.055, 0.17, dadoMat, 11.6, Y_1F + 0.98, 5.2, false);
    this.addStaticBox(0.17, 0.055, 1.9, dadoMat, 8.8, Y_1F + 0.98, 6.2, false);
    this.addStaticBox(0.17, 0.055, 1.6, dadoMat, 8.8, Y_1F + 0.98, 9.6, false);
    this.addStaticBox(2.4, 0.055, 0.17, dadoMat, 10.0, Y_1F + 0.98, 10.8, false);
    this.addStaticBox(2.2, 0.055, 0.17, dadoMat, 17.6, Y_1F + 0.98, 7.6, false);

    // East Partition (x = 14.55, z: 4.8..16.0): separates Dining/Hall from Study/Stairwell/Karaoke!
    this.addStaticWallWithDoor('x', 14.55, 4.8, 11.4, 5.3, 6.8, Y_1F, 2.95, 0.14, wallMat, oakTrimMat, 'h4_door_study_dining', 'Study & Storage Door', '1F', undefined, undefined, 1);
    this.addStaticWallWithDoor('x', 14.55, 11.4, 15.93, 11.9, 13.25, Y_1F, 2.95, 0.14, wallMat, oakTrimMat, 'h4_door_karaoke', 'Karaoke Lounge Door', '1F', undefined, 'h4_hall_east_wall', 1);

    // Study/Storage South Partition & Basement Stairwell Door (z = 7.6, x: 14.55..18.8, locked by dining_key!)
    this.addStaticWallWithDoor('z', 7.6, 14.55, 16.5, 14.7, 16.1, Y_1F, 2.95, 0.14, wallMat, oakTrimMat, 'h4_door_basement', 'Basement Stair Door', '1F', 'dining_key', undefined, 1);
    this.addStaticBox(2.2, 2.95, 0.14, walnutMat, 17.65, Y_1F + 1.475, 7.6, true);

    // Secret Security Control Room Enclosure (x: 16.5..18.8, z: 7.6..10.9) with Swinging Bookshelf Door!
    this.addStaticBox(0.14, 2.95, 0.6, walnutMat, 16.5, Y_1F + 1.475, 7.9, true);
    this.addStaticBox(0.14, 0.82, 1.4, walnutMat, 16.5, Y_1F + 2.54, 8.9, false);
    this.addStaticBox(0.14, 2.95, 1.4, walnutMat, 16.5, Y_1F + 1.475, 10.3, true);
    this.addStaticBox(2.3, 2.95, 0.14, walnutMat, 17.65, Y_1F + 1.475, 11.0, true);
    // 1F partition separating Basement Stairwell shaft from Karaoke Room (leaves full headroom below for basement stairs)
    this.addStaticBox(1.95, 2.95, 0.14, wallMat, 15.525, Y_1F + 1.475, 11.4, true);
    addDoorFrameTrim(this.scene, { axis: 'z', fixedCoord: 16.5, wallThickness: 0.14, spanStart: 8.2, spanEnd: 9.6, yFloor: Y_1F, doorHeight: 2.1, trimMat: oakTrimMat, trackGeo: (g) => this.trackGeo(g) });

    // Swinging Secret Bookshelf Door (at x=16.5, z=8.2..9.6)
    this.bookshelfPivot = new THREE.Group();
    this.bookshelfPivot.position.set(16.5, Y_1F, 8.24);
    const bsUnit = buildSculptedBookshelfWithBooks({ width: 1.28, height: 2.04, depth: 0.3, woodHex: 0x6e4526 });
    bsUnit.rotation.y = -Math.PI * 0.5;
    bsUnit.position.set(0, 0, 0.64);
    this.bookshelfPivot.add(bsUnit);
    this.scene.add(this.bookshelfPivot);
    this.bookshelfColliderIdx = this.doorColliderBoxes.length;
    this.doorColliderBoxes.push({
      minX: 16.36,
      maxX: 16.64,
      minY: Y_1F,
      maxY: Y_1F + 2.12,
      minZ: 8.22,
      maxZ: 9.58,
    });

    // Garage West Wall (x = 18.8, z: 4.8..16.0) with Garage Access Door at z: 5.1..6.5!
    this.addStaticWallWithDoor('x', 18.8, 4.8, 15.93, 5.1, 6.5, Y_1F, 2.95, 0.14, wallMat, oakTrimMat, 'h4_door_garage_hall', 'Door to Garage', '1F', undefined, 'h4_garage_west_wall', 1);

    // =========================================================================
    // 2F FLOOR SLABS + OPEN-TO-BELOW BALUSTRADES + BALCONY (Panel B.2!)
    // Open Atrium & Stairwell Void: x: 9.0..14.0, z: 10.0..14.2
    // =========================================================================
    // West 2F Bedrooms/Manga/Collection (x: 0..9.0, z: 0..16.0)
    this.addStaticBox(9.0, 0.25, 16.0, parquetMat, 4.5, Y_2F - 0.125, 8.0, false);
    // North 2F Gallery & Parents'/Guest Wing (x: 9.0..15.2, z: 0..10.0)
    this.addStaticBox(6.2, 0.25, 10.0, parquetMat, 12.1, Y_2F - 0.125, 5.0, false);
    // South 2F Atrium Walkway (x: 9.0..15.2, z: 14.2..16.0)
    this.addStaticBox(6.2, 0.25, 1.8, parquetMat, 12.1, Y_2F - 0.125, 15.1, false);
    // East 2F Walkway + Guest/Wardrobe/Trophy/Theatre (x: 14.0..24.0, z: 0..16.0)
    this.addStaticBox(10.0, 0.25, 16.0, parquetMat, 19.0, Y_2F - 0.125, 8.0, false);
    // Theater Plush Velvet Overlay
    this.addStaticBox(8.7, 0.04, 5.4, velvetFloorMat, 19.6, Y_2F + 0.02, 13.25, false);

    // 2F Exterior Terrace Balcony (x: 8.0..14.8, z: 16.0..17.8)
    this.addStaticBox(6.8, 0.22, 1.8, marbleMat, 11.4, Y_2F - 0.11, 16.9, false);
    this.addStaticBox(6.8, 0.08, 0.09, walnutMat, 11.4, Y_2F + 0.92, 17.76, true);
    this.addStaticBox(0.09, 0.08, 1.8, walnutMat, 8.04, Y_2F + 0.92, 16.9, true);
    this.addStaticBox(0.09, 0.08, 1.8, walnutMat, 14.76, Y_2F + 0.92, 16.9, true);
    const balGlassS = this.addStaticBox(6.72, 0.84, 0.04, railGlassMat, 11.4, Y_2F + 0.44, 17.76, false);
    balGlassS.userData.__skipAnimeOutline = true;
    const balGlassW = this.addStaticBox(0.04, 0.84, 1.72, railGlassMat, 8.04, Y_2F + 0.44, 16.9, false);
    balGlassW.userData.__skipAnimeOutline = true;
    const balGlassE = this.addStaticBox(0.04, 0.84, 1.72, railGlassMat, 14.76, Y_2F + 0.44, 16.9, false);
    balGlassE.userData.__skipAnimeOutline = true;
    for (let px = 8.04; px <= 14.78; px += 1.12) {
      this.addStaticBox(0.06, 0.94, 0.06, brassMat, px, Y_2F + 0.47, 17.76, false);
    }

    // Open-Spindle 2F Mezzanine Balustrade framing Atrium Void (leaving Stair Top x: 12.55..14.0 at z=10.0 open!)
    const addOpenBalustrade = (axis: 'x' | 'z', fixedCoord: number, start: number, end: number) => {
      const len = end - start;
      const mid = (start + end) * 0.5;
      if (axis === 'x') {
        this.addStaticBox(0.08, 0.07, len, walnutMat, fixedCoord, Y_2F + 0.92, mid, true);
        this.addStaticBox(0.08, 0.04, len, walnutMat, fixedCoord, Y_2F + 0.04, mid, false);
        for (let t = start; t <= end; t += 0.26) {
          this.addStaticBox(0.036, 0.86, 0.036, t === start || t + 0.26 > end ? brassMat : walnutMat, fixedCoord, Y_2F + 0.46, t, false);
        }
      } else {
        this.addStaticBox(len, 0.07, 0.08, walnutMat, mid, Y_2F + 0.92, fixedCoord, true);
        this.addStaticBox(len, 0.04, 0.08, walnutMat, mid, Y_2F + 0.04, fixedCoord, false);
        for (let t = start; t <= end; t += 0.26) {
          this.addStaticBox(0.036, 0.86, 0.036, t === start || t + 0.26 > end ? brassMat : walnutMat, t, Y_2F + 0.46, fixedCoord, false);
        }
      }
    };
    addOpenBalustrade('z', 10.0, 9.0, 12.55); // North edge (East of 12.55 is stair arrival!)
    addOpenBalustrade('z', 14.2, 9.0, 14.0); // South edge overlooking Entrance Doors!
    addOpenBalustrade('x', 9.0, 10.0, 14.2); // West edge
    addOpenBalustrade('x', 14.0, 10.0, 14.2); // East edge

    // =========================================================================
    // 2F INTERIOR PARTITIONS (Exact Panel B.2 Layout!)
    // =========================================================================
    // West Column (x = 6.8, z: 0..10.5) & Collection Room (x = 7.8, z: 10.5..16.0)
    this.addStaticWallWithDoor('x', 6.8, 0.07, 5.5, 3.8, 5.0, Y_2F, 2.95, 0.14, wallMat, oakTrimMat, 'h4_door_2f_heir', "Suneo's Room Door", '2F', undefined, 'h4_2f_heir_east', -1);
    this.addStaticWallWithDoor('x', 6.8, 5.5, 10.5, 7.2, 8.5, Y_2F, 2.95, 0.14, wallMat, oakTrimMat, 'h4_door_manga', 'Manga Room Door', '2F', undefined, undefined, -1);
    this.addStaticWallWithDoor('x', 7.8, 10.5, 15.93, 12.4, 13.7, Y_2F, 2.95, 0.14, wallMat, oakTrimMat, 'h4_door_collection', 'Collection Room Door', '2F', undefined, undefined, -1);

    // West Horizontal Splits (z = 5.5 Suneo/Manga, z = 10.5 Manga/Collection)
    this.addStaticBox(6.8, 2.95, 0.14, wallMat, 3.4, Y_2F + 1.475, 5.5, true);
    this.addStaticBox(7.8, 2.95, 0.14, wallMat, 3.9, Y_2F + 1.475, 10.5, true);

    // North Row 2F South Wall (z = 5.2, x: 6.8..24.0)
    this.addStaticWallWithDoor('z', 5.2, 6.8, 15.2, 7.2, 8.5, Y_2F, 2.95, 0.14, wallMat, oakTrimMat, 'h4_door_2f_parents', "Parents' Bedroom Door", '2F', undefined, 'h4_2f_parents_west', 1);
    this.addStaticWallWithDoor('z', 5.2, 15.2, 23.93, 16.4, 17.6, Y_2F, 2.95, 0.14, wallMat, oakTrimMat, 'h4_door_2f_guest', 'Guest Room Door', '2F', undefined, 'h4_2f_guest_east', 1);
    this.addStaticBox(0.14, 2.95, 5.2, wallMat, 15.2, Y_2F + 1.475, 2.6, true);

    // East Wing 2F (Mother's Walk-In Wardrobe x: 15.2..19.4, Trophy/Medal x: 19.4..24.0, Theatre z: 10.5..16.0)
    this.addStaticWallWithDoor('x', 15.2, 5.2, 10.5, 7.2, 8.5, Y_2F, 2.95, 0.14, wallMat, oakTrimMat, 'h4_door_wardrobe', "Mother's Wardrobe Door", '2F', undefined, undefined, 1);
    this.addStaticWallWithDoor('x', 19.4, 5.2, 10.5, 6.6, 8.0, Y_2F, 2.95, 0.14, wallMat, oakTrimMat, 'h4_door_gallery', 'Trophy & Medal Doors', '2F', undefined, 'h4_2f_gallery_south', 1);
    this.addStaticWallWithDoor('x', 15.2, 10.5, 15.93, 12.6, 14.0, Y_2F, 2.95, 0.14, wallMat, oakTrimMat, 'h4_door_theatre', 'Home Theatre Door', '2F', undefined, undefined, 1);
    this.addStaticBox(8.8, 2.95, 0.14, wallMat, 19.6, Y_2F + 1.475, 10.5, true);

    // 2F Roof Ceiling Slab (y = 6.45)
    this.addStaticBox(W_MANSION, 0.16, D_MANSION, wallMat, W_MANSION * 0.5, 6.45, D_MANSION * 0.5, false);

    // =========================================================================
    // BASEMENT / UNDERGROUND SHELL (x: 4.8..20.4, z: 2.0..14.0, y: -2.85..0.0)
    // =========================================================================
    this.addStaticBox(15.6, 0.25, 12.0, cellarMat, 12.6, Y_BASEMENT - 0.125, 8.0, false);
    // Basement Outer Concrete/Brick Walls
    this.addStaticBox(15.6, 3.0, 0.16, cellarMat, 12.6, Y_BASEMENT + 1.5, 2.0, true);
    this.wallSurfaces.set('h4_b_north_wall', { axis: 'z', coord: 2.08, halfThick: 0, minA: 4.85, maxA: 12.5, minY: Y_BASEMENT, maxY: 0 });
    this.addStaticBox(15.6, 3.0, 0.16, cellarMat, 12.6, Y_BASEMENT + 1.5, 14.0, true);
    this.addStaticBox(0.16, 3.0, 12.0, cellarMat, 4.8, Y_BASEMENT + 1.5, 8.0, true);
    this.addStaticBox(0.16, 3.0, 12.0, cellarMat, 20.4, Y_BASEMENT + 1.5, 8.0, true);

    // Basement Interior Partitions (Panel B.3: Underground Storage, DIY Workshop, Warehouse + Vault!)
    this.addStaticWallWithDoor('x', 12.6, 2.0, 7.6, 4.0, 5.4, Y_BASEMENT, 2.95, 0.14, cellarMat, walnutMat, 'h4_door_b_workshop', 'DIY Workshop Door', 'BASEMENT', undefined, undefined, 1, true);
    this.addStaticWallWithDoor('z', 7.6, 4.8, 14.6, 10.0, 11.6, Y_BASEMENT, 2.95, 0.14, cellarMat, walnutMat, 'h4_door_b_warehouse', 'Warehouse Storage Arch', 'BASEMENT', undefined, undefined, 1, true);
    this.addStaticWallWithDoor('x', 14.6, 2.0, 7.6, 5.2, 6.6, Y_BASEMENT, 2.95, 0.14, cellarMat, walnutMat, 'h4_door_b_stair_n', 'Stair Hall Arch', 'BASEMENT', undefined, undefined, 1, true);

    // Armored Bank Vault Enclosure inside Warehouse (x: 4.8..8.8, z: 7.6..14.0)
    const steelMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#424a56', roughness: 0.34, metalness: 0.72 }));
    this.addStaticBox(0.24, 3.0, 2.5, steelMat, 8.8, Y_BASEMENT + 1.5, 8.85, true);
    this.addStaticBox(0.24, 0.9, 1.45, steelMat, 8.8, Y_BASEMENT + 2.55, 10.82, false);
    this.addStaticBox(0.24, 3.0, 2.5, steelMat, 8.8, Y_BASEMENT + 1.5, 12.75, true);

    this.vaultDoorPivot = new THREE.Group();
    this.vaultDoorPivot.position.set(8.8, Y_BASEMENT, 10.12);
    const vDoorLeaf = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.18, 2.08, 1.38)), steelMat);
    vDoorLeaf.position.set(0, 1.04, 0.69);
    this.vaultDoorPivot.add(vDoorLeaf);

    this.vaultWheelMesh = new THREE.Group();
    this.vaultWheelMesh.position.set(0.11, 1.15, 0.72);
    const vRim = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(0.24, 0.03, 8, 16)), brassMat);
    vRim.rotation.y = Math.PI * 0.5;
    const vSpokeA = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 0.46, 8)), brassMat);
    const vSpokeB = vSpokeA.clone();
    vSpokeB.rotation.x = Math.PI * 0.5;
    this.vaultWheelMesh.add(vRim, vSpokeA, vSpokeB);
    this.vaultDoorPivot.add(this.vaultWheelMesh);
    this.scene.add(this.vaultDoorPivot);

    this.vaultColliderIdx = this.doorColliderBoxes.length;
    this.doorColliderBoxes.push({
      minX: 8.65,
      maxX: 8.98,
      minY: Y_BASEMENT,
      maxY: Y_BASEMENT + 2.15,
      minZ: 10.1,
      maxZ: 11.55,
    });

    // =========================================================================
    // GRAND MAIN STAIRCASE (1F <-> 2F: x=12.55..13.95, z=13.8 -> 10.2)
    // =========================================================================
    const stepsMain = 14;
    const stepRiseMain = (Y_2F - Y_1F) / stepsMain;
    const stepDepthMain = (STAIR_MAIN_START_Z - STAIR_MAIN_END_Z) / stepsMain;
    const stairCenterX = (STAIR_MAIN_MIN_X + STAIR_MAIN_MAX_X) * 0.5;
    for (let i = 0; i < stepsMain; i++) {
      const sz = STAIR_MAIN_START_Z - (i + 0.5) * stepDepthMain;
      const sy = Y_1F + (i + 0.5) * stepRiseMain;
      this.addStaticBox(1.36, stepRiseMain, stepDepthMain + 0.04, walnutMat, stairCenterX, sy, sz, false);
      this.addStaticBox(0.86, 0.02, stepDepthMain * 0.92, velvetFloorMat, stairCenterX, sy + stepRiseMain * 0.5 + 0.01, sz, false);
      this.addStaticBox(0.88, 0.02, 0.02, brassMat, stairCenterX, sy + stepRiseMain * 0.5 + 0.015, sz - stepDepthMain * 0.45, false);
    }
    const stairAng = Math.atan2(Y_2F - Y_1F, STAIR_MAIN_START_Z - STAIR_MAIN_END_Z);
    const stairRailLen = Math.hypot(Y_2F - Y_1F, STAIR_MAIN_START_Z - STAIR_MAIN_END_Z);
    for (const rx of [STAIR_MAIN_MIN_X + 0.04, STAIR_MAIN_MAX_X - 0.04]) {
      const rail = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.06, 0.06, stairRailLen)), walnutMat);
      rail.position.set(rx, (Y_1F + Y_2F) * 0.5 + 0.9, (STAIR_MAIN_START_Z + STAIR_MAIN_END_Z) * 0.5);
      rail.rotation.x = stairAng;
      this.scene.add(rail);
      for (let b = 0; b <= 7; b++) {
        const t = b / 7;
        const bz = THREE.MathUtils.lerp(STAIR_MAIN_START_Z, STAIR_MAIN_END_Z, t);
        const by = THREE.MathUtils.lerp(Y_1F, Y_2F, t);
        this.addStaticBox(0.036, 0.9, 0.036, walnutMat, rx, by + 0.45, bz, false);
      }
    }

    // =========================================================================
    // BASEMENT STAIRCASE (1F <-> BASEMENT: x=14.7..16.3, z=7.9 -> 11.4)
    // =========================================================================
    const stepsBase = 14;
    const stepRiseBase = (Y_1F - Y_BASEMENT) / stepsBase;
    const stepDepthBase = (STAIR_BASE_BOT_Z - STAIR_BASE_TOP_Z) / stepsBase;
    for (let i = 0; i < stepsBase; i++) {
      const sz = STAIR_BASE_TOP_Z + (i + 0.5) * stepDepthBase;
      const sy = Y_1F - (i + 0.5) * stepRiseBase;
      this.addStaticBox(1.52, stepRiseBase, stepDepthBase + 0.04, walnutMat, 15.5, sy, sz, false);
    }

    // =========================================================================
    // ROOM CEILING LAMPS (12 Lights Matching HOUSE4_WALL_SWITCH_CONFIGS!)
    // =========================================================================
    this.addRoomLamp('h4_lamp_hall', NAMES.rooms.grandHall, 11.7, 3.15, 13.0, 0xffe6ba, 0.52, 1.55, true);
    this.addRoomLamp('h4_lamp_living', NAMES.rooms.mansionLiving, 4.4, 3.15, 8.0, 0xffe3b3, 0.48, 1.5, true);
    this.addRoomLamp('h4_lamp_dining', NAMES.rooms.mansionDining, 11.6, 3.15, 7.8, 0xffe0a8, 0.48, 1.48, true);
    this.addRoomLamp('h4_lamp_kitchen', NAMES.rooms.mansionKitchen, 11.6, 3.15, 2.6, 0xf2f7ff, 0.46, 1.4, true);
    this.addRoomLamp('h4_lamp_study', NAMES.rooms.mansionStudy, 16.6, 3.15, 6.2, 0xffd89e, 0.45, 1.38, true);
    this.addRoomLamp('h4_lamp_garage', NAMES.rooms.mansionGarage, 21.4, 3.15, 10.4, 0xe8f2ff, 0.46, 1.35, true);
    this.addRoomLamp('h4_lamp_toilet', NAMES.rooms.mansionToilet1F, 18.8, 3.15, 2.4, 0xf2f7ff, 0.44, 1.32, true);

    this.addRoomLamp('h4_lamp_gallery', NAMES.rooms.trophyGallery, 21.6, 6.25, 8.0, 0xffe0aa, 0.46, 1.45, true);
    this.addRoomLamp('h4_lamp_heir', NAMES.rooms.heirRoom, 3.4, 6.25, 2.7, 0xffe6bd, 0.46, 1.42, true);
    this.addRoomLamp('h4_lamp_parents', NAMES.rooms.parentsSuite, 11.0, 6.25, 2.6, 0xffdcae, 0.46, 1.42, true);
    this.addRoomLamp('h4_lamp_guest', NAMES.rooms.guestRoom, 19.6, 6.25, 2.6, 0xffebd1, 0.44, 1.36, true);
    this.addRoomLamp('h4_lamp_cellar', NAMES.rooms.wineCellar, 9.6, -0.15, 5.2, 0xffcf94, 0.85, 1.45, true);

    // =========================================================================
    // REGISTER ALL 16 NAVAUDIT ROOMS
    // =========================================================================
    this.roomDefs.push(
      { id: 'grandHall', name: NAMES.rooms.grandHall, floor: '1F', anchor: { x: 11.7, z: 13.8 }, bounds: { minX: 5.3, maxX: 14.5, minZ: 10.5, maxZ: 15.9 } },
      { id: 'mansionToilet1F', name: NAMES.rooms.mansionToilet1F, floor: '1F', anchor: { x: 16.8, z: 2.8 }, bounds: { minX: 14.5, maxX: 23.9, minZ: 0.1, maxZ: 4.7 } },
      { id: 'mansionLiving', name: NAMES.rooms.mansionLiving, floor: '1F', anchor: { x: 6.8, z: 8.0 }, bounds: { minX: 0.1, maxX: 8.7, minZ: 5.3, maxZ: 10.7 } },
      { id: 'mansionDining', name: NAMES.rooms.mansionDining, floor: '1F', anchor: { x: 11.6, z: 6.4 }, bounds: { minX: 8.9, maxX: 14.5, minZ: 5.3, maxZ: 10.3 } },
      { id: 'mansionKitchen', name: NAMES.rooms.mansionKitchen, floor: '1F', anchor: { x: 11.4, z: 4.35 }, bounds: { minX: 8.9, maxX: 14.3, minZ: 0.1, maxZ: 5.1 } },
      { id: 'mansionStudy', name: NAMES.rooms.mansionStudy, floor: '1F', anchor: { x: 15.55, z: 6.15 }, bounds: { minX: 14.6, maxX: 18.7, minZ: 4.9, maxZ: 7.5 } },
      { id: 'securityRoom', name: NAMES.rooms.securityRoom, floor: '1F', anchor: { x: 17.6, z: 9.7 }, bounds: { minX: 16.6, maxX: 18.7, minZ: 7.7, maxZ: 10.9 } },
      { id: 'mansionGarage', name: NAMES.rooms.mansionGarage, floor: '1F', anchor: { x: 20.0, z: 7.2 }, bounds: { minX: 18.9, maxX: 23.9, minZ: 4.9, maxZ: 15.9 } },

      { id: 'landing2FMansion', name: NAMES.rooms.landing2FMansion, floor: '2F', anchor: { x: 11.4, z: 7.6 }, bounds: { minX: 8.6, maxX: 15.1, minZ: 5.3, maxZ: 15.9 } },
      { id: 'heirRoom', name: NAMES.rooms.heirRoom, floor: '2F', anchor: { x: 3.4, z: 2.8 }, bounds: { minX: 0.1, maxX: 6.7, minZ: 0.1, maxZ: 5.4 } },
      { id: 'guestRoom', name: NAMES.rooms.guestRoom, floor: '2F', anchor: { x: 19.6, z: 2.8 }, bounds: { minX: 15.3, maxX: 23.9, minZ: 0.1, maxZ: 5.1 } },
      { id: 'parentsSuite', name: NAMES.rooms.parentsSuite, floor: '2F', anchor: { x: 11.0, z: 3.0 }, bounds: { minX: 6.9, maxX: 15.1, minZ: 0.1, maxZ: 5.1 } },
      { id: 'trophyGallery', name: NAMES.rooms.trophyGallery, floor: '2F', anchor: { x: 20.4, z: 7.3 }, bounds: { minX: 19.5, maxX: 23.9, minZ: 5.3, maxZ: 10.4 } },
      { id: 'mansionBalcony', name: NAMES.rooms.mansionBalcony, floor: '2F', anchor: { x: 11.4, z: 16.8 }, bounds: { minX: 8.1, maxX: 14.7, minZ: 16.0, maxZ: 17.7 } },

      { id: 'wineCellar', name: NAMES.rooms.wineCellar, floor: 'BASEMENT', anchor: { x: 9.8, z: 4.8 }, bounds: { minX: 4.9, maxX: 14.5, minZ: 2.1, maxZ: 7.5 } },
      { id: 'basementVault', name: NAMES.rooms.basementVault, floor: 'BASEMENT', anchor: { x: 7.75, z: 10.8 }, bounds: { minX: 4.9, maxX: 8.7, minZ: 7.7, maxZ: 13.9 } }
    );
  }

  private addRoomLamp(
    id: string,
    label: string,
    x: number,
    y: number,
    z: number,
    color: number,
    dayIntensity: number,
    nightIntensity: number,
    defaultOn = true
  ): void {
    const shadeMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#f8f0dc', roughness: 0.45 }));
    const bulbMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: defaultOn ? '#fff7dc' : '#55524b',
        emissive: defaultOn ? color : 0x000000,
        emissiveIntensity: defaultOn ? 0.55 : 0,
        roughness: 0.25,
      })
    );
    const shade = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.14, 0.3, 0.16, 12)), shadeMat);
    shade.position.set(x, y, z);
    const bulb = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.075, 10, 8)), bulbMat);
    bulb.position.set(x, y - 0.08, z);

    const poolMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: defaultOn ? 0.08 : 0,
        depthWrite: false,
      })
    );
    const pool = new THREE.Mesh(this.trackGeo(new THREE.CircleGeometry(1.75, 16)), poolMat);
    pool.rotation.x = -Math.PI * 0.5;
    const floorY = y < 0 ? Y_BASEMENT + 0.02 : y > 4.0 ? Y_2F + 0.02 : Y_1F + 0.02;
    pool.position.set(x, floorY, z);
    pool.userData.__skipAnimeOutline = true;

    this.scene.add(shade, bulb, pool);
    this.roomLights.push({
      id,
      label,
      pos: new THREE.Vector3(x, y - 0.32, z),
      color,
      dayIntensity,
      nightIntensity,
      distance: 11.5,
      isOn: defaultOn,
      bulbMat,
      shadeMat,
      poolMat,
    });
  }

  private buildGroundFloorProps(): void {
    const walnutMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#6b4226', roughness: 0.6 }));
    const oakMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#a87444', roughness: 0.56 }));
    const whitePorcMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.24 }));
    const metalMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.34, metalness: 0.72 }));
    const brassMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#dcb85c', roughness: 0.25, metalness: 0.82 }));
    const glassMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({ color: '#d7eefc', transparent: true, opacity: 0.42, roughness: 0.1 })
    );
    const goldMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.22, metalness: 0.78 }));
    const creamFabMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#f4ecd8', roughness: 0.86 }));
    const purpleFabMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#7e3af2', roughness: 0.82 }));
    const rugMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#e6d8be', roughness: 0.9 }));

    // -------------------------------------------------------------------------
    // 1. GRAND ENTRANCE HALL (Chandelier, Palms, Mirror & Console Tables)
    // -------------------------------------------------------------------------
    // 2-Tier Crystal Atrium Chandelier hanging over Open-to-Below void (x=11.5, y=5.2, z=12.0)
    const chanStem = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.035, 0.045, 1.35, 10)), brassMat);
    chanStem.position.set(11.5, 5.75, 12.0);
    const chanUpperRing = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(0.52, 0.035, 8, 18)), brassMat);
    chanUpperRing.rotation.x = Math.PI * 0.5;
    chanUpperRing.position.set(11.5, 5.25, 12.0);
    const chanLowerRing = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(0.86, 0.04, 8, 22)), brassMat);
    chanLowerRing.rotation.x = Math.PI * 0.5;
    chanLowerRing.position.set(11.5, 4.9, 12.0);
    this.scene.add(chanStem, chanUpperRing, chanLowerRing);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const crys = new THREE.Mesh(
        this.trackGeo(new THREE.OctahedronGeometry(0.09, 0)),
        this.trackMat(new THREE.MeshStandardMaterial({ color: '#fff8db', emissive: '#fde68a', emissiveIntensity: 0.45 }))
      );
      crys.position.set(11.5 + Math.cos(a) * 0.86, 4.98, 12.0 + Math.sin(a) * 0.86);
      this.scene.add(crys);
    }

    // Grand Hall Ornamental Potted Palms & Side Console flanking Dining Archway
    const buildPalmPot = (px: number, pz: number) => {
      const pot = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.24, 0.18, 0.46, 12)), walnutMat);
      pot.position.set(px, Y_1F + 0.23, pz);
      const trunk = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.05, 0.07, 0.82, 8)), oakMat);
      trunk.position.set(px, Y_1F + 0.72, pz);
      const leafMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#3f8f45', roughness: 0.72 }));
      this.scene.add(pot, trunk);
      for (let f = 0; f < 5; f++) {
        const ang = (f / 5) * Math.PI * 2;
        const frond = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.45, 0.04, 0.16)), leafMat);
        frond.position.set(px + Math.cos(ang) * 0.22, Y_1F + 1.18, pz + Math.sin(ang) * 0.22);
        frond.rotation.y = -ang;
        frond.rotation.z = 0.28;
        this.scene.add(frond);
      }
      this.staticColliders.push({ minX: px - 0.28, maxX: px + 0.28, minY: Y_1F, maxY: Y_1F + 1.35, minZ: pz - 0.28, maxZ: pz + 0.28 });
    };
    buildPalmPot(9.4, 10.95);
    buildPalmPot(14.1, 10.85);

    // -------------------------------------------------------------------------
    // 2. WEST JAPANESE TATAMI ROOMS (REAR 0..4.8 x 0..5.2 & FRONT 0..5.2 x 10.8..16.0)
    // -------------------------------------------------------------------------
    const cushionMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#3d5e48', roughness: 0.86 }));
    const buildTatamiTeaSet = (cx: number, cz: number) => {
      // Low walnut chabudai tea table
      this.addStaticBox(1.35, 0.06, 0.88, walnutMat, cx, Y_1F + 0.34, cz, true);
      for (const lx of [-0.55, 0.55]) {
        for (const lz of [-0.34, 0.34]) {
          this.addStaticBox(0.06, 0.31, 0.06, walnutMat, cx + lx, Y_1F + 0.155, cz + lz, false);
        }
      }
      for (const [qx, qz] of [
        [cx, cz - 0.72],
        [cx, cz + 0.72],
        [cx - 0.95, cz],
        [cx + 0.95, cz],
      ]) {
        this.addStaticBox(0.48, 0.07, 0.48, cushionMat, qx, Y_1F + 0.035, qz, false);
      }
    };
    buildTatamiTeaSet(2.4, 2.6);
    buildTatamiTeaSet(2.4, 13.4);

    // Rear Dining Nook Breakfast Set (x=6.8, z=2.5)
    const nTableTop = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.75, 0.75, 0.06, 18)), oakMat);
    nTableTop.position.set(6.8, Y_1F + 0.76, 2.5);
    const nTableLeg = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.12, 0.22, 0.73, 12)), walnutMat);
    nTableLeg.position.set(6.8, Y_1F + 0.365, 2.5);
    this.scene.add(nTableTop, nTableLeg);
    this.staticColliders.push({ minX: 6.05, maxX: 7.55, minY: Y_1F, maxY: Y_1F + 0.8, minZ: 1.75, maxZ: 3.25 });

    // -------------------------------------------------------------------------
    // 3. SPACIOUS LIVING ROOM (x: 0..8.8, z: 5.2..10.8 — matches Panel B.1 & Panel E!)
    // -------------------------------------------------------------------------
    this.addStaticBox(3.6, 0.014, 2.8, rugMat, 4.5, Y_1F + 0.007, 8.0, false);

    // Cream L-Shaped Sofa facing East toward Entertainment Wall & TV
    const sofa = buildCreamLShapedSofa();
    this.addPropGroup(sofa, 3.3, Y_1F, 8.0, Math.PI * 0.5);
    this.staticColliders.push({ minX: 2.35, maxX: 4.1, minY: Y_1F, maxY: Y_1F + 0.85, minZ: 6.85, maxZ: 9.15 });

    // Living Coffee Table (4 legs, lower stretcher shelf, porcelain tea tray)
    this.addStaticBox(0.75, 0.06, 1.35, walnutMat, 5.25, Y_1F + 0.42, 8.0, true);
    this.addStaticBox(0.56, 0.035, 1.14, walnutMat, 5.25, Y_1F + 0.14, 8.0, false);
    for (const lx of [4.94, 5.56]) {
      for (const lz of [7.42, 8.58]) {
        this.addStaticBox(0.055, 0.39, 0.055, walnutMat, lx, Y_1F + 0.195, lz, false);
      }
    }
    this.addStaticBox(0.32, 0.025, 0.44, brassMat, 5.25, Y_1F + 0.46, 8.0, false);
    const teaPot = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.06, 0.08, 0.11, 10)), whitePorcMat);
    teaPot.position.set(5.25, Y_1F + 0.52, 7.92);
    const teaCup = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.04, 0.03, 0.06, 10)), whitePorcMat);
    teaCup.position.set(5.25, Y_1F + 0.50, 8.10);
    this.scene.add(teaPot, teaCup);

    // Entertainment Media Console & Interactive Flat-Screen TV along Living East Wall (x=8.38, z=6.25 facing -X!)
    this.addStaticBox(0.55, 0.46, 1.65, walnutMat, 8.38, Y_1F + 0.31, 6.25, true);
    for (const lx of [8.16, 8.60]) {
      for (const lz of [5.50, 7.00]) {
        this.addStaticBox(0.05, 0.08, 0.05, brassMat, lx, Y_1F + 0.04, lz, false);
      }
    }
    for (const dz of [5.72, 6.25, 6.78]) {
      this.addStaticBox(0.04, 0.03, 0.24, brassMat, 8.09, Y_1F + 0.34, dz, false);
    }
    this.addStaticBox(0.14, 0.14, 0.34, metalMat, 8.38, Y_1F + 0.61, 6.25, false);
    this.addStaticBox(0.08, 0.78, 1.28, metalMat, 8.38, Y_1F + 1.05, 6.25, false);
    this.tvScreenMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#1b2029',
        emissive: this.tvOn ? '#38bdf8' : '#000000',
        emissiveIntensity: this.tvOn ? 0.65 : 0,
        roughness: 0.22,
      })
    );
    this.addStaticBox(0.09, 0.68, 1.16, this.tvScreenMat, 8.35, Y_1F + 1.05, 6.25, false);

    // -------------------------------------------------------------------------
    // 4. FORMAL DINING AREA (x: 8.8..14.55, z: 5.2..10.4 — matches Panel E!)
    // Grand Walnut Banquet Table top MUST be y = 1.04 so `note_h4_invitation` (y=1.05) rests flush!
    // -------------------------------------------------------------------------
    this.addStaticBox(2.55, 0.07, 1.18, walnutMat, 11.6, Y_1F + 0.755, 7.8, true); // top = 0.25 + 0.79 = 1.04!
    this.addStaticBox(2.34, 0.06, 0.98, walnutMat, 11.6, Y_1F + 0.69, 7.8, false); // sculpted table apron
    for (const px of [10.6, 12.6]) {
      for (const pz of [7.35, 8.25]) {
        this.addStaticBox(0.09, 0.72, 0.09, walnutMat, px, Y_1F + 0.36, pz, false);
        this.addStaticBox(0.11, 0.06, 0.11, brassMat, px, Y_1F + 0.03, pz, false);
      }
    }
    this.addStaticBox(0.09, 0.07, 0.9, walnutMat, 10.6, Y_1F + 0.14, 7.8, false);
    this.addStaticBox(0.09, 0.07, 0.9, walnutMat, 12.6, Y_1F + 0.14, 7.8, false);
    this.addStaticBox(2.0, 0.05, 0.07, walnutMat, 11.6, Y_1F + 0.14, 7.8, false);

    // Sculpted Dining Centerpiece (table runner + gold candelabra clear of note_h4_invitation at 11.6, 1.05, 7.8!)
    this.addStaticBox(1.85, 0.012, 0.28, creamFabMat, 11.6, Y_1F + 0.796, 7.8, false);
    const candBase = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.06, 0.11, 0.18, 10)), brassMat);
    candBase.position.set(12.2, Y_1F + 0.89, 7.8);
    this.scene.add(candBase);

    // 6 Grounded 4-Legged Walnut & Upholstered Dining Chairs (ZERO floating parts!)
    for (const cx of [10.85, 11.6, 12.35]) {
      for (const side of [-1, 1] as const) {
        const cz = 7.8 + side * 0.80;
        const chair = new THREE.Group();
        // 4 sturdy tapered legs touching Y_1F cleanly
        for (const lx of [-0.175, 0.175]) {
          for (const lz of [-0.175, 0.175]) {
            const leg = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.048, 0.44, 0.048)), walnutMat);
            leg.position.set(lx, 0.22, lz);
            leg.castShadow = true;
            chair.add(leg);
          }
          // Side stretcher rails
          const sRail = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.032, 0.032, 0.34)), walnutMat);
          sRail.position.set(lx, 0.14, 0);
          chair.add(sRail);
        }
        // Seat wood frame apron & plush cream seat cushion
        const seatFrame = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.43, 0.055, 0.43)), walnutMat);
        seatFrame.position.set(0, 0.44, 0);
        const cushion = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.39, 0.05, 0.39)), creamFabMat);
        cushion.position.set(0, 0.485, 0);
        // Twin back stiles, crest rail & padded back splat
        for (const sx of [-0.175, 0.175]) {
          const stile = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.048, 0.52, 0.05)), walnutMat);
          stile.position.set(sx, 0.72, side * 0.18);
          chair.add(stile);
        }
        const topRail = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.42, 0.08, 0.05)), walnutMat);
        topRail.position.set(0, 0.94, side * 0.18);
        const backPad = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.30, 0.34, 0.045)), creamFabMat);
        backPad.position.set(0, 0.72, side * 0.18);
        chair.add(seatFrame, cushion, topRail, backPad);
        this.addPropGroup(chair, cx, Y_1F, cz, 0);
      }
    }

    // Illuminated Porcelain China Cabinet (x=14.08, z=7.8 -> holds `vault_key_a`!)
    this.addStaticBox(0.52, 2.04, 1.48, walnutMat, 14.15, Y_1F + 1.02, 7.8, true);
    this.chinaDoorPivot = new THREE.Group();
    this.chinaDoorPivot.position.set(13.86, Y_1F + 1.15, 7.12);
    const cDoor = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.04, 1.45, 1.32)), glassMat);
    cDoor.position.set(0, 0, 0.66);
    this.chinaDoorPivot.add(cDoor);
    if (this.chinaCabinetOpen) this.chinaDoorPivot.rotation.y = 1.4;
    this.scene.add(this.chinaDoorPivot);
    const cPlate = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.18, 0.18, 0.04, 16)), whitePorcMat);
    cPlate.rotation.z = Math.PI * 0.5;
    cPlate.position.set(14.06, Y_1F + 1.35, 7.8);
    this.scene.add(cPlate);

    // -------------------------------------------------------------------------
    // 5. MODERN KITCHEN (x: 8.8..14.4, z: 0.0..5.2 — matches Panel E Kitchen!)
    // -------------------------------------------------------------------------
    const kCounter = buildDetailedKitchenCounter(3.4);
    this.addPropGroup(kCounter, 11.4, Y_1F, 0.42, 0);
    this.staticColliders.push({ minX: 9.65, maxX: 13.15, minY: Y_1F, maxY: Y_1F + 0.92, minZ: 0.08, maxZ: 0.85 });
    // Stainless steel range hood & upper cabinetry over Kitchen counter
    this.addStaticBox(1.15, 0.24, 0.62, metalMat, 11.4, Y_1F + 2.04, 0.45, false);
    this.addStaticBox(0.38, 0.65, 0.38, metalMat, 11.4, Y_1F + 2.48, 0.34, false);

    // Stainless Steel Double-Door Fridge (East Kitchen wall x=13.92, z=1.45)
    this.addStaticBox(0.75, 1.98, 0.96, metalMat, 13.94, Y_1F + 0.99, 1.45, true);
    this.addStaticBox(0.03, 0.52, 0.03, whitePorcMat, 13.55, Y_1F + 1.25, 1.35, false);
    this.addStaticBox(0.03, 0.52, 0.03, whitePorcMat, 13.55, Y_1F + 1.25, 1.55, false);
    this.addStaticBox(0.03, 0.28, 0.22, this.trackMat(new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.35 })), 13.55, Y_1F + 1.32, 1.18, false);

    // Center Kitchen Breakfast Island + 2 Grounded Chrome/Oak Bar Stools (x=11.4, z=2.9)
    this.addStaticBox(1.55, 0.86, 0.88, oakMat, 11.4, Y_1F + 0.43, 2.9, true);
    this.addStaticBox(1.62, 0.06, 0.94, whitePorcMat, 11.4, Y_1F + 0.88, 2.9, false);
    const bowl = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.18, 0.11, 0.09, 12)), whitePorcMat);
    bowl.position.set(11.4, Y_1F + 0.955, 2.9);
    this.scene.add(bowl);
    for (const sx of [10.95, 11.85]) {
      const stool = new THREE.Group();
      const sBase = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.18, 0.20, 0.04, 14)), metalMat);
      sBase.position.y = 0.02;
      const sStem = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.58, 10)), metalMat);
      sStem.position.y = 0.31;
      const sFoot = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(0.14, 0.014, 6, 14)), metalMat);
      sFoot.rotation.x = Math.PI * 0.5;
      sFoot.position.y = 0.22;
      const sSeat = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.17, 0.16, 0.06, 14)), creamFabMat);
      sSeat.position.y = 0.62;
      stool.add(sBase, sStem, sFoot, sSeat);
      this.addPropGroup(stool, sx, Y_1F, 3.62, 0);
    }

    // Dumbwaiter Hoist Shaft (1F Kitchen South-West alcove x=9.45, z=4.65 -> hoists Part 2!)
    this.addStaticBox(0.86, 2.95, 0.82, walnutMat, 9.45, Y_1F + 1.475, 4.72, true);
    this.dumbwaiterTrayMesh = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.62, 0.06, 0.6)), oakMat);
    this.dumbwaiterTrayMesh.position.set(9.45, this.dumbwaiterFloor === '1F' ? Y_1F + 0.95 : Y_2F + 0.95, 4.72);
    this.scene.add(this.dumbwaiterTrayMesh);
    this.dumbwaiterDoor1FPivot = new THREE.Group();
    this.dumbwaiterDoor1FPivot.position.set(9.12, Y_1F + 1.05, 4.29);
    const dw1Mesh = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.64, 0.64, 0.04)), brassMat);
    dw1Mesh.position.set(0.32, 0, 0);
    this.dumbwaiterDoor1FPivot.add(dw1Mesh);
    if (this.dumbwaiterDoor1FOpen) this.dumbwaiterDoor1FPivot.rotation.y = -1.45;
    this.scene.add(this.dumbwaiterDoor1FPivot);

    this.addPartOrb(
      'part_h4_dumbwaiter',
      NAMES.parts.dumbwaiterPart,
      'mansionKitchen',
      new THREE.Vector3(9.45, this.dumbwaiterFloor === '1F' ? Y_1F + 1.15 : Y_2F + 1.15, this.dumbwaiterFloor === '1F' ? 4.72 : 5.45),
      () => this.dumbwaiterFloor === '2F'
    );

    // -------------------------------------------------------------------------
    // 6. LAUNDRY / WASHROOM (14.4..19.2 x 0..4.8) & LUXURY BATHROOM (19.2..24.0 x 0..4.8)
    // -------------------------------------------------------------------------
    // Sculpted Twin Vanity, Porcelain Basins, Chrome Taps & Framed Mirror in Washroom
    this.addStaticBox(1.55, 0.78, 0.58, walnutMat, 16.6, Y_1F + 0.39, 0.42, true);
    this.addStaticBox(1.62, 0.06, 0.64, whitePorcMat, 16.6, Y_1F + 0.81, 0.42, false);
    for (const bx of [16.2, 17.0]) {
      const basin = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.20, 0.16, 0.07, 14)), whitePorcMat);
      basin.position.set(bx, Y_1F + 0.86, 0.45);
      const tap = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.018, 0.022, 0.14, 8)), metalMat);
      tap.position.set(bx, Y_1F + 0.91, 0.26);
      this.scene.add(basin, tap);
    }
    this.addStaticBox(1.48, 0.98, 0.04, walnutMat, 16.6, Y_1F + 1.5, 0.10, false);
    this.addStaticBox(1.36, 0.86, 0.06, glassMat, 16.6, Y_1F + 1.5, 0.11, false);

    // Detailed Front-Loading Washer & Dryer with Chrome Drum Portholes & Control Fascias
    for (const wz of [0.95, 1.78]) {
      this.addStaticBox(0.68, 0.9, 0.72, whitePorcMat, 18.78, Y_1F + 0.45, wz, true);
      this.addStaticBox(0.03, 0.14, 0.66, metalMat, 18.43, Y_1F + 0.82, wz, false);
      const drumRing = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(0.18, 0.026, 8, 16)), metalMat);
      drumRing.rotation.y = Math.PI * 0.5;
      drumRing.position.set(18.43, Y_1F + 0.44, wz);
      const drumGlass = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.16, 0.16, 0.03, 14)), glassMat);
      drumGlass.rotation.z = Math.PI * 0.5;
      drumGlass.position.set(18.43, Y_1F + 0.44, wz);
      this.scene.add(drumRing, drumGlass);
    }

    // Luxury Bathroom (19.2..24.0, 0..4.8 — matches Panel E Bathroom!)
    // Sculpted Soaking Bathtub with Rim, Water, & Chrome Faucet Column
    this.addStaticBox(1.85, 0.56, 1.05, whitePorcMat, 22.5, Y_1F + 0.28, 1.05, true);
    this.addStaticBox(1.92, 0.06, 1.12, whitePorcMat, 22.5, Y_1F + 0.58, 1.05, false);
    this.addStaticBox(1.58, 0.12, 0.82, this.trackMat(new THREE.MeshStandardMaterial({ color: '#7dd3fc', roughness: 0.12 })), 22.5, Y_1F + 0.55, 1.05, false);
    const bathSpout = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.024, 0.028, 0.22, 8)), metalMat);
    bathSpout.position.set(21.75, Y_1F + 0.69, 1.05);
    this.scene.add(bathSpout);

    // Crisp Porcelain Toilet beside Bathroom Vanity (x=20.15, z=4.15)
    const tBowl = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.20, 0.15, 0.42, 12)), whitePorcMat);
    tBowl.position.set(20.15, Y_1F + 0.21, 4.15);
    const tTank = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.42, 0.46, 0.22)), whitePorcMat);
    tTank.position.set(20.15, Y_1F + 0.55, 4.38);
    this.scene.add(tBowl, tTank);
    this.staticColliders.push({ minX: 19.9, maxX: 20.4, minY: Y_1F, maxY: Y_1F + 0.8, minZ: 3.9, maxZ: 4.5 });

    // Framed Glass Walk-In Shower Enclosure + Chrome Rain Showerhead (x=22.9, z=3.7)
    this.addStaticBox(1.15, 2.05, 0.04, glassMat, 22.9, Y_1F + 1.025, 3.05, false);
    this.addStaticBox(0.04, 2.05, 1.3, glassMat, 22.35, Y_1F + 1.025, 3.7, false);
    this.addStaticBox(0.06, 2.08, 0.06, metalMat, 22.35, Y_1F + 1.04, 3.05, false);
    this.addStaticBox(0.06, 2.08, 0.06, metalMat, 23.45, Y_1F + 1.04, 3.05, false);
    const showerHead = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.11, 0.08, 0.04, 10)), metalMat);
    showerHead.position.set(23.5, Y_1F + 2.05, 3.7);
    this.scene.add(showerHead);

    // Bathroom Sink Vanity + Brass Framed Mirror (x=20.4, z=0.45)
    this.addStaticBox(1.25, 0.78, 0.56, walnutMat, 20.4, Y_1F + 0.39, 0.42, true);
    this.addStaticBox(1.30, 0.06, 0.62, whitePorcMat, 20.4, Y_1F + 0.81, 0.42, false);
    this.addStaticBox(1.16, 0.90, 0.04, brassMat, 20.4, Y_1F + 1.48, 0.10, false);
    this.addStaticBox(1.06, 0.80, 0.06, glassMat, 20.4, Y_1F + 1.48, 0.11, false);

    // -------------------------------------------------------------------------
    // 7. STUDY & STORAGE (14.55..18.8 x 4.8..7.6) + SECRET SECURITY ROOM (16.5..18.8 x 7.6..11.0)
    // -------------------------------------------------------------------------
    // Mahogany Executive Study Desk relocated CLEAR of doorway to (17.15, Y_1F, 6.15) -> top y = 1.015 for `note_h4_ledger` (1.03)!
    const studyDesk = new THREE.Group();
    const dTop = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.74, 0.05, 1.25)), walnutMat);
    dTop.position.set(0, 0.74, 0);
    const dLeftPed = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.64, 0.71, 0.36)), walnutMat);
    dLeftPed.position.set(0, 0.355, -0.42);
    const dRightPed = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.64, 0.71, 0.36)), walnutMat);
    dRightPed.position.set(0, 0.355, 0.42);
    for (const pz of [-0.42, 0.42]) {
      for (const py of [0.22, 0.46]) {
        const pull = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.03, 0.025, 0.10)), brassMat);
        pull.position.set(0.33, py, pz);
        studyDesk.add(pull);
      }
    }
    const lStem = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.02, 0.04, 0.28, 8)), brassMat);
    lStem.position.set(-0.18, 0.9, -0.35);
    const lShade = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.18, 0.09, 0.14)),
      this.trackMat(new THREE.MeshStandardMaterial({ color: '#1b6d44', emissive: '#34d399', emissiveIntensity: 0.22, roughness: 0.25 }))
    );
    lShade.position.set(-0.16, 1.05, -0.35);
    studyDesk.add(dTop, dLeftPed, dRightPed, lStem, lShade);
    this.addPropGroup(studyDesk, 17.15, Y_1F, 6.15);
    this.staticColliders.push({ minX: 16.76, maxX: 17.54, minY: Y_1F, maxY: Y_1F + 0.85, minZ: 5.5, maxZ: 6.8 });

    // Grounded Executive Study Chair tucked neatly behind desk (x=17.80, z=6.15)
    const execChair = new THREE.Group();
    const cStarA = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.46, 0.04, 0.05)), metalMat);
    cStarA.position.y = 0.02;
    const cStarB = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.05, 0.04, 0.46)), metalMat);
    cStarB.position.y = 0.02;
    const cStem = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.03, 0.03, 0.40, 8)), metalMat);
    cStem.position.y = 0.22;
    const cSeat = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.44, 0.07, 0.46)), walnutMat);
    cSeat.position.y = 0.44;
    const cBack = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.07, 0.52, 0.42)), walnutMat);
    cBack.position.set(0.20, 0.72, 0);
    execChair.add(cStarA, cStarB, cStem, cSeat, cBack);
    this.addPropGroup(execChair, 17.80, Y_1F, 6.15, 0);

    // Storage Crates tucked neatly in Study/Storage North-East corner (x=18.2, z=7.05)
    const crate1 = buildSlattedDeliveryCrate(0xc89958, 0.58);
    this.addPropGroup(crate1, 18.2, Y_1F, 7.05);
    this.staticColliders.push({ minX: 17.82, maxX: 18.58, minY: Y_1F, maxY: Y_1F + 0.65, minZ: 6.72, maxZ: 7.38 });

    // Secret Security Room Monitor Console Desk at (17.95, Y_1F, 8.10) -> top y=1.035 for `note_h4_security_log`!
    this.addStaticBox(0.98, 0.785, 0.42, metalMat, 17.95, Y_1F + 0.3925, 8.1, true);

    // Live 8-Camera Monitor Wall inside Security Room (North wall x=17.65, z=7.78)
    this.addStaticBox(1.75, 1.15, 0.12, metalMat, 17.65, Y_1F + 1.8, 7.75, false);
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 256;
      this.monitorCanvas = c;
      this.monitorCtx = c.getContext('2d');
      this.monitorTex = new THREE.CanvasTexture(c);
      this.monitorTex.colorSpace = THREE.SRGBColorSpace;
    }
    const monMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#ffffff',
        ...(this.monitorTex ? { map: this.monitorTex } : { color: '#103824' }),
      })
    );
    this.addStaticBox(1.62, 1.02, 0.14, monMat, 17.65, Y_1F + 1.8, 7.78, false);

    // Security Room Keycard Override Console (East wall x=18.68, z=9.4)
    this.addStaticBox(0.14, 0.68, 0.9, metalMat, 18.68, Y_1F + 1.38, 9.4, false);
    for (const [bz, col] of [[9.18, '#ef4444'], [9.42, '#f59e0b'], [9.66, '#10b981']] as Array<[number, string]>) {
      this.addStaticBox(0.16, 0.08, 0.08, this.trackMat(new THREE.MeshBasicMaterial({ color: col })), 18.66, Y_1F + 1.38, bz, false);
    }

    // Part 3 inside Security Room
    this.addPartOrb(
      'part_h4_security',
      NAMES.parts.securityPart,
      'securityRoom',
      new THREE.Vector3(17.95, Y_1F + 1.12, 10.2),
      () => this.bookshelfOpen
    );

    // -------------------------------------------------------------------------
    // 8. KARAOKE ROOM (x: 14.55..18.8, z: 11.2..16.0 — matches Panel E Karaoke Room!)
    // -------------------------------------------------------------------------
    // Purple Tufted L-Sofa with Brass Feet, Segmented Seat Cushions & Armrests
    this.addStaticBox(0.75, 0.34, 2.4, purpleFabMat, 18.28, Y_1F + 0.23, 13.6, true);
    this.addStaticBox(0.18, 0.84, 2.4, purpleFabMat, 18.58, Y_1F + 0.48, 13.6, false);
    this.addStaticBox(1.4, 0.34, 0.75, purpleFabMat, 17.6, Y_1F + 0.23, 14.8, true);
    this.addStaticBox(1.4, 0.84, 0.18, purpleFabMat, 17.6, Y_1F + 0.48, 15.1, false);
    for (const fy of [12.48, 13.6, 14.72]) {
      this.addStaticBox(0.06, 0.07, 0.06, goldMat, 17.95, Y_1F + 0.035, fy, false);
      this.addStaticBox(0.06, 0.07, 0.06, goldMat, 18.60, Y_1F + 0.035, fy, false);
    }
    // Grounded 4-Legged Party Table + Pitcher & Drinks
    this.addStaticBox(0.65, 0.05, 1.1, walnutMat, 17.2, Y_1F + 0.42, 13.5, true);
    for (const tx of [16.92, 17.48]) {
      for (const tz of [13.02, 13.98]) {
        this.addStaticBox(0.05, 0.39, 0.05, walnutMat, tx, Y_1F + 0.195, tz, false);
      }
    }
    const g1 = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.04, 0.03, 0.10, 8)), glassMat);
    g1.position.set(17.18, Y_1F + 0.495, 13.38);
    const g2 = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.04, 0.03, 0.10, 8)), glassMat);
    g2.position.set(17.24, Y_1F + 0.495, 13.62);
    this.scene.add(g1, g2);

    // Wall Karaoke TV & Sculpted Tower Speakers with Dual Woofer Cones + Mirror Disco Sphere (clear of z=11.9..13.25 doorway)
    this.addStaticBox(0.1, 0.85, 1.45, metalMat, 14.72, Y_1F + 1.35, 14.35, false);
    this.addStaticBox(0.12, 0.72, 1.32, this.trackMat(new THREE.MeshStandardMaterial({ color: '#c084fc', emissive: '#9333ea', emissiveIntensity: 0.38 })), 14.74, Y_1F + 1.35, 14.35, false);
    for (const sz of [13.48, 15.25]) {
      this.addStaticBox(0.32, 1.18, 0.34, metalMat, 14.82, Y_1F + 0.59, sz, true);
      const woofer = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 0.03, 12)), brassMat);
      woofer.rotation.z = Math.PI * 0.5;
      woofer.position.set(14.99, Y_1F + 0.44, sz);
      const tweeter = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 10)), brassMat);
      tweeter.rotation.z = Math.PI * 0.5;
      tweeter.position.set(14.99, Y_1F + 0.86, sz);
      this.scene.add(woofer, tweeter);
    }
    const discoSphere = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.16, 12, 10)), metalMat);
    discoSphere.position.set(16.7, Y_1F + 2.65, 13.6);
    this.scene.add(discoSphere);
    // Gold Star Karaoke Award Mic Stand
    const micBase = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.12, 0.14, 0.04, 10)), metalMat);
    micBase.position.set(15.65, Y_1F + 0.02, 13.6);
    const micStand = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.02, 0.025, 1.15, 8)), goldMat);
    micStand.position.set(15.65, Y_1F + 0.595, 13.6);
    const micHead = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.045, 8, 8)), metalMat);
    micHead.position.set(15.65, Y_1F + 1.19, 13.6);
    this.scene.add(micBase, micStand, micHead);

    // Junction Box #2 (East Grand Hall Wall at x=14.42, z=14.9)
    this.addStaticBox(0.12, 0.44, 0.34, metalMat, 14.42, Y_1F + 1.38, 14.9, false);
  }

  private buildGarageAndSedan(): void {
    const sedanMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#4658a6', roughness: 0.24, metalness: 0.52 }));
    const trimMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#2b303a', roughness: 0.45 }));
    const tireMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#1b1d22', roughness: 0.85 }));
    const redMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.4 }));
    const metalMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#8892a0', roughness: 0.35, metalness: 0.7 }));
    const glassMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({ color: '#9cd2ef', transparent: true, opacity: 0.52, roughness: 0.1 })
    );

    // Ribbed Garage Roll-Up Door at South street wall (x=21.4, z=15.92)
    this.addStaticBox(3.8, 2.35, 0.1, metalMat, 21.4, Y_1F + 1.18, 15.92, false);
    for (let r = 0; r < 6; r++) {
      this.addStaticBox(3.75, 0.03, 0.12, trimMat, 21.4, Y_1F + 0.35 + r * 0.32, 15.9, false);
    }

    // Suneo's Blue-Purple Luxury Sedan parked cleanly in South-East Garage (x=21.6, z=11.6 facing South!)
    const cx = 21.6;
    const cz = 11.6;
    this.addStaticBox(1.82, 0.48, 4.1, sedanMat, cx, Y_1F + 0.46, cz, true);
    this.addStaticBox(1.84, 0.16, 0.14, trimMat, cx, Y_1F + 0.28, cz + 2.08, false);
    this.addStaticBox(1.84, 0.16, 0.14, trimMat, cx, Y_1F + 0.28, cz - 2.08, false);
    this.addStaticBox(0.95, 0.18, 0.08, metalMat, cx, Y_1F + 0.44, cz + 2.06, false);
    this.addStaticBox(1.58, 0.48, 2.15, sedanMat, cx, Y_1F + 0.92, cz - 0.1, false);
    this.addStaticBox(1.52, 0.36, 0.12, glassMat, cx, Y_1F + 0.9, cz + 0.96, false);
    this.addStaticBox(1.52, 0.36, 0.12, glassMat, cx, Y_1F + 0.9, cz - 1.16, false);
    const headLampMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#fef08a' }));
    const tailLampMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#ef4444' }));
    for (const sx of [cx - 0.64, cx + 0.64]) {
      this.addStaticBox(0.28, 0.14, 0.08, headLampMat, sx, Y_1F + 0.50, cz + 2.06, false);
      this.addStaticBox(0.28, 0.14, 0.08, tailLampMat, sx, Y_1F + 0.50, cz - 2.06, false);
      this.addStaticBox(0.14, 0.09, 0.12, sedanMat, sx + (sx > cx ? 0.32 : -0.32), Y_1F + 0.72, cz + 0.65, false);
    }
    for (const wx of [cx - 0.92, cx + 0.92]) {
      for (const wz of [cz - 1.3, cz + 1.3]) {
        const wheel = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.3, 0.3, 0.22, 14)), tireMat);
        wheel.rotation.z = Math.PI * 0.5;
        wheel.position.set(wx, Y_1F + 0.3, wz);
        const rim = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.16, 0.16, 0.24, 12)), metalMat);
        rim.rotation.z = Math.PI * 0.5;
        rim.position.set(wx, Y_1F + 0.3, wz);
        this.scene.add(wheel, rim);
      }
    }

    // Popping Trunk Lid (North rear of car at z=9.65 -> Part 6!)
    this.trunkPivot = new THREE.Group();
    this.trunkPivot.position.set(cx, Y_1F + 0.72, cz - 1.25);
    const trunkLid = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.58, 0.06, 0.85)), sedanMat);
    trunkLid.position.set(0, 0, -0.4);
    this.trunkPivot.add(trunkLid);
    if (this.trunkPopped) this.trunkPivot.rotation.x = 1.05;
    this.scene.add(this.trunkPivot);
    this.addPartOrb('part_h4_trunk', NAMES.parts.sedanPart, 'mansionGarage', new THREE.Vector3(cx, Y_1F + 0.85, cz - 1.72), () => this.trunkPopped);

    // Mechanic Workbench + Red Rolling Tool Chest against Garage North Wall (x=21.2, z=5.25)
    this.addStaticBox(1.8, 0.88, 0.58, redMat, 21.2, Y_1F + 0.44, 5.2, true);
    this.addStaticBox(0.14, 0.06, 0.14, this.trackMat(new THREE.MeshBasicMaterial({ color: '#f59e0b' })), 21.4, Y_1F + 0.9, 5.2, false);

    // Garage Side Access Door frame (x=19.2, z=15.9 -> interior yard exit)
    this.addStaticBox(0.95, 2.1, 0.1, trimMat, 19.3, Y_1F + 1.05, 15.9, false);

    // Junction Box #1 (Garage East Wall x=23.86, z=7.5)
    this.addStaticBox(0.14, 0.46, 0.36, metalMat, 23.86, Y_1F + 1.38, 7.5, false);
  }

  private buildUpstairsAndBalcony(): void {
    const walnutMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#6b4226', roughness: 0.62 }));
    const oakMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#a87444', roughness: 0.56 }));
    const blueQuiltMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#3b6cb5', roughness: 0.84 }));
    const whiteSheetMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#fbf8f0', roughness: 0.88 }));
    const goldMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#e3bc4b', roughness: 0.25, metalness: 0.8 }));
    const velvetMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#871f2e', roughness: 0.8 }));
    const glassMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({ color: '#cbe7f7', transparent: true, opacity: 0.34, roughness: 0.08, metalness: 0.1 })
    );
    this.statueCaseGlassMat = glassMat;

    // -------------------------------------------------------------------------
    // 1. 2F SUNEO'S BEDROOM (x: 0..6.8, z: 0..5.5 — matches Panel B.2 & Panel E!)
    // -------------------------------------------------------------------------
    // Royal Blue Duvet Bed (x=1.25, Y_2F, z=3.4 -> `h4_hide_heir_bed`)
    const heirBed = new THREE.Group();
    const hb = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.08, 0.92, 1.24)), oakMat);
    hb.position.set(-0.92, 0.46, 0);
    const frame = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.9, 0.18, 1.2)), oakMat);
    frame.position.set(0, 0.22, 0);
    const mattress = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.82, 0.18, 1.12)), whiteSheetMat);
    mattress.position.set(0.02, 0.38, 0);
    const quilt = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.36, 0.11, 1.16)), blueQuiltMat);
    quilt.position.set(0.24, 0.48, 0);
    const pillow = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.34, 0.12, 0.64)), whiteSheetMat);
    pillow.position.set(-0.62, 0.52, 0);
    heirBed.add(hb, frame, mattress, quilt, pillow);
    this.addPropGroup(heirBed, 1.25, Y_2F, 3.4);
    this.staticColliders.push({ minX: 0.25, maxX: 2.25, minY: Y_2F, maxY: Y_2F + 0.65, minZ: 2.75, maxZ: 4.05 });

    // Model Shelf at North wall (x=1.85, Y_2F, z=0.58 -> top at y=4.275 for `note_h4_birthday_card` at 4.28!)
    this.addStaticBox(1.5, 0.825, 0.56, oakMat, 1.85, Y_2F + 0.4125, 0.58, true);
    const rcFus = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.06, 0.34, 8)), this.trackMat(new THREE.MeshStandardMaterial({ color: '#e11d48', roughness: 0.3 })));
    rcFus.rotation.z = Math.PI * 0.5;
    rcFus.position.set(1.4, Y_2F + 0.9, 0.55);
    const rcWing = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.1, 0.02, 0.32)), whiteSheetMat);
    rcWing.position.set(1.42, Y_2F + 0.9, 0.55);
    this.scene.add(rcFus, rcWing);

    // Suneo's Study Desk (South wall x=3.6, z=4.95)
    const sDesk = buildShizukaStudyDesk();
    this.addPropGroup(sDesk, 3.6, Y_2F, 4.95, Math.PI);
    this.staticColliders.push({ minX: 2.9, maxX: 4.3, minY: Y_2F, maxY: Y_2F + 0.9, minZ: 4.55, maxZ: 5.35 });

    // Trophy Pedestal (x=5.4, z=1.1 -> holds `vault_key_b`!)
    this.addStaticBox(0.56, 0.96, 0.56, walnutMat, 5.4, Y_2F + 0.48, 1.1, true);
    const trophyCup = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.14, 0.07, 0.32, 10)), goldMat);
    trophyCup.position.set(5.4, Y_2F + 1.12, 1.1);
    this.scene.add(trophyCup);

    // Locked 4-Symbol Glass Display Case (x=5.4, z=2.8 -> Part 5!)
    this.addStaticBox(0.75, 0.92, 0.75, walnutMat, 5.4, Y_2F + 0.46, 2.8, true);
    this.displayCaseLidPivot = new THREE.Group();
    this.displayCaseLidPivot.position.set(5.4, Y_2F + 0.92, 2.46);
    const caseHood = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.68, 0.56, 0.68)), glassMat);
    caseHood.position.set(0, 0.28, 0.34);
    this.displayCaseLidPivot.add(caseHood);
    if (this.displayCaseSolved) this.displayCaseLidPivot.rotation.x = -1.2;
    this.scene.add(this.displayCaseLidPivot);
    this.addPartOrb('part_h4_display_case', NAMES.parts.displayCasePart, 'heirRoom', new THREE.Vector3(5.4, Y_2F + 1.12, 2.8), () => this.displayCaseSolved);

    // -------------------------------------------------------------------------
    // 2. 2F PARENTS' BEDROOM (x: 6.8..15.2, z: 0..5.2 — matches Panel E!)
    // -------------------------------------------------------------------------
    const pBed = buildSculptedDoubleBed();
    this.addPropGroup(pBed, 11.0, Y_2F, 1.35, 0);
    this.staticColliders.push({ minX: 10.15, maxX: 11.85, minY: Y_2F, maxY: Y_2F + 0.72, minZ: 0.35, maxZ: 2.38 });

    // Bedside tables + pleated warm lamps + Oak Vanity & Oval Mirror + Vanity Stool (x=13.8, z=0.55)
    const lampShadeMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#fdf5df', emissive: '#fcd34d', emissiveIntensity: 0.25, roughness: 0.5 }));
    for (const bx of [9.6, 12.4]) {
      this.addStaticBox(0.5, 0.54, 0.48, oakMat, bx, Y_2F + 0.27, 0.45, true);
      const lBase = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.05, 0.08, 0.16, 10)), goldMat);
      lBase.position.set(bx, Y_2F + 0.62, 0.45);
      const lShade = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.11, 0.16, 0.18, 12)), lampShadeMat);
      lShade.position.set(bx, Y_2F + 0.77, 0.45);
      this.scene.add(lBase, lShade);
    }
    this.addStaticBox(1.3, 0.06, 0.56, oakMat, 13.8, Y_2F + 0.75, 0.5, true);
    for (const vx of [13.22, 14.38]) {
      for (const vz of [0.26, 0.72]) {
        this.addStaticBox(0.06, 0.72, 0.06, oakMat, vx, Y_2F + 0.36, vz, false);
      }
    }
    const pMir = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.04, 16)), goldMat);
    pMir.rotation.x = Math.PI * 0.5;
    pMir.position.set(13.8, Y_2F + 1.35, 0.25);
    const pMirFace = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.28, 0.28, 0.05, 16)), glassMat);
    pMirFace.rotation.x = Math.PI * 0.5;
    pMirFace.position.set(13.8, Y_2F + 1.35, 0.25);
    const vStoolSeat = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.19, 0.18, 0.06, 12)), velvetMat);
    vStoolSeat.position.set(13.8, Y_2F + 0.44, 1.05);
    const vStoolBase = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.05, 0.14, 0.41, 10)), oakMat);
    vStoolBase.position.set(13.8, Y_2F + 0.205, 1.05);
    this.scene.add(pMir, pMirFace, vStoolSeat, vStoolBase);

    // -------------------------------------------------------------------------
    // 3. 2F GUEST ROOM (x: 15.2..24.0, z: 0..5.2 — matches Panel B.2!)
    // -------------------------------------------------------------------------
    const guestBed = buildSculptedDoubleBed();
    guestBed.scale.set(0.76, 0.85, 0.94);
    this.addPropGroup(guestBed, 22.3, Y_2F, 1.55, -Math.PI * 0.5);
    this.staticColliders.push({ minX: 21.3, maxX: 23.3, minY: Y_2F, maxY: Y_2F + 0.65, minZ: 0.9, maxZ: 2.2 });

    // Writing Desk + Dumbwaiter Hatch aligned with 1F Kitchen shaft (x=15.9, z=4.5 -> clear or linked shaft)
    const guestDesk = buildShizukaStudyDesk();
    this.addPropGroup(guestDesk, 18.6, Y_2F, 0.65, 0);
    this.staticColliders.push({ minX: 17.9, maxX: 19.3, minY: Y_2F, maxY: Y_2F + 0.9, minZ: 0.25, maxZ: 1.05 });

    // 2F Dumbwaiter Landing Hatch cleanly on North Gallery face of z=5.2 wall (x=9.45, z=5.29 — exact vertical match with 1F Kitchen shaft!)
    this.addStaticBox(0.86, 2.95, 0.82, walnutMat, 9.45, Y_2F + 1.475, 4.72, true);
    this.dumbwaiterDoor2FPivot = new THREE.Group();
    this.dumbwaiterDoor2FPivot.position.set(9.12, Y_2F + 1.05, 5.29);
    const dw2Mesh = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.64, 0.64, 0.04)), goldMat);
    dw2Mesh.position.set(0.32, 0, 0);
    this.dumbwaiterDoor2FPivot.add(dw2Mesh);
    if (this.dumbwaiterFloor === '2F') this.dumbwaiterDoor2FPivot.rotation.y = -1.45;
    this.scene.add(this.dumbwaiterDoor2FPivot);

    // -------------------------------------------------------------------------
    // 4. 2F MANGA ROOM (x: 0..6.8, z: 5.5..10.5 — matches Panel E Manga Room!)
    // -------------------------------------------------------------------------
    for (const bx of [1.4, 3.2, 5.0]) {
      const mangaShelf = buildSculptedBookshelfWithBooks({ width: 1.5, height: 2.0, depth: 0.36, woodHex: 0x9b6b42 });
      this.addPropGroup(mangaShelf, bx, Y_2F, 5.82, 0);
      this.staticColliders.push({ minX: bx - 0.78, maxX: bx + 0.78, minY: Y_2F, maxY: Y_2F + 2.02, minZ: 5.6, maxZ: 6.04 });
    }
    const mangaBed = buildSculptedDoubleBed();
    mangaBed.scale.set(0.68, 0.85, 0.92);
    this.addPropGroup(mangaBed, 1.3, Y_2F, 9.2, Math.PI * 0.5);
    this.staticColliders.push({ minX: 0.35, maxX: 2.25, minY: Y_2F, maxY: Y_2F + 0.65, minZ: 8.6, maxZ: 9.8 });
    const mangaDesk = buildShizukaStudyDesk();
    this.addPropGroup(mangaDesk, 3.8, Y_2F, 9.8, Math.PI);
    this.staticColliders.push({ minX: 3.1, maxX: 4.5, minY: Y_2F, maxY: Y_2F + 0.9, minZ: 9.4, maxZ: 10.2 });

    // -------------------------------------------------------------------------
    // 5. 2F COLLECTION ROOM (x: 0..7.8, z: 10.5..16.0 — matches Panel E Collection Room!)
    // Collector's Glass Statue Showcase framing spawnPos (4.0, Y_2F, 13.5)!
    // -------------------------------------------------------------------------
    this.addStaticBox(1.55, 0.14, 1.55, velvetMat, 4.0, Y_2F + 0.07, 13.5, false);
    this.addStaticBox(0.08, 2.35, 1.55, glassMat, 3.25, Y_2F + 1.18, 13.5, false);
    this.addStaticBox(0.08, 2.35, 1.55, glassMat, 4.75, Y_2F + 1.18, 13.5, false);
    this.addStaticBox(1.55, 2.35, 0.08, glassMat, 4.0, Y_2F + 1.18, 14.25, false);

    // Wall-mounted Illuminated Curio Display Showcases with Walnut Frames & Plinths
    for (const cx of [1.4, 3.2, 5.0]) {
      this.addStaticBox(1.5, 1.85, 0.45, glassMat, cx, Y_2F + 1.05, 10.85, true);
      this.addStaticBox(1.5, 0.25, 0.45, walnutMat, cx, Y_2F + 0.125, 10.85, false);
      this.addStaticBox(1.54, 0.08, 0.48, walnutMat, cx, Y_2F + 2.00, 10.85, false);
      this.addStaticBox(0.06, 1.88, 0.46, walnutMat, cx - 0.72, Y_2F + 1.06, 10.85, false);
      this.addStaticBox(0.06, 1.88, 0.46, walnutMat, cx + 0.72, Y_2F + 1.06, 10.85, false);
    }

    // -------------------------------------------------------------------------
    // 6. 2F MOTHER'S WALK-IN WARDROBE (x: 15.2..19.4, z: 5.2..10.5 — matches Panel E!)
    // -------------------------------------------------------------------------
    const garmentColors = ['#d946ef', '#3b82f6', '#f43f5e', '#f59e0b', '#10b981', '#6366f1', '#ec4899'];
    // North clothes rail shifted east of Guest Room doorway (x: 16.4..17.6 at z=5.2); South rail spans full width
    const wardrobeRails: Array<{ railZ: number; rodCenterX: number; rodLen: number; startX: number; count: number }> = [
      { railZ: 5.68, rodCenterX: 18.5, rodLen: 1.32, startX: 17.95, count: 4 },
      { railZ: 9.95, rodCenterX: 17.3, rodLen: 2.4, startX: 16.25, count: garmentColors.length },
    ];
    for (const r of wardrobeRails) {
      const rod = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.015, 0.015, r.rodLen, 8)), goldMat);
      rod.rotation.z = Math.PI * 0.5;
      rod.position.set(r.rodCenterX, Y_2F + 1.72, r.railZ);
      this.scene.add(rod);
      for (let c = 0; c < r.count; c++) {
        const cxGarment = r.startX + c * 0.34;
        const coat = new THREE.Mesh(
          this.trackGeo(new THREE.BoxGeometry(0.16, 0.82, 0.34)),
          this.trackMat(new THREE.MeshStandardMaterial({ color: garmentColors[c % garmentColors.length], roughness: 0.78 }))
        );
        coat.position.set(cxGarment, Y_2F + 1.24, r.railZ);
        const hanger = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.02, 0.08, 0.28)), goldMat);
        hanger.position.set(cxGarment, Y_2F + 1.66, r.railZ);
        this.scene.add(coat, hanger);
      }
    }
    // Central Walk-In Wardrobe Oak Island Chest of Drawers with Brass Pulls & Jewelry Tray
    this.addStaticBox(1.4, 0.88, 0.82, oakMat, 17.3, Y_2F + 0.44, 7.8, true);
    for (const dx of [16.95, 17.65]) {
      for (const dy of [0.26, 0.50, 0.72]) {
        this.addStaticBox(0.14, 0.03, 0.03, goldMat, dx, Y_2F + dy, 8.22, false);
        this.addStaticBox(0.14, 0.03, 0.03, goldMat, dx, Y_2F + dy, 7.38, false);
      }
    }
    this.addStaticBox(0.38, 0.03, 0.26, goldMat, 17.3, Y_2F + 0.895, 7.8, false);

    // -------------------------------------------------------------------------
    // 7. 2F TROPHY / MEDAL ROOM (x: 19.4..24.0, z: 5.2..10.5 — Part 4!)
    // -------------------------------------------------------------------------
    this.addStaticBox(0.85, 1.02, 0.85, velvetMat, 21.6, Y_2F + 0.51, 7.8, true);
    this.addPartOrb('part_h4_gallery', NAMES.parts.galleryPart, 'trophyGallery', new THREE.Vector3(21.6, Y_2F + 1.24, 7.8), () => true);
    this.addStaticBox(1.85, 1.75, 0.52, glassMat, 21.6, Y_2F + 0.88, 10.1, true);
    this.addStaticBox(1.85, 0.28, 0.52, walnutMat, 21.6, Y_2F + 0.14, 10.1, false);
    this.addStaticBox(1.89, 0.08, 0.55, walnutMat, 21.6, Y_2F + 1.78, 10.1, false);
    for (const gx of [21.0, 21.6, 22.2]) {
      const goblet = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.08, 0.04, 0.24, 10)), goldMat);
      goblet.position.set(gx, Y_2F + 1.05, 10.1);
      this.scene.add(goblet);
    }

    // -------------------------------------------------------------------------
    // 8. 2F HOME THEATRE ROOM (x: 15.2..24.0, z: 10.5..16.0 — matches Panel E Theatre!)
    // -------------------------------------------------------------------------
    const screenFrame = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.1, 1.82, 3.6)), walnutMat);
    screenFrame.position.set(23.85, Y_2F + 1.65, 13.25);
    const screenMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#c7d2fe', emissive: '#4338ca', emissiveIntensity: 0.28, roughness: 0.25 }));
    const screenFace = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.12, 1.56, 3.32)), screenMat);
    screenFace.position.set(23.83, Y_2F + 1.65, 13.25);
    this.scene.add(screenFrame, screenFace);
    // Stepped tier + 2 rows of Sculpted Velvet Cinema Recliners with Armrests & Headrests facing East screen
    this.addStaticBox(1.5, 0.24, 4.2, oakMat, 18.2, Y_2F + 0.12, 13.25, false);
    for (const cz of [11.8, 13.25, 14.7]) {
      for (const [rx, rowFloorOff] of [[20.6, 0], [18.3, 0.24]] as Array<[number, number]>) {
        const seatFloor = Y_2F + rowFloorOff;
        this.addStaticBox(0.68, 0.36, 0.72, velvetMat, rx, seatFloor + 0.24, cz, true);
        this.addStaticBox(0.16, 0.76, 0.70, velvetMat, rx - 0.26, seatFloor + 0.62, cz, false);
        for (const az of [-0.34, 0.34]) {
          this.addStaticBox(0.66, 0.50, 0.10, velvetMat, rx, seatFloor + 0.31, cz + az, false);
        }
        for (const px of [-0.26, 0.26]) {
          for (const pz of [-0.28, 0.28]) {
            this.addStaticBox(0.05, 0.08, 0.05, walnutMat, rx + px, seatFloor + 0.04, cz + pz, false);
          }
        }
      }
    }
  }

  private buildBasementCellarAndVault(): void {
    const oakMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#7a4d2c', roughness: 0.68 }));
    const steelMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.38, metalness: 0.65 }));
    const greenBottleMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#1b5e36', roughness: 0.2 }));
    const goldMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.2, metalness: 0.85 }));

    // 1. UNDERGROUND STORAGE (x: 4.8..12.6, z: 2.0..7.6) — Wine Racks & Barrels
    for (const rx of [6.4, 8.6]) {
      this.addStaticBox(1.6, 2.05, 0.52, oakMat, rx, Y_BASEMENT + 1.025, 2.38, true);
      for (let row = 0; row < 4; row++) {
        for (let b = -2; b <= 2; b++) {
          const bot = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.04, 0.04, 0.24, 6)), greenBottleMat);
          bot.rotation.x = Math.PI * 0.5;
          bot.position.set(rx + b * 0.24, Y_BASEMENT + 0.45 + row * 0.44, 2.38);
          this.scene.add(bot);
        }
      }
    }
    for (const bx of [5.7, 6.5]) {
      const barrel = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.32, 0.28, 0.84, 12)), oakMat);
      barrel.position.set(bx, Y_BASEMENT + 0.42, 6.75);
      this.scene.add(barrel);
      this.staticColliders.push({ minX: bx - 0.34, maxX: bx + 0.34, minY: Y_BASEMENT, maxY: Y_BASEMENT + 0.9, minZ: 6.4, maxZ: 7.1 });
    }

    // 2. DIY WORKSHOP (x: 12.6..20.4, z: 2.0..7.6 — Panel B.3!)
    this.addStaticBox(3.4, 0.88, 0.72, oakMat, 17.5, Y_BASEMENT + 0.44, 2.48, true);
    this.addStaticBox(2.6, 0.78, 0.05, steelMat, 17.5, Y_BASEMENT + 1.48, 2.15, false);
    const crateWs = buildSlattedDeliveryCrate(0xc89958, 0.72);
    this.addPropGroup(crateWs, 19.6, Y_BASEMENT, 4.6);
    this.staticColliders.push({ minX: 19.1, maxX: 20.1, minY: Y_BASEMENT, maxY: Y_BASEMENT + 0.7, minZ: 4.2, maxZ: 5.0 });

    // 3. WAREHOUSE STORAGE (x: 8.8..14.6, z: 7.6..14.0)
    const crateWh = buildSlattedDeliveryCrate(0xb58445, 0.78);
    this.addPropGroup(crateWh, 10.6, Y_BASEMENT, 13.1);
    this.staticColliders.push({ minX: 10.1, maxX: 11.1, minY: Y_BASEMENT, maxY: Y_BASEMENT + 0.75, minZ: 12.7, maxZ: 13.5 });

    // 4. ARMORED BANK VAULT INTERIOR (x: 4.8..8.8, z: 7.6..14.0 — Part 7!)
    this.addStaticBox(0.95, 0.98, 0.95, steelMat, 6.2, Y_BASEMENT + 0.49, 10.8, true);
    this.addPartOrb('part_h4_vault', NAMES.parts.vaultPart, 'basementVault', new THREE.Vector3(6.2, Y_BASEMENT + 1.18, 10.8), () => this.vaultOpen);
    for (let g = 0; g < 3; g++) {
      this.addStaticBox(0.24, 0.1, 0.14, goldMat, 5.4, Y_BASEMENT + 0.25 + g * 0.11, 13.2, false);
    }
  }

  private buildSecuritySystemRig(): void {
    const shutMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.4, metalness: 0.75 }));
    // Trophy Room Lockdown Shutter across x = 19.4, z = 6.6..8.0 (drops for 20s on alarm!)
    this.galleryShutterMesh = this.addStaticBox(0.14, 2.2, 1.4, shutMat, 19.4, Y_2F + 3.4, 7.3, false);
    this.galleryShutterColliderIdx = this.doorColliderBoxes.length;
    this.doorColliderBoxes.push({
      minX: 19.3,
      maxX: 19.5,
      minY: Y_2F,
      maxY: Y_2F + 2.2,
      minZ: 6.6,
      maxZ: 8.0,
    });

    // 8 Ceiling-Mounted Sweeping CCTV Cameras covering key wings of the 24x16 Mansion
    const camSpecs: Array<[string, number, number, number, number, number]> = [
      ['cam_hall', 14.3, Y_1F + 2.85, 11.2, Math.PI * 1.18, 0.48],
      ['cam_dining', 8.95, Y_1F + 2.85, 5.5, 0.72, 0.45],
      ['cam_living', 0.25, Y_1F + 2.85, 5.4, 0.75, 0.5],
      ['cam_garage', 23.75, Y_1F + 2.85, 15.6, -Math.PI * 0.75, 0.42],
      ['cam_landing_2f', 8.75, Y_2F + 2.75, 5.4, 0.72, 0.5],
      ['cam_wardrobe_2f', 15.35, Y_2F + 2.75, 10.2, 0.78, 0.48],
      ['cam_gallery_2f', 23.75, Y_2F + 2.75, 5.4, -2.35, 0.48],
      ['cam_cellar', 5.05, Y_BASEMENT + 2.75, 2.2, 0.65, 0.44],
    ];
    for (const [id, x, y, z, yaw, sweep] of camSpecs) {
      this.securitySystem.addCamera({ id, position: { x, y, z }, baseYaw: yaw, sweepHalfRad: sweep, pitchDownRad: 0.42, fovDeg: 58, rangeM: 9.2 });
    }

    // 4 Laser Beams
    this.securitySystem.addLaserBeam({ id: 'laser_study_static', start: { x: 14.65, y: Y_1F + 0.95, z: 7.4 }, end: { x: 18.6, y: Y_1F + 0.95, z: 7.4 }, mode: 'crouch_under' });
    this.securitySystem.addLaserBeam({ id: 'laser_gallery_jump', start: { x: 20.1, y: Y_2F + 0.28, z: 5.5 }, end: { x: 20.1, y: Y_2F + 0.28, z: 10.2 }, mode: 'jump_over' });
    this.securitySystem.addLaserBeam({ id: 'laser_gallery_timed', start: { x: 19.7, y: Y_2F + 0.92, z: 9.2 }, end: { x: 23.6, y: Y_2F + 0.92, z: 9.2 }, mode: 'timed', periodSec: 4.2, phaseOffsetSec: 0.5 });
    this.securitySystem.addLaserBeam({ id: 'laser_cellar_timed', start: { x: 9.6, y: Y_BASEMENT + 0.95, z: 3.0 }, end: { x: 9.6, y: Y_BASEMENT + 0.95, z: 7.2 }, mode: 'timed', periodSec: 4.4, phaseOffsetSec: 1.6 });
  }

  private buildWallSwitches(): void {
    const plateMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#f3efe6', roughness: 0.35 }));
    const rockerMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#d8d0c1', roughness: 0.4 }));
    const plateGeo = this.trackGeo(new THREE.BoxGeometry(0.08, 0.12, 0.02));
    const rockerGeo = this.trackGeo(new THREE.BoxGeometry(0.036, 0.056, 0.018));

    for (const cfg of HOUSE4_WALL_SWITCH_CONFIGS) {
      const grp = new THREE.Group();
      grp.name = cfg.id;
      grp.position.set(cfg.position.x, cfg.position.y, cfg.position.z);

      const n = new THREE.Vector3(cfg.normal.x, cfg.normal.y, cfg.normal.z).normalize();
      grp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);

      const plate = new THREE.Mesh(plateGeo, plateMat);
      const rocker = new THREE.Mesh(rockerGeo, rockerMat);
      rocker.position.z = 0.012;
      rocker.rotation.x = -0.18;
      grp.add(plate, rocker);
      this.scene.add(grp);

      const surf = this.wallSurfaces.get(cfg.wallId);
      let wallDistM = 999;
      let status: SwitchValidationStatus = 'FAILED';
      if (surf) {
        const faceCoord = surf.coord + (surf.axis === 'x' ? n.x : n.z) * surf.halfThick;
        wallDistM = Math.abs((surf.axis === 'x' ? cfg.position.x : cfg.position.z) - faceCoord);
        const spanCoord = surf.axis === 'x' ? cfg.position.z : cfg.position.x;
        if (wallDistM <= 0.05 && spanCoord >= surf.minA && spanCoord <= surf.maxA) {
          status = 'OK';
        } else {
          status = wallDistM <= 0.18 ? 'SNAPPED' : 'FAILED';
        }
      }

      this.wallSwitches.push({
        id: cfg.id,
        roomId: cfg.roomId,
        wallId: cfg.wallId,
        lampId: cfg.lampId,
        label: cfg.label,
        floor: cfg.floor,
        worldPos: new THREE.Vector3(cfg.position.x, cfg.position.y, cfg.position.z),
        normal: n,
        plateObj: grp,
        rocker,
        validationStatus: status,
        wallDistM,
      });
    }
  }

  private registerHidingSpots(): void {
    const oakMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#7a4d2c', roughness: 0.62 }));
    const curtainMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#6b1c2a', roughness: 0.85 }));

    const addClosetSpot = (
      id: string,
      label: string,
      room: string,
      x: number,
      floorY: number,
      z: number,
      exitX: number,
      exitZ: number,
      faceYaw: number
    ) => {
      const ward = buildPaneledWardrobe({ width: 0.82, height: 1.98, depth: 0.68, bodyHex: 0x734928, panelHex: 0x8a5a34 });
      const rot = exitX > x + 0.2 ? Math.PI * 0.5 : exitX < x - 0.2 ? -Math.PI * 0.5 : 0;
      this.addPropGroup(ward, x, floorY, z, rot);
      this.propManager.registerHidingSpot({
        id,
        label,
        prompt: `Hide in ${label}`,
        room,
        maskKind: 'slats',
        triggerPos: new THREE.Vector3((x + exitX) * 0.5, floorY + 1.0, (z + exitZ) * 0.5),
        cameraPos: new THREE.Vector3(x, floorY + 1.25, z),
        exitPos: new THREE.Vector3(exitX, floorY, exitZ),
        baseYaw: faceYaw,
        radius: 2.0,
      });
    };

    const addCurtainSpot = (
      id: string,
      label: string,
      room: string,
      x: number,
      floorY: number,
      z: number,
      exitX: number,
      exitZ: number,
      faceYaw: number
    ) => {
      const drape = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.18, 0.24, 2.15, 10)), curtainMat);
      drape.position.set(x, floorY + 1.08, z);
      const rod = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 0.88, 8)), oakMat);
      rod.rotation.z = Math.PI * 0.5;
      rod.position.set(x, floorY + 2.16, z);
      this.scene.add(drape, rod);
      this.propManager.registerHidingSpot({
        id,
        label,
        prompt: `Hide behind ${label}`,
        room,
        maskKind: 'curtain',
        triggerPos: new THREE.Vector3((x + exitX) * 0.5, floorY + 1.05, (z + exitZ) * 0.5),
        cameraPos: new THREE.Vector3(x, floorY + 1.25, z),
        exitPos: new THREE.Vector3(exitX, floorY, exitZ),
        baseYaw: faceYaw,
        radius: 2.0,
      });
    };

    const addBedSpot = (
      id: string,
      label: string,
      room: string,
      x: number,
      floorY: number,
      z: number,
      exitX: number,
      exitZ: number,
      faceYaw: number
    ) => {
      this.propManager.registerHidingSpot({
        id,
        label,
        prompt: `Hide ${label}`,
        room,
        maskKind: 'blanket',
        triggerPos: new THREE.Vector3((x + exitX) * 0.5, floorY + 0.5, (z + exitZ) * 0.5),
        cameraPos: new THREE.Vector3(x, floorY + 0.42, z),
        exitPos: new THREE.Vector3(exitX, floorY, exitZ),
        baseYaw: faceYaw,
        radius: 2.1,
      });
    };

    // 11 Distinct Hiding Spots across all 3 levels (exits strictly clear of furniture!)
    addClosetSpot('h4_hide_hall_closet', 'Tatami Closet', NAMES.rooms.grandHall, 0.55, Y_1F, 15.2, 1.45, 15.2, Math.PI * 0.5);
    addCurtainSpot('h4_hide_living_curtain', 'Living Velvet Drapes', NAMES.rooms.mansionLiving, 0.42, Y_1F, 5.75, 1.25, 5.75, Math.PI * 0.5);
    addClosetSpot('h4_hide_kitchen_pantry', 'Kitchen Pantry', NAMES.rooms.mansionKitchen, 13.85, Y_1F, 4.4, 12.9, 4.4, -Math.PI * 0.5);
    addCurtainSpot('h4_hide_study_alcove', 'Study Curtains', NAMES.rooms.mansionStudy, 18.25, Y_1F, 5.5, 17.35, 5.5, -Math.PI * 0.5);
    addClosetSpot('h4_hide_garage_locker', 'Tool Locker', NAMES.rooms.mansionGarage, 23.35, Y_1F, 6.2, 22.35, 6.2, -Math.PI * 0.5);

    addBedSpot('h4_hide_heir_bed', "Under Suneo's Bed", NAMES.rooms.heirRoom, 1.25, Y_2F, 3.4, 2.75, 3.4, Math.PI * 0.5);
    addClosetSpot('h4_hide_parents_closet', 'Walk-In Wardrobe', NAMES.rooms.parentsSuite, 15.75, Y_2F, 6.2, 16.5, 6.2, Math.PI * 0.5);
    addBedSpot('h4_hide_parents_bed', 'Under Master Bed', NAMES.rooms.parentsSuite, 11.0, Y_2F, 1.35, 11.0, 2.85, 0);
    addClosetSpot('h4_hide_guest_wardrobe', 'Guest Wardrobe', NAMES.rooms.guestRoom, 23.35, Y_2F, 4.4, 22.35, 4.4, -Math.PI * 0.5);
    addCurtainSpot('h4_hide_gallery_curtain', 'Trophy Drape', NAMES.rooms.trophyGallery, 23.35, Y_2F, 6.2, 22.4, 6.2, -Math.PI * 0.5);

    addCurtainSpot('h4_hide_cellar_barrels', 'Behind Oak Barrels', NAMES.rooms.wineCellar, 5.3, Y_BASEMENT, 5.2, 6.2, 5.2, Math.PI * 0.5);
  }

  private registerAttractors(): void {
    attractorManager.clearForHouse('house4_mansion');
    attractorManager.register({
      id: 'h4_living_tv',
      houseId: 'house4_mansion',
      kind: 'tv',
      label: 'Mansion Living Room TV',
      position: new THREE.Vector3(8.35, Y_1F + 1.0, 6.25),
      radius: GAME_CONFIG.noiseRadii.attractor,
      lingerSec: 18,
      indoor: true,
      active: this.tvOn,
    });
  }

  public syncCollectedParts(collected: Set<string>): void {
    for (const p of this.parts) {
      p.collected = collected.has(p.id);
      p.mesh.visible = !p.collected && p.unlocked();
    }
  }

  public grantKey(keyId: string): boolean {
    if (this.ownedKeys.has(keyId)) return false;
    this.ownedKeys.add(keyId);
    for (const d of this.doors) {
      if (d.lockedKeyId === keyId) d.locked = false;
    }
    this.options.onGrantKey?.(keyId);
    this.options.onStateChanged?.();
    return true;
  }

  public hasKey(keyId: string): boolean {
    return this.ownedKeys.has(keyId);
  }

  public unlockDisplayCase(): boolean {
    if (this.displayCaseSolved) return false;
    this.displayCaseSolved = true;
    const part = this.parts.find((p) => p.id === 'part_h4_display_case');
    if (part && !part.collected) part.mesh.visible = true;
    audioEngine.playSfx('unlock_click', new THREE.Vector3(5.4, Y_2F + 1.0, 2.8), 0.95, 0);
    this.options.onStateChanged?.();
    return true;
  }

  public triggerJunctionBox(boxIndex: 1 | 2): string {
    const dur = GAME_CONFIG.security.junctionDisableSec;
    if (boxIndex === 1) {
      if (this.junction1CooldownSec > 0) return `Garage Junction resetting (${Math.ceil(this.junction1CooldownSec)}s).`;
      this.junction1CooldownSec = dur;
    } else {
      if (this.junction2CooldownSec > 0) return `Hall Junction resetting (${Math.ceil(this.junction2CooldownSec)}s).`;
      this.junction2CooldownSec = dur;
    }
    this.securitySystem.disableAllCameras(dur);
    audioEngine.playSfx('breaker_restore', new THREE.Vector3(23.6, Y_1F + 1.2, 7.5), 0.85, 5.0);
    this.options.onStateChanged?.();
    return `Shorted Junction #${boxIndex} — cameras blind for ${dur} s!`;
  }

  public completeDumbwaiterHoist(): string {
    this.dumbwaiterFloor = '2F';
    this.dumbwaiterHoisting = false;
    this.dumbwaiterHoldAccum = 0;
    const part = this.parts.find((p) => p.id === 'part_h4_dumbwaiter');
    if (part && !part.collected) {
      part.pos.set(9.45, Y_2F + 1.15, 5.45);
      part.mesh.position.copy(part.pos);
      part.mesh.visible = true;
    }
    audioEngine.playSfx('dumbwaiter_hum', new THREE.Vector3(9.45, Y_2F + 1.0, 4.72), 0.9, GAME_CONFIG.noiseRadii.dumbwaiterRide);
    gameEventBus.emit('noise', {
      source: 'dumbwaiter_hoist',
      position: { x: 9.45, y: Y_2F + 1.0, z: 4.72 },
      radius: GAME_CONFIG.noiseRadii.dumbwaiterRide,
      indoor: true,
    });
    this.options.onStateChanged?.();
    return NAMES.toasts.dumbwaiterSentNotice;
  }

  public stepDumbwaiterHold(holding: boolean, dt: number): string | null {
    if (this.dumbwaiterFloor === '2F' || !this.dumbwaiterDoor1FOpen) {
      this.dumbwaiterHoldAccum = 0;
      return null;
    }
    if (!holding) {
      this.dumbwaiterHoldAccum = Math.max(0, this.dumbwaiterHoldAccum - dt * 2.0);
      return null;
    }
    this.dumbwaiterHoldAccum += dt;
    if (this.dumbwaiterHoldAccum >= GAME_CONFIG.security.dumbwaiterHoldSec) {
      return this.completeDumbwaiterHoist();
    }
    return null;
  }

  public getDumbwaiterHoldProgress(): number {
    return Math.min(1, this.dumbwaiterHoldAccum / GAME_CONFIG.security.dumbwaiterHoldSec);
  }

  public exportSaveState() {
    return {
      propStates: {
        h4_trunk_popped: this.trunkPopped,
        h4_glove_box: this.gloveBoxChecked,
        h4_bookshelf_open: this.bookshelfOpen,
        h4_china_cabinet: this.chinaCabinetOpen,
        h4_suneo_trophy: this.suneoTrophyChecked,
        h4_dumbwaiter_opened: this.dumbwaiterDoor1FOpen,
        h4_dumbwaiter_key: this.dumbwaiterKeyTaken,
        h4_vault_open: this.vaultOpen,
        h4_living_tv: this.tvOn,
      },
      unlockedProps: { h4_symbol_case: this.displayCaseSolved },
      bookshelfOpen: this.bookshelfOpen,
      vaultOpen: this.vaultOpen,
      dumbwaiterFloor: this.dumbwaiterFloor,
      securityState: {
        camerasDisabledSec: this.lastSecuritySnap.camerasDisabledRemaining,
        lasersDisabledSec: this.lastSecuritySnap.lasersDisabledRemaining,
        disabledJunctions: { j1: this.junction1CooldownSec, j2: this.junction2CooldownSec },
        alarmsTriggered: this.alarmsTriggeredCount,
      },
    };
  }

  private addPartOrb(id: string, label: string, room: string, pos: THREE.Vector3, unlocked: () => boolean): void {
    const grp = new THREE.Group();
    const core = new THREE.Mesh(
      this.trackGeo(new THREE.OctahedronGeometry(0.13, 0)),
      this.trackMat(new THREE.MeshStandardMaterial({ color: '#fde047', emissive: '#f59e0b', emissiveIntensity: 0.78, metalness: 0.55, roughness: 0.2 }))
    );
    const ring = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(0.18, 0.018, 6, 16)),
      this.trackMat(new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0ea5e9', emissiveIntensity: 0.55 }))
    );
    grp.add(core, ring);
    grp.position.copy(pos);
    grp.visible = unlocked();
    this.scene.add(grp);
    this.parts.push({ id, label, room, mesh: grp, pos, collected: false, unlocked });
  }

  public collectInteractables(): Interactable[] {
    const out: Interactable[] = [];
    this.propManager.collectInteractables(out);
    this.loreNotes.appendInteractables(out, this.options.onCollectLoreNote);

    // 1. Interior Exit Doors (Grand Front Portico, Garage Yard Door, 2F Balcony Trellis)
    out.push({
      id: 'h4_exit_front',
      label: `${NAMES.prompts.exitHouse} (Main Portico Doors)`,
      range: 2.5,
      position: new THREE.Vector3(11.7, Y_1F + 1.22, 16.02),
      action: 'exitHouse',
      onInteract: () => {
        audioEngine.playSfx('door_hinge', new THREE.Vector3(11.7, Y_1F + 1.1, 16.0), 0.7, 0);
        this.options.onExitHouse?.('front');
        return 'Stepped outside to the Front Portico...';
      },
    });
    out.push({
      id: 'h4_exit_garage',
      label: `${NAMES.prompts.exitHouse} (Garage Side Door)`,
      range: 2.5,
      position: new THREE.Vector3(19.3, Y_1F + 1.22, 16.02),
      action: 'exitHouse',
      onInteract: () => {
        audioEngine.playSfx('door_hinge', new THREE.Vector3(19.3, Y_1F + 1.1, 16.0), 0.7, 0);
        this.options.onExitHouse?.('garage');
        return 'Stepped out beside the Garage...';
      },
    });
    out.push({
      id: 'h4_exit_trellis',
      label: 'Climb Down Balcony Trellis (North Garden)',
      range: 2.4,
      position: new THREE.Vector3(14.3, Y_2F + 1.0, 17.35),
      action: 'custom',
      onInteract: () => {
        audioEngine.playSfx('trellis_creak', new THREE.Vector3(14.3, Y_2F + 1.0, 17.35), 0.82, GAME_CONFIG.noiseRadii.trellisDrop);
        this.options.onExitHouse?.('trellis');
        return NAMES.toasts.trellisDropNotice;
      },
    });

    // 2. Hinged Interior Doors
    for (const d of this.doors) {
      out.push({
        id: d.id,
        label: d.locked && d.lockedKeyId === 'dining_key'
          ? `Unlock ${d.label} (Requires Dining/Basement Key)`
          : d.isOpen
            ? `Close ${d.label}`
            : `Open ${d.label}`,
        range: 2.15,
        position: d.center,
        targetObject: d.pivot,
        action: 'custom',
        onInteract: () => {
          if (d.locked) {
            if (d.lockedKeyId && this.ownedKeys.has(d.lockedKeyId)) {
              d.locked = false;
            } else {
              audioEngine.playSfx('door_locked', d.center, 0.85, 0);
              return NAMES.toasts.lockedNeedsDiningKey;
            }
          }
          d.isOpen = !d.isOpen;
          this.markCollidersDirty();
          audioEngine.playSfx('door_hinge', d.center, 0.75, GAME_CONFIG.noiseRadii.hingeDoor);
          gameEventBus.emit('noise', { source: 'mansion_door', position: { x: d.center.x, y: d.center.y, z: d.center.z }, radius: GAME_CONFIG.noiseRadii.hingeDoor, indoor: true });
          return d.isOpen ? `Opened ${d.label}.` : `Closed ${d.label}.`;
        },
      });
    }

    // 3. Wall Light Switches
    for (const sw of this.wallSwitches) {
      const lamp = this.roomLights.find((l) => l.id === sw.lampId);
      out.push({
        id: sw.id,
        label: lamp?.isOn ? `Turn Off ${sw.label}` : `Turn On ${sw.label}`,
        range: 1.9,
        position: sw.worldPos,
        targetObject: sw.plateObj,
        action: 'custom',
        onInteract: () => {
          if (!lamp) return 'Switch clicked.';
          lamp.isOn = !lamp.isOn;
          this.refreshLampVisual(lamp);
          sw.rocker.rotation.x = lamp.isOn ? -0.18 : 0.18;
          audioEngine.playSfx('light_switch', sw.worldPos, 0.72, GAME_CONFIG.noiseRadii.lightSwitch);
          return lamp.isOn ? `${lamp.label} lights on.` : `${lamp.label} lights off.`;
        },
      });
    }

    // 4. Sedan Trunk & Glovebox
    out.push({
      id: 'h4_sedan_trunk',
      label: this.trunkPopped ? 'Sedan Trunk Open' : 'Pop Luxury Sedan Trunk',
      range: 2.3,
      position: new THREE.Vector3(21.6, Y_1F + 0.9, 9.75),
      targetObject: this.trunkPivot,
      action: 'custom',
      onInteract: () => {
        if (this.trunkPopped) return 'The sedan trunk is already popped open.';
        this.trunkPopped = true;
        const p = this.parts.find((x) => x.id === 'part_h4_trunk');
        if (p && !p.collected) p.mesh.visible = true;
        audioEngine.playSfx('unlock_click', new THREE.Vector3(21.6, Y_1F + 0.9, 9.75), 0.85, 4.0);
        this.options.onStateChanged?.();
        return NAMES.toasts.trunkPopped;
      },
    });
    if (!this.gloveBoxChecked) {
      out.push({
        id: 'h4_sedan_glovebox',
        label: 'Search Sedan Glovebox',
        range: 2.3,
        position: new THREE.Vector3(20.6, Y_1F + 0.9, 11.7),
        action: 'custom',
        onInteract: () => {
          this.gloveBoxChecked = true;
          this.grantKey('dining_key');
          audioEngine.playSfx('drawer_slide', new THREE.Vector3(20.6, Y_1F + 0.9, 11.7), 0.8, 0);
          return NAMES.toasts.diningKeyFound;
        },
      });
    }

    // 5. Living Room TV
    out.push({
      id: 'h4_living_tv',
      label: this.tvOn ? 'Turn Off Living Room TV' : 'Turn On Living Room TV (Decoy)',
      range: 2.2,
      position: new THREE.Vector3(8.2, Y_1F + 1.05, 6.25),
      action: 'custom',
      onInteract: () => {
        this.tvOn = !this.tvOn;
        this.tvScreenMat.emissive.set(this.tvOn ? '#38bdf8' : '#000000');
        this.tvScreenMat.emissiveIntensity = this.tvOn ? 0.65 : 0;
        attractorManager.setActive('h4_living_tv', this.tvOn);
        audioEngine.playSfx('light_switch', new THREE.Vector3(8.2, Y_1F + 1.05, 6.25), 0.8, 0);
        this.options.onStateChanged?.();
        return this.tvOn ? 'Turned on the Living Room TV — sound will lure nearby patrols.' : 'Turned off the Living Room TV.';
      },
    });

    // 6. Dining China Cabinet (`vault_key_a`)
    out.push({
      id: 'h4_china_cabinet',
      label: this.chinaCabinetOpen ? 'China Cabinet Open' : 'Open Porcelain China Cabinet',
      range: 2.1,
      position: new THREE.Vector3(13.85, Y_1F + 1.15, 7.8),
      targetObject: this.chinaDoorPivot,
      action: 'custom',
      onInteract: () => {
        if (!this.chinaCabinetOpen) {
          this.chinaCabinetOpen = true;
          this.grantKey('vault_key_a');
          audioEngine.playSfx('drawer_slide', new THREE.Vector3(13.85, Y_1F + 1.15, 7.8), 0.85, 0);
          return NAMES.toasts.vaultKeyAFound;
        }
        return 'Already searched the porcelain china cabinet.';
      },
    });

    // 7. 2F Suneo Trophy (`vault_key_b`)
    if (!this.suneoTrophyChecked) {
      out.push({
        id: 'h4_suneo_trophy',
        label: 'Inspect Gold Cup Trophy',
        range: 2.0,
        position: new THREE.Vector3(5.4, Y_2F + 1.05, 1.1),
        action: 'custom',
        onInteract: () => {
          this.suneoTrophyChecked = true;
          this.grantKey('vault_key_b');
          audioEngine.playSfx('keycard_beep', new THREE.Vector3(5.4, Y_2F + 1.05, 1.1), 0.78, 0);
          return NAMES.toasts.vaultKeyBFound;
        },
      });
    }

    // 8. 2F 4-Symbol Glass Display Case (Part 5!)
    if (!this.displayCaseSolved) {
      out.push({
        id: 'h4_symbol_display_case',
        label: NAMES.prompts.openDisplayCase,
        range: 2.1,
        position: new THREE.Vector3(5.4, Y_2F + 1.1, 2.8),
        targetObject: this.displayCaseLidPivot,
        action: 'custom',
        onInteract: () => {
          this.options.onOpenSymbolLock?.();
          return 'Examining the 4-symbol collector display lock...';
        },
      });
    }

    // 9. Study Secret Swinging Bookshelf -> Security Room
    out.push({
      id: 'h4_secret_bookshelf',
      label: this.bookshelfOpen ? 'Close Secret Bookshelf' : NAMES.prompts.pullSecretBook,
      range: 2.2,
      position: new THREE.Vector3(16.45, Y_1F + 1.15, 8.85),
      targetObject: this.bookshelfPivot,
      action: 'custom',
      onInteract: () => {
        this.bookshelfOpen = !this.bookshelfOpen;
        this.markCollidersDirty();
        const p = this.parts.find((x) => x.id === 'part_h4_security');
        if (p && !p.collected) p.mesh.visible = this.bookshelfOpen;
        audioEngine.playSfx('door_slide', new THREE.Vector3(16.45, Y_1F + 1.15, 8.85), 0.88, 6.0);
        this.options.onStateChanged?.();
        return this.bookshelfOpen ? NAMES.toasts.secretBookshelfNotice : 'Swung the secret bookshelf shut.';
      },
    });

    // 10. Security Room Keycard Override Console
    out.push({
      id: 'h4_security_cam_override',
      label: !this.hasKey('keycard')
        ? 'Security Terminal (Requires Keycard)'
        : this.panelCooldownSec > 0
          ? `Panel Recharging (${Math.ceil(this.panelCooldownSec)}s)`
          : 'Swipe Keycard: Disable All Cameras (60s)',
      range: 2.1,
      position: new THREE.Vector3(18.55, Y_1F + 1.38, 9.2),
      action: 'custom',
      onInteract: () => {
        if (!this.hasKey('keycard')) {
          audioEngine.playSfx('door_locked', new THREE.Vector3(18.55, Y_1F + 1.38, 9.2), 0.75, 0);
          return NAMES.toasts.lockedNeedsKeycard;
        }
        if (this.panelCooldownSec > 0) return `Security panel cooling down (${Math.ceil(this.panelCooldownSec)}s).`;
        this.securitySystem.disableAllCameras(GAME_CONFIG.security.camerasDisableSec);
        this.panelCooldownSec = GAME_CONFIG.security.securityCooldownSec;
        audioEngine.playSfx('keycard_beep', new THREE.Vector3(18.55, Y_1F + 1.38, 9.2), 0.9, GAME_CONFIG.noiseRadii.securityPanel);
        this.options.onStateChanged?.();
        return NAMES.toasts.camerasDisabledNotice;
      },
    });
    out.push({
      id: 'h4_security_laser_override',
      label: !this.hasKey('keycard')
        ? 'Laser Grid Override (Requires Keycard)'
        : this.panelCooldownSec > 0
          ? `Panel Recharging (${Math.ceil(this.panelCooldownSec)}s)`
          : 'Swipe Keycard: Disable All Lasers (45s)',
      range: 2.1,
      position: new THREE.Vector3(18.55, Y_1F + 1.38, 9.65),
      action: 'custom',
      onInteract: () => {
        if (!this.hasKey('keycard')) {
          audioEngine.playSfx('door_locked', new THREE.Vector3(18.55, Y_1F + 1.38, 9.65), 0.75, 0);
          return NAMES.toasts.lockedNeedsKeycard;
        }
        if (this.panelCooldownSec > 0) return `Security panel cooling down (${Math.ceil(this.panelCooldownSec)}s).`;
        this.securitySystem.disableAllLasers(GAME_CONFIG.security.lasersDisableSec);
        this.panelCooldownSec = GAME_CONFIG.security.securityCooldownSec;
        audioEngine.playSfx('keycard_beep', new THREE.Vector3(18.55, Y_1F + 1.38, 9.65), 0.9, GAME_CONFIG.noiseRadii.securityPanel);
        this.options.onStateChanged?.();
        return NAMES.toasts.lasersDisabledNotice;
      },
    });

    // 11. Junction Boxes (#1 Garage, #2 Grand Hall)
    out.push({
      id: 'h4_junction_1',
      label: this.junction1CooldownSec > 0 ? `Garage Junction Disabled (${Math.ceil(this.junction1CooldownSec)}s)` : 'Short Garage Camera Junction',
      range: 2.1,
      position: new THREE.Vector3(23.75, Y_1F + 1.38, 7.5),
      action: 'custom',
      onInteract: () => this.triggerJunctionBox(1),
    });
    out.push({
      id: 'h4_junction_2',
      label: this.junction2CooldownSec > 0 ? `Hall Junction Disabled (${Math.ceil(this.junction2CooldownSec)}s)` : 'Short Hall Camera Junction',
      range: 2.1,
      position: new THREE.Vector3(14.3, Y_1F + 1.38, 14.9),
      action: 'custom',
      onInteract: () => this.triggerJunctionBox(2),
    });

    // 12. Kitchen Dumbwaiter (1F Door & Hoist + Keycard!)
    if (!this.dumbwaiterDoor1FOpen) {
      out.push({
        id: 'h4_dumbwaiter_open_1f',
        label: 'Open Kitchen Dumbwaiter Hatch',
        range: 2.1,
        position: new THREE.Vector3(9.45, Y_1F + 1.05, 4.15),
        targetObject: this.dumbwaiterDoor1FPivot,
        action: 'custom',
        onInteract: () => {
          this.dumbwaiterDoor1FOpen = true;
          if (!this.dumbwaiterKeyTaken) {
            this.dumbwaiterKeyTaken = true;
            this.grantKey('keycard');
          }
          audioEngine.playSfx('drawer_slide', new THREE.Vector3(9.45, Y_1F + 1.05, 4.15), 0.85, 0);
          return `${NAMES.toasts.keycardFound} Hold E at the shaft for 6 s to hoist the heavy core upstairs.`;
        },
      });
    } else if (this.dumbwaiterFloor === '1F') {
      out.push({
        id: 'h4_dumbwaiter_hoist',
        label: this.dumbwaiterHoisting
          ? `Hoisting Dumbwaiter (${Math.round(this.getDumbwaiterHoldProgress() * 100)}%)`
          : NAMES.prompts.useDumbwaiter,
        range: 2.1,
        position: new THREE.Vector3(9.45, Y_1F + 1.05, 4.15),
        action: 'custom',
        onInteract: () => this.completeDumbwaiterHoist(),
      });
    }

    // 13. Basement Armored Bank Vault Wheel
    out.push({
      id: 'h4_vault_wheel',
      label: this.vaultOpen
        ? 'Bank Vault Open'
        : this.hasKey('vault_key_a') && this.hasKey('vault_key_b')
          ? 'Spin Vault Wheel (Turn Both Master Keys)'
          : `Vault Locked (${Number(this.hasKey('vault_key_a')) + Number(this.hasKey('vault_key_b'))}/2 Master Keys)`,
      range: 2.2,
      position: new THREE.Vector3(9.05, Y_BASEMENT + 1.15, 10.82),
      targetObject: this.vaultDoorPivot,
      action: 'custom',
      onInteract: () => {
        if (this.vaultOpen) return 'The armored vault door is already swung open.';
        if (!this.hasKey('vault_key_a') || !this.hasKey('vault_key_b')) {
          audioEngine.playSfx('door_locked', new THREE.Vector3(9.05, Y_BASEMENT + 1.15, 10.82), 0.9, 0);
          return NAMES.toasts.lockedNeedsVaultKeys;
        }
        this.vaultOpen = true;
        this.markCollidersDirty();
        const p = this.parts.find((x) => x.id === 'part_h4_vault');
        if (p && !p.collected) p.mesh.visible = true;
        audioEngine.playSfx('vault_wheel', new THREE.Vector3(9.05, Y_BASEMENT + 1.15, 10.82), 0.95, GAME_CONFIG.noiseRadii.vaultWheel);
        gameEventBus.emit('noise', { source: 'vault_wheel', position: { x: 9.05, y: Y_BASEMENT + 1.15, z: 10.82 }, radius: GAME_CONFIG.noiseRadii.vaultWheel, indoor: true });
        this.options.onStateChanged?.();
        return NAMES.toasts.vaultOpenedNotice;
      },
    });

    // 14. Collectible Machine Parts (6 Interior Parts)
    for (const p of this.parts) {
      if (p.collected || !p.unlocked()) continue;
      out.push({
        id: p.id,
        label: `Pick up ${p.label}`,
        range: 2.25,
        position: p.pos,
        targetObject: p.mesh,
        action: 'custom',
        onInteract: () => {
          const picked = this.options.onPickupPart?.(p.id) ?? true;
          if (picked) {
            p.collected = true;
            p.mesh.visible = false;
            audioEngine.playSfx('part_pickup', p.pos, 0.95, 0);
            return `Picked up ${p.label}!`;
          }
          return `${p.label} already collected.`;
        },
      });
    }

    return out;
  }

  public getDynamicColliders(): ColliderBox[] {
    const out: ColliderBox[] = [];
    for (const d of this.doors) {
      if (!d.isOpen && d.lerp < 0.45) out.push(d.closedBox);
    }
    if (!this.bookshelfOpen && this.bookshelfLerp < 0.45) out.push(this.doorColliderBoxes[this.bookshelfColliderIdx]);
    if (!this.vaultOpen && this.vaultLerp < 0.45) out.push(this.doorColliderBoxes[this.vaultColliderIdx]);
    if (this.galleryShutterLerp > 0.35) out.push(this.doorColliderBoxes[this.galleryShutterColliderIdx]);
    return out;
  }

  public getFloorHeight(x: number, z: number, currentY = Y_1F): number {
    // Main 1F <-> 2F Grand Staircase ramp
    if (x >= STAIR_MAIN_MIN_X - 0.12 && x <= STAIR_MAIN_MAX_X + 0.12 && z >= STAIR_MAIN_END_Z - 0.1 && z <= STAIR_MAIN_START_Z + 0.1) {
      const t = THREE.MathUtils.clamp((STAIR_MAIN_START_Z - z) / (STAIR_MAIN_START_Z - STAIR_MAIN_END_Z), 0, 1);
      const stairY = THREE.MathUtils.lerp(Y_1F, Y_2F, t);
      if (currentY >= Y_1F - 0.6) return stairY;
    }

    // Basement Staircase ramp (top at z=8.15 -> bot at z=11.65; guarded from 1F Karaoke Room at z > 11.35)
    if (x >= STAIR_BASE_MIN_X - 0.15 && x <= STAIR_BASE_MAX_X + 0.15 && z >= STAIR_BASE_TOP_Z - 0.15 && z <= STAIR_BASE_BOT_Z + 0.15) {
      if (currentY < Y_2F - 0.9 && (currentY < Y_1F - 0.15 || z <= 11.35)) {
        const t = THREE.MathUtils.clamp((z - STAIR_BASE_TOP_Z) / (STAIR_BASE_BOT_Z - STAIR_BASE_TOP_Z), 0, 1);
        return THREE.MathUtils.lerp(Y_1F, Y_BASEMENT, t);
      }
    }

    if (currentY >= Y_2F - 0.85) return Y_2F;
    if (currentY <= Y_BASEMENT + 1.1) return Y_BASEMENT;
    return Y_1F;
  }

  public getSurfaceTag(x: number, z: number, y: number): SurfaceTag {
    if (y > Y_1F + 0.3 && y < Y_2F - 0.3) return 'stairs';
    if (y < Y_1F - 0.8) return 'concrete';
    if (x >= 18.8 && z >= 4.8) return 'concrete';
    if (y >= Y_2F - 0.8 && x >= 15.2 && z >= 10.5) return 'tatami';
    if ((x < 4.8 && z < 5.2) || (x < 5.2 && z >= 10.8)) return 'tatami';
    if (x >= 14.4 && z < 4.8) return 'tile';
    if (x >= 8.8 && x < 14.6 && z >= 5.2) return 'tile';
    return 'wood';
  }

  public getRoomName(x: number, z: number, y: number): string {
    if (y < Y_1F - 0.8) {
      if (x < 8.8 && z >= 7.6) return NAMES.rooms.basementVault;
      return NAMES.rooms.wineCellar;
    }
    if (y >= Y_2F - 0.8) {
      if (z >= 16.0) return NAMES.rooms.mansionBalcony;
      if (x < 6.8 && z < 5.5) return NAMES.rooms.heirRoom;
      if (x >= 6.8 && x < 15.2 && z < 5.2) return NAMES.rooms.parentsSuite;
      if (x >= 15.2 && z < 5.2) return NAMES.rooms.guestRoom;
      if (x >= 19.4 && z >= 5.2 && z < 10.5) return NAMES.rooms.trophyGallery;
      return NAMES.rooms.landing2FMansion;
    }
    if (x >= 18.8 && z >= 4.8) return NAMES.rooms.mansionGarage;
    if (x >= 14.4 && z < 4.8) return NAMES.rooms.mansionToilet1F;
    if (x >= 8.8 && x < 14.4 && z < 5.2) return NAMES.rooms.mansionKitchen;
    if (x >= 16.5 && z >= 7.6 && z < 11.0) return NAMES.rooms.securityRoom;
    if (x >= 14.55 && z >= 4.8 && z < 7.6) return NAMES.rooms.mansionStudy;
    if (x >= 8.8 && x < 14.55 && z >= 5.2 && z < 10.4) return NAMES.rooms.mansionDining;
    if (x < 8.8 && z >= 5.2 && z < 10.8) return NAMES.rooms.mansionLiving;
    return NAMES.rooms.grandHall;
  }

  public openDoorNear(pos: { x: number; y: number; z: number }, range: number): boolean {
    let any = false;
    for (const d of this.doors) {
      if (d.locked || d.isOpen) continue;
      if (Math.hypot(d.center.x - pos.x, d.center.z - pos.z) <= range && Math.abs(d.center.y - pos.y) <= 1.6) {
        d.isOpen = true;
        this.markCollidersDirty();
        any = true;
      }
    }
    return any;
  }

  public getCreaturePropWorldHooks(): CreaturePropWorldHooks {
    return {
      getMesses: (): CreatureMessItem[] => {
        const out: CreatureMessItem[] = this.propManager.getMessesForCreature();
        for (const d of this.doors) {
          if (d.isOpen) {
            out.push({
              id: d.id,
              kind: 'open_door',
              pos: { x: d.center.x, y: d.center.y, z: d.center.z },
              priority: 1.05,
            });
          }
        }
        return out;
      },
      tidyMessNear: (pos, radius) => {
        let tidied = this.propManager.tidyMessNearForCreature(pos, radius);
        for (const d of this.doors) {
          if (!d.isOpen) continue;
          const dist = Math.hypot(d.center.x - pos.x, d.center.z - pos.z);
          if (dist <= radius && Math.abs(d.center.y - pos.y) <= 1.75) {
            d.isOpen = false;
            this.markCollidersDirty();
            audioEngine.playSfx('door_hinge', d.center, 0.72, 0);
            tidied = true;
          }
        }
        return tidied;
      },
      closeDoorBehind: (pos, prevPos, radius) => {
        let closedAny = false;
        const moveX = pos.x - prevPos.x;
        const moveZ = pos.z - prevPos.z;
        for (const d of this.doors) {
          if (!d.isOpen) continue;
          const dx = d.center.x - pos.x;
          const dz = d.center.z - pos.z;
          const dist = Math.hypot(dx, dz);
          const behindDot = dx * moveX + dz * moveZ;
          if (Math.abs(d.center.y - pos.y) <= 1.75 && dist >= 0.65 && dist <= radius && behindDot <= 0.05) {
            d.isOpen = false;
            this.markCollidersDirty();
            audioEngine.playSfx('door_hinge', d.center, 0.72, 0);
            closedAny = true;
          }
        }
        return closedAny;
      },
      lockDoorBehind: () => false,
    };
  }

  private markCollidersDirty(): void {
    this.collidersDirty = true;
    this.colliderCacheDirty = true;
  }

  private ensureColliderCaches(): void {
    if (!this.colliderCacheDirty) return;
    this.colliderCacheDirty = false;
    const dyn = this.getDynamicColliders();
    this.cachedColliders = [...this.staticColliders, ...dyn];
    const sight: ColliderBox[] = [];
    for (let i = 0; i < this.cachedColliders.length; i++) {
      const b = this.cachedColliders[i];
      if (b.maxY - b.minY >= 1.35) sight.push(b);
    }
    this.cachedSightBlockers = sight;
  }

  public getColliders(): ColliderBox[] {
    this.ensureColliderCaches();
    return this.cachedColliders;
  }

  public getSightBlockers(): ColliderBox[] {
    this.ensureColliderCaches();
    return this.cachedSightBlockers;
  }

  public getRoomAuditDefs(): RoomAuditDef[] {
    return this.roomDefs;
  }

  public getInteractableSummary(): InteractableSummary {
    const all = this.collectInteractables();
    const hidingCount = this.propManager.hidingSpots.length;
    return {
      totalInteractables: all.length,
      totalKnockables: this.wallSwitches.length,
      totalHidingSpots: hidingCount,
      byRoom: this.roomDefs.map((r) => ({
        room: r.name,
        total: Math.max(1, Math.round(all.length / Math.max(1, this.roomDefs.length))),
        knockable: 0,
        hiding: this.propManager.hidingSpots.filter((h) => h.room === r.name).length,
      })),
    };
  }

  public validateWallSwitches(): SwitchValidationResult[] {
    return this.wallSwitches.map((sw) => ({
      id: sw.id,
      roomId: sw.roomId,
      wallId: sw.wallId,
      label: sw.label,
      status: sw.validationStatus,
      wallDistM: Math.round(sw.wallDistM * 1000) / 1000,
      position: { x: sw.worldPos.x, y: sw.worldPos.y, z: sw.worldPos.z },
      normal: { x: sw.normal.x, y: sw.normal.y, z: sw.normal.z },
    }));
  }

  public auditLayout(): NavAuditReport {
    return this.navGrid.auditLayout(
      { floor: '1F', x: 11.7, z: 14.7 },
      this.roomDefs,
      this.doorDefs
    );
  }

  public setNavDebugVisible(visible: boolean): void {
    this.navDebugVisible = visible;
    if (visible && !this.navDebugOverlay) {
      this.navDebugOverlay = this.navGrid.createDebugOverlayMesh(0.9);
      this.scene.add(this.navDebugOverlay);
    }
    if (this.navDebugOverlay) this.navDebugOverlay.visible = visible;
  }

  public isNavDebugVisible(): boolean {
    return this.navDebugVisible;
  }

  public applyTimeOfDay(phase: TimeOfDayPhase): void {
    this.timeOfDay = phase;
    const preset = VISTA_LIGHTING_PRESETS[phase];
    this.scene.background = new THREE.Color(preset.bgHex);
    this.scene.fog = new THREE.Fog(preset.fogHex, preset.fogNear, preset.fogFar);
    this.hemiLight.color.setHex(preset.hemiSky);
    this.hemiLight.groundColor.setHex(preset.hemiGround);
    this.hemiLight.intensity = preset.hemiIntensity;
    this.ambientLight.color.setHex(preset.ambientHex);
    this.ambientLight.intensity = preset.ambientIntensity;
    this.sunLight.color.setHex(preset.sunHex);
    this.sunLight.intensity = preset.sunIntensity;
    this.sunLight.position.set(...preset.sunPos);
    this.exteriorVista.setTimeOfDay(phase);

    this.scene.traverse((obj) => {
      if (obj.name === 'anime_window_sunbeam') obj.visible = phase === 'day';
    });
    for (const l of this.roomLights) this.refreshLampVisual(l);
  }

  public setQuality(quality: QualityTier): void {
    this.quality = quality;
  }

  public setRedAlert(intensity01: number): void {
    if (intensity01 > 0.05) {
      this.ambientLight.color.setRGB(
        1.0,
        THREE.MathUtils.lerp(0.95, 0.36, intensity01),
        THREE.MathUtils.lerp(0.88, 0.36, intensity01)
      );
    } else {
      this.ambientLight.color.setHex(VISTA_LIGHTING_PRESETS[this.timeOfDay].ambientHex);
    }
  }

  private refreshLampVisual(l: RoomLightAnchor): void {
    l.bulbMat.color.set(l.isOn ? '#fff7dc' : '#55524b');
    l.bulbMat.emissive.setHex(l.isOn ? l.color : 0x000000);
    l.bulbMat.emissiveIntensity = l.isOn ? (this.timeOfDay === 'day' ? 0.42 : 0.72) : 0;
    l.poolMat.opacity = l.isOn ? (this.timeOfDay === 'day' ? 0.045 : 0.1) : 0;
  }

  private refreshSecurityMonitors(): void {
    if (!this.monitorCtx || !this.monitorTex) return;
    const ctx = this.monitorCtx;
    ctx.fillStyle = '#07110d';
    ctx.fillRect(0, 0, 512, 256);

    const cams = this.securitySystem.getCamerasSnapshot();
    const cellW = 128;
    const cellH = 128;
    for (let i = 0; i < Math.min(8, cams.length); i++) {
      const c = cams[i];
      const gx = (i % 4) * cellW;
      const gy = Math.floor(i / 4) * cellH;
      ctx.fillStyle = c.seeingPlayer ? '#3b1c0c' : c.enabled ? '#0e241b' : '#181a1f';
      ctx.fillRect(gx + 3, gy + 3, cellW - 6, cellH - 6);
      ctx.strokeStyle = c.seeingPlayer ? '#f59e0b' : c.enabled ? '#34d399' : '#4b5563';
      ctx.lineWidth = 2;
      ctx.strokeRect(gx + 3, gy + 3, cellW - 6, cellH - 6);

      ctx.fillStyle = c.enabled ? '#d1fae5' : '#9ca3af';
      ctx.font = 'bold 13px monospace';
      ctx.fillText(`CAM 0${i + 1}`, gx + 10, gy + 24);
      ctx.font = '11px monospace';
      ctx.fillText(c.seeingPlayer ? 'BREACH!' : c.enabled ? 'ACTIVE' : 'OFFLINE', gx + 10, gy + 44);
      ctx.fillText(c.id.replace('cam_', '').toUpperCase(), gx + 10, gy + 112);
    }
    this.monitorTex.needsUpdate = true;
  }

  public getSpawnPos(entryKind: 'front' | 'garage' = 'front'): { pos: THREE.Vector3; yaw: number } {
    if (entryKind === 'garage') {
      return { pos: new THREE.Vector3(19.6, Y_1F, 14.5), yaw: 0 };
    }
    return { pos: new THREE.Vector3(11.7, Y_1F, 14.7), yaw: 0 };
  }

  public getActivePointLightCount(): number {
    return this.pointLightPool.filter((l) => l.intensity > 0.01).length;
  }

  public consumeCollidersDirty(): boolean {
    const v = this.collidersDirty;
    this.collidersDirty = false;
    return v;
  }

  public getLastSecuritySnapshot(): SecurityAlertSnapshot {
    return this.lastSecuritySnap;
  }

  public update(
    dt: number,
    elapsed = 0,
    playerPos?: THREE.Vector3,
    playerEyePos?: THREE.Vector3,
    playerHidden = false,
    securityOpts?: { playerTorchOn?: boolean; playerCrouching?: boolean }
  ): SecurityAlertSnapshot {
    const pPos = playerPos ?? this.defaultPlayerPos;
    const pEye = playerEyePos ?? this.defaultEyePos.set(pPos.x, pPos.y + 1.55, pPos.z);

    if (this.panelCooldownSec > 0) this.panelCooldownSec = Math.max(0, this.panelCooldownSec - dt);
    if (this.junction1CooldownSec > 0) this.junction1CooldownSec = Math.max(0, this.junction1CooldownSec - dt);
    if (this.junction2CooldownSec > 0) this.junction2CooldownSec = Math.max(0, this.junction2CooldownSec - dt);

    this.propManager.update(dt, elapsed);
    this.loreNotes.update(elapsed);

    for (const d of this.doors) {
      const target = d.isOpen ? 1 : 0;
      if (Math.abs(d.lerp - target) > 0.002) {
        const prevOpen = d.lerp >= 0.45;
        d.lerp += (target - d.lerp) * Math.min(1, dt * 8.0);
        d.pivot.rotation.y = THREE.MathUtils.lerp(d.closedYaw, d.openYaw, d.lerp);
        if ((d.lerp >= 0.45) !== prevOpen) this.markCollidersDirty();
      }
    }

    const trunkTarget = this.trunkPopped ? 1 : 0;
    if (Math.abs(this.trunkLerp - trunkTarget) > 0.002) {
      this.trunkLerp += (trunkTarget - this.trunkLerp) * Math.min(1, dt * 6.0);
      this.trunkPivot.rotation.x = this.trunkLerp * 1.05;
    }

    const bsTarget = this.bookshelfOpen ? 1 : 0;
    if (Math.abs(this.bookshelfLerp - bsTarget) > 0.002) {
      const prevOpen = this.bookshelfLerp >= 0.45;
      this.bookshelfLerp += (bsTarget - this.bookshelfLerp) * Math.min(1, dt * 5.0);
      this.bookshelfPivot.rotation.y = this.bookshelfLerp * 1.48;
      if ((this.bookshelfLerp >= 0.45) !== prevOpen) this.markCollidersDirty();
    }

    const dw1Target = this.dumbwaiterDoor1FOpen ? -1.45 : 0;
    this.dumbwaiterDoor1FPivot.rotation.y += (dw1Target - this.dumbwaiterDoor1FPivot.rotation.y) * Math.min(1, dt * 7);
    const dw2Target = this.dumbwaiterFloor === '2F' ? -1.45 : 0;
    this.dumbwaiterDoor2FPivot.rotation.y += (dw2Target - this.dumbwaiterDoor2FPivot.rotation.y) * Math.min(1, dt * 7);
    const trayTargetY = this.dumbwaiterFloor === '2F' ? Y_2F + 0.95 : Y_1F + 0.95;
    this.dumbwaiterTrayMesh.position.y += (trayTargetY - this.dumbwaiterTrayMesh.position.y) * Math.min(1, dt * 4);

    if (this.chinaCabinetOpen) {
      this.chinaDoorPivot.rotation.y += (1.4 - this.chinaDoorPivot.rotation.y) * Math.min(1, dt * 6);
    }

    const caseTarget = this.displayCaseSolved ? 1 : 0;
    if (Math.abs(this.displayCaseLerp - caseTarget) > 0.002) {
      this.displayCaseLerp += (caseTarget - this.displayCaseLerp) * Math.min(1, dt * 6);
      this.displayCaseLidPivot.rotation.x = -this.displayCaseLerp * 1.25;
    }

    const vaultTarget = this.vaultOpen ? 1 : 0;
    if (Math.abs(this.vaultLerp - vaultTarget) > 0.002) {
      const prevOpen = this.vaultLerp >= 0.45;
      this.vaultLerp += (vaultTarget - this.vaultLerp) * Math.min(1, dt * 3.8);
      this.vaultWheelMesh.rotation.x = this.vaultLerp * Math.PI * 3.0;
      this.vaultDoorPivot.rotation.y = THREE.MathUtils.lerp(0, -1.65, Math.max(0, (this.vaultLerp - 0.25) / 0.75));
      if ((this.vaultLerp >= 0.45) !== prevOpen) this.markCollidersDirty();
    }

    for (let i = 0; i < this.parts.length; i++) {
      const p = this.parts[i];
      if (!p.collected && p.mesh.visible) {
        p.mesh.rotation.y = elapsed * 1.9 + i;
        p.mesh.position.y = p.pos.y + Math.sin(elapsed * 2.8 + i) * 0.03;
      }
    }

    this.lastSecuritySnap = this.securitySystem.update(
      pPos,
      pEye,
      playerHidden,
      this.getSightBlockers(),
      dt,
      securityOpts
    );

    const galleryLocked = this.lastSecuritySnap.galleryLockRemaining > 0;
    const lockTarget = galleryLocked ? 1 : 0;
    if (Math.abs(this.galleryShutterLerp - lockTarget) > 0.002) {
      const prevClosed = this.galleryShutterLerp > 0.35;
      this.galleryShutterLerp += (lockTarget - this.galleryShutterLerp) * Math.min(1, dt * 8);
      this.galleryShutterMesh.position.y = THREE.MathUtils.lerp(Y_2F + 3.4, Y_2F + 1.15, this.galleryShutterLerp);
      if ((this.galleryShutterLerp > 0.35) !== prevClosed) this.markCollidersDirty();
    }
    if (galleryLocked !== this.lastGalleryLocked) {
      this.lastGalleryLocked = galleryLocked;
      this.markCollidersDirty();
    }

    this.setRedAlert(this.lastSecuritySnap.alertActive ? 0.65 + 0.35 * Math.sin(elapsed * 8.0) : 0);

    // Zero-GC nearest-N active room lights selection
    const buf = this.nearestLightBuf;
    let count = 0;
    for (let i = 0; i < this.roomLights.length; i++) {
      const l = this.roomLights[i];
      if (!l.isOn) continue;
      const dist2 = l.pos.distanceToSquared(pPos);
      if (count < buf.length) {
        buf[count].l = l;
        buf[count].dist2 = dist2;
      } else {
        buf.push({ l, dist2 });
      }
      count++;
    }
    // Simple insertion sort on small N (<=12) — zero allocations
    for (let i = 1; i < count; i++) {
      const curL = buf[i].l;
      const curD = buf[i].dist2;
      let j = i - 1;
      while (j >= 0 && buf[j].dist2 > curD) {
        buf[j + 1].l = buf[j].l;
        buf[j + 1].dist2 = buf[j].dist2;
        j--;
      }
      buf[j + 1].l = curL;
      buf[j + 1].dist2 = curD;
    }

    for (let i = 0; i < this.pointLightPool.length; i++) {
      const pl = this.pointLightPool[i];
      if (i < count) {
        const l = buf[i].l;
        pl.position.copy(l.pos);
        pl.color.setHex(l.color);
        pl.distance = l.distance;
        pl.intensity = this.timeOfDay === 'day' ? l.dayIntensity : l.nightIntensity;
      } else {
        pl.intensity = 0;
      }
    }

    this.monitorRefreshTimer += dt;
    if (this.monitorRefreshTimer >= 0.45) {
      this.monitorRefreshTimer = 0;
      this.refreshSecurityMonitors();
    }

    this.statueCaseGlassMat.opacity = 0.28 + 0.06 * Math.sin(elapsed * 2.1);

    return this.lastSecuritySnap;
  }

  public dispose(): void {
    attractorManager.clearForHouse('house4_mansion');
    this.securitySystem.dispose();
    this.loreNotes.dispose();
    this.exteriorVista.dispose();
    this.texSet.dispose();
    this.monitorTex?.dispose();
    for (const g of this.ownedGeos) g.dispose();
    for (const m of this.ownedMats) m.dispose();
  }
}
