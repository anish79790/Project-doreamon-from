import * as THREE from 'three';
import { PALETTE } from './config';
import { makeAnimeToonMaterial } from './shared/animeCelShading';

/**
 * Procedural HD Canvas Textures + Semi-Realistic Anime PBR-Cel Material System.
 * Zero external image/texture assets.
 */
export class MaterialLibrary {
  public readonly gradientMap: THREE.DataTexture;
  public readonly outlineMaterial: THREE.MeshBasicMaterial;
  private readonly textures: THREE.Texture[] = [];
  private readonly materials: Map<string, THREE.Material> = new Map();
  private readonly maxAnisotropy: number;

  constructor(maxAnisotropy = 4) {
    this.maxAnisotropy = Math.min(8, Math.max(1, maxAnisotropy));

    // Soft 3-step warm pastel toon gradient ramp (gentle shadow -> midtone -> sunlit)
    const colors = new Uint8Array([
      182, 178, 174, 255,
      226, 224, 220, 255,
      255, 255, 255, 255,
    ]);
    const grad = new THREE.DataTexture(colors, 3, 1, THREE.RGBAFormat);
    grad.minFilter = THREE.NearestFilter;
    grad.magFilter = THREE.NearestFilter;
    grad.generateMipmaps = false;
    grad.needsUpdate = true;
    this.gradientMap = grad;
    this.textures.push(grad);

    // Thin dark anime ink outline (inverted hull BackSide)
    this.outlineMaterial = new THREE.MeshBasicMaterial({
      color: new THREE.Color(PALETTE.outline),
      side: THREE.BackSide,
    });
    this.materials.set('__outline', this.outlineMaterial);
  }

  private registerTex(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = this.maxAnisotropy;
    tex.needsUpdate = true;
    this.textures.push(tex);
    return tex;
  }

  private getOrCreate(key: string, factory: () => THREE.Material): THREE.Material {
    let mat = this.materials.get(key);
    if (!mat) {
      mat = factory();
      this.materials.set(key, mat);
    }
    return mat;
  }

  /** Semi-realistic anime PBR-Cel matte/satin material */
  public toon(color: string, keySuffix = ''): THREE.MeshStandardMaterial {
    const key = `toon:${color}:${keySuffix}`;
    const isMetal = /rail|steel|chrome|pole|metal|bell|rim|truss|cat|spoke/i.test(keySuffix);
    const isGloss = /bikeFrame|car|lacquer|glass|lamp/i.test(keySuffix);
    return this.getOrCreate(key, () =>
      makeAnimeToonMaterial({
        color: new THREE.Color(color),
        roughness: isMetal ? 0.34 : isGloss ? 0.36 : 0.74,
        metalness: isMetal ? 0.62 : isGloss ? 0.16 : 0.04,
      })
    ) as THREE.MeshStandardMaterial;
  }

  /** Double-sided PBR-Cel material (for canopies, thin curtains, foliage planes) */
  public toonDouble(color: string): THREE.MeshStandardMaterial {
    const key = `toonDouble:${color}`;
    return this.getOrCreate(key, () =>
      makeAnimeToonMaterial({
        color: new THREE.Color(color),
        roughness: 0.78,
        metalness: 0.02,
        side: THREE.DoubleSide,
      })
    ) as THREE.MeshStandardMaterial;
  }

  /** HD Plaster wall material with crisp stucco grain & subtle architectural panel seams */
  public plasterWall(color: string): THREE.MeshStandardMaterial {
    const key = `plaster:${color}`;
    return this.getOrCreate(key, () => {
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 512;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 512, 512);

      // Fine warm/cool hand-troweled plaster mottling
      for (let i = 0; i < 1600; i++) {
        const x = (i * 137 + (i >> 2) * 31) % 512;
        const y = (i * 223 + (i >> 3) * 19) % 512;
        const r = 2 + (i % 6);
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.055)' : 'rgba(55,42,28,0.048)';
        ctx.fillRect(x, y, r, r);
      }

      // Subtle architectural stucco joints & light rain patina near top/bottom
      ctx.strokeStyle = 'rgba(65,52,40,0.085)';
      ctx.lineWidth = 1.5;
      for (let y = 64; y < 512; y += 64) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(512, y);
        ctx.stroke();
      }

      const tex = this.registerTex(c, 2, 2);
      return makeAnimeToonMaterial({
        map: tex,
        roughness: 0.82,
        metalness: 0.02,
      });
    }) as THREE.MeshStandardMaterial;
  }

  /** HD Roof tile stripes (Japanese kawara / glazed clay tile look) */
  public roofTiles(color: string): THREE.MeshStandardMaterial {
    const key = `roof:${color}`;
    return this.getOrCreate(key, () => {
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 512;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 512, 512);

      // Curved kawara rib channels with specular ridge & trough shading
      for (let x = 0; x < 512; x += 24) {
        const g = ctx.createLinearGradient(x, 0, x + 24, 0);
        g.addColorStop(0.0, 'rgba(0,0,0,0.22)');
        g.addColorStop(0.22, 'rgba(255,255,255,0.14)');
        g.addColorStop(0.65, 'rgba(0,0,0,0.04)');
        g.addColorStop(1.0, 'rgba(0,0,0,0.20)');
        ctx.fillStyle = g;
        ctx.fillRect(x, 0, 24, 512);
      }
      // Horizontal overlapping tile courses
      for (let y = 0; y < 512; y += 36) {
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.fillRect(0, y, 512, 3);
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        ctx.fillRect(0, y + 3, 512, 2);
      }

      const tex = this.registerTex(c, 2, 2);
      return makeAnimeToonMaterial({
        map: tex,
        roughness: 0.56,
        metalness: 0.08,
      });
    }) as THREE.MeshStandardMaterial;
  }

  /** HD Dark Japanese cedar wood slats (traditional houses, sheds, trim) */
  public woodSlats(baseColor: string = PALETTE.woodDark): THREE.MeshStandardMaterial {
    const key = `woodSlats:${baseColor}`;
    return this.getOrCreate(key, () => {
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 512;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = baseColor;
      ctx.fillRect(0, 0, 512, 512);

      for (let y = 0; y < 512; y += 32) {
        ctx.fillStyle = y % 64 === 0 ? 'rgba(0,0,0,0.10)' : 'rgba(255,255,255,0.04)';
        ctx.fillRect(0, y, 512, 32);
        // Subtle wood fiber grain lines
        for (let g = 0; g < 6; g++) {
          ctx.fillStyle = g % 2 === 0 ? 'rgba(30,16,6,0.08)' : 'rgba(255,235,205,0.04)';
          ctx.fillRect(0, y + 4 + g * 4, 512, 1.5);
        }
        ctx.fillStyle = 'rgba(18,10,4,0.30)';
        ctx.fillRect(0, y + 29, 512, 3);
      }
      for (let x = 0; x < 512; x += 128) {
        ctx.fillStyle = 'rgba(22,12,6,0.24)';
        ctx.fillRect(x, 0, 6, 512);
      }

      const tex = this.registerTex(c, 2, 2);
      return makeAnimeToonMaterial({
        map: tex,
        roughness: 0.72,
        metalness: 0.03,
      });
    }) as THREE.MeshStandardMaterial;
  }

  public roofTile(color: string): THREE.MeshStandardMaterial {
    return this.roofTiles(color);
  }

  public woodSiding(baseColor: string = PALETTE.woodDark): THREE.MeshStandardMaterial {
    return this.woodSlats(baseColor);
  }

  /** HD Concrete block wall pattern */
  public concreteBlock(color: string = PALETTE.blockWall): THREE.MeshStandardMaterial {
    const key = `blockWall:${color}`;
    return this.getOrCreate(key, () => {
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 512;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 512, 512);

      const rowH = 64;
      const colW = 128;
      ctx.strokeStyle = 'rgba(72,68,62,0.34)';
      ctx.lineWidth = 4;

      for (let row = 0; row < 8; row++) {
        const y = row * rowH;
        const offset = (row % 2) * (colW / 2);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(512, y);
        ctx.stroke();

        for (let x = -offset; x <= 512; x += colW) {
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x, y + rowH);
          ctx.stroke();

          const shade = ((row * 7 + x * 3) % 4) * 0.022;
          ctx.fillStyle = `rgba(55,52,46,${shade})`;
          ctx.fillRect(x + 3, y + 3, colW - 6, rowH - 6);
        }
      }
      // Fine concrete aggregate speckle
      for (let i = 0; i < 1400; i++) {
        const x = (i * 97) % 512;
        const y = (i * 193) % 512;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(40,38,34,0.06)';
        ctx.fillRect(x, y, 2, 2);
      }

      const tex = this.registerTex(c, 3, 1.5);
      return makeAnimeToonMaterial({
        map: tex,
        roughness: 0.86,
        metalness: 0.02,
      });
    }) as THREE.MeshStandardMaterial;
  }

  /** HD Asphalt aggregate road texture */
  public asphalt(): THREE.MeshStandardMaterial {
    return this.getOrCreate('asphalt', () => {
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 512;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = PALETTE.asphalt;
      ctx.fillRect(0, 0, 512, 512);

      for (let i = 0; i < 4200; i++) {
        const x = (i * 107 + (i >> 3) * 37) % 512;
        const y = (i * 199 + (i >> 2) * 53) % 512;
        ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(45,48,58,0.10)';
        ctx.fillRect(x, y, 2, 2);
      }

      const tex = this.registerTex(c, 8, 8);
      return makeAnimeToonMaterial({
        map: tex,
        roughness: 0.88,
        metalness: 0.03,
      });
    }) as THREE.MeshStandardMaterial;
  }

  /** Semi-realistic reflective anime window glass with sky gradient & sheen */
  public windowGlass(tint: string = PALETTE.windowGlass): THREE.MeshStandardMaterial {
    const key = `glass:${tint}`;
    return this.getOrCreate(key, () => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      const ctx = c.getContext('2d')!;
      const grad = ctx.createLinearGradient(0, 0, 256, 256);
      grad.addColorStop(0, '#c0dff5');
      grad.addColorStop(0.52, tint);
      grad.addColorStop(1, '#5d84a6');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);

      ctx.fillStyle = 'rgba(255,255,255,0.34)';
      ctx.beginPath();
      ctx.moveTo(36, 0);
      ctx.lineTo(88, 0);
      ctx.lineTo(0, 88);
      ctx.lineTo(0, 36);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(116, 0);
      ctx.lineTo(142, 0);
      ctx.lineTo(0, 142);
      ctx.lineTo(0, 116);
      ctx.closePath();
      ctx.fill();

      const tex = this.registerTex(c, 1, 1);
      return new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.14,
        metalness: 0.22,
        envMapIntensity: 1.15,
      });
    }) as THREE.MeshStandardMaterial;
  }

  /** Dirt & sparse grass texture (Empty Lot & Schoolyard) */
  public dirtGround(baseColor: string = PALETTE.dirt, sparseGrass = true): THREE.MeshStandardMaterial {
    const key = `dirt:${baseColor}:${sparseGrass}`;
    return this.getOrCreate(key, () => {
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 512;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = baseColor;
      ctx.fillRect(0, 0, 512, 512);

      for (let i = 0; i < 2000; i++) {
        const x = (i * 137) % 512;
        const y = (i * 229) % 512;
        const r = 1 + (i % 4);
        ctx.fillStyle = i % 2 === 0 ? 'rgba(110,76,34,0.09)' : 'rgba(255,244,210,0.09)';
        ctx.fillRect(x, y, r, r);
      }

      if (sparseGrass) {
        for (let i = 0; i < 36; i++) {
          const x = (i * 151 + 30) % 472 + 20;
          const y = (i * 107 + 25) % 472 + 20;
          ctx.fillStyle = 'rgba(118,178,82,0.42)';
          ctx.beginPath();
          ctx.arc(x, y, 8 + (i % 10), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      const tex = this.registerTex(c, 3, 3);
      return makeAnimeToonMaterial({
        map: tex,
        roughness: 0.90,
        metalness: 0.01,
      });
    }) as THREE.MeshStandardMaterial;
  }

  /** Lush anime meadow grass texture */
  public grassGround(color: string = PALETTE.grass): THREE.MeshStandardMaterial {
    const key = `grass:${color}`;
    return this.getOrCreate(key, () => {
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 512;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 512, 512);

      for (let i = 0; i < 1400; i++) {
        const x = (i * 97) % 512;
        const y = (i * 163) % 512;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(58,125,48,0.16)' : 'rgba(190,235,112,0.14)';
        ctx.fillRect(x, y, 5, 2);
      }

      const tex = this.registerTex(c, 12, 12);
      return makeAnimeToonMaterial({
        map: tex,
        roughness: 0.88,
        metalness: 0.01,
      });
    }) as THREE.MeshStandardMaterial;
  }

  private waterDiffuseTex: THREE.Texture | null = null;
  private waterBumpTex: THREE.Texture | null = null;

  /** Realistic shimmering animated PBR river & moat water with caustic highlights and scrolling ripples */
  public water(): THREE.Material {
    return this.getOrCreate('water', () => {
      if (typeof document === 'undefined') {
        return new THREE.MeshStandardMaterial({
          color: '#3f9bc9',
          roughness: 0.16,
          metalness: 0.15,
          transparent: true,
          opacity: 0.88,
        });
      }

      // 1. Rich 512x512 procedural river diffuse texture with depth currents, turquoise shimmer & sunlit caustic lace
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 512;
      const ctx = c.getContext('2d')!;
      const bg = ctx.createLinearGradient(0, 0, 0, 512);
      bg.addColorStop(0.0, '#3a90bf');
      bg.addColorStop(0.25, '#4ba5d2');
      bg.addColorStop(0.5, '#3486b5');
      bg.addColorStop(0.75, '#4da8d4');
      bg.addColorStop(1.0, '#3a90bf');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 512, 512);

      // Soft translucent current bands
      for (let i = 0; i < 42; i++) {
        const y = (i / 42) * 512;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(130, 218, 248, 0.14)' : 'rgba(22, 82, 122, 0.14)';
        ctx.beginPath();
        ctx.moveTo(0, y);
        for (let x = 0; x <= 512; x += 32) {
          ctx.lineTo(x, y + Math.sin((x / 512) * Math.PI * 4 + i * 0.9) * 8);
        }
        ctx.lineTo(512, y + 12);
        ctx.lineTo(0, y + 12);
        ctx.closePath();
        ctx.fill();
      }

      // Shimmering Voronoi-like caustic web & sunlit wave glints
      ctx.strokeStyle = 'rgba(220, 248, 255, 0.24)';
      ctx.lineWidth = 2.2;
      for (let i = 0; i < 64; i++) {
        const cx = ((i * 89) % 512);
        const cy = ((i * 53) % 512);
        const rx = 24 + (i % 5) * 9;
        const ry = 10 + (i % 4) * 5;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, (i % 3 - 1) * 0.22, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
      ctx.lineWidth = 2.0;
      for (let i = 0; i < 46; i++) {
        const x = (i * 73) % 480;
        const y = (i * 41) % 496 + 8;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + 18, y - 4, x + 38, y + 1);
        ctx.stroke();
      }

      // 2. Seamless 512x512 greyscale ripple height/bump map for realistic moving specular reflection
      const b = document.createElement('canvas');
      b.width = 512;
      b.height = 512;
      const bctx = b.getContext('2d')!;
      bctx.fillStyle = '#808080';
      bctx.fillRect(0, 0, 512, 512);
      for (let y = 0; y < 512; y += 4) {
        for (let x = 0; x < 512; x += 4) {
          const u = (x / 512) * Math.PI * 2;
          const v = (y / 512) * Math.PI * 2;
          const w1 = Math.sin(u * 4 + Math.cos(v * 3) * 1.1);
          const w2 = Math.cos(v * 6 - Math.sin(u * 3) * 0.9);
          const w3 = Math.sin((u + v) * 7) * 0.45;
          const val = Math.max(0, Math.min(255, Math.round(128 + (w1 + w2 + w3) * 34)));
          bctx.fillStyle = `rgb(${val},${val},${val})`;
          bctx.fillRect(x, y, 4, 4);
        }
      }

      const diffTex = this.registerTex(c, 8, 4);
      diffTex.anisotropy = 8;
      const bumpTex = this.registerTex(b, 12, 6);
      bumpTex.colorSpace = THREE.NoColorSpace;
      this.waterDiffuseTex = diffTex;
      this.waterBumpTex = bumpTex;

      return new THREE.MeshPhysicalMaterial({
        map: diffTex,
        bumpMap: bumpTex,
        bumpScale: 0.14,
        color: '#6dc4e8',
        emissive: new THREE.Color('#134663'),
        emissiveIntensity: 0.22,
        roughness: 0.14,
        metalness: 0.12,
        clearcoat: 0.85,
        clearcoatRoughness: 0.12,
        reflectivity: 0.9,
        transparent: true,
        opacity: 0.88,
      });
    });
  }

  /** Animates river & moat water ripple currents each frame */
  public updateWater(elapsed: number): void {
    if (this.waterDiffuseTex) {
      this.waterDiffuseTex.offset.set(elapsed * 0.055, Math.sin(elapsed * 0.4) * 0.025);
    }
    if (this.waterBumpTex) {
      this.waterBumpTex.offset.set(-elapsed * 0.085, elapsed * 0.042);
    }
  }

  /** Striped shop awning material */
  public stripedAwning(colorA: string, colorB = '#faf6ee'): THREE.MeshStandardMaterial {
    const key = `awning:${colorA}:${colorB}`;
    return this.getOrCreate(key, () => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      const ctx = c.getContext('2d')!;
      for (let x = 0; x < 256; x += 32) {
        ctx.fillStyle = (x / 32) % 2 === 0 ? colorA : colorB;
        ctx.fillRect(x, 0, 32, 256);
      }
      const tex = this.registerTex(c, 2, 1);
      return makeAnimeToonMaterial({
        map: tex,
        roughness: 0.78,
        metalness: 0.02,
      });
    }) as THREE.MeshStandardMaterial;
  }

  /** Railway gravel ballast */
  public gravel(): THREE.MeshStandardMaterial {
    return this.getOrCreate('gravel', () => {
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 512;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#a89f93';
      ctx.fillRect(0, 0, 512, 512);

      for (let i = 0; i < 4800; i++) {
        const x = (i * 73 + (i >> 3) * 29) % 512;
        const y = (i * 149 + (i >> 2) * 43) % 512;
        ctx.fillStyle = i % 3 === 0 ? '#877e73' : i % 3 === 1 ? '#c7bfb4' : '#6d645a';
        ctx.fillRect(x, y, 4, 4);
      }

      const tex = this.registerTex(c, 2, 16);
      return makeAnimeToonMaterial({
        map: tex,
        roughness: 0.92,
        metalness: 0.02,
      });
    }) as THREE.MeshStandardMaterial;
  }

  /** Painted Japanese "止まれ" road stop sign decal */
  public tomareMarking(): THREE.MeshBasicMaterial {
    return this.getOrCreate('tomare', () => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      const ctx = c.getContext('2d')!;
      ctx.clearRect(0, 0, 256, 256);

      // White stop bar
      ctx.fillStyle = '#f4f4f6';
      ctx.fillRect(16, 18, 224, 24);

      // Triangle + Kanji
      ctx.font = 'bold 46px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('止まれ', 128, 128);

      const tex = this.registerTex(c, 1, 1);
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      return new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
      });
    }) as THREE.MeshBasicMaterial;
  }

  /** School clock tower face */
  public clockFace(): THREE.MeshBasicMaterial {
    return this.getOrCreate('clockFace', () => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#fdfaf2';
      ctx.beginPath();
      ctx.arc(128, 128, 120, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 10;
      ctx.strokeStyle = '#3b3530';
      ctx.stroke();

      for (let i = 0; i < 12; i++) {
        const ang = (i / 12) * Math.PI * 2;
        ctx.strokeStyle = '#2b2622';
        ctx.lineWidth = i % 3 === 0 ? 7 : 3;
        ctx.beginPath();
        ctx.moveTo(128 + Math.cos(ang) * 86, 128 + Math.sin(ang) * 86);
        ctx.lineTo(128 + Math.cos(ang) * 106, 128 + Math.sin(ang) * 106);
        ctx.stroke();
      }
      // 8:20 morning school time
      ctx.strokeStyle = '#2b2622';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(128, 128);
      ctx.lineTo(74, 152);
      ctx.stroke();
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(128, 128);
      ctx.lineTo(192, 162);
      ctx.stroke();

      const tex = this.registerTex(c, 1, 1);
      return new THREE.MeshBasicMaterial({ map: tex });
    }) as THREE.MeshBasicMaterial;
  }

  /** Custom signboard canvas texture (Goda Store, shops, station) */
  public signboard(text: string, bg: string, fg: string, border = '#3a2d24'): THREE.MeshStandardMaterial {
    const key = `sign:${text}:${bg}:${fg}`;
    return this.getOrCreate(key, () => {
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 128;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 512, 128);
      ctx.strokeStyle = border;
      ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, 502, 118);

      ctx.fillStyle = fg;
      ctx.font = 'bold 52px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, 256, 66);

      const tex = this.registerTex(c, 1, 1);
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      return makeAnimeToonMaterial({
        map: tex,
        roughness: 0.45,
        metalness: 0.08,
      });
    }) as THREE.MeshStandardMaterial;
  }

  /** Vending machine front face (red or blue) */
  public vendingFront(bodyColor: string): THREE.MeshStandardMaterial {
    const key = `vend:${bodyColor}`;
    return this.getOrCreate(key, () => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 512;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = bodyColor;
      ctx.fillRect(0, 0, 256, 512);

      // Display window
      ctx.fillStyle = '#eef4fa';
      ctx.fillRect(24, 32, 208, 232);
      const canColors = ['#e04b3b', '#3b9be0', '#48b863', '#f2bd3a', '#f07ea5'];
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 5; col++) {
          ctx.fillStyle = canColors[(row * 5 + col) % canColors.length];
          ctx.fillRect(36 + col * 38, 52 + row * 68, 24, 40);
          ctx.fillStyle = 'rgba(255,255,255,0.45)';
          ctx.fillRect(40 + col * 38, 54 + row * 68, 6, 36);
        }
        ctx.fillStyle = '#333';
        ctx.fillRect(28, 100 + row * 68, 200, 8);
      }

      // Coin slot & pickup tray
      ctx.fillStyle = '#d6dce3';
      ctx.fillRect(176, 292, 52, 56);
      ctx.fillStyle = '#252930';
      ctx.fillRect(28, 384, 200, 88);

      const tex = this.registerTex(c, 1, 1);
      return makeAnimeToonMaterial({
        map: tex,
        roughness: 0.36,
        metalness: 0.16,
      });
    }) as THREE.MeshStandardMaterial;
  }

  /** Yellow/black hazard stripe texture for railway crossing bars */
  public hazardStripe(): THREE.MeshStandardMaterial {
    return this.getOrCreate('hazard', () => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 64;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#f2cc38';
      ctx.fillRect(0, 0, 256, 64);
      ctx.fillStyle = '#262422';
      for (let x = -64; x < 320; x += 48) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + 24, 0);
        ctx.lineTo(x + 48, 64);
        ctx.lineTo(x + 24, 64);
        ctx.closePath();
        ctx.fill();
      }
      const tex = this.registerTex(c, 3, 1);
      return makeAnimeToonMaterial({
        map: tex,
        roughness: 0.55,
        metalness: 0.12,
      });
    }) as THREE.MeshStandardMaterial;
  }

  /** High-detail Japanese railway timetable sheet (Weekday / Holiday schedule grid) */
  public stationTimetable(): THREE.MeshStandardMaterial {
    return this.getOrCreate('stationTimetable', () => {
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 512;
      const ctx = c.getContext('2d')!;

      // Clean ivory paper backdrop with fine border
      ctx.fillStyle = '#f9f6ee';
      ctx.fillRect(0, 0, 512, 512);
      ctx.strokeStyle = '#23374d';
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, 504, 504);

      // Header band
      ctx.fillStyle = '#1b3654';
      ctx.fillRect(10, 10, 492, 62);
      ctx.fillStyle = '#f0c83b';
      ctx.fillRect(10, 72, 492, 6);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 22px "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('月見台駅  時刻表', 24, 38);
      ctx.fillStyle = '#b9d4f2';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText('TSUKIMIDAI STA.  TIMETABLE · TRACK 1', 24, 60);

      // Direction badge
      ctx.fillStyle = '#2f6da8';
      ctx.fillRect(362, 20, 128, 40);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('新宿・都心方面', 426, 37);
      ctx.font = '11px sans-serif';
      ctx.fillText('For Shinjuku', 426, 53);

      // Column headers: Hour | Weekday | Weekend/Holiday
      ctx.fillStyle = '#334e6b';
      ctx.fillRect(18, 86, 48, 28);
      ctx.fillStyle = '#2b6cb0';
      ctx.fillRect(68, 86, 214, 28);
      ctx.fillStyle = '#c85b2c';
      ctx.fillRect(284, 86, 210, 28);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText('時', 42, 105);
      ctx.fillText('平日  WEEKDAY', 175, 105);
      ctx.fillText('土・休日  HOLIDAY', 389, 105);

      const rows: Array<[string, string[], string[]]> = [
        ['05', ['18', '44'], ['22', '50']],
        ['06', ['05', '19*', '34', '51'], ['12', '38', '58']],
        ['07', ['04', '14*', '26', '38*', '50'], ['10', '28', '48']],
        ['08', ['02*', '13', '24*', '36', '48*', '58'], ['06', '24*', '44']],
        ['09', ['11', '26*', '42', '57'], ['08', '30', '52*']],
        ['10', ['14', '33*', '52'], ['15', '38', '58']],
        ['12', ['12', '32*', '52'], ['15', '39', '59']],
        ['15', ['10', '28*', '46'], ['14', '36', '56']],
        ['17', ['08', '22*', '37', '51*'], ['12', '32*', '52']],
        ['18', ['04', '14', '22*', '35', '49*'], ['11', '28*', '47']],
        ['19', ['03', '18*', '34', '50'], ['09', '29*', '49']],
        ['21', ['10', '31*', '53'], ['14', '38', '58']],
        ['23', ['08', '26', '42!'], ['10', '35!']],
      ];

      let y = 116;
      const rowH = 26;
      rows.forEach(([hr, wk, hol], idx) => {
        ctx.fillStyle = idx % 2 === 0 ? '#ffffff' : '#eef3f8';
        ctx.fillRect(18, y, 476, rowH);
        ctx.fillStyle = '#dce4ed';
        ctx.fillRect(18, y, 48, rowH);
        ctx.strokeStyle = '#cfd8e3';
        ctx.lineWidth = 1;
        ctx.strokeRect(18, y, 476, rowH);

        ctx.fillStyle = '#1b2c3d';
        ctx.font = 'bold 14px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(hr, 42, y + 18);

        const drawTimes = (list: string[], startX: number) => {
          ctx.textAlign = 'left';
          let cx = startX;
          for (const item of list) {
            const isExpress = item.endsWith('*');
            const isLast = item.endsWith('!');
            const clean = item.replace(/[*!]/g, '');
            if (isExpress) {
              ctx.fillStyle = '#c9342e';
              ctx.fillRect(cx - 2, y + 4, 24, 18);
              ctx.fillStyle = '#ffffff';
            } else if (isLast) {
              ctx.fillStyle = '#1d3557';
              ctx.fillRect(cx - 2, y + 4, 24, 18);
              ctx.fillStyle = '#ffd166';
            } else {
              ctx.fillStyle = '#202b36';
            }
            ctx.font = isExpress || isLast ? 'bold 13px monospace' : '13px monospace';
            ctx.fillText(clean, cx, y + 18);
            cx += 33;
          }
        };

        drawTimes(wk, 76);
        drawTimes(hol, 294);
        y += rowH;
      });

      // Legend footer
      ctx.fillStyle = '#e7edf4';
      ctx.fillRect(18, 462, 476, 34);
      ctx.fillStyle = '#c9342e';
      ctx.fillRect(28, 470, 16, 16);
      ctx.fillStyle = '#1f2b38';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('急行 Express', 50, 483);

      ctx.fillStyle = '#202b36';
      ctx.fillRect(160, 470, 16, 16);
      ctx.fillText('各駅停車 Local', 182, 483);

      ctx.fillStyle = '#1d3557';
      ctx.fillRect(310, 470, 16, 16);
      ctx.fillStyle = '#1f2b38';
      ctx.fillText('終電 Last Train 23:42', 332, 483);

      const tex = this.registerTex(c, 1, 1);
      return makeAnimeToonMaterial({
        map: tex,
        roughness: 0.32,
        metalness: 0.05,
        emissive: new THREE.Color('#fff9eb'),
        emissiveIntensity: 0.14,
      });
    }) as THREE.MeshStandardMaterial;
  }

  /** Dark backlit LED Train Departure Matrix Board (visible in concourse & platform) */
  public stationDepartureLed(): THREE.MeshStandardMaterial {
    return this.getOrCreate('stationDepartureLed', () => {
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 256;
      const ctx = c.getContext('2d')!;

      // Brushed charcoal bezel & matte obsidian LED panel
      ctx.fillStyle = '#1e242c';
      ctx.fillRect(0, 0, 512, 256);
      ctx.fillStyle = '#0c1016';
      ctx.fillRect(12, 12, 488, 232);

      // Top header bar
      ctx.fillStyle = '#1d3a5c';
      ctx.fillRect(16, 16, 480, 40);
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 19px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('発車案内  NEXT DEPARTURES', 28, 43);
      ctx.fillStyle = '#f0c83b';
      ctx.textAlign = 'right';
      ctx.font = 'bold 15px monospace';
      ctx.fillText('TRACK 1 · 18:12', 482, 42);

      const rows = [
        { tag: '先発', color: '#ffae2b', time: '18:14', kind: '普通 LOCAL', dest: '新宿  Shinjuku', track: '1番線' },
        { tag: '次発', color: '#5be384', time: '18:22', kind: '急行 EXPRESS', dest: '新曙  Shin-Akebono', track: '1番線' },
        { tag: '次々発', color: '#ffd166', time: '18:35', kind: '各停 LOCAL', dest: '月見台西 West', track: '1番線' },
      ];

      rows.forEach((r, i) => {
        const ry = 66 + i * 56;
        ctx.fillStyle = '#141b24';
        ctx.fillRect(18, ry, 476, 48);
        ctx.strokeStyle = '#253140';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(18, ry, 476, 48);

        // Tag pill
        ctx.fillStyle = '#202a36';
        ctx.fillRect(24, ry + 8, 66, 32);
        ctx.fillStyle = r.color;
        ctx.font = 'bold 15px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(r.tag, 57, ry + 30);

        // Departure time
        ctx.textAlign = 'left';
        ctx.font = 'bold 24px monospace';
        ctx.fillStyle = r.color;
        ctx.fillText(r.time, 102, ry + 33);

        // Service badge
        ctx.fillStyle = i === 1 ? '#b8322c' : '#26547c';
        ctx.fillRect(188, ry + 9, 104, 30);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(r.kind, 240, ry + 29);

        // Destination
        ctx.textAlign = 'left';
        ctx.fillStyle = '#ffe599';
        ctx.font = 'bold 16px sans-serif';
        ctx.fillText(r.dest, 304, ry + 30);

        // Track
        ctx.textAlign = 'right';
        ctx.fillStyle = '#8cc9ff';
        ctx.font = 'bold 13px sans-serif';
        ctx.fillText(r.track, 486, ry + 30);
      });

      // Subtle LED scanline grid
      ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
      for (let sy = 14; sy < 244; sy += 4) {
        ctx.fillRect(14, sy, 484, 1);
      }

      const tex = this.registerTex(c, 1, 1);
      const mat = makeAnimeToonMaterial({
        map: tex,
        roughness: 0.25,
        metalness: 0.14,
        emissive: new THREE.Color('#2c220f'),
        emissiveIntensity: 0.85,
      });
      mat.emissiveMap = tex;
      return mat;
    }) as THREE.MeshStandardMaterial;
  }

  /** Japanese Railway Route & Ticket Fare Chart (displayed at Ticket Counter & Kiosk) */
  public stationFareChart(): THREE.MeshStandardMaterial {
    return this.getOrCreate('stationFareChart', () => {
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 256;
      const ctx = c.getContext('2d')!;

      ctx.fillStyle = '#f6f4ec';
      ctx.fillRect(0, 0, 512, 256);
      ctx.strokeStyle = '#25394f';
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, 506, 250);

      // Header
      ctx.fillStyle = '#21476e';
      ctx.fillRect(8, 8, 496, 44);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 19px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('きっぷ・運賃表  ROUTE & FARE MAP', 20, 37);

      // IC badge
      ctx.fillStyle = '#2ea862';
      ctx.fillRect(398, 15, 96, 30);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('IC / SUICA', 446, 35);

      // Horizontal main line & branch
      ctx.fillStyle = '#2e6da8';
      ctx.fillRect(34, 128, 444, 10);
      ctx.fillStyle = '#d98a2b';
      ctx.fillRect(256, 134, 180, 6);

      const stations = [
        { x: 48, jp: '谷口', en: 'Taniguchi', fare: '¥240', here: false },
        { x: 118, jp: '星川', en: 'Hoshikawa', fare: '¥170', here: false },
        { x: 188, jp: '北森', en: 'Kitamori', fare: '¥140', here: false },
        { x: 258, jp: '月見台', en: 'TSUKIMIDAI', fare: '現在地', here: true },
        { x: 328, jp: '月見台西', en: 'West', fare: '¥140', here: false },
        { x: 398, jp: '新曙', en: 'Akebono', fare: '¥210', here: false },
        { x: 464, jp: '新宿', en: 'Shinjuku', fare: '¥280', here: false },
      ];

      for (const st of stations) {
        if (st.here) {
          ctx.fillStyle = '#cf372e';
          ctx.fillRect(st.x - 32, 74, 64, 24);
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 12px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(st.fare, st.x, 90);
          ctx.beginPath();
          ctx.arc(st.x, 133, 10, 0, Math.PI * 2);
          ctx.fillStyle = '#cf372e';
          ctx.fill();
          ctx.lineWidth = 3;
          ctx.strokeStyle = '#ffffff';
          ctx.stroke();
        } else {
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = '#2a3e54';
          ctx.lineWidth = 2;
          ctx.fillRect(st.x - 22, 78, 44, 22);
          ctx.strokeRect(st.x - 22, 78, 44, 22);
          ctx.fillStyle = '#1b2b3b';
          ctx.font = 'bold 12px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(st.fare, st.x, 93);
          ctx.beginPath();
          ctx.arc(st.x, 133, 7, 0, Math.PI * 2);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
          ctx.lineWidth = 2.5;
          ctx.strokeStyle = '#1d3557';
          ctx.stroke();
        }

        ctx.fillStyle = st.here ? '#b8251e' : '#1b2c3d';
        ctx.font = st.here ? 'bold 13px sans-serif' : 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(st.jp, st.x, 162);
        ctx.fillStyle = '#516478';
        ctx.font = '10px sans-serif';
        ctx.fillText(st.en, st.x, 178);
      }

      // Ticket counter service hours bar
      ctx.fillStyle = '#e5ebf2';
      ctx.fillRect(14, 198, 484, 44);
      ctx.fillStyle = '#203347';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('窓口営業時間  05:30 – 23:15  |  定期券・回数券・ICチャージ', 26, 225);

      const tex = this.registerTex(c, 1, 1);
      return makeAnimeToonMaterial({
        map: tex,
        roughness: 0.34,
        metalness: 0.06,
        emissive: new THREE.Color('#fff7e2'),
        emissiveIntensity: 0.14,
      });
    }) as THREE.MeshStandardMaterial;
  }

  /**
   * Emissive-only night lighting for street lamps and exterior building windows (zero real PointLights).
   */
  public setTimeOfDayEmissive(phase: 'day' | 'dusk' | 'night'): void {
    const lampIntensity = phase === 'night' ? 2.4 : phase === 'dusk' ? 1.1 : 0.0;
    const winIntensity = phase === 'night' ? 0.72 : phase === 'dusk' ? 0.3 : 0.0;

    for (const [key, mat] of this.materials.entries()) {
      if (!(mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshToonMaterial)) continue;
      if (key.includes(':streetLamp')) {
        mat.emissive.set(lampIntensity > 0 ? '#ffd87a' : '#000000');
        mat.emissiveIntensity = lampIntensity;
      } else if (key.startsWith('glass:')) {
        mat.emissive.set(winIntensity > 0 ? '#ffb85c' : '#000000');
        mat.emissiveIntensity = winIntensity;
      }
    }
  }

  public dispose(): void {
    for (const tex of this.textures) {
      tex.dispose();
    }
    for (const mat of this.materials.values()) {
      mat.dispose();
    }
    this.textures.length = 0;
    this.materials.clear();
  }
}
