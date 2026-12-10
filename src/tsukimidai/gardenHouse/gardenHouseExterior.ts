import * as THREE from 'three';
import { ColliderBox } from '../config';
import { MaterialLibrary } from '../materials';
import { QualityPreset } from '../main';
import { GAME_CONFIG } from '../../config/gameConfig';
import { NAMES } from '../../config/names';
import { audioEngine } from '../../systems/audioEngine';
import { Interactable } from '../../systems/interactable';
import { HidingSpotDef } from '../../systems/propInteractionSystem';
import { createGardenHouseTextures, GardenHouseTextureSet } from './gardenHouseTextures';
import { applyAnimeCelShadingToSubtree, makeAnimeToonMaterial } from '../shared/animeCelShading';
import { batchStaticSubtree } from '../shared/staticSceneBatcher';

interface ExteriorKnockablePot {
  id: string;
  label: string;
  mesh: THREE.Group;
  homePos: THREE.Vector3;
  velocity: THREE.Vector3;
  angVel: THREE.Vector3;
  floorY: number;
  sleeping: boolean;
  knocked: boolean;
}

/**
 * The Garden House (House 2, id: 'house2_garden') Exterior & Garden System.
 * Rebuilt element-by-element to match REF-S1:
 * - 14.0 m compound width (Left Wing 3 m, Main Block 7 m, Right Wing 4 m; depth 9 m)
 * - Pale mint-green plaster (#bfe0cc) with subtle water-stain streaks; bluer-green right wing (#a9d3c4)
 * - Terracotta/orange clay tile gable roof (#c8643c) with ridge perpendicular to road, darker ridge cap, tan bargeboards
 * - 2F navy-framed 2x2 windows (#2d4a8a) with pale-green open shutters (0.5x1.3 m) & orange tile awnings (0.25 m deep)
 * - Salmon-red entrance door (#d9686a) with small glass pane, metal handle, vertical-slat wood panels, navy transom, orange canopy & 2 stone steps
 * - Fieldstone (0.55 m) + yellow-cream plaster (0.40 m) compound wall, stone gate pillars (0.45 m, 1.3 m high), dark-blue iron gate (0.8 m), white neighbor wall on right
 * - Cone cypress (2.4 m), rounded bush (1.4 m), big leafy tree far right (6 m), hedge far left, concrete utility pole + cross-arm + wires on left
 * - Flower beds moved strictly behind the wall on the side/rear garden; rear lean-to annex + Back Door, Engawa exit, greenhouse nook, locked Garden Shed (#9), pond, bird bath & wind chimes preserved.
 */
export class GardenHouseExteriorSystem {
  public readonly group = new THREE.Group();
  public readonly localColliders: ColliderBox[] = [];

  private texSet: GardenHouseTextureSet;
  private quality: QualityPreset;
  private readonly mintWallMat: THREE.MeshStandardMaterial;
  private readonly rightWingWallMat: THREE.MeshStandardMaterial;
  private readonly yellowWallMat: THREE.MeshStandardMaterial;
  private readonly fieldstoneMat: THREE.MeshStandardMaterial;
  private readonly clayRoofMat: THREE.MeshStandardMaterial;
  private readonly woodSlatMat: THREE.MeshStandardMaterial;

  private readonly gatePivot = new THREE.Group();
  private gateOpen = false;
  private gateLerp = 0;

  private readonly shedDoorPivot = new THREE.Group();
  private shedUnlocked = false;
  private shedOpen = false;
  private shedLerp = 0;
  private shedShakeTimer = 0;
  private collidersDirty = false;

  private readonly windChimePivots: THREE.Group[] = [];
  private chimeAmbientTimer = 5.0;

  private readonly pots: ExteriorKnockablePot[] = [];
  private wateringCanMesh: THREE.Group | null = null;
  private wateringCanTipped = false;

  private readonly posterCanvasTex: THREE.CanvasTexture | null;

  // Compound & Facade reference constants (House-local, +Z faces the street)
  public static readonly COMPOUND_WIDTH = 14.0;
  public static readonly FRONT_WALL_Z = 6.55;
  public static readonly MAIN_FRONT_Z = 3.25;
  public static readonly MAIN_BACK_Z = -5.75; // depth = 9.0 m

  // Local coordinates of the 3 House 2 exterior entry doors (aligned with Blueprint 1A & 1C)
  private readonly frontDoorLocal = new THREE.Vector3(-2.35, 1.05, 3.34);
  private readonly backDoorLocal = new THREE.Vector3(4.62, 1.05, -2.05);
  private readonly engawaDoorLocal = new THREE.Vector3(-4.62, 1.05, 0.25);

  private readonly frontOutsideLocal = new THREE.Vector3(-2.35, 0.0, 4.95);
  private readonly backOutsideLocal = new THREE.Vector3(5.65, 0.0, -2.05);
  private readonly engawaOutsideLocal = new THREE.Vector3(-5.65, 0.0, 0.25);

  // Shed hiding spot (Hiding Spot #9) in local coords (rear-west yard)
  private readonly shedHideLocalTrigger = new THREE.Vector3(-4.65, 0.9, -4.45);
  private readonly shedHideLocalCam = new THREE.Vector3(-5.65, 1.18, -4.45);
  private readonly shedHideLocalExit = new THREE.Vector3(-4.35, 0.0, -4.45);

  constructor(_mats: MaterialLibrary, quality: QualityPreset = 'medium') {
    this.group.name = 'garden_house_exterior';
    this.quality = quality;
    this.texSet = createGardenHouseTextures(quality);

    // =========================================================================
    // MATERIALS (Minamoto Residence Blueprint 1C — warm yellow-beige plaster, orange-yellow tiles, dark brown trim)
    // =========================================================================
    const mintWallMat = makeAnimeToonMaterial({
      color: this.texSet.beigePlaster ? '#ffffff' : '#f4e3b8',
      map: this.texSet.beigePlaster,
    });
    const rightWingWallMat = makeAnimeToonMaterial({
      color: this.texSet.beigePlaster ? '#ffffff' : '#eed8a8',
      map: this.texSet.beigePlaster,
    });
    const yellowWallMat = makeAnimeToonMaterial({
      color: this.texSet.concreteBlock ? '#ffffff' : '#cfd4cf',
      map: this.texSet.concreteBlock,
    });
    const fieldstoneMat = makeAnimeToonMaterial({
      color: this.texSet.concreteBlock ? '#ffffff' : '#c6cbc6',
      map: this.texSet.concreteBlock,
    });
    const clayRoofMat = makeAnimeToonMaterial({
      color: this.texSet.orangeYellowTiles ? '#ffffff' : '#e59a44',
      map: this.texSet.orangeYellowTiles,
      bumpMap: this.texSet.clayTilesBump,
      bumpScale: 0.025,
    });
    const ridgeCapMat = new THREE.MeshStandardMaterial({ color: '#b56724', roughness: 0.58 });
    const bargeboardMat = new THREE.MeshStandardMaterial({ color: '#593e2b', roughness: 0.72 });
    const navyFrameMat = new THREE.MeshStandardMaterial({ color: '#593e2b', roughness: 0.55, metalness: 0.08 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: '#b8e0f6',
      roughness: 0.12,
      metalness: 0.1,
      clearcoat: 0.72,
      clearcoatRoughness: 0.12,
    });
    const reflectionMat = new THREE.MeshBasicMaterial({
      color: '#f2faff',
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    const salmonDoorMat = new THREE.MeshStandardMaterial({ color: '#865836', roughness: 0.58 });
    const darkFrameMat = new THREE.MeshStandardMaterial({ color: '#563c29', roughness: 0.74 });
    const woodSlatMat = makeAnimeToonMaterial({
      color: this.texSet.woodSlats ? '#ffffff' : '#856044',
      map: this.texSet.woodSlats,
      bumpMap: this.texSet.woodSlatsBump,
      bumpScale: 0.02,
    });
    this.mintWallMat = mintWallMat;
    this.rightWingWallMat = rightWingWallMat;
    this.yellowWallMat = yellowWallMat;
    this.fieldstoneMat = fieldstoneMat;
    this.clayRoofMat = clayRoofMat;
    this.woodSlatMat = woodSlatMat;
    const whitePlasterMat = new THREE.MeshStandardMaterial({ color: '#f4f6f2', roughness: 0.8 });
    const stoneCapMat = new THREE.MeshStandardMaterial({ color: '#bcb7ac', roughness: 0.84 });
    const concreteMat = new THREE.MeshStandardMaterial({ color: '#cccac2', roughness: 0.86 });
    const darkStoneMat = new THREE.MeshStandardMaterial({ color: '#82807a', roughness: 0.86 });
    const metalMat = new THREE.MeshStandardMaterial({ color: '#788690', roughness: 0.34, metalness: 0.68 });
    const ironGateMat = new THREE.MeshStandardMaterial({ color: '#32508a', roughness: 0.42, metalness: 0.52 });
    const cedarMat = new THREE.MeshStandardMaterial({ color: '#b48c60', roughness: 0.78 });
    const darkWoodMat = new THREE.MeshStandardMaterial({ color: '#6b4f3a', roughness: 0.78 });
    const terracottaMat = new THREE.MeshStandardMaterial({ color: '#d06c42', roughness: 0.8 });
    const soilMat = new THREE.MeshStandardMaterial({ color: '#6c513a', roughness: 0.92 });
    const grassMat = new THREE.MeshStandardMaterial({ color: '#88bc64', roughness: 0.9 });
    const pathConcreteMat = new THREE.MeshStandardMaterial({ color: '#dcd6ca', roughness: 0.88 });

    // =========================================================================
    // 0. COMPOUND GROUND BASE (14.0 m wide x 14.1 m deep)
    // =========================================================================
    const yardFloor = new THREE.Mesh(new THREE.BoxGeometry(14.0, 0.06, 14.1), grassMat);
    yardFloor.position.set(0, 0.01, -0.5);
    yardFloor.receiveShadow = true;
    this.group.add(yardFloor);

    // Front concrete approach path aligned straight from front gate to left-center wooden front door (Blueprint 1C)
    const frontPath = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.07, 3.6), pathConcreteMat);
    frontPath.position.set(-2.35, 0.018, 4.95);
    frontPath.receiveShadow = true;
    this.group.add(frontPath);

    // =========================================================================
    // 1. MAIN 2-STOREY SUBURBAN HOUSE BODY (Blueprint 1C: 9.0 m wide x 8.0 m deep, yellow-beige plaster)
    // =========================================================================
    const mainW = 9.0; // x in [-4.5, +4.5]
    const mainD = 8.0; // z in [-4.75, +3.25]
    const mainH = 5.65;
    const backZ = GardenHouseExteriorSystem.MAIN_FRONT_Z - mainD; // -4.75
    const mainCenterZ = (GardenHouseExteriorSystem.MAIN_FRONT_Z + backZ) * 0.5; // -0.75

    const mainBody = new THREE.Mesh(new THREE.BoxGeometry(mainW, mainH, mainD), mintWallMat);
    mainBody.position.set(0, mainH * 0.5, mainCenterZ);
    mainBody.castShadow = true;
    mainBody.receiveShadow = true;
    this.group.add(mainBody);

    // Concrete foundation plinth
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(mainW + 0.12, 0.3, mainD + 0.12), concreteMat);
    plinth.position.set(0, 0.15, mainCenterZ);
    this.group.add(plinth);

    // Dark-brown horizontal timber belt course separating 1F & 2F (matching Blueprint 1C!)
    const beltTrim = new THREE.Mesh(new THREE.BoxGeometry(mainW + 0.08, 0.12, mainD + 0.08), darkFrameMat);
    beltTrim.position.set(0, 2.86, mainCenterZ);
    this.group.add(beltTrim);

    this.localColliders.push({
      minX: -mainW * 0.5,
      maxX: mainW * 0.5,
      minY: 0,
      maxY: mainH,
      minZ: backZ,
      maxZ: GardenHouseExteriorSystem.MAIN_FRONT_Z,
    });

    // Side Gable Pediment Triangles (ridge runs parallel to road along X, matching Blueprint 1C Front/Rear/Side views!)
    const gablePeakRise = 1.65; // Peak at y = 7.30 m
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-mainD * 0.5, 0);
    gableShape.lineTo(mainD * 0.5, 0);
    gableShape.lineTo(0, gablePeakRise);
    gableShape.closePath();
    const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: mainW, bevelEnabled: false });
    gableGeo.rotateY(Math.PI / 2);
    gableGeo.translate(-mainW * 0.5, mainH, mainCenterZ);
    const gableMesh = new THREE.Mesh(gableGeo, mintWallMat);
    gableMesh.castShadow = true;
    gableMesh.receiveShadow = true;
    this.group.add(gableMesh);

    // Main Gable Roof Slopes (front slope & rear slope, orange-yellow clay tiles, ridge parallel to road!)
    const roofAngle = Math.atan2(gablePeakRise, mainD * 0.5);
    const roofOverhangX = 0.55;
    const roofOverhangZ = 0.55;
    const slopeHalfRun = mainD * 0.5 + roofOverhangZ;
    const slopeLen = slopeHalfRun / Math.cos(roofAngle);
    const roofLenX = mainW + roofOverhangX * 2;
    const peakY = mainH + gablePeakRise + 0.14;

    const frontSlope = new THREE.Mesh(new THREE.BoxGeometry(roofLenX, 0.16, slopeLen), clayRoofMat);
    frontSlope.position.set(0, peakY - (slopeHalfRun * 0.5) * Math.tan(roofAngle), mainCenterZ + slopeHalfRun * 0.5);
    frontSlope.rotation.x = roofAngle;
    frontSlope.castShadow = true;
    frontSlope.receiveShadow = true;
    this.group.add(frontSlope);

    const rearSlope = new THREE.Mesh(new THREE.BoxGeometry(roofLenX, 0.16, slopeLen), clayRoofMat);
    rearSlope.position.set(0, peakY - (slopeHalfRun * 0.5) * Math.tan(roofAngle), mainCenterZ - slopeHalfRun * 0.5);
    rearSlope.rotation.x = -roofAngle;
    rearSlope.castShadow = true;
    rearSlope.receiveShadow = true;
    this.group.add(rearSlope);

    // Darker orange-brown ridge cap running along X at peak
    const ridgeCap = new THREE.Mesh(new THREE.BoxGeometry(roofLenX + 0.1, 0.22, 0.3), ridgeCapMat);
    ridgeCap.position.set(0, peakY + 0.08, mainCenterZ);
    this.group.add(ridgeCap);

    // Dark-brown bargeboards on left & right gable ends
    for (const bx of [-mainW * 0.5 - roofOverhangX, mainW * 0.5 + roofOverhangX]) {
      const bF = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, slopeLen + 0.06), bargeboardMat);
      bF.position.set(bx, peakY - (slopeHalfRun * 0.5) * Math.tan(roofAngle) - 0.02, mainCenterZ + slopeHalfRun * 0.5);
      bF.rotation.x = roofAngle;
      this.group.add(bF);
      const bR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, slopeLen + 0.06), bargeboardMat);
      bR.position.set(bx, peakY - (slopeHalfRun * 0.5) * Math.tan(roofAngle) - 0.02, mainCenterZ - slopeHalfRun * 0.5);
      bR.rotation.x = -roofAngle;
      this.group.add(bR);
    }

    // Full-width 1F Tiled Eaves Overhang (hisashi) on Front (+Z) & Rear (-Z), matching Blueprint 1C!
    const buildFullEave = (zFace: number, sign: 1 | -1) => {
      const eaveD = 0.85;
      const eave = new THREE.Mesh(new THREE.BoxGeometry(mainW + 0.8, 0.13, eaveD), clayRoofMat);
      eave.position.set(0, 2.95, zFace + sign * (eaveD * 0.45));
      eave.rotation.x = sign * 0.24;
      eave.castShadow = true;
      this.group.add(eave);
      const fascia = new THREE.Mesh(new THREE.BoxGeometry(mainW + 0.84, 0.09, 0.06), darkFrameMat);
      fascia.position.set(0, 2.83, zFace + sign * (eaveD - 0.02));
      this.group.add(fascia);
    };
    buildFullEave(GardenHouseExteriorSystem.MAIN_FRONT_Z, 1);
    buildFullEave(backZ, -1);

    // Rain gutters & downspouts
    const gutterMat = new THREE.MeshStandardMaterial({ color: '#6b675f', roughness: 0.7 });
    for (const gx of [-4.56, 4.56]) {
      const ds = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 5.5, 8), gutterMat);
      ds.position.set(gx, 2.75, GardenHouseExteriorSystem.MAIN_FRONT_Z + 0.02);
      this.group.add(ds);
    }

    // =========================================================================
    // 2. WINDOWS HELPER (Dark-brown frames + pale sky glass + optional pink/cream curtains inside!)
    // =========================================================================
    const pinkCurtainMat = new THREE.MeshStandardMaterial({
      color: this.texSet.pinkCurtain ? '#ffffff' : '#f7b8cf',
      ...(this.texSet.pinkCurtain ? { map: this.texSet.pinkCurtain } : {}),
      roughness: 0.84,
    });
    const creamCurtainMat = new THREE.MeshStandardMaterial({ color: '#f7efd8', roughness: 0.86 });

    const buildFramedWindow = (
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      cols: number,
      rows: number,
      rotY = 0,
      curtainKind: 'none' | 'pink' | 'cream' = 'none'
    ): THREE.Group => {
      const wg = new THREE.Group();
      wg.position.set(x, y, z);
      wg.rotation.y = rotY;
      const t = 0.075;
      const d = 0.1;
      const top = new THREE.Mesh(new THREE.BoxGeometry(w, t, d), navyFrameMat);
      top.position.y = h * 0.5 - t * 0.5;
      wg.add(top);
      const bot = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, t * 1.15, d + 0.04), navyFrameMat);
      bot.position.y = -h * 0.5 + t * 0.5;
      wg.add(bot);
      const left = new THREE.Mesh(new THREE.BoxGeometry(t, h, d), navyFrameMat);
      left.position.x = -w * 0.5 + t * 0.5;
      wg.add(left);
      const right = new THREE.Mesh(new THREE.BoxGeometry(t, h, d), navyFrameMat);
      right.position.x = w * 0.5 - t * 0.5;
      wg.add(right);

      if (curtainKind !== 'none') {
        const cMat = curtainKind === 'pink' ? pinkCurtainMat : creamCurtainMat;
        const cW = (w - t * 2) * 0.34;
        for (const sx of [-1, 1]) {
          const drape = new THREE.Mesh(new THREE.PlaneGeometry(cW, h - t * 1.6), cMat);
          drape.position.set(sx * ((w - t * 2) * 0.5 - cW * 0.5), 0, 0.005);
          wg.add(drape);
        }
      }

      const pane = new THREE.Mesh(new THREE.PlaneGeometry(w - t * 1.4, h - t * 1.4), glassMat);
      pane.position.z = 0.016;
      wg.add(pane);
      const refl = new THREE.Mesh(new THREE.PlaneGeometry((w - t * 2) * 0.32, h - t * 2), reflectionMat);
      refl.position.set(-w * 0.14, 0, 0.022);
      refl.rotation.z = -0.18;
      wg.add(refl);

      for (let c = 1; c < cols; c++) {
        const mx = -w * 0.5 + (w * c) / cols;
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.048, h - t, 0.06), navyFrameMat);
        bar.position.set(mx, 0, 0.024);
        wg.add(bar);
      }
      for (let r = 1; r < rows; r++) {
        const my = -h * 0.5 + (h * r) / rows;
        const bar = new THREE.Mesh(new THREE.BoxGeometry(w - t, 0.048, 0.06), navyFrameMat);
        bar.position.set(0, my, 0.024);
        wg.add(bar);
      }
      this.group.add(wg);
      return wg;
    };

    const frontZ = GardenHouseExteriorSystem.MAIN_FRONT_Z + 0.02;

    // =========================================================================
    // 3. FRONT FACADE (Garden Side — Blueprint 1C)
    // =========================================================================
    // 2F Front Left: Shizuka's Bedroom window with pastel-pink curtains!
    buildFramedWindow(-2.05, 4.22, frontZ, 2.15, 1.32, 2, 1, 0, 'pink');
    // 2F Front Right: Wide bedroom/living upper window with warm cream curtains
    buildFramedWindow(2.05, 4.22, frontZ, 2.15, 1.32, 2, 1, 0, 'cream');

    // 1F Front Left-Center: Warm Wooden Entrance Door (Blueprint 1C)
    const porchX = -2.35;
    const porchZ = GardenHouseExteriorSystem.MAIN_FRONT_Z;
    const doorSurround = new THREE.Mesh(new THREE.BoxGeometry(1.38, 2.26, 0.14), darkFrameMat);
    doorSurround.position.set(porchX, 1.28, porchZ + 0.02);
    this.group.add(doorSurround);
    const doorLeaf = new THREE.Mesh(new THREE.BoxGeometry(1.06, 2.08, 0.08), salmonDoorMat);
    doorLeaf.position.set(porchX, 1.22, porchZ + 0.07);
    doorLeaf.castShadow = true;
    this.group.add(doorLeaf);
    const doorGlassTrim = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.68, 0.03), darkFrameMat);
    doorGlassTrim.position.set(porchX, 1.62, porchZ + 0.105);
    this.group.add(doorGlassTrim);
    const doorGlassPane = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.56), glassMat);
    doorGlassPane.position.set(porchX, 1.62, porchZ + 0.125);
    this.group.add(doorGlassPane);
    const doorHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.12, 8), metalMat);
    doorHandle.rotation.z = Math.PI / 2;
    doorHandle.position.set(porchX + 0.34, 1.12, porchZ + 0.135);
    this.group.add(doorHandle);
    // Two concrete entrance steps
    const step1 = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.14, 0.66), concreteMat);
    step1.position.set(porchX, 0.07, porchZ + 0.45);
    this.group.add(step1);
    const step2 = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.14, 0.36), stoneCapMat);
    step2.position.set(porchX, 0.21, porchZ + 0.22);
    this.group.add(step2);

    // 1F Front Center & Right: Two wide sliding glass windows (Living Room / Tatami Room)
    buildFramedWindow(0.35, 1.48, frontZ, 2.05, 1.78, 2, 1, 0, 'cream');
    buildFramedWindow(2.95, 1.48, frontZ, 2.05, 1.78, 2, 1, 0, 'cream');

    // Framed Recital Poster neatly beside the porch (featured in Cutscene C3-2!)
    this.posterCanvasTex = this.createRecitalPosterTexture();
    const posterFrame = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.86, 0.045), darkWoodMat);
    posterFrame.position.set(-1.18, 1.54, porchZ + 0.03);
    this.group.add(posterFrame);
    const posterFace = new THREE.Mesh(
      new THREE.PlaneGeometry(0.52, 0.76),
      new THREE.MeshStandardMaterial({
        map: this.posterCanvasTex ?? undefined,
        color: this.posterCanvasTex ? '#ffffff' : '#f7f1df',
        roughness: 0.65,
      })
    );
    posterFace.position.set(-1.18, 1.54, porchZ + 0.056);
    this.group.add(posterFace);

    // =========================================================================
    // 4. BALCONY SIDE (West Face x = -4.5 — Blueprint 1C "Balcony Side"!)
    // =========================================================================
    const balcW = 1.25;
    const balcD = 4.4;
    const balcX = -mainW * 0.5 - balcW * 0.5;
    const balcZ = 0.25;
    const balcSlab = new THREE.Mesh(new THREE.BoxGeometry(balcW, 0.18, balcD), concreteMat);
    balcSlab.position.set(balcX, 3.24, balcZ);
    balcSlab.castShadow = true;
    this.group.add(balcSlab);
    // Dark-brown wooden balcony railing with vertical pickets
    const railY = 4.22;
    const railOuter = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, balcD), darkFrameMat);
    railOuter.position.set(-mainW * 0.5 - balcW + 0.05, railY, balcZ);
    this.group.add(railOuter);
    for (const endZ of [balcZ - balcD * 0.5 + 0.05, balcZ + balcD * 0.5 - 0.05]) {
      const endRail = new THREE.Mesh(new THREE.BoxGeometry(balcW, 0.08, 0.08), darkFrameMat);
      endRail.position.set(balcX, railY, endZ);
      this.group.add(endRail);
    }
    for (let i = 0; i <= 14; i++) {
      const pz = balcZ - balcD * 0.5 + 0.12 + (i * (balcD - 0.24)) / 14;
      const picket = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.92, 0.05), darkFrameMat);
      picket.position.set(-mainW * 0.5 - balcW + 0.05, 3.74, pz);
      this.group.add(picket);
    }
    // 2F Balcony sliding glass doors & 1F Tatami/Engawa sliding garden door below
    buildFramedWindow(-mainW * 0.5 - 0.02, 4.28, balcZ, 2.35, 1.92, 2, 1, -Math.PI / 2, 'pink');
    buildFramedWindow(-mainW * 0.5 - 0.02, 1.38, balcZ, 2.2, 1.98, 2, 1, -Math.PI / 2, 'cream');
    const engawaDeck = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.28, 2.6), cedarMat);
    engawaDeck.position.set(-mainW * 0.5 - 0.36, 0.14, balcZ);
    this.group.add(engawaDeck);

    // =========================================================================
    // 5. OPPOSITE SIDE (East Face x = +4.5 — Blueprint 1C "Opposite Side" + Kitchen Back Door!)
    // =========================================================================
    buildFramedWindow(mainW * 0.5 + 0.02, 4.22, -0.75, 1.85, 1.28, 2, 1, Math.PI / 2, 'cream');
    buildFramedWindow(mainW * 0.5 + 0.02, 1.48, 0.85, 1.95, 1.42, 2, 1, Math.PI / 2, 'cream');
    // East Kitchen Back Door (locked -> Garden Key, matches Blueprint 1A Kitchen east door!)
    const backDoorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.1, 1.06), darkFrameMat);
    backDoorFrame.position.set(mainW * 0.5 + 0.02, 1.05, -2.05);
    this.group.add(backDoorFrame);
    const backDoorLeaf = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.96, 0.92), cedarMat);
    backDoorLeaf.position.set(mainW * 0.5 + 0.06, 1.02, -2.05);
    this.group.add(backDoorLeaf);
    const backDoorKnob = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), metalMat);
    backDoorKnob.position.set(mainW * 0.5 + 0.12, 0.98, -1.73);
    this.group.add(backDoorKnob);
    const backStep = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.16, 1.2), concreteMat);
    backStep.position.set(mainW * 0.5 + 0.34, 0.08, -2.05);
    this.group.add(backStep);

    // =========================================================================
    // 6. REAR FACADE (z = -4.75 — Blueprint 1C "Rear View"!)
    // =========================================================================
    buildFramedWindow(-2.05, 4.22, backZ - 0.02, 1.85, 1.28, 2, 1, Math.PI, 'cream');
    buildFramedWindow(2.05, 4.22, backZ - 0.02, 1.85, 1.28, 2, 1, Math.PI, 'cream');
    buildFramedWindow(1.85, 1.48, backZ - 0.02, 2.1, 1.38, 2, 1, Math.PI, 'none'); // Kitchen rear window
    buildFramedWindow(-2.35, 1.82, backZ - 0.02, 1.05, 0.68, 2, 1, Math.PI, 'none'); // Bathroom high window
    buildFramedWindow(-0.35, 1.82, backZ - 0.02, 0.95, 0.68, 2, 1, Math.PI, 'none'); // Washroom window

    // =========================================================================
    // 7. NEAT LIGHT-GREY CONCRETE BLOCK GARDEN WALL (Blueprint 1C Front & Sides!)
    // =========================================================================
    const wallZ = GardenHouseExteriorSystem.FRONT_WALL_Z;
    const blockWallH = 1.08;
    const wallThick = 0.22;
    const addCompoundWallSeg = (x1: number, x2: number) => {
      const w = x2 - x1;
      const cx = (x1 + x2) * 0.5;
      const wall = new THREE.Mesh(new THREE.BoxGeometry(w, blockWallH, wallThick), yellowWallMat);
      wall.position.set(cx, blockWallH * 0.5, wallZ);
      wall.castShadow = true;
      wall.receiveShadow = true;
      this.group.add(wall);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.07, wallThick + 0.06), stoneCapMat);
      cap.position.set(cx, blockWallH + 0.035, wallZ);
      this.group.add(cap);

      this.localColliders.push({
        minX: x1,
        maxX: x2,
        minY: 0,
        maxY: blockWallH + 0.1,
        minZ: wallZ - wallThick * 0.6,
        maxZ: wallZ + wallThick * 0.6,
      });
    };

    // Gate opening centered at x = -2.35 (matches front wooden door!)
    addCompoundWallSeg(-7.0, -3.55);
    addCompoundWallSeg(-1.15, 6.65);

    // Two concrete block gate pillars framing the entrance path at x = -3.35 & -1.35
    for (const px of [-3.35, -1.35]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.28, 0.42), fieldstoneMat);
      pillar.position.set(px, 0.64, wallZ);
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      this.group.add(pillar);
      const pCap = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.5), stoneCapMat);
      pCap.position.set(px, 1.32, wallZ);
      this.group.add(pCap);
      this.localColliders.push({
        minX: px - 0.24,
        maxX: px + 0.24,
        minY: 0,
        maxY: 1.38,
        minZ: wallZ - 0.24,
        maxZ: wallZ + 0.24,
      });
    }

    // Narrow iron gate leaf hinged on left pillar (leaves wide 1.2m clear walk path beside it)
    this.gatePivot.position.set(-3.12, 0, wallZ);
    const gateW = 0.78;
    const gateH = 0.96;
    const gateTopBar = new THREE.Mesh(new THREE.BoxGeometry(gateW, 0.04, 0.04), ironGateMat);
    gateTopBar.position.set(gateW * 0.5, gateH, 0);
    this.gatePivot.add(gateTopBar);
    const gateBotBar = new THREE.Mesh(new THREE.BoxGeometry(gateW, 0.04, 0.04), ironGateMat);
    gateBotBar.position.set(gateW * 0.5, 0.14, 0);
    this.gatePivot.add(gateBotBar);
    const gateMidBar = new THREE.Mesh(new THREE.BoxGeometry(gateW, 0.03, 0.03), ironGateMat);
    gateMidBar.position.set(gateW * 0.5, 0.56, 0);
    this.gatePivot.add(gateMidBar);
    for (let b = 0; b < 7; b++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.024, gateH - 0.1, 0.024), ironGateMat);
      bar.position.set(0.04 + (b * (gateW - 0.08)) / 6, gateH * 0.5 + 0.05, 0);
      this.gatePivot.add(bar);
    }
    this.group.add(this.gatePivot);
    this.gateOpen = true;
    this.gateLerp = 1;
    this.gatePivot.rotation.y = -1.45;

    // White plaster neighbor boundary wall on the far right
    const rightWhiteWall = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.2, 0.24), whitePlasterMat);
    rightWhiteWall.position.set(7.95, 0.6, wallZ + 0.06);
    this.group.add(rightWhiteWall);
    const rightWhiteCap = new THREE.Mesh(new THREE.BoxGeometry(2.66, 0.07, 0.3), stoneCapMat);
    rightWhiteCap.position.set(7.95, 1.23, wallZ + 0.06);
    this.group.add(rightWhiteCap);
    this.localColliders.push({
      minX: 6.65,
      maxX: 9.25,
      minY: 0,
      maxY: 1.3,
      minZ: wallZ - 0.1,
      maxZ: wallZ + 0.22,
    });

    // Side & Rear Compound Concrete Block Perimeter Fences
    const sideFenceL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.08, 14.1), yellowWallMat);
    sideFenceL.position.set(-7.0, 0.54, -0.5);
    this.group.add(sideFenceL);
    const rearFence = new THREE.Mesh(new THREE.BoxGeometry(14.0, 1.08, 0.18), yellowWallMat);
    rearFence.position.set(0, 0.54, -7.55);
    this.group.add(rearFence);
    this.localColliders.push(
      { minX: -7.12, maxX: -6.88, minY: 0, maxY: 1.15, minZ: -7.55, maxZ: wallZ },
      { minX: -7.0, maxX: 7.0, minY: 0, maxY: 1.15, minZ: -7.68, maxZ: -7.42 }
    );

    // =========================================================================
    // 8. PLANTS (EXACT REF-S1: Cone cypress 2.4 m, rounded bush 1.4 m, big leafy tree 6 m far right, hedge far left)
    // =========================================================================
    this.buildRefS1Plants();

    // =========================================================================
    // 9. CONCRETE UTILITY POLE WITH CROSS-ARM & WIRES AT LEFT (REF-S1 Street Element)
    // =========================================================================
    this.buildStreetUtilityPole(concreteMat, metalMat);

    // =========================================================================
    // 10. SIDE & REAR GARDEN ONLY (Instanced flower beds behind wall, paths, greenhouse, shed #9, bird bath, pond, wind chimes)
    // =========================================================================
    this.buildSideAndRearFlowerBeds(soilMat);
    this.buildSteppingStonePaths(stoneCapMat);
    this.buildGreenhouseNook(cedarMat, glassMat, terracottaMat, soilMat, metalMat);
    this.buildGardenShed(cedarMat, darkWoodMat, clayRoofMat, metalMat);
    this.buildBirdBathAndPond(stoneCapMat, darkStoneMat);

    // Furin Wind Chimes hanging under front eaves & rear engawa
    this.buildWindChime(-1.55, 2.55, porchZ + 0.72);
    this.buildWindChime(5.05, 2.45, -1.1);

    // Merge static architectural & garden meshes by material before anime outline pass
    const batchExcludes: Array<THREE.Object3D | null> = [
      this.gatePivot,
      this.shedDoorPivot,
      this.wateringCanMesh,
      ...this.windChimePivots,
    ];
    for (const p of this.pots) batchExcludes.push(p.mesh);
    batchStaticSubtree(this.group, { excludeRoots: batchExcludes });

    // Upgrade remaining matte architectural & foliage meshes to crisp 3D anime cel-shading
    applyAnimeCelShadingToSubtree(this.group);
  }

  private buildRefS1Plants(): void {
    const darkGreen = new THREE.MeshStandardMaterial({ color: '#45723d', roughness: 0.88 });
    const midGreen = new THREE.MeshStandardMaterial({ color: '#5c8f4b', roughness: 0.85 });
    const lightGreen = new THREE.MeshStandardMaterial({ color: '#78aa5a', roughness: 0.84 });
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#6b533e', roughness: 0.92 });

    // 1. CONE-SHAPED CYPRESS (2.4 m tall) right of the entrance door (x = +2.35, z = +4.85)
    const cypress = new THREE.Group();
    cypress.position.set(2.35, 0, 4.85);
    const cTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.5, 7), trunkMat);
    cTrunk.position.y = 0.25;
    cypress.add(cTrunk);
    const cTiers: Array<[number, number, number, number, THREE.Material]> = [
      [0.72, 0.85, 0.82, 0.0, darkGreen],
      [0.62, 0.88, 1.32, 0.04, midGreen],
      [0.46, 0.85, 1.78, -0.02, midGreen],
      [0.28, 0.68, 2.16, 0.0, lightGreen],
    ];
    for (const [r, h, y, ox, m] of cTiers) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 9), m);
      cone.position.set(ox, y, 0);
      cone.castShadow = true;
      cypress.add(cone);
    }
    this.group.add(cypress);
    this.localColliders.push({ minX: 1.85, maxX: 2.85, minY: 0, maxY: 2.4, minZ: 4.35, maxZ: 5.35 });

    // Low companion shrub right beside cypress (matches REF-S1 right of cypress)
    const lowShrub = new THREE.Group();
    lowShrub.position.set(3.45, 0, 5.45);
    for (const [ox, oy, oz, rad, mat] of [
      [0, 0.52, 0, 0.56, darkGreen],
      [0.36, 0.44, 0.1, 0.44, midGreen],
      [-0.3, 0.46, -0.08, 0.42, lightGreen],
    ] as Array<[number, number, number, number, THREE.Material]>) {
      const b = new THREE.Mesh(new THREE.DodecahedronGeometry(rad, 1), mat);
      b.position.set(ox, oy, oz);
      b.scale.set(1.15, 0.85, 1.0);
      b.castShadow = true;
      lowShrub.add(b);
    }
    this.group.add(lowShrub);

    // 2. ROUNDED LEAFY BUSH (1.4 m tall) left of the entrance path (kept clear of gate at x = -2.35!)
    const bushL = new THREE.Group();
    bushL.position.set(-4.55, 0, 5.15);
    const bushClusters: Array<[number, number, number, number, THREE.Material]> = [
      [0.0, 0.68, 0.0, 0.68, darkGreen],
      [-0.45, 0.62, 0.12, 0.54, midGreen],
      [0.44, 0.58, 0.14, 0.52, midGreen],
      [0.05, 1.05, -0.05, 0.46, lightGreen],
      [-0.22, 0.96, 0.16, 0.36, lightGreen],
    ];
    for (const [ox, oy, oz, rad, mat] of bushClusters) {
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(rad, 1), mat);
      m.position.set(ox, oy, oz);
      m.castShadow = true;
      bushL.add(m);
    }
    this.group.add(bushL);
    this.localColliders.push({ minX: -5.2, maxX: -3.9, minY: 0, maxY: 1.4, minZ: 4.55, maxZ: 5.75 });

    // Mid-height leafy tree behind left wall (x = -5.7, z = +4.95, matches REF-S1 left of left wing!)
    const leftTree = new THREE.Group();
    leftTree.position.set(-5.7, 0, 4.95);
    const ltTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 1.6, 7), trunkMat);
    ltTrunk.position.y = 0.8;
    leftTree.add(ltTrunk);
    for (const [ox, oy, oz, rad, mat] of [
      [0, 2.2, 0, 0.92, darkGreen],
      [-0.55, 1.85, 0.2, 0.72, midGreen],
      [0.52, 1.92, 0.15, 0.68, midGreen],
      [0.05, 2.85, 0, 0.64, lightGreen],
    ] as Array<[number, number, number, number, THREE.Material]>) {
      const c = new THREE.Mesh(new THREE.DodecahedronGeometry(rad, 1), mat);
      c.position.set(ox, oy, oz);
      c.castShadow = true;
      leftTree.add(c);
    }
    this.group.add(leftTree);

    // 3. BIG LEAFY TREE FAR RIGHT (6.0 m tall, overhanging white neighbor wall at x = +7.75, z = +4.25)
    const bigTree = new THREE.Group();
    bigTree.position.set(7.75, 0, 4.25);
    const btTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 2.8, 8), trunkMat);
    btTrunk.position.y = 1.4;
    btTrunk.castShadow = true;
    bigTree.add(btTrunk);
    const btClusters: Array<[number, number, number, number, THREE.Material]> = [
      [0.0, 3.6, 0.0, 1.65, darkGreen],
      [-1.15, 3.1, 0.45, 1.35, midGreen],
      [1.05, 3.35, 0.3, 1.32, midGreen],
      [-0.65, 4.65, 0.15, 1.25, lightGreen],
      [0.45, 4.95, -0.1, 1.15, lightGreen],
      [0.0, 5.45, 0.0, 0.88, lightGreen],
    ];
    for (const [ox, oy, oz, rad, mat] of btClusters) {
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(rad, 1), mat);
      m.position.set(ox, oy, oz);
      m.castShadow = true;
      bigTree.add(m);
    }
    this.group.add(bigTree);

    // 4. HEDGE AT FAR LEFT (x in [-8.3, -7.0], z = +6.55)
    const hedge = new THREE.Mesh(new THREE.BoxGeometry(1.35, 1.12, 0.65), darkGreen);
    hedge.position.set(-7.68, 0.56, GardenHouseExteriorSystem.FRONT_WALL_Z - 0.1);
    hedge.castShadow = true;
    this.group.add(hedge);
    for (let h = 0; h < 3; h++) {
      const tuft = new THREE.Mesh(new THREE.DodecahedronGeometry(0.38, 1), midGreen);
      tuft.position.set(-8.1 + h * 0.42, 1.05, GardenHouseExteriorSystem.FRONT_WALL_Z - 0.1);
      this.group.add(tuft);
    }
  }

  private buildStreetUtilityPole(concreteMat: THREE.Material, metalMat: THREE.Material): void {
    const poleX = -6.65;
    const poleZ = GardenHouseExteriorSystem.FRONT_WALL_Z + 0.38;
    const poleH = 8.4;

    const poleGroup = new THREE.Group();
    poleGroup.position.set(poleX, 0, poleZ);

    // Tapered concrete shaft
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.17, poleH, 10), concreteMat);
    shaft.position.y = poleH * 0.5;
    shaft.castShadow = true;
    poleGroup.add(shaft);

    // Metal mounting bands & climbing pegs
    for (let y = 2.4; y <= 6.4; y += 0.8) {
      const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.18, 6), metalMat);
      peg.rotation.z = Math.PI / 2;
      peg.position.set(y % 1.6 < 0.8 ? 0.14 : -0.14, y, 0);
      poleGroup.add(peg);
    }

    // Steel cross-arm near top (slightly angled like REF-S1)
    const crossArm = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.08, 0.08), metalMat);
    crossArm.position.set(0, 7.15, 0);
    crossArm.rotation.y = 0.25;
    poleGroup.add(crossArm);

    const brace = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.04, 0.04), metalMat);
    brace.position.set(0, 6.82, 0);
    brace.rotation.z = 0.42;
    poleGroup.add(brace);

    // White ceramic insulators
    const insMat = new THREE.MeshStandardMaterial({ color: '#ecefe8', roughness: 0.25 });
    for (const ix of [-0.58, -0.24, 0.24, 0.58]) {
      const ins = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.09, 8), insMat);
      ins.position.set(ix, 7.23, 0);
      poleGroup.add(ins);
    }

    // Overhead street power lines (subtle dark catenary wires extending left & right)
    const wireMat = new THREE.LineBasicMaterial({ color: '#2b3036', transparent: true, opacity: 0.72 });
    const wireOffsets = [
      { y: 7.26, z: -0.04 },
      { y: 7.24, z: 0.04 },
      { y: 6.72, z: 0.0 },
    ];
    for (const w of wireOffsets) {
      // Rightward span across the front sky
      const curveR = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(0, w.y, w.z),
        new THREE.Vector3(9.5, w.y - 0.55, w.z),
        new THREE.Vector3(19.0, w.y, w.z)
      );
      poleGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(curveR.getPoints(16)), wireMat));
      // Leftward span
      const curveL = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(0, w.y, w.z),
        new THREE.Vector3(-4.5, w.y - 0.3, w.z),
        new THREE.Vector3(-9.0, w.y, w.z)
      );
      poleGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(curveL.getPoints(10)), wireMat));
    }

    this.group.add(poleGroup);
    this.localColliders.push({
      minX: poleX - 0.22,
      maxX: poleX + 0.22,
      minY: 0,
      maxY: 3.5,
      minZ: poleZ - 0.22,
      maxZ: poleZ + 0.22,
    });
  }

  private buildSideAndRearFlowerBeds(soilMat: THREE.Material): void {
    // STRICTLY BEHIND THE COMPOUND WALL on the side & rear garden (NO front roses or front flowerbeds!)
    const borderMat = new THREE.MeshStandardMaterial({ color: '#8f6b49', roughness: 0.88 });
    const beds: Array<{ cx: number; cz: number; w: number; d: number; count: number }> = [
      { cx: -5.4, cz: 3.5, w: 2.2, d: 1.0, count: 28 },
      { cx: 5.5, cz: 3.85, w: 2.2, d: 1.0, count: 28 },
      { cx: 4.5, cz: -6.35, w: 3.4, d: 1.15, count: 36 },
      { cx: -1.4, cz: -7.15, w: 2.6, d: 0.65, count: 22 },
    ];

    for (const b of beds) {
      const rim = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.14, 0.14, b.d + 0.14), borderMat);
      rim.position.set(b.cx, 0.07, b.cz);
      rim.receiveShadow = true;
      this.group.add(rim);
      const soil = new THREE.Mesh(new THREE.BoxGeometry(b.w, 0.16, b.d), soilMat);
      soil.position.set(b.cx, 0.08, b.cz);
      soil.receiveShadow = true;
      this.group.add(soil);
    }

    const totalFlowers = beds.reduce((sum, b) => sum + b.count, 0);
    const stemGeo = new THREE.CylinderGeometry(0.015, 0.02, 0.32, 5);
    const stemMat = new THREE.MeshStandardMaterial({ color: '#467d42', roughness: 0.85 });
    const stemInst = new THREE.InstancedMesh(stemGeo, stemMat, totalFlowers);

    // Tilt blossom discs so ALL flowers unmistakably face toward the house center!
    const bloomGeo = new THREE.ConeGeometry(0.095, 0.07, 6);
    bloomGeo.rotateX(Math.PI * 0.42);
    const bloomMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 });
    const bloomInst = new THREE.InstancedMesh(bloomGeo, bloomMat, totalFlowers);

    const palette = [
      new THREE.Color('#7cb8e8'), // Hydrangea blue
      new THREE.Color('#b697e8'), // Hydrangea lavender
      new THREE.Color('#f78fb3'), // Pink
      new THREE.Color('#fff5e4'), // Cream
      new THREE.Color('#f8d66d'), // Soft yellow
    ];
    const dummy = new THREE.Object3D();
    let idx = 0;
    let seed = 7711;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (const b of beds) {
      for (let i = 0; i < b.count; i++) {
        const fx = b.cx + (rand() - 0.5) * (b.w - 0.22);
        const fz = b.cz + (rand() - 0.5) * (b.d - 0.22);
        const hScale = 0.78 + rand() * 0.45;
        const yawToHouse = Math.atan2(0 - fx, -1.2 - fz);

        dummy.position.set(fx, 0.14 + 0.15 * hScale, fz);
        dummy.rotation.set(0, yawToHouse, 0);
        dummy.scale.set(1, hScale, 1);
        dummy.updateMatrix();
        stemInst.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(fx, 0.16 + 0.32 * hScale, fz);
        dummy.rotation.set(0, yawToHouse + Math.PI, 0);
        dummy.scale.setScalar(0.85 + rand() * 0.35);
        dummy.updateMatrix();
        bloomInst.setMatrixAt(idx, dummy.matrix);
        bloomInst.setColorAt(idx, palette[idx % palette.length]);
        idx++;
      }
    }
    stemInst.instanceMatrix.needsUpdate = true;
    bloomInst.instanceMatrix.needsUpdate = true;
    if (bloomInst.instanceColor) bloomInst.instanceColor.needsUpdate = true;
    stemInst.computeBoundingSphere();
    bloomInst.computeBoundingSphere();
    this.group.add(stemInst, bloomInst);
  }

  private buildSteppingStonePaths(stoneMat: THREE.Material): void {
    const stoneCoords: Array<[number, number, number]> = [
      // West side path from front yard to greenhouse, shed & back door
      [-1.4, 4.35, 0.36],
      [-2.6, 4.25, 0.35],
      [-3.85, 3.9, 0.36],
      [-4.6, 3.1, 0.35],
      [-4.6, -2.5, 0.36],
      [-4.5, -3.5, 0.36],
      [-4.55, -4.5, 0.38],
      [-4.6, -5.5, 0.36],
      [-4.5, -6.5, 0.4],
      // Rear path behind annex connecting Back Door -> East Side -> Engawa
      [-3.8, -7.25, 0.34],
      [-2.4, -7.32, 0.34],
      [0.6, -7.32, 0.36],
      [2.0, -7.32, 0.36],
      [3.6, -7.25, 0.36],
      [5.4, -6.7, 0.36],
      [6.45, -5.6, 0.38],
      [6.6, -4.5, 0.38],
      [7.15, -3.4, 0.36],
    ];
    const stepGeo = new THREE.CylinderGeometry(1, 1.05, 0.07, 8);
    const stepInst = new THREE.InstancedMesh(stepGeo, stoneMat, stoneCoords.length);
    stepInst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    stoneCoords.forEach(([sx, sz, rad], idx) => {
      dummy.position.set(sx, 0.038, sz);
      dummy.rotation.set(0, idx * 0.7, 0);
      dummy.scale.set(rad, 1, rad * 0.85);
      dummy.updateMatrix();
      stepInst.setMatrixAt(idx, dummy.matrix);
    });
    stepInst.instanceMatrix.needsUpdate = true;
    stepInst.computeBoundingSphere();
    this.group.add(stepInst);
  }

  private buildGreenhouseNook(
    woodMat: THREE.Material,
    glassMat: THREE.Material,
    terracottaMat: THREE.Material,
    soilMat: THREE.Material,
    metalMat: THREE.Material
  ): void {
    const gh = new THREE.Group();
    gh.position.set(-5.85, 0, -6.4);
    const posts: Array<[number, number]> = [
      [-0.65, -0.75],
      [0.65, -0.75],
      [-0.65, 0.75],
      [0.65, 0.75],
    ];
    for (const [px, pz] of posts) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.0, 0.08), woodMat);
      post.position.set(px, 1.0, pz);
      gh.add(post);
    }
    const backGlass = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.85, 1.45), glassMat);
    backGlass.position.set(-0.65, 1.0, 0);
    gh.add(backGlass);
    const roofGlass = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.05, 1.6), glassMat);
    roofGlass.position.set(0, 2.02, 0);
    roofGlass.rotation.z = -0.14;
    gh.add(roofGlass);

    const bench = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.07, 1.38), woodMat);
    bench.position.set(-0.28, 0.78, 0);
    gh.add(bench);
    for (const bz of [-0.6, 0.6]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.76, 0.06), woodMat);
      leg.position.set(-0.28, 0.38, bz);
      gh.add(leg);
    }
    this.group.add(gh);
    this.localColliders.push({
      minX: -6.55,
      maxX: -5.85,
      minY: 0,
      maxY: 2.05,
      minZ: -7.2,
      maxZ: -5.6,
    });

    const potConfigs: Array<{ id: string; label: string; x: number; y: number; z: number; floorY: number }> = [
      { id: 'gh_pot_1', label: 'Terracotta Pot (Marigold)', x: -6.05, y: 0.82, z: -6.8, floorY: 0.0 },
      { id: 'gh_pot_2', label: 'Terracotta Pot (Lavender)', x: -6.05, y: 0.82, z: -6.25, floorY: 0.0 },
      { id: 'gh_pot_3', label: 'Clay Planter Pot', x: -5.55, y: 0.02, z: -5.85, floorY: 0.0 },
    ];
    for (const pc of potConfigs) {
      const pg = new THREE.Group();
      pg.position.set(pc.x, pc.y, pc.z);
      const potBody = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.085, 0.2, 10), terracottaMat);
      potBody.position.y = 0.1;
      pg.add(potBody);
      const potSoil = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.03, 10), soilMat);
      potSoil.position.y = 0.19;
      pg.add(potSoil);
      const leaf = new THREE.Mesh(
        new THREE.ConeGeometry(0.11, 0.16, 6),
        new THREE.MeshStandardMaterial({ color: '#4c8c44', roughness: 0.8 })
      );
      leaf.position.y = 0.28;
      pg.add(leaf);
      this.group.add(pg);
      this.pots.push({
        id: pc.id,
        label: pc.label,
        mesh: pg,
        homePos: pg.position.clone(),
        velocity: new THREE.Vector3(),
        angVel: new THREE.Vector3(),
        floorY: pc.floorY,
        sleeping: true,
        knocked: false,
      });
    }

    const can = new THREE.Group();
    can.position.set(-5.98, 0.82, -5.88);
    const canBody = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.24, 12), metalMat);
    canBody.position.y = 0.12;
    can.add(canBody);
    const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.032, 0.28, 8), metalMat);
    spout.position.set(0.15, 0.16, 0);
    spout.rotation.z = -0.85;
    can.add(spout);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.014, 6, 12, Math.PI), metalMat);
    handle.position.set(-0.08, 0.16, 0);
    handle.rotation.z = Math.PI * 0.5;
    can.add(handle);
    this.group.add(can);
    this.wateringCanMesh = can;
  }

  private buildGardenShed(
    cedarMat: THREE.Material,
    darkWoodMat: THREE.Material,
    roofMat: THREE.Material,
    metalMat: THREE.Material
  ): void {
    const sx = -5.8;
    const sz = -4.45;
    const shed = new THREE.Group();
    shed.position.set(sx, 0, sz);

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.15, 1.85), cedarMat);
    backWall.position.set(-0.82, 1.07, 0);
    shed.add(backWall);
    const northWall = new THREE.Mesh(new THREE.BoxGeometry(1.65, 2.15, 0.12), cedarMat);
    northWall.position.set(0, 1.07, -0.88);
    shed.add(northWall);
    const southWall = new THREE.Mesh(new THREE.BoxGeometry(1.65, 2.15, 0.12), cedarMat);
    southWall.position.set(0, 1.07, 0.88);
    shed.add(southWall);
    const floor = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.08, 1.82), darkWoodMat);
    floor.position.set(0, 0.04, 0);
    shed.add(floor);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.12, 2.05), roofMat);
    roof.position.set(0, 2.22, 0);
    roof.rotation.z = -0.14;
    shed.add(roof);

    const hoseMat = new THREE.MeshStandardMaterial({ color: '#3b8c52', roughness: 0.65 });
    const hose = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.038, 8, 16), hoseMat);
    hose.position.set(-0.7, 0.95, 0.44);
    hose.rotation.y = Math.PI / 2;
    shed.add(hose);

    const rakeShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.45, 6), darkWoodMat);
    rakeShaft.position.set(-0.66, 0.74, -0.42);
    rakeShaft.rotation.z = 0.08;
    shed.add(rakeShaft);
    const rakeHead = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.06, 0.34), metalMat);
    rakeHead.position.set(-0.62, 1.46, -0.42);
    shed.add(rakeHead);

    for (const railZ of [0.96, 1.3]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.1, 0.06), darkWoodMat);
      rail.position.set(-0.15, 1.04, railZ);
      rail.rotation.z = -0.2;
      shed.add(rail);
    }
    for (let r = 0; r < 6; r++) {
      const rung = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.34), cedarMat);
      rung.position.set(-0.34 + r * 0.075, 0.28 + r * 0.3, 1.13);
      shed.add(rung);
    }

    this.shedDoorPivot.position.set(0.8, 0, -0.5);
    const doorMesh = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.92, 1.0), darkWoodMat);
    doorMesh.position.set(0, 1.0, 0.5);
    this.shedDoorPivot.add(doorMesh);
    const padlock = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.09, 0.06), metalMat);
    padlock.position.set(0.06, 0.96, 0.92);
    this.shedDoorPivot.add(padlock);
    shed.add(this.shedDoorPivot);

    this.group.add(shed);
    this.localColliders.push(
      { minX: sx - 0.9, maxX: sx - 0.74, minY: 0, maxY: 2.2, minZ: sz - 0.94, maxZ: sz + 0.94 },
      { minX: sx - 0.85, maxX: sx + 0.85, minY: 0, maxY: 2.2, minZ: sz - 0.94, maxZ: sz - 0.8 },
      { minX: sx - 0.85, maxX: sx + 0.85, minY: 0, maxY: 2.2, minZ: sz + 0.8, maxZ: sz + 0.94 }
    );
  }

  private buildBirdBathAndPond(stoneMat: THREE.Material, darkStoneMat: THREE.Material): void {
    // Bird Bath in rear-east side garden
    const bathGroup = new THREE.Group();
    bathGroup.position.set(5.65, 0, -5.65);
    const bathBase = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.14, 10), stoneMat);
    bathBase.position.y = 0.07;
    bathGroup.add(bathBase);
    const bathPed = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 0.68, 10), stoneMat);
    bathPed.position.y = 0.45;
    bathGroup.add(bathPed);
    const bathBowl = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.18, 0.14, 14), stoneMat);
    bathBowl.position.y = 0.82;
    bathGroup.add(bathBowl);
    const bathWater = new THREE.Mesh(
      new THREE.CircleGeometry(0.3, 14),
      new THREE.MeshStandardMaterial({ color: '#6cb8d6', roughness: 0.18, metalness: 0.25 })
    );
    bathWater.rotation.x = -Math.PI / 2;
    bathWater.position.y = 0.895;
    bathGroup.add(bathWater);
    this.group.add(bathGroup);
    this.localColliders.push({ minX: 5.28, maxX: 6.02, minY: 0, maxY: 0.95, minZ: -6.02, maxZ: -5.28 });

    // Stone Garden Pond in rear-east yard
    const pondGroup = new THREE.Group();
    pondGroup.position.set(4.5, 0, -4.6);
    const pondWater = new THREE.Mesh(
      new THREE.CircleGeometry(0.82, 16),
      new THREE.MeshStandardMaterial({ color: '#2b6a82', roughness: 0.2, metalness: 0.18 })
    );
    pondWater.rotation.x = -Math.PI / 2;
    pondWater.scale.set(1.1, 0.85, 1);
    pondWater.position.y = 0.04;
    pondGroup.add(pondWater);
    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * Math.PI * 2;
      const rock = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.16 + (i % 3) * 0.04, 0),
        i % 2 === 0 ? stoneMat : darkStoneMat
      );
      rock.position.set(Math.cos(ang) * 0.9, 0.1, Math.sin(ang) * 0.72);
      rock.scale.set(1.2, 0.65, 1.0);
      pondGroup.add(rock);
    }
    this.group.add(pondGroup);
  }

  private buildWindChime(x: number, y: number, z: number): void {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, z);
    const bellMat = new THREE.MeshStandardMaterial({
      color: '#a8e4f5',
      roughness: 0.14,
      metalness: 0.18,
      transparent: true,
      opacity: 0.75,
    });
    const bell = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), bellMat);
    bell.position.y = -0.1;
    pivot.add(bell);
    const strip = new THREE.Mesh(
      new THREE.PlaneGeometry(0.045, 0.22),
      new THREE.MeshStandardMaterial({ color: '#f7d979', side: THREE.DoubleSide, roughness: 0.8 })
    );
    strip.position.y = -0.28;
    pivot.add(strip);
    this.group.add(pivot);
    this.windChimePivots.push(pivot);
  }

  private createRecitalPosterTexture(): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 340;
    const ctx = c.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#faf3e1';
    ctx.fillRect(0, 0, 256, 340);
    ctx.strokeStyle = '#6d5846';
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, 236, 320);
    ctx.strokeStyle = '#c89b3c';
    ctx.lineWidth = 2;
    ctx.strokeRect(20, 20, 216, 300);

    ctx.fillStyle = '#3b4a3f';
    ctx.font = 'bold 18px serif';
    ctx.textAlign = 'center';
    ctx.fillText('SPRING RECITAL', 128, 62);
    ctx.fillStyle = '#7c5d3a';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText('TSUKIMIDAI HALL', 128, 86);

    ctx.fillStyle = '#2b2622';
    ctx.fillRect(58, 118, 140, 74);
    for (let k = 0; k < 7; k++) {
      ctx.fillStyle = '#fffef8';
      ctx.fillRect(62 + k * 19, 122, 17, 66);
    }
    for (const bk of [0, 1, 3, 4, 5]) {
      ctx.fillStyle = '#1f1c1a';
      ctx.fillRect(74 + bk * 19, 122, 11, 39);
    }

    ctx.fillStyle = '#b9822c';
    ctx.font = 'bold 28px serif';
    ctx.fillText('♪   ♫   ♪', 128, 232);

    ctx.fillStyle = '#473d33';
    ctx.font = 'bold 12px serif';
    ctx.fillText('NOCTURNE IN G · OP. 12', 128, 268);
    ctx.font = '11px monospace';
    ctx.fillText('OPENING · 17:00', 128, 294);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private toWorld(local: THREE.Vector3): THREE.Vector3 {
    this.group.updateMatrixWorld(true);
    return local.clone().applyMatrix4(this.group.matrixWorld);
  }

  /**
   * Exact camera pose for Dev "Compare with REF-S1":
   * 14 m in front of the compound wall, eye height 1.6 m, FOV 45 deg.
   * Positioned slightly right (+X) so the main block's right face & two tall 2F windows show cleanly like REF-S1.
   */
  public getCompareRefCameraPose(): { pos: THREE.Vector3; lookAt: THREE.Vector3; fov: number } {
    const camPos = this.toWorld(new THREE.Vector3(3.8, 1.6, GardenHouseExteriorSystem.FRONT_WALL_Z + 14.0));
    const lookAt = this.toWorld(new THREE.Vector3(-0.35, 3.5, GardenHouseExteriorSystem.MAIN_FRONT_Z));
    return { pos: camPos, lookAt, fov: 45 };
  }

  public setQuality(quality: QualityPreset): void {
    if (this.quality === quality) return;
    this.quality = quality;
    const prev = this.texSet;
    this.texSet = createGardenHouseTextures(quality);
    const apply = (
      mat: THREE.MeshToonMaterial | THREE.MeshStandardMaterial,
      map: THREE.CanvasTexture | null,
      bump?: THREE.CanvasTexture | null
    ) => {
      mat.map = map;
      if (bump !== undefined) mat.bumpMap = bump;
      mat.needsUpdate = true;
    };
    apply(this.mintWallMat, this.texSet.beigePlaster);
    apply(this.rightWingWallMat, this.texSet.beigePlaster);
    apply(this.yellowWallMat, this.texSet.concreteBlock);
    apply(this.fieldstoneMat, this.texSet.concreteBlock);
    apply(this.clayRoofMat, this.texSet.orangeYellowTiles, this.texSet.clayTilesBump);
    apply(this.woodSlatMat, this.texSet.woodSlats, this.texSet.woodSlatsBump);
    prev.dispose();
  }

  public getFrontDoorWorldPos(): THREE.Vector3 {
    return this.toWorld(this.frontDoorLocal);
  }

  public getBackDoorWorldPos(): THREE.Vector3 {
    return this.toWorld(this.backDoorLocal);
  }

  public getEngawaDoorWorldPos(): THREE.Vector3 {
    return this.toWorld(this.engawaDoorLocal);
  }

  public getSpawnOutsidePos(exitKind: 'front' | 'back' | 'engawa' = 'front'): {
    pos: THREE.Vector3;
    yaw: number;
  } {
    if (exitKind === 'back') {
      return { pos: this.toWorld(this.backOutsideLocal), yaw: Math.PI * 0.5 };
    }
    if (exitKind === 'engawa') {
      return { pos: this.toWorld(this.engawaOutsideLocal), yaw: -Math.PI * 0.5 };
    }
    return { pos: this.toWorld(this.frontOutsideLocal), yaw: Math.PI };
  }

  public getShedHidingSpotWorld(): HidingSpotDef {
    return {
      id: 'h2_hide_garden_shed',
      room: NAMES.rooms.gardenShed,
      label: 'Garden Shed',
      prompt: 'Hide inside Garden Shed',
      triggerPos: this.toWorld(this.shedHideLocalTrigger),
      cameraPos: this.toWorld(this.shedHideLocalCam),
      exitPos: this.toWorld(this.shedHideLocalExit),
      baseYaw: -Math.PI * 0.5,
      maskKind: 'slats',
      radius: 2.1,
    };
  }

  public setShedUnlocked(unlocked: boolean): void {
    this.shedUnlocked = unlocked;
    if (unlocked && !this.shedOpen) {
      this.shedOpen = true;
    }
    this.collidersDirty = true;
  }

  public consumeCollidersDirty(): boolean {
    const v = this.collidersDirty;
    this.collidersDirty = false;
    return v;
  }

  public isShedUnlocked(): boolean {
    return this.shedUnlocked;
  }

  public collectGardenInteractables(
    out: Interactable[],
    opts: {
      hasGardenKey: boolean;
      onUnlockShed: () => void;
      onEnterShedHide: (spot: HidingSpotDef) => void;
    }
  ): void {
    // 1. Iron Gate at left-center concrete block wall opening
    const gatePos = this.toWorld(new THREE.Vector3(-2.73, 0.65, GardenHouseExteriorSystem.FRONT_WALL_Z));
    out.push({
      id: 'h2_ext_garden_gate',
      label: this.gateOpen ? 'Close Iron Gate' : 'Open Iron Gate',
      range: 2.2,
      position: gatePos,
      targetObject: this.gatePivot,
      action: 'custom',
      onInteract: () => {
        this.gateOpen = !this.gateOpen;
        this.collidersDirty = true;
        audioEngine.playSfx('gate_creak', gatePos, 0.9, GAME_CONFIG.noiseRadii.gardenGate);
        return this.gateOpen ? 'Swung open the iron garden gate.' : 'Latched the iron garden gate.';
      },
    });

    // 2. Garden Shed Door (locked -> Garden Key)
    const shedDoorPos = this.toWorld(new THREE.Vector3(-4.95, 1.05, -4.45));
    out.push({
      id: 'h2_ext_garden_shed_door',
      label: !this.shedUnlocked
        ? opts.hasGardenKey
          ? 'Unlock Garden Shed (Garden Key)'
          : 'Garden Shed (Locked)'
        : this.shedOpen
          ? 'Close Garden Shed'
          : 'Open Garden Shed',
      range: 2.2,
      position: shedDoorPos,
      targetObject: this.shedDoorPivot,
      action: 'custom',
      onInteract: () => {
        if (!this.shedUnlocked) {
          if (opts.hasGardenKey) {
            this.shedUnlocked = true;
            this.shedOpen = true;
            this.collidersDirty = true;
            audioEngine.playSfx('unlock_click', shedDoorPos, 0.95, GAME_CONFIG.noiseRadii.gentle);
            opts.onUnlockShed();
            return 'Unlocked the Garden Shed with the Garden Key!';
          }
          this.shedShakeTimer = 0.34;
          audioEngine.playSfx('door_locked', shedDoorPos, 0.9, GAME_CONFIG.noiseRadii.gentle);
          return NAMES.toasts.lockedNeedsGardenKey;
        }
        this.shedOpen = !this.shedOpen;
        this.collidersDirty = true;
        audioEngine.playSfx('door_hinge', shedDoorPos, 0.85, GAME_CONFIG.noiseRadii.hingeDoor);
        return this.shedOpen ? 'Opened the Garden Shed.' : 'Closed the Garden Shed.';
      },
    });

    // 3. Garden Shed Hiding Spot (#9)
    if (this.shedUnlocked && this.shedOpen) {
      const spot = this.getShedHidingSpotWorld();
      out.push({
        id: spot.id,
        label: spot.prompt,
        range: 2.1,
        position: spot.triggerPos,
        action: 'custom',
        onInteract: () => {
          opts.onEnterShedHide(spot);
          return 'Hiding inside the Garden Shed.';
        },
      });
    }

    // 4. Greenhouse Knockable Flower Pots
    for (const p of this.pots) {
      const pWorld = this.toWorld(p.mesh.position);
      out.push({
        id: p.id,
        label: `Knock ${p.label}`,
        range: 1.9,
        position: pWorld,
        targetObject: p.mesh,
        action: 'custom',
        onInteract: () => {
          p.sleeping = false;
          p.knocked = true;
          p.velocity.set(1.4 + Math.random() * 0.8, 1.3, (Math.random() - 0.5) * 1.4);
          p.angVel.set(5.5, 4.2, -5.0);
          audioEngine.playSfx('prop_crash_glass', pWorld, 0.88, GAME_CONFIG.noiseRadii.knockedPropMax);
          return `Knocked over ${p.label}!`;
        },
      });
    }

    // 5. Greenhouse Watering Can
    if (this.wateringCanMesh) {
      const canWorld = this.toWorld(this.wateringCanMesh.position);
      out.push({
        id: 'h2_ext_watering_can',
        label: this.wateringCanTipped ? 'Right Watering Can' : 'Tip Watering Can',
        range: 1.9,
        position: canWorld,
        targetObject: this.wateringCanMesh,
        action: 'custom',
        onInteract: () => {
          this.wateringCanTipped = !this.wateringCanTipped;
          this.wateringCanMesh!.rotation.z = this.wateringCanTipped ? -1.1 : 0;
          audioEngine.playSfx('water_tap', canWorld, 0.72, GAME_CONFIG.noiseRadii.normal);
          return this.wateringCanTipped ? 'Tipped the metal watering can.' : 'Set the watering can upright.';
        },
      });
    }

    // 6. Front Porch Wind Chime
    const chimeWorld = this.toWorld(new THREE.Vector3(-1.55, 2.25, GardenHouseExteriorSystem.MAIN_FRONT_Z + 0.72));
    out.push({
      id: 'h2_ext_wind_chime',
      label: 'Brush Wind Chime',
      range: 2.3,
      position: chimeWorld,
      action: 'custom',
      onInteract: () => {
        audioEngine.playSfx('wind_chime', chimeWorld, 0.95, GAME_CONFIG.noiseRadii.windChime);
        return 'The glass wind chime rings softly in the breeze.';
      },
    });
  }

  public getDynamicWorldColliders(): ColliderBox[] {
    const out: ColliderBox[] = [];
    const offset = this.toWorld(new THREE.Vector3(0, 0, 0));
    if (!this.gateOpen && this.gateLerp < 0.45) {
      out.push({
        minX: offset.x - 3.12,
        maxX: offset.x - 2.34,
        minY: 0,
        maxY: 1.0,
        minZ: offset.z + GardenHouseExteriorSystem.FRONT_WALL_Z - 0.08,
        maxZ: offset.z + GardenHouseExteriorSystem.FRONT_WALL_Z + 0.08,
      });
    }
    if (!this.shedOpen && this.shedLerp < 0.45) {
      out.push({
        minX: offset.x - 5.08,
        maxX: offset.x - 4.92,
        minY: 0,
        maxY: 2.0,
        minZ: offset.z - 4.97,
        maxZ: offset.z - 3.93,
      });
    }
    return out;
  }

  public update(dt: number, elapsed: number, playerWorldPos?: THREE.Vector3): void {
    const gateTarget = this.gateOpen ? 1 : 0;
    if (Math.abs(this.gateLerp - gateTarget) > 0.002) {
      const prevOpen = this.gateLerp >= 0.45;
      this.gateLerp += (gateTarget - this.gateLerp) * Math.min(1, dt * 7);
      this.gatePivot.rotation.y = THREE.MathUtils.lerp(0, -1.45, this.gateLerp);
      if ((this.gateLerp >= 0.45) !== prevOpen) this.collidersDirty = true;
    }

    const shedTarget = this.shedOpen ? 1 : 0;
    if (Math.abs(this.shedLerp - shedTarget) > 0.002) {
      const prevOpen = this.shedLerp >= 0.45;
      this.shedLerp += (shedTarget - this.shedLerp) * Math.min(1, dt * 6.5);
      this.shedDoorPivot.rotation.y = THREE.MathUtils.lerp(0, -1.65, this.shedLerp);
      if ((this.shedLerp >= 0.45) !== prevOpen) this.collidersDirty = true;
    }
    if (this.shedShakeTimer > 0) {
      this.shedShakeTimer = Math.max(0, this.shedShakeTimer - dt);
      this.shedDoorPivot.position.z =
        this.shedShakeTimer > 0 ? -0.5 + Math.sin(this.shedShakeTimer * 76) * 0.015 : -0.5;
    }

    for (let i = 0; i < this.windChimePivots.length; i++) {
      this.windChimePivots[i].rotation.z = Math.sin(elapsed * 2.1 + i * 1.4) * 0.14;
      this.windChimePivots[i].rotation.x = Math.cos(elapsed * 1.6 + i) * 0.08;
    }
    if (playerWorldPos) {
      this.chimeAmbientTimer -= dt;
      if (this.chimeAmbientTimer <= 0) {
        const dx = this.group.position.x - playerWorldPos.x;
        const dz = this.group.position.z - playerWorldPos.z;
        if (dx * dx + dz * dz < 144.0) {
          const centerW = this.toWorld(new THREE.Vector3(0, 0, 2.5));
          if (centerW.distanceTo(playerWorldPos) < 11.0) {
            this.chimeAmbientTimer = 7.5 + Math.random() * 6.0;
            audioEngine.playSfx('wind_chime', centerW, 0.45);
          } else {
            this.chimeAmbientTimer = 1.0;
          }
        } else {
          this.chimeAmbientTimer = 1.5;
        }
      }
    }

    const subDt = Math.min(dt, 0.04);
    for (const p of this.pots) {
      if (p.sleeping) continue;
      p.velocity.y -= 14.5 * subDt;
      p.mesh.position.addScaledVector(p.velocity, subDt);
      p.mesh.rotation.x += p.angVel.x * subDt;
      p.mesh.rotation.y += p.angVel.y * subDt;
      p.mesh.rotation.z += p.angVel.z * subDt;
      if (p.mesh.position.y <= p.floorY + 0.06) {
        p.mesh.position.y = p.floorY + 0.06;
        p.velocity.y = Math.abs(p.velocity.y) > 0.9 ? Math.abs(p.velocity.y) * 0.28 : 0;
        p.velocity.x *= 0.72;
        p.velocity.z *= 0.72;
        p.angVel.multiplyScalar(0.7);
        if (p.velocity.lengthSq() < 0.02) {
          p.sleeping = true;
        }
      }
    }
  }

  public dispose(): void {
    this.posterCanvasTex?.dispose();
    this.texSet.dispose();
  }
}
