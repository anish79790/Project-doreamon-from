import * as THREE from 'three';

function addMesh(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

function makeRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const hw = w * 0.5;
  const hh = h * 0.5;
  const cr = Math.min(r, hw * 0.48, hh * 0.48);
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

function makeBeveledBox(
  w: number,
  h: number,
  d: number,
  r: number,
  bevel: number,
  mat: THREE.Material
): THREE.Mesh {
  const shape = makeRoundedRectShape(w, d, r);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.008, h - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
  });
  geo.rotateX(Math.PI / 2);
  geo.center();
  return new THREE.Mesh(geo, mat);
}

function makeTube(
  pts: Array<[number, number, number]>,
  radius: number,
  mat: THREE.Material,
  tubularSegments = 14,
  radialSegments = 8
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  return new THREE.Mesh(new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, false), mat);
}

const std = (color: number, roughness = 0.65, metalness = 0.05) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });

const glossy = (color: number, roughness = 0.22, clearcoat = 0.65) =>
  new THREE.MeshPhysicalMaterial({ color, roughness, clearcoat, clearcoatRoughness: 0.2 });

// ============================================================================
// CACHED PROCEDURAL CANVASTEXTURE LIBRARIES (BOOKS, GROCERY SKUs, BATH TILES)
// ============================================================================

function makePropCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  return { canvas, ctx };
}

interface BookSpineSpec {
  bg: string;
  band: string;
  accent: string;
  title: string;
  vol: string;
  textCol: string;
}

const BOOK_SPINE_SPECS: BookSpineSpec[] = [
  { bg: '#e25c58', band: '#fff6e4', accent: '#f6c844', title: '童話集', vol: '1', textCol: '#3a1d1a' },
  { bg: '#4e8cd1', band: '#f0f7ff', accent: '#ffd55a', title: '図鑑', vol: '2', textCol: '#1b3454' },
  { bg: '#57ad6e', band: '#f5fbf0', accent: '#f4a846', title: '音楽', vol: '3', textCol: '#1f422a' },
  { bg: '#f0b840', band: '#fffdf2', accent: '#d94c4c', title: 'まんが', vol: '4', textCol: '#4a2b10' },
  { bg: '#a472cf', band: '#faf4ff', accent: '#f7b2cc', title: '物語', vol: '5', textCol: '#331c4c' },
  { bg: '#ea864c', band: '#fff7ef', accent: '#4898c8', title: '百科', vol: '6', textCol: '#4a2410' },
];

let cachedBookMats: THREE.MeshStandardMaterial[] | null = null;
function getBookSpineMaterials(): THREE.MeshStandardMaterial[] {
  if (cachedBookMats) return cachedBookMats;
  cachedBookMats = BOOK_SPINE_SPECS.map((spec) => {
    const out = makePropCanvas(96, 256);
    if (!out) return std(new THREE.Color(spec.bg).getHex(), 0.72);
    const { canvas, ctx } = out;
    ctx.fillStyle = spec.bg;
    ctx.fillRect(0, 0, 96, 256);

    // Top & bottom gold/accent decorative bands
    ctx.fillStyle = spec.accent;
    ctx.fillRect(0, 14, 96, 10);
    ctx.fillRect(0, 224, 96, 10);

    // Crisp printed title label band
    ctx.fillStyle = spec.band;
    ctx.fillRect(10, 38, 76, 128);
    ctx.strokeStyle = 'rgba(0,0,0,0.18)';
    ctx.lineWidth = 2;
    ctx.strokeRect(11, 39, 74, 126);

    // Vertical Japanese title characters
    ctx.fillStyle = spec.textCol;
    ctx.font = 'bold 26px "Hiragino Sans", "Meiryo", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const chars = Array.from(spec.title);
    const startY = 102 - ((chars.length - 1) * 32) * 0.5;
    chars.forEach((ch, idx) => {
      ctx.fillText(ch, 48, startY + idx * 32);
    });

    // Volume number medallion near bottom
    ctx.fillStyle = spec.band;
    ctx.beginPath();
    ctx.arc(48, 194, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = spec.textCol;
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(spec.vol, 48, 195);

    // Subtle spine edge shading
    const shade = ctx.createLinearGradient(0, 0, 96, 0);
    shade.addColorStop(0, 'rgba(0,0,0,0.22)');
    shade.addColorStop(0.16, 'rgba(255,255,255,0.14)');
    shade.addColorStop(0.84, 'rgba(0,0,0,0)');
    shade.addColorStop(1, 'rgba(0,0,0,0.26)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, 96, 256);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.68, metalness: 0.04 });
  });
  return cachedBookMats;
}

interface GrocerySkuSpec {
  kind: 'box' | 'can' | 'bottle';
  bg: string;
  stripe: string;
  labelBg: string;
  title: string;
  sub: string;
  price: string;
  textCol: string;
}

const GROCERY_SKUS: GrocerySkuSpec[] = [
  // Boxes (6 distinct Japanese grocery packages)
  { kind: 'box', bg: '#ea8634', stripe: '#c93e2b', labelBg: '#fff8e2', title: 'カレー', sub: 'CURRY', price: '¥180', textCol: '#7a2212' },
  { kind: 'box', bg: '#df4a42', stripe: '#f5cb48', labelBg: '#fffbf0', title: 'ビスケット', sub: 'MILK', price: '¥120', textCol: '#9a2420' },
  { kind: 'box', bg: '#f5cc42', stripe: '#e04c38', labelBg: '#ffffff', title: 'ポテト', sub: 'CHIPS', price: '¥100', textCol: '#3d2814' },
  { kind: 'box', bg: '#4690cc', stripe: '#f4c844', labelBg: '#fffef5', title: 'コーン', sub: 'FLAKE', price: '¥220', textCol: '#1f4570' },
  { kind: 'box', bg: '#f2ead8', stripe: '#2f4c7a', labelBg: '#fffdf8', title: 'コシヒカリ', sub: '特選米', price: '¥680', textCol: '#20385e' },
  { kind: 'box', bg: '#5ba868', stripe: '#f2d054', labelBg: '#f9fff4', title: 'せんべい', sub: '抹茶', price: '¥150', textCol: '#244f2c' },
  // Cans (4 distinct drinks/soups)
  { kind: 'can', bg: '#3e96d8', stripe: '#ffffff', labelBg: '#e8f6ff', title: 'サイダー', sub: 'CIDER', price: '¥90', textCol: '#194a7a' },
  { kind: 'can', bg: '#f28c2e', stripe: '#fff0a6', labelBg: '#fffaf0', title: 'オレンジ', sub: 'JUICE', price: '¥90', textCol: '#8a350e' },
  { kind: 'can', bg: '#d93832', stripe: '#f8f4ea', labelBg: '#ffffff', title: 'コーラ', sub: 'COLA', price: '¥100', textCol: '#8c1814' },
  { kind: 'can', bg: '#e8bc40', stripe: '#54964c', labelBg: '#fffdf0', title: 'スープ', sub: 'CORN', price: '¥110', textCol: '#593b10' },
  // Bottles (4 distinct Japanese pantry/drink bottles)
  { kind: 'bottle', bg: '#5a2b18', stripe: '#d64432', labelBg: '#fff8ea', title: 'しょうゆ', sub: '特選', price: '¥240', textCol: '#3a1a0e' },
  { kind: 'bottle', bg: '#3c8e50', stripe: '#e8d464', labelBg: '#f7fff2', title: '緑茶', sub: '静岡茶', price: '¥120', textCol: '#1e4a2a' },
  { kind: 'bottle', bg: '#f4f8fc', stripe: '#3d82c4', labelBg: '#ffffff', title: '牛乳', sub: 'MILK', price: '¥160', textCol: '#1f4d7a' },
  { kind: 'bottle', bg: '#4e3222', stripe: '#e89838', labelBg: '#fff6e4', title: 'ソース', sub: '特濃', price: '¥210', textCol: '#4a2310' },
];

let cachedSkuMats: Map<number, THREE.Material> | null = null;
function getGrocerySkuMaterial(skuIndex: number): THREE.Material {
  if (!cachedSkuMats) cachedSkuMats = new Map();
  const existing = cachedSkuMats.get(skuIndex);
  if (existing) return existing;

  const spec = GROCERY_SKUS[skuIndex];
  const out = makePropCanvas(192, 192);
  let mat: THREE.Material;
  if (!out) {
    mat = spec.kind === 'bottle'
      ? glossy(new THREE.Color(spec.bg).getHex(), 0.2, 0.78)
      : std(new THREE.Color(spec.bg).getHex(), spec.kind === 'can' ? 0.34 : 0.62, spec.kind === 'can' ? 0.32 : 0.04);
  } else {
    const { canvas, ctx } = out;
    ctx.fillStyle = spec.bg;
    ctx.fillRect(0, 0, 192, 192);

    // Bold top & bottom package stripes
    ctx.fillStyle = spec.stripe;
    ctx.fillRect(0, 0, 192, 28);
    ctx.fillRect(0, 162, 192, 30);

    // Crisp central label panel
    ctx.fillStyle = spec.labelBg;
    ctx.fillRect(14, 38, 164, 114);
    ctx.strokeStyle = spec.stripe;
    ctx.lineWidth = 4;
    ctx.strokeRect(16, 40, 160, 110);

    // Product icon / decorative badge
    ctx.fillStyle = spec.stripe;
    ctx.beginPath();
    ctx.arc(38, 64, 12, 0, Math.PI * 2);
    ctx.fill();

    // Bold readable Japanese title
    ctx.fillStyle = spec.textCol;
    ctx.font = 'bold 28px "Hiragino Sans", "Meiryo", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(spec.title, 96, 86);

    // English/sub-label
    ctx.fillStyle = spec.stripe;
    ctx.font = 'bold 17px sans-serif';
    ctx.fillText(spec.sub, 96, 124);

    // Price tag badge in bottom stripe
    ctx.fillStyle = '#fff9d6';
    ctx.fillRect(118, 166, 62, 22);
    ctx.fillStyle = '#b8251c';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(spec.price, 149, 178);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    mat = spec.kind === 'bottle'
      ? new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.22, clearcoat: 0.72, clearcoatRoughness: 0.18 })
      : new THREE.MeshStandardMaterial({
          map: tex,
          roughness: spec.kind === 'can' ? 0.34 : 0.62,
          metalness: spec.kind === 'can' ? 0.32 : 0.04,
        });
  }
  cachedSkuMats.set(skuIndex, mat);
  return mat;
}

let cachedBlueBathTileTex: THREE.CanvasTexture | null = null;
/**
 * Bright, crisp sky-blue Japanese bathroom ceramic tile texture (#a2ccf0) with clean white grout
 * matching the Doraemon bathroom references for both Shizuka's & Gian's houses!
 */
export function buildDetailedBlueTileMaterial(repeatX = 3.2, repeatY = 2.4): THREE.MeshStandardMaterial {
  if (!cachedBlueBathTileTex) {
    const out = makePropCanvas(256, 256);
    if (out) {
      const { canvas, ctx } = out;
      ctx.fillStyle = '#f2f8ff';
      ctx.fillRect(0, 0, 256, 256);
      const cols = 4;
      const rows = 4;
      const cw = 256 / cols;
      const rh = 256 / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = c * cw + 2;
          const y = r * rh + 2;
          const grad = ctx.createLinearGradient(x, y, x + cw - 4, y + rh - 4);
          const toneShift = ((r + c) % 2) * 8;
          grad.addColorStop(0, `rgb(${168 + toneShift}, ${210 + toneShift}, 246)`);
          grad.addColorStop(1, `rgb(${144 + toneShift}, ${194 + toneShift}, 238)`);
          ctx.fillStyle = grad;
          ctx.fillRect(x, y, cw - 4, rh - 4);
          // Ceramic specular highlight on top-left corner
          ctx.fillStyle = 'rgba(255,255,255,0.28)';
          ctx.fillRect(x + 2, y + 2, cw - 12, 4);
        }
      }
      const tex = new THREE.CanvasTexture(canvas);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      cachedBlueBathTileTex = tex;
    }
  }
  if (!cachedBlueBathTileTex) {
    return new THREE.MeshStandardMaterial({ color: '#9ec8ee', roughness: 0.28 });
  }
  const cloned = cachedBlueBathTileTex.clone();
  cloned.wrapS = THREE.RepeatWrapping;
  cloned.wrapT = THREE.RepeatWrapping;
  cloned.repeat.set(repeatX, repeatY);
  cloned.colorSpace = THREE.SRGBColorSpace;
  cloned.needsUpdate = true;
  return new THREE.MeshStandardMaterial({ map: cloned, roughness: 0.26, metalness: 0.06 });
}

// ============================================================================
// SHIZUKA'S HOUSE (HOUSE 2) DETAILED 3D FURNITURE
// ============================================================================

/**
 * Iconic Doraemon Shizuka pastel-pink princess bed:
 * Scalloped cream/white arched headboard & footboard, turned finials, plump mattress,
 * pastel-pink quilted duvet with lace trim, folded throw, ruffled pillows & plush bunny!
 * Local frame: head against -Z, foot toward +Z. Footprint ~ 1.18m (X) x 1.96m (Z).
 */
export function buildPrincessPinkBed(): THREE.Group {
  const g = new THREE.Group();
  const creamWood = glossy(0xfdf7ee, 0.36, 0.25);
  const pinkQuilt = std(0xf7b2cc, 0.88);
  const deepPinkTrim = std(0xe57fa6, 0.85);
  const laceMat = std(0xfffafc, 0.9);
  const mattressMat = std(0xfaf4ea, 0.86);
  const pillowMat = std(0xffe6f0, 0.9);

  // 4 turned corner posts + spherical brass/ivory finials
  const postPositions: Array<[number, number, number]> = [
    [-0.56, 0.56, -0.94],
    [0.56, 0.56, -0.94],
    [-0.56, 0.42, 0.94],
    [0.56, 0.42, 0.94],
  ];
  for (const [px, ph, pz] of postPositions) {
    addMesh(g, new THREE.CylinderGeometry(0.036, 0.04, ph * 2, 12), creamWood, px, ph, pz);
    addMesh(g, new THREE.SphereGeometry(0.052, 12, 10), creamWood, px, ph * 2 + 0.04, pz);
  }

  // Scalloped arched headboard (-Z)
  const hbShape = new THREE.Shape();
  hbShape.moveTo(-0.55, 0.34);
  hbShape.lineTo(0.55, 0.34);
  hbShape.lineTo(0.55, 0.86);
  hbShape.bezierCurveTo(0.32, 1.16, -0.32, 1.16, -0.55, 0.86);
  hbShape.closePath();
  const hbGeo = new THREE.ExtrudeGeometry(hbShape, {
    depth: 0.048,
    bevelEnabled: true,
    bevelSize: 0.012,
    bevelThickness: 0.012,
    bevelSegments: 2,
  });
  addMesh(g, hbGeo, creamWood, 0, 0, -0.96);

  // Decorative pink rosette medallion in headboard center
  addMesh(g, new THREE.CylinderGeometry(0.08, 0.08, 0.018, 16), deepPinkTrim, 0, 0.92, -0.905, Math.PI / 2);

  // Arched footboard (+Z)
  const fbShape = new THREE.Shape();
  fbShape.moveTo(-0.55, 0.28);
  fbShape.lineTo(0.55, 0.28);
  fbShape.lineTo(0.55, 0.62);
  fbShape.bezierCurveTo(0.28, 0.78, -0.28, 0.78, -0.55, 0.62);
  fbShape.closePath();
  const fbGeo = new THREE.ExtrudeGeometry(fbShape, {
    depth: 0.045,
    bevelEnabled: true,
    bevelSize: 0.01,
    bevelThickness: 0.01,
    bevelSegments: 2,
  });
  addMesh(g, fbGeo, creamWood, 0, 0, 0.915);

  // Side rails + ruffled bed skirt
  addMesh(g, new THREE.BoxGeometry(1.12, 0.14, 1.88), creamWood, 0, 0.31, 0);
  addMesh(g, new THREE.BoxGeometry(1.16, 0.16, 1.86), laceMat, 0, 0.18, 0);

  // Plump beveled mattress
  const mattress = makeBeveledBox(1.08, 0.2, 1.82, 0.07, 0.035, mattressMat);
  mattress.position.set(0, 0.47, 0);
  g.add(mattress);

  // Fluffy pastel-pink quilt draped across lower 72% of bed
  const quilt = makeBeveledBox(1.12, 0.11, 1.32, 0.08, 0.04, pinkQuilt);
  quilt.position.set(0, 0.585, 0.24);
  g.add(quilt);

  // Folded top cuff of quilt + darker pink throw at foot
  const cuff = makeBeveledBox(1.12, 0.06, 0.22, 0.04, 0.02, laceMat);
  cuff.position.set(0, 0.635, -0.34);
  g.add(cuff);
  const throwBlanket = makeBeveledBox(1.14, 0.055, 0.34, 0.04, 0.02, deepPinkTrim);
  throwBlanket.position.set(0, 0.635, 0.68);
  g.add(throwBlanket);

  // Two plush ruffled pillows
  for (const px of [-0.26, 0.26]) {
    const pil = makeBeveledBox(0.42, 0.13, 0.28, 0.07, 0.04, pillowMat);
    pil.position.set(px, 0.64, -0.68);
    pil.rotation.x = 0.28;
    g.add(pil);
  }

  // Cute sculpted plush cream bunny resting on the bed!
  const bunnyMat = std(0xfaf0e4, 0.92);
  const bunnyInnerEar = std(0xf5a9c4, 0.88);
  const bunny = new THREE.Group();
  bunny.position.set(-0.22, 0.64, -0.44);
  bunny.rotation.y = 0.35;
  addMesh(bunny, new THREE.SphereGeometry(0.095, 10, 10), bunnyMat, 0, 0.09, 0);
  addMesh(bunny, new THREE.SphereGeometry(0.075, 10, 10), bunnyMat, 0, 0.21, 0.02);
  for (const side of [-1, 1]) {
    addMesh(bunny, new THREE.CapsuleGeometry(0.02, 0.08, 4, 8), bunnyMat, side * 0.038, 0.31, 0.01, -0.1, 0, side * 0.16);
    addMesh(bunny, new THREE.CapsuleGeometry(0.012, 0.06, 4, 6), bunnyInnerEar, side * 0.038, 0.31, 0.022, -0.1, 0, side * 0.16);
    addMesh(bunny, new THREE.SphereGeometry(0.01, 6, 6), std(0x2a2422, 0.4), side * 0.026, 0.22, 0.086);
  }
  addMesh(bunny, new THREE.SphereGeometry(0.012, 6, 6), deepPinkTrim, 0, 0.20, 0.092);
  g.add(bunny);

  return g;
}

/**
 * Shizuka's pastel-pink & ivory study desk with hutch bookshelf, glowing lamp, books, and chair.
 * Local frame: back against -Z, chair & drawer fronts face +Z. Footprint ~ 1.15m x 0.72m.
 */
export function buildShizukaStudyDesk(): THREE.Group {
  const g = new THREE.Group();
  const deskWhite = glossy(0xfbf5ec, 0.38, 0.2);
  const blushPink = std(0xf3b8cf, 0.56);
  const brass = std(0xd9b24c, 0.28, 0.72);

  // Desktop slab
  const top = makeBeveledBox(1.14, 0.045, 0.62, 0.02, 0.008, deskWhite);
  top.position.set(0, 0.74, 0);
  g.add(top);

  // Left tapered legs + right 3-drawer pedestal
  for (const lz of [-0.24, 0.24]) {
    addMesh(g, new THREE.CylinderGeometry(0.024, 0.018, 0.72, 10), deskWhite, -0.50, 0.36, lz);
  }
  addMesh(g, new THREE.BoxGeometry(0.03, 0.54, 0.52), deskWhite, -0.50, 0.44, 0);
  const ped = makeBeveledBox(0.38, 0.71, 0.56, 0.014, 0.006, deskWhite);
  ped.position.set(0.35, 0.36, 0);
  g.add(ped);
  for (let i = 0; i < 3; i++) {
    const dy = 0.18 + i * 0.21;
    const dr = makeBeveledBox(0.33, 0.17, 0.024, 0.01, 0.004, blushPink);
    dr.position.set(0.35, dy, 0.285);
    g.add(dr);
    addMesh(g, new THREE.SphereGeometry(0.014, 8, 8), brass, 0.35, dy, 0.305);
  }
  // Center pencil drawer
  const centerDr = makeBeveledBox(0.60, 0.10, 0.024, 0.01, 0.004, blushPink);
  centerDr.position.set(-0.16, 0.66, 0.285);
  g.add(centerDr);
  addMesh(g, new THREE.SphereGeometry(0.013, 8, 8), brass, -0.16, 0.66, 0.305);

  // Upper study hutch shelf against back (-Z)
  addMesh(g, new THREE.BoxGeometry(1.12, 0.38, 0.03), deskWhite, 0, 0.95, -0.28);
  addMesh(g, new THREE.BoxGeometry(1.12, 0.03, 0.22), deskWhite, 0, 1.13, -0.18);
  for (const hx of [-0.54, 0.54]) {
    addMesh(g, new THREE.BoxGeometry(0.03, 0.38, 0.22), deskWhite, hx, 0.95, -0.18);
  }

  // Row of individually CanvasTexture-labeled colorful school textbooks on hutch
  const bookMats = getBookSpineMaterials();
  const bookCols = [0xe86d8a, 0x6ba6e0, 0xf2c95a, 0x76bf88, 0xb88be0, 0xf28d6b, 0x5fb8c4];
  for (let b = 0; b < 7; b++) {
    const bh = 0.20 + (b % 3) * 0.025;
    addMesh(
      g,
      new THREE.BoxGeometry(0.038, bh, 0.15),
      bookMats[b % bookMats.length],
      -0.44 + b * 0.048,
      0.76 + bh * 0.5,
      -0.19,
      0,
      0,
      b === 6 ? -0.18 : 0
    );
  }

  // Open pastel notebook + ceramic pencil cup
  addMesh(g, new THREE.BoxGeometry(0.28, 0.012, 0.21), std(0xfffdf8, 0.88), -0.14, 0.77, 0.06, 0, 0.14);
  addMesh(g, new THREE.CylinderGeometry(0.036, 0.032, 0.10, 12), blushPink, 0.14, 0.81, -0.10);
  for (let p = 0; p < 3; p++) {
    addMesh(
      g,
      new THREE.CylinderGeometry(0.004, 0.004, 0.16, 6),
      std(bookCols[p], 0.5),
      0.13 + p * 0.012,
      0.86,
      -0.10,
      0.12,
      0,
      (p - 1) * 0.16
    );
  }

  // Cute glowing pink dome desk lamp
  addMesh(g, new THREE.CylinderGeometry(0.065, 0.075, 0.024, 14), blushPink, 0.38, 0.775, -0.14);
  g.add(makeTube([[0.38, 0.78, -0.14], [0.42, 0.96, -0.18], [0.34, 1.08, -0.06]], 0.01, brass));
  addMesh(
    g,
    new THREE.ConeGeometry(0.09, 0.11, 14, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xf7b2cc, emissive: 0xffe4b8, emissiveIntensity: 0.45, roughness: 0.5, side: THREE.DoubleSide }),
    0.33,
    1.05,
    -0.05,
    0.25,
    0,
    0.15
  );

  // Matching spindle-back cushioned chair facing desk (-Z)
  const chair = new THREE.Group();
  chair.position.set(-0.14, 0, 0.48);
  chair.rotation.y = 0.08;
  const seat = makeBeveledBox(0.42, 0.05, 0.42, 0.06, 0.015, blushPink);
  seat.position.y = 0.44;
  chair.add(seat);
  for (const [lx, lz] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) {
    addMesh(chair, new THREE.CylinderGeometry(0.018, 0.014, 0.43, 8), deskWhite, lx, 0.215, lz);
  }
  for (let s = -2; s <= 2; s++) {
    addMesh(chair, new THREE.CylinderGeometry(0.01, 0.01, 0.40, 8), deskWhite, s * 0.07, 0.64, 0.18);
  }
  const crest = makeBeveledBox(0.42, 0.07, 0.036, 0.015, 0.008, deskWhite);
  crest.position.set(0, 0.85, 0.18);
  chair.add(crest);
  g.add(chair);

  return g;
}

/**
 * Shizuka's white & blush-pink vanity dressing table with oval mirror, perfume bottles, and cushioned stool.
 * Local frame: back against -Z, mirror & drawer face +Z. Returns drawer mesh ref for Part 2 secret compartment!
 */
export function buildSculptedRuffledVanity(): { group: THREE.Group; secretDrawer: THREE.Mesh } {
  const g = new THREE.Group();
  const cream = glossy(0xfdf7ee, 0.34, 0.25);
  const pink = std(0xf4b2cb, 0.62);
  const brass = std(0xdcb452, 0.26, 0.76);
  const mirrorMat = new THREE.MeshPhysicalMaterial({
    color: 0xdff2ff,
    roughness: 0.05,
    metalness: 0.85,
    clearcoat: 1.0,
  });

  // 4 cabriole-style turned legs + scalloped apron
  for (const [lx, lz] of [[-0.44, -0.20], [0.44, -0.20], [-0.44, 0.20], [0.44, 0.20]]) {
    addMesh(g, new THREE.CylinderGeometry(0.024, 0.016, 0.72, 10), cream, lx, 0.36, lz);
  }
  const top = makeBeveledBox(0.98, 0.04, 0.48, 0.03, 0.008, cream);
  top.position.set(0, 0.74, 0);
  g.add(top);
  addMesh(g, new THREE.BoxGeometry(0.92, 0.14, 0.42), cream, 0, 0.65, 0);

  // Interactive center secret drawer (can slide out on Z)
  const secretDrawer = makeBeveledBox(0.46, 0.11, 0.032, 0.012, 0.004, pink);
  secretDrawer.position.set(0, 0.65, 0.215);
  g.add(secretDrawer);
  addMesh(secretDrawer, new THREE.SphereGeometry(0.015, 8, 8), brass, 0, 0, 0.022);

  // Oval ornate standing mirror + side supports
  for (const sx of [-0.30, 0.30]) {
    addMesh(g, new THREE.CylinderGeometry(0.018, 0.022, 0.56, 10), cream, sx, 1.04, -0.15);
  }
  const frameRing = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.028, 10, 24), cream);
  frameRing.scale.set(0.92, 1.25, 0.7);
  frameRing.position.set(0, 1.14, -0.14);
  g.add(frameRing);
  const mirrorDisc = new THREE.Mesh(new THREE.CircleGeometry(0.225, 24), mirrorMat);
  mirrorDisc.scale.set(0.92, 1.25, 1);
  mirrorDisc.position.set(0, 1.14, -0.135);
  g.add(mirrorDisc);

  // Miniature perfume bottles (`LatheGeometry`) & pink velvet jewelry box
  const bottleProfile = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.026, 0),
    new THREE.Vector2(0.03, 0.05),
    new THREE.Vector2(0.012, 0.075),
    new THREE.Vector2(0.012, 0.095),
    new THREE.Vector2(0.022, 0.11),
    new THREE.Vector2(0, 0.115),
  ];
  const bottleGeo = new THREE.LatheGeometry(bottleProfile, 12);
  addMesh(g, bottleGeo, glossy(0xf7a4c4, 0.15, 0.8), -0.32, 0.76, -0.02);
  addMesh(g, bottleGeo, glossy(0xa8daf5, 0.15, 0.8), -0.24, 0.76, 0.04, 0, 0, 0);
  const jBox = makeBeveledBox(0.16, 0.07, 0.11, 0.012, 0.005, pink);
  jBox.position.set(0.30, 0.795, 0.02);
  g.add(jBox);

  // Cushioned round vanity stool tucked in front (+Z)
  const stool = new THREE.Group();
  stool.position.set(0, 0, 0.42);
  addMesh(stool, new THREE.CylinderGeometry(0.18, 0.18, 0.09, 16), pink, 0, 0.42, 0);
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2 + Math.PI / 4;
    addMesh(stool, new THREE.CylinderGeometry(0.018, 0.014, 0.40, 8), cream, Math.cos(ang) * 0.13, 0.20, Math.sin(ang) * 0.13);
  }
  g.add(stool);

  return { group: g, secretDrawer };
}

/**
 * Paneled wooden or pastel wardrobe with crown molding, recessed doors, and brass knobs.
 * Local frame: back at -Z, doors face +Z.
 */
export function buildPaneledWardrobe(opts: {
  width?: number;
  height?: number;
  depth?: number;
  bodyHex?: number;
  panelHex?: number;
} = {}): THREE.Group {
  const g = new THREE.Group();
  const w = opts.width ?? 1.15;
  const h = opts.height ?? 1.98;
  const d = opts.depth ?? 0.56;
  const bodyMat = std(opts.bodyHex ?? 0x9b6d45, 0.58);
  const panelMat = std(opts.panelHex ?? 0x8a5e39, 0.62);
  const brass = std(0xdcb452, 0.26, 0.75);

  // Plinth base + main carcass + crown cornice
  addMesh(g, new THREE.BoxGeometry(w, 0.10, d), bodyMat, 0, 0.05, 0);
  addMesh(g, new THREE.BoxGeometry(w - 0.02, h - 0.18, d - 0.02), bodyMat, 0, 0.10 + (h - 0.18) * 0.5, 0);
  addMesh(g, new THREE.BoxGeometry(w + 0.08, 0.08, d + 0.06), bodyMat, 0, h - 0.04, 0);

  // Twin recessed paneled doors on +Z
  const doorW = (w - 0.09) * 0.5;
  const doorH = h - 0.26;
  for (const side of [-1, 1]) {
    const dx = side * (doorW * 0.5 + 0.015);
    const door = makeBeveledBox(doorW, doorH, 0.028, 0.01, 0.005, bodyMat);
    door.position.set(dx, 0.13 + doorH * 0.5, d * 0.5);
    g.add(door);
    // Upper & lower recessed panel inlays
    addMesh(g, new THREE.BoxGeometry(doorW - 0.11, doorH * 0.44, 0.012), panelMat, dx, 0.13 + doorH * 0.70, d * 0.5 + 0.014);
    addMesh(g, new THREE.BoxGeometry(doorW - 0.11, doorH * 0.34, 0.012), panelMat, dx, 0.13 + doorH * 0.24, d * 0.5 + 0.014);
    // Brass handle
    addMesh(g, new THREE.SphereGeometry(0.018, 10, 10), brass, side * 0.055, h * 0.52, d * 0.5 + 0.032);
  }
  return g;
}

/**
 * Sculpted upright acoustic piano body (glossy walnut/mahogany with curved cheeks,
 * front console legs, 3 brass pedals, music desk + sheet music, and cushioned bench).
 * Local frame: back at -Z, keyboard/front faces +Z. Width ~ 1.48m, height ~ 1.24m.
 */
export function buildSculptedUprightPiano(bodyHex = 0x1d1e22): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = glossy(bodyHex, 0.16, 0.9);
  const trimMat = glossy(bodyHex === 0x1d1e22 ? 0x2b2d34 : 0x523426, 0.22, 0.75);
  const brass = std(0xe8c45e, 0.22, 0.88);
  const sheetMat = std(0xfefbf2, 0.86);
  const cushionMat = std(0x9a3946, 0.82);

  // Main upper & lower vertical soundboard cabinet
  addMesh(g, new THREE.BoxGeometry(1.48, 1.20, 0.38), bodyMat, 0, 0.62, -0.10);
  // Top hinged lid with slight overhang
  const lid = makeBeveledBox(1.52, 0.045, 0.44, 0.015, 0.008, bodyMat);
  lid.position.set(0, 1.24, -0.09);
  g.add(lid);
  // Recessed upper decorative wood panel + brass emblem
  addMesh(g, new THREE.BoxGeometry(1.30, 0.34, 0.024), trimMat, 0, 1.00, 0.095);
  addMesh(g, new THREE.BoxGeometry(0.22, 0.025, 0.012), brass, 0, 0.90, 0.112);

  // Projecting keybed + curved side cheek blocks + turned front console legs
  addMesh(g, new THREE.BoxGeometry(1.48, 0.09, 0.36), bodyMat, 0, 0.72, 0.24);
  for (const side of [-1, 1]) {
    addMesh(g, new THREE.BoxGeometry(0.08, 0.18, 0.36), bodyMat, side * 0.70, 0.82, 0.24);
    addMesh(g, new THREE.CylinderGeometry(0.032, 0.022, 0.68, 10), bodyMat, side * 0.66, 0.34, 0.35);
    addMesh(g, new THREE.BoxGeometry(0.11, 0.07, 0.46), bodyMat, side * 0.66, 0.035, 0.16);
  }

  // 3 brass foot pedals at bottom center
  addMesh(g, new THREE.BoxGeometry(0.36, 0.07, 0.05), trimMat, 0, 0.07, 0.09);
  for (const px of [-0.09, 0, 0.09]) {
    addMesh(g, new THREE.BoxGeometry(0.03, 0.018, 0.12), brass, px, 0.06, 0.14);
  }

  // Music rack + open printed sheet music pages
  addMesh(g, new THREE.BoxGeometry(0.64, 0.025, 0.06), trimMat, 0, 0.94, 0.14);
  addMesh(g, new THREE.BoxGeometry(0.22, 0.28, 0.008), sheetMat, -0.12, 1.08, 0.12, -0.18, 0.08);
  addMesh(g, new THREE.BoxGeometry(0.22, 0.28, 0.008), sheetMat, 0.12, 1.08, 0.12, -0.18, -0.08);

  // Matching cushioned piano bench positioned neatly in front (+Z)
  const bench = new THREE.Group();
  bench.position.set(0, 0, 0.72);
  const bSeat = makeBeveledBox(0.76, 0.08, 0.34, 0.03, 0.018, cushionMat);
  bSeat.position.y = 0.49;
  bench.add(bSeat);
  addMesh(bench, new THREE.BoxGeometry(0.74, 0.06, 0.32), bodyMat, 0, 0.43, 0);
  for (const [lx, lz] of [[-0.32, -0.12], [0.32, -0.12], [-0.32, 0.12], [0.32, 0.12]]) {
    addMesh(bench, new THREE.CylinderGeometry(0.022, 0.016, 0.42, 8), bodyMat, lx, 0.21, lz);
  }
  g.add(bench);

  return g;
}

/**
 * Shizuka's violin resting on a wooden tripod stand (iconic Doraemon detail!).
 */
export function buildViolinOnStand(): THREE.Group {
  const g = new THREE.Group();
  const standWood = std(0x4c3222, 0.6);
  const varnish = glossy(0x9a461e, 0.2, 0.85);
  const ebony = std(0x1f1b18, 0.45);

  // Tripod stand
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    addMesh(g, new THREE.CylinderGeometry(0.012, 0.012, 0.42, 8), standWood, Math.cos(a) * 0.11, 0.18, Math.sin(a) * 0.11, Math.sin(a) * 0.45, 0, -Math.cos(a) * 0.45);
  }
  addMesh(g, new THREE.CylinderGeometry(0.016, 0.016, 0.56, 8), standWood, 0, 0.48, 0);

  // Hourglass violin silhouette
  const vGrp = new THREE.Group();
  vGrp.position.set(0, 0.62, 0.06);
  vGrp.rotation.x = -0.18;
  addMesh(vGrp, new THREE.CylinderGeometry(0.11, 0.11, 0.04, 16), varnish, 0, -0.06, 0, Math.PI / 2);
  addMesh(vGrp, new THREE.CylinderGeometry(0.085, 0.085, 0.04, 16), varnish, 0, 0.08, 0, Math.PI / 2);
  addMesh(vGrp, new THREE.BoxGeometry(0.11, 0.12, 0.038), varnish, 0, 0.02, 0);
  addMesh(vGrp, new THREE.BoxGeometry(0.024, 0.28, 0.018), ebony, 0, 0.24, 0.015);
  addMesh(vGrp, new THREE.SphereGeometry(0.02, 8, 8), varnish, 0, 0.39, 0.01);
  addMesh(vGrp, new THREE.BoxGeometry(0.04, 0.08, 0.012), ebony, 0, -0.09, 0.026);
  g.add(vGrp);
  return g;
}

/**
 * Detailed Japanese kitchen counter with recessed paneled doors, stainless sink basin,
 * curved chrome faucet, 2-burner gas stove, whistling kettle, dish rack, and upper cupboards.
 * Local frame: back against -Z, front doors face +Z. Length ~ 2.45m, depth ~ 0.60m.
 */
export function buildDetailedKitchenCounter(width = 2.45): THREE.Group {
  const g = new THREE.Group();
  const cabCream = std(0xf2e8d6, 0.56);
  const doorCream = std(0xfaf3e6, 0.52);
  const steel = glossy(0xcfd8e0, 0.24, 0.6);
  const chrome = std(0xe2e8ee, 0.16, 0.85);
  const darkIron = std(0x2a2c30, 0.55, 0.45);

  // Lower cabinet carcass + recessed paneled doors
  addMesh(g, new THREE.BoxGeometry(width, 0.82, 0.56), cabCream, 0, 0.41, 0);
  const doorCount = Math.max(3, Math.round(width / 0.58));
  const dw = (width - 0.12) / doorCount;
  for (let i = 0; i < doorCount; i++) {
    const dx = -width * 0.5 + 0.06 + dw * (i + 0.5);
    const door = makeBeveledBox(dw - 0.03, 0.66, 0.024, 0.01, 0.004, doorCream);
    door.position.set(dx, 0.43, 0.285);
    g.add(door);
    addMesh(g, new THREE.CylinderGeometry(0.008, 0.008, 0.10, 8), chrome, dx, 0.65, 0.305, 0, 0, Math.PI / 2);
  }

  // Stainless steel countertop with recessed sink basin on left-center
  addMesh(g, new THREE.BoxGeometry(width + 0.04, 0.045, 0.60), steel, 0, 0.842, 0);
  const sinkX = -width * 0.22;
  addMesh(g, new THREE.BoxGeometry(0.68, 0.012, 0.40), std(0x8e9aa6, 0.3, 0.7), sinkX, 0.862, 0.02);
  addMesh(g, new THREE.CylinderGeometry(0.038, 0.038, 0.014, 12), darkIron, sinkX, 0.865, 0.02);

  // Curved gooseneck faucet
  g.add(
    makeTube(
      [
        [sinkX, 0.86, -0.22],
        [sinkX, 1.07, -0.21],
        [sinkX, 1.12, -0.11],
        [sinkX, 1.03, -0.02],
      ],
      0.013,
      chrome
    )
  );

  // 2-burner gas stove on right side + whistling enamel kettle
  const stoveX = width * 0.26;
  const stove = makeBeveledBox(0.62, 0.07, 0.44, 0.016, 0.006, std(0xdedbd2, 0.42, 0.25));
  stove.position.set(stoveX, 0.895, 0);
  g.add(stove);
  for (const bx of [stoveX - 0.15, stoveX + 0.15]) {
    addMesh(g, new THREE.TorusGeometry(0.085, 0.012, 8, 16), darkIron, bx, 0.935, -0.02, Math.PI / 2);
    addMesh(g, new THREE.CylinderGeometry(0.045, 0.045, 0.018, 12), darkIron, bx, 0.935, -0.02);
  }
  // Retro pastel-blue whistling kettle on right burner
  const kettleGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.085, 0.005),
      new THREE.Vector2(0.095, 0.045),
      new THREE.Vector2(0.068, 0.11),
      new THREE.Vector2(0.045, 0.13),
      new THREE.Vector2(0, 0.135),
    ],
    14
  );
  addMesh(g, kettleGeo, glossy(0x5fa2cf, 0.22, 0.7), stoveX + 0.15, 0.94, -0.02);

  // Dish rack with upright ceramic plates
  const plateMat = glossy(0xfaf8f2, 0.16, 0.8);
  for (let p = 0; p < 4; p++) {
    addMesh(g, new THREE.CylinderGeometry(0.095, 0.095, 0.014, 14), plateMat, sinkX + 0.50 + p * 0.055, 0.96, -0.04, 0.18, 0, Math.PI / 2);
  }

  // Upper wall cupboards + range hood above stove
  addMesh(g, new THREE.BoxGeometry(width * 0.62, 0.56, 0.34), cabCream, -width * 0.18, 1.82, -0.12);
  addMesh(g, new THREE.BoxGeometry(0.68, 0.34, 0.44), std(0xd2d8de, 0.38, 0.45), stoveX, 1.78, -0.08);

  return g;
}

/**
 * Warm oak dining table with runner cloth, floral ceramic vase, teacups, and 4 slatted dining chairs.
 */
export function buildSculptedDiningSet(tableW = 1.38, tableD = 0.86): THREE.Group {
  const g = new THREE.Group();
  const oak = std(0xb98552, 0.54);
  const darkOak = std(0x8e6036, 0.58);
  const runnerMat = std(0xf7d8e0, 0.86);
  const padMat = std(0xf2e4cc, 0.88);
  const porcelain = glossy(0xfaf8f2, 0.18, 0.75);

  const top = makeBeveledBox(tableW, 0.048, tableD, 0.04, 0.01, oak);
  top.position.y = 0.74;
  g.add(top);
  addMesh(g, new THREE.BoxGeometry(tableW - 0.14, 0.06, tableD - 0.14), darkOak, 0, 0.69, 0);
  for (const [lx, lz] of [
    [-tableW * 0.42, -tableD * 0.38],
    [tableW * 0.42, -tableD * 0.38],
    [-tableW * 0.42, tableD * 0.38],
    [tableW * 0.42, tableD * 0.38],
  ]) {
    addMesh(g, new THREE.CylinderGeometry(0.028, 0.020, 0.71, 10), darkOak, lx, 0.355, lz);
  }

  // Table runner + ceramic flower vase + 2 mugs
  addMesh(g, new THREE.BoxGeometry(tableW - 0.16, 0.008, 0.24), runnerMat, 0, 0.768, 0);
  const vaseGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.042, 0),
      new THREE.Vector2(0.056, 0.06),
      new THREE.Vector2(0.028, 0.13),
      new THREE.Vector2(0.036, 0.16),
    ],
    12
  );
  addMesh(g, vaseGeo, glossy(0x9bc8e2, 0.2, 0.75), 0, 0.77, 0);
  for (const [fx, fz, col] of [[-0.02, 0.01, 0xf48fb1], [0.025, -0.01, 0xffe066], [0, 0.02, 0xffffff]]) {
    addMesh(g, new THREE.SphereGeometry(0.028, 8, 8), std(col, 0.8), fx, 0.96, fz);
  }
  addMesh(g, new THREE.CylinderGeometry(0.032, 0.028, 0.065, 10), porcelain, -0.34, 0.80, 0.18);
  addMesh(g, new THREE.CylinderGeometry(0.032, 0.028, 0.065, 10), porcelain, 0.32, 0.80, -0.16);

  // 4 real slatted-back chairs tucked neatly along +/-Z sides
  const chairSpots: Array<[number, number, number]> = [
    [-0.36, -tableD * 0.5 - 0.16, Math.PI],
    [0.36, -tableD * 0.5 - 0.16, Math.PI],
    [-0.36, tableD * 0.5 + 0.16, 0],
    [0.36, tableD * 0.5 + 0.16, 0],
  ];
  for (const [cx, cz, rot] of chairSpots) {
    const ch = new THREE.Group();
    ch.position.set(cx, 0, cz);
    ch.rotation.y = rot;
    const seat = makeBeveledBox(0.40, 0.042, 0.38, 0.03, 0.01, oak);
    seat.position.y = 0.44;
    ch.add(seat);
    const pad = makeBeveledBox(0.34, 0.024, 0.32, 0.04, 0.008, padMat);
    pad.position.y = 0.472;
    ch.add(pad);
    for (const [lx, lz] of [[-0.16, -0.15], [0.16, -0.15], [-0.16, 0.15], [0.16, 0.15]]) {
      addMesh(ch, new THREE.CylinderGeometry(0.016, 0.013, 0.43, 8), darkOak, lx, 0.215, lz);
    }
    for (const sx of [-0.16, 0.16]) {
      addMesh(ch, new THREE.CylinderGeometry(0.015, 0.015, 0.44, 8), darkOak, sx, 0.67, 0.16);
    }
    addMesh(ch, new THREE.BoxGeometry(0.34, 0.06, 0.022), oak, 0, 0.84, 0.16);
    addMesh(ch, new THREE.BoxGeometry(0.34, 0.05, 0.02), oak, 0, 0.68, 0.16);
    g.add(ch);
  }

  return g;
}

/**
 * Multi-shelf wooden bookcase stocked with individual angled colorful books & trinkets.
 * Local frame: back at -Z, open shelves face +Z.
 */
export function buildSculptedBookshelfWithBooks(opts: {
  width?: number;
  height?: number;
  depth?: number;
  woodHex?: number;
} = {}): THREE.Group {
  const g = new THREE.Group();
  const w = opts.width ?? 1.04;
  const h = opts.height ?? 1.62;
  const d = opts.depth ?? 0.34;
  const wood = std(opts.woodHex ?? 0x9b6b42, 0.6);
  const backWood = std(0x7c5332, 0.68);

  // Frame: left, right, back, top crown, plinth
  addMesh(g, new THREE.BoxGeometry(0.032, h, d), wood, -w * 0.5 + 0.016, h * 0.5, 0);
  addMesh(g, new THREE.BoxGeometry(0.032, h, d), wood, w * 0.5 - 0.016, h * 0.5, 0);
  addMesh(g, new THREE.BoxGeometry(w - 0.04, h - 0.04, 0.02), backWood, 0, h * 0.5, -d * 0.5 + 0.01);
  addMesh(g, new THREE.BoxGeometry(w + 0.05, 0.045, d + 0.04), wood, 0, h - 0.02, 0);
  addMesh(g, new THREE.BoxGeometry(w, 0.08, d), wood, 0, 0.04, 0);

  const shelfLevels = 4;
  const bookMats = getBookSpineMaterials();
  const pageMat = std(0xfaf4e4, 0.88);

  for (let s = 0; s < shelfLevels; s++) {
    const sy = 0.10 + s * ((h - 0.16) / shelfLevels);
    addMesh(g, new THREE.BoxGeometry(w - 0.04, 0.026, d - 0.02), wood, 0, sy, 0);
    // Individual labeled colorful books across shelf (+Z face displays crisp printed spine!)
    let bx = -w * 0.5 + 0.075;
    let idx = s * 5;
    while (bx < w * 0.5 - 0.11) {
      const bw = 0.036 + ((idx * 7) % 3) * 0.01;
      const bh = 0.20 + ((idx * 13) % 5) * 0.018;
      const tilt = idx % 10 === 9 ? -0.18 : 0;
      const bMat = bookMats[idx % bookMats.length];
      // Apply printed spine material on +Z front face and matching solid/page materials around it
      const matArr = [bMat, bMat, pageMat, pageMat, bMat, bMat];
      addMesh(g, new THREE.BoxGeometry(bw, bh, d * 0.7), matArr as unknown as THREE.Material, bx, sy + 0.014 + bh * 0.5, 0.015, 0, 0, tilt);
      bx += bw + 0.006 + (tilt !== 0 ? 0.038 : 0);
      idx++;
    }
  }
  return g;
}

/**
 * Warm oak double bed with slatted headboard, plush quilt, 2 pillows, and twin bedside lamps.
 * Local frame: head at -Z, foot toward +Z.
 */
export function buildSculptedDoubleBed(): THREE.Group {
  const g = new THREE.Group();
  const oak = std(0x9a6b42, 0.55);
  const quilt = std(0xd8e6d5, 0.88);
  const throwMat = std(0x7ca38a, 0.86);
  const pillowMat = std(0xfaf6ed, 0.9);
  const mattressMat = std(0xf7f2e6, 0.86);

  // Slatted wooden headboard (-Z) & base frame
  addMesh(g, new THREE.BoxGeometry(1.66, 0.08, 0.06), oak, 0, 1.02, -0.98);
  for (let i = -3; i <= 3; i++) {
    addMesh(g, new THREE.BoxGeometry(0.14, 0.54, 0.036), oak, i * 0.22, 0.72, -0.98);
  }
  for (const [lx, lz] of [[-0.80, -0.98], [0.80, -0.98], [-0.80, 0.96], [0.80, 0.96]]) {
    addMesh(g, new THREE.BoxGeometry(0.07, lz < 0 ? 1.06 : 0.44, 0.07), oak, lx, lz < 0 ? 0.53 : 0.22, lz);
  }
  addMesh(g, new THREE.BoxGeometry(1.64, 0.16, 1.94), oak, 0, 0.28, 0);

  const matMesh = makeBeveledBox(1.56, 0.22, 1.88, 0.07, 0.035, mattressMat);
  matMesh.position.set(0, 0.47, 0);
  g.add(matMesh);
  const qMesh = makeBeveledBox(1.60, 0.11, 1.36, 0.08, 0.04, quilt);
  qMesh.position.set(0, 0.59, 0.25);
  g.add(qMesh);
  const tMesh = makeBeveledBox(1.62, 0.055, 0.32, 0.04, 0.02, throwMat);
  tMesh.position.set(0, 0.64, 0.74);
  g.add(tMesh);

  for (const px of [-0.38, 0.38]) {
    const p = makeBeveledBox(0.56, 0.14, 0.34, 0.08, 0.04, pillowMat);
    p.position.set(px, 0.65, -0.68);
    p.rotation.x = 0.24;
    g.add(p);
  }
  return g;
}

/**
 * Japanese Kotatsu table with sculpted draped quilted blanket, lacquered top,
 * ceramic tea set (teapot + 4 cups + mikan oranges), and 4 plump zabuton floor cushions.
 */
export function buildSculptedKotatsu(quiltHex = 0xc96b59, cushionHex = 0x6c8eb5): THREE.Group {
  const g = new THREE.Group();
  const wood = glossy(0x7c4f2d, 0.34, 0.35);
  const quiltMat = std(quiltHex, 0.9);
  const cushMat = std(cushionHex, 0.88);
  const porcelain = glossy(0xf8f5ec, 0.18, 0.75);

  // Draped kotatsu blanket skirt sloping down to floor
  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.88, 0.36, 4), quiltMat);
  skirt.rotation.y = Math.PI / 4;
  skirt.position.y = 0.18;
  g.add(skirt);

  // Beveled square kotatsu tabletop
  const top = makeBeveledBox(0.98, 0.045, 0.98, 0.04, 0.01, wood);
  top.position.y = 0.38;
  g.add(top);

  // Ceramic tray + teapot + 4 cups + bowl of mikan oranges
  const tray = makeBeveledBox(0.38, 0.016, 0.28, 0.02, 0.004, std(0x4b2f1e, 0.45));
  tray.position.set(-0.08, 0.41, 0.02);
  g.add(tray);
  addMesh(g, new THREE.SphereGeometry(0.056, 12, 10), glossy(0x3f6e5c, 0.24, 0.6), -0.14, 0.46, 0.02);
  for (const [cx, cz] of [[-0.02, -0.05], [0.04, 0.05], [-0.04, 0.08], [0.05, -0.06]]) {
    addMesh(g, new THREE.CylinderGeometry(0.024, 0.020, 0.044, 10), porcelain, cx, 0.44, cz);
  }
  // Mikan orange bowl
  addMesh(g, new THREE.CylinderGeometry(0.085, 0.055, 0.04, 14), std(0xb97b42, 0.65), 0.24, 0.425, -0.14);
  const orangeMat = std(0xf28c28, 0.62);
  for (const [ox, oy, oz] of [[0.22, 0.46, -0.13], [0.27, 0.46, -0.15], [0.24, 0.485, -0.14]]) {
    addMesh(g, new THREE.SphereGeometry(0.026, 8, 8), orangeMat, ox, oy, oz);
  }

  // 4 plump zabuton floor cushions tucked around kotatsu
  for (const [zx, zz, ry] of [
    [0, -0.78, 0.06],
    [0, 0.78, -0.05],
    [-0.78, 0, 0.1],
    [0.78, 0, -0.08],
  ]) {
    const c = makeBeveledBox(0.46, 0.08, 0.46, 0.06, 0.03, cushMat);
    c.position.set(zx, 0.042, zz);
    c.rotation.y = ry;
    g.add(c);
  }
  return g;
}

// ============================================================================
// GIAN'S GODA STORE & HOUSE (HOUSE 3) DETAILED 3D PROPS (ZERO PHOTO BOXES!)
// ============================================================================

export type GondolaTheme = 'grocery' | 'snacks' | 'bottles' | 'household';

/**
 * Genuine open-frame 3D Showa Japanese grocery gondola rack!
 * Steel uprights, perforated backplate, thin cantilevered decks with yellow/red price strips,
 * stocked on BOTH sides with dozens of real sculpted 3D instanced bottles, tin cans,
 * noodle cups, snack bags, and cereal/biscuit boxes — ZERO flat photo boxes!
 */
export function buildDetailedStoreGondola(opts: {
  length?: number;
  height?: number;
  depth?: number;
  theme?: GondolaTheme;
  singleSided?: boolean;
  frameStyle?: 'wood' | 'steel';
} = {}): THREE.Group {
  const g = new THREE.Group();
  const len = opts.length ?? 2.35;
  const h = opts.height ?? 1.54;
  const d = opts.depth ?? 0.56;
  const theme = opts.theme ?? 'grocery';
  const singleSided = opts.singleSided ?? false;
  const isWood = (opts.frameStyle ?? 'wood') === 'wood';

  const frameMat = isWood ? std(0xc8955a, 0.56, 0.04) : std(0xded9cc, 0.45, 0.25);
  const kickMat = isWood ? std(0x8e6036, 0.65, 0.04) : std(0x3a4048, 0.55, 0.35);
  const backMat = isWood ? std(0xefd9b4, 0.68) : std(0xf2ede0, 0.62);
  const priceStripMat = std(theme === 'snacks' ? 0xe85a4a : 0xf4cc50, 0.48);

  // Base kickplate + central vertical back panel + end uprights
  addMesh(g, new THREE.BoxGeometry(len, 0.12, d - 0.04), kickMat, 0, 0.06, 0);
  addMesh(g, new THREE.BoxGeometry(len - 0.04, h - 0.14, 0.025), backMat, 0, 0.12 + (h - 0.14) * 0.5, singleSided ? -d * 0.5 + 0.02 : 0);
  for (const ux of [-len * 0.5 + 0.03, 0, len * 0.5 - 0.03]) {
    addMesh(g, new THREE.BoxGeometry(0.048, h, 0.058), frameMat, ux, h * 0.5, singleSided ? -d * 0.5 + 0.03 : 0);
  }
  // Top header rail
  addMesh(
    g,
    new THREE.BoxGeometry(len + 0.03, 0.055, singleSided ? d * 0.58 : d * 0.48),
    isWood ? std(0xa8713e, 0.54) : std(theme === 'snacks' ? 0xd9483b : 0x3b7a57, 0.5),
    0,
    h + 0.025,
    singleSided ? -d * 0.22 : 0
  );

  // 4 cantilevered shelf decks + front price-tag rail
  const deckHeights = [0.14, 0.50, 0.86, 1.22];
  const shelfDepth = singleSided ? d - 0.04 : d * 0.47;
  const sides = singleSided ? [1] : [-1, 1];

  for (const sy of deckHeights) {
    if (singleSided) {
      addMesh(g, new THREE.BoxGeometry(len - 0.02, 0.026, shelfDepth), frameMat, 0, sy, 0.01);
      addMesh(g, new THREE.BoxGeometry(len - 0.02, 0.028, 0.012), priceStripMat, 0, sy, shelfDepth * 0.5 + 0.014);
    } else {
      addMesh(g, new THREE.BoxGeometry(len - 0.02, 0.026, d), frameMat, 0, sy, 0);
      addMesh(g, new THREE.BoxGeometry(len - 0.02, 0.028, 0.012), priceStripMat, 0, sy, d * 0.5 + 0.006);
      addMesh(g, new THREE.BoxGeometry(len - 0.02, 0.028, 0.012), priceStripMat, 0, sy, -d * 0.5 - 0.006);
    }
  }

  // Group real 3D sculpted products by SKU index so every item displays a crisp labeled CanvasTexture!
  const skuMatrices = new Map<number, THREE.Matrix4[]>();
  const pushMatrix = (skuIdx: number, m: THREE.Matrix4) => {
    let arr = skuMatrices.get(skuIdx);
    if (!arr) {
      arr = [];
      skuMatrices.set(skuIdx, arr);
    }
    arr.push(m);
  };

  const boxSkus = [0, 1, 2, 3, 4, 5];
  const canSkus = [6, 7, 8, 9];
  const bottleSkus = [10, 11, 12, 13];

  const dummy = new THREE.Object3D();
  let seed = theme.length * 17 + (singleSided ? 7 : 3);
  const nextRand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed % 1000) / 1000;
  };

  for (let dIdx = 0; dIdx < deckHeights.length; dIdx++) {
    const sy = deckHeights[dIdx] + 0.015;
    for (const side of sides) {
      const zOff = singleSided ? 0.05 : side * (d * 0.25);
      const facingY = side < 0 ? Math.PI : 0;
      const kind: 'bottle' | 'can' | 'box' =
        theme === 'bottles'
          ? dIdx === 3 ? 'can' : 'bottle'
          : theme === 'snacks'
            ? dIdx === 0 ? 'can' : 'box'
            : dIdx === 0
              ? 'bottle'
              : dIdx === 1
                ? 'can'
                : 'box';

      const stepX = kind === 'bottle' ? 0.115 : kind === 'can' ? 0.105 : 0.16;
      const skuPool = kind === 'bottle' ? bottleSkus : kind === 'can' ? canSkus : boxSkus;
      let colIdx = 0;
      for (let x = -len * 0.5 + 0.14; x <= len * 0.5 - 0.14; x += stepX) {
        colIdx++;
        if (nextRand() < 0.07) continue; // subtle realistic shop gaps
        // Group 2-3 matching items side-by-side like a real Japanese grocery aisle!
        const skuIdx = skuPool[(dIdx * 2 + Math.floor(colIdx / 2) + (side > 0 ? 0 : 1)) % skuPool.length];
        const jitterZ = (nextRand() - 0.5) * 0.028;
        const rotY = facingY + (nextRand() - 0.5) * 0.2;
        if (kind === 'bottle') {
          dummy.position.set(x, sy, zOff + jitterZ);
          dummy.rotation.set(0, rotY, 0);
          dummy.scale.set(1, 0.94 + nextRand() * 0.18, 1);
          dummy.updateMatrix();
          pushMatrix(skuIdx, dummy.matrix.clone());
        } else if (kind === 'can') {
          dummy.position.set(x, sy + 0.062, zOff + jitterZ);
          dummy.rotation.set(0, rotY, 0);
          dummy.scale.set(1, 0.9 + nextRand() * 0.22, 1);
          dummy.updateMatrix();
          pushMatrix(skuIdx, dummy.matrix.clone());
          if (nextRand() > 0.52) {
            dummy.position.set(x, sy + 0.184, zOff + jitterZ);
            dummy.updateMatrix();
            pushMatrix(skuIdx, dummy.matrix.clone());
          }
        } else {
          const bh = 0.19 + nextRand() * 0.06;
          dummy.position.set(x, sy + bh * 0.5, zOff + jitterZ);
          dummy.rotation.set(0, rotY * 0.35 + facingY * 0.65, 0);
          dummy.scale.set(0.92 + nextRand() * 0.18, bh / 0.22, 0.85 + nextRand() * 0.2);
          dummy.updateMatrix();
          pushMatrix(skuIdx, dummy.matrix.clone());
        }
      }
    }
  }

  const bottleGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.036, 0),
      new THREE.Vector2(0.036, 0.145),
      new THREE.Vector2(0.015, 0.195),
      new THREE.Vector2(0.015, 0.238),
      new THREE.Vector2(0.019, 0.248),
      new THREE.Vector2(0, 0.248),
    ],
    10
  );
  const canGeo = new THREE.CylinderGeometry(0.038, 0.038, 0.124, 10);
  const boxGeo = new THREE.BoxGeometry(0.124, 0.22, 0.084);

  skuMatrices.forEach((matrices, skuIdx) => {
    if (matrices.length === 0) return;
    const spec = GROCERY_SKUS[skuIdx];
    const geo = spec.kind === 'bottle' ? bottleGeo : spec.kind === 'can' ? canGeo : boxGeo;
    const im = new THREE.InstancedMesh(geo, getGrocerySkuMaterial(skuIdx), matrices.length);
    matrices.forEach((m, i) => im.setMatrixAt(i, m));
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    g.add(im);
  });

  return g;
}

/**
 * Commercial upright glass-door drinks fridge packed with real 3D colorful soda cans & bottles!
 * Local frame: back at -Z, glass door faces +Z. Footprint ~ 0.92m x 0.66m x 1.88m.
 */
export function buildDetailedDrinksFridge(): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = glossy(0xeef4f8, 0.24, 0.5);
  const innerMat = std(0xe4eef4, 0.5);
  const marqueeMat = new THREE.MeshStandardMaterial({
    color: 0xd93f32,
    emissive: 0x7c1c14,
    emissiveIntensity: 0.45,
    roughness: 0.35,
  });
  const wireMat = std(0xc5ced6, 0.3, 0.75);
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xdff6ff,
    transparent: true,
    opacity: 0.22,
    roughness: 0.06,
    clearcoat: 1.0,
    depthWrite: false,
  });

  // Outer hollow cabinet walls (back, left, right, bottom, top)
  addMesh(g, new THREE.BoxGeometry(0.92, 1.88, 0.08), bodyMat, 0, 0.94, -0.29);
  addMesh(g, new THREE.BoxGeometry(0.08, 1.88, 0.62), bodyMat, -0.42, 0.94, 0);
  addMesh(g, new THREE.BoxGeometry(0.08, 1.88, 0.62), bodyMat, 0.42, 0.94, 0);
  addMesh(g, new THREE.BoxGeometry(0.92, 0.26, 0.64), bodyMat, 0, 0.13, 0);
  addMesh(g, new THREE.BoxGeometry(0.92, 0.22, 0.64), marqueeMat, 0, 1.77, 0);
  addMesh(g, new THREE.BoxGeometry(0.76, 1.38, 0.02), innerMat, 0, 0.96, -0.24);

  // 4 internal shelves stocked with 3D instanced soda cans
  const shelfYs = [0.34, 0.66, 0.98, 1.30];
  const canColors = [0xe03e36, 0x3686d4, 0x44a85a, 0xf2b938, 0xf07a32];
  const canGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.13, 10);
  const totalCans = shelfYs.length * 7 * 2;
  const cans = new THREE.InstancedMesh(canGeo, glossy(0xffffff, 0.22, 0.6), totalCans);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  let idx = 0;
  shelfYs.forEach((sy, sIdx) => {
    addMesh(g, new THREE.BoxGeometry(0.74, 0.016, 0.48), wireMat, 0, sy, 0);
    for (let row = 0; row < 2; row++) {
      for (let c = 0; c < 7; c++) {
        dummy.position.set(-0.30 + c * 0.10, sy + 0.075, -0.10 + row * 0.16);
        dummy.updateMatrix();
        cans.setMatrixAt(idx, dummy.matrix);
        cans.setColorAt(idx, col.setHex(canColors[(sIdx + c) % canColors.length]));
        idx++;
      }
    }
  });
  cans.instanceMatrix.needsUpdate = true;
  if (cans.instanceColor) cans.instanceColor.needsUpdate = true;
  cans.computeBoundingSphere();
  g.add(cans);

  // Clear glass door frame + chrome handle
  addMesh(g, new THREE.BoxGeometry(0.84, 0.05, 0.04), wireMat, 0, 1.64, 0.30);
  addMesh(g, new THREE.BoxGeometry(0.84, 0.05, 0.04), wireMat, 0, 0.28, 0.30);
  addMesh(g, new THREE.BoxGeometry(0.05, 1.38, 0.04), wireMat, -0.395, 0.96, 0.30);
  addMesh(g, new THREE.BoxGeometry(0.05, 1.38, 0.04), wireMat, 0.395, 0.96, 0.30);
  addMesh(g, new THREE.PlaneGeometry(0.74, 1.32), glassMat, 0, 0.96, 0.30);
  addMesh(g, new THREE.CylinderGeometry(0.012, 0.012, 0.34, 8), wireMat, 0.35, 1.02, 0.35);

  return g;
}

/**
 * Commercial ice cream freezer chest with visible 3D ice cream tubs/popsicles inside!
 */
export function buildDetailedFreezerChest(): { group: THREE.Group; lidPivot: THREE.Group } {
  const g = new THREE.Group();
  const enamel = glossy(0xf2f6fa, 0.22, 0.6);
  const trimBlue = std(0x3a7bb8, 0.45);
  const innerCold = std(0xd8e8f2, 0.65);

  // Hollow chest walls
  addMesh(g, new THREE.BoxGeometry(1.48, 0.12, 0.84), enamel, 0, 0.06, 0);
  addMesh(g, new THREE.BoxGeometry(1.48, 0.72, 0.07), enamel, 0, 0.46, -0.385);
  addMesh(g, new THREE.BoxGeometry(1.48, 0.72, 0.07), enamel, 0, 0.46, 0.385);
  addMesh(g, new THREE.BoxGeometry(0.07, 0.72, 0.74), enamel, -0.705, 0.46, 0);
  addMesh(g, new THREE.BoxGeometry(0.07, 0.72, 0.74), enamel, 0.705, 0.46, 0);
  addMesh(g, new THREE.BoxGeometry(1.50, 0.08, 0.86), trimBlue, 0, 0.16, 0);
  addMesh(g, new THREE.BoxGeometry(1.34, 0.04, 0.68), innerCold, 0, 0.42, 0);

  // Colorful 3D ice-cream tubs & popsicle boxes stacked inside
  const tubCols = [0xf7a8c4, 0xffe484, 0x8cd4b8, 0x9ec5f0, 0xd9a066];
  for (let i = 0; i < 10; i++) {
    const col = i % 5;
    const row = Math.floor(i / 5);
    addMesh(
      g,
      new THREE.BoxGeometry(0.22, 0.16, 0.24),
      std(tubCols[i % tubCols.length], 0.55),
      -0.48 + col * 0.24,
      0.53,
      -0.15 + row * 0.30
    );
  }

  // Hinged lid pivot at rear (-Z)
  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, 0.82, -0.39);
  const lidGlass = new THREE.MeshPhysicalMaterial({
    color: 0xe6f7ff,
    transparent: true,
    opacity: 0.34,
    roughness: 0.08,
    clearcoat: 1.0,
  });
  addMesh(lidPivot, new THREE.BoxGeometry(1.46, 0.045, 0.08), enamel, 0, 0.02, 0.04);
  addMesh(lidPivot, new THREE.BoxGeometry(1.46, 0.045, 0.08), enamel, 0, 0.02, 0.76);
  addMesh(lidPivot, new THREE.BoxGeometry(0.08, 0.045, 0.76), enamel, -0.69, 0.02, 0.40);
  addMesh(lidPivot, new THREE.BoxGeometry(0.08, 0.045, 0.76), enamel, 0.69, 0.02, 0.40);
  addMesh(lidPivot, new THREE.BoxGeometry(1.30, 0.018, 0.64), lidGlass, 0, 0.024, 0.40);
  addMesh(lidPivot, new THREE.CylinderGeometry(0.012, 0.012, 0.28, 8), std(0xc0c8d0, 0.25, 0.8), 0, 0.06, 0.76, 0, 0, Math.PI / 2);
  g.add(lidPivot);

  return { group: g, lidPivot };
}

/**
 * Vintage Showa shop cash register with slanted keypad, individual keys, display flag, and brass bell.
 */
export function buildDetailedCashRegister(): THREE.Group {
  const g = new THREE.Group();
  const body = glossy(0x4b5853, 0.32, 0.5);
  const cream = std(0xf2ead6, 0.55);
  const brass = std(0xe0b950, 0.22, 0.85);
  const keyMat = std(0xfaf6eb, 0.6);

  // Pull-out cash drawer base
  addMesh(g, new THREE.BoxGeometry(0.38, 0.09, 0.34), body, 0, 0.045, 0);
  addMesh(g, new THREE.BoxGeometry(0.08, 0.025, 0.02), brass, 0, 0.045, 0.175);
  // Slanted upper housing
  addMesh(g, new THREE.BoxGeometry(0.34, 0.16, 0.24), body, 0, 0.16, -0.02);
  // 3x4 grid of 3D keypad buttons
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) {
      addMesh(g, new THREE.CylinderGeometry(0.014, 0.014, 0.016, 8), keyMat, -0.09 + c * 0.06, 0.16 + r * 0.032, 0.11 - r * 0.022, 0.55);
    }
  }
  // Top price display window + receipt roll
  addMesh(g, new THREE.BoxGeometry(0.24, 0.075, 0.06), body, 0, 0.275, -0.06);
  addMesh(g, new THREE.BoxGeometry(0.20, 0.045, 0.012), cream, 0, 0.275, -0.028);
  addMesh(g, new THREE.CylinderGeometry(0.024, 0.024, 0.06, 10), cream, -0.11, 0.27, -0.04, 0, 0, Math.PI / 2);
  // Shiny brass service bell beside register
  addMesh(g, new THREE.SphereGeometry(0.042, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), brass, 0.26, 0.005, 0.06);
  addMesh(g, new THREE.CylinderGeometry(0.008, 0.008, 0.016, 8), brass, 0.26, 0.052, 0.06);

  return g;
}

/**
 * Genuine slatted Showa beer/sake delivery crate filled with 6 sculpted 3D glass bottles!
 */
export function buildSlattedDeliveryCrate(crateHex = 0xc89958, size = 0.58): THREE.Group {
  const g = new THREE.Group();
  const wood = std(crateHex, 0.78);
  const darkWood = std(0x8a6134, 0.82);
  const bottleMat = glossy(0x3b6e3c, 0.16, 0.88);
  const capMat = std(0xe04b3e, 0.45);
  const h = size * 0.92;
  const half = size * 0.5;

  // Bottom slats + 4 corner posts
  addMesh(g, new THREE.BoxGeometry(size - 0.04, 0.03, size - 0.04), darkWood, 0, 0.015, 0);
  for (const [cx, cz] of [[-half + 0.035, -half + 0.035], [half - 0.035, -half + 0.035], [-half + 0.035, half - 0.035], [half - 0.035, half - 0.035]]) {
    addMesh(g, new THREE.BoxGeometry(0.06, h, 0.06), darkWood, cx, h * 0.5, cz);
  }
  // Horizontal wooden slats on all 4 sides with realistic gaps
  for (const sy of [h * 0.22, h * 0.54, h * 0.86]) {
    addMesh(g, new THREE.BoxGeometry(size, 0.085, 0.025), wood, 0, sy, half - 0.015);
    addMesh(g, new THREE.BoxGeometry(size, 0.085, 0.025), wood, 0, sy, -half + 0.015);
    addMesh(g, new THREE.BoxGeometry(0.025, 0.085, size), wood, half - 0.015, sy, 0);
    addMesh(g, new THREE.BoxGeometry(0.025, 0.085, size), wood, -half + 0.015, sy, 0);
  }
  // 6 sculpted glass bottles standing inside crate
  const bottleGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.044, 0),
      new THREE.Vector2(0.044, 0.22),
      new THREE.Vector2(0.018, 0.30),
      new THREE.Vector2(0.018, 0.38),
      new THREE.Vector2(0, 0.38),
    ],
    10
  );
  for (const bx of [-0.14, 0, 0.14]) {
    for (const bz of [-0.11, 0.11]) {
      addMesh(g, bottleGeo, bottleMat, bx, 0.03, bz);
      addMesh(g, new THREE.CylinderGeometry(0.02, 0.02, 0.016, 8), capMat, bx, 0.42, bz);
    }
  }
  return g;
}

/**
 * Gian's sturdy timber bunk bed with 4 thick posts, upper guardrails, climbing ladder,
 * mattresses, orange/blue quilts, and pillows! Footprint ~ 1.06m x 1.96m x 1.88m.
 */
export function buildSculptedBunkBed(): THREE.Group {
  const g = new THREE.Group();
  const pine = std(0xb57f48, 0.62);
  const darkPine = std(0x8c5e31, 0.65);
  const matMat = std(0xf6f0e4, 0.88);
  const lowerQuilt = std(0xde7a3b, 0.88); // Gian's signature orange!
  const upperQuilt = std(0x4c7db5, 0.88);
  const pillowMat = std(0xfaf6eb, 0.9);

  // 4 full-height corner posts
  for (const [px, pz] of [[-0.50, -0.94], [0.50, -0.94], [-0.50, 0.94], [0.50, 0.94]]) {
    addMesh(g, new THREE.BoxGeometry(0.075, 1.86, 0.075), darkPine, px, 0.93, pz);
  }

  // Lower & Upper bed decks
  const decks = [
    { y: 0.36, quilt: lowerQuilt },
    { y: 1.32, quilt: upperQuilt },
  ];
  for (const deck of decks) {
    addMesh(g, new THREE.BoxGeometry(1.02, 0.12, 1.90), pine, 0, deck.y, 0);
    const m = makeBeveledBox(0.94, 0.16, 1.82, 0.05, 0.025, matMat);
    m.position.set(0, deck.y + 0.13, 0);
    g.add(m);
    const q = makeBeveledBox(0.96, 0.09, 1.32, 0.06, 0.03, deck.quilt);
    q.position.set(0, deck.y + 0.22, 0.22);
    g.add(q);
    const pil = makeBeveledBox(0.56, 0.12, 0.30, 0.06, 0.035, pillowMat);
    pil.position.set(0, deck.y + 0.24, -0.68);
    pil.rotation.x = 0.2;
    g.add(pil);
    // Head & foot headboard slats
    addMesh(g, new THREE.BoxGeometry(0.96, 0.22, 0.035), pine, 0, deck.y + 0.26, -0.94);
    addMesh(g, new THREE.BoxGeometry(0.96, 0.20, 0.035), pine, 0, deck.y + 0.24, 0.94);
  }

  // Upper bunk safety guardrails
  addMesh(g, new THREE.BoxGeometry(0.035, 0.08, 1.88), pine, -0.50, 1.72, 0);
  addMesh(g, new THREE.BoxGeometry(0.035, 0.08, 1.32), pine, 0.50, 1.72, -0.26);

  // Side climbing ladder on +X foot end
  for (const lz of [0.46, 0.84]) {
    addMesh(g, new THREE.BoxGeometry(0.04, 1.56, 0.04), darkPine, 0.55, 0.80, lz);
  }
  for (let r = 0; r < 5; r++) {
    addMesh(g, new THREE.CylinderGeometry(0.016, 0.016, 0.38, 8), pine, 0.55, 0.24 + r * 0.30, 0.65, Math.PI / 2);
  }

  return g;
}

/**
 * Ornate Japanese Butsudan family altar with lacquered cabinet, gold-leaf interior,
 * open doors, tiny brass incense bowl, and candle holders.
 * Local frame: back at -Z, open front faces +Z.
 */
export function buildSculptedButsudanAltar(): THREE.Group {
  const g = new THREE.Group();
  const lacquer = glossy(0x281812, 0.2, 0.82);
  const gold = std(0xe2b846, 0.26, 0.82);
  const candleWax = std(0xfaf4e4, 0.75);

  // Lower drawer pedestal
  addMesh(g, new THREE.BoxGeometry(0.84, 0.58, 0.46), lacquer, 0, 0.29, 0);
  addMesh(g, new THREE.BoxGeometry(0.74, 0.14, 0.02), lacquer, 0, 0.44, 0.235);
  addMesh(g, new THREE.BoxGeometry(0.12, 0.024, 0.018), gold, 0, 0.44, 0.25);

  // Upper recessed sanctuary housing + tiered pagoda crown
  addMesh(g, new THREE.BoxGeometry(0.80, 1.06, 0.42), lacquer, 0, 1.11, -0.01);
  addMesh(g, new THREE.BoxGeometry(0.68, 0.90, 0.04), gold, 0, 1.11, 0.16);
  addMesh(g, new THREE.BoxGeometry(0.92, 0.09, 0.50), lacquer, 0, 1.66, 0);

  // Open side doors revealing gold interior
  for (const side of [-1, 1]) {
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.94, 0.03), lacquer);
    door.position.set(side * 0.52, 1.11, 0.28);
    door.rotation.y = side * -0.55;
    g.add(door);
  }

  // Brass incense burner, bell, and pair of tiny altar candles
  addMesh(g, new THREE.CylinderGeometry(0.048, 0.036, 0.05, 12), gold, 0, 0.61, 0.16);
  addMesh(g, new THREE.BoxGeometry(0.09, 0.22, 0.04), lacquer, 0, 0.92, 0.19);
  for (const cx of [-0.22, 0.22]) {
    addMesh(g, new THREE.CylinderGeometry(0.016, 0.024, 0.07, 10), gold, cx, 0.62, 0.16);
    addMesh(g, new THREE.CylinderGeometry(0.01, 0.01, 0.08, 8), candleWax, cx, 0.69, 0.16);
  }

  return g;
}

/**
 * Gian's retro Showa home karaoke deck with twin floor speakers, glowing VU meters, & mic stand!
 * Local frame: back at -Z, speakers & faceplate face +Z.
 */
export function buildSculptedKaraokeRig(): THREE.Group {
  const g = new THREE.Group();
  const walnut = std(0x523421, 0.55);
  const darkMetal = std(0x22252a, 0.4, 0.65);
  const chrome = std(0xd8dfe6, 0.18, 0.85);
  const vuGlow = new THREE.MeshStandardMaterial({
    color: 0x52e08a,
    emissive: 0x2ec46a,
    emissiveIntensity: 0.7,
    roughness: 0.3,
  });

  // Center amp & cassette stack
  addMesh(g, new THREE.BoxGeometry(0.46, 0.72, 0.36), darkMetal, 0, 0.36, 0);
  addMesh(g, new THREE.BoxGeometry(0.38, 0.11, 0.02), vuGlow, 0, 0.58, 0.182);
  addMesh(g, new THREE.BoxGeometry(0.24, 0.14, 0.02), std(0x16181c, 0.3), -0.06, 0.38, 0.182);
  for (const kx of [0.12, 0.18]) {
    addMesh(g, new THREE.CylinderGeometry(0.022, 0.022, 0.024, 12), chrome, kx, 0.38, 0.19, Math.PI / 2);
  }

  // Twin wooden speaker towers flanking the deck
  for (const sx of [-0.42, 0.42]) {
    addMesh(g, new THREE.BoxGeometry(0.32, 0.76, 0.32), walnut, sx, 0.38, 0);
    addMesh(g, new THREE.CylinderGeometry(0.11, 0.085, 0.026, 16), darkMetal, sx, 0.24, 0.16, Math.PI / 2);
    addMesh(g, new THREE.CylinderGeometry(0.065, 0.05, 0.024, 14), darkMetal, sx, 0.54, 0.16, Math.PI / 2);
  }

  // Chrome upright microphone stand beside rig
  addMesh(g, new THREE.CylinderGeometry(0.12, 0.13, 0.025, 14), darkMetal, 0.36, 0.012, 0.36);
  addMesh(g, new THREE.CylinderGeometry(0.012, 0.012, 1.18, 8), chrome, 0.36, 0.60, 0.36);
  addMesh(g, new THREE.CylinderGeometry(0.014, 0.012, 0.14, 8), darkMetal, 0.36, 1.21, 0.40, 1.2);
  addMesh(g, new THREE.SphereGeometry(0.028, 10, 10), chrome, 0.36, 1.24, 0.47);

  return g;
}

/**
 * Jaiko's manga artist desk with tilted drafting board, ink bottles, manuscript pages, lamp, chair & easel.
 * Local frame: back at -Z, front faces +Z.
 */
export function buildMangaArtistDesk(): THREE.Group {
  const g = new THREE.Group();
  const wood = std(0xc8955c, 0.58);
  const darkWood = std(0x8a5e35, 0.62);
  const paper = std(0xfcfaf2, 0.88);
  const accent = std(0xe86e82, 0.65);

  // Desk frame + drawers
  const top = makeBeveledBox(1.16, 0.045, 0.64, 0.02, 0.008, wood);
  top.position.y = 0.74;
  g.add(top);
  for (const [lx, lz] of [[-0.52, -0.26], [0.52, -0.26], [-0.52, 0.26], [0.52, 0.26]]) {
    addMesh(g, new THREE.CylinderGeometry(0.024, 0.02, 0.72, 8), darkWood, lx, 0.36, lz);
  }
  addMesh(g, new THREE.BoxGeometry(0.36, 0.44, 0.52), darkWood, 0.34, 0.48, 0);

  // Tilted manga drafting board + stacked manuscript sheets + black ink bottle
  addMesh(g, new THREE.BoxGeometry(0.56, 0.024, 0.42), wood, -0.14, 0.81, 0.02, 0.22);
  addMesh(g, new THREE.BoxGeometry(0.46, 0.01, 0.34), paper, -0.14, 0.826, 0.02, 0.22);
  addMesh(g, new THREE.CylinderGeometry(0.022, 0.025, 0.05, 10), std(0x1f2228, 0.3), 0.26, 0.79, -0.10);
  addMesh(g, new THREE.BoxGeometry(0.24, 0.035, 0.30), paper, 0.36, 0.78, 0.08, 0, -0.12);

  // Swing-arm drawing lamp
  addMesh(g, new THREE.CylinderGeometry(0.06, 0.065, 0.02, 12), accent, -0.44, 0.77, -0.20);
  g.add(makeTube([[-0.44, 0.78, -0.20], [-0.46, 1.05, -0.22], [-0.28, 1.12, -0.06]], 0.009, std(0x525860, 0.35, 0.7)));
  addMesh(g, new THREE.ConeGeometry(0.08, 0.10, 12), accent, -0.26, 1.08, -0.04, 0.3);

  // Chair tucked in front (+Z)
  const ch = new THREE.Group();
  ch.position.set(-0.14, 0, 0.48);
  addMesh(ch, new THREE.BoxGeometry(0.38, 0.045, 0.38), accent, 0, 0.44, 0);
  for (const [lx, lz] of [[-0.15, -0.15], [0.15, -0.15], [-0.15, 0.15], [0.15, 0.15]]) {
    addMesh(ch, new THREE.CylinderGeometry(0.016, 0.014, 0.42, 8), darkWood, lx, 0.21, lz);
  }
  addMesh(ch, new THREE.BoxGeometry(0.36, 0.24, 0.03), accent, 0, 0.70, 0.17);
  g.add(ch);

  return g;
}

/**
 * Plump Japanese double or single futon set on tatami (layered shikibuton, kakebuton quilt & pillow).
 */
export function buildSculptedFutonSet(opts: {
  width?: number;
  length?: number;
  quiltHex?: number;
} = {}): THREE.Group {
  const g = new THREE.Group();
  const w = opts.width ?? 1.05;
  const l = opts.length ?? 1.92;
  const base = makeBeveledBox(w, 0.11, l, 0.08, 0.035, std(0xf7f2e8, 0.9));
  base.position.y = 0.055;
  g.add(base);
  const quilt = makeBeveledBox(w + 0.04, 0.10, l * 0.72, 0.08, 0.038, std(opts.quiltHex ?? 0x6b8fb5, 0.88));
  quilt.position.set(0, 0.14, l * 0.14);
  g.add(quilt);
  const pillow = makeBeveledBox(w * 0.46, 0.11, 0.28, 0.06, 0.032, std(0xfaf6ed, 0.9));
  pillow.position.set(0, 0.16, -l * 0.35);
  g.add(pillow);
  return g;
}

/**
 * Showa shopfront counter with wooden slat paneling, glass candy vitrine, & laminated top.
 * Local frame: customer side at +Z, cashier side at -Z.
 */
export function buildSculptedStoreCounter(width = 2.0, depth = 0.68): THREE.Group {
  const g = new THREE.Group();
  const wood = std(0xb57c46, 0.58);
  const slatWood = std(0x9a6536, 0.64);
  const topMat = glossy(0xd8b27c, 0.35, 0.3);
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xe6f6ff,
    transparent: true,
    opacity: 0.25,
    roughness: 0.08,
    clearcoat: 1.0,
    depthWrite: false,
  });

  addMesh(g, new THREE.BoxGeometry(width, 0.84, depth - 0.04), wood, 0, 0.42, 0);
  const top = makeBeveledBox(width + 0.08, 0.048, depth + 0.06, 0.02, 0.008, topMat);
  top.position.y = 0.86;
  g.add(top);

  // Vertical wood slats on customer-facing front (+Z)
  const slatCount = Math.floor(width / 0.14);
  for (let i = 0; i < slatCount; i++) {
    const sx = -width * 0.5 + 0.07 + i * (width / slatCount);
    addMesh(g, new THREE.BoxGeometry(0.04, 0.72, 0.02), slatWood, sx, 0.42, depth * 0.5 - 0.01);
  }

  // Glass candy & snack display vitrine on left half of countertop
  const vitW = width * 0.42;
  const vx = -width * 0.24;
  addMesh(g, new THREE.BoxGeometry(vitW, 0.02, 0.34), wood, vx, 0.89, 0.08);
  addMesh(g, new THREE.BoxGeometry(vitW, 0.28, 0.32), glassMat, vx, 1.04, 0.08);
  // Colorful glass candy jars inside vitrine
  const jarCols = [0xe85a70, 0xf5c842, 0x62b878, 0x5aa0e0];
  for (let j = 0; j < 4; j++) {
    addMesh(g, new THREE.CylinderGeometry(0.045, 0.048, 0.14, 10), glossy(jarCols[j], 0.2, 0.75), vx - vitW * 0.34 + j * (vitW * 0.22), 0.97, 0.08);
  }

  return g;
}

// ============================================================================
// ANIME-REFERENCE LIVING ROOM SOFAS (SHIZUKA CREAM L-SOFA & GIAN OLIVE SOFA)
// ============================================================================

/**
 * Plush cream L-shaped parlor sofa with pastel throw pillows, low honey-oak coffee table,
 * tea set, and woven area rug — matching Shizuka's 1F Living/Music Room reference!
 * Local frame: main backrest against -Z, seat & coffee table face +Z.
 * Compact footprint: ~1.64m wide (X) x 1.24m deep (Z, including chaise & coffee table).
 */
export function buildCreamLShapedSofa(includeCoffeeTable = true): THREE.Group {
  const g = new THREE.Group();
  const creamFabric = std(0xfaf4e6, 0.86);
  const cushionCream = std(0xfffaf0, 0.88);
  const woodLeg = std(0x8a5e36, 0.56);
  const oakTable = std(0xc48e54, 0.5);
  const pinkPillow = std(0xf4b2c8, 0.86);
  const mintPillow = std(0xb4dfc8, 0.86);
  const rugMat = std(0xeee2cc, 0.94);

  // Soft woven living-room area rug beneath seating zone
  addMesh(g, new THREE.BoxGeometry(1.78, 0.012, 1.66), rugMat, 0, 0.006, 0.36);

  // Main sofa base (width 1.62m along X, depth 0.68m along Z, centered at z = -0.02)
  const mainBase = makeBeveledBox(1.62, 0.24, 0.68, 0.04, 0.016, creamFabric);
  mainBase.position.set(0, 0.20, -0.02);
  g.add(mainBase);

  // L-shaped chaise return extending forward (+Z) on the right side (+X)
  const chaiseBase = makeBeveledBox(0.56, 0.24, 0.56, 0.04, 0.016, creamFabric);
  chaiseBase.position.set(0.53, 0.20, 0.58);
  g.add(chaiseBase);

  // Tapered wooden feet
  for (const [lx, lz] of [[-0.72, -0.28], [0.72, -0.28], [-0.72, 0.24], [0.28, 0.78], [0.74, 0.78]]) {
    addMesh(g, new THREE.CylinderGeometry(0.024, 0.016, 0.09, 8), woodLeg, lx, 0.045, lz);
  }

  // Plump seat cushions (3 along main + 1 chaise pad)
  for (let i = 0; i < 3; i++) {
    const cx = -0.49 + i * 0.49;
    const seat = makeBeveledBox(0.47, 0.13, 0.56, 0.05, 0.022, cushionCream);
    seat.position.set(cx, 0.36, 0.02);
    g.add(seat);
  }
  const chaiseSeat = makeBeveledBox(0.50, 0.13, 0.54, 0.05, 0.022, cushionCream);
  chaiseSeat.position.set(0.53, 0.36, 0.57);
  g.add(chaiseSeat);

  // Backrest frame at -Z + plush angled back pillows
  const backFrame = makeBeveledBox(1.62, 0.56, 0.16, 0.04, 0.018, creamFabric);
  backFrame.position.set(0, 0.52, -0.28);
  g.add(backFrame);
  for (let i = 0; i < 3; i++) {
    const cx = -0.48 + i * 0.48;
    const bp = makeBeveledBox(0.45, 0.36, 0.14, 0.05, 0.025, cushionCream);
    bp.position.set(cx, 0.58, -0.17);
    bp.rotation.x = -0.15;
    g.add(bp);
  }

  // Left & right rounded armrests
  for (const ax of [-0.76, 0.76]) {
    const arm = makeBeveledBox(0.14, 0.36, 0.66, 0.05, 0.02, creamFabric);
    arm.position.set(ax, 0.44, -0.01);
    g.add(arm);
  }

  // Decorative pastel throw cushions
  const tp1 = makeBeveledBox(0.24, 0.24, 0.10, 0.05, 0.025, pinkPillow);
  tp1.position.set(-0.56, 0.51, -0.02);
  tp1.rotation.set(-0.22, 0.38, 0.14);
  g.add(tp1);
  const tp2 = makeBeveledBox(0.22, 0.22, 0.09, 0.05, 0.022, mintPillow);
  tp2.position.set(0.56, 0.50, -0.01);
  tp2.rotation.set(-0.18, -0.35, -0.1);
  g.add(tp2);

  // Low honey-oak coffee table nestled cleanly in front of the left 2 seats (+Z)
  if (includeCoffeeTable) {
    const tbl = new THREE.Group();
    tbl.position.set(-0.24, 0, 0.74);
    const tTop = makeBeveledBox(0.76, 0.04, 0.44, 0.03, 0.008, oakTable);
    tTop.position.y = 0.36;
    tbl.add(tTop);
    for (const [lx, lz] of [[-0.31, -0.16], [0.31, -0.16], [-0.31, 0.16], [0.31, 0.16]]) {
      addMesh(tbl, new THREE.CylinderGeometry(0.02, 0.015, 0.34, 8), woodLeg, lx, 0.17, lz);
    }
    // Ceramic teapot & 2 teacups on tray
    const tray = makeBeveledBox(0.30, 0.014, 0.20, 0.015, 0.004, woodLeg);
    tray.position.set(0.04, 0.39, 0);
    tbl.add(tray);
    addMesh(tbl, new THREE.SphereGeometry(0.045, 10, 10), glossy(0xfffaf2, 0.16, 0.8), -0.02, 0.43, 0);
    addMesh(tbl, new THREE.CylinderGeometry(0.02, 0.016, 0.038, 10), glossy(0xf7c2d4, 0.18, 0.75), 0.09, 0.415, -0.04);
    addMesh(tbl, new THREE.CylinderGeometry(0.02, 0.016, 0.038, 10), glossy(0xb8e0cc, 0.18, 0.75), 0.10, 0.415, 0.045);
    g.add(tbl);
  }

  return g;
}

/**
 * Classic Doraemon olive-green upholstered 2-seater sofa with warm oak arms/legs and low coffee table
 * — matching Gian's 1F Living Room reference!
 * Local frame: backrest at -Z, front faces +Z. Footprint ~ 1.44m wide x 0.70m deep (sofa only).
 */
export function buildOliveGreenSofa(includeCoffeeTable = false): THREE.Group {
  const g = new THREE.Group();
  const oliveFabric = std(0x6e854d, 0.86);
  const oliveLight = std(0x7e965a, 0.88);
  const oakWood = std(0x9a6b3d, 0.56);
  const creamPillow = std(0xf7ecd4, 0.88);

  // Sofa frame & tapered oak legs
  const base = makeBeveledBox(1.42, 0.20, 0.66, 0.03, 0.014, oliveFabric);
  base.position.set(0, 0.22, 0);
  g.add(base);
  for (const [lx, lz] of [[-0.64, -0.26], [0.64, -0.26], [-0.64, 0.26], [0.64, 0.26]]) {
    addMesh(g, new THREE.CylinderGeometry(0.024, 0.016, 0.13, 8), oakWood, lx, 0.065, lz);
  }

  // Twin tufted seat cushions
  for (const sx of [-0.32, 0.32]) {
    const seat = makeBeveledBox(0.60, 0.13, 0.56, 0.045, 0.022, oliveLight);
    seat.position.set(sx, 0.37, 0.03);
    g.add(seat);
    const back = makeBeveledBox(0.58, 0.40, 0.14, 0.05, 0.024, oliveLight);
    back.position.set(sx, 0.60, -0.20);
    back.rotation.x = -0.14;
    g.add(back);
  }
  // Solid rear upholstery backing at -Z
  addMesh(g, new THREE.BoxGeometry(1.38, 0.54, 0.10), oliveFabric, 0, 0.54, -0.28);

  // Rounded upholstered + oak-capped armrests
  for (const ax of [-0.67, 0.67]) {
    const arm = makeBeveledBox(0.12, 0.36, 0.64, 0.04, 0.018, oliveFabric);
    arm.position.set(ax, 0.44, 0);
    g.add(arm);
    const cap = makeBeveledBox(0.11, 0.035, 0.60, 0.02, 0.008, oakWood);
    cap.position.set(ax, 0.63, 0);
    g.add(cap);
  }

  // Cozy cream throw pillow
  const pil = makeBeveledBox(0.24, 0.24, 0.09, 0.045, 0.022, creamPillow);
  pil.position.set(-0.46, 0.53, -0.02);
  pil.rotation.set(-0.18, 0.32, 0.12);
  g.add(pil);

  if (includeCoffeeTable) {
    const tbl = new THREE.Group();
    tbl.position.set(0, 0, 0.72);
    const top = makeBeveledBox(0.84, 0.04, 0.44, 0.03, 0.008, oakWood);
    top.position.y = 0.36;
    tbl.add(top);
    for (const [lx, lz] of [[-0.34, -0.16], [0.34, -0.16], [-0.34, 0.16], [0.34, 0.16]]) {
      addMesh(tbl, new THREE.CylinderGeometry(0.02, 0.015, 0.34, 8), oakWood, lx, 0.17, lz);
    }
    g.add(tbl);
  }

  return g;
}
