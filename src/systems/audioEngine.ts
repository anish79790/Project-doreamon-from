import { GAME_CONFIG, QualityTier, SurfaceTag, TimeOfDayPhase } from '../config/gameConfig';
import { gameEventBus, Vec3Like } from './eventBus';

export type SfxName =
  | 'footstep_wood'
  | 'footstep_tatami'
  | 'footstep_tile'
  | 'footstep_concrete'
  | 'footstep_grass'
  | 'footstep_stairs'
  | 'door_slide'
  | 'door_hinge'
  | 'door_locked'
  | 'drawer_slide'
  | 'light_switch'
  | 'flashlight'
  | 'dusk_bell'
  | 'part_pickup'
  | 'part_attach'
  | 'caught_sting'
  | 'jump'
  | 'land'
  | 'ui_click'
  | 'toilet_flush'
  | 'water_tap'
  | 'kettle_whistle'
  | 'washer_rumble'
  | 'rice_cooker_chime'
  | 'phone_ring'
  | 'hamster_squeak'
  | 'key_pickup'
  | 'unlock_click'
  | 'prop_knock_soft'
  | 'prop_knock_hard'
  | 'prop_crash_glass'
  | 'breath_hold'
  | 'breath_exhale'
  | 'tv_static'
  | 'hifi_toggle'
  | 'curtain_slide'
  | 'creature_door'
  | 'creature_jumpscare'
  | 'station_chime'
  | 'train_pass'
  | 'train_depart'
  | 'door_chime_train'
  | 'lamp_flicker'
  | 'wood_creak'
  | 'clock_tick_loud'
  | 'chapter_card'
  | 'note_pickup'
  | 'music_box_lullaby'
  | 'breaker_trip'
  | 'breaker_restore'
  | 'wind_chime'
  | 'dial_click'
  | 'safe_unlock'
  | 'lid_creak'
  | 'gate_creak'
  | 'screw_unscrew'
  | 'music_box_stop'
  | 'camera_alert'
  | 'tidy_prop'
  | 'door_lock_bolt'
  | 'shutter_crank'
  | 'register_bell'
  | 'crate_drag'
  | 'freezer_thud'
  | 'attic_ladder'
  | 'radio_warped'
  | 'cassette_click'
  | 'cassette_static'
  | 'door_bell_shop'
  | 'alarm_siren'
  | 'security_hum'
  | 'dumbwaiter_hum'
  | 'vault_wheel'
  | 'trellis_creak'
  | 'camera_chirp'
  | 'laser_hum'
  | 'keycard_beep';

export type MusicThreatLayer = 'calm' | 'tension' | 'chase';

export interface AudioBusLevels {
  master: number;
  sfx: number;
  ambience: number;
  music: number;
  unlocked: boolean;
  reverbActive: boolean;
}

export interface AudioUpdateState {
  indoor: boolean;
  timeOfDay: TimeOfDayPhase;
  listenerPos: Vec3Like;
  listenerForward: Vec3Like;
  paused: boolean;
  /** 0 when safe/day, 0..1 rising as night countdown nears 0 outside hub */
  nightUrgency01?: number;
  /** Player altitude in meters (0 in town, up to 45 m on Urayama summit) */
  altitudeY?: number;
  /** Nearest awake creature distance in meters (Infinity when none awake/nearby) */
  creatureDistance?: number;
  /** Adaptive music layer driven by creature AI state */
  creatureThreat?: MusicThreatLayer;
  /** True during House 2 power outage (cuts fridge/clock hum, starts eerie ambient drone) */
  powerOutage?: boolean;
  /** Proximity vocal tell driven by nearby Hostess (soft hum) or Crooner (wobbly singing) */
  archetypeVocalMode?: 'none' | 'hostess_hum' | 'crooner_sing' | 'crooner_sleep_hum';
  archetypeVocalProx01?: number;
}

const SURFACE_PROFILES: Record<
  SurfaceTag,
  { filterFreq: number; filterQ: number; thumpFreq: number; thumpGain: number; noiseGain: number; dur: number }
> = {
  wood: { filterFreq: 900, filterQ: 1.8, thumpFreq: 115, thumpGain: 0.42, noiseGain: 0.24, dur: 0.085 },
  tatami: { filterFreq: 1650, filterQ: 1.1, thumpFreq: 78, thumpGain: 0.2, noiseGain: 0.32, dur: 0.095 },
  tile: { filterFreq: 2400, filterQ: 2.2, thumpFreq: 165, thumpGain: 0.34, noiseGain: 0.34, dur: 0.06 },
  concrete: { filterFreq: 1800, filterQ: 1.5, thumpFreq: 130, thumpGain: 0.36, noiseGain: 0.28, dur: 0.07 },
  grass: { filterFreq: 2100, filterQ: 0.9, thumpFreq: 68, thumpGain: 0.16, noiseGain: 0.36, dur: 0.11 },
  stairs: { filterFreq: 780, filterQ: 2.0, thumpFreq: 102, thumpGain: 0.48, noiseGain: 0.26, dur: 0.095 },
};

/**
 * 100% Procedural Web Audio Engine (zero external files).
 * Features:
 * - Auto-unlock on first pointer/touch/key gesture
 * - 4 Buses: master, sfx, ambience, music
 * - Generated-impulse ConvolverNode reverb blended indoors (off on Low)
 * - Surface-tagged footsteps with +/-8% pitch randomization
 * - Sliding door rumble, hinge creak, light switch click, flashlight click
 * - Outdoor wind/birds/crickets/distant train+crossing bell + Indoor room tone/clock tick/3D fridge hum
 * - playSfx() emits gameEventBus 'noise' events using Game Bible radii
 */
export class ProceduralAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private muffleFilter: BiquadFilterNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private vocalStepTimer = 0;
  private vocalStepIndex = 0;
  private musicGain: GainNode | null = null;

  private reverbNode: ConvolverNode | null = null;
  private reverbSendGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muffled = false;

  // Continuous ambience nodes
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private roomToneGain: GainNode | null = null;
  private fridgeGain: GainNode | null = null;
  private fridgePanner: PannerNode | null = null;
  private nightDroneGain: GainNode | null = null;
  // Adaptive 3-layer music pads (calm / tension / chase)
  private calmPadGain: GainNode | null = null;
  private tensionPadGain: GainNode | null = null;
  private chasePadGain: GainNode | null = null;
  private cutsceneMusicOverride: MusicThreatLayer | 'silence' | null = null;
  private lastTalkBlipMs = 0;

  private levels: { master: number; sfx: number; ambience: number; music: number } = {
    master: GAME_CONFIG.audio.defaultMaster,
    sfx: GAME_CONFIG.audio.defaultSfx,
    ambience: GAME_CONFIG.audio.defaultAmbience,
    music: GAME_CONFIG.audio.defaultMusic,
  };

  private quality: QualityTier = 'high';
  private indoor = false;
  private unlocked = false;
  private initializedGraph = false;

  // Timers for scheduled ambient & adaptive music events
  private birdTimer = 3.2;
  private cicadaTimer = 2.6;
  private cricketTimer = 0.8;
  private owlTimer = 9.5;
  private trainTimer = 72;
  private clockTimer = 0;
  private trainActiveSec = 0;
  private bellTimer = 0;
  private heartbeatTimer = 0.5;
  private musicStepTimer = 1.2;
  private musicStepIndex = 0;
  private listenerPos: Vec3Like = { x: 0, y: 1.35, z: 0 };

  private readonly unlockHandler = (): void => {
    this.unlock();
  };

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('pointerdown', this.unlockHandler, { passive: true, capture: true });
      window.addEventListener('touchstart', this.unlockHandler, { passive: true, capture: true });
      window.addEventListener('keydown', this.unlockHandler, { passive: true, capture: true });
    }
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
      }
      if (!this.initializedGraph && this.ctx) {
        this.buildAudioGraph(this.ctx);
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().then(() => {
          this.unlocked = this.ctx?.state === 'running';
        });
      } else if (this.ctx.state === 'running') {
        this.unlocked = true;
      }
    } catch {
      // Ignore audio init errors in restricted sandboxes
    }
  }

  private buildAudioGraph(ctx: AudioContext): void {
    this.initializedGraph = true;

    this.masterGain = ctx.createGain();
    this.sfxGain = ctx.createGain();
    this.ambienceGain = ctx.createGain();
    this.musicGain = ctx.createGain();

    this.masterGain.gain.value = this.levels.master;
    this.sfxGain.gain.value = this.levels.sfx;
    this.ambienceGain.gain.value = this.levels.ambience;
    this.musicGain.gain.value = this.levels.music;

    this.muffleFilter = ctx.createBiquadFilter();
    this.muffleFilter.type = 'lowpass';
    this.muffleFilter.frequency.value = this.muffled ? 480 : 20000;
    this.muffleFilter.Q.value = 0.7;

    this.sfxGain.connect(this.masterGain);
    this.ambienceGain.connect(this.masterGain);
    this.musicGain.connect(this.masterGain);
    this.masterGain.connect(this.muffleFilter);
    this.muffleFilter.connect(ctx.destination);

    // Shared 2-second white noise buffer
    const sr = ctx.sampleRate;
    const len = sr * 2;
    this.noiseBuffer = ctx.createBuffer(1, len, sr);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    // Procedural generated-impulse reverb (~0.75s warm room tail)
    this.reverbNode = ctx.createConvolver();
    this.reverbNode.buffer = this.createImpulseResponse(ctx, 0.78, 3.2);
    this.reverbSendGain = ctx.createGain();
    this.reverbSendGain.gain.value = 0;
    this.sfxGain.connect(this.reverbSendGain);
    this.reverbSendGain.connect(this.reverbNode);
    this.reverbNode.connect(this.masterGain);

    // 1. Outdoor Wind Bed (looping filtered noise)
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = this.noiseBuffer;
    windSrc.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = 340;
    windFilter.Q.value = 0.7;
    this.windFilter = windFilter;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    windSrc.connect(windFilter);
    windFilter.connect(this.windGain);
    this.windGain.connect(this.ambienceGain);
    windSrc.start();

    // 2. Indoor Room Tone (very subtle warm low air hum)
    const roomSrc = ctx.createBufferSource();
    roomSrc.buffer = this.noiseBuffer;
    roomSrc.loop = true;
    const roomFilter = ctx.createBiquadFilter();
    roomFilter.type = 'bandpass';
    roomFilter.frequency.value = 145;
    roomFilter.Q.value = 0.85;
    this.roomToneGain = ctx.createGain();
    this.roomToneGain.gain.value = 0;
    roomSrc.connect(roomFilter);
    roomFilter.connect(this.roomToneGain);
    this.roomToneGain.connect(this.ambienceGain);
    roomSrc.start();

    // 3. Kitchen Fridge 3D Spatialized Hum (PannerNode)
    const fridgeOsc1 = ctx.createOscillator();
    fridgeOsc1.type = 'sawtooth';
    fridgeOsc1.frequency.value = 60;
    const fridgeOsc2 = ctx.createOscillator();
    fridgeOsc2.type = 'sine';
    fridgeOsc2.frequency.value = 120.4;
    const fridgeFilter = ctx.createBiquadFilter();
    fridgeFilter.type = 'lowpass';
    fridgeFilter.frequency.value = 185;
    this.fridgeGain = ctx.createGain();
    this.fridgeGain.gain.value = 0;

    this.fridgePanner = ctx.createPanner();
    this.fridgePanner.panningModel = 'equalpower';
    this.fridgePanner.distanceModel = 'inverse';
    this.fridgePanner.refDistance = 1.4;
    this.fridgePanner.maxDistance = 11.0;
    this.fridgePanner.rolloffFactor = 1.8;
    const fp = GAME_CONFIG.audio.kitchenFridgePos;
    this.fridgePanner.positionX.value = fp.x;
    this.fridgePanner.positionY.value = fp.y;
    this.fridgePanner.positionZ.value = fp.z;

    fridgeOsc1.connect(fridgeFilter);
    fridgeOsc2.connect(fridgeFilter);
    fridgeFilter.connect(this.fridgeGain);
    this.fridgeGain.connect(this.fridgePanner);
    this.fridgePanner.connect(this.ambienceGain);
    fridgeOsc1.start();
    fridgeOsc2.start();

    // 4. Night Tension Low Ambient Sub-Drone (quiet uncanny hum at night)
    const droneOsc1 = ctx.createOscillator();
    droneOsc1.type = 'sine';
    droneOsc1.frequency.value = 54;
    const droneOsc2 = ctx.createOscillator();
    droneOsc2.type = 'triangle';
    droneOsc2.frequency.value = 81.3;
    const droneFilter = ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.value = 140;
    this.nightDroneGain = ctx.createGain();
    this.nightDroneGain.gain.value = 0;
    droneOsc1.connect(droneFilter);
    droneOsc2.connect(droneFilter);
    droneFilter.connect(this.nightDroneGain);
    this.nightDroneGain.connect(this.ambienceGain);
    droneOsc1.start();
    droneOsc2.start();

    // 5. Adaptive 3-Layer Music Pads (Calm / Tension / Chase) -> musicGain
    // Layer A: Calm warm 90s nostalgic fifth pad (C3 + G3)
    this.calmPadGain = ctx.createGain();
    this.calmPadGain.gain.value = 0;
    const calmFilter = ctx.createBiquadFilter();
    calmFilter.type = 'lowpass';
    calmFilter.frequency.value = 420;
    for (const hz of [130.81, 196.0]) {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = hz;
      o.connect(calmFilter);
      o.start();
    }
    calmFilter.connect(this.calmPadGain);
    this.calmPadGain.connect(this.musicGain);

    // Layer B: Tension uncanny detuned minor-2nd / tritone pad
    this.tensionPadGain = ctx.createGain();
    this.tensionPadGain.gain.value = 0;
    const tensionFilter = ctx.createBiquadFilter();
    tensionFilter.type = 'lowpass';
    tensionFilter.frequency.value = 320;
    for (const hz of [110.0, 116.54, 155.56]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = hz;
      o.connect(tensionFilter);
      o.start();
    }
    tensionFilter.connect(this.tensionPadGain);
    this.tensionPadGain.connect(this.musicGain);

    // Layer C: Chase high-tremolo dissonance pad
    this.chasePadGain = ctx.createGain();
    this.chasePadGain.gain.value = 0;
    const chaseFilter = ctx.createBiquadFilter();
    chaseFilter.type = 'bandpass';
    chaseFilter.frequency.value = 680;
    chaseFilter.Q.value = 1.6;
    for (const hz of [233.08, 246.94, 329.63]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = hz;
      o.connect(chaseFilter);
      o.start();
    }
    chaseFilter.connect(this.chasePadGain);
    this.chasePadGain.connect(this.musicGain);
  }

  private createImpulseResponse(ctx: AudioContext, duration: number, decay: number): AudioBuffer {
    const sr = ctx.sampleRate;
    const length = Math.floor(sr * duration);
    const ir = ctx.createBuffer(2, length, sr);
    for (let ch = 0; ch < 2; ch++) {
      const channel = ir.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < length; i++) {
        const t = i / length;
        const env = Math.pow(1 - t, decay);
        const raw = (Math.random() * 2 - 1) * env;
        lp = lp * 0.62 + raw * 0.38; // soften high-frequency tail for wooden room feel
        channel[i] = lp * 0.48;
      }
    }
    return ir;
  }

  public setQuality(quality: QualityTier): void {
    this.quality = quality;
    this.updateReverbSend();
  }

  /** Smoothly muffles audio via low-pass filter when player hides inside a closet/tub/under table. */
  public setMuffled(enabled: boolean): void {
    this.muffled = enabled;
    if (!this.ctx || !this.muffleFilter) return;
    const now = this.ctx.currentTime;
    this.muffleFilter.frequency.setTargetAtTime(enabled ? 480 : 20000, now, 0.12);
  }

  public setBusVolumes(partial: Partial<{ master: number; sfx: number; ambience: number; music: number }>): void {
    if (partial.master !== undefined) this.levels.master = Math.max(0, Math.min(1, partial.master));
    if (partial.sfx !== undefined) this.levels.sfx = Math.max(0, Math.min(1, partial.sfx));
    if (partial.ambience !== undefined) this.levels.ambience = Math.max(0, Math.min(1, partial.ambience));
    if (partial.music !== undefined) this.levels.music = Math.max(0, Math.min(1, partial.music));

    if (this.ctx) {
      const now = this.ctx.currentTime;
      if (this.masterGain) this.masterGain.gain.setTargetAtTime(this.levels.master, now, 0.04);
      if (this.sfxGain) this.sfxGain.gain.setTargetAtTime(this.levels.sfx, now, 0.04);
      if (this.ambienceGain) this.ambienceGain.gain.setTargetAtTime(this.levels.ambience, now, 0.04);
      if (this.musicGain) this.musicGain.gain.setTargetAtTime(this.levels.music, now, 0.04);
    }
  }

  public getBusLevels(): AudioBusLevels {
    const reverbEnabled = this.indoor && GAME_CONFIG.qualityTiers[this.quality].indoorReverb;
    return {
      master: this.levels.master,
      sfx: this.levels.sfx,
      ambience: this.levels.ambience,
      music: this.levels.music,
      unlocked: this.unlocked || this.ctx?.state === 'running',
      reverbActive: reverbEnabled,
    };
  }

  private updateReverbSend(): void {
    if (!this.ctx || !this.reverbSendGain) return;
    const allowReverb = GAME_CONFIG.qualityTiers[this.quality].indoorReverb;
    const targetWet = this.indoor && allowReverb ? 0.36 : 0.0;
    this.reverbSendGain.gain.setTargetAtTime(targetWet, this.ctx.currentTime, 0.12);
  }

  /**
   * Public SFX API per Game Bible & Task 1 spec:
   * Plays procedural sound AND emits a 'noise' event if noiseRadius > 0.
   */
  public playSfx(
    name: SfxName,
    position?: Vec3Like,
    volume = 1.0,
    noiseRadius?: number
  ): void {
    const pos = position ?? this.listenerPos;
    if (noiseRadius && noiseRadius > 0) {
      gameEventBus.emit('noise', {
        position: { x: pos.x, y: pos.y, z: pos.z },
        radius: noiseRadius,
        source: name,
        indoor: this.indoor,
      });
    }

    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const vol = Math.max(0, Math.min(1.5, volume));

    if (name.startsWith('footstep_')) {
      const surface = name.replace('footstep_', '') as SurfaceTag;
      this.synthFootstep(ctx, now, SURFACE_PROFILES[surface] ?? SURFACE_PROFILES.concrete, vol);
      return;
    }

    switch (name) {
      case 'door_slide':
        this.synthSlidingDoor(ctx, now, vol);
        break;
      case 'door_hinge':
        this.synthHingeDoor(ctx, now, vol);
        break;
      case 'door_locked':
        this.synthLockedDoor(ctx, now, vol);
        break;
      case 'drawer_slide':
        this.synthDrawerSlide(ctx, now, vol);
        break;
      case 'light_switch':
        this.synthSwitchClick(ctx, now, vol, 1950);
        break;
      case 'flashlight':
        this.synthSwitchClick(ctx, now, vol * 0.75, 2500);
        break;
      case 'dusk_bell':
        this.synthDuskBell(ctx, now, vol);
        break;
      case 'part_pickup':
        this.synthPartPickup(ctx, now, vol);
        break;
      case 'part_attach':
        this.synthPartAttach(ctx, now, vol);
        break;
      case 'caught_sting':
        this.synthCaughtSting(ctx, now, vol);
        break;
      case 'jump':
        this.synthNoiseBurst(ctx, now, 650, 0.9, 0.07, 0.14 * vol);
        break;
      case 'land':
        this.synthFootstep(ctx, now, SURFACE_PROFILES.wood, vol * 1.15);
        break;
      case 'ui_click':
        this.synthSwitchClick(ctx, now, vol * 0.45, 1400);
        break;
      case 'toilet_flush':
        this.synthToiletFlush(ctx, now, vol);
        break;
      case 'water_tap':
        this.synthWaterTap(ctx, now, vol);
        break;
      case 'kettle_whistle':
        this.synthKettleWhistle(ctx, now, vol);
        break;
      case 'washer_rumble':
        this.synthWasherRumble(ctx, now, vol);
        break;
      case 'rice_cooker_chime':
        this.synthChimeMelody(ctx, now, vol, [587.3, 784.0, 987.8, 1174.7]);
        break;
      case 'phone_ring':
        this.synthRotaryPhone(ctx, now, vol);
        break;
      case 'hamster_squeak':
        this.synthHamsterSqueak(ctx, now, vol);
        break;
      case 'key_pickup':
        this.synthKeyJingle(ctx, now, vol);
        break;
      case 'unlock_click':
        this.synthUnlockClick(ctx, now, vol);
        break;
      case 'prop_knock_soft':
        this.synthPropKnock(ctx, now, vol, 'soft');
        break;
      case 'prop_knock_hard':
        this.synthPropKnock(ctx, now, vol, 'hard');
        break;
      case 'prop_crash_glass':
        this.synthPropKnock(ctx, now, vol, 'glass');
        break;
      case 'breath_hold':
        this.synthNoiseBurst(ctx, now, 520, 1.4, 0.28, 0.08 * vol);
        break;
      case 'breath_exhale':
        this.synthNoiseBurst(ctx, now, 380, 1.0, 0.42, 0.11 * vol);
        break;
      case 'tv_static':
        this.synthNoiseBurst(ctx, now, 2800, 0.8, 0.22, 0.16 * vol);
        break;
      case 'hifi_toggle':
        this.synthChimeMelody(ctx, now, vol * 0.85, [392.0, 493.9, 587.3]);
        break;
      case 'curtain_slide':
        this.synthNoiseBurst(ctx, now, 1150, 1.3, 0.24, 0.12 * vol);
        break;
      case 'creature_door':
        this.synthCreatureDoor(ctx, now, vol);
        break;
      case 'creature_jumpscare':
        this.synthCreatureJumpscare(ctx, now, vol);
        break;
      case 'station_chime':
        this.synthStationChime(ctx, now, vol);
        break;
      case 'train_pass':
        this.synthTrainPass(ctx, now, vol);
        break;
      case 'train_depart':
        this.synthTrainDepart(ctx, now, vol);
        break;
      case 'door_chime_train':
        this.synthTrainDoorOpen(ctx, now, vol);
        break;
      case 'lamp_flicker':
        this.synthLampFlicker(ctx, now, vol);
        break;
      case 'wood_creak':
        this.synthWoodCreak(ctx, now, vol);
        break;
      case 'clock_tick_loud':
        this.synthClockTickLoud(ctx, now, vol);
        break;
      case 'chapter_card':
        this.synthChapterCard(ctx, now, vol);
        break;
      case 'note_pickup':
        this.synthNotePickup(ctx, now, vol);
        break;
      case 'music_box_lullaby':
        this.synthDetunedMusicBox(ctx, now, vol);
        break;
      case 'breaker_trip':
        this.synthBreakerTrip(ctx, now, vol);
        break;
      case 'breaker_restore':
        this.synthBreakerRestore(ctx, now, vol);
        break;
      case 'wind_chime':
        this.synthWindChime(ctx, now, vol);
        break;
      case 'dial_click':
        this.synthSwitchClick(ctx, now, vol * 0.65, 2900);
        break;
      case 'safe_unlock':
        this.synthSafeUnlock(ctx, now, vol);
        break;
      case 'lid_creak':
        this.synthWoodCreak(ctx, now, vol * 1.15);
        break;
      case 'gate_creak':
        this.synthGateCreak(ctx, now, vol);
        break;
      case 'screw_unscrew':
        this.synthScrewUnscrew(ctx, now, vol);
        break;
      case 'music_box_stop':
        this.synthMusicBoxStop(ctx, now, vol);
        break;
      case 'camera_alert':
        this.synthCameraAlert(ctx, now, vol);
        break;
      case 'tidy_prop':
        this.synthTidyProp(ctx, now, vol);
        break;
      case 'door_lock_bolt':
        this.synthDoorLockBolt(ctx, now, vol);
        break;
      case 'shutter_crank':
        this.synthShutterCrank(ctx, now, vol);
        break;
      case 'register_bell':
        this.synthRegisterBell(ctx, now, vol);
        break;
      case 'crate_drag':
        this.synthCrateDrag(ctx, now, vol);
        break;
      case 'freezer_thud':
        this.synthFreezerThud(ctx, now, vol);
        break;
      case 'attic_ladder':
        this.synthAtticLadder(ctx, now, vol);
        break;
      case 'radio_warped':
        this.synthRadioWarped(ctx, now, vol);
        break;
      case 'cassette_click':
        this.synthSwitchClick(ctx, now, vol * 0.9, 1350);
        this.synthSwitchClick(ctx, now + 0.065, vol * 0.75, 2250);
        break;
      case 'cassette_static':
        this.synthNoiseBurst(ctx, now, 2200, 0.75, 0.55, 0.2 * vol);
        break;
      case 'door_bell_shop':
        this.synthChimeMelody(ctx, now, vol * 0.8, [987.8, 1318.5, 1568.0]);
        break;
      case 'alarm_siren':
        this.synthAlarmSiren(ctx, now, vol);
        break;
      case 'security_hum':
        this.synthSecurityHum(ctx, now, vol);
        break;
      case 'dumbwaiter_hum':
        this.synthDumbwaiterHum(ctx, now, vol);
        break;
      case 'vault_wheel':
        this.synthVaultWheel(ctx, now, vol);
        break;
      case 'trellis_creak':
        this.synthWoodCreak(ctx, now, vol * 0.9);
        this.synthNoiseBurst(ctx, now + 0.14, 1500, 1.0, 0.2, 0.12 * vol);
        break;
      case 'camera_chirp':
        this.synthChimeMelody(ctx, now, vol * 0.85, [1480, 1980, 1480]);
        break;
      case 'laser_hum':
        this.synthLaserHum(ctx, now, vol);
        break;
      case 'keycard_beep':
        this.synthChimeMelody(ctx, now, vol * 0.78, [1174.7, 1568.0]);
        break;
    }
  }

  /**
   * Playable 8-key House 2 piano synth (C4..C5 major scale).
   * Always emits a loud noise event (radius 14 m) per Game Bible spec!
   */
  public playPianoNote(noteIndex: number, position?: Vec3Like): void {
    const pos = position ?? this.listenerPos;
    const scaleHz = [261.63, 293.66, 329.63, 349.23, 392.0, 440.0, 493.88, 523.25];
    const idx = Math.max(0, Math.min(scaleHz.length - 1, Math.floor(noteIndex)));
    const hz = scaleHz[idx];

    gameEventBus.emit('noise', {
      position: { x: pos.x, y: pos.y, z: pos.z },
      radius: GAME_CONFIG.noiseRadii.pianoKey,
      source: `piano_note_${idx}`,
      indoor: this.indoor,
    });

    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // Warm resonant upright piano voice (fundamental + 2nd + 3rd harmonic + hammer thump)
    const harmonics: Array<[number, OscillatorType, number, number]> = [
      [hz, 'triangle', 0.24, 1.65],
      [hz * 2.0, 'sine', 0.11, 1.05],
      [hz * 3.01, 'sine', 0.045, 0.55],
    ];
    for (const [f, type, amp, dur] of harmonics) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(f, now);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0005, now);
      g.gain.linearRampToValueAtTime(amp, now + 0.009);
      g.gain.exponentialRampToValueAtTime(0.0006, now + dur);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + dur + 0.05);
    }
    this.synthNoiseBurst(ctx, now, 1100, 1.5, 0.025, 0.12);
  }

  public setCutsceneMusicOverride(override: MusicThreatLayer | 'silence' | null): void {
    this.cutsceneMusicOverride = override;
  }

  /**
   * Short procedural character talk blip for typewriter subtitles (distinct pitch per speaker).
   */
  public playTalkBlip(speakerKey: string): void {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastTalkBlipMs < 46) return;
    this.lastTalkBlipMs = nowMs;

    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    const key = speakerKey.toLowerCase();
    let baseHz = 430;
    let wave: OscillatorType = 'triangle';
    let gainPeak = 0.055;
    if (key.includes('survivor') || key.includes('haru')) {
      baseHz = 535;
      wave = 'sine';
      gainPeak = 0.06;
    } else if (key.includes('announcement') || key.includes('pa')) {
      baseHz = 305;
      wave = 'square';
      gainPeak = 0.028;
    } else if (key.includes('player') || key.includes('ren')) {
      baseHz = 415;
      wave = 'triangle';
      gainPeak = 0.052;
    } else if (key.includes('mascot') || key.includes('pocchi')) {
      baseHz = 660;
      wave = 'sine';
      gainPeak = 0.05;
    }

    const jitter = 1 + (Math.random() * 0.14 - 0.07);
    const osc = ctx.createOscillator();
    osc.type = wave;
    osc.frequency.setValueAtTime(baseHz * jitter, now);
    osc.frequency.exponentialRampToValueAtTime(baseHz * jitter * 0.88, now + 0.042);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = wave === 'square' ? 1100 : 1800;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0005, now);
    g.gain.linearRampToValueAtTime(gainPeak, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.048);

    osc.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.054);
  }

  private synthStationChime(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    // Nostalgic Japanese 2-note station announcement chime (E5 -> B4 warm bell)
    const notes: Array<[number, number, number]> = [
      [659.25, 0.0, 0.55],
      [493.88, 0.34, 0.92],
    ];
    for (const [hz, off, dur] of notes) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(hz, now + off);
      const over = ctx.createOscillator();
      over.type = 'triangle';
      over.frequency.setValueAtTime(hz * 2.0, now + off);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0005, now + off);
      g.gain.linearRampToValueAtTime(0.18 * vol, now + off + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0008, now + off + dur);
      const og = ctx.createGain();
      og.gain.value = 0.25;
      osc.connect(g);
      over.connect(og);
      og.connect(g);
      g.connect(this.sfxGain);
      osc.start(now + off);
      over.start(now + off);
      osc.stop(now + off + dur + 0.04);
      over.stop(now + off + dur + 0.04);
    }
  }

  private synthTrainPass(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain || !this.noiseBuffer) return;
    const dur = 4.2;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(190, now);
    lp.frequency.linearRampToValueAtTime(115, now + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.16 * vol, now + 0.6);
    g.gain.linearRampToValueAtTime(0.09 * vol, now + dur - 0.8);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.sfxGain);
    src.start(now);
    src.stop(now + dur + 0.05);

    // Subtle rhythmic rail clacks (ka-thunk, ka-thunk)
    for (const tOff of [0.35, 0.56, 1.45, 1.68, 2.7, 2.95]) {
      this.synthNoiseBurst(ctx, now + tOff, 240, 1.6, 0.06, 0.09 * vol);
    }
  }

  private synthTrainDepart(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain || !this.noiseBuffer) return;
    // Commuter electric traction motor whine rising + fading rumble
    const dur = 4.6;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(86, now);
    osc.frequency.exponentialRampToValueAtTime(248, now + 3.2);
    osc.frequency.exponentialRampToValueAtTime(290, now + dur);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 280;
    bp.Q.value = 2.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0005, now);
    g.gain.linearRampToValueAtTime(0.075 * vol, now + 0.7);
    g.gain.exponentialRampToValueAtTime(0.0006, now + dur);
    osc.connect(bp);
    bp.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + dur + 0.05);
    this.synthTrainPass(ctx, now + 0.25, vol * 0.72);
  }

  private synthTrainDoorOpen(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    // Pneumatic door hiss + soft 2-tone door chime
    this.synthNoiseBurst(ctx, now, 1850, 0.9, 0.42, 0.14 * vol);
    this.synthChimeMelody(ctx, now + 0.08, vol * 0.6, [880, 659.25]);
  }

  private synthLampFlicker(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    for (const off of [0.0, 0.11, 0.24]) {
      this.synthSwitchClick(ctx, now + off, vol * 0.55, 1950);
    }
    const hum = ctx.createOscillator();
    hum.type = 'sawtooth';
    hum.frequency.value = 120;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0005, now + 0.18);
    g.gain.linearRampToValueAtTime(0.032 * vol, now + 0.35);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 1.25);
    hum.connect(lp);
    lp.connect(g);
    g.connect(this.sfxGain);
    hum.start(now + 0.18);
    hum.stop(now + 1.3);
  }

  private synthWoodCreak(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(168, now);
    osc.frequency.linearRampToValueAtTime(118, now + 0.38);
    osc.frequency.linearRampToValueAtTime(142, now + 0.68);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 390;
    bp.Q.value = 5.0;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0005, now);
    g.gain.linearRampToValueAtTime(0.11 * vol, now + 0.12);
    g.gain.exponentialRampToValueAtTime(0.0006, now + 0.72);
    osc.connect(bp);
    bp.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.76);
  }

  private synthClockTickLoud(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    for (const [off, hz] of [[0, 1240], [0.85, 1020], [1.7, 1240], [2.55, 1020]] as Array<[number, number]>) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(hz, now + off);
      osc.frequency.exponentialRampToValueAtTime(340, now + off + 0.018);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0005, now + off);
      g.gain.linearRampToValueAtTime(0.14 * vol, now + off + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0005, now + off + 0.028);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now + off);
      osc.stop(now + off + 0.035);
    }
  }

  private synthChapterCard(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    // Nostalgic warm chord shimmer (D4 + A4 + E5)
    for (const [hz, off] of [[293.66, 0.0], [440.0, 0.08], [659.25, 0.18]] as Array<[number, number]>) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(hz, now + off);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0005, now + off);
      g.gain.linearRampToValueAtTime(0.11 * vol, now + off + 0.16);
      g.gain.exponentialRampToValueAtTime(0.0006, now + off + 2.4);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now + off);
      osc.stop(now + off + 2.5);
    }
  }

  private synthNotePickup(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    // Crisp paper rustle + warm 2-note chime
    this.synthNoiseBurst(ctx, now, 2200, 1.2, 0.16, 0.11 * vol);
    this.synthChimeMelody(ctx, now + 0.06, vol * 0.75, [587.33, 880.0]);
  }

  private synthDetunedMusicBox(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    // Eerie detuned music-box lullaby phrase for C4 (slow metallic tines bending flat)
    const phrase: Array<[number, number, number]> = [
      [523.25, 0.0, 1.15],
      [659.25, 0.62, 1.15],
      [783.99, 1.26, 1.25],
      [734.0, 1.98, 1.45], // slightly flat eerie drop
      [651.5, 2.78, 1.6],
      [514.0, 3.65, 2.2], // detuned downward bend
    ];
    for (const [hz, off, dur] of phrase) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(hz, now + off);
      osc.frequency.linearRampToValueAtTime(hz * 0.985, now + off + dur);

      const tine = ctx.createOscillator();
      tine.type = 'triangle';
      tine.frequency.setValueAtTime(hz * 3.01, now + off);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0005, now + off);
      g.gain.linearRampToValueAtTime(0.14 * vol, now + off + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0006, now + off + dur);

      const tg = ctx.createGain();
      tg.gain.setValueAtTime(0.05 * vol, now + off);
      tg.gain.exponentialRampToValueAtTime(0.0004, now + off + 0.18);

      osc.connect(g);
      tine.connect(tg);
      tg.connect(g);
      g.connect(this.sfxGain);

      osc.start(now + off);
      tine.start(now + off);
      osc.stop(now + off + dur + 0.05);
      tine.stop(now + off + 0.22);
    }
  }

  private synthBreakerTrip(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    // Heavy electrical clunk + descending power-down whine
    this.synthSwitchClick(ctx, now, vol * 1.25, 820);
    this.synthNoiseBurst(ctx, now, 320, 1.1, 0.18, 0.3 * vol);
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(180, now + 0.02);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.85);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 340;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now + 0.02);
    g.gain.linearRampToValueAtTime(0.18 * vol, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0006, now + 0.9);
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.sfxGain);
    osc.start(now + 0.02);
    osc.stop(now + 0.95);
  }

  private synthBreakerRestore(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    // Crisp metallic lever throw + rising fluorescent hum startup
    this.synthSwitchClick(ctx, now, vol * 1.15, 1380);
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(55, now + 0.05);
    osc.frequency.exponentialRampToValueAtTime(120, now + 0.55);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now + 0.05);
    g.gain.linearRampToValueAtTime(0.14 * vol, now + 0.14);
    g.gain.exponentialRampToValueAtTime(0.0006, now + 0.72);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now + 0.05);
    osc.stop(now + 0.78);
  }

  private synthWindChime(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    // Glass furin wind chime (delicate high shimmer)
    const freqs = [1760, 2217.5, 2637.0];
    freqs.forEach((hz, i) => {
      const off = i * 0.09 + Math.random() * 0.04;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(hz * (0.98 + Math.random() * 0.04), now + off);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0004, now + off);
      g.gain.linearRampToValueAtTime(0.075 * vol, now + off + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0004, now + off + 0.95);
      osc.connect(g);
      g.connect(this.sfxGain!);
      osc.start(now + off);
      osc.stop(now + off + 1.0);
    });
  }

  private synthSafeUnlock(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    // Tumbler bolt drop + heavy steel latch clunk + chime
    this.synthSwitchClick(ctx, now, vol * 0.9, 2600);
    this.synthSwitchClick(ctx, now + 0.12, vol * 1.1, 950);
    this.synthNoiseBurst(ctx, now + 0.16, 480, 1.5, 0.18, 0.22 * vol);
    this.synthChimeMelody(ctx, now + 0.22, vol * 0.85, [523.25, 659.25, 783.99]);
  }

  private synthGateCreak(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    // Rusty garden gate hinge squeak + wooden latch clack
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.linearRampToValueAtTime(590, now + 0.18);
    osc.frequency.linearRampToValueAtTime(340, now + 0.42);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 980;
    bp.Q.value = 5.5;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0005, now);
    g.gain.linearRampToValueAtTime(0.095 * vol, now + 0.07);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.46);
    osc.connect(bp);
    bp.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.5);
    this.synthSwitchClick(ctx, now + 0.4, vol * 0.65, 1100);
  }

  private synthScrewUnscrew(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    for (const off of [0.0, 0.11, 0.22, 0.34]) {
      this.synthSwitchClick(ctx, now + off, vol * 0.5, 2400 + off * 900);
    }
  }

  private synthMusicBoxStop(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    // Short delicate music-box melody that cuts off abruptly mid-note (for C3-2)
    const phrase: Array<[number, number, number]> = [
      [659.25, 0.0, 0.55],
      [783.99, 0.48, 0.55],
      [987.77, 0.96, 0.55],
      [880.0, 1.48, 0.6],
      [783.99, 2.02, 0.24], // abrupt stop mid-note!
    ];
    for (const [hz, off, dur] of phrase) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(hz, now + off);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0004, now + off);
      g.gain.linearRampToValueAtTime(0.11 * vol, now + off + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0005, now + off + dur);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now + off);
      osc.stop(now + off + dur + 0.02);
    }
    this.synthSwitchClick(ctx, now + 2.26, vol * 0.6, 1500);
  }

  private synthCameraAlert(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    // Urgent twin-pulse security camera red alert klaxon
    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.24;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(920, t);
      osc.frequency.linearRampToValueAtTime(1240, t + 0.14);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1120;
      bp.Q.value = 2.2;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0005, t);
      g.gain.linearRampToValueAtTime(0.16 * vol, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0006, t + 0.18);
      osc.connect(bp);
      bp.connect(g);
      g.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.2);
    }
  }

  private synthAlarmSiren(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    // Urgent high-estate security siren sweep (4 pulses)
    for (let i = 0; i < 4; i++) {
      const t = now + i * 0.42;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(640, t);
      osc.frequency.linearRampToValueAtTime(1180, t + 0.2);
      osc.frequency.linearRampToValueAtTime(620, t + 0.38);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 980;
      bp.Q.value = 1.9;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0005, t);
      g.gain.linearRampToValueAtTime(0.15 * vol, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0006, t + 0.39);
      osc.connect(bp);
      bp.connect(g);
      g.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.41);
    }
  }

  private synthSecurityHum(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(118, now);
    osc.frequency.linearRampToValueAtTime(126, now + 0.6);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0005, now);
    g.gain.linearRampToValueAtTime(0.065 * vol, now + 0.1);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.72);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.75);
  }

  private synthDumbwaiterHum(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    // Mechanical pulley rattle + electric hoist motor
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(84, now);
    osc.frequency.linearRampToValueAtTime(132, now + 1.1);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 340;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0005, now);
    g.gain.linearRampToValueAtTime(0.11 * vol, now + 0.18);
    g.gain.exponentialRampToValueAtTime(0.0006, now + 1.35);
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 1.4);
    this.synthNoiseBurst(ctx, now + 0.15, 780, 1.8, 0.85, 0.08 * vol);
  }

  private synthVaultWheel(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    // Heavy steel spoke rotation clicks + deadbolt retract thud
    for (const off of [0.0, 0.16, 0.34, 0.56]) {
      this.synthSwitchClick(ctx, now + off, vol * 0.95, 740 + off * 420);
    }
    this.synthNoiseBurst(ctx, now + 0.62, 320, 1.3, 0.32, 0.24 * vol);
    this.synthChimeMelody(ctx, now + 0.72, vol * 0.75, [392.0, 523.25]);
  }

  private synthLaserHum(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.linearRampToValueAtTime(265, now + 0.35);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0004, now);
    g.gain.linearRampToValueAtTime(0.055 * vol, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0004, now + 0.42);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.45);
  }

  private synthTidyProp(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    // Neat gentle wooden set-down / drawer shut click
    this.synthSwitchClick(ctx, now, vol * 0.72, 1080);
    this.synthNoiseBurst(ctx, now + 0.03, 680, 1.8, 0.12, 0.12 * vol);
  }

  private synthDoorLockBolt(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    // Sharp steel deadbolt sliding shut behind Perfectionist
    this.synthSwitchClick(ctx, now, vol * 1.0, 1650);
    this.synthSwitchClick(ctx, now + 0.075, vol * 1.15, 920);
  }

  private synthHostessHumNote(ctx: AudioContext, prox01: number, step: number): void {
    if (!this.ambienceGain || prox01 <= 0.02) return;
    const now = ctx.currentTime;
    // Soft polite pentatonic humming lullaby — louder as she approaches
    const melody = [392.0, 440.0, 523.25, 440.0, 392.0, 329.63, 392.0, 349.23];
    const hz = melody[step % melody.length];
    const dur = 0.72;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(hz, now);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 4.6;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 3.2;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 920;

    const g = ctx.createGain();
    const amp = (0.028 + prox01 * 0.14) * 0.85;
    g.gain.setValueAtTime(0.0005, now);
    g.gain.linearRampToValueAtTime(amp, now + 0.14);
    g.gain.exponentialRampToValueAtTime(0.0006, now + dur);

    osc.connect(lp);
    lp.connect(g);
    g.connect(this.ambienceGain);
    osc.start(now);
    lfo.start(now);
    osc.stop(now + dur + 0.05);
    lfo.stop(now + dur + 0.05);
  }

  private synthCroonerSingNote(ctx: AudioContext, prox01: number, step: number): void {
    if (!this.ambienceGain || prox01 <= 0.02) return;
    const now = ctx.currentTime;
    // Loud boastful off-key wobbly stage ballad
    const notes = [196.0, 233.08, 261.63, 293.66, 246.94, 220.0, 185.0, 261.63];
    const hz = notes[step % notes.length];
    const dur = 0.56;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(hz, now);
    osc.frequency.linearRampToValueAtTime(hz * (step % 2 === 0 ? 1.07 : 0.94), now + dur);

    // Wide wobbly stage vibrato
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 6.8;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 14.5;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 720;
    bp.Q.value = 2.0;

    const g = ctx.createGain();
    const amp = 0.05 + prox01 * 0.2;
    g.gain.setValueAtTime(0.0005, now);
    g.gain.linearRampToValueAtTime(amp, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0008, now + dur);

    osc.connect(bp);
    bp.connect(g);
    g.connect(this.ambienceGain);
    osc.start(now);
    lfo.start(now);
    osc.stop(now + dur + 0.05);
    lfo.stop(now + dur + 0.05);
  }

  public playFootstep(
    surface: SurfaceTag,
    position: Vec3Like,
    stance: 'crouch' | 'walk' | 'run'
  ): void {
    const vol = stance === 'crouch' ? 0.34 : stance === 'run' ? 1.0 : 0.68;
    const radius =
      stance === 'crouch'
        ? GAME_CONFIG.noiseRadii.crouchStep
        : stance === 'run'
          ? GAME_CONFIG.noiseRadii.runStep
          : GAME_CONFIG.noiseRadii.walkStep;
    this.playSfx(`footstep_${surface}` as SfxName, position, vol, radius);
  }

  private synthFootstep(
    ctx: AudioContext,
    now: number,
    profile: (typeof SURFACE_PROFILES)[SurfaceTag],
    vol: number
  ): void {
    if (!this.sfxGain || !this.noiseBuffer) return;
    // Random pitch variation +/- 8%
    const pitchJitter = 1 + (Math.random() * 0.16 - 0.08);

    // 1. Filtered noise scuff
    const nSrc = ctx.createBufferSource();
    nSrc.buffer = this.noiseBuffer;
    nSrc.playbackRate.value = pitchJitter;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = profile.filterFreq * pitchJitter;
    filter.Q.value = profile.filterQ;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.001, now);
    nGain.gain.linearRampToValueAtTime(profile.noiseGain * vol, now + 0.008);
    nGain.gain.exponentialRampToValueAtTime(0.0008, now + profile.dur);

    nSrc.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.sfxGain);
    nSrc.start(now, Math.random() * 1.2, profile.dur + 0.02);

    // 2. Short low thump
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    const startHz = profile.thumpFreq * pitchJitter;
    osc.frequency.setValueAtTime(startHz, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(32, startHz * 0.42), now + 0.065);
    const oGain = ctx.createGain();
    oGain.gain.setValueAtTime(0.001, now);
    oGain.gain.linearRampToValueAtTime(profile.thumpGain * vol, now + 0.005);
    oGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.075);

    osc.connect(oGain);
    oGain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.085);
  }

  private synthSlidingDoor(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain || !this.noiseBuffer) return;
    // 0.35 s wooden track rumble
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(320, now);
    filter.frequency.linearRampToValueAtTime(240, now + 0.32);
    filter.Q.value = 2.6;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.28 * vol, now + 0.04);
    g.gain.setValueAtTime(0.24 * vol, now + 0.25);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    src.start(now, Math.random() * 1.0, 0.37);

    // Soft end stop thud at 0.31 s
    const thud = ctx.createOscillator();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(110, now + 0.3);
    thud.frequency.exponentialRampToValueAtTime(48, now + 0.37);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.0001, now + 0.295);
    tg.gain.linearRampToValueAtTime(0.24 * vol, now + 0.305);
    tg.gain.exponentialRampToValueAtTime(0.0008, now + 0.38);
    thud.connect(tg);
    tg.connect(this.sfxGain);
    thud.start(now + 0.295);
    thud.stop(now + 0.39);
  }

  private synthHingeDoor(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    // Subtle wooden hinge creak (FM-modulated triangle)
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(310, now);
    osc.frequency.linearRampToValueAtTime(440, now + 0.14);
    osc.frequency.linearRampToValueAtTime(275, now + 0.28);

    lfo.frequency.value = 38;
    lfoGain.gain.value = 26;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 640;
    filter.Q.value = 4.2;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.11 * vol, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.3);

    osc.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    lfo.start(now);
    osc.stop(now + 0.31);
    lfo.stop(now + 0.31);

    // Latch click
    this.synthSwitchClick(ctx, now + 0.01, vol * 0.55, 1300);
  }

  private synthSwitchClick(ctx: AudioContext, now: number, vol: number, freq: number): void {
    if (!this.sfxGain) return;
    for (const offset of [0, 0.022]) {
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq * (offset === 0 ? 1.0 : 1.32), now + offset);
      osc.frequency.exponentialRampToValueAtTime(420, now + offset + 0.018);

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = freq;
      filter.Q.value = 2.0;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now + offset);
      g.gain.linearRampToValueAtTime(0.22 * vol, now + offset + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0008, now + offset + 0.02);

      osc.connect(filter);
      filter.connect(g);
      g.connect(this.sfxGain);
      osc.start(now + offset);
      osc.stop(now + offset + 0.024);
    }
  }

  private synthNoiseBurst(
    ctx: AudioContext,
    now: number,
    freq: number,
    q: number,
    dur: number,
    vol: number
  ): void {
    if (!this.sfxGain || !this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0008, now + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.sfxGain);
    src.start(now, Math.random() * 1.0, dur + 0.02);
  }

  private synthToiletFlush(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain || !this.noiseBuffer) return;
    // Handle clack + 1.5s swirling water whoosh + cistern fill hiss
    this.synthSwitchClick(ctx, now, vol * 0.8, 1200);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(620, now + 0.04);
    f.frequency.exponentialRampToValueAtTime(240, now + 0.85);
    f.frequency.exponentialRampToValueAtTime(1100, now + 1.45);
    f.Q.value = 1.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now + 0.03);
    g.gain.linearRampToValueAtTime(0.28 * vol, now + 0.18);
    g.gain.exponentialRampToValueAtTime(0.08 * vol, now + 1.15);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.65);
    src.connect(f);
    f.connect(g);
    g.connect(this.sfxGain);
    src.start(now + 0.03);
    src.stop(now + 1.68);
  }

  private synthWaterTap(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain || !this.noiseBuffer) return;
    this.synthSwitchClick(ctx, now, vol * 0.55, 1600);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(1950, now + 0.03);
    f.frequency.linearRampToValueAtTime(1450, now + 0.45);
    f.Q.value = 1.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now + 0.02);
    g.gain.linearRampToValueAtTime(0.18 * vol, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    src.connect(f);
    f.connect(g);
    g.connect(this.sfxGain);
    src.start(now + 0.02, Math.random() * 0.9, 0.52);
  }

  private synthKettleWhistle(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1850, now);
    osc.frequency.exponentialRampToValueAtTime(2420, now + 0.35);
    osc.frequency.linearRampToValueAtTime(2360, now + 0.85);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.12 * vol, now + 0.22);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.95);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.98);
  }

  private synthWasherRumble(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain || !this.noiseBuffer) return;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(48, now);
    osc.frequency.linearRampToValueAtTime(66, now + 0.6);
    osc.frequency.linearRampToValueAtTime(52, now + 1.35);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 180;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.28 * vol, now + 0.15);
    g.gain.setValueAtTime(0.24 * vol, now + 1.1);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.48);
    osc.connect(f);
    f.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 1.5);
    this.synthNoiseBurst(ctx, now + 0.08, 320, 1.5, 1.25, 0.16 * vol);
  }

  private synthChimeMelody(ctx: AudioContext, now: number, vol: number, freqs: number[]): void {
    if (!this.sfxGain) return;
    freqs.forEach((hz, idx) => {
      const t = now + idx * 0.1;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = hz;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.15 * vol, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.24);
      osc.connect(g);
      g.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  private synthRotaryPhone(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    // Classic twin-bell rotary ring burst
    for (let b = 0; b < 8; b++) {
      const t = now + b * 0.055;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = b % 2 === 0 ? 1180 : 1490;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.16 * vol, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.05);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.054);
    }
  }

  private synthHamsterSqueak(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.11;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(2900, t);
      osc.frequency.exponentialRampToValueAtTime(4100, t + 0.045);
      osc.frequency.exponentialRampToValueAtTime(3200, t + 0.085);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.12 * vol, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.09);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.095);
    }
  }

  private synthKeyJingle(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    [3200, 4150, 3680, 4720].forEach((hz, idx) => {
      const t = now + idx * 0.042;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = hz;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.14 * vol, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.14);
      osc.connect(g);
      g.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + 0.15);
    });
  }

  private synthUnlockClick(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    this.synthSwitchClick(ctx, now, vol, 1450);
    this.synthSwitchClick(ctx, now + 0.09, vol * 1.15, 2250);
  }

  private synthPropKnock(
    ctx: AudioContext,
    now: number,
    vol: number,
    kind: 'soft' | 'hard' | 'glass'
  ): void {
    if (!this.sfxGain) return;
    if (kind === 'glass') {
      // Bright ceramic/glass/metal clatter
      [2150, 2940, 3810, 2480].forEach((hz, idx) => {
        const t = now + idx * 0.032;
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(hz * (0.94 + Math.random() * 0.12), t);
        osc.frequency.exponentialRampToValueAtTime(hz * 0.82, t + 0.14);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.2 * vol, t + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0008, t + 0.16);
        osc.connect(g);
        g.connect(this.sfxGain!);
        osc.start(t);
        osc.stop(t + 0.17);
      });
      this.synthNoiseBurst(ctx, now, 3400, 1.4, 0.16, 0.22 * vol);
      return;
    }

    const baseHz = kind === 'hard' ? 195 : 280;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(baseHz * (0.92 + Math.random() * 0.16), now);
    osc.frequency.exponentialRampToValueAtTime(62, now + (kind === 'hard' ? 0.11 : 0.075));
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime((kind === 'hard' ? 0.34 : 0.22) * vol, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0008, now + (kind === 'hard' ? 0.12 : 0.085));
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.13);
    this.synthNoiseBurst(ctx, now, kind === 'hard' ? 1100 : 1500, 1.6, 0.07, (kind === 'hard' ? 0.22 : 0.12) * vol);
  }

  private synthBirdChirp(ctx: AudioContext): void {
    if (!this.ambienceGain) return;
    const now = ctx.currentTime;
    const base = 2400 + Math.random() * 1400;
    const notes = Math.random() > 0.4 ? 2 : 3;
    for (let i = 0; i < notes; i++) {
      const t = now + i * 0.13;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base, t);
      osc.frequency.exponentialRampToValueAtTime(base * (1.2 + Math.random() * 0.25), t + 0.055);
      osc.frequency.exponentialRampToValueAtTime(base * 0.92, t + 0.1);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.028, t + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0005, t + 0.11);
      osc.connect(g);
      g.connect(this.ambienceGain);
      osc.start(t);
      osc.stop(t + 0.12);
    }
  }

  private synthCricketPulse(ctx: AudioContext): void {
    if (!this.ambienceGain) return;
    const now = ctx.currentTime;
    const freq = 4150 + Math.random() * 450;
    for (let i = 0; i < 4; i++) {
      const t = now + i * 0.065;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.018, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0004, t + 0.048);
      osc.connect(g);
      g.connect(this.ambienceGain);
      osc.start(t);
      osc.stop(t + 0.055);
    }
  }

  private synthCicadaBurst(ctx: AudioContext, hillWeight: number): void {
    if (!this.ambienceGain || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const dur = 1.6 + Math.random() * 1.1;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 5200 + Math.random() * 750;
    filter.Q.value = 5.5;

    const lfo = ctx.createOscillator();
    lfo.frequency.value = 18 + Math.random() * 5;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.011 * hillWeight;

    const g = ctx.createGain();
    const peak = 0.022 * hillWeight;
    g.gain.setValueAtTime(0.0004, now);
    g.gain.linearRampToValueAtTime(peak, now + 0.35);
    g.gain.setValueAtTime(peak * 0.9, now + dur - 0.45);
    g.gain.exponentialRampToValueAtTime(0.0004, now + dur);

    lfo.connect(lfoGain);
    lfoGain.connect(g.gain);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.ambienceGain);

    src.start(now);
    lfo.start(now);
    src.stop(now + dur + 0.05);
    lfo.stop(now + dur + 0.05);
  }

  private synthOwlHoot(ctx: AudioContext, hillWeight: number): void {
    if (!this.ambienceGain) return;
    const now = ctx.currentTime;
    const baseHz = 435 + Math.random() * 45;
    for (const [offset, mult, dur] of [
      [0.0, 1.0, 0.34],
      [0.44, 0.89, 0.56],
    ] as Array<[number, number, number]>) {
      const t = now + offset;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseHz * mult, t);
      osc.frequency.exponentialRampToValueAtTime(baseHz * mult * 0.94, t + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0004, t);
      g.gain.linearRampToValueAtTime(0.036 * hillWeight, t + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0004, t + dur);
      osc.connect(g);
      g.connect(this.ambienceGain);
      osc.start(t);
      osc.stop(t + dur + 0.04);
    }
  }

  private synthClockTick(ctx: AudioContext, distAtten: number): void {
    if (!this.ambienceGain || distAtten < 0.05) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1120, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.014);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.045 * distAtten, now + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0004, now + 0.018);
    osc.connect(g);
    g.connect(this.ambienceGain);
    osc.start(now);
    osc.stop(now + 0.022);
  }

  private synthDistantTrainRumble(ctx: AudioContext, atten: number): void {
    if (!this.ambienceGain || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const dur = 7.5;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(135, now);
    filter.frequency.linearRampToValueAtTime(210, now + dur * 0.5);
    filter.frequency.linearRampToValueAtTime(110, now + dur);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0005, now);
    g.gain.linearRampToValueAtTime(0.11 * atten, now + dur * 0.45);
    g.gain.exponentialRampToValueAtTime(0.0005, now + dur);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.ambienceGain);
    src.start(now);
    src.stop(now + dur + 0.05);
  }

  private synthCrossingBell(ctx: AudioContext, atten: number): void {
    if (!this.ambienceGain || atten < 0.04) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = 784; // nostalgic Japanese kan-kan bell tone
    const overtone = ctx.createOscillator();
    overtone.type = 'sine';
    overtone.frequency.value = 1572;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.06 * atten, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0004, now + 0.36);

    osc.connect(g);
    overtone.connect(g);
    g.connect(this.ambienceGain);
    osc.start(now);
    overtone.start(now);
    osc.stop(now + 0.38);
    overtone.stop(now + 0.38);
  }

  private synthLockedDoor(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    // Double short metallic rattle/thud
    for (const offset of [0, 0.085]) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(160, now + offset);
      osc.frequency.exponentialRampToValueAtTime(62, now + offset + 0.055);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now + offset);
      g.gain.linearRampToValueAtTime(0.24 * vol, now + offset + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0008, now + offset + 0.065);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now + offset);
      osc.stop(now + offset + 0.07);
    }
  }

  private synthDrawerSlide(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain || !this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.linearRampToValueAtTime(340, now + 0.22);
    filter.Q.value = 2.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.2 * vol, now + 0.025);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    src.start(now, Math.random() * 1.0, 0.26);
  }

  private synthDuskBell(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    // Nostalgic Japanese evening town chime (4-note Westminster/Yuuyake bell)
    const freqs = [523.25, 440.0, 392.0, 329.63];
    freqs.forEach((f, i) => {
      const t = now + i * 0.42;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = f;
      const over = ctx.createOscillator();
      over.type = 'triangle';
      over.frequency.value = f * 2.005;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0005, t);
      g.gain.linearRampToValueAtTime(0.18 * vol, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0005, t + 0.95);
      osc.connect(g);
      over.connect(g);
      g.connect(this.sfxGain!);
      osc.start(t);
      over.start(t);
      osc.stop(t + 1.0);
      over.stop(t + 1.0);
    });
  }

  private synthPartPickup(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    const notes = [659.25, 880.0, 1174.66];
    notes.forEach((f, i) => {
      const t = now + i * 0.065;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = f;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.16 * vol, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0006, t + 0.24);
      osc.connect(g);
      g.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  private synthPartAttach(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    // Mechanical click + rising harmonic shrine-machine chime
    this.synthSwitchClick(ctx, now, vol * 0.8, 1200);
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((f, i) => {
      const t = now + 0.06 + i * 0.095;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = f;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.18 * vol, t + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0006, t + 0.42);
      osc.connect(g);
      g.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + 0.45);
    });
  }

  private synthCaughtSting(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    // Dramatic low dissonant boom (teen-rated tension, no harsh distortion)
    for (const f of [92, 97.5, 138.6]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.62, now + 1.15);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 340;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.16 * vol, now + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 1.25);
      osc.connect(filter);
      filter.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 1.3);
    }
  }

  private synthCreatureDoor(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    // Heavy uncanny door shove + slow wooden creak
    this.synthHingeDoor(ctx, now, vol * 1.15);
    this.synthNoiseBurst(ctx, now + 0.04, 240, 1.4, 0.28, 0.28 * vol);
  }

  private synthCreatureJumpscare(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    // Teen-rated uncanny sting: sub-bass slam + metallic brass cluster + squeaky mascot chirp-warp
    this.synthCaughtSting(ctx, now, vol * 1.15);
    const shriekFreqs = [587.3, 622.25, 830.6, 1174.6];
    for (const f of shriekFreqs) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f * 0.92, now);
      osc.frequency.exponentialRampToValueAtTime(f * 1.18, now + 0.12);
      osc.frequency.exponentialRampToValueAtTime(f * 0.74, now + 0.72);
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1350;
      filter.Q.value = 2.4;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.11 * vol, now + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.75);
      osc.connect(filter);
      filter.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.78);
    }
    this.synthNoiseBurst(ctx, now, 920, 0.9, 0.34, 0.26 * vol);
  }

  private synthMusicPulse(ctx: AudioContext, threat: MusicThreatLayer, step: number): void {
    if (!this.musicGain) return;
    const now = ctx.currentTime;
    if (threat === 'calm') {
      // Gentle 90s suburban pentatonic electric-piano chime
      const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 659.25, 587.33, 523.25];
      const hz = scale[step % scale.length];
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = hz;
      const over = ctx.createOscillator();
      over.type = 'triangle';
      over.frequency.value = hz * 2;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0004, now);
      g.gain.linearRampToValueAtTime(0.042, now + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0004, now + 1.45);
      osc.connect(g);
      over.connect(g);
      g.connect(this.musicGain);
      osc.start(now);
      over.start(now);
      osc.stop(now + 1.5);
      over.stop(now + 1.5);
    } else if (threat === 'tension') {
      // Sparse eerie muted woodblock / low piano pluck
      const notes = [146.83, 155.56, 138.59, 146.83];
      const hz = notes[step % notes.length];
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = hz;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0005, now);
      g.gain.linearRampToValueAtTime(0.075, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0005, now + 0.52);
      osc.connect(g);
      g.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 0.56);
    } else {
      // Driving chase bassline + sharp offbeat stab
      const bass = [73.42, 73.42, 77.78, 87.31, 73.42, 82.41, 77.78, 69.3];
      const hz = bass[step % bass.length];
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = hz;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(540, now);
      f.frequency.exponentialRampToValueAtTime(160, now + 0.19);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.145, now + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.21);
      osc.connect(f);
      f.connect(g);
      g.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 0.23);
    }
  }

  private synthHeartbeat(ctx: AudioContext, urgency01: number): void {
    if (!this.ambienceGain) return;
    const now = ctx.currentTime;
    const vol = 0.09 + urgency01 * 0.24;
    for (const [offset, startHz, amp] of [
      [0, 74, vol],
      [0.19, 60, vol * 0.72],
    ] as Array<[number, number, number]>) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(startHz, now + offset);
      osc.frequency.exponentialRampToValueAtTime(34, now + offset + 0.13);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0005, now + offset);
      g.gain.linearRampToValueAtTime(amp, now + offset + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0005, now + offset + 0.16);
      osc.connect(g);
      g.connect(this.ambienceGain);
      osc.start(now + offset);
      osc.stop(now + offset + 0.18);
    }
  }

  public update(dt: number, state: AudioUpdateState): void {
    this.listenerPos = state.listenerPos;
    if (this.indoor !== state.indoor) {
      this.indoor = state.indoor;
      this.updateReverbSend();
    }

    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    // Update 3D AudioListener for PannerNode (kitchen fridge hum)
    const listener = this.ctx.listener;
    if (listener.positionX) {
      listener.positionX.setTargetAtTime(state.listenerPos.x, now, 0.03);
      listener.positionY.setTargetAtTime(state.listenerPos.y, now, 0.03);
      listener.positionZ.setTargetAtTime(state.listenerPos.z, now, 0.03);
      listener.forwardX.setTargetAtTime(state.listenerForward.x, now, 0.03);
      listener.forwardY.setTargetAtTime(state.listenerForward.y, now, 0.03);
      listener.forwardZ.setTargetAtTime(state.listenerForward.z, now, 0.03);
      listener.upX.value = 0;
      listener.upY.value = 1;
      listener.upZ.value = 0;
    }

    // Smoothly blend outdoor vs indoor continuous beds (mute when paused)
    const active = state.paused ? 0 : 1;
    const outage = Boolean(state.indoor && state.powerOutage);
    const urgency = Math.max(0, Math.min(1, state.nightUrgency01 ?? 0));
    const alt01 = Math.max(0, Math.min(1, (state.altitudeY ?? 0) / 45.0));
    const baseWind = state.timeOfDay === 'night' ? 0.042 : 0.032;
    const windTarget = active * (state.indoor ? 0.006 : baseWind + alt01 * 0.068);
    const windCutoff = state.indoor ? 220 : 340 + alt01 * 620;
    const roomTarget = active * (state.indoor ? (outage ? 0.012 : 0.026) : 0.0);
    // Power outage cuts fridge hum immediately and starts the low eerie drone!
    const fridgeTarget = active * (state.indoor && !outage ? 0.055 : 0.0);
    const droneTarget =
      active *
      (outage
        ? 0.088
        : state.timeOfDay === 'night'
          ? 0.045 + urgency * 0.09
          : 0.0);

    if (this.windGain) this.windGain.gain.setTargetAtTime(windTarget, now, 0.25);
    if (this.windFilter) this.windFilter.frequency.setTargetAtTime(windCutoff, now, 0.3);
    if (this.roomToneGain) this.roomToneGain.gain.setTargetAtTime(roomTarget, now, 0.25);
    if (this.fridgeGain) this.fridgeGain.gain.setTargetAtTime(fridgeTarget, now, 0.12);
    if (this.nightDroneGain) this.nightDroneGain.gain.setTargetAtTime(droneTarget, now, 0.25);

    // Adaptive 3-layer procedural music crossfade (calm / tension / chase) with cutscene override
    const isCutsceneSilent = this.cutsceneMusicOverride === 'silence';
    const threat: MusicThreatLayer =
      this.cutsceneMusicOverride && this.cutsceneMusicOverride !== 'silence'
        ? this.cutsceneMusicOverride
        : (state.creatureThreat ?? 'calm');
    const musicActive = isCutsceneSilent ? 0 : active;
    const calmTarget = musicActive * (threat === 'calm' ? (state.timeOfDay === 'day' ? 0.052 : 0.032) : 0.0);
    const tensionTarget = musicActive * (threat === 'tension' ? 0.088 : threat === 'chase' ? 0.055 : 0.0);
    const chaseTarget = musicActive * (threat === 'chase' ? 0.105 : 0.0);
    if (this.calmPadGain) this.calmPadGain.gain.setTargetAtTime(calmTarget, now, 0.45);
    if (this.tensionPadGain) this.tensionPadGain.gain.setTargetAtTime(tensionTarget, now, 0.32);
    if (this.chasePadGain) this.chasePadGain.gain.setTargetAtTime(chaseTarget, now, 0.22);

    if (state.paused) return;

    // Rhythmic musical layer pulse (calm chime / tension pluck / chase bassline)
    if (!isCutsceneSilent) {
      this.musicStepTimer -= dt;
      if (this.musicStepTimer <= 0) {
        this.synthMusicPulse(this.ctx, threat, this.musicStepIndex++);
        this.musicStepTimer = threat === 'chase' ? 0.22 : threat === 'tension' ? 0.92 : 2.65;
      }
    }

    // Heartbeat linked to creature distance AND night countdown urgency
    const cDist = state.creatureDistance ?? Infinity;
    const creatureProx01 = Number.isFinite(cDist) && cDist < 18
      ? Math.max(0, Math.min(1, 1 - cDist / 18))
      : 0;
    const combinedUrgency = Math.max(
      state.timeOfDay === 'night' ? urgency : 0,
      creatureProx01
    );
    if (combinedUrgency > 0.05) {
      this.heartbeatTimer -= dt;
      if (this.heartbeatTimer <= 0) {
        this.synthHeartbeat(this.ctx, combinedUrgency);
        // BPM rises from ~56 BPM (1.07s) up to ~138 BPM (0.43s) when creature is right behind player
        this.heartbeatTimer = Math.max(0.42, 1.07 - combinedUrgency * 0.65);
      }
    } else {
      this.heartbeatTimer = 0.25;
    }

    // Archetype vocal tells: Hostess soft hum & Crooner loud wobbly singing
    const vocalMode = state.archetypeVocalMode ?? 'none';
    const vocalProx = Math.max(0, Math.min(1, state.archetypeVocalProx01 ?? 0));
    if (vocalMode !== 'none' && vocalProx > 0.03) {
      this.vocalStepTimer -= dt;
      if (this.vocalStepTimer <= 0) {
        if (vocalMode === 'hostess_hum') {
          this.synthHostessHumNote(this.ctx, vocalProx, this.vocalStepIndex++);
          this.vocalStepTimer = 0.78;
        } else if (vocalMode === 'crooner_sing') {
          this.synthCroonerSingNote(this.ctx, vocalProx, this.vocalStepIndex++);
          this.vocalStepTimer = 0.52;
        } else if (vocalMode === 'crooner_sleep_hum') {
          this.synthCroonerSleepHumNote(this.ctx, vocalProx, this.vocalStepIndex++);
          this.vocalStepTimer = 1.05;
        }
      }
    } else {
      this.vocalStepTimer = 0.1;
    }

    if (!state.indoor) {
      const hillWeight = Math.min(1, 0.35 + alt01 * 0.85);
      // Daytime birds + forest cicadas vs Dusk/Night crickets + distant hill owl
      if (state.timeOfDay === 'day') {
        this.birdTimer -= dt;
        if (this.birdTimer <= 0) {
          this.synthBirdChirp(this.ctx);
          this.birdTimer = 3.8 + Math.random() * 5.2;
        }
        this.cicadaTimer -= dt;
        if (this.cicadaTimer <= 0) {
          if (alt01 > 0.04 || state.listenerPos.z < -26) {
            this.synthCicadaBurst(this.ctx, hillWeight);
          }
          this.cicadaTimer = 3.4 + Math.random() * 4.2;
        }
      } else {
        this.cricketTimer -= dt;
        if (this.cricketTimer <= 0) {
          this.synthCricketPulse(this.ctx);
          this.cricketTimer = 0.75 + Math.random() * 1.1;
        }
        this.owlTimer -= dt;
        if (this.owlTimer <= 0) {
          if (alt01 > 0.04 || state.listenerPos.z < -26) {
            this.synthOwlHoot(this.ctx, hillWeight);
          }
          this.owlTimer = 10.5 + Math.random() * 11.0;
        }
      }

      // Distant train rumble every 60-120 s + crossing bell near rails
      const rail = GAME_CONFIG.audio.railCrossingPos;
      const railDist = Math.hypot(state.listenerPos.x - rail.x, state.listenerPos.z - rail.z);
      const railAtten = Math.max(0.18, 1 - railDist / 95);

      this.trainTimer -= dt;
      if (this.trainTimer <= 0) {
        this.synthDistantTrainRumble(this.ctx, railAtten);
        this.trainActiveSec = 6.5;
        this.bellTimer = 0;
        const span = GAME_CONFIG.audio.trainIntervalMaxSec - GAME_CONFIG.audio.trainIntervalMinSec;
        this.trainTimer = GAME_CONFIG.audio.trainIntervalMinSec + Math.random() * span;
      }

      if (this.trainActiveSec > 0) {
        this.trainActiveSec -= dt;
        this.bellTimer -= dt;
        if (this.bellTimer <= 0) {
          const bellAtten = Math.max(0, 1 - railDist / 46);
          if (bellAtten > 0.05) {
            this.synthCrossingBell(this.ctx, bellAtten);
          }
          this.bellTimer = 0.52;
        }
      }
    } else if (!state.powerOutage) {
      // Indoors (when power is ON): soft 1 Hz wall clock tick
      this.clockTimer += dt;
      if (this.clockTimer >= 1.0) {
        this.clockTimer -= 1.0;
        const clk = GAME_CONFIG.audio.livingClockPos;
        const dist = Math.hypot(
          state.listenerPos.x - clk.x,
          state.listenerPos.y - clk.y,
          state.listenerPos.z - clk.z
        );
        const atten = Math.max(0, 1 - dist / 7.5);
        this.synthClockTick(this.ctx, atten);
      }
    }
  }

  private synthShutterCrank(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    // Metallic rattling rolling-shutter slat clatter + winch ratchet
    for (let i = 0; i < 4; i++) {
      const t = now + i * 0.075;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(160 + i * 28, t);
      osc.frequency.exponentialRampToValueAtTime(92, t + 0.06);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.18 * vol, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.065);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.07);
    }
    this.synthNoiseBurst(ctx, now, 1350, 1.4, 0.34, 0.24 * vol);
  }

  private synthRegisterBell(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    // Classic Showa mechanical cash register CHING! + drawer slide
    this.synthNoiseBurst(ctx, now, 950, 1.2, 0.14, 0.16 * vol);
    for (const [hz, amp, dur] of [
      [1864.7, 0.26, 0.85],
      [3729.3, 0.13, 0.55],
      [2810.0, 0.08, 0.42],
    ] as Array<[number, number, number]>) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(hz, now + 0.04);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0008, now + 0.04);
      g.gain.linearRampToValueAtTime(amp * vol, now + 0.048);
      g.gain.exponentialRampToValueAtTime(0.0005, now + 0.04 + dur);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now + 0.04);
      osc.stop(now + 0.08 + dur);
    }
  }

  private synthCrateDrag(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(118, now);
    osc.frequency.exponentialRampToValueAtTime(64, now + 0.22);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.24 * vol, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.24);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.26);
    this.synthNoiseBurst(ctx, now, 620, 1.0, 0.26, 0.19 * vol);
  }

  private synthFreezerThud(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.28);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.45 * vol, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.3);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.32);
    this.synthNoiseBurst(ctx, now, 880, 1.3, 0.16, 0.28 * vol);
  }

  private synthAtticLadder(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    // Wooden fold-down creak + heavy clatter onto 2F landing
    this.synthWoodCreak(ctx, now, vol * 1.1);
    const t2 = now + 0.26;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(175, t2);
    osc.frequency.exponentialRampToValueAtTime(52, t2 + 0.22);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t2);
    g.gain.linearRampToValueAtTime(0.32 * vol, t2 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0008, t2 + 0.24);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t2);
    osc.stop(t2 + 0.26);
    this.synthNoiseBurst(ctx, t2, 1050, 1.5, 0.18, 0.22 * vol);
  }

  private synthRadioWarped(ctx: AudioContext, now: number, vol: number): void {
    if (!this.sfxGain) return;
    // Warped AM-radio Showa jingle burst + static crackle
    this.synthNoiseBurst(ctx, now, 2400, 1.1, 0.42, 0.14 * vol);
    const notes = [392.0, 440.0, 523.25, 493.88];
    for (let i = 0; i < notes.length; i++) {
      const t = now + i * 0.14;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(notes[i] * (i % 2 === 0 ? 0.97 : 1.02), t);
      osc.frequency.linearRampToValueAtTime(notes[i] * 0.94, t + 0.12);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1400;
      bp.Q.value = 2.8;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0008, t);
      g.gain.linearRampToValueAtTime(0.14 * vol, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0006, t + 0.13);
      osc.connect(bp);
      bp.connect(g);
      g.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.14);
    }
  }

  private synthCroonerSleepHumNote(ctx: AudioContext, prox01: number, stepIdx: number): void {
    if (!this.sfxGain) return;
    const now = ctx.currentTime;
    // Soft, eerie low crooning hum while The Crooner sleeps beside his karaoke machine
    const phrase = [146.83, 164.81, 174.61, 164.81, 130.81, 146.83];
    const hz = phrase[stepIdx % phrase.length];
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(hz, now);
    osc.frequency.linearRampToValueAtTime(hz * 0.975, now + 0.85);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 460;
    const g = ctx.createGain();
    const peak = 0.075 * prox01;
    g.gain.setValueAtTime(0.0005, now);
    g.gain.linearRampToValueAtTime(peak, now + 0.18);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.92);
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.95);
  }

  public dispose(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointerdown', this.unlockHandler, true);
      window.removeEventListener('touchstart', this.unlockHandler, true);
      window.removeEventListener('keydown', this.unlockHandler, true);
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

export const audioEngine = new ProceduralAudioEngine();
