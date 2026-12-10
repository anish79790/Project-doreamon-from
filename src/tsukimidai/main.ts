import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  LANDMARK_LABELS,
  LANDMARKS,
  PALETTE,
  REFERENCE_CAMERA,
} from './config';
import { MaterialLibrary } from './materials';
import { buildTsukimidaiWorld } from './world';
import { SpatialHashGrid, isInShallowRiverWade } from './collision';
import {
  EditorSnapshot,
  MinimapLiveData,
} from './editor/types';
import { loadSavedLayout } from './editor/defaultLayout';
import { MapEditorController, MarqueeRect } from './editor/editorController';
import { soundFx } from './editor/sound';
import { NobitaViewPreset } from './nobitaHouse/nobitaHouseSystem';
import {
  NobitaInteriorScene,
  SwitchValidationResult,
} from './nobitaHouse/nobitaInteriorScene';
import {
  GardenHouseInteriorScene,
  House2ExitKind,
} from './gardenHouse/gardenHouseInteriorScene';
import { InteriorEditorSnapshot } from './nobitaHouse/interiorEditorTypes';
import { InteriorEditorController } from './nobitaHouse/interiorEditorController';
import {
  CreatureArchetypeId,
  DifficultyLevel,
  GAME_CONFIG,
  HOUSES,
  INDOOR_PLAYER_SCALE,
  SurfaceTag,
  TimeOfDayPhase,
  TorchMode,
} from '../config/gameConfig';
import { NAMES } from '../config/names';
import { gameEventBus } from '../systems/eventBus';
import { audioEngine, AudioBusLevels, MusicThreatLayer } from '../systems/audioEngine';
import {
  findLookedAtInteractable,
  Interactable,
  InteractableFeedbackHelper,
} from '../systems/interactable';
import { NoiseRingVisualizer } from '../systems/noiseRingVisualizer';
import { LightweightPostProcessor } from '../systems/postProcess';
import { GameLoopManager, GameLoopSnapshot } from '../systems/gameLoopManager';
import { Creature, CreatureState, OutdoorStreetGraph, segmentIntersectsAABB } from '../systems/creature';
import {
  CreatureArchetypeFrameEffect,
  FINALE_PAIR_SPEC,
} from '../systems/creatureBehaviors';
import { SecurityAlertSnapshot, SecurityCameraSystem } from '../systems/securityCameraSystem';
import type { LayoutAuditReport } from '../systems/navGrid';
import type { ColliderBox } from './config';
import {
  CarryStateSnapshot,
  HidingStateSnapshot,
  InteractableSummary,
  PropInteractionManager,
} from '../systems/propInteractionSystem';
import { getUrayamaHillSlope, isOnUrayamaStairs, isOnUrayamaTrail } from './landmarks/urayamaHill';
import type { DialogueLine } from '../components/DialogueBox';
import { CutsceneEngine } from '../story/cutsceneEngine';
import type { CutsceneId, CutsceneSnapshot, LightOverrideCue } from '../story/cutsceneTypes';
import {
  ChapterCardState,
  JournalSnapshot,
  StoryManager,
  StoryTriggerName,
} from '../story/storyManager';
import {
  ALL_LORE_NOTES,
  formatLoreNote,
  HOUSE1_LORE_NOTES,
  HOUSE2_LORE_NOTES,
  HOUSE3_LORE_NOTES,
  HOUSE4_LORE_NOTES,
} from '../story/loreNotes';
import { attractorManager } from '../systems/attractorSystem';
import { CornerStoreInteriorScene } from './cornerStore/cornerStoreInteriorScene';
import { MansionInteriorScene } from './mansion/mansionInteriorScene';

export type CameraMode = 'firstPerson' | 'thirdPerson' | 'freeFly' | 'referenceIso' | 'nobitaPreview';
export type QualityPreset = 'low' | 'medium' | 'high';
export type AppPhase = 'startMenu' | 'playing' | 'paused' | 'editing' | 'editingInterior';
export type CrouchMode = 'toggle' | 'hold';

export interface ControllerSettings {
  quality: QualityPreset;
  sensitivity: number; // 0.2 .. 2.5 (default 1.0)
  fov: number; // 65 .. 100 (default 75)
  masterVolume: number; // 0 .. 1
  sfxVolume: number; // 0 .. 1
  ambienceVolume: number; // 0 .. 1
  musicVolume: number; // 0 .. 1
  crouchMode: CrouchMode;
  torchMode: TorchMode;
  invertY: boolean;
  joystickSize: number; // 96 .. 156 px (default 120)
  headBob: boolean;
  haptics: boolean;
}

export const DEFAULT_SETTINGS: ControllerSettings = {
  quality: 'high',
  sensitivity: 1.0,
  fov: GAME_CONFIG.camera.defaultOutdoorFov,
  masterVolume: GAME_CONFIG.audio.defaultMaster,
  sfxVolume: GAME_CONFIG.audio.defaultSfx,
  ambienceVolume: GAME_CONFIG.audio.defaultAmbience,
  musicVolume: GAME_CONFIG.audio.defaultMusic,
  crouchMode: 'toggle',
  torchMode: 'toggle',
  invertY: false,
  joystickSize: 120,
  headBob: true,
  haptics: true,
};

export interface ProjectedLabel {
  id: string;
  keyNum: number;
  name: string;
  jpName: string;
  color: string;
  x: number;
  y: number;
  visible: boolean;
}

export interface ProjectedCreatureDebugLabel {
  id: string;
  label: string;
  archetypeId: CreatureArchetypeId;
  behaviorLabel: string;
  statusNote: string;
  visionConeDeg: number;
  visionRangeM: number;
  hearingMult: number;
  state: string;
  alertPct: number;
  canSeePlayer: boolean;
  x: number;
  y: number;
  visible: boolean;
}

export interface HudSnapshot {
  appPhase: AppPhase;
  playTestingFromEditor: boolean;
  cameraMode: CameraMode;
  playerX: number;
  playerY: number;
  playerZ: number;
  playerYaw: number;
  compassDeg: number; // 0 = North (-Z), 90 = East (+X), 180 = South (+Z), 270 = West (-X)
  speed: number;
  isSprinting: boolean;
  isCrouching: boolean;
  stamina01: number;
  flashlightOn: boolean;
  timeOfDay: TimeOfDayPhase;
  isWading: boolean;
  pointerLocked: boolean;
  showLabels: boolean;
  showMinimap: boolean;
  showRefOverlay: boolean;
  nearestLandmark: string;
  interactPrompt: string | null;
  interactTargetLabel: string | null;
  interactToast: string | null;
  tutorialToast: string | null;
  dialogueLines: DialogueLine[] | null;
  switchReport: SwitchValidationResult[] | null;
  layoutAuditReport: LayoutAuditReport | null;
  showWalkableGrid: boolean;
  indoorPlayerScale: number;
  climbTimerRunning: boolean;
  climbTimerSec: number;
  climbTimerBestSec: number | null;
  climbTimerDone: boolean;
  gameLoop: GameLoopSnapshot;
  waypointBearingDeg: number;
  waypointDistanceM: number;
  nobitaCutaway: boolean;
  nobitaNight: boolean;
  nobitaPreview: NobitaViewPreset | null;
  insideNobitaHouse: boolean;
  insideGardenHouse: boolean;
  insideCornerStore: boolean;
  insideMansion: boolean;
  activeHouseId: 'house1' | 'house2_garden' | 'house3_store' | 'house4_mansion' | null;
  house2PowerOut: boolean;
  compareRefS1: boolean;
  compareRefH3: boolean;
  compareRefH4: boolean;
  radioCarried: boolean;
  radioOn: boolean;
  inWalkInFridge: boolean;
  cameraDetection01: number;
  securityAlarmSec: number;
  camerasDisabledSec: number;
  lasersDisabledSec: number;
  galleryLockedSec: number;
  symbolLockOpen: boolean;
  devSecurityOverlay: boolean;
  devCamerasDisabled: boolean;
  devLasersDisabled: boolean;
  devTestingMode: boolean;
  fps: number;
  activeLightCount: number;
  showNoiseRings: boolean;
  showInteractables: boolean;
  noiseMeter01: number;
  difficulty: DifficultyLevel;
  showAiDebug: boolean;
  nearestCreatureState: string | null;
  creatureDebugLabels: ProjectedCreatureDebugLabel[];
  devSpawnedCount: number;
  croonerBlur01: number;
  collectorRedAlert01: number;
  activeVocalMode: 'none' | 'hostess_hum' | 'crooner_sing' | 'crooner_sleep_hum';
  hiding: HidingStateSnapshot;
  carry: CarryStateSnapshot;
  hasSmallKey: boolean;
  ownedKeys: string[];
  activeSafeLock: { id: string; title: string; targetCode: string } | null;
  interactHold01: number;
  interactHoldLabel: string | null;
  interactableSummary: InteractableSummary | null;
  audioBuses: AudioBusLevels;
  labels: ProjectedLabel[];
  cutscene: CutsceneSnapshot;
  chapterCard: ChapterCardState | null;
  journal: JournalSnapshot;
  torchUnlocked: boolean;
  notesListReport: Array<{
    id: string;
    index: number;
    title: string;
    roomLabel: string;
    collected: boolean;
  }> | null;
}

interface InteractableSpot {
  id: string;
  x: number;
  z: number;
  radius: number;
  prompt: string;
  message: string;
}

const INTERACTABLES: InteractableSpot[] = [
  {
    id: 'empty_pipes',
    x: -3.8,
    z: -3.2,
    radius: 4.0,
    prompt: 'Inspect Concrete Pipes',
    message: 'The three Empty Lot pipes! Careful — Gian might hold a recital here soon.',
  },
  {
    id: 'kaminari_window',
    x: 9.0,
    z: -0.3,
    radius: 3.6,
    prompt: "Check Kaminari's Window",
    message: "Kaminari-san's prized window is intact... better not play baseball nearby!",
  },
  {
    id: 'goda_store',
    x: 29.8,
    z: 31.2,
    radius: 4.4,
    prompt: 'Browse Goda Store',
    message: 'Fresh produce crates outside Goda Store! Gian is supposed to be watching the shop.',
  },
  {
    id: 'suneo_pond',
    x: 62.3,
    z: 18.0,
    radius: 5.0,
    prompt: 'Watch Koi Pond',
    message: "Suneo's fancy garden koi are swimming lazily around the stone lanterns.",
  },
  {
    id: 'shizuka_garden',
    x: -0.5,
    z: -15.5,
    radius: 4.0,
    prompt: "Admire Shizuka's Flowers",
    message: "Shizuka's roses and cherry blossoms smell wonderful in the morning breeze.",
  },
  {
    id: 'urayama_shrine',
    x: GAME_CONFIG.hub.shrineCenter.x,
    z: GAME_CONFIG.hub.shrineCenter.z,
    radius: 5.0,
    prompt: 'Pray at Urayama Shrine',
    message: 'You clap twice at Urayama Shrine — Tsukimidai stretches out below the 8 m ridge!',
  },
  {
    id: 'school_gate',
    x: 49.5,
    z: -14.5,
    radius: 4.2,
    prompt: 'Check School Gate',
    message: "Tsukimidai Elementary School — clock tower says 8:20, don't be late!",
  },
  {
    id: 'vending_goda',
    x: 35.2,
    z: 31.2,
    radius: 3.0,
    prompt: 'Use Vending Machine',
    message: 'Clunk! You grab a chilled melon soda from the red vending machine.',
  },
  {
    id: 'station',
    x: -31.5,
    z: -28.0,
    radius: 4.6,
    prompt: 'Check Train Schedule',
    message: 'Tsukimidai Station — Local Tokyo commuter trains arrive every few seconds.',
  },
];

// Physics & Camera constants sourced from GAME_CONFIG (single source of truth)
const TP_DESIRED_DIST = 4.2;
const TP_SHOULDER_OFFSET = 0.55;
const TP_TARGET_HEIGHT = 1.3;

const FP_PITCH_LIMIT = THREE.MathUtils.degToRad(82);
const TP_PITCH_MIN = THREE.MathUtils.degToRad(-62);
const TP_PITCH_MAX = THREE.MathUtils.degToRad(32);

function getOutdoorSurfaceAt(x: number, z: number): SurfaceTag {
  // Bridges over the river (z ~ 39..49)
  if (z >= 38 && z <= 50 && (Math.abs(x - 0) < 4.5 || Math.abs(x - 22) < 4.5 || Math.abs(x - 44) < 4.5)) {
    return 'wood';
  }
  // Urayama mountain stone stairs -> crisp stone stair footsteps!
  if (z <= -32 && isOnUrayamaStairs(x, z)) {
    return 'stairs';
  }
  // Empty Lot / Park / Urayama Hill / River Grass Bank
  if (
    (x >= -10 && x <= 4 && z >= -10 && z <= 4) || // Empty lot
    z <= -32 || // Urayama hill woods
    z >= 37.5 || // Riverbank grass
    (x >= 56 && z >= 12 && z <= 26) // Suneo garden
  ) {
    return 'grass';
  }
  return 'concrete';
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return false;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    const isSoft = /SwiftShader|llvmpipe|Software|ANGLE.*Direct3D.*WARP/i.test(rendererStr);
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    return isSoft;
  } catch {
    return false;
  }
}

function buildCartoonCharacter(mats: MaterialLibrary): {
  root: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
} {
  const root = new THREE.Group();

  const skinMat = mats.toon('#ffd8b5', 'charSkin');
  const hairMat = mats.toon('#262220', 'charHair');
  const shirtMat = mats.toon('#f2c844', 'charShirt');
  const collarMat = mats.toon('#ffffff', 'charCollar');
  const shortsMat = mats.toon('#3b5578', 'charShorts');
  const shoeMat = mats.toon('#5d94d4', 'charShoe');

  const addOutlined = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number
  ) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    const out = new THREE.Mesh(geo, mats.outlineMaterial);
    out.scale.setScalar(1.06);
    mesh.add(out);
    parent.add(mesh);
    return mesh;
  };

  const legGeo = new THREE.BoxGeometry(0.14, 0.42, 0.16);
  const leftLeg = addOutlined(legGeo, skinMat, root, -0.11, 0.24, 0);
  const rightLeg = addOutlined(legGeo, skinMat, root, 0.11, 0.24, 0);

  const shoeGeo = new THREE.BoxGeometry(0.16, 0.12, 0.24);
  const shoeL = new THREE.Mesh(shoeGeo, shoeMat);
  shoeL.position.set(0, -0.18, 0.04);
  leftLeg.add(shoeL);
  const shoeR = new THREE.Mesh(shoeGeo, shoeMat);
  shoeR.position.set(0, -0.18, 0.04);
  rightLeg.add(shoeR);

  addOutlined(new THREE.BoxGeometry(0.38, 0.22, 0.24), shortsMat, root, 0, 0.5, 0);
  addOutlined(new THREE.BoxGeometry(0.4, 0.36, 0.25), shirtMat, root, 0, 0.76, 0);
  addOutlined(new THREE.BoxGeometry(0.28, 0.07, 0.26), collarMat, root, 0, 0.94, 0);

  const armGeo = new THREE.BoxGeometry(0.11, 0.34, 0.12);
  const leftArm = addOutlined(armGeo, shirtMat, root, -0.26, 0.76, 0);
  const rightArm = addOutlined(armGeo, shirtMat, root, 0.26, 0.76, 0);

  const head = addOutlined(new THREE.SphereGeometry(0.22, 14, 12), skinMat, root, 0, 1.14, 0);
  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.228, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hairMat
  );
  hair.position.set(0, 0.02, -0.02);
  head.add(hair);

  const eyeGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.03, 10);
  eyeGeo.rotateX(Math.PI / 2);
  const eyeMat = mats.toon('#ffffff', 'charEye');
  const pupilMat = mats.toon('#222222', 'charPupil');
  for (const sx of [-0.075, 0.075]) {
    const e = new THREE.Mesh(eyeGeo, eyeMat);
    e.position.set(sx, 0, 0.205);
    head.add(e);
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.024, 6, 6), pupilMat);
    p.position.set(sx, 0, 0.222);
    head.add(p);
  }

  return { root, leftLeg, rightLeg, leftArm, rightArm };
}

export class TsukimidaiEngine {
  private readonly container: HTMLElement;
  private readonly onHudUpdate: (snap: HudSnapshot) => void;
  private readonly onEditorUpdate: (snap: EditorSnapshot) => void;
  private readonly onInteriorEditorUpdate?: (snap: InteriorEditorSnapshot) => void;
  private readonly onMarqueeUpdate: (rect: MarqueeRect | null) => void;
  private readonly onMinimapUpdate: (data: MinimapLiveData) => void;
  private readonly isSoftwareGl: boolean;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly perspCam: THREE.PerspectiveCamera;
  private readonly orthoCam: THREE.OrthographicCamera;
  private readonly mats: MaterialLibrary;
  private readonly world: ReturnType<typeof buildTsukimidaiWorld>;
  private grid: SpatialHashGrid;
  private readonly character: ReturnType<typeof buildCartoonCharacter>;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly studioEnvMap: THREE.Texture;
  public readonly editor: MapEditorController;
  public readonly interiorEditor: InteriorEditorController;

  // Feel Pass + Core Loop Systems: Post-Processing, Flashlight, Noise Rings, Interactable Feedback, GameLoop
  private readonly postProcessor: LightweightPostProcessor;
  private readonly noiseRings = new NoiseRingVisualizer();
  private readonly interactHelper = new InteractableFeedbackHelper();
  private readonly flashlight: THREE.SpotLight;
  private readonly flashlightTarget = new THREE.Object3D();
  private flashlightAttachedScene: THREE.Scene | null = null;
  private flashlightOn = false;
  private flashlightFlickerTimer = 0;
  private readonly gameLoop: GameLoopManager;

  // Task 3: Creature AI, Noise Meter, Jump-Scare & Difficulty
  private difficulty: DifficultyLevel = GAME_CONFIG.difficulty.defaultLevel;
  private showAiDebug = false;
  private noiseMeter01 = 0;
  private noiseTarget01 = 0;
  private noisePeakHoldTimer = 0;
  private jumpScareShakeTimer = 0;
  private readonly jumpScareLookPos = new THREE.Vector3();
  private readonly streetGraph = new OutdoorStreetGraph();
  private readonly houseCreature: Creature;
  private readonly house2Creature: Creature;
  private readonly house3Creature: Creature;
  private readonly house4Creature: Creature;
  private readonly nightCreature: Creature;
  private devSpawnedCreatures: Array<{ creature: Creature; scene: THREE.Scene }> = [];
  private devSecurityCameras: {
    system: SecurityCameraSystem;
    scene: THREE.Scene;
    indoor: boolean;
  } | null = null;
  private devSpawnCounter = 0;
  private readonly unsubNoise: () => void;
  private cachedOutdoorSightBlockers: ColliderBox[] = [];
  private nearestCreatureDist = Infinity;
  private currentMusicThreat: MusicThreatLayer = 'calm';
  private currentLensWarp01 = 0;
  private activeStaminaDrainMult = 1.0;
  private activeScreenShake01 = 0;
  private currentBlur01 = 0;
  private currentRedAlert01 = 0;
  private activeVocalMode: 'none' | 'hostess_hum' | 'crooner_sing' | 'crooner_sleep_hum' = 'none';
  private activeVocalProx01 = 0;
  private lastRedAlertToastActive = false;
  private readonly tmpCreatureHead = new THREE.Vector3();
  private readonly tmpSightVec = new THREE.Vector3();

  // Task 4: Story Manager, In-Engine Cutscene Engine & Lore Notes
  private readonly storyManager: StoryManager;
  private readonly cutsceneEngine: CutsceneEngine;
  private cutsceneSpawnedTempInterior = false;
  private cutsceneSpawnedTempCorner = false;
  private cutsceneSpawnedTempMansion = false;
  private cutsceneHadOverrideLights = false;
  private lastCutsceneLightPhase: TimeOfDayPhase | null = null;
  private compareRefS1Active = false;
  private compareRefH3Active = false;
  private compareRefH4Active = false;
  private pendingDeferredDeliverySummary = false;
  private notesListReport: Array<{
    id: string;
    index: number;
    title: string;
    roomLabel: string;
    collected: boolean;
  }> | null = null;

  // App Phase & Pause state
  private appPhase: AppPhase = 'startMenu';
  private playTestingFromEditor = false;
  private externalPaused = false; // e.g., portrait rotate-phone overlay
  private orbitAngle = 0.65;
  private timeOfDay: TimeOfDayPhase = 'day';
  private tutorialToast: string | null = null;
  private tutorialToastTimer = 0;
  private dialogueLines: DialogueLine[] | null = null;
  private switchReport: SwitchValidationResult[] | null = null;
  private layoutAuditReport: LayoutAuditReport | null = null;
  private interactableSummary: InteractableSummary | null = null;
  private showWalkableGrid = false;
  private indoorPlayerScale: number = INDOOR_PLAYER_SCALE;
  private climbTimerRunning = false;
  private climbTimerSec = 0;
  private climbTimerBestSec: number | null = null;
  private climbTimerDone = false;
  private moveTutorialAccum = 0;
  private readonly tmpHideCamPos = new THREE.Vector3();

  // Settings & Mode state
  private settings: ControllerSettings = { ...DEFAULT_SETTINGS };
  private cameraMode: CameraMode = 'firstPerson';
  private lastPlayMode: 'firstPerson' | 'thirdPerson' = 'firstPerson';
  private showLabels = false;
  private showMinimap = true;
  private showRefOverlay = false;
  private nobitaPreview: NobitaViewPreset | null = null;
  private previewSpawnedTempInterior = false;
  private activeInterior: NobitaInteriorScene | null = null;
  private activeGardenInterior: GardenHouseInteriorScene | null = null;
  private activeCornerInterior: CornerStoreInteriorScene | null = null;
  private activeMansionInterior: MansionInteriorScene | null = null;
  private readonly outdoorHideManager = new PropInteractionManager();
  private pendingHouse2Entry: House2ExitKind | null = null;
  private pendingHouse3Entry: 'front' | 'side' | 'back' | null = null;
  private pendingHouse4Entry: 'front' | 'garage' | null = null;
  private activeSafeLock: { id: string; title: string; targetCode: string } | null = null;
  private symbolLockOpen = false;
  private devSecurityOverlay = false;
  private devCamerasDisabled = false;
  private devLasersDisabled = false;
  private devTestingMode = false;
  private lastSecuritySnapshot: SecurityAlertSnapshot | null = null;
  private interactHoldTargetId: string | null = null;
  private interactHoldSec = 0;
  private interactHoldDuration = 0;
  private interactHoldLabel: string | null = null;
  private touchInteractHolding = false;
  private interiorGrid: SpatialHashGrid | null = null;
  private loopRunning = false;
  private disposed = false;
  private rafId = 0;
  private lastTime = performance.now();
  private elapsed = 0;
  private hudTimer = 0;
  private smoothedFps = 60;

  // Velocity-based character physics state
  private playerPos = new THREE.Vector3(21.8, 0, -1.5);
  private velX = 0;
  private velY = 0;
  private velZ = 0;
  private playerYaw = Math.PI * 0.15;
  private grounded = true;
  private walkCycle = 0;
  private bobPhase = 0;
  private bobBlend = 0;
  private stepDistAccum = 0;
  private isSprinting = false;
  private isCrouching = false;
  private crouchHeld = false;
  private currentEyeHeight: number = GAME_CONFIG.player.eyeHeightStand;
  private landingDip = 0;
  private staminaSec: number = GAME_CONFIG.player.staminaMaxSec;
  private staminaDelayTimer = 0;
  private staminaExhausted = false;
  private isWading = false;
  private indoorFovBlend = 0;

  // Unified look orientation
  private lookYaw = -Math.PI * 0.55;
  private lookPitch = -0.04;
  private touchYawVel = 0;
  private touchPitchVel = 0;

  // Third-person smooth camera state
  private tpCurrentDist = TP_DESIRED_DIST;
  private currentFov = DEFAULT_SETTINGS.fov;

  // Active look-at interactable cache
  private activeLookTarget: Interactable | null = null;
  private lastHoveredInteractId: string | null = null;

  // Free fly state
  private flyPos = new THREE.Vector3(-25, 22, 26);

  // Reference Isometric pan/zoom state
  private isoTarget = new THREE.Vector3(...REFERENCE_CAMERA.lookAt);
  private isoFrustum = REFERENCE_CAMERA.frustumSize;

  // Desktop input + Pointer Lock state
  private readonly keys = new Set<string>();
  private pointerLocked = false;
  private mouseDragging = false;
  private lastMouseX = 0;
  private lastMouseY = 0;

  // Mobile dynamic joystick input
  private joyX = 0;
  private joyY = 0;
  private joyAutoSprint = false;

  // Interact feedback toast
  private interactToast: string | null = null;
  private interactToastTimer = 0;

  // Reusable scratch vectors
  private readonly tmpForward = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();
  private readonly tmpWishDir = new THREE.Vector3();
  private readonly tmpPivot = new THREE.Vector3();
  private readonly tmpShoulder = new THREE.Vector3();
  private readonly tmpRayDir = new THREE.Vector3();
  private readonly tmpCamDesired = new THREE.Vector3();
  private readonly tmpLookTarget = new THREE.Vector3();
  private readonly tmpProj = new THREE.Vector3();
  private readonly tmpEyePos = new THREE.Vector3();
  private readonly tmpWallRay = new THREE.Vector3();

  private pendingSync: WebGLSync | null = null;

  constructor(
    container: HTMLElement,
    callbacks: {
      onHudUpdate: (snap: HudSnapshot) => void;
      onEditorUpdate: (snap: EditorSnapshot) => void;
      onInteriorEditorUpdate?: (snap: InteriorEditorSnapshot) => void;
      onMarqueeUpdate: (rect: MarqueeRect | null) => void;
      onMinimapUpdate: (data: MinimapLiveData) => void;
    },
    initialSettings?: Partial<ControllerSettings>
  ) {
    this.container = container;
    this.onHudUpdate = callbacks.onHudUpdate;
    this.onEditorUpdate = callbacks.onEditorUpdate;
    this.onInteriorEditorUpdate = callbacks.onInteriorEditorUpdate;
    this.onMarqueeUpdate = callbacks.onMarqueeUpdate;
    this.onMinimapUpdate = callbacks.onMinimapUpdate;
    if (initialSettings) {
      this.settings = { ...DEFAULT_SETTINGS, ...initialSettings };
      this.currentFov = this.settings.fov;
    }
    soundFx.setVolume(this.settings.masterVolume);
    audioEngine.setBusVolumes({
      master: this.settings.masterVolume,
      sfx: this.settings.sfxVolume,
      ambience: this.settings.ambienceVolume,
      music: this.settings.musicVolume,
    });
    audioEngine.setQuality(this.settings.quality);
    this.isSoftwareGl = detectSoftwareWebGL();

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.86;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    // Procedural Studio IBL Environment (RoomEnvironment) kept subtle so metallic chrome & glass gleam without washing out daylight
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.studioEnvMap = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    // Scene + warm vertical morning haze fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(PALETTE.skyBottom);
    this.scene.fog = new THREE.Fog(PALETTE.fog, 140, 360);
    this.scene.environment = this.studioEnvMap;
    this.scene.environmentIntensity = 0.24;

    this.perspCam = new THREE.PerspectiveCamera(
      this.settings.fov,
      width / height,
      GAME_CONFIG.camera.nearPlane,
      GAME_CONFIG.camera.farPlaneHigh
    );
    const aspect = width / height;
    this.orthoCam = new THREE.OrthographicCamera(
      (-this.isoFrustum * aspect) / 2,
      (this.isoFrustum * aspect) / 2,
      this.isoFrustum / 2,
      -this.isoFrustum / 2,
      -260,
      680
    );
    this.updateOrthoCamera();

    // Balanced realistic medium Japanese anime daytime lighting (crisp sunlit highlights + natural shadow depth)
    this.hemiLight = new THREE.HemisphereLight(0xc0dffb, 0x9b866d, 0.46);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffeec8, 1.24);
    this.sunLight.position.set(84, 102, -52);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 310;
    const d = 112;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.04;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Handheld Flashlight SpotLight (28 deg, 14 m, soft edge, High-only shadows)
    const fl = GAME_CONFIG.lighting.flashlight;
    this.flashlight = new THREE.SpotLight(
      fl.color,
      0,
      fl.distance,
      THREE.MathUtils.degToRad(fl.angleDeg),
      fl.penumbra,
      fl.decay
    );
    this.flashlight.shadow.mapSize.set(512, 512);
    this.flashlight.shadow.camera.near = 0.2;
    this.flashlight.shadow.camera.far = fl.distance;
    this.flashlight.shadow.bias = -0.0008;
    this.flashlight.target = this.flashlightTarget;
    this.attachHelpersToScene(this.scene);

    // Lightweight single-pass Post-Processor (Medium/High only, bypassed on Low/SoftwareGL)
    this.postProcessor = new LightweightPostProcessor(this.renderer, width, height, this.isSoftwareGl);

    // Apply user-selected Quality Preset (never auto-downgraded!)
    this.applyQualityPreset(this.settings.quality);

    // Materials, Unified Registry World (loads saved layout from localStorage if present)
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.mats = new MaterialLibrary(maxAniso);
    const savedLayout = loadSavedLayout();
    this.world = buildTsukimidaiWorld(this.mats, savedLayout ?? undefined, this.settings.quality);
    this.scene.add(this.world.root);
    const allOutdoorColliders = this.world.getAllColliders();
    this.grid = new SpatialHashGrid(allOutdoorColliders, 6.0);
    this.cachedOutdoorSightBlockers = allOutdoorColliders.filter((b) => b.maxY - b.minY >= 1.5);

    // Character mesh
    this.character = buildCartoonCharacter(this.mats);
    this.character.root.position.copy(this.playerPos);
    this.character.root.rotation.y = this.playerYaw;
    this.character.root.visible = false;
    this.scene.add(this.character.root);

    // Task 3 Creatures: House 1 sleeping mascot (Tatami Living) + Outdoor Night street patroller
    const hSpawn = GAME_CONFIG.creature.house1Spawn;
    this.houseCreature = new Creature({
      id: 'house1_sleeper',
      label: NAMES.creatures.houseMascot,
      role: 'house_sleeper',
      indoor: true,
      spawnPos: { x: hSpawn.x, y: hSpawn.y, z: hSpawn.z },
      spawnYaw: hSpawn.yaw,
      initialState: 'Sleeping',
      streetGraph: this.streetGraph,
    });
    this.houseCreature.setQuality(this.settings.quality);
    this.houseCreature.setActive(false);

    // Task 6 Archetype applied to House 2: THE HOSTESS (neat, polite, "Tidy" behavior, hearing x0.9, sight x1.0, speed 3.4 m/s)
    const h2Spawn = GAME_CONFIG.creature.house2Spawn;
    const h2Mod = GAME_CONFIG.creature.house2Modifiers;
    const hostessSpec = GAME_CONFIG.creature.archetypes.hostess;
    this.house2Creature = new Creature({
      id: 'house2_sleeper',
      label: NAMES.archetypes.hostess,
      archetype: 'hostess',
      role: 'house_sleeper',
      indoor: true,
      spawnPos: { x: h2Spawn.x, y: h2Spawn.y, z: h2Spawn.z },
      spawnYaw: h2Spawn.yaw,
      initialState: 'Sleeping',
      streetGraph: this.streetGraph,
      hearingMult: hostessSpec.hearingMultiplier,
      searchTimeMult: h2Mod.searchTimeMultiplier,
      alertWakeThreshold: h2Mod.alertWakeThreshold,
    });
    this.house2Creature.setQuality(this.settings.quality);
    this.house2Creature.setActive(false);

    // Task 7 Archetype applied to House 3: THE CROONER (loud & boastful, "Sing" behavior, hearing x1.6 * 1.15, sight x0.5)
    const h3Spawn = GAME_CONFIG.creature.house3Spawn;
    const h3Mod = GAME_CONFIG.creature.house3Modifiers;
    const croonerSpec = GAME_CONFIG.creature.archetypes.crooner;
    this.house3Creature = new Creature({
      id: 'house3_sleeper',
      label: NAMES.archetypes.crooner,
      archetype: 'crooner',
      role: 'house_sleeper',
      indoor: true,
      spawnPos: { x: h3Spawn.x, y: h3Spawn.y, z: h3Spawn.z },
      spawnYaw: h3Spawn.yaw,
      initialState: 'Sleeping',
      streetGraph: this.streetGraph,
      hearingMult: croonerSpec.hearingMultiplier * h3Mod.hearingMultiplier,
      searchTimeMult: h3Mod.searchTimeMultiplier,
      alertWakeThreshold: h3Mod.alertWakeThreshold,
    });
    this.house3Creature.setQuality(this.settings.quality);
    this.house3Creature.setActive(false);

    // Task 8 Archetype applied to House 4: THE COLLECTOR (90 deg sight cone, 18 m * 1.2 = 21.6 m, alarm sprint)
    const h4Spawn = GAME_CONFIG.creature.house4Spawn;
    const h4Mod = GAME_CONFIG.creature.house4Modifiers;
    const collectorSpec = GAME_CONFIG.creature.archetypes.collector;
    this.house4Creature = new Creature({
      id: 'house4_sleeper',
      label: NAMES.archetypes.collector,
      archetype: 'collector',
      role: 'house_sleeper',
      indoor: true,
      spawnPos: { x: h4Spawn.x, y: h4Spawn.y, z: h4Spawn.z },
      spawnYaw: h4Spawn.yaw,
      initialState: 'Sleeping',
      streetGraph: this.streetGraph,
      hearingMult: collectorSpec.hearingMultiplier,
      sightMult: collectorSpec.sightMultiplier * h4Mod.sightMultiplier,
      alarmResponseMult: h4Mod.alarmResponseMultiplier,
      searchTimeMult: h4Mod.searchTimeMultiplier,
      alertWakeThreshold: h4Mod.alertWakeThreshold,
    });
    this.house4Creature.setQuality(this.settings.quality);
    this.house4Creature.setActive(false);

    const nightSpawnX = 21.8;
    const nightSpawnZ = -11.0;
    this.nightCreature = new Creature({
      id: 'street_patrol_1',
      label: NAMES.creatures.streetMascot,
      role: 'night_patrol',
      indoor: false,
      spawnPos: {
        x: nightSpawnX,
        y: this.world.getGroundHeight(nightSpawnX, nightSpawnZ),
        z: nightSpawnZ,
      },
      spawnYaw: Math.PI,
      initialState: 'Investigating',
      streetGraph: this.streetGraph,
    });
    this.nightCreature.setQuality(this.settings.quality);
    this.scene.add(this.nightCreature.root);
    this.nightCreature.attachDebugToScene(this.scene);
    this.nightCreature.setActive(false);

    // Subscribe to all sound/noise events to feed Creature hearing AND player Noise Meter HUD
    this.unsubNoise = gameEventBus.on('noise', (evt) => {
      if (!evt.source.startsWith('creature_')) {
        const loud01 = THREE.MathUtils.clamp(evt.radius / 11.5, 0.14, 1.0);
        this.noiseTarget01 = Math.max(this.noiseTarget01, loud01);
        this.noisePeakHoldTimer = Math.max(this.noisePeakHoldTimer, 0.22);
      }
      if (this.appPhase !== 'playing' || this.externalPaused || this.devTestingMode) return;
      this.houseCreature.onNoiseEvent(evt, this.difficulty, () => {
        this.onHouseCreatureWoke();
      });
      this.house2Creature.onNoiseEvent(evt, this.difficulty, () => {
        this.onHouse2CreatureWokeOrSaw();
      });
      this.house3Creature.onNoiseEvent(evt, this.difficulty, () => {
        this.onHouse3CreatureWokeOrSaw();
      });
      this.house4Creature.onNoiseEvent(evt, this.difficulty, () => {
        this.onHouse4CreatureWokeOrSaw();
      });
      this.nightCreature.onNoiseEvent(evt, this.difficulty);
      for (let i = 0; i < this.devSpawnedCreatures.length; i++) {
        this.devSpawnedCreatures[i].creature.onNoiseEvent(evt, this.difficulty);
      }
    });

    // Map Editor Controller
    this.editor = new MapEditorController({
      scene: this.scene,
      perspCam: this.perspCam,
      orthoCam: this.orthoCam,
      domElement: this.renderer.domElement,
      world: this.world,
      onCollidersChanged: () => {
        const cols = this.world.getAllColliders();
        this.grid = new SpatialHashGrid(cols, 6.0);
        this.cachedOutdoorSightBlockers = cols.filter((b) => b.maxY - b.minY >= 1.5);
        this.onMinimapUpdate(this.world.getMinimapData());
      },
      onSnapshot: this.onEditorUpdate,
      onMarquee: this.onMarqueeUpdate,
    });

    // Interior Editor Controller (Nobita's House 1F + 2F + Parametric Stairs)
    this.interiorEditor = new InteriorEditorController({
      domElement: this.renderer.domElement,
      onSnapshot: (snap) => {
        this.onInteriorEditorUpdate?.(snap);
      },
    });

    // Core Game State Machine + Day/Dusk/Night Clock + Progression & Save
    this.gameLoop = new GameLoopManager({
      onPhaseEnter: (phase) => {
        this.applyTimeOfDayVisuals(phase);
      },
      onDuskStarted: () => {
        audioEngine.playSfx('dusk_bell', this.playerPos, 1.0);
        this.gameLoop.tryTriggerTutorial('torch');
      },
      onNightStarted: () => {
        this.gameLoop.tryTriggerTutorial('torch');
        this.storyManager?.onNightStart();
      },
      onCaughtTriggered: () => {
        if (this.jumpScareShakeTimer <= 0.01) {
          audioEngine.playSfx('caught_sting', this.playerPos, 1.0);
        }
        this.triggerHaptic(45);
      },
      onRespawnAtHub: () => {
        this.respawnAtHubInternal();
      },
      onResetHouseParts: (houseId) => {
        this.houseCreature.resetToHome('Sleeping');
        this.house2Creature.resetToHome('Sleeping');
        this.house3Creature.resetToHome('Sleeping');
        this.nightCreature.resetToHome('Investigating');
        this.nightCreature.setActive(this.timeOfDay === 'night');
        const delivered = new Set(this.gameLoop.getDeliveredIdsForHouse(houseId));
        if (this.activeInterior && houseId === 'house1') {
          this.activeInterior.resetCollectibleParts(delivered);
        }
        if (this.activeGardenInterior && houseId === 'house2_garden') {
          this.activeGardenInterior.setCollectedPartIds(delivered);
        }
        if (this.activeCornerInterior && houseId === 'house3_store') {
          this.activeCornerInterior.syncCollectedParts(delivered);
        }
      },
      onToast: (msg) => {
        this.interactToast = msg;
        this.interactToastTimer = 3.4;
      },
      onTutorialToast: (_key, text) => {
        if (this.storyManager && !this.storyManager.areTutorialsUnlocked()) return;
        this.tutorialToast = text;
        this.tutorialToastTimer = GAME_CONFIG.hints.toastDurationSec;
      },
    });

    // Task 4: Story Manager & In-Engine Cutscene Player
    this.storyManager = new StoryManager(this.gameLoop.getSaveData(), {
      onRequestCutscene: (id) => {
        this.playCutscene(id, false);
      },
      onToast: (msg) => {
        this.interactToast = msg;
        this.interactToastTimer = 3.8;
        this.emitHud();
      },
      onTutorialsUnlocked: () => {
        this.gameLoop.tryTriggerTutorial('move');
      },
    });

    this.cutsceneEngine = new CutsceneEngine({
      onBeforeStart: (timeline) => {
        this.releasePointerLock();
        this.keys.clear();
        this.joyX = 0;
        this.joyY = 0;
        this.joyAutoSprint = false;
        this.dialogueLines = null;
        this.character.root.visible = false;

        if (timeline.scene === 'house1') {
          if (!this.activeInterior) {
            const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
            this.activeInterior = new NobitaInteriorScene(
              this.settings.quality,
              maxAniso,
              this.timeOfDay === 'night'
            );
            this.activeInterior.setTimeOfDay(this.timeOfDay);
            this.activeInterior.setCollectedNoteIds(this.storyManager.getCollectedNoteIds());
            this.activeInterior.scene.add(this.houseCreature.root);
            this.houseCreature.resetToHome('Sleeping');
            this.houseCreature.setActive(false);
            this.cutsceneSpawnedTempInterior = true;
          }
          this.cutsceneEngine.attachIndoorScene(this.activeInterior.scene);
          if (!this.isSoftwareGl) this.renderer.compile(this.activeInterior.scene, this.perspCam);
        } else if (timeline.scene === 'house3') {
          if (!this.activeCornerInterior) {
            this.activeCornerInterior = new CornerStoreInteriorScene({
              quality: this.settings.quality,
              timeOfDay: this.timeOfDay,
              collectedLoreNotes: this.storyManager.getCollectedNoteIds(),
            });
            this.cutsceneSpawnedTempCorner = true;
          }
          this.cutsceneEngine.attachIndoorScene(this.activeCornerInterior.scene);
          if (!this.isSoftwareGl) this.renderer.compile(this.activeCornerInterior.scene, this.perspCam);
        } else if (timeline.scene === 'house4') {
          if (!this.activeMansionInterior) {
            this.activeMansionInterior = new MansionInteriorScene({
              quality: this.settings.quality,
              timeOfDay: this.timeOfDay,
              collectedLoreNotes: this.storyManager.getCollectedNoteIds(),
            });
            this.cutsceneSpawnedTempMansion = true;
          }
          this.cutsceneEngine.attachIndoorScene(this.activeMansionInterior.scene);
          if (!this.isSoftwareGl) this.renderer.compile(this.activeMansionInterior.scene, this.perspCam);
        } else if (!this.isSoftwareGl) {
          this.renderer.compile(this.scene, this.perspCam);
        }
        this.lastCutsceneLightPhase = null;
      },
      onEvent: (evt, _timeline, galleryMode) => {
        if (galleryMode) return;
        if (evt.kind === 'set_flag' && evt.flag) {
          this.storyManager.setFlag(evt.flag, evt.value !== false);
        } else if (evt.kind === 'set_objective') {
          this.storyManager.setObjectiveOverride(evt.objective ?? null);
        } else if (evt.kind === 'unlock_torch') {
          this.storyManager.unlockTorch();
        } else if (evt.kind === 'unlock_tutorials') {
          this.storyManager.unlockTutorials();
        }
      },
      onLightOverride: (lo: LightOverrideCue | null, sceneKind) => {
        if (lo) {
          this.cutsceneHadOverrideLights = true;
          if (typeof lo.exposure === 'number') {
            this.renderer.toneMappingExposure = lo.exposure;
          }
          const phaseChanged = lo.phase !== this.lastCutsceneLightPhase;
          if (phaseChanged) {
            this.lastCutsceneLightPhase = lo.phase;
          }
          if (sceneKind === 'outdoor') {
            if (lo.skyBottom) {
              if (this.scene.background instanceof THREE.Color) {
                this.scene.background.set(lo.skyBottom);
              } else {
                this.scene.background = new THREE.Color(lo.skyBottom);
              }
            }
            if (lo.fogColor) {
              if (this.scene.fog instanceof THREE.Fog) {
                this.scene.fog.color.set(lo.fogColor);
                this.scene.fog.near = 65;
                this.scene.fog.far = 250;
              } else {
                this.scene.fog = new THREE.Fog(lo.fogColor, 65, 250);
              }
            }
            if (lo.sunColor) {
              this.sunLight.color.set(lo.sunColor);
            }
            if (typeof lo.sunIntensity === 'number') {
              this.sunLight.intensity = lo.sunIntensity;
            }
            if (typeof lo.ambientIntensity === 'number') {
              this.hemiLight.intensity = lo.ambientIntensity;
            }
            if (phaseChanged) {
              this.world.setTimeOfDay(lo.phase);
            }
          } else if (phaseChanged) {
            if (sceneKind === 'house1' && this.activeInterior) {
              this.activeInterior.setTimeOfDay(lo.phase);
            } else if (sceneKind === 'house3' && this.activeCornerInterior) {
              this.activeCornerInterior.applyTimeOfDay(lo.phase);
            } else if (sceneKind === 'house4' && this.activeMansionInterior) {
              this.activeMansionInterior.applyTimeOfDay(lo.phase);
            }
          }
        } else if (this.cutsceneHadOverrideLights) {
          this.cutsceneHadOverrideLights = false;
          this.lastCutsceneLightPhase = null;
          this.renderer.toneMappingExposure = 0.86;
          this.applyTimeOfDayVisuals(this.timeOfDay);
        }
      },
      onCreatureHeadTilt: (radians) => {
        this.houseCreature.setCutsceneHeadTilt(radians);
      },
      getCreatureHeadWorldPos: (out) => this.houseCreature.getHeadWorldPosition(out),
      onComplete: (timeline, _skipped, galleryMode) => {
        this.houseCreature.setCutsceneHeadTilt(0);
        this.storyManager.markCutsceneSeen(timeline.id, !galleryMode);

        if (this.cutsceneSpawnedTempInterior && this.activeInterior) {
          this.cutsceneEngine.attachIndoorScene(null);
          this.activeInterior.scene.remove(this.houseCreature.root);
          this.activeInterior.dispose();
          this.activeInterior = null;
          this.cutsceneSpawnedTempInterior = false;
        }
        if (this.cutsceneSpawnedTempCorner && this.activeCornerInterior) {
          this.cutsceneEngine.attachIndoorScene(null);
          this.activeCornerInterior.dispose();
          this.activeCornerInterior = null;
          this.cutsceneSpawnedTempCorner = false;
        }
        if (this.cutsceneSpawnedTempMansion && this.activeMansionInterior) {
          this.cutsceneEngine.attachIndoorScene(null);
          this.activeMansionInterior.dispose();
          this.activeMansionInterior = null;
          this.cutsceneSpawnedTempMansion = false;
        }

        if (galleryMode) {
          this.appPhase = 'startMenu';
          this.stopRenderLoop();
          this.emitHud();
          return;
        }

        if (timeline.id === 'C3_2' && this.pendingHouse2Entry) {
          const entryKind = this.pendingHouse2Entry;
          this.pendingHouse2Entry = null;
          this.enterGardenHouse(entryKind, true);
          return;
        }
        if (timeline.id === 'C3_3' && this.pendingHouse3Entry) {
          const entryKind = this.pendingHouse3Entry;
          this.pendingHouse3Entry = null;
          this.enterCornerStore(entryKind, true);
          return;
        }
        if (timeline.id === 'C3_4' && this.pendingHouse4Entry) {
          const entryKind = this.pendingHouse4Entry;
          this.pendingHouse4Entry = null;
          this.enterMansion(entryKind, true);
          return;
        }

        if (timeline.id === 'C5' && this.pendingDeferredDeliverySummary) {
          this.pendingDeferredDeliverySummary = false;
          this.gameLoop.openDeferredDeliverySummary();
        }

        if (timeline.endPlayerPose) {
          const ep = timeline.endPlayerPose;
          if (
            timeline.scene === 'outdoor' &&
            !this.activeInterior &&
            !this.activeGardenInterior &&
            !this.activeCornerInterior &&
            !this.activeMansionInterior
          ) {
            const gy = this.world.getGroundHeight(ep.x, ep.z);
            this.playerPos.set(ep.x, gy, ep.z);
            this.velX = 0;
            this.velY = 0;
            this.velZ = 0;
            this.grounded = true;
            this.playerYaw = ep.yaw;
            this.lookYaw = ep.yaw + Math.PI;
            this.lookPitch = ep.pitch ?? -0.04;
            this.character.root.position.copy(this.playerPos);
            this.character.root.rotation.y = this.playerYaw;
          } else if (
            timeline.scene === 'house1' &&
            this.activeInterior &&
            timeline.id !== 'C4'
          ) {
            this.playerPos.set(ep.x, ep.y ?? 0.25, ep.z);
            this.velX = 0;
            this.velY = 0;
            this.velZ = 0;
            this.grounded = true;
            this.playerYaw = ep.yaw;
            this.lookYaw = ep.yaw + Math.PI;
            this.lookPitch = ep.pitch ?? -0.02;
            this.character.root.position.copy(this.playerPos);
            this.character.root.rotation.y = this.playerYaw;
          }
        }

        this.perspCam.fov = this.currentFov;
        this.perspCam.updateProjectionMatrix();
        this.character.root.visible =
          this.appPhase === 'playing' &&
          this.cameraMode !== 'firstPerson' &&
          this.cameraMode !== 'nobitaPreview';
        this.lastTime = performance.now();
        this.emitHud();
      },
    });
    this.cutsceneEngine.attachOutdoorScene(this.scene);

    this.syncHubMachineVisuals();
    this.onMinimapUpdate(this.world.getMinimapData());
    this.onEditorUpdate(this.editor.getSnapshot());
    this.onInteriorEditorUpdate?.(this.interiorEditor.getSnapshot());
    this.bindEvents();
    this.emitHud();
    // Do NOT run the 3D render loop on the static Start Menu -> 0% GPU/CPU heat!
  }

  private startRenderLoop(): void {
    if (this.loopRunning || this.disposed) return;
    this.loopRunning = true;
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private stopRenderLoop(): void {
    if (!this.loopRunning) return;
    this.loopRunning = false;
    cancelAnimationFrame(this.rafId);
    this.rafId = 0;
  }

  private attachHelpersToScene(targetScene: THREE.Scene): void {
    if (this.flashlightAttachedScene !== targetScene) {
      if (this.flashlightAttachedScene) {
        this.flashlightAttachedScene.remove(this.flashlight);
        this.flashlightAttachedScene.remove(this.flashlightTarget);
      }
      this.flashlightAttachedScene = targetScene;
      targetScene.add(this.flashlight);
      targetScene.add(this.flashlightTarget);
    }
    this.noiseRings.attachToScene(targetScene);
    this.interactHelper.attachToScene(targetScene);
  }

  /**
   * Applies explicit user-chosen quality preset (Low / Medium / High).
   * High matches the original snapshot 1:1. Never auto-adjusted.
   */
  private applyQualityPreset(quality: QualityPreset): void {
    const tier = GAME_CONFIG.qualityTiers[quality];
    const dpr = window.devicePixelRatio || 1;
    const isMobileTouch =
      typeof window !== 'undefined' &&
      (Boolean(window.matchMedia?.('(pointer: coarse)').matches) || navigator.maxTouchPoints > 0);
    // Keep crisp visuals while capping 3x Android displays to <=1.5 DPR to prevent thermal throttling
    const maxDpr = this.isSoftwareGl ? 1 : Math.min(tier.maxPixelRatio, isMobileTouch ? 1.5 : tier.maxPixelRatio);
    this.renderer.setPixelRatio(Math.min(dpr, maxDpr));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && tier.shadows;
    this.sunLight.castShadow = !this.isSoftwareGl && tier.shadows;
    this.flashlight.castShadow = !this.isSoftwareGl && tier.flashlightShadows;

    if (quality === 'high') {
      const shadowRes = isMobileTouch ? 1024 : 2048;
      this.sunLight.shadow.mapSize.set(shadowRes, shadowRes);
      this.perspCam.far = GAME_CONFIG.camera.farPlaneHigh;
    } else if (quality === 'medium') {
      this.sunLight.shadow.mapSize.set(1024, 1024);
      this.perspCam.far = GAME_CONFIG.camera.farPlaneMedium;
    } else {
      this.perspCam.far = GAME_CONFIG.camera.farPlaneLow;
    }
    this.applyOutdoorFogForTimeOfDay();
    if (this.sunLight.shadow.map) {
      this.sunLight.shadow.map.dispose();
      this.sunLight.shadow.map = null;
    }
    this.perspCam.updateProjectionMatrix();
    this.postProcessor.setQuality(quality);
    audioEngine.setQuality(quality);
    if (this.world) {
      this.world.setQuality(quality);
    }
    if (this.activeInterior) {
      this.activeInterior.setQuality(quality);
    }
    this.houseCreature?.setQuality(quality);
    this.house2Creature?.setQuality(quality);
    this.house3Creature?.setQuality(quality);
    this.house4Creature?.setQuality(quality);
    this.activeCornerInterior?.setQuality(quality);
    this.activeMansionInterior?.setQuality(quality);
    this.nightCreature?.setQuality(quality);
    for (let i = 0; i < this.devSpawnedCreatures.length; i++) {
      this.devSpawnedCreatures[i].creature.setQuality(quality);
    }
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, h);
    this.postProcessor.setSize(w, h);
  }

  private applyOutdoorFogForTimeOfDay(): void {
    const farScale = this.settings.quality === 'high' ? 1.0 : this.settings.quality === 'medium' ? 0.8 : 0.62;
    const near = 140 * farScale;
    const far = 360 * farScale;
    if (this.timeOfDay === 'night') {
      this.scene.background = new THREE.Color('#131d33');
      this.scene.fog = new THREE.Fog('#19253f', near * 0.7, far * 0.78);
    } else if (this.timeOfDay === 'dusk') {
      this.scene.background = new THREE.Color('#db875c');
      this.scene.fog = new THREE.Fog('#e0936a', near * 0.82, far * 0.88);
    } else {
      this.scene.background = new THREE.Color(PALETTE.skyBottom);
      this.scene.fog = new THREE.Fog(PALETTE.fog, near, far);
    }
  }

  private syncHubMachineVisuals(): void {
    const gl = this.gameLoop.getSnapshot(false);
    this.world.getHubProps().setProgress(gl.deliveredForCurrentHouse, gl.repairProgress);
    const h3Save = this.gameLoop.getHouse3SaveState();
    this.world.getCornerStore()?.setShutterOpen(Boolean(h3Save.shutterOpen));
    const h4Save = this.gameLoop.getHouse4SaveState();
    const h4Collected = this.gameLoop.getCollectedOrDeliveredIdsForHouse('house4_mansion');
    this.world.getMansion()?.syncState({
      gateOpen: Boolean(h4Save.gateOpen),
      lanternPartCollected: h4Collected.has('part_h4_lantern'),
      lanternOpened: Boolean(h4Save.propStates?.h4_ext_lantern_opened) || h4Collected.has('part_h4_lantern'),
      mailboxOpened: Boolean(h4Save.propStates?.h4_ext_mailbox_opened),
    });
  }

  private respawnAtHubInternal(): void {
    if (this.activeInterior) {
      this.exitNobitaHouse(true);
    }
    if (this.activeGardenInterior) {
      this.exitGardenHouse(true);
    }
    if (this.activeCornerInterior) {
      this.exitCornerStore(true);
    }
    if (this.activeMansionInterior) {
      this.exitMansion(true);
    }
    const sp = GAME_CONFIG.hub.spawnPos;
    const gy = this.world.getGroundHeight(sp.x, sp.z);
    this.playerPos.set(sp.x, gy, sp.z);
    this.velX = 0;
    this.velY = 0;
    this.velZ = 0;
    this.grounded = true;
    this.playerYaw = sp.yaw;
    this.lookYaw = sp.yaw + Math.PI;
    this.lookPitch = -0.05;
    this.character.root.position.copy(this.playerPos);
    this.character.root.rotation.y = this.playerYaw;
    this.jumpScareShakeTimer = 0;
    this.houseCreature.resetToHome('Sleeping');
    this.house2Creature.resetToHome('Sleeping');
    this.house3Creature.resetToHome('Sleeping');
    this.house4Creature.resetToHome('Sleeping');
    this.nightCreature.resetToHome('Investigating');
    this.nightCreature.setActive(this.timeOfDay === 'night');
    this.syncHubMachineVisuals();
  }

  // ==========================================================================
  // APP PHASE & CORE LOOP CONTROLS (NEW GAME, CONTINUE, PAUSE, RESUME, DEV)
  // ==========================================================================
  public startNewGame(): void {
    this.dialogueLines = null;
    this.switchReport = null;
    this.notesListReport = null;
    this.gameLoop.startNewGame();
    this.gameLoop.dismissIntro();
    this.storyManager.resetForNewGame(this.gameLoop.getSaveData());
    this.flashlightOn = false;
    this.respawnAtHubInternal();
    this.startGame();
    this.playCutscene('C1', false);
  }

  public continueGame(): void {
    this.dialogueLines = null;
    this.switchReport = null;
    this.notesListReport = null;
    this.gameLoop.continueGame();
    this.storyManager.bindSave(this.gameLoop.getSaveData());
    this.syncHubMachineVisuals();
    this.startGame();
  }

  public startGame(): void {
    soundFx.playClick();
    if (this.editor.isActive()) this.editor.exit();
    if (this.interiorEditor.isActive()) this.interiorEditor.exit();
    this.appPhase = 'playing';
    this.playTestingFromEditor = false;
    this.keys.clear();
    this.joyX = 0;
    this.joyY = 0;
    this.joyAutoSprint = false;
    this.character.root.visible = this.cameraMode !== 'firstPerson';
    this.startRenderLoop();
    this.emitHud();
  }

  public restartDay(): void {
    soundFx.playClick();
    this.dialogueLines = null;
    this.gameLoop.restartCurrentDay();
    this.appPhase = 'playing';
    this.keys.clear();
    this.joyX = 0;
    this.joyY = 0;
    this.joyAutoSprint = false;
    this.lastTime = performance.now();
    this.startRenderLoop();
    this.emitHud();
  }

  public startNextDay(): void {
    soundFx.playClick();
    this.dialogueLines = null;
    this.gameLoop.startNextDayFromSummary();
    this.lastTime = performance.now();
    this.emitHud();
  }

  public dismissIntro(): void {
    this.gameLoop.dismissIntro();
    this.emitHud();
  }

  public closeDialogue(): void {
    if (!this.dialogueLines) return;
    soundFx.playClick();
    this.dialogueLines = null;
    this.gameLoop.setPaused(false);
    this.lastTime = performance.now();
    this.emitHud();
  }

  public setTimeSpeed(speed: 1 | 5 | 20): void {
    this.gameLoop.setTimeSpeed(speed);
    this.interactToast = `Clock speed set to x${speed}`;
    this.interactToastTimer = 1.8;
    this.emitHud();
  }

  public skipToDusk(): void {
    this.gameLoop.skipToDusk();
    this.emitHud();
  }

  public skipToNight(): void {
    this.gameLoop.skipToNight();
    this.emitHud();
  }

  public teleportToHub(): void {
    this.respawnAtHubInternal();
    this.interactToast = `Teleported to ${NAMES.hubShrine}`;
    this.interactToastTimer = 2.2;
    this.emitHud();
  }

  public devGivePart(): void {
    const id = this.gameLoop.devGivePart();
    if (!id) {
      this.interactToast = 'All parts for current house already collected!';
      this.interactToastTimer = 2.2;
      this.emitHud();
      return;
    }
    if (this.activeInterior) {
      this.activeInterior.setCollectedPartIds(
        this.gameLoop.getCollectedOrDeliveredIdsForHouse('house1')
      );
    }
    if (this.activeGardenInterior) {
      this.activeGardenInterior.setCollectedPartIds(
        this.gameLoop.getCollectedOrDeliveredIdsForHouse('house2_garden')
      );
    }
    if (this.activeCornerInterior) {
      this.activeCornerInterior.syncCollectedParts(
        this.gameLoop.getCollectedOrDeliveredIdsForHouse('house3_store')
      );
    }
    if (this.activeMansionInterior) {
      this.activeMansionInterior.syncCollectedParts(
        this.gameLoop.getCollectedOrDeliveredIdsForHouse('house4_mansion')
      );
    }
    audioEngine.playSfx('part_pickup', this.playerPos, 0.9);
    this.interactToast = `Dev granted part (${id})`;
    this.interactToastTimer = 2.4;
    this.emitHud();
  }

  public resetSave(): void {
    this.dialogueLines = null;
    this.notesListReport = null;
    this.symbolLockOpen = false;
    this.devSecurityOverlay = false;
    this.devCamerasDisabled = false;
    this.devLasersDisabled = false;
    this.gameLoop.resetSave();
    this.storyManager.resetForNewGame(this.gameLoop.getSaveData());
    this.flashlightOn = false;
    if (this.activeMansionInterior) {
      this.exitMansion(true);
    }
    if (this.activeCornerInterior) {
      this.exitCornerStore(true);
    }
    if (this.activeInterior) {
      this.activeInterior.applyPropSaveState({
        propStates: {},
        unlockedProps: {},
        hasSmallKey: false,
      });
      this.activeInterior.setCollectedNoteIds(this.storyManager.getCollectedNoteIds());
    }
    this.syncHubMachineVisuals();
    this.emitHud();
  }

  // ==========================================================================
  // TASK 4: CUTSCENE, STORY TRIGGER & JOURNAL / NOTES API
  // ==========================================================================
  public playCutscene(id: CutsceneId, galleryMode = false): boolean {
    if (galleryMode) {
      this.dialogueLines = null;
      this.switchReport = null;
      if (this.activeInterior && !this.cutsceneSpawnedTempInterior) {
        this.exitNobitaHouse(true);
      }
      this.startRenderLoop();
    }
    const ok = this.cutsceneEngine.play(id, { galleryMode });
    if (ok && !galleryMode && this.appPhase === 'playing') {
      this.startRenderLoop();
    }
    this.emitHud();
    return ok;
  }

  public tapCutsceneAdvance(): void {
    if (!this.cutsceneEngine.isActive()) return;
    this.cutsceneEngine.tapAdvance();
    this.emitHud();
  }

  public skipCutscene(): void {
    if (!this.cutsceneEngine.isActive()) return;
    this.cutsceneEngine.skip();
    this.emitHud();
  }

  public toggleCutscenePause(): void {
    if (!this.cutsceneEngine.isActive()) return;
    this.cutsceneEngine.togglePaused();
    this.emitHud();
  }

  public scrubCutscene(timeSec: number): void {
    if (!this.cutsceneEngine.isActive()) return;
    this.cutsceneEngine.scrubTo(timeSec);
    this.emitHud();
  }

  public stepCutscene(deltaSec: number): void {
    if (!this.cutsceneEngine.isActive()) return;
    this.cutsceneEngine.step(deltaSec);
    this.emitHud();
  }

  public setCutsceneSpeed(speed: 0.5 | 1 | 2): void {
    this.cutsceneEngine.setSpeed(speed);
    this.emitHud();
  }

  public toggleCutsceneCameraPath(): void {
    this.cutsceneEngine.toggleCameraPath();
    this.emitHud();
  }

  public forceStoryTrigger(name: StoryTriggerName): void {
    const fired = this.storyManager.forceTrigger(name);
    if (fired) {
      this.interactToast = `Story trigger forced: ${name}`;
      this.interactToastTimer = 2.6;
    }
    this.emitHud();
  }

  public listAllNotes(): Array<{
    id: string;
    index: number;
    title: string;
    roomLabel: string;
    collected: boolean;
  }> {
    const collectedIds = this.storyManager.getCollectedNoteIds();
    const srcNotes = this.activeMansionInterior
      ? HOUSE4_LORE_NOTES
      : this.activeCornerInterior
        ? HOUSE3_LORE_NOTES
        : this.activeGardenInterior
          ? HOUSE2_LORE_NOTES
          : ALL_LORE_NOTES;
    const report = srcNotes.map((raw) => {
      const note = formatLoreNote(raw);
      return {
        id: note.id,
        index: note.index,
        title: note.title,
        roomLabel: note.roomLabel,
        collected: collectedIds.has(note.id),
      };
    });
    this.notesListReport = report;
    const h1c = HOUSE1_LORE_NOTES.filter((n) => collectedIds.has(n.id)).length;
    const h2c = HOUSE2_LORE_NOTES.filter((n) => collectedIds.has(n.id)).length;
    const h3c = HOUSE3_LORE_NOTES.filter((n) => collectedIds.has(n.id)).length;
    const h4c = HOUSE4_LORE_NOTES.filter((n) => collectedIds.has(n.id)).length;
    this.interactToast = `Notes: H1 ${h1c}/${HOUSE1_LORE_NOTES.length} · H2 ${h2c}/${HOUSE2_LORE_NOTES.length} · H3 ${h3c}/${HOUSE3_LORE_NOTES.length} · H4 ${h4c}/${HOUSE4_LORE_NOTES.length}`;
    this.interactToastTimer = 3.2;
    this.emitHud();
    return report;
  }

  public clearNotesListReport(): void {
    this.notesListReport = null;
    this.emitHud();
  }

  public validateSwitches(): SwitchValidationResult[] {
    let report: SwitchValidationResult[];
    if (this.activeMansionInterior) {
      report = this.activeMansionInterior.validateWallSwitches();
    } else if (this.activeCornerInterior) {
      report = this.activeCornerInterior.validateWallSwitches();
    } else if (this.activeGardenInterior) {
      report = this.activeGardenInterior.validateWallSwitches();
    } else if (this.activeInterior) {
      report = this.activeInterior.validateAndSnapSwitches();
    } else {
      const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
      const tempInterior = new NobitaInteriorScene(this.settings.quality, maxAniso, false);
      report = tempInterior.getSwitchValidationReport();
      tempInterior.dispose();
    }
    this.switchReport = report;
    const okCount = report.filter((r) => r.status === 'OK').length;
    const snapCount = report.filter((r) => r.status === 'SNAPPED').length;
    const failCount = report.filter((r) => r.status === 'FAILED').length;
    this.interactToast = `Switches: ${okCount} OK · ${snapCount} SNAPPED · ${failCount} FAILED`;
    this.interactToastTimer = 3.5;
    this.emitHud();
    return report;
  }

  public clearSwitchReport(): void {
    this.switchReport = null;
    this.emitHud();
  }

  public listInteractables(): InteractableSummary {
    let summary: InteractableSummary;
    if (this.activeMansionInterior) {
      summary = this.activeMansionInterior.getInteractableSummary();
    } else if (this.activeCornerInterior) {
      summary = this.activeCornerInterior.getInteractableSummary();
    } else if (this.activeGardenInterior) {
      summary = this.activeGardenInterior.getInteractableSummary();
    } else if (this.activeInterior) {
      summary = this.activeInterior.getInteractableSummary();
    } else {
      const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
      const tempInterior = new NobitaInteriorScene(this.settings.quality, maxAniso, false);
      summary = tempInterior.getInteractableSummary();
      tempInterior.dispose();
    }
    this.interactableSummary = summary;
    this.interactToast = `Interactables: ${summary.totalInteractables} total · ${summary.totalKnockables} knockables · ${summary.totalHidingSpots} hiding spots`;
    this.interactToastTimer = 3.6;
    this.emitHud();
    return summary;
  }

  public clearInteractableSummary(): void {
    this.interactableSummary = null;
    this.emitHud();
  }

  public knockEverything(): number {
    if (this.activeMansionInterior) {
      const count = this.activeMansionInterior.propManager.knockEverything();
      this.interactToast = `Knocked ${count} props across ${NAMES.houses.house4}!`;
      this.interactToastTimer = 3.0;
      this.triggerHaptic(24);
      this.emitHud();
      return count;
    }
    if (this.activeCornerInterior) {
      const count = this.activeCornerInterior.propManager.knockEverything();
      this.interactToast = `Knocked ${count} props across ${NAMES.houses.house3}!`;
      this.interactToastTimer = 3.0;
      this.triggerHaptic(24);
      this.emitHud();
      return count;
    }
    if (this.activeGardenInterior) {
      const count = this.activeGardenInterior.propManager.knockEverything();
      this.interactToast = `Knocked ${count} physics props across ${NAMES.houses.house2}!`;
      this.interactToastTimer = 3.0;
      this.triggerHaptic(24);
      this.emitHud();
      return count;
    }
    if (!this.activeInterior) {
      this.interactToast = 'Enter House 1, 2, 3, or 4 first to knock interior props!';
      this.interactToastTimer = 2.6;
      this.emitHud();
      return 0;
    }
    const count = this.activeInterior.knockEverything();
    this.interactToast = `Knocked ${count} physics props across Nobita's House!`;
    this.interactToastTimer = 3.0;
    this.triggerHaptic(24);
    this.emitHud();
    return count;
  }

  private getActivePropManager(): PropInteractionManager {
    if (this.activeMansionInterior) return this.activeMansionInterior.propManager;
    if (this.activeCornerInterior) return this.activeCornerInterior.propManager;
    if (this.activeGardenInterior) return this.activeGardenInterior.propManager;
    if (this.activeInterior && !this.previewSpawnedTempInterior) return this.activeInterior.propManager;
    return this.outdoorHideManager;
  }

  public exitHiding(): void {
    const pm = this.getActivePropManager();
    if (!pm.isHiding()) return;
    const exitInfo = pm.exitHiding();
    if (exitInfo) {
      this.playerPos.set(exitInfo.exitPos.x, exitInfo.exitPos.y, exitInfo.exitPos.z);
      this.lookYaw = exitInfo.exitYaw;
      this.lookPitch = 0;
      this.velX = 0;
      this.velY = 0;
      this.velZ = 0;
    }
    this.triggerHaptic(12);
    this.emitHud();
  }

  public setHoldingBreath(held: boolean): void {
    this.getActivePropManager().setHoldingBreath(held);
    this.emitHud();
  }

  public dropCarried(isThrow: boolean): void {
    if (this.activeCornerInterior && this.activeCornerInterior.radio.carried) {
      this.tmpEyePos.set(this.playerPos.x, this.playerPos.y + this.currentEyeHeight, this.playerPos.z);
      this.activeCornerInterior.placeOrThrowBatteryRadio(this.tmpEyePos, this.tmpRayDir, isThrow);
      this.interactToast = isThrow ? 'Threw the Battery Radio!' : 'Set down the Battery Radio.';
      this.interactToastTimer = 2.4;
      this.triggerHaptic(isThrow ? 16 : 10);
      this.emitHud();
      return;
    }
    const pm = this.getActivePropManager();
    if (!pm.isCarrying()) return;
    const msg = pm.dropCarriedProp(this.tmpRayDir, isThrow);
    if (msg) {
      this.interactToast = msg;
      this.interactToastTimer = 2.4;
    }
    this.triggerHaptic(isThrow ? 16 : 10);
    this.emitHud();
  }

  public setIndoorPlayerScale(scale: number): void {
    const P = GAME_CONFIG.player;
    this.indoorPlayerScale = THREE.MathUtils.clamp(
      Math.round(scale * 100) / 100,
      P.indoorScaleMin,
      P.indoorScaleMax
    );
    this.emitHud();
  }

  public toggleWalkableGrid(): void {
    this.showWalkableGrid = !this.showWalkableGrid;
    if (this.activeMansionInterior) {
      this.activeMansionInterior.setNavDebugVisible(this.showWalkableGrid);
      this.interactToast = this.showWalkableGrid
        ? '0.1 m Walkable Grid ON (House 4)'
        : '0.1 m Walkable Grid OFF';
    } else if (this.activeCornerInterior) {
      this.activeCornerInterior.setNavDebugVisible(this.showWalkableGrid);
      this.interactToast = this.showWalkableGrid
        ? '0.1 m Walkable Grid ON (House 3)'
        : '0.1 m Walkable Grid OFF';
    } else if (this.activeGardenInterior) {
      this.activeGardenInterior.setWalkableGridVisible(this.showWalkableGrid);
      this.interactToast = this.showWalkableGrid
        ? '0.1 m Walkable Grid ON (House 2)'
        : '0.1 m Walkable Grid OFF';
    } else if (this.activeInterior && !this.previewSpawnedTempInterior) {
      this.activeInterior.setNavOverlayVisible(this.showWalkableGrid);
      this.interactToast = this.showWalkableGrid
        ? '0.1 m Walkable Grid ON (Green = clear, Amber = tight, Red = blocked)'
        : '0.1 m Walkable Grid OFF';
    } else {
      this.interactToast = this.showWalkableGrid
        ? 'Walkable Grid armed — enter House 1, 2, 3, or 4 to view overlay'
        : 'Walkable Grid OFF';
    }
    this.interactToastTimer = 2.6;
    this.emitHud();
  }

  public runLayoutAudit(): LayoutAuditReport {
    let report: LayoutAuditReport;
    if (this.activeMansionInterior) {
      report = this.activeMansionInterior.auditLayout();
    } else if (this.activeCornerInterior) {
      report = this.activeCornerInterior.auditLayout();
    } else if (this.activeGardenInterior) {
      report = this.activeGardenInterior.auditLayout();
    } else if (this.activeInterior) {
      report = this.activeInterior.runLayoutAudit();
    } else {
      const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
      const tempInterior = new NobitaInteriorScene(this.settings.quality, maxAniso, false);
      report = tempInterior.runLayoutAudit();
      tempInterior.dispose();
    }
    this.layoutAuditReport = report;
    this.interactToast = report.allPassed
      ? report.summary
      : `Layout Audit: ${report.narrowPassages.length} issue(s) found`;
    this.interactToastTimer = 3.6;
    this.emitHud();
    return report;
  }

  public clearLayoutAudit(): void {
    this.layoutAuditReport = null;
    this.emitHud();
  }

  public startClimbTimerFromFoot(): void {
    this.climbTimerRunning = true;
    this.climbTimerSec = 0;
    this.climbTimerDone = false;
    this.teleportToPosition(-4.2, -36.8, Math.PI);
    this.interactToast = 'Hill Climb Timer started! Follow the spiral trail to the 45 m Summit.';
    this.interactToastTimer = 3.2;
    this.emitHud();
  }

  public resetClimbTimer(): void {
    this.climbTimerRunning = false;
    this.climbTimerSec = 0;
    this.climbTimerDone = false;
    this.emitHud();
  }

  public pauseGame(): void {
    if (this.appPhase !== 'playing') return;
    soundFx.playClick();
    this.releasePointerLock();
    this.keys.clear();
    this.joyX = 0;
    this.joyY = 0;
    this.joyAutoSprint = false;
    this.appPhase = 'paused';
    this.gameLoop.setPaused(true);
    this.emitHud();
  }

  public resumeGame(): void {
    if (this.appPhase !== 'paused') return;
    soundFx.playClick();
    this.appPhase = 'playing';
    this.gameLoop.setPaused(false);
    this.lastTime = performance.now();
    this.startRenderLoop();
    this.emitHud();
  }

  public backToMainMenu(): void {
    soundFx.playClick();
    this.releasePointerLock();
    if (this.cutsceneEngine.isActive()) {
      this.cutsceneEngine.stop();
    }
    this.dialogueLines = null;
    this.activeSafeLock = null;
    this.symbolLockOpen = false;
    this.switchReport = null;
    this.notesListReport = null;
    if (this.editor.isActive()) this.editor.exit();
    if (this.interiorEditor.isActive()) this.interiorEditor.exit();
    if (this.activeMansionInterior) this.exitMansion(true);
    if (this.activeCornerInterior) this.exitCornerStore(true);
    if (this.activeGardenInterior) this.exitGardenHouse(true);
    if (this.activeInterior) this.exitNobitaHouse(true);
    this.keys.clear();
    this.joyX = 0;
    this.joyY = 0;
    this.playTestingFromEditor = false;
    this.appPhase = 'startMenu';
    this.gameLoop.enterMainMenu();
    this.character.root.visible = false;
    this.stopRenderLoop();
    this.emitHud();
  }

  public enterEditMode(): void {
    if (this.activeInterior && !this.previewSpawnedTempInterior) {
      this.enterInteriorEditMode();
      return;
    }
    soundFx.playClick();
    this.releasePointerLock();
    this.symbolLockOpen = false;
    if (this.activeMansionInterior) this.exitMansion(true);
    if (this.activeCornerInterior) this.exitCornerStore(true);
    if (this.activeGardenInterior) this.exitGardenHouse(true);
    if (this.activeInterior) this.exitNobitaHouse(true);
    this.keys.clear();
    this.joyX = 0;
    this.joyY = 0;
    this.playTestingFromEditor = false;
    this.appPhase = 'editing';
    this.character.root.visible = false;
    this.editor.enter(this.playerPos.x, this.playerPos.z);
    this.startRenderLoop();
    this.emitHud();
  }

  public enterInteriorEditMode(): void {
    soundFx.playClick();
    this.releasePointerLock();
    if (!this.activeInterior || this.previewSpawnedTempInterior) {
      this.enterNobitaHouse();
    }
    if (!this.activeInterior) return;
    this.nobitaPreview = null;
    this.keys.clear();
    this.joyX = 0;
    this.joyY = 0;
    this.joyAutoSprint = false;
    this.appPhase = 'editingInterior';
    this.character.root.visible = false;
    const startFloor = this.playerPos.y >= 1.95 ? '2F' : '1F';
    this.interiorEditor.enter(this.activeInterior, startFloor);
    this.startRenderLoop();
    this.emitHud();
  }

  public exitInteriorEditMode(): void {
    soundFx.playPlace();
    if (this.interiorEditor.isActive()) {
      this.interiorEditor.exit();
    }
    if (this.activeInterior) {
      this.interiorGrid = new SpatialHashGrid(this.activeInterior.getColliders(), 4.0);
      this.playerPos.y = this.activeInterior.getFloorHeight(
        this.playerPos.x,
        this.playerPos.y,
        this.playerPos.z
      );
      this.velX = 0;
      this.velY = 0;
      this.velZ = 0;
      this.grounded = true;
    }
    this.appPhase = 'playing';
    this.lastTime = performance.now();
    this.character.root.visible = this.cameraMode !== 'firstPerson';
    this.startRenderLoop();
    this.emitHud();
  }

  public playTestHereFromEditor(): void {
    soundFx.playPlace();
    const pos = this.editor.getPlayHerePosition();
    this.editor.exit();
    this.appPhase = 'playing';
    this.playTestingFromEditor = true;
    this.teleportToPosition(pos.x, pos.z, pos.yaw);
    this.character.root.visible = this.cameraMode !== 'firstPerson';
    this.startRenderLoop();
    this.emitHud();
  }

  public returnToEditorFromPlayTest(): void {
    this.enterEditMode();
  }

  public setExternalPaused(paused: boolean): void {
    this.externalPaused = paused;
    if (paused) {
      this.releasePointerLock();
      this.keys.clear();
      this.joyX = 0;
      this.joyY = 0;
    } else {
      this.lastTime = performance.now();
    }
  }

  public getActiveCamera(): THREE.Camera {
    if (this.appPhase === 'editing') return this.editor.getActiveCamera();
    if (this.appPhase === 'editingInterior') return this.interiorEditor.getActiveCamera();
    if (this.appPhase === 'startMenu') return this.perspCam;
    return this.cameraMode === 'referenceIso' ? this.orthoCam : this.perspCam;
  }

  private triggerHaptic(ms = 12): void {
    if (this.settings.haptics && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(ms);
      } catch {
        // Ignore on unsupported browsers
      }
    }
  }

  public updateSettings(partial: Partial<ControllerSettings>): void {
    const prevQuality = this.settings.quality;
    this.settings = { ...this.settings, ...partial };
    soundFx.setVolume(this.settings.masterVolume);
    audioEngine.setBusVolumes({
      master: this.settings.masterVolume,
      sfx: this.settings.sfxVolume,
      ambience: this.settings.ambienceVolume,
      music: this.settings.musicVolume,
    });
    if (partial.crouchMode === 'hold' && !this.crouchHeld) {
      this.isCrouching = false;
    }
    if (partial.quality && partial.quality !== prevQuality) {
      this.applyQualityPreset(partial.quality);
    }
    this.emitHud();
  }

  private applyTimeOfDayVisuals(phase: TimeOfDayPhase): void {
    const wasNight = this.timeOfDay === 'night';
    this.timeOfDay = phase;
    this.applyOutdoorFogForTimeOfDay();
    this.world.setTimeOfDay(phase);
    const nh = this.world.getNobitaHouse();
    nh?.setTimeOfDay(phase);
    this.activeInterior?.setTimeOfDay(phase);
    this.activeGardenInterior?.setTimeOfDay(phase);
    this.activeCornerInterior?.applyTimeOfDay(phase);
    this.activeMansionInterior?.applyTimeOfDay(phase);
    if (phase === 'night') {
      if (!wasNight) {
        this.nightCreature.resetToHome('Investigating');
      }
      this.nightCreature.setActive(true);
      this.nightCreature.setDebugVisible(this.showAiDebug);
      this.sunLight.intensity = 0.38;
      this.sunLight.color.setHex(0x88aae0);
      this.hemiLight.intensity = 0.40;
      this.hemiLight.color.setHex(0x6b82b5);
    } else if (phase === 'dusk') {
      this.nightCreature.setActive(false);
      this.sunLight.intensity = 1.02;
      this.sunLight.color.setHex(0xff9c5c);
      this.hemiLight.intensity = 0.54;
      this.hemiLight.color.setHex(0xffcfb0);
    } else {
      this.nightCreature.setActive(false);
      this.sunLight.intensity = 1.24;
      this.sunLight.color.setHex(0xffeec8);
      this.hemiLight.intensity = 0.46;
      this.hemiLight.color.setHex(0xc0dffb);
    }
  }

  public setTimeOfDay(phase: TimeOfDayPhase): void {
    this.applyTimeOfDayVisuals(phase);
    gameEventBus.emit('timeChange', { phase });
    this.emitHud();
  }

  public toggleNoiseRings(): void {
    this.noiseRings.setEnabled(!this.noiseRings.isEnabled());
    this.emitHud();
  }

  public toggleShowInteractables(): void {
    this.interactHelper.setShowDebug(!this.interactHelper.isShowDebug());
    this.emitHud();
  }

  public toggleAiDebug(): void {
    this.showAiDebug = !this.showAiDebug;
    this.houseCreature.setDebugVisible(this.showAiDebug);
    this.house2Creature.setDebugVisible(this.showAiDebug);
    this.house3Creature.setDebugVisible(this.showAiDebug);
    this.house4Creature.setDebugVisible(this.showAiDebug);
    this.nightCreature.setDebugVisible(this.showAiDebug);
    for (let i = 0; i < this.devSpawnedCreatures.length; i++) {
      this.devSpawnedCreatures[i].creature.setDebugVisible(this.showAiDebug);
    }
    this.interactToast = this.showAiDebug
      ? 'AI Senses & Debug ON (Vision cone, hearing radius, A* path & archetype state)'
      : 'AI Senses & Debug OFF';
    this.interactToastTimer = 2.4;
    this.emitHud();
  }

  /**
   * Task 6 Dev Menu: spawn any archetype (or the School Finale Pair) near the player
   * in whichever scene (outdoor town, House 1, House 2, or House 3) is currently active.
   */
  public devSpawnArchetype(kind: CreatureArchetypeId | 'finale_pair'): void {
    const showingH4 = this.activeMansionInterior !== null && !this.cutsceneSpawnedTempMansion;
    const showingH3 = this.activeCornerInterior !== null;
    const showingH2 = this.activeGardenInterior !== null;
    const showingH1 = this.activeInterior !== null && !this.previewSpawnedTempInterior;
    const indoor = showingH4 || showingH3 || showingH2 || showingH1;
    const targetScene =
      showingH4 && this.activeMansionInterior
        ? this.activeMansionInterior.scene
        : showingH3 && this.activeCornerInterior
          ? this.activeCornerInterior.scene
          : showingH2 && this.activeGardenInterior
            ? this.activeGardenInterior.scene
            : showingH1 && this.activeInterior
              ? this.activeInterior.scene
              : this.scene;

    const list: CreatureArchetypeId[] =
      kind === 'finale_pair'
        ? [...FINALE_PAIR_SPEC.patrolArchetypes, FINALE_PAIR_SPEC.bossPlaceholder]
        : [kind];

    const fwdX = -Math.sin(this.lookYaw);
    const fwdZ = -Math.cos(this.lookYaw);
    const rightX = Math.cos(this.lookYaw);
    const rightZ = -Math.sin(this.lookYaw);

    for (let i = 0; i < list.length; i++) {
      const arch = list[i];
      const lateral = (i - (list.length - 1) * 0.5) * 1.15;
      const dist = indoor ? 2.4 : 4.2;
      let sx = this.playerPos.x + fwdX * dist + rightX * lateral;
      let sz = this.playerPos.z + fwdZ * dist + rightZ * lateral;
      let sy = this.playerPos.y;

      if (showingH4 && this.activeMansionInterior) {
        const floor = sy <= -1.4 ? 'BASEMENT' : sy >= 2.2 ? '2F' : '1F';
        const nav = this.activeMansionInterior.navGrid;
        if (!nav.isSegmentWalkable(floor, this.playerPos.x, this.playerPos.z, sx, sz)) {
          sx = this.playerPos.x + fwdX * 1.1;
          sz = this.playerPos.z + fwdZ * 1.1;
          if (!nav.isSegmentWalkable(floor, this.playerPos.x, this.playerPos.z, sx, sz)) {
            sx = this.playerPos.x;
            sz = this.playerPos.z;
          }
        }
        sy = this.activeMansionInterior.getFloorHeight(sx, sz, sy);
      } else if (showingH3 && this.activeCornerInterior) {
        const floor = sy >= 5.0 ? 'ATTIC' : sy >= 2.2 ? '2F' : '1F';
        const nav = this.activeCornerInterior.navGrid;
        if (!nav.isSegmentWalkable(floor, this.playerPos.x, this.playerPos.z, sx, sz)) {
          sx = this.playerPos.x + fwdX * 1.1;
          sz = this.playerPos.z + fwdZ * 1.1;
          if (!nav.isSegmentWalkable(floor, this.playerPos.x, this.playerPos.z, sx, sz)) {
            sx = this.playerPos.x;
            sz = this.playerPos.z;
          }
        }
        sy = this.activeCornerInterior.getFloorHeight(sx, sz, sy);
      } else if (showingH2 && this.activeGardenInterior) {
        const floor = sy >= 2.2 ? '2F' : '1F';
        const nav = this.activeGardenInterior.navGrid;
        if (!nav.isSegmentWalkable(floor, this.playerPos.x, this.playerPos.z, sx, sz)) {
          sx = this.playerPos.x + fwdX * 1.1;
          sz = this.playerPos.z + fwdZ * 1.1;
          if (!nav.isSegmentWalkable(floor, this.playerPos.x, this.playerPos.z, sx, sz)) {
            sx = this.playerPos.x;
            sz = this.playerPos.z;
          }
        }
        sy = this.activeGardenInterior.getFloorHeight(sx, sy, sz);
      } else if (showingH1 && this.activeInterior) {
        const floor = sy >= 2.2 ? '2F' : '1F';
        const nav = this.activeInterior.getNavGrid();
        if (!nav.isSegmentWalkable(floor, this.playerPos.x, this.playerPos.z, sx, sz)) {
          sx = this.playerPos.x + fwdX * 1.1;
          sz = this.playerPos.z + fwdZ * 1.1;
          if (!nav.isSegmentWalkable(floor, this.playerPos.x, this.playerPos.z, sx, sz)) {
            sx = this.playerPos.x;
            sz = this.playerPos.z;
          }
        }
        sy = this.activeInterior.getFloorHeight(sx, sy, sz);
      } else {
        sy = this.world.getGroundHeight(sx, sz);
      }

      this.devSpawnCounter += 1;
      const archLabel =
        arch === 'generic' ? NAMES.creatures.houseMascot : NAMES.archetypes[arch];
      const c = new Creature({
        id: `dev_${arch}_${this.devSpawnCounter}`,
        label: archLabel,
        archetype: arch,
        role: indoor ? 'house_sleeper' : 'night_patrol',
        indoor,
        spawnPos: { x: sx, y: sy, z: sz },
        spawnYaw: Math.atan2(this.playerPos.x - sx, this.playerPos.z - sz),
        initialState: 'Investigating',
        streetGraph: this.streetGraph,
      });
      c.setQuality(this.settings.quality);
      targetScene.add(c.root);
      c.attachDebugToScene(targetScene);
      c.setActive(true);
      c.setDebugVisible(this.showAiDebug);
      this.devSpawnedCreatures.push({ creature: c, scene: targetScene });

      // Automatically deploy a security camera + laser test rig when spawning The Collector outside Mansion
      if (arch === 'collector' && !showingH4) {
        if (this.devSecurityCameras) {
          this.devSecurityCameras.system.dispose();
          this.devSecurityCameras = null;
        }
        const camSys = new SecurityCameraSystem();
        camSys.populateTestRig(
          { x: this.playerPos.x + fwdX * 1.4, y: this.playerPos.y, z: this.playerPos.z + fwdZ * 1.4 },
          indoor
        );
        targetScene.add(camSys.root);
        this.devSecurityCameras = { system: camSys, scene: targetScene, indoor };
      }
    }

    const label =
      kind === 'finale_pair'
        ? NAMES.archetypes.finale_pair
        : kind === 'generic'
          ? NAMES.creatures.houseMascot
          : NAMES.archetypes[kind];
    this.interactToast =
      kind === 'collector'
        ? `Spawned ${label} + Security Cameras & Laser Rig`
        : `Spawned ${label}`;
    this.interactToastTimer = 2.8;
    this.emitHud();
  }

  /** Dev Testing Mode: player cannot die and all creatures remain asleep and never chase. */
  public toggleDevTestingMode(): void {
    this.devTestingMode = !this.devTestingMode;
    this.gameLoop.setDevInvincible(this.devTestingMode);
    if (this.devTestingMode) {
      this.putAllCreaturesToSleep();
      this.currentRedAlert01 = 0;
      this.currentBlur01 = 0;
      this.currentMusicThreat = 'calm';
      this.activeVocalMode = 'none';
      this.activeVocalProx01 = 0;
      this.interactToast = 'Dev Testing Mode ON — Invincible & All Monsters Sleeping';
    } else {
      this.interactToast = 'Dev Testing Mode OFF — Normal Gameplay Restored';
    }
    this.interactToastTimer = 2.8;
    this.emitHud();
  }

  private putAllCreaturesToSleep(): void {
    const allCreatures: Creature[] = [
      this.houseCreature,
      this.house2Creature,
      this.house3Creature,
      this.house4Creature,
      this.nightCreature,
      ...this.devSpawnedCreatures.map((e) => e.creature),
    ];
    for (let i = 0; i < allCreatures.length; i++) {
      if (allCreatures[i].getState() !== 'Sleeping') {
        allCreatures[i].forceState('Sleeping');
      }
    }
  }

  /** Task 6 Dev Menu: force all active creatures in the current scene into a specific AI state. */
  public devForceCreatureState(state: CreatureState): void {
    const active = this.getActiveCreaturesInCurrentScene();
    for (let i = 0; i < active.length; i++) {
      active[i].forceState(state, this.playerPos);
    }
    this.interactToast =
      active.length > 0
        ? `Forced ${active.length} creature(s) -> ${state}`
        : 'No active creature in current scene';
    this.interactToastTimer = 2.2;
    this.emitHud();
  }

  /** Task 6 Dev Menu: remove all dev-spawned archetypes and security camera test rigs. */
  public devClearSpawnedCreatures(silent = false): void {
    for (let i = 0; i < this.devSpawnedCreatures.length; i++) {
      const entry = this.devSpawnedCreatures[i];
      entry.scene.remove(entry.creature.root);
      entry.creature.dispose();
    }
    this.devSpawnedCreatures.length = 0;
    if (this.devSecurityCameras) {
      this.devSecurityCameras.system.dispose();
      this.devSecurityCameras = null;
    }
    this.activeMansionInterior?.setRedAlert(0);
    this.activeCornerInterior?.setRedAlert(0);
    this.activeGardenInterior?.setRedAlert(0);
    this.activeInterior?.setRedAlert(0);
    this.currentRedAlert01 = 0;
    this.lastRedAlertToastActive = false;
    if (!silent) {
      this.interactToast = 'Cleared spawned archetypes & cameras';
      this.interactToastTimer = 2.0;
      this.emitHud();
    }
  }

  private clearDevEntitiesForScene(scene: THREE.Scene): void {
    for (let i = this.devSpawnedCreatures.length - 1; i >= 0; i--) {
      if (this.devSpawnedCreatures[i].scene === scene) {
        scene.remove(this.devSpawnedCreatures[i].creature.root);
        this.devSpawnedCreatures[i].creature.dispose();
        this.devSpawnedCreatures.splice(i, 1);
      }
    }
    if (this.devSecurityCameras && this.devSecurityCameras.scene === scene) {
      this.devSecurityCameras.system.dispose();
      this.devSecurityCameras = null;
    }
  }

  private getActiveCreaturesInCurrentScene(): Creature[] {
    const list: Creature[] = [];
    const showingH4 = this.activeMansionInterior !== null && !this.cutsceneSpawnedTempMansion;
    const showingH3 = this.activeCornerInterior !== null;
    const showingH2 = this.activeGardenInterior !== null;
    const showingH1 = this.activeInterior !== null && !this.previewSpawnedTempInterior;
    const activeScene =
      showingH4 && this.activeMansionInterior
        ? this.activeMansionInterior.scene
        : showingH3 && this.activeCornerInterior
          ? this.activeCornerInterior.scene
          : showingH2 && this.activeGardenInterior
            ? this.activeGardenInterior.scene
            : showingH1 && this.activeInterior
              ? this.activeInterior.scene
              : this.scene;

    if (showingH1 && this.houseCreature.isActive()) list.push(this.houseCreature);
    if (showingH2 && this.house2Creature.isActive()) list.push(this.house2Creature);
    if (showingH3 && this.house3Creature.isActive()) list.push(this.house3Creature);
    if (showingH4 && this.house4Creature.isActive()) list.push(this.house4Creature);
    if (!showingH1 && !showingH2 && !showingH3 && !showingH4 && this.nightCreature.isActive()) list.push(this.nightCreature);

    for (let i = 0; i < this.devSpawnedCreatures.length; i++) {
      const entry = this.devSpawnedCreatures[i];
      if (entry.scene === activeScene && entry.creature.isActive()) {
        list.push(entry.creature);
      }
    }
    return list;
  }

  private notifyCreaturesPlayerHid(spotId: string, roomId?: string): void {
    const active = this.getActiveCreaturesInCurrentScene();
    for (let i = 0; i < active.length; i++) {
      active[i].recordPlayerHideSpot(spotId, roomId);
    }
  }

  private accumulateCreatureFrameEffect(
    creature: Creature,
    eff: CreatureArchetypeFrameEffect,
    inSafeZone: boolean
  ): void {
    const cState = creature.getState();
    const d = creature.position.distanceTo(this.playerPos);
    if (cState !== 'Sleeping') {
      this.nearestCreatureDist = Math.min(this.nearestCreatureDist, d);
      if (cState === 'Chasing') {
        this.currentMusicThreat = 'chase';
        const warp = THREE.MathUtils.clamp(1 - d / 13.5, 0.35, 1.0);
        this.currentLensWarp01 = Math.max(this.currentLensWarp01, warp);
      } else if (
        !inSafeZone &&
        (cState === 'Suspicious' ||
          cState === 'Investigating' ||
          cState === 'Searching' ||
          d < 12.0)
      ) {
        if (this.currentMusicThreat !== 'chase') {
          this.currentMusicThreat = 'tension';
        }
        const warp = THREE.MathUtils.clamp(1 - d / 10.5, 0, 0.62);
        this.currentLensWarp01 = Math.max(this.currentLensWarp01, warp);
      }
    }

    this.activeStaminaDrainMult = Math.max(this.activeStaminaDrainMult, eff.staminaDrainMult);
    this.activeScreenShake01 = Math.max(this.activeScreenShake01, eff.screenShake01);
    this.currentBlur01 = Math.max(this.currentBlur01, eff.screenBlur01);
    this.currentRedAlert01 = Math.max(this.currentRedAlert01, eff.redAlert01);

    if (eff.vocalMode !== 'none' && eff.vocalProximity01 > this.activeVocalProx01) {
      this.activeVocalMode = eff.vocalMode;
      this.activeVocalProx01 = eff.vocalProximity01;
    }
  }

  public setDifficulty(level: DifficultyLevel): void {
    this.difficulty = level;
    const preset = GAME_CONFIG.difficulty.presets[level];
    this.interactToast = `Difficulty: ${preset.label}`;
    this.interactToastTimer = 2.0;
    this.emitHud();
  }

  private onHouseCreatureWoke(): void {
    this.gameLoop.notifyHouseCreatureWoken(this.difficulty);
    this.triggerFlashlightFlicker(1.2);
    this.triggerHaptic(24);
    this.storyManager.onCreatureWake('house_sleeper');
  }

  private onHouse2CreatureWokeOrSaw(): void {
    this.storyManager.recordCreatureSeen('hostess');
    this.gameLoop.notifyHouseCreatureWoken(this.difficulty);
    this.triggerFlashlightFlicker(1.4);
    this.triggerHaptic(26);
    // POWER EVENT: first time the House 2 creature wakes or sees the player, trip the breaker!
    const h2State = this.gameLoop.getHouse2SaveState();
    if (this.activeGardenInterior && !h2State.breakerEventFired) {
      this.activeGardenInterior.tripBreaker(false);
      this.gameLoop.saveHouse2State({
        breakerTripped: true,
        breakerEventFired: true,
      });
    }
    this.emitHud();
  }

  private onHouse3CreatureWokeOrSaw(): void {
    this.storyManager.recordCreatureSeen('crooner');
    this.gameLoop.notifyHouseCreatureWoken(this.difficulty);
    this.triggerFlashlightFlicker(1.1);
    this.triggerHaptic(28);
    this.emitHud();
  }

  private onHouse4CreatureWokeOrSaw(): void {
    this.storyManager.recordCreatureSeen('collector');
    this.gameLoop.notifyHouseCreatureWoken(this.difficulty);
    this.triggerFlashlightFlicker(1.2);
    this.triggerHaptic(28);
    this.emitHud();
  }

  private handleCreatureCatch(creature: Creature): void {
    if (this.devTestingMode) return;
    if (this.gameLoop.getState() === 'Caught' || this.gameLoop.getState() === 'DaySummary') return;
    const pm = this.getActivePropManager();
    if (pm.isHiding()) {
      pm.exitHiding();
    }
    this.activeSafeLock = null;
    this.symbolLockOpen = false;
    creature.getHeadWorldPosition(this.jumpScareLookPos);
    this.jumpScareShakeTimer = GAME_CONFIG.time.caughtFlashSec;
    audioEngine.playSfx('creature_jumpscare', this.playerPos, 1.15);
    this.triggerHaptic(85);
    this.gameLoop.triggerCaughtByCreature(creature.id, this.playerPos);
    this.emitHud();
  }

  public setCrouchInput(held: boolean): void {
    if (
      this.appPhase !== 'playing' ||
      this.externalPaused ||
      this.dialogueLines !== null ||
      this.cutsceneEngine.isActive()
    ) {
      return;
    }
    if (this.settings.crouchMode === 'hold') {
      this.crouchHeld = held;
      this.isCrouching = held;
    } else if (held) {
      this.isCrouching = !this.isCrouching;
    }
    this.gameLoop.tryTriggerTutorial('crouch');
    this.triggerHaptic(8);
    this.emitHud();
  }

  /**
   * Torch Toggle (default) / Hold input handler.
   * - Gated until Haru gives the player the torch in Cutscene C2.
   * - In Toggle mode: acts ONLY on pressed=true, flipping flashlightOn with click sound. Never turns off on release.
   * - In Hold mode: follows pressed state.
   * - Flashlight state persists across opening/closing Pause or Settings menus!
   */
  public handleFlashlightInput(pressed: boolean): void {
    if (
      this.appPhase !== 'playing' ||
      this.externalPaused ||
      this.dialogueLines !== null ||
      this.cutsceneEngine.isActive()
    ) {
      return;
    }
    if (!this.storyManager.isTorchUnlocked()) {
      if (pressed) {
        this.interactToast = `You don't have a torch yet — climb to ${NAMES.hubShrine} to meet ${NAMES.survivor}.`;
        this.interactToastTimer = 3.0;
        this.emitHud();
      }
      return;
    }
    if (this.settings.torchMode === 'toggle') {
      if (!pressed) return;
      this.flashlightOn = !this.flashlightOn;
      audioEngine.playSfx('flashlight', this.playerPos, 0.85, 1.5);
      this.triggerHaptic(8);
      this.gameLoop.tryTriggerTutorial('torch');
      this.emitHud();
    } else {
      if (this.flashlightOn !== pressed) {
        this.flashlightOn = pressed;
        audioEngine.playSfx('flashlight', this.playerPos, 0.85, 1.5);
        this.triggerHaptic(8);
        if (pressed) this.gameLoop.tryTriggerTutorial('torch');
        this.emitHud();
      }
    }
  }

  public setFlashlightHeld(pressed: boolean): void {
    this.handleFlashlightInput(pressed);
  }

  /** Hook for future horror/power-drop moments to flicker the handheld flashlight. */
  public triggerFlashlightFlicker(durationSec = 1.6): void {
    this.flashlightFlickerTimer = Math.max(this.flashlightFlickerTimer, durationSec);
  }

  public requestPointerLock(): void {
    if (this.appPhase !== 'playing' || this.externalPaused) return;
    if (this.cameraMode === 'referenceIso') return;
    try {
      const el = this.renderer.domElement;
      if (document.pointerLockElement !== el && typeof el.requestPointerLock === 'function') {
        const res = el.requestPointerLock() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      }
    } catch {
      // Fallback drag-look
    }
  }

  public releasePointerLock(): void {
    try {
      if (document.pointerLockElement && typeof document.exitPointerLock === 'function') {
        document.exitPointerLock();
      }
    } catch {
      // Ignore
    }
  }

  private updateOrthoCamera(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    const aspect = w / h;
    this.orthoCam.left = (-this.isoFrustum * aspect) / 2;
    this.orthoCam.right = (this.isoFrustum * aspect) / 2;
    this.orthoCam.top = this.isoFrustum / 2;
    this.orthoCam.bottom = -this.isoFrustum / 2;
    this.orthoCam.updateProjectionMatrix();

    this.orthoCam.position.set(
      this.isoTarget.x + (REFERENCE_CAMERA.position[0] - REFERENCE_CAMERA.lookAt[0]),
      this.isoTarget.y + (REFERENCE_CAMERA.position[1] - REFERENCE_CAMERA.lookAt[1]),
      this.isoTarget.z + (REFERENCE_CAMERA.position[2] - REFERENCE_CAMERA.lookAt[2])
    );
    this.orthoCam.lookAt(this.isoTarget);
  }

  public setCameraMode(mode: CameraMode): void {
    if (this.cameraMode === mode) return;
    if (mode === 'firstPerson' || mode === 'thirdPerson') {
      this.lastPlayMode = mode;
    }
    if (mode === 'freeFly') {
      this.flyPos.copy(this.perspCam.position);
    } else if (mode === 'referenceIso') {
      this.releasePointerLock();
      this.isoTarget.set(...REFERENCE_CAMERA.lookAt);
      this.isoFrustum = REFERENCE_CAMERA.frustumSize;
      this.updateOrthoCamera();
    }

    if (mode !== 'nobitaPreview') {
      if (this.previewSpawnedTempInterior && this.activeInterior) {
        this.activeInterior.dispose();
        this.activeInterior = null;
        this.interiorGrid = null;
      }
      this.previewSpawnedTempInterior = false;
      this.nobitaPreview = null;
    }

    this.cameraMode = mode;
    this.character.root.visible =
      this.appPhase === 'playing' && mode !== 'firstPerson' && mode !== 'nobitaPreview';

    if (mode === 'thirdPerson') {
      this.lookPitch = THREE.MathUtils.clamp(this.lookPitch, TP_PITCH_MIN, TP_PITCH_MAX);
      this.tpCurrentDist = TP_DESIRED_DIST;
    } else if (mode === 'firstPerson') {
      this.lookPitch = THREE.MathUtils.clamp(this.lookPitch, -FP_PITCH_LIMIT, FP_PITCH_LIMIT);
    }

    this.triggerHaptic(10);
    this.emitHud();
  }

  // ==========================================================================
  // GTA-STYLE ISOLATED NOBITA HOUSE INTERIOR ENTER / EXIT
  // ==========================================================================
  public enterNobitaHouse(fromBackDoor = false): void {
    if (this.activeInterior && !this.previewSpawnedTempInterior) return;
    if (this.activeMansionInterior) this.exitMansion(true);
    if (this.activeCornerInterior) this.exitCornerStore(true);
    if (this.activeGardenInterior) this.exitGardenHouse(true);
    this.compareRefS1Active = false;
    this.compareRefH3Active = false;
    this.compareRefH4Active = false;
    if (this.activeInterior && this.previewSpawnedTempInterior) {
      this.activeInterior.dispose();
      this.activeInterior = null;
      this.previewSpawnedTempInterior = false;
    }
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.activeInterior = new NobitaInteriorScene(this.settings.quality, maxAniso, this.timeOfDay === 'night');
    this.activeInterior.scene.environment = this.studioEnvMap;
    this.activeInterior.scene.environmentIntensity = 0.24;
    this.activeInterior.setTimeOfDay(this.timeOfDay);
    this.activeInterior.setNavOverlayVisible(this.showWalkableGrid);
    // Sync already-collected/delivered gadget parts, lore notes & Task 2C persisted prop states
    this.activeInterior.setCollectedPartIds(
      this.gameLoop.getCollectedOrDeliveredIdsForHouse('house1')
    );
    this.activeInterior.setCollectedNoteIds(this.storyManager.getCollectedNoteIds());
    this.activeInterior.applyPropSaveState(this.gameLoop.getPropSaveState());
    this.activeInterior.propManager.setCallbacks({
      onStateChanged: () => {
        if (this.activeInterior) {
          this.gameLoop.savePropState(this.activeInterior.exportPropSaveState());
        }
      },
      onRequestHide: (spot) => {
        if (!this.activeInterior) return;
        this.tmpEyePos.set(
          this.playerPos.x,
          this.playerPos.y + this.currentEyeHeight,
          this.playerPos.z
        );
        this.activeInterior.propManager.enterHiding(spot, this.tmpEyePos, this.lookYaw, this.lookPitch);
        this.notifyCreaturesPlayerHid(spot.id, spot.room);
        this.keys.clear();
        this.joyX = 0;
        this.joyY = 0;
        this.velX = 0;
        this.velZ = 0;
        this.emitHud();
      },
      onKeyCollected: () => {
        this.triggerHaptic(18);
        this.emitHud();
      },
      onCustomToast: (msg) => {
        this.interactToast = msg;
        this.interactToastTimer = 3.2;
        this.emitHud();
      },
    });
    this.interiorGrid = new SpatialHashGrid(this.activeInterior.getColliders(), 4.0);

    // Move player character, helpers & House 1 sleeping creature into isolated interior scene
    this.scene.remove(this.character.root);
    this.activeInterior.scene.add(this.character.root);
    this.activeInterior.scene.add(this.houseCreature.root);
    this.houseCreature.attachDebugToScene(this.activeInterior.scene);
    this.houseCreature.setActive(true);
    this.houseCreature.setDebugVisible(this.showAiDebug);
    this.cutsceneEngine.attachIndoorScene(this.activeInterior.scene);
    this.attachHelpersToScene(this.activeInterior.scene);
    this.interactHelper.markDebugDirty();

    const sp = this.activeInterior.getSpawnPos(fromBackDoor);
    this.playerPos.set(sp.x, sp.y, sp.z);
    this.velX = 0;
    this.velY = 0;
    this.velZ = 0;
    this.grounded = true;
    this.playerYaw = sp.yaw;
    this.lookYaw = fromBackDoor ? Math.PI * 0.5 : Math.PI;
    this.lookPitch = -0.02;
    this.character.root.position.copy(this.playerPos);
    this.character.root.rotation.y = this.playerYaw;
    this.nobitaPreview = null;
    if (this.cameraMode !== 'firstPerson' && this.cameraMode !== 'thirdPerson') {
      this.cameraMode = this.lastPlayMode;
    }
    this.character.root.visible = this.cameraMode !== 'firstPerson';
    this.interactToast = fromBackDoor
      ? `Entered ${NAMES.houses.house1} via Rear Garden Annex.`
      : `Entered ${NAMES.houses.house1} — search drawers for repair parts!`;
    this.interactToastTimer = 3.2;
    audioEngine.playSfx('door_hinge', this.playerPos, 0.85, GAME_CONFIG.noiseRadii.hingeDoor);
    if (this.timeOfDay !== 'day') {
      this.gameLoop.tryTriggerTutorial('torch');
    } else {
      this.gameLoop.tryTriggerTutorial('switch');
    }
    this.storyManager.onHouseEntered('house1');
    this.emitHud();
  }

  public exitNobitaHouse(silent = false, exitVia: 'front' | 'back' = 'front'): void {
    if (!this.activeInterior) return;
    if (this.activeInterior.propManager.isHiding()) {
      this.activeInterior.propManager.exitHiding();
    }
    audioEngine.setMuffled(false);
    this.gameLoop.savePropState(this.activeInterior.exportPropSaveState());
    this.cutsceneEngine.attachIndoorScene(null);
    this.activeInterior.scene.remove(this.character.root);
    this.activeInterior.scene.remove(this.houseCreature.root);
    this.houseCreature.detachDebugFromScene();
    this.houseCreature.setActive(false);
    this.scene.add(this.character.root);
    this.attachHelpersToScene(this.scene);
    this.interactHelper.markDebugDirty();
    this.clearDevEntitiesForScene(this.activeInterior.scene);
    // Immediately free all interior GPU memory!
    this.activeInterior.dispose();
    this.activeInterior = null;
    this.interiorGrid = null;
    this.previewSpawnedTempInterior = false;
    this.cutsceneSpawnedTempInterior = false;
    this.nobitaPreview = null;

    const nh = this.world.getNobitaHouse();
    const out = nh
      ? exitVia === 'back'
        ? nh.getSpawnOutsideBackDoorPos()
        : nh.getSpawnOutsideDoorPos()
      : { x: 26.2, z: 3.8, yaw: -Math.PI / 2 };
    this.playerPos.set(out.x, this.world.getGroundHeight(out.x, out.z), out.z);
    this.velX = 0;
    this.velY = 0;
    this.velZ = 0;
    this.grounded = true;
    this.playerYaw = out.yaw;
    this.lookYaw = out.yaw + Math.PI;
    this.lookPitch = -0.04;
    this.character.root.position.copy(this.playerPos);
    this.character.root.rotation.y = this.playerYaw;
    if (this.cameraMode === 'nobitaPreview') {
      this.cameraMode = this.lastPlayMode;
    }
    this.character.root.visible = this.appPhase === 'playing' && this.cameraMode !== 'firstPerson';
    if (!silent) {
      this.interactToast =
        exitVia === 'back'
          ? 'Stepped out into the rear garden.'
          : 'Stepped back outside into Tsukimidai.';
      this.interactToastTimer = 2.5;
      audioEngine.playSfx('door_hinge', this.playerPos, 0.82, GAME_CONFIG.noiseRadii.hingeDoor);
    }
    this.emitHud();
  }

  // ==========================================================================
  // TASK 5: HOUSE 2 — THE GARDEN HOUSE (house2_garden) ENTER / EXIT & PUZZLES
  // ==========================================================================
  public enterGardenHouse(entryVia: House2ExitKind = 'front', skipCutsceneCheck = false): void {
    if (this.activeGardenInterior) return;
    if (this.activeInterior) {
      this.exitNobitaHouse(true);
    }
    if (this.activeCornerInterior) {
      this.exitCornerStore(true);
    }
    if (this.activeMansionInterior) {
      this.exitMansion(true);
    }
    this.compareRefS1Active = false;
    this.compareRefH3Active = false;
    this.compareRefH4Active = false;
    if (this.outdoorHideManager.isHiding()) {
      this.outdoorHideManager.exitHiding();
    }

    // Play Cutscene C3_2 (20 s golden-hour push through the garden) once on first entry!
    if (!skipCutsceneCheck && !this.storyManager.hasFlag('trig_house2_entered')) {
      this.pendingHouse2Entry = entryVia;
      this.storyManager.onHouseEntered('house2_garden');
      return;
    }

    this.activeGardenInterior = new GardenHouseInteriorScene(this.settings.quality);
    this.activeGardenInterior.scene.environment = this.studioEnvMap;
    this.activeGardenInterior.scene.environmentIntensity = 0.24;
    this.activeGardenInterior.setTimeOfDay(this.timeOfDay);
    this.activeGardenInterior.setWalkableGridVisible(this.showWalkableGrid);
    this.activeGardenInterior.setCollectedPartIds(
      this.gameLoop.getCollectedOrDeliveredIdsForHouse('house2_garden')
    );
    this.activeGardenInterior.setCollectedNoteIds(this.storyManager.getCollectedNoteIds());

    const h2Save = this.gameLoop.getHouse2SaveState();
    this.activeGardenInterior.propManager.applySavedState(
      h2Save.propStates,
      h2Save.unlockedProps,
      this.gameLoop.hasKey('small_brass_key'),
      this.gameLoop.getOwnedKeys()
    );
    if (h2Save.unlockedProps?.['h2_study_safe']) {
      this.activeGardenInterior.unlockWallSafe(true);
    }
    if (h2Save.breakerTripped) {
      this.activeGardenInterior.tripBreaker(true);
    }

    this.activeGardenInterior.propManager.setCallbacks({
      onStateChanged: () => {
        if (!this.activeGardenInterior) return;
        const exp = this.activeGardenInterior.propManager.exportSavedState();
        this.gameLoop.saveHouse2State({
          propStates: exp.propStates,
          unlockedProps: exp.unlockedProps,
        });
        for (const k of exp.keysOwned) {
          this.gameLoop.grantKey(k);
        }
        this.interiorGrid = new SpatialHashGrid(this.activeGardenInterior.getColliders(), 4.0);
        this.emitHud();
      },
      onRequestHide: (spot) => {
        if (!this.activeGardenInterior) return;
        this.tmpEyePos.set(
          this.playerPos.x,
          this.playerPos.y + this.currentEyeHeight,
          this.playerPos.z
        );
        this.activeGardenInterior.propManager.enterHiding(spot, this.tmpEyePos, this.lookYaw, this.lookPitch);
        this.notifyCreaturesPlayerHid(spot.id, spot.room);
        this.keys.clear();
        this.joyX = 0;
        this.joyY = 0;
        this.velX = 0;
        this.velZ = 0;
        this.emitHud();
      },
      onKeyCollected: (keyId) => {
        if (keyId) this.gameLoop.grantKey(keyId);
        this.triggerHaptic(18);
        this.emitHud();
      },
      onCustomToast: (msg) => {
        this.interactToast = msg;
        this.interactToastTimer = 3.2;
        this.emitHud();
      },
    });

    this.activeGardenInterior.setCallbacks({
      onCollectPart: (partId, label) => {
        const picked = this.gameLoop.pickupPart(partId, 'house2_garden');
        if (picked) {
          this.triggerHaptic(18);
          this.interactToast = `Collected ${label}!`;
          this.interactToastTimer = 3.2;
          this.emitHud();
        }
      },
      onCollectNote: (noteId) => {
        const res = this.storyManager.collectNote(noteId);
        this.triggerHaptic(14);
        if (res.note) {
          this.interactToast = `New note: ${res.note.title} (House 2: ${res.count}/${res.total})`;
          this.interactToastTimer = 3.4;
        }
        this.emitHud();
      },
      onOpenSafeLock: () => {
        this.releasePointerLock();
        this.keys.clear();
        this.joyX = 0;
        this.joyY = 0;
        this.activeSafeLock = {
          id: 'h2_study_safe',
          title: 'Study Wall Safe',
          targetCode: '071',
        };
        this.emitHud();
      },
      onBreakerChanged: (isOut) => {
        this.gameLoop.saveHouse2State({ breakerTripped: isOut });
        this.emitHud();
      },
      onRequestExit: (exitVia) => {
        this.exitGardenHouse(false, exitVia);
      },
      onToast: (msg) => {
        this.interactToast = msg;
        this.interactToastTimer = 3.4;
        this.emitHud();
      },
    });

    this.interiorGrid = new SpatialHashGrid(this.activeGardenInterior.getColliders(), 4.0);

    // Move character, helpers & House 2 creature into isolated House 2 interior scene
    this.scene.remove(this.character.root);
    this.activeGardenInterior.scene.add(this.character.root);
    this.activeGardenInterior.scene.add(this.house2Creature.root);
    this.house2Creature.attachDebugToScene(this.activeGardenInterior.scene);
    this.house2Creature.setActive(true);
    this.house2Creature.setDebugVisible(this.showAiDebug);
    this.attachHelpersToScene(this.activeGardenInterior.scene);
    this.interactHelper.markDebugDirty();

    const sp = this.activeGardenInterior.getSpawnPoint(entryVia);
    this.playerPos.set(sp.x, sp.y, sp.z);
    this.velX = 0;
    this.velY = 0;
    this.velZ = 0;
    this.grounded = true;
    this.playerYaw = sp.yaw;
    this.lookYaw = sp.yaw;
    this.lookPitch = -0.02;
    this.character.root.position.copy(this.playerPos);
    this.character.root.rotation.y = this.playerYaw;
    this.nobitaPreview = null;
    if (this.cameraMode !== 'firstPerson' && this.cameraMode !== 'thirdPerson') {
      this.cameraMode = this.lastPlayMode;
    }
    this.character.root.visible = this.cameraMode !== 'firstPerson';
    this.interactToast = `Entered ${NAMES.houses.house2} — find all 4 relay parts!`;
    this.interactToastTimer = 3.2;
    audioEngine.playSfx('door_hinge', this.playerPos, 0.85, GAME_CONFIG.noiseRadii.hingeDoor);
    this.emitHud();
  }

  public exitGardenHouse(silent = false, exitVia: House2ExitKind = 'front'): void {
    if (!this.activeGardenInterior) return;
    if (this.activeGardenInterior.propManager.isHiding()) {
      this.activeGardenInterior.propManager.exitHiding();
    }
    this.activeSafeLock = null;
    this.cancelInteractHold();
    audioEngine.setMuffled(false);

    const exp = this.activeGardenInterior.propManager.exportSavedState();
    const unlockedMap: Record<string, boolean> = { ...exp.unlockedProps };
    if (this.activeGardenInterior.isWallSafeUnlocked()) {
      unlockedMap['h2_study_safe'] = true;
    }
    this.gameLoop.saveHouse2State({
      propStates: exp.propStates,
      unlockedProps: unlockedMap,
      breakerTripped: this.activeGardenInterior.isPowerOut(),
    });

    this.activeGardenInterior.scene.remove(this.character.root);
    this.activeGardenInterior.scene.remove(this.house2Creature.root);
    this.house2Creature.detachDebugFromScene();
    this.house2Creature.setActive(false);
    this.scene.add(this.character.root);
    this.attachHelpersToScene(this.scene);
    this.interactHelper.markDebugDirty();

    this.clearDevEntitiesForScene(this.activeGardenInterior.scene);
    this.activeGardenInterior.dispose();
    this.activeGardenInterior = null;
    this.interiorGrid = null;

    const gh = this.world.getGardenHouse();
    const out = gh
      ? gh.getSpawnOutsidePos(exitVia)
      : { pos: new THREE.Vector3(-4.65, 0, -16.95), yaw: 0 };
    this.playerPos.set(out.pos.x, this.world.getGroundHeight(out.pos.x, out.pos.z), out.pos.z);
    this.velX = 0;
    this.velY = 0;
    this.velZ = 0;
    this.grounded = true;
    this.playerYaw = out.yaw;
    this.lookYaw = out.yaw + Math.PI;
    this.lookPitch = -0.04;
    this.character.root.position.copy(this.playerPos);
    this.character.root.rotation.y = this.playerYaw;
    this.character.root.visible = this.appPhase === 'playing' && this.cameraMode !== 'firstPerson';
    if (!silent) {
      this.interactToast =
        exitVia === 'back'
          ? 'Stepped out the Back Door into the rear garden path.'
          : exitVia === 'engawa'
            ? 'Stepped off the Engawa veranda into the side garden.'
            : 'Stepped back out into the flower garden.';
      this.interactToastTimer = 2.6;
      audioEngine.playSfx('door_hinge', this.playerPos, 0.82, GAME_CONFIG.noiseRadii.hingeDoor);
    }
    this.emitHud();
  }

  // ==========================================================================
  // TASK 7: HOUSE 3 — THE CORNER STORE (house3_store) ENTER / EXIT & DEV TOOLS
  // ==========================================================================
  public enterCornerStore(
    entryVia: 'front' | 'side' | 'back' = 'side',
    skipCutsceneCheck = false
  ): void {
    if (this.activeCornerInterior) return;
    if (this.activeInterior) this.exitNobitaHouse(true);
    if (this.activeGardenInterior) this.exitGardenHouse(true);
    if (this.activeMansionInterior) this.exitMansion(true);
    this.compareRefS1Active = false;
    this.compareRefH3Active = false;
    this.compareRefH4Active = false;
    if (this.outdoorHideManager.isHiding()) {
      this.outdoorHideManager.exitHiding();
    }

    // Play Cutscene C3_3 (20 s slow pan inside the dark shop) once on first entry!
    if (!skipCutsceneCheck && !this.storyManager.hasFlag('trig_house3_entered')) {
      this.pendingHouse3Entry = entryVia;
      this.storyManager.onHouseEntered('house3_store');
      return;
    }

    const h3Save = this.gameLoop.getHouse3SaveState();
    const collectedParts = this.gameLoop.getCollectedOrDeliveredIdsForHouse('house3_store');

    this.activeCornerInterior = new CornerStoreInteriorScene({
      quality: this.settings.quality,
      timeOfDay: this.timeOfDay,
      alreadyCollectedParts: collectedParts,
      collectedLoreNotes: this.storyManager.getCollectedNoteIds(),
      savedState: {
        propStates: h3Save.propStates,
        unlockedProps: h3Save.unlockedProps,
        keysOwned: this.gameLoop.getOwnedKeys(),
        shutterOpen: h3Save.shutterOpen,
        atticOpen: h3Save.atticOpen,
        cratePositions: h3Save.cratePositions,
        radioState: h3Save.radioState,
      },
      onPickupPart: (partId) => {
        const picked = this.gameLoop.pickupPart(partId, 'house3_store');
        if (picked) {
          this.triggerHaptic(18);
          this.storyManager.onFirstPickup(partId);
          this.emitHud();
        }
        return picked;
      },
      onGrantKey: (keyId) => {
        this.gameLoop.grantKey(keyId);
        this.triggerHaptic(18);
        this.emitHud();
        return true;
      },
      onExitHouse: (exitVia) => {
        this.exitCornerStore(false, exitVia);
      },
      onShutterOpened: () => {
        this.world.getCornerStore()?.setShutterOpen(true);
        if (this.activeCornerInterior) {
          this.gameLoop.saveHouse3State(this.activeCornerInterior.getSaveSnapshot());
        }
        this.emitHud();
      },
      onStateChanged: () => {
        if (!this.activeCornerInterior) return;
        this.gameLoop.saveHouse3State(this.activeCornerInterior.getSaveSnapshot());
        this.interiorGrid = new SpatialHashGrid(this.activeCornerInterior.getColliders(), 4.0);
        this.emitHud();
      },
      onCollectLoreNote: (noteId) => {
        const res = this.storyManager.collectNote(noteId);
        this.triggerHaptic(14);
        this.emitHud();
        return res.note
          ? `New note: ${res.note.title} (House 3: ${res.count}/${res.total})`
          : '';
      },
    });
    if (this.studioEnvMap) {
      this.activeCornerInterior.scene.environment = this.studioEnvMap;
      this.activeCornerInterior.scene.environmentIntensity = 0.24;
    }
    this.activeCornerInterior.setNavDebugVisible(this.showWalkableGrid);

    this.activeCornerInterior.propManager.setCallbacks({
      onStateChanged: () => {
        if (!this.activeCornerInterior) return;
        this.gameLoop.saveHouse3State(this.activeCornerInterior.getSaveSnapshot());
        this.interiorGrid = new SpatialHashGrid(this.activeCornerInterior.getColliders(), 4.0);
        this.emitHud();
      },
      onRequestHide: (spot) => {
        if (!this.activeCornerInterior) return;
        this.tmpEyePos.set(
          this.playerPos.x,
          this.playerPos.y + this.currentEyeHeight,
          this.playerPos.z
        );
        this.activeCornerInterior.propManager.enterHiding(
          spot,
          this.tmpEyePos,
          this.lookYaw,
          this.lookPitch
        );
        this.notifyCreaturesPlayerHid(spot.id, spot.room);
        this.keys.clear();
        this.joyX = 0;
        this.joyY = 0;
        this.velX = 0;
        this.velZ = 0;
        this.emitHud();
      },
      onKeyCollected: (keyId) => {
        if (keyId) {
          this.gameLoop.grantKey(keyId);
          this.activeCornerInterior?.grantKey(keyId);
        }
        this.triggerHaptic(18);
        this.emitHud();
      },
      onCustomToast: (msg) => {
        this.interactToast = msg;
        this.interactToastTimer = 3.2;
        this.emitHud();
      },
    });

    this.interiorGrid = new SpatialHashGrid(this.activeCornerInterior.getColliders(), 4.0);

    // Move character, helpers & House 3 Crooner into isolated Corner Store scene
    this.scene.remove(this.character.root);
    this.activeCornerInterior.scene.add(this.character.root);
    this.activeCornerInterior.scene.add(this.house3Creature.root);
    this.house3Creature.attachDebugToScene(this.activeCornerInterior.scene);
    this.house3Creature.setActive(true);
    this.house3Creature.setDebugVisible(this.showAiDebug);
    this.attachHelpersToScene(this.activeCornerInterior.scene);
    this.interactHelper.markDebugDirty();

    const sp = this.activeCornerInterior.getSpawnPos(entryVia);
    this.playerPos.copy(sp.pos);
    this.velX = 0;
    this.velY = 0;
    this.velZ = 0;
    this.grounded = true;
    this.playerYaw = sp.yaw;
    this.lookYaw = sp.yaw;
    this.lookPitch = -0.02;
    this.character.root.position.copy(this.playerPos);
    this.character.root.rotation.y = this.playerYaw;
    this.nobitaPreview = null;
    if (this.cameraMode !== 'firstPerson' && this.cameraMode !== 'thirdPerson') {
      this.cameraMode = this.lastPlayMode;
    }
    this.character.root.visible = this.cameraMode !== 'firstPerson';
    this.interactToast = `Entered ${NAMES.houses.house3} — find all 5 relay parts!`;
    this.interactToastTimer = 3.4;
    audioEngine.playSfx('door_bell_shop', this.playerPos, 0.85, GAME_CONFIG.noiseRadii.hingeDoor);
    this.emitHud();
  }

  public exitCornerStore(silent = false, exitVia: 'front' | 'side' | 'back' = 'side'): void {
    if (!this.activeCornerInterior) return;
    if (this.activeCornerInterior.propManager.isHiding()) {
      this.activeCornerInterior.propManager.exitHiding();
    }
    this.cancelInteractHold();
    audioEngine.setMuffled(false);

    const snap = this.activeCornerInterior.getSaveSnapshot();
    this.gameLoop.saveHouse3State(snap);
    this.world.getCornerStore()?.setShutterOpen(snap.shutterOpen);

    this.activeCornerInterior.scene.remove(this.character.root);
    this.activeCornerInterior.scene.remove(this.house3Creature.root);
    this.house3Creature.detachDebugFromScene();
    this.house3Creature.setActive(false);
    this.scene.add(this.character.root);
    this.attachHelpersToScene(this.scene);
    this.interactHelper.markDebugDirty();

    this.clearDevEntitiesForScene(this.activeCornerInterior.scene);
    this.activeCornerInterior.dispose();
    this.activeCornerInterior = null;
    this.interiorGrid = null;

    const cs = this.world.getCornerStore();
    const out = cs
      ? cs.getSpawnOutsidePos(exitVia)
      : { pos: new THREE.Vector3(34.5, 0, 12.2), yaw: Math.PI };
    this.playerPos.set(out.pos.x, this.world.getGroundHeight(out.pos.x, out.pos.z), out.pos.z);
    this.velX = 0;
    this.velY = 0;
    this.velZ = 0;
    this.grounded = true;
    this.playerYaw = out.yaw;
    this.lookYaw = out.yaw + Math.PI;
    this.lookPitch = -0.04;
    this.character.root.position.copy(this.playerPos);
    this.character.root.rotation.y = this.playerYaw;
    this.character.root.visible = this.appPhase === 'playing' && this.cameraMode !== 'firstPerson';
    if (!silent) {
      this.interactToast =
        exitVia === 'front'
          ? 'Stepped out under the steel rolling shutter onto Shopping Street.'
          : exitVia === 'back'
            ? 'Slipped out the Storeroom Back Door into the rear yard.'
            : 'Stepped out the Side Family Genkan into the alley.';
      this.interactToastTimer = 2.6;
      audioEngine.playSfx('door_hinge', this.playerPos, 0.82, GAME_CONFIG.noiseRadii.hingeDoor);
    }
    this.emitHud();
  }

  // ==========================================================================
  // TASK 8: HOUSE 4 — THE HILLTOP MANSION (house4_mansion) ENTER / EXIT & SECURITY
  // ==========================================================================
  public enterMansion(
    entryVia: 'front' | 'garage' = 'front',
    skipCutsceneCheck = false
  ): void {
    if (this.activeMansionInterior) return;
    if (this.activeInterior) this.exitNobitaHouse(true);
    if (this.activeGardenInterior) this.exitGardenHouse(true);
    if (this.activeCornerInterior) this.exitCornerStore(true);
    this.compareRefS1Active = false;
    this.compareRefH3Active = false;
    this.compareRefH4Active = false;
    if (this.outdoorHideManager.isHiding()) {
      this.outdoorHideManager.exitHiding();
    }

    // Play Cutscene C3_4 (grand atrium pan + Collector statue gaze) once on first entry!
    if (!skipCutsceneCheck && !this.storyManager.hasFlag('trig_house4_entered')) {
      this.pendingHouse4Entry = entryVia;
      this.storyManager.onHouseEntered('house4_mansion');
      return;
    }

    const h4Save = this.gameLoop.getHouse4SaveState();
    const collectedParts = this.gameLoop.getCollectedOrDeliveredIdsForHouse('house4_mansion');

    this.activeMansionInterior = new MansionInteriorScene({
      quality: this.settings.quality,
      timeOfDay: this.timeOfDay,
      alreadyCollectedParts: collectedParts,
      collectedLoreNotes: this.storyManager.getCollectedNoteIds(),
      savedState: {
        propStates: h4Save.propStates,
        unlockedProps: h4Save.unlockedProps,
        keysOwned: this.gameLoop.getOwnedKeys(),
        bookshelfOpen: h4Save.bookshelfOpen,
        vaultOpen: h4Save.vaultOpen,
        dumbwaiterFloor: h4Save.dumbwaiterFloor,
        securityState: h4Save.securityState,
      },
      onPickupPart: (partId) => {
        const picked = this.gameLoop.pickupPart(partId, 'house4_mansion');
        if (picked) {
          this.triggerHaptic(18);
          this.storyManager.onFirstPickup(partId);
          this.emitHud();
        }
        return picked;
      },
      onGrantKey: (keyId) => {
        this.gameLoop.grantKey(keyId);
        this.triggerHaptic(18);
        this.emitHud();
        return true;
      },
      onExitHouse: (exitKind) => {
        this.exitMansion(false, exitKind);
      },
      onOpenSymbolLock: () => {
        this.releasePointerLock();
        this.keys.clear();
        this.joyX = 0;
        this.joyY = 0;
        this.symbolLockOpen = true;
        this.emitHud();
      },
      onAlarmTriggered: () => {
        this.gameLoop.recordSecurityAlarm();
        audioEngine.playSfx('alarm_siren', this.playerPos, 1.0, 0);
        this.storyManager.recordCreatureSeen('collector');
        this.interactToast = 'Security Alarm Triggered! The Collector is coming!';
        this.interactToastTimer = 3.6;
        this.triggerHaptic(45);
        this.emitHud();
      },
      onStateChanged: () => {
        if (!this.activeMansionInterior) return;
        this.gameLoop.saveHouse4State(this.activeMansionInterior.exportSaveState());
        this.interiorGrid = new SpatialHashGrid(this.activeMansionInterior.getColliders(), 4.0);
        this.emitHud();
      },
      onCollectLoreNote: (noteId) => {
        const res = this.storyManager.collectNote(noteId);
        this.triggerHaptic(14);
        this.emitHud();
        return res.note
          ? `New note: ${res.note.title} (House 4: ${res.count}/${res.total})`
          : '';
      },
    });
    if (this.studioEnvMap) {
      this.activeMansionInterior.scene.environment = this.studioEnvMap;
      this.activeMansionInterior.scene.environmentIntensity = 0.24;
    }
    this.activeMansionInterior.setNavDebugVisible(this.showWalkableGrid);
    this.activeMansionInterior.securitySystem.setConesVisible(this.devSecurityOverlay);
    this.activeMansionInterior.securitySystem.setDevCamerasDisabled(this.devCamerasDisabled);
    this.activeMansionInterior.securitySystem.setDevLasersDisabled(this.devLasersDisabled);

    this.activeMansionInterior.propManager.setCallbacks({
      onStateChanged: () => {
        if (!this.activeMansionInterior) return;
        this.gameLoop.saveHouse4State(this.activeMansionInterior.exportSaveState());
        this.interiorGrid = new SpatialHashGrid(this.activeMansionInterior.getColliders(), 4.0);
        this.emitHud();
      },
      onRequestHide: (spot) => {
        if (!this.activeMansionInterior) return;
        this.tmpEyePos.set(
          this.playerPos.x,
          this.playerPos.y + this.currentEyeHeight,
          this.playerPos.z
        );
        this.activeMansionInterior.propManager.enterHiding(
          spot,
          this.tmpEyePos,
          this.lookYaw,
          this.lookPitch
        );
        this.notifyCreaturesPlayerHid(spot.id, spot.room);
        this.keys.clear();
        this.joyX = 0;
        this.joyY = 0;
        this.velX = 0;
        this.velZ = 0;
        this.emitHud();
      },
      onKeyCollected: (keyId) => {
        if (keyId) {
          this.gameLoop.grantKey(keyId);
          this.activeMansionInterior?.grantKey(keyId);
        }
        this.triggerHaptic(18);
        this.emitHud();
      },
      onCustomToast: (msg) => {
        this.interactToast = msg;
        this.interactToastTimer = 3.2;
        this.emitHud();
      },
    });

    this.interiorGrid = new SpatialHashGrid(this.activeMansionInterior.getColliders(), 4.0);

    // Move character, helpers & House 4 Collector into isolated Mansion scene
    this.scene.remove(this.character.root);
    this.activeMansionInterior.scene.add(this.character.root);
    this.activeMansionInterior.scene.add(this.house4Creature.root);
    this.house4Creature.attachDebugToScene(this.activeMansionInterior.scene);
    this.house4Creature.setActive(true);
    this.house4Creature.setDebugVisible(this.showAiDebug);
    this.attachHelpersToScene(this.activeMansionInterior.scene);
    this.interactHelper.markDebugDirty();

    const sp = this.activeMansionInterior.getSpawnPos(entryVia);
    this.playerPos.copy(sp.pos);
    this.velX = 0;
    this.velY = 0;
    this.velZ = 0;
    this.grounded = true;
    this.playerYaw = sp.yaw;
    this.lookYaw = sp.yaw;
    this.lookPitch = -0.02;
    this.character.root.position.copy(this.playerPos);
    this.character.root.rotation.y = this.playerYaw;
    this.nobitaPreview = null;
    if (this.cameraMode !== 'firstPerson' && this.cameraMode !== 'thirdPerson') {
      this.cameraMode = this.lastPlayMode;
    }
    this.character.root.visible = this.cameraMode !== 'firstPerson';
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.activeMansionInterior.scene, this.perspCam);
    }
    this.interactToast = `Entered ${NAMES.houses.house4} — stay clear of CCTV cones & lasers!`;
    this.interactToastTimer = 3.5;
    audioEngine.playSfx('door_hinge', this.playerPos, 0.85, GAME_CONFIG.noiseRadii.hingeDoor);
    this.emitHud();
  }

  public exitMansion(
    silent = false,
    exitKind: 'front' | 'garage' | 'trellis' = 'front'
  ): void {
    if (!this.activeMansionInterior) return;
    if (this.activeMansionInterior.propManager.isHiding()) {
      this.activeMansionInterior.propManager.exitHiding();
    }
    this.symbolLockOpen = false;
    this.cancelInteractHold();
    audioEngine.setMuffled(false);

    const snap = this.activeMansionInterior.exportSaveState();
    this.gameLoop.saveHouse4State(snap);

    this.activeMansionInterior.scene.remove(this.character.root);
    this.activeMansionInterior.scene.remove(this.house4Creature.root);
    this.house4Creature.detachDebugFromScene();
    this.house4Creature.setActive(false);
    this.scene.add(this.character.root);
    this.attachHelpersToScene(this.scene);
    this.interactHelper.markDebugDirty();

    this.clearDevEntitiesForScene(this.activeMansionInterior.scene);
    this.activeMansionInterior.dispose();
    this.activeMansionInterior = null;
    this.interiorGrid = null;

    const m = this.world.getMansion();
    const out = m
      ? m.getSpawnOutsidePos(exitKind)
      : { pos: new THREE.Vector3(-42.0, 0, -28.0), yaw: 0 };
    this.playerPos.set(out.pos.x, this.world.getGroundHeight(out.pos.x, out.pos.z), out.pos.z);
    this.velX = 0;
    this.velY = 0;
    this.velZ = 0;
    this.grounded = true;
    this.playerYaw = out.yaw;
    this.lookYaw = out.yaw + Math.PI;
    this.lookPitch = -0.04;
    this.character.root.position.copy(this.playerPos);
    this.character.root.rotation.y = this.playerYaw;
    this.character.root.visible = this.appPhase === 'playing' && this.cameraMode !== 'firstPerson';
    if (!silent) {
      this.interactToast =
        exitKind === 'trellis'
          ? 'Climbed down the balcony trellis into the garden!'
          : exitKind === 'garage'
            ? 'Stepped out the garage side door into the compound.'
            : 'Stepped out the front marble portico into the courtyard.';
      this.interactToastTimer = 2.8;
      audioEngine.playSfx(
        exitKind === 'trellis' ? 'trellis_creak' : 'door_hinge',
        this.playerPos,
        0.84,
        exitKind === 'trellis' ? GAME_CONFIG.noiseRadii.trellisDrop : GAME_CONFIG.noiseRadii.hingeDoor
      );
    }
    this.emitHud();
  }

  public solveSymbolLock(): void {
    this.symbolLockOpen = false;
    if (this.activeMansionInterior) {
      this.activeMansionInterior.unlockDisplayCase();
      const exp = this.activeMansionInterior.exportSaveState();
      this.gameLoop.saveHouse4State({
        ...exp,
        unlockedProps: { ...exp.unlockedProps, h4_symbol_case: true },
      });
    }
    this.interactToast = NAMES.toasts.displayCaseUnlocked;
    this.interactToastTimer = 3.2;
    this.triggerHaptic(24);
    this.emitHud();
  }

  public closeSymbolLock(): void {
    if (!this.symbolLockOpen) return;
    this.symbolLockOpen = false;
    this.emitHud();
  }

  public solveSafeLock(): void {
    this.activeSafeLock = null;
    if (this.activeGardenInterior) {
      this.activeGardenInterior.unlockWallSafe(false);
      this.activeGardenInterior.propManager.unlockProp('h2_study_safe');
      const exp = this.activeGardenInterior.propManager.exportSavedState();
      this.gameLoop.saveHouse2State({
        unlockedProps: { ...exp.unlockedProps, h2_study_safe: true },
      });
    }
    this.triggerHaptic(22);
    this.emitHud();
  }

  public closeSafeLock(): void {
    if (!this.activeSafeLock) return;
    this.activeSafeLock = null;
    this.emitHud();
  }

  // Dev Panel Task 5 / 5B / 7 / 8 helpers
  public teleportToHouse2(): void {
    if (this.activeInterior) this.exitNobitaHouse(true);
    if (this.activeGardenInterior) this.exitGardenHouse(true);
    if (this.activeCornerInterior) this.exitCornerStore(true);
    if (this.activeMansionInterior) this.exitMansion(true);
    this.compareRefS1Active = false;
    this.compareRefH3Active = false;
    this.compareRefH4Active = false;
    this.teleportToPosition(-1.02, -13.0, Math.PI);
    this.interactToast = `Teleported to ${NAMES.houses.house2} front gate.`;
    this.interactToastTimer = 2.6;
    this.emitHud();
  }

  public teleportToHouse3(): void {
    if (this.activeInterior) this.exitNobitaHouse(true);
    if (this.activeGardenInterior) this.exitGardenHouse(true);
    if (this.activeCornerInterior) this.exitCornerStore(true);
    if (this.activeMansionInterior) this.exitMansion(true);
    this.compareRefS1Active = false;
    this.compareRefH3Active = false;
    this.compareRefH4Active = false;
    const cs = this.world.getCornerStore();
    const out = cs ? cs.getSpawnOutsidePos('side') : { pos: new THREE.Vector3(38.0, 0, 12.2), yaw: Math.PI };
    this.teleportToPosition(out.pos.x, out.pos.z, out.yaw);
    this.interactToast = `Teleported to ${NAMES.houses.house3} side entrance.`;
    this.interactToastTimer = 2.6;
    this.emitHud();
  }

  public teleportToHouse4(): void {
    if (this.activeInterior) this.exitNobitaHouse(true);
    if (this.activeGardenInterior) this.exitGardenHouse(true);
    if (this.activeCornerInterior) this.exitCornerStore(true);
    if (this.activeMansionInterior) this.exitMansion(true);
    this.compareRefS1Active = false;
    this.compareRefH3Active = false;
    this.compareRefH4Active = false;
    const m = this.world.getMansion();
    const out = m ? m.getSpawnOutsidePos('front') : { pos: new THREE.Vector3(-42.0, 0, -28.0), yaw: 0 };
    this.teleportToPosition(out.pos.x - 4.0, out.pos.z, Math.PI * 0.5);
    this.interactToast = `Teleported to ${NAMES.houses.house4} compound gate.`;
    this.interactToastTimer = 2.6;
    this.emitHud();
  }

  public toggleCompareRefS1(force?: boolean): void {
    const next = force !== undefined ? force : !this.compareRefS1Active;
    if (next) {
      if (this.activeInterior) this.exitNobitaHouse(true);
      if (this.activeGardenInterior) this.exitGardenHouse(true);
      if (this.activeCornerInterior) this.exitCornerStore(true);
      if (this.activeMansionInterior) this.exitMansion(true);
      this.compareRefH3Active = false;
      this.compareRefH4Active = false;
      this.setTimeOfDay('day');
      this.compareRefS1Active = true;
      const gh = this.world.getGardenHouse();
      if (gh) {
        const pose = gh.getCompareRefCameraPose();
        this.perspCam.fov = pose.fov;
        this.perspCam.position.copy(pose.pos);
        this.perspCam.lookAt(pose.lookAt);
        this.perspCam.updateProjectionMatrix();
      }
      this.interactToast = 'REF-S1 Compare: 14m in front of wall · Eye 1.6m · FOV 45°';
    } else {
      this.compareRefS1Active = false;
      this.perspCam.fov = this.settings.fov;
      this.perspCam.updateProjectionMatrix();
      this.interactToast = 'Exited REF-S1 Compare view.';
    }
    this.interactToastTimer = 2.6;
    this.emitHud();
  }

  public toggleCompareRefH3(force?: boolean): void {
    const next = force !== undefined ? force : !this.compareRefH3Active;
    if (next) {
      if (this.activeInterior) this.exitNobitaHouse(true);
      if (this.activeGardenInterior) this.exitGardenHouse(true);
      if (this.activeCornerInterior) this.exitCornerStore(true);
      if (this.activeMansionInterior) this.exitMansion(true);
      this.compareRefS1Active = false;
      this.compareRefH4Active = false;
      this.setTimeOfDay('day');
      this.compareRefH3Active = true;
      const cs = this.world.getCornerStore();
      if (cs) {
        const pose = cs.getCompareRefCameraPose();
        this.perspCam.fov = pose.fov;
        this.perspCam.position.copy(pose.pos);
        this.perspCam.lookAt(pose.lookAt);
        this.perspCam.updateProjectionMatrix();
      }
      this.interactToast = 'House 3 REF Compare: Shopping Street elevation · FOV 46°';
    } else {
      this.compareRefH3Active = false;
      this.perspCam.fov = this.settings.fov;
      this.perspCam.updateProjectionMatrix();
      this.interactToast = 'Exited House 3 REF Compare view.';
    }
    this.interactToastTimer = 2.6;
    this.emitHud();
  }

  public toggleCompareRefH4(force?: boolean): void {
    const next = force !== undefined ? force : !this.compareRefH4Active;
    if (next) {
      if (this.activeInterior) this.exitNobitaHouse(true);
      if (this.activeGardenInterior) this.exitGardenHouse(true);
      if (this.activeCornerInterior) this.exitCornerStore(true);
      if (this.activeMansionInterior) this.exitMansion(true);
      this.compareRefS1Active = false;
      this.compareRefH3Active = false;
      this.setTimeOfDay('day');
      this.compareRefH4Active = true;
      const m = this.world.getMansion();
      if (m) {
        const pose = m.getCompareRefCameraPose();
        this.perspCam.fov = pose.fov;
        this.perspCam.position.copy(pose.pos);
        this.perspCam.lookAt(pose.lookAt);
        this.perspCam.updateProjectionMatrix();
      }
      this.interactToast = 'House 4 REF Compare: Hilltop Mansion compound elevation · FOV 46°';
    } else {
      this.compareRefH4Active = false;
      this.perspCam.fov = this.settings.fov;
      this.perspCam.updateProjectionMatrix();
      this.interactToast = 'Exited House 4 REF Compare view.';
    }
    this.interactToastTimer = 2.6;
    this.emitHud();
  }

  public devToggleSecurityOverlay(): void {
    this.devSecurityOverlay = !this.devSecurityOverlay;
    this.activeMansionInterior?.securitySystem.setConesVisible(this.devSecurityOverlay);
    this.devSecurityCameras?.system.setConesVisible(this.devSecurityOverlay);
    this.interactToast = this.devSecurityOverlay
      ? 'Security Camera Cones Overlay ON'
      : 'Security Camera Cones Overlay OFF';
    this.interactToastTimer = 2.2;
    this.emitHud();
  }

  public devToggleCameras(): void {
    this.devCamerasDisabled = !this.devCamerasDisabled;
    this.activeMansionInterior?.securitySystem.setDevCamerasDisabled(this.devCamerasDisabled);
    this.devSecurityCameras?.system.setDevCamerasDisabled(this.devCamerasDisabled);
    this.interactToast = this.devCamerasDisabled
      ? 'Dev: Mansion CCTV Cameras DISABLED'
      : 'Dev: Mansion CCTV Cameras ENABLED';
    this.interactToastTimer = 2.2;
    this.emitHud();
  }

  public devToggleLasers(): void {
    this.devLasersDisabled = !this.devLasersDisabled;
    this.activeMansionInterior?.securitySystem.setDevLasersDisabled(this.devLasersDisabled);
    this.devSecurityCameras?.system.setDevLasersDisabled(this.devLasersDisabled);
    this.interactToast = this.devLasersDisabled
      ? 'Dev: Mansion Laser Grids DISABLED'
      : 'Dev: Mansion Laser Grids ENABLED';
    this.interactToastTimer = 2.2;
    this.emitHud();
  }

  public devTriggerSecurityAlarm(): void {
    if (this.activeMansionInterior) {
      this.activeMansionInterior.securitySystem.triggerManualAlert(
        this.playerPos,
        'dev_manual_alarm',
        true
      );
      this.interactToast = 'Dev: Triggered Mansion 20 s Security Alarm!';
    } else if (this.devSecurityCameras) {
      this.devSecurityCameras.system.triggerManualAlert(this.playerPos, 'dev_manual_alarm', true);
      this.interactToast = 'Dev: Triggered Test Rig 20 s Security Alarm!';
    } else {
      this.interactToast = 'Enter House 4 (or spawn Collector) to trigger Security Alarm.';
    }
    this.interactToastTimer = 2.6;
    this.emitHud();
  }

  public devToggleHouse3Radio(): void {
    if (!this.activeCornerInterior) {
      this.interactToast = `Enter ${NAMES.houses.house3} first to toggle the Battery Radio.`;
      this.interactToastTimer = 2.4;
      this.emitHud();
      return;
    }
    const isOn = this.activeCornerInterior.toggleBatteryRadio();
    this.interactToast = isOn ? NAMES.toasts.radioToggledOn : NAMES.toasts.radioToggledOff;
    this.interactToastTimer = 2.8;
    this.emitHud();
  }

  public devUnlockAllHouses(): void {
    this.gameLoop.devUnlockAllHouses();
    this.interactToast = `Dev: ${NAMES.houses.house2}, ${NAMES.houses.house3} & ${NAMES.houses.house4} unlocked (Houses 5–6 remain stubs).`;
    this.interactToastTimer = 2.8;
    this.emitHud();
  }

  public devGiveKeys(): void {
    this.gameLoop.grantKey('small_brass_key');
    this.gameLoop.grantKey('garden_key');
    this.gameLoop.grantKey('study_key');
    this.gameLoop.grantKey('store_key');
    this.gameLoop.grantKey('room_key');
    this.gameLoop.grantKey('gate_key');
    this.gameLoop.grantKey('keycard');
    this.gameLoop.grantKey('dining_key');
    this.gameLoop.grantKey('vault_key_a');
    this.gameLoop.grantKey('vault_key_b');
    this.activeInterior?.propManager.grantKey('small_brass_key', true);
    this.activeGardenInterior?.propManager.grantKey('garden_key', true);
    this.activeGardenInterior?.propManager.grantKey('study_key', true);
    this.activeCornerInterior?.grantKey('store_key');
    this.activeCornerInterior?.grantKey('room_key');
    this.activeCornerInterior?.propManager.grantKey('store_key', true);
    this.activeCornerInterior?.propManager.grantKey('room_key', true);
    this.activeMansionInterior?.grantKey('gate_key');
    this.activeMansionInterior?.grantKey('keycard');
    this.activeMansionInterior?.grantKey('dining_key');
    this.activeMansionInterior?.grantKey('vault_key_a');
    this.activeMansionInterior?.grantKey('vault_key_b');
    audioEngine.playSfx('key_pickup', undefined, 0.9, 0);
    this.interactToast = 'Dev: Granted all H1–H4 Keys & Mansion Keycard!';
    this.interactToastTimer = 2.8;
    this.emitHud();
  }

  public devTripBreaker(): void {
    if (this.activeGardenInterior) {
      if (this.activeGardenInterior.isPowerOut()) {
        this.activeGardenInterior.restoreBreaker(false);
        this.gameLoop.saveHouse2State({ breakerTripped: false });
        this.interactToast = 'Dev: Restored House 2 breaker.';
      } else {
        this.activeGardenInterior.tripBreaker(false);
        this.gameLoop.saveHouse2State({ breakerTripped: true, breakerEventFired: true });
      }
    } else {
      this.gameLoop.saveHouse2State({ breakerTripped: true, breakerEventFired: true });
      this.interactToast = 'Dev: House 2 breaker tripped (enter House 2 to see power outage).';
    }
    this.interactToastTimer = 3.0;
    this.emitHud();
  }

  private cancelInteractHold(): void {
    this.interactHoldTargetId = null;
    this.interactHoldSec = 0;
    this.interactHoldDuration = 0;
    this.interactHoldLabel = null;
    this.touchInteractHolding = false;
  }

  public beginInteractHold(): void {
    if (this.appPhase !== 'playing' || this.externalPaused || this.activeSafeLock || this.symbolLockOpen) return;
    const target = this.activeLookTarget;
    if (target && target.holdDurationSec && target.holdDurationSec > 0) {
      this.touchInteractHolding = true;
      this.interactHoldTargetId = target.id;
      this.interactHoldDuration = target.holdDurationSec;
      this.interactHoldLabel = target.label;
      this.interactHoldSec = 0;
      this.emitHud();
      return;
    }
    this.triggerInteract();
  }

  public endInteractHold(): void {
    if (this.touchInteractHolding || this.interactHoldTargetId) {
      this.cancelInteractHold();
      this.emitHud();
    }
  }

  public toggleNobitaCutaway(): void {
    if (!this.activeInterior) {
      this.setNobitaPreview('ref3');
      return;
    }
    const next = !this.activeInterior.isCutaway();
    this.activeInterior.setCutaway(next);
    this.interactToast = next
      ? "Nobita's House Cutaway View ON (Press K to restore walls & ceilings)"
      : "Nobita's House Cutaway View OFF";
    this.interactToastTimer = 2.4;
    this.emitHud();
  }

  public toggleNobitaNight(): void {
    const next: TimeOfDayPhase = this.timeOfDay === 'night' ? 'day' : 'night';
    this.setTimeOfDay(next);
    this.interactToast = next === 'night' ? 'Night Lighting ON (Warm indoor glow)' : 'Daylight Lighting ON';
    this.interactToastTimer = 2.4;
    this.emitHud();
  }

  public setNobitaPreview(preset: NobitaViewPreset | null): void {
    if (!preset) {
      this.exitNobitaPreview();
      return;
    }
    this.releasePointerLock();
    const isExt = preset === 'ref1' || preset === 'ref2';

    if (isExt) {
      const nh = this.world.getNobitaHouse();
      if (!nh) return;
      const pose = nh.getExteriorPreviewPose(preset);
      this.nobitaPreview = preset;
      this.cameraMode = 'nobitaPreview';
      this.character.root.visible = false;
      this.perspCam.fov = pose.fov;
      this.perspCam.updateProjectionMatrix();
      this.perspCam.position.copy(pose.position);
      this.perspCam.lookAt(pose.lookAt);
      this.interactToast = `${pose.label} — Press Esc or Exit Preview to resume`;
      this.interactToastTimer = 3.2;
      this.emitHud();
      return;
    }

    // Interior REF3-REF7 preview: spin up isolated interior if not already inside
    if (!this.activeInterior) {
      const nh = this.world.getNobitaHouse();
      const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
      this.activeInterior = new NobitaInteriorScene(
        this.settings.quality,
        maxAniso,
        nh ? nh.isNightMode() : false
      );
      this.previewSpawnedTempInterior = true;
    }
    this.activeInterior.setCutaway(preset === 'ref3');
    const pose = this.activeInterior.getInteriorPreviewPose(preset);
    this.nobitaPreview = preset;
    this.cameraMode = 'nobitaPreview';
    this.character.root.visible = false;
    this.perspCam.fov = pose.fov;
    this.perspCam.updateProjectionMatrix();
    this.perspCam.position.copy(pose.position);
    this.perspCam.lookAt(pose.lookAt);
    this.interactToast = `${pose.label} — Press Esc or Exit Preview to resume`;
    this.interactToastTimer = 3.2;
    this.emitHud();
  }

  public exitNobitaPreview(): void {
    if (this.nobitaPreview === null && this.cameraMode !== 'nobitaPreview') return;
    if (this.activeInterior) {
      if (this.previewSpawnedTempInterior) {
        this.activeInterior.dispose();
        this.activeInterior = null;
        this.interiorGrid = null;
        this.previewSpawnedTempInterior = false;
      } else if (this.nobitaPreview === 'ref3') {
        this.activeInterior.setCutaway(false);
      }
    }
    this.nobitaPreview = null;
    this.perspCam.fov = this.settings.fov;
    this.perspCam.updateProjectionMatrix();
    this.setCameraMode(this.lastPlayMode);
  }

  public toggleFpTp(): void {
    if (this.cameraMode === 'firstPerson') {
      this.setCameraMode('thirdPerson');
    } else {
      this.setCameraMode('firstPerson');
    }
  }

  public toggleLabels(): void {
    this.showLabels = !this.showLabels;
    this.emitHud();
  }

  public toggleMinimap(): void {
    this.showMinimap = !this.showMinimap;
    this.emitHud();
  }

  public toggleRefOverlay(): void {
    this.showRefOverlay = !this.showRefOverlay;
    if (this.showRefOverlay && this.cameraMode !== 'referenceIso') {
      this.setCameraMode('referenceIso');
      return;
    }
    this.emitHud();
  }

  public teleportToKey(keyNum: number): void {
    const lm = LANDMARK_LABELS.find((l) => l.keyNum === keyNum);
    if (!lm) return;
    this.teleportToPosition(lm.teleportPos[0], lm.teleportPos[2], lm.teleportYaw);
  }

  public teleportToPosition(x: number, z: number, yaw = 0): void {
    if (this.activeInterior) {
      this.exitNobitaHouse(true);
    }
    if (this.activeGardenInterior) {
      this.exitGardenHouse(true);
    }
    if (this.activeCornerInterior) {
      this.exitCornerStore(true);
    }
    if (this.activeMansionInterior) {
      this.exitMansion(true);
    }
    this.compareRefS1Active = false;
    this.compareRefH3Active = false;
    this.compareRefH4Active = false;
    if (this.outdoorHideManager.isHiding()) {
      this.outdoorHideManager.exitHiding();
    }
    const gy = this.world.getGroundHeight(x, z);
    this.playerPos.set(x, Math.max(gy, -0.9), z);
    this.velX = 0;
    this.velY = 0;
    this.velZ = 0;
    this.grounded = true;
    this.playerYaw = yaw;
    this.lookYaw = yaw + Math.PI;
    this.lookPitch = -0.05;
    this.character.root.position.copy(this.playerPos);
    this.character.root.rotation.y = this.playerYaw;
    if (this.cameraMode === 'referenceIso' || this.cameraMode === 'freeFly' || this.cameraMode === 'nobitaPreview') {
      this.setCameraMode(this.lastPlayMode);
    } else {
      this.emitHud();
    }
  }

  // Mobile PUBG Multi-Touch API
  public setJoystickInput(nx: number, ny: number, autoSprint: boolean): void {
    if (this.appPhase !== 'playing' || this.externalPaused) {
      this.joyX = 0;
      this.joyY = 0;
      this.joyAutoSprint = false;
      return;
    }
    this.joyX = nx;
    this.joyY = ny;
    this.joyAutoSprint = autoSprint;
  }

  public addTouchLookDelta(dxPx: number, dyPx: number): void {
    if (this.appPhase !== 'playing' || this.externalPaused) return;
    if (this.cameraMode === 'referenceIso') {
      const scale = this.isoFrustum / Math.max(400, this.container.clientHeight);
      this.isoTarget.x -= (dxPx * 0.68 - dyPx * 0.68) * scale;
      this.isoTarget.z -= (dxPx * 0.68 + dyPx * 0.68) * scale;
      this.isoTarget.x = THREE.MathUtils.clamp(this.isoTarget.x, -45, 55);
      this.isoTarget.z = THREE.MathUtils.clamp(this.isoTarget.z, -55, 55);
      this.updateOrthoCamera();
      return;
    }

    const sens = 0.0042 * this.settings.sensitivity;
    const ySign = this.settings.invertY ? 1 : -1;
    const dYaw = -dxPx * sens;
    const dPitch = dyPx * sens * ySign;

    this.applyLookDelta(dYaw * 0.68, dPitch * 0.68);
    this.touchYawVel = THREE.MathUtils.clamp(this.touchYawVel * 0.45 + dYaw * 16.0, -9.5, 9.5);
    this.touchPitchVel = THREE.MathUtils.clamp(this.touchPitchVel * 0.45 + dPitch * 16.0, -7.5, 7.5);
  }

  public handleDesktopDragDelta(dxPx: number, dyPx: number): void {
    if (this.appPhase !== 'playing' || this.externalPaused || this.pointerLocked) return;
    if (this.cameraMode === 'referenceIso') {
      const scale = this.isoFrustum / Math.max(400, this.container.clientHeight);
      this.isoTarget.x -= (dxPx * 0.68 - dyPx * 0.68) * scale;
      this.isoTarget.z -= (dxPx * 0.68 + dyPx * 0.68) * scale;
      this.isoTarget.x = THREE.MathUtils.clamp(this.isoTarget.x, -45, 55);
      this.isoTarget.z = THREE.MathUtils.clamp(this.isoTarget.z, -55, 55);
      this.updateOrthoCamera();
      return;
    }
    const sens = 0.003 * this.settings.sensitivity;
    const ySign = this.settings.invertY ? 1 : -1;
    this.applyLookDelta(-dxPx * sens, dyPx * sens * ySign);
  }

  public handleWheelDelta(deltaY: number): void {
    if (this.appPhase !== 'playing' || this.externalPaused) return;
    if (this.cameraMode === 'referenceIso') {
      this.isoFrustum = THREE.MathUtils.clamp(this.isoFrustum + deltaY * 0.06, 36, 155);
      this.updateOrthoCamera();
    }
  }

  private applyLookDelta(dYaw: number, dPitch: number): void {
    const pm = this.getActivePropManager();
    if (pm.isHiding()) {
      pm.applyHideLookDelta(dYaw, dPitch);
      return;
    }
    this.lookYaw += dYaw;
    if (this.lookYaw > Math.PI * 2) this.lookYaw -= Math.PI * 2;
    if (this.lookYaw < -Math.PI * 2) this.lookYaw += Math.PI * 2;

    if (this.cameraMode === 'thirdPerson') {
      this.lookPitch = THREE.MathUtils.clamp(this.lookPitch + dPitch, TP_PITCH_MIN, TP_PITCH_MAX);
    } else {
      this.lookPitch = THREE.MathUtils.clamp(this.lookPitch + dPitch, -FP_PITCH_LIMIT, FP_PITCH_LIMIT);
    }
  }

  public triggerJump(): void {
    if (this.appPhase !== 'playing' || this.externalPaused) return;
    if ((this.cameraMode === 'firstPerson' || this.cameraMode === 'thirdPerson') && this.grounded) {
      if (this.isCrouching) {
        this.isCrouching = false;
        this.crouchHeld = false;
      }
      this.velY = GAME_CONFIG.player.jumpSpeed;
      this.grounded = false;
      audioEngine.playSfx('jump', this.playerPos, 0.75, GAME_CONFIG.noiseRadii.walkStep);
      this.triggerHaptic(12);
    }
  }

  private getActiveInteractables(): Interactable[] {
    if (this.activeMansionInterior) {
      return this.activeMansionInterior.collectInteractables();
    }
    if (this.activeCornerInterior) {
      return this.activeCornerInterior.getInteractables(this.playerPos);
    }
    if (this.activeGardenInterior) {
      return this.activeGardenInterior.getAllInteractables();
    }
    if (this.activeInterior && !this.previewSpawnedTempInterior) {
      return this.activeInterior.getInteractables(
        (exitVia) => this.exitNobitaHouse(false, exitVia ?? 'front'),
        (partId) => {
          const picked = this.gameLoop.pickupPart(partId, 'house1');
          if (picked) {
            this.triggerHaptic(16);
            this.storyManager.onFirstPickup(partId);
          }
        },
        () => {
          this.gameLoop.tryTriggerTutorial('switch');
        },
        (noteId) => {
          const res = this.storyManager.collectNote(noteId);
          this.triggerHaptic(14);
          this.emitHud();
          return res.note
            ? `New note: ${res.note.title} (Notes ${res.count}/${res.total})`
            : '';
        }
      );
    }
    const list: Interactable[] = [];

    // 1. Urayama Hub Props (Repair Machine when carrying parts + Survivor NPC)
    const hubProps = this.world.getHubProps();
    const carriedCount = this.gameLoop.getCarriedParts().length;
    const hubInteractables = hubProps.getInteractables({
      carriedCount,
      onAttachParts: () => {
        const prevHouseId = this.gameLoop.getCurrentHouse().id;
        const glBefore = this.gameLoop.getSnapshot(false);
        const willTriggerC5 =
          prevHouseId === 'house3_store' &&
          !this.storyManager.hasFlag('midpoint_seen') &&
          glBefore.deliveredForCurrentHouse + carriedCount >= 5;
        const res = this.gameLoop.attachCarriedParts(willTriggerC5);
        if (res.attachedCount > 0) {
          audioEngine.playSfx('part_attach', this.playerPos, 0.95);
          this.triggerHaptic(22);
          const gl = this.gameLoop.getSnapshot(false);
          hubProps.triggerAttachAnimation(gl.deliveredForCurrentHouse, gl.repairProgress);
          this.storyManager.onPartAttached(gl.deliveredForCurrentHouse, gl.repairProgress);
          if (res.houseCompleted) {
            if (willTriggerC5) {
              this.pendingDeferredDeliverySummary = true;
            }
            this.storyManager.onHouseComplete(prevHouseId, gl.repairProgress);
          }
          return NAMES.toasts.partsAttached;
        }
        return '';
      },
      onTalkNpc: () => {
        this.releasePointerLock();
        this.keys.clear();
        this.joyX = 0;
        this.joyY = 0;
        this.dialogueLines = NAMES.survivorDialogue.map((entry) => ({
          speaker: NAMES[entry.speakerKey],
          text: entry.text,
        }));
        this.gameLoop.setPaused(true);
        audioEngine.playSfx('ui_click', this.playerPos, 0.7);
        this.emitHud();
        return '';
      },
    });
    list.push(...hubInteractables);

    // 2. House 1: Nobita's House (unlocked: front door + rear annex garden door)
    const nh = this.world.getNobitaHouse();
    if (nh) {
      const doorWp = nh.getFrontDoorWorldPos();
      list.push({
        id: 'nobita_enter_door',
        label: `${NAMES.prompts.enterHouse} ${NAMES.houses.house1}`,
        range: 2.4,
        position: doorWp,
        action: 'enterHouse',
        onInteract: () => {
          this.enterNobitaHouse(false);
          return `Entering ${NAMES.houses.house1}...`;
        },
      });
      const backDoorWp = nh.getBackDoorWorldPos();
      list.push({
        id: 'nobita_enter_back_door',
        label: `${NAMES.prompts.enterHouse} Rear Annex (${NAMES.houses.house1})`,
        range: 2.4,
        position: backDoorWp,
        action: 'enterHouse',
        onInteract: () => {
          this.enterNobitaHouse(true);
          return `Entering ${NAMES.houses.house1} rear annex...`;
        },
      });
    }

    // 3. House 2: The Garden House (unlocks when House 1 is repaired or Dev Unlock All Houses)
    const gh = this.world.getGardenHouse();
    const h2Unlocked = this.gameLoop.isHouseUnlocked('house2_garden');
    const hasGardenKey = this.gameLoop.hasKey('garden_key');
    const h2Save = this.gameLoop.getHouse2SaveState();
    const backDoorUnlocked = hasGardenKey || Boolean(h2Save.unlockedProps?.['h2_exit_back']);

    if (gh) {
      // Front Door
      const frontDoorPos = gh.getFrontDoorWorldPos();
      list.push({
        id: 'house2_enter_front',
        label: h2Unlocked
          ? `${NAMES.prompts.enterHouse} ${NAMES.houses.house2}`
          : `${NAMES.prompts.lockedDoor} (${NAMES.houses.house2})`,
        range: 2.6,
        position: frontDoorPos,
        action: h2Unlocked ? 'enterHouse' : undefined,
        onInteract: () => {
          if (!h2Unlocked) {
            audioEngine.playSfx('door_locked', frontDoorPos, 0.9, GAME_CONFIG.noiseRadii.hingeDoor);
            return NAMES.toasts.lockedHouse;
          }
          this.enterGardenHouse('front');
          return `Entering ${NAMES.houses.house2}...`;
        },
      });

      // Rear Annex Back Door (locked until Garden Key found)
      if (h2Unlocked) {
        const backDoorPos = gh.getBackDoorWorldPos();
        list.push({
          id: 'house2_enter_back',
          label: backDoorUnlocked
            ? `${NAMES.prompts.enterHouse} Back Door (${NAMES.houses.house2})`
            : 'Back Door (Locked — Needs Garden Key)',
          range: 2.5,
          position: backDoorPos,
          action: backDoorUnlocked ? 'enterHouse' : undefined,
          onInteract: () => {
            if (!backDoorUnlocked) {
              audioEngine.playSfx('door_locked', backDoorPos, 0.9, GAME_CONFIG.noiseRadii.hingeDoor);
              return 'The Back Door is locked — needs the Garden Key.';
            }
            this.enterGardenHouse('back');
            return `Entering ${NAMES.houses.house2} back corridor...`;
          },
        });

        // Engawa Side Garden Sliding Glass Door
        list.push({
          id: 'house2_enter_engawa',
          label: `${NAMES.prompts.enterHouse} Engawa Glass Door`,
          range: 2.5,
          position: gh.getEngawaDoorWorldPos(),
          action: 'enterHouse',
          onInteract: () => {
            this.enterGardenHouse('engawa');
            return `Entering ${NAMES.houses.house2} Engawa...`;
          },
        });
      }

      // Interactive Garden Props (Gate, Locked Shed, Shed Hiding Spot #9, Knockable Pots, Watering Can, Wind Chime)
      gh.collectGardenInteractables(list, {
        hasGardenKey,
        onUnlockShed: () => {
          const cur = this.gameLoop.getHouse2SaveState();
          this.gameLoop.saveHouse2State({
            unlockedProps: { ...(cur.unlockedProps ?? {}), h2_ext_shed_door: true },
          });
          this.emitHud();
        },
        onEnterShedHide: (spot) => {
          this.tmpEyePos.set(
            this.playerPos.x,
            this.playerPos.y + this.currentEyeHeight,
            this.playerPos.z
          );
          this.outdoorHideManager.enterHiding(spot, this.tmpEyePos, this.lookYaw, this.lookPitch);
          this.notifyCreaturesPlayerHid(spot.id, spot.room);
          this.keys.clear();
          this.joyX = 0;
          this.joyY = 0;
          this.velX = 0;
          this.velZ = 0;
          this.emitHud();
        },
      });
    }

    // 3B. House 3: The Corner Store (unlocks when House 2 is repaired or Dev Unlock All Houses)
    const cs = this.world.getCornerStore();
    const h3Unlocked = this.gameLoop.isHouseUnlocked('house3_store');
    const h3Save = this.gameLoop.getHouse3SaveState();
    const h3ShutterOpen = Boolean(h3Save.shutterOpen) || Boolean(cs?.isShutterOpen());
    const hasStoreKey = this.gameLoop.hasKey('store_key');
    const h3BackUnlocked = hasStoreKey || Boolean(h3Save.unlockedProps?.['h3_exit_back_yard']);

    if (cs) {
      // Side Family Genkan (always open once House 3 is unlocked)
      const sidePos = cs.getSideGenkanWorldPos();
      list.push({
        id: 'house3_enter_side',
        label: h3Unlocked
          ? `${NAMES.prompts.enterHouse} ${NAMES.houses.house3} (Side Entrance)`
          : `${NAMES.prompts.lockedDoor} (${NAMES.houses.house3})`,
        range: 2.6,
        position: sidePos,
        action: h3Unlocked ? 'enterHouse' : undefined,
        onInteract: () => {
          if (!h3Unlocked) {
            audioEngine.playSfx('door_locked', sidePos, 0.9, GAME_CONFIG.noiseRadii.hingeDoor);
            return NAMES.toasts.lockedHouse;
          }
          this.enterCornerStore('side');
          return `Entering ${NAMES.houses.house3}...`;
        },
      });

      // Front Rolling Shutter (closed at start until cranked open from inside)
      const frontShutterPos = cs.getFrontShutterWorldPos();
      list.push({
        id: 'house3_enter_front',
        label: !h3Unlocked
          ? `${NAMES.prompts.lockedDoor} (${NAMES.houses.house3})`
          : h3ShutterOpen
            ? `${NAMES.prompts.enterHouse} ${NAMES.houses.house3} (Front Shutter)`
            : 'Front Rolling Shutter (Closed — Find Side Entrance)',
        range: 2.8,
        position: frontShutterPos,
        action: h3Unlocked && h3ShutterOpen ? 'enterHouse' : undefined,
        onInteract: () => {
          if (!h3Unlocked) {
            audioEngine.playSfx('door_locked', frontShutterPos, 0.9, GAME_CONFIG.noiseRadii.hingeDoor);
            return NAMES.toasts.lockedHouse;
          }
          if (!h3ShutterOpen) {
            audioEngine.playSfx('door_locked', frontShutterPos, 0.9, GAME_CONFIG.noiseRadii.hingeDoor);
            return 'The steel rolling shutter is locked from inside — try the side family entrance!';
          }
          this.enterCornerStore('front');
          return `Entering ${NAMES.houses.house3}...`;
        },
      });

      // Rear Yard Storeroom Back Door (locked until Store Key is found)
      if (h3Unlocked) {
        const backPos = cs.getBackDoorWorldPos();
        list.push({
          id: 'house3_enter_back',
          label: h3BackUnlocked
            ? `${NAMES.prompts.enterHouse} Storeroom Back Door (${NAMES.houses.house3})`
            : 'Storeroom Back Door (Locked — Needs Store Key)',
          range: 2.5,
          position: backPos,
          action: h3BackUnlocked ? 'enterHouse' : undefined,
          onInteract: () => {
            if (!h3BackUnlocked) {
              audioEngine.playSfx('door_locked', backPos, 0.9, GAME_CONFIG.noiseRadii.hingeDoor);
              return NAMES.toasts.lockedNeedsStoreKey;
            }
            this.enterCornerStore('back');
            return `Entering ${NAMES.houses.house3} storeroom...`;
          },
        });
      }

      cs.collectStoreInteractables(list);
    }

    // 3C. House 4: The Hilltop Mansion (unlocks when House 3 is repaired or Dev Unlock All Houses)
    const mansion = this.world.getMansion();
    const h4Unlocked = this.gameLoop.isHouseUnlocked('house4_mansion');
    if (mansion) {
      const mainPos = mansion.getMainDoorWorldPos();
      list.push({
        id: 'house4_enter_main',
        label: h4Unlocked
          ? `${NAMES.prompts.enterHouse} ${NAMES.houses.house4} (Front Portico)`
          : `${NAMES.prompts.lockedDoor} (${NAMES.houses.house4})`,
        range: 2.6,
        position: mainPos,
        action: h4Unlocked ? 'enterHouse' : undefined,
        onInteract: () => {
          if (!h4Unlocked) {
            audioEngine.playSfx('door_locked', mainPos, 0.9, GAME_CONFIG.noiseRadii.hingeDoor);
            return NAMES.toasts.lockedHouse;
          }
          this.enterMansion('front');
          return `Entering ${NAMES.houses.house4}...`;
        },
      });

      const garPos = mansion.getGarageDoorWorldPos();
      list.push({
        id: 'house4_enter_garage',
        label: h4Unlocked
          ? `${NAMES.prompts.enterHouse} ${NAMES.houses.house4} (Garage Side Door)`
          : `${NAMES.prompts.lockedDoor} (${NAMES.houses.house4})`,
        range: 2.6,
        position: garPos,
        action: h4Unlocked ? 'enterHouse' : undefined,
        onInteract: () => {
          if (!h4Unlocked) {
            audioEngine.playSfx('door_locked', garPos, 0.9, GAME_CONFIG.noiseRadii.hingeDoor);
            return NAMES.toasts.lockedHouse;
          }
          this.enterMansion('garage');
          return `Entering ${NAMES.houses.house4} garage...`;
        },
      });

      mansion.collectInteractables(list, {
        hasGateKey: () => this.gameLoop.hasKey('gate_key'),
        onOpenMailbox: () => {
          this.gameLoop.grantKey('gate_key');
          const cur = this.gameLoop.getHouse4SaveState();
          this.gameLoop.saveHouse4State({
            propStates: { ...(cur.propStates ?? {}), h4_ext_mailbox_opened: true },
          });
          this.storyManager.collectNote('note_h4_insurance', true);
          this.triggerHaptic(16);
          this.emitHud();
          return `${NAMES.toasts.gateKeyFound} Also found an Insurance Notice inside.`;
        },
        onUnlockPedGate: () => {
          if (!this.gameLoop.hasKey('gate_key')) return false;
          this.gameLoop.saveHouse4State({ gateOpen: true });
          this.emitHud();
          return true;
        },
        onCollectLanternPart: () => {
          const picked = this.gameLoop.pickupPart('part_h4_lantern', 'house4_mansion');
          if (picked) {
            this.triggerHaptic(18);
            this.storyManager.onFirstPickup('part_h4_lantern');
            audioEngine.playSfx('part_pickup', this.playerPos, 0.95);
          }
          const cur = this.gameLoop.getHouse4SaveState();
          this.gameLoop.saveHouse4State({
            propStates: { ...(cur.propStates ?? {}), h4_ext_lantern_opened: true },
          });
          this.emitHud();
          return picked ? `Picked up ${NAMES.parts.lanternPart}!` : `${NAMES.parts.lanternPart} already collected.`;
        },
      });
    }

    // 4. Houses 5-6: Locked Stub Doors ("Not now" / "Locked, more to come")
    const activeTargetHouse = this.gameLoop.getCurrentHouse();
    for (const h of HOUSES) {
      if (
        h.id === 'house1' ||
        h.id === 'house2_garden' ||
        h.id === 'house3_store' ||
        h.id === 'house4_mansion'
      ) {
        continue;
      }
      if (this.gameLoop.isHouseUnlocked(h.id)) continue;
      const gy = this.world.getGroundHeight(h.doorPos.x, h.doorPos.z);
      const houseName = NAMES.houses[h.nameKey];
      list.push({
        id: `locked_door_${h.id}`,
        label: `${NAMES.prompts.lockedDoor} (${houseName})`,
        range: 2.6,
        position: new THREE.Vector3(h.doorPos.x, gy + 1.1, h.doorPos.z),
        onInteract: () => {
          audioEngine.playSfx('door_locked', h.doorPos, 0.9, GAME_CONFIG.noiseRadii.hingeDoor);
          return h.id === activeTargetHouse.id
            ? NAMES.toasts.moreToCome
            : NAMES.toasts.lockedHouse;
        },
      });
    }

    // 5. Existing Neighborhood Exploration Spots
    for (let i = 0; i < INTERACTABLES.length; i++) {
      const sp = INTERACTABLES[i];
      list.push({
        id: sp.id,
        label: sp.prompt,
        range: sp.radius,
        position: new THREE.Vector3(sp.x, this.world.getGroundHeight(sp.x, sp.z) + 1.1, sp.z),
        onInteract: () => sp.message,
      });
    }
    return list;
  }

  private updateLookAtInteractable(): void {
    const candidates = this.getActiveInteractables();
    const inInterior = !!(
      this.activeMansionInterior ||
      this.activeCornerInterior ||
      this.activeGardenInterior ||
      (this.activeInterior && !this.previewSpawnedTempInterior)
    );
    this.tmpEyePos.set(this.playerPos.x, this.playerPos.y + this.currentEyeHeight, this.playerPos.z);

    // 1. Primary look-at check (1.8 m indoors blended over 0.4 s, 2.0 m+ outdoors)
    const reach = THREE.MathUtils.lerp(
      2.6,
      GAME_CONFIG.interaction.indoorMaxRange,
      this.indoorFovBlend
    );
    let hit = findLookedAtInteractable(
      this.tmpEyePos,
      this.tmpRayDir,
      candidates,
      reach
    );

    // 2. Outdoors fallback for wide landmark plazas (>2.6 m radius) so existing world spots still work
    if (!hit && !inInterior) {
      let bestDist = Infinity;
      for (const c of candidates) {
        const d = Math.hypot(this.playerPos.x - c.position.x, this.playerPos.z - c.position.z);
        if (d <= c.range && d < bestDist) {
          bestDist = d;
          hit = c;
        }
      }
    }

    this.activeLookTarget = hit;
    if (hit && hit.id !== this.lastHoveredInteractId) {
      this.lastHoveredInteractId = hit.id;
      this.triggerHaptic(GAME_CONFIG.interaction.mobileVibrateMs);
      this.gameLoop.tryTriggerTutorial('interact');
      if (
        hit.id.startsWith('sw_') ||
        hit.id.startsWith('h2_sw_') ||
        hit.id.startsWith('h3_sw_') ||
        hit.id.startsWith('h4_sw_')
      ) {
        this.gameLoop.tryTriggerTutorial('switch');
      }
      this.hudTimer = 0;
      this.emitHud();
    } else if (!hit && this.lastHoveredInteractId !== null) {
      this.lastHoveredInteractId = null;
      this.hudTimer = 0;
      this.emitHud();
    }

    this.interactHelper.update(this.elapsed, hit, candidates);
  }

  public triggerInteract(): void {
    if (this.appPhase !== 'playing' || this.externalPaused || this.activeSafeLock || this.symbolLockOpen) return;
    const pm = this.getActivePropManager();
    if (pm.isHiding()) {
      this.exitHiding();
      return;
    }
    if (this.activeCornerInterior?.radio.carried) {
      this.dropCarried(false);
      return;
    }
    if (pm.isCarrying()) {
      this.dropCarried(false);
      return;
    }
    const target = this.activeLookTarget;
    if (target) {
      this.triggerHaptic(GAME_CONFIG.interaction.mobileVibrateMs);
      gameEventBus.emit('interact', {
        id: target.id,
        label: target.label,
        position: { x: target.position.x, y: target.position.y, z: target.position.z },
      });
      const msg = target.onInteract();
      if (target.action === 'enterHouse' || target.action === 'exitHouse') {
        return;
      }
      if (msg) {
        this.interactToast = msg;
        this.interactToastTimer = 3.2;
      }
      this.emitHud();
      return;
    }
    audioEngine.playSfx('ui_click', this.playerPos, 0.5);
    this.interactToast =
      this.activeInterior ||
      this.activeGardenInterior ||
      this.activeCornerInterior ||
      this.activeMansionInterior
        ? 'Look at a switch, door, prop, or exit within 2 m to interact.'
        : `Exploring ${this.computeNearestLandmark()} — walk closer to interact.`;
    this.interactToastTimer = 2.4;
    this.triggerHaptic(8);
    this.emitHud();
  }

  private updateStartMenuOrbit(dt: number): void {
    this.orbitAngle += dt * 0.085;
    const cx = 14.0;
    const cz = -4.0;
    const radius = 58.0;
    const height = 28.0 + Math.sin(this.orbitAngle * 1.3) * 3.5;
    this.perspCam.position.set(
      cx + Math.cos(this.orbitAngle) * radius,
      height,
      cz + Math.sin(this.orbitAngle) * radius
    );
    this.perspCam.lookAt(cx, 3.0, cz);
    if (Math.abs(this.perspCam.fov - 55) > 0.1) {
      this.perspCam.fov = 55;
      this.perspCam.updateProjectionMatrix();
    }
  }

  private updatePlayerAndCamera(dt: number): void {
    const P = GAME_CONFIG.player;
    const C = GAME_CONFIG.camera;

    if (Math.abs(this.touchYawVel) > 0.001 || Math.abs(this.touchPitchVel) > 0.001) {
      this.applyLookDelta(this.touchYawVel * dt, this.touchPitchVel * dt);
      const decay = Math.exp(-15.5 * dt);
      this.touchYawVel *= decay;
      this.touchPitchVel *= decay;
    }

    // While hiding inside a closet/curtain/under-table/tub/shed: freeze movement, smoothly lerp camera into spot + peek clamp
    const activeHidePm = this.getActivePropManager();
    if (!this.previewSpawnedTempInterior && activeHidePm.isHiding()) {
      const pose = activeHidePm.computeHidingCameraPose(this.tmpHideCamPos);
      if (pose.active) {
        const cosP = Math.cos(pose.pitch);
        const sinP = Math.sin(pose.pitch);
        this.tmpRayDir.set(-Math.sin(pose.yaw) * cosP, sinP, -Math.cos(pose.yaw) * cosP);
        this.perspCam.position.copy(this.tmpHideCamPos);
        this.tmpLookTarget.copy(this.perspCam.position).add(this.tmpRayDir);
        this.perspCam.lookAt(this.tmpLookTarget);
        this.flashlight.intensity = 0;
        this.activeLookTarget = null;
        this.interactHelper.update(this.elapsed, null, []);
        return;
      }
    }

    if (this.settings.crouchMode === 'hold') {
      this.isCrouching = this.crouchHeld || this.keys.has('KeyC');
    }

    let inForward = 0;
    let inRight = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) inForward += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) inForward -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) inRight += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) inRight -= 1;

    inForward -= this.joyY;
    inRight += this.joyX;

    const rawMag = Math.hypot(inForward, inRight);
    const analogScale = Math.min(1.0, rawMag);

    const keySprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const wantSprintRaw = (keySprint || this.joyAutoSprint) && rawMag > 0.15 && !this.isCrouching;
    const canSprint = wantSprintRaw && !this.staminaExhausted && this.staminaSec > 0.05;

    if (canSprint && this.grounded) {
      this.staminaSec = Math.max(0, this.staminaSec - dt * this.activeStaminaDrainMult);
      this.staminaDelayTimer = P.staminaRechargeDelaySec;
      if (this.staminaSec <= 0.01) {
        this.staminaExhausted = true;
      }
    } else {
      if (this.staminaDelayTimer > 0) {
        this.staminaDelayTimer = Math.max(0, this.staminaDelayTimer - dt);
      } else if (this.staminaSec < P.staminaMaxSec) {
        const rate = P.staminaMaxSec / P.staminaRechargeSec;
        this.staminaSec = Math.min(P.staminaMaxSec, this.staminaSec + rate * dt);
        if (this.staminaExhausted && this.staminaSec >= P.staminaMaxSec * 0.18) {
          this.staminaExhausted = false;
        }
      }
    }

    this.tmpForward.set(-Math.sin(this.lookYaw), 0, -Math.cos(this.lookYaw));
    this.tmpRight.set(Math.cos(this.lookYaw), 0, -Math.sin(this.lookYaw));

    this.tmpWishDir.set(0, 0, 0);
    if (rawMag > 0.01) {
      this.tmpWishDir.addScaledVector(this.tmpForward, inForward / rawMag);
      this.tmpWishDir.addScaledVector(this.tmpRight, inRight / rawMag);
    }

    const inInterior = !!(
      ((this.activeInterior && !this.previewSpawnedTempInterior) ||
        this.activeGardenInterior ||
        this.activeCornerInterior ||
        this.activeMansionInterior) &&
      this.interiorGrid
    );
    const activeGrid = inInterior ? this.interiorGrid! : this.grid;

    // Smooth 0.4 s indoor/outdoor transition factor (governs scale, FOV, near plane, speed, reach)
    const targetIndoorBlend = inInterior ? 1.0 : 0.0;
    const blendStep = dt / C.doorFovBlendSec;
    if (this.indoorFovBlend < targetIndoorBlend) {
      this.indoorFovBlend = Math.min(targetIndoorBlend, this.indoorFovBlend + blendStep);
    } else if (this.indoorFovBlend > targetIndoorBlend) {
      this.indoorFovBlend = Math.max(targetIndoorBlend, this.indoorFovBlend - blendStep);
    }
    const activeScale = THREE.MathUtils.lerp(1.0, this.indoorPlayerScale, this.indoorFovBlend);
    const indoorSpeedMult = THREE.MathUtils.lerp(1.0, P.indoorSpeedMultiplier, this.indoorFovBlend);

    this.isWading = inInterior ? false : isInShallowRiverWade(this.playerPos.x, this.playerPos.z);
    const wadeMult = this.isWading ? 0.65 : 1.0;

    const baseSpeed = this.isCrouching
      ? P.crouchSpeed
      : canSprint
        ? P.runSpeed
        : P.walkSpeed;
    const maxSpeed = baseSpeed * analogScale * wadeMult * indoorSpeedMult;
    const targetVx = this.tmpWishDir.x * maxSpeed;
    const targetVz = this.tmpWishDir.z * maxSpeed;

    const controlMult = this.grounded ? 1.0 : P.airControl;
    const accelRate = (rawMag > 0.01 ? P.accel : P.decel) * controlMult;

    const dvx = targetVx - this.velX;
    const dvz = targetVz - this.velZ;
    const dvMag = Math.hypot(dvx, dvz);
    const maxDeltaV = accelRate * dt;
    if (dvMag <= maxDeltaV || dvMag < 1e-5) {
      this.velX = targetVx;
      this.velZ = targetVz;
    } else {
      this.velX += (dvx / dvMag) * maxDeltaV;
      this.velZ += (dvz / dvMag) * maxDeltaV;
    }

    if (this.keys.has('Space') && this.grounded) {
      if (this.isCrouching) {
        this.isCrouching = false;
        this.crouchHeld = false;
      }
      this.velY = P.jumpSpeed;
      this.grounded = false;
      audioEngine.playSfx('jump', this.playerPos, 0.75, GAME_CONFIG.noiseRadii.walkStep);
    }

    const prevX = this.playerPos.x;
    const prevZ = this.playerPos.z;
    const wasGrounded = this.grounded;
    const prevVelY = this.velY;
    let nextX = prevX + this.velX * dt;
    let nextZ = prevZ + this.velZ * dt;

    // Outdoors on Urayama Hill: enforce max walkable off-trail slope (32 deg).
    // Steep off-trail cliff embankments block climbing while allowing smooth contour sliding.
    if (!inInterior) {
      const u = LANDMARKS.urayama;
      const distU = Math.hypot(nextX - u.x, nextZ - u.z);
      if (distU < u.hillRadius + 0.5 && !isOnUrayamaTrail(nextX, nextZ)) {
        const slope = getUrayamaHillSlope(nextX, nextZ);
        if (slope.deg > P.maxWalkableSlopeDeg) {
          const gMag = Math.hypot(slope.gx, slope.gz);
          if (gMag > 1e-5) {
            const ugx = slope.gx / gMag;
            const ugz = slope.gz / gMag;
            const uphillDot = this.velX * ugx + this.velZ * ugz;
            if (uphillDot > 0) {
              this.velX -= ugx * uphillDot;
              this.velZ -= ugz * uphillDot;
              nextX = prevX + this.velX * dt;
              nextZ = prevZ + this.velZ * dt;
            }
          }
        }
      }
    }

    // Gently slimmer horizontal capsule indoors makes rooms & doorways feel spacious and snag-free
    const indoorCapsuleSlim = THREE.MathUtils.lerp(1.0, 0.82, this.indoorFovBlend);
    const activeCapsuleR = P.capsuleRadius * activeScale * indoorCapsuleSlim;
    const activeCapsuleH = (this.isCrouching ? P.capsuleHeightCrouch : P.capsuleHeightStand) * activeScale;
    // Step-up stays 0.30 m indoors (0.64 m in House 3 for climbable wooden crates); 0.25 m outdoors.
    const stepUpHeight = this.activeCornerInterior
      ? P.crateStepUpHeight
      : inInterior
        ? P.indoorStepUpHeight
        : P.stepUpHeight;
    const resolved = activeGrid.resolveCapsule(
      nextX,
      this.playerPos.y,
      nextZ,
      activeCapsuleR,
      activeCapsuleH,
      stepUpHeight,
      prevX,
      prevZ,
      inInterior
    );

    if (dt > 0.0001) {
      const actualVx = (resolved.x - prevX) / dt;
      const actualVz = (resolved.z - prevZ) / dt;
      if (resolved.hitWall) {
        this.velX = actualVx;
        this.velZ = actualVz;
      }
    }
    this.playerPos.x = resolved.x;
    this.playerPos.z = resolved.z;

    if (
      inInterior &&
      (this.activeMansionInterior ||
        this.activeCornerInterior ||
        this.activeGardenInterior ||
        this.activeInterior)
    ) {
      const floorY = this.activeMansionInterior
        ? this.activeMansionInterior.getFloorHeight(this.playerPos.x, this.playerPos.z, this.playerPos.y)
        : this.activeCornerInterior
          ? this.activeCornerInterior.getFloorHeight(this.playerPos.x, this.playerPos.z, this.playerPos.y)
          : this.activeGardenInterior
            ? this.activeGardenInterior.getFloorHeight(this.playerPos.x, this.playerPos.y, this.playerPos.z)
            : this.activeInterior!.getFloorHeight(this.playerPos.x, this.playerPos.y, this.playerPos.z);
      if (this.grounded && this.velY <= 0) {
        // Silky-smooth floor, crate & staircase ramp tracking (ZERO jitter!)
        this.playerPos.y = floorY;
        this.velY = 0;
      } else {
        this.velY -= P.gravity * dt;
        this.playerPos.y += this.velY * dt;
        if (this.playerPos.y <= floorY) {
          this.playerPos.y = floorY;
          this.velY = 0;
          this.grounded = true;
        }
      }
    } else {
      this.velY -= P.gravity * dt;
      this.playerPos.y += this.velY * dt;

      const terrainY = this.world.getGroundHeight(this.playerPos.x, this.playerPos.z);
      const floorY = Math.max(terrainY, resolved.stepY);

      if (this.playerPos.y <= floorY + 0.01 && this.velY <= 0) {
        this.playerPos.y = floorY;
        this.velY = 0;
        this.grounded = true;
      } else if (this.playerPos.y > floorY + 0.14) {
        this.grounded = false;
      }

      // Hill Climb Timer: auto-starts passing foot torii, stops reaching 45 m Summit plateau
      const u = LANDMARKS.urayama;
      const nearFootTorii =
        this.playerPos.z < -36.5 &&
        this.playerPos.z > -43.5 &&
        this.playerPos.y < 3.5 &&
        Math.abs(this.playerPos.x + 3.8) < 6.5;
      if (nearFootTorii && !this.climbTimerRunning && !this.climbTimerDone) {
        this.climbTimerRunning = true;
        this.climbTimerSec = 0;
      }
      if (this.climbTimerRunning) {
        this.climbTimerSec += dt;
        const dSummit = Math.hypot(this.playerPos.x - u.x, this.playerPos.z - u.z);
        if (this.playerPos.y >= 44.2 && dSummit <= 8.2) {
          this.climbTimerRunning = false;
          this.climbTimerDone = true;
          if (this.climbTimerBestSec === null || this.climbTimerSec < this.climbTimerBestSec) {
            this.climbTimerBestSec = this.climbTimerSec;
          }
          const mins = Math.floor(this.climbTimerSec / 60);
          const secs = Math.floor(this.climbTimerSec % 60);
          this.interactToast = `Urayama Summit (45 m) reached in ${mins}:${String(secs).padStart(2, '0')}!`;
          this.interactToastTimer = 4.2;
        }
      } else if (this.climbTimerDone && this.playerPos.y < 2.5 && this.playerPos.z > -35.0) {
        this.climbTimerDone = false;
      }
    }

    // Landing dip & procedural landing thump + noise event
    if (!wasGrounded && this.grounded && prevVelY < -2.2) {
      const impact = Math.abs(prevVelY);
      this.landingDip = Math.min(P.landingDipMax, impact * 0.018);
      const hard = impact > 6.5;
      audioEngine.playSfx(
        'land',
        this.playerPos,
        hard ? 1.0 : 0.65,
        hard ? GAME_CONFIG.noiseRadii.landHard : GAME_CONFIG.noiseRadii.landSoft
      );
      this.triggerHaptic(hard ? 14 : 8);
    }
    if (this.landingDip > 0.0005) {
      this.landingDip = THREE.MathUtils.lerp(this.landingDip, 0, Math.min(1, dt * P.landingDipRecovery));
    } else {
      this.landingDip = 0;
    }

    const horizSpeed = Math.hypot(this.velX, this.velZ);
    this.isSprinting = canSprint && horizSpeed > P.walkSpeed + 0.55;

    // Trigger one-time movement & sprint tutorials
    if (horizSpeed > 0.45) {
      this.moveTutorialAccum += dt;
      if (this.moveTutorialAccum >= 0.4) {
        this.gameLoop.tryTriggerTutorial('move');
      }
      if (this.isSprinting || this.moveTutorialAccum >= 5.0) {
        this.gameLoop.tryTriggerTutorial('sprint');
      }
    }

    // Distance-traveled procedural footsteps by surface tag & stance
    if (this.grounded && horizSpeed > 0.2) {
      const moved = Math.hypot(this.playerPos.x - prevX, this.playerPos.z - prevZ);
      this.stepDistAccum += moved;
      const stance: 'crouch' | 'walk' | 'run' = this.isCrouching
        ? 'crouch'
        : this.isSprinting
          ? 'run'
          : 'walk';
      const stepStride = GAME_CONFIG.footstepDistance[stance];
      if (this.stepDistAccum >= stepStride) {
        this.stepDistAccum %= stepStride;
        const surface: SurfaceTag =
          inInterior && this.activeMansionInterior
            ? this.activeMansionInterior.getSurfaceTag(this.playerPos.x, this.playerPos.z, this.playerPos.y)
            : inInterior && this.activeCornerInterior
              ? this.activeCornerInterior.getSurfaceTag(this.playerPos.x, this.playerPos.z, this.playerPos.y)
              : inInterior && this.activeGardenInterior
                ? this.activeGardenInterior.getSurfaceAt(this.playerPos.x, this.playerPos.y, this.playerPos.z)
                : inInterior && this.activeInterior
                  ? this.activeInterior.getSurfaceAt(this.playerPos.x, this.playerPos.y, this.playerPos.z)
                  : getOutdoorSurfaceAt(this.playerPos.x, this.playerPos.z);
        audioEngine.playFootstep(surface, this.playerPos, stance);
      }
    } else if (!this.grounded) {
      this.stepDistAccum = 0;
    }

    if (horizSpeed > 0.2) {
      const targetCharYaw = Math.atan2(this.velX, this.velZ);
      let diff = targetCharYaw - this.playerYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.playerYaw += diff * Math.min(1, dt * 14);

      this.walkCycle += dt * (horizSpeed * 2.5);
      const swing = Math.sin(this.walkCycle) * Math.min(0.68, horizSpeed * 0.14);
      this.character.leftLeg.rotation.x = swing;
      this.character.rightLeg.rotation.x = -swing;
      this.character.leftArm.rotation.x = -swing * 0.85;
      this.character.rightArm.rotation.x = swing * 0.85;
    } else {
      const relax = Math.exp(-12 * dt);
      this.character.leftLeg.rotation.x *= relax;
      this.character.rightLeg.rotation.x *= relax;
      this.character.leftArm.rotation.x *= relax;
      this.character.rightArm.rotation.x *= relax;
    }

    this.character.root.position.copy(this.playerPos);
    this.character.root.rotation.y = this.playerYaw;
    this.character.root.scale.set(
      activeScale,
      (this.isCrouching ? 0.72 : 1.0) * activeScale,
      activeScale
    );

    // Smooth 0.4 s indoor (+10 deg) / outdoor FOV + near plane (0.03 outdoors -> 0.02 indoors)
    const targetNear = THREE.MathUtils.lerp(C.nearPlane, C.nearPlaneIndoor, this.indoorFovBlend);
    const targetFov =
      this.settings.fov +
      this.indoorFovBlend * C.indoorFovDelta +
      (this.isSprinting ? C.sprintFovBonus : 0);
    let projDirty = false;
    if (Math.abs(this.perspCam.near - targetNear) > 0.0004) {
      this.perspCam.near = targetNear;
      projDirty = true;
    }
    if (Math.abs(this.currentFov - targetFov) > 0.02 || Math.abs(this.perspCam.fov - this.currentFov) > 0.05) {
      this.currentFov = THREE.MathUtils.lerp(this.currentFov, targetFov, Math.min(1, dt * 11));
      this.perspCam.fov = this.currentFov;
      projDirty = true;
    }
    if (projDirty) {
      this.perspCam.updateProjectionMatrix();
    }

    // Smooth eye height stand (1.35 * scale) <-> crouch (0.90 * scale)
    const desiredEye = (this.isCrouching ? P.eyeHeightCrouch : P.eyeHeightStand) * activeScale;
    this.currentEyeHeight = THREE.MathUtils.lerp(
      this.currentEyeHeight,
      desiredEye,
      Math.min(1, dt * P.crouchBlendSpeed)
    );

    const cosP = Math.cos(this.lookPitch);
    const sinP = Math.sin(this.lookPitch);
    this.tmpRayDir.set(-Math.sin(this.lookYaw) * cosP, sinP, -Math.cos(this.lookYaw) * cosP);

    if (this.cameraMode === 'firstPerson') {
      const shouldBob = this.settings.headBob && this.grounded && horizSpeed > 0.25;
      this.bobBlend = THREE.MathUtils.lerp(
        this.bobBlend,
        shouldBob ? Math.min(1, horizSpeed / P.walkSpeed) : 0,
        Math.min(1, dt * 10)
      );
      const climbingMountainStairs =
        !inInterior && this.playerPos.z <= -32 && isOnUrayamaStairs(this.playerPos.x, this.playerPos.z);
      if (shouldBob) {
        const baseFreq = this.isSprinting ? 13.0 : this.isCrouching ? 6.5 : 9.0;
        const bobFreq = climbingMountainStairs ? baseFreq * 1.18 : baseFreq;
        this.bobPhase += dt * bobFreq;
      }
      const baseAmp = this.isSprinting
        ? P.headBobAmpRun
        : this.isCrouching
          ? P.headBobAmpCrouch
          : P.headBobAmpWalk;
      const bobAmp = climbingMountainStairs ? baseAmp * 1.28 : baseAmp;
      const bobY = Math.sin(this.bobPhase) * bobAmp * this.bobBlend;
      const bobX = Math.cos(this.bobPhase * 0.5) * (bobAmp * 0.4) * this.bobBlend;

      let camX = this.playerPos.x + this.tmpRight.x * bobX;
      const camY = this.playerPos.y + this.currentEyeHeight + bobY - this.landingDip;
      let camZ = this.playerPos.z + this.tmpRight.z * bobX;

      // Wall-clip guard: keep 0.03 near plane safely clear of nearby wall geometry
      this.tmpEyePos.set(camX, camY, camZ);
      const margin = C.wallClipMargin;
      const dirs: Array<[number, number]> = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ];
      for (let i = 0; i < dirs.length; i++) {
        this.tmpWallRay.set(dirs[i][0], 0, dirs[i][1]);
        const hitDist = activeGrid.raycast(this.tmpEyePos, this.tmpWallRay, margin);
        if (hitDist < margin) {
          const push = margin - hitDist;
          camX -= dirs[i][0] * push * 0.85;
          camZ -= dirs[i][1] * push * 0.85;
        }
      }

      this.perspCam.position.set(camX, camY, camZ);
      this.tmpLookTarget.copy(this.perspCam.position).add(this.tmpRayDir);
      this.perspCam.lookAt(this.tmpLookTarget);
    } else {
      const tpGrid = inInterior ? this.interiorGrid! : this.grid;
      const pivotH = this.isCrouching ? 0.92 : TP_TARGET_HEIGHT;
      this.tmpPivot.set(this.playerPos.x, this.playerPos.y + pivotH - this.landingDip, this.playerPos.z);
      const shoulderHit = tpGrid.raycast(this.tmpPivot, this.tmpRight, TP_SHOULDER_OFFSET + 0.15);
      const safeShoulder = Math.max(0, Math.min(TP_SHOULDER_OFFSET, shoulderHit - 0.15));
      this.tmpShoulder.copy(this.tmpPivot).addScaledVector(this.tmpRight, safeShoulder);

      this.tmpCamDesired.copy(this.tmpRayDir).multiplyScalar(-1);
      const maxTpDist = inInterior ? 2.4 : TP_DESIRED_DIST;
      const wallHit = tpGrid.raycast(this.tmpShoulder, this.tmpCamDesired, maxTpDist);
      let safeDist = Math.max(0.55, Math.min(maxTpDist, wallHit - 0.22));

      const testCamX = this.tmpShoulder.x + this.tmpCamDesired.x * safeDist;
      const testCamY = this.tmpShoulder.y + this.tmpCamDesired.y * safeDist;
      const testCamZ = this.tmpShoulder.z + this.tmpCamDesired.z * safeDist;
      const camGround =
        (this.activeMansionInterior
          ? this.activeMansionInterior.getFloorHeight(testCamX, testCamZ, this.playerPos.y)
          : this.activeCornerInterior
            ? this.activeCornerInterior.getFloorHeight(testCamX, testCamZ, this.playerPos.y)
            : this.activeGardenInterior
              ? this.activeGardenInterior.getFloorHeight(testCamX, this.playerPos.y, testCamZ)
              : this.activeInterior
                ? this.activeInterior.getFloorHeight(testCamX, this.playerPos.y, testCamZ)
                : this.world.getGroundHeight(testCamX, testCamZ)) + 0.3;
      if (testCamY < camGround && this.tmpCamDesired.y < -0.05) {
        const clampedT = (camGround - this.tmpShoulder.y) / this.tmpCamDesired.y;
        safeDist = Math.max(0.55, Math.min(safeDist, clampedT));
      }

      const lerpRate = safeDist < this.tpCurrentDist ? 22.0 : 8.5;
      this.tpCurrentDist = THREE.MathUtils.lerp(this.tpCurrentDist, safeDist, Math.min(1, dt * lerpRate));

      this.perspCam.position
        .copy(this.tmpShoulder)
        .addScaledVector(this.tmpCamDesired, this.tpCurrentDist);

      this.tmpLookTarget.copy(this.tmpShoulder).addScaledVector(this.tmpRayDir, 24.0);
      this.perspCam.lookAt(this.tmpLookTarget);
    }

    // Update Handheld Flashlight (Toggle default / Hold; persists across menus) + optional horror flicker hook
    const torchActive =
      this.flashlightOn &&
      this.appPhase === 'playing' &&
      !this.externalPaused &&
      this.dialogueLines === null;
    if (torchActive) {
      let intensity = GAME_CONFIG.lighting.flashlight.intensity;
      if (this.flashlightFlickerTimer > 0) {
        this.flashlightFlickerTimer = Math.max(0, this.flashlightFlickerTimer - dt);
        const wave = Math.sin(this.elapsed * 47) * Math.sin(this.elapsed * 19.3);
        intensity *= wave > -0.25 ? 0.85 : 0.12;
      }
      this.flashlight.intensity = intensity;
      this.flashlight.position
        .copy(this.perspCam.position)
        .addScaledVector(this.tmpRight, 0.14)
        .addScaledVector(this.tmpRayDir, 0.08);
      this.flashlight.position.y -= 0.1;
      this.flashlightTarget
        .position.copy(this.perspCam.position)
        .addScaledVector(this.tmpRayDir, 10.0);
    } else {
      this.flashlight.intensity = 0;
    }

    // Update Look-At Interactable Targeting + Rim Pulse
    this.updateLookAtInteractable();

    // Advance hold-to-interact timer (Breaker Box, Rolling Shutter Crank, Dumbwaiter Hoist, Junction Boxes)
    if (this.interactHoldTargetId !== null) {
      const stillHeld = this.keys.has('KeyE') || this.touchInteractHolding;
      const stillLooking = this.activeLookTarget !== null && this.activeLookTarget.id === this.interactHoldTargetId;
      if (!stillHeld || !stillLooking) {
        this.cancelInteractHold();
      } else {
        this.interactHoldSec += dt;
        if (this.interactHoldTargetId === 'h3_shutter_crank' && this.activeCornerInterior) {
          const res = this.activeCornerInterior.advanceShutterCrank(dt);
          if (res.done) {
            this.cancelInteractHold();
            this.interactToast = NAMES.toasts.shutterOpened;
            this.interactToastTimer = 3.2;
            this.emitHud();
            return;
          }
        } else if (this.interactHoldTargetId === 'h4_dumbwaiter_hoist' && this.activeMansionInterior) {
          const msg = this.activeMansionInterior.stepDumbwaiterHold(true, dt);
          if (msg) {
            this.cancelInteractHold();
            this.interactToast = msg;
            this.interactToastTimer = 3.2;
            this.emitHud();
            return;
          }
        }
        if (this.interactHoldSec >= this.interactHoldDuration) {
          this.cancelInteractHold();
          this.triggerInteract();
        }
      }
    }
  }

  private updateFreeFly(dt: number): void {
    if (Math.abs(this.touchYawVel) > 0.001 || Math.abs(this.touchPitchVel) > 0.001) {
      this.applyLookDelta(this.touchYawVel * dt, this.touchPitchVel * dt);
      const decay = Math.exp(-15.5 * dt);
      this.touchYawVel *= decay;
      this.touchPitchVel *= decay;
    }

    const boost = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.joyAutoSprint ? 2.4 : 1.0;
    const speed = 22 * boost;

    let inF = -this.joyY;
    let inR = this.joyX;
    let inU = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) inF += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) inF -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) inR += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) inR -= 1;
    if (this.keys.has('Space') || this.keys.has('KeyE')) inU += 1;
    if (this.keys.has('KeyQ') || this.keys.has('KeyC')) inU -= 1;

    const cosP = Math.cos(this.lookPitch);
    this.tmpForward.set(-Math.sin(this.lookYaw) * cosP, Math.sin(this.lookPitch), -Math.cos(this.lookYaw) * cosP);
    this.tmpRight.set(Math.cos(this.lookYaw), 0, -Math.sin(this.lookYaw));

    this.flyPos.addScaledVector(this.tmpForward, inF * speed * dt);
    this.flyPos.addScaledVector(this.tmpRight, inR * speed * dt);
    this.flyPos.y = Math.max(1.2, this.flyPos.y + inU * speed * dt);

    this.perspCam.position.copy(this.flyPos);
    this.tmpLookTarget.copy(this.flyPos).add(this.tmpForward);
    this.perspCam.lookAt(this.tmpLookTarget);
  }

  private computeNearestLandmark(): string {
    let bestName = 'Tsukimidai';
    let bestDist = Infinity;
    for (let i = 0; i < LANDMARK_LABELS.length; i++) {
      const lm = LANDMARK_LABELS[i];
      const d = Math.hypot(this.playerPos.x - lm.pos[0], this.playerPos.z - lm.pos[2]);
      if (d < bestDist) {
        bestDist = d;
        bestName = lm.name;
      }
    }
    return bestName;
  }

  private getCompassDegrees(): number {
    let deg = ((-this.lookYaw * 180) / Math.PI) % 360;
    if (deg < 0) deg += 360;
    return deg;
  }

  private emitHud(): void {
    const cam = this.getActiveCamera();
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    const labels: ProjectedLabel[] = [];

    if (this.showLabels && this.appPhase === 'playing') {
      for (let i = 0; i < LANDMARK_LABELS.length; i++) {
        const lm = LANDMARK_LABELS[i];
        this.tmpProj.set(lm.pos[0], lm.pos[1], lm.pos[2]).project(cam);
        const visible =
          this.tmpProj.z >= -1 &&
          this.tmpProj.z <= 1 &&
          this.tmpProj.x >= -1.05 &&
          this.tmpProj.x <= 1.05 &&
          this.tmpProj.y >= -1.05 &&
          this.tmpProj.y <= 1.05;
        labels.push({
          id: lm.id,
          keyNum: lm.keyNum,
          name: lm.name,
          jpName: lm.jpName,
          color: lm.color,
          x: (this.tmpProj.x * 0.5 + 0.5) * w,
          y: (-this.tmpProj.y * 0.5 + 0.5) * h,
          visible,
        });
      }
    }

    const isInsideH1 = !!(this.activeInterior && !this.previewSpawnedTempInterior);
    const isInsideH2 = !!this.activeGardenInterior;
    const isInsideH3 = !!this.activeCornerInterior;
    const isInsideH4 = !!(this.activeMansionInterior && !this.cutsceneSpawnedTempMansion);
    const isInside = isInsideH1 || isInsideH2 || isInsideH3 || isInsideH4;
    const activeLights =
      isInsideH4 && this.activeMansionInterior
        ? this.activeMansionInterior.getActivePointLightCount() + (this.flashlightOn ? 1 : 0)
        : isInsideH3 && this.activeCornerInterior
          ? this.activeCornerInterior.getActivePointLightCount() + (this.flashlightOn ? 1 : 0)
          : isInsideH2 && this.activeGardenInterior
            ? this.activeGardenInterior.getActivePointLightCount() + (this.flashlightOn ? 1 : 0)
            : isInsideH1 && this.activeInterior
              ? this.activeInterior.getActiveLightCount() + (this.flashlightOn ? 1 : 0)
              : 1 + (this.flashlightOn ? 1 : 0);

    const glSnap = this.gameLoop.getSnapshot(isInside);
    glSnap.objectiveText = this.storyManager.getStoryObjectiveOverride(glSnap.objectiveText);
    glSnap.waypoint = this.storyManager.getStoryWaypointOverride(glSnap.waypoint);
    // Compute compass bearing (0 = N/-Z, 90 = E/+X) and distance to active waypoint
    const refX = isInsideH4
      ? HOUSES[3].doorPos.x
      : isInsideH3
        ? HOUSES[2].doorPos.x
        : isInsideH2
          ? HOUSES[1].doorPos.x
          : isInsideH1
            ? HOUSES[0].doorPos.x
            : this.playerPos.x;
    const refZ = isInsideH4
      ? HOUSES[3].doorPos.z
      : isInsideH3
        ? HOUSES[2].doorPos.z
        : isInsideH2
          ? HOUSES[1].doorPos.z
          : isInsideH1
            ? HOUSES[0].doorPos.z
            : this.playerPos.z;
    const wpDx = glSnap.waypoint.x - refX;
    const wpDz = glSnap.waypoint.z - refZ;
    let wpBearing = (Math.atan2(wpDx, -wpDz) * 180) / Math.PI;
    if (wpBearing < 0) wpBearing += 360;
    const wpDist = Math.hypot(wpDx, wpDz);

    // Project 3D AI Debug labels for active creatures (built-in + dev-spawned archetypes)
    const creatureDebugLabels: ProjectedCreatureDebugLabel[] = [];
    let nearestCreatureState: string | null = null;
    const activeCreatures = this.getActiveCreaturesInCurrentScene();

    for (let i = 0; i < activeCreatures.length; i++) {
      const snap = activeCreatures[i].getDebugSnapshot(this.playerPos);
      if (nearestCreatureState === null || snap.state === 'Chasing') {
        nearestCreatureState = snap.state;
      }
      if (this.showAiDebug && this.appPhase === 'playing') {
        this.tmpProj.set(snap.headWorldPos.x, snap.headWorldPos.y + 0.35, snap.headWorldPos.z).project(cam);
        const visible =
          this.tmpProj.z >= -1 &&
          this.tmpProj.z <= 1 &&
          this.tmpProj.x >= -1.05 &&
          this.tmpProj.x <= 1.05 &&
          this.tmpProj.y >= -1.05 &&
          this.tmpProj.y <= 1.05;
        creatureDebugLabels.push({
          id: snap.id,
          label: snap.label,
          archetypeId: snap.archetypeId,
          behaviorLabel: snap.behaviorLabel,
          statusNote: snap.statusNote,
          visionConeDeg: snap.visionConeDeg,
          visionRangeM: snap.visionRangeM,
          hearingMult: snap.hearingMult,
          state: snap.state,
          alertPct: Math.round(snap.alert01 * 100),
          canSeePlayer: snap.canSeePlayer,
          x: (this.tmpProj.x * 0.5 + 0.5) * w,
          y: (-this.tmpProj.y * 0.5 + 0.5) * h,
          visible,
        });
      }
    }

    const activePm = this.getActivePropManager();
    const h4SecSnap = isInsideH4 && this.activeMansionInterior
      ? this.activeMansionInterior.getLastSecuritySnapshot()
      : this.devSecurityCameras
        ? this.devSecurityCameras.system.getAlertSnapshot()
        : null;

    this.onHudUpdate({
      appPhase: this.appPhase,
      playTestingFromEditor: this.playTestingFromEditor,
      cameraMode: this.cameraMode,
      playerX: this.playerPos.x,
      playerY: this.playerPos.y,
      playerZ: this.playerPos.z,
      playerYaw: this.cameraMode === 'firstPerson' ? this.lookYaw + Math.PI : this.playerYaw,
      compassDeg: this.getCompassDegrees(),
      speed: Math.hypot(this.velX, this.velZ),
      isSprinting: this.isSprinting,
      isCrouching: this.isCrouching,
      stamina01: this.staminaSec / GAME_CONFIG.player.staminaMaxSec,
      flashlightOn: this.flashlightOn,
      timeOfDay: this.timeOfDay,
      isWading: this.isWading,
      pointerLocked: this.pointerLocked,
      showLabels: this.showLabels,
      showMinimap: this.showMinimap && !isInside,
      showRefOverlay: this.showRefOverlay,
      nearestLandmark:
        isInsideH4 && this.activeMansionInterior
          ? `${NAMES.houses.house4} · ${this.activeMansionInterior.getRoomName(this.playerPos.x, this.playerPos.z, this.playerPos.y)}`
          : isInsideH3 && this.activeCornerInterior
            ? `${NAMES.houses.house3} · ${this.activeCornerInterior.getRoomName(this.playerPos.x, this.playerPos.z, this.playerPos.y)}`
            : isInsideH2
              ? this.playerPos.y >= 2.2
                ? `${NAMES.houses.house2} (2F)`
                : `${NAMES.houses.house2} (1F)`
              : isInsideH1
                ? this.playerPos.y >= 2.2
                  ? `${NAMES.houses.house1} (2F)`
                  : `${NAMES.houses.house1} (1F)`
                : this.computeNearestLandmark(),
      interactPrompt: this.activeLookTarget ? this.activeLookTarget.label : null,
      interactTargetLabel: this.activeLookTarget ? this.activeLookTarget.label : null,
      interactToast: this.interactToast,
      tutorialToast: this.tutorialToast,
      dialogueLines: this.dialogueLines,
      switchReport: this.switchReport,
      layoutAuditReport: this.layoutAuditReport,
      showWalkableGrid: this.showWalkableGrid,
      indoorPlayerScale: this.indoorPlayerScale,
      climbTimerRunning: this.climbTimerRunning,
      climbTimerSec: this.climbTimerSec,
      climbTimerBestSec: this.climbTimerBestSec,
      climbTimerDone: this.climbTimerDone,
      gameLoop: glSnap,
      waypointBearingDeg: wpBearing,
      waypointDistanceM: wpDist,
      nobitaCutaway: this.activeInterior ? this.activeInterior.isCutaway() : false,
      nobitaNight: this.timeOfDay === 'night',
      nobitaPreview: this.nobitaPreview,
      insideNobitaHouse: isInsideH1,
      insideGardenHouse: isInsideH2,
      insideCornerStore: isInsideH3,
      insideMansion: isInsideH4,
      activeHouseId: isInsideH4
        ? 'house4_mansion'
        : isInsideH3
          ? 'house3_store'
          : isInsideH2
            ? 'house2_garden'
            : isInsideH1
              ? 'house1'
              : null,
      house2PowerOut: this.activeGardenInterior ? this.activeGardenInterior.isPowerOut() : false,
      compareRefS1: this.compareRefS1Active,
      compareRefH3: this.compareRefH3Active,
      compareRefH4: this.compareRefH4Active,
      radioCarried: Boolean(this.activeCornerInterior?.radio.carried),
      radioOn: Boolean(this.activeCornerInterior?.radio.on),
      inWalkInFridge: Boolean(
        this.activeCornerInterior && this.activeCornerInterior.isInWalkInFridge(this.playerPos)
      ),
      cameraDetection01: h4SecSnap ? h4SecSnap.detection01 : 0,
      securityAlarmSec: h4SecSnap ? h4SecSnap.alertTimerRemaining : 0,
      camerasDisabledSec: h4SecSnap ? h4SecSnap.camerasDisabledRemaining : 0,
      lasersDisabledSec: h4SecSnap ? h4SecSnap.lasersDisabledRemaining : 0,
      galleryLockedSec: h4SecSnap ? h4SecSnap.galleryLockRemaining : 0,
      symbolLockOpen: this.symbolLockOpen,
      devSecurityOverlay: this.devSecurityOverlay,
      devCamerasDisabled: this.devCamerasDisabled,
      devLasersDisabled: this.devLasersDisabled,
      devTestingMode: this.devTestingMode,
      fps: Math.round(this.smoothedFps),
      activeLightCount: activeLights,
      showNoiseRings: this.noiseRings.isEnabled(),
      showInteractables: this.interactHelper.isShowDebug(),
      noiseMeter01: this.noiseMeter01,
      difficulty: this.difficulty,
      showAiDebug: this.showAiDebug,
      nearestCreatureState,
      creatureDebugLabels,
      devSpawnedCount: this.devSpawnedCreatures.length,
      croonerBlur01: this.currentBlur01,
      collectorRedAlert01: this.currentRedAlert01,
      activeVocalMode: this.activeVocalMode,
      hiding: activePm.getHidingSnapshot(),
      carry: activePm.getCarrySnapshot(),
      hasSmallKey:
        isInsideH1 && this.activeInterior
          ? this.activeInterior.propManager.hasKey('small_brass_key')
          : Boolean(this.gameLoop.getPropSaveState().hasSmallKey) ||
            this.gameLoop.hasKey('small_brass_key'),
      ownedKeys: this.gameLoop.getOwnedKeys(),
      activeSafeLock: this.activeSafeLock,
      interactHold01:
        this.interactHoldDuration > 0
          ? Math.min(1, this.interactHoldSec / this.interactHoldDuration)
          : 0,
      interactHoldLabel: this.interactHoldLabel,
      interactableSummary: this.interactableSummary,
      audioBuses: audioEngine.getBusLevels(),
      labels,
      cutscene: this.cutsceneEngine.getSnapshot(),
      chapterCard: this.storyManager.getActiveChapterCard(),
      journal: this.storyManager.getJournalSnapshot(glSnap.objectiveText),
      torchUnlocked: this.storyManager.isTorchUnlocked(),
      notesListReport: this.notesListReport,
    });
  }

  private readonly loop = (now: number): void => {
    if (this.disposed || !this.loopRunning) return;
    this.rafId = requestAnimationFrame(this.loop);

    if (this.isSoftwareGl && this.pendingSync) {
      const gl2 = this.renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl2.clientWaitSync === 'function') {
        const status = gl2.clientWaitSync(this.pendingSync, 0, 0);
        if (status === gl2.TIMEOUT_EXPIRED) {
          return;
        }
        gl2.deleteSync(this.pendingSync);
        this.pendingSync = null;
      }
    }

    const rawDt = Math.max(0.001, (now - this.lastTime) / 1000);
    const dt = Math.min(0.05, rawDt);
    this.lastTime = now;
    const instFps = Math.min(240, 1 / rawDt);
    this.smoothedFps = this.smoothedFps * 0.9 + instFps * 0.1;

    const cutsceneActive = this.cutsceneEngine.isActive();

    // Never render 3D when on static Start Menu (unless replaying a cutscene from the Gallery!)
    if (this.appPhase === 'startMenu' && !cutsceneActive) {
      this.stopRenderLoop();
      return;
    }

    const glState = this.gameLoop.getState();
    const isSimulationPaused =
      this.appPhase === 'paused' ||
      this.externalPaused ||
      this.dialogueLines !== null ||
      this.activeSafeLock !== null ||
      this.symbolLockOpen ||
      glState === 'DaySummary';

    // Task 4: In-Engine Cutscene Playback Branch (locks player input, pause-safe, Gallery-safe)
    if (cutsceneActive) {
      const csTimeline = this.cutsceneEngine.getActiveTimeline();
      const csShowingInterior = csTimeline?.scene === 'house1' && this.activeInterior !== null;
      const csShowingCorner = csTimeline?.scene === 'house3' && this.activeCornerInterior !== null;
      const csShowingMansion = csTimeline?.scene === 'house4' && this.activeMansionInterior !== null;
      const csIndoor = csShowingInterior || csShowingCorner || csShowingMansion;
      if (!isSimulationPaused) {
        this.elapsed += dt;
      }
      this.cutsceneEngine.update(dt, this.perspCam, isSimulationPaused);
      if (csShowingMansion && this.activeMansionInterior) {
        this.activeMansionInterior.update(dt, this.elapsed, this.perspCam.position);
      } else if (csShowingCorner && this.activeCornerInterior) {
        this.activeCornerInterior.update(dt, this.elapsed, this.perspCam.position);
      } else if (csShowingInterior && this.activeInterior) {
        this.houseCreature.updateCutsceneVisual(dt);
        this.activeInterior.update(dt, this.elapsed, this.perspCam.position, false, this.perspCam);
      } else {
        this.world.update(dt, this.elapsed);
      }

      this.perspCam.getWorldDirection(this.tmpRayDir);
      audioEngine.update(dt, {
        indoor: csIndoor,
        timeOfDay: this.timeOfDay,
        nightUrgency01: 0,
        altitudeY: csIndoor ? 0 : Math.max(0, this.perspCam.position.y),
        creatureDistance: Infinity,
        creatureThreat: 'calm',
        listenerPos: {
          x: this.perspCam.position.x,
          y: this.perspCam.position.y,
          z: this.perspCam.position.z,
        },
        listenerForward: {
          x: this.tmpRayDir.x,
          y: this.tmpRayDir.y,
          z: this.tmpRayDir.z,
        },
        paused: isSimulationPaused,
      });

      const csScene =
        csShowingMansion && this.activeMansionInterior
          ? this.activeMansionInterior.scene
          : csShowingCorner && this.activeCornerInterior
            ? this.activeCornerInterior.scene
            : csShowingInterior && this.activeInterior
              ? this.activeInterior.scene
              : this.scene;
      this.postProcessor.render(
        csScene,
        this.perspCam,
        this.elapsed,
        dt,
        this.timeOfDay,
        false,
        0,
        0
      );

      this.hudTimer += dt;
      if (this.hudTimer >= 0.055) {
        this.hudTimer = 0;
        this.emitHud();
      }
      return;
    }

    // Determine which scene is active (GTA-style isolated interior vs outdoor town!)
    const showingH1 =
      this.activeInterior !== null &&
      !(this.cameraMode === 'nobitaPreview' && (this.nobitaPreview === 'ref1' || this.nobitaPreview === 'ref2'));
    const showingH2 = this.activeGardenInterior !== null;
    const showingH3 = this.activeCornerInterior !== null;
    const showingH4 = this.activeMansionInterior !== null && !this.cutsceneSpawnedTempMansion;
    const showingInterior = showingH1 || showingH2 || showingH3 || showingH4;

    let h4SecuritySnap: SecurityAlertSnapshot | null = null;

    if (!isSimulationPaused) {
      this.elapsed += dt;
      this.storyManager.update(dt);
      attractorManager.update(dt);

      if (this.appPhase === 'editing') {
        if (Math.abs(this.perspCam.fov - 55) > 0.1) {
          this.perspCam.fov = 55;
          this.perspCam.updateProjectionMatrix();
        }
        this.editor.update(dt);
        this.world.update(dt, this.elapsed);
      } else if (this.appPhase === 'editingInterior') {
        this.interiorEditor.update(dt);
      } else {
        if (this.interactToastTimer > 0) {
          this.interactToastTimer -= dt;
          if (this.interactToastTimer <= 0) {
            this.interactToast = null;
          }
        }
        if (this.tutorialToastTimer > 0) {
          this.tutorialToastTimer -= dt;
          if (this.tutorialToastTimer <= 0) {
            this.tutorialToast = null;
          }
        }

        // Advance Day/Dusk/Night Clock & Core State Machine
        this.gameLoop.update(dt, this.playerPos, showingInterior);

        if (this.gameLoop.getState() !== 'Caught' && this.gameLoop.getState() !== 'DaySummary') {
          if (this.cameraMode === 'firstPerson' || this.cameraMode === 'thirdPerson') {
            this.updatePlayerAndCamera(dt);
          } else if (this.cameraMode === 'freeFly') {
            this.updateFreeFly(dt);
          } else if (this.cameraMode === 'nobitaPreview' && this.nobitaPreview) {
            if (this.nobitaPreview === 'ref1' || this.nobitaPreview === 'ref2') {
              const nh = this.world.getNobitaHouse();
              if (nh) {
                const pose = nh.getExteriorPreviewPose(this.nobitaPreview);
                this.perspCam.position.copy(pose.position);
                this.perspCam.lookAt(pose.lookAt);
              }
            } else if (this.activeInterior) {
              const pose = this.activeInterior.getInteriorPreviewPose(this.nobitaPreview);
              this.perspCam.position.copy(pose.position);
              this.perspCam.lookAt(pose.lookAt);
            }
          } else {
            const panSpeed = 35 * dt;
            let px = 0;
            let pz = 0;
            if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) { px += 0.7; pz -= 0.7; }
            if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) { px -= 0.7; pz += 0.7; }
            if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) { px += 0.7; pz += 0.7; }
            if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) { px -= 0.7; pz -= 0.7; }
            if (px !== 0 || pz !== 0) {
              this.isoTarget.x = THREE.MathUtils.clamp(this.isoTarget.x + px * panSpeed, -45, 55);
              this.isoTarget.z = THREE.MathUtils.clamp(this.isoTarget.z + pz * panSpeed, -55, 55);
              this.updateOrthoCamera();
            }
          }
        }

        if (showingH4 && this.activeMansionInterior) {
          this.tmpEyePos.set(
            this.playerPos.x,
            this.playerPos.y + this.currentEyeHeight,
            this.playerPos.z
          );
          h4SecuritySnap = this.activeMansionInterior.update(
            dt,
            this.elapsed,
            this.playerPos,
            this.tmpEyePos,
            this.activeMansionInterior.propManager.isHiding(),
            {
              playerTorchOn: this.flashlightOn,
              playerCrouching: this.isCrouching,
            }
          );
          if (this.activeMansionInterior.consumeCollidersDirty()) {
            if (this.interiorGrid) this.interiorGrid.rebuild(this.activeMansionInterior.getColliders());
            else this.interiorGrid = new SpatialHashGrid(this.activeMansionInterior.getColliders(), 4.0);
          }
        } else if (showingH3 && this.activeCornerInterior) {
          this.activeCornerInterior.update(dt, this.elapsed, this.playerPos, this.tmpRayDir);
          if (this.activeCornerInterior.consumeCollidersDirty()) {
            if (this.interiorGrid) this.interiorGrid.rebuild(this.activeCornerInterior.getColliders());
            else this.interiorGrid = new SpatialHashGrid(this.activeCornerInterior.getColliders(), 4.0);
          }
        } else if (showingH2 && this.activeGardenInterior) {
          this.activeGardenInterior.update(dt, this.elapsed, this.playerPos);
          if (this.activeGardenInterior.consumeCollidersDirty()) {
            if (this.interiorGrid) this.interiorGrid.rebuild(this.activeGardenInterior.getColliders());
            else this.interiorGrid = new SpatialHashGrid(this.activeGardenInterior.getColliders(), 4.0);
          }
        } else if (showingH1 && this.activeInterior) {
          const focusPos = this.cameraMode === 'nobitaPreview' ? this.perspCam.position : this.playerPos;
          this.activeInterior.update(dt, this.elapsed, focusPos, this.isSprinting, this.perspCam);
          if (this.activeInterior.consumeCollidersDirty() && !this.previewSpawnedTempInterior) {
            if (this.interiorGrid) this.interiorGrid.rebuild(this.activeInterior.getColliders());
            else this.interiorGrid = new SpatialHashGrid(this.activeInterior.getColliders(), 4.0);
          }
        } else {
          this.world.update(dt, this.elapsed, this.playerPos);
          this.outdoorHideManager.update(dt, this.elapsed, this.playerPos, false);
          const nh = this.world.getNobitaHouse();
          if ((nh && nh.consumeCollidersDirty()) || this.world.consumeDynamicCollidersDirty()) {
            const cols = this.world.getAllColliders();
            this.grid.rebuild(cols);
            this.cachedOutdoorSightBlockers = cols.filter((b) => b.maxY - b.minY >= 1.5);
          }
        }

        // Smoothly glide player noise meter (fast attack, short peak hold, gentle fluid decay)
        if (this.noisePeakHoldTimer > 0) {
          this.noisePeakHoldTimer = Math.max(0, this.noisePeakHoldTimer - dt);
        } else {
          this.noiseTarget01 = Math.max(0, this.noiseTarget01 - dt * 0.72);
        }
        const noiseLambda = this.noiseTarget01 > this.noiseMeter01 ? 11.5 : 3.2;
        this.noiseMeter01 = THREE.MathUtils.damp(this.noiseMeter01, this.noiseTarget01, noiseLambda, dt);
        if (this.noiseMeter01 < 0.004 && this.noiseTarget01 <= 0) {
          this.noiseMeter01 = 0;
        }

        // Task 3, 6 & 8: Update active Creature AI + Archetypes (Hostess, Crooner, Collector, Perfectionist, Finale Pair)
        this.nearestCreatureDist = Infinity;
        this.currentMusicThreat = 'calm';
        this.currentLensWarp01 = 0;
        this.activeStaminaDrainMult = 1.0;
        this.activeScreenShake01 = 0;
        this.currentBlur01 = 0;
        this.currentRedAlert01 = 0;
        this.activeVocalMode = 'none';
        this.activeVocalProx01 = 0;

        const loopPhase = this.gameLoop.getState();
        const isPlayableLoop =
          this.cameraMode !== 'nobitaPreview' &&
          this.cameraMode !== 'freeFly' &&
          loopPhase !== 'DaySummary';

        if (isPlayableLoop) {
          const glCur = this.gameLoop.getSnapshot(showingInterior);
          this.tmpEyePos.set(
            this.playerPos.x,
            this.playerPos.y + this.currentEyeHeight,
            this.playerPos.z
          );

          const activeSceneForAI =
            showingH4 && this.activeMansionInterior
              ? this.activeMansionInterior.scene
              : showingH3 && this.activeCornerInterior
                ? this.activeCornerInterior.scene
                : showingH2 && this.activeGardenInterior
                  ? this.activeGardenInterior.scene
                  : showingH1 && this.activeInterior && !this.previewSpawnedTempInterior
                    ? this.activeInterior.scene
                    : this.scene;

          const activeSightBlockers =
            showingH4 && this.activeMansionInterior
              ? this.activeMansionInterior.getSightBlockers()
              : showingH3 && this.activeCornerInterior
                ? this.activeCornerInterior.getSightBlockers()
                : showingH2 && this.activeGardenInterior
                  ? this.activeGardenInterior.getSightBlockers()
                  : showingH1 && this.activeInterior && !this.previewSpawnedTempInterior
                    ? this.activeInterior.getSightBlockers()
                    : this.cachedOutdoorSightBlockers;

          const activeHidingSnap =
            showingH4 && this.activeMansionInterior
              ? this.activeMansionInterior.propManager.getHidingSnapshot()
              : showingH3 && this.activeCornerInterior
                ? this.activeCornerInterior.propManager.getHidingSnapshot()
                : showingH2 && this.activeGardenInterior
                  ? this.activeGardenInterior.propManager.getHidingSnapshot()
                  : showingH1 && this.activeInterior && !this.previewSpawnedTempInterior
                    ? this.activeInterior.propManager.getHidingSnapshot()
                    : this.outdoorHideManager.getHidingSnapshot();

          const activeAttractors = attractorManager.getActive(
            showingInterior,
            showingH4
              ? 'house4_mansion'
              : showingH3
                ? 'house3_store'
                : showingH2
                  ? 'house2_garden'
                  : showingH1
                    ? 'house1'
                    : undefined
          );

          // Use House 4 live security snapshot indoors, or Dev security test rig elsewhere
          let securityAlert: SecurityAlertSnapshot | null = h4SecuritySnap;
          if (securityAlert && securityAlert.alertActive) {
            this.currentRedAlert01 = Math.max(this.currentRedAlert01, securityAlert.alert01);
          }
          if (!securityAlert && this.devSecurityCameras && this.devSecurityCameras.scene === activeSceneForAI) {
            securityAlert = this.devSecurityCameras.system.update(
              this.playerPos,
              this.tmpEyePos,
              activeHidingSnap.active,
              activeSightBlockers,
              dt,
              { playerTorchOn: this.flashlightOn, playerCrouching: this.isCrouching }
            );
            if (securityAlert.alertActive) {
              this.currentRedAlert01 = Math.max(this.currentRedAlert01, securityAlert.alert01);
              if (!this.lastRedAlertToastActive) {
                this.interactToast = NAMES.toasts.cameraRedAlert;
                this.interactToastTimer = 3.0;
              }
            }
            this.lastRedAlertToastActive = securityAlert.alertActive;
          } else if (!securityAlert) {
            this.lastRedAlertToastActive = false;
          }

          if (this.devTestingMode) {
            this.putAllCreaturesToSleep();
            this.currentRedAlert01 = 0;
            this.currentBlur01 = 0;
            this.currentMusicThreat = 'calm';
            this.activeVocalMode = 'none';
            this.activeVocalProx01 = 0;
          } else if (showingH4 && this.activeMansionInterior) {
            const propWorld = this.activeMansionInterior.getCreaturePropWorldHooks();
            const effH4 = this.house4Creature.update({
              dt,
              elapsed: this.elapsed,
              timeOfDay: this.timeOfDay,
              difficulty: this.difficulty,
              playerPos: this.playerPos,
              playerEyePos: this.tmpEyePos,
              playerIndoor: true,
              playerInSafeZone: false,
              playerInDarkness: this.timeOfDay === 'night' && !this.flashlightOn,
              playerTorchOn: this.flashlightOn,
              playerHiding: activeHidingSnap,
              sightBlockers: activeSightBlockers,
              navGrid: this.activeMansionInterior.navGrid,
              rooms: this.activeMansionInterior.getRoomAuditDefs(),
              hidingSpots: this.activeMansionInterior.propManager.hidingSpots,
              propWorld,
              securityAlert,
              activeAttractors,
              getFloorHeight: (x, cy, z) => this.activeMansionInterior!.getFloorHeight(x, z, cy),
              openDoorNear: (pos, radius) => this.activeMansionInterior!.openDoorNear(pos, radius),
              openHidingContainer: (spotId) =>
                this.activeMansionInterior!.propManager.openContainerForHidingSpot(spotId),
              onWakeUp: () => this.onHouse4CreatureWokeOrSaw(),
              onPlayerSeen: () => this.onHouse4CreatureWokeOrSaw(),
              onHeldBreathSurvived: () => {
                this.interactToast = NAMES.toasts.heldBreathSafe;
                this.interactToastTimer = 2.6;
              },
              onCatchPlayer: (c) => this.handleCreatureCatch(c),
            });
            this.accumulateCreatureFrameEffect(this.house4Creature, effH4, false);
          } else if (showingH3 && this.activeCornerInterior) {
            const propWorld = this.activeCornerInterior.getCreaturePropWorldHooks();
            const effH3 = this.house3Creature.update({
              dt,
              elapsed: this.elapsed,
              timeOfDay: this.timeOfDay,
              difficulty: this.difficulty,
              playerPos: this.playerPos,
              playerEyePos: this.tmpEyePos,
              playerIndoor: true,
              playerInSafeZone: false,
              playerInDarkness: this.timeOfDay === 'night' && !this.flashlightOn,
              playerTorchOn: this.flashlightOn,
              playerHiding: activeHidingSnap,
              sightBlockers: activeSightBlockers,
              navGrid: this.activeCornerInterior.navGrid,
              rooms: this.activeCornerInterior.getRoomAuditDefs(),
              hidingSpots: this.activeCornerInterior.propManager.hidingSpots,
              propWorld,
              securityAlert,
              activeAttractors,
              getFloorHeight: (x, cy, z) => this.activeCornerInterior!.getFloorHeight(x, z, cy),
              openDoorNear: (pos, radius) => this.activeCornerInterior!.openDoorNear(pos, radius),
              openHidingContainer: (spotId) =>
                this.activeCornerInterior!.propManager.openContainerForHidingSpot(spotId),
              onWakeUp: () => this.onHouse3CreatureWokeOrSaw(),
              onPlayerSeen: () => this.onHouse3CreatureWokeOrSaw(),
              onHeldBreathSurvived: () => {
                this.interactToast = NAMES.toasts.heldBreathSafe;
                this.interactToastTimer = 2.6;
              },
              onCatchPlayer: (c) => this.handleCreatureCatch(c),
            });
            this.accumulateCreatureFrameEffect(this.house3Creature, effH3, false);
          } else if (showingH2 && this.activeGardenInterior) {
            const propWorld = this.activeGardenInterior.getCreaturePropWorldHooks();
            const effH2 = this.house2Creature.update({
              dt,
              elapsed: this.elapsed,
              timeOfDay: this.timeOfDay,
              difficulty: this.difficulty,
              playerPos: this.playerPos,
              playerEyePos: this.tmpEyePos,
              playerIndoor: true,
              playerInSafeZone: false,
              playerInDarkness: this.activeGardenInterior.isPowerOut() && !this.flashlightOn,
              playerTorchOn: this.flashlightOn,
              playerHiding: activeHidingSnap,
              sightBlockers: activeSightBlockers,
              navGrid: this.activeGardenInterior.navGrid,
              rooms: this.activeGardenInterior.getRoomAuditDefs(),
              hidingSpots: this.activeGardenInterior.propManager.hidingSpots,
              propWorld,
              securityAlert,
              activeAttractors,
              getFloorHeight: (x, cy, z) => this.activeGardenInterior!.getFloorHeight(x, cy, z),
              openDoorNear: (pos, radius) => this.activeGardenInterior!.openDoorNearForCreature(pos, radius),
              openHidingContainer: (spotId) =>
                this.activeGardenInterior!.propManager.openContainerForHidingSpot(spotId),
              onWakeUp: () => this.onHouse2CreatureWokeOrSaw(),
              onPlayerSeen: () => this.onHouse2CreatureWokeOrSaw(),
              onHeldBreathSurvived: () => {
                this.interactToast = NAMES.toasts.heldBreathSafe;
                this.interactToastTimer = 2.6;
              },
              onCatchPlayer: (c) => this.handleCreatureCatch(c),
            });
            this.accumulateCreatureFrameEffect(this.house2Creature, effH2, false);
          } else if (showingH1 && this.activeInterior && !this.previewSpawnedTempInterior) {
            const propWorld = this.activeInterior.getCreaturePropWorldHooks();
            const effH1 = this.houseCreature.update({
              dt,
              elapsed: this.elapsed,
              timeOfDay: this.timeOfDay,
              difficulty: this.difficulty,
              playerPos: this.playerPos,
              playerEyePos: this.tmpEyePos,
              playerIndoor: true,
              playerInSafeZone: false,
              playerInDarkness: this.activeInterior.isPointInDarkness(this.playerPos, this.flashlightOn),
              playerTorchOn: this.flashlightOn,
              playerHiding: activeHidingSnap,
              sightBlockers: activeSightBlockers,
              navGrid: this.activeInterior.getNavGrid(),
              rooms: this.activeInterior.getRoomAuditDefs(),
              hidingSpots: this.activeInterior.propManager.hidingSpots,
              propWorld,
              securityAlert,
              activeAttractors,
              getFloorHeight: (x, cy, z) => this.activeInterior!.getFloorHeight(x, cy, z),
              openDoorNear: (pos, radius) => this.activeInterior!.openDoorNear(pos, radius),
              openHidingContainer: (spotId) =>
                this.activeInterior!.propManager.openContainerForHidingSpot(spotId),
              onWakeUp: () => this.onHouseCreatureWoke(),
              onHeldBreathSurvived: () => {
                this.interactToast = NAMES.toasts.heldBreathSafe;
                this.interactToastTimer = 2.6;
              },
              onCatchPlayer: (c) => this.handleCreatureCatch(c),
            });
            this.accumulateCreatureFrameEffect(this.houseCreature, effH1, false);
          } else if (!showingInterior && this.timeOfDay === 'night') {
            if (!this.nightCreature.isActive()) {
              this.nightCreature.setActive(true);
            }
            const effNight = this.nightCreature.update({
              dt,
              elapsed: this.elapsed,
              timeOfDay: this.timeOfDay,
              difficulty: this.difficulty,
              playerPos: this.playerPos,
              playerEyePos: this.tmpEyePos,
              playerIndoor: false,
              playerInSafeZone: glCur.inSafeZone,
              playerInDarkness: !this.flashlightOn,
              playerTorchOn: this.flashlightOn,
              playerHiding: activeHidingSnap,
              sightBlockers: activeSightBlockers,
              securityAlert,
              activeAttractors,
              getFloorHeight: (x, _cy, z) => this.world.getGroundHeight(x, z),
              onCatchPlayer: (c) => this.handleCreatureCatch(c),
            });
            this.accumulateCreatureFrameEffect(this.nightCreature, effNight, glCur.inSafeZone);
          }

          // Update any Dev-spawned archetypes in the currently active scene
          if (!this.devTestingMode)
          for (let i = 0; i < this.devSpawnedCreatures.length; i++) {
            const entry = this.devSpawnedCreatures[i];
            if (entry.scene !== activeSceneForAI) continue;
            const c = entry.creature;
            const effDev = c.update({
              dt,
              elapsed: this.elapsed,
              timeOfDay: this.timeOfDay,
              difficulty: this.difficulty,
              playerPos: this.playerPos,
              playerEyePos: this.tmpEyePos,
              playerIndoor: showingInterior,
              playerInSafeZone: !showingInterior && glCur.inSafeZone,
              playerInDarkness:
                showingH4 && this.activeMansionInterior
                  ? this.timeOfDay === 'night' && !this.flashlightOn
                  : showingH3 && this.activeCornerInterior
                    ? this.timeOfDay === 'night' && !this.flashlightOn
                    : showingH2 && this.activeGardenInterior
                      ? this.activeGardenInterior.isPowerOut() && !this.flashlightOn
                      : showingH1 && this.activeInterior
                        ? this.activeInterior.isPointInDarkness(this.playerPos, this.flashlightOn)
                        : !this.flashlightOn,
              playerTorchOn: this.flashlightOn,
              playerHiding: activeHidingSnap,
              sightBlockers: activeSightBlockers,
              navGrid:
                showingH4 && this.activeMansionInterior
                  ? this.activeMansionInterior.navGrid
                  : showingH3 && this.activeCornerInterior
                    ? this.activeCornerInterior.navGrid
                    : showingH2 && this.activeGardenInterior
                      ? this.activeGardenInterior.navGrid
                      : showingH1 && this.activeInterior
                        ? this.activeInterior.getNavGrid()
                        : null,
              rooms:
                showingH4 && this.activeMansionInterior
                  ? this.activeMansionInterior.getRoomAuditDefs()
                  : showingH3 && this.activeCornerInterior
                    ? this.activeCornerInterior.getRoomAuditDefs()
                    : showingH2 && this.activeGardenInterior
                      ? this.activeGardenInterior.getRoomAuditDefs()
                      : showingH1 && this.activeInterior
                        ? this.activeInterior.getRoomAuditDefs()
                        : undefined,
              hidingSpots:
                showingH4 && this.activeMansionInterior
                  ? this.activeMansionInterior.propManager.hidingSpots
                  : showingH3 && this.activeCornerInterior
                    ? this.activeCornerInterior.propManager.hidingSpots
                    : showingH2 && this.activeGardenInterior
                      ? this.activeGardenInterior.propManager.hidingSpots
                      : showingH1 && this.activeInterior
                        ? this.activeInterior.propManager.hidingSpots
                        : undefined,
              propWorld:
                showingH4 && this.activeMansionInterior
                  ? this.activeMansionInterior.getCreaturePropWorldHooks()
                  : showingH3 && this.activeCornerInterior
                    ? this.activeCornerInterior.getCreaturePropWorldHooks()
                    : showingH2 && this.activeGardenInterior
                      ? this.activeGardenInterior.getCreaturePropWorldHooks()
                      : showingH1 && this.activeInterior
                        ? this.activeInterior.getCreaturePropWorldHooks()
                        : null,
              securityAlert,
              activeAttractors,
              getFloorHeight: (x, cy, z) =>
                showingH4 && this.activeMansionInterior
                  ? this.activeMansionInterior.getFloorHeight(x, z, cy)
                  : showingH3 && this.activeCornerInterior
                    ? this.activeCornerInterior.getFloorHeight(x, z, cy)
                    : showingH2 && this.activeGardenInterior
                      ? this.activeGardenInterior.getFloorHeight(x, cy, z)
                      : showingH1 && this.activeInterior
                        ? this.activeInterior.getFloorHeight(x, cy, z)
                        : this.world.getGroundHeight(x, z),
              openDoorNear:
                showingH4 && this.activeMansionInterior
                  ? (pos, radius) => this.activeMansionInterior!.openDoorNear(pos, radius)
                  : showingH3 && this.activeCornerInterior
                    ? (pos, radius) => this.activeCornerInterior!.openDoorNear(pos, radius)
                    : showingH2 && this.activeGardenInterior
                      ? (pos, radius) => this.activeGardenInterior!.openDoorNearForCreature(pos, radius)
                      : showingH1 && this.activeInterior
                        ? (pos, radius) => this.activeInterior!.openDoorNear(pos, radius)
                        : undefined,
              openHidingContainer:
                showingH4 && this.activeMansionInterior
                  ? (spotId) =>
                      this.activeMansionInterior!.propManager.openContainerForHidingSpot(spotId)
                  : showingH3 && this.activeCornerInterior
                    ? (spotId) =>
                        this.activeCornerInterior!.propManager.openContainerForHidingSpot(spotId)
                    : showingH2 && this.activeGardenInterior
                      ? (spotId) =>
                          this.activeGardenInterior!.propManager.openContainerForHidingSpot(spotId)
                      : showingH1 && this.activeInterior
                        ? (spotId) => this.activeInterior!.propManager.openContainerForHidingSpot(spotId)
                        : undefined,
              onHeldBreathSurvived: () => {
                this.interactToast = NAMES.toasts.heldBreathSafe;
                this.interactToastTimer = 2.6;
              },
              onCatchPlayer: (caughtBy) => this.handleCreatureCatch(caughtBy),
            });
            this.accumulateCreatureFrameEffect(c, effDev, !showingInterior && glCur.inSafeZone);
          }

          // Drive interior crimson red-alert room lights for The Collector
          if (showingH4 && this.activeMansionInterior) {
            this.activeMansionInterior.setRedAlert(this.currentRedAlert01);
          } else if (showingH3 && this.activeCornerInterior) {
            this.activeCornerInterior.setRedAlert(this.currentRedAlert01);
          } else if (showingH2 && this.activeGardenInterior) {
            this.activeGardenInterior.setRedAlert(this.currentRedAlert01);
          } else if (showingH1 && this.activeInterior) {
            this.activeInterior.setRedAlert(this.currentRedAlert01);
          }
        }

        // Crooner sonic screen shake (gentle rumble within 8 m while singing)
        if (this.activeScreenShake01 > 0.01 && this.jumpScareShakeTimer <= 0) {
          const amp = 0.042 * this.activeScreenShake01;
          this.perspCam.position.x += Math.sin(this.elapsed * 37.0) * amp;
          this.perspCam.position.y += Math.cos(this.elapsed * 43.0) * amp * 0.75;
          this.perspCam.rotation.z += Math.sin(this.elapsed * 29.0) * 0.018 * this.activeScreenShake01;
        }

        // Jump-scare camera snap-to-creature-face + damped screen shake during Caught state
        if (this.jumpScareShakeTimer > 0) {
          this.jumpScareShakeTimer = Math.max(0, this.jumpScareShakeTimer - dt);
          const shake01 = this.jumpScareShakeTimer / GAME_CONFIG.time.caughtFlashSec;
          const amp = 0.14 * shake01;
          this.tmpCreatureHead.copy(this.jumpScareLookPos);
          this.tmpCreatureHead.x += (Math.random() * 2 - 1) * amp;
          this.tmpCreatureHead.y += (Math.random() * 2 - 1) * amp;
          this.tmpCreatureHead.z += (Math.random() * 2 - 1) * amp;
          this.perspCam.lookAt(this.tmpCreatureHead);
          this.currentLensWarp01 = 1.0;
        }

        // Task 4 & Task 6: One-shot Story Zone & Creature Journal First-Sighting Triggers
        if (isPlayableLoop && !this.cutsceneEngine.isActive()) {
          if (!showingInterior && !this.storyManager.hasFlag('trig_enter_urayama_hub')) {
            const hub = GAME_CONFIG.hub.shrineCenter;
            const dHub = Math.hypot(this.playerPos.x - hub.x, this.playerPos.z - hub.z);
            if (dHub <= GAME_CONFIG.hub.safeZoneRadius + 2.5) {
              this.storyManager.onEnterZone('urayama_hub');
            }
          } else if (
            showingInterior &&
            this.activeInterior &&
            !this.previewSpawnedTempInterior &&
            !this.storyManager.hasFlag('trig_c4_smile') &&
            this.playerPos.y < 1.8
          ) {
            const headPos = this.houseCreature.getHeadWorldPosition(this.tmpCreatureHead);
            const distC = Math.hypot(
              headPos.x - this.playerPos.x,
              headPos.z - this.playerPos.z
            );
            if (distC <= 6.2) {
              this.tmpEyePos.set(
                this.playerPos.x,
                this.playerPos.y + this.currentEyeHeight,
                this.playerPos.z
              );
              this.tmpSightVec.subVectors(headPos, this.tmpEyePos).normalize();
              this.perspCam.getWorldDirection(this.tmpRayDir);
              if (this.tmpRayDir.dot(this.tmpSightVec) > 0.52) {
                const blockers = this.activeInterior.getSightBlockers();
                let blocked = false;
                for (let b = 0; b < blockers.length; b++) {
                  if (
                    segmentIntersectsAABB(
                      this.tmpEyePos.x,
                      this.tmpEyePos.y,
                      this.tmpEyePos.z,
                      headPos.x,
                      headPos.y,
                      headPos.z,
                      blockers[b]
                    )
                  ) {
                    blocked = true;
                    break;
                  }
                }
                if (!blocked) {
                  this.storyManager.onCreatureSeen('house_sleeper');
                }
              }
            }
          }

          // Unlock Creature Journal pages on first sighting of any active archetype
          const visibleCandidates = this.getActiveCreaturesInCurrentScene();
          if (visibleCandidates.length > 0) {
            this.tmpEyePos.set(
              this.playerPos.x,
              this.playerPos.y + this.currentEyeHeight,
              this.playerPos.z
            );
            this.perspCam.getWorldDirection(this.tmpRayDir);
            const sightBlockers =
              showingH4 && this.activeMansionInterior
                ? this.activeMansionInterior.getSightBlockers()
                : showingH3 && this.activeCornerInterior
                  ? this.activeCornerInterior.getSightBlockers()
                  : showingH2 && this.activeGardenInterior
                    ? this.activeGardenInterior.getSightBlockers()
                    : showingH1 && this.activeInterior && !this.previewSpawnedTempInterior
                      ? this.activeInterior.getSightBlockers()
                      : this.cachedOutdoorSightBlockers;
            for (let i = 0; i < visibleCandidates.length; i++) {
              const cand = visibleCandidates[i];
              const journalKey =
                cand.archetypeId === 'generic'
                  ? cand.role === 'night_patrol'
                    ? 'night_patrol'
                    : 'house_sleeper'
                  : cand.archetypeId;
              const headPos = cand.getHeadWorldPosition(this.tmpCreatureHead);
              const distC = this.tmpEyePos.distanceTo(headPos);
              if (distC > 12.5) continue;
              this.tmpSightVec.subVectors(headPos, this.tmpEyePos).normalize();
              if (this.tmpRayDir.dot(this.tmpSightVec) < 0.48) continue;
              let blocked = false;
              for (let b = 0; b < sightBlockers.length; b++) {
                if (
                  segmentIntersectsAABB(
                    this.tmpEyePos.x,
                    this.tmpEyePos.y,
                    this.tmpEyePos.z,
                    headPos.x,
                    headPos.y,
                    headPos.z,
                    sightBlockers[b]
                  )
                ) {
                  blocked = true;
                  break;
                }
              }
              if (!blocked) {
                this.storyManager.recordCreatureSeen(journalKey);
              }
            }
          }
        }

        // Update Dev Noise Rings & Procedural Web Audio Engine
        this.noiseRings.update(dt, showingInterior);
      }
    }

    const glSnap = this.gameLoop.getSnapshot(showingInterior);
    audioEngine.update(dt, {
      indoor: showingInterior,
      powerOutage: showingH2 && !!this.activeGardenInterior?.isPowerOut(),
      timeOfDay: this.timeOfDay,
      nightUrgency01: glSnap.nightUrgency01,
      altitudeY: showingInterior ? 0 : Math.max(0, this.playerPos.y),
      creatureDistance: this.nearestCreatureDist,
      creatureThreat: this.currentMusicThreat,
      archetypeVocalMode: this.activeVocalMode,
      archetypeVocalProx01: this.activeVocalProx01,
      listenerPos: {
        x: this.perspCam.position.x,
        y: this.perspCam.position.y,
        z: this.perspCam.position.z,
      },
      listenerForward: {
        x: this.tmpRayDir.x,
        y: this.tmpRayDir.y,
        z: this.tmpRayDir.z,
      },
      paused: isSimulationPaused || this.appPhase !== 'playing',
    });

    // Task 5B, 7 & 8: REF Comparison Camera Locks
    if (this.compareRefS1Active && !showingInterior) {
      const gh = this.world.getGardenHouse();
      if (gh) {
        const pose = gh.getCompareRefCameraPose();
        this.perspCam.position.copy(pose.pos);
        this.perspCam.lookAt(pose.lookAt);
        if (Math.abs(this.perspCam.fov - pose.fov) > 0.01) {
          this.perspCam.fov = pose.fov;
          this.perspCam.updateProjectionMatrix();
        }
      }
    } else if (this.compareRefH3Active && !showingInterior) {
      const cs = this.world.getCornerStore();
      if (cs) {
        const pose = cs.getCompareRefCameraPose();
        this.perspCam.position.copy(pose.pos);
        this.perspCam.lookAt(pose.lookAt);
        if (Math.abs(this.perspCam.fov - pose.fov) > 0.01) {
          this.perspCam.fov = pose.fov;
          this.perspCam.updateProjectionMatrix();
        }
      }
    } else if (this.compareRefH4Active && !showingInterior) {
      const m = this.world.getMansion();
      if (m) {
        const pose = m.getCompareRefCameraPose();
        this.perspCam.position.copy(pose.pos);
        this.perspCam.lookAt(pose.lookAt);
        if (Math.abs(this.perspCam.fov - pose.fov) > 0.01) {
          this.perspCam.fov = pose.fov;
          this.perspCam.updateProjectionMatrix();
        }
      }
    }

    const activeScene =
      showingH4 && this.activeMansionInterior
        ? this.activeMansionInterior.scene
        : showingH3 && this.activeCornerInterior
          ? this.activeCornerInterior.scene
          : showingH2 && this.activeGardenInterior
            ? this.activeGardenInterior.scene
            : showingH1 && this.activeInterior
              ? this.activeInterior.scene
              : this.scene;
    const bypassPost =
      this.appPhase === 'editing' ||
      this.appPhase === 'editingInterior' ||
      this.cameraMode === 'referenceIso' ||
      this.compareRefS1Active ||
      this.compareRefH3Active ||
      this.compareRefH4Active;
    const nightVigBoost =
      glSnap.nightUrgency01 *
      (GAME_CONFIG.postProcess.nightVignetteMax - GAME_CONFIG.postProcess.vignetteStrength);
    this.postProcessor.render(
      activeScene,
      this.getActiveCamera(),
      this.elapsed,
      dt,
      this.timeOfDay,
      bypassPost,
      nightVigBoost,
      this.currentLensWarp01,
      this.currentBlur01,
      this.currentRedAlert01
    );

    if (this.isSoftwareGl) {
      const gl2 = this.renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl2.fenceSync === 'function') {
        this.pendingSync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl2.flush();
      }
    }

    if (this.appPhase === 'playing') {
      this.hudTimer += dt;
      if (this.hudTimer >= 0.08) {
        this.hudTimer = 0;
        this.emitHud();
      }
    }
  };

  // ==========================================================================
  // DESKTOP POINTER-LOCK & KEYBOARD HANDLERS
  // ==========================================================================
  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

    if (e.code === 'Escape' && !e.repeat) {
      if (this.appPhase === 'playing') {
        if (this.nobitaPreview !== null) {
          this.exitNobitaPreview();
          return;
        }
        this.pauseGame();
        return;
      }
      if (this.appPhase === 'paused') {
        this.resumeGame();
        return;
      }
      if (this.appPhase === 'editing') {
        const snap = this.editor.getSnapshot();
        if (snap.tool !== 'select') {
          this.editor.finishWallChain();
          this.editor.setTool('select');
        } else {
          this.editor.clearSelection();
        }
        return;
      }
      if (this.appPhase === 'editingInterior') {
        if (this.interiorEditor.getSnapshot().selectedId) {
          this.interiorEditor.clearSelection();
        } else {
          this.exitInteriorEditMode();
        }
        return;
      }
    }

    if (this.appPhase === 'editing') {
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !e.repeat) {
        e.preventDefault();
        if (e.shiftKey) this.editor.redo();
        else this.editor.undo();
      } else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyY' && !e.repeat) {
        e.preventDefault();
        this.editor.redo();
      }
      return;
    }

    if (this.appPhase === 'editingInterior') {
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !e.repeat) {
        e.preventDefault();
        if (e.shiftKey) this.interiorEditor.redo();
        else this.interiorEditor.undo();
      } else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyY' && !e.repeat) {
        e.preventDefault();
        this.interiorEditor.redo();
      }
      return;
    }

    if (this.cutsceneEngine.isActive()) {
      if (e.code === 'Escape' && !e.repeat) {
        if (this.cutsceneEngine.isGalleryMode()) {
          this.skipCutscene();
        } else if (this.appPhase === 'playing') {
          this.pauseGame();
        } else if (this.appPhase === 'paused') {
          this.resumeGame();
        }
        return;
      }
      if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat && this.appPhase !== 'paused') {
        e.preventDefault();
        this.tapCutsceneAdvance();
      }
      return;
    }

    if (this.appPhase !== 'playing' || this.externalPaused) return;
    if (this.symbolLockOpen) {
      if (e.code === 'Escape' && !e.repeat) {
        this.closeSymbolLock();
      }
      return;
    }
    if (this.activeSafeLock !== null) {
      if (e.code === 'Escape' && !e.repeat) {
        this.closeSafeLock();
      }
      return;
    }
    if (this.dialogueLines !== null) {
      if (e.code === 'Escape' && !e.repeat) {
        this.closeDialogue();
      }
      return;
    }
    this.keys.add(e.code);
    if (e.repeat) return;

    if (e.code === 'KeyV') {
      this.toggleFpTp();
    } else if (e.code === 'KeyE' && this.cameraMode !== 'freeFly') {
      this.beginInteractHold();
    } else if (e.code === 'KeyQ' && this.cameraMode !== 'freeFly') {
      this.dropCarried(true);
    } else if ((e.code === 'Space' || e.code === 'KeyB') && this.getActivePropManager().isHiding()) {
      e.preventDefault();
      this.setHoldingBreath(true);
    } else if (e.code === 'KeyC' && this.cameraMode !== 'freeFly') {
      this.setCrouchInput(true);
    } else if (e.code === 'KeyF' && this.cameraMode !== 'freeFly') {
      this.handleFlashlightInput(true);
    } else if (e.code === 'KeyK' && this.cameraMode !== 'freeFly') {
      this.toggleNobitaCutaway();
    } else if (e.code === 'KeyG') {
      this.setCameraMode(this.cameraMode === 'freeFly' ? this.lastPlayMode : 'freeFly');
    } else if (e.code === 'KeyR') {
      if (this.activeCornerInterior) {
        this.devToggleHouse3Radio();
      } else {
        this.setCameraMode(this.cameraMode === 'referenceIso' ? this.lastPlayMode : 'referenceIso');
      }
    } else if (e.code === 'KeyL') {
      this.toggleLabels();
    } else if (e.code === 'KeyM') {
      this.toggleMinimap();
    } else if (e.code === 'KeyO') {
      this.toggleRefOverlay();
    } else if (e.code.startsWith('Digit')) {
      const num = parseInt(e.code.replace('Digit', ''), 10);
      if (num >= 1 && num <= 9) {
        this.teleportToKey(num);
      }
    }
  };

  private readonly handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
    if (e.code === 'KeyE') {
      this.endInteractHold();
    }
    if (e.code === 'Space' || e.code === 'KeyB') {
      if (this.getActivePropManager().isHiding()) {
        this.setHoldingBreath(false);
      }
    }
    if (e.code === 'KeyC' && this.settings.crouchMode === 'hold') {
      this.setCrouchInput(false);
    } else if (e.code === 'KeyF' && this.settings.torchMode === 'hold') {
      this.handleFlashlightInput(false);
    }
  };

  private readonly handlePointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.emitHud();
  };

  private readonly handleMouseDown = (e: MouseEvent): void => {
    if (this.appPhase !== 'playing' || this.externalPaused) return;
    if (e.button !== 0) return;
    if (this.cameraMode !== 'referenceIso' && !this.pointerLocked) {
      this.requestPointerLock();
    }
    this.mouseDragging = true;
    this.lastMouseX = e.clientX;
    this.lastMouseY = e.clientY;
  };

  private readonly handleMouseMove = (e: MouseEvent): void => {
    if (this.appPhase !== 'playing' || this.externalPaused) return;
    const sens = 0.0022 * this.settings.sensitivity;
    const ySign = this.settings.invertY ? 1 : -1;

    if (this.pointerLocked) {
      const dx = THREE.MathUtils.clamp(e.movementX || 0, -140, 140);
      const dy = THREE.MathUtils.clamp(e.movementY || 0, -140, 140);
      this.applyLookDelta(-dx * sens, dy * sens * ySign);
      return;
    }

    if (!this.mouseDragging) return;
    const dx = e.clientX - this.lastMouseX;
    const dy = e.clientY - this.lastMouseY;
    this.lastMouseX = e.clientX;
    this.lastMouseY = e.clientY;

    if (this.cameraMode === 'referenceIso') {
      const scale = this.isoFrustum / Math.max(400, this.container.clientHeight);
      this.isoTarget.x -= (dx * 0.68 - dy * 0.68) * scale;
      this.isoTarget.z -= (dx * 0.68 + dy * 0.68) * scale;
      this.isoTarget.x = THREE.MathUtils.clamp(this.isoTarget.x, -45, 55);
      this.isoTarget.z = THREE.MathUtils.clamp(this.isoTarget.z, -55, 55);
      this.updateOrthoCamera();
    } else {
      this.applyLookDelta(-dx * sens * 1.4, dy * sens * 1.4 * ySign);
    }
  };

  private readonly handleMouseUp = (): void => {
    this.mouseDragging = false;
  };

  private readonly handleWheel = (e: WheelEvent): void => {
    if (this.appPhase !== 'playing' || this.externalPaused) return;
    e.preventDefault();
    if (this.cameraMode === 'referenceIso') {
      this.isoFrustum = THREE.MathUtils.clamp(this.isoFrustum + e.deltaY * 0.06, 36, 155);
      this.updateOrthoCamera();
    }
  };

  private readonly handleResize = (): void => {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.perspCam.aspect = w / h;
    this.perspCam.updateProjectionMatrix();
    this.updateOrthoCamera();
    if (this.editor.isActive()) this.editor.updateCamera();
    if (this.interiorEditor.isActive()) this.interiorEditor.updateCameraAspect();
    this.renderer.setSize(w, h);
    this.postProcessor.setSize(w, h);
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('orientationchange', this.handleResize);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    this.renderer.domElement.addEventListener('mousedown', this.handleMouseDown);
    this.renderer.domElement.addEventListener('wheel', this.handleWheel, { passive: false });
  }

  public dispose(): void {
    this.disposed = true;
    this.stopRenderLoop();
    this.releasePointerLock();
    this.unsubNoise();
    this.cutsceneEngine.dispose();
    this.devClearSpawnedCreatures(true);
    this.houseCreature.dispose();
    this.house2Creature.dispose();
    this.house3Creature.dispose();
    this.house4Creature.dispose();
    this.nightCreature.dispose();
    this.noiseRings.dispose();
    this.interactHelper.dispose();
    this.postProcessor.dispose();
    this.interiorEditor.dispose();
    if (this.activeInterior) {
      this.activeInterior.dispose();
      this.activeInterior = null;
    }
    if (this.activeGardenInterior) {
      this.activeGardenInterior.dispose();
      this.activeGardenInterior = null;
    }
    if (this.activeCornerInterior) {
      this.activeCornerInterior.dispose();
      this.activeCornerInterior = null;
    }
    if (this.activeMansionInterior) {
      this.activeMansionInterior.dispose();
      this.activeMansionInterior = null;
    }
    this.editor.dispose();

    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('orientationchange', this.handleResize);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    this.renderer.domElement.removeEventListener('mousedown', this.handleMouseDown);
    this.renderer.domElement.removeEventListener('wheel', this.handleWheel);

    if (this.pendingSync) {
      const gl2 = this.renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl2.deleteSync === 'function') {
        gl2.deleteSync(this.pendingSync);
      }
      this.pendingSync = null;
    }

    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          for (const m of obj.material) m.dispose();
        } else if (obj.material) {
          obj.material.dispose();
        }
      }
    });
    this.mats.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

export { LANDMARKS };
