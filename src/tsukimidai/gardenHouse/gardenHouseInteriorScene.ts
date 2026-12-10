import * as THREE from 'three';
import { ColliderBox } from '../config';
import { QualityPreset } from '../main';
import {
  GAME_CONFIG,
  HOUSE2_WALL_SWITCH_CONFIGS,
  SurfaceTag,
  TimeOfDayPhase,
} from '../../config/gameConfig';
import { NAMES } from '../../config/names';
import { audioEngine } from '../../systems/audioEngine';
import { Interactable } from '../../systems/interactable';
import {
  InteractableSummary,
  PropInteractionManager,
} from '../../systems/propInteractionSystem';
import type { CreatureMessItem, CreaturePropWorldHooks } from '../../systems/creatureBehaviors';
import { NobitaTextureLibrary } from '../nobitaHouse/textures';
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
import { House2LoreNotesPropSet } from '../../story/loreNoteProps';
import {
  buildSculptedBathDuckboard,
  buildSculptedBathWashArea,
  buildSculptedOfuroBathtub,
  buildSculptedRetroFridge,
  buildSculptedToilet,
  buildSculptedToiletAccessories,
  buildSculptedWashingMachine,
  buildSculptedWashroomVanity,
} from '../nobitaHouse/detailedProps';
import {
  buildRecessedWindow,
  InteriorExteriorVista,
} from '../shared/interiorExteriorVista';
import {
  buildCreamLShapedSofa,
  buildDetailedBlueTileMaterial,
  buildDetailedKitchenCounter,
  buildPaneledWardrobe,
  buildPrincessPinkBed,
  buildSculptedBookshelfWithBooks,
  buildSculptedDiningSet,
  buildSculptedDoubleBed,
  buildSculptedKotatsu,
  buildSculptedUprightPiano,
  buildShizukaStudyDesk,
  buildViolinOnStand,
} from '../shared/detailedHouseProps';
import { createGardenHouseTextures, GardenHouseTextureSet } from './gardenHouseTextures';
import {
  addDoorFrameTrim,
  addWallTrimRuns,
  applyAnimeCelShadingToSubtree,
} from '../shared/animeCelShading';

// ============================================================================
// Canonical Floorplan Constants — Minamoto Residence (Shizuka's House, house2_garden)
// Strictly traced from Blueprint 1A (Ground Floor) & Blueprint 1B (Second Floor)
// with an engineered Separate Private Toilet Room (walled off from Bath & Washroom!)
// Footprint: W = 10.6 m (x: 0..10.6), D = 9.4 m (z: 0 Front/South .. 9.4 Rear/North)
// ============================================================================
const W_MAIN = 10.6;
const D_MAIN = 9.4;
const H2_SCALE_XZ = 1.14;

const Y_GENKAN = 0.0;
const Y_1F = 0.25;
const Y_CEIL_1F = 3.0;
const Y_2F = 3.35;
const Y_CEIL_2F = 6.15;

// 1F Partition coordinates (Blueprint 1A + Separate Toilet Room)
const X_TATAMI_E = 3.8;        // Tatami Room (0..3.8) | Genkan & Hall (3.8..6.08)
const X_BATH_WASH = 2.38;      // Bathroom UB (0..2.38) | Toilet & Washroom (2.38..4.98)
const X_TOILET_E = 3.85;       // Separate Private Toilet Room (2.38..3.85, z: 5.8..7.35) | North Hallway (3.85..4.98)
const X_WASH_E = 4.98;         // Washroom/Laundry (2.38..4.98, z: 7.35..9.4) | Staircase (4.98..6.08)
const X_HALL_E = 6.08;         // Central Hall & Stairs (3.8..6.08) | Living & Kitchen (6.08..10.6)
const Z_GENKAN = 1.9;          // Front Genkan (0..1.9) | Central Hall (1.9..5.8)
const Z_LIVING_KITCHEN = 5.0;  // Living/Music Room (0..5.0) | Kitchen (5.0..9.4)
const Z_TATAMI_N = 5.8;        // Tatami (0..5.8) | Bathroom & Separate Toilet (5.8..7.35)
const Z_TOILET_N = 7.35;       // Separate Toilet & North Hall (5.8..7.35) | Washroom/Laundry (7.35..9.4)

// 2F Partition coordinates (Blueprint 1B)
const Z_2F_BALCONY_N = 1.35;   // South Front Balcony (0..1.35) | Shizuka's Bedroom (1.35..4.60)
const X_2F_SHIZUKA_E = 8.1;    // Shizuka's Bedroom & Balcony width (0..8.1)
const Z_2F_SHIZUKA_N = 4.60;   // Shizuka's Bedroom (1.35..4.60) | Study, Stairwell & Parents' Bedroom (4.60..9.4)
const X_2F_STUDY_E = 3.8;      // Father's Study (0..3.8) | 2F West Hall & Stairs (3.8..6.08)
const X_2F_PARENTS_W = 6.08;   // 2F Landing/Stairs (3.8..6.08) | Parents' Bedroom (6.08..10.6)

// Staircase climbing North (+Z) along East side of Central Hall (Blueprint 1A & 1B)
const STAIR_MIN_X = 5.02;
const STAIR_MAX_X = 6.02;
const STAIR_START_Z = 4.65;
const STAIR_END_Z = 7.95;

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
  switchRocker?: THREE.Mesh;
}

interface WallSwitchEntry {
  id: string;
  roomId: string;
  wallId: string;
  lampId: string;
  label: string;
  floor: '1F' | '2F';
  worldPos: THREE.Vector3;
  normal: THREE.Vector3;
  plateObj: THREE.Object3D;
  rocker: THREE.Mesh;
  validationStatus: SwitchValidationStatus;
  wallDistM: number;
}

interface AnimatedDoor {
  id: string;
  label: string;
  kind: 'swing' | 'slideX' | 'slideZ';
  object: THREE.Object3D;
  closedValue: number;
  openValue: number;
  current: number;
  target: number;
  center: THREE.Vector3;
  colliderIdx?: number;
  lockedKeyId?: string;
  locked?: boolean;
  shakeTimer?: number;
  shakeBasePos?: THREE.Vector3;
}

interface CollectiblePartAnchor {
  id: string;
  label: string;
  mesh: THREE.Group;
  glowMat: THREE.MeshStandardMaterial;
  worldPos: THREE.Vector3;
  collected: boolean;
  isAvailable: () => boolean;
}

function addBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  castShadow = false,
  receiveShadow = true
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = castShadow;
  m.receiveShadow = receiveShadow;
  parent.add(m);
  return m;
}

/**
 * Builds a realistic sculpted 3D pleated anime fabric curtain panel with soft pinched folds
 * (replacing flat box or cylinder curtains).
 */
function buildSculptedAnimeCurtain(
  width: number,
  height: number,
  colorHex: number,
  folds = 5,
  depth = 0.055
): THREE.Group {
  const group = new THREE.Group();
  const segX = Math.max(18, folds * 4);
  const segY = 12;
  const geo = new THREE.PlaneGeometry(width, height, segX, segY);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const u = (px + width * 0.5) / width;
    const v = (py + height * 0.5) / height; // 0 bottom .. 1 top
    const wave = Math.sin(u * Math.PI * 2 * folds);
    const flare = 0.72 + (1 - v) * 0.45;
    const zOff = wave * depth * flare + Math.sin(v * Math.PI) * 0.016;
    pos.setZ(i, zOff);
  }
  geo.computeVertexNormals();
  const drapeMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.84,
    side: THREE.DoubleSide,
  });
  const drape = new THREE.Mesh(geo, drapeMat);
  group.add(drape);
  // Top pleated header tape
  const headerMat = new THREE.MeshStandardMaterial({ color: 0xfff8ee, roughness: 0.8 });
  const header = new THREE.Mesh(new THREE.BoxGeometry(width * 1.01, 0.06, depth * 1.2), headerMat);
  header.position.y = height * 0.5 - 0.02;
  group.add(header);
  return group;
}

export type House2ExitKind = 'front' | 'back' | 'engawa';

/**
 * Full two-story playable interior for House 2 — Minamoto Residence (Shizuka's House, house2_garden).
 * Rebuilt room-by-room to match Blueprint 1A & 1B:
 * - 1F: SW Japanese Tatami Room (6-mat), Front-Center Genkan -> Central Hall -> North Staircase,
 *       SE Living/Music Room (Upright Piano, Cream L-Sofa), NW Sky-Blue Bathroom (UB),
 *       N-Center Washroom/Laundry (Vanity, Washer, 1F Toilet, Breaker Box), NE Kitchen (Counter, Fridge, Dining, East Back Door).
 * - 2F: South Shizuka's Bedroom (Pastel Pink, Princess Bed, Study Desk, Vanity, Wardrobe) + Full-Width South Balcony,
 *       NW Father's Study (Locked with Study Key, Wall Safe 0-7-1), NE Parents' Bedroom (Blue Quilt Bed, Wardrobe, Dresser),
 *       Central 2F Stairwell & Landing.
 */
export class GardenHouseInteriorScene {
  public readonly scene = new THREE.Scene();
  public readonly propManager = new PropInteractionManager();
  public readonly loreNotes: House2LoreNotesPropSet;
  public navGrid!: BuildingNavGrid;

  private readonly root = new THREE.Group();
  private readonly ceil1Group = new THREE.Group();
  private readonly ceil2Group = new THREE.Group();
  private readonly tex: NobitaTextureLibrary;
  private readonly gardenTex: GardenHouseTextureSet;
  private hamsterWheelPivot: THREE.Group | null = null;
  private hamsterBodyGroup: THREE.Group | null = null;

  private quality: QualityPreset;
  private cutaway = false;
  private timeOfDay: TimeOfDayPhase = 'day';
  private powerOut = false;

  private readonly staticColliders: ColliderBox[] = [];
  private readonly dynamicDoorColliders: Array<{ box: ColliderBox; enabled: boolean }> = [];
  private collidersDirty = false;
  private readonly wallBoxes: ColliderBox[] = [];
  private readonly sightBlockers: ColliderBox[] = [];
  private readonly doors: AnimatedDoor[] = [];
  private redAlert01 = 0;
  private readonly roomLights: RoomLightAnchor[] = [];
  private readonly wallSwitches: WallSwitchEntry[] = [];
  private readonly pointLights: THREE.PointLight[] = [];
  private readonly partAnchors: CollectiblePartAnchor[] = [];
  private readonly windowGlowMats: THREE.MeshBasicMaterial[] = [];

  private hemiLight!: THREE.HemisphereLight;
  private sunLight!: THREE.DirectionalLight;
  private ambientLight!: THREE.AmbientLight;
  private activePointLightCount = 0;

  // Puzzle state
  private pianoBenchOpen = false;
  private vanityMirrorOpen = false;
  private vanitySecretOpen = false;
  private washMirrorOpen = false;
  private screwCoverRemoved = false;
  private safeUnlocked = false;
  private safeDoorPivot!: THREE.Group;
  private safeDoorLerp = 0;
  private breakerLeverMesh!: THREE.Mesh;
  private breakerLedMat!: THREE.MeshStandardMaterial;
  private teaTinKeyMesh!: THREE.Group;
  private pianoLidKeyMesh!: THREE.Group;

  // Walkable grid overlay
  private navOverlayMesh: THREE.Group | null = null;
  private navOverlayVisible = false;

  // Callbacks
  private onCollectPart?: (partId: string, label: string) => void;
  private onCollectNote?: (noteId: string) => void;
  private onOpenSafeLock?: () => void;
  private onBreakerChanged?: (isPowerOut: boolean) => void;
  private onRequestExit?: (kind: House2ExitKind) => void;
  private onPianoKeyPlayed?: (noteIndex: number, pos: THREE.Vector3) => void;
  private onToast?: (msg: string) => void;

  // Audit definitions
  private readonly floorRects: NavFloorRect[] = [];
  private readonly roomAuditDefs: RoomAuditDef[] = [];
  private readonly doorAuditDefs: DoorAuditDef[] = [];

  private radialPoolTex: THREE.CanvasTexture | null = null;
  private exteriorVista!: InteriorExteriorVista;
  private pianoKeyMeshes: Array<{ mesh: THREE.Mesh; baseY: number; pressLerp: number; noteIndex: number; pos: THREE.Vector3 }> = [];

  constructor(quality: QualityPreset) {
    this.quality = quality;
    this.tex = new NobitaTextureLibrary();
    this.gardenTex = createGardenHouseTextures(quality);
    this.propManager.setPhysicsBounds(0.15, W_MAIN - 0.15, 0.15, D_MAIN - 0.15);

    this.scene.background = new THREE.Color('#8fd2f6');
    this.scene.fog = new THREE.Fog('#cbe8fa', 24, 74);

    // Sunlit outdoor sky dome + blooming garden & neighborhood backdrop visible from every window & 2F balcony
    this.exteriorVista = new InteriorExteriorVista({
      theme: 'garden',
      houseMinX: 0,
      houseMaxX: W_MAIN * H2_SCALE_XZ,
      houseMinZ: 0,
      houseMaxZ: D_MAIN * H2_SCALE_XZ,
      groundY: -0.06,
    });
    this.scene.add(this.exteriorVista.root);

    this.scene.add(this.root);
    this.root.add(this.ceil1Group);
    this.root.add(this.ceil2Group);

    this.radialPoolTex = this.createRadialPoolTexture();

    this.setupLighting();
    this.buildFloorsAndCeilings();
    this.buildWallsAndDoors();
    this.buildStairsAndUnderStairsCloset();
    this.buildGroundFloorFurniture();
    this.buildWetRoomsAndBreaker();
    this.buildSecondFloorFurniture();
    this.buildHidingSpots();
    this.buildCeilingLampsAndSwitches();

    // 5 Collectible Lore Notes for House 2
    this.loreNotes = new House2LoreNotesPropSet();
    this.root.add(this.loreNotes.root);

    // Apply crisp, sunlit Doraemon 3D anime cel-shading + 3D ink outlines across all interior architecture & props
    applyAnimeCelShadingToSubtree(this.root);

    this.defineAuditMetadata();
    this.applyComfortRoomScale();
    this.rebuildNavGrid();
    this.setTimeOfDay('day');
    this.setQuality(quality);
  }

  private createRadialPoolTexture(): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0, 'rgba(255, 240, 200, 0.34)');
    g.addColorStop(0.5, 'rgba(255, 228, 172, 0.14)');
    g.addColorStop(1, 'rgba(255, 220, 150, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createPartVisual(colorHex: string): { group: THREE.Group; glowMat: THREE.MeshStandardMaterial } {
    const g = new THREE.Group();
    const glowMat = new THREE.MeshStandardMaterial({
      color: colorHex,
      roughness: 0.25,
      metalness: 0.45,
      emissive: new THREE.Color(colorHex),
      emissiveIntensity: 0.9,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: '#d4a64a',
      roughness: 0.32,
      metalness: 0.7,
    });
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.085, 0), glowMat);
    core.position.y = 0.08;
    g.add(core);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.014, 8, 16), brassMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.08;
    g.add(ring);
    return { group: g, glowMat };
  }

  private createKeyVisual(colorHex = '#d9b04c'): THREE.Group {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: colorHex,
      roughness: 0.25,
      metalness: 0.8,
      emissive: new THREE.Color(colorHex),
      emissiveIntensity: 0.45,
    });
    const bow = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.008, 6, 12), mat);
    bow.rotation.x = Math.PI / 2;
    bow.position.set(-0.04, 0.015, 0);
    g.add(bow);
    addBox(g, 0.09, 0.012, 0.012, mat, 0.02, 0.015, 0);
    addBox(g, 0.014, 0.012, 0.028, mat, 0.052, 0.015, 0.014);
    addBox(g, 0.012, 0.012, 0.022, mat, 0.032, 0.015, 0.012);
    return g;
  }

  private setupLighting(): void {
    this.hemiLight = new THREE.HemisphereLight(0xdff3ff, 0xc9b498, 0.44);
    this.scene.add(this.hemiLight);

    this.ambientLight = new THREE.AmbientLight(0xfff5e4, 0.14);
    this.scene.add(this.ambientLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1cf, 0.94);
    this.sunLight.position.set(14, 24, -12);
    this.scene.add(this.sunLight);

    // 4 pooled dynamic PointLights (subtle warm fill in day, rich cozy lamps at night)
    for (let i = 0; i < 4; i++) {
      const pl = new THREE.PointLight('#ffe8bd', 0, 12.5, 1.5);
      pl.position.set(5 * H2_SCALE_XZ, 2.5, 4.5 * H2_SCALE_XZ);
      this.scene.add(pl);
      this.pointLights.push(pl);
    }
  }

  private addStaticCollider(minX: number, maxX: number, minY: number, maxY: number, minZ: number, maxZ: number, isSightBlocker = false): void {
    const b: ColliderBox = { minX, maxX, minY, maxY, minZ, maxZ };
    this.staticColliders.push(b);
    if (isSightBlocker) this.sightBlockers.push(b);
  }

  private addWallBox(
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    yBottom: number,
    yTop: number,
    mat: THREE.Material,
    parent: THREE.Object3D = this.root,
    isSightBlocker = true
  ): THREE.Mesh {
    const w = Math.abs(x2 - x1);
    const h = yTop - yBottom;
    const d = Math.abs(z2 - z1);
    const cx = (x1 + x2) * 0.5;
    const cy = (yBottom + yTop) * 0.5;
    const cz = (z1 + z2) * 0.5;
    const mesh = addBox(parent, w, h, d, mat, cx, cy, cz, false, true);
    const box: ColliderBox = {
      minX: Math.min(x1, x2),
      maxX: Math.max(x1, x2),
      minY: yBottom,
      maxY: yTop,
      minZ: Math.min(z1, z2),
      maxZ: Math.max(z1, z2),
    };
    this.staticColliders.push(box);
    this.wallBoxes.push(box);
    if (isSightBlocker) this.sightBlockers.push(box);
    return mesh;
  }

  /** Helper: builds wall along X at fixed Z with optional doorway or window openings [s, e] */
  private buildWallX(
    zCenter: number,
    thickness: number,
    xStart: number,
    xEnd: number,
    yBottom: number,
    yTop: number,
    mat: THREE.Material,
    openings: Array<{ s: number; e: number; doorH?: number; sillH?: number }> = []
  ): void {
    const halfT = thickness * 0.5;
    const sorted = [...openings].sort((a, b) => a.s - b.s);
    let cursor = xStart;
    for (const op of sorted) {
      if (op.s > cursor + 0.01) {
        this.addWallBox(cursor, zCenter - halfT, op.s, zCenter + halfT, yBottom, yTop, mat);
      }
      const headerY = yBottom + (op.doorH ?? 2.15);
      if (op.sillH !== undefined && op.sillH > 0.01) {
        const sillY = yBottom + op.sillH;
        addBox(
          this.root,
          op.e - op.s,
          sillY - yBottom,
          thickness,
          mat,
          (op.s + op.e) * 0.5,
          (yBottom + sillY) * 0.5,
          zCenter
        );
        this.addStaticCollider(op.s, op.e, yBottom, yTop, zCenter - halfT, zCenter + halfT, false);
      }
      if (headerY < yTop - 0.02) {
        addBox(
          this.root,
          op.e - op.s,
          yTop - headerY,
          thickness,
          mat,
          (op.s + op.e) * 0.5,
          (headerY + yTop) * 0.5,
          zCenter
        );
      }
      cursor = op.e;
    }
    if (xEnd > cursor + 0.01) {
      this.addWallBox(cursor, zCenter - halfT, xEnd, zCenter + halfT, yBottom, yTop, mat);
    }
  }

  /** Helper: builds wall along Z at fixed X with optional doorway or window openings [s, e] */
  private buildWallZ(
    xCenter: number,
    thickness: number,
    zStart: number,
    zEnd: number,
    yBottom: number,
    yTop: number,
    mat: THREE.Material,
    openings: Array<{ s: number; e: number; doorH?: number; sillH?: number }> = []
  ): void {
    const halfT = thickness * 0.5;
    const sorted = [...openings].sort((a, b) => a.s - b.s);
    let cursor = zStart;
    for (const op of sorted) {
      if (op.s > cursor + 0.01) {
        this.addWallBox(xCenter - halfT, cursor, xCenter + halfT, op.s, yBottom, yTop, mat);
      }
      const headerY = yBottom + (op.doorH ?? 2.15);
      if (op.sillH !== undefined && op.sillH > 0.01) {
        const sillY = yBottom + op.sillH;
        addBox(
          this.root,
          thickness,
          sillY - yBottom,
          op.e - op.s,
          mat,
          xCenter,
          (yBottom + sillY) * 0.5,
          (op.s + op.e) * 0.5
        );
        this.addStaticCollider(xCenter - halfT, xCenter + halfT, yBottom, yTop, op.s, op.e, false);
      }
      if (headerY < yTop - 0.02) {
        addBox(
          this.root,
          thickness,
          yTop - headerY,
          op.e - op.s,
          mat,
          xCenter,
          (headerY + yTop) * 0.5,
          (op.s + op.e) * 0.5
        );
      }
      cursor = op.e;
    }
    if (zEnd > cursor + 0.01) {
      this.addWallBox(xCenter - halfT, cursor, xCenter + halfT, zEnd, yBottom, yTop, mat);
    }
  }

  private buildFloorsAndCeilings(): void {
    const woodMat = this.tex.getMaterial('woodFloor', 4, 4, { tint: '#f4e3c6' });
    const lightWoodMat = this.tex.getMaterial('woodFloor', 4, 4, { tint: '#f8ecd6' });
    const tatamiMat = this.tex.getMaterial('tatami', 3.4, 3.6, { tint: '#eef2d8' });
    const blueTileMat = buildDetailedBlueTileMaterial(3.2, 3.2);
    const washTileMat = buildDetailedBlueTileMaterial(2.6, 2.4);
    const toiletTileMat = new THREE.MeshStandardMaterial({ color: '#edf3f7', roughness: 0.52 });
    const genkanTileMat = new THREE.MeshStandardMaterial({ color: '#b4afa4', roughness: 0.78 });
    const ceilMat = new THREE.MeshStandardMaterial({ color: '#fffcf5', roughness: 0.88 });
    const balconyMat = new THREE.MeshStandardMaterial({ color: '#cdc7bc', roughness: 0.84 });
    const railMat = new THREE.MeshStandardMaterial({ color: '#6b4932', roughness: 0.72 });

    // ==================== 1F FLOORS — STRICTLY NON-OVERLAPPING SLABS (ZERO Z-FIGHTING!) ====================
    // 1. SW Japanese Tatami Room (x: 0..3.8, z: 0..5.8)
    addBox(this.root, X_TATAMI_E, 0.12, Z_TATAMI_N, tatamiMat, X_TATAMI_E * 0.5, Y_1F - 0.06, Z_TATAMI_N * 0.5);

    // 2. Front-Center Genkan (x: 3.8..6.08, z: 0..1.9) sunken stone tile + wooden step riser
    const genkanW = X_HALL_E - X_TATAMI_E;
    addBox(this.root, genkanW, 0.12, Z_GENKAN, genkanTileMat, (X_TATAMI_E + X_HALL_E) * 0.5, Y_GENKAN - 0.06, Z_GENKAN * 0.5);
    addBox(this.root, genkanW, 0.25, 0.12, woodMat, (X_TATAMI_E + X_HALL_E) * 0.5, 0.125, Z_GENKAN + 0.04);

    // 3. Central Hall South (x: 3.8..6.08, z: 1.9..5.8)
    addBox(this.root, genkanW, 0.12, Z_TATAMI_N - Z_GENKAN, woodMat, (X_TATAMI_E + X_HALL_E) * 0.5, Y_1F - 0.06, (Z_GENKAN + Z_TATAMI_N) * 0.5);

    // 4. North Hallway Corridor beside Stairs & Separate Toilet (x: 3.85..4.98, z: 5.8..7.35)
    addBox(this.root, X_WASH_E - X_TOILET_E, 0.12, Z_TOILET_N - Z_TATAMI_N, woodMat, (X_TOILET_E + X_WASH_E) * 0.5, Y_1F - 0.06, (Z_TATAMI_N + Z_TOILET_N) * 0.5);

    // 5. Staircase Base (x: 4.98..6.08, z: 5.8..9.4)
    addBox(this.root, X_HALL_E - X_WASH_E, 0.12, D_MAIN - Z_TATAMI_N, woodMat, (X_WASH_E + X_HALL_E) * 0.5, Y_1F - 0.06, (Z_TATAMI_N + D_MAIN) * 0.5);

    // 6. SE Living / Music Room (x: 6.08..10.6, z: 0..5.0) warm honey-oak wood
    addBox(this.root, W_MAIN - X_HALL_E, 0.12, Z_LIVING_KITCHEN, lightWoodMat, (X_HALL_E + W_MAIN) * 0.5, Y_1F - 0.06, Z_LIVING_KITCHEN * 0.5);

    // 7. NE Kitchen (x: 6.08..10.6, z: 5.0..9.4) bright light-oak wood
    addBox(this.root, W_MAIN - X_HALL_E, 0.12, D_MAIN - Z_LIVING_KITCHEN, woodMat, (X_HALL_E + W_MAIN) * 0.5, Y_1F - 0.06, (Z_LIVING_KITCHEN + D_MAIN) * 0.5);

    // 8. NW Bathroom UB (x: 0..2.38, z: 5.8..9.4) sky-blue ceramic tiles
    addBox(this.root, X_BATH_WASH, 0.12, D_MAIN - Z_TATAMI_N, blueTileMat, X_BATH_WASH * 0.5, Y_1F - 0.06, (Z_TATAMI_N + D_MAIN) * 0.5);

    // 9. Separate Private Toilet Room (x: 2.38..3.85, z: 5.8..7.35) clean ivory-blue ceramic tile
    addBox(this.root, X_TOILET_E - X_BATH_WASH, 0.12, Z_TOILET_N - Z_TATAMI_N, toiletTileMat, (X_BATH_WASH + X_TOILET_E) * 0.5, Y_1F - 0.06, (Z_TATAMI_N + Z_TOILET_N) * 0.5);

    // 10. Washroom / Laundry (x: 2.38..4.98, z: 7.35..9.4) pale sky-blue ceramic tiles
    addBox(this.root, X_WASH_E - X_BATH_WASH, 0.12, D_MAIN - Z_TOILET_N, washTileMat, (X_BATH_WASH + X_WASH_E) * 0.5, Y_1F - 0.06, (Z_TOILET_N + D_MAIN) * 0.5);

    // ==================== 1F CEILING SLABS (clean stairwell cutout x: 5.00..6.04, z: 4.62..7.98) ====================
    addBox(this.ceil1Group, 5.0, 0.06, D_MAIN, ceilMat, 2.5, Y_CEIL_1F, D_MAIN * 0.5);
    addBox(this.ceil1Group, 1.04, 0.06, 4.62, ceilMat, 5.52, Y_CEIL_1F, 2.31);
    addBox(this.ceil1Group, 1.04, 0.06, D_MAIN - 7.98, ceilMat, 5.52, Y_CEIL_1F, (7.98 + D_MAIN) * 0.5);
    addBox(this.ceil1Group, W_MAIN - 6.04, 0.06, D_MAIN, ceilMat, (6.04 + W_MAIN) * 0.5, Y_CEIL_1F, D_MAIN * 0.5);

    // ==================== 2F FLOORS (Blueprint 1B, leaving stairwell cutout x: 5.00..6.04, z: 4.62..7.98 clear!) ====================
    // South Balcony floor (x: 0..8.1, z: 0..1.35)
    addBox(this.root, X_2F_SHIZUKA_E, 0.18, Z_2F_BALCONY_N, balconyMat, X_2F_SHIZUKA_E * 0.5, Y_2F - 0.09, Z_2F_BALCONY_N * 0.5);
    // Shizuka's Bedroom honey-oak floor (x: 0..8.1, z: 1.35..4.60)
    addBox(this.root, X_2F_SHIZUKA_E, 0.18, Z_2F_SHIZUKA_N - Z_2F_BALCONY_N, lightWoodMat, X_2F_SHIZUKA_E * 0.5, Y_2F - 0.09, (Z_2F_BALCONY_N + Z_2F_SHIZUKA_N) * 0.5);
    // North half West of stairwell (Father's Study + 2F West Hall: x: 0..5.00, z: 4.60..9.4)
    addBox(this.root, 5.0, 0.18, D_MAIN - Z_2F_SHIZUKA_N, woodMat, 2.5, Y_2F - 0.09, (Z_2F_SHIZUKA_N + D_MAIN) * 0.5);
    // North Landing behind stairwell (x: 5.00..6.04, z: 7.98..9.4)
    addBox(this.root, 1.04, 0.18, D_MAIN - 7.98, woodMat, 5.52, Y_2F - 0.09, (7.98 + D_MAIN) * 0.5);
    // East half North (Parents' Bedroom: x: 6.04..10.6, z: 4.60..9.4)
    addBox(this.root, W_MAIN - 6.04, 0.18, D_MAIN - Z_2F_SHIZUKA_N, lightWoodMat, (6.04 + W_MAIN) * 0.5, Y_2F - 0.09, (Z_2F_SHIZUKA_N + D_MAIN) * 0.5);
    // Subtle lower roof apron visible outside East of Shizuka's room (x: 8.1..10.6, z: 0..4.6)
    const roofTileMat = new THREE.MeshStandardMaterial({
      color: this.gardenTex.orangeYellowTiles ? '#ffffff' : '#df943f',
      map: this.gardenTex.orangeYellowTiles ?? undefined,
      roughness: 0.65,
    });
    const eastRoofApron = addBox(this.root, W_MAIN - X_2F_SHIZUKA_E, 0.12, Z_2F_SHIZUKA_N, roofTileMat, (X_2F_SHIZUKA_E + W_MAIN) * 0.5, Y_2F - 0.18, Z_2F_SHIZUKA_N * 0.5);
    eastRoofApron.rotation.z = -0.14;

    // 2F Front Balcony dark-brown wooden slatted railings + colliders (Blueprint 1B & 1C)
    addBox(this.root, X_2F_SHIZUKA_E, 0.07, 0.08, railMat, X_2F_SHIZUKA_E * 0.5, Y_2F + 0.96, 0.05);
    addBox(this.root, X_2F_SHIZUKA_E, 0.05, 0.06, railMat, X_2F_SHIZUKA_E * 0.5, Y_2F + 0.16, 0.05);
    for (let bx = 0.2; bx <= X_2F_SHIZUKA_E - 0.2; bx += 0.24) {
      addBox(this.root, 0.04, 0.82, 0.04, railMat, bx, Y_2F + 0.56, 0.05);
    }
    addBox(this.root, 0.08, 0.98, Z_2F_BALCONY_N, railMat, 0.05, Y_2F + 0.49, Z_2F_BALCONY_N * 0.5);
    addBox(this.root, 0.08, 0.98, Z_2F_BALCONY_N, railMat, X_2F_SHIZUKA_E - 0.04, Y_2F + 0.49, Z_2F_BALCONY_N * 0.5);
    this.addStaticCollider(0.0, X_2F_SHIZUKA_E, Y_2F, Y_2F + 1.5, -0.05, 0.12, false);
    this.addStaticCollider(-0.05, 0.12, Y_2F, Y_2F + 1.5, 0.0, Z_2F_BALCONY_N, false);
    this.addStaticCollider(X_2F_SHIZUKA_E - 0.10, X_2F_SHIZUKA_E + 0.08, Y_2F, Y_2F + 1.5, 0.0, Z_2F_BALCONY_N, false);

    // 2F Ceiling slabs (covers Shizuka's room + Study + Landing + Parents' room)
    addBox(this.ceil2Group, X_2F_SHIZUKA_E, 0.08, Z_2F_SHIZUKA_N - Z_2F_BALCONY_N, ceilMat, X_2F_SHIZUKA_E * 0.5, Y_CEIL_2F, (Z_2F_BALCONY_N + Z_2F_SHIZUKA_N) * 0.5);
    addBox(this.ceil2Group, W_MAIN, 0.08, D_MAIN - Z_2F_SHIZUKA_N, ceilMat, W_MAIN * 0.5, Y_CEIL_2F, (Z_2F_SHIZUKA_N + D_MAIN) * 0.5);
  }

  private buildWallsAndDoors(): void {
    const plasterMat = this.tex.getMaterial('plasterCream', 6, 3, { tint: '#fffdf7' });
    const bathWallMat = buildDetailedBlueTileMaterial(3.4, 2.4);
    const woodDoorMat = new THREE.MeshStandardMaterial({ color: '#9c714c', roughness: 0.72 });
    const fusumaMat = new THREE.MeshStandardMaterial({ color: '#f7f1e3', roughness: 0.84 });
    const trimMat = new THREE.MeshStandardMaterial({ color: '#5c422f', roughness: 0.8 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: '#bfe0ee',
      roughness: 0.16,
      metalness: 0.1,
      transparent: true,
      opacity: 0.46,
    });
    const frostedGlassMat = new THREE.MeshStandardMaterial({
      color: '#d8ebf2',
      roughness: 0.45,
      transparent: true,
      opacity: 0.72,
    });

    const mountRealWindow = (
      w: number,
      h: number,
      x: number,
      y: number,
      z: number,
      rotY: number,
      opts: { frameColor?: number; curtainColor?: number | null; panesX?: number; panesY?: number } = {}
    ) => {
      const win = buildRecessedWindow({
        width: w,
        height: h,
        wallThickness: 0.16,
        frameColor: opts.frameColor ?? 0x593e2b,
        sillColor: 0xe6d2b0,
        curtainColor: opts.curtainColor === undefined ? 0xf7eee0 : opts.curtainColor,
        panesX: opts.panesX ?? 2,
        panesY: opts.panesY ?? 2,
      });
      win.position.set(x, y, z);
      win.rotation.y = rotY;
      this.root.add(win);
    };

    // ==================== 1F OUTER SHELL (thickness 0.14) WITH REAL TRANSPARENT WINDOWS ====================
    // South/Front Wall z = 0: Tatami window [0.7..3.1], Genkan Front Door [x=4.94], Living Room picture window [6.6..9.6]
    this.buildWallX(0.0, 0.14, 0.0, W_MAIN, Y_GENKAN, Y_CEIL_1F, plasterMat, [
      { s: 0.7, e: 3.1, sillH: 0.65, doorH: 2.38 },
      { s: 6.6, e: 9.6, sillH: 0.55, doorH: 2.40 },
    ]);
    mountRealWindow(2.4, 1.73, 1.9, Y_GENKAN + 1.515, 0.0, 0, { frameColor: 0x593e2b, curtainColor: 0xf4ecd8, panesX: 2, panesY: 2 });
    mountRealWindow(3.0, 1.85, 8.1, Y_GENKAN + 1.475, 0.0, 0, { frameColor: 0x593e2b, curtainColor: 0xfaebd7, panesX: 3, panesY: 2 });
    // Front Genkan Wooden Exit Door visual (x = 4.94, z = 0.08)
    addBox(this.root, 1.12, 2.08, 0.06, woodDoorMat, 4.94, Y_GENKAN + 1.04, 0.09);
    addBox(this.root, 0.08, 0.08, 0.08, new THREE.MeshStandardMaterial({ color: '#d4a64a', metalness: 0.7, roughness: 0.3 }), 5.36, Y_GENKAN + 1.0, 0.13);

    // West Outer Wall x = 0: Tatami Engawa Garden Sliding Window [1.6..3.8] + Bathroom West Window [6.6..7.8]
    this.buildWallZ(0.0, 0.14, 0.0, D_MAIN, Y_GENKAN, Y_CEIL_1F, plasterMat, [
      { s: 1.6, e: 3.8, sillH: 0.32, doorH: 2.36 },
      { s: 6.6, e: 7.8, sillH: 1.45, doorH: 2.28 },
    ]);
    mountRealWindow(2.2, 2.04, 0.0, Y_GENKAN + 1.34, 2.7, Math.PI / 2, { frameColor: 0x593e2b, curtainColor: null, panesX: 2, panesY: 2 });
    mountRealWindow(1.2, 0.83, 0.0, Y_GENKAN + 1.865, 7.2, Math.PI / 2, { frameColor: 0xc2ccd4, curtainColor: null, panesX: 2, panesY: 1 });

    // East Outer Wall x = W_MAIN (10.6): Living East Window [3.5..4.6] + Kitchen Back Door at z = 6.35
    this.buildWallZ(W_MAIN, 0.14, 0.0, D_MAIN, Y_GENKAN, Y_CEIL_1F, plasterMat, [
      { s: 3.5, e: 4.6, sillH: 1.05, doorH: 2.35 },
    ]);
    mountRealWindow(1.1, 1.30, W_MAIN, Y_GENKAN + 1.70, 4.05, -Math.PI / 2, { frameColor: 0x593e2b, curtainColor: 0xfaebd7, panesX: 2, panesY: 2 });
    // Kitchen East Back Door visual (Blueprint 1A & 1C, locked with Garden Key!)
    addBox(this.root, 0.06, 2.06, 0.96, woodDoorMat, W_MAIN - 0.09, Y_1F + 1.03, 6.35);
    addBox(this.root, 0.08, 0.08, 0.08, new THREE.MeshStandardMaterial({ color: '#d4a64a', metalness: 0.7, roughness: 0.3 }), W_MAIN - 0.13, Y_1F + 0.98, 6.72);

    // North/Rear Outer Wall z = D_MAIN (9.4): Bathroom high window [0.7..2.0], Washroom window [3.3..4.4], Kitchen wide window [6.8..9.2]
    this.buildWallX(D_MAIN, 0.14, 0.0, W_MAIN, Y_1F, Y_CEIL_1F, plasterMat, [
      { s: 0.7, e: 2.0, sillH: 1.50, doorH: 2.22 },
      { s: 3.3, e: 4.4, sillH: 1.48, doorH: 2.22 },
      { s: 6.8, e: 9.2, sillH: 1.08, doorH: 2.25 },
    ]);
    mountRealWindow(1.3, 0.72, 1.35, Y_1F + 1.86, D_MAIN, Math.PI, { frameColor: 0xc2ccd4, curtainColor: null, panesX: 2, panesY: 1 });
    mountRealWindow(1.1, 0.74, 3.85, Y_1F + 1.85, D_MAIN, Math.PI, { frameColor: 0xc2ccd4, curtainColor: null, panesX: 2, panesY: 1 });
    mountRealWindow(2.4, 1.17, 8.0, Y_1F + 1.665, D_MAIN, Math.PI, { frameColor: 0x593e2b, curtainColor: 0xfaf0d7, panesX: 2, panesY: 2 });

    // ==================== 1F INTERIOR PARTITIONS (Blueprint 1A + Separate Private Toilet Room) ====================
    // 1. Tatami Room <-> Genkan & Central Hall at x = X_TATAMI_E (3.8), z: 0..5.8
    // Wide Sliding Fusuma doorway z in [2.35, 4.25] (1.90m!)
    this.buildWallZ(X_TATAMI_E, 0.12, 0.0, Z_TATAMI_N, Y_GENKAN, Y_CEIL_1F, plasterMat, [
      { s: 2.35, e: 4.25, doorH: 2.12 },
    ]);
    addWallTrimRuns(this.root, { axis: 'z', fixedCoord: X_TATAMI_E, wallThickness: 0.12, spanStart: Z_GENKAN, spanEnd: Z_TATAMI_N, yFloor: Y_1F, yCeil: Y_CEIL_1F, baseboardMat: trimMat, openings: [{ s: 2.35, e: 4.25 }] });
    addDoorFrameTrim(this.root, { axis: 'z', fixedCoord: X_TATAMI_E, wallThickness: 0.12, spanStart: 2.35, spanEnd: 4.25, yFloor: Y_1F, doorHeight: 2.12, trimMat });

    // 2. Central Hall & Stairs <-> Living Room & Kitchen at x = X_HALL_E (6.08), z: 0..9.4
    // Doorway Hall -> Living Room z in [3.45, 4.70] (1.25m!)
    this.buildWallZ(X_HALL_E, 0.12, 0.0, D_MAIN, Y_GENKAN, Y_CEIL_1F, plasterMat, [
      { s: 3.45, e: 4.70, doorH: 2.15 },
    ]);
    addWallTrimRuns(this.root, { axis: 'z', fixedCoord: X_HALL_E, wallThickness: 0.12, spanStart: Z_GENKAN, spanEnd: D_MAIN, yFloor: Y_1F, yCeil: Y_CEIL_1F, baseboardMat: trimMat, openings: [{ s: 3.45, e: 4.70 }] });
    addDoorFrameTrim(this.root, { axis: 'z', fixedCoord: X_HALL_E, wallThickness: 0.12, spanStart: 3.45, spanEnd: 4.70, yFloor: Y_1F, doorHeight: 2.15, trimMat });

    // 3. Living Room <-> Kitchen at z = Z_LIVING_KITCHEN (5.0), x: 6.08..10.6
    // Wide Sliding Fusuma / Archway x in [6.85, 8.65] (1.80m!)
    this.buildWallX(Z_LIVING_KITCHEN, 0.12, X_HALL_E, W_MAIN, Y_1F, Y_CEIL_1F, plasterMat, [
      { s: 6.85, e: 8.65, doorH: 2.15 },
    ]);
    addWallTrimRuns(this.root, { axis: 'x', fixedCoord: Z_LIVING_KITCHEN, wallThickness: 0.12, spanStart: X_HALL_E, spanEnd: W_MAIN, yFloor: Y_1F, yCeil: Y_CEIL_1F, baseboardMat: trimMat, openings: [{ s: 6.85, e: 8.65 }] });
    addDoorFrameTrim(this.root, { axis: 'x', fixedCoord: Z_LIVING_KITCHEN, wallThickness: 0.12, spanStart: 6.85, spanEnd: 8.65, yFloor: Y_1F, doorHeight: 2.15, trimMat });

    // 4. Tatami Room <-> Bathroom & Separate Toilet Room at z = Z_TATAMI_N (5.8), x: 0..3.85 (SOLID!)
    // North Hallway Corridor x: 3.85..4.98 stays completely OPEN so you walk freely to both Toilet & Washroom!
    this.buildWallX(Z_TATAMI_N, 0.12, 0.0, X_TOILET_E, Y_1F, Y_CEIL_1F, plasterMat);
    addWallTrimRuns(this.root, { axis: 'x', fixedCoord: Z_TATAMI_N, wallThickness: 0.12, spanStart: 0.08, spanEnd: X_TOILET_E, yFloor: Y_1F, yCeil: Y_CEIL_1F, baseboardMat: trimMat });

    // 5. Separate Private Toilet Room East Wall <-> North Hallway at x = X_TOILET_E (3.85), z: 5.8..7.35
    // Dedicated Toilet Doorway z in [6.02, 7.08] (1.06m!) — door swings INWARD into Toilet (-X)!
    this.buildWallZ(X_TOILET_E, 0.12, Z_TATAMI_N, Z_TOILET_N, Y_1F, Y_CEIL_1F, plasterMat, [
      { s: 6.02, e: 7.08, doorH: 2.10 },
    ]);
    addWallTrimRuns(this.root, { axis: 'z', fixedCoord: X_TOILET_E, wallThickness: 0.12, spanStart: Z_TATAMI_N, spanEnd: Z_TOILET_N, yFloor: Y_1F, yCeil: Y_CEIL_1F, baseboardMat: trimMat, openings: [{ s: 6.02, e: 7.08 }] });
    addDoorFrameTrim(this.root, { axis: 'z', fixedCoord: X_TOILET_E, wallThickness: 0.12, spanStart: 6.02, spanEnd: 7.08, yFloor: Y_1F, doorHeight: 2.10, trimMat });

    // 6. Separate Toilet & North Hallway <-> Washroom/Laundry at z = Z_TOILET_N (7.35), x: 2.38..4.98
    // Solid between Toilet & Washroom (2.38..3.85); Sliding Washroom Doorway x in [3.88, 4.94] (1.06m!)
    this.buildWallX(Z_TOILET_N, 0.12, X_BATH_WASH, X_WASH_E, Y_1F, Y_CEIL_1F, plasterMat, [
      { s: 3.88, e: 4.94, doorH: 2.12 },
    ]);
    addWallTrimRuns(this.root, { axis: 'x', fixedCoord: Z_TOILET_N, wallThickness: 0.12, spanStart: X_BATH_WASH, spanEnd: X_WASH_E, yFloor: Y_1F, yCeil: Y_CEIL_1F, baseboardMat: trimMat, openings: [{ s: 3.88, e: 4.94 }] });
    addDoorFrameTrim(this.root, { axis: 'x', fixedCoord: Z_TOILET_N, wallThickness: 0.12, spanStart: 3.88, spanEnd: 4.94, yFloor: Y_1F, doorHeight: 2.12, trimMat });

    // 7. Bathroom (UB) <-> Separate Toilet & Washroom at x = X_BATH_WASH (2.38), z: 5.8..9.4
    // Solid between Bathroom & Toilet (5.8..7.35); Framed Frosted-Glass Bathroom Doorway z in [7.48, 8.56] (1.08m!)
    this.buildWallZ(X_BATH_WASH, 0.12, Z_TATAMI_N, D_MAIN, Y_1F, Y_CEIL_1F, bathWallMat, [
      { s: 7.48, e: 8.56, doorH: 2.10 },
    ]);
    addDoorFrameTrim(this.root, { axis: 'z', fixedCoord: X_BATH_WASH, wallThickness: 0.12, spanStart: 7.48, spanEnd: 8.56, yFloor: Y_1F, doorHeight: 2.10, trimMat: new THREE.MeshStandardMaterial({ color: '#d8e3ea', roughness: 0.42 }) });

    // 8. North Hallway & Washroom/Laundry <-> Staircase at x = X_WASH_E (4.98), z: 5.8..9.4
    this.buildWallZ(X_WASH_E, 0.12, Z_TATAMI_N, D_MAIN, Y_1F, Y_CEIL_1F, plasterMat);
    addWallTrimRuns(this.root, { axis: 'z', fixedCoord: X_WASH_E, wallThickness: 0.12, spanStart: Z_TATAMI_N, spanEnd: D_MAIN, yFloor: Y_1F, yCeil: Y_CEIL_1F, baseboardMat: trimMat });

    // Clean segmented sky-blue ceramic tile inner lining inside NW Bathroom (UB) walls (ZERO window overlap or Z-fighting!)
    bathWallMat.polygonOffset = true;
    bathWallMat.polygonOffsetFactor = -1;
    bathWallMat.polygonOffsetUnits = -1;
    const bathH = Y_CEIL_1F - Y_1F;
    // South bathroom wall (z = 5.80, x: 0.08..2.32)
    addBox(this.root, X_BATH_WASH - 0.16, bathH, 0.02, bathWallMat, X_BATH_WASH * 0.5, Y_1F + bathH * 0.5, Z_TATAMI_N + 0.078);
    // West bathroom wall segmented cleanly around west window [z: 6.6..7.8, sill 1.45..2.28]
    addBox(this.root, 0.02, bathH, 0.72, bathWallMat, 0.088, Y_1F + bathH * 0.5, 6.24);
    addBox(this.root, 0.02, bathH, 1.50, bathWallMat, 0.088, Y_1F + bathH * 0.5, 8.55);
    addBox(this.root, 0.02, 1.20, 1.20, bathWallMat, 0.088, Y_1F + 0.60, 7.20);
    addBox(this.root, 0.02, 0.72, 1.20, bathWallMat, 0.088, Y_CEIL_1F - 0.36, 7.20);
    // North bathroom wall segmented cleanly around north window [x: 0.7..2.0, sill 1.50..2.22]
    addBox(this.root, 0.60, bathH, 0.02, bathWallMat, 0.40, Y_1F + bathH * 0.5, D_MAIN - 0.088);
    addBox(this.root, 0.30, bathH, 0.02, bathWallMat, 2.15, Y_1F + bathH * 0.5, D_MAIN - 0.088);
    addBox(this.root, 1.30, 1.50, 0.02, bathWallMat, 1.35, Y_1F + 0.75, D_MAIN - 0.088);
    addBox(this.root, 1.30, 0.53, 0.02, bathWallMat, 1.35, Y_CEIL_1F - 0.265, D_MAIN - 0.088);

    // Outer wall architectural baseboards & ceiling crown molding for 1F
    addWallTrimRuns(this.root, { axis: 'x', fixedCoord: 0.0, wallThickness: 0.14, spanStart: 0.08, spanEnd: W_MAIN - 0.08, yFloor: Y_1F, yCeil: Y_CEIL_1F, baseboardMat: trimMat, openings: [{ s: 3.8, e: 6.08 }] });
    addWallTrimRuns(this.root, { axis: 'z', fixedCoord: W_MAIN, wallThickness: 0.14, spanStart: 0.08, spanEnd: D_MAIN - 0.08, yFloor: Y_1F, yCeil: Y_CEIL_1F, baseboardMat: trimMat, openings: [{ s: 5.85, e: 6.85 }] });
    addWallTrimRuns(this.root, { axis: 'x', fixedCoord: D_MAIN, wallThickness: 0.14, spanStart: X_BATH_WASH, spanEnd: W_MAIN - 0.08, yFloor: Y_1F, yCeil: Y_CEIL_1F, baseboardMat: trimMat });

    // ==================== 2F OUTER SHELL (Blueprint 1B) WITH REAL TRANSPARENT WINDOWS ====================
    // Shizuka's Bedroom South Wall at z = Z_2F_BALCONY_N (1.35), x: 0..8.1
    // Front Window [2.0..3.9] + 2-Leaf Sliding Glass Balcony Doorway [5.0..7.0]
    this.buildWallX(Z_2F_BALCONY_N, 0.14, 0.0, X_2F_SHIZUKA_E, Y_2F, Y_CEIL_2F, plasterMat, [
      { s: 2.0, e: 3.9, sillH: 0.85, doorH: 2.16 },
      { s: 5.0, e: 7.0, doorH: 2.18 },
    ]);
    mountRealWindow(1.9, 1.31, 2.95, Y_2F + 1.505, Z_2F_BALCONY_N, 0, { frameColor: 0x593e2b, curtainColor: 0xf7b8cf, panesX: 2, panesY: 2 });

    // Shizuka's Bedroom East Wall at x = X_2F_SHIZUKA_E (8.1), z: 1.35..4.60
    this.buildWallZ(X_2F_SHIZUKA_E, 0.14, Z_2F_BALCONY_N, Z_2F_SHIZUKA_N, Y_2F, Y_CEIL_2F, plasterMat);

    // Parents' Bedroom South Wall at z = Z_2F_SHIZUKA_N (4.60), x: 8.1..10.6 (window overlooking roof/front)
    this.buildWallX(Z_2F_SHIZUKA_N, 0.14, X_2F_SHIZUKA_E, W_MAIN, Y_2F, Y_CEIL_2F, plasterMat, [
      { s: 8.65, e: 10.05, sillH: 0.88, doorH: 2.14 },
    ]);
    mountRealWindow(1.4, 1.26, 9.35, Y_2F + 1.51, Z_2F_SHIZUKA_N, 0, { frameColor: 0x593e2b, curtainColor: 0xe8efe2, panesX: 2, panesY: 2 });

    // West Outer Wall on 2F (x = 0, z: 1.35..9.4): Study West Window [6.5..8.2]
    this.buildWallZ(0.0, 0.14, Z_2F_BALCONY_N, D_MAIN, Y_2F, Y_CEIL_2F, plasterMat, [
      { s: 6.5, e: 8.2, sillH: 0.86, doorH: 2.14 },
    ]);
    mountRealWindow(1.7, 1.28, 0.0, Y_2F + 1.50, 7.35, Math.PI / 2, { frameColor: 0x593e2b, curtainColor: 0xe6dfc8, panesX: 2, panesY: 2 });

    // East Outer Wall on 2F (x = 10.6, z: 4.60..9.4): Parents' Bedroom East Window [6.6..8.2]
    this.buildWallZ(W_MAIN, 0.14, Z_2F_SHIZUKA_N, D_MAIN, Y_2F, Y_CEIL_2F, plasterMat, [
      { s: 6.6, e: 8.2, sillH: 0.88, doorH: 2.14 },
    ]);
    mountRealWindow(1.6, 1.26, W_MAIN, Y_2F + 1.51, 7.4, -Math.PI / 2, { frameColor: 0x593e2b, curtainColor: 0xe8efe2, panesX: 2, panesY: 2 });

    // North Outer Wall on 2F (z = 9.4, x: 0..10.6): Study North Window [0.6..1.7], Landing Window [4.3..5.6], Parents' North Window [7.4..9.4]
    this.buildWallX(D_MAIN, 0.14, 0.0, W_MAIN, Y_2F, Y_CEIL_2F, plasterMat, [
      { s: 0.6, e: 1.7, sillH: 0.92, doorH: 2.14 },
      { s: 4.3, e: 5.6, sillH: 0.92, doorH: 2.14 },
      { s: 7.4, e: 9.4, sillH: 0.88, doorH: 2.14 },
    ]);
    mountRealWindow(1.1, 1.22, 1.15, Y_2F + 1.53, D_MAIN, Math.PI, { frameColor: 0x593e2b, curtainColor: 0xe6dfc8, panesX: 2, panesY: 2 });
    mountRealWindow(1.3, 1.22, 4.95, Y_2F + 1.53, D_MAIN, Math.PI, { frameColor: 0x593e2b, curtainColor: null, panesX: 2, panesY: 2 });
    mountRealWindow(2.0, 1.26, 8.4, Y_2F + 1.51, D_MAIN, Math.PI, { frameColor: 0x593e2b, curtainColor: 0xe8efe2, panesX: 2, panesY: 2 });

    // ==================== 2F INTERIOR PARTITIONS (Blueprint 1B) ====================
    // 1. Shizuka's Bedroom North Wall at z = Z_2F_SHIZUKA_N (4.60), x: 0..8.1
    // Doorway 2F West Hall -> Shizuka's Bedroom x in [3.86, 4.96] (1.10m!)
    this.buildWallX(Z_2F_SHIZUKA_N, 0.12, 0.0, X_2F_SHIZUKA_E, Y_2F, Y_CEIL_2F, plasterMat, [
      { s: 3.86, e: 4.96, doorH: 2.15 },
    ]);
    addWallTrimRuns(this.root, { axis: 'x', fixedCoord: Z_2F_SHIZUKA_N, wallThickness: 0.12, spanStart: 0.08, spanEnd: X_2F_SHIZUKA_E, yFloor: Y_2F, yCeil: Y_CEIL_2F, baseboardMat: trimMat, openings: [{ s: 3.86, e: 4.96 }] });
    addDoorFrameTrim(this.root, { axis: 'x', fixedCoord: Z_2F_SHIZUKA_N, wallThickness: 0.12, spanStart: 3.86, spanEnd: 4.96, yFloor: Y_2F, doorHeight: 2.15, trimMat });

    // 2. Father's Study <-> 2F West Hall at x = X_2F_STUDY_E (3.8), z: 4.60..9.4
    // Locked Study Doorway z in [6.45, 7.65] (1.20m!)
    this.buildWallZ(X_2F_STUDY_E, 0.12, Z_2F_SHIZUKA_N, D_MAIN, Y_2F, Y_CEIL_2F, plasterMat, [
      { s: 6.45, e: 7.65, doorH: 2.15 },
    ]);
    addWallTrimRuns(this.root, { axis: 'z', fixedCoord: X_2F_STUDY_E, wallThickness: 0.12, spanStart: Z_2F_SHIZUKA_N, spanEnd: D_MAIN, yFloor: Y_2F, yCeil: Y_CEIL_2F, baseboardMat: trimMat, openings: [{ s: 6.45, e: 7.65 }] });
    addDoorFrameTrim(this.root, { axis: 'z', fixedCoord: X_2F_STUDY_E, wallThickness: 0.12, spanStart: 6.45, spanEnd: 7.65, yFloor: Y_2F, doorHeight: 2.15, trimMat });

    // 3. 2F Landing/Stairs <-> Parents' Bedroom at x = X_2F_PARENTS_W (6.08), z: 4.60..9.4
    // Parents' Bedroom Doorway z in [8.05, 9.25] (1.20m!)
    this.buildWallZ(X_2F_PARENTS_W, 0.12, Z_2F_SHIZUKA_N, D_MAIN, Y_2F, Y_CEIL_2F, plasterMat, [
      { s: 8.05, e: 9.25, doorH: 2.15 },
    ]);
    addWallTrimRuns(this.root, { axis: 'z', fixedCoord: X_2F_PARENTS_W, wallThickness: 0.12, spanStart: Z_2F_SHIZUKA_N, spanEnd: D_MAIN, yFloor: Y_2F, yCeil: Y_CEIL_2F, baseboardMat: trimMat, openings: [{ s: 8.05, e: 9.25 }] });
    addDoorFrameTrim(this.root, { axis: 'z', fixedCoord: X_2F_PARENTS_W, wallThickness: 0.12, spanStart: 8.05, spanEnd: 9.25, yFloor: Y_2F, doorHeight: 2.15, trimMat });

    // 2F Stairwell safety railing along west edge of stairwell opening (x = 4.98, z: 4.65..7.95)
    addBox(this.root, 0.08, 0.96, 3.32, trimMat, 4.98, Y_2F + 0.48, 6.31);
    this.addStaticCollider(4.93, 5.04, Y_2F, Y_2F + 1.2, 4.62, 7.95, false);

    // ==================== INTERACTIVE ANIMATED DOORS (FULL-WIDTH FUSUMA & INWARD-SWINGING DOORS!) ====================
    // Full-width 2-panel overlapping Japanese Fusuma covering 100% of openings (ZERO half-door gap when closed!)
    this.registerDoubleFusumaDoor(
      'h2_door_hall_tatami',
      'Tatami Room Fusuma',
      X_TATAMI_E,
      Y_1F,
      2.35,
      4.25,
      2.10,
      fusumaMat,
      trimMat,
      'z'
    );
    // Living Room is +X (East of X_HALL_E) -> +angle swings INWARD into Living Room!
    this.registerHingedDoor('h2_door_hall_music', 'Living Room Door', X_HALL_E, Y_1F, 3.46, 1.22, 2.13, woodDoorMat, 'z', Math.PI * 0.54, false);
    this.registerDoubleFusumaDoor(
      'h2_door_living_kitchen',
      'Kitchen Fusuma',
      Z_LIVING_KITCHEN,
      Y_1F,
      6.85,
      8.65,
      2.13,
      fusumaMat,
      trimMat,
      'x'
    );
    // Separate Private Toilet Room is -X (West of X_TOILET_E) -> -angle swings INWARD into Toilet!
    this.registerHingedDoor('h2_door_toilet', 'Toilet Door', X_TOILET_E, Y_1F, 6.03, 1.04, 2.08, woodDoorMat, 'z', -Math.PI * 0.52, false);
    // Washroom Sliding Door at z = Z_TOILET_N (7.35), covers full [3.88, 4.94] (1.06m) and slides West cleanly out of North Hallway!
    const washDoor = this.registerSlidingDoorAndReturn('h2_door_washroom', 'Washroom Door', 4.41, Y_1F, Z_TOILET_N, 1.06, 2.10, woodDoorMat, 'x', -0.98);
    addBox(washDoor, 1.06, 0.05, 0.055, trimMat, 0, 2.075, 0);
    addBox(washDoor, 1.06, 0.06, 0.055, trimMat, 0, 0.03, 0);
    addBox(washDoor, 0.05, 2.10, 0.055, trimMat, -0.505, 1.05, 0);
    addBox(washDoor, 0.05, 2.10, 0.055, trimMat, 0.505, 1.05, 0);
    addBox(washDoor, 0.06, 0.10, 0.062, trimMat, 0.38, 1.00, 0);
    // Framed Frosted-Glass Bathroom Door: Bathroom is -X (West of X_BATH_WASH) -> -angle swings INWARD into Bathroom!
    this.registerHingedDoor('h2_door_bathroom', 'Bathroom Door', X_BATH_WASH, Y_1F, 7.49, 1.06, 2.08, frostedGlassMat, 'z', -Math.PI * 0.54, false, undefined, true);

    // 2F Doors — full-width seals with zero frame gaps!
    const girlFusumaMat = new THREE.MeshStandardMaterial({ color: '#f8eef2', roughness: 0.84 });
    const girlFusumaDoor = this.registerSlidingDoorAndReturn(
      'h2_door_2f_girl',
      "Shizuka's Bedroom Door",
      4.41,
      Y_2F,
      Z_2F_SHIZUKA_N,
      1.10,
      2.13,
      girlFusumaMat,
      'x',
      -1.02
    );
    addBox(girlFusumaDoor, 1.04, 0.58, 0.052, new THREE.MeshStandardMaterial({ color: '#f4c6d6', roughness: 0.84 }), 0, 0.42, 0);
    addBox(girlFusumaDoor, 1.10, 0.045, 0.056, trimMat, 0, 2.108, 0);
    addBox(girlFusumaDoor, 1.10, 0.05, 0.056, trimMat, 0, 0.025, 0);
    addBox(girlFusumaDoor, 0.045, 2.13, 0.056, trimMat, -0.528, 1.065, 0);
    addBox(girlFusumaDoor, 0.045, 2.13, 0.056, trimMat, 0.528, 1.065, 0);
    addBox(girlFusumaDoor, 0.07, 0.09, 0.062, trimMat, 0.39, 0.98, 0);

    // Parents' Bedroom is +X (East of X_2F_PARENTS_W) -> +angle swings INWARD into Parents' Bedroom!
    this.registerHingedDoor('h2_door_2f_parents', "Parents' Bedroom Door", X_2F_PARENTS_W, Y_2F, 8.06, 1.18, 2.13, woodDoorMat, 'z', Math.PI * 0.54, false);

    // LOCKED FATHER'S STUDY DOOR (Study is -X West of X_2F_STUDY_E -> -angle swings INWARD into Study!)
    this.registerHingedDoor('h2_door_2f_study', "Father's Study Door", X_2F_STUDY_E, Y_2F, 6.46, 1.18, 2.13, woodDoorMat, 'z', -Math.PI * 0.54, true, 'study_key');

    // 2-Leaf Sliding Glass Balcony Door in Shizuka's Bedroom (x: 5.0..7.0, z = Z_2F_BALCONY_N = 1.35)
    const aluFrameMat = new THREE.MeshStandardMaterial({ color: '#5c4636', roughness: 0.46, metalness: 0.32 });
    addBox(this.root, 2.04, 0.06, 0.1, aluFrameMat, 6.0, Y_2F + 2.16, Z_2F_BALCONY_N + 0.02);
    addBox(this.root, 2.04, 0.04, 0.1, aluFrameMat, 6.0, Y_2F + 0.02, Z_2F_BALCONY_N + 0.02);
    addBox(this.root, 0.06, 2.18, 0.1, aluFrameMat, 5.0, Y_2F + 1.09, Z_2F_BALCONY_N + 0.02);
    addBox(this.root, 0.06, 2.18, 0.1, aluFrameMat, 7.0, Y_2F + 1.09, Z_2F_BALCONY_N + 0.02);
    // Fixed right leaf (x: 6.0..6.98)
    addBox(this.root, 0.98, 2.08, 0.035, glassMat, 6.49, Y_2F + 1.08, Z_2F_BALCONY_N - 0.01);
    addBox(this.root, 0.98, 0.05, 0.05, aluFrameMat, 6.49, Y_2F + 2.1, Z_2F_BALCONY_N - 0.01);
    addBox(this.root, 0.98, 0.05, 0.05, aluFrameMat, 6.49, Y_2F + 0.06, Z_2F_BALCONY_N - 0.01);
    addBox(this.root, 0.05, 2.08, 0.05, aluFrameMat, 6.02, Y_2F + 1.08, Z_2F_BALCONY_N - 0.01);
    addBox(this.root, 0.05, 2.08, 0.05, aluFrameMat, 6.96, Y_2F + 1.08, Z_2F_BALCONY_N - 0.01);

    // Sliding left leaf (slides right +0.94m so doorway x: 5.0..6.0 opens wide!)
    const slidingGlassLeaf = this.registerSlidingDoorAndReturn(
      'h2_door_2f_balcony',
      'Balcony Glass Door',
      5.51,
      Y_2F,
      Z_2F_BALCONY_N + 0.05,
      0.98,
      2.08,
      glassMat,
      'x',
      0.94
    );
    addBox(slidingGlassLeaf, 0.98, 0.05, 0.055, aluFrameMat, 0, 2.06, 0);
    addBox(slidingGlassLeaf, 0.98, 0.05, 0.055, aluFrameMat, 0, 0.04, 0);
    addBox(slidingGlassLeaf, 0.05, 2.08, 0.055, aluFrameMat, -0.47, 1.04, 0);
    addBox(slidingGlassLeaf, 0.05, 2.08, 0.055, aluFrameMat, 0.47, 1.04, 0);
  }

  private registerHingedDoor(
    id: string,
    label: string,
    hingeX: number,
    floorY: number,
    hingeZ: number,
    width: number,
    height: number,
    mat: THREE.Material,
    spanAxis: 'x' | 'z',
    openAngle: number,
    locked = false,
    unlockKeyId?: string,
    framedGlass = false
  ): void {
    const pivot = new THREE.Group();
    pivot.position.set(hingeX, floorY, hingeZ);
    const frameMat = framedGlass
      ? new THREE.MeshStandardMaterial({ color: '#e6eef4', roughness: 0.38, metalness: 0.18 })
      : new THREE.MeshStandardMaterial({ color: '#7d593c', roughness: 0.72 });

    if (framedGlass) {
      // Engineered aluminum-framed frosted-glass bathroom door (perimeter rails + glass pane + mid bar)
      const railW = 0.07;
      if (spanAxis === 'x') {
        addBox(pivot, width - railW * 2, height - railW * 2, 0.024, mat, width * 0.5, height * 0.5, 0);
        addBox(pivot, railW, height, 0.056, frameMat, railW * 0.5, height * 0.5, 0);
        addBox(pivot, railW, height, 0.056, frameMat, width - railW * 0.5, height * 0.5, 0);
        addBox(pivot, width, railW, 0.056, frameMat, width * 0.5, height - railW * 0.5, 0);
        addBox(pivot, width, railW * 1.4, 0.056, frameMat, width * 0.5, railW * 0.7, 0);
        addBox(pivot, width, 0.045, 0.056, frameMat, width * 0.5, height * 0.45, 0);
      } else {
        addBox(pivot, 0.024, height - railW * 2, width - railW * 2, mat, 0, height * 0.5, width * 0.5);
        addBox(pivot, 0.056, height, railW, frameMat, 0, height * 0.5, railW * 0.5);
        addBox(pivot, 0.056, height, railW, frameMat, 0, height * 0.5, width - railW * 0.5);
        addBox(pivot, 0.056, railW, width, frameMat, 0, height - railW * 0.5, width * 0.5);
        addBox(pivot, 0.056, railW * 1.4, width, frameMat, 0, railW * 0.7, width * 0.5);
        addBox(pivot, 0.056, 0.045, width, frameMat, 0, height * 0.45, width * 0.5);
      }
    } else {
      if (spanAxis === 'x') {
        addBox(pivot, width, height, 0.05, mat, width * 0.5, height * 0.5, 0);
        // Subtle recessed wooden panel relief on both faces
        addBox(pivot, width * 0.68, height * 0.36, 0.058, frameMat, width * 0.5, height * 0.72, 0);
        addBox(pivot, width * 0.68, height * 0.34, 0.058, frameMat, width * 0.5, height * 0.26, 0);
      } else {
        addBox(pivot, 0.05, height, width, mat, 0, height * 0.5, width * 0.5);
        addBox(pivot, 0.058, height * 0.36, width * 0.68, frameMat, 0, height * 0.72, width * 0.5);
        addBox(pivot, 0.058, height * 0.34, width * 0.68, frameMat, 0, height * 0.26, width * 0.5);
      }
    }

    const knobMat = framedGlass
      ? new THREE.MeshStandardMaterial({ color: '#d8e0e8', roughness: 0.22, metalness: 0.85 })
      : new THREE.MeshStandardMaterial({ color: '#d4a64a', roughness: 0.3, metalness: 0.72 });
    if (spanAxis === 'x') {
      addBox(pivot, 0.04, 0.06, 0.11, knobMat, width - 0.13, 0.98, 0);
    } else {
      addBox(pivot, 0.11, 0.06, 0.04, knobMat, 0, 0.98, width - 0.13);
    }
    this.root.add(pivot);

    const cx = spanAxis === 'x' ? hingeX + width * 0.5 : hingeX;
    const cz = spanAxis === 'z' ? hingeZ + width * 0.5 : hingeZ;
    // ALWAYS register a solid dynamic collider when closed so player NEVER walks through closed doors!
    const box: ColliderBox =
      spanAxis === 'x'
        ? { minX: hingeX, maxX: hingeX + width, minY: floorY, maxY: floorY + height, minZ: hingeZ - 0.08, maxZ: hingeZ + 0.08 }
        : { minX: hingeX - 0.08, maxX: hingeX + 0.08, minY: floorY, maxY: floorY + height, minZ: hingeZ, maxZ: hingeZ + width };
    const colliderIdx = this.dynamicDoorColliders.length;
    this.dynamicDoorColliders.push({ box, enabled: true });

    const door: AnimatedDoor = {
      id,
      label,
      kind: 'swing',
      object: pivot,
      closedValue: 0,
      openValue: openAngle,
      current: 0,
      target: 0,
      center: new THREE.Vector3(cx, floorY + 1.0, cz),
      colliderIdx,
      locked,
      lockedKeyId: unlockKeyId,
      shakeBasePos: pivot.position.clone(),
    };
    this.doors.push(door);

    this.propManager.registerProp({
      id,
      room: floorY >= Y_2F - 0.1 ? '2F' : '1F',
      label,
      kind: 'HINGE_OPEN',
      object: pivot,
      anchorOffset: spanAxis === 'x' ? new THREE.Vector3(width * 0.5, 1.0, 0) : new THREE.Vector3(0, 1.0, width * 0.5),
      radius: 2.1,
      promptOff: locked ? `Unlock ${label}` : `Open ${label}`,
      promptOn: `Close ${label}`,
      axis: 'y',
      closedVal: 0,
      openVal: openAngle,
      sfxOn: 'door_hinge',
      sfxOff: 'door_hinge',
      noiseRadius: GAME_CONFIG.noiseRadii.hingeDoor,
      locked,
      unlockKeyId,
      lockedMessage: locked && unlockKeyId ? `Locked — requires the ${NAMES.keys[unlockKeyId] ?? 'key'}.` : undefined,
      onActivate: (entry) => {
        door.locked = false;
        door.target = entry.isOpen ? 1 : 0;
        if (door.colliderIdx !== undefined) {
          this.dynamicDoorColliders[door.colliderIdx].enabled = !entry.isOpen;
          this.collidersDirty = true;
        }
      },
    });
  }

  private registerSlidingDoor(
    id: string,
    label: string,
    cx: number,
    floorY: number,
    cz: number,
    width: number,
    height: number,
    mat: THREE.Material,
    slideAxis: 'x' | 'z',
    slideDelta: number
  ): void {
    this.registerSlidingDoorAndReturn(id, label, cx, floorY, cz, width, height, mat, slideAxis, slideDelta);
  }

  private registerSlidingDoorAndReturn(
    id: string,
    label: string,
    cx: number,
    floorY: number,
    cz: number,
    width: number,
    height: number,
    mat: THREE.Material,
    slideAxis: 'x' | 'z',
    slideDelta: number
  ): THREE.Group {
    const grp = new THREE.Group();
    grp.position.set(cx, floorY, cz);
    if (slideAxis === 'x') {
      addBox(grp, width, height, 0.045, mat, 0, height * 0.5, 0);
    } else {
      addBox(grp, 0.045, height, width, mat, 0, height * 0.5, 0);
    }
    this.root.add(grp);

    // Solid dynamic collider while closed so sliding doors cannot be walked through when shut!
    const box: ColliderBox =
      slideAxis === 'x'
        ? { minX: cx - width * 0.5, maxX: cx + width * 0.5, minY: floorY, maxY: floorY + height, minZ: cz - 0.07, maxZ: cz + 0.07 }
        : { minX: cx - 0.07, maxX: cx + 0.07, minY: floorY, maxY: floorY + height, minZ: cz - width * 0.5, maxZ: cz + width * 0.5 };
    const colliderIdx = this.dynamicDoorColliders.length;
    this.dynamicDoorColliders.push({ box, enabled: true });

    const baseVal = slideAxis === 'x' ? cx : cz;
    const door: AnimatedDoor = {
      id,
      label,
      kind: slideAxis === 'x' ? 'slideX' : 'slideZ',
      object: grp,
      closedValue: baseVal,
      openValue: baseVal + slideDelta,
      current: 0,
      target: 0,
      center: new THREE.Vector3(cx, floorY + 1.0, cz),
      colliderIdx,
    };
    this.doors.push(door);

    this.propManager.registerProp({
      id,
      room: floorY >= Y_2F - 0.1 ? '2F' : '1F',
      label,
      kind: 'SLIDE_OPEN',
      object: grp,
      anchorOffset: new THREE.Vector3(0, 1.0, 0),
      radius: 2.2,
      promptOff: `Slide Open ${label}`,
      promptOn: `Close ${label}`,
      axis: slideAxis,
      closedVal: baseVal,
      openVal: baseVal + slideDelta,
      sfxOn: 'door_slide',
      sfxOff: 'door_slide',
      noiseRadius: GAME_CONFIG.noiseRadii.slidingDoor,
      onActivate: (entry) => {
        door.target = entry.isOpen ? 1 : 0;
        if (door.colliderIdx !== undefined) {
          this.dynamicDoorColliders[door.colliderIdx].enabled = !entry.isOpen;
          this.collidersDirty = true;
        }
      },
    });
    return grp;
  }

  /**
   * Authentic full-width 2-panel overlapping Japanese Fusuma sliding door.
   * Covers 100% of [spanStart, spanEnd] with zero side/top gap when shut:
   * - Rear-track panel covers the first half [spanStart .. mid + 0.03]
   * - Front-track animated sliding panel covers the second half [mid - 0.03 .. spanEnd]
   * When opened, the front panel glides cleanly in front of the rear panel, opening a full >= 0.92m passage!
   */
  private registerDoubleFusumaDoor(
    id: string,
    label: string,
    fixedCoord: number,
    floorY: number,
    spanStart: number,
    spanEnd: number,
    height: number,
    panelMat: THREE.Material,
    frameMat: THREE.Material,
    slideAxis: 'x' | 'z'
  ): void {
    const totalSpan = spanEnd - spanStart;
    const mid = (spanStart + spanEnd) * 0.5;
    const leafW = totalSpan * 0.5 + 0.035; // 7cm central overlap so zero light leak or gap when closed!
    const leafH = height;
    const trackOffset = 0.026;
    const hikiteMat = new THREE.MeshStandardMaterial({ color: '#3b2b20', roughness: 0.36, metalness: 0.42 });
    const kickBandMat = new THREE.MeshStandardMaterial({ color: '#e6dcc6', roughness: 0.84 });

    const buildFusumaLeaf = (w: number, h: number, handleSign: number): THREE.Group => {
      const leaf = new THREE.Group();
      const railW = 0.042;
      const thick = 0.036;
      const frameThick = 0.042;
      if (slideAxis === 'x') {
        addBox(leaf, w - railW, h - railW, thick, panelMat, 0, h * 0.5, 0);
        // Subtle traditional washi lower border band
        addBox(leaf, w - railW * 1.4, 0.34, thick + 0.004, kickBandMat, 0, 0.24, 0);
        // Cedar perimeter stiles & rails
        addBox(leaf, w, railW, frameThick, frameMat, 0, h - railW * 0.5, 0);
        addBox(leaf, w, railW * 1.2, frameThick, frameMat, 0, railW * 0.6, 0);
        addBox(leaf, railW, h, frameThick, frameMat, -w * 0.5 + railW * 0.5, h * 0.5, 0);
        addBox(leaf, railW, h, frameThick, frameMat, w * 0.5 - railW * 0.5, h * 0.5, 0);
        // Recessed round hikite pull on both faces
        for (const side of [-1, 1]) {
          const pull = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.008, 12), hikiteMat);
          pull.rotation.x = Math.PI / 2;
          pull.position.set(handleSign * (w * 0.5 - 0.12), 0.96, side * (thick * 0.5 + 0.003));
          leaf.add(pull);
        }
      } else {
        addBox(leaf, thick, h - railW, w - railW, panelMat, 0, h * 0.5, 0);
        addBox(leaf, thick + 0.004, 0.34, w - railW * 1.4, kickBandMat, 0, 0.24, 0);
        addBox(leaf, frameThick, railW, w, frameMat, 0, h - railW * 0.5, 0);
        addBox(leaf, frameThick, railW * 1.2, w, frameMat, 0, railW * 0.6, 0);
        addBox(leaf, frameThick, h, railW, frameMat, 0, h * 0.5, -w * 0.5 + railW * 0.5);
        addBox(leaf, frameThick, h, railW, frameMat, 0, h * 0.5, w * 0.5 - railW * 0.5);
        for (const side of [-1, 1]) {
          const pull = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.008, 12), hikiteMat);
          pull.rotation.z = Math.PI / 2;
          pull.position.set(side * (thick * 0.5 + 0.003), 0.96, handleSign * (w * 0.5 - 0.12));
          leaf.add(pull);
        }
      }
      return leaf;
    };

    // Full-span wooden top header runner (kamoi) and floor sill runner (shikii)
    if (slideAxis === 'x') {
      addBox(this.root, totalSpan + 0.04, 0.045, 0.11, frameMat, mid, floorY + leafH + 0.015, fixedCoord);
      addBox(this.root, totalSpan + 0.04, 0.016, 0.105, frameMat, mid, floorY + 0.008, fixedCoord);
    } else {
      addBox(this.root, 0.11, 0.045, totalSpan + 0.04, frameMat, fixedCoord, floorY + leafH + 0.015, mid);
      addBox(this.root, 0.105, 0.016, totalSpan + 0.04, frameMat, fixedCoord, floorY + 0.008, mid);
    }

    // Rear-track fixed leaf covering [spanStart .. spanStart + leafW]
    const fixedCenter = spanStart + leafW * 0.5;
    const fixedLeaf = buildFusumaLeaf(leafW, leafH, -1);
    if (slideAxis === 'x') {
      fixedLeaf.position.set(fixedCenter, floorY, fixedCoord - trackOffset);
    } else {
      fixedLeaf.position.set(fixedCoord - trackOffset, floorY, fixedCenter);
    }
    this.root.add(fixedLeaf);

    // Front-track animated sliding leaf covering [spanEnd - leafW .. spanEnd], slides cleanly onto rear leaf when opened!
    const slideClosedCenter = spanEnd - leafW * 0.5;
    const slideDelta = -(totalSpan - leafW - 0.02);
    const slidingLeaf = buildFusumaLeaf(leafW, leafH, 1);
    if (slideAxis === 'x') {
      slidingLeaf.position.set(slideClosedCenter, floorY, fixedCoord + trackOffset);
    } else {
      slidingLeaf.position.set(fixedCoord + trackOffset, floorY, slideClosedCenter);
    }
    this.root.add(slidingLeaf);

    // Dynamic collider: seals 100% of [spanStart..spanEnd] when closed; when open shrinks to only the rear parked leaf!
    const fullClosedBox: ColliderBox =
      slideAxis === 'x'
        ? { minX: spanStart, maxX: spanEnd, minY: floorY, maxY: floorY + leafH, minZ: fixedCoord - 0.075, maxZ: fixedCoord + 0.075 }
        : { minX: fixedCoord - 0.075, maxX: fixedCoord + 0.075, minY: floorY, maxY: floorY + leafH, minZ: spanStart, maxZ: spanEnd };
    const parkedOpenBox: ColliderBox =
      slideAxis === 'x'
        ? { minX: spanStart, maxX: spanStart + leafW - 0.10, minY: floorY, maxY: floorY + leafH, minZ: fixedCoord - 0.065, maxZ: fixedCoord + 0.065 }
        : { minX: fixedCoord - 0.065, maxX: fixedCoord + 0.065, minY: floorY, maxY: floorY + leafH, minZ: spanStart, maxZ: spanStart + leafW - 0.10 };

    const closedColliderIdx = this.dynamicDoorColliders.length;
    this.dynamicDoorColliders.push({ box: fullClosedBox, enabled: true });
    const parkedColliderIdx = this.dynamicDoorColliders.length;
    this.dynamicDoorColliders.push({ box: parkedOpenBox, enabled: false });

    const door: AnimatedDoor = {
      id,
      label,
      kind: slideAxis === 'x' ? 'slideX' : 'slideZ',
      object: slidingLeaf,
      closedValue: slideClosedCenter,
      openValue: slideClosedCenter + slideDelta,
      current: 0,
      target: 0,
      center: new THREE.Vector3(
        slideAxis === 'x' ? mid : fixedCoord,
        floorY + 1.0,
        slideAxis === 'z' ? mid : fixedCoord
      ),
      colliderIdx: closedColliderIdx,
    };
    this.doors.push(door);

    this.propManager.registerProp({
      id,
      room: floorY >= Y_2F - 0.1 ? '2F' : '1F',
      label,
      kind: 'SLIDE_OPEN',
      object: slidingLeaf,
      anchorOffset: new THREE.Vector3(0, 1.0, 0),
      radius: 2.35,
      promptOff: `Slide Open ${label}`,
      promptOn: `Close ${label}`,
      axis: slideAxis,
      closedVal: slideClosedCenter,
      openVal: slideClosedCenter + slideDelta,
      sfxOn: 'door_slide',
      sfxOff: 'door_slide',
      noiseRadius: GAME_CONFIG.noiseRadii.slidingDoor,
      onActivate: (entry) => {
        door.target = entry.isOpen ? 1 : 0;
        this.dynamicDoorColliders[closedColliderIdx].enabled = !entry.isOpen;
        this.dynamicDoorColliders[parkedColliderIdx].enabled = entry.isOpen;
        this.collidersDirty = true;
      },
    });
  }

  private buildStairsAndUnderStairsCloset(): void {
    const treadMat = new THREE.MeshStandardMaterial({ color: '#9a7149', roughness: 0.78 });
    const riserMat = new THREE.MeshStandardMaterial({ color: '#785436', roughness: 0.84 });
    const doorMat = new THREE.MeshStandardMaterial({ color: '#845e3e', roughness: 0.8 });

    const steps = 14;
    const rise = (Y_2F - Y_1F) / steps;
    const run = (STAIR_END_Z - STAIR_START_Z) / steps;
    const stairW = STAIR_MAX_X - STAIR_MIN_X;
    const stairCx = (STAIR_MIN_X + STAIR_MAX_X) * 0.5;

    for (let i = 0; i < steps; i++) {
      const sy = Y_1F + (i + 1) * rise;
      const sz = STAIR_START_Z + (i + 0.5) * run;
      addBox(this.root, stairW, 0.045, run + 0.03, treadMat, stairCx, sy - 0.02, sz);
      addBox(this.root, stairW, rise, 0.03, riserMat, stairCx, sy - rise * 0.5, sz - run * 0.48);
    }

    // Wooden handrail along west edge of stairs (Blueprint 1D Hallway!)
    const railLen = Math.hypot(STAIR_END_Z - STAIR_START_Z, Y_2F - Y_1F);
    const railPitch = Math.atan2(Y_2F - Y_1F, STAIR_END_Z - STAIR_START_Z);
    const handrail = addBox(
      this.root,
      0.06,
      0.06,
      railLen,
      riserMat,
      STAIR_MIN_X + 0.03,
      (Y_1F + Y_2F) * 0.5 + 0.82,
      (STAIR_START_Z + STAIR_END_Z) * 0.5
    );
    handrail.rotation.x = -railPitch;

    // Stepped wooden side enclosure strictly tucked UNDER the diagonal stair underside (ZERO protrusion into stair treads!)
    addBox(this.root, 0.06, 0.95, 0.65, riserMat, STAIR_MIN_X + 0.03, Y_1F + 0.475, 6.52);
    addBox(this.root, 0.06, 1.48, 1.12, riserMat, STAIR_MIN_X + 0.03, Y_1F + 0.74, 7.39);
    // Under-stairs collider stays strictly beneath upper stair treads (treads at z=7.05..7.95 are y=2.50..3.35, collider maxY=1.70!)
    this.addStaticCollider(STAIR_MIN_X, STAIR_MAX_X, Y_1F, Y_1F + 1.45, 7.05, STAIR_END_Z, true);

    // Under-Stairs Storage Door opening EAST into Kitchen (Blueprint 1A "Storage"!)
    const closetDoorPivot = new THREE.Group();
    closetDoorPivot.position.set(X_HALL_E + 0.07, Y_1F, 6.45);
    addBox(closetDoorPivot, 0.045, 1.52, 0.88, doorMat, 0, 0.76, 0.44);
    this.root.add(closetDoorPivot);
    this.propManager.registerProp({
      id: 'h2_under_stairs_door',
      room: 'Kitchen',
      label: 'Under-Stairs Storage',
      kind: 'HINGE_OPEN',
      object: closetDoorPivot,
      anchorOffset: new THREE.Vector3(0.08, 0.85, 0.44),
      radius: 2.0,
      promptOff: 'Open Under-Stairs Storage',
      promptOn: 'Close Under-Stairs Storage',
      axis: 'y',
      closedVal: 0,
      openVal: 1.35,
      sfxOn: 'door_hinge',
      noiseRadius: GAME_CONFIG.noiseRadii.hingeDoor,
    });
  }

  private buildGroundFloorFurniture(): void {
    const darkWood = new THREE.MeshStandardMaterial({ color: '#4f3827', roughness: 0.78 });
    const walnutMat = new THREE.MeshStandardMaterial({ color: '#3b2518', roughness: 0.34, metalness: 0.12 });
    const cedarMat = new THREE.MeshStandardMaterial({ color: '#a57f54', roughness: 0.82 });
    const ivoryMat = new THREE.MeshStandardMaterial({ color: '#f7f3e8', roughness: 0.25 });
    const ebonyMat = new THREE.MeshStandardMaterial({ color: '#1b1a1d', roughness: 0.3 });
    const curtainMat = new THREE.MeshStandardMaterial({ color: '#f2e6cf', roughness: 0.9, side: THREE.DoubleSide });
    const ceramicMat = new THREE.MeshStandardMaterial({ color: '#e6dfd1', roughness: 0.4 });
    const brassMat = new THREE.MeshStandardMaterial({ color: '#d4a64a', roughness: 0.3, metalness: 0.75 });
    const tealTinMat = new THREE.MeshStandardMaterial({ color: '#3a7b6c', roughness: 0.4, metalness: 0.35 });

    // ==================== 1. GENKAN (x: 3.8..6.08, z: 0..1.9): Shoe Cabinet ====================
    addBox(this.root, 0.34, 0.92, 1.15, cedarMat, 4.04, Y_GENKAN + 0.46, 0.92);
    this.addStaticCollider(3.86, 4.24, Y_GENKAN, Y_GENKAN + 1.0, 0.32, 1.52, false);

    // ==================== 2. SW JAPANESE TATAMI ROOM (x: 0..3.8, z: 0..5.8 — Blueprint 1A & 1D) ====================
    // Built-in Oshiire Closet along North wall (x: 0.95..2.85, z: 5.15..5.72 -> Hiding Spot #1!)
    addBox(this.root, 1.88, 2.32, 0.62, cedarMat, 1.9, Y_1F + 1.16, 5.42);
    this.addStaticCollider(0.95, 2.85, Y_1F, Y_1F + 2.35, 5.08, 5.74, true);

    const teaClosetDoor = addBox(
      this.root,
      0.92,
      1.98,
      0.04,
      new THREE.MeshStandardMaterial({ color: '#f2ead6', roughness: 0.85 }),
      1.44,
      Y_1F + 1.0,
      5.09
    );
    addBox(this.root, 0.92, 1.98, 0.04, new THREE.MeshStandardMaterial({ color: '#ebe2cc', roughness: 0.85 }), 2.36, Y_1F + 1.0, 5.12);
    this.propManager.registerProp({
      id: 'h2_tea_closet_door',
      room: 'Tatami Tea Room',
      label: 'Oshiire Closet Door',
      kind: 'SLIDE_OPEN',
      object: teaClosetDoor,
      radius: 2.0,
      promptOff: 'Slide Open Closet',
      promptOn: 'Slide Close Closet',
      axis: 'x',
      closedVal: 1.44,
      openVal: 2.26,
      sfxOn: 'door_slide',
      noiseRadius: GAME_CONFIG.noiseRadii.slidingDoor,
    });

    // Tokonoma Alcove in NW corner (x: 0.14..0.90, z: 5.05..5.72) with hanging scroll + knockable Ikebana vase
    addBox(this.root, 0.74, 0.14, 0.62, darkWood, 0.52, Y_1F + 0.07, 5.4);
    this.addStaticCollider(0.12, 0.92, Y_1F, Y_1F + 0.35, 5.06, 5.74, false);
    addBox(this.root, 0.44, 1.15, 0.02, new THREE.MeshStandardMaterial({ color: '#f2ead7', roughness: 0.9 }), 0.52, Y_1F + 1.48, 5.70);
    addBox(this.root, 0.48, 0.035, 0.03, darkWood, 0.52, Y_1F + 2.06, 5.70);
    addBox(this.root, 0.48, 0.035, 0.03, darkWood, 0.52, Y_1F + 0.9, 5.70);

    const ikebana = new THREE.Group();
    const vase = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.085, 0.24, 10), ceramicMat);
    vase.position.y = 0.12;
    ikebana.add(vase);
    addBox(ikebana, 0.016, 0.34, 0.016, new THREE.MeshStandardMaterial({ color: '#3b6a38', roughness: 0.85 }), 0.02, 0.32, 0.01);
    const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), new THREE.MeshStandardMaterial({ color: '#f28fa3', roughness: 0.72 }));
    bloom.position.set(0.03, 0.48, 0.01);
    ikebana.add(bloom);
    ikebana.position.set(0.54, Y_1F + 0.14, 5.36);
    this.root.add(ikebana);
    this.propManager.registerKnockable({
      id: 'h2_ikebana_vase',
      room: 'Tatami Tea Room',
      label: 'Ikebana Vase',
      object: ikebana,
      materialKind: 'glass',
      floorY: Y_1F + 0.14,
      radius: 0.12,
    });

    // Centered Chabudai / Kotatsu Low Tea Table (Hiding Spot #2 underneath; Lore Note #3 rests on top!)
    const tableX = 1.9;
    const tableZ = 2.65;
    const kotatsu = buildSculptedKotatsu(0xd4848c, 0x7da490);
    kotatsu.position.set(tableX, Y_1F, tableZ);
    kotatsu.scale.set(0.92, 0.92, 0.86);
    this.root.add(kotatsu);
    this.addStaticCollider(tableX - 0.45, tableX + 0.45, Y_1F, Y_1F + 0.42, tableZ - 0.36, tableZ + 0.36, false);

    // ==================== 3. SE LIVING / MUSIC ROOM (x: 6.08..10.6, z: 0..5.0 — Blueprint 1A & 1D) ====================
    // Glossy Black Upright Piano against East Wall (x = 10.14, z = 2.15, rotated -PI/2 so keys face -X into room!)
    const pianoX = 10.14;
    const pianoZ = 2.15;
    const sculptedPiano = buildSculptedUprightPiano();
    const builtInBench = sculptedPiano.children[sculptedPiano.children.length - 1];
    if (builtInBench) sculptedPiano.remove(builtInBench);
    sculptedPiano.position.set(pianoX, Y_1F, pianoZ);
    sculptedPiano.rotation.y = -Math.PI / 2;
    this.root.add(sculptedPiano);
    this.addStaticCollider(pianoX - 0.42, pianoX + 0.36, Y_1F, Y_1F + 1.35, pianoZ - 0.78, pianoZ + 0.78, true);

    // Shizuka's Violin on wooden stand beside piano (SE corner)
    const violin = buildViolinOnStand();
    violin.position.set(10.05, Y_1F, 0.72);
    violin.rotation.y = -0.52;
    this.root.add(violin);

    // "Silent Keys" Hint Sheet on piano music stand
    const silentSheetDummy = new THREE.Object3D();
    silentSheetDummy.position.set(pianoX - 0.32, Y_1F + 1.02, pianoZ);
    this.root.add(silentSheetDummy);
    this.propManager.registerProp({
      id: 'h2_silent_keys_sheet',
      room: 'Music Room',
      label: '"Silent Keys" Sheet',
      kind: 'USE',
      object: silentSheetDummy,
      radius: 2.0,
      promptOff: 'Read "Silent Keys" Sheet',
      sfxOn: 'note_pickup',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      persist: false,
      onActivate: () => 'Sheet margin: "SILENT KEYS — Do NOT play the piano! Its sound echoes across the whole house."',
    });

    // 8 Playable Piano Keys aligned along Z facing -X (C4 -> C5, noise radius 14!)
    const noteNames = ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5'];
    for (let i = 0; i < 8; i++) {
      const kx = pianoX - 0.36;
      const ky = Y_1F + 0.805;
      const kz = pianoZ - 0.56 + i * 0.16;
      const keyMesh = addBox(this.root, 0.24, 0.032, 0.14, ivoryMat, kx, ky, kz);
      if (i !== 2 && i !== 6 && i !== 7) {
        addBox(this.root, 0.14, 0.04, 0.065, ebonyMat, kx + 0.05, ky + 0.018, kz + 0.08);
      }
      const kPos = new THREE.Vector3(kx, ky, kz);
      this.pianoKeyMeshes.push({ mesh: keyMesh, baseY: ky, pressLerp: 0, noteIndex: i, pos: kPos });
      const idx = i;
      this.propManager.registerProp({
        id: `h2_piano_key_${idx}`,
        room: 'Music Room',
        label: `Piano Key (${noteNames[idx]})`,
        kind: 'USE',
        object: keyMesh,
        radius: 1.9,
        promptOff: `${NAMES.prompts.playPiano} (${noteNames[idx]})`,
        noiseRadius: 0,
        persist: false,
        onActivate: () => {
          this.pianoKeyMeshes[idx].pressLerp = 1.0;
          audioEngine.playPianoNote(idx, { x: kPos.x, y: kPos.y, z: kPos.z });
          this.onPianoKeyPlayed?.(idx, kPos);
          return NAMES.toasts.pianoWarning;
        },
      });
    }

    // Piano Top Lid Compartment (hides the STUDY KEY!)
    const pianoLidPivot = new THREE.Group();
    pianoLidPivot.position.set(pianoX + 0.24, Y_1F + 1.24, pianoZ);
    addBox(pianoLidPivot, 0.54, 0.04, 1.54, walnutMat, -0.26, 0.02, 0);
    this.root.add(pianoLidPivot);

    this.pianoLidKeyMesh = this.createKeyVisual('#e5b94c');
    this.pianoLidKeyMesh.position.set(pianoX - 0.04, Y_1F + 1.24, pianoZ + 0.28);
    this.pianoLidKeyMesh.visible = false;
    this.root.add(this.pianoLidKeyMesh);

    this.propManager.registerProp({
      id: 'h2_piano_top_lid',
      room: 'Music Room',
      label: 'Piano Top Lid',
      kind: 'HINGE_OPEN',
      object: pianoLidPivot,
      anchorOffset: new THREE.Vector3(-0.34, 0.08, 0),
      radius: 2.0,
      promptOff: 'Lift Piano Top Lid',
      promptOn: 'Close Piano Top Lid',
      axis: 'z',
      closedVal: 0,
      openVal: 0.78,
      sfxOn: 'lid_creak',
      sfxOff: 'lid_creak',
      noiseRadius: GAME_CONFIG.noiseRadii.normal,
      onActivate: (entry, mgr) => {
        if (entry.isOpen && !mgr.hasKey('study_key')) {
          this.pianoLidKeyMesh.visible = false;
          mgr.grantKey('study_key');
          return NAMES.toasts.studyKeyFound;
        }
        return undefined;
      },
    });

    // Music Stand beside piano holding Lore Note #2 (x = 9.85, y = 1.04, z = 3.25)
    addBox(this.root, 0.36, 0.78, 0.36, darkWood, 9.85, Y_1F + 0.39, 3.25);

    // Piano Bench with Hinged Lid Compartment (lid creaks, noise 7 -> Part 1!)
    const benchX = 9.26;
    const benchZ = 2.15;
    const benchBase = new THREE.Group();
    benchBase.position.set(benchX, Y_1F, benchZ);
    addBox(benchBase, 0.36, 0.42, 0.76, walnutMat, 0, 0.21, 0);
    this.root.add(benchBase);
    this.addStaticCollider(benchX - 0.19, benchX + 0.19, Y_1F, Y_1F + 0.48, benchZ - 0.39, benchZ + 0.39, false);

    const benchLidPivot = new THREE.Group();
    benchLidPivot.position.set(benchX + 0.17, Y_1F + 0.44, benchZ);
    addBox(benchLidPivot, 0.38, 0.05, 0.8, new THREE.MeshStandardMaterial({ color: '#5c3329', roughness: 0.72 }), -0.17, 0.025, 0);
    this.root.add(benchLidPivot);

    // Part 1 inside Piano Bench
    const part1Vis = this.createPartVisual('#4ce0ff');
    part1Vis.group.position.set(benchX, Y_1F + 0.36, benchZ);
    part1Vis.group.visible = false;
    this.root.add(part1Vis.group);
    this.partAnchors.push({
      id: 'part_h2_piano_bench',
      label: NAMES.parts.pianoBenchPart,
      mesh: part1Vis.group,
      glowMat: part1Vis.glowMat,
      worldPos: new THREE.Vector3(benchX, Y_1F + 0.46, benchZ),
      collected: false,
      isAvailable: () => this.pianoBenchOpen,
    });

    this.propManager.registerProp({
      id: 'h2_piano_bench',
      room: 'Music Room',
      label: 'Piano Bench Lid',
      kind: 'HINGE_OPEN',
      object: benchLidPivot,
      anchorOffset: new THREE.Vector3(-0.18, 0.08, 0),
      radius: 1.9,
      promptOff: 'Open Piano Bench',
      promptOn: 'Close Piano Bench',
      axis: 'z',
      closedVal: 0,
      openVal: 1.18,
      sfxOn: 'lid_creak',
      sfxOff: 'lid_creak',
      noiseRadius: GAME_CONFIG.noiseRadii.pianoBenchCreak,
      onActivate: (entry) => {
        this.pianoBenchOpen = entry.isOpen;
        this.syncPartVisibility();
        return entry.isOpen ? 'The bench lid creaks loudly (noise 7)...' : 'Closed Piano Bench';
      },
    });

    // Cream L-Shaped Sofa with its single integrated sculpted honey-oak coffee table & tea set (NO duplicate table!)
    const sofa = buildCreamLShapedSofa(true);
    sofa.scale.set(0.88, 0.94, 0.88);
    sofa.position.set(6.72, Y_1F, 1.75);
    sofa.rotation.y = Math.PI / 2;
    this.root.add(sofa);
    // Main sofa & chaise collider + single integrated coffee table collider (leaves > 1.45m clear walkway to piano bench!)
    this.addStaticCollider(6.38, 7.04, Y_1F, Y_1F + 0.85, 1.00, 2.48, true);
    this.addStaticCollider(7.04, 7.58, Y_1F, Y_1F + 0.48, 1.02, 2.34, false);

    // Framed sunny landscape painting above Piano on East wall + Potted Ficus Plant in NE Living corner (Blueprint 1D)
    addBox(this.root, 0.04, 0.68, 0.94, darkWood, 10.50, Y_1F + 1.78, 2.15);
    const livingArt = new THREE.Mesh(
      new THREE.PlaneGeometry(0.84, 0.58),
      new THREE.MeshStandardMaterial({
        map: this.gardenTex.landscapeArt ?? undefined,
        color: this.gardenTex.landscapeArt ? '#ffffff' : '#b7d6e8',
        roughness: 0.58,
      })
    );
    livingArt.position.set(10.475, Y_1F + 1.78, 2.15);
    livingArt.rotation.y = -Math.PI / 2;
    this.root.add(livingArt);

    const plantPot = new THREE.Group();
    plantPot.position.set(10.12, Y_1F, 4.55);
    const potBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.11, 0.28, 12),
      new THREE.MeshStandardMaterial({ color: '#d4784a', roughness: 0.72 })
    );
    potBody.position.y = 0.14;
    plantPot.add(potBody);
    addBox(plantPot, 0.03, 0.42, 0.03, new THREE.MeshStandardMaterial({ color: '#5b432c', roughness: 0.85 }), 0, 0.44, 0);
    const leafMatP = new THREE.MeshStandardMaterial({ color: '#4d9852', roughness: 0.68 });
    for (const [lx, ly, lz, r] of [[0, 0.72, 0, 0.19], [-0.11, 0.62, 0.08, 0.14], [0.12, 0.64, -0.07, 0.15], [0.02, 0.84, 0.03, 0.13]]) {
      const lf = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), leafMatP);
      lf.position.set(lx, ly, lz);
      plantPot.add(lf);
    }
    this.root.add(plantPot);

    // Floor-to-ceiling Sculpted Pleated Living Room Hiding Drape (Hiding Spot #3 — replaces flat box!)
    const livingHideDrape = buildSculptedAnimeCurtain(1.18, 2.34, 0xf8ecd6, 6, 0.06);
    livingHideDrape.position.set(9.15, Y_1F + 1.22, 0.24);
    this.root.add(livingHideDrape);
    const hRod = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 1.32, 10), brassMat);
    hRod.rotation.z = Math.PI / 2;
    hRod.position.set(9.15, Y_1F + 2.41, 0.24);
    this.root.add(hRod);
    for (const fx of [-0.66, 0.66]) {
      const fin = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 8), brassMat);
      fin.position.set(9.15 + fx, Y_1F + 2.41, 0.24);
      this.root.add(fin);
    }
    void curtainMat;

    // Knockable Wooden Metronome on piano top
    const metro = new THREE.Group();
    addBox(metro, 0.12, 0.22, 0.1, darkWood, 0, 0.11, 0);
    addBox(metro, 0.015, 0.18, 0.015, brassMat, -0.052, 0.12, 0);
    metro.position.set(pianoX - 0.05, Y_1F + 1.26, pianoZ - 0.52);
    this.root.add(metro);
    this.propManager.registerKnockable({
      id: 'h2_metronome',
      room: 'Music Room',
      label: 'Wooden Metronome',
      object: metro,
      materialKind: 'wood',
      floorY: Y_1F,
      radius: 0.12,
    });

    // ==================== 4. NE KITCHEN (x: 6.08..10.6, z: 5.0..9.4 — Blueprint 1A & 1D) ====================
    // Detailed Japanese Kitchen Counter flush along North wall z = 8.95 (faces -Z into kitchen)
    const kitchenCounter = buildDetailedKitchenCounter(2.74);
    kitchenCounter.position.set(7.85, Y_1F, 8.95);
    kitchenCounter.rotation.y = Math.PI;
    this.root.add(kitchenCounter);
    this.addStaticCollider(6.46, 9.24, Y_1F, Y_1F + 0.95, 8.62, 9.32, false);

    // Green TEA-TIN on Kitchen Counter (hides the GARDEN KEY!)
    const teaTinGroup = new THREE.Group();
    teaTinGroup.position.set(7.22, Y_1F + 0.88, 8.88);
    const tinBody = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.19, 12), tealTinMat);
    tinBody.position.y = 0.095;
    teaTinGroup.add(tinBody);
    const tinLid = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.035, 12), brassMat);
    tinLid.position.y = 0.2;
    teaTinGroup.add(tinLid);
    this.root.add(teaTinGroup);

    this.teaTinKeyMesh = this.createKeyVisual('#6ad28f');
    this.teaTinKeyMesh.position.set(7.22, Y_1F + 1.04, 8.88);
    this.teaTinKeyMesh.visible = false;
    this.root.add(this.teaTinKeyMesh);

    this.propManager.registerProp({
      id: 'h2_kitchen_tea_tin',
      room: 'Dining-Kitchen',
      label: 'Green Tea-Tin',
      kind: 'SLIDE_OPEN',
      object: tinLid,
      anchorOffset: new THREE.Vector3(0, 0.06, 0),
      radius: 1.9,
      promptOff: 'Open Tea-Tin',
      promptOn: 'Close Tea-Tin',
      axis: 'y',
      closedVal: 0.2,
      openVal: 0.34,
      sfxOn: 'lid_creak',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      onActivate: (entry, mgr) => {
        if (entry.isOpen && !mgr.hasKey('garden_key')) {
          this.teaTinKeyMesh.visible = false;
          mgr.grantKey('garden_key');
          return NAMES.toasts.gardenKeyFound;
        }
        return entry.isOpen ? 'The tea-tin smells faintly of roasted sencha.' : 'Closed Tea-Tin';
      },
    });

    // Knockable Ceramic Teacup on counter
    const cup = new THREE.Group();
    const cupMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.038, 0.085, 10), ceramicMat);
    cupMesh.position.y = 0.042;
    cup.add(cupMesh);
    cup.position.set(7.85, Y_1F + 0.88, 8.84);
    this.root.add(cup);
    this.propManager.registerKnockable({
      id: 'h2_kitchen_teacup',
      room: 'Dining-Kitchen',
      label: 'Porcelain Teacup',
      object: cup,
      materialKind: 'glass',
      floorY: Y_1F + 0.88,
      radius: 0.08,
    });

    // Retro White Refrigerator in NE corner (x = 10.06, z = 8.92, faces -Z into kitchen!)
    const fridge = new THREE.Group();
    buildSculptedRetroFridge(fridge, this.tex);
    fridge.position.set(10.06, Y_1F, 8.92);
    fridge.rotation.y = Math.PI / 2;
    this.root.add(fridge);
    this.addStaticCollider(9.66, 10.48, Y_1F, Y_1F + 1.85, 8.54, 9.32, true);

    // Warm Oak Dining Table & 4 Chairs (centered in Kitchen; Lore Note #4 sits on top!)
    const diningSet = buildSculptedDiningSet(1.12, 0.84);
    diningSet.position.set(8.45, Y_1F, 6.85);
    this.root.add(diningSet);
    this.addStaticCollider(7.90, 9.00, Y_1F, Y_1F + 0.8, 6.42, 7.28, false);
  }

  private buildWetRoomsAndBreaker(): void {
    const metalMat = new THREE.MeshStandardMaterial({ color: '#6b7780', roughness: 0.42, metalness: 0.55 });
    const cabinetMat = new THREE.MeshStandardMaterial({ color: '#f2f0ea', roughness: 0.45 });
    const mirrorMat = new THREE.MeshStandardMaterial({ color: '#c4dfe8', roughness: 0.1, metalness: 0.85 });
    const darkMetal = new THREE.MeshStandardMaterial({ color: '#394046', roughness: 0.48, metalness: 0.65 });

    // ==================== NW BATHROOM (UB) (x: 0..2.38, z: 5.8..9.4 — Blueprint 1A & 1D) ====================
    // White Japanese Ofuro Bathtub along North-West wall (leaves >1.0 m clear swing & entry for frosted glass door!)
    const tub = new THREE.Group();
    buildSculptedOfuroBathtub(tub, this.tex);
    tub.scale.set(0.82, 0.96, 0.84);
    tub.position.set(1.06, Y_1F, 8.90);
    tub.rotation.y = 0;
    this.root.add(tub);
    this.addStaticCollider(0.28, 1.84, Y_1F, Y_1F + 0.72, 8.50, 9.32, false);

    // Inset ceramic shampoo & soap niche on sky-blue tiled North wall above bathtub (Blueprint 1D)
    const nicheFrameMat = new THREE.MeshStandardMaterial({ color: '#eef6ff', roughness: 0.3 });
    const nicheBackMat = new THREE.MeshStandardMaterial({ color: '#7cb4e4', roughness: 0.32 });
    addBox(this.root, 0.56, 0.34, 0.05, nicheFrameMat, 1.18, Y_1F + 1.16, 9.29);
    addBox(this.root, 0.48, 0.26, 0.04, nicheBackMat, 1.18, Y_1F + 1.16, 9.28);
    for (const [bx, col] of [[-0.14, 0xf7a4c4], [0, 0x86d6b0], [0.14, 0xf8dc72]] as Array<[number, number]>) {
      const btl = new THREE.Mesh(
        new THREE.CylinderGeometry(0.026, 0.028, 0.14, 10),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.32 })
      );
      btl.position.set(1.18 + bx, Y_1F + 1.12, 9.25);
      this.root.add(btl);
    }

    // Japanese bath wash area (wall shower mixer, mirror, stool & hinoki bucket) along West wall
    const washArea = new THREE.Group();
    buildSculptedBathWashArea(washArea, this.tex);
    washArea.position.set(0.42, Y_1F, 6.52);
    washArea.rotation.y = -Math.PI / 2;
    this.root.add(washArea);
    const duckboard = new THREE.Group();
    buildSculptedBathDuckboard(duckboard, this.tex);
    duckboard.position.set(1.06, Y_1F, 6.52);
    this.root.add(duckboard);

    // ==================== SEPARATE PRIVATE TOILET ROOM (x: 2.38..3.85, z: 5.8..7.35 — 100% WALLED OFF!) ====================
    const toilet1 = new THREE.Group();
    buildSculptedToilet(toilet1, this.tex);
    toilet1.scale.set(0.80, 0.90, 0.80);
    toilet1.position.set(2.68, Y_1F, 6.96);
    toilet1.rotation.y = -Math.PI / 2;
    this.root.add(toilet1);
    const toilet1Acc = new THREE.Group();
    buildSculptedToiletAccessories(toilet1Acc, this.tex);
    toilet1Acc.scale.set(0.80, 0.90, 0.80);
    toilet1Acc.position.set(2.68, Y_1F, 6.96);
    toilet1Acc.rotation.y = -Math.PI / 2;
    this.root.add(toilet1Acc);
    this.addStaticCollider(2.44, 2.82, Y_1F, Y_1F + 0.9, 6.76, 7.22, false);
    // Compact hand-wash corner basin & towel rail inside Separate Toilet Room
    addBox(this.root, 0.24, 0.08, 0.24, cabinetMat, 2.58, Y_1F + 0.78, 6.00);
    addBox(this.root, 0.04, 0.26, 0.22, new THREE.MeshStandardMaterial({ color: '#9ed2ea', roughness: 0.86 }), 2.48, Y_1F + 0.92, 6.32);

    // ==================== N-CENTER WASHROOM / LAUNDRY (x: 2.38..4.98, z: 7.35..9.4 — Blueprint 1A) ====================
    // Washing Machine along North-West wall (faces -Z!)
    const washer = new THREE.Group();
    buildSculptedWashingMachine(washer, this.tex);
    washer.position.set(2.94, Y_1F, 8.96);
    washer.rotation.y = 0;
    this.root.add(washer);
    this.addStaticCollider(2.58, 3.30, Y_1F, Y_1F + 0.96, 8.58, 9.30, false);

    // Washroom Sink Vanity along North-East wall (x = 4.24, z = 8.98, faces -Z!)
    const washVanity = new THREE.Group();
    buildSculptedWashroomVanity(washVanity, this.tex);
    const extraMirrors = washVanity.children.filter((ch) => ch.position.y > 1.02);
    for (const em of extraMirrors) washVanity.remove(em);
    washVanity.position.set(4.24, Y_1F, 8.98);
    washVanity.rotation.y = 0;
    this.root.add(washVanity);
    this.addStaticCollider(3.74, 4.74, Y_1F, Y_1F + 0.88, 8.66, 9.30, false);

    // Mirror Cabinet above sink (Step 1: Open door -> Step 2: Unscrew cover -> Step 3: Collect Part 3!)
    addBox(this.root, 0.72, 0.62, 0.18, cabinetMat, 4.24, Y_1F + 1.48, 9.21);
    const mirrorDoorPivot = new THREE.Group();
    mirrorDoorPivot.position.set(3.89, Y_1F + 1.48, 9.11);
    addBox(mirrorDoorPivot, 0.7, 0.6, 0.04, cabinetMat, 0.35, 0, 0);
    addBox(mirrorDoorPivot, 0.64, 0.54, 0.015, mirrorMat, 0.35, 0, -0.022);
    this.root.add(mirrorDoorPivot);

    const screwCoverMesh = addBox(this.root, 0.34, 0.24, 0.03, darkMetal, 4.24, Y_1F + 1.45, 9.18);
    screwCoverMesh.visible = true;

    const screwEntry = this.propManager.registerProp({
      id: 'h2_mirror_screw_cover',
      room: 'Washroom',
      label: 'Cabinet Screw-Cover',
      kind: 'USE',
      object: screwCoverMesh,
      radius: 1.9,
      promptOff: NAMES.prompts.unscrewCover,
      sfxOn: 'screw_unscrew',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      hidden: true,
      onActivate: (entry) => {
        if (this.screwCoverRemoved) return 'The back panel is already open.';
        this.screwCoverRemoved = true;
        screwCoverMesh.visible = false;
        entry.hidden = true;
        this.syncPartVisibility();
        return 'Unscrewed the hidden panel — a relay part was wired behind the mirror!';
      },
    });

    this.propManager.registerProp({
      id: 'h2_washroom_mirror_cabinet',
      room: 'Washroom',
      label: 'Mirror Cabinet',
      kind: 'HINGE_OPEN',
      object: mirrorDoorPivot,
      anchorOffset: new THREE.Vector3(0.35, 0, -0.05),
      radius: 2.0,
      promptOff: 'Open Mirror Cabinet',
      promptOn: 'Close Mirror Cabinet',
      axis: 'y',
      closedVal: 0,
      openVal: 1.42,
      sfxOn: 'door_hinge',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      onActivate: (entry) => {
        this.washMirrorOpen = entry.isOpen;
        screwEntry.hidden = !(entry.isOpen && !this.screwCoverRemoved);
        this.syncPartVisibility();
        return entry.isOpen && !this.screwCoverRemoved
          ? 'Inside the cabinet is a small screwed-down metal panel...'
          : undefined;
      },
    });

    // Part 3 behind mirror cabinet screw-cover
    const part3Vis = this.createPartVisual('#58f2a8');
    part3Vis.group.position.set(4.24, Y_1F + 1.38, 9.22);
    part3Vis.group.visible = false;
    this.root.add(part3Vis.group);
    this.partAnchors.push({
      id: 'part_h2_washroom',
      label: NAMES.parts.washroomPart,
      mesh: part3Vis.group,
      glowMat: part3Vis.glowMat,
      worldPos: new THREE.Vector3(4.24, Y_1F + 1.46, 9.12),
      collected: false,
      isAvailable: () => this.washMirrorOpen && this.screwCoverRemoved,
    });

    // ==================== WASHROOM BREAKER BOX (3-second hold interaction, noise 4!) ====================
    const breakerGroup = new THREE.Group();
    breakerGroup.position.set(X_WASH_E - 0.08, Y_1F + 1.32, 8.22);
    addBox(breakerGroup, 0.1, 0.42, 0.32, metalMat, -0.05, 0, 0);
    this.breakerLeverMesh = addBox(breakerGroup, 0.07, 0.12, 0.06, darkMetal, -0.11, 0.04, 0);
    this.breakerLedMat = new THREE.MeshStandardMaterial({
      color: '#48e882',
      emissive: new THREE.Color('#48e882'),
      emissiveIntensity: 1.2,
    });
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), this.breakerLedMat);
    led.position.set(-0.105, 0.14, 0.08);
    breakerGroup.add(led);
    this.root.add(breakerGroup);

    this.propManager.registerProp({
      id: 'h2_breaker_box',
      room: 'Washroom',
      label: 'Breaker Box',
      kind: 'USE',
      object: breakerGroup,
      anchorOffset: new THREE.Vector3(-0.12, 0, 0),
      radius: 2.0,
      promptOff: NAMES.prompts.holdRestoreBreaker,
      promptOn: NAMES.prompts.holdRestoreBreaker,
      holdDurationSec: 3.0,
      noiseRadius: 0,
      persist: false,
      onActivate: () => {
        if (!this.powerOut) {
          return 'Main breaker is already ON — house power is normal.';
        }
        this.restoreBreaker();
        return NAMES.toasts.powerRestored;
      },
    });
  }

  private buildSecondFloorFurniture(): void {
    const whiteWood = new THREE.MeshStandardMaterial({ color: '#ece5d8', roughness: 0.72 });
    const pinkFabric = new THREE.MeshStandardMaterial({ color: '#d899a4', roughness: 0.88 });
    const walnutMat = new THREE.MeshStandardMaterial({ color: '#5c402c', roughness: 0.78 });
    const cedarMat = new THREE.MeshStandardMaterial({ color: '#9c7750', roughness: 0.82 });
    const mirrorMat = new THREE.MeshStandardMaterial({ color: '#c4dfe8', roughness: 0.1, metalness: 0.85 });
    const safeMetal = new THREE.MeshStandardMaterial({ color: '#39424a', roughness: 0.42, metalness: 0.72 });
    const brassMat = new THREE.MeshStandardMaterial({ color: '#d4a64a', roughness: 0.28, metalness: 0.8 });

    // ==================== 1. SHIZUKA'S BEDROOM (Blueprint 1B & 1D: x: 0..8.1, z: 1.35..4.60, PASTEL PINK!) ====================
    const pinkWallMat = new THREE.MeshStandardMaterial({
      color: this.gardenTex.pinkPlaster ? '#ffffff' : '#fae0ea',
      map: this.gardenTex.pinkPlaster ?? undefined,
      roughness: 0.82,
    });
    const creamTrimMat = new THREE.MeshStandardMaterial({ color: '#f7efe2', roughness: 0.65 });
    const pinkCurtainMat = new THREE.MeshStandardMaterial({
      color: this.gardenTex.pinkCurtain ? '#ffffff' : '#f7b8cf',
      map: this.gardenTex.pinkCurtain ?? undefined,
      roughness: 0.82,
      side: THREE.DoubleSide,
    });
    const pinkWardrobeMat = new THREE.MeshStandardMaterial({ color: '#f2a8be', roughness: 0.52 });
    const yellowVanityMat = new THREE.MeshStandardMaterial({ color: '#f4e598', roughness: 0.54 });
    const pastelPinkClothMat = new THREE.MeshStandardMaterial({ color: '#fbd0df', roughness: 0.88 });
    const mintLampMat = new THREE.MeshStandardMaterial({
      color: '#9ee8d0',
      roughness: 0.42,
      emissive: new THREE.Color('#7cd6ba'),
      emissiveIntensity: 0.3,
    });
    const redBrownTableMat = new THREE.MeshStandardMaterial({ color: '#7a4530', roughness: 0.42 });
    const knobIvoryMat = new THREE.MeshStandardMaterial({ color: '#fffaf0', roughness: 0.32 });

    // Pastel-Pink inner wall cladding (#fae0ea) inside Shizuka's Bedroom (polygonOffset = zero Z-fighting!)
    pinkWallMat.polygonOffset = true;
    pinkWallMat.polygonOffsetFactor = -1;
    pinkWallMat.polygonOffsetUnits = -1;
    const roomH = Y_CEIL_2F - Y_2F;
    addBox(this.root, 0.02, roomH, 3.12, pinkWallMat, 0.088, Y_2F + roomH * 0.5, 2.98);
    addBox(this.root, 0.02, roomH, 3.12, pinkWallMat, X_2F_SHIZUKA_E - 0.088, Y_2F + roomH * 0.5, 2.98);
    addBox(this.root, 3.76, roomH, 0.02, pinkWallMat, 1.96, Y_2F + roomH * 0.5, Z_2F_SHIZUKA_N - 0.078);
    addBox(this.root, 3.04, roomH, 0.02, pinkWallMat, 6.50, Y_2F + roomH * 0.5, Z_2F_SHIZUKA_N - 0.078);
    addBox(this.root, 1.12, 0.65, 0.02, pinkWallMat, 4.41, Y_CEIL_2F - 0.325, Z_2F_SHIZUKA_N - 0.078);
    addBox(this.root, 1.88, roomH, 0.02, pinkWallMat, 1.02, Y_2F + roomH * 0.5, Z_2F_BALCONY_N + 0.088);
    addBox(this.root, 1.90, 0.85, 0.02, pinkWallMat, 2.95, Y_2F + 0.425, Z_2F_BALCONY_N + 0.088);
    addBox(this.root, 1.90, 0.64, 0.02, pinkWallMat, 2.95, Y_CEIL_2F - 0.32, Z_2F_BALCONY_N + 0.088);
    addBox(this.root, 1.04, roomH, 0.02, pinkWallMat, 4.46, Y_2F + roomH * 0.5, Z_2F_BALCONY_N + 0.088);
    addBox(this.root, 2.00, 0.62, 0.02, pinkWallMat, 6.00, Y_CEIL_2F - 0.31, Z_2F_BALCONY_N + 0.088);
    addBox(this.root, 1.02, roomH, 0.02, pinkWallMat, 7.52, Y_2F + roomH * 0.5, Z_2F_BALCONY_N + 0.088);

    // Cream baseboards & crown trim in Shizuka's room
    addBox(this.root, 0.04, 0.09, 3.12, creamTrimMat, 0.105, Y_2F + 0.045, 2.98);
    addBox(this.root, 0.04, 0.09, 3.12, creamTrimMat, X_2F_SHIZUKA_E - 0.105, Y_2F + 0.045, 2.98);

    // Sculpted 3D Pleated Pastel-Pink Drapes flanking balcony sliding door (replaces cylinders!)
    const rodMat = new THREE.MeshStandardMaterial({ color: '#d8b464', roughness: 0.32, metalness: 0.65 });
    const balRod = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 2.66, 10), rodMat);
    balRod.rotation.z = Math.PI / 2;
    balRod.position.set(6.0, Y_2F + 2.26, Z_2F_BALCONY_N + 0.16);
    this.root.add(balRod);
    for (const fx of [-1.34, 1.34]) {
      const finial = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 8), rodMat);
      finial.position.set(6.0 + fx, Y_2F + 2.26, Z_2F_BALCONY_N + 0.16);
      this.root.add(finial);
    }
    for (const side of [-1, 1]) {
      const drape = buildSculptedAnimeCurtain(0.46, 2.18, 0xf7b8cf, 4, 0.055);
      drape.position.set(side < 0 ? 4.86 : 7.14, Y_2F + 1.14, Z_2F_BALCONY_N + 0.16);
      this.root.add(drape);
    }
    void pinkCurtainMat;

    // Potted Balcony Plant on East end of South Balcony (Blueprint 1B!)
    const balPlant = new THREE.Group();
    balPlant.position.set(7.55, Y_2F, 0.58);
    const bpPot = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.30, 10), new THREE.MeshStandardMaterial({ color: '#c87248', roughness: 0.78 }));
    bpPot.position.y = 0.15;
    balPlant.add(bpPot);
    const bpLeaf = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 1), new THREE.MeshStandardMaterial({ color: '#4d924c', roughness: 0.74 }));
    bpLeaf.position.y = 0.52;
    balPlant.add(bpLeaf);
    this.root.add(balPlant);

    // Shizuka's Iconic Pink-Plaid Princess Bed on West side (Blueprint 1B: vertical along West wall, head North!)
    const shizukaBed = buildPrincessPinkBed();
    shizukaBed.scale.set(0.92, 0.94, 0.92);
    shizukaBed.position.set(0.82, Y_2F + 0.02, 3.42);
    shizukaBed.rotation.y = Math.PI;
    this.root.add(shizukaBed);
    this.addStaticCollider(0.20, 1.44, Y_2F, Y_2F + 1.05, 2.48, 4.38, false);

    // Soft pastel-pink rug in center of Shizuka's Bedroom (walkable, no collider!)
    const girlRug = new THREE.Mesh(
      new THREE.BoxGeometry(1.75, 0.016, 1.65),
      new THREE.MeshStandardMaterial({ color: '#f8cfe0', roughness: 0.94 })
    );
    girlRug.position.set(2.95, Y_2F + 0.015, 3.05);
    this.root.add(girlRug);

    // Shizuka's Study Desk + Chair centered under South Front Window (Blueprint 1B & 1D!)
    const shizukaDesk = buildShizukaStudyDesk();
    shizukaDesk.scale.set(0.92, 0.94, 0.92);
    shizukaDesk.position.set(2.95, Y_2F, 1.82);
    shizukaDesk.rotation.y = 0;
    this.root.add(shizukaDesk);
    this.addStaticCollider(2.38, 3.52, Y_2F, Y_2F + 1.15, 1.44, 2.22, false);

    // Stocked Pastel-Oak Bookshelf along North-East wall (Blueprint 1B & 1D!)
    const girlBookcase = buildSculptedBookshelfWithBooks({ width: 0.96, height: 1.82, depth: 0.34, woodHex: 0xdca874 });
    girlBookcase.position.set(6.55, Y_2F, 4.34);
    girlBookcase.rotation.y = Math.PI;
    this.root.add(girlBookcase);
    this.addStaticCollider(6.05, 7.05, Y_2F, Y_2F + 1.86, 4.14, 4.52, false);

    // Pink Paneled Wardrobe along East-North wall (Hiding Spot #5!)
    const wardX = 7.68;
    const wardZ = 3.88;
    const pinkWardrobeVisual = buildPaneledWardrobe({
      width: 1.08,
      height: 1.98,
      depth: 0.58,
      bodyHex: 0xe89eb0,
      panelHex: 0xd68499,
    });
    pinkWardrobeVisual.position.set(wardX, Y_2F, wardZ);
    pinkWardrobeVisual.rotation.y = -Math.PI / 2;
    this.root.add(pinkWardrobeVisual);
    this.addStaticCollider(7.36, 8.00, Y_2F, Y_2F + 2.05, 3.34, 4.44, true);

    const wardDoorPivot = new THREE.Group();
    wardDoorPivot.position.set(7.37, Y_2F, 3.35);
    addBox(wardDoorPivot, 0.04, 1.84, 0.53, pinkWardrobeMat, 0, 0.98, 0.265);
    const knobL = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), knobIvoryMat);
    knobL.position.set(-0.032, 0.98, 0.46);
    wardDoorPivot.add(knobL);
    this.root.add(wardDoorPivot);

    this.propManager.registerProp({
      id: 'h2_girl_wardrobe_door',
      room: "Girl's Bedroom",
      label: 'Pink Wardrobe Door',
      kind: 'HINGE_OPEN',
      object: wardDoorPivot,
      anchorOffset: new THREE.Vector3(-0.08, 1.0, 0.27),
      radius: 2.0,
      promptOff: 'Open Pink Wardrobe',
      promptOn: 'Close Pink Wardrobe',
      axis: 'y',
      closedVal: 0,
      openVal: 1.4,
      sfxOn: 'door_hinge',
      noiseRadius: GAME_CONFIG.noiseRadii.hingeDoor,
    });

    // Yellow & Pastel-Pink Vanity Chest along East-South wall (Mirror -> Secret Drawer -> Part 2! Lore Note #1 on top!)
    const vanX = 7.66;
    const vanZ = 2.52;
    addBox(this.root, 0.58, 0.74, 1.08, yellowVanityMat, vanX, Y_2F + 0.37, vanZ);
    for (const dy of [0.18, 0.42]) {
      addBox(this.root, 0.02, 0.18, 0.92, new THREE.MeshStandardMaterial({ color: '#d6c470', roughness: 0.62 }), vanX - 0.295, Y_2F + dy, vanZ);
      const dk = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), knobIvoryMat);
      dk.position.set(vanX - 0.315, Y_2F + dy, vanZ);
      this.root.add(dk);
    }
    addBox(this.root, 0.61, 0.024, 1.11, pastelPinkClothMat, vanX, Y_2F + 0.752, vanZ);
    addBox(this.root, 0.02, 0.09, 1.11, pastelPinkClothMat, vanX - 0.298, Y_2F + 0.71, vanZ);
    this.addStaticCollider(vanX - 0.31, vanX + 0.32, Y_2F, Y_2F + 0.85, vanZ - 0.55, vanZ + 0.55, false);

    // Mint Table Lamp & Knockable Flower Vase on vanity
    const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.065, 0.14, 10), whiteWood);
    lampBase.position.set(vanX + 0.02, Y_2F + 0.83, vanZ + 0.38);
    this.root.add(lampBase);
    const lampShade = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.115, 0.14, 12), mintLampMat);
    lampShade.position.set(vanX + 0.02, Y_2F + 0.96, vanZ + 0.38);
    this.root.add(lampShade);

    const flowerVase = new THREE.Group();
    flowerVase.position.set(vanX + 0.02, Y_2F + 0.765, vanZ - 0.38);
    const vBody = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.065, 0.18, 10), whiteWood);
    vBody.position.y = 0.09;
    flowerVase.add(vBody);
    const stemM = new THREE.MeshStandardMaterial({ color: '#457a42', roughness: 0.82 });
    const pinkBloomM = new THREE.MeshStandardMaterial({ color: '#f28fa8', roughness: 0.65 });
    for (const [fx, fy, fz] of [[-0.03, 0.26, 0.01], [0.03, 0.28, -0.02], [0.0, 0.3, 0.03]]) {
      addBox(flowerVase, 0.012, 0.15, 0.012, stemM, fx * 0.6, 0.2, fz * 0.6);
      const bl = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 8), pinkBloomM);
      bl.position.set(fx, fy, fz);
      flowerVase.add(bl);
    }
    this.root.add(flowerVase);
    this.propManager.registerKnockable({
      id: 'h2_vanity_flower_vase',
      room: "Girl's Bedroom",
      label: 'Vase of Pink Flowers',
      object: flowerVase,
      materialKind: 'glass',
      floorY: Y_2F + 0.765,
      radius: 0.09,
    });

    // Hinged Vanity Mirror + Hidden Secret Drawer -> Part 2!
    const mirrorPivot = new THREE.Group();
    mirrorPivot.position.set(vanX + 0.2, Y_2F + 1.12, vanZ - 0.26);
    addBox(mirrorPivot, 0.04, 0.56, 0.52, yellowVanityMat, 0, 0, 0.26);
    addBox(mirrorPivot, 0.015, 0.48, 0.44, mirrorMat, -0.022, 0, 0.26);
    this.root.add(mirrorPivot);

    const secretDrawer = new THREE.Group();
    secretDrawer.position.set(vanX - 0.2, Y_2F + 0.63, vanZ);
    addBox(secretDrawer, 0.3, 0.11, 0.44, yellowVanityMat, 0, 0, 0);
    addBox(secretDrawer, 0.03, 0.03, 0.06, brassMat, -0.16, 0, 0);
    this.root.add(secretDrawer);

    const secretDrawerEntry = this.propManager.registerProp({
      id: 'h2_vanity_secret',
      room: "Girl's Bedroom",
      label: 'Vanity Secret Drawer',
      kind: 'SLIDE_OPEN',
      object: secretDrawer,
      radius: 1.9,
      promptOff: 'Open Secret Drawer',
      promptOn: 'Close Secret Drawer',
      axis: 'x',
      closedVal: vanX - 0.2,
      openVal: vanX - 0.48,
      sfxOn: 'drawer_slide',
      noiseRadius: GAME_CONFIG.noiseRadii.drawerSlide,
      hidden: true,
      onActivate: (entry) => {
        this.vanitySecretOpen = entry.isOpen;
        this.syncPartVisibility();
        return entry.isOpen ? 'A secret drawer slides open from the yellow vanity!' : undefined;
      },
    });

    this.propManager.registerProp({
      id: 'h2_vanity_mirror',
      room: "Girl's Bedroom",
      label: 'Vanity Mirror',
      kind: 'HINGE_OPEN',
      object: mirrorPivot,
      anchorOffset: new THREE.Vector3(-0.08, 0, 0.26),
      radius: 1.9,
      promptOff: 'Open Vanity Mirror',
      promptOn: 'Close Vanity Mirror',
      axis: 'y',
      closedVal: 0,
      openVal: 1.25,
      sfxOn: 'lid_creak',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      onActivate: (entry) => {
        this.vanityMirrorOpen = entry.isOpen;
        secretDrawerEntry.hidden = !entry.isOpen;
        this.syncPartVisibility();
        return entry.isOpen ? 'Behind the mirror hinge, a hidden catch unlatches a secret drawer!' : undefined;
      },
    });

    const part2Vis = this.createPartVisual('#ff98c8');
    part2Vis.group.position.set(vanX - 0.45, Y_2F + 0.66, vanZ);
    part2Vis.group.visible = false;
    this.root.add(part2Vis.group);
    this.partAnchors.push({
      id: 'part_h2_vanity',
      label: NAMES.parts.vanityPart,
      mesh: part2Vis.group,
      glowMat: part2Vis.glowMat,
      worldPos: new THREE.Vector3(vanX - 0.45, Y_2F + 0.74, vanZ),
      collected: false,
      isAvailable: () => this.vanityMirrorOpen && this.vanitySecretOpen,
    });

    // Low Table + Animated Hamster Cage tucked neatly along North wall (x = 5.55, z = 4.25)
    const ltX = 5.55;
    const ltZ = 4.24;
    addBox(this.root, 0.62, 0.045, 0.44, redBrownTableMat, ltX, Y_2F + 0.34, ltZ);
    for (const [lx, lz] of [[-0.26, -0.18], [0.26, -0.18], [-0.26, 0.18], [0.26, 0.18]]) {
      addBox(this.root, 0.045, 0.32, 0.045, redBrownTableMat, ltX + lx, Y_2F + 0.16, ltZ + lz);
    }
    this.addStaticCollider(ltX - 0.31, ltX + 0.31, Y_2F, Y_2F + 0.55, ltZ - 0.22, ltZ + 0.24, false);

    const cageGroup = new THREE.Group();
    cageGroup.position.set(ltX, Y_2F + 0.365, ltZ);
    const blueTrayMat = new THREE.MeshStandardMaterial({ color: '#4695dc', roughness: 0.4 });
    const wireMat = new THREE.MeshStandardMaterial({ color: '#dde3e8', roughness: 0.35, metalness: 0.65 });
    const redWheelMat = new THREE.MeshStandardMaterial({ color: '#e04646', roughness: 0.42 });
    addBox(cageGroup, 0.38, 0.065, 0.26, blueTrayMat, 0, 0.032, 0);
    for (const [cx, cz] of [[-0.18, -0.12], [0.18, -0.12], [-0.18, 0.12], [0.18, 0.12]]) {
      addBox(cageGroup, 0.012, 0.22, 0.012, wireMat, cx, 0.16, cz);
    }
    addBox(cageGroup, 0.37, 0.01, 0.25, wireMat, 0, 0.27, 0);
    const wheelPivot = new THREE.Group();
    wheelPivot.position.set(-0.06, 0.14, -0.02);
    wheelPivot.add(new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.012, 6, 14), redWheelMat));
    addBox(wheelPivot, 0.13, 0.01, 0.01, redWheelMat, 0, 0, 0);
    addBox(wheelPivot, 0.01, 0.13, 0.01, redWheelMat, 0, 0, 0);
    cageGroup.add(wheelPivot);
    this.hamsterWheelPivot = wheelPivot;

    const hamGroup = new THREE.Group();
    hamGroup.position.set(-0.06, 0.105, -0.015);
    const hamBody = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), new THREE.MeshStandardMaterial({ color: '#e6b87c', roughness: 0.85 }));
    hamBody.scale.set(1.25, 0.9, 0.92);
    hamGroup.add(hamBody);
    for (const ez of [-0.014, 0.014]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 6), pinkFabric);
      ear.position.set(0.018, 0.022, ez);
      hamGroup.add(ear);
    }
    cageGroup.add(hamGroup);
    this.hamsterBodyGroup = hamGroup;
    this.root.add(cageGroup);

    this.propManager.registerProp({
      id: 'h2_hamster_cage',
      room: "Girl's Bedroom",
      label: 'Hamster Cage',
      kind: 'USE',
      object: cageGroup,
      anchorOffset: new THREE.Vector3(0, 0.16, 0),
      radius: 1.9,
      promptOff: 'Watch Hamster',
      sfxOn: 'hamster_squeak',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      persist: false,
      onActivate: () => 'The tiny hamster squeaks softly and spins its red wheel.',
    });

    // ==================== 2. NE PARENTS' BEDROOM (Blueprint 1B: x: 6.08..10.6, z: 4.60..9.4) ====================
    // Sculpted Paneled Wardrobe along South wall (Hiding Spot #6!)
    const parentsWardrobe = buildPaneledWardrobe({ width: 1.56, height: 2.18, depth: 0.68, bodyHex: 0x9b724b, panelHex: 0x865f3b });
    parentsWardrobe.position.set(7.25, Y_2F, 5.04);
    parentsWardrobe.rotation.y = 0;
    this.root.add(parentsWardrobe);
    this.addStaticCollider(6.45, 8.05, Y_2F, Y_2F + 2.24, 4.68, 5.42, true);

    // Sculpted Double Bed with Blue Quilt along NE wall (Blueprint 1B: head against East wall x = 10.5!)
    const parentsBed = buildSculptedDoubleBed();
    parentsBed.scale.set(0.92, 0.96, 0.92);
    parentsBed.position.set(9.58, Y_2F + 0.02, 8.38);
    parentsBed.rotation.y = -Math.PI / 2;
    this.root.add(parentsBed);
    this.addStaticCollider(8.68, 10.48, Y_2F, Y_2F + 1.05, 7.62, 9.18, false);

    // Dresser flush against East wall (Lore Note #5 sits on top!)
    addBox(this.root, 0.58, 0.85, 1.24, walnutMat, 10.18, Y_2F + 0.425, 6.15);
    for (const dy of [0.18, 0.42, 0.66]) {
      addBox(this.root, 0.024, 0.18, 1.12, cedarMat, 9.88, Y_2F + dy, 6.15);
      addBox(this.root, 0.024, 0.03, 0.14, brassMat, 9.86, Y_2F + dy, 6.15);
    }
    this.addStaticCollider(9.86, 10.50, Y_2F, Y_2F + 0.9, 5.52, 6.78, false);

    // ==================== 3. NW FATHER'S STUDY (Blueprint 1B: x: 0..3.8, z: 4.60..9.4, LOCKED!) ====================
    // Study Desk flush against West wall (x = 0.52, z = 7.45, faces +X)
    const studyDesk = buildShizukaStudyDesk();
    studyDesk.scale.set(1.12, 1.0, 1.0);
    studyDesk.position.set(0.52, Y_2F, 7.45);
    studyDesk.rotation.y = Math.PI / 2;
    this.root.add(studyDesk);
    this.addStaticCollider(0.12, 0.92, Y_2F, Y_2F + 0.82, 6.72, 8.18, false);

    // Stocked Wooden Study Bookshelf flush against East-North wall (Blueprint 1B!)
    const studyShelf = buildSculptedBookshelfWithBooks({ width: 1.28, height: 2.02, depth: 0.38, woodHex: 0x6b482e });
    studyShelf.position.set(3.48, Y_2F, 8.55);
    studyShelf.rotation.y = -Math.PI / 2;
    this.root.add(studyShelf);
    this.addStaticCollider(3.24, 3.72, Y_2F, Y_2F + 2.15, 7.90, 9.20, true);

    // WALL SAFE (3-dial combination lock UI, code 0-7-1 -> Part 4!) mounted on North wall (z = 9.24, faces -Z!)
    const safeX = 2.25;
    const safeY = Y_2F + 1.38;
    const safeZ = 9.24;
    addBox(this.root, 0.46, 0.46, 0.18, safeMetal, safeX, safeY, safeZ);

    this.safeDoorPivot = new THREE.Group();
    this.safeDoorPivot.position.set(safeX - 0.22, safeY, safeZ - 0.09);
    addBox(this.safeDoorPivot, 0.44, 0.42, 0.04, safeMetal, 0.22, 0, -0.02);
    const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.03, 14), brassMat);
    dial.rotation.x = Math.PI / 2;
    dial.position.set(0.22, 0.02, -0.05);
    this.safeDoorPivot.add(dial);
    this.root.add(this.safeDoorPivot);

    const part4Vis = this.createPartVisual('#ffd54c');
    part4Vis.group.position.set(safeX, safeY - 0.08, safeZ - 0.06);
    part4Vis.group.visible = false;
    this.root.add(part4Vis.group);
    this.partAnchors.push({
      id: 'part_h2_safe',
      label: NAMES.parts.safePart,
      mesh: part4Vis.group,
      glowMat: part4Vis.glowMat,
      worldPos: new THREE.Vector3(safeX, safeY, safeZ - 0.22),
      collected: false,
      isAvailable: () => this.safeUnlocked,
    });

    this.propManager.registerProp({
      id: 'h2_study_safe',
      room: 'Locked Study',
      label: 'Study Wall Safe',
      kind: 'USE',
      object: this.safeDoorPivot,
      anchorOffset: new THREE.Vector3(0.22, 0, -0.08),
      radius: 2.0,
      promptOff: NAMES.prompts.openSafe,
      promptOn: 'Study Wall Safe (Unlocked)',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      persist: false,
      onActivate: () => {
        if (this.safeUnlocked) {
          return 'The wall safe is already unlocked.';
        }
        this.onOpenSafeLock?.();
        return 'Inspecting 3-dial combination lock...';
      },
    });
  }

  private buildHidingSpots(): void {
    // 8 indoor hiding spots (+ Garden Shed outdoors = 9 total!)
    // 1. Tatami Room Oshiire Closet
    this.propManager.registerHidingSpot({
      id: 'h2_hide_tea_closet',
      room: 'Tatami Tea Room',
      label: 'Tatami Oshiire Closet',
      prompt: 'Hide in Oshiire Closet',
      triggerPos: new THREE.Vector3(1.9, Y_1F + 1.0, 4.82),
      cameraPos: new THREE.Vector3(1.9, Y_1F + 1.15, 5.42),
      exitPos: new THREE.Vector3(1.9, Y_1F, 4.55),
      baseYaw: Math.PI,
      maskKind: 'slats',
      radius: 2.0,
    });

    // 2. Under Chabudai / Kotatsu Blanket
    this.propManager.registerHidingSpot({
      id: 'h2_hide_low_table',
      room: 'Tatami Tea Room',
      label: 'Under Low Tea Table',
      prompt: 'Hide Under Low Table Blanket',
      triggerPos: new THREE.Vector3(1.9, Y_1F + 0.45, 2.65),
      cameraPos: new THREE.Vector3(1.9, Y_1F + 0.32, 2.65),
      exitPos: new THREE.Vector3(1.9, Y_1F, 1.75),
      baseYaw: 0,
      maskKind: 'blanket',
      radius: 1.9,
    });

    // 3. Behind Living Room Front Curtains
    this.propManager.registerHidingSpot({
      id: 'h2_hide_curtains',
      room: 'Music Room',
      label: 'Behind Living Room Curtains',
      prompt: 'Hide Behind Curtains',
      triggerPos: new THREE.Vector3(9.15, Y_1F + 1.0, 0.58),
      cameraPos: new THREE.Vector3(9.15, Y_1F + 1.18, 0.22),
      exitPos: new THREE.Vector3(8.85, Y_1F, 0.95),
      baseYaw: 0,
      maskKind: 'curtain',
      radius: 2.0,
    });

    // 4. Crouch behind Living Room Cream Sofa
    this.propManager.registerHidingSpot({
      id: 'h2_hide_sofa',
      room: 'Music Room',
      label: 'Behind Living Room Sofa',
      prompt: 'Crouch Behind Sofa',
      triggerPos: new THREE.Vector3(7.15, Y_1F + 0.65, 2.75),
      cameraPos: new THREE.Vector3(6.48, Y_1F + 0.62, 1.75),
      exitPos: new THREE.Vector3(7.25, Y_1F, 3.05),
      baseYaw: Math.PI / 2,
      maskKind: 'blanket',
      radius: 2.0,
    });

    // 5. Shizuka's Pink Wardrobe
    this.propManager.registerHidingSpot({
      id: 'h2_hide_wardrobe',
      room: "Girl's Bedroom",
      label: 'Pink Wardrobe',
      prompt: 'Hide in Pink Wardrobe',
      triggerPos: new THREE.Vector3(7.05, Y_2F + 1.0, 3.88),
      cameraPos: new THREE.Vector3(7.66, Y_2F + 1.18, 3.88),
      exitPos: new THREE.Vector3(6.82, Y_2F, 3.88),
      baseYaw: -Math.PI / 2,
      maskKind: 'slats',
      radius: 2.0,
    });

    // 6. Parents' Bedroom Wooden Wardrobe
    this.propManager.registerHidingSpot({
      id: 'h2_hide_girl_closet',
      room: "Parents' Bedroom",
      label: "Parents' Wardrobe",
      prompt: "Hide in Parents' Wardrobe",
      triggerPos: new THREE.Vector3(7.25, Y_2F + 1.0, 5.65),
      cameraPos: new THREE.Vector3(7.25, Y_2F + 1.15, 5.04),
      exitPos: new THREE.Vector3(7.25, Y_2F, 5.88),
      baseYaw: 0,
      maskKind: 'slats',
      radius: 2.0,
    });

    // 7. Bathroom Ofuro Bathtub
    this.propManager.registerHidingSpot({
      id: 'h2_hide_bathtub',
      room: 'Bathroom',
      label: 'Bathtub',
      prompt: 'Hide in Bathtub',
      triggerPos: new THREE.Vector3(1.18, Y_1F + 0.72, 7.96),
      cameraPos: new THREE.Vector3(1.18, Y_1F + 0.56, 8.78),
      exitPos: new THREE.Vector3(1.42, Y_1F, 7.72),
      baseYaw: Math.PI,
      maskKind: 'tub',
      radius: 2.0,
    });

    // 8. Under-Stairs Storage (opening into Kitchen)
    this.propManager.registerHidingSpot({
      id: 'h2_hide_under_stairs',
      room: 'Kitchen',
      label: 'Under-Stairs Storage',
      prompt: 'Hide Under Stairs',
      triggerPos: new THREE.Vector3(6.36, Y_1F + 0.85, 6.9),
      cameraPos: new THREE.Vector3(5.68, Y_1F + 0.88, 6.9),
      exitPos: new THREE.Vector3(6.62, Y_1F, 6.9),
      baseYaw: Math.PI / 2,
      maskKind: 'slats',
      radius: 2.0,
    });
  }

  private buildCeilingLampsAndSwitches(): void {
    const lampDefs: Array<{
      id: string;
      label: string;
      x: number;
      y: number;
      z: number;
      floorY: number;
      color: number;
      dayInt: number;
      nightInt: number;
    }> = [
      { id: 'h2_lamp_genkan', label: 'Genkan Lamp', x: 4.94, y: Y_CEIL_1F - 0.14, z: 0.95, floorY: Y_GENKAN, color: 0xffe6b8, dayInt: 0.36, nightInt: 2.0 },
      { id: 'h2_lamp_hall', label: '1F Hall Lamp', x: 4.85, y: Y_CEIL_1F - 0.14, z: 3.3, floorY: Y_1F, color: 0xffe4b0, dayInt: 0.36, nightInt: 1.95 },
      { id: 'h2_lamp_music', label: 'Living Room Lamp', x: 8.35, y: Y_CEIL_1F - 0.16, z: 2.5, floorY: Y_1F, color: 0xfff0cc, dayInt: 0.44, nightInt: 2.3 },
      { id: 'h2_lamp_tea', label: 'Tatami Room Lamp', x: 1.9, y: Y_CEIL_1F - 0.16, z: 2.8, floorY: Y_1F, color: 0xffdfaa, dayInt: 0.4, nightInt: 2.15 },
      { id: 'h2_lamp_kitchen', label: 'Kitchen Lamp', x: 8.35, y: Y_CEIL_1F - 0.16, z: 7.2, floorY: Y_1F, color: 0xf4f8ff, dayInt: 0.44, nightInt: 2.3 },
      { id: 'h2_lamp_annex', label: 'Stair Hall Lamp', x: 4.4, y: Y_CEIL_1F - 0.16, z: 5.1, floorY: Y_1F, color: 0xffe8c2, dayInt: 0.34, nightInt: 1.85 },
      { id: 'h2_lamp_toilet', label: 'Toilet Lamp', x: 3.12, y: Y_CEIL_1F - 0.16, z: 6.56, floorY: Y_1F, color: 0xf4f9ff, dayInt: 0.34, nightInt: 1.8 },
      { id: 'h2_lamp_wash', label: 'Washroom Lamp', x: 3.68, y: Y_CEIL_1F - 0.16, z: 8.32, floorY: Y_1F, color: 0xeef7ff, dayInt: 0.38, nightInt: 2.0 },
      { id: 'h2_lamp_bath', label: 'Bathroom Lamp', x: 1.18, y: Y_CEIL_1F - 0.16, z: 7.55, floorY: Y_1F, color: 0xe5f5ff, dayInt: 0.38, nightInt: 2.0 },
      { id: 'h2_lamp_landing', label: '2F Landing Lamp', x: 4.85, y: Y_CEIL_2F - 0.16, z: 8.65, floorY: Y_2F, color: 0xffe4b0, dayInt: 0.36, nightInt: 1.95 },
      { id: 'h2_lamp_girl', label: "Shizuka's Room Lamp", x: 4.05, y: Y_CEIL_2F - 0.16, z: 3.0, floorY: Y_2F, color: 0xffe8d2, dayInt: 0.42, nightInt: 2.2 },
      { id: 'h2_lamp_parents', label: "Parents' Room Lamp", x: 8.35, y: Y_CEIL_2F - 0.16, z: 7.0, floorY: Y_2F, color: 0xffe0ad, dayInt: 0.4, nightInt: 2.1 },
      { id: 'h2_lamp_study', label: "Father's Study Lamp", x: 1.9, y: Y_CEIL_2F - 0.16, z: 7.0, floorY: Y_2F, color: 0xffefc4, dayInt: 0.4, nightInt: 2.1 },
    ];

    const lampMap = new Map<string, RoomLightAnchor>();
    for (const d of lampDefs) {
      const shadeMat = new THREE.MeshStandardMaterial({
        color: '#f4ebd8',
        roughness: 0.5,
        emissive: new THREE.Color(d.color),
        emissiveIntensity: 0.45,
      });
      const bulbMat = new THREE.MeshStandardMaterial({
        color: '#fffdf2',
        emissive: new THREE.Color(d.color),
        emissiveIntensity: 1.3,
      });
      const poolMat = new THREE.MeshBasicMaterial({
        map: this.radialPoolTex ?? undefined,
        color: d.color,
        transparent: true,
        opacity: 0.25,
        depthWrite: false,
      });

      const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.12, 12), shadeMat);
      shade.position.set(d.x, d.y, d.z);
      this.root.add(shade);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), bulbMat);
      bulb.position.set(d.x, d.y - 0.05, d.z);
      this.root.add(bulb);
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), poolMat);
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(d.x, d.floorY + 0.02, d.z);
      this.root.add(pool);

      const anchor: RoomLightAnchor = {
        id: d.id,
        label: d.label,
        pos: new THREE.Vector3(d.x, d.y - 0.25, d.z),
        color: d.color,
        dayIntensity: d.dayInt,
        nightIntensity: d.nightInt,
        distance: 8.5,
        isOn: true,
        bulbMat,
        shadeMat,
        poolMat,
      };
      this.roomLights.push(anchor);
      lampMap.set(d.id, anchor);
    }

    const plateMat = new THREE.MeshStandardMaterial({ color: '#ece9df', roughness: 0.55 });
    const rockerMat = new THREE.MeshStandardMaterial({ color: '#fbf9f2', roughness: 0.4 });
    for (const cfg of HOUSE2_WALL_SWITCH_CONFIGS) {
      const grp = new THREE.Group();
      const pos = new THREE.Vector3(cfg.position.x, cfg.position.y, cfg.position.z);
      const norm = new THREE.Vector3(cfg.normal.x, cfg.normal.y, cfg.normal.z).normalize();
      grp.position.copy(pos);
      grp.lookAt(pos.clone().add(norm));
      addBox(grp, 0.075, 0.12, 0.014, plateMat, 0, 0, 0);
      const rocker = addBox(grp, 0.036, 0.052, 0.018, rockerMat, 0, 0, 0.01);
      rocker.rotation.x = -0.18;
      this.root.add(grp);

      const lamp = lampMap.get(cfg.lampId);
      if (lamp) lamp.switchRocker = rocker;

      const dist = this.computeWallDistance(pos);
      const status: SwitchValidationStatus = dist <= 0.08 ? 'OK' : dist <= 0.2 ? 'SNAPPED' : 'FAILED';
      this.wallSwitches.push({
        id: cfg.id,
        roomId: cfg.roomId,
        wallId: cfg.wallId,
        lampId: cfg.lampId,
        label: cfg.label,
        floor: cfg.floor,
        worldPos: pos,
        normal: norm,
        plateObj: grp,
        rocker,
        validationStatus: status,
        wallDistM: dist,
      });

      this.propManager.registerProp({
        id: cfg.id,
        room: cfg.roomId,
        label: cfg.label,
        kind: 'TOGGLE',
        object: grp,
        radius: 1.9,
        promptOff: `Toggle ${cfg.label}`,
        promptOn: `Toggle ${cfg.label}`,
        sfxOn: 'light_switch',
        sfxOff: 'light_switch',
        noiseRadius: GAME_CONFIG.noiseRadii.lightSwitch,
        initialOpen: true,
        onActivate: (entry) => {
          if (this.powerOut) {
            return 'The breaker is tripped — restore power in the washroom first.';
          }
          if (lamp) {
            lamp.isOn = entry.isOpen;
            this.refreshLightMaterials();
            return lamp.isOn ? `${lamp.label} ON` : `${lamp.label} OFF`;
          }
          return undefined;
        },
      });
    }
  }

  private computeWallDistance(p: THREE.Vector3): number {
    let best = 999;
    for (let i = 0; i < this.wallBoxes.length; i++) {
      const b = this.wallBoxes[i];
      const dx = Math.max(b.minX - p.x, 0, p.x - b.maxX);
      const dy = Math.max(b.minY - p.y, 0, p.y - b.maxY);
      const dz = Math.max(b.minZ - p.z, 0, p.z - b.maxZ);
      const d = Math.hypot(dx, dy, dz);
      if (d < best) best = d;
    }
    return best;
  }

  private defineAuditMetadata(): void {
    this.floorRects.length = 0;
    this.floorRects.push(
      { id: '1f_main', floor: '1F', minX: 0.08, maxX: W_MAIN - 0.08, minZ: 0.08, maxZ: D_MAIN - 0.08 },
      { id: '2f_balcony', floor: '2F', minX: 0.14, maxX: X_2F_SHIZUKA_E - 0.12, minZ: 0.14, maxZ: Z_2F_BALCONY_N + 0.06 },
      { id: '2f_shizuka', floor: '2F', minX: 0.08, maxX: X_2F_SHIZUKA_E - 0.08, minZ: Z_2F_BALCONY_N, maxZ: Z_2F_SHIZUKA_N },
      { id: '2f_north', floor: '2F', minX: 0.08, maxX: W_MAIN - 0.08, minZ: Z_2F_SHIZUKA_N, maxZ: D_MAIN - 0.08 }
    );

    this.roomAuditDefs.length = 0;
    this.roomAuditDefs.push(
      { id: 'genkan', name: NAMES.rooms.genkan, floor: '1F', anchor: { x: 5.05, z: 1.0 }, bounds: { minX: X_TATAMI_E + 0.06, maxX: X_HALL_E - 0.06, minZ: 0.08, maxZ: Z_GENKAN } },
      { id: 'hall_1f', name: NAMES.rooms.hall_1f, floor: '1F', anchor: { x: 4.9, z: 3.4 }, bounds: { minX: X_TATAMI_E + 0.06, maxX: X_HALL_E - 0.06, minZ: Z_GENKAN, maxZ: Z_TATAMI_N } },
      { id: 'tea_room', name: NAMES.rooms.teaRoom, floor: '1F', anchor: { x: 2.9, z: 3.3 }, bounds: { minX: 0.08, maxX: X_TATAMI_E - 0.06, minZ: 0.08, maxZ: Z_TATAMI_N - 0.06 } },
      { id: 'music_room', name: NAMES.rooms.musicRoom, floor: '1F', anchor: { x: 8.45, z: 3.85 }, bounds: { minX: X_HALL_E + 0.06, maxX: W_MAIN - 0.08, minZ: 0.08, maxZ: Z_LIVING_KITCHEN - 0.06 } },
      { id: 'dining_kitchen', name: NAMES.rooms.diningKitchen, floor: '1F', anchor: { x: 7.25, z: 6.85 }, bounds: { minX: X_HALL_E + 0.06, maxX: W_MAIN - 0.08, minZ: Z_LIVING_KITCHEN + 0.06, maxZ: D_MAIN - 0.08 } },
      { id: 'toilet', name: NAMES.rooms.toilet, floor: '1F', anchor: { x: 3.38, z: 6.42 }, bounds: { minX: X_BATH_WASH + 0.06, maxX: X_TOILET_E - 0.06, minZ: Z_TATAMI_N + 0.06, maxZ: Z_TOILET_N - 0.06 } },
      { id: 'washroom', name: NAMES.rooms.wash, floor: '1F', anchor: { x: 3.72, z: 8.05 }, bounds: { minX: X_BATH_WASH + 0.06, maxX: X_WASH_E - 0.06, minZ: Z_TOILET_N + 0.06, maxZ: D_MAIN - 0.08 } },
      { id: 'bathroom', name: NAMES.rooms.bath, floor: '1F', anchor: { x: 1.52, z: 7.52 }, bounds: { minX: 0.08, maxX: X_BATH_WASH - 0.06, minZ: Z_TATAMI_N + 0.06, maxZ: D_MAIN - 0.08 } },
      { id: 'landing_2f', name: NAMES.rooms.landing2F, floor: '2F', anchor: { x: 4.45, z: 8.65 }, bounds: { minX: X_2F_STUDY_E + 0.06, maxX: X_2F_PARENTS_W - 0.06, minZ: Z_2F_SHIZUKA_N + 0.06, maxZ: D_MAIN - 0.08 } },
      { id: 'girl_bedroom', name: NAMES.rooms.girlBedroom, floor: '2F', anchor: { x: 4.4, z: 3.2 }, bounds: { minX: 0.08, maxX: X_2F_SHIZUKA_E - 0.08, minZ: Z_2F_BALCONY_N + 0.06, maxZ: Z_2F_SHIZUKA_N - 0.06 } },
      { id: 'balcony', name: NAMES.rooms.balcony, floor: '2F', anchor: { x: 5.5, z: 0.72 }, bounds: { minX: 0.14, maxX: X_2F_SHIZUKA_E - 0.12, minZ: 0.14, maxZ: Z_2F_BALCONY_N - 0.06 } },
      { id: 'parents_bedroom', name: NAMES.rooms.parentsBedroom, floor: '2F', anchor: { x: 7.5, z: 7.8 }, bounds: { minX: X_2F_PARENTS_W + 0.06, maxX: W_MAIN - 0.08, minZ: Z_2F_SHIZUKA_N + 0.06, maxZ: D_MAIN - 0.08 } },
      { id: 'locked_study', name: NAMES.rooms.lockedStudy, floor: '2F', anchor: { x: 2.1, z: 7.1 }, bounds: { minX: 0.08, maxX: X_2F_STUDY_E - 0.06, minZ: Z_2F_SHIZUKA_N + 0.06, maxZ: D_MAIN - 0.08 } }
    );

    this.doorAuditDefs.length = 0;
    this.doorAuditDefs.push(
      { id: 'd_hall_tatami', name: 'Hall -> Tatami Room (Fusuma)', floor: '1F', axis: 'z', fixedCoord: X_TATAMI_E, spanStart: 2.35, spanEnd: 4.25 },
      { id: 'd_hall_music', name: 'Hall -> Living Room', floor: '1F', axis: 'z', fixedCoord: X_HALL_E, spanStart: 3.45, spanEnd: 4.70 },
      { id: 'd_living_kitchen', name: 'Living -> Kitchen (Fusuma)', floor: '1F', axis: 'x', fixedCoord: Z_LIVING_KITCHEN, spanStart: 6.85, spanEnd: 8.65 },
      { id: 'd_hall_toilet', name: 'North Hall -> Separate Toilet', floor: '1F', axis: 'z', fixedCoord: X_TOILET_E, spanStart: 6.02, spanEnd: 7.08 },
      { id: 'd_hall_wash', name: 'North Hall -> Washroom', floor: '1F', axis: 'x', fixedCoord: Z_TOILET_N, spanStart: 3.88, spanEnd: 4.94 },
      { id: 'd_wash_bath', name: 'Washroom -> Bathroom', floor: '1F', axis: 'z', fixedCoord: X_BATH_WASH, spanStart: 7.48, spanEnd: 8.56 },
      { id: 'd_2f_girl', name: "2F Hall -> Shizuka's Bedroom", floor: '2F', axis: 'x', fixedCoord: Z_2F_SHIZUKA_N, spanStart: 3.86, spanEnd: 4.96 },
      { id: 'd_2f_balcony', name: "Shizuka's Room -> Balcony", floor: '2F', axis: 'x', fixedCoord: Z_2F_BALCONY_N, spanStart: 5.0, spanEnd: 7.0 },
      { id: 'd_2f_study', name: "2F Hall -> Father's Study", floor: '2F', axis: 'z', fixedCoord: X_2F_STUDY_E, spanStart: 6.45, spanEnd: 7.65 },
      { id: 'd_2f_parents', name: "2F Landing -> Parents' Bedroom", floor: '2F', axis: 'z', fixedCoord: X_2F_PARENTS_W, spanStart: 8.05, spanEnd: 9.25 }
    );
  }

  /**
   * Comfortably widens Shizuka's House rooms horizontally by H2_SCALE_XZ (1.14x) while preserving
   * ceiling height (1.0x), flush wall switches, door clearances, and accurate collision/nav alignment.
   */
  private applyComfortRoomScale(): void {
    const s = H2_SCALE_XZ;
    if (Math.abs(s - 1) < 1e-4) return;

    this.root.scale.set(s, 1.0, s);
    this.root.updateMatrixWorld(true);

    // Deduplicate collider boxes because wallBoxes and sightBlockers share object refs with staticColliders
    const scaledBoxes = new Set<ColliderBox>();
    const scaleBox = (b: ColliderBox) => {
      if (scaledBoxes.has(b)) return;
      scaledBoxes.add(b);
      b.minX *= s;
      b.maxX *= s;
      b.minZ *= s;
      b.maxZ *= s;
    };
    for (const b of this.staticColliders) scaleBox(b);
    for (const d of this.dynamicDoorColliders) scaleBox(d.box);
    for (const b of this.wallBoxes) scaleBox(b);
    for (const b of this.sightBlockers) scaleBox(b);

    for (const door of this.doors) {
      door.center.x *= s;
      door.center.z *= s;
    }
    for (const p of this.partAnchors) {
      p.worldPos.x *= s;
      p.worldPos.z *= s;
    }
    for (const l of this.roomLights) {
      l.pos.x *= s;
      l.pos.z *= s;
      l.distance *= s;
    }
    for (const sw of this.wallSwitches) {
      sw.worldPos.x *= s;
      sw.worldPos.z *= s;
    }
    for (const hs of this.propManager.hidingSpots) {
      hs.triggerPos.x *= s;
      hs.triggerPos.z *= s;
      hs.cameraPos.x *= s;
      hs.cameraPos.z *= s;
      hs.exitPos.x *= s;
      hs.exitPos.z *= s;
    }
    for (const pr of this.propManager.props) {
      if (pr.anchorOffset) {
        pr.anchorOffset.x *= s;
        pr.anchorOffset.z *= s;
      }
    }
    for (const k of this.pianoKeyMeshes) {
      k.pos.x *= s;
      k.pos.z *= s;
    }
    for (const fr of this.floorRects) {
      fr.minX *= s;
      fr.maxX *= s;
      fr.minZ *= s;
      fr.maxZ *= s;
    }
    for (const r of this.roomAuditDefs) {
      r.anchor.x *= s;
      r.anchor.z *= s;
      r.bounds.minX *= s;
      r.bounds.maxX *= s;
      r.bounds.minZ *= s;
      r.bounds.maxZ *= s;
    }
    for (const d of this.doorAuditDefs) {
      d.fixedCoord *= s;
      d.spanStart *= s;
      d.spanEnd *= s;
    }
  }

  private rebuildNavGrid(): void {
    this.navGrid = new BuildingNavGrid({
      cellSize: 0.1,
      bounds: { minX: 0.0, maxX: W_MAIN * H2_SCALE_XZ, minZ: 0.0, maxZ: D_MAIN * H2_SCALE_XZ },
      floorRects: this.floorRects,
      staticColliders: this.staticColliders,
      stairLink: {
        bottom: { x: 5.52 * H2_SCALE_XZ, z: 4.30 * H2_SCALE_XZ },
        top: { x: 5.52 * H2_SCALE_XZ, z: 8.35 * H2_SCALE_XZ },
        width: (STAIR_MAX_X - STAIR_MIN_X) * H2_SCALE_XZ,
      },
      y1F: Y_1F,
      y2F: Y_2F,
    });
  }

  // ============================================================================
  // POWER EVENT & PUZZLE PUBLIC CONTROLS
  // ============================================================================
  public isPowerOut(): boolean {
    return this.powerOut;
  }

  public tripBreaker(silent = false): void {
    if (this.powerOut) return;
    this.powerOut = true;
    this.breakerLeverMesh.position.y = -0.05;
    this.breakerLedMat.color.set('#e04848');
    this.breakerLedMat.emissive.set('#e04848');
    this.breakerLedMat.emissiveIntensity = 1.4;
    this.refreshLightMaterials();
    this.applySceneLighting();
    if (!silent) {
      audioEngine.playSfx('breaker_trip', undefined, 0.98, 0);
      this.onToast?.(NAMES.toasts.powerOutage);
    }
    this.onBreakerChanged?.(true);
  }

  public restoreBreaker(silent = false): void {
    this.powerOut = false;
    this.breakerLeverMesh.position.y = 0.04;
    this.breakerLedMat.color.set('#48e882');
    this.breakerLedMat.emissive.set('#48e882');
    this.breakerLedMat.emissiveIntensity = 1.2;
    this.refreshLightMaterials();
    this.applySceneLighting();
    if (!silent) {
      audioEngine.playSfx(
        'breaker_restore',
        { x: X_WASH_E - 0.12, y: Y_1F + 1.32, z: 8.22 },
        0.95,
        GAME_CONFIG.noiseRadii.breakerRestore
      );
    }
    this.onBreakerChanged?.(false);
  }

  public unlockWallSafe(silent = false): void {
    if (this.safeUnlocked) return;
    this.safeUnlocked = true;
    this.syncPartVisibility();
    if (!silent) {
      audioEngine.playSfx('safe_unlock', { x: 2.25, y: Y_2F + 1.38, z: 9.15 }, 0.95, GAME_CONFIG.noiseRadii.normal);
      this.onToast?.(NAMES.toasts.safeUnlocked);
    }
  }

  public isWallSafeUnlocked(): boolean {
    return this.safeUnlocked;
  }

  private syncPartVisibility(): void {
    for (const p of this.partAnchors) {
      p.mesh.visible = !p.collected && p.isAvailable();
    }
  }

  public setCollectedPartIds(ids: ReadonlySet<string>): void {
    for (const p of this.partAnchors) {
      p.collected = ids.has(p.id);
    }
    this.syncPartVisibility();
  }

  public setCollectedNoteIds(ids: ReadonlySet<string>): void {
    this.loreNotes.setCollectedIds(new Set(ids));
  }

  public setCallbacks(opts: {
    onCollectPart?: (partId: string, label: string) => void;
    onCollectNote?: (noteId: string) => void;
    onOpenSafeLock?: () => void;
    onBreakerChanged?: (isPowerOut: boolean) => void;
    onRequestExit?: (kind: House2ExitKind) => void;
    onPianoKeyPlayed?: (noteIndex: number, pos: THREE.Vector3) => void;
    onToast?: (msg: string) => void;
  }): void {
    this.onCollectPart = opts.onCollectPart;
    this.onCollectNote = opts.onCollectNote;
    this.onOpenSafeLock = opts.onOpenSafeLock;
    this.onBreakerChanged = opts.onBreakerChanged;
    this.onRequestExit = opts.onRequestExit;
    this.onPianoKeyPlayed = opts.onPianoKeyPlayed;
    this.onToast = opts.onToast;
  }

  // ============================================================================
  // NAVIGATION, COLLISION, FLOORS, SURFACES & INTERACTABLES
  // ============================================================================
  public getSpawnPoint(entry: House2ExitKind = 'front'): { x: number; y: number; z: number; yaw: number } {
    if (entry === 'back') {
      return { x: (W_MAIN - 0.65) * H2_SCALE_XZ, y: Y_1F, z: 6.35 * H2_SCALE_XZ, yaw: Math.PI * 0.5 };
    }
    if (entry === 'engawa') {
      return { x: 0.68 * H2_SCALE_XZ, y: Y_1F, z: 2.7 * H2_SCALE_XZ, yaw: -Math.PI * 0.5 };
    }
    return { x: 4.94 * H2_SCALE_XZ, y: Y_GENKAN, z: 0.95 * H2_SCALE_XZ, yaw: Math.PI };
  }

  public consumeCollidersDirty(): boolean {
    if (!this.collidersDirty) return false;
    this.collidersDirty = false;
    return true;
  }

  public getColliders(): ColliderBox[] {
    const activeDyn = this.dynamicDoorColliders.filter((d) => d.enabled).map((d) => d.box);
    return activeDyn.length > 0 ? [...this.staticColliders, ...activeDyn] : this.staticColliders;
  }

  public getSightBlockers(): ColliderBox[] {
    return this.sightBlockers;
  }

  public getFloorHeight(worldX: number, currentY: number, worldZ: number): number {
    const x = worldX / H2_SCALE_XZ;
    const z = worldZ / H2_SCALE_XZ;
    // 2F Front Balcony
    if (z <= Z_2F_BALCONY_N + 0.05 && x >= 0.0 && x <= X_2F_SHIZUKA_E + 0.05 && currentY > 2.2) {
      return Y_2F;
    }

    // Staircase ramp climbing North (+Z) in [STAIR_MIN_X..STAIR_MAX_X, STAIR_START_Z..STAIR_END_Z]
    if (x >= STAIR_MIN_X - 0.08 && x <= STAIR_MAX_X + 0.08 && z >= STAIR_START_Z - 0.15 && z <= STAIR_END_Z + 0.15) {
      const u = THREE.MathUtils.clamp((z - STAIR_START_Z) / (STAIR_END_Z - STAIR_START_Z), 0, 1);
      const stairY = THREE.MathUtils.lerp(Y_1F, Y_2F, u);
      if (currentY <= stairY + 0.55 && currentY >= stairY - 0.65) {
        return stairY;
      }
      if (u < 0.25 && currentY < 1.2) return stairY;
      if (u > 0.75 && currentY > 2.4) return stairY;
    }

    if (currentY > 2.15) {
      return Y_2F;
    }
    if (x >= X_TATAMI_E && x <= X_HALL_E && z < Z_GENKAN) {
      return Y_GENKAN;
    }
    return Y_1F;
  }

  public getSurfaceAt(worldX: number, y: number, worldZ: number): SurfaceTag {
    const x = worldX / H2_SCALE_XZ;
    const z = worldZ / H2_SCALE_XZ;
    if (y > 2.2) {
      if (z < Z_2F_BALCONY_N) return 'tile';
      return 'wood';
    }
    if (x >= X_TATAMI_E && x <= X_HALL_E && z < Z_GENKAN) return 'tile';
    if (x >= X_TOILET_E && x < X_WASH_E && z >= Z_TATAMI_N && z < Z_TOILET_N) return 'wood';
    if (x < X_WASH_E && z >= Z_TATAMI_N) return 'tile';
    if (x < X_TATAMI_E && z < Z_TATAMI_N) return 'tatami';
    return 'wood';
  }

  public openDoorNearForCreature(pos: { x: number; y: number; z: number }, radius = 1.65): boolean {
    for (const door of this.doors) {
      if (door.locked) continue;
      const dist = Math.hypot(door.center.x - pos.x, door.center.y - pos.y, door.center.z - pos.z);
      if (door.target < 0.5 && dist <= radius) {
        const entry = this.propManager.propMap.get(door.id);
        if (entry && !entry.isOpen && !entry.locked) {
          this.propManager.triggerProp(door.id);
          return true;
        }
      }
    }
    return false;
  }

  public setRedAlert(alert01: number): void {
    this.redAlert01 = THREE.MathUtils.clamp(alert01, 0, 1);
  }

  public getCreaturePropWorldHooks(): CreaturePropWorldHooks {
    return {
      getMesses: (): CreatureMessItem[] => {
        const out: CreatureMessItem[] = this.propManager.getMessesForCreature();
        for (const door of this.doors) {
          if (door.target > 0.5) {
            out.push({
              id: door.id,
              kind: 'open_door',
              pos: { x: door.center.x, y: door.center.y, z: door.center.z },
              priority: 1.1,
            });
          }
        }
        return out;
      },
      tidyMessNear: (pos, radius) => {
        let tidied = this.propManager.tidyMessNearForCreature(pos, radius);
        for (const door of this.doors) {
          if (door.target > 0.5) {
            const d = Math.hypot(door.center.x - pos.x, door.center.z - pos.z);
            const dy = Math.abs(door.center.y - pos.y);
            if (d <= radius && dy <= 1.7) {
              door.target = 0;
              if (door.colliderIdx !== undefined) {
                this.dynamicDoorColliders[door.colliderIdx].enabled = true;
                this.collidersDirty = true;
              }
              const entry = this.propManager.propMap.get(door.id);
              if (entry) {
                entry.isOpen = false;
                entry.animTarget = 0;
              }
              tidied = true;
            }
          }
        }
        return tidied;
      },
      closeDoorBehind: (pos, prevPos, radius) => {
        let closedAny = false;
        const moveX = pos.x - prevPos.x;
        const moveZ = pos.z - prevPos.z;
        for (const door of this.doors) {
          if (door.target < 0.5) continue;
          const dx = door.center.x - pos.x;
          const dz = door.center.z - pos.z;
          const dist = Math.hypot(dx, dz);
          const dy = Math.abs(door.center.y - pos.y);
          const behindDot = dx * moveX + dz * moveZ;
          if (dy <= 1.7 && dist >= 0.65 && dist <= radius && behindDot <= 0.05) {
            door.target = 0;
            if (door.colliderIdx !== undefined) {
              this.dynamicDoorColliders[door.colliderIdx].enabled = true;
              this.collidersDirty = true;
            }
            const entry = this.propManager.propMap.get(door.id);
            if (entry) {
              entry.isOpen = false;
              entry.animTarget = 0;
            }
            closedAny = true;
          }
        }
        return closedAny;
      },
      lockDoorBehind: (pos, prevPos, radius, holdSec = 2.4) => {
        let lockedAny = false;
        const moveX = pos.x - prevPos.x;
        const moveZ = pos.z - prevPos.z;
        for (const door of this.doors) {
          const dx = door.center.x - pos.x;
          const dz = door.center.z - pos.z;
          const dist = Math.hypot(dx, dz);
          const dy = Math.abs(door.center.y - pos.y);
          const behindDot = dx * moveX + dz * moveZ;
          if (dy <= 1.7 && dist >= 0.7 && dist <= radius && behindDot <= 0.05) {
            const entry = this.propManager.propMap.get(door.id);
            if (entry && !entry.creatureBolted && !entry.locked) {
              door.target = 0;
              if (door.colliderIdx !== undefined) {
                this.dynamicDoorColliders[door.colliderIdx].enabled = true;
                this.collidersDirty = true;
              }
              entry.isOpen = false;
              entry.animTarget = 0;
              entry.creatureBolted = true;
              entry.holdDurationSec = holdSec;
              lockedAny = true;
            }
          }
        }
        return lockedAny;
      },
    };
  }

  public getAllInteractables(): Interactable[] {
    const out: Interactable[] = [];
    const range = Math.max(GAME_CONFIG.interaction.maxRange, 2.2);

    // 1. Three House 2 Exits: Front Genkan Door, Locked East Kitchen Back Door (Garden Key), West Tatami Garden Door
    out.push({
      id: 'h2_exit_front',
      label: 'Exit to Front Garden',
      range,
      position: new THREE.Vector3(4.94 * H2_SCALE_XZ, Y_GENKAN + 1.1, 0.22 * H2_SCALE_XZ),
      onInteract: () => {
        audioEngine.playSfx('door_hinge', { x: 4.94 * H2_SCALE_XZ, y: 1.1, z: 0.2 * H2_SCALE_XZ }, 0.85, GAME_CONFIG.noiseRadii.hingeDoor);
        this.onRequestExit?.('front');
        return 'Stepping out into the front garden...';
      },
    });

    const backUnlocked = this.propManager.isUnlocked('h2_exit_back') || this.propManager.hasKey('garden_key');
    out.push({
      id: 'h2_exit_back',
      label: backUnlocked ? 'Exit Kitchen Back Door to Garden' : 'Back Door (Locked — Needs Garden Key)',
      range,
      position: new THREE.Vector3((W_MAIN - 0.22) * H2_SCALE_XZ, Y_1F + 1.05, 6.35 * H2_SCALE_XZ),
      onInteract: () => {
        if (!this.propManager.isUnlocked('h2_exit_back')) {
          if (this.propManager.hasKey('garden_key')) {
            this.propManager.unlockProp('h2_exit_back');
            audioEngine.playSfx('unlock_click', { x: (W_MAIN - 0.22) * H2_SCALE_XZ, y: Y_1F + 1.05, z: 6.35 * H2_SCALE_XZ }, 0.95, GAME_CONFIG.noiseRadii.gentle);
            this.onRequestExit?.('back');
            return 'Unlocked the Kitchen Back Door with the Garden Key!';
          }
          audioEngine.playSfx('door_locked', { x: (W_MAIN - 0.22) * H2_SCALE_XZ, y: Y_1F + 1.05, z: 6.35 * H2_SCALE_XZ }, 0.9, GAME_CONFIG.noiseRadii.gentle);
          return 'Back Door is locked — needs the Garden Key.';
        }
        audioEngine.playSfx('door_hinge', { x: (W_MAIN - 0.22) * H2_SCALE_XZ, y: Y_1F + 1.05, z: 6.35 * H2_SCALE_XZ }, 0.85, GAME_CONFIG.noiseRadii.hingeDoor);
        this.onRequestExit?.('back');
        return 'Slipping out the Kitchen Back Door...';
      },
    });

    out.push({
      id: 'h2_exit_engawa',
      label: 'Exit Tatami Glass Door to Side Garden',
      range,
      position: new THREE.Vector3(0.22 * H2_SCALE_XZ, Y_1F + 1.05, 2.7 * H2_SCALE_XZ),
      onInteract: () => {
        audioEngine.playSfx('door_slide', { x: 0.22 * H2_SCALE_XZ, y: Y_1F + 1.05, z: 2.7 * H2_SCALE_XZ }, 0.85, GAME_CONFIG.noiseRadii.slidingDoor);
        this.onRequestExit?.('engawa');
        return 'Sliding open the garden glass door...';
      },
    });

    // 2. Collectible Relay Parts
    for (const part of this.partAnchors) {
      if (part.collected || !part.isAvailable()) continue;
      out.push({
        id: `collect_${part.id}`,
        label: `Take ${part.label}`,
        range,
        position: part.worldPos.clone(),
        targetObject: part.mesh,
        onInteract: () => {
          part.collected = true;
          part.mesh.visible = false;
          this.onCollectPart?.(part.id, part.label);
          return `Collected ${part.label}!`;
        },
      });
    }

    // 3. House 2 Lore Notes (5 collectible notes)
    this.loreNotes.appendInteractables(out, (noteId) => {
      this.onCollectNote?.(noteId);
    });

    // 4. Unified PropInteractionManager entries
    this.propManager.collectInteractables(out);

    return out;
  }

  public getInteractableSummary(): InteractableSummary {
    return this.propManager.getRoomInteractableSummary();
  }

  public validateWallSwitches(): SwitchValidationResult[] {
    return this.wallSwitches.map((sw) => ({
      id: sw.id,
      roomId: sw.roomId,
      wallId: sw.wallId,
      label: sw.label,
      status: sw.validationStatus,
      wallDistM: Number(sw.wallDistM.toFixed(4)),
      position: { x: sw.worldPos.x, y: sw.worldPos.y, z: sw.worldPos.z },
      normal: { x: sw.normal.x, y: sw.normal.y, z: sw.normal.z },
    }));
  }

  public auditLayout(): NavAuditReport {
    return this.navGrid.auditLayout(
      { floor: '1F', x: 4.94 * H2_SCALE_XZ, z: 0.95 * H2_SCALE_XZ },
      this.roomAuditDefs,
      this.doorAuditDefs
    );
  }

  public getRoomAuditDefs(): RoomAuditDef[] {
    return this.roomAuditDefs;
  }

  public setWalkableGridVisible(visible: boolean): void {
    this.navOverlayVisible = visible;
    if (visible && !this.navOverlayMesh) {
      this.navOverlayMesh = this.navGrid.createDebugOverlayMesh(0.9);
      this.scene.add(this.navOverlayMesh);
    }
    if (this.navOverlayMesh) {
      this.navOverlayMesh.visible = visible;
    }
  }

  public isWalkableGridVisible(): boolean {
    return this.navOverlayVisible;
  }

  // ============================================================================
  // LIGHTING, TIME OF DAY & PER-FRAME UPDATE
  // ============================================================================
  private refreshLightMaterials(): void {
    for (const l of this.roomLights) {
      const lit = !this.powerOut && l.isOn;
      l.bulbMat.emissiveIntensity = lit ? 1.35 : 0.0;
      l.shadeMat.emissiveIntensity = lit ? 0.45 : 0.0;
      l.poolMat.opacity = lit ? (this.timeOfDay === 'day' ? 0.22 : 0.34) : 0.0;
      if (l.switchRocker) {
        l.switchRocker.rotation.x = l.isOn ? -0.18 : 0.18;
      }
    }
  }

  private applySceneLighting(): void {
    const isDay = this.timeOfDay === 'day';
    const isDusk = this.timeOfDay === 'dusk';
    const preset = this.exteriorVista.setTimeOfDay(this.timeOfDay);

    if (this.powerOut) {
      this.hemiLight.color.setHex(preset.hemiSky);
      this.hemiLight.groundColor.setHex(0x3a322c);
      this.hemiLight.intensity = isDay ? 0.56 : isDusk ? 0.24 : 0.12;
      this.ambientLight.color.setHex(preset.ambientHex);
      this.ambientLight.intensity = isDay ? 0.24 : isDusk ? 0.1 : 0.06;
      this.sunLight.color.setHex(preset.sunHex);
      this.sunLight.intensity = isDay ? 0.45 : isDusk ? 0.18 : 0.06;
      this.scene.background = new THREE.Color(preset.bgHex);
      (this.scene.fog as THREE.Fog).color.setHex(preset.fogHex);
    } else {
      this.hemiLight.color.setHex(preset.hemiSky);
      this.hemiLight.groundColor.setHex(preset.hemiGround);
      this.hemiLight.intensity = preset.hemiIntensity;
      this.ambientLight.color.setHex(preset.ambientHex);
      this.ambientLight.intensity = preset.ambientIntensity;
      this.sunLight.color.setHex(preset.sunHex);
      this.sunLight.intensity = preset.sunIntensity;
      this.sunLight.position.set(preset.sunPos[0], preset.sunPos[1], preset.sunPos[2]);
      this.scene.background = new THREE.Color(preset.bgHex);
      const fog = this.scene.fog as THREE.Fog;
      fog.color.setHex(preset.fogHex);
      fog.near = preset.fogNear;
      fog.far = preset.fogFar;
    }

    const winColor = isDay ? '#d8eef8' : isDusk ? '#f0a672' : '#1a2740';
    const winOpacity = isDay ? (this.powerOut ? 0.72 : 0.58) : isDusk ? 0.52 : 0.32;
    for (const wm of this.windowGlowMats) {
      wm.color.set(winColor);
      wm.opacity = winOpacity;
    }

    // Show golden anime window sunbeams only during daytime when power is on
    const showSunbeams = isDay && !this.powerOut;
    this.root.traverse((obj) => {
      if (obj.name === 'anime_window_sunbeam') {
        obj.visible = showSunbeams;
      }
    });
  }

  public setTimeOfDay(phase: TimeOfDayPhase): void {
    this.timeOfDay = phase;
    this.refreshLightMaterials();
    this.applySceneLighting();
  }

  public setQuality(q: QualityPreset): void {
    this.quality = q;
    void this.quality;
  }

  public setCutaway(enabled: boolean): void {
    this.cutaway = enabled;
    this.ceil1Group.visible = !enabled;
    this.ceil2Group.visible = !enabled;
  }

  public getActivePointLightCount(): number {
    return this.activePointLightCount;
  }

  public update(dt: number, elapsed: number, playerPos: THREE.Vector3): void {
    this.propManager.update(dt, elapsed, playerPos, false);
    this.loreNotes.update(elapsed);

    if (this.safeUnlocked && this.safeDoorLerp < 1) {
      this.safeDoorLerp = Math.min(1, this.safeDoorLerp + dt * 3.5);
      this.safeDoorPivot.rotation.y = -this.safeDoorLerp * 1.65;
    }

    if (this.hamsterWheelPivot) {
      this.hamsterWheelPivot.rotation.z = -elapsed * 5.2;
    }
    if (this.hamsterBodyGroup) {
      this.hamsterBodyGroup.position.y = 0.102 + Math.abs(Math.sin(elapsed * 14.0)) * 0.014;
      this.hamsterBodyGroup.rotation.z = Math.sin(elapsed * 14.0) * 0.12;
    }

    for (let i = 0; i < this.pianoKeyMeshes.length; i++) {
      const k = this.pianoKeyMeshes[i];
      if (k.pressLerp > 0) {
        k.pressLerp = Math.max(0, k.pressLerp - dt * 5.2);
        k.mesh.position.y = k.baseY - k.pressLerp * 0.016;
      }
    }

    for (const p of this.partAnchors) {
      if (!p.mesh.visible) continue;
      p.mesh.rotation.y = elapsed * 1.8;
      p.glowMat.emissiveIntensity = 0.7 + Math.sin(elapsed * 4.2) * 0.35;
    }

    if (this.powerOut) {
      for (const pl of this.pointLights) pl.intensity = 0;
      this.activePointLightCount = 0;
      return;
    }

    const litLamps = this.roomLights
      .filter((l) => l.isOn)
      .map((l) => ({ l, d: l.pos.distanceToSquared(playerPos) }))
      .sort((a, b) => a.d - b.d);

    let active = 0;
    for (let i = 0; i < this.pointLights.length; i++) {
      const pl = this.pointLights[i];
      const pick = litLamps[i];
      if (pick) {
        pl.position.copy(pick.l.pos);
        if (this.redAlert01 > 0.02) {
          pl.color.setHex(pick.l.color).lerp(new THREE.Color('#ff1c2c'), Math.min(0.92, this.redAlert01));
          pl.intensity =
            (this.timeOfDay === 'day' ? pick.l.dayIntensity : pick.l.nightIntensity) *
            (1 + this.redAlert01 * 0.65);
        } else {
          pl.color.setHex(pick.l.color);
          pl.intensity = this.timeOfDay === 'day' ? pick.l.dayIntensity : pick.l.nightIntensity;
        }
        pl.distance = pick.l.distance;
        active++;
      } else {
        pl.intensity = 0;
      }
    }
    this.activePointLightCount = active;
  }

  public dispose(): void {
    this.radialPoolTex?.dispose();
    this.exteriorVista?.dispose();
    this.tex.dispose();
    this.gardenTex.dispose();
    this.loreNotes.dispose();
  }
}
