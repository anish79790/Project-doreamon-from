import * as THREE from 'three';
import { QualityTier } from '../config/gameConfig';
import {
  CreatureRigSockets,
  CreatureSkinPalette,
  GenericMascotSkin,
  ICreatureSkin,
  SkinAttachmentHandle,
  SkinBuildHelpers,
} from './creatureSkins';

export type CreatureAnimName = 'sleep' | 'statue' | 'wake' | 'walk' | 'search' | 'sprint' | 'grab';

/**
 * Swappable visual contract behind the Creature class.
 * Replace MascotCreatureVisual with a GLTF/GLB AnimationMixer adapter later
 * without changing any AI, sensing, pathfinding, or game loop logic.
 */
export interface ICreatureVisual {
  readonly root: THREE.Group;
  readonly headAnchor: THREE.Object3D;
  updateAnimation(anim: CreatureAnimName, dt: number, moveSpeed: number, alert01: number): void;
  setCutsceneHeadTilt?(radians: number): void;
  setSkin?(skin: ICreatureSkin): void;
  getSkinId?(): string;
  setQuality(quality: QualityTier): void;
  dispose(): void;
}

function createMascotFaceTexture(palette: CreatureSkinPalette): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  // Base vinyl/rubber shell tinted to skin palette
  ctx.fillStyle = palette.shellHex;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle vertical vinyl-seam shading on back/sides
  const backGrad = ctx.createLinearGradient(0, 0, 512, 0);
  backGrad.addColorStop(0.0, 'rgba(38, 46, 54, 0.22)');
  backGrad.addColorStop(0.25, 'rgba(255, 255, 255, 0.04)');
  backGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.11)');
  backGrad.addColorStop(0.75, 'rgba(255, 255, 255, 0.04)');
  backGrad.addColorStop(1.0, 'rgba(38, 46, 54, 0.22)');
  ctx.fillStyle = backGrad;
  ctx.fillRect(0, 0, 512, 512);

  // Cream/pale lower mascot face mask centered at u=0.5 (front +Z of sphere UV)
  ctx.save();
  ctx.fillStyle = palette.faceMaskHex;
  ctx.beginPath();
  ctx.ellipse(256, 290, 122, 108, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#3c3834';
  ctx.stroke();

  // Slightly faded rosy painted mascot cheeks
  for (const cx of [174, 338]) {
    const cg = ctx.createRadialGradient(cx, 286, 4, cx, 286, 26);
    cg.addColorStop(0, palette.cheekHex);
    cg.addColorStop(1, 'rgba(232, 122, 128, 0.0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(cx, 286, 26, 0, Math.PI * 2);
    ctx.fill();
  }

  // Wide unblinking oval mascot eyes (uncanny cheerfulness)
  for (const ex of [216, 296]) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(ex, 224, 29, 36, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = '#292522';
    ctx.stroke();

    // Fixed staring dark pupils (slightly tiny -> uncanny!)
    ctx.fillStyle = '#18161a';
    ctx.beginPath();
    ctx.ellipse(ex + (ex < 256 ? 4 : -4), 226, 10.5, 13.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Painted glossy white catchlight
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex + (ex < 256 ? 1 : -7), 219, 4.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Painted button nose
  ctx.fillStyle = palette.noseHex;
  ctx.beginPath();
  ctx.arc(256, 262, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#2d2624';
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.beginPath();
  ctx.arc(251, 257, 4, 0, Math.PI * 2);
  ctx.fill();

  // Thin vertical philtrum line + wide fixed painted mascot smile
  ctx.strokeStyle = '#2a2422';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(256, 276);
  ctx.lineTo(256, 316);
  ctx.stroke();

  // Wide upturned permanent smile arc (slightly too wide -> uncanny!)
  ctx.strokeStyle = '#261e1d';
  ctx.lineWidth = 6.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(176, 304);
  ctx.bezierCurveTo(202, 356, 310, 356, 336, 304);
  ctx.stroke();

  // Painted dark-crimson inner smile crescent
  ctx.fillStyle = '#7a2c31';
  ctx.beginPath();
  ctx.moveTo(186, 310);
  ctx.bezierCurveTo(212, 348, 300, 348, 326, 310);
  ctx.bezierCurveTo(290, 326, 222, 326, 186, 310);
  ctx.fill();

  // Optional painted helper whiskers/panel seams
  if (palette.showWhiskers) {
    ctx.strokeStyle = 'rgba(46, 40, 36, 0.55)';
    ctx.lineWidth = 2.6;
    for (const side of [-1, 1]) {
      for (let w = 0; w < 3; w++) {
        const y0 = 266 + w * 14;
        ctx.beginPath();
        ctx.moveTo(256 + side * 46, y0);
        ctx.lineTo(256 + side * 98, y0 - 4 + w * 5);
        ctx.stroke();
      }
    }
  }

  // Tiny aged vinyl hairline craze near temple (uncanny wear, zero gore)
  ctx.strokeStyle = 'rgba(54, 48, 44, 0.28)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(160, 198);
  ctx.lineTo(174, 212);
  ctx.lineTo(170, 226);
  ctx.stroke();

  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Shared 1.9 m uncanny-mascot rig (round smooth head with painted smile, long soft arms,
 * rubbery torso, thin inverted-hull toon outline) driven by a swappable ICreatureSkin.
 */
export class MascotCreatureVisual implements ICreatureVisual {
  public readonly root = new THREE.Group();
  public readonly headAnchor = new THREE.Group();

  private readonly hips = new THREE.Group();
  private readonly torso = new THREE.Group();
  private readonly neck = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly leftShoulder = new THREE.Group();
  private readonly leftElbow = new THREE.Group();
  private readonly leftHandSocket = new THREE.Group();
  private readonly rightShoulder = new THREE.Group();
  private readonly rightElbow = new THREE.Group();
  private readonly rightHandSocket = new THREE.Group();
  private readonly leftHip = new THREE.Group();
  private readonly leftKnee = new THREE.Group();
  private readonly rightHip = new THREE.Group();
  private readonly rightKnee = new THREE.Group();
  private readonly bellPivot = new THREE.Group();

  private readonly torsoMeshGroup = new THREE.Group();
  private readonly pelvisMeshGroup = new THREE.Group();
  private readonly earsGroup = new THREE.Group();

  private readonly rubberMat: THREE.MeshStandardMaterial;
  private readonly headMat: THREE.MeshStandardMaterial;
  private readonly bellyMat: THREE.MeshStandardMaterial;
  private readonly gloveMat: THREE.MeshStandardMaterial;
  private readonly collarMat: THREE.MeshStandardMaterial;
  private readonly bellMat: THREE.MeshStandardMaterial;
  private readonly outlineMat: THREE.MeshBasicMaterial;

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly textures: THREE.Texture[] = [];
  private readonly castMeshes: THREE.Mesh[] = [];

  private activeSkin: ICreatureSkin;
  private activeSkinHandle: SkinAttachmentHandle | null = null;
  private activeFaceTex: THREE.Texture | null = null;
  private quality: QualityTier = 'medium';

  private phase = 0;
  private wakeProgress = 0;
  private grabPulse = 0;
  private lastAnim: CreatureAnimName = 'sleep';
  private cutsceneHeadTiltTarget = 0;
  private cutsceneHeadTiltCurrent = 0;

  constructor(skinOrVariant: ICreatureSkin | 'indoor' | 'street' = 'indoor') {
    const initialSkin =
      typeof skinOrVariant === 'string'
        ? new GenericMascotSkin(skinOrVariant)
        : skinOrVariant;

    this.activeSkin = initialSkin;
    this.root.name = `creature_visual_${initialSkin.id}`;

    const p = initialSkin.palette;
    this.rubberMat = new THREE.MeshStandardMaterial({
      color: p.shellHex,
      roughness: 0.42, // rubbery semi-gloss vinyl feel
      metalness: 0.04,
    });
    this.headMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.36,
      metalness: 0.05,
    });
    this.bellyMat = new THREE.MeshStandardMaterial({
      color: p.bellyHex,
      roughness: 0.78, // matte plush/cloth belly patch
      metalness: 0.0,
    });
    this.gloveMat = new THREE.MeshStandardMaterial({
      color: p.gloveHex,
      roughness: 0.68,
      metalness: 0.02,
    });
    this.collarMat = new THREE.MeshStandardMaterial({
      color: p.collarHex,
      roughness: 0.52,
      metalness: 0.05,
    });
    this.bellMat = new THREE.MeshStandardMaterial({
      color: p.bellHex,
      roughness: 0.24,
      metalness: 0.72,
    });
    this.outlineMat = new THREE.MeshBasicMaterial({
      color: p.outlineHex,
      side: THREE.BackSide,
    });
    const shadowMat = new THREE.MeshBasicMaterial({
      color: '#1a1715',
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });

    this.materials.push(
      this.rubberMat,
      this.headMat,
      this.bellyMat,
      this.gloveMat,
      this.collarMat,
      this.bellMat,
      this.outlineMat,
      shadowMat
    );

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      this.geometries.push(g);
      return g;
    };

    const addPart = (
      parent: THREE.Object3D,
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      x: number,
      y: number,
      z: number,
      outlineScale = 1.045,
      castShadow = true
    ): THREE.Mesh => this.addRigPart(parent, geo, mat, x, y, z, outlineScale, castShadow);

    // Soft grounded contact shadow disc at y = 0.016
    const discGeo = trackGeo(new THREE.CircleGeometry(0.42, 18));
    discGeo.rotateX(-Math.PI / 2);
    const contactShadow = new THREE.Mesh(discGeo, shadowMat);
    contactShadow.position.set(0, 0.016, 0);
    this.root.add(contactShadow);

    // Hierarchy: root (y=0) -> hips (y=0.72) -> torso -> neck -> headGroup (top ~1.90 m)
    this.hips.position.set(0, 0.72, 0);
    this.root.add(this.hips);
    this.hips.add(this.pelvisMeshGroup);

    // Pelvis / rounded lower mascot body
    const pelvisGeo = trackGeo(new THREE.SphereGeometry(0.27, 16, 12));
    pelvisGeo.scale(1.06, 0.88, 0.94);
    addPart(this.pelvisMeshGroup, pelvisGeo, this.rubberMat, 0, 0.04, 0, 1.042);

    // Tail pom-pom accent at back
    const tailGeo = trackGeo(new THREE.SphereGeometry(0.065, 10, 8));
    addPart(this.pelvisMeshGroup, tailGeo, this.collarMat, 0, -0.02, -0.26, 1.06, false);

    // Torso (extends from hip y=0.72 up to shoulder/neck y=1.34)
    this.torso.position.set(0, 0.14, 0);
    this.hips.add(this.torso);
    this.torso.add(this.torsoMeshGroup);

    const torsoGeo = trackGeo(new THREE.CapsuleGeometry(0.255, 0.34, 8, 16));
    torsoGeo.scale(1.02, 1.0, 0.88);
    addPart(this.torsoMeshGroup, torsoGeo, this.rubberMat, 0, 0.28, 0, 1.04);

    // Cream/accent rounded belly patch + front helper pouch
    const bellyGeo = trackGeo(new THREE.SphereGeometry(0.21, 14, 12));
    bellyGeo.scale(0.98, 1.15, 0.45);
    addPart(this.torsoMeshGroup, bellyGeo, this.bellyMat, 0, 0.25, 0.16, 1.0, false);

    const pouchGeo = trackGeo(
      new THREE.CylinderGeometry(0.15, 0.14, 0.035, 14, 1, false, 0, Math.PI)
    );
    pouchGeo.rotateZ(Math.PI / 2);
    pouchGeo.rotateY(Math.PI / 2);
    addPart(this.torsoMeshGroup, pouchGeo, this.gloveMat, 0, 0.18, 0.245, 1.05, false);

    // Collar & bell
    const collarGeo = trackGeo(new THREE.TorusGeometry(0.195, 0.036, 8, 18));
    collarGeo.rotateX(Math.PI / 2);
    addPart(this.torso, collarGeo, this.collarMat, 0, 0.54, 0, 1.05, false);

    this.bellPivot.position.set(0, 0.51, 0.21);
    this.torso.add(this.bellPivot);
    const bellGeo = trackGeo(new THREE.SphereGeometry(0.056, 12, 10));
    addPart(this.bellPivot, bellGeo, this.bellMat, 0, -0.04, 0, 1.06, false);

    // Neck + Oversized Round Mascot Head (center at y=1.62, top at ~1.90 m)
    this.neck.position.set(0, 0.56, 0);
    this.torso.add(this.neck);

    this.headGroup.position.set(0, 0.26, 0);
    this.neck.add(this.headGroup);

    const headGeo = trackGeo(new THREE.SphereGeometry(0.285, 22, 18));
    // Rotate sphere so UV u=0.5 faces +Z (forward) cleanly
    headGeo.rotateY(-Math.PI / 2);
    addPart(this.headGroup, headGeo, this.headMat, 0, 0, 0, 1.038);

    this.headAnchor.position.set(0, 0.26, 0.24);
    this.neck.add(this.headAnchor);

    // Optional rounded mascot ear nubs (toggled per skin)
    this.headGroup.add(this.earsGroup);
    const earGeo = trackGeo(new THREE.SphereGeometry(0.072, 10, 8));
    earGeo.scale(0.85, 1.05, 0.65);
    addPart(this.earsGroup, earGeo, this.rubberMat, -0.22, 0.21, -0.02, 1.05, false);
    addPart(this.earsGroup, earGeo, this.rubberMat, 0.22, 0.21, -0.02, 1.05, false);

    // LONG SOFT ARTICULATED ARMS (reaches past knees) + hand accessory sockets
    const upperArmGeo = trackGeo(new THREE.CapsuleGeometry(0.064, 0.32, 6, 10));
    const lowerArmGeo = trackGeo(new THREE.CapsuleGeometry(0.058, 0.34, 6, 10));
    const cuffGeo = trackGeo(new THREE.TorusGeometry(0.062, 0.018, 6, 12));
    cuffGeo.rotateX(Math.PI / 2);
    const handGeo = trackGeo(new THREE.SphereGeometry(0.095, 12, 10));
    handGeo.scale(0.92, 1.12, 0.72);
    const thumbGeo = trackGeo(new THREE.CapsuleGeometry(0.026, 0.05, 4, 8));

    const buildArm = (
      side: -1 | 1,
      shoulder: THREE.Group,
      elbow: THREE.Group,
      handSocket: THREE.Group
    ) => {
      shoulder.position.set(side * 0.28, 0.48, 0.01);
      this.torso.add(shoulder);
      addPart(shoulder, upperArmGeo, this.rubberMat, 0, -0.2, 0, 1.055);

      elbow.position.set(0, -0.4, 0);
      shoulder.add(elbow);
      addPart(elbow, lowerArmGeo, this.rubberMat, 0, -0.21, 0, 1.055);
      addPart(elbow, cuffGeo, this.collarMat, 0, -0.39, 0, 1.04, false);

      const hand = addPart(elbow, handGeo, this.gloveMat, 0, -0.47, 0.015, 1.05);
      const thumb = addPart(hand, thumbGeo, this.gloveMat, -side * 0.072, 0.02, 0.035, 1.06, false);
      thumb.rotation.z = side * 0.65;

      handSocket.position.set(0, -0.47, 0.04);
      elbow.add(handSocket);
    };
    buildArm(-1, this.leftShoulder, this.leftElbow, this.leftHandSocket);
    buildArm(1, this.rightShoulder, this.rightElbow, this.rightHandSocket);

    // ARTICULATED LEGS + BIG MASCOT BOOTS
    const thighGeo = trackGeo(new THREE.CapsuleGeometry(0.088, 0.22, 6, 10));
    const shinGeo = trackGeo(new THREE.CapsuleGeometry(0.078, 0.21, 6, 10));
    const bootGeo = trackGeo(new THREE.SphereGeometry(0.115, 12, 10));
    bootGeo.scale(0.95, 0.65, 1.38);

    const buildLeg = (side: -1 | 1, hip: THREE.Group, knee: THREE.Group) => {
      hip.position.set(side * 0.145, -0.06, 0);
      this.hips.add(hip);
      addPart(hip, thighGeo, this.rubberMat, 0, -0.17, 0, 1.05);

      knee.position.set(0, -0.34, 0);
      hip.add(knee);
      addPart(knee, shinGeo, this.rubberMat, 0, -0.15, 0, 1.05);
      addPart(knee, bootGeo, this.gloveMat, 0, -0.26, 0.045, 1.045);
    };
    buildLeg(-1, this.leftHip, this.leftKnee);
    buildLeg(1, this.rightHip, this.rightKnee);

    // Apply initial skin (face texture, palette, body proportions, and accessories)
    this.setSkin(initialSkin);
  }

  private addRigPart(
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    outlineScale = 1.045,
    castShadow = true
  ): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = castShadow && this.quality !== 'low';
    m.receiveShadow = true;
    parent.add(m);
    if (castShadow) this.castMeshes.push(m);

    if (outlineScale > 1.0) {
      const out = new THREE.Mesh(geo, this.outlineMat);
      out.scale.setScalar(outlineScale);
      out.castShadow = false;
      out.receiveShadow = false;
      m.add(out);
    }
    return m;
  }

  public getSkinId(): string {
    return this.activeSkin.id;
  }

  public setSkin(skin: ICreatureSkin): void {
    // Detach and dispose previous skin accessories
    if (this.activeSkinHandle) {
      this.activeSkinHandle.dispose();
      this.activeSkinHandle = null;
    }
    if (this.activeFaceTex) {
      this.activeFaceTex.dispose();
      this.activeFaceTex = null;
    }

    this.activeSkin = skin;
    this.root.name = `creature_visual_${skin.id}`;

    const p = skin.palette;
    this.rubberMat.color.set(p.shellHex);
    this.bellyMat.color.set(p.bellyHex);
    this.gloveMat.color.set(p.gloveHex);
    this.collarMat.color.set(p.collarHex);
    this.bellMat.color.set(p.bellHex);
    this.outlineMat.color.set(p.outlineHex);

    const faceTex = createMascotFaceTexture(p);
    this.activeFaceTex = faceTex;
    this.headMat.map = faceTex;
    this.headMat.needsUpdate = true;

    this.earsGroup.visible = p.showEars;
    this.bellPivot.visible = p.showBell;

    if (p.torsoScale) {
      this.torsoMeshGroup.scale.set(p.torsoScale[0], p.torsoScale[1], p.torsoScale[2]);
      this.leftShoulder.position.x = -0.28 * Math.max(1, p.torsoScale[0] * 0.92);
      this.rightShoulder.position.x = 0.28 * Math.max(1, p.torsoScale[0] * 0.92);
    } else {
      this.torsoMeshGroup.scale.set(1, 1, 1);
      this.leftShoulder.position.x = -0.28;
      this.rightShoulder.position.x = 0.28;
    }
    if (p.pelvisScale) {
      this.pelvisMeshGroup.scale.set(p.pelvisScale[0], p.pelvisScale[1], p.pelvisScale[2]);
    } else {
      this.pelvisMeshGroup.scale.set(1, 1, 1);
    }

    const sockets: CreatureRigSockets = {
      root: this.root,
      hips: this.hips,
      torso: this.torso,
      neck: this.neck,
      head: this.headGroup,
      leftHand: this.leftHandSocket,
      rightHand: this.rightHandSocket,
      bellPivot: this.bellPivot,
    };

    const helpers: SkinBuildHelpers = {
      trackGeo: <T extends THREE.BufferGeometry>(g: T): T => g,
      trackMat: <T extends THREE.Material>(m: T): T => m,
      addPart: (parent, geo, mat, x, y, z, outlineScale = 1.045, castShadow = true) =>
        this.addRigPart(parent, geo, mat, x, y, z, outlineScale, castShadow),
    };

    this.activeSkinHandle = skin.attach(sockets, helpers);
  }

  public setCutsceneHeadTilt(radians: number): void {
    this.cutsceneHeadTiltTarget = radians;
  }

  public setQuality(quality: QualityTier): void {
    this.quality = quality;
    const cast = quality !== 'low';
    for (let i = 0; i < this.castMeshes.length; i++) {
      this.castMeshes[i].castShadow = cast;
    }
  }

  public updateAnimation(
    anim: CreatureAnimName,
    dt: number,
    moveSpeed: number,
    alert01: number
  ): void {
    if (anim !== this.lastAnim) {
      if (anim === 'wake') this.wakeProgress = 0;
      if (anim === 'grab') this.grabPulse = 0;
      this.lastAnim = anim;
    }

    const rate =
      anim === 'sprint'
        ? Math.max(7.5, moveSpeed * 2.8)
        : anim === 'walk'
          ? Math.max(4.5, moveSpeed * 2.5)
          : anim === 'search'
            ? 3.2
            : 1.45;
    this.phase += dt * rate;

    // Target joint poses (damped smoothly each frame so transitions never pop)
    let hipsY = 0.72;
    let hipsPitch = 0;
    let hipsRoll = 0;
    let torsoPitch = 0;
    let torsoYaw = 0;
    let headPitch = 0;
    let headYaw = 0;
    let headRoll = 0;

    let lShX = 0;
    let lShZ = -0.12;
    let lElX = -0.18;
    let rShX = 0;
    let rShZ = 0.12;
    let rElX = -0.18;

    let lHipX = 0;
    let lKneeX = 0;
    let rHipX = 0;
    let rKneeX = 0;

    if (anim === 'statue') {
      // The Collector stands completely still inside his 2F Trophy Gallery display case like a porcelain statue
      hipsY = 0.72;
      torsoPitch = -0.02;
      headPitch = -0.03;
      headYaw = 0;
      headRoll = 0.03;
      lShX = -0.08;
      lShZ = -0.14;
      lElX = -0.18;
      rShX = -0.68;
      rShZ = 0.14;
      rElX = -0.92;
      lHipX = 0;
      lKneeX = 0;
      rHipX = 0;
      rKneeX = 0;
    } else if (anim === 'sleep') {
      const breath = Math.sin(this.phase);
      const twitch = alert01 > 0.2 ? Math.sin(this.phase * 9.5) * alert01 * 0.08 : 0;
      hipsY = 0.31 + breath * 0.012;
      hipsPitch = 0.16;
      torsoPitch = 0.56 + breath * 0.045;
      headPitch = 0.42 + breath * 0.03;
      headRoll = 0.28 + twitch;
      headYaw = -0.18 + twitch * 1.4;

      lShX = -0.45;
      lShZ = -0.22;
      lElX = -0.62;
      rShX = -0.38;
      rShZ = 0.24;
      rElX = -0.58;

      lHipX = -1.32;
      lKneeX = 1.15;
      rHipX = -1.26;
      rKneeX = 1.1;
    } else if (anim === 'wake') {
      this.wakeProgress = Math.min(1, this.wakeProgress + dt * 0.78);
      const u = this.wakeProgress;
      const ease = u * u * (3 - 2 * u);
      hipsY = THREE.MathUtils.lerp(0.32, 0.72, ease);
      torsoPitch = THREE.MathUtils.lerp(0.55, 0.06, ease);
      headRoll = Math.sin(u * Math.PI * 2.2) * 0.34;
      headYaw = Math.sin(u * Math.PI * 1.5) * 0.36;
      headPitch = THREE.MathUtils.lerp(0.35, -0.05, ease);

      lShX = THREE.MathUtils.lerp(-0.4, -0.28, ease);
      lShZ = -0.26 - Math.sin(u * Math.PI) * 0.16;
      lElX = -0.42;
      rShX = THREE.MathUtils.lerp(-0.35, -0.28, ease);
      rShZ = 0.26 + Math.sin(u * Math.PI) * 0.16;
      rElX = -0.42;

      lHipX = THREE.MathUtils.lerp(-1.2, 0, ease);
      lKneeX = THREE.MathUtils.lerp(1.05, 0, ease);
      rHipX = THREE.MathUtils.lerp(-1.15, 0, ease);
      rKneeX = THREE.MathUtils.lerp(1.0, 0, ease);
    } else if (anim === 'walk') {
      const s = Math.sin(this.phase);
      const c = Math.cos(this.phase);
      hipsY = 0.72 + Math.abs(s) * 0.045;
      hipsRoll = s * 0.055;
      torsoPitch = 0.07;
      torsoYaw = -s * 0.09;
      headRoll = c * 0.08 + 0.07;
      headYaw = s * 0.11;

      lHipX = s * 0.52;
      lKneeX = Math.max(0, -c) * 0.62;
      rHipX = -s * 0.52;
      rKneeX = Math.max(0, c) * 0.62;

      lShX = -s * 0.48;
      lShZ = -0.14;
      lElX = -0.22 - Math.max(0, -s) * 0.25;
      rShX = s * 0.48;
      rShZ = 0.14;
      rElX = -0.22 - Math.max(0, s) * 0.25;
    } else if (anim === 'search') {
      const scan = Math.sin(this.phase * 0.62);
      const step = moveSpeed > 0.15 ? Math.sin(this.phase * 1.4) : 0;
      hipsY = 0.68 + Math.abs(step) * 0.03;
      torsoPitch = 0.24;
      torsoYaw = scan * 0.26;
      headYaw = scan * 0.55;
      headRoll = -scan * 0.18;
      headPitch = 0.12;

      rShX = -0.82 + Math.sin(this.phase * 0.8) * 0.18;
      rShZ = 0.16;
      rElX = -0.46;
      lShX = -0.24 - step * 0.25;
      lShZ = -0.2;
      lElX = -0.32;

      lHipX = step * 0.36;
      lKneeX = Math.max(0, -step) * 0.42;
      rHipX = -step * 0.36;
      rKneeX = Math.max(0, step) * 0.42;
    } else if (anim === 'sprint') {
      const s = Math.sin(this.phase);
      const c = Math.cos(this.phase);
      hipsY = 0.69 + Math.abs(s) * 0.075;
      hipsRoll = s * 0.085;
      torsoPitch = 0.28;
      torsoYaw = -s * 0.16;
      headPitch = -0.22;
      headRoll = 0.14 * Math.sin(this.phase * 0.5);

      lHipX = s * 0.85;
      lKneeX = Math.max(0, -c) * 1.05;
      rHipX = -s * 0.85;
      rKneeX = Math.max(0, c) * 1.05;

      lShX = -0.68 - s * 0.62;
      lShZ = -0.22;
      lElX = -0.35;
      rShX = -0.68 + s * 0.62;
      rShZ = 0.22;
      rElX = -0.35;
    } else if (anim === 'grab') {
      this.grabPulse = Math.min(1, this.grabPulse + dt * 3.8);
      const snap = Math.sin(this.grabPulse * Math.PI * 0.5);
      hipsY = 0.74;
      torsoPitch = 0.22 * snap;
      headPitch = -0.14;
      headRoll = 0.18 * Math.sin(this.phase * 4.0);
      lShX = -1.48 * snap;
      lShZ = -0.38 + snap * 0.34;
      lElX = -0.45 * snap;
      rShX = -1.48 * snap;
      rShZ = 0.38 - snap * 0.34;
      rElX = -0.45 * snap;
    }

    // Archetype accessory arm poses (keep held tea tray / mic / mirror / clipboard readable while moving)
    if (anim === 'walk' || anim === 'search') {
      const arch = this.activeSkin.archetypeId;
      if (arch === 'hostess') {
        rShX = -0.62;
        rElX = -0.92;
      } else if (arch === 'crooner') {
        rShX = -0.88 + Math.sin(this.phase * 1.4) * 0.16;
        rElX = -1.05;
      } else if (arch === 'collector') {
        rShX = -0.78;
        rElX = -0.95;
      } else if (arch === 'perfectionist') {
        lShX = -0.68;
        lElX = -0.92;
      }
    }

    const lam = anim === 'grab' ? 22 : anim === 'sprint' ? 16 : 10;
    this.hips.position.y = THREE.MathUtils.damp(this.hips.position.y, hipsY, lam, dt);
    this.hips.rotation.x = THREE.MathUtils.damp(this.hips.rotation.x, hipsPitch, lam, dt);
    this.hips.rotation.z = THREE.MathUtils.damp(this.hips.rotation.z, hipsRoll, lam, dt);

    this.torso.rotation.x = THREE.MathUtils.damp(this.torso.rotation.x, torsoPitch, lam, dt);
    this.torso.rotation.y = THREE.MathUtils.damp(this.torso.rotation.y, torsoYaw, lam, dt);

    this.cutsceneHeadTiltCurrent = THREE.MathUtils.damp(
      this.cutsceneHeadTiltCurrent,
      this.cutsceneHeadTiltTarget,
      3.5,
      dt
    );
    const hasTilt = Math.abs(this.cutsceneHeadTiltCurrent) > 0.002;
    const finalHeadPitch = hasTilt ? -0.06 : headPitch;
    const finalHeadYaw = hasTilt ? this.cutsceneHeadTiltCurrent * 0.95 : headYaw;
    const finalHeadRoll = hasTilt ? this.cutsceneHeadTiltCurrent : headRoll;

    this.neck.rotation.x = THREE.MathUtils.damp(this.neck.rotation.x, finalHeadPitch, lam, dt);
    this.neck.rotation.y = THREE.MathUtils.damp(this.neck.rotation.y, finalHeadYaw, lam, dt);
    this.neck.rotation.z = THREE.MathUtils.damp(this.neck.rotation.z, finalHeadRoll, lam, dt);

    this.leftShoulder.rotation.x = THREE.MathUtils.damp(this.leftShoulder.rotation.x, lShX, lam, dt);
    this.leftShoulder.rotation.z = THREE.MathUtils.damp(this.leftShoulder.rotation.z, lShZ, lam, dt);
    this.leftElbow.rotation.x = THREE.MathUtils.damp(this.leftElbow.rotation.x, lElX, lam, dt);

    this.rightShoulder.rotation.x = THREE.MathUtils.damp(this.rightShoulder.rotation.x, rShX, lam, dt);
    this.rightShoulder.rotation.z = THREE.MathUtils.damp(this.rightShoulder.rotation.z, rShZ, lam, dt);
    this.rightElbow.rotation.x = THREE.MathUtils.damp(this.rightElbow.rotation.x, rElX, lam, dt);

    this.leftHip.rotation.x = THREE.MathUtils.damp(this.leftHip.rotation.x, lHipX, lam, dt);
    this.leftKnee.rotation.x = THREE.MathUtils.damp(this.leftKnee.rotation.x, lKneeX, lam, dt);
    this.rightHip.rotation.x = THREE.MathUtils.damp(this.rightHip.rotation.x, rHipX, lam, dt);
    this.rightKnee.rotation.x = THREE.MathUtils.damp(this.rightKnee.rotation.x, rKneeX, lam, dt);

    const bellSwing = moveSpeed > 0.2 ? Math.sin(this.phase * 2) * Math.min(0.4, moveSpeed * 0.12) : 0;
    this.bellPivot.rotation.z = THREE.MathUtils.damp(this.bellPivot.rotation.z, bellSwing, 12, dt);

    this.activeSkinHandle?.update?.(dt, this.phase, anim, moveSpeed);
  }

  public dispose(): void {
    this.activeSkinHandle?.dispose();
    this.activeSkinHandle = null;
    if (this.activeFaceTex) {
      this.activeFaceTex.dispose();
      this.activeFaceTex = null;
    }
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    for (const t of this.textures) t.dispose();
  }
}
