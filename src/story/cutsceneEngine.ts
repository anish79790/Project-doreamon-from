import * as THREE from 'three';
import { formatStoryText, NAMES } from '../config/names';
import { audioEngine } from '../systems/audioEngine';
import {
  CutsceneStagingProps,
  CutsceneTrainActor,
  ICutsceneActor,
  StylisedKidActor,
} from './cutsceneActors';
import type {
  ActiveSubtitleView,
  ActiveTitleCardView,
  ActorTrack,
  CameraKeyframe,
  CutsceneEventCue,
  CutsceneId,
  CutsceneSnapshot,
  CutsceneTimeline,
  EasingName,
  LightOverrideCue,
} from './cutsceneTypes';

import c1Data from './cutscenes/c1_train_arrival.json';
import c2Data from './cutscenes/c2_the_hill.json';
import c3Data from './cutscenes/c3_the_first_door.json';
import c3_2Data from './cutscenes/c3_2_garden_house.json';
import c3_3Data from './cutscenes/c3_3_corner_store.json';
import c3_4Data from './cutscenes/c3_4_hilltop_mansion.json';
import c4Data from './cutscenes/c4_the_smile.json';
import c5Data from './cutscenes/c5_midpoint.json';
import c6Data from './cutscenes/c6_finale.json';

export const CUTSCENE_REGISTRY: Record<CutsceneId, CutsceneTimeline> = {
  C1: c1Data as unknown as CutsceneTimeline,
  C2: c2Data as unknown as CutsceneTimeline,
  C3: c3Data as unknown as CutsceneTimeline,
  C3_2: c3_2Data as unknown as CutsceneTimeline,
  C3_3: c3_3Data as unknown as CutsceneTimeline,
  C3_4: c3_4Data as unknown as CutsceneTimeline,
  C4: c4Data as unknown as CutsceneTimeline,
  C5: c5Data as unknown as CutsceneTimeline,
  C6: c6Data as unknown as CutsceneTimeline,
};

export const CUTSCENE_LIST: CutsceneTimeline[] = [
  CUTSCENE_REGISTRY.C1,
  CUTSCENE_REGISTRY.C2,
  CUTSCENE_REGISTRY.C3,
  CUTSCENE_REGISTRY.C3_2,
  CUTSCENE_REGISTRY.C3_3,
  CUTSCENE_REGISTRY.C3_4,
  CUTSCENE_REGISTRY.C4,
  CUTSCENE_REGISTRY.C5,
  CUTSCENE_REGISTRY.C6,
];

export interface CutscenePlayOptions {
  galleryMode?: boolean;
  /** Optional custom completion callback for this specific playback */
  onDone?: (skipped: boolean) => void;
}

export interface CutsceneEngineCallbacks {
  onBeforeStart?: (timeline: CutsceneTimeline, galleryMode: boolean) => void;
  onEvent?: (evt: CutsceneEventCue, timeline: CutsceneTimeline, galleryMode: boolean) => void;
  onLightOverride?: (override: LightOverrideCue | null, sceneKind: 'outdoor' | 'house1' | 'house3' | 'house4') => void;
  onCreatureHeadTilt?: (radians: number) => void;
  onComplete?: (timeline: CutsceneTimeline, skipped: boolean, galleryMode: boolean) => void;
  getCreatureHeadWorldPos?: (out: THREE.Vector3) => THREE.Vector3 | null;
}

interface QueuedPlayback {
  id: CutsceneId;
  options: CutscenePlayOptions;
}

function applyEasing(u: number, ease: EasingName = 'easeInOut'): number {
  const t = THREE.MathUtils.clamp(u, 0, 1);
  switch (ease) {
    case 'cut':
      return 0;
    case 'linear':
      return t;
    case 'easeIn':
      return t * t;
    case 'easeOut':
      return 1 - (1 - t) * (1 - t);
    case 'easeInOut':
    default:
      return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  }
}

function lerpAngle(a: number, b: number, u: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * u;
}

const _camPos = new THREE.Vector3();
const _camLook = new THREE.Vector3();
const _tmpV = new THREE.Vector3();
const _tmpCreatureHead = new THREE.Vector3();
const _tmpColorA = new THREE.Color();
const _tmpColorB = new THREE.Color();

/**
 * In-engine data-driven Cutscene Player.
 * Drives camera (eased keys + Catmull-Rom splines, lookAt, FOV, shake),
 * actors behind ICutsceneActor, typewriter subtitles with procedural voice blips,
 * procedural audio cues, fades, 2.35:1 letterbox bars, light overrides,
 * title cards, timeline events, queueing, and Dev scrubber / 3D camera path visualizer.
 */
export class CutsceneEngine {
  private readonly callbacks: CutsceneEngineCallbacks;
  private outdoorScene: THREE.Scene | null = null;
  private indoorScene: THREE.Scene | null = null;

  private readonly actors: Record<'player' | 'survivor' | 'train', ICutsceneActor>;
  private readonly actorIdList: Array<'player' | 'survivor' | 'train'> = ['player', 'survivor', 'train'];
  private readonly usedActorIds = new Set<string>();
  private readonly lightCueScratch: LightOverrideCue = { t: 0, phase: 'day' };
  private readonly staging: CutsceneStagingProps;

  private activeTimeline: CutsceneTimeline | null = null;
  private activeOptions: CutscenePlayOptions = {};
  private readonly queue: QueuedPlayback[] = [];

  private timeSec = 0;
  private paused = false;
  private speed: 0.5 | 1 | 2 = 1;
  private letterbox01 = 0;
  private fade01 = 0;
  private fadeColor = '#0d0f14';

  private firedAudioIndices = new Set<number>();
  private firedEventIndices = new Set<number>();
  private firedTitleCardIndices = new Set<number>();

  // Subtitle typewriter state
  private activeSubId: string | null = null;
  private subCharFloat = 0;
  private subLastBlipChars = 0;
  private waitingForTap = false;

  // Dev 3D camera path visualizer
  private showCameraPath = false;
  private debugPathGroup: THREE.Group | null = null;
  private debugPathGeos: THREE.BufferGeometry[] = [];
  private debugPathMats: THREE.Material[] = [];

  // Cached splines per splineId for current timeline
  private splineCache = new Map<
    string,
    { posCurve: THREE.CatmullRomCurve3; lookCurve: THREE.CatmullRomCurve3; startIdx: number; endIdx: number }
  >();

  constructor(callbacks: CutsceneEngineCallbacks = {}) {
    this.callbacks = callbacks;
    this.actors = {
      player: new StylisedKidActor('player'),
      survivor: new StylisedKidActor('survivor'),
      train: new CutsceneTrainActor(),
    };
    for (const actor of Object.values(this.actors)) {
      actor.setVisible(false);
    }
    this.staging = new CutsceneStagingProps(NAMES.town, NAMES.mascot);
  }

  public attachOutdoorScene(scene: THREE.Scene): void {
    this.outdoorScene = scene;
    scene.add(this.staging.outdoorGroup);
  }

  public attachIndoorScene(scene: THREE.Scene | null): void {
    if (this.indoorScene && this.staging.indoorGroup.parent === this.indoorScene) {
      this.indoorScene.remove(this.staging.indoorGroup);
    }
    this.indoorScene = scene;
    if (scene) {
      scene.add(this.staging.indoorGroup);
    }
  }

  public isActive(): boolean {
    return this.activeTimeline !== null;
  }

  public getActiveTimeline(): CutsceneTimeline | null {
    return this.activeTimeline;
  }

  public getActiveId(): CutsceneId | null {
    return this.activeTimeline?.id ?? null;
  }

  public isGalleryMode(): boolean {
    return Boolean(this.activeOptions.galleryMode);
  }

  public isPaused(): boolean {
    return this.paused;
  }

  public getSpeed(): 0.5 | 1 | 2 {
    return this.speed;
  }

  public setPaused(p: boolean): void {
    this.paused = p;
  }

  public togglePaused(): void {
    this.paused = !this.paused;
  }

  public setSpeed(sp: 0.5 | 1 | 2): void {
    this.speed = sp;
  }

  public setShowCameraPath(show: boolean): void {
    this.showCameraPath = show;
    this.rebuildCameraPathVisual();
  }

  public toggleCameraPath(): void {
    this.setShowCameraPath(!this.showCameraPath);
  }

  /** Play immediately (replaces current playback if any) or enqueue if requested. */
  public play(id: CutsceneId, options: CutscenePlayOptions = {}): boolean {
    const timeline = CUTSCENE_REGISTRY[id];
    if (!timeline) return false;
    if (timeline.isStub || timeline.durationSec <= 0 || timeline.cameraKeys.length === 0) {
      // Stub cutscenes (C5/C6) fire their metadata hook gracefully and complete immediately
      this.callbacks.onComplete?.(timeline, false, Boolean(options.galleryMode));
      options.onDone?.(false);
      return false;
    }

    if (this.activeTimeline) {
      this.cleanupCurrentPlayback(false);
    }
    this.beginTimeline(timeline, options);
    return true;
  }

  /** Enqueue back-to-back cutscene playback (plays immediately if idle). */
  public enqueue(id: CutsceneId, options: CutscenePlayOptions = {}): boolean {
    if (!this.activeTimeline) {
      return this.play(id, options);
    }
    const timeline = CUTSCENE_REGISTRY[id];
    if (!timeline || timeline.isStub) return false;
    this.queue.push({ id, options });
    return true;
  }

  private beginTimeline(timeline: CutsceneTimeline, options: CutscenePlayOptions): void {
    this.activeTimeline = timeline;
    this.activeOptions = options;
    this.timeSec = 0;
    this.paused = false;
    this.letterbox01 = timeline.letterbox ? 0.12 : 0;
    this.fade01 = timeline.fades[0]?.alpha ?? 0;
    this.fadeColor = timeline.fades[0]?.color ?? '#0d0f14';
    this.firedAudioIndices.clear();
    this.firedEventIndices.clear();
    this.firedTitleCardIndices.clear();
    this.activeSubId = null;
    this.subCharFloat = 0;
    this.subLastBlipChars = 0;
    this.waitingForTap = false;

    this.callbacks.onBeforeStart?.(timeline, Boolean(options.galleryMode));

    const targetScene = timeline.scene !== 'outdoor' ? this.indoorScene : this.outdoorScene;
    if (targetScene) {
      for (const actor of Object.values(this.actors)) {
        if (actor.root.parent !== targetScene) {
          actor.root.parent?.remove(actor.root);
          targetScene.add(actor.root);
        }
        actor.setVisible(false);
      }
    }

    this.staging.reset();
    if (timeline.scene === 'outdoor') {
      this.staging.outdoorGroup.visible = timeline.id === 'C1';
    } else {
      this.staging.indoorGroup.visible = timeline.id === 'C3' || timeline.id === 'C4';
    }

    this.buildSplineCache(timeline);
    this.rebuildCameraPathVisual();
  }

  private buildSplineCache(timeline: CutsceneTimeline): void {
    this.splineCache.clear();
    const keys = timeline.cameraKeys;
    let i = 0;
    while (i < keys.length) {
      const sid = keys[i].splineId;
      if (!sid) {
        i++;
        continue;
      }
      let j = i;
      while (j + 1 < keys.length && keys[j + 1].splineId === sid) {
        j++;
      }
      if (j - i >= 2) {
        const posPts: THREE.Vector3[] = [];
        const lookPts: THREE.Vector3[] = [];
        for (let k = i; k <= j; k++) {
          posPts.push(new THREE.Vector3(...keys[k].pos));
          lookPts.push(new THREE.Vector3(...keys[k].lookAt));
        }
        this.splineCache.set(sid, {
          posCurve: new THREE.CatmullRomCurve3(posPts, false, 'catmullrom', 0.4),
          lookCurve: new THREE.CatmullRomCurve3(lookPts, false, 'catmullrom', 0.4),
          startIdx: i,
          endIdx: j,
        });
      }
      i = j + 1;
    }
  }

  private disposeCameraPathVisual(): void {
    if (this.debugPathGroup) {
      this.debugPathGroup.parent?.remove(this.debugPathGroup);
      this.debugPathGroup = null;
    }
    for (const g of this.debugPathGeos) g.dispose();
    for (const m of this.debugPathMats) m.dispose();
    this.debugPathGeos = [];
    this.debugPathMats = [];
  }

  private rebuildCameraPathVisual(): void {
    this.disposeCameraPathVisual();
    if (!this.showCameraPath || !this.activeTimeline) return;
    const targetScene =
      this.activeTimeline.scene === 'house1' ? this.indoorScene : this.outdoorScene;
    if (!targetScene) return;

    const grp = new THREE.Group();
    grp.name = 'cutscene_debug_camera_path';
    const samplePts: THREE.Vector3[] = [];
    const steps = 80;
    const dur = Math.max(0.1, this.activeTimeline.durationSec);
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * dur;
      const p = new THREE.Vector3();
      const l = new THREE.Vector3();
      this.evaluateCameraAt(this.activeTimeline, t, p, l);
      samplePts.push(p);
    }

    const lineGeo = new THREE.BufferGeometry().setFromPoints(samplePts);
    const lineMat = new THREE.LineBasicMaterial({ color: '#38bdf8' });
    this.debugPathGeos.push(lineGeo);
    this.debugPathMats.push(lineMat);
    grp.add(new THREE.Line(lineGeo, lineMat));

    const sphereGeo = new THREE.SphereGeometry(0.12, 10, 8);
    const sphereMat = new THREE.MeshBasicMaterial({ color: '#facc15' });
    const lookLineMat = new THREE.LineBasicMaterial({ color: '#f472b6' });
    this.debugPathGeos.push(sphereGeo);
    this.debugPathMats.push(sphereMat, lookLineMat);

    for (const key of this.activeTimeline.cameraKeys) {
      const m = new THREE.Mesh(sphereGeo, sphereMat);
      m.position.set(...key.pos);
      grp.add(m);

      const dir = new THREE.Vector3(...key.lookAt)
        .sub(m.position)
        .normalize()
        .multiplyScalar(1.2)
        .add(m.position);
      const lGeo = new THREE.BufferGeometry().setFromPoints([m.position.clone(), dir]);
      this.debugPathGeos.push(lGeo);
      grp.add(new THREE.Line(lGeo, lookLineMat));
    }

    targetScene.add(grp);
    this.debugPathGroup = grp;
  }

  /** Tap anywhere during a cutscene: finishes typewriter immediately or advances past current dialogue beat. */
  public tapAdvance(): void {
    if (!this.activeTimeline) return;
    const subCue = this.getActiveSubtitleCue(this.activeTimeline, this.timeSec);
    if (!subCue) return;
    const fullText = formatStoryText(subCue.text);
    if (Math.floor(this.subCharFloat) < fullText.length) {
      // First tap completes current line immediately
      this.subCharFloat = fullText.length;
      this.subLastBlipChars = fullText.length;
      return;
    }
    // Second tap advances past current subtitle beat
    this.waitingForTap = false;
    const nextT = Math.min(this.activeTimeline.durationSec - 0.05, subCue.t + subCue.duration + 0.02);
    if (nextT > this.timeSec) {
      this.advanceToTime(nextT, true);
    }
  }

  /** Skip active cutscene cleanly (fires remaining unfired flags/objectives/unlocks and restores state). */
  public skip(): void {
    if (!this.activeTimeline) return;
    const timeline = this.activeTimeline;
    const opts = this.activeOptions;
    const galleryMode = Boolean(opts.galleryMode);

    // Fire all remaining stateful gameplay events so skipping never soft-locks story/torch/flags
    if (timeline.events) {
      for (let i = 0; i < timeline.events.length; i++) {
        if (!this.firedEventIndices.has(i)) {
          this.firedEventIndices.add(i);
          const evt = timeline.events[i];
          if (
            evt.kind === 'set_flag' ||
            evt.kind === 'set_objective' ||
            evt.kind === 'unlock_torch' ||
            evt.kind === 'unlock_tutorials'
          ) {
            this.callbacks.onEvent?.(evt, timeline, galleryMode);
          }
        }
      }
    }

    this.finishCurrentPlayback(true);
  }

  /** Hard-stop without firing remaining events (e.g. Back to Main Menu). */
  public stop(): void {
    this.queue.length = 0;
    if (!this.activeTimeline) return;
    this.cleanupCurrentPlayback(true);
  }

  /** Dev scrubber: jump directly to timestamp t. */
  public scrubTo(tSec: number): void {
    if (!this.activeTimeline) return;
    const clamped = THREE.MathUtils.clamp(tSec, 0, this.activeTimeline.durationSec);
    const movingBackward = clamped < this.timeSec;
    if (movingBackward) {
      this.firedAudioIndices.clear();
      this.firedEventIndices.clear();
      this.firedTitleCardIndices.clear();
      this.staging.reset();
      if (this.activeTimeline.scene === 'outdoor') {
        this.staging.outdoorGroup.visible = this.activeTimeline.id === 'C1';
      } else {
        this.staging.indoorGroup.visible =
          this.activeTimeline.id === 'C3' || this.activeTimeline.id === 'C4';
      }
      this.callbacks.onCreatureHeadTilt?.(0);
    }
    this.waitingForTap = false;
    this.timeSec = clamped;
    this.syncEventsUpTo(this.activeTimeline, clamped, true);
    this.activeSubId = null;
    this.subCharFloat = 9999;
  }

  /** Dev step-by-step control (deltaSec can be positive or negative, e.g. +0.5 / -0.5). */
  public step(deltaSec: number): void {
    if (!this.activeTimeline) return;
    this.paused = true;
    this.scrubTo(this.timeSec + deltaSec);
  }

  private advanceToTime(targetSec: number, silentAudio: boolean): void {
    if (!this.activeTimeline) return;
    this.timeSec = THREE.MathUtils.clamp(targetSec, 0, this.activeTimeline.durationSec);
    this.syncEventsUpTo(this.activeTimeline, this.timeSec, silentAudio);
  }

  private syncEventsUpTo(timeline: CutsceneTimeline, t: number, suppressOneShotSfx: boolean): void {
    const galleryMode = Boolean(this.activeOptions.galleryMode);

    if (timeline.audioCues) {
      for (let i = 0; i < timeline.audioCues.length; i++) {
        if (this.firedAudioIndices.has(i)) continue;
        const cue = timeline.audioCues[i];
        if (t >= cue.t) {
          this.firedAudioIndices.add(i);
          if (cue.musicLayer) {
            audioEngine.setCutsceneMusicOverride(cue.musicLayer);
          }
          if (cue.sfx && !suppressOneShotSfx) {
            audioEngine.playSfx(cue.sfx, undefined, cue.volume ?? 0.9, 0);
          }
        }
      }
    }

    if (timeline.titleCards) {
      for (let i = 0; i < timeline.titleCards.length; i++) {
        if (this.firedTitleCardIndices.has(i)) continue;
        const card = timeline.titleCards[i];
        if (t >= card.t) {
          this.firedTitleCardIndices.add(i);
          if (card.playSound && !suppressOneShotSfx) {
            audioEngine.playSfx('chapter_card', undefined, 0.85, 0);
          }
        }
      }
    }

    if (timeline.events) {
      for (let i = 0; i < timeline.events.length; i++) {
        if (this.firedEventIndices.has(i)) continue;
        const evt = timeline.events[i];
        if (t >= evt.t) {
          this.firedEventIndices.add(i);
          this.handleInternalEvent(evt);
          this.callbacks.onEvent?.(evt, timeline, galleryMode);
        }
      }
    }
  }

  private handleInternalEvent(evt: CutsceneEventCue): void {
    if (evt.kind === 'lamp_flicker') {
      this.staging.triggerLampFlicker();
    } else if (evt.kind === 'creature_head_tilt') {
      const rad = typeof evt.value === 'number' ? evt.value : 0.45;
      this.callbacks.onCreatureHeadTilt?.(rad);
    } else if (evt.kind === 'torch_beam') {
      const intensity = typeof evt.value === 'number' ? evt.value : 4.0;
      const headPos = this.callbacks.getCreatureHeadWorldPos?.(_tmpCreatureHead) ?? null;
      this.staging.setC4TorchBeam(intensity, headPos ?? undefined);
    }
  }

  /**
   * Main per-frame update. Applies cutscene camera pose, actor positions/animations,
   * light overrides, subtitles, fades, and letterbox state.
   */
  public update(dt: number, camera: THREE.PerspectiveCamera, externallyPaused = false): void {
    const timeline = this.activeTimeline;
    if (!timeline) return;

    const effectivePaused = this.paused || externallyPaused;
    if (!effectivePaused && !this.waitingForTap) {
      this.timeSec += dt * this.speed;
    }

    if (this.timeSec >= timeline.durationSec) {
      this.syncEventsUpTo(timeline, timeline.durationSec, false);
      this.finishCurrentPlayback(false);
      return;
    }

    // Fire audio, title card sounds, and timeline events
    this.syncEventsUpTo(timeline, this.timeSec, false);

    // Smooth 2.35:1 letterbox lerp
    const targetBar = timeline.letterbox ? 1 : 0;
    this.letterbox01 = THREE.MathUtils.damp(this.letterbox01, targetBar, 9.0, dt);

    // Evaluate camera + FOV + shakes
    const fov = this.evaluateCameraAt(timeline, this.timeSec, _camPos, _camLook);
    this.applyCameraShake(timeline, this.timeSec, _camPos);
    camera.position.copy(_camPos);
    camera.lookAt(_camLook);
    if (Math.abs(camera.fov - fov) > 0.05) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }

    // Evaluate actors
    this.updateActors(timeline, this.timeSec, effectivePaused ? 0 : dt * this.speed);

    // Update temporary staging props (swinging sign, flickering lamps, C4 torch beam)
    this.staging.update(effectivePaused ? 0 : dt, this.timeSec);

    // Evaluate fades
    this.evaluateFade(timeline, this.timeSec);

    // Evaluate light overrides
    if (timeline.lightOverrides && timeline.lightOverrides.length > 0) {
      const lo = this.evaluateLightOverride(timeline.lightOverrides, this.timeSec);
      this.callbacks.onLightOverride?.(lo, timeline.scene);
    }

    // Evaluate subtitle typewriter + procedural talk blips
    const subCue = this.getActiveSubtitleCue(timeline, this.timeSec);
    if (subCue) {
      const fullText = formatStoryText(subCue.text);
      if (this.activeSubId !== subCue.id) {
        this.activeSubId = subCue.id;
        this.subCharFloat = 0;
        this.subLastBlipChars = 0;
        this.waitingForTap = false;
      }
      if (!effectivePaused) {
        this.subCharFloat = Math.min(fullText.length, this.subCharFloat + dt * 36 * this.speed);
        const curChars = Math.floor(this.subCharFloat);
        if (curChars > this.subLastBlipChars) {
          const ch = fullText[curChars - 1];
          if (ch && ch !== ' ' && ch !== '.' && curChars - this.subLastBlipChars >= 2) {
            audioEngine.playTalkBlip(subCue.speakerKey);
            this.subLastBlipChars = curChars;
          }
        }
      }
      if (subCue.waitForTap && this.timeSec >= subCue.t + subCue.duration - 0.04) {
        this.waitingForTap = true;
      }
    } else {
      this.activeSubId = null;
      this.waitingForTap = false;
    }
  }

  private evaluateCameraAt(
    timeline: CutsceneTimeline,
    t: number,
    outPos: THREE.Vector3,
    outLook: THREE.Vector3
  ): number {
    const keys = timeline.cameraKeys;
    if (keys.length === 0) return 65;
    if (keys.length === 1 || t <= keys[0].t) {
      outPos.set(...keys[0].pos);
      outLook.set(...keys[0].lookAt);
      return keys[0].fov ?? 65;
    }
    const last = keys[keys.length - 1];
    if (t >= last.t) {
      outPos.set(...last.pos);
      outLook.set(...last.lookAt);
      return last.fov ?? 65;
    }

    // Find active segment [i, i+1]
    let idx = 0;
    for (let i = 0; i < keys.length - 1; i++) {
      if (t >= keys[i].t && t <= keys[i + 1].t) {
        idx = i;
        break;
      }
    }
    const k0 = keys[idx];
    const k1 = keys[idx + 1];
    const span = Math.max(0.0001, k1.t - k0.t);
    const rawU = THREE.MathUtils.clamp((t - k0.t) / span, 0, 1);

    // Hard cut keyframe
    if (k1.ease === 'cut') {
      if (rawU >= 0.99) {
        outPos.set(...k1.pos);
        outLook.set(...k1.lookAt);
        return k1.fov ?? 65;
      }
      outPos.set(...k0.pos);
      outLook.set(...k0.lookAt);
      return k0.fov ?? 65;
    }

    const u = applyEasing(rawU, k1.ease ?? k0.ease ?? 'easeInOut');

    // Catmull-Rom spline evaluation when both keys share a cached splineId
    if (k0.splineId && k0.splineId === k1.splineId) {
      const sp = this.splineCache.get(k0.splineId);
      if (sp) {
        const segCount = sp.endIdx - sp.startIdx;
        const splineU = THREE.MathUtils.clamp((idx - sp.startIdx + u) / segCount, 0, 1);
        sp.posCurve.getPoint(splineU, outPos);
        sp.lookCurve.getPoint(splineU, outLook);
        return THREE.MathUtils.lerp(k0.fov ?? 65, k1.fov ?? 65, u);
      }
    }

    outPos.set(
      THREE.MathUtils.lerp(k0.pos[0], k1.pos[0], u),
      THREE.MathUtils.lerp(k0.pos[1], k1.pos[1], u),
      THREE.MathUtils.lerp(k0.pos[2], k1.pos[2], u)
    );
    outLook.set(
      THREE.MathUtils.lerp(k0.lookAt[0], k1.lookAt[0], u),
      THREE.MathUtils.lerp(k0.lookAt[1], k1.lookAt[1], u),
      THREE.MathUtils.lerp(k0.lookAt[2], k1.lookAt[2], u)
    );
    return THREE.MathUtils.lerp(k0.fov ?? 65, k1.fov ?? 65, u);
  }

  private applyCameraShake(timeline: CutsceneTimeline, t: number, pos: THREE.Vector3): void {
    if (!timeline.shakes) return;
    for (let i = 0; i < timeline.shakes.length; i++) {
      const sh = timeline.shakes[i];
      if (t >= sh.t && t <= sh.t + sh.duration) {
        const u = (t - sh.t) / Math.max(0.01, sh.duration);
        const env = Math.sin(u * Math.PI);
        const amp = sh.intensity * env;
        pos.x += Math.sin(t * 43.1) * amp;
        pos.y += Math.cos(t * 51.7) * amp * 0.8;
        pos.z += Math.sin(t * 37.3 + 1.2) * amp * 0.6;
      }
    }
  }

  private updateActors(timeline: CutsceneTimeline, t: number, dt: number): void {
    const usedIds = this.usedActorIds;
    usedIds.clear();
    for (let a = 0; a < timeline.actors.length; a++) {
      const track: ActorTrack = timeline.actors[a];
      const actor = this.actors[track.id];
      if (!actor || track.keys.length === 0) continue;
      usedIds.add(track.id);

      const keys = track.keys;
      let k0 = keys[0];
      let k1 = keys[0];
      for (let i = 0; i < keys.length - 1; i++) {
        if (t >= keys[i].t && t <= keys[i + 1].t) {
          k0 = keys[i];
          k1 = keys[i + 1];
          break;
        }
        if (t > keys[keys.length - 1].t) {
          k0 = keys[keys.length - 1];
          k1 = k0;
        }
      }

      const span = Math.max(0.0001, k1.t - k0.t);
      const u = k0 === k1 ? 0 : THREE.MathUtils.clamp((t - k0.t) / span, 0, 1);
      const px = THREE.MathUtils.lerp(k0.pos[0], k1.pos[0], u);
      const py = THREE.MathUtils.lerp(k0.pos[1], k1.pos[1], u);
      const pz = THREE.MathUtils.lerp(k0.pos[2], k1.pos[2], u);

      let yaw = lerpAngle(k0.yaw ?? 0, k1.yaw ?? k0.yaw ?? 0, u);
      if (k0.faceAt) {
        yaw = Math.atan2(k0.faceAt[0] - px, k0.faceAt[2] - pz);
      }
      const vis = k0.visible !== false;
      actor.setVisible(vis);
      actor.setPose(px, py, pz, yaw);
      if (vis) {
        actor.setAnimation(k0.anim, dt, t);
      }
    }

    for (let i = 0; i < this.actorIdList.length; i++) {
      const id = this.actorIdList[i];
      if (!usedIds.has(id)) {
        this.actors[id].setVisible(false);
      }
    }
  }

  private evaluateFade(timeline: CutsceneTimeline, t: number): void {
    const fades = timeline.fades;
    if (!fades || fades.length === 0) {
      this.fade01 = 0;
      return;
    }
    if (t <= fades[0].t) {
      this.fade01 = fades[0].alpha;
      this.fadeColor = fades[0].color ?? '#0d0f14';
      return;
    }
    const last = fades[fades.length - 1];
    if (t >= last.t) {
      this.fade01 = last.alpha;
      this.fadeColor = last.color ?? '#0d0f14';
      return;
    }
    for (let i = 0; i < fades.length - 1; i++) {
      if (t >= fades[i].t && t <= fades[i + 1].t) {
        const u = (t - fades[i].t) / Math.max(0.0001, fades[i + 1].t - fades[i].t);
        this.fade01 = THREE.MathUtils.lerp(fades[i].alpha, fades[i + 1].alpha, u);
        this.fadeColor = fades[i].color ?? fades[i + 1].color ?? '#0d0f14';
        return;
      }
    }
  }

  private evaluateLightOverride(cues: LightOverrideCue[], t: number): LightOverrideCue {
    if (cues.length === 1 || t <= cues[0].t) return cues[0];
    const last = cues[cues.length - 1];
    if (t >= last.t) return last;
    for (let i = 0; i < cues.length - 1; i++) {
      if (t >= cues[i].t && t <= cues[i + 1].t) {
        const a = cues[i];
        const b = cues[i + 1];
        const u = THREE.MathUtils.clamp((t - a.t) / Math.max(0.0001, b.t - a.t), 0, 1);
        const lerpHex = (h1?: string, h2?: string): string | undefined => {
          if (!h1 || !h2) return h1 ?? h2;
          if (h1 === h2) return h1;
          _tmpColorA.set(h1);
          _tmpColorB.set(h2);
          _tmpColorA.lerp(_tmpColorB, u);
          return `#${_tmpColorA.getHexString()}`;
        };
        const out = this.lightCueScratch;
        out.t = t;
        out.phase = u < 0.5 ? a.phase : b.phase;
        out.skyBottom = lerpHex(a.skyBottom, b.skyBottom);
        out.fogColor = lerpHex(a.fogColor, b.fogColor);
        out.sunColor = lerpHex(a.sunColor, b.sunColor);
        out.sunIntensity =
          a.sunIntensity !== undefined && b.sunIntensity !== undefined
            ? THREE.MathUtils.lerp(a.sunIntensity, b.sunIntensity, u)
            : a.sunIntensity ?? b.sunIntensity;
        out.ambientIntensity =
          a.ambientIntensity !== undefined && b.ambientIntensity !== undefined
            ? THREE.MathUtils.lerp(a.ambientIntensity, b.ambientIntensity, u)
            : a.ambientIntensity ?? b.ambientIntensity;
        out.exposure =
          a.exposure !== undefined && b.exposure !== undefined
            ? THREE.MathUtils.lerp(a.exposure, b.exposure, u)
            : a.exposure ?? b.exposure;
        return out;
      }
    }
    return last;
  }

  private getActiveSubtitleCue(timeline: CutsceneTimeline, t: number) {
    for (let i = 0; i < timeline.subtitles.length; i++) {
      const sub = timeline.subtitles[i];
      if (t >= sub.t && t <= sub.t + sub.duration) {
        return sub;
      }
    }
    return null;
  }

  private getActiveTitleCardView(timeline: CutsceneTimeline, t: number): ActiveTitleCardView | null {
    if (!timeline.titleCards) return null;
    for (let i = 0; i < timeline.titleCards.length; i++) {
      const card = timeline.titleCards[i];
      if (t >= card.t && t <= card.t + card.duration) {
        const local = t - card.t;
        const fadeIn = Math.min(1, local / 0.55);
        const fadeOut = Math.min(1, (card.duration - local) / 0.65);
        return {
          eyebrow: card.eyebrow ? formatStoryText(card.eyebrow) : undefined,
          title: formatStoryText(card.title),
          subtitle: card.subtitle ? formatStoryText(card.subtitle) : undefined,
          opacity01: THREE.MathUtils.clamp(Math.min(fadeIn, fadeOut), 0, 1),
        };
      }
    }
    return null;
  }

  private cleanupCurrentPlayback(resetOverrides: boolean): void {
    const prev = this.activeTimeline;
    this.activeTimeline = null;
    this.activeOptions = {};
    this.timeSec = 0;
    this.paused = false;
    this.letterbox01 = 0;
    this.fade01 = 0;
    this.activeSubId = null;
    this.waitingForTap = false;

    for (const actor of Object.values(this.actors)) {
      actor.setVisible(false);
    }
    this.staging.reset();
    this.disposeCameraPathVisual();
    audioEngine.setCutsceneMusicOverride(null);
    this.callbacks.onCreatureHeadTilt?.(0);
    if (resetOverrides && prev) {
      this.callbacks.onLightOverride?.(null, prev.scene);
    }
  }

  private finishCurrentPlayback(skipped: boolean): void {
    const completed = this.activeTimeline;
    const opts = this.activeOptions;
    const galleryMode = Boolean(opts.galleryMode);
    if (!completed) return;

    this.cleanupCurrentPlayback(true);
    this.callbacks.onComplete?.(completed, skipped, galleryMode);
    opts.onDone?.(skipped);

    // Automatically launch next queued back-to-back cutscene if any!
    if (this.queue.length > 0) {
      const next = this.queue.shift()!;
      this.play(next.id, next.options);
    }
  }

  public getSnapshot(): CutsceneSnapshot {
    const tl = this.activeTimeline;
    if (!tl) {
      return {
        active: false,
        id: null,
        title: '',
        timeSec: 0,
        durationSec: 0,
        paused: false,
        speed: this.speed,
        letterbox01: 0,
        fade01: 0,
        fadeColor: '#0d0f14',
        subtitle: null,
        titleCard: null,
        showCameraPath: this.showCameraPath,
        galleryMode: false,
      };
    }

    const subCue = this.getActiveSubtitleCue(tl, this.timeSec);
    let subtitle: ActiveSubtitleView | null = null;
    if (subCue) {
      const fullText = formatStoryText(subCue.text);
      const visibleChars = Math.min(fullText.length, Math.floor(this.subCharFloat));
      subtitle = {
        id: subCue.id,
        speakerLabel: formatStoryText(subCue.speakerLabel),
        speakerColor: subCue.speakerColor,
        fullText,
        visibleText: fullText.slice(0, visibleChars),
        doneTyping: visibleChars >= fullText.length,
        innerVoice: Boolean(subCue.innerVoice),
        canTapAdvance: true,
      };
    }

    return {
      active: true,
      id: tl.id,
      title: formatStoryText(tl.title),
      timeSec: this.timeSec,
      durationSec: tl.durationSec,
      paused: this.paused,
      speed: this.speed,
      letterbox01: this.letterbox01,
      fade01: this.fade01,
      fadeColor: this.fadeColor,
      subtitle,
      titleCard: this.getActiveTitleCardView(tl, this.timeSec),
      showCameraPath: this.showCameraPath,
      galleryMode: Boolean(this.activeOptions.galleryMode),
    };
  }

  public dispose(): void {
    this.stop();
    for (const actor of Object.values(this.actors)) {
      actor.dispose();
    }
    this.staging.dispose();
    this.disposeCameraPathVisual();
  }
}

export { _tmpV };
