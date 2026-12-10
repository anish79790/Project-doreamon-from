import * as THREE from 'three';
import { GENERIC_ROOF_COLORS, GENERIC_WALL_COLORS, LANDMARKS, PALETTE, createRng } from '../config';
import { MaterialLibrary } from '../materials';
import { createGableRoofGeometry, createHipRoofGeometry } from './geometryUtils';

interface OuterHouseItem {
  x: number;
  z: number;
  w: number;
  h: number;
  d: number;
  rotY: number;
  roofBucket: number;
  wallBucket: number;
  isHip: boolean;
}

/**
 * Endless suburban continuation around Tsukimidai (instanced lower-detail houses,
 * continuation roads, distant hills & mountain silhouette).
 */
export function buildOuterSuburbAndHorizon(mats: MaterialLibrary): THREE.Group {
  const group = new THREE.Group();
  const rng = createRng(424242);

  const coreMinX = -76;
  const coreMaxX = 104;
  const coreMinZ = -70;
  const coreMaxZ = 48;

  const outerMinX = coreMinX - 115;
  const outerMaxX = coreMaxX + 115;
  const outerMinZ = coreMinZ - 115;
  const outerMaxZ = coreMaxZ + 125;

  const blockPitchX = 36.0;
  const blockPitchZ = 34.0;
  const laneW = 4.6;

  const roadBoxGeo = new THREE.BoxGeometry(1, 0.04, 1);
  const asphaltMat = mats.asphalt();
  const roadMatrices: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  const uMtn = LANDMARKS.urayama;
  const uClearR = uMtn.riverOuterR + 10.5;

  const pushHorizRoadSpan = (x0: number, x1: number, z: number) => {
    const len = x1 - x0;
    if (len < 4) return;
    dummy.position.set((x0 + x1) * 0.5, 0.025, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(len, 1, laneW);
    dummy.updateMatrix();
    roadMatrices.push(dummy.matrix.clone());
  };

  for (let gz = outerMinZ; gz <= outerMaxZ; gz += blockPitchZ) {
    if (gz > 46 && gz < 88) continue;
    const dzU = Math.abs(gz - uMtn.z);
    const uHalfSpan = dzU < uClearR ? Math.sqrt(Math.max(0, uClearR * uClearR - dzU * dzU)) + 3.0 : 0;

    if (gz >= coreMinZ && gz <= coreMaxZ) {
      const westMax = uHalfSpan > 0 ? Math.min(coreMinX, uMtn.x - uHalfSpan) : coreMinX;
      const eastMin = uHalfSpan > 0 ? Math.max(coreMaxX, uMtn.x + uHalfSpan) : coreMaxX;
      pushHorizRoadSpan(outerMinX, westMax, gz);
      pushHorizRoadSpan(eastMin, outerMaxX, gz);
    } else if (uHalfSpan > 0) {
      pushHorizRoadSpan(outerMinX, uMtn.x - uHalfSpan, gz);
      pushHorizRoadSpan(uMtn.x + uHalfSpan, outerMaxX, gz);
    } else {
      pushHorizRoadSpan(outerMinX, outerMaxX, gz);
    }
  }

  for (let gx = outerMinX; gx <= outerMaxX; gx += blockPitchX) {
    if (Math.abs(gx - LANDMARKS.railway.track1X) < 9) continue;
    let northEnd = gx >= coreMinX && gx <= coreMaxX ? coreMinZ : 48;
    const dxU = Math.abs(gx - uMtn.x);
    if (dxU < uClearR) {
      const uHalfZ = Math.sqrt(Math.max(0, uClearR * uClearR - dxU * dxU)) + 3.0;
      northEnd = Math.min(northEnd, uMtn.z - uHalfZ);
    }
    if (northEnd > outerMinZ + 4) {
      const lenN = northEnd - outerMinZ;
      dummy.position.set(gx, 0.022, outerMinZ + lenN * 0.5);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(laneW, 1, lenN);
      dummy.updateMatrix();
      roadMatrices.push(dummy.matrix.clone());
    }
    const southStart = 92;
    if (outerMaxZ > southStart + 4) {
      const lenS = outerMaxZ - southStart;
      dummy.position.set(gx, 0.022, southStart + lenS * 0.5);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(laneW, 1, lenS);
      dummy.updateMatrix();
      roadMatrices.push(dummy.matrix.clone());
    }
  }

  if (roadMatrices.length > 0) {
    const roadInst = new THREE.InstancedMesh(roadBoxGeo, asphaltMat, roadMatrices.length);
    roadInst.receiveShadow = true;
    for (let i = 0; i < roadMatrices.length; i++) roadInst.setMatrixAt(i, roadMatrices[i]);
    roadInst.instanceMatrix.needsUpdate = true;
    roadInst.computeBoundingSphere();
    group.add(roadInst);
  }

  const houses: OuterHouseItem[] = [];
  const treeCoords: Array<{ x: number; y: number; z: number; s: number }> = [];
  const roofBuckets = 6;
  const wallBuckets = 4;

  for (let bx = outerMinX; bx < outerMaxX; bx += blockPitchX) {
    for (let bz = outerMinZ; bz < outerMaxZ; bz += blockPitchZ) {
      const innerMinX = bx + laneW * 0.5 + 1.2;
      const innerMaxX = bx + blockPitchX - laneW * 0.5 - 1.2;
      const innerMinZ = bz + laneW * 0.5 + 1.2;
      const innerMaxZ = bz + blockPitchZ - laneW * 0.5 - 1.2;

      const cellW = (innerMaxX - innerMinX) / 3;
      const cellD = (innerMaxZ - innerMinZ) / 3;

      for (let c = 0; c < 3; c++) {
        for (let r = 0; r < 3; r++) {
          const x = innerMinX + (c + 0.5) * cellW + (rng() - 0.5) * 0.9;
          const z = innerMinZ + (r + 0.5) * cellD + (rng() - 0.5) * 0.9;

          if (x > coreMinX - 3 && x < coreMaxX + 3 && z > coreMinZ - 3 && z < coreMaxZ + 3) continue;
          if (z > 44 && z < 94) continue;
          if (Math.abs(x - LANDMARKS.railway.track1X) < 10) continue;
          if (Math.hypot(x - LANDMARKS.urayama.x, z - LANDMARKS.urayama.z) < LANDMARKS.urayama.riverOuterR + 9.0) continue;

          const w = 6.2 + rng() * 2.2;
          const d = 5.4 + rng() * 1.9;
          const h = rng() > 0.25 ? 5.6 + rng() * 0.6 : 3.2 + rng() * 0.4;
          houses.push({
            x,
            z,
            w,
            h,
            d,
            rotY: rng() > 0.5 ? 0 : Math.PI / 2,
            roofBucket: Math.floor(rng() * roofBuckets),
            wallBucket: Math.floor(rng() * wallBuckets),
            isHip: rng() > 0.55,
          });
          if (rng() > 0.55) {
            treeCoords.push({ x: x + (rng() - 0.5) * 5.2, y: 0, z: z + (rng() - 0.5) * 4.8, s: 0.9 + rng() * 0.5 });
          }
        }
      }
    }
  }

  const wallGeo = new THREE.BoxGeometry(1, 1, 1);
  for (let b = 0; b < wallBuckets; b++) {
    const items = houses.filter((h) => h.wallBucket === b);
    if (items.length === 0) continue;
    const inst = new THREE.InstancedMesh(wallGeo, mats.toon(GENERIC_WALL_COLORS[b % GENERIC_WALL_COLORS.length], `outerW_${b}`), items.length);
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      dummy.position.set(it.x, it.h * 0.5, it.z);
      dummy.rotation.set(0, it.rotY, 0);
      dummy.scale.set(it.w, it.h, it.d);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
  }

  const gableGeo = createGableRoofGeometry(1.12, 1.0, 1.12);
  const hipGeo = createHipRoofGeometry(1.12, 1.0, 1.12);
  for (let b = 0; b < roofBuckets; b++) {
    for (const isHip of [false, true]) {
      const items = houses.filter((h) => h.roofBucket === b && h.isHip === isHip);
      if (items.length === 0) continue;
      const inst = new THREE.InstancedMesh(isHip ? hipGeo : gableGeo, mats.toon(GENERIC_ROOF_COLORS[b % GENERIC_ROOF_COLORS.length], `outerR_${b}`), items.length);
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        dummy.position.set(it.x, it.h, it.z);
        dummy.rotation.set(0, it.rotY, 0);
        dummy.scale.set(it.w, 1.9, it.d);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      group.add(inst);
    }
  }

  if (treeCoords.length > 0) {
    const crownGeo = new THREE.IcosahedronGeometry(1.6, 1);
    const crownInst = new THREE.InstancedMesh(crownGeo, mats.toon(PALETTE.treeGreenA, 'outerTree'), treeCoords.length);
    for (let i = 0; i < treeCoords.length; i++) {
      const t = treeCoords[i];
      dummy.position.set(t.x, 2.3 * t.s, t.z);
      dummy.rotation.set(0, i * 0.7, 0);
      dummy.scale.setScalar(t.s);
      dummy.updateMatrix();
      crownInst.setMatrixAt(i, dummy.matrix);
    }
    crownInst.instanceMatrix.needsUpdate = true;
    crownInst.computeBoundingSphere();
    group.add(crownInst);
  }

  // Distant rolling forested hills on the horizon
  const hillGeo = new THREE.ConeGeometry(1, 1, 7);
  const hillMat = mats.toon('#9cb893', 'distantHill');
  const hillCount = 26;
  const hillInst = new THREE.InstancedMesh(hillGeo, hillMat, hillCount);
  for (let i = 0; i < hillCount; i++) {
    const ang = (i / hillCount) * Math.PI * 2;
    const rad = 250 + (i % 3) * 35;
    const hx = 12 + Math.cos(ang) * rad;
    const hz = 0 + Math.sin(ang) * rad;
    const hh = 26 + (i % 4) * 12;
    const hw = 58 + (i % 3) * 22;
    dummy.position.set(hx, hh * 0.42, hz);
    dummy.rotation.set(0, i * 0.5, 0);
    dummy.scale.set(hw, hh, hw);
    dummy.updateMatrix();
    hillInst.setMatrixAt(i, dummy.matrix);
  }
  hillInst.instanceMatrix.needsUpdate = true;
  hillInst.computeBoundingSphere();
  group.add(hillInst);

  return group;
}
