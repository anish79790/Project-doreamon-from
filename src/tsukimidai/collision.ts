import * as THREE from 'three';
import { ColliderBox, LANDMARKS } from './config';

export interface CapsuleResolveResult {
  x: number;
  z: number;
  stepY: number;
  hitWall: boolean;
}

export const WORLD_BOUNDS = {
  minX: -160,
  maxX: 175,
  minZ: -155,
  maxZ: 165,
} as const;

export function getUrayamaBridgeHeight(x: number, z: number): number | null {
  const u = LANDMARKS.urayama;
  for (const br of [u.southBridge, u.eastBridge]) {
    const dx = x - br.x;
    const dz = z - br.z;
    const cosR = Math.cos(-br.rotY);
    const sinR = Math.sin(-br.rotY);
    const localX = dx * cosR - dz * sinR;
    const localZ = dx * sinR + dz * cosR;
    if (Math.abs(localX) <= 1.6 && Math.abs(localZ) <= 3.3) {
      const t = THREE.MathUtils.clamp(localZ / 6.2, -0.5, 0.5);
      return 0.34 + Math.cos(t * Math.PI) * 0.72;
    }
  }
  return null;
}

export function isOnRiverBridge(x: number, z: number): boolean {
  const bx = LANDMARKS.river.bridgeX;
  const zn = LANDMARKS.river.waterCenterZ - LANDMARKS.river.waterWidth * 0.5;
  const zs = LANDMARKS.river.waterCenterZ + LANDMARKS.river.waterWidth * 0.5;
  return Math.abs(x - bx) <= 2.85 && z >= zn - 7.5 && z <= zs + 6.0;
}

export function isInShallowRiverWade(x: number, z: number): boolean {
  if (isOnRiverBridge(x, z)) return false;
  const zn = LANDMARKS.river.waterCenterZ - LANDMARKS.river.waterWidth * 0.5;
  const zs = LANDMARKS.river.waterCenterZ + LANDMARKS.river.waterWidth * 0.5;
  return (z >= zn - 0.5 && z <= zn + 1.8) || (z >= zs - 1.8 && z <= zs + 0.5);
}

/**
 * Fast 2D Spatial Hash Grid over all static world & interior AABB colliders.
 * Supports sub-millisecond capsule sliding collision, 0.3m step-up (curbs & stairs!),
 * ceiling clearance checks, and 3D camera raycasting.
 */
export class SpatialHashGrid {
  private readonly cellSize: number;
  private readonly cells: Map<number, ColliderBox[]> = new Map();
  private readonly queryStamp: Map<ColliderBox, number> = new Map();
  private stampCounter = 1;
  private readonly scratchResults: ColliderBox[] = [];

  constructor(colliders: ColliderBox[], cellSize = 6.0) {
    this.cellSize = cellSize;
    this.rebuild(colliders);
  }

  public rebuild(colliders: ColliderBox[]): void {
    this.cells.clear();
    this.queryStamp.clear();
    this.stampCounter = 1;
    for (let i = 0; i < colliders.length; i++) {
      this.insert(colliders[i]);
    }
  }

  private key(cx: number, cz: number): number {
    return (cx + 32768) * 65536 + (cz + 32768);
  }

  private insert(box: ColliderBox): void {
    const minCx = Math.floor(box.minX / this.cellSize);
    const maxCx = Math.floor(box.maxX / this.cellSize);
    const minCz = Math.floor(box.minZ / this.cellSize);
    const maxCz = Math.floor(box.maxZ / this.cellSize);

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const k = this.key(cx, cz);
        let bucket = this.cells.get(k);
        if (!bucket) {
          bucket = [];
          this.cells.set(k, bucket);
        }
        bucket.push(box);
      }
    }
  }

  public queryRect(minX: number, maxX: number, minZ: number, maxZ: number): ColliderBox[] {
    this.scratchResults.length = 0;
    const stamp = ++this.stampCounter;

    const minCx = Math.floor(minX / this.cellSize);
    const maxCx = Math.floor(maxX / this.cellSize);
    const minCz = Math.floor(minZ / this.cellSize);
    const maxCz = Math.floor(maxZ / this.cellSize);

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const bucket = this.cells.get(this.key(cx, cz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const box = bucket[i];
          if (this.queryStamp.get(box) === stamp) continue;
          this.queryStamp.set(box, stamp);
          if (box.maxX >= minX && box.minX <= maxX && box.maxZ >= minZ && box.minZ <= maxZ) {
            this.scratchResults.push(box);
          }
        }
      }
    }
    return this.scratchResults;
  }

  public resolveCapsule(
    x: number,
    feetY: number,
    z: number,
    radius = 0.32,
    height = 1.45,
    stepUp = 0.34,
    prevX = x,
    prevZ = z,
    skipOutdoorWater = false
  ): CapsuleResolveResult {
    let cx = THREE.MathUtils.clamp(x, WORLD_BOUNDS.minX, WORLD_BOUNDS.maxX);
    let cz = THREE.MathUtils.clamp(z, WORLD_BOUNDS.minZ, WORLD_BOUNDS.maxZ);
    let stepY = -Infinity;
    let hitWall = false;

    const nearby = this.queryRect(cx - radius - 1.0, cx + radius + 1.0, cz - radius - 1.0, cz + radius + 1.0);

    for (let iter = 0; iter < 3; iter++) {
      for (let i = 0; i < nearby.length; i++) {
        const b = nearby[i];

        // Standing on top of a floor slab / stair tread / platform
        if (feetY >= b.maxY - 0.06) {
          if (
            cx + radius * 0.65 > b.minX &&
            cx - radius * 0.65 < b.maxX &&
            cz + radius * 0.65 > b.minZ &&
            cz - radius * 0.65 < b.maxZ
          ) {
            if (b.maxY > stepY) stepY = b.maxY;
          }
          continue;
        }
        // Above head (ceilings / upper floor slab / door headers)
        if (feetY + height <= b.minY + 0.04) continue;

        const closestX = THREE.MathUtils.clamp(cx, b.minX, b.maxX);
        const closestZ = THREE.MathUtils.clamp(cz, b.minZ, b.maxZ);
        const dx = cx - closestX;
        const dz = cz - closestZ;
        const distSq = dx * dx + dz * dz;

        if (distSq >= radius * radius) continue;

        // Smooth step-up for genkan step (0.3m), stairs (0.2m risers), and curbs
        if (b.maxY <= feetY + stepUp && b.maxY >= feetY - 0.08) {
          if (b.maxY > stepY) stepY = b.maxY;
          continue;
        }

        hitWall = true;
        if (distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          cx += (dx / dist) * push;
          cz += (dz / dist) * push;
        } else {
          const pLeft = Math.abs(cx - b.minX) + radius;
          const pRight = Math.abs(b.maxX - cx) + radius;
          const pBack = Math.abs(cz - b.minZ) + radius;
          const pFront = Math.abs(b.maxZ - cz) + radius;
          const minP = Math.min(pLeft, pRight, pBack, pFront);
          if (minP === pLeft) cx = b.minX - radius;
          else if (minP === pRight) cx = b.maxX + radius;
          else if (minP === pBack) cz = b.minZ - radius;
          else cz = b.maxZ + radius;
        }
      }
    }

    if (!skipOutdoorWater) {
      // Main river deep-water barrier
      const zn = LANDMARKS.river.waterCenterZ - LANDMARKS.river.waterWidth * 0.5;
      const zs = LANDMARKS.river.waterCenterZ + LANDMARKS.river.waterWidth * 0.5;
      const waterMidZ = (zn + zs) * 0.5;
      if (!isOnRiverBridge(cx, cz)) {
        const deepMinZ = zn + 1.6;
        const deepMaxZ = zs - 1.6;
        if (cz > deepMinZ && cz < deepMaxZ) {
          cz = prevZ <= waterMidZ ? deepMinZ : deepMaxZ;
          hitWall = true;
        }
      }

      if (cz > zn - 1.0 && cz < zs + 1.0 && isOnRiverBridge(prevX, prevZ)) {
        const minBridgeX = LANDMARKS.river.bridgeX - 2.45;
        const maxBridgeX = LANDMARKS.river.bridgeX + 2.45;
        if (cx < minBridgeX) {
          cx = minBridgeX;
          hitWall = true;
        } else if (cx > maxBridgeX) {
          cx = maxBridgeX;
          hitWall = true;
        }
      }

      // Urayama river ring barrier
      if (getUrayamaBridgeHeight(cx, cz) === null) {
        const u = LANDMARKS.urayama;
        const ux = cx - u.x;
        const uz = cz - u.z;
        const r = Math.hypot(ux, uz);
        const moatIn = u.riverInnerR + 0.15;
        const moatOut = u.riverOuterR - 0.15;
        if (r > moatIn && r < moatOut && r > 0.01) {
          const prevR = Math.hypot(prevX - u.x, prevZ - u.z);
          const targetR = prevR <= (moatIn + moatOut) * 0.5 ? moatIn : moatOut;
          cx = u.x + (ux / r) * targetR;
          cz = u.z + (uz / r) * targetR;
          hitWall = true;
        }
      }
    }

    cx = THREE.MathUtils.clamp(cx, WORLD_BOUNDS.minX, WORLD_BOUNDS.maxX);
    cz = THREE.MathUtils.clamp(cz, WORLD_BOUNDS.minZ, WORLD_BOUNDS.maxZ);

    return { x: cx, z: cz, stepY, hitWall };
  }

  public raycast(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number): number {
    const endX = origin.x + dir.x * maxDist;
    const endZ = origin.z + dir.z * maxDist;
    const pad = 0.6;
    const candidates = this.queryRect(
      Math.min(origin.x, endX) - pad,
      Math.max(origin.x, endX) + pad,
      Math.min(origin.z, endZ) - pad,
      Math.max(origin.z, endZ) + pad
    );
    let bestT = maxDist;
    const invX = Math.abs(dir.x) > 1e-6 ? 1 / dir.x : 1e9;
    const invY = Math.abs(dir.y) > 1e-6 ? 1 / dir.y : 1e9;
    const invZ = Math.abs(dir.z) > 1e-6 ? 1 / dir.z : 1e9;
    const inflate = 0.14;

    for (let i = 0; i < candidates.length; i++) {
      const b = candidates[i];
      const tx1 = (b.minX - inflate - origin.x) * invX;
      const tx2 = (b.maxX + inflate - origin.x) * invX;
      let tmin = Math.min(tx1, tx2);
      let tmax = Math.max(tx1, tx2);

      const ty1 = (b.minY - inflate - origin.y) * invY;
      const ty2 = (b.maxY + inflate - origin.y) * invY;
      tmin = Math.max(tmin, Math.min(ty1, ty2));
      tmax = Math.min(tmax, Math.max(ty1, ty2));

      const tz1 = (b.minZ - inflate - origin.z) * invZ;
      const tz2 = (b.maxZ + inflate - origin.z) * invZ;
      tmin = Math.max(tmin, Math.min(tz1, tz2));
      tmax = Math.min(tmax, Math.max(tz1, tz2));

      if (tmax >= Math.max(0.05, tmin) && tmin < bestT) {
        const hitDist = tmin > 0.05 ? tmin : tmax;
        if (hitDist > 0.05 && hitDist < bestT) {
          bestT = hitDist;
        }
      }
    }
    return bestT;
  }
}
