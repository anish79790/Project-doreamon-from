import { GAME_CONFIG, TutorialKey } from '../config/gameConfig';

export const GAME_SAVE_STORAGE_KEY = 'tsukimidai_nights_save_v1';
export const CUTSCENE_GALLERY_STORAGE_KEY = 'tsukimidai_seen_cutscenes_v1';

export interface GameSaveData {
  version: 1;
  day: number;
  houseIndex: number;
  repairProgress: number;
  totalRepairStages: number;
  /** Permanently attached part IDs keyed by houseId */
  deliveredPartsByHouse: Record<string, string[]>;
  /** Currently carried (unattached) part IDs */
  carriedParts: string[];
  /** One-time tutorial toasts already displayed */
  tutorialsShown: Partial<Record<TutorialKey, boolean>>;
  /** Whether the C1 station intro has been viewed */
  introSeen: boolean;
  /** Persisted open/toggle states for Nobita's house interactive props (Task 2C) */
  propStates?: Record<string, boolean>;
  /** Persisted unlocked states for locked containers (e.g. Sideboard Part #3 drawer) */
  unlockedProps?: Record<string, boolean>;
  /** Whether the player found the Small Brass Key in House 1's Kitchen */
  hasSmallKey?: boolean;
  /** Generalized key inventory (e.g. 'small_brass_key', 'garden_key', 'study_key') */
  keysOwned?: string[];
  /** Persisted open/toggle states for House 2 interactive props */
  house2PropStates?: Record<string, boolean>;
  /** Persisted unlocked states for House 2 locked doors/containers/safe */
  house2UnlockedProps?: Record<string, boolean>;
  /** Whether House 2's breaker is currently tripped (lights out) */
  house2BreakerTripped?: boolean;
  /** Whether House 2's first-time power outage event has fired */
  house2BreakerEventFired?: boolean;
  /** Persisted open/toggle states for House 3 (The Corner Store) props */
  house3PropStates?: Record<string, boolean>;
  /** Persisted unlocked states for House 3 locked doors/containers */
  house3UnlockedProps?: Record<string, boolean>;
  /** Whether House 3's front rolling shutter has been cranked open */
  house3ShutterOpen?: boolean;
  /** Whether House 3's 2F pull-down attic ladder is deployed */
  house3AtticOpen?: boolean;
  /** Persisted crate positions in House 3 storeroom */
  house3CratePositions?: Record<string, { x: number; y: number; z: number }>;
  /** Persisted portable Battery Radio state */
  house3RadioState?: {
    carried: boolean;
    on: boolean;
    indoor: boolean;
    x: number;
    y: number;
    z: number;
  };
  /** Persisted open/toggle states for House 4 (The Hilltop Mansion) props */
  house4PropStates?: Record<string, boolean>;
  /** Persisted unlocked states for House 4 locked doors/containers */
  house4UnlockedProps?: Record<string, boolean>;
  /** Whether House 4's pedestrian exterior gate has been unlocked */
  house4GateOpen?: boolean;
  /** Whether House 4's secret bookshelf has been swung open */
  house4BookshelfOpen?: boolean;
  /** Whether House 4's two-key Basement Vault wheel has been opened */
  house4VaultOpen?: boolean;
  /** House 4 Dumbwaiter floor ('1F' | '2F') */
  house4DumbwaiterFloor?: '1F' | '2F';
  /** House 4 security state (active disable timers, junction cut map, alarm count) */
  house4SecurityState?: {
    camerasDisabledSec: number;
    lasersDisabledSec: number;
    disabledJunctions: Record<string, number>;
    alarmsTriggered: number;
  };
  /** Dev toggle to unlock all houses for testing */
  devUnlockAllHouses?: boolean;
  /** Task 4 Story & Journal persistence */
  storyChapterId?: string;
  storyFlags?: Record<string, boolean>;
  seenCutscenes?: Record<string, boolean>;
  collectedNotes?: string[];
  creaturesSeen?: string[];
  torchUnlocked?: boolean;
  lastUpdated: number;
}

export function createFreshSaveData(): GameSaveData {
  return {
    version: 1,
    day: 1,
    houseIndex: 0,
    repairProgress: 0,
    totalRepairStages: GAME_CONFIG.hub.totalRepairStages,
    deliveredPartsByHouse: {},
    carriedParts: [],
    tutorialsShown: {},
    introSeen: false,
    propStates: {},
    unlockedProps: {},
    hasSmallKey: false,
    keysOwned: [],
    house2PropStates: {},
    house2UnlockedProps: {},
    house2BreakerTripped: false,
    house2BreakerEventFired: false,
    house3PropStates: {},
    house3UnlockedProps: {},
    house3ShutterOpen: false,
    house3AtticOpen: false,
    house3CratePositions: {},
    house3RadioState: {
      carried: false,
      on: false,
      indoor: true,
      x: 1.75,
      y: 1.18,
      z: 3.48,
    },
    house4PropStates: {},
    house4UnlockedProps: {},
    house4GateOpen: false,
    house4BookshelfOpen: false,
    house4VaultOpen: false,
    house4DumbwaiterFloor: '1F',
    house4SecurityState: {
      camerasDisabledSec: 0,
      lasersDisabledSec: 0,
      disabledJunctions: {},
      alarmsTriggered: 0,
    },
    devUnlockAllHouses: false,
    storyChapterId: 'ch1_last_train',
    storyFlags: {},
    seenCutscenes: {},
    collectedNotes: [],
    creaturesSeen: [],
    torchUnlocked: false,
    lastUpdated: Date.now(),
  };
}

export function hasSaveData(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    const raw = window.localStorage.getItem(GAME_SAVE_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Partial<GameSaveData>;
    return parsed?.version === 1 && typeof parsed.day === 'number';
  } catch {
    return false;
  }
}

export function loadSaveData(): GameSaveData | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(GAME_SAVE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GameSaveData>;
    if (!parsed || parsed.version !== 1) return null;
    const fresh = createFreshSaveData();
    const keysSet = new Set<string>(
      Array.isArray(parsed.keysOwned)
        ? parsed.keysOwned.filter((k): k is string => typeof k === 'string')
        : []
    );
    if (parsed.hasSmallKey) keysSet.add('small_brass_key');

    const deliveredMap: Record<string, string[]> =
      parsed.deliveredPartsByHouse && typeof parsed.deliveredPartsByHouse === 'object'
        ? { ...parsed.deliveredPartsByHouse }
        : {};
    // Back-compat migration if old save used 'house2' or 'house3' keys
    if (deliveredMap.house2 && !deliveredMap.house2_garden) {
      deliveredMap.house2_garden = [...deliveredMap.house2];
    }
    if (deliveredMap.house3 && !deliveredMap.house3_store) {
      deliveredMap.house3_store = [...deliveredMap.house3];
    }
    if (deliveredMap.house4 && !deliveredMap.house4_mansion) {
      deliveredMap.house4_mansion = [...deliveredMap.house4];
    }

    return {
      version: 1,
      day: typeof parsed.day === 'number' && parsed.day >= 1 ? Math.floor(parsed.day) : fresh.day,
      houseIndex: typeof parsed.houseIndex === 'number' && parsed.houseIndex >= 0 ? Math.floor(parsed.houseIndex) : 0,
      repairProgress:
        typeof parsed.repairProgress === 'number' && parsed.repairProgress >= 0
          ? Math.floor(parsed.repairProgress)
          : 0,
      totalRepairStages: GAME_CONFIG.hub.totalRepairStages,
      deliveredPartsByHouse: deliveredMap,
      carriedParts: Array.isArray(parsed.carriedParts) ? [...parsed.carriedParts] : [],
      tutorialsShown:
        parsed.tutorialsShown && typeof parsed.tutorialsShown === 'object'
          ? { ...parsed.tutorialsShown }
          : {},
      introSeen: Boolean(parsed.introSeen),
      propStates:
        parsed.propStates && typeof parsed.propStates === 'object' ? { ...parsed.propStates } : {},
      unlockedProps:
        parsed.unlockedProps && typeof parsed.unlockedProps === 'object'
          ? { ...parsed.unlockedProps }
          : {},
      hasSmallKey: Boolean(parsed.hasSmallKey || keysSet.has('small_brass_key')),
      keysOwned: Array.from(keysSet),
      house2PropStates:
        parsed.house2PropStates && typeof parsed.house2PropStates === 'object'
          ? { ...parsed.house2PropStates }
          : {},
      house2UnlockedProps:
        parsed.house2UnlockedProps && typeof parsed.house2UnlockedProps === 'object'
          ? { ...parsed.house2UnlockedProps }
          : {},
      house2BreakerTripped: Boolean(parsed.house2BreakerTripped),
      house2BreakerEventFired: Boolean(parsed.house2BreakerEventFired),
      house3PropStates:
        parsed.house3PropStates && typeof parsed.house3PropStates === 'object'
          ? { ...parsed.house3PropStates }
          : {},
      house3UnlockedProps:
        parsed.house3UnlockedProps && typeof parsed.house3UnlockedProps === 'object'
          ? { ...parsed.house3UnlockedProps }
          : {},
      house3ShutterOpen: Boolean(parsed.house3ShutterOpen),
      house3AtticOpen: Boolean(parsed.house3AtticOpen),
      house3CratePositions:
        parsed.house3CratePositions && typeof parsed.house3CratePositions === 'object'
          ? { ...parsed.house3CratePositions }
          : {},
      house3RadioState:
        parsed.house3RadioState && typeof parsed.house3RadioState === 'object'
          ? { ...parsed.house3RadioState }
          : fresh.house3RadioState,
      house4PropStates:
        parsed.house4PropStates && typeof parsed.house4PropStates === 'object'
          ? { ...parsed.house4PropStates }
          : {},
      house4UnlockedProps:
        parsed.house4UnlockedProps && typeof parsed.house4UnlockedProps === 'object'
          ? { ...parsed.house4UnlockedProps }
          : {},
      house4GateOpen: Boolean(parsed.house4GateOpen),
      house4BookshelfOpen: Boolean(parsed.house4BookshelfOpen),
      house4VaultOpen: Boolean(parsed.house4VaultOpen),
      house4DumbwaiterFloor: parsed.house4DumbwaiterFloor === '2F' ? '2F' : '1F',
      house4SecurityState:
        parsed.house4SecurityState && typeof parsed.house4SecurityState === 'object'
          ? {
              camerasDisabledSec: Number(parsed.house4SecurityState.camerasDisabledSec) || 0,
              lasersDisabledSec: Number(parsed.house4SecurityState.lasersDisabledSec) || 0,
              disabledJunctions:
                parsed.house4SecurityState.disabledJunctions &&
                typeof parsed.house4SecurityState.disabledJunctions === 'object'
                  ? { ...parsed.house4SecurityState.disabledJunctions }
                  : {},
              alarmsTriggered: Number(parsed.house4SecurityState.alarmsTriggered) || 0,
            }
          : fresh.house4SecurityState,
      devUnlockAllHouses: Boolean(parsed.devUnlockAllHouses),
      storyChapterId:
        typeof parsed.storyChapterId === 'string' && parsed.storyChapterId.length > 0
          ? parsed.storyChapterId
          : fresh.storyChapterId,
      storyFlags:
        parsed.storyFlags && typeof parsed.storyFlags === 'object' ? { ...parsed.storyFlags } : {},
      seenCutscenes:
        parsed.seenCutscenes && typeof parsed.seenCutscenes === 'object'
          ? { ...parsed.seenCutscenes }
          : {},
      collectedNotes: Array.isArray(parsed.collectedNotes)
        ? parsed.collectedNotes.filter((n): n is string => typeof n === 'string')
        : [],
      creaturesSeen: Array.isArray(parsed.creaturesSeen)
        ? parsed.creaturesSeen.filter((c): c is string => typeof c === 'string')
        : [],
      torchUnlocked:
        typeof parsed.torchUnlocked === 'boolean' ? parsed.torchUnlocked : Boolean(parsed.introSeen),
      lastUpdated: typeof parsed.lastUpdated === 'number' ? parsed.lastUpdated : Date.now(),
    };
  } catch {
    return null;
  }
}

export function writeSaveData(data: GameSaveData): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    const payload: GameSaveData = {
      ...data,
      version: 1,
      lastUpdated: Date.now(),
    };
    window.localStorage.setItem(GAME_SAVE_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function clearSaveData(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    window.localStorage.removeItem(GAME_SAVE_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

export function loadGlobalSeenCutscenes(): Record<string, boolean> {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const raw = window.localStorage.getItem(CUTSCENE_GALLERY_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (v === true) out[k] = true;
    }
    return out;
  } catch {
    return {};
  }
}

export function markGlobalCutsceneSeen(cutsceneId: string): Record<string, boolean> {
  const seen = loadGlobalSeenCutscenes();
  seen[cutsceneId] = true;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(CUTSCENE_GALLERY_STORAGE_KEY, JSON.stringify(seen));
    }
  } catch {
    // Ignore storage quota or sandbox errors
  }
  return seen;
}
