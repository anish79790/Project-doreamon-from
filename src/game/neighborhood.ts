import * as THREE from 'three';
import { ColliderBox, WORLD_ROADS } from './worldData';
import { ProceduralTextureSet } from './textures';

export interface NeighborhoodBuildResult {
  group: THREE.Group;
  colliders: ColliderBox[];
  update: (delta: number, elapsed: number) => void;
}

export function buildNeighborhood(
  textures: ProceduralTextureSet,
  isSoftwareGl: boolean,
): NeighborhoodBuildResult {
  const group = new THREE.Group();
  const colliders: ColliderBox[] = [];

  // =========================================================================
  // 0. ATMOSPHERIC JAPANESE SUMMER SKY DOME WITH SUN DISC
  // =========================================================================
  const skyGeo = new THREE.SphereGeometry(290, 28, 18);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x2b7de9) },
      midColor: { value: new THREE.Color(0x7ac3f7) },
      horizonColor: { value: new THREE.Color(0xdaf1ff) },
      sunDir: { value: new THREE.Vector3(-0.42, 0.72, -0.52).normalize() },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 sunDir;
      varying vec3 vWorldDir;
      void main() {
        float h = clamp(vWorldDir.y, 0.0, 1.0);
        vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.28, h));
        col = mix(col, topColor, smoothstep(0.24, 0.85, h));
        float sunDot = max(dot(normalize(vWorldDir), sunDir), 0.0);
        col += vec3(1.0, 0.96, 0.82) * pow(sunDot, 22.0) * 0.45;
        col += vec3(1.0, 0.99, 0.92) * smoothstep(0.994, 0.9985, sunDot) * 0.9;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  group.add(skyDome);

  // Shared PBR Materials with Bump & Roughness Variation
  const grassMat = new THREE.MeshStandardMaterial({
    map: textures.grass,
    roughness: 0.94,
    metalness: 0.0,
  });
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: textures.asphalt,
    bumpMap: textures.asphaltBump,
    bumpScale: 0.025,
    roughness: 0.84,
    metalness: 0.04,
  });
  const sidewalkMat = new THREE.MeshStandardMaterial({
    color: 0xd9d5cd,
    roughness: 0.88,
    metalness: 0.0,
  });
  const curbMat = new THREE.MeshStandardMaterial({
    color: 0xb7b3ab,
    roughness: 0.85,
    metalness: 0.02,
  });
  const dirtMat = new THREE.MeshStandardMaterial({
    color: 0xc9a675,
    bumpMap: textures.plasterBump,
    bumpScale: 0.03,
    roughness: 0.96,
    metalness: 0.0,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    map: textures.concreteWall,
    bumpMap: textures.concreteBump,
    bumpScale: 0.035,
    roughness: 0.9,
    metalness: 0.02,
  });
  const smoothConcreteMat = new THREE.MeshStandardMaterial({
    color: 0xaab2bd,
    roughness: 0.85,
    metalness: 0.03,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.34,
    metalness: 0.78,
  });
  const whitePaintMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.72,
    metalness: 0.0,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0x7c4f2a,
    roughness: 0.65,
    metalness: 0.02,
  });
  const woodSidingMat = new THREE.MeshStandardMaterial({
    map: textures.woodSiding,
    bumpMap: textures.woodSidingBump,
    bumpScale: 0.035,
    roughness: 0.8,
  });
  const redShrineMat = new THREE.MeshStandardMaterial({
    color: 0xd62828,
    roughness: 0.4,
    metalness: 0.08,
  });
  const windowGlassMat = new THREE.MeshStandardMaterial({
    color: 0x67b7e8,
    roughness: 0.12,
    metalness: 0.45,
  });
  const vendingMat = new THREE.MeshStandardMaterial({
    map: textures.vendingFront,
    emissive: 0xe0f2fe,
    emissiveMap: textures.vendingFront,
    emissiveIntensity: 0.22,
    roughness: 0.25,
    metalness: 0.25,
  });

  function pushBoxCollider(
    cx: number,
    cy: number,
    cz: number,
    w: number,
    h: number,
    d: number,
  ) {
    colliders.push({
      minX: cx - w / 2,
      maxX: cx + w / 2,
      minY: cy - h / 2,
      maxY: cy + h / 2,
      minZ: cz - d / 2,
      maxZ: cz + d / 2,
      active: true,
    });
  }

  // Helper: Classic Japanese Street Corner Drink Vending Machine!
  function addVendingMachine(vx: number, vz: number, rotY: number) {
    const vm = new THREE.Group();
    vm.position.set(vx, 0, vz);
    vm.rotation.y = rotY;
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(1.05, 1.85, 0.68),
      new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35, metalness: 0.2 }),
    );
    body.position.y = 0.925;
    body.castShadow = true;
    const front = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 1.76), vendingMat);
    front.position.set(0, 0.925, 0.345);
    vm.add(body, front);
    group.add(vm);
    pushBoxCollider(vx, 0.9, vz, 1.15, 1.9, 0.85);
  }

  // =========================================================================
  // 1. EXTENDED GRASS TERRAIN & SHAKUJII-STYLE EMBANKED RIVER CANAL + BRIDGES
  // =========================================================================
  const terrain = new THREE.Mesh(new THREE.PlaneGeometry(540, 540), grassMat);
  terrain.rotation.x = -Math.PI / 2;
  terrain.position.y = 0;
  terrain.receiveShadow = true;
  group.add(terrain);

  const riverWaterMat = new THREE.MeshStandardMaterial({
    color: 0x2ea7dc,
    roughness: 0.1,
    metalness: 0.32,
  });
  const riverWater = new THREE.Mesh(new THREE.PlaneGeometry(14, 380), riverWaterMat);
  riverWater.rotation.x = -Math.PI / 2;
  riverWater.position.set(-76, 0.02, 0);
  group.add(riverWater);

  // Sloped Concrete River Embankments & Pedestrian Guardrails
  for (const [ex, tilt] of [
    [-83.5, -0.35],
    [-68.5, 0.35],
  ] as [number, number][]) {
    const slope = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.85, 320), smoothConcreteMat);
    slope.position.set(ex, 0.35, 0);
    slope.rotation.z = tilt;
    slope.receiveShadow = true;
    const railTop = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 220), whitePaintMat);
    railTop.position.set(ex + (tilt > 0 ? 1.1 : -1.1), 1.05, 0);
    group.add(slope, railTop);
  }
  // 3 Road Bridges crossing the River (at North Ave, Central St, South Blvd)
  for (const bz of [-40, 16, 58]) {
    const deck = new THREE.Mesh(new THREE.BoxGeometry(19, 0.32, 10.6), smoothConcreteMat);
    deck.position.set(-76, 0.16, bz);
    for (const side of [-5.1, 5.1]) {
      const parapet = new THREE.Mesh(new THREE.BoxGeometry(19, 1.05, 0.25), whitePaintMat);
      parapet.position.set(-76, 0.72, bz + side);
      group.add(parapet);
    }
    group.add(deck);
  }
  pushBoxCollider(-76, 1.5, 0, 14.5, 4, 240);

  // =========================================================================
  // 2. ROAD NETWORK, CURBED SIDEWALKS, CROSSWALKS, POLES & VENDING MACHINES
  // =========================================================================
  for (const road of WORLD_ROADS) {
    const isEW = road.orientation === 'EW';
    const swW = isEW ? road.length : road.width + 3.4;
    const swD = isEW ? road.width + 3.4 : road.length;
    const sidewalk = new THREE.Mesh(new THREE.BoxGeometry(swW, 0.05, swD), sidewalkMat);
    sidewalk.position.set(road.x, 0.025, road.z);
    sidewalk.receiveShadow = true;
    group.add(sidewalk);

    // Asphalt Road Surface
    const roadMesh = new THREE.Mesh(new THREE.PlaneGeometry(road.width, road.length), asphaltMat);
    roadMesh.rotation.x = -Math.PI / 2;
    if (isEW) {
      roadMesh.rotation.z = Math.PI / 2;
    }
    roadMesh.position.set(road.x, isEW ? 0.06 : 0.065, road.z);
    roadMesh.receiveShadow = true;
    group.add(roadMesh);
  }

  // White Zebra Crosswalks at every major intersection
  const intersections: [number, number][] = [
    [-30, -40],
    [26, -40],
    [-30, 16],
    [26, 16],
    [-30, 58],
    [26, 58],
  ];
  for (const [ix, iz] of intersections) {
    for (let s = -2.4; s <= 2.4; s += 1.2) {
      const stripeN = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 2.2), whitePaintMat);
      stripeN.rotation.x = -Math.PI / 2;
      stripeN.position.set(ix + s, 0.08, iz - 5.4);
      const stripeS = stripeN.clone();
      stripeS.position.set(ix + s, 0.08, iz + 5.4);
      const stripeW = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.55), whitePaintMat);
      stripeW.rotation.x = -Math.PI / 2;
      stripeW.position.set(ix - 5.4, 0.08, iz + s);
      const stripeE = stripeW.clone();
      stripeE.position.set(ix + 5.4, 0.08, iz + s);
      group.add(stripeN, stripeS, stripeW, stripeE);
    }
  }

  // Japanese Suburban Utility Poles + Curved Street Lamps + Convex Traffic Mirrors!
  const polePositions: [number, number][] = [
    [-58, 10.6],
    [-38, 10.6],
    [-16, 10.6],
    [8, 10.6],
    [38, 10.6],
    [56, 10.6],
    [-35.4, -22],
    [-35.4, 34],
    [31.4, -10],
    [31.4, 36],
  ];
  for (const [px, pz] of polePositions) {
    const poleGroup = new THREE.Group();
    poleGroup.position.set(px, 0, pz);
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.1, 0.14, 7.8, 10),
      smoothConcreteMat,
    );
    shaft.position.y = 3.9;
    shaft.castShadow = !isSoftwareGl;
    const crossBar = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.09, 0.09), darkMetalMat);
    crossBar.position.y = 7.1;
    const transformer = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.62, 10), darkMetalMat);
    transformer.position.set(0.28, 6.2, 0);
    const lampArm = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 1.1), darkMetalMat);
    lampArm.position.set(0, 5.45, 0.5);
    const lampHead = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.1, 0.44),
      new THREE.MeshStandardMaterial({
        color: 0xfef9c3,
        emissive: 0xfde047,
        emissiveIntensity: 0.55,
      }),
    );
    lampHead.position.set(0, 5.38, 0.94);
    poleGroup.add(shaft, crossBar, transformer, lampArm, lampHead);
    group.add(poleGroup);
  }

  // Street-corner Japanese Drink Vending Machines (iconic anime realism!)
  addVendingMachine(-35.2, 10.4, 0);
  addVendingMachine(-35.2, -33.5, Math.PI / 2);
  addVendingMachine(31.5, 10.4, 0);

  // =========================================================================
  // 3. REALISTIC VACANT LOT (AKICHI) & BASEBALL FIELD + 3 CONCRETE PIPES!
  // =========================================================================
  const lotGroup = new THREE.Group();
  lotGroup.position.set(-8, 0, -10);

  // Dirt Baseball Infield + Sculpted Pitcher's Mound
  const fieldPad = new THREE.Mesh(new THREE.BoxGeometry(26, 0.06, 28), dirtMat);
  fieldPad.position.set(0, 0.03, 0);
  fieldPad.receiveShadow = true;
  const mound = new THREE.Mesh(
    new THREE.SphereGeometry(1.6, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2),
    dirtMat,
  );
  mound.scale.set(1, 0.22, 1);
  mound.position.set(0, 0.05, 1);
  lotGroup.add(fieldPad, mound);

  // Diamond Base Plates & Chalk Lines
  for (const [bx, bz] of [
    [0, 8],
    [7, 1],
    [0, -6],
    [-7, 1],
  ]) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.05, 0.62), whitePaintMat);
    base.position.set(bx, 0.075, bz);
    base.rotation.y = Math.PI / 4;
    lotGroup.add(base);
  }

  // Steel-Truss Chain-Link Backstop Fence
  for (let fx = -6; fx <= 6; fx += 3) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 3.8, 10), darkMetalMat);
    post.position.set(fx, 1.9, -12.5);
    lotGroup.add(post);
  }
  const fenceTop = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.1, 0.1), darkMetalMat);
  fenceTop.position.set(0, 3.75, -12.5);
  const fenceOverhang = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.08, 1.4), darkMetalMat);
  fenceOverhang.position.set(0, 4.05, -11.9);
  fenceOverhang.rotation.x = 0.42;
  const fenceNet = new THREE.Mesh(
    new THREE.BoxGeometry(12.0, 3.5, 0.04),
    new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.6,
      metalness: 0.5,
      transparent: true,
      opacity: 0.34,
    }),
  );
  fenceNet.position.set(0, 1.85, -12.5);
  lotGroup.add(fenceTop, fenceOverhang, fenceNet);
  pushBoxCollider(-8, 1.8, -22.5, 12.2, 3.7, 0.4);

  // Classic Weathered Wooden Plank Fence enclosing South-West corner of Vacant Lot
  const akichiFence = new THREE.Mesh(new THREE.BoxGeometry(13.5, 1.35, 0.18), woodSidingMat);
  akichiFence.position.set(-5.8, 0.68, 13.5);
  akichiFence.castShadow = true;
  lotGroup.add(akichiFence);
  pushBoxCollider(-13.8, 0.7, 3.5, 13.5, 1.4, 0.4);

  // *** ICONIC 3 STACKED THICK CONCRETE PIPES (DOKANS)! ***
  const pipeGroup = new THREE.Group();
  pipeGroup.position.set(-7.5, 0, 5.2);
  pipeGroup.rotation.y = 0.25;
  const pipeMat = new THREE.MeshStandardMaterial({
    color: 0xbac2cc,
    bumpMap: textures.concreteBump,
    bumpScale: 0.03,
    roughness: 0.86,
    metalness: 0.03,
  });
  const pipeInnerMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.94,
    side: THREE.BackSide,
  });

  // Extruded thick hollow concrete cylinder ring!
  const pipeShape = new THREE.Shape();
  pipeShape.absarc(0, 0, 0.92, 0, Math.PI * 2, false);
  const pipeHole = new THREE.Path();
  pipeHole.absarc(0, 0, 0.72, 0, Math.PI * 2, true);
  pipeShape.holes.push(pipeHole);
  const pipeGeo = new THREE.ExtrudeGeometry(pipeShape, {
    depth: 3.1,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.04,
    bevelSegments: 2,
    curveSegments: 24,
  });
  pipeGeo.center();

  const makeConcretePipe = (px: number, py: number, pz: number) => {
    const mesh = new THREE.Mesh(pipeGeo, pipeMat);
    mesh.position.set(px, py, pz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const darkCore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.71, 0.71, 3.04, 20, 1, true),
      pipeInnerMat,
    );
    darkCore.rotation.x = Math.PI / 2;
    darkCore.position.set(px, py, pz);
    pipeGroup.add(mesh, darkCore);
  };
  makeConcretePipe(-0.95, 0.92, 0);
  makeConcretePipe(0.95, 0.92, 0);
  makeConcretePipe(0, 2.52, 0);
  lotGroup.add(pipeGroup);
  pushBoxCollider(-15.5, 1.6, -4.8, 4.1, 3.4, 3.4);

  group.add(lotGroup);

  // =========================================================================
  // 4. CENTRAL PARK (Curved Paths, Detailed Slide, Swings, Sandbox & Fountain)
  // =========================================================================
  const parkGroup = new THREE.Group();
  parkGroup.position.set(13, 0, -4);

  const parkPlaza = new THREE.Mesh(
    new THREE.CylinderGeometry(8.8, 9.1, 0.06, 28),
    new THREE.MeshStandardMaterial({ color: 0xe6d5b8, roughness: 0.94 }),
  );
  parkPlaza.position.y = 0.03;
  parkPlaza.receiveShadow = true;
  const parkCurb = new THREE.Mesh(new THREE.TorusGeometry(8.95, 0.12, 8, 36), curbMat);
  parkCurb.rotation.x = Math.PI / 2;
  parkCurb.position.y = 0.08;
  parkGroup.add(parkPlaza, parkCurb);

  // Detailed Slide with Guardrails & Ladder Steps
  const slideGroup = new THREE.Group();
  slideGroup.position.set(-2.6, 0, -2.6);
  const yellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3, metalness: 0.15 });
  const redPlayMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.38, metalness: 0.15 });
  const slidePlatform = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.1, 1.15), redPlayMat);
  slidePlatform.position.set(0, 2.25, 0);
  for (const [sx, sz] of [
    [-0.5, -0.5],
    [0.5, -0.5],
    [-0.5, 0.5],
    [0.5, 0.5],
  ]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 2.9, 10), redPlayMat);
    leg.position.set(sx, 1.45, sz);
    slideGroup.add(leg);
  }
  // Ladder steps
  for (let step = 0; step < 6; step++) {
    const rung = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.06, 0.14), yellowMat);
    rung.position.set(0, 0.35 + step * 0.35, -0.58 - (5 - step) * 0.14);
    slideGroup.add(rung);
  }
  const chute = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.09, 3.45), yellowMat);
  chute.position.set(0, 1.18, 1.9);
  chute.rotation.x = 0.65;
  chute.castShadow = true;
  // Side safety rails on chute
  for (const side of [-0.44, 0.44]) {
    const sRail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.24, 3.45), redPlayMat);
    sRail.position.set(side, 1.28, 1.9);
    sRail.rotation.x = 0.65;
    slideGroup.add(sRail);
  }
  slideGroup.add(slidePlatform, chute);
  parkGroup.add(slideGroup);
  pushBoxCollider(10.4, 1.2, -5.6, 1.8, 2.8, 4.4);

  // A-Frame Swing Set
  const swingGroup = new THREE.Group();
  swingGroup.position.set(3.2, 0, 1.8);
  const swingTopBar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 4.3, 10), darkMetalMat);
  swingTopBar.rotation.z = Math.PI / 2;
  swingTopBar.position.y = 2.85;
  swingGroup.add(swingTopBar);
  for (const side of [-2.0, 2.0]) {
    for (const tilt of [-0.26, 0.26]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.05, 10), darkMetalMat);
      leg.position.set(side, 1.42, tilt * 2.1);
      leg.rotation.x = -tilt;
      swingGroup.add(leg);
    }
  }
  for (const swX of [-0.85, 0.85]) {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.07, 0.28), woodMat);
    seat.position.set(swX, 0.72, 0);
    const chainL = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 2.12, 6), darkMetalMat);
    chainL.position.set(swX - 0.26, 1.78, 0);
    const chainR = chainL.clone();
    chainR.position.set(swX + 0.26, 1.78, 0);
    swingGroup.add(seat, chainL, chainR);
  }
  parkGroup.add(swingGroup);

  // Wooden-Rimmed Round Sandbox + Drinking Fountain + Park Benches
  const sandboxRim = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.16, 10, 24), woodMat);
  sandboxRim.rotation.x = Math.PI / 2;
  sandboxRim.position.set(-2.5, 0.16, 3.6);
  const sandFill = new THREE.Mesh(
    new THREE.CylinderGeometry(1.65, 1.65, 0.12, 24),
    new THREE.MeshStandardMaterial({ color: 0xf3dfba, roughness: 0.96 }),
  );
  sandFill.position.set(-2.5, 0.08, 3.6);
  parkGroup.add(sandboxRim, sandFill);

  for (const [bx, bz, rot] of [
    [-4.8, 4.8, 0.4],
    [4.4, -4.6, -2.5],
  ]) {
    const bench = new THREE.Group();
    bench.position.set(bx, 0, bz);
    bench.rotation.y = rot;
    const bSeat = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.08, 0.54), woodMat);
    bSeat.position.y = 0.52;
    const bBack = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.45, 0.07), woodMat);
    bBack.position.set(0, 0.84, -0.24);
    bBack.rotation.x = -0.15;
    for (const lx of [-0.75, 0.75]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.52, 0.5), darkMetalMat);
      leg.position.set(lx, 0.26, 0);
      bench.add(leg);
    }
    bench.add(bSeat, bBack);
    parkGroup.add(bench);
  }
  group.add(parkGroup);

  // =========================================================================
  // 5. SHOPPING HALL & GIAN'S GODA GOODS STORE (Northwest, X = -50, Z = -16)
  // =========================================================================
  const shopGroup = new THREE.Group();
  shopGroup.position.set(-50, 0, -16);

  // Multi-Story Shopping Hall with Parapet, Cornice & Storefront Arcade
  const hallBody = new THREE.Mesh(
    new THREE.BoxGeometry(16, 9.6, 11),
    new THREE.MeshStandardMaterial({ color: 0xf8e5a8, bumpMap: textures.plasterBump, bumpScale: 0.02, roughness: 0.78 }),
  );
  hallBody.position.set(-2, 4.8, -8);
  hallBody.castShadow = true;
  hallBody.receiveShadow = true;
  const hallTrim = new THREE.Mesh(
    new THREE.BoxGeometry(16.5, 2.0, 11.5),
    new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.42 }),
  );
  hallTrim.position.set(-2, 8.9, -8);
  const hallCanopy = new THREE.Mesh(
    new THREE.BoxGeometry(16.6, 0.28, 2.2),
    new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.45 }),
  );
  hallCanopy.position.set(-2, 3.4, -1.8);
  const hallRoofSign = new THREE.Mesh(
    new THREE.BoxGeometry(10.5, 1.9, 0.5),
    new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45 }),
  );
  hallRoofSign.position.set(-2, 10.8, -3.4);
  shopGroup.add(hallBody, hallTrim, hallCanopy, hallRoofSign);

  for (let wx = -7; wx <= 3; wx += 3.3) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(2.3, 2.6, 0.14), windowGlassMat);
    win.position.set(wx, 1.75, -2.46);
    const win2 = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.65, 0.14), windowGlassMat);
    win2.position.set(wx, 5.5, -2.46);
    shopGroup.add(win, win2);
  }
  pushBoxCollider(-52, 4.8, -24, 16.5, 10, 11.5);

  // Row of 3 Authentic Japanese Shotengai Shops (Center = Gian's Goda Goods!)
  const shopSpecs = [
    { x: -8, z: 6, w: 6.5, h: 5.8, d: 7, wall: 0xfae8d2, roof: 0xc2410c, awning: 0xea580c, isGoda: false },
    { x: 0, z: 6, w: 6.6, h: 6.4, d: 7, wall: 0xf7eedc, roof: 0x1d4ed8, awning: 0x15803d, isGoda: true },
    { x: 8, z: 6, w: 6.5, h: 5.5, d: 7, wall: 0xfef3c7, roof: 0x7e22ce, awning: 0xdc2626, isGoda: false },
  ];
  for (const s of shopSpecs) {
    const b = new THREE.Mesh(
      new THREE.BoxGeometry(s.w, s.h, s.d),
      new THREE.MeshStandardMaterial({ color: s.wall, bumpMap: textures.plasterBump, bumpScale: 0.02, roughness: 0.86 }),
    );
    b.position.set(s.x, s.h / 2, s.z);
    b.castShadow = true;
    // Pitched Japanese tiled roof cap
    const roofL = new THREE.Mesh(
      new THREE.BoxGeometry(s.w + 0.6, 0.18, s.d * 0.6),
      new THREE.MeshStandardMaterial({ color: s.roof, roughness: 0.58 }),
    );
    roofL.position.set(s.x, s.h + 0.72, s.z - s.d * 0.24);
    roofL.rotation.x = -0.35;
    const roofR = roofL.clone();
    roofR.position.set(s.x, s.h + 0.72, s.z + s.d * 0.24);
    roofR.rotation.x = 0.35;

    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(s.w - 0.3, 0.18, 1.7),
      new THREE.MeshStandardMaterial({ color: s.awning, roughness: 0.7 }),
    );
    awning.position.set(s.x, 3.15, s.z + s.d / 2 + 0.68);
    awning.rotation.x = 0.28;
    const glass = new THREE.Mesh(new THREE.BoxGeometry(s.w - 1.3, 2.35, 0.14), windowGlassMat);
    glass.position.set(s.x, 1.4, s.z + s.d / 2 + 0.04);
    shopGroup.add(b, roofL, roofR, awning, glass);

    if (s.isGoda) {
      // Goda Goods (Gian's Family Store) Signboard + Wooden Vegetable Crates!
      const sign = new THREE.Mesh(
        new THREE.BoxGeometry(4.8, 1.15, 0.18),
        new THREE.MeshStandardMaterial({ map: textures.godaSign, roughness: 0.5 }),
      );
      sign.position.set(s.x, 4.1, s.z + s.d / 2 + 0.12);
      shopGroup.add(sign);
      for (let c = -1.6; c <= 1.6; c += 1.05) {
        const crate = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.55, 0.65), woodMat);
        crate.position.set(s.x + c, 0.3, s.z + s.d / 2 + 0.55);
        shopGroup.add(crate);
      }
    }
    pushBoxCollider(-50 + s.x, s.h / 2, -16 + s.z, s.w + 0.4, s.h + 1, s.d + 0.4);
  }
  group.add(shopGroup);

  // =========================================================================
  // 6. AUTHENTIC FESTIVAL SHRINE WITH CURVED MYOJIN TORII & STONE LANTERNS
  // =========================================================================
  const shrineGroup = new THREE.Group();
  shrineGroup.position.set(-2, 0, -58);

  // Stepped Stone Terrace
  const terrace = new THREE.Mesh(new THREE.BoxGeometry(22, 1.0, 18), smoothConcreteMat);
  terrace.position.set(0, 0.5, -2);
  terrace.receiveShadow = true;
  for (let st = 0; st < 4; st++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.25, 0.55), smoothConcreteMat);
    step.position.set(0, 0.125 + st * 0.25, 7.25 + (3 - st) * 0.5);
    shrineGroup.add(step);
  }
  shrineGroup.add(terrace);

  // Authentic Curved Japanese Myojin Torii Gate!
  const torii = new THREE.Group();
  torii.position.set(0, 0, 10.5);
  for (const tx of [-2.4, 2.4]) {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, 6.2, 14), redShrineMat);
    pillar.position.set(tx, 3.1, 0);
    pillar.rotation.z = tx > 0 ? 0.035 : -0.035;
    pillar.castShadow = true;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.45, 0.65, 14), darkMetalMat);
    base.position.set(tx, 0.32, 0);
    torii.add(pillar, base);
  }
  // Curved upturned Kasagi top lintel using ExtrudeGeometry!
  const kasagiShape = new THREE.Shape();
  kasagiShape.moveTo(-4.0, 0.32);
  kasagiShape.quadraticCurveTo(0, -0.18, 4.0, 0.32);
  kasagiShape.lineTo(3.85, -0.22);
  kasagiShape.quadraticCurveTo(0, -0.58, -3.85, -0.22);
  kasagiShape.closePath();
  const kasagiGeo = new THREE.ExtrudeGeometry(kasagiShape, { depth: 0.62, bevelEnabled: false });
  kasagiGeo.center();
  const kasagi = new THREE.Mesh(kasagiGeo, redShrineMat);
  kasagi.position.set(0, 6.25, 0);
  const kasagiCap = new THREE.Mesh(kasagiGeo, darkMetalMat);
  kasagiCap.scale.set(1.03, 0.42, 1.08);
  kasagiCap.position.set(0, 6.52, 0);
  const subBeam = new THREE.Mesh(new THREE.BoxGeometry(6.1, 0.34, 0.36), redShrineMat);
  subBeam.position.set(0, 5.05, 0);
  const centerPlaque = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.95, 0.14), darkMetalMat);
  centerPlaque.position.set(0, 5.55, 0);
  torii.add(kasagi, kasagiCap, subBeam, centerPlaque);
  shrineGroup.add(torii);

  // Wooden Shrine Pavilion with Overhanging Gabled Roof
  const hall = new THREE.Mesh(new THREE.BoxGeometry(10, 4.2, 7.5), woodMat);
  hall.position.set(0, 3.1, -3);
  hall.castShadow = true;
  const shrineRoofMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.58 });
  const srLeft = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.24, 5.4), shrineRoofMat);
  srLeft.position.set(0, 6.1, -5.2);
  srLeft.rotation.x = -0.45;
  const srRight = srLeft.clone();
  srRight.position.set(0, 6.1, -0.8);
  srRight.rotation.x = 0.45;
  const srRidge = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 11.9, 12), shrineRoofMat);
  srRidge.rotation.z = Math.PI / 2;
  srRidge.position.set(0, 7.25, -3);
  shrineGroup.add(hall, srLeft, srRight, srRidge);
  pushBoxCollider(-2, 3.5, -61, 10.6, 7.5, 8.2);

  // Glowing Festival Lanterns (Chochin) flanking the Shrine path
  const lanternMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xf97316,
    emissiveIntensity: 0.85,
    roughness: 0.4,
  });
  for (const side of [-3.6, 3.6]) {
    for (let lz = 7; lz >= 1; lz -= 3) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.8, 10), woodMat);
      post.position.set(side, 1.4, lz);
      const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), lanternMat);
      lantern.scale.set(0.85, 1.28, 0.85);
      lantern.position.set(side, 2.75, lz);
      shrineGroup.add(post, lantern);
    }
  }
  group.add(shrineGroup);

  // =========================================================================
  // 7. ELEMENTARY SCHOOL (Northeast, X = 48, Z = -24)
  // =========================================================================
  const schoolGroup = new THREE.Group();
  schoolGroup.position.set(48, 0, -24);

  const schoolYard = new THREE.Mesh(new THREE.BoxGeometry(28, 0.05, 22), dirtMat);
  schoolYard.position.set(-2, 0.025, 9);
  schoolYard.receiveShadow = true;
  // White running track oval ring on dirt field
  const trackRing = new THREE.Mesh(new THREE.RingGeometry(6.8, 7.1, 36), whitePaintMat);
  trackRing.rotation.x = -Math.PI / 2;
  trackRing.scale.set(1.4, 0.85, 1);
  trackRing.position.set(-2, 0.06, 9);
  schoolGroup.add(schoolYard, trackRing);

  const schoolWallMat = new THREE.MeshStandardMaterial({
    color: 0xf6edd8,
    bumpMap: textures.plasterBump,
    bumpScale: 0.02,
    roughness: 0.85,
  });
  const schoolRoofMat = new THREE.MeshStandardMaterial({
    map: textures.roofTile,
    bumpMap: textures.roofTileBump,
    bumpScale: 0.06,
    roughness: 0.6,
  });
  const mainWing = new THREE.Mesh(new THREE.BoxGeometry(24, 8.6, 8.2), schoolWallMat);
  mainWing.position.set(0, 4.3, -6);
  mainWing.castShadow = true;
  mainWing.receiveShadow = true;
  // Pitched school roof
  const schRoofF = new THREE.Mesh(new THREE.BoxGeometry(25.2, 0.22, 5.4), schoolRoofMat);
  schRoofF.position.set(0, 9.5, -3.7);
  schRoofF.rotation.x = 0.36;
  const schRoofB = schRoofF.clone();
  schRoofB.position.set(0, 9.5, -8.3);
  schRoofB.rotation.x = -0.36;
  schoolGroup.add(mainWing, schRoofF, schRoofB);

  for (let floor = 0; floor < 2; floor++) {
    const wy = 2.4 + floor * 3.8;
    for (let wx = -9.5; wx <= 9.5; wx += 2.7) {
      if (Math.abs(wx) < 1.5 && floor === 0) continue;
      const win = new THREE.Mesh(new THREE.BoxGeometry(2.05, 1.8, 0.14), windowGlassMat);
      win.position.set(wx, wy, -1.86);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.1, 0.24), smoothConcreteMat);
      sill.position.set(wx, wy - 0.92, -1.84);
      schoolGroup.add(win, sill);
    }
  }
  const entryCanopy = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.34, 2.5), smoothConcreteMat);
  entryCanopy.position.set(0, 3.35, -0.95);
  const clockMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.95, 0.95, 0.16, 22),
    new THREE.MeshStandardMaterial({ map: textures.schoolClock, roughness: 0.35 }),
  );
  clockMesh.rotation.x = Math.PI / 2;
  clockMesh.position.set(0, 7.65, -1.8);
  schoolGroup.add(entryCanopy, clockMesh);

  const sideWing = new THREE.Mesh(new THREE.BoxGeometry(7.6, 8.6, 15), schoolWallMat);
  sideWing.position.set(10.5, 4.3, 4.5);
  sideWing.castShadow = true;
  const sideRoof = new THREE.Mesh(new THREE.BoxGeometry(8.6, 1.3, 15.8), schoolRoofMat);
  sideRoof.position.set(10.5, 9.2, 4.5);
  schoolGroup.add(sideWing, sideRoof);

  pushBoxCollider(48, 4.5, -30, 24.4, 9.5, 8.6);
  pushBoxCollider(58.5, 4.5, -19.5, 8.0, 9.5, 15.4);
  group.add(schoolGroup);

  // =========================================================================
  // 8. SCULPTED BACK MOUNTAIN (URAYAMA — Natural Displaced Hill Mesh!)
  // =========================================================================
  const hillGeo = new THREE.PlaneGeometry(110, 190, 32, 44);
  hillGeo.rotateX(-Math.PI / 2);
  const posAttr = hillGeo.attributes.position;
  const colorsArr = new Float32Array(posAttr.count * 3);
  const tmpColor = new THREE.Color();

  function sampleHillHeight(wx: number, wz: number): number {
    // Smooth multi-peak Gaussian hill profile matching Doraemon's iconic Urayama!
    const d1 = ((wx - 88) / 26) ** 2 + ((wz + 4) / 34) ** 2;
    const d2 = ((wx - 98) / 28) ** 2 + ((wz - 38) / 30) ** 2;
    const d3 = ((wx - 94) / 24) ** 2 + ((wz + 42) / 28) ** 2;
    const h = 23.5 * Math.exp(-d1) + 17.5 * Math.exp(-d2) + 16.0 * Math.exp(-d3);
    // Feather cleanly to 0 at West foothill (X < 62) so it blends seamlessly into neighborhood grass
    const blend = THREE.MathUtils.smoothstep(wx, 58, 72);
    return h * blend;
  }

  for (let i = 0; i < posAttr.count; i++) {
    const lx = posAttr.getX(i);
    const lz = posAttr.getZ(i);
    const wx = lx + 106;
    const wz = lz + 4;
    const hy = sampleHillHeight(wx, wz);
    posAttr.setY(i, hy - 0.15);

    // Rich lush vertex color variation (bright sunlit emerald slopes to deeper forest summit)
    const t = THREE.MathUtils.clamp(hy / 22, 0, 1);
    tmpColor.setRGB(
      THREE.MathUtils.lerp(0.36, 0.19, t),
      THREE.MathUtils.lerp(0.62, 0.44, t),
      THREE.MathUtils.lerp(0.27, 0.18, t),
    );
    colorsArr[i * 3] = tmpColor.r;
    colorsArr[i * 3 + 1] = tmpColor.g;
    colorsArr[i * 3 + 2] = tmpColor.b;
  }
  hillGeo.setAttribute('color', new THREE.BufferAttribute(colorsArr, 3));
  hillGeo.computeVertexNormals();

  const hillMesh = new THREE.Mesh(
    hillGeo,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.95,
      metalness: 0.0,
    }),
  );
  hillMesh.position.set(106, 0, 4);
  hillMesh.receiveShadow = true;
  group.add(hillMesh);
  pushBoxCollider(80, 6, 6, 24, 14, 150);

  // =========================================================================
  // 9. AUTHENTIC JAPANESE SUBURBAN HOUSES (GABLED ROOFS, BALCONIES & YARDS!)
  // =========================================================================
  const houseGableShape = new THREE.Shape();
  houseGableShape.moveTo(-4.1, 0);
  houseGableShape.lineTo(4.1, 0);
  houseGableShape.lineTo(0, 2.05);
  houseGableShape.closePath();
  const houseGableGeo = new THREE.ExtrudeGeometry(houseGableShape, {
    depth: 7.4,
    bevelEnabled: false,
  });
  houseGableGeo.center();

  function buildRealisticJapaneseHouse(
    hx: number,
    hz: number,
    rotY: number,
    wallHex: number,
    roofHex: number,
    scale = 1.0,
  ) {
    const hGroup = new THREE.Group();
    hGroup.position.set(hx, 0, hz);
    hGroup.rotation.y = rotY;
    hGroup.scale.setScalar(scale);

    const wMat = new THREE.MeshStandardMaterial({
      color: wallHex,
      bumpMap: textures.plasterBump,
      bumpScale: 0.02,
      roughness: 0.86,
    });
    const rMat = new THREE.MeshStandardMaterial({
      color: roofHex,
      bumpMap: textures.roofTileBump,
      bumpScale: 0.06,
      roughness: 0.56,
    });

    // Concrete foundation plinth
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(10.0, 0.35, 8.6), smoothConcreteMat);
    plinth.position.y = 0.175;
    // 1F Lower wood siding + upper plaster
    const lower1 = new THREE.Mesh(new THREE.BoxGeometry(9.8, 1.25, 8.4), woodSidingMat);
    lower1.position.y = 0.98;
    const upper1 = new THREE.Mesh(new THREE.BoxGeometry(9.8, 2.25, 8.4), wMat);
    upper1.position.y = 2.72;
    upper1.castShadow = true;
    upper1.receiveShadow = true;
    // 1F Overhanging Eave Roof Skirt!
    const eave1 = new THREE.Mesh(new THREE.BoxGeometry(10.7, 0.18, 9.2), rMat);
    eave1.position.y = 3.88;
    eave1.castShadow = true;

    // 2F Body + Pitched Gabled Roof (Authentic Japanese architecture, NOT a cone!)
    const body2 = new THREE.Mesh(new THREE.BoxGeometry(8.2, 2.85, 7.2), wMat);
    body2.position.set(-0.4, 5.35, 0);
    body2.castShadow = true;
    const gable = new THREE.Mesh(houseGableGeo, wMat);
    gable.position.set(-0.4, 7.75, 0);
    const rSlopeL = new THREE.Mesh(new THREE.BoxGeometry(5.1, 0.18, 8.2), rMat);
    rSlopeL.position.set(-2.55, 7.75, 0);
    rSlopeL.rotation.z = 0.46;
    rSlopeL.castShadow = true;
    const rSlopeR = rSlopeL.clone();
    rSlopeR.position.set(1.75, 7.75, 0);
    rSlopeR.rotation.z = -0.46;
    const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 8.3, 10), rMat);
    ridge.rotation.x = Math.PI / 2;
    ridge.position.set(-0.4, 8.85, 0);

    // Recessed Door, Porch Awning, Windows & 2F Balcony!
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.45, 2.3, 0.16), woodMat);
    door.position.set(2.2, 1.5, -4.22);
    const awning = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.12, 1.0), rMat);
    awning.position.set(2.2, 2.85, -4.65);
    awning.rotation.x = 0.25;
    const win1 = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.45, 0.16), windowGlassMat);
    win1.position.set(-1.8, 2.15, -4.22);
    const win2 = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.45, 0.16), windowGlassMat);
    win2.position.set(-0.4, 5.4, -3.62);
    const balcFloor = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.14, 1.0), smoothConcreteMat);
    balcFloor.position.set(-0.4, 4.15, -4.1);
    const balcRail = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.78, 0.08), darkMetalMat);
    balcRail.position.set(-0.4, 4.55, -4.56);

    // Concrete Yard Wall with Coping
    const yardWall = new THREE.Mesh(new THREE.BoxGeometry(12.6, 1.18, 0.24), concreteMat);
    yardWall.position.set(0, 0.59, -5.85);

    hGroup.add(
      plinth,
      lower1,
      upper1,
      eave1,
      body2,
      gable,
      rSlopeL,
      rSlopeR,
      ridge,
      door,
      awning,
      win1,
      win2,
      balcFloor,
      balcRail,
      yardWall,
    );
    group.add(hGroup);
    pushBoxCollider(hx, 3.8, hz, 10.8 * scale, 8.0, 9.4 * scale);
  }

  buildRealisticJapaneseHouse(-46, 72, Math.PI, 0xfaf0dc, 0x2563eb, 0.98);
  buildRealisticJapaneseHouse(-18, 34, 0, 0xf5ecfc, 0x7c3aed, 1.02); // Shizuka's Neighborhood House
  buildRealisticJapaneseHouse(12, 34, 0, 0xecfdf5, 0x0f766e, 1.12);  // Suneo's Modern House
  buildRealisticJapaneseHouse(-18, 72, Math.PI, 0xfef3c7, 0xbe123c, 0.95);
  buildRealisticJapaneseHouse(12, 72, Math.PI, 0xf1f5f9, 0x475569, 0.96);
  buildRealisticJapaneseHouse(-32, -58, Math.PI, 0xfef2f2, 0xb45309, 0.95);

  // South Playground
  const spGroup = new THREE.Group();
  spGroup.position.set(-4, 0, 44);
  const spPad = new THREE.Mesh(new THREE.BoxGeometry(12, 0.05, 11), dirtMat);
  spPad.position.y = 0.025;
  spGroup.add(spPad);
  const gymMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.35, metalness: 0.4 });
  for (let gx = -1.2; gx <= 1.2; gx += 1.2) {
    for (let gz = -1.2; gz <= 1.2; gz += 1.2) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.2, 8), gymMat);
      bar.position.set(gx, 1.1, gz);
      spGroup.add(bar);
    }
  }
  const gymTop = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.08, 2.5), gymMat);
  gymTop.position.y = 2.2;
  spGroup.add(gymTop);
  group.add(spGroup);

  // Parking Lot + Composite Detailed Japanese Cars!
  const lotAsphalt = new THREE.Mesh(
    new THREE.BoxGeometry(24, 0.06, 20),
    new THREE.MeshStandardMaterial({ color: 0x464e59, bumpMap: textures.asphaltBump, bumpScale: 0.02, roughness: 0.88 }),
  );
  lotAsphalt.position.set(44, 0.03, 38);
  lotAsphalt.receiveShadow = true;
  group.add(lotAsphalt);

  for (let px = 35; px <= 53; px += 3.6) {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 5.2), whitePaintMat);
    line.rotation.x = -Math.PI / 2;
    line.position.set(px, 0.07, 32.5);
    const line2 = line.clone();
    line2.position.set(px, 0.07, 43.5);
    group.add(line, line2);
  }

  // Striped Barrier Gate
  const gateBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 1.1, 0.5),
    new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35 }),
  );
  gateBox.position.set(32.5, 0.55, 35.5);
  const barrierArm = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, 0.12, 4.2),
    new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35 }),
  );
  barrierArm.position.set(32.5, 1.35, 37.5);
  barrierArm.rotation.x = -0.35;
  group.add(gateBox, barrierArm);

  // Composite Sculpted Japanese Kei Cars & Sedans
  const carColors = [0xdc2626, 0x2563eb, 0xf8fafc, 0x059669, 0xd97706];
  const carCoords: [number, number, number][] = [
    [36.8, 32.5, 0],
    [44.0, 32.5, 0],
    [51.2, 32.5, 0],
    [40.4, 43.5, Math.PI],
    [47.6, 43.5, Math.PI],
  ];
  const headlightMat = new THREE.MeshStandardMaterial({ color: 0xfef9c3, emissive: 0xfef08a, emissiveIntensity: 0.5 });
  const taillightMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 0.4 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
  const hubMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.25, metalness: 0.8 });

  carCoords.forEach(([cx, cz, rot], i) => {
    const car = new THREE.Group();
    car.position.set(cx, 0, cz);
    car.rotation.y = rot;
    const paint = new THREE.MeshPhysicalMaterial({
      color: carColors[i % carColors.length],
      roughness: 0.22,
      metalness: 0.35,
      clearcoat: 0.85,
    });
    const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.68, 3.86), paint);
    lowerBody.position.y = 0.62;
    lowerBody.castShadow = true;
    const bumperF = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.22, 0.22), darkMetalMat);
    bumperF.position.set(0, 0.36, 1.92);
    const bumperR = bumperF.clone();
    bumperR.position.z = -1.92;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.64, 2.02), paint);
    cabin.position.set(0, 1.24, -0.15);
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.48, 2.06), windowGlassMat);
    windshield.position.set(0, 1.24, -0.15);
    for (const side of [-0.66, 0.66]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.08), headlightMat);
      hl.position.set(side, 0.68, 1.94);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.08), taillightMat);
      tl.position.set(side, 0.68, -1.94);
      car.add(hl, tl);
    }
    for (const [wx, wz] of [
      [-0.92, -1.2],
      [0.92, -1.2],
      [-0.92, 1.2],
      [0.92, 1.2],
    ]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 14), wheelMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(wx, 0.34, wz);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.26, 10), hubMat);
      hub.rotation.z = Math.PI / 2;
      hub.position.set(wx, 0.34, wz);
      car.add(wheel, hub);
    }
    car.add(lowerBody, bumperF, bumperR, cabin, windshield);
    group.add(car);
    pushBoxCollider(cx, 0.85, cz, 2.0, 1.7, 4.0);
  });

  // =========================================================================
  // 10. LAYERED NATURAL MULTI-CLUSTER TREES (InstancedMesh — Zero Blob Trees!)
  // =========================================================================
  const treeCoords: [number, number, number, number][] = [];
  const fixedTrees: [number, number, number][] = [
    [4, 8, 1.08],
    [19, 6, 1.18],
    [20, -14, 1.12],
    [-19, -24, 1.02],
    [-22, -2, 0.96],
    [-14, -52, 1.25],
    [10, -52, 1.22],
    [-14, -64, 1.32],
    [10, -64, 1.35],
    [-60, 24, 1.05],
    [-60, 44, 1.12],
    [35, -30, 1.0],
    [35, -8, 1.1],
    [-4, 52, 1.04],
    [20, 48, 1.08],
    [60, 26, 1.22],
    [60, 48, 1.15],
  ];
  for (const [tx, tz, sc] of fixedTrees) {
    treeCoords.push([tx, 0, tz, sc]);
  }
  // Forest trees carpeting the sculpted Back Mountain slopes!
  for (let i = 0; i < 72; i++) {
    const tx = 65 + ((i * 37) % 42);
    const tz = -56 + ((i * 53) % 120);
    const hillY = sampleHillHeight(tx, tz);
    const sc = 0.95 + ((i * 17) % 10) * 0.055;
    treeCoords.push([tx, Math.max(0, hillY - 0.35), tz, sc]);
  }
  // Iconic Lone Summit Cedar Tree atop Urayama Back Mountain!
  treeCoords.push([88, sampleHillHeight(88, -4) - 0.3, -4, 1.75]);

  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.34, 2.8, 8);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x623d20, roughness: 0.92 });
  const crownGeo = new THREE.IcosahedronGeometry(1.42, 1);
  const crownMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86 });

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCoords.length);
  const crowns = new THREE.InstancedMesh(crownGeo, crownMat, treeCoords.length * 3);
  trunks.castShadow = !isSoftwareGl;
  crowns.castShadow = !isSoftwareGl;
  crowns.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  const leafPalette = [0x3b8c36, 0x4ca644, 0x2f7a2c, 0x62b548, 0x43993b];

  treeCoords.forEach(([tx, ty, tz, sc], idx) => {
    const rotY = (idx * 1.37) % (Math.PI * 2);
    dummy.position.set(tx, ty + 1.35 * sc, tz);
    dummy.scale.set(sc, sc, sc);
    dummy.rotation.set(0, rotY, 0);
    dummy.updateMatrix();
    trunks.setMatrixAt(idx, dummy.matrix);

    // 3 overlapping foliage clusters per tree for rich organic silhouette!
    const offsets: [number, number, number, number][] = [
      [0, 3.45, 0, 1.05],
      [Math.cos(rotY) * 0.85, 2.85, Math.sin(rotY) * 0.85, 0.82],
      [-Math.cos(rotY + 0.6) * 0.78, 3.05, -Math.sin(rotY + 0.6) * 0.78, 0.78],
    ];
    offsets.forEach(([ox, oy, oz, rScale], cIdx) => {
      const instIdx = idx * 3 + cIdx;
      dummy.position.set(tx + ox * sc, ty + oy * sc, tz + oz * sc);
      dummy.scale.set(sc * rScale * 1.15, sc * rScale * 0.82, sc * rScale * 1.1);
      dummy.rotation.set(0, rotY + cIdx, 0);
      dummy.updateMatrix();
      crowns.setMatrixAt(instIdx, dummy.matrix);
      tint.setHex(leafPalette[(idx + cIdx) % leafPalette.length]);
      crowns.setColorAt(instIdx, tint);
    });
  });

  trunks.instanceMatrix.needsUpdate = true;
  crowns.instanceMatrix.needsUpdate = true;
  if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
  trunks.computeBoundingSphere();
  crowns.computeBoundingSphere();
  group.add(trunks, crowns);

  // =========================================================================
  // 11. FLUFFY MULTI-PUFF ANIME SUMMER CLOUDS
  // =========================================================================
  const cloudGroup = new THREE.Group();
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.96,
    metalness: 0.0,
    emissive: 0xe0f2fe,
    emissiveIntensity: 0.3,
  });
  const clouds: THREE.Group[] = [];
  for (let c = 0; c < 14; c++) {
    const cg = new THREE.Group();
    const cx = -150 + ((c * 59) % 300);
    const cy = 48 + (c % 4) * 7;
    const cz = -140 + ((c * 73) % 280);
    cg.position.set(cx, cy, cz);
    const puffs = [
      [0, 0, 0, 5.8],
      [-4.6, -0.7, 0.9, 4.0],
      [4.8, -0.5, -0.6, 4.3],
      [1.2, 1.6, -1.0, 3.6],
      [-1.8, 1.1, 1.4, 3.2],
    ];
    for (const [px, py, pz, r] of puffs) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), cloudMat);
      puff.scale.set(1.35, 0.68, 1.0);
      puff.position.set(px, py, pz);
      cg.add(puff);
    }
    cloudGroup.add(cg);
    clouds.push(cg);
  }
  group.add(cloudGroup);

  function update(delta: number, elapsed: number) {
    for (let i = 0; i < clouds.length; i++) {
      clouds[i].position.x += delta * (0.85 + (i % 3) * 0.32);
      if (clouds[i].position.x > 165) {
        clouds[i].position.x = -165;
      }
    }
    riverWaterMat.roughness = 0.1 + Math.sin(elapsed * 2.1) * 0.035;
  }

  return { group, colliders, update };
}
