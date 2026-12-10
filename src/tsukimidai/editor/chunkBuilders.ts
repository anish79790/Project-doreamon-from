import * as THREE from 'three';
import {
  ColliderBox,
  INTERSECTIONS,
  LANDMARKS,
  PALETTE,
  SHOP_AWNING_COLORS,
} from '../config';
import { MaterialLibrary } from '../materials';
import {
  GeometryBatcher,
  createGableRoofGeometry,
} from '../builders/geometryUtils';
import { buildHouse } from '../builders/house';
import { addCompoundPerimeter } from '../builders/wall';
import {
  addBicycle,
  addCartoonCar,
  addGarbageStation,
  addPostbox,
  addStoneLantern,
  addVendingMachine,
} from '../builders/props';
import {
  MapObject,
  MinimapLiveData,
  WallObjectParams,
} from './types';
import { NobitaHouseSystem } from '../nobitaHouse/nobitaHouseSystem';
import { GardenHouseExteriorSystem } from '../gardenHouse/gardenHouseExterior';
import { CornerStoreExteriorSystem } from '../cornerStore/cornerStoreExterior';
import { MansionExteriorSystem } from '../mansion/mansionExterior';
import { createInstancedAnimeOutlineMesh } from '../shared/animeCelShading';
import type { QualityPreset } from '../main';

export interface KoiFishAnim {
  mesh: THREE.Object3D;
  cx: number;
  cz: number;
  rx: number;
  rz: number;
  speed: number;
  phase: number;
}

export interface BuiltEntityResult {
  group: THREE.Group;
  localColliders: ColliderBox[];
  koiFish?: KoiFishAnim[];
  kaminariWindow?: THREE.Mesh;
  nobitaHouse?: NobitaHouseSystem;
  gardenHouse?: GardenHouseExteriorSystem;
  cornerStore?: CornerStoreExteriorSystem;
  mansion?: MansionExteriorSystem;
}

/**
 * Disposes only BufferGeometries inside a rebuilt chunk so shared MaterialLibrary
 * materials stay valid and GPU memory never leaks across edits.
 */
export function disposeChunkGeometries(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (
      obj instanceof THREE.Mesh ||
      obj instanceof THREE.InstancedMesh ||
      obj instanceof THREE.LineSegments
    ) {
      obj.geometry.dispose();
    }
  });
}

/**
 * Transforms an array of local-space AABB colliders by an object's world position,
 * rotationY, scale, and mirror state into world-space AABB colliders.
 */
export function transformLocalColliders(
  localColliders: ColliderBox[],
  obj: MapObject
): ColliderBox[] {
  const sx = (obj.mirrored ? -1 : 1) * obj.scaleX;
  const sy = obj.scaleY;
  const sz = obj.scaleZ;
  const cosR = Math.cos(obj.rotY);
  const sinR = Math.sin(obj.rotY);

  const out: ColliderBox[] = [];
  for (let i = 0; i < localColliders.length; i++) {
    const b = localColliders[i];
    const xs = [b.minX * sx, b.maxX * sx];
    const zs = [b.minZ * sz, b.maxZ * sz];
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let xi = 0; xi < 2; xi++) {
      for (let zi = 0; zi < 2; zi++) {
        const lx = xs[xi];
        const lz = zs[zi];
        const wx = obj.x + lx * cosR + lz * sinR;
        const wz = obj.z - lx * sinR + lz * cosR;
        if (wx < minX) minX = wx;
        if (wx > maxX) maxX = wx;
        if (wz < minZ) minZ = wz;
        if (wz > maxZ) maxZ = wz;
      }
    }
    const y0 = obj.y + b.minY * sy;
    const y1 = obj.y + b.maxY * sy;
    out.push({
      minX,
      maxX,
      minY: Math.min(y0, y1),
      maxY: Math.max(y0, y1),
      minZ,
      maxZ,
    });
  }
  return out;
}

/**
 * Helper to apply MapObject transform (position, rotationY, scale + mirror) to a THREE.Group.
 */
export function applyObjectTransform(group: THREE.Object3D, obj: MapObject): void {
  group.position.set(obj.x, obj.y, obj.z);
  group.rotation.set(0, obj.rotY, 0);
  group.scale.set(
    obj.mirrored ? -obj.scaleX : obj.scaleX,
    obj.scaleY,
    obj.scaleZ
  );
  group.updateMatrixWorld(true);
}

/**
 * Adds a wall sub-span with tight AABB colliders (subdivided along diagonal segments
 * so angled walls never create oversized invisible blocking boxes!).
 */
function pushSegmentColliders(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  minY: number,
  maxY: number,
  thickness: number,
  colliders: ColliderBox[]
): void {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const len = Math.hypot(dx, dz);
  if (len < 0.15) return;
  const pad = thickness * 0.5 + 0.14;

  // Axis-aligned fast path (matches original wall collider 1:1)
  if (Math.abs(dx) < 0.15 || Math.abs(dz) < 0.15) {
    colliders.push({
      minX: Math.min(x1, x2) - pad,
      maxX: Math.max(x1, x2) + pad,
      minY,
      maxY,
      minZ: Math.min(z1, z2) - pad,
      maxZ: Math.max(z1, z2) + pad,
    });
    return;
  }

  // Diagonal wall: tile tight 1.1m boxes along the span so player can walk cleanly beside it
  const steps = Math.max(2, Math.ceil(len / 1.1));
  for (let i = 0; i < steps; i++) {
    const t0 = i / steps;
    const t1 = (i + 1) / steps;
    const ax = x1 + dx * t0;
    const az = z1 + dz * t0;
    const bx = x1 + dx * t1;
    const bz = z1 + dz * t1;
    colliders.push({
      minX: Math.min(ax, bx) - pad,
      maxX: Math.max(ax, bx) + pad,
      minY,
      maxY,
      minZ: Math.min(az, bz) - pad,
      maxZ: Math.max(az, bz) + pad,
    });
  }
}

/**
 * Renders a single solid wall sub-span into a GeometryBatcher supporting all 5 styles:
 * concrete block, stone, wooden fence, trimmed hedge, and iron fence.
 */
function addEditableWallSpan(
  batch: GeometryBatcher,
  mats: MaterialLibrary,
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  baseY: number,
  params: WallObjectParams,
  colliders: ColliderBox[]
): void {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const len = Math.hypot(dx, dz);
  if (len < 0.2) return;

  const cx = (x1 + x2) * 0.5;
  const cz = (z1 + z2) * 0.5;
  const rotY = -Math.atan2(dz, dx);
  const h = Math.max(0.35, params.height);
  const th = Math.max(0.08, params.thickness);
  const style = params.wallStyle;
  const wallColor = params.wallColor ?? PALETTE.blockWall;

  if (style === 'block') {
    const blockMat = mats.concreteBlock(wallColor);
    const capMat = mats.toon(PALETTE.blockCap, 'wallCap');
    const bodyH = params.hasCap ? Math.max(0.25, h - 0.08) : h;
    batch.addBox(len, bodyH, th, blockMat, cx, baseY + bodyH * 0.5, cz, 0, rotY, 0, true);
    if (params.hasCap) {
      batch.addBox(len + 0.08, 0.1, th + 0.08, capMat, cx, baseY + h - 0.03, cz, 0, rotY, 0, true);
    }
    const pillarCount = Math.floor(len / 4.2);
    for (let i = 1; i < pillarCount; i++) {
      const t = i / pillarCount;
      batch.addBox(0.28, h + 0.06, th + 0.1, capMat, x1 + dx * t, baseY + (h + 0.06) * 0.5, z1 + dz * t, 0, rotY, 0);
    }
  } else if (style === 'stone') {
    const stoneMat = mats.concreteBlock('#a69f93');
    const capMat = mats.toon('#827c72', 'stoneCap');
    const bodyH = params.hasCap ? Math.max(0.25, h - 0.1) : h;
    batch.addBox(len, bodyH, th + 0.08, stoneMat, cx, baseY + bodyH * 0.5, cz, 0, rotY, 0, true);
    if (params.hasCap) {
      batch.addBox(len + 0.12, 0.12, th + 0.16, capMat, cx, baseY + h - 0.04, cz, 0, rotY, 0, true);
    }
    const pillarCount = Math.max(2, Math.floor(len / 3.4) + 1);
    for (let i = 0; i < pillarCount; i++) {
      const t = i / (pillarCount - 1);
      batch.addBox(0.32, h + 0.08, th + 0.14, capMat, x1 + dx * t, baseY + (h + 0.08) * 0.5, z1 + dz * t, 0, rotY, 0);
    }
  } else if (style === 'wood') {
    const woodMat = mats.woodSlats(PALETTE.woodMid);
    const postMat = mats.toon(PALETTE.woodDark, 'fencePost');
    const curbH = Math.min(0.28, h * 0.35);
    batch.addBox(len, curbH, th, mats.toon(PALETTE.blockCap), cx, baseY + curbH * 0.5, cz, 0, rotY, 0);
    batch.addBox(len, Math.max(0.2, h - curbH), 0.09, woodMat, cx, baseY + curbH + (h - curbH) * 0.5, cz, 0, rotY, 0, true);
    if (params.hasCap) {
      batch.addBox(len + 0.04, 0.07, 0.14, postMat, cx, baseY + h, cz, 0, rotY, 0);
    }
    const posts = Math.max(2, Math.floor(len / 2.2) + 1);
    for (let i = 0; i < posts; i++) {
      const t = i / (posts - 1);
      batch.addBox(0.12, h + 0.04, 0.13, postMat, x1 + dx * t, baseY + (h + 0.04) * 0.5, z1 + dz * t, 0, rotY, 0);
    }
  } else if (style === 'hedge') {
    const curbH = Math.min(0.24, h * 0.3);
    batch.addBox(len, curbH, Math.max(0.34, th + 0.12), mats.toon(PALETTE.blockCap), cx, baseY + curbH * 0.5, cz, 0, rotY, 0);
    batch.addBox(len, Math.max(0.25, h - curbH + 0.04), Math.max(0.52, th + 0.3), mats.toon(PALETTE.treeGreenA, 'hedge'), cx, baseY + curbH + (h - curbH) * 0.5, cz, 0, rotY, 0, true);
  } else {
    // Iron fence on low concrete plinth
    const ironMat = mats.toon('#2f353d', 'ironFence');
    const plinthH = Math.min(0.32, h * 0.3);
    batch.addBox(len, plinthH, th + 0.04, mats.toon(PALETTE.blockCap), cx, baseY + plinthH * 0.5, cz, 0, rotY, 0, true);
    // Top & bottom iron rails
    batch.addBox(len, 0.06, 0.06, ironMat, cx, baseY + h - 0.05, cz, 0, rotY, 0);
    batch.addBox(len, 0.06, 0.06, ironMat, cx, baseY + plinthH + 0.1, cz, 0, rotY, 0);
    // Vertical iron pickets
    const bars = Math.max(3, Math.floor(len / 0.28));
    const barH = Math.max(0.2, h - plinthH);
    for (let i = 0; i <= bars; i++) {
      const t = i / bars;
      batch.addBox(0.045, barH, 0.045, ironMat, x1 + dx * t, baseY + plinthH + barH * 0.5, z1 + dz * t, 0, rotY, 0);
    }
    if (params.hasCap) {
      batch.addBox(0.22, h + 0.12, 0.22, mats.toon('#7d7870'), x1, baseY + (h + 0.12) * 0.5, z1, 0, rotY, 0);
      batch.addBox(0.22, h + 0.12, 0.22, mats.toon('#7d7870'), x2, baseY + (h + 0.12) * 0.5, z2, 0, rotY, 0);
    }
  }

  pushSegmentColliders(x1, z1, x2, z2, baseY, baseY + h, style === 'hedge' ? Math.max(0.45, th) : th, colliders);
}

/**
 * Builds the entire standalone/drawn walls chunk + exact colliders (broken at gates & doors!).
 */
export function buildWallsChunk(
  objects: MapObject[],
  mats: MaterialLibrary
): { group: THREE.Group; collidersById: Map<string, ColliderBox[]> } {
  const batch = new GeometryBatcher();
  const collidersById = new Map<string, ColliderBox[]>();

  for (const obj of objects) {
    if (obj.kind !== 'wall' || !obj.wall) continue;
    const w = obj.wall;
    const wallCols: ColliderBox[] = [];
    const dx = w.x2 - w.x1;
    const dz = w.z2 - w.z1;
    const totalLen = Math.hypot(dx, dz);
    if (totalLen < 0.2) {
      collidersById.set(obj.id, wallCols);
      continue;
    }
    const ux = dx / totalLen;
    const uz = dz / totalLen;
    const rotY = -Math.atan2(dz, dx);

    const openings = [...(w.openings || [])].sort((a, b) => a.offset - b.offset);
    let cursor = 0;
    const scaledParams: WallObjectParams = {
      ...w,
      height: w.height * obj.scaleY,
      thickness: w.thickness * obj.scaleZ,
    };

    for (const op of openings) {
      const start = Math.max(cursor + 0.1, Math.min(totalLen - 0.3, op.offset - op.width * 0.5));
      const end = Math.max(start + 0.3, Math.min(totalLen - 0.1, op.offset + op.width * 0.5));
      if (start - cursor > 0.2) {
        addEditableWallSpan(
          batch,
          mats,
          w.x1 + ux * cursor,
          w.z1 + uz * cursor,
          w.x1 + ux * start,
          w.z1 + uz * start,
          obj.y,
          scaledParams,
          wallCols
        );
      }

      // Render gate pillars or doorway frame at the opening (walkable!)
      const p1x = w.x1 + ux * start;
      const p1z = w.z1 + uz * start;
      const p2x = w.x1 + ux * end;
      const p2z = w.z1 + uz * end;
      const pH = scaledParams.height + (op.type === 'gate' ? 0.22 : 0.08);
      const pillarMat = mats.toon(op.type === 'gate' ? PALETTE.blockCap : PALETTE.woodDark, 'openingPillar');
      const pSize = op.type === 'gate' ? 0.32 : 0.18;
      batch.addBox(pSize, pH, pSize, pillarMat, p1x, obj.y + pH * 0.5, p1z, 0, rotY, 0, true);
      batch.addBox(pSize, pH, pSize, pillarMat, p2x, obj.y + pH * 0.5, p2z, 0, rotY, 0, true);

      if (op.type === 'gate') {
        // Gate cap tops & subtle open swinging iron leaf folded inward so passage stays open
        batch.addBox(pSize + 0.08, 0.09, pSize + 0.08, mats.toon('#7d7870'), p1x, obj.y + pH + 0.04, p1z, 0, rotY, 0);
        batch.addBox(pSize + 0.08, 0.09, pSize + 0.08, mats.toon('#7d7870'), p2x, obj.y + pH + 0.04, p2z, 0, rotY, 0);
      } else {
        // Doorway overhead lintel beam (if wall is tall enough)
        if (scaledParams.height >= 1.9) {
          const midX = (p1x + p2x) * 0.5;
          const midZ = (p1z + p2z) * 0.5;
          batch.addBox(end - start + 0.18, 0.16, pSize + 0.06, pillarMat, midX, obj.y + pH - 0.06, midZ, 0, rotY, 0, true);
        }
      }
      cursor = end;
    }

    if (totalLen - cursor > 0.2) {
      addEditableWallSpan(
        batch,
        mats,
        w.x1 + ux * cursor,
        w.z1 + uz * cursor,
        w.x2,
        w.z2,
        obj.y,
        scaledParams,
        wallCols
      );
    }

    collidersById.set(obj.id, wallCols);
  }

  return { group: batch.build(mats, true, true), collidersById };
}

/**
 * Sculpted flared root-and-bark trunk geometry (Y: 0..1) for 3D anime trees.
 */
function createFlaredTrunkGeometry(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.46, 1.0, 1.0, 9, 5, false);
  geo.translate(0, 0.5, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let vx = pos.getX(i);
    const vy = pos.getY(i);
    let vz = pos.getZ(i);
    const ang = Math.atan2(vz, vx);
    // Natural buttress root flare near base + gentle organic S-bend + subtle bark fluting
    const rootFlare = vy < 0.28 ? 1.0 + Math.pow((0.28 - vy) / 0.28, 1.8) * (0.48 + 0.18 * Math.cos(ang * 4)) : 1.0;
    const flute = 1.0 + Math.sin(ang * 5 + vy * 3.1) * 0.055;
    vx = vx * rootFlare * flute + Math.sin(vy * Math.PI) * 0.14;
    vz = vz * rootFlare * flute + Math.cos(vy * Math.PI * 0.85) * 0.06;
    pos.setXYZ(i, vx, vy, vz);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Tapered angled wooden branch geometry (Y: 0..1 from pivot base to tip).
 */
function createBranchGeometry(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.42, 0.92, 1.0, 6, 3, false);
  geo.translate(0, 0.5, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    pos.setXYZ(i, vx + Math.sin(vy * Math.PI) * 0.09, vy, vz);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Organic sculpted anime foliage puff geometry (multi-harmonic leafy lobes, not a flat faceted sphere).
 */
function createOrganicCanopyGeometry(): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1.0, 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const n1 = Math.sin(vx * 3.6 + 0.7) * Math.cos(vy * 3.2 - 0.4) * Math.sin(vz * 3.5 + 0.9);
    const n2 = Math.cos(vx * 6.2 - vz * 4.8) * Math.sin(vy * 5.1 + 0.6);
    const puff = 1.0 + n1 * 0.16 + n2 * 0.06;
    // Slightly fuller upper dome & flatter shaded underside like Studio Ghibli / Doraemon trees
    const flatBottom = vy < -0.25 ? 0.82 : 1.0;
    pos.setXYZ(i, vx * puff, vy * puff * flatBottom, vz * puff);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted Japanese Kuromatsu cloud-pruned pine foliage pad (flattened billowing crown).
 */
function createPinePadGeometry(): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1.0, 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const ang = Math.atan2(vz, vx);
    const scallop = 1.0 + Math.sin(ang * 6.0) * 0.1 + Math.cos(vx * 4.5 + vz * 4.2) * 0.07;
    const yScale = vy > 0 ? 0.62 : 0.34;
    pos.setXYZ(i, vx * scallop, vy * yScale, vz * scallop);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted scalloped evergreen conifer bough tier (for Japanese Sugi cedar & Hinoki cypress).
 */
function createConiferBoughGeometry(): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(1.0, 1.0, 10, 4, false);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i); // -0.5 .. +0.5
    const vz = pos.getZ(i);
    const ang = Math.atan2(vz, vx);
    const t = 0.5 - vy; // 0 top .. 1 base
    const scallop = 1.0 + Math.sin(ang * 5.0 + t * 2.4) * 0.14 * t;
    const flare = 1.0 + t * t * 0.16;
    const droop = -Math.pow(t, 2.2) * (0.06 + 0.05 * Math.cos(ang * 5.0));
    pos.setXYZ(i, vx * scallop * flare, vy + droop, vz * scallop * flare);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Segmented Japanese bamboo culm with raised internode rings (Y: 0..1).
 */
function createBambooCulmGeometry(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.76, 1.0, 1.0, 7, 6, false);
  geo.translate(0, 0.5, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const nodeRing = Math.abs((vy * 5.0) % 1.0 - 0.5) < 0.09 ? 1.14 : 1.0;
    const sway = Math.pow(vy, 1.6) * 0.22;
    pos.setXYZ(i, vx * nodeRing + sway, vy, vz * nodeRing);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds the entire instanced Vegetation chunk with lush, multi-species Studio Ghibli / Doraemon
 * 3D anime trees: flared trunks, forked V-branches, 3-tone layered cel-shaded canopies,
 * cherry blossoms, persimmon fruits, cloud-pruned pines, scalloped cedars, and crisp 3D anime ink outlines.
 */
export function buildVegetationChunk(
  objects: MapObject[],
  mats: MaterialLibrary
): THREE.Group {
  interface InstT {
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    rx?: number;
    ry: number;
    rz?: number;
  }

  // Bark & wood layers
  const trunksWarm: InstT[] = [];
  const trunksDark: InstT[] = []; // Sakura / Black Pine / Cedar bark
  const branchesWarm: InstT[] = [];
  const branchesDark: InstT[] = [];
  const bambooStalks: InstT[] = [];

  // 3-Tone Broadleaf Foliage (Shadowed lower -> Vibrant mid -> Sunlit crown)
  const leafShadow: InstT[] = [];
  const leafMid: InstT[] = [];
  const leafSun: InstT[] = [];

  // Oak / Camphor rich emerald-lime tones
  const oakShadow: InstT[] = [];
  const oakMid: InstT[] = [];
  const oakSun: InstT[] = [];

  // Sunlit Maple / Golden Ginkgo tones
  const mapleMid: InstT[] = [];
  const mapleSun: InstT[] = [];
  const autumnCrimson: InstT[] = [];

  // Sakura Cherry Blossom (3-tone rose shadow -> pastel pink -> sunlit cream-pink)
  const cherryShadow: InstT[] = [];
  const cherryMid: InstT[] = [];
  const cherrySun: InstT[] = [];

  // Evergreen Conifers & Cloud Pines
  const pinePadsDark: InstT[] = [];
  const pinePadsMid: InstT[] = [];
  const cedarDark: InstT[] = [];
  const cedarSun: InstT[] = [];
  const cypressSpires: InstT[] = [];
  const bambooLeaves: InstT[] = [];

  // Bushes, Persimmon Fruits & Garden Flowers
  const bushesDark: InstT[] = [];
  const bushesSun: InstT[] = [];
  const persimmons: InstT[] = [];
  const flowersPink: InstT[] = [];
  const flowersYellow: InstT[] = [];
  const flowersRed: InstT[] = [];

  const pushForkedBranches = (
    target: InstT[],
    x: number,
    baseY: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    rotY: number,
    count: number,
    lenMul = 1.0,
    tilt = 0.62
  ) => {
    for (let bi = 0; bi < count; bi++) {
      const ang = rotY + (bi * Math.PI * 2) / count + 0.35;
      const bLen = (0.95 + (bi % 2) * 0.2) * sy * lenMul;
      const bRad = 0.105 * ((sx + sz) * 0.5);
      target.push({
        x: x + Math.cos(ang) * 0.08 * sx,
        y: baseY + (bi % 2) * 0.16 * sy,
        z: z + Math.sin(ang) * 0.08 * sz,
        sx: bRad,
        sy: bLen,
        sz: bRad,
        rx: Math.sin(ang) * tilt,
        ry: ang,
        rz: -Math.cos(ang) * tilt,
      });
    }
  };

  for (const obj of objects) {
    if (obj.kind !== 'tree' || !obj.tree) continue;
    const { subtype, baseScale } = obj.tree;
    const sx = baseScale * obj.scaleX;
    const sy = baseScale * obj.scaleY;
    const sz = baseScale * obj.scaleZ;
    const sAvg = (sx + sz) * 0.5;
    const { x, y, z, rotY } = obj;

    // Deterministic species/silhouette hash from world coordinates
    const seed = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453);
    const frac = seed - Math.floor(seed);

    if (subtype === 'bush') {
      const r0 = rotY || frac * Math.PI * 2;
      bushesDark.push({ x, y: y + 0.36 * sy, z, sx: 0.78 * sx, sy: 0.48 * sy, sz: 0.78 * sz, ry: r0 });
      bushesSun.push({
        x: x + Math.cos(r0) * 0.18 * sx,
        y: y + 0.58 * sy,
        z: z + Math.sin(r0) * 0.18 * sz,
        sx: 0.52 * sx,
        sy: 0.36 * sy,
        sz: 0.52 * sz,
        ry: r0 + 1.1,
      });
      continue;
    }

    if (subtype === 'flower_pink' || subtype === 'flower_yellow' || subtype === 'flower_red') {
      const r0 = rotY || frac * Math.PI * 2;
      // Leafy base + bright blossom crown
      bushesDark.push({ x, y: y + 0.14 * sy, z, sx: 0.32 * sx, sy: 0.18 * sy, sz: 0.32 * sz, ry: r0 });
      const item: InstT = {
        x,
        y: y + 0.25 * sy,
        z,
        sx: 0.28 * sx,
        sy: 0.22 * sy,
        sz: 0.28 * sz,
        ry: r0,
      };
      if (subtype === 'flower_pink') flowersPink.push(item);
      else if (subtype === 'flower_yellow') flowersYellow.push(item);
      else flowersRed.push(item);
      continue;
    }

    if (subtype === 'bamboo') {
      const offsets: Array<[number, number, number]> = [
        [0, 0, 1.02],
        [0.36 * sx, 0.24 * sz, 0.88],
        [-0.3 * sx, -0.22 * sz, 0.94],
        [0.14 * sx, -0.34 * sz, 0.8],
      ];
      const cosR = Math.cos(rotY);
      const sinR = Math.sin(rotY);
      for (let bi = 0; bi < offsets.length; bi++) {
        const [ox, oz, hMul] = offsets[bi];
        const bx = x + ox * cosR - oz * sinR;
        const bz = z + ox * sinR + oz * cosR;
        const h = 4.35 * sy * hMul;
        bambooStalks.push({
          x: bx,
          y,
          z: bz,
          sx: 0.08 * sx,
          sy: h,
          sz: 0.08 * sz,
          ry: rotY + bi * 1.4,
        });
        bambooLeaves.push({
          x: bx + (bi - 1.5) * 0.18 * sx,
          y: y + h * 0.86,
          z: bz + (bi % 2 === 0 ? 0.14 : -0.14) * sz,
          sx: 0.92 * sx,
          sy: 0.44 * sy,
          sz: 0.92 * sz,
          ry: rotY + bi * 2.1,
        });
        bambooLeaves.push({
          x: bx + 0.12 * sx,
          y: y + h * 1.02,
          z: bz,
          sx: 0.66 * sx,
          sy: 0.36 * sy,
          sz: 0.66 * sz,
          ry: rotY + bi * 1.3 + 0.6,
        });
      }
      continue;
    }

    const c1 = Math.cos(rotY);
    const s1 = Math.sin(rotY);
    const c2 = Math.cos(rotY + 2.09);
    const s2 = Math.sin(rotY + 2.09);
    const c3 = Math.cos(rotY + 4.18);
    const s3 = Math.sin(rotY + 4.18);

    if (subtype === 'round') {
      // Deterministic variety across neighborhood trees:
      // 0..0.46 = Japanese Zelkova (Keyaki), 0.46..0.72 = Lush Camphor, 0.72..0.88 = Persimmon (Kaki) with orange fruits, 0.88..1.0 = Golden-Lime Ginkgo
      const trunkH = 2.08 * sy;
      const trunkR = 0.25 * sx;
      trunksWarm.push({ x, y, z, sx: trunkR, sy: trunkH, sz: trunkR, ry: rotY });
      pushForkedBranches(branchesWarm, x, y + trunkH * 0.76, z, sx, sy, sz, rotY, 3, 1.05, 0.65);

      const isGinkgo = frac >= 0.88;
      const isPersimmon = frac >= 0.72 && frac < 0.88;
      const isCamphor = frac >= 0.46 && frac < 0.72;

      const lowArr = isCamphor ? oakShadow : leafShadow;
      const midArr = isGinkgo ? mapleMid : isCamphor ? oakMid : leafMid;
      const sunArr = isGinkgo ? mapleSun : isCamphor ? oakSun : leafSun;

      // Shadowed lower foliage base
      lowArr.push({ x, y: y + 2.28 * sy, z, sx: 1.56 * sx, sy: 0.92 * sy, sz: 1.56 * sz, ry: rotY });
      // Mid-tone billowing side puffs
      midArr.push({ x: x + c1 * 0.82 * sAvg, y: y + 2.66 * sy, z: z + s1 * 0.82 * sAvg, sx: 1.12 * sx, sy: 0.94 * sy, sz: 1.12 * sz, ry: rotY + 0.8 });
      midArr.push({ x: x + c2 * 0.78 * sAvg, y: y + 2.58 * sy, z: z + s2 * 0.78 * sAvg, sx: 1.08 * sx, sy: 0.9 * sy, sz: 1.08 * sz, ry: rotY + 2.1 });
      midArr.push({ x: x + c3 * 0.72 * sAvg, y: y + 2.74 * sy, z: z + s3 * 0.72 * sAvg, sx: 1.04 * sx, sy: 0.88 * sy, sz: 1.04 * sz, ry: rotY + 3.4 });
      // Bright sunlit anime crown puffs
      sunArr.push({ x: x + c1 * 0.24 * sAvg, y: y + 3.38 * sy, z: z + s1 * 0.24 * sAvg, sx: 1.16 * sx, sy: 0.88 * sy, sz: 1.16 * sz, ry: rotY + 1.5 });
      sunArr.push({ x: x - c2 * 0.35 * sAvg, y: y + 3.16 * sy, z: z - s2 * 0.35 * sAvg, sx: 0.88 * sx, sy: 0.72 * sy, sz: 0.88 * sz, ry: rotY + 2.9 });

      if (isPersimmon) {
        // Scattered bright orange Japanese persimmon fruits nestled in the foliage!
        for (let fi = 0; fi < 5; fi++) {
          const fa = rotY + fi * 1.26;
          persimmons.push({
            x: x + Math.cos(fa) * 1.18 * sAvg,
            y: y + (2.55 + (fi % 3) * 0.28) * sy,
            z: z + Math.sin(fa) * 1.18 * sAvg,
            sx: 0.11 * sx,
            sy: 0.1 * sy,
            sz: 0.11 * sz,
            ry: fa,
          });
        }
      }
    } else if (subtype === 'oak') {
      // Grand sunlit broadleaf Japanese Oak — wide gnarled trunk + 3 strong forked limbs + 3-tone wide crown
      const trunkH = 2.0 * sy;
      const trunkR = 0.31 * sx;
      trunksWarm.push({ x, y, z, sx: trunkR, sy: trunkH, sz: trunkR, ry: rotY });
      pushForkedBranches(branchesWarm, x, y + trunkH * 0.74, z, sx, sy, sz, rotY, 3, 1.22, 0.72);

      oakShadow.push({ x, y: y + 2.25 * sy, z, sx: 1.82 * sx, sy: 0.94 * sy, sz: 1.78 * sz, ry: rotY });
      oakMid.push({ x: x + c1 * 1.02 * sAvg, y: y + 2.58 * sy, z: z + s1 * 1.02 * sAvg, sx: 1.26 * sx, sy: 0.92 * sy, sz: 1.22 * sz, ry: rotY + 1.1 });
      oakMid.push({ x: x + c2 * 0.94 * sAvg, y: y + 2.68 * sy, z: z + s2 * 0.94 * sAvg, sx: 1.2 * sx, sy: 0.9 * sy, sz: 1.18 * sz, ry: rotY + 2.4 });
      oakMid.push({ x: x + c3 * 0.88 * sAvg, y: y + 2.52 * sy, z: z + s3 * 0.88 * sAvg, sx: 1.16 * sx, sy: 0.88 * sy, sz: 1.14 * sz, ry: rotY + 3.7 });
      oakSun.push({ x: x + s1 * 0.36 * sAvg, y: y + 3.42 * sy, z: z - c1 * 0.36 * sAvg, sx: 1.28 * sx, sy: 0.86 * sy, sz: 1.24 * sz, ry: rotY + 0.5 });
      oakSun.push({ x: x - c1 * 0.55 * sAvg, y: y + 3.18 * sy, z: z - s1 * 0.55 * sAvg, sx: 0.96 * sx, sy: 0.74 * sy, sz: 0.96 * sz, ry: rotY + 2.1 });
    } else if (subtype === 'maple') {
      // Japanese Momiji Maple — sunlit bright lime-chartreuse with occasional warm autumn-amber/crimson accents
      const trunkH = 2.02 * sy;
      trunksWarm.push({ x, y, z, sx: 0.22 * sx, sy: trunkH, sz: 0.22 * sz, ry: rotY });
      pushForkedBranches(branchesWarm, x, y + trunkH * 0.75, z, sx, sy, sz, rotY, 3, 1.08, 0.7);

      const isAutumnAccent = frac > 0.74;
      const midTarget = isAutumnAccent ? autumnCrimson : mapleMid;
      const sunTarget = isAutumnAccent ? mapleSun : mapleSun;

      leafShadow.push({ x, y: y + 2.28 * sy, z, sx: 1.38 * sx, sy: 0.78 * sy, sz: 1.38 * sz, ry: rotY });
      midTarget.push({ x: x + c1 * 0.84 * sAvg, y: y + 2.56 * sy, z: z + s1 * 0.84 * sAvg, sx: 1.12 * sx, sy: 0.76 * sy, sz: 1.12 * sz, ry: rotY + 1.4 });
      midTarget.push({ x: x + c2 * 0.76 * sAvg, y: y + 2.74 * sy, z: z + s2 * 0.76 * sAvg, sx: 1.04 * sx, sy: 0.74 * sy, sz: 1.04 * sz, ry: rotY + 2.7 });
      sunTarget.push({ x: x - c1 * 0.34 * sAvg, y: y + 3.22 * sy, z: z - s1 * 0.34 * sAvg, sx: 1.06 * sx, sy: 0.72 * sy, sz: 1.06 * sz, ry: rotY + 0.6 });
    } else if (subtype === 'cedar') {
      // Japanese Sugi Cedar — dark reddish trunk + 5 sculpted scalloped evergreen tiers
      const trunkH = 2.8 * sy;
      trunksDark.push({ x, y, z, sx: 0.24 * sx, sy: trunkH, sz: 0.24 * sz, ry: rotY });
      cedarDark.push({ x, y: y + 1.98 * sy, z, sx: 1.46 * sx, sy: 1.52 * sy, sz: 1.46 * sz, ry: rotY });
      cedarDark.push({ x, y: y + 2.86 * sy, z, sx: 1.22 * sx, sy: 1.42 * sy, sz: 1.22 * sz, ry: rotY + 0.55 });
      cedarSun.push({ x, y: y + 3.68 * sy, z, sx: 0.96 * sx, sy: 1.3 * sy, sz: 0.96 * sz, ry: rotY + 1.1 });
      cedarSun.push({ x, y: y + 4.42 * sy, z, sx: 0.7 * sx, sy: 1.15 * sy, sz: 0.7 * sz, ry: rotY + 1.65 });
      cedarSun.push({ x, y: y + 5.05 * sy, z, sx: 0.44 * sx, sy: 0.95 * sy, sz: 0.44 * sz, ry: rotY + 2.2 });
    } else if (subtype === 'cypress') {
      // Slender sculpted Japanese Hinoki Cypress — 3 tapered scalloped bough tiers
      const trunkH = 2.35 * sy;
      trunksDark.push({ x, y, z, sx: 0.18 * sx, sy: trunkH, sz: 0.18 * sz, ry: rotY });
      cypressSpires.push({ x, y: y + 2.15 * sy, z, sx: 0.96 * sx, sy: 2.05 * sy, sz: 0.96 * sz, ry: rotY });
      cypressSpires.push({ x, y: y + 3.28 * sy, z, sx: 0.76 * sx, sy: 1.85 * sy, sz: 0.76 * sz, ry: rotY + 0.8 });
      cedarSun.push({ x, y: y + 4.28 * sy, z, sx: 0.52 * sx, sy: 1.48 * sy, sz: 0.52 * sz, ry: rotY + 1.6 });
    } else if (subtype === 'cone') {
      // Multi-tiered sculpted hillside conifer
      const trunkH = 2.15 * sy;
      trunksDark.push({ x, y, z, sx: 0.22 * sx, sy: trunkH, sz: 0.22 * sz, ry: rotY });
      cedarDark.push({ x, y: y + 2.05 * sy, z, sx: 1.28 * sx, sy: 1.7 * sy, sz: 1.28 * sz, ry: rotY });
      cedarSun.push({ x, y: y + 3.15 * sy, z, sx: 0.94 * sx, sy: 1.55 * sy, sz: 0.94 * sz, ry: rotY + 0.9 });
      cedarSun.push({ x, y: y + 4.05 * sy, z, sx: 0.58 * sx, sy: 1.2 * sy, sz: 0.58 * sz, ry: rotY + 1.8 });
    } else if (subtype === 'pine') {
      // Iconic Japanese Kuromatsu (Black Pine) — dark bark, spreading horizontal branches + terraced cloud pads!
      const trunkH = 2.25 * sy;
      trunksDark.push({ x, y, z, sx: 0.25 * sx, sy: trunkH, sz: 0.25 * sz, ry: rotY });
      pushForkedBranches(branchesDark, x, y + trunkH * 0.72, z, sx, sy, sz, rotY, 3, 1.25, 0.92);

      // Layered cloud-pruned pine pads (deep forest underside + rich emerald top pads)
      pinePadsDark.push({ x: x + c1 * 0.98 * sAvg, y: y + 2.32 * sy, z: z + s1 * 0.98 * sAvg, sx: 1.15 * sx, sy: 0.92 * sy, sz: 1.15 * sz, ry: rotY });
      pinePadsDark.push({ x: x + c2 * 0.92 * sAvg, y: y + 2.68 * sy, z: z + s2 * 0.92 * sAvg, sx: 1.08 * sx, sy: 0.88 * sy, sz: 1.08 * sz, ry: rotY + 1.4 });
      pinePadsMid.push({ x: x + c3 * 0.82 * sAvg, y: y + 3.04 * sy, z: z + s3 * 0.82 * sAvg, sx: 1.02 * sx, sy: 0.86 * sy, sz: 1.02 * sz, ry: rotY + 2.6 });
      pinePadsMid.push({ x, y: y + 3.55 * sy, z, sx: 1.22 * sx, sy: 0.94 * sy, sz: 1.22 * sz, ry: rotY + 0.7 });
      pinePadsMid.push({ x: x + c1 * 0.25 * sAvg, y: y + 4.05 * sy, z: z + s1 * 0.25 * sAvg, sx: 0.82 * sx, sy: 0.72 * sy, sz: 0.82 * sz, ry: rotY + 2.0 });
    } else {
      // Japanese Somei-Yoshino Sakura Cherry Blossom — dark cherry bark, graceful spreading limbs + 3-tone blossom cloud!
      const trunkH = 2.1 * sy;
      trunksDark.push({ x, y, z, sx: 0.26 * sx, sy: trunkH, sz: 0.26 * sz, ry: rotY });
      pushForkedBranches(branchesDark, x, y + trunkH * 0.72, z, sx, sy, sz, rotY, 3, 1.18, 0.72);

      cherryShadow.push({ x, y: y + 2.34 * sy, z, sx: 1.66 * sx, sy: 0.9 * sy, sz: 1.66 * sz, ry: rotY });
      cherryMid.push({ x: x + c1 * 0.92 * sAvg, y: y + 2.68 * sy, z: z + s1 * 0.92 * sAvg, sx: 1.2 * sx, sy: 0.92 * sy, sz: 1.2 * sz, ry: rotY + 0.9 });
      cherryMid.push({ x: x + c2 * 0.88 * sAvg, y: y + 2.62 * sy, z: z + s2 * 0.88 * sAvg, sx: 1.15 * sx, sy: 0.9 * sy, sz: 1.15 * sz, ry: rotY + 2.2 });
      cherryMid.push({ x: x + c3 * 0.8 * sAvg, y: y + 2.78 * sy, z: z + s3 * 0.8 * sAvg, sx: 1.1 * sx, sy: 0.86 * sy, sz: 1.1 * sz, ry: rotY + 3.5 });
      cherrySun.push({ x: x + c1 * 0.26 * sAvg, y: y + 3.4 * sy, z: z + s1 * 0.26 * sAvg, sx: 1.22 * sx, sy: 0.88 * sy, sz: 1.22 * sz, ry: rotY + 1.5 });
      cherrySun.push({ x: x - c2 * 0.36 * sAvg, y: y + 3.16 * sy, z: z - s2 * 0.36 * sAvg, sx: 0.94 * sx, sy: 0.72 * sy, sz: 0.94 * sz, ry: rotY + 2.8 });
    }
  }

  const group = new THREE.Group();
  const dummy = new THREE.Object3D();

  const emitInstanced = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    items: InstT[],
    castShadow: boolean,
    withOutline = true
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
      dummy.rotation.set(it.rx ?? 0, it.ry, it.rz ?? 0);
      dummy.scale.set(it.sx, it.sy, it.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    group.add(mesh);

    if (withOutline) {
      // Crisp distance-adaptive BackSide 3D anime ink outline matching every instanced trunk, branch & canopy puff!
      const outMesh = createInstancedAnimeOutlineMesh(mesh);
      group.add(outMesh);
    }
  };

  const trunkGeo = createFlaredTrunkGeometry();
  const branchGeo = createBranchGeometry();
  const canopyGeo = createOrganicCanopyGeometry();
  const pinePadGeo = createPinePadGeometry();
  const coniferGeo = createConiferBoughGeometry();
  const bambooGeo = createBambooCulmGeometry();
  const flowerGeo = new THREE.DodecahedronGeometry(1.0, 0);
  const fruitGeo = new THREE.IcosahedronGeometry(1.0, 1);

  // Bark & stems (with crisp 3D anime ink outlines!)
  emitInstanced(trunkGeo, mats.toon('#765035', 'treeTrunkWarm'), trunksWarm, true, true);
  emitInstanced(trunkGeo.clone(), mats.toon('#543b2c', 'treeTrunkDark'), trunksDark, true, true);
  emitInstanced(branchGeo, mats.toon('#6c482f', 'treeBranchWarm'), branchesWarm, false, true);
  emitInstanced(branchGeo.clone(), mats.toon('#4c3527', 'treeBranchDark'), branchesDark, false, true);
  emitInstanced(bambooGeo, mats.toon('#75b254', 'bambooStalk'), bambooStalks, false, true);

  // 3-Tone Broadleaf Canopies
  emitInstanced(canopyGeo, mats.toon('#3d7c42', 'foliageShadow'), leafShadow, true, true);
  emitInstanced(canopyGeo.clone(), mats.toon(PALETTE.treeGreenA, 'foliageMid'), leafMid, true, true);
  emitInstanced(canopyGeo.clone(), mats.toon('#8ed062', 'foliageSun'), leafSun, false, true);

  // 3-Tone Oak / Camphor Canopies
  emitInstanced(canopyGeo.clone(), mats.toon('#356d3c', 'oakShadow'), oakShadow, true, true);
  emitInstanced(canopyGeo.clone(), mats.toon('#5da34f', 'oakMid'), oakMid, true, true);
  emitInstanced(canopyGeo.clone(), mats.toon('#84c85d', 'oakSun'), oakSun, false, true);

  // Sunlit Maple / Golden Ginkgo / Autumn Momiji
  emitInstanced(canopyGeo.clone(), mats.toon('#8cc757', 'mapleMid'), mapleMid, true, true);
  emitInstanced(canopyGeo.clone(), mats.toon('#c2d95c', 'mapleSun'), mapleSun, false, true);
  emitInstanced(canopyGeo.clone(), mats.toon('#d96846', 'autumnCrimson'), autumnCrimson, true, true);

  // 3-Tone Sakura Cherry Blossoms
  emitInstanced(canopyGeo.clone(), mats.toon('#df8fa8', 'cherryShadow'), cherryShadow, true, true);
  emitInstanced(canopyGeo.clone(), mats.toon(PALETTE.cherryPink, 'cherryMid'), cherryMid, true, true);
  emitInstanced(canopyGeo.clone(), mats.toon('#ffdbe6', 'cherrySun'), cherrySun, false, true);

  // Japanese Black Pine Cloud Pads, Sugi Cedars, Hinoki Cypress & Bamboo Leaves
  emitInstanced(pinePadGeo, mats.toon('#2c6238', 'pinePadDark'), pinePadsDark, true, true);
  emitInstanced(pinePadGeo.clone(), mats.toon('#3f7f46', 'pinePadMid'), pinePadsMid, true, true);
  emitInstanced(coniferGeo, mats.toon('#346d40', 'cedarDark'), cedarDark, true, true);
  emitInstanced(coniferGeo.clone(), mats.toon('#51924e', 'cedarSun'), cedarSun, true, true);
  emitInstanced(coniferGeo.clone(), mats.toon('#448047', 'cypressFoliage'), cypressSpires, true, true);
  emitInstanced(pinePadGeo.clone(), mats.toon('#7ec45c', 'bambooFoliage'), bambooLeaves, false, true);

  // Bushes, Persimmon Fruits & Garden Flowers
  emitInstanced(canopyGeo.clone(), mats.toon('#428440', 'bushDark'), bushesDark, true, true);
  emitInstanced(canopyGeo.clone(), mats.toon('#6ab253', 'bushSun'), bushesSun, false, true);
  emitInstanced(fruitGeo, mats.toon('#ee7b2f', 'persimmonFruit'), persimmons, false, false);
  emitInstanced(flowerGeo, mats.toon('#f285a8', 'flowerPink'), flowersPink, false, false);
  emitInstanced(flowerGeo.clone(), mats.toon('#f5d04c', 'flowerYellow'), flowersYellow, false, false);
  emitInstanced(flowerGeo.clone(), mats.toon('#e45555', 'flowerRed'), flowersRed, false, false);

  return group;
}

/**
 * Builds all utility poles and sagging catenary power cables connecting poles in each chain.
 */
export function buildPolesChunk(
  objects: MapObject[],
  mats: MaterialLibrary
): { group: THREE.Group; collidersById: Map<string, ColliderBox[]> } {
  const group = new THREE.Group();
  const batch = new GeometryBatcher();
  const collidersById = new Map<string, ColliderBox[]>();

  const poleMat = mats.toon('#b4b2ac', 'utilityPole');
  const armMat = mats.toon('#6e747c', 'poleArm');
  const insMat = mats.toon('#f2f4f7', 'insulator');
  const transMat = mats.toon('#8c939b', 'transformer');
  const lampMat = mats.toon('#fff3c4', 'streetLamp');
  const wireMat = new THREE.LineBasicMaterial({
    color: 0x383430,
    transparent: true,
    opacity: 0.72,
  });

  const wirePositions: number[] = [];
  const addCatenary = (
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    sag = 0.55
  ) => {
    const segs = 10;
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs;
      const t1 = (i + 1) / segs;
      wirePositions.push(
        ax + (bx - ax) * t0,
        ay + (by - ay) * t0 - Math.sin(t0 * Math.PI) * sag,
        az + (bz - az) * t0,
        ax + (bx - ax) * t1,
        ay + (by - ay) * t1 - Math.sin(t1 * Math.PI) * sag,
        az + (bz - az) * t1
      );
    }
  };

  // Group poles by chainId for wire connections
  const chains = new Map<string, MapObject[]>();
  const poles = objects.filter((o) => o.kind === 'pole' && o.pole);
  for (const p of poles) {
    const cid = p.pole!.chainId;
    if (cid !== 'custom') {
      let arr = chains.get(cid);
      if (!arr) {
        arr = [];
        chains.set(cid, arr);
      }
      arr.push(p);
    }
  }
  for (const arr of chains.values()) {
    arr.sort((a, b) => a.pole!.chainIndex - b.pole!.chainIndex);
  }

  for (const obj of poles) {
    const px = obj.x;
    const py = obj.y;
    const pz = obj.z;
    const dirAngle = obj.rotY;
    const poleH = 8.4 * obj.scaleY;
    const perpX = -Math.cos(dirAngle);
    const perpZ = Math.sin(dirAngle);

    batch.addCylinder(0.11 * obj.scaleX, 0.17 * obj.scaleX, poleH, 8, poleMat, px, py + poleH * 0.5, pz, 0, 0, 0, true);
    batch.addCylinder(0.165 * obj.scaleX, 0.172 * obj.scaleX, 0.9 * obj.scaleY, 8, mats.hazardStripe(), px, py + 1.3 * obj.scaleY, pz);

    batch.addBox(1.55 * obj.scaleX, 0.08, 0.09, armMat, px, py + poleH - 0.55, pz, 0, dirAngle, 0);
    batch.addBox(1.35 * obj.scaleX, 0.08, 0.09, armMat, px, py + poleH - 1.35, pz, 0, dirAngle, 0);

    for (const off of [-0.62, 0, 0.62]) {
      batch.addCylinder(
        0.05,
        0.06,
        0.16,
        6,
        insMat,
        px + perpX * off * obj.scaleX,
        py + poleH - 0.45,
        pz + perpZ * off * obj.scaleX
      );
    }

    if (obj.pole!.hasTransformer) {
      batch.addCylinder(
        0.26,
        0.26,
        0.72,
        10,
        transMat,
        px + perpX * 0.34,
        py + poleH - 2.1,
        pz + perpZ * 0.34,
        0,
        0,
        0,
        true
      );
    }
    if (obj.pole!.hasLamp) {
      batch.addBox(0.95, 0.06, 0.06, armMat, px - perpX * 0.45, py + 5.6 * obj.scaleY, pz - perpZ * 0.45, 0, dirAngle, 0);
      batch.addBox(0.36, 0.12, 0.16, lampMat, px - perpX * 0.88, py + 5.56 * obj.scaleY, pz - perpZ * 0.88, 0, dirAngle, 0);
    }

    const r = 0.25 * Math.max(obj.scaleX, obj.scaleZ);
    collidersById.set(obj.id, [
      { minX: px - r, maxX: px + r, minY: py, maxY: py + poleH, minZ: pz - r, maxZ: pz + r },
    ]);
  }

  for (const arr of chains.values()) {
    for (let i = 0; i < arr.length - 1; i++) {
      const a = arr[i];
      const b = arr[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      if (len > 48 || len < 0.5) continue;
      const perpX = -dz / len;
      const perpZ = dx / len;
      const ha = a.y + 8.4 * a.scaleY;
      const hb = b.y + 8.4 * b.scaleY;
      for (const off of [-0.58, 0.58]) {
        addCatenary(
          a.x + perpX * off,
          ha - 0.44,
          a.z + perpZ * off,
          b.x + perpX * off,
          hb - 0.44,
          b.z + perpZ * off,
          0.55
        );
      }
      addCatenary(a.x, ha - 1.32, a.z, b.x, hb - 1.32, b.z, 0.65);
    }
  }

  group.add(batch.build(mats, true, true));
  if (wirePositions.length > 0) {
    const wireGeo = new THREE.BufferGeometry();
    wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wirePositions, 3));
    const lines = new THREE.LineSegments(wireGeo, wireMat);
    lines.frustumCulled = false;
    group.add(lines);
  }

  return { group, collidersById };
}

/**
 * Builds all editable street props chunk (vending machines, postboxes, mailboxes,
 * garbage stations, bicycles, cars, signs, lamps, lanterns, pipes, planks, crates, benches, rocks).
 */
export function buildPropsChunk(
  objects: MapObject[],
  mats: MaterialLibrary
): { group: THREE.Group; collidersById: Map<string, ColliderBox[]> } {
  const root = new THREE.Group();
  const collidersById = new Map<string, ColliderBox[]>();

  for (const obj of objects) {
    if (obj.kind !== 'prop' || !obj.prop) continue;
    const batch = new GeometryBatcher();
    const localCols: ColliderBox[] = [];
    const { subtype, color } = obj.prop;

    if (subtype === 'vending_red' || subtype === 'vending_blue') {
      addVendingMachine(batch, mats, 0, 0, 0, subtype === 'vending_red' ? 'red' : 'blue', localCols);
    } else if (subtype === 'postbox') {
      addPostbox(batch, mats, 0, 0, 0);
      localCols.push({ minX: -0.28, maxX: 0.28, minY: 0, maxY: 1.4, minZ: -0.28, maxZ: 0.28 });
    } else if (subtype === 'mailbox') {
      batch.addCylinder(0.05, 0.06, 1.0, 6, mats.toon('#7d7870'), 0, 0.5, 0);
      batch.addBox(0.28, 0.36, 0.22, mats.toon(color || '#cf4638', 'mailbox'), 0, 1.12, 0, 0, 0, 0, true);
      localCols.push({ minX: -0.2, maxX: 0.2, minY: 0, maxY: 1.3, minZ: -0.2, maxZ: 0.2 });
    } else if (subtype === 'garbage') {
      addGarbageStation(batch, mats, 0, 0, 0);
      localCols.push({ minX: -0.62, maxX: 0.62, minY: 0, maxY: 0.65, minZ: -0.45, maxZ: 0.45 });
    } else if (subtype === 'bicycle') {
      addBicycle(batch, mats, 0, 0, 0, color || '#5587c4');
    } else if (subtype === 'car_sedan' || subtype === 'car_kei') {
      addCartoonCar(
        batch,
        mats,
        0,
        0,
        0,
        color || (subtype === 'car_kei' ? '#e6d08a' : '#8fb2cf'),
        subtype === 'car_kei',
        localCols
      );
    } else if (subtype === 'sign') {
      const poleMat = mats.toon('#969ca3', 'signPole');
      batch.addCylinder(0.04, 0.04, 2.2, 6, poleMat, 0, 1.1, 0);
      batch.addCylinder(0.28, 0.28, 0.06, 12, mats.toon('#6a99c4'), 0, 2.15, 0, Math.PI / 2, 0, 0, true);
      batch.addBox(0.32, 0.42, 0.06, mats.toon('#f5f3ec'), 0, 1.45, 0);
      localCols.push({ minX: -0.2, maxX: 0.2, minY: 0, maxY: 2.3, minZ: -0.2, maxZ: 0.2 });
    } else if (subtype === 'lamp') {
      const poleMat = mats.toon('#6e747c', 'lampPole');
      batch.addCylinder(0.06, 0.09, 4.2, 8, poleMat, 0, 2.1, 0, 0, 0, 0, true);
      batch.addBox(0.75, 0.07, 0.07, poleMat, 0, 4.15, 0.34);
      batch.addBox(0.34, 0.16, 0.28, mats.toon('#fff3c4', 'streetLamp'), 0, 4.06, 0.68, 0, 0, 0, true);
      localCols.push({ minX: -0.18, maxX: 0.18, minY: 0, maxY: 4.2, minZ: -0.18, maxZ: 0.18 });
    } else if (subtype === 'lantern') {
      addStoneLantern(batch, mats, 0, 0, 0, 1.0);
      localCols.push({ minX: -0.32, maxX: 0.32, minY: 0, maxY: 1.5, minZ: -0.32, maxZ: 0.32 });
    } else if (subtype === 'pipes') {
      const pipeOuterR = 0.6;
      const pipeInnerR = 0.48;
      const pipeLen = 2.2;
      const pipeMat = mats.toon('#cfc8bc', 'concretePipe');
      const pipeDarkMat = mats.toon('#918b80', 'concretePipeInner');
      const pipeShape = new THREE.Shape();
      pipeShape.absarc(0, 0, pipeOuterR, 0, Math.PI * 2, false);
      const pipeHole = new THREE.Path();
      pipeHole.absarc(0, 0, pipeInnerR, 0, Math.PI * 2, true);
      pipeShape.holes.push(pipeHole);
      const makePipe = (py: number, pz: number) => {
        const geo = new THREE.ExtrudeGeometry(pipeShape, { depth: pipeLen, bevelEnabled: false, curveSegments: 16 });
        geo.rotateY(Math.PI / 2);
        geo.translate(-pipeLen * 0.5, 0, 0);
        batch.add(geo, pipeMat, 0, py, pz, 0, 0, 0, true);
        batch.addCylinder(pipeInnerR - 0.01, pipeInnerR - 0.01, pipeLen - 0.08, 14, pipeDarkMat, 0, py, pz, 0, 0, Math.PI / 2);
      };
      makePipe(pipeOuterR, -0.64);
      makePipe(pipeOuterR, 0.64);
      makePipe(pipeOuterR + 1.04, 0);
      localCols.push({ minX: -1.2, maxX: 1.2, minY: 0, maxY: 2.3, minZ: -1.3, maxZ: 1.3 });
    } else if (subtype === 'planks') {
      const plankMat = mats.woodSlats('#be9360');
      for (let i = 0; i < 4; i++) {
        batch.addBox(2.6, 0.11, 0.3, plankMat, 0, 0.08 + i * 0.12, (i % 2) * 0.18, 0, 0.12 - i * 0.03, 0, true);
      }
    } else if (subtype === 'crate') {
      batch.addBox(0.9, 0.55, 0.68, mats.woodSlats('#b3844e'), 0, 0.28, 0, 0, 0, 0, true);
      batch.addBox(0.76, 0.22, 0.54, mats.toon('#e05a3e', 'produce_0'), 0, 0.6, 0);
      localCols.push({ minX: -0.45, maxX: 0.45, minY: 0, maxY: 0.68, minZ: -0.35, maxZ: 0.35 });
    } else if (subtype === 'bench') {
      const woodMat = mats.woodSlats('#a87a4c');
      const ironMat = mats.toon('#3d424a', 'benchIron');
      batch.addBox(1.8, 0.1, 0.52, woodMat, 0, 0.48, 0, 0, 0, 0, true);
      batch.addBox(1.8, 0.36, 0.09, woodMat, 0, 0.78, -0.22, -0.15, 0, 0, true);
      batch.addBox(0.1, 0.48, 0.46, ironMat, -0.72, 0.24, 0);
      batch.addBox(0.1, 0.48, 0.46, ironMat, 0.72, 0.24, 0);
      localCols.push({ minX: -0.92, maxX: 0.92, minY: 0, maxY: 0.9, minZ: -0.32, maxZ: 0.32 });
    } else if (subtype === 'rock') {
      batch.add(new THREE.DodecahedronGeometry(0.65, 0), mats.toon('#9e9b94', 'pondRock'), 0, 0.42, 0, 0, 0, 0, true);
      localCols.push({ minX: -0.58, maxX: 0.58, minY: 0, maxY: 0.85, minZ: -0.58, maxZ: 0.58 });
    }

    const g = batch.build(mats, true, true);
    applyObjectTransform(g, obj);
    root.add(g);
    collidersById.set(obj.id, transformLocalColliders(localCols, obj));
  }

  return { group: root, collidersById };
}

/**
 * Builds the editable roads chunk using the exact road segments in layout + intersection decals/mirrors.
 */
export function buildRoadsChunk(objects: MapObject[], mats: MaterialLibrary): THREE.Group {
  const group = new THREE.Group();
  const batch = new GeometryBatcher();

  const asphaltMat = mats.asphalt();
  const curbMat = mats.toon(PALETTE.curb, 'curb');
  const whiteLineMat = mats.toon('#f3f4f6', 'roadWhite');
  const manholeMat = mats.toon('#6c7078', 'manhole');
  const poleMat = mats.toon('#8a9099', 'mirrorPole');
  const orangeHoodMat = mats.toon('#e87830', 'mirrorHood');
  const mirrorFaceMat = mats.toon('#d8ebf7', 'mirrorGlass');

  for (const obj of objects) {
    if (obj.kind !== 'road' || !obj.road) continue;
    const seg = obj.road;
    const isX = seg.axis === 'x';
    const len = seg.length * (isX ? obj.scaleX : obj.scaleZ);
    const width = seg.width * (isX ? obj.scaleZ : obj.scaleX);
    const w = isX ? len : width;
    const d = isX ? width : len;
    const roadY = isX ? 0.035 : 0.03;

    // If rotated custom angle, use a child group; otherwise batch cleanly for zero draw-call bloat
    if (Math.abs(obj.rotY) > 0.01) {
      const subBatch = new GeometryBatcher();
      subBatch.addBox(w, 0.04, d, asphaltMat, 0, roadY, 0);
      if (seg.hasEdgeLines) {
        const edgeOffset = width * 0.5 - 0.24;
        if (isX) {
          subBatch.addBox(len, 0.015, 0.12, whiteLineMat, 0, roadY + 0.022, -edgeOffset);
          subBatch.addBox(len, 0.015, 0.12, whiteLineMat, 0, roadY + 0.022, edgeOffset);
        } else {
          subBatch.addBox(0.12, 0.015, len, whiteLineMat, -edgeOffset, roadY + 0.022, 0);
          subBatch.addBox(0.12, 0.015, len, whiteLineMat, edgeOffset, roadY + 0.022, 0);
        }
      }
      const g = subBatch.build(mats, false, true);
      g.position.set(obj.x, obj.y, obj.z);
      g.rotation.y = obj.rotY;
      group.add(g);
      continue;
    }

    batch.addBox(w, 0.04, d, asphaltMat, obj.x, roadY, obj.z);

    if (seg.hasEdgeLines) {
      const edgeOffset = width * 0.5 - 0.24;
      if (isX) {
        batch.addBox(len, 0.015, 0.12, whiteLineMat, obj.x, roadY + 0.022, obj.z - edgeOffset);
        batch.addBox(len, 0.015, 0.12, whiteLineMat, obj.x, roadY + 0.022, obj.z + edgeOffset);
      } else {
        batch.addBox(0.12, 0.015, len, whiteLineMat, obj.x - edgeOffset, roadY + 0.022, obj.z);
        batch.addBox(0.12, 0.015, len, whiteLineMat, obj.x + edgeOffset, roadY + 0.022, obj.z);
      }
    }

    const curbOff = width * 0.5 + 0.09;
    const emitBrokenCurb = (sideSign: -1 | 1) => {
      const start = (isX ? obj.x : obj.z) - len * 0.5;
      const end = (isX ? obj.x : obj.z) + len * 0.5;
      const fixedCoord = (isX ? obj.z : obj.x) + sideSign * curbOff;
      const gaps: Array<[number, number]> = [];
      for (const inter of INTERSECTIONS) {
        const perpDist = isX ? Math.abs(inter.z - obj.z) : Math.abs(inter.x - obj.x);
        if (perpDist < width * 0.7) {
          const along = isX ? inter.x : inter.z;
          gaps.push([along - 4.0, along + 4.0]);
        }
      }
      if (isX && Math.abs(obj.z - (-11.0)) < 1.2) {
        gaps.push([-48.0, -38.5]);
      }
      if (isX && obj.id === 'road_mid_x' && sideSign === -1) {
        gaps.push([-8.2, 8.2]);
      }
      gaps.sort((a, b) => a[0] - b[0]);

      let cursor = start;
      for (const [ga, gb] of gaps) {
        if (ga > cursor + 0.4) {
          const pieceLen = Math.min(ga, end) - cursor;
          if (pieceLen > 0.3) {
            const mid = cursor + pieceLen * 0.5;
            if (isX) batch.addBox(pieceLen, 0.12, 0.16, curbMat, mid, 0.06, fixedCoord);
            else batch.addBox(0.16, 0.12, pieceLen, curbMat, fixedCoord, 0.06, mid);
          }
        }
        cursor = Math.max(cursor, gb);
      }
      if (end > cursor + 0.3) {
        const pieceLen = end - cursor;
        const mid = cursor + pieceLen * 0.5;
        if (isX) batch.addBox(pieceLen, 0.12, 0.16, curbMat, mid, 0.06, fixedCoord);
        else batch.addBox(0.16, 0.12, pieceLen, curbMat, fixedCoord, 0.06, mid);
      }
    };

    if (seg.curbNeg) emitBrokenCurb(-1);
    if (seg.curbPos) emitBrokenCurb(1);

    const count = Math.floor(len / 28);
    for (let i = 0; i < count; i++) {
      const along = -len * 0.42 + i * 28;
      const mx = isX ? obj.x + along : obj.x + 0.4;
      const mz = isX ? obj.z + 0.35 : obj.z + along;
      batch.addCylinder(0.36, 0.36, 0.025, 12, manholeMat, mx, roadY + 0.024, mz);
    }
  }

  // Intersection details
  const tomareMat = mats.tomareMarking();
  const tomareGeo = new THREE.PlaneGeometry(1.7, 2.2);
  for (const inter of INTERSECTIONS) {
    if (inter.stopDirs) {
      for (const dir of inter.stopDirs) {
        const decal = new THREE.Mesh(tomareGeo, tomareMat);
        decal.rotation.x = -Math.PI / 2;
        if (dir === 'pz') {
          decal.position.set(inter.x + 0.55, 0.07, inter.z + 3.4);
        } else if (dir === 'nz') {
          decal.position.set(inter.x - 0.55, 0.07, inter.z - 3.4);
          decal.rotation.z = Math.PI;
        } else if (dir === 'px') {
          decal.position.set(inter.x + 3.4, 0.07, inter.z - 0.55);
          decal.rotation.z = Math.PI / 2;
        } else {
          decal.position.set(inter.x - 3.4, 0.07, inter.z + 0.55);
          decal.rotation.z = -Math.PI / 2;
        }
        group.add(decal);
      }
    }
    if (inter.mirrorCorner) {
      const [mx, mz] = inter.mirrorCorner;
      const aimAngle = Math.atan2(inter.x - mx, inter.z - mz);
      batch.addCylinder(0.045, 0.055, 3.2, 8, poleMat, mx, 1.6, mz);
      batch.addCylinder(0.4, 0.4, 0.08, 12, orangeHoodMat, mx, 3.05, mz, Math.PI / 2, aimAngle, 0, true);
      batch.addCylinder(0.32, 0.32, 0.04, 12, mirrorFaceMat, mx + Math.sin(aimAngle) * 0.05, 3.05, mz + Math.cos(aimAngle) * 0.05, Math.PI / 2, aimAngle, 0);
    }
  }

  group.add(batch.build(mats, false, true));
  return group;
}

/**
 * Builds an individual editable Building / Landmark entity group in LOCAL space
 * (centered around its anchor) so moving/rotating/scaling/mirroring needs zero rebuild!
 */
export function buildSingleEntityObject(
  obj: MapObject,
  mats: MaterialLibrary,
  quality: QualityPreset = 'high'
): BuiltEntityResult {
  const localColliders: ColliderBox[] = [];

  // Generic / Custom House
  if (obj.kind === 'house' && obj.house) {
    const g = buildHouse(
      {
        ...obj.house,
        x: 0,
        z: 0,
        rotationY: 0,
      },
      mats,
      localColliders
    );
    // Tag compound wall mesh child (child 1 if compound exists) for walls layer toggling
    if (obj.house.compound && g.children.length >= 2) {
      g.children[1].userData.subLayer = 'walls';
    }
    g.userData.objectId = obj.id;
    applyObjectTransform(g, obj);
    return { group: g, localColliders };
  }

  // Landmarks & Hero Buildings
  const subtype = obj.landmark?.subtype;
  const group = new THREE.Group();
  group.userData.objectId = obj.id;

  if (subtype === 'emptyLot') {
    const lot = LANDMARKS.emptyLot;
    const hd = lot.innerD * 0.5;
    const batch = new GeometryBatcher();
    batch.addBox(lot.innerW + 0.4, 0.05, lot.innerD + 1.2, mats.dirtGround(PALETTE.dirt, true), 0, 0.025, 0.4);
    batch.addBox(lot.innerW - 0.8, 0.025, 2.2, mats.dirtGround(PALETTE.dirt, false), 0, 0.036, hd + 1.1);
    group.add(batch.build(mats, true, true));
  } else if (subtype === 'emptyLotPipes') {
    const batch = new GeometryBatcher();
    const pipeOuterR = 0.6;
    const pipeInnerR = 0.48;
    const pipeLen = 2.2;
    const pipeMat = mats.toon('#cfc8bc', 'concretePipe');
    const pipeDarkMat = mats.toon('#918b80', 'concretePipeInner');
    const pipeShape = new THREE.Shape();
    pipeShape.absarc(0, 0, pipeOuterR, 0, Math.PI * 2, false);
    const pipeHole = new THREE.Path();
    pipeHole.absarc(0, 0, pipeInnerR, 0, Math.PI * 2, true);
    pipeShape.holes.push(pipeHole);
    const makeHollowPipe = (py: number, pz: number) => {
      const geo = new THREE.ExtrudeGeometry(pipeShape, { depth: pipeLen, bevelEnabled: false, curveSegments: 16 });
      geo.rotateY(Math.PI / 2);
      geo.translate(-pipeLen * 0.5, 0, 0);
      batch.add(geo, pipeMat, 0, py, pz, 0, 0, 0, true);
      batch.addCylinder(pipeInnerR - 0.01, pipeInnerR - 0.01, pipeLen - 0.08, 14, pipeDarkMat, 0, py, pz, 0, 0, Math.PI / 2);
    };
    makeHollowPipe(pipeOuterR, -0.64);
    makeHollowPipe(pipeOuterR, 0.64);
    makeHollowPipe(pipeOuterR + 1.04, 0);
    localColliders.push({ minX: -1.2, maxX: 1.2, minY: 0, maxY: 2.3, minZ: -1.3, maxZ: 1.3 });
    group.add(batch.build(mats, true, true));
  } else if (subtype === 'emptyLotPlanks') {
    const batch = new GeometryBatcher();
    const plankMat = mats.woodSlats('#be9360');
    for (let i = 0; i < 4; i++) {
      batch.addBox(2.6, 0.11, 0.3, plankMat, 0, 0.08 + i * 0.12, (i % 2) * 0.18, 0, 0.12 - i * 0.03, 0, true);
    }
    group.add(batch.build(mats, true, true));
  } else if (subtype === 'kaminari') {
    const kam = LANDMARKS.kaminari;
    const hw = LANDMARKS.emptyLot.innerW * 0.5;
    const kamHouse = buildHouse(
      {
        x: 0,
        z: 0,
        width: kam.width,
        depth: kam.depth,
        floors: 2,
        roofType: 'irimoya',
        roofColor: PALETTE.kaminariRoof,
        wallColor: PALETTE.woodDark,
        wallStyle: 'wood',
        trimColor: '#5c4330',
        rotationY: 0,
        hasBalcony: false,
        hasVerandaRoof: true,
        skipFrontWindowOnNegX: true,
        seed: 1002,
      },
      mats,
      localColliders
    );
    group.add(kamHouse);

    // Kaminari's yard grass pad
    const kxMin = hw + 0.2 - kam.x;
    const kxMax = kam.compoundW * 0.5;
    const padBatch = new GeometryBatcher();
    padBatch.addBox(kxMax - kxMin, 0.05, kam.compoundD, mats.grassGround('#95cb71'), (kxMin + kxMax) * 0.5, 0.025, -kam.z);
    group.add(padBatch.build(mats, false, true));

    // Breakable window mesh
    const winFrameGeo = new THREE.BoxGeometry(0.14, 1.4, 1.56);
    const kaminariWindow = new THREE.Mesh(winFrameGeo, mats.windowGlass('#a9cde3'));
    kaminariWindow.name = 'kaminariWindow';
    kaminariWindow.position.set(-kam.width * 0.5 - 0.04, 2.05, 0.5);
    kaminariWindow.castShadow = true;
    const latticeMat = mats.toon('#5a422f', 'kaminariLattice');
    for (const dz of [-0.48, 0, 0.48]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.4, 0.05), latticeMat);
      bar.position.set(0, 0, dz);
      kaminariWindow.add(bar);
    }
    for (const dy of [-0.38, 0, 0.38]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 1.56), latticeMat);
      bar.position.set(0, dy, 0);
      kaminariWindow.add(bar);
    }
    group.add(kaminariWindow);
    applyObjectTransform(group, obj);
    return { group, localColliders, kaminariWindow };
  } else if (subtype === 'nobita') {
    const nobitaHouse = new NobitaHouseSystem(quality);
    group.add(nobitaHouse.root);
    applyObjectTransform(group, obj);
    return { group, localColliders: [], nobitaHouse };
  } else if (subtype === 'nobitaShed') {
    const batch = new GeometryBatcher();
    batch.addBox(2.8, 2.1, 2.2, mats.plasterWall('#f0e7d6'), 0, 1.05, 0, 0, 0, 0, true);
    batch.add(createGableRoofGeometry(3.2, 0.78, 2.6), mats.roofTiles(PALETTE.nobitaRoof), 0, 2.08, 0, 0, 0, 0, true);
    batch.addBox(1.0, 1.85, 0.08, mats.woodSlats('#8f6a4b'), -0.3, 0.92, 1.11);
    localColliders.push({ minX: -1.45, maxX: 1.45, minY: 0, maxY: 2.8, minZ: -1.15, maxZ: 1.15 });
    group.add(batch.build(mats, true, true));
  } else if (subtype === 'suneo') {
    const mansion = new MansionExteriorSystem(mats, quality);
    group.add(mansion.group);
    localColliders.push(...mansion.localColliders);
    applyObjectTransform(group, obj);
    return { group, localColliders, koiFish: mansion.koiFish, mansion };
  } else if (subtype === 'suneoGarage') {
    // Included inside rebuilt MansionExteriorSystem (6x6 attached garage, purple sedan silhouette)
    return { group, localColliders };
  } else if (subtype === 'suneoPond') {
    // Included inside rebuilt MansionExteriorSystem (koi pond, arched bridge, fountain, 3 lanterns, pine)
    return { group, localColliders };
  } else if (subtype === 'shizuka') {
    const gardenHouse = new GardenHouseExteriorSystem(mats);
    group.add(gardenHouse.group);
    localColliders.push(...gardenHouse.localColliders);
    applyObjectTransform(group, obj);
    return { group, localColliders, gardenHouse };
  } else if (subtype === 'shizukaFlowers') {
    // Removed per Task 5B REF-S1 (flower beds now live strictly behind the wall on the side/rear garden)
    return { group, localColliders };
  } else if (subtype === 'shizukaNeighborDark') {
    const sDark = LANDMARKS.shizukaNeighborDark;
    const h = buildHouse(
      {
        x: 0,
        z: 0,
        width: sDark.width,
        depth: sDark.depth,
        floors: 2,
        roofType: 'irimoya',
        roofColor: '#5c626b',
        wallColor: '#7c5e46',
        wallStyle: 'wood',
        trimColor: '#5c4432',
        rotationY: 0,
        hasBalcony: false,
        compound: {
          w: sDark.compoundW,
          d: sDark.compoundD,
          wallHeight: 1.05,
          gateSide: 'pz',
          gateWidth: 2.3,
          style: 'wood',
          yardGround: 'dirt',
        },
        seed: 2055,
      },
      mats,
      localColliders
    );
    if (h.children.length >= 2) h.children[1].userData.subLayer = 'walls';
    group.add(h);
  } else if (subtype === 'gian') {
    const cornerStore = new CornerStoreExteriorSystem(mats, quality);
    group.add(cornerStore.group);
    localColliders.push(...cornerStore.localColliders);
    applyObjectTransform(group, obj);
    return { group, localColliders, cornerStore };
  } else if (subtype === 'dekisugi') {
    const dek = LANDMARKS.dekisugi;
    const h = buildHouse(
      {
        x: 0,
        z: 0,
        width: dek.width,
        depth: dek.depth,
        floors: 2,
        roofType: 'flat',
        roofColor: PALETTE.dekisugiRoof,
        wallColor: PALETTE.plasterWhite,
        trimColor: '#4e5b6e',
        rotationY: 0,
        hasBalcony: true,
        hasSkylight: true,
        compound: {
          w: dek.compoundW,
          d: dek.compoundD,
          wallHeight: 1.0,
          gateSide: 'nz',
          gateOffset: 1.8,
          gateWidth: 2.5,
          style: 'hedge',
          yardGround: 'grass',
        },
        seed: 2007,
      },
      mats,
      localColliders
    );
    if (h.children.length >= 2) h.children[1].userData.subLayer = 'walls';
    group.add(h);
    const batch = new GeometryBatcher();
    addBicycle(batch, mats, -5.2, dek.compoundD * 0.5 + 0.65, Math.PI / 2, '#698fb8');
    addBicycle(batch, mats, -3.2, dek.compoundD * 0.5 + 0.65, Math.PI / 2, '#e6eaee');
    group.add(batch.build(mats, true, true));
  } else if (subtype === 'school') {
    const sch = LANDMARKS.school;
    const batch = new GeometryBatcher();
    const schoolWallMat = mats.plasterWall(PALETTE.schoolWall);
    const schoolTrimMat = mats.toon('#b4b0a8', 'schoolTrim');
    const glassMat = mats.windowGlass('#8ab4d6');
    const frameMat = mats.toon('#f0f2f4', 'schoolWinFrame');
    const metalMat = mats.toon('#6c7580', 'schoolMetal');
    const trackMat = mats.toon('#f5f3ec', 'trackLine');

    batch.addBox(sch.compoundW, 0.08, sch.compoundD, mats.dirtGround(PALETTE.sand, false), 0, 0.04, 0);
    batch.addBox(20.0, 0.02, 0.14, trackMat, -1.5, 0.09, 1.8);
    batch.addBox(20.0, 0.02, 0.14, trackMat, -1.5, 0.09, 9.8);
    batch.addBox(0.14, 0.02, 8.0, trackMat, -11.5, 0.09, 5.8);
    batch.addBox(0.14, 0.02, 8.0, trackMat, 8.5, 0.09, 5.8);

    const wallBatch = new GeometryBatcher();
    addCompoundPerimeter(wallBatch, mats, {
      cx: 0,
      cz: 0,
      w: sch.compoundW,
      d: sch.compoundD,
      height: 1.8,
      gateSide: 'pz',
      gateOffset: sch.gateX - sch.x,
      gateWidth: 4.4,
      style: 'block',
      ironGate: false,
      addMailbox: false,
      colliders: localColliders,
    });
    const wallMeshGroup = wallBatch.build(mats, true, true);
    wallMeshGroup.userData.subLayer = 'walls';
    group.add(wallMeshGroup);

    const bW = sch.buildingW;
    const bD = sch.buildingD;
    const bH = sch.buildingH;
    const bZ = -sch.compoundD * 0.5 + bD * 0.5 + 1.4;
    batch.addBox(bW + 0.3, 0.5, bD + 0.3, schoolTrimMat, 0, 0.25, bZ, 0, 0, 0, true);
    batch.addBox(bW, bH, bD, schoolWallMat, 0, 0.5 + bH * 0.5, bZ, 0, 0, 0, true);
    const roofY = 0.5 + bH;
    batch.addBox(bW + 0.2, 0.16, bD + 0.2, mats.toon('#bdb9b2'), 0, roofY + 0.08, bZ);
    batch.addBox(bW + 0.3, 0.72, 0.28, schoolWallMat, 0, roofY + 0.42, bZ + bD * 0.5, 0, 0, 0, true);
    batch.addBox(bW + 0.3, 0.72, 0.28, schoolWallMat, 0, roofY + 0.42, bZ - bD * 0.5, 0, 0, 0, true);
    batch.addBox(0.28, 0.72, bD + 0.3, schoolWallMat, -bW * 0.5, roofY + 0.42, bZ, 0, 0, 0, true);
    batch.addBox(0.28, 0.72, bD + 0.3, schoolWallMat, bW * 0.5, roofY + 0.42, bZ, 0, 0, 0, true);
    for (let f = 1; f <= 2; f++) {
      batch.addBox(bW + 0.24, 0.22, bD + 0.24, schoolTrimMat, 0, 0.5 + f * 3.3, bZ);
    }
    const towerW = 6.0;
    const towerD = 6.2;
    const towerH = bH + 3.5;
    const towerZ = bZ + bD * 0.5 - towerD * 0.5 + 0.9;
    batch.addBox(towerW, towerH, towerD, schoolWallMat, 0, 0.5 + towerH * 0.5, towerZ, 0, 0, 0, true);
    batch.addBox(towerW + 0.35, 0.34, towerD + 0.35, schoolTrimMat, 0, 0.5 + towerH + 0.14, towerZ, 0, 0, 0, true);

    const clockMesh = new THREE.Mesh(new THREE.CircleGeometry(1.15, 24), mats.clockFace());
    clockMesh.position.set(0, 0.5 + towerH - 1.65, towerZ + towerD * 0.5 + 0.08);
    group.add(clockMesh);

    batch.addBox(4.8, 0.22, 2.2, schoolTrimMat, 0, 3.1, towerZ + towerD * 0.5 + 1.0, 0, 0, 0, true);
    batch.addBox(0.24, 3.0, 0.24, schoolTrimMat, -2.1, 1.5, towerZ + towerD * 0.5 + 1.9);
    batch.addBox(0.24, 3.0, 0.24, schoolTrimMat, 2.1, 1.5, towerZ + towerD * 0.5 + 1.9);
    batch.addBox(3.4, 2.5, 0.14, glassMat, 0, 1.6, towerZ + towerD * 0.5 + 0.05);

    for (let floor = 0; floor < 3; floor++) {
      const wy = 2.15 + floor * 3.3;
      for (const side of [-1, 1]) {
        const wingX = side * (towerW * 0.5 + (bW - towerW) * 0.25);
        const wingW = (bW - towerW) * 0.5 - 1.2;
        batch.addBox(wingW, 1.7, 0.12, glassMat, wingX, wy, bZ + bD * 0.5 + 0.04);
        batch.addBox(wingW + 0.2, 0.12, 0.24, frameMat, wingX, wy - 0.88, bZ + bD * 0.5 + 0.08);
        batch.addBox(wingW + 0.2, 0.12, 0.24, frameMat, wingX, wy + 0.88, bZ + bD * 0.5 + 0.08);
        for (let d = 0; d <= 6; d++) {
          const dx = wingX - wingW * 0.5 + (d / 6) * wingW;
          batch.addBox(0.1, 1.75, 0.16, frameMat, dx, wy, bZ + bD * 0.5 + 0.06);
        }
        batch.addBox(wingW, 1.65, 0.12, glassMat, wingX, wy, bZ - bD * 0.5 - 0.04);
      }
      if (floor >= 1) {
        batch.addBox(2.8, 1.6, 0.12, glassMat, 0, wy, towerZ + towerD * 0.5 + 0.05);
      }
    }
    localColliders.push({
      minX: -bW * 0.5,
      maxX: bW * 0.5,
      minY: 0,
      maxY: roofY + 3.5,
      minZ: bZ - bD * 0.5,
      maxZ: bZ + bD * 0.5 + 1.2,
    });

    // Schoolyard equipment
    const barX = 15.6;
    const barZ = 3.6;
    for (let i = 0; i < 3; i++) {
      const h = 1.15 + i * 0.35;
      batch.addCylinder(0.04, 0.04, h, 6, metalMat, barX, h * 0.5, barZ - 2.4 + i * 1.8);
      if (i < 2) batch.addCylinder(0.03, 0.03, 1.8, 6, metalMat, barX, h - 0.04, barZ - 1.5 + i * 1.8, Math.PI / 2, 0, 0);
    }
    batch.addCylinder(0.04, 0.04, 1.85, 6, metalMat, barX, 0.92, barZ + 3.0);
    batch.addCylinder(0.03, 0.03, 1.8, 6, metalMat, barX, 1.8, barZ + 2.1, Math.PI / 2, 0, 0);

    const swX = 15.8;
    const swZ = 9.4;
    batch.addCylinder(0.05, 0.05, 3.2, 6, mats.toon('#6c95b8'), swX - 1.6, 1.55, swZ - 0.7, 0.22, 0, 0);
    batch.addCylinder(0.05, 0.05, 3.2, 6, mats.toon('#6c95b8'), swX - 1.6, 1.55, swZ + 0.7, -0.22, 0, 0);
    batch.addCylinder(0.05, 0.05, 3.2, 6, mats.toon('#6c95b8'), swX + 1.6, 1.55, swZ - 0.7, 0.22, 0, 0);
    batch.addCylinder(0.05, 0.05, 3.2, 6, mats.toon('#6c95b8'), swX + 1.6, 1.55, swZ + 0.7, -0.22, 0, 0);
    batch.addCylinder(0.05, 0.05, 3.4, 6, mats.toon('#6c95b8'), swX, 3.05, swZ, 0, 0, Math.PI / 2);
    for (const ox of [-0.65, 0.65]) {
      batch.addBox(0.45, 0.06, 0.25, mats.toon('#d28d58'), swX + ox, 0.65, swZ);
      batch.addBox(0.03, 2.35, 0.03, metalMat, swX + ox - 0.18, 1.85, swZ);
      batch.addBox(0.03, 2.35, 0.03, metalMat, swX + ox + 0.18, 1.85, swZ);
    }

    batch.addCylinder(0.05, 0.08, 8.2, 8, mats.toon('#e8ebef'), -12.2, 4.1, 2.2);
    batch.addBox(1.5, 0.9, 0.05, mats.toon('#f7f7f7'), -11.45, 7.6, 2.2);
    batch.addCylinder(0.24, 0.24, 0.07, 12, mats.toon('#cf554c'), -11.45, 7.6, 2.2, Math.PI / 2, 0, 0);

    batch.addBox(3.6, 2.5, 2.6, mats.woodSlats('#a38362'), -17.8, 1.25, 7.4, 0, 0, 0, true);
    batch.addBox(4.0, 0.18, 3.0, mats.roofTiles('#758a9c'), -17.8, 2.58, 7.4, 0.14, 0, 0, true);

    group.add(batch.build(mats, true, true));
  } else if (subtype === 'urayamaShrine') {
    const batch = new GeometryBatcher();
    batch.addBox(7.2, 2.4, 6.6, mats.toon('#b5afa4', 'shrineBase'), 0, -1.0, 0, 0, 0, 0, true);
    batch.addBox(4.0, 2.6, 3.0, mats.woodSlats('#855636'), -0.6, 1.5, -0.8, 0, 0, 0, true);
    batch.add(createGableRoofGeometry(5.0, 1.65, 4.0), mats.roofTiles(PALETTE.shrineRoof), -0.6, 2.75, -0.8, 0, 0, 0, true);
    batch.addBox(1.4, 0.75, 0.65, mats.toon('#5d3c23'), -0.1, 0.58, 0.9, 0, 0, 0, true);
    localColliders.push({ minX: -2.6, maxX: 1.5, minY: 0, maxY: 4.4, minZ: -2.3, maxZ: 0.9 });
    group.add(batch.build(mats, true, true));
  } else if (subtype === 'urayamaTorii') {
    const batch = new GeometryBatcher();
    const toriiMat = mats.toon(PALETTE.toriiRed, 'toriiRed');
    batch.addCylinder(0.16, 0.2, 3.5, 8, toriiMat, -1.35, 1.75, 0, 0, 0, 0, true);
    batch.addCylinder(0.16, 0.2, 3.5, 8, toriiMat, 1.35, 1.75, 0, 0, 0, 0, true);
    batch.addBox(4.2, 0.28, 0.34, toriiMat, 0, 3.55, 0, 0, 0, 0, true);
    batch.addBox(4.5, 0.14, 0.42, mats.toon('#2e2a28'), 0, 3.74, 0);
    batch.addBox(3.4, 0.2, 0.22, toriiMat, 0, 2.85, 0, 0, 0, 0, true);
    batch.addBox(0.36, 0.55, 0.28, mats.toon('#2d2926'), 0, 3.18, 0);
    addStoneLantern(batch, mats, -2.3, 0, 0, 1.0);
    addStoneLantern(batch, mats, 2.3, 0, 0, 1.0);
    localColliders.push({ minX: -1.6, maxX: -1.1, minY: 0, maxY: 3.6, minZ: -0.25, maxZ: 0.25 });
    localColliders.push({ minX: 1.1, maxX: 1.6, minY: 0, maxY: 3.6, minZ: -0.25, maxZ: 0.25 });
    group.add(batch.build(mats, true, true));
  } else if (subtype === 'urayamaSouthBridge' || subtype === 'urayamaEastBridge') {
    const batch = new GeometryBatcher();
    const woodDeck = mats.woodSlats('#a87a4c');
    const woodRail = mats.toon('#7d5533', 'bridgeRail');
    const segs = 7;
    const span = 5.8;
    const width = 2.8;
    for (let i = 0; i < segs; i++) {
      const t = (i + 0.5) / segs - 0.5;
      const localZ = t * span;
      const archY = 0.25 + Math.cos(t * Math.PI) * 0.72;
      const slope = -Math.sin(t * Math.PI) * 0.35;
      batch.addBox(width, 0.18, span / segs + 0.08, woodDeck, 0, archY, localZ, slope, 0, 0, true);
      for (const side of [-1, 1]) {
        const rx = side * (width * 0.46);
        batch.addBox(0.12, 0.9, 0.12, woodRail, rx, archY + 0.45, localZ);
        batch.addBox(0.12, 0.1, span / segs + 0.12, woodRail, rx, archY + 0.88, localZ, slope, 0, 0);
      }
    }
    group.add(batch.build(mats, true, true));
  } else if (subtype === 'station') {
    const rail = LANDMARKS.railway;
    const halfLen = rail.platformLen * 0.5;
    const platH = 0.88;
    const batch = new GeometryBatcher();

    const concMat = mats.toon('#cfcdc6', 'stationConcrete');
    const concDarkMat = mats.toon('#96989c', 'stationConcreteEdge');
    const yellowTenjiMat = mats.toon('#f0c83b', 'stationTenji');
    const steelBlueMat = mats.toon('#4c6a88', 'stationSteel');
    const darkSteelMat = mats.toon('#3d4650', 'stationDarkSteel');
    const chromeMat = mats.toon('#d8e0e8', 'stationChrome');
    const woodBenchMat = mats.woodSlats('#a97848');
    const plasterMat = mats.plasterWall('#f2efe6');
    const wainscotMat = mats.woodSlats('#8a6544');
    const canopyRoofMat = mats.roofTiles(PALETTE.stationCanopy);
    const glassMat = mats.windowGlass('#8fb8d6');
    const lampMat = mats.toon('#fff6dc', 'stationLamp');
    const gateGreenMat = mats.toon('#38c468', 'stationGateArrow');
    const shelterRoofMat = mats.windowGlass('#a9cde4');

    // 1. Walkable Concrete Platform (local x: -3.32..+1.35 -> world -37.82..-33.15, flush beside track1X train doors!)
    batch.addBox(4.67, platH, rail.platformLen, concMat, -0.985, platH * 0.5, 0, 0, 0, 0, true);
    // Track-side dark concrete coping lip + bright yellow tactile Braille safety strip (tenji blocks!)
    batch.addBox(0.22, 0.14, rail.platformLen + 0.04, concDarkMat, -3.28, platH - 0.05, 0);
    batch.addBox(0.30, 0.03, rail.platformLen - 0.8, yellowTenjiMat, -2.90, platH + 0.015, 0);
    // Subtle dark concrete base plinth along east platform edge
    batch.addBox(0.14, platH, rail.platformLen, concDarkMat, 1.32, platH * 0.5, 0);

    // 2. Smooth Walkable Concrete Ramps (East Concourse Ramp + South End Ramp — ZERO blocking walls!)
    // East ramp: x from +1.35 (y=0.88) down to +3.55 (y=0.0), z in [-2.8, +2.8] (5.6m wide!)
    const rampSteps = 8;
    for (let i = 0; i < rampSteps; i++) {
      const t0 = i / rampSteps;
      const t1 = (i + 1) / rampSteps;
      const rx = 1.35 + ((t0 + t1) * 0.5) * 2.2;
      const rh = Math.max(0.08, (1 - (t0 + t1) * 0.5) * platH);
      batch.addBox(2.2 / rampSteps + 0.04, rh, 5.4, concMat, rx, rh * 0.5, 0, 0, 0, 0, true);
    }
    // Stainless handrails strictly flanking North & South edges of east ramp (z = +-2.62)
    const eastSlope = Math.atan2(platH, 2.2);
    for (const rz of [-2.62, 2.62]) {
      batch.addBox(2.38, 0.045, 0.045, chromeMat, 2.45, platH * 0.5 + 0.86, rz, 0, 0, -eastSlope);
      batch.addCylinder(0.024, 0.024, 0.88, 6, chromeMat, 1.45, platH + 0.44, rz);
      batch.addCylinder(0.024, 0.024, 0.88, 6, chromeMat, 3.45, 0.44, rz);
    }
    // South end ramp: z from +halfLen (y=0.88) down to +halfLen+2.2 (y=0.0), x in [-3.15, +1.2]
    for (let i = 0; i < 6; i++) {
      const f = (i + 0.5) / 6;
      const rz = halfLen + f * 2.2;
      const rh = Math.max(0.08, (1 - f) * platH);
      batch.addBox(4.35, rh, 2.2 / 6 + 0.04, concMat, -0.975, rh * 0.5, rz, 0, 0, 0, true);
    }

    // 3. Detailed Painted Steel Truss Platform Canopy + Glowing Fluorescent Tubes
    batch.addBox(5.15, 0.18, rail.platformLen - 1.2, canopyRoofMat, -0.85, 3.92, 0, 0, 0, 0.07, true);
    // Fascia gutter trim along both canopy edges
    batch.addBox(0.10, 0.20, rail.platformLen - 1.1, steelBlueMat, -3.38, 3.71, 0);
    batch.addBox(0.10, 0.20, rail.platformLen - 1.1, steelBlueMat, 1.68, 4.04, 0);
    // 6 Steel H-columns with crossbeams & diagonal knee braces (slim colliders only!)
    for (const dz of [-10, -6, -2, 2, 6, 10]) {
      batch.addBox(0.16, 3.05, 0.16, steelBlueMat, -0.35, platH + 1.525, dz, 0, 0, 0, true);
      batch.addBox(0.28, 0.14, 0.28, darkSteelMat, -0.35, platH + 0.07, dz);
      // Overhead steel roof girder & diagonal braces
      batch.addBox(3.9, 0.12, 0.10, steelBlueMat, -0.45, 3.72, dz, 0, 0, 0.07);
      batch.addBox(0.95, 0.07, 0.07, steelBlueMat, -0.82, 3.32, dz, 0, 0, 0.62);
      batch.addBox(0.95, 0.07, 0.07, steelBlueMat, 0.12, 3.36, dz, 0, 0, -0.55);
      // Narrow column collider (0.24 x 0.24m — leaves > 1.7m clear walkway on BOTH sides!)
      localColliders.push({
        minX: -0.47,
        maxX: -0.23,
        minY: platH,
        maxY: platH + 3.0,
        minZ: dz - 0.12,
        maxZ: dz + 0.12,
      });
    }
    // Glowing canopy fluorescent lights
    for (const lz of [-8, -4, 0, 4, 8]) {
      batch.addBox(0.18, 0.07, 1.35, lampMat, -0.95, 3.66, lz);
    }

    // 4. Hanging Luminous Station Nameplate (`月見台 TSUKIMIDAI`), Analog Clock, Overhead LED Departure Boards & Detailed Timetable Cabinet
    batch.addBox(2.85, 0.82, 0.12, mats.signboard('月見台  TSUKIMIDAI', '#f8fafc', '#1e3c5c', '#3c73ad'), -0.35, 2.98, 0, 0, Math.PI / 2, 0, true);
    batch.addCylinder(0.018, 0.018, 0.52, 6, chromeMat, -0.35, 3.55, -0.95);
    batch.addCylinder(0.018, 0.018, 0.52, 6, chromeMat, -0.35, 3.55, 0.95);
    // Retro analog station clock hanging at z = -4.0
    batch.addCylinder(0.24, 0.24, 0.09, 14, darkSteelMat, -0.35, 3.10, -4.0, 0, 0, Math.PI / 2);
    batch.addCylinder(0.20, 0.20, 0.105, 14, lampMat, -0.35, 3.10, -4.0, 0, 0, Math.PI / 2);

    // Overhead Dual-Sided LED Departure Signboard under Platform Canopy (z = -2.0, visible in C1 platform pan)
    const ledMat = mats.stationDepartureLed();
    const timetableMat = mats.stationTimetable();
    const fareChartMat = mats.stationFareChart();
    batch.addBox(0.14, 0.62, 1.88, darkSteelMat, -0.35, 2.96, -2.0, 0, 0, 0, true);
    batch.addBox(0.02, 0.54, 1.78, ledMat, -0.275, 2.96, -2.0, 0, Math.PI / 2, 0);
    batch.addBox(0.02, 0.54, 1.78, ledMat, -0.425, 2.96, -2.0, 0, -Math.PI / 2, 0);
    batch.addBox(0.18, 0.05, 1.94, chromeMat, -0.35, 3.28, -2.0);
    batch.addCylinder(0.018, 0.018, 0.42, 6, chromeMat, -0.35, 3.48, -2.55);
    batch.addCylinder(0.018, 0.018, 0.42, 6, chromeMat, -0.35, 3.48, -1.45);

    // Detailed Platform Column Timetable Cabinet (z = +2.0): brushed steel housing, rain visor, mini LED header & leaflet tray
    batch.addBox(0.10, 1.12, 0.92, darkSteelMat, -0.22, platH + 1.48, 2.0, 0, 0, 0, true);
    batch.addBox(0.02, 1.00, 0.84, timetableMat, -0.165, platH + 1.48, 2.0, 0, Math.PI / 2, 0);
    batch.addBox(0.18, 0.04, 0.98, chromeMat, -0.19, platH + 2.06, 2.0, 0, 0, -0.12);
    // Overhead mini LED departure marquee above timetable cabinet
    batch.addBox(0.11, 0.36, 0.92, darkSteelMat, -0.22, platH + 2.28, 2.0);
    batch.addBox(0.02, 0.30, 0.84, ledMat, -0.16, platH + 2.28, 2.0, 0, Math.PI / 2, 0);
    // Pocket timetable leaflet box below main frame
    batch.addBox(0.11, 0.16, 0.34, chromeMat, -0.18, platH + 0.84, 2.24);
    batch.addBox(0.08, 0.12, 0.28, lampMat, -0.17, platH + 0.88, 2.24);

    // 5. Detailed Platform Benches, Beverage Vending Machine & Recycling Bin (small accurate colliders!)
    for (const bz of [-5.2, 5.2]) {
      // Slatted wooden platform bench facing track (-X) on east side of platform (local x = +0.72)
      batch.addBox(0.54, 0.06, 2.15, woodBenchMat, 0.72, platH + 0.44, bz, 0, 0, 0, true);
      batch.addBox(0.06, 0.44, 2.15, woodBenchMat, 0.97, platH + 0.72, bz, 0, 0, 0.12, true);
      for (const lz of [-0.88, 0, 0.88]) {
        batch.addBox(0.48, 0.44, 0.07, darkSteelMat, 0.74, platH + 0.22, bz + lz);
        batch.addBox(0.50, 0.05, 0.06, darkSteelMat, 0.74, platH + 0.64, bz + lz);
      }
      localColliders.push({
        minX: 0.42,
        maxX: 1.04,
        minY: platH,
        maxY: platH + 0.95,
        minZ: bz - 1.08,
        maxZ: bz + 1.08,
      });
    }
    // Illuminated Japanese Drink Vending Machine on North platform (x = +0.78, z = -8.2)
    batch.addBox(0.76, 1.84, 1.12, mats.toon('#f0f4f8', 'stationVendBody'), 0.82, platH + 0.92, -8.2, 0, 0, 0, true);
    batch.addBox(0.04, 1.56, 0.98, mats.vendingFront('#d63d3d'), 0.43, platH + 0.98, -8.2);
    localColliders.push({
      minX: 0.42,
      maxX: 1.22,
      minY: platH,
      maxY: platH + 1.86,
      minZ: -8.78,
      maxZ: -7.62,
    });
    // Dual Recycling & Trash Bin beside vending machine (x = +0.84, z = -6.95)
    batch.addBox(0.46, 0.78, 0.72, mats.toon('#5d7d9a'), 0.84, platH + 0.39, -6.95, 0, 0, 0, true);
    batch.addBox(0.48, 0.10, 0.74, darkSteelMat, 0.84, platH + 0.82, -6.95);
    localColliders.push({
      minX: 0.58,
      maxX: 1.10,
      minY: platH,
      maxY: platH + 0.9,
      minZ: -7.32,
      maxZ: -6.58,
    });

    // 6. North Wing: Realistic Glazed Ticket Office & Counter Booth (local x: +1.55..+4.90, z: -8.8..-2.86)
    // Solid building shell behind recessed counter alcove so clerk booth & counter glass have genuine 3D depth!
    batch.addBox(3.35, 3.35, 5.45, plasterMat, 3.22, 1.675, -6.08, 0, 0, 0, true);
    batch.addBox(3.40, 1.05, 5.50, wainscotMat, 3.22, 0.525, -6.08);
    // Side & top wall framing around south counter alcove (z = -3.36..-2.86)
    batch.addBox(1.16, 3.35, 0.52, plasterMat, 2.13, 1.675, -3.12, 0, 0, 0, true);
    batch.addBox(1.20, 1.05, 0.54, wainscotMat, 2.13, 0.525, -3.12);
    batch.addBox(0.24, 3.35, 0.52, plasterMat, 4.78, 1.675, -3.12, 0, 0, 0, true);
    batch.addBox(0.26, 1.05, 0.54, wainscotMat, 4.78, 0.525, -3.12);
    // Lower counter apron wall under teller sill (x = 2.71..4.66, y = 0..1.02)
    batch.addBox(1.96, 1.02, 0.48, wainscotMat, 3.68, 0.51, -3.10, 0, 0, 0, true);
    // Upper header lintel wall above teller glass (y = 2.24..3.35)
    batch.addBox(1.96, 1.11, 0.52, plasterMat, 3.68, 2.795, -3.12, 0, 0, 0, true);
    batch.addBox(3.85, 0.32, 6.45, canopyRoofMat, 3.22, 3.48, -5.85, 0, 0, -0.08, true);

    // Warm Lit Clerk Interior Booth Details inside Alcove (z = -3.35..-2.96)
    batch.addBox(1.88, 1.24, 0.06, mats.toon('#f3ead6', 'ticketBoothInnerWall'), 3.68, 1.64, -3.34);
    batch.addBox(1.88, 0.06, 0.32, woodBenchMat, 3.68, 0.99, -3.16);
    // Clerk POS ticket terminal + CRT monitor + desk pass-rack + warm brass task lamp
    batch.addBox(0.34, 0.28, 0.24, darkSteelMat, 3.18, 1.16, -3.16);
    batch.addBox(0.30, 0.22, 0.03, mats.toon('#5ab0e6', 'ticketMonitorGlow'), 3.18, 1.18, -3.03);
    batch.addBox(0.24, 0.16, 0.18, chromeMat, 3.55, 1.10, -3.14);
    batch.addCylinder(0.025, 0.025, 0.26, 8, chromeMat, 4.24, 1.15, -3.15);
    batch.addCylinder(0.08, 0.12, 0.09, 10, lampMat, 4.24, 1.30, -3.12);
    // Interior booth fluorescent strip tucked behind upper header
    batch.addBox(1.65, 0.05, 0.10, lampMat, 3.68, 2.20, -3.12);

    // Teller Countertop Sill, Stainless Coin Tray, Framed Glass Windows & Circular Talk Grilles (z = -2.86..-2.78)
    batch.addBox(1.98, 0.075, 0.42, woodBenchMat, 3.68, 1.02, -2.92, 0, 0, 0, true);
    batch.addBox(1.98, 0.02, 0.43, darkSteelMat, 3.68, 0.975, -2.92);
    // Brushed stainless coin pass-through tray centered on sill
    batch.addBox(0.36, 0.02, 0.22, chromeMat, 3.68, 1.065, -2.84);
    // Dual sliding glass panes leaving open 12cm pass-through gap above sill (y = 1.16..2.22)
    batch.addBox(0.92, 1.04, 0.04, glassMat, 3.20, 1.70, -2.90);
    batch.addBox(0.92, 1.04, 0.04, glassMat, 4.16, 1.70, -2.90);
    // Brushed steel mullions & center frame post
    for (const mx of [2.72, 3.68, 4.65]) {
      batch.addBox(0.045, 1.18, 0.07, darkSteelMat, mx, 1.65, -2.90);
    }
    batch.addBox(1.96, 0.045, 0.07, darkSteelMat, 3.68, 2.22, -2.90);
    // Two circular chrome speaker / talk grilles mounted on glass
    for (const gx of [3.20, 4.16]) {
      batch.addCylinder(0.085, 0.085, 0.055, 14, chromeMat, gx, 1.56, -2.89, Math.PI / 2, 0, 0);
      batch.addCylinder(0.062, 0.062, 0.062, 12, darkSteelMat, gx, 1.56, -2.89, Math.PI / 2, 0, 0);
    }

    // Illuminated Ticket Office Fascia Signboard above Counter (`きっぷうりば · TICKETS`)
    batch.addBox(2.95, 0.44, 0.09, mats.signboard('きっぷうりば · TICKETS & INFO', '#1b3858', '#ffffff', '#f0c83b'), 3.22, 2.58, -2.84, 0, 0, 0, true);
    batch.addBox(3.04, 0.05, 0.22, darkSteelMat, 3.22, 2.82, -2.80);

    // Automated IC Card / Ticket Vending Kiosk + Framed Route & Fare Map on Left Bay (x = 2.13)
    batch.addBox(1.06, 0.56, 0.06, darkSteelMat, 2.13, 2.18, -2.84);
    batch.addBox(0.98, 0.48, 0.07, fareChartMat, 2.13, 2.18, -2.83);
    // IC Ticket Machine casing & touchscreen
    batch.addBox(0.76, 1.56, 0.24, mats.toon('#2e5c8a', 'stationTicketVending'), 2.13, 0.78, -2.84, 0, 0, 0, true);
    batch.addBox(0.68, 0.20, 0.25, mats.signboard('IC · きっぷ', '#183754', '#ffffff', '#38c468'), 2.13, 1.44, -2.83);
    batch.addBox(0.42, 0.32, 0.03, mats.toon('#63b8ec', 'ticketVendingScreen'), 2.04, 1.08, -2.71);
    batch.addBox(0.16, 0.14, 0.03, mats.toon('#2d8659', 'icReaderPad'), 2.36, 0.94, -2.71);
    batch.addBox(0.54, 0.12, 0.08, chromeMat, 2.13, 0.66, -2.70);

    // Street-facing office window on East facade (x = +4.91)
    batch.addBox(0.10, 1.35, 2.4, glassMat, 4.91, 1.85, -5.85);
    batch.addBox(0.18, 0.10, 2.6, woodBenchMat, 4.92, 1.15, -5.85);
    localColliders.push({
      minX: 1.52,
      maxX: 4.94,
      minY: 0,
      maxY: 3.6,
      minZ: -8.85,
      maxZ: -2.74,
    });

    // 7. Center Walk-Through Concourse Canopy, Overhead LED Departure Display & Kaisatsu Gates (z: -2.72..+2.85)
    // Elevated entrance portico roof overhead (y = 3.55..4.10) + Station Signboard facing plaza!
    batch.addBox(3.85, 0.28, 6.2, canopyRoofMat, 3.28, 3.72, 0, 0, 0, -0.06, true);
    batch.addBox(0.16, 0.86, 4.4, mats.signboard('月見台駅  TSUKIMIDAI STA.', '#2d5c8e', '#ffffff', '#f0c83b'), 5.15, 3.32, 0, 0, Math.PI / 2, 0, true);
    // Dual-Sided Overhead Concourse LED Departure Signboard above walkway (y = 2.94 — well above player height!)
    batch.addBox(1.88, 0.60, 0.14, darkSteelMat, 3.35, 2.94, -0.95, 0, 0, 0, true);
    batch.addBox(1.78, 0.52, 0.02, ledMat, 3.35, 2.94, -0.875);
    batch.addBox(1.78, 0.52, 0.02, ledMat, 3.35, 2.94, -1.025, 0, Math.PI, 0);
    batch.addCylinder(0.018, 0.018, 0.44, 6, chromeMat, 2.72, 3.46, -0.95);
    batch.addCylinder(0.018, 0.018, 0.44, 6, chromeMat, 3.98, 3.46, -0.95);
    // Two slim portico corner pillars at z = +-2.85 (x = +4.95)
    for (const pz of [-2.82, 2.82]) {
      batch.addBox(0.24, 3.58, 0.24, darkSteelMat, 4.95, 1.79, pz, 0, 0, 0, true);
      localColliders.push({ minX: 4.82, maxX: 5.08, minY: 0, maxY: 3.6, minZ: pz - 0.14, maxZ: pz + 0.14 });
    }
    // 3 Brushed-Stainless Kaisatsu Ticket Gate Posts at x = +4.05, z = -1.95, 0.0, +1.95
    // Leaves TWO wide 1.55m walk-through aisles (z: -1.75..-0.20 and z: +0.20..+1.75) — ZERO hidden wall!
    for (const gz of [-1.95, 0.0, 1.95]) {
      batch.addBox(1.18, 0.92, 0.28, chromeMat, 4.05, 0.46, gz, 0, 0, 0, true);
      batch.addBox(1.20, 0.06, 0.30, darkSteelMat, 4.05, 0.95, gz);
      batch.addBox(0.06, 0.14, 0.16, gateGreenMat, 4.66, 0.82, gz);
      localColliders.push({
        minX: 3.46,
        maxX: 4.64,
        minY: 0,
        maxY: 1.0,
        minZ: gz - 0.14,
        maxZ: gz + 0.14,
      });
    }

    // 8. South Wing: Open Covered Waiting Bench, Freestanding Schedule Kiosk & Notice Board (local x: +1.6..+4.8, z: +3.0..+6.8)
    batch.addBox(3.4, 0.22, 4.1, canopyRoofMat, 3.25, 3.42, 4.85, 0, 0, -0.08, true);
    batch.addBox(0.18, 3.35, 0.18, darkSteelMat, 4.85, 1.675, 6.65, 0, 0, 0, true);
    batch.addBox(0.18, 3.35, 0.18, darkSteelMat, 1.72, 1.675, 6.65, 0, 0, 0, true);
    // Town notice board & waiting bench against south pillar line (leaves walk path completely open!)
    batch.addBox(2.4, 1.25, 0.12, mats.signboard('TSUKIMIDAI TOWN MAP', '#f7f2e4', '#38485a', '#6ea26a'), 3.28, 1.68, 6.65, 0, 0, 0, true);
    batch.addBox(2.15, 0.06, 0.48, woodBenchMat, 3.28, 0.44, 6.18, 0, 0, 0, true);
    for (const bx of [2.42, 3.28, 4.14]) {
      batch.addBox(0.07, 0.44, 0.44, darkSteelMat, bx, 0.22, 6.18);
    }
    localColliders.push({ minX: 1.62, maxX: 4.94, minY: 0, maxY: 2.5, minZ: 5.92, maxZ: 6.78 });

    // Freestanding Illuminated Schedule & Fare Kiosk (x = +2.15, z = +3.55 — south of ramp, clear of walkways!)
    for (const kz of [3.08, 4.02]) {
      batch.addCylinder(0.038, 0.038, 2.25, 8, chromeMat, 2.15, 1.125, kz);
      batch.addBox(0.14, 0.06, 0.14, darkSteelMat, 2.15, 0.03, kz);
    }
    batch.addBox(0.14, 1.06, 0.90, darkSteelMat, 2.15, 1.56, 3.55, 0, 0, 0, true);
    batch.addBox(0.02, 0.96, 0.82, timetableMat, 2.075, 1.56, 3.55, 0, -Math.PI / 2, 0);
    batch.addBox(0.02, 0.96, 0.82, fareChartMat, 2.225, 1.56, 3.55, 0, Math.PI / 2, 0);
    batch.addBox(0.52, 0.10, 1.22, darkSteelMat, 2.15, 2.24, 3.55, 0, 0, 0, true);
    batch.addBox(0.36, 0.04, 1.04, lampMat, 2.15, 2.18, 3.55);
    batch.addBox(0.24, 0.14, 0.56, chromeMat, 2.15, 0.96, 3.55);
    localColliders.push({ minX: 1.98, maxX: 2.32, minY: 0, maxY: 2.30, minZ: 3.00, maxZ: 4.10 });

    // 9. Covered Bicycle Parking Shelter (Churinjo) on East Plaza (over parked bicycles at x = -28.6, z = -24.5 & -23.0!)
    // Local coords: x: +5.35..+7.25 (world -29.15..-27.25), z: +0.35..+4.75 (world -25.15..-20.75) — open on ALL sides!
    batch.addBox(2.00, 0.08, 4.4, shelterRoofMat, 6.30, 2.38, 2.55, 0, 0, -0.10);
    batch.addBox(0.08, 0.10, 4.44, steelBlueMat, 5.34, 2.46, 2.55);
    batch.addBox(0.08, 0.10, 4.44, steelBlueMat, 7.26, 2.28, 2.55);
    // Slim roof support posts ONLY on the back edge (x = +5.42, z = +0.50, +2.55, +4.60) so bicycles & plaza are wide open!
    for (const bz of [0.50, 2.55, 4.60]) {
      batch.addCylinder(0.045, 0.045, 2.44, 8, steelBlueMat, 5.42, 1.22, bz);
      batch.addBox(1.82, 0.06, 0.06, steelBlueMat, 6.30, 2.34, bz, 0, 0, -0.10);
    }
    // Painted concrete bike pad + chrome wheel-lock bar
    batch.addBox(1.75, 0.02, 4.1, concMat, 6.30, 0.01, 2.55);
    batch.addBox(0.08, 0.14, 3.8, chromeMat, 5.62, 0.08, 2.55);

    // 10. West Track-Edge Safety Guard (prevents falling onto train tracks at local x < -3.34, ZERO obstruction on platform!)
    localColliders.push({
      minX: -3.55,
      maxX: -3.34,
      minY: 0,
      maxY: 2.2,
      minZ: -halfLen,
      maxZ: halfLen,
    });

    group.add(batch.build(mats, true, true));
  } else if (subtype === 'baseball') {
    const batch = new GeometryBatcher();
    batch.addBox(17.5, 0.08, 17.5, mats.dirtGround(PALETTE.sand, false), 0, 0.03, 4.5, 0, Math.PI / 4, 0);
    batch.addCylinder(1.3, 1.7, 0.22, 12, mats.dirtGround(PALETTE.sand, false), 0, 0.1, 4.5);
    const baseMat = mats.toon('#fafafa', 'basePlate');
    batch.addBox(0.68, 0.08, 0.68, baseMat, 0, 0.09, -6.0, 0, Math.PI / 4, 0);
    batch.addBox(0.68, 0.08, 0.68, baseMat, 10.2, 0.09, 4.2);
    batch.addBox(0.68, 0.08, 0.68, baseMat, 0, 0.09, 14.4);
    batch.addBox(0.68, 0.08, 0.68, baseMat, -10.2, 0.09, 4.2);
    batch.addBox(0.18, 0.04, 26.0, baseMat, 9.2, 0.08, 3.2, 0, Math.PI / 4, 0);
    batch.addBox(0.18, 0.04, 26.0, baseMat, -9.2, 0.08, 3.2, 0, -Math.PI / 4, 0);
    const backstopMat = mats.toon('#8a939c', 'backstop');
    for (let i = -3; i <= 3; i++) {
      batch.addCylinder(0.06, 0.06, 4.0, 6, backstopMat, i * 1.55, 2.0, -8.4 + Math.abs(i) * 0.44);
    }
    batch.addBox(9.4, 0.1, 0.1, backstopMat, 0, 3.95, -8.1);
    batch.addBox(9.4, 3.3, 0.06, mats.toonDouble('#a5b2bc'), 0, 2.0, -8.1);
    localColliders.push({ minX: -4.8, maxX: 4.8, minY: 0, maxY: 4.0, minZ: -8.5, maxZ: -7.9 });
    group.add(batch.build(mats, true, true));
  } else if (subtype === 'shop' && obj.landmark?.shopParams) {
    const sp = obj.landmark.shopParams;
    const batch = new GeometryBatcher();
    const wallMat = mats.plasterWall(sp.wallColor);
    const roofMat = mats.roofTiles(sp.roofColor);
    const sw = sp.width;
    const sd = sp.depth;
    const sh = sp.height;
    batch.addBox(sw - 0.16, sh, sd, wallMat, 0, sh * 0.5, 0, 0, 0, 0, true);
    batch.addBox(sw, 0.45, sd + 0.3, roofMat, 0, sh + 0.18, 0, -0.06, 0, 0, true);
    batch.addBox(sw - 0.25, 0.95, 0.16, mats.signboard(sp.shopName, '#faf4e6', '#3d332a', sp.awningColor), 0, sh - 0.65, -sd * 0.5 - 0.08, 0, Math.PI, 0, true);
    batch.addBox(sw - 0.3, 0.12, 1.4, mats.stripedAwning(sp.awningColor), 0, 2.8, -sd * 0.5 - 0.62, -0.28, 0, 0, true);
    batch.addBox(sw - 0.9, 2.05, 0.12, mats.windowGlass('#a3c6de'), 0, 1.3, -sd * 0.5 - 0.05);
    batch.addBox(sw * 0.55, 1.2, 0.12, mats.windowGlass('#9ec0d8'), 0, 4.35, -sd * 0.5 - 0.05);
    batch.addBox(sw * 0.5, 1.15, 0.12, mats.windowGlass('#9ec0d8'), 0, 4.35, sd * 0.5 + 0.05);
    if (sp.hasVending) {
      addVendingMachine(batch, mats, sw * 0.36, -sd * 0.5 - 0.48, Math.PI, sp.hasVending);
    }
    if (sp.hasBicycle) {
      addBicycle(batch, mats, -sw * 0.22, -sd * 0.5 - 1.2, 1.35, sp.awningColor);
    }
    if (sp.hasCrate) {
      batch.addBox(0.8, 0.5, 0.58, mats.woodSlats('#be9360'), -sw * 0.3, 0.25, -sd * 0.5 - 0.48, 0, 0.1, 0);
    }
    localColliders.push({ minX: -sw * 0.5, maxX: sw * 0.5, minY: 0, maxY: sh, minZ: -sd * 0.5, maxZ: sd * 0.5 });
    group.add(batch.build(mats, true, true));
  }

  applyObjectTransform(group, obj);
  return { group, localColliders };
}

/**
 * Computes an accurate world-space bounding box for ANY MapObject for fast
 * raycasting selection, marquee drag-box selection, and yellow selection outline.
 */
export function computeObjectWorldBox(
  obj: MapObject,
  entityGroup?: THREE.Object3D
): THREE.Box3 {
  if (entityGroup) {
    entityGroup.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(entityGroup);
    if (!b.isEmpty()) return b;
  }

  if (obj.kind === 'wall' && obj.wall) {
    const w = obj.wall;
    const pad = Math.max(0.25, w.thickness * 0.6 * obj.scaleZ);
    return new THREE.Box3(
      new THREE.Vector3(Math.min(w.x1, w.x2) - pad, obj.y, Math.min(w.z1, w.z2) - pad),
      new THREE.Vector3(Math.max(w.x1, w.x2) + pad, obj.y + w.height * obj.scaleY, Math.max(w.z1, w.z2) + pad)
    );
  }

  if (obj.kind === 'tree' && obj.tree) {
    const s = obj.tree.baseScale;
    const sx = s * obj.scaleX;
    const sy = s * obj.scaleY;
    const sz = s * obj.scaleZ;
    if (obj.tree.subtype === 'bush') {
      return new THREE.Box3(
        new THREE.Vector3(obj.x - 0.8 * sx, obj.y, obj.z - 0.8 * sz),
        new THREE.Vector3(obj.x + 0.8 * sx, obj.y + 1.0 * sy, obj.z + 0.8 * sz)
      );
    }
    if (obj.tree.subtype.startsWith('flower')) {
      return new THREE.Box3(
        new THREE.Vector3(obj.x - 0.45 * sx, obj.y, obj.z - 0.45 * sz),
        new THREE.Vector3(obj.x + 0.45 * sx, obj.y + 0.6 * sy, obj.z + 0.45 * sz)
      );
    }
    const r = 1.65 * Math.max(sx, sz);
    const h = obj.tree.subtype === 'pine' || obj.tree.subtype === 'cone' ? 4.6 * sy : 4.2 * sy;
    return new THREE.Box3(
      new THREE.Vector3(obj.x - r, obj.y, obj.z - r),
      new THREE.Vector3(obj.x + r, obj.y + h, obj.z + r)
    );
  }

  if (obj.kind === 'pole') {
    return new THREE.Box3(
      new THREE.Vector3(obj.x - 0.65 * obj.scaleX, obj.y, obj.z - 0.65 * obj.scaleZ),
      new THREE.Vector3(obj.x + 0.65 * obj.scaleX, obj.y + 8.6 * obj.scaleY, obj.z + 0.65 * obj.scaleZ)
    );
  }

  if (obj.kind === 'road' && obj.road) {
    const isX = obj.road.axis === 'x';
    const hw = (isX ? obj.road.length * obj.scaleX : obj.road.width * obj.scaleX) * 0.5;
    const hd = (isX ? obj.road.width * obj.scaleZ : obj.road.length * obj.scaleZ) * 0.5;
    return new THREE.Box3(
      new THREE.Vector3(obj.x - hw, obj.y, obj.z - hd),
      new THREE.Vector3(obj.x + hw, obj.y + 0.3, obj.z + hd)
    );
  }

  if (obj.kind === 'prop' && obj.prop) {
    const st = obj.prop.subtype;
    let hx = 0.7;
    let hy = 1.5;
    let hz = 0.7;
    if (st === 'car_sedan') { hx = 2.1; hy = 1.5; hz = 2.1; }
    else if (st === 'car_kei') { hx = 1.7; hy = 1.6; hz = 1.7; }
    else if (st === 'vending_red' || st === 'vending_blue') { hx = 0.6; hy = 1.9; hz = 0.6; }
    else if (st === 'pipes') { hx = 1.3; hy = 2.3; hz = 1.3; }
    else if (st === 'planks') { hx = 1.4; hy = 0.65; hz = 0.6; }
    else if (st === 'lamp') { hx = 0.5; hy = 4.3; hz = 0.8; }
    else if (st === 'sign') { hx = 0.4; hy = 2.4; hz = 0.4; }
    else if (st === 'bench') { hx = 1.0; hy = 1.0; hz = 0.5; }
    return new THREE.Box3(
      new THREE.Vector3(obj.x - hx * obj.scaleX, obj.y, obj.z - hz * obj.scaleZ),
      new THREE.Vector3(obj.x + hx * obj.scaleX, obj.y + hy * obj.scaleY, obj.z + hz * obj.scaleZ)
    );
  }

  return new THREE.Box3(
    new THREE.Vector3(obj.x - 1, obj.y, obj.z - 1),
    new THREE.Vector3(obj.x + 1, obj.y + 2, obj.z + 1)
  );
}

/**
 * Extracts live minimap geometry (buildings, walls, roads) from the active layout
 * so every map edit updates the minimap instantaneously!
 */
export function buildMinimapLiveData(objects: MapObject[], version: number): MinimapLiveData {
  const buildings: MinimapLiveData['buildings'] = [];
  const walls: MinimapLiveData['walls'] = [];
  const roads: MinimapLiveData['roads'] = [];

  for (const obj of objects) {
    if (obj.kind === 'house' && obj.house) {
      const cosR = Math.abs(Math.cos(obj.rotY));
      const sinR = Math.abs(Math.sin(obj.rotY));
      const bw = obj.house.width * obj.scaleX;
      const bd = obj.house.depth * obj.scaleZ;
      buildings.push({
        id: obj.id,
        x: obj.x,
        z: obj.z,
        w: bw * cosR + bd * sinR,
        d: bw * sinR + bd * cosR,
        color: obj.house.roofColor,
        kind: 'house',
      });
    } else if (obj.kind === 'landmark' && obj.landmark) {
      const st = obj.landmark.subtype;
      if (st === 'shop' && obj.landmark.shopParams) {
        const sp = obj.landmark.shopParams;
        buildings.push({
          id: obj.id,
          x: obj.x,
          z: obj.z,
          w: sp.width * obj.scaleX,
          d: sp.depth * obj.scaleZ,
          color: sp.roofColor,
          kind: 'shop',
        });
      } else if (st === 'nobita') {
        buildings.push({ id: obj.id, x: obj.x, z: obj.z, w: LANDMARKS.nobita.width * obj.scaleX, d: LANDMARKS.nobita.depth * obj.scaleZ, color: PALETTE.nobitaRoof, kind: 'landmark' });
      } else if (st === 'kaminari') {
        buildings.push({ id: obj.id, x: obj.x, z: obj.z, w: LANDMARKS.kaminari.width * obj.scaleX, d: LANDMARKS.kaminari.depth * obj.scaleZ, color: PALETTE.kaminariRoof, kind: 'landmark' });
      } else if (st === 'shizuka') {
        buildings.push({ id: obj.id, x: obj.x, z: obj.z, w: LANDMARKS.shizuka.width * obj.scaleX, d: LANDMARKS.shizuka.depth * obj.scaleZ, color: PALETTE.shizukaRoof, kind: 'landmark' });
      } else if (st === 'shizukaNeighborDark') {
        buildings.push({ id: obj.id, x: obj.x, z: obj.z, w: LANDMARKS.shizukaNeighborDark.width * obj.scaleX, d: LANDMARKS.shizukaNeighborDark.depth * obj.scaleZ, color: '#5c626b', kind: 'house' });
      } else if (st === 'suneo') {
        buildings.push({ id: obj.id, x: obj.x, z: obj.z, w: LANDMARKS.suneo.width * obj.scaleX, d: LANDMARKS.suneo.depth * obj.scaleZ, color: PALETTE.suneoRoof, kind: 'landmark' });
      } else if (st === 'gian') {
        buildings.push({ id: obj.id, x: obj.x, z: obj.z, w: LANDMARKS.gian.width * obj.scaleX, d: LANDMARKS.gian.depth * obj.scaleZ, color: PALETTE.gianRoof, kind: 'landmark' });
      } else if (st === 'dekisugi') {
        buildings.push({ id: obj.id, x: obj.x, z: obj.z, w: LANDMARKS.dekisugi.width * obj.scaleX, d: LANDMARKS.dekisugi.depth * obj.scaleZ, color: PALETTE.dekisugiRoof, kind: 'landmark' });
      } else if (st === 'school') {
        buildings.push({ id: obj.id, x: obj.x, z: obj.z, w: LANDMARKS.school.compoundW * obj.scaleX, d: LANDMARKS.school.compoundD * obj.scaleZ, color: '#e0c58f', kind: 'landmark' });
      } else if (st === 'station') {
        buildings.push({ id: obj.id, x: obj.x, z: obj.z, w: 6.5 * obj.scaleX, d: LANDMARKS.railway.platformLen * obj.scaleZ, color: PALETTE.stationCanopy, kind: 'landmark' });
      } else if (st === 'emptyLot') {
        buildings.push({ id: obj.id, x: obj.x, z: obj.z, w: LANDMARKS.emptyLot.innerW * obj.scaleX, d: LANDMARKS.emptyLot.innerD * obj.scaleZ, color: PALETTE.dirt, kind: 'landmark' });
      }
    } else if (obj.kind === 'wall' && obj.wall) {
      walls.push({
        id: obj.id,
        x1: obj.wall.x1,
        z1: obj.wall.z1,
        x2: obj.wall.x2,
        z2: obj.wall.z2,
        style: obj.wall.wallStyle,
      });
    } else if (obj.kind === 'road' && obj.road) {
      const isX = obj.road.axis === 'x';
      roads.push({
        id: obj.id,
        x: obj.x,
        z: obj.z,
        w: isX ? obj.road.length * obj.scaleX : obj.road.width * obj.scaleX,
        d: isX ? obj.road.width * obj.scaleZ : obj.road.length * obj.scaleZ,
      });
    }
  }

  return { buildings, walls, roads, version };
}

export { SHOP_AWNING_COLORS };
