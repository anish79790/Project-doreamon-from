import * as THREE from 'three';
import { ColliderBox } from '../config';
import { QualityPreset } from '../main';
import {
  GAME_CONFIG,
  NOBITA_WALL_SWITCH_CONFIGS,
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
import { NobitaInteractable, NobitaPreviewPose } from './nobitaHouseSystem';
import {
  buildSculptedPedalTrashBin,
  buildSculptedSlipperPair,
  populateNobitaHouse2CProps,
} from './roomProps2C';
import { House1LoreNotesPropSet } from '../../story/loreNoteProps';
import { NobitaTextureLibrary } from './textures';
import { applyAnimeCelShadingToSubtree } from '../shared/animeCelShading';
import {
  cloneStairParams,
  cloneTransform,
  CustomInteriorObject,
  CustomInteriorSpawnKind,
  DEFAULT_STAIR_PARAMS,
  InteriorCategory,
  InteriorFloor,
  InteriorItemInfo,
  InteriorSavedLayout,
  InteriorTransform,
  loadSavedInteriorLayout,
  StairParams,
} from './interiorEditorTypes';

import {
  BuildingNavGrid,
  DoorAuditDef,
  NavAuditReport,
  NavFloorRect,
  RoomAuditDef,
} from '../../systems/navGrid';
import {
  buildSculptedBathDuckboard,
  buildSculptedBathWashArea,
  buildSculptedChabudaiSet,
  buildSculptedGasStoveCounter,
  buildSculptedHallwayPhoneStand,
  buildSculptedIconicSideboard,
  buildSculptedKitchenSinkCounter,
  buildSculptedLaundryBasket,
  buildSculptedNobitaLampAndAccessories,
  buildSculptedOfuroBathtub,
  buildSculptedParlorSofa,
  buildSculptedRetroFridge,
  buildSculptedSwivelChair,
  buildSculptedToilet,
  buildSculptedToiletAccessories,
  buildSculptedTrashBin,
  buildSculptedTVAndCabinet,
  buildSculptedWallClockAndArt,
  buildSculptedWashingMachine,
  buildSculptedWashroomVanity,
} from './detailedProps';

// Canonical Nobita House Floorplan coordinates (matching Ground Floor Layout reference)
const X_DIV = 4.9; // Parlor / Living (west) <-> Genkan / Stairs / Hallway (center)
const X_HALL_E = 7.3; // Central Hallway East wall <-> East Wet-Room Wing
const X_WING_E = 9.55; // East Wet-Room Wing exterior East wall
const X_KITCHEN_W = 1.8; // Back Kitchen & Dining West wall (top-left open for backyard & storage shed)
const X_KITCHEN_E = 8.0; // Back Kitchen & Dining East wall (with back garden door)

const Z_GENKAN = 1.95; // Genkan sunken tile -> step up into hallway
const Z_PARLOR = 3.6; // Parlor (front) <-> Tatami Living (middle)
const Z_WING_S = 2.95; // East Wet-Room Wing South exterior wall
const Z_TOILET_N = 4.35; // Toilet <-> Bathroom divider
const Z_BATH_N = 6.05; // Bathroom <-> Washroom divider
const Z_KITCHEN_S = 7.6; // Tatami Living / Hallway / East Wing <-> Back Kitchen & Dining
const Z_KITCHEN_N = 10.8; // Back Kitchen exterior North wall

const Y_GENKAN = 0.0;
const Y_1F = 0.25;
const Y_CEIL_1F = 3.0; // Bottom of 1F ceiling slab (0.06m thick -> 2.97..3.03)
const Y_2F = 3.35; // Top of 2F floor slab (0.20m thick -> 3.15..3.35 -> 12cm clean air gap above 1F ceiling, ZERO Z-fighting!)
const Y_CEIL_2F = 6.15;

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
  autoRadius: number;
  colliderIdx?: number;
  promptOpen?: string;
  promptClose?: string;
  /** Optional parent editable record id so door center updates if moved */
  parentItemId?: string;
}

interface InteriorColliderEntry {
  box: ColliderBox;
  enabled: boolean;
}

interface EditableInteriorRecord {
  id: string;
  name: string;
  floor: InteriorFloor;
  category: InteriorCategory;
  isCustom: boolean;
  isStairs: boolean;
  group: THREE.Group;
  baseTransform: InteriorTransform;
  transform: InteriorTransform;
  localBox: THREE.Box3;
  baseSize: { w: number; h: number; d: number };
  hasCollider: boolean;
  colliderIdx: number;
  customKind?: CustomInteriorSpawnKind;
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

export type SwitchValidationStatus = 'OK' | 'SNAPPED' | 'FAILED';

export interface SwitchValidationResult {
  id: string;
  roomId: string;
  wallId: string;
  label: string;
  status: SwitchValidationStatus;
  wallDistM: number;
  position: { x: number; y: number; z: number };
  normal: { x: number; y: number; z: number };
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

interface HidingDrawerEntry {
  id: string;
  label: string;
  partId: string;
  partLabel: string;
  parentItemId: string;
  drawerGroup: THREE.Group;
  axis: 'x' | 'z';
  closedOffset: number;
  openOffset: number;
  current: number;
  target: number;
  partGroup: THREE.Group;
  partGlowMat: THREE.MeshStandardMaterial;
  collected: boolean;
  worldCenter: THREE.Vector3;
  partWorldPos: THREE.Vector3;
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

function addCyl(
  parent: THREE.Object3D,
  rt: number,
  rb: number,
  h: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  seg = 12
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.position.set(x, y, z);
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

export class NobitaInteriorScene {
  public readonly scene = new THREE.Scene();
  private readonly root = new THREE.Group();
  private readonly ceil1Group = new THREE.Group();
  private readonly ceil2Group = new THREE.Group();
  private readonly cutawayWalls: THREE.Object3D[] = [];
  private readonly backdropGroup = new THREE.Group();

  private readonly tex: NobitaTextureLibrary;
  private quality: QualityPreset;
  private cutaway = false;
  private nightMode = false;
  private timeOfDay: TimeOfDayPhase = 'day';
  private collidersDirty = true;

  private readonly colliders: InteriorColliderEntry[] = [];
  private readonly doors: AnimatedDoor[] = [];
  private readonly creatureBoltedDoors = new Set<string>();
  private redAlert01 = 0;
  private readonly customInteractables: NobitaInteractable[] = [];
  private readonly wallSwitches: WallSwitchEntry[] = [];
  private readonly hidingDrawers: HidingDrawerEntry[] = [];
  private readonly roomLights: RoomLightAnchor[] = [];
  private readonly pointLights: THREE.PointLight[] = [];
  private readonly lampGlowMats: THREE.MeshStandardMaterial[] = [];
  private readonly shaftMats: THREE.MeshBasicMaterial[] = [];
  private readonly skyClouds: THREE.Group[] = [];
  private activePointLightCount = 0;

  private radialPoolTex: THREE.CanvasTexture | null = null;
  private shaftGradTex: THREE.CanvasTexture | null = null;
  private dustPoints: THREE.Points | null = null;
  private dustVelocities: Float32Array | null = null;

  private hemiLight!: THREE.HemisphereLight;
  private sunLight!: THREE.DirectionalLight;
  private fillLight!: THREE.DirectionalLight;

  // Shared PBR glass materials (clear reflective sliding window glass + frosted bath glass)
  private clearGlassMat!: THREE.MeshPhysicalMaterial;
  private frostedGlassMat!: THREE.MeshStandardMaterial;

  // Interactive props
  private timeMachineDrawer: THREE.Group | null = null;
  private timeMachinePortal: THREE.Mesh | null = null;
  private timeMachineOpen = false;
  private timeMachineLerp = 0;
  private doraemonGroup: THREE.Group | null = null;

  // Editable interior registry & parametric staircase state
  private readonly editableItems = new Map<string, EditableInteriorRecord>();
  private readonly editableOrder: string[] = [];
  private stairParams: StairParams = cloneStairParams(DEFAULT_STAIR_PARAMS);
  private stairsGroup = new THREE.Group();
  private stairsColliderIdx = -1;
  private wallCounter = 0;
  private customCounter = 0;
  private editorFloorView: InteriorFloor | null = null;

  // Reusable 0.1m capsule-aware navigation grid & Dev debug overlay
  private navGrid: BuildingNavGrid | null = null;
  private navOverlayGroup: THREE.Group | null = null;
  private showNavOverlay = false;

  // Task 2C Unified Prop Interaction, Knockable Physics & Hiding Manager
  public readonly propManager = new PropInteractionManager();
  private readonly loreNotes = new House1LoreNotesPropSet();
  private keyMesh2C: THREE.Group | null = null;
  private lastPlayerSprinting = false;

  constructor(quality: QualityPreset = 'high', maxAniso = 4, nightMode = false) {
    this.quality = quality;
    this.tex = new NobitaTextureLibrary(quality, maxAniso);

    this.scene.background = new THREE.Color('#9ed0f5');
    this.scene.fog = new THREE.Fog('#c8e4f7', 26, 78);
    this.scene.add(this.root);
    this.scene.add(this.backdropGroup);
    this.root.add(this.ceil1Group);
    this.root.add(this.ceil2Group);
    this.root.add(this.stairsGroup);

    this.clearGlassMat = new THREE.MeshPhysicalMaterial({
      color: '#e8f6ff',
      roughness: 0.06,
      metalness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.frostedGlassMat = new THREE.MeshStandardMaterial({
      color: '#cfe4f2',
      roughness: 0.55,
      metalness: 0.05,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.radialPoolTex = this.createRadialPoolTexture();
    this.shaftGradTex = this.createShaftGradientTexture();

    this.setupLighting();
    this.buildOutdoorNeighborhoodBackdrop();
    this.build1FStructureAndWindows();
    this.build1FFurniture();
    this.buildStaircase();
    this.build2FStructureAndWindows();
    this.build2FNobitaRoomAndLanding();
    this.buildWallSwitches();
    const populated2C = populateNobitaHouse2CProps(
      this.root,
      this.tex,
      this.propManager,
      (id, name, floor, category, group, hasCol) =>
        this.registerExternalEditableGroup(id, name, floor, category, group, hasCol)
    );
    this.keyMesh2C = populated2C.keyMesh;
    this.root.add(this.loreNotes.root);
    this.buildWindowLightShaftsAndDust();
    this.applySavedLayout(loadSavedInteriorLayout());
    this.validateAndSnapSwitches();
    applyAnimeCelShadingToSubtree(this.root);
    this.applyShadowFlags();
    this.setTimeOfDay(nightMode ? 'night' : 'day');
  }

  private createRadialPoolTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
      grad.addColorStop(0, 'rgba(255, 232, 178, 0.52)');
      grad.addColorStop(0.45, 'rgba(255, 224, 160, 0.22)');
      grad.addColorStop(1, 'rgba(255, 224, 160, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 128, 128);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createShaftGradientTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 128;
    const ctx = c.getContext('2d');
    if (ctx) {
      const grad = ctx.createLinearGradient(0, 0, 0, 128);
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.42)');
      grad.addColorStop(0.55, 'rgba(255, 255, 255, 0.16)');
      grad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 128);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private setupLighting(): void {
    // Atmospheric low indoor ambient (0.28 day, 0.18 night — never fully black!)
    this.hemiLight = new THREE.HemisphereLight('#eef5ff', '#b8a58e', GAME_CONFIG.lighting.indoorAmbientDay);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff2d4', 0.58);
    this.sunLight.position.set(-14, 18, -10);
    this.sunLight.castShadow = this.quality !== 'low';
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.left = -16;
    this.sunLight.shadow.camera.right = 16;
    this.sunLight.shadow.camera.top = 16;
    this.sunLight.shadow.camera.bottom = -16;
    this.sunLight.shadow.bias = -0.0006;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);

    this.fillLight = new THREE.DirectionalLight('#d8ecff', 0.22);
    this.fillLight.position.set(14, 11, 14);
    this.scene.add(this.fillLight);

    // Pool of 4 real PointLights (capped per quality tier: Low 2, Medium 3, High 4)
    for (let i = 0; i < 4; i++) {
      const pl = new THREE.PointLight('#ffe8be', 0, 10.5, 1.45);
      pl.castShadow = false;
      this.scene.add(pl);
      this.pointLights.push(pl);
    }
  }

  private tagGroupRecursive(obj: THREE.Object3D, itemId: string): void {
    obj.userData.interiorItemId = itemId;
    obj.traverse((child) => {
      child.userData.interiorItemId = itemId;
    });
  }

  private createEditableGroup(
    id: string,
    name: string,
    floor: InteriorFloor,
    category: InteriorCategory,
    x: number,
    y: number,
    z: number,
    rotY = 0,
    hasCollider = true,
    buildFn?: (g: THREE.Group) => void,
    isCustom = false,
    customKind?: CustomInteriorSpawnKind
  ): THREE.Group {
    const g = new THREE.Group();
    g.name = id;
    if (buildFn) buildFn(g);

    // Measure local bounding box at identity transform before placing in world
    g.position.set(0, 0, 0);
    g.rotation.set(0, 0, 0);
    g.scale.set(1, 1, 1);
    g.updateMatrixWorld(true);
    const localBox = new THREE.Box3().setFromObject(g);
    if (localBox.isEmpty()) {
      localBox.set(new THREE.Vector3(-0.25, 0, -0.25), new THREE.Vector3(0.25, 0.5, 0.25));
    }
    const sz = new THREE.Vector3();
    localBox.getSize(sz);

    g.position.set(x, y, z);
    g.rotation.y = rotY;
    this.root.add(g);
    this.tagGroupRecursive(g, id);

    const baseTransform: InteriorTransform = {
      x,
      y,
      z,
      rotY,
      scaleX: 1,
      scaleY: 1,
      scaleZ: 1,
      visible: true,
    };

    let colliderIdx = -1;
    if (hasCollider) {
      colliderIdx = this.addCollider(0, 0, 0, 0, 0, 0);
    }

    const rec: EditableInteriorRecord = {
      id,
      name,
      floor,
      category,
      isCustom,
      isStairs: false,
      group: g,
      baseTransform: cloneTransform(baseTransform),
      transform: cloneTransform(baseTransform),
      localBox,
      baseSize: {
        w: Math.max(0.05, +sz.x.toFixed(3)),
        h: Math.max(0.05, +sz.y.toFixed(3)),
        d: Math.max(0.05, +sz.z.toFixed(3)),
      },
      hasCollider,
      colliderIdx,
      customKind,
    };

    this.editableItems.set(id, rec);
    if (!this.editableOrder.includes(id)) {
      this.editableOrder.push(id);
    }

    if (hasCollider) {
      this.syncItemCollider(rec);
    }
    return g;
  }

  private registerExternalEditableGroup(
    id: string,
    name: string,
    floor: InteriorFloor,
    category: InteriorCategory,
    g: THREE.Group,
    hasCollider = false
  ): void {
    if (this.editableItems.has(id)) return;
    g.name = id;

    // Preserve initial transform while measuring accurate localBox around origin
    const savedPos = g.position.clone();
    const savedRot = g.rotation.clone();
    const savedScale = g.scale.clone();

    g.position.set(0, 0, 0);
    g.rotation.set(0, 0, 0);
    g.scale.set(1, 1, 1);
    g.updateMatrixWorld(true);
    const localBox = new THREE.Box3().setFromObject(g);
    if (localBox.isEmpty()) {
      localBox.set(new THREE.Vector3(-0.12, 0, -0.12), new THREE.Vector3(0.12, 0.2, 0.12));
    }
    const sz = new THREE.Vector3();
    localBox.getSize(sz);

    g.position.copy(savedPos);
    g.rotation.copy(savedRot);
    g.scale.copy(savedScale);
    g.updateMatrixWorld(true);
    this.tagGroupRecursive(g, id);

    const baseTransform: InteriorTransform = {
      x: savedPos.x,
      y: savedPos.y,
      z: savedPos.z,
      rotY: savedRot.y,
      scaleX: savedScale.x,
      scaleY: savedScale.y,
      scaleZ: savedScale.z,
      visible: true,
    };

    let colliderIdx = -1;
    if (hasCollider) {
      colliderIdx = this.addCollider(0, 0, 0, 0, 0, 0);
    }

    const rec: EditableInteriorRecord = {
      id,
      name,
      floor,
      category,
      isCustom: false,
      isStairs: false,
      group: g,
      baseTransform: cloneTransform(baseTransform),
      transform: cloneTransform(baseTransform),
      localBox,
      baseSize: {
        w: Math.max(0.05, +sz.x.toFixed(3)),
        h: Math.max(0.05, +sz.y.toFixed(3)),
        d: Math.max(0.05, +sz.z.toFixed(3)),
      },
      hasCollider,
      colliderIdx,
    };

    this.editableItems.set(id, rec);
    if (!this.editableOrder.includes(id)) {
      this.editableOrder.push(id);
    }
    if (hasCollider) {
      this.syncItemCollider(rec);
    }
  }

  private syncItemCollider(rec: EditableInteriorRecord): void {
    if (!rec.hasCollider || rec.colliderIdx < 0) return;
    const entry = this.colliders[rec.colliderIdx];
    if (!entry) return;
    if (!rec.transform.visible) {
      entry.enabled = false;
      this.collidersDirty = true;
      return;
    }
    rec.group.updateMatrixWorld(true);
    const wb = rec.localBox.clone().applyMatrix4(rec.group.matrixWorld);
    // Slight XZ breathing inset on movable furniture makes rooms feel noticeably roomier & snag-free
    const wX = wb.max.x - wb.min.x;
    const wZ = wb.max.z - wb.min.z;
    const insetX = rec.category === 'furniture' && wX > 0.34 ? 0.06 : 0;
    const insetZ = rec.category === 'furniture' && wZ > 0.34 ? 0.06 : 0;
    // Ensure furniture/objects block capsule height generously when standing on their floor
    const maxY = rec.category === 'furniture' ? Math.max(wb.max.y, wb.min.y + 1.6) : wb.max.y;
    entry.box = {
      minX: wb.min.x + insetX,
      maxX: wb.max.x - insetX,
      minY: wb.min.y,
      maxY,
      minZ: wb.min.z + insetZ,
      maxZ: wb.max.z - insetZ,
    };
    entry.enabled = true;
    this.collidersDirty = true;
  }

  private addCollider(
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    minZ: number,
    maxZ: number
  ): number {
    this.colliders.push({
      box: {
        minX: Math.min(minX, maxX),
        maxX: Math.max(minX, maxX),
        minY: Math.min(minY, maxY),
        maxY: Math.max(minY, maxY),
        minZ: Math.min(minZ, maxZ),
        maxZ: Math.max(minZ, maxZ),
      },
      enabled: true,
    });
    return this.colliders.length - 1;
  }

  private addWallX(
    x1: number,
    x2: number,
    z: number,
    y0: number,
    y1: number,
    mat: THREE.Material,
    thickness = 0.14,
    addCol = true,
    isCutaway = false,
    wallLabel?: string
  ): THREE.Group {
    const w = Math.abs(x2 - x1);
    const h = y1 - y0;
    const floor: InteriorFloor = y0 >= 2.5 ? '2F' : '1F';
    this.wallCounter++;
    const id = `wall_${floor.toLowerCase()}_x_${this.wallCounter}`;
    const label = wallLabel ?? `${floor} Wall #${this.wallCounter}`;
    const g = this.createEditableGroup(
      id,
      label,
      floor,
      'walls',
      (x1 + x2) * 0.5,
      y0,
      z,
      0,
      addCol,
      (grp) => {
        addBox(grp, w, h, thickness, mat, 0, h * 0.5, 0);
      }
    );
    if (isCutaway) this.cutawayWalls.push(g);
    return g;
  }

  private addWallZ(
    x: number,
    z1: number,
    z2: number,
    y0: number,
    y1: number,
    mat: THREE.Material,
    thickness = 0.14,
    addCol = true,
    isCutaway = false,
    wallLabel?: string
  ): THREE.Group {
    const d = Math.abs(z2 - z1);
    const h = y1 - y0;
    const floor: InteriorFloor = y0 >= 2.5 ? '2F' : '1F';
    this.wallCounter++;
    const id = `wall_${floor.toLowerCase()}_z_${this.wallCounter}`;
    const label = wallLabel ?? `${floor} Wall #${this.wallCounter}`;
    const g = this.createEditableGroup(
      id,
      label,
      floor,
      'walls',
      x,
      y0,
      (z1 + z2) * 0.5,
      0,
      addCol,
      (grp) => {
        addBox(grp, thickness, h, d, mat, 0, h * 0.5, 0);
      }
    );
    if (isCutaway) this.cutawayWalls.push(g);
    return g;
  }

  /**
   * Builds a REAL recessed Japanese dual-track sliding window (引き違い窓) with:
   * - True open wall aperture (walls split cleanly left, right, below, above — you literally see the 3D neighborhood outside!)
   * - Deep interior wooden sill + casing
   * - Brushed aluminum outer frame with recessed dual tracks
   * - Two overlapping sliding glass sash panels + center crescent lock latch
   * - Optional interactive sliding sash (`[E] Slide Window`) & pleated fabric curtains on a curtain rod!
   */
  private addRealisticSlidingWindow(opts: {
    axis: 'x' | 'z'; // 'x' = wall along X (window at fixed z), 'z' = wall along Z (window at fixed x)
    fixedCoord: number;
    spanStart: number;
    spanEnd: number;
    wallStart: number;
    wallEnd: number;
    floorY: number;
    ceilY: number;
    sillY: number;
    headY: number;
    wallMat: THREE.Material;
    id: string;
    label: string;
    interactive?: boolean;
    frosted?: boolean;
    curtainColor?: string;
    curtainSide?: 1 | -1; // interior direction along normal (+1 or -1)
    isCutaway?: boolean;
  }): void {
    const {
      axis,
      fixedCoord,
      spanStart,
      spanEnd,
      wallStart,
      wallEnd,
      floorY,
      ceilY,
      sillY,
      headY,
      wallMat,
      id,
      label,
      interactive = true,
      frosted = false,
      curtainColor,
      curtainSide = 1,
      isCutaway = false,
    } = opts;

    const winW = spanEnd - spanStart;
    const winH = headY - sillY;
    const winMid = (spanStart + spanEnd) * 0.5;
    const winMidY = (sillY + headY) * 0.5;

    const floorTag: InteriorFloor = floorY >= 2.5 ? '2F' : '1F';
    // 1. Split wall around the true window hole (each wall segment is individually editable!)
    if (axis === 'x') {
      if (spanStart > wallStart + 0.02) this.addWallX(wallStart, spanStart, fixedCoord, floorY, ceilY, wallMat, 0.16, true, isCutaway, `${label} Wall L`);
      if (wallEnd > spanEnd + 0.02) this.addWallX(spanEnd, wallEnd, fixedCoord, floorY, ceilY, wallMat, 0.16, true, isCutaway, `${label} Wall R`);
      if (sillY > floorY + 0.02) this.addWallX(spanStart, spanEnd, fixedCoord, floorY, sillY, wallMat, 0.16, true, isCutaway, `${label} Lower Wall`);
      if (ceilY > headY + 0.02) this.addWallX(spanStart, spanEnd, fixedCoord, headY, ceilY, wallMat, 0.16, false, isCutaway, `${label} Top Wall`);
    } else {
      if (spanStart > wallStart + 0.02) this.addWallZ(fixedCoord, wallStart, spanStart, floorY, ceilY, wallMat, 0.16, true, isCutaway, `${label} Wall L`);
      if (wallEnd > spanEnd + 0.02) this.addWallZ(fixedCoord, spanEnd, wallEnd, floorY, ceilY, wallMat, 0.16, true, isCutaway, `${label} Wall R`);
      if (sillY > floorY + 0.02) this.addWallZ(fixedCoord, spanStart, spanEnd, floorY, sillY, wallMat, 0.16, true, isCutaway, `${label} Lower Wall`);
      if (ceilY > headY + 0.02) this.addWallZ(fixedCoord, spanStart, spanEnd, headY, ceilY, wallMat, 0.16, false, isCutaway, `${label} Top Wall`);
    }

    // 2. Window group positioned at center of opening — registered as an editable item!
    const wx = axis === 'x' ? winMid : fixedCoord;
    const wz = axis === 'x' ? fixedCoord : winMid;
    const wRotY = axis === 'x' ? (curtainSide > 0 ? 0 : Math.PI) : curtainSide > 0 ? Math.PI / 2 : -Math.PI / 2;

    const woodTrim = this.tex.solid('#8d6442', 0.68);
    const alumOuter = this.tex.solid('#9aa6b2', 0.28, 0.72);
    const alumSash = this.tex.solid('#adb8c4', 0.25, 0.76);
    const trackDark = this.tex.solid('#4b5560', 0.42, 0.6);
    const glassMat = frosted ? this.frostedGlassMat : this.clearGlassMat;

    const closedX = winW * 0.242;
    const openX = -winW * 0.215;
    let slidingSashRef: THREE.Group | null = null;

    const wg = this.createEditableGroup(
      id,
      label,
      floorTag,
      'doors_windows',
      wx,
      winMidY,
      wz,
      wRotY,
      true,
      (grp) => {
        // Deep interior wooden casing & prominent wooden window sill (0.22m deep!)
        addBox(grp, winW + 0.14, 0.05, 0.24, woodTrim, 0, -winH * 0.5 - 0.02, 0.03);
        addBox(grp, winW + 0.12, 0.05, 0.2, woodTrim, 0, winH * 0.5 + 0.02, 0.01);
        addBox(grp, 0.05, winH + 0.04, 0.2, woodTrim, -winW * 0.5 - 0.02, 0, 0.01);
        addBox(grp, 0.05, winH + 0.04, 0.2, woodTrim, winW * 0.5 + 0.02, 0, 0.01);

        // Brushed aluminum outer frame & recessed dual sliding tracks
        addBox(grp, winW, 0.045, 0.12, alumOuter, 0, -winH * 0.5 + 0.022, 0);
        addBox(grp, winW, 0.045, 0.12, alumOuter, 0, winH * 0.5 - 0.022, 0);
        addBox(grp, 0.045, winH, 0.12, alumOuter, -winW * 0.5 + 0.022, 0, 0);
        addBox(grp, 0.045, winH, 0.12, alumOuter, winW * 0.5 - 0.022, 0, 0);
        addBox(grp, winW - 0.08, 0.012, 0.022, trackDark, 0, -winH * 0.5 + 0.046, -0.022);
        addBox(grp, winW - 0.08, 0.012, 0.022, trackDark, 0, -winH * 0.5 + 0.046, 0.022);

        const sashW = winW * 0.505;
        const sashH = winH - 0.08;
        const buildSash = (zOffset: number, withLatch: boolean): THREE.Group => {
          const sg = new THREE.Group();
          sg.position.z = zOffset;
          const bar = 0.036;
          addBox(sg, sashW, bar, 0.028, alumSash, 0, sashH * 0.5 - bar * 0.5, 0);
          addBox(sg, sashW, bar, 0.028, alumSash, 0, -sashH * 0.5 + bar * 0.5, 0);
          addBox(sg, bar, sashH, 0.028, alumSash, -sashW * 0.5 + bar * 0.5, 0, 0);
          addBox(sg, bar, sashH, 0.028, alumSash, sashW * 0.5 - bar * 0.5, 0, 0);
          if (winH > 1.0) {
            addBox(sg, sashW - bar * 2, 0.024, 0.02, alumSash, 0, winH * 0.04, 0);
          }
          const pane = new THREE.Mesh(new THREE.PlaneGeometry(sashW - bar * 1.8, sashH - bar * 1.8), glassMat);
          pane.renderOrder = 4;
          sg.add(pane);
          if (withLatch) {
            addBox(sg, 0.024, 0.085, 0.026, this.tex.solid('#d9e0e6', 0.2, 0.85), -sashW * 0.5 + 0.02, 0.02, 0.024);
          }
          return sg;
        };

        const fixedSash = buildSash(-0.022, false);
        fixedSash.position.x = -winW * 0.242;
        grp.add(fixedSash);

        const slidingSash = buildSash(0.022, true);
        slidingSash.position.x = closedX;
        grp.add(slidingSash);
        slidingSashRef = slidingSash;

        if (curtainColor) {
          const rodMat = this.tex.solid('#634832', 0.55, 0.2);
          const rodLen = winW + 0.42;
          const rodY = winH * 0.5 + 0.12;
          const rod = addCyl(grp, 0.016, 0.016, rodLen, rodMat, 0, rodY, 0.13, 10);
          rod.rotation.z = Math.PI / 2;
          addBox(grp, 0.04, 0.04, 0.12, rodMat, -rodLen * 0.48, rodY, 0.08);
          addBox(grp, 0.04, 0.04, 0.12, rodMat, rodLen * 0.48, rodY, 0.08);

          const cMat = this.tex.solid(curtainColor, 0.88);
          const cDark = this.tex.solid(new THREE.Color(curtainColor).multiplyScalar(0.84).getStyle(), 0.9);
          const cH = Math.min(winH + 0.28, headY - floorY - 0.15);
          const cY = rodY - cH * 0.5 - 0.02;
          const foldCount = 4;
          for (const side of [-1, 1]) {
            const baseX = side * (winW * 0.5 + 0.02);
            for (let fi = 0; fi < foldCount; fi++) {
              const fx = baseX - side * (fi * 0.085);
              const fz = 0.125 + (fi % 2 === 0 ? 0.028 : -0.012);
              addBox(grp, 0.095, cH, 0.045, fi % 2 === 0 ? cMat : cDark, fx, cY, fz);
            }
            addBox(grp, 0.34, 0.045, 0.09, this.tex.solid('#f0e7cf', 0.85), baseX - side * 0.12, cY - cH * 0.16, 0.135);
          }
        }
      }
    );
    if (isCutaway) this.cutawayWalls.push(wg);

    if (interactive && slidingSashRef) {
      const worldCenter = new THREE.Vector3();
      if (axis === 'x') worldCenter.set(winMid, winMidY, fixedCoord + curtainSide * 0.5);
      else worldCenter.set(fixedCoord + curtainSide * 0.5, winMidY, winMid);

      this.doors.push({
        id,
        label,
        kind: 'slideX',
        object: slidingSashRef,
        closedValue: closedX,
        openValue: openX,
        current: 0,
        target: 0,
        center: worldCenter,
        autoRadius: 0,
        promptOpen: `Slide Open ${label}`,
        promptClose: `Slide Shut ${label}`,
        parentItemId: id,
      });
    }
  }

  /**
   * 360° Sunlit Tsukimidai Neighborhood Exterior visible right through EVERY sliding window!
   * Gives genuine depth: green garden, wooden Engawa + hydrangeas, concrete block fence,
   * cherry-blossom & leafy green trees, neighboring Japanese gabled roofs, utility poles & drifting clouds.
   */
  private buildOutdoorNeighborhoodBackdrop(): void {
    const bg = this.backdropGroup;
    const grassMat = this.tex.solid('#7cb860', 0.92);
    const roadMat = this.tex.solid('#c8c9ce', 0.88);
    const concreteMat = this.tex.solid('#c8c4b8', 0.9);
    const fenceMat = this.tex.getMaterial('concreteBlockDiamond', 16, 1.3);
    const fenceCapMat = this.tex.solid('#b8c2ce', 0.85);
    const trunkMat = this.tex.solid('#6d4d34', 0.86);
    const leafA = this.tex.solid('#4b9651', 0.82);
    const leafB = this.tex.solid('#64b060', 0.82);
    const sakuraA = this.tex.solid('#f7bfd0', 0.8);
    const sakuraB = this.tex.solid('#fce0ea', 0.8);

    // Wide surrounding lawn & neighborhood ground plane strictly below house foundation (-0.08)
    addBox(bg, 72, 0.1, 72, grassMat, 5.5, -0.12, 5.5, false, true);
    // Front neighborhood street outside z = -4.6
    addBox(bg, 72, 0.06, 5.4, roadMat, 5.5, -0.06, -7.2, false, true);
    // Concrete entrance path from front door (x=6.1, z=0) to gate
    addBox(bg, 1.8, 0.05, 4.6, concreteMat, 6.1, -0.04, -2.3, false, true);

    // Concrete block yard perimeter walls surrounding the garden
    const addFence = (x: number, z: number, w: number, d: number) => {
      addBox(bg, w, 1.35, d, fenceMat, x, 0.62, z, false, true);
      addBox(bg, w + 0.06, 0.07, d + 0.06, fenceCapMat, x, 1.32, z, false, false);
    };
    addFence(1.2, -4.4, 8.2, 0.22); // front-left wall
    addFence(10.8, -4.4, 6.8, 0.22); // front-right wall
    addFence(-3.0, 5.6, 0.22, 20.0); // left garden wall
    addFence(14.2, 5.6, 0.22, 20.0); // right wall
    addFence(5.6, 15.6, 17.2, 0.22); // backyard wall

    // Wooden Engawa veranda outside Tatami Living Room (x = -1.2 .. 0.0, z = 3.7 .. 7.6)
    addBox(bg, 1.25, 0.1, 4.0, this.tex.getMaterial('woodFloor', 4.0, 1.25), -0.62, 0.2, 5.65, false, true);
    for (const ez of [3.9, 5.05, 6.2, 7.35]) {
      addBox(bg, 0.09, 0.24, 0.09, this.tex.solid('#7c5534', 0.72), -1.12, 0.06, ez);
    }
    // Garden stepping stone & colorful hydrangeas outside Engawa
    addBox(bg, 0.56, 0.12, 1.25, this.tex.solid('#b5bcc4', 0.88), -1.55, 0.0, 5.65);
    const hydBlue = this.tex.solid('#7c9ce0', 0.78);
    const hydPink = this.tex.solid('#e08db8', 0.78);
    for (let i = 0; i < 6; i++) {
      const hz = 3.5 + i * 0.88;
      const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), leafA);
      b.position.set(-2.25, 0.34, hz);
      bg.add(b);
      const fl = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), i % 2 === 0 ? hydBlue : hydPink);
      fl.position.set(-2.05, 0.62, hz);
      bg.add(fl);
    }

    // Backyard orange-roofed storage shed right in top-left yard corner (exact match to canonical floorplan!)
    addBox(bg, 2.0, 2.0, 1.55, this.tex.solid('#dfd7c5', 0.85), -0.25, 0.95, 9.95);
    const shedRoof = addBox(bg, 2.25, 0.1, 1.78, this.tex.solid('#d9664c', 0.65), -0.25, 2.02, 9.95);
    shedRoof.rotation.x = 0.14;
    // Clothesline poles in backyard
    addCyl(bg, 0.04, 0.04, 2.0, this.tex.solid('#9ca4ac', 0.5, 0.5), 2.8, 0.95, 13.4, 8);
    addCyl(bg, 0.04, 0.04, 2.0, this.tex.solid('#9ca4ac', 0.5, 0.5), 6.4, 0.95, 13.4, 8);
    addBox(bg, 3.65, 0.025, 0.025, this.tex.solid('#d0d6dc', 0.4, 0.6), 4.6, 1.82, 13.4);
    addBox(bg, 0.55, 0.7, 0.04, this.tex.solid('#f7f4ea', 0.85), 4.0, 1.44, 13.4);
    addBox(bg, 0.55, 0.66, 0.04, this.tex.solid('#8ec2ea', 0.85), 5.1, 1.46, 13.4);

    // Lower coral-red roofs visible directly below 2F windows (authentic 2F window depth)
    const coralRoof = this.tex.getMaterial('coralRoof', 4, 2.5, { doubleSide: true });
    const frontAwningRoof = addBox(bg, 5.2, 0.12, 2.4, coralRoof, 2.45, 3.22, 1.0);
    frontAwningRoof.rotation.x = 0.22;
    const eastWingRoof = addBox(bg, 2.45, 0.12, 4.9, coralRoof, 8.45, 3.04, 5.28);
    eastWingRoof.rotation.z = -0.18;
    const backKitchenRoof = addBox(bg, 6.4, 0.12, 3.4, coralRoof, 4.9, 3.02, 9.25);
    backKitchenRoof.rotation.x = -0.17;

    // Trees (including a lush Sakura Cherry-Blossom tree visible right through Nobita's 2F front window, matching Screenshot 4!)
    const addTree = (tx: number, tz: number, h: number, r: number, sakura = false) => {
      addCyl(bg, 0.14, 0.24, h * 0.58, trunkMat, tx, h * 0.29 - 0.08, tz, 8);
      const m1 = sakura ? sakuraA : leafA;
      const m2 = sakura ? sakuraB : leafB;
      for (const [ox, oy, oz, rr, alt] of [
        [0, h * 0.72, 0, r, false],
        [r * 0.52, h * 0.66, r * 0.25, r * 0.72, true],
        [-r * 0.52, h * 0.68, -r * 0.2, r * 0.7, true],
        [0.1, h * 0.94, -0.1, r * 0.68, true],
      ] as Array<[number, number, number, number, boolean]>) {
        const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(rr, 1), alt ? m2 : m1);
        puff.position.set(tx + ox, oy, tz + oz);
        bg.add(puff);
      }
    };
    addTree(1.2, -3.2, 6.0, 1.65, true); // Sakura blossoms right outside Nobita's front desk window!
    addTree(-2.2, -1.8, 5.8, 1.5, false);
    addTree(-2.6, 9.5, 6.2, 1.6, false);
    addTree(11.6, -2.6, 5.2, 1.35, false);
    addTree(12.2, 12.8, 6.0, 1.55, false);
    addTree(-5.2, 5.2, 6.6, 1.85, false);
    addTree(5.2, 16.5, 6.4, 1.7, true);

    // Neighboring Japanese Houses across the street, left, right & behind (visible from ALL 1F & 2F windows!)
    const addNeighborHouse = (hx: number, hz: number, w: number, h: number, d: number, roofHex: string, wallHex: string) => {
      const g = new THREE.Group();
      g.position.set(hx, -0.08, hz);
      addBox(g, w, h, d, this.tex.solid(wallHex, 0.88), 0, h * 0.5, 0);
      const rMat = this.tex.solid(roofHex, 0.7);
      const slopeL = addBox(g, w * 0.62, 0.14, d + 0.5, rMat, -w * 0.25, h + 0.72, 0);
      slopeL.rotation.z = 0.44;
      const slopeR = addBox(g, w * 0.62, 0.14, d + 0.5, rMat, w * 0.25, h + 0.72, 0);
      slopeR.rotation.z = -0.44;
      // Simple exterior neighbor windows
      const winGlass = this.tex.solid('#8fb9d6', 0.3, 0.1);
      for (const wy of [h * 0.32, h * 0.72]) {
        addBox(g, 1.4, 0.9, d + 0.08, winGlass, -w * 0.22, wy, 0);
        addBox(g, 1.4, 0.9, d + 0.08, winGlass, w * 0.22, wy, 0);
      }
      bg.add(g);
    };
    addNeighborHouse(1.8, -14.5, 8.6, 5.8, 7.2, '#6983a0', '#f3ebdc');
    addNeighborHouse(12.6, -14.8, 8.2, 5.4, 7.0, '#789882', '#efe7d6');
    addNeighborHouse(-10.5, -13.5, 7.8, 5.2, 6.8, '#bd7e66', '#f2ece0');
    addNeighborHouse(-11.5, 4.8, 8.2, 5.6, 7.6, '#5c6673', '#ede5d5');
    addNeighborHouse(21.5, 5.4, 8.6, 5.8, 7.6, '#758fa8', '#f1eadc');
    addNeighborHouse(3.5, 22.8, 9.2, 5.6, 7.4, '#b88668', '#f0e9da');
    addNeighborHouse(15.2, 22.5, 8.0, 5.2, 7.0, '#6e947e', '#ede6d6');

    // Neighborhood utility poles & power lines in front street
    const poleMat = this.tex.solid('#9ca3ad', 0.85);
    const wireMat = this.tex.solid('#3a4048', 0.5);
    for (const px of [-3.5, 11.2]) {
      addCyl(bg, 0.11, 0.14, 8.2, poleMat, px, 4.0, -5.0, 8);
      addBox(bg, 1.35, 0.08, 0.08, poleMat, px, 7.3, -5.0);
    }
    addBox(bg, 14.8, 0.02, 0.02, wireMat, 3.85, 7.34, -5.0);
    addBox(bg, 14.8, 0.02, 0.02, wireMat, 3.85, 7.04, -5.0);

    // Soft anime cumulus clouds drifting high in the blue sky outside windows
    const cloudMat = this.tex.solid('#ffffff', 0.95);
    for (const [cx, cy, cz, sc] of [
      [-6, 13.5, -24, 1.3],
      [14, 15.0, -26, 1.5],
      [-22, 13.0, 6, 1.25],
      [26, 14.5, 8, 1.3],
      [5, 14.0, 28, 1.4],
    ] as Array<[number, number, number, number]>) {
      const cg = new THREE.Group();
      cg.position.set(cx, cy, cz);
      for (const [ox, oy, oz, r] of [
        [0, 0, 0, 2.2],
        [2.0, -0.2, 0.2, 1.65],
        [-2.0, -0.3, -0.1, 1.6],
        [0.6, 0.8, -0.2, 1.5],
      ] as Array<[number, number, number, number]>) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(r * sc, 10, 8), cloudMat);
        puff.scale.set(1.25, 0.62, 0.95);
        puff.position.set(ox * sc, oy * sc, oz * sc);
        cg.add(puff);
      }
      bg.add(cg);
      this.skyClouds.push(cg);
    }
  }

  private build1FStructureAndWindows(): void {
    const cream = (w: number, h: number) => this.tex.getMaterial('plasterCream', w, h);
    const mint = (w: number, h: number) => this.tex.getMaterial('plasterMint', w, h);
    const sage = (w: number, h: number) => this.tex.getMaterial('plasterSage', w, h);
    const woodPost = this.tex.solid('#7c5638', 0.72);
    const doorWood = this.tex.solid('#c87646', 0.56);
    const doorDark = this.tex.solid('#8f4c34', 0.58);

    // === 1F FLOORS (canonical floorplan — single non-overlapping editable slab per room -> ZERO Z-fighting!) ===
    // 1. Entry Genkan (x: 4.9..7.3, z: 0.0..1.95)
    this.createEditableGroup('floor_1f_genkan', '1F Genkan Tile Floor', '1F', 'floors', 6.1, 0, Z_GENKAN * 0.5, 0, false, (g) => {
      addBox(g, X_HALL_E - X_DIV, 0.16, Z_GENKAN, this.tex.getMaterial('genkanTile', X_HALL_E - X_DIV, Z_GENKAN), 0, -0.08, 0, false, true);
      addBox(g, X_HALL_E - X_DIV, 0.25, 0.12, this.tex.solid('#7c5534', 0.65), 0, 0.125, Z_GENKAN * 0.5, false, true);
    });
    // 2. Front-Left Seating / Parlor Room (x: 0.0..4.9, z: 0.0..3.6)
    this.createEditableGroup('floor_1f_seating', '1F Front Parlor Floor', '1F', 'floors', X_DIV * 0.5, 0, Z_PARLOR * 0.5, 0, false, (g) => {
      addBox(g, X_DIV, 0.25, Z_PARLOR, this.tex.getMaterial('woodFloor', X_DIV, Z_PARLOR), 0, Y_1F * 0.5, 0, false, true);
    });
    // 3. Central Hallway & Central Stair Base (x: 4.9..7.3, z: 1.95..7.6)
    this.createEditableGroup('floor_1f_hallway', '1F Central Hallway & Stair Floor', '1F', 'floors', 6.1, 0, (Z_GENKAN + Z_KITCHEN_S) * 0.5, 0, false, (g) => {
      addBox(g, X_HALL_E - X_DIV, 0.25, Z_KITCHEN_S - Z_GENKAN, this.tex.getMaterial('woodFloor', X_HALL_E - X_DIV, Z_KITCHEN_S - Z_GENKAN), 0, Y_1F * 0.5, 0, false, true);
    });
    // 4. Middle-Left Tatami Living / Dining Room (x: 0.0..4.9, z: 3.6..7.6)
    this.createEditableGroup('floor_1f_living', '1F Tatami Living Floor', '1F', 'floors', X_DIV * 0.5, 0, (Z_PARLOR + Z_KITCHEN_S) * 0.5, 0, false, (g) => {
      addBox(g, X_DIV, 0.25, Z_KITCHEN_S - Z_PARLOR, this.tex.getMaterial('tatami', X_DIV, Z_KITCHEN_S - Z_PARLOR), 0, Y_1F * 0.5, 0, false, true);
    });
    // 5. East Wet-Room Wing: Toilet (z 2.95..4.35), Bathroom (z 4.35..6.05), Washroom (z 6.05..7.60)
    const wingW = X_WING_E - X_HALL_E;
    const wingCX = (X_HALL_E + X_WING_E) * 0.5;
    this.createEditableGroup('floor_1f_toilet', '1F East Wing Toilet Floor', '1F', 'floors', wingCX, 0, (Z_WING_S + Z_TOILET_N) * 0.5, 0, false, (g) => {
      addBox(g, wingW, 0.25, Z_TOILET_N - Z_WING_S, this.tex.getMaterial('genkanTile', wingW, Z_TOILET_N - Z_WING_S), 0, Y_1F * 0.5, 0, false, true);
    });
    this.createEditableGroup('floor_1f_bath', '1F East Wing Bathroom Floor', '1F', 'floors', wingCX, 0, (Z_TOILET_N + Z_BATH_N) * 0.5, 0, false, (g) => {
      addBox(g, wingW, 0.25, Z_BATH_N - Z_TOILET_N, this.tex.getMaterial('bathTile', wingW, Z_BATH_N - Z_TOILET_N), 0, Y_1F * 0.5, 0, false, true);
    });
    this.createEditableGroup('floor_1f_wash', '1F East Wing Washroom Floor', '1F', 'floors', wingCX, 0, (Z_BATH_N + Z_KITCHEN_S) * 0.5, 0, false, (g) => {
      addBox(g, wingW, 0.25, Z_KITCHEN_S - Z_BATH_N, this.tex.getMaterial('bathTile', wingW, Z_KITCHEN_S - Z_BATH_N), 0, Y_1F * 0.5, 0, false, true);
    });
    // 6. Back Dedicated Kitchen & Dining Room (x: 1.8..8.0, z: 7.6..10.8) — iconic light aqua ceramic tile floor!
    const kitW = X_KITCHEN_E - X_KITCHEN_W;
    const kitD = Z_KITCHEN_N - Z_KITCHEN_S;
    this.createEditableGroup('floor_1f_kitchen', '1F Kitchen & Dining Tile Floor', '1F', 'floors', (X_KITCHEN_W + X_KITCHEN_E) * 0.5, 0, (Z_KITCHEN_S + Z_KITCHEN_N) * 0.5, 0, false, (g) => {
      addBox(g, kitW, 0.25, kitD, this.tex.getMaterial('bathTile', kitW, kitD), 0, Y_1F * 0.5, 0, false, true);
    });

    // === 1F EXTERIOR WALLS + REALISTIC SLIDING WINDOWS ===
    // A. Front Wall (z = 0.0): Parlor window (x 1.2..3.7) + Genkan Front Exit Door (x 5.35..6.85)
    this.addRealisticSlidingWindow({
      axis: 'x',
      fixedCoord: 0.0,
      spanStart: 1.2,
      spanEnd: 3.7,
      wallStart: 0.0,
      wallEnd: X_DIV,
      floorY: Y_1F,
      ceilY: Y_CEIL_1F,
      sillY: Y_1F + 0.85,
      headY: Y_1F + 2.15,
      wallMat: mint(X_DIV, 2.75),
      id: 'win_1f_seating',
      label: 'Parlor Window',
      curtainColor: '#d9c69e',
      curtainSide: 1,
      isCutaway: true,
    });
    this.addWallX(X_DIV, 5.35, 0.0, 0.0, Y_CEIL_1F, cream(0.45, 3.0), 0.16, true, true);
    this.addWallX(6.85, X_HALL_E, 0.0, 0.0, Y_CEIL_1F, cream(0.45, 3.0), 0.16, true, true);
    this.addWallX(5.35, 6.85, 0.0, 2.25, Y_CEIL_1F, cream(1.5, 0.75), 0.16, false, true);
    this.createEditableGroup('front_exit_door', 'Front Entrance Door', '1F', 'doors_windows', 6.1, 0, 0.0, 0, true, (g) => {
      addBox(g, 1.54, 2.28, 0.12, doorDark, 0, 1.14, 0, false, true);
      addBox(g, 0.96, 2.08, 0.07, doorWood, -0.24, 1.04, 0.05);
      addBox(g, 0.44, 0.48, 0.04, this.clearGlassMat, -0.24, 1.52, 0.07);
      addBox(g, 0.04, 0.16, 0.08, this.tex.solid('#d4b158', 0.25, 0.8), 0.12, 1.0, 0.09);
      addBox(g, 0.44, 2.04, 0.05, this.frostedGlassMat, 0.48, 1.04, 0.04);
    });
    this.customInteractables.push({
      id: 'nobita_exit_door',
      prompt: 'Exit to Tsukimidai',
      message: "Leaving Nobita's House...",
      worldPos: new THREE.Vector3(6.1, 1.0, 0.5),
      radius: 2.3,
      action: 'exitHouse',
    });

    // B. West Exterior Wall (x = 0.0): Parlor solid + Full-height Engawa sliding glass doors for Tatami Living!
    this.addWallZ(0.0, 0.0, Z_PARLOR, Y_1F, Y_CEIL_1F, mint(Z_PARLOR, 2.75), 0.16, true, true);
    this.addRealisticSlidingWindow({
      axis: 'z',
      fixedCoord: 0.0,
      spanStart: 4.2,
      spanEnd: 7.0,
      wallStart: Z_PARLOR,
      wallEnd: Z_KITCHEN_S,
      floorY: Y_1F,
      ceilY: Y_CEIL_1F,
      sillY: Y_1F + 0.08,
      headY: Y_1F + 2.12,
      wallMat: cream(Z_KITCHEN_S - Z_PARLOR, 2.75),
      id: 'win_1f_engawa',
      label: 'Tatami Engawa Sliding Glass Door',
      curtainColor: '#5ea39d',
      curtainSide: 1,
      isCutaway: true,
    });
    // North exterior edge of Tatami Living west of Kitchen (z = 7.6, x = 0.0..1.8)
    this.addWallX(0.0, X_KITCHEN_W, Z_KITCHEN_S, Y_1F, Y_CEIL_1F, cream(X_KITCHEN_W, 2.75), 0.16, true, false, 'Living North Exterior Wall');

    // C. East Exterior Wall of Genkan & Front Hallway before East Wet-Room Wing (x = 7.3, z = 0..2.95)
    this.addWallZ(X_HALL_E, 0.0, Z_WING_S, 0.0, Y_CEIL_1F, cream(Z_WING_S, 3.0), 0.16, true, false, 'Genkan East Exterior Wall');

    // D. East Wet-Room Wing Exterior Walls (x: 7.3..9.55, z: 2.95..7.60)
    this.addWallX(X_HALL_E, X_WING_E, Z_WING_S, Y_1F, Y_CEIL_1F, cream(wingW, 2.75), 0.16, true, false, 'East Wing South Exterior Wall');
    this.addWallX(X_HALL_E, X_WING_E, Z_KITCHEN_S, Y_1F, Y_CEIL_1F, mint(wingW, 2.75), 0.16, true, false, 'East Wing North Exterior Wall');
    // East Wall (x = 9.55) with 3 frosted sliding windows (Toilet / Bathroom / Washroom)
    this.addRealisticSlidingWindow({
      axis: 'z',
      fixedCoord: X_WING_E,
      spanStart: 3.35,
      spanEnd: 3.95,
      wallStart: Z_WING_S,
      wallEnd: Z_TOILET_N,
      floorY: Y_1F,
      ceilY: Y_CEIL_1F,
      sillY: Y_1F + 1.22,
      headY: Y_1F + 2.05,
      wallMat: cream(Z_TOILET_N - Z_WING_S, 2.75),
      id: 'win_1f_toilet',
      label: 'Toilet Window',
      frosted: true,
      curtainSide: -1,
    });
    this.addRealisticSlidingWindow({
      axis: 'z',
      fixedCoord: X_WING_E,
      spanStart: 4.8,
      spanEnd: 5.65,
      wallStart: Z_TOILET_N,
      wallEnd: Z_BATH_N,
      floorY: Y_1F,
      ceilY: Y_CEIL_1F,
      sillY: Y_1F + 1.18,
      headY: Y_1F + 2.05,
      wallMat: sage(Z_BATH_N - Z_TOILET_N, 2.75),
      id: 'win_1f_bath',
      label: 'Bathroom Window',
      frosted: true,
      curtainSide: -1,
    });
    this.addRealisticSlidingWindow({
      axis: 'z',
      fixedCoord: X_WING_E,
      spanStart: 6.45,
      spanEnd: 7.2,
      wallStart: Z_BATH_N,
      wallEnd: Z_KITCHEN_S,
      floorY: Y_1F,
      ceilY: Y_CEIL_1F,
      sillY: Y_1F + 1.18,
      headY: Y_1F + 2.05,
      wallMat: mint(Z_KITCHEN_S - Z_BATH_N, 2.75),
      id: 'win_1f_wash',
      label: 'Washroom Window',
      frosted: true,
      curtainSide: -1,
    });

    // E. Back Dedicated Kitchen & Dining Exterior Walls (x: 1.8..8.0, z: 7.6..10.8)
    // Kitchen West wall overlooking backyard storage shed
    this.addRealisticSlidingWindow({
      axis: 'z',
      fixedCoord: X_KITCHEN_W,
      spanStart: 8.35,
      spanEnd: 9.65,
      wallStart: Z_KITCHEN_S,
      wallEnd: Z_KITCHEN_N,
      floorY: Y_1F,
      ceilY: Y_CEIL_1F,
      sillY: Y_1F + 0.95,
      headY: Y_1F + 2.1,
      wallMat: cream(kitD, 2.75),
      id: 'win_1f_kitchen_west',
      label: 'Kitchen Backyard Window',
      curtainColor: '#f0d8a8',
      curtainSide: 1,
    });
    // Kitchen North Back wall with wide sunlit window above sink
    this.addRealisticSlidingWindow({
      axis: 'x',
      fixedCoord: Z_KITCHEN_N,
      spanStart: 3.3,
      spanEnd: 5.3,
      wallStart: X_KITCHEN_W,
      wallEnd: X_KITCHEN_E,
      floorY: Y_1F,
      ceilY: Y_CEIL_1F,
      sillY: Y_1F + 1.12,
      headY: Y_1F + 2.12,
      wallMat: cream(kitW, 2.75),
      id: 'win_1f_kitchen_north',
      label: 'Kitchen Sink Window',
      curtainColor: '#f2e0b6',
      curtainSide: -1,
    });
    // Kitchen East Wall (x = 8.0) with Back Garden Exit Door at z = 8.0..9.05 (1.05 m clear!)
    this.addWallZ(X_KITCHEN_E, Z_KITCHEN_S, 8.0, Y_1F, Y_CEIL_1F, cream(0.4, 2.75), 0.16, true, false, 'Kitchen East Wall S');
    this.addWallZ(X_KITCHEN_E, 8.0, 9.05, Y_1F + 2.1, Y_CEIL_1F, cream(1.05, 0.65), 0.16, false, false, 'Kitchen Back Door Header');
    this.addWallZ(X_KITCHEN_E, 9.05, Z_KITCHEN_N, Y_1F, Y_CEIL_1F, cream(1.75, 2.75), 0.16, true, false, 'Kitchen East Wall N');
    this.createEditableGroup('rear_exit_door', 'Kitchen Back Garden Door', '1F', 'doors_windows', X_KITCHEN_E, Y_1F, 8.525, 0, true, (g) => {
      addBox(g, 0.12, 2.1, 1.05, doorDark, 0, 1.05, 0, false, true);
      addBox(g, 0.07, 2.02, 0.94, doorWood, 0.03, 1.02, 0);
      addBox(g, 0.04, 0.48, 0.42, this.clearGlassMat, 0.05, 1.48, 0);
      addBox(g, 0.08, 0.14, 0.04, this.tex.solid('#d4b158', 0.25, 0.8), -0.05, 0.98, 0.32);
    });
    this.customInteractables.push({
      id: 'nobita_back_exit_door',
      prompt: 'Exit to Back Garden',
      message: 'Stepping out into the back garden...',
      worldPos: new THREE.Vector3(7.6, Y_1F + 1.0, 8.525),
      radius: 2.0,
      action: 'exitHouse',
    });

    // === 1F INTERIOR PARTITIONS & ANIMATED DOORS (ALL DOORWAYS >= 1.10 m CLEAR!) ===
    // 1. Central Spine Partition (x = 4.90, z = 0.0..7.60)
    //    - Parlor <-> Hallway doorway at z = 2.30..3.40 (1.10 m clear!)
    //    - Solid wall z = 3.40..7.60 separating Tatami Living from Central Staircase!
    this.addWallZ(X_DIV, 0.0, 2.3, 0.0, Y_CEIL_1F, mint(2.3, 3.0), 0.14, true, false, 'Parlor-Genkan Wall');
    this.addWallZ(X_DIV, 2.3, 3.4, Y_1F + 2.1, Y_CEIL_1F, mint(1.1, 0.65), 0.14, false, false, 'Parlor Door Header');
    this.addWallZ(X_DIV, 3.4, Z_KITCHEN_S, Y_1F, Y_CEIL_1F, cream(Z_KITCHEN_S - 3.4, 2.75), 0.14, true, false, 'Living-Stair Partition Wall');
    this.addSwingDoor('door_seating_hall', 'Parlor Door', X_DIV, 2.33, Y_1F, 1.04, 2.05, 'z', -Math.PI * 0.54, doorWood);

    // 2. Parlor <-> Tatami Living Partition (z = 3.60, x = 0.0..4.90) with wide 1.35 m Sliding Fusuma (x = 3.30..4.65)
    this.addWallX(0.0, 3.3, Z_PARLOR, Y_1F, Y_CEIL_1F, cream(3.3, 2.75), 0.14, true, false, 'Parlor-Living Wall W');
    this.addWallX(3.3, 4.65, Z_PARLOR, Y_1F + 2.1, Y_CEIL_1F, cream(1.35, 0.65), 0.14, false);
    this.addWallX(4.65, X_DIV, Z_PARLOR, Y_1F, Y_CEIL_1F, cream(0.25, 2.75), 0.14, true, false, 'Parlor-Living Pillar');
    this.addSlidingFusuma('door_seating_living', 'Parlor-Living Fusuma', 'x', 3.975, Z_PARLOR, Y_1F, 1.32, 2.06, -1.18, 'fusumaNobita');

    // 3. Tatami Living & Central Hallway <-> Back Kitchen Partition (z = 7.60, x = 1.80..7.30)
    //    - Tatami Living <-> Kitchen wide sliding fusuma: x = 2.20..3.55 (1.35 m clear!)
    //    - Central Hallway <-> Kitchen open doorway:      x = 6.10..7.25 (1.15 m clear!)
    this.addWallX(X_KITCHEN_W, 2.2, Z_KITCHEN_S, Y_1F, Y_CEIL_1F, cream(0.4, 2.75), 0.14, true, false, 'Living-Kitchen Wall W');
    this.addWallX(2.2, 3.55, Z_KITCHEN_S, Y_1F + 2.1, Y_CEIL_1F, cream(1.35, 0.65), 0.14, false);
    this.addWallX(3.55, 6.1, Z_KITCHEN_S, Y_1F, Y_CEIL_1F, cream(2.55, 2.75), 0.14, true, false, 'Living-Kitchen Center Wall');
    this.addWallX(6.1, 7.25, Z_KITCHEN_S, Y_1F + 2.12, Y_CEIL_1F, cream(1.15, 0.63), 0.14, false);
    this.addSlidingFusuma('door_living_kitchen', 'Living-Kitchen Sliding Door', 'x', 2.875, Z_KITCHEN_S, Y_1F, 1.32, 2.06, 1.18, 'fusumaCreamYellow');

    // 4. Central Hallway <-> East Wet-Room Wing Partition (x = 7.30, z = 2.95..7.60)
    //    - Toilet doorway:   z = 3.12..4.22 (1.10 m clear!)
    //    - Bathroom solid:   z = 4.22..6.26 (entered canonically via Washroom!)
    //    - Washroom doorway: z = 6.26..7.36 (1.10 m clear!)
    this.addWallZ(X_HALL_E, Z_WING_S, 3.12, Y_1F, Y_CEIL_1F, cream(0.17, 2.75), 0.14, true);
    this.addWallZ(X_HALL_E, 3.12, 4.22, Y_1F + 2.08, Y_CEIL_1F, cream(1.1, 0.67), 0.14, false);
    this.addWallZ(X_HALL_E, 4.22, 6.26, Y_1F, Y_CEIL_1F, cream(2.04, 2.75), 0.14, true, false, 'Hallway-Bathroom Wall');
    this.addWallZ(X_HALL_E, 6.26, 7.36, Y_1F + 2.08, Y_CEIL_1F, cream(1.1, 0.67), 0.14, false);
    this.addWallZ(X_HALL_E, 7.36, Z_KITCHEN_S, Y_1F, Y_CEIL_1F, cream(0.24, 2.75), 0.14, true);

    // 5. East Wing Internal Wet-Room Dividers (Toilet/Bath at z = 4.35, Bath/Wash at z = 6.05)
    this.addWallX(X_HALL_E, X_WING_E, Z_TOILET_N, Y_1F, Y_CEIL_1F, cream(wingW, 2.75), 0.1, true, false, 'Toilet-Bathroom Divider');
    // Bathroom <-> Washroom partition with 1.10 m sliding door at x = 7.46..8.56!
    this.addWallX(X_HALL_E, 7.46, Z_BATH_N, Y_1F, Y_CEIL_1F, sage(0.16, 2.75), 0.1, true);
    this.addWallX(7.46, 8.56, Z_BATH_N, Y_1F + 2.08, Y_CEIL_1F, sage(1.1, 0.67), 0.1, false);
    this.addWallX(8.56, X_WING_E, Z_BATH_N, Y_1F, Y_CEIL_1F, sage(0.99, 2.75), 0.1, true, false, 'Bath-Wash Divider E');

    // Animated East Wet-Room Doors
    this.addSwingDoor('door_toilet', 'Toilet Door', X_HALL_E, 3.15, Y_1F, 1.04, 2.02, 'z', Math.PI * 0.54, this.tex.solid('#d7c29f', 0.65));
    this.addSlidingFusuma('door_wash', 'Washroom Sliding Door', 'z', X_HALL_E, 6.81, Y_1F, 1.08, 2.02, -0.96, 'fusumaCreamYellow');
    this.addSlidingFusuma('door_bath', 'Bathroom Sliding Door', 'x', 8.01, Z_BATH_N, Y_1F, 1.08, 2.02, 0.96, 'fusumaCreamYellow');

    // Traditional Japanese architectural timber posts (hashira), baseboards, nageshi transom rails & bathroom ceramic tile wainscot!
    const nageshiWood = this.tex.solid('#7c5534', 0.64);
    for (const [px, pz] of [
      [0.1, Z_PARLOR + 0.1],
      [0.1, Z_KITCHEN_S - 0.1],
      [X_DIV - 0.1, Z_PARLOR + 0.1],
      [X_DIV - 0.1, 5.55], // Iconic center living wall hashira pillar supporting the square wall clock!
      [X_DIV - 0.1, Z_KITCHEN_S - 0.1],
    ]) {
      addBox(this.root, 0.1, Y_CEIL_1F - Y_1F, 0.1, woodPost, px, (Y_1F + Y_CEIL_1F) * 0.5, pz);
    }
    // Exposed wooden nageshi top trim & baseboards along Tatami Living East wall (Reference Image 1!)
    addBox(this.root, 0.04, 0.09, 3.84, nageshiWood, X_DIV - 0.09, Y_1F + 2.24, 5.6);
    addBox(this.root, 0.04, 0.08, 3.84, nageshiWood, X_DIV - 0.09, Y_1F + 0.04, 5.6);
    addBox(this.root, 1.35, 0.09, 0.04, nageshiWood, 4.22, Y_1F + 2.24, Z_KITCHEN_S - 0.09);
    // Warm Doraemon sage-green plaster feature cladding on East Tatami Living wall (Reference Image 1!)
    addBox(this.root, 0.016, 2.68, 3.84, this.tex.getMaterial('plasterMamaSage', 3.84, 2.68), X_DIV - 0.08, Y_1F + 1.36, 5.6, false, true);

    // Vintage Showa Sky-Blue Ceramic Tile Wainscot (1.42 m tall) around East Wing Bathroom & Washroom!
    const bathWallTile = (w: number) => this.tex.getMaterial('bathTile', w, 1.42);
    const tileCap = this.tex.solid('#f4f7f8', 0.22);
    // Bathroom west wall (x=7.38), south divider (z=4.41), east wall below window (x=9.46)
    addBox(this.root, 0.02, 1.42, 1.56, bathWallTile(1.56), X_HALL_E + 0.08, Y_1F + 0.71, 5.2, false, true);
    addBox(this.root, 0.03, 0.035, 1.56, tileCap, X_HALL_E + 0.08, Y_1F + 1.43, 5.2);
    addBox(this.root, 2.08, 1.42, 0.02, bathWallTile(2.08), wingCX, Y_1F + 0.71, Z_TOILET_N + 0.06, false, true);
    addBox(this.root, 2.08, 0.035, 0.03, tileCap, wingCX, Y_1F + 1.43, Z_TOILET_N + 0.06);
    addBox(this.root, 0.02, 1.15, 1.56, this.tex.getMaterial('bathTile', 1.56, 1.15), X_WING_E - 0.09, Y_1F + 0.575, 5.2, false, true);
    addBox(this.root, 0.03, 0.035, 1.56, tileCap, X_WING_E - 0.09, Y_1F + 1.16, 5.2);
    // Washroom east wall ceramic backsplash
    addBox(this.root, 0.02, 1.15, 1.42, this.tex.getMaterial('bathTile', 1.42, 1.15), X_WING_E - 0.09, Y_1F + 0.575, 6.82, false, true);
    addBox(this.root, 0.03, 0.035, 1.42, tileCap, X_WING_E - 0.09, Y_1F + 1.16, 6.82);

    // === 1F CEILINGS (strictly at y = 3.00, 0.06m thick -> 2.97..3.03, WITH CENTRAL STAIRWELL CUTOUT!) ===
    const ceilWood = (w: number, d: number) => this.tex.getMaterial('ceilingWood', w, d);
    const ceilWhite = this.tex.solid('#f5f1e6', 0.9);
    // West block: Parlor + Tatami Living (x: 0..4.92, z: 0..7.60)
    addBox(this.ceil1Group, 4.92, 0.06, Z_KITCHEN_S, ceilWood(4.92, Z_KITCHEN_S), 2.46, Y_CEIL_1F, Z_KITCHEN_S * 0.5, false, false);
    // Front Genkan/Hall block BEFORE Central Stairwell (x: 4.92..7.30, z: 0..3.55)
    addBox(this.ceil1Group, 2.38, 0.06, 3.55, ceilWood(2.38, 3.55), 6.11, Y_CEIL_1F, 1.775, false, false);
    // East Hallway strip BESIDE Central Stairwell (x: 6.06..7.30, z: 3.55..7.60 — leaves x: 4.92..6.06, z: 3.55..7.45 OPEN!)
    addBox(this.ceil1Group, 1.24, 0.06, 4.05, ceilWood(1.24, 4.05), 6.68, Y_CEIL_1F, 5.575, false, false);
    // East Wet-Room Wing ceiling (x: 7.30..9.55, z: 2.95..7.60)
    addBox(this.ceil1Group, wingW, 0.06, Z_KITCHEN_S - Z_WING_S, ceilWhite, wingCX, Y_CEIL_1F, (Z_WING_S + Z_KITCHEN_S) * 0.5, false, false);
    // Back Kitchen & Dining ceiling (x: 1.80..8.00, z: 7.60..10.80)
    addBox(this.ceil1Group, kitW, 0.06, kitD, ceilWhite, (X_KITCHEN_W + X_KITCHEN_E) * 0.5, Y_CEIL_1F, (Z_KITCHEN_S + Z_KITCHEN_N) * 0.5, false, false);
  }

  private addSwingDoor(
    id: string,
    label: string,
    x: number,
    z: number,
    floorY: number,
    width: number,
    height: number,
    axis: 'x' | 'z',
    openAngle: number,
    mat: THREE.Material
  ): void {
    const floorTag: InteriorFloor = floorY >= 2.5 ? '2F' : '1F';
    let pivotRef!: THREE.Group;
    this.createEditableGroup(id, label, floorTag, 'doors_windows', x, floorY, z, 0, false, (grp) => {
      const pivot = new THREE.Group();
      grp.add(pivot);
      pivotRef = pivot;
      if (axis === 'z') {
        addBox(pivot, 0.05, height, width, mat, 0, height * 0.5, width * 0.5);
        addBox(pivot, 0.1, 0.05, 0.05, this.tex.solid('#d4b158', 0.3, 0.8), 0, 0.96, width - 0.12);
      } else {
        addBox(pivot, width, height, 0.05, mat, width * 0.5, height * 0.5, 0);
        addBox(pivot, 0.05, 0.05, 0.1, this.tex.solid('#d4b158', 0.3, 0.8), width - 0.12, 0.96, 0);
      }
    });

    const colIdx =
      axis === 'z'
        ? this.addCollider(x - 0.06, x + 0.06, floorY, floorY + height, z, z + width)
        : this.addCollider(x, x + width, floorY, floorY + height, z - 0.06, z + 0.06);

    const center =
      axis === 'z'
        ? new THREE.Vector3(x, floorY + 1.0, z + width * 0.5)
        : new THREE.Vector3(x + width * 0.5, floorY + 1.0, z);

    this.doors.push({
      id,
      label,
      kind: 'swing',
      object: pivotRef,
      closedValue: 0,
      openValue: openAngle,
      current: 0,
      target: 0,
      center,
      autoRadius: 1.9,
      colliderIdx: colIdx,
      parentItemId: id,
    });
  }

  private addSlidingFusuma(
    id: string,
    label: string,
    axis: 'x' | 'z',
    x: number,
    z: number,
    floorY: number,
    width: number,
    height: number,
    slideDist: number,
    texKey: 'fusumaNobita' | 'fusumaOrange' | 'fusumaCreamYellow'
  ): void {
    const mat = this.tex.getMaterial(texKey, width, height);
    const floorTag: InteriorFloor = floorY >= 2.5 ? '2F' : '1F';
    let panelRef!: THREE.Group;
    this.createEditableGroup(id, label, floorTag, 'doors_windows', x, floorY + height * 0.5, z, 0, false, (grp) => {
      const panel = new THREE.Group();
      grp.add(panel);
      panelRef = panel;
      if (axis === 'x') {
        addBox(panel, width, height, 0.045, mat, 0, 0, 0);
      } else {
        addBox(panel, 0.045, height, width, mat, 0, 0, 0);
      }
    });

    const colIdx =
      axis === 'x'
        ? this.addCollider(x - width * 0.5, x + width * 0.5, floorY, floorY + height, z - 0.06, z + 0.06)
        : this.addCollider(x - 0.06, x + 0.06, floorY, floorY + height, z - width * 0.5, z + width * 0.5);

    this.doors.push({
      id,
      label,
      kind: axis === 'x' ? 'slideX' : 'slideZ',
      object: panelRef,
      closedValue: 0,
      openValue: slideDist,
      current: 0,
      target: 0,
      center: new THREE.Vector3(x, floorY + 1.0, z),
      autoRadius: 2.0,
      colliderIdx: colIdx,
      parentItemId: id,
    });
  }

  private addCeilingLamp(
    x: number,
    ceilY: number,
    z: number,
    shadeColor: string,
    dayI: number,
    nightI: number,
    lampId?: string,
    lampName?: string
  ): void {
    const cordMat = this.tex.solid('#52463a', 0.7);
    const shadeMat = new THREE.MeshStandardMaterial({
      color: shadeColor,
      roughness: 0.52,
      emissive: new THREE.Color('#ffdf9c'),
      emissiveIntensity: 0.22,
    });
    const bulbMat = new THREE.MeshStandardMaterial({
      color: '#fff8e6',
      roughness: 0.25,
      emissive: new THREE.Color('#ffdf9a'),
      emissiveIntensity: 1.0,
    });
    this.lampGlowMats.push(bulbMat);

    const floorTag: InteriorFloor = ceilY > 4.0 ? '2F' : '1F';
    const floorY = floorTag === '2F' ? Y_2F : x >= X_DIV && x <= X_HALL_E && z <= Z_GENKAN ? Y_GENKAN : Y_1F;
    const id = lampId ?? `lamp_${floorTag.toLowerCase()}_${Math.round(x * 10)}_${Math.round(z * 10)}`;
    const name = lampName ?? `${floorTag} Ceiling Lamp`;

    this.createEditableGroup(id, name, floorTag, 'props', x, ceilY, z, 0, false, (grp) => {
      addCyl(grp, 0.012, 0.012, 0.34, cordMat, 0, -0.19, 0, 6);
      addCyl(grp, 0.16, 0.32, 0.16, shadeMat, 0, -0.38, 0, 14);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), bulbMat);
      bulb.position.set(0, -0.43, 0);
      grp.add(bulb);
    });

    // Soft radial floor light-pool decal (illuminates rooms beyond the real PointLight cap!)
    const poolMat = new THREE.MeshBasicMaterial({
      map: this.radialPoolTex,
      color: 0xffefc8,
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const poolMesh = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 4.4), poolMat);
    poolMesh.rotation.x = -Math.PI / 2;
    poolMesh.position.set(x, floorY + 0.016, z);
    this.root.add(poolMesh);

    this.roomLights.push({
      id,
      label: name,
      pos: new THREE.Vector3(x, ceilY - 0.65, z),
      color: 0xffe9c2,
      dayIntensity: dayI * 1.15,
      nightIntensity: nightI * 1.2,
      distance: 10.5,
      isOn: true,
      bulbMat,
      shadeMat,
      poolMat,
    });
  }

  private build1FFurniture(): void {
    const darkWood = this.tex.solid('#6d4630', 0.56);
    const warmWood = this.tex.solid('#b88958', 0.62);
    const lightPine = this.tex.solid('#dcb988', 0.65);
    const peachFabric = this.tex.solid('#e7a896', 0.85);
    const greenChair = this.tex.solid('#68ae64', 0.82);
    const ceramicWhite = this.tex.solid('#f4f4f0', 0.35);
    const chrome = this.tex.solid('#cfd6de', 0.2, 0.88);

    // --- 1. GENKAN ENTRY & CENTRAL HALLWAY (x 4.90..7.30, z 0.0..7.60) ---
    this.createEditableGroup('genkan_shoe_cabinet', 'Genkan Shoe Cabinet', '1F', 'furniture', 7.0, 0, 1.15, 0, true, (g) => {
      addBox(g, 0.38, 0.96, 1.12, this.tex.getMaterial('woodSideboard', 1.12, 0.96), 0, 0.48, 0);
      addBox(g, 0.42, 0.04, 1.16, darkWood, 0, 0.98, 0);
      addCyl(g, 0.07, 0.095, 0.22, this.tex.solid('#6fa0c4', 0.25), 0, 1.1, -0.1);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const fl = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 8), this.tex.solid(i % 2 === 0 ? '#f08ea8' : '#58a85e', 0.7));
        fl.position.set(Math.cos(a) * 0.06, 1.25 + (i % 2) * 0.03, -0.1 + Math.sin(a) * 0.06);
        g.add(fl);
      }
    });
    this.createEditableGroup('genkan_painting', 'Genkan Painting', '1F', 'props', 7.18, 1.72, 1.15, -Math.PI / 2, false, (g) => {
      buildSculptedWallClockAndArt(g, this.tex, 'painting');
    });
    this.createEditableGroup('genkan_umbrellas', 'Umbrella Stand', '1F', 'props', 6.95, 0, 0.34, 0, false, (g) => {
      addCyl(g, 0.13, 0.11, 0.52, this.tex.solid('#5d7ea6', 0.32), 0, 0.26, 0);
      addCyl(g, 0.015, 0.015, 0.72, this.tex.solid('#d95b5b', 0.5), -0.02, 0.52, -0.02, 6);
      addCyl(g, 0.015, 0.015, 0.72, this.tex.solid('#f0c84b', 0.5), 0.03, 0.54, 0.02, 6);
    });
    this.createEditableGroup('genkan_mat', 'Welcome Mat', '1F', 'props', 6.1, Y_1F, 2.38, 0, false, (g) => {
      addBox(g, 0.92, 0.022, 0.52, this.tex.solid('#84b4d8', 0.9), 0, 0.012, 0, false, true);
      addBox(g, 0.62, 0.026, 0.34, this.tex.solid('#c8dfef', 0.9), 0, 0.014, 0, false, true);
    });
    // Iconic Hallway Telephone Cabinet + Landline Phone + Hanging Green Calendar (tucked neatly on east wall!)
    this.createEditableGroup('hallway_phone_stand', 'Hallway Telephone Cabinet', '1F', 'furniture', 7.01, Y_1F, 2.62, 0, false, (g) => {
      buildSculptedHallwayPhoneStand(g, this.tex);
    });
    this.addCeilingLamp(6.1, Y_CEIL_1F, 1.0, '#f5ecd8', 1.1, 2.2, 'lamp_genkan', 'Genkan Ceiling Lamp');
    this.addCeilingLamp(6.65, Y_CEIL_1F, 4.9, '#f5ecd8', 1.1, 2.1, 'lamp_hall', '1F Central Hallway Lamp');

    // --- 2. FRONT-LEFT PARLOR / SEATING ROOM (x 0.0..4.90, z 0.0..3.60) ---
    this.createEditableGroup('seating_rug', 'Parlor Rug', '1F', 'props', 2.25, Y_1F, 1.6, 0, false, (g) => {
      addBox(g, 2.4, 0.014, 1.8, this.tex.getMaterial('rugPattern', 2.4, 1.8), 0, 0.008, 0, false, true);
    });
    this.createEditableGroup('seating_coffee_table', 'Parlor Coffee Table', '1F', 'furniture', 2.25, Y_1F, 1.6, 0, true, (g) => {
      addBox(g, 1.12, 0.06, 0.62, this.tex.getMaterial('woodSideboard', 1.12, 0.62), 0, 0.42, 0);
      for (const [lx, lz] of [[-0.46, -0.24], [0.46, -0.24], [-0.46, 0.24], [0.46, 0.24]]) {
        addCyl(g, 0.028, 0.02, 0.4, warmWood, lx, 0.2, lz, 10);
      }
    });
    this.createEditableGroup('seating_sofa', 'Parlor Plush Sofa', '1F', 'furniture', 2.25, Y_1F, 0.56, Math.PI, true, (g) => {
      buildSculptedParlorSofa(g, this.tex, 1.62);
    });
    this.createEditableGroup('seating_bookshelf', 'Parlor Bookshelf & Stereo', '1F', 'furniture', 0.3, Y_1F, 1.85, 0, true, (g) => {
      addBox(g, 0.4, 1.32, 1.75, darkWood, 0, 0.66, 0);
      const bookColors = ['#d65b4c', '#4c7fb8', '#5ba066', '#e3b548', '#9c66a6', '#e28452'];
      const parlorBooks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.18, 0.24, 0.055), new THREE.MeshStandardMaterial({ roughness: 0.75 }), 32);
      const dummy = new THREE.Object3D();
      const cTmp = new THREE.Color();
      for (let bi = 0; bi < 32; bi++) {
        const shelf = Math.floor(bi / 16);
        const col = bi % 16;
        dummy.position.set(0.07, 0.38 + shelf * 0.44, -0.74 + col * 0.098);
        dummy.scale.set(1, 0.85 + (bi % 3) * 0.1, 1);
        dummy.updateMatrix();
        parlorBooks.setMatrixAt(bi, dummy.matrix);
        cTmp.set(bookColors[bi % bookColors.length]);
        parlorBooks.setColorAt(bi, cTmp);
      }
      parlorBooks.computeBoundingSphere();
      g.add(parlorBooks);
      addBox(g, 0.3, 0.22, 0.48, this.tex.solid('#7c8b9c', 0.4, 0.5), 0.02, 1.43, -0.5);
      addBox(g, 0.22, 0.26, 0.22, this.tex.solid('#505963', 0.6), 0.02, 1.45, -0.02);
    });
    this.createEditableGroup('seating_sideboard', 'Parlor Sideboard & Lamp', '1F', 'furniture', 4.56, Y_1F, 1.0, 0, true, (g) => {
      addBox(g, 0.42, 0.86, 1.2, this.tex.getMaterial('woodSideboard', 1.2, 0.86), 0, 0.43, 0);
      addCyl(g, 0.14, 0.18, 0.22, this.tex.solid('#629d6d', 0.5), 0, 1.15, -0.28);
      addBox(g, 0.16, 0.22, 0.24, this.tex.solid('#6387b0', 0.4), 0, 0.97, 0.15);
    });
    this.createEditableGroup('seating_plant', 'Parlor Potted Plant', '1F', 'props', 0.52, Y_1F, 0.48, 0, false, (g) => {
      addCyl(g, 0.2, 0.15, 0.34, this.tex.solid('#ba6b47', 0.78), 0, 0.17, 0);
      const plantTop = new THREE.Mesh(new THREE.IcosahedronGeometry(0.36, 1), this.tex.solid('#4b9652', 0.82));
      plantTop.position.set(0, 0.64, 0);
      g.add(plantTop);
    });
    this.addCeilingLamp(2.45, Y_CEIL_1F, 1.8, '#f2e4c4', 1.3, 2.4, 'lamp_seating', 'Parlor Ceiling Lamp');

    // --- 3. MIDDLE-LEFT ICONIC DORAEMON TATAMI LIVING / DINING ROOM (x 0.0..4.90, z 3.60..7.60) ---
    //     Sideboard with frosted glass doors, tea caddy, vase & Part #3 drawer along East sage wall (x = 4.90),
    //     centered Square Wall Clock on timber hashira pillar, Watercolor Painting, Pocket Organizer,
    //     Slate-Blue TV Cabinet + TV in north-east corner, and Low Chabudai + 4 Zabuton cushions in center!
    this.createEditableGroup('living_sideboard', 'Iconic Tatami Living Sideboard', '1F', 'furniture', 4.52, Y_1F, 5.28, -Math.PI / 2, true, (g) => {
      buildSculptedIconicSideboard(g, this.tex, (dr) => {
        const { partGroup, glowMat } = this.createCollectiblePartMesh('#56f0d8', '#f5c758');
        partGroup.position.set(0, 0.14, -0.02);
        dr.add(partGroup);
        this.hidingDrawers.push({
          id: 'drawer_sideboard_part',
          label: 'Sideboard Drawer',
          partId: 'part_h1_sideboard',
          partLabel: NAMES.parts.sideboardPart,
          parentItemId: 'living_sideboard',
          drawerGroup: dr,
          axis: 'z',
          closedOffset: -0.04,
          openOffset: -0.44,
          current: 0,
          target: 0,
          partGroup,
          partGlowMat: glowMat,
          collected: false,
          worldCenter: new THREE.Vector3(4.22, Y_1F + 0.34, 5.64),
          partWorldPos: new THREE.Vector3(4.02, Y_1F + 0.44, 5.64),
        });
      });
    });
    this.createEditableGroup('living_tv_cabinet', 'Living Room TV & Slate Cabinet', '1F', 'furniture', 4.22, Y_1F, 7.18, 0, true, (g) => {
      buildSculptedTVAndCabinet(g, this.tex);
    });
    this.createEditableGroup('living_clock', 'Iconic Square Wall Clock', '1F', 'props', 4.78, Y_1F + 1.96, 5.55, -Math.PI / 2, false, (g) => {
      buildSculptedWallClockAndArt(g, this.tex, 'clock');
    });
    this.createEditableGroup('living_painting', 'Living Room Wildflower Painting', '1F', 'props', 4.78, Y_1F + 1.62, 6.45, -Math.PI / 2, false, (g) => {
      buildSculptedWallClockAndArt(g, this.tex, 'painting');
    });
    this.createEditableGroup('living_pocket_organizer', 'Wall Pocket Organizer', '1F', 'props', 4.78, Y_1F + 1.44, 4.32, -Math.PI / 2, false, (g) => {
      buildSculptedWallClockAndArt(g, this.tex, 'pocketOrganizer');
    });
    // Low Japanese Chabudai table & plump purple/blue Zabuton cushions (centerpiece of tatami room!)
    this.createEditableGroup('living_chabudai', 'Tatami Chabudai Table & Zabuton', '1F', 'furniture', 2.25, Y_1F, 5.55, 0, false, (g) => {
      buildSculptedChabudaiSet(g, this.tex);
    });
    this.addCeilingLamp(2.45, Y_CEIL_1F, 5.6, '#f2e8c8', 1.45, 2.55, 'lamp_living', 'Tatami Living Lamp');

    // --- 4. BACK DEDICATED KITCHEN & DINING ROOM (x 1.80..8.00, z 7.60..10.80) ---
    this.createEditableGroup('kitchen_counter_left', 'Kitchen Gas Stove & Range Hood', '1F', 'furniture', 2.22, Y_1F, 9.78, 0, true, (g) => {
      buildSculptedGasStoveCounter(g, this.tex);
    });
    this.createEditableGroup('kitchen_counter', 'Kitchen Back Counter & Sink', '1F', 'furniture', 4.25, Y_1F, 10.36, 0, true, (g) => {
      buildSculptedKitchenSinkCounter(g, this.tex);
    });
    this.createEditableGroup('kitchen_cupboards', 'Kitchen Upper Cupboards', '1F', 'furniture', 6.1, Y_1F + 1.82, 10.46, 0, false, (g) => {
      addBox(g, 2.1, 0.62, 0.36, lightPine, 0, 0.31, 0);
      for (let i = 0; i < 3; i++) {
        addBox(g, 0.62, 0.52, 0.03, this.tex.solid('#f3e7ce', 0.6), -0.66 + i * 0.66, 0.31, -0.185);
      }
    });
    this.createEditableGroup('kitchen_fridge', 'Kitchen Refrigerator', '1F', 'furniture', 7.52, Y_1F, 10.22, -Math.PI / 2, true, (g) => {
      buildSculptedRetroFridge(g, this.tex);
    });
    // Center Kitchen Dining Table (1.38 x 0.80 m) + 4 iconic green chairs (clear >= 1.15m circulation on all sides!)
    this.createEditableGroup('kitchen_dining_table', 'Kitchen Dining Table', '1F', 'furniture', 4.95, Y_1F, 8.95, 0, true, (g) => {
      addBox(g, 1.38, 0.06, 0.8, this.tex.getMaterial('woodSideboard', 1.38, 0.8), 0, 0.74, 0);
      for (const [lx, lz] of [[-0.58, -0.32], [0.58, -0.32], [-0.58, 0.32], [0.58, 0.32]]) {
        addCyl(g, 0.028, 0.022, 0.72, warmWood, lx, 0.36, lz, 10);
      }
      addCyl(g, 0.07, 0.09, 0.11, this.tex.solid('#c87654', 0.32), -0.18, 0.82, 0);
      addCyl(g, 0.038, 0.032, 0.065, ceramicWhite, 0.12, 0.8, -0.12);
      addCyl(g, 0.038, 0.032, 0.065, ceramicWhite, 0.18, 0.8, 0.12);
    });
    (
      [
        [4.6, 8.62, 0],
        [5.3, 8.62, 0],
        [4.6, 9.28, Math.PI],
        [5.3, 9.28, Math.PI],
      ] as Array<[number, number, number]>
    ).forEach(([cx, cz, ry], idx) => {
      this.createEditableGroup(`kitchen_chair_${idx + 1}`, `Dining Chair ${idx + 1}`, '1F', 'furniture', cx, Y_1F, cz, ry, false, (ch) => {
        addBox(ch, 0.42, 0.05, 0.42, greenChair, 0, 0.44, 0);
        addBox(ch, 0.42, 0.42, 0.055, greenChair, 0, 0.67, -0.18);
        for (const [lx, lz] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) {
          addCyl(ch, 0.02, 0.016, 0.43, warmWood, lx, 0.215, lz, 8);
        }
      });
    });
    this.addCeilingLamp(4.9, Y_CEIL_1F, 9.2, '#ffffff', 1.4, 2.45, 'lamp_kitchen', 'Kitchen-Dining Lamp');

    // --- 5. EAST WET-ROOM WING: TOILET + BATHROOM + WASHROOM (x 7.30..9.55, z 2.95..7.60) ---
    // 5A. TOILET (z 2.95..4.35) — Sculpted Lathe porcelain commode facing West (-X) with cistern flush to East wall
    this.createEditableGroup('wing_toilet', 'Sculpted Japanese Toilet', '1F', 'furniture', 9.12, Y_1F, 3.65, Math.PI / 2, true, (g) => {
      buildSculptedToilet(g, this.tex);
    });
    this.createEditableGroup('wing_toilet_accessories', 'Toilet Mat & TP Holder', '1F', 'props', 9.12, Y_1F, 3.65, Math.PI / 2, false, (g) => {
      buildSculptedToiletAccessories(g, this.tex);
    });
    this.addCeilingLamp(8.42, Y_CEIL_1F, 3.65, '#f3f1e8', 0.95, 1.8, 'lamp_toilet', 'Toilet Ceiling Lamp');

    // 5B. BATHROOM (z 4.35..6.05) — Hollow Sculpted Ofuro Tub along East wall + Walkable Duckboard + Shower Wall!
    this.createEditableGroup('wing_ofuro_tub', 'Sculpted Hollow Ofuro Bathtub', '1F', 'furniture', 9.06, Y_1F, 5.2, Math.PI / 2, true, (g) => {
      buildSculptedOfuroBathtub(g, this.tex);
      g.scale.set(0.95, 1, 0.78);
    });
    this.createEditableGroup('wing_bath_duckboard', 'Hinoki Wood Bath Duckboard', '1F', 'props', 7.98, Y_1F, 5.2, Math.PI / 2, false, (g) => {
      buildSculptedBathDuckboard(g, this.tex);
    });
    this.createEditableGroup('wing_bath_wash_area', 'Bathroom Shower, Mixer, Stool & Bucket', '1F', 'props', 7.94, Y_1F, 4.72, Math.PI, false, (g) => {
      buildSculptedBathWashArea(g, this.tex);
    });
    this.addCeilingLamp(8.42, Y_CEIL_1F, 5.2, '#eef4f7', 1.15, 2.2, 'lamp_wing', 'Bathroom Ceiling Lamp');

    // 5C. WASHROOM / LAUNDRY (z 6.05..7.60) — Porcelain Vanity, Mirror Cabinet & Washing Machine facing West (-X)
    this.createEditableGroup('wing_vanity', 'Washroom Porcelain Vanity & Mirror', '1F', 'furniture', 9.12, Y_1F, 6.48, Math.PI / 2, true, (g) => {
      buildSculptedWashroomVanity(g, this.tex);
    });
    this.createEditableGroup('wing_washing_machine', 'Japanese Washing Machine', '1F', 'furniture', 9.12, Y_1F, 7.18, Math.PI / 2, true, (g) => {
      buildSculptedWashingMachine(g, this.tex);
    });
    this.createEditableGroup('wing_laundry_basket', 'Woven Rattan Laundry Basket', '1F', 'furniture', 8.46, Y_1F, 7.22, 0, false, (g) => {
      buildSculptedLaundryBasket(g, this.tex);
    });
    this.addCeilingLamp(8.42, Y_CEIL_1F, 6.82, '#eef6f4', 1.05, 1.95, 'lamp_wash', 'Washroom Ceiling Lamp');
  }

  private createCollectiblePartMesh(
    coreHex: string,
    ringHex: string
  ): { partGroup: THREE.Group; glowMat: THREE.MeshStandardMaterial } {
    const partGroup = new THREE.Group();
    const glowMat = new THREE.MeshStandardMaterial({
      color: coreHex,
      roughness: 0.2,
      metalness: 0.25,
      emissive: new THREE.Color(coreHex),
      emissiveIntensity: 1.15,
    });
    const ringMat = new THREE.MeshStandardMaterial({
      color: ringHex,
      roughness: 0.28,
      metalness: 0.7,
      emissive: new THREE.Color(ringHex),
      emissiveIntensity: 0.28,
    });
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.068, 0), glowMat);
    partGroup.add(core);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.014, 8, 16), ringMat);
    ring.rotation.x = Math.PI * 0.35;
    partGroup.add(ring);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.032, 0.09, 8), ringMat);
    cap.position.y = -0.04;
    partGroup.add(cap);
    return { partGroup, glowMat };
  }

  private getStairDirAngle(dir: StairParams['direction']): number {
    switch (dir) {
      case '+z':
        return 0;
      case '-z':
        return Math.PI;
      case '+x':
        return Math.PI / 2;
      case '-x':
        return -Math.PI / 2;
    }
  }

  private buildStaircase(): void {
    this.stairsColliderIdx = this.addCollider(0, 0, 0, 0, 0, 0);
    this.stairsGroup.name = 'stairs_main';
    const baseT: InteriorTransform = {
      x: this.stairParams.x,
      y: this.stairParams.bottomY,
      z: this.stairParams.z,
      rotY: this.getStairDirAngle(this.stairParams.direction),
      scaleX: 1,
      scaleY: 1,
      scaleZ: 1,
      visible: true,
    };
    const rec: EditableInteriorRecord = {
      id: 'stairs_main',
      name: 'Main Staircase (1F → 2F)',
      floor: 'All',
      category: 'stairs',
      isCustom: false,
      isStairs: true,
      group: this.stairsGroup,
      baseTransform: cloneTransform(baseT),
      transform: cloneTransform(baseT),
      localBox: new THREE.Box3(),
      baseSize: { w: this.stairParams.width, h: this.stairParams.topY - this.stairParams.bottomY, d: this.stairParams.length },
      hasCollider: false,
      colliderIdx: this.stairsColliderIdx,
    };
    this.editableItems.set('stairs_main', rec);
    if (!this.editableOrder.includes('stairs_main')) {
      this.editableOrder.push('stairs_main');
    }
    this.rebuildStaircase();
  }

  private rebuildStaircase(): void {
    // Dispose old stair geometries cleanly
    while (this.stairsGroup.children.length > 0) {
      const child = this.stairsGroup.children[0];
      this.stairsGroup.remove(child);
      child.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose();
      });
    }

    const sp = this.stairParams;
    const stepMat = this.tex.solid('#a67549', 0.62);
    const riserMat = this.tex.solid('#7d5332', 0.72);
    const railMat = this.tex.solid('#634128', 0.58);

    const steps = Math.max(6, Math.min(26, Math.round(sp.steps)));
    const totalRise = Math.max(0.4, sp.topY - sp.bottomY);
    const totalRun = Math.max(1.6, sp.length);
    const stairW = Math.max(0.6, sp.width);
    const stepRise = totalRise / steps;
    const stepRun = totalRun / steps;

    // Build in local space centered at (0, 0, 0) where -totalRun/2 is bottom and +totalRun/2 is top
    for (let i = 0; i < steps; i++) {
      const topY = (i + 1) * stepRise;
      const cz = -totalRun * 0.5 + (i + 0.5) * stepRun;
      addBox(this.stairsGroup, stairW, 0.055, stepRun + 0.03, stepMat, 0, topY - 0.028, cz, false, true);
      addBox(this.stairsGroup, stairW, stepRise, 0.035, riserMat, 0, topY - stepRise * 0.5, cz - stepRun * 0.5, false, true);
    }

    const stairLen = Math.hypot(totalRun, totalRise);
    const stairAng = Math.atan2(totalRise, totalRun);
    const midY = totalRise * 0.5;
    const railX = stairW * 0.5 + 0.02;

    const stringer = addBox(this.stairsGroup, 0.09, 0.34, stairLen + 0.15, riserMat, railX, midY - 0.16, 0);
    stringer.rotation.x = -stairAng;
    const rail = addBox(this.stairsGroup, 0.07, 0.07, stairLen + 0.15, railMat, railX, midY + 0.88, 0);
    rail.rotation.x = -stairAng;
    for (let p = 0; p <= 5; p++) {
      const t = p / 5;
      const py = t * totalRise;
      const pz = -totalRun * 0.5 + t * totalRun;
      addBox(this.stairsGroup, 0.05, 0.96, 0.05, railMat, railX, py + 0.44, pz);
    }

    this.stairsGroup.position.set(sp.x, sp.bottomY, sp.z);
    this.stairsGroup.rotation.set(0, this.getStairDirAngle(sp.direction), 0);
    this.stairsGroup.scale.set(1, 1, 1);
    this.stairsGroup.visible = sp.visible;
    this.tagGroupRecursive(this.stairsGroup, 'stairs_main');

    // Sync EditableInteriorRecord metadata so UI reflects real stair dimensions
    const rec = this.editableItems.get('stairs_main');
    if (rec) {
      rec.transform = {
        x: sp.x,
        y: sp.bottomY,
        z: sp.z,
        rotY: this.getStairDirAngle(sp.direction),
        scaleX: +(sp.width / DEFAULT_STAIR_PARAMS.width).toFixed(3),
        scaleY: +((sp.topY - sp.bottomY) / (DEFAULT_STAIR_PARAMS.topY - DEFAULT_STAIR_PARAMS.bottomY)).toFixed(3),
        scaleZ: +(sp.length / DEFAULT_STAIR_PARAMS.length).toFixed(3),
        visible: sp.visible,
      };
      rec.baseSize = {
        w: DEFAULT_STAIR_PARAMS.width,
        h: DEFAULT_STAIR_PARAMS.topY - DEFAULT_STAIR_PARAMS.bottomY,
        d: DEFAULT_STAIR_PARAMS.length,
      };
      rec.localBox.set(
        new THREE.Vector3(-stairW * 0.5 - 0.08, 0, -totalRun * 0.5),
        new THREE.Vector3(stairW * 0.5 + 0.1, totalRise + 0.96, totalRun * 0.5)
      );
    }

    // Update live side handrail collider in world space
    if (this.stairsColliderIdx >= 0 && this.colliders[this.stairsColliderIdx]) {
      const entry = this.colliders[this.stairsColliderIdx];
      if (!sp.visible) {
        entry.enabled = false;
      } else {
        this.stairsGroup.updateMatrixWorld(true);
        const railLocalBox = new THREE.Box3(
          new THREE.Vector3(stairW * 0.5 - 0.02, 0, -totalRun * 0.5 + 0.15),
          new THREE.Vector3(stairW * 0.5 + 0.12, totalRise + 1.1, totalRun * 0.5 - 0.15)
        );
        const railWorld = railLocalBox.applyMatrix4(this.stairsGroup.matrixWorld);
        entry.box = {
          minX: railWorld.min.x,
          maxX: railWorld.max.x,
          minY: railWorld.min.y,
          maxY: railWorld.max.y,
          minZ: railWorld.min.z,
          maxZ: railWorld.max.z,
        };
        entry.enabled = true;
      }
      this.collidersDirty = true;
    }
  }

  private build2FStructureAndWindows(): void {
    const cream = (w: number, h: number) => this.tex.getMaterial('plasterCream', w, h);
    const woodPost = this.tex.solid('#755033', 0.7);
    const nageshiMat = this.tex.solid('#855c3c', 0.68);
    const doorPinkOrange = this.tex.solid('#e08a66', 0.6);

    // === 2F FLOORS (TOP AT Y_2F = 3.350, THICKNESS 0.20m -> 3.15..3.35, 12cm ABOVE 1F CEILING -> ZERO Z-FIGHTING!) ===
    // 2F Nobita's Room (x: 0.0..4.90, z: 2.20..8.80)
    this.createEditableGroup('floor_2f_nobita', "2F Nobita's Tatami Floor", '2F', 'floors', X_DIV * 0.5, Y_2F - 0.2, 5.5, 0, false, (g) => {
      addBox(g, X_DIV, 0.2, 6.6, this.tex.getMaterial('tatami', X_DIV, 6.6), 0, 0.1, 0, false, true);
    });
    // 2F Landing (x: 4.90..7.30, z: 2.20..8.80) wrapping cleanly around Central Stairwell cutout (x: 4.92..6.06, z: 3.55..7.45):
    // North landing (x 4.90..7.30, z 7.45..8.80) + East corridor (x 6.06..7.30, z 2.20..7.45) + South cap (x 4.90..6.06, z 2.20..3.55)
    this.createEditableGroup('floor_2f_landing_s', '2F Landing Floor (North)', '2F', 'floors', 6.1, Y_2F - 0.2, 8.125, 0, false, (g) => {
      addBox(g, 2.4, 0.2, 1.35, this.tex.getMaterial('woodFloor', 2.4, 1.35), 0, 0.1, 0, false, true);
    });
    this.createEditableGroup('floor_2f_landing_w', '2F Landing Floor (East Corridor)', '2F', 'floors', 6.68, Y_2F - 0.2, 4.825, 0, false, (g) => {
      addBox(g, 1.24, 0.2, 5.25, this.tex.getMaterial('woodFloor', 1.24, 5.25), 0, 0.1, 0, false, true);
    });
    this.createEditableGroup('floor_2f_landing_n', '2F Landing Floor (South Cap)', '2F', 'floors', 5.48, Y_2F - 0.2, 2.875, 0, false, (g) => {
      addBox(g, 1.16, 0.2, 1.35, this.tex.getMaterial('woodFloor', 1.16, 1.35), 0, 0.1, 0, false, true);
    });

    // Safety wooden balustrades around open Central 2F stairwell — individually editable!
    const railMat = this.tex.solid('#6d492d', 0.62);
    this.createEditableGroup('stair_rail_north', '2F Stair Guardrail (South)', '2F', 'stairs', 5.48, Y_2F, 3.55, 0, true, (g) => {
      addBox(g, 1.12, 0.06, 0.07, railMat, 0, 0.92, 0);
      for (let rx = -0.48; rx <= 0.5; rx += 0.24) {
        addBox(g, 0.04, 0.92, 0.04, railMat, rx, 0.46, 0);
      }
    });
    this.createEditableGroup('stair_rail_west', '2F Stair Guardrail (East)', '2F', 'stairs', 6.06, Y_2F, 5.5, 0, true, (g) => {
      addBox(g, 0.07, 0.06, 3.9, railMat, 0, 0.92, 0);
      for (let rz = -1.85; rz <= 1.88; rz += 0.34) {
        addBox(g, 0.04, 0.92, 0.04, railMat, 0, 0.46, rz);
      }
    });

    // === 2F EXTERIOR WALLS + REALISTIC INTERACTIVE SLIDING WINDOWS ===
    this.addRealisticSlidingWindow({
      axis: 'x',
      fixedCoord: 2.2,
      spanStart: 1.35,
      spanEnd: 3.55,
      wallStart: 0.0,
      wallEnd: X_HALL_E,
      floorY: Y_2F,
      ceilY: Y_CEIL_2F,
      sillY: Y_2F + 0.84,
      headY: Y_2F + 2.18,
      wallMat: cream(X_HALL_E, 2.8),
      id: 'win_2f_nobita_front',
      label: "Nobita's Desk Window",
      curtainColor: '#5fa05e',
      curtainSide: 1,
      isCutaway: true,
    });

    this.addRealisticSlidingWindow({
      axis: 'z',
      fixedCoord: 0.0,
      spanStart: 3.1,
      spanEnd: 4.8,
      wallStart: 2.2,
      wallEnd: 8.8,
      floorY: Y_2F,
      ceilY: Y_CEIL_2F,
      sillY: Y_2F + 0.86,
      headY: Y_2F + 2.16,
      wallMat: cream(6.6, 2.8),
      id: 'win_2f_nobita_side',
      label: "Nobita's Side Window",
      curtainColor: '#5fa05e',
      curtainSide: 1,
      isCutaway: true,
    });

    this.addWallX(0.0, X_HALL_E, 8.8, Y_2F, Y_CEIL_2F, cream(X_HALL_E, 2.8), 0.16, true, false, '2F Back Exterior Wall');

    this.addRealisticSlidingWindow({
      axis: 'z',
      fixedCoord: X_HALL_E,
      spanStart: 4.4,
      spanEnd: 6.1,
      wallStart: 2.2,
      wallEnd: 8.8,
      floorY: Y_2F,
      ceilY: Y_CEIL_2F,
      sillY: Y_2F + 0.92,
      headY: Y_2F + 2.1,
      wallMat: cream(6.6, 2.8),
      id: 'win_2f_landing',
      label: '2F Stairwell Window',
      curtainSide: -1,
    });

    // Partition between Nobita's Room and 2F Landing (x = 4.90, 1.10 m clear doorway at z 7.55..8.65!)
    this.addWallZ(X_DIV, 2.2, 7.55, Y_2F, Y_CEIL_2F, cream(5.35, 2.8), 0.14, true, false, '2F Nobita-Landing Wall');
    this.addWallZ(X_DIV, 7.55, 8.65, Y_2F + 2.1, Y_CEIL_2F, cream(1.1, 0.7), 0.14, false, false, '2F Nobita Door Header');
    this.addWallZ(X_DIV, 8.65, 8.8, Y_2F, Y_CEIL_2F, cream(0.15, 2.8), 0.14, true, false, '2F Nobita Back Pillar');
    this.addSwingDoor('door_nobita_room', "Nobita's Room Door", X_DIV, 7.58, Y_2F, 1.04, 2.06, 'z', -Math.PI * 0.56, doorPinkOrange);

    // Traditional wooden trim posts & nageshi beams inside Nobita's Room (grouped cleanly so editable/hideable!)
    this.createEditableGroup('nobita_room_trim', "2F Nobita's Room Timber Trim", '2F', 'walls', X_DIV * 0.5, Y_2F, 5.5, 0, false, (g) => {
      for (const [px, pz] of [
        [0.12, 2.3],
        [0.12, 5.2],
        [0.12, 8.7],
        [X_DIV - 0.12, 2.3],
        [X_DIV - 0.12, 5.4],
        [X_DIV - 0.12, 8.7],
      ]) {
        addBox(g, 0.11, Y_CEIL_2F - Y_2F, 0.11, woodPost, px - X_DIV * 0.5, (Y_CEIL_2F - Y_2F) * 0.5, pz - 5.5);
      }
      addBox(g, 4.7, 0.09, 0.06, nageshiMat, 0, 2.22, -3.2);
      addBox(g, 4.7, 0.09, 0.06, nageshiMat, 0, 2.22, 3.2);
      addBox(g, 0.06, 0.09, 6.45, nageshiMat, -(X_DIV * 0.5 - 0.12), 2.22, 0);
      addBox(g, 0.06, 0.09, 6.45, nageshiMat, X_DIV * 0.5 - 0.12, 2.22, 0);
    });

    // === 2F CEILING (strictly at y = Y_CEIL_2F = 6.15) ===
    addBox(this.ceil2Group, X_HALL_E, 0.08, 6.6, this.tex.getMaterial('ceilingWood', X_HALL_E, 6.6), X_HALL_E * 0.5, Y_CEIL_2F, 5.5, false, false);
    for (let bx = 0.8; bx <= 4.2; bx += 1.1) {
      addBox(this.ceil2Group, 0.08, 0.08, 6.4, woodPost, bx, Y_CEIL_2F - 0.05, 5.5, false, false);
    }
  }

  private build2FNobitaRoomAndLanding(): void {
    const oak = this.tex.solid('#cca472', 0.62);
    const deskWood = this.tex.solid('#dbb684', 0.6);
    const darkWood = this.tex.solid('#6e4a2f', 0.62);
    const pinkCab = this.tex.solid('#dc8484', 0.65);
    const greenSeat = this.tex.solid('#4b8c52', 0.78);
    const chrome = this.tex.solid('#cfd6de', 0.22, 0.85);
    const bluePlastic = this.tex.solid('#5695c4', 0.48);

    // --- 1. NOBITA'S ICONIC STUDY DESK + INTERACTIVE TIME MACHINE DRAWER ---
    const deskX = 2.4;
    const deskZ = 2.7;
    this.createEditableGroup('nobita_desk', "Nobita's Study Desk (Time Machine)", '2F', 'furniture', deskX, Y_2F, deskZ, 0, true, (deskG) => {
      addBox(deskG, 1.56, 0.06, 0.78, deskWood, 0, 0.75, 0);
      addBox(deskG, 0.06, 0.74, 0.72, oak, -0.73, 0.37, 0);
      addBox(deskG, 0.44, 0.74, 0.72, oak, 0.54, 0.37, 0);
      for (let di = 0; di < 2; di++) {
        addBox(deskG, 0.38, 0.19, 0.04, deskWood, 0.54, 0.16 + di * 0.23, 0.36);
        addBox(deskG, 0.12, 0.03, 0.04, darkWood, 0.54, 0.16 + di * 0.23, 0.39);
      }
      // Animated top right desk drawer hiding Part #1 (Time-Coil Capacitor)
      const deskPartDrawer = new THREE.Group();
      deskPartDrawer.position.set(0.54, 0.62, 0.02);
      addBox(deskPartDrawer, 0.36, 0.16, 0.62, deskWood, 0, 0, 0);
      addBox(deskPartDrawer, 0.38, 0.19, 0.04, deskWood, 0, 0, 0.34);
      addBox(deskPartDrawer, 0.12, 0.03, 0.04, darkWood, 0, 0, 0.37);
      const deskPart = this.createCollectiblePartMesh('#59dcff', '#e8b94f');
      deskPart.partGroup.position.set(0, 0.12, 0.08);
      deskPartDrawer.add(deskPart.partGroup);
      deskG.add(deskPartDrawer);
      this.hidingDrawers.push({
        id: 'drawer_desk_part',
        label: '2F Desk Drawer',
        partId: 'part_h1_desk',
        partLabel: NAMES.parts.deskPart,
        parentItemId: 'nobita_desk',
        drawerGroup: deskPartDrawer,
        axis: 'z',
        closedOffset: 0.02,
        openOffset: 0.38,
        current: 0,
        target: 0,
        partGroup: deskPart.partGroup,
        partGlowMat: deskPart.glowMat,
        collected: false,
        worldCenter: new THREE.Vector3(deskX + 0.54, Y_2F + 0.65, deskZ + 0.42),
        partWorldPos: new THREE.Vector3(deskX + 0.54, Y_2F + 0.74, deskZ + 0.52),
      });
      const tmDrawer = new THREE.Group();
      tmDrawer.position.set(-0.2, 0.64, 0.04);
      addBox(tmDrawer, 0.82, 0.13, 0.64, deskWood, 0, 0, 0);
      addBox(tmDrawer, 0.14, 0.03, 0.04, darkWood, 0, 0, 0.34);
      const portalMesh = new THREE.Mesh(
        new THREE.CircleGeometry(0.28, 24),
        new THREE.MeshBasicMaterial({ color: '#9c74ff', side: THREE.DoubleSide })
      );
      portalMesh.rotation.x = -Math.PI / 2;
      portalMesh.position.set(0, 0.072, 0.04);
      portalMesh.visible = false;
      tmDrawer.add(portalMesh);
      deskG.add(tmDrawer);
      this.timeMachineDrawer = tmDrawer;
      this.timeMachinePortal = portalMesh;

      buildSculptedNobitaLampAndAccessories(deskG, this.tex);
      const deskBooks = ['#d95848', '#4d82ba', '#61a86b', '#e6bd4e', '#9c68a6', '#e08452'];
      for (let bi = 0; bi < 6; bi++) {
        addBox(deskG, 0.045, 0.22 + (bi % 2) * 0.03, 0.16, this.tex.solid(deskBooks[bi], 0.72), 0.18 + bi * 0.052, 0.89, -0.22);
      }
    });

    this.customInteractables.push({
      id: 'nobita_time_machine',
      prompt: 'Open Time Machine Drawer',
      message: 'WHOA! The Time Machine vortex is spinning inside Nobita’s desk drawer!',
      worldPos: new THREE.Vector3(deskX, Y_2F + 0.8, deskZ + 0.65),
      radius: 2.2,
      action: 'custom',
      onTrigger: () => {
        this.timeMachineOpen = !this.timeMachineOpen;
        return this.timeMachineOpen
          ? 'Time Machine Drawer opened — ready to jump to the 22nd century!'
          : 'Closed the Time Machine Drawer.';
      },
    });

    this.createEditableGroup('nobita_trash_bin', "Nobita's Trash Bin", '2F', 'props', deskX + 0.96, Y_2F, deskZ + 0.24, 0, false, (g) => {
      buildSculptedTrashBin(g, this.tex);
    });

    this.createEditableGroup('nobita_chair', "Nobita's Green Swivel Chair", '2F', 'furniture', deskX - 0.1, Y_2F, deskZ + 0.76, 0.22, false, (chG) => {
      buildSculptedSwivelChair(chG, this.tex);
    });

    this.createEditableGroup('nobita_calendar', 'Wall Calendar', '2F', 'props', 3.74, Y_2F + 1.56, 2.3, 0, false, (g) => {
      addBox(g, 0.46, 0.62, 0.02, this.tex.getMaterial('calendar', 0.46, 0.62), 0, 0, 0);
    });

    // --- 2. DORAEMON'S ICONIC OSHIIRE SLIDING CLOSET ---
    const oshX = 4.38;
    const oshZ0 = 2.45;
    const oshZ1 = 5.15;
    const oshMidZ = (oshZ0 + oshZ1) * 0.5;
    const oshW = oshZ1 - oshZ0;
    const oshDoorW = (oshW - 0.1) * 0.51;
    const oshDoorH = 2.16;
    const fusumaMat = this.tex.getMaterial('fusumaNobita', oshDoorW, oshDoorH);
    const oshClosedLocalZ = -oshW * 0.5 + oshDoorW * 0.5 + 0.04;
    const oshOpenLocalZ = oshW * 0.5 - oshDoorW * 0.5 - 0.08;
    let oshSlideDoorRef!: THREE.Group;

    this.createEditableGroup('nobita_oshiire', "Doraemon's Oshiire Closet", '2F', 'furniture', oshX, Y_2F, oshMidZ, 0, true, (g) => {
      addBox(g, 0.86, 2.28, 0.08, oak, 0, 1.14, -oshW * 0.5);
      addBox(g, 0.86, 2.28, 0.08, oak, 0, 1.14, oshW * 0.5);
      addBox(g, 0.86, 0.08, oshW, oak, 0, 2.24, 0);
      addBox(g, 0.82, 0.06, oshW - 0.1, oak, 0, 0.96, 0);
      addBox(g, 0.64, 0.82, 0.72, this.tex.solid('#7cb4df', 0.5), 0.04, 0.41, -oshW * 0.5 + 0.55);
      // Animated lower storage drawer inside Oshiire closet hiding Part #2 (Blue Pocket Relay)
      const oshDrawer = new THREE.Group();
      oshDrawer.position.set(-0.04, 0.24, -oshW * 0.5 + 0.55);
      addBox(oshDrawer, 0.56, 0.26, 0.62, this.tex.solid('#62a0d4', 0.55), 0, 0, 0);
      addBox(oshDrawer, 0.04, 0.28, 0.64, this.tex.solid('#8ec4ec', 0.5), -0.3, 0, 0);
      addBox(oshDrawer, 0.04, 0.04, 0.16, darkWood, -0.33, 0, 0);
      const oshPart = this.createCollectiblePartMesh('#64e8ff', '#ff9268');
      oshPart.partGroup.position.set(-0.06, 0.16, 0);
      oshDrawer.add(oshPart.partGroup);
      g.add(oshDrawer);
      this.hidingDrawers.push({
        id: 'drawer_oshiire_part',
        label: 'Closet Lower Drawer',
        partId: 'part_h1_oshiire',
        partLabel: NAMES.parts.oshiirePart,
        parentItemId: 'nobita_oshiire',
        drawerGroup: oshDrawer,
        axis: 'x',
        closedOffset: -0.04,
        openOffset: -0.52,
        current: 0,
        target: 0,
        partGroup: oshPart.partGroup,
        partGlowMat: oshPart.glowMat,
        collected: false,
        worldCenter: new THREE.Vector3(oshX - 0.42, Y_2F + 0.35, oshMidZ - oshW * 0.5 + 0.55),
        partWorldPos: new THREE.Vector3(oshX - 0.62, Y_2F + 0.44, oshMidZ - oshW * 0.5 + 0.55),
      });
      addBox(g, 0.56, 0.42, 0.54, this.tex.solid('#c89c68', 0.85), 0.06, 0.21, -oshW * 0.5 + 1.35);
      addBox(g, 0.5, 0.36, 0.48, this.tex.solid('#bd8f5b', 0.85), 0.06, 0.6, -oshW * 0.5 + 1.35);
      addBox(g, 0.74, 0.12, 1.55, this.tex.solid('#e4e8ee', 0.9), 0.02, 1.05, -oshW * 0.5 + 0.92);
      addBox(g, 0.68, 0.1, 0.92, this.tex.solid('#8ec0e8', 0.88), 0.02, 1.15, -oshW * 0.5 + 1.12);
      addBox(g, 0.32, 0.11, 0.46, this.tex.solid('#f7e8a4', 0.88), 0.04, 1.14, -oshW * 0.5 + 0.42);

      const dora = new THREE.Group();
      dora.position.set(-0.04, 1.24, -oshW * 0.5 + 0.88);
      const doraBlue = this.tex.solid('#2694d9', 0.45);
      const doraWhite = this.tex.solid('#ffffff', 0.5);
      const doraRed = this.tex.solid('#df3b3b', 0.45);
      const doraHead = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12), doraBlue);
      doraHead.position.set(0, 0.08, -0.18);
      dora.add(doraHead);
      const doraFace = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), doraWhite);
      doraFace.position.set(-0.08, 0.06, -0.2);
      dora.add(doraFace);
      const doraNose = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), doraRed);
      doraNose.position.set(-0.24, 0.1, -0.22);
      dora.add(doraNose);
      const doraBody = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), doraBlue);
      doraBody.scale.set(0.95, 0.85, 1.2);
      doraBody.position.set(0, 0.04, 0.14);
      dora.add(doraBody);
      const doraCollar = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.028, 8, 16), doraRed);
      doraCollar.position.set(0, 0.06, -0.02);
      dora.add(doraCollar);
      const doraBell = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), this.tex.solid('#f5cc3b', 0.25, 0.7));
      doraBell.position.set(-0.16, 0.04, -0.02);
      dora.add(doraBell);
      g.add(dora);
      this.doraemonGroup = dora;

      addBox(g, 0.045, oshDoorH, oshDoorW, fusumaMat, -0.4, oshDoorH * 0.5 + 0.02, oshW * 0.5 - oshDoorW * 0.5 - 0.04);
      const oshSlideDoor = new THREE.Group();
      oshSlideDoor.position.set(-0.45, oshDoorH * 0.5 + 0.02, oshOpenLocalZ);
      addBox(oshSlideDoor, 0.045, oshDoorH, oshDoorW, fusumaMat, 0, 0, 0);
      g.add(oshSlideDoor);
      oshSlideDoorRef = oshSlideDoor;
    });

    this.doors.push({
      id: 'nobita_oshiire',
      label: "Doraemon's Oshiire Closet",
      kind: 'slideZ',
      object: oshSlideDoorRef,
      closedValue: oshClosedLocalZ,
      openValue: oshOpenLocalZ,
      current: 1,
      target: 1,
      center: new THREE.Vector3(4.0, Y_2F + 1.1, oshMidZ),
      autoRadius: 0,
      promptOpen: "Open Doraemon's Oshiire Closet",
      promptClose: "Close Doraemon's Oshiire Closet",
      parentItemId: 'nobita_oshiire',
    });

    // --- 3. LEFT WALL: PINK CABINET + TALL 4-TIER BOOKSHELF + CHALKBOARD ---
    this.createEditableGroup('nobita_pink_cabinet', "Nobita's Pink Cabinet", '2F', 'furniture', 0.34, Y_2F, 2.68, 0, true, (g) => {
      addBox(g, 0.46, 0.78, 0.76, pinkCab, 0, 0.39, 0);
      addBox(g, 0.04, 0.24, 0.66, this.tex.solid('#e79d9d', 0.65), 0.23, 0.58, 0);
      addBox(g, 0.04, 0.28, 0.66, this.tex.solid('#e79d9d', 0.65), 0.23, 0.24, 0);
      addCyl(g, 0.02, 0.08, 0.28, this.tex.solid('#e05248', 0.45), 0, 0.92, -0.1, 10);
    });

    this.createEditableGroup('nobita_bookshelf', "Nobita's Tall Manga Bookshelf", '2F', 'furniture', 0.34, Y_2F, 6.5, 0, true, (g) => {
      addBox(g, 0.48, 1.95, 2.2, oak, 0, 0.975, 0);
      addBox(g, 0.44, 0.42, 2.12, darkWood, 0.02, 0.24, 0);
      for (const sy of [0.55, 0.98, 1.42, 1.88]) {
        addBox(g, 0.46, 0.045, 2.14, darkWood, 0.01, sy, 0);
      }
      const mangaColors = ['#e05d4e', '#4d82ba', '#5ea668', '#f0c446', '#9d69ab', '#e88b50', '#5eb0c2', '#f2e8cf'];
      const mangaInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 0.28, 0.055), new THREE.MeshStandardMaterial({ roughness: 0.76 }), 66);
      const mDummy = new THREE.Object3D();
      const mCol = new THREE.Color();
      for (let mi = 0; mi < 66; mi++) {
        const shelf = Math.floor(mi / 22);
        const idx = mi % 22;
        mDummy.position.set(0.06, 0.72 + shelf * 0.44, -0.98 + idx * 0.09);
        mDummy.scale.set(1, 0.82 + (mi % 4) * 0.09, 1);
        mDummy.updateMatrix();
        mangaInst.setMatrixAt(mi, mDummy.matrix);
        mCol.set(mangaColors[(mi * 3 + shelf) % mangaColors.length]);
        mangaInst.setColorAt(mi, mCol);
      }
      mangaInst.computeBoundingSphere();
      g.add(mangaInst);
      const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 1), this.tex.solid('#f4f4f0', 0.55));
      ball.position.set(0, 2.11, -0.62);
      g.add(ball);
      addCyl(g, 0.08, 0.04, 0.24, this.tex.solid('#ecc44b', 0.24, 0.82), 0, 2.08, -0.08, 10);
      addBox(g, 0.14, 0.2, 0.34, this.tex.solid('#4b5563', 0.45), 0, 2.06, 0.55);
    });

    this.createEditableGroup('nobita_chalkboard', 'Wall Chalkboard', '2F', 'props', 0.1, Y_2F + 1.56, 2.75, 0, false, (g) => {
      addBox(g, 0.04, 0.52, 0.68, oak, 0, 0, 0);
      addBox(g, 0.05, 0.44, 0.6, this.tex.solid('#2f4438', 0.9), 0.01, 0, 0);
    });

    // --- 4. CENTER ROOM PROPS ---
    this.createEditableGroup('nobita_zabuton', "Nobita's Blue Zabuton", '2F', 'props', 3.15, Y_2F, 4.95, 0, false, (g) => {
      addBox(g, 0.64, 0.08, 0.64, this.tex.solid('#8ec4e6', 0.88), 0, 0.045, 0);
    });
    this.createEditableGroup('nobita_manga_props', 'Manga Stack', '2F', 'props', 2.75, Y_2F, 4.9, 0, false, (g) => {
      addBox(g, 0.26, 0.04, 0.19, this.tex.solid('#f0954b', 0.8), -0.1, 0.025, 0.25);
      addBox(g, 0.24, 0.04, 0.18, this.tex.solid('#f0c8d0', 0.8), 0.07, 0.065, -0.25);
      addBox(g, 0.24, 0.04, 0.18, this.tex.solid('#82b8e0', 0.8), 0.07, 0.025, -0.25);
    });
    this.createEditableGroup('nobita_pink_ball', 'Pink Play Ball', '2F', 'props', 1.55, Y_2F, 4.35, 0, false, (g) => {
      const pinkBall = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), this.tex.solid('#ee8ab0', 0.45));
      pinkBall.position.set(0, 0.14, 0);
      g.add(pinkBall);
    });
    this.createEditableGroup('nobita_baseball_bat', 'Baseball Bat', '2F', 'props', 0.85, Y_2F, 5.05, 0, false, (g) => {
      const bat = addCyl(g, 0.022, 0.036, 0.84, this.tex.solid('#c89c64', 0.6), 0, 0.4, 0, 8);
      bat.rotation.z = 0.28;
    });
    this.createEditableGroup('nobita_back_chest', 'Wooden Chest & Rotary Phone', '2F', 'furniture', 2.55, Y_2F, 8.44, 0, true, (g) => {
      addBox(g, 0.95, 0.68, 0.46, darkWood, 0, 0.34, 0);
      addBox(g, 0.22, 0.14, 0.2, this.tex.solid('#d94b45', 0.35), 0, 0.75, -0.02);
    });
    this.addCeilingLamp(2.45, Y_CEIL_2F, 4.9, '#6298c4', 1.45, 2.6, 'lamp_nobita', "Nobita's Pendant Lamp");

    // --- 5. 2F LANDING DECOR (tucked on south cap so north landing & east corridor stay >= 1.15m clear!) ---
    this.createEditableGroup('landing_chest', '2F Landing Chest', '2F', 'furniture', 5.5, Y_2F, 2.52, 0, true, (g) => {
      addBox(g, 0.72, 0.76, 0.38, darkWood, 0, 0.38, 0);
    });
    this.createEditableGroup('landing_painting', '2F Landing Painting', '2F', 'props', 6.35, Y_2F + 1.65, 8.68, 0, false, (g) => {
      addBox(g, 0.78, 0.54, 0.04, darkWood, 0, 0, 0);
      addBox(g, 0.68, 0.44, 0.05, this.tex.solid('#9dc8e4', 0.75), 0, 0, -0.02);
    });
    this.addCeilingLamp(6.1, Y_CEIL_2F, 8.05, '#f5ecd8', 1.1, 2.0, 'lamp_landing', '2F Landing Lamp');
  }

  private buildWallSwitches(): void {
    const plateMat = this.tex.solid('#f0eadb', 0.55);
    const rockerMat = this.tex.solid('#dad2bf', 0.45);
    const ledOnMat = this.tex.solid('#ffdf8a', 0.3, 0, { emissive: '#ffcf5c', emissiveIntensity: 0.9 });

    for (const sp of NOBITA_WALL_SWITCH_CONFIGS) {
      const normal = new THREE.Vector3(sp.normal.x, sp.normal.y, sp.normal.z).normalize();
      const g = new THREE.Group();
      g.name = sp.id;
      g.position.set(sp.position.x, sp.position.y, sp.position.z);
      g.rotation.y = Math.atan2(normal.x, normal.z);

      // Backplate sits flush with its back at z = 0 (0.01 m off wall plane)
      addBox(g, 0.085, 0.135, 0.014, plateMat, 0, 0, 0.007, false, false);
      // Rocker toggle
      const rocker = addBox(g, 0.036, 0.056, 0.016, rockerMat, 0, 0, 0.016, false, false);
      rocker.rotation.x = -0.18;
      // Tiny pilot indicator strip
      addBox(g, 0.022, 0.008, 0.008, ledOnMat, 0, 0.044, 0.015, false, false);
      this.root.add(g);

      const anchor = this.roomLights.find((r) => r.id === sp.lampId);
      if (anchor && !anchor.switchRocker) {
        anchor.switchRocker = rocker;
      }
      this.wallSwitches.push({
        id: sp.id,
        roomId: sp.roomId,
        wallId: sp.wallId,
        lampId: sp.lampId,
        label: sp.label,
        floor: sp.floor,
        worldPos: new THREE.Vector3(sp.position.x, sp.position.y, sp.position.z),
        normal,
        plateObj: g,
        rocker,
        validationStatus: 'OK',
        wallDistM: GAME_CONFIG.switches.wallOffset,
      });
    }
  }

  /**
   * Startup & Dev wall-mount check:
   * Raycasts from every switch toward its wall (-normal). If no wall is within 0.05 m,
   * snaps the switch flush (0.01 m) to the nearest wall surface on that floor and logs it.
   */
  public validateAndSnapSwitches(): SwitchValidationResult[] {
    this.root.updateMatrixWorld(true);
    const wallMeshes1F: THREE.Object3D[] = [];
    const wallMeshes2F: THREE.Object3D[] = [];

    for (const rec of this.editableItems.values()) {
      if (rec.category !== 'walls' || !rec.transform.visible) continue;
      if (rec.id === 'nobita_room_trim') continue;
      rec.group.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          if (rec.floor === '2F') wallMeshes2F.push(child);
          else wallMeshes1F.push(child);
        }
      });
    }

    const raycaster = new THREE.Raycaster();
    const probeOffset = 0.04;
    const tol = GAME_CONFIG.switches.raycastTolerance;
    const wallGap = GAME_CONFIG.switches.wallOffset;
    const cardinalDirs = [
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(-1, 0, 0),
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(0, 0, -1),
    ];

    for (const sw of this.wallSwitches) {
      const targets = sw.floor === '2F' ? wallMeshes2F : wallMeshes1F;
      const dirToWall = sw.normal.clone().negate().normalize();
      const rayOrigin = sw.worldPos.clone().addScaledVector(sw.normal, probeOffset);
      raycaster.set(rayOrigin, dirToWall);
      raycaster.near = 0.001;
      raycaster.far = probeOffset + tol;

      const directHits = raycaster.intersectObjects(targets, false);
      if (directHits.length > 0) {
        const hit = directHits[0];
        const surfaceDist = Math.abs(hit.distance - probeOffset);
        // Ensure exact flush 0.01 m offset if slightly off
        sw.wallDistM = +surfaceDist.toFixed(4);
        sw.validationStatus = 'OK';
        continue;
      }

      // No wall within 0.05 m -> snap to nearest wall surface on this floor
      let bestHit: { point: THREE.Vector3; normal: THREE.Vector3; dist: number } | null = null;
      for (const dir of cardinalDirs) {
        raycaster.set(sw.worldPos, dir);
        raycaster.near = 0.001;
        raycaster.far = GAME_CONFIG.switches.maxSnapDistance;
        const hits = raycaster.intersectObjects(targets, false);
        if (hits.length > 0) {
          const h = hits[0];
          const worldNormal = h.face
            ? h.face.normal.clone().transformDirection(h.object.matrixWorld).normalize()
            : dir.clone().negate();
          // Keep horizontal wall normal
          worldNormal.y = 0;
          if (worldNormal.lengthSq() < 0.01) worldNormal.copy(dir).negate();
          worldNormal.normalize();
          if (!bestHit || h.distance < bestHit.dist) {
            bestHit = { point: h.point.clone(), normal: worldNormal, dist: h.distance };
          }
        }
      }

      if (bestHit) {
        sw.normal.copy(bestHit.normal);
        sw.worldPos.copy(bestHit.point).addScaledVector(bestHit.normal, wallGap);
        sw.plateObj.position.copy(sw.worldPos);
        sw.plateObj.rotation.y = Math.atan2(sw.normal.x, sw.normal.z);
        sw.wallDistM = wallGap;
        sw.validationStatus = 'SNAPPED';
        console.log(
          `[SwitchValidator] SNAPPED ${sw.id} (${sw.roomId}) to (${sw.worldPos.x.toFixed(2)}, ${sw.worldPos.y.toFixed(2)}, ${sw.worldPos.z.toFixed(2)}) normal=(${sw.normal.x.toFixed(2)}, ${sw.normal.z.toFixed(2)})`
        );
      } else {
        sw.validationStatus = 'FAILED';
        sw.wallDistM = -1;
        console.warn(`[SwitchValidator] FAILED ${sw.id} (${sw.roomId}) — no wall found within ${GAME_CONFIG.switches.maxSnapDistance}m`);
      }
    }

    return this.getSwitchValidationReport();
  }

  public getSwitchValidationReport(): SwitchValidationResult[] {
    return this.wallSwitches.map((sw) => ({
      id: sw.id,
      roomId: sw.roomId,
      wallId: sw.wallId,
      label: sw.label,
      status: sw.validationStatus,
      wallDistM: sw.wallDistM,
      position: {
        x: +sw.worldPos.x.toFixed(3),
        y: +sw.worldPos.y.toFixed(3),
        z: +sw.worldPos.z.toFixed(3),
      },
      normal: {
        x: +sw.normal.x.toFixed(2),
        y: +sw.normal.y.toFixed(2),
        z: +sw.normal.z.toFixed(2),
      },
    }));
  }

  public setCollectedPartIds(collectedIds: Set<string>): void {
    for (const dr of this.hidingDrawers) {
      dr.collected = collectedIds.has(dr.partId);
      dr.partGroup.visible = !dr.collected;
    }
  }

  public resetCollectibleParts(keepDeliveredIds: Set<string> = new Set()): void {
    for (const dr of this.hidingDrawers) {
      dr.target = 0;
      dr.current = 0;
      if (dr.axis === 'x') dr.drawerGroup.position.x = dr.closedOffset;
      else dr.drawerGroup.position.z = dr.closedOffset;
      dr.collected = keepDeliveredIds.has(dr.partId);
      dr.partGroup.visible = !dr.collected;
    }
  }

  public toggleRoomLight(lampId: string): boolean {
    const anchor = this.roomLights.find((r) => r.id === lampId);
    if (!anchor) return false;
    anchor.isOn = !anchor.isOn;
    // Update every switch wired to this lamp (e.g. hall + stairs bottom)
    for (const sw of this.wallSwitches) {
      if (sw.lampId === lampId) {
        sw.rocker.rotation.x = anchor.isOn ? -0.18 : 0.18;
      }
    }
    this.syncRoomLightVisuals(anchor);
    const sw = this.wallSwitches.find((s) => s.lampId === lampId);
    const clickPos = sw ? sw.worldPos : anchor.pos;
    audioEngine.playSfx('light_switch', clickPos, 0.9, GAME_CONFIG.noiseRadii.lightSwitch);
    return anchor.isOn;
  }

  private syncRoomLightVisuals(anchor: RoomLightAnchor): void {
    const nightBoost = this.timeOfDay === 'night' ? 1.35 : this.timeOfDay === 'dusk' ? 1.15 : 0.85;
    if (anchor.isOn) {
      anchor.bulbMat.emissiveIntensity = 1.45 * nightBoost;
      anchor.shadeMat.emissiveIntensity = 0.42 * nightBoost;
      anchor.poolMat.opacity = this.timeOfDay === 'night' ? 0.55 : 0.36;
    } else {
      anchor.bulbMat.emissiveIntensity = 0.0;
      anchor.shadeMat.emissiveIntensity = 0.0;
      anchor.poolMat.opacity = 0.0;
    }
  }

  private buildWindowLightShaftsAndDust(): void {
    const shaftSpecs: Array<{
      x: number;
      y: number;
      z: number;
      w: number;
      len: number;
      rotY: number;
      tiltX: number;
    }> = [
      // 1F Parlor front window (+Z inward)
      { x: 2.45, y: Y_1F + 1.25, z: 0.95, w: 1.85, len: 2.35, rotY: 0, tiltX: -0.68 },
      // 1F Tatami Living Engawa sliding glass doors (+X inward)
      { x: 1.15, y: Y_1F + 1.15, z: 5.6, w: 2.25, len: 2.5, rotY: Math.PI / 2, tiltX: -0.66 },
      // 1F Back Kitchen sink window (-Z inward)
      { x: 4.3, y: Y_1F + 1.32, z: 9.85, w: 1.75, len: 1.85, rotY: Math.PI, tiltX: -0.68 },
      // 1F Back Kitchen west backyard window (+X inward)
      { x: 2.65, y: Y_1F + 1.28, z: 9.0, w: 1.15, len: 1.75, rotY: Math.PI / 2, tiltX: -0.66 },
      // 2F Nobita front window (+Z inward)
      { x: 2.45, y: Y_2F + 1.22, z: 2.55, w: 1.75, len: 2.35, rotY: 0, tiltX: -0.68 },
      // 2F Nobita west window (+X inward)
      { x: 0.95, y: Y_2F + 1.25, z: 4.0, w: 1.4, len: 2.15, rotY: Math.PI / 2, tiltX: -0.66 },
    ];

    for (const sp of shaftSpecs) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.shaftGradTex,
        color: '#fff1cc',
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.shaftMats.push(mat);
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(sp.w, sp.len), mat);
      plane.position.set(sp.x, sp.y, sp.z);
      plane.rotation.order = 'YXZ';
      plane.rotation.y = sp.rotY;
      plane.rotation.x = sp.tiltX;
      plane.renderOrder = 3;
      this.root.add(plane);
    }

    // Floating dust motes in window shafts (High quality only, 40-60 particles)
    const count = GAME_CONFIG.lighting.dustParticleCount;
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const sp = shaftSpecs[i % shaftSpecs.length];
      positions[i * 3 + 0] = sp.x + (Math.random() - 0.5) * sp.w * 0.9;
      positions[i * 3 + 1] = sp.y + (Math.random() - 0.5) * 1.4;
      positions[i * 3 + 2] = sp.z + (Math.random() - 0.5) * 1.4;
      velocities[i * 3 + 0] = (Math.random() - 0.5) * 0.04;
      velocities[i * 3 + 1] = 0.015 + Math.random() * 0.025;
      velocities[i * 3 + 2] = (Math.random() - 0.5) * 0.04;
    }
    this.dustVelocities = velocities;
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const dustMat = new THREE.PointsMaterial({
      color: '#fff5d8',
      size: 0.036,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.dustPoints = new THREE.Points(dustGeo, dustMat);
    this.dustPoints.visible = GAME_CONFIG.qualityTiers[this.quality].windowDust;
    this.root.add(this.dustPoints);
  }

  public getSurfaceAt(x: number, y: number, z: number): SurfaceTag {
    const sp = this.stairParams;
    if (sp.visible) {
      const dx = x - sp.x;
      const dz = z - sp.z;
      const halfW = sp.width * 0.5 + 0.16;
      const halfL = sp.length * 0.5 + 0.16;
      const along = sp.direction === '+z' || sp.direction === '-z' ? dz : dx;
      const across = sp.direction === '+z' || sp.direction === '-z' ? dx : dz;
      if (Math.abs(across) <= halfW && Math.abs(along) <= halfL) {
        return 'stairs';
      }
    }

    // 2F
    if (y >= (Y_1F + Y_2F) * 0.5) {
      if (x <= X_DIV && z >= 2.0 && z <= 8.8) return 'tatami';
      return 'wood';
    }

    // 1F Genkan tile
    if (x >= X_DIV && x <= X_HALL_E && z <= Z_GENKAN) return 'tile';
    // 1F East Wet-Room Wing tile (Toilet / Bathroom / Washroom)
    if (x >= X_HALL_E && z >= Z_WING_S && z <= Z_KITCHEN_S) return 'tile';
    // 1F Back Dedicated Kitchen & Dining ceramic tile
    if (z >= Z_KITCHEN_S) return 'tile';
    // 1F Tatami Living Room
    if (x <= X_DIV && z >= Z_PARLOR && z <= Z_KITCHEN_S) return 'tatami';
    // Parlor & Central Hallway hardwood
    return 'wood';
  }

  public getActiveLightCount(): number {
    return this.activePointLightCount;
  }

  public getTimeOfDay(): TimeOfDayPhase {
    return this.timeOfDay;
  }

  public getRoomLightsState(): Array<{ id: string; label: string; isOn: boolean }> {
    return this.roomLights.map((r) => ({ id: r.id, label: r.label, isOn: r.isOn }));
  }

  /**
   * Dynamic continuous floor & parametric staircase height function (supports edited stairs in all 4 directions!)
   */
  public getFloorHeight(x: number, currentY: number, z: number): number {
    const sp = this.stairParams;
    if (sp.visible) {
      const dx = x - sp.x;
      const dz = z - sp.z;
      let along = 0;
      let across = 0;
      if (sp.direction === '+z') {
        along = dz;
        across = dx;
      } else if (sp.direction === '-z') {
        along = -dz;
        across = -dx;
      } else if (sp.direction === '+x') {
        along = dx;
        across = -dz;
      } else {
        along = -dx;
        across = dz;
      }
      const halfW = sp.width * 0.5 + 0.14;
      const halfL = sp.length * 0.5 + 0.15;
      if (Math.abs(across) <= halfW && Math.abs(along) <= halfL) {
        const t = THREE.MathUtils.clamp((along + sp.length * 0.5) / Math.max(0.2, sp.length), 0, 1);
        return sp.bottomY + t * (sp.topY - sp.bottomY);
      }
    }

    const midFloorY = (sp.bottomY + sp.topY) * 0.5 + 0.15;
    if (currentY >= midFloorY) {
      return sp.topY;
    }

    // Smooth Genkan step ramp (x 4.9..7.3, z 1.80..2.15 -> smooth 0.00 to 0.25)
    if (x >= X_DIV - 0.05 && x <= X_HALL_E + 0.05 && z <= Z_GENKAN + 0.2) {
      if (z <= Z_GENKAN - 0.15) return Y_GENKAN;
      const t = THREE.MathUtils.clamp((z - (Z_GENKAN - 0.15)) / 0.35, 0, 1);
      return Y_GENKAN + t * (Y_1F - Y_GENKAN);
    }

    return Y_1F;
  }

  // ==========================================================================
  // COMPLETE INTERIOR EDITOR API (MOVE / ROTATE / RESIZE / STAIRS / SPAWN / SAVE)
  // ==========================================================================
  public getEditableItems(): InteriorItemInfo[] {
    const out: InteriorItemInfo[] = [];
    for (const id of this.editableOrder) {
      const rec = this.editableItems.get(id);
      if (!rec) continue;
      out.push({
        id: rec.id,
        name: rec.name,
        floor: rec.floor,
        category: rec.category,
        isCustom: rec.isCustom,
        isStairs: rec.isStairs,
        transform: cloneTransform(rec.transform),
        baseSize: { ...rec.baseSize },
      });
    }
    return out;
  }

  public getEditableItem(id: string): InteriorItemInfo | null {
    const rec = this.editableItems.get(id);
    if (!rec) return null;
    return {
      id: rec.id,
      name: rec.name,
      floor: rec.floor,
      category: rec.category,
      isCustom: rec.isCustom,
      isStairs: rec.isStairs,
      transform: cloneTransform(rec.transform),
      baseSize: { ...rec.baseSize },
    };
  }

  public getEditableObject3D(id: string): THREE.Object3D | null {
    return this.editableItems.get(id)?.group ?? null;
  }

  public getEditableRoots(): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    for (const id of this.editableOrder) {
      const rec = this.editableItems.get(id);
      if (rec && rec.group.visible) out.push(rec.group);
    }
    return out;
  }

  public getStairParams(): StairParams {
    return cloneStairParams(this.stairParams);
  }

  public setStairParams(partial: Partial<StairParams>): void {
    const next: StairParams = {
      ...this.stairParams,
      ...partial,
    };
    next.width = THREE.MathUtils.clamp(next.width, 0.65, 3.0);
    next.length = THREE.MathUtils.clamp(next.length, 1.8, 6.4);
    next.steps = Math.round(THREE.MathUtils.clamp(next.steps, 6, 26));
    next.bottomY = THREE.MathUtils.clamp(next.bottomY, -0.2, 1.5);
    next.topY = THREE.MathUtils.clamp(next.topY, next.bottomY + 1.0, 5.2);
    this.stairParams = next;
    this.rebuildStaircase();
    this.applyEditorFloorVisibility();
  }

  public setItemTransform(id: string, partial: Partial<InteriorTransform>): void {
    const rec = this.editableItems.get(id);
    if (!rec) return;

    if (rec.isStairs) {
      const nextStair: Partial<StairParams> = {};
      if (partial.x !== undefined) nextStair.x = partial.x;
      if (partial.z !== undefined) nextStair.z = partial.z;
      if (partial.y !== undefined) {
        const rise = this.stairParams.topY - this.stairParams.bottomY;
        nextStair.bottomY = partial.y;
        nextStair.topY = partial.y + rise;
      }
      if (partial.scaleX !== undefined) {
        nextStair.width = THREE.MathUtils.clamp(DEFAULT_STAIR_PARAMS.width * partial.scaleX, 0.65, 3.0);
      }
      if (partial.scaleZ !== undefined) {
        nextStair.length = THREE.MathUtils.clamp(DEFAULT_STAIR_PARAMS.length * partial.scaleZ, 1.8, 6.4);
      }
      if (partial.scaleY !== undefined) {
        const baseRise = DEFAULT_STAIR_PARAMS.topY - DEFAULT_STAIR_PARAMS.bottomY;
        nextStair.topY = this.stairParams.bottomY + THREE.MathUtils.clamp(baseRise * partial.scaleY, 1.0, 4.6);
      }
      if (partial.rotY !== undefined) {
        const norm = (((partial.rotY % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2));
        const q = Math.round(norm / (Math.PI / 2)) % 4;
        nextStair.direction = q === 0 ? '+z' : q === 1 ? '+x' : q === 2 ? '-z' : '-x';
      }
      if (partial.visible !== undefined) nextStair.visible = partial.visible;
      this.setStairParams(nextStair);
      return;
    }

    const t = rec.transform;
    if (partial.x !== undefined) t.x = partial.x;
    if (partial.y !== undefined) t.y = partial.y;
    if (partial.z !== undefined) t.z = partial.z;
    if (partial.rotY !== undefined) t.rotY = partial.rotY;
    if (partial.scaleX !== undefined) t.scaleX = THREE.MathUtils.clamp(partial.scaleX, 0.15, 6.0);
    if (partial.scaleY !== undefined) t.scaleY = THREE.MathUtils.clamp(partial.scaleY, 0.15, 6.0);
    if (partial.scaleZ !== undefined) t.scaleZ = THREE.MathUtils.clamp(partial.scaleZ, 0.15, 6.0);
    if (partial.visible !== undefined) t.visible = partial.visible;

    rec.group.position.set(t.x, t.y, t.z);
    rec.group.rotation.y = t.rotY;
    rec.group.scale.set(t.scaleX, t.scaleY, t.scaleZ);
    rec.group.visible = t.visible;
    this.syncItemCollider(rec);

    // Keep linked interactables & doors aligned if moved!
    if (id === 'nobita_desk') {
      const tm = this.customInteractables.find((c) => c.id === 'nobita_time_machine');
      if (tm) tm.worldPos.set(t.x, t.y + 0.8, t.z + 0.65);
    } else if (id === 'front_exit_door') {
      const ex = this.customInteractables.find((c) => c.id === 'nobita_exit_door');
      if (ex) ex.worldPos.set(t.x, t.y + 1.0, t.z + 0.5);
    }
    for (const d of this.doors) {
      if (d.parentItemId === id) {
        d.center.set(t.x, t.y + 1.0, t.z);
      }
    }
    this.applyEditorFloorVisibility();
  }

  public getRootScale(): { xz: number; y: number } {
    return {
      xz: this.root.scale.x || 1,
      y: this.root.scale.y || 1,
    };
  }

  public resetItem(id: string): void {
    const rec = this.editableItems.get(id);
    if (!rec) return;
    if (rec.isStairs) {
      this.setStairParams(cloneStairParams(DEFAULT_STAIR_PARAMS));
      return;
    }
    this.setItemTransform(id, cloneTransform(rec.baseTransform));
  }

  public spawnCustomItem(
    kind: CustomInteriorSpawnKind,
    floor: InteriorFloor,
    x: number,
    z: number,
    explicitId?: string,
    explicitName?: string,
    explicitTransform?: InteriorTransform
  ): InteriorItemInfo {
    this.customCounter++;
    const id = explicitId ?? `custom_${kind}_${this.customCounter}_${Date.now().toString(36).slice(-3)}`;
    const yBase = floor === '2F' ? Y_2F : Y_1F;
    const tx = explicitTransform?.x ?? x;
    const ty = explicitTransform?.y ?? yBase;
    const tz = explicitTransform?.z ?? z;
    const rotY = explicitTransform?.rotY ?? 0;

    const creamWall = this.tex.getMaterial('plasterCream', 2.0, 2.75);
    const mintWall = this.tex.getMaterial('plasterMint', 2.0, 2.75);
    const warmWood = this.tex.solid('#b88958', 0.62);
    const darkWood = this.tex.solid('#6d4630', 0.56);
    const lightPine = this.tex.solid('#dcb988', 0.65);

    let category: InteriorCategory = 'furniture';
    let defaultName = 'Custom Item';
    let hasCol = true;
    let buildFn: (g: THREE.Group) => void;

    switch (kind) {
      case 'wall_cream':
        category = 'walls';
        defaultName = 'Custom Cream Wall';
        buildFn = (g) => addBox(g, 2.0, 2.75, 0.14, creamWall, 0, 1.375, 0);
        break;
      case 'wall_mint':
        category = 'walls';
        defaultName = 'Custom Mint Wall';
        buildFn = (g) => addBox(g, 2.0, 2.75, 0.14, mintWall, 0, 1.375, 0);
        break;
      case 'wall_wood':
        category = 'walls';
        defaultName = 'Custom Wood Partition';
        buildFn = (g) => addBox(g, 1.8, 2.75, 0.12, warmWood, 0, 1.375, 0);
        break;
      case 'floor_tatami':
        category = 'floors';
        defaultName = 'Custom Tatami Slab';
        hasCol = false;
        buildFn = (g) => addBox(g, 2.0, 0.2, 2.0, this.tex.getMaterial('tatami', 2.0, 2.0), 0, -0.1, 0, false, true);
        break;
      case 'floor_wood':
        category = 'floors';
        defaultName = 'Custom Wood Floor';
        hasCol = false;
        buildFn = (g) => addBox(g, 2.0, 0.2, 2.0, this.tex.getMaterial('woodFloor', 2.0, 2.0), 0, -0.1, 0, false, true);
        break;
      case 'floor_tile':
        category = 'floors';
        defaultName = 'Custom Tile Floor';
        hasCol = false;
        buildFn = (g) => addBox(g, 2.0, 0.2, 2.0, this.tex.getMaterial('genkanTile', 2.0, 2.0), 0, -0.1, 0, false, true);
        break;
      case 'table_low':
      case 'sculpted_chabudai':
        category = 'furniture';
        defaultName = kind === 'table_low' ? 'Chabudai Table' : 'Chabudai + Zabuton Set';
        hasCol = false;
        buildFn = (g) => buildSculptedChabudaiSet(g, this.tex);
        break;
      case 'table_dining':
        category = 'furniture';
        defaultName = 'Dining Table';
        buildFn = (g) => {
          addBox(g, 1.45, 0.06, 0.9, lightPine, 0, 0.74, 0);
          for (const [lx, lz] of [[-0.62, -0.36], [0.62, -0.36], [-0.62, 0.36], [0.62, 0.36]]) {
            addBox(g, 0.06, 0.72, 0.06, warmWood, lx, 0.36, lz);
          }
        };
        break;
      case 'chair_green':
        category = 'furniture';
        defaultName = 'Green Chair';
        hasCol = false;
        buildFn = (g) => {
          const greenChair = this.tex.solid('#68ae64', 0.82);
          addBox(g, 0.44, 0.05, 0.44, greenChair, 0, 0.44, 0);
          addBox(g, 0.44, 0.42, 0.06, greenChair, 0, 0.67, -0.19);
          for (const [lx, lz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) {
            addBox(g, 0.04, 0.43, 0.04, warmWood, lx, 0.215, lz);
          }
        };
        break;
      case 'sculpted_swivel_chair':
        category = 'furniture';
        defaultName = 'Swivel Desk Chair';
        hasCol = false;
        buildFn = (g) => buildSculptedSwivelChair(g, this.tex);
        break;
      case 'sofa':
      case 'sculpted_sofa':
        category = 'furniture';
        defaultName = kind === 'sofa' ? 'Plush Sofa' : 'Detailed Parlor Sofa';
        buildFn = (g) => buildSculptedParlorSofa(g, this.tex, 1.62);
        break;
      case 'sculpted_sideboard':
        category = 'furniture';
        defaultName = 'Iconic Sideboard';
        buildFn = (g) => buildSculptedIconicSideboard(g, this.tex, () => {});
        break;
      case 'sculpted_tv_cabinet':
        category = 'furniture';
        defaultName = 'TV & Slate Cabinet';
        buildFn = (g) => buildSculptedTVAndCabinet(g, this.tex);
        break;
      case 'sculpted_phone_stand':
        category = 'furniture';
        defaultName = 'Hallway Phone Stand';
        hasCol = false;
        buildFn = (g) => buildSculptedHallwayPhoneStand(g, this.tex);
        break;
      case 'sculpted_fridge':
        category = 'furniture';
        defaultName = 'Retro Refrigerator';
        buildFn = (g) => buildSculptedRetroFridge(g, this.tex);
        break;
      case 'sculpted_stove':
        category = 'furniture';
        defaultName = 'Gas Stove Counter';
        buildFn = (g) => buildSculptedGasStoveCounter(g, this.tex);
        break;
      case 'sculpted_kitchen_sink':
        category = 'furniture';
        defaultName = 'Kitchen Sink Counter';
        buildFn = (g) => buildSculptedKitchenSinkCounter(g, this.tex);
        break;
      case 'sculpted_bathtub':
        category = 'furniture';
        defaultName = 'Ofuro Bathtub';
        buildFn = (g) => buildSculptedOfuroBathtub(g, this.tex);
        break;
      case 'sculpted_toilet':
        category = 'furniture';
        defaultName = 'Porcelain Toilet';
        buildFn = (g) => buildSculptedToilet(g, this.tex);
        break;
      case 'sculpted_vanity':
        category = 'furniture';
        defaultName = 'Washroom Vanity Sink';
        buildFn = (g) => buildSculptedWashroomVanity(g, this.tex);
        break;
      case 'sculpted_washer':
        category = 'furniture';
        defaultName = 'Washing Machine';
        buildFn = (g) => buildSculptedWashingMachine(g, this.tex);
        break;
      case 'sculpted_laundry_basket':
        category = 'props';
        defaultName = 'Woven Laundry Basket';
        hasCol = false;
        buildFn = (g) => buildSculptedLaundryBasket(g, this.tex);
        break;
      case 'sculpted_trash_bin':
        category = 'props';
        defaultName = 'Study Trash Bin';
        hasCol = false;
        buildFn = (g) => buildSculptedTrashBin(g, this.tex);
        break;
      case 'sculpted_pedal_bin':
        category = 'props';
        defaultName = 'Kitchen Pedal Trash Bin';
        hasCol = false;
        buildFn = (g) => {
          buildSculptedPedalTrashBin(g, this.tex);
        };
        break;
      case 'sculpted_slippers':
        category = 'props';
        defaultName = 'House Slippers Pair';
        hasCol = false;
        buildFn = (g) => buildSculptedSlipperPair(g, this.tex);
        break;
      case 'sculpted_wall_clock':
        category = 'props';
        defaultName = 'Square Wall Clock';
        hasCol = false;
        buildFn = (g) => buildSculptedWallClockAndArt(g, this.tex, 'clock');
        break;
      case 'sculpted_painting':
        category = 'props';
        defaultName = 'Framed Wildflower Art';
        hasCol = false;
        buildFn = (g) => buildSculptedWallClockAndArt(g, this.tex, 'painting');
        break;
      case 'bookshelf':
        category = 'furniture';
        defaultName = 'Tall Bookshelf';
        buildFn = (g) => {
          addBox(g, 0.46, 1.85, 1.5, this.tex.solid('#cca472', 0.62), 0, 0.925, 0);
          for (const sy of [0.45, 0.9, 1.35, 1.78]) {
            addBox(g, 0.48, 0.04, 1.44, darkWood, 0, sy, 0);
          }
        };
        break;
      case 'cabinet_pink':
        category = 'furniture';
        defaultName = 'Pink Cabinet';
        buildFn = (g) => {
          addBox(g, 0.48, 0.8, 0.78, this.tex.solid('#dc8484', 0.65), 0, 0.4, 0);
          addBox(g, 0.04, 0.26, 0.68, this.tex.solid('#e79d9d', 0.65), 0.24, 0.58, 0);
          addBox(g, 0.04, 0.26, 0.68, this.tex.solid('#e79d9d', 0.65), 0.24, 0.24, 0);
        };
        break;
      case 'zabuton':
        category = 'props';
        defaultName = 'Zabuton Cushion';
        hasCol = false;
        buildFn = (g) => addBox(g, 0.62, 0.08, 0.62, this.tex.solid('#8ec4e6', 0.88), 0, 0.045, 0);
        break;
      case 'plant':
        category = 'props';
        defaultName = 'Potted Plant';
        hasCol = false;
        buildFn = (g) => {
          addCyl(g, 0.2, 0.15, 0.34, this.tex.solid('#ba6b47', 0.78), 0, 0.17, 0);
          const top = new THREE.Mesh(new THREE.IcosahedronGeometry(0.35, 1), this.tex.solid('#4b9652', 0.82));
          top.position.set(0, 0.62, 0);
          g.add(top);
        };
        break;
      case 'lamp':
        category = 'props';
        defaultName = 'Ceiling Lamp';
        hasCol = false;
        buildFn = (g) => {
          addCyl(g, 0.012, 0.012, 0.34, this.tex.solid('#52463a', 0.7), 0, -0.19, 0, 6);
          addCyl(g, 0.16, 0.32, 0.16, this.tex.solid('#f2e4c4', 0.55), 0, -0.38, 0, 14);
        };
        break;
    }

    const finalY = kind === 'lamp' && !explicitTransform ? (floor === '2F' ? Y_CEIL_2F : Y_CEIL_1F) : ty;
    this.createEditableGroup(id, explicitName ?? defaultName, floor, category, tx, finalY, tz, rotY, hasCol, buildFn, true, kind);

    if (explicitTransform) {
      this.setItemTransform(id, explicitTransform);
    }
    this.applyEditorFloorVisibility();
    return this.getEditableItem(id)!;
  }

  public duplicateItem(id: string): InteriorItemInfo | null {
    const rec = this.editableItems.get(id);
    if (!rec || rec.isStairs) return null;
    if (rec.isCustom && rec.customKind) {
      const nextT = cloneTransform(rec.transform);
      nextT.x += 0.55;
      return this.spawnCustomItem(rec.customKind, rec.floor, nextT.x, nextT.z, undefined, `${rec.name} Copy`, nextT);
    }
    // Map built-in item to closest custom spawnable kind or clone its visual mesh group directly!
    const fallbackKind: CustomInteriorSpawnKind =
      rec.category === 'walls'
        ? 'wall_cream'
        : rec.category === 'floors'
          ? 'floor_tatami'
          : rec.category === 'props'
            ? 'zabuton'
            : 'table_low';
    const nextT = cloneTransform(rec.transform);
    nextT.x += 0.55;
    return this.spawnCustomItem(fallbackKind, rec.floor, nextT.x, nextT.z, undefined, `${rec.name} Copy`, nextT);
  }

  public deleteOrHideItem(id: string): boolean {
    const rec = this.editableItems.get(id);
    if (!rec) return false;
    if (rec.isCustom) {
      this.root.remove(rec.group);
      rec.group.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose();
      });
      if (rec.colliderIdx >= 0 && this.colliders[rec.colliderIdx]) {
        this.colliders[rec.colliderIdx].enabled = false;
        this.collidersDirty = true;
      }
      this.editableItems.delete(id);
      const idx = this.editableOrder.indexOf(id);
      if (idx >= 0) this.editableOrder.splice(idx, 1);
      return true;
    }
    // Built-in items toggle hidden cleanly (can always be restored from item list or Reset!)
    this.setItemTransform(id, { visible: false });
    return true;
  }

  public setEditorFloorView(view: InteriorFloor | null): void {
    this.editorFloorView = view;
    this.applyEditorFloorVisibility();
  }

  private applyEditorFloorVisibility(): void {
    if (this.editorFloorView === null) {
      // Gameplay mode: respect cutaway flag & each item's own saved visibility
      this.ceil1Group.visible = !this.cutaway;
      this.ceil2Group.visible = !this.cutaway;
      for (const rec of this.editableItems.values()) {
        rec.group.visible = rec.transform.visible;
      }
      if (this.cutaway) {
        for (const w of this.cutawayWalls) w.visible = false;
      }
      return;
    }

    // Interior Editor mode: peel away ceilings & non-active floors for crystal-clear editing!
    if (this.editorFloorView === '1F') {
      this.ceil1Group.visible = false;
      this.ceil2Group.visible = false;
      for (const rec of this.editableItems.values()) {
        rec.group.visible = rec.transform.visible && rec.floor !== '2F';
      }
    } else if (this.editorFloorView === '2F') {
      this.ceil1Group.visible = false;
      this.ceil2Group.visible = false;
      for (const rec of this.editableItems.values()) {
        rec.group.visible = rec.transform.visible;
      }
    } else {
      // 'All' — show both floors cleanly without top roof ceiling blocking view
      this.ceil1Group.visible = false;
      this.ceil2Group.visible = false;
      for (const rec of this.editableItems.values()) {
        rec.group.visible = rec.transform.visible;
      }
    }
  }

  public exportLayout(): InteriorSavedLayout {
    const overrides: Record<string, InteriorTransform> = {};
    const customItems: CustomInteriorObject[] = [];
    for (const id of this.editableOrder) {
      const rec = this.editableItems.get(id);
      if (!rec || rec.isStairs) continue;
      if (rec.isCustom && rec.customKind) {
        customItems.push({
          id: rec.id,
          name: rec.name,
          kind: rec.customKind,
          floor: rec.floor,
          category: rec.category,
          transform: cloneTransform(rec.transform),
        });
      } else {
        const b = rec.baseTransform;
        const t = rec.transform;
        const changed =
          Math.abs(t.x - b.x) > 0.001 ||
          Math.abs(t.y - b.y) > 0.001 ||
          Math.abs(t.z - b.z) > 0.001 ||
          Math.abs(t.rotY - b.rotY) > 0.001 ||
          Math.abs(t.scaleX - b.scaleX) > 0.001 ||
          Math.abs(t.scaleY - b.scaleY) > 0.001 ||
          Math.abs(t.scaleZ - b.scaleZ) > 0.001 ||
          t.visible !== b.visible;
        if (changed) {
          overrides[id] = cloneTransform(t);
        }
      }
    }
    return {
      version: 1,
      overrides,
      stairs: cloneStairParams(this.stairParams),
      customItems,
    };
  }

  public applySavedLayout(layout: InteriorSavedLayout): void {
    // 1. Remove any existing custom items
    const existingCustom = Array.from(this.editableItems.values())
      .filter((r) => r.isCustom)
      .map((r) => r.id);
    for (const cid of existingCustom) {
      this.deleteOrHideItem(cid);
    }

    // 2. Reset all built-in items to base transform first
    for (const rec of this.editableItems.values()) {
      if (!rec.isCustom && !rec.isStairs) {
        this.setItemTransform(rec.id, cloneTransform(rec.baseTransform));
      }
    }

    // 3. Apply saved stairs
    this.setStairParams(layout.stairs ?? DEFAULT_STAIR_PARAMS);

    // 4. Apply built-in overrides
    if (layout.overrides) {
      for (const [id, t] of Object.entries(layout.overrides)) {
        if (this.editableItems.has(id)) {
          this.setItemTransform(id, t);
        }
      }
    }

    // 5. Recreate custom items
    if (Array.isArray(layout.customItems)) {
      for (const c of layout.customItems) {
        this.spawnCustomItem(c.kind, c.floor, c.transform.x, c.transform.z, c.id, c.name, c.transform);
      }
    }
    this.applyEditorFloorVisibility();
  }

  public resetAllToDefault(): void {
    this.applySavedLayout({
      version: 1,
      overrides: {},
      stairs: cloneStairParams(DEFAULT_STAIR_PARAMS),
      customItems: [],
    });
  }

  public getSpawnPos(fromBackDoor = false): { x: number; y: number; z: number; yaw: number } {
    if (fromBackDoor) {
      return { x: 7.35, y: Y_1F, z: 8.52, yaw: Math.PI / 2 };
    }
    return { x: 6.1, y: Y_GENKAN, z: 0.95, yaw: Math.PI };
  }

  // ==========================================================================
  // 0.1m CAPSULE-AWARE NAVIGATION GRID, WALKABLE OVERLAY & LAYOUT AUDIT
  // ==========================================================================
  public getStaticCollidersForNav(): ColliderBox[] {
    // Exclude openable interior doors (they auto-open/swing clear) so audit checks open doorways!
    const doorColliderSet = new Set<number>();
    for (const d of this.doors) {
      if (d.colliderIdx !== undefined) doorColliderSet.add(d.colliderIdx);
    }
    const out: ColliderBox[] = [];
    for (let i = 0; i < this.colliders.length; i++) {
      if (doorColliderSet.has(i)) continue;
      if (this.colliders[i].enabled) out.push(this.colliders[i].box);
    }
    return out;
  }

  public getRoomAuditDefs(): RoomAuditDef[] {
    return [
      { id: 'genkan', name: 'Genkan Entry', floor: '1F', anchor: { x: 6.1, z: 1.0 }, bounds: { minX: 4.98, maxX: 7.22, minZ: 0.1, maxZ: 1.95 } },
      { id: 'hall_1f', name: '1F Central Hallway', floor: '1F', anchor: { x: 6.65, z: 4.8 }, bounds: { minX: 4.98, maxX: 7.22, minZ: 1.95, maxZ: 7.52 } },
      { id: 'parlor', name: 'Front Parlor', floor: '1F', anchor: { x: 3.55, z: 2.85 }, bounds: { minX: 0.08, maxX: 4.82, minZ: 0.08, maxZ: 3.52 } },
      { id: 'living', name: 'Tatami Living / Dining', floor: '1F', anchor: { x: 2.25, z: 5.55 }, bounds: { minX: 0.08, maxX: 4.82, minZ: 3.68, maxZ: 7.52 } },
      { id: 'kitchen', name: 'Back Kitchen & Dining', floor: '1F', anchor: { x: 6.65, z: 8.45 }, bounds: { minX: 1.88, maxX: 7.92, minZ: 7.68, maxZ: 10.72 } },
      { id: 'toilet', name: 'East Wing Toilet', floor: '1F', anchor: { x: 8.05, z: 3.65 }, bounds: { minX: 7.38, maxX: 9.46, minZ: 3.04, maxZ: 4.3 } },
      { id: 'bathroom', name: 'East Wing Bathroom', floor: '1F', anchor: { x: 7.95, z: 5.2 }, bounds: { minX: 7.38, maxX: 9.46, minZ: 4.41, maxZ: 5.99 } },
      { id: 'washroom', name: 'East Wing Washroom', floor: '1F', anchor: { x: 8.0, z: 6.82 }, bounds: { minX: 7.38, maxX: 9.46, minZ: 6.11, maxZ: 7.52 } },
      { id: 'landing_2f', name: '2F Landing', floor: '2F', anchor: { x: 6.1, z: 8.12 }, bounds: { minX: 4.98, maxX: 7.22, minZ: 7.48, maxZ: 8.72 } },
      { id: 'nobitaRoom', name: "2F Nobita's Room", floor: '2F', anchor: { x: 2.45, z: 5.55 }, bounds: { minX: 0.08, maxX: 4.82, minZ: 2.28, maxZ: 8.72 } },
    ];
  }

  public getDoorAuditDefs(): DoorAuditDef[] {
    return [
      { id: 'door_parlor_hall', name: 'Parlor <-> Hallway', floor: '1F', axis: 'z', fixedCoord: X_DIV, spanStart: 2.3, spanEnd: 3.4 },
      { id: 'door_parlor_living', name: 'Parlor <-> Tatami Living', floor: '1F', axis: 'x', fixedCoord: Z_PARLOR, spanStart: 3.3, spanEnd: 4.65 },
      { id: 'door_living_kitchen', name: 'Tatami Living <-> Kitchen', floor: '1F', axis: 'x', fixedCoord: Z_KITCHEN_S, spanStart: 2.2, spanEnd: 3.55 },
      { id: 'door_hall_kitchen', name: 'Hallway <-> Kitchen', floor: '1F', axis: 'x', fixedCoord: Z_KITCHEN_S, spanStart: 6.1, spanEnd: 7.25 },
      { id: 'door_hall_toilet', name: 'Hallway <-> Toilet', floor: '1F', axis: 'z', fixedCoord: X_HALL_E, spanStart: 3.12, spanEnd: 4.22 },
      { id: 'door_hall_wash', name: 'Hallway <-> Washroom', floor: '1F', axis: 'z', fixedCoord: X_HALL_E, spanStart: 6.26, spanEnd: 7.36 },
      { id: 'door_wash_bath', name: 'Washroom <-> Bathroom', floor: '1F', axis: 'x', fixedCoord: Z_BATH_N, spanStart: 7.46, spanEnd: 8.56 },
      { id: 'door_2f_nobita', name: "2F Landing <-> Nobita's Room", floor: '2F', axis: 'z', fixedCoord: X_DIV, spanStart: 7.55, spanEnd: 8.65 },
    ];
  }

  public rebuildNavGrid(indoorScale = GAME_CONFIG.player.indoorPlayerScale): BuildingNavGrid {
    const floorRects: NavFloorRect[] = [
      { id: '1f_main', floor: '1F', minX: 0.05, maxX: 7.25, minZ: 0.05, maxZ: 7.55 },
      { id: '1f_wing', floor: '1F', minX: 7.25, maxX: 9.5, minZ: 3.0, maxZ: 7.55 },
      { id: '1f_kitchen', floor: '1F', minX: 1.85, maxX: 7.95, minZ: 7.55, maxZ: 10.75 },
      { id: '2f_nobita', floor: '2F', minX: 0.05, maxX: 4.95, minZ: 2.25, maxZ: 8.75 },
      { id: '2f_landing_n', floor: '2F', minX: 4.85, maxX: 7.25, minZ: 7.45, maxZ: 8.75 },
      { id: '2f_landing_e', floor: '2F', minX: 6.06, maxX: 7.25, minZ: 2.25, maxZ: 7.45 },
      { id: '2f_landing_s', floor: '2F', minX: 4.85, maxX: 6.06, minZ: 2.25, maxZ: 3.55 },
    ];
    this.navGrid = new BuildingNavGrid({
      cellSize: 0.1,
      capsuleRadius: GAME_CONFIG.player.capsuleRadius * indoorScale,
      bounds: { minX: 0, maxX: 9.7, minZ: 0, maxZ: 10.9 },
      floorRects,
      staticColliders: this.getStaticCollidersForNav(),
      stairLink: {
        bottom: { x: this.stairParams.x, z: this.stairParams.z - this.stairParams.length * 0.5 - 0.18 },
        top: { x: this.stairParams.x, z: this.stairParams.z + this.stairParams.length * 0.5 + 0.35 },
        width: this.stairParams.width,
      },
      y1F: Y_1F,
      y2F: Y_2F,
    });

    if (this.navOverlayGroup) {
      this.root.remove(this.navOverlayGroup);
      this.navOverlayGroup.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.InstancedMesh) {
          o.geometry.dispose();
          if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
          else o.material.dispose();
        }
      });
      this.navOverlayGroup = null;
    }
    if (this.showNavOverlay) {
      this.navOverlayGroup = this.navGrid.createDebugOverlayMesh(0.9);
      this.root.add(this.navOverlayGroup);
    }
    return this.navGrid;
  }

  public getNavGrid(): BuildingNavGrid {
    return this.navGrid ?? this.rebuildNavGrid();
  }

  public setNavOverlayVisible(visible: boolean, indoorScale = GAME_CONFIG.player.indoorPlayerScale): void {
    this.showNavOverlay = visible;
    if (visible) {
      const grid = this.rebuildNavGrid(indoorScale);
      if (!this.navOverlayGroup) {
        this.navOverlayGroup = grid.createDebugOverlayMesh(0.9);
        this.root.add(this.navOverlayGroup);
      }
      this.navOverlayGroup.visible = true;
    } else if (this.navOverlayGroup) {
      this.navOverlayGroup.visible = false;
    }
  }

  public isNavOverlayVisible(): boolean {
    return this.showNavOverlay;
  }

  public runLayoutAudit(indoorScale = GAME_CONFIG.player.indoorPlayerScale): NavAuditReport {
    const grid = this.rebuildNavGrid(indoorScale);
    return grid.auditLayout(
      { floor: '1F', x: 6.1, z: 1.0 },
      this.getRoomAuditDefs(),
      this.getDoorAuditDefs(),
      0.9,
      1.0
    );
  }

  public getColliders(): ColliderBox[] {
    const out: ColliderBox[] = [];
    for (let i = 0; i < this.colliders.length; i++) {
      if (this.colliders[i].enabled) out.push(this.colliders[i].box);
    }
    return out;
  }

  /** Walls and closed doors tall enough to block eye-to-eye creature line-of-sight. */
  public getSightBlockers(): ColliderBox[] {
    const out: ColliderBox[] = [];
    for (let i = 0; i < this.colliders.length; i++) {
      if (!this.colliders[i].enabled) continue;
      const b = this.colliders[i].box;
      if (b.maxY - b.minY >= 1.25) {
        out.push(b);
      }
    }
    return out;
  }

  /** Returns true when the point is unlit (torch off and no active room lamp nearby on same floor). */
  public isPointInDarkness(pos: THREE.Vector3, flashlightOn: boolean): boolean {
    if (flashlightOn) return false;
    for (let i = 0; i < this.roomLights.length; i++) {
      const a = this.roomLights[i];
      if (!a.isOn) continue;
      const sameFloor = Math.abs(a.pos.y - (pos.y + 1.4)) < 2.2;
      if (!sameFloor) continue;
      const d = Math.hypot(a.pos.x - pos.x, a.pos.z - pos.z);
      if (d <= 5.2) return false;
    }
    return true;
  }

  /** Lets a patrolling/searching creature push open a nearby closed interior door (making noise). */
  public openDoorNear(pos: { x: number; y: number; z: number }, radius: number): boolean {
    let best: AnimatedDoor | null = null;
    let bestDist = radius;
    for (let i = 0; i < this.doors.length; i++) {
      const d = this.doors[i];
      if (d.target >= 0.5) continue;
      if (d.id.startsWith('win_')) continue;
      const vDist = Math.abs(d.center.y - (pos.y + 0.9));
      if (vDist > 1.8) continue;
      const hDist = Math.hypot(d.center.x - pos.x, d.center.z - pos.z);
      if (hDist <= bestDist) {
        bestDist = hDist;
        best = d;
      }
    }
    if (!best) return false;
    best.target = 1;
    audioEngine.playSfx('creature_door', best.center, 0.85, GAME_CONFIG.noiseRadii.creatureDoor);
    return true;
  }

  public setRedAlert(alert01: number): void {
    this.redAlert01 = THREE.MathUtils.clamp(alert01, 0, 1);
  }

  public getCreaturePropWorldHooks(): CreaturePropWorldHooks {
    return {
      getMesses: (): CreatureMessItem[] => {
        const out: CreatureMessItem[] = this.propManager.getMessesForCreature();
        for (const d of this.doors) {
          if (d.id.startsWith('win_')) continue;
          if (d.target > 0.5) {
            out.push({
              id: d.id,
              kind: 'open_door',
              pos: { x: d.center.x, y: d.center.y, z: d.center.z },
              priority: 1.1,
            });
          }
        }
        return out;
      },
      tidyMessNear: (pos, radius) => {
        let tidied = this.propManager.tidyMessNearForCreature(pos, radius);
        for (const d of this.doors) {
          if (d.id.startsWith('win_') || d.target < 0.5) continue;
          const dist = Math.hypot(d.center.x - pos.x, d.center.z - pos.z);
          const dy = Math.abs(d.center.y - (pos.y + 0.9));
          if (dist <= radius && dy <= 1.8) {
            d.target = 0;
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
          if (d.id.startsWith('win_') || d.target < 0.5) continue;
          const dx = d.center.x - pos.x;
          const dz = d.center.z - pos.z;
          const dist = Math.hypot(dx, dz);
          const dy = Math.abs(d.center.y - (pos.y + 0.9));
          if (dy <= 1.8 && dist >= 0.65 && dist <= radius && dx * moveX + dz * moveZ <= 0.05) {
            d.target = 0;
            closedAny = true;
          }
        }
        return closedAny;
      },
      lockDoorBehind: (pos, prevPos, radius) => {
        let lockedAny = false;
        const moveX = pos.x - prevPos.x;
        const moveZ = pos.z - prevPos.z;
        for (const d of this.doors) {
          if (d.id.startsWith('win_')) continue;
          const dx = d.center.x - pos.x;
          const dz = d.center.z - pos.z;
          const dist = Math.hypot(dx, dz);
          const dy = Math.abs(d.center.y - (pos.y + 0.9));
          if (dy <= 1.8 && dist >= 0.7 && dist <= radius && dx * moveX + dz * moveZ <= 0.05) {
            if (!this.creatureBoltedDoors.has(d.id)) {
              d.target = 0;
              this.creatureBoltedDoors.add(d.id);
              lockedAny = true;
            }
          }
        }
        return lockedAny;
      },
    };
  }

  public consumeCollidersDirty(): boolean {
    const d = this.collidersDirty;
    this.collidersDirty = false;
    return d;
  }

  public setQuality(quality: QualityPreset): void {
    if (this.quality === quality) return;
    this.quality = quality;
    this.applyShadowFlags();
  }

  private applyShadowFlags(): void {
    const shadowsOn = this.quality !== 'low';
    this.sunLight.castShadow = shadowsOn;
    if (this.dustPoints) {
      this.dustPoints.visible = GAME_CONFIG.qualityTiers[this.quality].windowDust;
    }
  }

  public setCutaway(enabled: boolean): void {
    this.cutaway = enabled;
    this.applyEditorFloorVisibility();
  }

  public isCutaway(): boolean {
    return this.cutaway;
  }

  public setTimeOfDay(phase: TimeOfDayPhase): void {
    this.timeOfDay = phase;
    this.nightMode = phase === 'night';

    if (phase === 'night') {
      this.scene.background = new THREE.Color('#152036');
      if (this.scene.fog instanceof THREE.Fog) this.scene.fog.color.set('#1b2944');
      this.hemiLight.intensity = GAME_CONFIG.lighting.indoorAmbientNight;
      this.hemiLight.color.set('#6d8bc4');
      this.hemiLight.groundColor.set('#2b2c38');
      this.sunLight.intensity = 0.16;
      this.sunLight.color.set('#7fa4e0');
      this.fillLight.intensity = 0.12;
      for (const m of this.shaftMats) {
        m.color.set('#7ca6f0');
        m.opacity = 0.18;
      }
      if (this.dustPoints && this.dustPoints.material instanceof THREE.PointsMaterial) {
        this.dustPoints.material.color.set('#a8c4f5');
        this.dustPoints.material.opacity = 0.3;
      }
    } else if (phase === 'dusk') {
      this.scene.background = new THREE.Color('#d97c54');
      if (this.scene.fog instanceof THREE.Fog) this.scene.fog.color.set('#e08e62');
      this.hemiLight.intensity = GAME_CONFIG.lighting.indoorAmbientDusk;
      this.hemiLight.color.set('#ffd0a6');
      this.hemiLight.groundColor.set('#6e4e44');
      this.sunLight.intensity = 0.42;
      this.sunLight.color.set('#ff9955');
      this.fillLight.intensity = 0.18;
      for (const m of this.shaftMats) {
        m.color.set('#ff9f58');
        m.opacity = 0.42;
      }
      if (this.dustPoints && this.dustPoints.material instanceof THREE.PointsMaterial) {
        this.dustPoints.material.color.set('#ffc594');
        this.dustPoints.material.opacity = 0.54;
      }
    } else {
      this.scene.background = new THREE.Color('#9ed0f5');
      if (this.scene.fog instanceof THREE.Fog) this.scene.fog.color.set('#c8e4f7');
      this.hemiLight.intensity = GAME_CONFIG.lighting.indoorAmbientDay;
      this.hemiLight.color.set('#eef5ff');
      this.hemiLight.groundColor.set('#b8a58e');
      this.sunLight.intensity = 0.58;
      this.sunLight.color.set('#fff2d4');
      this.fillLight.intensity = 0.22;
      for (const m of this.shaftMats) {
        m.color.set('#fff1cc');
        m.opacity = 0.34;
      }
      if (this.dustPoints && this.dustPoints.material instanceof THREE.PointsMaterial) {
        this.dustPoints.material.color.set('#fff5d8');
        this.dustPoints.material.opacity = 0.52;
      }
    }

    for (const anchor of this.roomLights) {
      this.syncRoomLightVisuals(anchor);
    }
  }

  public setNightMode(night: boolean): void {
    this.setTimeOfDay(night ? 'night' : 'day');
  }

  public isNightMode(): boolean {
    return this.nightMode;
  }

  public setCollectedNoteIds(collectedIds: Set<string>): void {
    this.loreNotes.setCollectedIds(collectedIds);
  }

  public getInteractables(
    onExitHouse?: (exitVia?: 'front' | 'back') => void,
    onPartPickup?: (partId: string, partLabel: string) => void,
    onSwitchToggled?: (switchId: string) => void,
    onCollectNote?: (noteId: string) => string | void
  ): Interactable[] {
    const out: Interactable[] = [];
    const range = GAME_CONFIG.interaction.indoorMaxRange;

    // 0. Collectible Gadget Parts inside open hiding drawers (highest priority!)
    for (const dr of this.hidingDrawers) {
      dr.drawerGroup.updateMatrixWorld(true);
      dr.partGroup.getWorldPosition(dr.partWorldPos);
      dr.drawerGroup.getWorldPosition(dr.worldCenter);

      if (!dr.collected && dr.current > 0.45) {
        out.push({
          id: dr.partId,
          label: `${NAMES.prompts.pickupPart} ${dr.partLabel}`,
          range: Math.max(range, 2.2),
          position: dr.partWorldPos,
          targetObject: dr.partGroup,
          onInteract: () => {
            dr.collected = true;
            dr.partGroup.visible = false;
            audioEngine.playSfx('part_pickup', dr.partWorldPos, 0.95);
            onPartPickup?.(dr.partId, dr.partLabel);
            return `Collected ${dr.partLabel}!`;
          },
        });
      }

      const isOpen = dr.target > 0.5;
      const lockedByPuzzle =
        dr.id === 'drawer_sideboard_part' && !this.propManager.isUnlocked('drawer_sideboard_part');
      const drawerLabel = lockedByPuzzle
        ? this.propManager.hasKey('small_brass_key')
          ? `Unlock ${dr.label} (Small Brass Key)`
          : `Unlock ${dr.label} (Locked)`
        : isOpen
          ? `${NAMES.prompts.closeDrawer}: ${dr.label}`
          : `${NAMES.prompts.openDrawer}: ${dr.label}`;

      out.push({
        id: dr.id,
        label: drawerLabel,
        range: Math.max(range, 2.15),
        position: dr.worldCenter,
        targetObject: dr.drawerGroup,
        onInteract: () => {
          if (lockedByPuzzle) {
            if (this.propManager.hasKey('small_brass_key')) {
              this.propManager.unlockProp('drawer_sideboard_part');
              dr.target = 1;
              audioEngine.playSfx('unlock_click', dr.worldCenter, 0.9, GAME_CONFIG.noiseRadii.gentle);
              return 'Unlocked Sideboard Drawer with the Small Brass Key!';
            }
            audioEngine.playSfx('door_locked', dr.worldCenter, 0.88, GAME_CONFIG.noiseRadii.gentle);
            return 'Locked — needs a Small Brass Key (check the Kitchen upper cabinets!).';
          }
          dr.target = dr.target < 0.5 ? 1 : 0;
          audioEngine.playSfx('drawer_slide', dr.worldCenter, 0.85, GAME_CONFIG.noiseRadii.drawerSlide);
          return `${dr.target > 0.5 ? 'Opened' : 'Closed'} ${dr.label}.`;
        },
      });
    }

    // 1. Wall Light Switches
    for (const sw of this.wallSwitches) {
      const anchor = this.roomLights.find((r) => r.id === sw.lampId);
      const isOn = anchor?.isOn ?? true;
      out.push({
        id: sw.id,
        label: isOn ? `Turn Off ${sw.label.replace(' Switch', '')}` : `Turn On ${sw.label.replace(' Switch', '')}`,
        range,
        position: sw.worldPos,
        targetObject: sw.plateObj,
        onInteract: () => {
          const nextOn = this.toggleRoomLight(sw.lampId);
          onSwitchToggled?.(sw.id);
          return `${sw.label}: ${nextOn ? 'ON' : 'OFF'}`;
        },
      });
    }

    // 2. Doors (sliding / hinge with noise & sound!)
    for (const d of this.doors) {
      const isOpen = d.target > 0.5;
      out.push({
        id: d.id,
        label: isOpen ? (d.promptClose ?? `Close ${d.label}`) : (d.promptOpen ?? `Open ${d.label}`),
        range: d.autoRadius === 0 ? Math.max(range, 2.2) : range,
        position: d.center,
        targetObject: d.object,
        onInteract: () => {
          d.target = d.target < 0.5 ? 1 : 0;
          const isHinge = d.kind === 'swing';
          const isSlam = this.lastPlayerSprinting && !d.id.startsWith('win_');
          audioEngine.playSfx(
            isHinge ? 'door_hinge' : 'door_slide',
            d.center,
            isSlam ? 1.18 : 0.88,
            isSlam
              ? GAME_CONFIG.noiseRadii.slam
              : isHinge
                ? GAME_CONFIG.noiseRadii.hingeDoor
                : GAME_CONFIG.noiseRadii.slidingDoor
          );
          if (isSlam) {
            return `Slammed ${d.label}!`;
          }
          return `${d.target > 0.5 ? 'Opened' : 'Closed'} ${d.label}.`;
        },
      });
    }

    // 3. Custom interactables (front/back exit doors, Time Machine desk drawer)
    for (const item of this.customInteractables) {
      const rec =
        item.id === 'nobita_exit_door'
          ? this.editableItems.get('front_exit_door')
          : item.id === 'nobita_back_exit_door'
            ? this.editableItems.get('rear_exit_door')
            : item.id === 'nobita_time_machine'
              ? this.editableItems.get('nobita_desk')
              : undefined;
      out.push({
        id: item.id,
        label: item.prompt,
        range: Math.max(range, item.radius),
        position: item.worldPos,
        targetObject: rec?.group,
        action: item.action,
        onInteract: () => {
          if (item.action === 'exitHouse') {
            audioEngine.playSfx('door_hinge', item.worldPos, 0.85, GAME_CONFIG.noiseRadii.hingeDoor);
            onExitHouse?.(item.id === 'nobita_back_exit_door' ? 'back' : 'front');
            return item.message;
          }
          audioEngine.playSfx('door_slide', item.worldPos, 0.72, GAME_CONFIG.noiseRadii.slidingDoor * 0.7);
          return item.onTrigger ? item.onTrigger() : item.message;
        },
      });
    }

    // 4. Task 2C Prop Library interactables (hinges, slides, toggles, knockables, searchables, hiding spots)
    this.propManager.collectInteractables(out);

    // 5. Task 4 Collectible Lore Notes (6 notes hidden in House 1)
    this.loreNotes.appendInteractables(out, onCollectNote);

    return out;
  }

  public applyPropSaveState(state: {
    propStates?: Record<string, boolean>;
    unlockedProps?: Record<string, boolean>;
    hasSmallKey?: boolean;
  }): void {
    this.propManager.applySavedState(state.propStates, state.unlockedProps, state.hasSmallKey);
    if (this.keyMesh2C) {
      this.keyMesh2C.visible = !state.hasSmallKey;
    }
  }

  public exportPropSaveState(): {
    propStates: Record<string, boolean>;
    unlockedProps: Record<string, boolean>;
    hasSmallKey: boolean;
  } {
    return this.propManager.exportSavedState();
  }

  public getInteractableSummary(): InteractableSummary {
    const extraRoomCounts: Record<string, number> = {
      'Doors & Windows': this.doors.length,
      'Wall Light Switches': this.wallSwitches.length,
      'Part Drawers & Exits': this.hidingDrawers.length + this.customInteractables.length,
    };
    return this.propManager.getRoomInteractableSummary(extraRoomCounts);
  }

  public knockEverything(): number {
    return this.propManager.knockEverything();
  }

  public findNearestInteractable(playerPos: THREE.Vector3): NobitaInteractable | null {
    let best: NobitaInteractable | null = null;
    let bestDist = Infinity;

    for (const sw of this.wallSwitches) {
      const hDist = Math.hypot(playerPos.x - sw.worldPos.x, playerPos.z - sw.worldPos.z);
      const vDist = Math.abs(playerPos.y + 1.0 - sw.worldPos.y);
      if (hDist <= 1.85 && vDist <= 1.4 && hDist < bestDist) {
        bestDist = hDist;
        const anchor = this.roomLights.find((r) => r.id === sw.lampId);
        const isOn = anchor?.isOn ?? true;
        best = {
          id: sw.id,
          prompt: isOn ? `Turn Off ${sw.label.replace(' Switch', '')}` : `Turn On ${sw.label.replace(' Switch', '')}`,
          message: '',
          worldPos: sw.worldPos,
          radius: 1.85,
          action: 'custom',
          onTrigger: () => {
            const nextOn = this.toggleRoomLight(sw.lampId);
            return `${sw.label}: ${nextOn ? 'ON' : 'OFF'}`;
          },
        };
      }
    }

    for (const item of this.customInteractables) {
      const hDist = Math.hypot(playerPos.x - item.worldPos.x, playerPos.z - item.worldPos.z);
      const vDist = Math.abs(playerPos.y + 0.8 - item.worldPos.y);
      if (hDist <= item.radius && vDist <= 1.8 && hDist < bestDist) {
        bestDist = hDist;
        best = item;
      }
    }

    for (const d of this.doors) {
      const hDist = Math.hypot(playerPos.x - d.center.x, playerPos.z - d.center.z);
      const vDist = Math.abs(playerPos.y + 0.8 - d.center.y);
      const reach = d.autoRadius === 0 ? 2.2 : 2.0;
      if (hDist <= reach && vDist <= 1.8 && hDist < bestDist) {
        bestDist = hDist;
        const isOpen = d.target > 0.5;
        best = {
          id: d.id,
          prompt: isOpen ? (d.promptClose ?? `Close ${d.label}`) : (d.promptOpen ?? `Open ${d.label}`),
          message: '',
          worldPos: d.center,
          radius: reach,
          action: 'custom',
          onTrigger: () => {
            d.target = d.target < 0.5 ? 1 : 0;
            const isHinge = d.kind === 'swing';
            audioEngine.playSfx(
              isHinge ? 'door_hinge' : 'door_slide',
              d.center,
              0.88,
              isHinge ? GAME_CONFIG.noiseRadii.hingeDoor : GAME_CONFIG.noiseRadii.slidingDoor
            );
            return `${d.target > 0.5 ? 'Opened' : 'Closed'} ${d.label}.`;
          },
        };
      }
    }

    return best;
  }

  public update(
    dt: number,
    elapsed: number,
    focusPos: THREE.Vector3,
    playerSprinting = false,
    camera?: THREE.Camera
  ): void {
    this.lastPlayerSprinting = playerSprinting;
    this.propManager.update(dt, elapsed, focusPos, playerSprinting, camera, this.root);
    this.loreNotes.update(elapsed);
    const doorSpeed = 1 / 0.34;
    for (let i = 0; i < this.doors.length; i++) {
      const d = this.doors[i];
      if (d.autoRadius > 0) {
        const hDist = Math.hypot(focusPos.x - d.center.x, focusPos.z - d.center.z);
        const vDist = Math.abs(focusPos.y + 0.8 - d.center.y);
        const prevTarget = d.target;
        if (hDist <= d.autoRadius && vDist <= 1.8) d.target = 1;
        else if (hDist > d.autoRadius + 1.3 && d.target === 1) d.target = 0;
        if (d.target !== prevTarget) {
          const isHinge = d.kind === 'swing';
          audioEngine.playSfx(
            isHinge ? 'door_hinge' : 'door_slide',
            d.center,
            0.72,
            isHinge ? GAME_CONFIG.noiseRadii.hingeDoor : GAME_CONFIG.noiseRadii.slidingDoor
          );
        }
      }
      if (Math.abs(d.current - d.target) > 0.001) {
        const step = doorSpeed * dt;
        d.current = d.current < d.target ? Math.min(d.target, d.current + step) : Math.max(d.target, d.current - step);
        const eased = d.current * d.current * (3 - 2 * d.current);
        const val = THREE.MathUtils.lerp(d.closedValue, d.openValue, eased);
        if (d.kind === 'swing') d.object.rotation.y = val;
        else if (d.kind === 'slideX') d.object.position.x = val;
        else d.object.position.z = val;

        if (d.colliderIdx !== undefined) {
          const shouldCollide = d.current < 0.45;
          if (this.colliders[d.colliderIdx].enabled !== shouldCollide) {
            this.colliders[d.colliderIdx].enabled = shouldCollide;
            this.collidersDirty = true;
          }
        }
      }
    }

    // Time Machine drawer & swirling portal
    if (this.timeMachineDrawer && this.timeMachinePortal) {
      const tmTarget = this.timeMachineOpen ? 1 : 0;
      if (Math.abs(this.timeMachineLerp - tmTarget) > 0.001) {
        this.timeMachineLerp = THREE.MathUtils.lerp(this.timeMachineLerp, tmTarget, Math.min(1, dt * 8));
        this.timeMachineDrawer.position.z = 0.04 + this.timeMachineLerp * 0.34;
        this.timeMachinePortal.visible = this.timeMachineLerp > 0.15;
      }
      if (this.timeMachinePortal.visible) this.timeMachinePortal.rotation.z = elapsed * 2.8;
    }

    // Animated hiding drawers & subtle glowing gadget parts
    const drawerSpeed = 1 / 0.28;
    for (let i = 0; i < this.hidingDrawers.length; i++) {
      const dr = this.hidingDrawers[i];
      if (Math.abs(dr.current - dr.target) > 0.001) {
        const step = drawerSpeed * dt;
        dr.current =
          dr.current < dr.target ? Math.min(dr.target, dr.current + step) : Math.max(dr.target, dr.current - step);
        const eased = dr.current * dr.current * (3 - 2 * dr.current);
        const val = THREE.MathUtils.lerp(dr.closedOffset, dr.openOffset, eased);
        if (dr.axis === 'x') dr.drawerGroup.position.x = val;
        else dr.drawerGroup.position.z = val;
      }
      if (!dr.collected && dr.partGroup.visible) {
        dr.partGroup.rotation.y = elapsed * 1.6 + i * 1.3;
        dr.partGlowMat.emissiveIntensity = 0.95 + Math.sin(elapsed * 3.8 + i) * 0.35;
      }
    }

    // Subtle sleeping mascot breathing
    if (this.doraemonGroup) {
      this.doraemonGroup.scale.set(1, 1 + Math.sin(elapsed * 2.2) * 0.025, 1);
    }

    // Gentle cloud drift outside the windows
    for (let i = 0; i < this.skyClouds.length; i++) {
      this.skyClouds[i].position.x += dt * 0.18;
      if (this.skyClouds[i].position.x > 34) this.skyClouds[i].position.x = -34;
    }

    // Floating dust particles in window sunbeams (High quality only)
    if (this.dustPoints && this.dustPoints.visible && this.dustVelocities) {
      const posAttr = this.dustPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const vel = this.dustVelocities;
      for (let i = 0; i < posAttr.count; i++) {
        const i3 = i * 3;
        arr[i3 + 0] += (vel[i3 + 0] + Math.sin(elapsed * 0.7 + i) * 0.015) * dt;
        arr[i3 + 1] += vel[i3 + 1] * dt;
        arr[i3 + 2] += (vel[i3 + 2] + Math.cos(elapsed * 0.6 + i) * 0.015) * dt;
        // Wrap vertical drift gently within room height
        const floorBase = arr[i3 + 1] > Y_2F - 0.1 ? Y_2F + 0.35 : Y_1F + 0.35;
        if (arr[i3 + 1] > floorBase + 2.25) {
          arr[i3 + 1] = floorBase;
        }
      }
      posAttr.needsUpdate = true;
    }

    // Assign up to maxPointLights (Low=2, Med=3, High=4) real PointLights to the nearest ON rooms
    const maxBudget = Math.min(
      this.pointLights.length,
      GAME_CONFIG.qualityTiers[this.quality].maxPointLights
    );
    const rankedOn = this.roomLights
      .filter((a) => a.isOn)
      .map((a) => ({ a, d2: a.pos.distanceToSquared(focusPos) }))
      .sort((p, q) => p.d2 - q.d2);

    let activeCount = 0;
    const litSet = new Set<RoomLightAnchor>();
    for (let i = 0; i < this.pointLights.length; i++) {
      const pl = this.pointLights[i];
      if (i < maxBudget && i < rankedOn.length) {
        const anchor = rankedOn[i].a;
        pl.position.copy(anchor.pos);
        const baseInt =
          this.timeOfDay === 'night'
            ? anchor.nightIntensity
            : this.timeOfDay === 'dusk'
              ? (anchor.dayIntensity + anchor.nightIntensity) * 0.55
              : anchor.dayIntensity;
        if (this.redAlert01 > 0.02) {
          pl.color.setHex(anchor.color).lerp(new THREE.Color('#ff1c2c'), Math.min(0.92, this.redAlert01));
          pl.intensity = baseInt * (1 + this.redAlert01 * 0.65);
        } else {
          pl.color.setHex(anchor.color);
          pl.intensity = baseInt;
        }
        pl.distance = anchor.distance;
        litSet.add(anchor);
        activeCount++;
      } else {
        pl.intensity = 0;
      }
    }
    this.activePointLightCount = activeCount;

    // Rooms beyond the real-light cap stay softly illuminated via emissive shade + radial floor light-pool decal
    for (let i = 0; i < this.roomLights.length; i++) {
      const a = this.roomLights[i];
      if (!a.isOn) {
        a.poolMat.opacity = 0;
      } else {
        const basePool = this.timeOfDay === 'night' ? 0.52 : 0.34;
        a.poolMat.opacity = litSet.has(a) ? basePool : Math.min(0.72, basePool + 0.18);
      }
    }
  }

  public getInteriorPreviewPose(preset: 'ref3' | 'ref4' | 'ref5' | 'ref6' | 'ref7'): NobitaPreviewPose {
    switch (preset) {
      case 'ref3':
        return {
          id: 'ref3',
          label: 'REF3 · Cutaway Dollhouse',
          position: new THREE.Vector3(-8.5, 13.5, -7.5),
          lookAt: new THREE.Vector3(5.2, 2.2, 5.4),
          fov: 40,
          isInterior: true,
          requiresCutaway: true,
        };
      case 'ref4':
        return {
          id: 'ref4',
          label: "REF4 · Nobita's Room (Desk & Window)",
          position: new THREE.Vector3(2.8, Y_2F + 1.45, 6.9),
          lookAt: new THREE.Vector3(2.6, Y_2F + 1.25, 2.2),
          fov: 56,
          isInterior: true,
          requiresCutaway: false,
        };
      case 'ref5':
        return {
          id: 'ref5',
          label: "REF5 · Nobita's Room (Oshiire & Bookshelf)",
          position: new THREE.Vector3(2.4, Y_2F + 1.45, 3.3),
          lookAt: new THREE.Vector3(2.8, Y_2F + 1.15, 6.8),
          fov: 56,
          isInterior: true,
          requiresCutaway: false,
        };
      case 'ref6':
        return {
          id: 'ref6',
          label: 'REF6 · 1F Tatami Living & Engawa',
          position: new THREE.Vector3(4.2, Y_1F + 1.4, 4.4),
          lookAt: new THREE.Vector3(1.4, Y_1F + 0.9, 6.1),
          fov: 56,
          isInterior: true,
          requiresCutaway: false,
        };
      case 'ref7':
        return {
          id: 'ref7',
          label: 'REF7 · 1F Western Parlor & Kitchen',
          position: new THREE.Vector3(4.3, Y_1F + 1.4, 3.1),
          lookAt: new THREE.Vector3(1.8, Y_1F + 0.9, 1.4),
          fov: 56,
          isInterior: true,
          requiresCutaway: false,
        };
    }
  }

  public dispose(): void {
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh || obj instanceof THREE.Points) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });
    this.loreNotes.dispose();
    this.clearGlassMat.dispose();
    this.frostedGlassMat.dispose();
    this.radialPoolTex?.dispose();
    this.shaftGradTex?.dispose();
    this.tex.dispose();
  }
}
