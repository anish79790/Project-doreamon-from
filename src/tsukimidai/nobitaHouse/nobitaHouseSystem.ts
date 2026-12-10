import * as THREE from 'three';
import { ColliderBox } from '../config';
import { QualityPreset } from '../main';
import { GAME_CONFIG, TimeOfDayPhase } from '../../config/gameConfig';
import { audioEngine } from '../../systems/audioEngine';
import { NobitaTextureLibrary } from './textures';

export type NobitaViewPreset =
  | 'ref1'
  | 'ref2'
  | 'ref3'
  | 'ref4'
  | 'ref5'
  | 'ref6'
  | 'ref7';

export interface NobitaPreviewPose {
  id: NobitaViewPreset;
  label: string;
  position: THREE.Vector3;
  lookAt: THREE.Vector3;
  fov: number;
  isInterior: boolean;
  requiresCutaway: boolean;
}

export interface NobitaInteractable {
  id: string;
  prompt: string;
  message: string;
  worldPos: THREE.Vector3;
  radius: number;
  action: 'enterHouse' | 'exitHouse' | 'custom';
  onTrigger?: () => string;
}

// Spacious exterior footprint centered inside the full 15.7m x 14.4m green compound plot
const HOUSE_W = 10.0;
const HOUSE_D = 8.4;
const H_1F = 3.3;
const H_2F = 6.0;

function zp(zPlan: number): number {
  return HOUSE_D - zPlan;
}

function addBoxMesh(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  castShadow = true,
  receiveShadow = true
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = castShadow;
  m.receiveShadow = receiveShadow;
  parent.add(m);
  return m;
}

function createGablePrismGeometry(w: number, h: number, d: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-w * 0.5, 0);
  shape.lineTo(w * 0.5, 0);
  shape.lineTo(0, h);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
  geo.translate(0, 0, -d * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Lightweight Outdoor Nobita's House Exterior (REF1 & REF2):
 * - Zero interior geometry/lights loaded in the outdoor world (keeps phone RAM & battery low!).
 * - Full generous green compound plot (~15.7m x 14.4m) with diamond-cutout concrete block walls,
 *   auto-opening navy iron gate, "野比" nameplate, concrete walkway, trees, shrubs, engawa & garden.
 * - Walking up to the front entrance door triggers GTA-style entry into the dedicated interior scene.
 */
export class NobitaHouseSystem {
  public readonly root = new THREE.Group();
  private readonly houseLocalGroup = new THREE.Group();
  private readonly exteriorGroup = new THREE.Group();
  private readonly compoundGroup = new THREE.Group();
  private readonly roofGroup = new THREE.Group();

  private readonly tex: NobitaTextureLibrary;
  private quality: QualityPreset;
  private nightMode = false;
  private collidersDirty = true;

  private readonly exteriorWindowMats: THREE.MeshStandardMaterial[] = [];
  private readonly lampGlowMats: THREE.MeshStandardMaterial[] = [];

  // Animated front garden iron gate (aligned flush with lane_z_22 road edge)
  private gatePivot: THREE.Group | null = null;
  private gateCurrent = 0;
  private gateTarget = 0;
  private gateColliderIdx = -1;
  private readonly gateLocalCenter = new THREE.Vector3(8.6, 0.7, zp(-3.22));

  private readonly exteriorColliders: Array<{ box: ColliderBox; enabled: boolean }> = [];
  private readonly tmpVec = new THREE.Vector3();
  private readonly invHouseMatrix = new THREE.Matrix4();

  constructor(quality: QualityPreset = 'high', maxAniso = 4) {
    this.quality = quality;
    this.tex = new NobitaTextureLibrary(quality, maxAniso);

    // Orient so front facade (zPlan = 0) faces WEST (-X) directly onto lane_z_22,
    // and +X runs North -> South (left-to-right when facing the house from the road, matching REF1/REF2!).
    this.houseLocalGroup.position.set(5.4, 0, -4.4);
    this.houseLocalGroup.rotation.y = -Math.PI / 2;
    this.root.add(this.houseLocalGroup);

    this.houseLocalGroup.add(this.exteriorGroup);
    this.compoundGroup.userData.subLayer = 'walls';
    this.houseLocalGroup.add(this.compoundGroup);
    this.houseLocalGroup.add(this.roofGroup);

    this.buildExteriorAndCompound();
    this.applyShadowFlags();
  }

  private addExtCollider(
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    zPlanA: number,
    zPlanB: number
  ): number {
    const z1 = zp(zPlanA);
    const z2 = zp(zPlanB);
    this.exteriorColliders.push({
      box: {
        minX: Math.min(minX, maxX),
        maxX: Math.max(minX, maxX),
        minY: Math.min(minY, maxY),
        maxY: Math.max(minY, maxY),
        minZ: Math.min(z1, z2),
        maxZ: Math.max(z1, z2),
      },
      enabled: true,
    });
    return this.exteriorColliders.length - 1;
  }

  private buildExteriorAndCompound(): void {
    const stucco = (w: number, h: number) => this.tex.getMaterial('outdoorStucco', w, h);
    const roofMat = (w: number, h: number) => this.tex.getMaterial('coralRoof', w, h, { doubleSide: true });
    const fasciaMat = this.tex.solid('#d9b6b0', 0.72);
    const ridgeMat = this.tex.solid('#c74d3b', 0.56, 0.14);
    const copperMat = this.tex.solid('#c48978', 0.45, 0.28);
    const doorRedBrown = this.tex.solid('#9e4c36', 0.56);
    const doorWood = this.tex.solid('#cf7848', 0.58);
    const alumMat = this.tex.solid('#8e9aa6', 0.28, 0.68);
    const foundationMat = this.tex.solid('#9fa6ad', 0.9);
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: '#b7daf2',
      roughness: 0.08,
      metalness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      transparent: true,
      opacity: 0.52,
      emissive: new THREE.Color('#ffdca0'),
      emissiveIntensity: 0.0,
    });
    this.exteriorWindowMats.push(glassMat);

    // --- 1. Solid 1F & 2F Stucco Volumes (clean, watertight, zero interior clipping!) ---
    addBoxMesh(this.exteriorGroup, HOUSE_W + 0.16, 0.32, HOUSE_D + 0.16, foundationMat, HOUSE_W * 0.5, 0.16, zp(HOUSE_D * 0.5), false, true);
    addBoxMesh(this.exteriorGroup, HOUSE_W, H_1F, HOUSE_D, stucco(HOUSE_W, H_1F), HOUSE_W * 0.5, H_1F * 0.5, zp(HOUSE_D * 0.5));
    // Solid collider around main 1F body (prevents ever walking into/through exterior shell)
    this.addExtCollider(-0.08, HOUSE_W + 0.08, 0, H_1F + 0.4, -0.08, HOUSE_D + 0.08);

    // 2F main volume (set back 1.0m behind 1F front hisashi gable, REF1 & REF2!)
    const f2H = H_2F - H_1F;
    const f2MidY = H_1F + f2H * 0.5;
    addBoxMesh(this.exteriorGroup, 7.2, f2H, HOUSE_D - 1.0, stucco(7.2, f2H), 3.6, f2MidY, zp(1.0 + (HOUSE_D - 1.0) * 0.5));
    // 2F right staircase wing
    addBoxMesh(this.exteriorGroup, 2.8, f2H, HOUSE_D - 2.6, stucco(2.8, f2H), 8.6, f2MidY, zp(2.6 + (HOUSE_D - 2.6) * 0.5));

    // --- 2. Lower Right 1F Wing (Toilet / Bath / Wash bump-out, REF2) ---
    const wingW = 1.65;
    const wingD = 4.9;
    const wingH = 2.7;
    addBoxMesh(this.exteriorGroup, wingW, wingH, wingD, stucco(wingD, wingH), HOUSE_W + wingW * 0.5, wingH * 0.5, zp(4.9));
    addBoxMesh(this.exteriorGroup, wingW + 0.08, 0.28, wingD + 0.08, foundationMat, HOUSE_W + wingW * 0.5, 0.14, zp(4.9), false, true);
    this.addExtCollider(HOUSE_W, HOUSE_W + wingW + 0.06, 0, wingH + 0.3, 2.4, 7.4);
    for (const wz of [3.4, 4.7, 6.0]) {
      addBoxMesh(this.exteriorGroup, 0.08, 1.0, 0.54, alumMat, HOUSE_W + wingW + 0.01, 1.55, zp(wz), false, false);
      addBoxMesh(this.exteriorGroup, 0.09, 0.88, 0.44, glassMat, HOUSE_W + wingW + 0.018, 1.55, zp(wz), false, false);
    }
    const wingRoofL = addBoxMesh(this.roofGroup, 1.32, 0.1, wingD + 0.5, roofMat(wingD + 0.5, 1.32), HOUSE_W + 0.52, wingH + 0.46, zp(4.9));
    wingRoofL.rotation.z = 0.42;
    const wingRoofR = addBoxMesh(this.roofGroup, 1.32, 0.1, wingD + 0.5, roofMat(wingD + 0.5, 1.32), HOUSE_W + 1.42, wingH + 0.46, zp(4.9));
    wingRoofR.rotation.z = -0.42;
    addBoxMesh(this.roofGroup, 0.16, 0.12, wingD + 0.52, ridgeMat, HOUSE_W + 0.97, wingH + 0.76, zp(4.9));
    const wingGable = new THREE.Mesh(createGablePrismGeometry(wingW + 0.08, 0.76, wingD), stucco(wingW, 0.8));
    wingGable.position.set(HOUSE_W + wingW * 0.5, wingH, zp(4.9));
    this.roofGroup.add(wingGable);

    // --- 2B. Rear Annex (x 0..7.4, zPlan 8.4..11.6, lean-to coral roof, matching stucco, east garden door!) ---
    const annexW = 7.4;
    const annexD = 3.2;
    const annexH = 2.65;
    const annexZ0 = HOUSE_D; // 8.4
    const annexZMid = annexZ0 + annexD * 0.5; // 10.0
    addBoxMesh(
      this.exteriorGroup,
      annexW + 0.12,
      0.28,
      annexD + 0.12,
      foundationMat,
      annexW * 0.5,
      0.14,
      zp(annexZMid),
      false,
      true
    );
    addBoxMesh(
      this.exteriorGroup,
      annexW,
      annexH,
      annexD,
      stucco(annexW, annexH),
      annexW * 0.5,
      annexH * 0.5,
      zp(annexZMid)
    );
    this.addExtCollider(-0.06, annexW + 0.06, 0, annexH + 0.3, annexZ0 - 0.04, annexZ0 + annexD + 0.06);

    // Lean-to standing-seam coral roof sloping cleanly toward the back garden
    const annexRoofSlopeLen = Math.hypot(annexD + 0.52, 0.55);
    const annexRoof = addBoxMesh(
      this.roofGroup,
      annexW + 0.45,
      0.1,
      annexRoofSlopeLen,
      roofMat(annexW + 0.45, annexRoofSlopeLen),
      annexW * 0.5,
      annexH + 0.28,
      zp(annexZMid + 0.12)
    );
    annexRoof.rotation.x = -0.17;
    addBoxMesh(this.roofGroup, annexW + 0.48, 0.08, 0.06, fasciaMat, annexW * 0.5, annexH + 0.02, zp(annexZ0 + annexD + 0.34));
    // Copper gutter along back edge of rear annex
    addBoxMesh(this.roofGroup, annexW + 0.44, 0.07, 0.07, copperMat, annexW * 0.5, annexH - 0.03, zp(annexZ0 + annexD + 0.37));

    // Frosted rear windows on Rear Annex back wall (Toilet / Washroom / Bathroom)
    for (const [wx, ww] of [
      [0.75, 0.6],
      [2.65, 0.92],
      [5.7, 1.25],
    ] as Array<[number, number]>) {
      addBoxMesh(this.exteriorGroup, ww + 0.08, 0.88, 0.08, alumMat, wx, 1.62, zp(annexZ0 + annexD + 0.02), false, false);
      addBoxMesh(this.exteriorGroup, ww, 0.78, 0.09, glassMat, wx, 1.62, zp(annexZ0 + annexD + 0.025), false, false);
    }

    // Back door to garden at east end of Rear Annex corridor (x = 7.4, zPlan = 8.92)
    const backDoorZ = zp(annexZ0 + 0.55);
    addBoxMesh(this.exteriorGroup, 0.1, 2.18, 1.12, doorRedBrown, annexW + 0.02, 1.14, backDoorZ);
    addBoxMesh(this.exteriorGroup, 0.07, 2.02, 0.96, doorWood, annexW + 0.04, 1.06, backDoorZ);
    addBoxMesh(this.exteriorGroup, 0.05, 0.46, 0.42, glassMat, annexW + 0.06, 1.52, backDoorZ, false, false);
    addBoxMesh(this.exteriorGroup, 0.08, 0.14, 0.05, this.tex.solid('#d4b158', 0.28, 0.78), annexW + 0.08, 1.0, backDoorZ - 0.34, false, false);
    // Concrete garden step & small rain awning over back door
    addBoxMesh(this.exteriorGroup, 0.62, 0.18, 1.24, foundationMat, annexW + 0.34, 0.09, backDoorZ, false, true);
    const backAwning = addBoxMesh(this.exteriorGroup, 0.62, 0.07, 1.32, roofMat(1.32, 0.62), annexW + 0.32, 2.28, backDoorZ);
    backAwning.rotation.z = -0.22;

    // --- 3. Front Entrance Door Assembly (REF1 & REF2 — GTA Enter Trigger!) ---
    const doorX = 8.6;
    const doorZ = zp(-0.04);
    addBoxMesh(this.exteriorGroup, 1.62, 2.48, 0.12, doorRedBrown, doorX + 0.15, 1.24, doorZ);
    // Orange-brown wooden entrance door (0.95 x 2.05m) with square glass pane & handle
    addBoxMesh(this.exteriorGroup, 0.94, 2.02, 0.08, doorWood, doorX - 0.12, 1.02, doorZ + 0.05);
    addBoxMesh(this.exteriorGroup, 0.44, 0.46, 0.04, glassMat, doorX - 0.12, 1.48, doorZ + 0.08, false, false);
    addBoxMesh(this.exteriorGroup, 0.48, 0.04, 0.05, doorRedBrown, doorX - 0.12, 1.72, doorZ + 0.08, false, false);
    addBoxMesh(this.exteriorGroup, 0.48, 0.04, 0.05, doorRedBrown, doorX - 0.12, 1.24, doorZ + 0.08, false, false);
    addBoxMesh(this.exteriorGroup, 0.05, 0.16, 0.08, this.tex.solid('#d4b158', 0.28, 0.78), doorX + 0.24, 0.98, doorZ + 0.09, false, false);
    // Transom glass above door
    addBoxMesh(this.exteriorGroup, 1.48, 0.28, 0.05, glassMat, doorX + 0.15, 2.24, doorZ + 0.06, false, false);
    // Frosted blue-slat sidelight (0.42 x 2.0m) on right of door
    addBoxMesh(
      this.exteriorGroup,
      0.42,
      1.98,
      0.06,
      this.tex.solid('#84b5d6', 0.28, 0.06, { transparent: true, opacity: 0.85 }),
      doorX + 0.64,
      1.02,
      doorZ + 0.05,
      false,
      false
    );
    for (let sy = 0.26; sy < 1.96; sy += 0.2) {
      addBoxMesh(this.exteriorGroup, 0.42, 0.025, 0.075, doorRedBrown, doorX + 0.64, sy, doorZ + 0.06, false, false);
    }
    // Coral-red entrance awning
    const awning = addBoxMesh(this.exteriorGroup, 1.88, 0.1, 0.7, roofMat(1.88, 0.7), doorX + 0.15, 2.58, zp(-0.34));
    awning.rotation.x = 0.22;
    addBoxMesh(this.exteriorGroup, 1.92, 0.08, 0.05, fasciaMat, doorX + 0.15, 2.5, zp(-0.68));
    // Warm porch light beside door
    const porchLamp = this.tex.solid('#fff3d4', 0.3, 0, { emissive: '#ffdf96', emissiveIntensity: 0.45 });
    this.lampGlowMats.push(porchLamp);
    addBoxMesh(this.exteriorGroup, 0.14, 0.2, 0.12, porchLamp, doorX - 0.76, 1.95, zp(-0.08), false, false);

    // --- 4. Realistic Recessed Dual-Track Sliding Exterior Windows + Awnings + Louvre Shutters ---
    // 1F front wide sliding window (Seating Room, 1.9x1.2m)
    this.addExteriorWindow(this.exteriorGroup, 5.2, 1.75, zp(-0.04), 1.9, 1.2, glassMat, alumMat, roofMat(2.1, 0.48), true, 'left', '#d8c9a8');
    // 2F Nobita front aluminum 2x2 sliding window (1.8x1.15m) + green curtains visible inside + shutter on left
    this.addExteriorWindow(this.exteriorGroup, 4.9, H_1F + 1.5, zp(0.96), 1.8, 1.15, glassMat, alumMat, roofMat(2.0, 0.46), true, 'left', '#66a469');
    // 2F right side window (REF2)
    addBoxMesh(this.exteriorGroup, 0.12, 1.0, 1.12, alumMat, 7.22, H_1F + 1.5, zp(1.85), false, false);
    addBoxMesh(this.exteriorGroup, 0.04, 0.88, 0.98, this.tex.solid('#3a4854', 0.85), 7.21, H_1F + 1.5, zp(1.85), false, false);
    addBoxMesh(this.exteriorGroup, 0.04, 0.88, 0.5, glassMat, 7.25, H_1F + 1.5, zp(1.62), false, false);
    addBoxMesh(this.exteriorGroup, 0.04, 0.88, 0.5, glassMat, 7.28, H_1F + 1.5, zp(2.08), false, false);
    // 2F stair wing right window (REF2)
    addBoxMesh(this.exteriorGroup, 0.12, 0.9, 0.72, alumMat, HOUSE_W + 0.02, H_1F + 1.48, zp(5.6), false, false);
    addBoxMesh(this.exteriorGroup, 0.04, 0.78, 0.58, this.tex.solid('#3a4854', 0.85), HOUSE_W + 0.01, H_1F + 1.48, zp(5.6), false, false);
    addBoxMesh(this.exteriorGroup, 0.04, 0.78, 0.58, glassMat, HOUSE_W + 0.05, H_1F + 1.48, zp(5.6), false, false);
    // 1F left wide engawa sliding glass patio doors
    addBoxMesh(this.exteriorGroup, 0.12, 1.92, 2.32, alumMat, -0.02, 1.26, zp(2.2), false, false);
    addBoxMesh(this.exteriorGroup, 0.04, 1.8, 2.16, this.tex.solid('#4b5d4e', 0.85), -0.01, 1.26, zp(2.2), false, false);
    addBoxMesh(this.exteriorGroup, 0.04, 1.78, 1.1, glassMat, -0.05, 1.26, zp(1.68), false, false);
    addBoxMesh(this.exteriorGroup, 0.04, 1.78, 1.1, glassMat, -0.08, 1.26, zp(2.72), false, false);
    addBoxMesh(this.exteriorGroup, 0.06, 1.8, 0.05, alumMat, -0.06, 1.26, zp(2.2), false, false);

    // --- 5. Coral-Red Standing-Seam Roofs, Fascia, Attic Vents, TV Antenna & Copper Gutters ---
    const r2W = 7.9;
    const r2D = HOUSE_D - 0.4;
    const r2Peak = 1.7;
    const r2SlopeLen = Math.hypot(r2W * 0.5 + 0.35, r2Peak);
    const r2SlopeAng = Math.atan2(r2Peak, r2W * 0.5);

    const gable2F = new THREE.Mesh(createGablePrismGeometry(7.22, r2Peak, HOUSE_D - 1.0), stucco(7.2, 1.7));
    gable2F.position.set(3.6, H_2F, zp(1.0 + (HOUSE_D - 1.0) * 0.5));
    gable2F.castShadow = true;
    gable2F.receiveShadow = true;
    this.roofGroup.add(gable2F);
    addBoxMesh(this.roofGroup, 0.68, 0.24, 0.08, this.tex.getMaterial('louverWood', 0.68, 0.24), 3.6, H_2F + 0.98, zp(0.96));

    const roof2L = addBoxMesh(this.roofGroup, r2SlopeLen, 0.11, r2D, roofMat(r2D, r2SlopeLen), 3.6 - r2W * 0.25 - 0.12, H_2F + r2Peak * 0.5 + 0.06, zp(4.6));
    roof2L.rotation.z = r2SlopeAng;
    const roof2R = addBoxMesh(this.roofGroup, r2SlopeLen, 0.11, r2D, roofMat(r2D, r2SlopeLen), 3.6 + r2W * 0.25 + 0.12, H_2F + r2Peak * 0.5 + 0.06, zp(4.6));
    roof2R.rotation.z = -r2SlopeAng;
    addBoxMesh(this.roofGroup, 0.22, 0.14, r2D + 0.06, ridgeMat, 3.6, H_2F + r2Peak + 0.12, zp(4.6));
    const fascia2L = addBoxMesh(this.roofGroup, r2SlopeLen, 0.16, 0.06, fasciaMat, 3.6 - r2W * 0.25 - 0.12, H_2F + r2Peak * 0.5, zp(0.6));
    fascia2L.rotation.z = r2SlopeAng;
    const fascia2R = addBoxMesh(this.roofGroup, r2SlopeLen, 0.16, 0.06, fasciaMat, 3.6 + r2W * 0.25 + 0.12, H_2F + r2Peak * 0.5, zp(0.6));
    fascia2R.rotation.z = -r2SlopeAng;

    // 2F Secondary East Wing Roof
    const r2East = addBoxMesh(this.roofGroup, 3.6, 0.11, 6.2, roofMat(6.2, 3.6), 8.65, H_2F + 0.62, zp(5.5));
    r2East.rotation.z = -0.26;
    addBoxMesh(this.roofGroup, 0.18, 0.12, 6.24, ridgeMat, 7.05, H_2F + 1.06, zp(5.5));

    // 1F Front-Gable Hisashi Roof (REF1 & REF2)
    const hGableW = 7.3;
    const hPeak = 1.18;
    const hSlopeLen = Math.hypot(hGableW * 0.5 + 0.35, hPeak);
    const hSlopeAng = Math.atan2(hPeak, hGableW * 0.5);
    const hisashiGable = new THREE.Mesh(createGablePrismGeometry(hGableW - 0.1, hPeak, 1.55), stucco(hGableW, 1.15));
    hisashiGable.position.set(4.9, H_1F - 0.08, zp(0.75));
    this.roofGroup.add(hisashiGable);
    addBoxMesh(this.roofGroup, 0.58, 0.2, 0.08, this.tex.getMaterial('louverWood', 0.58, 0.2), 4.9, H_1F + 0.56, zp(-0.04));

    const hisashiL = addBoxMesh(this.roofGroup, hSlopeLen, 0.1, 2.35, roofMat(2.35, hSlopeLen), 4.9 - hGableW * 0.25 - 0.1, H_1F + hPeak * 0.5, zp(0.65));
    hisashiL.rotation.z = hSlopeAng;
    const hisashiR = addBoxMesh(this.roofGroup, hSlopeLen, 0.1, 2.35, roofMat(2.35, hSlopeLen), 4.9 + hGableW * 0.25 + 0.1, H_1F + hPeak * 0.5, zp(0.65));
    hisashiR.rotation.z = -hSlopeAng;
    addBoxMesh(this.roofGroup, 0.2, 0.12, 2.4, ridgeMat, 4.9, H_1F + hPeak + 0.05, zp(0.65));
    const frontEaveL = addBoxMesh(this.roofGroup, 2.2, 0.09, 1.5, roofMat(2.2, 1.5), 0.75, H_1F + 0.04, zp(0.55));
    frontEaveL.rotation.x = 0.26;
    const frontEaveR = addBoxMesh(this.roofGroup, 2.6, 0.09, 2.0, roofMat(2.6, 2.0), 8.8, H_1F + 0.08, zp(1.4));
    frontEaveR.rotation.z = -0.22;

    // 2F Side Balcony + Airing Futon
    addBoxMesh(this.exteriorGroup, 2.6, 0.12, 1.65, this.tex.getMaterial('woodFloor', 2.6, 1.65), 8.6, H_1F - 0.04, zp(1.8));
    addBoxMesh(this.exteriorGroup, 2.6, 0.92, 0.06, this.tex.solid('#7c8c9c', 0.48, 0.45), 8.6, H_1F + 0.46, zp(1.0));
    addBoxMesh(this.exteriorGroup, 0.06, 0.92, 1.65, this.tex.solid('#7c8c9c', 0.48, 0.45), 9.88, H_1F + 0.46, zp(1.8));
    addBoxMesh(this.exteriorGroup, 1.2, 0.65, 0.24, this.tex.solid('#f2c86b', 0.88), 8.6, H_1F + 0.72, zp(1.0));

    // Rooftop TV Antenna (REF1)
    const antMat = this.tex.solid('#55606e', 0.35, 0.72);
    addBoxMesh(this.roofGroup, 0.04, 1.55, 0.04, antMat, 2.6, H_2F + r2Peak + 0.72, zp(2.6), false, false);
    addBoxMesh(this.roofGroup, 0.03, 0.03, 1.35, antMat, 2.6, H_2F + r2Peak + 1.35, zp(2.6), false, false);
    for (let ai = -2; ai <= 2; ai++) {
      addBoxMesh(this.roofGroup, 0.88 - Math.abs(ai) * 0.1, 0.02, 0.02, antMat, 2.6, H_2F + r2Peak + 1.35, zp(2.6 + ai * 0.28), false, false);
    }

    // Pink-Copper Gutters & Downspouts (REF2)
    addBoxMesh(this.roofGroup, 0.08, 0.08, r2D, copperMat, -0.35, H_2F - 0.02, zp(4.6));
    addBoxMesh(this.roofGroup, 0.08, 0.08, r2D, copperMat, 7.55, H_2F - 0.02, zp(4.6));
    for (const [dx, dz, dh] of [
      [7.26, 1.05, 6.0],
      [10.05, 2.75, 6.0],
      [-0.04, 0.08, 3.25],
      [11.7, 2.45, 2.75],
    ] as Array<[number, number, number]>) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, dh, 8), copperMat);
      pipe.position.set(dx, dh * 0.5, zp(dz));
      this.exteriorGroup.add(pipe);
    }

    // --- 6. Wooden Engawa Veranda on Left ---
    addBoxMesh(this.exteriorGroup, 1.15, 0.08, 3.6, this.tex.getMaterial('woodFloor', 3.6, 1.15), -0.58, 0.26, zp(2.2));
    for (const ez of [0.6, 2.2, 3.8]) {
      addBoxMesh(this.exteriorGroup, 0.09, 0.24, 0.09, this.tex.solid('#7c5534', 0.72), -1.04, 0.12, zp(ez));
    }
    addBoxMesh(this.exteriorGroup, 0.5, 0.14, 1.2, this.tex.solid('#b4bcc4', 0.88), -1.28, 0.07, zp(2.2), false, true);

    // --- 7. Full Compound Wall FLUSH TO ALL FOUR ROADS (zero green strip & zero road overlap!) ---
    // Exact world transform from layout placement (30.5, 0, -0.4) + houseLocalGroup (5.4, 0, -4.4, rotY=-pi/2):
    // worldX = 27.5 + zPlan, worldZ = -4.8 + localX
    // road_lane_z_22 east edge = 24.05 (curb 24.17) => cFrontZ = -3.22 (wall center 24.28)
    // road_lane_z_44 west edge = 41.95 (curb 41.83) => cBackZ  = 14.22 (wall center 41.72)
    // road_main_x   south edge = -8.00 (curb -7.87) => cMinX   = -2.96 (wall center -7.76)
    // road_mid_x    north edge =  7.95 (curb  7.83) => cMaxX   = 12.52 (wall center  7.72)
    const cMinX = -2.96;
    const cMaxX = 12.52;
    const cFrontZ = -3.22;
    const cBackZ = 14.22;
    const wallH = 1.24;
    const wallT = 0.22;
    const blockCapMat = this.tex.solid('#b3becc', 0.85);
    const curbConcreteMat = this.tex.solid('#c8c5bc', 0.9);

    const addCompoundWallSeg = (x1: number, zPlan1: number, x2: number, zPlan2: number) => {
      const len = Math.hypot(x2 - x1, zPlan2 - zPlan1);
      if (len < 0.05) return;
      const mx = (x1 + x2) * 0.5;
      const mz = (zPlan1 + zPlan2) * 0.5;
      const wallMat = this.tex.getMaterial('concreteBlockDiamond', len, wallH);
      const isAlongX = Math.abs(x2 - x1) >= Math.abs(zPlan2 - zPlan1);
      const bw = isAlongX ? len : wallT;
      const bd = isAlongX ? wallT : len;
      addBoxMesh(this.compoundGroup, bw, wallH, bd, wallMat, mx, wallH * 0.5, zp(mz));
      addBoxMesh(this.compoundGroup, bw + 0.04, 0.06, bd + 0.04, blockCapMat, mx, wallH + 0.03, zp(mz));
      this.addExtCollider(mx - bw * 0.5, mx + bw * 0.5, 0, wallH + 0.15, mz - bd * 0.5, mz + bd * 0.5);
    };

    // Concrete drainage gutter / curb aprons outside all 4 walls so road asphalt meets compound wall with zero green gap
    addBoxMesh(this.exteriorGroup, cMaxX - cMinX + 0.44, 0.04, 0.28, curbConcreteMat, (cMinX + cMaxX) * 0.5, 0.02, zp(cFrontZ - 0.16), false, true);
    addBoxMesh(this.exteriorGroup, cMaxX - cMinX + 0.44, 0.04, 0.28, curbConcreteMat, (cMinX + cMaxX) * 0.5, 0.02, zp(cBackZ + 0.16), false, true);
    addBoxMesh(this.exteriorGroup, 0.28, 0.04, cBackZ - cFrontZ + 0.44, curbConcreteMat, cMinX - 0.16, 0.02, zp((cFrontZ + cBackZ) * 0.5), false, true);
    addBoxMesh(this.exteriorGroup, 0.28, 0.04, cBackZ - cFrontZ + 0.44, curbConcreteMat, cMaxX + 0.16, 0.02, zp((cFrontZ + cBackZ) * 0.5), false, true);

    // Generous 1.45m front gate opening aligned with front door (x 7.88..9.33)
    addCompoundWallSeg(cMinX, cFrontZ, 7.88, cFrontZ);
    addCompoundWallSeg(9.33, cFrontZ, cMaxX, cFrontZ);
    addCompoundWallSeg(cMinX, cFrontZ, cMinX, cBackZ);
    addCompoundWallSeg(cMaxX, cFrontZ, cMaxX, cBackZ);
    addCompoundWallSeg(cMinX, cBackZ, cMaxX, cBackZ);

    // Gatepost Nameplate ("野比") & Steel Mail Slot right of gate (REF1 & REF2)
    addBoxMesh(this.compoundGroup, 0.25, 0.14, 0.03, this.tex.getMaterial('nameplate', 0.25, 0.14), 9.75, 0.96, zp(cFrontZ - 0.12), false, false);
    addBoxMesh(this.compoundGroup, 0.36, 0.075, 0.05, this.tex.solid('#5d6875', 0.4, 0.55), 9.75, 0.78, zp(cFrontZ - 0.12), false, false);
    addBoxMesh(this.compoundGroup, 0.3, 0.025, 0.06, this.tex.solid('#262b33', 0.5), 9.75, 0.78, zp(cFrontZ - 0.13), false, false);

    // Animated Swing Navy Iron Gate (1.35m wide)
    const gatePivot = new THREE.Group();
    gatePivot.position.set(7.92, 0.04, zp(cFrontZ));
    this.compoundGroup.add(gatePivot);
    this.gatePivot = gatePivot;
    const navyIron = this.tex.solid('#2e4d6b', 0.42, 0.6);
    addBoxMesh(gatePivot, 1.36, 0.05, 0.05, navyIron, 0.68, 1.08, 0);
    addBoxMesh(gatePivot, 1.36, 0.05, 0.05, navyIron, 0.68, 0.08, 0);
    addBoxMesh(gatePivot, 0.05, 1.08, 0.05, navyIron, 0.025, 0.56, 0);
    addBoxMesh(gatePivot, 0.05, 1.08, 0.05, navyIron, 1.34, 0.56, 0);
    for (let gx = 0.16; gx < 1.28; gx += 0.12) {
      addBoxMesh(gatePivot, 0.024, 0.98, 0.024, navyIron, gx, 0.58, 0, false, false);
    }
    this.gateColliderIdx = this.addExtCollider(7.88, 9.33, 0, 1.25, cFrontZ - 0.16, cFrontZ + 0.16);

    // Full Lush Green Lawn Plot strictly INSIDE compound walls + Concrete Entrance Path right to the street curb
    addBoxMesh(
      this.exteriorGroup,
      cMaxX - cMinX - 0.22,
      0.03,
      cBackZ - cFrontZ - 0.22,
      this.tex.solid('#79b05d', 0.92),
      (cMinX + cMaxX) * 0.5,
      0.015,
      zp((cFrontZ + cBackZ) * 0.5),
      false,
      true
    );
    addBoxMesh(this.exteriorGroup, 1.7, 0.05, 3.45, curbConcreteMat, 8.6, 0.025, zp(-1.62), false, true);

    // --- 8. Garden Trees, Conical Shrub, Oleander, Hydrangeas & Street-Lamp Pole (REF1 & REF2) ---
    const shrubMatA = this.tex.solid('#3f8c4a', 0.8);
    const shrubMatB = this.tex.solid('#54a657', 0.8);
    const coneShrub = new THREE.Mesh(new THREE.ConeGeometry(0.56, 1.8, 10), shrubMatA);
    coneShrub.position.set(7.25, 0.92, zp(-2.1));
    coneShrub.castShadow = true;
    this.exteriorGroup.add(coneShrub);
    const coneTop = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 1), shrubMatB);
    coneTop.position.set(7.25, 1.48, zp(-2.1));
    this.exteriorGroup.add(coneTop);

    // Tall leafy 5m tree on front-left inside the yard
    const trunkMat = this.tex.solid('#6e4e35', 0.84);
    const treeTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.26, 2.4, 8), trunkMat);
    treeTrunk.position.set(-1.55, 1.2, zp(-2.3));
    treeTrunk.castShadow = true;
    this.exteriorGroup.add(treeTrunk);
    for (const [ox, oy, oz, r, light] of [
      [-1.55, 3.35, -2.3, 1.45, false],
      [-0.85, 2.95, -2.0, 1.05, true],
      [-2.15, 3.05, -2.5, 1.0, true],
      [-1.45, 4.35, -2.2, 1.05, true],
    ] as Array<[number, number, number, number, boolean]>) {
      const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), light ? shrubMatB : shrubMatA);
      puff.position.set(ox, oy, zp(oz));
      puff.castShadow = true;
      this.exteriorGroup.add(puff);
    }

    // White-flowering oleander bush right of gate
    for (const [ox, oy, oz, r] of [
      [10.55, 1.35, -2.1, 0.95],
      [11.2, 1.15, -1.7, 0.78],
      [10.05, 1.75, -1.6, 0.72],
    ] as Array<[number, number, number, number]>) {
      const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), shrubMatB);
      bush.position.set(ox, oy, zp(oz));
      bush.castShadow = true;
      this.exteriorGroup.add(bush);
    }
    const whiteFlowerMat = this.tex.solid('#f7f5ec', 0.7);
    for (let i = 0; i < 14; i++) {
      const f = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 6), whiteFlowerMat);
      const a = i * 1.5;
      f.position.set(10.55 + Math.cos(a) * 0.75, 1.1 + (i % 4) * 0.25, zp(-1.9 + Math.sin(a) * 0.6));
      this.exteriorGroup.add(f);
    }

    // Hydrangea garden along left engawa + backyard shrubs
    const hydBlue = this.tex.solid('#7c9ce0', 0.78);
    const hydPink = this.tex.solid('#d98cb8', 0.78);
    for (let i = 0; i < 5; i++) {
      const bz = 0.8 + i * 0.85;
      const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.38, 1), shrubMatA);
      bush.position.set(-2.3, 0.35, zp(bz));
      this.exteriorGroup.add(bush);
      const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), i % 2 === 0 ? hydBlue : hydPink);
      bloom.position.set(-2.15, 0.58, zp(bz));
      this.exteriorGroup.add(bloom);
    }

    // Concrete Utility Pole + Grey Angled Street Lamp tucked neatly inside front-right wall corner (REF2)
    const poleMat = this.tex.solid('#a7aeb8', 0.85);
    const poleMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 7.6, 10), poleMat);
    poleMesh.position.set(11.8, 3.8, zp(cFrontZ - 0.14));
    poleMesh.castShadow = true;
    this.exteriorGroup.add(poleMesh);
    const lampArm = addBoxMesh(this.exteriorGroup, 0.12, 0.12, 1.05, this.tex.solid('#8e98a4', 0.45, 0.35), 11.8, 5.25, zp(cFrontZ - 0.56));
    lampArm.rotation.x = -0.52;
    const streetLampGlow = this.tex.solid('#fff2cc', 0.3, 0, { emissive: '#ffdf96', emissiveIntensity: 0.35 });
    this.lampGlowMats.push(streetLampGlow);
    addBoxMesh(this.exteriorGroup, 0.16, 0.05, 0.36, streetLampGlow, 11.8, 5.42, zp(cFrontZ - 0.9), false, false);
  }

  private addExteriorWindow(
    parent: THREE.Object3D,
    cx: number,
    cy: number,
    cz: number,
    w: number,
    h: number,
    glassMat: THREE.Material,
    alumMat: THREE.Material,
    awningMat: THREE.Material,
    hasAwning: boolean,
    shutterSide?: 'left' | 'right',
    curtainColor = '#66a469'
  ): void {
    // Deep recessed outer casing + exterior aluminum sill
    addBoxMesh(parent, w + 0.12, 0.07, 0.16, alumMat, cx, cy + h * 0.5 + 0.01, cz + 0.02, false, false);
    addBoxMesh(parent, w + 0.14, 0.08, 0.19, alumMat, cx, cy - h * 0.5 - 0.01, cz + 0.03, false, false);
    addBoxMesh(parent, 0.07, h + 0.06, 0.16, alumMat, cx - w * 0.5 - 0.01, cy, cz + 0.02, false, false);
    addBoxMesh(parent, 0.07, h + 0.06, 0.16, alumMat, cx + w * 0.5 + 0.01, cy, cz + 0.02, false, false);

    // Subtle shadowed room interior + pleated curtains visible behind the glass (adds real depth!)
    const roomBackMat = this.tex.solid('#4b5359', 0.92);
    const curtainMat = this.tex.solid(curtainColor, 0.85);
    addBoxMesh(parent, w - 0.06, h - 0.06, 0.02, roomBackMat, cx, cy, cz - 0.02, false, false);
    addBoxMesh(parent, w * 0.2, h - 0.08, 0.025, curtainMat, cx - w * 0.36, cy, cz - 0.005, false, false);
    addBoxMesh(parent, w * 0.2, h - 0.08, 0.025, curtainMat, cx + w * 0.36, cy, cz - 0.005, false, false);

    // Two stepped overlapping sliding aluminum sashes (back sash left, front sash right)
    const sashW = w * 0.51;
    const sashH = h - 0.08;
    const addSash = (sx: number, sz: number) => {
      addBoxMesh(parent, sashW, 0.04, 0.035, alumMat, sx, cy + sashH * 0.5 - 0.02, sz, false, false);
      addBoxMesh(parent, sashW, 0.04, 0.035, alumMat, sx, cy - sashH * 0.5 + 0.02, sz, false, false);
      addBoxMesh(parent, 0.04, sashH, 0.035, alumMat, sx - sashW * 0.5 + 0.02, cy, sz, false, false);
      addBoxMesh(parent, 0.04, sashH, 0.035, alumMat, sx + sashW * 0.5 - 0.02, cy, sz, false, false);
      addBoxMesh(parent, sashW - 0.04, 0.028, 0.025, alumMat, sx, cy + 0.04, sz, false, false);
      addBoxMesh(parent, sashW - 0.06, sashH - 0.06, 0.012, glassMat, sx, cy, sz, false, false);
    };
    addSash(cx - w * 0.245, cz + 0.022);
    addSash(cx + w * 0.245, cz + 0.052);
    // Silver crescent lock latch on center meeting rail
    addBoxMesh(parent, 0.03, 0.09, 0.02, this.tex.solid('#d7dde3', 0.25, 0.8), cx, cy + 0.04, cz + 0.072, false, false);

    if (hasAwning) {
      const aw = addBoxMesh(parent, w + 0.24, 0.06, 0.4, awningMat, cx, cy + h * 0.5 + 0.13, cz + 0.18);
      aw.rotation.x = 0.28;
    }
    if (shutterSide) {
      const sx = shutterSide === 'left' ? cx - w * 0.5 - 0.38 : cx + w * 0.5 + 0.38;
      addBoxMesh(parent, 0.7, h + 0.08, 0.08, this.tex.getMaterial('louverWood', 0.7, h + 0.08), sx, cy, cz + 0.06);
      addBoxMesh(parent, 0.74, 0.05, 0.1, this.tex.solid('#9e7548', 0.7), sx, cy + h * 0.5 + 0.06, cz + 0.06, false, false);
      addBoxMesh(parent, 0.74, 0.05, 0.1, this.tex.solid('#9e7548', 0.7), sx, cy - h * 0.5 - 0.06, cz + 0.06, false, false);
    }
  }

  public setQuality(quality: QualityPreset): void {
    if (this.quality === quality) return;
    this.quality = quality;
    this.applyShadowFlags();
  }

  private applyShadowFlags(): void {
    const shadowsOn = this.quality !== 'low';
    this.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
        obj.castShadow = shadowsOn;
      }
    });
  }

  public setTimeOfDay(phase: TimeOfDayPhase): void {
    this.nightMode = phase === 'night';
    const winGlow = phase === 'night' ? 0.95 : phase === 'dusk' ? 0.48 : 0.0;
    const lampGlow = phase === 'night' ? 1.65 : phase === 'dusk' ? 0.95 : 0.35;
    for (const m of this.exteriorWindowMats) {
      m.emissive.set(phase === 'dusk' ? '#ffbb73' : '#ffdca0');
      m.emissiveIntensity = winGlow;
    }
    for (const m of this.lampGlowMats) {
      m.emissiveIntensity = lampGlow;
    }
  }

  public setNightMode(night: boolean): void {
    this.setTimeOfDay(night ? 'night' : 'day');
  }

  public isNightMode(): boolean {
    return this.nightMode;
  }

  public consumeCollidersDirty(): boolean {
    const d = this.collidersDirty;
    this.collidersDirty = false;
    return d;
  }

  public getFrontDoorWorldPos(): THREE.Vector3 {
    this.houseLocalGroup.updateMatrixWorld(true);
    return new THREE.Vector3(8.5, 1.0, zp(-0.2)).applyMatrix4(this.houseLocalGroup.matrixWorld);
  }

  public getBackDoorWorldPos(): THREE.Vector3 {
    this.houseLocalGroup.updateMatrixWorld(true);
    return new THREE.Vector3(7.65, 1.0, zp(8.95)).applyMatrix4(this.houseLocalGroup.matrixWorld);
  }

  public getSpawnOutsideDoorPos(): { x: number; z: number; yaw: number } {
    this.houseLocalGroup.updateMatrixWorld(true);
    const p = new THREE.Vector3(8.6, 0, zp(-1.25)).applyMatrix4(this.houseLocalGroup.matrixWorld);
    return { x: p.x, z: p.z, yaw: -Math.PI / 2 }; // facing West toward road/gate
  }

  public getSpawnOutsideBackDoorPos(): { x: number; z: number; yaw: number } {
    this.houseLocalGroup.updateMatrixWorld(true);
    const p = new THREE.Vector3(8.65, 0, zp(8.95)).applyMatrix4(this.houseLocalGroup.matrixWorld);
    return { x: p.x, z: p.z, yaw: 0 }; // facing into backyard garden
  }

  public getWorldColliders(): ColliderBox[] {
    this.houseLocalGroup.updateMatrixWorld(true);
    const mat = this.houseLocalGroup.matrixWorld;
    const out: ColliderBox[] = [];

    for (let i = 0; i < this.exteriorColliders.length; i++) {
      if (!this.exteriorColliders[i].enabled) continue;
      const b = this.exteriorColliders[i].box;
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      const xs = [b.minX, b.maxX];
      const ys = [b.minY, b.maxY];
      const zs = [b.minZ, b.maxZ];
      for (let xi = 0; xi < 2; xi++) {
        for (let yi = 0; yi < 2; yi++) {
          for (let zi = 0; zi < 2; zi++) {
            this.tmpVec.set(xs[xi], ys[yi], zs[zi]).applyMatrix4(mat);
            if (this.tmpVec.x < minX) minX = this.tmpVec.x;
            if (this.tmpVec.x > maxX) maxX = this.tmpVec.x;
            if (this.tmpVec.y < minY) minY = this.tmpVec.y;
            if (this.tmpVec.y > maxY) maxY = this.tmpVec.y;
            if (this.tmpVec.z < minZ) minZ = this.tmpVec.z;
            if (this.tmpVec.z > maxZ) maxZ = this.tmpVec.z;
          }
        }
      }
      out.push({ minX, maxX, minY, maxY, minZ, maxZ });
    }
    return out;
  }

  public findNearestInteractable(playerWorldPos: THREE.Vector3): NobitaInteractable | null {
    const doorWp = this.getFrontDoorWorldPos();
    const dist = Math.hypot(playerWorldPos.x - doorWp.x, playerWorldPos.z - doorWp.z);
    if (dist <= 2.6) {
      return {
        id: 'nobita_enter_door',
        prompt: "Enter Nobita's House",
        message: "Entering Nobita's House...",
        worldPos: doorWp,
        radius: 2.6,
        action: 'enterHouse',
      };
    }
    const backWp = this.getBackDoorWorldPos();
    const backDist = Math.hypot(playerWorldPos.x - backWp.x, playerWorldPos.z - backWp.z);
    if (backDist <= 2.4) {
      return {
        id: 'nobita_enter_back_door',
        prompt: "Enter Nobita's Rear Annex",
        message: "Entering via the back door...",
        worldPos: backWp,
        radius: 2.4,
        action: 'enterHouse',
      };
    }
    return null;
  }

  public update(dt: number, _elapsed: number, playerWorldPos: THREE.Vector3): void {
    if (!this.gatePivot) return;
    this.houseLocalGroup.updateMatrixWorld(true);
    this.invHouseMatrix.copy(this.houseLocalGroup.matrixWorld).invert();
    const playerLocal = this.tmpVec.copy(playerWorldPos).applyMatrix4(this.invHouseMatrix);

    const horizDist = Math.hypot(playerLocal.x - this.gateLocalCenter.x, playerLocal.z - this.gateLocalCenter.z);
    const prevGateTarget = this.gateTarget;
    if (horizDist <= 2.4) this.gateTarget = 1;
    else if (horizDist > 3.8) this.gateTarget = 0;
    if (this.gateTarget !== prevGateTarget) {
      const gateWorldPos = this.gateLocalCenter.clone().applyMatrix4(this.houseLocalGroup.matrixWorld);
      audioEngine.playSfx('door_hinge', gateWorldPos, 0.7, GAME_CONFIG.noiseRadii.hingeDoor);
    }

    if (Math.abs(this.gateCurrent - this.gateTarget) > 0.001) {
      const step = dt / 0.3;
      this.gateCurrent =
        this.gateCurrent < this.gateTarget
          ? Math.min(this.gateTarget, this.gateCurrent + step)
          : Math.max(this.gateTarget, this.gateCurrent - step);
      const eased = this.gateCurrent * this.gateCurrent * (3 - 2 * this.gateCurrent);
      this.gatePivot.rotation.y = eased * Math.PI * 0.52;

      if (this.gateColliderIdx >= 0) {
        const shouldCollide = this.gateCurrent < 0.45;
        if (this.exteriorColliders[this.gateColliderIdx].enabled !== shouldCollide) {
          this.exteriorColliders[this.gateColliderIdx].enabled = shouldCollide;
          this.collidersDirty = true;
        }
      }
    }
  }

  public getExteriorPreviewPose(preset: 'ref1' | 'ref2'): NobitaPreviewPose {
    this.houseLocalGroup.updateMatrixWorld(true);
    const toWorld = (x: number, y: number, zPlan: number) =>
      new THREE.Vector3(x, y, zp(zPlan)).applyMatrix4(this.houseLocalGroup.matrixWorld);
    if (preset === 'ref1') {
      return {
        id: 'ref1',
        label: 'REF1 · Front Exterior',
        position: toWorld(5.8, 2.3, -9.2),
        lookAt: toWorld(5.0, 2.7, 0.5),
        fov: 46,
        isInterior: false,
        requiresCutaway: false,
      };
    }
    return {
      id: 'ref2',
      label: 'REF2 · Front-Right Corner',
      position: toWorld(14.2, 2.6, -8.6),
      lookAt: toWorld(6.0, 2.8, 2.2),
      fov: 46,
      isInterior: false,
      requiresCutaway: false,
    };
  }

  public dispose(): void {
    this.tex.dispose();
  }
}
