import * as THREE from 'three';
import {
  CreatureArchetypeConfig,
  CreatureArchetypeId,
  DifficultyLevel,
  DifficultyPresetConfig,
  GAME_CONFIG,
  QualityTier,
  TimeOfDayPhase,
} from '../config/gameConfig';
import { ColliderBox } from '../tsukimidai/config';
import { audioEngine } from './audioEngine';
import {
  createBehaviorForArchetype,
  createEmptyFrameEffect,
  CreatureArchetypeFrameEffect,
  CreatureBehaviorHost,
  CreaturePropWorldHooks,
  ICreatureBehavior,
} from './creatureBehaviors';
import { createSkinForArchetype, ICreatureSkin } from './creatureSkins';
import { CreatureAnimName, ICreatureVisual, MascotCreatureVisual } from './creatureVisuals';
import { GameEventMap, Vec3Like } from './eventBus';
import { BuildingNavGrid, RoomAuditDef } from './navGrid';
import { HidingSpotDef, HidingStateSnapshot } from './propInteractionSystem';
import type { ActiveAttractorInfo } from './attractorSystem';
import type { SecurityAlertSnapshot } from './securityCameraSystem';

export type CreatureState =
  | 'Sleeping'
  | 'Suspicious'
  | 'Investigating'
  | 'Chasing'
  | 'Searching'
  | 'Returning';

export type CreatureRole = 'house_sleeper' | 'night_patrol';

export interface CreatureDebugSnapshot {
  id: string;
  label: string;
  archetypeId: CreatureArchetypeId;
  behaviorLabel: string;
  statusNote: string;
  state: CreatureState;
  alert01: number;
  indoor: boolean;
  worldPos: { x: number; y: number; z: number };
  headWorldPos: { x: number; y: number; z: number };
  distanceToPlayer: number;
  canSeePlayer: boolean;
  checkingSpotId: string | null;
  visionConeDeg: number;
  visionRangeM: number;
  hearingMult: number;
}

export interface CreatureUpdateContext {
  dt: number;
  elapsed: number;
  timeOfDay: TimeOfDayPhase;
  difficulty: DifficultyLevel;
  playerPos: THREE.Vector3;
  playerEyePos: THREE.Vector3;
  playerIndoor: boolean;
  playerInSafeZone: boolean;
  playerInDarkness: boolean;
  /** Whether the player's flashlight/torch beam is currently turned ON (Collector spots at 2x range) */
  playerTorchOn?: boolean;
  playerHiding: HidingStateSnapshot;
  /** Active walls and closed door colliders that block vision */
  sightBlockers: ColliderBox[];
  /** Indoor navigation grid (when indoor) */
  navGrid?: BuildingNavGrid | null;
  /** Indoor room anchor list for room-by-room Searching */
  rooms?: RoomAuditDef[];
  /** Indoor hiding spots that can be inspected during Searching */
  hidingSpots?: HidingSpotDef[];
  /** Prop/door world hooks for Hostess (Tidy) and Perfectionist (Learn) */
  propWorld?: CreaturePropWorldHooks | null;
  /** Live security camera / laser beam alert snapshot for The Collector (Display) */
  securityAlert?: SecurityAlertSnapshot | null;
  /** Active reusable Attractors (radio, TV, jukebox, music box) in the current space */
  activeAttractors?: ActiveAttractorInfo[];
  /** Floor/terrain height resolver at (x, currentY, z) */
  getFloorHeight: (x: number, currentY: number, z: number) => number;
  /** Opens a closed interior door near creature position; returns true if opened */
  openDoorNear?: (pos: Vec3Like, radius: number) => boolean;
  /** Opens wardrobe/closet/curtain meshes when creature checks a hiding spot */
  openHidingContainer?: (spotId: string) => boolean;
  /** Fired once when a sleeping creature wakes up */
  onWakeUp?: (creature: Creature) => void;
  /** Fired whenever the creature spots the player directly */
  onPlayerSeen?: (creature: Creature) => void;
  /** Fired when creature inspects player's hiding spot and player survives by holding breath */
  onHeldBreathSurvived?: (creature: Creature, spot: HidingSpotDef) => void;
  /** Fired when creature catches the player (grab / failed hide check) */
  onCatchPlayer?: (creature: Creature) => void;
}

interface PatrolNode {
  id: string;
  x: number;
  z: number;
  neighbors: readonly string[];
}

const _tmpV1 = new THREE.Vector3();
const _tmpV2 = new THREE.Vector3();
const _tmpDir = new THREE.Vector3();
const _headPos = new THREE.Vector3();

function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

/**
 * Fast 3D ray-vs-AABB slab test for line-of-sight wall & closed door occlusion.
 * Returns true if the segment (p0 -> p1) intersects box b strictly between t in (0.02, 0.98).
 */
export function segmentIntersectsAABB(
  p0x: number,
  p0y: number,
  p0z: number,
  p1x: number,
  p1y: number,
  p1z: number,
  b: ColliderBox
): boolean {
  const dx = p1x - p0x;
  const dy = p1y - p0y;
  const dz = p1z - p0z;

  let tmin = 0.02;
  let tmax = 0.98;

  if (Math.abs(dx) < 1e-6) {
    if (p0x < b.minX || p0x > b.maxX) return false;
  } else {
    const inv = 1 / dx;
    let t1 = (b.minX - p0x) * inv;
    let t2 = (b.maxX - p0x) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return false;
  }

  if (Math.abs(dy) < 1e-6) {
    if (p0y < b.minY || p0y > b.maxY) return false;
  } else {
    const inv = 1 / dy;
    let t1 = (b.minY - p0y) * inv;
    let t2 = (b.maxY - p0y) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return false;
  }

  if (Math.abs(dz) < 1e-6) {
    if (p0z < b.minZ || p0z > b.maxZ) return false;
  } else {
    const inv = 1 / dz;
    let t1 = (b.minZ - p0z) * inv;
    let t2 = (b.maxZ - p0z) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return false;
  }

  return tmax >= tmin;
}

/**
 * Lightweight A* street navigation graph for the outdoor night patrolling creature.
 * Keeps routes strictly along Tsukimidai roads and outside the Urayama Hub safe zone.
 */
export class OutdoorStreetGraph {
  private readonly nodes = new Map<string, PatrolNode>();
  private readonly nodeList: PatrolNode[] = [];

  constructor(nodes: readonly PatrolNode[] = GAME_CONFIG.creature.outdoorPatrolNodes) {
    for (const n of nodes) {
      this.nodes.set(n.id, n);
      this.nodeList.push(n);
    }
  }

  public getNode(id: string): PatrolNode | undefined {
    return this.nodes.get(id);
  }

  public findNearestNode(x: number, z: number): PatrolNode {
    let best = this.nodeList[0];
    let bestD2 = Infinity;
    for (let i = 0; i < this.nodeList.length; i++) {
      const n = this.nodeList[i];
      const d2 = (n.x - x) * (n.x - x) + (n.z - z) * (n.z - z);
      if (d2 < bestD2) {
        bestD2 = d2;
        best = n;
      }
    }
    return best;
  }

  public isInsideHubSafeZone(x: number, z: number): boolean {
    const hub = GAME_CONFIG.hub.shrineCenter;
    const minDist = GAME_CONFIG.hub.safeZoneRadius + GAME_CONFIG.creature.outdoorSafeZoneBufferM;
    return Math.hypot(x - hub.x, z - hub.z) < minDist;
  }

  public findPath(
    fromX: number,
    fromZ: number,
    toX: number,
    toZ: number
  ): Array<{ x: number; y: number; z: number }> {
    let goalX = toX;
    let goalZ = toZ;
    if (this.isInsideHubSafeZone(goalX, goalZ)) {
      goalX = GAME_CONFIG.creature.outdoorHubEntrance.x;
      goalZ = GAME_CONFIG.creature.outdoorHubEntrance.z;
    }

    const startNode = this.findNearestNode(fromX, fromZ);
    const goalNode = this.findNearestNode(goalX, goalZ);

    if (startNode.id === goalNode.id) {
      return [{ x: goalX, y: 0, z: goalZ }];
    }

    const gScore = new Map<string, number>();
    const fScore = new Map<string, number>();
    const cameFrom = new Map<string, string>();
    const open = new Set<string>([startNode.id]);
    const closed = new Set<string>();

    gScore.set(startNode.id, 0);
    fScore.set(startNode.id, Math.hypot(startNode.x - goalNode.x, startNode.z - goalNode.z));

    let found = false;
    while (open.size > 0) {
      let curId = '';
      let bestF = Infinity;
      open.forEach((id) => {
        const f = fScore.get(id) ?? Infinity;
        if (f < bestF) {
          bestF = f;
          curId = id;
        }
      });
      if (!curId) break;
      if (curId === goalNode.id) {
        found = true;
        break;
      }
      open.delete(curId);
      closed.add(curId);

      const cur = this.nodes.get(curId)!;
      const curG = gScore.get(curId) ?? Infinity;

      for (const nbId of cur.neighbors) {
        if (closed.has(nbId)) continue;
        const nb = this.nodes.get(nbId);
        if (!nb || this.isInsideHubSafeZone(nb.x, nb.z)) continue;
        const tentG = curG + Math.hypot(nb.x - cur.x, nb.z - cur.z);
        if (tentG < (gScore.get(nbId) ?? Infinity)) {
          cameFrom.set(nbId, curId);
          gScore.set(nbId, tentG);
          fScore.set(nbId, tentG + Math.hypot(nb.x - goalNode.x, nb.z - goalNode.z));
          open.add(nbId);
        }
      }
    }

    if (!found) {
      return [{ x: goalNode.x, y: 0, z: goalNode.z }];
    }

    const pts: Array<{ x: number; y: number; z: number }> = [];
    let cur: string | undefined = goalNode.id;
    while (cur) {
      const n = this.nodes.get(cur)!;
      pts.push({ x: n.x, y: 0, z: n.z });
      cur = cameFrom.get(cur);
    }
    pts.reverse();

    if (
      Math.hypot(goalX - goalNode.x, goalZ - goalNode.z) > 1.0 &&
      Math.hypot(goalX - goalNode.x, goalZ - goalNode.z) < 14.0 &&
      !this.isInsideHubSafeZone(goalX, goalZ)
    ) {
      pts.push({ x: goalX, y: 0, z: goalZ });
    }
    return pts;
  }
}

/**
 * Modular Creature Kit:
 * Shared uncanny-mascot rig (ICreatureVisual) + swappable ICreatureSkin + pluggable ICreatureBehavior.
 * Supports all 5 Tsukimidai Nights archetypes (Generic, Hostess, Crooner, Collector, Perfectionist, Finale Boss).
 */
export class Creature {
  public readonly id: string;
  public readonly label: string;
  public readonly role: CreatureRole;
  public readonly indoor: boolean;
  public readonly archetypeId: CreatureArchetypeId;

  private archetypeCfg: CreatureArchetypeConfig;
  private visual: ICreatureVisual;
  private behavior: ICreatureBehavior;
  private readonly behaviorHost: CreatureBehaviorHost;
  public readonly root = new THREE.Group();

  public readonly position = new THREE.Vector3();
  public yaw = 0;

  private state: CreatureState = 'Sleeping';
  private alertMeter = 0; // 0..1
  private hasEverWoken = false;
  private active = true;
  private hearingMult: number;
  private sightMult: number;
  private visionConeDeg: number;
  private visionRangeM: number;
  private torchRangeMult: number;
  private searchTimeMult: number;
  private alertWakeThreshold: number;
  private alarmResponseMult: number;

  private readonly homePos = new THREE.Vector3();
  private homeYaw = 0;

  // Sensing & chasing memory
  private lastKnownPos = new THREE.Vector3();
  private hasLastKnownPos = false;
  private lastPlayerHeardPos = new THREE.Vector3();
  private hasLastPlayerHeardPos = false;
  private activeAttractorId: string | null = null;
  private attractorLingerTimer = 0;
  private attractorPos = new THREE.Vector3();
  private attractorReached = false;
  private readonly ignoredAttractorIds = new Map<string, number>();
  private canSeePlayerNow = false;
  private loseSightTimer = 0;
  private stateTimer = 0;
  private repathTimer = 0;
  private footstepAccum = 0;
  private currentSpeed = 0;

  // Pathfinding & stuck detection
  private path: Array<{ x: number; y: number; z: number }> = [];
  private pathIndex = 0;
  private stuckCheckPos = new THREE.Vector3();
  private stuckTimer = 0;
  private doorCheckTimer = 0;

  // Searching & hiding-spot inspection
  private searchTargetPos = new THREE.Vector3();
  private hasSearchTarget = false;
  private pendingHideSpot: HidingSpotDef | null = null;
  private inspectHideTimer = 0;
  private readonly checkedSpotCooldowns = new Map<string, number>();

  // Outdoor patrol state
  private readonly streetGraph: OutdoorStreetGraph;
  private patrolIdx = 0;

  // Grab / caught lock & wake-up grace window
  private grabbing = false;
  private grabTimer = 0;
  private wakeGraceTimer = 0;

  // Per-frame archetype effect output (vocal tells, Crooner blur/shake/stamina, Collector red alert)
  private frameEffect: CreatureArchetypeFrameEffect = createEmptyFrameEffect();

  // 3D Debug overlay meshes (attached to parent scene)
  private debugGroup: THREE.Group | null = null;
  private debugVisionMesh: THREE.Mesh | null = null;
  private debugVisionMat: THREE.MeshBasicMaterial | null = null;
  private debugHearRing: THREE.LineLoop | null = null;
  private debugHearMat: THREE.LineBasicMaterial | null = null;
  private debugPathLine: THREE.Line | null = null;
  private debugPathMat: THREE.LineBasicMaterial | null = null;
  private debugVisible = false;
  private lastHeardRadius = 6.0;

  constructor(opts: {
    id: string;
    label: string;
    role: CreatureRole;
    indoor: boolean;
    spawnPos: Vec3Like;
    spawnYaw?: number;
    initialState?: CreatureState;
    archetype?: CreatureArchetypeId;
    skin?: ICreatureSkin;
    behavior?: ICreatureBehavior;
    visual?: ICreatureVisual;
    streetGraph?: OutdoorStreetGraph;
    hearingMult?: number;
    sightMult?: number;
    searchTimeMult?: number;
    alertWakeThreshold?: number;
    alarmResponseMult?: number;
  }) {
    this.id = opts.id;
    this.label = opts.label;
    this.role = opts.role;
    this.indoor = opts.indoor;
    this.archetypeId = opts.archetype ?? 'generic';
    this.archetypeCfg = GAME_CONFIG.creature.archetypes[this.archetypeId];

    this.hearingMult = opts.hearingMult ?? this.archetypeCfg.hearingMultiplier;
    this.sightMult = opts.sightMult ?? this.archetypeCfg.sightMultiplier;
    this.visionConeDeg = this.archetypeCfg.visionConeDeg;
    this.visionRangeM = this.archetypeCfg.visionRangeM;
    this.torchRangeMult = this.archetypeCfg.torchRangeMultiplier;
    this.searchTimeMult = opts.searchTimeMult ?? this.archetypeCfg.searchTimeMultiplier;
    this.alertWakeThreshold = opts.alertWakeThreshold ?? this.archetypeCfg.alertWakeThreshold;
    this.alarmResponseMult = opts.alarmResponseMult ?? 1.0;

    const skin =
      opts.skin ?? createSkinForArchetype(this.archetypeId, opts.indoor ? 'indoor' : 'street');
    this.visual = opts.visual ?? new MascotCreatureVisual(skin);
    this.behavior = opts.behavior ?? createBehaviorForArchetype(this.archetypeId);
    this.streetGraph = opts.streetGraph ?? new OutdoorStreetGraph();

    this.behaviorHost = {
      creature: this,
      position: this.position,
      indoor: this.indoor,
      getState: () => this.state,
      getAlert01: () => this.alertMeter,
      canSeePlayer: () => this.canSeePlayerNow,
      setTargetAndInvestigate: (pos: Vec3Like, wakeIfSleeping = true) => {
        this.lastKnownPos.set(pos.x, pos.y, pos.z);
        this.hasLastKnownPos = true;
        if (this.state === 'Sleeping') {
          if (wakeIfSleeping) {
            this.wakeIntoInvestigate(this.activeWakeCallback);
          }
        } else {
          this.alertMeter = 1;
          this.pendingHideSpot = null;
          this.inspectHideTimer = 0;
          this.transitionState('Investigating');
          this.repathTimer = 0;
        }
      },
      startRoomSearch: (searchDurationSec?: number) => {
        if (this.state === 'Sleeping') {
          this.hasEverWoken = true;
          this.activeWakeCallback?.(this);
        }
        this.alertMeter = Math.max(this.alertMeter, 0.85);
        this.transitionState('Searching');
        this.stateTimer =
          (searchDurationSec ?? GAME_CONFIG.difficulty.presets.normal.searchTimeSec) *
          this.searchTimeMult;
        this.hasSearchTarget = false;
        this.repathTimer = 0;
      },
      addSearchTime: (extraSec: number) => {
        this.stateTimer = Math.min(45, this.stateTimer + extraSec);
      },
      isSpotOnCooldown: (spotId: string) => this.checkedSpotCooldowns.has(spotId),
      getCurrentSpeed: () => this.currentSpeed,
    };

    this.root.name = `creature_${opts.id}`;
    this.root.add(this.visual.root);

    this.homePos.set(opts.spawnPos.x, opts.spawnPos.y, opts.spawnPos.z);
    this.homeYaw = opts.spawnYaw ?? 0;
    this.position.copy(this.homePos);
    this.yaw = this.homeYaw;
    this.stuckCheckPos.copy(this.homePos);
    this.state = opts.initialState ?? (opts.role === 'house_sleeper' ? 'Sleeping' : 'Investigating');
    if (this.state === 'Searching') {
      this.stateTimer = GAME_CONFIG.difficulty.presets.normal.searchTimeSec * this.searchTimeMult;
    }

    this.syncTransform();
  }

  private activeWakeCallback?: (creature: Creature) => void;

  public getArchetypeId(): CreatureArchetypeId {
    return this.archetypeId;
  }

  public getArchetypeConfig(): CreatureArchetypeConfig {
    return this.archetypeCfg;
  }

  public getBehavior(): ICreatureBehavior {
    return this.behavior;
  }

  public getFrameEffect(): CreatureArchetypeFrameEffect {
    return this.frameEffect;
  }

  public getStateTimerRemaining(): number {
    return this.stateTimer;
  }

  /** Swap skin live on the shared uncanny-mascot rig (or future GLB skin adapter). */
  public setSkin(skin: ICreatureSkin): void {
    this.visual.setSkin?.(skin);
  }

  /** Swap pluggable AI behavior component at runtime. */
  public setBehavior(nextBehavior: ICreatureBehavior): void {
    this.behavior = nextBehavior;
    this.behavior.onReset?.();
  }

  /** Swap full visual rig at runtime (e.g., drop in an original GLB AnimationMixer adapter later). */
  public setVisual(nextVisual: ICreatureVisual): void {
    this.root.remove(this.visual.root);
    this.visual.dispose();
    this.visual = nextVisual;
    this.root.add(this.visual.root);
  }

  public setQuality(quality: QualityTier): void {
    this.visual.setQuality(quality);
  }

  public setActive(active: boolean): void {
    this.active = active;
    this.root.visible = active;
    if (this.debugGroup) {
      this.debugGroup.visible = active && this.debugVisible;
    }
  }

  public isActive(): boolean {
    return this.active;
  }

  public getState(): CreatureState {
    return this.state;
  }

  public getAlert01(): number {
    return this.alertMeter;
  }

  public hasWoken(): boolean {
    return this.hasEverWoken;
  }

  public getWakeGraceRemaining(): number {
    return this.wakeGraceTimer;
  }

  public getPath(): ReadonlyArray<{ x: number; y: number; z: number }> {
    return this.path;
  }

  public getActiveAttractorId(): string | null {
    return this.activeAttractorId;
  }

  public getAttractorLingerRemaining(): number {
    return this.attractorLingerTimer;
  }

  public getLastPlayerHeardPos(): { x: number; y: number; z: number } | null {
    if (!this.hasLastPlayerHeardPos) return null;
    return { x: this.lastPlayerHeardPos.x, y: this.lastPlayerHeardPos.y, z: this.lastPlayerHeardPos.z };
  }

  /** Dev-menu & test helper to force any creature state immediately. */
  public forceState(next: CreatureState, targetPos?: Vec3Like): void {
    this.grabbing = false;
    this.grabTimer = 0;
    this.wakeGraceTimer = 0;
    if (targetPos) {
      this.lastKnownPos.set(targetPos.x, targetPos.y, targetPos.z);
      this.hasLastKnownPos = true;
    }
    this.transitionState(next);
    if (next === 'Sleeping') {
      this.alertMeter = 0;
    } else {
      this.hasEverWoken = true;
      this.alertMeter = next === 'Suspicious' ? 0.55 : 1.0;
    }
    if (next === 'Suspicious') {
      this.stateTimer = GAME_CONFIG.creature.suspiciousDurationSec;
    } else if (next === 'Searching') {
      this.stateTimer = GAME_CONFIG.difficulty.presets.normal.searchTimeSec * this.searchTimeMult;
      this.hasSearchTarget = false;
    } else if (next === 'Chasing') {
      this.loseSightTimer = GAME_CONFIG.creature.loseSightSec;
    }
    this.repathTimer = 0;
  }

  /** Notifies archetype behavior (e.g. Perfectionist) that the player hid in a spot. */
  public recordPlayerHideSpot(spotId: string, roomId?: string): void {
    this.behavior.onPlayerHidInSpot?.(spotId, roomId);
  }

  public getHeadWorldPosition(out = new THREE.Vector3()): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    this.visual.headAnchor.getWorldPosition(out);
    return out;
  }

  public setCutsceneHeadTilt(radians: number): void {
    this.visual.setCutsceneHeadTilt?.(radians);
  }

  public updateCutsceneVisual(dt: number): void {
    if (!this.active) return;
    this.visual.updateAnimation('sleep', dt, 0, this.alertMeter);
    this.syncTransform();
  }

  public resetToHome(initialState?: CreatureState): void {
    this.position.copy(this.homePos);
    this.yaw = this.homeYaw;
    this.state = initialState ?? (this.role === 'house_sleeper' ? 'Sleeping' : 'Investigating');
    this.alertMeter = 0;
    this.hasEverWoken = false;
    this.canSeePlayerNow = false;
    this.hasLastKnownPos = false;
    this.hasLastPlayerHeardPos = false;
    this.activeAttractorId = null;
    this.attractorLingerTimer = 0;
    this.attractorReached = false;
    this.ignoredAttractorIds.clear();
    this.loseSightTimer = 0;
    this.stateTimer = 0;
    this.repathTimer = 0;
    this.currentSpeed = 0;
    this.path = [];
    this.pathIndex = 0;
    this.pendingHideSpot = null;
    this.inspectHideTimer = 0;
    this.hasSearchTarget = false;
    this.grabbing = false;
    this.grabTimer = 0;
    this.wakeGraceTimer = 0;
    this.patrolIdx = 0;
    this.checkedSpotCooldowns.clear();
    this.stuckCheckPos.copy(this.position);
    this.stuckTimer = 0;
    this.frameEffect = createEmptyFrameEffect();
    this.behavior.onReset?.();
    this.syncTransform();
  }

  /**
   * Attaches 3D debug meshes (archetype-accurate vision cone, hearing circle, A* path line) to a scene.
   */
  public attachDebugToScene(scene: THREE.Scene): void {
    if (!this.debugGroup) {
      this.debugGroup = new THREE.Group();
      this.debugGroup.name = `creature_debug_${this.id}`;

      const halfAngle = THREE.MathUtils.degToRad(this.visionConeDeg * 0.5);
      const segs = 24;
      const coneVerts: number[] = [];
      for (let i = 0; i < segs; i++) {
        const a0 = -halfAngle + (i / segs) * (halfAngle * 2);
        const a1 = -halfAngle + ((i + 1) / segs) * (halfAngle * 2);
        coneVerts.push(0, 0.08, 0);
        coneVerts.push(Math.sin(a0), 0.08, Math.cos(a0));
        coneVerts.push(Math.sin(a1), 0.08, Math.cos(a1));
      }
      const coneGeo = new THREE.BufferGeometry();
      coneGeo.setAttribute('position', new THREE.Float32BufferAttribute(coneVerts, 3));
      this.debugVisionMat = new THREE.MeshBasicMaterial({
        color: '#2ce874',
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      this.debugVisionMesh = new THREE.Mesh(coneGeo, this.debugVisionMat);
      this.debugGroup.add(this.debugVisionMesh);

      const ringPts: THREE.Vector3[] = [];
      for (let i = 0; i < 32; i++) {
        const ang = (i / 32) * Math.PI * 2;
        ringPts.push(new THREE.Vector3(Math.cos(ang), 0.09, Math.sin(ang)));
      }
      const ringGeo = new THREE.BufferGeometry().setFromPoints(ringPts);
      this.debugHearMat = new THREE.LineBasicMaterial({
        color: '#f5b030',
        transparent: true,
        opacity: 0.65,
      });
      this.debugHearRing = new THREE.LineLoop(ringGeo, this.debugHearMat);
      this.debugGroup.add(this.debugHearRing);

      const pathGeo = new THREE.BufferGeometry();
      pathGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(3 * 64), 3));
      pathGeo.setDrawRange(0, 0);
      this.debugPathMat = new THREE.LineBasicMaterial({
        color: '#38bdf8',
        transparent: true,
        opacity: 0.9,
      });
      this.debugPathLine = new THREE.Line(pathGeo, this.debugPathMat);
      this.debugPathLine.frustumCulled = false;
      this.debugGroup.add(this.debugPathLine);
    }

    if (this.debugGroup.parent !== scene) {
      this.debugGroup.parent?.remove(this.debugGroup);
      scene.add(this.debugGroup);
    }
    this.debugGroup.visible = this.active && this.debugVisible;
  }

  public detachDebugFromScene(): void {
    if (this.debugGroup && this.debugGroup.parent) {
      this.debugGroup.parent.remove(this.debugGroup);
    }
  }

  public setDebugVisible(visible: boolean): void {
    this.debugVisible = visible;
    if (this.debugGroup) {
      this.debugGroup.visible = this.active && visible;
    }
  }

  /**
   * Processes a gameEventBus 'noise' event (position, radius, source, indoor).
   * Returns true if the creature heard the noise.
   */
  public onNoiseEvent(
    evt: GameEventMap['noise'],
    difficulty: DifficultyLevel,
    onWakeUp?: (creature: Creature) => void
  ): boolean {
    if (!this.active || this.grabbing) return false;
    if (evt.indoor !== this.indoor) return false;
    if (evt.source === 'creature_door' || evt.source === 'creature_step') return false;

    this.activeWakeCallback = onWakeUp;

    const diff = GAME_CONFIG.difficulty.presets[difficulty];
    const effRadius = evt.radius * diff.hearingMultiplier * this.hearingMult;
    this.lastHeardRadius = Math.max(3.0, effRadius);

    const dx = evt.position.x - this.position.x;
    const dz = evt.position.z - this.position.z;
    const dy = Math.abs(evt.position.y - this.position.y);
    const floorAtten = this.indoor && dy > 1.8 ? 2.0 : 0;
    const dist = Math.hypot(dx, dz) + floorAtten;

    if (dist > effRadius) return false;

    if (!this.indoor && this.streetGraph.isInsideHubSafeZone(evt.position.x, evt.position.z)) {
      return false;
    }

    // Track last non-attractor player noise position so after lingering at an attractor the creature follows up!
    const srcLower = evt.source.toLowerCase();
    const isAttractorSound =
      srcLower.startsWith('attractor_') ||
      srcLower.includes('radio_warped') ||
      srcLower.includes('tv_static') ||
      srcLower.includes('music_box');
    if (!isAttractorSound) {
      this.lastPlayerHeardPos.set(evt.position.x, evt.position.y, evt.position.z);
      this.hasLastPlayerHeardPos = true;
    }

    // Let archetype behavior intercept or ignore noise (e.g. Crooner distractions, Hostess mess priority)
    if (this.behavior.onNoise) {
      const verdict = this.behavior.onNoise(evt, dist, effRadius, this.behaviorHost);
      if (verdict === 'ignore') return false;
      if (verdict === 'handled') return true;
    }

    const proximity01 = THREE.MathUtils.clamp(1 - dist / Math.max(0.5, effRadius), 0.18, 1.0);
    const loudBonus = evt.radius >= 8.5 ? 1.55 : evt.radius >= 5.5 ? 1.15 : 0.72;
    const gain = proximity01 * loudBonus * diff.alertFillMultiplier;

    this.lastKnownPos.set(evt.position.x, evt.position.y, evt.position.z);
    this.hasLastKnownPos = true;

    if (this.state === 'Sleeping') {
      const deltaAlert =
        evt.radius >= 8.5 ? Math.max(this.alertWakeThreshold, gain * 1.35) : gain * 0.52;
      this.alertMeter = Math.min(1, this.alertMeter + deltaAlert);
      if (this.alertMeter >= this.alertWakeThreshold) {
        this.wakeIntoInvestigate(onWakeUp);
      } else if (this.alertMeter >= GAME_CONFIG.creature.alertSuspiciousThreshold) {
        this.transitionState('Suspicious');
        this.stateTimer = GAME_CONFIG.creature.suspiciousDurationSec;
      }
      return true;
    }

    if (this.state === 'Suspicious') {
      this.alertMeter = Math.min(1, this.alertMeter + gain * 0.65);
      if (this.alertMeter >= this.alertWakeThreshold || evt.radius >= 5.5) {
        this.wakeIntoInvestigate(onWakeUp);
      } else {
        this.stateTimer = GAME_CONFIG.creature.suspiciousDurationSec;
      }
      return true;
    }

    if (this.state === 'Returning' || this.state === 'Searching' || this.state === 'Investigating') {
      this.alertMeter = 1;
      this.pendingHideSpot = null;
      this.inspectHideTimer = 0;
      this.transitionState('Investigating');
      this.repathTimer = 0;
      return true;
    }

    if (this.state === 'Chasing' && !this.canSeePlayerNow) {
      this.repathTimer = 0;
    }
    return true;
  }

  private wakeIntoInvestigate(onWakeUp?: (creature: Creature) => void): void {
    this.alertMeter = 1;
    const wasAsleep = !this.hasEverWoken;
    this.hasEverWoken = true;
    this.wakeGraceTimer = GAME_CONFIG.creature.wakeGraceSec * this.alarmResponseMult;
    this.transitionState('Investigating');
    this.repathTimer = 0;
    if (wasAsleep) {
      onWakeUp?.(this);
    }
  }

  private transitionState(next: CreatureState): void {
    if (this.state === next) return;
    this.state = next;
    this.stuckTimer = 0;
    this.stuckCheckPos.copy(this.position);
    if (next !== 'Searching') {
      this.pendingHideSpot = null;
      this.inspectHideTimer = 0;
      this.hasSearchTarget = false;
    }
  }

  public getEffectiveVisionRange(
    diff: DifficultyPresetConfig,
    playerInDarkness: boolean,
    playerTorchOn = false
  ): number {
    const baseRange = this.visionRangeM * this.sightMult * diff.visionRangeMultiplier;
    if (playerTorchOn && this.torchRangeMult > 1.0) {
      // Torchlight spotted from 2x range for The Collector (18 m -> 36 m)
      return baseRange * this.torchRangeMult;
    }
    return playerInDarkness ? baseRange * GAME_CONFIG.creature.darkVisionFactor : baseRange;
  }

  private evaluateVision(ctx: CreatureUpdateContext, diff: DifficultyPresetConfig): boolean {
    if (ctx.playerIndoor !== this.indoor) return false;
    if (!this.indoor && ctx.playerInSafeZone) return false;
    if (ctx.playerHiding.active && !ctx.playerHiding.transitioning) return false;

    const maxRange = this.getEffectiveVisionRange(
      diff,
      ctx.playerInDarkness,
      Boolean(ctx.playerTorchOn)
    );

    const eyeY = this.position.y + GAME_CONFIG.creature.eyeHeight * (this.indoor ? 0.92 : 1.0);
    const dx = ctx.playerEyePos.x - this.position.x;
    const dy = ctx.playerEyePos.y - eyeY;
    const dz = ctx.playerEyePos.z - this.position.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist > maxRange) return false;
    if (this.indoor && Math.abs(ctx.playerPos.y - this.position.y) > 2.2) return false;

    const fwdX = Math.sin(this.yaw);
    const fwdZ = Math.cos(this.yaw);
    const horizDist = Math.hypot(dx, dz);
    if (horizDist > 0.25) {
      const cosAng = (dx * fwdX + dz * fwdZ) / horizDist;
      const minCos = Math.cos(THREE.MathUtils.degToRad(this.visionConeDeg * 0.5));
      if (cosAng < minCos) return false;
    }

    const blockers = ctx.sightBlockers;
    for (let i = 0; i < blockers.length; i++) {
      const b = blockers[i];
      if (
        segmentIntersectsAABB(
          this.position.x,
          eyeY,
          this.position.z,
          ctx.playerEyePos.x,
          ctx.playerEyePos.y,
          ctx.playerEyePos.z,
          b
        )
      ) {
        return false;
      }
    }
    return true;
  }

  public update(ctx: CreatureUpdateContext): CreatureArchetypeFrameEffect {
    this.frameEffect = createEmptyFrameEffect();
    if (!this.active) return this.frameEffect;

    this.activeWakeCallback = ctx.onWakeUp;
    const dt = ctx.dt;
    const diff = GAME_CONFIG.difficulty.presets[ctx.difficulty];

    if (this.checkedSpotCooldowns.size > 0) {
      this.checkedSpotCooldowns.forEach((t, k) => {
        if (t - dt <= 0) this.checkedSpotCooldowns.delete(k);
        else this.checkedSpotCooldowns.set(k, t - dt);
      });
    }

    if (this.grabbing) {
      this.grabTimer += dt;
      const toPlayerYaw = Math.atan2(
        ctx.playerPos.x - this.position.x,
        ctx.playerPos.z - this.position.z
      );
      this.yaw = this.dampAngle(this.yaw, toPlayerYaw, 18, dt);
      this.currentSpeed = 0;
      this.visual.updateAnimation('grab', dt, 0, 1);
      this.syncTransform();
      this.updateDebugOverlay(diff, ctx.playerInDarkness, Boolean(ctx.playerTorchOn));
      return this.frameEffect;
    }

    if (this.wakeGraceTimer > 0) {
      this.wakeGraceTimer = Math.max(0, this.wakeGraceTimer - dt);
      if (this.hasLastKnownPos) {
        const lookYaw = Math.atan2(
          this.lastKnownPos.x - this.position.x,
          this.lastKnownPos.z - this.position.z
        );
        this.yaw = this.dampAngle(this.yaw, lookYaw, 5.5, dt);
      }
      this.currentSpeed = 0;
      this.visual.updateAnimation('wake', dt, 0, this.alertMeter);
      this.syncTransform();
      this.behavior.onUpdate?.(ctx, this.behaviorHost, this.frameEffect);
      this.updateDebugOverlay(diff, ctx.playerInDarkness, Boolean(ctx.playerTorchOn));
      return this.frameEffect;
    }

    this.canSeePlayerNow = this.state !== 'Sleeping' ? this.evaluateVision(ctx, diff) : false;

    if (this.canSeePlayerNow) {
      this.lastKnownPos.copy(ctx.playerPos);
      this.hasLastKnownPos = true;
      this.loseSightTimer = GAME_CONFIG.creature.loseSightSec;
      this.alertMeter = 1;
      if (!this.hasEverWoken) {
        this.hasEverWoken = true;
        ctx.onWakeUp?.(this);
      }
      ctx.onPlayerSeen?.(this);
      if (this.state !== 'Chasing') {
        this.transitionState('Chasing');
        this.repathTimer = 0;
      }
    }

    if (this.role === 'house_sleeper' && ctx.timeOfDay === 'dusk' && this.state === 'Sleeping') {
      const duskRate = this.hasEverWoken ? 0.38 : 0.09;
      this.alertMeter = Math.min(1, this.alertMeter + dt * duskRate);
      if (this.alertMeter >= this.alertWakeThreshold) {
        this.hasLastKnownPos = true;
        this.lastKnownPos.set(ctx.playerPos.x, ctx.playerPos.y, ctx.playerPos.z);
        this.wakeIntoInvestigate(ctx.onWakeUp);
      }
    }

    if (this.role === 'house_sleeper' && ctx.timeOfDay === 'night' && this.state === 'Sleeping') {
      this.hasLastKnownPos = true;
      this.lastKnownPos.copy(ctx.playerPos);
      this.wakeIntoInvestigate(ctx.onWakeUp);
    }

    if (this.ignoredAttractorIds.size > 0) {
      this.ignoredAttractorIds.forEach((t, k) => {
        if (t - dt <= 0) this.ignoredAttractorIds.delete(k);
        else this.ignoredAttractorIds.set(k, t - dt);
      });
    }

    // Generic Attractor sensing (radio / TV / jukebox / music box): lures creature, lingers ~20 s, then checks last heard player pos!
    if (ctx.activeAttractors && !this.canSeePlayerNow) {
      const activeList = ctx.activeAttractors;
      if (this.activeAttractorId) {
        const curAtt = activeList.find((a) => a.id === this.activeAttractorId);
        if (!curAtt) {
          // Attractor was switched off -> head to last heard player position if available!
          this.activeAttractorId = null;
          this.attractorLingerTimer = 0;
          this.attractorReached = false;
          if (this.hasLastPlayerHeardPos) {
            this.lastKnownPos.copy(this.lastPlayerHeardPos);
            this.hasLastKnownPos = true;
            this.transitionState('Investigating');
            this.repathTimer = 0;
          }
        } else {
          this.attractorPos.set(curAtt.position.x, curAtt.position.y, curAtt.position.z);
          this.lastKnownPos.copy(this.attractorPos);
          this.hasLastKnownPos = true;
        }
      } else if (activeList.length > 0 && this.state !== 'Chasing') {
        let bestAtt: ActiveAttractorInfo | null = null;
        let bestDist = Infinity;
        for (let i = 0; i < activeList.length; i++) {
          const att = activeList[i];
          if (att.indoor !== this.indoor) continue;
          if (this.ignoredAttractorIds.has(att.id)) continue;
          const effR = att.radius * diff.hearingMultiplier * this.hearingMult;
          const dy = Math.abs(att.position.y - this.position.y);
          const floorAtten = this.indoor && dy > 1.8 ? 2.0 : 0;
          const dist = Math.hypot(att.position.x - this.position.x, att.position.z - this.position.z) + floorAtten;
          if (dist <= effR && dist < bestDist) {
            bestDist = dist;
            bestAtt = att;
          }
        }
        if (bestAtt) {
          this.activeAttractorId = bestAtt.id;
          this.attractorLingerTimer = bestAtt.lingerSec;
          this.attractorReached = false;
          this.attractorPos.set(bestAtt.position.x, bestAtt.position.y, bestAtt.position.z);
          this.lastKnownPos.copy(this.attractorPos);
          this.hasLastKnownPos = true;
          if (this.state === 'Sleeping' || this.state === 'Suspicious') {
            this.wakeIntoInvestigate(ctx.onWakeUp);
          } else {
            this.alertMeter = 1;
            this.transitionState('Investigating');
            this.repathTimer = 0;
          }
        }
      }
    } else if (this.canSeePlayerNow && this.activeAttractorId) {
      // Spotting the player immediately breaks attractor fascination
      this.activeAttractorId = null;
      this.attractorLingerTimer = 0;
      this.attractorReached = false;
    }

    // Run archetype behavior hook (Tidy mess tracking, Sing aura/silence, Display red alert, Learn door locking)
    this.behavior.onUpdate?.(ctx, this.behaviorHost, this.frameEffect);

    const indoorMult = this.indoor ? GAME_CONFIG.creature.indoorSpeedMultiplier : 1.0;
    const walkSpd = this.archetypeCfg.walkSpeed * diff.walkSpeedMultiplier * indoorMult;
    const searchSpd = this.archetypeCfg.searchSpeed * diff.walkSpeedMultiplier * indoorMult;
    const chaseSpd = this.archetypeCfg.chaseSpeed * diff.chaseSpeedMultiplier * indoorMult;

    let anim: CreatureAnimName = 'sleep';
    this.currentSpeed = 0;

    switch (this.state) {
      case 'Sleeping': {
        anim = this.archetypeId === 'collector' ? 'statue' : 'sleep';
        if (ctx.timeOfDay === 'day') {
          this.alertMeter = Math.max(0, this.alertMeter - diff.alertDrainRate * dt);
        }
        this.yaw = this.dampAngle(this.yaw, this.homeYaw, 4, dt);
        // The Collector starts disguised as a display statue in the Gallery and wakes if bumped!
        if (
          this.archetypeId === 'collector' &&
          ctx.playerIndoor === this.indoor &&
          !(ctx.playerHiding.active && !ctx.playerHiding.transitioning) &&
          Math.abs(ctx.playerPos.y - this.position.y) < 1.35
        ) {
          const bumpDist = Math.hypot(
            ctx.playerPos.x - this.position.x,
            ctx.playerPos.z - this.position.z
          );
          if (bumpDist <= 1.35) {
            this.lastKnownPos.copy(ctx.playerPos);
            this.hasLastKnownPos = true;
            this.wakeIntoInvestigate(ctx.onWakeUp);
          }
        }
        break;
      }

      case 'Suspicious': {
        anim = 'wake';
        this.stateTimer -= dt;
        if (this.hasLastKnownPos) {
          const lookYaw = Math.atan2(
            this.lastKnownPos.x - this.position.x,
            this.lastKnownPos.z - this.position.z
          );
          this.yaw = this.dampAngle(this.yaw, lookYaw, 6, dt);
        }
        this.alertMeter = Math.max(0, this.alertMeter - diff.alertDrainRate * 0.55 * dt);
        if (this.stateTimer <= 0) {
          if (this.alertMeter >= GAME_CONFIG.creature.alertSuspiciousThreshold) {
            this.wakeIntoInvestigate(ctx.onWakeUp);
          } else if (this.position.distanceTo(this.homePos) > 0.6) {
            this.transitionState('Returning');
            this.repathTimer = 0;
          } else {
            this.transitionState('Sleeping');
          }
        }
        break;
      }

      case 'Investigating': {
        anim = 'walk';
        if (this.activeAttractorId) {
          const distToAtt = Math.hypot(
            this.attractorPos.x - this.position.x,
            this.attractorPos.z - this.position.z
          );
          const sameAttFloor = !this.indoor || Math.abs(this.attractorPos.y - this.position.y) < 1.6;
          if (this.attractorReached || (distToAtt <= 2.1 && sameAttFloor)) {
            this.attractorReached = true;
            this.attractorLingerTimer -= dt;
            anim = 'search';
            // Slowly sway & face the attractor while lingering for ~20 s
            const faceAttYaw =
              Math.atan2(this.attractorPos.x - this.position.x, this.attractorPos.z - this.position.z) +
              Math.sin(ctx.elapsed * 1.4) * 0.45;
            this.yaw = this.dampAngle(this.yaw, faceAttYaw, 4.5, dt);
            this.currentSpeed = 0;
            if (this.attractorLingerTimer <= 0) {
              // Done lingering! Briefly ignore this attractor and head to last heard player position!
              this.ignoredAttractorIds.set(this.activeAttractorId, 16.0);
              this.activeAttractorId = null;
              this.attractorReached = false;
              if (this.hasLastPlayerHeardPos) {
                this.lastKnownPos.copy(this.lastPlayerHeardPos);
                this.hasLastKnownPos = true;
                this.repathTimer = 0;
              } else {
                this.hasLastKnownPos = false;
                this.transitionState('Searching');
                this.stateTimer = diff.searchTimeSec * this.searchTimeMult;
              }
            }
          } else {
            this.repathTimer -= dt;
            if (this.repathTimer <= 0) {
              this.repathTimer = GAME_CONFIG.creature.repathIntervalSec * 1.6;
              this.computePathTo(this.attractorPos, ctx);
            }
            const arrived = this.followPath(walkSpd, ctx);
            if (arrived) {
              this.attractorReached = true;
            }
          }
        } else if (this.role === 'night_patrol' && !this.hasLastKnownPos) {
          this.updateOutdoorPatrol(ctx, walkSpd);
        } else {
          this.repathTimer -= dt;
          if (this.repathTimer <= 0 && this.hasLastKnownPos) {
            this.repathTimer = GAME_CONFIG.creature.repathIntervalSec * 1.6;
            this.computePathTo(this.lastKnownPos, ctx);
          }
          // Collector sprints toward active camera red-alert targets!
          const moveSpd =
            this.archetypeId === 'collector' && this.frameEffect.redAlert01 > 0
              ? chaseSpd
              : walkSpd;
          const arrived = this.followPath(moveSpd, ctx);
          if (arrived) {
            this.hasLastKnownPos = false;
            this.transitionState('Searching');
            this.stateTimer = diff.searchTimeSec * this.searchTimeMult;
          }
        }
        break;
      }

      case 'Chasing': {
        anim = 'sprint';
        if (!this.indoor && ctx.playerInSafeZone) {
          this.canSeePlayerNow = false;
          this.hasLastKnownPos = false;
          this.transitionState('Returning');
          this.repathTimer = 0;
          break;
        }

        if (!this.canSeePlayerNow) {
          this.loseSightTimer -= dt;
        }

        this.repathTimer -= dt;
        if (this.repathTimer <= 0) {
          this.repathTimer = GAME_CONFIG.creature.repathIntervalSec;
          this.computePathTo(this.lastKnownPos, ctx);
        }

        const arrivedLastSeen = this.followPath(chaseSpd, ctx);

        const grabDist = this.indoor
          ? GAME_CONFIG.creature.grabRangeIndoor
          : GAME_CONFIG.creature.grabRangeOutdoor;
        const playerDist = Math.hypot(
          ctx.playerPos.x - this.position.x,
          ctx.playerPos.z - this.position.z
        );
        const sameFloor = !this.indoor || Math.abs(ctx.playerPos.y - this.position.y) < 1.3;
        if (
          ctx.playerIndoor === this.indoor &&
          sameFloor &&
          playerDist <= grabDist &&
          !(ctx.playerHiding.active && !ctx.playerHiding.transitioning) &&
          !(!this.indoor && ctx.playerInSafeZone)
        ) {
          this.triggerGrab(ctx);
          break;
        }

        if (!this.canSeePlayerNow && (this.loseSightTimer <= 0 || arrivedLastSeen)) {
          this.transitionState('Searching');
          this.stateTimer = diff.searchTimeSec * this.searchTimeMult;
        }
        break;
      }

      case 'Searching': {
        anim = 'search';
        this.stateTimer -= dt;

        if (this.pendingHideSpot) {
          const spot = this.pendingHideSpot;
          const distToSpot = Math.hypot(
            spot.exitPos.x - this.position.x,
            spot.exitPos.z - this.position.z
          );
          const sameFloor = Math.abs(spot.exitPos.y - this.position.y) < 1.5;

          if (distToSpot > 0.72 || !sameFloor) {
            this.repathTimer -= dt;
            if (this.repathTimer <= 0) {
              this.repathTimer = 0.8;
              this.computePathTo(spot.exitPos, ctx);
            }
            const stuckOrArrived = this.followPath(searchSpd, ctx);
            if (stuckOrArrived && distToSpot > 1.2) {
              this.checkedSpotCooldowns.set(spot.id, 14);
              this.pendingHideSpot = null;
            }
          } else {
            if (this.inspectHideTimer <= 0) {
              this.inspectHideTimer = 1.65;
              ctx.openHidingContainer?.(spot.id);
            }
            const faceYaw = Math.atan2(
              spot.cameraPos.x - this.position.x,
              spot.cameraPos.z - this.position.z
            );
            this.yaw = this.dampAngle(this.yaw, faceYaw, 9, dt);
            this.inspectHideTimer -= dt;

            if (this.inspectHideTimer <= 0.75) {
              const playerInThisSpot =
                ctx.playerHiding.active && ctx.playerHiding.spotId === spot.id;
              if (playerInThisSpot) {
                if (ctx.playerHiding.holdingBreath && !ctx.playerHiding.breathExhausted) {
                  this.checkedSpotCooldowns.set(spot.id, 18);
                  this.pendingHideSpot = null;
                  this.inspectHideTimer = 0;
                  this.hasSearchTarget = false;
                  ctx.onHeldBreathSurvived?.(this, spot);
                } else {
                  this.pendingHideSpot = null;
                  this.inspectHideTimer = 0;
                  this.triggerGrab(ctx);
                  break;
                }
              } else if (this.inspectHideTimer <= 0) {
                this.checkedSpotCooldowns.set(spot.id, 16);
                const checkedSpot = spot;
                this.pendingHideSpot = null;
                this.hasSearchTarget = false;
                // Notify archetype behavior (Perfectionist gains bonus search time!)
                this.behavior.onEmptyHideSpotChecked?.(checkedSpot, this.behaviorHost);
              }
            }
          }
        } else {
          if (!this.hasSearchTarget) {
            this.pickNextSearchObjective(ctx, diff);
          }
          if (this.hasSearchTarget) {
            const arrived = this.followPath(searchSpd, ctx);
            if (arrived) {
              this.hasSearchTarget = false;
            }
          }
        }

        if (this.stateTimer <= 0 && !this.grabbing) {
          this.transitionState('Returning');
          this.repathTimer = 0;
        }
        break;
      }

      case 'Returning': {
        anim = 'walk';
        if (this.role === 'night_patrol') {
          this.transitionState('Investigating');
          this.hasLastKnownPos = false;
          this.repathTimer = 0;
          break;
        }
        this.repathTimer -= dt;
        if (this.repathTimer <= 0) {
          this.repathTimer = 1.2;
          this.computePathTo(this.homePos, ctx);
        }
        const arrivedHome = this.followPath(walkSpd * 0.9, ctx);
        if (arrivedHome || this.position.distanceTo(this.homePos) < 0.55) {
          this.position.copy(this.homePos);
          this.alertMeter = 0;
          this.transitionState('Sleeping');
        }
        break;
      }
    }

    this.position.y = ctx.getFloorHeight(this.position.x, this.position.y, this.position.z);

    if (this.currentSpeed > 0.35) {
      this.footstepAccum += this.currentSpeed * dt;
      const strideLen = this.state === 'Chasing' ? 0.95 : 0.8;
      if (this.footstepAccum >= strideLen) {
        this.footstepAccum = 0;
        const pDist = Math.hypot(
          ctx.playerPos.x - this.position.x,
          ctx.playerPos.z - this.position.z
        );
        if (ctx.playerIndoor === this.indoor && pDist < 18) {
          const atten = THREE.MathUtils.clamp(1 - pDist / 18, 0.08, 0.85);
          audioEngine.playSfx(
            this.indoor ? 'footstep_wood' : 'footstep_concrete',
            this.position,
            atten * (this.state === 'Chasing' ? 0.95 : 0.58),
            0
          );
        }
      }
    }

    this.visual.updateAnimation(anim, dt, this.currentSpeed, this.alertMeter);
    this.syncTransform();
    this.updateDebugOverlay(diff, ctx.playerInDarkness, Boolean(ctx.playerTorchOn));
    return this.frameEffect;
  }

  private triggerGrab(ctx: CreatureUpdateContext): void {
    if (this.grabbing) return;
    this.grabbing = true;
    this.grabTimer = 0;
    this.currentSpeed = 0;
    ctx.onCatchPlayer?.(this);
  }

  private pickNextSearchObjective(ctx: CreatureUpdateContext, diff: DifficultyPresetConfig): void {
    // 1. Behavior-prioritized hiding spot (e.g., Perfectionist remembers last 3 hiding spots!)
    if (this.indoor && this.behavior.pickSearchSpot) {
      const remembered = this.behavior.pickSearchSpot(ctx, this.behaviorHost);
      if (remembered) {
        this.pendingHideSpot = remembered;
        this.inspectHideTimer = 0;
        this.computePathTo(remembered.exitPos, ctx);
        return;
      }
    }

    // 2. Standard hiding-spot inspection roll
    if (this.indoor && ctx.hidingSpots && ctx.hidingSpots.length > 0) {
      const candidates = ctx.hidingSpots.filter((s) => {
        if (this.checkedSpotCooldowns.has(s.id)) return false;
        const d = Math.hypot(s.exitPos.x - this.position.x, s.exitPos.z - this.position.z);
        const sameFloor = Math.abs(s.exitPos.y - this.position.y) < 1.6;
        return sameFloor && d <= 6.2;
      });
      if (candidates.length > 0 && Math.random() < diff.hidingCheckChance) {
        candidates.sort(
          (a, b) =>
            Math.hypot(a.exitPos.x - this.position.x, a.exitPos.z - this.position.z) -
            Math.hypot(b.exitPos.x - this.position.x, b.exitPos.z - this.position.z)
        );
        const chosen = candidates[Math.floor(Math.random() * Math.min(2, candidates.length))];
        this.pendingHideSpot = chosen;
        this.inspectHideTimer = 0;
        this.computePathTo(chosen.exitPos, ctx);
        return;
      }
    }

    // 3. Behavior-ordered room sweep (e.g., Perfectionist methodical room-by-room order)
    if (this.indoor && this.behavior.pickSearchRoom) {
      const nextRoom = this.behavior.pickSearchRoom(ctx, this.behaviorHost);
      if (nextRoom) {
        this.searchTargetPos.set(
          nextRoom.anchor.x,
          nextRoom.floor === '2F' ? 3.35 : 0.25,
          nextRoom.anchor.z
        );
        this.hasSearchTarget = true;
        this.computePathTo(this.searchTargetPos, ctx);
        return;
      }
    }

    // 4. Default room anchor / street node search
    if (this.indoor && ctx.rooms && ctx.rooms.length > 0) {
      const myFloor: '1F' | '2F' = this.position.y >= 1.8 ? '2F' : '1F';
      const sameFloorRooms = ctx.rooms.filter((r) => r.floor === myFloor);
      const pool = sameFloorRooms.length > 0 ? sameFloorRooms : ctx.rooms;
      const chosen = pool[Math.floor(Math.random() * pool.length)];
      this.searchTargetPos.set(chosen.anchor.x, chosen.floor === '2F' ? 3.35 : 0.25, chosen.anchor.z);
      this.hasSearchTarget = true;
      this.computePathTo(this.searchTargetPos, ctx);
    } else if (!this.indoor) {
      const nearest = this.streetGraph.findNearestNode(this.position.x, this.position.z);
      const nbId =
        nearest.neighbors[Math.floor(Math.random() * nearest.neighbors.length)] ?? nearest.id;
      const nb = this.streetGraph.getNode(nbId) ?? nearest;
      this.searchTargetPos.set(nb.x, 0, nb.z);
      this.hasSearchTarget = true;
      this.computePathTo(this.searchTargetPos, ctx);
    }
  }

  private updateOutdoorPatrol(ctx: CreatureUpdateContext, walkSpd: number): void {
    const route = GAME_CONFIG.creature.outdoorPatrolRouteIds;
    if (this.path.length === 0 || this.pathIndex >= this.path.length) {
      const playerHeadingNorth =
        !ctx.playerIndoor && !ctx.playerInSafeZone && ctx.playerPos.z < -12;
      let targetNodeId: string;
      if (playerHeadingNorth && Math.random() < 0.6) {
        targetNodeId = Math.random() < 0.55 ? 'st_bridge_lip' : 'st_bridge_approach';
      } else {
        targetNodeId = route[this.patrolIdx % route.length];
        this.patrolIdx = (this.patrolIdx + 1) % route.length;
      }
      const node = this.streetGraph.getNode(targetNodeId);
      if (node) {
        _tmpV1.set(node.x, 0, node.z);
        this.computePathTo(_tmpV1, ctx);
      }
    }
    this.followPath(walkSpd, ctx);
  }

  private computePathTo(goal: Vec3Like, ctx: CreatureUpdateContext): void {
    if (this.indoor && ctx.navGrid) {
      const nextPath = ctx.navGrid.findPath(this.position, goal);
      if (nextPath.length > 0) {
        this.path = nextPath;
        this.pathIndex = nextPath.length > 1 ? 1 : 0;
        return;
      }
    } else if (!this.indoor) {
      const nextPath = this.streetGraph.findPath(this.position.x, this.position.z, goal.x, goal.z);
      if (nextPath.length > 0) {
        this.path = nextPath;
        this.pathIndex = 0;
        return;
      }
    }
    let gx = goal.x;
    let gz = goal.z;
    if (!this.indoor && this.streetGraph.isInsideHubSafeZone(gx, gz)) {
      gx = GAME_CONFIG.creature.outdoorHubEntrance.x;
      gz = GAME_CONFIG.creature.outdoorHubEntrance.z;
    }
    this.path = [{ x: gx, y: goal.y, z: gz }];
    this.pathIndex = 0;
  }

  private followPath(speed: number, ctx: CreatureUpdateContext): boolean {
    if (this.path.length === 0 || this.pathIndex >= this.path.length) {
      this.currentSpeed = 0;
      return true;
    }

    const dt = ctx.dt;

    if (this.indoor && ctx.openDoorNear) {
      this.doorCheckTimer -= dt;
      if (this.doorCheckTimer <= 0) {
        this.doorCheckTimer = 0.25;
        ctx.openDoorNear(this.position, GAME_CONFIG.creature.doorOpenRange);
      }
    }

    const wp = this.path[this.pathIndex];
    const dx = wp.x - this.position.x;
    const dz = wp.z - this.position.z;
    const dist = Math.hypot(dx, dz);

    const reachRadius = this.pathIndex === this.path.length - 1 ? 0.36 : 0.28;
    if (dist <= reachRadius) {
      this.pathIndex++;
      if (this.pathIndex >= this.path.length) {
        this.currentSpeed = 0;
        return true;
      }
      return false;
    }

    const step = Math.min(dist, speed * dt);
    const nx = dx / Math.max(1e-5, dist);
    const nz = dz / Math.max(1e-5, dist);
    const nextX = this.position.x + nx * step;
    const nextZ = this.position.z + nz * step;

    if (!this.indoor && this.streetGraph.isInsideHubSafeZone(nextX, nextZ)) {
      this.currentSpeed = 0;
      this.path = [];
      this.pathIndex = 0;
      return true;
    }

    this.position.x = nextX;
    this.position.z = nextZ;
    if (this.indoor && Math.abs(wp.y - this.position.y) > 0.6) {
      this.position.y = THREE.MathUtils.damp(this.position.y, wp.y, 4.5, dt);
    }

    this.currentSpeed = step / Math.max(1e-4, dt);
    const desiredYaw = Math.atan2(nx, nz);
    this.yaw = this.dampAngle(this.yaw, desiredYaw, 11, dt);

    this.stuckTimer += dt;
    if (this.stuckTimer >= GAME_CONFIG.creature.stuckWindowSec) {
      const moved = Math.hypot(
        this.position.x - this.stuckCheckPos.x,
        this.position.z - this.stuckCheckPos.z
      );
      this.stuckCheckPos.copy(this.position);
      this.stuckTimer = 0;
      if (moved < GAME_CONFIG.creature.stuckMinMoveM) {
        this.pathIndex++;
        this.repathTimer = 0;
        if (this.indoor && ctx.openDoorNear) {
          ctx.openDoorNear(this.position, GAME_CONFIG.creature.doorOpenRange + 0.45);
        }
      }
    }

    return false;
  }

  private dampAngle(current: number, target: number, lambda: number, dt: number): number {
    const diff = normalizeAngle(target - current);
    return current + diff * (1 - Math.exp(-lambda * dt));
  }

  private syncTransform(): void {
    this.root.position.copy(this.position);
    this.root.rotation.y = this.yaw;
  }

  private updateDebugOverlay(
    diff: DifficultyPresetConfig,
    playerInDarkness: boolean,
    playerTorchOn: boolean
  ): void {
    if (!this.debugGroup) return;
    this.debugGroup.visible = this.active && this.debugVisible;
    if (!this.debugGroup.visible) return;

    const activeRange = this.getEffectiveVisionRange(diff, playerInDarkness, playerTorchOn);

    if (this.debugVisionMesh && this.debugVisionMat) {
      this.debugVisionMesh.position.copy(this.position);
      this.debugVisionMesh.rotation.y = this.yaw;
      this.debugVisionMesh.scale.set(activeRange, 1, activeRange);
      this.debugVisionMesh.visible = this.state !== 'Sleeping';
      if (this.state === 'Chasing' || this.frameEffect.redAlert01 > 0) {
        this.debugVisionMat.color.set('#ef4444');
      } else if (
        this.state === 'Searching' ||
        this.state === 'Investigating' ||
        this.state === 'Suspicious'
      ) {
        this.debugVisionMat.color.set('#f59e0b');
      } else {
        this.debugVisionMat.color.set('#22c55e');
      }
    }

    if (this.debugHearRing) {
      this.debugHearRing.position.copy(this.position);
      this.debugHearRing.scale.set(this.lastHeardRadius, 1, this.lastHeardRadius);
    }

    if (this.debugPathLine) {
      const posAttr = this.debugPathLine.geometry.getAttribute('position') as THREE.BufferAttribute;
      const remaining = Math.max(0, this.path.length - this.pathIndex);
      const totalPts = Math.min(64, remaining > 0 ? remaining + 1 : 0);
      if (totalPts >= 2) {
        posAttr.setXYZ(0, this.position.x, this.position.y + 0.18, this.position.z);
        for (let i = 0; i < totalPts - 1; i++) {
          const wp = this.path[this.pathIndex + i];
          posAttr.setXYZ(i + 1, wp.x, wp.y + 0.18, wp.z);
        }
        posAttr.needsUpdate = true;
        this.debugPathLine.geometry.setDrawRange(0, totalPts);
      } else {
        this.debugPathLine.geometry.setDrawRange(0, 0);
      }
    }
  }

  public getDebugSnapshot(playerPos: THREE.Vector3): CreatureDebugSnapshot {
    this.getHeadWorldPosition(_headPos);
    const dist = Math.hypot(
      playerPos.x - this.position.x,
      playerPos.z - this.position.z
    );
    return {
      id: this.id,
      label: this.label,
      archetypeId: this.archetypeId,
      behaviorLabel: this.behavior.label,
      statusNote: this.behavior.getDebugNote?.() ?? this.frameEffect.statusNote,
      state: this.state,
      alert01: this.alertMeter,
      indoor: this.indoor,
      worldPos: { x: this.position.x, y: this.position.y, z: this.position.z },
      headWorldPos: { x: _headPos.x, y: _headPos.y + 0.42, z: _headPos.z },
      distanceToPlayer: dist,
      canSeePlayer: this.canSeePlayerNow,
      checkingSpotId: this.pendingHideSpot?.id ?? null,
      visionConeDeg: this.visionConeDeg,
      visionRangeM: this.visionRangeM * this.sightMult,
      hearingMult: this.hearingMult,
    };
  }

  public dispose(): void {
    this.visual.dispose();
    if (this.debugGroup) {
      this.debugGroup.parent?.remove(this.debugGroup);
      this.debugVisionMesh?.geometry.dispose();
      this.debugVisionMat?.dispose();
      this.debugHearRing?.geometry.dispose();
      this.debugHearMat?.dispose();
      this.debugPathLine?.geometry.dispose();
      this.debugPathMat?.dispose();
      this.debugGroup = null;
    }
  }
}

export { _tmpV1, _tmpV2, _tmpDir };
