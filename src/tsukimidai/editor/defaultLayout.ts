import {
  LANDMARKS,
  PALETTE,
  POLE_CHAINS,
  ROAD_SEGMENTS,
  SHOP_AWNING_COLORS,
  createRng,
  generateGenericNeighborHouses,
} from '../config';
import { getUrayamaHeight } from '../landmarks/schoolAndUrayama';
import { isUrayamaTreeSpotClear } from '../landmarks/urayamaHill';
import {
  MapObject,
  PaletteItem,
  TreeSubtype,
  WallStyle,
  WorldLayoutConfig,
} from './types';

export const LAYOUT_STORAGE_KEY = 'tsukimidai_world_layout_v2';

export const PALETTE_CATALOG: PaletteItem[] = [
  // Trees & Nature
  { id: 'tree_round', name: 'Round Tree', category: 'trees', group: 'Trees & Nature', color: PALETTE.treeGreenA, keywords: 'tree round canopy foliage nature' },
  { id: 'tree_oak', name: 'Broadleaf Oak Tree', category: 'trees', group: 'Trees & Nature', color: '#6eb05d', keywords: 'tree oak broadleaf canopy green hill' },
  { id: 'tree_maple', name: 'Sunlit Maple Tree', category: 'trees', group: 'Trees & Nature', color: '#9bd167', keywords: 'tree maple light green sunlit hill' },
  { id: 'tree_cedar', name: 'Japanese Cedar (Sugi)', category: 'trees', group: 'Trees & Nature', color: '#5d9d54', keywords: 'tree cedar sugi tall mountain evergreen' },
  { id: 'tree_cypress', name: 'Hillside Cypress', category: 'trees', group: 'Trees & Nature', color: '#589452', keywords: 'tree cypress slender conifer hill' },
  { id: 'tree_bamboo', name: 'Bamboo Clump', category: 'trees', group: 'Trees & Nature', color: '#82c462', keywords: 'tree bamboo stalks grove japan nature' },
  { id: 'tree_cone', name: 'Cone Tree', category: 'trees', group: 'Trees & Nature', color: '#5a9852', keywords: 'tree cone cypress nature' },
  { id: 'tree_pine', name: 'Pine Tree', category: 'trees', group: 'Trees & Nature', color: PALETTE.treeGreenDeep, keywords: 'tree pine cedar evergreen nature' },
  { id: 'tree_cherry', name: 'Cherry Blossom Tree', category: 'trees', group: 'Trees & Nature', color: PALETTE.cherryPink, keywords: 'tree cherry sakura pink blossom' },
  { id: 'bush', name: 'Garden Bush', category: 'trees', group: 'Trees & Nature', color: '#569e49', keywords: 'bush shrub hedge plant' },
  { id: 'flower_pink', name: 'Pink Flowers', category: 'trees', group: 'Trees & Nature', color: '#f285a8', keywords: 'flower rose pink garden' },
  { id: 'flower_yellow', name: 'Yellow Flowers', category: 'trees', group: 'Trees & Nature', color: '#f5d04c', keywords: 'flower tulip yellow garden' },
  { id: 'flower_red', name: 'Red Flowers', category: 'trees', group: 'Trees & Nature', color: '#e45555', keywords: 'flower red tulip garden' },

  // Street & Props
  { id: 'pole', name: 'Utility Pole', category: 'props', group: 'Street & Props', color: '#b4b2ac', keywords: 'utility pole electric power wire' },
  { id: 'vending_red', name: 'Red Vending Machine', category: 'props', group: 'Street & Props', color: '#d9453c', keywords: 'vending machine drinks red' },
  { id: 'vending_blue', name: 'Blue Vending Machine', category: 'props', group: 'Street & Props', color: '#427ec4', keywords: 'vending machine drinks blue' },
  { id: 'postbox', name: 'Red Postbox', category: 'props', group: 'Street & Props', color: '#d93b32', keywords: 'postbox mail letter box japan' },
  { id: 'mailbox', name: 'House Mailbox', category: 'props', group: 'Street & Props', color: '#cf4638', keywords: 'mailbox post letter' },
  { id: 'bicycle', name: 'Bicycle', category: 'props', group: 'Street & Props', color: '#5587c4', keywords: 'bicycle bike mamachari cycle' },
  { id: 'car_sedan', name: 'Sedan Car', category: 'props', group: 'Street & Props', color: '#8fb2cf', keywords: 'car sedan vehicle auto' },
  { id: 'car_kei', name: 'Kei Car', category: 'props', group: 'Street & Props', color: '#e6d08a', keywords: 'car kei compact vehicle' },
  { id: 'sign', name: 'Bus Stop Sign', category: 'props', group: 'Street & Props', color: '#6a99c4', keywords: 'sign bus stop street' },
  { id: 'lamp', name: 'Street Lamp', category: 'props', group: 'Street & Props', color: '#fff3c4', keywords: 'lamp light street lantern' },
  { id: 'lantern', name: 'Stone Lantern', category: 'props', group: 'Street & Props', color: '#b5b2a8', keywords: 'stone lantern toro shrine garden' },
  { id: 'garbage', name: 'Garbage Station', category: 'props', group: 'Street & Props', color: '#4789c7', keywords: 'garbage trash net bags' },
  { id: 'pipes', name: 'Concrete Pipes (3x)', category: 'props', group: 'Street & Props', color: '#cfc8bc', keywords: 'concrete pipes akichi empty lot doraemon' },
  { id: 'planks', name: 'Wooden Planks', category: 'props', group: 'Street & Props', color: '#be9360', keywords: 'wooden planks lumber stack' },
  { id: 'crate', name: 'Produce Crate', category: 'props', group: 'Street & Props', color: '#b3844e', keywords: 'crate box produce shop store' },
  { id: 'bench', name: 'Park Bench', category: 'props', group: 'Street & Props', color: '#a87a4c', keywords: 'bench seat park wood' },
  { id: 'rock', name: 'Garden Rock', category: 'props', group: 'Street & Props', color: '#9e9b94', keywords: 'rock boulder stone garden' },

  // Walls & Fences (activates Draw Wall tool with chosen preset)
  { id: 'wall_block', name: 'Concrete Block Wall', category: 'walls', group: 'Walls & Fences', color: PALETTE.blockWall, keywords: 'wall concrete block boundary fence' },
  { id: 'wall_stone', name: 'Stone Wall', category: 'walls', group: 'Walls & Fences', color: '#9c968d', keywords: 'wall stone masonry boundary' },
  { id: 'wall_wood', name: 'Wooden Fence', category: 'walls', group: 'Walls & Fences', color: PALETTE.woodMid, keywords: 'wall wood wooden fence slats' },
  { id: 'wall_hedge', name: 'Trimmed Hedge', category: 'walls', group: 'Walls & Fences', color: PALETTE.treeGreenA, keywords: 'wall hedge bush green boundary' },
  { id: 'wall_iron', name: 'Iron Fence', category: 'walls', group: 'Walls & Fences', color: '#39414a', keywords: 'wall iron metal fence gate' },

  // Houses & Hero Buildings
  { id: 'house_gable_2f', name: 'Gable House (2F)', category: 'buildings', group: 'Houses & Hero', color: '#7e95b0', keywords: 'house gable 2f suburban residential' },
  { id: 'house_hip_2f', name: 'Hip Roof House (2F)', category: 'buildings', group: 'Houses & Hero', color: '#bf836b', keywords: 'house hip 2f suburban' },
  { id: 'house_irimoya_2f', name: 'Traditional Wood House', category: 'buildings', group: 'Houses & Hero', color: '#6b6f75', keywords: 'house irimoya traditional wood' },
  { id: 'house_flat_2f', name: 'Modern Flat House', category: 'buildings', group: 'Houses & Hero', color: '#5c6c82', keywords: 'house modern flat roof' },
  { id: 'house_1f', name: '1-Story Bungalow', category: 'buildings', group: 'Houses & Hero', color: '#83ab90', keywords: 'house 1f bungalow small' },
  { id: 'hero_nobita', name: "Nobita's House", category: 'buildings', group: 'Houses & Hero', color: PALETTE.nobitaRoof, keywords: 'nobita hero landmark house red roof' },
  { id: 'hero_kaminari', name: "Kaminari's House", category: 'buildings', group: 'Houses & Hero', color: PALETTE.kaminariRoof, keywords: 'kaminari hero landmark traditional' },
  { id: 'hero_shizuka', name: "Shizuka's House", category: 'buildings', group: 'Houses & Hero', color: PALETTE.shizukaRoof, keywords: 'shizuka hero landmark house' },
  { id: 'hero_suneo', name: "Suneo's Mansion", category: 'buildings', group: 'Houses & Hero', color: PALETTE.suneoRoof, keywords: 'suneo hero mansion' },
  { id: 'hero_gian', name: "Gian's Goda Store", category: 'buildings', group: 'Houses & Hero', color: PALETTE.gianRoof, keywords: 'gian goda store shop hero' },
  { id: 'hero_dekisugi', name: "Dekisugi's House", category: 'buildings', group: 'Houses & Hero', color: PALETTE.dekisugiRoof, keywords: 'dekisugi hero modern house' },
  { id: 'hero_shed', name: 'Garden Shed', category: 'buildings', group: 'Houses & Hero', color: PALETTE.nobitaRoof, keywords: 'shed storage garden small' },
  { id: 'hero_shop', name: 'Neighborhood Shop', category: 'buildings', group: 'Houses & Hero', color: '#d4793a', keywords: 'shop store awning commercial' },
  { id: 'hero_shrine', name: 'Hillside Shrine', category: 'buildings', group: 'Houses & Hero', color: PALETTE.shrineRoof, keywords: 'shrine temple urayama' },
  { id: 'hero_torii', name: 'Red Torii Gate', category: 'buildings', group: 'Houses & Hero', color: PALETTE.toriiRed, keywords: 'torii red gate shrine' },

  // Roads
  { id: 'road_x', name: 'Road Segment (East-West)', category: 'roads', group: 'Roads', color: PALETTE.asphalt, keywords: 'road street asphalt lane horizontal' },
  { id: 'road_z', name: 'Road Segment (North-South)', category: 'roads', group: 'Roads', color: PALETTE.asphalt, keywords: 'road street asphalt lane vertical' },
];

function makeBase(
  id: string,
  name: string,
  category: MapObject['category'],
  kind: MapObject['kind'],
  x: number,
  y: number,
  z: number,
  rotY = 0
): MapObject {
  return {
    id,
    name,
    category,
    kind,
    x,
    y,
    z,
    rotY,
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
    mirrored: false,
    locked: false,
  };
}

/**
 * Generates the exact 1:1 default Tsukimidai WorldLayoutConfig matching the
 * existing world builders pixel-for-pixel.
 */
export function createDefaultWorldLayout(): WorldLayoutConfig {
  const objects: MapObject[] = [];

  // ---------------------------------------------------------------------------
  // 1. ROADS
  // ---------------------------------------------------------------------------
  for (const seg of ROAD_SEGMENTS) {
    const obj = makeBase(`road_${seg.id}`, `Road (${seg.id})`, 'roads', 'road', seg.x, 0, seg.z, 0);
    obj.road = {
      axis: seg.axis,
      width: seg.width,
      length: seg.length,
      hasEdgeLines: !!seg.hasEdgeLines,
      curbNeg: !!seg.curbNeg,
      curbPos: !!seg.curbPos,
    };
    objects.push(obj);
  }

  // ---------------------------------------------------------------------------
  // 2. LANDMARK #1 (EMPTY LOT) & #2 (KAMINARI-SAN'S HOUSE) + WALLS
  // ---------------------------------------------------------------------------
  const lot = LANDMARKS.emptyLot;
  const hw = lot.innerW * 0.5;
  const hd = lot.innerD * 0.5;

  const emptyLotObj = makeBase('landmark_empty_lot', 'Empty Lot (Akichi)', 'buildings', 'landmark', lot.x, 0, lot.z, 0);
  emptyLotObj.landmark = { subtype: 'emptyLot' };
  objects.push(emptyLotObj);

  const pipesObj = makeBase('prop_empty_pipes', 'Empty Lot Pipes', 'props', 'landmark', -3.8, 0, -3.2, 0);
  pipesObj.landmark = { subtype: 'emptyLotPipes' };
  objects.push(pipesObj);

  const planksObj = makeBase('prop_empty_planks', 'Empty Lot Planks', 'props', 'landmark', -5.8, 0, 2.8, 0);
  planksObj.landmark = { subtype: 'emptyLotPlanks' };
  objects.push(planksObj);

  // Empty Lot's 2 walls (-X and -Z)
  const addDefaultWall = (
    id: string,
    name: string,
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    height: number,
    wallStyle: WallStyle
  ) => {
    const w = makeBase(id, name, 'walls', 'wall', (x1 + x2) * 0.5, 0, (z1 + z2) * 0.5, 0);
    w.wall = {
      x1,
      z1,
      x2,
      z2,
      height,
      thickness: 0.22,
      wallStyle,
      hasCap: wallStyle === 'block' || wallStyle === 'stone',
      openings: [],
    };
    objects.push(w);
  };

  addDefaultWall('wall_emptylot_west', 'Empty Lot West Wall', -hw, -hd, -hw, hd, lot.wallHeight, 'block');
  addDefaultWall('wall_emptylot_north', 'Empty Lot North Wall', -hw, -hd, hw, -hd, lot.wallHeight, 'block');

  // Kaminari-san's House + yard pad + 5 wooden walls
  const kam = LANDMARKS.kaminari;
  const kamObj = makeBase('landmark_kaminari', "Kaminari-san's House", 'buildings', 'landmark', kam.x, 0, kam.z, 0);
  kamObj.landmark = { subtype: 'kaminari' };
  objects.push(kamObj);

  const kxMin = hw + 0.2;
  const kxMax = kam.x + kam.compoundW * 0.5;
  addDefaultWall('wall_kaminari_west', "Kaminari's West Fence", kxMin, -hd, kxMin, hd, 1.1, 'wood');
  addDefaultWall('wall_kaminari_north', "Kaminari's North Fence", kxMin, -hd, kxMax, -hd, 1.1, 'wood');
  addDefaultWall('wall_kaminari_east', "Kaminari's East Fence", kxMax, -hd, kxMax, hd, 1.1, 'wood');
  addDefaultWall('wall_kaminari_south_l', "Kaminari's South Fence L", kxMin, hd, kam.x - 1.3, hd, 1.1, 'wood');
  addDefaultWall('wall_kaminari_south_r', "Kaminari's South Fence R", kam.x + 1.3, hd, kxMax, hd, 1.1, 'wood');

  // ---------------------------------------------------------------------------
  // 3. NAMED HOUSES (#3 NOBITA, #4 SUNEO, #5 SHIZUKA + DARK NEIGHBOR, #6 GIAN, #7 DEKISUGI)
  // ---------------------------------------------------------------------------
  const nob = LANDMARKS.nobita;
  const nobObj = makeBase('landmark_nobita', "Nobita's House", 'buildings', 'landmark', nob.x - 1.1, 0, nob.z - 0.6, 0);
  nobObj.landmark = { subtype: 'nobita' };
  objects.push(nobObj);

  const nobShed = makeBase('landmark_nobita_shed', "Nobita's Garden Shed", 'buildings', 'landmark', nob.x + 9.2, 0, nob.z + 4.8, 0);
  nobShed.landmark = { subtype: 'nobitaShed' };
  objects.push(nobShed);

  const sun = LANDMARKS.suneo;
  const sunObj = makeBase('landmark_suneo', "Suneo's Mansion", 'buildings', 'landmark', sun.x + 0.5, 0, sun.z - 2.8, 0);
  sunObj.landmark = { subtype: 'suneo' };
  objects.push(sunObj);

  const sunGar = makeBase('landmark_suneo_garage', "Suneo's Garage & Car", 'buildings', 'landmark', sun.x - 9.4, 0, sun.z + 3.4, 0);
  sunGar.landmark = { subtype: 'suneoGarage' };
  objects.push(sunGar);

  const sunPond = makeBase('landmark_suneo_pond', "Suneo's Koi Pond", 'props', 'landmark', sun.x + 2.8, 0, sun.z + 6.8, 0);
  sunPond.landmark = { subtype: 'suneoPond' };
  objects.push(sunPond);

  const shi = LANDMARKS.shizuka;
  const shiObj = makeBase('landmark_shizuka', "Shizuka's House", 'buildings', 'landmark', shi.x, 0, shi.z, 0);
  shiObj.landmark = { subtype: 'shizuka' };
  objects.push(shiObj);

  const sDark = LANDMARKS.shizukaNeighborDark;
  const sDarkObj = makeBase('landmark_shizuka_neighbor', 'Dark Wood Neighbor House', 'buildings', 'landmark', sDark.x, 0, sDark.z, 0);
  sDarkObj.landmark = { subtype: 'shizukaNeighborDark' };
  objects.push(sDarkObj);

  const gian = LANDMARKS.gian;
  const gianObj = makeBase('landmark_gian', "Gian's House & Goda Store", 'buildings', 'landmark', gian.x, 0, gian.z, 0);
  gianObj.landmark = { subtype: 'gian' };
  objects.push(gianObj);

  const dek = LANDMARKS.dekisugi;
  const dekObj = makeBase('landmark_dekisugi', "Dekisugi's House", 'buildings', 'landmark', dek.x, 0, dek.z, 0);
  dekObj.landmark = { subtype: 'dekisugi' };
  objects.push(dekObj);

  // ---------------------------------------------------------------------------
  // 4. SCHOOL, URAYAMA SHRINE / TORII / BRIDGES, STATION, BASEBALL, SHOPPING STREET
  // ---------------------------------------------------------------------------
  const sch = LANDMARKS.school;
  const schoolObj = makeBase('landmark_school', "Nobita's School", 'buildings', 'landmark', sch.x, 0, sch.z, 0);
  schoolObj.landmark = { subtype: 'school' };
  objects.push(schoolObj);

  const u = LANDMARKS.urayama;
  const sy = getUrayamaHeight(u.shrinePos.x, u.shrinePos.z);
  const shrineObj = makeBase('landmark_urayama_shrine', 'Urayama Shrine', 'buildings', 'landmark', u.shrinePos.x, sy, u.shrinePos.z, 0.08);
  shrineObj.landmark = { subtype: 'urayamaShrine' };
  objects.push(shrineObj);

  const toriiX = u.shrinePos.x - 1.1;
  const toriiZ = u.shrinePos.z + 3.3;
  const toriiY = getUrayamaHeight(toriiX, toriiZ);
  const toriiObj = makeBase('landmark_urayama_torii', 'Urayama Red Torii Gate', 'buildings', 'landmark', toriiX, toriiY, toriiZ, 0.35);
  toriiObj.landmark = { subtype: 'urayamaTorii' };
  objects.push(toriiObj);

  const sBridgeObj = makeBase('landmark_urayama_south_bridge', 'Urayama South Bridge', 'roads', 'landmark', u.southBridge.x, 0, u.southBridge.z, u.southBridge.rotY);
  sBridgeObj.landmark = { subtype: 'urayamaSouthBridge' };
  objects.push(sBridgeObj);

  const eBridgeObj = makeBase('landmark_urayama_east_bridge', 'Urayama East Bridge', 'roads', 'landmark', u.eastBridge.x, 0, u.eastBridge.z, u.eastBridge.rotY);
  eBridgeObj.landmark = { subtype: 'urayamaEastBridge' };
  objects.push(eBridgeObj);

  const rail = LANDMARKS.railway;
  const stationObj = makeBase('landmark_station', 'Tsukimidai Station', 'buildings', 'landmark', rail.stationX, 0, rail.stationZ, 0);
  stationObj.landmark = { subtype: 'station' };
  objects.push(stationObj);

  const riv = LANDMARKS.river;
  const baseballObj = makeBase('landmark_baseball', 'Riverbank Baseball Ground', 'buildings', 'landmark', riv.baseballCenter.x, 0, riv.baseballCenter.z, 0);
  baseballObj.landmark = { subtype: 'baseball' };
  objects.push(baseballObj);

  // Shopping street: 16 individual editable shops!
  const shopNames = [
    '八百屋 VEGETABLES',
    'パン屋 BAKERY',
    '本屋 BOOKS',
    '肉屋 BUTCHER',
    '花屋 FLOWERS',
    '魚屋 FISH',
    '文房具 STATIONERY',
    '菓子屋 SWEETS',
    '薬局 PHARMACY',
    '電気店 APPLIANCES',
    '喫茶 CAFE',
    'クリーニング LAUNDRY',
    '時計店 WATCHES',
    '米屋 RICE',
    '豆腐屋 TOFU',
    '寿司屋 SUSHI',
  ];
  const shopRoofColors = ['#7e95b0', '#cc7e67', '#739e89', '#a38b71', '#93a0ab', '#bf836b', '#898ba9'];
  const shopWallColors = ['#f3ebdc', '#f1f3f2', '#ebe0cc', '#f4ecde', '#ece6dc'];
  let curShopX = -8.0;
  for (let i = 0; i < shopNames.length; i++) {
    const sw = 5.4 + (i % 3) * 0.55;
    const sd = 6.2 + (i % 2) * 0.45;
    const sh = 6.2 + (i % 2) * 0.55;
    const sx = curShopX + sw * 0.5;
    const sz = 42.2;
    const shopObj = makeBase(`shop_${i}`, `Shop: ${shopNames[i]}`, 'buildings', 'landmark', sx, 0, sz, 0);
    shopObj.landmark = {
      subtype: 'shop',
      shopParams: {
        shopIndex: i,
        shopName: shopNames[i],
        width: sw,
        depth: sd,
        height: sh,
        wallColor: shopWallColors[i % shopWallColors.length],
        roofColor: shopRoofColors[i % shopRoofColors.length],
        awningColor: SHOP_AWNING_COLORS[i % SHOP_AWNING_COLORS.length],
        hasVending: i % 4 === 1 ? (i % 8 === 1 ? 'red' : 'blue') : undefined,
        hasBicycle: i % 3 === 0,
        hasCrate: i % 2 === 0,
      },
    };
    objects.push(shopObj);
    curShopX += sw + 0.16;
  }

  // ---------------------------------------------------------------------------
  // 5. DENSE GENERIC NEIGHBOR HOUSES + THEIR YARD VEGETATION (exact RNG match!)
  // ---------------------------------------------------------------------------
  const neighborSpecs = generateGenericNeighborHouses();
  const yardRng = createRng(54321);
  let treeCounter = 0;

  const pushVeg = (
    subtype: TreeSubtype,
    x: number,
    y: number,
    z: number,
    baseScale: number,
    rotY = 0,
    labelPrefix?: string
  ) => {
    const id = `veg_${treeCounter++}`;
    const labelMap: Record<TreeSubtype, string> = {
      round: 'Round Tree',
      oak: 'Broadleaf Oak Tree',
      maple: 'Sunlit Maple Tree',
      cedar: 'Japanese Cedar',
      cypress: 'Hillside Cypress',
      bamboo: 'Bamboo Clump',
      cone: 'Cone Tree',
      pine: 'Pine Tree',
      cherry: 'Cherry Tree',
      bush: 'Bush',
      flower_pink: 'Pink Flowers',
      flower_yellow: 'Yellow Flowers',
      flower_red: 'Red Flowers',
    };
    const obj = makeBase(id, labelPrefix || labelMap[subtype], 'trees', 'tree', x, y, z, rotY);
    obj.tree = { subtype, baseScale };
    objects.push(obj);
  };

  for (let i = 0; i < neighborSpecs.length; i++) {
    const spec = neighborSpecs[i];
    const yardGround = yardRng() > 0.3 ? 'grass' : 'dirt';
    const houseObj = makeBase(
      `house_${i}`,
      `Neighbor House #${i + 1}`,
      'buildings',
      'house',
      spec.x,
      0,
      spec.z,
      spec.rotationY
    );
    houseObj.house = {
      width: spec.width,
      depth: spec.depth,
      floors: spec.floors,
      roofType: spec.roofType,
      roofColor: spec.roofColor,
      wallColor: spec.wallColor,
      hasBalcony: spec.hasBalcony,
      hasFuton: spec.hasFuton,
      hasChimney: spec.hasChimney,
      seed: spec.seed,
      compound: {
        w: Math.abs(Math.sin(spec.rotationY)) > 0.7 ? spec.compoundD : spec.compoundW,
        d: Math.abs(Math.sin(spec.rotationY)) > 0.7 ? spec.compoundW : spec.compoundD,
        wallHeight: 1.05,
        gateSide: 'pz',
        gateWidth: 2.2,
        style: spec.hasHedge ? 'hedge' : 'block',
        yardGround,
      },
    };
    objects.push(houseObj);

    if (yardRng() > 0.52) {
      pushVeg(
        'bush',
        spec.x + (yardRng() - 0.5) * (spec.compoundW * 0.72),
        0,
        spec.z + (yardRng() - 0.5) * (spec.compoundD * 0.72),
        0.65 + yardRng() * 0.35
      );
    }
    if (yardRng() > 0.82) {
      const tx = spec.x + (yardRng() > 0.5 ? 1 : -1) * (spec.compoundW * 0.38);
      const tz = spec.z + (yardRng() > 0.5 ? 1 : -1) * (spec.compoundD * 0.38);
      const sc = 0.78 + yardRng() * 0.25;
      const vt: TreeSubtype = yardRng() > 0.85 ? 'cherry' : 'round';
      const ry = yardRng() * Math.PI * 2;
      pushVeg(vt, tx, 0, tz, sc, ry);
    }
  }

  // ---------------------------------------------------------------------------
  // 6. LANDMARK & URAYAMA & RIVERBANK VEGETATION (exact match!)
  // ---------------------------------------------------------------------------
  // Empty lot & Kaminari
  pushVeg('round', -5.6, 0, -5.4, 2.0, 0.4, 'Empty Lot Big Tree');
  pushVeg('bush', -6.6, 0, 0.4, 1.0);
  pushVeg('bush', 5.4, 0, -5.8, 1.15);
  pushVeg('pine', kam.x + 4.1, 0, -5.6, 1.2, 0.8, "Kaminari's Pine Tree");
  pushVeg('bush', kam.x - 3.6, 0, 5.4, 0.9);
  pushVeg('bush', kam.x + 3.8, 0, 5.4, 0.85);

  // Nobita's yard
  pushVeg('round', nob.x + 5.8, 0, nob.z - 4.4, 1.25, 0.9, "Nobita's Garden Tree");
  pushVeg('bush', nob.x - 5.8, 0, nob.z + 5.2, 0.9);
  pushVeg('bush', nob.x + 1.8, 0, nob.z + 5.5, 0.95);
  pushVeg('bush', nob.x + 6.6, 0, nob.z - 0.6, 0.85);

  // Suneo's estate (framed cleanly along rear/outer compound corners)
  pushVeg('pine', sun.x + 6.0, 0, sun.z - 8.0, 1.25, 0.4, "Suneo's Pine Tree");
  pushVeg('round', sun.x + 10.6, 0, sun.z + 8.6, 1.15, 1.1);
  pushVeg('bush', sun.x - 10.4, 0, sun.z - 5.8, 0.95);
  pushVeg('bush', sun.x - 10.2, 0, sun.z + 8.3, 0.85);

  // Shizuka's Garden House plants & side-garden flowers are built cleanly inside GardenHouseExteriorSystem (REF-S1);
  // front cherry tree and front roses removed per Task 5B.

  // Dekisugi's yard
  pushVeg('round', dek.x + 7.6, 0, dek.z - 5.8, 1.15, 1.4);
  pushVeg('bush', dek.x - 7.4, 0, dek.z - 6.0, 0.9);

  // School perimeter trees
  pushVeg('cherry', sch.x - 19.2, 0, sch.z - 10.8, 1.25, 0.3, 'School Cherry Tree');
  pushVeg('round', sch.x + 19.4, 0, sch.z - 10.5, 1.3, 1.1);
  pushVeg('round', sch.x - 18.8, 0, sch.z + 11.2, 1.15, 2.0);

  // Widened Urayama Mountain: ~205 editable multi-variant anime trees harmonized with city greens
  // (every single tree is selectable, movable, scalable & replaceable in the World Edit Menu!)
  const hillRng = createRng(202612);
  const placedHillTrees: Array<{ x: number; z: number }> = [];
  const tryPlaceHillTree = (
    wx: number,
    wz: number,
    subtype: TreeSubtype,
    scale: number,
    minGap = 2.22
  ): boolean => {
    if (!isUrayamaTreeSpotClear(wx, wz, 3.55)) return false;
    for (let k = 0; k < placedHillTrees.length; k++) {
      const p = placedHillTrees[k];
      const dx = p.x - wx;
      const dz = p.z - wz;
      if (dx * dx + dz * dz < minGap * minGap) return false;
    }
    const wy = getUrayamaHeight(wx, wz);
    if (wy < 0.35) return false;
    placedHillTrees.push({ x: wx, z: wz });
    pushVeg(
      subtype,
      Math.round(wx * 100) / 100,
      Math.round((wy - 0.32) * 100) / 100,
      Math.round(wz * 100) / 100,
      Math.round(scale * 100) / 100,
      Math.round(hillRng() * Math.PI * 2 * 100) / 100
    );
    return true;
  };

  // Dedicated East-Southeast sunlit Bamboo Grove on Urayama's flank (20 editable bamboo clumps)
  let bambooPlaced = 0;
  for (let tries = 0; tries < 1200 && bambooPlaced < 20; tries++) {
    const rad = Math.sqrt(hillRng()) * 12.0;
    const ang = hillRng() * Math.PI * 2;
    const wx = u.x + 19.5 + Math.cos(ang) * rad;
    const wz = u.z + 9.5 + Math.sin(ang) * rad;
    if (tryPlaceHillTree(wx, wz, 'bamboo', 0.92 + hillRng() * 0.32, 1.95)) {
      bambooPlaced++;
    }
  }

  // Varied mixed-species sunlit anime hillside forest (oak, maple, round, cedar, pine, cypress, plus sakura accents)
  let hillTreeCount = 0;
  for (let tries = 0; tries < 12000 && hillTreeCount < 180; tries++) {
    const r = 8.8 + Math.sqrt(hillRng()) * (u.hillRadius - 10.2);
    const ang = hillRng() * Math.PI * 2;
    const wx = u.x + Math.cos(ang) * r;
    const wz = u.z + Math.sin(ang) * r;
    const alt01 = Math.min(1, getUrayamaHeight(wx, wz) / u.hillHeight);
    const pick = hillRng();
    let subtype: TreeSubtype;
    if (pick < 0.24) subtype = 'oak';
    else if (pick < 0.42 + alt01 * 0.08) subtype = 'maple';
    else if (pick < 0.58) subtype = 'round';
    else if (pick < 0.74) subtype = 'cedar';
    else if (pick < 0.86) subtype = 'pine';
    else if (pick < 0.95) subtype = 'cypress';
    else subtype = 'cherry';

    const scale =
      subtype === 'cedar' || subtype === 'cypress'
        ? 0.92 + hillRng() * 0.38
        : subtype === 'oak' || subtype === 'round'
          ? 0.88 + hillRng() * 0.34
          : 0.85 + hillRng() * 0.32;
    if (tryPlaceHillTree(wx, wz, subtype, scale, 2.22)) {
      hillTreeCount++;
    }
  }

  // Riverbank & baseball outfield trees (exact RNG 8888 match!)
  const bankRng = createRng(8888);
  for (let i = 0; i < 18; i++) {
    const tx = -54 + i * 8.5 + (bankRng() - 0.5) * 3;
    if (Math.abs(tx - LANDMARKS.river.bridgeX) < 6 || Math.abs(tx + 43) < 6) continue;
    pushVeg('bush', tx, 0, 48.9, 0.75 + bankRng() * 0.35);
  }
  for (let i = 0; i < 14; i++) {
    const tx = -18 + i * 8.5;
    const tz = 104 + (bankRng() - 0.5) * 5;
    pushVeg(i % 4 === 0 ? 'cherry' : 'round', tx, 0, tz, 1.15 + bankRng() * 0.45, bankRng() * 6.28);
  }

  // ---------------------------------------------------------------------------
  // 7. UTILITY POLES (exact POLE_CHAINS)
  // ---------------------------------------------------------------------------
  let poleIdx = 0;
  for (let chainIdx = 0; chainIdx < POLE_CHAINS.length; chainIdx++) {
    const chain = POLE_CHAINS[chainIdx];
    const chainId = `chain_${chainIdx}`;
    for (let i = 0; i < chain.points.length; i++) {
      const [px, pz] = chain.points[i];
      const next = chain.points[Math.min(i + 1, chain.points.length - 1)];
      const prev = chain.points[Math.max(i - 1, 0)];
      const dx = next[0] - prev[0];
      const dz = next[1] - prev[1];
      const dirAngle = Math.atan2(dx, dz);

      const poleObj = makeBase(
        `pole_${chainId}_${i}`,
        `Utility Pole #${poleIdx + 1}`,
        'props',
        'pole',
        px,
        0,
        pz,
        dirAngle
      );
      poleObj.pole = {
        chainId,
        chainIndex: i,
        hasTransformer: poleIdx % 2 === 0,
        hasLamp: poleIdx % 2 === 1,
      };
      objects.push(poleObj);
      poleIdx++;
    }
  }

  // ---------------------------------------------------------------------------
  // 8. STREET PROPS (exact match to buildStreetProps)
  // ---------------------------------------------------------------------------
  let propIdx = 0;
  const pushProp = (
    name: string,
    subtype: NonNullable<MapObject['prop']>['subtype'],
    x: number,
    z: number,
    rotY = 0,
    color?: string
  ) => {
    const p = makeBase(`prop_${propIdx++}`, name, 'props', 'prop', x, 0, z, rotY);
    p.prop = { subtype, color };
    objects.push(p);
  };

  pushProp('Blue Vending Machine', 'vending_blue', -7.8, -7.6, Math.PI);
  pushProp('Red Vending Machine', 'vending_red', 19.2, 13.4, Math.PI / 2);
  pushProp('Blue Vending Machine', 'vending_blue', 47.0, 31.6, 0);
  pushProp('Red Vending Machine', 'vending_red', -28.6, -15.6, Math.PI / 2);

  pushProp('Red Postbox', 'postbox', 19.2, -7.6, Math.PI);
  pushProp('Red Postbox', 'postbox', -28.6, -18.2, Math.PI / 2);
  pushProp('Red Postbox', 'postbox', 41.2, 31.6, 0);

  pushProp('Garbage Station', 'garbage', -13.2, 7.6, 0);
  pushProp('Garbage Station', 'garbage', 47.0, -7.6, Math.PI);
  pushProp('Garbage Station', 'garbage', -28.6, 7.6, Math.PI / 2);

  pushProp('Bicycle', 'bicycle', 19.2, 31.6, 0.2, '#73a0c9');
  pushProp('Bicycle', 'bicycle', 35.5, 31.6, -0.4, '#d9827b');
  pushProp('Bicycle', 'bicycle', 50.4, 38.6, 1.5, '#7cb384');
  pushProp('Bicycle', 'bicycle', -28.6, -24.5, 1.4, '#dbb06b');
  pushProp('Bicycle', 'bicycle', -28.6, -23.0, 1.6, '#7e95b0');

  pushProp('Bus Stop Sign', 'sign', -28.6, -21.0, 0);

  pushProp('Kei Car (White)', 'car_kei', -22.5, -14.6, Math.PI / 2, '#f0f3f5');
  pushProp('Kei Car (Yellow)', 'car_kei', 69.5, -14.6, Math.PI / 2, '#e6d08a');
  pushProp('Sedan Car (Blue)', 'car_sedan', -48.0, 18.0, 0, '#8fb2cf');
  pushProp('Kei Car (Coral)', 'car_kei', 72.5, 22.0, 0, '#d98f84');

  return { version: 1, objects };
}

export function cloneLayout(layout: WorldLayoutConfig): WorldLayoutConfig {
  return JSON.parse(JSON.stringify(layout)) as WorldLayoutConfig;
}

export function createObjectFromPalette(
  paletteId: string,
  x: number,
  y: number,
  z: number,
  uniqueId: string
): MapObject | null {
  const rx = Math.round(x * 100) / 100;
  const ry = Math.round(y * 100) / 100;
  const rz = Math.round(z * 100) / 100;

  // Trees & nature
  const treeMap: Record<string, { subtype: TreeSubtype; name: string; scale: number }> = {
    tree_round: { subtype: 'round', name: 'Round Tree', scale: 1.1 },
    tree_oak: { subtype: 'oak', name: 'Broadleaf Oak Tree', scale: 1.1 },
    tree_maple: { subtype: 'maple', name: 'Sunlit Maple Tree', scale: 1.05 },
    tree_cedar: { subtype: 'cedar', name: 'Japanese Cedar', scale: 1.15 },
    tree_cypress: { subtype: 'cypress', name: 'Hillside Cypress', scale: 1.1 },
    tree_bamboo: { subtype: 'bamboo', name: 'Bamboo Clump', scale: 1.05 },
    tree_cone: { subtype: 'cone', name: 'Cone Tree', scale: 1.15 },
    tree_pine: { subtype: 'pine', name: 'Pine Tree', scale: 1.15 },
    tree_cherry: { subtype: 'cherry', name: 'Cherry Blossom Tree', scale: 1.2 },
    bush: { subtype: 'bush', name: 'Garden Bush', scale: 0.95 },
    flower_pink: { subtype: 'flower_pink', name: 'Pink Flowers', scale: 1.15 },
    flower_yellow: { subtype: 'flower_yellow', name: 'Yellow Flowers', scale: 1.15 },
    flower_red: { subtype: 'flower_red', name: 'Red Flowers', scale: 1.15 },
  };
  if (treeMap[paletteId]) {
    const t = treeMap[paletteId];
    const obj = makeBase(uniqueId, t.name, 'trees', 'tree', rx, ry, rz, 0);
    obj.tree = { subtype: t.subtype, baseScale: t.scale };
    return obj;
  }

  // Utility pole
  if (paletteId === 'pole') {
    const obj = makeBase(uniqueId, 'Utility Pole', 'props', 'pole', rx, ry, rz, 0);
    obj.pole = { chainId: 'custom', chainIndex: 0, hasTransformer: false, hasLamp: true };
    return obj;
  }

  // Street props
  const propMap: Record<string, { subtype: NonNullable<MapObject['prop']>['subtype']; name: string; color?: string }> = {
    vending_red: { subtype: 'vending_red', name: 'Red Vending Machine' },
    vending_blue: { subtype: 'vending_blue', name: 'Blue Vending Machine' },
    postbox: { subtype: 'postbox', name: 'Red Postbox' },
    mailbox: { subtype: 'mailbox', name: 'House Mailbox' },
    garbage: { subtype: 'garbage', name: 'Garbage Station' },
    bicycle: { subtype: 'bicycle', name: 'Bicycle', color: '#5587c4' },
    car_sedan: { subtype: 'car_sedan', name: 'Sedan Car', color: '#8fb2cf' },
    car_kei: { subtype: 'car_kei', name: 'Kei Car', color: '#e6d08a' },
    sign: { subtype: 'sign', name: 'Bus Stop Sign' },
    lamp: { subtype: 'lamp', name: 'Street Lamp' },
    lantern: { subtype: 'lantern', name: 'Stone Lantern' },
    pipes: { subtype: 'pipes', name: 'Concrete Pipes (3x)' },
    planks: { subtype: 'planks', name: 'Wooden Planks' },
    crate: { subtype: 'crate', name: 'Produce Crate' },
    bench: { subtype: 'bench', name: 'Park Bench' },
    rock: { subtype: 'rock', name: 'Garden Rock' },
  };
  if (propMap[paletteId]) {
    const p = propMap[paletteId];
    const obj = makeBase(uniqueId, p.name, 'props', 'prop', rx, ry, rz, 0);
    obj.prop = { subtype: p.subtype, color: p.color };
    return obj;
  }

  // Wall segments (when placed directly instead of polyline Draw Wall)
  if (paletteId.startsWith('wall_')) {
    const styleMap: Record<string, { wallStyle: WallStyle; name: string; height: number; thickness: number; hasCap: boolean }> = {
      wall_block: { wallStyle: 'block', name: 'Concrete Block Wall', height: 1.4, thickness: 0.28, hasCap: true },
      wall_stone: { wallStyle: 'stone', name: 'Stone Wall', height: 1.4, thickness: 0.36, hasCap: true },
      wall_wood: { wallStyle: 'wood', name: 'Wooden Fence', height: 1.35, thickness: 0.16, hasCap: false },
      wall_hedge: { wallStyle: 'hedge', name: 'Trimmed Hedge', height: 1.3, thickness: 0.55, hasCap: false },
      wall_iron: { wallStyle: 'iron', name: 'Iron Fence', height: 1.35, thickness: 0.14, hasCap: false },
    };
    const w = styleMap[paletteId] ?? styleMap.wall_block;
    const obj = makeBase(uniqueId, w.name, 'walls', 'wall', rx, ry, rz, 0);
    obj.wall = {
      x1: rx - 3.0,
      z1: rz,
      x2: rx + 3.0,
      z2: rz,
      height: w.height,
      thickness: w.thickness,
      wallStyle: w.wallStyle,
      hasCap: w.hasCap,
      openings: [],
    };
    return obj;
  }

  // Generic house archetypes
  if (paletteId.startsWith('house_')) {
    const seed = Math.floor(Math.abs(rx * 31 + rz * 17)) + 101;
    const base = makeBase(uniqueId, 'Custom House', 'buildings', 'house', rx, ry, rz, 0);
    if (paletteId === 'house_gable_2f') {
      base.name = 'Gable House (2F)';
      base.house = {
        width: 8.6,
        depth: 7.2,
        floors: 2,
        roofType: 'gable',
        roofColor: '#7e95b0',
        wallColor: PALETTE.plasterLight,
        hasBalcony: true,
        seed,
        compound: { w: 11.4, d: 9.8, wallHeight: 1.05, gateSide: 'pz', gateWidth: 2.3, style: 'block', yardGround: 'grass' },
      };
    } else if (paletteId === 'house_hip_2f') {
      base.name = 'Hip Roof House (2F)';
      base.house = {
        width: 9.0,
        depth: 7.6,
        floors: 2,
        roofType: 'hip',
        roofColor: '#bf836b',
        wallColor: PALETTE.plasterLight,
        hasBalcony: true,
        seed,
        compound: { w: 12.0, d: 10.2, wallHeight: 1.05, gateSide: 'pz', gateWidth: 2.3, style: 'block', yardGround: 'grass' },
      };
    } else if (paletteId === 'house_irimoya_2f') {
      base.name = 'Traditional Wood House';
      base.house = {
        width: 9.2,
        depth: 7.4,
        floors: 2,
        roofType: 'irimoya',
        roofColor: '#6b6f75',
        wallColor: '#7c5e46',
        wallStyle: 'wood',
        hasBalcony: false,
        seed,
        compound: { w: 12.2, d: 10.0, wallHeight: 1.05, gateSide: 'pz', gateWidth: 2.3, style: 'wood', yardGround: 'dirt' },
      };
    } else if (paletteId === 'house_flat_2f') {
      base.name = 'Modern Flat House';
      base.house = {
        width: 8.8,
        depth: 7.4,
        floors: 2,
        roofType: 'flat',
        roofColor: '#5c6c82',
        wallColor: PALETTE.plasterWhite,
        hasBalcony: true,
        hasSkylight: true,
        seed,
        compound: { w: 11.6, d: 9.8, wallHeight: 1.0, gateSide: 'pz', gateWidth: 2.4, style: 'hedge', yardGround: 'grass' },
      };
    } else {
      base.name = '1-Story Bungalow';
      base.house = {
        width: 7.8,
        depth: 6.4,
        floors: 1,
        roofType: 'gable',
        roofColor: '#83ab90',
        wallColor: PALETTE.plasterWarm,
        hasBalcony: false,
        seed,
        compound: { w: 10.6, d: 8.8, wallHeight: 1.0, gateSide: 'pz', gateWidth: 2.2, style: 'wood', yardGround: 'grass' },
      };
    }
    return base;
  }

  // Hero buildings
  const heroMap: Record<string, { subtype: NonNullable<MapObject['landmark']>['subtype']; name: string }> = {
    hero_nobita: { subtype: 'nobita', name: "Nobita's House" },
    hero_kaminari: { subtype: 'kaminari', name: "Kaminari's House" },
    hero_shizuka: { subtype: 'shizuka', name: "Shizuka's House" },
    hero_suneo: { subtype: 'suneo', name: "Suneo's Mansion" },
    hero_gian: { subtype: 'gian', name: "Gian's Goda Store" },
    hero_dekisugi: { subtype: 'dekisugi', name: "Dekisugi's House" },
    hero_shed: { subtype: 'nobitaShed', name: 'Garden Shed' },
    hero_shrine: { subtype: 'urayamaShrine', name: 'Hillside Shrine' },
    hero_torii: { subtype: 'urayamaTorii', name: 'Red Torii Gate' },
  };
  if (heroMap[paletteId]) {
    const h = heroMap[paletteId];
    const obj = makeBase(uniqueId, h.name, 'buildings', 'landmark', rx, ry, rz, 0);
    obj.landmark = { subtype: h.subtype };
    return obj;
  }

  if (paletteId === 'hero_shop') {
    const obj = makeBase(uniqueId, 'Neighborhood Shop', 'buildings', 'landmark', rx, ry, rz, 0);
    obj.landmark = {
      subtype: 'shop',
      shopParams: {
        shopIndex: 99,
        shopName: '商店 SHOP',
        width: 5.8,
        depth: 6.4,
        height: 6.4,
        wallColor: '#f3ebdc',
        roofColor: '#7e95b0',
        awningColor: '#d4793a',
        hasVending: 'red',
        hasCrate: true,
      },
    };
    return obj;
  }

  // Road segments
  if (paletteId === 'road_x' || paletteId === 'road_z') {
    const axis = paletteId === 'road_x' ? 'x' : 'z';
    const obj = makeBase(uniqueId, axis === 'x' ? 'Road (East-West)' : 'Road (North-South)', 'roads', 'road', rx, 0, rz, 0);
    obj.road = {
      axis,
      width: 4.5,
      length: 16,
      hasEdgeLines: true,
      curbNeg: true,
      curbPos: true,
    };
    return obj;
  }

  return null;
}

export function validateAndParseLayoutJson(raw: string): WorldLayoutConfig | null {
  try {
    const parsed = JSON.parse(raw) as Partial<WorldLayoutConfig>;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.objects)) {
      return null;
    }
    const validCategories = new Set(['buildings', 'walls', 'trees', 'props', 'roads']);
    const validKinds = new Set(['house', 'landmark', 'wall', 'tree', 'pole', 'prop', 'road']);
    const cleaned: MapObject[] = [];
    const seenIds = new Set<string>();

    for (const item of parsed.objects) {
      if (!item || typeof item !== 'object') continue;
      if (typeof item.id !== 'string' || !item.id.trim()) continue;
      if (!validCategories.has(item.category) || !validKinds.has(item.kind)) continue;
      if (typeof item.x !== 'number' || !Number.isFinite(item.x)) continue;
      if (typeof item.z !== 'number' || !Number.isFinite(item.z)) continue;
      let id = item.id;
      while (seenIds.has(id)) {
        id = `${id}_dup`;
      }
      seenIds.add(id);
      cleaned.push({
        ...item,
        id,
        name: typeof item.name === 'string' ? item.name : id,
        y: typeof item.y === 'number' && Number.isFinite(item.y) ? item.y : 0,
        rotY: typeof item.rotY === 'number' && Number.isFinite(item.rotY) ? item.rotY : 0,
        scaleX: typeof item.scaleX === 'number' && item.scaleX > 0.05 ? item.scaleX : 1,
        scaleY: typeof item.scaleY === 'number' && item.scaleY > 0.05 ? item.scaleY : 1,
        scaleZ: typeof item.scaleZ === 'number' && item.scaleZ > 0.05 ? item.scaleZ : 1,
        mirrored: Boolean(item.mirrored),
        locked: Boolean(item.locked),
      });
    }

    return { version: 1, objects: cleaned };
  } catch {
    return null;
  }
}

export function loadSavedLayout(): WorldLayoutConfig | null {
  try {
    const raw = localStorage.getItem(LAYOUT_STORAGE_KEY);
    if (!raw) return null;
    return validateAndParseLayoutJson(raw);
  } catch {
    return null;
  }
}

export function saveLayoutToStorage(layout: WorldLayoutConfig): void {
  try {
    localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(layout));
  } catch {
    // Ignore storage quota / private mode errors
  }
}
