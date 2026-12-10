import { GAME_CONFIG } from '../config/gameConfig';
import { formatStoryText, NAMES } from '../config/names';
import { audioEngine } from '../systems/audioEngine';
import {
  GameSaveData,
  loadGlobalSeenCutscenes,
  markGlobalCutsceneSeen,
  writeSaveData,
} from '../systems/saveSystem';
import type { WaypointTarget } from '../systems/gameLoopManager';
import type { CutsceneId } from './cutsceneTypes';
import {
  ALL_LORE_NOTES,
  CREATURE_JOURNAL_ENTRIES,
  CreatureJournalEntry,
  formatLoreNote,
  HIDDEN_WISH_NOTE,
  HOUSE1_LORE_NOTES,
  HOUSE2_LORE_NOTES,
  HOUSE3_LORE_NOTES,
  HOUSE4_LORE_NOTES,
  LoreNoteDef,
  STORY_CHAPTERS,
  StoryChapterDef,
} from './loreNotes';

export type StoryTriggerName =
  | 'onEnterZone'
  | 'onFirstPickup'
  | 'onHouseEntered'
  | 'onCreatureWake'
  | 'onCreatureSeen'
  | 'onHouseComplete'
  | 'onNightStart'
  | 'onPartAttached';

export interface ChapterCardState {
  eyebrow: string;
  title: string;
  subtitle: string;
  opacity01: number;
}

export interface JournalSnapshot {
  currentChapterId: string;
  unlockedChapters: StoryChapterDef[];
  allChapters: StoryChapterDef[];
  collectedNotes: LoreNoteDef[];
  totalNotesCount: number;
  house1NotesCollected: number;
  house1NotesTotal: number;
  house2NotesCollected: number;
  house2NotesTotal: number;
  house3NotesCollected: number;
  house3NotesTotal: number;
  house4NotesCollected: number;
  house4NotesTotal: number;
  wishUnlocked: boolean;
  wishNote: LoreNoteDef | null;
  collectedNoteIds: string[];
  activeObjectives: Array<{ id: string; text: string; done: boolean; current: boolean }>;
  creaturesSeen: CreatureJournalEntry[];
  allCreatureEntries: CreatureJournalEntry[];
  creaturesSeenIds: string[];
  seenCutscenes: Record<string, boolean>;
  storyFlags: Record<string, boolean>;
  torchUnlocked: boolean;
}

export interface StoryManagerCallbacks {
  onRequestCutscene?: (id: CutsceneId) => void;
  onToast?: (msg: string) => void;
  onTutorialsUnlocked?: () => void;
}

/**
 * Manages Story Chapters, persistent flags, one-shot story triggers,
 * collectible lore notes (X/6), creature sightings, chapter title cards,
 * and story-driven objective/waypoint overrides.
 */
export class StoryManager {
  private readonly callbacks: StoryManagerCallbacks;
  private saveRef: GameSaveData;
  private globalSeenCutscenes: Record<string, boolean> = loadGlobalSeenCutscenes();
  private objectiveOverride: string | null = null;

  // Standalone chapter title card banner (independent of cutscene title cards)
  private cardTimer = 0;
  private cardDuration = 0;
  private activeCard: { eyebrow: string; title: string; subtitle: string } | null = null;

  constructor(initialSave: GameSaveData, callbacks: StoryManagerCallbacks = {}) {
    this.saveRef = initialSave;
    this.callbacks = callbacks;
    this.ensureSaveFields();
  }

  public bindSave(save: GameSaveData): void {
    this.saveRef = save;
    this.ensureSaveFields();
    this.objectiveOverride = null;
  }

  private ensureSaveFields(): void {
    if (!this.saveRef.storyChapterId) this.saveRef.storyChapterId = 'ch1_last_train';
    if (!this.saveRef.storyFlags) this.saveRef.storyFlags = {};
    if (!this.saveRef.seenCutscenes) this.saveRef.seenCutscenes = {};
    if (!this.saveRef.collectedNotes) this.saveRef.collectedNotes = [];
    if (!this.saveRef.creaturesSeen) this.saveRef.creaturesSeen = [];
    if (typeof this.saveRef.torchUnlocked !== 'boolean') {
      this.saveRef.torchUnlocked = Boolean(this.saveRef.storyFlags.met_haru);
    }
  }

  private persist(): void {
    writeSaveData(this.saveRef);
  }

  public resetForNewGame(freshSave: GameSaveData): void {
    this.saveRef = freshSave;
    this.saveRef.storyChapterId = 'ch1_last_train';
    this.saveRef.storyFlags = {};
    this.saveRef.seenCutscenes = {};
    this.saveRef.collectedNotes = [];
    this.saveRef.creaturesSeen = [];
    this.saveRef.torchUnlocked = false;
    this.objectiveOverride = 'Go to the hill shrine.';
    this.activeCard = null;
    this.cardTimer = 0;
    this.persist();
  }

  public getCurrentChapterId(): string {
    return this.saveRef.storyChapterId ?? 'ch1_last_train';
  }

  public setChapter(chapterId: string, showTitleCard = false): void {
    const ch = STORY_CHAPTERS.find((c) => c.id === chapterId);
    if (!ch) return;
    const changed = this.saveRef.storyChapterId !== chapterId;
    this.saveRef.storyChapterId = chapterId;
    this.persist();
    if (showTitleCard && changed) {
      this.showChapterCard(ch.cardEyebrow, ch.title, formatStoryText(ch.objectiveHint));
    }
  }

  public showChapterCard(eyebrow: string, title: string, subtitle = '', duration = 3.4): void {
    this.activeCard = {
      eyebrow: formatStoryText(eyebrow),
      title: formatStoryText(title),
      subtitle: formatStoryText(subtitle),
    };
    this.cardDuration = duration;
    this.cardTimer = duration;
    audioEngine.playSfx('chapter_card', undefined, 0.85, 0);
  }

  public update(dt: number): void {
    if (this.cardTimer > 0) {
      this.cardTimer = Math.max(0, this.cardTimer - dt);
      if (this.cardTimer <= 0) {
        this.activeCard = null;
      }
    }
  }

  public getActiveChapterCard(): ChapterCardState | null {
    if (!this.activeCard || this.cardTimer <= 0 || this.cardDuration <= 0) return null;
    const elapsed = this.cardDuration - this.cardTimer;
    const fadeIn = Math.min(1, elapsed / 0.45);
    const fadeOut = Math.min(1, this.cardTimer / 0.65);
    return {
      ...this.activeCard,
      opacity01: Math.max(0, Math.min(1, Math.min(fadeIn, fadeOut))),
    };
  }

  public hasFlag(flag: string): boolean {
    return Boolean(this.saveRef.storyFlags?.[flag]);
  }

  public setFlag(flag: string, value = true): void {
    this.ensureSaveFields();
    this.saveRef.storyFlags![flag] = value;
    if (flag === 'midpoint_seen' && value) {
      this.saveRef.storyChapterId = 'ch5_midpoint';
      const list = this.saveRef.collectedNotes!;
      if (!list.includes(HIDDEN_WISH_NOTE.id)) {
        list.push(HIDDEN_WISH_NOTE.id);
        this.callbacks.onToast?.(`Hidden Journal Page Unlocked: ${HIDDEN_WISH_NOTE.title}`);
      }
    }
    this.persist();
  }

  public isTorchUnlocked(): boolean {
    return Boolean(this.saveRef.torchUnlocked);
  }

  public unlockTorch(): void {
    if (this.saveRef.torchUnlocked) return;
    this.saveRef.torchUnlocked = true;
    this.persist();
    this.callbacks.onToast?.('Torch received from ' + NAMES.survivor + ' — press F or tap LIGHT.');
  }

  public areTutorialsUnlocked(): boolean {
    return Boolean(this.saveRef.storyFlags?.tutorials_unlocked);
  }

  public unlockTutorials(): void {
    this.setFlag('tutorials_unlocked', true);
    this.callbacks.onTutorialsUnlocked?.();
  }

  public setObjectiveOverride(text: string | null): void {
    this.objectiveOverride = text ? formatStoryText(text) : null;
  }

  public markCutsceneSeen(id: CutsceneId, updateSave = true): void {
    this.globalSeenCutscenes = markGlobalCutsceneSeen(id);
    if (updateSave) {
      this.ensureSaveFields();
      this.saveRef.seenCutscenes![id] = true;
      this.persist();
    }
  }

  public isCutsceneSeen(id: CutsceneId): boolean {
    return Boolean(this.saveRef.seenCutscenes?.[id] || this.globalSeenCutscenes[id]);
  }

  public getAllSeenCutscenes(): Record<string, boolean> {
    return {
      ...this.globalSeenCutscenes,
      ...(this.saveRef.seenCutscenes ?? {}),
    };
  }

  // =========================================================================
  // LORE NOTES (House 1: 6 notes, House 2: 5, House 3: 5, House 4: 5)
  // =========================================================================
  public collectNote(
    noteId: string,
    suppressToast = false
  ): { collectedNow: boolean; count: number; total: number; note?: LoreNoteDef } {
    this.ensureSaveFields();
    const def = ALL_LORE_NOTES.find((n) => n.id === noteId);
    const list = this.saveRef.collectedNotes!;
    if (!def) {
      return { collectedNow: false, count: list.length, total: ALL_LORE_NOTES.length };
    }
    const houseNotes =
      def.houseId === 'house4_mansion'
        ? HOUSE4_LORE_NOTES
        : def.houseId === 'house3_store'
          ? HOUSE3_LORE_NOTES
          : def.houseId === 'house2_garden'
            ? HOUSE2_LORE_NOTES
            : def.houseId === 'hidden'
              ? [HIDDEN_WISH_NOTE]
              : HOUSE1_LORE_NOTES;
    const countForHouse = () => houseNotes.filter((n) => list.includes(n.id)).length;
    if (list.includes(noteId)) {
      return { collectedNow: false, count: countForHouse(), total: houseNotes.length, note: formatLoreNote(def) };
    }
    list.push(noteId);
    this.persist();
    audioEngine.playSfx('note_pickup', undefined, 0.95, 0);
    const formatted = formatLoreNote(def);
    const hCount = countForHouse();
    const houseLabel =
      def.houseId === 'house4_mansion'
        ? 'House 4'
        : def.houseId === 'house3_store'
          ? 'House 3'
          : def.houseId === 'house2_garden'
            ? 'House 2'
            : def.houseId === 'hidden'
              ? 'Hidden Page'
              : 'Notes';
    if (!suppressToast) {
      this.callbacks.onToast?.(`New note: ${formatted.title} — ${houseLabel} ${hCount}/${houseNotes.length}`);
    }
    return {
      collectedNow: true,
      count: hCount,
      total: houseNotes.length,
      note: formatted,
    };
  }

  public getCollectedNoteIds(): Set<string> {
    this.ensureSaveFields();
    return new Set(this.saveRef.collectedNotes ?? []);
  }

  public getCollectedNotesCount(): number {
    return this.saveRef.collectedNotes?.length ?? 0;
  }

  public recordCreatureSeen(creatureId: string, showToast = true): boolean {
    this.ensureSaveFields();
    // Normalize legacy & archetype IDs so House 2/3/4 sleepers map cleanly
    const normalizedId =
      creatureId === 'house2_sleeper'
        ? 'hostess'
        : creatureId === 'house3_sleeper'
          ? 'crooner'
          : creatureId === 'house4_sleeper'
            ? 'collector'
            : creatureId === 'house1_sleeper' || creatureId === 'generic'
              ? 'house_sleeper'
              : creatureId === 'finale_boss'
                ? 'finale_pair'
                : creatureId;
    if (this.saveRef.creaturesSeen!.includes(normalizedId)) return false;
    this.saveRef.creaturesSeen!.push(normalizedId);
    this.persist();
    if (showToast) {
      const entry = CREATURE_JOURNAL_ENTRIES.find((c) => c.id === normalizedId);
      if (entry) {
        this.callbacks.onToast?.(
          `${NAMES.toasts.creatureJournalUnlocked} ${formatStoryText(entry.name)}`
        );
      }
    }
    return true;
  }

  // =========================================================================
  // ONE-SHOT STORY TRIGGERS (fire once, persisted, forceable from Dev)
  // =========================================================================
  public onEnterZone(zoneId: string, force = false): boolean {
    if (zoneId === 'urayama_hub') {
      const triggerKey = 'trig_enter_urayama_hub';
      if (!force && this.hasFlag(triggerKey)) return false;
      this.setFlag(triggerKey, true);
      this.setChapter('ch2_quiet_town', false);
      this.objectiveOverride = null;
      this.callbacks.onRequestCutscene?.('C2');
      return true;
    }
    return false;
  }

  public onFirstPickup(partId: string, force = false): boolean {
    const triggerKey = 'trig_first_pickup';
    if (!force && this.hasFlag(triggerKey)) return false;
    this.setFlag(triggerKey, true);
    this.setFlag(`picked_${partId}`, true);
    this.callbacks.onToast?.(
      formatStoryText('First relay part found! Bring parts back to {survivor} on Urayama Hill.')
    );
    return true;
  }

  public onHouseEntered(houseId: string, force = false): boolean {
    if (houseId === 'house1') {
      const triggerKey = 'trig_house1_entered';
      if (!force && this.hasFlag(triggerKey)) return false;
      this.setFlag(triggerKey, true);
      this.setChapter('ch3_house1', false);
      this.objectiveOverride = null;
      this.callbacks.onRequestCutscene?.('C3');
      return true;
    }
    if (houseId === 'house2_garden') {
      const triggerKey = 'trig_house2_entered';
      if (!force && this.hasFlag(triggerKey)) return false;
      this.setFlag(triggerKey, true);
      this.objectiveOverride = null;
      this.callbacks.onRequestCutscene?.('C3_2');
      return true;
    }
    if (houseId === 'house3_store') {
      const triggerKey = 'trig_house3_entered';
      if (!force && this.hasFlag(triggerKey)) return false;
      this.setFlag(triggerKey, true);
      this.objectiveOverride = null;
      this.callbacks.onRequestCutscene?.('C3_3');
      return true;
    }
    if (houseId === 'house4_mansion' || houseId === 'house4') {
      const triggerKey = 'trig_house4_entered';
      if (!force && this.hasFlag(triggerKey)) return false;
      this.setFlag(triggerKey, true);
      this.objectiveOverride = null;
      this.callbacks.onRequestCutscene?.('C3_4');
      return true;
    }
    return false;
  }

  public onCreatureSeen(creatureId: string, force = false): boolean {
    this.recordCreatureSeen(creatureId);
    if (creatureId === 'house_sleeper' || creatureId === 'house1_sleeper') {
      this.recordCreatureSeen('house_sleeper');
      const triggerKey = 'trig_c4_smile';
      if (!force && this.hasFlag(triggerKey)) return false;
      this.setFlag(triggerKey, true);
      this.setChapter('ch4_the_smile', false);
      this.callbacks.onRequestCutscene?.('C4');
      return true;
    }
    return false;
  }

  public onCreatureWake(creatureId: string, force = false): boolean {
    this.recordCreatureSeen(creatureId === 'house1_sleeper' ? 'house_sleeper' : creatureId);
    const wakeKey = 'trig_first_creature_wake';
    const firstWake = !this.hasFlag(wakeKey);
    if (firstWake || force) {
      this.setFlag(wakeKey, true);
    }
    // Only auto-trigger C4 for House 1 sleeper
    if ((creatureId === 'house_sleeper' || creatureId === 'house1_sleeper') && (!this.hasFlag('trig_c4_smile') || force)) {
      this.setFlag('trig_c4_smile', true);
      this.setChapter('ch4_the_smile', false);
      this.callbacks.onRequestCutscene?.('C4');
      return true;
    }
    return firstWake;
  }

  public onPartAttached(totalDelivered: number, repairProgress: number, force = false): boolean {
    const triggerKey = 'trig_first_part_attached';
    if (!force && this.hasFlag(triggerKey)) return false;
    this.setFlag(triggerKey, true);
    this.callbacks.onToast?.(
      `Relay core synchronized (${totalDelivered} parts attached · Repair ${repairProgress}/${GAME_CONFIG.hub.totalRepairStages}).`
    );
    return true;
  }

  public onHouseComplete(houseId: string, repairProgress: number, force = false): boolean {
    const triggerKey = `trig_house_complete_${houseId}`;
    if (!force && this.hasFlag(triggerKey)) return false;
    this.setFlag(triggerKey, true);
    if (repairProgress >= 6) {
      this.setChapter('ch6_finale', true);
      this.callbacks.onRequestCutscene?.('C6');
    } else if (houseId === 'house4_mansion' || repairProgress === 4) {
      const survivorLine = formatStoryText(
        '{survivor}: "Three left. The next house is the cleanest... and the hardest to leave."'
      );
      this.showChapterCard(
        'Relay Stage 4/6',
        `${NAMES.houses.house4} Cleared`,
        survivorLine
      );
      this.callbacks.onToast?.(survivorLine);
    } else if (houseId === 'house3_store' || repairProgress >= 3) {
      this.setChapter('ch5_midpoint', false);
      this.callbacks.onRequestCutscene?.('C5');
    } else if (houseId === 'house2_garden') {
      this.showChapterCard(
        'Relay Stage 2/6',
        `${NAMES.houses.house2} Cleared`,
        `${NAMES.houses.house3} is now unlocked!`
      );
    } else {
      this.showChapterCard(
        'Relay Restored',
        `${NAMES.houses.house1} Cleared`,
        `${NAMES.houses.house2} is now unlocked!`
      );
    }
    return true;
  }

  public onNightStart(force = false): boolean {
    this.recordCreatureSeen('night_patrol');
    const triggerKey = 'trig_first_night';
    if (!force && this.hasFlag(triggerKey)) return false;
    this.setFlag(triggerKey, true);
    this.showChapterCard(
      'Nightfall',
      'The Streets Awaken',
      'Get back to Urayama Shrine before they find you.'
    );
    return true;
  }

  /** Dev button helper to force-fire any story trigger immediately. */
  public forceTrigger(name: StoryTriggerName): boolean {
    switch (name) {
      case 'onEnterZone':
        return this.onEnterZone('urayama_hub', true);
      case 'onFirstPickup':
        return this.onFirstPickup('dev_part', true);
      case 'onHouseEntered':
        return this.onHouseEntered('house1', true);
      case 'onCreatureSeen':
        return this.onCreatureSeen('house_sleeper', true);
      case 'onCreatureWake':
        return this.onCreatureWake('house_sleeper', true);
      case 'onPartAttached':
        return this.onPartAttached(1, this.saveRef.repairProgress, true);
      case 'onHouseComplete':
        return this.onHouseComplete('house1', Math.max(1, this.saveRef.repairProgress), true);
      case 'onNightStart':
        return this.onNightStart(true);
    }
  }

  // =========================================================================
  // STORY-DRIVEN OBJECTIVE & WAYPOINT OVERRIDES
  // =========================================================================
  public getStoryObjectiveOverride(defaultObjective: string): string {
    if (!this.hasFlag('met_haru') && !this.hasFlag('trig_enter_urayama_hub')) {
      return this.objectiveOverride ?? 'Go to the hill shrine.';
    }
    if (this.objectiveOverride && !this.hasFlag('entered_house1') && !this.hasFlag('trig_house1_entered')) {
      return this.objectiveOverride;
    }
    return defaultObjective;
  }

  public getStoryWaypointOverride(defaultWaypoint: WaypointTarget): WaypointTarget {
    // Chapter 1 (before meeting Haru on the hill): always guide player to Urayama Shrine!
    if (!this.hasFlag('met_haru') && !this.hasFlag('trig_enter_urayama_hub')) {
      const hub = GAME_CONFIG.hub.shrineCenter;
      return {
        kind: 'hub',
        id: 'urayama_hub',
        label: NAMES.hubShrine,
        x: hub.x,
        z: hub.z,
      };
    }
    return defaultWaypoint;
  }

  public getJournalSnapshot(currentObjectiveText: string): JournalSnapshot {
    this.ensureSaveFields();
    const curId = this.getCurrentChapterId();
    const curIdx = Math.max(
      0,
      STORY_CHAPTERS.findIndex((c) => c.id === curId)
    );
    const formattedChapters = STORY_CHAPTERS.map((ch) => ({
      ...ch,
      title: formatStoryText(ch.title),
      summary: formatStoryText(ch.summary),
      objectiveHint: formatStoryText(ch.objectiveHint),
    }));
    const unlockedChapters = formattedChapters.slice(0, curIdx + 1);

    const collectedIds = new Set(this.saveRef.collectedNotes ?? []);
    const wishUnlocked = this.hasFlag('midpoint_seen') || collectedIds.has(HIDDEN_WISH_NOTE.id);
    if (wishUnlocked) collectedIds.add(HIDDEN_WISH_NOTE.id);
    const collectedNotes = ALL_LORE_NOTES.filter((n) => collectedIds.has(n.id)).map(formatLoreNote);
    const house1NotesCollected = HOUSE1_LORE_NOTES.filter((n) => collectedIds.has(n.id)).length;
    const house2NotesCollected = HOUSE2_LORE_NOTES.filter((n) => collectedIds.has(n.id)).length;
    const house3NotesCollected = HOUSE3_LORE_NOTES.filter((n) => collectedIds.has(n.id)).length;
    const house4NotesCollected = HOUSE4_LORE_NOTES.filter((n) => collectedIds.has(n.id)).length;
    const wishNote = wishUnlocked ? formatLoreNote(HIDDEN_WISH_NOTE) : null;

    const seenCreaturesSet = new Set(
      (this.saveRef.creaturesSeen ?? []).map((id) =>
        id === 'house2_sleeper'
          ? 'hostess'
          : id === 'house3_sleeper'
            ? 'crooner'
            : id === 'house4_sleeper'
              ? 'collector'
              : id === 'house1_sleeper' || id === 'generic'
                ? 'house_sleeper'
                : id === 'finale_boss'
                  ? 'finale_pair'
                  : id
      )
    );
    const allCreatureEntries = CREATURE_JOURNAL_ENTRIES.map((c) => ({
      ...c,
      name: formatStoryText(c.name),
      subtitle: formatStoryText(c.subtitle),
      habitat: formatStoryText(c.habitat),
      loreLines: [
        formatStoryText(c.loreLines[0]),
        formatStoryText(c.loreLines[1]),
        formatStoryText(c.loreLines[2]),
      ] as [string, string, string],
      behaviorNotes: formatStoryText(c.behaviorNotes),
      weaknessHint: formatStoryText(c.weaknessHint),
      survivalTip: formatStoryText(c.survivalTip),
    }));
    const creaturesSeen = allCreatureEntries.filter((c) => seenCreaturesSet.has(c.id));

    const metHaru = this.hasFlag('met_haru') || this.hasFlag('trig_enter_urayama_hub');
    const enteredH1 = this.hasFlag('entered_house1') || this.hasFlag('trig_house1_entered');
    const enteredH2 = this.hasFlag('entered_house2') || this.hasFlag('trig_house2_entered');
    const enteredH3 = this.hasFlag('entered_house3') || this.hasFlag('trig_house3_entered');
    const enteredH4 = this.hasFlag('entered_house4') || this.hasFlag('trig_house4_entered');
    const sawCreature = this.hasFlag('saw_creature') || this.hasFlag('trig_c4_smile');
    const house1Done = this.saveRef.repairProgress >= 1;
    const house2Done = this.saveRef.repairProgress >= 2;
    const house3Done = this.saveRef.repairProgress >= 3;
    const house4Done = this.saveRef.repairProgress >= 4;

    const activeObjectives = [
      {
        id: 'obj_hill',
        text: `Reach ${NAMES.hubShrine} and meet ${NAMES.survivor}.`,
        done: metHaru,
        current: !metHaru,
      },
      {
        id: 'obj_h1',
        text: `Enter ${NAMES.houses.house1} quietly and collect all 3 relay parts.`,
        done: house1Done,
        current: metHaru && !house1Done,
      },
      {
        id: 'obj_h2',
        text: `Enter ${NAMES.houses.house2} and collect all 4 relay parts.`,
        done: house2Done,
        current: house1Done && !house2Done,
      },
      {
        id: 'obj_h3',
        text: `Enter ${NAMES.houses.house3} and collect all 5 relay parts.`,
        done: house3Done,
        current: house2Done && !house3Done,
      },
      {
        id: 'obj_h4',
        text: `Infiltrate ${NAMES.houses.house4}, evade security, and collect all 7 relay parts.`,
        done: house4Done,
        current: house3Done && !house4Done,
      },
      {
        id: 'obj_parts',
        text: house4Done ? 'Prepare for the remaining houses.' : currentObjectiveText,
        done: false,
        current:
          (enteredH1 && !house1Done) ||
          (enteredH2 && !house2Done) ||
          (enteredH3 && !house3Done) ||
          (enteredH4 && !house4Done) ||
          house4Done,
      },
      {
        id: 'obj_notes',
        text: `Investigate ${NAMES.town} — H1 (${house1NotesCollected}/${HOUSE1_LORE_NOTES.length}) · H2 (${house2NotesCollected}/${HOUSE2_LORE_NOTES.length}) · H3 (${house3NotesCollected}/${HOUSE3_LORE_NOTES.length}) · H4 (${house4NotesCollected}/${HOUSE4_LORE_NOTES.length}).`,
        done: collectedNotes.length >= ALL_LORE_NOTES.length,
        current: sawCreature && collectedNotes.length < ALL_LORE_NOTES.length,
      },
    ];

    return {
      currentChapterId: curId,
      unlockedChapters,
      allChapters: formattedChapters,
      collectedNotes,
      totalNotesCount: ALL_LORE_NOTES.length,
      house1NotesCollected,
      house1NotesTotal: HOUSE1_LORE_NOTES.length,
      house2NotesCollected,
      house2NotesTotal: HOUSE2_LORE_NOTES.length,
      house3NotesCollected,
      house3NotesTotal: HOUSE3_LORE_NOTES.length,
      house4NotesCollected,
      house4NotesTotal: HOUSE4_LORE_NOTES.length,
      wishUnlocked,
      wishNote,
      collectedNoteIds: Array.from(collectedIds),
      activeObjectives,
      creaturesSeen,
      allCreatureEntries,
      creaturesSeenIds: Array.from(seenCreaturesSet),
      seenCutscenes: this.getAllSeenCutscenes(),
      storyFlags: { ...(this.saveRef.storyFlags ?? {}) },
      torchUnlocked: this.isTorchUnlocked(),
    };
  }
}
