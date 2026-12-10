import * as THREE from 'three';
import { ColliderBox, PALETTE, RoofType, createRng } from '../config';
import { MaterialLibrary } from '../materials';
import {
  GeometryBatcher,
  createGableRoofGeometry,
  createHipRoofGeometry,
} from './geometryUtils';
import { addCompoundPerimeter } from './wall';

export interface HouseParams {
  x: number;
  z: number;
  width: number;
  depth: number;
  floors: 1 | 2;
  roofType: RoofType;
  roofColor: string;
  wallColor: string;
  wallStyle?: 'plaster' | 'wood';
  rotationY?: number; // 0 = front faces +Z
  hasBalcony?: boolean;
  hasFuton?: boolean;
  hasChimney?: boolean;
  hasVerandaRoof?: boolean;
  hasSkylight?: boolean;
  trimColor?: string;
  compound?: {
    w: number;
    d: number;
    offsetX?: number;
    offsetZ?: number;
    wallHeight?: number;
    gateSide?: 'pz' | 'nz' | 'px' | 'nx';
    gateOffset?: number;
    gateWidth?: number;
    style?: 'block' | 'wood' | 'hedge';
    ironGate?: boolean;
    yardGround?: 'grass' | 'dirt' | 'concrete';
  };
  seed?: number;
  skipFrontWindowOnNegX?: boolean; // Used for Kaminari-san's separate named kaminariWindow
}

/**
 * Parametric Japanese suburban house builder.
 * Every house produces >= 25 distinct architectural sub-meshes (foundation, 1F/2F walls
 * with setbacks, eaves/fascia/ridge, gutters+downspouts, framed windows+sills+sunshades,
 * sliding glass veranda door, recessed front door+canopy+doorstep, nameplate, outdoor AC
 * compressor, utility meter box, 2F balcony+railing+optional futon, chimney/antenna, gate
 * & perimeter wall), all merged cleanly by material + thin BackSide anime outlines.
 */
export function buildHouse(
  params: HouseParams,
  mats: MaterialLibrary,
  colliders: ColliderBox[]
): THREE.Group {
  const {
    x,
    z,
    width,
    depth,
    floors,
    roofType,
    roofColor,
    wallColor,
    wallStyle = 'plaster',
    rotationY = 0,
    hasBalcony = floors === 2,
    hasFuton = false,
    hasChimney = false,
    hasVerandaRoof = false,
    hasSkylight = false,
    trimColor = PALETTE.woodTrim,
    compound,
    seed = 42,
    skipFrontWindowOnNegX = false,
  } = params;

  const rng = createRng(seed);
  const root = new THREE.Group();
  root.position.set(x, 0, z);

  const houseGroup = new THREE.Group();
  houseGroup.rotation.y = rotationY;

  const batch = new GeometryBatcher();

  const floorH = 3.0;
  const foundH = 0.4;
  const f1H = floorH;
  const f2H = floors === 2 ? floorH : 0;
  const wallTopY = foundH + f1H + f2H;

  const wallMat = wallStyle === 'wood' ? mats.woodSlats(wallColor) : mats.plasterWall(wallColor);
  const roofMat = mats.roofTiles(roofColor);
  const foundMat = mats.toon('#9e9ca1', 'foundation');
  const frameMat = mats.toon(PALETTE.windowFrame, 'winFrame');
  const darkFrameMat = mats.toon(trimColor, 'trim');
  const glassMat = mats.windowGlass(PALETTE.windowGlass);
  const metalMat = mats.toon('#6d747d', 'gutterMetal');
  const doorMat = mats.toon(wallStyle === 'wood' ? '#583b26' : '#7b5336', 'frontDoor');
  const acMat = mats.toon('#e4e6e9', 'acUnit');
  const darkMat = mats.toon('#3d4147', 'darkDetail');

  // 1. Concrete Foundation Strip (0.4m high)
  batch.addBox(width + 0.14, foundH, depth + 0.14, foundMat, 0, foundH * 0.5, 0, 0, 0, 0, true);

  // 2. 1F Wall Volume
  batch.addBox(width, f1H, depth, wallMat, 0, foundH + f1H * 0.5, 0, 0, 0, 0, true);

  // Corner vertical trim boards (Japanese hashira / siding trim)
  const trimW = 0.12;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      batch.addBox(
        trimW,
        f1H + (floors === 2 ? f2H : 0),
        trimW,
        darkFrameMat,
        sx * (width * 0.5 - 0.02),
        foundH + (f1H + f2H) * 0.5,
        sz * (depth * 0.5 - 0.02)
      );
    }
  }

  // Horizontal belt band between 1F and 2F
  if (floors === 2) {
    batch.addBox(width + 0.12, 0.16, depth + 0.12, darkFrameMat, 0, foundH + f1H, 0);
  }

  // 3. 2F Wall Volume (slight realistic setback on front/side for architectural depth)
  const f2SetbackZ = floors === 2 && depth >= 6.4 ? 0.45 : 0;
  const f2W = width;
  const f2D = depth - f2SetbackZ;
  const f2Z = -f2SetbackZ * 0.5;
  if (floors === 2) {
    batch.addBox(f2W, f2H, f2D, wallMat, 0, foundH + f1H + f2H * 0.5, f2Z, 0, 0, 0, true);
    // Small tiled skirt roof over the 1F front bump-out if setback exists or hasVerandaRoof
    if (f2SetbackZ > 0.1 || hasVerandaRoof) {
      const leanD = Math.max(0.95, f2SetbackZ + 0.65);
      const leanW = width + 0.5;
      const leanZ = depth * 0.5 - leanD * 0.5 + 0.35;
      batch.addBox(leanW, 0.14, leanD, roofMat, 0, foundH + f1H + 0.06, leanZ, 0.24, 0, 0, true);
      // Support fascia
      batch.addBox(leanW, 0.1, 0.08, darkFrameMat, 0, foundH + f1H - 0.05, leanZ + leanD * 0.48);
    }
  }

  // 4. Roof Volume + 0.5m Eaves Overhang + Fascia + Ridge Cap
  const eaves = 0.5;
  const roofW = f2W + eaves * 2;
  const roofD = f2D + eaves * 2;
  const roofBaseY = wallTopY - 0.05;
  const roofH = roofType === 'flat' ? 0.55 : Math.min(2.6, Math.max(1.5, roofD * 0.28));

  if (roofType === 'gable') {
    batch.add(createGableRoofGeometry(roofW, roofH, roofD), roofMat, 0, roofBaseY, f2Z, 0, 0, 0, true);
    // Ridge cap beam
    batch.addBox(roofW + 0.12, 0.18, 0.26, darkFrameMat, 0, roofBaseY + roofH + 0.04, f2Z, 0, 0, 0, true);
    // Fascia eaves boards on front and back
    batch.addBox(roofW + 0.08, 0.14, 0.1, darkFrameMat, 0, roofBaseY, f2Z + roofD * 0.5);
    batch.addBox(roofW + 0.08, 0.14, 0.1, darkFrameMat, 0, roofBaseY, f2Z - roofD * 0.5);
  } else if (roofType === 'hip') {
    batch.add(createHipRoofGeometry(roofW, roofH, roofD, 0.5), roofMat, 0, roofBaseY, f2Z, 0, 0, 0, true);
    batch.addBox(roofW * 0.52, 0.18, 0.26, darkFrameMat, 0, roofBaseY + roofH + 0.04, f2Z, 0, 0, 0, true);
    batch.addBox(roofW + 0.06, 0.12, 0.09, darkFrameMat, 0, roofBaseY, f2Z + roofD * 0.5);
    batch.addBox(roofW + 0.06, 0.12, 0.09, darkFrameMat, 0, roofBaseY, f2Z - roofD * 0.5);
  } else if (roofType === 'irimoya') {
    // Traditional Japanese hip-and-gable: lower hip skirt + upper gable crown
    const skirtH = roofH * 0.48;
    const crownH = roofH * 0.62;
    batch.add(createHipRoofGeometry(roofW + 0.2, skirtH, roofD + 0.2, 0.68), roofMat, 0, roofBaseY, f2Z, 0, 0, 0, true);
    batch.add(createGableRoofGeometry(roofW * 0.72, crownH, roofD * 0.68), roofMat, 0, roofBaseY + skirtH * 0.85, f2Z, 0, 0, 0, true);
    batch.addBox(roofW * 0.76, 0.2, 0.28, darkFrameMat, 0, roofBaseY + skirtH * 0.85 + crownH + 0.04, f2Z, 0, 0, 0, true);
  } else {
    // Modern flat-pitched / parapet roof (e.g. Dekisugi's & modern houses)
    batch.addBox(roofW, 0.28, roofD, roofMat, 0, roofBaseY + 0.2, f2Z, 0.07, 0, 0, true);
    // Crisp parapet rim
    batch.addBox(roofW + 0.06, 0.26, 0.14, darkFrameMat, 0, roofBaseY + 0.34, f2Z + roofD * 0.5 - 0.05);
    batch.addBox(roofW + 0.06, 0.26, 0.14, darkFrameMat, 0, roofBaseY + 0.34, f2Z - roofD * 0.5 + 0.05);
    batch.addBox(0.14, 0.26, roofD, darkFrameMat, -roofW * 0.5 + 0.05, roofBaseY + 0.34, f2Z);
    batch.addBox(0.14, 0.26, roofD, darkFrameMat, roofW * 0.5 - 0.05, roofBaseY + 0.34, f2Z);
  }

  // Optional Skylight (Dekisugi's modern roof)
  if (hasSkylight) {
    batch.addBox(2.2, 0.26, 1.5, darkFrameMat, 0.8, roofBaseY + 0.45, f2Z - 0.3, 0.07, 0, 0, true);
    batch.addBox(1.9, 0.28, 1.2, glassMat, 0.8, roofBaseY + 0.48, f2Z - 0.3, 0.07, 0, 0);
  }

  // 5. Rain Gutters along Front/Back Eaves + Vertical Downspouts
  batch.addCylinder(0.055, 0.055, roofW, 6, metalMat, 0, roofBaseY - 0.05, f2Z + roofD * 0.5 + 0.04, 0, 0, Math.PI / 2);
  batch.addCylinder(0.055, 0.055, roofW, 6, metalMat, 0, roofBaseY - 0.05, f2Z - roofD * 0.5 - 0.04, 0, 0, Math.PI / 2);
  // Downspout pipes at two diagonally opposite corners
  const pipeH = wallTopY - 0.1;
  batch.addCylinder(0.045, 0.045, pipeH, 6, metalMat, width * 0.5 + 0.07, pipeH * 0.5, depth * 0.5 - 0.18);
  batch.addCylinder(0.045, 0.045, pipeH, 6, metalMat, -width * 0.5 - 0.07, pipeH * 0.5, -depth * 0.5 + 0.18);

  // Helper to stamp a detailed Japanese framed window (outer frame, glass, center mullion, sill, sunshade)
  const addWindow = (
    wx: number,
    wy: number,
    wz: number,
    w: number,
    h: number,
    rotY: number,
    withSunshade = true
  ) => {
    const nx = Math.sin(rotY);
    const nz = Math.cos(rotY);
    // Outer frame
    batch.addBox(w + 0.14, h + 0.14, 0.1, frameMat, wx + nx * 0.03, wy, wz + nz * 0.03, 0, rotY, 0);
    // Glass pane
    batch.addBox(w, h, 0.08, glassMat, wx + nx * 0.06, wy, wz + nz * 0.06, 0, rotY, 0);
    // Vertical & horizontal sash mullions
    batch.addBox(0.06, h, 0.11, frameMat, wx + nx * 0.07, wy, wz + nz * 0.07, 0, rotY, 0);
    batch.addBox(w, 0.05, 0.11, frameMat, wx + nx * 0.07, wy, wz + nz * 0.07, 0, rotY, 0);
    // Protruding window sill
    batch.addBox(w + 0.22, 0.08, 0.2, darkFrameMat, wx + nx * 0.11, wy - h * 0.5 - 0.06, wz + nz * 0.11, 0, rotY, 0);
    // Small sunshade visor overhang (hisashi)
    if (withSunshade) {
      batch.addBox(
        w + 0.34,
        0.07,
        0.34,
        darkFrameMat,
        wx + nx * 0.18,
        wy + h * 0.5 + 0.11,
        wz + nz * 0.18,
        0.18 * nz,
        rotY,
        -0.18 * nx
      );
    }
  };

  // 6. Front Facade (+Z): Recessed Front Entrance Door (Genkan) + Canopy + Doorstep + Nameplate
  const doorX = -width * 0.26;
  const frontZ = depth * 0.5;
  // Concrete doorstep
  batch.addBox(1.65, 0.3, 0.9, foundMat, doorX, 0.15, frontZ + 0.38, 0, 0, 0, true);
  // Wider front door frame & leaf (2.15 x 1.1m)
  batch.addBox(1.28, 2.28, 0.14, darkFrameMat, doorX, foundH + 1.14, frontZ + 0.02);
  batch.addBox(1.1, 2.15, 0.12, doorMat, doorX, foundH + 1.08, frontZ + 0.05);
  // Small door glass slit & handle
  batch.addBox(0.2, 0.9, 0.14, glassMat, doorX - 0.22, foundH + 1.32, frontZ + 0.06);
  batch.addBox(0.06, 0.24, 0.16, metalMat, doorX + 0.38, foundH + 1.02, frontZ + 0.08);
  // Porch light & nameplate beside door
  batch.addBox(0.14, 0.18, 0.14, mats.toon('#fff0b3'), doorX + 0.78, foundH + 1.95, frontZ + 0.08);
  batch.addBox(0.24, 0.12, 0.05, mats.toon('#f0e8d4'), doorX + 0.78, foundH + 1.44, frontZ + 0.05);
  // Front door canopy roof + 2 angled brackets
  batch.addBox(1.75, 0.12, 0.9, roofMat, doorX, foundH + 2.48, frontZ + 0.42, 0.18, 0, 0, true);
  batch.addBox(0.07, 0.36, 0.07, darkFrameMat, doorX - 0.74, foundH + 2.24, frontZ + 0.25, -0.5, 0, 0);
  batch.addBox(0.07, 0.36, 0.07, darkFrameMat, doorX + 0.74, foundH + 2.24, frontZ + 0.25, -0.5, 0, 0);

  // 7. 1F Sliding Glass Veranda Door (Engawa) on Front-Right (+Z)
  const slideX = width * 0.18;
  const slideW = Math.min(2.3, width * 0.36);
  const slideH = 1.95;
  batch.addBox(slideW + 0.16, slideH + 0.12, 0.12, frameMat, slideX, foundH + slideH * 0.5, frontZ + 0.02);
  batch.addBox(slideW, slideH, 0.1, glassMat, slideX, foundH + slideH * 0.5, frontZ + 0.05);
  batch.addBox(0.07, slideH, 0.13, frameMat, slideX, foundH + slideH * 0.5, frontZ + 0.06);
  // Wooden/stone garden step beneath sliding door
  batch.addBox(slideW + 0.2, 0.32, 0.6, mats.toon('#b9b4aa'), slideX, 0.16, frontZ + 0.28);

  // 8. 2F Front Windows + Cantilevered Balcony + Railing + Optional Futon/Laundry
  if (floors === 2) {
    const f2FrontZ = f2Z + f2D * 0.5;
    const f2WinY = foundH + f1H + 1.4;
    addWindow(-width * 0.24, f2WinY, f2FrontZ, 1.35, 1.15, 0, true);
    addWindow(width * 0.22, f2WinY, f2FrontZ, 1.65, 1.45, 0, false);

    if (hasBalcony) {
      const balW = Math.min(width * 0.56, 3.8);
      const balD = 1.05;
      const balX = width * 0.18;
      const balY = foundH + f1H + 0.08;
      const balZ = f2FrontZ + balD * 0.5;
      // Floor slab
      batch.addBox(balW, 0.16, balD, foundMat, balX, balY, balZ, 0, 0, 0, true);
      // Solid lower kick panel + top metal rail + vertical spindles
      batch.addBox(balW, 0.55, 0.08, wallMat, balX, balY + 0.34, balZ + balD * 0.5 - 0.04);
      batch.addBox(balW + 0.06, 0.07, 0.09, metalMat, balX, balY + 0.96, balZ + balD * 0.5 - 0.04);
      batch.addBox(0.07, 0.07, balD, metalMat, balX - balW * 0.5 + 0.04, balY + 0.96, balZ);
      batch.addBox(0.07, 0.07, balD, metalMat, balX + balW * 0.5 - 0.04, balY + 0.96, balZ);
      const railPosts = 5;
      for (let i = 0; i < railPosts; i++) {
        const rx = balX - balW * 0.46 + (i / (railPosts - 1)) * balW * 0.92;
        batch.addBox(0.05, 0.95, 0.05, metalMat, rx, balY + 0.48, balZ + balD * 0.5 - 0.04);
      }

      // Optional drying futon / laundry hung over balcony rail
      if (hasFuton) {
        const futonColors = ['#f09ea7', '#99c4e8', '#f5e19d', '#ffffff'];
        const fCol = futonColors[Math.floor(rng() * futonColors.length)];
        batch.addBox(1.15, 0.68, 0.24, mats.toon(fCol, 'futon'), balX - 0.3, balY + 0.78, balZ + balD * 0.5 + 0.03, 0, 0, 0, true);
      }
    }
  }

  // 9. Side & Back Windows (East +X, West -X, Back -Z)
  const w1Y = foundH + 1.45;
  const w2Y = foundH + f1H + 1.4;
  // Back (-Z)
  addWindow(-width * 0.22, w1Y, -depth * 0.5, 1.2, 1.1, Math.PI, true);
  addWindow(width * 0.22, w1Y, -depth * 0.5, 1.2, 1.1, Math.PI, true);
  if (floors === 2) {
    addWindow(-width * 0.22, w2Y, f2Z - f2D * 0.5, 1.2, 1.1, Math.PI, true);
    addWindow(width * 0.22, w2Y, f2Z - f2D * 0.5, 1.2, 1.1, Math.PI, true);
  }
  // East (+X)
  addWindow(width * 0.5, w1Y, 0, 1.25, 1.1, Math.PI / 2, true);
  if (floors === 2) {
    addWindow(width * 0.5, w2Y, f2Z, 1.25, 1.1, Math.PI / 2, true);
  }
  // West (-X)
  if (!skipFrontWindowOnNegX) {
    addWindow(-width * 0.5, w1Y, 0.3, 1.2, 1.1, -Math.PI / 2, true);
  }
  if (floors === 2) {
    addWindow(-width * 0.5, w2Y, f2Z, 1.2, 1.1, -Math.PI / 2, true);
  }

  // 10. Outdoor AC Compressor Unit (with fan grille + copper pipe)
  const acX = width * 0.5 + 0.26;
  const acZ = -depth * 0.26;
  batch.addBox(0.36, 0.62, 0.78, acMat, acX, 0.36, acZ, 0, 0, 0, true);
  batch.addCylinder(0.22, 0.22, 0.06, 10, darkMat, acX + 0.17, 0.38, acZ - 0.12, 0, 0, Math.PI / 2);
  batch.addBox(0.08, 1.6, 0.08, acMat, width * 0.5 + 0.05, 1.2, acZ + 0.34);

  // 11. Wall Utility Meter Box (electric / gas meter on -X side)
  batch.addBox(0.14, 0.38, 0.26, mats.toon('#cfd4da'), -width * 0.5 - 0.07, 1.55, depth * 0.28);
  batch.addBox(0.16, 0.14, 0.16, darkMat, -width * 0.5 - 0.08, 1.6, depth * 0.28);

  // 12. Optional Roof Chimney / Vent Pipe / TV Yagi Antenna
  if (hasChimney) {
    batch.addBox(0.55, 1.2, 0.55, mats.toon('#8f7f73'), -width * 0.26, roofBaseY + roofH * 0.75, f2Z - 0.4, 0, 0, 0, true);
    batch.addBox(0.68, 0.14, 0.68, darkFrameMat, -width * 0.26, roofBaseY + roofH * 0.75 + 0.62, f2Z - 0.4);
  } else if (rng() > 0.45) {
    // Classic Japanese rooftop TV antenna mast
    const antY = roofBaseY + roofH + 0.7;
    batch.addCylinder(0.03, 0.03, 1.4, 6, metalMat, width * 0.16, antY, f2Z);
    batch.addBox(1.1, 0.04, 0.04, metalMat, width * 0.16, antY + 0.55, f2Z);
    batch.addBox(0.04, 0.04, 0.75, metalMat, width * 0.16 - 0.38, antY + 0.55, f2Z);
    batch.addBox(0.04, 0.04, 0.55, metalMat, width * 0.16, antY + 0.55, f2Z);
    batch.addBox(0.04, 0.04, 0.4, metalMat, width * 0.16 + 0.36, antY + 0.55, f2Z);
  }

  houseGroup.add(batch.build(mats, true, true));
  root.add(houseGroup);

  // World-space collider for the main building footprint
  const cosR = Math.abs(Math.cos(rotationY));
  const sinR = Math.abs(Math.sin(rotationY));
  const halfX = (width * cosR + depth * sinR) * 0.5;
  const halfZ = (width * sinR + depth * cosR) * 0.5;
  colliders.push({
    minX: x - halfX,
    maxX: x + halfX,
    minY: 0,
    maxY: wallTopY + roofH,
    minZ: z - halfZ,
    maxZ: z + halfZ,
  });

  // 13. Compound Yard + Capped Block Wall / Wooden Fence / Hedge + Gate
  if (compound) {
    const compBatch = new GeometryBatcher();
    const ox = compound.offsetX ?? 0;
    const oz = compound.offsetZ ?? 0;
    const yardMat =
      compound.yardGround === 'dirt'
        ? mats.dirtGround(PALETTE.dirt, false)
        : compound.yardGround === 'concrete'
          ? mats.toon('#d8d6d0', 'yardConcrete')
          : mats.grassGround(PALETTE.grass);

    // Subtle raised yard pad
    compBatch.addBox(compound.w, 0.06, compound.d, yardMat, ox, 0.03, oz);

    // Perimeter wall in local space (colliders shifted to world space)
    const localColliders: ColliderBox[] = [];
    addCompoundPerimeter(
      compBatch,
      mats,
      {
        cx: ox,
        cz: oz,
        w: compound.w,
        d: compound.d,
        height: compound.wallHeight ?? 1.05,
        gateSide: compound.gateSide ?? 'pz',
        gateOffset: compound.gateOffset ?? 0,
        gateWidth: compound.gateWidth ?? 2.3,
        style: compound.style ?? 'block',
        ironGate: compound.ironGate ?? false,
        addMailbox: true,
        colliders: localColliders,
      }
    );

    for (const lc of localColliders) {
      colliders.push({
        minX: lc.minX + x,
        maxX: lc.maxX + x,
        minY: lc.minY,
        maxY: lc.maxY,
        minZ: lc.minZ + z,
        maxZ: lc.maxZ + z,
      });
    }

    root.add(compBatch.build(mats, true, true));
  }

  return root;
}
