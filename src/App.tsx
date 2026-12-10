import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Clock,
  Compass,
  Ear,
  Eye,
  Hand,
  KeyRound,
  ListChecks,
  Menu,
  Package,
  Pencil,
  Radar,
  Radio,
  ScrollText,
  ShieldCheck,
  Sparkles,
  Sun,
  Tag,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import {
  AppPhase,
  CameraMode,
  ControllerSettings,
  CrouchMode,
  DEFAULT_SETTINGS,
  HudSnapshot,
  QualityPreset,
  TsukimidaiEngine,
} from './tsukimidai/main';
import {
  CreatureArchetypeId,
  DifficultyLevel,
  GAME_CONFIG,
  HOUSES,
  INDOOR_PLAYER_SCALE,
  TimeOfDayPhase,
  TorchMode,
} from './config/gameConfig';
import { NAMES } from './config/names';
import type { CreatureState } from './systems/creature';
import { hasSaveData, loadGlobalSeenCutscenes } from './systems/saveSystem';
import { NobitaViewPreset } from './tsukimidai/nobitaHouse/nobitaHouseSystem';
import { InteriorEditorSnapshot } from './tsukimidai/nobitaHouse/interiorEditorTypes';
import { EditorSnapshot, MinimapLiveData } from './tsukimidai/editor/types';
import { MarqueeRect } from './tsukimidai/editor/editorController';
import { TsukimidaiMinimap } from './components/TsukimidaiMinimap';
import { CompassBar } from './components/CompassBar';
import { PubgTouchOverlay } from './components/PubgTouchOverlay';
import { SettingsModal } from './components/SettingsModal';
import { StartMenu } from './components/StartMenu';
import { PauseMenu } from './components/PauseMenu';
import { RotatePhoneOverlay } from './components/RotatePhoneOverlay';
import { MapEditorUI } from './components/MapEditorUI';
import { InteriorEditorUI } from './components/InteriorEditorUI';
import { DialogueBox } from './components/DialogueBox';
import { DaySummaryModal } from './components/DaySummaryModal';
import { HidingOverlay } from './components/HidingOverlay';
import { CutsceneOverlay } from './components/CutsceneOverlay';
import { CutsceneGalleryModal } from './components/CutsceneGalleryModal';
import { JournalModal } from './components/JournalModal';
import { LockDialModal } from './components/LockDialModal';
import { SymbolLockModal } from './components/SymbolLockModal';
import { CUTSCENE_LIST } from './story/cutsceneEngine';
import type { CutsceneId } from './story/cutsceneTypes';
import type { StoryTriggerName } from './story/storyManager';
import {
  ALL_LORE_NOTES,
  CREATURE_JOURNAL_ENTRIES,
  HOUSE1_LORE_NOTES,
  HOUSE2_LORE_NOTES,
  HOUSE3_LORE_NOTES,
  HOUSE4_LORE_NOTES,
  STORY_CHAPTERS,
} from './story/loreNotes';

const STORAGE_KEY = 'tsukimidai_controller_settings_v1';

function formatClock(sec: number): string {
  const clamped = Math.max(0, Math.ceil(sec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function isQualityPreset(v: unknown): v is QualityPreset {
  return v === 'low' || v === 'medium' || v === 'high';
}

function isCrouchMode(v: unknown): v is CrouchMode {
  return v === 'toggle' || v === 'hold';
}

function isTorchMode(v: unknown): v is TorchMode {
  return v === 'toggle' || v === 'hold';
}

function clamp01(v: unknown, fallback: number): number {
  return Math.min(1, Math.max(0, typeof v === 'number' ? v : fallback));
}

function loadSavedSettings(): ControllerSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<ControllerSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      quality: isQualityPreset(parsed.quality) ? parsed.quality : DEFAULT_SETTINGS.quality,
      masterVolume: clamp01(parsed.masterVolume, DEFAULT_SETTINGS.masterVolume),
      sfxVolume: clamp01(parsed.sfxVolume, DEFAULT_SETTINGS.sfxVolume),
      ambienceVolume: clamp01(parsed.ambienceVolume, DEFAULT_SETTINGS.ambienceVolume),
      musicVolume: clamp01(parsed.musicVolume, DEFAULT_SETTINGS.musicVolume),
      crouchMode: isCrouchMode(parsed.crouchMode) ? parsed.crouchMode : DEFAULT_SETTINGS.crouchMode,
      torchMode: isTorchMode(parsed.torchMode) ? parsed.torchMode : DEFAULT_SETTINGS.torchMode,
      sensitivity: Math.min(2.5, Math.max(0.2, parsed.sensitivity ?? DEFAULT_SETTINGS.sensitivity)),
      fov: Math.min(
        GAME_CONFIG.camera.fovMax,
        Math.max(GAME_CONFIG.camera.fovMin, parsed.fov ?? DEFAULT_SETTINGS.fov)
      ),
      joystickSize: Math.min(156, Math.max(96, parsed.joystickSize ?? DEFAULT_SETTINGS.joystickSize)),
      headBob: typeof parsed.headBob === 'boolean' ? parsed.headBob : DEFAULT_SETTINGS.headBob,
      invertY: typeof parsed.invertY === 'boolean' ? parsed.invertY : DEFAULT_SETTINGS.invertY,
      haptics: typeof parsed.haptics === 'boolean' ? parsed.haptics : DEFAULT_SETTINGS.haptics,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function detectPortraitPhone(): boolean {
  if (typeof window === 'undefined') return false;
  const isPortrait = window.innerHeight > window.innerWidth;
  if (!isPortrait) return false;
  const isTouchLike =
    window.matchMedia?.('(pointer: coarse)').matches ||
    'ontouchstart' in window ||
    window.innerWidth <= 700;
  return isTouchLike;
}

const INITIAL_HUD: HudSnapshot = {
  appPhase: 'startMenu',
  playTestingFromEditor: false,
  cameraMode: 'firstPerson',
  playerX: GAME_CONFIG.hub.spawnPos.x,
  playerY: 0,
  playerZ: GAME_CONFIG.hub.spawnPos.z,
  playerYaw: 0,
  compassDeg: 180,
  speed: 0,
  isSprinting: false,
  isCrouching: false,
  stamina01: 1,
  flashlightOn: false,
  timeOfDay: 'day',
  isWading: false,
  pointerLocked: false,
  showLabels: false,
  showMinimap: true,
  showRefOverlay: false,
  nearestLandmark: NAMES.hubShrine,
  interactPrompt: null,
  interactTargetLabel: null,
  interactToast: null,
  tutorialToast: null,
  dialogueLines: null,
  switchReport: null,
  layoutAuditReport: null,
  showWalkableGrid: false,
  indoorPlayerScale: INDOOR_PLAYER_SCALE,
  climbTimerRunning: false,
  climbTimerSec: 0,
  climbTimerBestSec: null,
  climbTimerDone: false,
  gameLoop: {
    state: 'MainMenu',
    timeOfDay: 'day',
    day: 1,
    timeRemainingSec: GAME_CONFIG.time.dayLengthSec,
    nightCountdownSec: GAME_CONFIG.time.nightLengthSec,
    nightUrgency01: 0,
    timeSpeed: 1,
    inSafeZone: true,
    houseIndex: 0,
    currentHouse: HOUSES[0],
    carriedCount: 0,
    deliveredForCurrentHouse: 0,
    housePartGoal: HOUSES[0].partCount,
    repairProgress: 0,
    totalRepairStages: GAME_CONFIG.hub.totalRepairStages,
    objectiveText: `Go to ${NAMES.houses.house1}`,
    waypoint: {
      kind: 'house',
      id: HOUSES[0].id,
      label: NAMES.houses.house1,
      x: HOUSES[0].doorPos.x,
      z: HOUSES[0].doorPos.z,
    },
    duskPulse01: 0,
    caughtFlash01: 0,
    screenFade01: 0,
    introActive: false,
    daySummary: null,
    hasSave: hasSaveData(),
  },
  waypointBearingDeg: 145,
  waypointDistanceM: 48,
  nobitaCutaway: false,
  nobitaNight: false,
  nobitaPreview: null,
  insideNobitaHouse: false,
  insideGardenHouse: false,
  insideCornerStore: false,
  insideMansion: false,
  activeHouseId: null,
  house2PowerOut: false,
  compareRefS1: false,
  compareRefH3: false,
  compareRefH4: false,
  radioCarried: false,
  radioOn: false,
  inWalkInFridge: false,
  cameraDetection01: 0,
  securityAlarmSec: 0,
  camerasDisabledSec: 0,
  lasersDisabledSec: 0,
  galleryLockedSec: 0,
  symbolLockOpen: false,
  devSecurityOverlay: false,
  devCamerasDisabled: false,
  devLasersDisabled: false,
  devTestingMode: false,
  fps: 60,
  activeLightCount: 1,
  showNoiseRings: false,
  showInteractables: false,
  noiseMeter01: 0,
  difficulty: GAME_CONFIG.difficulty.defaultLevel,
  showAiDebug: false,
  nearestCreatureState: null,
  creatureDebugLabels: [],
  devSpawnedCount: 0,
  croonerBlur01: 0,
  collectorRedAlert01: 0,
  activeVocalMode: 'none',
  hiding: {
    active: false,
    transitioning: false,
    spotId: null,
    label: '',
    maskKind: 'slats',
    holdingBreath: false,
    breath01: 1,
    breathExhausted: false,
  },
  carry: {
    carrying: false,
    propId: null,
    label: '',
  },
  hasSmallKey: false,
  ownedKeys: [],
  activeSafeLock: null,
  interactHold01: 0,
  interactHoldLabel: null,
  interactableSummary: null,
  audioBuses: {
    master: DEFAULT_SETTINGS.masterVolume,
    sfx: DEFAULT_SETTINGS.sfxVolume,
    ambience: DEFAULT_SETTINGS.ambienceVolume,
    music: DEFAULT_SETTINGS.musicVolume,
    unlocked: false,
    reverbActive: false,
  },
  labels: [],
  cutscene: {
    active: false,
    id: null,
    title: '',
    timeSec: 0,
    durationSec: 0,
    paused: false,
    speed: 1,
    letterbox01: 0,
    fade01: 0,
    fadeColor: '#0d0f14',
    subtitle: null,
    titleCard: null,
    showCameraPath: false,
    galleryMode: false,
  },
  chapterCard: null,
  journal: {
    currentChapterId: 'ch1_last_train',
    unlockedChapters: [STORY_CHAPTERS[0]],
    allChapters: [...STORY_CHAPTERS],
    collectedNotes: [],
    totalNotesCount: ALL_LORE_NOTES.length,
    house1NotesCollected: 0,
    house1NotesTotal: HOUSE1_LORE_NOTES.length,
    house2NotesCollected: 0,
    house2NotesTotal: HOUSE2_LORE_NOTES.length,
    house3NotesCollected: 0,
    house3NotesTotal: HOUSE3_LORE_NOTES.length,
    house4NotesCollected: 0,
    house4NotesTotal: HOUSE4_LORE_NOTES.length,
    wishUnlocked: false,
    wishNote: null,
    collectedNoteIds: [],
    activeObjectives: [],
    creaturesSeen: [],
    allCreatureEntries: [...CREATURE_JOURNAL_ENTRIES],
    creaturesSeenIds: [],
    seenCutscenes: loadGlobalSeenCutscenes(),
    storyFlags: {},
    torchUnlocked: false,
  },
  torchUnlocked: false,
  notesListReport: null,
};

interface WakeLockSentinelLike {
  released?: boolean;
  release: () => Promise<void>;
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<TsukimidaiEngine | null>(null);
  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);
  const appPhaseRef = useRef<AppPhase>('startMenu');

  const [settings, setSettings] = useState<ControllerSettings>(loadSavedSettings);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [editorSnap, setEditorSnap] = useState<EditorSnapshot | null>(null);
  const [interiorEditorSnap, setInteriorEditorSnap] = useState<InteriorEditorSnapshot | null>(null);
  const [marquee, setMarquee] = useState<MarqueeRect | null>(null);
  const [minimapData, setMinimapData] = useState<MinimapLiveData | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [devMenuOpen, setDevMenuOpen] = useState(false);
  const [cutsceneGalleryOpen, setCutsceneGalleryOpen] = useState(false);
  const [journalOpen, setJournalOpen] = useState(false);
  const [devTimelineArmed, setDevTimelineArmed] = useState(false);
  const [showControlHint, setShowControlHint] = useState(true);
  const [isPortraitMobile, setIsPortraitMobile] = useState<boolean>(detectPortraitPhone);

  appPhaseRef.current = hud.appPhase;

  // Auto-hide control hint strip after 10 seconds of active play
  useEffect(() => {
    if (hud.appPhase !== 'playing') return;
    setShowControlHint(true);
    const timer = window.setTimeout(() => {
      setShowControlHint(false);
    }, GAME_CONFIG.hints.autoHideSec * 1000);
    return () => window.clearTimeout(timer);
  }, [hud.appPhase]);

  const requestWakeLock = useCallback(async () => {
    try {
      const nav = navigator as unknown as {
        wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
      };
      if (nav.wakeLock && typeof nav.wakeLock.request === 'function') {
        wakeLockRef.current = await nav.wakeLock.request('screen');
      }
    } catch {
      // Ignore if unsupported or denied
    }
  }, []);

  const enterFullscreenLandscape = useCallback(async () => {
    try {
      const rootEl = document.documentElement as HTMLElement & {
        requestFullscreen?: (opts?: { navigationUI?: 'hide' | 'show' | 'auto' }) => Promise<void>;
      };
      if (!document.fullscreenElement && typeof rootEl.requestFullscreen === 'function') {
        await rootEl.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
      }
    } catch {
      // Ignore fullscreen failure
    }

    try {
      const orient = screen.orientation as unknown as {
        lock?: (orientation: string) => Promise<void>;
      };
      if (orient && typeof orient.lock === 'function') {
        await orient.lock('landscape');
      }
    } catch {
      // Orientation lock not supported or requires fullscreen; portrait overlay handles fallback
    }

    await requestWakeLock();
  }, [requestWakeLock]);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const initial = loadSavedSettings();
    const engine = new TsukimidaiEngine(
      el,
      {
        onHudUpdate: (snap) => setHud(snap),
        onEditorUpdate: (snap) => setEditorSnap(snap),
        onInteriorEditorUpdate: (snap) => setInteriorEditorSnap(snap),
        onMarqueeUpdate: (rect) => setMarquee(rect),
        onMinimapUpdate: (data) => setMinimapData(data),
      },
      initial
    );
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
      if (wakeLockRef.current) {
        wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
    };
  }, []);

  // Re-acquire WakeLock on visibilitychange if playing, and detect portrait orientation
  useEffect(() => {
    const handleOrientationCheck = () => {
      setIsPortraitMobile(detectPortraitPhone());
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && appPhaseRef.current === 'playing') {
        requestWakeLock();
      }
    };

    const blockGesture = (e: Event) => {
      e.preventDefault();
    };

    window.addEventListener('resize', handleOrientationCheck);
    window.addEventListener('orientationchange', handleOrientationCheck);
    document.addEventListener('visibilitychange', handleVisibility);
    document.addEventListener('gesturestart', blockGesture, { passive: false });
    document.addEventListener('gesturechange', blockGesture, { passive: false });
    document.addEventListener('gestureend', blockGesture, { passive: false });

    return () => {
      window.removeEventListener('resize', handleOrientationCheck);
      window.removeEventListener('orientationchange', handleOrientationCheck);
      document.removeEventListener('visibilitychange', handleVisibility);
      document.removeEventListener('gesturestart', blockGesture);
      document.removeEventListener('gesturechange', blockGesture);
      document.removeEventListener('gestureend', blockGesture);
    };
  }, [requestWakeLock]);

  // Portrait block active once user leaves Start Menu; pauses game and auto-resumes on landscape
  const isPortraitBlocked = hud.appPhase !== 'startMenu' && isPortraitMobile;

  useEffect(() => {
    engineRef.current?.setExternalPaused(isPortraitBlocked);
  }, [isPortraitBlocked]);

  // Collapse dev menu whenever leaving playing phase
  useEffect(() => {
    if (hud.appPhase !== 'playing') {
      setDevMenuOpen(false);
    }
  }, [hud.appPhase]);

  // Reset Dev timeline scrubber arming once cutscene ends
  useEffect(() => {
    if (!hud.cutscene.active) {
      setDevTimelineArmed(false);
    }
  }, [hud.cutscene.active]);

  // Shortcut key J to toggle Journal during play or pause
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'KeyJ' && !e.repeat && !hud.cutscene.active && !settingsOpen) {
        if (hud.appPhase === 'playing' || hud.appPhase === 'paused') {
          engineRef.current?.releasePointerLock();
          setJournalOpen((v) => !v);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hud.appPhase, hud.cutscene.active, settingsOpen]);

  const handleSettingsChange = (partial: Partial<ControllerSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...partial };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore quota / private browsing errors
      }
      engineRef.current?.updateSettings(next);
      return next;
    });
  };

  const handleContinueClick = () => {
    setSettingsOpen(false);
    setDevMenuOpen(false);
    void enterFullscreenLandscape();
    engineRef.current?.continueGame();
  };

  const handleNewGameClick = () => {
    setSettingsOpen(false);
    setDevMenuOpen(false);
    void enterFullscreenLandscape();
    engineRef.current?.startNewGame();
  };

  const handleOpenSettings = () => {
    engineRef.current?.releasePointerLock();
    setDevMenuOpen(false);
    setSettingsOpen(true);
  };

  const handleOpenEditor = () => {
    setSettingsOpen(false);
    setDevMenuOpen(false);
    engineRef.current?.enterEditMode();
  };

  const setMode = (mode: CameraMode) => {
    engineRef.current?.setCameraMode(mode);
  };

  const isPlaying = hud.appPhase === 'playing';
  const isPlayableView = hud.cameraMode === 'firstPerson' || hud.cameraMode === 'thirdPerson';

  return (
    <div
      style={{ touchAction: 'none', overscrollBehavior: 'none' }}
      className="relative w-screen h-[100dvh] overflow-hidden bg-[#eaf6ff] font-sans select-none"
    >
      {/* Dedicated Three.js WebGL Mount Container (CSS blur fallback keeps Crooner sonic blur visible on Low quality too) */}
      <div
        ref={mountRef}
        style={
          isPlaying && hud.croonerBlur01 > 0.04
            ? { filter: `blur(${(hud.croonerBlur01 * 2.6).toFixed(2)}px)` }
            : undefined
        }
        className="absolute inset-0 w-full h-full"
      />

      {/* Debug 50% Opacity Reference Image Overlay over Iso Ref Camera (Toggle with Key O) */}
      {isPlaying && hud.showRefOverlay && hud.cameraMode === 'referenceIso' && (
        <img
          src="/assets/aistudio/1796639429992_eef0e1f6.png"
          alt="Tsukimidai Reference Overlay"
          className="pointer-events-none fixed inset-0 z-[8] w-full h-full object-contain opacity-50"
        />
      )}

      {/* START MENU (Continue / New Game + Cutscenes / Settings / Edit Map / Credits) */}
      {hud.appPhase === 'startMenu' && !hud.cutscene.active && (
        <StartMenu
          hasSave={hud.gameLoop.hasSave}
          onContinue={handleContinueClick}
          onNewGame={handleNewGameClick}
          onOpenCutscenes={() => setCutsceneGalleryOpen(true)}
          onOpenSettings={handleOpenSettings}
          onOpenEditor={handleOpenEditor}
        />
      )}

      {/* IN-GAME HUD & CONTROLS (hidden while an in-engine cutscene is active) */}
      {isPlaying && !hud.cutscene.active && (
        <>
          {/* Dusk Screen-Edge Orange Pulse (pointer-events-none) */}
          {hud.gameLoop.duskPulse01 > 0.01 && (
            <div
              style={{
                boxShadow: `inset 0 0 70px 16px rgba(242, 128, 52, ${(
                  hud.gameLoop.duskPulse01 * 0.65
                ).toFixed(2)})`,
              }}
              className="pointer-events-none fixed inset-0 z-[15]"
            />
          )}

          {/* Task 6 Collector Camera / Laser Red Alert Edge Pulse */}
          {hud.collectorRedAlert01 > 0.03 && (
            <div
              style={{
                boxShadow: `inset 0 0 90px 24px rgba(235, 32, 46, ${(
                  hud.collectorRedAlert01 * 0.72
                ).toFixed(2)})`,
                backgroundColor: `rgba(220, 24, 38, ${(hud.collectorRedAlert01 * 0.12).toFixed(3)})`,
              }}
              className="pointer-events-none fixed inset-0 z-[16]"
            />
          )}

          {/* Caught Red Flash & Smooth Screen Transition Fade */}
          {(hud.gameLoop.caughtFlash01 > 0.01 || hud.gameLoop.screenFade01 > 0.01) && (
            <div className="pointer-events-none fixed inset-0 z-[35] flex items-center justify-center">
              {hud.gameLoop.caughtFlash01 > 0.01 && (
                <div
                  style={{ opacity: Math.min(0.85, hud.gameLoop.caughtFlash01) }}
                  className="absolute inset-0 bg-[#9b1b1b] flex items-center justify-center"
                >
                  <div className="text-center px-6 py-3 rounded-xl bg-[#2b2622]/90 border-2 border-[#f2c844] text-[#faf6ec]">
                    <div className="text-2xl sm:text-3xl font-black tracking-[0.2em] text-[#ff6b57] uppercase">
                      CAUGHT
                    </div>
                    <div className="text-xs font-bold mt-1 text-[#faf6ec]/90">
                      Returning to {NAMES.hubShrine}…
                    </div>
                  </div>
                </div>
              )}
              {hud.gameLoop.screenFade01 > 0.01 && (
                <div
                  style={{ opacity: Math.min(1, hud.gameLoop.screenFade01) }}
                  className="absolute inset-0 bg-black"
                />
              )}
            </div>
          )}

          {/* Station Arrival Intro Overlay (Cutscene C1) */}
          {hud.gameLoop.introActive && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => engineRef.current?.dismissIntro()}
              className="fixed inset-x-0 bottom-16 sm:bottom-20 z-[36] flex justify-center px-4 cursor-pointer"
            >
              <div className="max-w-[540px] px-4 py-3 rounded-2xl bg-[#2b2622]/92 border-2 border-[#f2c844] text-[#faf6ec] text-center shadow-[4px_4px_0_rgba(0,0,0,0.45)]">
                <div className="text-[10px] font-black uppercase tracking-[0.2em] text-[#f2c844] mb-1">
                  {NAMES.intro.stationTitle}
                </div>
                <p className="text-xs sm:text-sm font-black tracking-wide leading-relaxed">
                  {NAMES.intro.stationLine}
                </p>
                <p className="text-[10px] font-semibold text-[#faf6ec]/70 mt-1.5">
                  Tap anywhere to continue
                </p>
              </div>
            </div>
          )}

          {/* PUBG-Style Multi-Touch Dynamic Joystick, Right Look Pad & Action Buttons */}
          <PubgTouchOverlay
            joystickSize={settings.joystickSize}
            cameraMode={hud.cameraMode}
            interactPrompt={hud.interactPrompt}
            isCrouching={hud.isCrouching}
            crouchMode={settings.crouchMode}
            flashlightOn={hud.flashlightOn}
            torchMode={settings.torchMode}
            isHiding={hud.hiding.active}
            isCarrying={hud.carry.carrying}
            onJoystickChange={(nx, ny, autoSprint) =>
              engineRef.current?.setJoystickInput(nx, ny, autoSprint)
            }
            onLookDelta={(dx, dy) => engineRef.current?.addTouchLookDelta(dx, dy)}
            onDesktopDragDelta={(dx, dy) => engineRef.current?.handleDesktopDragDelta(dx, dy)}
            onWheelDelta={(deltaY) => engineRef.current?.handleWheelDelta(deltaY)}
            onJump={() => engineRef.current?.triggerJump()}
            onCrouchChange={(held) => engineRef.current?.setCrouchInput(held)}
            onFlashlightChange={(pressed) => engineRef.current?.handleFlashlightInput(pressed)}
            onInteract={() => engineRef.current?.triggerInteract()}
            onInteractHoldStart={() => engineRef.current?.beginInteractHold()}
            onInteractHoldEnd={() => engineRef.current?.endInteractHold()}
            onDropCarried={() => engineRef.current?.dropCarried(false)}
            onThrowCarried={() => engineRef.current?.dropCarried(true)}
            onToggleFpTp={() => engineRef.current?.toggleFpTp()}
            onToggleMap={() => engineRef.current?.toggleMinimap()}
            onDesktopCanvasClick={() => {
              if (
                !settingsOpen &&
                !devMenuOpen &&
                !isPortraitBlocked &&
                !hud.dialogueLines &&
                !hud.activeSafeLock &&
                !hud.symbolLockOpen &&
                !hud.gameLoop.daySummary
              ) {
                engineRef.current?.requestPointerLock();
              }
            }}
          />

          {/* Hiding Spot Mask & Breath Overlay (Closets, Curtains, Under Furniture, Bathtub) */}
          {hud.hiding.active && (
            <HidingOverlay
              hiding={hud.hiding}
              onHoldBreathStart={() => engineRef.current?.setHoldingBreath(true)}
              onHoldBreathEnd={() => engineRef.current?.setHoldingBreath(false)}
              onExitHide={() => engineRef.current?.exitHiding()}
            />
          )}

          {/* Subtle Center Reticle in FP / TP (grows softly when targeting an interactable) */}
          {isPlayableView && !hud.hiding.active && (
            <div className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center">
              <div
                className={`w-1.5 h-1.5 rounded-full border border-[#2b2622] transition-all duration-150 ${
                  hud.interactTargetLabel
                    ? 'bg-[#f2c844] scale-[1.8] shadow-[0_0_6px_rgba(242,200,68,0.85)]'
                    : 'bg-[#faf6ec]/85'
                }`}
              />
            </div>
          )}

          {/* Clean Bottom-Center Interaction Prompt with Hand Icon + Carried Item + Slim Stamina Indicator */}
          {isPlayableView && !hud.nobitaPreview && !hud.hiding.active && (
            <div
              style={{ bottom: 'max(18px, env(safe-area-inset-bottom))' }}
              className="pointer-events-none fixed left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-2"
            >
              {hud.carry.carrying && (
                <div className="flex items-center gap-2 px-3 py-1 rounded-lg bg-[#2b2622]/92 border border-[#f2c844] text-[#faf6ec] text-[11px] font-bold shadow-md">
                  <span>Carrying: {hud.carry.label}</span>
                  <span className="text-[#f2c844] font-mono text-[10px]">E Drop · Q Throw</span>
                </div>
              )}

              {!hud.carry.carrying && hud.interactTargetLabel && (
                <div className="flex flex-col items-center gap-1">
                  <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#faf6ec]/95 border-2 border-[#2b2622] text-[#2b2622] text-xs font-black shadow-[3px_3px_0_#2b2622]">
                    <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-[#f2c844] border border-[#2b2622]">
                      <Hand className="w-3.5 h-3.5" />
                    </span>
                    <span>{hud.interactTargetLabel}</span>
                    <kbd className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-[#2b2622] text-[#f2c844] font-mono text-[10px]">
                      E
                    </kbd>
                  </div>
                  {hud.interactHold01 > 0 && (
                    <div className="w-44 h-2 rounded-full bg-[#2b2622]/90 border border-[#f2c844] overflow-hidden shadow-md">
                      <div
                        style={{ width: `${Math.round(hud.interactHold01 * 100)}%` }}
                        className="h-full bg-[#f2c844] transition-[width] duration-75"
                      />
                    </div>
                  )}
                </div>
              )}

              {hud.stamina01 < 0.99 && (
                <div className="w-28 h-1.5 rounded-full bg-[#2b2622]/70 border border-[#faf6ec]/50 overflow-hidden">
                  <div
                    style={{ width: `${Math.round(hud.stamina01 * 100)}%` }}
                    className={`h-full transition-[width] duration-75 ${
                      hud.stamina01 < 0.25 ? 'bg-[#e05d4e]' : 'bg-[#f2c844]'
                    }`}
                  />
                </div>
              )}
            </div>
          )}

          {/* Floating 3D-Projected Creature AI Debug State Labels */}
          {hud.showAiDebug && hud.creatureDebugLabels.length > 0 && (
            <div className="pointer-events-none absolute inset-0 z-15 overflow-hidden">
              {hud.creatureDebugLabels.map((c) =>
                c.visible ? (
                  <div
                    key={c.id}
                    style={{
                      transform: `translate3d(${c.x}px, ${c.y}px, 0) translate(-50%, -100%)`,
                    }}
                    className="absolute top-0 left-0 flex flex-col gap-0.5 px-2 py-1 rounded-md bg-[#1e1b18]/92 border-2 border-[#f2c844] text-[#faf6ec] text-[10px] font-mono font-black shadow-[2px_2px_0_rgba(0,0,0,0.45)] whitespace-nowrap"
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`px-1 rounded text-[9px] uppercase ${
                          c.state === 'Chasing'
                            ? 'bg-[#ef4444] text-white'
                            : c.state === 'Searching' || c.state === 'Investigating'
                              ? 'bg-[#f97316] text-[#1e1b18]'
                              : c.state === 'Suspicious'
                                ? 'bg-[#facc15] text-[#1e1b18]'
                                : 'bg-[#4ade80] text-[#1e1b18]'
                        }`}
                      >
                        {c.state}
                      </span>
                      <span>{c.label}</span>
                      {c.alertPct > 0 && <span className="text-[#f2c844]">{c.alertPct}%</span>}
                      {c.canSeePlayer && <span className="text-[#ff6b57]">LOS</span>}
                    </div>
                    <div className="text-[9px] font-semibold text-[#d9d2c3]">
                      {c.statusNote || c.behaviorLabel} · Eye {Math.round(c.visionConeDeg)}°/{c.visionRangeM.toFixed(0)}m · Ear x{c.hearingMult.toFixed(1)}
                    </div>
                  </div>
                ) : null
              )}
            </div>
          )}

          {/* Floating 3D-Projected Landmark Debug Labels (Toggle with L) */}
          {hud.showLabels && (
            <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
              {hud.labels.map((lbl) =>
                lbl.visible ? (
                  <div
                    key={lbl.id}
                    style={{
                      transform: `translate3d(${lbl.x}px, ${lbl.y}px, 0) translate(-50%, -100%)`,
                    }}
                    className="absolute top-0 left-0 flex items-center gap-1.5 px-2 py-0.5 bg-[#faf6ec] border-2 border-[#2b2622] rounded-md shadow-[2px_2px_0_#2b2622] whitespace-nowrap"
                  >
                    {lbl.keyNum > 0 && (
                      <span
                        style={{ backgroundColor: lbl.color }}
                        className="inline-flex items-center justify-center w-4 h-4 rounded text-[10px] font-extrabold text-white font-mono"
                      >
                        {lbl.keyNum}
                      </span>
                    )}
                    <span className="text-[11px] font-extrabold tracking-tight text-[#2b2622] uppercase">
                      {lbl.name}
                    </span>
                  </div>
                ) : null
              )}
            </div>
          )}

          {/* Top-Center On-Screen Compass + Core Loop Clock / Objective / Parts Strip + Toast */}
          <div
            style={{ top: 'max(8px, env(safe-area-inset-top))' }}
            className="pointer-events-none fixed left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1"
          >
            <CompassBar
              headingDeg={hud.compassDeg}
              nearestLandmark={hud.nearestLandmark}
              isWading={hud.isWading}
              waypoint={{
                bearingDeg: hud.waypointBearingDeg,
                distanceM: hud.waypointDistanceM,
                kind: hud.gameLoop.waypoint.kind,
                label: hud.gameLoop.waypoint.label,
              }}
            />

            {/* Compact Landscape Core Loop Bar: Clock/Phase · Objective · Parts · Repair */}
            <div className="flex flex-wrap items-center justify-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#2b2622]/84 border border-[#faf6ec]/45 text-[10px] font-bold text-[#faf6ec] shadow-[2px_2px_0_rgba(0,0,0,0.3)]">
              <span
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-mono font-black ${
                  hud.gameLoop.state === 'Night'
                    ? 'bg-[#c9382b] text-white animate-pulse'
                    : hud.gameLoop.state === 'Dusk'
                      ? 'bg-[#e8843c] text-[#2b2622]'
                      : 'bg-[#f2c844] text-[#2b2622]'
                }`}
              >
                <Clock className="w-2.5 h-2.5" />
                <span>
                  D{hud.gameLoop.day} ·{' '}
                  {hud.gameLoop.state === 'Night'
                    ? `NIGHT ${formatClock(hud.gameLoop.nightCountdownSec)}`
                    : `${hud.gameLoop.state === 'Dusk' ? 'DUSK' : 'DAY'} ${formatClock(
                        hud.gameLoop.timeRemainingSec
                      )}`}
                </span>
              </span>

              <span className="max-w-[165px] sm:max-w-[230px] truncate text-[#faf6ec] font-extrabold">
                {hud.gameLoop.objectiveText}
              </span>

              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#faf6ec]/15 text-[#7de6ff] font-mono">
                <Package className="w-2.5 h-2.5" />
                <span>
                  Parts{' '}
                  {hud.gameLoop.deliveredForCurrentHouse + hud.gameLoop.carriedCount}/
                  {hud.gameLoop.housePartGoal}
                </span>
              </span>

              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#faf6ec]/15 text-[#88f0ad] font-mono">
                <span>
                  Repair {hud.gameLoop.repairProgress}/{hud.gameLoop.totalRepairStages}
                </span>
              </span>

              {hud.insideGardenHouse && hud.house2PowerOut && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#c9382b]/90 border border-[#ff8d7a] text-[#fff4f0] font-mono animate-pulse">
                  <Zap className="w-2.5 h-2.5" />
                  <span>POWER OUT</span>
                </span>
              )}

              {hud.insideCornerStore && hud.radioCarried && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#2b5876]/90 border border-[#7de6ff] text-[#eef9ff] font-mono">
                  <Radio className="w-2.5 h-2.5" />
                  <span>RADIO {hud.radioOn ? 'ON' : 'OFF'} · [R] · [Q] Toss</span>
                </span>
              )}

              {hud.insideCornerStore && hud.inWalkInFridge && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#38bdf8]/35 border border-[#bae6fd] text-[#e0f2fe] font-mono">
                  <span>CHILL BREATH</span>
                </span>
              )}

              {hud.insideMansion && hud.camerasDisabledSec > 0 && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#2d7a46]/90 border border-[#88f0ad] text-[#eefcf2] font-mono">
                  <span>CAMS OFF {Math.ceil(hud.camerasDisabledSec)}s</span>
                </span>
              )}

              {hud.insideMansion && hud.lasersDisabledSec > 0 && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#2d7a46]/90 border border-[#88f0ad] text-[#eefcf2] font-mono">
                  <span>LASERS OFF {Math.ceil(hud.lasersDisabledSec)}s</span>
                </span>
              )}

              {hud.insideMansion && hud.galleryLockedSec > 0 && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#7f1d1d]/92 border border-[#fca5a5] text-[#fef2f2] font-mono animate-pulse">
                  <span>GALLERY LOCKED {Math.ceil(hud.galleryLockedSec)}s</span>
                </span>
              )}

              {hud.insideMansion && hud.securityAlarmSec > 0 && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#dc2626]/95 border border-[#fecaca] text-white font-mono animate-pulse">
                  <span>ALARM {Math.ceil(hud.securityAlarmSec)}s</span>
                </span>
              )}

              {(() => {
                const keyList = new Set<string>(hud.ownedKeys);
                if (hud.hasSmallKey) keyList.add('small_brass_key');
                return Array.from(keyList).map((kid) => {
                  const keyName =
                    NAMES.keys[kid as keyof typeof NAMES.keys] ?? kid;
                  return (
                    <span
                      key={kid}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#f2c844]/25 border border-[#f2c844]/60 text-[#ffe27a] font-mono"
                    >
                      <KeyRound className="w-2.5 h-2.5" />
                      <span>{keyName}</span>
                    </span>
                  );
                });
              })()}

              {/* Compact Ear-Icon Noise Meter (fills vertically with current player loudness) */}
              <span
                title={`Noise level: ${Math.round(hud.noiseMeter01 * 100)}%`}
                aria-label="Noise Meter"
                className="relative inline-flex items-center justify-center w-5 h-5 rounded-full bg-[#1a1714] border border-[#faf6ec]/55 overflow-hidden shrink-0"
              >
                <span
                  style={{ height: `${Math.round(hud.noiseMeter01 * 100)}%` }}
                  className={`absolute inset-x-0 bottom-0 transition-[height] duration-75 ${
                    hud.noiseMeter01 >= 0.72
                      ? 'bg-[#ef4444]'
                      : hud.noiseMeter01 >= 0.38
                        ? 'bg-[#f59e0b]'
                        : 'bg-[#88f0ad]'
                  }`}
                />
                <Ear className="relative z-10 w-3 h-3 text-[#faf6ec] drop-shadow-[0_1px_1px_rgba(0,0,0,0.85)]" />
              </span>
            </div>

            {/* House 4 Security Camera Detection Progress Bar */}
            {hud.insideMansion && hud.cameraDetection01 > 0.02 && (
              <div className="flex items-center gap-2 px-2.5 py-1 rounded-md bg-[#1a1414]/92 border border-[#f87171] shadow-[2px_2px_0_rgba(0,0,0,0.4)]">
                <span className="text-[10px] font-mono font-black uppercase tracking-wider text-[#fca5a5]">
                  CAM LOCK {Math.round(hud.cameraDetection01 * 100)}%
                </span>
                <div className="w-28 h-2 rounded-full bg-[#3a1f1f] overflow-hidden border border-[#f87171]/60">
                  <div
                    style={{ width: `${Math.round(hud.cameraDetection01 * 100)}%` }}
                    className={`h-full transition-[width] duration-75 ${
                      hud.cameraDetection01 >= 0.72 ? 'bg-[#ef4444]' : 'bg-[#f59e0b]'
                    }`}
                  />
                </div>
              </div>
            )}

            {/* Live Hill Climb Timer pill when climbing Urayama */}
            {(hud.climbTimerRunning || hud.climbTimerDone) &&
              !hud.insideNobitaHouse &&
              !hud.insideGardenHouse &&
              !hud.insideCornerStore &&
              !hud.insideMansion && (
                <div className="px-2.5 py-0.5 rounded-md bg-[#2b2622]/88 border border-[#5aa86e] text-[#88f0ad] font-mono text-[10px] font-black shadow-[2px_2px_0_rgba(0,0,0,0.3)]">
                  HILL CLIMB {formatClock(hud.climbTimerSec)} · ALT {Math.round(hud.playerY)}m
                  {hud.climbTimerDone ? ' · SUMMIT!' : ''}
                </div>
              )}

            {hud.interactToast && (
              <div className="max-w-[280px] sm:max-w-[380px] px-3 py-1 rounded-lg bg-[#faf6ec] border-2 border-[#2b2622] text-[#2b2622] text-xs font-bold text-center shadow-[3px_3px_0_#2b2622]">
                {hud.interactToast}
              </div>
            )}
          </div>

          {/* Top-Left Collapsed HUD: ONE small Menu button + small Dev dropdown + optional Return to Editor */}
          <div
            onPointerDown={(e) => e.stopPropagation()}
            style={{
              top: 'max(10px, env(safe-area-inset-top))',
              left: 'max(10px, env(safe-area-inset-left))',
            }}
            className="fixed z-20 flex flex-col items-start gap-1.5"
          >
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setDevMenuOpen(false);
                  engineRef.current?.pauseGame();
                }}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#faf6ec]/95 hover:bg-[#efe8d8] border-2 border-[#2b2622] text-[#2b2622] text-xs font-black shadow-[2px_2px_0_#2b2622] cursor-pointer active:translate-y-0.5"
                title="Pause Menu (Esc)"
                aria-label="Open Pause Menu"
              >
                <Menu className="w-4 h-4" />
                <span>Menu</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  engineRef.current?.releasePointerLock();
                  setDevMenuOpen((v) => !v);
                }}
                className={`flex items-center gap-1 px-2 py-1.5 rounded-lg border-2 border-[#2b2622] text-xs font-black shadow-[2px_2px_0_#2b2622] cursor-pointer active:translate-y-0.5 ${
                  devMenuOpen
                    ? 'bg-[#2b2622] text-[#f2c844]'
                    : 'bg-[#faf6ec]/92 hover:bg-[#efe8d8] text-[#2b2622]'
                }`}
                title="Dev & Camera Tools"
                aria-label="Toggle Dev Menu"
              >
                <Wrench className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Dev</span>
                <ChevronDown className="w-3 h-3" />
              </button>

              {hud.devTestingMode && (
                <button
                  type="button"
                  onClick={() => engineRef.current?.toggleDevTestingMode()}
                  className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[#2a9d63] hover:bg-[#238654] border-2 border-[#2b2622] text-white text-[11px] font-black shadow-[2px_2px_0_#2b2622] cursor-pointer active:translate-y-0.5"
                  title="Dev Testing Mode active: Invincible & all monsters sleeping (click to disable)"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>TEST MODE</span>
                </button>
              )}

              {hud.insideNobitaHouse && (
                <button
                  type="button"
                  onClick={() => {
                    setDevMenuOpen(false);
                    engineRef.current?.enterInteriorEditMode();
                  }}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#f2c844] hover:bg-[#f7d35d] border-2 border-[#2b2622] text-[#2b2622] text-xs font-black shadow-[2px_2px_0_#2b2622] cursor-pointer active:translate-y-0.5"
                  title="Edit Furniture, Walls, Rooms & Stairs"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit Interior</span>
                </button>
              )}

              {hud.playTestingFromEditor && !hud.insideNobitaHouse && (
                <button
                  type="button"
                  onClick={() => engineRef.current?.returnToEditorFromPlayTest()}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#4a6fa5] hover:bg-[#587fb8] border-2 border-[#2b2622] text-white text-xs font-black shadow-[2px_2px_0_#2b2622] cursor-pointer active:translate-y-0.5"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Return to Editor</span>
                </button>
              )}
            </div>

            {/* Compact Dev Dropdown (Telemetry + Debug Toggles + Camera + House + Editor) */}
            {devMenuOpen && (
              <div className="w-[212px] max-h-[76dvh] overflow-y-auto rounded-xl bg-[#faf6ec] border-2 border-[#2b2622] shadow-[3px_3px_0_#2b2622] p-1.5 flex flex-col gap-1 text-xs font-bold text-[#2b2622]">
                {/* Dev Panel Telemetry */}
                <div className="p-2 rounded-lg bg-[#2b2622] text-[#faf6ec] font-mono text-[10px] space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[#f2c844] font-bold">FPS: {hud.fps}</span>
                    <span className="uppercase px-1.5 py-0.2 rounded bg-[#faf6ec]/15">
                      {hud.insideMansion
                        ? 'House 4'
                        : hud.insideCornerStore
                          ? 'House 3'
                          : hud.insideGardenHouse
                            ? 'House 2'
                            : hud.insideNobitaHouse
                              ? 'House 1'
                              : 'Outdoor'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[#d7d0c3]">
                    <span>Lights: {hud.activeLightCount}</span>
                    <span>
                      Audio: {hud.audioBuses.unlocked ? 'ON' : 'WAIT'}
                      {hud.audioBuses.reverbActive ? ' · REV' : ''}
                    </span>
                  </div>
                  <div className="text-[9px] text-[#b9b0a1] flex justify-between">
                    <span>M:{Math.round(hud.audioBuses.master * 100)}</span>
                    <span>S:{Math.round(hud.audioBuses.sfx * 100)}</span>
                    <span>A:{Math.round(hud.audioBuses.ambience * 100)}</span>
                    <span>Mu:{Math.round(hud.audioBuses.music * 100)}</span>
                  </div>
                </div>

                {/* Dev Testing Mode Toggle (God Mode + Monsters Asleep) */}
                <button
                  type="button"
                  onClick={() => engineRef.current?.toggleDevTestingMode()}
                  className={`w-full flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-lg border-2 border-[#2b2622] text-[10.5px] font-black cursor-pointer transition-colors ${
                    hud.devTestingMode
                      ? 'bg-[#2a9d63] text-white shadow-[inset_0_-2px_0_rgba(0,0,0,0.2)]'
                      : 'bg-[#e7f5ed] hover:bg-[#d5ecdf] text-[#1d5e3c]'
                  }`}
                  title="Invincible player & keeps all monsters permanently asleep"
                >
                  <span className="flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>Dev Testing Mode</span>
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] uppercase ${
                      hud.devTestingMode
                        ? 'bg-white/20 text-white'
                        : 'bg-[#2b2622]/12 text-[#2b2622]'
                    }`}
                  >
                    {hud.devTestingMode ? 'ON' : 'OFF'}
                  </span>
                </button>

                {/* Dev Visualizers: Noise Rings & Interactables */}
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => engineRef.current?.toggleNoiseRings()}
                    className={`flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-lg border border-[#2b2622]/25 text-[10px] font-black cursor-pointer ${
                      hud.showNoiseRings
                        ? 'bg-[#e05d4e] text-white'
                        : 'bg-[#efe8d8] hover:bg-[#e5dbc5]'
                    }`}
                  >
                    <Radio className="w-3 h-3" />
                    <span>Noise Rings</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.toggleShowInteractables()}
                    className={`flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-lg border border-[#2b2622]/25 text-[10px] font-black cursor-pointer ${
                      hud.showInteractables
                        ? 'bg-[#4a6fa5] text-white'
                        : 'bg-[#efe8d8] hover:bg-[#e5dbc5]'
                    }`}
                  >
                    <Hand className="w-3 h-3" />
                    <span>Highlight</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.listInteractables()}
                    className="flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-lg bg-[#d8e8f8] hover:bg-[#c5ddf5] border border-[#2b2622]/25 text-[10px] font-black cursor-pointer"
                  >
                    <ListChecks className="w-3 h-3" />
                    <span>List Props</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.knockEverything()}
                    className="flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-lg bg-[#f5c89b] hover:bg-[#edb57e] border border-[#2b2622]/25 text-[10px] font-black cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Knock All</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.toggleAiDebug()}
                    className={`col-span-2 flex items-center justify-center gap-1.5 px-1.5 py-1.5 rounded-lg border border-[#2b2622]/25 text-[10px] font-black cursor-pointer ${
                      hud.showAiDebug
                        ? 'bg-[#d94438] text-white'
                        : 'bg-[#efe8d8] hover:bg-[#e5dbc5]'
                    }`}
                  >
                    <Radar className="w-3 h-3" />
                    <span>Show Senses (Cone / Hear / Path)</span>
                  </button>
                </div>

                {/* Task 6: Creature Archetypes Spawner & Force State */}
                <div className="my-0.5 border-t border-[#2b2622]/15" />
                <div className="flex items-center justify-between px-1 text-[10px] font-black uppercase tracking-wider text-[#6e5c47]">
                  <span>Archetypes (Spawn)</span>
                  {hud.devSpawnedCount > 0 && (
                    <button
                      type="button"
                      onClick={() => engineRef.current?.devClearSpawnedCreatures()}
                      className="px-1.5 py-0.5 rounded bg-[#e8a39b] hover:bg-[#df8b81] text-[#2b2622] text-[9px] font-black cursor-pointer"
                    >
                      Clear ({hud.devSpawnedCount})
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {(
                    [
                      { id: 'hostess', label: NAMES.archetypes.hostess, bg: 'bg-[#f7d8e6] hover:bg-[#f1c4d8]' },
                      { id: 'crooner', label: NAMES.archetypes.crooner, bg: 'bg-[#fce1a8] hover:bg-[#f7d288]' },
                      { id: 'collector', label: `${NAMES.archetypes.collector} +Cam`, bg: 'bg-[#e3d4f8] hover:bg-[#d3bdf3]' },
                      { id: 'perfectionist', label: NAMES.archetypes.perfectionist, bg: 'bg-[#cde6fa] hover:bg-[#b5daf7]' },
                      { id: 'finale_pair', label: NAMES.archetypes.finale_pair, bg: 'bg-[#f5c89b] hover:bg-[#efb57d]' },
                      { id: 'finale_boss', label: NAMES.archetypes.finale_boss, bg: 'bg-[#d8d3c8] hover:bg-[#c9c2b4]' },
                    ] as Array<{ id: CreatureArchetypeId | 'finale_pair'; label: string; bg: string }>
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => engineRef.current?.devSpawnArchetype(item.id)}
                      className={`py-1 px-1.5 rounded-md border border-[#2b2622]/25 text-[9.5px] font-black truncate cursor-pointer ${item.bg}`}
                      title={`Spawn ${item.label}`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                <div className="px-1 text-[9.5px] font-black uppercase tracking-wider text-[#6e5c47]">
                  Force Creature State
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { s: 'Sleeping', lbl: 'Sleep' },
                      { s: 'Suspicious', lbl: 'Susp' },
                      { s: 'Investigating', lbl: 'Inv' },
                      { s: 'Chasing', lbl: 'Chase' },
                      { s: 'Searching', lbl: 'Search' },
                      { s: 'Returning', lbl: 'Return' },
                    ] as Array<{ s: CreatureState; lbl: string }>
                  ).map(({ s, lbl }) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => engineRef.current?.devForceCreatureState(s)}
                      className="py-1 rounded-md bg-[#efe8d8] hover:bg-[#e5dbc5] border border-[#2b2622]/25 text-[9.5px] font-black cursor-pointer"
                    >
                      {lbl}
                    </button>
                  ))}
                </div>

                {/* Difficulty Preset (Hearing, Speeds, Vision, Search Time) */}
                <div className="grid grid-cols-3 gap-1">
                  {(['easy', 'normal', 'hard'] as DifficultyLevel[]).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => engineRef.current?.setDifficulty(lvl)}
                      className={`py-1 rounded-md border border-[#2b2622]/25 text-[10px] font-black capitalize cursor-pointer ${
                        hud.difficulty === lvl
                          ? 'bg-[#2b2622] text-[#f2c844]'
                          : 'bg-[#efe8d8] hover:bg-[#e5dbc5]'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>

                {/* Time of Day Preview: Day / Dusk / Night */}
                <div className="grid grid-cols-3 gap-1">
                  {(['day', 'dusk', 'night'] as TimeOfDayPhase[]).map((phase) => (
                    <button
                      key={phase}
                      type="button"
                      onClick={() => engineRef.current?.setTimeOfDay(phase)}
                      className={`flex items-center justify-center gap-0.5 py-1 rounded-md border border-[#2b2622]/25 text-[10px] font-black capitalize cursor-pointer ${
                        hud.timeOfDay === phase
                          ? 'bg-[#2b2622] text-[#f2c844]'
                          : 'bg-[#efe8d8] hover:bg-[#e5dbc5]'
                      }`}
                    >
                      {phase === 'day' && <Sun className="w-2.5 h-2.5" />}
                      <span>{phase}</span>
                    </button>
                  ))}
                </div>

                {/* Task 2 Core Loop Dev Controls */}
                <div className="my-0.5 border-t border-[#2b2622]/15" />
                <div className="px-1 text-[10px] font-black uppercase tracking-wider text-[#6e5c47]">
                  Loop &amp; Time Speed
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {([1, 5, 20] as const).map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      onClick={() => engineRef.current?.setTimeSpeed(sp)}
                      className={`py-1 rounded-md border border-[#2b2622]/25 text-[10px] font-mono font-black cursor-pointer ${
                        hud.gameLoop.timeSpeed === sp
                          ? 'bg-[#2b2622] text-[#f2c844]'
                          : 'bg-[#efe8d8] hover:bg-[#e5dbc5]'
                      }`}
                    >
                      x{sp}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => engineRef.current?.skipToDusk()}
                    className="py-1 px-1.5 rounded-md bg-[#f5c89b] hover:bg-[#f2b880] border border-[#2b2622]/30 text-[10px] font-black cursor-pointer"
                  >
                    Skip to Dusk
                  </button>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.skipToNight()}
                    className="py-1 px-1.5 rounded-md bg-[#3c4d75] hover:bg-[#495d8c] text-white border border-[#2b2622]/30 text-[10px] font-black cursor-pointer"
                  >
                    Skip to Night
                  </button>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.teleportToHub()}
                    className="py-1 px-1.5 rounded-md bg-[#b6e6c4] hover:bg-[#9eddb1] border border-[#2b2622]/30 text-[10px] font-black cursor-pointer"
                  >
                    Teleport Hub
                  </button>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.devGivePart()}
                    className="py-1 px-1.5 rounded-md bg-[#bae6f5] hover:bg-[#a1dbf0] border border-[#2b2622]/30 text-[10px] font-black cursor-pointer"
                  >
                    Give Part
                  </button>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.validateSwitches()}
                    className="py-1 px-1.5 rounded-md bg-[#f2c844] hover:bg-[#f7d35d] border border-[#2b2622]/30 text-[10px] font-black cursor-pointer"
                  >
                    Validate Switches
                  </button>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.resetSave()}
                    className="py-1 px-1.5 rounded-md bg-[#e8a39b] hover:bg-[#e08b81] border border-[#2b2622]/30 text-[10px] font-black cursor-pointer"
                  >
                    Reset Save
                  </button>
                </div>

                {/* Task 2B Dev Controls: Indoor Scale Slider, NavGrid Overlay, Layout Audit & Hill Climb Timer */}
                <div className="my-0.5 border-t border-[#2b2622]/15" />
                <div className="px-1 text-[10px] font-black uppercase tracking-wider text-[#6e5c47]">
                  Scale, Nav &amp; Hill
                </div>
                <div className="px-1.5 py-1 rounded-lg bg-[#efe8d8] border border-[#2b2622]/20">
                  <div className="flex items-center justify-between text-[10px] font-mono font-black">
                    <span>Indoor Scale</span>
                    <span>{hud.indoorPlayerScale.toFixed(2)}x</span>
                  </div>
                  <input
                    type="range"
                    min={GAME_CONFIG.player.indoorScaleMin}
                    max={GAME_CONFIG.player.indoorScaleMax}
                    step={0.01}
                    value={hud.indoorPlayerScale}
                    onChange={(e) =>
                      engineRef.current?.setIndoorPlayerScale(parseFloat(e.target.value))
                    }
                    className="w-full accent-[#2b2622] cursor-pointer"
                  />
                </div>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => engineRef.current?.toggleWalkableGrid()}
                    className={`py-1 px-1.5 rounded-md border border-[#2b2622]/30 text-[10px] font-black cursor-pointer ${
                      hud.showWalkableGrid
                        ? 'bg-[#5aa86e] text-white'
                        : 'bg-[#efe8d8] hover:bg-[#e5dbc5]'
                    }`}
                  >
                    Show walkable grid
                  </button>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.runLayoutAudit()}
                    className="py-1 px-1.5 rounded-md bg-[#f2c844] hover:bg-[#f7d35d] border border-[#2b2622]/30 text-[10px] font-black cursor-pointer"
                  >
                    Audit layout
                  </button>
                </div>
                <div className="px-1.5 py-1 rounded-lg bg-[#efe8d8] border border-[#2b2622]/20 flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[10px] font-mono font-black">
                    <span>Hill Climb Timer</span>
                    <span>
                      {formatClock(hud.climbTimerSec)} · {Math.round(hud.playerY)}m
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setDevMenuOpen(false);
                        engineRef.current?.startClimbTimerFromFoot();
                      }}
                      className="py-1 px-1 rounded bg-[#5aa86e] hover:bg-[#4c9660] text-white text-[10px] font-black cursor-pointer"
                    >
                      Start at Foot
                    </button>
                    <button
                      type="button"
                      onClick={() => engineRef.current?.resetClimbTimer()}
                      className="py-1 px-1 rounded bg-[#faf6ec] hover:bg-[#e5dbc5] border border-[#2b2622]/25 text-[10px] font-black cursor-pointer"
                    >
                      Reset
                    </button>
                  </div>
                  {hud.climbTimerBestSec !== null && (
                    <div className="text-[9px] font-mono text-[#526e4e]">
                      Best Summit: {formatClock(hud.climbTimerBestSec)}
                    </div>
                  )}
                </div>

                {/* Task 4 Dev Controls: Story Cutscenes, Timeline Scrubber, Force Triggers & Notes List */}
                <div className="my-0.5 border-t border-[#2b2622]/15" />
                <div className="px-1 text-[10px] font-black uppercase tracking-wider text-[#6e5c47]">
                  Story &amp; Cutscenes
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {CUTSCENE_LIST.filter((c) => !c.isStub).map((cs) => (
                    <button
                      key={cs.id}
                      type="button"
                      onClick={() => {
                        setDevTimelineArmed(true);
                        setDevMenuOpen(false);
                        engineRef.current?.playCutscene(cs.id as CutsceneId, false);
                      }}
                      className="py-1 rounded-md bg-[#2b2622] hover:bg-[#3f3832] text-[#f2c844] text-[10px] font-mono font-black cursor-pointer"
                      title={`Play ${cs.id}: ${cs.title}`}
                    >
                      {cs.id}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {(
                    [
                      ['onEnterZone', 'Trig: Hill C2'],
                      ['onHouseEntered', 'Trig: H1 C3'],
                      ['onCreatureSeen', 'Trig: Smile C4'],
                      ['onNightStart', 'Trig: Night'],
                    ] as Array<[StoryTriggerName, string]>
                  ).map(([trig, label]) => (
                    <button
                      key={trig}
                      type="button"
                      onClick={() => {
                        if (trig === 'onEnterZone' || trig === 'onHouseEntered' || trig === 'onCreatureSeen') {
                          setDevTimelineArmed(true);
                          setDevMenuOpen(false);
                        }
                        engineRef.current?.forceStoryTrigger(trig);
                      }}
                      className="py-1 px-1 rounded-md bg-[#efe8d8] hover:bg-[#e5dbc5] border border-[#2b2622]/25 text-[9.5px] font-black cursor-pointer"
                    >
                      {label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => engineRef.current?.listAllNotes()}
                    className="flex items-center justify-center gap-1 py-1 px-1 rounded-md bg-[#f2e2b8] hover:bg-[#ebd49a] border border-[#2b2622]/30 text-[10px] font-black cursor-pointer"
                  >
                    <ScrollText className="w-3 h-3" />
                    <span>List Notes</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDevMenuOpen(false);
                      setJournalOpen(true);
                    }}
                    className="flex items-center justify-center gap-1 py-1 px-1 rounded-md bg-[#d8e8f8] hover:bg-[#c5ddf5] border border-[#2b2622]/30 text-[10px] font-black cursor-pointer"
                  >
                    <BookOpen className="w-3 h-3" />
                    <span>
                      Journal {hud.journal.collectedNotes.length}/{hud.journal.totalNotesCount}
                    </span>
                  </button>
                </div>

                <div className="my-0.5 border-t border-[#2b2622]/15" />

                <button
                  type="button"
                  onClick={() => engineRef.current?.toggleFpTp()}
                  className="flex items-center justify-between px-2 py-1.5 rounded-lg bg-[#f2c844] hover:bg-[#f7d35d] border border-[#2b2622]/40 font-black cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    <Eye className="w-3.5 h-3.5" />
                    {hud.cameraMode === 'firstPerson' ? 'First-Person' : 'Third-Person'}
                  </span>
                  <kbd className="font-mono text-[10px] opacity-70">V</kbd>
                </button>

                <button
                  type="button"
                  onClick={() => setMode(hud.cameraMode === 'freeFly' ? 'firstPerson' : 'freeFly')}
                  className={`flex items-center justify-between px-2 py-1.5 rounded-lg border border-[#2b2622]/25 cursor-pointer ${
                    hud.cameraMode === 'freeFly'
                      ? 'bg-[#5aa86e] text-white'
                      : 'bg-[#efe8d8] hover:bg-[#e5dbc5]'
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <Compass className="w-3.5 h-3.5" />
                    Fly Camera
                  </span>
                  <kbd className="font-mono text-[10px] opacity-70">G</kbd>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setMode(hud.cameraMode === 'referenceIso' ? 'firstPerson' : 'referenceIso')
                  }
                  className={`flex items-center justify-between px-2 py-1.5 rounded-lg border border-[#2b2622]/25 cursor-pointer ${
                    hud.cameraMode === 'referenceIso'
                      ? 'bg-[#4a6fa5] text-white'
                      : 'bg-[#efe8d8] hover:bg-[#e5dbc5]'
                  }`}
                >
                  <span>Iso Ref View</span>
                  <kbd className="font-mono text-[10px] opacity-70">R</kbd>
                </button>

                <button
                  type="button"
                  onClick={() => engineRef.current?.toggleRefOverlay()}
                  className={`flex items-center justify-between px-2 py-1.5 rounded-lg border border-[#2b2622]/25 cursor-pointer ${
                    hud.showRefOverlay && hud.cameraMode === 'referenceIso'
                      ? 'bg-[#b85a2b] text-white'
                      : 'bg-[#efe8d8] hover:bg-[#e5dbc5]'
                  }`}
                >
                  <span>Ref 50% Overlay</span>
                  <kbd className="font-mono text-[10px] opacity-70">O</kbd>
                </button>

                <button
                  type="button"
                  onClick={() => engineRef.current?.toggleLabels()}
                  className={`flex items-center justify-between px-2 py-1.5 rounded-lg border border-[#2b2622]/25 cursor-pointer ${
                    hud.showLabels
                      ? 'bg-[#d9552b] text-white'
                      : 'bg-[#efe8d8] hover:bg-[#e5dbc5]'
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5" />
                    Labels
                  </span>
                  <kbd className="font-mono text-[10px] opacity-70">L</kbd>
                </button>

                <div className="my-0.5 border-t border-[#2b2622]/15" />
                <div className="px-1 text-[10px] font-black uppercase tracking-wider text-[#6e5c47]">
                  Nobita&apos;s House
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (hud.insideNobitaHouse) engineRef.current?.exitNobitaHouse();
                    else engineRef.current?.enterNobitaHouse();
                    setDevMenuOpen(false);
                  }}
                  className={`flex items-center justify-between px-2 py-1.5 rounded-lg border border-[#2b2622]/25 font-black cursor-pointer ${
                    hud.insideNobitaHouse
                      ? 'bg-[#c94a38] text-white'
                      : 'bg-[#5aa86e] text-white'
                  }`}
                >
                  <span>{hud.insideNobitaHouse ? 'Exit to Town' : 'Enter Interior'}</span>
                  <kbd className="font-mono text-[10px] opacity-80">E</kbd>
                </button>

                <button
                  type="button"
                  onClick={() => engineRef.current?.toggleNobitaCutaway()}
                  className={`flex items-center justify-between px-2 py-1.5 rounded-lg border border-[#2b2622]/25 cursor-pointer ${
                    hud.nobitaCutaway
                      ? 'bg-[#d8604b] text-white'
                      : 'bg-[#efe8d8] hover:bg-[#e5dbc5]'
                  }`}
                >
                  <span>Cutaway View</span>
                  <kbd className="font-mono text-[10px] opacity-70">K</kbd>
                </button>

                <div className="grid grid-cols-2 gap-1 pt-0.5">
                  {(
                    [
                      ['ref1', 'REF1 Front'],
                      ['ref2', 'REF2 Corner'],
                      ['ref3', 'REF3 Cutaway'],
                      ['ref4', 'REF4 Nobita'],
                      ['ref5', 'REF5 Shelf'],
                      ['ref6', 'REF6 Living'],
                      ['ref7', 'REF7 Mama'],
                    ] as Array<[NobitaViewPreset, string]>
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => engineRef.current?.setNobitaPreview(id)}
                      className={`px-1.5 py-1 rounded-md border border-[#2b2622]/25 text-[10px] font-bold text-left truncate cursor-pointer ${
                        hud.nobitaPreview === id
                          ? 'bg-[#2b2622] text-[#f2c844]'
                          : 'bg-[#efe8d8] hover:bg-[#e5dbc5]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                  {hud.nobitaPreview && (
                    <button
                      type="button"
                      onClick={() => engineRef.current?.exitNobitaPreview()}
                      className="px-1.5 py-1 rounded-md bg-[#c94a38] text-white text-[10px] font-black cursor-pointer"
                    >
                      Exit View
                    </button>
                  )}
                </div>

                <div className="my-0.5 border-t border-[#2b2622]/15" />
                <div className="px-1 text-[10px] font-black uppercase tracking-wider text-[#6e5c47]">
                  House 2 ({NAMES.houses.house2})
                </div>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setDevMenuOpen(false);
                      engineRef.current?.teleportToHouse2();
                    }}
                    className="py-1 px-1.5 rounded-md bg-[#5aa86e] hover:bg-[#4c9660] text-white border border-[#2b2622]/30 text-[10px] font-black cursor-pointer"
                  >
                    Teleport House 2
                  </button>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.devUnlockAllHouses()}
                    className="py-1 px-1.5 rounded-md bg-[#f2c844] hover:bg-[#f7d35d] border border-[#2b2622]/30 text-[10px] font-black cursor-pointer"
                  >
                    Unlock All Houses
                  </button>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.devGiveKeys()}
                    className="py-1 px-1.5 rounded-md bg-[#bae6f5] hover:bg-[#a1dbf0] border border-[#2b2622]/30 text-[10px] font-black cursor-pointer"
                  >
                    Give Keys
                  </button>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.devTripBreaker()}
                    className="py-1 px-1.5 rounded-md bg-[#d94438] hover:bg-[#c43a2f] text-white border border-[#2b2622]/30 text-[10px] font-black cursor-pointer"
                  >
                    Trip Breaker
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDevMenuOpen(false);
                      engineRef.current?.toggleCompareRefS1();
                    }}
                    className="col-span-2 py-1 px-1.5 rounded-md bg-[#2d4a8a] hover:bg-[#3a5ca6] text-white border border-[#2b2622]/30 text-[10px] font-black cursor-pointer"
                  >
                    {hud.compareRefS1 ? 'Exit Compare with REF-S1' : 'Compare with REF-S1'}
                  </button>
                </div>

                <div className="my-0.5 border-t border-[#2b2622]/15" />
                <div className="px-1 text-[10px] font-black uppercase tracking-wider text-[#6e5c47]">
                  House 3 ({NAMES.houses.house3})
                </div>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setDevMenuOpen(false);
                      engineRef.current?.teleportToHouse3();
                    }}
                    className="py-1 px-1.5 rounded-md bg-[#c7643b] hover:bg-[#b5552d] text-white border border-[#2b2622]/30 text-[10px] font-black cursor-pointer"
                  >
                    Teleport House 3
                  </button>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.devToggleHouse3Radio()}
                    className="py-1 px-1.5 rounded-md bg-[#3d7c98] hover:bg-[#326b85] text-white border border-[#2b2622]/30 text-[10px] font-black cursor-pointer"
                  >
                    Toggle Radio
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDevMenuOpen(false);
                      engineRef.current?.devSpawnArchetype('crooner');
                    }}
                    className="py-1 px-1.5 rounded-md bg-[#b9382c] hover:bg-[#a32f24] text-white border border-[#2b2622]/30 text-[10px] font-black cursor-pointer"
                  >
                    Spawn Crooner
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDevMenuOpen(false);
                      engineRef.current?.playCutscene('C5', false);
                    }}
                    className="py-1 px-1.5 rounded-md bg-[#5e4b8b] hover:bg-[#4f3d78] text-white border border-[#2b2622]/30 text-[10px] font-black cursor-pointer"
                  >
                    Play C5 (Wish)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDevMenuOpen(false);
                      engineRef.current?.toggleCompareRefH3();
                    }}
                    className="col-span-2 py-1 px-1.5 rounded-md bg-[#2d4a8a] hover:bg-[#3a5ca6] text-white border border-[#2b2622]/30 text-[10px] font-black cursor-pointer"
                  >
                    {hud.compareRefH3 ? 'Exit Compare with REF (H3)' : 'Compare with REF (H3)'}
                  </button>
                </div>

                <div className="my-0.5 border-t border-[#2b2622]/15" />
                <div className="px-1 text-[10px] font-black uppercase tracking-wider text-[#6e5c47]">
                  House 4 ({NAMES.houses.house4})
                </div>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setDevMenuOpen(false);
                      engineRef.current?.teleportToHouse4();
                    }}
                    className="py-1 px-1.5 rounded-md bg-[#4d5c48] hover:bg-[#3e4b3a] text-white border border-[#2b2622]/30 text-[10px] font-black cursor-pointer"
                  >
                    Teleport House 4
                  </button>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.devToggleSecurityOverlay()}
                    className={`py-1 px-1.5 rounded-md border border-[#2b2622]/30 text-[10px] font-black cursor-pointer ${
                      hud.devSecurityOverlay
                        ? 'bg-[#22c55e] text-[#111317]'
                        : 'bg-[#efe8d8] hover:bg-[#e5dbc5] text-[#2b2622]'
                    }`}
                  >
                    Sec Cones {hud.devSecurityOverlay ? 'ON' : 'OFF'}
                  </button>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.devToggleCameras()}
                    className={`py-1 px-1.5 rounded-md border border-[#2b2622]/30 text-[10px] font-black cursor-pointer ${
                      hud.devCamerasDisabled
                        ? 'bg-[#2d7a46] text-white'
                        : 'bg-[#efe8d8] hover:bg-[#e5dbc5] text-[#2b2622]'
                    }`}
                  >
                    {hud.devCamerasDisabled ? 'Cams OFF' : 'Cams ON'}
                  </button>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.devToggleLasers()}
                    className={`py-1 px-1.5 rounded-md border border-[#2b2622]/30 text-[10px] font-black cursor-pointer ${
                      hud.devLasersDisabled
                        ? 'bg-[#2d7a46] text-white'
                        : 'bg-[#efe8d8] hover:bg-[#e5dbc5] text-[#2b2622]'
                    }`}
                  >
                    {hud.devLasersDisabled ? 'Lasers OFF' : 'Lasers ON'}
                  </button>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.devTriggerSecurityAlarm()}
                    className="py-1 px-1.5 rounded-md bg-[#dc2626] hover:bg-[#b91c1c] text-white border border-[#2b2622]/30 text-[10px] font-black cursor-pointer"
                  >
                    Trigger Alarm
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDevMenuOpen(false);
                      engineRef.current?.devSpawnArchetype('collector');
                    }}
                    className="py-1 px-1.5 rounded-md bg-[#7c3aed] hover:bg-[#6d28d9] text-white border border-[#2b2622]/30 text-[10px] font-black cursor-pointer"
                  >
                    Spawn Collector
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDevMenuOpen(false);
                      engineRef.current?.playCutscene('C3_4', false);
                    }}
                    className="col-span-2 py-1 px-1.5 rounded-md bg-[#5e4b8b] hover:bg-[#4f3d78] text-white border border-[#2b2622]/30 text-[10px] font-black cursor-pointer"
                  >
                    Play C3_4 (Gallery)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDevMenuOpen(false);
                      engineRef.current?.toggleCompareRefH4();
                    }}
                    className="col-span-2 py-1 px-1.5 rounded-md bg-[#2d4a8a] hover:bg-[#3a5ca6] text-white border border-[#2b2622]/30 text-[10px] font-black cursor-pointer"
                  >
                    {hud.compareRefH4 ? 'Exit Compare with REF (H4)' : 'Compare with REF (H4)'}
                  </button>
                </div>

                <div className="my-0.5 border-t border-[#2b2622]/15" />

                <button
                  type="button"
                  onClick={handleOpenEditor}
                  className="flex items-center justify-between px-2 py-1.5 rounded-lg bg-[#4a6fa5] hover:bg-[#587fb8] text-white font-black cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    <Pencil className="w-3.5 h-3.5" />
                    {hud.insideNobitaHouse ? 'Edit Interior' : 'Edit Map'}
                  </span>
                </button>
              </div>
            )}

            {/* First-Time Tutorial Toast (top-left under Menu, never overlaps compass or joystick) */}
            {hud.tutorialToast && !devMenuOpen && (
              <div className="pointer-events-none max-w-[230px] sm:max-w-[280px] px-2.5 py-1.5 rounded-lg bg-[#2b2622]/90 border-2 border-[#f2c844] text-[#faf6ec] text-[11px] font-bold shadow-[2px_2px_0_rgba(0,0,0,0.4)]">
                <span className="text-[#f2c844] font-black mr-1 uppercase">TIP:</span>
                {hud.tutorialToast}
              </div>
            )}

            {/* Non-overlapping Auto-Hiding Control Hint Strip (fades away after 10 s; stays strictly left of compass) */}
            {showControlHint && !hud.pointerLocked && isPlayableView && !devMenuOpen && !hud.tutorialToast && (
              <div className="hidden lg:inline-flex items-center self-start max-w-[30vw] px-2 py-0.5 rounded bg-[#2b2622]/72 text-[#faf6ec] text-[10px] font-semibold leading-tight">
                Click to look · WASD · Shift Sprint · C Crouch · F Light · E Use · Esc Menu
              </div>
            )}
          </div>

          {/* Dev Switch Validation Report Overlay */}
          {hud.switchReport && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
            >
              <div className="w-full max-w-[440px] max-h-[82dvh] flex flex-col rounded-2xl bg-[#faf6ec] border-[3px] border-[#2b2622] shadow-[5px_5px_0_#2b2622] overflow-hidden text-[#2b2622]">
                <div className="flex items-center justify-between px-4 py-2.5 bg-[#f2c844] border-b-2 border-[#2b2622]">
                  <div className="flex items-center gap-2 text-xs font-black uppercase">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Wall Switch Validation ({hud.switchReport.length})</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.clearSwitchReport()}
                    className="p-1 rounded-lg bg-[#faf6ec] border-2 border-[#2b2622] cursor-pointer"
                    aria-label="Close Switch Report"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="p-3 space-y-1.5 overflow-y-auto text-[11px] font-bold">
                  {hud.switchReport.map((sw) => (
                    <div
                      key={sw.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#efe8d8] border border-[#2b2622]/20"
                    >
                      <div className="min-w-0">
                        <div className="font-black truncate">{sw.label}</div>
                        <div className="text-[10px] font-mono text-[#6e5c47] truncate">
                          {sw.roomId} · {sw.wallId} · d={sw.wallDistM >= 0 ? `${sw.wallDistM}m` : 'n/a'}
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded font-mono text-[10px] font-black shrink-0 ${
                          sw.status === 'OK'
                            ? 'bg-[#5aa86e] text-white'
                            : sw.status === 'SNAPPED'
                              ? 'bg-[#e89c3c] text-[#2b2622]'
                              : 'bg-[#d94438] text-white'
                        }`}
                      >
                        {sw.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Dev 0.1 m Navigation Grid Layout Audit Report Overlay */}
          {hud.layoutAuditReport && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
            >
              <div className="w-full max-w-[480px] max-h-[82dvh] flex flex-col rounded-2xl bg-[#faf6ec] border-[3px] border-[#2b2622] shadow-[5px_5px_0_#2b2622] overflow-hidden text-[#2b2622]">
                <div
                  className={`flex items-center justify-between px-4 py-2.5 border-b-2 border-[#2b2622] ${
                    hud.layoutAuditReport.allPassed ? 'bg-[#88e0a4]' : 'bg-[#f2c844]'
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs font-black uppercase">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      Layout Audit ({hud.layoutAuditReport.allPassed ? 'PASS' : `${hud.layoutAuditReport.narrowPassages.length} ISSUES`})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.clearLayoutAudit()}
                    className="p-1 rounded-lg bg-[#faf6ec] border-2 border-[#2b2622] cursor-pointer"
                    aria-label="Close Layout Audit Report"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="p-3 space-y-2 overflow-y-auto text-[11px] font-bold">
                  <div className="px-2.5 py-1.5 rounded-lg bg-[#2b2622] text-[#faf6ec] font-mono text-[10px] flex justify-between">
                    <span>Cell: {hud.layoutAuditReport.cellSizeM}m</span>
                    <span>Capsule R: {hud.layoutAuditReport.capsuleRadiusM.toFixed(3)}m</span>
                    <span>
                      Walkable: {hud.layoutAuditReport.totalWalkableCells}/
                      {hud.layoutAuditReport.totalWalkableCells + hud.layoutAuditReport.totalBlockedCells}
                    </span>
                  </div>
                  <div className="text-[10px] font-black uppercase text-[#6e5c47]">Rooms ({hud.layoutAuditReport.rooms.length})</div>
                  {hud.layoutAuditReport.rooms.map((rm) => (
                    <div
                      key={rm.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-lg bg-[#efe8d8] border border-[#2b2622]/20"
                    >
                      <span className="truncate">{rm.name} ({rm.floor})</span>
                      <span className="font-mono text-[10px] shrink-0">
                        {rm.pathMinWidthM.toFixed(2)}m ·{' '}
                        <span className={rm.ok ? 'text-[#2d7a46]' : 'text-[#c9382b]'}>
                          {rm.ok ? 'OK' : rm.reachable ? 'NARROW' : 'BLOCKED'}
                        </span>
                      </span>
                    </div>
                  ))}
                  <div className="text-[10px] font-black uppercase text-[#6e5c47] pt-1">Doorways ({hud.layoutAuditReport.doors.length})</div>
                  {hud.layoutAuditReport.doors.map((dr) => (
                    <div
                      key={dr.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-lg bg-[#efe8d8] border border-[#2b2622]/20"
                    >
                      <span className="truncate">{dr.name} ({dr.floor})</span>
                      <span className="font-mono text-[10px] shrink-0">
                        {dr.clearWidthM.toFixed(2)}m ·{' '}
                        <span className={dr.ok ? 'text-[#2d7a46]' : 'text-[#c9382b]'}>
                          {dr.ok ? 'PASS' : 'NARROW'}
                        </span>
                      </span>
                    </div>
                  ))}
                  {hud.layoutAuditReport.narrowPassages.length > 0 && (
                    <div className="p-2 rounded-lg bg-[#fce4e1] border border-[#c9382b]/40 text-[#8a1e14] text-[10px] space-y-0.5">
                      {hud.layoutAuditReport.narrowPassages.map((iss, idx) => (
                        <div key={idx}>
                          • [{iss.floor}] {iss.context} ({iss.widthM.toFixed(2)}m at {iss.x.toFixed(1)}, {iss.z.toFixed(1)})
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Dev Task 2C Interactables Audit Modal ("List Props") */}
          {hud.interactableSummary && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="fixed inset-0 z-40 flex items-center justify-center bg-[#141210]/65 p-4"
            >
              <div className="w-full max-w-md max-h-[82vh] rounded-2xl bg-[#faf6ec] border-2 border-[#2b2622] shadow-[5px_5px_0_#2b2622] flex flex-col overflow-hidden text-[#2b2622]">
                <div className="flex items-center justify-between px-4 py-2.5 bg-[#d8e8f8] border-b-2 border-[#2b2622]">
                  <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wide">
                    <ListChecks className="w-4 h-4" />
                    <span>
                      {hud.insideMansion
                        ? NAMES.houses.house4
                        : hud.insideCornerStore
                          ? NAMES.houses.house3
                          : hud.insideGardenHouse
                            ? NAMES.houses.house2
                            : NAMES.houses.house1}{' '}
                      Interactables ({hud.interactableSummary.totalInteractables})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.clearInteractableSummary()}
                    className="p-1 rounded-md hover:bg-[#2b2622]/15 cursor-pointer"
                    aria-label="Close Interactables List"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="px-4 py-2 bg-[#efe8d8] border-b border-[#2b2622]/20 flex items-center justify-between text-[11px] font-mono font-black">
                  <span>Total: {hud.interactableSummary.totalInteractables}</span>
                  <span>Knockables: {hud.interactableSummary.totalKnockables}</span>
                  <span>Hiding: {hud.interactableSummary.totalHidingSpots}</span>
                </div>
                <div className="p-3 overflow-y-auto space-y-1.5 text-[11px]">
                  {hud.interactableSummary.byRoom.map((rm) => (
                    <div
                      key={rm.room}
                      className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[#efe8d8]/80 border border-[#2b2622]/15"
                    >
                      <span className="font-bold">{rm.room}</span>
                      <span className="font-mono text-[10px] text-[#524637]">
                        {rm.total} props · {rm.knockable} phys · {rm.hiding} hide
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Dev Task 4 Lore Notes List Modal ("List all notes") */}
          {hud.notesListReport && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="fixed inset-0 z-50 flex items-center justify-center bg-[#141210]/65 p-4"
            >
              <div className="w-full max-w-md max-h-[82vh] rounded-2xl bg-[#faf6ec] border-2 border-[#2b2622] shadow-[5px_5px_0_#2b2622] flex flex-col overflow-hidden text-[#2b2622]">
                <div className="flex items-center justify-between px-4 py-2.5 bg-[#f2e2b8] border-b-2 border-[#2b2622]">
                  <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wide">
                    <ScrollText className="w-4 h-4" />
                    <span>
                      Lore Notes ({hud.notesListReport.filter((n) => n.collected).length}/
                      {hud.notesListReport.length})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.clearNotesListReport()}
                    className="p-1 rounded-md hover:bg-[#2b2622]/15 cursor-pointer"
                    aria-label="Close Notes List"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="p-3 overflow-y-auto space-y-1.5 text-[11px]">
                  {hud.notesListReport.map((n) => (
                    <div
                      key={n.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#efe8d8]/85 border border-[#2b2622]/15"
                    >
                      <div className="min-w-0">
                        <div className="font-black truncate">
                          #{n.index} · {n.title}
                        </div>
                        <div className="text-[10px] font-mono text-[#6e5c47] truncate">
                          {n.roomLabel}
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded font-mono text-[10px] font-black shrink-0 ${
                          n.collected ? 'bg-[#5aa86e] text-white' : 'bg-[#d8cbb5] text-[#524637]'
                        }`}
                      >
                        {n.collected ? 'FOUND' : 'UNREAD'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Top-Right Compact Live Minimap (<= 24dvh; highlights target house & Urayama hub) */}
          {hud.showMinimap && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              style={{
                top: 'max(10px, env(safe-area-inset-top))',
                right: 'max(10px, env(safe-area-inset-right))',
              }}
              className="fixed z-20"
            >
              <TsukimidaiMinimap
                playerX={hud.playerX}
                playerZ={hud.playerZ}
                playerYaw={hud.playerYaw}
                liveData={minimapData}
                targetPos={hud.gameLoop.waypoint}
                hubPos={GAME_CONFIG.hub.shrineCenter}
                onTeleport={(wx, wz) => engineRef.current?.teleportToPosition(wx, wz)}
              />
            </div>
          )}
          {/* Floating Exit Preview Bar (only shown while inspecting a REF1-REF7 room camera) */}
          {hud.nobitaPreview && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              style={{ bottom: 'max(14px, env(safe-area-inset-bottom))' }}
              className="fixed left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#faf6ec] border-2 border-[#2b2622] shadow-[3px_3px_0_#2b2622] text-xs font-black text-[#2b2622]"
            >
              <span className="uppercase">{hud.nobitaPreview} Preview</span>
              <button
                type="button"
                onClick={() => engineRef.current?.exitNobitaPreview()}
                className="px-2.5 py-1 rounded-lg bg-[#d8604b] hover:bg-[#e56e59] text-white text-[11px] font-black cursor-pointer"
              >
                Exit Preview (Esc)
              </button>
            </div>
          )}

          {/* Reusable Survivor NPC Dialogue Box */}
          {hud.dialogueLines && (
            <DialogueBox
              lines={hud.dialogueLines}
              onClose={() => engineRef.current?.closeDialogue()}
            />
          )}

          {/* Reusable 3-Dial Safe Combination Lock Modal (House 2 Study Safe) */}
          {hud.activeSafeLock && (
            <LockDialModal
              title={hud.activeSafeLock.title}
              targetCode={hud.activeSafeLock.targetCode}
              onUnlock={() => engineRef.current?.solveSafeLock()}
              onClose={() => engineRef.current?.closeSafeLock()}
            />
          )}

          {/* Task 8: 4-Symbol Display Case Lock Modal (House 4 Heir's Room) */}
          {hud.symbolLockOpen && (
            <SymbolLockModal
              title="Heir's Room Display Case"
              targetCode={['Crown', 'Star', 'Key', 'Mirror']}
              onUnlock={() => engineRef.current?.solveSymbolLock()}
              onClose={() => engineRef.current?.closeSymbolLock()}
            />
          )}

          {/* End-of-Day / Delivery Summary Modal */}
          {hud.gameLoop.daySummary && (
            <DaySummaryModal
              summary={hud.gameLoop.daySummary}
              onNextDay={() => engineRef.current?.startNextDay()}
            />
          )}
        </>
      )}

      {/* STANDALONE CHAPTER TITLE CARD (on chapter transitions outside cutscenes) */}
      {isPlaying && !hud.cutscene.active && hud.chapterCard && (
        <div
          style={{ opacity: hud.chapterCard.opacity01 }}
          className="pointer-events-none fixed inset-x-0 top-[24%] z-[38] flex justify-center px-6"
        >
          <div className="px-7 py-3.5 rounded-xl bg-[#181512]/90 border-y-2 border-[#f2c844] text-center shadow-[0_8px_32px_rgba(0,0,0,0.6)]">
            <div className="text-[10px] font-mono font-black uppercase tracking-[0.28em] text-[#f2c844]">
              {hud.chapterCard.eyebrow}
            </div>
            <div className="mt-1 text-xl sm:text-2xl font-serif font-black tracking-[0.06em] text-[#faf6ec]">
              {hud.chapterCard.title}
            </div>
            {hud.chapterCard.subtitle && (
              <div className="mt-1 text-xs font-semibold text-[#e6dfd0]/85">
                {hud.chapterCard.subtitle}
              </div>
            )}
          </div>
        </div>
      )}

      {/* IN-ENGINE CUTSCENE OVERLAY (Letterbox, Subtitles, Hold-to-Skip, Dev Timeline Scrubber) */}
      {hud.cutscene.active && (
        <CutsceneOverlay
          cutscene={hud.cutscene}
          showDevTimeline={devTimelineArmed || hud.cutscene.showCameraPath}
          onTapAdvance={() => engineRef.current?.tapCutsceneAdvance()}
          onSkip={() => engineRef.current?.skipCutscene()}
          onTogglePause={() => engineRef.current?.toggleCutscenePause()}
          onScrub={(t) => engineRef.current?.scrubCutscene(t)}
          onStep={(d) => engineRef.current?.stepCutscene(d)}
          onSetSpeed={(sp) => engineRef.current?.setCutsceneSpeed(sp)}
          onToggleCameraPath={() => engineRef.current?.toggleCutsceneCameraPath()}
        />
      )}

      {/* IN-GAME PAUSE MENU */}
      {hud.appPhase === 'paused' && (
        <PauseMenu
          insideNobitaHouse={hud.insideNobitaHouse}
          notesCount={hud.journal.collectedNotes.length}
          totalNotes={hud.journal.totalNotesCount}
          onResume={() => engineRef.current?.resumeGame()}
          onOpenJournal={() => setJournalOpen(true)}
          onRestartDay={() => engineRef.current?.restartDay()}
          onOpenSettings={handleOpenSettings}
          onOpenEditor={handleOpenEditor}
          onFastTravel={(keyNum) => {
            engineRef.current?.teleportToKey(keyNum);
            engineRef.current?.resumeGame();
          }}
          onBackToMainMenu={() => {
            setSettingsOpen(false);
            setJournalOpen(false);
            engineRef.current?.backToMainMenu();
          }}
        />
      )}

      {/* MAIN MENU CUTSCENE GALLERY MODAL */}
      {cutsceneGalleryOpen && hud.appPhase === 'startMenu' && !hud.cutscene.active && (
        <CutsceneGalleryModal
          seenCutscenes={hud.journal.seenCutscenes}
          onReplay={(id) => {
            setCutsceneGalleryOpen(false);
            engineRef.current?.playCutscene(id, true);
          }}
          onClose={() => setCutsceneGalleryOpen(false)}
        />
      )}

      {/* JOURNAL MODAL (Notes / Chapters / Objectives / Creatures) */}
      {journalOpen && !hud.cutscene.active && (
        <JournalModal
          journal={hud.journal}
          onClose={() => setJournalOpen(false)}
        />
      )}

      {/* FULL MAP EDITOR MODE (OUTDOORS) */}
      {hud.appPhase === 'editing' && engineRef.current && editorSnap && (
        <MapEditorUI
          editor={engineRef.current.editor}
          snapshot={editorSnap}
          marquee={marquee}
          onPlayHere={() => engineRef.current?.playTestHereFromEditor()}
          onExitEditor={() => engineRef.current?.backToMainMenu()}
        />
      )}

      {/* FULL HOUSE INTERIOR EDITOR MODE (NOBITA'S HOUSE 1F + 2F + STAIRS) */}
      {hud.appPhase === 'editingInterior' && engineRef.current && interiorEditorSnap && (
        <InteriorEditorUI
          controller={engineRef.current.interiorEditor}
          snapshot={interiorEditorSnap}
          onPlayHere={() => engineRef.current?.exitInteriorEditMode()}
        />
      )}

      {/* SETTINGS MODAL (accessible from Start Menu and Pause Menu) */}
      {settingsOpen && (
        <SettingsModal
          settings={settings}
          onChange={handleSettingsChange}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {/* TASK 5B: DEV COMPARE WITH REF-S1 (50% OPACITY OVERLAY AT 14m, EYE 1.6m, FOV 45) */}
      {hud.compareRefS1 && (
        <>
          <div className="fixed inset-0 z-30 pointer-events-none overflow-hidden">
            <img
              src="/assets/aistudio/Screenshot_20261210_022930_ChatGPT_a8d560c1.jpg"
              alt="REF-S1 Garden House Reference"
              className="w-full h-full object-cover object-center opacity-50"
            />
          </div>
          <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-4 py-2 rounded-xl bg-[#1a1815]/90 border-2 border-[#bfe0cc] text-[#fffdf5] text-xs font-bold shadow-xl">
            <span className="text-[#bfe0cc] font-black">REF-S1 OVERLAY (50%)</span>
            <span className="text-[11px] text-[#e6d98a]">14m · Eye 1.6m · FOV 45°</span>
            <button
              type="button"
              onClick={() => engineRef.current?.toggleCompareRefS1(false)}
              className="px-2.5 py-1 rounded-md bg-[#d9686a] hover:bg-[#e5787a] text-white text-[11px] font-black cursor-pointer"
            >
              Exit Compare
            </button>
          </div>
        </>
      )}

      {/* TASK 7: WALK-IN FRIDGE CHILL BREATH VIGNETTE */}
      {hud.insideCornerStore && hud.inWalkInFridge && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-20 pointer-events-none"
          style={{
            boxShadow: 'inset 0 0 110px rgba(175, 228, 255, 0.42)',
            background: 'radial-gradient(circle at 50% 50%, transparent 56%, rgba(168, 224, 255, 0.22) 100%)',
          }}
        />
      )}

      {/* TASK 7: DEV COMPARE WITH REF (HOUSE 3 — CORNER STORE) 50% OVERLAY */}
      {hud.compareRefH3 && (
        <>
          <div className="fixed inset-0 z-30 pointer-events-none flex items-center justify-center">
            <div className="w-[78vw] max-w-[760px] h-[54vh] rounded-2xl border-2 border-dashed border-[#f2c844]/85 bg-[#1b1917]/50 flex flex-col items-center justify-center p-5 text-center text-[#faf6ec]">
              <div className="text-xs font-mono font-black tracking-widest text-[#f2c844] uppercase">
                HOUSE 3 · COMPARE WITH REF OVERLAY (50%)
              </div>
              <div className="mt-2 text-sm font-black">
                {NAMES.houses.house3} (Goda Shoten Facade Alignment Guide)
              </div>
              <div className="mt-1.5 text-[11px] font-mono text-[#d7e6f5] max-w-[520px]">
                Front Rolling Shutter · Striped Awning · Signboard · Glowing Vending Machine · Wooden Crates · Side Genkan Alley · 2F Timber Windows · Rear Yard Gate
              </div>
              <div className="mt-2 px-2.5 py-1 rounded bg-[#2b2622]/85 border border-[#f2c844]/50 text-[10px] font-mono text-[#fde68a]">
                No Task 7 reference image attached — logged under &ldquo;needs ref&rdquo; in NOTES.md
              </div>
            </div>
          </div>
          <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-4 py-2 rounded-xl bg-[#1a1815]/90 border-2 border-[#f2c844] text-[#fffdf5] text-xs font-bold shadow-xl">
            <span className="text-[#f2c844] font-black">H3 REF OVERLAY (50%)</span>
            <span className="text-[11px] text-[#e6d98a]">14m · Eye 1.65m · FOV 46°</span>
            <button
              type="button"
              onClick={() => engineRef.current?.toggleCompareRefH3(false)}
              className="px-2.5 py-1 rounded-md bg-[#d9686a] hover:bg-[#e5787a] text-white text-[11px] font-black cursor-pointer"
            >
              Exit Compare
            </button>
          </div>
        </>
      )}

      {/* TASK 8: DEV COMPARE WITH REF (HOUSE 4 — HILLTOP MANSION) 50% OVERLAY */}
      {hud.compareRefH4 && (
        <>
          <div className="fixed inset-0 z-30 pointer-events-none flex items-center justify-center">
            <div className="w-[78vw] max-w-[760px] h-[54vh] rounded-2xl border-2 border-dashed border-[#c7a158]/85 bg-[#1b1917]/50 flex flex-col items-center justify-center p-5 text-center text-[#faf6ec]">
              <div className="text-xs font-mono font-black tracking-widest text-[#e9c87b] uppercase">
                HOUSE 4 · COMPARE WITH REF OVERLAY (50%)
              </div>
              <div className="mt-2 text-sm font-black">
                {NAMES.houses.house4} (Honeukawa Estate Alignment Guide)
              </div>
              <div className="mt-1.5 text-[11px] font-mono text-[#d7e6f5] max-w-[540px]">
                Hipped Slate Roof · Cream Plaster &amp; Brick Dado · 2F Balustrade Balcony · Stone Gate Pillars &amp; Intercom · Koi Pond · Stone Lanterns · Pine Tree · Attached Garage
              </div>
              <div className="mt-2 px-2.5 py-1 rounded bg-[#2b2622]/85 border border-[#e9c87b]/50 text-[10px] font-mono text-[#fde68a]">
                No Task 8 reference image attached — logged under &ldquo;needs ref&rdquo; in NOTES.md
              </div>
            </div>
          </div>
          <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-4 py-2 rounded-xl bg-[#1a1815]/90 border-2 border-[#c7a158] text-[#fffdf5] text-xs font-bold shadow-xl">
            <span className="text-[#e9c87b] font-black">H4 REF OVERLAY (50%)</span>
            <span className="text-[11px] text-[#e6d98a]">18m · Eye 1.75m · FOV 48°</span>
            <button
              type="button"
              onClick={() => engineRef.current?.toggleCompareRefH4(false)}
              className="px-2.5 py-1 rounded-md bg-[#d9686a] hover:bg-[#e5787a] text-white text-[11px] font-black cursor-pointer"
            >
              Exit Compare
            </button>
          </div>
        </>
      )}

      {/* PORTRAIT MOBILE OVERLAY (auto-pauses and auto-resumes when landscape returns) */}
      <RotatePhoneOverlay visible={isPortraitBlocked} />
    </div>
  );
}
