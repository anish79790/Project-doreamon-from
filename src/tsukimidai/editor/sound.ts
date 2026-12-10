/**
 * Lightweight zero-asset procedural Web Audio helper that honors Master Volume (0..1).
 * Safely catches all browser autoplay / AudioContext restrictions.
 */
class ProceduralSound {
  private ctx: AudioContext | null = null;
  private volume = 0.7;

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
  }

  public getVolume(): number {
    return this.volume;
  }

  private ensureContext(): AudioContext | null {
    if (this.volume <= 0.001) return null;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private tone(freq: number, endFreq: number, dur: number, type: OscillatorType, gainScale: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== freq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + dur);
      }
      const peak = Math.max(0.001, this.volume * gainScale);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peak, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    } catch {
      // Ignore audio errors
    }
  }

  public playClick(): void {
    this.tone(540, 680, 0.055, 'triangle', 0.12);
  }

  public playJump(): void {
    this.tone(220, 420, 0.12, 'sine', 0.14);
  }

  public playInteract(): void {
    this.tone(523.25, 783.99, 0.14, 'triangle', 0.14);
  }

  public playPlace(): void {
    this.tone(330, 495, 0.09, 'sine', 0.13);
  }

  public playDelete(): void {
    this.tone(260, 140, 0.1, 'sawtooth', 0.08);
  }
}

export const soundFx = new ProceduralSound();
