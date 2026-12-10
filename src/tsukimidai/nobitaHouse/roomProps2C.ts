import * as THREE from 'three';
import { GAME_CONFIG } from '../../config/gameConfig';
import {
  PropInteractionManager,
  PropNoiseMaterial,
} from '../../systems/propInteractionSystem';
import { NobitaTextureLibrary } from './textures';

const Y_GENKAN = 0.0;
const Y_1F = 0.25;
const Y_2F = 3.35;

// ============================================================================
// SHARED GPU GEOMETRY POOL (marked userData.sharedPool = true so dispose() skips them)
// Slashes unique interior BufferGeometries by ~75% without reducing visual detail!
// ============================================================================
function markShared<T extends THREE.BufferGeometry>(geo: T): T {
  geo.userData.sharedPool = true;
  return geo;
}

const UNIT_BOX = markShared(new THREE.BoxGeometry(1, 1, 1));
const UNIT_CYL_10 = markShared(new THREE.CylinderGeometry(1, 1, 1, 10));
const UNIT_CYL_14 = markShared(new THREE.CylinderGeometry(1, 1, 1, 14));
const UNIT_SPHERE = markShared(new THREE.SphereGeometry(1, 10, 8));
const UNIT_TORUS_HALF = markShared(new THREE.TorusGeometry(1, 0.22, 6, 12, Math.PI));
const UNIT_TORUS_FULL = markShared(new THREE.TorusGeometry(1, 0.14, 7, 16));

// Pre-sculpted realistic Japanese house slipper sole (contoured foot shape, rounded toe, tapered heel)
const SLIPPER_SOLE_GEO: THREE.BufferGeometry = (() => {
  const s = new THREE.Shape();
  // Oriented along +X (length ~0.25 m, width ~0.098 m)
  s.moveTo(-0.12, -0.032);
  s.bezierCurveTo(-0.132, 0.0, -0.128, 0.036, -0.085, 0.042); // rounded heel
  s.bezierCurveTo(-0.03, 0.045, 0.02, 0.052, 0.075, 0.051); // arch to forefoot
  s.bezierCurveTo(0.118, 0.049, 0.132, 0.024, 0.132, 0.0); // rounded toe
  s.bezierCurveTo(0.132, -0.026, 0.116, -0.049, 0.072, -0.049); // outer forefoot
  s.bezierCurveTo(0.015, -0.048, -0.032, -0.040, -0.085, -0.041); // outer waist
  s.bezierCurveTo(-0.112, -0.041, -0.12, -0.036, -0.12, -0.032);
  const g = new THREE.ExtrudeGeometry(s, {
    depth: 0.014,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2,
    curveSegments: 10,
  });
  g.rotateX(-Math.PI / 2);
  g.translate(0, 0.004, 0);
  g.computeVertexNormals();
  return markShared(g);
})();

// Pre-sculpted solid plush arched Japanese slipper toe-vamp (thick beveled crescent arch, ZERO thin walls or boxes!)
const SLIPPER_VAMP_GEO: THREE.BufferGeometry = (() => {
  // Crescent arch cross-section in XY plane (X = slipper width, Y = arch height), extruded along Z then rotated along +X
  const s = new THREE.Shape();
  const outerRX = 0.050;
  const outerRY = 0.044;
  const innerRX = 0.039;
  const innerRY = 0.031;
  const segs = 16;
  // Outer arch from right (+X) over top (+Y) to left (-X)
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI;
    const px = Math.cos(a) * outerRX;
    const py = Math.sin(a) * outerRY;
    if (i === 0) s.moveTo(px, py);
    else s.lineTo(px, py);
  }
  // Inner arch returning from left (-X) to right (+X)
  for (let i = segs; i >= 0; i--) {
    const a = (i / segs) * Math.PI;
    const px = Math.cos(a) * innerRX;
    const py = Math.sin(a) * innerRY;
    s.lineTo(px, py);
  }
  s.closePath();

  const g = new THREE.ExtrudeGeometry(s, {
    depth: 0.112,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.004,
    bevelSegments: 3,
    curveSegments: 12,
  });
  // Center length along Z, then rotate so length runs along +X (toe toward +X, opening toward -X)
  g.translate(0, 0, -0.056);
  g.rotateY(Math.PI / 2);
  // Subtle natural downward taper toward the front toe (+X)
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const t = THREE.MathUtils.clamp((vx + 0.062) / 0.124, 0, 1);
    const heightScale = 1.0 - t * 0.24;
    const widthScale = 1.0 - t * 0.10;
    pos.setXYZ(i, vx, Math.max(0, vy) * heightScale, vz * widthScale);
  }
  g.translate(0.034, 0.017, 0);
  g.computeVertexNormals();
  return markShared(g);
})();

// Pre-sculpted tapered enamel kitchen pedal trash bin body (hollow rolled rim + recessed base)
const PEDAL_BIN_LATHE_GEO: THREE.BufferGeometry = (() => {
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.124, 0.0),
    new THREE.Vector2(0.132, 0.014),
    new THREE.Vector2(0.136, 0.030),
    new THREE.Vector2(0.152, 0.398),
    new THREE.Vector2(0.158, 0.412),
    new THREE.Vector2(0.150, 0.422),
    new THREE.Vector2(0.140, 0.414),
    new THREE.Vector2(0.130, 0.355),
    new THREE.Vector2(0.0, 0.355),
  ];
  return markShared(new THREE.LatheGeometry(pts, 20));
})();

const PEDAL_BIN_LID_GEO: THREE.BufferGeometry = (() => {
  const pts = [
    new THREE.Vector2(0.0, 0.032),
    new THREE.Vector2(0.075, 0.030),
    new THREE.Vector2(0.138, 0.022),
    new THREE.Vector2(0.158, 0.010),
    new THREE.Vector2(0.160, 0.0),
    new THREE.Vector2(0.146, 0.0),
    new THREE.Vector2(0.140, 0.012),
    new THREE.Vector2(0.0, 0.018),
  ];
  return markShared(new THREE.LatheGeometry(pts, 20));
})();

// Pre-sculpted sneaker outsole (oriented along +Z, length ~0.25 m)
const SNEAKER_SOLE_GEO: THREE.BufferGeometry = (() => {
  const s = new THREE.Shape();
  s.moveTo(-0.036, -0.12);
  s.bezierCurveTo(-0.044, -0.07, -0.048, 0.02, -0.049, 0.068);
  s.bezierCurveTo(-0.048, 0.112, -0.026, 0.128, 0.0, 0.128);
  s.bezierCurveTo(0.028, 0.128, 0.049, 0.11, 0.049, 0.068);
  s.bezierCurveTo(0.047, 0.015, 0.043, -0.068, 0.036, -0.12);
  s.bezierCurveTo(0.024, -0.132, -0.024, -0.132, -0.036, -0.12);
  const g = new THREE.ExtrudeGeometry(s, {
    depth: 0.020,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2,
    curveSegments: 10,
  });
  g.rotateX(-Math.PI / 2);
  g.translate(0, 0.004, 0);
  g.computeVertexNormals();
  return markShared(g);
})();

// Pre-sculpted ceramic mug LatheGeometry (hollow interior + flared lip + foot ring!)
const MUG_LATHE_GEO: THREE.BufferGeometry = (() => {
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.032, 0.0),
    new THREE.Vector2(0.035, 0.008),
    new THREE.Vector2(0.040, 0.050),
    new THREE.Vector2(0.042, 0.086),
    new THREE.Vector2(0.039, 0.090),
    new THREE.Vector2(0.035, 0.086),
    new THREE.Vector2(0.032, 0.015),
    new THREE.Vector2(0.0, 0.015),
  ];
  return markShared(new THREE.LatheGeometry(pts, 14));
})();

// Pre-sculpted rice bowl LatheGeometry
const BOWL_LATHE_GEO: THREE.BufferGeometry = (() => {
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.030, 0.0),
    new THREE.Vector2(0.033, 0.010),
    new THREE.Vector2(0.052, 0.032),
    new THREE.Vector2(0.066, 0.064),
    new THREE.Vector2(0.062, 0.068),
    new THREE.Vector2(0.056, 0.060),
    new THREE.Vector2(0.038, 0.022),
    new THREE.Vector2(0.0, 0.016),
  ];
  return markShared(new THREE.LatheGeometry(pts, 14));
})();

// Pre-sculpted ceramic plate LatheGeometry
const PLATE_LATHE_GEO: THREE.BufferGeometry = (() => {
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.068, 0.0),
    new THREE.Vector2(0.075, 0.005),
    new THREE.Vector2(0.112, 0.020),
    new THREE.Vector2(0.108, 0.023),
    new THREE.Vector2(0.072, 0.010),
    new THREE.Vector2(0.0, 0.008),
  ];
  return markShared(new THREE.LatheGeometry(pts, 16));
})();

// Pre-sculpted ceramic flower vase LatheGeometry
const VASE_LATHE_GEO: THREE.BufferGeometry = (() => {
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.044, 0.0),
    new THREE.Vector2(0.064, 0.060),
    new THREE.Vector2(0.068, 0.115),
    new THREE.Vector2(0.042, 0.175),
    new THREE.Vector2(0.034, 0.210),
    new THREE.Vector2(0.046, 0.238),
    new THREE.Vector2(0.040, 0.240),
    new THREE.Vector2(0.028, 0.205),
  ];
  return markShared(new THREE.LatheGeometry(pts, 14));
})();

// Pre-sculpted kettle body LatheGeometry
const KETTLE_LATHE_GEO: THREE.BufferGeometry = (() => {
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.095, 0.0),
    new THREE.Vector2(0.106, 0.045),
    new THREE.Vector2(0.092, 0.095),
    new THREE.Vector2(0.062, 0.128),
    new THREE.Vector2(0.056, 0.136),
    new THREE.Vector2(0.0, 0.138),
  ];
  return markShared(new THREE.LatheGeometry(pts, 16));
})();

function addB(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  castShadow = false
): THREE.Mesh {
  const m = new THREE.Mesh(UNIT_BOX, mat);
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = castShadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function addC(
  parent: THREE.Object3D,
  rt: number,
  rb: number,
  h: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  seg = 12,
  rx = 0,
  ry = 0,
  rz = 0,
  castShadow = false
): THREE.Mesh {
  let m: THREE.Mesh;
  if (Math.abs(rt - rb) < 0.0005) {
    m = new THREE.Mesh(seg >= 13 ? UNIT_CYL_14 : UNIT_CYL_10, mat);
    m.scale.set(rt, h, rt);
  } else {
    m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  }
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = castShadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/**
 * Sculpted realistic Japanese house / toilet slipper (ZERO boxy cubes!).
 * Features contoured rubber outsole, quilted cloth footbed, soft padded heel pillow,
 * thick solid sculpted arched fabric toe-vamp, and curved stitched piping collar.
 */
export function createSculptedSlipper(
  tex: NobitaTextureLibrary,
  fabricHex: string,
  trimHex: string,
  footbedHex = '#f0e6d2'
): THREE.Group {
  const g = new THREE.Group();
  const soleMat = tex.getMaterial('rubberMat', 0.26, 0.12);
  const footbedMat = tex.getMaterial('fabricWeave', 0.22, 0.1, { tint: footbedHex });
  const vampMat = tex.getMaterial('fabricWeave', 0.2, 0.12, { tint: fabricHex });
  const trimMat = tex.solid(trimHex, 0.74);

  // Contoured beveled outsole (rests flush at y = 0)
  const sole = new THREE.Mesh(SLIPPER_SOLE_GEO, soleMat);
  sole.receiveShadow = true;
  g.add(sole);

  // Cushioned quilted footbed inset neatly above outsole
  const footbed = new THREE.Mesh(SLIPPER_SOLE_GEO, footbedMat);
  footbed.scale.set(0.93, 0.56, 0.89);
  footbed.position.set(0, 0.014, 0);
  footbed.receiveShadow = true;
  g.add(footbed);

  // Soft rounded heel cushion pillow (zero rectangular boxes!)
  const heelPillow = new THREE.Mesh(UNIT_SPHERE, footbedMat);
  heelPillow.scale.set(0.046, 0.008, 0.032);
  heelPillow.position.set(-0.070, 0.024, 0);
  heelPillow.receiveShadow = true;
  g.add(heelPillow);

  // Thick solid beveled arched plush toe-vamp
  const vamp = new THREE.Mesh(SLIPPER_VAMP_GEO, vampMat);
  vamp.castShadow = true;
  vamp.receiveShadow = true;
  g.add(vamp);

  // Rounded contrast trim piping along instep collar & toe opening
  const instepTrim = new THREE.Mesh(UNIT_TORUS_HALF, trimMat);
  instepTrim.scale.set(0.046, 0.040, 0.022);
  instepTrim.rotation.y = Math.PI / 2;
  instepTrim.position.set(-0.026, 0.018, 0);
  g.add(instepTrim);

  const toeTrim = new THREE.Mesh(UNIT_TORUS_HALF, trimMat);
  toeTrim.scale.set(0.041, 0.032, 0.020);
  toeTrim.rotation.y = Math.PI / 2;
  toeTrim.position.set(0.092, 0.017, 0);
  g.add(toeTrim);

  // Subtle decorative woven ribbon seam across mid-vamp
  const bandTrim = new THREE.Mesh(UNIT_TORUS_HALF, trimMat);
  bandTrim.scale.set(0.046, 0.038, 0.016);
  bandTrim.rotation.y = Math.PI / 2;
  bandTrim.position.set(0.032, 0.018, 0);
  g.add(bandTrim);

  return g;
}

/** Pair of sculpted Japanese house slippers for Interior Edit Mode spawning */
export function buildSculptedSlipperPair(
  g: THREE.Group,
  tex: NobitaTextureLibrary,
  fabricHex = '#c88254',
  trimHex = '#8f522e',
  footbedHex = '#f2e6d0'
): void {
  const left = createSculptedSlipper(tex, fabricHex, trimHex, footbedHex);
  left.position.set(0, 0, -0.072);
  left.rotation.y = 0.04;
  g.add(left);

  const right = createSculptedSlipper(tex, fabricHex, trimHex, footbedHex);
  right.position.set(0, 0, 0.072);
  right.rotation.y = -0.04;
  g.add(right);
}

/**
 * Sculpted retro Japanese enamel kitchen step pedal bin with tapered LatheGeometry body,
 * inner dark liner, chrome hinge, dome lid, and ribbed non-slip foot pedal.
 * Returns the hinged lid group for interactive opening.
 */
export function buildSculptedPedalTrashBin(
  g: THREE.Group,
  tex: NobitaTextureLibrary
): THREE.Group {
  const isLow = tex.getQuality() === 'low';
  const bodyMat = tex.solid('#7c9f8b', isLow ? 0.55 : 0.36, 0.14);
  const lidMat = tex.solid('#628471', isLow ? 0.52 : 0.32, 0.18);
  const linerMat = tex.solid('#2c3035', 0.84);
  const chrome = tex.solid('#d5dce2', isLow ? 0.42 : 0.16, 0.88);
  const rubber = tex.solid('#26282b', 0.88);

  // Sculpted hollow tapered body (rests flush at y = 0)
  const body = new THREE.Mesh(PEDAL_BIN_LATHE_GEO, bodyMat);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Dark inner garbage bag / liner rim
  addC(g, 0.136, 0.128, 0.055, linerMat, 0, 0.382, 0, 16);

  // Rubber base trim ring
  const baseRing = new THREE.Mesh(UNIT_TORUS_FULL, rubber);
  baseRing.rotation.x = Math.PI / 2;
  baseRing.scale.set(0.129, 0.129, 0.06);
  baseRing.position.set(0, 0.008, 0);
  g.add(baseRing);

  // Chrome pedal bracket + ribbed non-slip foot pedal (at -X front)
  addB(g, 0.052, 0.014, 0.042, chrome, -0.145, 0.022, 0);
  addB(g, 0.042, 0.012, 0.068, rubber, -0.168, 0.028, 0);

  // Chrome back hinge + lid lift rod (at +X back)
  addB(g, 0.026, 0.052, 0.056, chrome, 0.152, 0.402, 0);
  addC(g, 0.006, 0.006, 0.34, chrome, 0.158, 0.21, 0, 8);

  // Sculpted domed hinged lid
  const lidGroup = new THREE.Group();
  lidGroup.position.set(0.148, 0.418, 0);
  const lidMesh = new THREE.Mesh(PEDAL_BIN_LID_GEO, lidMat);
  lidMesh.position.set(-0.148, 0, 0);
  lidMesh.castShadow = true;
  lidMesh.receiveShadow = true;
  lidGroup.add(lidMesh);

  // Subtle chrome lip handle on front of lid
  addB(lidGroup, 0.022, 0.008, 0.054, chrome, -0.305, 0.006, 0);
  g.add(lidGroup);

  return lidGroup;
}

/**
 * Sculpted realistic Showa canvas sneaker (for Genkan entrance floor).
 * Features contoured rubber cupsole, rounded rubber toe-cap, sculpted ankle collar,
 * raised tongue & crisp crisscross shoelaces.
 */
function createSculptedSneaker(tex: NobitaTextureLibrary, upperHex: string): THREE.Group {
  const g = new THREE.Group();
  const rubberWhite = tex.solid('#f0eee8', 0.62);
  const foxingLine = tex.solid('#3a4859', 0.55);
  const canvasMat = tex.getMaterial('fabricWeave', 0.25, 0.2, { tint: upperHex });
  const liningMat = tex.solid('#e8e2d5', 0.85);

  // Contoured white rubber outsole
  const sole = new THREE.Mesh(SNEAKER_SOLE_GEO, rubberWhite);
  sole.receiveShadow = true;
  g.add(sole);

  // Subtle foxing stripe around mid-sole
  const stripe = new THREE.Mesh(SNEAKER_SOLE_GEO, foxingLine);
  stripe.scale.set(1.01, 0.16, 1.01);
  stripe.position.y = 0.011;
  g.add(stripe);

  // Rounded canvas upper body (back & mid foot)
  const heelBody = new THREE.Mesh(UNIT_CYL_14, canvasMat);
  heelBody.scale.set(0.042, 0.068, 0.046);
  heelBody.position.set(0, 0.056, -0.068);
  g.add(heelBody);

  // Midfoot vamp sculpted dome
  const midUpper = new THREE.Mesh(UNIT_SPHERE, canvasMat);
  midUpper.scale.set(0.046, 0.044, 0.088);
  midUpper.position.set(0, 0.046, 0.012);
  g.add(midUpper);

  // Classic rubber shell toe cap
  const toeCap = new THREE.Mesh(UNIT_SPHERE, rubberWhite);
  toeCap.scale.set(0.044, 0.030, 0.042);
  toeCap.position.set(0, 0.032, 0.086);
  g.add(toeCap);

  // Soft padded ankle opening (inner dark recess + tongue)
  const innerCollar = new THREE.Mesh(UNIT_CYL_10, liningMat);
  innerCollar.scale.set(0.032, 0.016, 0.038);
  innerCollar.position.set(0, 0.088, -0.068);
  g.add(innerCollar);

  const tongue = addB(g, 0.044, 0.058, 0.012, canvasMat, 0, 0.082, -0.020, -0.32);
  tongue.receiveShadow = true;

  // 3 crisp white shoelace bars across the instep
  for (let i = 0; i < 3; i++) {
    addB(g, 0.044, 0.007, 0.008, rubberWhite, 0, 0.076 - i * 0.010, -0.006 + i * 0.022, 0.25);
  }
  return g;
}

/** Helper to construct a detailed multi-part labeled bottle/jar (body, tapered neck, cap, front paper label). */
function createLabeledBottle(
  tex: NobitaTextureLibrary,
  bodyHex: string,
  capHex: string,
  title: string,
  subtitle: string,
  labelBg: string,
  labelAccent: string,
  h = 0.22,
  r = 0.042,
  pump = false
): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = tex.solid(bodyHex, tex.getQuality() === 'low' ? 0.65 : 0.22, 0.05);
  const capMat = tex.solid(capHex, 0.35, 0.08);
  const labelMat = tex.createLabelMaterial(title, subtitle, labelBg, labelAccent);

  addC(g, r, r * 0.94, h * 0.68, bodyMat, 0, h * 0.34, 0, 12);
  addC(g, r * 0.44, r, h * 0.16, bodyMat, 0, h * 0.76, 0, 12);
  addC(g, r * 0.36, r * 0.42, h * 0.12, capMat, 0, h * 0.9, 0, 10);
  addC(g, r * 0.44, r * 0.44, h * 0.04, tex.solid('#cfd6de', 0.25, 0.6), 0, h * 0.84, 0, 10);
  if (pump) {
    addC(g, 0.008, 0.008, 0.04, capMat, 0, h * 0.99, 0, 8);
    addB(g, 0.018, 0.016, 0.058, capMat, 0, h * 1.02, 0.018);
  }
  const labelMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(r + 0.002, r * 0.96 + 0.002, h * 0.44, 12, 1, true, -Math.PI * 0.48, Math.PI * 0.96),
    labelMat
  );
  labelMesh.position.set(0, h * 0.36, 0);
  g.add(labelMesh);
  return g;
}

/** Sculpted LatheGeometry ceramic mug/teacup with rim, handle & beverage surface. */
function createDetailedCup(
  tex: NobitaTextureLibrary,
  ceramicHex: string,
  drinkHex: string,
  hasHandle = true
): THREE.Group {
  const g = new THREE.Group();
  const mat = tex.solid(ceramicHex, tex.getQuality() === 'low' ? 0.55 : 0.18, 0.04);
  const body = new THREE.Mesh(MUG_LATHE_GEO, mat);
  body.receiveShadow = true;
  g.add(body);
  addC(g, 0.035, 0.035, 0.006, tex.solid(drinkHex, 0.15), 0, 0.076, 0, 10);
  if (hasHandle) {
    const handle = new THREE.Mesh(UNIT_TORUS_HALF, mat);
    handle.scale.setScalar(0.022);
    handle.rotation.z = -Math.PI / 2;
    handle.position.set(0.041, 0.048, 0);
    g.add(handle);
  }
  return g;
}

/** Helper to construct a detailed hardcover/manga book with spine, pages & readable cover label. */
function createDetailedBook(
  tex: NobitaTextureLibrary,
  title: string,
  coverHex: string,
  accentHex: string,
  w = 0.16,
  h = 0.034,
  d = 0.22
): THREE.Group {
  const g = new THREE.Group();
  const coverMat = tex.createLabelMaterial(title, 'VOL.1', coverHex, accentHex, '#faf6ec');
  const pageMat = tex.solid('#f3ebd6', 0.9);
  const spineMat = tex.solid(accentHex, 0.65);
  addB(g, w, h * 0.16, d, coverMat, 0, h * 0.92, 0);
  addB(g, w, h * 0.16, d, spineMat, 0, h * 0.08, 0);
  addB(g, w * 0.94, h * 0.68, d * 0.95, pageMat, 0.004, h * 0.5, 0);
  addB(g, 0.012, h, d, spineMat, -w * 0.49, h * 0.5, 0);
  return g;
}

/** Helper to create a hinged door pivot around its edge (hingeX/hingeZ) so it swings realistically! */
function createHingedDoor(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  t: number,
  hingeSide: 'left' | 'right' | 'top' | 'bottom',
  mat: THREE.Material,
  knobMat: THREE.Material,
  rotYParent = 0
): THREE.Group {
  const pivot = new THREE.Group();
  pivot.position.set(x, y, z);
  pivot.rotation.y = rotYParent;
  parent.add(pivot);

  let dx = 0;
  let dy = 0;
  let kx = 0;
  let ky = 0;
  if (hingeSide === 'left') {
    dx = w * 0.5;
    kx = w - 0.06;
  } else if (hingeSide === 'right') {
    dx = -w * 0.5;
    kx = -(w - 0.06);
  } else if (hingeSide === 'top') {
    dy = -h * 0.5;
    ky = -(h - 0.05);
  } else {
    dy = h * 0.5;
    ky = h - 0.05;
  }

  addB(pivot, w, h, t, mat, dx, dy, 0);
  addB(pivot, w * 0.82, h * 0.8, t + 0.006, mat, dx, dy, 0.002);
  addC(pivot, 0.013, 0.013, 0.026, knobMat, kx, ky, t * 0.5 + 0.014, 10, Math.PI / 2);
  return pivot;
}

/** Helper to create a sliding drawer box with front face + pull handle. */
function createSlidingDrawer(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  faceMat: THREE.Material,
  bodyMat: THREE.Material,
  handleMat: THREE.Material,
  rotY = 0
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  addB(g, w * 0.92, h * 0.78, d * 0.9, bodyMat, 0, 0, -d * 0.05);
  addB(g, w, h, 0.026, faceMat, 0, 0, d * 0.48);
  addB(g, Math.min(0.14, w * 0.36), 0.018, 0.028, handleMat, 0, 0.01, d * 0.48 + 0.022);
  return g;
}

/**
 * Builds and registers ALL Task 2C interactive props, knockables (40+),
 * hiding spots (10), animated mechanisms, and the Kitchen Key -> Sideboard Part #3 puzzle
 * across every room of Nobita's House.
 *
 * Every single prop is mathematically grounded against the exact measured furniture
 * bounding boxes of NobitaInteriorScene — ZERO floating items, ZERO boxy slippers,
 * and shared geometry/material pooling for cool, smooth mobile performance!
 */
export type RegisterEditablePropCallback = (
  id: string,
  name: string,
  floor: '1F' | '2F',
  category: 'furniture' | 'props',
  group: THREE.Group,
  hasCollider?: boolean
) => void;

export function populateNobitaHouse2CProps(
  root: THREE.Group,
  tex: NobitaTextureLibrary,
  mgr: PropInteractionManager,
  onRegisterEditable?: RegisterEditablePropCallback
): {
  propGroup: THREE.Group;
  keyMesh: THREE.Group;
  liveClockHands: { hourHand: THREE.Object3D; minuteHand: THREE.Object3D };
} {
  const propGroup = new THREE.Group();
  propGroup.name = 'nobita_props_2c';
  root.add(propGroup);

  const regEdit = (
    id: string,
    name: string,
    floor: '1F' | '2F',
    category: 'furniture' | 'props',
    obj: THREE.Object3D,
    hasCollider = false
  ) => {
    if (onRegisterEditable && obj instanceof THREE.Group) {
      onRegisterEditable(id, name, floor, category, obj, hasCollider);
    }
  };

  const isLow = tex.getQuality() === 'low';
  const woodWear = tex.getMaterial('woodGrainWear', 0.8, 0.8);
  const enamelMat = tex.getMaterial('enamelGloss', 0.8, 0.8);
  const steelMat = tex.getMaterial('brushedMetal', 0.6, 0.6);
  const fabricMat = tex.getMaterial('fabricWeave', 0.6, 0.6);
  const darkWood = tex.solid('#6b452c', 0.54);
  const warmWood = tex.solid('#ba8958', 0.58);
  const lightPine = tex.solid('#e2c391', 0.58);
  const chrome = tex.solid('#d5dce2', isLow ? 0.42 : 0.16, 0.88);
  const brass = tex.solid('#d9a944', isLow ? 0.45 : 0.22, 0.78);
  const ceramicWhite = tex.solid('#f5f6f2', isLow ? 0.45 : 0.16, 0.04);
  const waterStreamMat = new THREE.MeshStandardMaterial({
    color: '#9ce0ff',
    emissive: new THREE.Color('#4dbbe8'),
    emissiveIntensity: 0.25,
    transparent: true,
    opacity: 0.68,
    roughness: 0.1,
  });

  const addKnock = (
    id: string,
    room: string,
    label: string,
    obj: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    floorY: number,
    materialKind: PropNoiseMaterial,
    pickable = true,
    rotY = 0
  ) => {
    obj.position.set(x, y, z);
    obj.rotation.y = rotY;
    propGroup.add(obj);
    mgr.registerKnockable({
      id,
      room,
      label,
      object: obj,
      materialKind,
      floorY,
      pickable,
    });
    // Register every Group knockable prop in the Interior Edit Menu too!
    regEdit(`prop_${id}`, label, floorY >= Y_2F - 0.1 ? '2F' : '1F', 'props', obj, false);
  };

  /** Registers an invisible anchor on an already-sculpted interior prop/artwork so we never spawn redundant floating cubes! */
  const addAnchorInspect = (
    id: string,
    room: string,
    label: string,
    promptOff: string,
    x: number,
    y: number,
    z: number,
    msg: string
  ) => {
    const anchor = new THREE.Object3D();
    anchor.position.set(x, y, z);
    propGroup.add(anchor);
    mgr.registerProp({
      id,
      room,
      label,
      kind: 'SEARCH',
      object: anchor,
      radius: 2.0,
      promptOff,
      sfxOn: 'curtain_slide',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      persist: false,
      onActivate: () => msg,
    });
  };

  // ==========================================================================
  // 1. TOILET (1F East Wing North: x 7.30..9.55, z 2.95..4.35, floorY = 0.25)
  //    wing_toilet bbox: x [8.79, 9.49], z [3.35, 3.91], rimY = 0.68, tankTop = 1.13
  // ==========================================================================
  {
    const ROOM = 'Toilet';
    const tx = 9.12;
    const tz = 3.63;

    // Interactive Hinged Toilet Lid & Hinged Seat mounted flush on bowl rim (y = 0.67)
    const lidPivot = new THREE.Group();
    lidPivot.position.set(tx + 0.08, Y_1F + 0.425, tz);
    propGroup.add(lidPivot);
    addC(lidPivot, 0.165, 0.165, 0.022, ceramicWhite, -0.17, 0.012, 0, 14);
    mgr.registerProp({
      id: 'toilet_lid',
      room: ROOM,
      label: 'Toilet Lid',
      kind: 'HINGE_OPEN',
      object: lidPivot,
      radius: 1.8,
      promptOff: 'Lift toilet lid',
      promptOn: 'Close toilet lid',
      axis: 'z',
      closedVal: 0,
      openVal: -1.42,
      sfxOn: 'prop_knock_soft',
      noiseRadius: GAME_CONFIG.noiseRadii.normal,
    });

    const seatPivot = new THREE.Group();
    seatPivot.position.set(tx + 0.07, Y_1F + 0.405, tz);
    propGroup.add(seatPivot);
    const seatRing = new THREE.Mesh(UNIT_TORUS_FULL, ceramicWhite);
    seatRing.scale.set(0.148, 0.148, 0.11);
    seatRing.rotation.x = Math.PI / 2;
    seatRing.position.set(-0.16, 0.008, 0);
    seatPivot.add(seatRing);
    mgr.registerProp({
      id: 'toilet_seat',
      room: ROOM,
      label: 'Toilet Seat',
      kind: 'HINGE_OPEN',
      object: seatPivot,
      radius: 1.8,
      promptOff: 'Lift toilet seat',
      promptOn: 'Lower toilet seat',
      axis: 'z',
      closedVal: 0,
      openVal: -1.35,
      sfxOn: 'prop_knock_soft',
      noiseRadius: GAME_CONFIG.noiseRadii.normal,
    });

    // Chrome Flush Lever + Swirling Bowl Water + Cistern Hand-Wash Spout
    const flushLever = new THREE.Group();
    flushLever.position.set(tx + 0.18, Y_1F + 0.78, tz + 0.24);
    propGroup.add(flushLever);
    addC(flushLever, 0.012, 0.012, 0.08, chrome, 0, 0, 0.04, 10, Math.PI / 2);
    addB(flushLever, 0.07, 0.016, 0.018, chrome, -0.03, 0, 0.08);

    const swirlDisc = new THREE.Mesh(new THREE.RingGeometry(0.03, 0.11, 16), waterStreamMat);
    swirlDisc.rotation.x = -Math.PI / 2;
    swirlDisc.position.set(tx - 0.09, Y_1F + 0.27, tz);
    swirlDisc.visible = false;
    propGroup.add(swirlDisc);

    const cisternSpoutStream = addC(propGroup, 0.007, 0.007, 0.11, waterStreamMat, tx + 0.23, Y_1F + 0.91, tz, 10);
    cisternSpoutStream.visible = false;

    mgr.registerProp({
      id: 'toilet_flush',
      room: ROOM,
      label: 'Toilet Flush Lever',
      kind: 'USE',
      object: flushLever,
      radius: 1.9,
      promptOff: 'Flush toilet',
      sfxOn: 'toilet_flush',
      noiseRadius: GAME_CONFIG.noiseRadii.slam,
      persist: false,
      onActivate: (e) => {
        e.activeTimer = 2.0;
        return 'Flushed the toilet — rushing water echoes through the pipes!';
      },
      onUpdate: (dt, elapsed, e) => {
        const active = e.activeTimer > 0;
        swirlDisc.visible = active;
        cisternSpoutStream.visible = active;
        if (active) {
          swirlDisc.rotation.z += dt * 9.5;
          flushLever.rotation.x = Math.sin(e.activeTimer * 3.14) * -0.45;
          cisternSpoutStream.scale.x = 0.007 * (0.85 + Math.sin(elapsed * 26) * 0.2);
        } else {
          flushLever.rotation.x = 0;
        }
      },
    });

    const spoutKnob = addC(propGroup, 0.018, 0.018, 0.035, chrome, tx + 0.24, Y_1F + 0.91, tz - 0.08, 10);
    mgr.registerProp({
      id: 'toilet_spout_tap',
      room: ROOM,
      label: 'Tank Hand-Wash Spout',
      kind: 'TOGGLE',
      object: spoutKnob,
      radius: 1.85,
      promptOff: 'Turn on tank spout',
      promptOn: 'Turn off tank spout',
      sfxOn: 'water_tap',
      noiseRadius: GAME_CONFIG.noiseRadii.normal,
      onActivate: (e) => {
        cisternSpoutStream.visible = e.isOpen;
        return e.isOpen ? 'Cool water trickles from the tank basin spout.' : 'Shut off the tank spout.';
      },
    });

    // Wall-mounted Toilet Paper Roll Spinner flush on South toilet wall (z = 3.04)
    const tpRoll = new THREE.Group();
    tpRoll.position.set(tx - 0.14, Y_1F + 0.72, 3.05);
    propGroup.add(tpRoll);
    addB(tpRoll, 0.14, 0.02, 0.06, chrome, 0, 0.055, -0.02);
    addC(tpRoll, 0.054, 0.054, 0.11, tex.solid('#faf8f2', 0.9), 0, 0, 0.02, 14, 0, 0, Math.PI / 2);
    addB(tpRoll, 0.095, 0.12, 0.004, tex.solid('#faf8f2', 0.9), 0, -0.06, 0.072);
    mgr.registerProp({
      id: 'toilet_tp_roll',
      room: ROOM,
      label: 'Toilet Paper Roll',
      kind: 'USE',
      object: tpRoll,
      radius: 1.85,
      promptOff: 'Spin toilet paper roll',
      sfxOn: 'curtain_slide',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      persist: false,
      onUpdate: (dt, _el, e) => {
        if (e.activeTimer > 0) tpRoll.rotation.x += dt * 7.5;
      },
    });

    // Small Wall Cabinet mounted flush on East wall above Toilet (x = 9.38)
    const tCab = new THREE.Group();
    tCab.position.set(9.38, Y_1F + 1.56, 3.65);
    propGroup.add(tCab);
    addB(tCab, 0.24, 0.54, 0.68, lightPine, 0, 0, 0);
    addC(tCab, 0.05, 0.05, 0.1, ceramicWhite, -0.02, -0.12, -0.14, 10);
    addC(tCab, 0.05, 0.05, 0.1, ceramicWhite, -0.02, -0.12, 0.02, 10);
    const tCabDoor = createHingedDoor(
      tCab,
      -0.125,
      0,
      0.32,
      0.64,
      0.5,
      0.024,
      'left',
      enamelMat,
      chrome,
      -Math.PI / 2
    );
    mgr.registerProp({
      id: 'toilet_wall_cabinet',
      room: ROOM,
      label: 'Toilet Wall Cabinet',
      kind: 'HINGE_OPEN',
      object: tCabDoor,
      radius: 2.0,
      promptOff: 'Open toilet cabinet',
      promptOn: 'Close toilet cabinet',
      axis: 'y',
      closedVal: -Math.PI / 2,
      openVal: -Math.PI / 2 - 1.5,
      sfxOn: 'door_hinge',
      noiseRadius: GAME_CONFIG.noiseRadii.normal,
    });

    // Toilet Sliding Frosted Window (East exterior wall x = 9.46)
    const tWinSash = addB(propGroup, 0.03, 0.58, 0.44, tex.solid('#dbeaf0', 0.22, 0.05, { transparent: true, opacity: 0.72 }), 9.46, Y_1F + 1.55, 3.18);
    mgr.registerProp({
      id: 'toilet_window',
      room: ROOM,
      label: 'Toilet Frosted Window',
      kind: 'SLIDE_OPEN',
      object: tWinSash,
      radius: 2.1,
      promptOff: 'Slide open toilet window',
      promptOn: 'Close toilet window',
      axis: 'z',
      closedVal: 3.18,
      openVal: 3.55,
      sfxOn: 'door_slide',
      noiseRadius: GAME_CONFIG.noiseRadii.normal,
    });

    // Sculpted Realistic Japanese Toilet Slippers (grounded flush on Y_1F = 0.25, neatly paired facing toilet)
    addKnock('toilet_slipper_l', ROOM, 'Left Toilet Slipper', createSculptedSlipper(tex, '#7bb8d9', '#4c88ab', '#eef6fa'), 8.34, Y_1F, 3.46, Y_1F, 'soft', true, 0.04);
    addKnock('toilet_slipper_r', ROOM, 'Right Toilet Slipper', createSculptedSlipper(tex, '#7bb8d9', '#4c88ab', '#eef6fa'), 8.34, Y_1F, 3.68, Y_1F, 'soft', true, -0.04);

    // Cleaner Bottle grounded flush on Y_1F = 0.25
    addKnock(
      'toilet_cleaner_bottle',
      ROOM,
      'Toilet Cleaner Bottle',
      createLabeledBottle(tex, '#4ca69e', '#f2e86b', 'CLEAN', 'MINT', '#f5fbfa', '#2c857d', 0.23, 0.04),
      9.28,
      Y_1F,
      4.16,
      Y_1F,
      'plastic'
    );

    // Sculpted Lavender Air Freshener resting flush ON TOP of toilet cistern (y = 1.13)
    const airFresh = createLabeledBottle(tex, '#c3a4e0', '#f5f2fa', 'LAVENDER', 'FRESH', '#faf5ff', '#875cb0', 0.13, 0.028);
    airFresh.position.set(9.35, 1.13, 3.44);
    propGroup.add(airFresh);
    mgr.registerProp({
      id: 'toilet_air_freshener',
      room: ROOM,
      label: 'Lavender Air Freshener',
      kind: 'SEARCH',
      object: airFresh,
      radius: 1.9,
      promptOff: 'Smell air freshener',
      sfxOn: 'curtain_slide',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      persist: false,
      onActivate: () => 'Faint lavender soap scent.',
    });

    // Sculpted Porcelain Toilet Brush Caddy grounded flush on Y_1F = 0.25
    const tBrush = new THREE.Group();
    tBrush.position.set(9.28, Y_1F, 3.14);
    propGroup.add(tBrush);
    addC(tBrush, 0.055, 0.048, 0.14, ceramicWhite, 0, 0.07, 0, 12);
    addC(tBrush, 0.010, 0.010, 0.24, chrome, 0, 0.22, 0, 10);
    mgr.registerProp({
      id: 'toilet_brush',
      room: ROOM,
      label: 'Porcelain Toilet Brush',
      kind: 'SEARCH',
      object: tBrush,
      radius: 1.85,
      promptOff: 'Inspect brush caddy',
      sfxOn: 'prop_knock_soft',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      persist: false,
      onActivate: () => 'Neatly tucked in a white ceramic holder.',
    });

    addAnchorInspect('toilet_mat_check', ROOM, 'Soft Toilet Floor Mat', 'Check toilet mat', 8.58, Y_1F + 0.04, 3.63, 'Plush sky-blue cotton toilet mat.');
  }

  // ==========================================================================
  // 2. WASHROOM / LAUNDRY (1F East Wing South: x 7.30..9.55, z 6.05..7.60, floorY = 0.25)
  //    wing_vanity bbox: x [8.84, 9.43], z [6.08, 6.88], surfaceY = 1.04
  //    wing_washing_machine bbox: x [8.81, 9.44], z [6.82, 7.49], surfaceY = 1.13
  //    wing_laundry_basket bbox: x [8.21, 8.71], z [6.97, 7.47], maxY = 0.86
  // ==========================================================================
  {
    const ROOM = 'Washroom';
    const vx = 9.12;
    const vz = 6.48;

    // Hinged Twin Mirror-Cabinet Doors flush on upper mirror cabinet (x = 8.93)
    const mirrorDoorL = createHingedDoor(propGroup, vx - 0.19, Y_1F + 1.46, vz - 0.34, 0.33, 0.56, 0.024, 'left', enamelMat, chrome, -Math.PI / 2);
    const mirrorDoorR = createHingedDoor(propGroup, vx - 0.19, Y_1F + 1.46, vz + 0.34, 0.33, 0.56, 0.024, 'right', enamelMat, chrome, -Math.PI / 2);
    mgr.registerProp({
      id: 'wash_mirror_cab_l',
      room: ROOM,
      label: 'Left Mirror Cabinet',
      kind: 'HINGE_OPEN',
      object: mirrorDoorL,
      radius: 1.9,
      promptOff: 'Open left mirror cabinet',
      promptOn: 'Close left mirror cabinet',
      axis: 'y',
      closedVal: -Math.PI / 2,
      openVal: -Math.PI / 2 - 1.55,
      sfxOn: 'door_hinge',
      noiseRadius: GAME_CONFIG.noiseRadii.normal,
    });
    mgr.registerProp({
      id: 'wash_mirror_cab_r',
      room: ROOM,
      label: 'Right Mirror Cabinet',
      kind: 'HINGE_OPEN',
      object: mirrorDoorR,
      radius: 1.9,
      promptOff: 'Open right mirror cabinet',
      promptOn: 'Close right mirror cabinet',
      axis: 'y',
      closedVal: -Math.PI / 2,
      openVal: -Math.PI / 2 + 1.55,
      sfxOn: 'door_hinge',
      noiseRadius: GAME_CONFIG.noiseRadii.normal,
    });

    // Vanity Lower Twin Cupboard Doors flush on vanity front (x = 8.83)
    const vanDoorL = createHingedDoor(propGroup, 8.83, Y_1F + 0.42, vz - 0.32, 0.32, 0.56, 0.024, 'left', woodWear, chrome, -Math.PI / 2);
    const vanDoorR = createHingedDoor(propGroup, 8.83, Y_1F + 0.42, vz + 0.32, 0.32, 0.56, 0.024, 'right', woodWear, chrome, -Math.PI / 2);
    mgr.registerProp({
      id: 'wash_vanity_door_l',
      room: ROOM,
      label: 'Vanity Left Cupboard',
      kind: 'HINGE_OPEN',
      object: vanDoorL,
      radius: 1.9,
      promptOff: 'Open vanity cupboard',
      promptOn: 'Close vanity cupboard',
      axis: 'y',
      closedVal: -Math.PI / 2,
      openVal: -Math.PI / 2 - 1.5,
      sfxOn: 'door_hinge',
      noiseRadius: GAME_CONFIG.noiseRadii.normal,
    });
    mgr.registerProp({
      id: 'wash_vanity_door_r',
      room: ROOM,
      label: 'Vanity Right Cupboard',
      kind: 'HINGE_OPEN',
      object: vanDoorR,
      radius: 1.9,
      promptOff: 'Open vanity cupboard',
      promptOn: 'Close vanity cupboard',
      axis: 'y',
      closedVal: -Math.PI / 2,
      openVal: -Math.PI / 2 + 1.5,
      sfxOn: 'door_hinge',
      noiseRadius: GAME_CONFIG.noiseRadii.normal,
    });

    // Vanity Sink Tap mounted flush on vanity deck (y = 1.04)
    const sinkWaterStream = addC(propGroup, 0.009, 0.009, 0.22, waterStreamMat, vx - 0.04, 0.96, vz, 10);
    sinkWaterStream.visible = false;
    const vanityTap = addB(propGroup, 0.06, 0.026, 0.08, chrome, vx + 0.08, 1.053, vz);
    mgr.registerProp({
      id: 'wash_vanity_tap',
      room: ROOM,
      label: 'Washroom Sink Tap',
      kind: 'TOGGLE',
      object: vanityTap,
      radius: 1.9,
      promptOff: 'Turn on sink tap',
      promptOn: 'Turn off sink tap',
      sfxOn: 'water_tap',
      noiseRadius: GAME_CONFIG.noiseRadii.normal,
      onActivate: (e) => {
        sinkWaterStream.visible = e.isOpen;
        return e.isOpen ? 'Water splashes into the porcelain vanity sink.' : 'Turned off the vanity tap.';
      },
      onUpdate: (_dt, elapsed, e) => {
        if (e.isOpen) sinkWaterStream.scale.set(0.009 * (0.85 + Math.sin(elapsed * 24) * 0.18), 0.22, 0.009 * (0.85 + Math.cos(elapsed * 21) * 0.18));
      },
    });

    // Washing Machine Hinged Top Lid resting flush on washer top deck (y = 1.13)
    const wx = 9.12;
    const wz = 7.16;
    const washerLid = new THREE.Group();
    washerLid.position.set(wx + 0.18, 1.13, wz);
    propGroup.add(washerLid);
    addB(washerLid, 0.44, 0.024, 0.46, tex.solid('#d7e7f2', 0.18, 0.08, { transparent: true, opacity: 0.78 }), -0.22, 0.012, 0);
    addB(washerLid, 0.04, 0.022, 0.14, chrome, -0.41, 0.024, 0);
    mgr.registerProp({
      id: 'wash_machine_lid',
      room: ROOM,
      label: 'Washing Machine Lid',
      kind: 'HINGE_OPEN',
      object: washerLid,
      radius: 1.9,
      promptOff: 'Open washer lid',
      promptOn: 'Close washer lid',
      axis: 'z',
      closedVal: 0,
      openVal: -1.45,
      sfxOn: 'door_hinge',
      noiseRadius: GAME_CONFIG.noiseRadii.normal,
    });

    const washerStartBtn = addC(propGroup, 0.022, 0.022, 0.018, tex.solid('#4cc46e', 0.3, 0, { emissive: '#38b55d', emissiveIntensity: 0.35 }), wx + 0.23, 1.15, wz - 0.14, 10);
    mgr.registerProp({
      id: 'wash_machine_start',
      room: ROOM,
      label: 'Washing Machine Start',
      kind: 'USE',
      object: washerStartBtn,
      radius: 1.9,
      promptOff: 'Start washing machine (LOUD!)',
      sfxOn: 'washer_rumble',
      noiseRadius: 10.5,
      persist: false,
      onActivate: (e) => {
        e.activeTimer = 4.5;
        return 'Washing machine rumbles loudly — 10 m noise alert!';
      },
      onUpdate: (_dt, elapsed, e) => {
        if (e.activeTimer > 0) {
          washerLid.position.z = wz + Math.sin(elapsed * 42) * 0.008;
        } else {
          washerLid.position.z = wz;
        }
      },
    });

    // Folded Laundry sitting cleanly inside the Laundry Basket (basket top ~ 0.80)
    const laundryPile = addB(propGroup, 0.32, 0.12, 0.28, fabricMat, 8.46, 0.74, 7.22);
    mgr.registerProp({
      id: 'wash_laundry_basket',
      room: ROOM,
      label: 'Laundry Basket',
      kind: 'SEARCH',
      object: laundryPile,
      radius: 1.85,
      promptOff: 'Search laundry basket',
      promptOn: 'Pat down laundry',
      sfxOn: 'curtain_slide',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      onActivate: () => 'Just Nobita’s muddy baseball socks and folded towels.',
    });

    // Wall Towel Rail mounted flush on North Washroom Wall (z = 7.53)
    const towelRail = new THREE.Group();
    towelRail.position.set(8.2, Y_1F + 1.18, 7.53);
    propGroup.add(towelRail);
    addC(towelRail, 0.012, 0.012, 0.62, chrome, 0, 0, -0.05, 10, 0, 0, Math.PI / 2);
    addB(towelRail, 0.24, 0.42, 0.024, tex.solid('#8ec4df', 0.88), -0.14, -0.2, -0.06);
    addB(towelRail, 0.24, 0.38, 0.024, tex.solid('#f2c87d', 0.88), 0.14, -0.18, -0.06);
    mgr.registerProp({
      id: 'wash_towel_rail',
      room: ROOM,
      label: 'Hanging Hand Towels',
      kind: 'USE',
      object: towelRail,
      radius: 1.9,
      promptOff: 'Dry hands on towel',
      sfxOn: 'curtain_slide',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      persist: false,
    });

    // Grounded Knockable / Pickable Detergent (on washer deck y = 1.13), Softener & Cup (on vanity deck y = 1.04)
    addKnock(
      'wash_detergent_blue',
      ROOM,
      'Laundry Detergent',
      createLabeledBottle(tex, '#3f84c7', '#f5f5f0', 'DETERGENT', 'FRESH', '#ffffff', '#2e6aa6', 0.24, 0.044),
      9.04,
      1.13,
      7.40,
      Y_1F,
      'plastic'
    );
    addKnock(
      'wash_softener_pink',
      ROOM,
      'Fabric Softener',
      createLabeledBottle(tex, '#e88da8', '#ffffff', 'SOFTENER', 'FLORAL', '#fff4f8', '#d46186', 0.21, 0.04),
      9.08,
      1.04,
      6.16,
      Y_1F,
      'plastic'
    );
    addKnock(
      'wash_toothbrush_cup',
      ROOM,
      'Toothbrush Mug',
      createDetailedCup(tex, '#8fd4c4', '#e8f4f2', false),
      9.06,
      1.04,
      6.76,
      Y_1F,
      'glass'
    );

    // Sculpted Foaming Hand Soap Pump flush on vanity deck (y = 1.04)
    const soapPump = createLabeledBottle(tex, '#88c998', '#ffffff', 'SOAP', 'CITRUS', '#f4fff7', '#3f965d', 0.15, 0.030, true);
    soapPump.position.set(9.08, 1.04, 6.28);
    propGroup.add(soapPump);
    mgr.registerProp({
      id: 'wash_soap_dispenser',
      room: ROOM,
      label: 'Foaming Hand Soap',
      kind: 'USE',
      object: soapPump,
      radius: 1.85,
      promptOff: 'Pump hand soap',
      sfxOn: 'ui_click',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      persist: false,
      onActivate: () => 'Citrus foaming hand soap.',
    });

    // Sculpted Analog Bathroom Weight Scale flush on floor (Y_1F = 0.25)
    const scaleGrp = new THREE.Group();
    scaleGrp.position.set(8.26, Y_1F, 6.46);
    propGroup.add(scaleGrp);
    addB(scaleGrp, 0.30, 0.038, 0.28, enamelMat, 0, 0.019, 0);
    addB(scaleGrp, 0.24, 0.006, 0.20, tex.getMaterial('rubberMat', 0.24, 0.2), 0, 0.040, 0.02);
    addC(scaleGrp, 0.034, 0.034, 0.008, ceramicWhite, 0, 0.041, -0.095, 12);
    mgr.registerProp({
      id: 'wash_scale',
      room: ROOM,
      label: 'Bathroom Weight Scale',
      kind: 'USE',
      object: scaleGrp,
      radius: 1.85,
      promptOff: 'Step on scale',
      sfxOn: 'prop_knock_soft',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      persist: false,
      onActivate: () => 'Analog needle ticks softly back to zero.',
    });

    addAnchorInspect('wash_mirror_inspect', ROOM, 'Washroom Vanity Mirror', 'Look in mirror', 8.95, Y_1F + 1.48, 6.48, 'Your reflection stares calmly back from the clean glass.');
    addAnchorInspect('wash_hose_check', ROOM, 'Washer Drain Hose', 'Inspect drain hose', 8.85, Y_1F + 0.16, 7.45, 'Corrugated grey hose connected to the floor drain.');
  }

  // ==========================================================================
  // 3. BATHROOM (1F East Wing Mid: x 7.30..9.55, z 4.35..6.05, floorY = 0.25)
  //    wing_ofuro_tub bbox: x [8.42, 9.70], z [4.54, 5.87], rimY = 0.74
  //    wing_bath_wash_area bbox: x [7.56, 8.29], z [4.37, 5.11], shelfY = 0.51
  // ==========================================================================
  {
    const ROOM = 'Bathroom';

    // Animated Folding Hinoki Tub Lid resting strictly flush on tub rim (y = 0.74)!
    const tubLid = new THREE.Group();
    tubLid.position.set(8.94, 0.74, 4.78);
    propGroup.add(tubLid);
    for (let s = 0; s < 4; s++) {
      addB(tubLid, 0.58, 0.022, 0.14, lightPine, 0, 0.011, s * 0.155);
    }
    mgr.registerProp({
      id: 'bath_tub_lid',
      room: ROOM,
      label: 'Hinoki Bath Lid',
      kind: 'SLIDE_OPEN',
      object: tubLid,
      radius: 2.0,
      promptOff: 'Slide bath lid back',
      promptOn: 'Pull bath lid over tub',
      axis: 'z',
      closedVal: 4.78,
      openVal: 5.26,
      sfxOn: 'door_slide',
      noiseRadius: GAME_CONFIG.noiseRadii.normal,
    });

    // HIDING SPOT #7: Inside Bathtub behind half-closed Hinoki lid!
    mgr.registerHidingSpot({
      id: 'bathtub',
      room: ROOM,
      label: 'Inside Ofuro Bathtub',
      prompt: 'Hide inside bathtub',
      triggerPos: new THREE.Vector3(8.78, Y_1F + 0.58, 5.2),
      cameraPos: new THREE.Vector3(9.02, Y_1F + 0.65, 5.22),
      exitPos: new THREE.Vector3(8.18, Y_1F, 5.22),
      baseYaw: Math.PI / 2,
      maskKind: 'tub',
      radius: 2.05,
    });

    // Tub Faucet + Shower Mixer mounted cleanly on wall
    const tubWater = addC(propGroup, 0.012, 0.012, 0.34, waterStreamMat, 8.88, 0.76, 4.64, 10);
    tubWater.visible = false;
    const tubFaucet = addB(propGroup, 0.12, 0.04, 0.06, chrome, 8.92, 0.96, 4.54);
    mgr.registerProp({
      id: 'bath_tub_faucet',
      room: ROOM,
      label: 'Bathtub Faucet',
      kind: 'TOGGLE',
      object: tubFaucet,
      radius: 2.0,
      promptOff: 'Turn on bath tap',
      promptOn: 'Turn off bath tap',
      sfxOn: 'water_tap',
      noiseRadius: GAME_CONFIG.noiseRadii.normal,
      onActivate: (e) => {
        tubWater.visible = e.isOpen;
        return e.isOpen ? 'Hot water pours into the deep ofuro tub.' : 'Closed the bath tap.';
      },
    });

    const showerSpray = addC(propGroup, 0.025, 0.14, 0.88, waterStreamMat, 7.94, Y_1F + 0.92, 4.68, 12);
    showerSpray.visible = false;
    const showerMixer = addB(propGroup, 0.18, 0.05, 0.08, chrome, 7.94, Y_1F + 0.88, 4.44);
    mgr.registerProp({
      id: 'bath_shower_tap',
      room: ROOM,
      label: 'Shower Mixer Tap',
      kind: 'TOGGLE',
      object: showerMixer,
      radius: 2.0,
      promptOff: 'Turn on shower',
      promptOn: 'Turn off shower',
      sfxOn: 'water_tap',
      noiseRadius: GAME_CONFIG.noiseRadii.slam,
      onActivate: (e) => {
        showerSpray.visible = e.isOpen;
        return e.isOpen ? 'Warm shower sprays across the tiled wash floor.' : 'Shut off the shower.';
      },
    });

    const bathWin = addB(propGroup, 0.03, 0.62, 0.56, tex.solid('#d9edf5', 0.2, 0.06, { transparent: true, opacity: 0.72 }), 9.46, Y_1F + 1.56, 5.2);
    mgr.registerProp({
      id: 'bath_window',
      room: ROOM,
      label: 'Bathroom Frosted Window',
      kind: 'SLIDE_OPEN',
      object: bathWin,
      radius: 2.2,
      promptOff: 'Slide open bathroom window',
      promptOn: 'Close bathroom window',
      axis: 'z',
      closedVal: 5.2,
      openVal: 5.64,
      sfxOn: 'door_slide',
      noiseRadius: GAME_CONFIG.noiseRadii.normal,
    });

    const drainGrate = addC(propGroup, 0.08, 0.08, 0.010, steelMat, 8.15, Y_1F + 0.005, 5.75, 12);
    mgr.registerProp({
      id: 'bath_drain',
      room: ROOM,
      label: 'Floor Drain Grate',
      kind: 'SEARCH',
      object: drainGrate,
      radius: 1.8,
      promptOff: 'Inspect floor drain',
      sfxOn: 'prop_knock_soft',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      onActivate: () => 'Just damp tiles and a stainless hair trap.',
    });

    // Ceramic & chrome wall-mounted bath caddy shelf flush on north bathroom wall (top surface EXACTLY y = 0.51!)
    const bathCaddy = new THREE.Group();
    bathCaddy.position.set(7.94, 0.495, 4.55);
    propGroup.add(bathCaddy);
    addB(bathCaddy, 0.64, 0.030, 0.19, ceramicWhite, 0, 0, 0);
    addB(bathCaddy, 0.64, 0.014, 0.012, chrome, 0, 0.022, 0.092);
    addB(bathCaddy, 0.022, 0.09, 0.14, chrome, -0.24, -0.055, -0.02);
    addB(bathCaddy, 0.022, 0.09, 0.14, chrome, 0.24, -0.055, -0.02);

    // Shampoo, Conditioner & Soap Dish resting strictly flush on bath caddy shelf (y = 0.51!)
    addKnock(
      'bath_shampoo',
      ROOM,
      'Shampoo Bottle',
      createLabeledBottle(tex, '#4b98d9', '#ffffff', 'SHAMPOO', 'CITRUS', '#f4fbff', '#2c76b8', 0.22, 0.038, true),
      7.74,
      0.51,
      4.56,
      Y_1F,
      'plastic'
    );
    addKnock(
      'bath_conditioner',
      ROOM,
      'Conditioner Bottle',
      createLabeledBottle(tex, '#7ac794', '#ffffff', 'RINSE', 'HERB', '#f4fff7', '#3f965d', 0.22, 0.038, true),
      7.94,
      0.51,
      4.56,
      Y_1F,
      'plastic'
    );
    addKnock(
      'bath_soap_bar',
      ROOM,
      'Soap Dish & Bar',
      (() => {
        const g = new THREE.Group();
        addB(g, 0.13, 0.016, 0.09, ceramicWhite, 0, 0.008, 0);
        addB(g, 0.095, 0.026, 0.06, tex.solid('#f7cfd8', 0.45), 0, 0.024, 0);
        return g;
      })(),
      8.14,
      0.51,
      4.56,
      Y_1F,
      'plastic'
    );
    // Rubber Bath Duck resting flush on Ofuro tub rim (y = 0.74!)
    addKnock(
      'bath_yellow_duck',
      ROOM,
      'Rubber Bath Duck',
      (() => {
        const g = new THREE.Group();
        const yel = tex.solid('#f5cc3b', 0.35);
        const s1 = new THREE.Mesh(UNIT_SPHERE, yel);
        s1.scale.set(0.056, 0.038, 0.044);
        s1.position.y = 0.038;
        g.add(s1);
        const s2 = new THREE.Mesh(UNIT_SPHERE, yel);
        s2.scale.setScalar(0.030);
        s2.position.set(0.036, 0.080, 0);
        g.add(s2);
        addB(g, 0.026, 0.011, 0.020, tex.solid('#eb7d34', 0.4), 0.064, 0.075, 0);
        return g;
      })(),
      8.62,
      0.74,
      5.68,
      Y_1F,
      'soft'
    );
    // Yellow Wash Basin resting strictly flush on floor (Y_1F = 0.25!)
    addKnock(
      'bath_wash_bucket',
      ROOM,
      'Yellow Wash Basin',
      (() => {
        const g = new THREE.Group();
        addC(g, 0.135, 0.105, 0.11, tex.solid('#f5d158', 0.38), 0, 0.055, 0, 14);
        return g;
      })(),
      7.62,
      Y_1F,
      5.68,
      Y_1F,
      'plastic'
    );

    // Sculpted Natural Bath Sponge resting flush on tub corner rim (y = 0.74!)
    const loofah = new THREE.Mesh(UNIT_SPHERE, tex.solid('#f2d06b', 0.92));
    loofah.scale.set(0.065, 0.034, 0.048);
    loofah.position.set(8.56, 0.774, 4.66);
    propGroup.add(loofah);
    mgr.registerProp({
      id: 'bath_sponge_loofah',
      room: ROOM,
      label: 'Natural Bath Sponge',
      kind: 'USE',
      object: loofah,
      radius: 1.9,
      promptOff: 'Squeeze bath sponge',
      sfxOn: 'curtain_slide',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      persist: false,
      onActivate: () => 'Soft yellow bathing sponge on the tub rim.',
    });

    addAnchorInspect('bath_stool_inspect', ROOM, 'Hinoki Bath Stool', 'Sit on bath stool', 7.86, Y_1F + 0.24, 5.2, 'Warm aromatic Japanese cypress bath stool.');
    addAnchorInspect('bath_mirror_wipe', ROOM, 'Steamy Bath Mirror', 'Wipe bath mirror', 7.94, Y_1F + 1.25, 4.44, 'Wiped a clear patch across the condensation.');
  }

  // ==========================================================================
  // 4. KITCHEN & DINING (1F Back: x 1.80..8.00, z 7.60..10.80, floorY = 0.25)
  //    EXACT MEASURED BBOXES:
  //    - kitchen_counter_left: x [1.92, 2.52], z [9.21, 10.35], surfaceY = 1.12
  //    - kitchen_counter:      x [2.93, 5.57], z [10.05, 10.67], surfaceY = 1.12
  //    - kitchen_cupboards:    x [5.05, 7.15], z [10.28, 10.64], y [2.07, 2.69] (3 bays at 5.44, 6.10, 6.76)
  //    - kitchen_fridge:       x [7.20, 7.84], z [9.89, 10.55], faces -X at x = 7.19
  //    - kitchen_dining_table: x [4.26, 5.64], z [8.55, 9.35], surfaceY = 1.02
  // ==========================================================================
  const keyMesh = new THREE.Group();
  {
    const ROOM = 'Kitchen & Dining';

    // 4A. Four Base Cabinet Doors & Four Sliding Drawers strictly within kitchen_counter (x: 2.98..5.52, z = 10.04)
    //     Note: baseRotY = Math.PI flips local +X to world -X, so 'left' hinge at bx + 0.29 spans [bx-0.29 .. bx+0.29]
    for (let i = 0; i < 4; i++) {
      const bx = 3.29 + i * 0.62;
      const door = createHingedDoor(
        propGroup,
        bx + 0.29,
        Y_1F + 0.34,
        10.04,
        0.58,
        0.54,
        0.024,
        'left',
        woodWear,
        chrome,
        Math.PI
      );
      mgr.registerProp({
        id: `kitchen_base_door_${i + 1}`,
        room: ROOM,
        label: `Kitchen Base Cabinet ${i + 1}`,
        kind: 'HINGE_OPEN',
        object: door,
        radius: 1.95,
        promptOff: 'Open kitchen cabinet',
        promptOn: 'Close kitchen cabinet',
        axis: 'y',
        closedVal: Math.PI,
        openVal: Math.PI - 1.55,
        sfxOn: 'door_hinge',
        noiseRadius: GAME_CONFIG.noiseRadii.normal,
      });

      const drawer = createSlidingDrawer(
        propGroup,
        bx,
        Y_1F + 0.72,
        10.08,
        0.58,
        0.14,
        0.40,
        lightPine,
        woodWear,
        chrome,
        Math.PI
      );
      mgr.registerProp({
        id: `kitchen_base_drawer_${i + 1}`,
        room: ROOM,
        label: `Kitchen Utensil Drawer ${i + 1}`,
        kind: 'SLIDE_OPEN',
        object: drawer,
        radius: 1.95,
        promptOff: 'Open kitchen drawer',
        promptOn: 'Close kitchen drawer',
        axis: 'z',
        closedVal: 10.08,
        openVal: 9.74,
        sfxOn: 'drawer_slide',
        noiseRadius: GAME_CONFIG.noiseRadii.normal,
      });
    }

    // 4B. Three Hinged Upper Wall Cabinet Doors aligned 1:1 with kitchen_cupboards 3 bays (x: 5.44, 6.10, 6.76, z = 10.25)
    //     Center Cabinet #2 hides the SMALL BRASS KEY (Puzzle Hook for Sideboard Part #3!)
    const upperBayX = [5.44, 6.10, 6.76];
    for (let i = 0; i < upperBayX.length; i++) {
      const ux = upperBayX[i];
      const uDoor = createHingedDoor(
        propGroup,
        ux + 0.30,
        2.38,
        10.25,
        0.60,
        0.54,
        0.024,
        'left',
        enamelMat,
        brass,
        Math.PI
      );
      mgr.registerProp({
        id: `kitchen_upper_cab_${i + 1}`,
        room: ROOM,
        label: i === 1 ? 'Kitchen Tea & Key Cabinet' : `Upper Kitchen Cabinet ${i + 1}`,
        kind: 'HINGE_OPEN',
        object: uDoor,
        radius: 2.25,
        promptOff: 'Open upper cabinet',
        promptOn: 'Close upper cabinet',
        axis: 'y',
        closedVal: Math.PI,
        openVal: Math.PI - 1.65,
        sfxOn: 'door_hinge',
        noiseRadius: GAME_CONFIG.noiseRadii.normal,
      });
    }

    // SMALL BRASS KEY resting cleanly on interior shelf inside Upper Cabinet #2 (x = 6.10, y = 2.13, z = 10.38)
    keyMesh.position.set(6.10, 2.13, 10.38);
    const keyGlow = new THREE.MeshStandardMaterial({
      color: '#f2c844',
      emissive: new THREE.Color('#f5bd38'),
      emissiveIntensity: 0.7,
      roughness: 0.22,
      metalness: 0.85,
    });
    const bow = new THREE.Mesh(UNIT_TORUS_FULL, keyGlow);
    bow.scale.setScalar(0.026);
    bow.rotation.x = Math.PI / 2;
    keyMesh.add(bow);
    addC(keyMesh, 0.005, 0.005, 0.085, keyGlow, 0.055, 0, 0, 10, 0, 0, Math.PI / 2);
    addB(keyMesh, 0.012, 0.005, 0.02, keyGlow, 0.082, 0, 0.012);
    addB(keyMesh, 0.01, 0.005, 0.018, keyGlow, 0.068, 0, 0.01);
    propGroup.add(keyMesh);

    mgr.registerProp({
      id: 'item_sideboard_key',
      room: ROOM,
      label: 'Small Brass Key',
      kind: 'SEARCH',
      object: keyMesh,
      radius: 2.3,
      promptOff: 'Pick up Small Brass Key',
      sfxOn: 'key_pickup',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      persist: false,
      onActivate: (_e, manager) => {
        if (manager.hasKey('small_brass_key')) return 'Already carrying the Small Brass Key.';
        manager.grantSmallKey();
        keyMesh.visible = false;
        return 'Picked up Small Brass Key! Unlocks the Living Room Sideboard Drawer.';
      },
      onUpdate: (_dt, elapsed) => {
        if (keyMesh.visible) {
          keyMesh.rotation.y = elapsed * 1.4;
        }
      },
    });

    // 4C. Kitchen Sink 2 Taps (Hot & Cold) + Animated Running Water flush on counter (y = 1.12)
    const kSinkStream = addC(propGroup, 0.010, 0.010, 0.26, waterStreamMat, 4.25, 1.15, 10.35, 10);
    kSinkStream.visible = false;
    for (const [idx, ox, col, label] of [
      [1, -0.1, '#d9534f', 'Kitchen Hot Tap'],
      [2, 0.1, '#4a90d9', 'Kitchen Cold Tap'],
    ] as Array<[number, number, string, string]>) {
      const knob = addC(propGroup, 0.018, 0.018, 0.04, tex.solid(col, 0.35), 4.25 + ox, 1.14, 10.56, 10);
      mgr.registerProp({
        id: `kitchen_sink_tap_${idx}`,
        room: ROOM,
        label,
        kind: 'TOGGLE',
        object: knob,
        radius: 2.0,
        promptOff: `Turn on ${label.toLowerCase()}`,
        promptOn: `Turn off ${label.toLowerCase()}`,
        sfxOn: 'water_tap',
        noiseRadius: GAME_CONFIG.noiseRadii.normal,
        onActivate: (e) => {
          kSinkStream.visible = e.isOpen;
          return e.isOpen ? `${label} running into stainless sink.` : `Shut off ${label}.`;
        },
      });
    }

    // 4D. 2-Burner Gas Stove Knobs (blue flames!) + Fish Grill Drawer + Range Hood + Sculpted Whistling Kettle
    //     kitchen_counter_left bbox: x [1.92, 2.52], z [9.21, 10.35], surfaceY = 1.12
    for (let b = 0; b < 2; b++) {
      const bz = 9.54 + b * 0.42;
      const flameRing = new THREE.Mesh(
        UNIT_TORUS_FULL,
        new THREE.MeshBasicMaterial({ color: '#45b8ff' })
      );
      flameRing.scale.set(0.082, 0.082, 0.08);
      flameRing.rotation.x = Math.PI / 2;
      flameRing.position.set(2.24, 1.132, bz);
      flameRing.visible = false;
      propGroup.add(flameRing);

      const knob = addC(propGroup, 0.022, 0.022, 0.025, tex.solid('#3a3e44', 0.4), 2.53, 1.02, bz, 10, 0, 0, Math.PI / 2);
      mgr.registerProp({
        id: `kitchen_stove_burner_${b + 1}`,
        room: ROOM,
        label: `Gas Burner ${b + 1}`,
        kind: 'TOGGLE',
        object: knob,
        radius: 1.95,
        promptOff: `Ignite gas burner ${b + 1}`,
        promptOn: `Turn off gas burner ${b + 1}`,
        sfxOn: 'light_switch',
        noiseRadius: GAME_CONFIG.noiseRadii.gentle,
        onActivate: (e) => {
          flameRing.visible = e.isOpen;
          return e.isOpen ? 'Blue gas flame flickers to life!' : 'Shut off the gas burner.';
        },
        onUpdate: (_dt, elapsed, e) => {
          if (e.isOpen) flameRing.scale.set(0.082 * (0.95 + Math.sin(elapsed * 22 + b) * 0.06), 0.082 * (0.95 + Math.sin(elapsed * 22 + b) * 0.06), 0.08);
        },
      });
    }

    const grillDrawer = createSlidingDrawer(propGroup, 2.34, 0.90, 9.75, 0.34, 0.14, 0.36, steelMat, darkWood, chrome, Math.PI / 2);
    mgr.registerProp({
      id: 'kitchen_fish_grill',
      room: ROOM,
      label: 'Stove Fish Grill',
      kind: 'SLIDE_OPEN',
      object: grillDrawer,
      radius: 1.95,
      promptOff: 'Open fish grill',
      promptOn: 'Close fish grill',
      axis: 'x',
      closedVal: 2.34,
      openVal: 2.66,
      sfxOn: 'drawer_slide',
      noiseRadius: GAME_CONFIG.noiseRadii.normal,
    });

    const hoodSwitch = addB(propGroup, 0.06, 0.04, 0.18, steelMat, 2.52, Y_1F + 1.82, 9.75);
    const hoodGlow = addB(propGroup, 0.24, 0.02, 0.6, tex.solid('#fff2c4', 0.3, 0, { emissive: '#ffdf88', emissiveIntensity: 0 }), 2.26, Y_1F + 1.78, 9.75);
    mgr.registerProp({
      id: 'kitchen_range_hood',
      room: ROOM,
      label: 'Range Hood Light & Fan',
      kind: 'TOGGLE',
      object: hoodSwitch,
      radius: 2.1,
      promptOff: 'Turn on range hood fan',
      promptOn: 'Turn off range hood fan',
      sfxOn: 'light_switch',
      noiseRadius: GAME_CONFIG.noiseRadii.normal,
      onActivate: (e) => {
        (hoodGlow.material as THREE.MeshStandardMaterial).emissiveIntensity = e.isOpen ? 1.1 : 0;
        return e.isOpen ? 'Range hood lamp & exhaust fan hum softly.' : 'Range hood switched off.';
      },
    });

    // Sculpted LatheGeometry Whistling Enamel Kettle resting strictly flush on Burner 1 (y = 1.12)
    const kettle = new THREE.Group();
    kettle.position.set(2.24, 1.12, 9.54);
    propGroup.add(kettle);
    const kBody = new THREE.Mesh(KETTLE_LATHE_GEO, tex.solid('#d94d42', 0.22, 0.18));
    kBody.receiveShadow = true;
    kettle.add(kBody);
    addC(kettle, 0.016, 0.016, 0.022, tex.solid('#292624', 0.55), 0, 0.148, 0, 10);
    const kHandle = new THREE.Mesh(UNIT_TORUS_HALF, tex.solid('#292624', 0.55));
    kHandle.scale.setScalar(0.074);
    kHandle.position.set(0, 0.138, 0);
    kettle.add(kHandle);
    addC(kettle, 0.011, 0.021, 0.11, tex.solid('#d94d42', 0.22), 0.092, 0.105, 0, 10, 0, 0, -0.68);
    mgr.registerProp({
      id: 'kitchen_kettle',
      room: ROOM,
      label: 'Whistling Tea Kettle',
      kind: 'TOGGLE',
      object: kettle,
      radius: 1.95,
      promptOff: 'Boil whistling kettle',
      promptOn: 'Quiet kettle',
      sfxOn: 'kettle_whistle',
      noiseRadius: GAME_CONFIG.noiseRadii.slam,
      onActivate: (e) => (e.isOpen ? 'Kettle whistles sharply — steam rises!' : 'Lifted kettle off the heat.'),
    });

    // 4E. Two-Door Retro Fridge mounted FLUSH on kitchen_fridge front face (x = 7.19, z = 9.90..10.54)
    const fx = 7.19;
    const fz = 10.22;
    const fridgeLight = addB(propGroup, 0.06, 0.04, 0.14, tex.solid('#fff6dc', 0.2, 0, { emissive: '#ffebb0', emissiveIntensity: 0 }), 7.42, Y_1F + 1.05, fz);
    const fridgeTopDoor = createHingedDoor(propGroup, fx, Y_1F + 1.44, fz - 0.32, 0.64, 0.44, 0.042, 'left', enamelMat, chrome, -Math.PI / 2);
    const fridgeBotDoor = createHingedDoor(propGroup, fx, Y_1F + 0.64, fz - 0.32, 0.64, 1.02, 0.042, 'left', enamelMat, chrome, -Math.PI / 2);
    mgr.registerProp({
      id: 'kitchen_fridge_freezer',
      room: ROOM,
      label: 'Fridge Freezer Door',
      kind: 'HINGE_OPEN',
      object: fridgeTopDoor,
      radius: 2.05,
      promptOff: 'Open freezer door',
      promptOn: 'Close freezer door',
      axis: 'y',
      closedVal: -Math.PI / 2,
      openVal: -Math.PI / 2 - 1.55,
      sfxOn: 'door_hinge',
      noiseRadius: GAME_CONFIG.noiseRadii.normal,
    });
    mgr.registerProp({
      id: 'kitchen_fridge_main',
      room: ROOM,
      label: 'Refrigerator Door',
      kind: 'HINGE_OPEN',
      object: fridgeBotDoor,
      radius: 2.05,
      promptOff: 'Open refrigerator',
      promptOn: 'Close refrigerator',
      axis: 'y',
      closedVal: -Math.PI / 2,
      openVal: -Math.PI / 2 - 1.55,
      sfxOn: 'door_hinge',
      noiseRadius: GAME_CONFIG.noiseRadii.normal,
      onActivate: (e) => {
        (fridgeLight.material as THREE.MeshStandardMaterial).emissiveIntensity = e.isOpen ? 1.35 : 0;
        return e.isOpen ? 'Cool fridge light glows over milk, barley tea & dorayaki!' : 'Closed refrigerator door.';
      },
    });

    // 4F. Countertop Appliances — ALL strictly inside kitchen_counter (x: 2.95..5.55, z: 10.12..10.58) at y = 1.12!
    // Pop-Up Toaster (left counter x = 3.16, y = 1.12, z = 10.34)
    const toaster = new THREE.Group();
    toaster.position.set(3.16, 1.12, 10.34);
    propGroup.add(toaster);
    addB(toaster, 0.22, 0.16, 0.14, steelMat, 0, 0.08, 0);
    const toastSlices = new THREE.Group();
    toastSlices.position.set(0, 0.11, 0);
    addB(toastSlices, 0.12, 0.1, 0.018, tex.solid('#d49a56', 0.85), 0, 0, -0.025);
    addB(toastSlices, 0.12, 0.1, 0.018, tex.solid('#d49a56', 0.85), 0, 0, 0.025);
    toaster.add(toastSlices);
    mgr.registerProp({
      id: 'kitchen_toaster',
      room: ROOM,
      label: 'Pop-Up Toaster',
      kind: 'USE',
      object: toastSlices,
      radius: 1.95,
      promptOff: 'Pop up toast',
      axis: 'y',
      closedVal: 0.11,
      openVal: 0.19,
      sfxOn: 'unlock_click',
      noiseRadius: GAME_CONFIG.noiseRadii.normal,
      persist: false,
    });

    // Electric Rice Cooker strictly ON counter (x = 4.94, y = 1.12, z = 10.36)
    const riceCooker = new THREE.Group();
    riceCooker.position.set(4.94, 1.12, 10.36);
    propGroup.add(riceCooker);
    addC(riceCooker, 0.132, 0.138, 0.17, enamelMat, 0, 0.085, 0, 14);
    const rcLid = new THREE.Group();
    rcLid.position.set(0, 0.17, 0.11);
    addC(rcLid, 0.124, 0.132, 0.044, tex.solid('#f08a6c', 0.3), 0, 0.02, -0.11, 14);
    riceCooker.add(rcLid);
    mgr.registerProp({
      id: 'kitchen_rice_cooker',
      room: ROOM,
      label: 'Electric Rice Cooker',
      kind: 'USE',
      object: rcLid,
      radius: 1.95,
      promptOff: 'Open rice cooker',
      promptOn: 'Close rice cooker',
      sfxOn: 'rice_cooker_chime',
      noiseRadius: GAME_CONFIG.noiseRadii.normal,
      onActivate: (e) => {
        rcLid.rotation.x = e.isOpen ? 1.15 : 0;
        return e.isOpen ? 'Rice cooker chimes softly — warm steam inside!' : 'Closed rice cooker lid.';
      },
    });

    // Compact Retro Microwave Oven strictly ON counter (x = 5.34, y = 1.12, z = 10.35 -> extends 5.13..5.55, 100% ON counter!)
    const micro = new THREE.Group();
    micro.position.set(5.34, 1.12, 10.35);
    propGroup.add(micro);
    addB(micro, 0.42, 0.26, 0.32, enamelMat, 0, 0.13, 0);
    addB(micro, 0.09, 0.21, 0.02, tex.solid('#3a424a', 0.4), 0.15, 0.13, -0.162);
    const microDoor = createHingedDoor(micro, -0.19, 0.13, -0.165, 0.29, 0.21, 0.022, 'left', tex.solid('#2f353b', 0.25), chrome, Math.PI);
    mgr.registerProp({
      id: 'kitchen_microwave',
      room: ROOM,
      label: 'Microwave Oven',
      kind: 'HINGE_OPEN',
      object: microDoor,
      radius: 1.95,
      promptOff: 'Open microwave door',
      promptOn: 'Close microwave door',
      axis: 'y',
      closedVal: Math.PI,
      openVal: Math.PI - 1.5,
      sfxOn: 'door_hinge',
      noiseRadius: GAME_CONFIG.noiseRadii.normal,
    });

    regEdit('prop_kitchen_toaster', 'Kitchen Pop-Up Toaster', '1F', 'props', toaster, false);
    regEdit('prop_kitchen_rice_cooker', 'Kitchen Electric Rice Cooker', '1F', 'props', riceCooker, false);
    regEdit('prop_kitchen_microwave', 'Kitchen Retro Microwave', '1F', 'props', micro, false);

    // Sculpted Kitchen Step Pedal Trash Bin — tucked neatly beside refrigerator against North wall
    // (clear of East back garden door and kitchen counters, pedal facing South into kitchen!)
    const kTrash = new THREE.Group();
    kTrash.position.set(6.56, Y_1F, 10.42);
    kTrash.rotation.y = Math.PI / 2;
    propGroup.add(kTrash);
    const kTrashLid = buildSculptedPedalTrashBin(kTrash, tex);
    regEdit('prop_kitchen_trash_bin', 'Kitchen Step Trash Bin', '1F', 'props', kTrash, false);
    mgr.registerProp({
      id: 'kitchen_trash_bin',
      room: ROOM,
      label: 'Kitchen Step Trash Bin',
      kind: 'HINGE_OPEN',
      object: kTrashLid,
      radius: 1.9,
      promptOff: 'Open trash bin',
      promptOn: 'Close trash bin',
      axis: 'z',
      closedVal: 0,
      openVal: -1.35,
      sfxOn: 'prop_knock_soft',
      noiseRadius: GAME_CONFIG.noiseRadii.normal,
    });

    // Kitchen Wall Calendar mounted flush on East kitchen wall (x = 7.92)
    const kCal = addB(propGroup, 0.02, 0.52, 0.38, tex.getMaterial('calendar', 0.38, 0.52), 7.92, Y_1F + 1.56, 8.6);
    mgr.registerProp({
      id: 'kitchen_calendar',
      room: ROOM,
      label: 'Kitchen Wall Calendar',
      kind: 'USE',
      object: kCal,
      radius: 2.0,
      promptOff: 'Check kitchen calendar',
      sfxOn: 'curtain_slide',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      persist: false,
      onActivate: () => 'Circle on Friday: "Train maintenance & neighborhood festival!"',
    });

    // Sculpted Cutting Board + Knife strictly ON kitchen_counter (x = 3.84, y = 1.12, z = 10.28)
    const cuttingBoard = new THREE.Group();
    addB(cuttingBoard, 0.32, 0.022, 0.22, lightPine, 0, 0.011, 0);
    addB(cuttingBoard, 0.18, 0.008, 0.032, steelMat, 0.02, 0.026, 0.02, 0, 0.35);
    addB(cuttingBoard, 0.09, 0.018, 0.024, darkWood, -0.09, 0.028, 0.06, 0, 0.35);
    addKnock('kitchen_cutting_board', ROOM, 'Cutting Board', cuttingBoard, 3.84, 1.12, 10.28, Y_1F, 'wood');

    // Pots & Frying Pan strictly ON kitchen_counter_left (x: 1.92..2.52, z: 9.21..10.35, y = 1.12)
    const soupPot = new THREE.Group();
    addC(soupPot, 0.105, 0.102, 0.12, steelMat, 0, 0.06, 0, 14);
    addC(soupPot, 0.108, 0.108, 0.014, steelMat, 0, 0.125, 0, 14);
    addC(soupPot, 0.016, 0.016, 0.02, darkWood, 0, 0.142, 0, 10);
    addKnock('kitchen_soup_pot', ROOM, 'Stainless Soup Pot', soupPot, 2.24, 1.12, 9.96, Y_1F, 'metal');

    const fryPan = new THREE.Group();
    addC(fryPan, 0.125, 0.11, 0.038, tex.solid('#353940', 0.42, 0.72), 0, 0.019, 0, 14);
    addB(fryPan, 0.17, 0.018, 0.026, darkWood, 0.18, 0.034, 0, 0, 0, 0.18);
    // Placed at z = 9.34 (strictly inside counter_left [9.21, 10.35]!)
    addKnock('kitchen_frying_pan', ROOM, 'Iron Frying Pan', fryPan, 2.24, 1.12, 9.34, Y_1F, 'metal');

    // 3 Sculpted LatheGeometry Ceramic Plates neatly stacked/aligned ON counter (x = 4.66, y = 1.12, z = 10.28)
    for (let p = 0; p < 3; p++) {
      const plate = new THREE.Group();
      const pm = new THREE.Mesh(PLATE_LATHE_GEO, ceramicWhite);
      pm.receiveShadow = true;
      plate.add(pm);
      addKnock(`kitchen_plate_${p + 1}`, ROOM, `Ceramic Plate ${p + 1}`, plate, 4.68, 1.12 + p * 0.022, 10.28, Y_1F, 'glass');
    }

    // Sculpted Dish Soap Pump, Dual-Layer Kitchen Sponge, Sugar Jar & Flour Tin strictly ON counter (y = 1.12)
    const dishSoap = createLabeledBottle(tex, '#62c46e', '#ffffff', 'DISH', 'LEMON', '#f5fff2', '#389944', 0.18, 0.032, true);
    dishSoap.position.set(4.52, 1.12, 10.50);
    propGroup.add(dishSoap);
    mgr.registerProp({
      id: 'kitchen_dish_soap',
      room: ROOM,
      label: 'Dish Soap Bottle',
      kind: 'SEARCH',
      object: dishSoap,
      radius: 1.9,
      promptOff: 'Inspect dish soap',
      sfxOn: 'curtain_slide',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      persist: false,
      onActivate: () => 'Lemon-scented Showa dishwashing liquid.',
    });

    const spongeGrp = new THREE.Group();
    spongeGrp.position.set(4.42, 1.12, 10.48);
    propGroup.add(spongeGrp);
    addB(spongeGrp, 0.09, 0.022, 0.058, tex.solid('#f2d04b', 0.92), 0, 0.011, 0);
    addB(spongeGrp, 0.09, 0.008, 0.058, tex.solid('#4b8f52', 0.95), 0, 0.026, 0);
    mgr.registerProp({
      id: 'kitchen_sponge',
      room: ROOM,
      label: 'Kitchen Sponge',
      kind: 'USE',
      object: spongeGrp,
      radius: 1.85,
      promptOff: 'Squeeze sponge',
      sfxOn: 'curtain_slide',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      persist: false,
      onActivate: () => 'Still slightly damp beside the stainless sink.',
    });

    const sugarJar = createLabeledBottle(tex, '#f7f5f0', '#c88c54', 'SUGAR', 'FINE', '#ffffff', '#b87a3d', 0.14, 0.038);
    sugarJar.position.set(3.44, 1.12, 10.46);
    propGroup.add(sugarJar);
    mgr.registerProp({
      id: 'kitchen_sugar_jar',
      room: ROOM,
      label: 'Sugar Jar',
      kind: 'SEARCH',
      object: sugarJar,
      radius: 1.9,
      promptOff: 'Open sugar jar',
      sfxOn: 'prop_knock_soft',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      persist: false,
      onActivate: () => 'White granulated sugar with a tiny wooden spoon.',
    });

    const flourTin = createLabeledBottle(tex, '#ebd8b0', '#ba854e', 'FLOUR', 'MIX', '#fff9eb', '#a66e38', 0.17, 0.045);
    flourTin.position.set(3.64, 1.12, 10.46);
    propGroup.add(flourTin);
    mgr.registerProp({
      id: 'kitchen_flour_tin',
      room: ROOM,
      label: 'Flour Canister',
      kind: 'SEARCH',
      object: flourTin,
      radius: 1.9,
      promptOff: 'Open flour canister',
      sfxOn: 'prop_knock_soft',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      persist: false,
      onActivate: () => 'Dorayaki pancake mix & wheat flour inside!',
    });

    // Wall-mounted Oven Mitts, Utensil Rack & Kitchen Timer flush on walls!
    const ovenMitts = new THREE.Group();
    ovenMitts.position.set(1.86, Y_1F + 1.38, 9.25);
    propGroup.add(ovenMitts);
    addB(ovenMitts, 0.025, 0.22, 0.14, tex.solid('#e88b76', 0.88), 0, 0, 0);
    addB(ovenMitts, 0.026, 0.07, 0.06, tex.solid('#f2c0b2', 0.88), 0, -0.02, 0.07);
    mgr.registerProp({
      id: 'kitchen_oven_mitts',
      room: ROOM,
      label: 'Hanging Oven Mitts',
      kind: 'SEARCH',
      object: ovenMitts,
      radius: 1.9,
      promptOff: 'Check oven mitts',
      sfxOn: 'curtain_slide',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      persist: false,
      onActivate: () => 'Quilted floral oven mitts hanging by the stove.',
    });

    const ladleRack = new THREE.Group();
    ladleRack.position.set(1.86, Y_1F + 1.38, 9.75);
    propGroup.add(ladleRack);
    addB(ladleRack, 0.02, 0.024, 0.42, chrome, 0, 0.12, 0);
    addC(ladleRack, 0.008, 0.008, 0.24, steelMat, 0.015, -0.01, -0.10, 10);
    addC(ladleRack, 0.008, 0.008, 0.24, steelMat, 0.015, -0.01, 0.08, 10);
    mgr.registerProp({
      id: 'kitchen_ladle_rack',
      room: ROOM,
      label: 'Wall Utensil Rack',
      kind: 'SEARCH',
      object: ladleRack,
      radius: 1.9,
      promptOff: 'Inspect soup ladle',
      sfxOn: 'prop_knock_soft',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      persist: false,
      onActivate: () => 'Polished steel ladle, spatula & skimmer.',
    });

    const kTimer = new THREE.Group();
    kTimer.position.set(2.86, Y_1F + 1.42, 10.69);
    propGroup.add(kTimer);
    addC(kTimer, 0.055, 0.055, 0.028, enamelMat, 0, 0, 0, 14, Math.PI / 2);
    addC(kTimer, 0.042, 0.042, 0.032, ceramicWhite, 0, 0, -0.004, 14, Math.PI / 2);
    mgr.registerProp({
      id: 'kitchen_wall_clock',
      room: ROOM,
      label: 'Kitchen Timer',
      kind: 'USE',
      object: kTimer,
      radius: 2.0,
      promptOff: 'Twist kitchen timer',
      sfxOn: 'unlock_click',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      persist: false,
      onActivate: () => 'Tick-tick-tick... DING!',
    });

    // Dining Tableware — ALL strictly grounded flush on kitchen_dining_table (x: 4.26..5.64, z: 8.55..9.35, surfaceY = 1.02!)
    addKnock('kitchen_soy_sauce', ROOM, 'Soy Sauce Bottle', createLabeledBottle(tex, '#331c10', '#d9453c', 'SOY SAUCE', 'SHOYU', '#f7edd5', '#b8352a', 0.19, 0.030), 4.92, 1.02, 8.84, Y_1F, 'glass');
    addKnock('kitchen_spice_salt', ROOM, 'Salt Shaker', createLabeledBottle(tex, '#f2f4f7', '#5aa4d4', 'SALT', 'SEA', '#ffffff', '#3d82b5', 0.12, 0.024), 4.78, 1.02, 9.14, Y_1F, 'glass');
    addKnock('kitchen_spice_pepper', ROOM, 'Pepper Jar', createLabeledBottle(tex, '#59483b', '#2b2622', 'PEPPER', 'BLACK', '#f5eee2', '#4a382c', 0.12, 0.024), 4.96, 1.02, 9.14, Y_1F, 'glass');
    addKnock('kitchen_tea_tin', ROOM, 'Green Tea Tin', createLabeledBottle(tex, '#4e8a52', '#d9a944', 'GREEN TEA', 'SENCHA', '#edf7e8', '#346e39', 0.16, 0.040), 4.62, 1.02, 8.76, Y_1F, 'metal');

    addKnock('dining_cup_1', ROOM, 'Green Teacup', createDetailedCup(tex, '#d9ead3', '#8cb85c', false), 4.46, 1.02, 8.94, Y_1F, 'glass');
    addKnock('dining_cup_2', ROOM, 'Blue Teacup', createDetailedCup(tex, '#d4e6f5', '#8cb85c', false), 5.36, 1.02, 9.16, Y_1F, 'glass');
    addKnock('dining_bowl_1', ROOM, 'Rice Bowl', (() => {
      const g = new THREE.Group();
      const bm = new THREE.Mesh(BOWL_LATHE_GEO, tex.solid('#f0eee8', 0.22));
      bm.receiveShadow = true;
      g.add(bm);
      return g;
    })(), 5.24, 1.02, 8.72, Y_1F, 'glass');
    // Milk Carton & Orange Juice neatly set for breakfast on the dining table (y = 1.02 — NEVER floating in air!)
    addKnock('fridge_milk_carton', ROOM, 'Milk Carton', createLabeledBottle(tex, '#ffffff', '#3d82c4', 'MILK', 'FRESH', '#eef7ff', '#2b6cb0', 0.20, 0.036), 5.44, 1.02, 8.74, Y_1F, 'plastic');
    addKnock('fridge_juice_bottle', ROOM, 'Orange Juice', createLabeledBottle(tex, '#f29f38', '#f5f5f0', 'ORANGE', '100%', '#fff5e6', '#d97706', 0.21, 0.036), 5.48, 1.02, 8.96, Y_1F, 'glass');

    // Recipe Book, Napkin Holder & Lacquer Chopstick Case flush on dining table (y = 1.02)
    const recipeBook = createDetailedBook(tex, 'RECIPES', '#d96b52', '#f2d06b', 0.17, 0.026, 0.23);
    recipeBook.position.set(4.44, 1.02, 9.18);
    propGroup.add(recipeBook);
    mgr.registerProp({
      id: 'kitchen_recipe_book',
      room: ROOM,
      label: 'Mama’s Recipe Book',
      kind: 'SEARCH',
      object: recipeBook,
      radius: 1.9,
      promptOff: 'Flip recipe book',
      sfxOn: 'curtain_slide',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      persist: false,
      onActivate: () => 'Handwritten recipes for curry rice & dorayaki.',
    });

    const napkinHolder = new THREE.Group();
    napkinHolder.position.set(5.26, 1.02, 8.92);
    propGroup.add(napkinHolder);
    addB(napkinHolder, 0.11, 0.012, 0.052, warmWood, 0, 0.006, 0);
    addB(napkinHolder, 0.10, 0.09, 0.024, ceramicWhite, 0, 0.052, 0);
    addB(napkinHolder, 0.11, 0.065, 0.008, warmWood, 0, 0.038, -0.022);
    addB(napkinHolder, 0.11, 0.065, 0.008, warmWood, 0, 0.038, 0.022);
    mgr.registerProp({
      id: 'kitchen_napkin_holder',
      room: ROOM,
      label: 'Table Napkin Holder',
      kind: 'USE',
      object: napkinHolder,
      radius: 1.85,
      promptOff: 'Take a paper napkin',
      sfxOn: 'curtain_slide',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      persist: false,
      onActivate: () => 'Crisp folded paper napkins.',
    });

    const chopBox = new THREE.Group();
    chopBox.position.set(4.56, 1.02, 9.12);
    propGroup.add(chopBox);
    addB(chopBox, 0.24, 0.034, 0.072, tex.solid('#8c4c32', 0.35), 0, 0.017, 0);
    addB(chopBox, 0.246, 0.010, 0.076, tex.solid('#a65e3e', 0.3), 0, 0.036, 0);
    mgr.registerProp({
      id: 'kitchen_chopstick_box',
      room: ROOM,
      label: 'Chopstick Case',
      kind: 'SEARCH',
      object: chopBox,
      radius: 1.85,
      promptOff: 'Open chopstick case',
      sfxOn: 'prop_knock_soft',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      persist: false,
      onActivate: () => 'Family lacquer chopsticks neatly arranged.',
    });

    // Dining Chairs push hooks
    (
      [
        [4.6, 8.45],
        [5.3, 8.45],
        [4.6, 9.45],
        [5.3, 9.45],
      ] as Array<[number, number]>
    ).forEach(([cx, cz], idx) => {
      const chairTag = new THREE.Object3D();
      chairTag.position.set(cx, Y_1F + 0.45, cz);
      propGroup.add(chairTag);
      mgr.registerProp({
        id: `dining_chair_push_${idx + 1}`,
        room: ROOM,
        label: `Dining Chair ${idx + 1}`,
        kind: 'PUSH_KNOCK',
        object: chairTag,
        radius: 1.75,
        promptOff: `Slide dining chair ${idx + 1}`,
        sfxOn: 'drawer_slide',
        noiseRadius: GAME_CONFIG.noiseRadii.slam,
        persist: false,
        onActivate: () => 'Chair legs scrape loudly across the kitchen floor!',
      });
    });
  }

  // ==========================================================================
  // 5. NOBITA'S ROOM (2F West: x 0.0..4.90, z 2.20..8.80, floorY = Y_2F = 3.35)
  //    EXACT MEASURED BBOXES:
  //    - nobita_desk:         x [1.62, 3.18], z [2.31, 3.11], surfaceY = 4.13
  //    - nobita_pink_cabinet: x [0.11, 0.59], z [2.30, 3.06], surfaceY = 4.05
  //    - nobita_bookshelf:    x [0.10, 0.58], z [5.40, 7.60], top = 5.62
  //    - nobita_back_chest:   x [2.08, 3.02], z [8.21, 8.67], surfaceY = 4.17
  // ==========================================================================
  {
    const ROOM = "Nobita's Room (2F)";
    const deskX = 2.4;
    const deskZ = 2.7;

    // 2 Lower Sliding Drawers flush in Nobita's Study Desk
    for (let di = 0; di < 2; di++) {
      const dGrp = createSlidingDrawer(
        propGroup,
        deskX + 0.54,
        Y_2F + 0.16 + di * 0.23,
        deskZ + 0.04,
        0.38,
        0.18,
        0.58,
        lightPine,
        warmWood,
        darkWood,
        0
      );
      mgr.registerProp({
        id: `nobita_desk_drawer_low_${di + 1}`,
        room: ROOM,
        label: `Desk Lower Drawer ${di + 1}`,
        kind: 'SLIDE_OPEN',
        object: dGrp,
        radius: 1.9,
        promptOff: `Open desk drawer ${di + 1}`,
        promptOn: `Close desk drawer ${di + 1}`,
        axis: 'z',
        closedVal: deskZ + 0.04,
        openVal: deskZ + 0.36,
        sfxOn: 'drawer_slide',
        noiseRadius: GAME_CONFIG.noiseRadii.normal,
      });
    }

    // Interactive Desk Lamp Bulb nestled cleanly inside the sculpted desk lamp shade
    const deskLampBulb = new THREE.Mesh(
      UNIT_SPHERE,
      new THREE.MeshStandardMaterial({
        color: '#fff6d8',
        emissive: new THREE.Color('#ffd470'),
        emissiveIntensity: 0.2,
        roughness: 0.25,
      })
    );
    deskLampBulb.scale.setScalar(0.040);
    deskLampBulb.position.set(deskX - 0.54, Y_2F + 1.12, deskZ - 0.18);
    propGroup.add(deskLampBulb);
    mgr.registerProp({
      id: 'nobita_desk_lamp',
      room: ROOM,
      label: "Nobita's Desk Lamp",
      kind: 'TOGGLE',
      object: deskLampBulb,
      radius: 1.95,
      promptOff: 'Switch on desk lamp',
      promptOn: 'Switch off desk lamp',
      sfxOn: 'light_switch',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      onActivate: (e) => {
        (deskLampBulb.material as THREE.MeshStandardMaterial).emissiveIntensity = e.isOpen ? 1.85 : 0.15;
        return e.isOpen ? 'Warm desk lamp illuminates Nobita’s homework!' : 'Clicked desk lamp off.';
      },
    });

    const chairSpinner = new THREE.Object3D();
    chairSpinner.position.set(deskX - 0.1, Y_2F + 0.45, deskZ + 0.76);
    propGroup.add(chairSpinner);
    mgr.registerProp({
      id: 'nobita_swivel_chair',
      room: ROOM,
      label: 'Swivel Study Chair',
      kind: 'USE',
      object: chairSpinner,
      radius: 1.9,
      promptOff: 'Spin swivel chair',
      sfxOn: 'door_hinge',
      noiseRadius: GAME_CONFIG.noiseRadii.normal,
      persist: false,
      onActivate: () => 'Swivel chair spins with a squeak!',
    });

    addAnchorInspect('nobita_calendar_inspect', ROOM, "Nobita's Calendar", 'Read wall calendar', 3.74, Y_2F + 1.56, 2.32, 'Red ink note: "Math test tomorrow — 0 points again?!"');

    const radioGlow = addB(propGroup, 0.04, 0.05, 0.16, tex.solid('#63e0a8', 0.25, 0, { emissive: '#3fe094', emissiveIntensity: 0 }), 0.43, Y_2F + 2.06, 7.05);
    mgr.registerProp({
      id: 'nobita_bookshelf_radio',
      room: ROOM,
      label: 'Retro AM/FM Radio',
      kind: 'TOGGLE',
      object: radioGlow,
      radius: 2.2,
      promptOff: 'Turn on retro radio',
      promptOn: 'Turn off retro radio',
      sfxOn: 'hifi_toggle',
      noiseRadius: GAME_CONFIG.noiseRadii.slam,
      onActivate: (e) => {
        (radioGlow.material as THREE.MeshStandardMaterial).emissiveIntensity = e.isOpen ? 1.25 : 0;
        return e.isOpen ? 'Retro radio crackles with a nostalgic 90s jingle!' : 'Switched radio off.';
      },
    });

    // Pink Cabinet 2 Sliding Drawers flush in nobita_pink_cabinet (x: 0.11..0.59, z: 2.30..3.06)
    for (let pi = 0; pi < 2; pi++) {
      const pDr = createSlidingDrawer(propGroup, 0.36, Y_2F + 0.22 + pi * 0.30, 2.68, 0.64, 0.22, 0.40, tex.solid('#e79d9d', 0.6), tex.solid('#dc8484', 0.65), brass, Math.PI / 2);
      mgr.registerProp({
        id: `nobita_pink_cab_drawer_${pi + 1}`,
        room: ROOM,
        label: `Pink Cabinet Drawer ${pi + 1}`,
        kind: 'SLIDE_OPEN',
        object: pDr,
        radius: 1.95,
        promptOff: 'Open pink drawer',
        promptOn: 'Close pink drawer',
        axis: 'x',
        closedVal: 0.36,
        openVal: 0.64,
        sfxOn: 'drawer_slide',
        noiseRadius: GAME_CONFIG.noiseRadii.normal,
      });
    }

    // Nobita's Red Randoseru School Bag grounded strictly flush on floor Y_2F = 3.35
    const randoseru = new THREE.Group();
    randoseru.position.set(1.42, Y_2F, 2.75);
    propGroup.add(randoseru);
    addB(randoseru, 0.26, 0.34, 0.16, tex.solid('#c93a36', 0.42), 0, 0.17, 0);
    addB(randoseru, 0.27, 0.24, 0.04, tex.solid('#d94843', 0.38), 0, 0.22, 0.085);
    addB(randoseru, 0.04, 0.05, 0.02, brass, 0, 0.1, 0.105);
    mgr.registerProp({
      id: 'nobita_school_bag',
      room: ROOM,
      label: "Nobita's School Bag",
      kind: 'SEARCH',
      object: randoseru,
      radius: 1.85,
      promptOff: 'Search school bag',
      sfxOn: 'curtain_slide',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      onActivate: () => 'Crumpled 0-point math quizzes and a wooden ruler inside!',
    });

    const nCurtain = addB(propGroup, 0.54, 1.38, 0.04, tex.getMaterial('curtainGreen', 0.54, 1.38), 1.52, Y_2F + 1.52, 2.34);
    mgr.registerProp({
      id: 'nobita_front_curtain',
      room: ROOM,
      label: "Nobita's Window Curtain",
      kind: 'SLIDE_OPEN',
      object: nCurtain,
      radius: 2.1,
      promptOff: 'Draw green curtain',
      promptOn: 'Open green curtain',
      axis: 'x',
      closedVal: 1.52,
      openVal: 2.18,
      sfxOn: 'curtain_slide',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
    });

    // HIDING SPOTS #1, #2, #3 in Nobita's Room!
    mgr.registerHidingSpot({
      id: 'oshiire_upper',
      room: ROOM,
      label: "Oshiire Upper Shelf (Doraemon's Bed)",
      prompt: 'Hide in oshiire (upper shelf)',
      triggerPos: new THREE.Vector3(3.85, Y_2F + 1.38, 3.65),
      cameraPos: new THREE.Vector3(4.24, Y_2F + 1.48, 3.65),
      exitPos: new THREE.Vector3(3.38, Y_2F, 3.65),
      baseYaw: Math.PI / 2,
      maskKind: 'slats',
      radius: 2.1,
    });
    mgr.registerHidingSpot({
      id: 'oshiire_lower',
      room: ROOM,
      label: 'Oshiire Lower Shelf',
      prompt: 'Hide in oshiire (lower shelf)',
      triggerPos: new THREE.Vector3(3.85, Y_2F + 0.52, 4.35),
      cameraPos: new THREE.Vector3(4.24, Y_2F + 0.62, 4.35),
      exitPos: new THREE.Vector3(3.38, Y_2F, 4.35),
      baseYaw: Math.PI / 2,
      maskKind: 'slats',
      radius: 2.1,
    });
    mgr.registerHidingSpot({
      id: 'nobita_curtain',
      room: ROOM,
      label: "Behind Nobita's Side Curtain",
      prompt: 'Hide behind green curtain',
      triggerPos: new THREE.Vector3(0.45, Y_2F + 1.1, 3.95),
      cameraPos: new THREE.Vector3(0.24, Y_2F + 1.15, 3.95),
      exitPos: new THREE.Vector3(0.92, Y_2F, 3.95),
      baseYaw: -Math.PI / 2,
      maskKind: 'curtain',
      radius: 2.0,
    });

    // 9 Grounded Knockable / Pickable Books, Alarm Clock, Trophy, Baseball, Pencil Cup & Robot!
    // Floor items at Y_2F = 3.35, Desk items at surfaceY = 4.13, Pink Cabinet items at surfaceY = 4.05!
    addKnock('nobita_manga_1', ROOM, 'Shonen Manga Vol.1', createDetailedBook(tex, 'MANGA', '#e05d4e', '#f2c844'), 2.78, Y_2F, 4.92, Y_2F, 'soft');
    addKnock('nobita_manga_2', ROOM, 'Space Hero Comic', createDetailedBook(tex, 'HERO', '#3f84c7', '#f0a638'), 2.98, Y_2F, 4.82, Y_2F, 'soft', true, 0.25);
    addKnock('nobita_book_math', ROOM, 'Math Textbook', createDetailedBook(tex, 'MATH', '#5aa86e', '#2c5c39'), 2.15, 4.13, 2.74, Y_2F, 'soft');
    addKnock('nobita_book_dino', ROOM, 'Dinosaur Guide', createDetailedBook(tex, 'DINOS', '#8f5cb8', '#f2d06b'), 2.68, 4.13, 2.72, Y_2F, 'soft');
    addKnock('nobita_alarm_clock', ROOM, 'Twin-Bell Alarm Clock', (() => {
      const g = new THREE.Group();
      addC(g, 0.055, 0.055, 0.04, tex.solid('#d94c42', 0.3), 0, 0.058, 0, 14, Math.PI / 2);
      addC(g, 0.045, 0.045, 0.042, ceramicWhite, 0, 0.058, 0.002, 14, Math.PI / 2);
      addC(g, 0.022, 0.022, 0.018, chrome, -0.042, 0.112, 0, 10);
      addC(g, 0.022, 0.022, 0.018, chrome, 0.042, 0.112, 0, 10);
      addC(g, 0.008, 0.008, 0.018, chrome, -0.026, 0.009, 0, 8, 0, 0, 0.3);
      addC(g, 0.008, 0.008, 0.018, chrome, 0.026, 0.009, 0, 8, 0, 0, -0.3);
      return g;
    })(), 2.96, 4.13, 2.54, Y_2F, 'metal');
    // Trophy & Baseball resting flush on top of Nobita's Pink Cabinet (exact top y = 4.13, clear of ornament!)
    addKnock('nobita_trophy', ROOM, 'Golden Trophy', (() => {
      const g = new THREE.Group();
      addB(g, 0.08, 0.044, 0.08, darkWood, 0, 0.022, 0);
      addC(g, 0.052, 0.024, 0.12, brass, 0, 0.104, 0, 12);
      return g;
    })(), 0.35, 4.13, 2.40, Y_2F, 'metal');
    addKnock('nobita_baseball', ROOM, 'Baseball', (() => {
      const g = new THREE.Group();
      const s = new THREE.Mesh(UNIT_SPHERE, ceramicWhite);
      s.scale.setScalar(0.040);
      s.position.y = 0.040;
      g.add(s);
      return g;
    })(), 0.35, 4.13, 2.86, Y_2F, 'wood');
    addKnock('nobita_pencil_cup', ROOM, 'Pencil Holder', createDetailedCup(tex, '#f2c844', '#4d82ba', false), 2.52, 4.13, 2.48, Y_2F, 'plastic');
    addKnock('nobita_toy_robot', ROOM, 'Tin Toy Robot', (() => {
      const g = new THREE.Group();
      addB(g, 0.09, 0.12, 0.06, tex.solid('#4b8cc4', 0.35, 0.6), 0, 0.11, 0);
      addB(g, 0.065, 0.065, 0.06, steelMat, 0, 0.20, 0);
      addB(g, 0.03, 0.05, 0.04, tex.solid('#d9534f', 0.4), -0.026, 0.025, 0);
      addB(g, 0.03, 0.05, 0.04, tex.solid('#d9534f', 0.4), 0.026, 0.025, 0);
      return g;
    })(), 1.15, Y_2F, 4.9, Y_2F, 'metal');

    // Sculpted World Globe, Bamboo Ruler & Homework Notebook strictly flush on Desk (y = 4.13)!
    const globe = new THREE.Group();
    globe.position.set(1.86, 4.13, 2.86);
    propGroup.add(globe);
    addC(globe, 0.048, 0.056, 0.018, darkWood, 0, 0.009, 0, 12);
    addC(globe, 0.008, 0.008, 0.045, brass, 0, 0.036, 0, 8);
    const gBall = new THREE.Mesh(UNIT_SPHERE, tex.solid('#5fa4d4', 0.42));
    gBall.scale.setScalar(0.065);
    gBall.position.y = 0.118;
    globe.add(gBall);
    mgr.registerProp({
      id: 'nobita_globe',
      room: ROOM,
      label: 'Desk World Globe',
      kind: 'USE',
      object: globe,
      radius: 1.9,
      promptOff: 'Spin world globe',
      sfxOn: 'ui_click',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      persist: false,
      onActivate: () => 'Tiny plastic globe spins past Japan.',
    });

    const ruler = addB(propGroup, 0.28, 0.008, 0.032, tex.solid('#d9bc82', 0.6), 2.40, 4.134, 2.94, 0, 0.08);
    mgr.registerProp({
      id: 'nobita_ruler',
      room: ROOM,
      label: 'Bamboo Ruler',
      kind: 'SEARCH',
      object: ruler,
      radius: 1.85,
      promptOff: 'Inspect bamboo ruler',
      sfxOn: 'prop_knock_soft',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      persist: false,
      onActivate: () => '30 cm bamboo ruler with pencil doodles.',
    });

    const notebook = createDetailedBook(tex, 'MATH 0', '#f5f2e8', '#4d82ba', 0.18, 0.014, 0.24);
    notebook.position.set(2.38, 4.13, 2.68);
    propGroup.add(notebook);
    mgr.registerProp({
      id: 'nobita_eraser',
      room: ROOM,
      label: 'Notebook & Eraser',
      kind: 'SEARCH',
      object: notebook,
      radius: 1.85,
      promptOff: 'Inspect homework notebook',
      sfxOn: 'curtain_slide',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      persist: false,
      onActivate: () => 'Half-finished arithmetic worksheet.',
    });

    // Invisible anchors on existing detailed Nobita's Room props (ZERO floating cubes!)
    addAnchorInspect('nobita_chalkboard_er', ROOM, 'Chalkboard & Eraser', 'Wipe chalkboard', 0.16, Y_2F + 1.32, 2.75, 'Chalk dust puffs off the little green board.');
    addAnchorInspect('nobita_shelf_vol1', ROOM, 'Encyclopedia Shelf', 'Browse encyclopedias', 0.48, Y_2F + 1.56, 6.1, 'Dusty pictorial encyclopedias of trains & insects.');
    addAnchorInspect('nobita_shelf_vol2', ROOM, 'Adventure Comics', 'Browse comic row', 0.48, Y_2F + 1.12, 6.7, 'Complete set of Robot Detective comics!');
    addAnchorInspect('nobita_shelf_box', ROOM, 'Lower Toy Bin', 'Search lower toy bin', 0.48, Y_2F + 0.32, 6.5, 'Marbles, kendama, and tangled cat’s cradle string.');
    addAnchorInspect('nobita_oshiire_box1', ROOM, 'Cardboard Storage Box', 'Search storage box', 4.35, Y_2F + 0.32, 3.92, 'Old winter sweaters smelling of cedar mothballs.');
    addAnchorInspect('nobita_oshiire_pillow', ROOM, 'Oshiire Yellow Pillow', 'Fluff futon pillow', 4.35, Y_2F + 1.18, 3.05, 'A cozy yellow pillow tucked beside the futon.');
    addAnchorInspect('nobita_bat_inspect', ROOM, 'Wooden Baseball Bat', 'Check baseball bat', 0.85, Y_2F + 0.42, 5.05, 'Scuffed wooden bat ready for the Empty Lot.');
    addAnchorInspect('nobita_chest_drawer1', ROOM, 'Back Chest Drawer 1', 'Open back chest drawer', 2.3, Y_2F + 0.46, 8.22, 'Folded yellow polo shirts and blue shorts.');
    addAnchorInspect('nobita_chest_drawer2', ROOM, 'Back Chest Drawer 2', 'Open back chest drawer', 2.8, Y_2F + 0.46, 8.22, 'Spare eyeglasses case and comic clippings.');
  }

  // ==========================================================================
  // 6. TATAMI LIVING ROOM (1F Mid-West: x 0.0..4.90, z 3.60..7.60, floorY = 0.25)
  //    EXACT MEASURED BBOXES:
  //    - living_sideboard:  x [4.29, 4.79], z [4.50, 6.06], surfaceY = 1.09
  //    - living_tv_cabinet: x [3.73, 4.71], z [6.94, 7.41], surfaceY = 0.81
  //    - living_chabudai:   x [1.21, 3.28], z [4.68, 6.41], surfaceY = 0.61
  // ==========================================================================
  let hourHand!: THREE.Object3D;
  let minuteHand!: THREE.Object3D;
  {
    const ROOM = 'Tatami Living';

    // Sideboard Twin Hinged Frosted-Glass Doors flush on living_sideboard front (x = 4.28)
    const sbGlassMat = tex.solid('#e7f0ea', 0.18, 0.05, { transparent: true, opacity: 0.72 });
    const sbDoorL = createHingedDoor(propGroup, 4.28, Y_1F + 0.48, 4.54, 0.36, 0.48, 0.024, 'left', sbGlassMat, brass, -Math.PI / 2);
    const sbDoorR = createHingedDoor(propGroup, 4.28, Y_1F + 0.48, 5.24, 0.36, 0.48, 0.024, 'right', sbGlassMat, brass, -Math.PI / 2);
    mgr.registerProp({
      id: 'living_sideboard_door_l',
      room: ROOM,
      label: 'Sideboard Left Glass Door',
      kind: 'HINGE_OPEN',
      object: sbDoorL,
      radius: 1.95,
      promptOff: 'Open sideboard glass door',
      promptOn: 'Close sideboard glass door',
      axis: 'y',
      closedVal: -Math.PI / 2,
      openVal: -Math.PI / 2 - 1.5,
      sfxOn: 'door_hinge',
      noiseRadius: GAME_CONFIG.noiseRadii.normal,
    });
    mgr.registerProp({
      id: 'living_sideboard_door_r',
      room: ROOM,
      label: 'Sideboard Right Glass Door',
      kind: 'HINGE_OPEN',
      object: sbDoorR,
      radius: 1.95,
      promptOff: 'Open sideboard glass door',
      promptOn: 'Close sideboard glass door',
      axis: 'y',
      closedVal: -Math.PI / 2,
      openVal: -Math.PI / 2 + 1.5,
      sfxOn: 'door_hinge',
      noiseRadius: GAME_CONFIG.noiseRadii.normal,
    });

    // CRT TV Screen Toggle flush on TV glass
    const tvScreen = addB(
      propGroup,
      0.74,
      0.46,
      0.022,
      new THREE.MeshStandardMaterial({
        color: '#20262b',
        emissive: new THREE.Color('#7ec8e8'),
        emissiveIntensity: 0,
        roughness: 0.18,
      }),
      4.22,
      Y_1F + 1.02,
      6.95
    );
    mgr.registerProp({
      id: 'living_crt_tv',
      room: ROOM,
      label: 'Living Room TV',
      kind: 'TOGGLE',
      object: tvScreen,
      radius: 2.2,
      promptOff: 'Turn on TV',
      promptOn: 'Turn off TV',
      sfxOn: 'tv_static',
      noiseRadius: GAME_CONFIG.noiseRadii.slam,
      onActivate: (e) => {
        (tvScreen.material as THREE.MeshStandardMaterial).emissiveIntensity = e.isOpen ? 1.1 : 0;
        return e.isOpen ? 'TV screen flickers with late-night static snow...' : 'Switched TV off.';
      },
      onUpdate: (_dt, elapsed, e) => {
        if (e.isOpen) {
          (tvScreen.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.85 + Math.sin(elapsed * 37) * 0.28;
        }
      },
    });

    // TV Cabinet Lower Drawers flush in living_tv_cabinet (z: 6.94..7.41)
    for (let ti = 0; ti < 2; ti++) {
      const tvDr = createSlidingDrawer(propGroup, 3.96 + ti * 0.52, Y_1F + 0.30, 7.12, 0.46, 0.22, 0.38, tex.solid('#6d839e', 0.5), tex.solid('#55687d', 0.55), chrome, Math.PI);
      mgr.registerProp({
        id: `living_tv_drawer_${ti + 1}`,
        room: ROOM,
        label: `TV Cabinet Drawer ${ti + 1}`,
        kind: 'SLIDE_OPEN',
        object: tvDr,
        radius: 1.95,
        promptOff: 'Open TV cabinet drawer',
        promptOn: 'Close TV cabinet drawer',
        axis: 'z',
        closedVal: 7.12,
        openVal: 6.82,
        sfxOn: 'drawer_slide',
        noiseRadius: GAME_CONFIG.noiseRadii.normal,
      });
    }

    // Live Real-Time Ticking Wall Clock Hands!
    const clockCenter = new THREE.Group();
    clockCenter.position.set(4.73, Y_1F + 1.96, 5.55);
    clockCenter.rotation.y = -Math.PI / 2;
    propGroup.add(clockCenter);
    hourHand = new THREE.Group();
    addB(hourHand, 0.012, 0.095, 0.008, tex.solid('#24201c', 0.4), 0, 0.042, 0.008);
    clockCenter.add(hourHand);
    minuteHand = new THREE.Group();
    addB(minuteHand, 0.008, 0.135, 0.008, tex.solid('#c94a38', 0.4), 0, 0.062, 0.012);
    clockCenter.add(minuteHand);
    mgr.registerProp({
      id: 'living_wall_clock',
      room: ROOM,
      label: 'Living Room Wall Clock',
      kind: 'USE',
      object: clockCenter,
      radius: 2.25,
      promptOff: 'Check wall clock',
      sfxOn: 'ui_click',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      persist: false,
      onActivate: () => {
        const d = new Date();
        return `Wall clock ticks steadily — ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`;
      },
      onUpdate: () => {
        const d = new Date();
        const mins = d.getMinutes() + d.getSeconds() / 60;
        const hrs = (d.getHours() % 12) + mins / 60;
        minuteHand.rotation.z = -(mins / 60) * Math.PI * 2;
        hourHand.rotation.z = -(hrs / 12) * Math.PI * 2;
      },
    });

    // Hanging Pocket Organizer flush on East wall (x = 4.78)
    const pocketNotes = [
      'Found grocery receipts and a dorayaki bakery stamp card.',
      'Found a crumpled note: "Left the sideboard key up in the kitchen cabinet — Tamako."',
      'Found 300 yen in spare coins and a train ticket stub.',
    ];
    for (let pk = 0; pk < 3; pk++) {
      const pMesh = addB(propGroup, 0.024, 0.12, 0.24, tex.solid('#e7d2a8', 0.85), 4.78, Y_1F + 1.24 + pk * 0.17, 4.32);
      mgr.registerProp({
        id: `living_organizer_pocket_${pk + 1}`,
        room: ROOM,
        label: `Wall Organizer Pocket ${pk + 1}`,
        kind: 'SEARCH',
        object: pMesh,
        radius: 2.0,
        promptOff: `Search pocket ${pk + 1}`,
        sfxOn: 'curtain_slide',
        noiseRadius: GAME_CONFIG.noiseRadii.gentle,
        onActivate: () => pocketNotes[pk],
      });
    }

    // Kotatsu Blanket Skirt draped cleanly from chabudai top (0.61) to tatami floor (0.25)
    const kotatsuMat = tex.solid('#c95b4e', 0.88);
    addB(propGroup, 1.38, 0.34, 0.03, kotatsuMat, 2.25, Y_1F + 0.17, 5.1);
    addB(propGroup, 1.38, 0.34, 0.03, kotatsuMat, 2.25, Y_1F + 0.17, 6.0);
    addB(propGroup, 0.03, 0.34, 0.9, kotatsuMat, 1.56, Y_1F + 0.17, 5.55);
    addB(propGroup, 0.03, 0.34, 0.9, kotatsuMat, 2.94, Y_1F + 0.17, 5.55);
    mgr.registerHidingSpot({
      id: 'living_kotatsu',
      room: ROOM,
      label: 'Under Tatami Kotatsu Table',
      prompt: 'Hide under low table',
      triggerPos: new THREE.Vector3(2.25, Y_1F + 0.36, 5.55),
      cameraPos: new THREE.Vector3(2.25, Y_1F + 0.28, 5.55),
      exitPos: new THREE.Vector3(2.25, Y_1F, 4.62),
      baseYaw: Math.PI,
      maskKind: 'blanket',
      radius: 2.15,
    });

    // Old Black Rotary Phone resting strictly flush on living_sideboard (surfaceY = 1.09!)
    const rotaryPhone = new THREE.Group();
    rotaryPhone.position.set(4.52, 1.09, 4.72);
    rotaryPhone.rotation.y = -Math.PI / 2;
    propGroup.add(rotaryPhone);
    addB(rotaryPhone, 0.19, 0.085, 0.17, tex.solid('#26292e', 0.32), 0, 0.0425, 0);
    addC(rotaryPhone, 0.040, 0.040, 0.012, ceramicWhite, 0, 0.090, 0.03, 12, 0.35);
    addC(rotaryPhone, 0.020, 0.020, 0.23, tex.solid('#26292e', 0.3), 0, 0.118, -0.02, 10, 0, 0, Math.PI / 2);
    mgr.registerProp({
      id: 'living_rotary_phone',
      room: ROOM,
      label: 'Retro Rotary Phone',
      kind: 'USE',
      object: rotaryPhone,
      radius: 2.0,
      promptOff: 'Use rotary telephone',
      sfxOn: 'phone_ring',
      noiseRadius: GAME_CONFIG.noiseRadii.slam,
      persist: false,
      onActivate: () => 'Rotary bell rings sharply — only an eerie dial tone on the line...',
    });

    // 9 Grounded Knockable / Pickable Living Room Props!
    // Chabudai items strictly at surfaceY = 0.61; Sideboard top strictly at surfaceY = 1.09; Floor at Y_1F = 0.25!
    addKnock('living_tv_remote', ROOM, 'TV Remote', (() => {
      const g = new THREE.Group();
      addB(g, 0.052, 0.020, 0.18, tex.solid('#3a4047', 0.45), 0, 0.010, 0);
      addB(g, 0.014, 0.006, 0.014, tex.solid('#e05248', 0.4), -0.014, 0.022, -0.06);
      return g;
    })(), 2.56, 0.61, 5.42, Y_1F, 'plastic');
    addKnock('living_vase', ROOM, 'Ceramic Flower Vase', (() => {
      const g = new THREE.Group();
      const vm = new THREE.Mesh(VASE_LATHE_GEO, tex.solid('#6d9dc2', 0.2));
      vm.receiveShadow = true;
      g.add(vm);
      return g;
    })(), 4.52, 1.09, 5.62, Y_1F, 'glass');
    addKnock('living_sake_bottle', ROOM, 'Sake Bottle', createLabeledBottle(tex, '#2c5442', '#d9a944', 'SAKE', 'SHOWA', '#faf2dc', '#b8352a', 0.23, 0.034), 4.50, 0.59, 5.74, Y_1F, 'glass');
    addKnock('living_tea_glass_1', ROOM, 'Barley Tea Glass', createDetailedCup(tex, '#d8ebf2', '#b37b3b', false), 1.98, 0.61, 5.48, Y_1F, 'glass');
    addKnock('living_tea_glass_2', ROOM, 'Barley Tea Glass 2', createDetailedCup(tex, '#d8ebf2', '#b37b3b', false), 2.48, 0.61, 5.66, Y_1F, 'glass');
    addKnock('living_newspaper', ROOM, 'Morning Newspaper', (() => {
      const g = new THREE.Group();
      addB(g, 0.32, 0.012, 0.24, tex.getMaterial('newspaper', 0.32, 0.24), 0, 0.006, 0);
      return g;
    })(), 1.88, 0.61, 5.72, Y_1F, 'soft');
    addKnock('living_senbei_plate', ROOM, 'Senbei Cracker Plate', (() => {
      const g = new THREE.Group();
      const pm = new THREE.Mesh(PLATE_LATHE_GEO, tex.solid('#628a6b', 0.28));
      pm.receiveShadow = true;
      g.add(pm);
      addC(g, 0.032, 0.032, 0.010, tex.solid('#c98642', 0.8), -0.028, 0.016, 0.018, 10);
      addC(g, 0.032, 0.032, 0.010, tex.solid('#ba7434', 0.8), 0.028, 0.018, -0.012, 10);
      return g;
    })(), 2.24, 0.61, 5.56, Y_1F, 'glass');
    addKnock('living_zabuton_1', ROOM, 'Purple Zabuton', (() => {
      const g = new THREE.Group();
      addB(g, 0.56, 0.072, 0.56, tex.getMaterial('zabutonPurple', 0.56, 0.56), 0, 0.036, 0);
      return g;
    })(), 1.24, Y_1F, 5.55, Y_1F, 'soft');
    addKnock('living_zabuton_2', ROOM, 'Blue Zabuton', (() => {
      const g = new THREE.Group();
      addB(g, 0.56, 0.072, 0.56, tex.getMaterial('zabutonBlue', 0.56, 0.56), 0, 0.036, 0);
      return g;
    })(), 3.24, Y_1F, 5.55, Y_1F, 'soft');

    // Grounded Ceramic Tray & Woven Coasters flush on chabudai (y = 0.61)
    const ceramicTray = new THREE.Mesh(PLATE_LATHE_GEO, tex.solid('#5c8a72', 0.25));
    ceramicTray.scale.set(0.75, 1, 0.75);
    ceramicTray.position.set(2.08, 0.61, 5.34);
    propGroup.add(ceramicTray);
    mgr.registerProp({
      id: 'living_ashtray',
      room: ROOM,
      label: 'Papa’s Ceramic Tray',
      kind: 'SEARCH',
      object: ceramicTray,
      radius: 1.85,
      promptOff: 'Inspect ceramic tray',
      sfxOn: 'prop_knock_soft',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      persist: false,
      onActivate: () => 'Clean glazed ceramic dish on the low table.',
    });

    const coasters = addC(propGroup, 0.048, 0.048, 0.018, tex.solid('#cca668', 0.75), 2.38, 0.619, 5.36, 12);
    mgr.registerProp({
      id: 'living_coaster_set',
      room: ROOM,
      label: 'Woven Coasters',
      kind: 'USE',
      object: coasters,
      radius: 1.85,
      promptOff: 'Stack tea coasters',
      sfxOn: 'prop_knock_soft',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      persist: false,
      onActivate: () => 'Four bamboo-woven tea coasters.',
    });

    // Clean invisible anchors for existing sculpted sideboard/wall/TV props (ZERO floating cubes!)
    addAnchorInspect('living_photo_frame', ROOM, 'Family Photo Frame', 'Look at family photo', 4.52, 1.18, 5.18, 'A warm sunlit photo of the Nobi family at Urayama.');
    addAnchorInspect('living_tea_caddy', ROOM, 'Lacquered Tea Caddy', 'Open tea caddy', 4.52, 0.74, 5.62, 'Fragrant roasted hojicha tea leaves inside.');
    addAnchorInspect('living_painting_art', ROOM, 'Wildflower Watercolor', 'Admire painting', 4.76, Y_1F + 1.62, 6.45, 'Soft pastel wildflowers in a timber frame.');
    addAnchorInspect('living_sideboard_box', ROOM, 'Blue Keepsake Box', 'Open keepsake box', 4.52, 1.16, 4.92, 'Old postcards and brass sewing needles.');
    addAnchorInspect('living_sideboard_books', ROOM, 'Sideboard Hardcovers', 'Inspect hardcovers', 4.52, 1.18, 5.06, 'Cooking magazines and crossword puzzle books.');
    addAnchorInspect('living_cushion_3', ROOM, 'North Zabuton Cushion', 'Adjust zabuton', 2.25, Y_1F + 0.08, 6.32, 'Fluffed the tatami floor cushion.');
    addAnchorInspect('living_cushion_4', ROOM, 'South Zabuton Cushion', 'Adjust zabuton', 2.25, Y_1F + 0.08, 4.78, 'Fluffed the tatami floor cushion.');
    addAnchorInspect('living_tv_antenna', ROOM, 'TV Rabbit-Ear Antenna', 'Adjust TV antenna', 4.22, Y_1F + 1.46, 7.18, 'Static briefly clears into an eerie empty station feed.');
  }

  // ==========================================================================
  // 7. WESTERN LIVING / FRONT PARLOR (1F Front-West: x 0.0..4.90, z 0.0..3.60, floorY = 0.25)
  //    EXACT MEASURED BBOXES:
  //    - seating_coffee_table: x [1.69, 2.81], z [1.29, 1.91], surfaceY = 0.70
  //    - seating_sideboard:    x [4.35, 4.77], z [0.40, 1.60], cabinet top = 1.11
  //    - seating_bookshelf:    x [0.10, 0.50], z [0.98, 2.73], top = 1.57
  // ==========================================================================
  {
    const ROOM = 'Western Living (Parlor)';

    const makeArmchair = (cx: number, cz: number, ry: number, idx: number) => {
      const ac = new THREE.Group();
      ac.position.set(cx, Y_1F, cz);
      ac.rotation.y = ry;
      propGroup.add(ac);
      const cloth = tex.solid('#e5a58e', 0.84);
      addB(ac, 0.64, 0.22, 0.58, cloth, 0, 0.26, 0);
      addB(ac, 0.64, 0.44, 0.14, cloth, 0, 0.54, -0.22);
      addB(ac, 0.1, 0.34, 0.58, cloth, -0.32, 0.38, 0);
      addB(ac, 0.1, 0.34, 0.58, cloth, 0.32, 0.38, 0);
      for (const [lx, lz] of [[-0.28, -0.22], [0.28, -0.22], [-0.28, 0.22], [0.28, 0.22]]) {
        addC(ac, 0.024, 0.018, 0.16, darkWood, lx, 0.08, lz, 8);
      }
      mgr.registerProp({
        id: `parlor_armchair_${idx}`,
        room: ROOM,
        label: `Parlor Armchair ${idx}`,
        kind: 'SEARCH',
        object: ac,
        radius: 1.9,
        promptOff: `Check armchair ${idx} cushions`,
        sfxOn: 'curtain_slide',
        noiseRadius: GAME_CONFIG.noiseRadii.gentle,
        onActivate: () => 'Soft cushions — just a lost 10-yen coin tucked in the seam.',
      });
    };
    makeArmchair(1.16, 1.62, Math.PI / 2, 1);
    makeArmchair(3.38, 1.62, -Math.PI / 2, 2);

    const hifiLed = addB(propGroup, 0.025, 0.055, 0.36, tex.solid('#4be090', 0.25, 0, { emissive: '#3fe08a', emissiveIntensity: 0 }), 0.48, Y_1F + 1.44, 1.35);
    mgr.registerProp({
      id: 'parlor_hifi_stereo',
      room: ROOM,
      label: 'Showa Hi-Fi Stereo',
      kind: 'TOGGLE',
      object: hifiLed,
      radius: 2.05,
      promptOff: 'Turn on Hi-Fi stereo',
      promptOn: 'Turn off Hi-Fi stereo',
      sfxOn: 'hifi_toggle',
      noiseRadius: GAME_CONFIG.noiseRadii.slam,
      onActivate: (e) => {
        (hifiLed.material as THREE.MeshStandardMaterial).emissiveIntensity = e.isOpen ? 1.4 : 0;
        return e.isOpen ? 'Warm vinyl jazz melody drifts from the Hi-Fi speakers!' : 'Powered off the Hi-Fi stereo.';
      },
    });

    // Parlor Sideboard Twin Hinged Doors flush at x = 4.34
    const psDoorL = createHingedDoor(propGroup, 4.34, Y_1F + 0.43, 0.44, 0.56, 0.72, 0.024, 'left', woodWear, brass, -Math.PI / 2);
    const psDoorR = createHingedDoor(propGroup, 4.34, Y_1F + 0.43, 1.56, 0.56, 0.72, 0.024, 'right', woodWear, brass, -Math.PI / 2);
    mgr.registerProp({
      id: 'parlor_sideboard_l',
      room: ROOM,
      label: 'Parlor Sideboard Left',
      kind: 'HINGE_OPEN',
      object: psDoorL,
      radius: 1.95,
      promptOff: 'Open parlor sideboard',
      promptOn: 'Close parlor sideboard',
      axis: 'y',
      closedVal: -Math.PI / 2,
      openVal: -Math.PI / 2 - 1.5,
      sfxOn: 'door_hinge',
      noiseRadius: GAME_CONFIG.noiseRadii.normal,
    });
    mgr.registerProp({
      id: 'parlor_sideboard_r',
      room: ROOM,
      label: 'Parlor Sideboard Right',
      kind: 'HINGE_OPEN',
      object: psDoorR,
      radius: 1.95,
      promptOff: 'Open parlor sideboard',
      promptOn: 'Close parlor sideboard',
      axis: 'y',
      closedVal: -Math.PI / 2,
      openVal: -Math.PI / 2 + 1.5,
      sfxOn: 'door_hinge',
      noiseRadius: GAME_CONFIG.noiseRadii.normal,
    });

    // Parlor Table Lamp Bulb inside existing green shade (y = Y_1F + 1.12 = 1.37)
    const pLampGlow = new THREE.Mesh(
      UNIT_SPHERE,
      new THREE.MeshStandardMaterial({ color: '#fff4d4', emissive: new THREE.Color('#ffda80'), emissiveIntensity: 0.2 })
    );
    pLampGlow.scale.setScalar(0.055);
    pLampGlow.position.set(4.56, Y_1F + 1.12, 0.72);
    propGroup.add(pLampGlow);
    mgr.registerProp({
      id: 'parlor_table_lamp',
      room: ROOM,
      label: 'Parlor Table Lamp',
      kind: 'TOGGLE',
      object: pLampGlow,
      radius: 2.0,
      promptOff: 'Switch on parlor lamp',
      promptOn: 'Switch off parlor lamp',
      sfxOn: 'light_switch',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      onActivate: (e) => {
        (pLampGlow.material as THREE.MeshStandardMaterial).emissiveIntensity = e.isOpen ? 1.8 : 0.15;
        return e.isOpen ? 'Soft green-shaded parlor lamp glows warmly.' : 'Parlor lamp switched off.';
      },
    });

    // Mantel Clock anchor over existing sculpted clock on sideboard (4.56, 1.22, 1.15)
    addAnchorInspect('parlor_mantel_clock', ROOM, 'Mantel Clock', 'Wind mantel clock', 4.56, 1.22, 1.15, 'Brass gears chime softly as the mantel clock winds.');

    // Standing Floor Lamp grounded flush on Y_1F = 0.25 in Parlor NW corner
    const floorLamp = new THREE.Group();
    floorLamp.position.set(0.54, Y_1F, 3.16);
    propGroup.add(floorLamp);
    addC(floorLamp, 0.16, 0.18, 0.04, darkWood, 0, 0.02, 0, 12);
    addC(floorLamp, 0.02, 0.022, 1.48, brass, 0, 0.76, 0, 10);
    const flShade = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.24, 0.28, 14),
      new THREE.MeshStandardMaterial({ color: '#f5e6c4', emissive: new THREE.Color('#ffd878'), emissiveIntensity: 0.15, roughness: 0.65 })
    );
    flShade.position.y = 1.54;
    floorLamp.add(flShade);
    mgr.registerProp({
      id: 'parlor_floor_lamp',
      room: ROOM,
      label: 'Parlor Floor Lamp',
      kind: 'TOGGLE',
      object: flShade,
      radius: 2.05,
      promptOff: 'Switch on floor lamp',
      promptOn: 'Switch off floor lamp',
      sfxOn: 'light_switch',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      onActivate: (e) => {
        (flShade.material as THREE.MeshStandardMaterial).emissiveIntensity = e.isOpen ? 1.35 : 0.1;
        return e.isOpen ? 'Standing floor lamp casts a cozy corner glow.' : 'Floor lamp switched off.';
      },
    });

    const pCurtain = addB(propGroup, 0.62, 1.44, 0.04, tex.getMaterial('curtainTeal', 0.62, 1.44), 1.42, Y_1F + 1.52, 0.18);
    mgr.registerProp({
      id: 'parlor_front_curtain',
      room: ROOM,
      label: 'Parlor Teal Curtain',
      kind: 'SLIDE_OPEN',
      object: pCurtain,
      radius: 2.1,
      promptOff: 'Draw parlor curtain',
      promptOn: 'Open parlor curtain',
      axis: 'x',
      closedVal: 1.42,
      openVal: 2.06,
      sfxOn: 'curtain_slide',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
    });

    mgr.registerHidingSpot({
      id: 'parlor_behind_sofa',
      room: ROOM,
      label: 'Behind Parlor Sofa (Crouch)',
      prompt: 'Hide behind parlor sofa',
      triggerPos: new THREE.Vector3(2.25, Y_1F + 0.65, 0.92),
      cameraPos: new THREE.Vector3(2.25, Y_1F + 0.56, 0.34),
      exitPos: new THREE.Vector3(2.25, Y_1F, 1.12),
      baseYaw: 0,
      maskKind: 'blanket',
      radius: 2.15,
    });
    mgr.registerHidingSpot({
      id: 'parlor_curtain',
      room: ROOM,
      label: 'Behind Parlor Window Curtain',
      prompt: 'Hide behind parlor curtain',
      triggerPos: new THREE.Vector3(1.18, Y_1F + 1.0, 0.42),
      cameraPos: new THREE.Vector3(1.18, Y_1F + 1.1, 0.24),
      exitPos: new THREE.Vector3(1.18, Y_1F, 0.85),
      baseYaw: 0,
      maskKind: 'curtain',
      radius: 2.0,
    });

    // 6 Grounded Knockable / Pickable Parlor Props!
    // Coffee Table surfaceY = 0.70; Bookshelf top = 1.57; Sideboard cabinet top = 1.11; Floor = 0.25!
    addKnock('parlor_coffee_cup_1', ROOM, 'Coffee Cup', createDetailedCup(tex, '#faf6ec', '#4a2e1b', true), 2.02, 0.70, 1.56, Y_1F, 'glass');
    addKnock('parlor_coffee_cup_2', ROOM, 'Guest Coffee Cup', createDetailedCup(tex, '#faf6ec', '#4a2e1b', true), 2.48, 0.70, 1.66, Y_1F, 'glass');
    addKnock('parlor_book_1', ROOM, 'Showa Photo Album', createDetailedBook(tex, 'ALBUM', '#8c523b', '#e3b548'), 2.24, 0.70, 1.50, Y_1F, 'soft');
    addKnock('parlor_book_2', ROOM, 'Garden Almanac', createDetailedBook(tex, 'GARDEN', '#4b8a5b', '#e6c86e'), 0.30, 1.57, 2.38, Y_1F, 'soft');
    addKnock('parlor_coffee_tin', ROOM, 'Coffee Tin', createLabeledBottle(tex, '#5c3c28', '#d9a944', 'COFFEE', 'ROAST', '#f7ecd8', '#6b3e24', 0.16, 0.042), 4.56, 1.11, 1.44, Y_1F, 'metal');
    addKnock('parlor_umbrella', ROOM, 'Spare Folding Umbrella', (() => {
      const g = new THREE.Group();
      addC(g, 0.018, 0.018, 0.62, tex.solid('#4b79b5', 0.5), 0, 0.31, 0, 10);
      addC(g, 0.022, 0.022, 0.08, darkWood, 0, 0.64, 0, 10);
      return g;
    })(), 4.38, Y_1F, 2.96, Y_1F, 'wood');

    // Sculpted Walnut Serving Tray, Architecture Magazine (y = 0.70) & Brass Candle Holder (y = 1.11)
    const tray = addB(propGroup, 0.26, 0.016, 0.18, tex.solid('#8c5c38', 0.5), 2.25, 0.708, 1.74);
    mgr.registerProp({
      id: 'parlor_coaster_tray',
      room: ROOM,
      label: 'Wooden Serving Tray',
      kind: 'SEARCH',
      object: tray,
      radius: 1.85,
      promptOff: 'Inspect serving tray',
      sfxOn: 'prop_knock_soft',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      persist: false,
      onActivate: () => 'Carved walnut tray for guest coffee.',
    });

    const mag = createDetailedBook(tex, 'DESIGN', '#78a8c9', '#f2e8c8', 0.18, 0.012, 0.24);
    mag.position.set(2.60, 0.70, 1.46);
    propGroup.add(mag);
    mgr.registerProp({
      id: 'parlor_magazine',
      room: ROOM,
      label: 'Coffee Table Magazine',
      kind: 'SEARCH',
      object: mag,
      radius: 1.85,
      promptOff: 'Flip magazine pages',
      sfxOn: 'curtain_slide',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      persist: false,
      onActivate: () => 'Architecture & Interior Weekly — Autumn Issue.',
    });

    const candleHolder = new THREE.Group();
    candleHolder.position.set(4.56, 1.11, 0.50);
    propGroup.add(candleHolder);
    addC(candleHolder, 0.036, 0.044, 0.014, brass, 0, 0.007, 0, 12);
    addC(candleHolder, 0.014, 0.014, 0.065, brass, 0, 0.044, 0, 10);
    addC(candleHolder, 0.016, 0.016, 0.085, tex.solid('#f5e8c4', 0.6), 0, 0.115, 0, 10);
    mgr.registerProp({
      id: 'parlor_candle_holder',
      room: ROOM,
      label: 'Brass Candle Holder',
      kind: 'SEARCH',
      object: candleHolder,
      radius: 1.9,
      promptOff: 'Inspect candle holder',
      sfxOn: 'prop_knock_soft',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      persist: false,
      onActivate: () => 'A half-melted beeswax candle for power outages.',
    });

    // Clean invisible anchors on existing detailed Parlor furniture/decor (ZERO floating cubes!)
    addAnchorInspect('parlor_shelf_rec1', ROOM, 'Vinyl Record Stack', 'Flip through vinyl LPs', 0.42, Y_1F + 0.92, 1.45, 'Classic 70s & 80s Japanese city-pop records!');
    addAnchorInspect('parlor_shelf_rec2', ROOM, 'Classical CD Shelf', 'Browse music shelf', 0.42, Y_1F + 0.48, 2.05, 'Piano sonatas and acoustic guitar albums.');
    addAnchorInspect('parlor_speaker_l', ROOM, 'Hi-Fi Speaker Grill', 'Tap stereo speaker', 0.36, Y_1F + 1.45, 1.83, 'Crisp bass resonance from the wooden speaker cabinet.');
    addAnchorInspect('parlor_plant_leaves', ROOM, 'Potted Rubber Plant', 'Touch plant leaves', 0.52, Y_1F + 0.65, 0.48, 'Glossy green indoor plant leaves rustle softly.');
    addAnchorInspect('parlor_sofa_pillow1', ROOM, 'Sofa Throw Pillow L', 'Fluff sofa pillow', 1.68, Y_1F + 0.56, 0.56, 'Plush peach-colored parlor cushion.');
    addAnchorInspect('parlor_sofa_pillow2', ROOM, 'Sofa Throw Pillow R', 'Fluff sofa pillow', 2.82, Y_1F + 0.56, 0.56, 'Plush peach-colored parlor cushion.');
    addAnchorInspect('parlor_rug_corner', ROOM, 'Patterned Parlor Rug', 'Check under rug edge', 2.25, Y_1F + 0.04, 2.42, 'Just polished oak floorboards underneath.');
  }

  // ==========================================================================
  // 8. MAMA'S AREA & 2F BEDROOM NOOK (floorY = Y_2F = 3.35)
  //    EXACT MEASURED BBOXES:
  //    - nobita_back_chest: x [2.08, 3.02], z [8.21, 8.67], surfaceY = 4.17
  //    - landing_chest:     x [5.14, 5.86], z [2.33, 2.71], surfaceY = 4.11
  // ==========================================================================
  {
    const ROOM = "Mama's / 2F Bedroom";

    // Mama's Pink Wardrobe grounded strictly on Y_2F = 3.35 against North wall (x = 1.18, z = 8.42)
    const pWard = new THREE.Group();
    pWard.position.set(1.18, Y_2F, 8.42);
    propGroup.add(pWard);
    const pinkMat = tex.solid('#e596a4', 0.55);
    const pinkTrim = tex.solid('#d47b8c', 0.52);
    addB(pWard, 1.18, 1.94, 0.56, pinkMat, 0, 0.97, 0);
    addB(pWard, 1.24, 0.06, 0.6, pinkTrim, 0, 1.96, 0);
    // baseRotY = Math.PI flips local X, so 'left' hinge at +0.56 spans [+0.01..+0.56] and 'right' at -0.56 spans [-0.56..-0.01]
    const pwDoorL = createHingedDoor(pWard, 0.56, 0.98, -0.29, 0.55, 1.76, 0.028, 'left', pinkMat, brass, Math.PI);
    const pwDoorR = createHingedDoor(pWard, -0.56, 0.98, -0.29, 0.55, 1.76, 0.028, 'right', pinkMat, brass, Math.PI);
    mgr.registerProp({
      id: 'mama_pink_wardrobe_l',
      room: ROOM,
      label: "Mama's Wardrobe Left Door",
      kind: 'HINGE_OPEN',
      object: pwDoorL,
      radius: 2.1,
      promptOff: 'Open pink wardrobe',
      promptOn: 'Close pink wardrobe',
      axis: 'y',
      closedVal: Math.PI,
      openVal: Math.PI - 1.55,
      sfxOn: 'door_hinge',
      noiseRadius: GAME_CONFIG.noiseRadii.normal,
    });
    mgr.registerProp({
      id: 'mama_pink_wardrobe_r',
      room: ROOM,
      label: "Mama's Wardrobe Right Door",
      kind: 'HINGE_OPEN',
      object: pwDoorR,
      radius: 2.1,
      promptOff: 'Open pink wardrobe',
      promptOn: 'Close pink wardrobe',
      axis: 'y',
      closedVal: Math.PI,
      openVal: Math.PI + 1.55,
      sfxOn: 'door_hinge',
      noiseRadius: GAME_CONFIG.noiseRadii.normal,
    });

    mgr.registerHidingSpot({
      id: 'mama_pink_wardrobe',
      room: ROOM,
      label: "Inside Mama's Pink Wardrobe",
      prompt: 'Hide in pink wardrobe',
      triggerPos: new THREE.Vector3(1.18, Y_2F + 1.05, 7.86),
      cameraPos: new THREE.Vector3(1.18, Y_2F + 1.15, 8.38),
      exitPos: new THREE.Vector3(1.18, Y_2F, 7.62),
      baseYaw: Math.PI,
      maskKind: 'slats',
      radius: 2.1,
    });

    // Mama's Vanity Chest Drawers flush inside landing_chest (x: 5.14..5.86, z: 2.33..2.71)
    for (let vi = 0; vi < 3; vi++) {
      const vDr = createSlidingDrawer(propGroup, 5.5, Y_2F + 0.16 + vi * 0.22, 2.54, 0.62, 0.18, 0.36, tex.solid('#ebd1c3', 0.55), warmWood, brass, 0);
      mgr.registerProp({
        id: `mama_vanity_drawer_${vi + 1}`,
        room: ROOM,
        label: `Vanity Chest Drawer ${vi + 1}`,
        kind: 'SLIDE_OPEN',
        object: vDr,
        radius: 1.95,
        promptOff: `Open vanity drawer ${vi + 1}`,
        promptOn: `Close vanity drawer ${vi + 1}`,
        axis: 'z',
        closedVal: 2.54,
        openVal: 2.84,
        sfxOn: 'drawer_slide',
        noiseRadius: GAME_CONFIG.noiseRadii.normal,
      });
    }
    // Vanity Oval Mirror mounted cleanly on 2F south wall above landing_chest
    const vMirror = new THREE.Group();
    vMirror.position.set(5.5, 4.44, 2.35);
    propGroup.add(vMirror);
    addC(vMirror, 0.22, 0.22, 0.022, tex.solid('#d5e6ee', 0.12, 0.72), 0, 0, 0, 14, Math.PI / 2);
    const vFrame = new THREE.Mesh(UNIT_TORUS_FULL, brass);
    vFrame.scale.set(0.224, 0.224, 0.12);
    vMirror.add(vFrame);

    // ANIMATED HAMSTER CAGE resting strictly flush on top of nobita_back_chest (surfaceY = 4.17!)
    const cage = new THREE.Group();
    cage.position.set(2.56, 4.17, 8.44);
    propGroup.add(cage);
    addB(cage, 0.44, 0.08, 0.3, tex.solid('#5aa4d4', 0.45), 0, 0.04, 0);
    for (let bx = -0.2; bx <= 0.21; bx += 0.08) {
      addC(cage, 0.004, 0.004, 0.24, chrome, bx, 0.2, -0.13, 10);
      addC(cage, 0.004, 0.004, 0.24, chrome, bx, 0.2, 0.13, 10);
    }
    addB(cage, 0.44, 0.014, 0.3, chrome, 0, 0.32, 0);
    addC(cage, 0.022, 0.022, 0.11, tex.solid('#f09542', 0.35), 0.23, 0.18, 0, 10);
    const wheel = new THREE.Group();
    wheel.position.set(-0.08, 0.17, 0);
    const wheelRim = new THREE.Mesh(UNIT_TORUS_FULL, tex.solid('#e05248', 0.4));
    wheelRim.scale.set(0.084, 0.084, 0.07);
    wheel.add(wheelRim);
    for (let sp = 0; sp < 4; sp++) {
      addB(wheel, 0.16, 0.008, 0.02, tex.solid('#e05248', 0.4), 0, 0, 0, 0, 0, (sp * Math.PI) / 4);
    }
    cage.add(wheel);
    const hamster = new THREE.Group();
    hamster.position.set(-0.08, 0.11, 0);
    const hBody = new THREE.Mesh(UNIT_SPHERE, tex.solid('#e6b273', 0.85));
    hBody.scale.set(0.046, 0.032, 0.034);
    hamster.add(hBody);
    const hEarL = new THREE.Mesh(UNIT_SPHERE, tex.solid('#f0c8c0', 0.8));
    hEarL.scale.setScalar(0.011);
    hEarL.position.set(0.028, 0.026, 0.018);
    hamster.add(hEarL);
    const hEarR = hEarL.clone();
    hEarR.position.z = -0.018;
    hamster.add(hEarR);
    cage.add(hamster);

    mgr.registerProp({
      id: 'mama_hamster_cage',
      room: ROOM,
      label: 'Pet Hamster Cage',
      kind: 'USE',
      object: cage,
      radius: 2.0,
      promptOff: 'Pet hamster / spin wheel',
      sfxOn: 'hamster_squeak',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      persist: false,
      onActivate: (e) => {
        e.activeTimer = 4.0;
        return 'Squeak-squeak! The golden hamster sprints on its red wheel!';
      },
      onUpdate: (dt, elapsed, e) => {
        const spd = e.activeTimer > 0 ? 11.0 : 2.6;
        wheel.rotation.z -= dt * spd;
        hamster.position.y = 0.11 + Math.abs(Math.sin(elapsed * spd * 1.4)) * 0.014;
      },
    });

    // 2F Bedroom Futon Closet grounded strictly on Y_2F = 3.35
    const futonCloset = new THREE.Group();
    futonCloset.position.set(6.72, Y_2F, 8.46);
    propGroup.add(futonCloset);
    addB(futonCloset, 1.04, 2.04, 0.56, warmWood, 0, 1.02, 0);
    const fcDoor = addB(futonCloset, 0.54, 1.94, 0.036, tex.getMaterial('fusumaCreamYellow', 0.54, 1.94), -0.24, 1.0, -0.29);
    mgr.registerProp({
      id: 'bedroom_2f_futon_door',
      room: ROOM,
      label: '2F Futon Closet Door',
      kind: 'SLIDE_OPEN',
      object: fcDoor,
      radius: 2.05,
      promptOff: 'Slide open futon closet',
      promptOn: 'Close futon closet',
      axis: 'x',
      closedVal: -0.24,
      openVal: 0.24,
      sfxOn: 'door_slide',
      noiseRadius: GAME_CONFIG.noiseRadii.normal,
    });
    mgr.registerHidingSpot({
      id: 'bedroom_2f_futon_closet',
      room: ROOM,
      label: '2F Futon Closet',
      prompt: 'Hide in 2F futon closet',
      triggerPos: new THREE.Vector3(6.62, Y_2F + 1.0, 7.96),
      cameraPos: new THREE.Vector3(6.72, Y_2F + 1.08, 8.42),
      exitPos: new THREE.Vector3(6.62, Y_2F, 7.72),
      baseYaw: Math.PI,
      maskKind: 'slats',
      radius: 2.05,
    });

    // Knockable Perfume, Lotion, Sculpted Music Jewellery Box & Hairbrush strictly flush on landing_chest (surfaceY = 4.11!)
    addKnock('mama_perfume', ROOM, 'Perfume Bottle', createLabeledBottle(tex, '#f2c2d4', '#d9a944', 'PERFUME', 'ROSE', '#fff5f8', '#c95d84', 0.14, 0.028), 5.24, 4.11, 2.52, Y_2F, 'glass');
    addKnock('mama_lotion', ROOM, 'Skin Lotion', createLabeledBottle(tex, '#f7f4ec', '#e596a4', 'LOTION', 'SILK', '#ffffff', '#c97183', 0.16, 0.030), 5.76, 4.11, 2.52, Y_2F, 'glass');
    addKnock('mama_cushion', ROOM, 'Embroidered Cushion', (() => {
      const g = new THREE.Group();
      addB(g, 0.42, 0.11, 0.42, tex.solid('#eb9fb0', 0.88), 0, 0.055, 0);
      return g;
    })(), 2.08, Y_2F, 7.82, Y_2F, 'soft');

    const jBox = new THREE.Group();
    jBox.position.set(5.48, 4.11, 2.50);
    propGroup.add(jBox);
    addB(jBox, 0.15, 0.065, 0.11, tex.solid('#e8a2b2', 0.45), 0, 0.0325, 0);
    addB(jBox, 0.154, 0.014, 0.114, tex.solid('#d47b8c', 0.42), 0, 0.070, 0);
    addB(jBox, 0.024, 0.014, 0.010, brass, 0, 0.060, 0.058);
    mgr.registerProp({
      id: 'mama_jewellery_box',
      room: ROOM,
      label: 'Music Jewellery Box',
      kind: 'USE',
      object: jBox,
      radius: 1.9,
      promptOff: 'Open music box',
      sfxOn: 'unlock_click',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      persist: false,
      onActivate: () => 'A gentle lullaby chiming from tiny brass pins.',
    });

    const hairbrush = new THREE.Group();
    hairbrush.position.set(5.63, 4.11, 2.60);
    hairbrush.rotation.y = 0.35;
    propGroup.add(hairbrush);
    addC(hairbrush, 0.030, 0.030, 0.016, tex.solid('#9c6844', 0.5), 0, 0.008, -0.02, 12);
    addB(hairbrush, 0.016, 0.012, 0.09, tex.solid('#9c6844', 0.5), 0, 0.008, 0.045);
    mgr.registerProp({
      id: 'mama_hairbrush',
      room: ROOM,
      label: 'Wooden Hairbrush',
      kind: 'SEARCH',
      object: hairbrush,
      radius: 1.85,
      promptOff: 'Inspect hairbrush',
      sfxOn: 'prop_knock_soft',
      noiseRadius: GAME_CONFIG.noiseRadii.gentle,
      persist: false,
      onActivate: () => 'Neatly placed beside the vanity mirror.',
    });

    addAnchorInspect('mama_hand_mirror', ROOM, 'Vanity Oval Mirror', 'Peek in vanity mirror', 5.5, 4.44, 2.40, 'Reflects the quiet 2F hallway behind you.');
    addAnchorInspect('landing_art_2f', ROOM, '2F Hallway Landscape', 'Admire landscape art', 6.35, Y_2F + 1.65, 8.64, 'A peaceful painting of green mountains at dusk.');
    addAnchorInspect('mama_futon_stack', ROOM, 'Folded Spare Futon', 'Check folded futon', 6.72, Y_2F + 0.9, 8.42, 'Crisp sun-dried cotton futon smelling of summer.');
  }

  // ==========================================================================
  // 9. GENKAN, HALLWAY & UNDER-STAIRS CLOSET (1F: x 4.90..7.30, z 0.0..7.60)
  //    EXACT MEASURED BBOXES:
  //    - genkan_shoe_cabinet: x [6.79, 7.21], z [0.57, 1.73], surfaceY = 1.00
  //    - hallway_phone_stand: x [6.81, 7.21], z [2.34, 2.90], surfaceY = 1.08
  // ==========================================================================
  {
    const ROOM = 'Genkan & Hallway';

    // Genkan Shoe Cabinet Doors & Drawers flush at x = 6.79
    const scDoorL = createHingedDoor(propGroup, 6.79, 0.36, 0.62, 0.52, 0.68, 0.024, 'left', woodWear, chrome, -Math.PI / 2);
    const scDoorR = createHingedDoor(propGroup, 6.79, 0.36, 1.68, 0.52, 0.68, 0.024, 'right', woodWear, chrome, -Math.PI / 2);
    mgr.registerProp({
      id: 'genkan_shoe_door_l',
      room: ROOM,
      label: 'Shoe Cabinet Left Door',
      kind: 'HINGE_OPEN',
      object: scDoorL,
      radius: 1.95,
      promptOff: 'Open shoe cabinet',
      promptOn: 'Close shoe cabinet',
      axis: 'y',
      closedVal: -Math.PI / 2,
      openVal: -Math.PI / 2 - 1.5,
      sfxOn: 'door_hinge',
      noiseRadius: GAME_CONFIG.noiseRadii.normal,
    });
    mgr.registerProp({
      id: 'genkan_shoe_door_r',
      room: ROOM,
      label: 'Shoe Cabinet Right Door',
      kind: 'HINGE_OPEN',
      object: scDoorR,
      radius: 1.95,
      promptOff: 'Open shoe cabinet',
      promptOn: 'Close shoe cabinet',
      axis: 'y',
      closedVal: -Math.PI / 2,
      openVal: -Math.PI / 2 + 1.5,
      sfxOn: 'door_hinge',
      noiseRadius: GAME_CONFIG.noiseRadii.normal,
    });
    for (let sd = 0; sd < 2; sd++) {
      const dr = createSlidingDrawer(propGroup, 6.96, 0.84, 0.88 + sd * 0.54, 0.48, 0.14, 0.36, lightPine, woodWear, brass, -Math.PI / 2);
      mgr.registerProp({
        id: `genkan_shoe_drawer_${sd + 1}`,
        room: ROOM,
        label: `Shoe Cabinet Drawer ${sd + 1}`,
        kind: 'SLIDE_OPEN',
        object: dr,
        radius: 1.95,
        promptOff: 'Open shoe drawer',
        promptOn: 'Close shoe drawer',
        axis: 'x',
        closedVal: 6.96,
        openVal: 6.68,
        sfxOn: 'drawer_slide',
        noiseRadius: GAME_CONFIG.noiseRadii.normal,
      });
    }

    // Front Door Hinged Mail Slot Flap
    const mailSlot = new THREE.Group();
    mailSlot.position.set(6.72, 1.16, 0.12);
    propGroup.add(mailSlot);
    addB(mailSlot, 0.24, 0.08, 0.02, brass, 0, -0.04, 0);
    mgr.registerProp({
      id: 'genkan_mail_flap',
      room: ROOM,
      label: 'Front Door Mail Flap',
      kind: 'HINGE_OPEN',
      object: mailSlot,
      radius: 1.95,
      promptOff: 'Lift mail slot flap',
      promptOn: 'Close mail slot flap',
      axis: 'x',
      closedVal: 0,
      openVal: -1.15,
      sfxOn: 'prop_knock_soft',
      noiseRadius: GAME_CONFIG.noiseRadii.normal,
      onActivate: (e) => (e.isOpen ? 'A town circular peeks through the mail slot: "Beware Urayama fog after dusk."' : 'Mail flap snaps shut.'),
    });

    // Hallway Telephone Stand Drawer + Landline Receiver
    const hallPhoneDr = createSlidingDrawer(propGroup, 6.96, Y_1F + 0.54, 2.62, 0.38, 0.15, 0.36, woodWear, darkWood, brass, -Math.PI / 2);
    mgr.registerProp({
      id: 'hallway_phone_drawer',
      room: ROOM,
      label: 'Telephone Stand Drawer',
      kind: 'SLIDE_OPEN',
      object: hallPhoneDr,
      radius: 1.9,
      promptOff: 'Open phone stand drawer',
      promptOn: 'Close phone stand drawer',
      axis: 'x',
      closedVal: 6.96,
      openVal: 6.68,
      sfxOn: 'drawer_slide',
      noiseRadius: GAME_CONFIG.noiseRadii.normal,
    });
    const hallPhone = new THREE.Object3D();
    hallPhone.position.set(6.98, 1.12, 2.62);
    propGroup.add(hallPhone);
    mgr.registerProp({
      id: 'hallway_landline',
      room: ROOM,
      label: 'Hallway Landline Phone',
      kind: 'USE',
      object: hallPhone,
      radius: 1.9,
      promptOff: 'Pick up hallway phone',
      sfxOn: 'phone_ring',
      noiseRadius: GAME_CONFIG.noiseRadii.normal,
      persist: false,
      onActivate: () => 'Dead static on the hallway line... the phone lines outside must be down.',
    });

    // UNDER-STAIRS CLOSET grounded flush on Y_1F = 0.25 + HIDING SPOT #8!
    const usGroup = new THREE.Group();
    usGroup.position.set(5.52, Y_1F, 6.38);
    propGroup.add(usGroup);
    addB(usGroup, 0.06, 1.56, 1.48, warmWood, 0.5, 0.78, 0);
    const usDoor = createHingedDoor(usGroup, 0.52, 0.72, -0.38, 0.76, 1.44, 0.036, 'left', woodWear, brass, Math.PI / 2);
    mgr.registerProp({
      id: 'under_stairs_closet_door',
      room: ROOM,
      label: 'Under-Stairs Closet Door',
      kind: 'HINGE_OPEN',
      object: usDoor,
      radius: 2.0,
      promptOff: 'Open under-stairs closet',
      promptOn: 'Close under-stairs closet',
      axis: 'y',
      closedVal: Math.PI / 2,
      openVal: Math.PI / 2 + 1.55,
      sfxOn: 'door_hinge',
      noiseRadius: GAME_CONFIG.noiseRadii.normal,
    });
    mgr.registerHidingSpot({
      id: 'under_stairs_closet',
      room: ROOM,
      label: 'Under-Stairs Closet',
      prompt: 'Hide in under-stairs closet',
      triggerPos: new THREE.Vector3(6.24, Y_1F + 0.85, 6.38),
      cameraPos: new THREE.Vector3(5.68, Y_1F + 0.92, 6.38),
      exitPos: new THREE.Vector3(6.48, Y_1F, 6.38),
      baseYaw: -Math.PI / 2,
      maskKind: 'slats',
      radius: 2.1,
    });

    // Sculpted Realistic Sneakers (Genkan tile Y_GENKAN = 0.0) & Sculpted Japanese House Slippers (1F Hallway step Y_1F = 0.25)!
    addKnock('genkan_shoe_1', ROOM, "Nobita's Left Sneaker", createSculptedSneaker(tex, '#4a7cc4'), 5.56, Y_GENKAN, 1.56, Y_GENKAN, 'soft', true, 0.06);
    addKnock('genkan_shoe_2', ROOM, "Nobita's Right Sneaker", createSculptedSneaker(tex, '#4a7cc4'), 5.74, Y_GENKAN, 1.58, Y_GENKAN, 'soft', true, -0.05);
    addKnock('genkan_guest_slipper_1', ROOM, 'Guest House Slipper L', createSculptedSlipper(tex, '#c88254', '#8f522e', '#f2e6d0'), 5.96, Y_1F, 2.26, Y_1F, 'soft', true, -Math.PI / 2 + 0.04);
    addKnock('genkan_guest_slipper_2', ROOM, 'Guest House Slipper R', createSculptedSlipper(tex, '#c88254', '#8f522e', '#f2e6d0'), 6.18, Y_1F, 2.26, Y_1F, 'soft', true, -Math.PI / 2 - 0.04);

    // Red Umbrella grounded flush on Genkan tile Y_GENKAN = 0.0
    addKnock('genkan_umbrella_red', ROOM, 'Red Umbrella', (() => {
      const g = new THREE.Group();
      addC(g, 0.018, 0.018, 0.74, tex.solid('#d9534f', 0.45), 0, 0.37, 0, 10);
      addC(g, 0.02, 0.02, 0.08, darkWood, 0, 0.76, 0, 10);
      return g;
    })(), 6.86, Y_GENKAN, 0.38, Y_GENKAN, 'wood');

    // Wooden Shoehorn resting flat & flush on top of genkan_shoe_cabinet (surfaceY = 1.00!)
    addKnock('genkan_shoe_horn', ROOM, 'Wooden Shoehorn', (() => {
      const g = new THREE.Group();
      addB(g, 0.042, 0.010, 0.34, warmWood, 0, 0.005, 0);
      return g;
    })(), 6.96, 1.00, 1.50, Y_GENKAN, 'wood');

    // Clean invisible anchors on existing detailed Genkan & Hallway decor (ZERO floating cubes!)
    addAnchorInspect('genkan_vase_flowers', ROOM, 'Genkan Flower Vase', 'Smell entry flowers', 7.0, 1.18, 1.05, 'Fresh pink carnations welcoming guests.');
    addAnchorInspect('genkan_painting_art', ROOM, 'Genkan Framed Art', 'Admire entry painting', 7.18, 1.72, 1.15, 'A tranquil coastal harbor painting.');
    addAnchorInspect('genkan_welcome_mat', ROOM, 'Genkan Welcome Mat', 'Check under welcome mat', 6.1, Y_1F + 0.03, 2.38, 'Nothing hidden under the blue mat.');
    addAnchorInspect('hall_calendar_green', ROOM, 'Hallway Green Calendar', 'Check hallway calendar', 7.18, Y_1F + 1.38, 2.62, 'Emergency town phone numbers penciled in the margin.');
    addAnchorInspect('hall_stair_rail', ROOM, 'Wooden Stair Banister', 'Grip stair handrail', 6.04, Y_1F + 1.25, 4.5, 'Smooth varnished handrail polished by years of use.');
  }

  return {
    propGroup,
    keyMesh,
    liveClockHands: { hourHand, minuteHand },
  };
}
