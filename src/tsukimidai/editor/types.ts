import { RoofType } from '../config';

export type LayerCategory = 'buildings' | 'walls' | 'trees' | 'props' | 'roads';

export type WallStyle = 'block' | 'stone' | 'wood' | 'hedge' | 'iron';

export interface WallOpening {
  id: string;
  type: 'gate' | 'door';
  /** Distance from start point A (0..length) to center of opening */
  offset: number;
  width: number;
}

export type TreeSubtype =
  | 'round'
  | 'cone'
  | 'pine'
  | 'cherry'
  | 'oak'
  | 'cedar'
  | 'cypress'
  | 'maple'
  | 'bamboo'
  | 'bush'
  | 'flower_pink'
  | 'flower_yellow'
  | 'flower_red';

export type PropSubtype =
  | 'vending_red'
  | 'vending_blue'
  | 'postbox'
  | 'mailbox'
  | 'garbage'
  | 'bicycle'
  | 'car_sedan'
  | 'car_kei'
  | 'sign'
  | 'lamp'
  | 'lantern'
  | 'pipes'
  | 'planks'
  | 'crate'
  | 'bench'
  | 'rock';

export type LandmarkSubtype =
  | 'emptyLot'
  | 'emptyLotPipes'
  | 'emptyLotPlanks'
  | 'kaminari'
  | 'nobita'
  | 'nobitaShed'
  | 'suneo'
  | 'suneoWing'
  | 'suneoGarage'
  | 'suneoPond'
  | 'shizuka'
  | 'shizukaFlowers'
  | 'shizukaNeighborDark'
  | 'gian'
  | 'dekisugi'
  | 'school'
  | 'urayamaShrine'
  | 'urayamaTorii'
  | 'urayamaSouthBridge'
  | 'urayamaEastBridge'
  | 'station'
  | 'baseball'
  | 'shop';

export interface HouseObjectParams {
  width: number;
  depth: number;
  floors: 1 | 2;
  roofType: RoofType;
  roofColor: string;
  wallColor: string;
  wallStyle?: 'plaster' | 'wood';
  trimColor?: string;
  hasBalcony?: boolean;
  hasFuton?: boolean;
  hasChimney?: boolean;
  hasVerandaRoof?: boolean;
  hasSkylight?: boolean;
  skipFrontWindowOnNegX?: boolean;
  seed: number;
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
}

export interface ShopObjectParams {
  shopIndex: number;
  shopName: string;
  width: number;
  depth: number;
  height: number;
  wallColor: string;
  roofColor: string;
  awningColor: string;
  hasVending?: 'red' | 'blue';
  hasBicycle?: boolean;
  hasCrate?: boolean;
}

export interface WallObjectParams {
  /** Endpoints in world XZ; x/z of MapObject is always the midpoint */
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  height: number;
  thickness: number;
  wallStyle: WallStyle;
  hasCap: boolean;
  wallColor?: string;
  openings: WallOpening[];
}

export interface TreeObjectParams {
  subtype: TreeSubtype;
  baseScale: number;
}

export interface PoleObjectParams {
  chainId: string;
  chainIndex: number;
  hasTransformer: boolean;
  hasLamp: boolean;
}

export interface PropObjectParams {
  subtype: PropSubtype;
  color?: string;
}

export interface RoadObjectParams {
  axis: 'x' | 'z';
  width: number;
  length: number;
  hasEdgeLines: boolean;
  curbNeg: boolean;
  curbPos: boolean;
}

export interface LandmarkObjectParams {
  subtype: LandmarkSubtype;
  shopParams?: ShopObjectParams;
}

export type MapObjectKind =
  | 'house'
  | 'landmark'
  | 'wall'
  | 'tree'
  | 'pole'
  | 'prop'
  | 'road';

export interface MapObject {
  id: string;
  name: string;
  category: LayerCategory;
  kind: MapObjectKind;
  x: number;
  y: number;
  z: number;
  rotY: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  mirrored: boolean;
  locked: boolean;
  house?: HouseObjectParams;
  landmark?: LandmarkObjectParams;
  wall?: WallObjectParams;
  tree?: TreeObjectParams;
  pole?: PoleObjectParams;
  prop?: PropObjectParams;
  road?: RoadObjectParams;
}

export interface WorldLayoutConfig {
  version: 1;
  objects: MapObject[];
}

export type LayerVisibility = Record<LayerCategory, boolean>;

export type GridSnapMode = 0 | 0.25 | 0.5 | 1;

export type EditorTool = 'select' | 'drawWall' | 'place';

export type EditorViewMode = 'free' | 'iso';

export interface DrawWallSettings {
  wallStyle: WallStyle;
  height: number;
  thickness: number;
  hasCap: boolean;
}

export interface PaletteItem {
  id: string;
  name: string;
  category: LayerCategory;
  group: 'Trees & Nature' | 'Street & Props' | 'Walls & Fences' | 'Houses & Hero' | 'Roads';
  color: string;
  keywords: string;
}

export interface SelectedObjectInfo {
  id: string;
  name: string;
  category: LayerCategory;
  kind: MapObjectKind;
  x: number;
  y: number;
  z: number;
  rotYDeg: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  mirrored: boolean;
  locked: boolean;
  wall?: {
    x1: number;
    z1: number;
    x2: number;
    z2: number;
    length: number;
    height: number;
    thickness: number;
    wallStyle: WallStyle;
    hasCap: boolean;
    openingsCount: number;
  };
  compoundWallHeight?: number;
}

export interface EditorSnapshot {
  active: boolean;
  tool: EditorTool;
  viewMode: EditorViewMode;
  selectedIds: string[];
  primarySelected: SelectedObjectInfo | null;
  pairDistance: number | null;
  gridSnap: GridSnapMode;
  snapToRoad: boolean;
  multiSelect: boolean;
  lockProportions: boolean;
  showColliders: boolean;
  layerVisibility: LayerVisibility;
  canUndo: boolean;
  canRedo: boolean;
  undoCount: number;
  redoCount: number;
  drawWallSettings: DrawWallSettings;
  drawWallPointsCount: number;
  activePaletteId: string | null;
  totalObjects: number;
  statusMessage: string | null;
}

export interface MinimapBuildingItem {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  color: string;
  kind: 'house' | 'landmark' | 'shop';
}

export interface MinimapWallItem {
  id: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  style: WallStyle;
}

export interface MinimapRoadItem {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
}

export interface MinimapLiveData {
  buildings: MinimapBuildingItem[];
  walls: MinimapWallItem[];
  roads: MinimapRoadItem[];
  version: number;
}
