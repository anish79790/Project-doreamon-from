import * as THREE from 'three';
import { ColliderBox } from '../config';
import { QualityPreset } from '../main';
import {
  GAME_CONFIG,
  HOUSE3_WALL_SWITCH_CONFIGS,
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
import { House3LoreNotesPropSet } from '../../story/loreNoteProps';
import {
  buildSculptedBathDuckboard,
  buildSculptedBathWashArea,
  buildSculptedOfuroBathtub,
  buildSculptedRetroFridge,
  buildSculptedToilet,
  buildSculptedToiletAccessories,
  buildSculptedWashroomVanity,
} from '../nobitaHouse/detailedProps';
import { NobitaTextureLibrary } from '../nobitaHouse/textures';
import { CornerStoreTextureSet, createCornerStoreTextures } from './cornerStoreTextures';
import { InteriorExteriorVista, buildRecessedWindow } from '../shared/interiorExteriorVista';
import {
  buildDetailedBlueTileMaterial,
  buildDetailedCashRegister,
  buildDetailedDrinksFridge,
  buildDetailedFreezerChest,
  buildDetailedKitchenCounter,
  buildDetailedStoreGondola,
  buildMangaArtistDesk,
  buildOliveGreenSofa,
  buildPaneledWardrobe,
  buildPrincessPinkBed,
  buildSculptedBookshelfWithBooks,
  buildSculptedBunkBed,
  buildSculptedButsudanAltar,
  buildSculptedDiningSet,
  buildSculptedFutonSet,
  buildSculptedKaraokeRig,
  buildSculptedKotatsu,
  buildSculptedStoreCounter,
  buildSlattedDeliveryCrate,
} from '../shared/detailedHouseProps';
import {
  addDoorFrameTrim,
  addWallTrimRuns,
  applyAnimeCelShadingToSubtree,
} from '../shared/animeCelShading';

// ============================================================================
// Canonical Floorplan Constants for House 3 — Takeshi Goda's Home (house3_store)
// Rebuilt room-by-room to match Blueprint 2A (1F) & Blueprint 2B (2F) + Attic 3F:
// Footprint: W_STORE = 11.2 m (West x=0 -> East x=11.2) x D_STORE = 10.4 m (South z=0 -> North z=10.4)
//   1F: Full-Width Front Shop (z: 0..3.4) + East Stock Bay (x: 8.6..11.2),
//       Middle-Left Tatami Living Room (x: 0..5.8, z: 3.4..7.2),
//       Middle-Right Family Hall, Side Genkan & E-W Staircase (x: 5.8..11.2, z: 3.4..6.8),
//       NW Sky-Blue Bathroom (x: 0..3.6, z: 7.2..10.4), N-Center Toilet (x: 3.6..5.8, z: 7.2..10.4),
//       NE Kitchen/Dining (x: 5.8..11.2, z: 6.8..10.4) with East Yard Back Door.
//   2F: Full-Width South Balcony (z: 0..1.35) + Parents' Bedroom (z: 1.35..4.45),
//       Central 2F Hallway, Stairwell & Pull-Down Attic Hatch (z: 4.45..5.75),
//       NW Gian's Room (x: 0..5.2, z: 5.75..10.4, locked) + NE Jaiko's Room (x: 5.2..11.2, z: 5.75..10.4).
//   3F: Timber Attic (x: 1.6..9.6, z: 2.2..8.2) with Loose Floorboards & Crawl-Space hide spot.
// ============================================================================
const W_STORE = 11.2;
const D_STORE = 10.4;
// Comfortable horizontal room widening (~14% wider rooms & hallways while keeping authentic 2.8m ceiling height)
const H3_SCALE_XZ = 1.14;

const Y_GENKAN = 0.0;
const Y_1F = 0.25;
const Y_CEIL_1F = 3.05;
const Y_2F = 3.35;
const Y_CEIL_2F = 6.05;
const Y_ATTIC = 6.3;

// Key 1F partition lines
const Z_SHOP_N = 3.4;
const X_SHOP_STOCK = 8.6;
const X_LIVING_E = 5.8;
const Z_LIVING_N = 7.2;
const X_BATH_TOILET = 3.6;
const Z_HALL_KITCHEN = 6.8;

// Key 2F partition lines
const Z_2F_BALCONY_N = 1.35;
const Z_2F_PARENTS_N = 4.45;
const Z_2F_HALL_N = 5.75;
const X_2F_GIAN_E = 5.2;

// Main East-West Staircase shifted WEST so Side Genkan opens onto a realistic ~2.3m entrance hallway first!
// Climbs WEST from x=8.95 at Y_1F up to x=6.55 at Y_2F along z in [4.62, 5.64]
const STAIR_MIN_Z = 4.62;
const STAIR_MAX_Z = 5.64;
const STAIR_START_X = 8.95;
const STAIR_END_X = 6.55;

// Pull-down Attic Ladder in 2F Central Hallway (climbs EAST from x=2.15 at Y_2F up to x=4.15 at Y_ATTIC)
const ATTIC_LADDER_MIN_Z = 4.62;
const ATTIC_LADDER_MAX_Z = 5.62;
const ATTIC_LADDER_START_X = 2.15;
const ATTIC_LADDER_END_X = 4.15;

// Walk-in drinks fridge chill zone (Shop Front-Right)
const FRIDGE_ZONE = { minX: 6.0, maxX: 7.6, minZ: 0.1, maxZ: 1.65 };

export interface MovableCrateState {
  id: string;
  label: string;
  mesh: THREE.Group;
  position: THREE.Vector3;
  stackIndex: number; // 0 = floor, 1 = positioned under shelf, 2 = stacked on crate 1
  width: number;
  height: number;
  depth: number;
}

export interface PortableRadioState {
  carried: boolean;
  on: boolean;
  indoor: boolean;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  thrown: boolean;
}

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
}

interface CollectiblePartMesh {
  id: string;
  label: string;
  roomId: string;
  mesh: THREE.Group;
  position: THREE.Vector3;
  collected: boolean;
  unlocked: () => boolean;
}

export interface CornerStoreInteriorBuildOptions {
  quality?: QualityPreset;
  timeOfDay?: TimeOfDayPhase;
  alreadyCollectedParts?: Set<string>;
  savedState?: {
    propStates?: Record<string, boolean>;
    unlockedProps?: Record<string, boolean>;
    keysOwned?: string[];
    shutterOpen?: boolean;
    atticOpen?: boolean;
    cratePositions?: Record<string, { x: number; y: number; z: number }>;
    radioState?: {
      carried: boolean;
      on: boolean;
      indoor: boolean;
      x: number;
      y: number;
      z: number;
    };
  };
  onPickupPart?: (partId: string) => boolean;
  onGrantKey?: (keyId: string) => boolean;
  onExitHouse?: (exitKind: 'front' | 'side' | 'back') => void;
  onShutterOpened?: () => void;
  onStateChanged?: () => void;
  onCollectLoreNote?: (noteId: string) => string | void;
  collectedLoreNotes?: Set<string>;
}

/**
 * Full 3-Level Interior for House 3 — Takeshi Goda's Home / The Corner Store (house3_store).
 * Rebuilt accurately to Blueprint 2A, 2B & 2D while preserving 100% of House 3 puzzles,
 * keys, crates, attractors, hiding spots, lore notes, and dynamic door collision sync.
 */
export class CornerStoreInteriorScene {
  public readonly scene = new THREE.Scene();
  public readonly staticColliders: ColliderBox[] = [];
  public readonly propManager: PropInteractionManager;
  public readonly loreNotes: House3LoreNotesPropSet;
  public readonly navGrid: BuildingNavGrid;

  private readonly texSet: CornerStoreTextureSet;
  private readonly propTex: NobitaTextureLibrary;
  private readonly roomLights: RoomLightAnchor[] = [];
  private readonly pointLightPool: THREE.PointLight[] = [];
  private readonly wallSwitches: WallSwitchEntry[] = [];
  private readonly wallSurfaces = new Map<
    string,
    { axis: 'x' | 'z'; coord: number; minA: number; maxA: number; minY: number; maxY: number }
  >();
  private readonly doors: AnimatedDoor[] = [];
  private readonly doorColliderBoxes: ColliderBox[] = [];
  private readonly parts: CollectiblePartMesh[] = [];
  private readonly crates: MovableCrateState[] = [];
  private readonly options: CornerStoreInteriorBuildOptions;
  private collidersDirty = false;

  private ambientLight!: THREE.AmbientLight;
  private hemiLight!: THREE.HemisphereLight;
  private sunLight!: THREE.DirectionalLight;
  private exteriorVista!: InteriorExteriorVista;
  private quality: QualityPreset;
  private timeOfDay: TimeOfDayPhase;

  // Key & puzzle states
  private readonly ownedKeys = new Set<string>();
  private shutterOpen = false;
  private shutterLerp = 0;
  private shutterHoldProgress = 0;
  private shutterMesh!: THREE.Mesh;
  private shutterCrankHandle!: THREE.Object3D;

  private registerOpen = false;
  private registerDrawerMesh!: THREE.Mesh;

  private freezerOpen = false;
  private freezerLidPivot!: THREE.Group;
  private freezerLidLerp = 0;

  private altarInspected = false;
  private altarKeyMesh!: THREE.Mesh;

  private tvOn = false;
  private tvScreenMat!: THREE.MeshStandardMaterial;

  private toyChestOpen = false;
  private toyChestLidPivot!: THREE.Group;
  private toyChestLerp = 0;
  private musicBoxPlaying = false;

  private atticOpen = false;
  private atticLadderPivot!: THREE.Group;
  private atticLadderLerp = 0;

  private atticBoxMoved = false;
  private atticBoxGroup!: THREE.Group;
  private atticBoardsOpen = false;
  private atticBoardPivot!: THREE.Group;

  // Portable battery radio (carryable & throwable attractor!)
  public readonly radio: PortableRadioState = {
    carried: false,
    on: false,
    indoor: true,
    position: new THREE.Vector3(5.18, Y_1F + 0.98, 1.88),
    velocity: new THREE.Vector3(),
    thrown: false,
  };
  private radioMesh!: THREE.Group;
  private radioLedMat!: THREE.MeshStandardMaterial;

  // Walk-in fridge fog-breath particles
  private readonly fogGroup = new THREE.Group();
  private readonly fogParticles: Array<{
    mesh: THREE.Mesh;
    vel: THREE.Vector3;
    life: number;
    maxLife: number;
  }> = [];
  private fogSpawnAccum = 0;

  // Nav debug overlay
  private navDebugOverlay: THREE.Group | null = null;
  private navDebugVisible = false;
  private readonly roomDefs: RoomAuditDef[] = [];
  private readonly doorDefs: DoorAuditDef[] = [];

  private readonly ownedGeos: THREE.BufferGeometry[] = [];
  private readonly ownedMats: THREE.Material[] = [];

  constructor(options: CornerStoreInteriorBuildOptions = {}) {
    this.options = options;
    this.quality = options.quality ?? 'medium';
    this.timeOfDay = options.timeOfDay ?? 'day';
    this.texSet = createCornerStoreTextures(this.quality);
    this.propTex = new NobitaTextureLibrary(this.quality);
    this.propManager = new PropInteractionManager();
    this.propManager.setPhysicsBounds(0.15, W_STORE - 0.15, 0.15, D_STORE - 0.15);

    this.scene.background = new THREE.Color('#8fd2f6');
    this.scene.fog = new THREE.Fog('#cbe8fa', 26, 78);

    // Restored saved keys & flags
    if (options.savedState?.keysOwned) {
      for (const k of options.savedState.keysOwned) this.ownedKeys.add(k);
    }
    this.shutterOpen = Boolean(options.savedState?.shutterOpen);
    this.shutterLerp = this.shutterOpen ? 1 : 0;
    this.atticOpen = Boolean(options.savedState?.atticOpen);
    this.atticLadderLerp = this.atticOpen ? 1 : 0;
    this.registerOpen = Boolean(options.savedState?.propStates?.['h3_cash_register']);
    this.freezerOpen = Boolean(options.savedState?.propStates?.['h3_freezer_chest']);
    this.freezerLidLerp = this.freezerOpen ? 1 : 0;
    this.altarInspected = Boolean(options.savedState?.propStates?.['h3_family_altar']);
    this.tvOn = Boolean(options.savedState?.propStates?.['h3_living_tv']);
    this.toyChestOpen = Boolean(options.savedState?.propStates?.['h3_toy_chest']);
    this.toyChestLerp = this.toyChestOpen ? 1 : 0;
    this.musicBoxPlaying = Boolean(options.savedState?.propStates?.['h3_music_box']);
    this.atticBoxMoved = Boolean(options.savedState?.propStates?.['h3_attic_box']);
    this.atticBoardsOpen = Boolean(options.savedState?.propStates?.['h3_attic_floorboards']);

    if (options.savedState?.radioState) {
      const rs = options.savedState.radioState;
      this.radio.carried = rs.carried;
      this.radio.on = rs.on;
      this.radio.indoor = rs.indoor;
      this.radio.position.set(
        THREE.MathUtils.clamp(rs.x, 0.5, W_STORE - 0.5),
        rs.y,
        THREE.MathUtils.clamp(rs.z, 0.5, D_STORE - 0.5)
      );
    }

    this.setupLighting();

    // Sunlit neighborhood street & garden vista visible outside every window & 2F balcony (scaled to widened footprint!)
    this.exteriorVista = new InteriorExteriorVista({
      theme: 'shopping_street',
      houseMinX: 0,
      houseMaxX: W_STORE * H3_SCALE_XZ,
      houseMinZ: 0,
      houseMaxZ: D_STORE * H3_SCALE_XZ,
      groundY: -0.06,
    });
    this.scene.add(this.exteriorVista.root);

    this.buildShellAndPartitions();
    this.buildStaircaseAndAttic();
    this.buildShopAndStockBayProps();
    this.buildGroundLivingKitchenAndWetRooms();
    this.buildSecondFloorAndAtticProps();
    this.buildHidingSpots();
    this.buildLightsAndSwitches();
    this.initFogParticles();

    // 5 Collectible Lore Notes for House 3
    this.loreNotes = new House3LoreNotesPropSet();
    if (options.collectedLoreNotes) {
      this.loreNotes.setCollectedIds(new Set(options.collectedLoreNotes));
    }
    this.scene.add(this.loreNotes.root);
    this.scene.add(this.fogGroup);

    // Apply saved door states
    if (options.savedState?.propStates) {
      for (const d of this.doors) {
        if (options.savedState.unlockedProps?.[d.id]) d.locked = false;
        if (options.savedState.propStates[d.id] && !d.locked) {
          d.current = d.openValue;
          d.target = d.openValue;
          if (d.kind === 'swing') d.object.rotation.y = d.openValue;
          else if (d.kind === 'slideX') d.object.position.x = d.openValue;
          else d.object.position.z = d.openValue;
        }
      }
    }

    // Apply already-collected parts
    if (options.alreadyCollectedParts) {
      this.syncCollectedParts(options.alreadyCollectedParts);
    }

    // Comfortably widen all rooms & hallways by H3_SCALE_XZ (1.14x) while preserving ceiling height & exact alignment
    this.applyComfortRoomScale();
    this.registerAttractors();

    // Apply crisp, sunlit 3D anime cel-shading + 3D ink outlines across all interior architecture & props
    applyAnimeCelShadingToSubtree(this.scene, (m) => this.ownedMats.push(m));

    // Build 3-floor NavGrid (1F + 2F + Attic 3F) in widened world space
    this.navGrid = this.buildNavGrid();
    this.applyTimeOfDay(this.timeOfDay);
  }

  private applyComfortRoomScale(): void {
    const interiorRoot = new THREE.Group();
    interiorRoot.name = 'house3_interior_scaled_root';
    const keepUnscaled = new Set<THREE.Object3D>([
      this.ambientLight,
      this.hemiLight,
      this.sunLight,
      this.exteriorVista.root,
      this.fogGroup,
      this.radioMesh,
      ...this.pointLightPool,
    ]);
    const children = [...this.scene.children];
    for (const child of children) {
      if (keepUnscaled.has(child)) continue;
      interiorRoot.add(child);
    }
    interiorRoot.scale.set(H3_SCALE_XZ, 1.0, H3_SCALE_XZ);
    this.scene.add(interiorRoot);

    // Scale static & dynamic door colliders cleanly into world space
    for (const c of this.staticColliders) {
      c.minX *= H3_SCALE_XZ;
      c.maxX *= H3_SCALE_XZ;
      c.minZ *= H3_SCALE_XZ;
      c.maxZ *= H3_SCALE_XZ;
    }
    for (const c of this.doorColliderBoxes) {
      c.minX *= H3_SCALE_XZ;
      c.maxX *= H3_SCALE_XZ;
      c.minZ *= H3_SCALE_XZ;
      c.maxZ *= H3_SCALE_XZ;
    }
    for (const d of this.doors) {
      d.center.x *= H3_SCALE_XZ;
      d.center.z *= H3_SCALE_XZ;
    }
    for (const p of this.parts) {
      p.position.x *= H3_SCALE_XZ;
      p.position.z *= H3_SCALE_XZ;
    }
    for (const sw of this.wallSwitches) {
      sw.worldPos.x *= H3_SCALE_XZ;
      sw.worldPos.z *= H3_SCALE_XZ;
    }
    for (const l of this.roomLights) {
      l.pos.x *= H3_SCALE_XZ;
      l.pos.z *= H3_SCALE_XZ;
    }
    for (const r of this.roomDefs) {
      r.anchor.x *= H3_SCALE_XZ;
      r.anchor.z *= H3_SCALE_XZ;
      r.bounds.minX *= H3_SCALE_XZ;
      r.bounds.maxX *= H3_SCALE_XZ;
      r.bounds.minZ *= H3_SCALE_XZ;
      r.bounds.maxZ *= H3_SCALE_XZ;
    }
    for (const dd of this.doorDefs) {
      dd.fixedCoord *= H3_SCALE_XZ;
      dd.spanStart *= H3_SCALE_XZ;
      dd.spanEnd *= H3_SCALE_XZ;
    }
    for (const h of this.propManager.hidingSpots) {
      h.triggerPos.x *= H3_SCALE_XZ;
      h.triggerPos.z *= H3_SCALE_XZ;
      h.cameraPos.x *= H3_SCALE_XZ;
      h.cameraPos.z *= H3_SCALE_XZ;
      h.exitPos.x *= H3_SCALE_XZ;
      h.exitPos.z *= H3_SCALE_XZ;
    }
    // Scale portable radio initial position into world space
    this.radio.position.x *= H3_SCALE_XZ;
    this.radio.position.z *= H3_SCALE_XZ;
    this.radioMesh.position.copy(this.radio.position);
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.ownedGeos.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.ownedMats.push(m);
    return m;
  }

  private addBox(
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    parent: THREE.Object3D = this.scene,
    castShadow = false
  ): THREE.Mesh {
    const m = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    m.position.set(x, y, z);
    m.castShadow = castShadow;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  private addStaticCollider(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): void {
    this.staticColliders.push({
      minX: Math.min(x0, x1),
      maxX: Math.max(x0, x1),
      minY: Math.min(y0, y1),
      maxY: Math.max(y0, y1),
      minZ: Math.min(z0, z1),
      maxZ: Math.max(z0, z1),
    });
  }

  private setupLighting(): void {
    this.ambientLight = new THREE.AmbientLight('#fff4e2', 0.62);
    this.scene.add(this.ambientLight);

    this.hemiLight = new THREE.HemisphereLight('#b8e2ff', '#d2b48c', 0.92);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff2d2', 1.15);
    this.sunLight.position.set(-14, 22, -16);
    this.scene.add(this.sunLight);

    for (let i = 0; i < 4; i++) {
      const pl = new THREE.PointLight('#ffe8be', 0, 10.5, 1.5);
      pl.visible = false;
      this.scene.add(pl);
      this.pointLightPool.push(pl);
    }
  }

  // =========================================================================
  // 1. ARCHITECTURAL SHELL, FLOORS, CEILINGS, WINDOWS & DOORS (Blueprint 2A & 2B)
  // =========================================================================
  private buildShellAndPartitions(): void {
    const creamWallMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: this.texSet.stuccoPlaster ? '#ffffff' : '#f8f2e4',
        ...(this.texSet.stuccoPlaster ? { map: this.texSet.stuccoPlaster } : {}),
        roughness: 0.84,
      })
    );
    const pinkWallMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#f7d8e0', roughness: 0.84 }));
    const woodTrimMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#8f5e36', roughness: 0.74 }));
    const darkWoodMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#5c3d24', roughness: 0.78 }));
    const woodFloorMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: this.texSet.woodFloor ? '#ffffff' : '#d4a66a',
        ...(this.texSet.woodFloor ? { map: this.texSet.woodFloor } : {}),
        roughness: 0.76,
      })
    );
    const tatamiFloorMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: this.texSet.tatamiMat ? '#ffffff' : '#c8ce8c',
        ...(this.texSet.tatamiMat ? { map: this.texSet.tatamiMat } : {}),
        roughness: 0.9,
      })
    );
    const kitchenTileMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: this.texSet.kitchenTile ? '#ffffff' : '#f0ece2',
        ...(this.texSet.kitchenTile ? { map: this.texSet.kitchenTile } : {}),
        roughness: 0.7,
      })
    );
    const blueBathTileMat = this.trackMat(buildDetailedBlueTileMaterial(3.2, 2.4));
    const toiletFloorMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#edf4f8', roughness: 0.56 }));
    const genkanTileMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#b8b2a6', roughness: 0.84 }));
    const balconyFloorMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#cccbc4', roughness: 0.86 }));
    const ceilingMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#fffcf5', roughness: 0.9 }));
    const doorWoodMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#b47f4d', roughness: 0.7 }));
    const doorPanelMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#9a683b', roughness: 0.72 }));
    const brassMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#d8b454', roughness: 0.32, metalness: 0.75 }));
    const shutterMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: this.texSet.rollingShutter ? '#ffffff' : '#a8b2bc',
        ...(this.texSet.rollingShutter ? { map: this.texSet.rollingShutter } : {}),
        roughness: 0.45,
        metalness: 0.5,
      })
    );
    const glassMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: '#d4ecff',
        roughness: 0.1,
        metalness: 0.05,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
      })
    );

    const h1 = Y_CEIL_1F - Y_1F; // 2.80 m
    const h2 = Y_CEIL_2F - Y_2F; // 2.70 m
    const wallT = 0.12;

    // -------------------------------------------------------------------------
    // 1F FLOORS — STRICTLY NON-OVERLAPPING 0.25 m SLABS (ZERO Z-FIGHTING!)
    // -------------------------------------------------------------------------
    // 1. Shop Floor & East Stock Bay (x: 0..11.2, z: 0..3.4)
    this.addBox(W_STORE, Y_1F, Z_SHOP_N, woodFloorMat, W_STORE * 0.5, Y_1F * 0.5, Z_SHOP_N * 0.5);
    // 2. Middle-Left Tatami Living Room (x: 0..5.8, z: 3.4..7.2)
    this.addBox(X_LIVING_E, Y_1F, Z_LIVING_N - Z_SHOP_N, tatamiFloorMat, X_LIVING_E * 0.5, Y_1F * 0.5, (Z_SHOP_N + Z_LIVING_N) * 0.5);
    // 3. NW Bathroom (UB) (x: 0..3.6, z: 7.2..10.4) sky-blue ceramic tiles
    this.addBox(X_BATH_TOILET, Y_1F, D_STORE - Z_LIVING_N, blueBathTileMat, X_BATH_TOILET * 0.5, Y_1F * 0.5, (Z_LIVING_N + D_STORE) * 0.5);
    // 4. N-Center Separate Toilet Room (x: 3.6..5.8, z: 7.2..10.4) clean pale ceramic tiles
    this.addBox(X_LIVING_E - X_BATH_TOILET, Y_1F, D_STORE - Z_LIVING_N, toiletFloorMat, (X_BATH_TOILET + X_LIVING_E) * 0.5, Y_1F * 0.5, (Z_LIVING_N + D_STORE) * 0.5);
    // 5. Middle-Right Family Hall (x: 5.8..10.15, z: 3.4..6.8) + strips flanking East Genkan
    this.addBox(10.15 - X_LIVING_E, Y_1F, Z_HALL_KITCHEN - Z_SHOP_N, woodFloorMat, (X_LIVING_E + 10.15) * 0.5, Y_1F * 0.5, (Z_SHOP_N + Z_HALL_KITCHEN) * 0.5);
    this.addBox(W_STORE - 10.15, Y_1F, 4.15 - Z_SHOP_N, woodFloorMat, (10.15 + W_STORE) * 0.5, Y_1F * 0.5, (Z_SHOP_N + 4.15) * 0.5);
    this.addBox(W_STORE - 10.15, Y_1F, Z_HALL_KITCHEN - 6.05, woodFloorMat, (10.15 + W_STORE) * 0.5, Y_1F * 0.5, (6.05 + Z_HALL_KITCHEN) * 0.5);
    // 6. East Side Family Genkan (x: 10.15..11.2, z: 4.15..6.05) stone tile
    this.addBox(W_STORE - 10.15, Y_1F, 6.05 - 4.15, genkanTileMat, (10.15 + W_STORE) * 0.5, Y_1F * 0.5, 5.1);
    // 7. NE Kitchen / Dining (x: 5.8..11.2, z: 6.8..10.4)
    this.addBox(W_STORE - X_LIVING_E, Y_1F, D_STORE - Z_HALL_KITCHEN, kitchenTileMat, (X_LIVING_E + W_STORE) * 0.5, Y_1F * 0.5, (Z_HALL_KITCHEN + D_STORE) * 0.5);

    // 1F Ceiling / 2F Floor Slab (non-overlapping Balcony + Wood + clean stairwell cutout x: 6.85..9.85, z: 4.60..5.65!)
    const slabH = Y_2F - Y_CEIL_1F; // 0.30
    const slabY = Y_CEIL_1F + slabH * 0.5;
    // 2F South Balcony concrete deck slab (z: 0..1.35, full width — NO overlapping overlay!)
    this.addBox(W_STORE, slabH, Z_2F_BALCONY_N, balconyFloorMat, W_STORE * 0.5, slabY, Z_2F_BALCONY_N * 0.5);
    // 2F Parents' Bedroom strip (z: 1.35..4.60, full width)
    this.addBox(W_STORE, slabH, STAIR_MIN_Z - Z_2F_BALCONY_N, woodFloorMat, W_STORE * 0.5, slabY, (Z_2F_BALCONY_N + STAIR_MIN_Z) * 0.5);
    // North strip (z: 5.65..10.4, full width)
    this.addBox(W_STORE, slabH, D_STORE - STAIR_MAX_Z, woodFloorMat, W_STORE * 0.5, slabY, (STAIR_MAX_Z + D_STORE) * 0.5);
    // West of stairwell (x: 0..6.85, z: 4.60..5.65)
    this.addBox(STAIR_END_X, slabH, STAIR_MAX_Z - STAIR_MIN_Z, woodFloorMat, STAIR_END_X * 0.5, slabY, (STAIR_MIN_Z + STAIR_MAX_Z) * 0.5);
    // East of stairwell (x: 9.85..11.2, z: 4.60..5.65)
    this.addBox(W_STORE - (STAIR_START_X + 0.1), slabH, STAIR_MAX_Z - STAIR_MIN_Z, woodFloorMat, (STAIR_START_X + 0.1 + W_STORE) * 0.5, slabY, (STAIR_MIN_Z + STAIR_MAX_Z) * 0.5);

    // 2F Ceiling / Attic Floor Slab (with Attic Hatch cut-out x: 2.15..4.20, z: 4.68..5.52!)
    const aSlabH = Y_ATTIC - Y_CEIL_2F; // 0.25
    const aSlabY = Y_CEIL_2F + aSlabH * 0.5;
    // South of hatch (z: 1.35..4.68, full width — balcony stays open to sky!)
    this.addBox(W_STORE, aSlabH, ATTIC_LADDER_MIN_Z - Z_2F_BALCONY_N, ceilingMat, W_STORE * 0.5, aSlabY, (Z_2F_BALCONY_N + ATTIC_LADDER_MIN_Z) * 0.5);
    // North of hatch (z: 5.48..10.4, full width)
    this.addBox(W_STORE, aSlabH, D_STORE - ATTIC_LADDER_MAX_Z, ceilingMat, W_STORE * 0.5, aSlabY, (ATTIC_LADDER_MAX_Z + D_STORE) * 0.5);
    // West of hatch (x: 0..2.15, z: 4.72..5.48)
    this.addBox(ATTIC_LADDER_START_X, aSlabH, ATTIC_LADDER_MAX_Z - ATTIC_LADDER_MIN_Z, ceilingMat, ATTIC_LADDER_START_X * 0.5, aSlabY, (ATTIC_LADDER_MIN_Z + ATTIC_LADDER_MAX_Z) * 0.5);
    // East of hatch (x: 4.15..11.2, z: 4.72..5.48)
    this.addBox(W_STORE - ATTIC_LADDER_END_X, aSlabH, ATTIC_LADDER_MAX_Z - ATTIC_LADDER_MIN_Z, ceilingMat, (ATTIC_LADDER_END_X + W_STORE) * 0.5, aSlabY, (ATTIC_LADDER_MIN_Z + ATTIC_LADDER_MAX_Z) * 0.5);

    // Helper: horizontal wall along X at fixed z with optional doorway/window openings
    const addWallX = (
      z: number,
      x0: number,
      x1: number,
      yBase: number,
      h: number,
      mat: THREE.Material,
      openings: Array<{ a: number; b: number; sill?: number; top?: number }> = [],
      surfId?: string
    ) => {
      const sorted = [...openings].sort((u, v) => u.a - v.a);
      let cursor = x0;
      for (const op of sorted) {
        if (op.a > cursor + 0.02) {
          const w = op.a - cursor;
          this.addBox(w, h, wallT, mat, cursor + w * 0.5, yBase + h * 0.5, z);
          this.addStaticCollider(cursor, op.a, yBase, yBase + h, z - wallT * 0.5, z + wallT * 0.5);
        }
        const ow = op.b - op.a;
        const cx = (op.a + op.b) * 0.5;
        const topY = op.top ?? 2.12;
        if (op.sill && op.sill > 0.02) {
          this.addBox(ow, op.sill, wallT, mat, cx, yBase + op.sill * 0.5, z);
          this.addStaticCollider(op.a, op.b, yBase, yBase + h, z - wallT * 0.5, z + wallT * 0.5);
        }
        if (h - topY > 0.02) {
          this.addBox(ow, h - topY, wallT, mat, cx, yBase + topY + (h - topY) * 0.5, z);
        }
        cursor = op.b;
      }
      if (x1 > cursor + 0.02) {
        const w = x1 - cursor;
        this.addBox(w, h, wallT, mat, cursor + w * 0.5, yBase + h * 0.5, z);
        this.addStaticCollider(cursor, x1, yBase, yBase + h, z - wallT * 0.5, z + wallT * 0.5);
      }
      if (surfId) {
        this.wallSurfaces.set(surfId, { axis: 'z', coord: z, minA: x0, maxA: x1, minY: yBase, maxY: yBase + h });
      }
    };

    // Helper: vertical wall along Z at fixed x with optional doorway/window openings
    const addWallZ = (
      x: number,
      z0: number,
      z1: number,
      yBase: number,
      h: number,
      mat: THREE.Material,
      openings: Array<{ a: number; b: number; sill?: number; top?: number }> = [],
      surfId?: string
    ) => {
      const sorted = [...openings].sort((u, v) => u.a - v.a);
      let cursor = z0;
      for (const op of sorted) {
        if (op.a > cursor + 0.02) {
          const d = op.a - cursor;
          this.addBox(wallT, h, d, mat, x, yBase + h * 0.5, cursor + d * 0.5);
          this.addStaticCollider(x - wallT * 0.5, x + wallT * 0.5, yBase, yBase + h, cursor, op.a);
        }
        const od = op.b - op.a;
        const cz = (op.a + op.b) * 0.5;
        const topY = op.top ?? 2.12;
        if (op.sill && op.sill > 0.02) {
          this.addBox(wallT, op.sill, od, mat, x, yBase + op.sill * 0.5, cz);
          this.addStaticCollider(x - wallT * 0.5, x + wallT * 0.5, yBase, yBase + h, op.a, op.b);
        }
        if (h - topY > 0.02) {
          this.addBox(wallT, h - topY, od, mat, x, yBase + topY + (h - topY) * 0.5, cz);
        }
        cursor = op.b;
      }
      if (z1 > cursor + 0.02) {
        const d = z1 - cursor;
        this.addBox(wallT, h, d, mat, x, yBase + h * 0.5, cursor + d * 0.5);
        this.addStaticCollider(x - wallT * 0.5, x + wallT * 0.5, yBase, yBase + h, cursor, z1);
      }
      if (surfId) {
        this.wallSurfaces.set(surfId, { axis: 'x', coord: x, minA: z0, maxA: z1, minY: yBase, maxY: yBase + h });
      }
    };

    // Helper: swinging interior door (clears collider immediately on open!)
    const addSwingDoor = (
      id: string,
      label: string,
      axis: 'x' | 'z',
      fixedCoord: number,
      spanStart: number,
      spanEnd: number,
      yBase: number,
      opts: { lockedKeyId?: string; startOpen?: boolean; openDir?: 1 | -1 } = {}
    ) => {
      const span = spanEnd - spanStart;
      const pivot = new THREE.Group();
      const leafH = 2.08;
      let center: THREE.Vector3;
      let box: ColliderBox;

      if (axis === 'x') {
        pivot.position.set(spanStart, yBase, fixedCoord);
        this.addBox(span - 0.04, leafH, 0.055, doorWoodMat, span * 0.5, leafH * 0.5, 0, pivot);
        this.addBox((span - 0.04) * 0.68, leafH * 0.36, 0.064, doorPanelMat, span * 0.5, leafH * 0.72, 0, pivot);
        this.addBox((span - 0.04) * 0.68, leafH * 0.34, 0.064, doorPanelMat, span * 0.5, leafH * 0.26, 0, pivot);
        this.addBox(0.08, 0.08, 0.10, brassMat, span - 0.14, 0.98, 0, pivot);
        center = new THREE.Vector3((spanStart + spanEnd) * 0.5, yBase + 1.05, fixedCoord);
        box = { minX: spanStart, maxX: spanEnd, minY: yBase, maxY: yBase + leafH, minZ: fixedCoord - 0.09, maxZ: fixedCoord + 0.09 };
      } else {
        pivot.position.set(fixedCoord, yBase, spanStart);
        this.addBox(0.055, leafH, span - 0.04, doorWoodMat, 0, leafH * 0.5, span * 0.5, pivot);
        this.addBox(0.064, leafH * 0.36, (span - 0.04) * 0.68, doorPanelMat, 0, leafH * 0.72, span * 0.5, pivot);
        this.addBox(0.064, leafH * 0.34, (span - 0.04) * 0.68, doorPanelMat, 0, leafH * 0.26, span * 0.5, pivot);
        this.addBox(0.10, 0.08, 0.08, brassMat, 0, 0.98, span - 0.14, pivot);
        center = new THREE.Vector3(fixedCoord, yBase + 1.05, (spanStart + spanEnd) * 0.5);
        box = { minX: fixedCoord - 0.09, maxX: fixedCoord + 0.09, minY: yBase, maxY: yBase + leafH, minZ: spanStart, maxZ: spanEnd };
      }
      // Full engineered doorway casing (jambs, header lintel, flush floor threshold)
      addDoorFrameTrim(this.scene, {
        axis,
        fixedCoord,
        wallThickness: wallT,
        spanStart,
        spanEnd,
        yFloor: yBase,
        doorHeight: leafH + 0.04,
        trimMat: woodTrimMat,
        trackGeo: (g) => this.ownedGeos.push(g),
      });

      const openVal = (opts.openDir ?? 1) * 1.58;
      const startOpen = Boolean(opts.startOpen) && !opts.lockedKeyId;
      pivot.rotation.y = startOpen ? openVal : 0;
      this.scene.add(pivot);

      const colliderIdx = this.doorColliderBoxes.length;
      this.doorColliderBoxes.push(box);

      this.doors.push({
        id,
        label,
        kind: 'swing',
        object: pivot,
        closedValue: 0,
        openValue: openVal,
        current: startOpen ? openVal : 0,
        target: startOpen ? openVal : 0,
        center,
        colliderIdx,
        lockedKeyId: opts.lockedKeyId,
        locked: Boolean(opts.lockedKeyId) && !this.ownedKeys.has(opts.lockedKeyId ?? ''),
      });

      this.doorDefs.push({
        id,
        name: label,
        floor: yBase >= Y_2F - 0.1 ? '2F' : '1F',
        axis,
        fixedCoord,
        spanStart,
        spanEnd,
      });
    };

    // Helper: Full-width Japanese Fusuma sliding door (100% coverage when closed, slides cleanly parallel to wall!)
    const fusumaPaperMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#f7f1e1', roughness: 0.86 }));
    const fusumaBandMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#e6d8bd', roughness: 0.88 }));
    const fusumaBathMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#e8f1f4', roughness: 0.72 }));
    const fusumaCedarMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#9c6c3e', roughness: 0.70 }));
    const hikiteMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#3b2e26', roughness: 0.42, metalness: 0.45 }));

    const addFusumaDoor = (
      id: string,
      label: string,
      axis: 'x' | 'z',
      fixedCoord: number,
      spanStart: number,
      spanEnd: number,
      yBase: number,
      opts: { slideDir?: 1 | -1; startOpen?: boolean; wetRoom?: boolean } = {}
    ) => {
      const span = spanEnd - spanStart;
      const mid = (spanStart + spanEnd) * 0.5;
      const leafH = 2.08;
      const leafW = span + 0.04;
      const slideSign = opts.slideDir ?? -1;
      const slideTravel = span * 0.94;
      const paperMat = opts.wetRoom ? fusumaBathMat : fusumaPaperMat;

      // Overhead kamoi track + bottom shikii groove track + doorway jamb trim
      addDoorFrameTrim(this.scene, {
        axis,
        fixedCoord,
        wallThickness: wallT,
        spanStart,
        spanEnd,
        yFloor: yBase,
        doorHeight: leafH + 0.04,
        trimMat: woodTrimMat,
        trackGeo: (g) => this.ownedGeos.push(g),
      });

      const panelGroup = new THREE.Group();
      const closedCoord = mid;
      const openCoord = mid + slideSign * slideTravel;
      let center: THREE.Vector3;
      let box: ColliderBox;

      if (axis === 'x') {
        panelGroup.position.set(opts.startOpen ? openCoord : closedCoord, yBase, fixedCoord + 0.014);
        // Outer cedar frame (left/right stiles, top/bottom rails) + recessed washi face + decorative lower band
        this.addBox(leafW, leafH, 0.042, paperMat, 0, leafH * 0.5, 0, panelGroup);
        this.addBox(leafW - 0.08, 0.44, 0.046, fusumaBandMat, 0, 0.28, 0, panelGroup);
        this.addBox(0.055, leafH, 0.056, fusumaCedarMat, -leafW * 0.5 + 0.028, leafH * 0.5, 0, panelGroup);
        this.addBox(0.055, leafH, 0.056, fusumaCedarMat, leafW * 0.5 - 0.028, leafH * 0.5, 0, panelGroup);
        this.addBox(leafW, 0.055, 0.056, fusumaCedarMat, 0, leafH - 0.028, 0, panelGroup);
        this.addBox(leafW, 0.065, 0.056, fusumaCedarMat, 0, 0.033, 0, panelGroup);
        // Subtle traditional cedar muntin bar
        this.addBox(leafW - 0.1, 0.022, 0.050, fusumaCedarMat, 0, 0.52, 0, panelGroup);
        // Recessed circular hikite finger pulls on BOTH sides of the fusuma
        const pullX = slideSign < 0 ? leafW * 0.5 - 0.14 : -leafW * 0.5 + 0.14;
        for (const pz of [-0.026, 0.026]) {
          const pull = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 0.012, 14)), hikiteMat);
          pull.rotation.x = Math.PI / 2;
          pull.position.set(pullX, 0.96, pz);
          panelGroup.add(pull);
        }
        center = new THREE.Vector3(mid, yBase + 1.05, fixedCoord);
        box = { minX: spanStart, maxX: spanEnd, minY: yBase, maxY: yBase + leafH, minZ: fixedCoord - 0.09, maxZ: fixedCoord + 0.09 };
      } else {
        panelGroup.position.set(fixedCoord + 0.014, yBase, opts.startOpen ? openCoord : closedCoord);
        this.addBox(0.042, leafH, leafW, paperMat, 0, leafH * 0.5, 0, panelGroup);
        this.addBox(0.046, 0.44, leafW - 0.08, fusumaBandMat, 0, 0.28, 0, panelGroup);
        this.addBox(0.056, leafH, 0.055, fusumaCedarMat, 0, leafH * 0.5, -leafW * 0.5 + 0.028, panelGroup);
        this.addBox(0.056, leafH, 0.055, fusumaCedarMat, 0, leafH * 0.5, leafW * 0.5 - 0.028, panelGroup);
        this.addBox(0.056, 0.055, leafW, fusumaCedarMat, 0, leafH - 0.028, 0, panelGroup);
        this.addBox(0.056, 0.065, leafW, fusumaCedarMat, 0, 0.033, 0, panelGroup);
        this.addBox(0.050, 0.022, leafW - 0.1, fusumaCedarMat, 0, 0.52, 0, panelGroup);
        const pullZ = slideSign < 0 ? leafW * 0.5 - 0.14 : -leafW * 0.5 + 0.14;
        for (const px of [-0.026, 0.026]) {
          const pull = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 0.012, 14)), hikiteMat);
          pull.rotation.z = Math.PI / 2;
          pull.position.set(px, 0.96, pullZ);
          panelGroup.add(pull);
        }
        center = new THREE.Vector3(fixedCoord, yBase + 1.05, mid);
        box = { minX: fixedCoord - 0.09, maxX: fixedCoord + 0.09, minY: yBase, maxY: yBase + leafH, minZ: spanStart, maxZ: spanEnd };
      }

      this.scene.add(panelGroup);
      const colliderIdx = this.doorColliderBoxes.length;
      this.doorColliderBoxes.push(box);

      const startOpen = Boolean(opts.startOpen);
      this.doors.push({
        id,
        label,
        kind: axis === 'x' ? 'slideX' : 'slideZ',
        object: panelGroup,
        closedValue: closedCoord,
        openValue: openCoord,
        current: startOpen ? openCoord : closedCoord,
        target: startOpen ? openCoord : closedCoord,
        center,
        colliderIdx,
        locked: false,
      });

      this.doorDefs.push({
        id,
        name: label,
        floor: yBase >= Y_2F - 0.1 ? '2F' : '1F',
        axis,
        fixedCoord,
        spanStart,
        spanEnd,
      });
    };

    const mountWindow = (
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
        wallThickness: wallT + 0.04,
        frameColor: opts.frameColor ?? 0x6e4729,
        sillColor: 0xe6d2b0,
        curtainColor: opts.curtainColor === undefined ? 0xf7eee0 : opts.curtainColor,
        panesX: opts.panesX ?? 2,
        panesY: opts.panesY ?? 2,
      });
      win.position.set(x, y, z);
      win.rotation.y = rotY;
      this.scene.add(win);
    };

    // -------------------------------------------------------------------------
    // 1F EXTERIOR WALLS (with sunlit recessed windows looking outside!)
    // -------------------------------------------------------------------------
    // South Front Shopfront Wall (z = 0.06): glass shop windows + Front Rolling Shutter bay (x: 3.1..6.0)
    addWallX(
      0.06,
      0,
      W_STORE,
      Y_1F,
      h1,
      creamWallMat,
      [
        { a: 0.75, b: 2.75, sill: 0.62, top: 2.25 },
        { a: 3.1, b: 6.0, sill: 0, top: 2.38 },
        { a: 6.35, b: 8.25, sill: 0.62, top: 2.25 },
      ],
      'h3_front_outer'
    );
    // Solid collider across the front shutter bay so player exits via prompt, not clipping out!
    this.addStaticCollider(3.05, 6.05, Y_1F, Y_CEIL_1F, 0.0, 0.16);
    // Glass shopfront windows flanking the rolling shutter
    for (const [wx, ww] of [
      [1.75, 2.0],
      [7.3, 1.9],
    ] as const) {
      mountWindow(ww, 1.63, wx, Y_1F + 0.62 + 1.63 * 0.5, 0.06, 0, {
        frameColor: 0x6e4729,
        curtainColor: null,
        panesX: 2,
      });
    }
    // Animated Front Rolling Shutter curtain (rolls up when cranked!)
    this.shutterMesh = this.addBox(2.94, 2.38, 0.07, shutterMat, 4.55, Y_1F + 1.19, 0.12);
    if (this.shutterOpen) {
      this.shutterMesh.scale.y = 0.06;
      this.shutterMesh.position.y = Y_1F + 2.31;
    }

    // North Rear Wall (z = 10.34): Bathroom high window, Toilet high window, Wide Kitchen window
    addWallX(
      D_STORE - 0.06,
      0,
      W_STORE,
      Y_1F,
      h1,
      creamWallMat,
      [
        { a: 1.0, b: 2.2, sill: 1.45, top: 2.25 },
        { a: 4.25, b: 5.15, sill: 1.45, top: 2.25 },
        { a: 7.2, b: 9.6, sill: 1.05, top: 2.28 },
      ],
      'h3_north_outer'
    );
    mountWindow(1.2, 0.8, 1.6, Y_1F + 1.85, D_STORE - 0.06, Math.PI, {
      frameColor: 0x8eaac4,
      curtainColor: null,
      panesX: 2,
      panesY: 1,
    });
    mountWindow(0.9, 0.8, 4.7, Y_1F + 1.85, D_STORE - 0.06, Math.PI, {
      frameColor: 0x8eaac4,
      curtainColor: null,
      panesX: 2,
      panesY: 1,
    });
    mountWindow(2.4, 1.23, 8.4, Y_1F + 1.665, D_STORE - 0.06, Math.PI, {
      frameColor: 0x6e4729,
      curtainColor: 0xf7f2e4,
      panesX: 2,
    });

    // West Outer Wall (x = 0.06): Living Room wide sunny garden window
    addWallZ(
      0.06,
      0,
      D_STORE,
      Y_1F,
      h1,
      creamWallMat,
      [{ a: 4.35, b: 6.25, sill: 0.72, top: 2.24 }],
      'h3_west_outer'
    );
    mountWindow(1.9, 1.52, 0.06, Y_1F + 1.48, 5.3, Math.PI / 2, {
      frameColor: 0x6e4729,
      curtainColor: 0xf4ecda,
      panesX: 2,
    });

    // East Outer Wall (x = 11.14): Side Family Genkan Door (z = 5.1) + Kitchen Back Yard Door (z = 7.75)
    addWallZ(W_STORE - 0.06, 0, D_STORE, Y_1F, h1, creamWallMat, [], 'h3_east_outer');
    // Visual Side Genkan Sliding Door & Back Yard Door frames on interior East wall
    this.addBox(0.08, 2.15, 1.38, darkWoodMat, W_STORE - 0.12, Y_1F + 1.08, 5.1);
    this.addBox(0.05, 1.96, 1.18, doorWoodMat, W_STORE - 0.14, Y_1F + 1.06, 5.1);
    this.addBox(0.08, 2.12, 1.12, darkWoodMat, W_STORE - 0.12, Y_1F + 1.06, 7.75);
    this.addBox(0.05, 1.96, 0.96, doorWoodMat, W_STORE - 0.14, Y_1F + 1.04, 7.75);

    // -------------------------------------------------------------------------
    // 1F INTERIOR PARTITIONS & INWARD-SWINGING DOORS (Blueprint 2A!)
    // -------------------------------------------------------------------------
    // Shop North Wall (z = 3.40): Door to Living Room (x: 3.70..5.00) + Door to Family Hall (x: 6.15..7.45)
    addWallX(
      Z_SHOP_N,
      0.06,
      W_STORE - 0.06,
      Y_1F,
      h1,
      creamWallMat,
      [
        { a: 3.7, b: 5.0 },
        { a: 6.15, b: 7.45 },
      ],
      'h3_shop_north_wall'
    );
    addWallTrimRuns(this.scene, {
      axis: 'x',
      fixedCoord: Z_SHOP_N,
      wallThickness: wallT,
      spanStart: 0.08,
      spanEnd: W_STORE - 0.08,
      yFloor: Y_1F,
      yCeil: Y_CEIL_1F,
      baseboardMat: woodTrimMat,
      openings: [{ s: 3.7, e: 5.0 }, { s: 6.15, e: 7.45 }],
      trackGeo: (g) => this.ownedGeos.push(g),
    });
    // Traditional Japanese Fusuma sliding doors on ALL 1F interior openings (never block hallways!)
    addFusumaDoor('h3_door_shop_store', 'Shop -> Living Fusuma', 'x', Z_SHOP_N, 3.7, 5.0, Y_1F, {
      startOpen: true,
      slideDir: -1,
    });
    addFusumaDoor('h3_door_shop_kitchen', 'Shop -> Family Hall Fusuma', 'x', Z_SHOP_N, 6.15, 7.45, Y_1F, {
      startOpen: true,
      slideDir: 1,
    });

    // East Shop Stock Bay partition (x = 8.60, z: 0.06..3.40) with wide 1.28 m open archway (z: 0.16..1.44)
    addWallZ(X_SHOP_STOCK, 0.06, Z_SHOP_N, Y_1F, h1, creamWallMat, [{ a: 0.16, b: 1.44 }]);
    addWallTrimRuns(this.scene, {
      axis: 'z',
      fixedCoord: X_SHOP_STOCK,
      wallThickness: wallT,
      spanStart: 0.08,
      spanEnd: Z_SHOP_N,
      yFloor: Y_1F,
      yCeil: Y_CEIL_1F,
      baseboardMat: woodTrimMat,
      openings: [{ s: 0.16, e: 1.44 }],
      trackGeo: (g) => this.ownedGeos.push(g),
    });
    this.doorDefs.push({
      id: 'h3_arch_stock_bay',
      name: 'Shop -> Stock Bay Archway',
      floor: '1F',
      axis: 'z',
      fixedCoord: X_SHOP_STOCK,
      spanStart: 0.16,
      spanEnd: 1.44,
    });

    // Living Room East Partition (x = 5.80, z: 3.40..10.34): wide 1.40 m Living -> Family Hall Fusuma (z: 3.55..4.95)
    addWallZ(X_LIVING_E, Z_SHOP_N, D_STORE - 0.06, Y_1F, h1, creamWallMat, [{ a: 3.55, b: 4.95 }]);
    addWallTrimRuns(this.scene, {
      axis: 'z',
      fixedCoord: X_LIVING_E,
      wallThickness: wallT,
      spanStart: Z_SHOP_N,
      spanEnd: D_STORE - 0.08,
      yFloor: Y_1F,
      yCeil: Y_CEIL_1F,
      baseboardMat: woodTrimMat,
      openings: [{ s: 3.55, e: 4.95 }],
      trackGeo: (g) => this.ownedGeos.push(g),
    });
    addFusumaDoor('h3_door_living_hall', 'Living -> Hallway Fusuma', 'z', X_LIVING_E, 3.55, 4.95, Y_1F, {
      startOpen: true,
      slideDir: 1,
    });

    // Wet Rooms South Wall (z = 7.20, x: 0.06..5.80): Bathroom Fusuma (x: 1.45..2.65) + Toilet Fusuma (x: 4.05..5.25)
    addWallX(
      Z_LIVING_N,
      0.06,
      X_LIVING_E,
      Y_1F,
      h1,
      creamWallMat,
      [
        { a: 1.45, b: 2.65 },
        { a: 4.05, b: 5.25 },
      ],
      'h3_wet_south_wall'
    );
    addWallTrimRuns(this.scene, {
      axis: 'x',
      fixedCoord: Z_LIVING_N,
      wallThickness: wallT,
      spanStart: 0.08,
      spanEnd: X_LIVING_E,
      yFloor: Y_1F,
      yCeil: Y_CEIL_1F,
      baseboardMat: woodTrimMat,
      openings: [{ s: 1.45, e: 2.65 }, { s: 4.05, e: 5.25 }],
      trackGeo: (g) => this.ownedGeos.push(g),
    });
    addFusumaDoor('h3_door_bath', 'Bathroom Fusuma Door', 'x', Z_LIVING_N, 1.45, 2.65, Y_1F, {
      slideDir: -1,
      wetRoom: true,
    });
    addFusumaDoor('h3_door_toilet', 'Toilet Fusuma Door', 'x', Z_LIVING_N, 4.05, 5.25, Y_1F, {
      slideDir: -1,
      wetRoom: true,
    });

    // Bathroom / Toilet Divider (x = 3.60, z: 7.20..10.34) + Cleanly Segmented Sky-Blue Bathroom Tile Cladding!
    blueBathTileMat.polygonOffset = true;
    blueBathTileMat.polygonOffsetFactor = -1;
    blueBathTileMat.polygonOffsetUnits = -1;
    addWallZ(X_BATH_TOILET, Z_LIVING_N, D_STORE - 0.06, Y_1F, h1, blueBathTileMat);
    // West & East inner tile liners (solid walls, no openings)
    this.addBox(0.02, h1, D_STORE - Z_LIVING_N - 0.14, blueBathTileMat, 0.135, Y_1F + h1 * 0.5, (Z_LIVING_N + D_STORE) * 0.5);
    this.addBox(0.02, h1, D_STORE - Z_LIVING_N - 0.14, blueBathTileMat, X_LIVING_E - 0.075, Y_1F + h1 * 0.5, (Z_LIVING_N + D_STORE) * 0.5);
    // South wet wall inner tile liner — CLEANLY SEGMENTED AROUND BOTH DOORWAYS [1.45..2.65] & [4.05..5.25]!
    this.addBox(1.32, h1, 0.02, blueBathTileMat, 0.79, Y_1F + h1 * 0.5, Z_LIVING_N + 0.078);
    this.addBox(1.40, h1, 0.02, blueBathTileMat, 3.35, Y_1F + h1 * 0.5, Z_LIVING_N + 0.078);
    this.addBox(0.48, h1, 0.02, blueBathTileMat, 5.49, Y_1F + h1 * 0.5, Z_LIVING_N + 0.078);
    this.addBox(1.20, h1 - 2.12, 0.02, blueBathTileMat, 2.05, Y_1F + 2.12 + (h1 - 2.12) * 0.5, Z_LIVING_N + 0.078);
    this.addBox(1.20, h1 - 2.12, 0.02, blueBathTileMat, 4.65, Y_1F + 2.12 + (h1 - 2.12) * 0.5, Z_LIVING_N + 0.078);
    // North wet wall inner tile liner — CLEANLY SEGMENTED AROUND BOTH WINDOWS [1.0..2.2] & [4.25..5.15]!
    this.addBox(0.87, h1, 0.02, blueBathTileMat, 0.565, Y_1F + h1 * 0.5, D_STORE - 0.138);
    this.addBox(2.05, h1, 0.02, blueBathTileMat, 3.225, Y_1F + h1 * 0.5, D_STORE - 0.138);
    this.addBox(0.58, h1, 0.02, blueBathTileMat, 5.44, Y_1F + h1 * 0.5, D_STORE - 0.138);
    this.addBox(1.20, 1.45, 0.02, blueBathTileMat, 1.60, Y_1F + 0.725, D_STORE - 0.138);
    this.addBox(1.20, h1 - 2.25, 0.02, blueBathTileMat, 1.60, Y_1F + 2.25 + (h1 - 2.25) * 0.5, D_STORE - 0.138);
    this.addBox(0.90, 1.45, 0.02, blueBathTileMat, 4.70, Y_1F + 0.725, D_STORE - 0.138);
    this.addBox(0.90, h1 - 2.25, 0.02, blueBathTileMat, 4.70, Y_1F + 2.25 + (h1 - 2.25) * 0.5, D_STORE - 0.138);

    // Family Hall / Kitchen Partition (z = 6.80, x: 5.80..11.14): wide 1.70 m open archway (x: 6.45..8.15)
    addWallX(Z_HALL_KITCHEN, X_LIVING_E, W_STORE - 0.06, Y_1F, h1, creamWallMat, [{ a: 6.45, b: 8.15 }]);
    addWallTrimRuns(this.scene, {
      axis: 'x',
      fixedCoord: Z_HALL_KITCHEN,
      wallThickness: wallT,
      spanStart: X_LIVING_E,
      spanEnd: W_STORE - 0.08,
      yFloor: Y_1F,
      yCeil: Y_CEIL_1F,
      baseboardMat: woodTrimMat,
      openings: [{ s: 6.45, e: 8.15 }],
      trackGeo: (g) => this.ownedGeos.push(g),
    });
    addDoorFrameTrim(this.scene, {
      axis: 'x',
      fixedCoord: Z_HALL_KITCHEN,
      wallThickness: wallT,
      spanStart: 6.45,
      spanEnd: 8.15,
      yFloor: Y_1F,
      doorHeight: 2.12,
      trimMat: woodTrimMat,
      trackGeo: (g) => this.ownedGeos.push(g),
    });
    this.doorDefs.push({
      id: 'h3_arch_hall_kitchen',
      name: 'Hall -> Kitchen Archway',
      floor: '1F',
      axis: 'x',
      fixedCoord: Z_HALL_KITCHEN,
      spanStart: 6.45,
      spanEnd: 8.15,
    });

    // -------------------------------------------------------------------------
    // 2F EXTERIOR WALLS, BALCONY RAILING & INTERIOR PARTITIONS (Blueprint 2B!)
    // -------------------------------------------------------------------------
    // 2F South Balcony Wooden Slatted Railing (open sky view!)
    const railH = 0.96;
    this.addBox(W_STORE, 0.08, 0.08, darkWoodMat, W_STORE * 0.5, Y_2F + railH, 0.08);
    this.addBox(W_STORE, 0.06, 0.06, darkWoodMat, W_STORE * 0.5, Y_2F + 0.1, 0.08);
    for (let rx = 0.2; rx <= W_STORE - 0.2; rx += 0.24) {
      this.addBox(0.04, railH - 0.12, 0.04, woodTrimMat, rx, Y_2F + railH * 0.52, 0.08);
    }
    this.addStaticCollider(0, W_STORE, Y_2F, Y_2F + 1.4, 0, 0.16);
    // West & East balcony railings
    for (const bx of [0.08, W_STORE - 0.08]) {
      this.addBox(0.08, 0.08, Z_2F_BALCONY_N, darkWoodMat, bx, Y_2F + railH, Z_2F_BALCONY_N * 0.5);
      for (let rz = 0.2; rz < Z_2F_BALCONY_N; rz += 0.24) {
        this.addBox(0.04, railH - 0.12, 0.04, woodTrimMat, bx, Y_2F + railH * 0.52, rz);
      }
      this.addStaticCollider(bx - 0.08, bx + 0.08, Y_2F, Y_2F + 1.4, 0, Z_2F_BALCONY_N);
    }

    // 2F South Wall of Parents' Bedroom (z = 1.35): Sliding Glass Balcony Door (x: 4.50..6.70) + flanking windows!
    addWallX(
      Z_2F_BALCONY_N,
      0,
      W_STORE,
      Y_2F,
      h2,
      creamWallMat,
      [
        { a: 1.4, b: 3.5, sill: 0.78, top: 2.18 },
        { a: 4.5, b: 6.7, sill: 0, top: 2.15 },
        { a: 7.7, b: 9.8, sill: 0.78, top: 2.18 },
      ]
    );
    for (const wx of [2.45, 8.75]) {
      mountWindow(2.1, 1.4, wx, Y_2F + 1.48, Z_2F_BALCONY_N, 0, {
        frameColor: 0x6e4729,
        curtainColor: 0xdce4c6,
        panesX: 2,
      });
    }
    // 2-Leaf Sliding Glass Balcony Door (full-width tracks + fixed right leaf + openable left leaf!)
    this.addBox(2.24, 0.06, 0.12, woodTrimMat, 5.6, Y_2F + 2.12, Z_2F_BALCONY_N);
    this.addBox(2.24, 0.04, 0.12, woodTrimMat, 5.6, Y_2F + 0.02, Z_2F_BALCONY_N);
    // Fixed right leaf (x: 5.58..6.70) on rear track
    this.addBox(1.12, 2.08, 0.036, glassMat, 6.14, Y_2F + 1.04, Z_2F_BALCONY_N - 0.024);
    this.addBox(1.14, 0.06, 0.06, woodTrimMat, 6.14, Y_2F + 2.06, Z_2F_BALCONY_N - 0.024);
    this.addBox(1.14, 0.06, 0.06, woodTrimMat, 6.14, Y_2F + 0.04, Z_2F_BALCONY_N - 0.024);
    this.addBox(0.06, 2.08, 0.06, woodTrimMat, 5.60, Y_2F + 1.04, Z_2F_BALCONY_N - 0.024);
    this.addBox(0.06, 2.08, 0.06, woodTrimMat, 6.68, Y_2F + 1.04, Z_2F_BALCONY_N - 0.024);
    // Sliding left leaf on front track (starts slid open in front of right leaf!)
    const balDoorGroup = new THREE.Group();
    balDoorGroup.position.set(5.6, Y_2F, Z_2F_BALCONY_N + 0.026);
    this.addBox(1.12, 2.08, 0.04, glassMat, -0.54, 1.04, 0, balDoorGroup);
    this.addBox(1.14, 0.06, 0.06, woodTrimMat, -0.54, 2.06, 0, balDoorGroup);
    this.addBox(1.14, 0.06, 0.06, woodTrimMat, -0.54, 0.04, 0, balDoorGroup);
    this.addBox(0.06, 2.08, 0.06, woodTrimMat, -1.08, 1.04, 0, balDoorGroup);
    this.addBox(0.06, 2.08, 0.06, woodTrimMat, 0.0, 1.04, 0, balDoorGroup);
    balDoorGroup.position.x = 6.65;
    this.scene.add(balDoorGroup);
    const balBox: ColliderBox = {
      minX: 4.5,
      maxX: 6.7,
      minY: Y_2F,
      maxY: Y_2F + 2.1,
      minZ: Z_2F_BALCONY_N - 0.09,
      maxZ: Z_2F_BALCONY_N + 0.09,
    };
    const balColIdx = this.doorColliderBoxes.length;
    this.doorColliderBoxes.push(balBox);
    this.doors.push({
      id: 'h3_door_balcony',
      label: 'Balcony Sliding Glass Door',
      kind: 'slideX',
      object: balDoorGroup,
      closedValue: 5.6,
      openValue: 6.65,
      current: 6.65,
      target: 6.65,
      center: new THREE.Vector3(5.6, Y_2F + 1.05, Z_2F_BALCONY_N),
      colliderIdx: balColIdx,
    });
    this.doorDefs.push({
      id: 'h3_door_balcony',
      name: "Parents' Bedroom -> Balcony",
      floor: '2F',
      axis: 'x',
      fixedCoord: Z_2F_BALCONY_N,
      spanStart: 4.5,
      spanEnd: 6.7,
    });

    // 2F North Outer Wall (z = 10.34): Gian's North Window + Jaiko's North Window
    addWallX(
      D_STORE - 0.06,
      0,
      W_STORE,
      Y_2F,
      h2,
      creamWallMat,
      [
        { a: 1.8, b: 3.4, sill: 0.82, top: 2.18 },
        { a: 7.3, b: 9.1, sill: 0.82, top: 2.18 },
      ],
      'h3_2f_north_outer'
    );
    mountWindow(1.6, 1.36, 2.6, Y_2F + 1.5, D_STORE - 0.06, Math.PI, {
      frameColor: 0x6e4729,
      curtainColor: 0xe8eff8,
      panesX: 2,
    });
    mountWindow(1.8, 1.36, 8.2, Y_2F + 1.5, D_STORE - 0.06, Math.PI, {
      frameColor: 0x6e4729,
      curtainColor: 0xf8b8c8,
      panesX: 2,
    });

    // 2F West Outer Wall (x = 0.06): Gian's West Window
    addWallZ(
      0.06,
      Z_2F_BALCONY_N,
      D_STORE,
      Y_2F,
      h2,
      creamWallMat,
      [{ a: 7.45, b: 9.05, sill: 0.82, top: 2.18 }],
      'h3_2f_west_outer'
    );
    mountWindow(1.6, 1.36, 0.06, Y_2F + 1.5, 8.25, Math.PI / 2, {
      frameColor: 0x6e4729,
      curtainColor: 0xe8eff8,
      panesX: 2,
    });

    // 2F East Outer Wall (x = 11.14): Jaiko's East Window
    addWallZ(
      W_STORE - 0.06,
      Z_2F_BALCONY_N,
      D_STORE,
      Y_2F,
      h2,
      creamWallMat,
      [{ a: 7.25, b: 8.85, sill: 0.82, top: 2.18 }],
      'h3_2f_east_outer'
    );
    mountWindow(1.6, 1.36, W_STORE - 0.06, Y_2F + 1.5, 8.05, -Math.PI / 2, {
      frameColor: 0x6e4729,
      curtainColor: 0xf8b8c8,
      panesX: 2,
    });

    // 2F Interior Partitions (Blueprint 2B! ALL DOORS SWING INWARD INTO ROOMS — ZERO HALLWAY BLOCKAGE!)
    // Parents' Bedroom North Wall (z = 4.45): Door x: 4.40..5.65 (1.25 m)
    addWallX(
      Z_2F_PARENTS_N,
      0.06,
      W_STORE - 0.06,
      Y_2F,
      h2,
      creamWallMat,
      [{ a: 4.4, b: 5.65 }],
      'h3_2f_parents_north'
    );
    addWallTrimRuns(this.scene, {
      axis: 'x',
      fixedCoord: Z_2F_PARENTS_N,
      wallThickness: wallT,
      spanStart: 0.08,
      spanEnd: W_STORE - 0.08,
      yFloor: Y_2F,
      yCeil: Y_CEIL_2F,
      baseboardMat: woodTrimMat,
      openings: [{ s: 4.4, e: 5.65 }],
      trackGeo: (g) => this.ownedGeos.push(g),
    });
    // Parents' Bedroom is -Z (South of Z_2F_PARENTS_N) -> openDir: 1 swings -Z INWARD into Parents' Bedroom!
    addSwingDoor('h3_door_parents', "Parents' Bedroom Door", 'x', Z_2F_PARENTS_N, 4.4, 5.65, Y_2F, { openDir: 1 });

    // 2F Hall North Wall (z = 5.75): Gian's Room Door (x: 3.65..4.90, LOCKED with room_key!) + Jaiko's Room Door (x: 5.30..6.45, clear of stairwell!)
    addWallX(
      Z_2F_HALL_N,
      0.06,
      W_STORE - 0.06,
      Y_2F,
      h2,
      creamWallMat,
      [
        { a: 3.65, b: 4.9 },
        { a: 5.3, b: 6.45 },
      ],
      'h3_2f_hall_north'
    );
    addWallTrimRuns(this.scene, {
      axis: 'x',
      fixedCoord: Z_2F_HALL_N,
      wallThickness: wallT,
      spanStart: 0.08,
      spanEnd: W_STORE - 0.08,
      yFloor: Y_2F,
      yCeil: Y_CEIL_2F,
      baseboardMat: woodTrimMat,
      openings: [{ s: 3.65, e: 4.9 }, { s: 5.3, e: 6.45 }],
      trackGeo: (g) => this.ownedGeos.push(g),
    });
    // Gian's Room & Jaiko's Room are +Z (North of Z_2F_HALL_N) -> openDir: -1 swings +Z INWARD into rooms!
    addSwingDoor('h3_door_gian', "Gian's Room Door", 'x', Z_2F_HALL_N, 3.65, 4.9, Y_2F, {
      lockedKeyId: 'room_key',
      openDir: -1,
    });
    addSwingDoor('h3_door_sibling', "Jaiko's Room Door", 'x', Z_2F_HALL_N, 5.3, 6.45, Y_2F, { openDir: -1 });

    // Gian / Jaiko Divider Wall (x = 5.20, z: 5.75..10.34)
    addWallZ(X_2F_GIAN_E, Z_2F_HALL_N, D_STORE - 0.06, Y_2F, h2, creamWallMat);
    addWallTrimRuns(this.scene, {
      axis: 'z',
      fixedCoord: X_2F_GIAN_E,
      wallThickness: wallT,
      spanStart: Z_2F_HALL_N,
      spanEnd: D_STORE - 0.08,
      yFloor: Y_2F,
      yCeil: Y_CEIL_2F,
      baseboardMat: woodTrimMat,
      trackGeo: (g) => this.ownedGeos.push(g),
    });
    // Pastel-pink wallpaper panels inside Jaiko's Room — CLEANLY SEGMENTED AROUND HER DOORWAY [5.30..6.45]!
    pinkWallMat.polygonOffset = true;
    pinkWallMat.polygonOffsetFactor = -1;
    pinkWallMat.polygonOffsetUnits = -1;
    this.addBox(0.02, h2, D_STORE - Z_2F_HALL_N - 0.14, pinkWallMat, X_2F_GIAN_E + 0.078, Y_2F + h2 * 0.5, (Z_2F_HALL_N + D_STORE) * 0.5);
    this.addBox(0.06, h2, 0.02, pinkWallMat, 5.27, Y_2F + h2 * 0.5, Z_2F_HALL_N + 0.078);
    this.addBox(1.15, h2 - 2.12, 0.02, pinkWallMat, 5.875, Y_2F + 2.12 + (h2 - 2.12) * 0.5, Z_2F_HALL_N + 0.078);
    this.addBox(W_STORE - 6.53, h2, 0.02, pinkWallMat, (6.45 + W_STORE - 0.08) * 0.5, Y_2F + h2 * 0.5, Z_2F_HALL_N + 0.078);

    // Room Audit Definitions (every single room on 1F, 2F & Attic 3F!)
    this.roomDefs.push(
      { id: 'shopFloor', name: NAMES.rooms.shopFloor, floor: '1F', anchor: { x: 2.5, z: 1.5 }, bounds: { minX: 0.1, maxX: X_SHOP_STOCK - 0.1, minZ: 0.1, maxZ: Z_SHOP_N - 0.1 } },
      { id: 'storeroom', name: NAMES.rooms.storeroom, floor: '1F', anchor: { x: 9.5, z: 1.2 }, bounds: { minX: X_SHOP_STOCK + 0.1, maxX: W_STORE - 0.1, minZ: 0.1, maxZ: Z_SHOP_N - 0.1 } },
      { id: 'storeTatami', name: NAMES.rooms.storeTatami, floor: '1F', anchor: { x: 3.1, z: 4.1 }, bounds: { minX: 0.1, maxX: X_LIVING_E - 0.1, minZ: Z_SHOP_N + 0.1, maxZ: Z_LIVING_N - 0.1 } },
      { id: 'sideGenkan', name: NAMES.rooms.sideGenkan, floor: '1F', anchor: { x: 10.35, z: 5.1 }, bounds: { minX: X_LIVING_E + 0.1, maxX: W_STORE - 0.1, minZ: Z_SHOP_N + 0.1, maxZ: Z_HALL_KITCHEN - 0.1 } },
      { id: 'storeKitchen', name: NAMES.rooms.storeKitchen, floor: '1F', anchor: { x: 7.0, z: 8.2 }, bounds: { minX: X_LIVING_E + 0.1, maxX: W_STORE - 0.1, minZ: Z_HALL_KITCHEN + 0.1, maxZ: D_STORE - 0.1 } },
      { id: 'storeBath', name: NAMES.rooms.storeBath, floor: '1F', anchor: { x: 2.0, z: 8.2 }, bounds: { minX: 0.1, maxX: X_BATH_TOILET - 0.1, minZ: Z_LIVING_N + 0.1, maxZ: D_STORE - 0.1 } },
      { id: 'storeToilet', name: NAMES.rooms.storeToilet, floor: '1F', anchor: { x: 4.5, z: 8.3 }, bounds: { minX: X_BATH_TOILET + 0.1, maxX: X_LIVING_E - 0.1, minZ: Z_LIVING_N + 0.1, maxZ: D_STORE - 0.1 } },
      { id: 'storeLanding2F', name: NAMES.rooms.storeLanding2F, floor: '2F', anchor: { x: 5.2, z: 5.1 }, bounds: { minX: 0.1, maxX: STAIR_END_X, minZ: Z_2F_PARENTS_N + 0.1, maxZ: Z_2F_HALL_N - 0.1 } },
      { id: 'storeParentsRoom', name: NAMES.rooms.storeParentsRoom, floor: '2F', anchor: { x: 5.4, z: 2.9 }, bounds: { minX: 0.1, maxX: W_STORE - 0.1, minZ: Z_2F_BALCONY_N + 0.1, maxZ: Z_2F_PARENTS_N - 0.1 } },
      { id: 'storeBalcony', name: NAMES.rooms.balcony, floor: '2F', anchor: { x: 5.6, z: 0.72 }, bounds: { minX: 0.16, maxX: W_STORE - 0.16, minZ: 0.16, maxZ: Z_2F_BALCONY_N - 0.1 } },
      { id: 'gianRoom', name: NAMES.rooms.gianRoom, floor: '2F', anchor: { x: 2.7, z: 7.4 }, bounds: { minX: 0.1, maxX: X_2F_GIAN_E - 0.1, minZ: Z_2F_HALL_N + 0.1, maxZ: D_STORE - 0.1 } },
      { id: 'siblingRoom', name: NAMES.rooms.siblingRoom, floor: '2F', anchor: { x: 7.8, z: 7.6 }, bounds: { minX: X_2F_GIAN_E + 0.1, maxX: W_STORE - 0.1, minZ: Z_2F_HALL_N + 0.1, maxZ: D_STORE - 0.1 } },
      { id: 'attic', name: NAMES.rooms.attic, floor: 'ATTIC', anchor: { x: 5.4, z: 5.1 }, bounds: { minX: 1.8, maxX: 9.4, minZ: 2.4, maxZ: 8.0 } }
    );
  }

  // =========================================================================
  // 2. EAST-WEST STAIRCASE (1F -> 2F), PULL-DOWN ATTIC LADDER & ATTIC SHELL
  // =========================================================================
  private buildStaircaseAndAttic(): void {
    const treadMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#c48f58', roughness: 0.72 }));
    const railMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#5c3c22', roughness: 0.74 }));
    const atticWoodMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#9c7348', roughness: 0.86 }));
    const rafterMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#6b4a2a', roughness: 0.84 }));
    const underStairWallMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#efe6d4', roughness: 0.84 }));

    // 2A. Realistic 14-step Sculpted East-West Wooden Staircase (shifted WEST so Side Genkan has a proper ~2.3m hallway first!)
    const steps = 14;
    const stairZ = (STAIR_MIN_Z + STAIR_MAX_Z) * 0.5;
    const stairW = STAIR_MAX_Z - STAIR_MIN_Z; // 1.02 m (1.16 m world!)
    const runLen = STAIR_START_X - STAIR_END_X; // 2.40 m (2.74 m world!)
    const riseTotal = Y_2F - Y_1F; // 3.10 m
    const stepX = runLen / steps;
    const stepY = riseTotal / steps;
    const riserMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#e6d8be', roughness: 0.78 }));
    const stringerMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#7a5230', roughness: 0.72 }));

    for (let i = 0; i < steps; i++) {
      const sx = STAIR_START_X - (i + 0.5) * stepX;
      const topY = Y_1F + (i + 1) * stepY;
      // Closed vertical riser board + solid step carriage
      this.addBox(stepX, stepY, stairW - 0.06, riserMat, sx, topY - stepY * 0.5, stairZ);
      // Overhanging oak stair tread with bullnose nosing lip
      this.addBox(stepX + 0.045, 0.042, stairW + 0.01, treadMat, sx + 0.012, topY - 0.02, stairZ);
    }

    // Diagonal outer wooden stringer beams + sloped handrails + turned vertical balusters + carved newel posts
    const slopeLen = Math.hypot(runLen, riseTotal);
    const slopeAng = Math.atan2(riseTotal, runLen);
    const stairMidX = (STAIR_START_X + STAIR_END_X) * 0.5;
    const stairMidY = (Y_1F + Y_2F) * 0.5;
    for (const rz of [STAIR_MIN_Z + 0.035, STAIR_MAX_Z - 0.035]) {
      // Side wooden stringer carriage
      const stringer = this.addBox(slopeLen + 0.14, 0.24, 0.05, stringerMat, stairMidX, stairMidY - 0.08, rz);
      stringer.rotation.z = -slopeAng;
      // Molded wooden handrail
      const rail = this.addBox(slopeLen + 0.12, 0.058, 0.062, railMat, stairMidX, stairMidY + 0.86, rz);
      rail.rotation.z = -slopeAng;
      // Carved bottom newel post + decorative cap
      this.addBox(0.09, 0.98, 0.09, railMat, STAIR_START_X + 0.02, Y_1F + 0.49, rz);
      this.addBox(0.115, 0.04, 0.115, treadMat, STAIR_START_X + 0.02, Y_1F + 0.99, rz);
      // Carved top newel post + cap
      this.addBox(0.09, 0.98, 0.09, railMat, STAIR_END_X - 0.02, Y_2F + 0.49, rz);
      this.addBox(0.115, 0.04, 0.115, treadMat, STAIR_END_X - 0.02, Y_2F + 0.99, rz);
      // Vertical balusters every 2 steps along the stair run
      for (let i = 1; i < steps; i += 2) {
        const bx = STAIR_START_X - i * stepX;
        const byBase = Y_1F + i * stepY;
        this.addBox(0.032, 0.86, 0.032, railMat, bx, byBase + 0.43, rz);
      }
    }

    // 2F Stairwell Guard Railings (North, South, East edges of opening x: STAIR_END_X..STAIR_START_X+0.1)
    const wellMaxX = STAIR_START_X + 0.1;
    const wellW = wellMaxX - STAIR_END_X;
    const wellMidX = (STAIR_END_X + wellMaxX) * 0.5;
    this.addBox(wellW + 0.04, 0.06, 0.06, railMat, wellMidX, Y_2F + 0.9, STAIR_MIN_Z);
    this.addBox(wellW + 0.04, 0.06, 0.06, railMat, wellMidX, Y_2F + 0.9, STAIR_MAX_Z);
    this.addBox(0.06, 0.06, stairW + 0.04, railMat, wellMaxX, Y_2F + 0.9, stairZ);
    for (let px = STAIR_END_X + 0.18; px <= wellMaxX - 0.05; px += 0.34) {
      this.addBox(0.038, 0.9, 0.038, railMat, px, Y_2F + 0.45, STAIR_MIN_Z);
      this.addBox(0.038, 0.9, 0.038, railMat, px, Y_2F + 0.45, STAIR_MAX_Z);
    }
    this.addStaticCollider(STAIR_END_X, wellMaxX + 0.05, Y_2F, Y_2F + 1.2, STAIR_MIN_Z - 0.05, STAIR_MIN_Z + 0.05);
    this.addStaticCollider(STAIR_END_X, wellMaxX + 0.05, Y_2F, Y_2F + 1.2, STAIR_MAX_Z - 0.05, STAIR_MAX_Z + 0.05);
    this.addStaticCollider(wellMaxX - 0.04, wellMaxX + 0.06, Y_2F, Y_2F + 1.2, STAIR_MIN_Z, STAIR_MAX_Z);

    // 1F Under-Stairs Closet enclosure beneath the upper West stair half (x: STAIR_END_X..STAIR_END_X+1.05, opening North!)
    this.addBox(0.08, 1.9, stairW, underStairWallMat, STAIR_END_X, Y_1F + 0.95, stairZ);
    this.addBox(1.05, 1.5, 0.08, underStairWallMat, STAIR_END_X + 0.525, Y_1F + 0.75, STAIR_MIN_Z + 0.04);
    this.addStaticCollider(STAIR_END_X - 0.04, STAIR_END_X + 1.05, Y_1F, Y_1F + 1.65, STAIR_MIN_Z, STAIR_MIN_Z + 0.12);

    // 2B. Pull-Down Attic Hatch & Folding Timber Ladder in 2F Hallway (x: 2.15..4.15, z: 4.62..5.62)
    const ladderZ = (ATTIC_LADDER_MIN_Z + ATTIC_LADDER_MAX_Z) * 0.5; // 5.12
    this.addBox(2.08, 0.08, 1.06, railMat, (ATTIC_LADDER_START_X + ATTIC_LADDER_END_X) * 0.5, Y_CEIL_2F - 0.02, ladderZ);
    // Pull cord hanging down from hatch
    this.addBox(0.016, 0.88, 0.016, this.trackMat(new THREE.MeshStandardMaterial({ color: '#e6d8b8' })), 2.45, Y_CEIL_2F - 0.45, ladderZ);

    this.atticLadderPivot = new THREE.Group();
    this.atticLadderPivot.position.set(ATTIC_LADDER_END_X, Y_CEIL_2F, ladderZ);
    const ladLen = Math.hypot(ATTIC_LADDER_END_X - ATTIC_LADDER_START_X, Y_ATTIC - Y_2F); // ~3.56 m
    // Ladder rails & 10 rungs extend along -X when swung down (rotate around Z!)
    this.addBox(ladLen, 0.06, 0.05, atticWoodMat, -ladLen * 0.5, -0.04, -0.26, this.atticLadderPivot);
    this.addBox(ladLen, 0.06, 0.05, atticWoodMat, -ladLen * 0.5, -0.04, 0.26, this.atticLadderPivot);
    for (let r = 0; r < 10; r++) {
      const rx = -0.28 - r * ((ladLen - 0.52) / 9);
      this.addBox(0.045, 0.035, 0.52, treadMat, rx, -0.04, 0, this.atticLadderPivot);
    }
    this.atticLadderPivot.rotation.z = this.atticOpen ? 0.94 : 0.0;
    this.scene.add(this.atticLadderPivot);

    // 2C. Attic 3F Shell (x: 1.6..9.6, z: 2.2..8.2, Y_ATTIC = 6.30, pitched timber rafters!)
    const aMinX = 1.6;
    const aMaxX = 9.6;
    const aMinZ = 2.2;
    const aMaxZ = 8.2;
    const aW = aMaxX - aMinX; // 8.0
    const aD = aMaxZ - aMinZ; // 6.0
    const aCx = (aMinX + aMaxX) * 0.5; // 5.6
    const aCz = (aMinZ + aMaxZ) * 0.5; // 5.2

    // Attic timber floorboards (around the hatch opening x: 2.15..4.15, z: 4.72..5.48)
    this.addBox(aW, 0.05, ATTIC_LADDER_MIN_Z - aMinZ, atticWoodMat, aCx, Y_ATTIC - 0.025, (aMinZ + ATTIC_LADDER_MIN_Z) * 0.5);
    this.addBox(aW, 0.05, aMaxZ - ATTIC_LADDER_MAX_Z, atticWoodMat, aCx, Y_ATTIC - 0.025, (ATTIC_LADDER_MAX_Z + aMaxZ) * 0.5);
    this.addBox(ATTIC_LADDER_START_X - aMinX, 0.05, ATTIC_LADDER_MAX_Z - ATTIC_LADDER_MIN_Z, atticWoodMat, (aMinX + ATTIC_LADDER_START_X) * 0.5, Y_ATTIC - 0.025, ladderZ);
    this.addBox(aMaxX - ATTIC_LADDER_END_X, 0.05, ATTIC_LADDER_MAX_Z - ATTIC_LADDER_MIN_Z, atticWoodMat, (ATTIC_LADDER_END_X + aMaxX) * 0.5, Y_ATTIC - 0.025, ladderZ);

    // Attic low knee walls + perimeter colliders
    const kneeH = 1.15;
    this.addBox(aW, kneeH, 0.14, rafterMat, aCx, Y_ATTIC + kneeH * 0.5, aMinZ);
    this.addBox(aW, kneeH, 0.14, rafterMat, aCx, Y_ATTIC + kneeH * 0.5, aMaxZ);
    this.addBox(0.14, kneeH + 1.2, aD, rafterMat, aMinX, Y_ATTIC + (kneeH + 1.2) * 0.5, aCz);
    this.addBox(0.14, kneeH + 1.2, aD, rafterMat, aMaxX, Y_ATTIC + (kneeH + 1.2) * 0.5, aCz);
    this.addStaticCollider(aMinX, aMaxX, Y_ATTIC, Y_ATTIC + 2.5, aMinZ - 0.1, aMinZ + 0.12);
    this.addStaticCollider(aMinX, aMaxX, Y_ATTIC, Y_ATTIC + 2.5, aMaxZ - 0.12, aMaxZ + 0.1);
    this.addStaticCollider(aMinX - 0.1, aMinX + 0.12, Y_ATTIC, Y_ATTIC + 2.5, aMinZ, aMaxZ);
    this.addStaticCollider(aMaxX - 0.12, aMaxX + 0.1, Y_ATTIC, Y_ATTIC + 2.5, aMinZ, aMaxZ);

    // Pitched Attic Roof Slopes & Exposed Timber Rafters
    const roofPeakY = Y_ATTIC + 2.55;
    const halfD = aD * 0.5;
    const roofSlope = Math.hypot(halfD, roofPeakY - (Y_ATTIC + kneeH));
    const roofAng = Math.atan2(roofPeakY - (Y_ATTIC + kneeH), halfD);
    const roofS = this.addBox(aW + 0.2, 0.12, roofSlope, rafterMat, aCx, (Y_ATTIC + kneeH + roofPeakY) * 0.5, aCz - halfD * 0.5);
    roofS.rotation.x = -roofAng;
    const roofN = this.addBox(aW + 0.2, 0.12, roofSlope, rafterMat, aCx, (Y_ATTIC + kneeH + roofPeakY) * 0.5, aCz + halfD * 0.5);
    roofN.rotation.x = roofAng;
    for (let rx = aMinX + 1.0; rx <= aMaxX - 1.0; rx += 1.5) {
      const b1 = this.addBox(0.12, 0.14, roofSlope, darkWoodMat(this), rx, (Y_ATTIC + kneeH + roofPeakY) * 0.5 - 0.06, aCz - halfD * 0.5);
      b1.rotation.x = -roofAng;
      const b2 = this.addBox(0.12, 0.14, roofSlope, darkWoodMat(this), rx, (Y_ATTIC + kneeH + roofPeakY) * 0.5 - 0.06, aCz + halfD * 0.5);
      b2.rotation.x = roofAng;
    }

    function darkWoodMat(self: CornerStoreInteriorScene): THREE.Material {
      return self.trackMat(new THREE.MeshStandardMaterial({ color: '#583b22', roughness: 0.85 }));
    }
  }

  // =========================================================================
  // 3. 1F SHOP FLOOR & EAST STOCK BAY PROPS (Blueprint 2A & 2D!)
  // =========================================================================
  private buildShopAndStockBayProps(): void {
    const metalMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#7a848e', roughness: 0.36, metalness: 0.58 }));
    const darkWoodMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#6b4528', roughness: 0.78 }));
    const shelfBoardMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#c89962', roughness: 0.72 }));

    // 3A. Rolling Shutter Wall Crank (West wall near Front Rolling Shutter)
    const crankGrp = new THREE.Group();
    crankGrp.position.set(0.14, Y_1F + 1.12, 0.72);
    this.addBox(0.08, 0.24, 0.18, metalMat, 0, 0, 0, crankGrp);
    const crankPivot = new THREE.Group();
    crankPivot.position.set(0.06, 0, 0);
    this.addBox(0.04, 0.28, 0.04, metalMat, 0.04, 0.12, 0, crankPivot);
    this.addBox(0.12, 0.04, 0.04, darkWoodMat, 0.1, 0.24, 0, crankPivot);
    crankGrp.add(crankPivot);
    this.shutterCrankHandle = crankPivot;
    this.scene.add(crankGrp);

    // 3B. Stocked Warm-Wood Shop Gondolas (Blueprint 2D: Gian's Mother's Shop!)
    const gondolaWest = buildDetailedStoreGondola({ length: 1.85, height: 1.88, depth: 0.48, frameStyle: 'wood', theme: 'grocery', singleSided: true });
    gondolaWest.position.set(0.32, Y_1F, 1.95);
    gondolaWest.rotation.y = Math.PI / 2;
    this.scene.add(gondolaWest);
    this.addStaticCollider(0.08, 0.58, Y_1F, Y_1F + 1.92, 1.02, 2.88);

    const gondolaNW = buildDetailedStoreGondola({ length: 1.75, height: 1.88, depth: 0.48, frameStyle: 'wood', theme: 'snacks', singleSided: true });
    gondolaNW.position.set(1.88, Y_1F, 3.1);
    gondolaNW.rotation.y = Math.PI;
    this.scene.add(gondolaNW);
    this.addStaticCollider(1.0, 2.76, Y_1F, Y_1F + 1.92, 2.84, 3.34);

    // 3C. Central Wooden Shop Counter + Vintage Cash Register (Part 1 + Store Key) + Portable Battery Radio!
    const counter = buildSculptedStoreCounter(1.96, 0.64);
    counter.position.set(4.65, Y_1F, 1.88);
    counter.rotation.y = Math.PI;
    this.scene.add(counter);
    this.addStaticCollider(3.66, 5.64, Y_1F, Y_1F + 0.92, 1.54, 2.22);

    const reg = buildDetailedCashRegister();
    reg.position.set(4.22, Y_1F + 0.9, 1.88);
    this.scene.add(reg);
    this.registerDrawerMesh = this.addBox(0.34, 0.08, 0.24, metalMat, 4.22, Y_1F + 0.95, this.registerOpen ? 2.12 : 1.94);
    this.addCollectiblePart(
      'part_h3_register',
      NAMES.parts.registerPart,
      'shopFloor',
      new THREE.Vector3(4.22, Y_1F + 1.06, 2.12),
      '#68d8ff',
      () => this.registerOpen
    );

    // Portable Battery Radio (carryable & throwable attractor!)
    this.radioMesh = new THREE.Group();
    const radBodyMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#d84e3e', roughness: 0.42 }));
    const radGrillMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#2b2d30', roughness: 0.65 }));
    this.radioLedMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#52ff78',
        emissive: '#38e862',
        emissiveIntensity: this.radio.on ? 1.8 : 0.0,
      })
    );
    this.addBox(0.32, 0.18, 0.13, radBodyMat, 0, 0, 0, this.radioMesh);
    this.addBox(0.16, 0.12, 0.02, radGrillMat, -0.05, 0, 0.068, this.radioMesh);
    this.addBox(0.08, 0.04, 0.02, this.trackMat(new THREE.MeshStandardMaterial({ color: '#f4ecc8' })), 0.09, 0.03, 0.068, this.radioMesh);
    this.addBox(0.022, 0.022, 0.022, this.radioLedMat, 0.12, -0.04, 0.068, this.radioMesh);
    this.addBox(0.24, 0.02, 0.02, metalMat, 0, 0.12, 0, this.radioMesh);
    this.radioMesh.position.copy(this.radio.position);
    this.radioMesh.visible = !this.radio.carried && this.radio.indoor;
    this.scene.add(this.radioMesh);

    // 3D. Glass-Door Drinks Fridge (Front-Right of Shop, creates walk-in chill fog zone!)
    const drinksFridge = buildDetailedDrinksFridge();
    drinksFridge.position.set(6.45, Y_1F, 0.42);
    drinksFridge.rotation.y = 0;
    this.scene.add(drinksFridge);
    this.addStaticCollider(5.92, 6.98, Y_1F, Y_1F + 1.98, 0.12, 0.74);

    // 3E. Ice-Cream Freezer Chest against East Stock Partition (Part 3 + Hide Spot #4!)
    const freezer = buildDetailedFreezerChest();
    freezer.group.position.set(8.14, Y_1F, 2.42);
    freezer.group.rotation.y = -Math.PI / 2;
    this.scene.add(freezer.group);
    this.freezerLidPivot = freezer.lidPivot;
    this.freezerLidPivot.rotation.x = this.freezerOpen ? -1.25 : 0;
    this.addStaticCollider(7.8, 8.52, Y_1F, Y_1F + 0.88, 1.82, 3.02);
    this.addCollectiblePart(
      'part_h3_freezer',
      NAMES.parts.freezerPart,
      'shopFloor',
      new THREE.Vector3(8.14, Y_1F + 0.94, 2.42),
      '#80ecff',
      () => this.freezerOpen
    );

    // 3F. East Stock/Storeroom Bay (x: 8.60..11.2, z: 0.0..3.4)
    // High Stock Shelf against East wall (x=10.76, z=2.05, top deck y = Y_1F + 1.90 -> Part 2!)
    const shelfX = 10.76;
    const shelfZ = 2.05;
    for (const [px, pz] of [
      [-0.26, -0.62],
      [0.26, -0.62],
      [-0.26, 0.62],
      [0.26, 0.62],
    ] as const) {
      this.addBox(0.07, 2.15, 0.07, darkWoodMat, shelfX + px, Y_1F + 1.075, shelfZ + pz);
    }
    for (const sy of [0.55, 1.22, 1.88]) {
      this.addBox(0.58, 0.055, 1.32, shelfBoardMat, shelfX, Y_1F + sy, shelfZ);
    }
    this.addStaticCollider(10.44, 11.12, Y_1F, Y_1F + 2.2, 1.36, 2.74);
    this.addCollectiblePart(
      'part_h3_high_shelf',
      NAMES.parts.highShelfPart,
      'storeroom',
      new THREE.Vector3(10.68, Y_1F + 2.04, 2.05),
      '#ffd858',
      () => true
    );

    // Corner Note Crate for Lore Note #4 (x=10.74, z=0.52)
    const noteCrate = buildSlattedDeliveryCrate(0xc49456, 0.6);
    noteCrate.position.set(10.74, Y_1F, 0.52);
    this.scene.add(noteCrate);
    this.addStaticCollider(10.42, 11.08, Y_1F, Y_1F + 0.62, 0.2, 0.84);

    // 3 Pushable / Stackable Delivery Crates (climbable +0.60 m each to reach Part 2!)
    const defaultCrates: Array<{ id: string; label: string; pos: [number, number, number]; tint: number }> = [
      { id: 'h3_crate_1', label: 'Delivery Crate A', pos: [9.14, Y_1F, 2.96], tint: 0xc89656 },
      { id: 'h3_crate_2', label: 'Delivery Crate B', pos: [9.82, Y_1F, 2.96], tint: 0xbd8a4c },
      { id: 'h3_crate_3', label: 'Delivery Crate C', pos: [9.14, Y_1F, 2.28], tint: 0xd0a060 },
    ];
    for (const dc of defaultCrates) {
      const savedPos = this.options.savedState?.cratePositions?.[dc.id];
      const pos = savedPos
        ? new THREE.Vector3(
            THREE.MathUtils.clamp(savedPos.x, X_SHOP_STOCK + 0.35, W_STORE - 0.35),
            savedPos.y,
            THREE.MathUtils.clamp(savedPos.z, 0.35, Z_SHOP_N - 0.35)
          )
        : new THREE.Vector3(...dc.pos);
      const mesh = buildSlattedDeliveryCrate(dc.tint, 0.6);
      mesh.position.copy(pos);
      this.scene.add(mesh);
      this.crates.push({
        id: dc.id,
        label: dc.label,
        mesh,
        position: pos,
        stackIndex: pos.y > Y_1F + 0.4 ? 2 : 0,
        width: 0.6,
        height: 0.6,
        depth: 0.6,
      });
    }
  }

  // =========================================================================
  // 4. 1F LIVING ROOM, FAMILY HALL, KITCHEN, BATHROOM & TOILET (Blueprint 2A & 2D!)
  // =========================================================================
  private buildGroundLivingKitchenAndWetRooms(): void {
    const woodMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#a87442', roughness: 0.72 }));
    const darkWoodMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#5c3d22', roughness: 0.78 }));
    const plantPotMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#b86840', roughness: 0.82 }));
    const leafMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#4d8e46', roughness: 0.84 }));
    const brassMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#e4be4a', roughness: 0.28, metalness: 0.82 }));

    // 4A. Middle-Left Tatami Living Room (x: 0..5.8, z: 3.4..7.2)
    // Retro CRT TV on wooden cabinet against West wall (x=0.44, z=5.30, facing +X, Attractor!)
    const tvGrp = new THREE.Group();
    tvGrp.position.set(0.44, Y_1F, 5.3);
    this.addBox(0.54, 0.48, 1.06, woodMat, 0, 0.24, 0, tvGrp);
    this.addBox(0.42, 0.46, 0.64, darkWoodMat, -0.02, 0.71, 0, tvGrp);
    this.tvScreenMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: this.tvOn ? '#d0ecff' : '#262e36',
        emissive: '#8fd2ff',
        emissiveIntensity: this.tvOn ? 1.15 : 0.0,
        roughness: 0.22,
      })
    );
    this.addBox(0.03, 0.34, 0.48, this.tvScreenMat, 0.19, 0.72, -0.04, tvGrp);
    this.scene.add(tvGrp);
    this.addStaticCollider(0.1, 0.78, Y_1F, Y_1F + 1.05, 4.74, 5.86);

    // Olive-Green Sofa facing -X toward TV (x=2.12, z=5.12, Blueprint 2A & 2D!)
    const sofa = buildOliveGreenSofa();
    sofa.position.set(2.12, Y_1F, 5.12);
    sofa.rotation.y = -Math.PI / 2;
    this.scene.add(sofa);
    this.addStaticCollider(1.78, 2.48, Y_1F, Y_1F + 0.92, 4.32, 5.92);

    // Sculpted Kotatsu Table in East-Center of Tatami Room (Hide Spot #2 + Lore Note #5!)
    const kotatsu = buildSculptedKotatsu(0xd47a44);
    kotatsu.position.set(4.18, Y_1F, 5.05);
    this.scene.add(kotatsu);
    this.addStaticCollider(3.72, 4.64, Y_1F, Y_1F + 0.4, 4.58, 5.52);

    // Stocked Wooden Bookshelf against East partition (x=5.48, z=6.32, facing -X)
    const livingShelf = buildSculptedBookshelfWithBooks({ width: 0.92, height: 1.76, depth: 0.36, woodHex: 0xa8703c });
    livingShelf.position.set(5.48, Y_1F, 6.32);
    livingShelf.rotation.y = -Math.PI / 2;
    this.scene.add(livingShelf);
    this.addStaticCollider(5.26, 5.74, Y_1F, Y_1F + 1.82, 5.84, 6.8);

    // Ornate Butsudan Family Altar flush against North wall (x=3.55, z=6.86, hides room_key!)
    const altar = buildSculptedButsudanAltar();
    altar.position.set(3.55, Y_1F, 6.86);
    altar.rotation.y = Math.PI;
    this.scene.add(altar);
    this.addStaticCollider(3.15, 3.95, Y_1F, Y_1F + 1.65, 6.6, 7.14);
    this.altarKeyMesh = this.addBox(0.14, 0.03, 0.05, brassMat, 3.55, Y_1F + 0.08, 6.54);
    this.altarKeyMesh.visible = !this.ownedKeys.has('room_key');

    // Karaoke Rig in NW corner (Crooner's home spot!)
    const karaoke = buildSculptedKaraokeRig();
    karaoke.position.set(0.56, Y_1F, 6.68);
    karaoke.rotation.y = Math.PI * 0.25;
    this.scene.add(karaoke);
    this.addStaticCollider(0.14, 0.98, Y_1F, Y_1F + 1.28, 6.32, 7.08);

    // 4B. 1F Family Hall & Lengthened Side Genkan Entrance Hallway (x: 5.8..11.2, z: 3.4..6.8)
    // Woven hallway runner rug leading from Side Genkan toward the staircase
    const runnerMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#c85e46', roughness: 0.92 }));
    const runnerTrimMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#eedab4', roughness: 0.92 }));
    this.addBox(1.18, 0.014, 0.82, runnerMat, 9.56, Y_1F + 0.008, 5.12);
    this.addBox(1.22, 0.010, 0.88, runnerTrimMat, 9.56, Y_1F + 0.005, 5.12);
    // Framed Japanese landscape art along South entrance hall wall
    this.addBox(0.76, 0.56, 0.036, woodMat, 9.45, Y_1F + 1.56, 3.50);
    this.addBox(0.64, 0.44, 0.042, this.trackMat(new THREE.MeshStandardMaterial({ color: '#dcecf4', roughness: 0.72 })), 9.45, Y_1F + 1.56, 3.505);
    // Shoe cabinet along South-East wall
    this.addBox(0.88, 0.86, 0.36, woodMat, 10.55, Y_1F + 0.43, 3.68);
    this.addStaticCollider(10.08, 11.02, Y_1F, Y_1F + 0.9, 3.46, 3.90);
    // Decorative potted plant near North-East Hall corner
    this.addBox(0.28, 0.34, 0.28, plantPotMat, 10.75, Y_1F + 0.17, 6.42);
    const bush = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.26, 10, 8)), leafMat);
    bush.position.set(10.75, Y_1F + 0.54, 6.42);
    this.scene.add(bush);
    this.addStaticCollider(10.52, 10.98, Y_1F, Y_1F + 0.82, 6.18, 6.66);

    // 4C. NE Kitchen / Dining (x: 5.8..11.2, z: 6.8..10.4, Blueprint 2A & 2D!)
    const kitchenCounter = buildDetailedKitchenCounter(2.65);
    kitchenCounter.position.set(8.15, Y_1F, 9.96);
    kitchenCounter.rotation.y = Math.PI;
    this.scene.add(kitchenCounter);
    this.addStaticCollider(6.8, 9.5, Y_1F, Y_1F + 0.95, 9.6, 10.32);

    const fridge = new THREE.Group();
    buildSculptedRetroFridge(fridge, this.propTex);
    fridge.position.set(10.58, Y_1F, 9.92);
    fridge.rotation.y = Math.PI;
    this.scene.add(fridge);
    this.addStaticCollider(10.14, 11.06, Y_1F, Y_1F + 1.85, 9.48, 10.32);

    // Oak Dining Table + 4 Chairs (Lore Note #2 rests on top!)
    const dining = buildSculptedDiningSet();
    dining.position.set(8.45, Y_1F, 8.2);
    this.scene.add(dining);
    this.addStaticCollider(7.82, 9.08, Y_1F, Y_1F + 0.8, 7.72, 8.68);

    // 4D. NW Sky-Blue Bathroom (UB) (x: 0..3.6, z: 7.2..10.4) — ALL props accurately oriented!
    // Ofuro tub sits in NE corner: back spout (+Z) flush against North wall, aqua front apron (-X) facing open room!
    const tub = new THREE.Group();
    buildSculptedOfuroBathtub(tub, this.propTex);
    tub.position.set(2.74, Y_1F, 9.54);
    tub.rotation.y = 0;
    this.scene.add(tub);
    this.addStaticCollider(2.04, 3.46, Y_1F, Y_1F + 0.68, 8.88, 10.22);

    // Slatted hinoki wood bath duckboard (sunoko) right on the step-in west side of the tub
    const bathDuckboard = new THREE.Group();
    buildSculptedBathDuckboard(bathDuckboard, this.propTex);
    bathDuckboard.position.set(1.74, Y_1F, 9.48);
    this.scene.add(bathDuckboard);

    // Bath Wash Area mounted flush on West wall: -Math.PI/2 rotates local -Z (mirror, mixer, shower head, stool) to face +X into room!
    const washArea = new THREE.Group();
    buildSculptedBathWashArea(washArea, this.propTex);
    washArea.position.set(0.46, Y_1F, 8.68);
    washArea.rotation.y = -Math.PI / 2;
    this.scene.add(washArea);
    this.addStaticCollider(0.08, 0.82, Y_1F, Y_1F + 1.2, 8.22, 9.14);

    // 4E. N-Center Separate Toilet Room (x: 3.6..5.8, z: 7.2..10.4) — ALL props accurately oriented!
    // Ceramic toilet: local +Z is cistern back wall, local -Z is bowl front -> rotation.y = 0 faces SOUTH toward door!
    const toilet = new THREE.Group();
    buildSculptedToilet(toilet, this.propTex);
    toilet.position.set(4.26, Y_1F, 9.90);
    toilet.rotation.y = 0;
    this.scene.add(toilet);
    this.addStaticCollider(3.96, 4.58, Y_1F, Y_1F + 0.9, 9.46, 10.28);

    // Toilet accessories (TP holder on West wall + woven floor mat around bowl) matched to toilet pose!
    const toiletAcc = new THREE.Group();
    buildSculptedToiletAccessories(toiletAcc, this.propTex);
    toiletAcc.position.set(4.26, Y_1F, 9.90);
    toiletAcc.rotation.y = 0;
    this.scene.add(toiletAcc);

    // Compact washroom vanity on East wall: local -Z is cabinet/sink front -> +Math.PI/2 faces WEST (-X) into room!
    const toiletVanity = new THREE.Group();
    buildSculptedWashroomVanity(toiletVanity, this.propTex);
    toiletVanity.scale.set(0.76, 0.92, 0.80);
    toiletVanity.position.set(5.42, Y_1F, 8.58);
    toiletVanity.rotation.y = Math.PI / 2;
    this.scene.add(toiletVanity);
    this.addStaticCollider(5.12, 5.74, Y_1F, Y_1F + 0.95, 8.16, 9.0);
  }

  // =========================================================================
  // 5. 2F BEDROOMS, BALCONY & ATTIC 3F PROPS (Blueprint 2B & 2D!)
  // =========================================================================
  private buildSecondFloorAndAtticProps(): void {
    const woodMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#b47f4d', roughness: 0.72 }));
    const chestMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#d45a3c', roughness: 0.62 }));
    const goldMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#e8c44c', roughness: 0.3, metalness: 0.7 }));
    const cardboardMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#b89464', roughness: 0.9 }));
    const looseBoardMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#865e36', roughness: 0.86 }));
    const pinkRugMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#f6c8d8', roughness: 0.94 }));
    const plantPotMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#b86840', roughness: 0.82 }));
    const leafMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#4d8e46', roughness: 0.84 }));

    // 5A. 2F South Balcony potted plant (East end, Blueprint 2B!)
    this.addBox(0.32, 0.36, 0.32, plantPotMat, 10.55, Y_2F + 0.18, 0.65);
    const balBush = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.28, 10, 8)), leafMat);
    balBush.position.set(10.55, Y_2F + 0.56, 0.65);
    this.scene.add(balBush);
    this.addStaticCollider(10.25, 10.85, Y_2F, Y_2F + 0.9, 0.35, 0.95);

    // 5B. 2F South Full-Width Parents' Bedroom (x: 0..11.2, z: 1.35..4.45, Blueprint 2B & 2D!)
    const parentsBed = buildSculptedFutonSet({ width: 1.75, length: 2.05, quiltHex: 0x86a468 });
    parentsBed.position.set(1.48, Y_2F, 2.95);
    parentsBed.rotation.y = Math.PI / 2;
    this.scene.add(parentsBed);
    this.addStaticCollider(0.25, 2.65, Y_2F, Y_2F + 0.45, 2.02, 3.88);

    // Parents' Study/Vanity Desk along North-East wall
    const parentsDesk = buildMangaArtistDesk();
    parentsDesk.position.set(8.45, Y_2F, 4.02);
    parentsDesk.rotation.y = Math.PI;
    this.scene.add(parentsDesk);
    this.addStaticCollider(7.8, 9.1, Y_2F, Y_2F + 0.95, 3.68, 4.38);

    // Tall Paneled Wooden Wardrobe flush against East wall
    const parentsWardrobe = buildPaneledWardrobe({
      width: 1.32,
      height: 2.05,
      depth: 0.62,
      bodyHex: 0xb67e48,
      panelHex: 0x9c6838,
    });
    parentsWardrobe.position.set(10.66, Y_2F, 2.95);
    parentsWardrobe.rotation.y = -Math.PI / 2;
    this.scene.add(parentsWardrobe);
    this.addStaticCollider(10.3, 11.08, Y_2F, Y_2F + 2.1, 2.25, 3.65);

    // 5C. 2F Central Hallway Linen Cabinet (far West end, clear of walkway!)
    this.addBox(0.56, 1.12, 0.92, woodMat, 0.42, Y_2F + 0.56, 5.1);
    this.addStaticCollider(0.1, 0.74, Y_2F, Y_2F + 1.15, 4.62, 5.58);

    // 5D. 2F NW Gian's Room (x: 0..5.2, z: 5.75..10.4, Blueprint 2B & 2D!)
    const gianBed = buildSculptedBunkBed();
    gianBed.position.set(0.85, Y_2F, 9.05);
    this.scene.add(gianBed);
    this.addStaticCollider(0.16, 1.54, Y_2F, Y_2F + 1.85, 7.98, 10.12);

    // Boy's Study Desk + Chair in NE corner (Lore Note #3 on top!)
    const gianDesk = buildMangaArtistDesk();
    gianDesk.position.set(4.35, Y_2F, 9.78);
    gianDesk.rotation.y = Math.PI;
    this.scene.add(gianDesk);
    this.addStaticCollider(3.72, 4.98, Y_2F, Y_2F + 0.95, 9.4, 10.22);

    // Stocked Manga Bookshelf against West-South wall
    const gianShelf = buildSculptedBookshelfWithBooks({ width: 0.96, height: 1.78, depth: 0.36, woodHex: 0xaa7240 });
    gianShelf.position.set(0.34, Y_2F, 6.85);
    gianShelf.rotation.y = Math.PI / 2;
    this.scene.add(gianShelf);
    this.addStaticCollider(0.08, 0.64, Y_2F, Y_2F + 1.82, 6.32, 7.38);

    // Music-Box Toy Chest against North wall (Part 4 + Music Box Attractor!)
    const chestGrp = new THREE.Group();
    chestGrp.position.set(2.65, Y_2F, 9.9);
    this.addBox(0.92, 0.5, 0.54, chestMat, 0, 0.25, 0, chestGrp);
    this.addBox(0.14, 0.08, 0.04, goldMat, 0, 0.42, -0.28, chestGrp);
    this.toyChestLidPivot = new THREE.Group();
    this.toyChestLidPivot.position.set(0, 0.5, 0.27);
    this.addBox(0.96, 0.08, 0.58, chestMat, 0, 0.04, -0.27, this.toyChestLidPivot);
    this.toyChestLidPivot.rotation.x = this.toyChestOpen ? -1.35 : 0;
    chestGrp.add(this.toyChestLidPivot);
    this.scene.add(chestGrp);
    this.addStaticCollider(2.15, 3.15, Y_2F, Y_2F + 0.62, 9.54, 10.24);
    this.addCollectiblePart(
      'part_h3_toy_chest',
      NAMES.parts.toyChestPart,
      'gianRoom',
      new THREE.Vector3(2.65, Y_2F + 0.62, 9.9),
      '#ff9868',
      () => this.toyChestOpen
    );

    // 5E. 2F NE Jaiko's Room (x: 5.2..11.2, z: 5.75..10.4, Blueprint 2B & 2D!)
    // Soft pastel-pink rug (walkable, no collider!)
    this.addBox(2.2, 0.016, 1.85, pinkRugMat, 8.15, Y_2F + 0.012, 8.05);

    // Pink-Plaid Princess Bed in NE corner
    const jaikoBed = buildPrincessPinkBed();
    jaikoBed.position.set(10.25, Y_2F, 9.05);
    this.scene.add(jaikoBed);
    this.addStaticCollider(9.52, 10.98, Y_2F, Y_2F + 1.05, 8.02, 10.08);

    // Manga Artist Desk in NW corner
    const jaikoDesk = buildMangaArtistDesk();
    jaikoDesk.position.set(6.15, Y_2F, 9.8);
    jaikoDesk.rotation.y = Math.PI;
    this.scene.add(jaikoDesk);
    this.addStaticCollider(5.5, 6.8, Y_2F, Y_2F + 0.95, 9.42, 10.24);

    // Stocked Manga Bookshelf against North wall
    const jaikoShelf = buildSculptedBookshelfWithBooks({ width: 1.08, height: 1.82, depth: 0.36, woodHex: 0xc28a58 });
    jaikoShelf.position.set(8.15, Y_2F, 10.08);
    jaikoShelf.rotation.y = Math.PI;
    this.scene.add(jaikoShelf);
    this.addStaticCollider(7.55, 8.75, Y_2F, Y_2F + 1.88, 9.82, 10.32);

    // Paneled Wooden Wardrobe against East-South wall (Hide Spot #8!)
    const jaikoWardrobe = buildPaneledWardrobe({
      width: 1.12,
      height: 2.0,
      depth: 0.58,
      bodyHex: 0xc08a58,
      panelHex: 0xa67242,
    });
    jaikoWardrobe.position.set(10.68, Y_2F, 6.72);
    jaikoWardrobe.rotation.y = -Math.PI / 2;
    this.scene.add(jaikoWardrobe);
    this.addStaticCollider(10.32, 11.08, Y_2F, Y_2F + 2.05, 6.12, 7.32);

    // 5F. Attic 3F Cardboard Box + Loose Floorboards (Part 5!)
    this.atticBoxGroup = new THREE.Group();
    this.addBox(0.74, 0.58, 0.68, cardboardMat, 0, 0.29, 0, this.atticBoxGroup);
    this.atticBoxGroup.position.set(this.atticBoxMoved ? 6.85 : 6.85, Y_ATTIC, this.atticBoxMoved ? 3.75 : 5.1);
    this.scene.add(this.atticBoxGroup);

    this.atticBoardPivot = new THREE.Group();
    this.atticBoardPivot.position.set(6.48, Y_ATTIC + 0.02, 5.1);
    this.addBox(0.76, 0.04, 0.62, looseBoardMat, 0.38, 0, 0, this.atticBoardPivot);
    this.atticBoardPivot.rotation.z = this.atticBoardsOpen ? 1.15 : 0;
    this.scene.add(this.atticBoardPivot);

    this.addCollectiblePart(
      'part_h3_attic',
      NAMES.parts.atticPart,
      'attic',
      new THREE.Vector3(6.85, Y_ATTIC + 0.16, 5.1),
      '#d48cff',
      () => this.atticBoardsOpen
    );

    // Extra attic storage boxes along perimeter (leaving center wide open)
    this.addBox(0.66, 0.52, 0.58, cardboardMat, 8.65, Y_ATTIC + 0.26, 3.15);
    this.addBox(0.58, 0.48, 0.54, cardboardMat, 8.68, Y_ATTIC + 0.76, 3.18);
    this.addStaticCollider(8.25, 9.1, Y_ATTIC, Y_ATTIC + 1.05, 2.8, 3.55);
  }

  private addCollectiblePart(
    id: string,
    label: string,
    roomId: string,
    position: THREE.Vector3,
    hex: string,
    unlocked: () => boolean
  ): void {
    const g = new THREE.Group();
    const coreMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: hex,
        emissive: hex,
        emissiveIntensity: 0.95,
        roughness: 0.25,
        metalness: 0.45,
      })
    );
    const ringMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#f0d884', roughness: 0.3, metalness: 0.8 }));
    const core = new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(0.11, 0)), coreMat);
    const ring = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(0.14, 0.024, 8, 16)), ringMat);
    g.add(core, ring);
    g.position.copy(position);
    g.visible = unlocked();
    this.scene.add(g);
    this.parts.push({ id, label, roomId, mesh: g, position, collected: false, unlocked });
  }

  // =========================================================================
  // 6. 9 HIDING SPOTS ACROSS ALL 3 FLOORS
  // =========================================================================
  private buildHidingSpots(): void {
    // 1. Behind Shop Counter
    this.propManager.registerHidingSpot({
      id: 'h3_hide_counter',
      room: NAMES.rooms.shopFloor,
      label: 'Behind Shop Counter',
      prompt: 'Crouch Behind Shop Counter',
      triggerPos: new THREE.Vector3(4.65, Y_1F + 0.65, 2.65),
      cameraPos: new THREE.Vector3(4.65, Y_1F + 0.58, 2.48),
      exitPos: new THREE.Vector3(4.65, Y_1F, 2.82),
      baseYaw: Math.PI,
      maskKind: 'blanket',
      radius: 2.0,
    });

    // 2. Under Tatami Living Kotatsu
    this.propManager.registerHidingSpot({
      id: 'h3_hide_kotatsu',
      room: NAMES.rooms.storeTatami,
      label: 'Under Living Kotatsu',
      prompt: 'Crawl Under Kotatsu',
      triggerPos: new THREE.Vector3(4.1, Y_1F + 0.5, 4.35),
      cameraPos: new THREE.Vector3(4.1, Y_1F + 0.32, 5.1),
      exitPos: new THREE.Vector3(4.1, Y_1F, 4.18),
      baseYaw: Math.PI,
      maskKind: 'blanket',
      radius: 2.0,
    });

    // 3. Behind Stock Bay Crates
    this.propManager.registerHidingSpot({
      id: 'h3_hide_crates',
      room: NAMES.rooms.storeroom,
      label: 'Behind Delivery Crates',
      prompt: 'Crouch Behind Crates',
      triggerPos: new THREE.Vector3(9.18, Y_1F + 0.65, 2.35),
      cameraPos: new THREE.Vector3(9.15, Y_1F + 0.62, 2.95),
      exitPos: new THREE.Vector3(9.18, Y_1F, 2.2),
      baseYaw: Math.PI,
      maskKind: 'slats',
      radius: 2.0,
    });

    // 4. Inside Ice-Cream Freezer Chest
    this.propManager.registerHidingSpot({
      id: 'h3_hide_freezer',
      room: NAMES.rooms.shopFloor,
      label: 'Freezer Chest',
      prompt: 'Hide Inside Freezer Chest',
      triggerPos: new THREE.Vector3(7.42, Y_1F + 0.72, 2.42),
      cameraPos: new THREE.Vector3(8.1, Y_1F + 0.64, 2.42),
      exitPos: new THREE.Vector3(7.28, Y_1F, 2.42),
      baseYaw: -Math.PI / 2,
      maskKind: 'tub',
      radius: 2.0,
    });

    // 5. Under-Stairs Storage Closet (opening North into 1F Hall, shifted cleanly with stairs!)
    this.propManager.registerHidingSpot({
      id: 'h3_hide_under_stairs',
      room: NAMES.rooms.sideGenkan,
      label: 'Under-Stairs Closet',
      prompt: 'Hide Under Stairs',
      triggerPos: new THREE.Vector3(STAIR_END_X + 0.52, Y_1F + 0.8, 5.95),
      cameraPos: new THREE.Vector3(STAIR_END_X + 0.52, Y_1F + 0.78, 5.15),
      exitPos: new THREE.Vector3(STAIR_END_X + 0.52, Y_1F, 6.18),
      baseYaw: 0,
      maskKind: 'slats',
      radius: 2.0,
    });

    // 6. East Stock Shelf Alcove
    this.propManager.registerHidingSpot({
      id: 'h3_hide_shelf_gap',
      room: NAMES.rooms.storeroom,
      label: 'Stock Shelf Alcove',
      prompt: 'Slip into Shelf Alcove',
      triggerPos: new THREE.Vector3(10.35, Y_1F + 0.85, 2.98),
      cameraPos: new THREE.Vector3(10.72, Y_1F + 0.88, 3.05),
      exitPos: new THREE.Vector3(10.12, Y_1F, 2.85),
      baseYaw: -Math.PI / 2,
      maskKind: 'slats',
      radius: 2.0,
    });

    // 7. Under Gian's Bed (2F NW)
    this.propManager.registerHidingSpot({
      id: 'h3_hide_gian_bed',
      room: NAMES.rooms.gianRoom,
      label: "Under Gian's Bed",
      prompt: "Slide Under Gian's Bed",
      triggerPos: new THREE.Vector3(1.88, Y_2F + 0.55, 9.05),
      cameraPos: new THREE.Vector3(0.88, Y_2F + 0.34, 9.05),
      exitPos: new THREE.Vector3(2.05, Y_2F, 9.05),
      baseYaw: Math.PI / 2,
      maskKind: 'blanket',
      radius: 2.0,
    });

    // 8. Jaiko's Wardrobe Closet (2F NE)
    this.propManager.registerHidingSpot({
      id: 'h3_hide_sibling_closet',
      room: NAMES.rooms.siblingRoom,
      label: "Jaiko's Wardrobe",
      prompt: "Hide in Jaiko's Wardrobe",
      triggerPos: new THREE.Vector3(9.92, Y_2F + 1.0, 6.72),
      cameraPos: new THREE.Vector3(10.65, Y_2F + 1.12, 6.72),
      exitPos: new THREE.Vector3(9.75, Y_2F, 6.72),
      baseYaw: -Math.PI / 2,
      maskKind: 'slats',
      radius: 2.0,
    });

    // 9. Attic Crawl-Space Corner (3F Attic)
    this.propManager.registerHidingSpot({
      id: 'h3_hide_attic',
      room: NAMES.rooms.attic,
      label: 'Attic Rafter Crawl-Space',
      prompt: 'Crouch in Attic Crawl-Space',
      triggerPos: new THREE.Vector3(7.6, Y_ATTIC + 0.65, 6.85),
      cameraPos: new THREE.Vector3(8.55, Y_ATTIC + 0.58, 7.35),
      exitPos: new THREE.Vector3(7.35, Y_ATTIC, 6.55),
      baseYaw: -Math.PI * 0.75,
      maskKind: 'slats',
      radius: 2.2,
    });
  }

  // =========================================================================
  // 7. CEILING LAMPS & FLUSH WALL SWITCHES (100% synced with HOUSE3_WALL_SWITCH_CONFIGS)
  // =========================================================================
  private buildLightsAndSwitches(): void {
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
      { id: 'h3_lamp_shop', label: 'Shop Floor Lamp', x: 4.5, y: Y_CEIL_1F - 0.14, z: 1.7, floorY: Y_1F, color: 0xfff6dc, dayInt: 0.44, nightInt: 2.1 },
      { id: 'h3_lamp_storeroom', label: 'Stock Bay Lamp', x: 9.8, y: Y_CEIL_1F - 0.14, z: 1.7, floorY: Y_1F, color: 0xffecc4, dayInt: 0.36, nightInt: 1.85 },
      { id: 'h3_lamp_kitchen', label: 'Kitchen Lamp', x: 8.45, y: Y_CEIL_1F - 0.14, z: 8.4, floorY: Y_1F, color: 0xf4f8ff, dayInt: 0.42, nightInt: 2.0 },
      { id: 'h3_lamp_tatami', label: 'Living Room Lamp', x: 3.1, y: Y_CEIL_1F - 0.14, z: 5.3, floorY: Y_1F, color: 0xffe4b2, dayInt: 0.38, nightInt: 1.9 },
      { id: 'h3_lamp_genkan', label: 'Family Hall Lamp', x: 9.2, y: Y_CEIL_1F - 0.14, z: 4.8, floorY: Y_1F, color: 0xffe8be, dayInt: 0.38, nightInt: 1.85 },
      { id: 'h3_lamp_bath', label: 'Bath & Toilet Lamp', x: 2.6, y: Y_CEIL_1F - 0.14, z: 8.6, floorY: Y_1F, color: 0xe6f6ff, dayInt: 0.38, nightInt: 1.9 },
      { id: 'h3_lamp_landing', label: '2F Hall Lamp', x: 4.5, y: Y_CEIL_2F - 0.14, z: 5.1, floorY: Y_2F, color: 0xffe6b6, dayInt: 0.36, nightInt: 1.85 },
      { id: 'h3_lamp_gian', label: "Gian's Room Lamp", x: 2.6, y: Y_CEIL_2F - 0.14, z: 8.1, floorY: Y_2F, color: 0xfff0cc, dayInt: 0.40, nightInt: 1.95 },
      { id: 'h3_lamp_sibling', label: "Jaiko's Room Lamp", x: 8.2, y: Y_CEIL_2F - 0.14, z: 8.1, floorY: Y_2F, color: 0xffe8da, dayInt: 0.40, nightInt: 1.95 },
      { id: 'h3_lamp_parents', label: "Parents' Room Lamp", x: 5.6, y: Y_CEIL_2F - 0.14, z: 2.9, floorY: Y_2F, color: 0xffe2b0, dayInt: 0.40, nightInt: 1.95 },
      { id: 'h3_lamp_attic', label: 'Attic Bare Bulb', x: 5.6, y: Y_ATTIC + 2.25, z: 5.2, floorY: Y_ATTIC, color: 0xffd284, dayInt: 0.42, nightInt: 1.8 },
    ];

    const lampMap = new Map<string, RoomLightAnchor>();
    for (const d of lampDefs) {
      const shadeMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: '#f5ecd8',
          roughness: 0.48,
          emissive: new THREE.Color(d.color),
          emissiveIntensity: 0.52,
        })
      );
      const bulbMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: '#fffef2',
          emissive: new THREE.Color(d.color),
          emissiveIntensity: 1.4,
        })
      );
      const poolMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: d.color,
          transparent: true,
          opacity: 0.08,
          depthWrite: false,
        })
      );
      const shade = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.15, 0.24, 0.12, 12)), shadeMat);
      shade.position.set(d.x, d.y, d.z);
      this.scene.add(shade);
      const bulb = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.06, 8, 8)), bulbMat);
      bulb.position.set(d.x, d.y - 0.05, d.z);
      this.scene.add(bulb);
      const pool = new THREE.Mesh(this.trackGeo(new THREE.CircleGeometry(1.55, 16)), poolMat);
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(d.x, d.floorY + 0.025, d.z);
      this.scene.add(pool);

      const anchor: RoomLightAnchor = {
        id: d.id,
        label: d.label,
        pos: new THREE.Vector3(d.x, d.y - 0.25, d.z),
        color: d.color,
        dayIntensity: d.dayInt,
        nightIntensity: d.nightInt,
        distance: 9.2,
        isOn: true,
        bulbMat,
        shadeMat,
        poolMat,
      };
      this.roomLights.push(anchor);
      lampMap.set(d.id, anchor);
    }

    const plateMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#ece9df', roughness: 0.55 }));
    const rockerMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#fbf9f2', roughness: 0.4 }));
    for (const cfg of HOUSE3_WALL_SWITCH_CONFIGS) {
      const grp = new THREE.Group();
      const pos = new THREE.Vector3(cfg.position.x, cfg.position.y, cfg.position.z);
      const norm = new THREE.Vector3(cfg.normal.x, cfg.normal.y, cfg.normal.z).normalize();
      grp.position.copy(pos);
      grp.lookAt(pos.clone().add(norm));
      this.addBox(0.075, 0.12, 0.014, plateMat, 0, 0, 0, grp);
      const rocker = this.addBox(0.036, 0.052, 0.018, rockerMat, 0, 0, 0.01, grp);
      rocker.rotation.x = -0.18;
      this.scene.add(grp);

      const lamp = lampMap.get(cfg.lampId);
      if (lamp) lamp.switchRocker = rocker;

      const surf = this.wallSurfaces.get(cfg.wallId);
      let wallDist = 999;
      if (surf) {
        const halfT = 0.06;
        const faceCoord = surf.coord + (surf.axis === 'x' ? norm.x : norm.z) * halfT;
        wallDist = Math.abs((surf.axis === 'x' ? pos.x : pos.z) - faceCoord);
      }
      const status: SwitchValidationStatus = wallDist <= 0.06 ? 'OK' : wallDist <= 0.18 ? 'SNAPPED' : 'FAILED';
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
        wallDistM: wallDist,
      });
    }
  }

  private registerAttractors(): void {
    attractorManager.clearForHouse('house3_store');
    attractorManager.register({
      id: 'h3_battery_radio',
      kind: 'radio',
      label: 'Portable Battery Radio',
      position: this.radio.position.clone(),
      radius: GAME_CONFIG.noiseRadii.attractor,
      active: this.radio.on,
      indoor: this.radio.indoor,
      houseId: 'house3_store',
      lingerSec: 20.0,
    });
    attractorManager.register({
      id: 'h3_living_tv',
      kind: 'tv',
      label: 'Tatami Living Room TV',
      position: new THREE.Vector3(0.75 * H3_SCALE_XZ, Y_1F + 0.85, 5.3 * H3_SCALE_XZ),
      radius: GAME_CONFIG.noiseRadii.attractor,
      active: this.tvOn,
      indoor: true,
      houseId: 'house3_store',
      lingerSec: 20.0,
    });
    attractorManager.register({
      id: 'h3_music_box',
      kind: 'music_box',
      label: 'Toy Chest Music Box',
      position: new THREE.Vector3(2.65 * H3_SCALE_XZ, Y_2F + 0.7, 9.9 * H3_SCALE_XZ),
      radius: 14.0,
      active: this.musicBoxPlaying,
      indoor: true,
      houseId: 'house3_store',
      lingerSec: 18.0,
    });
  }

  private initFogParticles(): void {
    const geo = this.trackGeo(new THREE.SphereGeometry(0.08, 6, 6));
    for (let i = 0; i < 18; i++) {
      const mat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: '#e4f6ff',
          transparent: true,
          opacity: 0,
          depthWrite: false,
        })
      );
      const m = new THREE.Mesh(geo, mat);
      m.visible = false;
      this.fogGroup.add(m);
      this.fogParticles.push({ mesh: m, vel: new THREE.Vector3(), life: 0, maxLife: 1.2 });
    }
  }

  private buildNavGrid(): BuildingNavGrid {
    const S = H3_SCALE_XZ;
    const floorRects: NavFloorRect[] = [
      { id: '1f_main', floor: '1F', minX: 0.08 * S, maxX: (W_STORE - 0.08) * S, minZ: 0.08 * S, maxZ: (D_STORE - 0.08) * S },
      { id: '2f_balcony', floor: '2F', minX: 0.14 * S, maxX: (W_STORE - 0.14) * S, minZ: 0.14 * S, maxZ: (Z_2F_BALCONY_N + 0.06) * S },
      { id: '2f_main', floor: '2F', minX: 0.08 * S, maxX: (W_STORE - 0.08) * S, minZ: Z_2F_BALCONY_N * S, maxZ: (D_STORE - 0.08) * S },
      { id: 'attic_main', floor: 'ATTIC', minX: 1.72 * S, maxX: 9.48 * S, minZ: 2.32 * S, maxZ: 8.08 * S },
    ];
    return new BuildingNavGrid({
      cellSize: 0.1,
      bounds: { minX: 0.0, maxX: W_STORE * S, minZ: 0.0, maxZ: D_STORE * S },
      floorRects,
      staticColliders: this.staticColliders,
      stairLink: {
        bottom: { x: (STAIR_START_X + 0.35) * S, z: 5.12 * S },
        top: { x: (STAIR_END_X - 0.38) * S, z: 5.12 * S },
        width: (STAIR_MAX_Z - STAIR_MIN_Z) * S,
      },
      atticLink: {
        bottom: { x: 2.15 * S, z: 5.1 * S },
        top: { x: 4.55 * S, z: 5.1 * S },
        width: (ATTIC_LADDER_MAX_Z - ATTIC_LADDER_MIN_Z) * S,
      },
      y1F: Y_1F,
      y2F: Y_2F,
      yAttic: Y_ATTIC,
    });
  }

  public isInWalkInFridge(pos: { x: number; y: number; z: number }): boolean {
    const lx = pos.x / H3_SCALE_XZ;
    const lz = pos.z / H3_SCALE_XZ;
    return (
      pos.y < Y_1F + 1.5 &&
      lx >= FRIDGE_ZONE.minX &&
      lx <= FRIDGE_ZONE.maxX &&
      lz >= FRIDGE_ZONE.minZ &&
      lz <= FRIDGE_ZONE.maxZ
    );
  }

  // =========================================================================
  // PUBLIC STATE & INTERACTIONS
  // =========================================================================
  public getSpawnPos(entryKind: 'front' | 'side' | 'back' = 'side'): { pos: THREE.Vector3; yaw: number } {
    const S = H3_SCALE_XZ;
    if (entryKind === 'front') {
      return { pos: new THREE.Vector3(4.55 * S, Y_1F, 0.95 * S), yaw: Math.PI };
    }
    if (entryKind === 'back') {
      return { pos: new THREE.Vector3(10.25 * S, Y_1F, 7.75 * S), yaw: Math.PI * 0.5 };
    }
    return { pos: new THREE.Vector3(10.55 * S, Y_GENKAN, 5.1 * S), yaw: Math.PI * 0.5 };
  }

  public isShutterOpen(): boolean {
    return this.shutterOpen;
  }

  public isAtticOpen(): boolean {
    return this.atticOpen;
  }

  public grantKey(keyId: string): void {
    this.ownedKeys.add(keyId);
    if (keyId === 'room_key' && this.altarKeyMesh) {
      this.altarKeyMesh.visible = false;
    }
  }

  public syncCollectedParts(collectedIds: Set<string>): void {
    for (const p of this.parts) {
      p.collected = collectedIds.has(p.id);
      p.mesh.visible = !p.collected && p.unlocked();
    }
  }

  /** Advance shutter crank hold (2.5 s total hold). Emits loud noise 10! */
  public advanceShutterCrank(dt: number): { done: boolean; progress: number } {
    if (this.shutterOpen) return { done: true, progress: 1 };
    this.shutterHoldProgress = Math.min(1, this.shutterHoldProgress + dt / 2.5);
    this.shutterCrankHandle.rotation.x += dt * 7.5;
    if (Math.random() < dt * 2.5) {
      audioEngine.playSfx('shutter_crank', new THREE.Vector3(0.25, 1.35, 0.72), 0.9, GAME_CONFIG.noiseRadii.shutterCrank);
    }
    if (this.shutterHoldProgress >= 1) {
      this.openRollingShutter();
      return { done: true, progress: 1 };
    }
    return { done: false, progress: this.shutterHoldProgress };
  }

  public openRollingShutter(): void {
    if (this.shutterOpen) return;
    this.shutterOpen = true;
    this.shutterHoldProgress = 1;
    audioEngine.playSfx('shutter_crank', new THREE.Vector3(4.55, 1.5, 0.3), 1.0, GAME_CONFIG.noiseRadii.shutterCrank);
    this.options.onShutterOpened?.();
    this.options.onStateChanged?.();
  }

  public toggleBatteryRadio(forceOn?: boolean): boolean {
    const next = forceOn !== undefined ? forceOn : !this.radio.on;
    this.radio.on = next;
    this.radioLedMat.emissiveIntensity = next ? 1.8 : 0.0;
    attractorManager.setPosition('h3_battery_radio', this.radio.position, this.radio.indoor);
    attractorManager.setActive('h3_battery_radio', next);
    if (next) {
      audioEngine.playSfx('radio_warped', this.radio.position, 0.85, GAME_CONFIG.noiseRadii.attractor);
    } else {
      audioEngine.playSfx('light_switch', this.radio.position, 0.6, GAME_CONFIG.noiseRadii.gentle);
    }
    this.options.onStateChanged?.();
    return next;
  }

  public pickupBatteryRadio(): boolean {
    if (this.radio.carried) return false;
    this.radio.carried = true;
    this.radio.thrown = false;
    this.radioMesh.visible = false;
    audioEngine.playSfx('part_pickup', this.radio.position, 0.65);
    this.options.onStateChanged?.();
    return true;
  }

  public placeOrThrowBatteryRadio(origin: THREE.Vector3, forward: THREE.Vector3, throwIt: boolean): void {
    if (!this.radio.carried) return;
    this.radio.carried = false;
    this.radio.indoor = true;
    this.radio.position.copy(origin).addScaledVector(forward, 0.75);
    this.radio.position.x = THREE.MathUtils.clamp(this.radio.position.x, 0.4 * H3_SCALE_XZ, (W_STORE - 0.4) * H3_SCALE_XZ);
    this.radio.position.z = THREE.MathUtils.clamp(this.radio.position.z, 0.4 * H3_SCALE_XZ, (D_STORE - 0.4) * H3_SCALE_XZ);
    if (throwIt) {
      this.radio.thrown = true;
      this.radio.velocity.copy(forward).multiplyScalar(5.5);
      this.radio.velocity.y = 1.6;
    } else {
      this.radio.thrown = false;
      this.radio.velocity.set(0, 0, 0);
      this.radio.position.y = this.getFloorHeight(this.radio.position.x, this.radio.position.z, origin.y) + 0.1;
    }
    this.radioMesh.position.copy(this.radio.position);
    this.radioMesh.visible = true;
    attractorManager.setPosition('h3_battery_radio', this.radio.position, true);
    if (this.radio.on) {
      attractorManager.setActive('h3_battery_radio', true);
    }
    this.options.onStateChanged?.();
  }

  /** Smart crate push/stack logic to build a 2-tier climb stack under the East Stock High Shelf! */
  public pushOrStackCrate(crateId: string): string {
    const crate = this.crates.find((c) => c.id === crateId);
    if (!crate) return '';

    const baseOccupied = this.crates.some(
      (c) => c.id !== crate.id && Math.hypot(c.position.x - 10.02, c.position.z - 2.05) < 0.3 && c.position.y < Y_1F + 0.3
    );
    const topOccupied = this.crates.some(
      (c) => c.id !== crate.id && Math.hypot(c.position.x - 10.02, c.position.z - 2.05) < 0.3 && c.position.y >= Y_1F + 0.45
    );
    const stepOccupied = this.crates.some(
      (c) => c.id !== crate.id && Math.hypot(c.position.x - 9.36, c.position.z - 2.05) < 0.3
    );

    let msg: string;
    if (!baseOccupied) {
      crate.position.set(10.02, Y_1F, 2.05);
      crate.stackIndex = 1;
      msg = 'Dragged crate against the high stock shelf.';
    } else if (!topOccupied) {
      crate.position.set(10.02, Y_1F + 0.6, 2.05);
      crate.stackIndex = 2;
      msg = 'Stacked crate on top (step height +0.6 m)! Place another beside it to climb up.';
    } else if (!stepOccupied) {
      crate.position.set(9.36, Y_1F, 2.05);
      crate.stackIndex = 1;
      msg = 'Aligned step crate! Climb the crates to reach the high stock shelf.';
    } else {
      crate.position.set(9.36, Y_1F, 1.35);
      crate.stackIndex = 0;
      msg = 'Shoved crate aside across the stock bay floor.';
    }
    crate.mesh.position.copy(crate.position);
    this.collidersDirty = true;
    audioEngine.playSfx('crate_drag', crate.position, 0.9, GAME_CONFIG.noiseRadii.crateDrag);
    this.options.onStateChanged?.();
    return msg;
  }

  public getSaveSnapshot(): {
    propStates: Record<string, boolean>;
    unlockedProps: Record<string, boolean>;
    keysOwned: string[];
    shutterOpen: boolean;
    atticOpen: boolean;
    cratePositions: Record<string, { x: number; y: number; z: number }>;
    radioState: {
      carried: boolean;
      on: boolean;
      indoor: boolean;
      x: number;
      y: number;
      z: number;
    };
  } {
    const propStates: Record<string, boolean> = {
      h3_cash_register: this.registerOpen,
      h3_freezer_chest: this.freezerOpen,
      h3_family_altar: this.altarInspected,
      h3_living_tv: this.tvOn,
      h3_toy_chest: this.toyChestOpen,
      h3_music_box: this.musicBoxPlaying,
      h3_attic_box: this.atticBoxMoved,
      h3_attic_floorboards: this.atticBoardsOpen,
    };
    const unlockedProps: Record<string, boolean> = {};
    for (const d of this.doors) {
      propStates[d.id] = Math.abs(d.target - d.openValue) < 0.05;
      if (d.lockedKeyId && !d.locked) unlockedProps[d.id] = true;
    }
    const cratePositions: Record<string, { x: number; y: number; z: number }> = {};
    for (const c of this.crates) {
      cratePositions[c.id] = { x: +c.position.x.toFixed(2), y: +c.position.y.toFixed(2), z: +c.position.z.toFixed(2) };
    }
    return {
      propStates,
      unlockedProps,
      keysOwned: Array.from(this.ownedKeys),
      shutterOpen: this.shutterOpen,
      atticOpen: this.atticOpen,
      cratePositions,
      radioState: {
        carried: this.radio.carried,
        on: this.radio.on,
        indoor: this.radio.indoor,
        x: +this.radio.position.x.toFixed(2),
        y: +this.radio.position.y.toFixed(2),
        z: +this.radio.position.z.toFixed(2),
      },
    };
  }

  public getInteractables(playerPos?: THREE.Vector3): Interactable[] {
    const out: Interactable[] = [];
    const S = H3_SCALE_XZ;
    const wp = (x: number, y: number, z: number) => new THREE.Vector3(x * S, y, z * S);

    // 1. Exits (Side Family Genkan open, Front Rolling Shutter once open, East Yard Back Door with Store Key)
    out.push({
      id: 'h3_exit_side_genkan',
      label: `${NAMES.prompts.exitHouse} (Side Family Genkan)`,
      range: 2.2,
      position: wp(W_STORE - 0.2, Y_1F + 1.05, 5.1),
      action: 'exitHouse',
      onInteract: () => {
        this.options.onExitHouse?.('side');
      },
    });
    if (this.shutterOpen) {
      out.push({
        id: 'h3_exit_front_shutter',
        label: `${NAMES.prompts.exitHouse} (Front Rolling Shutter)`,
        range: 2.4,
        position: wp(4.55, Y_1F + 1.05, 0.25),
        action: 'exitHouse',
        onInteract: () => {
          this.options.onExitHouse?.('front');
        },
      });
    } else {
      out.push({
        id: 'h3_shutter_crank',
        label: `${NAMES.prompts.crankShutter}${this.shutterHoldProgress > 0 ? ` (${Math.round(this.shutterHoldProgress * 100)}%)` : ''}`,
        range: 2.2,
        holdDurationSec: 2.5,
        position: wp(0.24, Y_1F + 1.12, 0.72),
        action: 'custom',
        onInteract: () => {
          this.openRollingShutter();
          return NAMES.toasts.shutterOpened;
        },
      });
    }

    const hasStoreKey = this.ownedKeys.has('store_key');
    out.push({
      id: 'h3_exit_back_yard',
      label: hasStoreKey ? `${NAMES.prompts.exitHouse} (Yard Back Door)` : 'Yard Back Door (Locked — Store Key)',
      range: 2.2,
      position: wp(W_STORE - 0.2, Y_1F + 1.05, 7.75),
      action: hasStoreKey ? 'exitHouse' : 'custom',
      onInteract: () => {
        if (!hasStoreKey) {
          audioEngine.playSfx('door_locked', wp(W_STORE - 0.2, Y_1F + 1.0, 7.75), 0.85, GAME_CONFIG.noiseRadii.gentle);
          return NAMES.toasts.lockedNeedsStoreKey;
        }
        this.options.onExitHouse?.('back');
      },
    });

    // 2. Interior Doors
    for (const d of this.doors) {
      const isOpen = Math.abs(d.target - d.openValue) < 0.05;
      const canUnlock = d.locked && d.lockedKeyId && this.ownedKeys.has(d.lockedKeyId);
      out.push({
        id: d.id,
        label: d.locked
          ? canUnlock
            ? `Unlock ${d.label} (${NAMES.keys[d.lockedKeyId!] ?? 'Key'})`
            : `${d.label} (Locked)`
          : isOpen
            ? `Close ${d.label}`
            : `Open ${d.label}`,
        range: 2.0,
        position: d.center,
        targetObject: d.object,
        action: 'custom',
        onInteract: () => {
          if (d.locked) {
            if (d.lockedKeyId && this.ownedKeys.has(d.lockedKeyId)) {
              d.locked = false;
              d.target = d.openValue;
              this.collidersDirty = true;
              audioEngine.playSfx('unlock_click', d.center, 0.95, GAME_CONFIG.noiseRadii.gentle);
              this.options.onStateChanged?.();
              return `Unlocked ${d.label}!`;
            }
            audioEngine.playSfx('door_locked', d.center, 0.9, GAME_CONFIG.noiseRadii.gentle);
            return d.lockedKeyId === 'room_key' ? NAMES.toasts.lockedNeedsRoomKey : NAMES.toasts.lockedNeedsStoreKey;
          }
          d.target = isOpen ? d.closedValue : d.openValue;
          this.collidersDirty = true;
          audioEngine.playSfx(d.kind === 'swing' ? 'door_hinge' : 'door_slide', d.center, 0.8, GAME_CONFIG.noiseRadii.hingeDoor);
          this.options.onStateChanged?.();
          return isOpen ? `Closed ${d.label}.` : `Opened ${d.label}.`;
        },
      });
    }

    // 3. Cash Register (Part 1 + Store Key, noise 8)
    out.push({
      id: 'h3_cash_register',
      label: this.registerOpen ? 'Cash Register (Open)' : NAMES.prompts.openRegister,
      range: 2.1,
      position: wp(4.22, Y_1F + 1.06, 1.88),
      action: 'custom',
      onInteract: () => {
        if (!this.registerOpen) {
          this.registerOpen = true;
          this.registerDrawerMesh.position.z = 2.12;
          const p1 = this.parts.find((p) => p.id === 'part_h3_register');
          if (p1 && !p1.collected) p1.mesh.visible = true;
          audioEngine.playSfx('register_bell', wp(4.22, Y_1F + 1.06, 1.88), 1.0, GAME_CONFIG.noiseRadii.cashRegister);
          if (!this.ownedKeys.has('store_key')) {
            this.ownedKeys.add('store_key');
            this.options.onGrantKey?.('store_key');
          }
          this.options.onStateChanged?.();
          return `${NAMES.toasts.registerBellNotice} ${NAMES.toasts.storeKeyFound}`;
        }
        return 'The cash drawer is already open.';
      },
    });

    // 4. Portable Battery Radio (when on counter/floor)
    if (!this.radio.carried && this.radio.indoor) {
      out.push({
        id: 'h3_battery_radio_pickup',
        label: `${NAMES.prompts.pickupRadio} (${this.radio.on ? 'ON' : 'OFF'})`,
        range: 2.1,
        position: this.radio.position.clone(),
        targetObject: this.radioMesh,
        action: 'custom',
        onInteract: () => {
          this.pickupBatteryRadio();
          return NAMES.toasts.radioPickedUp;
        },
      });
    }

    // 5. Freezer Chest (Part 3 + loud lid drop noise 9)
    out.push({
      id: 'h3_freezer_chest',
      label: this.freezerOpen ? 'Drop / Close Freezer Lid (Loud)' : NAMES.prompts.openFreezer,
      range: 2.2,
      position: wp(8.14, Y_1F + 0.85, 2.42),
      action: 'custom',
      onInteract: () => {
        this.freezerOpen = !this.freezerOpen;
        const p3 = this.parts.find((p) => p.id === 'part_h3_freezer');
        if (p3 && !p3.collected) p3.mesh.visible = this.freezerOpen;
        if (this.freezerOpen) {
          audioEngine.playSfx('drawer_slide', wp(8.14, Y_1F + 0.85, 2.08), 0.78, GAME_CONFIG.noiseRadii.normal);
          this.options.onStateChanged?.();
          return 'Lifted the heavy freezer chest lid — cold mist spills out.';
        } else {
          audioEngine.playSfx('freezer_thud', wp(8.14, Y_1F + 0.85, 2.08), 1.0, GAME_CONFIG.noiseRadii.freezerDrop);
          this.options.onStateChanged?.();
          return NAMES.toasts.freezerSlamNotice;
        }
      },
    });

    // 6. Pushable / Stackable Stock Bay Crates (noise 5)
    for (const c of this.crates) {
      out.push({
        id: c.id,
        label: `${NAMES.prompts.pushCrate} (${c.label})`,
        range: 2.2,
        position: wp(c.position.x, c.position.y + 0.32, c.position.z),
        targetObject: c.mesh,
        action: 'custom',
        onInteract: () => this.pushOrStackCrate(c.id),
      });
    }

    // 7. Tatami Living Room TV (Attractor, radius 20)
    out.push({
      id: 'h3_living_tv',
      label: this.tvOn ? 'Turn OFF Living Room TV' : 'Turn ON Living Room TV (Distraction)',
      range: 2.2,
      position: wp(0.65, Y_1F + 0.85, 5.3),
      action: 'custom',
      onInteract: () => {
        this.tvOn = !this.tvOn;
        this.tvScreenMat.color.set(this.tvOn ? '#d0ecff' : '#262e36');
        this.tvScreenMat.emissiveIntensity = this.tvOn ? 1.15 : 0.0;
        attractorManager.setActive('h3_living_tv', this.tvOn);
        audioEngine.playSfx(
          this.tvOn ? 'radio_warped' : 'light_switch',
          wp(0.65, Y_1F + 0.85, 5.3),
          0.85,
          this.tvOn ? GAME_CONFIG.noiseRadii.attractor : GAME_CONFIG.noiseRadii.gentle
        );
        this.options.onStateChanged?.();
        return this.tvOn ? 'Switched on the living room TV — loud static fills the house!' : 'Switched off the living room TV.';
      },
    });

    // 8. Family Altar Shelf (Room Key hidden underneath!)
    if (!this.ownedKeys.has('room_key')) {
      out.push({
        id: 'h3_family_altar',
        label: 'Search under Family Altar Shelf',
        range: 2.2,
        position: wp(3.55, Y_1F + 0.65, 6.65),
        action: 'custom',
        onInteract: () => {
          this.altarInspected = true;
          this.ownedKeys.add('room_key');
          this.altarKeyMesh.visible = false;
          this.options.onGrantKey?.('room_key');
          audioEngine.playSfx('key_pickup', wp(3.55, Y_1F + 0.4, 6.65), 0.85);
          this.options.onStateChanged?.();
          return NAMES.toasts.roomKeyFound;
        },
      });
    }

    // 9. Gian's Room Music-Box Toy Chest (Part 4 + Music Box Attractor, noise 6)
    out.push({
      id: 'h3_toy_chest',
      label: !this.toyChestOpen
        ? NAMES.prompts.openToyChest
        : this.musicBoxPlaying
          ? 'Stop Toy Chest Music Box'
          : 'Play Toy Chest Music Box',
      range: 2.2,
      position: wp(2.65, Y_2F + 0.55, 9.9),
      action: 'custom',
      onInteract: () => {
        if (!this.toyChestOpen) {
          this.toyChestOpen = true;
          this.musicBoxPlaying = true;
          const p4 = this.parts.find((p) => p.id === 'part_h3_toy_chest');
          if (p4 && !p4.collected) p4.mesh.visible = true;
          attractorManager.setActive('h3_music_box', true);
          audioEngine.playSfx('music_box_lullaby', wp(2.65, Y_2F + 0.65, 9.9), 0.9, GAME_CONFIG.noiseRadii.musicBox);
          this.options.onStateChanged?.();
          return NAMES.toasts.musicBoxPlaying;
        }
        this.musicBoxPlaying = !this.musicBoxPlaying;
        attractorManager.setActive('h3_music_box', this.musicBoxPlaying);
        this.options.onStateChanged?.();
        return this.musicBoxPlaying ? NAMES.toasts.musicBoxPlaying : 'Closed the music-box lid to silence it.';
      },
    });

    // 10. 2F Hall Pull-Down Attic Ladder (noise 7)
    if (!this.atticOpen) {
      out.push({
        id: 'h3_attic_ladder_pull',
        label: NAMES.prompts.pullAtticLadder,
        range: 2.7,
        position: wp(2.85, Y_2F + 1.65, 5.1),
        action: 'custom',
        onInteract: () => {
          this.atticOpen = true;
          audioEngine.playSfx('attic_ladder', wp(2.85, Y_2F + 1.5, 5.1), 1.0, GAME_CONFIG.noiseRadii.atticLadder);
          this.options.onStateChanged?.();
          return NAMES.toasts.atticLadderNotice;
        },
      });
    }

    // 11. Attic Cardboard Box + Loose Floorboards (Part 5)
    if (!this.atticBoxMoved) {
      out.push({
        id: 'h3_attic_box',
        label: NAMES.prompts.moveAtticBox,
        range: 2.2,
        position: wp(this.atticBoxGroup.position.x, this.atticBoxGroup.position.y + 0.35, this.atticBoxGroup.position.z),
        targetObject: this.atticBoxGroup,
        action: 'custom',
        onInteract: () => {
          this.atticBoxMoved = true;
          this.atticBoxGroup.position.set(6.85, Y_ATTIC, 3.75);
          audioEngine.playSfx('crate_drag', wp(6.85, Y_ATTIC, 3.75), 0.8, GAME_CONFIG.noiseRadii.crateDrag);
          this.options.onStateChanged?.();
          return 'Slid the cardboard box aside — loose floorboards lie underneath!';
        },
      });
    } else if (!this.atticBoardsOpen) {
      out.push({
        id: 'h3_attic_floorboards',
        label: NAMES.prompts.liftFloorboards,
        range: 2.2,
        position: wp(6.85, Y_ATTIC + 0.15, 5.1),
        action: 'custom',
        onInteract: () => {
          this.atticBoardsOpen = true;
          this.atticBoardPivot.rotation.z = 1.15;
          const p5 = this.parts.find((p) => p.id === 'part_h3_attic');
          if (p5 && !p5.collected) p5.mesh.visible = true;
          audioEngine.playSfx('wood_creak', wp(6.85, Y_ATTIC + 0.1, 5.1), 0.85, GAME_CONFIG.noiseRadii.normal);
          this.options.onStateChanged?.();
          return 'Pried up the loose floorboards — a glowing relay part is tucked inside!';
        },
      });
    }

    // 12. Collectible Parts (5 parts)
    for (const p of this.parts) {
      if (p.collected || !p.unlocked()) continue;
      if (p.id === 'part_h3_high_shelf' && playerPos && playerPos.y < Y_1F + 0.85) {
        out.push({
          id: `${p.id}_too_high`,
          label: `${p.label} (Too high — stack crates below)`,
          range: 2.6,
          position: p.position,
          targetObject: p.mesh,
          action: 'custom',
          onInteract: () => 'Too high to reach! Push and stack two delivery crates underneath the high stock shelf.',
        });
        continue;
      }
      out.push({
        id: p.id,
        label: `${NAMES.prompts.pickupPart} ${p.label}`,
        range: 2.35,
        position: p.position,
        targetObject: p.mesh,
        action: 'custom',
        onInteract: () => {
          const picked = this.options.onPickupPart?.(p.id) ?? true;
          if (picked) {
            p.collected = true;
            p.mesh.visible = false;
            audioEngine.playSfx('part_pickup', p.position, 0.95);
            this.options.onStateChanged?.();
            return `Picked up ${p.label}!`;
          }
          return '';
        },
      });
    }

    // 13. Wall Light Switches
    for (const sw of this.wallSwitches) {
      const lamp = this.roomLights.find((l) => l.id === sw.lampId);
      out.push({
        id: sw.id,
        label: `${sw.label} (${lamp?.isOn ? 'ON' : 'OFF'})`,
        range: 1.9,
        position: sw.worldPos,
        targetObject: sw.plateObj,
        action: 'custom',
        onInteract: () => {
          if (!lamp) return '';
          lamp.isOn = !lamp.isOn;
          lamp.bulbMat.emissiveIntensity = lamp.isOn ? 1.4 : 0.02;
          lamp.shadeMat.emissiveIntensity = lamp.isOn ? 0.55 : 0.04;
          lamp.poolMat.opacity = lamp.isOn ? 0.08 : 0.0;
          sw.rocker.rotation.x = lamp.isOn ? -0.18 : 0.18;
          audioEngine.playSfx('light_switch', sw.worldPos, 0.72, GAME_CONFIG.noiseRadii.lightSwitch);
          return `${sw.label}: ${lamp.isOn ? 'ON' : 'OFF'}`;
        },
      });
    }

    // 14. Lore Notes (5 notes — scaled to widened room world coordinates)
    const preNoteCount = out.length;
    this.loreNotes.appendInteractables(out, this.options.onCollectLoreNote);
    for (let i = preNoteCount; i < out.length; i++) {
      out[i].position = out[i].position.clone();
      out[i].position.x *= S;
      out[i].position.z *= S;
    }

    return out;
  }

  public consumeCollidersDirty(): boolean {
    if (!this.collidersDirty) return false;
    this.collidersDirty = false;
    return true;
  }

  public getDynamicColliders(): ColliderBox[] {
    const out: ColliderBox[] = [];
    for (const d of this.doors) {
      if (
        d.colliderIdx !== undefined &&
        Math.abs(d.target - d.closedValue) < 0.05 &&
        Math.abs(d.current - d.closedValue) < 0.35
      ) {
        out.push(this.doorColliderBoxes[d.colliderIdx]);
      }
    }
    for (const c of this.crates) {
      out.push({
        minX: (c.position.x - c.width * 0.5) * H3_SCALE_XZ,
        maxX: (c.position.x + c.width * 0.5) * H3_SCALE_XZ,
        minY: c.position.y,
        maxY: c.position.y + c.height,
        minZ: (c.position.z - c.depth * 0.5) * H3_SCALE_XZ,
        maxZ: (c.position.z + c.depth * 0.5) * H3_SCALE_XZ,
      });
    }
    return out;
  }

  /**
   * Computes smooth indoor floor elevation including:
   * - 1F floor & East side genkan step
   * - Main East-West staircase (1F <-> 2F)
   * - Pull-down Attic ladder (2F <-> ATTIC when deployed)
   * - Stackable Stock Bay Crates (+0.60 m step height each)
   */
  public getFloorHeight(worldX: number, worldZ: number, currentY = Y_1F): number {
    const x = worldX / H3_SCALE_XZ;
    const z = worldZ / H3_SCALE_XZ;

    // 1. Attic floor (or climbing back down the Attic ladder)
    if (currentY >= Y_ATTIC - 0.55) {
      if (
        this.atticOpen &&
        z >= ATTIC_LADDER_MIN_Z - 0.25 &&
        z <= ATTIC_LADDER_MAX_Z + 0.25 &&
        x >= ATTIC_LADDER_START_X - 0.3 &&
        x <= ATTIC_LADDER_END_X + 0.35
      ) {
        const t = THREE.MathUtils.clamp((x - ATTIC_LADDER_START_X) / (ATTIC_LADDER_END_X - ATTIC_LADDER_START_X), 0, 1);
        return THREE.MathUtils.lerp(Y_2F, Y_ATTIC, t);
      }
      return Y_ATTIC;
    }

    // 2. Pull-down Attic Ladder climb (2F -> ATTIC)
    if (
      this.atticOpen &&
      currentY >= Y_2F - 0.4 &&
      z >= ATTIC_LADDER_MIN_Z - 0.2 &&
      z <= ATTIC_LADDER_MAX_Z + 0.2 &&
      x >= ATTIC_LADDER_START_X - 0.2 &&
      x <= ATTIC_LADDER_END_X + 0.3
    ) {
      const t = THREE.MathUtils.clamp((x - ATTIC_LADDER_START_X) / (ATTIC_LADDER_END_X - ATTIC_LADDER_START_X), 0, 1);
      return THREE.MathUtils.lerp(Y_2F, Y_ATTIC, t);
    }

    // 3. Main East-West Staircase (1F <-> 2F: climbs WEST from STAIR_START_X to STAIR_END_X)
    if (
      z >= STAIR_MIN_Z - 0.15 &&
      z <= STAIR_MAX_Z + 0.15 &&
      x >= STAIR_END_X - 0.25 &&
      x <= STAIR_START_X + 0.25
    ) {
      const t = THREE.MathUtils.clamp((STAIR_START_X - x) / (STAIR_START_X - STAIR_END_X), 0, 1);
      return THREE.MathUtils.lerp(Y_1F, Y_2F, t);
    }

    // 4. 2F floor
    if (currentY >= Y_2F - 0.55) {
      return Y_2F;
    }

    // 5. 1F floor + Side Genkan step + Stackable Stock Bay Crates
    let bestY = Y_1F;
    if (x > 10.25 && z > 4.2 && z < 6.0) {
      bestY = Y_GENKAN;
    }
    for (const c of this.crates) {
      if (
        x >= c.position.x - c.width * 0.52 &&
        x <= c.position.x + c.width * 0.52 &&
        z >= c.position.z - c.depth * 0.52 &&
        z <= c.position.z + c.depth * 0.52
      ) {
        const topY = c.position.y + c.height;
        if (topY <= currentY + GAME_CONFIG.player.crateStepUpHeight + 0.08 && topY > bestY) {
          bestY = topY;
        }
      }
    }
    return bestY;
  }

  public getSurfaceTag(worldX: number, worldZ: number, y: number): SurfaceTag {
    const x = worldX / H3_SCALE_XZ;
    const z = worldZ / H3_SCALE_XZ;
    if (y >= Y_ATTIC - 0.3) return 'wood';
    if (z >= STAIR_MIN_Z && z <= STAIR_MAX_Z && x >= STAIR_END_X && x <= STAIR_START_X) return 'stairs';
    if (y >= Y_2F - 0.3) return z < Z_2F_BALCONY_N ? 'concrete' : 'wood';
    if (x < X_LIVING_E && z >= Z_SHOP_N && z < Z_LIVING_N) return 'tatami';
    if (z >= Z_HALL_KITCHEN && x >= X_LIVING_E) return 'tile';
    if (z >= Z_LIVING_N && x < X_LIVING_E) return 'tile';
    return 'wood';
  }

  public getRoomName(worldX: number, worldZ: number, y: number): string {
    const x = worldX / H3_SCALE_XZ;
    const z = worldZ / H3_SCALE_XZ;
    if (y >= Y_ATTIC - 0.4) return NAMES.rooms.attic;
    if (y >= Y_2F - 0.4) {
      if (z < Z_2F_BALCONY_N) return NAMES.rooms.balcony;
      if (z < Z_2F_PARENTS_N) return NAMES.rooms.storeParentsRoom;
      if (z < Z_2F_HALL_N) return NAMES.rooms.storeLanding2F;
      return x < X_2F_GIAN_E ? NAMES.rooms.gianRoom : NAMES.rooms.siblingRoom;
    }
    if (z < Z_SHOP_N) return x < X_SHOP_STOCK ? NAMES.rooms.shopFloor : NAMES.rooms.storeroom;
    if (x < X_LIVING_E && z < Z_LIVING_N) return NAMES.rooms.storeTatami;
    if (x < X_BATH_TOILET && z >= Z_LIVING_N) return NAMES.rooms.storeBath;
    if (x < X_LIVING_E && z >= Z_LIVING_N) return NAMES.rooms.storeToilet;
    if (z >= Z_HALL_KITCHEN) return NAMES.rooms.storeKitchen;
    return NAMES.rooms.sideGenkan;
  }

  public openDoorNear(pos: { x: number; y: number; z: number }, range: number): boolean {
    for (const d of this.doors) {
      if (d.locked) continue;
      if (Math.abs(d.target - d.openValue) < 0.05) continue;
      const dist = Math.hypot(d.center.x - pos.x, d.center.z - pos.z);
      if (dist <= range && Math.abs(d.center.y - pos.y) < 1.8) {
        d.target = d.openValue;
        this.collidersDirty = true;
        audioEngine.playSfx('creature_door', d.center, 0.85, GAME_CONFIG.noiseRadii.creatureDoor);
        return true;
      }
    }
    return false;
  }

  public getCreaturePropWorldHooks(): CreaturePropWorldHooks {
    return {
      getMesses: (): CreatureMessItem[] => {
        const items: CreatureMessItem[] = [];
        for (const d of this.doors) {
          if (Math.abs(d.target - d.openValue) < 0.05) {
            items.push({
              id: d.id,
              kind: 'open_door',
              pos: { x: d.center.x, y: d.center.y, z: d.center.z },
              priority: 1.0,
            });
          }
        }
        return items;
      },
      tidyMessNear: (pos: { x: number; y: number; z: number }, radius: number): boolean => {
        for (const d of this.doors) {
          if (Math.abs(d.target - d.closedValue) < 0.05) continue;
          const dist = Math.hypot(d.center.x - pos.x, d.center.z - pos.z);
          if (dist <= radius && Math.abs(d.center.y - pos.y) < 1.8) {
            d.target = d.closedValue;
            this.collidersDirty = true;
            return true;
          }
        }
        return false;
      },
      closeDoorBehind: (pos: { x: number; y: number; z: number }, prevPos: { x: number; y: number; z: number }, radius: number): boolean => {
        for (const d of this.doors) {
          if (Math.abs(d.target - d.closedValue) < 0.05) continue;
          const distNow = Math.hypot(d.center.x - pos.x, d.center.z - pos.z);
          const distPrev = Math.hypot(d.center.x - prevPos.x, d.center.z - prevPos.z);
          if (distNow <= radius && distNow > distPrev && Math.abs(d.center.y - pos.y) < 1.8) {
            d.target = d.closedValue;
            this.collidersDirty = true;
            audioEngine.playSfx('door_hinge', d.center, 0.72, 0);
            return true;
          }
        }
        return false;
      },
      lockDoorBehind: (): boolean => false,
    };
  }

  public getColliders(): ColliderBox[] {
    return [...this.staticColliders, ...this.getDynamicColliders()];
  }

  public getSightBlockers(): ColliderBox[] {
    return this.getColliders().filter((b) => b.maxY - b.minY >= 1.35);
  }

  public getRoomAuditDefs(): RoomAuditDef[] {
    return this.roomDefs;
  }

  public getActivePointLightCount(): number {
    return this.pointLightPool.filter((l) => l.visible).length;
  }

  public setRedAlert(intensity01: number): void {
    if (intensity01 > 0.05) {
      this.ambientLight.color.setRGB(
        1.0,
        THREE.MathUtils.lerp(0.95, 0.42, intensity01),
        THREE.MathUtils.lerp(0.88, 0.42, intensity01)
      );
    } else {
      this.ambientLight.color.set('#fff3dc');
    }
  }

  public getInteractableSummary(): InteractableSummary {
    const hidingCount = this.propManager.hidingSpots.length;
    const totalInteractables =
      this.doors.length + this.crates.length + this.parts.length + this.wallSwitches.length + hidingCount + 12;
    return {
      totalInteractables,
      totalKnockables: this.crates.length,
      totalHidingSpots: hidingCount,
      byRoom: this.roomDefs.map((r) => ({
        room: r.name,
        total: Math.max(1, Math.round(totalInteractables / Math.max(1, this.roomDefs.length))),
        knockable: r.id === 'storeroom' ? this.crates.length : 0,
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
      wallDistM: +sw.wallDistM.toFixed(4),
      position: { x: sw.worldPos.x, y: sw.worldPos.y, z: sw.worldPos.z },
      normal: { x: sw.normal.x, y: sw.normal.y, z: sw.normal.z },
    }));
  }

  public auditLayout(): NavAuditReport {
    return this.navGrid.auditLayout(
      { floor: '1F', x: 10.35 * H3_SCALE_XZ, z: 5.1 * H3_SCALE_XZ },
      this.roomDefs,
      this.doorDefs,
      0.9,
      1.0
    );
  }

  public setNavDebugVisible(visible: boolean): void {
    this.navDebugVisible = visible;
    if (visible && !this.navDebugOverlay) {
      this.navDebugOverlay = this.navGrid.createDebugOverlayMesh(0.9);
      this.scene.add(this.navDebugOverlay);
    }
    if (this.navDebugOverlay) {
      this.navDebugOverlay.visible = visible;
    }
  }

  public isNavDebugVisible(): boolean {
    return this.navDebugVisible;
  }

  public applyTimeOfDay(phase: TimeOfDayPhase): void {
    this.timeOfDay = phase;
    const vistaPreset = this.exteriorVista.setTimeOfDay(phase);
    this.scene.background = new THREE.Color(vistaPreset.bgHex);
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.set(vistaPreset.fogHex);
    }
    this.hemiLight.color.set(vistaPreset.hemiSky);
    this.hemiLight.groundColor.set(vistaPreset.hemiGround);
    this.hemiLight.intensity = vistaPreset.hemiIntensity;
    this.sunLight.color.set(vistaPreset.sunHex);
    this.sunLight.intensity = vistaPreset.sunIntensity;
    this.sunLight.position.set(...vistaPreset.sunPos);
    this.ambientLight.color.set(vistaPreset.ambientHex);
    this.ambientLight.intensity = vistaPreset.ambientIntensity;

    // Show golden anime window sunbeams only during daytime
    const showSunbeams = phase === 'day';
    this.scene.traverse((obj) => {
      if (obj.name === 'anime_window_sunbeam') {
        obj.visible = showSunbeams;
      }
    });
  }

  public setQuality(quality: QualityPreset): void {
    this.quality = quality;
  }

  public update(dt: number, elapsed: number, playerPos?: THREE.Vector3, playerForward?: THREE.Vector3): void {
    // 1. Animate doors & mark colliders dirty if blocking state transitions
    for (const d of this.doors) {
      if (Math.abs(d.current - d.target) > 0.002) {
        const wasBlocking = Math.abs(d.target - d.closedValue) < 0.05 && Math.abs(d.current - d.closedValue) < 0.35;
        d.current += (d.target - d.current) * Math.min(1, dt * 6.5);
        if (d.kind === 'swing') d.object.rotation.y = d.current;
        else if (d.kind === 'slideX') d.object.position.x = d.current;
        else d.object.position.z = d.current;
        const nowBlocking = Math.abs(d.target - d.closedValue) < 0.05 && Math.abs(d.current - d.closedValue) < 0.35;
        if (wasBlocking !== nowBlocking) {
          this.collidersDirty = true;
        }
      }
    }

    // 2. Animate rolling shutter
    const sTarget = this.shutterOpen ? 1 : 0;
    if (Math.abs(this.shutterLerp - sTarget) > 0.002) {
      this.shutterLerp += (sTarget - this.shutterLerp) * Math.min(1, dt * 3.2);
      const sy = Math.max(0.06, 1 - this.shutterLerp * 0.94);
      this.shutterMesh.scale.y = sy;
      this.shutterMesh.position.y = Y_1F + 2.38 - (2.38 * sy) * 0.5;
    }

    // 3. Animate freezer lid, toy chest lid, pull-down attic ladder
    const fTarget = this.freezerOpen ? 1 : 0;
    if (Math.abs(this.freezerLidLerp - fTarget) > 0.002) {
      this.freezerLidLerp += (fTarget - this.freezerLidLerp) * Math.min(1, dt * 6);
      this.freezerLidPivot.rotation.x = THREE.MathUtils.lerp(0, -1.25, this.freezerLidLerp);
    }
    const tTarget = this.toyChestOpen ? 1 : 0;
    if (Math.abs(this.toyChestLerp - tTarget) > 0.002) {
      this.toyChestLerp += (tTarget - this.toyChestLerp) * Math.min(1, dt * 5.5);
      this.toyChestLidPivot.rotation.x = THREE.MathUtils.lerp(0, -1.35, this.toyChestLerp);
    }
    const aTarget = this.atticOpen ? 1 : 0;
    if (Math.abs(this.atticLadderLerp - aTarget) > 0.002) {
      this.atticLadderLerp += (aTarget - this.atticLadderLerp) * Math.min(1, dt * 4.5);
      this.atticLadderPivot.rotation.z = THREE.MathUtils.lerp(0, 0.94, this.atticLadderLerp);
    }

    // 4. Thrown battery radio physics + attractor sync
    if (this.radio.carried && playerPos) {
      this.radio.position.set(playerPos.x, playerPos.y + 0.9, playerPos.z);
      attractorManager.setPosition('h3_battery_radio', this.radio.position, true);
    } else if (this.radio.thrown) {
      const subDt = Math.min(dt, 0.04);
      this.radio.velocity.y -= 14.5 * subDt;
      this.radio.position.addScaledVector(this.radio.velocity, subDt);
      this.radio.position.x = THREE.MathUtils.clamp(this.radio.position.x, 0.4 * H3_SCALE_XZ, (W_STORE - 0.4) * H3_SCALE_XZ);
      this.radio.position.z = THREE.MathUtils.clamp(this.radio.position.z, 0.4 * H3_SCALE_XZ, (D_STORE - 0.4) * H3_SCALE_XZ);
      const floorY = this.getFloorHeight(this.radio.position.x, this.radio.position.z, this.radio.position.y) + 0.1;
      if (this.radio.position.y <= floorY) {
        this.radio.position.y = floorY;
        this.radio.thrown = false;
        this.radio.velocity.set(0, 0, 0);
        audioEngine.playSfx('prop_knock_hard', this.radio.position, 0.85, GAME_CONFIG.noiseRadii.knockedPropMin);
        gameEventBus.emit('noise', {
          source: 'thrown_radio',
          position: { x: this.radio.position.x, y: this.radio.position.y, z: this.radio.position.z },
          radius: GAME_CONFIG.noiseRadii.knockedPropMin,
          indoor: true,
        });
      }
      this.radioMesh.position.copy(this.radio.position);
      attractorManager.setPosition('h3_battery_radio', this.radio.position, true);
    }

    // 5. Bob collectible parts
    for (let i = 0; i < this.parts.length; i++) {
      const p = this.parts[i];
      if (!p.collected && p.mesh.visible) {
        p.mesh.rotation.y = elapsed * 1.8 + i;
        p.mesh.position.y = p.position.y + Math.sin(elapsed * 2.8 + i) * 0.04;
      }
    }

    // 6. Lore note shimmer
    this.loreNotes.update(elapsed);

    // 7. Walk-in fridge fog-breath particles
    if (playerPos && this.isInWalkInFridge(playerPos)) {
      this.fogSpawnAccum += dt;
      if (this.fogSpawnAccum >= 0.22) {
        this.fogSpawnAccum = 0;
        const slot = this.fogParticles.find((fp) => fp.life <= 0);
        if (slot) {
          const fwd = playerForward ? playerForward.clone().normalize() : new THREE.Vector3(0, 0, -1);
          slot.mesh.position.set(
            playerPos.x + fwd.x * 0.45 + (Math.random() - 0.5) * 0.12,
            playerPos.y + 1.22,
            playerPos.z + fwd.z * 0.45 + (Math.random() - 0.5) * 0.12
          );
          slot.vel.set(
            fwd.x * 0.35 + (Math.random() - 0.5) * 0.12,
            0.18 + Math.random() * 0.1,
            fwd.z * 0.35 + (Math.random() - 0.5) * 0.12
          );
          slot.maxLife = 1.05 + Math.random() * 0.45;
          slot.life = slot.maxLife;
          slot.mesh.scale.setScalar(0.55);
          slot.mesh.visible = true;
        }
      }
    }
    for (const fp of this.fogParticles) {
      if (fp.life <= 0) continue;
      fp.life -= dt;
      if (fp.life <= 0) {
        fp.mesh.visible = false;
        continue;
      }
      fp.mesh.position.addScaledVector(fp.vel, dt);
      const t = 1 - fp.life / fp.maxLife;
      fp.mesh.scale.setScalar(0.55 + t * 1.45);
      (fp.mesh.material as THREE.MeshBasicMaterial).opacity = Math.sin(t * Math.PI) * 0.42;
    }

    // 8. Dynamic point light pooling
    const maxL = Math.min(this.pointLightPool.length, GAME_CONFIG.qualityTiers[this.quality].maxPointLights);
    const refPos = playerPos ?? new THREE.Vector3(5.6, 1.5, 5.2);
    const activeLamps = this.roomLights
      .filter((l) => l.isOn)
      .sort((a, b) => a.pos.distanceToSquared(refPos) - b.pos.distanceToSquared(refPos));
    for (let i = 0; i < this.pointLightPool.length; i++) {
      const pl = this.pointLightPool[i];
      if (i < maxL && i < activeLamps.length) {
        const l = activeLamps[i];
        pl.visible = true;
        pl.position.copy(l.pos);
        pl.color.setHex(l.color);
        pl.distance = l.distance;
        pl.intensity = this.timeOfDay === 'night' ? l.nightIntensity : l.dayIntensity;
      } else {
        pl.visible = false;
      }
    }
  }

  public dispose(): void {
    attractorManager.clearForHouse('house3_store');
    this.exteriorVista?.dispose();
    this.loreNotes.dispose();
    this.texSet.dispose();
    this.propTex.dispose();
    for (const g of this.ownedGeos) g.dispose();
    for (const m of this.ownedMats) m.dispose();
  }
}
