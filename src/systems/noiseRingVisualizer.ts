import * as THREE from 'three';
import { gameEventBus } from './eventBus';

interface ActiveNoiseRing {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  maxAge: number;
  maxRadius: number;
  indoor: boolean;
}

/**
 * Dev-mode 3D noise ring visualizer subscribing to gameEventBus 'noise' events.
 * Shows exact acoustic radius (m) of footsteps, doors, and light switches.
 */
export class NoiseRingVisualizer {
  private readonly group = new THREE.Group();
  private readonly rings: ActiveNoiseRing[] = [];
  private readonly ringGeo = new THREE.RingGeometry(0.92, 1.0, 32);
  private attachedScene: THREE.Scene | null = null;
  private enabled = false;
  private readonly unsub: () => void;

  constructor() {
    this.ringGeo.rotateX(-Math.PI / 2);
    this.group.visible = false;

    this.unsub = gameEventBus.on('noise', (ev) => {
      if (!this.enabled || !this.attachedScene) return;
      this.spawnRing(ev.position.x, ev.position.y + 0.05, ev.position.z, ev.radius, ev.indoor);
    });
  }

  public attachToScene(scene: THREE.Scene): void {
    if (this.attachedScene === scene) return;
    if (this.attachedScene) {
      this.attachedScene.remove(this.group);
    }
    this.attachedScene = scene;
    scene.add(this.group);
  }

  public setEnabled(on: boolean): void {
    this.enabled = on;
    this.group.visible = on;
    if (!on) this.clearRings();
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  private spawnRing(x: number, y: number, z: number, radius: number, indoor: boolean): void {
    const color = radius >= 9 ? 0xff4d4d : radius >= 5 ? 0xf2c844 : 0x5be3ff;
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(0.2);
    this.group.add(mesh);

    this.rings.push({
      mesh,
      mat,
      age: 0,
      maxAge: 0.72,
      maxRadius: Math.max(0.5, radius),
      indoor,
    });

    // Cap simultaneous rings for mobile perf
    if (this.rings.length > 24) {
      const oldest = this.rings.shift()!;
      this.group.remove(oldest.mesh);
      oldest.mat.dispose();
    }
  }

  public update(dt: number, currentIndoor: boolean): void {
    if (!this.enabled || this.rings.length === 0) return;
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.age += dt;
      if (r.age >= r.maxAge || r.indoor !== currentIndoor) {
        this.group.remove(r.mesh);
        r.mat.dispose();
        this.rings.splice(i, 1);
        continue;
      }
      const t = r.age / r.maxAge;
      const eased = 1 - Math.pow(1 - t, 2.2);
      r.mesh.scale.setScalar(Math.max(0.15, r.maxRadius * eased));
      r.mat.opacity = (1 - t) * 0.82;
    }
  }

  private clearRings(): void {
    for (let i = 0; i < this.rings.length; i++) {
      this.group.remove(this.rings[i].mesh);
      this.rings[i].mat.dispose();
    }
    this.rings.length = 0;
  }

  public dispose(): void {
    this.unsub();
    this.clearRings();
    if (this.attachedScene) {
      this.attachedScene.remove(this.group);
    }
    this.ringGeo.dispose();
  }
}
