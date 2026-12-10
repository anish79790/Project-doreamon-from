import * as THREE from 'three';
import { QualityTier } from '../../config/gameConfig';

export interface MansionTextureSet {
  ashlarWall: THREE.CanvasTexture | null;
  ashlarWallBump: THREE.CanvasTexture | null;
  slateRoof: THREE.CanvasTexture | null;
  slateRoofBump: THREE.CanvasTexture | null;
  marbleFloor: THREE.CanvasTexture | null;
  parquetFloor: THREE.CanvasTexture | null;
  walnutWood: THREE.CanvasTexture | null;
  garageConcrete: THREE.CanvasTexture | null;
  cellarBrick: THREE.CanvasTexture | null;
  velvetRed: THREE.CanvasTexture | null;
  tatamiFloor: THREE.CanvasTexture | null;
  bathTile: THREE.CanvasTexture | null;
  courtyardPaver: THREE.CanvasTexture | null;
  dispose: () => void;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  return [c, ctx];
}

function finalizeTex(
  c: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  srgb = true
): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

export function createMansionTextures(quality: QualityTier): MansionTextureSet {
  const texList: THREE.CanvasTexture[] = [];
  const res = quality === 'high' ? 512 : quality === 'medium' ? 256 : 0;

  if (res === 0) {
    return {
      ashlarWall: null,
      ashlarWallBump: null,
      slateRoof: null,
      slateRoofBump: null,
      marbleFloor: null,
      parquetFloor: null,
      walnutWood: null,
      garageConcrete: null,
      cellarBrick: null,
      velvetRed: null,
      tatamiFloor: null,
      bathTile: null,
      courtyardPaver: null,
      dispose: () => {},
    };
  }

  // 1. Warm Cream Stucco / Fine Ashlar Masonry (#f3e4c8 matching Blueprint Walls - Cream)
  let ashlarWall: THREE.CanvasTexture | null = null;
  let ashlarWallBump: THREE.CanvasTexture | null = null;
  const ashPair = makeCanvas(res);
  if (ashPair) {
    const [c, ctx] = ashPair;
    ctx.fillStyle = '#f3e4c8';
    ctx.fillRect(0, 0, res, res);
    const rows = 5;
    const rowH = res / rows;
    for (let r = 0; r < rows; r++) {
      const y = r * rowH;
      ctx.fillStyle = r % 2 === 0 ? 'rgba(255,252,244,0.14)' : 'rgba(222,198,164,0.10)';
      ctx.fillRect(0, y + 1, res, rowH - 2);
      ctx.strokeStyle = 'rgba(176, 152, 118, 0.16)';
      ctx.lineWidth = Math.max(1, res / 180);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(res, y);
      ctx.stroke();
      const offset = (r % 2) * (res * 0.25);
      for (let x = offset; x < res; x += res * 0.5) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + rowH);
        ctx.stroke();
      }
    }
    // Delicate anime plaster stipple
    let s = 421;
    for (let i = 0; i < res * 3; i++) {
      s = (s * 1664525 + 1013904223) >>> 0;
      const px = s % res;
      const py = (s >>> 9) % res;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,250,0.08)' : 'rgba(190,164,132,0.06)';
      ctx.fillRect(px, py, 2, 2);
    }
    ashlarWall = finalizeTex(c, 3, 2, true);
    texList.push(ashlarWall);

    const bumpPair = makeCanvas(res);
    if (bumpPair) {
      const [bc, bctx] = bumpPair;
      bctx.fillStyle = '#c8c8c8';
      bctx.fillRect(0, 0, res, res);
      bctx.strokeStyle = '#888888';
      bctx.lineWidth = Math.max(1.5, res / 160);
      for (let r = 0; r < rows; r++) {
        const y = r * rowH;
        bctx.beginPath();
        bctx.moveTo(0, y);
        bctx.lineTo(res, y);
        bctx.stroke();
      }
      ashlarWallBump = finalizeTex(bc, 3, 2, false);
      texList.push(ashlarWallBump);
    }
  }

  // 2. Glazed Purple Japanese Kawara Roof Tiles (Blueprint Signature Roof - Purple #6d5299)
  let slateRoof: THREE.CanvasTexture | null = null;
  let slateRoofBump: THREE.CanvasTexture | null = null;
  const slatePair = makeCanvas(res);
  if (slatePair) {
    const [c, ctx] = slatePair;
    ctx.fillStyle = '#684e94';
    ctx.fillRect(0, 0, res, res);
    const cols = 10;
    const rows = 9;
    const cw = res / cols;
    const rh = res / rows;
    for (let r = 0; r < rows; r++) {
      const ry = r * rh;
      for (let col = 0; col < cols; col++) {
        const cx = col * cw;
        const shade = ((r * 7 + col * 11) % 5) - 2;
        const g = ctx.createLinearGradient(cx, ry, cx + cw, ry);
        g.addColorStop(0.0, `rgb(${78 + shade * 4}, ${56 + shade * 4}, ${116 + shade * 4})`);
        g.addColorStop(0.32, `rgb(${120 + shade * 5}, ${92 + shade * 5}, ${166 + shade * 5})`);
        g.addColorStop(0.62, `rgb(${102 + shade * 4}, ${76 + shade * 4}, ${146 + shade * 4})`);
        g.addColorStop(1.0, `rgb(${68 + shade * 4}, ${48 + shade * 4}, ${104 + shade * 4})`);
        ctx.fillStyle = g;
        ctx.fillRect(cx, ry, cw, rh - 1.5);
        // Subtle glossy glazed highlight arc on each kawara wave
        ctx.fillStyle = 'rgba(218, 200, 252, 0.16)';
        ctx.fillRect(cx + cw * 0.24, ry + 2, cw * 0.16, rh - 5);
      }
      // Crisp horizontal course overlap shadow
      ctx.fillStyle = 'rgba(38, 24, 64, 0.58)';
      ctx.fillRect(0, ry + rh - Math.max(2, res / 85), res, Math.max(2, res / 85));
    }
    slateRoof = finalizeTex(c, 6, 4, true);
    texList.push(slateRoof);

    const bPair = makeCanvas(res);
    if (bPair) {
      const [bc, bctx] = bPair;
      bctx.fillStyle = '#8c8c8c';
      bctx.fillRect(0, 0, res, res);
      for (let col = 0; col < cols; col++) {
        const cx = col * cw;
        const bg = bctx.createLinearGradient(cx, 0, cx + cw, 0);
        bg.addColorStop(0, '#4e4e4e');
        bg.addColorStop(0.45, '#dadada');
        bg.addColorStop(1, '#525252');
        bctx.fillStyle = bg;
        bctx.fillRect(cx, 0, cw, res);
      }
      bctx.fillStyle = '#303030';
      for (let r = 0; r < rows; r++) {
        bctx.fillRect(0, (r + 1) * rh - 3, res, 3);
      }
      slateRoofBump = finalizeTex(bc, 6, 4, false);
      texList.push(slateRoofBump);
    }
  }

  // 3. Cream & Champagne Marble Foyer Tile (Blueprint Tiles - Light Beige)
  let marbleFloor: THREE.CanvasTexture | null = null;
  const marPair = makeCanvas(res);
  if (marPair) {
    const [c, ctx] = marPair;
    ctx.fillStyle = '#f2ebde';
    ctx.fillRect(0, 0, res, res);
    const half = res / 2;
    for (let y = 0; y < 2; y++) {
      for (let x = 0; x < 2; x++) {
        ctx.fillStyle = (x + y) % 2 === 0 ? '#f6f0e4' : '#ebe1cf';
        ctx.fillRect(x * half + 2, y * half + 2, half - 4, half - 4);
      }
    }
    ctx.strokeStyle = 'rgba(176, 152, 114, 0.25)';
    ctx.lineWidth = Math.max(1.5, res / 135);
    ctx.beginPath();
    ctx.moveTo(0, res * 0.22);
    ctx.bezierCurveTo(res * 0.3, res * 0.4, res * 0.7, res * 0.12, res, res * 0.55);
    ctx.moveTo(0, res * 0.76);
    ctx.bezierCurveTo(res * 0.4, res * 0.58, res * 0.65, res * 0.88, res, res * 0.68);
    ctx.stroke();
    marbleFloor = finalizeTex(c, 4, 4, true);
    texList.push(marbleFloor);
  }

  // 4. Sunlit Golden Honey-Teak Mansion Parquet Wood (matching Panels E!)
  let parquetFloor: THREE.CanvasTexture | null = null;
  const pqPair = makeCanvas(res);
  if (pqPair) {
    const [c, ctx] = pqPair;
    ctx.fillStyle = '#bf8952';
    ctx.fillRect(0, 0, res, res);
    const strips = 8;
    const sw = res / strips;
    for (let i = 0; i < strips; i++) {
      const tone = ((i * 3) % 4) * 5 - 7;
      ctx.fillStyle = `rgb(${194 + tone}, ${141 + tone}, ${86 + tone})`;
      ctx.fillRect(i * sw, 0, sw - 1.5, res);
      ctx.fillStyle = 'rgba(128, 84, 44, 0.26)';
      ctx.fillRect((i + 1) * sw - 1.5, 0, 1.5, res);
    }
    ctx.strokeStyle = 'rgba(116, 74, 38, 0.22)';
    ctx.lineWidth = 1.5;
    for (let y = 0; y < res; y += res / 4) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(res, y);
      ctx.stroke();
    }
    parquetFloor = finalizeTex(c, 4, 4, true);
    texList.push(parquetFloor);
  }

  // 5. Warm Rich Oak / Walnut Architectural Wood Paneling & Cabinetry
  let walnutWood: THREE.CanvasTexture | null = null;
  const walPair = makeCanvas(res);
  if (walPair) {
    const [c, ctx] = walPair;
    ctx.fillStyle = '#754b2c';
    ctx.fillRect(0, 0, res, res);
    for (let x = 0; x < res; x += res / 6) {
      ctx.fillStyle = 'rgba(54, 32, 16, 0.24)';
      ctx.fillRect(x, 0, 2, res);
    }
    ctx.strokeStyle = 'rgba(176, 128, 82, 0.26)';
    ctx.lineWidth = 2;
    ctx.strokeRect(res * 0.08, res * 0.08, res * 0.84, res * 0.84);
    walnutWood = finalizeTex(c, 2, 1, true);
    texList.push(walnutWood);
  }

  // 6. Clean Tiled Garage Floor Concrete
  let garageConcrete: THREE.CanvasTexture | null = null;
  const garPair = makeCanvas(res);
  if (garPair) {
    const [c, ctx] = garPair;
    ctx.fillStyle = '#bcc2c9';
    ctx.fillRect(0, 0, res, res);
    ctx.strokeStyle = 'rgba(110, 118, 128, 0.34)';
    ctx.lineWidth = 2;
    ctx.strokeRect(2, 2, res - 4, res - 4);
    ctx.beginPath();
    ctx.moveTo(res * 0.5, 0);
    ctx.lineTo(res * 0.5, res);
    ctx.moveTo(0, res * 0.5);
    ctx.lineTo(res, res * 0.5);
    ctx.stroke();
    garageConcrete = finalizeTex(c, 3, 3, true);
    texList.push(garageConcrete);
  }

  // 7. Basement Wine Cellar / Underground Storage Stone & Plaster
  let cellarBrick: THREE.CanvasTexture | null = null;
  const celPair = makeCanvas(res);
  if (celPair) {
    const [c, ctx] = celPair;
    ctx.fillStyle = '#8b8379';
    ctx.fillRect(0, 0, res, res);
    const rows = 6;
    const rh = res / rows;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (res / 6);
      for (let x = -off; x < res; x += res / 3) {
        const v = ((r * 5 + Math.floor(x)) % 3) * 7;
        ctx.fillStyle = `rgb(${128 + v}, ${120 + v}, ${110 + v})`;
        ctx.fillRect(x + 2, r * rh + 2, res / 3 - 4, rh - 4);
      }
    }
    cellarBrick = finalizeTex(c, 4, 2, true);
    texList.push(cellarBrick);
  }

  // 8. Crimson Velvet Carpet (Trophy Gallery & Home Theatre)
  let velvetRed: THREE.CanvasTexture | null = null;
  const velPair = makeCanvas(res);
  if (velPair) {
    const [c, ctx] = velPair;
    ctx.fillStyle = '#7e2030';
    ctx.fillRect(0, 0, res, res);
    ctx.fillStyle = 'rgba(255, 210, 175, 0.08)';
    for (let y = 0; y < res; y += 8) {
      ctx.fillRect(0, y, res, 3);
    }
    velvetRed = finalizeTex(c, 2, 2, true);
    texList.push(velvetRed);
  }

  // 9. Woven Japanese Tatami Mat (Tea Corner / Guest Trim)
  let tatamiFloor: THREE.CanvasTexture | null = null;
  const tatPair = makeCanvas(res);
  if (tatPair) {
    const [c, ctx] = tatPair;
    ctx.fillStyle = '#b9c682';
    ctx.fillRect(0, 0, res, res);
    for (let y = 0; y < res; y += 4) {
      ctx.fillStyle = y % 8 === 0 ? 'rgba(255,252,220,0.12)' : 'rgba(122,138,76,0.12)';
      ctx.fillRect(0, y, res, 2);
    }
    ctx.strokeStyle = '#3b4a2b';
    ctx.lineWidth = Math.max(4, res / 42);
    ctx.strokeRect(0, 0, res, res);
    tatamiFloor = finalizeTex(c, 2, 2, true);
    texList.push(tatamiFloor);
  }

  // 10. Sky-Blue Luxury Bathroom / Washroom Mosaic Tile
  let bathTile: THREE.CanvasTexture | null = null;
  const bathPair = makeCanvas(res);
  if (bathPair) {
    const [c, ctx] = bathPair;
    ctx.fillStyle = '#d4eaf7';
    ctx.fillRect(0, 0, res, res);
    const n = 4;
    const step = res / n;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        ctx.fillStyle = (x + y) % 2 === 0 ? '#def0fb' : '#c6e2f2';
        ctx.fillRect(x * step + 2, y * step + 2, step - 4, step - 4);
      }
    }
    bathTile = finalizeTex(c, 3, 3, true);
    texList.push(bathTile);
  }

  // 11. Flagstone Courtyard Garden Pavers
  let courtyardPaver: THREE.CanvasTexture | null = null;
  const pavPair = makeCanvas(res);
  if (pavPair) {
    const [c, ctx] = pavPair;
    ctx.fillStyle = '#d6cebe';
    ctx.fillRect(0, 0, res, res);
    const n = 4;
    const step = res / n;
    for (let y = 0; y < n; y++) {
      const off = (y % 2) * (step * 0.5);
      for (let x = -1; x <= n; x++) {
        const shade = ((x * 3 + y * 5) & 3) * 5;
        ctx.fillStyle = `rgb(${212 + shade}, ${202 + shade}, ${184 + shade})`;
        ctx.fillRect(x * step + off + 2, y * step + 2, step - 4, step - 4);
      }
    }
    courtyardPaver = finalizeTex(c, 4, 3, true);
    texList.push(courtyardPaver);
  }

  return {
    ashlarWall,
    ashlarWallBump,
    slateRoof,
    slateRoofBump,
    marbleFloor,
    parquetFloor,
    walnutWood,
    garageConcrete,
    cellarBrick,
    velvetRed,
    tatamiFloor,
    bathTile,
    courtyardPaver,
    dispose: () => {
      for (const t of texList) t.dispose();
    },
  };
}
