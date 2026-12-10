import * as THREE from 'three';
import { QualityPreset } from '../main';

export interface GardenHouseTextureSet {
  mintPlaster: THREE.CanvasTexture | null;
  rightWingPlaster: THREE.CanvasTexture | null;
  yellowWallPlaster: THREE.CanvasTexture | null;
  fieldstone: THREE.CanvasTexture | null;
  fieldstoneBump: THREE.CanvasTexture | null;
  clayTiles: THREE.CanvasTexture | null;
  clayTilesBump: THREE.CanvasTexture | null;
  woodSlats: THREE.CanvasTexture | null;
  woodSlatsBump: THREE.CanvasTexture | null;
  tatami: THREE.CanvasTexture | null;
  tealCurtain: THREE.CanvasTexture | null;
  landscapeArt: THREE.CanvasTexture | null;
  sagePlaster: THREE.CanvasTexture | null;
  pinkPlaster: THREE.CanvasTexture | null;
  pinkCurtain: THREE.CanvasTexture | null;
  blueBathTile: THREE.CanvasTexture | null;
  beigePlaster: THREE.CanvasTexture | null;
  orangeYellowTiles: THREE.CanvasTexture | null;
  concreteBlock: THREE.CanvasTexture | null;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  return { canvas, ctx };
}

function seededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function finishTex(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  isColor: boolean,
  anisotropy: number
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates procedural canvas textures for House 2 (The Garden House) exterior & interior.
 * Respects Low / Medium / High quality tiers (size, bump maps, anisotropy).
 */
export function createGardenHouseTextures(quality: QualityPreset = 'medium'): GardenHouseTextureSet {
  const size = quality === 'low' ? 256 : 512;
  const useBump = quality !== 'low';
  const aniso = quality === 'high' ? 8 : quality === 'medium' ? 4 : 1;
  const created: THREE.Texture[] = [];

  const track = <T extends THREE.CanvasTexture | null>(t: T): T => {
    if (t) created.push(t);
    return t;
  };

  // 1. Clean anime watercolor plaster (bright sunny Doraemon tones, subtle clean texture — NO murky grime!)
  const buildPlaster = (baseHex: string, tintHex: string, seed: number, rx = 2, ry = 1.5) => {
    const out = makeCanvas(size, size);
    if (!out) return null;
    const { canvas, ctx } = out;
    const rng = seededRng(seed);

    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);

    // Soft sunny anime cel-watercolor mottling
    for (let i = 0; i < 140; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const r = size * (0.05 + rng() * 0.12);
      ctx.fillStyle = rng() > 0.45 ? 'rgba(255,255,255,0.065)' : tintHex;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ultra-delicate vertical cel shading bands (authentic anime background look without dirty grime)
    const streakCount = quality === 'low' ? 10 : 18;
    for (let i = 0; i < streakCount; i++) {
      const sx = rng() * size;
      const sy = rng() * size * 0.15;
      const sw = 2 + rng() * (size * 0.025);
      const sh = size * (0.25 + rng() * 0.5);
      const grad = ctx.createLinearGradient(sx, sy, sx, sy + sh);
      grad.addColorStop(0, tintHex);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(sx, sy, sw, sh);
    }

    // Subtle paper-grain speckle
    const dots = quality === 'low' ? 400 : 1100;
    for (let i = 0; i < dots; i++) {
      const gx = rng() * size;
      const gy = rng() * size;
      ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(65,90,78,0.025)';
      ctx.fillRect(gx, gy, 1.5, 1.5);
    }

    return track(finishTex(canvas, rx, ry, true, aniso));
  };

  const mintPlaster = buildPlaster('#cbeed8', 'rgba(130, 186, 154, 0.065)', 101, 2, 1.4);
  const rightWingPlaster = buildPlaster('#b2dfd2', 'rgba(104, 166, 152, 0.075)', 202, 2, 1.4);
  const yellowWallPlaster = buildPlaster('#f5e898', 'rgba(206, 184, 92, 0.08)', 303, 4, 1);
  const sagePlaster = buildPlaster('#d6e5c6', 'rgba(144, 174, 122, 0.055)', 404, 2.5, 1.5);
  const pinkPlaster = buildPlaster('#fae0ea', 'rgba(232, 168, 192, 0.065)', 455, 2.5, 1.5);
  const beigePlaster = buildPlaster('#f2dfb4', 'rgba(205, 172, 114, 0.075)', 488, 2.2, 1.5);

  // 2. Irregular Fieldstone Base (grey-brown polygonal stones + visible pale mortar)
  let fieldstone: THREE.CanvasTexture | null = null;
  let fieldstoneBump: THREE.CanvasTexture | null = null;
  {
    const colC = makeCanvas(size, size);
    const bmpC = useBump ? makeCanvas(size, size) : null;
    if (colC) {
      const { canvas, ctx } = colC;
      const rng = seededRng(505);

      // Warm pale sunlit mortar background
      ctx.fillStyle = '#d6d0c4';
      ctx.fillRect(0, 0, size, size);
      if (bmpC) {
        bmpC.ctx.fillStyle = '#282828';
        bmpC.ctx.fillRect(0, 0, size, size);
      }

      const stonePalette = ['#a69d8e', '#b5ac9c', '#948e84', '#bdb2a2', '#8a867e', '#aca08e', '#9c9890'];
      const rows = 4;
      const rowH = size / rows;

      for (let r = 0; r < rows; r++) {
        let cursor = -size * 0.08;
        const yCenter = (r + 0.5) * rowH;
        while (cursor < size * 1.04) {
          const w = size * (0.14 + rng() * 0.11);
          const h = rowH * (0.76 + rng() * 0.22);
          const cx = cursor + w * 0.5;
          const cy = yCenter + (rng() - 0.5) * rowH * 0.14;

          // Build irregular 6-7 vertex polygon stone
          const verts = 6 + (rng() > 0.5 ? 1 : 0);
          const pts: Array<[number, number]> = [];
          for (let v = 0; v < verts; v++) {
            const ang = (v / verts) * Math.PI * 2 + (rng() - 0.5) * 0.28;
            const rx = (w * 0.46) * (0.86 + rng() * 0.2);
            const ry = (h * 0.45) * (0.86 + rng() * 0.2);
            pts.push([cx + Math.cos(ang) * rx, cy + Math.sin(ang) * ry]);
          }

          const drawPoly = (targetCtx: CanvasRenderingContext2D, dx = 0) => {
            targetCtx.beginPath();
            pts.forEach(([px, py], i) => {
              if (i === 0) targetCtx.moveTo(px + dx, py);
              else targetCtx.lineTo(px + dx, py);
            });
            targetCtx.closePath();
          };

          const col = stonePalette[Math.floor(rng() * stonePalette.length)];
          // Wrap horizontally for seamless tiling
          for (const wrapDx of [0, -size, size]) {
            if (cx + wrapDx < -w || cx + wrapDx > size + w) continue;
            drawPoly(ctx, wrapDx);
            ctx.fillStyle = col;
            ctx.fill();
            // Anime dark mortar outline
            ctx.strokeStyle = '#534e48';
            ctx.lineWidth = Math.max(1.5, size * 0.005);
            ctx.stroke();

            // Top-left stone highlight & bottom-right bevel shade
            ctx.save();
            ctx.clip();
            ctx.fillStyle = 'rgba(255,250,240,0.14)';
            ctx.fillRect(cx + wrapDx - w * 0.5, cy - h * 0.5, w, h * 0.35);
            ctx.fillStyle = 'rgba(35,30,26,0.18)';
            ctx.fillRect(cx + wrapDx - w * 0.5, cy + h * 0.16, w, h * 0.4);
            ctx.restore();

            if (bmpC) {
              drawPoly(bmpC.ctx, wrapDx);
              const val = Math.floor(170 + rng() * 65);
              bmpC.ctx.fillStyle = `rgb(${val},${val},${val})`;
              bmpC.ctx.fill();
            }
          }

          cursor += w * (0.9 + rng() * 0.12);
        }
      }

      fieldstone = track(finishTex(canvas, 5, 1, true, aniso));
      if (bmpC) fieldstoneBump = track(finishTex(bmpC.canvas, 5, 1, false, aniso));
    }
  }

  // 3. Terracotta / Orange Clay Tile Rows (#c8643c)
  let clayTiles: THREE.CanvasTexture | null = null;
  let clayTilesBump: THREE.CanvasTexture | null = null;
  {
    const colC = makeCanvas(size, size);
    const bmpC = useBump ? makeCanvas(size, size) : null;
    if (colC) {
      const { canvas, ctx } = colC;
      const rng = seededRng(606);

      ctx.fillStyle = '#dc7646';
      ctx.fillRect(0, 0, size, size);

      const rows = 10;
      const cols = 12;
      const rowH = size / rows;
      const colW = size / cols;

      for (let r = 0; r < rows; r++) {
        const y0 = r * rowH;
        for (let c = 0; c < cols; c++) {
          const x0 = c * colW;
          const jitter = Math.floor((rng() - 0.5) * 16);
          const cr = Math.min(255, Math.max(0, 222 + jitter));
          const cg = Math.min(255, Math.max(0, 120 + Math.floor(jitter * 0.6)));
          const cb = Math.min(255, Math.max(0, 72 + Math.floor(jitter * 0.4)));

          // Curved clay tile rib gradient left->right
          const gradX = ctx.createLinearGradient(x0, y0, x0 + colW, y0);
          gradX.addColorStop(0, `rgb(${cr - 22},${cg - 16},${cb - 10})`);
          gradX.addColorStop(0.34, `rgb(${Math.min(255, cr + 18)},${Math.min(255, cg + 16)},${Math.min(255, cb + 12)})`);
          gradX.addColorStop(0.75, `rgb(${cr},${cg},${cb})`);
          gradX.addColorStop(1, `rgb(${cr - 26},${cg - 18},${cb - 12})`);
          ctx.fillStyle = gradX;
          ctx.fillRect(x0, y0, colW, rowH);

          // Horizontal overlapping lip shadow at bottom of each tile course
          const lipGrad = ctx.createLinearGradient(0, y0 + rowH * 0.72, 0, y0 + rowH);
          lipGrad.addColorStop(0, 'rgba(65,24,12,0)');
          lipGrad.addColorStop(1, 'rgba(58,22,10,0.48)');
          ctx.fillStyle = lipGrad;
          ctx.fillRect(x0, y0 + rowH * 0.72, colW, rowH * 0.28);

          // Crisp anime line along tile edge
          ctx.fillStyle = 'rgba(72,28,14,0.45)';
          ctx.fillRect(x0, y0 + rowH - 1.5, colW, 1.5);
          ctx.fillRect(x0 + colW - 1, y0, 1, rowH);

          if (bmpC) {
            const bg = bmpC.ctx.createLinearGradient(x0, y0, x0 + colW, y0);
            bg.addColorStop(0, '#555555');
            bg.addColorStop(0.45, '#e8e8e8');
            bg.addColorStop(1, '#444444');
            bmpC.ctx.fillStyle = bg;
            bmpC.ctx.fillRect(x0, y0, colW, rowH);
            bmpC.ctx.fillStyle = '#222222';
            bmpC.ctx.fillRect(x0, y0 + rowH - 3, colW, 3);
          }
        }
      }

      clayTiles = track(finishTex(canvas, 3.2, 2.2, true, aniso));
      if (bmpC) clayTilesBump = track(finishTex(bmpC.canvas, 3.2, 2.2, false, aniso));
    }
  }

  // 4. Brown Wooden Vertical Slats
  let woodSlats: THREE.CanvasTexture | null = null;
  let woodSlatsBump: THREE.CanvasTexture | null = null;
  {
    const colC = makeCanvas(size, size);
    const bmpC = useBump ? makeCanvas(size, size) : null;
    if (colC) {
      const { canvas, ctx } = colC;
      const rng = seededRng(707);
      const slatCount = 12;
      const slatW = size / slatCount;

      for (let i = 0; i < slatCount; i++) {
        const x0 = i * slatW;
        const delta = Math.floor((rng() - 0.5) * 20);
        ctx.fillStyle = `rgb(${112 + delta},${78 + Math.floor(delta * 0.7)},${52 + Math.floor(delta * 0.5)})`;
        ctx.fillRect(x0, 0, slatW, size);

        // Subtle vertical wood grain
        for (let g = 0; g < 8; g++) {
          ctx.fillStyle = rng() > 0.5 ? 'rgba(255,235,205,0.06)' : 'rgba(42,24,14,0.08)';
          ctx.fillRect(x0 + rng() * slatW, 0, 1.5, size);
        }

        // Deep groove between slats
        ctx.fillStyle = '#332014';
        ctx.fillRect(x0 + slatW - Math.max(2, slatW * 0.14), 0, Math.max(2, slatW * 0.14), size);

        if (bmpC) {
          bmpC.ctx.fillStyle = '#d4d4d4';
          bmpC.ctx.fillRect(x0, 0, slatW, size);
          bmpC.ctx.fillStyle = '#1f1f1f';
          bmpC.ctx.fillRect(x0 + slatW - Math.max(2, slatW * 0.14), 0, Math.max(2, slatW * 0.14), size);
        }
      }

      woodSlats = track(finishTex(canvas, 1, 1, true, aniso));
      if (bmpC) woodSlatsBump = track(finishTex(bmpC.canvas, 1, 1, false, aniso));
    }
  }

  // 5. Woven Tatami Texture (for REF-S2 Girl's Room)
  let tatami: THREE.CanvasTexture | null = null;
  {
    const colC = makeCanvas(size, size);
    if (colC) {
      const { canvas, ctx } = colC;
      const rng = seededRng(808);

      // Warm pale rush-green tatami base
      ctx.fillStyle = '#c9cc90';
      ctx.fillRect(0, 0, size, size);

      // Horizontal igusa rush weave lines
      const step = Math.max(2, Math.floor(size / 128));
      for (let y = 0; y < size; y += step) {
        ctx.fillStyle = y % (step * 2) === 0 ? 'rgba(135,142,88,0.18)' : 'rgba(245,244,208,0.14)';
        ctx.fillRect(0, y, size, step * 0.6);
      }
      // Subtle reed flecks
      for (let i = 0; i < (quality === 'low' ? 240 : 650); i++) {
        ctx.fillStyle = rng() > 0.5 ? 'rgba(110,120,72,0.12)' : 'rgba(235,232,185,0.12)';
        ctx.fillRect(rng() * size, rng() * size, 6 + rng() * 14, 1.5);
      }

      // Traditional dark olive-green brocade heri border on top & bottom edges
      const borderH = Math.max(10, Math.floor(size * 0.055));
      ctx.fillStyle = '#475c42';
      ctx.fillRect(0, 0, size, borderH);
      ctx.fillRect(0, size - borderH, size, borderH);
      // Subtle geometric diamond trim on heri
      ctx.fillStyle = 'rgba(195, 206, 152, 0.28)';
      for (let x = 0; x < size; x += 14) {
        ctx.fillRect(x, borderH * 0.38, 6, 2);
        ctx.fillRect(x, size - borderH * 0.55, 6, 2);
      }
      // Thin seam line on left/right
      ctx.fillStyle = 'rgba(72,78,52,0.45)';
      ctx.fillRect(0, 0, 2, size);
      ctx.fillRect(size - 2, 0, 2, size);

      tatami = track(finishTex(canvas, 2, 3, true, aniso));
    }
  }

  // 6. Teal Curtain Folds (#4fd1b0)
  let tealCurtain: THREE.CanvasTexture | null = null;
  {
    const colC = makeCanvas(size, size);
    if (colC) {
      const { canvas, ctx } = colC;
      const folds = 7;
      const foldW = size / folds;
      for (let f = 0; f < folds; f++) {
        const x0 = f * foldW;
        const grad = ctx.createLinearGradient(x0, 0, x0 + foldW, 0);
        grad.addColorStop(0.0, '#32a88a');
        grad.addColorStop(0.28, '#6ce5c7');
        grad.addColorStop(0.55, '#4fd1b0');
        grad.addColorStop(0.85, '#2b9479');
        grad.addColorStop(1.0, '#36ae90');
        ctx.fillStyle = grad;
        ctx.fillRect(x0, 0, foldW + 1, size);
      }
      // Delicate woven linen cross-hatch
      ctx.fillStyle = 'rgba(255,255,255,0.04)';
      for (let y = 0; y < size; y += 6) {
        ctx.fillRect(0, y, size, 1.5);
      }
      tealCurtain = track(finishTex(canvas, 1, 1, true, aniso));
    }
  }

  // 7. Framed Anime Landscape Picture (for REF-S2 Girl's Room)
  let landscapeArt: THREE.CanvasTexture | null = null;
  {
    const colC = makeCanvas(256, 192);
    if (colC) {
      const { canvas, ctx } = colC;
      // Pastel sky
      const sky = ctx.createLinearGradient(0, 0, 0, 110);
      sky.addColorStop(0, '#7ec2e8');
      sky.addColorStop(1, '#d7eff8');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, 256, 192);
      // Soft clouds
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      for (const [cx, cy, r] of [[60, 44, 18], [76, 40, 22], [96, 46, 16], [182, 34, 16], [198, 36, 20]]) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
      // Distant blue mountains
      ctx.fillStyle = '#89a7c2';
      ctx.beginPath();
      ctx.moveTo(0, 122);
      ctx.lineTo(52, 78);
      ctx.lineTo(118, 110);
      ctx.lineTo(186, 72);
      ctx.lineTo(256, 112);
      ctx.lineTo(256, 192);
      ctx.lineTo(0, 192);
      ctx.closePath();
      ctx.fill();
      // Rolling sunlit green meadow
      ctx.fillStyle = '#7bb068';
      ctx.beginPath();
      ctx.moveTo(0, 130);
      ctx.quadraticCurveTo(90, 108, 170, 128);
      ctx.quadraticCurveTo(220, 138, 256, 122);
      ctx.lineTo(256, 192);
      ctx.lineTo(0, 192);
      ctx.closePath();
      ctx.fill();
      // Sparkling pond & wildflowers
      ctx.fillStyle = '#68b2d6';
      ctx.beginPath();
      ctx.ellipse(126, 158, 56, 15, 0, 0, Math.PI * 2);
      ctx.fill();
      // Foreground meadow trees
      ctx.fillStyle = '#4e7d45';
      for (const [tx, ty, tr] of [[32, 122, 18], [218, 126, 22], [236, 136, 16]]) {
        ctx.beginPath();
        ctx.arc(tx, ty, tr, 0, Math.PI * 2);
        ctx.fill();
      }
      landscapeArt = track(finishTex(canvas, 1, 1, true, aniso));
    }
  }

  // 8. Soft Pastel-Pink Curtains (Shizuka's 2F Bedroom reference!)
  let pinkCurtain: THREE.CanvasTexture | null = null;
  {
    const colC = makeCanvas(size, size);
    if (colC) {
      const { canvas, ctx } = colC;
      const folds = 7;
      const foldW = size / folds;
      for (let f = 0; f < folds; f++) {
        const x0 = f * foldW;
        const grad = ctx.createLinearGradient(x0, 0, x0 + foldW, 0);
        grad.addColorStop(0.0, '#e396b2');
        grad.addColorStop(0.3, '#ffd2e3');
        grad.addColorStop(0.55, '#f7b8cf');
        grad.addColorStop(0.85, '#dc8ca8');
        grad.addColorStop(1.0, '#eb9fba');
        ctx.fillStyle = grad;
        ctx.fillRect(x0, 0, foldW + 1, size);
      }
      // Subtle cream floral lace hem near bottom
      ctx.fillStyle = 'rgba(255,250,252,0.55)';
      ctx.fillRect(0, size * 0.92, size, size * 0.08);
      pinkCurtain = track(finishTex(canvas, 1, 1, true, aniso));
    }
  }

  // 9. Crisp Sky-Blue Japanese Ceramic Bathroom Tiles (#a2ccf0)
  let blueBathTile: THREE.CanvasTexture | null = null;
  {
    const colC = makeCanvas(size, size);
    if (colC) {
      const { canvas, ctx } = colC;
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
      blueBathTile = track(finishTex(canvas, 2.5, 2.0, true, aniso));
    }
  }

  // 10. Warm Orange-Yellow Clay Roof Tiles (#df943f, matching Blueprint 1 Materials)
  let orangeYellowTiles: THREE.CanvasTexture | null = null;
  {
    const colC = makeCanvas(size, size);
    if (colC) {
      const { canvas, ctx } = colC;
      const rng = seededRng(912);
      ctx.fillStyle = '#df943f';
      ctx.fillRect(0, 0, size, size);
      const rows = 10;
      const cols = 12;
      const rowH = size / rows;
      const colW = size / cols;
      for (let r = 0; r < rows; r++) {
        const y0 = r * rowH;
        for (let c = 0; c < cols; c++) {
          const x0 = c * colW;
          const j = Math.floor((rng() - 0.5) * 14);
          const grad = ctx.createLinearGradient(x0, y0, x0 + colW, y0);
          grad.addColorStop(0, `rgb(${208 + j},${132 + j},${54})`);
          grad.addColorStop(0.38, `rgb(${238 + j},${166 + j},${82})`);
          grad.addColorStop(0.8, `rgb(${222 + j},${148 + j},${64})`);
          grad.addColorStop(1, `rgb(${194 + j},${120 + j},${46})`);
          ctx.fillStyle = grad;
          ctx.fillRect(x0, y0, colW, rowH);
          ctx.fillStyle = 'rgba(110, 56, 16, 0.34)';
          ctx.fillRect(x0, y0 + rowH - 2, colW, 2);
          ctx.fillRect(x0 + colW - 1, y0, 1, rowH);
        }
      }
      orangeYellowTiles = track(finishTex(canvas, 3.6, 2.2, true, aniso));
    }
  }

  // 11. Neat Light-Grey Concrete Block Garden Wall (#c8ccc8, matching Blueprint 1 C. Exterior Views)
  let concreteBlock: THREE.CanvasTexture | null = null;
  {
    const colC = makeCanvas(size, size);
    if (colC) {
      const { canvas, ctx } = colC;
      const rng = seededRng(944);
      ctx.fillStyle = '#aeb3ae';
      ctx.fillRect(0, 0, size, size);
      const rows = 5;
      const cols = 4;
      const rowH = size / rows;
      const colW = size / cols;
      for (let r = 0; r < rows; r++) {
        const offset = (r % 2) * (colW * 0.5);
        for (let c = -1; c <= cols; c++) {
          const x = c * colW + offset + 2;
          const y = r * rowH + 2;
          const v = Math.floor(198 + (rng() - 0.5) * 16);
          ctx.fillStyle = `rgb(${v},${v + 2},${v})`;
          ctx.fillRect(x, y, colW - 4, rowH - 4);
          ctx.fillStyle = 'rgba(255,255,255,0.16)';
          ctx.fillRect(x, y, colW - 4, 3);
        }
      }
      concreteBlock = track(finishTex(canvas, 5, 1, true, aniso));
    }
  }

  return {
    mintPlaster,
    rightWingPlaster,
    yellowWallPlaster,
    fieldstone,
    fieldstoneBump,
    clayTiles,
    clayTilesBump,
    woodSlats,
    woodSlatsBump,
    tatami,
    tealCurtain,
    landscapeArt,
    sagePlaster,
    pinkPlaster,
    pinkCurtain,
    blueBathTile,
    beigePlaster,
    orangeYellowTiles,
    concreteBlock,
    dispose: () => {
      for (const t of created) t.dispose();
    },
  };
}
