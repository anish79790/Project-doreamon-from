import * as THREE from 'three';
import {
  ColliderBox,
  FloorZone,
  InteractiveItem,
  NOBITA_HOUSE_ORIGIN,
  StairZone,
} from './worldData';
import { ProceduralTextureSet } from './textures';

export interface AnimatedDoorHandle {
  id: string;
  mesh: THREE.Object3D;
  isOpen: boolean;
  openProgress: number;
  closedPos: THREE.Vector3;
  openPos: THREE.Vector3;
  collider?: ColliderBox;
  autoOpen?: boolean;
  worldX: number;
  worldY: number;
  worldZ: number;
}

export interface NobitaHouseBuildResult {
  group: THREE.Group;
  colliders: ColliderBox[];
  floorZones: FloorZone[];
  stairZones: StairZone[];
  interactives: InteractiveItem[];
  doors: AnimatedDoorHandle[];
  dorayakiMeshes: Map<string, THREE.Object3D>;
  doraemonGroup: THREE.Group;
  timeMachineGlow: THREE.Mesh;
  timeMachineDrawer: THREE.Group;
  isDrawerOpen: () => boolean;
  toggleDrawer: () => boolean;
  update: (delta: number, elapsed: number, playerPos: THREE.Vector3) => void;
}

export function buildNobitaHouse(
  textures: ProceduralTextureSet,
  isSoftwareGl: boolean,
): NobitaHouseBuildResult {
  const ox = NOBITA_HOUSE_ORIGIN.x;
  const oz = NOBITA_HOUSE_ORIGIN.z;

  const group = new THREE.Group();
  group.position.set(ox, 0, oz);

  const colliders: ColliderBox[] = [];
  const floorZones: FloorZone[] = [];
  const stairZones: StairZone[] = [];
  const interactives: InteractiveItem[] = [];
  const doors: AnimatedDoorHandle[] = [];
  const dorayakiMeshes = new Map<string, THREE.Object3D>();

  // Rich PBR Materials with Bump Maps & Calibrated Roughness/Metalness
  const mats = {
    plasterExt: new THREE.MeshStandardMaterial({
      map: textures.plasterWall,
      bumpMap: textures.plasterBump,
      bumpScale: 0.025,
      roughness: 0.9,
      metalness: 0.0,
    }),
    woodSiding: new THREE.MeshStandardMaterial({
      map: textures.woodSiding,
      bumpMap: textures.woodSidingBump,
      bumpScale: 0.04,
      roughness: 0.78,
      metalness: 0.02,
    }),
    plasterInt: new THREE.MeshStandardMaterial({
      color: 0xf7f1e1,
      bumpMap: textures.plasterBump,
      bumpScale: 0.012,
      roughness: 0.92,
      metalness: 0.0,
    }),
    woodDark: new THREE.MeshStandardMaterial({
      color: 0x4f311b,
      roughness: 0.58,
      metalness: 0.04,
    }),
    woodWarm: new THREE.MeshStandardMaterial({
      color: 0x996336,
      roughness: 0.52,
      metalness: 0.03,
    }),
    woodLight: new THREE.MeshStandardMaterial({
      color: 0xd6a777,
      roughness: 0.48,
      metalness: 0.02,
    }),
    woodFloor: new THREE.MeshStandardMaterial({
      map: textures.woodFloor,
      bumpMap: textures.woodFloorBump,
      bumpScale: 0.02,
      roughness: 0.42,
      metalness: 0.05,
    }),
    tatami: new THREE.MeshStandardMaterial({
      map: textures.tatami,
      bumpMap: textures.tatamiBump,
      bumpScale: 0.025,
      roughness: 0.94,
      metalness: 0.0,
    }),
    kitchenTile: new THREE.MeshStandardMaterial({
      map: textures.kitchenTile,
      roughness: 0.32,
      metalness: 0.06,
    }),
    bathTile: new THREE.MeshStandardMaterial({
      map: textures.bathTile,
      roughness: 0.22,
      metalness: 0.08,
    }),
    genkanTile: new THREE.MeshStandardMaterial({
      map: textures.genkanTile,
      roughness: 0.78,
      metalness: 0.02,
    }),
    roof: new THREE.MeshStandardMaterial({
      map: textures.roofTile,
      bumpMap: textures.roofTileBump,
      bumpScale: 0.08,
      roughness: 0.58,
      metalness: 0.08,
    }),
    roofRidge: new THREE.MeshStandardMaterial({
      color: 0x7c2d12,
      roughness: 0.46,
      metalness: 0.12,
    }),
    concrete: new THREE.MeshStandardMaterial({
      map: textures.concreteWall,
      bumpMap: textures.concreteBump,
      bumpScale: 0.04,
      roughness: 0.92,
      metalness: 0.0,
    }),
    stone: new THREE.MeshStandardMaterial({
      color: 0x949ba5,
      roughness: 0.88,
      metalness: 0.02,
    }),
    shoji: new THREE.MeshStandardMaterial({
      map: textures.shoji,
      roughness: 0.82,
      metalness: 0.0,
    }),
    fusuma: new THREE.MeshStandardMaterial({
      map: textures.fusuma,
      roughness: 0.8,
      metalness: 0.02,
    }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0xdff4ff,
      roughness: 0.06,
      metalness: 0.08,
      clearcoat: 1.0,
      transparent: true,
      opacity: isSoftwareGl ? 0.34 : 0.36,
      depthWrite: false,
    }),
    metal: new THREE.MeshStandardMaterial({
      color: 0xd1d5db,
      roughness: 0.22,
      metalness: 0.86,
    }),
    darkMetal: new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.36,
      metalness: 0.72,
    }),
    fridge: new THREE.MeshStandardMaterial({
      color: 0x99f6e4,
      roughness: 0.2,
      metalness: 0.22,
    }),
    redAccent: new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      roughness: 0.35,
      metalness: 0.18,
    }),
    greenRug: new THREE.MeshStandardMaterial({
      map: textures.greenRug,
      roughness: 0.96,
      metalness: 0.0,
    }),
    pinkDoor: new THREE.MeshStandardMaterial({
      color: 0xf472b6,
      roughness: 0.36,
      metalness: 0.06,
    }),
    pinkTrim: new THREE.MeshStandardMaterial({
      color: 0xdb2777,
      roughness: 0.42,
      metalness: 0.08,
    }),
    gold: new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      roughness: 0.2,
      metalness: 0.86,
    }),
    curtain: new THREE.MeshStandardMaterial({
      color: 0x93c5fd,
      roughness: 0.9,
      metalness: 0.0,
    }),
    doraBlue: new THREE.MeshStandardMaterial({
      color: 0x0284c7,
      roughness: 0.32,
      metalness: 0.05,
    }),
    doraWhite: new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.38,
      metalness: 0.02,
    }),
    dorayakiBrown: new THREE.MeshStandardMaterial({
      color: 0xb45309,
      roughness: 0.72,
      metalness: 0.0,
    }),
    dorayakiBean: new THREE.MeshStandardMaterial({
      color: 0x451a03,
      roughness: 0.85,
      metalness: 0.0,
    }),
  };

  function addBox(
    w: number,
    h: number,
    d: number,
    lx: number,
    ly: number,
    lz: number,
    mat: THREE.Material,
    options?: {
      collide?: boolean;
      castShadow?: boolean;
      receiveShadow?: boolean;
      parent?: THREE.Object3D;
      colliderId?: string;
    },
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(lx, ly, lz);
    mesh.castShadow = options?.castShadow ?? true;
    mesh.receiveShadow = options?.receiveShadow ?? true;
    (options?.parent ?? group).add(mesh);

    if (options?.collide) {
      colliders.push({
        id: options.colliderId,
        minX: ox + lx - w / 2,
        maxX: ox + lx + w / 2,
        minY: ly - h / 2,
        maxY: ly + h / 2,
        minZ: oz + lz - d / 2,
        maxZ: oz + lz + d / 2,
        active: true,
      });
    }
    return mesh;
  }

  function addFloorZone(
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    y: number,
    surface: FloorZone['surface'],
    minPlayerY?: number,
    maxPlayerY?: number,
  ) {
    floorZones.push({
      minX: ox + minX,
      maxX: ox + maxX,
      minZ: oz + minZ,
      maxZ: oz + maxZ,
      y,
      surface,
      minPlayerY,
      maxPlayerY,
    });
  }

  // Helper: Recessed Japanese Window with Outer Trim, Mullions, Glass & Optional Shutters
  function addJapaneseWindow(
    lx: number,
    ly: number,
    lz: number,
    width: number,
    height: number,
    facing: 'N' | 'S' | 'W' | 'E',
    withShutters = false,
  ) {
    const winGroup = new THREE.Group();
    winGroup.position.set(lx, ly, lz);
    if (facing === 'W' || facing === 'E') {
      winGroup.rotation.y = Math.PI / 2;
    }

    // Outer deep sill & lintel
    const sill = new THREE.Mesh(new THREE.BoxGeometry(width + 0.22, 0.09, 0.34), mats.woodDark);
    sill.position.y = -height / 2;
    const topTrim = new THREE.Mesh(new THREE.BoxGeometry(width + 0.18, 0.08, 0.28), mats.woodDark);
    topTrim.position.y = height / 2;
    const leftTrim = new THREE.Mesh(new THREE.BoxGeometry(0.08, height, 0.28), mats.woodDark);
    leftTrim.position.x = -width / 2;
    const rightTrim = leftTrim.clone();
    rightTrim.position.x = width / 2;

    // Sliding double glass sashes (offset slightly in Z for realistic depth!)
    const paneL = new THREE.Mesh(new THREE.BoxGeometry(width * 0.5, height - 0.1, 0.04), mats.glass);
    paneL.position.set(-width * 0.24, 0, -0.02);
    const paneR = new THREE.Mesh(new THREE.BoxGeometry(width * 0.5, height - 0.1, 0.04), mats.glass);
    paneR.position.set(width * 0.24, 0, 0.02);

    // Inner sash mullions (vertical + horizontal crossbars)
    const centerBar = new THREE.Mesh(new THREE.BoxGeometry(0.06, height - 0.06, 0.12), mats.woodWarm);
    const hBar = new THREE.Mesh(new THREE.BoxGeometry(width - 0.08, 0.04, 0.09), mats.woodWarm);
    hBar.position.y = 0.06;

    winGroup.add(sill, topTrim, leftTrim, rightTrim, paneL, paneR, centerBar, hBar);

    // Classic Japanese Tobukuro wooden shutter box on side + sloped rain visor above!
    if (withShutters) {
      const shutterBox = new THREE.Mesh(
        new THREE.BoxGeometry(0.36, height + 0.08, 0.18),
        mats.woodSiding,
      );
      shutterBox.position.set(-width / 2 - 0.22, 0, facing === 'N' ? -0.14 : 0.14);
      const visor = new THREE.Mesh(
        new THREE.BoxGeometry(width + 0.55, 0.1, 0.65),
        mats.roof,
      );
      visor.position.set(0, height / 2 + 0.14, facing === 'N' ? -0.32 : 0.32);
      visor.rotation.x = facing === 'N' ? 0.28 : -0.28;
      visor.castShadow = true;
      winGroup.add(shutterBox, visor);
    }

    group.add(winGroup);
  }

  // =========================================================================
  // 1. FRONT YARD, CONCRETE + COPING WALL, GATE, MAILBOX, GARDEN TREE & BIKE
  // =========================================================================
  const yardPad = new THREE.Mesh(
    new THREE.BoxGeometry(19.2, 0.06, 22.0),
    new THREE.MeshStandardMaterial({ color: 0x6ba84e, roughness: 0.94 }),
  );
  yardPad.position.set(0, 0.01, -0.5);
  yardPad.receiveShadow = true;
  group.add(yardPad);

  // Curved natural flagstone stepping path from Gate to Genkan Porch
  const stepPath: [number, number, number][] = [
    [-0.85, -10.8, 0.52],
    [-0.55, -9.85, 0.48],
    [-0.9, -8.9, 0.54],
    [-0.6, -7.95, 0.5],
    [-0.75, -7.05, 0.56],
  ];
  for (const [sx, sz, sr] of stepPath) {
    const stone = new THREE.Mesh(new THREE.CylinderGeometry(sr, sr * 1.06, 0.07, 9), mats.stone);
    stone.scale.set(1.15, 1, 0.88);
    stone.position.set(sx, 0.055, sz);
    stone.receiveShadow = true;
    group.add(stone);
  }

  // Concrete Block Perimeter Wall + Terracotta Coping Caps + Cedar Slats on Front Left!
  addBox(7.1, 1.32, 0.28, -6.05, 0.66, -11.5, mats.concrete, { collide: true });
  addBox(7.2, 0.1, 0.38, -6.05, 1.37, -11.5, mats.roofRidge); // Coping cap!
  // Decorative wooden fence rails topping the front-left garden wall
  for (let fx = -9.2; fx <= -2.9; fx += 0.42) {
    addBox(0.08, 0.42, 0.06, fx, 1.58, -11.5, mats.woodWarm);
  }
  addBox(6.8, 0.06, 0.08, -6.05, 1.78, -11.5, mats.woodDark);

  // Front Wall East segment + Terracotta Coping Cap
  addBox(9.2, 1.32, 0.28, 4.95, 0.66, -11.5, mats.concrete, { collide: true });
  addBox(9.3, 0.1, 0.38, 4.95, 1.37, -11.5, mats.roofRidge);

  // Side & Back perimeter walls
  addBox(0.28, 1.45, 22.0, -9.5, 0.725, -0.5, mats.concrete, { collide: true });
  addBox(0.28, 1.45, 22.0, 9.5, 0.725, -0.5, mats.concrete, { collide: true });
  addBox(19.2, 1.45, 0.28, 0, 0.725, 10.5, mats.concrete, { collide: true });

  // Sculpted Stone Gate Pillars with Beveled Caps
  for (const gx of [-2.55, 0.35]) {
    addBox(0.46, 1.78, 0.46, gx, 0.89, -11.5, mats.stone, { collide: true });
    addBox(0.56, 0.12, 0.56, gx, 1.84, -11.5, mats.woodDark);
    const capPyr = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.18, 4), mats.roofRidge);
    capPyr.position.set(gx, 1.98, -11.5);
    capPyr.rotation.y = Math.PI / 4;
    group.add(capPyr);
  }

  // Engraved Wooden "野比 (NOBI)" Nameplate
  const plateMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.4, 0.2, 0.04),
    new THREE.MeshStandardMaterial({ map: textures.nameplate, roughness: 0.42 }),
  );
  plateMesh.position.set(0.35, 1.38, -11.75);
  group.add(plateMesh);

  // Sculpted Curved Red Steel Mailbox on West Pillar
  const mailbox = new THREE.Group();
  mailbox.position.set(-2.55, 1.36, -11.82);
  const mbBase = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.18, 0.26), mats.redAccent);
  const mbTop = new THREE.Mesh(
    new THREE.CylinderGeometry(0.13, 0.13, 0.34, 14, 1, false, 0, Math.PI),
    mats.redAccent,
  );
  mbTop.rotation.z = Math.PI / 2;
  mbTop.rotation.y = Math.PI / 2;
  mbTop.position.y = 0.09;
  const mbSlot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.03, 0.04), mats.metal);
  mbSlot.position.set(0, 0.06, -0.14);
  mailbox.add(mbBase, mbTop, mbSlot);
  group.add(mailbox);

  // Interactive Traditional Wooden Lattice Front Gate
  const frontGateGroup = new THREE.Group();
  frontGateGroup.position.set(-1.1, 0.75, -11.5);
  const gateTopRail = new THREE.Mesh(new THREE.BoxGeometry(2.48, 0.12, 0.12), mats.woodDark);
  gateTopRail.position.y = 0.62;
  const gateMidRail = new THREE.Mesh(new THREE.BoxGeometry(2.48, 0.1, 0.1), mats.woodDark);
  const gateBotRail = new THREE.Mesh(new THREE.BoxGeometry(2.48, 0.12, 0.12), mats.woodDark);
  gateBotRail.position.y = -0.62;
  frontGateGroup.add(gateTopRail, gateMidRail, gateBotRail);
  for (let s = -1.12; s <= 1.12; s += 0.18) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.24, 0.06), mats.woodWarm);
    slat.position.set(s, 0, 0);
    slat.castShadow = true;
    frontGateGroup.add(slat);
  }
  group.add(frontGateGroup);

  const frontGateCollider: ColliderBox = {
    id: 'front-gate-col',
    minX: ox - 2.35,
    maxX: ox + 0.15,
    minY: 0,
    maxY: 1.5,
    minZ: oz - 11.65,
    maxZ: oz - 11.35,
    active: true,
  };
  colliders.push(frontGateCollider);

  doors.push({
    id: 'front-gate',
    mesh: frontGateGroup,
    isOpen: false,
    openProgress: 0,
    closedPos: new THREE.Vector3(-1.1, 0.75, -11.5),
    openPos: new THREE.Vector3(-3.45, 0.75, -11.28),
    collider: frontGateCollider,
    autoOpen: true,
    worldX: ox - 1.1,
    worldY: 1.0,
    worldZ: oz - 11.5,
  });

  interactives.push({
    id: 'front-gate',
    label: 'Nobi Residence Front Gate',
    actionText: 'Open / Close Gate',
    x: ox - 1.1,
    y: 1.0,
    z: oz - 11.5,
    radius: 2.6,
    type: 'door',
    floor: 0,
  });

  // Sculpted Japanese Garden Maple / Pine Tree in Front-East Yard!
  const gardenTree = new THREE.Group();
  gardenTree.position.set(6.4, 0, -8.4);
  const gTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.3, 2.5, 10), mats.woodDark);
  gTrunk.position.y = 1.25;
  gTrunk.rotation.z = 0.08;
  gTrunk.castShadow = true;
  const gBranch1 = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, 1.6, 8), mats.woodDark);
  gBranch1.position.set(-0.65, 2.3, 0.2);
  gBranch1.rotation.z = 0.72;
  const gBranch2 = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 1.5, 8), mats.woodDark);
  gBranch2.position.set(0.65, 2.5, -0.2);
  gBranch2.rotation.z = -0.68;
  const leafMat1 = new THREE.MeshStandardMaterial({ color: 0x3b8c3b, roughness: 0.88 });
  const leafMat2 = new THREE.MeshStandardMaterial({ color: 0x4ea649, roughness: 0.86 });
  for (const [lx, ly, lz, r, alt] of [
    [0, 3.3, 0, 1.35, 0],
    [-1.15, 2.85, 0.35, 0.95, 1],
    [1.1, 3.0, -0.3, 1.0, 0],
    [0.15, 3.9, 0.25, 0.92, 1],
  ] as [number, number, number, number, number][]) {
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), alt ? leafMat2 : leafMat1);
    puff.scale.set(1.2, 0.78, 1.15);
    puff.position.set(lx, ly, lz);
    puff.castShadow = true;
    gardenTree.add(puff);
  }
  gardenTree.add(gTrunk, gBranch1, gBranch2);
  group.add(gardenTree);
  colliders.push({
    minX: ox + 5.9,
    maxX: ox + 6.9,
    minY: 0,
    maxY: 3.0,
    minZ: oz - 8.9,
    maxZ: oz - 7.9,
    active: true,
  });

  // Classic Japanese Bicycle (Mama-chari) parked near Front Porch!
  const bike = new THREE.Group();
  bike.position.set(2.3, 0, -7.2);
  bike.rotation.y = -0.45;
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
  const bikePaint = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.28, metalness: 0.45 });
  for (const bz of [-0.52, 0.52]) {
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.045, 8, 20), tireMat);
    tire.rotation.y = Math.PI / 2;
    tire.position.set(0, 0.36, bz);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.015, 6, 16), mats.metal);
    rim.rotation.y = Math.PI / 2;
    rim.position.set(0, 0.36, bz);
    bike.add(tire, rim);
  }
  const frameBar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.95, 8), bikePaint);
  frameBar.rotation.x = Math.PI / 2 - 0.15;
  frameBar.position.set(0, 0.58, 0);
  const seatPost = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.55, 8), bikePaint);
  seatPost.position.set(0, 0.65, -0.25);
  const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.07, 0.28), mats.woodDark);
  saddle.position.set(0, 0.92, -0.27);
  const handlePost = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.68, 8), mats.metal);
  handlePost.position.set(0, 0.76, 0.42);
  const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.54, 8), mats.metal);
  handlebar.rotation.z = Math.PI / 2;
  handlebar.position.set(0, 1.08, 0.42);
  const basket = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.26), mats.darkMetal);
  basket.position.set(0, 0.88, 0.62);
  bike.add(frameBar, seatPost, saddle, handlePost, handlebar, basket);
  group.add(bike);

  // Lush Garden Bushes & Flowerbeds along Front Yard
  const bushMat = new THREE.MeshStandardMaterial({ color: 0x3b8a39, roughness: 0.92 });
  const flowerColors = [0xf43f5e, 0xfbbf24, 0xfb7185, 0xa855f7];
  const bushCoords: [number, number, number][] = [
    [-7.8, 0.48, -9.8],
    [-6.1, 0.44, -10.1],
    [-4.3, 0.5, -9.6],
    [2.6, 0.45, -10.0],
    [4.4, 0.52, -9.8],
    [-8.2, 0.56, -4.5],
    [-8.2, 0.5, 2.0],
    [8.0, 0.52, -3.5],
    [8.0, 0.5, 4.5],
  ];
  bushCoords.forEach(([bx, by, bz], idx) => {
    const bGroup = new THREE.Group();
    bGroup.position.set(bx, 0, bz);
    for (let k = 0; k < 3; k++) {
      const sub = new THREE.Mesh(new THREE.IcosahedronGeometry(by * (0.95 - k * 0.14), 1), bushMat);
      sub.position.set((k - 1) * 0.34, by * 0.72, (k % 2) * 0.15);
      sub.scale.set(1.1, 0.82, 1.05);
      sub.castShadow = true;
      bGroup.add(sub);
    }
    const fMat = new THREE.MeshStandardMaterial({
      color: flowerColors[idx % flowerColors.length],
      roughness: 0.7,
    });
    for (let f = 0; f < 4; f++) {
      const fl = new THREE.Mesh(new THREE.SphereGeometry(0.075, 6, 6), fMat);
      fl.position.set((f - 1.5) * 0.24, by * 1.05 + (f % 2) * 0.08, 0.26);
      bGroup.add(fl);
    }
    group.add(bGroup);
  });

  // Authentic Genkan Porch Canopy with Supporting Timber Pillar & Warm Lantern Sconce
  addBox(3.0, 0.14, 1.55, -0.7, 0.07, -6.5, mats.stone, { receiveShadow: true });
  const porchPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 2.75, 10), mats.woodDark);
  porchPillar.position.set(-2.05, 1.48, -7.12);
  porchPillar.castShadow = true;
  const porchPedestal = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.28), mats.stone);
  porchPedestal.position.set(-2.05, 0.22, -7.12);
  const porchAwning = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.14, 1.9), mats.roof);
  porchAwning.position.set(-0.7, 2.98, -6.62);
  porchAwning.rotation.x = 0.24;
  porchAwning.castShadow = true;
  // Wooden rafters under porch roof
  for (let rx = -2.1; rx <= 0.7; rx += 0.56) {
    const raf = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 1.8), mats.woodDark);
    raf.position.set(rx, 2.9, -6.62);
    raf.rotation.x = 0.24;
    group.add(raf);
  }
  const lanternFrame = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.3, 0.18), mats.woodDark);
  lanternFrame.position.set(0.68, 2.32, -5.96);
  const lanternCore = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.22, 0.14),
    new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfde047,
      emissiveIntensity: 1.0,
      roughness: 0.2,
    }),
  );
  lanternCore.position.set(0.68, 2.32, -5.97);
  group.add(porchPillar, porchPedestal, porchAwning, lanternFrame, lanternCore);

  // Exterior Air Conditioner Outdoor Unit (classic realistic Japanese suburban touch!)
  const acGroup = new THREE.Group();
  acGroup.position.set(4.5, 0.48, -6.15);
  const acBox = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.62, 0.34), mats.doraWhite);
  const acGrille = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.04, 16), mats.darkMetal);
  acGrille.rotation.x = Math.PI / 2;
  acGrille.position.set(-0.14, 0, -0.17);
  const acPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.6, 8), mats.stone);
  acPipe.position.set(0.52, 1.15, 0.14);
  acGroup.add(acBox, acGrille, acPipe);
  group.add(acGroup);

  // =========================================================================
  // 2. GROUND FLOOR (1F) — FOUNDATION & FLOORS
  // =========================================================================
  addBox(13.24, 0.24, 11.84, 0, 0.12, 0, mats.stone, { receiveShadow: true });

  // Genkan Entry Tile
  addBox(3.0, 0.04, 1.6, -0.7, 0.1, -5.0, mats.genkanTile, { castShadow: false });
  addFloorZone(-2.2, 0.8, -5.8, -4.2, 0.12, 'tile', -0.5, 2.5);

  // Hallway Polished Oak Wood Floor
  addBox(3.0, 0.04, 10.0, -0.7, 0.24, 0.8, mats.woodFloor, { castShadow: false });
  addFloorZone(-2.2, 0.8, -4.2, 5.8, 0.26, 'wood', -0.5, 2.5);
  addBox(1.6, 0.04, 11.6, 1.6, 0.24, 0, mats.woodFloor, { castShadow: false });
  addFloorZone(0.8, 2.4, -5.8, -2.4, 0.26, 'wood', -0.5, 2.5);
  addFloorZone(0.8, 2.4, 2.8, 5.8, 0.26, 'wood', -0.5, 2.2);

  // Living Room Tatami
  addBox(4.3, 0.04, 7.6, -4.35, 0.24, -2.0, mats.tatami, { castShadow: false });
  addFloorZone(-6.5, -2.2, -5.8, 1.8, 0.26, 'tatami', -0.5, 2.5);

  // Kitchen Tile
  addBox(4.3, 0.04, 4.0, -4.35, 0.24, 3.8, mats.kitchenTile, { castShadow: false });
  addFloorZone(-6.5, -2.2, 1.8, 5.8, 0.26, 'tile', -0.5, 2.5);

  // Parents' Washitsu Tatami
  addBox(4.1, 0.04, 5.2, 4.45, 0.24, 3.2, mats.tatami, { castShadow: false });
  addFloorZone(2.4, 6.5, 0.6, 5.8, 0.26, 'tatami', -0.5, 2.5);

  // Washroom Tile
  addBox(4.1, 0.04, 6.4, 4.45, 0.24, -2.6, mats.bathTile, { castShadow: false });
  addFloorZone(2.4, 6.5, -5.8, 0.6, 0.26, 'tile', -0.5, 2.5);

  // West Side Engawa Wooden Veranda with Support Posts
  addBox(1.25, 0.14, 6.6, -7.12, 0.2, -1.6, mats.woodWarm, { receiveShadow: true });
  for (let ez = -4.6; ez <= 1.4; ez += 2.0) {
    addBox(0.14, 0.22, 0.14, -7.62, 0.11, ez, mats.stone);
  }
  addFloorZone(-7.75, -6.5, -4.9, 1.7, 0.27, 'wood', -0.5, 2.5);

  // =========================================================================
  // 3. 1F EXTERIOR TWO-TONE WALLS (CEDAR CLAPBOARD LOWER + STUCCO UPPER!)
  // =========================================================================
  const h1 = 3.4;
  const y1 = 0.25 + h1 / 2;
  const wt = 0.22;

  // Exposed Dark Timber Corner Pillars (Hashira) & Horizontal Belt Rail around 1F exterior!
  for (const [cx, cz] of [
    [-6.55, -5.85],
    [6.55, -5.85],
    [-6.55, 5.85],
    [6.55, 5.85],
    [-2.2, -5.85],
    [2.5, -5.85],
  ]) {
    addBox(0.18, h1 + 0.1, 0.18, cx, y1, cz, mats.woodDark);
  }
  // Rain downspouts at front-west and front-east corners
  for (const dx of [-6.68, 6.68]) {
    const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 3.6, 8), mats.darkMetal);
    spout.position.set(dx, 1.9, -5.88);
    group.add(spout);
  }

  // --- NORTH EXTERIOR WALL (Z = -5.8) ---
  // West Living Room Wall with two-tone wood siding lower + plaster upper + wide shuttered window!
  addBox(1.1, h1, wt, -5.95, y1, -5.8, mats.plasterExt, { collide: true });
  addBox(1.1, 1.1, 0.04, -5.95, 0.8, -5.92, mats.woodSiding);
  addBox(2.4, 0.8, wt, -4.2, 0.65, -5.8, mats.woodSiding, { collide: true });
  addBox(2.4, 1.0, wt, -4.2, 3.15, -5.8, mats.plasterExt, { collide: true });
  addBox(1.2, h1, wt, -2.4, y1, -5.8, mats.plasterExt, { collide: true });
  addBox(1.2, 1.1, 0.04, -2.4, 0.8, -5.92, mats.woodSiding);
  addJapaneseWindow(-4.2, 1.85, -5.8, 2.4, 1.6, 'N', true);

  // Front Doorway Header
  addBox(2.2, 1.0, wt, -0.7, 3.15, -5.8, mats.plasterExt, { collide: true });

  // Authentic Wooden Koshi-do Lattice Genkan Front Sliding Door
  const frontDoorGroup = new THREE.Group();
  frontDoorGroup.position.set(-0.7, 1.4, -5.8);
  const fDoorFrame = new THREE.Mesh(new THREE.BoxGeometry(2.16, 2.46, 0.1), mats.woodDark);
  fDoorFrame.castShadow = true;
  frontDoorGroup.add(fDoorFrame);
  const fDoorGlass = new THREE.Mesh(new THREE.BoxGeometry(1.9, 2.0, 0.06), mats.glass);
  fDoorGlass.position.y = 0.08;
  frontDoorGroup.add(fDoorGlass);
  // Crisp vertical wooden lattice slats across the glass
  for (let gx = -0.84; gx <= 0.84; gx += 0.14) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.035, 2.1, 0.115), mats.woodWarm);
    slat.position.set(gx, 0.08, 0);
    frontDoorGroup.add(slat);
  }
  const fHandle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.36, 0.18), mats.gold);
  fHandle.position.set(0.86, -0.1, 0);
  frontDoorGroup.add(fHandle);
  group.add(frontDoorGroup);

  const frontDoorCollider: ColliderBox = {
    id: 'front-door-col',
    minX: ox - 1.8,
    maxX: ox + 0.4,
    minY: 0,
    maxY: 2.65,
    minZ: oz - 5.95,
    maxZ: oz - 5.65,
    active: true,
  };
  colliders.push(frontDoorCollider);

  doors.push({
    id: 'front-door',
    mesh: frontDoorGroup,
    isOpen: false,
    openProgress: 0,
    closedPos: new THREE.Vector3(-0.7, 1.4, -5.8),
    openPos: new THREE.Vector3(1.35, 1.4, -5.66),
    collider: frontDoorCollider,
    autoOpen: true,
    worldX: ox - 0.7,
    worldY: 1.4,
    worldZ: oz - 5.8,
  });

  interactives.push({
    id: 'front-door',
    label: "Nobita's Front Door",
    actionText: 'Slide Door',
    x: ox - 0.7,
    y: 1.4,
    z: oz - 5.8,
    radius: 2.3,
    type: 'door',
    floor: 1,
  });

  // North Wall East of Front Door
  addBox(3.1, h1, wt, 1.95, y1, -5.8, mats.plasterExt, { collide: true });
  addBox(3.1, 1.1, 0.04, 1.95, 0.8, -5.92, mats.woodSiding);
  addBox(2.0, 1.25, wt, 4.5, 0.875, -5.8, mats.woodSiding, { collide: true });
  addBox(2.0, 0.95, wt, 4.5, 3.175, -5.8, mats.plasterExt, { collide: true });
  addJapaneseWindow(4.5, 2.1, -5.8, 2.0, 1.2, 'N', false);
  addBox(1.0, h1, wt, 6.0, y1, -5.8, mats.plasterExt, { collide: true });
  addBox(1.0, 1.1, 0.04, 6.0, 0.8, -5.92, mats.woodSiding);

  // --- SOUTH EXTERIOR WALL (Z = +5.8) ---
  addBox(5.1, h1, wt, -3.95, y1, 5.8, mats.plasterExt, { collide: true });
  addBox(1.6, 1.0, wt, -0.6, 3.15, 5.8, mats.plasterExt, { collide: true });
  const backDoor = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.4, 0.08), mats.shoji);
  backDoor.position.set(-0.6, 1.45, 5.8);
  group.add(backDoor);
  const backDoorCol: ColliderBox = {
    minX: ox - 1.4,
    maxX: ox + 0.2,
    minY: 0,
    maxY: 2.6,
    minZ: oz + 5.65,
    maxZ: oz + 5.95,
    active: true,
  };
  colliders.push(backDoorCol);
  doors.push({
    id: 'back-door',
    mesh: backDoor,
    isOpen: false,
    openProgress: 0,
    closedPos: new THREE.Vector3(-0.6, 1.45, 5.8),
    openPos: new THREE.Vector3(0.95, 1.45, 5.68),
    collider: backDoorCol,
    autoOpen: true,
    worldX: ox - 0.6,
    worldY: 1.4,
    worldZ: oz + 5.8,
  });
  interactives.push({
    id: 'back-door',
    label: 'Backyard Sliding Door',
    actionText: 'Slide Door',
    x: ox - 0.6,
    y: 1.4,
    z: oz + 5.8,
    radius: 2.2,
    type: 'door',
    floor: 1,
  });

  addBox(3.0, h1, wt, 1.7, y1, 5.8, mats.plasterExt, { collide: true });
  addBox(2.2, 0.9, wt, 4.3, 0.7, 5.8, mats.woodSiding, { collide: true });
  addBox(2.2, 1.0, wt, 4.3, 3.15, 5.8, mats.plasterExt, { collide: true });
  addJapaneseWindow(4.3, 1.9, 5.8, 2.2, 1.5, 'S', false);
  addBox(1.1, h1, wt, 5.95, y1, 5.8, mats.plasterExt, { collide: true });

  // --- WEST EXTERIOR WALL (X = -6.5) ---
  addBox(wt, h1, 1.8, -6.5, y1, -4.9, mats.plasterExt, { collide: true });
  addBox(wt, 0.95, 4.6, -6.5, 3.175, -1.7, mats.plasterExt, { collide: true });
  addBox(0.08, 2.45, 2.3, -6.5, 1.475, -2.85, mats.glass, { castShadow: false, collide: true });
  addBox(0.14, 0.08, 4.6, -6.5, 2.68, -1.7, mats.woodDark);
  const engawaDoor = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.45, 2.3), mats.shoji);
  engawaDoor.position.set(-6.5, 1.475, -0.55);
  group.add(engawaDoor);
  const engawaCol: ColliderBox = {
    minX: ox - 6.65,
    maxX: ox - 6.35,
    minY: 0,
    maxY: 2.65,
    minZ: oz - 1.7,
    maxZ: oz + 0.6,
    active: true,
  };
  colliders.push(engawaCol);
  doors.push({
    id: 'engawa-door',
    mesh: engawaDoor,
    isOpen: false,
    openProgress: 0,
    closedPos: new THREE.Vector3(-6.5, 1.475, -0.55),
    openPos: new THREE.Vector3(-6.38, 1.475, -2.65),
    collider: engawaCol,
    autoOpen: true,
    worldX: ox - 6.5,
    worldY: 1.45,
    worldZ: oz - 0.55,
  });
  interactives.push({
    id: 'engawa-door',
    label: 'Engawa Veranda Shoji',
    actionText: 'Slide Veranda Door',
    x: ox - 6.5,
    y: 1.45,
    z: oz - 0.55,
    radius: 2.3,
    type: 'door',
    floor: 1,
  });

  addBox(wt, h1, 2.0, -6.5, y1, 1.6, mats.plasterExt, { collide: true });
  addBox(wt, 1.1, 2.0, -6.5, 0.8, 3.6, mats.woodSiding, { collide: true });
  addBox(wt, 1.0, 2.0, -6.5, 3.15, 3.6, mats.plasterExt, { collide: true });
  addJapaneseWindow(-6.5, 2.0, 3.6, 2.0, 1.3, 'W', false);
  addBox(wt, h1, 1.2, -6.5, y1, 5.2, mats.plasterExt, { collide: true });

  // --- EAST EXTERIOR WALL (X = +6.5) ---
  addBox(wt, h1, 11.6, 6.5, y1, 0, mats.plasterExt, { collide: true });
  addBox(0.04, 1.1, 11.6, 6.62, 0.8, 0, mats.woodSiding);

  // --- 1F INTERIOR PARTITION WALLS + WOODEN DOORWAY TRIM ---
  addBox(0.16, h1, 3.0, -2.2, y1, -4.3, mats.plasterInt, { collide: true });
  addBox(0.16, 0.9, 2.0, -2.2, 3.2, -1.8, mats.plasterInt);
  addBox(0.22, 0.1, 2.1, -2.2, 2.72, -1.8, mats.woodDark); // Wooden lintel
  addBox(0.16, h1, 3.4, -2.2, y1, 0.9, mats.plasterInt, { collide: true });
  addBox(0.16, 0.9, 2.0, -2.2, 3.2, 3.6, mats.plasterInt);
  addBox(0.22, 0.1, 2.1, -2.2, 2.72, 3.6, mats.woodDark);
  addBox(0.16, h1, 1.2, -2.2, y1, 5.2, mats.plasterInt, { collide: true });

  // Living Room / Kitchen Divider
  addBox(1.3, h1, 0.16, -5.85, y1, 1.8, mats.plasterInt, { collide: true });
  addBox(2.2, 0.9, 0.16, -4.1, 3.2, 1.8, mats.plasterInt);
  addBox(2.3, 0.1, 0.22, -4.1, 2.72, 1.8, mats.woodDark);
  addBox(0.8, h1, 0.16, -2.6, y1, 1.8, mats.plasterInt, { collide: true });

  // East Wing Divider
  addBox(0.16, h1, 1.2, 2.4, y1, -5.2, mats.plasterInt, { collide: true });
  addBox(0.16, 0.95, 1.4, 2.4, 3.175, -3.9, mats.plasterInt);
  addBox(0.16, h1, 6.4, 2.4, y1, 0.0, mats.plasterInt, { collide: true });
  addBox(0.16, 0.95, 1.6, 2.4, 3.175, 4.0, mats.plasterInt);
  addBox(0.16, h1, 1.0, 2.4, y1, 5.3, mats.plasterInt, { collide: true });

  // Washroom / Parents' Room Divider
  addBox(4.1, h1, 0.16, 4.45, y1, 0.6, mats.plasterInt, { collide: true });

  // =========================================================================
  // 4. DETAILED WOODEN STAIRCASE (OVERHANGING TREADS & TURNED BALUSTERS)
  // =========================================================================
  const stepCount = 14;
  const stairStartZ = -2.4;
  const stairEndZ = 2.8;
  const stairStartY = 0.25;
  const stairEndY = 3.75;
  const stepDepth = (stairEndZ - stairStartZ) / stepCount;
  const stepRise = (stairEndY - stairStartY) / stepCount;

  for (let i = 0; i < stepCount; i++) {
    const sz = stairStartZ + (i + 0.5) * stepDepth;
    const topY = stairStartY + (i + 1) * stepRise;
    const stepH = topY - 0.25;
    // Darker riser block
    addBox(1.52, stepH - 0.04, stepDepth, 1.6, 0.25 + (stepH - 0.04) / 2, sz, mats.woodDark);
    // Warm overhanging oak tread plank!
    addBox(1.58, 0.05, stepDepth + 0.06, 1.6, topY - 0.025, sz - 0.02, mats.woodWarm);
  }

  const railLen = Math.hypot(stairEndZ - stairStartZ, stairEndY - stairStartY);
  const railAngle = Math.atan2(stairEndY - stairStartY, stairEndZ - stairStartZ);
  const handrail = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042, 0.042, railLen + 0.2, 10),
    mats.woodDark,
  );
  handrail.position.set(0.84, (stairStartY + stairEndY) / 2 + 0.92, (stairStartZ + stairEndZ) / 2);
  handrail.rotation.x = Math.PI / 2 - railAngle;
  group.add(handrail);

  for (let p = 0; p <= 10; p++) {
    const t = p / 10;
    const pz = stairStartZ + t * (stairEndZ - stairStartZ);
    const py = stairStartY + t * (stairEndY - stairStartY);
    const baluster = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.92, 8), mats.woodWarm);
    baluster.position.set(0.84, py + 0.46, pz);
    group.add(baluster);
  }

  colliders.push({
    minX: ox + 0.72,
    maxX: ox + 0.88,
    minY: 0.25,
    maxY: 4.5,
    minZ: oz - 2.2,
    maxZ: oz + 2.75,
    active: true,
  });

  stairZones.push({
    minX: ox + 0.82,
    maxX: ox + 2.4,
    minZ: oz + stairStartZ - 0.2,
    maxZ: oz + stairEndZ + 0.2,
    startZ: oz + stairStartZ,
    endZ: oz + stairEndZ,
    startY: stairStartY,
    endY: stairEndY,
  });

  // =========================================================================
  // 5. SCULPTED 1F FURNITURE & ICONIC ANIME PROPS
  // =========================================================================
  // Genkan Shoe Cabinet with sliding wooden doors + ceramic vase on top
  addBox(0.42, 0.92, 1.35, 0.55, 0.72, -4.9, mats.woodWarm, { collide: true });
  const vase = new THREE.Mesh(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.07, 0),
        new THREE.Vector2(0.11, 0.14),
        new THREE.Vector2(0.06, 0.28),
        new THREE.Vector2(0.08, 0.34),
      ],
      14,
    ),
    new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.2, metalness: 0.1 }),
  );
  vase.position.set(0.55, 1.18, -4.9);
  group.add(vase);

  // --- LIVING ROOM (IMA): Rounded Chabudai, Puffy Zabuton Cushions, Sculpted CRT TV, Tea Set ---
  // Rounded-edge low Chabudai table
  const tableTop = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.07, 1.16), mats.woodDark);
  tableTop.position.set(-4.35, 0.64, -2.1);
  tableTop.castShadow = true;
  group.add(tableTop);
  for (const [lx, lz] of [
    [-0.68, -0.44],
    [0.68, -0.44],
    [-0.68, 0.44],
    [0.68, 0.44],
  ]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.032, 0.38, 10), mats.woodDark);
    leg.position.set(-4.35 + lx, 0.45, -2.1 + lz);
    group.add(leg);
  }
  colliders.push({
    minX: ox - 5.2,
    maxX: ox - 3.5,
    minY: 0.25,
    maxY: 0.85,
    minZ: oz - 2.7,
    maxZ: oz - 1.5,
    active: true,
  });

  // 4 Sculpted Puffy Zabuton Floor Cushions (flattened spheres, NOT flat boxes!)
  const cushionColors = [0xc23b2b, 0x2563eb, 0x2e8b57, 0xd97706];
  const cushionCoords: [number, number][] = [
    [-4.35, -3.08],
    [-4.35, -1.12],
    [-5.56, -2.1],
    [-3.14, -2.1],
  ];
  cushionCoords.forEach(([cx, cz], idx) => {
    const cMat = new THREE.MeshStandardMaterial({ color: cushionColors[idx], roughness: 0.92 });
    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.35, 16, 10), cMat);
    puff.scale.set(1.05, 0.24, 1.05);
    puff.position.set(cx, 0.32, cz);
    puff.castShadow = true;
    group.add(puff);
  });

  // Ceramic Kyusu Teapot + Cups on Lacquer Tray
  const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.22, 0.025, 18), mats.woodDark);
  tray.position.set(-4.0, 0.69, -2.0);
  const potBody = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 14, 12),
    new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.25 }),
  );
  potBody.scale.set(1.05, 0.82, 1.05);
  potBody.position.set(-4.0, 0.78, -2.0);
  const potSpout = new THREE.Mesh(
    new THREE.CylinderGeometry(0.015, 0.025, 0.12, 8),
    new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.25 }),
  );
  potSpout.position.set(-3.89, 0.8, -2.0);
  potSpout.rotation.z = -0.8;
  group.add(tray, potBody, potSpout);

  // Collectible / Healing Dorayaki Plate Helper
  const makeDorayakiPlate = (
    id: string,
    label: string,
    lx: number,
    ly: number,
    lz: number,
    floor: 1 | 2,
  ) => {
    const dGroup = new THREE.Group();
    dGroup.position.set(lx, ly, lz);
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.16, 0.03, 18), mats.doraWhite);
    dGroup.add(plate);
    for (let k = 0; k < 3; k++) {
      const py = 0.045 + k * 0.068;
      const dx = (k - 1) * 0.055;
      const topBun = new THREE.Mesh(new THREE.SphereGeometry(0.095, 14, 10), mats.dorayakiBrown);
      topBun.scale.set(1, 0.34, 1);
      topBun.position.set(dx, py + 0.02, 0);
      const filling = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.024, 14), mats.dorayakiBean);
      filling.position.set(dx, py, 0);
      const botBun = topBun.clone();
      botBun.position.set(dx, py - 0.02, 0);
      dGroup.add(topBun, filling, botBun);
    }
    group.add(dGroup);
    dorayakiMeshes.set(id, dGroup);
    interactives.push({
      id,
      label,
      actionText: 'Eat Dorayaki (+35 HP)',
      x: ox + lx,
      y: ly,
      z: oz + lz,
      radius: 2.2,
      type: 'dorayaki',
      floor,
    });
  };
  makeDorayakiPlate('dorayaki-living', 'Mom’s Fresh Dorayaki', -4.62, 0.69, -2.15, 1);

  // Detailed Vintage Japanese CRT Television with Rotary Dials & Curved Screen
  const tvGroup = new THREE.Group();
  tvGroup.position.set(-5.55, 0.26, -4.9);
  tvGroup.rotation.y = Math.PI / 5;
  const tvStand = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.56, 0.56), mats.woodWarm);
  tvStand.position.y = 0.28;
  const tvBody = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.74, 0.58), mats.woodDark);
  tvBody.position.y = 0.93;
  const tvBezel = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.62, 0.05), mats.darkMetal);
  tvBezel.position.set(0, 0.93, 0.28);
  const tvScreenMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.66, 0.5),
    new THREE.MeshStandardMaterial({
      map: textures.tvScreen,
      emissive: 0x38bdf8,
      emissiveMap: textures.tvScreen,
      emissiveIntensity: 0.5,
      roughness: 0.1,
    }),
  );
  tvScreenMesh.position.set(-0.08, 0.93, 0.31);
  // Rotary VHF/UHF channel dials
  for (const dy of [1.08, 0.94]) {
    const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.05, 12), mats.metal);
    dial.rotation.x = Math.PI / 2;
    dial.position.set(0.34, dy, 0.3);
    tvGroup.add(dial);
  }
  for (const dir of [-1, 1]) {
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.58, 6), mats.metal);
    ant.position.set(dir * 0.16, 1.52, 0);
    ant.rotation.z = dir * -0.45;
    tvGroup.add(ant);
  }
  tvGroup.add(tvStand, tvBody, tvBezel, tvScreenMesh);
  group.add(tvGroup);
  colliders.push({
    minX: ox - 6.2,
    maxX: ox - 4.95,
    minY: 0.25,
    maxY: 1.8,
    minZ: oz - 5.5,
    maxZ: oz - 4.35,
    active: true,
  });

  // Living Room Calendar, Sideboard & Indoor Potted Plant
  const calMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.02, 0.65, 0.48),
    new THREE.MeshStandardMaterial({ map: textures.calendar, roughness: 0.8 }),
  );
  calMesh.position.set(-2.3, 2.05, 0.4);
  group.add(calMesh);
  addBox(0.55, 0.95, 1.5, -2.55, 0.72, 0.45, mats.woodWarm, { collide: true });

  // --- KITCHEN (DAIDOKORO): Counter, Curved Faucet, Stove + Kettle, Vintage Mint Fridge ---
  addBox(0.75, 0.92, 3.6, -6.02, 0.71, 3.8, mats.woodLight, { collide: true });
  addBox(0.52, 0.05, 0.95, -5.98, 1.19, 3.1, mats.metal);
  const faucetPipe = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.02, 8, 14, Math.PI), mats.metal);
  faucetPipe.position.set(-6.15, 1.38, 3.1);
  group.add(faucetPipe);

  addBox(0.55, 0.08, 0.8, -5.98, 1.21, 4.4, mats.darkMetal);
  const kettle = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 12), mats.metal);
  kettle.scale.set(1.1, 0.78, 1.1);
  kettle.position.set(-5.98, 1.35, 4.4);
  const kHandle = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.016, 8, 14, Math.PI), mats.darkMetal);
  kHandle.position.set(-5.98, 1.44, 4.4);
  group.add(kettle, kHandle);

  // Vintage Mint-Green Refrigerator with chrome handles
  addBox(0.8, 1.85, 0.82, -4.95, 1.18, 5.25, mats.fridge, { collide: true });
  addBox(0.04, 0.48, 0.06, -4.53, 1.56, 4.95, mats.metal);
  addBox(0.04, 0.28, 0.06, -4.53, 1.05, 4.95, mats.metal);

  // Kitchen Dining Table & Dorayaki #2
  addBox(1.3, 0.07, 0.95, -3.7, 0.98, 3.6, mats.woodWarm, { collide: true });
  for (const [tx, tz] of [
    [-0.55, -0.38],
    [0.55, -0.38],
    [-0.55, 0.38],
    [0.55, 0.38],
  ]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.028, 0.72, 8), mats.woodDark);
    leg.position.set(-3.7 + tx, 0.62, 3.6 + tz);
    group.add(leg);
  }
  makeDorayakiPlate('dorayaki-kitchen', 'Kitchen Dorayaki Snack', -3.7, 1.04, 3.6, 1);

  // --- PARENTS' ROOM (WASHITSU) ---
  const futonPad = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.2, 2.2), mats.doraWhite);
  futonPad.position.set(4.8, 0.36, 3.4);
  const futonBlanket = new THREE.Mesh(
    new THREE.BoxGeometry(1.68, 0.16, 1.45),
    new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.9 }),
  );
  futonBlanket.position.set(4.8, 0.52, 3.7);
  const pPillow = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), mats.doraWhite);
  pPillow.scale.set(1.5, 0.45, 0.9);
  pPillow.position.set(4.8, 0.52, 2.55);
  group.add(futonPad, futonBlanket, pPillow);

  const scrollMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.65, 1.35, 0.03),
    new THREE.MeshStandardMaterial({ map: textures.scrollArt, roughness: 0.85 }),
  );
  scrollMesh.position.set(4.5, 2.05, 0.72);
  group.add(scrollMesh);
  addBox(1.2, 0.85, 0.5, 5.65, 0.68, 1.35, mats.woodDark, { collide: true });

  // --- WASHROOM & JAPANESE WOODEN OFURO TUB ---
  addBox(1.5, 0.75, 1.9, 5.55, 0.63, -4.55, mats.woodWarm, { collide: true });
  const bathWater = new THREE.Mesh(
    new THREE.BoxGeometry(1.28, 0.06, 1.68),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      roughness: 0.1,
      metalness: 0.12,
      transparent: true,
      opacity: 0.82,
    }),
  );
  bathWater.position.set(5.55, 0.92, -4.55);
  group.add(bathWater);
  addBox(0.58, 0.85, 1.1, 6.08, 0.68, -1.2, mats.doraWhite, { collide: true });
  addBox(0.05, 0.95, 0.85, 6.35, 1.75, -1.2, mats.metal);

  // =========================================================================
  // 6. SECOND FLOOR (2F) — NOBITA'S EXACT BEDROOM & BALCONY!
  // =========================================================================
  addBox(7.1, 0.14, 10.3, -2.95, 3.69, -0.65, mats.woodFloor, { receiveShadow: true });
  addBox(2.0, 0.14, 1.7, 1.6, 3.69, 3.65, mats.woodFloor, { receiveShadow: true });
  addBox(4.1, 0.14, 11.6, 4.45, 3.69, 0, mats.plasterInt);
  addBox(9.1, 0.14, 1.4, -1.95, 3.69, 5.15, mats.plasterInt);
  addBox(2.0, 0.14, 3.3, 1.6, 3.69, -4.15, mats.plasterInt);

  addFloorZone(-6.5, 0.5, -4.6, 4.4, 3.76, 'wood', 2.8, 8.0);
  addFloorZone(0.5, 2.55, 2.6, 4.4, 3.76, 'wood', 2.8, 8.0);
  addFloorZone(-6.5, 0.5, -5.8, -4.6, 3.74, 'tile', 2.8, 8.0);

  const h2 = 3.2;
  const y2 = 3.76 + h2 / 2;

  // Exposed 2F Corner Timber Pillars
  for (const [cx, cz] of [
    [-6.55, -4.65],
    [0.52, -4.65],
    [-6.55, 4.45],
    [2.65, 4.45],
    [2.65, -2.65],
  ]) {
    addBox(0.18, h2 + 0.1, 0.18, cx, y2, cz, mats.woodDark);
  }

  // 2F Exterior Walls
  addBox(wt, h2, 9.0, -6.5, y2, -0.1, mats.plasterExt, { collide: true });
  addBox(9.1, h2, wt, -1.95, y2, 4.4, mats.plasterExt, { collide: true });
  addBox(wt, h2, 7.0, 2.6, y2, 0.9, mats.plasterExt, { collide: true });
  addBox(2.1, h2, wt, 1.55, y2, -2.6, mats.plasterExt, { collide: true });

  // 2F North Wall with Nobita's Iconic Wide Sunlit Bay Window + Shutters + Curtains on Rod!
  addBox(1.0, h2, wt, -6.0, y2, -4.6, mats.plasterExt, { collide: true });
  addBox(2.6, 0.85, wt, -4.2, 4.18, -4.6, mats.plasterExt, { collide: true });
  addBox(2.6, 0.8, wt, -4.2, 6.56, -4.6, mats.plasterExt, { collide: true });
  addJapaneseWindow(-4.2, 5.38, -4.6, 2.6, 1.55, 'N', true);

  // Draped Curtains hanging from a wooden curtain rod!
  const curtainRod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 3.1, 10), mats.woodDark);
  curtainRod.rotation.z = Math.PI / 2;
  curtainRod.position.set(-4.2, 6.26, -4.38);
  group.add(curtainRod);
  for (const side of [-5.42, -2.98]) {
    for (let fold = -1; fold <= 1; fold++) {
      const drape = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.095, 1.82, 10), mats.curtain);
      drape.position.set(side + fold * 0.09, 5.34, -4.38 + (fold === 0 ? 0.04 : 0));
      group.add(drape);
    }
  }

  addBox(0.6, h2, wt, -2.6, y2, -4.6, mats.plasterExt, { collide: true });
  addBox(1.6, 0.85, wt, -1.5, 6.53, -4.6, mats.plasterExt, { collide: true });
  addBox(1.2, h2, wt, -0.1, y2, -4.6, mats.plasterExt, { collide: true });

  // Interactive 2F Balcony Sliding Glass Door
  const balconyDoor = new THREE.Mesh(new THREE.BoxGeometry(1.58, 2.35, 0.07), mats.glass);
  balconyDoor.position.set(-1.5, 4.94, -4.6);
  const bFrameTop = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.08, 0.12), mats.woodWarm);
  bFrameTop.position.y = 1.15;
  const bFrameBot = bFrameTop.clone();
  bFrameBot.position.y = -1.15;
  balconyDoor.add(bFrameTop, bFrameBot);
  group.add(balconyDoor);
  const balconyDoorCol: ColliderBox = {
    minX: ox - 2.3,
    maxX: ox - 0.7,
    minY: 3.7,
    maxY: 6.2,
    minZ: oz - 4.75,
    maxZ: oz - 4.45,
    active: true,
  };
  colliders.push(balconyDoorCol);
  doors.push({
    id: 'balcony-door',
    mesh: balconyDoor,
    isOpen: false,
    openProgress: 0,
    closedPos: new THREE.Vector3(-1.5, 4.94, -4.6),
    openPos: new THREE.Vector3(-0.05, 4.94, -4.48),
    collider: balconyDoorCol,
    autoOpen: true,
    worldX: ox - 1.5,
    worldY: 4.9,
    worldZ: oz - 4.6,
  });
  interactives.push({
    id: 'balcony-door',
    label: '2F Balcony Glass Door',
    actionText: 'Slide Balcony Door',
    x: ox - 1.5,
    y: 4.9,
    z: oz - 4.6,
    radius: 2.2,
    type: 'door',
    floor: 2,
  });

  // 2F Wooden Balcony Railing with Turned Posts
  addBox(7.0, 0.09, 0.12, -3.0, 4.82, -5.75, mats.woodDark);
  addBox(0.12, 0.09, 1.2, -6.45, 4.82, -5.2, mats.woodDark);
  addBox(0.12, 0.09, 1.2, 0.45, 4.82, -5.2, mats.woodDark);
  for (let bx = -6.3; bx <= 0.3; bx += 0.44) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.06, 8), mats.woodWarm);
    post.position.set(bx, 4.28, -5.75);
    group.add(post);
  }
  colliders.push(
    { minX: ox - 6.6, maxX: ox + 0.6, minY: 3.7, maxY: 4.85, minZ: oz - 5.85, maxZ: oz - 5.65, active: true },
    { minX: ox - 6.6, maxX: ox - 6.4, minY: 3.7, maxY: 4.85, minZ: oz - 5.8, maxZ: oz - 4.6, active: true },
    { minX: ox + 0.4, maxX: ox + 0.6, minY: 3.7, maxY: 4.85, minZ: oz - 5.8, maxZ: oz - 4.6, active: true },
  );

  // 2F Interior Wall + Nobita's Bedroom Door
  addBox(0.16, h2, 7.45, 0.5, y2, -0.875, mats.plasterInt, { collide: true });
  addBox(0.16, 0.85, 1.35, 0.5, 6.53, 3.5, mats.plasterInt);
  addBox(0.16, h2, 0.3, 0.5, y2, 4.28, mats.plasterInt, { collide: true });

  const nobitaDoorGroup = new THREE.Group();
  nobitaDoorGroup.position.set(0.5, 4.94, 3.5);
  const ndPanel = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.35, 1.28), mats.woodWarm);
  ndPanel.castShadow = true;
  const ndInset1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.88, 0.92), mats.woodLight);
  ndInset1.position.y = 0.5;
  const ndInset2 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.88, 0.92), mats.woodLight);
  ndInset2.position.y = -0.5;
  const ndKnob = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 10), mats.gold);
  ndKnob.position.set(0, -0.05, -0.46);
  nobitaDoorGroup.add(ndPanel, ndInset1, ndInset2, ndKnob);
  group.add(nobitaDoorGroup);

  const nobitaDoorCol: ColliderBox = {
    minX: ox + 0.38,
    maxX: ox + 0.62,
    minY: 3.75,
    maxY: 6.2,
    minZ: oz + 2.85,
    maxZ: oz + 4.15,
    active: true,
  };
  colliders.push(nobitaDoorCol);
  doors.push({
    id: 'nobita-door',
    mesh: nobitaDoorGroup,
    isOpen: false,
    openProgress: 0,
    closedPos: new THREE.Vector3(0.5, 4.94, 3.5),
    openPos: new THREE.Vector3(0.38, 4.94, 2.15),
    collider: nobitaDoorCol,
    autoOpen: true,
    worldX: ox + 0.5,
    worldY: 4.9,
    worldZ: oz + 3.5,
  });
  interactives.push({
    id: 'nobita-door',
    label: "Nobita's Bedroom Door",
    actionText: 'Open / Close Door',
    x: ox + 0.5,
    y: 4.9,
    z: oz + 3.5,
    radius: 2.2,
    type: 'door',
    floor: 2,
  });

  // 2F Ceiling
  addBox(9.3, 0.14, 9.2, -1.95, 6.96, -0.1, mats.plasterInt);

  // =========================================================================
  // 7. NOBITA'S BEDROOM (2F) — ICONIC FURNITURE, GADGETS & SCULPTED DORAEMON
  // =========================================================================
  const rugMesh = new THREE.Mesh(new THREE.BoxGeometry(3.7, 0.025, 4.2), mats.greenRug);
  rugMesh.position.set(-2.9, 3.785, 0.1);
  rugMesh.receiveShadow = true;
  group.add(rugMesh);

  // Nobita's Study Desk + Time Machine Drawer + Green Lamp + 0-pt Test + Chair
  const deskGroup = new THREE.Group();
  deskGroup.position.set(-4.2, 3.76, -3.95);
  const deskTop = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.08, 0.92), mats.woodLight);
  deskTop.position.y = 0.82;
  deskTop.castShadow = true;
  const leftPedestal = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.8, 0.84), mats.woodWarm);
  leftPedestal.position.set(-0.62, 0.4, 0);
  // 3 Drawer pulls on left pedestal
  for (let d = 0; d < 3; d++) {
    const pull = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.04), mats.gold);
    pull.position.set(-0.62, 0.2 + d * 0.22, 0.44);
    deskGroup.add(pull);
  }
  const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.8, 0.82), mats.woodWarm);
  rightLeg.position.set(0.78, 0.4, 0);
  const hutch = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.48, 0.28), mats.woodLight);
  hutch.position.set(0, 1.1, -0.3);
  deskGroup.add(deskTop, leftPedestal, rightLeg, hutch);

  // Iconic Green Gooseneck Study Lamp
  const lampBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.13, 0.045, 14),
    new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.3 }),
  );
  lampBase.position.set(-0.62, 0.88, -0.15);
  const lampArm = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.48, 8), mats.metal);
  lampArm.position.set(-0.62, 1.12, -0.15);
  const lampShade = new THREE.Mesh(
    new THREE.ConeGeometry(0.14, 0.18, 14),
    new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.35 }),
  );
  lampShade.position.set(-0.54, 1.36, -0.08);
  lampShade.rotation.z = -0.38;
  const lampBulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.055, 10, 10),
    new THREE.MeshStandardMaterial({ color: 0xfef9c3, emissive: 0xfde047, emissiveIntensity: 1.4 }),
  );
  lampBulb.position.set(-0.52, 1.3, -0.08);
  deskGroup.add(lampBase, lampArm, lampShade, lampBulb);

  // Nobita's "0 Points" Test Paper + Pencil Cup
  const testMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.32, 0.4),
    new THREE.MeshStandardMaterial({ map: textures.testPaper, roughness: 0.9 }),
  );
  testMesh.rotation.x = -Math.PI / 2;
  testMesh.rotation.z = 0.18;
  testMesh.position.set(0.05, 0.87, 0.12);
  const cup = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.048, 0.13, 12),
    new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.3 }),
  );
  cup.position.set(0.62, 0.92, -0.05);
  deskGroup.add(testMesh, cup);

  // INTERACTIVE TIME MACHINE CENTER DRAWER!
  const timeMachineDrawer = new THREE.Group();
  timeMachineDrawer.position.set(0.15, 0.7, 0.02);
  const drawerFront = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.18, 0.82), mats.woodLight);
  const drawerHandle = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 0.06), mats.gold);
  drawerHandle.position.set(0, 0, 0.43);
  const timeMachineGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.9, 0.7),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 2.4,
      roughness: 0.1,
    }),
  );
  timeMachineGlow.rotation.x = -Math.PI / 2;
  timeMachineGlow.position.set(0, 0.095, 0);
  timeMachineGlow.visible = false;
  timeMachineDrawer.add(drawerFront, drawerHandle, timeMachineGlow);
  deskGroup.add(timeMachineDrawer);

  // Curved-Back Wooden Study Chair
  const chairGroup = new THREE.Group();
  chairGroup.position.set(0.15, 0, 0.88);
  chairGroup.rotation.y = 0.25;
  const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.06, 16), mats.woodWarm);
  seat.position.y = 0.48;
  const seatPad = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.24, 0.04, 16), mats.redAccent);
  seatPad.position.y = 0.52;
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.24, 0.05), mats.woodWarm);
  back.position.set(0, 0.86, 0.22);
  for (const bx of [-0.18, 0.18]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.4, 8), mats.woodDark);
    post.position.set(bx, 0.68, 0.22);
    chairGroup.add(post);
  }
  for (const [cx, cz] of [
    [-0.18, -0.18],
    [0.18, -0.18],
    [-0.18, 0.18],
    [0.18, 0.18],
  ]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.018, 0.48, 8), mats.woodDark);
    leg.position.set(cx, 0.24, cz);
    chairGroup.add(leg);
  }
  chairGroup.add(seat, seatPad, back);
  deskGroup.add(chairGroup);

  group.add(deskGroup);
  colliders.push({
    minX: ox - 5.15,
    maxX: ox - 3.25,
    minY: 3.76,
    maxY: 5.2,
    minZ: oz - 4.45,
    maxZ: oz - 3.45,
    active: true,
  });

  let drawerOpen = false;
  let drawerProgress = 0;

  interactives.push({
    id: 'time-machine-drawer',
    label: "Nobita's Desk (Time Machine)",
    actionText: 'Open Time Machine Drawer',
    x: ox - 4.05,
    y: 4.55,
    z: oz - 3.4,
    radius: 2.3,
    type: 'drawer',
    floor: 2,
  });

  // --- DORAEMON'S SLIDING OSHIIRE CLOSET (GOLD-CLOUD FUSUMA DOORS!) ---
  addBox(1.25, 3.1, 0.14, -5.78, 5.31, -1.6, mats.woodWarm, { collide: true });
  addBox(1.25, 3.1, 0.14, -5.78, 5.31, 2.4, mats.woodWarm, { collide: true });
  addBox(1.25, 0.12, 4.0, -5.78, 4.95, 0.4, mats.woodLight);
  addBox(1.25, 0.12, 4.0, -5.78, 6.2, 0.4, mats.woodLight);

  // Doraemon's Puffy Futon & Blanket inside Closet
  addBox(1.05, 0.14, 2.2, -5.78, 5.08, 0.5, mats.doraWhite);
  addBox(1.0, 0.14, 1.5, -5.78, 5.2, 0.8, new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.88 }));
  const dPillow = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), mats.gold);
  dPillow.scale.set(1.25, 0.42, 0.85);
  dPillow.position.set(-5.78, 5.2, -0.35);
  group.add(dPillow);
  addBox(0.65, 0.45, 0.65, -5.78, 4.02, 1.3, mats.redAccent);

  const closetDoorLeft = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.35, 1.95), mats.fusuma);
  closetDoorLeft.position.set(-5.18, 4.95, -0.58);
  group.add(closetDoorLeft);
  const closetDoorRight = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.35, 1.95), mats.fusuma);
  closetDoorRight.position.set(-5.26, 4.95, 1.38);
  group.add(closetDoorRight);

  colliders.push({
    minX: ox - 6.45,
    maxX: ox - 5.15,
    minY: 3.76,
    maxY: 6.9,
    minZ: oz - 1.65,
    maxZ: oz + 2.45,
    active: true,
  });

  doors.push({
    id: 'doraemon-closet',
    mesh: closetDoorLeft,
    isOpen: false,
    openProgress: 0,
    closedPos: new THREE.Vector3(-5.18, 4.95, -0.58),
    openPos: new THREE.Vector3(-5.18, 4.95, 1.25),
    autoOpen: false,
    worldX: ox - 5.1,
    worldY: 4.95,
    worldZ: oz + 0.3,
  });

  interactives.push({
    id: 'doraemon-closet',
    label: "Doraemon's Oshiire Closet",
    actionText: 'Slide Closet Door',
    x: ox - 5.05,
    y: 4.95,
    z: oz + 0.2,
    radius: 2.5,
    type: 'door',
    floor: 2,
  });

  // --- MANGA BOOKSHELF, GLOBE & SPINNING TAKE-COPTER ---
  addBox(0.48, 1.85, 2.1, 0.16, 4.68, -2.4, mats.woodWarm, { collide: true });
  const mangaColors = [0xef4444, 0x3b82f6, 0xfacc15, 0x22c55e, 0xf97316, 0xa855f7];
  for (let shelf = 0; shelf < 3; shelf++) {
    const sy = 4.08 + shelf * 0.52;
    for (let b = 0; b < 11; b++) {
      const book = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 0.31 + (b % 3) * 0.03, 0.12),
        new THREE.MeshStandardMaterial({
          color: mangaColors[(b + shelf) % mangaColors.length],
          roughness: 0.72,
        }),
      );
      book.position.set(0.06, sy, -3.22 + b * 0.16);
      group.add(book);
    }
  }
  // Spinning Take-copter prop
  const copterGroup = new THREE.Group();
  copterGroup.position.set(0.12, 5.65, -2.4);
  const copterCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.08, 12, 10, 0, Math.PI * 2, 0, Math.PI / 2),
    mats.gold,
  );
  const copterShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.16, 8), mats.gold);
  copterShaft.position.y = 0.12;
  const copterBlade = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.02, 0.05), mats.gold);
  copterBlade.position.y = 0.2;
  copterGroup.add(copterCap, copterShaft, copterBlade);
  group.add(copterGroup);

  // Dorayaki #3 on round oak side table
  const sideTableTop = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 18), mats.woodLight);
  sideTableTop.position.set(-1.2, 4.18, -3.5);
  const sideTableLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.14, 0.4, 12), mats.woodWarm);
  sideTableLeg.position.set(-1.2, 3.96, -3.5);
  group.add(sideTableTop, sideTableLeg);
  makeDorayakiPlate('dorayaki-nobita', "Doraemon's Secret Dorayaki", -1.2, 4.21, -3.5, 2);

  // --- PANELED PINK ANYWHERE DOOR (DOKODEMO DOOR) ---
  const anywhereGroup = new THREE.Group();
  anywhereGroup.position.set(-2.9, 3.76, 3.92);
  const adFrameTop = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.15, 0.24), mats.pinkTrim);
  adFrameTop.position.y = 2.3;
  const adFrameL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.32, 0.24), mats.pinkTrim);
  adFrameL.position.set(-0.64, 1.16, 0);
  const adFrameR = adFrameL.clone();
  adFrameR.position.set(0.64, 1.16, 0);
  const adPanel = new THREE.Mesh(new THREE.BoxGeometry(1.14, 2.2, 0.09), mats.pinkDoor);
  adPanel.position.set(0, 1.12, 0);
  // Classic double recessed panel moldings
  const adMold1 = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.82, 0.12), mats.pinkTrim);
  adMold1.position.set(0, 1.62, 0);
  const adMold2 = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.82, 0.12), mats.pinkTrim);
  adMold2.position.set(0, 0.62, 0);
  const adKnob = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 12), mats.gold);
  adKnob.position.set(0.42, 1.08, -0.09);
  anywhereGroup.add(adFrameTop, adFrameL, adFrameR, adPanel, adMold1, adMold2, adKnob);
  group.add(anywhereGroup);

  interactives.push({
    id: 'anywhere-door',
    label: 'Anywhere Door (Dokodemo Door)',
    actionText: 'Teleport to Baseball Field',
    x: ox - 2.9,
    y: 4.85,
    z: oz + 3.65,
    radius: 2.3,
    type: 'anywhereDoor',
    floor: 2,
  });

  // --- HIGH-DETAIL SCULPTED 3D DORAEMON! ---
  const doraemonGroup = new THREE.Group();
  doraemonGroup.position.set(-2.7, 3.78, 0.25);
  doraemonGroup.rotation.y = 0.5;

  for (const fx of [-0.18, 0.18]) {
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 12), mats.doraWhite);
    foot.scale.set(0.95, 0.55, 1.25);
    foot.position.set(fx, 0.09, 0.04);
    foot.castShadow = true;
    doraemonGroup.add(foot);
  }
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.42, 22, 18), mats.doraBlue);
  torso.scale.set(1.0, 1.05, 0.95);
  torso.position.y = 0.52;
  torso.castShadow = true;
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.35, 18, 16), mats.doraWhite);
  belly.scale.set(0.95, 0.95, 0.45);
  belly.position.set(0, 0.52, 0.26);
  const pocket = new THREE.Mesh(
    new THREE.CircleGeometry(0.22, 18, Math.PI, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.6, side: THREE.DoubleSide }),
  );
  pocket.position.set(0, 0.5, 0.43);
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.055, 12, 26), mats.redAccent);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.88;
  const bell = new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 14), mats.gold);
  bell.position.set(0, 0.84, 0.34);
  const bellBand = new THREE.Mesh(new THREE.TorusGeometry(0.084, 0.012, 8, 16), mats.gold);
  bellBand.rotation.x = Math.PI / 2;
  bellBand.position.set(0, 0.84, 0.34);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.46, 24, 20), mats.doraBlue);
  head.position.y = 1.26;
  head.castShadow = true;
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.39, 20, 18), mats.doraWhite);
  face.scale.set(1.0, 0.92, 0.55);
  face.position.set(0, 1.2, 0.25);
  doraemonGroup.add(torso, belly, pocket, collar, bell, bellBand, head, face);

  // Expressive Eyes with White Specular Catchlights
  const blackMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.12 });
  for (const ex of [-0.11, 0.11]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.095, 14, 14), mats.doraWhite);
    eye.scale.set(0.88, 1.16, 0.55);
    eye.position.set(ex, 1.4, 0.42);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 12), blackMat);
    pupil.position.set(ex * 0.72, 1.4, 0.47);
    const catchlight = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 8), mats.doraWhite);
    catchlight.position.set(ex * 0.72 + 0.015, 1.42, 0.5);
    doraemonGroup.add(eye, pupil, catchlight);
  }
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.068, 14, 14), mats.redAccent);
  nose.position.set(0, 1.28, 0.48);
  // Happy Smiling Red Mouth!
  const smile = new THREE.Mesh(
    new THREE.CircleGeometry(0.18, 18, Math.PI, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4, side: THREE.DoubleSide }),
  );
  smile.position.set(0, 1.15, 0.465);
  doraemonGroup.add(nose, smile);

  for (const side of [-1, 1]) {
    for (let w = -1; w <= 1; w++) {
      const whisk = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.24, 6), blackMat);
      whisk.rotation.z = Math.PI / 2 + side * w * 0.14;
      whisk.position.set(side * 0.24, 1.18 + w * 0.06, 0.45);
      doraemonGroup.add(whisk);
    }
  }
  const leftArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.22, 8, 12), mats.doraBlue);
  leftArm.position.set(-0.46, 0.62, 0.05);
  leftArm.rotation.z = 0.65;
  const leftHand = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 12), mats.doraWhite);
  leftHand.position.set(-0.58, 0.5, 0.1);
  doraemonGroup.add(leftArm, leftHand);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.4, 0.72, 0.05);
  const rightArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.24, 8, 12), mats.doraBlue);
  rightArm.position.set(0.12, 0.1, 0.04);
  rightArm.rotation.z = -0.75;
  const rightHand = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 12), mats.doraWhite);
  rightHand.position.set(0.24, 0.22, 0.08);
  rightArmPivot.add(rightArm, rightHand);
  doraemonGroup.add(rightArmPivot);

  const tail = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 12), mats.redAccent);
  tail.position.set(0, 0.36, -0.44);
  doraemonGroup.add(tail);

  group.add(doraemonGroup);
  colliders.push({
    minX: ox - 3.15,
    maxX: ox - 2.25,
    minY: 3.76,
    maxY: 5.5,
    minZ: oz - 0.2,
    maxZ: oz + 0.7,
    active: true,
  });

  interactives.push({
    id: 'doraemon-npc',
    label: 'Doraemon',
    actionText: 'Talk to Doraemon',
    x: ox - 2.7,
    y: 4.8,
    z: oz + 0.25,
    radius: 2.6,
    type: 'doraemon',
    floor: 2,
  });

  // =========================================================================
  // 8. SCULPTED JAPANESE TERRACOTTA KAWARA ROOFS + RAFTERS + RIDGE TILES
  // =========================================================================
  const roof2SpanZ = 10.9;
  const roof2HalfW = 5.55;
  const roof2Rise = 2.35;
  const slopeLen2 = Math.hypot(roof2HalfW, roof2Rise);
  const slopeAng2 = Math.atan2(roof2Rise, roof2HalfW);

  const roof2West = new THREE.Mesh(new THREE.BoxGeometry(slopeLen2 + 0.5, 0.18, roof2SpanZ), mats.roof);
  roof2West.position.set(-1.95 - roof2HalfW / 2, 7.0 + roof2Rise / 2, -0.1);
  roof2West.rotation.z = slopeAng2;
  roof2West.castShadow = true;
  group.add(roof2West);

  const roof2East = new THREE.Mesh(new THREE.BoxGeometry(slopeLen2 + 0.5, 0.18, roof2SpanZ), mats.roof);
  roof2East.position.set(-1.95 + roof2HalfW / 2, 7.0 + roof2Rise / 2, -0.1);
  roof2East.rotation.z = -slopeAng2;
  roof2East.castShadow = true;
  group.add(roof2East);

  // Sculpted Cylindrical Ridge Tile (Mune-gawara) + End Caps (Onigawara)
  const ridgeTube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.22, roof2SpanZ + 0.3, 12),
    mats.roofRidge,
  );
  ridgeTube.rotation.x = Math.PI / 2;
  ridgeTube.position.set(-1.95, 7.0 + roof2Rise + 0.12, -0.1);
  group.add(ridgeTube);
  for (const rz of [-0.1 - roof2SpanZ / 2 - 0.14, -0.1 + roof2SpanZ / 2 + 0.14]) {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.24, 0.18, 12), mats.roofRidge);
    cap.rotation.x = Math.PI / 2;
    cap.position.set(-1.95, 7.0 + roof2Rise + 0.16, rz);
    group.add(cap);
  }

  // Exposed Wooden Rafters (Taruki) under 2F Front & Back Eaves!
  for (let rx = -6.8; rx <= 2.9; rx += 0.9) {
    const distFromCenter = Math.abs(rx - -1.95);
    const ry = 7.0 + Math.max(0, roof2Rise * (1 - distFromCenter / roof2HalfW)) - 0.08;
    const rafter = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 10.6), mats.woodDark);
    rafter.position.set(rx, ry, -0.1);
    group.add(rafter);
  }

  // Triangular Plaster Gable Ends with Wooden Trim
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-4.65, 0);
  gableShape.lineTo(4.65, 0);
  gableShape.lineTo(0, roof2Rise - 0.08);
  gableShape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 0.22, bevelEnabled: false });
  const gableN = new THREE.Mesh(gableGeo, mats.plasterExt);
  gableN.position.set(-1.95, 6.96, -4.7);
  const gableS = new THREE.Mesh(gableGeo, mats.plasterExt);
  gableS.position.set(-1.95, 6.96, 4.28);
  group.add(gableN, gableS);

  // Lower 1F Sloped Terracotta Roofs + Rain Gutters
  const lowerRoofEast = new THREE.Mesh(new THREE.BoxGeometry(4.75, 0.16, 12.8), mats.roof);
  lowerRoofEast.position.set(4.8, 4.18, 0);
  lowerRoofEast.rotation.z = -0.28;
  lowerRoofEast.castShadow = true;
  const eaveGutterEast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 12.8, 8), mats.darkMetal);
  eaveGutterEast.rotation.x = Math.PI / 2;
  eaveGutterEast.position.set(7.08, 3.5, 0);
  group.add(lowerRoofEast, eaveGutterEast);

  const lowerRoofSouth = new THREE.Mesh(new THREE.BoxGeometry(10.2, 0.14, 2.3), mats.roof);
  lowerRoofSouth.position.set(-1.8, 3.92, 5.5);
  lowerRoofSouth.rotation.x = 0.25;
  lowerRoofSouth.castShadow = true;
  group.add(lowerRoofSouth);

  const lowerRoofWest = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.14, 7.2), mats.roof);
  lowerRoofWest.position.set(-7.2, 3.45, -1.6);
  lowerRoofWest.rotation.z = 0.26;
  lowerRoofWest.castShadow = true;
  group.add(lowerRoofWest);

  // =========================================================================
  // 9. WARM INTERIOR LIGHTING & CEILING PENDANTS
  // =========================================================================
  const light1F = new THREE.PointLight(0xfff1d6, 1.4, 16, 1.5);
  light1F.position.set(-2.2, 3.35, -1.0);
  group.add(light1F);

  const light2F = new THREE.PointLight(0xfff6e5, 1.5, 14, 1.5);
  light2F.position.set(-2.8, 6.55, -0.5);
  group.add(light2F);

  for (const [lx, ly, lz] of [
    [-4.3, 3.38, -2.0],
    [-4.3, 3.38, 3.6],
    [4.4, 3.38, 3.2],
    [-2.8, 6.62, -0.4],
  ]) {
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.26, 6), mats.darkMetal);
    cord.position.set(lx, ly + 0.18, lz);
    const shade = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.36, 0.16, 18),
      new THREE.MeshStandardMaterial({
        color: 0xfef9c3,
        emissive: 0xfef08a,
        emissiveIntensity: 0.65,
        roughness: 0.35,
      }),
    );
    shade.position.set(lx, ly, lz);
    group.add(cord, shade);
  }

  // =========================================================================
  // 10. ANIMATION UPDATE
  // =========================================================================
  function update(delta: number, elapsed: number, playerPos: THREE.Vector3) {
    for (const door of doors) {
      if (door.autoOpen) {
        const dx = playerPos.x - door.worldX;
        const dz = playerPos.z - door.worldZ;
        const dy = Math.abs(playerPos.y - door.worldY);
        const distSq = dx * dx + dz * dz;
        if (distSq < 2.2 * 2.2 && dy < 2.1) {
          door.isOpen = true;
        } else if (distSq > 4.2 * 4.2) {
          door.isOpen = false;
        }
      }

      const target = door.isOpen ? 1 : 0;
      door.openProgress = THREE.MathUtils.damp(door.openProgress, target, 7.5, delta);
      door.mesh.position.lerpVectors(door.closedPos, door.openPos, door.openProgress);
      if (door.collider) {
        door.collider.active = door.openProgress < 0.55;
      }
    }

    const targetDrawer = drawerOpen ? 1 : 0;
    drawerProgress = THREE.MathUtils.damp(drawerProgress, targetDrawer, 7, delta);
    timeMachineDrawer.position.z = 0.02 + drawerProgress * 0.55;
    timeMachineGlow.visible = drawerProgress > 0.15;
    if (timeMachineGlow.visible) {
      const pulse = 1.6 + Math.sin(elapsed * 5.0) * 0.65;
      (timeMachineGlow.material as THREE.MeshStandardMaterial).emissiveIntensity = pulse;
    }

    doraemonGroup.position.y = 3.78 + Math.sin(elapsed * 2.4) * 0.025;
    rightArmPivot.rotation.z = Math.sin(elapsed * 4.2) * 0.28;
    copterBlade.rotation.y += delta * 6.5;

    dorayakiMeshes.forEach((mesh) => {
      if (mesh.visible) {
        mesh.rotation.y += delta * 0.7;
      }
    });
  }

  return {
    group,
    colliders,
    floorZones,
    stairZones,
    interactives,
    doors,
    dorayakiMeshes,
    doraemonGroup,
    timeMachineGlow,
    timeMachineDrawer,
    isDrawerOpen: () => drawerOpen,
    toggleDrawer: () => {
      drawerOpen = !drawerOpen;
      return drawerOpen;
    },
    update,
  };
}
