import * as THREE from 'three';
import { ColliderBox } from '../config';
import { MaterialLibrary } from '../materials';
import { GeometryBatcher } from './geometryUtils';

/**
 * Adds a Japanese vending machine (red or blue) with illuminated drink display texture.
 */
export function addVendingMachine(
  batch: GeometryBatcher,
  mats: MaterialLibrary,
  x: number,
  z: number,
  rotY: number,
  color: 'red' | 'blue' = 'red',
  colliders?: ColliderBox[]
): void {
  const hex = color === 'red' ? '#d9453c' : '#427ec4';
  const bodyMat = mats.toon(hex, `vendBody_${color}`);
  const frontMat = mats.vendingFront(hex);

  const w = 1.05;
  const h = 1.85;
  const d = 0.72;
  batch.addBox(w, h, d, bodyMat, x, h * 0.5, z, 0, rotY, 0, true);
  const nx = Math.sin(rotY);
  const nz = Math.cos(rotY);
  batch.addBox(w - 0.06, h - 0.08, 0.04, frontMat, x + nx * (d * 0.5 + 0.01), h * 0.5, z + nz * (d * 0.5 + 0.01), 0, rotY, 0);

  if (colliders) {
    colliders.push({
      minX: x - 0.55,
      maxX: x + 0.55,
      minY: 0,
      maxY: h,
      minZ: z - 0.55,
      maxZ: z + 0.55,
    });
  }
}

/**
 * Adds a detailed composite 3D Japanese mamachari bicycle parked on a kickstand:
 * torus rubber tires, alloy rims, crossed spokes, curved fenders, step-through tubular steel frame,
 * swept chrome handlebars with rubber grips & brass bell, open wire-grid front basket,
 * brown leather sprung saddle, enclosed chain guard, crank/pedals, headlamp, rear rack & kickstand.
 */
export function addBicycle(
  batch: GeometryBatcher,
  mats: MaterialLibrary,
  x: number,
  z: number,
  rotY: number,
  frameColor = '#5587c4'
): void {
  const tireMat = mats.toon('#23262b', 'bikeTire');
  const rimMat = mats.toon('#d4dce4', 'bikeRim');
  const chromeMat = mats.toon('#e4eaf0', 'bikeChrome');
  const frameMat = mats.toon(frameColor, `bikeFrame_${frameColor}`);
  const basketWireMat = mats.toon('#5e6670', 'bikeBasketWire');
  const seatMat = mats.toon('#5c3b24', 'bikeSeat');
  const gripMat = mats.toon('#25272b', 'bikeGrip');
  const brassMat = mats.toon('#dfb654', 'bikeBrass');
  const lampGlassMat = mats.toon('#fff6d6', 'bikeHeadlamp');
  const reflectorMat = mats.toon('#e03b32', 'bikeReflector');

  // Root transform: parked position (x, 0, z), yaw rotY, subtle natural kickstand lean
  const rootMat = new THREE.Matrix4().compose(
    new THREE.Vector3(x, 0, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, 0)),
    new THREE.Vector3(1, 1, 1)
  );
  const leanMat = new THREE.Matrix4().makeRotationZ(0.065);
  const bikeMat = new THREE.Matrix4().multiplyMatrices(rootMat, leanMat);

  const tmpLocal = new THREE.Matrix4();
  const tmpFinal = new THREE.Matrix4();
  const tmpVecA = new THREE.Vector3();
  const tmpVecB = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();
  const tmpMid = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const upAxis = new THREE.Vector3(0, 1, 0);

  const pushPart = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    lx: number,
    ly: number,
    lz: number,
    rx = 0,
    ry = 0,
    rz = 0,
    outline = false
  ) => {
    tmpLocal.compose(
      new THREE.Vector3(lx, ly, lz),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      new THREE.Vector3(1, 1, 1)
    );
    tmpFinal.multiplyMatrices(bikeMat, tmpLocal);
    geo.applyMatrix4(tmpFinal);
    batch.add(geo, mat, 0, 0, 0, 0, 0, 0, outline);
  };

  const pushTube = (
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    r: number,
    mat: THREE.Material,
    segs = 7
  ) => {
    tmpVecA.set(x0, y0, z0);
    tmpVecB.set(x1, y1, z1);
    tmpDir.subVectors(tmpVecB, tmpVecA);
    const len = tmpDir.length();
    if (len < 0.002) return;
    tmpMid.addVectors(tmpVecA, tmpVecB).multiplyScalar(0.5);
    tmpQuat.setFromUnitVectors(upAxis, tmpDir.normalize());
    tmpLocal.compose(tmpMid, tmpQuat, new THREE.Vector3(1, 1, 1));
    tmpFinal.multiplyMatrices(bikeMat, tmpLocal);
    const geo = new THREE.CylinderGeometry(r, r, len, segs);
    geo.applyMatrix4(tmpFinal);
    batch.add(geo, mat);
  };

  const wheelY = 0.335;
  const frontZ = 0.54;
  const rearZ = -0.54;

  // 1. Front & Rear Spoked Wheels + Tires + Alloy Rims + Curved Fenders
  for (const wz of [frontZ, rearZ]) {
    // Rubber Torus Tire (outer radius 0.305 + 0.030 = 0.335 -> rests flush on y = 0!)
    pushPart(new THREE.TorusGeometry(0.305, 0.03, 8, 20), tireMat, 0, wheelY, wz, 0, Math.PI / 2, 0);
    // Brushed Alloy Rim
    pushPart(new THREE.TorusGeometry(0.272, 0.011, 6, 18), rimMat, 0, wheelY, wz, 0, Math.PI / 2, 0);
    // Center Hub Cylinder
    pushPart(new THREE.CylinderGeometry(0.024, 0.024, 0.072, 10), chromeMat, 0, wheelY, wz, 0, 0, Math.PI / 2);
    // 4 Crossed Stainless Wire Spokes (8 spoke radii)
    for (let s = 0; s < 4; s++) {
      const ang = (s * Math.PI) / 4;
      pushPart(new THREE.CylinderGeometry(0.004, 0.004, 0.53, 4), chromeMat, 0, wheelY, wz, ang, 0, 0);
    }
    // Curved Painted Steel Mudguard / Fender hugging top arc of wheel
    const fenderStart = wz > 0 ? Math.PI * 0.12 : Math.PI * 0.02;
    pushPart(
      new THREE.TorusGeometry(0.342, 0.018, 6, 14, Math.PI * 0.82),
      frameMat,
      0,
      wheelY,
      wz,
      0,
      Math.PI / 2,
      fenderStart
    );
  }

  // 2. Classic Step-Through Mamachari Tubular Frame
  // Head tube
  pushTube(0, 0.64, 0.43, 0, 0.84, 0.37, 0.022, frameMat, 8);
  // Twin front fork blades down to front axle
  pushTube(-0.04, 0.64, 0.43, -0.04, wheelY, frontZ, 0.014, frameMat, 6);
  pushTube(0.04, 0.64, 0.43, 0.04, wheelY, frontZ, 0.014, frameMat, 6);
  // Graceful double curved step-through down tubes (head tube -> mid bend -> bottom bracket)
  pushTube(0, 0.78, 0.39, 0, 0.52, 0.16, 0.017, frameMat, 7);
  pushTube(0, 0.52, 0.16, 0, 0.31, -0.04, 0.017, frameMat, 7);
  pushTube(0, 0.67, 0.42, 0, 0.43, 0.18, 0.014, frameMat, 7);
  pushTube(0, 0.43, 0.18, 0, 0.31, -0.04, 0.014, frameMat, 7);
  // Seat tube (bottom bracket -> seat collar)
  pushTube(0, 0.31, -0.04, 0, 0.74, -0.22, 0.018, frameMat, 8);
  // Twin rear stays (chain stays & seat stays to rear axle)
  for (const sx of [-0.042, 0.042]) {
    pushTube(sx * 0.6, 0.31, -0.04, sx, wheelY, rearZ, 0.011, frameMat, 6);
    pushTube(sx * 0.5, 0.70, -0.20, sx, wheelY, rearZ, 0.011, frameMat, 6);
  }

  // 3. Enclosed Painted Chain Guard + Crankset & Pedals
  pushPart(new THREE.CylinderGeometry(0.088, 0.088, 0.032, 12), frameMat, -0.052, 0.31, -0.04, 0, 0, Math.PI / 2);
  pushPart(new THREE.BoxGeometry(0.032, 0.11, 0.52), frameMat, -0.052, 0.32, -0.29);
  pushPart(new THREE.CylinderGeometry(0.048, 0.048, 0.032, 10), frameMat, -0.052, wheelY, rearZ, 0, 0, Math.PI / 2);
  // Crank arms + black flat pedals
  pushTube(0.05, 0.31, -0.04, 0.08, 0.18, -0.01, 0.011, chromeMat, 6);
  pushPart(new THREE.BoxGeometry(0.085, 0.022, 0.065), gripMat, 0.12, 0.18, -0.01);
  pushTube(-0.06, 0.31, -0.04, -0.09, 0.44, -0.07, 0.011, chromeMat, 6);
  pushPart(new THREE.BoxGeometry(0.085, 0.022, 0.065), gripMat, -0.13, 0.44, -0.07);

  // 4. Swept Chrome Cruiser Handlebars, Rubber Grips, Brake Levers & Brass Bell
  pushTube(0, 0.84, 0.37, 0, 0.99, 0.33, 0.014, chromeMat, 8); // Stem
  pushTube(-0.22, 1.00, 0.32, 0.22, 1.00, 0.32, 0.013, chromeMat, 8); // Center bar
  // Swept-back grip bars
  pushTube(-0.22, 1.00, 0.32, -0.28, 0.98, 0.17, 0.013, chromeMat, 7);
  pushTube(0.22, 1.00, 0.32, 0.28, 0.98, 0.17, 0.013, chromeMat, 7);
  // Black textured rubber grips + brake levers
  pushTube(-0.24, 0.993, 0.27, -0.285, 0.978, 0.16, 0.019, gripMat, 8);
  pushTube(0.24, 0.993, 0.27, 0.285, 0.978, 0.16, 0.019, gripMat, 8);
  pushTube(-0.23, 0.97, 0.26, -0.27, 0.95, 0.19, 0.006, chromeMat, 5);
  pushTube(0.23, 0.97, 0.26, 0.27, 0.95, 0.19, 0.006, chromeMat, 5);
  // Shiny brass bell dome on right bar
  pushPart(new THREE.SphereGeometry(0.024, 8, 6), brassMat, -0.17, 1.022, 0.31);

  // 5. Open Wire-Grid Front Shopping Basket (transparent lattice, NOT a solid box!)
  const bCx = 0;
  const bCy = 0.77;
  const bCz = 0.56;
  const bW = 0.32;
  const bH = 0.22;
  const bD = 0.24;
  // Solid bottom basket floor tray
  pushPart(new THREE.BoxGeometry(bW - 0.02, 0.016, bD - 0.02), basketWireMat, bCx, bCy - bH * 0.5, bCz);
  // Top rim & mid-rail wire rectangles
  for (const ry of [bCy + bH * 0.5, bCy + 0.01]) {
    pushTube(-bW * 0.5, ry, bCz - bD * 0.5, bW * 0.5, ry, bCz - bD * 0.5, 0.007, basketWireMat, 5);
    pushTube(-bW * 0.5, ry, bCz + bD * 0.5, bW * 0.5, ry, bCz + bD * 0.5, 0.007, basketWireMat, 5);
    pushTube(-bW * 0.5, ry, bCz - bD * 0.5, -bW * 0.5, ry, bCz + bD * 0.5, 0.007, basketWireMat, 5);
    pushTube(bW * 0.5, ry, bCz - bD * 0.5, bW * 0.5, ry, bCz + bD * 0.5, 0.007, basketWireMat, 5);
  }
  // Vertical corner & intermediate wire ribs
  for (const bx of [-bW * 0.5, 0, bW * 0.5]) {
    pushTube(bx, bCy - bH * 0.5, bCz + bD * 0.5, bx, bCy + bH * 0.5, bCz + bD * 0.5, 0.006, basketWireMat, 5);
    pushTube(bx, bCy - bH * 0.5, bCz - bD * 0.5, bx, bCy + bH * 0.5, bCz - bD * 0.5, 0.006, basketWireMat, 5);
  }
  for (const bx of [-bW * 0.5, bW * 0.5]) {
    pushTube(bx, bCy - bH * 0.5, bCz, bx, bCy + bH * 0.5, bCz, 0.006, basketWireMat, 5);
  }
  // Chrome basket support strut to front hub
  pushTube(0, bCy - bH * 0.5, bCz - 0.02, 0, 0.64, 0.43, 0.008, chromeMat, 5);

  // 6. Brown Leather Sprung Saddle + Chrome Seatpost
  pushTube(0, 0.72, -0.21, 0, 0.85, -0.25, 0.013, chromeMat, 7);
  pushPart(new THREE.BoxGeometry(0.18, 0.052, 0.16), seatMat, 0, 0.88, -0.29);
  pushPart(new THREE.BoxGeometry(0.095, 0.044, 0.13), seatMat, 0, 0.875, -0.18);
  for (const sx of [-0.045, 0.045]) {
    pushPart(new THREE.CylinderGeometry(0.015, 0.015, 0.045, 6), chromeMat, sx, 0.835, -0.32);
  }

  // 7. Chrome Rear Luggage Rack, Dynamo Headlamp, Red Tail Reflector & Grounded Kickstand
  // Rear luggage rack deck & support stays
  for (const rx of [-0.085, 0.085]) {
    pushTube(rx, 0.71, -0.33, rx, 0.71, -0.78, 0.009, chromeMat, 6);
    pushTube(rx, 0.71, -0.72, rx * 0.52, wheelY, rearZ, 0.008, chromeMat, 5);
  }
  for (const rz of [-0.36, -0.56, -0.76]) {
    pushTube(-0.085, 0.71, rz, 0.085, 0.71, rz, 0.008, chromeMat, 5);
  }
  // Front chrome dynamo headlamp + lens
  pushPart(new THREE.CylinderGeometry(0.032, 0.024, 0.075, 10), chromeMat, 0.055, 0.62, 0.52, Math.PI / 2, 0, 0);
  pushPart(new THREE.CylinderGeometry(0.029, 0.029, 0.012, 10), lampGlassMat, 0.055, 0.62, 0.56, Math.PI / 2, 0, 0);
  // Red rear reflector on rear fender
  pushPart(new THREE.CylinderGeometry(0.022, 0.022, 0.018, 8), reflectorMat, 0, 0.45, -0.87, Math.PI / 2, 0, 0);
  // Angled metal kickstand touching y = 0 flush!
  pushTube(0.04, wheelY, rearZ, 0.19, 0.005, rearZ - 0.12, 0.009, chromeMat, 6);
}

/**
 * Adds a classic Japanese red street postbox (yuubin posuto).
 */
export function addPostbox(
  batch: GeometryBatcher,
  mats: MaterialLibrary,
  x: number,
  z: number,
  rotY = 0
): void {
  const redMat = mats.toon('#d93b32', 'postboxRed');
  const darkMat = mats.toon('#2d2b2a', 'postSlot');
  batch.addCylinder(0.12, 0.14, 0.75, 8, redMat, x, 0.375, z);
  batch.addBox(0.46, 0.62, 0.42, redMat, x, 1.02, z, 0, rotY, 0, true);
  batch.addBox(0.52, 0.08, 0.48, redMat, x, 1.35, z, 0, rotY, 0);
  batch.addBox(0.28, 0.06, 0.05, darkMat, x + Math.sin(rotY) * 0.21, 1.15, z + Math.cos(rotY) * 0.21, 0, rotY, 0);
}

/**
 * Adds a Japanese neighborhood garbage collection station (blue bird-net over yellow bags).
 */
export function addGarbageStation(
  batch: GeometryBatcher,
  mats: MaterialLibrary,
  x: number,
  z: number,
  rotY = 0
): void {
  const bagMat = mats.toon('#efe6a8', 'trashBag');
  const netMat = mats.toon('#4789c7', 'trashNet');
  const signMat = mats.toon('#e8e4d8', 'trashSign');
  batch.addBox(1.2, 0.55, 0.85, netMat, x, 0.28, z, 0, rotY, 0, true);
  batch.addBox(0.45, 0.42, 0.45, bagMat, x - 0.25, 0.22, z, 0, rotY + 0.3, 0);
  batch.addBox(0.42, 0.38, 0.42, bagMat, x + 0.28, 0.2, z + 0.1, 0, rotY - 0.2, 0);
  batch.addBox(0.5, 0.35, 0.05, signMat, x, 0.85, z - 0.45, 0, rotY, 0);
}

/**
 * Adds a cartoon Japanese sedan or kei-car (e.g. Suneo's purple sedan 4.2x1.8x1.4m).
 */
export function addCartoonCar(
  batch: GeometryBatcher,
  mats: MaterialLibrary,
  x: number,
  z: number,
  rotY: number,
  bodyColor: string,
  isKei = false,
  colliders?: ColliderBox[]
): void {
  const len = isKei ? 3.2 : 4.2;
  const wid = isKei ? 1.55 : 1.8;
  const h = isKei ? 1.5 : 1.4;

  const paintMat = mats.toon(bodyColor, `car_${bodyColor}`);
  const glassMat = mats.windowGlass('#99c3e0');
  const tireMat = mats.toon('#2d3036', 'carTire');
  const hubMat = mats.toon('#d8dde3', 'carHub');
  const lampMat = mats.toon('#fff5c0', 'headlight');
  const tailMat = mats.toon('#e0483e', 'taillight');

  const fx = Math.sin(rotY);
  const fz = Math.cos(rotY);
  const rx = Math.cos(rotY);
  const rz = -Math.sin(rotY);

  batch.addBox(wid, 0.58, len, paintMat, x, 0.52, z, 0, rotY, 0, true);
  const cabLen = isKei ? len * 0.68 : len * 0.52;
  const cabOff = isKei ? -0.15 : -0.22;
  batch.addBox(wid - 0.18, h - 0.72, cabLen, paintMat, x + fx * cabOff, 0.82 + (h - 0.72) * 0.5, z + fz * cabOff, 0, rotY, 0, true);
  batch.addBox(wid - 0.14, (h - 0.78) * 0.74, cabLen - 0.14, glassMat, x + fx * cabOff, 0.82 + (h - 0.72) * 0.52, z + fz * cabOff, 0, rotY, 0);
  batch.addBox(wid - 0.24, (h - 0.78) * 0.74, cabLen + 0.04, glassMat, x + fx * cabOff, 0.82 + (h - 0.72) * 0.52, z + fz * cabOff, 0, rotY, 0);

  const wheelZ = len * 0.32;
  const wheelX = wid * 0.48;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const wx = x + rx * sx * wheelX + fx * sz * wheelZ;
      const wz = z + rz * sx * wheelX + fz * sz * wheelZ;
      batch.addCylinder(0.3, 0.3, 0.22, 10, tireMat, wx, 0.3, wz, 0, rotY, Math.PI / 2);
      batch.addCylinder(0.16, 0.16, 0.24, 8, hubMat, wx, 0.3, wz, 0, rotY, Math.PI / 2);
    }
  }

  for (const sx of [-1, 1]) {
    batch.addBox(0.3, 0.16, 0.06, lampMat, x + rx * sx * (wid * 0.34) + fx * (len * 0.5), 0.58, z + rz * sx * (wid * 0.34) + fz * (len * 0.5), 0, rotY, 0);
    batch.addBox(0.32, 0.16, 0.06, tailMat, x + rx * sx * (wid * 0.34) - fx * (len * 0.5), 0.58, z + rz * sx * (wid * 0.34) - fz * (len * 0.5), 0, rotY, 0);
  }

  if (colliders) {
    const cosR = Math.abs(Math.cos(rotY));
    const sinR = Math.abs(Math.sin(rotY));
    const hx = (wid * cosR + len * sinR) * 0.5;
    const hz = (wid * sinR + len * cosR) * 0.5;
    colliders.push({
      minX: x - hx,
      maxX: x + hx,
      minY: 0,
      maxY: h,
      minZ: z - hz,
      maxZ: z + hz,
    });
  }
}

/**
 * Adds a stone Japanese garden lantern (toro) for shrines and Suneo's koi garden.
 */
export function addStoneLantern(
  batch: GeometryBatcher,
  mats: MaterialLibrary,
  x: number,
  y: number,
  z: number,
  scale = 1.0
): void {
  const stoneMat = mats.toon('#b5b2a8', 'stoneLantern');
  const glowMat = mats.toon('#fff0b5', 'lanternGlow');
  batch.addBox(0.55 * scale, 0.2 * scale, 0.55 * scale, stoneMat, x, y + 0.1 * scale, z, 0, 0, 0, true);
  batch.addCylinder(0.14 * scale, 0.18 * scale, 0.72 * scale, 6, stoneMat, x, y + 0.56 * scale, z);
  batch.addBox(0.42 * scale, 0.38 * scale, 0.42 * scale, glowMat, x, y + 1.06 * scale, z);
  batch.addBox(0.48 * scale, 0.08 * scale, 0.48 * scale, stoneMat, x, y + 0.88 * scale, z);
  batch.addCylinder(0.1 * scale, 0.52 * scale, 0.3 * scale, 4, stoneMat, x, y + 1.38 * scale, z, 0, Math.PI / 4, 0, true);
}

