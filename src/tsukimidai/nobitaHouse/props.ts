import * as THREE from 'three';
import { NobitaTextureKey, NobitaTextureLibrary } from './textures';

/**
 * Shared instanced colorful book collector so all bookshelves, desks, and floor piles
 * render dozens of varied books in a single InstancedMesh draw call!
 */
export class BookInstancer {
  private readonly items: Array<{
    x: number;
    y: number;
    z: number;
    w: number;
    h: number;
    d: number;
    rotY: number;
    rotZ: number;
    color: number;
  }> = [];

  private static readonly PALETTE = [
    0xdf5a4f, 0x4e89c4, 0x6ab572, 0xf0c44d, 0x9e72b8,
    0xe88d51, 0x54a9b5, 0xe37ba4, 0xf2ede2, 0x5d78a0,
    0xc9586a, 0x7aa856, 0xd69c46, 0x7282b8, 0xd97352,
  ];

  public addRow(
    parentWorldOffset: THREE.Vector3,
    shelfCenterX: number,
    shelfBaseY: number,
    shelfZ: number,
    rowWidth: number,
    facingAxis: 'z' | 'x',
    seed: number,
    bookDepth = 0.17
  ): void {
    let cursor = -rowWidth * 0.5 + 0.025;
    let idx = seed;
    while (cursor < rowWidth * 0.5 - 0.03) {
      idx++;
      const r1 = ((Math.sin(idx * 12.9898) * 43758.5453) % 1 + 1) % 1;
      const r2 = ((Math.sin(idx * 78.233) * 43758.5453) % 1 + 1) % 1;
      const bw = 0.024 + r1 * 0.022;
      const bh = 0.16 + r2 * 0.085;
      const bd = bookDepth * (0.86 + r1 * 0.14);
      const lean = r2 > 0.9 ? (r1 > 0.5 ? 0.08 : -0.08) : 0;
      const pos = cursor + bw * 0.5;
      const col = BookInstancer.PALETTE[idx % BookInstancer.PALETTE.length];

      if (facingAxis === 'z') {
        this.items.push({
          x: parentWorldOffset.x + shelfCenterX + pos,
          y: parentWorldOffset.y + shelfBaseY + bh * 0.5,
          z: parentWorldOffset.z + shelfZ,
          w: bw,
          h: bh,
          d: bd,
          rotY: 0,
          rotZ: lean,
          color: col,
        });
      } else {
        this.items.push({
          x: parentWorldOffset.x + shelfCenterX,
          y: parentWorldOffset.y + shelfBaseY + bh * 0.5,
          z: parentWorldOffset.z + shelfZ + pos,
          w: bw,
          h: bh,
          d: bd,
          rotY: Math.PI / 2,
          rotZ: lean,
          color: col,
        });
      }
      cursor += bw + 0.005 + (r1 > 0.88 ? 0.018 : 0);
    }
  }

  public build(tex: NobitaTextureLibrary): THREE.InstancedMesh | null {
    if (this.items.length === 0) return null;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = tex.getMaterial('bookSpineAtlas', 1, 1);
    const inst = new THREE.InstancedMesh(geo, mat, this.items.length);
    inst.castShadow = true;
    inst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(0, it.rotY, it.rotZ);
      dummy.scale.set(it.w, it.h, it.d);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      color.setHex(it.color);
      inst.setColorAt(i, color);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    return inst;
  }
}

function addBox(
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
  castShadow = true
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = castShadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function addCyl(
  parent: THREE.Object3D,
  rt: number,
  rb: number,
  h: number,
  segs: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  castShadow = true
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, segs), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = castShadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

// ============================================================================
// 1. NOBITA'S ROOM PROPS (REF4, REF5, REF3)
// ============================================================================

export interface NobitaDeskResult {
  group: THREE.Group;
  timeMachineDrawer: THREE.Group;
  timeMachinePortal: THREE.Mesh;
}

/**
 * Light-wood desk (1.2x0.6x0.72m) with right drawer cabinet, animated Time Machine
 * center drawer, articulated blue desk lamp, upright books, peach pen cup, blue stapler,
 * and wastebin (exact REF4).
 */
export function buildNobitaDesk(tex: NobitaTextureLibrary, smallPropsGroup: THREE.Group): NobitaDeskResult {
  const group = new THREE.Group();
  const pine = tex.getMaterial('woodPine', 1.2, 0.72);
  const pineEdge = tex.solid('#d5bc7e', 0.62);
  const handleMat = tex.solid('#8e7445', 0.45, 0.15);

  // Desktop slab with subtle overhang
  addBox(group, 1.2, 0.045, 0.6, pine, 0, 0.7, 0);
  addBox(group, 1.22, 0.015, 0.62, pineEdge, 0, 0.722, 0);
  // Modesty back panel
  addBox(group, 1.14, 0.34, 0.025, pine, 0, 0.51, -0.26);

  // Left A-frame leg assembly + stretcher bar
  addBox(group, 0.045, 0.68, 0.045, pine, -0.54, 0.34, 0.24);
  addBox(group, 0.045, 0.68, 0.045, pine, -0.54, 0.34, -0.24);
  addBox(group, 0.04, 0.04, 0.52, pineEdge, -0.54, 0.12, 0);
  addBox(group, 0.04, 0.04, 0.52, pineEdge, -0.54, 0.65, 0);

  // Right 3-drawer unit
  const cabX = 0.38;
  addBox(group, 0.38, 0.66, 0.54, pine, cabX, 0.35, 0);
  for (let i = 0; i < 3; i++) {
    const dy = 0.16 + i * 0.19;
    addBox(group, 0.34, 0.165, 0.025, pineEdge, cabX, dy, 0.275);
    addBox(group, 0.09, 0.02, 0.025, handleMat, cabX, dy, 0.295);
  }

  // Animated Center Time Machine Drawer (interactive E!)
  const timeMachineDrawer = new THREE.Group();
  timeMachineDrawer.position.set(-0.14, 0.61, 0);
  addBox(timeMachineDrawer, 0.62, 0.09, 0.48, pine, 0, 0, 0);
  addBox(timeMachineDrawer, 0.64, 0.1, 0.026, pineEdge, 0, 0, 0.25);
  addBox(timeMachineDrawer, 0.11, 0.022, 0.026, handleMat, 0, 0, 0.27);
  // Glowing time-vortex portal inside the drawer bottom!
  const portalMat = tex.solid('#4ecbff', 0.2, 0.1, {
    emissive: '#38b6ff',
    emissiveIntensity: 1.8,
  });
  const timeMachinePortal = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.4), portalMat);
  timeMachinePortal.rotation.x = -Math.PI / 2;
  timeMachinePortal.position.set(0, 0.046, 0);
  timeMachinePortal.visible = false;
  timeMachineDrawer.add(timeMachinePortal);
  group.add(timeMachineDrawer);

  // --- Small desktop props (placed in smallPropsGroup for Low-quality culling beyond 8m) ---
  const deskProps = new THREE.Group();
  // Articulated Blue Desk Lamp (left side of desk, REF4)
  const lampBlue = tex.solid('#4d8fd6', 0.35, 0.25);
  const lampDark = tex.solid('#2f5f94', 0.4, 0.3);
  const lampGlow = tex.solid('#fff8d6', 0.2, 0, { emissive: '#ffeb99', emissiveIntensity: 0.9 });
  addBox(deskProps, 0.16, 0.032, 0.13, lampBlue, -0.44, 0.746, -0.06);
  addBox(deskProps, 0.035, 0.015, 0.02, lampDark, -0.44, 0.768, -0.01); // switch
  addCyl(deskProps, 0.014, 0.018, 0.32, 10, lampBlue, -0.44, 0.91, -0.08, 0.06, 0, -0.08);
  addBox(deskProps, 0.24, 0.045, 0.085, lampBlue, -0.35, 1.06, -0.06, 0, 0, -0.14);
  addBox(deskProps, 0.2, 0.014, 0.06, lampGlow, -0.35, 1.036, -0.06, 0, 0, -0.14, false);

  // Peach pen cup + colored pencils (REF4)
  addCyl(deskProps, 0.04, 0.036, 0.095, 12, tex.solid('#f0a28c', 0.55), -0.14, 0.778, -0.14);
  const pencilCols = ['#e65548', '#4888d4', '#f2cc44', '#52ad68'];
  for (let i = 0; i < 4; i++) {
    addCyl(
      deskProps,
      0.005,
      0.005,
      0.13,
      6,
      tex.solid(pencilCols[i], 0.6),
      -0.15 + i * 0.01,
      0.82,
      -0.145 + (i % 2) * 0.012,
      0.12 * (i - 1.5),
      0,
      0.1 * (i - 1.5)
    );
  }

  // Upright colorful desk books (blue, green, pink, yellow — REF4)
  const deskBookCols = ['#6bb6e8', '#7ac794', '#f09fb3', '#f5d276', '#a4b2de'];
  for (let i = 0; i < deskBookCols.length; i++) {
    const bh = 0.17 + (i % 3) * 0.035;
    addBox(deskProps, 0.028, bh, 0.16, tex.solid(deskBookCols[i], 0.68), 0.02 + i * 0.033, 0.73 + bh * 0.5, -0.15);
  }
  // Bookend
  addBox(deskProps, 0.015, 0.14, 0.14, tex.solid('#567ca6', 0.4, 0.3), 0.19, 0.8, -0.15);

  // Small blue stapler (right of books, REF4)
  addBox(deskProps, 0.095, 0.022, 0.034, tex.solid('#3a75b8', 0.35, 0.2), 0.32, 0.742, -0.11, 0, 0.22, 0);
  addBox(deskProps, 0.088, 0.026, 0.028, tex.solid('#5592d6', 0.35, 0.2), 0.32, 0.764, -0.11, 0, 0.22, -0.06);

  // Small pale-green/blue trash bin beside right of desk (REF4)
  addCyl(deskProps, 0.11, 0.088, 0.26, 14, tex.solid('#8ec4b0', 0.62), 0.72, 0.13, -0.12);
  addCyl(deskProps, 0.1, 0.1, 0.02, 14, tex.solid('#5a7a6e', 0.8), 0.72, 0.255, -0.12);

  smallPropsGroup.add(deskProps);
  group.userData.deskProps = deskProps;

  return { group, timeMachineDrawer, timeMachinePortal };
}

/**
 * Green swivel chair (#2f8f5a) with 5-star metal base, caster wheels, stem, and rounded backrest (REF4 & REF5).
 */
export function buildGreenSwivelChair(tex: NobitaTextureLibrary): THREE.Group {
  const group = new THREE.Group();
  const green = tex.solid('#2f8f5a', 0.74);
  const greenTrim = tex.solid('#216b42', 0.7);
  const metal = tex.solid('#b8c2cc', 0.28, 0.75);
  const wheelMat = tex.solid('#34383d', 0.75);

  // 5-star caster base
  for (let i = 0; i < 5; i++) {
    const ang = (i / 5) * Math.PI * 2;
    const lx = Math.cos(ang) * 0.14;
    const lz = Math.sin(ang) * 0.14;
    addBox(group, 0.28, 0.026, 0.03, metal, lx, 0.065, lz, 0, -ang, 0);
    addCyl(group, 0.024, 0.024, 0.024, 10, wheelMat, Math.cos(ang) * 0.26, 0.028, Math.sin(ang) * 0.26, Math.PI / 2, ang, 0);
  }
  // Center column
  addCyl(group, 0.028, 0.032, 0.34, 12, metal, 0, 0.24, 0);
  // Cushioned seat
  addBox(group, 0.42, 0.065, 0.4, green, 0, 0.43, 0);
  addBox(group, 0.44, 0.022, 0.42, greenTrim, 0, 0.398, 0);
  // Curved steel backrest spine
  addBox(group, 0.04, 0.025, 0.16, metal, 0, 0.41, 0.22);
  addBox(group, 0.04, 0.36, 0.026, metal, 0, 0.58, 0.28, -0.1, 0, 0);
  // Rounded green backrest pad
  addBox(group, 0.38, 0.28, 0.055, green, 0, 0.73, 0.25, -0.08, 0, 0);
  addBox(group, 0.4, 0.024, 0.06, greenTrim, 0, 0.87, 0.24, -0.08, 0, 0);

  return group;
}

/**
 * 3-tier red-brown bookshelf (0.9x0.28x1.5m) with instanced colorful books + soccer ball,
 * gold trophy, radio, and red rotary telephone on top (REF5!).
 */
export function buildNobitaBookshelf(
  tex: NobitaTextureLibrary,
  books: BookInstancer,
  worldOffset: THREE.Vector3,
  smallPropsGroup: THREE.Group,
  facingAxis: 'z' | 'x' = 'z'
): THREE.Group {
  const group = new THREE.Group();
  const wood = tex.getMaterial('woodDark', 0.9, 1.5);
  const trim = tex.solid('#52301e', 0.58);

  const w = 0.9;
  const d = 0.28;
  const h = 1.5;

  // Side uprights, back panel, top cornice & base plinth
  addBox(group, 0.032, h, d, wood, -w * 0.5 + 0.016, h * 0.5, 0);
  addBox(group, 0.032, h, d, wood, w * 0.5 - 0.016, h * 0.5, 0);
  addBox(group, w, h, 0.02, trim, 0, h * 0.5, -d * 0.5 + 0.01);
  addBox(group, w + 0.03, 0.038, d + 0.02, wood, 0, h - 0.019, 0.005);
  addBox(group, w, 0.08, d, trim, 0, 0.04, 0);

  // 3 internal shelves
  const shelfYs = [0.42, 0.78, 1.14];
  for (const sy of shelfYs) {
    addBox(group, w - 0.05, 0.028, d - 0.02, wood, 0, sy, 0);
  }

  // Fill upper two tiers & middle tier densely with instanced colorful books
  books.addRow(worldOffset, 0, 1.155, 0.01, w - 0.09, facingAxis, 101, 0.18);
  books.addRow(worldOffset, 0, 0.795, 0.01, w - 0.09, facingAxis, 202, 0.18);
  books.addRow(worldOffset, -0.2, 0.435, 0.01, 0.4, facingAxis, 303, 0.16);

  // Lower shelf toys (blue storage tray, model rocket/house — REF5)
  const props = new THREE.Group();
  addBox(props, 0.24, 0.08, 0.18, tex.solid('#4b88c9', 0.5), 0.18, 0.12, 0.01);
  addCyl(props, 0.025, 0.035, 0.18, 10, tex.solid('#d95248', 0.45), 0.18, 0.53, 0.02);
  addBox(props, 0.12, 0.1, 0.1, tex.solid('#f0ece0', 0.65), -0.25, 0.13, 0.02);

  // TOP OF BOOKSHELF (EXACT REF5):
  // 1. Soccer ball (left)
  const ballGroup = new THREE.Group();
  ballGroup.position.set(-0.31, h + 0.105, 0.01);
  const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.105, 2), tex.solid('#f4f4f0', 0.55));
  ball.castShadow = true;
  ballGroup.add(ball);
  const spotMat = tex.solid('#26282c', 0.65);
  const spots: Array<[number, number, number]> = [
    [0, 0.092, 0.04],
    [0.085, 0.02, 0.055],
    [-0.085, 0.02, 0.055],
    [0, -0.05, 0.09],
    [0.06, 0.05, -0.075],
  ];
  for (const [sx, sy, sz] of spots) {
    const sp = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 6), spotMat);
    sp.position.set(sx, sy, sz);
    ballGroup.add(sp);
  }
  props.add(ballGroup);

  // 2. Gold Trophy Cup (center-left)
  const gold = tex.solid('#e8b938', 0.24, 0.85);
  addBox(props, 0.09, 0.045, 0.09, tex.solid('#4d3321', 0.5), -0.07, h + 0.022, 0);
  addCyl(props, 0.018, 0.03, 0.07, 10, gold, -0.07, h + 0.08, 0);
  addCyl(props, 0.068, 0.032, 0.11, 14, gold, -0.07, h + 0.165, 0);
  // Trophy handles
  const hGeo = new THREE.TorusGeometry(0.032, 0.008, 6, 12, Math.PI);
  const hL = new THREE.Mesh(hGeo, gold);
  hL.position.set(-0.135, h + 0.17, 0);
  hL.rotation.z = Math.PI / 2;
  props.add(hL);
  const hR = new THREE.Mesh(hGeo, gold);
  hR.position.set(-0.005, h + 0.17, 0);
  hR.rotation.z = -Math.PI / 2;
  props.add(hR);

  // 3. Retro Blue-Grey Radio (center-right)
  addBox(props, 0.17, 0.11, 0.075, tex.solid('#7b9ab8', 0.42, 0.2), 0.13, h + 0.055, 0);
  addBox(props, 0.08, 0.07, 0.01, tex.solid('#3a4859', 0.6), 0.095, h + 0.055, 0.038);
  addBox(props, 0.055, 0.024, 0.01, tex.solid('#e8f2fa', 0.3), 0.17, h + 0.075, 0.038);
  addCyl(props, 0.004, 0.004, 0.22, 6, tex.solid('#c8cfd6', 0.25, 0.8), 0.2, h + 0.18, -0.02, 0, 0, -0.35);

  // 4. Classic Red Old Telephone (far right edge, REF5)
  const redPhone = tex.solid('#d93b32', 0.34, 0.1);
  addBox(props, 0.12, 0.075, 0.12, redPhone, 0.35, h + 0.038, 0.02);
  addCyl(props, 0.032, 0.032, 0.012, 12, tex.solid('#f0ece0', 0.4), 0.35, h + 0.06, 0.072, 0.7, 0, 0);
  // Handset resting on cradle
  addCyl(props, 0.016, 0.016, 0.15, 8, redPhone, 0.35, h + 0.1, 0.01, 0, 0, Math.PI / 2);
  addCyl(props, 0.028, 0.024, 0.035, 10, redPhone, 0.275, h + 0.095, 0.01);
  addCyl(props, 0.028, 0.024, 0.035, 10, redPhone, 0.425, h + 0.095, 0.01);

  smallPropsGroup.add(props);
  group.userData.shelfProps = props;
  return group;
}

/**
 * Simple iconic blue-and-white Doraemon toon NPC sleeping curled up on the oshiire futon!
 */
export function buildSleepingDoraemon(tex: NobitaTextureLibrary): THREE.Group {
  const g = new THREE.Group();
  const blue = tex.solid('#1d96db', 0.45);
  const white = tex.solid('#fafbfd', 0.5);
  const red = tex.solid('#e03b32', 0.38);
  const yellow = tex.solid('#f5c93d', 0.28, 0.5);
  const dark = tex.solid('#26282c', 0.6);

  // Curled torso lying horizontally
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 14), blue);
  body.scale.set(1.18, 0.92, 0.96);
  body.position.set(0.08, 0.22, 0);
  body.castShadow = true;
  g.add(body);

  // White belly + 4D pocket
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.19, 14, 12), white);
  belly.scale.set(1.0, 0.85, 0.7);
  belly.position.set(0.08, 0.2, 0.12);
  g.add(belly);

  // Red collar + golden bell
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.026, 8, 18), red);
  collar.position.set(-0.14, 0.24, 0);
  collar.rotation.y = Math.PI / 2;
  g.add(collar);
  const bell = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 10), yellow);
  bell.position.set(-0.16, 0.19, 0.17);
  g.add(bell);

  // Big round head resting on pillow
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 18, 16), blue);
  head.position.set(-0.28, 0.27, 0);
  head.castShadow = true;
  g.add(head);

  // White face mask
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 14), white);
  face.scale.set(0.85, 0.92, 0.72);
  face.position.set(-0.29, 0.25, 0.1);
  g.add(face);

  // Cute sleeping closed eyes (dark curved arcs) + shiny red nose
  addBox(g, 0.055, 0.012, 0.015, dark, -0.35, 0.31, 0.23, 0, 0, -0.15, false);
  addBox(g, 0.055, 0.012, 0.015, dark, -0.23, 0.31, 0.23, 0, 0, 0.15, false);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 10), red);
  nose.position.set(-0.29, 0.27, 0.25);
  g.add(nose);

  // Stubby arms & white hands + white round feet + red tail
  addCyl(g, 0.055, 0.055, 0.18, 10, blue, -0.05, 0.24, 0.22, 0.5, 0, 0.4);
  const hand = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 10), white);
  hand.position.set(-0.12, 0.2, 0.27);
  g.add(hand);

  for (const fz of [-0.09, 0.09]) {
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 10), white);
    foot.scale.set(1.25, 0.8, 0.95);
    foot.position.set(0.37, 0.15, fz);
    g.add(foot);
  }
  const tail = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 10), red);
  tail.position.set(0.32, 0.24, -0.18);
  g.add(tail);

  return g;
}

/**
 * Nobita's Oshiire Closet (1.82m wide x 1.8m high x 0.82m deep — REF4 & REF3):
 * Upper shelf with Doraemon's folded futon, pillow & sleeping Doraemon;
 * Lower bay with 2 pale-blue plastic drawers + toy boxes;
 * Two fusuma sliding doors (left starts open, right closed, interactive!).
 */
export function buildOshiireCloset(tex: NobitaTextureLibrary): {
  group: THREE.Group;
  leftDoor: THREE.Mesh;
  rightDoor: THREE.Mesh;
  doraemon: THREE.Group;
} {
  const group = new THREE.Group();
  const wood = tex.solid('#9e7c54', 0.72);
  const innerWall = tex.getMaterial('plasterCream', 1.8, 1.8);
  const shelfWood = tex.solid('#b89566', 0.68);
  const paleBlue = tex.solid('#a2cde8', 0.48);
  const paleBlueEdge = tex.solid('#78a8c9', 0.52);

  const w = 1.82;
  const h = 1.8;
  const d = 0.82;

  // Closet shell (back, left, right, top, floor, middle shelf at y=0.92)
  addBox(group, w, h, 0.05, innerWall, 0, h * 0.5, -d * 0.5 + 0.025, 0, 0, 0, false);
  addBox(group, 0.05, h, d, innerWall, -w * 0.5 + 0.025, h * 0.5, 0, 0, 0, 0, false);
  addBox(group, 0.05, h, d, innerWall, w * 0.5 - 0.025, h * 0.5, 0, 0, 0, 0, false);
  addBox(group, w, 0.06, d, wood, 0, h - 0.03, 0, 0, 0, 0, false);
  addBox(group, w, 0.04, d, shelfWood, 0, 0.02, 0, 0, 0, 0, false);
  addBox(group, w - 0.08, 0.055, d - 0.08, shelfWood, 0, 0.92, -0.02);

  // Sliding door tracks (kamoi & shikii)
  addBox(group, w, 0.06, 0.1, wood, 0, h - 0.03, d * 0.5 - 0.05);
  addBox(group, w, 0.035, 0.1, wood, 0, 0.018, d * 0.5 - 0.05);

  // Upper shelf: Doraemon's folded futon mattress + white pillow + sleeping Doraemon!
  addBox(group, 1.38, 0.12, 0.62, tex.solid('#e8eef5', 0.88), -0.14, 1.0, -0.04);
  addBox(group, 1.36, 0.04, 0.6, tex.solid('#9ebad9', 0.85), -0.14, 1.07, -0.04); // blanket top
  // Folded quilt stack on right side of upper shelf
  addBox(group, 0.55, 0.24, 0.56, tex.solid('#e0d5c3', 0.88), 0.42, 1.07, -0.06);
  // White pillow on left
  addBox(group, 0.34, 0.09, 0.24, tex.solid('#faf8f2', 0.86), -0.58, 1.11, -0.08, 0, 0.12, 0);

  const doraemon = buildSleepingDoraemon(tex);
  doraemon.position.set(-0.34, 1.04, -0.02);
  group.add(doraemon);

  // Fairy string lights along upper oshiire back wall (REF3 touch!)
  const bulbCols = ['#ff6b6b', '#ffd93d', '#6bcb77', '#4d96ff', '#ff9f43'];
  for (let i = 0; i < 7; i++) {
    const bx = -0.75 + i * 0.25;
    const by = 1.66 - Math.sin((i / 6) * Math.PI) * 0.08;
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.02, 8, 8),
      tex.solid(bulbCols[i % bulbCols.length], 0.3, 0, {
        emissive: bulbCols[i % bulbCols.length],
        emissiveIntensity: 0.9,
      })
    );
    bulb.position.set(bx, by, -d * 0.5 + 0.07);
    group.add(bulb);
  }

  // Lower shelf: 2 pale-blue plastic drawers stacked on left (exact REF4!) + toy boxes on right (REF3)
  const drawerX = -0.45;
  addBox(group, 0.72, 0.72, 0.58, paleBlueEdge, drawerX, 0.4, -0.04);
  for (let i = 0; i < 2; i++) {
    const dy = 0.22 + i * 0.34;
    addBox(group, 0.68, 0.3, 0.04, paleBlue, drawerX, dy, 0.25);
    addBox(group, 0.18, 0.035, 0.03, tex.solid('#5581a6', 0.5), drawerX, dy + 0.08, 0.27);
  }
  // Cardboard toy boxes stacked on right lower side
  addBox(group, 0.44, 0.34, 0.42, tex.solid('#c7a477', 0.85), 0.35, 0.21, -0.08, 0, 0.08, 0);
  addBox(group, 0.36, 0.26, 0.34, tex.solid('#d4b487', 0.85), 0.32, 0.51, -0.1, 0, -0.12, 0);

  // Two Sliding Fusuma Doors (exact REF4 cream-white + orange-pink band + 2 round blue-grey handle plates)
  const fusumaMat = tex.getMaterial('fusumaNobita', 0.92, 1.72);
  const doorGeo = new THREE.BoxGeometry(0.92, 1.72, 0.032);
  const leftDoor = new THREE.Mesh(doorGeo, fusumaMat);
  // Starts slid open behind right door so Doraemon & pale-blue drawers are visible just like REF4!
  leftDoor.position.set(0.36, 0.9, d * 0.5 - 0.068);
  leftDoor.castShadow = true;
  leftDoor.receiveShadow = true;
  group.add(leftDoor);

  const rightDoor = new THREE.Mesh(doorGeo, fusumaMat);
  rightDoor.position.set(0.45, 0.9, d * 0.5 - 0.032);
  rightDoor.castShadow = true;
  rightDoor.receiveShadow = true;
  group.add(rightDoor);

  return { group, leftDoor, rightDoor, doraemon };
}

/**
 * Pendant ceiling lamp with square-ish shade, glowing diffuser, and hanging pull cord (REF4).
 */
export function buildPendantLamp(tex: NobitaTextureLibrary): { group: THREE.Group; diffuserMat: THREE.MeshStandardMaterial } {
  const group = new THREE.Group();
  const frameMat = tex.solid('#8b96a6', 0.45, 0.2);
  const diffuserMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#fff9e6'),
    emissive: new THREE.Color('#ffe8a8'),
    emissiveIntensity: 0.95,
    roughness: 0.35,
  });

  // Ceiling canopy & stem
  addCyl(group, 0.06, 0.06, 0.04, 12, tex.solid('#6e553b', 0.6), 0, -0.02, 0, 0, 0, 0, false);
  addCyl(group, 0.01, 0.01, 0.16, 8, frameMat, 0, -0.1, 0, 0, 0, 0, false);
  // Square-ish shade frame (0.34m) + glowing diffuser
  addBox(group, 0.34, 0.09, 0.34, frameMat, 0, -0.2, 0, 0, 0, 0, false);
  addBox(group, 0.29, 0.065, 0.29, diffuserMat, 0, -0.225, 0, 0, 0, 0, false);
  // Hanging pull cord + white pull bead
  addCyl(group, 0.004, 0.004, 0.48, 6, tex.solid('#dcd8cf', 0.7), 0, -0.49, 0, 0, 0, 0, false);
  const bead = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), tex.solid('#f5f3ec', 0.4));
  bead.position.set(0, -0.73, 0);
  group.add(bead);

  return { group, diffuserMat };
}

/**
 * Quilted floor zabuton cushion (light blue or purple) with tufted center & corner folds.
 */
export function buildZabuton(tex: NobitaTextureLibrary, color: 'blue' | 'purple'): THREE.Group {
  const g = new THREE.Group();
  const mat = tex.getMaterial(color === 'blue' ? 'zabutonBlue' : 'zabutonPurple', 0.6, 0.6);
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.085, 0.58), mat);
  body.position.y = 0.045;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);
  // Plump rounded center cushion dome
  const puff = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 8), mat);
  puff.scale.set(1.0, 0.2, 1.0);
  puff.position.y = 0.055;
  g.add(puff);
  // Center button tuft
  addCyl(g, 0.022, 0.022, 0.015, 8, tex.solid(color === 'blue' ? '#6098ba' : '#65518c', 0.8), 0, 0.115, 0, 0, 0, 0, false);
  return g;
}

/**
 * Open orange-cover manga + floor stack of books beside Nobita's zabuton (REF4).
 */
export function buildOpenMangaAndBookPile(tex: NobitaTextureLibrary): THREE.Group {
  const g = new THREE.Group();
  const pages = tex.solid('#faf6eb', 0.85);
  // Open orange manga lying flat with V-angled covers
  const orange = tex.solid('#e8834a', 0.65);
  addBox(g, 0.14, 0.012, 0.2, orange, -0.072, 0.018, 0, 0, 0, -0.18);
  addBox(g, 0.14, 0.012, 0.2, orange, 0.072, 0.018, 0, 0, 0, 0.18);
  addBox(g, 0.13, 0.014, 0.19, pages, -0.068, 0.026, 0, 0, 0, -0.14);
  addBox(g, 0.13, 0.014, 0.19, pages, 0.068, 0.026, 0, 0, 0, 0.14);

  // Small stack of 3 books right behind the open manga
  addBox(g, 0.22, 0.035, 0.16, tex.solid('#7cb4db', 0.65), 0.22, 0.018, -0.12, 0, 0.15, 0);
  addBox(g, 0.21, 0.032, 0.155, tex.solid('#f0c869', 0.65), 0.21, 0.052, -0.11, 0, -0.08, 0);
  addBox(g, 0.2, 0.03, 0.15, tex.solid('#f0a2b8', 0.65), 0.22, 0.084, -0.12, 0, 0.22, 0);
  return g;
}

/**
 * Curtain rail + tied-back gathered fabric drape (green for Nobita, teal for Mama).
 */
export function buildTiedCurtain(
  tex: NobitaTextureLibrary,
  slot: 'curtainGreen' | 'curtainTeal',
  width: number,
  height: number,
  side: 'left' | 'right'
): THREE.Group {
  const g = new THREE.Group();
  const railMat = tex.solid('#5d6875', 0.35, 0.6);
  const fabric = tex.getMaterial(slot, 0.5, height, { doubleSide: true });
  const tieMat = tex.solid(slot === 'curtainGreen' ? '#4ca370' : '#2b9c82', 0.8);

  // Curtain rail with finials
  addCyl(g, 0.014, 0.014, width + 0.18, 8, railMat, 0, height * 0.5 + 0.06, 0, 0, 0, Math.PI / 2);
  addCyl(g, 0.024, 0.024, 0.03, 8, railMat, -(width * 0.5 + 0.09), height * 0.5 + 0.06, 0, 0, 0, Math.PI / 2);
  addCyl(g, 0.024, 0.024, 0.03, 8, railMat, width * 0.5 + 0.09, height * 0.5 + 0.06, 0, 0, 0, Math.PI / 2);

  // Sculpted tied-back drape (upper wide swag, cinched waist, flared lower skirt)
  const sx = side === 'left' ? -width * 0.38 : width * 0.38;
  const upperH = height * 0.58;
  const lowerH = height * 0.42;
  addCyl(g, 0.14, 0.075, upperH, 10, fabric, sx, height * 0.5 - upperH * 0.5, 0.04);
  addCyl(g, 0.085, 0.085, 0.04, 10, tieMat, sx, -height * 0.08, 0.04);
  addCyl(g, 0.075, 0.15, lowerH, 10, fabric, sx + (side === 'left' ? -0.03 : 0.03), -height * 0.08 - lowerH * 0.5, 0.04);
  return g;
}

// ============================================================================
// 2. TATAMI LIVING ROOM PROPS (REF6)
// ============================================================================

/**
 * Wooden sideboard (1.5x0.4x0.85m, #c98f5a) with 2 frosted glass doors, open bottle shelf
 * with colorful glass bottles, 2 rows of drawers, plus blue 2-drawer box, books, framed photo,
 * and grey-purple vase with yellow flowers on top (exact REF6!).
 */
export function buildLivingSideboard(tex: NobitaTextureLibrary, smallPropsGroup: THREE.Group): THREE.Group {
  const g = new THREE.Group();
  const wood = tex.getMaterial('woodSideboard', 1.5, 0.85);
  const trim = tex.solid('#9e6839', 0.55);
  const frostedGlass = tex.solid('#c8d9e6', 0.25, 0.05, { transparent: true, opacity: 0.72 });
  const pullMat = tex.solid('#5e3d21', 0.5);

  const w = 1.5;
  const d = 0.4;
  const h = 0.85;

  // Main carcass + beveled top overhang + 4 short legs
  addBox(g, w, h - 0.08, d, wood, 0, 0.08 + (h - 0.08) * 0.5, 0);
  addBox(g, w + 0.05, 0.04, d + 0.04, trim, 0, h - 0.02, 0.01);
  for (const lx of [-w * 0.46, w * 0.46]) {
    for (const lz of [-d * 0.4, d * 0.4]) {
      addBox(g, 0.055, 0.08, 0.055, trim, lx, 0.04, lz);
    }
  }

  // Left half: 2 chamfered frosted-glass doors (REF6)
  for (let i = 0; i < 2; i++) {
    const dx = -0.54 + i * 0.36;
    const dy = 0.57;
    addBox(g, 0.34, 0.42, 0.026, trim, dx, dy, d * 0.5 + 0.008);
    addBox(g, 0.26, 0.34, 0.03, frostedGlass, dx, dy, d * 0.5 + 0.012);
    addCyl(g, 0.012, 0.012, 0.024, 8, pullMat, dx + (i === 0 ? 0.13 : -0.13), dy, d * 0.5 + 0.028, Math.PI / 2, 0, 0);
  }

  // Right upper open bottle shelf recess + colorful bottles (blue, amber, green)
  addBox(g, 0.68, 0.4, 0.06, tex.solid('#5c3d22', 0.7), 0.36, 0.57, d * 0.5 - 0.01);
  const bottleSpecs: Array<[number, number, string]> = [
    [0.12, 0.22, '#4a7ec4'],
    [0.24, 0.18, '#c97a38'],
    [0.37, 0.25, '#59966a'],
    [0.49, 0.2, '#b85a4a'],
    [0.6, 0.23, '#638ab8'],
  ];
  for (const [bx, bh, col] of bottleSpecs) {
    const bMat = tex.solid(col, 0.22, 0.1);
    addCyl(g, 0.036, 0.04, bh * 0.68, 10, bMat, bx, 0.37 + bh * 0.34, d * 0.5 - 0.02);
    addCyl(g, 0.014, 0.02, bh * 0.32, 8, bMat, bx, 0.37 + bh * 0.84, d * 0.5 - 0.02);
  }

  // Bottom 2 rows of drawers across full width (REF6)
  for (let row = 0; row < 2; row++) {
    const ry = 0.145 + row * 0.13;
    for (let col = 0; col < 4; col++) {
      const rx = -0.54 + col * 0.36;
      addBox(g, 0.33, 0.11, 0.022, wood, rx, ry, d * 0.5 + 0.008);
      addBox(g, 0.08, 0.018, 0.022, pullMat, rx, ry, d * 0.5 + 0.024);
    }
  }

  // Top decorative props (exact REF6!)
  const topProps = new THREE.Group();
  // Small blue 2-drawer box (far left)
  const blueBox = tex.solid('#88b8d6', 0.52);
  addBox(topProps, 0.26, 0.18, 0.19, blueBox, -0.54, h + 0.09, -0.02);
  addBox(topProps, 0.22, 0.072, 0.015, tex.solid('#6ea0bf', 0.55), -0.54, h + 0.05, 0.078);
  addBox(topProps, 0.22, 0.072, 0.015, tex.solid('#6ea0bf', 0.55), -0.54, h + 0.132, 0.078);
  addCyl(topProps, 0.01, 0.01, 0.018, 8, tex.solid('#eef4f8', 0.4), -0.54, h + 0.05, 0.09, Math.PI / 2, 0, 0);
  addCyl(topProps, 0.01, 0.01, 0.018, 8, tex.solid('#eef4f8', 0.4), -0.54, h + 0.132, 0.09, Math.PI / 2, 0, 0);

  // Upright row of books (purple, green, red — REF6)
  const cols = ['#8c6ba8', '#5fa66e', '#d65a4f', '#6b94c4'];
  for (let i = 0; i < cols.length; i++) {
    const bh = 0.2 + (i % 2) * 0.04;
    addBox(topProps, 0.032, bh, 0.15, tex.solid(cols[i], 0.65), -0.3 + i * 0.036, h + bh * 0.5, -0.03);
  }

  // Small framed photo (center)
  addBox(topProps, 0.18, 0.14, 0.02, tex.solid('#7c8ca1', 0.5), 0.02, h + 0.075, -0.02, -0.15, 0, 0);
  addBox(topProps, 0.13, 0.1, 0.022, tex.solid('#f0ece2', 0.7), 0.02, h + 0.075, -0.018, -0.15, 0, 0);

  // Grey-purple ceramic vase + yellow flowers & green leaves (right-center, REF6!)
  addCyl(topProps, 0.058, 0.042, 0.2, 12, tex.solid('#968b99', 0.36), 0.3, h + 0.1, -0.02);
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    const fx = 0.3 + Math.cos(ang) * 0.075;
    const fz = -0.02 + Math.sin(ang) * 0.075;
    const fy = h + 0.25 + (i % 2) * 0.05;
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 6), tex.solid('#5ea356', 0.72));
    leaf.position.set(fx * 0.98, fy - 0.04, fz);
    topProps.add(leaf);
    const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 6), tex.solid('#f5d24c', 0.6));
    bloom.position.set(fx, fy, fz);
    topProps.add(bloom);
  }
  const topBloom = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 6), tex.solid('#f5d24c', 0.6));
  topBloom.position.set(0.3, h + 0.32, -0.02);
  topProps.add(topBloom);

  smallPropsGroup.add(topProps);
  g.userData.topProps = topProps;
  return g;
}

/**
 * Square wall clock with pink-brown molded frame & blue hands (REF6).
 */
export function buildSquareWallClock(tex: NobitaTextureLibrary): THREE.Group {
  const g = new THREE.Group();
  addBox(g, 0.36, 0.36, 0.045, tex.solid('#c78a82', 0.55), 0, 0, 0);
  addBox(g, 0.3, 0.3, 0.012, tex.getMaterial('clockFace', 0.34, 0.34), 0, 0, 0.024, 0, 0, 0, false);
  return g;
}

/**
 * Hanging tan canvas pocket organizer with 3 pockets & letters (REF6).
 */
export function buildPocketOrganizer(tex: NobitaTextureLibrary): THREE.Group {
  const g = new THREE.Group();
  const canvas = tex.solid('#dfd0ad', 0.88);
  const pocket = tex.solid('#ceb88e', 0.88);
  const wood = tex.solid('#87623e', 0.65);

  addCyl(g, 0.012, 0.012, 0.42, 8, wood, 0, 0.28, 0.01, 0, 0, Math.PI / 2);
  addBox(g, 0.38, 0.52, 0.018, canvas, 0, 0.02, 0);
  // 3 pockets (2 upper small, 1 wide lower) + paper envelopes tucked in
  addBox(g, 0.16, 0.14, 0.026, pocket, -0.09, 0.12, 0.016);
  addBox(g, 0.16, 0.14, 0.026, pocket, 0.09, 0.12, 0.016);
  addBox(g, 0.33, 0.17, 0.028, pocket, 0, -0.1, 0.018);
  addBox(g, 0.11, 0.09, 0.01, tex.solid('#f8f5ec', 0.8), -0.09, 0.19, 0.014, 0, 0, 0.08, false);
  addBox(g, 0.18, 0.09, 0.01, tex.solid('#f7e8ba', 0.8), 0.04, -0.02, 0.016, 0, 0, -0.06, false);
  return g;
}

/**
 * Retro CRT TV on blue low stand (1.2x0.4x0.45m) with sliding doors (REF6).
 */
export function buildCrtTvAndStand(tex: NobitaTextureLibrary): THREE.Group {
  const g = new THREE.Group();
  const standBlue = tex.solid('#7597bd', 0.55);
  const standTrim = tex.solid('#56779c', 0.58);
  const tvBody = tex.solid('#4b5869', 0.42, 0.15);
  const screenMat = tex.solid('#596c7d', 0.15, 0.15, { emissive: '#22303d', emissiveIntensity: 0.45 });

  // Blue low stand (1.2x0.4x0.45)
  addBox(g, 1.2, 0.4, 0.4, standBlue, 0, 0.25, 0);
  addBox(g, 1.24, 0.036, 0.43, standTrim, 0, 0.45, 0);
  for (const lx of [-0.54, 0.54]) {
    for (const lz of [-0.16, 0.16]) {
      addBox(g, 0.05, 0.06, 0.05, standTrim, lx, 0.03, lz);
    }
  }
  // Sliding doors on stand
  addBox(g, 0.55, 0.32, 0.02, standTrim, -0.28, 0.24, 0.205);
  addBox(g, 0.55, 0.32, 0.02, standBlue, 0.28, 0.24, 0.212);
  addCyl(g, 0.014, 0.014, 0.02, 8, tex.solid('#dbe4ee', 0.3, 0.6), -0.08, 0.24, 0.222, Math.PI / 2, 0, 0);
  addCyl(g, 0.014, 0.014, 0.02, 8, tex.solid('#dbe4ee', 0.3, 0.6), 0.08, 0.24, 0.228, Math.PI / 2, 0, 0);

  // CRT Television (rear deep box + front bezel + curved screen + rabbit ears)
  addBox(g, 0.76, 0.58, 0.26, tvBody, 0, 0.77, 0.03);
  addBox(g, 0.56, 0.44, 0.22, tex.solid('#3a4554', 0.5), 0, 0.76, -0.14);
  addBox(g, 0.62, 0.46, 0.025, screenMat, -0.02, 0.78, 0.158);
  // Tuning dials on right
  addCyl(g, 0.02, 0.02, 0.02, 10, tex.solid('#cad3de', 0.3, 0.6), 0.33, 0.88, 0.165, Math.PI / 2, 0, 0);
  addCyl(g, 0.018, 0.018, 0.02, 10, tex.solid('#cad3de', 0.3, 0.6), 0.33, 0.81, 0.165, Math.PI / 2, 0, 0);
  // Rabbit-ear antennas
  const antMat = tex.solid('#c8d0d8', 0.25, 0.8);
  addCyl(g, 0.005, 0.006, 0.36, 6, antMat, -0.1, 1.2, 0, 0, 0, 0.42);
  addCyl(g, 0.005, 0.006, 0.36, 6, antMat, 0.1, 1.2, 0, 0, 0, -0.42);
  return g;
}

/**
 * Low salmon-pink table (1.2x0.8x0.35m) with 2 brown tea glasses on green coasters,
 * plate of snacks, and folded newspaper (REF6!).
 */
export function buildLowTableLiving(tex: NobitaTextureLibrary, smallPropsGroup: THREE.Group): THREE.Group {
  const g = new THREE.Group();
  const topMat = tex.solid('#e49a86', 0.52);
  const legMat = tex.solid('#c47966', 0.58);

  addBox(g, 1.2, 0.045, 0.8, topMat, 0, 0.33, 0);
  addBox(g, 1.1, 0.05, 0.7, legMat, 0, 0.285, 0);
  for (const lx of [-0.52, 0.52]) {
    for (const lz of [-0.32, 0.32]) {
      addBox(g, 0.06, 0.31, 0.06, legMat, lx, 0.155, lz);
    }
  }

  const tableProps = new THREE.Group();
  // Two brown iced-tea glasses on round green coasters
  const coasterMat = tex.solid('#69ad63', 0.8);
  const glassMat = tex.solid('#e8f4fa', 0.15, 0.05, { transparent: true, opacity: 0.52 });
  const teaMat = tex.solid('#8f4c24', 0.2);
  for (const gx of [-0.32, 0.32]) {
    addCyl(tableProps, 0.052, 0.052, 0.008, 12, coasterMat, gx, 0.356, 0.08, 0, 0, 0, false);
    addCyl(tableProps, 0.036, 0.03, 0.1, 12, glassMat, gx, 0.41, 0.08);
    addCyl(tableProps, 0.031, 0.026, 0.07, 10, teaMat, gx, 0.398, 0.08, 0, 0, 0, false);
  }
  // Plate of snacks/food in center
  addCyl(tableProps, 0.14, 0.1, 0.022, 16, tex.solid('#7da672', 0.38), 0, 0.364, 0.04);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    addBox(
      tableProps,
      0.06,
      0.024,
      0.045,
      tex.solid(i % 2 === 0 ? '#c97e42' : '#e6b86a', 0.75),
      Math.cos(a) * 0.048,
      0.384,
      0.04 + Math.sin(a) * 0.04,
      0,
      a,
      0
    );
  }
  // Folded newspaper
  addBox(tableProps, 0.3, 0.012, 0.22, tex.getMaterial('newspaper', 0.3, 0.22), -0.34, 0.358, -0.18, 0, 0.18, 0, false);

  smallPropsGroup.add(tableProps);
  g.userData.tableProps = tableProps;
  return g;
}

// ============================================================================
// 3. MAMA'S ROOM PROPS (REF7)
// ============================================================================

export function buildPinkWardrobe(tex: NobitaTextureLibrary): THREE.Group {
  const g = new THREE.Group();
  const pink = tex.solid('#e49aac', 0.56);
  const pinkDark = tex.solid('#c77b8f', 0.62);
  const knob = tex.solid('#faf0f2', 0.35);

  addBox(g, 0.9, 1.8, 0.45, pink, 0, 0.9, 0);
  addBox(g, 0.94, 0.05, 0.48, pinkDark, 0, 1.8, 0.01);
  addBox(g, 0.9, 0.07, 0.46, pinkDark, 0, 0.035, 0.005);
  // 2 tall recessed doors + tiny round knobs (REF7)
  addBox(g, 0.41, 1.64, 0.022, pink, -0.22, 0.92, 0.23);
  addBox(g, 0.41, 1.64, 0.022, pink, 0.22, 0.92, 0.23);
  addBox(g, 0.012, 1.64, 0.026, pinkDark, 0, 0.92, 0.232);
  const k1 = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), knob);
  k1.position.set(-0.055, 0.96, 0.252);
  g.add(k1);
  const k2 = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), knob);
  k2.position.set(0.055, 0.96, 0.252);
  g.add(k2);
  return g;
}

/**
 * Yellow vanity chest (0.8x0.4x0.8m) with scalloped pastel-pink cloth top, mint table lamp,
 * and ceramic vase with pink flowers (exact REF7!).
 */
export function buildYellowVanityChest(tex: NobitaTextureLibrary, smallPropsGroup: THREE.Group): THREE.Group {
  const g = new THREE.Group();
  const yellow = tex.solid('#e8d98a', 0.6);
  const yellowTrim = tex.solid('#c7b767', 0.65);
  const pinkCloth = tex.solid('#f2c7d4', 0.88);

  addBox(g, 0.8, 0.76, 0.4, yellow, 0, 0.4, 0);
  for (let i = 0; i < 3; i++) {
    const dy = 0.16 + i * 0.22;
    addBox(g, 0.72, 0.18, 0.022, yellowTrim, 0, dy, 0.205);
    addCyl(g, 0.014, 0.014, 0.02, 8, tex.solid('#9c864b', 0.5), -0.18, dy, 0.22, Math.PI / 2, 0, 0);
    addCyl(g, 0.014, 0.014, 0.02, 8, tex.solid('#9c864b', 0.5), 0.18, dy, 0.22, Math.PI / 2, 0, 0);
  }
  // Draped pastel-pink cloth top with overhang apron
  addBox(g, 0.84, 0.025, 0.44, pinkCloth, 0, 0.79, 0);
  addBox(g, 0.84, 0.11, 0.02, pinkCloth, 0, 0.73, 0.215);
  addBox(g, 0.02, 0.11, 0.44, pinkCloth, -0.415, 0.73, 0);
  addBox(g, 0.02, 0.11, 0.44, pinkCloth, 0.415, 0.73, 0);

  const props = new THREE.Group();
  // Mint table lamp (right side)
  const mintBase = tex.solid('#6ec2b0', 0.35);
  const mintShade = tex.solid('#8fe0cc', 0.5, 0, { emissive: '#b5f5e4', emissiveIntensity: 0.45 });
  addCyl(props, 0.045, 0.065, 0.16, 12, mintBase, 0.2, 0.88, 0);
  addCyl(props, 0.065, 0.125, 0.16, 14, mintShade, 0.2, 1.03, 0);

  // Vase with pink flowers (left side)
  addCyl(props, 0.06, 0.05, 0.15, 12, tex.solid('#96b8b2', 0.32), -0.2, 0.875, 0);
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    const fx = -0.2 + Math.cos(ang) * 0.075;
    const fz = Math.sin(ang) * 0.075;
    const fl = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 6), tex.solid(i % 2 === 0 ? '#eb85a4' : '#f4adc2', 0.65));
    fl.position.set(fx, 1.02 + (i % 2) * 0.04, fz);
    props.add(fl);
  }
  const greenLeaf = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), tex.solid('#5fa35c', 0.72));
  greenLeaf.scale.set(1.2, 0.6, 1.2);
  greenLeaf.position.set(-0.2, 0.98, 0);
  props.add(greenLeaf);

  smallPropsGroup.add(props);
  g.userData.vanityProps = props;
  return g;
}

/**
 * Mama's dark red-brown low table (1.1x0.6x0.35m) with detailed hamster cage
 * (blue tray, wire bars, red running wheel, orange water bottle — REF7!).
 */
export function buildMamaTableAndHamsterCage(tex: NobitaTextureLibrary, smallPropsGroup: THREE.Group): THREE.Group {
  const g = new THREE.Group();
  const darkRed = tex.solid('#6b2a2a', 0.44);
  const trim = tex.solid('#521f1f', 0.5);

  addBox(g, 1.1, 0.048, 0.6, darkRed, 0, 0.33, 0);
  addBox(g, 1.0, 0.055, 0.5, trim, 0, 0.285, 0);
  for (const lx of [-0.46, 0.46]) {
    for (const lz of [-0.22, 0.22]) {
      addBox(g, 0.065, 0.31, 0.065, darkRed, lx, 0.155, lz);
    }
  }

  // Detailed Hamster Cage on right half of table (REF7)
  const cage = new THREE.Group();
  cage.position.set(0.24, 0.355, 0);
  // Blue plastic base tray
  addBox(cage, 0.42, 0.075, 0.28, tex.solid('#4b9ad6', 0.4), 0, 0.038, 0);
  // Wire frame corner posts & top rim
  const wireMat = tex.solid('#5e6770', 0.35, 0.7);
  for (const wx of [-0.195, 0.195]) {
    for (const wz of [-0.125, 0.125]) {
      addCyl(cage, 0.005, 0.005, 0.24, 6, wireMat, wx, 0.19, wz, 0, 0, 0, false);
    }
  }
  addBox(cage, 0.4, 0.012, 0.26, wireMat, 0, 0.31, 0, 0, 0, 0, false);
  // Translucent wire bars illusion
  addBox(cage, 0.39, 0.22, 0.25, tex.solid('#d8e4ee', 0.3, 0.2, { transparent: true, opacity: 0.22 }), 0, 0.19, 0, 0, 0, 0, false);
  // Red running wheel inside!
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.015, 8, 16), tex.solid('#e04b3e', 0.42));
  wheel.position.set(-0.06, 0.16, -0.02);
  cage.add(wheel);
  // Orange water bottle on right side
  addCyl(cage, 0.024, 0.024, 0.13, 10, tex.solid('#f08a38', 0.32), 0.15, 0.19, 0.04);
  // Tiny cute golden hamster!
  const ham = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), tex.solid('#d9a468', 0.8));
  ham.scale.set(1.3, 0.85, 0.9);
  ham.position.set(0.05, 0.095, 0.03);
  cage.add(ham);

  smallPropsGroup.add(cage);
  g.userData.cage = cage;
  return g;
}

// ============================================================================
// 4. WESTERN LIVING ROOM PROPS (REF3)
// ============================================================================

export function buildArmchair(tex: NobitaTextureLibrary): THREE.Group {
  const g = new THREE.Group();
  const fabric = tex.solid('#e6b9a0', 0.85);
  const fabricDark = tex.solid('#cf9d82', 0.88);
  const wood = tex.getMaterial('woodDark', 0.6, 0.6);

  // Seat base + plump cushion
  addBox(g, 0.64, 0.12, 0.62, fabric, 0, 0.34, 0);
  addBox(g, 0.66, 0.06, 0.64, wood, 0, 0.25, 0);
  // Sloped upholstered backrest
  addBox(g, 0.64, 0.46, 0.14, fabric, 0, 0.6, -0.25, -0.15, 0, 0);
  addBox(g, 0.6, 0.04, 0.15, fabricDark, 0, 0.82, -0.28, -0.15, 0, 0);
  // Sculpted wooden side legs & armrests
  for (const sx of [-0.35, 0.35]) {
    addBox(g, 0.055, 0.56, 0.06, wood, sx, 0.28, 0.26);
    addBox(g, 0.055, 0.56, 0.06, wood, sx, 0.28, -0.26);
    addBox(g, 0.075, 0.055, 0.64, wood, sx, 0.56, 0);
  }
  return g;
}

export function buildWoodenSofa(tex: NobitaTextureLibrary): THREE.Group {
  const g = new THREE.Group();
  const fabric = tex.solid('#e6b9a0', 0.85);
  const wood = tex.getMaterial('woodDark', 1.4, 0.6);

  addBox(g, 1.48, 0.07, 0.68, wood, 0, 0.24, 0);
  // Two plush seat cushions + two backrest cushions
  addBox(g, 0.68, 0.13, 0.62, fabric, -0.35, 0.34, 0.02);
  addBox(g, 0.68, 0.13, 0.62, fabric, 0.35, 0.34, 0.02);
  addBox(g, 0.68, 0.46, 0.14, fabric, -0.35, 0.6, -0.26, -0.14, 0, 0);
  addBox(g, 0.68, 0.46, 0.14, fabric, 0.35, 0.6, -0.26, -0.14, 0, 0);
  // Wooden arms & legs
  for (const sx of [-0.74, 0.74]) {
    addBox(g, 0.06, 0.58, 0.065, wood, sx, 0.29, 0.28);
    addBox(g, 0.06, 0.58, 0.065, wood, sx, 0.29, -0.28);
    addBox(g, 0.08, 0.058, 0.68, wood, sx, 0.58, 0);
  }
  addBox(g, 1.48, 0.46, 0.04, wood, 0, 0.52, -0.34);
  return g;
}

export function buildCoffeeTable(tex: NobitaTextureLibrary): THREE.Group {
  const g = new THREE.Group();
  const wood = tex.getMaterial('woodSideboard', 1.2, 0.6);
  const dark = tex.solid('#915d31', 0.55);

  addBox(g, 1.2, 0.048, 0.6, wood, 0, 0.38, 0);
  addBox(g, 1.06, 0.028, 0.46, dark, 0, 0.16, 0);
  for (const lx of [-0.54, 0.54]) {
    for (const lz of [-0.24, 0.24]) {
      addBox(g, 0.055, 0.36, 0.055, dark, lx, 0.18, lz);
    }
  }
  return g;
}

export function buildDarkBookshelfWithHiFi(
  tex: NobitaTextureLibrary,
  books: BookInstancer,
  worldOffset: THREE.Vector3,
  smallPropsGroup: THREE.Group,
  facingAxis: 'z' | 'x' = 'z'
): THREE.Group {
  const g = new THREE.Group();
  const wood = tex.getMaterial('woodDark', 1.2, 1.3);
  const w = 1.2;
  const d = 0.35;
  const h = 1.3;

  addBox(g, 0.035, h, d, wood, -w * 0.5 + 0.018, h * 0.5, 0);
  addBox(g, 0.035, h, d, wood, w * 0.5 - 0.018, h * 0.5, 0);
  addBox(g, w, h, 0.02, wood, 0, h * 0.5, -d * 0.5 + 0.01);
  addBox(g, w + 0.04, 0.04, d + 0.02, wood, 0, h - 0.02, 0.005);
  for (const sy of [0.08, 0.48, 0.88]) {
    addBox(g, w - 0.05, 0.03, d - 0.02, wood, 0, sy, 0);
  }

  books.addRow(worldOffset, 0, 0.895, 0.02, w - 0.1, facingAxis, 501, 0.2);
  books.addRow(worldOffset, 0, 0.495, 0.02, w - 0.1, facingAxis, 502, 0.2);
  books.addRow(worldOffset, 0, 0.095, 0.02, w - 0.1, facingAxis, 503, 0.2);

  // Grey Hi-Fi Stereo + speakers on top (REF3!)
  const hifi = new THREE.Group();
  const grey = tex.solid('#8e9aa8', 0.38, 0.35);
  const dark = tex.solid('#3a424d', 0.55);
  addBox(hifi, 0.36, 0.22, 0.24, grey, -0.18, h + 0.11, 0);
  addBox(hifi, 0.3, 0.06, 0.01, dark, -0.18, h + 0.16, 0.122);
  addBox(hifi, 0.16, 0.24, 0.22, grey, -0.46, h + 0.12, 0);
  addBox(hifi, 0.16, 0.24, 0.22, grey, 0.1, h + 0.12, 0);
  addCyl(hifi, 0.05, 0.05, 0.01, 10, dark, -0.46, h + 0.1, 0.112, Math.PI / 2, 0, 0);
  addCyl(hifi, 0.05, 0.05, 0.01, 10, dark, 0.1, h + 0.1, 0.112, Math.PI / 2, 0, 0);
  // Small potted red flowers beside stereo (REF3)
  addCyl(hifi, 0.06, 0.045, 0.11, 10, tex.solid('#b5755c', 0.72), 0.38, h + 0.055, 0);
  const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.1, 1), tex.solid('#58944f', 0.76));
  bush.position.set(0.38, h + 0.16, 0);
  hifi.add(bush);
  smallPropsGroup.add(hifi);
  return g;
}

export function buildDarkSideboardWestern(tex: NobitaTextureLibrary, smallPropsGroup: THREE.Group): THREE.Group {
  const g = new THREE.Group();
  const wood = tex.getMaterial('woodDark', 1.2, 0.8);
  const brass = tex.solid('#d4af4c', 0.25, 0.8);

  addBox(g, 1.2, 0.72, 0.4, wood, 0, 0.44, 0);
  addBox(g, 1.24, 0.04, 0.44, wood, 0, 0.8, 0.01);
  for (const lx of [-0.54, 0.54]) {
    for (const lz of [-0.15, 0.15]) {
      addBox(g, 0.05, 0.08, 0.05, wood, lx, 0.04, lz);
    }
  }
  for (const dx of [-0.28, 0.28]) {
    addBox(g, 0.52, 0.58, 0.022, tex.solid('#5e3823', 0.55), dx, 0.44, 0.205);
    addCyl(g, 0.015, 0.015, 0.02, 8, brass, dx + (dx < 0 ? 0.2 : -0.2), 0.48, 0.222, Math.PI / 2, 0, 0);
  }

  // Blue mantel clock + green-shaded lamp + books on top (REF3!)
  const props = new THREE.Group();
  addBox(props, 0.24, 0.2, 0.1, tex.solid('#4b88c9', 0.38), -0.32, 0.92, 0);
  addCyl(props, 0.068, 0.068, 0.015, 14, tex.getMaterial('clockFace', 0.2, 0.2), -0.32, 0.92, 0.052, Math.PI / 2, 0, 0, false);

  // Green-shaded banker/table lamp
  addCyl(props, 0.055, 0.07, 0.18, 12, brass, 0.04, 0.91, 0);
  addCyl(
    props,
    0.075,
    0.15,
    0.16,
    14,
    tex.solid('#5da678', 0.45, 0, { emissive: '#9be8b4', emissiveIntensity: 0.45 }),
    0.04,
    1.07,
    0
  );

  // Upright books on right
  const bCols = ['#d95a4c', '#e6c25a', '#628bc4', '#8f6aa8'];
  for (let i = 0; i < bCols.length; i++) {
    addBox(props, 0.032, 0.22, 0.16, tex.solid(bCols[i], 0.65), 0.32 + i * 0.038, 0.93, 0);
  }
  smallPropsGroup.add(props);
  return g;
}

export function buildFramedArtwork(
  tex: NobitaTextureLibrary,
  artKey: NobitaTextureKey,
  w: number,
  h: number,
  frameHex = '#855c3c'
): THREE.Group {
  const g = new THREE.Group();
  const frame = tex.solid(frameHex, 0.56);
  addBox(g, w, h, 0.032, frame, 0, 0, 0);
  addBox(g, w - 0.06, h - 0.06, 0.012, tex.getMaterial(artKey, w, h), 0, 0, 0.015, 0, 0, 0, false);
  return g;
}

export function buildLargePottedPlant(tex: NobitaTextureLibrary): THREE.Group {
  const g = new THREE.Group();
  // Tapered grey ceramic pot + soil
  addCyl(g, 0.19, 0.13, 0.32, 14, tex.solid('#9aa0a8', 0.58), 0, 0.16, 0);
  addCyl(g, 0.205, 0.195, 0.04, 14, tex.solid('#858c94', 0.55), 0, 0.31, 0);
  addCyl(g, 0.175, 0.175, 0.02, 12, tex.solid('#57402c', 0.92), 0, 0.305, 0, 0, 0, 0, false);
  // Central stem + layered leafy fronds up to 1.05m tall (REF3)
  addCyl(g, 0.02, 0.028, 0.58, 8, tex.solid('#5e4832', 0.8), 0, 0.56, 0);
  const leafA = tex.solid('#4b9448', 0.72, 0, { doubleSide: true });
  const leafB = tex.solid('#62ab58', 0.72, 0, { doubleSide: true });
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2 + (i % 2) * 0.2;
    const tierY = 0.48 + (i % 3) * 0.18;
    const frond = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), i % 2 === 0 ? leafA : leafB);
    frond.scale.set(1.6, 0.28, 0.72);
    frond.position.set(Math.cos(ang) * 0.18, tierY, Math.sin(ang) * 0.18);
    frond.rotation.set(0.32, -ang, 0.24);
    frond.castShadow = true;
    g.add(frond);
  }
  return g;
}

// ============================================================================
// 5. GENKAN, KITCHEN, DINING, TOILET & BATH PROPS
// ============================================================================

export function buildUmbrellaStand(tex: NobitaTextureLibrary): THREE.Group {
  const g = new THREE.Group();
  // Blue-white glazed ceramic pot (REF3)
  addCyl(g, 0.13, 0.11, 0.44, 14, tex.solid('#e6eef5', 0.28), 0, 0.22, 0);
  addCyl(g, 0.134, 0.134, 0.08, 14, tex.solid('#4e79ab', 0.3), 0, 0.34, 0);
  addCyl(g, 0.125, 0.125, 0.06, 14, tex.solid('#4e79ab', 0.3), 0, 0.12, 0);
  // 3 colorful umbrellas sticking out with curved handles
  const umbCols = ['#4d7cb8', '#d95b52', '#64a870'];
  for (let i = 0; i < 3; i++) {
    const ang = (i / 3) * Math.PI * 2;
    const ux = Math.cos(ang) * 0.04;
    const uz = Math.sin(ang) * 0.04;
    addCyl(g, 0.022, 0.015, 0.62, 8, tex.solid(umbCols[i], 0.65), ux, 0.42, uz, (i - 1) * 0.08, 0, (i - 1) * 0.07);
    const handle = new THREE.Mesh(
      new THREE.TorusGeometry(0.036, 0.008, 6, 10, Math.PI),
      tex.solid('#6e4c2e', 0.5)
    );
    handle.position.set(ux * 1.4, 0.75, uz * 1.4);
    handle.rotation.y = ang;
    g.add(handle);
  }
  return g;
}

export function buildShoeCabinet(tex: NobitaTextureLibrary): THREE.Group {
  const g = new THREE.Group();
  const wood = tex.getMaterial('woodSideboard', 0.95, 0.9);
  const trim = tex.solid('#8f5d32', 0.55);
  addBox(g, 0.95, 0.88, 0.36, wood, 0, 0.44, 0);
  addBox(g, 0.99, 0.04, 0.4, trim, 0, 0.89, 0);
  for (const dx of [-0.22, 0.22]) {
    addBox(g, 0.42, 0.74, 0.02, trim, dx, 0.44, 0.185);
    addCyl(g, 0.014, 0.014, 0.02, 8, tex.solid('#e2c478', 0.3, 0.7), dx + (dx < 0 ? 0.15 : -0.15), 0.52, 0.2, Math.PI / 2, 0, 0);
  }
  return g;
}

export function buildKitchenAndDining(tex: NobitaTextureLibrary): THREE.Group {
  const g = new THREE.Group();
  const counterWood = tex.solid('#e8dec8', 0.55);
  const steel = tex.solid('#cfd6de', 0.22, 0.8);
  const cabinet = tex.solid('#b8d4c8', 0.52);
  const dark = tex.solid('#3a3e44', 0.55);

  // Sink + gas range counter along back wall (local X: 0..2.2, Z: 0..0.6)
  addBox(g, 2.1, 0.82, 0.58, cabinet, 0, 0.41, 0);
  addBox(g, 2.14, 0.04, 0.62, steel, 0, 0.84, 0);
  // Recessed sink basin + arched chrome faucet
  addBox(g, 0.62, 0.04, 0.4, tex.solid('#9ba5b0', 0.25, 0.75), -0.52, 0.85, 0);
  addCyl(g, 0.014, 0.014, 0.22, 8, steel, -0.52, 0.96, -0.22);
  addCyl(g, 0.012, 0.012, 0.16, 8, steel, -0.52, 1.05, -0.15, Math.PI / 2, 0, 0);

  // 2-burner gas range + cooking pot
  addBox(g, 0.64, 0.07, 0.44, tex.solid('#e8ecee', 0.35), 0.52, 0.89, 0);
  addCyl(g, 0.085, 0.085, 0.02, 12, dark, 0.36, 0.935, 0);
  addCyl(g, 0.085, 0.085, 0.02, 12, dark, 0.68, 0.935, 0);
  addCyl(g, 0.095, 0.095, 0.12, 14, tex.solid('#d96852', 0.35), 0.36, 1.0, 0);

  // Retro 2-door refrigerator beside counter
  const fridge = tex.solid('#d8ece2', 0.32, 0.1);
  addBox(g, 0.66, 1.56, 0.62, fridge, -1.46, 0.78, 0.02);
  addBox(g, 0.68, 0.02, 0.64, tex.solid('#9eb3a8', 0.4), -1.46, 1.12, 0.02);
  addBox(g, 0.025, 0.24, 0.03, steel, -1.2, 1.32, 0.34);
  addBox(g, 0.025, 0.32, 0.03, steel, -1.2, 0.88, 0.34);

  // Wooden dining table + 4 chairs in front of counter
  const tblWood = tex.getMaterial('woodSideboard', 1.2, 0.75);
  const tX = -0.25;
  const tZ = 1.48;
  addBox(g, 1.15, 0.045, 0.75, tblWood, tX, 0.72, tZ);
  for (const lx of [-0.5, 0.5]) {
    for (const lz of [-0.3, 0.3]) {
      addBox(g, 0.05, 0.72, 0.05, counterWood, tX + lx, 0.36, tZ + lz);
    }
  }
  const chairPos: Array<[number, number, number]> = [
    [tX - 0.32, tZ - 0.5, 0],
    [tX + 0.32, tZ - 0.5, 0],
    [tX - 0.32, tZ + 0.5, Math.PI],
    [tX + 0.32, tZ + 0.5, Math.PI],
  ];
  for (const [cx, cz, ry] of chairPos) {
    const ch = new THREE.Group();
    ch.position.set(cx, 0, cz);
    ch.rotation.y = ry;
    addBox(ch, 0.38, 0.04, 0.38, tblWood, 0, 0.44, 0);
    for (const lx of [-0.15, 0.15]) {
      for (const lz of [-0.15, 0.15]) {
        addBox(ch, 0.035, 0.44, 0.035, tblWood, lx, 0.22, lz);
      }
    }
    addBox(ch, 0.38, 0.42, 0.035, tblWood, 0, 0.66, -0.17);
    g.add(ch);
  }
  return g;
}

export function buildToiletAndBath(tex: NobitaTextureLibrary): THREE.Group {
  const g = new THREE.Group();
  const porcelain = tex.solid('#f5f7fa', 0.22);
  const tubBlue = tex.solid('#7cb4cc', 0.28);
  const wood = tex.solid('#d9b67e', 0.65);

  // Toilet unit (local x = -0.45, z = 0)
  addBox(g, 0.38, 0.42, 0.18, porcelain, -0.48, 0.62, -0.26);
  addCyl(g, 0.18, 0.14, 0.38, 12, porcelain, -0.48, 0.19, 0);
  addCyl(g, 0.19, 0.19, 0.04, 12, tex.solid('#e4e8ee', 0.3), -0.48, 0.4, 0);

  // Japanese deep soaking bathtub (ofuro) + wooden lid slats (local x = 0.55)
  addBox(g, 1.05, 0.56, 0.72, tubBlue, 0.58, 0.28, -0.05);
  addBox(g, 0.92, 0.48, 0.58, tex.solid('#9ad0e6', 0.18), 0.58, 0.34, -0.05);
  addBox(g, 0.48, 0.03, 0.68, wood, 0.84, 0.58, -0.05);
  // Furo wooden stool & wash basin
  addBox(g, 0.28, 0.22, 0.2, wood, 0.45, 0.11, 0.64);
  addCyl(g, 0.12, 0.09, 0.09, 12, tex.solid('#f5d061', 0.4), 0.82, 0.045, 0.62);
  return g;
}
