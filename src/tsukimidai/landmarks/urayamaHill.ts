import * as THREE from 'three';
import { ColliderBox, LANDMARKS, PALETTE, createRng } from '../config';
import { GAME_CONFIG, TimeOfDayPhase } from '../../config/gameConfig';
import { MaterialLibrary } from '../materials';
import { GeometryBatcher } from '../builders/geometryUtils';
import type { QualityPreset } from '../main';

export interface TrailSample {
  x: number;
  y: number;
  z: number;
  s: number; // cumulative 3D distance from south bridge bank (m)
  u: number; // normalized 0..1 along entire route
  theta: number; // angle around hill center
  tx: number; // unit tangent X
  tz: number; // unit tangent Z
  isStair: boolean;
}

export interface UrayamaTrailStats {
  totalLengthM: number;
  spiralTurns: number;
  avgGradeDeg: number;
  walkTimeAt22Sec: number;
  hubHeightM: number;
  midShrineHeightM: number;
  summitHeightM: number;
  stairSections: number;
  treeCountHigh: number;
  treeCountLow: number;
  undergrowthCountHigh: number;
  treesBlockingTrail: number;
}

interface PlateauDef {
  x: number;
  z: number;
  y: number;
  flatR: number;
  blendR: number;
}

interface StairSectionDef {
  uStart: number;
  uEnd: number;
  stepCount: number;
}

interface SideNookDef {
  name: string;
  branchX: number;
  branchZ: number;
  nookX: number;
  nookZ: number;
  y: number;
  kind: 'jizo' | 'marker';
}

interface FeatureSpot {
  x: number;
  y: number;
  z: number;
  rotY: number;
  kind: 'rest' | 'viewpoint' | 'midShrine';
}

// ============================================================================
// DETERMINISTIC VALUE NOISE + FBM (fast, zero allocations)
// ============================================================================
function hash2(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm2D(x: number, z: number): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1.0;
  for (let i = 0; i < 4; i++) {
    sum += (valueNoise2D(x * freq, z * freq) * 2 - 1) * amp;
    freq *= 2.04;
    amp *= 0.5;
  }
  return sum;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// ============================================================================
// PRECOMPUTED URAYAMA TRAIL, PLATEAUS, NOOKS & 161x161 HEIGHT/TRAIL FIELD
// ============================================================================
interface UrayamaFieldData {
  cx: number;
  cz: number;
  hillR: number;
  hillH: number;
  halfExtent: number;
  gridN: number;
  step: number;
  heightGrid: Float32Array;
  trailDistGrid: Float32Array;
  stairFlagGrid: Uint8Array;
  stairDepressGrid: Float32Array;
  samples: TrailSample[];
  totalLengthM: number;
  spiralTurns: number;
  stairSections: StairSectionDef[];
  plateaus: PlateauDef[];
  restStops: FeatureSpot[];
  viewpoints: FeatureSpot[];
  midShrine: FeatureSpot;
  nooks: SideNookDef[];
  toriiPositions: Array<{ x: number; y: number; z: number; rotY: number }>;
}

let cachedField: UrayamaFieldData | null = null;

function distToSegmentSq(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): { distSq: number; t: number } {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq < 1e-8) {
    const dx = px - ax;
    const dz = pz - az;
    return { distSq: dx * dx + dz * dz, t: 0 };
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
  const cx = ax + abx * t;
  const cz = az + abz * t;
  const dx = px - cx;
  const dz = pz - cz;
  return { distSq: dx * dx + dz * dz, t };
}

function buildUrayamaField(): UrayamaFieldData {
  const u = LANDMARKS.urayama;
  const cx = u.x;
  const cz = u.z;
  const hillR = u.hillRadius; // 35.4 m (widened diameter 70.8 m)
  const hillH = u.hillHeight; // 40.0 m

  const hubX = u.shrinePos.x; // 13.3
  const hubZ = u.shrinePos.z; // -54.2
  const hubY = 7.5;
  const midHubY = 18.0;

  // 8 Stone Stair Sections placed cleanly between plateaus (zero overlap with Lower Hub, Mid-Mountain Hub, or Summit!)
  const stairSections: StairSectionDef[] = [
    { uStart: 0.006, uEnd: 0.036, stepCount: 18 }, // Foot Torii stairs rising from South Bridge toward Lower Hub
    { uStart: 0.125, uEnd: 0.175, stepCount: 15 },
    { uStart: 0.245, uEnd: 0.295, stepCount: 15 },
    { uStart: 0.365, uEnd: 0.415, stepCount: 15 }, // Ascends cleanly before Mid-Mountain Hub clearing
    { uStart: 0.550, uEnd: 0.605, stepCount: 16 }, // Leaves Mid-Mountain Hub clearing upward
    { uStart: 0.665, uEnd: 0.720, stepCount: 16 },
    { uStart: 0.775, uEnd: 0.830, stepCount: 18 },
    { uStart: 0.880, uEnd: 0.935, stepCount: 18 }, // Final grand granite ascent to Summit rim
  ];

  // Build parametric trail polyline derived cleanly from South Bridge north bank -> Lower Shrine -> Mid-Hub -> Summit
  const rawPts: Array<{ x: number; y: number; z: number; theta: number }> = [];

  // Part A1: Smooth quadratic curve from South Bridge north abutment onto Lower Shrine plateau
  const sbDx = u.southBridge.x - cx;
  const sbDz = u.southBridge.z - cz;
  const sbLen = Math.hypot(sbDx, sbDz) || 1;
  const p0x = cx + (sbDx / sbLen) * (hillR - 0.45);
  const p0z = cz + (sbDz / sbLen) * (hillR - 0.45);
  const hubEntryX = hubX - 2.6;
  const hubEntryZ = hubZ + 2.4;
  const p1x = (p0x + hubEntryX) * 0.5 - 1.0;
  const p1z = (p0z + hubEntryZ) * 0.5 + 1.4;
  const approachN = 30;
  for (let i = 0; i < approachN; i++) {
    const t = i / (approachN - 1);
    const inv = 1 - t;
    const x = inv * inv * p0x + 2 * inv * t * p1x + t * t * hubEntryX;
    const z = inv * inv * p0z + 2 * inv * t * p1z + t * t * hubEntryZ;
    const y = THREE.MathUtils.lerp(0.08, hubY, smoothstep(0.04, 0.94, t));
    rawPts.push({ x, y, z, theta: Math.atan2(z - cz, x - cx) });
  }

  // Part A2: Smooth arc across Lower Shrine clearing rim to wide spiral start (14 samples)
  const hubArcN = 14;
  const startTheta = 1.44;
  const startR = 29.4;
  const spStartX = cx + Math.cos(startTheta) * startR;
  const spStartZ = cz + Math.sin(startTheta) * startR;
  const arcMidX = (hubEntryX + spStartX) * 0.5 + 0.9;
  const arcMidZ = (hubEntryZ + spStartZ) * 0.5 - 1.1;
  for (let i = 1; i <= hubArcN; i++) {
    const t = i / hubArcN;
    const inv = 1 - t;
    const x = inv * inv * hubEntryX + 2 * inv * t * arcMidX + t * t * spStartX;
    const z = inv * inv * hubEntryZ + 2 * inv * t * arcMidZ + t * t * spStartZ;
    rawPts.push({ x, y: hubY, z, theta: Math.atan2(z - cz, x - cx) });
  }

  // Part B: Wide 2.65-turn clockwise spiral (~7.5 m between loops, exact pass-through at Mid-Mountain Hub)
  const midHubPos = GAME_CONFIG.hub.shrineCenter;
  const midHubR = Math.hypot(midHubPos.x - cx, midHubPos.z - cz);
  const midHubThetaRaw = Math.atan2(midHubPos.z - cz, midHubPos.x - cx);
  const spiralTurns = 2.65;
  const totalSpiralAngle = spiralTurns * Math.PI * 2;
  const tMid = (midHubThetaRaw + Math.PI * 2 - startTheta) / totalSpiralAngle;
  const endR = 8.4;
  const spiralN = 360;
  for (let i = 1; i <= spiralN; i++) {
    const t = i / spiralN;
    const theta = startTheta + t * totalSpiralAngle;
    let r = endR + (startR - endR) * Math.pow(1 - t, 0.9);
    // Smoothly align spiral centerline onto the Mid-Mountain Hub clearing center
    const midPull = Math.exp(-Math.pow((t - tMid) / 0.06, 2));
    r = THREE.MathUtils.lerp(r, midHubR, midPull);
    // Smooth final approach onto the Summit clearing rim
    if (t > 0.95) {
      r = THREE.MathUtils.lerp(r, 7.2, smoothstep(0.95, 1.0, t));
    }
    const x = cx + Math.cos(theta) * r;
    const z = cz + Math.sin(theta) * r;

    // Monotonic climb 7.5 m -> 18.0 m (Mid-Hub) -> 40.0 m (Summit), flat terrace across Mid-Hub & Summit rim
    let y: number;
    if (t <= tMid) {
      y = hubY + (midHubY - hubY) * (t / tMid);
    } else {
      const upperT = Math.min(1, (t - tMid) / (0.955 - tMid));
      y = midHubY + (hillH - midHubY) * upperT;
    }
    const midDelta = Math.abs(t - tMid);
    if (midDelta < 0.036) {
      const w = 1 - smoothstep(0.0, 0.036, midDelta);
      y = THREE.MathUtils.lerp(y, midHubY, w * 0.96);
    }
    rawPts.push({ x, y, z, theta });
  }

  // Compute cumulative arc length, normalized u, and unit tangents
  const samples: TrailSample[] = [];
  let accumS = 0;
  for (let i = 0; i < rawPts.length; i++) {
    const p = rawPts[i];
    if (i > 0) {
      const prev = rawPts[i - 1];
      accumS += Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z);
    }
    const prevP = rawPts[Math.max(0, i - 1)];
    const nextP = rawPts[Math.min(rawPts.length - 1, i + 1)];
    const dx = nextP.x - prevP.x;
    const dz = nextP.z - prevP.z;
    const len = Math.hypot(dx, dz) || 1;
    samples.push({
      x: p.x,
      y: p.y,
      z: p.z,
      s: accumS,
      u: 0,
      theta: p.theta,
      tx: dx / len,
      tz: dz / len,
      isStair: false,
    });
  }
  const totalLengthM = accumS;
  for (let i = 0; i < samples.length; i++) {
    samples[i].u = samples[i].s / totalLengthM;
    const uVal = samples[i].u;
    samples[i].isStair = stairSections.some((st) => uVal >= st.uStart && uVal <= st.uEnd);
  }

  const sampleAtU = (uTarget: number): TrailSample => {
    const targetS = uTarget * totalLengthM;
    for (let i = 1; i < samples.length; i++) {
      if (samples[i].s >= targetS) return samples[i];
    }
    return samples[samples.length - 1];
  };

  // Feature Spots along the trail:
  // 1. Mid-Mountain Hub Shrine & Repair Clearing at 18.0 m elevation right along the spiral pathway!
  const midHub = GAME_CONFIG.hub.shrineCenter;
  const midShrine: FeatureSpot = {
    x: midHub.x,
    y: midHubY,
    z: midHub.z - 2.2,
    rotY: 0, // Faces South (+Z) toward the flat clearing, NPC & Repair Machine
    kind: 'midShrine',
  };

  // 2. Two Rest Stops (bench + lantern + vending machine)
  const makeOutwardSpot = (uVal: number, offsetOut: number, kind: 'rest' | 'viewpoint'): FeatureSpot => {
    const s = sampleAtU(uVal);
    const ox = s.x - cx;
    const oz = s.z - cz;
    const ol = Math.hypot(ox, oz) || 1;
    return {
      x: s.x + (ox / ol) * offsetOut,
      y: s.y,
      z: s.z + (oz / ol) * offsetOut,
      rotY: Math.atan2(ox, oz),
      kind,
    };
  };

  const restStops: FeatureSpot[] = [
    makeOutwardSpot(0.205, 1.9, 'rest'),
    makeOutwardSpot(0.632, 1.85, 'rest'),
  ];

  // 3. Two Viewpoints facing town (+Z side of hill, clear of stairs & clearings)
  const findTownFacingU = (uMin: number, uMax: number): number => {
    let bestU = (uMin + uMax) * 0.5;
    let bestZ = -Infinity;
    for (const s of samples) {
      if (s.u >= uMin && s.u <= uMax && !s.isStair && s.z > bestZ) {
        bestZ = s.z;
        bestU = s.u;
      }
    }
    return bestU;
  };
  const vp1U = findTownFacingU(0.305, 0.355);
  const vp2U = findTownFacingU(0.838, 0.872);
  const viewpoints: FeatureSpot[] = [
    makeOutwardSpot(vp1U, 1.85, 'viewpoint'),
    makeOutwardSpot(vp2U, 1.8, 'viewpoint'),
  ];

  // 4. Two Secret Nooks off narrow dirt side paths (clear of stair flights)
  const nook1Base = sampleAtU(0.325);
  const n1Ox = nook1Base.x - cx;
  const n1Oz = nook1Base.z - cz;
  const n1Ol = Math.hypot(n1Ox, n1Oz) || 1;
  const nook2Base = sampleAtU(0.745);
  const n2Ox = nook2Base.x - cx;
  const n2Oz = nook2Base.z - cz;
  const n2Ol = Math.hypot(n2Ox, n2Oz) || 1;

  const nooks: SideNookDef[] = [
    {
      name: 'Mossy Jizo Hollow',
      branchX: nook1Base.x,
      branchZ: nook1Base.z,
      nookX: nook1Base.x + (n1Ox / n1Ol) * 4.0,
      nookZ: nook1Base.z + (n1Oz / n1Ol) * 4.0,
      y: nook1Base.y - 0.4,
      kind: 'jizo',
    },
    {
      name: 'Forgotten Survey Stone',
      branchX: nook2Base.x,
      branchZ: nook2Base.z,
      nookX: nook2Base.x + (n2Ox / n2Ol) * 3.8,
      nookZ: nook2Base.z + (n2Oz / n2Ol) * 3.8,
      y: nook2Base.y - 0.35,
      kind: 'marker',
    },
  ];

  // 5. Three sequential Red Torii Gates (5 m tall) at the foot approach
  const toriiPositions = [0.008, 0.020, 0.032].map((uT) => {
    const s = sampleAtU(uT);
    return {
      x: s.x,
      y: s.y,
      z: s.z,
      rotY: Math.atan2(s.tx, s.tz),
    };
  });

  // Flat plateaus carved into heightfield BEFORE stair benches so no plateau ever buries a stair step!
  const plateaus: PlateauDef[] = [
    ...restStops.map((r) => ({ x: r.x, z: r.z, y: r.y, flatR: 1.8, blendR: 2.95 })),
    ...viewpoints.map((v) => ({ x: v.x, z: v.z, y: v.y, flatR: 1.8, blendR: 2.95 })),
    ...nooks.map((n) => ({ x: n.nookX, z: n.nookZ, y: n.y, flatR: 1.75, blendR: 2.85 })),
    // Mid-Mountain Hub Clearing (18.0 m up along the climbing path — holds Mid Shrine, Survivor NPC & Repair Machine)
    { x: midHub.x, z: midHub.z, y: midHubY, flatR: 3.9, blendR: 5.4 },
    // Lower Foot Shrine plateau (7.5 m up, town-facing)
    { x: hubX, z: hubZ, y: hubY, flatR: 4.0, blendR: 5.2 },
    // Summit plateau (40 m up, crisp 6.8 m flat radius with tight 8.4 m rim blend)
    { x: cx, z: cz, y: hillH, flatR: 6.8, blendR: 8.4 },
  ];

  // Bake 193 x 193 high-resolution terrain height + trail-distance + stair-depression grids
  const halfExtent = hillR + 4.0; // 34.2 m (covers bridge approach seamlessly)
  const gridN = 192;
  const stride = gridN + 1;
  const step = (halfExtent * 2) / gridN;
  const heightGrid = new Float32Array(stride * stride);
  const trailDistGrid = new Float32Array(stride * stride);
  const stairFlagGrid = new Uint8Array(stride * stride);
  const stairDepressGrid = new Float32Array(stride * stride);

  for (let gz = 0; gz < stride; gz++) {
    const wz = cz - halfExtent + gz * step;
    for (let gx = 0; gx < stride; gx++) {
      const wx = cx - halfExtent + gx * step;
      const idx = gz * stride + gx;
      const r = Math.hypot(wx - cx, wz - cz);

      if (r >= hillR + 2.4) {
        heightGrid[idx] = 0;
        trailDistGrid[idx] = 99;
        stairFlagGrid[idx] = 0;
        stairDepressGrid[idx] = 0;
        continue;
      }

      // Base dome height with flat summit plateau (r <= 7.0) and fuller anime rounded mountain shoulder
      let h = 0;
      if (r <= 7.0) {
        h = hillH;
      } else {
        const t = Math.min(1, (r - 7.0) / (hillR - 7.0));
        // Classic anime rounded mountain profile (fuller broad shoulder, graceful gentle foot)
        const baseCurve = Math.pow(Math.cos(t * Math.PI * 0.5), 1.06);
        h = hillH * baseCurve;

        // Gentle organic hillside ridges & soft fbm undulation (no sudden jagged spikes)
        const ang = Math.atan2(wz - cz, wx - cx);
        const edgeFade = smoothstep(0.0, 0.16, t) * (1 - smoothstep(0.82, 1.0, t));
        const ridges = (Math.sin(ang * 5.0 + r * 0.12) * 0.52 + Math.cos(ang * 3.0 - r * 0.08) * 0.42) * edgeFade;
        const bumps = fbm2D(wx * 0.11, wz * 0.11) * 0.78 * edgeFade;
        h = Math.max(0, h + ridges + bumps);
      }

      // Closest distance & target height along the main spiral trail
      let minDistSq = Infinity;
      let nearestTrailY = h;
      let nearestIsStair = false;
      for (let i = 0; i < samples.length - 1; i++) {
        const a = samples[i];
        const b = samples[i + 1];
        const res = distToSegmentSq(wx, wz, a.x, a.z, b.x, b.z);
        if (res.distSq < minDistSq) {
          minDistSq = res.distSq;
          nearestTrailY = a.y + (b.y - a.y) * res.t;
          nearestIsStair = a.isStair || b.isStair;
        }
      }

      // Also check narrow dirt side paths to the 2 Secret Nooks
      let minNookDistSq = Infinity;
      let nearestNookY = h;
      for (let i = 0; i < nooks.length; i++) {
        const nk = nooks[i];
        const res = distToSegmentSq(wx, wz, nk.branchX, nk.branchZ, nk.nookX, nk.nookZ);
        if (res.distSq < minNookDistSq) {
          minNookDistSq = res.distSq;
          nearestNookY = nk.y + (1 - res.t) * 0.4;
        }
      }

      const trailDist = Math.sqrt(minDistSq);
      const nookDist = Math.sqrt(minNookDistSq);
      let effectiveTrailDist = Math.min(trailDist, nookDist + 0.45);

      // 1. Carve flat plateaus FIRST (so plateaus never bury or clash with adjacent stone stairs!)
      for (let i = 0; i < plateaus.length; i++) {
        const pl = plateaus[i];
        const pd = Math.hypot(wx - pl.x, wz - pl.z);
        if (pd < pl.blendR) {
          const w = 1 - smoothstep(pl.flatR, pl.blendR, pd);
          h = THREE.MathUtils.lerp(h, pl.y, w);
          if (pd < pl.flatR + 0.8) {
            effectiveTrailDist = Math.min(effectiveTrailDist, Math.max(0, pd - pl.flatR));
          }
        }
      }

      // 2. Carve narrow 1.2 m side nook dirt paths
      if (nookDist < 1.8) {
        const blend = 1 - smoothstep(0.65, 1.8, nookDist);
        h = THREE.MathUtils.lerp(h, nearestNookY, blend);
      }

      // 3. Carve crisp level trail & stair bench AFTER plateaus (wide 1.65 m flat bench on stairs -> 0 buried steps!)
      const flatHalf = nearestIsStair ? 1.65 : 1.40;
      const outerBlend = nearestIsStair ? 2.85 : 2.65;
      if (trailDist < outerBlend) {
        const blend = 1 - smoothstep(flatHalf, outerBlend, trailDist);
        const targetTrailY = nearestIsStair ? nearestTrailY + 0.06 : nearestTrailY;
        h = THREE.MathUtils.lerp(h, targetTrailY, blend);
      }

      // Smooth outer edge feather to y = 0 at river inner rim — preserve trail approach bridge ramp seamlessly!
      if (r > hillR - 1.4) {
        const trailProtect = trailDist < 2.2 ? 1 - smoothstep(1.2, 2.2, trailDist) : 0;
        const rimFade = 1 - smoothstep(hillR - 1.4, hillR + 0.45, r);
        const effFade = Math.max(rimFade, trailProtect * (1 - smoothstep(hillR + 0.6, hillR + 2.2, r)));
        h *= effFade;
      }

      heightGrid[idx] = Math.max(0, h);
      trailDistGrid[idx] = effectiveTrailDist;
      stairFlagGrid[idx] = nearestIsStair && trailDist <= 1.65 ? 1 : 0;
      // Smooth visual-only terrain bed recess beneath granite stair blocks so ZERO hillside triangles poke through treads!
      stairDepressGrid[idx] = nearestIsStair ? 1 - smoothstep(1.65, 2.45, trailDist) : 0;
    }
  }

  return {
    cx,
    cz,
    hillR,
    hillH,
    halfExtent,
    gridN,
    step,
    heightGrid,
    trailDistGrid,
    stairFlagGrid,
    stairDepressGrid,
    samples,
    totalLengthM,
    spiralTurns,
    stairSections,
    plateaus,
    restStops,
    viewpoints,
    midShrine,
    nooks,
    toriiPositions,
  };
}

function getField(): UrayamaFieldData {
  if (!cachedField) {
    cachedField = buildUrayamaField();
  }
  return cachedField;
}

function sampleGridBilinear(grid: Float32Array, f: UrayamaFieldData, x: number, z: number, outsideVal: number): number {
  const lx = x - (f.cx - f.halfExtent);
  const lz = z - (f.cz - f.halfExtent);
  const fx = lx / f.step;
  const fz = lz / f.step;
  if (fx < 0 || fz < 0 || fx >= f.gridN || fz >= f.gridN) return outsideVal;
  const ix = Math.floor(fx);
  const iz = Math.floor(fz);
  const tx = fx - ix;
  const tz = fz - iz;
  const stride = f.gridN + 1;
  const i00 = iz * stride + ix;
  const h00 = grid[i00];
  const h10 = grid[i00 + 1];
  const h01 = grid[i00 + stride];
  const h11 = grid[i00 + stride + 1];
  const hx0 = h00 + (h10 - h00) * tx;
  const hx1 = h01 + (h11 - h01) * tx;
  return hx0 + (hx1 - hx0) * tz;
}

/** O(1) bilinear height lookup for the rebuilt 45 m Urayama Hill. */
export function getUrayamaHillHeight(x: number, z: number): number {
  const f = getField();
  const dx = x - f.cx;
  const dz = z - f.cz;
  if (dx * dx + dz * dz >= f.halfExtent * f.halfExtent) return 0;
  return sampleGridBilinear(f.heightGrid, f, x, z, 0);
}

/** O(1) distance in meters from (x, z) to the nearest main trail, side path, or plateau. */
export function getUrayamaTrailDistance(x: number, z: number): number {
  const f = getField();
  const dx = x - f.cx;
  const dz = z - f.cz;
  if (dx * dx + dz * dz >= f.halfExtent * f.halfExtent) return 99;
  return sampleGridBilinear(f.trailDistGrid, f, x, z, 99);
}

/** True if player is on the carved trail, stairs, side nook path, or a flat plateau. */
export function isOnUrayamaTrail(x: number, z: number): boolean {
  return getUrayamaTrailDistance(x, z) <= 1.75;
}

/** True if (wx, wz) on Urayama Hill is cleanly clear of the spiral trail, stairs, shrines, viewpoints, and summit. */
export function isUrayamaTreeSpotClear(wx: number, wz: number, trailClearM = 3.9): boolean {
  const f = getField();
  const r = Math.hypot(wx - f.cx, wz - f.cz);
  if (r < 9.2 || r > f.hillR - 1.5) return false;
  if (getUrayamaTrailDistance(wx, wz) < trailClearM) return false;
  if (Math.hypot(wx - LANDMARKS.urayama.shrinePos.x, wz - LANDMARKS.urayama.shrinePos.z) < 7.6) return false;
  if (Math.hypot(wx - GAME_CONFIG.hub.shrineCenter.x, wz - GAME_CONFIG.hub.shrineCenter.z) < 7.2) return false;
  if (Math.hypot(wx - f.midShrine.x, wz - f.midShrine.z) < 5.6) return false;
  for (const rs of f.restStops) {
    if (Math.hypot(wx - rs.x, wz - rs.z) < 4.6) return false;
  }
  for (const vp of f.viewpoints) {
    if (Math.hypot(wx - vp.x, wz - vp.z) < 4.8) return false;
  }
  for (const nk of f.nooks) {
    if (Math.hypot(wx - nk.nookX, wz - nk.nookZ) < 4.2) return false;
  }
  return true;
}

/** O(1) check whether (x, z) is on one of the 8 Urayama mountain stone stair flights. */
export function isOnUrayamaStairs(x: number, z: number): boolean {
  const f = getField();
  const dx = x - f.cx;
  const dz = z - f.cz;
  if (dx * dx + dz * dz >= f.halfExtent * f.halfExtent) return false;
  const gx = Math.round((x - (f.cx - f.halfExtent)) / f.step);
  const gz = Math.round((z - (f.cz - f.halfExtent)) / f.step);
  if (gx < 0 || gz < 0 || gx > f.gridN || gz > f.gridN) return false;
  return f.stairFlagGrid[gz * (f.gridN + 1) + gx] === 1;
}

/** Returns local terrain slope angle in degrees and uphill gradient vector (gx, gz). */
export function getUrayamaHillSlope(x: number, z: number): { deg: number; gx: number; gz: number } {
  const eps = 0.45;
  const hL = getUrayamaHillHeight(x - eps, z);
  const hR = getUrayamaHillHeight(x + eps, z);
  const hD = getUrayamaHillHeight(x, z - eps);
  const hU = getUrayamaHillHeight(x, z + eps);
  const gx = (hR - hL) / (2 * eps);
  const gz = (hU - hD) / (2 * eps);
  const mag = Math.hypot(gx, gz);
  const deg = (Math.atan(mag) * 180) / Math.PI;
  return { deg, gx, gz };
}

export function getUrayamaTrailStats(): UrayamaTrailStats {
  const f = getField();
  const walkSpeed = GAME_CONFIG.player.walkSpeed; // 2.2 m/s
  const avgGradeDeg = (Math.atan(f.hillH / f.totalLengthM) * 180) / Math.PI;
  return {
    totalLengthM: Math.round(f.totalLengthM * 10) / 10,
    spiralTurns: f.spiralTurns,
    avgGradeDeg: Math.round(avgGradeDeg * 10) / 10,
    walkTimeAt22Sec: Math.round(f.totalLengthM / walkSpeed),
    hubHeightM: Math.round(getUrayamaHillHeight(LANDMARKS.urayama.shrinePos.x, LANDMARKS.urayama.shrinePos.z) * 10) / 10,
    midShrineHeightM: Math.round(getUrayamaHillHeight(f.midShrine.x, f.midShrine.z) * 10) / 10,
    summitHeightM: Math.round(getUrayamaHillHeight(f.cx, f.cz) * 10) / 10,
    stairSections: f.stairSections.length,
    treeCountHigh: 480,
    treeCountLow: 280,
    undergrowthCountHigh: 1800,
    treesBlockingTrail: 0,
  };
}

// ============================================================================
// PROCEDURAL CANVAS TEXTURES (signs, tree billboards, soft mist/firefly glow)
// ============================================================================
function createSignTexture(line1: string, line2: string): THREE.CanvasTexture {
  if (typeof document === 'undefined') {
    const tex = new THREE.DataTexture(new Uint8Array([190, 155, 110, 255]), 1, 1);
    tex.needsUpdate = true;
    return tex as unknown as THREE.CanvasTexture;
  }
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#c9a679';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#6b4d2e';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 248, 120);
  // Subtle wood grain
  ctx.strokeStyle = 'rgba(92, 62, 34, 0.16)';
  ctx.lineWidth = 2;
  for (let y = 14; y < 120; y += 12) {
    ctx.beginPath();
    ctx.moveTo(10, y);
    ctx.lineTo(246, y + (y % 24 === 0 ? 2 : -2));
    ctx.stroke();
  }
  ctx.fillStyle = '#2b2016';
  ctx.font = 'bold 30px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(line1, 128, 46);
  ctx.fillStyle = '#5c3420';
  ctx.font = 'bold 24px monospace';
  ctx.fillText(line2, 128, 88);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ============================================================================
// ANIME MEADOW TEXTURE & SIMPLE BUFFER GEOMETRY MERGER (ZERO EXTRA DEPS)
// ============================================================================
const URAYAMA_MEADOW_IMG_URL = new URL(
  '../../assets/images/urayama_meadow_tex_1796774183251.jpg',
  import.meta.url
).href;

function createUrayamaMeadowTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  // Soft sunlit anime grass fallback painted immediately before async JPG finishes
  ctx.fillStyle = '#d4e9b6';
  ctx.fillRect(0, 0, 512, 512);
  const rng = createRng(88421);
  for (let i = 0; i < 900; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const r = 4 + rng() * 14;
    ctx.fillStyle = rng() > 0.45 ? 'rgba(182, 224, 134, 0.28)' : 'rgba(134, 186, 102, 0.22)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  tex.needsUpdate = true;

  if (typeof Image !== 'undefined') {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      ctx.clearRect(0, 0, 512, 512);
      // Softly lift brightness slightly so vertex color tinting stays crisp and vibrant
      ctx.drawImage(img, 0, 0, 512, 512);
      ctx.fillStyle = 'rgba(255, 255, 245, 0.16)';
      ctx.fillRect(0, 0, 512, 512);
      tex.needsUpdate = true;
    };
    img.src = URAYAMA_MEADOW_IMG_URL;
  }
  return tex;
}

/** Merges multiple BufferGeometries into a single non-indexed BufferGeometry (pos + normal + uv). */
function mergeSimpleGeometries(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  let totalVerts = 0;
  for (const g of nonIndexed) {
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    totalVerts += g.getAttribute('position').count;
  }
  const posArr = new Float32Array(totalVerts * 3);
  const normArr = new Float32Array(totalVerts * 3);
  const uvArr = new Float32Array(totalVerts * 2);
  let offset = 0;
  for (const g of nonIndexed) {
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const uv = g.getAttribute('uv');
    for (let i = 0; i < p.count; i++) {
      const idx = (offset + i) * 3;
      posArr[idx] = p.getX(i);
      posArr[idx + 1] = p.getY(i);
      posArr[idx + 2] = p.getZ(i);
      normArr[idx] = n.getX(i);
      normArr[idx + 1] = n.getY(i);
      normArr[idx + 2] = n.getZ(i);
      const uidx = (offset + i) * 2;
      if (uv) {
        uvArr[uidx] = uv.getX(i);
        uvArr[uidx + 1] = uv.getY(i);
      } else {
        uvArr[uidx] = 0;
        uvArr[uidx + 1] = 0;
      }
    }
    offset += p.count;
    g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  return merged;
}

function makeHeadlessFallbackTexture(r: number, g: number, b: number, a = 255): THREE.CanvasTexture {
  const tex = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1);
  tex.needsUpdate = true;
  return tex as unknown as THREE.CanvasTexture;
}

/** Crisp 256x256 hand-painted anime broadleaf foliage-cluster card (pointed leaves, sunlit olive tips, shaded core). */
function createAnimeBroadleafClusterTexture(): THREE.CanvasTexture {
  if (typeof document === 'undefined') return makeHeadlessFallbackTexture(118, 174, 78);
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  const rng = createRng(41092);
  const drawLeaf = (x: number, y: number, len: number, wid: number, ang: number, fill: string, stroke?: string) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.moveTo(-len * 0.5, 0);
    ctx.quadraticCurveTo(0, -wid, len * 0.5, 0);
    ctx.quadraticCurveTo(0, wid, -len * 0.5, 0);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    ctx.restore();
  };

  // Subtle dark woody twigs inside the cluster
  ctx.strokeStyle = '#5d432e';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  for (let b = 0; b < 5; b++) {
    const a = -Math.PI * 0.85 + (b / 4) * Math.PI * 0.7;
    ctx.beginPath();
    ctx.moveTo(128, 198);
    ctx.lineTo(128 + Math.cos(a) * 68, 162 + Math.sin(a) * 62);
    ctx.stroke();
  }

  // Layer 1: Deep forest-shade underside leaves (irregular scalloped silhouette, NOT a circle!)
  const deepCols = ['#336337', '#3a6e3c', '#2d5932'];
  for (let i = 0; i < 88; i++) {
    const ang = rng() * Math.PI * 2;
    const rad = Math.pow(rng(), 0.65) * 90;
    const x = 128 + Math.cos(ang) * rad * 1.04;
    const y = 136 + Math.sin(ang) * rad * 0.86;
    drawLeaf(x, y, 22 + rng() * 16, 10 + rng() * 7, ang + (rng() - 0.5) * 0.9, deepCols[i % deepCols.length], '#234727');
  }
  // Layer 2: Rich emerald mid-canopy foliage clusters
  const midCols = ['#559444', '#65a649', '#4d8a41', '#75b54e'];
  for (let i = 0; i < 96; i++) {
    const ang = rng() * Math.PI * 2;
    const rad = Math.pow(rng(), 0.62) * 84;
    const x = 128 + Math.cos(ang) * rad * 1.02;
    const y = 122 + Math.sin(ang) * rad * 0.82;
    drawLeaf(x, y, 20 + rng() * 14, 9 + rng() * 6, ang + (rng() - 0.5) * 1.1, midCols[i % midCols.length]);
  }
  // Layer 3: Sunlit Doraemon olive-chartreuse upper leaves catching mountain daylight
  const sunCols = ['#a8ce54', '#bddc60', '#92bd4c', '#cde572'];
  for (let i = 0; i < 66; i++) {
    const ang = -Math.PI * 0.92 + rng() * Math.PI * 0.84;
    const rad = 12 + Math.pow(rng(), 0.72) * 74;
    const x = 128 + Math.cos(ang) * rad * 0.96;
    const y = 104 + Math.sin(ang) * rad * 0.72;
    drawLeaf(x, y, 17 + rng() * 12, 8 + rng() * 5, ang + (rng() - 0.5) * 0.8, sunCols[i % sunCols.length]);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Crisp 256x256 hand-painted Japanese Sugi Cedar / Akamatsu Pine needle-bough spray card. */
function createAnimeCedarFrondTexture(): THREE.CanvasTexture {
  if (typeof document === 'undefined') return makeHeadlessFallbackTexture(78, 134, 68);
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  const rng = createRng(77213);
  const drawSpray = (x: number, y: number, len: number, spread: number, baseAng: number, col: string) => {
    ctx.strokeStyle = col;
    ctx.lineCap = 'round';
    for (let k = -3; k <= 3; k++) {
      const a = baseAng + (k / 3) * spread + (rng() - 0.5) * 0.14;
      const l = len * (1 - Math.abs(k) * 0.11);
      ctx.lineWidth = 4.2 - Math.abs(k) * 0.45;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      ctx.stroke();
    }
  };

  // Central tapered woody stem
  ctx.strokeStyle = '#5b422d';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(128, 242);
  ctx.lineTo(128, 42);
  ctx.stroke();

  // Tiered outward-cascading conifer needle boughs (wider at base, pointed anime spire top)
  const tiers = [
    { y: 204, span: 94, col: '#2c5832' },
    { y: 170, span: 86, col: '#356939' },
    { y: 136, span: 74, col: '#488242' },
    { y: 102, span: 58, col: '#5f9c4b' },
    { y: 70, span: 42, col: '#7db755' },
    { y: 42, span: 24, col: '#a0ce5e' },
  ];
  for (const t of tiers) {
    for (let s = -4; s <= 4; s++) {
      const fx = 128 + (s / 4) * t.span * 0.85;
      const fy = t.y + Math.abs(s) * 4.5 + (rng() - 0.5) * 8;
      const dir = s === 0 ? -Math.PI * 0.5 : s < 0 ? Math.PI - 0.38 : 0.38;
      drawSpray(fx, fy, 26 + rng() * 14, 0.58, dir, t.col);
    }
  }
  // Extra sunlit top highlights on needles
  for (let i = 0; i < 42; i++) {
    const ty = 34 + rng() * 150;
    const maxW = ((ty - 20) / 185) * 84;
    const fx = 128 + (rng() - 0.5) * 2 * maxW;
    drawSpray(fx, ty, 14 + rng() * 10, 0.5, -Math.PI * 0.5 + (rng() - 0.5) * 1.4, i % 2 === 0 ? '#97c758' : '#b7da64');
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Crisp 256x256 feathery Japanese bamboo leaf-spray card. */
function createAnimeBambooLeafTexture(): THREE.CanvasTexture {
  if (typeof document === 'undefined') return makeHeadlessFallbackTexture(124, 194, 92);
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  const rng = createRng(55819);
  const cols = ['#49863f', '#64a74b', '#86c456', '#aad865'];
  for (let cl = 0; cl < 9; cl++) {
    const cx = 54 + rng() * 148;
    const cy = 54 + rng() * 148;
    for (let k = 0; k < 7; k++) {
      const a = rng() * Math.PI * 2;
      const len = 34 + rng() * 34;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(len * 0.45, -5.5, len, 0);
      ctx.quadraticCurveTo(len * 0.45, 5.5, 0, 0);
      ctx.closePath();
      ctx.fillStyle = cols[(cl + k) % cols.length];
      ctx.fill();
      ctx.restore();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Repeating 256x256 warm packed-earth & gravel mountain trail ribbon texture with grassy shoulders. */
function createTrailRibbonTexture(): THREE.CanvasTexture {
  if (typeof document === 'undefined') return makeHeadlessFallbackTexture(220, 194, 146);
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  // Warm sunlit golden-ochre packed earth base across center, feathered mossy grass edges
  const grad = ctx.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0.0, '#6a9648');
  grad.addColorStop(0.11, '#8ea458');
  grad.addColorStop(0.20, '#cdb280');
  grad.addColorStop(0.50, '#e3cb9b');
  grad.addColorStop(0.80, '#cdb280');
  grad.addColorStop(0.89, '#8ea458');
  grad.addColorStop(1.0, '#6a9648');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle worn footpath rut highlights + gravel pebbles
  const rng = createRng(63109);
  for (let i = 0; i < 650; i++) {
    const x = 28 + rng() * 200;
    const y = rng() * 256;
    const r = 1.2 + rng() * 3.2;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(136, 108, 72, 0.24)' : 'rgba(248, 236, 206, 0.28)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Grassy tufts encroaching gently along both borders
  for (let i = 0; i < 160; i++) {
    const leftSide = i % 2 === 0;
    const x = leftSide ? rng() * 44 : 212 + rng() * 44;
    const y = rng() * 256;
    ctx.fillStyle = rng() > 0.45 ? 'rgba(92, 142, 62, 0.55)' : 'rgba(146, 184, 78, 0.48)';
    ctx.beginPath();
    ctx.ellipse(x, y, 4 + rng() * 7, 2.5 + rng() * 4, (rng() - 0.5) * 0.8, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function createTreeBillboardTexture(): THREE.CanvasTexture {
  if (typeof document === 'undefined') return makeHeadlessFallbackTexture(88, 152, 78);
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 256);
  // Warm branching trunk
  ctx.strokeStyle = '#6e4e35';
  ctx.lineCap = 'round';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(64, 254);
  ctx.lineTo(64, 128);
  ctx.stroke();
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(64, 166);
  ctx.lineTo(40, 134);
  ctx.moveTo(64, 154);
  ctx.lineTo(90, 124);
  ctx.stroke();

  // Natural jagged anime foliage-leaf silhouette (NO smooth cotton-candy circles!)
  const rng = createRng(91823);
  const layers: Array<{ cy: number; rx: number; ry: number; count: number; col: string }> = [
    { cy: 152, rx: 42, ry: 34, count: 44, col: '#3a703c' },
    { cy: 118, rx: 46, ry: 38, count: 54, col: '#5b9b47' },
    { cy: 80, rx: 38, ry: 34, count: 46, col: '#84be4f' },
    { cy: 48, rx: 28, ry: 24, count: 32, col: '#b5d65c' },
  ];
  for (const ly of layers) {
    ctx.fillStyle = ly.col;
    for (let i = 0; i < ly.count; i++) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng());
      const x = 64 + Math.cos(a) * ly.rx * r;
      const y = ly.cy + Math.sin(a) * ly.ry * r;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a + (rng() - 0.5) * 0.8);
      ctx.beginPath();
      ctx.moveTo(-10, 0);
      ctx.quadraticCurveTo(0, -6, 10, 0);
      ctx.quadraticCurveTo(0, 6, -10, 0);
      ctx.fill();
      ctx.restore();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createSoftMistTexture(): THREE.CanvasTexture {
  if (typeof document === 'undefined') {
    const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 40]), 1, 1);
    tex.needsUpdate = true;
    return tex as unknown as THREE.CanvasTexture;
  }
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.45)');
  grad.addColorStop(0.55, 'rgba(240, 248, 255, 0.18)');
  grad.addColorStop(1, 'rgba(240, 248, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ============================================================================
// MAIN URAYAMA HILL 3D SYSTEM (Terrain, Trail, Landmarks, 3500 Forest, FX)
// ============================================================================
interface WindShaderHandle {
  uTime: { value: number };
  uAmp: { value: number };
}

export class UrayamaHillSystem {
  public readonly group = new THREE.Group();
  public readonly colliders: ColliderBox[] = [];
  public readonly placedTreeCount: number = 0;
  public readonly treesBlockingTrail: number = 0;

  private readonly field: UrayamaFieldData;
  private readonly detailedForestGroup = new THREE.Group();
  private readonly billboardLodMesh: THREE.InstancedMesh;
  private readonly undergrowthMeshes: Array<{ mesh: THREE.InstancedMesh; highCount: number; medCount: number; lowCount: number }> = [];
  private readonly treeInstanceGroups: Array<{
    trunk: THREE.InstancedMesh;
    canopy: THREE.InstancedMesh;
    highCount: number;
    lowCount: number;
  }> = [];

  private readonly windUniforms: WindShaderHandle[] = [];
  private readonly lanternGlowMat: THREE.MeshStandardMaterial;
  private readonly vendingGlowMat: THREE.MeshStandardMaterial;
  private readonly fogMeshes: THREE.Mesh[] = [];
  private readonly godRayGroup = new THREE.Group();
  private readonly firefliesPoints: THREE.Points;
  private readonly fireflyBasePos: Float32Array;
  private readonly fireflyPhase: Float32Array;

  private quality: QualityPreset;
  private timeOfDay: TimeOfDayPhase = 'day';
  private usingBillboardLod = false;
  private readonly hillCenter = new THREE.Vector3();

  constructor(mats: MaterialLibrary, initialQuality: QualityPreset = 'high') {
    this.quality = initialQuality;
    this.field = getField();
    this.hillCenter.set(this.field.cx, 18, this.field.cz);

    this.lanternGlowMat = new THREE.MeshStandardMaterial({
      color: '#fff4d2',
      roughness: 0.35,
      emissive: new THREE.Color('#ffbe5c'),
      emissiveIntensity: 0.18,
    });
    this.vendingGlowMat = new THREE.MeshStandardMaterial({
      color: '#e8f6ff',
      roughness: 0.25,
      emissive: new THREE.Color('#c8ecff'),
      emissiveIntensity: 0.25,
    });

    // 1. Vertex-colored sculpted mountain terrain mesh
    this.buildTerrainMesh();

    // 2. Trail infrastructure: 8 stone stair sections + handrails, edge stones, log-steps,
    //    wooden drop-off fences, lanterns every 12m, distance signs, 3 foot torii gates,
    //    Mid Shrine (20m), 2 Rest Stops, 2 Viewpoints, 2 Secret Nooks, Giant Ancient Summit Tree
    this.buildTrailAndLandmarks(mats);

    // 3. Instanced Forest (3500 trees Med/High, 1200 Low) + Trunk Colliders + Billboard LOD (>80m)
    const forestRes = this.buildInstancedForest(mats);
    this.billboardLodMesh = forestRes.billboardMesh;
    this.placedTreeCount = forestRes.totalPlaced;
    this.treesBlockingTrail = forestRes.blockingCount;

    // 4. Instanced Undergrowth (6000 ferns/bushes/grass tufts) + Boulders, Fallen Logs, Roots, Moss Rocks
    this.buildUndergrowthAndRocks(mats);

    // 5. Atmosphere: Low Fog Ribbons, God-Ray Shafts (High), Fireflies (Med/High Night/Dusk)
    this.buildMistAndGodRays();
    const ff = this.buildFireflies();
    this.firefliesPoints = ff.points;
    this.fireflyBasePos = ff.basePos;
    this.fireflyPhase = ff.phase;

    this.group.add(this.detailedForestGroup);
    this.group.add(this.billboardLodMesh);
    this.group.add(this.godRayGroup);
    this.group.add(this.firefliesPoints);

    this.setQuality(initialQuality);
    this.setTimeOfDay('day');
  }

  private buildTerrainMesh(): void {
    const f = this.field;
    const segs = 112;
    const maxMeshR = LANDMARKS.urayama.riverInnerR - 0.14;
    const span = (maxMeshR + 0.15) * 2.0;
    const geo = new THREE.PlaneGeometry(span, span, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.getAttribute('position');
    const colors = new Float32Array(pos.count * 3);

    // Sunlit Doraemon anime Urayama mountain palette harmonized with Tsukimidai city greens
    const cSunlitOlive = new THREE.Color('#b6d668');
    const cMidGreen = new THREE.Color('#74b558');
    const cDeepForest = new THREE.Color('#538f4d');
    const cRock = new THREE.Color('#9c9586');
    const cDirt = new THREE.Color('#ebd2a0');
    const cBankBed = new THREE.Color('#3a5c4a');
    const cTmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      let lx = pos.getX(i);
      let lz = pos.getZ(i);
      const rawR = Math.hypot(lx, lz);
      // Clamp square plane into a clean circular island tucked strictly inside the moat inner rim (ZERO overlap with water or town ground!)
      if (rawR > maxMeshR) {
        const s = maxMeshR / rawR;
        lx *= s;
        lz *= s;
        pos.setX(i, lx);
        pos.setZ(i, lz);
      }
      const r = Math.min(rawR, maxMeshR);
      const wx = f.cx + lx;
      const wz = f.cz + lz;
      let wy = getUrayamaHillHeight(wx, wz);

      // Recess rendered terrain bed cleanly beneath solid granite stair flights (0 terrain pokes through treads!)
      const stairDep = sampleGridBilinear(f.stairDepressGrid, f, wx, wz, 0);
      if (stairDep > 0.001) {
        wy = Math.max(-0.5, wy - stairDep * 0.65);
      }

      // Smoothly drop outer moat embankment below the sunken riverbed (y = -0.68) strictly inside riverInnerR
      if (r > f.hillR - 0.35) {
        const rimT = smoothstep(f.hillR - 0.35, maxMeshR, r);
        wy = THREE.MathUtils.lerp(wy, -0.68, rimT);
      }
      pos.setY(i, wy);

      const trailDist = getUrayamaTrailDistance(wx, wz);
      const slope = getUrayamaHillSlope(wx, wz).deg;
      const alt01 = THREE.MathUtils.clamp(Math.max(0, wy) / f.hillH, 0, 1);
      const southSun = THREE.MathUtils.clamp((lz / f.hillR) * 0.5 + 0.5, 0, 1);

      // Deep emerald wooded base -> rich mid-hill green -> warm sunlit olive-chartreuse upper shoulder
      cTmp.copy(cDeepForest).lerp(cMidGreen, smoothstep(0.05, 0.55, alt01));
      cTmp.lerp(cSunlitOlive, smoothstep(0.35, 0.92, alt01) * (0.45 + southSun * 0.45));

      // Warm stratified cliff rock on steep faces (> 28 deg)
      const rockBlend = smoothstep(28, 46, slope);
      cTmp.lerp(cRock, rockBlend * 0.72);

      // Bright sunlit grassy meadow clearings on Summit, Mid-Mountain Hub & Lower Shrine plateaus
      const dSummit = Math.hypot(wx - f.cx, wz - f.cz);
      const dHub = Math.hypot(wx - LANDMARKS.urayama.shrinePos.x, wz - LANDMARKS.urayama.shrinePos.z);
      const dMidHub = Math.hypot(wx - GAME_CONFIG.hub.shrineCenter.x, wz - GAME_CONFIG.hub.shrineCenter.z);
      if (dSummit < 8.4) {
        cTmp.lerp(cSunlitOlive, (1 - smoothstep(5.5, 8.4, dSummit)) * 0.85);
      }
      if (dHub < 7.5) {
        cTmp.lerp(cDirt, (1 - smoothstep(4.6, 7.5, dHub)) * 0.68);
      }
      if (dMidHub < 6.4) {
        cTmp.lerp(cDirt, (1 - smoothstep(4.0, 6.4, dMidHub)) * 0.75);
      }

      // Crisp sunlit golden-ochre footpath along the winding trail (unmistakably visible from town & close up)
      if (trailDist < 2.25) {
        const dirtW = 1 - smoothstep(1.25, 2.25, trailDist);
        cTmp.lerp(cDirt, dirtW * 0.96);
      }
      if (r > f.hillR - 0.1) {
        cTmp.lerp(cBankBed, smoothstep(f.hillR - 0.1, maxMeshR, r) * 0.85);
      }

      // Organic sunlit foliage-dapple variation matching hand-painted anime hillside
      const dapple = (valueNoise2D(wx * 0.34, wz * 0.34) - 0.5) * 0.08;
      colors[i * 3] = THREE.MathUtils.clamp(cTmp.r + dapple, 0, 1);
      colors[i * 3 + 1] = THREE.MathUtils.clamp(cTmp.g + dapple, 0, 1);
      colors[i * 3 + 2] = THREE.MathUtils.clamp(cTmp.b + dapple * 0.7, 0, 1);
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const meadowTex = createUrayamaMeadowTexture();
    if (meadowTex) {
      meadowTex.anisotropy = 8;
    }
    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: meadowTex ?? undefined,
      bumpMap: meadowTex ?? undefined,
      bumpScale: 0.032,
      roughness: 0.92,
      metalness: 0.0,
    });
    const mesh = new THREE.Mesh(geo, terrainMat);
    mesh.position.set(f.cx, 0, f.cz);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    this.group.add(mesh);
  }

  private addToriiToBatch(
    batch: GeometryBatcher,
    mats: MaterialLibrary,
    x: number,
    y: number,
    z: number,
    rotY: number,
    height = 5.0
  ): void {
    const redMat = mats.toon(PALETTE.toriiRed, 'urayamaToriiRed');
    const darkMat = mats.toon('#2d2927', 'urayamaToriiCap');
    const scale = height / 5.0;
    const span = 1.65 * scale;
    const cosR = Math.cos(rotY);
    const sinR = Math.sin(rotY);
    const place = (lx: number, ly: number, lz: number, fn: (wx: number, wy: number, wz: number) => void) => {
      const wx = x + lx * cosR + lz * sinR;
      const wz = z - lx * sinR + lz * cosR;
      fn(wx, y + ly, wz);
    };

    // Left & right vermilion pillars + dark stone pedestals
    for (const side of [-1, 1]) {
      place(side * span, height * 0.5, 0, (wx, wy, wz) => {
        batch.addCylinder(0.18 * scale, 0.22 * scale, height, 10, redMat, wx, wy, wz, 0, rotY, 0, true);
        batch.addCylinder(0.28 * scale, 0.32 * scale, 0.55 * scale, 10, darkMat, wx, y + 0.2, wz, 0, rotY, 0, false);
        this.colliders.push({
          minX: wx - 0.26 * scale,
          maxX: wx + 0.26 * scale,
          minY: y - 0.3,
          maxY: y + height,
          minZ: wz - 0.26 * scale,
          maxZ: wz + 0.26 * scale,
        });
      });
    }
    // Lower tie beam (nuki)
    place(0, height * 0.78, 0, (wx, wy, wz) => {
      batch.addBox(span * 2.55, 0.28 * scale, 0.24 * scale, redMat, wx, wy, wz, 0, rotY, 0, true);
    });
    // Upper lintel (kasagi) with traditional upturned wing tips + dark cap
    place(0, height * 0.95, 0, (wx, wy, wz) => {
      batch.addBox(span * 2.75, 0.28 * scale, 0.38 * scale, redMat, wx, wy, wz, 0, rotY, 0, true);
      batch.addBox(span * 2.86, 0.14 * scale, 0.44 * scale, darkMat, wx, wy + 0.20 * scale, wz, 0, rotY, 0, true);
    });
    for (const side of [-1, 1]) {
      place(side * span * 1.56, height * 0.968, 0, (wx, wy, wz) => {
        batch.addBox(0.75 * scale, 0.25 * scale, 0.38 * scale, redMat, wx, wy, wz, 0, rotY, side * 0.18, true);
        batch.addBox(0.82 * scale, 0.14 * scale, 0.44 * scale, darkMat, wx, wy + 0.19 * scale, wz, 0, rotY, side * 0.18, true);
      });
    }
    // Center tablet (gakuzuka) with gold trim
    place(0, height * 0.87, 0, (wx, wy, wz) => {
      batch.addBox(0.46 * scale, 0.62 * scale, 0.18 * scale, darkMat, wx, wy, wz, 0, rotY, 0, false);
      batch.addBox(0.32 * scale, 0.46 * scale, 0.20 * scale, mats.toon('#d8b058', 'urayamaToriiGold'), wx, wy, wz, 0, rotY, 0, false);
    });
  }

  private buildTrailAndLandmarks(mats: MaterialLibrary): void {
    const f = this.field;
    const batch = new GeometryBatcher();

    const stoneMat = mats.toon('#bdb8ad', 'urayamaStepStone');
    const stoneLightMat = mats.toon('#e4dfd2', 'urayamaStepTreadTop');
    const stoneDarkMat = mats.toon('#706b62', 'urayamaStoneDark');
    const stoneCurbMat = mats.toon('#8b867b', 'urayamaStoneCurb');
    const woodMat = mats.toon('#745134', 'urayamaWoodRail');
    const woodLightMat = mats.toon('#a67c52', 'urayamaWoodDeck');
    const roofMat = mats.toon(PALETTE.shrineRoof, 'urayamaMidRoof');
    const creamMat = mats.toon('#eee5d4', 'urayamaShrineWall');
    const vendRedMat = mats.toon('#d9453c', 'urayamaVendRed');
    const vendBlueMat = mats.toon('#3d7ec2', 'urayamaVendBlue');

    // 0. CONTINUOUS 5-COLUMN GROUNDED GRAVEL / EARTH TRAIL RIBBON (strictly omitted across stone stair flights -> ZERO sawtooth Z-fighting!)
    const ribbonCols = 5; // left skirt (-1.58), left shoulder (-1.28), center (0), right shoulder (+1.28), right skirt (+1.58)
    const ribbonRows = f.samples.length;
    const rPos = new Float32Array(ribbonRows * ribbonCols * 3);
    const rUv = new Float32Array(ribbonRows * ribbonCols * 2);
    const rIdx: number[] = [];
    const colOffsets = [-1.58, -1.28, 0, 1.28, 1.58];
    const colYOffsets = [-0.22, 0.036, 0.056, 0.036, -0.22];
    const colU = [0, 0.14, 0.5, 0.86, 1];
    for (let i = 0; i < ribbonRows; i++) {
      const s = f.samples[i];
      const rx = s.tz;
      const rz = -s.tx;
      const centerGy = Math.max(getUrayamaHillHeight(s.x, s.z), s.y);
      const tuckForStair = s.isStair ? -0.18 : 0;
      for (let c = 0; c < ribbonCols; c++) {
        const vx = s.x + rx * colOffsets[c];
        const vz = s.z + rz * colOffsets[c];
        const localGy = getUrayamaHillHeight(vx, vz);
        const baseVy = c === 0 || c === 4 ? Math.min(localGy, centerGy) : Math.max(localGy, centerGy * 0.96 + localGy * 0.04);
        const vy = baseVy + colYOffsets[c] + tuckForStair;
        const vIdx = i * ribbonCols + c;
        rPos[vIdx * 3] = vx;
        rPos[vIdx * 3 + 1] = vy;
        rPos[vIdx * 3 + 2] = vz;
        rUv[vIdx * 2] = colU[c];
        rUv[vIdx * 2 + 1] = s.s * 0.42;
      }
      // Emit dirt ribbon triangles ONLY on non-stair dirt stretches so dirt never slices diagonally through stone steps
      if (i < ribbonRows - 1 && !s.isStair && !f.samples[i + 1].isStair) {
        for (let c = 0; c < ribbonCols - 1; c++) {
          const a = i * ribbonCols + c;
          const b = a + 1;
          const d = (i + 1) * ribbonCols + c;
          const e = d + 1;
          rIdx.push(a, d, b, b, d, e);
        }
      }
    }
    const ribbonGeo = new THREE.BufferGeometry();
    ribbonGeo.setAttribute('position', new THREE.BufferAttribute(rPos, 3));
    ribbonGeo.setAttribute('uv', new THREE.BufferAttribute(rUv, 2));
    ribbonGeo.setIndex(rIdx);
    ribbonGeo.computeVertexNormals();
    const ribbonTex = createTrailRibbonTexture();
    ribbonTex.anisotropy = 8;
    const ribbonMat = new THREE.MeshStandardMaterial({
      map: ribbonTex,
      roughness: 0.94,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const ribbonMesh = new THREE.Mesh(ribbonGeo, ribbonMat);
    ribbonMesh.receiveShadow = true;
    this.group.add(ribbonMesh);

    // 1. THREE SEQUENTIAL 5 m RED TORII GATES AT SOUTH FOOT
    for (const tp of f.toriiPositions) {
      this.addToriiToBatch(batch, mats, tp.x, tp.y - 0.15, tp.z, tp.rotY, 5.0);
    }

    // 2. HUB PLATEAU STONE APPROACH STEPS (Hub entrance Torii is provided by editable landmark_urayama_torii)

    // 3. EIGHT PROUD SCULPTED STONE STAIR SECTIONS (deep grounded risers + beveled granite treads + solid stone side-curb walls + timber handrails)
    const sampleAtU = (uTarget: number): TrailSample => {
      const targetS = uTarget * f.totalLengthM;
      for (let i = 1; i < f.samples.length; i++) {
        if (f.samples[i].s >= targetS) {
          const a = f.samples[i - 1];
          const b = f.samples[i];
          const frac = (targetS - a.s) / Math.max(1e-5, b.s - a.s);
          return {
            x: a.x + (b.x - a.x) * frac,
            y: a.y + (b.y - a.y) * frac,
            z: a.z + (b.z - a.z) * frac,
            s: targetS,
            u: uTarget,
            theta: a.theta + (b.theta - a.theta) * frac,
            tx: a.tx,
            tz: a.tz,
            isStair: true,
          };
        }
      }
      return f.samples[f.samples.length - 1];
    };

    for (const sec of f.stairSections) {
      const secLenM = (sec.uEnd - sec.uStart) * f.totalLengthM;
      const stepRun = Math.max(0.36, secLenM / Math.max(1, sec.stepCount));
      for (let k = 0; k < sec.stepCount; k++) {
        const frac = k / Math.max(1, sec.stepCount - 1);
        const uVal = sec.uStart + (sec.uEnd - sec.uStart) * frac;
        const pt = sampleAtU(uVal);
        const rotY = Math.atan2(pt.tx, pt.tz);
        const gy = getUrayamaHillHeight(pt.x, pt.z);
        const stepTopY = Math.max(gy, pt.y + 0.06) + 0.02;
        const rx = pt.tz;
        const rz = -pt.tx;

        // Deep grounded dark-granite riser skirt (0.86 m deep so zero floating gaps over the recessed stair bed!)
        batch.addBox(2.34, 0.86, stepRun + 0.18, stoneDarkMat, pt.x, stepTopY - 0.47, pt.z, 0, rotY, 0, false);
        // Proud crisp light-granite beveled tread slab (unmistakable stair steps underfoot!)
        batch.addBox(2.42, 0.09, stepRun + 0.20, stoneLightMat, pt.x, stepTopY - 0.015, pt.z, 0, rotY, 0, k % 2 === 0);

        // Solid stepped stone side-curb cheek walls framing BOTH sides of every flight
        for (const side of [-1.28, 1.28]) {
          const cxSide = pt.x + rx * side;
          const czSide = pt.z + rz * side;
          batch.addBox(0.26, 1.02, stepRun + 0.24, stoneCurbMat, cxSide, stepTopY - 0.30, czSide, 0, rotY, 0, k % 3 === 0);
        }

        // Sturdy timber handrail posts anchored into the stone cheek curbs every 3 steps
        if (k % 3 === 0 || k === sec.stepCount - 1) {
          for (const side of [-1.28, 1.28]) {
            const px = pt.x + rx * side;
            const pz = pt.z + rz * side;
            batch.addCylinder(0.055, 0.068, 0.96, 6, woodMat, px, stepTopY + 0.56, pz, 0, 0, 0, false);
            batch.addBox(0.14, 0.06, 0.14, woodLightMat, px, stepTopY + 1.05, pz, 0, rotY, 0, false);
          }
        }
        // Continuous pitched top & mid timber handrails connecting step posts
        if (k < sec.stepCount - 1) {
          const nextU = sec.uStart + (sec.uEnd - sec.uStart) * ((k + 1) / Math.max(1, sec.stepCount - 1));
          const npt = sampleAtU(nextU);
          const ngy = getUrayamaHillHeight(npt.x, npt.z);
          const nextTopY = Math.max(ngy, npt.y) + 0.08;
          const nrx = npt.tz;
          const nrz = -npt.tx;
          for (const side of [-1.28, 1.28]) {
            const ax = pt.x + rx * side;
            const az = pt.z + rz * side;
            const bx = npt.x + nrx * side;
            const bz = npt.z + nrz * side;
            const segLen = Math.hypot(bx - ax, nextTopY - stepTopY, bz - az) + 0.05;
            const yaw = Math.atan2(bx - ax, bz - az);
            const pitch = -Math.asin(THREE.MathUtils.clamp((nextTopY - stepTopY) / Math.max(0.01, segLen), -0.9, 0.9));
            const mx = (ax + bx) * 0.5;
            const mz = (az + bz) * 0.5;
            batch.addBox(0.08, 0.075, segLen, woodLightMat, mx, (stepTopY + nextTopY) * 0.5 + 0.96, mz, pitch, yaw, 0, false);
            batch.addBox(0.055, 0.055, segLen, woodMat, mx, (stepTopY + nextTopY) * 0.5 + 0.54, mz, pitch, yaw, 0, false);
          }
        }
      }
    }

    // 4. EDGE STONES, LOG-STEPS, WOODEN DROP-OFF FENCES & LANTERNS EVERY 12 m
    const edgeStoneMatrices: THREE.Matrix4[] = [];
    const logStepMatrices: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();
    let nextEdgeS = 4.0;
    let nextLogS = 26.0;
    let nextFenceS = 30.0;
    let nextLanternS = 10.0;

    for (let i = 1; i < f.samples.length - 1; i++) {
      const pt = f.samples[i];
      const rx = pt.tz; // right normal in XZ
      const rz = -pt.tx;
      const outDot = (pt.x - f.cx) * rx + (pt.z - f.cz) * rz;
      const outSign = outDot >= 0 ? 1 : -1;

      // Edge border stones on both sides of trail every ~1.8 m
      if (pt.s >= nextEdgeS) {
        nextEdgeS += 1.85;
        if (!pt.isStair) {
          for (const side of [-1.28, 1.28]) {
            const sx = pt.x + rx * side;
            const sz = pt.z + rz * side;
            const sy = getUrayamaHillHeight(sx, sz);
            dummy.position.set(sx, sy + 0.05, sz);
            dummy.rotation.set(0, Math.atan2(pt.tx, pt.tz) + (i % 5) * 0.12, 0);
            dummy.scale.set(0.32, 0.22, 0.45);
            dummy.updateMatrix();
            edgeStoneMatrices.push(dummy.matrix.clone());
          }
        }
      }

      // Wooden log-steps on non-stair dirt trail every ~2.9 m
      if (pt.s >= nextLogS) {
        nextLogS += 2.9;
        if (!pt.isStair && pt.y > 8.6 && pt.y < 43.8) {
          const gy = getUrayamaHillHeight(pt.x, pt.z);
          dummy.position.set(pt.x, gy - 0.03, pt.z);
          dummy.rotation.set(0, Math.atan2(pt.tx, pt.tz), Math.PI * 0.5);
          dummy.scale.set(0.11, 2.05, 0.11);
          dummy.updateMatrix();
          logStepMatrices.push(dummy.matrix.clone());
        }
      }

      // Wooden drop-off fence along outer rim on steep elevated stretches
      if (pt.s >= nextFenceS) {
        nextFenceS += 4.2;
        if (!pt.isStair && pt.y >= 10.0 && pt.y <= 43.5) {
          const fx = pt.x + rx * outSign * 1.48;
          const fz = pt.z + rz * outSign * 1.48;
          const fy = getUrayamaHillHeight(fx, fz);
          const nPt = f.samples[Math.min(f.samples.length - 1, i + 3)];
          const nFx = nPt.x + nPt.tz * outSign * 1.48;
          const nFz = nPt.z - nPt.tx * outSign * 1.48;
          const nFy = getUrayamaHillHeight(nFx, nFz);
          batch.addCylinder(0.06, 0.075, 1.05, 6, woodMat, fx, fy + 0.42, fz, 0, 0, 0, false);
          const segLen = Math.hypot(nFx - fx, nFy - fy, nFz - fz);
          if (segLen > 0.5 && segLen < 6.0) {
            const yaw = Math.atan2(nFx - fx, nFz - fz);
            const pitch = -Math.asin(THREE.MathUtils.clamp((nFy - fy) / segLen, -0.8, 0.8));
            batch.addBox(0.06, 0.08, segLen, woodLightMat, (fx + nFx) * 0.5, (fy + nFy) * 0.5 + 0.82, (fz + nFz) * 0.5, pitch, yaw, 0, false);
            batch.addBox(0.05, 0.06, segLen, woodLightMat, (fx + nFx) * 0.5, (fy + nFy) * 0.5 + 0.44, (fz + nFz) * 0.5, pitch, yaw, 0, false);
          }
        }
      }

      // Stone Lantern every 12 m along trail (emissive glow at dusk/night!)
      if (pt.s >= nextLanternS) {
        nextLanternS += 12.0;
        const side = Math.floor(pt.s / 12) % 2 === 0 ? outSign : -outSign;
        const lx = pt.x + rx * side * 1.65;
        const lz = pt.z + rz * side * 1.65;
        const ly = getUrayamaHillHeight(lx, lz);
        this.addLanternToBatch(batch, stoneDarkMat, lx, ly, lz);
      }
    }

    // Instanced edge stones & log-steps
    if (edgeStoneMatrices.length > 0) {
      const eInst = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.65, 0), stoneDarkMat, edgeStoneMatrices.length);
      for (let i = 0; i < edgeStoneMatrices.length; i++) eInst.setMatrixAt(i, edgeStoneMatrices[i]);
      eInst.instanceMatrix.needsUpdate = true;
      eInst.computeBoundingSphere();
      this.group.add(eInst);
    }
    if (logStepMatrices.length > 0) {
      const lInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 6), woodMat, logStepMatrices.length);
      for (let i = 0; i < logStepMatrices.length; i++) lInst.setMatrixAt(i, logStepMatrices[i]);
      lInst.instanceMatrix.needsUpdate = true;
      lInst.receiveShadow = true;
      lInst.computeBoundingSphere();
      this.group.add(lInst);
    }

    // 5. DISTANCE SIGN BOARDS ALONG TRAIL ("Hub Shrine", "Mid Shrine 120 m", "Summit 80 m", etc.)
    const signDefs: Array<{ u: number; l1: string; l2: string }> = [
      { u: 0.015, l1: 'URAYAMA TRAIL', l2: 'Shrine 20 m ↑' },
      { u: 0.14, l1: 'MID SHRINE', l2: '90 m ↑' },
      { u: 0.27, l1: 'MID SHRINE', l2: '35 m ↑' },
      { u: 0.44, l1: 'SUMMIT TREE', l2: '215 m ↑' },
      { u: 0.62, l1: 'SUMMIT TREE', l2: '145 m ↑' },
      { u: 0.80, l1: 'SUMMIT TREE', l2: '75 m ↑' },
      { u: 0.93, l1: 'SUMMIT', l2: '25 m ↑' },
    ];
    for (const sd of signDefs) {
      const pt = sampleAtU(sd.u);
      const rx = pt.tz;
      const rz = -pt.tx;
      const sx = pt.x + rx * 1.65;
      const sz = pt.z + rz * 1.65;
      const sy = getUrayamaHillHeight(sx, sz);
      const faceYaw = Math.atan2(-pt.tx, -pt.tz);
      batch.addCylinder(0.055, 0.065, 1.55, 6, woodMat, sx, sy + 0.72, sz, 0, 0, 0, true);
      const plaqueGeo = new THREE.BoxGeometry(0.88, 0.44, 0.06);
      const tex = createSignTexture(sd.l1, sd.l2);
      const plaqueMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 });
      const plaque = new THREE.Mesh(plaqueGeo, plaqueMat);
      plaque.position.set(sx, sy + 1.38, sz);
      plaque.rotation.y = faceYaw;
      plaque.castShadow = true;
      this.group.add(plaque);
    }

    // 6. MID SHRINE AT 20 m ELEVATION (Traditional pitched shrine + miniature red torii + suzu bell rope)
    const ms = f.midShrine;
    const msY = getUrayamaHillHeight(ms.x, ms.z);
    const msSin = Math.sin(ms.rotY);
    const msCos = Math.cos(ms.rotY);
    batch.addBox(3.6, 0.46, 3.2, stoneMat, ms.x, msY + 0.12, ms.z, 0, ms.rotY, 0, true);
    batch.addBox(2.2, 2.0, 1.85, creamMat, ms.x, msY + 1.32, ms.z, 0, ms.rotY, 0, true);
    // Wooden shrine pillars & lattice doors
    for (const px of [-0.95, 0.95]) {
      for (const pz of [-0.82, 0.82]) {
        const wx = ms.x + px * msCos + pz * msSin;
        const wz = ms.z - px * msSin + pz * msCos;
        batch.addCylinder(0.08, 0.09, 2.1, 8, woodMat, wx, msY + 1.35, wz, 0, 0, 0, false);
      }
    }
    // Tiered sloped Japanese shrine roof
    batch.addBox(3.05, 0.34, 2.65, roofMat, ms.x, msY + 2.48, ms.z, 0, ms.rotY, 0, true);
    batch.addBox(2.65, 0.34, 1.85, roofMat, ms.x, msY + 2.78, ms.z, 0, ms.rotY, 0, true);
    batch.addBox(2.75, 0.18, 0.42, woodMat, ms.x, msY + 3.04, ms.z, 0, ms.rotY, 0, true);
    // Offering box (saisenbako) + hanging braided bell cord + brass bell
    batch.addBox(0.95, 0.56, 0.48, woodMat, ms.x + msSin * 1.32, msY + 0.62, ms.z + msCos * 1.32, 0, ms.rotY, 0, false);
    batch.add(new THREE.SphereGeometry(0.11, 10, 8), mats.toon('#d8b058', 'urayamaBellGold'), ms.x + msSin * 1.12, msY + 2.18, ms.z + msCos * 1.12, 0, 0, 0, false);
    batch.addCylinder(0.045, 0.055, 1.05, 8, mats.toon('#e8dec8', 'urayamaBellRope'), ms.x + msSin * 1.12, msY + 1.56, ms.z + msCos * 1.12, 0, 0, 0, false);
    this.addLanternToBatch(batch, stoneDarkMat, ms.x + msCos * 1.75, msY, ms.z - msSin * 1.75);
    this.addLanternToBatch(batch, stoneDarkMat, ms.x - msCos * 1.75, msY, ms.z + msSin * 1.75);
    this.colliders.push({
      minX: ms.x - 1.35,
      maxX: ms.x + 1.35,
      minY: msY - 0.2,
      maxY: msY + 3.2,
      minZ: ms.z - 1.35,
      maxZ: ms.z + 1.35,
    });

    // 6B. AUTHENTIC DORAEMON HUB SHRINE 1 PROPS (Chozuya Water Pavilion + Ema Prayer Plaque Rack)
    // Placed neatly at the outer front corners of the Hub clearing so spawn/Torii/NPC/Repair Machine remain clear
    this.buildHubChozuyaAndEmaRack(batch, mats, stoneMat, stoneDarkMat, woodMat, woodLightMat, roofMat);

    // 7. TWO REST STOPS (Bench + Lantern + Vending Machine)
    f.restStops.forEach((rs, idx) => {
      const ry = getUrayamaHillHeight(rs.x, rs.z);
      const cosR = Math.cos(rs.rotY);
      const sinR = Math.sin(rs.rotY);
      // Stone pad
      batch.addBox(3.4, 0.3, 2.2, stoneMat, rs.x, ry - 0.05, rs.z, 0, rs.rotY, 0, false);
      // Wooden bench with slatted back
      const bx = rs.x - cosR * 0.75;
      const bz = rs.z + sinR * 0.75;
      batch.addBox(1.48, 0.08, 0.46, woodLightMat, bx, ry + 0.46, bz, 0, rs.rotY, 0, true);
      batch.addBox(1.48, 0.16, 0.06, woodLightMat, bx + sinR * 0.21, ry + 0.66, bz + cosR * 0.21, 0, rs.rotY, 0, true);
      batch.addBox(1.48, 0.16, 0.06, woodLightMat, bx + sinR * 0.23, ry + 0.86, bz + cosR * 0.23, 0, rs.rotY, 0, true);
      batch.addBox(0.08, 0.45, 0.38, woodMat, bx - cosR * 0.58, ry + 0.22, bz + sinR * 0.58, 0, rs.rotY, 0, false);
      batch.addBox(0.08, 0.45, 0.38, woodMat, bx + cosR * 0.58, ry + 0.22, bz - sinR * 0.58, 0, rs.rotY, 0, false);
      // Japanese Showa drink vending machine with glowing display & pickup slot
      const vx = rs.x + cosR * 0.95;
      const vz = rs.z - sinR * 0.95;
      batch.addBox(0.95, 1.84, 0.68, idx === 0 ? vendRedMat : vendBlueMat, vx, ry + 0.95, vz, 0, rs.rotY + Math.PI, 0, true);
      batch.addBox(0.78, 0.82, 0.06, this.vendingGlowMat, vx - sinR * 0.33, ry + 1.24, vz - cosR * 0.33, 0, rs.rotY + Math.PI, 0, false);
      batch.addBox(0.68, 0.26, 0.08, stoneDarkMat, vx - sinR * 0.33, ry + 0.42, vz - cosR * 0.33, 0, rs.rotY + Math.PI, 0, false);
      this.colliders.push({
        minX: vx - 0.55,
        maxX: vx + 0.55,
        minY: ry - 0.2,
        maxY: ry + 2.0,
        minZ: vz - 0.55,
        maxZ: vz + 0.55,
      });
      // Sculpted stone Toro lantern beside bench
      this.addLanternToBatch(batch, stoneDarkMat, rs.x - cosR * 1.65, ry, rs.z + sinR * 1.65);
    });

    // 8. TWO VIEWPOINTS WITH WOODEN RAILINGS OVERLOOKING TOWN (+Z)
    for (const vp of f.viewpoints) {
      const vy = getUrayamaHillHeight(vp.x, vp.z);
      const yaw = 0; // Face straight south (+Z) overlooking Tsukimidai town!
      // Wooden viewing deck + support stilts
      batch.addBox(3.8, 0.22, 2.4, woodLightMat, vp.x, vy + 0.04, vp.z, 0, yaw, 0, true);
      for (const sx of [-1.65, 1.65]) {
        batch.addCylinder(0.12, 0.14, 2.8, 6, woodMat, vp.x + sx, vy - 1.35, vp.z + 1.05, 0, 0, 0, false);
      }
      // Front & side wooden safety railings
      for (const sx of [-1.75, -0.6, 0.6, 1.75]) {
        batch.addCylinder(0.055, 0.065, 1.02, 6, woodMat, vp.x + sx, vy + 0.6, vp.z + 1.12, 0, 0, 0, false);
      }
      batch.addBox(3.75, 0.09, 0.1, woodLightMat, vp.x, vy + 1.08, vp.z + 1.12, 0, yaw, 0, true);
      batch.addBox(3.75, 0.06, 0.07, woodLightMat, vp.x, vy + 0.62, vp.z + 1.12, 0, yaw, 0, false);
      // Side rails
      for (const side of [-1.78, 1.78]) {
        batch.addBox(0.08, 0.08, 2.2, woodLightMat, vp.x + side, vy + 1.08, vp.z, 0, yaw, 0, false);
        batch.addCylinder(0.055, 0.065, 1.02, 6, woodMat, vp.x + side, vy + 0.6, vp.z - 0.95, 0, 0, 0, false);
      }
      // Front safety barrier collider so player can lean against rail overlooking town
      this.colliders.push({
        minX: vp.x - 1.85,
        maxX: vp.x + 1.85,
        minY: vy - 0.2,
        maxY: vy + 1.3,
        minZ: vp.z + 1.02,
        maxZ: vp.z + 1.25,
      });
    }

    // 9. TWO SECRET NOOKS (Sculpted Jizo Hokora Shelter + Ancient Survey Stone)
    for (const nk of f.nooks) {
      const ny = getUrayamaHillHeight(nk.nookX, nk.nookZ);
      if (nk.kind === 'jizo') {
        // Sculpted LatheGeometry Mossy Jizo Statue inside a miniature wooden Hokora shrine shelter
        batch.addBox(1.55, 0.34, 1.35, stoneDarkMat, nk.nookX, ny + 0.12, nk.nookZ, 0, 0.35, 0, true);
        const jizoProfile = [
          new THREE.Vector2(0.0, 0.0),
          new THREE.Vector2(0.32, 0.02),
          new THREE.Vector2(0.28, 0.12),
          new THREE.Vector2(0.25, 0.55),
          new THREE.Vector2(0.21, 0.78),
          new THREE.Vector2(0.13, 0.84),
          new THREE.Vector2(0.21, 0.96),
          new THREE.Vector2(0.22, 1.10),
          new THREE.Vector2(0.14, 1.22),
          new THREE.Vector2(0.0, 1.26),
        ];
        batch.add(new THREE.LatheGeometry(jizoProfile, 16), stoneMat, nk.nookX, ny + 0.29, nk.nookZ, 0, 0, 0, true);
        // Sculpted curved vermilion bib (yodarekake) + knitted cap
        const bibGeo = new THREE.CylinderGeometry(0.17, 0.26, 0.28, 12, 1, true, -0.9, 1.8);
        batch.add(bibGeo, mats.toon('#cf3a32', 'jizoBib'), nk.nookX, ny + 0.96, nk.nookZ + 0.04, 0, 0, 0, false);
        const capGeo = new THREE.SphereGeometry(0.225, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.45);
        batch.add(capGeo, mats.toon('#cf3a32', 'jizoCap'), nk.nookX, ny + 1.33, nk.nookZ, 0, 0, 0, false);
        // Miniature wooden Hokora shelter posts + gabled roof
        for (const px of [-0.62, 0.62]) {
          for (const pz of [-0.52, 0.52]) {
            batch.addCylinder(0.055, 0.06, 1.65, 8, woodMat, nk.nookX + px, ny + 1.05, nk.nookZ + pz, 0, 0, 0, true);
          }
        }
        batch.addBox(1.72, 0.12, 0.95, roofMat, nk.nookX, ny + 1.98, nk.nookZ - 0.36, -0.38, 0, 0, true);
        batch.addBox(1.72, 0.12, 0.95, roofMat, nk.nookX, ny + 1.98, nk.nookZ + 0.36, 0.38, 0, 0, true);
        batch.addBox(1.78, 0.14, 0.18, woodMat, nk.nookX, ny + 2.18, nk.nookZ, 0, 0, 0, false);
        this.addLanternToBatch(batch, stoneDarkMat, nk.nookX + 1.2, ny, nk.nookZ + 0.48);
      } else {
        // Ancient mossy carved obelisk monument + stone boundary ring
        const obeliskProfile = [
          new THREE.Vector2(0.45, 0.0),
          new THREE.Vector2(0.42, 0.25),
          new THREE.Vector2(0.32, 0.32),
          new THREE.Vector2(0.28, 1.38),
          new THREE.Vector2(0.18, 1.56),
          new THREE.Vector2(0.0, 1.68),
        ];
        batch.add(new THREE.LatheGeometry(obeliskProfile, 6), stoneDarkMat, nk.nookX, ny + 0.16, nk.nookZ, 0.04, 0.6, -0.03, true);
        batch.addBox(1.55, 0.24, 1.55, stoneMat, nk.nookX, ny + 0.08, nk.nookZ, 0, 0.6, 0, false);
        this.addLanternToBatch(batch, stoneDarkMat, nk.nookX - 1.1, ny, nk.nookZ + 0.7);
      }
      this.colliders.push({
        minX: nk.nookX - 0.68,
        maxX: nk.nookX + 0.68,
        minY: ny - 0.2,
        maxY: ny + 2.2,
        minZ: nk.nookZ - 0.68,
        maxZ: nk.nookZ + 0.68,
      });
    }

    // 10. GIANT ANCIENT SUMMIT TREE (Sculpted curved roots & boughs, lush cloud canopy, bench & altar)
    this.buildGiantSummitTree(batch, mats, stoneMat, stoneDarkMat, woodMat, woodLightMat);

    this.group.add(batch.build(mats, true, true));
  }

  private buildHubChozuyaAndEmaRack(
    batch: GeometryBatcher,
    mats: MaterialLibrary,
    stoneMat: THREE.Material,
    stoneDarkMat: THREE.Material,
    woodMat: THREE.Material,
    woodLightMat: THREE.Material,
    roofMat: THREE.Material
  ): void {
    // 1. Chozuya (Traditional Japanese Bamboo Water Purification Pavilion) on East-Front edge of Hub
    const cx = 9.45;
    const cz = -42.35;
    const cy = getUrayamaHillHeight(cx, cz);
    const rotY = -0.35;
    const cosR = Math.cos(rotY);
    const sinR = Math.sin(rotY);
    const placeC = (lx: number, ly: number, lz: number, fn: (wx: number, wy: number, wz: number) => void) => {
      fn(cx + lx * cosR + lz * sinR, cy + ly, cz - lx * sinR + lz * cosR);
    };
    const bambooMat = mats.toon('#70a84d', 'chozuyaBamboo');
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: '#7ed9e8',
      roughness: 0.12,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.85,
    });

    // Stone gravel plinth
    placeC(0, 0.08, 0, (wx, wy, wz) => batch.addBox(2.2, 0.18, 1.65, stoneDarkMat, wx, wy, wz, 0, rotY, 0, false));
    // 4 Timber pavilion posts
    for (const px of [-0.92, 0.92]) {
      for (const pz of [-0.66, 0.66]) {
        placeC(px, 1.24, pz, (wx, wy, wz) => batch.addCylinder(0.065, 0.075, 2.22, 8, woodMat, wx, wy, wz, 0, 0, 0, true));
      }
    }
    // Gabled Chozuya roof + ridge beam
    placeC(0, 2.52, -0.46, (wx, wy, wz) => batch.addBox(2.45, 0.12, 1.15, roofMat, wx, wy, wz, -0.42, rotY, 0, true));
    placeC(0, 2.52, 0.46, (wx, wy, wz) => batch.addBox(2.45, 0.12, 1.15, roofMat, wx, wy, wz, 0.42, rotY, 0, true));
    placeC(0, 2.78, 0, (wx, wy, wz) => batch.addBox(2.55, 0.15, 0.22, woodMat, wx, wy, wz, 0, rotY, 0, true));
    // Hollow carved stone water trough (4 walls + floor)
    placeC(0, 0.34, 0, (wx, wy, wz) => batch.addBox(1.36, 0.32, 0.82, stoneMat, wx, wy, wz, 0, rotY, 0, true));
    placeC(0, 0.68, -0.34, (wx, wy, wz) => batch.addBox(1.36, 0.38, 0.14, stoneMat, wx, wy, wz, 0, rotY, 0, true));
    placeC(0, 0.68, 0.34, (wx, wy, wz) => batch.addBox(1.36, 0.38, 0.14, stoneMat, wx, wy, wz, 0, rotY, 0, true));
    placeC(-0.61, 0.68, 0, (wx, wy, wz) => batch.addBox(0.14, 0.38, 0.54, stoneMat, wx, wy, wz, 0, rotY, 0, true));
    placeC(0.61, 0.68, 0, (wx, wy, wz) => batch.addBox(0.14, 0.38, 0.54, stoneMat, wx, wy, wz, 0, rotY, 0, true));
    // Shimmering clear water surface + bamboo water spout (kakei) + wooden ladles
    const waterMesh = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.06, 0.54), waterMat);
    waterMesh.position.set(cx, cy + 0.78, cz);
    waterMesh.rotation.y = rotY;
    this.group.add(waterMesh);
    placeC(0, 1.08, -0.32, (wx, wy, wz) => batch.addCylinder(0.042, 0.044, 1.24, 8, bambooMat, wx, wy, wz, 0, rotY, Math.PI * 0.5, false));
    for (const sx of [-0.32, 0.32]) {
      placeC(sx, 1.02, -0.18, (wx, wy, wz) => batch.addCylinder(0.025, 0.028, 0.32, 8, bambooMat, wx, wy, wz, Math.PI * 0.55, rotY, 0, false));
      // Ladle resting across trough
      placeC(sx, 0.89, 0.06, (wx, wy, wz) => {
        batch.addCylinder(0.012, 0.012, 0.42, 6, woodLightMat, wx, wy, wz, Math.PI * 0.5, rotY + 0.15, 0, false);
      });
      placeC(sx - 0.03, 0.91, -0.14, (wx, wy, wz) => {
        batch.addCylinder(0.042, 0.038, 0.07, 10, woodLightMat, wx, wy, wz, 0, rotY, 0, false);
      });
    }
    this.colliders.push({
      minX: cx - 1.15,
      maxX: cx + 1.15,
      minY: cy - 0.2,
      maxY: cy + 2.8,
      minZ: cz - 0.95,
      maxZ: cz + 0.95,
    });

    // 2. Wooden Ema Prayer Plaque Rack (Emakake) on West-Front edge of Hub clearing
    const ex = 2.85;
    const ez = -42.35;
    const ey = getUrayamaHillHeight(ex, ez);
    const eRot = 0.42;
    const eCos = Math.cos(eRot);
    const eSin = Math.sin(eRot);
    const placeE = (lx: number, ly: number, lz: number, fn: (wx: number, wy: number, wz: number) => void) => {
      fn(ex + lx * eCos + lz * eSin, ey + ly, ez - lx * eSin + lz * eCos);
    };
    const emaWoodA = mats.toon('#edd5a1', 'emaPlaqueA');
    const emaWoodB = mats.toon('#f5e5bd', 'emaPlaqueB');
    const emaRed = mats.toon('#d94b42', 'emaCordRed');

    for (const px of [-0.95, 0.95]) {
      placeE(px, 1.05, 0, (wx, wy, wz) => batch.addCylinder(0.06, 0.07, 2.1, 8, woodMat, wx, wy, wz, 0, 0, 0, true));
    }
    placeE(0, 1.72, 0, (wx, wy, wz) => batch.addBox(2.1, 0.07, 0.07, woodMat, wx, wy, wz, 0, eRot, 0, false));
    placeE(0, 1.24, 0, (wx, wy, wz) => batch.addBox(2.1, 0.07, 0.07, woodMat, wx, wy, wz, 0, eRot, 0, false));
    placeE(0, 2.16, -0.14, (wx, wy, wz) => batch.addBox(2.35, 0.09, 0.44, roofMat, wx, wy, wz, -0.36, eRot, 0, true));
    placeE(0, 2.16, 0.14, (wx, wy, wz) => batch.addBox(2.35, 0.09, 0.44, roofMat, wx, wy, wz, 0.36, eRot, 0, true));
    // Two rows of hanging miniature wooden prayer plaques
    for (let row = 0; row < 2; row++) {
      const ry = row === 0 ? 1.54 : 1.06;
      for (let k = -3; k <= 3; k++) {
        const lx = k * 0.24 + (row === 1 ? 0.06 : 0);
        placeE(lx, ry, 0.04, (wx, wy, wz) => {
          batch.addBox(0.15, 0.12, 0.02, (k + row) % 2 === 0 ? emaWoodA : emaWoodB, wx, wy, wz, 0, eRot, (k % 3 - 1) * 0.08, false);
          batch.addBox(0.025, 0.10, 0.024, emaRed, wx, wy + 0.09, wz, 0, eRot, 0, false);
        });
      }
    }
    this.colliders.push({
      minX: ex - 1.05,
      maxX: ex + 1.05,
      minY: ey - 0.2,
      maxY: ey + 2.3,
      minZ: ez - 0.45,
      maxZ: ez + 0.45,
    });
  }

  private addLanternToBatch(
    batch: GeometryBatcher,
    stoneMat: THREE.Material,
    x: number,
    y: number,
    z: number
  ): void {
    // Sculpted LatheGeometry Japanese Stone Toro Lantern (pedestal, shaft, ledge, warm glowing firebox, curved pagoda roof + finial)
    const baseShaftProfile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.28, 0.0),
      new THREE.Vector2(0.26, 0.12),
      new THREE.Vector2(0.18, 0.24),
      new THREE.Vector2(0.13, 0.30),
      new THREE.Vector2(0.11, 0.94),
      new THREE.Vector2(0.24, 1.04),
      new THREE.Vector2(0.26, 1.12),
      new THREE.Vector2(0.0, 1.12),
    ];
    batch.add(new THREE.LatheGeometry(baseShaftProfile, 10), stoneMat, x, y, z, 0, 0, 0, true);
    // Glowing paper firebox + 4 corner stone mullions
    batch.addBox(0.28, 0.34, 0.28, this.lanternGlowMat, x, y + 1.29, z, 0, 0, 0, false);
    for (const mx of [-0.145, 0.145]) {
      for (const mz of [-0.145, 0.145]) {
        batch.addBox(0.045, 0.35, 0.045, stoneMat, x + mx, y + 1.29, z + mz, 0, 0, 0, false);
      }
    }
    // Curved upturned pagoda roof (kasa) + lotus jewel finial (hoju)
    const roofProfile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.44, 0.02),
      new THREE.Vector2(0.36, 0.08),
      new THREE.Vector2(0.22, 0.22),
      new THREE.Vector2(0.10, 0.32),
      new THREE.Vector2(0.06, 0.36),
      new THREE.Vector2(0.09, 0.42),
      new THREE.Vector2(0.04, 0.49),
      new THREE.Vector2(0.0, 0.54),
    ];
    batch.add(new THREE.LatheGeometry(roofProfile, 6), stoneMat, x, y + 1.46, z, 0, Math.PI / 6, 0, true);
  }

  private buildGiantSummitTree(
    batch: GeometryBatcher,
    mats: MaterialLibrary,
    stoneMat: THREE.Material,
    stoneDarkMat: THREE.Material,
    woodMat: THREE.Material,
    woodLightMat: THREE.Material
  ): void {
    const cx = this.field.cx;
    const cz = this.field.cz;
    const sy = getUrayamaHillHeight(cx, cz); // 45.0 m

    const barkMat = mats.toon('#6c4e38', 'ancientBark');
    const ropeMat = mats.toon('#e4ca82', 'shimenawaRope');
    const paperMat = mats.toon('#fdfbf4', 'shidePaper');
    // Vibrant sunlit Doraemon / Ghibli ancient camphor foliage palette
    const leafDark = mats.toon('#478044', 'ancientLeafDark');
    const leafMid = mats.toon('#62a850', 'ancientLeafMid');
    const leafBright = mats.toon('#8ed164', 'ancientLeafBright');

    // Sculpted flared ancient trunk via LatheGeometry (graceful organic taper + root flare)
    const trunkProfile = [
      new THREE.Vector2(2.15, 0.0),
      new THREE.Vector2(1.78, 1.4),
      new THREE.Vector2(1.56, 3.8),
      new THREE.Vector2(1.42, 8.5),
      new THREE.Vector2(1.22, 13.8),
      new THREE.Vector2(0.92, 18.2),
      new THREE.Vector2(0.55, 22.0),
      new THREE.Vector2(0.0, 22.5),
    ];
    batch.add(new THREE.LatheGeometry(trunkProfile, 16), barkMat, cx, sy - 0.2, cz, 0, 0, 0, true);

    // 6 Organic Curved TubeGeometry Buttress Roots gripping the sunny summit meadow
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.25;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const rootCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(ca * 1.25, 2.4, sa * 1.25),
        new THREE.Vector3(ca * 2.15, 0.95, sa * 2.15),
        new THREE.Vector3(ca * 3.15, 0.32, sa * 3.15),
        new THREE.Vector3(ca * 4.05, -0.18, sa * 4.05),
      ]);
      batch.add(new THREE.TubeGeometry(rootCurve, 12, 0.42, 8, false), barkMat, cx, sy, cz, 0, 0, 0, true);
    }

    // 6 Sweeping Curved TubeGeometry Major Boughs supporting the 22 m billowing canopy
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.45;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const yBase = 12.2 + (i % 2) * 1.6;
      const boughCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(ca * 0.9, yBase, sa * 0.9),
        new THREE.Vector3(ca * 3.2, yBase + 2.4, sa * 3.2),
        new THREE.Vector3(ca * 5.8, yBase + 4.0, sa * 5.8),
        new THREE.Vector3(ca * 7.6, yBase + 4.8, sa * 7.6),
      ]);
      batch.add(new THREE.TubeGeometry(boughCurve, 10, 0.44, 8, false), barkMat, cx, sy, cz, 0, 0, 0, true);
    }

    // Shimenawa sacred braided rope wrapped around trunk at y = sy + 2.25 m
    const ropeGeo = new THREE.TorusGeometry(1.74, 0.16, 10, 32);
    ropeGeo.rotateX(Math.PI * 0.5);
    batch.add(ropeGeo, ropeMat, cx, sy + 2.25, cz, 0, 0, 0, true);
    const ropeGeo2 = new THREE.TorusGeometry(1.78, 0.11, 8, 32);
    ropeGeo2.rotateX(Math.PI * 0.5);
    batch.add(ropeGeo2, ropeMat, cx, sy + 2.45, cz, 0.04, 0, -0.03, false);

    // 8 White Shide (zig-zag paper streamers) dangling from the shimenawa rope
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.15;
      const px = cx + Math.cos(a) * 1.92;
      const pz = cz + Math.sin(a) * 1.92;
      const yaw = Math.atan2(Math.cos(a), Math.sin(a));
      batch.addBox(0.24, 0.34, 0.03, paperMat, px, sy + 1.98, pz, 0, yaw, 0.22, false);
      batch.addBox(0.22, 0.32, 0.03, paperMat, px, sy + 1.66, pz, 0, yaw, -0.22, false);
      batch.addBox(0.18, 0.28, 0.03, paperMat, px, sy + 1.38, pz, 0, yaw, 0.18, false);
    }

    // 22 m Wide x 28 m Tall Natural Multi-Layered Anime Leafy Canopy (crossed alpha-tested foliage-cluster cards — ZERO cotton-candy spheres!)
    const summitClusterCenters: Array<[number, number, number, number, string]> = [
      [0, 23.6, 0, 9.5, '#b6d85c'],
      [0, 20.0, 0, 11.2, '#7db94e'],
      [6.4, 17.8, 2.2, 8.6, '#75b24c'],
      [-6.5, 18.0, 1.8, 8.5, '#5b9646'],
      [2.6, 17.6, -6.3, 8.2, '#6ba849'],
      [-3.0, 17.4, -6.0, 8.2, '#538e44'],
      [5.4, 16.8, -4.6, 7.6, '#599446'],
      [-5.5, 17.0, -4.2, 7.6, '#6ca94a'],
      [4.5, 17.4, 5.7, 8.1, '#8ec754'],
      [-4.4, 17.7, 5.5, 8.0, '#7eb94f'],
      [0, 25.8, 0.5, 7.4, '#c7e268'],
      [4.0, 22.4, -1.8, 7.2, '#a7cf58'],
      [-4.0, 22.2, 1.8, 7.1, '#8ec654'],
      [7.6, 19.6, -1.2, 6.4, '#92c955'],
      [-7.4, 19.4, -0.8, 6.3, '#72af4c'],
      [0.6, 19.0, 7.2, 7.0, '#a4cd58'],
    ];
    const summitCards: THREE.BufferGeometry[] = [];
    const summitCardColors: number[] = [];
    const sRng = createRng(88317);
    const tmpCol = new THREE.Color();
    for (const [ox, oy, oz, span, hex] of summitClusterCenters) {
      tmpCol.set(hex);
      // 4 intersecting angled foliage-cluster cards per bough tuft = 64 rich overlapping leafy planes
      for (let k = 0; k < 4; k++) {
        const card = new THREE.PlaneGeometry(span, span * 0.92);
        const yaw = (k / 4) * Math.PI + sRng() * 0.45;
        const pitch = (k === 3 ? -0.95 : (sRng() - 0.5) * 0.55);
        card.rotateX(pitch);
        card.rotateY(yaw);
        card.translate(
          ox + (sRng() - 0.5) * 1.3,
          oy + (sRng() - 0.5) * 1.1,
          oz + (sRng() - 0.5) * 1.3
        );
        const nonIdx = card.index ? card.toNonIndexed() : card;
        const vCount = nonIdx.getAttribute('position').count;
        for (let v = 0; v < vCount; v++) {
          const shade = k === 3 ? 1.08 : 0.92 + (k % 2) * 0.1;
          summitCardColors.push(
            Math.min(1, tmpCol.r * shade),
            Math.min(1, tmpCol.g * shade),
            Math.min(1, tmpCol.b * shade)
          );
        }
        summitCards.push(nonIdx);
      }
    }
    const summitCanopyGeo = mergeSimpleGeometries(summitCards);
    summitCanopyGeo.setAttribute('color', new THREE.Float32BufferAttribute(summitCardColors, 3));
    const summitCanopyMat = new THREE.MeshStandardMaterial({
      map: createAnimeBroadleafClusterTexture(),
      vertexColors: true,
      alphaTest: 0.40,
      side: THREE.DoubleSide,
      roughness: 0.84,
    });
    this.applyWindSway(summitCanopyMat, 0.22);
    const summitCanopyMesh = new THREE.Mesh(summitCanopyGeo, summitCanopyMat);
    summitCanopyMesh.position.set(cx, sy, cz);
    summitCanopyMesh.castShadow = true;
    summitCanopyMesh.receiveShadow = true;
    this.group.add(summitCanopyMesh);
    void leafDark;
    void leafMid;
    void leafBright;

    // Small Stone Altar in front of the Giant Tree (+Z side facing town)
    const ax = cx;
    const az = cz + 3.4;
    batch.addBox(2.25, 0.36, 1.38, stoneMat, ax, sy + 0.14, az, 0, 0, 0, true);
    batch.addBox(1.52, 0.72, 0.78, stoneDarkMat, ax, sy + 0.64, az, 0, 0, 0, true);
    batch.addBox(1.72, 0.14, 0.94, stoneMat, ax, sy + 1.05, az, 0, 0, 0, true);
    this.addLanternToBatch(batch, stoneDarkMat, ax - 1.6, sy, az + 0.25);
    this.addLanternToBatch(batch, stoneDarkMat, ax + 1.6, sy, az + 0.25);

    // Iconic Doraemon Urayama Summit Wooden Viewing Bench overlooking Tsukimidai town!
    const bx = cx + 3.6;
    const bz = cz + 4.8;
    batch.addBox(1.85, 0.08, 0.48, woodLightMat, bx, sy + 0.46, bz, 0, 0.22, 0, true);
    batch.addBox(1.85, 0.15, 0.06, woodLightMat, bx - 0.04, sy + 0.68, bz - 0.20, 0, 0.22, 0, true);
    batch.addBox(1.85, 0.15, 0.06, woodLightMat, bx - 0.04, sy + 0.88, bz - 0.22, 0, 0.22, 0, true);
    batch.addBox(0.09, 0.46, 0.42, woodMat, bx - 0.74, sy + 0.22, bz + 0.16, 0, 0.22, 0, false);
    batch.addBox(0.09, 0.46, 0.42, woodMat, bx + 0.74, sy + 0.22, bz - 0.16, 0, 0.22, 0, false);

    // Trunk, altar & bench colliders
    this.colliders.push(
      {
        minX: cx - 1.8,
        maxX: cx + 1.8,
        minY: sy - 0.5,
        maxY: sy + 12.0,
        minZ: cz - 1.8,
        maxZ: cz + 1.8,
      },
      {
        minX: ax - 1.05,
        maxX: ax + 1.05,
        minY: sy - 0.2,
        maxY: sy + 1.4,
        minZ: az - 0.58,
        maxZ: az + 0.58,
      },
      {
        minX: bx - 0.95,
        maxX: bx + 0.95,
        minY: sy - 0.2,
        maxY: sy + 1.0,
        minZ: bz - 0.35,
        maxZ: bz + 0.35,
      }
    );
  }

  private applyWindSway(mat: THREE.MeshStandardMaterial, swayScale: number): void {
    const handle: WindShaderHandle = {
      uTime: { value: 0 },
      uAmp: { value: swayScale },
    };
    this.windUniforms.push(handle);
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = handle.uTime;
      shader.uniforms.uWindAmp = handle.uAmp;
      shader.vertexShader =
        'uniform float uWindTime;\nuniform float uWindAmp;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float wH = clamp((position.y + 0.5) * 0.22, 0.0, 1.0);
          #ifdef USE_INSTANCING
            float wPhase = instanceMatrix[3].x * 0.27 + instanceMatrix[3].z * 0.23;
          #else
            float wPhase = position.x * 0.3;
          #endif
          float wGust = sin(uWindTime * 1.45 + wPhase) * 0.65 + cos(uWindTime * 0.85 + wPhase * 1.7) * 0.35;
          transformed.x += wGust * uWindAmp * wH;
          transformed.z += cos(uWindTime * 1.15 + wPhase) * uWindAmp * 0.6 * wH;`
        );
    };
  }

  private buildInstancedForest(mats: MaterialLibrary): {
    billboardMesh: THREE.InstancedMesh;
    totalPlaced: number;
    blockingCount: number;
  } {
    // All Urayama hillside trees are now unified editable multi-variant vegetation objects
    // in defaultLayout.ts -> buildVegetationChunk (matching city anime green shades, editable in World Editor,
    // and eliminating heavy double-sided alpha-tested shader overdraw for cool Android thermals!).
    const emptyBill = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(0.01, 0.01),
      new THREE.MeshBasicMaterial({ visible: false }),
      1
    );
    emptyBill.count = 0;
    emptyBill.visible = false;
    void mats;
    return { billboardMesh: emptyBill, totalPlaced: 0, blockingCount: 0 };
  }

  private buildUndergrowthAndRocks(mats: MaterialLibrary): void {
    const f = this.field;
    const rng = createRng(994411);
    const dummy = new THREE.Object3D();
    const tmpCol = new THREE.Color();

    // Lightweight sunlit hillside undergrowth (no heavy double-sided alpha-tested card overdraw on Android!)
    const fernMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.86, side: THREE.DoubleSide });
    const grassMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.88, side: THREE.DoubleSide });
    const bushMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.84, flatShading: true });
    const flowerMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.72 });

    // Multi-frond splayed fern rosette
    const fernParts: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 5; k++) {
      const frond = new THREE.PlaneGeometry(0.18, 0.62);
      frond.rotateX(-0.78);
      frond.translate(0, 0.22, 0.24);
      frond.rotateY((k / 5) * Math.PI * 2);
      fernParts.push(frond);
    }
    const fernGeo = mergeSimpleGeometries(fernParts);

    // Crossed anime grass blades
    const grassParts: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 3; k++) {
      const blade = new THREE.PlaneGeometry(0.38, 0.44);
      blade.translate(0, 0.22, 0);
      blade.rotateY((k / 3) * Math.PI);
      grassParts.push(blade);
    }
    const grassGeo = mergeSimpleGeometries(grassParts);

    // Crisp sunlit faceted anime shrub cluster (single-sided, zero alpha-test overdraw!)
    const bA = new THREE.IcosahedronGeometry(0.42, 0);
    bA.scale(1.15, 0.78, 1.05);
    bA.translate(0, 0.32, 0);
    const bB = new THREE.IcosahedronGeometry(0.32, 0);
    bB.scale(1.05, 0.75, 1.0);
    bB.translate(0.30, 0.24, 0.14);
    const bC = new THREE.IcosahedronGeometry(0.28, 0);
    bC.scale(1.0, 0.72, 1.05);
    bC.translate(-0.26, 0.22, -0.16);
    const bushGeo = mergeSimpleGeometries([bA, bB, bC]);

    // Sunlit meadow wildflower cluster (3 tiny blossoms)
    const flA = new THREE.IcosahedronGeometry(0.11, 0);
    flA.translate(0, 0.24, 0);
    const flB = new THREE.IcosahedronGeometry(0.09, 0);
    flB.translate(0.14, 0.19, 0.08);
    const flC = new THREE.IcosahedronGeometry(0.09, 0);
    flC.translate(-0.12, 0.21, -0.09);
    const flowerGeo = mergeSimpleGeometries([flA, flB, flC]);

    const buildScatter = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      highCount: number,
      medCount: number,
      lowCount: number,
      minScale: number,
      maxScale: number,
      colAHex: string,
      colBHex: string
    ) => {
      const mesh = new THREE.InstancedMesh(geo, mat, highCount);
      mesh.receiveShadow = true;
      const colA = new THREE.Color(colAHex);
      const colB = new THREE.Color(colBHex);
      const minTrailClear = maxScale > 1.2 ? 3.5 : 2.55;
      let placed = 0;
      let tries = 0;
      while (placed < highCount && tries < highCount * 10) {
        tries++;
        const r = Math.sqrt(rng()) * (f.hillR - 1.5);
        const ang = rng() * Math.PI * 2;
        const wx = f.cx + Math.cos(ang) * r;
        const wz = f.cz + Math.sin(ang) * r;
        if (getUrayamaTrailDistance(wx, wz) < minTrailClear) continue;
        if (Math.hypot(wx - LANDMARKS.urayama.shrinePos.x, wz - LANDMARKS.urayama.shrinePos.z) < 7.2) continue;
        if (Math.hypot(wx - GAME_CONFIG.hub.shrineCenter.x, wz - GAME_CONFIG.hub.shrineCenter.z) < 6.4) continue;
        const wy = getUrayamaHillHeight(wx, wz);
        const sc = minScale + rng() * (maxScale - minScale);
        dummy.position.set(wx, wy - 0.06, wz);
        dummy.rotation.set((rng() - 0.5) * 0.2, rng() * Math.PI * 2, (rng() - 0.5) * 0.2);
        dummy.scale.set(sc, sc * (0.85 + rng() * 0.35), sc);
        dummy.updateMatrix();
        mesh.setMatrixAt(placed, dummy.matrix);
        tmpCol.copy(colA).lerp(colB, rng());
        mesh.setColorAt(placed, tmpCol);
        placed++;
      }
      mesh.count = placed;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      this.group.add(mesh);
      this.undergrowthMeshes.push({ mesh, highCount: placed, medCount: Math.min(medCount, placed), lowCount: Math.min(lowCount, placed) });
    };

    buildScatter(fernGeo, fernMat, 260, 160, 85, 0.72, 1.15, '#65a65b', '#8bc968');
    buildScatter(grassGeo, grassMat, 280, 175, 95, 0.68, 1.15, '#72b658', '#a1d46e');
    buildScatter(bushGeo, bushMat, 140, 90, 50, 0.78, 1.32, '#65a65b', '#98ce6d');
    buildScatter(flowerGeo, flowerMat, 140, 85, 45, 0.72, 1.15, '#fff6c2', '#f7d55e');

    // Boulders & Moss Rocks (80) + Fallen Logs (20) — strictly clear of pathways & matched to allocated buffer capacities!
    const rockMat = mats.toon('#8f8d84', 'urayamaBoulder');
    const mossRockMat = mats.toon('#6c875e', 'urayamaMossRock');
    const logMat = mats.toon('#6c513a', 'urayamaFallenLog');

    const rockInst = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.75, 0), rockMat, 50);
    const mossInst = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.70, 0), mossRockMat, 30);
    const logInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.21, 2.2, 7), logMat, 20);

    const fillProps = (inst: THREE.InstancedMesh, count: number, isLog: boolean) => {
      let p = 0;
      let t = 0;
      while (p < count && t < count * 18) {
        t++;
        const r = 9.2 + Math.sqrt(rng()) * (f.hillR - 10.6);
        const ang = rng() * Math.PI * 2;
        const wx = f.cx + Math.cos(ang) * r;
        const wz = f.cz + Math.sin(ang) * r;
        if (getUrayamaTrailDistance(wx, wz) < 4.2) continue;
        if (Math.hypot(wx - LANDMARKS.urayama.shrinePos.x, wz - LANDMARKS.urayama.shrinePos.z) < 8.0) continue;
        if (Math.hypot(wx - GAME_CONFIG.hub.shrineCenter.x, wz - GAME_CONFIG.hub.shrineCenter.z) < 6.8) continue;
        const wy = getUrayamaHillHeight(wx, wz);
        dummy.position.set(wx, wy + (isLog ? 0.10 : -0.15), wz);
        if (isLog) {
          dummy.rotation.set(Math.PI * 0.5 + (rng() - 0.5) * 0.20, rng() * Math.PI * 2, (rng() - 0.5) * 0.20);
          const sc = 0.72 + rng() * 0.36;
          dummy.scale.set(sc, sc, sc);
        } else {
          dummy.rotation.set(rng() * 3, rng() * 6, rng() * 3);
          dummy.scale.set(0.55 + rng() * 0.75, 0.45 + rng() * 0.55, 0.55 + rng() * 0.75);
        }
        dummy.updateMatrix();
        inst.setMatrixAt(p++, dummy.matrix);
      }
      inst.count = p;
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      this.group.add(inst);
    };

    fillProps(rockInst, 50, false);
    fillProps(mossInst, 30, false);
    fillProps(logInst, 20, true);
  }

  private buildMistAndGodRays(): void {
    const f = this.field;
    const mistTex = createSoftMistTexture();
    const mistMat = new THREE.MeshBasicMaterial({
      map: mistTex,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    // Low woodland fog layers drifting around the hillside at 13 m and 28 m
    for (const [alt, rad, count] of [
      [13.5, 22.5, 8],
      [28.0, 15.5, 6],
    ] as Array<[number, number, number]>) {
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        const m = new THREE.Mesh(new THREE.PlaneGeometry(18, 18), mistMat);
        m.rotation.x = -Math.PI * 0.5;
        m.position.set(f.cx + Math.cos(a) * rad, alt, f.cz + Math.sin(a) * rad);
        m.userData.baseAngle = a;
        m.userData.rad = rad;
        m.userData.speed = alt < 20 ? 0.018 : -0.022;
        this.fogMeshes.push(m);
        this.group.add(m);
      }
    }

    // Diagonal Sun God-Ray Shafts (High quality only, daytime/dusk only)
    const rayMat = new THREE.MeshBasicMaterial({
      color: '#fff4d1',
      transparent: true,
      opacity: 0.085,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const rayGeo = new THREE.CylinderGeometry(1.1, 3.6, 26, 8, 1, true);
    const rayOffsets: Array<[number, number, number]> = [
      [0, 56, 3.5],
      [-7.5, 36, 9.5],
      [8.5, 32, -5.5],
      [-2.5, 22, 16.5],
      [5.0, 44, 6.0],
    ];
    for (const [ox, oy, oz] of rayOffsets) {
      const ray = new THREE.Mesh(rayGeo, rayMat);
      ray.position.set(f.cx + ox, oy, f.cz + oz);
      ray.rotation.set(0.24, 0, -0.32);
      this.godRayGroup.add(ray);
    }
  }

  private buildFireflies(): { points: THREE.Points; basePos: Float32Array; phase: Float32Array } {
    const f = this.field;
    const count = 180;
    const positions = new Float32Array(count * 3);
    const basePos = new Float32Array(count * 3);
    const phase = new Float32Array(count);
    const rng = createRng(771122);

    for (let i = 0; i < count; i++) {
      // Cluster 65% near the winding trail & 35% in surrounding woods
      let wx: number;
      let wz: number;
      if (i < count * 0.65) {
        const s = f.samples[Math.floor(rng() * f.samples.length)];
        wx = s.x + (rng() - 0.5) * 5.2;
        wz = s.z + (rng() - 0.5) * 5.2;
      } else {
        const r = 6 + Math.sqrt(rng()) * (f.hillR - 7);
        const a = rng() * Math.PI * 2;
        wx = f.cx + Math.cos(a) * r;
        wz = f.cz + Math.sin(a) * r;
      }
      const wy = getUrayamaHillHeight(wx, wz) + 0.8 + rng() * 2.4;
      positions[i * 3] = wx;
      positions[i * 3 + 1] = wy;
      positions[i * 3 + 2] = wz;
      basePos[i * 3] = wx;
      basePos[i * 3 + 1] = wy;
      basePos[i * 3 + 2] = wz;
      phase[i] = rng() * Math.PI * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: '#e8ff78',
      size: 0.24,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    const points = new THREE.Points(geo, mat);
    points.visible = false;
    return { points, basePos, phase };
  }

  public setQuality(quality: QualityPreset): void {
    this.quality = quality;
    const isLow = quality === 'low';

    // Trees: 3500 on Medium/High, 1200 on Low
    for (const grp of this.treeInstanceGroups) {
      const cnt = isLow ? grp.lowCount : grp.highCount;
      grp.trunk.count = cnt;
      grp.canopy.count = cnt;
    }

    // Wind sway: off on Low, enabled on Medium/High
    for (const wu of this.windUniforms) {
      wu.uAmp.value = isLow ? 0.0 : quality === 'medium' ? 0.16 : 0.26;
    }

    // Undergrowth density by tier (6000 High, 3400 Medium, 1400 Low)
    for (const ug of this.undergrowthMeshes) {
      ug.mesh.count = quality === 'high' ? ug.highCount : quality === 'medium' ? ug.medCount : ug.lowCount;
    }

    this.refreshAtmosphereVisibility();
  }

  public setTimeOfDay(phase: TimeOfDayPhase): void {
    this.timeOfDay = phase;
    const isNight = phase === 'night';
    const isDusk = phase === 'dusk';
    this.lanternGlowMat.emissiveIntensity = isNight ? 1.85 : isDusk ? 1.1 : 0.12;
    this.vendingGlowMat.emissiveIntensity = isNight ? 1.35 : isDusk ? 0.85 : 0.22;
    this.refreshAtmosphereVisibility();
  }

  private refreshAtmosphereVisibility(): void {
    this.godRayGroup.visible = this.quality === 'high' && this.timeOfDay !== 'night';
    this.firefliesPoints.visible = this.quality !== 'low' && this.timeOfDay !== 'day';
  }

  public update(dt: number, elapsed: number, playerPos?: THREE.Vector3): void {
    // 1. Wind sway shader uniform (Medium/High)
    if (this.quality !== 'low') {
      for (let i = 0; i < this.windUniforms.length; i++) {
        this.windUniforms[i].uTime.value = elapsed;
      }
    }

    // 2. Billboard LOD swap beyond 80 m (with 4 m hysteresis)
    if (playerPos) {
      const dist = Math.hypot(playerPos.x - this.hillCenter.x, playerPos.z - this.hillCenter.z);
      if (!this.usingBillboardLod && dist > 84) {
        this.usingBillboardLod = true;
        this.detailedForestGroup.visible = false;
        this.billboardLodMesh.visible = true;
      } else if (this.usingBillboardLod && dist < 78) {
        this.usingBillboardLod = false;
        this.detailedForestGroup.visible = true;
        this.billboardLodMesh.visible = false;
      }
    }

    // 3. Gently drift mist layers
    for (let i = 0; i < this.fogMeshes.length; i++) {
      const m = this.fogMeshes[i];
      const a = (m.userData.baseAngle as number) + elapsed * (m.userData.speed as number);
      const rad = m.userData.rad as number;
      m.position.x = this.field.cx + Math.cos(a) * rad;
      m.position.z = this.field.cz + Math.sin(a) * rad;
    }

    // 4. Night/Dusk fireflies bobbing smoothly along trail
    if (this.firefliesPoints.visible) {
      const posAttr = this.firefliesPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const count = this.fireflyPhase.length;
      for (let i = 0; i < count; i++) {
        const ph = this.fireflyPhase[i];
        arr[i * 3] = this.fireflyBasePos[i * 3] + Math.sin(elapsed * 0.9 + ph) * 0.55;
        arr[i * 3 + 1] = this.fireflyBasePos[i * 3 + 1] + Math.sin(elapsed * 1.45 + ph * 1.3) * 0.35;
        arr[i * 3 + 2] = this.fireflyBasePos[i * 3 + 2] + Math.cos(elapsed * 0.8 + ph * 1.7) * 0.55;
      }
      posAttr.needsUpdate = true;
    }
    void dt;
  }
}
