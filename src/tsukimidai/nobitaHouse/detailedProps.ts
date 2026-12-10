import * as THREE from 'three';
import { NobitaTextureLibrary } from './textures';

/**
 * Blender-grade procedural sculpted 3D prop builders for Nobita's House interior.
 * Uses LatheGeometry, beveled ExtrudeGeometry, TubeGeometry along CatmullRomCurve3,
 * and MeshPhysicalMaterial (clearcoat porcelain, glazed tile, chrome, water, glass)
 * so every room fixture & furniture piece reads with rich anime craftsmanship—zero plain boxes.
 */

function makePorcelain(hex = '#f8f8f5', roughness = 0.14): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: hex,
    roughness,
    metalness: 0.02,
    clearcoat: 0.92,
    clearcoatRoughness: 0.08,
  });
}

function makeChrome(hex = '#dde3ea', roughness = 0.14): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: hex,
    roughness,
    metalness: 0.92,
  });
}

function makeRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const cr = Math.min(r, hw * 0.9, hh * 0.9);
  const s = new THREE.Shape();
  s.moveTo(-hw + cr, -hh);
  s.lineTo(hw - cr, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + cr);
  s.lineTo(hw, hh - cr);
  s.quadraticCurveTo(hw, hh, hw - cr, hh);
  s.lineTo(-hw + cr, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - cr);
  s.lineTo(-hw, -hh + cr);
  s.quadraticCurveTo(-hw, -hh, -hw + cr, -hh);
  return s;
}

function makeBeveledBlock(
  w: number,
  h: number,
  d: number,
  radius: number,
  bevel: number,
  mat: THREE.Material
): THREE.Mesh {
  const shape = makeRoundedRectShape(Math.max(0.02, w - bevel * 2), Math.max(0.02, h - bevel * 2), radius);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.01, d - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 8,
  });
  geo.center();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function makeTube(
  pts: Array<[number, number, number]>,
  radius: number,
  mat: THREE.Material,
  tubularSegments = 20,
  radialSegments = 8
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  const geo = new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, false);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function addM(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  rx = 0,
  ry = 0,
  rz = 0
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

// ============================================================================
// 1. SCULPTED JAPANESE CERAMIC TOILET (Lathe bowl, beveled seat/lid, cistern, lever, TP, mat)
// ============================================================================
export function buildSculptedToilet(g: THREE.Group, tex: NobitaTextureLibrary): void {
  const porcelain = makePorcelain('#fafaf6', 0.13);
  const porcelainInner = makePorcelain('#e8eef2', 0.18);
  const chrome = makeChrome('#dce3eb', 0.12);
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: '#9ee0f2',
    roughness: 0.05,
    metalness: 0.0,
    transmission: 0.25,
    transparent: true,
    opacity: 0.85,
    clearcoat: 1.0,
  });

  // 1A. Flared pedestal & S-trap base + curved ceramic bowl via LatheGeometry (scaled oval in Z)
  const bowlProfile: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.145, 0.0),
    new THREE.Vector2(0.15, 0.03),
    new THREE.Vector2(0.118, 0.075),
    new THREE.Vector2(0.105, 0.16),
    new THREE.Vector2(0.138, 0.24),
    new THREE.Vector2(0.175, 0.33),
    new THREE.Vector2(0.186, 0.385),
    new THREE.Vector2(0.182, 0.405),
    new THREE.Vector2(0.152, 0.405),
    new THREE.Vector2(0.145, 0.375),
    new THREE.Vector2(0.118, 0.275),
    new THREE.Vector2(0.068, 0.195),
    new THREE.Vector2(0.0, 0.18),
  ];
  const bowlGeo = new THREE.LatheGeometry(bowlProfile, 24);
  const bowlMesh = addM(g, bowlGeo, porcelain, 0, 0, -0.09);
  bowlMesh.scale.set(1.0, 1.0, 1.24);

  // Inner ceramic throat shadow + clear water pool inside bowl
  const waterDisc = addM(g, new THREE.CircleGeometry(0.105, 20), waterMat, 0, 0.235, -0.1, -Math.PI / 2);
  waterDisc.scale.set(1.0, 1.18, 1.0);
  // Subtle curved rear pedestal shroud joining bowl to cistern
  const rearShroud = makeBeveledBlock(0.24, 0.38, 0.24, 0.05, 0.015, porcelain);
  rearShroud.position.set(0, 0.19, 0.12);
  g.add(rearShroud);

  // 1B. Contoured beveled oval toilet seat ring (ExtrudeGeometry with elliptical cutout!)
  const seatShape = new THREE.Shape();
  seatShape.absellipse(0, 0, 0.182, 0.222, 0, Math.PI * 2, false, 0);
  const seatHole = new THREE.Path();
  seatHole.absellipse(0, -0.008, 0.116, 0.15, 0, Math.PI * 2, true, 0);
  seatShape.holes.push(seatHole);
  const seatGeo = new THREE.ExtrudeGeometry(seatShape, {
    depth: 0.018,
    bevelEnabled: true,
    bevelThickness: 0.009,
    bevelSize: 0.009,
    bevelSegments: 3,
    curveSegments: 22,
  });
  seatGeo.rotateX(Math.PI / 2);
  addM(g, seatGeo, porcelain, 0, 0.432, -0.095);

  // 1C. Slightly propped open rounded toilet lid (leaning cleanly back against cistern)
  const lidShape = new THREE.Shape();
  lidShape.absellipse(0, 0, 0.182, 0.215, 0, Math.PI * 2, false, 0);
  const lidGeo = new THREE.ExtrudeGeometry(lidShape, {
    depth: 0.014,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 3,
    curveSegments: 22,
  });
  const lidMesh = addM(g, lidGeo, porcelainInner, 0, 0.63, 0.115, -0.14, 0, 0);
  // Twin chrome hinge cylinders
  addM(g, new THREE.CylinderGeometry(0.012, 0.012, 0.045, 10), chrome, -0.085, 0.426, 0.095, 0, 0, Math.PI / 2);
  addM(g, new THREE.CylinderGeometry(0.012, 0.012, 0.045, 10), chrome, 0.085, 0.426, 0.095, 0, 0, Math.PI / 2);
  void lidMesh;

  // 1D. Sculpted rounded ceramic water cistern tank + overhanging hand-wash basin lid (classic Japanese toilet!)
  const tank = makeBeveledBlock(0.41, 0.44, 0.2, 0.045, 0.016, porcelain);
  tank.position.set(0, 0.62, 0.23);
  g.add(tank);
  // Overhanging rounded cistern top lid with subtle recessed Japanese hand-wash bowl & tiny chrome spout!
  const tankLid = makeBeveledBlock(0.44, 0.045, 0.225, 0.045, 0.012, porcelain);
  tankLid.position.set(0, 0.855, 0.23);
  g.add(tankLid);
  const topBasin = addM(g, new THREE.CylinderGeometry(0.095, 0.065, 0.018, 16), porcelainInner, 0, 0.875, 0.23);
  topBasin.scale.set(1.35, 1, 0.82);
  // Tiny chrome gooseneck refill faucet on top of Japanese tank!
  g.add(
    makeTube(
      [
        [0, 0.87, 0.305],
        [0, 0.96, 0.3],
        [0, 0.985, 0.265],
        [0, 0.955, 0.235],
      ],
      0.01,
      chrome,
      14,
      8
    )
  );
  // Chrome side flush lever (right side)
  addM(g, new THREE.CylinderGeometry(0.016, 0.018, 0.025, 10), chrome, 0.215, 0.77, 0.19, 0, 0, Math.PI / 2);
  g.add(
    makeTube(
      [
        [0.22, 0.77, 0.19],
        [0.245, 0.77, 0.155],
        [0.245, 0.755, 0.105],
      ],
      0.008,
      chrome,
      10,
      8
    )
  );
  // Braided water supply pipe & chrome angle valve from wall to cistern
  g.add(
    makeTube(
      [
        [-0.24, 0.24, 0.36],
        [-0.24, 0.26, 0.27],
        [-0.16, 0.36, 0.24],
        [-0.12, 0.42, 0.23],
      ],
      0.009,
      chrome,
      14,
      8
    )
  );
  addM(g, new THREE.CylinderGeometry(0.022, 0.022, 0.025, 10), chrome, -0.24, 0.24, 0.355, Math.PI / 2);

  // Ceramic toilet brush holder tucked in back-right corner (tight within porcelain footprint)
  addM(g, new THREE.CylinderGeometry(0.05, 0.056, 0.18, 14), porcelainInner, 0.25, 0.09, 0.22);
  addM(g, new THREE.CylinderGeometry(0.01, 0.01, 0.32, 8), chrome, 0.25, 0.24, 0.22);
}

/** Non-blocking Toilet room floor mat & side wall TP holder (kept walkable so players can stand on the mat). */
export function buildSculptedToiletAccessories(g: THREE.Group, tex: NobitaTextureLibrary): void {
  const chrome = makeChrome('#dce3eb', 0.12);
  // Toilet Paper Holder + Sculpted Paper Roll on left wall side
  const tpGroup = new THREE.Group();
  tpGroup.position.set(-0.56, 0.72, -0.14);
  const holderPlate = makeBeveledBlock(0.022, 0.09, 0.15, 0.012, 0.004, chrome);
  tpGroup.add(holderPlate);
  const flap = makeBeveledBlock(0.11, 0.01, 0.135, 0.01, 0.003, chrome);
  flap.position.set(0.06, 0.055, 0);
  flap.rotation.z = -0.18;
  tpGroup.add(flap);
  addM(tpGroup, new THREE.CylinderGeometry(0.054, 0.054, 0.112, 16), tex.solid('#fbfaf4', 0.88), 0.06, -0.01, 0, Math.PI / 2);
  addM(tpGroup, new THREE.CylinderGeometry(0.02, 0.02, 0.116, 12), tex.solid('#9e7e5c', 0.9), 0.06, -0.01, 0, Math.PI / 2);
  const sheet = makeBeveledBlock(0.006, 0.13, 0.108, 0.002, 0.001, tex.solid('#fbfaf4', 0.9));
  sheet.position.set(0.112, -0.075, 0);
  tpGroup.add(sheet);
  g.add(tpGroup);

  // Soft sage-green woven toilet mat around base (walkable)
  const matShape = makeRoundedRectShape(0.62, 0.56, 0.1);
  const matGeo = new THREE.ExtrudeGeometry(matShape, {
    depth: 0.012,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.006,
    bevelSegments: 2,
  });
  matGeo.rotateX(Math.PI / 2);
  addM(g, matGeo, tex.solid('#95bf99', 0.94), 0, 0.014, -0.28);
}

// ============================================================================
// 2. SCULPTED HOLLOW JAPANESE OFURO BATHTUB (Recessed inner basin, rim, seat, steaming water, hinoki cover)
// ============================================================================
export function buildSculptedOfuroBathtub(g: THREE.Group, tex: NobitaTextureLibrary): void {
  const tubAcrylic = makePorcelain('#f6f8f8', 0.14);
  const tubApron = makePorcelain('#e4eff4', 0.2);
  const hinoki = tex.solid('#e0be86', 0.58);
  const hinokiDark = tex.solid('#b88f54', 0.65);
  const chrome = makeChrome('#dce3ea', 0.12);
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: '#6ecde6',
    roughness: 0.06,
    metalness: 0.0,
    transparent: true,
    opacity: 0.78,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
  });

  // 2A. Outer Tub Shell (HOLLOW extruded walls so you see straight down into the deep basin!)
  const W = 1.28;
  const D = 1.24;
  const H = 0.62;
  const wallT = 0.085;

  const tubWallShape = makeRoundedRectShape(W, D, 0.12);
  const innerCavity = makeRoundedRectShape(W - wallT * 2, D - wallT * 2, 0.11);
  tubWallShape.holes.push(innerCavity);

  const tubShellGeo = new THREE.ExtrudeGeometry(tubWallShape, {
    depth: H - 0.06,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.022,
    bevelSegments: 4,
    curveSegments: 12,
  });
  tubShellGeo.rotateX(-Math.PI / 2);
  addM(g, tubShellGeo, tubAcrylic, 0, 0.03, 0);

  // Subtle decorative aqua front apron panel with beveled molding
  const apron = makeBeveledBlock(0.03, H - 0.1, D - 0.12, 0.02, 0.008, tubApron);
  apron.position.set(-W * 0.5 - 0.008, H * 0.5, 0);
  g.add(apron);

  // Floor bottom of tub + curved interior Japanese soaking seat ledge (at back-right inside tub)
  const floorSlab = makeBeveledBlock(W - 0.08, 0.07, D - 0.08, 0.06, 0.01, tubAcrylic);
  floorSlab.position.set(0, 0.045, 0);
  g.add(floorSlab);

  const innerBench = makeBeveledBlock(W - wallT * 2 - 0.02, 0.22, 0.34, 0.04, 0.018, tubAcrylic);
  innerBench.position.set(0, 0.17, 0.35);
  g.add(innerBench);

  // Stainless drain ring & overflow plate inside tub
  addM(g, new THREE.CylinderGeometry(0.042, 0.042, 0.012, 16), chrome, -0.18, 0.085, -0.22);
  addM(g, new THREE.TorusGeometry(0.024, 0.005, 8, 16), chrome, -0.44, 0.5, -0.22, 0, Math.PI / 2);

  // Translucent shimmering clearcoat hot bath water surface filling deep inside the hollow basin!
  const waterShape = makeRoundedRectShape(W - wallT * 2 + 0.02, D - wallT * 2 + 0.02, 0.1);
  const waterGeo = new THREE.ShapeGeometry(waterShape, 12);
  waterGeo.rotateX(-Math.PI / 2);
  addM(g, waterGeo, waterMat, 0, 0.49, 0);

  // 2B. Wall-mounted Chrome Tub Filler Spout + Temperature Mixer Valve on tub rim/back
  const spoutBase = makeBeveledBlock(0.18, 0.065, 0.055, 0.015, 0.006, chrome);
  spoutBase.position.set(0.05, H + 0.18, D * 0.5 - 0.03);
  g.add(spoutBase);
  g.add(
    makeTube(
      [
        [0.05, H + 0.18, D * 0.5 - 0.04],
        [0.05, H + 0.17, D * 0.5 - 0.17],
        [0.05, H + 0.13, D * 0.5 - 0.21],
      ],
      0.015,
      chrome,
      12,
      8
    )
  );
  addM(g, new THREE.CylinderGeometry(0.024, 0.024, 0.035, 12), chrome, -0.05, H + 0.18, D * 0.5 - 0.05, Math.PI / 2);
  addM(g, new THREE.CylinderGeometry(0.024, 0.024, 0.035, 12), chrome, 0.15, H + 0.18, D * 0.5 - 0.05, Math.PI / 2);

  // 2C. Rolled Slatted Hinoki Wood Bath Cover (futa) resting neatly across the right/back edge of the tub
  for (let i = 0; i < 6; i++) {
    const slat = makeBeveledBlock(W + 0.04, 0.018, 0.042, 0.006, 0.003, i % 2 === 0 ? hinoki : hinokiDark);
    slat.position.set(0, H + 0.025, 0.34 + i * 0.048);
    g.add(slat);
  }
  // Cute floating yellow rubber duck on the bath water!
  const duckYellow = tex.solid('#f7cf3e', 0.32);
  const duckBody = addM(g, new THREE.SphereGeometry(0.048, 12, 10), duckYellow, -0.18, 0.505, -0.1);
  duckBody.scale.set(1.25, 0.85, 0.95);
  addM(g, new THREE.SphereGeometry(0.03, 12, 10), duckYellow, -0.23, 0.545, -0.1);
  addM(g, new THREE.ConeGeometry(0.012, 0.025, 8), tex.solid('#e86d28', 0.4), -0.265, 0.54, -0.1, 0, 0, Math.PI / 2);

}

/** Walkable slatted hinoki wood bath duckboard (sunoko) placed right outside the tub step-in side. */
export function buildSculptedBathDuckboard(g: THREE.Group, tex: NobitaTextureLibrary): void {
  const hinoki = tex.solid('#e0be86', 0.58);
  const hinokiDark = tex.solid('#b88f54', 0.65);
  for (let i = 0; i < 6; i++) {
    const plank = makeBeveledBlock(0.075, 0.022, 0.92, 0.008, 0.004, hinoki);
    plank.position.set(-0.22 + i * 0.088, 0.022, 0);
    g.add(plank);
  }
  addM(g, new THREE.BoxGeometry(0.52, 0.014, 0.05), hinokiDark, 0, 0.007, -0.3);
  addM(g, new THREE.BoxGeometry(0.52, 0.014, 0.05), hinokiDark, 0, 0.007, 0.3);
}

// ============================================================================
// 3. SCULPTED JAPANESE BATHROOM WASH AREA (Chrome mixer + flexible hose + shower head + mirror + bottles + stool + oke)
// ============================================================================
export function buildSculptedBathWashArea(g: THREE.Group, tex: NobitaTextureLibrary): void {
  const chrome = makeChrome('#dde3ea', 0.12);
  const porcelain = makePorcelain('#f6f8f8', 0.16);
  const mirrorMat = new THREE.MeshPhysicalMaterial({
    color: '#d4eaf5',
    roughness: 0.06,
    metalness: 0.88,
    clearcoat: 1.0,
  });

  // 3A. Wall-mounted Chrome Thermostatic Mixer Bar + Twin Knobs + Spout
  const wallZ = 0.34;
  addM(g, new THREE.CylinderGeometry(0.024, 0.024, 0.28, 14), chrome, 0, 0.78, wallZ - 0.06, 0, 0, Math.PI / 2);
  addM(g, new THREE.CylinderGeometry(0.028, 0.028, 0.04, 14), chrome, -0.15, 0.78, wallZ - 0.06, 0, 0, Math.PI / 2);
  addM(g, new THREE.CylinderGeometry(0.028, 0.028, 0.04, 14), chrome, 0.15, 0.78, wallZ - 0.06, 0, 0, Math.PI / 2);
  // Red/Blue temperature indicator rings
  addM(g, new THREE.TorusGeometry(0.024, 0.004, 6, 14), tex.solid('#de4840', 0.4), -0.14, 0.78, wallZ - 0.06, 0, Math.PI / 2);
  addM(g, new THREE.TorusGeometry(0.024, 0.004, 6, 14), tex.solid('#3a84d6', 0.4), 0.14, 0.78, wallZ - 0.06, 0, Math.PI / 2);
  // Lower swivel bath-washing spout
  g.add(
    makeTube(
      [
        [0, 0.77, wallZ - 0.07],
        [0, 0.75, wallZ - 0.21],
        [0, 0.71, wallZ - 0.24],
      ],
      0.013,
      chrome,
      10,
      8
    )
  );

  // 3B. Vertical Chrome Shower Slide Rail + Curved Flexible Shower Hose (TubeGeometry!) + Sculpted Shower Head
  addM(g, new THREE.CylinderGeometry(0.012, 0.012, 1.05, 10), chrome, 0.32, 1.38, wallZ - 0.06);
  addM(g, new THREE.CylinderGeometry(0.024, 0.024, 0.06, 10), chrome, 0.32, 1.88, wallZ - 0.03, Math.PI / 2);
  addM(g, new THREE.CylinderGeometry(0.024, 0.024, 0.06, 10), chrome, 0.32, 0.88, wallZ - 0.03, Math.PI / 2);
  // Flexible hanging hose looping gracefully down and up to shower head handle
  g.add(
    makeTube(
      [
        [0.12, 0.75, wallZ - 0.07],
        [0.16, 0.52, wallZ - 0.11],
        [0.24, 0.38, wallZ - 0.13],
        [0.32, 0.56, wallZ - 0.12],
        [0.34, 1.12, wallZ - 0.11],
        [0.32, 1.56, wallZ - 0.11],
      ],
      0.011,
      chrome,
      24,
      8
    )
  );
  // Sculpted Shower Head (handle + flared LatheGeometry spray nozzle face)
  const showerHead = new THREE.Group();
  showerHead.position.set(0.32, 1.66, wallZ - 0.14);
  showerHead.rotation.x = 0.52;
  addM(showerHead, new THREE.CylinderGeometry(0.015, 0.012, 0.16, 10), porcelain, 0, -0.05, 0);
  const headBell = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.015, 0.0),
      new THREE.Vector2(0.022, 0.03),
      new THREE.Vector2(0.058, 0.07),
      new THREE.Vector2(0.058, 0.085),
      new THREE.Vector2(0.0, 0.085),
    ],
    18
  );
  addM(showerHead, headBell, porcelain, 0, 0.02, 0);
  addM(showerHead, new THREE.CircleGeometry(0.052, 16), chrome, 0, 0.106, 0, -Math.PI / 2);
  g.add(showerHead);

  // 3C. Beveled Bath Mirror + Lower Toiletries Shelf + LatheGeometry Pump Bottles (Shampoo, Conditioner, Soap)
  const mirrorFrame = makeBeveledBlock(0.48, 0.62, 0.03, 0.025, 0.008, porcelain);
  mirrorFrame.position.set(-0.04, 1.44, wallZ - 0.01);
  g.add(mirrorFrame);
  addM(g, new THREE.PlaneGeometry(0.42, 0.56), mirrorMat, -0.04, 1.44, wallZ - 0.028, 0, Math.PI);

  const caddyShelf = makeBeveledBlock(0.48, 0.022, 0.14, 0.015, 0.005, porcelain);
  caddyShelf.position.set(-0.04, 0.98, wallZ - 0.08);
  g.add(caddyShelf);

  const bottleProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.034, 0.0),
    new THREE.Vector2(0.038, 0.03),
    new THREE.Vector2(0.036, 0.13),
    new THREE.Vector2(0.016, 0.165),
    new THREE.Vector2(0.016, 0.185),
    new THREE.Vector2(0.0, 0.185),
  ];
  const bottleGeo = new THREE.LatheGeometry(bottleProfile, 14);
  const bottleSpecs: Array<[number, string]> = [
    [-0.18, '#5bb5b0'],
    [-0.07, '#f2b85c'],
    [0.04, '#e98da4'],
  ];
  for (const [bx, col] of bottleSpecs) {
    addM(g, bottleGeo, makePorcelain(col, 0.25), bx, 0.99, wallZ - 0.08);
    // Pump nozzle
    addM(g, new THREE.CylinderGeometry(0.006, 0.006, 0.035, 8), porcelain, bx, 1.19, wallZ - 0.08);
    addM(g, new THREE.BoxGeometry(0.012, 0.012, 0.04), porcelain, bx, 1.205, wallZ - 0.1);
  }

  // 3D. Sculpted Japanese Bath Stool (furo-isu with curved arched legs & seat hole) + Hollow Wash Bucket (oke)
  const stoolMat = makePorcelain('#7bb8e6', 0.26);
  const stoolGroup = new THREE.Group();
  stoolGroup.position.set(-0.18, 0, -0.26);
  // Curved arched U-body of classic Japanese bath stool
  const stoolSeat = makeBeveledBlock(0.34, 0.036, 0.25, 0.04, 0.012, stoolMat);
  stoolSeat.position.set(0, 0.24, 0);
  stoolGroup.add(stoolSeat);
  const legL = makeBeveledBlock(0.045, 0.24, 0.23, 0.015, 0.008, stoolMat);
  legL.position.set(-0.14, 0.12, 0);
  legL.rotation.z = -0.09;
  stoolGroup.add(legL);
  const legR = makeBeveledBlock(0.045, 0.24, 0.23, 0.015, 0.008, stoolMat);
  legR.position.set(0.14, 0.12, 0);
  legR.rotation.z = 0.09;
  stoolGroup.add(legR);
  g.add(stoolGroup);

  // Hollow Sculpted Japanese Wash Basin / Bucket (oke) via LatheGeometry
  const okeProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.105, 0.0),
    new THREE.Vector2(0.138, 0.11),
    new THREE.Vector2(0.15, 0.125),
    new THREE.Vector2(0.132, 0.125),
    new THREE.Vector2(0.124, 0.105),
    new THREE.Vector2(0.096, 0.016),
    new THREE.Vector2(0.0, 0.016),
  ];
  addM(g, new THREE.LatheGeometry(okeProfile, 22), makePorcelain('#f2c852', 0.24), 0.22, 0, -0.24);
  // Pink bar of soap inside the bucket
  const soap = makeBeveledBlock(0.075, 0.028, 0.05, 0.014, 0.008, tex.solid('#f59eb8', 0.42));
  soap.position.set(0.22, 0.03, -0.24);
  soap.rotation.y = 0.4;
  g.add(soap);
}

// ============================================================================
// 4. SCULPTED WASHROOM VANITY, JAPANESE WASHING MACHINE & WOVEN LAUNDRY BASKET
// ============================================================================
export function buildSculptedWashroomVanity(g: THREE.Group, tex: NobitaTextureLibrary): void {
  const porcelain = makePorcelain('#fafaf7', 0.14);
  const cabinetWood = tex.solid('#e7decb', 0.56);
  const trimWood = tex.solid('#b89a70', 0.6);
  const chrome = makeChrome('#dde3ea', 0.12);
  const mirrorMat = new THREE.MeshPhysicalMaterial({
    color: '#d4ebf7',
    roughness: 0.05,
    metalness: 0.88,
    clearcoat: 1.0,
  });

  // Lower vanity cabinet with recessed framed double doors & chrome handles
  const cab = makeBeveledBlock(0.74, 0.72, 0.52, 0.018, 0.008, cabinetWood);
  cab.position.set(0, 0.36, 0.02);
  g.add(cab);
  for (const dx of [-0.175, 0.175]) {
    const door = makeBeveledBlock(0.32, 0.58, 0.024, 0.012, 0.005, tex.solid('#f2ece0', 0.52));
    door.position.set(dx, 0.38, -0.245);
    g.add(door);
    addM(g, new THREE.CylinderGeometry(0.008, 0.008, 0.11, 8), chrome, dx > 0 ? 0.055 : -0.055, 0.44, -0.27);
  }

  // Sculpted Porcelain Countertop with HOLLOW recessed oval washbasin!
  const counterShape = makeRoundedRectShape(0.78, 0.56, 0.03);
  const basinCut = new THREE.Path();
  basinCut.absellipse(0, -0.02, 0.24, 0.17, 0, Math.PI * 2, true, 0);
  counterShape.holes.push(basinCut);
  const counterGeo = new THREE.ExtrudeGeometry(counterShape, {
    depth: 0.045,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 3,
    curveSegments: 20,
  });
  counterGeo.rotateX(Math.PI / 2);
  addM(g, counterGeo, porcelain, 0, 0.78, 0.02);

  // Curved inner porcelain basin bowl underneath cutout
  const basinGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.11, 0.01),
      new THREE.Vector2(0.21, 0.075),
      new THREE.Vector2(0.245, 0.155),
    ],
    22
  );
  const basin = addM(g, basinGeo, makePorcelain('#edf3f7', 0.14), 0, 0.635, 0.0);
  basin.scale.set(1.0, 1.0, 0.72);
  addM(g, new THREE.CylinderGeometry(0.028, 0.028, 0.01, 14), chrome, 0, 0.642, 0.0);

  // Arched Chrome Gooseneck Faucet (TubeGeometry!) + Hot/Cold Knobs
  g.add(
    makeTube(
      [
        [0, 0.78, 0.2],
        [0, 0.94, 0.19],
        [0, 0.99, 0.11],
        [0, 0.92, 0.04],
      ],
      0.013,
      chrome,
      16,
      8
    )
  );
  for (const [kx, col] of [
    [-0.1, '#df4b42'],
    [0.1, '#3d86d8'],
  ] as Array<[number, string]>) {
    addM(g, new THREE.CylinderGeometry(0.018, 0.022, 0.045, 10), chrome, kx, 0.805, 0.19);
    addM(g, new THREE.BoxGeometry(0.055, 0.012, 0.014), chrome, kx, 0.83, 0.19);
    addM(g, new THREE.CylinderGeometry(0.008, 0.008, 0.006, 8), tex.solid(col, 0.4), kx, 0.838, 0.19);
  }

  // Ceramic Toothbrush Mug + 3 colorful angled toothbrushes + Pump Hand Soap
  addM(g, new THREE.CylinderGeometry(0.036, 0.03, 0.09, 14), makePorcelain('#8fc7e8', 0.2), -0.28, 0.825, 0.13);
  for (const [ti, tcol, tilt] of [
    [0, '#ef655a', -0.18],
    [1, '#58b368', 0.04],
    [2, '#f2c94c', 0.2],
  ] as Array<[number, string, number]>) {
    addM(g, new THREE.CylinderGeometry(0.005, 0.005, 0.145, 6), tex.solid(tcol, 0.45), -0.28 + (ti - 1) * 0.012, 0.89, 0.13, 0, 0, tilt);
  }
  addM(g, new THREE.CylinderGeometry(0.028, 0.032, 0.11, 12), makePorcelain('#f6d7b0', 0.25), 0.27, 0.835, 0.13);
  addM(g, new THREE.CylinderGeometry(0.006, 0.006, 0.032, 8), porcelain, 0.27, 0.905, 0.13);

  // Wall Mirror Medicine Cabinet with Wooden Frame + Overhead Frosted Sconce Light
  const mFrame = makeBeveledBlock(0.68, 0.72, 0.12, 0.022, 0.008, trimWood);
  mFrame.position.set(0, 1.48, 0.23);
  g.add(mFrame);
  addM(g, new THREE.PlaneGeometry(0.58, 0.62), mirrorMat, 0, 1.48, 0.168, 0, Math.PI);
  // Overhead frosted bar lamp
  const lightBar = makeBeveledBlock(0.46, 0.065, 0.08, 0.02, 0.008, tex.solid('#fff8e6', 0.3, 0, { emissive: '#ffebb8', emissiveIntensity: 0.65 }));
  lightBar.position.set(0, 1.9, 0.22);
  g.add(lightBar);
}

export function buildSculptedWashingMachine(g: THREE.Group, tex: NobitaTextureLibrary): void {
  const enamel = makePorcelain('#f3f6f8', 0.18);
  const lidTrim = makePorcelain('#c8d9e6', 0.22);
  const chrome = makeChrome('#cfd8e0', 0.18);
  const glassLid = new THREE.MeshPhysicalMaterial({
    color: '#9ec4dc',
    roughness: 0.08,
    metalness: 0.1,
    transparent: true,
    opacity: 0.52,
    clearcoat: 1.0,
  });

  // Rounded-corner enamel cabinet
  const body = makeBeveledBlock(0.62, 0.84, 0.62, 0.045, 0.016, enamel);
  body.position.set(0, 0.43, 0);
  g.add(body);
  // Rubber leveling feet
  for (const [fx, fz] of [[-0.24, -0.24], [0.24, -0.24], [-0.24, 0.24], [0.24, 0.24]]) {
    addM(g, new THREE.CylinderGeometry(0.028, 0.032, 0.03, 10), tex.solid('#444a50', 0.85), fx, 0.015, fz);
  }
  // Recessed stainless inner drum visible through tinted top glass lid!
  addM(g, new THREE.CylinderGeometry(0.21, 0.21, 0.04, 22), chrome, 0, 0.835, -0.02);
  addM(g, new THREE.CylinderGeometry(0.185, 0.185, 0.045, 22), tex.solid('#6d869c', 0.35, 0.65), 0, 0.836, -0.02);
  // Rounded translucent hinged top lid bezel + viewing window
  const lidBezel = makeBeveledBlock(0.52, 0.028, 0.44, 0.035, 0.008, lidTrim);
  lidBezel.position.set(0, 0.865, -0.03);
  g.add(lidBezel);
  addM(g, new THREE.BoxGeometry(0.36, 0.032, 0.3), glassLid, 0, 0.868, -0.03);
  // Angled rear control console with tactile program dial & colorful push buttons
  const consoleBox = makeBeveledBlock(0.61, 0.13, 0.14, 0.02, 0.008, enamel);
  consoleBox.position.set(0, 0.91, 0.24);
  consoleBox.rotation.x = 0.22;
  g.add(consoleBox);
  addM(g, new THREE.CylinderGeometry(0.03, 0.032, 0.025, 14), chrome, -0.18, 0.93, 0.18, Math.PI / 2 + 0.22);
  for (const [bx, bcol] of [
    [-0.04, '#56b578'],
    [0.03, '#4c92d4'],
    [0.1, '#ef7852'],
    [0.17, '#e8c448'],
  ] as Array<[number, string]>) {
    addM(g, new THREE.CylinderGeometry(0.014, 0.014, 0.016, 10), tex.solid(bcol, 0.35), bx, 0.925, 0.18, Math.PI / 2 + 0.22);
  }
  // Curved flexible grey drain hose tucked behind right side
  g.add(
    makeTube(
      [
        [0.24, 0.18, 0.28],
        [0.34, 0.42, 0.27],
        [0.32, 0.72, 0.28],
      ],
      0.016,
      tex.solid('#8f9aa4', 0.7),
      14,
      8
    )
  );
}

export function buildSculptedLaundryBasket(g: THREE.Group, tex: NobitaTextureLibrary): void {
  const rattan = tex.solid('#d9b578', 0.82);
  const rattanRim = tex.solid('#b88e52', 0.78);
  // Hollow woven tapered basket via LatheGeometry
  const profile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.18, 0.0),
    new THREE.Vector2(0.24, 0.48),
    new THREE.Vector2(0.22, 0.48),
    new THREE.Vector2(0.165, 0.025),
    new THREE.Vector2(0.0, 0.025),
  ];
  addM(g, new THREE.LatheGeometry(profile, 20), rattan, 0, 0, 0);
  // Braided top rim & horizontal woven rib hoops
  addM(g, new THREE.TorusGeometry(0.232, 0.016, 8, 24), rattanRim, 0, 0.48, 0, Math.PI / 2);
  addM(g, new THREE.TorusGeometry(0.21, 0.008, 6, 20), rattanRim, 0, 0.31, 0, Math.PI / 2);
  addM(g, new THREE.TorusGeometry(0.192, 0.008, 6, 20), rattanRim, 0, 0.14, 0, Math.PI / 2);
  // Sculpted plump folded laundry towels heaped gently inside top
  const towel1 = makeBeveledBlock(0.3, 0.11, 0.24, 0.05, 0.03, tex.solid('#8ec1e6', 0.92));
  towel1.position.set(-0.02, 0.47, 0.02);
  towel1.rotation.set(0.12, 0.3, -0.08);
  g.add(towel1);
  const towel2 = makeBeveledBlock(0.24, 0.09, 0.2, 0.045, 0.025, tex.solid('#f5e8cc', 0.92));
  towel2.position.set(0.05, 0.54, -0.03);
  towel2.rotation.set(-0.1, -0.45, 0.14);
  g.add(towel2);
}

// ============================================================================
// 5. ICONIC REFERENCE IMAGE 1: TATAMI LIVING ROOM SIDEBOARD, FLOWERS, CLOCK, PAINTING, TV & CHABUDAI
// ============================================================================
export function buildSculptedIconicSideboard(
  g: THREE.Group,
  tex: NobitaTextureLibrary,
  onCreateDrawer: (drawerGroup: THREE.Group) => void
): void {
  const oak = tex.getMaterial('woodSideboard', 1.4, 0.85);
  const darkWood = tex.solid('#7c5232', 0.54);
  const shelfWood = tex.solid('#b57f4b', 0.58);
  const glassFrost = new THREE.MeshPhysicalMaterial({
    color: '#e6f0f2',
    roughness: 0.42,
    metalness: 0.04,
    transparent: true,
    opacity: 0.55,
  });

  // Main carcass with molded overhanging top board & tapered wooden legs
  const body = makeBeveledBlock(1.48, 0.72, 0.42, 0.012, 0.006, oak);
  body.position.set(0, 0.44, 0);
  g.add(body);
  const topSlab = makeBeveledBlock(1.56, 0.048, 0.47, 0.014, 0.008, oak);
  topSlab.position.set(0, 0.82, 0);
  g.add(topSlab);
  for (const [lx, lz] of [[-0.66, -0.17], [0.66, -0.17], [-0.66, 0.17], [0.66, 0.17]]) {
    addM(g, new THREE.CylinderGeometry(0.024, 0.016, 0.1, 10), darkWood, lx, 0.05, lz);
  }

  // Left half: Twin frosted-glass muntin cabinet doors (EXACT Reference Image 1!)
  for (const dx of [-0.52, -0.18]) {
    const frame = makeBeveledBlock(0.32, 0.56, 0.028, 0.008, 0.004, shelfWood);
    frame.position.set(dx, 0.44, -0.215);
    g.add(frame);
    addM(g, new THREE.BoxGeometry(0.24, 0.46, 0.032), glassFrost, dx, 0.44, -0.215);
    // Wooden horizontal muntin bar + round wood knob
    addM(g, new THREE.BoxGeometry(0.26, 0.022, 0.036), shelfWood, dx, 0.44, -0.218);
    addM(g, new THREE.SphereGeometry(0.015, 10, 8), darkWood, dx > -0.35 ? -0.31 : -0.39, 0.44, -0.24);
  }

  // Right half: Open recessed shelf alcove with sculpted pink tea caddy, blue sake jug & tall bottle!
  addM(g, new THREE.BoxGeometry(0.64, 0.34, 0.34), tex.solid('#6d472a', 0.78), 0.36, 0.54, -0.05);
  addM(g, new THREE.BoxGeometry(0.66, 0.028, 0.38), shelfWood, 0.36, 0.36, -0.04);

  // Sculpted LatheGeometry dusty-pink lidded tea caddy (chazutsu)
  const caddyGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.058, 0.0),
      new THREE.Vector2(0.068, 0.05),
      new THREE.Vector2(0.064, 0.16),
      new THREE.Vector2(0.07, 0.175),
      new THREE.Vector2(0.062, 0.21),
      new THREE.Vector2(0.016, 0.22),
      new THREE.Vector2(0.0, 0.235),
    ],
    16
  );
  addM(g, caddyGeo, makePorcelain('#d88c9a', 0.3), 0.16, 0.375, -0.06);

  // Sculpted LatheGeometry blue ceramic sake jug with warm tan shoulder
  const jugGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.055, 0.0),
      new THREE.Vector2(0.078, 0.065),
      new THREE.Vector2(0.068, 0.125),
      new THREE.Vector2(0.026, 0.155),
      new THREE.Vector2(0.032, 0.175),
      new THREE.Vector2(0.0, 0.175),
    ],
    16
  );
  addM(g, jugGeo, makePorcelain('#5c89b2', 0.24), 0.34, 0.375, -0.09);

  // Tall dark-blue glass bottle beside jug
  const tallBottleGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.035, 0.0),
      new THREE.Vector2(0.036, 0.15),
      new THREE.Vector2(0.016, 0.2),
      new THREE.Vector2(0.016, 0.25),
      new THREE.Vector2(0.0, 0.25),
    ],
    12
  );
  addM(g, tallBottleGeo, makePorcelain('#3e6494', 0.16), 0.54, 0.375, -0.06);

  // Animated hiding drawer for Part #3 nestled cleanly in lower-right compartment!
  const dr = new THREE.Group();
  dr.position.set(0.36, 0.22, -0.04);
  const drBox = makeBeveledBlock(0.62, 0.22, 0.36, 0.008, 0.004, shelfWood);
  dr.add(drBox);
  const drFront = makeBeveledBlock(0.64, 0.23, 0.03, 0.008, 0.004, oak);
  drFront.position.set(0, 0, -0.19);
  dr.add(drFront);
  addM(dr, new THREE.CylinderGeometry(0.012, 0.012, 0.14, 8), tex.solid('#d9b458', 0.26, 0.8), 0, 0, -0.215, 0, 0, Math.PI / 2);
  g.add(dr);
  onCreateDrawer(dr);

  // Top of Sideboard (EXACT Reference Image 1 props!):
  // 1. Mini baby-blue 2-drawer organizer box
  const miniBlue = makeBeveledBlock(0.24, 0.18, 0.18, 0.012, 0.005, makePorcelain('#8fc2dc', 0.38));
  miniBlue.position.set(-0.54, 0.93, 0.02);
  g.add(miniBlue);
  for (const dy of [0.89, 0.97]) {
    addM(g, new THREE.SphereGeometry(0.012, 8, 8), tex.solid('#eef4f8', 0.3), -0.54, dy, -0.075);
  }
  // 2. Stack of colorful books
  const bookCols = ['#7bb89a', '#e08d9a', '#6ea2cc', '#e5c16a'];
  for (let i = 0; i < 4; i++) {
    const bk = makeBeveledBlock(0.042, 0.22 + (i % 2) * 0.03, 0.16, 0.004, 0.002, tex.solid(bookCols[i], 0.72));
    bk.position.set(-0.34 + i * 0.048, 0.955, 0.03);
    g.add(bk);
  }
  // 3. Small framed family photo leaning slightly back
  const photo = makeBeveledBlock(0.18, 0.14, 0.022, 0.008, 0.003, tex.solid('#f0ead8', 0.6));
  photo.position.set(-0.08, 0.91, -0.04);
  photo.rotation.x = -0.18;
  g.add(photo);
  // 4. Sculpted LatheGeometry blue ceramic flower vase with lush green foliage & bright yellow blooms!
  const vaseGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.055, 0.0),
      new THREE.Vector2(0.098, 0.075),
      new THREE.Vector2(0.085, 0.15),
      new THREE.Vector2(0.052, 0.185),
      new THREE.Vector2(0.06, 0.2),
      new THREE.Vector2(0.0, 0.19),
    ],
    18
  );
  addM(g, vaseGeo, makePorcelain('#78a6be', 0.22), 0.2, 0.84, 0.02);
  const leafMat = tex.solid('#4fa84b', 0.72);
  const flowerMat = tex.solid('#f7dc4f', 0.58);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const r = 0.055 + (i % 2) * 0.03;
    const lf = addM(g, new THREE.IcosahedronGeometry(0.055, 1), leafMat, 0.2 + Math.cos(a) * r, 1.07 + (i % 3) * 0.025, 0.02 + Math.sin(a) * r);
    lf.scale.set(1.1, 0.85, 1.1);
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    addM(g, new THREE.SphereGeometry(0.026, 8, 8), flowerMat, 0.2 + Math.cos(a) * 0.05, 1.15 + (i % 2) * 0.03, 0.02 + Math.sin(a) * 0.05);
  }
}

export function buildSculptedTVAndCabinet(g: THREE.Group, tex: NobitaTextureLibrary): void {
  const slateBlue = tex.solid('#5d758a', 0.48);
  const slateDark = tex.solid('#45596b', 0.42);
  const glassFrost = new THREE.MeshPhysicalMaterial({
    color: '#c4dce8',
    roughness: 0.35,
    transparent: true,
    opacity: 0.55,
  });
  const screenMat = new THREE.MeshPhysicalMaterial({
    color: '#32414e',
    roughness: 0.12,
    metalness: 0.18,
    clearcoat: 0.9,
    emissive: new THREE.Color('#28455c'),
    emissiveIntensity: 0.32,
  });

  // Slate-blue Japanese TV cabinet (EXACT Reference Image 1 right corner!)
  const cab = makeBeveledBlock(0.92, 0.5, 0.42, 0.015, 0.008, slateBlue);
  cab.position.set(0, 0.28, 0);
  g.add(cab);
  const cabTop = makeBeveledBlock(0.98, 0.04, 0.46, 0.015, 0.006, slateBlue);
  cabTop.position.set(0, 0.54, 0);
  g.add(cabTop);
  for (const dx of [-0.21, 0.21]) {
    addM(g, new THREE.BoxGeometry(0.36, 0.34, 0.025), glassFrost, dx, 0.28, -0.212);
    addM(g, new THREE.SphereGeometry(0.014, 8, 8), makeChrome('#e6ecf2', 0.15), dx > 0 ? 0.06 : -0.06, 0.28, -0.23);
  }

  // Sleek beveled LCD/flat-CRT TV mounted on oval pedestal stand
  const standFoot = makeBeveledBlock(0.34, 0.035, 0.24, 0.04, 0.008, slateDark);
  standFoot.position.set(0, 0.575, 0);
  g.add(standFoot);
  addM(g, new THREE.CylinderGeometry(0.045, 0.055, 0.12, 12), slateDark, 0, 0.64, 0.02);
  const tvBody = makeBeveledBlock(0.84, 0.52, 0.09, 0.025, 0.01, slateDark);
  tvBody.position.set(0, 0.94, 0);
  g.add(tvBody);
  addM(g, new THREE.BoxGeometry(0.75, 0.43, 0.02), screenMat, 0, 0.95, -0.044);
  // Subtle green power LED
  addM(g, new THREE.SphereGeometry(0.008, 6, 6), tex.solid('#68e882', 0.2, 0, { emissive: '#58e878', emissiveIntensity: 1.2 }), 0.34, 0.71, -0.05);
}

export function buildSculptedChabudaiSet(g: THREE.Group, tex: NobitaTextureLibrary): void {
  const tableWood = tex.getMaterial('woodSideboard', 1.1, 0.8);
  const darkWood = tex.solid('#7c5030', 0.5);
  const porcelain = makePorcelain('#f8f6f0', 0.16);
  const glassTea = new THREE.MeshPhysicalMaterial({
    color: '#c98838',
    roughness: 0.1,
    transparent: true,
    opacity: 0.84,
    clearcoat: 0.9,
  });

  // Low beveled Japanese Chabudai table
  const top = makeBeveledBlock(1.08, 0.048, 0.76, 0.045, 0.012, tableWood);
  top.position.set(0, 0.34, 0);
  g.add(top);
  const apron = makeBeveledBlock(0.92, 0.05, 0.62, 0.02, 0.006, darkWood);
  apron.position.set(0, 0.295, 0);
  g.add(apron);
  for (const [lx, lz] of [[-0.44, -0.28], [0.44, -0.28], [-0.44, 0.28], [0.44, 0.28]]) {
    const leg = addM(g, new THREE.CylinderGeometry(0.028, 0.02, 0.3, 10), darkWood, lx, 0.15, lz);
    leg.rotation.z = lx > 0 ? 0.06 : -0.06;
    leg.rotation.x = lz > 0 ? -0.06 : 0.06;
  }

  // Barley tea glasses (mugicha), ceramic senbei cracker plate & folded newspaper on table!
  for (const [tx, tz] of [[-0.22, -0.1], [0.24, 0.08]]) {
    addM(g, new THREE.CylinderGeometry(0.032, 0.026, 0.095, 14), glassTea, tx, 0.415, tz);
  }
  const plateGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.09, 0.004),
      new THREE.Vector2(0.13, 0.022),
      new THREE.Vector2(0.125, 0.026),
      new THREE.Vector2(0.0, 0.008),
    ],
    18
  );
  addM(g, plateGeo, makePorcelain('#92b89a', 0.22), 0.0, 0.365, -0.02);
  // Golden senbei rice crackers on plate
  for (const [sx, sy, sz, rot] of [
    [-0.035, 0.382, -0.02, 0.18],
    [0.032, 0.384, -0.01, -0.22],
    [0.0, 0.394, -0.035, 0.08],
  ]) {
    const senbei = addM(g, new THREE.CylinderGeometry(0.034, 0.034, 0.012, 12), tex.solid('#c88542', 0.72), sx, sy, sz);
    senbei.rotation.set(rot, 0.4, rot * 0.5);
  }
  // Newspaper sheet
  const paper = makeBeveledBlock(0.28, 0.012, 0.21, 0.004, 0.002, tex.getMaterial('newspaper', 0.28, 0.21));
  paper.position.set(-0.28, 0.372, 0.14);
  paper.rotation.y = 0.24;
  g.add(paper);

  // 4 Plump Beveled Zabuton Cushions (2 purple, 2 sky-blue, tucked around chabudai)
  const zabSpecs: Array<[number, number, string, number]> = [
    [0.0, -0.62, '#8e7cc3', 0.08],
    [0.0, 0.62, '#7cb4db', -0.05],
    [-0.78, 0.0, '#7cb4db', 0.12],
    [0.78, 0.0, '#8e7cc3', -0.1],
  ];
  for (const [zx, zz, col, rot] of zabSpecs) {
    const zMat = tex.solid(col, 0.88);
    const cush = makeBeveledBlock(0.46, 0.085, 0.46, 0.06, 0.032, zMat);
    cush.position.set(zx, 0.045, zz);
    cush.rotation.y = rot;
    g.add(cush);
    // Center tufted button dimple
    addM(g, new THREE.SphereGeometry(0.018, 8, 8), porcelain, zx, 0.082, zz);
  }
}

export function buildSculptedWallClockAndArt(
  g: THREE.Group,
  tex: NobitaTextureLibrary,
  kind: 'clock' | 'painting' | 'pocketOrganizer'
): void {
  const frameWood = tex.solid('#a87240', 0.52);
  if (kind === 'clock') {
    // Iconic Reference Image 1 square wood-framed wall clock!
    const box = makeBeveledBlock(0.36, 0.36, 0.065, 0.025, 0.01, frameWood);
    g.add(box);
    const face = addM(g, new THREE.BoxGeometry(0.29, 0.29, 0.02), tex.getMaterial('clockFace', 0.29, 0.29), 0, 0, -0.028);
    void face;
    // Physical 3D clock hands!
    addM(g, new THREE.BoxGeometry(0.012, 0.095, 0.008), tex.solid('#2b2622', 0.5), -0.032, 0.028, -0.042, 0, 0, 0.72);
    addM(g, new THREE.BoxGeometry(0.008, 0.125, 0.008), tex.solid('#2b2622', 0.5), 0.042, 0.035, -0.044, 0, 0, -0.88);
    addM(g, new THREE.SphereGeometry(0.014, 8, 8), makeChrome('#d8b048', 0.25), 0, 0, -0.045);
    return;
  }
  if (kind === 'painting') {
    // Framed Japanese wildflower watercolor painting using generated art texture!
    const frame = makeBeveledBlock(0.76, 0.58, 0.04, 0.012, 0.008, frameWood);
    g.add(frame);
    const matBoard = makeBeveledBlock(0.66, 0.48, 0.022, 0.006, 0.003, tex.solid('#f7f2e6', 0.85));
    matBoard.position.z = -0.016;
    g.add(matBoard);
    addM(g, new THREE.PlaneGeometry(0.56, 0.4), tex.getMaterial('artworkWatercolor', 0.56, 0.4), 0, 0, -0.03, 0, Math.PI);
    return;
  }
  // Hanging beige fabric wall pocket organizer (EXACT Reference Image 1 left of sideboard!)
  const fabric = tex.solid('#e7d8b5', 0.9);
  const pocketMat = tex.solid('#d7c49a', 0.92);
  addM(g, new THREE.CylinderGeometry(0.008, 0.008, 0.32, 8), frameWood, 0, 0.24, 0, 0, 0, Math.PI / 2);
  const back = makeBeveledBlock(0.28, 0.48, 0.014, 0.01, 0.003, fabric);
  g.add(back);
  for (const py of [0.1, -0.04, -0.17]) {
    const pock = makeBeveledBlock(0.24, 0.1, 0.03, 0.008, 0.005, pocketMat);
    pock.position.set(0, py, -0.016);
    g.add(pock);
  }
}

// ============================================================================
// 6. ICONIC REFERENCE IMAGE 2: HALLWAY TELEPHONE CABINET + LANDLINE PHONE + GREEN CALENDAR
// ============================================================================
export function buildSculptedHallwayPhoneStand(g: THREE.Group, tex: NobitaTextureLibrary): void {
  const oak = tex.getMaterial('woodSideboard', 0.5, 0.8);
  const darkWood = tex.solid('#6d462b', 0.55);
  const phoneMat = makePorcelain('#d8e2ea', 0.26);

  // Narrow tall hallway telephone cabinet
  const cab = makeBeveledBlock(0.36, 0.78, 0.52, 0.012, 0.006, oak);
  cab.position.set(0, 0.41, 0);
  g.add(cab);
  const top = makeBeveledBlock(0.4, 0.035, 0.56, 0.014, 0.006, oak);
  top.position.set(0, 0.81, 0);
  g.add(top);
  const dr = makeBeveledBlock(0.025, 0.14, 0.44, 0.008, 0.004, darkWood);
  dr.position.set(-0.185, 0.68, 0);
  g.add(dr);
  // Sculpted Showa/90s landline telephone with curved handset & coiled cord!
  const base = makeBeveledBlock(0.22, 0.075, 0.24, 0.025, 0.01, phoneMat);
  base.position.set(0, 0.86, 0);
  g.add(base);
  g.add(
    makeTube(
      [
        [-0.04, 0.915, -0.1],
        [-0.04, 0.935, -0.04],
        [-0.04, 0.935, 0.04],
        [-0.04, 0.915, 0.1],
      ],
      0.022,
      phoneMat,
      12,
      8
    )
  );
  // Coiled phone cord
  g.add(
    makeTube(
      [
        [-0.04, 0.9, 0.1],
        [-0.12, 0.86, 0.14],
        [-0.1, 0.84, 0.07],
        [-0.02, 0.86, 0.11],
      ],
      0.006,
      tex.solid('#7c8894', 0.6),
      12,
      6
    )
  );
  // Hanging small green wall calendar right above phone cabinet (EXACT Reference Image 2!)
  const calBack = makeBeveledBlock(0.018, 0.38, 0.24, 0.006, 0.002, tex.solid('#faf6eb', 0.85));
  calBack.position.set(0.16, 1.46, 0);
  g.add(calBack);
  addM(g, new THREE.BoxGeometry(0.022, 0.19, 0.21), tex.solid('#5fa068', 0.78), 0.155, 1.54, 0);
}

// ============================================================================
// 7. SCULPTED RETRO JAPANESE KITCHEN (Rounded fridge, recessed sink, gas stove + range hood, kettle, dining set)
// ============================================================================
export function buildSculptedRetroFridge(g: THREE.Group, tex: NobitaTextureLibrary): void {
  const fridgeMat = makePorcelain('#edf4f2', 0.2);
  const chrome = makeChrome('#d8dfe6', 0.14);

  // Rounded-corner lower refrigerator body + upper freezer compartment
  const lower = makeBeveledBlock(0.66, 1.18, 0.64, 0.055, 0.02, fridgeMat);
  lower.position.set(0, 0.62, 0);
  g.add(lower);
  const upper = makeBeveledBlock(0.66, 0.52, 0.64, 0.055, 0.02, fridgeMat);
  upper.position.set(0, 1.5, 0);
  g.add(upper);
  // Curved chrome vertical handles on right door edge (+X face)
  for (const [hy, hLen] of [
    [1.06, 0.34],
    [1.46, 0.22],
  ]) {
    g.add(
      makeTube(
        [
          [0.33, hy - hLen * 0.5, -0.22],
          [0.375, hy - hLen * 0.38, -0.22],
          [0.375, hy + hLen * 0.38, -0.22],
          [0.33, hy + hLen * 0.5, -0.22],
        ],
        0.012,
        chrome,
        12,
        8
      )
    );
  }
  // Cute colorful fridge magnets
  for (const [my, mz, col] of [
    [1.56, 0.05, '#e85b4f'],
    [1.48, 0.14, '#f2c849'],
    [1.38, 0.08, '#5aa2d6'],
  ] as Array<[number, number, string]>) {
    addM(g, new THREE.CylinderGeometry(0.018, 0.018, 0.012, 10), tex.solid(col, 0.4), 0.335, my, mz, 0, 0, Math.PI / 2);
  }
}

export function buildSculptedKitchenSinkCounter(g: THREE.Group, tex: NobitaTextureLibrary): void {
  const cabMat = tex.solid('#efe7d4', 0.62);
  const steel = makeChrome('#cfd7df', 0.24);
  const chrome = makeChrome('#e2e8ee', 0.12);
  const wood = tex.solid('#d9b27a', 0.62);

  // Lower cabinet carcass + 4 recessed panel doors with handles
  const base = makeBeveledBlock(2.58, 0.82, 0.56, 0.014, 0.006, cabMat);
  base.position.set(0, 0.41, 0);
  g.add(base);
  for (let i = 0; i < 4; i++) {
    const dx = -0.94 + i * 0.625;
    const door = makeBeveledBlock(0.56, 0.66, 0.022, 0.01, 0.004, tex.solid('#f7f1e3', 0.56));
    door.position.set(dx, 0.43, -0.285);
    g.add(door);
    addM(g, new THREE.CylinderGeometry(0.008, 0.008, 0.11, 8), chrome, dx, 0.66, -0.305, 0, 0, Math.PI / 2);
  }

  // Stainless steel countertop with recessed hollow sink basin!
  const topShape = makeRoundedRectShape(2.62, 0.6, 0.015);
  const sinkHole = makeRoundedRectShape(0.76, 0.4, 0.05);
  // Shift hole to x = +0.15
  const sinkPath = new THREE.Path(sinkHole.getPoints(16).map((p) => new THREE.Vector2(p.x + 0.15, p.y)));
  topShape.holes.push(sinkPath);
  const topGeo = new THREE.ExtrudeGeometry(topShape, {
    depth: 0.04,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 2,
  });
  topGeo.rotateX(Math.PI / 2);
  addM(g, topGeo, steel, 0, 0.86, 0);
  // Inner recessed sink bottom
  addM(g, new THREE.BoxGeometry(0.78, 0.03, 0.42), makeChrome('#9aa6b2', 0.28), 0.15, 0.72, 0);
  addM(g, new THREE.CylinderGeometry(0.045, 0.045, 0.012, 14), tex.solid('#4b535c', 0.4, 0.7), 0.15, 0.74, 0);

  // Curved Gooseneck Kitchen Faucet
  g.add(
    makeTube(
      [
        [0.15, 0.86, 0.24],
        [0.15, 1.08, 0.23],
        [0.15, 1.13, 0.14],
        [0.15, 1.05, 0.06],
      ],
      0.014,
      chrome,
      16,
      8
    )
  );

  // Dish drying rack with 5 angled ceramic plates
  const rackX = -0.58;
  for (let i = 0; i < 5; i++) {
    addM(g, new THREE.CylinderGeometry(0.11, 0.11, 0.016, 16), makePorcelain('#f8f6f0', 0.16), rackX - 0.14 + i * 0.065, 0.97, 0.04, 0.22, 0, Math.PI / 2);
  }
  // Wooden cutting board + LatheGeometry retro blue whistling kettle!
  const board = makeBeveledBlock(0.36, 0.022, 0.24, 0.02, 0.005, wood);
  board.position.set(-1.02, 0.88, -0.02);
  g.add(board);

  const kettleGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.1, 0.0),
      new THREE.Vector2(0.115, 0.055),
      new THREE.Vector2(0.088, 0.125),
      new THREE.Vector2(0.058, 0.145),
      new THREE.Vector2(0.018, 0.165),
      new THREE.Vector2(0.0, 0.165),
    ],
    18
  );
  addM(g, kettleGeo, makePorcelain('#4e8cb8', 0.22), 0.9, 0.865, 0.02);
  // Kettle arched handle & spout
  g.add(
    makeTube(
      [
        [0.82, 0.98, 0.02],
        [0.84, 1.08, 0.02],
        [0.96, 1.08, 0.02],
        [0.98, 0.98, 0.02],
      ],
      0.01,
      tex.solid('#2e343b', 0.55),
      12,
      8
    )
  );
  g.add(
    makeTube(
      [
        [0.99, 0.93, 0.02],
        [1.06, 0.99, 0.02],
        [1.08, 1.04, 0.02],
      ],
      0.012,
      makePorcelain('#4e8cb8', 0.22),
      10,
      8
    )
  );
}

export function buildSculptedGasStoveCounter(g: THREE.Group, tex: NobitaTextureLibrary): void {
  const cabMat = tex.solid('#efe7d4', 0.62);
  const steel = makeChrome('#cfd7df', 0.24);
  const iron = tex.solid('#32373e', 0.55, 0.65);

  const base = makeBeveledBlock(0.58, 0.82, 1.12, 0.014, 0.006, cabMat);
  base.position.set(0, 0.41, 0);
  g.add(base);
  const top = makeBeveledBlock(0.6, 0.045, 1.14, 0.014, 0.006, steel);
  top.position.set(0, 0.85, 0);
  g.add(top);

  // Two-burner Japanese gas range housing + iron star grates + red enamel soup pot!
  const range = makeBeveledBlock(0.48, 0.08, 0.76, 0.02, 0.008, tex.solid('#e4e8ec', 0.32, 0.35));
  range.position.set(0.02, 0.91, 0);
  g.add(range);
  for (const bz of [-0.19, 0.19]) {
    addM(g, new THREE.TorusGeometry(0.11, 0.012, 8, 18), iron, 0.02, 0.96, bz, Math.PI / 2);
    addM(g, new THREE.CylinderGeometry(0.048, 0.055, 0.024, 14), iron, 0.02, 0.955, bz);
    addM(g, new THREE.BoxGeometry(0.24, 0.014, 0.018), iron, 0.02, 0.962, bz);
    addM(g, new THREE.BoxGeometry(0.018, 0.014, 0.24), iron, 0.02, 0.962, bz);
    // Front stove dial knob
    addM(g, new THREE.CylinderGeometry(0.022, 0.024, 0.022, 12), tex.solid('#3a4048', 0.4), 0.27, 0.91, bz, 0, 0, Math.PI / 2);
  }
  // Enamel coral-red soup pot (LatheGeometry) with lid & handles
  const potGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.11, 0.0),
      new THREE.Vector2(0.118, 0.13),
      new THREE.Vector2(0.125, 0.145),
      new THREE.Vector2(0.095, 0.165),
      new THREE.Vector2(0.022, 0.175),
      new THREE.Vector2(0.022, 0.195),
      new THREE.Vector2(0.0, 0.195),
    ],
    18
  );
  addM(g, potGeo, makePorcelain('#dc5c45', 0.22), 0.02, 0.965, -0.19);
  // Sloped stainless range hood mounted above stove
  const hood = makeBeveledBlock(0.56, 0.22, 0.88, 0.018, 0.008, makeChrome('#d8dfe6', 0.3));
  hood.position.set(-0.02, 1.98, 0);
  g.add(hood);
}

// ============================================================================
// 8. SCULPTED 2F NOBITA'S ROOM PROPS (Desk + Articulated Lamp + 5-Star Swivel Chair + Slatted Trash Bin + Plump Zabuton)
// ============================================================================
export function buildSculptedNobitaLampAndAccessories(deskG: THREE.Group, tex: NobitaTextureLibrary): void {
  const blueLamp = makePorcelain('#4e8ec2', 0.24);
  const chrome = makeChrome('#d8e0e8', 0.16);

  // Articulated 3-joint desk lamp with curved arm (TubeGeometry) & conical LatheGeometry reflector shade!
  const lampBase = makeBeveledBlock(0.19, 0.032, 0.14, 0.025, 0.008, blueLamp);
  lampBase.position.set(-0.56, 0.796, -0.2);
  deskG.add(lampBase);
  deskG.add(
    makeTube(
      [
        [-0.57, 0.81, -0.22],
        [-0.62, 0.98, -0.24],
        [-0.56, 1.14, -0.2],
        [-0.48, 1.12, -0.15],
      ],
      0.011,
      chrome,
      16,
      8
    )
  );
  const shadeGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.025, 0.0),
      new THREE.Vector2(0.082, -0.075),
      new THREE.Vector2(0.09, -0.088),
    ],
    16
  );
  const shade = addM(deskG, shadeGeo, blueLamp, -0.47, 1.14, -0.14, 0.22, 0, -0.28);
  void shade;
  addM(deskG, new THREE.SphereGeometry(0.026, 10, 8), tex.solid('#fff6d6', 0.2, 0, { emissive: '#ffdf88', emissiveIntensity: 0.9 }), -0.46, 1.07, -0.13);

  // Ceramic pencil cup with 4 colorful pencils + open notebook with written lines!
  addM(deskG, new THREE.CylinderGeometry(0.042, 0.036, 0.11, 14), makePorcelain('#e28b64', 0.28), -0.2, 0.835, -0.22);
  for (const [pi, pcol, rot] of [
    [0, '#f2c94c', -0.18],
    [1, '#e8584c', 0.08],
    [2, '#54a862', 0.22],
    [3, '#4c88c4', -0.06],
  ] as Array<[number, string, number]>) {
    addM(deskG, new THREE.CylinderGeometry(0.005, 0.005, 0.16, 6), tex.solid(pcol, 0.5), -0.2 + (pi - 1.5) * 0.011, 0.895, -0.22, rot * 0.5, 0, rot);
  }
  const nb = makeBeveledBlock(0.32, 0.018, 0.23, 0.005, 0.002, tex.solid('#faf7ee', 0.88));
  nb.position.set(-0.04, 0.79, 0.08);
  nb.rotation.y = -0.06;
  deskG.add(nb);
}

export function buildSculptedSwivelChair(chG: THREE.Group, tex: NobitaTextureLibrary): void {
  const greenFabric = tex.solid('#4b8e53', 0.82);
  const chrome = makeChrome('#cfd8e0', 0.16);
  const wheelMat = tex.solid('#2f353b', 0.72);

  // 5-Star Swivel Wheelbase with 5 caster wheels!
  addM(chG, new THREE.CylinderGeometry(0.034, 0.042, 0.06, 12), wheelMat, 0, 0.085, 0);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const arm = makeBeveledBlock(0.26, 0.028, 0.036, 0.01, 0.005, chrome);
    arm.position.set(Math.cos(a) * 0.13, 0.065, Math.sin(a) * 0.13);
    arm.rotation.y = -a;
    arm.rotation.z = -0.14;
    chG.add(arm);
    // Twin caster wheel at tip
    addM(chG, new THREE.CylinderGeometry(0.026, 0.026, 0.028, 12), wheelMat, Math.cos(a) * 0.25, 0.028, Math.sin(a) * 0.25, Math.PI / 2, a);
  }
  // Central pneumatic chrome gas cylinder
  addM(chG, new THREE.CylinderGeometry(0.024, 0.028, 0.34, 12), chrome, 0, 0.27, 0);
  // Contoured beveled green cushion seat + curved ergonomic backrest + curved chrome spine bar!
  const seat = makeBeveledBlock(0.46, 0.075, 0.44, 0.06, 0.024, greenFabric);
  seat.position.set(0, 0.46, 0);
  chG.add(seat);
  const back = makeBeveledBlock(0.42, 0.36, 0.068, 0.065, 0.024, greenFabric);
  back.position.set(0, 0.76, 0.21);
  back.rotation.x = 0.08;
  chG.add(back);
  chG.add(
    makeTube(
      [
        [0, 0.43, 0.02],
        [0, 0.43, 0.21],
        [0, 0.56, 0.24],
        [0, 0.72, 0.235],
      ],
      0.016,
      chrome,
      14,
      8
    )
  );
}

export function buildSculptedTrashBin(g: THREE.Group, tex: NobitaTextureLibrary): void {
  const binMat = makePorcelain('#4b8fa0', 0.42);
  // Hollow tapered trash bin (LatheGeometry!) with rolled lip & crumpled paper balls inside!
  const binGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.115, 0.0),
      new THREE.Vector2(0.155, 0.34),
      new THREE.Vector2(0.162, 0.35),
      new THREE.Vector2(0.145, 0.35),
      new THREE.Vector2(0.106, 0.02),
      new THREE.Vector2(0.0, 0.02),
    ],
    20
  );
  addM(g, binGeo, binMat, 0, 0, 0);
  const paper = tex.solid('#faf7ee', 0.92);
  addM(g, new THREE.IcosahedronGeometry(0.048, 0), paper, -0.03, 0.14, 0.02);
  addM(g, new THREE.IcosahedronGeometry(0.052, 0), paper, 0.04, 0.21, -0.02);
  addM(g, new THREE.IcosahedronGeometry(0.044, 0), paper, -0.01, 0.27, 0.01);
}

export function buildSculptedParlorSofa(g: THREE.Group, tex: NobitaTextureLibrary, width = 1.65): void {
  const fabric = tex.solid('#e7a896', 0.86);
  const cushion = tex.solid('#edb6a4', 0.88);
  const wood = tex.solid('#9e6b42', 0.54);

  // Wooden base rail & 4 tapered splayed legs
  const base = makeBeveledBlock(width, 0.14, 0.68, 0.02, 0.008, wood);
  base.position.set(0, 0.16, 0);
  g.add(base);
  for (const [lx, lz] of [[-width * 0.44, -0.26], [width * 0.44, -0.26], [-width * 0.44, 0.26], [width * 0.44, 0.26]]) {
    addM(g, new THREE.CylinderGeometry(0.026, 0.018, 0.12, 10), wood, lx, 0.06, lz);
  }
  // Twin plump beveled seat cushions & twin angled plush backrest cushions
  const cw = (width - 0.28) * 0.5;
  for (const side of [-1, 1]) {
    const sCush = makeBeveledBlock(cw - 0.02, 0.17, 0.6, 0.05, 0.03, cushion);
    sCush.position.set(side * (cw * 0.5 + 0.01), 0.31, -0.02);
    g.add(sCush);
    const bCush = makeBeveledBlock(cw - 0.02, 0.44, 0.18, 0.055, 0.03, fabric);
    bCush.position.set(side * (cw * 0.5 + 0.01), 0.6, 0.24);
    bCush.rotation.x = 0.14;
    g.add(bCush);
    // Curved wooden armrests
    const arm = makeBeveledBlock(0.12, 0.42, 0.68, 0.035, 0.015, wood);
    arm.position.set(side * (width * 0.5 - 0.06), 0.38, 0);
    g.add(arm);
  }
}
