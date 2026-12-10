import * as THREE from 'three';
import { ColliderBox, PALETTE } from '../config';
import { MaterialLibrary } from '../materials';
import { GAME_CONFIG, QualityTier } from '../../config/gameConfig';
import { NAMES } from '../../config/names';
import { audioEngine } from '../../systems/audioEngine';
import { Interactable } from '../../systems/interactable';
import { KoiFishAnim } from '../editor/chunkBuilders';
import { applyAnimeCelShadingToSubtree } from '../shared/animeCelShading';
import { batchStaticSubtree } from '../shared/staticSceneBatcher';
import { createMansionTextures, MansionTextureSet } from './mansionTextures';

/**
 * Architectural Exterior System for Suneo Honekawa's Residence (House 4 — house4_mansion).
 * Mounted inside `landmark_suneo` at world (60.0, 0, 8.4), facing West (-X) straight toward
 * Tsukimidai Street (`lane_z_44` at x = 44.2) so players see the exact Panel A & Panel D Front View:
 *
 * - Center-Front (`x = -12.2, z = 3.5`): Monumental Stone Gatehouse & Double-Arched Oak/Iron
 *   Main Entrance Gate (solid paneled doors + wrought-iron upper grille, swings wide on unlock),
 *   flanked by street-side Brass Mailbox (`gate_key` + note) & Intercom.
 * - Center Axis (`z = 3.5`): Wide Marble Courtyard Path -> 3-Step Portico Stairs ->
 *   Twin-Column Classical Entrance Portico with Purple Gable Pediment & Mahogany Double Doors.
 * - Left Wing Garden (`z = -6.2 .. +1.6`): Naturalistic Turquoise Koi Pond, River Boulders,
 *   5 Animated Koi, Arched Red-Oak Bridge, Hexagonal Purple-Roofed Gazebo, Tiered Stone Fountain,
 *   3 Stone Lanterns (Lantern #2 holds Part 1), Cloud-Pruned Niwaki Pines & Azaleas.
 * - Right Wing Driveway & Garage (`z = +5.6 .. +12.2`): Arched Iron Driveway Gate, Cobble Apron,
 *   Attached 6x6 m Purple-Roofed Garage with Open Ribbed Shutter & Suneo's Blue-Purple Luxury Sedan.
 * - 2-Storey Luxury Mansion (`x = +0.2 .. +11.6, z = -4.2 .. +10.8`): Warm cream stucco + stone
 *   plinth + corner quoins, multi-pane blue-glass windows, 2F Wraparound Glass-Balustrade Terrace,
 *   2F Center Atrium Dormer Gable, and Layered Glazed Purple Kawara Roofs with unified 3D anime
 *   cel-shading & crisp ink outlines.
 */
export class MansionExteriorSystem {
  public readonly group = new THREE.Group();
  public readonly localColliders: ColliderBox[] = [];
  public readonly koiFish: KoiFishAnim[] = [];

  private texSet: MansionTextureSet;
  private quality: QualityTier;

  private readonly wallMat: THREE.MeshStandardMaterial;
  private readonly roofMat: THREE.MeshStandardMaterial;
  private readonly ridgeMat: THREE.MeshStandardMaterial;
  private readonly trimMat: THREE.MeshStandardMaterial;
  private readonly stoneMat: THREE.MeshStandardMaterial;
  private readonly glassMat: THREE.MeshPhysicalMaterial;

  // Animated interactive elements (Double Main Entrance Gate + Driveway Gate + Lantern #2 + Mailbox)
  private readonly mainGateLeftPivot = new THREE.Group();
  private readonly mainGateRightPivot = new THREE.Group();
  private readonly driveGateLeftPivot = new THREE.Group();
  private readonly driveGateRightPivot = new THREE.Group();
  private pedGateOpen = false;
  private pedGateLerp = 0;
  private collidersDirty = false;

  private readonly lantern2CapPivot = new THREE.Group();
  private lantern2Opened = false;
  private lantern2Lerp = 0;
  private lanternPartCollected = false;
  private readonly lanternPartOrb: THREE.Group;

  private readonly mailboxFlap = new THREE.Group();
  private mailboxOpened = false;

  // Key interactive points in local coordinates (mounted at 60.0, 0, 8.4)
  private readonly mainDoorLocal = new THREE.Vector3(0.24, 1.32, 3.5);
  private readonly garageDoorLocal = new THREE.Vector3(-3.65, 1.25, 6.72);
  private readonly pedGateLocal = new THREE.Vector3(-12.2, 1.15, 3.5);
  private readonly driveGateLocal = new THREE.Vector3(-12.2, 1.15, 9.3);
  private readonly mailboxLocal = new THREE.Vector3(-12.68, 1.08, 6.05);
  private readonly intercomLocal = new THREE.Vector3(-12.68, 1.25, 1.15);
  private readonly lantern2Local = new THREE.Vector3(-7.8, 0.85, 0.25);
  private readonly extJunctionLocal = new THREE.Vector3(-1.8, 1.35, 6.08);

  // Outside spawn positions after exiting interior doors (verified clear of all colliders!)
  private readonly outsideMainLocal = new THREE.Vector3(-2.85, 0.0, 3.5);
  private readonly outsideGarageLocal = new THREE.Vector3(-5.15, 0.0, 6.72);
  private readonly outsideTrellisLocal = new THREE.Vector3(-0.9, 0.0, -5.05);

  private extCamDisabledSec = 0;
  private readonly extCamLedMat: THREE.MeshBasicMaterial;

  constructor(mats: MaterialLibrary, quality: QualityTier = 'medium') {
    this.group.name = 'mansion_exterior_system';
    this.quality = quality;
    this.texSet = createMansionTextures(quality);

    this.wallMat = new THREE.MeshStandardMaterial({
      color: this.texSet.ashlarWall ? '#ffffff' : '#f3e4c8',
      ...(this.texSet.ashlarWall ? { map: this.texSet.ashlarWall } : {}),
      ...(this.texSet.ashlarWallBump ? { bumpMap: this.texSet.ashlarWallBump, bumpScale: 0.02 } : {}),
      roughness: 0.82,
    });
    this.roofMat = new THREE.MeshStandardMaterial({
      color: this.texSet.slateRoof ? '#ffffff' : PALETTE.suneoRoof,
      ...(this.texSet.slateRoof ? { map: this.texSet.slateRoof } : {}),
      ...(this.texSet.slateRoofBump ? { bumpMap: this.texSet.slateRoofBump, bumpScale: 0.032 } : {}),
      roughness: 0.56,
      metalness: 0.06,
    });
    this.ridgeMat = new THREE.MeshStandardMaterial({ color: '#463268', roughness: 0.52, metalness: 0.1 });
    const whiteFasciaMat = new THREE.MeshStandardMaterial({ color: '#f6f3ec', roughness: 0.62 });
    this.trimMat = new THREE.MeshStandardMaterial({ color: '#6b472b', roughness: 0.72 });
    this.stoneMat = new THREE.MeshStandardMaterial({ color: '#cfc7b8', roughness: 0.85 });
    const plinthStoneMat = new THREE.MeshStandardMaterial({ color: '#a59e91', roughness: 0.88 });
    const ironMat = new THREE.MeshStandardMaterial({ color: '#272c36', roughness: 0.36, metalness: 0.68 });
    const oakGateMat = new THREE.MeshStandardMaterial({ color: '#5c3c24', roughness: 0.68, metalness: 0.06 });
    const brassMat = new THREE.MeshStandardMaterial({ color: '#dcb658', roughness: 0.24, metalness: 0.82 });
    this.glassMat = new THREE.MeshPhysicalMaterial({
      color: '#88c5e8',
      roughness: 0.12,
      metalness: 0.14,
      clearcoat: 0.72,
    });
    const balustradeGlassMat = new THREE.MeshPhysicalMaterial({
      color: '#9ad3f2',
      roughness: 0.08,
      metalness: 0.06,
      transparent: true,
      opacity: 0.45,
      clearcoat: 0.9,
      depthWrite: false,
    });
    const warmWinMat = new THREE.MeshBasicMaterial({ color: '#fae09e' });
    const shutterMat = new THREE.MeshStandardMaterial({ color: '#e3e6ea', roughness: 0.42, metalness: 0.36 });
    const sedanMat = new THREE.MeshStandardMaterial({ color: '#4658a6', roughness: 0.25, metalness: 0.52 });

    const addBox = (
      w: number,
      h: number,
      d: number,
      mat: THREE.Material,
      x: number,
      y: number,
      z: number,
      collide = false,
      castShadow = true,
      subLayer?: string
    ): THREE.Mesh => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = castShadow;
      m.receiveShadow = true;
      if (subLayer) m.userData.subLayer = subLayer;
      this.group.add(m);
      if (collide) {
        this.localColliders.push({
          minX: x - w * 0.5,
          maxX: x + w * 0.5,
          minY: Math.max(0, y - h * 0.5),
          maxY: y + h * 0.5,
          minZ: z - d * 0.5,
          maxZ: z + d * 0.5,
        });
      }
      return m;
    };

    const addHippedRoof = (
      w: number,
      d: number,
      h: number,
      cx: number,
      baseY: number,
      cz: number,
      ridgeLenRatio = 0.46
    ) => {
      addBox(w + 0.72, 0.12, d + 0.72, whiteFasciaMat, cx, baseY - 0.02, cz, false);
      addBox(w + 0.82, 0.08, d + 0.82, this.ridgeMat, cx, baseY + 0.04, cz, false);

      const cone = new THREE.Mesh(new THREE.ConeGeometry(1, h, 4), this.roofMat);
      cone.rotation.y = Math.PI * 0.25;
      const diagFactor = Math.SQRT1_2 * 2;
      cone.scale.set(((w + 0.76) * diagFactor) * 0.5, 1.0, ((d + 0.76) * diagFactor) * 0.5);
      cone.position.set(cx, baseY + h * 0.5 + 0.04, cz);
      cone.castShadow = true;
      cone.receiveShadow = true;
      this.group.add(cone);

      const rSpan = Math.max(0.6, Math.abs(w - d) * ridgeLenRatio + Math.min(w, d) * 0.18);
      if (w >= d) {
        addBox(rSpan, 0.2, 0.22, this.ridgeMat, cx, baseY + h * 0.96, cz, false);
        addBox(0.14, 0.28, 0.28, this.ridgeMat, cx - rSpan * 0.5, baseY + h * 0.98, cz, false);
        addBox(0.14, 0.28, 0.28, this.ridgeMat, cx + rSpan * 0.5, baseY + h * 0.98, cz, false);
      } else {
        addBox(0.22, 0.2, rSpan, this.ridgeMat, cx, baseY + h * 0.96, cz, false);
        addBox(0.28, 0.28, 0.14, this.ridgeMat, cx, baseY + h * 0.98, cz - rSpan * 0.5, false);
        addBox(0.28, 0.28, 0.14, this.ridgeMat, cx, baseY + h * 0.98, cz + rSpan * 0.5, false);
      }
    };

    const addGablePediment = (
      cx: number,
      baseY: number,
      cz: number,
      w: number,
      h: number,
      d: number,
      rotY = -Math.PI * 0.5
    ) => {
      const gg = new THREE.Group();
      gg.position.set(cx, baseY, cz);
      gg.rotation.y = rotY;

      const shape = new THREE.Shape();
      shape.moveTo(-w * 0.5, 0);
      shape.lineTo(w * 0.5, 0);
      shape.lineTo(0, h);
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
      geo.translate(0, 0, -d * 0.5);
      const wall = new THREE.Mesh(geo, this.wallMat);
      wall.castShadow = true;
      gg.add(wall);

      const slopeLen = Math.hypot(w * 0.5 + 0.35, h);
      const slopeAng = Math.atan2(h, w * 0.5 + 0.35);
      for (const side of [-1, 1] as const) {
        const panel = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.12, d + 0.55), this.roofMat);
        panel.position.set(side * (w * 0.25 + 0.08), h * 0.5 + 0.04, 0.12);
        panel.rotation.z = -side * slopeAng;
        panel.castShadow = true;
        gg.add(panel);

        const trim = new THREE.Mesh(new THREE.BoxGeometry(slopeLen + 0.06, 0.07, d + 0.6), whiteFasciaMat);
        trim.position.set(side * (w * 0.25 + 0.08), h * 0.5 - 0.02, 0.12);
        trim.rotation.z = -side * slopeAng;
        gg.add(trim);
      }
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, d + 0.64), this.ridgeMat);
      cap.position.set(0, h + 0.08, 0.12);
      gg.add(cap);

      this.group.add(gg);
    };

    const addMultiPaneWindow = (
      wx: number,
      wy: number,
      wz: number,
      ww: number,
      wh: number,
      rotY = 0,
      panesX = 2,
      panesY = 2,
      hasPlanter = false
    ) => {
      const wg = new THREE.Group();
      wg.position.set(wx, wy, wz);
      wg.rotation.y = rotY;
      const casing = new THREE.Mesh(new THREE.BoxGeometry(ww + 0.2, wh + 0.2, 0.12), whiteFasciaMat);
      const warmGlow = new THREE.Mesh(new THREE.BoxGeometry(ww, wh, 0.13), warmWinMat);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(ww, wh, 0.145), this.glassMat);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(ww + 0.28, 0.08, 0.22), this.trimMat);
      sill.position.y = -wh * 0.5 - 0.05;
      wg.add(casing, warmGlow, glass, sill);

      for (let ix = 1; ix < panesX; ix++) {
        const mx = -ww * 0.5 + (ww * ix) / panesX;
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.045, wh, 0.16), whiteFasciaMat);
        bar.position.x = mx;
        wg.add(bar);
      }
      for (let iy = 1; iy < panesY; iy++) {
        const my = -wh * 0.5 + (wh * iy) / panesY;
        const bar = new THREE.Mesh(new THREE.BoxGeometry(ww, 0.04, 0.16), whiteFasciaMat);
        bar.position.y = my;
        wg.add(bar);
      }

      if (hasPlanter) {
        const box = new THREE.Mesh(new THREE.BoxGeometry(ww * 0.85, 0.18, 0.22), this.trimMat);
        box.position.set(0, -wh * 0.5 - 0.16, 0.12);
        wg.add(box);
        const leafMat = mats.toon('#4f9446', 'winLeaf');
        const petalColors = ['#f472b6', '#fb923c', '#facc15', '#f87171'];
        for (let f = -2; f <= 2; f++) {
          const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11, 0), leafMat);
          bush.position.set(f * (ww * 0.16), -wh * 0.5 - 0.04, 0.13);
          wg.add(bush);
          const flw = new THREE.Mesh(
            new THREE.SphereGeometry(0.045, 6, 6),
            mats.toon(petalColors[(f + 4) % petalColors.length], `wf_${f}`)
          );
          flw.position.set(f * (ww * 0.16), -wh * 0.5 + 0.04, 0.16);
          wg.add(flw);
        }
      }
      this.group.add(wg);
    };

    // =========================================================================
    // 1. COMPOUND LAWN, CENTRAL MARBLE WALK & RIGHT-WING DRIVEWAY APRON
    // =========================================================================
    const grassMat = mats.toon('#7ec45a', 'mansionLawn');
    const paverMat = new THREE.MeshStandardMaterial({
      color: this.texSet.courtyardPaver ? '#ffffff' : '#d8d0c0',
      ...(this.texSet.courtyardPaver ? { map: this.texSet.courtyardPaver } : {}),
      roughness: 0.86,
    });
    const gravelMat = new THREE.MeshStandardMaterial({ color: '#ddd4c4', roughness: 0.94 });

    // Full manicured compound turf covering x: -12.2 .. +12.4 (24.6 m), z: -6.2 .. +12.2 (18.4 m)
    addBox(24.6, 0.08, 18.4, grassMat, 0.1, 0.04, 3.0, false, false);
    // Street-side paved entry apron right outside Main Gate (-13.2 .. -12.2)
    addBox(1.4, 0.06, 5.2, paverMat, -12.9, 0.04, 3.5, false, false);
    addBox(1.4, 0.06, 4.4, paverMat, -12.9, 0.04, 9.2, false, false);
    // Grand Courtyard Stone Walk from Main Gate (-12.2, 3.5) straight up to Portico (-2.2, 3.5)
    addBox(10.6, 0.05, 2.75, paverMat, -7.0, 0.065, 3.5, false, false);
    // Driveway Cobble Apron from Driveway Gate (-12.2, 9.2) straight to Garage Shutter (-3.8, 9.2)
    addBox(8.6, 0.05, 4.4, paverMat, -8.0, 0.065, 9.2, false, false);
    // Side garden path linking Main Walk to Garage Side Door (-5.15, 6.75) & Koi Pond Garden
    addBox(1.6, 0.045, 3.2, gravelMat, -5.0, 0.062, 5.8, false, false);
    for (const [sx, sz, w, d] of [
      [-7.8, 1.4, 0.65, 0.5],
      [-7.8, 0.25, 0.72, 0.58],
      [-9.2, -1.0, 0.65, 0.5],
      [-9.2, -2.5, 0.65, 0.5],
      [-4.2, -1.2, 0.65, 0.5],
      [-2.5, -2.6, 0.65, 0.5],
      [-0.9, -4.6, 0.85, 0.68],
    ]) {
      addBox(w, 0.04, d, gravelMat, sx, 0.065, sz, false, false);
    }

    // =========================================================================
    // 2. MAIN 2-STOREY PURPLE-ROOFED VILLA (x: +0.2 .. +11.6, z: -4.2 .. +10.8)
    // =========================================================================
    const mW = 11.4; // depth along X
    const mD = 15.0; // width along Z (facing -X street)
    const mCX = 5.9; // +0.2 .. +11.6
    const mCZ = 3.3; // -4.2 .. +10.8
    const plinthH = 0.38;
    const f1H = 3.1;
    const f2H = 2.95;

    addBox(mW + 0.28, plinthH, mD + 0.28, plinthStoneMat, mCX, plinthH * 0.5, mCZ, false);
    addBox(mW, f1H, mD, this.wallMat, mCX, plinthH + f1H * 0.5, mCZ, true);

    // 1F Timber Mid-Belt Fascia & Ashlar Corner Quoins
    addBox(mW + 0.16, 0.18, mD + 0.16, whiteFasciaMat, mCX, plinthH + f1H, mCZ, false);
    addBox(mW + 0.18, 0.08, mD + 0.18, this.trimMat, mCX, plinthH + 0.04, mCZ, false);
    for (const qx of [0.2, 11.6]) {
      for (const qz of [-4.2, 10.8]) {
        for (let row = 0; row < 4; row++) {
          addBox(0.32, 0.52, 0.32, this.stoneMat, qx, 0.72 + row * 0.72, qz, false);
        }
      }
    }

    // Layered 1F Purple Glazed Eave Skirt Roof
    addHippedRoof(mW + 0.2, mD + 0.2, 0.92, mCX, plinthH + f1H + 0.02, mCZ, 0.54);

    // Recessed Upper 2F Storey (x: +1.0 .. +10.8, z: -3.4 .. +9.8)
    const uW = 9.8;
    const uD = 13.2;
    const uCX = 5.9;
    const uCZ = 3.2;
    const uBaseY = plinthH + f1H;
    addBox(uW, f2H, uD, this.wallMat, uCX, uBaseY + f2H * 0.5, uCZ, true);
    for (const qx of [uCX - uW * 0.5, uCX + uW * 0.5]) {
      for (const qz of [uCZ - uD * 0.5, uCZ + uD * 0.5]) {
        addBox(0.24, f2H, 0.24, whiteFasciaMat, qx, uBaseY + f2H * 0.5, qz, false);
      }
    }

    // Grand Main Purple Irimoya/Hipped 2F Roof + Dramatic Front Center Dormer Gable!
    addHippedRoof(uW + 0.25, uD + 0.25, 2.35, uCX, uBaseY + f2H, uCZ, 0.52);
    // Projecting Front Dormer Gable Wing facing -X over Entrance Portico (z: +1.7..+5.3)
    addBox(2.3, 2.75, 3.65, this.wallMat, 0.85, uBaseY + 1.38, 3.5, false);
    addGablePediment(0.65, uBaseY + 2.75, 3.5, 3.75, 1.35, 2.55, -Math.PI * 0.5);

    // Tall Plastered Stone Chimney on Rear-Left Roof Slope
    addBox(0.88, 2.65, 0.88, this.stoneMat, 8.2, uBaseY + f2H + 0.95, -0.8, false);
    addBox(1.06, 0.16, 1.06, this.ridgeMat, 8.2, uBaseY + f2H + 2.32, -0.8, false);
    addBox(0.7, 0.24, 0.7, plinthStoneMat, 8.2, uBaseY + f2H + 2.48, -0.8, false);

    // =========================================================================
    // 3. GRAND ENTRANCE PORTICO (x: -2.2 .. +0.2, z: +3.5) + MAHOGANY DOUBLE DOORS
    // =========================================================================
    // 3-Tier Wide Marble Entrance Steps (facing -X street)
    addBox(2.15, 0.12, 3.8, this.stoneMat, -1.12, 0.06, 3.5, false);
    addBox(1.82, 0.14, 3.5, this.stoneMat, -0.95, 0.18, 3.5, false);
    addBox(1.48, 0.16, 3.2, this.stoneMat, -0.78, 0.30, 3.5, false);

    // Twin Classical Tapered Pillars flanking the Portico
    for (const pz of [2.15, 4.85]) {
      addBox(0.44, 0.28, 0.44, this.stoneMat, -1.35, 0.52, pz, false);
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 2.55, 14), whiteFasciaMat);
      col.position.set(-1.35, 1.94, pz);
      col.castShadow = true;
      this.group.add(col);
      addBox(0.42, 0.16, 0.42, whiteFasciaMat, -1.35, 3.24, pz, false);
    }
    // Portico Cornice Slab & Purple-Tiled Triangular Gable Roof facing -X!
    addBox(1.75, 0.2, 3.65, whiteFasciaMat, -0.75, 3.38, 3.5, false);
    addGablePediment(-0.75, 3.48, 3.5, 3.55, 1.15, 1.75, -Math.PI * 0.5);

    // Carved Mahogany Double Doors + Sidelights + Brass Hardware + Porch Coach Lanterns
    addBox(0.14, 2.45, 1.95, whiteFasciaMat, 0.19, 1.56, 3.5, false);
    addBox(0.12, 2.28, 1.62, this.trimMat, 0.16, 1.48, 3.5, false);
    addBox(0.14, 0.92, 0.44, warmWinMat, 0.14, 1.68, 3.12, false, false);
    addBox(0.14, 0.92, 0.44, warmWinMat, 0.14, 1.68, 3.88, false, false);
    addBox(0.15, 0.92, 0.44, this.glassMat, 0.14, 1.68, 3.12, false, false);
    addBox(0.15, 0.92, 0.44, this.glassMat, 0.14, 1.68, 3.88, false, false);
    addBox(0.08, 0.24, 0.06, brassMat, 0.07, 1.25, 3.38, false);
    addBox(0.08, 0.24, 0.06, brassMat, 0.07, 1.25, 3.62, false);
    for (const sz of [2.42, 4.58]) {
      addBox(0.14, 0.26, 0.14, brassMat, 0.08, 2.05, sz, false);
      addBox(0.1, 0.18, 0.1, warmWinMat, 0.05, 2.05, sz, false, false);
    }

    // =========================================================================
    // 4. 2F WRAPAROUND BALCONY TERRACE WITH TRANSLUCENT GLASS BALUSTRADE
    // =========================================================================
    // Left-Front Terrace overlooking Koi Pond & Gazebo (x: -1.1 .. +1.0, z: -3.6 .. +1.6)
    addBox(2.05, 0.22, 5.2, whiteFasciaMat, -0.05, 3.55, -1.0, false);
    addBox(1.95, 0.06, 5.1, this.stoneMat, -0.05, 3.68, -1.0, false);
    addBox(0.09, 0.06, 5.16, ironMat, -1.04, 4.62, -1.0, false);
    addBox(2.0, 0.06, 0.09, ironMat, -0.05, 4.62, -3.56, false);
    const glassBalFront = addBox(0.04, 0.78, 5.08, balustradeGlassMat, -1.04, 4.16, -1.0, false, false);
    glassBalFront.userData.__skipAnimeOutline = true;
    const glassBalNorth = addBox(1.92, 0.78, 0.04, balustradeGlassMat, -0.05, 4.16, -3.56, false, false);
    glassBalNorth.userData.__skipAnimeOutline = true;
    for (let pz = -3.5; pz <= 1.5; pz += 0.98) {
      addBox(0.06, 0.95, 0.06, ironMat, -1.04, 4.14, pz, false);
    }
    addBox(0.06, 0.95, 0.06, ironMat, -0.05, 4.14, -3.56, false);

    // 2F Balcony French Double Glass Doors
    addBox(0.12, 2.18, 2.05, whiteFasciaMat, 0.98, 4.78, -1.0, false);
    addBox(0.14, 1.96, 0.84, warmWinMat, 0.96, 4.76, -1.45, false, false);
    addBox(0.14, 1.96, 0.84, warmWinMat, 0.96, 4.76, -0.55, false, false);
    addBox(0.15, 1.96, 0.84, this.glassMat, 0.96, 4.76, -1.45, false, false);
    addBox(0.15, 1.96, 0.84, this.glassMat, 0.96, 4.76, -0.55, false, false);

    // Tall Multi-Pane Blue-Glass Windows across 1F & 2F Facades (with 1F flower planters!)
    addMultiPaneWindow(0.17, 1.82, -1.35, 2.55, 1.55, -Math.PI * 0.5, 3, 2, true);
    addMultiPaneWindow(0.17, 1.82, 7.2, 2.15, 1.55, -Math.PI * 0.5, 3, 2, true);
    addMultiPaneWindow(-0.32, 4.95, 3.5, 2.1, 1.55, -Math.PI * 0.5, 3, 2); // 2F Center Atrium Dormer Window
    addMultiPaneWindow(0.97, 4.86, 7.45, 2.0, 1.45, -Math.PI * 0.5, 3, 2); // 2F Guest Room Front Window
    // North Garden Facade (z = -4.2)
    addMultiPaneWindow(3.2, 1.82, -4.23, 2.3, 1.5, Math.PI, 3, 2, true);
    addMultiPaneWindow(8.4, 1.82, -4.23, 2.3, 1.5, Math.PI, 3, 2, true);
    addMultiPaneWindow(3.4, 4.86, -3.42, 2.1, 1.45, Math.PI, 3, 2);
    addMultiPaneWindow(8.4, 4.86, -3.42, 2.1, 1.45, Math.PI, 3, 2);
    // East Rear Facade (x = 11.6)
    addMultiPaneWindow(11.63, 1.82, -0.8, 2.2, 1.5, Math.PI * 0.5, 3, 2);
    addMultiPaneWindow(11.63, 1.82, 3.5, 2.4, 1.5, Math.PI * 0.5, 3, 2);
    addMultiPaneWindow(11.63, 1.82, 7.6, 2.2, 1.5, Math.PI * 0.5, 3, 2);
    addMultiPaneWindow(10.82, 4.86, 0.2, 2.1, 1.45, Math.PI * 0.5, 3, 2);
    addMultiPaneWindow(10.82, 4.86, 5.8, 2.2, 1.45, Math.PI * 0.5, 3, 2);

    // =========================================================================
    // 5. ATTACHED 6x6 m RECESSED OPEN-BAY GARAGE & GROUNDED LUXURY SEDAN (RIGHT WING)
    // =========================================================================
    const darkBayMat = new THREE.MeshStandardMaterial({ color: '#1b1f26', roughness: 0.92 });
    const bayFloorMat = new THREE.MeshStandardMaterial({ color: '#5b626c', roughness: 0.86 });
    const tireMat = new THREE.MeshStandardMaterial({ color: '#1a1c22', roughness: 0.86 });
    const rimMat = new THREE.MeshStandardMaterial({ color: '#cfd6df', roughness: 0.26, metalness: 0.82 });
    const redTailMat = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.28, emissive: '#7f1d1d', emissiveIntensity: 0.25 });

    addBox(6.2, 0.3, 6.2, plinthStoneMat, -0.8, 0.15, 9.1, false);
    addBox(5.6, 0.04, 5.6, bayFloorMat, -0.8, 0.31, 9.1, false);
    // Split perimeter shell so West bay (z: 7.35..10.95) is a TRUE open recessed cavity!
    addBox(6.0, 2.95, 0.26, this.wallMat, -0.8, 1.6, 6.23, true); // North garage wall
    addBox(6.0, 2.95, 0.26, this.wallMat, -0.8, 1.6, 11.97, true); // South garage wall
    addBox(0.26, 2.95, 6.0, this.wallMat, 2.07, 1.6, 9.1, true); // East rear garage wall
    addBox(5.6, 0.16, 5.6, darkBayMat, -0.8, 2.98, 9.1, false); // Ceiling cavity liner
    addBox(5.5, 2.4, 0.08, darkBayMat, 1.9, 1.55, 9.1, false); // Dark rear bay backdrop
    addBox(0.18, 0.08, 1.4, warmWinMat, -0.9, 2.86, 9.15, false, false); // Overhead bay lamp

    // West Facade framing around open bay (bay z: 7.35..10.95, height 0.30..2.22)
    addBox(0.28, 2.95, 1.25, this.wallMat, -3.66, 1.6, 6.725, true); // NW pier (holds ped door)
    addBox(0.28, 2.95, 1.15, this.wallMat, -3.66, 1.6, 11.525, true); // SW corner pier
    addBox(0.28, 0.78, 3.6, this.wallMat, -3.66, 2.69, 9.15, true); // Lintel beam over bay
    addHippedRoof(6.0, 6.0, 1.45, -0.8, 3.1, 9.1, 0.35);

    // Rolled-Up Overhead Garage Shutter Drum & Vertical Side Tracks (tucked cleanly above car at y=2.14..2.46!)
    addBox(0.22, 0.14, 3.74, whiteFasciaMat, -3.72, 2.34, 9.15, false);
    addBox(0.14, 1.96, 0.12, whiteFasciaMat, -3.72, 1.28, 7.38, false);
    addBox(0.14, 1.96, 0.12, whiteFasciaMat, -3.72, 1.28, 10.92, false);
    addBox(0.18, 0.24, 3.54, shutterMat, -3.70, 2.20, 9.15, false);
    addBox(0.14, 0.05, 3.52, ironMat, -3.72, 2.08, 9.15, false);
    for (let r = 0; r < 3; r++) {
      addBox(0.19, 0.024, 3.50, this.stoneMat, -3.71, 2.13 + r * 0.06, 9.15, false);
    }

    // Garage Side Pedestrian Door (at North-West Garage pier facing Driveway path, x = -3.78, z = 6.72!)
    addBox(0.12, 2.22, 1.06, whiteFasciaMat, -3.76, 1.18, 6.72, false);
    addBox(0.12, 2.08, 0.90, this.trimMat, -3.79, 1.12, 6.72, false);
    addBox(0.08, 0.18, 0.07, brassMat, -3.85, 1.08, 6.40, false);
    addBox(0.72, 0.12, 1.55, whiteFasciaMat, -4.12, 2.42, 6.72, false);
    const garEave = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.16, 1.6), this.roofMat);
    garEave.position.set(-4.12, 2.54, 6.72);
    garEave.rotation.z = 0.22;
    this.group.add(garEave);

    // Complete Grounded 14-Part Blue-Purple Luxury Sedan parked CLEANLY INSIDE Garage Bay!
    // Center x = -1.65 (spans -3.40..+0.10, completely behind doorway plane -3.72 — ZERO shutter clipping!)
    const sedanGroup = new THREE.Group();
    sedanGroup.position.set(-1.65, 0.33, 9.15);
    sedanGroup.rotation.y = -Math.PI * 0.5; // +Z local faces West (-X) out the driveway

    // Lower body sill & sculptural fenders + tapered hood + rear trunk deck
    const sUnder = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.14, 3.24), ironMat);
    sUnder.position.set(0, 0.20, 0);
    const sBody = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.44, 3.42), sedanMat);
    sBody.position.set(0, 0.48, 0);
    sBody.castShadow = true;
    const sCabin = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.42, 1.62), sedanMat);
    sCabin.position.set(0, 0.90, -0.14);
    sCabin.castShadow = true;
    const sWindFront = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.36, 0.14), this.glassMat);
    sWindFront.position.set(0, 0.88, 0.66);
    sWindFront.rotation.x = -0.34;
    const sWindRear = new THREE.Mesh(new THREE.BoxGeometry(1.40, 0.34, 0.14), this.glassMat);
    sWindRear.position.set(0, 0.88, -0.94);
    sWindRear.rotation.x = 0.30;
    const sSideGlass = new THREE.Mesh(new THREE.BoxGeometry(1.50, 0.30, 1.24), this.glassMat);
    sSideGlass.position.set(0, 0.90, -0.14);
    const sFrontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.18, 0.14), ironMat);
    sFrontBumper.position.set(0, 0.28, 1.72);
    const sRearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.18, 0.14), ironMat);
    sRearBumper.position.set(0, 0.28, -1.72);
    const sGrill = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.20, 0.08), rimMat);
    sGrill.position.set(0, 0.44, 1.72);
    const sPlate = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.05), whiteFasciaMat);
    sPlate.position.set(0, 0.28, 1.78);
    sedanGroup.add(sUnder, sBody, sCabin, sWindFront, sWindRear, sSideGlass, sFrontBumper, sRearBumper, sGrill, sPlate);

    // Twin Headlights, Tail Lamps, & Side Mirrors
    for (const sideX of [-0.64, 0.64]) {
      const hLamp = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.14, 0.08), warmWinMat);
      hLamp.position.set(sideX, 0.50, 1.72);
      const tLamp = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.14, 0.08), redTailMat);
      tLamp.position.set(sideX, 0.52, -1.72);
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.12), sedanMat);
      mirror.position.set(Math.sign(sideX) * 0.86, 0.74, 0.44);
      sedanGroup.add(hLamp, tLamp, mirror);
    }

    // 4 Grounded Wheels + Chrome Hubcaps (tires touch garage bay floor cleanly at local y=0)
    const wheelGeo = new THREE.CylinderGeometry(0.27, 0.27, 0.20, 14);
    wheelGeo.rotateZ(Math.PI * 0.5);
    const capGeo = new THREE.CylinderGeometry(0.15, 0.15, 0.22, 12);
    capGeo.rotateZ(Math.PI * 0.5);
    for (const wx of [-0.82, 0.82]) {
      for (const wz of [-1.06, 1.08]) {
        const tire = new THREE.Mesh(wheelGeo, tireMat);
        tire.position.set(wx, 0.27, wz);
        tire.castShadow = true;
        const cap = new THREE.Mesh(capGeo, rimMat);
        cap.position.set(wx, 0.27, wz);
        sedanGroup.add(tire, cap);
      }
    }
    this.group.add(sedanGroup);

    // Accurate sedan collision box strictly inside garage bay
    this.localColliders.push({
      minX: -3.45,
      maxX: 0.18,
      minY: 0.3,
      maxY: 1.9,
      minZ: 8.2,
      maxZ: 10.1,
    });

    // Outdoor CCTV Security Dome over Entrance Portico
    const extCamHousing = addBox(0.28, 0.15, 0.2, ironMat, -0.25, 3.08, 4.65, false);
    this.extCamLedMat = new THREE.MeshBasicMaterial({ color: '#38e878' });
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 6), this.extCamLedMat);
    led.position.set(-0.15, -0.02, 0.04);
    extCamHousing.add(led);

    // =========================================================================
    // 6. NORTH GARDEN TRELLIS (connects cleanly from 2F Balcony down to Yard)
    // =========================================================================
    addBox(1.15, 3.6, 0.14, this.trimMat, -0.9, 1.85, -4.3, false);
    for (let r = 0; r < 6; r++) {
      addBox(1.1, 0.06, 0.06, this.trimMat, -0.9, 0.55 + r * 0.54, -4.36, false);
    }
    const vineMat = mats.toon('#4c8f43', 'trellisVine');
    for (const [vx, vy] of [
      [-1.15, 1.2], [-0.65, 1.75], [-1.05, 2.3], [-0.75, 2.85], [-1.0, 3.3],
    ]) {
      const leaf = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18, 0), vineMat);
      leaf.position.set(vx, vy, -4.42);
      this.group.add(leaf);
    }

    // =========================================================================
    // 7. MONUMENTAL STREET GATEHOUSE, SOLID DOUBLE MAIN GATE, DRIVEWAY GATE & MAILBOX
    // (No `subLayer: 'walls'` on gates or gate piers so Main Entrance Gate is ALWAYS solid & visible!)
    // =========================================================================
    const fX = -12.2;
    // Front Perimeter Stucco Walls along street:
    // North Garden section (z: -6.2 .. +1.6)
    addBox(0.36, 1.75, 7.8, this.wallMat, fX, 0.88, -2.3, true);
    addBox(0.44, 0.14, 7.86, this.ridgeMat, fX, 1.8, -2.3, false);
    // Mid pier-wall between Main Gate (z=5.3) & Driveway Gate (z=7.4)
    addBox(0.36, 1.75, 2.1, this.wallMat, fX, 0.88, 6.35, true);
    addBox(0.44, 0.14, 2.16, this.ridgeMat, fX, 1.8, 6.35, false);
    // South end wall (z: 11.2 .. 12.2)
    addBox(0.36, 1.75, 1.0, this.wallMat, fX, 0.88, 11.7, true);
    addBox(0.44, 0.14, 1.06, this.ridgeMat, fX, 1.8, 11.7, false);

    // Side & Rear Perimeter Walls (North z=-6.2, East x=+12.4, South z=+12.2)
    addBox(24.6, 1.78, 0.34, this.wallMat, 0.1, 0.89, -6.2, true);
    addBox(24.7, 0.14, 0.42, this.ridgeMat, 0.1, 1.82, -6.2, false);
    addBox(0.34, 1.78, 18.4, this.wallMat, 12.4, 0.89, 3.0, true);
    addBox(0.42, 0.14, 18.5, this.ridgeMat, 12.4, 1.82, 3.0, false);
    addBox(24.6, 1.78, 0.34, this.wallMat, 0.1, 0.89, 12.2, true);
    addBox(24.7, 0.14, 0.42, this.ridgeMat, 0.1, 1.82, 12.2, false);

    // Monumental Stone-Capped Gatehouse Piers + Glowing Lanterns flanking Main Gate & Driveway Gate
    for (const [pz, pierW] of [
      [1.7, 0.72],
      [5.3, 0.72],
      [7.4, 0.62],
      [11.2, 0.62],
    ] as Array<[number, number]>) {
      addBox(pierW + 0.12, 0.26, pierW + 0.12, plinthStoneMat, fX, 0.13, pz, false);
      addBox(pierW, 2.28, pierW, this.wallMat, fX, 1.24, pz, true);
      addBox(pierW + 0.16, 0.16, pierW + 0.16, this.ridgeMat, fX, 2.44, pz, false);
      addBox(0.26, 0.3, 0.26, warmWinMat, fX, 2.66, pz, false, false);
      addBox(0.34, 0.08, 0.34, ironMat, fX, 2.84, pz, false);
    }

    // GRAND SOLID DOUBLE-ARCHED MAIN ENTRANCE GATE (z: 2.06 .. 4.94, width = 2.88 m, swings inward!)
    const buildMainGateLeaf = (pivot: THREE.Group, pivotZ: number, dirSign: 1 | -1) => {
      pivot.position.set(fX, 0, pivotZ);
      const leafW = 1.4; // spans along Z toward center 3.5
      const cz = dirSign * (leafW * 0.5);

      // Solid warm oak lower door panel + carved stone/bronze frame (100% solid, zero invisibility!)
      const lowerPanel = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.22, leafW - 0.08), oakGateMat);
      lowerPanel.position.set(0, 0.66, cz);
      lowerPanel.castShadow = true;
      pivot.add(lowerPanel);

      const midRail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, leafW), ironMat);
      midRail.position.set(0, 1.28, cz);
      const botRail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, leafW), ironMat);
      botRail.position.set(0, 0.08, cz);
      const outerStile = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.85, 0.1), ironMat);
      outerStile.position.set(0, 0.96, dirSign * 0.05);
      const innerStile = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.1, 0.1), ironMat);
      innerStile.position.set(0, 1.08, dirSign * (leafW - 0.05));
      pivot.add(midRail, botRail, outerStile, innerStile);

      // Arched upper wrought-iron cresting bars rising smoothly toward center arch!
      for (let i = 1; i <= 6; i++) {
        const frac = i / 7;
        const barZ = dirSign * (frac * leafW);
        const archH = 0.62 + frac * 0.24;
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, archH, 8), ironMat);
        bar.position.set(0, 1.32 + archH * 0.5, barZ);
        pivot.add(bar);
        const finial = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 6), brassMat);
        finial.position.set(0, 1.34 + archH, barZ);
        pivot.add(finial);
      }
      // Arched top rail + ornate brass Honekawa crest medallion & handle
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.08, leafW + 0.04), ironMat);
      topBar.position.set(0, 2.02, cz);
      topBar.rotation.x = -dirSign * 0.14;
      const crest = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.18, 14), brassMat);
      crest.rotation.z = Math.PI * 0.5;
      crest.position.set(0, 0.92, dirSign * (leafW * 0.52));
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.018, 8, 14), brassMat);
      handle.rotation.y = Math.PI * 0.5;
      handle.position.set(-0.1, 1.05, dirSign * (leafW - 0.16));
      pivot.add(topBar, crest, handle);

      this.group.add(pivot);
    };
    buildMainGateLeaf(this.mainGateLeftPivot, 2.06, 1);
    buildMainGateLeaf(this.mainGateRightPivot, 4.94, -1);

    // Double Arched Wrought-Iron & Bronze Carriage Driveway Gate (z: 7.7 .. 10.9, swings wide with estate gate!)
    const buildDriveGateLeaf = (pivot: THREE.Group, pivotZ: number, dirSign: 1 | -1) => {
      pivot.position.set(fX, 0, pivotZ);
      const leafW = 1.56;
      const cz = dirSign * (leafW * 0.5);
      const oakBase = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.65, leafW - 0.04), oakGateMat);
      oakBase.position.set(0, 0.36, cz);
      oakBase.castShadow = true;
      const midRail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, leafW), ironMat);
      midRail.position.set(0, 0.72, cz);
      const crest = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.26, 0.26), brassMat);
      crest.position.set(0, 1.2, dirSign * (leafW * 0.6));
      pivot.add(oakBase, midRail, crest);
      for (let i = 1; i <= 6; i++) {
        const frac = i / 7;
        const barZ = dirSign * (frac * leafW);
        const archH = 1.05 + frac * 0.35;
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.07, archH, 0.06), ironMat);
        bar.position.set(0, 0.72 + archH * 0.5, barZ);
        pivot.add(bar);
      }
      this.group.add(pivot);
    };
    buildDriveGateLeaf(this.driveGateLeftPivot, 7.72, 1);
    buildDriveGateLeaf(this.driveGateRightPivot, 10.88, -1);

    // Gate Intercom Panel on Left Main Gate Pier (street face -X)
    addBox(0.14, 0.34, 0.26, ironMat, -12.64, 1.25, 1.15, false);
    addBox(0.16, 0.08, 0.08, brassMat, -12.68, 1.2, 1.15, false);

    // Ornate Brass & Slate Mailbox outside Main Gate Right Wall (holds gate_key + Insurance Notice!)
    addBox(0.24, 1.12, 0.24, ironMat, -12.68, 0.56, 6.05, false);
    addBox(0.36, 0.34, 0.44, this.ridgeMat, -12.68, 1.12, 6.05, false);
    this.mailboxFlap.position.set(-12.86, 1.12, 6.05);
    const flapMesh = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.22, 0.36), brassMat);
    this.mailboxFlap.add(flapMesh);
    this.group.add(this.mailboxFlap);

    // =========================================================================
    // 8. LEFT WING GARDEN: KOI POND, BRIDGE, HEXAGONAL GAZEBO, FOUNTAIN & LANTERNS
    // =========================================================================
    const pondCX = -6.0;
    const pondCZ = -2.8;

    const pondBedMat = new THREE.MeshStandardMaterial({ color: '#2b6777', roughness: 0.92 });
    const pondBedGeo = new THREE.CylinderGeometry(2.65, 2.45, 0.08, 24);
    pondBedGeo.scale(1.15, 1.0, 0.85);
    const pondBed = new THREE.Mesh(pondBedGeo, pondBedMat);
    pondBed.position.set(pondCX, 0.04, pondCZ);
    this.group.add(pondBed);

    const pondWaterGeo = new THREE.CylinderGeometry(2.58, 2.4, 0.1, 24);
    pondWaterGeo.scale(1.13, 1.0, 0.83);
    const pondWaterMat = new THREE.MeshPhysicalMaterial({
      color: '#5ec5e8',
      roughness: 0.1,
      metalness: 0.05,
      transparent: true,
      opacity: 0.78,
      clearcoat: 0.9,
      depthWrite: false,
    });
    const pondWater = new THREE.Mesh(pondWaterGeo, pondWaterMat);
    pondWater.userData.__skipAnimeOutline = true;
    pondWater.position.set(pondCX, 0.11, pondCZ);
    this.group.add(pondWater);

    const mossStoneMat = mats.toon('#8a877d', 'pondRock');
    for (let i = 0; i < 20; i++) {
      const ang = (i / 20) * Math.PI * 2;
      const rx = pondCX + Math.cos(ang) * 2.95;
      const rz = pondCZ + Math.sin(ang) * 2.15;
      const rSize = 0.26 + (i % 3) * 0.09;
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(rSize, 0), mossStoneMat);
      rock.scale.set(1.15, 0.72, 1.0);
      rock.position.set(rx, 0.17, rz);
      rock.rotation.y = ang;
      rock.castShadow = true;
      this.group.add(rock);
    }
    const lilyMat = mats.toon('#4c9e48', 'lilyPad');
    const lotusMat = mats.toon('#f799bc', 'lotus');
    for (const [lx, lz, hasBloom] of [
      [-6.8, -2.2, true],
      [-5.1, -3.3, true],
      [-5.5, -2.1, false],
      [-6.6, -3.5, false],
    ] as Array<[number, number, boolean]>) {
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.025, 12), lilyMat);
      pad.position.set(lx, 0.17, lz);
      this.group.add(pad);
      if (hasBloom) {
        const flower = new THREE.Mesh(new THREE.DodecahedronGeometry(0.08, 0), lotusMat);
        flower.position.set(lx, 0.22, lz);
        this.group.add(flower);
      }
    }

    this.localColliders.push({
      minX: pondCX - 2.6,
      maxX: pondCX + 2.6,
      minY: 0,
      maxY: 0.75,
      minZ: pondCZ - 1.85,
      maxZ: pondCZ + 1.85,
    });

    // Arched Red-Oak Japanese Garden Bridge spanning West edge of Koi Pond
    const bridgeX = -7.6;
    for (let s = -4; s <= 4; s++) {
      const frac = s / 4;
      const bz = pondCZ + frac * 1.35;
      const archY = 0.2 + (1 - frac * frac) * 0.28;
      addBox(1.12, 0.09, 0.34, this.trimMat, bridgeX, archY, bz, false);
    }
    for (const railSide of [-0.52, 0.52]) {
      for (let p = -2; p <= 2; p++) {
        const pf = p / 2;
        const py = 0.42 + (1 - pf * pf) * 0.28;
        addBox(0.07, 0.48, 0.07, this.trimMat, bridgeX + railSide, py, pondCZ + pf * 1.3, false);
      }
      addBox(0.07, 0.07, 2.75, this.trimMat, bridgeX + railSide, 0.78, pondCZ, false);
    }

    // Hexagonal Purple-Roofed Garden Gazebo Pavilion beside Koi Pond (matches Panel A!)
    const gazX = -10.1;
    const gazZ = -4.55;
    const gazDeck = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.24, 0.18, 6), this.stoneMat);
    gazDeck.position.set(gazX, 0.09, gazZ);
    gazDeck.castShadow = true;
    this.group.add(gazDeck);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const px = gazX + Math.cos(ang) * 0.94;
      const pz = gazZ + Math.sin(ang) * 0.94;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 1.95, 8), this.trimMat);
      post.position.set(px, 1.15, pz);
      post.castShadow = true;
      this.group.add(post);
    }
    addBox(1.1, 0.1, 0.42, this.trimMat, gazX, 0.5, gazZ, false);
    const gazRoof = new THREE.Mesh(new THREE.ConeGeometry(1.5, 0.95, 6), this.roofMat);
    gazRoof.position.set(gazX, 2.56, gazZ);
    gazRoof.castShadow = true;
    const gazFinial = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), brassMat);
    gazFinial.position.set(gazX, 3.06, gazZ);
    this.group.add(gazRoof, gazFinial);
    this.localColliders.push({
      minX: gazX - 1.05,
      maxX: gazX + 1.05,
      minY: 0,
      maxY: 2.2,
      minZ: gazZ - 1.05,
      maxZ: gazZ + 1.05,
    });

    // Tiered Stone Fountain on North-East Garden Lawn
    const fBase = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.76, 0.36, 12), this.stoneMat);
    fBase.position.set(-2.5, 0.2, -2.8);
    const fCol = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.85, 10), this.stoneMat);
    fCol.position.set(-2.5, 0.75, -2.8);
    const fBasin = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.26, 0.22, 12), this.stoneMat);
    fBasin.position.set(-2.5, 1.18, -2.8);
    const fTopOrb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), this.stoneMat);
    fTopOrb.position.set(-2.5, 1.38, -2.8);
    this.group.add(fBase, fCol, fBasin, fTopOrb);

    // 5 Animated Koi Fish
    const koiColors = ['#f06828', '#faf8f2', '#e84e2a', '#f2a43a', '#f5f2eb'];
    const koiBodyGeo = new THREE.ConeGeometry(0.1, 0.4, 6);
    koiBodyGeo.rotateX(Math.PI / 2);
    for (let i = 0; i < koiColors.length; i++) {
      const fish = new THREE.Mesh(koiBodyGeo, mats.toon(koiColors[i], `h4_koi_${i}`));
      fish.position.set(pondCX, 0.14, pondCZ);
      this.group.add(fish);
      this.koiFish.push({
        mesh: fish,
        cx: pondCX + (i % 2 === 0 ? -0.35 : 0.35),
        cz: pondCZ + ((i % 3) - 1) * 0.25,
        rx: 1.15 + (i % 3) * 0.25,
        rz: 0.7 + (i % 2) * 0.25,
        speed: 0.55 + i * 0.14,
        phase: i * 1.35,
      });
    }

    // 3 Sculpted Stone Lanterns (Lantern #2 cap twists open -> Part 1: part_h4_lantern!)
    const buildLantern = (lx: number, lz: number, hasPuzzleCap: boolean) => {
      const lg = new THREE.Group();
      lg.position.set(lx, 0, lz);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.22, 6), this.stoneMat);
      base.position.y = 0.11;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.17, 0.64, 6), this.stoneMat);
      post.position.y = 0.54;
      const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.2, 0.12, 6), this.stoneMat);
      tray.position.y = 0.9;
      const chamber = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.26, 6), this.stoneMat);
      chamber.position.y = 1.06;
      const glowCore = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.18, 6), warmWinMat);
      glowCore.position.y = 1.06;
      lg.add(base, post, tray, chamber, glowCore);

      const capMesh = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.26, 6), this.ridgeMat);
      const finial = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), this.ridgeMat);
      if (hasPuzzleCap) {
        this.lantern2CapPivot.position.set(0, 1.18, 0);
        capMesh.position.y = 0.13;
        finial.position.y = 0.28;
        this.lantern2CapPivot.add(capMesh, finial);
        lg.add(this.lantern2CapPivot);
      } else {
        capMesh.position.y = 1.31;
        finial.position.y = 1.46;
        lg.add(capMesh, finial);
      }
      this.group.add(lg);
      this.localColliders.push({
        minX: lx - 0.3,
        maxX: lx + 0.3,
        minY: 0,
        maxY: 1.45,
        minZ: lz - 0.3,
        maxZ: lz + 0.3,
      });
    };
    buildLantern(-10.2, -0.6, false);
    buildLantern(-7.8, 0.25, true); // Lantern #2 -> twists open to reveal Part 1!
    buildLantern(-3.2, -4.9, false);

    // Part 1 glowing gear core inside Lantern #2
    this.lanternPartOrb = new THREE.Group();
    const orbCore = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.11, 0),
      new THREE.MeshStandardMaterial({
        color: '#fbbf24',
        emissive: '#f59e0b',
        emissiveIntensity: 0.78,
        metalness: 0.55,
        roughness: 0.2,
      })
    );
    this.lanternPartOrb.add(orbCore);
    this.lanternPartOrb.position.set(-7.8, 1.14, 0.25);
    this.lanternPartOrb.visible = false;
    this.group.add(this.lanternPartOrb);

    // Cloud-Pruned Japanese Black Pines (Niwaki) & Flowering Garden Shrubs
    const pineMatA = mats.toon('#2d6b43', 'pineFoliageA');
    const pineMatB = mats.toon('#3d8252', 'pineFoliageB');
    const buildNiwakiPine = (tx: number, tz: number, scale = 1.0) => {
      const tg = new THREE.Group();
      tg.position.set(tx, 0, tz);
      tg.scale.setScalar(scale);
      const low = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.26, 1.35, 8), this.trimMat);
      low.position.y = 0.67;
      low.rotation.z = 0.14;
      const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 1.35, 8), this.trimMat);
      upper.position.set(-0.18, 1.85, 0.05);
      upper.rotation.z = -0.18;
      tg.add(low, upper);
      for (const [cx, cy, cz, cr, isLight] of [
        [-0.52, 2.15, 0.12, 0.85, false],
        [0.45, 2.38, -0.18, 0.78, true],
        [-0.08, 2.85, 0.04, 0.92, true],
        [-0.25, 2.75, 0.45, 0.65, false],
      ] as Array<[number, number, number, number, boolean]>) {
        const pad = new THREE.Mesh(new THREE.DodecahedronGeometry(cr, 1), isLight ? pineMatB : pineMatA);
        pad.scale.set(1.25, 0.48, 1.12);
        pad.position.set(cx, cy, cz);
        pad.castShadow = true;
        tg.add(pad);
      }
      this.group.add(tg);
    };
    buildNiwakiPine(-10.6, -2.2, 0.95);
    buildNiwakiPine(-6.5, -5.1, 0.92);
    buildNiwakiPine(9.8, -5.2, 1.0);

    const shrubMat = mats.toon('#4f9e48', 'gardenShrub');
    for (const [hx, hz, sx, sz, bloomColor] of [
      [-10.8, 0.6, 0.95, 0.7, '#f472b6'],
      [-10.8, 6.4, 0.95, 0.7, '#fb7185'],
      [-2.2, 1.2, 0.85, 0.6, '#f9a8d4'],
      [-2.2, 5.6, 0.85, 0.6, '#fcd34d'],
      [-9.2, -5.3, 1.0, 0.7, '#f472b6'],
    ] as Array<[number, number, number, number, string | null]>) {
      const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.4, 1), shrubMat);
      bush.scale.set(sx, 0.72, sz);
      bush.position.set(hx, 0.32, hz);
      bush.castShadow = true;
      this.group.add(bush);
      if (bloomColor) {
        const flMat = mats.toon(bloomColor, `fl_${hx}_${hz}`);
        for (let b = 0; b < 4; b++) {
          const fl = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 6), flMat);
          fl.position.set(hx + (b - 1.5) * 0.14, 0.54, hz + ((b % 2) - 0.5) * 0.16);
          this.group.add(fl);
        }
      }
    }

    // Exterior Garage Wall Junction Box #2 (disables exterior cam dome briefly)
    addBox(0.36, 0.44, 0.14, shutterMat, -1.8, 1.35, 6.08, false);
    addBox(0.14, 0.14, 0.16, ironMat, -1.8, 1.35, 6.06, false);

    // Merge static architectural, wall, roof, sedan, rock & foliage meshes by material before anime outline pass
    const batchExcludes: Array<THREE.Object3D | null> = [
      this.mainGateLeftPivot,
      this.mainGateRightPivot,
      this.driveGateLeftPivot,
      this.driveGateRightPivot,
      this.lantern2CapPivot,
      this.lanternPartOrb,
      this.mailboxFlap,
    ];
    for (const k of this.koiFish) batchExcludes.push(k.mesh);
    batchStaticSubtree(this.group, { excludeRoots: batchExcludes });

    // Apply unified 3D anime cel-shading + crisp 3D outlines across the entire Mansion compound!
    applyAnimeCelShadingToSubtree(this.group);
  }

  private toWorld(local: THREE.Vector3): THREE.Vector3 {
    const out = local.clone();
    this.group.localToWorld(out);
    return out;
  }

  public syncState(opts: {
    gateOpen?: boolean;
    lanternOpened?: boolean;
    lanternPartCollected?: boolean;
    mailboxOpened?: boolean;
  }): void {
    if (opts.gateOpen !== undefined && opts.gateOpen !== this.pedGateOpen) {
      this.pedGateOpen = opts.gateOpen;
      this.collidersDirty = true;
    }
    if (opts.lanternOpened !== undefined) this.lantern2Opened = opts.lanternOpened;
    if (opts.lanternPartCollected !== undefined) this.lanternPartCollected = opts.lanternPartCollected;
    if (opts.mailboxOpened !== undefined) this.mailboxOpened = opts.mailboxOpened;
  }

  public consumeCollidersDirty(): boolean {
    const v = this.collidersDirty;
    this.collidersDirty = false;
    return v;
  }

  public getMainDoorWorldPos(): THREE.Vector3 {
    return this.toWorld(this.mainDoorLocal);
  }

  public getGarageDoorWorldPos(): THREE.Vector3 {
    return this.toWorld(this.garageDoorLocal);
  }

  public getSpawnOutsidePos(exitKind: 'front' | 'garage' | 'trellis' = 'front'): {
    pos: THREE.Vector3;
    yaw: number;
  } {
    if (exitKind === 'garage') {
      return { pos: this.toWorld(this.outsideGarageLocal), yaw: Math.PI * 0.5 };
    }
    if (exitKind === 'trellis') {
      return { pos: this.toWorld(this.outsideTrellisLocal), yaw: Math.PI };
    }
    return { pos: this.toWorld(this.outsideMainLocal), yaw: Math.PI * 0.5 };
  }

  /**
   * Camera pose for Dev "Compare with REF (H4)" framing the purple-roofed Mansion, Pond & Gate.
   */
  public getCompareRefCameraPose(): { pos: THREE.Vector3; lookAt: THREE.Vector3; fov: number } {
    const camPos = this.toWorld(new THREE.Vector3(-19.5, 7.4, -3.5));
    const lookAt = this.toWorld(new THREE.Vector3(1.5, 2.5, 3.2));
    return { pos: camPos, lookAt, fov: 46 };
  }

  public collectInteractables(
    out: Interactable[],
    ctx: {
      hasGateKey: () => boolean;
      onOpenMailbox: () => string;
      onUnlockPedGate: () => boolean;
      onCollectLanternPart: () => string;
    }
  ): void {
    const mailWorld = this.toWorld(this.mailboxLocal);
    out.push({
      id: 'h4_ext_mailbox',
      label: this.mailboxOpened ? 'Check Mailbox' : NAMES.prompts.openMailbox,
      range: 2.4,
      position: mailWorld,
      action: 'custom',
      onInteract: () => {
        this.mailboxOpened = true;
        this.mailboxFlap.rotation.z = 0.9;
        audioEngine.playSfx('drawer_slide', mailWorld, 0.75, 0);
        return ctx.onOpenMailbox();
      },
    });

    const icomWorld = this.toWorld(this.intercomLocal);
    out.push({
      id: 'h4_ext_intercom',
      label: 'Press Gate Intercom',
      range: 2.2,
      position: icomWorld,
      action: 'custom',
      onInteract: () => {
        audioEngine.playSfx('keycard_beep', icomWorld, 0.65, 3.0);
        return 'The gate intercom buzzes faintly. No one answers inside.';
      },
    });

    const toggleEstateGates = (gatePos: THREE.Vector3): string => {
      if (!this.pedGateOpen) {
        const ok = ctx.onUnlockPedGate();
        if (!ok) {
          audioEngine.playSfx('door_locked', gatePos, 0.85, 0);
          return NAMES.toasts.lockedNeedsGateKey;
        }
        this.pedGateOpen = true;
        this.collidersDirty = true;
        audioEngine.playSfx('gate_creak', gatePos, 0.85, GAME_CONFIG.noiseRadii.gardenGate);
        return NAMES.toasts.gateUnlocked;
      }
      this.pedGateOpen = false;
      this.collidersDirty = true;
      audioEngine.playSfx('gate_creak', gatePos, 0.85, GAME_CONFIG.noiseRadii.gardenGate);
      return 'Closed the entrance gates.';
    };

    const gateWorld = this.toWorld(this.pedGateLocal);
    out.push({
      id: 'h4_ext_ped_gate',
      label: this.pedGateOpen
        ? 'Close Main Entrance Gate'
        : ctx.hasGateKey()
          ? 'Unlock Main Entrance Gate'
          : 'Main Entrance Gate (Locked — Check Mailbox)',
      range: 2.8,
      position: gateWorld,
      targetObject: this.mainGateLeftPivot,
      action: 'custom',
      onInteract: () => toggleEstateGates(gateWorld),
    });

    const driveGateWorld = this.toWorld(this.driveGateLocal);
    out.push({
      id: 'h4_ext_drive_gate',
      label: this.pedGateOpen
        ? 'Close Driveway Gate'
        : ctx.hasGateKey()
          ? 'Unlock Driveway Gate'
          : 'Driveway Gate (Locked — Check Mailbox)',
      range: 2.8,
      position: driveGateWorld,
      targetObject: this.driveGateLeftPivot,
      action: 'custom',
      onInteract: () => toggleEstateGates(driveGateWorld),
    });

    const lanWorld = this.toWorld(this.lantern2Local);
    if (!this.lanternPartCollected) {
      out.push({
        id: 'h4_ext_lantern_2',
        label: this.lantern2Opened
          ? `Take ${NAMES.parts.lanternPart}`
          : NAMES.prompts.turnLanternCap,
        range: 2.2,
        position: lanWorld,
        targetObject: this.lantern2CapPivot,
        action: 'custom',
        onInteract: () => {
          if (!this.lantern2Opened) {
            this.lantern2Opened = true;
            audioEngine.playSfx('lid_creak', lanWorld, 0.78, 3.0);
            return NAMES.toasts.lanternOpened;
          }
          this.lanternPartCollected = true;
          this.lanternPartOrb.visible = false;
          return ctx.onCollectLanternPart();
        },
      });
    }

    const juncWorld = this.toWorld(this.extJunctionLocal);
    out.push({
      id: 'h4_ext_junction',
      label:
        this.extCamDisabledSec > 0
          ? `Yard Junction Disabled (${Math.ceil(this.extCamDisabledSec)}s)`
          : 'Short Courtyard Camera Junction',
      range: 2.2,
      position: juncWorld,
      action: 'custom',
      onInteract: () => {
        this.extCamDisabledSec = GAME_CONFIG.security.junctionDisableSec;
        audioEngine.playSfx('breaker_restore', juncWorld, 0.7, 3.0);
        return 'Disabled the porch security camera feed for 30 s.';
      },
    });
  }

  public getDynamicWorldColliders(): ColliderBox[] {
    const out: ColliderBox[] = [];
    const offset = this.toWorld(new THREE.Vector3(0, 0, 0));
    if (!this.pedGateOpen && this.pedGateLerp < 0.45) {
      out.push({
        minX: offset.x - 12.42,
        maxX: offset.x - 11.98,
        minY: 0,
        maxY: 2.1,
        minZ: offset.z + 1.95,
        maxZ: offset.z + 5.05,
      });
      out.push({
        minX: offset.x - 12.42,
        maxX: offset.x - 11.98,
        minY: 0,
        maxY: 2.1,
        minZ: offset.z + 7.65,
        maxZ: offset.z + 10.95,
      });
    }
    return out;
  }

  public setQuality(quality: QualityTier): void {
    if (this.quality === quality) return;
    this.quality = quality;
    const prev = this.texSet;
    this.texSet = createMansionTextures(quality);
    this.wallMat.map = this.texSet.ashlarWall;
    this.wallMat.bumpMap = this.texSet.ashlarWallBump;
    this.wallMat.needsUpdate = true;
    this.roofMat.map = this.texSet.slateRoof;
    this.roofMat.bumpMap = this.texSet.slateRoofBump;
    this.roofMat.needsUpdate = true;
    prev.dispose();
  }

  public update(dt: number, elapsed = 0): void {
    const gateTarget = this.pedGateOpen ? 1 : 0;
    if (Math.abs(this.pedGateLerp - gateTarget) > 0.002) {
      const prevOpen = this.pedGateLerp >= 0.45;
      this.pedGateLerp += (gateTarget - this.pedGateLerp) * Math.min(1, dt * 6.5);
      this.mainGateLeftPivot.rotation.y = THREE.MathUtils.lerp(0, 1.45, this.pedGateLerp);
      this.mainGateRightPivot.rotation.y = THREE.MathUtils.lerp(0, -1.45, this.pedGateLerp);
      this.driveGateLeftPivot.rotation.y = THREE.MathUtils.lerp(0, 1.45, this.pedGateLerp);
      this.driveGateRightPivot.rotation.y = THREE.MathUtils.lerp(0, -1.45, this.pedGateLerp);
      if ((this.pedGateLerp >= 0.45) !== prevOpen) this.collidersDirty = true;
    }

    const capTarget = this.lantern2Opened ? 1 : 0;
    if (Math.abs(this.lantern2Lerp - capTarget) > 0.002) {
      this.lantern2Lerp += (capTarget - this.lantern2Lerp) * Math.min(1, dt * 5.0);
      this.lantern2CapPivot.rotation.y = this.lantern2Lerp * 1.15;
      this.lantern2CapPivot.position.x = this.lantern2Lerp * 0.24;
    }

    this.lanternPartOrb.visible = this.lantern2Opened && !this.lanternPartCollected;
    if (this.lanternPartOrb.visible) {
      this.lanternPartOrb.rotation.y = elapsed * 2.2;
      this.lanternPartOrb.position.y = 1.14 + Math.sin(elapsed * 3.1) * 0.03;
    }

    if (this.extCamDisabledSec > 0) {
      this.extCamDisabledSec = Math.max(0, this.extCamDisabledSec - dt);
      this.extCamLedMat.color.set('#555b66');
    } else {
      const blink = Math.sin(elapsed * 3.2) > -0.35;
      this.extCamLedMat.color.set(blink ? '#38e878' : '#184e2c');
    }
  }

  public dispose(): void {
    this.texSet.dispose();
  }
}
