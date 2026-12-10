import {
  DifficultyLevel,
  GAME_CONFIG,
  GameLoopState,
  HOUSES,
  HouseConfig,
  TimeOfDayPhase,
  TutorialKey,
} from '../config/gameConfig';
import { NAMES } from '../config/names';
import { gameEventBus, Vec3Like } from './eventBus';
import {
  clearSaveData,
  createFreshSaveData,
  GameSaveData,
  hasSaveData,
  loadSaveData,
  writeSaveData,
} from './saveSystem';

export interface WaypointTarget {
  kind: 'hub' | 'house';
  id: string;
  label: string;
  x: number;
  z: number;
}

export interface DaySummaryInfo {
  completedDay: number;
  partsDeliveredToday: number;
  repairProgress: number;
  totalRepairStages: number;
  nextTargetLabel: string;
  reason: 'delivered' | 'survived_night' | 'returned_dusk';
  alarmsTriggeredToday?: number;
}

export interface GameLoopSnapshot {
  state: GameLoopState;
  timeOfDay: TimeOfDayPhase;
  day: number;
  timeRemainingSec: number;
  nightCountdownSec: number;
  nightUrgency01: number;
  timeSpeed: 1 | 5 | 20;
  inSafeZone: boolean;
  houseIndex: number;
  currentHouse: HouseConfig;
  carriedCount: number;
  deliveredForCurrentHouse: number;
  housePartGoal: number;
  repairProgress: number;
  totalRepairStages: number;
  objectiveText: string;
  waypoint: WaypointTarget;
  duskPulse01: number;
  caughtFlash01: number;
  screenFade01: number;
  introActive: boolean;
  daySummary: DaySummaryInfo | null;
  hasSave: boolean;
}

export interface GameLoopCallbacks {
  onPhaseEnter?: (phase: TimeOfDayPhase, state: GameLoopState) => void;
  onDuskStarted?: () => void;
  onNightStarted?: () => void;
  onCaughtTriggered?: (lostParts: number) => void;
  onRespawnAtHub?: (isNewDay: boolean) => void;
  onResetHouseParts?: (houseId: string) => void;
  onToast?: (msg: string) => void;
  onTutorialToast?: (key: TutorialKey, text: string) => void;
}

/**
 * Core Game State Machine + Day/Dusk/Night Clock + Progression & Save Controller.
 * States: MainMenu, Hub, Day, Dusk, Night, Caught, DaySummary, Paused.
 */
export class GameLoopManager {
  private state: GameLoopState = 'MainMenu';
  private stateBeforePause: GameLoopState = 'Hub';
  private timeOfDay: TimeOfDayPhase = 'day';
  private save: GameSaveData = loadSaveData() ?? createFreshSaveData();

  private dayRemainingSec: number = GAME_CONFIG.time.dayLengthSec;
  private nightRemainingSec: number = GAME_CONFIG.time.nightLengthSec;
  private timeSpeed: 1 | 5 | 20 = 1;
  private inSafeZone = true;
  private leftHubToday = false;
  private partsDeliveredToday = 0;
  private alarmsTriggeredToday = 0;
  private houseCreatureWoken = false;

  // Screen & dramatic transition timers
  private duskPulseTimer = 0;
  private caughtTimer = 0;
  private fadeAlpha = 0;
  private fadeTarget = 0;
  private introTimer = 0;
  private introActive = false;
  private daySummary: DaySummaryInfo | null = null;

  private readonly callbacks: GameLoopCallbacks;

  constructor(callbacks: GameLoopCallbacks = {}) {
    this.callbacks = callbacks;
  }

  public hasExistingSave(): boolean {
    return hasSaveData();
  }

  public getSaveData(): GameSaveData {
    return this.save;
  }

  public getPropSaveState(): {
    propStates?: Record<string, boolean>;
    unlockedProps?: Record<string, boolean>;
    hasSmallKey?: boolean;
    keysOwned?: string[];
  } {
    return {
      propStates: this.save.propStates,
      unlockedProps: this.save.unlockedProps,
      hasSmallKey: this.save.hasSmallKey,
      keysOwned: this.save.keysOwned ?? [],
    };
  }

  public savePropState(state: {
    propStates: Record<string, boolean>;
    unlockedProps: Record<string, boolean>;
    hasSmallKey: boolean;
    keysOwned?: string[];
  }): void {
    this.save.propStates = state.propStates;
    this.save.unlockedProps = state.unlockedProps;
    this.save.hasSmallKey = state.hasSmallKey;
    if (state.keysOwned) {
      const merged = new Set<string>([...(this.save.keysOwned ?? []), ...state.keysOwned]);
      if (state.hasSmallKey) merged.add('small_brass_key');
      this.save.keysOwned = Array.from(merged);
    } else if (state.hasSmallKey) {
      const merged = new Set<string>(this.save.keysOwned ?? []);
      merged.add('small_brass_key');
      this.save.keysOwned = Array.from(merged);
    }
    writeSaveData(this.save);
  }

  public getHouse2SaveState(): {
    propStates?: Record<string, boolean>;
    unlockedProps?: Record<string, boolean>;
    keysOwned?: string[];
    breakerTripped: boolean;
    breakerEventFired: boolean;
  } {
    return {
      propStates: this.save.house2PropStates ?? {},
      unlockedProps: this.save.house2UnlockedProps ?? {},
      keysOwned: this.save.keysOwned ?? [],
      breakerTripped: Boolean(this.save.house2BreakerTripped),
      breakerEventFired: Boolean(this.save.house2BreakerEventFired),
    };
  }

  public saveHouse2State(state: {
    propStates?: Record<string, boolean>;
    unlockedProps?: Record<string, boolean>;
    keysOwned?: string[];
    breakerTripped?: boolean;
    breakerEventFired?: boolean;
  }): void {
    if (state.propStates) this.save.house2PropStates = state.propStates;
    if (state.unlockedProps) this.save.house2UnlockedProps = state.unlockedProps;
    if (state.keysOwned) {
      const merged = new Set<string>([...(this.save.keysOwned ?? []), ...state.keysOwned]);
      this.save.keysOwned = Array.from(merged);
      if (merged.has('small_brass_key')) this.save.hasSmallKey = true;
    }
    if (state.breakerTripped !== undefined) this.save.house2BreakerTripped = state.breakerTripped;
    if (state.breakerEventFired !== undefined) this.save.house2BreakerEventFired = state.breakerEventFired;
    writeSaveData(this.save);
  }

  public getHouse3SaveState(): {
    propStates: Record<string, boolean>;
    unlockedProps: Record<string, boolean>;
    keysOwned: string[];
    shutterOpen: boolean;
    atticOpen: boolean;
    cratePositions: Record<string, { x: number; y: number; z: number }>;
    radioState?: GameSaveData['house3RadioState'];
  } {
    return {
      propStates: this.save.house3PropStates ?? {},
      unlockedProps: this.save.house3UnlockedProps ?? {},
      keysOwned: this.save.keysOwned ?? [],
      shutterOpen: Boolean(this.save.house3ShutterOpen),
      atticOpen: Boolean(this.save.house3AtticOpen),
      cratePositions: this.save.house3CratePositions ?? {},
      radioState: this.save.house3RadioState,
    };
  }

  public saveHouse3State(state: {
    propStates?: Record<string, boolean>;
    unlockedProps?: Record<string, boolean>;
    keysOwned?: string[];
    shutterOpen?: boolean;
    atticOpen?: boolean;
    cratePositions?: Record<string, { x: number; y: number; z: number }>;
    radioState?: GameSaveData['house3RadioState'];
  }): void {
    if (state.propStates) this.save.house3PropStates = state.propStates;
    if (state.unlockedProps) this.save.house3UnlockedProps = state.unlockedProps;
    if (state.keysOwned) {
      const merged = new Set<string>([...(this.save.keysOwned ?? []), ...state.keysOwned]);
      this.save.keysOwned = Array.from(merged);
      if (merged.has('small_brass_key')) this.save.hasSmallKey = true;
    }
    if (state.shutterOpen !== undefined) this.save.house3ShutterOpen = state.shutterOpen;
    if (state.atticOpen !== undefined) this.save.house3AtticOpen = state.atticOpen;
    if (state.cratePositions) this.save.house3CratePositions = state.cratePositions;
    if (state.radioState) this.save.house3RadioState = state.radioState;
    writeSaveData(this.save);
  }

  public getHouse4SaveState(): {
    propStates: Record<string, boolean>;
    unlockedProps: Record<string, boolean>;
    keysOwned: string[];
    gateOpen: boolean;
    bookshelfOpen: boolean;
    vaultOpen: boolean;
    dumbwaiterFloor: '1F' | '2F';
    securityState: NonNullable<GameSaveData['house4SecurityState']>;
  } {
    return {
      propStates: this.save.house4PropStates ?? {},
      unlockedProps: this.save.house4UnlockedProps ?? {},
      keysOwned: this.save.keysOwned ?? [],
      gateOpen: Boolean(this.save.house4GateOpen),
      bookshelfOpen: Boolean(this.save.house4BookshelfOpen),
      vaultOpen: Boolean(this.save.house4VaultOpen),
      dumbwaiterFloor: this.save.house4DumbwaiterFloor === '2F' ? '2F' : '1F',
      securityState: this.save.house4SecurityState ?? {
        camerasDisabledSec: 0,
        lasersDisabledSec: 0,
        disabledJunctions: {},
        alarmsTriggered: 0,
      },
    };
  }

  public saveHouse4State(state: {
    propStates?: Record<string, boolean>;
    unlockedProps?: Record<string, boolean>;
    keysOwned?: string[];
    gateOpen?: boolean;
    bookshelfOpen?: boolean;
    vaultOpen?: boolean;
    dumbwaiterFloor?: '1F' | '2F';
    securityState?: NonNullable<GameSaveData['house4SecurityState']>;
  }): void {
    if (state.propStates) this.save.house4PropStates = state.propStates;
    if (state.unlockedProps) this.save.house4UnlockedProps = state.unlockedProps;
    if (state.keysOwned) {
      const merged = new Set<string>([...(this.save.keysOwned ?? []), ...state.keysOwned]);
      this.save.keysOwned = Array.from(merged);
      if (merged.has('small_brass_key')) this.save.hasSmallKey = true;
    }
    if (state.gateOpen !== undefined) this.save.house4GateOpen = state.gateOpen;
    if (state.bookshelfOpen !== undefined) this.save.house4BookshelfOpen = state.bookshelfOpen;
    if (state.vaultOpen !== undefined) this.save.house4VaultOpen = state.vaultOpen;
    if (state.dumbwaiterFloor) this.save.house4DumbwaiterFloor = state.dumbwaiterFloor;
    if (state.securityState) this.save.house4SecurityState = state.securityState;
    writeSaveData(this.save);
  }

  public recordSecurityAlarm(): void {
    this.alarmsTriggeredToday += 1;
    if (!this.save.house4SecurityState) {
      this.save.house4SecurityState = {
        camerasDisabledSec: 0,
        lasersDisabledSec: 0,
        disabledJunctions: {},
        alarmsTriggered: 1,
      };
    } else {
      this.save.house4SecurityState.alarmsTriggered += 1;
    }
    writeSaveData(this.save);
  }

  public getOwnedKeys(): string[] {
    const out = new Set<string>(this.save.keysOwned ?? []);
    if (this.save.hasSmallKey) out.add('small_brass_key');
    return Array.from(out);
  }

  public hasKey(keyId: string): boolean {
    if (keyId === 'small_brass_key' && this.save.hasSmallKey) return true;
    return (this.save.keysOwned ?? []).includes(keyId);
  }

  public grantKey(keyId: string): boolean {
    const set = new Set<string>(this.save.keysOwned ?? []);
    const existed = set.has(keyId);
    set.add(keyId);
    this.save.keysOwned = Array.from(set);
    if (keyId === 'small_brass_key') this.save.hasSmallKey = true;
    writeSaveData(this.save);
    return !existed;
  }

  public isHouseUnlocked(houseId: string): boolean {
    if (houseId === 'house1') return true;
    if (houseId === 'house2_garden') {
      return this.save.repairProgress >= 1 || Boolean(this.save.devUnlockAllHouses);
    }
    if (houseId === 'house3_store') {
      return this.save.repairProgress >= 2 || Boolean(this.save.devUnlockAllHouses);
    }
    if (houseId === 'house4_mansion' || houseId === 'house4') {
      return this.save.repairProgress >= 3 || Boolean(this.save.devUnlockAllHouses);
    }
    return false;
  }

  public devUnlockAllHouses(): void {
    this.save.devUnlockAllHouses = true;
    if (this.save.houseIndex < 3) {
      this.save.houseIndex = 3;
    }
    writeSaveData(this.save);
    this.callbacks.onToast?.('Dev: Garden House, Corner Store & Hilltop Mansion unlocked.');
  }

  public getState(): GameLoopState {
    return this.state;
  }

  public getTimeOfDay(): TimeOfDayPhase {
    return this.timeOfDay;
  }

  public getTimeSpeed(): 1 | 5 | 20 {
    return this.timeSpeed;
  }

  public setTimeSpeed(speed: 1 | 5 | 20): void {
    this.timeSpeed = speed;
  }

  public getCurrentHouse(): HouseConfig {
    const idx = Math.max(0, Math.min(HOUSES.length - 1, this.save.houseIndex));
    const base = HOUSES[idx];
    return {
      ...base,
      unlocked: this.isHouseUnlocked(base.id),
    };
  }

  public getHouseDisplayName(house: HouseConfig): string {
    return NAMES.houses[house.nameKey];
  }

  public getDeliveredIdsForHouse(houseId: string): string[] {
    return this.save.deliveredPartsByHouse[houseId] ?? [];
  }

  public getCollectedOrDeliveredIdsForHouse(houseId: string): Set<string> {
    const out = new Set<string>(this.getDeliveredIdsForHouse(houseId));
    for (const id of this.save.carriedParts) out.add(id);
    return out;
  }

  public getCarriedParts(): string[] {
    return [...this.save.carriedParts];
  }

  public isInSafeZone(pos: Vec3Like, indoor: boolean): boolean {
    if (indoor) return false;
    const c = GAME_CONFIG.hub.shrineCenter;
    const dist = Math.hypot(pos.x - c.x, pos.z - c.z);
    return dist <= GAME_CONFIG.hub.safeZoneRadius;
  }

  public startNewGame(): void {
    this.save = createFreshSaveData();
    this.save.introSeen = true;
    writeSaveData(this.save);
    this.daySummary = null;
    this.partsDeliveredToday = 0;
    this.alarmsTriggeredToday = 0;
    this.leftHubToday = false;
    this.houseCreatureWoken = false;
    this.dayRemainingSec = GAME_CONFIG.time.dayLengthSec;
    this.nightRemainingSec = GAME_CONFIG.time.nightLengthSec;
    this.duskPulseTimer = 0;
    this.caughtTimer = 0;
    this.setPhaseAndState('day', 'Day');
    this.fadeAlpha = 1;
    this.fadeTarget = 0;
    this.introActive = true;
    this.introTimer = GAME_CONFIG.time.introFadeSec;
    gameEventBus.emit('cutscene', { id: NAMES.intro.cutsceneId, state: 'start' });
    this.callbacks.onResetHouseParts?.(this.getCurrentHouse().id);
  }

  public continueGame(): void {
    const loaded = loadSaveData();
    if (loaded) {
      this.save = loaded;
    } else {
      this.save = createFreshSaveData();
      writeSaveData(this.save);
    }
    this.daySummary = null;
    this.partsDeliveredToday = 0;
    this.alarmsTriggeredToday = 0;
    this.leftHubToday = false;
    this.houseCreatureWoken = false;
    this.dayRemainingSec = GAME_CONFIG.time.dayLengthSec;
    this.nightRemainingSec = GAME_CONFIG.time.nightLengthSec;
    this.duskPulseTimer = 0;
    this.caughtTimer = 0;
    this.introActive = false;
    this.introTimer = 0;
    this.setPhaseAndState('day', 'Hub');
    this.fadeAlpha = 1;
    this.fadeTarget = 0;
    this.callbacks.onRespawnAtHub?.(false);
  }

  public enterMainMenu(): void {
    this.state = 'MainMenu';
    this.daySummary = null;
    this.introActive = false;
    this.caughtTimer = 0;
    this.duskPulseTimer = 0;
    this.fadeAlpha = 0;
    this.fadeTarget = 0;
  }

  public setPaused(paused: boolean): void {
    if (paused) {
      if (this.state !== 'MainMenu' && this.state !== 'Paused' && this.state !== 'DaySummary') {
        this.stateBeforePause = this.state;
        this.state = 'Paused';
      }
    } else if (this.state === 'Paused') {
      this.state = this.stateBeforePause;
    }
  }

  public restartCurrentDay(): void {
    const house = this.getCurrentHouse();
    this.save.carriedParts = [];
    this.partsDeliveredToday = 0;
    this.alarmsTriggeredToday = 0;
    this.leftHubToday = false;
    this.houseCreatureWoken = false;
    this.dayRemainingSec = GAME_CONFIG.time.dayLengthSec;
    this.nightRemainingSec = GAME_CONFIG.time.nightLengthSec;
    this.duskPulseTimer = 0;
    this.caughtTimer = 0;
    this.daySummary = null;
    this.introActive = false;
    this.setPhaseAndState('day', 'Hub');
    this.fadeAlpha = 1;
    this.fadeTarget = 0;
    writeSaveData(this.save);
    this.callbacks.onResetHouseParts?.(house.id);
    this.callbacks.onRespawnAtHub?.(false);
  }

  public startNextDayFromSummary(): void {
    if (!this.daySummary) return;
    this.save.day += 1;
    this.daySummary = null;
    this.partsDeliveredToday = 0;
    this.alarmsTriggeredToday = 0;
    this.leftHubToday = false;
    this.houseCreatureWoken = false;
    this.dayRemainingSec = GAME_CONFIG.time.dayLengthSec;
    this.nightRemainingSec = GAME_CONFIG.time.nightLengthSec;
    this.duskPulseTimer = 0;
    this.caughtTimer = 0;
    this.setPhaseAndState('day', 'Hub');
    this.fadeAlpha = 1;
    this.fadeTarget = 0;
    writeSaveData(this.save);
    this.callbacks.onRespawnAtHub?.(true);
  }

  public resetSave(): void {
    clearSaveData();
    this.save = createFreshSaveData();
    this.partsDeliveredToday = 0;
    this.alarmsTriggeredToday = 0;
    this.leftHubToday = false;
    this.houseCreatureWoken = false;
    this.dayRemainingSec = GAME_CONFIG.time.dayLengthSec;
    this.nightRemainingSec = GAME_CONFIG.time.nightLengthSec;
    this.duskPulseTimer = 0;
    this.caughtTimer = 0;
    this.daySummary = null;
    this.setPhaseAndState('day', 'Hub');
    this.callbacks.onResetHouseParts?.(HOUSES[0].id);
    this.callbacks.onRespawnAtHub?.(false);
    this.callbacks.onToast?.('Save data reset to Day 1.');
  }

  public skipToDusk(): void {
    if (this.state === 'MainMenu' || this.state === 'DaySummary' || this.state === 'Caught') return;
    this.dayRemainingSec = GAME_CONFIG.time.duskLengthSec;
    this.nightRemainingSec = GAME_CONFIG.time.nightLengthSec;
    this.enterDusk();
  }

  public skipToNight(): void {
    if (this.state === 'MainMenu' || this.state === 'DaySummary' || this.state === 'Caught') return;
    this.dayRemainingSec = 0;
    this.nightRemainingSec = GAME_CONFIG.time.nightLengthSec;
    this.enterNight();
  }

  public pickupPart(partId: string, houseId: string): boolean {
    const delivered = this.getDeliveredIdsForHouse(houseId);
    if (delivered.includes(partId) || this.save.carriedParts.includes(partId)) {
      return false;
    }
    this.save.carriedParts.push(partId);
    writeSaveData(this.save);

    const house = HOUSES.find((h) => h.id === houseId) ?? this.getCurrentHouse();
    const totalNow = delivered.length + this.save.carriedParts.length;
    gameEventBus.emit('pickup', {
      itemId: partId,
      houseId,
      count: totalNow,
      totalForHouse: house.partCount,
    });
    return true;
  }

  /** Dev helper: grant the next uncollected part in the current target house */
  public devGivePart(): string | null {
    const house = this.getCurrentHouse();
    const existing = this.getCollectedOrDeliveredIdsForHouse(house.id);
    const nextSpot = house.partSpots.find((s) => !existing.has(s.id));
    if (!nextSpot) {
      // Allow synthetic dev part if spots are empty/collected and below partCount
      const total = existing.size;
      if (total >= house.partCount) return null;
      const syntheticId = `part_${house.id}_dev_${total + 1}`;
      this.pickupPart(syntheticId, house.id);
      return syntheticId;
    }
    this.pickupPart(nextSpot.id, house.id);
    return nextSpot.id;
  }

  /**
   * Attach all carried parts to the Urayama Repair Machine.
   * Returns number of parts attached and whether the house stage completed.
   */
  public attachCarriedParts(deferDaySummaryForCutscene = false): {
    attachedCount: number;
    houseCompleted: boolean;
    completedHouseId: string | null;
    repairProgress: number;
  } {
    if (this.save.carriedParts.length === 0) {
      return {
        attachedCount: 0,
        houseCompleted: false,
        completedHouseId: null,
        repairProgress: this.save.repairProgress,
      };
    }
    // Determine which house the carried parts belong to (support delivering H2/H3 parts even if houseIndex lagged)
    const firstPart = this.save.carriedParts[0];
    const matchedHouse =
      HOUSES.find((h) => h.partSpots.some((s) => s.id === firstPart) || firstPart.includes(h.id)) ??
      this.getCurrentHouse();
    const house = matchedHouse;
    const prevDelivered = new Set(this.getDeliveredIdsForHouse(house.id));
    let attached = 0;
    for (const partId of this.save.carriedParts) {
      if (!prevDelivered.has(partId)) {
        prevDelivered.add(partId);
        attached++;
      }
    }
    this.save.deliveredPartsByHouse[house.id] = Array.from(prevDelivered);
    this.save.carriedParts = [];
    this.partsDeliveredToday += attached;

    let houseCompleted = false;
    if (prevDelivered.size >= house.partCount) {
      houseCompleted = true;
      const houseIdx = HOUSES.findIndex((h) => h.id === house.id);
      const minStageAfterComplete = Math.max(1, houseIdx + 1);
      this.save.repairProgress = Math.min(
        this.save.totalRepairStages,
        Math.max(this.save.repairProgress + 1, minStageAfterComplete)
      );
      if (houseIdx >= 0 && houseIdx + 1 < HOUSES.length) {
        this.save.houseIndex = Math.max(this.save.houseIndex, houseIdx + 1);
      } else if (this.save.houseIndex < HOUSES.length - 1) {
        this.save.houseIndex += 1;
      }
    }

    writeSaveData(this.save);

    if (houseCompleted && !deferDaySummaryForCutscene) {
      this.openDaySummary('delivered');
    }
    return {
      attachedCount: attached,
      houseCompleted,
      completedHouseId: houseCompleted ? house.id : null,
      repairProgress: this.save.repairProgress,
    };
  }

  /** Opens Day Summary after a deferred Hub completion cutscene (e.g. C5 Midpoint) finishes. */
  public openDeferredDeliverySummary(): void {
    this.openDaySummary('delivered');
  }

  public tryTriggerTutorial(key: TutorialKey): boolean {
    if (this.state === 'MainMenu' || this.state === 'Paused' || this.state === 'DaySummary') return false;
    if (this.save.tutorialsShown[key]) return false;
    this.save.tutorialsShown[key] = true;
    writeSaveData(this.save);
    this.callbacks.onTutorialToast?.(key, NAMES.tutorials[key]);
    return true;
  }

  public dismissIntro(): void {
    if (!this.introActive) return;
    this.introActive = false;
    this.introTimer = 0;
    gameEventBus.emit('cutscene', { id: NAMES.intro.cutsceneId, state: 'end' });
  }

  private setPhaseAndState(phase: TimeOfDayPhase, nextState: GameLoopState): void {
    const phaseChanged = this.timeOfDay !== phase || this.state !== nextState;
    this.timeOfDay = phase;
    this.state = nextState;
    if (phaseChanged) {
      gameEventBus.emit('timeChange', {
        phase,
        gameState: nextState,
        day: this.save.day,
        remainingSec: phase === 'night' ? this.nightRemainingSec : this.dayRemainingSec,
      });
      this.callbacks.onPhaseEnter?.(phase, nextState);
    }
  }

  private enterDusk(): void {
    this.duskPulseTimer = 4.5;
    this.setPhaseAndState('dusk', 'Dusk');
    this.callbacks.onDuskStarted?.();
    this.callbacks.onToast?.(NAMES.toasts.duskWarning);
  }

  private enterNight(): void {
    this.setPhaseAndState('night', 'Night');
    this.callbacks.onNightStarted?.();
    this.callbacks.onToast?.(NAMES.toasts.nightWarning);
  }

  /**
   * Called once when the sleeping house creature wakes up.
   * Pulls dusk closer and speeds up dusk pressure, while still letting the player sneak out!
   */
  public notifyHouseCreatureWoken(difficulty: DifficultyLevel = 'normal'): void {
    if (this.houseCreatureWoken) return;
    if (this.state === 'MainMenu' || this.state === 'DaySummary' || this.state === 'Caught') return;
    this.houseCreatureWoken = true;
    const preset = GAME_CONFIG.difficulty.presets[difficulty];
    if (this.state === 'Day' || this.state === 'Hub') {
      const capAfterWake = GAME_CONFIG.time.duskLengthSec + Math.max(15, 75 - preset.duskPenaltySecOnWake);
      this.dayRemainingSec = Math.min(
        this.dayRemainingSec,
        Math.max(GAME_CONFIG.time.duskLengthSec + 5, this.dayRemainingSec - preset.duskPenaltySecOnWake),
        capAfterWake
      );
    } else if (this.state === 'Dusk') {
      this.dayRemainingSec = Math.max(12, this.dayRemainingSec - Math.min(20, preset.duskPenaltySecOnWake * 0.4));
    }
    this.duskPulseTimer = Math.max(this.duskPulseTimer, 3.0);
    this.callbacks.onToast?.(NAMES.toasts.duskHarshWarning);
  }

  public isHouseCreatureWoken(): boolean {
    return this.houseCreatureWoken;
  }

  private devInvincible = false;

  public setDevInvincible(enabled: boolean): void {
    this.devInvincible = enabled;
  }

  public isDevInvincible(): boolean {
    return this.devInvincible;
  }

  public triggerCaughtByCreature(creatureId: string, playerPos: Vec3Like): void {
    if (this.devInvincible) return;
    if (this.state === 'Caught' || this.state === 'MainMenu' || this.state === 'DaySummary') return;
    this.triggerCaught(playerPos, creatureId);
  }

  private triggerCaught(playerPos: Vec3Like, creatureId = 'night_darkness'): void {
    if (this.devInvincible) return;
    const lostCount = this.save.carriedParts.length;
    const house = this.getCurrentHouse();
    this.save.carriedParts = [];
    this.caughtTimer = GAME_CONFIG.time.caughtFlashSec;
    this.fadeAlpha = 0.0;
    this.fadeTarget = 1.0;
    this.setPhaseAndState('night', 'Caught');
    gameEventBus.emit('caught', {
      creatureId,
      position: { x: playerPos.x, y: playerPos.y, z: playerPos.z },
      day: this.save.day,
      lostParts: lostCount,
    });
    this.callbacks.onCaughtTriggered?.(lostCount);
    this.callbacks.onToast?.(NAMES.toasts.caughtNotice);
    this.callbacks.onResetHouseParts?.(house.id);
    writeSaveData(this.save);
  }

  private openDaySummary(reason: DaySummaryInfo['reason']): void {
    const nextHouse = this.getCurrentHouse();
    const nextName = this.getHouseDisplayName(nextHouse);
    this.daySummary = {
      completedDay: this.save.day,
      partsDeliveredToday: this.partsDeliveredToday,
      repairProgress: this.save.repairProgress,
      totalRepairStages: this.save.totalRepairStages,
      nextTargetLabel: this.isHouseUnlocked(nextHouse.id) ? nextName : `${nextName} (Locked, more to come)`,
      reason,
      alarmsTriggeredToday: this.alarmsTriggeredToday,
    };
    this.state = 'DaySummary';
    this.fadeTarget = 0;
  }

  public update(dt: number, playerPos: Vec3Like, indoor: boolean): void {
    // Screen fade smoothing
    if (Math.abs(this.fadeAlpha - this.fadeTarget) > 0.005) {
      const rate = 1 / Math.max(0.15, GAME_CONFIG.time.transitionFadeSec);
      this.fadeAlpha =
        this.fadeAlpha < this.fadeTarget
          ? Math.min(this.fadeTarget, this.fadeAlpha + dt * rate)
          : Math.max(this.fadeTarget, this.fadeAlpha - dt * rate);
    }

    if (this.duskPulseTimer > 0) {
      this.duskPulseTimer = Math.max(0, this.duskPulseTimer - dt);
    }

    if (this.introActive) {
      this.introTimer -= dt;
      if (this.introTimer <= 0) {
        this.dismissIntro();
      }
    }

    if (this.state === 'MainMenu' || this.state === 'Paused' || this.state === 'DaySummary') {
      return;
    }

    // Handle CAUGHT transition sequence -> respawn at Hub on next day
    if (this.state === 'Caught') {
      this.caughtTimer -= dt;
      if (this.caughtTimer <= 0) {
        this.save.day += 1;
        this.partsDeliveredToday = 0;
        this.alarmsTriggeredToday = 0;
        this.leftHubToday = false;
        this.houseCreatureWoken = false;
        this.dayRemainingSec = GAME_CONFIG.time.dayLengthSec;
        this.nightRemainingSec = GAME_CONFIG.time.nightLengthSec;
        this.duskPulseTimer = 0;
        this.setPhaseAndState('day', 'Hub');
        this.fadeAlpha = 1;
        this.fadeTarget = 0;
        writeSaveData(this.save);
        this.callbacks.onRespawnAtHub?.(true);
      }
      return;
    }

    const nowSafe = this.isInSafeZone(playerPos, indoor);
    const enteredSafeThisFrame = nowSafe && !this.inSafeZone;
    this.inSafeZone = nowSafe;
    if (!nowSafe) {
      this.leftHubToday = true;
    }

    // Reaching hub safe zone during Night (or returning after being out during Dusk) ends the day safely
    if (this.state === 'Night' && nowSafe) {
      this.callbacks.onToast?.(NAMES.toasts.safeAtHub);
      this.openDaySummary('survived_night');
      return;
    }
    if (this.state === 'Dusk' && enteredSafeThisFrame && this.leftHubToday && this.save.carriedParts.length === 0) {
      this.callbacks.onToast?.(NAMES.toasts.safeAtHub);
      this.openDaySummary('returned_dusk');
      return;
    }

    // Transition between Hub and Day while daytime
    if (this.timeOfDay === 'day') {
      if (nowSafe && this.state === 'Day') {
        this.state = 'Hub';
      } else if (!nowSafe && this.state === 'Hub') {
        this.state = 'Day';
      }
    }

    // Advance real-time clock scaled by Dev timeSpeed (harsher dusk drain if house creature was woken)
    const scaledDt = dt * this.timeSpeed;
    if (this.state === 'Hub' || this.state === 'Day') {
      const dayRate = this.houseCreatureWoken ? 1.25 : 1.0;
      this.dayRemainingSec = Math.max(0, this.dayRemainingSec - scaledDt * dayRate);
      if (this.dayRemainingSec <= GAME_CONFIG.time.duskLengthSec) {
        this.enterDusk();
      }
    } else if (this.state === 'Dusk') {
      const duskRate = this.houseCreatureWoken ? 1.45 : 1.0;
      this.dayRemainingSec = Math.max(0, this.dayRemainingSec - scaledDt * duskRate);
      if (this.dayRemainingSec <= 0) {
        this.nightRemainingSec = GAME_CONFIG.time.nightLengthSec;
        this.enterNight();
      }
    } else if (this.state === 'Night') {
      this.nightRemainingSec = Math.max(0, this.nightRemainingSec - scaledDt);
      if (this.nightRemainingSec <= 0) {
        this.triggerCaught(playerPos);
      }
    }
  }

  public getObjectiveText(indoor: boolean): string {
    if (this.state === 'Night' || this.state === 'Dusk') {
      return 'Get back to the hill';
    }
    const house = this.getCurrentHouse();
    const houseName = this.getHouseDisplayName(house);
    const delivered = this.getDeliveredIdsForHouse(house.id).length;
    const carried = this.save.carriedParts.length;
    const totalFound = delivered + carried;

    if (!this.isHouseUnlocked(house.id)) {
      return carried > 0 ? 'Return to the hill' : `${houseName} (Locked, more to come)`;
    }
    if (carried > 0 && totalFound >= house.partCount) {
      return 'Return to the hill';
    }
    if (indoor || totalFound > 0) {
      if (totalFound >= house.partCount) return 'Return to the hill';
      return `Find the parts (${totalFound}/${house.partCount})`;
    }
    return `Go to ${houseName}`;
  }

  public getWaypointTarget(): WaypointTarget {
    const hub = GAME_CONFIG.hub.shrineCenter;
    const house = this.getCurrentHouse();
    const delivered = this.getDeliveredIdsForHouse(house.id).length;
    const carried = this.save.carriedParts.length;
    const mustReturnToHub =
      this.state === 'Dusk' ||
      this.state === 'Night' ||
      (carried > 0 && delivered + carried >= house.partCount);

    if (mustReturnToHub) {
      return {
        kind: 'hub',
        id: 'urayama_hub',
        label: NAMES.hubShrine,
        x: hub.x,
        z: hub.z,
      };
    }
    return {
      kind: 'house',
      id: house.id,
      label: this.getHouseDisplayName(house),
      x: house.doorPos.x,
      z: house.doorPos.z,
    };
  }

  public getSnapshot(indoor: boolean): GameLoopSnapshot {
    const house = this.getCurrentHouse();
    const deliveredCount = this.getDeliveredIdsForHouse(house.id).length;
    const nightUrgency01 =
      this.state === 'Night' && !this.inSafeZone
        ? Math.max(0, Math.min(1, 1 - this.nightRemainingSec / GAME_CONFIG.time.nightLengthSec))
        : 0;
    const duskPulse01 =
      this.duskPulseTimer > 0 ? Math.min(1, this.duskPulseTimer / 4.5) : 0;
    const caughtFlash01 =
      this.state === 'Caught' ? Math.min(1, this.caughtTimer / GAME_CONFIG.time.caughtFlashSec) : 0;

    return {
      state: this.state,
      timeOfDay: this.timeOfDay,
      day: this.save.day,
      timeRemainingSec: this.state === 'Night' ? this.nightRemainingSec : this.dayRemainingSec,
      nightCountdownSec: this.nightRemainingSec,
      nightUrgency01,
      timeSpeed: this.timeSpeed,
      inSafeZone: this.inSafeZone,
      houseIndex: this.save.houseIndex,
      currentHouse: house,
      carriedCount: this.save.carriedParts.length,
      deliveredForCurrentHouse: deliveredCount,
      housePartGoal: house.partCount,
      repairProgress: this.save.repairProgress,
      totalRepairStages: this.save.totalRepairStages,
      objectiveText: this.getObjectiveText(indoor),
      waypoint: this.getWaypointTarget(),
      duskPulse01,
      caughtFlash01,
      screenFade01: this.fadeAlpha,
      introActive: this.introActive,
      daySummary: this.daySummary,
      hasSave: this.hasExistingSave(),
    };
  }
}
