import * as THREE from 'three';
import type { QualityPreset } from '../main';

export interface CornerStoreTextureSet {
  woodClapboard: THREE.CanvasTexture | null;
  woodClapboardBump: THREE.CanvasTexture | null;
  stuccoPlaster: THREE.CanvasTexture | null;
  lavenderPlaster: THREE.CanvasTexture | null;
  terracottaEaves: THREE.CanvasTexture | null;
  roofTiles: THREE.CanvasTexture | null;
  roofTilesBump: THREE.CanvasTexture | null;
  stripedAwning: THREE.CanvasTexture | null;
  signboard: THREE.CanvasTexture | null;
  verticalSignboard: THREE.CanvasTexture | null;
  rollingShutter: THREE.CanvasTexture | null;
  rollingShutterBump: THREE.CanvasTexture | null;
  vendingFront: THREE.CanvasTexture | null;
  shelfGoods: THREE.CanvasTexture | null;
  tatamiMat: THREE.CanvasTexture | null;
  woodFloor: THREE.CanvasTexture | null;
  kitchenTile: THREE.CanvasTexture | null;
  blueBathTile: THREE.CanvasTexture | null;
  woodCrate: THREE.CanvasTexture | null;
  beigeExteriorPlaster: THREE.CanvasTexture | null;
  greyGreenKawara: THREE.CanvasTexture | null;
  greenWhiteAwning: THREE.CanvasTexture | null;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function finalizeTex(
  canvas: HTMLCanvasElement,
  opts: {
    srgb?: boolean;
    repeatX?: number;
    repeatY?: number;
    anisotropy?: number;
    clamp?: boolean;
  } = {}
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = opts.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = opts.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  if (opts.repeatX !== undefined || opts.repeatY !== undefined) {
    tex.repeat.set(opts.repeatX ?? 1, opts.repeatY ?? 1);
  }
  if (opts.srgb !== false) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  if (opts.anisotropy && opts.anisotropy > 1) {
    tex.anisotropy = opts.anisotropy;
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Quality-tiered procedural CanvasTexture library for House 3 (The Corner Store).
 * - low: 256px albedo only (no bump)
 * - medium: 512px albedo + bump
 * - high: 512px albedo + bump + anisotropy 8
 */
export function createCornerStoreTextures(quality: QualityPreset = 'medium'): CornerStoreTextureSet {
  const all: THREE.CanvasTexture[] = [];
  const track = (t: THREE.CanvasTexture | null): THREE.CanvasTexture | null => {
    if (t) all.push(t);
    return t;
  };

  const size = quality === 'low' ? 256 : 512;
  const useBump = quality !== 'low';
  const aniso = quality === 'high' ? 8 : 1;

  // 1. Warm sunny honey-cedar clapboard siding (for residential side/rear wing)
  let woodClapboard: THREE.CanvasTexture | null = null;
  let woodClapboardBump: THREE.CanvasTexture | null = null;
  const wc = makeCanvas(size, size);
  if (wc) {
    const ctx = wc.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#c09a6b';
      ctx.fillRect(0, 0, size, size);
      const rows = 10;
      const rowH = size / rows;
      for (let r = 0; r < rows; r++) {
        const y = r * rowH;
        const shade = ((r * 37) % 15) - 7;
        const g = ctx.createLinearGradient(0, y, 0, y + rowH);
        g.addColorStop(0, `rgb(${202 + shade}, ${164 + shade}, ${114 + shade})`);
        g.addColorStop(0.84, `rgb(${182 + shade}, ${145 + shade}, ${98 + shade})`);
        g.addColorStop(1, `rgb(${128 + shade}, ${96 + shade}, ${62 + shade})`);
        ctx.fillStyle = g;
        ctx.fillRect(0, y, size, rowH);
        ctx.strokeStyle = 'rgba(85, 58, 30, 0.12)';
        ctx.lineWidth = 1;
        for (let k = 1; k < 4; k++) {
          ctx.beginPath();
          ctx.moveTo(0, y + (rowH * k) / 4);
          ctx.lineTo(size, y + (rowH * k) / 4 + ((r + k) % 2 ? 1.5 : -1.5));
          ctx.stroke();
        }
      }
      woodClapboard = track(finalizeTex(wc, { srgb: true, repeatX: 2, repeatY: 2, anisotropy: aniso }));
    }
  }
  if (useBump) {
    const wb = makeCanvas(size, size);
    if (wb) {
      const ctx = wb.getContext('2d');
      if (ctx) {
        const rows = 10;
        const rowH = size / rows;
        for (let r = 0; r < rows; r++) {
          const y = r * rowH;
          const g = ctx.createLinearGradient(0, y, 0, y + rowH);
          g.addColorStop(0, '#c8c8c8');
          g.addColorStop(0.88, '#949494');
          g.addColorStop(1, '#303030');
          ctx.fillStyle = g;
          ctx.fillRect(0, y, size, rowH);
        }
        woodClapboardBump = track(finalizeTex(wb, { srgb: false, repeatX: 2, repeatY: 2, anisotropy: aniso }));
      }
    }
  }

  // 2. Bright sunlit cream interior plaster
  let stuccoPlaster: THREE.CanvasTexture | null = null;
  const sc = makeCanvas(size, size);
  if (sc) {
    const ctx = sc.getContext('2d');
    if (ctx) {
      const grad = ctx.createLinearGradient(0, 0, 0, size);
      grad.addColorStop(0, '#fbf6eb');
      grad.addColorStop(0.8, '#f5ede0');
      grad.addColorStop(1, '#ebe2d2');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 36; i++) {
        const x = ((i * 73) % 97) * (size / 97);
        const w = 5 + (i % 7) * 2;
        const h = size * (0.35 + (i % 5) * 0.13);
        ctx.fillStyle = i % 2 === 0 ? 'rgba(180, 165, 138, 0.04)' : 'rgba(255, 255, 250, 0.08)';
        ctx.fillRect(x, (i % 3) * 18, w, h);
      }
      stuccoPlaster = track(finalizeTex(sc, { srgb: true, repeatX: 2, repeatY: 1, anisotropy: aniso }));
    }
  }

  // 2B. Iconic Doraemon Goda Shoten pale lavender-cream commercial parapet plaster (#e6dee8, Image 2!)
  let lavenderPlaster: THREE.CanvasTexture | null = null;
  const lc = makeCanvas(size, size);
  if (lc) {
    const ctx = lc.getContext('2d');
    if (ctx) {
      const grad = ctx.createLinearGradient(0, 0, 0, size);
      grad.addColorStop(0, '#efeaf3');
      grad.addColorStop(0.6, '#e5dde9');
      grad.addColorStop(1, '#d8cfe0');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
      // Soft anime watercolor wash mottling
      for (let i = 0; i < 48; i++) {
        const x = ((i * 67) % 100) * (size / 100);
        const y = ((i * 43) % 100) * (size / 100);
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 255, 255, 0.08)' : 'rgba(154, 136, 174, 0.05)';
        ctx.beginPath();
        ctx.arc(x, y, size * (0.04 + (i % 5) * 0.015), 0, Math.PI * 2);
        ctx.fill();
      }
      lavenderPlaster = track(finalizeTex(lc, { srgb: true, repeatX: 2, repeatY: 1, anisotropy: aniso }));
    }
  }

  // 2C. Terracotta-orange tiled eaves strip (hisashi) above 2F storefront windows (Image 2!)
  let terracottaEaves: THREE.CanvasTexture | null = null;
  const te = makeCanvas(size, size);
  if (te) {
    const ctx = te.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#da7246';
      ctx.fillRect(0, 0, size, size);
      const cols = 14;
      const cw = size / cols;
      for (let c = 0; c < cols; c++) {
        const x = c * cw;
        const g = ctx.createLinearGradient(x, 0, x + cw, 0);
        g.addColorStop(0, '#b8532c');
        g.addColorStop(0.35, '#ea8658');
        g.addColorStop(0.75, '#da7246');
        g.addColorStop(1, '#a94824');
        ctx.fillStyle = g;
        ctx.fillRect(x, 0, cw, size);
      }
      ctx.fillStyle = 'rgba(72, 26, 12, 0.35)';
      ctx.fillRect(0, size - 4, size, 4);
      terracottaEaves = track(finalizeTex(te, { srgb: true, repeatX: 4, repeatY: 1, anisotropy: aniso }));
    }
  }

  // 3. Slate-charcoal Kawara clay roof tiles
  let roofTiles: THREE.CanvasTexture | null = null;
  let roofTilesBump: THREE.CanvasTexture | null = null;
  const rc = makeCanvas(size, size);
  if (rc) {
    const ctx = rc.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#3d4550';
      ctx.fillRect(0, 0, size, size);
      const cols = 10;
      const rows = 10;
      const cw = size / cols;
      const rh = size / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = c * cw;
          const y = r * rh;
          const d = ((r * 13 + c * 7) % 13) - 6;
          const tg = ctx.createLinearGradient(x, y, x + cw, y + rh);
          tg.addColorStop(0, `rgb(${70 + d}, ${78 + d}, ${90 + d})`);
          tg.addColorStop(0.55, `rgb(${55 + d}, ${62 + d}, ${72 + d})`);
          tg.addColorStop(1, `rgb(${38 + d}, ${44 + d}, ${52 + d})`);
          ctx.fillStyle = tg;
          ctx.fillRect(x + 1, y + 1, cw - 2, rh - 2);
        }
        ctx.fillStyle = 'rgba(15, 18, 22, 0.45)';
        ctx.fillRect(0, (r + 1) * rh - 3, size, 3);
      }
      roofTiles = track(finalizeTex(rc, { srgb: true, repeatX: 3, repeatY: 2, anisotropy: aniso }));
    }
  }
  if (useBump) {
    const rb = makeCanvas(size, size);
    if (rb) {
      const ctx = rb.getContext('2d');
      if (ctx) {
        const cols = 10;
        const rows = 10;
        const cw = size / cols;
        const rh = size / rows;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const x = c * cw;
            const y = r * rh;
            const g = ctx.createLinearGradient(x, y, x + cw, y);
            g.addColorStop(0, '#444444');
            g.addColorStop(0.5, '#d8d8d8');
            g.addColorStop(1, '#444444');
            ctx.fillStyle = g;
            ctx.fillRect(x, y, cw, rh - 2);
          }
          ctx.fillStyle = '#202020';
          ctx.fillRect(0, (r + 1) * rh - 3, size, 3);
        }
        roofTilesBump = track(finalizeTex(rb, { srgb: false, repeatX: 3, repeatY: 2, anisotropy: aniso }));
      }
    }
  }

  // 4. Iconic Doraemon Coral-Red & Mint-Green Striped Shop Awning (Image 2 exact match!)
  let stripedAwning: THREE.CanvasTexture | null = null;
  const ac = makeCanvas(size, size);
  if (ac) {
    const ctx = ac.getContext('2d');
    if (ctx) {
      const stripes = 14;
      const sw = size / stripes;
      for (let i = 0; i < stripes; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#e27d6f' : '#85c99d';
        ctx.fillRect(i * sw, 0, sw + 1, size);
        // Subtle crisp anime line between stripes
        ctx.fillStyle = 'rgba(56, 44, 38, 0.22)';
        ctx.fillRect(i * sw, 0, 2, size);
      }
      const g = ctx.createLinearGradient(0, 0, 0, size);
      g.addColorStop(0, 'rgba(255, 252, 244, 0.18)');
      g.addColorStop(0.84, 'rgba(0,0,0,0.03)');
      g.addColorStop(1, 'rgba(40, 28, 22, 0.2)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
      stripedAwning = track(finalizeTex(ac, { srgb: true, repeatX: 1, repeatY: 1, anisotropy: aniso }));
    }
  }

  // 5. Iconic Warm Honey-Ochre Horizontal Signboard ("剛 田 商 店", Image 2 exact match!)
  let signboard: THREE.CanvasTexture | null = null;
  const sgc = makeCanvas(512, 128);
  if (sgc) {
    const ctx = sgc.getContext('2d');
    if (ctx) {
      const bgGrad = ctx.createLinearGradient(0, 0, 0, 128);
      bgGrad.addColorStop(0, '#f3d896');
      bgGrad.addColorStop(1, '#e4c274');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, 512, 128);
      ctx.strokeStyle = '#7e5430';
      ctx.lineWidth = 8;
      ctx.strokeRect(5, 5, 502, 118);
      ctx.strokeStyle = '#a87748';
      ctx.lineWidth = 3;
      ctx.strokeRect(14, 14, 484, 100);

      ctx.fillStyle = '#24344d';
      ctx.font = 'bold 64px "Hiragino Mincho ProN", "Yu Mincho", serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('剛   田   商   店', 256, 68);

      signboard = track(finalizeTex(sgc, { srgb: true, clamp: true, anisotropy: aniso }));
    }
  }

  // 5B. Vertical Hanging Side Signboard ("剛田商店" on corner streetlamp, Image 2 exact match!)
  let verticalSignboard: THREE.CanvasTexture | null = null;
  const vsc = makeCanvas(128, 512);
  if (vsc) {
    const ctx = vsc.getContext('2d');
    if (ctx) {
      const bgGrad = ctx.createLinearGradient(0, 0, 128, 0);
      bgGrad.addColorStop(0, '#f0d28a');
      bgGrad.addColorStop(1, '#dcb766');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, 128, 512);
      ctx.strokeStyle = '#7c522e';
      ctx.lineWidth = 8;
      ctx.strokeRect(5, 5, 118, 502);
      ctx.strokeStyle = '#a87848';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(14, 14, 100, 484);

      ctx.fillStyle = '#24344d';
      ctx.font = 'bold 62px "Hiragino Mincho ProN", "Yu Mincho", serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ['剛', '田', '商', '店'].forEach((ch, idx) => {
        ctx.fillText(ch, 64, 96 + idx * 108);
      });
      verticalSignboard = track(finalizeTex(vsc, { srgb: true, clamp: true, anisotropy: aniso }));
    }
  }

  // 6. Corrugated steel rolling shutter
  let rollingShutter: THREE.CanvasTexture | null = null;
  let rollingShutterBump: THREE.CanvasTexture | null = null;
  const shc = makeCanvas(size, size);
  if (shc) {
    const ctx = shc.getContext('2d');
    if (ctx) {
      const slats = 24;
      const sh = size / slats;
      for (let i = 0; i < slats; i++) {
        const y = i * sh;
        const g = ctx.createLinearGradient(0, y, 0, y + sh);
        g.addColorStop(0, '#c2c8cf');
        g.addColorStop(0.45, '#a4acb5');
        g.addColorStop(0.85, '#7c858f');
        g.addColorStop(1, '#586068');
        ctx.fillStyle = g;
        ctx.fillRect(0, y, size, sh);
      }
      // Faint lower street dust & handle bar hint
      const dust = ctx.createLinearGradient(0, size * 0.72, 0, size);
      dust.addColorStop(0, 'rgba(92, 82, 68, 0)');
      dust.addColorStop(1, 'rgba(92, 82, 68, 0.28)');
      ctx.fillStyle = dust;
      ctx.fillRect(0, size * 0.72, size, size * 0.28);
      rollingShutter = track(finalizeTex(shc, { srgb: true, repeatX: 1, repeatY: 1, anisotropy: aniso }));
    }
  }
  if (useBump) {
    const shb = makeCanvas(size, size);
    if (shb) {
      const ctx = shb.getContext('2d');
      if (ctx) {
        const slats = 24;
        const sh = size / slats;
        for (let i = 0; i < slats; i++) {
          const y = i * sh;
          const g = ctx.createLinearGradient(0, y, 0, y + sh);
          g.addColorStop(0, '#e0e0e0');
          g.addColorStop(0.5, '#999999');
          g.addColorStop(1, '#262626');
          ctx.fillStyle = g;
          ctx.fillRect(0, y, size, sh);
        }
        rollingShutterBump = track(finalizeTex(shb, { srgb: false, repeatX: 1, repeatY: 1, anisotropy: aniso }));
      }
    }
  }

  // 7. Vending machine front display
  let vendingFront: THREE.CanvasTexture | null = null;
  const vc = makeCanvas(256, 512);
  if (vc) {
    const ctx = vc.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#cf3b34';
      ctx.fillRect(0, 0, 256, 512);
      ctx.fillStyle = '#faf5e8';
      ctx.fillRect(14, 18, 228, 240);
      const canCols = ['#e64539', '#3996d8', '#f0bf35', '#4cb057', '#d46ea6', '#3f68b8'];
      for (let row = 0; row < 3; row++) {
        const ry = 36 + row * 74;
        ctx.fillStyle = '#dde3e8';
        ctx.fillRect(20, ry + 50, 216, 10);
        for (let c = 0; c < 6; c++) {
          ctx.fillStyle = canCols[(row * 3 + c) % canCols.length];
          ctx.fillRect(26 + c * 35, ry + 6, 24, 42);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(28 + c * 35, ry + 18, 20, 8);
          ctx.fillStyle = row === 2 ? '#e64539' : '#3180cc';
          ctx.fillRect(26 + c * 35, ry + 52, 24, 6);
        }
      }
      // Coin slot & pickup chute
      ctx.fillStyle = '#2a2d33';
      ctx.fillRect(168, 276, 62, 64);
      ctx.fillStyle = '#d4d8dc';
      ctx.fillRect(182, 290, 14, 24);
      ctx.fillStyle = '#202328';
      ctx.fillRect(26, 372, 204, 86);
      ctx.fillStyle = '#f2ede0';
      ctx.font = 'bold 20px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('COLD · HOT', 92, 315);
      vendingFront = track(finalizeTex(vc, { srgb: true, clamp: true, anisotropy: aniso }));
    }
  }

  // 8. Stocked shop shelf goods with hand-drawn smiley price tags
  let shelfGoods: THREE.CanvasTexture | null = null;
  const sfc = makeCanvas(size, size);
  if (sfc) {
    const ctx = sfc.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#d7cbb5';
      ctx.fillRect(0, 0, size, size);
      const colors = ['#d95642', '#4a8ec7', '#e5b842', '#5ea658', '#d9843b', '#9365b8'];
      const shelves = 4;
      const sh = size / shelves;
      for (let s = 0; s < shelves; s++) {
        const y = s * sh;
        ctx.fillStyle = '#5c4028';
        ctx.fillRect(0, y + sh - 12, size, 12);
        // Products
        for (let p = 0; p < 8; p++) {
          const pw = size / 8 - 8;
          const ph = sh * (0.48 + ((s + p) % 3) * 0.12);
          ctx.fillStyle = colors[(s * 5 + p) % colors.length];
          ctx.fillRect(p * (size / 8) + 4, y + sh - 12 - ph, pw, ph);
          ctx.fillStyle = 'rgba(255,255,255,0.75)';
          ctx.fillRect(p * (size / 8) + 8, y + sh - 12 - ph * 0.65, pw - 8, ph * 0.22);
          // Yellow price tag with tiny hand-drawn smile!
          const tx = p * (size / 8) + 8;
          const ty = y + sh - 11;
          ctx.fillStyle = '#ffe56b';
          ctx.fillRect(tx, ty, 24, 10);
          ctx.fillStyle = '#2b1e10';
          ctx.fillRect(tx + 4, ty + 2, 2, 2);
          ctx.fillRect(tx + 10, ty + 2, 2, 2);
          ctx.fillRect(tx + 5, ty + 6, 6, 1.5);
        }
      }
      shelfGoods = track(finalizeTex(sfc, { srgb: true, repeatX: 1, repeatY: 1, anisotropy: aniso }));
    }
  }

  // 9. Fresh Spring-Green Woven Tatami mat
  let tatamiMat: THREE.CanvasTexture | null = null;
  const tc = makeCanvas(size, size);
  if (tc) {
    const ctx = tc.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#c8ce8c';
      ctx.fillRect(0, 0, size, size);
      for (let y = 0; y < size; y += 4) {
        ctx.fillStyle = y % 8 === 0 ? 'rgba(138, 146, 86, 0.16)' : 'rgba(238, 240, 184, 0.18)';
        ctx.fillRect(0, y, size, 2);
      }
      ctx.strokeStyle = '#476146';
      ctx.lineWidth = Math.max(8, size * 0.032);
      ctx.strokeRect(0, 0, size, size);
      tatamiMat = track(finalizeTex(tc, { srgb: true, repeatX: 2, repeatY: 3, anisotropy: aniso }));
    }
  }

  // 9B. Warm Honey-Oak Plank Flooring (2F Bedrooms & 1F Hallways/Shop, Image 4!)
  let woodFloor: THREE.CanvasTexture | null = null;
  const wfc = makeCanvas(size, size);
  if (wfc) {
    const ctx = wfc.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#d4a66a';
      ctx.fillRect(0, 0, size, size);
      const planks = 8;
      const pw = size / planks;
      for (let p = 0; p < planks; p++) {
        const x = p * pw;
        const delta = ((p * 29) % 15) - 7;
        ctx.fillStyle = `rgb(${214 + delta}, ${168 + delta}, ${108 + delta})`;
        ctx.fillRect(x + 1, 0, pw - 2, size);
        ctx.fillStyle = 'rgba(126, 84, 42, 0.25)';
        ctx.fillRect(x, 0, 1.5, size);
      }
      woodFloor = track(finalizeTex(wfc, { srgb: true, repeatX: 3, repeatY: 3, anisotropy: aniso }));
    }
  }

  // 10. Bright Clean Showa Kitchen Tile
  let kitchenTile: THREE.CanvasTexture | null = null;
  const kc = makeCanvas(size, size);
  if (kc) {
    const ctx = kc.getContext('2d');
    if (ctx) {
      const cells = 8;
      const cw = size / cells;
      for (let r = 0; r < cells; r++) {
        for (let c = 0; c < cells; c++) {
          ctx.fillStyle = (r + c) % 2 === 0 ? '#f6f1e6' : '#dce8e0';
          ctx.fillRect(c * cw, r * cw, cw, cw);
          ctx.strokeStyle = 'rgba(130, 138, 132, 0.26)';
          ctx.lineWidth = 1;
          ctx.strokeRect(c * cw, r * cw, cw, cw);
        }
      }
      kitchenTile = track(finalizeTex(kc, { srgb: true, repeatX: 3, repeatY: 3, anisotropy: aniso }));
    }
  }

  // 10B. Crisp Sky-Blue Ceramic Bathroom Tiles (#a2ccf0, Image 4!)
  let blueBathTile: THREE.CanvasTexture | null = null;
  const btc = makeCanvas(size, size);
  if (btc) {
    const ctx = btc.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#f2f8ff';
      ctx.fillRect(0, 0, size, size);
      const grid = 6;
      const step = size / grid;
      for (let r = 0; r < grid; r++) {
        for (let c = 0; c < grid; c++) {
          const x = c * step + 2;
          const y = r * step + 2;
          const shift = ((r + c) % 2) * 8;
          const grad = ctx.createLinearGradient(x, y, x + step - 4, y + step - 4);
          grad.addColorStop(0, `rgb(${168 + shift}, ${210 + shift}, 246)`);
          grad.addColorStop(1, `rgb(${144 + shift}, ${194 + shift}, 238)`);
          ctx.fillStyle = grad;
          ctx.fillRect(x, y, step - 4, step - 4);
          ctx.fillStyle = 'rgba(255,255,255,0.28)';
          ctx.fillRect(x + 2, y + 2, step - 10, 3);
        }
      }
      blueBathTile = track(finalizeTex(btc, { srgb: true, repeatX: 2.8, repeatY: 2.4, anisotropy: aniso }));
    }
  }

  // 11. Slatted wooden crate texture
  let woodCrate: THREE.CanvasTexture | null = null;
  const cc = makeCanvas(size, size);
  if (cc) {
    const ctx = cc.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#c4965b';
      ctx.fillRect(0, 0, size, size);
      const slats = 5;
      const sh = size / slats;
      for (let i = 0; i < slats; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#cea064' : '#b88a50';
        ctx.fillRect(8, i * sh + 4, size - 16, sh - 8);
        ctx.fillStyle = '#6c4b28';
        ctx.fillRect(0, i * sh, size, 4);
      }
      ctx.strokeStyle = '#855c32';
      ctx.lineWidth = Math.max(10, size * 0.045);
      ctx.strokeRect(0, 0, size, size);
      woodCrate = track(finalizeTex(cc, { srgb: true, repeatX: 1, repeatY: 1, anisotropy: aniso }));
    }
  }

  // 12. Blueprint 2C: Warm beige/off-white exterior plaster (#f2e2c4)
  let beigeExteriorPlaster: THREE.CanvasTexture | null = null;
  const bpc = makeCanvas(size, size);
  if (bpc) {
    const ctx = bpc.getContext('2d');
    if (ctx) {
      const grad = ctx.createLinearGradient(0, 0, 0, size);
      grad.addColorStop(0, '#f6e9ce');
      grad.addColorStop(0.55, '#f0dfc0');
      grad.addColorStop(1, '#e4cfab');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 42; i++) {
        const x = ((i * 71) % 100) * (size / 100);
        const y = ((i * 47) % 100) * (size / 100);
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,252,240,0.08)' : 'rgba(168,140,104,0.05)';
        ctx.beginPath();
        ctx.arc(x, y, size * (0.04 + (i % 4) * 0.015), 0, Math.PI * 2);
        ctx.fill();
      }
      beigeExteriorPlaster = track(finalizeTex(bpc, { srgb: true, repeatX: 2, repeatY: 1, anisotropy: aniso }));
    }
  }

  // 13. Blueprint 2C: Grey-green Japanese Kawara clay roof tiles (#6d766e)
  let greyGreenKawara: THREE.CanvasTexture | null = null;
  const ggc = makeCanvas(size, size);
  if (ggc) {
    const ctx = ggc.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#687169';
      ctx.fillRect(0, 0, size, size);
      const cols = 10;
      const rows = 10;
      const cw = size / cols;
      const rh = size / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = c * cw;
          const y = r * rh;
          const d = ((r * 13 + c * 7) % 13) - 6;
          const tg = ctx.createLinearGradient(x, y, x + cw, y + rh);
          tg.addColorStop(0, `rgb(${120 + d}, ${130 + d}, ${121 + d})`);
          tg.addColorStop(0.55, `rgb(${102 + d}, ${112 + d}, ${104 + d})`);
          tg.addColorStop(1, `rgb(${78 + d}, ${86 + d}, ${80 + d})`);
          ctx.fillStyle = tg;
          ctx.fillRect(x + 1, y + 1, cw - 2, rh - 2);
        }
        ctx.fillStyle = 'rgba(38, 44, 40, 0.42)';
        ctx.fillRect(0, (r + 1) * rh - 3, size, 3);
      }
      greyGreenKawara = track(finalizeTex(ggc, { srgb: true, repeatX: 3, repeatY: 2, anisotropy: aniso }));
    }
  }

  // 14. Blueprint 2C: Crisp Green-and-White vertical striped shop awning (#4aa156 / #fafaf5)
  let greenWhiteAwning: THREE.CanvasTexture | null = null;
  const gwa = makeCanvas(size, size);
  if (gwa) {
    const ctx = gwa.getContext('2d');
    if (ctx) {
      const stripes = 12;
      const sw = size / stripes;
      for (let i = 0; i < stripes; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#4ca358' : '#fafaf4';
        ctx.fillRect(i * sw, 0, sw + 1, size);
        ctx.fillStyle = 'rgba(32, 64, 38, 0.14)';
        ctx.fillRect(i * sw, 0, 2, size);
      }
      const g = ctx.createLinearGradient(0, 0, 0, size);
      g.addColorStop(0, 'rgba(255,255,255,0.16)');
      g.addColorStop(0.85, 'rgba(0,0,0,0.02)');
      g.addColorStop(1, 'rgba(26,48,30,0.18)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
      greenWhiteAwning = track(finalizeTex(gwa, { srgb: true, repeatX: 1, repeatY: 1, anisotropy: aniso }));
    }
  }

  return {
    woodClapboard,
    woodClapboardBump,
    stuccoPlaster,
    lavenderPlaster,
    terracottaEaves,
    roofTiles,
    roofTilesBump,
    stripedAwning,
    signboard,
    verticalSignboard,
    rollingShutter,
    rollingShutterBump,
    vendingFront,
    shelfGoods,
    tatamiMat,
    woodFloor,
    kitchenTile,
    blueBathTile,
    woodCrate,
    beigeExteriorPlaster,
    greyGreenKawara,
    greenWhiteAwning,
    dispose: () => {
      for (const t of all) t.dispose();
    },
  };
}
