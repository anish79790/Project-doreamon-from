import * as THREE from 'three';
import type { CreatureArchetypeId } from '../config/gameConfig';
import type { CreatureAnimName } from './creatureVisuals';

export interface CreatureSkinPalette {
  shellHex: string;
  faceMaskHex: string;
  bellyHex: string;
  gloveHex: string;
  collarHex: string;
  bellHex: string;
  cheekHex: string;
  noseHex: string;
  outlineHex: string;
  showEars: boolean;
  showWhiskers: boolean;
  showBell: boolean;
  /** Optional proportional body scale override (e.g. rounder body for The Crooner) */
  torsoScale?: [number, number, number];
  pelvisScale?: [number, number, number];
}

export interface CreatureRigSockets {
  root: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  leftHand: THREE.Group;
  rightHand: THREE.Group;
  bellPivot: THREE.Group;
}

export interface SkinBuildHelpers {
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  trackMat: <T extends THREE.Material>(m: T) => T;
  addPart: (
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    outlineScale?: number,
    castShadow?: boolean
  ) => THREE.Mesh;
}

export interface SkinAttachmentHandle {
  /** Roots attached to rig sockets so they can be cleanly detached when swapping skins */
  attachedObjects: THREE.Object3D[];
  /** Optional per-frame animation callback for skin accessories (tray sway, cape billow, etc.) */
  update?: (dt: number, phase: number, anim: CreatureAnimName, moveSpeed: number) => void;
  /** Dispose skin-specific geometries and materials */
  dispose: () => void;
}

/**
 * Swappable Skin contract attached onto the shared uncanny-mascot rig.
 * Future GLB/GLTF skins or seasonal variants implement this interface without touching AI or rig logic.
 */
export interface ICreatureSkin {
  readonly id: string;
  readonly archetypeId: CreatureArchetypeId;
  readonly palette: CreatureSkinPalette;
  attach(sockets: CreatureRigSockets, helpers: SkinBuildHelpers): SkinAttachmentHandle;
}

function createScopedSkinBuilder(base: SkinBuildHelpers): {
  helpers: SkinBuildHelpers;
  attachedObjects: THREE.Object3D[];
  dispose: () => void;
} {
  const localGeos: THREE.BufferGeometry[] = [];
  const localMats: THREE.Material[] = [];
  const attachedObjects: THREE.Object3D[] = [];

  const helpers: SkinBuildHelpers = {
    trackGeo: <T extends THREE.BufferGeometry>(g: T): T => {
      localGeos.push(g);
      return g;
    },
    trackMat: <T extends THREE.Material>(m: T): T => {
      localMats.push(m);
      return m;
    },
    addPart: (parent, geo, mat, x, y, z, outlineScale = 1.045, castShadow = true) =>
      base.addPart(parent, geo, mat, x, y, z, outlineScale, castShadow),
  };

  return {
    helpers,
    attachedObjects,
    dispose: () => {
      for (const obj of attachedObjects) {
        obj.parent?.remove(obj);
      }
      for (const g of localGeos) g.dispose();
      for (const m of localMats) m.dispose();
    },
  };
}

// ============================================================================
// 0. GENERIC HELPER MASCOT SKIN (House 1 & Night Patrol — preserves Task 1-5 look)
// ============================================================================
export class GenericMascotSkin implements ICreatureSkin {
  public readonly id: string;
  public readonly archetypeId: CreatureArchetypeId = 'generic';
  public readonly palette: CreatureSkinPalette;

  constructor(variant: 'indoor' | 'street' = 'indoor') {
    this.id = `generic_${variant}`;
    this.palette = {
      shellHex: variant === 'indoor' ? '#8bc4d0' : '#7ea8ba',
      faceMaskHex: '#f6f0df',
      bellyHex: '#f2ead7',
      gloveHex: '#f5f1e6',
      collarHex: '#c9433e',
      bellHex: '#dfb24a',
      cheekHex: 'rgba(232, 122, 128, 0.72)',
      noseHex: '#d94d48',
      outlineHex: '#25201e',
      showEars: true,
      showWhiskers: true,
      showBell: true,
    };
  }

  public attach(_sockets: CreatureRigSockets, _helpers: SkinBuildHelpers): SkinAttachmentHandle {
    return {
      attachedObjects: [],
      dispose: () => {
        // Default mascot uses the shared rig geometry directly
      },
    };
  }
}

// ============================================================================
// 1. THE HOSTESS SKIN (House 2: ribbon, ruffled apron, tea tray, pastel pink & mint)
// ============================================================================
export class HostessSkin implements ICreatureSkin {
  public readonly id = 'skin_hostess';
  public readonly archetypeId: CreatureArchetypeId = 'hostess';
  public readonly palette: CreatureSkinPalette = {
    shellHex: '#a8e2cc', // Pastel mint vinyl shell
    faceMaskHex: '#fdf7f2',
    bellyHex: '#f9e3ea',
    gloveHex: '#fff9fb',
    collarHex: '#ee9db8', // Pastel pink ribbon collar
    bellHex: '#f7d58b',
    cheekHex: 'rgba(244, 146, 174, 0.78)',
    noseHex: '#e8738e',
    outlineHex: '#2d2328',
    showEars: false,
    showWhiskers: false,
    showBell: false,
  };

  public attach(sockets: CreatureRigSockets, base: SkinBuildHelpers): SkinAttachmentHandle {
    const scope = createScopedSkinBuilder(base);
    const { helpers, attachedObjects } = scope;

    const pinkRibbonMat = helpers.trackMat(
      new THREE.MeshStandardMaterial({ color: '#f2a4be', roughness: 0.56, metalness: 0.04 })
    );
    const deepPinkMat = helpers.trackMat(
      new THREE.MeshStandardMaterial({ color: '#d87a9b', roughness: 0.58, metalness: 0.04 })
    );
    const apronMat = helpers.trackMat(
      new THREE.MeshStandardMaterial({ color: '#fff8fa', roughness: 0.82, metalness: 0.0 })
    );
    const hairMat = helpers.trackMat(
      new THREE.MeshStandardMaterial({ color: '#6b4c47', roughness: 0.65, metalness: 0.02 })
    );
    const trayWoodMat = helpers.trackMat(
      new THREE.MeshStandardMaterial({ color: '#6b3b2c', roughness: 0.34, metalness: 0.12 })
    );
    const porcelainMat = helpers.trackMat(
      new THREE.MeshStandardMaterial({ color: '#f4fbf8', roughness: 0.22, metalness: 0.08 })
    );
    const teaGoldMat = helpers.trackMat(
      new THREE.MeshStandardMaterial({ color: '#d9b56a', roughness: 0.28, metalness: 0.55 })
    );

    // --- HEAD: neat bob hair cap + twin pastel pink ribbon bow ---
    const headAcc = new THREE.Group();
    sockets.head.add(headAcc);
    attachedObjects.push(headAcc);

    const hairCapGeo = helpers.trackGeo(
      new THREE.SphereGeometry(0.296, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.52)
    );
    const hairCap = helpers.addPart(headAcc, hairCapGeo, hairMat, 0, 0.02, -0.02, 1.032);
    hairCap.rotation.x = -0.26;

    // Twin soft side hair curls
    const curlGeo = helpers.trackGeo(new THREE.SphereGeometry(0.095, 10, 8));
    curlGeo.scale(0.85, 1.3, 0.9);
    helpers.addPart(headAcc, curlGeo, hairMat, -0.25, -0.02, -0.04, 1.045, false);
    helpers.addPart(headAcc, curlGeo, hairMat, 0.25, -0.02, -0.04, 1.045, false);

    // Oversized pastel pink ribbon bow on crown of head
    const bowGroup = new THREE.Group();
    bowGroup.position.set(0, 0.31, 0.03);
    headAcc.add(bowGroup);

    const bowLoopGeo = helpers.trackGeo(new THREE.ConeGeometry(0.095, 0.22, 10));
    bowLoopGeo.scale(0.9, 1.0, 0.48);
    const leftLoop = helpers.addPart(bowGroup, bowLoopGeo, pinkRibbonMat, -0.12, 0.02, 0, 1.05, false);
    leftLoop.rotation.z = -Math.PI * 0.42;
    const rightLoop = helpers.addPart(bowGroup, bowLoopGeo, pinkRibbonMat, 0.12, 0.02, 0, 1.05, false);
    rightLoop.rotation.z = Math.PI * 0.42;

    const bowKnotGeo = helpers.trackGeo(new THREE.SphereGeometry(0.052, 10, 8));
    helpers.addPart(bowGroup, bowKnotGeo, deepPinkMat, 0, 0.01, 0.01, 1.06, false);

    // --- TORSO: neat bib apron + pastel ribbon waist sash + skirt ruffle ---
    const torsoAcc = new THREE.Group();
    sockets.torso.add(torsoAcc);
    attachedObjects.push(torsoAcc);

    const bibGeo = helpers.trackGeo(new THREE.BoxGeometry(0.29, 0.27, 0.04));
    helpers.addPart(torsoAcc, bibGeo, apronMat, 0, 0.34, 0.22, 1.04, false);

    const strapGeo = helpers.trackGeo(new THREE.BoxGeometry(0.045, 0.22, 0.26));
    helpers.addPart(torsoAcc, strapGeo, apronMat, -0.12, 0.47, 0.07, 1.04, false);
    helpers.addPart(torsoAcc, strapGeo, apronMat, 0.12, 0.47, 0.07, 1.04, false);

    const sashGeo = helpers.trackGeo(new THREE.TorusGeometry(0.245, 0.034, 8, 20));
    sashGeo.rotateX(Math.PI / 2);
    helpers.addPart(torsoAcc, sashGeo, pinkRibbonMat, 0, 0.16, 0, 1.04, false);

    // Back apron bow
    const backBowGeo = helpers.trackGeo(new THREE.ConeGeometry(0.068, 0.16, 8));
    const bL = helpers.addPart(torsoAcc, backBowGeo, pinkRibbonMat, -0.075, 0.15, -0.25, 1.05, false);
    bL.rotation.z = -1.2;
    const bR = helpers.addPart(torsoAcc, backBowGeo, pinkRibbonMat, 0.075, 0.15, -0.25, 1.05, false);
    bR.rotation.z = 1.2;

    // Ruffled apron skirt on hips
    const hipsAcc = new THREE.Group();
    sockets.hips.add(hipsAcc);
    attachedObjects.push(hipsAcc);

    const skirtGeo = helpers.trackGeo(
      new THREE.CylinderGeometry(0.26, 0.34, 0.32, 16, 1, true, -Math.PI * 0.55, Math.PI * 1.1)
    );
    helpers.addPart(hipsAcc, skirtGeo, apronMat, 0, 0.05, 0.02, 1.03, false);

    // --- RIGHT HAND: lacquered tea tray with porcelain teapot & two teacups ---
    const trayPivot = new THREE.Group();
    trayPivot.position.set(0.04, -0.02, 0.14);
    sockets.rightHand.add(trayPivot);
    attachedObjects.push(trayPivot);

    const trayGeo = helpers.trackGeo(new THREE.CylinderGeometry(0.21, 0.19, 0.024, 18));
    helpers.addPart(trayPivot, trayGeo, trayWoodMat, 0, 0, 0.06, 1.04, true);

    const trayRimGeo = helpers.trackGeo(new THREE.TorusGeometry(0.205, 0.014, 6, 18));
    trayRimGeo.rotateX(Math.PI / 2);
    helpers.addPart(trayPivot, trayRimGeo, teaGoldMat, 0, 0.015, 0.06, 1.05, false);

    // Teapot
    const potGeo = helpers.trackGeo(new THREE.SphereGeometry(0.064, 12, 10));
    potGeo.scale(1.0, 0.85, 1.0);
    helpers.addPart(trayPivot, potGeo, porcelainMat, -0.04, 0.064, 0.05, 1.05, false);
    const potLidGeo = helpers.trackGeo(new THREE.SphereGeometry(0.024, 8, 6));
    helpers.addPart(trayPivot, potLidGeo, pinkRibbonMat, -0.04, 0.122, 0.05, 1.06, false);
    const spoutGeo = helpers.trackGeo(new THREE.CylinderGeometry(0.01, 0.018, 0.06, 6));
    const spout = helpers.addPart(trayPivot, spoutGeo, porcelainMat, 0.02, 0.075, 0.05, 1.05, false);
    spout.rotation.z = -0.8;

    // Two mint-trimmed teacups
    const cupGeo = helpers.trackGeo(new THREE.CylinderGeometry(0.032, 0.024, 0.046, 10));
    helpers.addPart(trayPivot, cupGeo, porcelainMat, 0.085, 0.035, 0.11, 1.05, false);
    helpers.addPart(trayPivot, cupGeo, porcelainMat, 0.065, 0.035, -0.01, 1.05, false);

    return {
      attachedObjects,
      update: (_dt, phase, anim) => {
        // Keep tea tray eerily poised & slightly bobbing as she hums and tidies
        const sway = anim === 'sleep' ? 0 : Math.sin(phase * 1.4) * 0.08;
        trayPivot.rotation.x = anim === 'sprint' ? -0.35 : -0.15 + sway;
        trayPivot.rotation.z = Math.cos(phase * 1.1) * 0.06;
      },
      dispose: scope.dispose,
    };
  }
}

// ============================================================================
// 2. THE CROONER SKIN (House 3: oversized mic, round body, stage red/yellow)
// ============================================================================
export class CroonerSkin implements ICreatureSkin {
  public readonly id = 'skin_crooner';
  public readonly archetypeId: CreatureArchetypeId = 'crooner';
  public readonly palette: CreatureSkinPalette = {
    shellHex: '#d93a38', // Stage spotlight crimson red
    faceMaskHex: '#fff4d2',
    bellyHex: '#f6cc3d', // Bright spotlight gold-yellow vest/belly
    gloveHex: '#fff9e6',
    collarHex: '#f6cc3d',
    bellHex: '#ffd84a',
    cheekHex: 'rgba(246, 186, 61, 0.75)',
    noseHex: '#b82522',
    outlineHex: '#241414',
    showEars: false,
    showWhiskers: false,
    showBell: false,
    torsoScale: [1.26, 1.04, 1.24], // Round boastful stage body
    pelvisScale: [1.22, 1.02, 1.2],
  };

  public attach(sockets: CreatureRigSockets, base: SkinBuildHelpers): SkinAttachmentHandle {
    const scope = createScopedSkinBuilder(base);
    const { helpers, attachedObjects } = scope;

    const hairMat = helpers.trackMat(
      new THREE.MeshStandardMaterial({ color: '#2b1e1c', roughness: 0.45, metalness: 0.12 })
    );
    const goldMat = helpers.trackMat(
      new THREE.MeshStandardMaterial({ color: '#f6cc3d', roughness: 0.28, metalness: 0.58 })
    );
    const micHandleMat = helpers.trackMat(
      new THREE.MeshStandardMaterial({ color: '#2a2a30', roughness: 0.36, metalness: 0.45 })
    );
    const micMeshMat = helpers.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#dfe5ee',
        roughness: 0.24,
        metalness: 0.78,
        emissive: '#f6cc3d',
        emissiveIntensity: 0.14,
      })
    );
    const redBowMat = helpers.trackMat(
      new THREE.MeshStandardMaterial({ color: '#b51f1e', roughness: 0.45, metalness: 0.08 })
    );

    // --- HEAD: swept glossy pompadour hair + stage ear-star accents ---
    const headAcc = new THREE.Group();
    sockets.head.add(headAcc);
    attachedObjects.push(headAcc);

    const pompGeo = helpers.trackGeo(new THREE.CapsuleGeometry(0.11, 0.22, 8, 12));
    pompGeo.rotateX(Math.PI * 0.42);
    const pomp = helpers.addPart(headAcc, pompGeo, hairMat, 0, 0.27, 0.07, 1.045, false);
    pomp.scale.set(1.25, 0.95, 1.08);

    // --- TORSO: wide gold stage lapels & oversized bowtie ---
    const torsoAcc = new THREE.Group();
    sockets.torso.add(torsoAcc);
    attachedObjects.push(torsoAcc);

    const lapelGeo = helpers.trackGeo(new THREE.BoxGeometry(0.09, 0.34, 0.05));
    const lLap = helpers.addPart(torsoAcc, lapelGeo, goldMat, -0.17, 0.34, 0.23, 1.04, false);
    lLap.rotation.z = 0.24;
    const rLap = helpers.addPart(torsoAcc, lapelGeo, goldMat, 0.17, 0.34, 0.23, 1.04, false);
    rLap.rotation.z = -0.24;

    // Big red stage bowtie
    const tieWingGeo = helpers.trackGeo(new THREE.ConeGeometry(0.075, 0.14, 8));
    const tL = helpers.addPart(torsoAcc, tieWingGeo, redBowMat, -0.075, 0.51, 0.23, 1.05, false);
    tL.rotation.z = -Math.PI / 2;
    const tR = helpers.addPart(torsoAcc, tieWingGeo, redBowMat, 0.075, 0.51, 0.23, 1.05, false);
    tR.rotation.z = Math.PI / 2;

    // --- RIGHT HAND: oversized retro chrome microphone ---
    const micPivot = new THREE.Group();
    micPivot.position.set(0.02, -0.01, 0.08);
    sockets.rightHand.add(micPivot);
    attachedObjects.push(micPivot);

    const handleGeo = helpers.trackGeo(new THREE.CylinderGeometry(0.026, 0.02, 0.28, 10));
    helpers.addPart(micPivot, handleGeo, micHandleMat, 0, 0.06, 0.04, 1.05, true);

    const ringGeo = helpers.trackGeo(new THREE.TorusGeometry(0.042, 0.01, 6, 12));
    ringGeo.rotateX(Math.PI / 2);
    helpers.addPart(micPivot, ringGeo, goldMat, 0, 0.2, 0.04, 1.05, false);

    // Oversized chrome grille bulb
    const grilleGeo = helpers.trackGeo(new THREE.SphereGeometry(0.092, 14, 12));
    grilleGeo.scale(1.0, 1.18, 1.0);
    helpers.addPart(micPivot, grilleGeo, micMeshMat, 0, 0.28, 0.04, 1.045, true);

    return {
      attachedObjects,
      update: (_dt, phase, anim) => {
        // Bob microphone dramatically with his booming song
        const beat = anim === 'sleep' ? 0 : Math.sin(phase * 2.2) * 0.22;
        micPivot.rotation.x = -0.65 + beat;
        micPivot.rotation.z = Math.cos(phase * 1.3) * 0.14;
      },
      dispose: scope.dispose,
    };
  }
}

// ============================================================================
// 3. THE COLLECTOR SKIN (House 4: pointed hair tuft, cape-blazer, gold trim, hand mirror)
// ============================================================================
export class CollectorSkin implements ICreatureSkin {
  public readonly id = 'skin_collector';
  public readonly archetypeId: CreatureArchetypeId = 'collector';
  public readonly palette: CreatureSkinPalette = {
    shellHex: '#3c4c7a', // Aristocratic navy-plum blazer shell
    faceMaskHex: '#faf4e6',
    bellyHex: '#f5ebd1',
    gloveHex: '#fcf8ee',
    collarHex: '#e6c25a', // Gold ascot/collar
    bellHex: '#f2cf66',
    cheekHex: 'rgba(220, 134, 134, 0.62)',
    noseHex: '#c95c5a',
    outlineHex: '#1c1926',
    showEars: false,
    showWhiskers: false,
    showBell: false,
  };

  public attach(sockets: CreatureRigSockets, base: SkinBuildHelpers): SkinAttachmentHandle {
    const scope = createScopedSkinBuilder(base);
    const { helpers, attachedObjects } = scope;

    const hairMat = helpers.trackMat(
      new THREE.MeshStandardMaterial({ color: '#1d1c24', roughness: 0.38, metalness: 0.15 })
    );
    const capeMat = helpers.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#2d375c',
        roughness: 0.62,
        metalness: 0.08,
        side: THREE.DoubleSide,
      })
    );
    const capeLiningMat = helpers.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#8f2438',
        roughness: 0.7,
        metalness: 0.04,
      })
    );
    const goldMat = helpers.trackMat(
      new THREE.MeshStandardMaterial({ color: '#e6c25a', roughness: 0.24, metalness: 0.72 })
    );
    const mirrorGlassMat = helpers.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#dceeff',
        roughness: 0.08,
        metalness: 0.92,
        emissive: '#8cbce8',
        emissiveIntensity: 0.18,
      })
    );

    // --- HEAD: distinctive pointed forward-sweeping hair-tuft silhouette ---
    const headAcc = new THREE.Group();
    sockets.head.add(headAcc);
    attachedObjects.push(headAcc);

    const tuftMainGeo = helpers.trackGeo(new THREE.ConeGeometry(0.11, 0.34, 8));
    const tuftMain = helpers.addPart(headAcc, tuftMainGeo, hairMat, 0.04, 0.34, 0.11, 1.045, true);
    tuftMain.rotation.x = 0.62;
    tuftMain.rotation.z = -0.22;

    const tuftSideGeo = helpers.trackGeo(new THREE.ConeGeometry(0.075, 0.22, 8));
    const tuftSide = helpers.addPart(headAcc, tuftSideGeo, hairMat, -0.09, 0.3, 0.07, 1.045, false);
    tuftSide.rotation.x = 0.45;
    tuftSide.rotation.z = 0.34;

    const hairBackGeo = helpers.trackGeo(
      new THREE.SphereGeometry(0.292, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.46)
    );
    const hairBack = helpers.addPart(headAcc, hairBackGeo, hairMat, 0, 0.03, -0.02, 1.03, false);
    hairBack.rotation.x = -0.35;

    // --- TORSO: cape-like blazer draped across shoulders with gold epaulets & trim ---
    const torsoAcc = new THREE.Group();
    sockets.torso.add(torsoAcc);
    attachedObjects.push(torsoAcc);

    // Gold shoulder epaulets
    const epauletGeo = helpers.trackGeo(new THREE.BoxGeometry(0.15, 0.042, 0.12));
    helpers.addPart(torsoAcc, epauletGeo, goldMat, -0.27, 0.54, 0, 1.05, false);
    helpers.addPart(torsoAcc, epauletGeo, goldMat, 0.27, 0.54, 0, 1.05, false);

    // Gold blazer front buttons & trim
    const btnGeo = helpers.trackGeo(new THREE.SphereGeometry(0.024, 8, 6));
    helpers.addPart(torsoAcc, btnGeo, goldMat, -0.07, 0.34, 0.24, 1.06, false);
    helpers.addPart(torsoAcc, btnGeo, goldMat, 0.07, 0.34, 0.24, 1.06, false);
    helpers.addPart(torsoAcc, btnGeo, goldMat, -0.07, 0.22, 0.24, 1.06, false);
    helpers.addPart(torsoAcc, btnGeo, goldMat, 0.07, 0.22, 0.24, 1.06, false);

    // Dramatic cape pivot behind shoulders
    const capePivot = new THREE.Group();
    capePivot.position.set(0, 0.52, -0.17);
    torsoAcc.add(capePivot);

    const capeGeo = helpers.trackGeo(new THREE.BoxGeometry(0.62, 0.92, 0.045));
    const capeOuter = helpers.addPart(capePivot, capeGeo, capeMat, 0, -0.45, -0.04, 1.03, true);
    capeOuter.rotation.x = 0.14;

    const capeLiningGeo = helpers.trackGeo(new THREE.BoxGeometry(0.56, 0.86, 0.02));
    const capeInner = helpers.addPart(capePivot, capeLiningGeo, capeLiningMat, 0, -0.45, -0.012, 1.0, false);
    capeInner.rotation.x = 0.14;

    // Gold hem bar on cape
    const hemGeo = helpers.trackGeo(new THREE.BoxGeometry(0.64, 0.055, 0.055));
    helpers.addPart(capePivot, hemGeo, goldMat, 0, -0.89, -0.1, 1.04, false);

    // --- RIGHT HAND: ornate gold-framed hand mirror ---
    const mirrorPivot = new THREE.Group();
    mirrorPivot.position.set(0.02, -0.02, 0.1);
    sockets.rightHand.add(mirrorPivot);
    attachedObjects.push(mirrorPivot);

    const mHandleGeo = helpers.trackGeo(new THREE.CylinderGeometry(0.018, 0.022, 0.16, 8));
    helpers.addPart(mirrorPivot, mHandleGeo, goldMat, 0, 0.04, 0.02, 1.05, false);

    const mFrameGeo = helpers.trackGeo(new THREE.CylinderGeometry(0.115, 0.115, 0.024, 18));
    mFrameGeo.rotateX(Math.PI / 2);
    const frameMesh = helpers.addPart(mirrorPivot, mFrameGeo, goldMat, 0, 0.21, 0.02, 1.045, true);
    frameMesh.scale.set(0.86, 1.12, 1.0);

    const mGlassGeo = helpers.trackGeo(new THREE.CircleGeometry(0.095, 16));
    const mGlass = helpers.addPart(mirrorPivot, mGlassGeo, mirrorGlassMat, 0, 0.21, 0.036, 1.0, false);
    mGlass.scale.set(0.85, 1.1, 1.0);

    return {
      attachedObjects,
      update: (_dt, phase, anim, moveSpeed) => {
        // Dramatic cape trail when moving / sprinting
        const billow = anim === 'sleep' ? 0.02 : 0.12 + Math.min(0.45, moveSpeed * 0.1) + Math.sin(phase * 1.8) * 0.06;
        capePivot.rotation.x = billow;
        // Admire mirror slightly while walking/searching
        mirrorPivot.rotation.x = anim === 'sprint' ? -0.25 : -0.78 + Math.sin(phase * 1.2) * 0.08;
        mirrorPivot.rotation.y = Math.sin(phase * 0.9) * 0.2;
      },
      dispose: scope.dispose,
    };
  }
}

// ============================================================================
// 4. THE PERFECTIONIST SKIN (House 5: round glasses, sharp vest, clipboard, white/blue)
// ============================================================================
export class PerfectionistSkin implements ICreatureSkin {
  public readonly id = 'skin_perfectionist';
  public readonly archetypeId: CreatureArchetypeId = 'perfectionist';
  public readonly palette: CreatureSkinPalette = {
    shellHex: '#ebf1f7', // Crisp spotless white shirt/shell
    faceMaskHex: '#ffffff',
    bellyHex: '#2f5a96', // Sharp navy-blue vest front
    gloveHex: '#f8fafc',
    collarHex: '#234575',
    bellHex: '#9dc2f0',
    cheekHex: 'rgba(154, 188, 228, 0.45)',
    noseHex: '#4f73a6',
    outlineHex: '#1a2333',
    showEars: false,
    showWhiskers: false,
    showBell: false,
  };

  public attach(sockets: CreatureRigSockets, base: SkinBuildHelpers): SkinAttachmentHandle {
    const scope = createScopedSkinBuilder(base);
    const { helpers, attachedObjects } = scope;

    const hairMat = helpers.trackMat(
      new THREE.MeshStandardMaterial({ color: '#24344d', roughness: 0.5, metalness: 0.08 })
    );
    const glassesFrameMat = helpers.trackMat(
      new THREE.MeshStandardMaterial({ color: '#202b3c', roughness: 0.25, metalness: 0.72 })
    );
    const lensMat = helpers.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#d4ecff',
        roughness: 0.08,
        metalness: 0.15,
        transparent: true,
        opacity: 0.42,
      })
    );
    const vestMat = helpers.trackMat(
      new THREE.MeshStandardMaterial({ color: '#2f5a96', roughness: 0.66, metalness: 0.04 })
    );
    const tieMat = helpers.trackMat(
      new THREE.MeshStandardMaterial({ color: '#1b355c', roughness: 0.55, metalness: 0.06 })
    );
    const boardMat = helpers.trackMat(
      new THREE.MeshStandardMaterial({ color: '#7a5436', roughness: 0.62, metalness: 0.04 })
    );
    const paperMat = helpers.trackMat(
      new THREE.MeshStandardMaterial({ color: '#fcfaf2', roughness: 0.88, metalness: 0.0 })
    );
    const clipMetalMat = helpers.trackMat(
      new THREE.MeshStandardMaterial({ color: '#c4cdd8', roughness: 0.28, metalness: 0.8 })
    );

    // --- HEAD: neat side-parted hair + crisp round glasses ---
    const headAcc = new THREE.Group();
    sockets.head.add(headAcc);
    attachedObjects.push(headAcc);

    const hairGeo = helpers.trackGeo(
      new THREE.SphereGeometry(0.292, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.46)
    );
    const hair = helpers.addPart(headAcc, hairGeo, hairMat, 0, 0.03, -0.015, 1.03, false);
    hair.rotation.x = -0.22;

    // Round wire-rim glasses positioned in front of the painted eyes
    const glassesGroup = new THREE.Group();
    glassesGroup.position.set(0, 0.045, 0.275);
    headAcc.add(glassesGroup);

    const rimGeo = helpers.trackGeo(new THREE.TorusGeometry(0.068, 0.0095, 8, 18));
    helpers.addPart(glassesGroup, rimGeo, glassesFrameMat, -0.086, 0, 0, 1.0, false);
    helpers.addPart(glassesGroup, rimGeo, glassesFrameMat, 0.086, 0, 0, 1.0, false);

    const lensGeo = helpers.trackGeo(new THREE.CircleGeometry(0.064, 16));
    helpers.addPart(glassesGroup, lensGeo, lensMat, -0.086, 0, -0.002, 1.0, false);
    helpers.addPart(glassesGroup, lensGeo, lensMat, 0.086, 0, -0.002, 1.0, false);

    const bridgeGeo = helpers.trackGeo(new THREE.BoxGeometry(0.042, 0.012, 0.012));
    helpers.addPart(glassesGroup, bridgeGeo, glassesFrameMat, 0, 0.006, 0, 1.0, false);

    // --- TORSO: sharp tailored vest panels & crisp necktie ---
    const torsoAcc = new THREE.Group();
    sockets.torso.add(torsoAcc);
    attachedObjects.push(torsoAcc);

    const vestPanelGeo = helpers.trackGeo(new THREE.BoxGeometry(0.16, 0.4, 0.07));
    helpers.addPart(torsoAcc, vestPanelGeo, vestMat, -0.11, 0.27, 0.2, 1.035, false);
    helpers.addPart(torsoAcc, vestPanelGeo, vestMat, 0.11, 0.27, 0.2, 1.035, false);

    const tieGeo = helpers.trackGeo(new THREE.BoxGeometry(0.055, 0.28, 0.025));
    helpers.addPart(torsoAcc, tieGeo, tieMat, 0, 0.34, 0.245, 1.04, false);

    // --- LEFT HAND: wooden clipboard with checklist sheet & steel clip ---
    const boardPivot = new THREE.Group();
    boardPivot.position.set(-0.02, -0.02, 0.11);
    sockets.leftHand.add(boardPivot);
    attachedObjects.push(boardPivot);

    const boardGeo = helpers.trackGeo(new THREE.BoxGeometry(0.22, 0.3, 0.018));
    helpers.addPart(boardPivot, boardGeo, boardMat, 0, 0.06, 0.03, 1.045, true);

    const paperGeo = helpers.trackGeo(new THREE.BoxGeometry(0.185, 0.25, 0.006));
    helpers.addPart(boardPivot, paperGeo, paperMat, 0, 0.052, 0.042, 1.0, false);

    const clipGeo = helpers.trackGeo(new THREE.BoxGeometry(0.085, 0.034, 0.022));
    helpers.addPart(boardPivot, clipGeo, clipMetalMat, 0, 0.19, 0.044, 1.05, false);

    return {
      attachedObjects,
      update: (_dt, phase, anim) => {
        boardPivot.rotation.x = anim === 'sprint' ? -0.25 : -0.68 + Math.sin(phase * 0.9) * 0.05;
        boardPivot.rotation.y = 0.22;
      },
      dispose: scope.dispose,
    };
  }
}

// ============================================================================
// 5. FINALE BOSS PLACEHOLDER SKIN (House 6 School — ready for future GLB swap)
// ============================================================================
export class FinaleBossPlaceholderSkin implements ICreatureSkin {
  public readonly id = 'skin_finale_boss';
  public readonly archetypeId: CreatureArchetypeId = 'finale_boss';
  public readonly palette: CreatureSkinPalette = {
    shellHex: '#2f3858',
    faceMaskHex: '#f4eee0',
    bellyHex: '#e6dec8',
    gloveHex: '#f6f2e8',
    collarHex: '#d9b04c',
    bellHex: '#f0cc6e',
    cheekHex: 'rgba(217, 176, 76, 0.55)',
    noseHex: '#b83c3c',
    outlineHex: '#151824',
    showEars: false,
    showWhiskers: false,
    showBell: true,
    torsoScale: [1.08, 1.06, 1.04],
  };

  public attach(sockets: CreatureRigSockets, base: SkinBuildHelpers): SkinAttachmentHandle {
    const scope = createScopedSkinBuilder(base);
    const { helpers, attachedObjects } = scope;

    const goldMat = helpers.trackMat(
      new THREE.MeshStandardMaterial({ color: '#d9b04c', roughness: 0.26, metalness: 0.72 })
    );
    const batonMat = helpers.trackMat(
      new THREE.MeshStandardMaterial({ color: '#f5f0e2', roughness: 0.35, metalness: 0.1 })
    );

    const headAcc = new THREE.Group();
    sockets.head.add(headAcc);
    attachedObjects.push(headAcc);

    const crestGeo = helpers.trackGeo(new THREE.OctahedronGeometry(0.11, 0));
    crestGeo.scale(1.2, 1.4, 0.45);
    helpers.addPart(headAcc, crestGeo, goldMat, 0, 0.34, 0.05, 1.05, false);

    const batonPivot = new THREE.Group();
    batonPivot.position.set(0.02, -0.02, 0.08);
    sockets.rightHand.add(batonPivot);
    attachedObjects.push(batonPivot);

    const batonGeo = helpers.trackGeo(new THREE.CylinderGeometry(0.008, 0.015, 0.42, 8));
    helpers.addPart(batonPivot, batonGeo, batonMat, 0, 0.16, 0.04, 1.06, false);

    return {
      attachedObjects,
      update: (_dt, phase, anim) => {
        batonPivot.rotation.x = anim === 'sleep' ? 0 : -0.7 + Math.sin(phase * 2.0) * 0.3;
      },
      dispose: scope.dispose,
    };
  }
}

export function createSkinForArchetype(
  archetypeId: CreatureArchetypeId,
  variant: 'indoor' | 'street' = 'indoor'
): ICreatureSkin {
  switch (archetypeId) {
    case 'hostess':
      return new HostessSkin();
    case 'crooner':
      return new CroonerSkin();
    case 'collector':
      return new CollectorSkin();
    case 'perfectionist':
      return new PerfectionistSkin();
    case 'finale_boss':
      return new FinaleBossPlaceholderSkin();
    case 'generic':
    default:
      return new GenericMascotSkin(variant);
  }
}
