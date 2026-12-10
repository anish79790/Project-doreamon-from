import * as THREE from 'three';
import { GAME_CONFIG } from '../config/gameConfig';
import { NAMES } from '../config/names';
import { audioEngine, SfxName } from './audioEngine';
import { Interactable } from './interactable';
import { gameEventBus } from './eventBus';

export type PropInteractionKind =
  | 'HINGE_OPEN'
  | 'SLIDE_OPEN'
  | 'TOGGLE'
  | 'PICKUP'
  | 'PUSH_KNOCK'
  | 'USE'
  | 'SEARCH'
  | 'HIDE';

export type HidingMaskKind = 'slats' | 'curtain' | 'blanket' | 'tub';

export type PropNoiseMaterial = 'soft' | 'wood' | 'plastic' | 'glass' | 'metal';

export interface HidingSpotDef {
  id: string;
  room: string;
  label: string;
  prompt: string;
  triggerPos: THREE.Vector3;
  cameraPos: THREE.Vector3;
  exitPos: THREE.Vector3;
  baseYaw: number;
  maskKind: HidingMaskKind;
  radius?: number;
}

export interface InteractivePropEntry {
  id: string;
  room: string;
  label: string;
  kind: PropInteractionKind;
  object: THREE.Object3D;
  /** Optional explicit world anchor for prompt & distance check (otherwise computed from object) */
  anchorOffset?: THREE.Vector3;
  radius: number;
  promptOff: string;
  promptOn?: string;
  isOpen: boolean;
  animCurrent: number;
  animTarget: number;
  animSpeed: number;
  /** Hinge / Slide animation channel */
  axis?: 'x' | 'y' | 'z';
  closedVal?: number;
  openVal?: number;
  /** Procedural sound & noise radius (m) */
  sfxOn?: SfxName;
  sfxOff?: SfxName;
  noiseRadius?: number;
  /** Optional lock & key puzzle hook */
  locked?: boolean;
  unlockKeyId?: string;
  lockedMessage?: string;
  /** Optional hold-to-interact duration (e.g., 3s Breaker Box restore or Perfectionist bolted door) */
  holdDurationSec?: number;
  /** Temporary bolt-lock applied by The Perfectionist (hold E to force open or unlock with key) */
  creatureBolted?: boolean;
  /** Optional hidden flag (e.g., secret drawer revealed only after opening mirror) */
  hidden?: boolean;
  /** Locked-door shake feedback timer */
  shakeTimer?: number;
  shakeOriginPos?: THREE.Vector3;
  /** Optional custom callback when toggled/used/searched */
  onActivate?: (entry: InteractivePropEntry, manager: PropInteractionManager) => string | void;
  /** Optional per-frame animation hook (water swirl, washer vibration, toaster pop, etc.) */
  onUpdate?: (dt: number, elapsed: number, entry: InteractivePropEntry) => void;
  /** Optional timer for timed USE effects */
  activeTimer: number;
  /** Optional linked hiding spot definition */
  hidingSpot?: HidingSpotDef;
  /** Optional reference to physics body if pickable/knockable */
  physicsId?: string;
  /** Whether state persists across saves */
  persist?: boolean;
  /** Cached world position to avoid allocations */
  worldPos: THREE.Vector3;
}

export interface KnockablePhysicsProp {
  id: string;
  room: string;
  label: string;
  object: THREE.Object3D;
  materialKind: PropNoiseMaterial;
  mass: number;
  floorY: number;
  homePos: THREE.Vector3;
  homeRot: THREE.Euler;
  velocity: THREE.Vector3;
  angularVel: THREE.Vector3;
  isSleeping: boolean;
  isCarried: boolean;
  hasHitSoundCooldown: number;
  radius: number;
  pickable: boolean;
}

export interface RoomInteractableCount {
  room: string;
  total: number;
  knockable: number;
  hiding: number;
}

export interface InteractableSummary {
  totalInteractables: number;
  totalKnockables: number;
  totalHidingSpots: number;
  byRoom: RoomInteractableCount[];
}

export interface HidingStateSnapshot {
  active: boolean;
  transitioning: boolean;
  spotId: string | null;
  label: string;
  maskKind: HidingMaskKind;
  holdingBreath: boolean;
  breath01: number;
  breathExhausted: boolean;
}

export interface CarryStateSnapshot {
  carrying: boolean;
  propId: string | null;
  label: string;
}

const GRAVITY = -14.8;
const _tmpV1 = new THREE.Vector3();
const _tmpV2 = new THREE.Vector3();

/**
 * Unified Task 2C Interaction, Knockable Physics & Hiding Manager.
 * Runs inside Nobita's House (zero external dependencies, 100% procedural sound & noise).
 */
export class PropInteractionManager {
  public readonly props: InteractivePropEntry[] = [];
  public readonly propMap = new Map<string, InteractivePropEntry>();
  public readonly knockables: KnockablePhysicsProp[] = [];
  public readonly knockableMap = new Map<string, KnockablePhysicsProp>();
  public readonly hidingSpots: HidingSpotDef[] = [];
  public readonly hidingSpotMap = new Map<string, HidingSpotDef>();

  // Key & puzzle state (generalized multi-key inventory)
  private hasSmallKey = false;
  private readonly ownedKeys = new Set<string>();
  private readonly unlockedIds = new Set<string>();
  private physicsBounds = { minX: 0.2, maxX: 9.35, minZ: 0.2, maxZ: 10.6 };
  private onStateChanged?: () => void;
  private onRequestHide?: (spot: HidingSpotDef) => void;
  private onKeyCollected?: (keyId?: string) => void;
  private onCustomToast?: (msg: string) => void;

  // Carry state
  private carriedProp: KnockablePhysicsProp | null = null;
  private carriedOriginalParent: THREE.Object3D | null = null;

  // Hiding state machine
  private activeHideSpot: HidingSpotDef | null = null;
  private hideLerp = 0; // 0 = standing, 1 = fully inside hiding spot
  private hideTarget = 0;
  private hideEnterPos = new THREE.Vector3();
  private hideEnterYaw = 0;
  private hideEnterPitch = 0;
  private hidePeekYaw = 0;
  private hidePeekPitch = 0;
  private holdingBreath = false;
  private breathSec: number = GAME_CONFIG.hiding.breathMaxSec;
  private breathExhausted = false;

  // Optional highlight outlines for Dev "Highlight Interactables"
  private highlightActive = false;

  public setPhysicsBounds(minX: number, maxX: number, minZ: number, maxZ: number): void {
    this.physicsBounds = { minX, maxX, minZ, maxZ };
  }

  public setCallbacks(opts: {
    onStateChanged?: () => void;
    onRequestHide?: (spot: HidingSpotDef) => void;
    onKeyCollected?: (keyId?: string) => void;
    onCustomToast?: (msg: string) => void;
  }): void {
    this.onStateChanged = opts.onStateChanged;
    this.onRequestHide = opts.onRequestHide;
    this.onKeyCollected = opts.onKeyCollected;
    this.onCustomToast = opts.onCustomToast;
  }

  public hasKey(keyId = 'small_brass_key'): boolean {
    if (keyId === 'small_brass_key' && this.hasSmallKey) return true;
    return this.ownedKeys.has(keyId);
  }

  public getOwnedKeys(): string[] {
    const out = new Set<string>(this.ownedKeys);
    if (this.hasSmallKey) out.add('small_brass_key');
    return Array.from(out);
  }

  public setOwnedKeys(keys: readonly string[]): void {
    this.ownedKeys.clear();
    for (const k of keys) this.ownedKeys.add(k);
    if (this.ownedKeys.has('small_brass_key')) this.hasSmallKey = true;
  }

  public grantKey(keyId: string, silent = false): boolean {
    const already = this.hasKey(keyId);
    if (already) return false;
    this.ownedKeys.add(keyId);
    if (keyId === 'small_brass_key') this.hasSmallKey = true;
    if (!silent) {
      audioEngine.playSfx('key_pickup', undefined, 0.95, GAME_CONFIG.noiseRadii.gentle);
    }
    this.onKeyCollected?.(keyId);
    this.onStateChanged?.();
    return true;
  }

  public grantSmallKey(): void {
    this.grantKey('small_brass_key');
  }

  public isUnlocked(id: string): boolean {
    return this.unlockedIds.has(id);
  }

  public unlockProp(id: string): void {
    this.unlockedIds.add(id);
    const entry = this.propMap.get(id);
    if (entry) entry.locked = false;
    this.onStateChanged?.();
  }

  public registerProp(
    cfg: Omit<
      InteractivePropEntry,
      'isOpen' | 'animCurrent' | 'animTarget' | 'animSpeed' | 'activeTimer' | 'worldPos'
    > & {
      initialOpen?: boolean;
      animSpeed?: number;
    }
  ): InteractivePropEntry {
    const initial = Boolean(cfg.initialOpen);
    const entry: InteractivePropEntry = {
      ...cfg,
      isOpen: initial,
      animCurrent: initial ? 1 : 0,
      animTarget: initial ? 1 : 0,
      animSpeed: cfg.animSpeed ?? 6.5,
      activeTimer: 0,
      worldPos: new THREE.Vector3(),
      persist: cfg.persist ?? (cfg.kind === 'HINGE_OPEN' || cfg.kind === 'SLIDE_OPEN' || cfg.kind === 'TOGGLE' || cfg.kind === 'SEARCH'),
    };
    this.props.push(entry);
    this.propMap.set(entry.id, entry);
    this.applyPropPose(entry);
    return entry;
  }

  public registerKnockable(cfg: {
    id: string;
    room: string;
    label: string;
    object: THREE.Object3D;
    materialKind: PropNoiseMaterial;
    floorY: number;
    mass?: number;
    radius?: number;
    pickable?: boolean;
    promptPickup?: string;
    promptPush?: string;
  }): KnockablePhysicsProp {
    const body: KnockablePhysicsProp = {
      id: cfg.id,
      room: cfg.room,
      label: cfg.label,
      object: cfg.object,
      materialKind: cfg.materialKind,
      mass: cfg.mass ?? 0.6,
      floorY: cfg.floorY,
      homePos: cfg.object.position.clone(),
      homeRot: cfg.object.rotation.clone(),
      velocity: new THREE.Vector3(),
      angularVel: new THREE.Vector3(),
      isSleeping: true,
      isCarried: false,
      hasHitSoundCooldown: 0,
      radius: cfg.radius ?? 0.16,
      pickable: cfg.pickable ?? true,
    };
    this.knockables.push(body);
    this.knockableMap.set(cfg.id, body);

    // Also register as an interactable so player can pick up / knock via crosshair E
    this.registerProp({
      id: `prop_${cfg.id}`,
      room: cfg.room,
      label: cfg.label,
      kind: body.pickable ? 'PICKUP' : 'PUSH_KNOCK',
      object: cfg.object,
      radius: 1.85,
      promptOff: body.pickable
        ? cfg.promptPickup ?? `Pick up ${cfg.label}`
        : cfg.promptPush ?? `Push ${cfg.label}`,
      animSpeed: 6,
      physicsId: cfg.id,
      persist: false,
      onActivate: (_entry, mgr) => {
        if (body.pickable) {
          return mgr.pickupProp(body.id);
        }
        return mgr.knockProp(body.id, new THREE.Vector3((Math.random() - 0.5) * 2.2, 0.9, (Math.random() - 0.5) * 2.2));
      },
    });
    return body;
  }

  public registerHidingSpot(spot: HidingSpotDef): InteractivePropEntry {
    this.hidingSpots.push(spot);
    this.hidingSpotMap.set(spot.id, spot);
    const dummy = new THREE.Object3D();
    dummy.position.copy(spot.triggerPos);
    return this.registerProp({
      id: `hide_${spot.id}`,
      room: spot.room,
      label: spot.label,
      kind: 'HIDE',
      object: dummy,
      radius: spot.radius ?? 2.0,
      promptOff: spot.prompt,
      animSpeed: 5,
      hidingSpot: spot,
      persist: false,
      onActivate: () => {
        this.onRequestHide?.(spot);
        return `Hiding: ${spot.label}`;
      },
    });
  }

  /** Triggers an interactive prop by ID (used by E-key, touch button, and automated tests). */
  public triggerProp(id: string): string | null {
    const entry = this.propMap.get(id);
    if (!entry) return null;

    this.refreshEntryWorldPos(entry);
    const pos = { x: entry.worldPos.x, y: entry.worldPos.y, z: entry.worldPos.z };

    // Locked check (e.g., Sideboard Part #3 drawer, Study Door, Back Door, Garden Shed)
    if (entry.locked && !this.unlockedIds.has(entry.id)) {
      if (entry.unlockKeyId && this.hasKey(entry.unlockKeyId)) {
        this.unlockedIds.add(entry.id);
        entry.locked = false;
        audioEngine.playSfx('unlock_click', pos, 0.95, GAME_CONFIG.noiseRadii.gentle);
        entry.isOpen = true;
        entry.animTarget = 1;
        this.onStateChanged?.();
        const extra = entry.onActivate?.(entry, this);
        const keyLabel = NAMES.keys[entry.unlockKeyId] ?? 'key';
        return extra || `Unlocked ${entry.label} with the ${keyLabel}!`;
      }
      // Trigger visible locked-door rattle/shake + locked SFX
      if (!entry.shakeOriginPos) {
        entry.shakeOriginPos = entry.object.position.clone();
      }
      entry.shakeTimer = 0.34;
      audioEngine.playSfx('door_locked', pos, 0.9, GAME_CONFIG.noiseRadii.gentle);
      const neededName = entry.unlockKeyId ? (NAMES.keys[entry.unlockKeyId] ?? 'key') : 'key';
      return entry.lockedMessage ?? `${entry.label} is locked — needs the ${neededName}.`;
    }

    // If temporarily bolted by The Perfectionist, completing the hold-to-open unbolts it!
    if (entry.creatureBolted) {
      entry.creatureBolted = false;
      entry.holdDurationSec = undefined;
      audioEngine.playSfx('unlock_click', pos, 0.9, GAME_CONFIG.noiseRadii.gentle);
    }

    if (entry.kind === 'HINGE_OPEN' || entry.kind === 'SLIDE_OPEN' || entry.kind === 'TOGGLE') {
      entry.isOpen = !entry.isOpen;
      entry.animTarget = entry.isOpen ? 1 : 0;
      const sfx: SfxName =
        (entry.isOpen ? entry.sfxOn : entry.sfxOff ?? entry.sfxOn) ??
        (entry.kind === 'SLIDE_OPEN'
          ? 'drawer_slide'
          : entry.kind === 'HINGE_OPEN'
            ? 'door_hinge'
            : 'light_switch');
      const noise =
        entry.noiseRadius ??
        (entry.kind === 'TOGGLE' ? GAME_CONFIG.noiseRadii.gentle : GAME_CONFIG.noiseRadii.normal);
      audioEngine.playSfx(sfx, pos, 0.88, noise);
      const customMsg = entry.onActivate?.(entry, this);
      if (entry.persist) this.onStateChanged?.();
      return customMsg || (entry.isOpen ? `Opened ${entry.label}` : `Closed ${entry.label}`);
    }

    if (entry.kind === 'SEARCH') {
      entry.isOpen = !entry.isOpen;
      entry.animTarget = entry.isOpen ? 1 : 0;
      const sfx = entry.sfxOn ?? 'drawer_slide';
      audioEngine.playSfx(sfx, pos, 0.85, entry.noiseRadius ?? GAME_CONFIG.noiseRadii.normal);
      const customMsg = entry.onActivate?.(entry, this);
      if (entry.persist) this.onStateChanged?.();
      return customMsg || (entry.isOpen ? `Searched ${entry.label}` : `Closed ${entry.label}`);
    }

    if (entry.kind === 'USE') {
      entry.isOpen = !entry.isOpen;
      entry.animTarget = entry.isOpen ? 1 : 0;
      entry.activeTimer = Math.max(entry.activeTimer, 2.2);
      const sfx = entry.sfxOn ?? 'ui_click';
      audioEngine.playSfx(sfx, pos, 0.92, entry.noiseRadius ?? GAME_CONFIG.noiseRadii.normal);
      const customMsg = entry.onActivate?.(entry, this);
      if (entry.persist) this.onStateChanged?.();
      return customMsg || `Used ${entry.label}`;
    }

    if (entry.kind === 'PICKUP' || entry.kind === 'PUSH_KNOCK' || entry.kind === 'HIDE') {
      const msg = entry.onActivate?.(entry, this);
      return msg || entry.label;
    }

    return null;
  }

  // ============================================================================
  // CARRY / DROP / THROW & LIGHTWEIGHT KNOCKABLE PHYSICS
  // ============================================================================
  public isCarrying(): boolean {
    return this.carriedProp !== null;
  }

  public getCarrySnapshot(): CarryStateSnapshot {
    return {
      carrying: this.carriedProp !== null,
      propId: this.carriedProp?.id ?? null,
      label: this.carriedProp?.label ?? '',
    };
  }

  public pickupProp(knockableId: string): string {
    const body = this.knockableMap.get(knockableId);
    if (!body) return '';
    if (this.carriedProp) {
      this.dropCarriedProp(new THREE.Vector3(0, 0, -1), false);
    }
    this.carriedProp = body;
    this.carriedOriginalParent = body.object.parent;
    body.isCarried = true;
    body.isSleeping = true;
    body.velocity.set(0, 0, 0);
    body.angularVel.set(0, 0, 0);
    audioEngine.playSfx('ui_click', body.object.position, 0.75, GAME_CONFIG.noiseRadii.gentle);
    return `Carrying ${body.label} (E Drop · Q Throw)`;
  }

  public dropCarriedProp(forwardDir: THREE.Vector3, isThrow: boolean): string | null {
    const body = this.carriedProp;
    if (!body) return null;

    body.isCarried = false;
    body.isSleeping = false;
    this.carriedProp = null;

    if (this.carriedOriginalParent && body.object.parent !== this.carriedOriginalParent) {
      this.carriedOriginalParent.attach(body.object);
    }
    this.carriedOriginalParent = null;

    const dir = forwardDir.clone().normalize();
    const speed = isThrow ? 5.6 : 1.1;
    body.velocity.set(dir.x * speed, isThrow ? Math.max(1.8, dir.y * speed + 1.5) : 0.35, dir.z * speed);
    body.angularVel.set(
      (Math.random() - 0.5) * (isThrow ? 9 : 2.5),
      (Math.random() - 0.5) * (isThrow ? 8 : 2.0),
      (Math.random() - 0.5) * (isThrow ? 9 : 2.5)
    );
    audioEngine.playSfx('jump', body.object.position, 0.65, GAME_CONFIG.noiseRadii.gentle);
    if (isThrow) {
      gameEventBus.emit('noise', {
        position: {
          x: body.object.position.x,
          y: body.object.position.y,
          z: body.object.position.z,
        },
        radius: 10.5,
        source: `thrown_prop_${body.id}`,
        indoor: true,
      });
    }
    return isThrow ? `Threw ${body.label}!` : `Set down ${body.label}.`;
  }

  public knockProp(knockableId: string, impulse: THREE.Vector3): string {
    const body = this.knockableMap.get(knockableId);
    if (!body || body.isCarried) return '';
    body.isSleeping = false;
    body.velocity.add(impulse);
    body.angularVel.set(
      (Math.random() - 0.5) * 7.5,
      (Math.random() - 0.5) * 6.0,
      (Math.random() - 0.5) * 7.5
    );
    const { sfx, radius } = this.getImpactSound(body.materialKind, true);
    audioEngine.playSfx(sfx, body.object.position, 0.8, radius);
    return `Knocked ${body.label}!`;
  }

  /** Dev test button: applies radial impulse to every knockable prop to test physics + noise rings! */
  public knockEverything(): number {
    let count = 0;
    for (let i = 0; i < this.knockables.length; i++) {
      const b = this.knockables[i];
      if (b.isCarried) continue;
      const angle = (i / Math.max(1, this.knockables.length)) * Math.PI * 2;
      const spd = 2.0 + (i % 4) * 0.65;
      b.isSleeping = false;
      b.velocity.set(Math.cos(angle) * spd, 2.2 + (i % 3) * 0.5, Math.sin(angle) * spd);
      b.angularVel.set((i % 2 === 0 ? 1 : -1) * 7.2, 5.4, (i % 3 === 0 ? -1 : 1) * 6.5);
      // Emit staggered noise rings for immediate visual verification
      if (i % 3 === 0) {
        const { sfx, radius } = this.getImpactSound(b.materialKind, true);
        audioEngine.playSfx(sfx, b.object.position, 0.65, radius);
      }
      count++;
    }
    this.onCustomToast?.(`Knocked ${count} props — physics & noise rings active!`);
    return count;
  }

  private getImpactSound(kind: PropNoiseMaterial, strong: boolean): { sfx: SfxName; radius: number } {
    if (kind === 'glass' || kind === 'metal') {
      return {
        sfx: 'prop_crash_glass',
        radius: strong ? GAME_CONFIG.noiseRadii.crash : GAME_CONFIG.noiseRadii.slam,
      };
    }
    if (kind === 'wood' || kind === 'plastic') {
      return {
        sfx: strong ? 'prop_knock_hard' : 'prop_knock_soft',
        radius: strong ? GAME_CONFIG.noiseRadii.slam : GAME_CONFIG.noiseRadii.normal,
      };
    }
    return { sfx: 'prop_knock_soft', radius: GAME_CONFIG.noiseRadii.gentle };
  }

  // ============================================================================
  // HIDING SYSTEM (0.5 s smooth enter/exit, ±40° peek, muffled audio, 6s breath)
  // ============================================================================
  public isHiding(): boolean {
    return this.activeHideSpot !== null && (this.hideTarget > 0.5 || this.hideLerp > 0.02);
  }

  public isFullyHidden(): boolean {
    return this.activeHideSpot !== null && this.hideTarget > 0.5 && this.hideLerp > 0.7;
  }

  public enterHiding(
    spot: HidingSpotDef,
    currentEyePos: THREE.Vector3,
    currentYaw: number,
    currentPitch: number
  ): void {
    this.activeHideSpot = spot;
    this.hideEnterPos.copy(currentEyePos);
    this.hideEnterYaw = currentYaw;
    this.hideEnterPitch = currentPitch;
    this.hidePeekYaw = 0;
    this.hidePeekPitch = 0;
    this.hideLerp = 0;
    this.hideTarget = 1;
    this.holdingBreath = false;
    audioEngine.setMuffled(true);
    audioEngine.playSfx(
      spot.maskKind === 'curtain' || spot.maskKind === 'blanket' ? 'curtain_slide' : 'door_slide',
      spot.triggerPos,
      0.65,
      GAME_CONFIG.hiding.doorNoiseRadius
    );
  }

  public exitHiding(): { exitPos: THREE.Vector3; exitYaw: number } | null {
    if (!this.activeHideSpot) return null;
    const spot = this.activeHideSpot;
    this.hideTarget = 0;
    this.holdingBreath = false;
    audioEngine.setMuffled(false);
    audioEngine.playSfx(
      spot.maskKind === 'curtain' || spot.maskKind === 'blanket' ? 'curtain_slide' : 'door_slide',
      spot.triggerPos,
      0.65,
      GAME_CONFIG.hiding.doorNoiseRadius
    );
    return {
      exitPos: spot.exitPos.clone(),
      exitYaw: spot.baseYaw,
    };
  }

  public forceClearHiding(): void {
    this.activeHideSpot = null;
    this.hideLerp = 0;
    this.hideTarget = 0;
    this.holdingBreath = false;
    audioEngine.setMuffled(false);
  }

  public applyHideLookDelta(dYaw: number, dPitch: number): void {
    if (!this.activeHideSpot || this.hideTarget < 0.5) return;
    this.hidePeekYaw = THREE.MathUtils.clamp(
      this.hidePeekYaw + dYaw,
      -GAME_CONFIG.hiding.maxYawRad,
      GAME_CONFIG.hiding.maxYawRad
    );
    this.hidePeekPitch = THREE.MathUtils.clamp(
      this.hidePeekPitch + dPitch,
      -GAME_CONFIG.hiding.maxPitchRad,
      GAME_CONFIG.hiding.maxPitchRad
    );
  }

  public setHoldingBreath(held: boolean): void {
    if (!this.isHiding()) {
      this.holdingBreath = false;
      return;
    }
    if (held && !this.breathExhausted && this.breathSec > 0.25) {
      if (!this.holdingBreath) {
        audioEngine.playSfx('breath_hold', undefined, 0.75);
      }
      this.holdingBreath = true;
    } else {
      if (this.holdingBreath) {
        audioEngine.playSfx('breath_exhale', undefined, 0.75);
      }
      this.holdingBreath = false;
    }
  }

  public getHidingSnapshot(): HidingStateSnapshot {
    return {
      active: this.activeHideSpot !== null && (this.hideTarget > 0.5 || this.hideLerp > 0.05),
      transitioning: this.activeHideSpot !== null && Math.abs(this.hideLerp - this.hideTarget) > 0.02,
      spotId: this.activeHideSpot?.id ?? null,
      label: this.activeHideSpot?.label ?? '',
      maskKind: this.activeHideSpot?.maskKind ?? 'slats',
      holdingBreath: this.holdingBreath,
      breath01: THREE.MathUtils.clamp(this.breathSec / GAME_CONFIG.hiding.breathMaxSec, 0, 1),
      breathExhausted: this.breathExhausted,
    };
  }

  /** Computes smoothly lerped camera pose while entering, inside, or exiting a hiding spot. */
  public computeHidingCameraPose(outPos: THREE.Vector3): { active: boolean; yaw: number; pitch: number } {
    if (!this.activeHideSpot) return { active: false, yaw: 0, pitch: 0 };
    const t = this.hideLerp * this.hideLerp * (3 - 2 * this.hideLerp); // smoothstep
    outPos.lerpVectors(this.hideEnterPos, this.activeHideSpot.cameraPos, t);

    //Shortest-arc yaw blend
    let targetYaw = this.activeHideSpot.baseYaw + this.hidePeekYaw;
    let deltaYaw = targetYaw - this.hideEnterYaw;
    while (deltaYaw > Math.PI) deltaYaw -= Math.PI * 2;
    while (deltaYaw < -Math.PI) deltaYaw += Math.PI * 2;
    const yaw = this.hideEnterYaw + deltaYaw * t;
    const pitch = THREE.MathUtils.lerp(this.hideEnterPitch, this.hidePeekPitch, t);
    return { active: true, yaw, pitch };
  }

  // ============================================================================
  // PER-FRAME UPDATE (Animations, Carry Anchor, Physics, Breath, Player Bump)
  // ============================================================================
  public update(
    dt: number,
    elapsed: number,
    playerLocalPos?: THREE.Vector3,
    playerSprinting?: boolean,
    camera?: THREE.Camera,
    houseRoot?: THREE.Object3D
  ): void {
    // 1. Animate hinge / slide / timed USE props
    for (let i = 0; i < this.props.length; i++) {
      const p = this.props[i];
      if (Math.abs(p.animCurrent - p.animTarget) > 0.0005) {
        const step = Math.min(1, dt * p.animSpeed);
        p.animCurrent += (p.animTarget - p.animCurrent) * step;
        if (Math.abs(p.animCurrent - p.animTarget) < 0.002) {
          p.animCurrent = p.animTarget;
        }
        this.applyPropPose(p);
      }
      if (p.activeTimer > 0) {
        p.activeTimer = Math.max(0, p.activeTimer - dt);
      }
      // Locked-door rattle/shake feedback animation
      if (p.shakeTimer && p.shakeTimer > 0 && p.shakeOriginPos) {
        p.shakeTimer = Math.max(0, p.shakeTimer - dt);
        if (p.shakeTimer <= 0) {
          p.object.position.copy(p.shakeOriginPos);
        } else {
          const amp = 0.016 * (p.shakeTimer / 0.34);
          const osc = Math.sin(p.shakeTimer * 78);
          p.object.position.set(
            p.shakeOriginPos.x + osc * amp,
            p.shakeOriginPos.y,
            p.shakeOriginPos.z + osc * amp * 0.6
          );
        }
      }
      if (p.onUpdate) {
        p.onUpdate(dt, elapsed, p);
      }
    }

    // 2. Update hiding transition & breath gauge
    if (this.activeHideSpot) {
      const rate = 1 / Math.max(0.1, GAME_CONFIG.hiding.transitionDuration);
      if (this.hideTarget > 0.5) {
        this.hideLerp = Math.min(1, this.hideLerp + dt * rate);
      } else {
        this.hideLerp = Math.max(0, this.hideLerp - dt * rate);
        if (this.hideLerp <= 0.001) {
          this.activeHideSpot = null;
        }
      }

      if (this.holdingBreath) {
        this.breathSec -= dt;
        if (this.breathSec <= 0) {
          this.breathSec = 0;
          this.holdingBreath = false;
          this.breathExhausted = true;
          audioEngine.playSfx('breath_exhale', this.activeHideSpot?.triggerPos, 1.0, GAME_CONFIG.noiseRadii.normal);
        }
      } else {
        const rechargeRate = GAME_CONFIG.hiding.breathMaxSec / GAME_CONFIG.hiding.breathRechargeSec;
        this.breathSec = Math.min(GAME_CONFIG.hiding.breathMaxSec, this.breathSec + dt * rechargeRate);
        if (this.breathExhausted && this.breathSec >= GAME_CONFIG.hiding.breathMaxSec * 0.35) {
          this.breathExhausted = false;
        }
      }
    } else if (this.breathSec < GAME_CONFIG.hiding.breathMaxSec) {
      const rechargeRate = GAME_CONFIG.hiding.breathMaxSec / GAME_CONFIG.hiding.breathRechargeSec;
      this.breathSec = Math.min(GAME_CONFIG.hiding.breathMaxSec, this.breathSec + dt * rechargeRate);
      if (this.breathSec >= GAME_CONFIG.hiding.breathMaxSec * 0.35) this.breathExhausted = false;
    }

    // 3. Position carried prop smoothly in front of player camera (in house-local coords)
    if (this.carriedProp && camera && houseRoot) {
      camera.getWorldPosition(_tmpV1);
      camera.getWorldDirection(_tmpV2);
      _tmpV1.addScaledVector(_tmpV2, 0.56);
      _tmpV1.y -= 0.14;
      houseRoot.worldToLocal(_tmpV1);
      this.carriedProp.object.position.lerp(_tmpV1, Math.min(1, dt * 18));
      this.carriedProp.object.rotation.y += dt * 0.45;
    }

    // 4. Lightweight rigid-body physics for knockable props + sprint-bump knocking
    const subDt = Math.min(dt, 0.04);
    for (let i = 0; i < this.knockables.length; i++) {
      const b = this.knockables[i];
      if (b.hasHitSoundCooldown > 0) b.hasHitSoundCooldown -= subDt;
      if (b.isCarried) continue;

      // Player sprint bump check (knocks nearby floor/low props automatically if sprinting into them!)
      if (playerLocalPos && playerSprinting && b.isSleeping) {
        const dx = b.object.position.x - playerLocalPos.x;
        const dz = b.object.position.z - playerLocalPos.z;
        const dy = Math.abs(b.object.position.y - (playerLocalPos.y + 0.35));
        const dSq = dx * dx + dz * dz;
        if (dSq < 0.24 && dy < 0.65 && dSq > 0.0001) {
          const inv = 1 / Math.sqrt(dSq);
          b.isSleeping = false;
          b.velocity.set(dx * inv * 2.6, 1.15, dz * inv * 2.6);
          b.angularVel.set(4.5, 3.2, -4.1);
          const { sfx, radius } = this.getImpactSound(b.materialKind, true);
          audioEngine.playSfx(sfx, b.object.position, 0.78, radius);
        }
      }

      if (b.isSleeping) continue;

      b.velocity.y += GRAVITY * subDt;
      b.object.position.x += b.velocity.x * subDt;
      b.object.position.y += b.velocity.y * subDt;
      b.object.position.z += b.velocity.z * subDt;

      b.object.rotation.x += b.angularVel.x * subDt;
      b.object.rotation.y += b.angularVel.y * subDt;
      b.object.rotation.z += b.angularVel.z * subDt;

      // Keep inside active house/garden horizontal bounds so props never fall into void
      const { minX, maxX, minZ, maxZ } = this.physicsBounds;
      if (b.object.position.x < minX || b.object.position.x > maxX) {
        b.object.position.x = THREE.MathUtils.clamp(b.object.position.x, minX, maxX);
        b.velocity.x *= -0.45;
      }
      if (b.object.position.z < minZ || b.object.position.z > maxZ) {
        b.object.position.z = THREE.MathUtils.clamp(b.object.position.z, minZ, maxZ);
        b.velocity.z *= -0.45;
      }

      // Floor collision + bounce + noise emission
      const minY = b.floorY + 0.03;
      if (b.object.position.y <= minY) {
        const impactSpeed = Math.abs(b.velocity.y);
        b.object.position.y = minY;
        if (impactSpeed > 1.35 && b.hasHitSoundCooldown <= 0) {
          b.hasHitSoundCooldown = 0.26;
          const { sfx, radius } = this.getImpactSound(b.materialKind, impactSpeed > 2.4);
          audioEngine.playSfx(sfx, b.object.position, Math.min(1.0, impactSpeed * 0.25), radius);
          gameEventBus.emit('noise', {
            position: { x: b.object.position.x, y: b.object.position.y, z: b.object.position.z },
            radius,
            source: `knock_${b.id}`,
            indoor: true,
          });
        }
        b.velocity.y = impactSpeed > 0.8 ? impactSpeed * 0.32 : 0;
        b.velocity.x *= 0.78;
        b.velocity.z *= 0.78;
        b.angularVel.multiplyScalar(0.76);

        if (b.velocity.lengthSq() < 0.025 && b.angularVel.lengthSq() < 0.06) {
          b.velocity.set(0, 0, 0);
          b.angularVel.set(0, 0, 0);
          b.isSleeping = true;
        }
      }
    }
  }

  private applyPropPose(entry: InteractivePropEntry): void {
    if (!entry.axis || entry.closedVal === undefined || entry.openVal === undefined) return;
    const t = entry.animCurrent * entry.animCurrent * (3 - 2 * entry.animCurrent);
    const val = THREE.MathUtils.lerp(entry.closedVal, entry.openVal, t);
    if (entry.kind === 'HINGE_OPEN') {
      entry.object.rotation[entry.axis] = val;
    } else if (entry.kind === 'SLIDE_OPEN' || entry.kind === 'SEARCH' || entry.kind === 'USE') {
      entry.object.position[entry.axis] = val;
    }
  }

  private refreshEntryWorldPos(entry: InteractivePropEntry): void {
    if (entry.hidingSpot) {
      entry.worldPos.copy(entry.hidingSpot.triggerPos);
      return;
    }
    entry.object.getWorldPosition(entry.worldPos);
    if (entry.anchorOffset) {
      entry.worldPos.add(entry.anchorOffset);
    }
  }

  /** Converts all registered props into standard Interactable entries for crosshair picking & Dev highlights. */
  public collectInteractables(out: Interactable[], insideRootMatrix?: THREE.Matrix4): void {
    for (let i = 0; i < this.props.length; i++) {
      const p = this.props[i];
      // Skip hidden props, carried prop, or already-collected Small Brass Key
      if (p.hidden) continue;
      if (p.physicsId && this.carriedProp?.id === p.physicsId) continue;
      if (p.id === 'item_sideboard_key' && (this.hasSmallKey || !p.object.visible)) continue;

      if (p.hidingSpot) {
        p.worldPos.copy(p.hidingSpot.triggerPos);
        if (insideRootMatrix) p.worldPos.applyMatrix4(insideRootMatrix);
      } else {
        p.object.updateMatrixWorld(true);
        p.object.getWorldPosition(p.worldPos);
        if (p.anchorOffset) p.worldPos.add(p.anchorOffset);
      }

      const keyId = p.unlockKeyId ?? 'small_brass_key';
      const keyLabel = NAMES.keys[keyId] ?? 'Key';
      const prompt = p.creatureBolted
        ? `Hold E · Force Bolted ${p.label} (${(p.holdDurationSec ?? 2.4).toFixed(1)}s)`
        : p.locked && !this.unlockedIds.has(p.id)
          ? this.hasKey(keyId)
            ? `Unlock ${p.label} (${keyLabel})`
            : `${p.label} (Locked)`
          : p.isOpen && p.promptOn
            ? p.promptOn
            : p.promptOff;

      out.push({
        id: p.id,
        label: prompt,
        range: p.radius,
        position: p.worldPos,
        targetObject: p.hidingSpot ? undefined : p.object,
        action: 'custom',
        holdDurationSec: p.holdDurationSec,
        onInteract: () => this.triggerProp(p.id) ?? undefined,
      });
    }
  }

  // ============================================================================
  // SAVE / LOAD PERSISTENCE & DEV SUMMARY
  // ============================================================================
  public exportSavedState(): {
    propStates: Record<string, boolean>;
    unlockedProps: Record<string, boolean>;
    hasSmallKey: boolean;
    keysOwned: string[];
  } {
    const propStates: Record<string, boolean> = {};
    for (const p of this.props) {
      if (p.persist && p.isOpen) {
        propStates[p.id] = true;
      }
    }
    const unlockedProps: Record<string, boolean> = {};
    for (const id of this.unlockedIds) {
      unlockedProps[id] = true;
    }
    return {
      propStates,
      unlockedProps,
      hasSmallKey: this.hasSmallKey,
      keysOwned: this.getOwnedKeys(),
    };
  }

  public applySavedState(
    propStates?: Record<string, boolean>,
    unlockedProps?: Record<string, boolean>,
    hasSmallKey?: boolean,
    keysOwned?: readonly string[]
  ): void {
    this.hasSmallKey = Boolean(hasSmallKey);
    this.ownedKeys.clear();
    if (keysOwned) {
      for (const k of keysOwned) this.ownedKeys.add(k);
    }
    if (this.hasSmallKey) this.ownedKeys.add('small_brass_key');
    if (this.ownedKeys.has('small_brass_key')) this.hasSmallKey = true;

    this.unlockedIds.clear();
    if (unlockedProps) {
      for (const [k, v] of Object.entries(unlockedProps)) {
        if (v) this.unlockedIds.add(k);
      }
    }
    for (const p of this.props) {
      if (p.id === 'item_sideboard_key') {
        p.object.visible = !this.hasSmallKey;
      }
      if (this.unlockedIds.has(p.id)) {
        p.locked = false;
      }
      if (p.persist) {
        const savedOpen = Boolean(propStates?.[p.id]);
        p.isOpen = savedOpen;
        p.animCurrent = savedOpen ? 1 : 0;
        p.animTarget = savedOpen ? 1 : 0;
        this.applyPropPose(p);
      }
    }
  }

  public setHighlightAll(active: boolean): void {
    this.highlightActive = active;
  }

  public isHighlightAll(): boolean {
    return this.highlightActive;
  }

  public getRoomInteractableSummary(extraRoomCounts?: Record<string, number>): InteractableSummary {
    const map = new Map<string, RoomInteractableCount>();
    const ensure = (room: string): RoomInteractableCount => {
      let rec = map.get(room);
      if (!rec) {
        rec = { room, total: 0, knockable: 0, hiding: 0 };
        map.set(room, rec);
      }
      return rec;
    };

    for (const p of this.props) {
      const rec = ensure(p.room);
      rec.total++;
      if (p.kind === 'HIDE') rec.hiding++;
    }
    for (const k of this.knockables) {
      ensure(k.room).knockable++;
    }
    if (extraRoomCounts) {
      for (const [room, count] of Object.entries(extraRoomCounts)) {
        ensure(room).total += count;
      }
    }

    const byRoom = Array.from(map.values()).sort((a, b) => b.total - a.total);
    const totalInteractables = byRoom.reduce((acc, r) => acc + r.total, 0);
    return {
      totalInteractables,
      totalKnockables: this.knockables.length,
      totalHidingSpots: this.hidingSpots.length,
      byRoom,
    };
  }

  /**
   * Called by Creature AI when inspecting a hiding spot (wardrobe, closet, curtain, etc.)
   * to visibly swing/slide open any nearby container door and emit a creature door sound.
   */
  public openContainerForHidingSpot(spotId: string): boolean {
    const spot = this.hidingSpotMap.get(spotId);
    if (!spot) return false;
    let openedAny = false;
    for (const p of this.props) {
      if (p.kind !== 'HINGE_OPEN' && p.kind !== 'SLIDE_OPEN') continue;
      p.object.getWorldPosition(_tmpV1);
      const dist = Math.hypot(_tmpV1.x - spot.triggerPos.x, _tmpV1.z - spot.triggerPos.z);
      const dy = Math.abs(_tmpV1.y - spot.triggerPos.y);
      if (dist <= 1.35 && dy <= 1.4 && !p.isOpen) {
        p.isOpen = true;
        p.animTarget = 1;
        openedAny = true;
      }
    }
    if (openedAny) {
      audioEngine.playSfx(
        spot.maskKind === 'curtain' ? 'curtain_slide' : 'door_hinge',
        spot.triggerPos,
        0.75,
        0 // Creature does not alert itself
      );
    }
    return openedAny;
  }

  /**
   * Lists open drawers/lids/cabinets and moved/fallen physics props for The Hostess ("Tidy" behavior).
   */
  public getMessesForCreature(): Array<{
    id: string;
    kind: 'open_drawer' | 'moved_prop';
    pos: { x: number; y: number; z: number };
    roomId: string;
    priority: number;
  }> {
    const out: Array<{
      id: string;
      kind: 'open_drawer' | 'moved_prop';
      pos: { x: number; y: number; z: number };
      roomId: string;
      priority: number;
    }> = [];

    for (let i = 0; i < this.props.length; i++) {
      const p = this.props[i];
      if (!p.isOpen || p.hidden || p.hidingSpot) continue;
      if (p.kind !== 'SLIDE_OPEN' && p.kind !== 'HINGE_OPEN' && p.kind !== 'SEARCH') continue;
      // Skip doors managed separately in interior scene door lists
      if (p.id.includes('_door_') || p.id.startsWith('door_')) continue;
      p.object.updateMatrixWorld(true);
      p.object.getWorldPosition(_tmpV1);
      out.push({
        id: p.id,
        kind: 'open_drawer',
        pos: { x: _tmpV1.x, y: _tmpV1.y, z: _tmpV1.z },
        roomId: p.room,
        priority: 1.35,
      });
    }

    for (let i = 0; i < this.knockables.length; i++) {
      const b = this.knockables[i];
      if (b.isCarried) continue;
      const movedDist = b.object.position.distanceTo(b.homePos);
      const tilted =
        Math.abs(b.object.rotation.x - b.homeRot.x) + Math.abs(b.object.rotation.z - b.homeRot.z) >
        0.25;
      if (movedDist > 0.14 || tilted) {
        out.push({
          id: b.id,
          kind: 'moved_prop',
          pos: { x: b.object.position.x, y: b.object.position.y, z: b.object.position.z },
          roomId: b.room,
          priority: 1.5,
        });
      }
    }
    return out;
  }

  /**
   * Tidies open drawers/cabinets and resets knocked/moved props within radius (The Hostess).
   */
  public tidyMessNearForCreature(pos: { x: number; y: number; z: number }, radius = 1.55): boolean {
    let tidied = false;

    for (let i = 0; i < this.props.length; i++) {
      const p = this.props[i];
      if (!p.isOpen || p.hidden || p.hidingSpot) continue;
      if (p.kind !== 'SLIDE_OPEN' && p.kind !== 'HINGE_OPEN' && p.kind !== 'SEARCH') continue;
      if (p.id.includes('_door_') || p.id.startsWith('door_')) continue;
      p.object.updateMatrixWorld(true);
      p.object.getWorldPosition(_tmpV1);
      const d = Math.hypot(_tmpV1.x - pos.x, _tmpV1.z - pos.z);
      const dy = Math.abs(_tmpV1.y - pos.y);
      if (d <= radius && dy <= 1.7) {
        p.isOpen = false;
        p.animTarget = 0;
        p.animCurrent = 0;
        this.applyPropPose(p);
        tidied = true;
      }
    }

    for (let i = 0; i < this.knockables.length; i++) {
      const b = this.knockables[i];
      if (b.isCarried) continue;
      const movedDist = b.object.position.distanceTo(b.homePos);
      const tilted =
        Math.abs(b.object.rotation.x - b.homeRot.x) + Math.abs(b.object.rotation.z - b.homeRot.z) >
        0.25;
      if (movedDist <= 0.14 && !tilted) continue;
      const d = Math.hypot(b.object.position.x - pos.x, b.object.position.z - pos.z);
      const dy = Math.abs(b.object.position.y - pos.y);
      if (d <= radius + 0.25 && dy <= 1.7) {
        b.object.position.copy(b.homePos);
        b.object.rotation.copy(b.homeRot);
        b.velocity.set(0, 0, 0);
        b.angularVel.set(0, 0, 0);
        b.isSleeping = true;
        tidied = true;
      }
    }

    return tidied;
  }
}
