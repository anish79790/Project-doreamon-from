import * as THREE from 'three';
import { ColliderBox, PALETTE } from '../config';
import { MaterialLibrary } from '../materials';
import { GeometryBatcher } from './geometryUtils';

export interface WallSegmentParams {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  height?: number;
  thickness?: number;
  style?: 'block' | 'wood' | 'hedge';
  wallColor?: string;
  addCollider?: boolean;
}

/**
 * Adds a capped Japanese concrete block wall, wooden slatted fence, or trimmed hedge
 * between (x1, z1) and (x2, z2) into a GeometryBatcher and optional collider list.
 */
export function addWallSegment(
  batcher: GeometryBatcher,
  mats: MaterialLibrary,
  params: WallSegmentParams,
  colliders?: ColliderBox[]
): void {
  const {
    x1,
    z1,
    x2,
    z2,
    height = 1.2,
    thickness = 0.22,
    style = 'block',
    wallColor = PALETTE.blockWall,
    addCollider = true,
  } = params;

  const dx = x2 - x1;
  const dz = z2 - z1;
  const len = Math.hypot(dx, dz);
  if (len < 0.25) return;

  const cx = (x1 + x2) * 0.5;
  const cz = (z1 + z2) * 0.5;
  const rotY = -Math.atan2(dz, dx);

  if (style === 'block') {
    const blockMat = mats.concreteBlock(wallColor);
    const capMat = mats.toon(PALETTE.blockCap, 'wallCap');

    // Main wall body
    batcher.addBox(len, height - 0.08, thickness, blockMat, cx, (height - 0.08) * 0.5, cz, 0, rotY, 0, true);
    // Concrete coping cap along top
    batcher.addBox(len + 0.08, 0.1, thickness + 0.08, capMat, cx, height - 0.03, cz, 0, rotY, 0, true);

    // Subtle expansion pillars every ~4m
    const pillarCount = Math.floor(len / 4.2);
    for (let i = 1; i < pillarCount; i++) {
      const t = i / pillarCount;
      const px = x1 + dx * t;
      const pz = z1 + dz * t;
      batcher.addBox(0.28, height + 0.06, thickness + 0.1, capMat, px, (height + 0.06) * 0.5, pz, 0, rotY, 0);
    }
  } else if (style === 'wood') {
    const woodMat = mats.woodSlats(PALETTE.woodMid);
    const postMat = mats.toon(PALETTE.woodDark, 'fencePost');
    // Low concrete curb under wooden fence
    batcher.addBox(len, 0.28, thickness, mats.toon(PALETTE.blockCap), cx, 0.14, cz, 0, rotY, 0);
    // Wooden slat panel
    batcher.addBox(len, height - 0.28, 0.09, woodMat, cx, 0.28 + (height - 0.28) * 0.5, cz, 0, rotY, 0, true);
    // Top wooden rail
    batcher.addBox(len + 0.04, 0.07, 0.14, postMat, cx, height, cz, 0, rotY, 0);
    const posts = Math.max(2, Math.floor(len / 2.2) + 1);
    for (let i = 0; i < posts; i++) {
      const t = i / (posts - 1);
      const px = x1 + dx * t;
      const pz = z1 + dz * t;
      batcher.addBox(0.12, height + 0.04, 0.13, postMat, px, (height + 0.04) * 0.5, pz, 0, rotY, 0);
    }
  } else {
    // Trimmed hedge on low stone curb
    batcher.addBox(len, 0.24, 0.34, mats.toon(PALETTE.blockCap), cx, 0.12, cz, 0, rotY, 0);
    batcher.addBox(len, height - 0.2, 0.52, mats.toon(PALETTE.treeGreenA, 'hedge'), cx, 0.24 + (height - 0.2) * 0.5, cz, 0, rotY, 0, true);
  }

  if (addCollider && colliders) {
    const pad = thickness * 0.5 + 0.15;
    colliders.push({
      minX: Math.min(x1, x2) - pad,
      maxX: Math.max(x1, x2) + pad,
      minY: 0,
      maxY: height,
      minZ: Math.min(z1, z2) - pad,
      maxZ: Math.max(z1, z2) + pad,
    });
  }
}

/**
 * Adds a compound perimeter wall around a centered rectangle with one gate opening.
 */
export function addCompoundPerimeter(
  batcher: GeometryBatcher,
  mats: MaterialLibrary,
  opts: {
    cx: number;
    cz: number;
    w: number;
    d: number;
    height: number;
    gateSide: 'pz' | 'nz' | 'px' | 'nx';
    gateOffset?: number;
    gateWidth?: number;
    style?: 'block' | 'wood' | 'hedge';
    ironGate?: boolean;
    addMailbox?: boolean;
    colliders?: ColliderBox[];
  }
): void {
  const {
    cx,
    cz,
    w,
    d,
    height,
    gateSide,
    gateOffset = 0,
    gateWidth = 1.8,
    style = 'block',
    ironGate = false,
    addMailbox = true,
    colliders,
  } = opts;

  const x0 = cx - w * 0.5;
  const x1 = cx + w * 0.5;
  const z0 = cz - d * 0.5;
  const z1 = cz + d * 0.5;

  const addSideWithOptionalGate = (
    ax: number,
    az: number,
    bx: number,
    bz: number,
    hasGate: boolean
  ) => {
    if (!hasGate) {
      addWallSegment(batcher, mats, { x1: ax, z1: az, x2: bx, z2: bz, height, style }, colliders);
      return;
    }
    const len = Math.hypot(bx - ax, bz - az);
    const ux = (bx - ax) / len;
    const uz = (bz - az) / len;
    const mid = len * 0.5 + gateOffset;
    const gStart = Math.max(0.4, mid - gateWidth * 0.5);
    const gEnd = Math.min(len - 0.4, mid + gateWidth * 0.5);

    if (gStart > 0.35) {
      addWallSegment(
        batcher,
        mats,
        { x1: ax, z1: az, x2: ax + ux * gStart, z2: az + uz * gStart, height, style },
        colliders
      );
    }
    if (len - gEnd > 0.35) {
      addWallSegment(
        batcher,
        mats,
        { x1: ax + ux * gEnd, z1: az + uz * gEnd, x2: bx, z2: bz, height, style },
        colliders
      );
    }

    // Two gate pillars
    const p1x = ax + ux * gStart;
    const p1z = az + uz * gStart;
    const p2x = ax + ux * gEnd;
    const p2z = az + uz * gEnd;
    const pillarMat = mats.toon(ironGate ? '#9b968d' : PALETTE.blockCap, 'gatePillar');
    const pillarW = ironGate ? 0.45 : 0.3;
    const pillarH = height + (ironGate ? 0.45 : 0.16);
    batcher.addBox(pillarW, pillarH, pillarW, pillarMat, p1x, pillarH * 0.5, p1z, 0, 0, 0, true);
    batcher.addBox(pillarW, pillarH, pillarW, pillarMat, p2x, pillarH * 0.5, p2z, 0, 0, 0, true);

    // Pillar cap tops
    batcher.addBox(pillarW + 0.08, 0.09, pillarW + 0.08, mats.toon('#7d7870'), p1x, pillarH + 0.04, p1z);
    batcher.addBox(pillarW + 0.08, 0.09, pillarW + 0.08, mats.toon('#7d7870'), p2x, pillarH + 0.04, p2z);

    // Nameplate on pillar 1
    const rotY = -Math.atan2(bz - az, bx - ax);
    batcher.addBox(0.24, 0.12, 0.04, mats.toon('#e8dec8'), p1x, pillarH * 0.72, p1z + (gateSide === 'pz' ? 0.18 : gateSide === 'nz' ? -0.18 : 0), 0, rotY, 0);

    // Optional mailbox beside pillar 2
    if (addMailbox) {
      const mMat = mats.toon('#cf4638', 'mailbox');
      batcher.addBox(0.22, 0.34, 0.18, mMat, p2x, Math.min(1.15, height * 0.8), p2z + (gateSide === 'pz' ? 0.18 : gateSide === 'nz' ? -0.18 : 0), 0, rotY, 0);
    }

    // Iron gate doors (slightly ajar or ornate bars)
    if (ironGate) {
      const ironMat = mats.toon('#2d333b', 'ironGate');
      const gx = (p1x + p2x) * 0.5;
      const gz = (p1z + p2z) * 0.5;
      const gw = gateWidth - 0.35;
      batcher.addBox(gw, 0.08, 0.06, ironMat, gx, height * 0.85, gz, 0, rotY, 0);
      batcher.addBox(gw, 0.08, 0.06, ironMat, gx, 0.25, gz, 0, rotY, 0);
      const bars = Math.max(4, Math.floor(gw / 0.26));
      for (let b = 0; b <= bars; b++) {
        const bt = (b / bars - 0.5) * gw;
        const bxPos = gx + ux * bt;
        const bzPos = gz + uz * bt;
        batcher.addBox(0.05, height * 0.9, 0.05, ironMat, bxPos, height * 0.48, bzPos, 0, rotY, 0);
      }
    }
  };

  addSideWithOptionalGate(x0, z1, x1, z1, gateSide === 'pz');
  addSideWithOptionalGate(x1, z0, x0, z0, gateSide === 'nz');
  addSideWithOptionalGate(x1, z1, x1, z0, gateSide === 'px');
  addSideWithOptionalGate(x0, z0, x0, z1, gateSide === 'nx');
}
