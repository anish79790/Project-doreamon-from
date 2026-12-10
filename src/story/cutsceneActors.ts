import * as THREE from 'three';
import type { ActorAnimName } from './cutsceneTypes';
import { applyAnimeCelShadingToSubtree } from '../tsukimidai/shared/animeCelShading';
import { batchStaticSubtree } from '../tsukimidai/shared/staticSceneBatcher';

/**
 * Interface behind which stand-in procedural actors live so GLB + AnimationMixer
 * models can replace them cleanly later without touching cutscene logic.
 */
export interface ICutsceneActor {
  readonly id: string;
  readonly root: THREE.Group;
  setPose(x: number, y: number, z: number, yaw: number): void;
  setVisible(visible: boolean): void;
  setAnimation(anim: ActorAnimName, dt: number, elapsed: number): void;
  dispose(): void;
}

function createAnimeKidFaceTexture(
  eyeHex: string,
  blushHex: string,
  smileStyle: 'gentle' | 'determined'
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#ffe0c4';
  ctx.fillRect(0, 0, 256, 256);

  // Soft anime cheek blush
  ctx.fillStyle = blushHex;
  ctx.globalAlpha = 0.32;
  ctx.beginPath();
  ctx.ellipse(76, 152, 22, 11, 0, 0, Math.PI * 2);
  ctx.ellipse(180, 152, 22, 11, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1.0;

  // Expressive anime eyes
  for (const ex of [92, 164]) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(ex, 122, 18, 22, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = eyeHex;
    ctx.beginPath();
    ctx.ellipse(ex, 124, 12, 16, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#1b1a1f';
    ctx.beginPath();
    ctx.ellipse(ex, 125, 7, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    // Dual eye specular highlights
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - 5, 117, 4.5, 0, Math.PI * 2);
    ctx.arc(ex + 4, 131, 2.4, 0, Math.PI * 2);
    ctx.fill();

    // Upper lash & brow
    ctx.strokeStyle = '#241e1b';
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(ex, 122, 19, Math.PI * 1.12, Math.PI * 1.88);
    ctx.stroke();

    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(ex - 14, 94);
    ctx.quadraticCurveTo(ex, 89, ex + 14, 95);
    ctx.stroke();
  }

  // Nose & mouth
  ctx.strokeStyle = '#c48d6c';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(128, 138);
  ctx.lineTo(126, 146);
  ctx.stroke();

  ctx.strokeStyle = '#8b4e3e';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  if (smileStyle === 'gentle') {
    ctx.arc(128, 160, 12, 0.15 * Math.PI, 0.85 * Math.PI);
  } else {
    ctx.moveTo(118, 168);
    ctx.quadraticCurveTo(128, 165, 138, 168);
  }
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Simple stylised 1.3 m tall anime kid stand-in model (Ren / Haru) for cutscene shots.
 * Supports idle, walk, look, startled, sit, and hand_torch animations.
 */
export class StylisedKidActor implements ICutsceneActor {
  public readonly id: string;
  public readonly root = new THREE.Group();

  private readonly bodyPivot = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly leftArm = new THREE.Group();
  private readonly rightArm = new THREE.Group();
  private readonly leftLeg = new THREE.Group();
  private readonly rightLeg = new THREE.Group();
  private readonly handheldTorch = new THREE.Group();
  private readonly ownedGeos: THREE.BufferGeometry[] = [];
  private readonly ownedMats: THREE.Material[] = [];
  private readonly ownedTex: THREE.Texture[] = [];

  private animPhase = 0;

  constructor(variant: 'player' | 'survivor') {
    this.id = variant;
    this.root.name = `cutscene_actor_${variant}`;

    const isPlayer = variant === 'player';
    const skinMat = this.trackMat(new THREE.MeshToonMaterial({ color: '#ffe0c4' }));
    const hairMat = this.trackMat(
      new THREE.MeshToonMaterial({ color: isPlayer ? '#28252b' : '#4a3529' })
    );
    const jacketMat = this.trackMat(
      new THREE.MeshToonMaterial({ color: isPlayer ? '#4c7cb8' : '#5f8769' })
    );
    const innerMat = this.trackMat(
      new THREE.MeshToonMaterial({ color: isPlayer ? '#f6efe0' : '#ebd9b5' })
    );
    const shortsMat = this.trackMat(
      new THREE.MeshToonMaterial({ color: isPlayer ? '#334155' : '#4a3f37' })
    );
    const scarfMat = this.trackMat(
      new THREE.MeshToonMaterial({ color: isPlayer ? '#e06b50' : '#c96f48' })
    );
    const shoeMat = this.trackMat(
      new THREE.MeshToonMaterial({ color: isPlayer ? '#d85848' : '#5c4636' })
    );
    const faceTex = createAnimeKidFaceTexture(
      isPlayer ? '#36588a' : '#4b6e52',
      '#f29188',
      isPlayer ? 'determined' : 'gentle'
    );
    if (faceTex) this.ownedTex.push(faceTex);
    const faceMat = this.trackMat(
      new THREE.MeshToonMaterial({ color: '#ffffff', map: faceTex ?? undefined })
    );

    this.root.add(this.bodyPivot);

    // Legs (total kid height = 1.30 m: shoes/legs 0..0.52, torso 0.52..0.96, head 0.96..1.30)
    const legGeo = this.trackGeo(new THREE.CapsuleGeometry(0.055, 0.34, 6, 10));
    const shoeGeo = this.trackGeo(new THREE.BoxGeometry(0.11, 0.08, 0.19));
    for (const [grp, sx] of [
      [this.leftLeg, -0.095],
      [this.rightLeg, 0.095],
    ] as Array<[THREE.Group, number]>) {
      grp.position.set(sx, 0.52, 0);
      const legM = new THREE.Mesh(legGeo, shortsMat);
      legM.position.set(0, -0.22, 0);
      legM.castShadow = true;
      grp.add(legM);
      const shoeM = new THREE.Mesh(shoeGeo, shoeMat);
      shoeM.position.set(0, -0.46, 0.03);
      shoeM.castShadow = true;
      grp.add(shoeM);
      this.bodyPivot.add(grp);
    }

    // Torso (tapered jacket + collar + backpack/scarf detail)
    const torsoGeo = this.trackGeo(new THREE.CylinderGeometry(0.145, 0.175, 0.44, 12));
    const torso = new THREE.Mesh(torsoGeo, jacketMat);
    torso.position.set(0, 0.74, 0);
    torso.castShadow = true;
    this.bodyPivot.add(torso);

    const collarGeo = this.trackGeo(new THREE.CylinderGeometry(0.095, 0.12, 0.07, 10));
    const collar = new THREE.Mesh(collarGeo, isPlayer ? innerMat : scarfMat);
    collar.position.set(0, 0.96, 0);
    this.bodyPivot.add(collar);

    // Small shoulder satchel for Ren or draped scarf tail for Haru
    const bagGeo = this.trackGeo(new THREE.BoxGeometry(0.16, 0.18, 0.09));
    const bag = new THREE.Mesh(bagGeo, isPlayer ? scarfMat : innerMat);
    bag.position.set(0, 0.76, -0.17);
    this.bodyPivot.add(bag);

    // Arms
    const armGeo = this.trackGeo(new THREE.CapsuleGeometry(0.044, 0.30, 6, 10));
    const handGeo = this.trackGeo(new THREE.SphereGeometry(0.048, 8, 8));
    for (const [grp, sx] of [
      [this.leftArm, -0.195],
      [this.rightArm, 0.195],
    ] as Array<[THREE.Group, number]>) {
      grp.position.set(sx, 0.91, 0);
      const armM = new THREE.Mesh(armGeo, jacketMat);
      armM.position.set(0, -0.18, 0);
      armM.castShadow = true;
      grp.add(armM);
      const handM = new THREE.Mesh(handGeo, skinMat);
      handM.position.set(0, -0.37, 0);
      grp.add(handM);
      this.bodyPivot.add(grp);
    }

    // Torch prop attached to right hand (visible during hand_torch beat in C2)
    const torchBody = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.022, 0.018, 0.18, 10)),
      this.trackMat(new THREE.MeshStandardMaterial({ color: '#d95442', roughness: 0.45 }))
    );
    torchBody.rotation.x = Math.PI / 2;
    const torchLens = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.028, 0.024, 0.03, 10)),
      this.trackMat(
        new THREE.MeshStandardMaterial({
          color: '#fff6d0',
          emissive: '#ffdf8c',
          emissiveIntensity: 1.4,
        })
      )
    );
    torchLens.rotation.x = Math.PI / 2;
    torchLens.position.set(0, 0, 0.10);
    this.handheldTorch.add(torchBody, torchLens);
    this.handheldTorch.position.set(0, -0.37, 0.06);
    this.handheldTorch.visible = false;
    this.rightArm.add(this.handheldTorch);

    // Head (0.98..1.30 m)
    this.headGroup.position.set(0, 1.13, 0);
    const headMesh = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.165, 16, 14)), skinMat);
    headMesh.castShadow = true;
    this.headGroup.add(headMesh);

    // Front curved face decal plane so anime eyes read clearly from any angle
    const facePlane = new THREE.Mesh(
      this.trackGeo(new THREE.CircleGeometry(0.142, 18)),
      faceMat
    );
    facePlane.position.set(0, -0.01, 0.148);
    this.headGroup.add(facePlane);

    // Layered anime hair cap + bangs
    const hairCap = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.175, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.62)),
      hairMat
    );
    hairCap.position.set(0, 0.015, -0.015);
    this.headGroup.add(hairCap);

    const hairBack = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.17, 12, 10)),
      hairMat
    );
    hairBack.scale.set(1.0, 1.05, 0.8);
    hairBack.position.set(0, -0.02, -0.06);
    this.headGroup.add(hairBack);

    for (let i = -2; i <= 2; i++) {
      const bang = new THREE.Mesh(
        this.trackGeo(new THREE.ConeGeometry(0.036, 0.11, 6)),
        hairMat
      );
      bang.position.set(i * 0.048, 0.085, 0.138 - Math.abs(i) * 0.018);
      bang.rotation.x = Math.PI + 0.18;
      bang.rotation.z = i * 0.12;
      this.headGroup.add(bang);
    }

    this.bodyPivot.add(this.headGroup);
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.ownedGeos.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.ownedMats.push(m);
    return m;
  }

  public setPose(x: number, y: number, z: number, yaw: number): void {
    this.root.position.set(x, y, z);
    this.root.rotation.y = yaw;
  }

  public setVisible(visible: boolean): void {
    this.root.visible = visible;
  }

  public setAnimation(anim: ActorAnimName, dt: number, elapsed: number): void {
    this.animPhase += dt;
    this.handheldTorch.visible = anim === 'hand_torch';

    // Reset baseline
    this.bodyPivot.position.y = 0;
    this.bodyPivot.rotation.set(0, 0, 0);
    this.headGroup.rotation.set(0, 0, 0);
    this.leftArm.rotation.set(0, 0, 0.08);
    this.rightArm.rotation.set(0, 0, -0.08);
    this.leftLeg.rotation.set(0, 0, 0);
    this.rightLeg.rotation.set(0, 0, 0);

    switch (anim) {
      case 'idle': {
        const breath = Math.sin(elapsed * 2.1);
        this.bodyPivot.position.y = breath * 0.012;
        this.headGroup.rotation.y = Math.sin(elapsed * 0.75) * 0.12;
        break;
      }
      case 'walk': {
        const swing = Math.sin(elapsed * 6.8);
        this.bodyPivot.position.y = Math.abs(swing) * 0.032;
        this.leftLeg.rotation.x = swing * 0.55;
        this.rightLeg.rotation.x = -swing * 0.55;
        this.leftArm.rotation.x = -swing * 0.42;
        this.rightArm.rotation.x = swing * 0.42;
        this.headGroup.rotation.y = Math.sin(elapsed * 1.4) * 0.08;
        break;
      }
      case 'look': {
        this.bodyPivot.position.y = Math.sin(elapsed * 2.0) * 0.01;
        this.headGroup.rotation.y = Math.sin(elapsed * 1.35) * 0.42;
        this.headGroup.rotation.x = -0.14 + Math.sin(elapsed * 0.9) * 0.06;
        break;
      }
      case 'sit': {
        this.bodyPivot.position.y = -0.24;
        this.leftLeg.rotation.x = -1.15;
        this.rightLeg.rotation.x = -1.05;
        this.leftArm.rotation.x = -0.45;
        this.rightArm.rotation.x = -0.35;
        this.headGroup.rotation.x = 0.08;
        break;
      }
      case 'startled': {
        const jolt = Math.sin(elapsed * 9.0) * 0.04;
        this.bodyPivot.position.y = 0.04 + Math.abs(jolt);
        this.bodyPivot.rotation.x = -0.1;
        this.leftArm.rotation.x = -0.68;
        this.leftArm.rotation.z = 0.38;
        this.rightArm.rotation.x = -0.72;
        this.rightArm.rotation.z = -0.38;
        this.headGroup.rotation.y = Math.sin(elapsed * 4.5) * 0.12;
        break;
      }
      case 'hand_torch': {
        this.bodyPivot.position.y = Math.sin(elapsed * 2.0) * 0.01;
        this.rightArm.rotation.x = -1.25;
        this.rightArm.rotation.z = -0.08;
        this.leftArm.rotation.x = -0.25;
        this.headGroup.rotation.x = 0.05;
        break;
      }
    }
  }

  public dispose(): void {
    this.root.parent?.remove(this.root);
    for (const g of this.ownedGeos) g.dispose();
    for (const m of this.ownedMats) m.dispose();
    for (const t of this.ownedTex) t.dispose();
  }
}

/**
 * Lightweight 3D commuter train car for C1 Train Arrival (approaches platform, opens doors,
 * departs with glowing red tail lights into the golden dusk).
 */
export class CutsceneTrainActor implements ICutsceneActor {
  public readonly id = 'train';
  public readonly root = new THREE.Group();
  private readonly doorLeft: THREE.Group;
  private readonly doorRight: THREE.Group;
  private readonly swayStraps: Array<{ pivot: THREE.Group; phase: number }> = [];
  private readonly tailLightMat: THREE.MeshStandardMaterial;
  private readonly ownedGeos: THREE.BufferGeometry[] = [];
  private readonly ownedMats: THREE.Material[] = [];
  private readonly ownedTex: THREE.Texture[] = [];
  private doorOpen01 = 0;
  private swayClock = 0;

  constructor() {
    this.root.name = 'cutscene_train_car';

    // Procedural HD textures for commuter carriage interior & signage
    const floorTex = this.createFloorTex();
    const seatTex = this.createMoquetteSeatTex();
    const adTexA = this.createHangingAdTex('TSUKIMIDAI SUMMER', '月見台 納涼祭', '#2d5c8f', '#f7e5b6');
    const adTexB = this.createHangingAdTex('VALLEY EXPRESS', '夕暮れ各駅停車', '#8c3f36', '#faf1dc');
    const routeMapTex = this.createRouteMapTex();
    const ledSignTex = this.createDoorLedTex();

    // HD Semi-Realistic Anime PBR-Cel Materials
    const extCreamMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#ece7da', roughness: 0.44, metalness: 0.08 }));
    const extBlueStripeMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#396b9e', roughness: 0.42, metalness: 0.12 }));
    const extGoldTrimMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#e4b846', roughness: 0.36, metalness: 0.25 }));
    const roofMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#78828c', roughness: 0.65, metalness: 0.2 }));
    const underbodyMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#2b3036', roughness: 0.78, metalness: 0.35 }));
    const steelMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#bcc6d0', roughness: 0.24, metalness: 0.78 }));
    const chromeMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#e2e8ee', roughness: 0.16, metalness: 0.88 }));
    const rubberMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#24272b', roughness: 0.88 }));

    const intWallMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#f3ede0', emissive: '#ffe6bd', emissiveIntensity: 0.28, roughness: 0.68 }));
    const intLowerPanelMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#e4dccb', emissive: '#ffdfb0', emissiveIntensity: 0.24, roughness: 0.72 }));
    const intCeilingMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#faf6ec', emissive: '#ffedd0', emissiveIntensity: 0.34, roughness: 0.62 }));
    const floorMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: floorTex ? '#ffffff' : '#9aa0a6',
        map: floorTex ?? undefined,
        emissive: '#ffdfb0',
        emissiveIntensity: 0.16,
        roughness: 0.74,
      })
    );
    const yellowStripMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#f2c63b', emissive: '#e5b832', emissiveIntensity: 0.18, roughness: 0.56 }));
    const seatMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: seatTex ? '#ffffff' : '#4a7a5c',
        map: seatTex ?? undefined,
        emissive: '#4d6b52',
        emissiveIntensity: 0.22,
        roughness: 0.86,
      })
    );
    const seatBaseMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#8e969e', roughness: 0.46, metalness: 0.45 }));
    const woodArmMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#7d5534', roughness: 0.52 }));
    const blindMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#dfd3bc', roughness: 0.82 }));
    const strapBandMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#3b3c40', roughness: 0.82 }));
    const strapRingMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#f4f2ea', roughness: 0.34 }));
    const glassMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: '#d8eef8',
        transparent: true,
        opacity: 0.22,
        roughness: 0.08,
        metalness: 0.05,
        depthWrite: false,
      })
    );
    const doorGlassMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: '#cce4f2',
        transparent: true,
        opacity: 0.28,
        roughness: 0.1,
        depthWrite: false,
      })
    );
    const fluorMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#fffbf0',
        emissive: '#ffefc8',
        emissiveIntensity: 1.45,
        roughness: 0.2,
      })
    );
    const headlightMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#fff6d8',
        emissive: '#ffdf96',
        emissiveIntensity: 2.0,
      })
    );
    this.tailLightMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#ff4444',
        emissive: '#ff2222',
        emissiveIntensity: 2.2,
      })
    );

    const addPart = (
      parent: THREE.Object3D,
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      x: number,
      y: number,
      z: number,
      castShadow = false
    ): THREE.Mesh => {
      const m = new THREE.Mesh(this.trackGeo(geo), mat);
      m.position.set(x, y, z);
      m.castShadow = castShadow;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };

    const carLen = 22.0;
    const halfW = 1.33; // Outer wall X = +-1.33, inner wall X = +-1.25
    const floorY = 0.76;
    const ceilY = 3.16;

    // 1. Underframe, bogies & steel wheels (y: 0.0 .. 0.74)
    addPart(this.root, new THREE.BoxGeometry(2.58, 0.24, carLen), underbodyMat, 0, 0.62, 0, true);
    for (const bz of [-7.2, 7.2]) {
      addPart(this.root, new THREE.BoxGeometry(2.1, 0.32, 2.6), underbodyMat, 0, 0.34, bz);
      for (const wz of [-0.88, 0.88]) {
        const axle = addPart(this.root, new THREE.CylinderGeometry(0.06, 0.06, 1.85, 8), underbodyMat, 0, 0.32, bz + wz);
        axle.rotation.z = Math.PI / 2;
        for (const wx of [-0.82, 0.82]) {
          const wheel = addPart(this.root, new THREE.CylinderGeometry(0.32, 0.32, 0.11, 14), steelMat, wx, 0.32, bz + wz);
          wheel.rotation.z = Math.PI / 2;
        }
      }
    }

    // 2. Interior Floor + Yellow Safety Door Thresholds
    addPart(this.root, new THREE.BoxGeometry(2.56, 0.05, carLen - 0.16), floorMat, 0, floorY - 0.025, 0);
    for (const dz of [-7.2, 0, 7.2]) {
      for (const sx of [-1.14, 1.14]) {
        addPart(this.root, new THREE.BoxGeometry(0.24, 0.008, 1.46), yellowStripMat, sx, floorY + 0.004, dz);
      }
    }

    // 3. Curved Ceiling, Recessed Fluorescent Light Strips & Roof AC Pods
    addPart(this.root, new THREE.BoxGeometry(2.68, 0.18, carLen), roofMat, 0, ceilY + 0.14, 0, true);
    addPart(this.root, new THREE.BoxGeometry(1.72, 0.04, carLen - 0.24), intCeilingMat, 0, ceilY, 0);
    // Angled interior ceiling coves along both sides
    for (const side of [-1, 1]) {
      const cove = addPart(this.root, new THREE.BoxGeometry(0.58, 0.04, carLen - 0.24), intCeilingMat, side * 1.04, ceilY - 0.14, 0);
      cove.rotation.z = side * 0.48;
      // Roof HVAC pods outside
      for (const az of [-6.0, 0, 6.0]) {
        addPart(this.root, new THREE.BoxGeometry(1.48, 0.26, 2.65), roofMat, 0, ceilY + 0.34, az, true);
      }
      // Fluorescent interior ceiling light tubes (2 rows)
      for (const lz of [-8.8, -5.4, -2.0, 2.0, 5.4, 8.8]) {
        addPart(this.root, new THREE.BoxGeometry(0.14, 0.04, 1.38), fluorMat, side * 0.44, ceilY - 0.025, lz);
      }
    }
    // Central ceiling AC diffuser duct
    addPart(this.root, new THREE.BoxGeometry(0.36, 0.05, carLen - 1.2), seatBaseMat, 0, ceilY - 0.025, 0);

    // 4. Hollow Layered Side Walls with REAL Open Panoramic Windows (both -X and +X)
    // Door openings are centered at z = -7.2, 0.0, +7.2 (each width 1.44m -> half = 0.72m)
    const wallSegments: Array<[number, number, boolean]> = [
      [-10.9, -7.92, true],  // North end window bay
      [-6.48, -0.72, true],  // Mid-North 2-window bay (Shot 1 camera looks out here!)
      [0.72, 6.48, true],    // Mid-South 2-window bay
      [7.92, 10.9, true],    // South end window bay
    ];

    const buildWindowBay = (side: -1 | 1, zStart: number, zEnd: number) => {
      const len = zEnd - zStart;
      const zMid = (zStart + zEnd) * 0.5;
      const xOut = side * (halfW - 0.025);
      const xIn = side * (halfW - 0.075);

      // Lower solid body wall below windows (y: floorY .. 1.54)
      addPart(this.root, new THREE.BoxGeometry(0.06, 0.80, len), extCreamMat, xOut, floorY + 0.40, zMid, true);
      addPart(this.root, new THREE.BoxGeometry(0.04, 0.78, len), intLowerPanelMat, xIn, floorY + 0.39, zMid);
      // Exterior blue + gold commuter livery stripes
      addPart(this.root, new THREE.BoxGeometry(0.02, 0.34, len + 0.02), extBlueStripeMat, side * (halfW + 0.01), 1.18, zMid);
      addPart(this.root, new THREE.BoxGeometry(0.02, 0.07, len + 0.02), extGoldTrimMat, side * (halfW + 0.015), 1.41, zMid);
      // Brushed aluminum interior window sill
      addPart(this.root, new THREE.BoxGeometry(0.11, 0.035, len), steelMat, side * (halfW - 0.055), 1.55, zMid);

      // Upper wall header above windows (y: 2.66 .. ceilY)
      const headH = ceilY - 2.66;
      addPart(this.root, new THREE.BoxGeometry(0.06, headH, len), extCreamMat, xOut, 2.66 + headH * 0.5, zMid, true);
      addPart(this.root, new THREE.BoxGeometry(0.04, headH, len), intWallMat, xIn, 2.66 + headH * 0.5, zMid);
      addPart(this.root, new THREE.BoxGeometry(0.02, 0.14, len + 0.02), extBlueStripeMat, side * (halfW + 0.01), 2.84, zMid);

      // End corner pillars framing the window bay + center mullion for wide 5.76m bays
      const pillarZs = len > 4.0 ? [zStart + 0.12, zMid, zEnd - 0.12] : [zStart + 0.12, zEnd - 0.12];
      for (const pz of pillarZs) {
        addPart(this.root, new THREE.BoxGeometry(0.09, 1.14, 0.24), extCreamMat, side * (halfW - 0.04), 2.10, pz);
        addPart(this.root, new THREE.BoxGeometry(0.05, 1.14, 0.20), intWallMat, xIn, 2.10, pz);
      }

      // Real recessed transparent glass panes + slim aluminum transom bar + rolled sun blind
      const panes: Array<[number, number]> = len > 4.0
        ? [[zStart + 0.24, zMid - 0.12], [zMid + 0.12, zEnd - 0.24]]
        : [[zStart + 0.24, zEnd - 0.24]];

      for (let i = 0; i < panes.length; i++) {
        const [p0, p1] = panes[i];
        const pw = p1 - p0;
        const pMid = (p0 + p1) * 0.5;
        addPart(this.root, new THREE.BoxGeometry(0.016, 1.08, pw), glassMat, side * (halfW - 0.045), 2.10, pMid);
        // Horizontal brushed-aluminum sash bar
        addPart(this.root, new THREE.BoxGeometry(0.032, 0.032, pw), steelMat, side * (halfW - 0.045), 2.34, pMid);
        // Partially pulled sun-blind at top of window
        const blindDrop = i % 2 === 0 ? 0.18 : 0.09;
        addPart(this.root, new THREE.BoxGeometry(0.016, blindDrop, pw - 0.06), blindMat, side * (halfW - 0.08), 2.64 - blindDrop * 0.5, pMid);
        addPart(this.root, new THREE.BoxGeometry(0.028, 0.025, pw - 0.04), steelMat, side * (halfW - 0.08), 2.64 - blindDrop, pMid);
      }
    };

    for (const side of [-1, 1] as Array<-1 | 1>) {
      for (const [z0, z1] of wallSegments) {
        buildWindowBay(side, z0, z1);
      }
      // Door bay upper headers above doorways (y: 2.74 .. ceilY)
      for (const dz of [-7.2, 0, 7.2]) {
        const headerH = ceilY - 2.74;
        addPart(this.root, new THREE.BoxGeometry(0.08, headerH, 1.44), extCreamMat, side * (halfW - 0.03), 2.74 + headerH * 0.5, dz);
        addPart(this.root, new THREE.BoxGeometry(0.04, headerH, 1.44), intWallMat, side * (halfW - 0.075), 2.74 + headerH * 0.5, dz);
        // Illuminated route map / station display above each doorway inside!
        if (routeMapTex) {
          const mapPlane = new THREE.Mesh(
            this.trackGeo(new THREE.PlaneGeometry(1.16, 0.24)),
            this.trackMat(new THREE.MeshStandardMaterial({ map: routeMapTex, roughness: 0.42 }))
          );
          mapPlane.position.set(side * (halfW - 0.105), 2.94, dz);
          mapPlane.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
          this.root.add(mapPlane);
        }
      }
    }

    // Glowing LED destination header specifically above the center +X platform doors (`月見台 TSUKIMIDAI`)
    if (ledSignTex) {
      const ledPanel = new THREE.Mesh(
        this.trackGeo(new THREE.PlaneGeometry(1.12, 0.16)),
        this.trackMat(
          new THREE.MeshStandardMaterial({
            map: ledSignTex,
            emissive: '#ffcf72',
            emissiveMap: ledSignTex,
            emissiveIntensity: 0.9,
            roughness: 0.2,
          })
        )
      );
      ledPanel.position.set(halfW - 0.106, 2.78, 0);
      ledPanel.rotation.y = -Math.PI / 2;
      this.root.add(ledPanel);
    }

    // 5. Detailed Glazed Sliding Stainless Double Doors
    const buildDoorLeaf = (side: -1 | 1): THREE.Group => {
      const leaf = new THREE.Group();
      const w = 0.71;
      const h = 1.98;
      // Lower stainless door body
      addPart(leaf, new THREE.BoxGeometry(0.055, 0.96, w), steelMat, 0, 0.48, 0);
      // Upper stainless frame around recessed transparent door window
      addPart(leaf, new THREE.BoxGeometry(0.055, 0.22, w), steelMat, 0, h - 0.11, 0);
      addPart(leaf, new THREE.BoxGeometry(0.055, 0.80, 0.11), steelMat, 0, 1.36, -w * 0.5 + 0.055);
      addPart(leaf, new THREE.BoxGeometry(0.055, 0.80, 0.11), steelMat, 0, 1.36, w * 0.5 - 0.055);
      // Black rubber window gasket + transparent glass pane
      addPart(leaf, new THREE.BoxGeometry(0.062, 0.82, 0.03), rubberMat, 0, 1.36, -w * 0.5 + 0.11);
      addPart(leaf, new THREE.BoxGeometry(0.062, 0.82, 0.03), rubberMat, 0, 1.36, w * 0.5 - 0.11);
      addPart(leaf, new THREE.BoxGeometry(0.018, 0.78, w - 0.22), doorGlassMat, 0, 1.36, 0);
      // Yellow safety edge stripe on interior face
      addPart(leaf, new THREE.BoxGeometry(0.012, h - 0.08, 0.045), yellowStripMat, -side * 0.03, h * 0.5, 0);
      return leaf;
    };

    // Animated center +X platform doors (z = 0, slide open smoothly in setAnimation!)
    this.doorLeft = buildDoorLeaf(1);
    this.doorLeft.position.set(halfW - 0.04, floorY, -0.36);
    this.doorRight = buildDoorLeaf(1);
    this.doorRight.position.set(halfW - 0.04, floorY, 0.36);
    this.root.add(this.doorLeft, this.doorRight);

    // Closed matching stainless glazed doors on remaining 5 doorway bays
    for (const [side, dz] of [
      [-1, -7.2],
      [-1, 0],
      [-1, 7.2],
      [1, -7.2],
      [1, 7.2],
    ] as Array<[-1 | 1, number]>) {
      for (const zSign of [-1, 1]) {
        const staticLeaf = buildDoorLeaf(side);
        staticLeaf.position.set(side * (halfW - 0.04), floorY, dz + zSign * 0.36);
        this.root.add(staticLeaf);
      }
    }

    // 6. Plush Moss-Green Long Bench Seats + End Partitions + Vertical Stanchions
    const seatBays: Array<[number, number]> = [
      [-10.4, -8.1],
      [-6.25, -0.95],
      [0.95, 6.25],
      [8.1, 10.4],
    ];
    for (const side of [-1, 1] as Array<-1 | 1>) {
      for (const [sz0, sz1] of seatBays) {
        const sLen = sz1 - sz0;
        const sMid = (sz0 + sz1) * 0.5;
        // Metal heater pedestal base
        addPart(this.root, new THREE.BoxGeometry(0.42, 0.32, sLen - 0.06), seatBaseMat, side * 1.02, floorY + 0.16, sMid);
        // Sculpted moss-green moquette seat cushion
        addPart(this.root, new THREE.BoxGeometry(0.48, 0.11, sLen), seatMat, side * 0.99, floorY + 0.375, sMid);
        // Angled plush backrest cushion
        const back = addPart(this.root, new THREE.BoxGeometry(0.11, 0.44, sLen), seatMat, side * 1.18, floorY + 0.62, sMid);
        back.rotation.z = side * 0.14;
        // End divider panels + wooden armrest caps + chrome stanchion poles flanking each doorway!
        for (const ez of [sz0, sz1]) {
          addPart(this.root, new THREE.BoxGeometry(0.50, 0.72, 0.04), intLowerPanelMat, side * 0.99, floorY + 0.42, ez);
          addPart(this.root, new THREE.BoxGeometry(0.52, 0.045, 0.065), woodArmMat, side * 0.99, floorY + 0.79, ez);
          // Full-height chrome vertical stanchion pole
          addPart(this.root, new THREE.CylinderGeometry(0.018, 0.018, ceilY - floorY - 0.08, 10), chromeMat, side * 0.74, (floorY + ceilY) * 0.5, ez);
        }
      }

      // Overhead Chrome Luggage Racks (above windows at y = 2.48)
      for (const [rz0, rz1] of [[-6.3, -0.9], [0.9, 6.3]]) {
        const rLen = rz1 - rz0;
        const rMid = (rz0 + rz1) * 0.5;
        for (const rx of [0.84, 0.96, 1.08, 1.18]) {
          const bar = addPart(this.root, new THREE.CylinderGeometry(0.008, 0.008, rLen, 6), chromeMat, side * rx, 2.50, rMid);
          bar.rotation.x = Math.PI / 2;
        }
        for (const bz of [rz0 + 0.15, rMid, rz1 - 0.15]) {
          addPart(this.root, new THREE.BoxGeometry(0.42, 0.025, 0.03), chromeMat, side * 1.03, 2.49, bz);
        }
      }

      // Overhead Grab Rails + Gently Swaying Tsurikawa Commuter Straps!
      const rail = addPart(this.root, new THREE.CylinderGeometry(0.015, 0.015, carLen - 1.4, 8), chromeMat, side * 0.64, 2.58, 0);
      rail.rotation.x = Math.PI / 2;

      for (let sz = -9.6; sz <= 9.6; sz += 1.6) {
        const pivot = new THREE.Group();
        pivot.position.set(side * 0.64, 2.58, sz);
        // Vertical nylon strap
        addPart(pivot, new THREE.BoxGeometry(0.012, 0.24, 0.028), strapBandMat, 0, -0.12, 0);
        // Circular white plastic commuter grip ring
        const ring = addPart(pivot, new THREE.TorusGeometry(0.056, 0.011, 8, 16), strapRingMat, 0, -0.29, 0);
        ring.rotation.y = Math.PI / 2;
        this.root.add(pivot);
        this.swayStraps.push({ pivot, phase: sz * 0.45 + side * 0.7 });
      }
    }

    // 7. Hanging Vintage Nakazuri Ceiling Ad Posters along Center Aisle
    for (let i = 0; i < 4; i++) {
      const az = -7.8 + i * 5.2;
      const adTex = i % 2 === 0 ? adTexA : adTexB;
      const adMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: adTex ? '#ffffff' : '#faf0d8',
          map: adTex ?? undefined,
          roughness: 0.65,
          side: THREE.DoubleSide,
        })
      );
      addPart(this.root, new THREE.BoxGeometry(0.84, 0.022, 0.022), chromeMat, 0, ceilY - 0.06, az);
      addPart(this.root, new THREE.PlaneGeometry(0.76, 0.34), adMat, 0, ceilY - 0.25, az);
    }

    // 8. Front (-Z) & Rear (+Z) Cabin Bulkheads, Gangway Glass Doors, Headlights & Tail Lights
    for (const zSign of [-1, 1] as Array<-1 | 1>) {
      const ez = zSign * (carLen * 0.5 - 0.06);
      // Left & right bulkhead panels flanking central gangway door
      for (const sx of [-0.88, 0.88]) {
        addPart(this.root, new THREE.BoxGeometry(0.84, ceilY - floorY, 0.12), extCreamMat, sx, (floorY + ceilY) * 0.5, ez, true);
        addPart(this.root, new THREE.BoxGeometry(0.80, ceilY - floorY - 0.06, 0.03), intWallMat, sx, (floorY + ceilY) * 0.5, ez - zSign * 0.07);
      }
      // Header above gangway door + lower sill + glazed gangway door
      addPart(this.root, new THREE.BoxGeometry(0.92, 0.46, 0.12), extCreamMat, 0, ceilY - 0.23, ez);
      addPart(this.root, new THREE.BoxGeometry(0.84, 0.96, 0.08), steelMat, 0, floorY + 0.48, ez);
      addPart(this.root, new THREE.BoxGeometry(0.74, 0.94, 0.025), doorGlassMat, 0, floorY + 1.44, ez);
    }

    // Front headlights (-Z) & glowing red tail lights (+Z)
    const lampGeo = this.trackGeo(new THREE.SphereGeometry(0.12, 10, 10));
    for (const tx of [-0.82, 0.82]) {
      const hl = new THREE.Mesh(lampGeo, headlightMat);
      hl.position.set(tx, 1.24, -carLen * 0.5 - 0.02);
      this.root.add(hl);
      const tl = new THREE.Mesh(lampGeo, this.tailLightMat);
      tl.position.set(tx, 1.24, carLen * 0.5 + 0.02);
      this.root.add(tl);
    }

    // 9. Batch all static train geometry (excluding animated sliding doors & hanging straps)
    // before anime cel-shading so C1 renders at high FPS with zero shader-recompilation PointLights.
    const trainBatchExcludes: THREE.Object3D[] = [this.doorLeft, this.doorRight];
    for (const strap of this.swayStraps) {
      trainBatchExcludes.push(strap.pivot);
    }
    batchStaticSubtree(this.root, {
      excludeRoots: trainBatchExcludes,
      trackGeo: (g) => this.ownedGeos.push(g),
    });

    // Apply HD Semi-Realistic Anime PBR-Cel enhancement across the entire train!
    applyAnimeCelShadingToSubtree(this.root, (m) => this.ownedMats.push(m));
  }

  private createFloorTex(): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#9aa1a8';
    ctx.fillRect(0, 0, 256, 256);
    // Non-slip commuter speckled vinyl grain + subtle floor seam lines
    for (let i = 0; i < 650; i++) {
      const x = (i * 53) % 256;
      const y = (i * 97) % 256;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(42,48,56,0.20)';
      ctx.fillRect(x, y, 2, 2);
    }
    ctx.strokeStyle = 'rgba(60,68,76,0.25)';
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, 256, 256);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(3, 18);
    this.ownedTex.push(t);
    return t;
  }

  private createMoquetteSeatTex(): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#3f6e52';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#4c7f60';
    for (let y = 0; y < 256; y += 8) {
      for (let x = 0; x < 256; x += 16) {
        ctx.fillRect(x + ((y / 8) % 2) * 8, y, 6, 4);
      }
    }
    // Subtle vertical seat cushion piping lines
    ctx.strokeStyle = 'rgba(20,42,30,0.38)';
    ctx.lineWidth = 3;
    for (let x = 0; x <= 256; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 256);
      ctx.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1, 5);
    this.ownedTex.push(t);
    return t;
  }

  private createHangingAdTex(en: string, jp: string, accent: string, bg: string): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, 256, 36);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 5;
    ctx.strokeRect(4, 4, 248, 120);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(en, 128, 25);
    ctx.fillStyle = '#24292e';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText(jp, 128, 86);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    this.ownedTex.push(t);
    return t;
  }

  private createRouteMapTex(): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 128;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#faf8f2';
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = '#396b9e';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(42, 64);
    ctx.lineTo(470, 64);
    ctx.stroke();
    const stops = ['ASAHI', 'KAWA', 'MORI', 'TSUKIMIDAI'];
    for (let i = 0; i < stops.length; i++) {
      const sx = 64 + i * 128;
      ctx.fillStyle = i === 3 ? '#d9483b' : '#ffffff';
      ctx.strokeStyle = '#27486b';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(sx, 64, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#1f2937';
      ctx.font = 'bold 16px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(stops[i], sx, 102);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    this.ownedTex.push(t);
    return t;
  }

  private createDoorLedTex(): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 80;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#181c22';
    ctx.fillRect(0, 0, 512, 80);
    ctx.fillStyle = '#ffbe48';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('NEXT: 月見台  TSUKIMIDAI', 256, 52);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    this.ownedTex.push(t);
    return t;
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.ownedGeos.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.ownedMats.push(m);
    return m;
  }

  public setPose(x: number, y: number, z: number, yaw: number): void {
    this.root.position.set(x, y, z);
    this.root.rotation.y = yaw;
  }

  public setVisible(visible: boolean): void {
    this.root.visible = visible;
  }

  public setAnimation(anim: ActorAnimName, dt: number): void {
    const targetOpen = anim === 'startled' || anim === 'hand_torch' ? 1 : 0;
    this.doorOpen01 = THREE.MathUtils.damp(this.doorOpen01, targetOpen, 6.0, dt);
    this.doorLeft.position.z = -0.36 - this.doorOpen01 * 0.68;
    this.doorRight.position.z = 0.36 + this.doorOpen01 * 0.68;

    const moving = anim === 'walk';
    this.swayClock += dt * (moving ? 5.2 : 1.6);
    // Subtle carriage rock while rolling on rails
    this.root.rotation.z = moving ? Math.sin(this.swayClock * 1.1) * 0.005 : 0;
    // Gentle pendulum sway on hanging tsurikawa commuter straps!
    const swayAmp = moving ? 0.14 : 0.025;
    for (let i = 0; i < this.swayStraps.length; i++) {
      const s = this.swayStraps[i];
      s.pivot.rotation.x = Math.sin(this.swayClock + s.phase) * swayAmp;
      s.pivot.rotation.z = Math.cos(this.swayClock * 0.75 + s.phase) * (swayAmp * 0.55);
    }
  }

  public dispose(): void {
    this.root.parent?.remove(this.root);
    for (const g of this.ownedGeos) g.dispose();
    for (const m of this.ownedMats) m.dispose();
    for (const t of this.ownedTex) t.dispose();
  }
}

/**
 * Temporary cutscene staging props (C1 swinging station sign + flickering lamps,
 * C3 framed family photo of child holding a Pocchi doll in House 1 Genkan,
 * C4 torch spotlight illuminating the creature's painted smile).
 */
export class CutsceneStagingProps {
  public readonly outdoorGroup = new THREE.Group();
  public readonly indoorGroup = new THREE.Group();

  private readonly swingingSign: THREE.Group;
  private readonly lampMat: THREE.MeshStandardMaterial;
  private readonly c4Spot: THREE.SpotLight;
  private readonly c4SpotTarget = new THREE.Object3D();
  private readonly ownedGeos: THREE.BufferGeometry[] = [];
  private readonly ownedMats: THREE.Material[] = [];
  private readonly ownedTex: THREE.Texture[] = [];

  private lampFlickerTimer = 0;
  private lampOn = false;

  constructor(townName: string, mascotName: string) {
    this.outdoorGroup.name = 'cutscene_staging_outdoor';
    this.indoorGroup.name = 'cutscene_staging_indoor';
    this.outdoorGroup.visible = false;
    this.indoorGroup.visible = false;

    // 1. C1 Swinging Station Sign & Flickering Platform Lamps (at Tsukimidai Station platform)
    this.swingingSign = new THREE.Group();
    this.swingingSign.position.set(-31.2, 3.05, -24.4);
    const signTex = this.createStationSignTex(townName);
    const signBoard = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.06, 0.48, 1.38)),
      this.trackMat(
        new THREE.MeshStandardMaterial({
          color: '#ffffff',
          map: signTex ?? undefined,
          roughness: 0.4,
        })
      )
    );
    signBoard.position.set(0, -0.34, 0);
    this.swingingSign.add(signBoard);
    for (const cz of [-0.48, 0.48]) {
      const rod = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.22, 6)),
        this.trackMat(new THREE.MeshStandardMaterial({ color: '#3b424c', metalness: 0.6 }))
      );
      rod.position.set(0, -0.06, cz);
      this.swingingSign.add(rod);
    }
    this.outdoorGroup.add(this.swingingSign);

    this.lampMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#ffe6b0',
        emissive: '#ffcf78',
        emissiveIntensity: 0,
        roughness: 0.25,
      })
    );
    const bulbGeo = this.trackGeo(new THREE.BoxGeometry(0.18, 0.09, 1.25));
    for (const lz of [-29.0, -25.5, -22.0]) {
      const fixture = new THREE.Mesh(bulbGeo, this.lampMat);
      fixture.position.set(-31.4, 3.52, lz);
      this.outdoorGroup.add(fixture);
    }

    // 2. C3 Framed Family Photo of child holding a {mascot} doll (on Genkan shoe cabinet)
    const photoTex = this.createFamilyPhotoTex(mascotName);
    const frameGroup = new THREE.Group();
    frameGroup.position.set(6.92, 1.15, 0.76);
    frameGroup.rotation.y = -Math.PI / 2 - 0.18;
    const frame = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.24, 0.28, 0.025)),
      this.trackMat(new THREE.MeshStandardMaterial({ color: '#785134', roughness: 0.55 }))
    );
    const photo = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(0.19, 0.23)),
      this.trackMat(
        new THREE.MeshStandardMaterial({
          color: '#ffffff',
          map: photoTex ?? undefined,
          roughness: 0.35,
        })
      )
    );
    photo.position.set(0, 0, 0.014);
    frameGroup.add(frame, photo);
    this.indoorGroup.add(frameGroup);

    // 3. C4 Torch Beam catching the sleeping creature's painted smile
    this.c4Spot = new THREE.SpotLight('#fff0c8', 0, 9.5, Math.PI / 5.5, 0.55, 1.4);
    this.c4Spot.position.set(3.85, 1.25, 4.95);
    this.c4SpotTarget.position.set(2.25, 1.15, 5.55);
    this.c4Spot.target = this.c4SpotTarget;
    this.indoorGroup.add(this.c4Spot, this.c4SpotTarget);
  }

  private createStationSignTex(townName: string): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 192;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#faf6ec';
    ctx.fillRect(0, 0, 512, 192);
    ctx.fillStyle = '#3a6b9f';
    ctx.fillRect(0, 126, 512, 22);
    ctx.strokeStyle = '#2b2622';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, 504, 184);
    ctx.fillStyle = '#1f2937';
    ctx.font = 'bold 48px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(townName.toUpperCase(), 256, 86);
    ctx.font = 'bold 24px sans-serif';
    ctx.fillStyle = '#475569';
    ctx.fillText('LAST STOP · SERVICE ENDS TONIGHT', 256, 174);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    this.ownedTex.push(t);
    return t;
  }

  private createFamilyPhotoTex(mascotName: string): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 320;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    // Warm nostalgic sepia-pastel family snapshot
    ctx.fillStyle = '#efe2c8';
    ctx.fillRect(0, 0, 256, 320);
    ctx.fillStyle = '#cfe4f2';
    ctx.fillRect(16, 16, 224, 150);
    ctx.fillStyle = '#9ec47c';
    ctx.fillRect(16, 150, 224, 130);
    // Child silhouette
    ctx.fillStyle = '#ffe0c0';
    ctx.beginPath();
    ctx.arc(105, 130, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2d2926';
    ctx.beginPath();
    ctx.arc(105, 120, 29, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e8b954';
    ctx.fillRect(76, 158, 58, 92);
    // Cute mascot plush doll in child's arms (round blue-teal head + wide painted smile)
    ctx.fillStyle = '#5da9d6';
    ctx.beginPath();
    ctx.arc(154, 184, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(154, 190, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#23201e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(154, 192, 10, 0.12 * Math.PI, 0.88 * Math.PI);
    ctx.stroke();
    ctx.fillStyle = '#5c4b3a';
    ctx.font = 'bold 16px serif';
    ctx.textAlign = 'center';
    ctx.fillText(`Summer · ${mascotName}`, 128, 304);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    this.ownedTex.push(t);
    return t;
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.ownedGeos.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.ownedMats.push(m);
    return m;
  }

  public triggerLampFlicker(): void {
    this.lampFlickerTimer = 1.4;
    this.lampOn = true;
  }

  public setC4TorchBeam(intensity: number, targetPos?: THREE.Vector3): void {
    this.c4Spot.intensity = intensity;
    if (targetPos) {
      this.c4SpotTarget.position.copy(targetPos);
      this.c4Spot.position.set(targetPos.x + 1.55, targetPos.y + 0.18, targetPos.z - 0.55);
    }
  }

  public reset(): void {
    this.lampFlickerTimer = 0;
    this.lampOn = false;
    this.lampMat.emissiveIntensity = 0;
    this.c4Spot.intensity = 0;
    this.outdoorGroup.visible = false;
    this.indoorGroup.visible = false;
  }

  public update(dt: number, elapsed: number): void {
    // Gentle breeze swing on the C1 station sign
    this.swingingSign.rotation.z = Math.sin(elapsed * 2.15) * 0.085;
    if (this.lampFlickerTimer > 0) {
      this.lampFlickerTimer = Math.max(0, this.lampFlickerTimer - dt);
      const pulse = Math.sin(elapsed * 46) > -0.15 ? 2.4 : 0.15;
      this.lampMat.emissiveIntensity = this.lampFlickerTimer > 0.2 ? pulse : 2.1;
    } else if (this.lampOn) {
      this.lampMat.emissiveIntensity = 2.0;
    }
  }

  public dispose(): void {
    this.outdoorGroup.parent?.remove(this.outdoorGroup);
    this.indoorGroup.parent?.remove(this.indoorGroup);
    for (const g of this.ownedGeos) g.dispose();
    for (const m of this.ownedMats) m.dispose();
    for (const t of this.ownedTex) t.dispose();
  }
}
