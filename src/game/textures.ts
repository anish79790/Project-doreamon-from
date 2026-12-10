import * as THREE from 'three';

export interface ProceduralTextureSet {
  tatami: THREE.CanvasTexture;
  tatamiBump: THREE.CanvasTexture;
  woodFloor: THREE.CanvasTexture;
  woodFloorBump: THREE.CanvasTexture;
  woodSiding: THREE.CanvasTexture;
  woodSidingBump: THREE.CanvasTexture;
  roofTile: THREE.CanvasTexture;
  roofTileBump: THREE.CanvasTexture;
  plasterWall: THREE.CanvasTexture;
  plasterBump: THREE.CanvasTexture;
  shoji: THREE.CanvasTexture;
  fusuma: THREE.CanvasTexture;
  asphalt: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  grass: THREE.CanvasTexture;
  concreteWall: THREE.CanvasTexture;
  concreteBump: THREE.CanvasTexture;
  kitchenTile: THREE.CanvasTexture;
  bathTile: THREE.CanvasTexture;
  genkanTile: THREE.CanvasTexture;
  greenRug: THREE.CanvasTexture;
  nameplate: THREE.CanvasTexture;
  tvScreen: THREE.CanvasTexture;
  testPaper: THREE.CanvasTexture;
  calendar: THREE.CanvasTexture;
  scrollArt: THREE.CanvasTexture;
  schoolClock: THREE.CanvasTexture;
  godaSign: THREE.CanvasTexture;
  vendingFront: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  maxAnisotropy: number,
  options?: {
    repeatX?: number;
    repeatY?: number;
    isLinear?: boolean;
  },
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, width, height);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = options?.isLinear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  const rx = options?.repeatX ?? 1;
  const ry = options?.repeatY ?? 1;
  if (rx !== 1 || ry !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(rx, ry);
  }
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const created: THREE.CanvasTexture[] = [];
  const track = (t: THREE.CanvasTexture) => {
    created.push(t);
    return t;
  };

  // 1. Authentic Japanese Tatami Mat (Color + Bump)
  const tatami = track(
    makeCanvasTexture(
      512,
      512,
      (ctx, w, h) => {
        ctx.fillStyle = '#c8ca8c';
        ctx.fillRect(0, 0, w, h);
        for (let y = 0; y < h; y += 2) {
          ctx.fillStyle =
            y % 4 === 0 ? 'rgba(118, 128, 72, 0.28)' : 'rgba(242, 242, 198, 0.24)';
          ctx.fillRect(0, y, w, 1);
        }
        // Subtle sunlit variation across mats
        const grad = ctx.createLinearGradient(0, 0, w, h);
        grad.addColorStop(0, 'rgba(255,255,230,0.12)');
        grad.addColorStop(1, 'rgba(70,80,40,0.08)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);

        // Dark green brocade borders (heri)
        ctx.strokeStyle = '#243a2c';
        ctx.lineWidth = 14;
        ctx.strokeRect(7, 7, w - 14, h / 2 - 10);
        ctx.strokeRect(7, h / 2 + 3, w - 14, h / 2 - 10);
        ctx.fillStyle = '#b49c5d';
        for (let x = 22; x < w - 22; x += 18) {
          ctx.fillRect(x, 4, 4, 4);
          ctx.fillRect(x, h / 2 - 2, 4, 4);
          ctx.fillRect(x, h - 8, 4, 4);
        }
      },
      maxAnisotropy,
      { repeatX: 2, repeatY: 2 },
    ),
  );

  const tatamiBump = track(
    makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#808080';
        ctx.fillRect(0, 0, w, h);
        for (let y = 0; y < h; y += 3) {
          ctx.fillStyle = y % 6 === 0 ? '#a8a8a8' : '#585858';
          ctx.fillRect(0, y, w, 1.5);
        }
      },
      maxAnisotropy,
      { repeatX: 2, repeatY: 2, isLinear: true },
    ),
  );

  // 2. Warm Japanese Polished Oak Wood Floor (Color + Bump)
  const woodFloor = track(
    makeCanvasTexture(
      512,
      512,
      (ctx, w, h) => {
        ctx.fillStyle = '#b97f4a';
        ctx.fillRect(0, 0, w, h);
        const plankH = 64;
        for (let row = 0; row < h / plankH; row++) {
          const y = row * plankH;
          const shade = ((row * 37) % 18) - 9;
          ctx.fillStyle = `rgb(${184 + shade}, ${126 + shade}, ${74 + shade})`;
          ctx.fillRect(0, y, w, plankH - 2);

          // Organic wood grain
          ctx.strokeStyle = 'rgba(82, 44, 16, 0.18)';
          ctx.lineWidth = 1.6;
          for (let g = 0; g < 7; g++) {
            ctx.beginPath();
            const gy = y + 6 + g * 8.5;
            ctx.moveTo(0, gy);
            ctx.bezierCurveTo(w * 0.3, gy + 3.5, w * 0.7, gy - 3.5, w, gy);
            ctx.stroke();
          }

          ctx.fillStyle = '#5c381a';
          ctx.fillRect(0, y + plankH - 2, w, 2);
          const jointX = ((row * 197) % (w - 80)) + 40;
          ctx.fillRect(jointX, y, 2, plankH);
        }
      },
      maxAnisotropy,
      { repeatX: 3, repeatY: 3 },
    ),
  );

  const woodFloorBump = track(
    makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#909090';
        ctx.fillRect(0, 0, w, h);
        const plankH = 32;
        for (let row = 0; row < h / plankH; row++) {
          const y = row * plankH;
          ctx.fillStyle = '#303030';
          ctx.fillRect(0, y + plankH - 2, w, 2);
        }
      },
      maxAnisotropy,
      { repeatX: 3, repeatY: 3, isLinear: true },
    ),
  );

  // 3. Japanese Lower-Wall Clapboard Cedar Siding (Shitami-ita)
  const woodSiding = track(
    makeCanvasTexture(
      512,
      512,
      (ctx, w, h) => {
        ctx.fillStyle = '#8b623f';
        ctx.fillRect(0, 0, w, h);
        const boardH = 36;
        for (let y = 0; y < h; y += boardH) {
          const grad = ctx.createLinearGradient(0, y, 0, y + boardH);
          grad.addColorStop(0, '#9c714b');
          grad.addColorStop(0.82, '#845b38');
          grad.addColorStop(1, '#4b311b');
          ctx.fillStyle = grad;
          ctx.fillRect(0, y, w, boardH);
          // Subtle grain lines
          ctx.strokeStyle = 'rgba(40,22,10,0.16)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(0, y + boardH * 0.45);
          ctx.lineTo(w, y + boardH * 0.45);
          ctx.stroke();
        }
      },
      maxAnisotropy,
      { repeatX: 3, repeatY: 1 },
    ),
  );

  const woodSidingBump = track(
    makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        const boardH = 18;
        for (let y = 0; y < h; y += boardH) {
          const grad = ctx.createLinearGradient(0, y, 0, y + boardH);
          grad.addColorStop(0, '#d0d0d0');
          grad.addColorStop(0.85, '#808080');
          grad.addColorStop(1, '#202020');
          ctx.fillStyle = grad;
          ctx.fillRect(0, y, w, boardH);
        }
      },
      maxAnisotropy,
      { repeatX: 3, repeatY: 1, isLinear: true },
    ),
  );

  // 4. Sculpted Terracotta Japanese Kawara Roof Tiles (Color + Deep Bump!)
  const roofTile = track(
    makeCanvasTexture(
      512,
      512,
      (ctx, w, h) => {
        ctx.fillStyle = '#b94827';
        ctx.fillRect(0, 0, w, h);

        const rows = 8;
        const cols = 10;
        const rw = w / cols;
        const rh = h / rows;

        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const x = c * rw;
            const y = r * rh;
            // Curved S-tile horizontal highlight & shadow
            const hGrad = ctx.createLinearGradient(x, y, x + rw, y);
            hGrad.addColorStop(0, '#8d3017');
            hGrad.addColorStop(0.32, '#db6540');
            hGrad.addColorStop(0.55, '#c64e2b');
            hGrad.addColorStop(0.85, '#9d381c');
            hGrad.addColorStop(1, '#6f220e');
            ctx.fillStyle = hGrad;
            ctx.fillRect(x, y, rw, rh);

            // Tile overlap shadow at bottom edge
            const vGrad = ctx.createLinearGradient(x, y + rh - 14, x, y + rh);
            vGrad.addColorStop(0, 'rgba(35, 10, 4, 0)');
            vGrad.addColorStop(1, 'rgba(35, 10, 4, 0.55)');
            ctx.fillStyle = vGrad;
            ctx.fillRect(x, y + rh - 14, rw, 14);

            // Glossy ceramic rim gleam
            ctx.fillStyle = 'rgba(255, 215, 190, 0.25)';
            ctx.fillRect(x + rw * 0.25, y + 3, rw * 0.35, 4);
          }
        }
      },
      maxAnisotropy,
      { repeatX: 4, repeatY: 3 },
    ),
  );

  const roofTileBump = track(
    makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        const rows = 8;
        const cols = 10;
        const rw = w / cols;
        const rh = h / rows;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const x = c * rw;
            const y = r * rh;
            const g = ctx.createLinearGradient(x, y, x + rw, y);
            g.addColorStop(0, '#282828');
            g.addColorStop(0.4, '#ececec');
            g.addColorStop(1, '#282828');
            ctx.fillStyle = g;
            ctx.fillRect(x, y, rw, rh - 2);
            ctx.fillStyle = '#101010';
            ctx.fillRect(x, y + rh - 3, rw, 3);
          }
        }
      },
      maxAnisotropy,
      { repeatX: 4, repeatY: 3, isLinear: true },
    ),
  );

  // 5. Japanese Warm Stucco Plaster Wall (Color + Subtle Bump)
  const plasterWall = track(
    makeCanvasTexture(
      512,
      512,
      (ctx, w, h) => {
        ctx.fillStyle = '#f5eedc';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 6500; i++) {
          const px = (i * 97) % w;
          const py = (i * 53 + Math.floor(i / 5) * 11) % h;
          ctx.fillStyle =
            i % 2 === 0 ? 'rgba(175, 158, 130, 0.16)' : 'rgba(255, 255, 250, 0.26)';
          ctx.fillRect(px, py, 2.5, 2.5);
        }
        // Soft ambient occlusion near top/bottom wall seams
        const ao = ctx.createLinearGradient(0, 0, 0, h);
        ao.addColorStop(0, 'rgba(90, 75, 55, 0.12)');
        ao.addColorStop(0.1, 'rgba(0,0,0,0)');
        ao.addColorStop(0.9, 'rgba(0,0,0,0)');
        ao.addColorStop(1, 'rgba(90, 75, 55, 0.14)');
        ctx.fillStyle = ao;
        ctx.fillRect(0, 0, w, h);
      },
      maxAnisotropy,
      { repeatX: 2, repeatY: 1 },
    ),
  );

  const plasterBump = track(
    makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#808080';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 4000; i++) {
          const px = (i * 73) % w;
          const py = (i * 41 + Math.floor(i / 6) * 7) % h;
          ctx.fillStyle = i % 2 === 0 ? '#989898' : '#686868';
          ctx.fillRect(px, py, 2, 2);
        }
      },
      maxAnisotropy,
      { repeatX: 2, repeatY: 1, isLinear: true },
    ),
  );

  // 6. Shoji Lattice Sliding Screen
  const shoji = track(
    makeCanvasTexture(
      256,
      512,
      (ctx, w, h) => {
        ctx.fillStyle = '#fdf8ec';
        ctx.fillRect(0, 0, w, h);
        // Subtle warm paper fibers
        for (let i = 0; i < 800; i++) {
          ctx.fillStyle = 'rgba(200,185,155,0.14)';
          ctx.fillRect((i * 59) % w, (i * 83) % h, 12, 1);
        }
        ctx.fillStyle = '#7d5029';
        ctx.fillRect(0, 0, w, 16);
        ctx.fillRect(0, h - 84, w, 84);
        ctx.fillRect(0, 0, 14, h);
        ctx.fillRect(w - 14, 0, 14, h);

        for (let x = 64; x < w; x += 64) {
          ctx.fillRect(x - 3, 0, 6, h - 84);
        }
        for (let y = 70; y < h - 84; y += 70) {
          ctx.fillRect(0, y - 3, w, 6);
        }
        // Sunken hikite pull handle
        ctx.fillStyle = '#3e230e';
        ctx.fillRect(w - 34, h * 0.52, 14, 36);
      },
      maxAnisotropy,
    ),
  );

  // 7. Authentic Japanese Fusuma Closet Door (Gold Cloud Motif + Circular Hikite Pull!)
  const fusuma = track(
    makeCanvasTexture(
      256,
      512,
      (ctx, w, h) => {
        ctx.fillStyle = '#f6efe0';
        ctx.fillRect(0, 0, w, h);
        // Subtle traditional Japanese mist bands
        ctx.fillStyle = 'rgba(210, 185, 130, 0.22)';
        ctx.fillRect(0, h * 0.62, w, 34);
        ctx.fillRect(28, h * 0.68, w - 56, 24);
        ctx.fillRect(0, h * 0.24, w * 0.72, 22);

        // Dark lacquered frame
        ctx.strokeStyle = '#3d2514';
        ctx.lineWidth = 14;
        ctx.strokeRect(7, 7, w - 14, h - 14);

        // Traditional circular sunken finger pull (hikite)
        ctx.fillStyle = '#29170b';
        ctx.beginPath();
        ctx.arc(w - 36, h * 0.52, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#b49048';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      },
      maxAnisotropy,
    ),
  );

  // 8. Detailed Japanese Suburban Asphalt Road (Color + Bump)
  const asphalt = track(
    makeCanvasTexture(
      512,
      512,
      (ctx, w, h) => {
        ctx.fillStyle = '#474f59';
        ctx.fillRect(0, 0, w, h);
        // Subtle tire track darkening
        ctx.fillStyle = 'rgba(25, 30, 36, 0.16)';
        ctx.fillRect(w * 0.24, 0, w * 0.16, h);
        ctx.fillRect(w * 0.6, 0, w * 0.16, h);
        // Mineral grain
        for (let i = 0; i < 8500; i++) {
          const x = (i * 131) % w;
          const y = (i * 71 + Math.floor(i / 7) * 19) % h;
          ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(15,20,28,0.14)';
          ctx.fillRect(x, y, 2, 2);
        }
        // Crisp Japanese white road edge lines
        ctx.fillStyle = '#eef2f6';
        ctx.fillRect(18, 0, 12, h);
        ctx.fillRect(w - 30, 0, 12, h);
        // Center dashed line
        ctx.fillStyle = '#f8fafc';
        for (let y = 16; y < h; y += 92) {
          ctx.fillRect(w / 2 - 4, y, 8, 48);
        }
      },
      maxAnisotropy,
      { repeatX: 1, repeatY: 10 },
    ),
  );

  const asphaltBump = track(
    makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#808080';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 5000; i++) {
          ctx.fillStyle = i % 2 === 0 ? '#9c9c9c' : '#646464';
          ctx.fillRect((i * 89) % w, (i * 53) % h, 2, 2);
        }
      },
      maxAnisotropy,
      { repeatX: 1, repeatY: 10, isLinear: true },
    ),
  );

  // 9. Lush Anime Suburban Grass
  const grass = track(
    makeCanvasTexture(
      512,
      512,
      (ctx, w, h) => {
        ctx.fillStyle = '#62a447';
        ctx.fillRect(0, 0, w, h);
        // Soft natural lawn mottling
        for (let p = 0; p < 45; p++) {
          const px = (p * 117) % w;
          const py = (p * 89) % h;
          ctx.fillStyle = p % 2 === 0 ? 'rgba(118, 184, 78, 0.2)' : 'rgba(65, 122, 46, 0.18)';
          ctx.beginPath();
          ctx.arc(px, py, 26 + (p % 18), 0, Math.PI * 2);
          ctx.fill();
        }
        for (let i = 0; i < 6000; i++) {
          const x = (i * 113) % w;
          const y = (i * 83 + Math.floor(i / 9) * 13) % h;
          ctx.fillStyle =
            i % 3 === 0
              ? 'rgba(155, 210, 98, 0.34)'
              : i % 3 === 1
                ? 'rgba(62, 118, 42, 0.3)'
                : 'rgba(182, 222, 120, 0.22)';
          ctx.fillRect(x, y, 3, 7);
        }
      },
      maxAnisotropy,
      { repeatX: 28, repeatY: 28 },
    ),
  );

  // 10. Japanese Cinderblock Yard Wall (Color + Bump)
  const concreteWall = track(
    makeCanvasTexture(
      512,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#cfd4dc';
        ctx.fillRect(0, 0, w, h);
        const bw = 64;
        const bh = 42;
        for (let r = 0; r < h / bh + 1; r++) {
          const offset = (r % 2) * (bw / 2);
          for (let c = -1; c < w / bw + 1; c++) {
            const bx = c * bw + offset;
            const by = r * bh;
            const shade = ((r * 7 + c * 13) % 12) - 6;
            ctx.fillStyle = `rgb(${210 + shade}, ${214 + shade}, ${220 + shade})`;
            ctx.fillRect(bx + 2, by + 2, bw - 4, bh - 4);
            ctx.strokeStyle = '#8b939e';
            ctx.lineWidth = 3;
            ctx.strokeRect(bx, by, bw, bh);
          }
        }
        // Subtle moss/weathering near ground edge
        const moss = ctx.createLinearGradient(0, h - 42, 0, h);
        moss.addColorStop(0, 'rgba(80, 105, 60, 0)');
        moss.addColorStop(1, 'rgba(72, 96, 54, 0.28)');
        ctx.fillStyle = moss;
        ctx.fillRect(0, h - 42, w, 42);
      },
      maxAnisotropy,
      { repeatX: 6, repeatY: 1 },
    ),
  );

  const concreteBump = track(
    makeCanvasTexture(
      256,
      128,
      (ctx, w, h) => {
        ctx.fillStyle = '#a0a0a0';
        ctx.fillRect(0, 0, w, h);
        const bw = 32;
        const bh = 21;
        ctx.strokeStyle = '#303030';
        ctx.lineWidth = 2;
        for (let r = 0; r < h / bh + 1; r++) {
          const offset = (r % 2) * (bw / 2);
          for (let c = -1; c < w / bw + 1; c++) {
            ctx.strokeRect(c * bw + offset, r * bh, bw, bh);
          }
        }
      },
      maxAnisotropy,
      { repeatX: 6, repeatY: 1, isLinear: true },
    ),
  );

  // 11. Kitchen Tile, Bath Mosaic, Genkan Stone, Green Rug
  const kitchenTile = track(
    makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        const s = 64;
        for (let y = 0; y < h; y += s) {
          for (let x = 0; x < w; x += s) {
            ctx.fillStyle = ((x + y) / s) % 2 === 0 ? '#fdf6e3' : '#ece0c4';
            ctx.fillRect(x, y, s, s);
            ctx.strokeStyle = 'rgba(160,145,120,0.35)';
            ctx.strokeRect(x, y, s, s);
          }
        }
      },
      maxAnisotropy,
      { repeatX: 3, repeatY: 3 },
    ),
  );

  const bathTile = track(
    makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        const s = 32;
        for (let y = 0; y < h; y += s) {
          for (let x = 0; x < w; x += s) {
            ctx.fillStyle = (x + y) % 64 === 0 ? '#dbeafe' : '#f0f9ff';
            ctx.fillRect(x + 1, y + 1, s - 2, s - 2);
            ctx.strokeStyle = '#93c5fd';
            ctx.lineWidth = 2;
            ctx.strokeRect(x, y, s, s);
          }
        }
      },
      maxAnisotropy,
      { repeatX: 3, repeatY: 3 },
    ),
  );

  const genkanTile = track(
    makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        const s = 64;
        for (let y = 0; y < h; y += s) {
          for (let x = 0; x < w; x += s) {
            ctx.fillStyle = (x / s + y / s) % 2 === 0 ? '#9e9285' : '#8b8073';
            ctx.fillRect(x + 2, y + 2, s - 4, s - 4);
            ctx.strokeStyle = '#63594f';
            ctx.lineWidth = 3;
            ctx.strokeRect(x, y, s, s);
          }
        }
      },
      maxAnisotropy,
      { repeatX: 2, repeatY: 2 },
    ),
  );

  const greenRug = track(
    makeCanvasTexture(
      512,
      512,
      (ctx, w, h) => {
        ctx.fillStyle = '#589e64';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#3a7243';
        ctx.lineWidth = 20;
        ctx.strokeRect(16, 16, w - 32, h - 32);
        ctx.strokeStyle = '#89c994';
        ctx.lineWidth = 6;
        ctx.strokeRect(36, 36, w - 72, h - 72);
        for (let i = 0; i < 4000; i++) {
          ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,40,10,0.07)';
          ctx.fillRect((i * 89) % w, (i * 61) % h, 3, 3);
        }
      },
      maxAnisotropy,
    ),
  );

  // 12. Detailed Props: Nameplate, CRT TV, 0-Point Test, Calendar, Scroll, Clock, Shop Sign, Vending Machine
  const nameplate = track(
    makeCanvasTexture(
      256,
      128,
      (ctx, w, h) => {
        ctx.fillStyle = '#e7d5b4';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#5c3a21';
        ctx.lineWidth = 10;
        ctx.strokeRect(5, 5, w - 10, h - 10);
        ctx.fillStyle = '#1e1b18';
        ctx.font = 'bold 56px serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('野 比', w / 2, h * 0.44);
        ctx.font = 'bold 19px sans-serif';
        ctx.fillStyle = '#5c3a21';
        ctx.fillText('NOBI RESIDENCE', w / 2, h * 0.82);
      },
      maxAnisotropy,
    ),
  );

  const tvScreen = track(
    makeCanvasTexture(
      256,
      192,
      (ctx, w, h) => {
        const grad = ctx.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, '#38bdf8');
        grad.addColorStop(0.58, '#bae6fd');
        grad.addColorStop(0.6, '#4ade80');
        grad.addColorStop(1, '#16a34a');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(198, 42, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(65, 50, 18, 0, Math.PI * 2);
        ctx.arc(88, 46, 22, 0, Math.PI * 2);
        ctx.arc(112, 52, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,0.09)';
        for (let y = 0; y < h; y += 4) {
          ctx.fillRect(0, y, w, 1.5);
        }
      },
      maxAnisotropy,
    ),
  );

  const testPaper = track(
    makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#fffef9';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#334155';
        for (let y = 40; y < h - 24; y += 26) {
          ctx.fillRect(28, y, w - 56, 3);
        }
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.ellipse(190, 72, 24, 34, 0.1, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(156, 114, 70, 5);
        ctx.fillRect(156, 124, 70, 5);
      },
      maxAnisotropy,
    ),
  );

  const calendar = track(
    makeCanvasTexture(
      256,
      320,
      (ctx, w, h) => {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#0ea5e9';
        ctx.fillRect(0, 0, w, 96);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 46px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('AUGUST', w / 2, 64);
        for (let r = 0; r < 5; r++) {
          for (let c = 0; c < 7; c++) {
            ctx.fillStyle = c === 0 ? '#ef4444' : '#334155';
            ctx.fillRect(20 + c * 32, 124 + r * 34, 18, 14);
          }
        }
      },
      maxAnisotropy,
    ),
  );

  const scrollArt = track(
    makeCanvasTexture(
      256,
      512,
      (ctx, w, h) => {
        ctx.fillStyle = '#d6c3a5';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#f8f3e6';
        ctx.fillRect(26, 48, w - 52, h - 96);
        ctx.fillStyle = '#334155';
        ctx.beginPath();
        ctx.moveTo(40, 340);
        ctx.lineTo(128, 175);
        ctx.lineTo(216, 340);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(100, 228);
        ctx.lineTo(128, 175);
        ctx.lineTo(156, 228);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.arc(178, 130, 18, 0, Math.PI * 2);
        ctx.fill();
      },
      maxAnisotropy,
    ),
  );

  const schoolClock = track(
    makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.arc(w / 2, h / 2, w / 2 - 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 12;
        ctx.stroke();
        for (let i = 0; i < 12; i++) {
          const ang = (i / 12) * Math.PI * 2;
          ctx.save();
          ctx.translate(w / 2, h / 2);
          ctx.rotate(ang);
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(-4, -w / 2 + 22, 8, 20);
          ctx.restore();
        }
        ctx.strokeStyle = '#0f172a';
        ctx.lineCap = 'round';
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.moveTo(w / 2, h / 2);
        ctx.lineTo(w / 2 + 56, h / 2 + 8);
        ctx.stroke();
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(w / 2, h / 2);
        ctx.lineTo(w / 2, h / 2 - 78);
        ctx.stroke();
      },
      maxAnisotropy,
    ),
  );

  const godaSign = track(
    makeCanvasTexture(
      512,
      128,
      (ctx, w, h) => {
        ctx.fillStyle = '#fef3c7';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#ea580c';
        ctx.lineWidth = 12;
        ctx.strokeRect(6, 6, w - 12, h - 12);
        ctx.fillStyle = '#9a3412';
        ctx.font = 'bold 46px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('剛田商店 · GODA GOODS', w / 2, h / 2);
      },
      maxAnisotropy,
    ),
  );

  const vendingFront = track(
    makeCanvasTexture(
      256,
      512,
      (ctx, w, h) => {
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(0, 0, w, 72);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 28px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('DRINKS', w / 2, 46);
        // Illuminated drink display rows
        ctx.fillStyle = '#e0f2fe';
        ctx.fillRect(18, 88, w - 36, 220);
        const canCols = ['#ef4444', '#22c55e', '#3b82f6', '#f59e0b', '#ec4899', '#06b6d4'];
        for (let row = 0; row < 3; row++) {
          for (let col = 0; col < 6; col++) {
            ctx.fillStyle = canCols[(row * 3 + col) % canCols.length];
            ctx.fillRect(26 + col * 34, 102 + row * 70, 22, 42);
            ctx.fillStyle = '#0f172a';
            ctx.fillRect(26 + col * 34, 148 + row * 70, 22, 10);
          }
        }
        // Pickup slot
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(24, 380, w - 48, 82);
      },
      maxAnisotropy,
    ),
  );

  return {
    tatami,
    tatamiBump,
    woodFloor,
    woodFloorBump,
    woodSiding,
    woodSidingBump,
    roofTile,
    roofTileBump,
    plasterWall,
    plasterBump,
    shoji,
    fusuma,
    asphalt,
    asphaltBump,
    grass,
    concreteWall,
    concreteBump,
    kitchenTile,
    bathTile,
    genkanTile,
    greenRug,
    nameplate,
    tvScreen,
    testPaper,
    calendar,
    scrollArt,
    schoolClock,
    godaSign,
    vendingFront,
    dispose: () => {
      for (const tex of created) {
        tex.dispose();
      }
    },
  };
}
