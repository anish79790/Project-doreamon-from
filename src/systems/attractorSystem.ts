import * as THREE from 'three';
import { GAME_CONFIG } from '../config/gameConfig';
import { gameEventBus } from './eventBus';

export type AttractorKind = 'radio' | 'jukebox' | 'tv' | 'music_box';

export interface AttractorRecord {
  id: string;
  kind: AttractorKind;
  label: string;
  position: THREE.Vector3;
  /** Hearing/broadcast radius in meters (default 20 m) */
  radius: number;
  /** True when currently broadcasting continuous noise */
  active: boolean;
  /** True when inside an interior scene */
  indoor: boolean;
  /** Optional house scope id (e.g. 'house3_store') */
  houseId?: string;
  /** How long creatures linger investigating this attractor (~20 s) */
  lingerSec: number;
  /** Internal timer between periodic noise pulse broadcasts */
  pulseTimer: number;
}

export interface ActiveAttractorInfo {
  id: string;
  kind: AttractorKind;
  label: string;
  position: { x: number; y: number; z: number };
  radius: number;
  lingerSec: number;
  indoor: boolean;
}

/**
 * Generic reusable Attractor system (radio, jukebox, TV, music box, etc.).
 * When an attractor is ON, it emits continuous noise (default radius 20 m)
 * so creatures (especially The Crooner) are drawn to it, linger ~20 s,
 * and then head to the last place the player was heard.
 */
export class AttractorManager {
  private readonly attractors = new Map<string, AttractorRecord>();

  public register(opts: {
    id: string;
    kind: AttractorKind;
    label: string;
    position: THREE.Vector3;
    radius?: number;
    active?: boolean;
    indoor: boolean;
    houseId?: string;
    lingerSec?: number;
  }): AttractorRecord {
    const rec: AttractorRecord = {
      id: opts.id,
      kind: opts.kind,
      label: opts.label,
      position: opts.position.clone(),
      radius: opts.radius ?? GAME_CONFIG.noiseRadii.attractor,
      active: Boolean(opts.active),
      indoor: opts.indoor,
      houseId: opts.houseId,
      lingerSec: opts.lingerSec ?? 20.0,
      pulseTimer: 0,
    };
    this.attractors.set(rec.id, rec);
    return rec;
  }

  public unregister(id: string): void {
    this.attractors.delete(id);
  }

  public clearForHouse(houseId: string): void {
    for (const [id, rec] of this.attractors.entries()) {
      if (rec.houseId === houseId) {
        this.attractors.delete(id);
      }
    }
  }

  public setActive(id: string, active: boolean): boolean {
    const rec = this.attractors.get(id);
    if (!rec) return false;
    const changed = rec.active !== active;
    rec.active = active;
    if (active) {
      rec.pulseTimer = 0; // Immediately emit noise pulse
      this.emitPulse(rec);
    }
    return changed;
  }

  public setPosition(id: string, pos: THREE.Vector3, indoor?: boolean): void {
    const rec = this.attractors.get(id);
    if (!rec) return;
    rec.position.copy(pos);
    if (indoor !== undefined) rec.indoor = indoor;
  }

  public get(id: string): AttractorRecord | undefined {
    return this.attractors.get(id);
  }

  public getActive(indoor: boolean, houseId?: string): ActiveAttractorInfo[] {
    const out: ActiveAttractorInfo[] = [];
    for (const rec of this.attractors.values()) {
      if (!rec.active) continue;
      if (rec.indoor !== indoor) continue;
      if (houseId && rec.houseId && rec.houseId !== houseId) continue;
      out.push({
        id: rec.id,
        kind: rec.kind,
        label: rec.label,
        position: { x: rec.position.x, y: rec.position.y, z: rec.position.z },
        radius: rec.radius,
        lingerSec: rec.lingerSec,
        indoor: rec.indoor,
      });
    }
    return out;
  }

  private emitPulse(rec: AttractorRecord): void {
    gameEventBus.emit('noise', {
      source: `attractor_${rec.kind}`,
      position: { x: rec.position.x, y: rec.position.y, z: rec.position.z },
      radius: rec.radius,
      indoor: rec.indoor,
    });
  }

  public update(dt: number): void {
    for (const rec of this.attractors.values()) {
      if (!rec.active) continue;
      rec.pulseTimer += dt;
      if (rec.pulseTimer >= 1.1) {
        rec.pulseTimer = 0;
        this.emitPulse(rec);
      }
    }
  }
}

export const attractorManager = new AttractorManager();
