import * as THREE from 'three';
import { ColliderBox } from '../config';
import { MaterialLibrary } from '../materials';
import { QualityPreset } from '../main';
import { GAME_CONFIG } from '../../config/gameConfig';
import { audioEngine } from '../../systems/audioEngine';
import { Interactable } from '../../systems/interactable';
import { CornerStoreTextureSet, createCornerStoreTextures } from './cornerStoreTextures';
import { buildSlattedDeliveryCrate } from '../shared/detailedHouseProps';
import { applyAnimeCelShadingToSubtree, makeAnimeToonMaterial } from '../shared/animeCelShading';
import { batchStaticSubtree } from '../shared/staticSceneBatcher';

/**
 * The Corner Store (House 3, id: 'house3_store', Takeshi Goda's Home / Gian's House & Shop) Exterior System.
 * Rebuilt element-by-element to match Blueprint 2C (Front View, Rear View, Side View):
 * - Traditional 2-storey Japanese house + neighborhood corner shop in warm beige plaster (#f2e2c4)
 *   with crisp dark-brown timber corner beams, horizontal belt trim, and grey concrete block yard walls
 * - Grey-green Japanese Kawara clay tile 2F front-facing gable roof (#6d766e) + full-width 1F tiled eaves (hisashi)
 * - Crisp green-and-white vertical striped slanted shop awning (#4ca358 / #fafaf4) across the storefront
 * - Wide wooden-framed sliding glass shopfront doors (with animated Front Rolling Shutter over main entry bay)
 *   and outdoor wooden produce/snack display stands stocked with colorful 3D goods
 * - Right-side front wooden residential door with upper glass pane + warm porch lantern
 * - 2F front-left bedroom window & front-right sliding window with dark-brown slatted wooden balcony
 * - Open East Side Family Genkan entrance, side alley gate, and fenced Rear Delivery Yard with Back Door.
 */
export class CornerStoreExteriorSystem {
  public readonly group = new THREE.Group();
  public readonly localColliders: ColliderBox[] = [];

  public static readonly MIN_X = -4.6;
  public static readonly MAX_X = 9.4;
  public static readonly MIN_Z = -5.2;
  public static readonly MAX_Z = 4.8;
  public static readonly CENTER_X = 2.4;
  public static readonly WIDTH = 14.0;
  public static readonly DEPTH = 10.0;

  private texSet: CornerStoreTextureSet;
  private quality: QualityPreset;

  private readonly wallPlasterMat: THREE.MeshStandardMaterial;
  private readonly kawaraRoofMat: THREE.MeshStandardMaterial;
  private readonly awningMat: THREE.MeshStandardMaterial;
  private readonly signMat: THREE.MeshStandardMaterial;
  private readonly shutterMat: THREE.MeshStandardMaterial;
  private readonly crateMat: THREE.MeshStandardMaterial;

  // Animated Front Rolling Shutter
  private readonly shutterMesh: THREE.Mesh;
  private shutterOpen = false;
  private shutterLerp = 0;

  // Side alley gate (East walkway)
  private readonly sideGatePivot = new THREE.Group();
  private sideGateOpen = true;
  private sideGateLerp = 1;
  private collidersDirty = false;

  // Entry doors in local coordinates (UNCHANGED so main.ts & town pathing remain 100% synced!)
  private readonly frontShutterLocal = new THREE.Vector3(-1.8, 1.15, CornerStoreExteriorSystem.MAX_Z + 0.15);
  private readonly sideGenkanLocal = new THREE.Vector3(CornerStoreExteriorSystem.MAX_X + 0.15, 1.1, 3.2);
  private readonly backDoorLocal = new THREE.Vector3(-2.4, 1.1, CornerStoreExteriorSystem.MIN_Z - 0.15);

  private readonly frontOutsideLocal = new THREE.Vector3(-1.8, 0.0, CornerStoreExteriorSystem.MAX_Z + 1.9);
  private readonly sideGenkanOutsideLocal = new THREE.Vector3(CornerStoreExteriorSystem.MAX_X + 1.35, 0.0, 3.2);
  private readonly backOutsideLocal = new THREE.Vector3(-2.4, 0.0, CornerStoreExteriorSystem.MIN_Z - 1.4);

  constructor(_mats: MaterialLibrary, quality: QualityPreset = 'medium') {
    this.group.name = 'corner_store_exterior';
    this.quality = quality;
    this.texSet = createCornerStoreTextures(quality);

    // =========================================================================
    // MATERIALS (Exact Blueprint 2C / 2E palette!)
    // =========================================================================
    this.wallPlasterMat = makeAnimeToonMaterial({
      color: this.texSet.beigeExteriorPlaster ? '#ffffff' : '#f4e5c8',
      map: this.texSet.beigeExteriorPlaster,
    });
    this.kawaraRoofMat = makeAnimeToonMaterial({
      color: this.texSet.greyGreenKawara ? '#ffffff' : '#737d75',
      map: this.texSet.greyGreenKawara,
      bumpMap: this.texSet.roofTilesBump,
      bumpScale: 0.035,
    });
    this.awningMat = makeAnimeToonMaterial({
      color: this.texSet.greenWhiteAwning ? '#ffffff' : '#52ae5e',
      map: this.texSet.greenWhiteAwning,
    });
    this.signMat = makeAnimeToonMaterial({
      color: this.texSet.signboard ? '#ffffff' : '#f0d692',
      map: this.texSet.signboard,
    });
    this.shutterMat = new THREE.MeshStandardMaterial({
      color: this.texSet.rollingShutter ? '#ffffff' : '#b2bcc6',
      ...(this.texSet.rollingShutter ? { map: this.texSet.rollingShutter } : {}),
      ...(this.texSet.rollingShutterBump ? { bumpMap: this.texSet.rollingShutterBump, bumpScale: 0.03 } : {}),
      roughness: 0.44,
      metalness: 0.5,
    });
    this.crateMat = makeAnimeToonMaterial({
      color: this.texSet.woodCrate ? '#ffffff' : '#cc9e62',
      map: this.texSet.woodCrate,
    });

    const darkTimberMat = new THREE.MeshStandardMaterial({ color: '#5c3c24', roughness: 0.76 });
    const lightWoodMat = new THREE.MeshStandardMaterial({ color: '#c89660', roughness: 0.72 });
    const woodDoorMat = new THREE.MeshStandardMaterial({ color: '#a87244', roughness: 0.68 });
    const ridgeCapMat = new THREE.MeshStandardMaterial({ color: '#4d5650', roughness: 0.64 });
    const concreteMat = new THREE.MeshStandardMaterial({ color: '#d8d7d0', roughness: 0.88 });
    const blockWallMat = new THREE.MeshStandardMaterial({ color: '#cfd3ce', roughness: 0.86 });
    const blockCapMat = new THREE.MeshStandardMaterial({ color: '#b4b9b4', roughness: 0.82 });
    const stoneStepMat = new THREE.MeshStandardMaterial({ color: '#b4b0a6', roughness: 0.86 });
    const metalMat = new THREE.MeshStandardMaterial({ color: '#788490', roughness: 0.4, metalness: 0.52 });
    const fenceWoodMat = new THREE.MeshStandardMaterial({ color: '#8c6744', roughness: 0.82 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: '#cbe8fa',
      roughness: 0.1,
      metalness: 0.08,
      transparent: true,
      opacity: 0.44,
      clearcoat: 0.85,
    });
    const skyWindowGlassMat = new THREE.MeshPhysicalMaterial({
      color: '#aad4f0',
      roughness: 0.12,
      metalness: 0.08,
      clearcoat: 0.82,
    });
    const warmInteriorMat = new THREE.MeshStandardMaterial({
      color: '#fae6ba',
      emissive: '#ecc478',
      emissiveIntensity: 0.34,
      roughness: 0.72,
    });
    const curtainMat = new THREE.MeshStandardMaterial({ color: '#f7f1e0', roughness: 0.86 });
    const lampGlowMat = new THREE.MeshStandardMaterial({
      color: '#fffbe6',
      emissive: '#ffe298',
      emissiveIntensity: 1.15,
      roughness: 0.25,
    });
    const bushDarkMat = new THREE.MeshStandardMaterial({ color: '#488844', roughness: 0.88 });
    const bushLightMat = new THREE.MeshStandardMaterial({ color: '#64aa58', roughness: 0.86 });

    const cx = CornerStoreExteriorSystem.CENTER_X; // 2.4
    const minX = CornerStoreExteriorSystem.MIN_X; // -4.6
    const maxX = CornerStoreExteriorSystem.MAX_X; // +9.4
    const minZ = CornerStoreExteriorSystem.MIN_Z; // -5.2
    const maxZ = CornerStoreExteriorSystem.MAX_Z; // +4.8

    const addMesh = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      x: number,
      y: number,
      z: number,
      rx = 0,
      ry = 0,
      rz = 0,
      castShadow = true
    ): THREE.Mesh => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      m.castShadow = castShadow;
      m.receiveShadow = true;
      this.group.add(m);
      return m;
    };

    const addCollider = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => {
      this.localColliders.push({
        minX: Math.min(x0, x1),
        maxX: Math.max(x0, x1),
        minY: y0,
        maxY: y1,
        minZ: Math.min(z0, z1),
        maxZ: Math.max(z0, z1),
      });
    };

    const buildWindow = (
      wx: number,
      wy: number,
      wz: number,
      w: number,
      h: number,
      side: 'front' | 'back' | 'west' | 'east',
      panes = 2
    ) => {
      const g = new THREE.Group();
      g.position.set(wx, wy, wz);
      if (side === 'back') g.rotation.y = Math.PI;
      else if (side === 'west') g.rotation.y = -Math.PI / 2;
      else if (side === 'east') g.rotation.y = Math.PI / 2;

      const addW = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        m.castShadow = true;
        m.receiveShadow = true;
        g.add(m);
      };
      addW(new THREE.BoxGeometry(w + 0.14, h + 0.14, 0.14), darkTimberMat, 0, 0, 0.02);
      addW(new THREE.BoxGeometry(w - 0.04, h - 0.04, 0.05), skyWindowGlassMat, 0, 0, 0.06);
      // Soft curtains behind glass
      addW(new THREE.BoxGeometry(w * 0.2, h - 0.08, 0.02), curtainMat, -w * 0.36, 0, 0.045);
      addW(new THREE.BoxGeometry(w * 0.2, h - 0.08, 0.02), curtainMat, w * 0.36, 0, 0.045);
      // Center vertical mullion + horizontal crossbar
      for (let i = 1; i < panes; i++) {
        const mx = -w * 0.5 + (w * i) / panes;
        addW(new THREE.BoxGeometry(0.055, h, 0.09), darkTimberMat, mx, 0, 0.08);
      }
      addW(new THREE.BoxGeometry(w, 0.045, 0.09), darkTimberMat, 0, 0.05, 0.08);
      // Sill
      addW(new THREE.BoxGeometry(w + 0.24, 0.07, 0.18), darkTimberMat, 0, -h * 0.5 - 0.05, 0.07);
      this.group.add(g);
    };

    // =========================================================================
    // 1. PAVED FORECOURT, SIDE WALKWAY & REAR DELIVERY YARD
    // =========================================================================
    addMesh(new THREE.BoxGeometry(15.8, 0.08, 3.2), concreteMat, cx + 0.4, 0.04, maxZ + 1.55, 0, 0, 0, false);
    addMesh(new THREE.BoxGeometry(2.2, 0.07, 13.4), concreteMat, maxX + 1.1, 0.035, -0.4, 0, 0, 0, false);
    addMesh(new THREE.BoxGeometry(14.4, 0.07, 3.4), concreteMat, cx, 0.035, minZ - 1.7, 0, 0, 0, false);
    addMesh(new THREE.BoxGeometry(15.8, 0.1, 0.16), stoneStepMat, cx + 0.4, 0.05, maxZ + 3.12, 0, 0, 0, false);

    // =========================================================================
    // 2. MAIN BUILDING VOLUMES (BLUEPRINT 2C — TRADITIONAL JAPANESE 2F HOUSE + SHOP)
    // =========================================================================
    // Concrete foundation plinth
    addMesh(new THREE.BoxGeometry(14.16, 0.28, 10.16), stoneStepMat, cx, 0.14, -0.2);

    // 2A. 1F Full-Width Shop & Family Living Volume (x: -4.6..+9.4, z: -5.2..+4.8, y: 0.28..3.32)
    addMesh(new THREE.BoxGeometry(14.0, 3.04, 10.0), this.wallPlasterMat, cx, 1.8, -0.2);
    // Dark-brown corner & intermediate structural timber pilasters (1F)
    for (const px of [minX + 0.08, 4.92, maxX - 0.08]) {
      addMesh(new THREE.BoxGeometry(0.18, 3.08, 0.18), darkTimberMat, px, 1.8, maxZ - 0.04);
      addMesh(new THREE.BoxGeometry(0.18, 3.08, 0.18), darkTimberMat, px, 1.8, minZ + 0.04);
    }

    // 2B. 2F Slightly Set-Back Bedroom Volume (x: -3.5..+8.4, z: -4.5..+3.95, y: 3.32..6.26)
    const uMinX = -3.5;
    const uMaxX = 8.4;
    const uMinZ = -4.5;
    const uMaxZ = 3.95;
    const uW = uMaxX - uMinX; // 11.9
    const uD = uMaxZ - uMinZ; // 8.45
    const uCx = (uMinX + uMaxX) * 0.5; // 2.45
    const uCz = (uMinZ + uMaxZ) * 0.5; // -0.275
    addMesh(new THREE.BoxGeometry(uW, 2.94, uD), this.wallPlasterMat, uCx, 4.79, uCz);

    // Dark-brown timber corner posts & horizontal fascia trim on 2F
    for (const px of [uMinX + 0.07, uMaxX - 0.07]) {
      for (const pz of [uMinZ + 0.07, uMaxZ - 0.07]) {
        addMesh(new THREE.BoxGeometry(0.16, 2.96, 0.16), darkTimberMat, px, 4.79, pz);
      }
    }
    addMesh(new THREE.BoxGeometry(uW + 0.14, 0.14, uD + 0.14), darkTimberMat, uCx, 6.24, uCz);
    addMesh(new THREE.BoxGeometry(14.12, 0.14, 10.12), darkTimberMat, cx, 3.3, -0.2);

    // Main building solid collider
    addCollider(minX, maxX, 0, 6.8, minZ, maxZ);

    // =========================================================================
    // 3. GREY-GREEN KAWARA TILED ROOFS (BLUEPRINT 2C SIGNATURE SILHOUETTE!)
    // =========================================================================
    // 3A. Full-Width 1F Kawara Tiled Eaves / Skirt Roof wrapping all 4 sides!
    // Front 1F tiled eaves above the shopfront & residential door
    addMesh(new THREE.BoxGeometry(14.7, 0.16, 1.38), this.kawaraRoofMat, cx, 3.42, maxZ + 0.42, 0.28, 0, 0);
    addMesh(new THREE.BoxGeometry(14.74, 0.09, 0.09), darkTimberMat, cx, 3.2, maxZ + 1.08, 0, 0, 0, false);
    // Rear 1F tiled eaves
    addMesh(new THREE.BoxGeometry(14.7, 0.16, 1.15), this.kawaraRoofMat, cx, 3.44, minZ - 0.3, -0.26, 0, 0);
    // West & East 1F tiled skirt roofs connecting the wider 1F to set-back 2F
    addMesh(new THREE.BoxGeometry(1.55, 0.16, 11.1), this.kawaraRoofMat, minX + 0.55, 3.44, -0.2, 0, 0, 0.26);
    addMesh(new THREE.BoxGeometry(1.48, 0.16, 11.1), this.kawaraRoofMat, maxX - 0.5, 3.44, -0.2, 0, 0, -0.26);

    // 3B. 2F Front-Facing Traditional Gable Roof (ridge runs N-S along Z, slopes shed West & East!)
    const roofBaseY = 6.26;
    const roofPeakH = 2.08;
    const halfSpanX = uW * 0.5 + 0.85; // 6.8 m half-span with generous Japanese eaves
    const slopeLen = Math.hypot(halfSpanX, roofPeakH);
    const slopeAng = Math.atan2(roofPeakH, halfSpanX);
    const roofLenZ = uD + 1.25; // 9.7 m

    // West slope & East slope
    addMesh(
      new THREE.BoxGeometry(slopeLen, 0.18, roofLenZ),
      this.kawaraRoofMat,
      uCx - halfSpanX * 0.5,
      roofBaseY + roofPeakH * 0.5,
      uCz,
      0,
      0,
      slopeAng
    );
    addMesh(
      new THREE.BoxGeometry(slopeLen, 0.18, roofLenZ),
      this.kawaraRoofMat,
      uCx + halfSpanX * 0.5,
      roofBaseY + roofPeakH * 0.5,
      uCz,
      0,
      0,
      -slopeAng
    );
    // Prominent Kawara ridge cap & end finials (onigawara)
    addMesh(new THREE.BoxGeometry(0.36, 0.26, roofLenZ + 0.18), ridgeCapMat, uCx, roofBaseY + roofPeakH + 0.12, uCz);
    addMesh(new THREE.BoxGeometry(0.46, 0.36, 0.18), ridgeCapMat, uCx, roofBaseY + roofPeakH + 0.16, uCz + roofLenZ * 0.5 + 0.06);
    addMesh(new THREE.BoxGeometry(0.46, 0.36, 0.18), ridgeCapMat, uCx, roofBaseY + roofPeakH + 0.16, uCz - roofLenZ * 0.5 - 0.06);

    // Front & Rear Beige Plaster Gable Triangles + Dark-Brown Bargeboards
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-uW * 0.5, 0);
    gableShape.lineTo(uW * 0.5, 0);
    gableShape.lineTo(0, roofPeakH - 0.08);
    gableShape.closePath();
    const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 0.22, bevelEnabled: false });
    addMesh(gableGeo, this.wallPlasterMat, uCx, roofBaseY, uMaxZ - 0.22);
    addMesh(gableGeo, this.wallPlasterMat, uCx, roofBaseY, uMinZ);

    // Front & Rear dark-brown bargeboards
    for (const bz of [uCz + roofLenZ * 0.5 - 0.04, uCz - roofLenZ * 0.5 + 0.04]) {
      addMesh(
        new THREE.BoxGeometry(slopeLen + 0.1, 0.16, 0.1),
        darkTimberMat,
        uCx - halfSpanX * 0.5,
        roofBaseY + roofPeakH * 0.5 - 0.04,
        bz,
        0,
        0,
        slopeAng
      );
      addMesh(
        new THREE.BoxGeometry(slopeLen + 0.1, 0.16, 0.1),
        darkTimberMat,
        uCx + halfSpanX * 0.5,
        roofBaseY + roofPeakH * 0.5 - 0.04,
        bz,
        0,
        0,
        -slopeAng
      );
    }

    // =========================================================================
    // 4. FRONT STOREFRONT FACADE (BLUEPRINT 2C FRONT VIEW!)
    // =========================================================================
    const shopMinX = -4.35;
    const shopMaxX = 4.65;
    const shopW = shopMaxX - shopMinX; // 9.0 m
    const shopCx = (shopMinX + shopMaxX) * 0.5; // +0.15

    // 4A. Crisp Green-and-White Striped Slanted Shop Awning (Blueprint 2C Front View!)
    addMesh(new THREE.BoxGeometry(shopW + 0.35, 0.09, 1.72), this.awningMat, shopCx, 2.84, maxZ + 0.82, 0.28, 0, 0);
    addMesh(new THREE.BoxGeometry(shopW + 0.38, 0.2, 0.06), this.awningMat, shopCx, 2.52, maxZ + 1.64, 0, 0, 0, false);
    for (const ax of [shopMinX, shopCx, shopMaxX]) {
      addMesh(new THREE.CylinderGeometry(0.026, 0.026, 1.54, 8), metalMat, ax, 2.54, maxZ + 0.78, -0.46, 0, 0, false);
    }

    // Compact wooden shop nameplate tucked neatly under the eaves ("剛田商店")
    addMesh(new THREE.BoxGeometry(3.2, 0.42, 0.09), darkTimberMat, shopCx, 3.08, maxZ + 0.08);
    addMesh(new THREE.PlaneGeometry(3.04, 0.32), this.signMat, shopCx, 3.08, maxZ + 0.135, 0, 0, 0, false);

    // 4B. Wide Wooden-Framed Sliding Glass Storefront Doors + Visible Stocked Shop Interior
    addMesh(new THREE.BoxGeometry(shopW, 2.48, 0.14), darkTimberMat, shopCx, 1.38, maxZ + 0.04);
    addMesh(new THREE.BoxGeometry(shopW - 0.22, 2.28, 0.04), warmInteriorMat, shopCx, 1.38, maxZ + 0.01, 0, 0, 0, false);
    // Visible stocked goods shelves behind the glass panes
    const dispColors = ['#e04f3e', '#f2c138', '#489cd4', '#58b262', '#eb883e', '#d6669c'];
    for (const shelfY of [1.05, 1.62]) {
      addMesh(new THREE.BoxGeometry(shopW - 0.4, 0.04, 0.14), lightWoodMat, shopCx, shelfY, maxZ + 0.06, 0, 0, 0, false);
      for (let gi = 0; gi < 18; gi++) {
        const gx = shopMinX + 0.45 + gi * 0.46;
        const gMat = new THREE.MeshStandardMaterial({
          color: dispColors[(gi + Math.round(shelfY)) % dispColors.length],
          roughness: 0.45,
        });
        addMesh(new THREE.BoxGeometry(0.2, 0.26, 0.1), gMat, gx, shelfY + 0.15, maxZ + 0.06, 0, 0.05, 0, false);
      }
    }
    // Translucent bright sliding glass panes + 4 vertical timber door stiles + wood kickplates
    addMesh(new THREE.BoxGeometry(shopW - 0.22, 2.28, 0.04), glassMat, shopCx, 1.38, maxZ + 0.11, 0, 0, 0, false);
    for (const mx of [-2.85, -1.1, 0.65, 2.4, 4.15]) {
      addMesh(new THREE.BoxGeometry(0.08, 2.34, 0.12), lightWoodMat, mx, 1.38, maxZ + 0.12, 0, 0, 0, false);
    }
    addMesh(new THREE.BoxGeometry(shopW - 0.18, 0.44, 0.1), lightWoodMat, shopCx, 0.44, maxZ + 0.12, 0, 0, 0, false);

    // 4C. Animated Front Rolling Shutter over main shop entry bay (x = -1.8, width 3.6 m)
    const shutterW = 3.6;
    const shutterH = 2.34;
    const shutterX = -1.8;
    addMesh(new THREE.BoxGeometry(shutterW + 0.22, 0.24, 0.26), metalMat, shutterX, 2.6, maxZ + 0.14);
    this.shutterMesh = addMesh(
      new THREE.BoxGeometry(shutterW, shutterH, 0.07),
      this.shutterMat,
      shutterX,
      1.36,
      maxZ + 0.15
    );

    // 4D. Outdoor Wooden Produce & Snack Display Stand on Right Side of Storefront (Blueprint 2C Front View!)
    // Positioned at x: 1.9..4.3 so it never blocks the shutter entry at x = -1.8!
    const standX = 3.15;
    const standZ = maxZ + 0.56;
    addMesh(new THREE.BoxGeometry(2.35, 0.78, 0.64), lightWoodMat, standX, 0.47, standZ);
    addMesh(new THREE.BoxGeometry(2.42, 0.06, 0.7), darkTimberMat, standX, 0.87, standZ);
    // Slanted top produce bins with colorful 3D fruit & snack boxes
    const produceCols = ['#e6543c', '#f5b836', '#5cb456', '#f28238', '#d94862', '#649ed6'];
    for (let b = 0; b < 5; b++) {
      const bx = standX - 0.9 + b * 0.45;
      addMesh(new THREE.BoxGeometry(0.38, 0.16, 0.52), this.crateMat, bx, 0.96, standZ, 0.16, 0, 0);
      const pMat = new THREE.MeshStandardMaterial({ color: produceCols[b % produceCols.length], roughness: 0.55 });
      for (let k = 0; k < 3; k++) {
        addMesh(new THREE.SphereGeometry(0.075, 8, 8), pMat, bx - 0.08 + k * 0.08, 1.06, standZ + (k % 2 ? 0.08 : -0.06), 0, 0, 0, false);
      }
    }
    addCollider(standX - 1.22, standX + 1.22, 0, 1.2, maxZ + 0.14, maxZ + 0.94);

    // Left corner slatted delivery crates (clear of the shutter entry!)
    const extCrate1 = buildSlattedDeliveryCrate(0xc69454, 0.56);
    extCrate1.position.set(-4.35, 0.08, maxZ + 0.56);
    extCrate1.rotation.y = 0.05;
    this.group.add(extCrate1);
    const extCrate2 = buildSlattedDeliveryCrate(0xba8648, 0.56);
    extCrate2.position.set(-4.34, 0.6, maxZ + 0.55);
    extCrate2.rotation.y = -0.04;
    this.group.add(extCrate2);
    addCollider(-4.72, -3.96, 0, 1.18, maxZ + 0.22, maxZ + 0.9);

    // 4E. Right-Side Front Residential Entrance Door (Blueprint 2C Front View!)
    const frontResDoorX = 7.15;
    addMesh(new THREE.BoxGeometry(1.58, 0.16, 0.72), stoneStepMat, frontResDoorX, 0.12, maxZ + 0.36, 0, 0, 0, false);
    addMesh(new THREE.BoxGeometry(1.38, 2.28, 0.16), darkTimberMat, frontResDoorX, 1.32, maxZ + 0.05);
    addMesh(new THREE.BoxGeometry(1.12, 2.1, 0.09), woodDoorMat, frontResDoorX, 1.3, maxZ + 0.09);
    // Upper frosted glass window pane + brass handle
    addMesh(new THREE.BoxGeometry(0.76, 0.72, 0.06), skyWindowGlassMat, frontResDoorX, 1.78, maxZ + 0.12, 0, 0, 0, false);
    addMesh(new THREE.BoxGeometry(0.05, 0.72, 0.08), darkTimberMat, frontResDoorX, 1.78, maxZ + 0.13, 0, 0, 0, false);
    addMesh(new THREE.BoxGeometry(0.04, 0.2, 0.06), metalMat, frontResDoorX - 0.42, 1.18, maxZ + 0.15, 0, 0, 0, false);
    // Warm porch wall lantern beside front residential door
    addMesh(new THREE.BoxGeometry(0.2, 0.32, 0.2), darkTimberMat, frontResDoorX + 0.92, 2.08, maxZ + 0.14);
    addMesh(new THREE.BoxGeometry(0.14, 0.22, 0.14), lampGlowMat, frontResDoorX + 0.92, 2.08, maxZ + 0.14, 0, 0, 0, false);

    // =========================================================================
    // 5. 2F FRONT WINDOWS & WOODEN SLATTED BALCONY (BLUEPRINT 2C FRONT VIEW!)
    // =========================================================================
    // 2F Front-Left Window (above shop)
    buildWindow(-0.65, 4.92, uMaxZ + 0.02, 2.65, 1.36, 'front', 2);

    // 2F Front-Right Sliding Glass Window + Slatted Dark-Brown Wooden Balcony
    const balX = 4.65;
    const balW = 4.55;
    const balY = 3.88;
    const balD = 1.05;
    const balZ = uMaxZ + balD * 0.5;
    buildWindow(balX, 4.96, uMaxZ + 0.02, 3.35, 1.84, 'front', 2);
    // Balcony deck & railing
    addMesh(new THREE.BoxGeometry(balW, 0.12, balD), darkTimberMat, balX, balY, balZ);
    addMesh(new THREE.BoxGeometry(balW + 0.06, 0.08, 0.09), darkTimberMat, balX, balY + 0.92, uMaxZ + balD - 0.04);
    addMesh(new THREE.BoxGeometry(balW, 0.06, 0.06), darkTimberMat, balX, balY + 0.12, uMaxZ + balD - 0.04);
    for (const bx of [balX - balW * 0.5 + 0.05, balX + balW * 0.5 - 0.05]) {
      addMesh(new THREE.BoxGeometry(0.08, 0.94, balD), darkTimberMat, bx, balY + 0.47, balZ);
    }
    for (let rx = balX - balW * 0.5 + 0.22; rx <= balX + balW * 0.5 - 0.2; rx += 0.2) {
      addMesh(new THREE.BoxGeometry(0.048, 0.76, 0.042), lightWoodMat, rx, balY + 0.52, uMaxZ + balD - 0.04, 0, 0, 0, false);
    }

    // 2F & 1F Rear and Side Windows (Blueprint 2C Rear View & Side View!)
    buildWindow(0.1, 4.92, uMinZ - 0.02, 2.2, 1.28, 'back', 2);
    buildWindow(4.8, 4.92, uMinZ - 0.02, 2.2, 1.28, 'back', 2);
    buildWindow(4.9, 1.85, minZ - 0.02, 2.4, 1.26, 'back', 2); // Kitchen north window
    buildWindow(0.8, 2.1, minZ - 0.02, 1.35, 0.82, 'back', 2); // High bathroom/toilet north window

    // West & East Side Windows (Blueprint 2C Side View!)
    buildWindow(uMinX - 0.02, 4.92, -0.35, 2.2, 1.26, 'west', 2);
    buildWindow(minX - 0.02, 1.75, -0.6, 2.5, 1.56, 'west', 2); // Living room wide window
    buildWindow(uMaxX + 0.02, 4.92, -0.35, 2.2, 1.26, 'east', 2);

    // =========================================================================
    // 6. EAST SIDE FAMILY GENKAN ENTRANCE (OPEN AT START), BLOCK WALLS & ALLEY GATE
    // =========================================================================
    addMesh(new THREE.BoxGeometry(1.22, 0.13, 2.25), this.kawaraRoofMat, maxX + 0.56, 2.58, 3.2, 0, 0, -0.26);
    for (const bz of [2.25, 4.15]) {
      addMesh(new THREE.BoxGeometry(0.86, 0.08, 0.08), darkTimberMat, maxX + 0.44, 2.44, bz);
    }
    addMesh(new THREE.BoxGeometry(0.78, 0.18, 1.58), stoneStepMat, maxX + 0.39, 0.12, 3.2, 0, 0, 0, false);
    addMesh(new THREE.BoxGeometry(0.18, 2.18, 1.44), darkTimberMat, maxX + 0.04, 1.24, 3.2);
    addMesh(new THREE.BoxGeometry(0.08, 2.0, 1.16), warmInteriorMat, maxX + 0.08, 1.2, 3.2, 0, 0, 0, false);
    addMesh(new THREE.BoxGeometry(0.1, 2.0, 0.66), woodDoorMat, maxX + 0.14, 1.2, 3.6);
    for (let sz = 3.34; sz <= 3.86; sz += 0.1) {
      addMesh(new THREE.BoxGeometry(0.12, 1.72, 0.025), darkTimberMat, maxX + 0.15, 1.22, sz, 0, 0, 0, false);
    }
    addMesh(new THREE.BoxGeometry(0.22, 0.34, 0.22), darkTimberMat, maxX + 0.2, 2.18, 2.32);
    addMesh(new THREE.BoxGeometry(0.16, 0.24, 0.16), lampGlowMat, maxX + 0.2, 2.18, 2.32, 0, 0, 0, false);

    // East alley concrete block post + interactive wooden swing gate at z = maxZ
    addMesh(new THREE.BoxGeometry(0.24, 1.48, 0.24), blockWallMat, maxX + 0.16, 0.74, maxZ + 0.05);
    addMesh(new THREE.BoxGeometry(0.24, 1.48, 0.24), blockWallMat, maxX + 1.85, 0.74, maxZ + 0.05);
    this.sideGatePivot.position.set(maxX + 1.74, 0.0, maxZ + 0.05);
    const gateLeaf = new THREE.Mesh(new THREE.BoxGeometry(1.42, 1.18, 0.09), fenceWoodMat);
    gateLeaf.position.set(-0.71, 0.68, 0);
    gateLeaf.castShadow = true;
    gateLeaf.receiveShadow = true;
    this.sideGatePivot.add(gateLeaf);
    this.sideGatePivot.rotation.y = 1.42;
    this.group.add(this.sideGatePivot);

    // Decorative green anime bushes flanking front-left and front-right corners (clear of doors/gate!)
    const addBush = (bx: number, bz: number, s = 1.0) => {
      addMesh(new THREE.SphereGeometry(0.56 * s, 10, 8), bushDarkMat, bx, 0.42 * s, bz, 0, 0, 0, false);
      addMesh(new THREE.SphereGeometry(0.42 * s, 10, 8), bushLightMat, bx + 0.26 * s, 0.56 * s, bz + 0.14 * s, 0, 0, 0, false);
      addMesh(new THREE.SphereGeometry(0.36 * s, 10, 8), bushLightMat, bx - 0.22 * s, 0.36 * s, bz - 0.12 * s, 0, 0, 0, false);
    };
    addBush(minX - 0.65, maxZ + 0.55, 1.05);
    addBush(maxX + 1.85, maxZ + 0.85, 0.92);

    // =========================================================================
    // 7. REAR DELIVERY YARD, BACK DOOR & CONCRETE BLOCK PERIMETER WALL
    // =========================================================================
    addMesh(new THREE.BoxGeometry(1.24, 2.14, 0.16), darkTimberMat, -2.4, 1.2, minZ - 0.04);
    addMesh(new THREE.BoxGeometry(1.04, 1.98, 0.1), woodDoorMat, -2.4, 1.18, minZ - 0.08);
    addMesh(new THREE.BoxGeometry(1.48, 0.12, 0.85), this.kawaraRoofMat, -2.4, 2.44, minZ - 0.36, -0.22, 0, 0);
    addMesh(new THREE.BoxGeometry(1.24, 0.16, 0.72), stoneStepMat, -2.4, 0.1, minZ - 0.36, 0, 0, 0, false);

    // Neat grey concrete block rear & side perimeter walls (Blueprint 2C!)
    addMesh(new THREE.BoxGeometry(11.6, 1.32, 0.16), blockWallMat, 1.2, 0.68, minZ - 3.2);
    addMesh(new THREE.BoxGeometry(11.68, 0.08, 0.22), blockCapMat, 1.2, 1.36, minZ - 3.2);
    addCollider(-4.6, 7.0, 0, 1.4, minZ - 3.3, minZ - 3.1);

    addMesh(new THREE.BoxGeometry(0.16, 1.32, 3.25), blockWallMat, minX, 0.68, minZ - 1.6);
    addMesh(new THREE.BoxGeometry(0.22, 0.08, 3.3), blockCapMat, minX, 1.36, minZ - 1.6);
    addCollider(minX - 0.1, minX + 0.1, 0, 1.4, minZ - 3.25, minZ);

    addMesh(new THREE.BoxGeometry(0.16, 1.32, 13.0), blockWallMat, maxX + 1.95, 0.68, -1.7);
    addMesh(new THREE.BoxGeometry(0.22, 0.08, 13.08), blockCapMat, maxX + 1.95, 1.36, -1.7);
    addCollider(maxX + 1.85, maxX + 2.08, 0, 1.4, minZ - 3.2, maxZ);

    const rCrate1 = buildSlattedDeliveryCrate(0xc28f4e, 0.56);
    rCrate1.position.set(1.6, 0.07, minZ - 0.65);
    this.group.add(rCrate1);
    const rCrate2 = buildSlattedDeliveryCrate(0xcc9b5c, 0.56);
    rCrate2.position.set(1.64, 0.58, minZ - 0.63);
    rCrate2.rotation.y = 0.14;
    this.group.add(rCrate2);
    const rCrate3 = buildSlattedDeliveryCrate(0xb88446, 0.56);
    rCrate3.position.set(2.35, 0.07, minZ - 0.62);
    rCrate3.rotation.y = -0.09;
    this.group.add(rCrate3);

    // Merge static architectural/crate meshes by material before anime outline pass (identical visuals, far fewer draw calls)
    batchStaticSubtree(this.group, {
      excludeRoots: [this.shutterMesh, this.sideGatePivot],
    });

    // Upgrade remaining matte architectural, foliage & display stand meshes to crisp 3D anime cel-shading
    applyAnimeCelShadingToSubtree(this.group);
  }

  private toWorld(local: THREE.Vector3): THREE.Vector3 {
    this.group.updateMatrixWorld(true);
    return local.clone().applyMatrix4(this.group.matrixWorld);
  }

  public setShutterOpen(open: boolean): void {
    this.shutterOpen = open;
  }

  public isShutterOpen(): boolean {
    return this.shutterOpen;
  }

  public getFrontShutterWorldPos(): THREE.Vector3 {
    return this.toWorld(this.frontShutterLocal);
  }

  public getSideGenkanWorldPos(): THREE.Vector3 {
    return this.toWorld(this.sideGenkanLocal);
  }

  public getBackDoorWorldPos(): THREE.Vector3 {
    return this.toWorld(this.backDoorLocal);
  }

  public getSpawnOutsidePos(exitKind: 'front' | 'side' | 'back' = 'side'): {
    pos: THREE.Vector3;
    yaw: number;
  } {
    if (exitKind === 'front') {
      return { pos: this.toWorld(this.frontOutsideLocal), yaw: Math.PI };
    }
    if (exitKind === 'back') {
      return { pos: this.toWorld(this.backOutsideLocal), yaw: 0 };
    }
    return { pos: this.toWorld(this.sideGenkanOutsideLocal), yaw: -Math.PI * 0.5 };
  }

  public getCompareRefCameraPose(): { pos: THREE.Vector3; lookAt: THREE.Vector3; fov: number } {
    const camPos = this.toWorld(new THREE.Vector3(2.2, 2.3, CornerStoreExteriorSystem.MAX_Z + 14.4));
    const lookAt = this.toWorld(new THREE.Vector3(2.2, 3.4, CornerStoreExteriorSystem.MAX_Z));
    return { pos: camPos, lookAt, fov: 46 };
  }

  public collectStoreInteractables(out: Interactable[]): void {
    const gateWorld = this.toWorld(
      new THREE.Vector3(CornerStoreExteriorSystem.MAX_X + 1.0, 0.85, CornerStoreExteriorSystem.MAX_Z + 0.05)
    );
    out.push({
      id: 'h3_ext_side_gate',
      label: this.sideGateOpen ? 'Close Side Alley Gate' : 'Open Side Alley Gate',
      range: 2.2,
      position: gateWorld,
      targetObject: this.sideGatePivot,
      action: 'custom',
      onInteract: () => {
        this.sideGateOpen = !this.sideGateOpen;
        this.collidersDirty = true;
        audioEngine.playSfx('gate_creak', gateWorld, 0.85, GAME_CONFIG.noiseRadii.gardenGate);
        return this.sideGateOpen ? 'Opened the side alley gate.' : 'Closed the side alley gate.';
      },
    });
  }

  public consumeCollidersDirty(): boolean {
    const v = this.collidersDirty;
    this.collidersDirty = false;
    return v;
  }

  public getDynamicWorldColliders(): ColliderBox[] {
    const out: ColliderBox[] = [];
    const offset = this.toWorld(new THREE.Vector3(0, 0, 0));
    if (!this.sideGateOpen && this.sideGateLerp < 0.45) {
      out.push({
        minX: offset.x + CornerStoreExteriorSystem.MAX_X + 0.15,
        maxX: offset.x + CornerStoreExteriorSystem.MAX_X + 1.85,
        minY: 0,
        maxY: 1.35,
        minZ: offset.z + CornerStoreExteriorSystem.MAX_Z - 0.1,
        maxZ: offset.z + CornerStoreExteriorSystem.MAX_Z + 0.2,
      });
    }
    return out;
  }

  public setQuality(quality: QualityPreset): void {
    if (this.quality === quality) return;
    this.quality = quality;
    const prev = this.texSet;
    this.texSet = createCornerStoreTextures(quality);
    const apply = (
      mat: THREE.MeshToonMaterial | THREE.MeshStandardMaterial,
      map: THREE.CanvasTexture | null,
      bump?: THREE.CanvasTexture | null
    ) => {
      mat.map = map;
      if (bump !== undefined) mat.bumpMap = bump;
      mat.needsUpdate = true;
    };
    apply(this.wallPlasterMat, this.texSet.beigeExteriorPlaster);
    apply(this.kawaraRoofMat, this.texSet.greyGreenKawara, this.texSet.roofTilesBump);
    apply(this.awningMat, this.texSet.greenWhiteAwning);
    apply(this.signMat, this.texSet.signboard);
    apply(this.shutterMat, this.texSet.rollingShutter, this.texSet.rollingShutterBump);
    apply(this.crateMat, this.texSet.woodCrate);
    prev.dispose();
  }

  public update(dt: number): void {
    const shutterTarget = this.shutterOpen ? 1 : 0;
    if (Math.abs(this.shutterLerp - shutterTarget) > 0.002) {
      this.shutterLerp += (shutterTarget - this.shutterLerp) * Math.min(1, dt * 3.5);
      const sy = Math.max(0.06, 1 - this.shutterLerp * 0.94);
      this.shutterMesh.scale.y = sy;
      this.shutterMesh.position.y = 2.53 - (2.34 * sy) * 0.5;
    }

    const gateTarget = this.sideGateOpen ? 1 : 0;
    if (Math.abs(this.sideGateLerp - gateTarget) > 0.002) {
      const prevOpen = this.sideGateLerp >= 0.45;
      this.sideGateLerp += (gateTarget - this.sideGateLerp) * Math.min(1, dt * 6.5);
      this.sideGatePivot.rotation.y = THREE.MathUtils.lerp(0, 1.42, this.sideGateLerp);
      if ((this.sideGateLerp >= 0.45) !== prevOpen) this.collidersDirty = true;
    }
  }

  public dispose(): void {
    this.texSet.dispose();
  }
}
