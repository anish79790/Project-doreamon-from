import * as THREE from 'three';
import { PALETTE } from '../config';
import { MaterialLibrary } from '../materials';

export type TreeVariant = 'round' | 'pine' | 'cherry';

interface InstanceTransform {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  ry: number;
}

/**
 * High-performance InstancedMesh vegetation registry.
 * Renders 600+ cartoon trees (including Urayama's forest), bushes, grass tufts,
 * and colorful flower clusters in a handful of draw calls with anime outlines
 * and valid computeBoundingSphere() bounds.
 */
export class VegetationRegistry {
  private readonly trunks: InstanceTransform[] = [];
  private readonly roundA: InstanceTransform[] = [];
  private readonly roundB: InstanceTransform[] = [];
  private readonly pineCones: InstanceTransform[] = [];
  private readonly cherryBlossoms: InstanceTransform[] = [];
  private readonly bushes: InstanceTransform[] = [];
  private readonly flowersPink: InstanceTransform[] = [];
  private readonly flowersYellow: InstanceTransform[] = [];
  private readonly flowersRed: InstanceTransform[] = [];

  public addTree(
    x: number,
    y: number,
    z: number,
    scale = 1.0,
    variant: TreeVariant = 'round',
    rotY = 0
  ): void {
    const s = scale;
    // Trunk
    this.trunks.push({
      x,
      y: y + 1.05 * s,
      z,
      sx: 0.24 * s,
      sy: 2.1 * s,
      sz: 0.24 * s,
      ry: rotY,
    });

    if (variant === 'round') {
      // Fluffy multi-lobe anime canopy (3 overlapping spheres)
      this.roundA.push({
        x,
        y: y + 2.65 * s,
        z,
        sx: 1.55 * s,
        sy: 1.38 * s,
        sz: 1.55 * s,
        ry: rotY,
      });
      const c1 = Math.cos(rotY);
      const s1 = Math.sin(rotY);
      this.roundB.push({
        x: x + c1 * 0.72 * s,
        y: y + 2.35 * s,
        z: z + s1 * 0.72 * s,
        sx: 1.05 * s,
        sy: 0.96 * s,
        sz: 1.05 * s,
        ry: rotY + 1.1,
      });
      this.roundB.push({
        x: x - c1 * 0.65 * s,
        y: y + 2.45 * s,
        z: z - s1 * 0.55 * s,
        sx: 1.0 * s,
        sy: 0.92 * s,
        sz: 1.0 * s,
        ry: rotY + 2.3,
      });
    } else if (variant === 'pine') {
      // Layered conical cedar/pine
      this.pineCones.push({ x, y: y + 2.15 * s, z, sx: 1.35 * s, sy: 1.75 * s, sz: 1.35 * s, ry: rotY });
      this.pineCones.push({ x, y: y + 3.1 * s, z, sx: 1.05 * s, sy: 1.55 * s, sz: 1.05 * s, ry: rotY + 0.5 });
      this.pineCones.push({ x, y: y + 3.95 * s, z, sx: 0.72 * s, sy: 1.2 * s, sz: 0.72 * s, ry: rotY + 1.0 });
    } else {
      // Cherry blossom tree (sakura pink puffs)
      this.cherryBlossoms.push({ x, y: y + 2.65 * s, z, sx: 1.65 * s, sy: 1.35 * s, sz: 1.65 * s, ry: rotY });
      this.cherryBlossoms.push({
        x: x + 0.75 * s,
        y: y + 2.35 * s,
        z: z + 0.45 * s,
        sx: 1.15 * s,
        sy: 1.0 * s,
        sz: 1.15 * s,
        ry: rotY,
      });
      this.cherryBlossoms.push({
        x: x - 0.72 * s,
        y: y + 2.4 * s,
        z: z - 0.35 * s,
        sx: 1.1 * s,
        sy: 0.95 * s,
        sz: 1.1 * s,
        ry: rotY,
      });
    }
  }

  public addBush(x: number, y: number, z: number, scale = 1.0): void {
    this.bushes.push({
      x,
      y: y + 0.42 * scale,
      z,
      sx: 0.75 * scale,
      sy: 0.52 * scale,
      sz: 0.75 * scale,
      ry: (x * 1.7 + z * 2.3) % 6.28,
    });
  }

  /**
   * Places an exact scanned tree/bush from layout-props.json matching its exact
   * crown diameter, height, shape ('round' | 'cone' | 'pine' | 'cherry' | 'hedge'),
   * and whether its trunk is visible.
   */
  public addExactTree(
    x: number,
    y: number,
    z: number,
    crownDiameterM: number,
    heightM: number,
    shape: 'round' | 'cone' | 'pine' | 'cherry' | 'hedge',
    trunkVisible: boolean,
    rotY = 0
  ): void {
    const rad = Math.max(0.4, crownDiameterM * 0.5);
    const h = Math.max(0.6, heightM);

    if (shape === 'hedge' || (!trunkVisible && h <= 1.35 && shape === 'round')) {
      this.bushes.push({
        x,
        y: y + h * 0.46,
        z,
        sx: rad,
        sy: h * 0.54,
        sz: rad,
        ry: rotY,
      });
      return;
    }

    if (trunkVisible) {
      const trunkH = Math.max(0.6, h * 0.42);
      this.trunks.push({
        x,
        y: y + trunkH * 0.5,
        z,
        sx: Math.max(0.12, rad * 0.14),
        sy: trunkH,
        sz: Math.max(0.12, rad * 0.14),
        ry: rotY,
      });
    }

    if (shape === 'cone' || shape === 'pine') {
      this.pineCones.push({ x, y: y + h * 0.42, z, sx: rad, sy: h * 0.62, sz: rad, ry: rotY });
      this.pineCones.push({ x, y: y + h * 0.68, z, sx: rad * 0.76, sy: h * 0.5, sz: rad * 0.76, ry: rotY + 0.6 });
      this.pineCones.push({ x, y: y + h * 0.88, z, sx: rad * 0.48, sy: h * 0.34, sz: rad * 0.48, ry: rotY + 1.2 });
    } else if (shape === 'cherry') {
      const cy = y + (trunkVisible ? h * 0.65 : h * 0.52);
      this.cherryBlossoms.push({ x, y: cy, z, sx: rad, sy: h * 0.48, sz: rad, ry: rotY });
      this.cherryBlossoms.push({ x: x + rad * 0.42, y: cy - h * 0.08, z: z + rad * 0.22, sx: rad * 0.68, sy: h * 0.36, sz: rad * 0.68, ry: rotY + 1.0 });
    } else {
      const cy = y + (trunkVisible ? h * 0.65 : h * 0.5);
      const sy = trunkVisible ? h * 0.42 : h * 0.52;
      this.roundA.push({ x, y: cy, z, sx: rad, sy, sz: rad, ry: rotY });
      const c1 = Math.cos(rotY);
      const s1 = Math.sin(rotY);
      this.roundB.push({ x: x + c1 * rad * 0.42, y: cy - sy * 0.18, z: z + s1 * rad * 0.42, sx: rad * 0.68, sy: sy * 0.74, sz: rad * 0.68, ry: rotY + 1.1 });
      this.roundB.push({ x: x - c1 * rad * 0.38, y: cy - sy * 0.12, z: z - s1 * rad * 0.34, sx: rad * 0.62, sy: sy * 0.7, sz: rad * 0.62, ry: rotY + 2.2 });
    }
  }

  public addFlowerCluster(
    x: number,
    y: number,
    z: number,
    color: 'pink' | 'yellow' | 'red',
    scale = 1.0
  ): void {
    const item: InstanceTransform = {
      x,
      y: y + 0.22 * scale,
      z,
      sx: 0.32 * scale,
      sy: 0.26 * scale,
      sz: 0.32 * scale,
      ry: (x * 3.1 + z * 1.9) % 6.28,
    };
    if (color === 'pink') this.flowersPink.push(item);
    else if (color === 'yellow') this.flowersYellow.push(item);
    else this.flowersRed.push(item);
  }

  public build(mats: MaterialLibrary): THREE.Group {
    const group = new THREE.Group();
    const dummy = new THREE.Object3D();

    const emitInstanced = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      items: InstanceTransform[],
      castShadow: boolean,
      withOutline = false
    ) => {
      if (items.length === 0) {
        geo.dispose();
        return;
      }
      const mesh = new THREE.InstancedMesh(geo, mat, items.length);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;

      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        dummy.position.set(it.x, it.y, it.z);
        dummy.rotation.set(0, it.ry, 0);
        dummy.scale.set(it.sx, it.sy, it.sz);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      group.add(mesh);

      if (withOutline) {
        const outMesh = new THREE.InstancedMesh(geo, mats.outlineMaterial, items.length);
        outMesh.castShadow = false;
        outMesh.receiveShadow = false;
        for (let i = 0; i < items.length; i++) {
          const it = items[i];
          dummy.position.set(it.x, it.y, it.z);
          dummy.rotation.set(0, it.ry, 0);
          dummy.scale.set(it.sx * 1.045, it.sy * 1.045, it.sz * 1.045);
          dummy.updateMatrix();
          outMesh.setMatrixAt(i, dummy.matrix);
        }
        outMesh.instanceMatrix.needsUpdate = true;
        outMesh.computeBoundingSphere();
        group.add(outMesh);
      }
    };

    const trunkGeo = new THREE.CylinderGeometry(0.75, 1.0, 1.0, 7);
    const sphereGeo = new THREE.IcosahedronGeometry(1.0, 1);
    const coneGeo = new THREE.ConeGeometry(1.0, 1.0, 7);
    const flowerGeo = new THREE.DodecahedronGeometry(1.0, 0);

    emitInstanced(trunkGeo, mats.toon('#7d5738', 'treeTrunk'), this.trunks, true, false);
    emitInstanced(sphereGeo, mats.toon(PALETTE.treeGreenA, 'foliageA'), this.roundA, true, true);
    emitInstanced(sphereGeo.clone(), mats.toon(PALETTE.treeGreenB, 'foliageB'), this.roundB, true, true);
    emitInstanced(coneGeo, mats.toon(PALETTE.treeGreenDeep, 'pineFoliage'), this.pineCones, true, true);
    emitInstanced(sphereGeo.clone(), mats.toon(PALETTE.cherryPink, 'cherryFoliage'), this.cherryBlossoms, true, true);
    emitInstanced(sphereGeo.clone(), mats.toon('#569e49', 'bushFoliage'), this.bushes, true, true);
    emitInstanced(flowerGeo, mats.toon('#f285a8', 'flowerPink'), this.flowersPink, false, false);
    emitInstanced(flowerGeo.clone(), mats.toon('#f5d04c', 'flowerYellow'), this.flowersYellow, false, false);
    emitInstanced(flowerGeo.clone(), mats.toon('#e45555', 'flowerRed'), this.flowersRed, false, false);

    return group;
  }
}
