import * as THREE from 'three';
import {
  buildWindowSunbeam,
  getSharedAnimeOutlineMaterial,
  makeAnimeToonMaterial,
} from './animeCelShading';

export type VistaTimeOfDay = 'day' | 'dusk' | 'night';
export type VistaTheme = 'garden' | 'shopping_street';

export interface VistaLightingPreset {
  bgHex: number;
  fogHex: number;
  fogNear: number;
  fogFar: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  ambientHex: number;
  ambientIntensity: number;
  sunHex: number;
  sunIntensity: number;
  sunPos: [number, number, number];
}

export interface VistaOptions {
  theme: VistaTheme;
  /** Interior footprint bounding box so outdoor ground/trees sit cleanly outside the walls. */
  houseMinX: number;
  houseMaxX: number;
  houseMinZ: number;
  houseMaxZ: number;
  /** Ground elevation outside the house (usually -0.08 to -0.15). */
  groundY?: number;
}

export const VISTA_LIGHTING_PRESETS: Record<VistaTimeOfDay, VistaLightingPreset> = {
  day: {
    bgHex: 0x7bc7f5,
    fogHex: 0xcbe8fc,
    fogNear: 28,
    fogFar: 82,
    hemiSky: 0xc8e4ff,
    hemiGround: 0xb39a7c,
    hemiIntensity: 0.44,
    ambientHex: 0xfff4e2,
    ambientIntensity: 0.14,
    sunHex: 0xffefc9,
    sunIntensity: 0.94,
    sunPos: [14, 24, -12],
  },
  dusk: {
    bgHex: 0xdf8f63,
    fogHex: 0xc97f5c,
    fogNear: 20,
    fogFar: 66,
    hemiSky: 0xffb88c,
    hemiGround: 0x6f5547,
    hemiIntensity: 0.56,
    ambientHex: 0xffd1ad,
    ambientIntensity: 0.22,
    sunHex: 0xff9b54,
    sunIntensity: 0.88,
    sunPos: [-16, 12, -10],
  },
  night: {
    bgHex: 0x162238,
    fogHex: 0x18253d,
    fogNear: 18,
    fogFar: 60,
    hemiSky: 0x5c7eb0,
    hemiGround: 0x2c2824,
    hemiIntensity: 0.58,
    ambientHex: 0x9eb8de,
    ambientIntensity: 0.34,
    sunHex: 0xbad4ff,
    sunIntensity: 0.45,
    sunPos: [-10, 22, -14],
  },
};

function createSkyTexture(phase: VistaTimeOfDay): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  const grad = ctx.createLinearGradient(0, 0, 0, c.height);
  if (phase === 'day') {
    grad.addColorStop(0.0, '#449be8');
    grad.addColorStop(0.32, '#78c3f7');
    grad.addColorStop(0.56, '#c4e8fb');
    grad.addColorStop(0.68, '#eef8ff');
    grad.addColorStop(1.0, '#cce4c4');
  } else if (phase === 'dusk') {
    grad.addColorStop(0.0, '#364170');
    grad.addColorStop(0.28, '#965c78');
    grad.addColorStop(0.5, '#e88b5a');
    grad.addColorStop(0.65, '#f8c37c');
    grad.addColorStop(1.0, '#6a5b50');
  } else {
    grad.addColorStop(0.0, '#091124');
    grad.addColorStop(0.38, '#132240');
    grad.addColorStop(0.6, '#1f3458');
    grad.addColorStop(1.0, '#161f2e');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, c.width, c.height);

  if (phase === 'day' || phase === 'dusk') {
    // Crisp anime cumulus clouds along the horizon band
    const cloudColor = phase === 'day' ? 'rgba(255,255,255,0.92)' : 'rgba(255,222,190,0.78)';
    const cloudShadow = phase === 'day' ? 'rgba(186,220,246,0.55)' : 'rgba(176,105,98,0.45)';
    const puffs: Array<[number, number, number]> = [
      [62, 118, 28],
      [88, 112, 34],
      [118, 120, 24],
      [210, 102, 26],
      [238, 96, 36],
      [270, 104, 28],
      [372, 116, 30],
      [405, 108, 38],
      [438, 118, 26],
      [482, 122, 22],
    ];
    for (const [cx, cy, r] of puffs) {
      ctx.fillStyle = cloudShadow;
      ctx.beginPath();
      ctx.arc(cx, cy + 7, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = cloudColor;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Glowing sun disc
    const sx = phase === 'day' ? 148 : 340;
    const sy = phase === 'day' ? 66 : 112;
    const sunHalo = ctx.createRadialGradient(sx, sy, 6, sx, sy, 48);
    sunHalo.addColorStop(0, phase === 'day' ? 'rgba(255,252,226,1)' : 'rgba(255,232,170,1)');
    sunHalo.addColorStop(0.35, phase === 'day' ? 'rgba(255,244,185,0.65)' : 'rgba(255,165,92,0.6)');
    sunHalo.addColorStop(1, 'rgba(255,240,180,0)');
    ctx.fillStyle = sunHalo;
    ctx.beginPath();
    ctx.arc(sx, sy, 48, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Twinkling stars + luminous moon
    ctx.fillStyle = '#f2f7ff';
    for (let i = 0; i < 120; i++) {
      const sx = ((i * 97 + 23) % 500) + 6;
      const sy = ((i * 53 + 11) % 135) + 6;
      const sr = i % 7 === 0 ? 1.8 : 1.0;
      ctx.globalAlpha = 0.45 + ((i * 31) % 55) / 100;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    const mx = 365;
    const my = 62;
    const moonGlow = ctx.createRadialGradient(mx, my, 8, mx, my, 40);
    moonGlow.addColorStop(0, 'rgba(246,250,255,1)');
    moonGlow.addColorStop(0.35, 'rgba(182,210,255,0.45)');
    moonGlow.addColorStop(1, 'rgba(120,165,240,0)');
    ctx.fillStyle = moonGlow;
    ctx.beginPath();
    ctx.arc(mx, my, 40, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Reusable outdoor sky dome + sunlit neighborhood & garden vista surrounding an interior scene.
 * Looking through real window cutouts or stepping onto a balcony reveals blue skies, clouds,
 * blooming trees, fences, and neighboring Doraemon-style houses instead of a dark void.
 */
export class InteriorExteriorVista {
  public readonly root = new THREE.Group();
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly skyTextures: Record<VistaTimeOfDay, THREE.CanvasTexture | null>;
  private readonly skyMat: THREE.MeshBasicMaterial;
  private readonly foliageMats: Array<THREE.MeshLambertMaterial | THREE.MeshStandardMaterial> = [];
  private readonly neighborWindowMats: THREE.MeshBasicMaterial[] = [];

  constructor(opts: VistaOptions) {
    this.root.name = 'interior_exterior_vista';
    const groundY = opts.groundY ?? -0.1;
    const cx = (opts.houseMinX + opts.houseMaxX) * 0.5;
    const cz = (opts.houseMinZ + opts.houseMaxZ) * 0.5;

    this.skyTextures = {
      day: createSkyTexture('day'),
      dusk: createSkyTexture('dusk'),
      night: createSkyTexture('night'),
    };

    const skyGeo = this.trackGeo(new THREE.SphereGeometry(62, 28, 18));
    this.skyMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: this.skyTextures.day ?? undefined,
        color: this.skyTextures.day ? 0xffffff : 0x8fd2f6,
        side: THREE.BackSide,
        fog: false,
        depthWrite: false,
      })
    );
    const skyDome = new THREE.Mesh(skyGeo, this.skyMat);
    skyDome.position.set(cx, 6, cz);
    skyDome.renderOrder = -10;
    this.root.add(skyDome);

    // Outer ground terrain rings around the house (leave footprint clear so floor isn't z-fighting)
    const grassMat = this.trackMat(
      new THREE.MeshLambertMaterial({
        color: opts.theme === 'garden' ? 0x7cb964 : 0x88b86d,
      })
    );
    const roadMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x8c8d90 }));
    const sidewalkMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0xc9c3b6 }));
    const lineMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xf6f3ea }));

    // Big surrounding lawn below groundY
    const baseGround = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(110, 110)),
      grassMat
    );
    baseGround.rotation.x = -Math.PI / 2;
    baseGround.position.set(cx, groundY - 0.08, cz);
    this.root.add(baseGround);

    // Front neighborhood street (in front of house at -Z)
    const streetZ = opts.houseMinZ - 6.8;
    const road = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(88, 6.2)), roadMat);
    road.rotation.x = -Math.PI / 2;
    road.position.set(cx, groundY - 0.03, streetZ);
    this.root.add(road);

    const sidewalk = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(88, 2.2)), sidewalkMat);
    sidewalk.rotation.x = -Math.PI / 2;
    sidewalk.position.set(cx, groundY - 0.02, opts.houseMinZ - 2.6);
    this.root.add(sidewalk);

    for (let dx = -34; dx <= 34; dx += 5.2) {
      const dash = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(2.4, 0.14)), lineMat);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(cx + dx, groundY - 0.015, streetZ);
      this.root.add(dash);
    }

    // Perimeter garden/yard wall & fence visible from 1F windows
    const fenceWoodMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0xc59a6b }));
    const stoneWallMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0xd9cfbc }));
    const fenceMargin = opts.theme === 'garden' ? 4.2 : 3.6;
    const fxMin = opts.houseMinX - fenceMargin;
    const fxMax = opts.houseMaxX + fenceMargin;
    const fzMin = opts.houseMinZ - 2.3;
    const fzMax = opts.houseMaxZ + fenceMargin;

    const addFenceRun = (x1: number, z1: number, x2: number, z2: number, stoneBase: boolean) => {
      const len = Math.hypot(x2 - x1, z2 - z1);
      const midX = (x1 + x2) * 0.5;
      const midZ = (z1 + z2) * 0.5;
      const angle = Math.atan2(x2 - x1, z2 - z1);
      const grp = new THREE.Group();
      grp.position.set(midX, groundY, midZ);
      grp.rotation.y = angle;
      const wallH = stoneBase ? 0.85 : 1.35;
      const wall = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.22, wallH, len)),
        stoneBase ? stoneWallMat : fenceWoodMat
      );
      wall.position.y = wallH * 0.5;
      grp.add(wall);
      if (stoneBase) {
        const cap = new THREE.Mesh(
          this.trackGeo(new THREE.BoxGeometry(0.28, 0.12, len)),
          fenceWoodMat
        );
        cap.position.y = wallH + 0.06;
        grp.add(cap);
      }
      this.root.add(grp);
    };

    // Side & rear yard fences + front garden wall with gate opening
    addFenceRun(fxMin, fzMin, fxMin, fzMax, false);
    addFenceRun(fxMax, fzMin, fxMax, fzMax, false);
    addFenceRun(fxMin, fzMax, fxMax, fzMax, false);
    if (opts.theme === 'garden') {
      addFenceRun(fxMin, fzMin, cx - 1.4, fzMin, true);
      addFenceRun(cx + 1.4, fzMin, fxMax, fzMin, true);
    }

    // Lush multi-species 3D anime trees (sakura cherry blossoms + 3-tone leafy neighborhood trees)
    // visible from every 1F & 2F window and balcony!
    const trunkMat = this.trackMat(makeAnimeToonMaterial({ color: 0x6b4b34, roughness: 0.85 }));
    const sakuraShadowMat = this.trackMat(makeAnimeToonMaterial({ color: 0xdf8fa8, roughness: 0.82 }));
    const sakuraMat = this.trackMat(makeAnimeToonMaterial({ color: 0xf7b8cc, roughness: 0.8 }));
    const sakuraSunMat = this.trackMat(makeAnimeToonMaterial({ color: 0xffdce8, roughness: 0.78 }));
    const leafShadowMat = this.trackMat(makeAnimeToonMaterial({ color: 0x3e7e44, roughness: 0.84 }));
    const leafGreenMat = this.trackMat(makeAnimeToonMaterial({ color: 0x5ca152, roughness: 0.82 }));
    const leafBrightMat = this.trackMat(makeAnimeToonMaterial({ color: 0x88cc62, roughness: 0.8 }));
    this.foliageMats.push(sakuraShadowMat, sakuraMat, sakuraSunMat, leafShadowMat, leafGreenMat, leafBrightMat);

    const outlineMat = getSharedAnimeOutlineMaterial();
    const sharedTrunkGeo = this.trackGeo(new THREE.CylinderGeometry(0.12, 0.24, 1.0, 8));
    const sharedBranchGeo = this.trackGeo(new THREE.CylinderGeometry(0.055, 0.105, 1.0, 6));
    const sharedPuffGeo = this.trackGeo(new THREE.IcosahedronGeometry(1.0, 2));
    const pPos = sharedPuffGeo.attributes.position;
    for (let i = 0; i < pPos.count; i++) {
      const vx = pPos.getX(i);
      const vy = pPos.getY(i);
      const vz = pPos.getZ(i);
      const n = 1.0 + Math.sin(vx * 3.5) * Math.cos(vy * 3.2) * Math.sin(vz * 3.5) * 0.14;
      pPos.setXYZ(i, vx * n, vy * n * (vy < -0.25 ? 0.84 : 1.0), vz * n);
    }
    sharedPuffGeo.computeVertexNormals();

    const addOutlinedMesh = (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material) => {
      const m = new THREE.Mesh(geo, mat);
      const out = new THREE.Mesh(geo, outlineMat);
      out.userData.__animeOutline = true;
      out.raycast = () => {};
      m.add(out);
      parent.add(m);
      return m;
    };

    const addTree = (tx: number, tz: number, scale: number, kind: 'sakura' | 'green' | 'bright') => {
      const grp = new THREE.Group();
      grp.position.set(tx, groundY, tz);
      const trunkH = 2.35 * scale;
      const trunk = addOutlinedMesh(grp, sharedTrunkGeo, trunkMat);
      trunk.scale.set(scale, trunkH, scale);
      trunk.position.y = trunkH * 0.5;

      // 3 forked branches cradling the canopy
      for (let bi = 0; bi < 3; bi++) {
        const ang = bi * 2.09 + 0.4;
        const br = addOutlinedMesh(grp, sharedBranchGeo, trunkMat);
        br.scale.set(scale, 1.05 * scale, scale);
        br.position.set(Math.cos(ang) * 0.3 * scale, trunkH * 0.88, Math.sin(ang) * 0.3 * scale);
        br.rotation.set(Math.sin(ang) * 0.65, ang, -Math.cos(ang) * 0.65);
      }

      const lowMat = kind === 'sakura' ? sakuraShadowMat : leafShadowMat;
      const midMat = kind === 'sakura' ? sakuraMat : kind === 'green' ? leafGreenMat : leafBrightMat;
      const topMat = kind === 'sakura' ? sakuraSunMat : leafBrightMat;

      const crownLayers: Array<[number, number, number, number, number, THREE.Material]> = [
        [0, trunkH + 0.52 * scale, 0, 1.48 * scale, 0.92 * scale, lowMat],
        [-0.82 * scale, trunkH + 0.82 * scale, 0.48 * scale, 1.06 * scale, 0.88 * scale, midMat],
        [0.86 * scale, trunkH + 0.88 * scale, -0.38 * scale, 1.08 * scale, 0.9 * scale, midMat],
        [-0.12 * scale, trunkH + 0.96 * scale, -0.78 * scale, 0.96 * scale, 0.84 * scale, midMat],
        [0.18 * scale, trunkH + 1.56 * scale, 0.18 * scale, 1.08 * scale, 0.82 * scale, topMat],
      ];
      for (const [ox, oy, oz, radXZ, radY, mat] of crownLayers) {
        const puff = addOutlinedMesh(grp, sharedPuffGeo, mat);
        puff.position.set(ox, oy, oz);
        puff.scale.set(radXZ, radY, radXZ);
      }
      this.root.add(grp);
    };

    if (opts.theme === 'garden') {
      // Shizuka's blooming flower garden & cherry tree visible right outside front, east engawa, and 2F balcony!
      addTree(opts.houseMaxX + 2.7, opts.houseMinZ + 2.2, 1.15, 'sakura');
      addTree(opts.houseMinX - 2.9, opts.houseMinZ + 3.5, 1.05, 'bright');
      addTree(opts.houseMaxX + 3.1, opts.houseMaxZ - 1.5, 1.18, 'green');
      addTree(opts.houseMinX - 3.2, opts.houseMaxZ + 1.8, 1.1, 'sakura');
      addTree(cx + 1.2, opts.houseMaxZ + 3.4, 1.05, 'bright');
      addTree(cx - 5.2, opts.houseMinZ - 11.5, 1.2, 'green');
      addTree(cx + 6.5, opts.houseMinZ - 11.2, 1.12, 'sakura');

      // Colorful flowerbeds (hydrangeas, roses, tulips) along front & east garden border
      const flowerColors = [0xf48cb4, 0x9bc4f7, 0xffe066, 0xff8f7a, 0xd8a8f7];
      const flowerMats = flowerColors.map((col) =>
        this.trackMat(new THREE.MeshLambertMaterial({ color: col }))
      );
      const bushGeo = this.trackGeo(new THREE.DodecahedronGeometry(0.45, 1));
      const bloomGeo = this.trackGeo(new THREE.SphereGeometry(0.11, 7, 7));

      const gardenSpots: Array<[number, number]> = [
        [opts.houseMaxX + 1.4, opts.houseMinZ + 1.2],
        [opts.houseMaxX + 1.5, opts.houseMinZ + 4.4],
        [opts.houseMaxX + 1.5, opts.houseMinZ + 6.8],
        [opts.houseMaxX + 1.5, opts.houseMinZ + 9.2],
        [opts.houseMinX + 1.2, opts.houseMinZ - 1.4],
        [opts.houseMaxX - 1.6, opts.houseMinZ - 1.4],
        [opts.houseMinX - 1.6, opts.houseMinZ + 2.2],
        [opts.houseMinX - 1.6, opts.houseMinZ + 6.5],
      ];
      gardenSpots.forEach(([gx, gz], idx) => {
        const bush = new THREE.Mesh(bushGeo, leafGreenMat);
        bush.position.set(gx, groundY + 0.34, gz);
        bush.scale.set(1.3, 0.85, 1.1);
        this.root.add(bush);
        for (let b = 0; b < 5; b++) {
          const ang = (b / 5) * Math.PI * 2 + idx * 0.6;
          const bloom = new THREE.Mesh(bloomGeo, flowerMats[(idx + b) % flowerMats.length]);
          bloom.position.set(
            gx + Math.cos(ang) * 0.36,
            groundY + 0.56 + (b % 2) * 0.12,
            gz + Math.sin(ang) * 0.32
          );
          this.root.add(bloom);
        }
      });
    } else {
      // Showa shopping-street trees & potted greenery around Goda Store
      addTree(opts.houseMinX - 4.2, opts.houseMinZ - 1.2, 1.05, 'green');
      addTree(opts.houseMaxX + 4.0, opts.houseMinZ - 1.0, 1.0, 'bright');
      addTree(opts.houseMaxX + 3.4, opts.houseMaxZ + 2.0, 1.15, 'green');
      addTree(opts.houseMinX - 3.6, opts.houseMaxZ + 1.8, 1.1, 'sakura');
      addTree(cx + 8.5, opts.houseMinZ - 11.4, 1.18, 'bright');
    }

    // Stylised Doraemon-neighborhood neighboring houses across the street & sides
    const addNeighborHouse = (
      hx: number,
      hz: number,
      w: number,
      h: number,
      d: number,
      wallHex: number,
      roofHex: number,
      rotY = 0
    ) => {
      const grp = new THREE.Group();
      grp.position.set(hx, groundY, hz);
      grp.rotation.y = rotY;
      const wallMat = this.trackMat(new THREE.MeshLambertMaterial({ color: wallHex }));
      const roofMat = this.trackMat(new THREE.MeshLambertMaterial({ color: roofHex }));
      const winMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xb7dff5 }));
      this.neighborWindowMats.push(winMat);

      const body = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(w, h, d)), wallMat);
      body.position.y = h * 0.5;
      grp.add(body);

      const roof = new THREE.Mesh(
        this.trackGeo(new THREE.ConeGeometry(Math.max(w, d) * 0.78, 2.2, 4)),
        roofMat
      );
      roof.position.y = h + 1.1;
      roof.rotation.y = Math.PI / 4;
      grp.add(roof);

      // Clean bright anime windows on the facade facing our house
      for (const wy of [1.4, h - 1.4]) {
        for (const wx of [-w * 0.26, w * 0.26]) {
          const pane = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(1.15, 0.95)), winMat);
          pane.position.set(wx, wy, d * 0.5 + 0.03);
          grp.add(pane);
        }
      }
      this.root.add(grp);
    };

    // Across the front street (visible looking out front windows & 2F balcony!)
    addNeighborHouse(cx - 10.5, streetZ - 8.5, 8.2, 5.6, 6.8, 0xf2ead7, 0x4b6b8a, 0);
    addNeighborHouse(cx + 0.5, streetZ - 9.2, 8.6, 5.8, 7.0, 0xdfeadf, 0xb85f42, 0);
    addNeighborHouse(cx + 11.8, streetZ - 8.4, 7.8, 5.4, 6.6, 0xf5e5d5, 0x5c7a62, 0);
    // Flanking side neighbors
    addNeighborHouse(opts.houseMinX - 11.2, cz + 1.0, 7.6, 5.5, 7.4, 0xebebe0, 0x5b6c7d, Math.PI / 2);
    addNeighborHouse(opts.houseMaxX + 11.5, cz + 1.5, 7.8, 5.6, 7.2, 0xf4e8d8, 0xa85d44, -Math.PI / 2);
    // Rear neighbor behind garden
    addNeighborHouse(cx - 4.0, opts.houseMaxZ + 12.2, 8.4, 5.4, 6.8, 0xe8e4d8, 0x627385, Math.PI);
    addNeighborHouse(cx + 7.2, opts.houseMaxZ + 12.6, 7.6, 5.2, 6.5, 0xf0e4d6, 0x9b5a46, Math.PI);

    // Classic Showa wooden utility pole + power lines along the front sidewalk
    const poleMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x6b6761 }));
    const pole = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.11, 0.14, 8.4, 8)), poleMat);
    pole.position.set(opts.houseMinX - 2.4, groundY + 4.2, opts.houseMinZ - 3.2);
    this.root.add(pole);
    const crossArm = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.7, 0.1, 0.1)), poleMat);
    crossArm.position.set(opts.houseMinX - 2.4, groundY + 7.4, opts.houseMinZ - 3.2);
    this.root.add(crossArm);

    this.setTimeOfDay('day');
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }

  public setTimeOfDay(phase: VistaTimeOfDay): VistaLightingPreset {
    const tex = this.skyTextures[phase];
    this.skyMat.map = tex ?? null;
    this.skyMat.color.setHex(
      tex ? 0xffffff : VISTA_LIGHTING_PRESETS[phase].bgHex
    );
    this.skyMat.needsUpdate = true;

    const winHex = phase === 'night' ? 0xfce095 : phase === 'dusk' ? 0xffcb8c : 0xbce2f7;
    for (const m of this.neighborWindowMats) {
      m.color.setHex(winHex);
    }

    return VISTA_LIGHTING_PRESETS[phase];
  }

  public dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    this.skyTextures.day?.dispose();
    this.skyTextures.dusk?.dispose();
    this.skyTextures.night?.dispose();
  }
}

export interface RecessedWindowOptions {
  width: number;
  height: number;
  wallThickness?: number;
  frameColor?: number;
  sillColor?: number;
  curtainColor?: number | null;
  panesX?: number;
  panesY?: number;
  sunbeam?: boolean;
}

/**
 * Builds a single sculpted 3D pleated anime curtain panel using a real pinched sinusoidal
 * wave mesh (gathering smoothly into a waist tie-back and flaring softly to the hem).
 */
function buildSculptedPleatedDrapeGeo(
  panelW: number,
  panelH: number,
  sideSign: -1 | 1,
  pleatCount = 5
): THREE.BufferGeometry {
  const segX = pleatCount * 4;
  const segY = 14;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= segY; iy++) {
    const v = iy / segY; // 0 = top rod, 1 = bottom hem
    const y = (0.5 - v) * panelH;

    // Waist pinch curve centered around v = 0.60 (authentic gathered tie-back silhouette!)
    const pinchDist = (v - 0.60) / 0.24;
    const pinchFactor = 1.0 - 0.44 * Math.exp(-pinchDist * pinchDist);
    // Outer edge stays anchored near wall; inner edge pulls gently outward toward the tie-back
    const innerPull = (1.0 - pinchFactor) * panelW * 0.62;

    for (let ix = 0; ix <= segX; ix++) {
      const u = ix / segX; // 0 = outer edge, 1 = inner edge facing glass
      const localX = u * panelW * pinchFactor + innerPull * (1.0 - u) * 0.15;
      // Map outer->inner depending on left (-1) or right (+1) side of window
      const x = sideSign < 0 ? localX : -localX;

      // Soft sinusoidal vertical fabric folds (deeper at hem, tighter at pinch)
      const waveAmp = (0.028 + 0.018 * v) * (0.65 + 0.35 * pinchFactor);
      const zWave = Math.sin(u * Math.PI * 2 * pleatCount) * waveAmp;
      // Subtle forward billow above & below tie-back
      const billow = Math.sin(v * Math.PI) * 0.016;
      const z = zWave + billow;

      positions.push(x, y, z);
      uvs.push(u, 1 - v);
    }
  }

  const rowStride = segX + 1;
  for (let iy = 0; iy < segY; iy++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iy * rowStride + ix;
      const b = a + 1;
      const c = a + rowStride;
      const d = c + 1;
      if (sideSign < 0) {
        indices.push(a, c, b, b, c, d);
      } else {
        indices.push(a, b, c, b, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds an engineering-grade 3D recessed anime multi-pane window with clear physical glass,
 * recessed casing & sill apron, crescent sash lock, sculpted pleated 3D fabric curtains
 * with tie-backs & lace sheer, and optional daytime golden sunbeam shaft.
 * Local frame: centered at (0, 0, 0), facing along +Z (interior) / -Z (exterior).
 */
export function buildRecessedWindow(opts: RecessedWindowOptions): THREE.Group {
  const g = new THREE.Group();
  const w = opts.width;
  const h = opts.height;
  const depth = opts.wallThickness ?? 0.22;
  const frameT = 0.058;
  const panesX = opts.panesX ?? 2;
  const panesY = opts.panesY ?? 2;

  const frameMat = makeAnimeToonMaterial({
    color: opts.frameColor ?? 0x6b472b,
  });
  const sashMat = makeAnimeToonMaterial({
    color: new THREE.Color(opts.frameColor ?? 0x6b472b).lerp(new THREE.Color(0xffffff), 0.14),
  });
  const sillMat = makeAnimeToonMaterial({
    color: opts.sillColor ?? 0xebd6b4,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xdde4ec,
    roughness: 0.2,
    metalness: 0.85,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xe6f8ff,
    transparent: true,
    opacity: 0.14,
    roughness: 0.05,
    metalness: 0.03,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // Outer perimeter architectural casing (wraps cleanly around wall thickness — zero seam gaps!)
  const casingD = depth + 0.05;
  const topBar = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, frameT, casingD), frameMat);
  topBar.position.set(0, h * 0.5 - frameT * 0.5 + 0.01, 0);
  g.add(topBar);

  const botBar = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, frameT * 0.9, casingD), frameMat);
  botBar.position.set(0, -h * 0.5 + frameT * 0.45, 0);
  g.add(botBar);

  const leftBar = new THREE.Mesh(new THREE.BoxGeometry(frameT, h + 0.04, casingD), frameMat);
  leftBar.position.set(-w * 0.5 + frameT * 0.5 - 0.01, 0, 0);
  g.add(leftBar);

  const rightBar = new THREE.Mesh(new THREE.BoxGeometry(frameT, h + 0.04, casingD), frameMat);
  rightBar.position.set(w * 0.5 - frameT * 0.5 + 0.01, 0, 0);
  g.add(rightBar);

  // Projecting interior/exterior window sill + under-sill apron molding
  const sill = new THREE.Mesh(new THREE.BoxGeometry(w + 0.18, 0.045, depth + 0.15), sillMat);
  sill.position.set(0, -h * 0.5 - 0.015, 0.01);
  g.add(sill);
  const apron = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, 0.055, 0.025), sillMat);
  apron.position.set(0, -h * 0.5 - 0.06, depth * 0.5 + 0.02);
  g.add(apron);

  // Inner sliding window sash rails & mullions
  const innerW = Math.max(0.1, w - frameT * 2);
  const innerH = Math.max(0.1, h - frameT * 2);
  for (let ix = 1; ix < panesX; ix++) {
    const xPos = -innerW * 0.5 + (innerW * ix) / panesX;
    const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.036, innerH, 0.045), sashMat);
    vBar.position.set(xPos, 0, 0);
    g.add(vBar);
  }
  for (let iy = 1; iy < panesY; iy++) {
    const yPos = -innerH * 0.5 + (innerH * iy) / panesY;
    const hBar = new THREE.Mesh(new THREE.BoxGeometry(innerW, 0.028, 0.036), sashMat);
    hBar.position.set(0, yPos, 0);
    g.add(hBar);
  }

  // Japanese crescent sash lock handle on center mullion
  if (panesX >= 2) {
    const lockPlate = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.075, 0.02), chromeMat);
    lockPlate.position.set(0.024, -0.02, 0.03);
    g.add(lockPlate);
    const lockLever = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.055, 8), chromeMat);
    lockLever.position.set(0.024, 0.0, 0.045);
    g.add(lockLever);
  }

  // Clear reflective glass pane
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(innerW, innerH), glassMat);
  g.add(glass);

  // Sculpted 3D pleated anime curtains mounted on the +Z (interior) side!
  if (opts.curtainColor !== null && opts.curtainColor !== undefined) {
    const rodY = h * 0.5 + 0.11;
    const rodZ = depth * 0.5 + 0.095;
    const rodSpan = w + 0.44;
    const panelH = h + 0.32;
    const panelW = Math.min(0.46, Math.max(0.26, w * 0.26));

    const rodMat = new THREE.MeshStandardMaterial({ color: 0xc9a05c, roughness: 0.32, metalness: 0.62 });
    const bracketMat = makeAnimeToonMaterial({ color: 0x705030 });
    const curtainMat = makeAnimeToonMaterial({
      color: opts.curtainColor,
      side: THREE.DoubleSide,
    });
    const tieBackColor = new THREE.Color(opts.curtainColor).multiplyScalar(0.84);
    const tieBackMat = makeAnimeToonMaterial({
      color: tieBackColor,
    });
    const laceSheerMat = new THREE.MeshStandardMaterial({
      color: 0xfffdf8,
      roughness: 0.9,
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    // Main curtain rail + wall mounting brackets + decorative turned finials
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, rodSpan, 12), rodMat);
    rod.rotation.z = Math.PI / 2;
    rod.position.set(0, rodY, rodZ);
    g.add(rod);

    for (const side of [-1, 1] as const) {
      // Wall bracket supporting the rod cleanly against the wall
      const brkX = side * (w * 0.5 + 0.12);
      const brkArm = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.032, 0.105), bracketMat);
      brkArm.position.set(brkX, rodY, depth * 0.5 + 0.048);
      g.add(brkArm);
      const brkPlate = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.072, 0.014), bracketMat);
      brkPlate.position.set(brkX, rodY, depth * 0.5 + 0.008);
      g.add(brkPlate);

      // Decorative finial sphere + collar ring
      const finial = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 10), rodMat);
      finial.position.set(side * (rodSpan * 0.5 + 0.02), rodY, rodZ);
      g.add(finial);

      // Sliding curtain rings along the gathered top edge
      const outerX = side * (w * 0.5 + 0.14);
      for (let r = 0; r < 5; r++) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.005, 6, 12), rodMat);
        ring.rotation.y = Math.PI / 2;
        ring.position.set(outerX - side * (r * (panelW / 4.4)), rodY, rodZ);
        g.add(ring);
      }

      // Soft translucent lace sheer under-curtain panel behind main drape
      const sheerGeo = buildSculptedPleatedDrapeGeo(panelW * 1.15, panelH - 0.04, side, 4);
      const sheer = new THREE.Mesh(sheerGeo, laceSheerMat);
      sheer.position.set(outerX - side * 0.04, rodY - panelH * 0.5 - 0.02, rodZ - 0.042);
      g.add(sheer);

      // Primary sculpted 3D multi-pleat cloth drape!
      const drapeGeo = buildSculptedPleatedDrapeGeo(panelW, panelH, side, 5);
      const drape = new THREE.Mesh(drapeGeo, curtainMat);
      drape.position.set(outerX, rodY - panelH * 0.5 - 0.015, rodZ);
      g.add(drape);

      // Fabric tie-back band hugging the pinched waist (v = 0.60) + small knot/bow!
      const tieY = rodY - panelH * 0.60;
      const tieW = panelW * 0.64;
      const tieX = outerX - side * (tieW * 0.52);
      const tieBand = new THREE.Mesh(new THREE.TorusGeometry(tieW * 0.5, 0.014, 7, 14), tieBackMat);
      tieBand.rotation.x = Math.PI / 2;
      tieBand.scale.set(1.0, 0.45, 1.0);
      tieBand.position.set(tieX, tieY, rodZ + 0.008);
      g.add(tieBand);

      const bow = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), tieBackMat);
      bow.scale.set(1.3, 0.75, 0.7);
      bow.position.set(outerX - side * 0.04, tieY, rodZ + 0.036);
      g.add(bow);
    }
  }

  // Optional soft daytime anime sunbeam angling gently inward (+Z) from sunny windows
  if (opts.sunbeam !== false && w >= 1.2 && h >= 1.0) {
    const beam = buildWindowSunbeam(w, h, 2.35);
    g.add(beam);
  }

  return g;
}
