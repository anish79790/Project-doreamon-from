import * as THREE from 'three';
import {
  ColliderBox,
  LANDMARKS,
  PALETTE,
  createRng,
} from './config';
import { MaterialLibrary } from './materials';
import { GeometryBatcher } from './builders/geometryUtils';
import { getUrayamaHeight } from './landmarks/schoolAndUrayama';
import { UrayamaHillSystem } from './landmarks/urayamaHill';
import { HubShrineProps } from './landmarks/hubShrineProps';
import { TimeOfDayPhase } from '../config/gameConfig';
import { getUrayamaBridgeHeight, isOnRiverBridge } from './collision';
import { buildOuterSuburbAndHorizon } from './builders/outerSuburb';
import {
  BuiltEntityResult,
  KoiFishAnim,
  applyObjectTransform,
  buildMinimapLiveData,
  buildPolesChunk,
  buildPropsChunk,
  buildRoadsChunk,
  buildSingleEntityObject,
  buildVegetationChunk,
  buildWallsChunk,
  computeObjectWorldBox,
  disposeChunkGeometries,
  transformLocalColliders,
} from './editor/chunkBuilders';
import {
  LayerCategory,
  LayerVisibility,
  MapObject,
  MinimapLiveData,
  WorldLayoutConfig,
} from './editor/types';
import { createDefaultWorldLayout } from './editor/defaultLayout';
import { NobitaHouseSystem } from './nobitaHouse/nobitaHouseSystem';
import { GardenHouseExteriorSystem } from './gardenHouse/gardenHouseExterior';
import { CornerStoreExteriorSystem } from './cornerStore/cornerStoreExterior';
import { MansionExteriorSystem } from './mansion/mansionExterior';
import { freezeStaticMatrices } from './shared/staticSceneBatcher';
import type { QualityPreset } from './main';

export interface WorldBuildResult {
  root: THREE.Group;
  colliders: ColliderBox[];
  kaminariWindow: THREE.Mesh | null;
  getNobitaHouse: () => NobitaHouseSystem | null;
  getGardenHouse: () => GardenHouseExteriorSystem | null;
  getCornerStore: () => CornerStoreExteriorSystem | null;
  getMansion: () => MansionExteriorSystem | null;
  getHubProps: () => HubShrineProps;
  setTimeOfDay: (phase: TimeOfDayPhase) => void;
  setQuality: (quality: QualityPreset) => void;
  getGroundHeight: (x: number, z: number) => number;
  update: (dt: number, elapsed: number, playerPos?: THREE.Vector3) => void;
  // Unified Registry & Chunked Rebuild API
  getLayout: () => WorldLayoutConfig;
  setLayout: (layout: WorldLayoutConfig) => void;
  getObjectById: (id: string) => MapObject | undefined;
  getEntityGroup: (id: string) => THREE.Group | undefined;
  getObjectWorldBox: (id: string) => THREE.Box3 | null;
  syncObjectTransform: (obj: MapObject) => void;
  rebuildEntity: (obj: MapObject) => void;
  removeEntity: (id: string) => void;
  rebuildChunk: (chunk: 'walls' | 'trees' | 'poles' | 'props' | 'roads') => void;
  rebuildAllEditable: () => void;
  getAllColliders: () => ColliderBox[];
  consumeDynamicCollidersDirty: () => boolean;
  setLayerVisibility: (vis: LayerVisibility) => void;
  getMinimapData: () => MinimapLiveData;
}

/**
 * Builds the static scenic backdrop elements (Urayama hill/moat/trail/summit tree/steps,
 * Railway tracks/sleepers/catenary/crossing/train, River/bank/bridges/far meadow)
 * pixel-for-pixel identical to the original Tsukimidai world.
 */
function buildStaticTerrainAndTransit(mats: MaterialLibrary): {
  group: THREE.Group;
  crossingFlashers: THREE.Mesh[];
  commuterTrain: THREE.Group;
} {
  const group = new THREE.Group();
  const batch = new GeometryBatcher();

  // --- URAYAMA HILL, SHIMMERING MOAT RIVER, SUBMERGED BED & SHORELINE FOAM ---
  const u = LANDMARKS.urayama;
  // Submerged mossy pebble riverbed clearly beneath translucent shimmering water (zero Z-fighting!)
  const moatBedGeo = new THREE.RingGeometry(u.riverInnerR - 0.4, u.riverOuterR + 0.4, 72, 2);
  moatBedGeo.rotateX(-Math.PI / 2);
  const moatBedMesh = new THREE.Mesh(
    moatBedGeo,
    new THREE.MeshStandardMaterial({ color: '#244d63', roughness: 0.92, metalness: 0.0 })
  );
  moatBedMesh.position.set(u.x, -0.58, u.z);
  moatBedMesh.receiveShadow = true;
  group.add(moatBedMesh);

  // High-segment shimmering animated water surface recessed cleanly below the stone canal rims
  const riverRingGeo = new THREE.RingGeometry(u.riverInnerR - 0.05, u.riverOuterR + 0.05, 84, 4);
  riverRingGeo.rotateX(-Math.PI / 2);
  const riverRingMesh = new THREE.Mesh(riverRingGeo, mats.water());
  riverRingMesh.position.set(u.x, -0.08, u.z);
  riverRingMesh.receiveShadow = true;
  group.add(riverRingMesh);

  // Delicate shoreline water-foam bands hugging inner & outer moat embankments (polygonOffset prevents flicker)
  const foamMat = new THREE.MeshBasicMaterial({
    color: '#e8f9ff',
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  for (const [rIn, rOut] of [
    [u.riverInnerR + 0.06, u.riverInnerR + 0.34],
    [u.riverOuterR - 0.34, u.riverOuterR - 0.06],
  ]) {
    const fGeo = new THREE.RingGeometry(rIn, rOut, 72, 1);
    fGeo.rotateX(-Math.PI / 2);
    const fMesh = new THREE.Mesh(fGeo, foamMat);
    fMesh.position.set(u.x, -0.052, u.z);
    group.add(fMesh);
  }

  const innerRimGeo = new THREE.TorusGeometry(u.riverInnerR, 0.25, 8, 72);
  innerRimGeo.rotateX(Math.PI / 2);
  batch.add(innerRimGeo, mats.toon('#b9b4aa', 'moatRim'), u.x, 0.14, u.z);
  const outerRimGeo = new THREE.TorusGeometry(u.riverOuterR, 0.28, 8, 72);
  outerRimGeo.rotateX(Math.PI / 2);
  batch.add(outerRimGeo, mats.toon('#b9b4aa', 'moatRim'), u.x, 0.14, u.z);
  // Sculpted 45 m Urayama Hill, spiral trail, 8 stair sections, landmarks & 3500-tree forest
  // are built by UrayamaHillSystem in buildTsukimidaiWorld.

  // --- RAILWAY, LEVEL CROSSING, COMMUTER TRAIN ---
  const rail = LANDMARKS.railway;
  const railLen = rail.zMax - rail.zMin;
  const railMidZ = (rail.zMin + rail.zMax) * 0.5;
  const railCenterX = (rail.track1X + rail.track2X) * 0.5;
  batch.addBox(6.8, 0.22, railLen, mats.gravel(), railCenterX, 0.11, railMidZ);
  const steelMat = mats.toon('#6c727a', 'steelRail');
  for (const tx of [rail.track1X, rail.track2X]) {
    batch.addBox(0.08, 0.12, railLen, steelMat, tx - 0.52, 0.28, railMidZ);
    batch.addBox(0.08, 0.12, railLen, steelMat, tx + 0.52, 0.28, railMidZ);
  }

  const sleeperCount = Math.floor(railLen / 0.85) * 2;
  const sleeperGeo = new THREE.BoxGeometry(1.75, 0.09, 0.22);
  const sleeperInst = new THREE.InstancedMesh(sleeperGeo, mats.toon('#5d4431', 'sleeper'), sleeperCount);
  sleeperInst.receiveShadow = true;
  const dummy = new THREE.Object3D();
  let sIdx = 0;
  for (const tx of [rail.track1X, rail.track2X]) {
    for (let z = rail.zMin + 0.5; z < rail.zMax - 0.5; z += 0.85) {
      if (sIdx >= sleeperCount) break;
      dummy.position.set(tx, 0.22, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      sleeperInst.setMatrixAt(sIdx++, dummy.matrix);
    }
  }
  sleeperInst.instanceMatrix.needsUpdate = true;
  sleeperInst.computeBoundingSphere();
  group.add(sleeperInst);

  const catMat = mats.toon('#8c949e', 'catenary');
  const stationPlatMinZ = rail.stationZ - rail.platformLen * 0.5 - 2.5;
  const stationPlatMaxZ = rail.stationZ + rail.platformLen * 0.5 + 2.5;
  for (let z = rail.zMin + 8; z <= rail.zMax - 8; z += 20) {
    // West mast always sits well clear of track2X (-41.8)
    batch.addCylinder(0.14, 0.18, 6.8, 6, catMat, railCenterX - 3.95, 3.4, z, 0, 0, 0, true);
    const skipEastMast =
      (z >= stationPlatMinZ && z <= stationPlatMaxZ) ||
      Math.abs(z - rail.crossingZ) < 4.5;
    if (skipEastMast) {
      // Single-cantilever west mast reaching over both tracks — zero pole on platform or crossing!
      batch.addBox(6.8, 0.18, 0.16, catMat, railCenterX - 0.65, 6.2, z);
    } else {
      // East mast sits well clear of track1X train body (east edge -37.87 vs mast -36.05)
      batch.addCylinder(0.14, 0.18, 6.8, 6, catMat, railCenterX + 4.45, 3.4, z, 0, 0, 0, true);
      batch.addBox(8.6, 0.18, 0.16, catMat, railCenterX + 0.25, 6.2, z);
    }
  }
  const railWireGeo = new THREE.BufferGeometry();
  railWireGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        rail.track1X, 5.8, rail.zMin, rail.track1X, 5.8, rail.zMax,
        rail.track2X, 5.8, rail.zMin, rail.track2X, 5.8, rail.zMax,
      ],
      3
    )
  );
  group.add(new THREE.LineSegments(railWireGeo, new THREE.LineBasicMaterial({ color: 0x3a3d42 })));

  const fenceMat = mats.toon('#9fa6ae', 'railFence');
  const addRailFence = (fx: number, skipStation: boolean) => {
    const gapSouth = rail.crossingZ + 3.2;
    const lenS = rail.zMax - gapSouth;
    batch.addBox(0.08, 1.15, lenS, fenceMat, fx, 0.58, gapSouth + lenS * 0.5);

    if (skipStation) {
      // Leave Tsukimidai Station platform & crossing completely open on the east side!
      const stationNorthEdge = rail.stationZ - rail.platformLen * 0.5 - 0.8;
      const lenFarN = stationNorthEdge - rail.zMin;
      if (lenFarN > 0.5) {
        batch.addBox(0.08, 1.15, lenFarN, fenceMat, fx, 0.58, rail.zMin + lenFarN * 0.5);
      }
    } else {
      const lenN = rail.crossingZ - 3.2 - rail.zMin;
      batch.addBox(0.08, 1.15, lenN, fenceMat, fx, 0.58, rail.zMin + lenN * 0.5);
    }
  };
  addRailFence(railCenterX - 3.95, false);
  addRailFence(railCenterX + 4.35, true);

  const cz = rail.crossingZ;
  batch.addBox(7.8, 0.28, 4.6, mats.toon('#9e9ea6', 'crossingDeck'), railCenterX, 0.14, cz);
  const hazardMat = mats.hazardStripe();
  const crossingFlashers: THREE.Mesh[] = [];
  const lampGeo = new THREE.SphereGeometry(0.16, 10, 10);
  for (const [cx, czOff, barDir] of [
    [railCenterX + 4.6, cz + 2.6, -1],
    [railCenterX - 4.45, cz - 2.6, 1],
  ] as Array<[number, number, number]>) {
    batch.addCylinder(0.11, 0.13, 3.8, 8, hazardMat, cx, 1.9, czOff, 0, 0, 0, true);
    batch.addBox(1.3, 0.18, 0.08, hazardMat, cx, 3.15, czOff, 0, Math.PI / 2, 0.65);
    batch.addBox(1.3, 0.18, 0.08, hazardMat, cx, 3.15, czOff, 0, Math.PI / 2, -0.65);
    batch.addBox(0.45, 0.95, 0.45, mats.toon('#e8c43c'), cx, 0.48, czOff - barDir * 0.5, 0, 0, 0, true);
    batch.addBox(0.1, 0.12, 3.4, hazardMat, cx, 2.55, czOff - barDir * 1.1, barDir * 0.48, 0, 0, true);
    for (const lz of [-0.32, 0.32]) {
      const flashMat = new THREE.MeshBasicMaterial({ color: 0xff2b2b });
      const lamp = new THREE.Mesh(lampGeo, flashMat);
      lamp.position.set(cx + (barDir > 0 ? -0.18 : 0.18), 2.45, czOff + lz);
      group.add(lamp);
      crossingFlashers.push(lamp);
    }
  }

  const commuterTrain = new THREE.Group();
  const trainBatch = new GeometryBatcher();
  const carLen = 11.5;
  const carW = 2.35;
  const carH = 3.1;
  for (let c = 0; c < 3; c++) {
    const zOff = (c - 1) * (carLen + 0.55);
    trainBatch.addBox(carW, carH, carLen, mats.toon('#f0efe8', 'trainBody'), 0, 0.65 + carH * 0.5, zOff, 0, 0, 0, true);
    trainBatch.addBox(carW + 0.05, 0.55, carLen + 0.04, mats.toon('#3d7ec2', 'trainStripe'), 0, 1.55, zOff);
    trainBatch.addBox(carW + 0.06, 0.16, carLen + 0.04, mats.toon('#f2c844', 'trainTrim'), 0, 1.9, zOff);
    for (let w = -4; w <= 4; w += 2) {
      trainBatch.addBox(carW + 0.06, 0.95, 1.35, mats.windowGlass('#8fb6d4'), 0, 2.55, zOff + w);
    }
    trainBatch.addBox(1.4, 0.35, 2.2, mats.toon('#c2c6cc'), 0, 3.9, zOff - 2.4);
    trainBatch.addBox(1.4, 0.35, 2.2, mats.toon('#c2c6cc'), 0, 3.9, zOff + 2.4);
    trainBatch.addBox(1.8, 0.55, 2.2, mats.toon('#3b3f45'), 0, 0.55, zOff - 3.6);
    trainBatch.addBox(1.8, 0.55, 2.2, mats.toon('#3b3f45'), 0, 0.55, zOff + 3.6);
  }
  commuterTrain.add(trainBatch.build(mats, true, true));
  // Run ambient outbound train on track2X so it never collides with arrival cutscene train on track1X
  commuterTrain.position.set(rail.track2X, 0.25, -45);
  group.add(commuterTrain);

  // --- RIVER, GRASS BANK, STONE STEPS, BRIDGES, FAR MEADOW ---
  const riv = LANDMARKS.river;
  const riverSpanX = 720;
  const riverMidX = 12;
  const bankGeo = new THREE.BoxGeometry(riverSpanX, 0.5, 6.8);
  batch.add(bankGeo, mats.grassGround(PALETTE.grassBank), riverMidX, -0.52, 52.3, 0.18, 0, 0);

  const bankStepMat = mats.toon('#d8d3c9', 'bankStep');
  for (const stairX of [-8.0, 18.0, 48.0]) {
    for (let s = 0; s < 10; s++) {
      batch.addBox(3.0, 0.22, 0.64, bankStepMat, stairX, -0.05 - s * 0.11, 49.2 + s * 0.62);
    }
  }

  const embMat = mats.toon('#c9c5bc', 'riverWall');
  batch.addBox(riverSpanX, 1.35, 0.55, embMat, riverMidX, -0.78, riv.waterCenterZ - riv.waterWidth * 0.5);
  batch.addBox(riverSpanX, 1.35, 0.55, embMat, riverMidX, -0.78, riv.waterCenterZ + riv.waterWidth * 0.5);
  // Submerged dark riverbed + separate shimmering animated water plane + bank foam strips
  batch.addBox(
    riverSpanX,
    0.2,
    riv.waterWidth,
    new THREE.MeshStandardMaterial({ color: '#274f66', roughness: 0.92 }),
    riverMidX,
    -1.42,
    riv.waterCenterZ
  );
  const riverWaterMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(riverSpanX, riv.waterWidth, 16, 4),
    mats.water()
  );
  riverWaterMesh.rotation.x = -Math.PI / 2;
  riverWaterMesh.position.set(riverMidX, -0.96, riv.waterCenterZ);
  riverWaterMesh.receiveShadow = true;
  group.add(riverWaterMesh);
  for (const bankSign of [-1, 1]) {
    const bankFoam = new THREE.Mesh(
      new THREE.PlaneGeometry(riverSpanX, 0.52),
      foamMat
    );
    bankFoam.rotation.x = -Math.PI / 2;
    bankFoam.position.set(
      riverMidX,
      -0.932,
      riv.waterCenterZ + bankSign * (riv.waterWidth * 0.5 - 0.36)
    );
    group.add(bankFoam);
  }

  const brX = riv.bridgeX;
  const brLen = riv.waterWidth + 9.0;
  batch.addBox(5.8, 0.45, brLen, mats.asphalt(), brX, 0.18, riv.waterCenterZ, 0, 0, 0, true);
  batch.addBox(0.34, 0.95, brLen, mats.toon('#dcd8d0', 'bridgeRail'), brX - 2.85, 0.72, riv.waterCenterZ, 0, 0, 0, true);
  batch.addBox(0.34, 0.95, brLen, mats.toon('#dcd8d0', 'bridgeRail'), brX + 2.85, 0.72, riv.waterCenterZ, 0, 0, 0, true);
  for (const pz of [riv.waterCenterZ - 4.2, riv.waterCenterZ + 4.2]) {
    batch.addBox(4.8, 2.2, 0.9, embMat, brX, -0.9, pz);
  }
  batch.addBox(6.8, 0.55, brLen, mats.toon('#8a929b', 'railBridge'), railCenterX, 0.06, riv.waterCenterZ, 0, 0, 0, true);
  batch.addBox(0.35, 1.45, brLen, mats.toon('#708599', 'railTruss'), railCenterX - 3.3, 0.95, riv.waterCenterZ, 0, 0, 0, true);
  batch.addBox(0.35, 1.45, brLen, mats.toon('#708599', 'railTruss'), railCenterX + 3.3, 0.95, riv.waterCenterZ, 0, 0, 0, true);

  batch.addBox(riverSpanX, 0.5, 290, mats.grassGround(PALETTE.grass), riverMidX, -0.25, 214.5);

  group.add(batch.build(mats, true, true));
  return { group, crossingFlashers, commuterTrain };
}

/**
 * Builds the entire Tsukimidai open-world scene backed by a unified ID-based
 * WorldLayoutConfig registry with chunked live rebuilds.
 */
export function buildTsukimidaiWorld(
  mats: MaterialLibrary,
  initialLayout?: WorldLayoutConfig,
  initialQuality: QualityPreset = 'high'
): WorldBuildResult {
  let currentQuality: QualityPreset = initialQuality;
  const root = new THREE.Group();

  // 1. Anime 3-Stop Vertical Gradient Sky Dome + Clouds (exact unchanged visuals)
  const skyGeo = new THREE.SphereGeometry(460, 28, 18);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(PALETTE.skyTop) },
      midColor: { value: new THREE.Color(PALETTE.skyMid) },
      bottomColor: { value: new THREE.Color(PALETTE.skyBottom) },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 bottomColor;
      varying vec3 vWorldPos;
      void main() {
        float y = clamp(normalize(vWorldPos).y, 0.0, 1.0);
        vec3 col = mix(bottomColor, midColor, smoothstep(0.0, 0.24, y));
        col = mix(col, topColor, smoothstep(0.20, 0.78, y));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  root.add(new THREE.Mesh(skyGeo, skyMat));

  const cloudGroup = new THREE.Group();
  const cloudMat = mats.toon('#ffffff', 'cloud');
  const cloudPuffGeo = new THREE.IcosahedronGeometry(1, 1);
  const cloudRng = createRng(777);
  const clouds: Array<{ group: THREE.Group; speed: number }> = [];
  for (let i = 0; i < 12; i++) {
    const cg = new THREE.Group();
    const puffs = 3 + (i % 3);
    for (let p = 0; p < puffs; p++) {
      const m = new THREE.Mesh(cloudPuffGeo, cloudMat);
      m.position.set((p - puffs * 0.5) * 5.0, (p % 2) * 1.3, (cloudRng() - 0.5) * 2.8);
      const s = 3.6 + cloudRng() * 3.0;
      m.scale.set(s * 1.35, s * 0.72, s);
      cg.add(m);
    }
    cg.position.set(-160 + i * 32, 64 + (i % 4) * 8, -140 + (i % 3) * 95);
    cloudGroup.add(cg);
    clouds.push({ group: cg, speed: 0.65 + (i % 3) * 0.25 });
  }
  root.add(cloudGroup);

  // 2. Seamless Endless Town Ground Plane with clean circular cutout around Urayama Moat (ZERO ground/water Z-fighting!)
  const uMoat = LANDMARKS.urayama;
  const gShape = new THREE.Shape();
  gShape.moveTo(-348, -49.2);
  gShape.lineTo(372, -49.2);
  gShape.lineTo(372, 360.6);
  gShape.lineTo(-348, 360.6);
  gShape.closePath();

  const moatHole = new THREE.Path();
  moatHole.absarc(uMoat.x, -uMoat.z, uMoat.riverOuterR - 0.08, 0, Math.PI * 2, true);
  gShape.holes.push(moatHole);

  const northGroundGeo = new THREE.ShapeGeometry(gShape, 64);
  const ngPos = northGroundGeo.getAttribute('position');
  const ngUv = northGroundGeo.getAttribute('uv');
  for (let i = 0; i < ngPos.count; i++) {
    ngUv.setXY(i, (ngPos.getX(i) + 348) / 720, (ngPos.getY(i) + 49.2) / 410);
  }
  ngUv.needsUpdate = true;
  northGroundGeo.rotateX(-Math.PI / 2);

  const northGround = new THREE.Mesh(
    northGroundGeo,
    mats.grassGround(PALETTE.grass)
  );
  northGround.position.set(0, 0, 0);
  northGround.receiveShadow = true;
  root.add(northGround);

  root.add(buildOuterSuburbAndHorizon(mats));
  const { group: staticTerrainGroup, crossingFlashers, commuterTrain } = buildStaticTerrainAndTransit(mats);
  root.add(staticTerrainGroup);

  // Rebuilt 45 m Urayama Hill System (terrain, 3.45-turn spiral trail, 8 stair sections, landmarks, 3500 forest)
  const urayamaHill = new UrayamaHillSystem(mats, currentQuality);
  root.add(urayamaHill.group);

  // Urayama Hill Shrine Hub Props (Repair Machine + Survivor NPC on 8 m Shrine 1 plateau)
  const hubProps = new HubShrineProps(mats);
  root.add(hubProps.group);

  // 3. Editable Chunk Containers
  const entitiesContainer = new THREE.Group();
  const wallsContainer = new THREE.Group();
  const vegContainer = new THREE.Group();
  const polesContainer = new THREE.Group();
  const propsContainer = new THREE.Group();
  const roadsContainer = new THREE.Group();
  root.add(roadsContainer);
  root.add(entitiesContainer);
  root.add(wallsContainer);
  root.add(polesContainer);
  root.add(propsContainer);
  root.add(vegContainer);

  // Unified Registry State
  let layout: WorldLayoutConfig = initialLayout ?? createDefaultWorldLayout();
  let layoutVersion = 1;
  let layerVis: LayerVisibility = {
    buildings: true,
    walls: true,
    trees: true,
    props: true,
    roads: true,
  };

  const entityMap = new Map<string, BuiltEntityResult>();
  const entityWorldColliders = new Map<string, ColliderBox[]>();
  let wallCollidersById = new Map<string, ColliderBox[]>();
  let poleCollidersById = new Map<string, ColliderBox[]>();
  let propCollidersById = new Map<string, ColliderBox[]>();
  let kaminariWindowRef: THREE.Mesh | null = null;
  let nobitaHouseRef: NobitaHouseSystem | null = null;
  let gardenHouseRef: GardenHouseExteriorSystem | null = null;
  let cornerStoreRef: CornerStoreExteriorSystem | null = null;
  let mansionRef: MansionExteriorSystem | null = null;
  let activeKoiFish: KoiFishAnim[] = [];

  const applyEntityVisibility = (obj: MapObject, group: THREE.Group) => {
    const catVis = layerVis[obj.category];
    group.visible = catVis;
    // Also honor 'walls' layer toggle for compound walls inside buildings
    group.traverse((child) => {
      if (child.userData && child.userData.subLayer === 'walls') {
        child.visible = catVis && layerVis.walls;
      }
    });
  };

  const rebuildEntity = (obj: MapObject) => {
    const existing = entityMap.get(obj.id);
    if (existing) {
      if (existing.nobitaHouse) {
        existing.nobitaHouse.dispose();
        if (nobitaHouseRef === existing.nobitaHouse) nobitaHouseRef = null;
      }
      if (existing.gardenHouse) {
        existing.gardenHouse.dispose();
        if (gardenHouseRef === existing.gardenHouse) gardenHouseRef = null;
      }
      if (existing.cornerStore) {
        existing.cornerStore.dispose();
        if (cornerStoreRef === existing.cornerStore) cornerStoreRef = null;
      }
      if (existing.mansion) {
        existing.mansion.dispose();
        if (mansionRef === existing.mansion) mansionRef = null;
      }
      entitiesContainer.remove(existing.group);
      disposeChunkGeometries(existing.group);
      entityMap.delete(obj.id);
    }
    const built = buildSingleEntityObject(obj, mats, currentQuality);
    entityMap.set(obj.id, built);
    entityWorldColliders.set(obj.id, transformLocalColliders(built.localColliders, obj));
    entitiesContainer.add(built.group);
    applyEntityVisibility(obj, built.group);
    if (built.kaminariWindow) {
      kaminariWindowRef = built.kaminariWindow;
    }
    if (built.nobitaHouse) {
      nobitaHouseRef = built.nobitaHouse;
    }
    if (built.gardenHouse) {
      gardenHouseRef = built.gardenHouse;
    }
    if (built.cornerStore) {
      cornerStoreRef = built.cornerStore;
    }
    if (built.mansion) {
      mansionRef = built.mansion;
    }
    refreshKoiList();
    layoutVersion++;
  };

  const removeEntity = (id: string) => {
    const existing = entityMap.get(id);
    if (existing) {
      if (existing.nobitaHouse) {
        existing.nobitaHouse.dispose();
        if (nobitaHouseRef === existing.nobitaHouse) nobitaHouseRef = null;
      }
      if (existing.gardenHouse) {
        existing.gardenHouse.dispose();
        if (gardenHouseRef === existing.gardenHouse) gardenHouseRef = null;
      }
      if (existing.cornerStore) {
        existing.cornerStore.dispose();
        if (cornerStoreRef === existing.cornerStore) cornerStoreRef = null;
      }
      if (existing.mansion) {
        existing.mansion.dispose();
        if (mansionRef === existing.mansion) mansionRef = null;
      }
      entitiesContainer.remove(existing.group);
      disposeChunkGeometries(existing.group);
      entityMap.delete(id);
      entityWorldColliders.delete(id);
      refreshKoiList();
      layoutVersion++;
    }
  };

  const syncObjectTransform = (obj: MapObject) => {
    const built = entityMap.get(obj.id);
    if (built) {
      applyObjectTransform(built.group, obj);
      entityWorldColliders.set(obj.id, transformLocalColliders(built.localColliders, obj));
      layoutVersion++;
    }
  };

  const refreshKoiList = () => {
    activeKoiFish = [];
    for (const built of entityMap.values()) {
      if (built.koiFish) {
        activeKoiFish.push(...built.koiFish);
      }
    }
  };

  const replaceContainerChild = (container: THREE.Group, nextChild: THREE.Group) => {
    while (container.children.length > 0) {
      const old = container.children[0];
      container.remove(old);
      disposeChunkGeometries(old);
    }
    container.add(nextChild);
    freezeStaticMatrices(nextChild);
  };

  const rebuildChunk = (chunk: 'walls' | 'trees' | 'poles' | 'props' | 'roads') => {
    if (chunk === 'walls') {
      const res = buildWallsChunk(layout.objects, mats);
      replaceContainerChild(wallsContainer, res.group);
      wallCollidersById = res.collidersById;
      wallsContainer.visible = layerVis.walls;
    } else if (chunk === 'trees') {
      const vegGroup = buildVegetationChunk(layout.objects, mats);
      replaceContainerChild(vegContainer, vegGroup);
      vegContainer.visible = layerVis.trees;
    } else if (chunk === 'poles') {
      const res = buildPolesChunk(layout.objects, mats);
      replaceContainerChild(polesContainer, res.group);
      poleCollidersById = res.collidersById;
      polesContainer.visible = layerVis.props;
    } else if (chunk === 'props') {
      const res = buildPropsChunk(layout.objects, mats);
      replaceContainerChild(propsContainer, res.group);
      propCollidersById = res.collidersById;
      propsContainer.visible = layerVis.props;
    } else if (chunk === 'roads') {
      const rGroup = buildRoadsChunk(layout.objects, mats);
      replaceContainerChild(roadsContainer, rGroup);
      roadsContainer.visible = layerVis.roads;
    }
    layoutVersion++;
  };

  const rebuildAllEditable = () => {
    // Clear entity map
    for (const built of entityMap.values()) {
      if (built.nobitaHouse) built.nobitaHouse.dispose();
      if (built.gardenHouse) built.gardenHouse.dispose();
      if (built.cornerStore) built.cornerStore.dispose();
      if (built.mansion) built.mansion.dispose();
      entitiesContainer.remove(built.group);
      disposeChunkGeometries(built.group);
    }
    entityMap.clear();
    entityWorldColliders.clear();
    kaminariWindowRef = null;
    nobitaHouseRef = null;
    gardenHouseRef = null;
    cornerStoreRef = null;
    mansionRef = null;

    for (const obj of layout.objects) {
      if (obj.kind === 'house' || obj.kind === 'landmark') {
        const built = buildSingleEntityObject(obj, mats, currentQuality);
        entityMap.set(obj.id, built);
        entityWorldColliders.set(obj.id, transformLocalColliders(built.localColliders, obj));
        entitiesContainer.add(built.group);
        applyEntityVisibility(obj, built.group);
        if (built.kaminariWindow) kaminariWindowRef = built.kaminariWindow;
        if (built.nobitaHouse) nobitaHouseRef = built.nobitaHouse;
        if (built.gardenHouse) gardenHouseRef = built.gardenHouse;
        if (built.cornerStore) cornerStoreRef = built.cornerStore;
        if (built.mansion) mansionRef = built.mansion;
      }
    }
    refreshKoiList();

    rebuildChunk('roads');
    rebuildChunk('walls');
    rebuildChunk('poles');
    rebuildChunk('props');
    rebuildChunk('trees');
  };

  const setLayerVisibility = (vis: LayerVisibility) => {
    layerVis = { ...vis };
    wallsContainer.visible = vis.walls;
    vegContainer.visible = vis.trees;
    polesContainer.visible = vis.props;
    propsContainer.visible = vis.props;
    roadsContainer.visible = vis.roads;
    for (const obj of layout.objects) {
      if (obj.kind === 'house' || obj.kind === 'landmark') {
        const built = entityMap.get(obj.id);
        if (built) applyEntityVisibility(obj, built.group);
      }
    }
  };

  const getAllColliders = (): ColliderBox[] => {
    const out: ColliderBox[] = [];
    for (const arr of entityWorldColliders.values()) out.push(...arr);
    if (nobitaHouseRef) out.push(...nobitaHouseRef.getWorldColliders());
    if (gardenHouseRef) out.push(...gardenHouseRef.getDynamicWorldColliders());
    if (cornerStoreRef) out.push(...cornerStoreRef.getDynamicWorldColliders());
    if (mansionRef) out.push(...mansionRef.getDynamicWorldColliders());
    out.push(...urayamaHill.colliders);
    out.push(...hubProps.colliders);
    for (const arr of wallCollidersById.values()) out.push(...arr);
    for (const arr of poleCollidersById.values()) out.push(...arr);
    for (const arr of propCollidersById.values()) out.push(...arr);
    return out;
  };

  const getObjectById = (id: string) => layout.objects.find((o) => o.id === id);

  const getEntityGroup = (id: string) => entityMap.get(id)?.group;

  const getObjectWorldBox = (id: string): THREE.Box3 | null => {
    const obj = getObjectById(id);
    if (!obj) return null;
    return computeObjectWorldBox(obj, entityMap.get(id)?.group);
  };

  // Initial full build from layout
  rebuildAllEditable();

  let cachedSuneoObj: MapObject | undefined;
  let cachedSuneoVersion = -1;

  const getGroundHeight = (x: number, z: number): number => {
    const uBridge = getUrayamaBridgeHeight(x, z);
    if (uBridge !== null) return uBridge;
    const uH = getUrayamaHeight(x, z);
    if (uH > 0.01) return uH;
    // Tsukimidai Station walkable concrete platform + east concourse & south ramps
    const sx = LANDMARKS.railway.stationX;
    const sz = LANDMARKS.railway.stationZ;
    const halfLen = LANDMARKS.railway.platformLen * 0.5;
    const lx = x - sx;
    const lz = z - sz;
    if (lx >= -3.34 && lx <= 1.35 && lz >= -halfLen && lz <= halfLen) {
      return 0.88;
    }
    // Smooth wide east concourse ramp (local x: +1.35 -> +3.55, z: -2.8..+2.8)
    if (lx > 1.35 && lx <= 3.55 && lz >= -2.8 && lz <= 2.8) {
      const t = 1 - (lx - 1.35) / (3.55 - 1.35);
      return THREE.MathUtils.clamp(t, 0, 1) * 0.88;
    }
    // South end concrete access ramp (local x: -3.25..+1.25, z: +12.0 -> +14.2)
    if (lx >= -3.25 && lx <= 1.25 && lz > halfLen && lz <= halfLen + 2.2) {
      const t = 1 - (lz - halfLen) / 2.2;
      return THREE.MathUtils.clamp(t, 0, 1) * 0.88;
    }
    // Suneo Mansion front marble entrance portico steps (landmark_suneo at 60.0, 8.4)
    if (cachedSuneoVersion !== layoutVersion) {
      cachedSuneoObj = getObjectById('landmark_suneo');
      cachedSuneoVersion = layoutVersion;
    }
    const suneoObj = cachedSuneoObj;
    if (suneoObj) {
      const slx = x - suneoObj.x;
      const slz = z - suneoObj.z;
      if (slx >= -2.25 && slx <= 0.25 && slz >= 1.55 && slz <= 5.45) {
        const t = (slx + 2.2) / 1.95;
        return THREE.MathUtils.clamp(t, 0, 1) * 0.36;
      }
    }
    if (isOnRiverBridge(x, z)) return 0.42;
    if (z > 49.0 && z < 55.5) {
      const t = (z - 49.0) / (55.5 - 49.0);
      return -t * 0.95;
    }
    if (z >= 55.5 && z <= 69.5) return -0.92;
    return 0;
  };

  const update = (dt: number, elapsed: number, playerPos?: THREE.Vector3): void => {
    mats.updateWater(elapsed);
    if (nobitaHouseRef && playerPos) {
      nobitaHouseRef.update(dt, elapsed, playerPos);
    }
    if (gardenHouseRef) {
      gardenHouseRef.update(dt, elapsed, playerPos);
    }
    if (cornerStoreRef) {
      cornerStoreRef.update(dt);
    }
    if (mansionRef) {
      mansionRef.update(dt, elapsed);
    }
    urayamaHill.update(dt, elapsed, playerPos);
    hubProps.update(dt, elapsed, playerPos);
    for (let i = 0; i < activeKoiFish.length; i++) {
      const k = activeKoiFish[i];
      const ang = elapsed * k.speed + k.phase;
      const nx = k.cx + Math.cos(ang) * k.rx;
      const nz = k.cz + Math.sin(ang) * k.rz;
      const vx = -Math.sin(ang) * k.rx;
      const vz = Math.cos(ang) * k.rz;
      k.mesh.position.set(nx, 0.2, nz);
      k.mesh.rotation.y = Math.atan2(vx, vz);
    }

    const trainCycle = ((elapsed * 14.5) % 240) - 120;
    commuterTrain.position.z = trainCycle;

    const trainNear = Math.abs(trainCycle - LANDMARKS.railway.crossingZ) < 42;
    const blinkA = Math.floor(elapsed * 3.6) % 2 === 0;
    for (let i = 0; i < crossingFlashers.length; i++) {
      const mat = crossingFlashers[i].material as THREE.MeshBasicMaterial;
      const isLit = trainNear ? (i % 2 === 0 ? blinkA : !blinkA) : false;
      mat.color.setHex(isLit ? 0xff2626 : 0x5c2222);
    }

    for (let i = 0; i < clouds.length; i++) {
      const c = clouds[i];
      c.group.position.x += c.speed * dt;
      if (c.group.position.x > 160) {
        c.group.position.x = -140;
      }
    }
  };

  const setTimeOfDay = (phase: TimeOfDayPhase): void => {
    if (phase === 'night') {
      skyMat.uniforms.topColor.value.set('#0a1326');
      skyMat.uniforms.midColor.value.set('#142442');
      skyMat.uniforms.bottomColor.value.set('#1d3254');
      cloudMat.color.set('#3f5475');
    } else if (phase === 'dusk') {
      skyMat.uniforms.topColor.value.set('#5a4b78');
      skyMat.uniforms.midColor.value.set('#d97a54');
      skyMat.uniforms.bottomColor.value.set('#f5b378');
      cloudMat.color.set('#ffd4b0');
    } else {
      skyMat.uniforms.topColor.value.set(PALETTE.skyTop);
      skyMat.uniforms.midColor.value.set(PALETTE.skyMid);
      skyMat.uniforms.bottomColor.value.set(PALETTE.skyBottom);
      cloudMat.color.set('#ffffff');
    }
    mats.setTimeOfDayEmissive(phase);
    urayamaHill.setTimeOfDay(phase);
  };

  return {
    root,
    colliders: getAllColliders(),
    kaminariWindow: kaminariWindowRef,
    getNobitaHouse: () => nobitaHouseRef,
    getGardenHouse: () => gardenHouseRef,
    getCornerStore: () => cornerStoreRef,
    getMansion: () => mansionRef,
    getHubProps: () => hubProps,
    setTimeOfDay,
    setQuality: (quality: QualityPreset) => {
      currentQuality = quality;
      nobitaHouseRef?.setQuality(quality);
      gardenHouseRef?.setQuality(quality);
      cornerStoreRef?.setQuality(quality);
      mansionRef?.setQuality(quality);
      urayamaHill.setQuality(quality);
    },
    getGroundHeight,
    update,
    getLayout: () => layout,
    setLayout: (next: WorldLayoutConfig) => {
      layout = next;
      rebuildAllEditable();
    },
    getObjectById,
    getEntityGroup,
    getObjectWorldBox,
    syncObjectTransform,
    rebuildEntity,
    removeEntity,
    rebuildChunk,
    rebuildAllEditable,
    getAllColliders,
    consumeDynamicCollidersDirty: () => {
      const dGarden = gardenHouseRef?.consumeCollidersDirty() ?? false;
      const dStore = cornerStoreRef?.consumeCollidersDirty() ?? false;
      const dMansion = mansionRef?.consumeCollidersDirty() ?? false;
      return dGarden || dStore || dMansion;
    },
    setLayerVisibility,
    getMinimapData: () => buildMinimapLiveData(layout.objects, layoutVersion),
  };
}
