import * as THREE from 'three';
import { CreatureArchetypeId, GAME_CONFIG } from '../config/gameConfig';
import { NAMES } from '../config/names';
import { audioEngine } from './audioEngine';
import type { Creature, CreatureState, CreatureUpdateContext } from './creature';
import type { GameEventMap, Vec3Like } from './eventBus';
import type { RoomAuditDef } from './navGrid';
import type { HidingSpotDef } from './propInteractionSystem';

export interface CreatureMessItem {
  id: string;
  kind: 'open_door' | 'open_drawer' | 'moved_prop';
  pos: Vec3Like;
  roomId?: string;
  priority: number;
}

export interface CreaturePropWorldHooks {
  /** Returns currently messy items (open doors, open drawers/lids, moved/knocked props) */
  getMesses: () => CreatureMessItem[];
  /** Tidies (closes drawer/door or resets fallen prop) within radius; returns true if anything was tidied */
  tidyMessNear: (pos: Vec3Like, radius: number) => boolean;
  /** Closes an open interior door behind the creature after it walks through */
  closeDoorBehind: (pos: Vec3Like, prevPos: Vec3Like, radius: number) => boolean;
  /** Locks a door behind the creature (Perfectionist); requires key or hold-to-open */
  lockDoorBehind: (pos: Vec3Like, prevPos: Vec3Like, radius: number, holdSec?: number) => boolean;
}

export interface CreatureArchetypeFrameEffect {
  vocalMode: 'none' | 'hostess_hum' | 'crooner_sing' | 'crooner_sleep_hum';
  vocalProximity01: number;
  screenShake01: number;
  screenBlur01: number;
  staminaDrainMult: number;
  redAlert01: number;
  statusNote: string;
}

export function createEmptyFrameEffect(): CreatureArchetypeFrameEffect {
  return {
    vocalMode: 'none',
    vocalProximity01: 0,
    screenShake01: 0,
    screenBlur01: 0,
    staminaDrainMult: 1.0,
    redAlert01: 0,
    statusNote: '',
  };
}

export interface CreatureBehaviorHost {
  readonly creature: Creature;
  readonly position: THREE.Vector3;
  readonly indoor: boolean;
  getState(): CreatureState;
  getAlert01(): number;
  canSeePlayer(): boolean;
  setTargetAndInvestigate(pos: Vec3Like, wakeIfSleeping?: boolean): void;
  startRoomSearch(searchDurationSec?: number): void;
  addSearchTime(extraSec: number): void;
  isSpotOnCooldown(spotId: string): boolean;
  getCurrentSpeed(): number;
}

export interface ICreatureBehavior {
  readonly id: string;
  readonly label: string;
  readonly archetypeId: CreatureArchetypeId;
  onReset?(): void;
  /**
   * Called when a noise event falls inside effective hearing range.
   * Return 'handled' to skip default Creature noise response, 'ignore' to drop, or 'default'.
   */
  onNoise?(
    evt: GameEventMap['noise'],
    dist: number,
    effRadius: number,
    host: CreatureBehaviorHost
  ): 'handled' | 'default' | 'ignore';
  /** Per-frame hook after vision/state updates to emit vocal/screen effects and run custom logic */
  onUpdate?(
    ctx: CreatureUpdateContext,
    host: CreatureBehaviorHost,
    outEffect: CreatureArchetypeFrameEffect
  ): void;
  /** Optional custom hiding-spot priority selector during Searching */
  pickSearchSpot?(ctx: CreatureUpdateContext, host: CreatureBehaviorHost): HidingSpotDef | null;
  /** Optional custom room ordering selector during Searching */
  pickSearchRoom?(ctx: CreatureUpdateContext, host: CreatureBehaviorHost): RoomAuditDef | null;
  /** Fired whenever the creature finishes checking an empty hiding spot */
  onEmptyHideSpotChecked?(spot: HidingSpotDef, host: CreatureBehaviorHost): void;
  /** Records when the player enters a hiding spot or room (used by Perfectionist) */
  onPlayerHidInSpot?(spotId: string, roomId?: string): void;
  /** Concise debug readout for Dev HUD */
  getDebugNote?(): string;
}

// ============================================================================
// 0. GENERIC BEHAVIOR (House 1 & Night Patrol — preserves Task 1-5 AI)
// ============================================================================
export class GenericBehavior implements ICreatureBehavior {
  public readonly id = 'generic';
  public readonly label = NAMES.archetypeBehaviors.generic;
  public readonly archetypeId: CreatureArchetypeId = 'generic';
}

// ============================================================================
// 1. THE HOSTESS — BEHAVIOR "Tidy" (House 2)
// Notices open doors, open drawers, moved/fallen props & follows that mess trail;
// closes doors & resets props behind her; drawn to messes more than to footsteps;
// hums a soft tune louder as she gets closer.
// ============================================================================
export class TidyBehavior implements ICreatureBehavior {
  public readonly id = 'tidy';
  public readonly label = NAMES.archetypeBehaviors.hostess;
  public readonly archetypeId: CreatureArchetypeId = 'hostess';

  private messScanTimer = 0;
  private doorCloseTimer = 0;
  private activeMessTarget: CreatureMessItem | null = null;
  private prevPos = new THREE.Vector3();
  private hasPrevPos = false;
  private tidiedCount = 0;

  public onReset(): void {
    this.messScanTimer = 0;
    this.doorCloseTimer = 0;
    this.activeMessTarget = null;
    this.hasPrevPos = false;
    this.tidiedCount = 0;
  }

  public onNoise(
    evt: GameEventMap['noise'],
    _dist: number,
    _effRadius: number,
    host: CreatureBehaviorHost
  ): 'handled' | 'default' | 'ignore' {
    // Drawn to messes more than to footsteps: if actively following a mess trail, ignore soft footsteps
    const isFootstep =
      evt.source === 'walk_step' ||
      evt.source === 'crouch_step' ||
      evt.source === 'footstep' ||
      evt.source === 'run_step';
    if (isFootstep && this.activeMessTarget && evt.radius < 10.5 && host.getState() === 'Investigating') {
      return 'ignore';
    }
    return 'default';
  }

  public onUpdate(
    ctx: CreatureUpdateContext,
    host: CreatureBehaviorHost,
    outEffect: CreatureArchetypeFrameEffect
  ): void {
    const dt = ctx.dt;

    // 1. Continuous soft humming audio tell — louder as she gets closer (audible within 16 m)
    if (ctx.playerIndoor === host.indoor) {
      const dist = Math.hypot(
        ctx.playerPos.x - host.position.x,
        ctx.playerPos.z - host.position.z
      );
      const humRange = 16.0;
      if (dist < humRange) {
        const prox = THREE.MathUtils.clamp(1 - dist / humRange, 0.06, 1.0);
        // Slightly quieter while asleep, clear & eerie while awake
        outEffect.vocalMode = 'hostess_hum';
        outEffect.vocalProximity01 = host.getState() === 'Sleeping' ? prox * 0.42 : prox;
      }
    }

    if (!this.hasPrevPos) {
      this.prevPos.copy(host.position);
      this.hasPrevPos = true;
    }

    const propWorld = ctx.propWorld;
    if (!propWorld || !host.indoor) {
      this.prevPos.copy(host.position);
      return;
    }

    // 2. Close open doors behind her as she moves through hallways (traps escape routes!)
    this.doorCloseTimer -= dt;
    if (this.doorCloseTimer <= 0 && host.getState() !== 'Sleeping') {
      this.doorCloseTimer = 0.45;
      const moved = host.position.distanceTo(this.prevPos);
      if (moved > 0.25) {
        const closed = propWorld.closeDoorBehind(host.position, this.prevPos, 2.2);
        if (closed) {
          this.tidiedCount++;
          audioEngine.playSfx('tidy_prop', host.position, 0.65, 0);
        }
        this.prevPos.copy(host.position);
      }
    }

    // 3. Tidy any open drawer, fallen/moved prop, or ajar door within arm's reach
    if (host.getState() !== 'Sleeping' && host.getState() !== 'Chasing') {
      const tidied = propWorld.tidyMessNear(host.position, 1.55);
      if (tidied) {
        this.tidiedCount++;
        audioEngine.playSfx('tidy_prop', host.position, 0.72, 0);
        this.activeMessTarget = null;
      }
    }

    // 4. Scan for open doors, open drawers, and moved/fallen props to follow the mess trail
    this.messScanTimer -= dt;
    if (this.messScanTimer <= 0 && host.getState() !== 'Chasing') {
      this.messScanTimer = 0.8;
      const messes = propWorld.getMesses();
      if (messes.length > 0) {
        // Score messes by priority (open drawers & fallen props rank high, open doors form a trail)
        let best: CreatureMessItem | null = null;
        let bestScore = -Infinity;
        for (let i = 0; i < messes.length; i++) {
          const m = messes[i];
          const dist = Math.hypot(m.pos.x - host.position.x, m.pos.z - host.position.z);
          const floorPenalty = Math.abs(m.pos.y - host.position.y) > 1.8 ? 4.5 : 0;
          const totalDist = dist + floorPenalty;
          // Sleeping Hostess notices nearby messes within 10 m; awake Hostess tracks messes across the whole house (18 m)
          const maxSenseDist = host.getState() === 'Sleeping' ? 10.5 : 18.5;
          if (totalDist > maxSenseDist) continue;
          const score = m.priority * 6.0 - totalDist;
          if (score > bestScore) {
            bestScore = score;
            best = m;
          }
        }
        if (best) {
          this.activeMessTarget = best;
          if (
            host.getState() === 'Sleeping' ||
            host.getState() === 'Returning' ||
            host.getState() === 'Searching' ||
            host.getState() === 'Suspicious'
          ) {
            host.setTargetAndInvestigate(best.pos, true);
          } else if (host.getState() === 'Investigating') {
            host.setTargetAndInvestigate(best.pos, false);
          }
        } else {
          this.activeMessTarget = null;
        }
      } else {
        this.activeMessTarget = null;
      }
    }

    outEffect.statusNote = this.activeMessTarget
      ? `Tidying ${this.activeMessTarget.kind} (${this.tidiedCount} reset)`
      : `Humming (${this.tidiedCount} tidied)`;
  }

  public getDebugNote(): string {
    return this.activeMessTarget
      ? `Tidy → ${this.activeMessTarget.kind}`
      : `Tidy (${this.tidiedCount} reset)`;
  }
}

// ============================================================================
// 2. THE CROONER — BEHAVIOR "Sing" (House 3, the store)
// Sings constantly (loud wobbly tune). Within 8 m: screen shakes & blurs +
// sprint stamina drains faster. Hearing x1.6, sight x0.5, walk 2.8 / chase 3.9.
// Radio, TV, or thrown object distracts him; silence makes him suspicious and
// triggers "search the room".
// ============================================================================
export class SingBehavior implements ICreatureBehavior {
  public readonly id = 'sing';
  public readonly label = NAMES.archetypeBehaviors.crooner;
  public readonly archetypeId: CreatureArchetypeId = 'crooner';

  private silenceTimer = 0;
  private distractionCooldown = 0;
  private lastDistractionSource = '';

  public onReset(): void {
    this.silenceTimer = 0;
    this.distractionCooldown = 0;
    this.lastDistractionSource = '';
  }

  public onNoise(
    evt: GameEventMap['noise'],
    _dist: number,
    _effRadius: number,
    host: CreatureBehaviorHost
  ): 'handled' | 'default' | 'ignore' {
    // Any heard sound resets silence suspicion
    this.silenceTimer = 0;

    // Radio, TV, music-box, attractors, or thrown/knocked objects strongly distract him!
    const src = evt.source.toLowerCase();
    const isDistraction =
      src.includes('attractor') ||
      src.includes('radio') ||
      src.includes('tv') ||
      src.includes('music_box') ||
      src.includes('thrown') ||
      src.includes('knocked_prop') ||
      src.includes('piano');
    if (isDistraction) {
      this.lastDistractionSource = evt.source;
      this.distractionCooldown = 4.0;
      if (!host.canSeePlayer()) {
        host.setTargetAndInvestigate(evt.position, true);
        return 'handled';
      }
    }
    return 'default';
  }

  public onUpdate(
    ctx: CreatureUpdateContext,
    host: CreatureBehaviorHost,
    outEffect: CreatureArchetypeFrameEffect
  ): void {
    const dt = ctx.dt;
    if (this.distractionCooldown > 0) {
      this.distractionCooldown = Math.max(0, this.distractionCooldown - dt);
    }

    const cfg = GAME_CONFIG.creature.archetypes.crooner;
    const auraRange = cfg.singEffectRangeM ?? 8.0;
    const maxStaminaMult = cfg.singStaminaDrainMult ?? 1.85;

    const state = host.getState();
    const isSleeping = state === 'Sleeping';
    const isSinging = !isSleeping;

    if (ctx.playerIndoor === host.indoor) {
      const dist = Math.hypot(
        ctx.playerPos.x - host.position.x,
        ctx.playerPos.z - host.position.z
      );
      if (isSleeping) {
        // Sings softly in his sleep next to the karaoke set (clear audio tell, no blur/shake!)
        const sleepAudibleRange = 16.0;
        if (dist < sleepAudibleRange) {
          outEffect.vocalMode = 'crooner_sleep_hum';
          outEffect.vocalProximity01 = THREE.MathUtils.clamp(1 - dist / sleepAudibleRange, 0.08, 0.72);
        }
      } else {
        const audibleRange = 20.0;
        if (dist < audibleRange) {
          outEffect.vocalMode = 'crooner_sing';
          outEffect.vocalProximity01 = THREE.MathUtils.clamp(1 - dist / audibleRange, 0.12, 1.0);
        }

        // Within 8 m while awake and singing: screen shakes, blurs, and sprint stamina drains faster!
        if (dist <= auraRange) {
          const intensity = THREE.MathUtils.clamp(1 - dist / auraRange, 0.22, 1.0);
          outEffect.screenShake01 = Math.max(outEffect.screenShake01, intensity * 0.85);
          outEffect.screenBlur01 = Math.max(outEffect.screenBlur01, intensity * 0.9);
          outEffect.staminaDrainMult = Math.max(
            outEffect.staminaDrainMult,
            1.0 + (maxStaminaMult - 1.0) * intensity
          );
        }
      }
    }

    // Silence makes him suspicious when awake (NOT while sleeping, and NOT while lingering at an attractor!)
    if (!isSleeping && state !== 'Chasing' && !host.creature.getActiveAttractorId()) {
      this.silenceTimer += dt;
      const silenceLimit = 5.5;
      if (this.silenceTimer >= silenceLimit && state !== 'Searching') {
        this.silenceTimer = 0;
        host.startRoomSearch(12.0);
      }
    } else {
      this.silenceTimer = 0;
    }

    outEffect.statusNote =
      this.distractionCooldown > 0
        ? `Distracted by ${this.lastDistractionSource}`
        : isSinging
          ? `Singing (silence ${this.silenceTimer.toFixed(1)}s)`
          : 'Humming in sleep';
  }

  public getDebugNote(): string {
    return this.distractionCooldown > 0
      ? `Sing (distracted: ${this.lastDistractionSource})`
      : `Sing (silence ${this.silenceTimer.toFixed(1)}s)`;
  }
}

// ============================================================================
// 3. THE COLLECTOR — BEHAVIOR "Display" (House 4, the mansion)
// Sight-first hunter (90 deg, 18 m, torchlight spotted from 2x = 36 m, hearing x0.6).
// Uses security cameras & laser beams: when a camera spots the player a red alert
// lights up the rooms and The Collector heads straight to that camera. Speed 3.6 m/s.
// ============================================================================
export class DisplayBehavior implements ICreatureBehavior {
  public readonly id = 'display';
  public readonly label = NAMES.archetypeBehaviors.collector;
  public readonly archetypeId: CreatureArchetypeId = 'collector';

  private lastAlertCameraId: string | null = null;
  private respondingToAlert = false;

  public onReset(): void {
    this.lastAlertCameraId = null;
    this.respondingToAlert = false;
  }

  public onUpdate(
    ctx: CreatureUpdateContext,
    host: CreatureBehaviorHost,
    outEffect: CreatureArchetypeFrameEffect
  ): void {
    const alert = ctx.securityAlert;
    if (alert && alert.alertActive && alert.triggeredCameraPos) {
      outEffect.redAlert01 = Math.max(outEffect.redAlert01, alert.alert01);
      this.respondingToAlert = true;

      if (!host.canSeePlayer()) {
        // Immediately wake and head to the triggered security camera!
        if (
          this.lastAlertCameraId !== alert.triggeredCameraId ||
          host.getState() === 'Sleeping' ||
          host.getState() === 'Returning' ||
          host.getState() === 'Suspicious'
        ) {
          this.lastAlertCameraId = alert.triggeredCameraId;
          host.setTargetAndInvestigate(alert.triggeredCameraPos, true);
        }
      }
      outEffect.statusNote = `RED ALERT → ${alert.triggeredCameraId ?? 'Camera'}`;
    } else {
      this.respondingToAlert = false;
      this.lastAlertCameraId = null;
      outEffect.statusNote = 'Display Patrol (90° / 18m · 2× Torch)';
    }
  }

  public getDebugNote(): string {
    return this.respondingToAlert
      ? `Display RED ALERT → ${this.lastAlertCameraId ?? 'cam'}`
      : 'Display (90°/18m, 2× torch)';
  }
}

// ============================================================================
// 4. THE PERFECTIONIST — BEHAVIOR "Learn" (House 5, the modern house)
// Remembers last 3 hiding spots & player routes and checks them first;
// searches in methodical room-by-room order; locks doors behind him;
// gains bonus search time every time he finds an empty hiding spot.
// Hearing x1.0, sight x1.2, speed 3.5 m/s.
// ============================================================================
export class LearnBehavior implements ICreatureBehavior {
  public readonly id = 'learn';
  public readonly label = NAMES.archetypeBehaviors.perfectionist;
  public readonly archetypeId: CreatureArchetypeId = 'perfectionist';

  private readonly rememberedSpotIds: string[] = [];
  private readonly rememberedRoomIds: string[] = [];
  private roomOrderIdx = 0;
  private doorLockTimer = 0;
  private prevPos = new THREE.Vector3();
  private hasPrevPos = false;
  private doorsLockedCount = 0;
  private emptySpotBonuses = 0;

  public onReset(): void {
    this.rememberedSpotIds.length = 0;
    this.rememberedRoomIds.length = 0;
    this.roomOrderIdx = 0;
    this.doorLockTimer = 0;
    this.hasPrevPos = false;
    this.doorsLockedCount = 0;
    this.emptySpotBonuses = 0;
  }

  public onPlayerHidInSpot(spotId: string, roomId?: string): void {
    const maxSpots = GAME_CONFIG.creature.archetypes.perfectionist.memorySpotsCount ?? 3;
    const existingIdx = this.rememberedSpotIds.indexOf(spotId);
    if (existingIdx >= 0) this.rememberedSpotIds.splice(existingIdx, 1);
    this.rememberedSpotIds.unshift(spotId);
    if (this.rememberedSpotIds.length > maxSpots) {
      this.rememberedSpotIds.length = maxSpots;
    }

    if (roomId) {
      const rIdx = this.rememberedRoomIds.indexOf(roomId);
      if (rIdx >= 0) this.rememberedRoomIds.splice(rIdx, 1);
      this.rememberedRoomIds.unshift(roomId);
      if (this.rememberedRoomIds.length > 4) this.rememberedRoomIds.length = 4;
    }
  }

  public getRememberedSpots(): readonly string[] {
    return this.rememberedSpotIds;
  }

  public pickSearchSpot(
    ctx: CreatureUpdateContext,
    host: CreatureBehaviorHost
  ): HidingSpotDef | null {
    if (!ctx.hidingSpots || ctx.hidingSpots.length === 0) return null;

    // 1. Check the last 3 remembered hiding spots FIRST (most recent first)
    for (let i = 0; i < this.rememberedSpotIds.length; i++) {
      const id = this.rememberedSpotIds[i];
      if (host.isSpotOnCooldown(id)) continue;
      const spot = ctx.hidingSpots.find((s) => s.id === id);
      if (spot) return spot;
    }
    return null;
  }

  public pickSearchRoom(
    ctx: CreatureUpdateContext,
    _host: CreatureBehaviorHost
  ): RoomAuditDef | null {
    if (!ctx.rooms || ctx.rooms.length === 0) return null;

    // Methodical deterministic room-by-room sweep (remembered player route rooms prioritized first)
    const sorted = [...ctx.rooms].sort((a, b) => {
      const aMem = this.rememberedRoomIds.indexOf(a.id);
      const bMem = this.rememberedRoomIds.indexOf(b.id);
      if (aMem >= 0 && bMem < 0) return -1;
      if (bMem >= 0 && aMem < 0) return 1;
      if (aMem >= 0 && bMem >= 0) return aMem - bMem;
      if (a.floor !== b.floor) return a.floor < b.floor ? -1 : 1;
      return a.id.localeCompare(b.id);
    });

    const chosen = sorted[this.roomOrderIdx % sorted.length];
    this.roomOrderIdx = (this.roomOrderIdx + 1) % sorted.length;
    return chosen;
  }

  public onEmptyHideSpotChecked(_spot: HidingSpotDef, host: CreatureBehaviorHost): void {
    const bonus = GAME_CONFIG.creature.archetypes.perfectionist.emptySpotBonusSearchSec ?? 4.5;
    host.addSearchTime(bonus);
    this.emptySpotBonuses++;
  }

  public onUpdate(
    ctx: CreatureUpdateContext,
    host: CreatureBehaviorHost,
    outEffect: CreatureArchetypeFrameEffect
  ): void {
    const dt = ctx.dt;
    if (!this.hasPrevPos) {
      this.prevPos.copy(host.position);
      this.hasPrevPos = true;
    }

    // Track player's current room route when player is sighted or moving indoors
    if (ctx.rooms && ctx.playerIndoor === host.indoor) {
      const playerRoom = ctx.rooms.find(
        (r) =>
          Math.abs(r.anchor.x - ctx.playerPos.x) < 2.2 &&
          Math.abs(r.anchor.z - ctx.playerPos.z) < 2.2 &&
          (r.floor === '2F') === (ctx.playerPos.y >= 1.8)
      );
      if (playerRoom && host.canSeePlayer()) {
        if (this.rememberedRoomIds[0] !== playerRoom.id) {
          const idx = this.rememberedRoomIds.indexOf(playerRoom.id);
          if (idx >= 0) this.rememberedRoomIds.splice(idx, 1);
          this.rememberedRoomIds.unshift(playerRoom.id);
          if (this.rememberedRoomIds.length > 4) this.rememberedRoomIds.length = 4;
        }
      }
    }

    // Lock doors behind him as he patrols/searches rooms
    const propWorld = ctx.propWorld;
    this.doorLockTimer -= dt;
    if (propWorld && host.indoor && this.doorLockTimer <= 0 && host.getState() !== 'Sleeping') {
      this.doorLockTimer = 0.55;
      const moved = host.position.distanceTo(this.prevPos);
      if (moved > 0.35) {
        const locked = propWorld.lockDoorBehind(host.position, this.prevPos, 2.3, 2.4);
        if (locked) {
          this.doorsLockedCount++;
          audioEngine.playSfx('door_lock_bolt', host.position, 0.85, 0);
        }
        this.prevPos.copy(host.position);
      }
    }

    outEffect.statusNote = `Learn (mem:${this.rememberedSpotIds.length}/3, locked:${this.doorsLockedCount}, +${this.emptySpotBonuses})`;
  }

  public getDebugNote(): string {
    return `Learn [mem:${this.rememberedSpotIds.length}/3 · locks:${this.doorsLockedCount} · +${this.emptySpotBonuses}]`;
  }
}

// ============================================================================
// 5. FINALE BOSS PLACEHOLDER BEHAVIOR (House 6 School)
// ============================================================================
export class FinaleBossBehavior implements ICreatureBehavior {
  public readonly id = 'conduct';
  public readonly label = NAMES.archetypeBehaviors.finale_boss;
  public readonly archetypeId: CreatureArchetypeId = 'finale_boss';

  public getDebugNote(): string {
    return 'Finale Boss (Placeholder)';
  }
}

/**
 * School Finale Pair specification (House 6):
 * Both The Hostess and The Crooner patrol together plus a boss placeholder for later.
 */
export const FINALE_PAIR_SPEC = {
  houseId: 'house6',
  displayName: NAMES.archetypes.finale_pair,
  patrolArchetypes: ['hostess', 'crooner'] as readonly CreatureArchetypeId[],
  bossPlaceholder: 'finale_boss' as CreatureArchetypeId,
} as const;

export function createBehaviorForArchetype(archetypeId: CreatureArchetypeId): ICreatureBehavior {
  switch (archetypeId) {
    case 'hostess':
      return new TidyBehavior();
    case 'crooner':
      return new SingBehavior();
    case 'collector':
      return new DisplayBehavior();
    case 'perfectionist':
      return new LearnBehavior();
    case 'finale_boss':
      return new FinaleBossBehavior();
    case 'generic':
    default:
      return new GenericBehavior();
  }
}
