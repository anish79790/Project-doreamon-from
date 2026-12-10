export type InteriorCategory =
  | 'stairs'
  | 'walls'
  | 'floors'
  | 'doors_windows'
  | 'furniture'
  | 'props';

export type InteriorFloor = '1F' | '2F' | 'All';

export type StairDirection = '+z' | '-z' | '+x' | '-x';

export interface InteriorTransform {
  x: number;
  y: number;
  z: number;
  rotY: number; // radians
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  visible: boolean;
}

export interface StairParams {
  x: number; // center X of stair footprint
  z: number; // center Z of stair footprint
  width: number; // width perpendicular to climb direction (0.7..2.8m)
  length: number; // horizontal run along climb direction (2.2..6.0m)
  steps: number; // number of steps (8..22)
  bottomY: number; // start height (default 0.25)
  topY: number; // top height (default 3.35)
  direction: StairDirection; // direction climbed from bottom to top
  visible: boolean;
}

export const DEFAULT_STAIR_PARAMS: StairParams = {
  x: 5.49,
  z: 5.55,
  width: 1.02,
  length: 3.7,
  steps: 15,
  bottomY: 0.25,
  topY: 3.35,
  direction: '+z',
  visible: true,
};

export type CustomInteriorSpawnKind =
  | 'wall_cream'
  | 'wall_mint'
  | 'wall_wood'
  | 'floor_tatami'
  | 'floor_wood'
  | 'floor_tile'
  | 'table_low'
  | 'table_dining'
  | 'chair_green'
  | 'sofa'
  | 'bookshelf'
  | 'cabinet_pink'
  | 'zabuton'
  | 'plant'
  | 'lamp'
  | 'sculpted_chabudai'
  | 'sculpted_sofa'
  | 'sculpted_sideboard'
  | 'sculpted_tv_cabinet'
  | 'sculpted_phone_stand'
  | 'sculpted_fridge'
  | 'sculpted_stove'
  | 'sculpted_kitchen_sink'
  | 'sculpted_bathtub'
  | 'sculpted_toilet'
  | 'sculpted_vanity'
  | 'sculpted_washer'
  | 'sculpted_laundry_basket'
  | 'sculpted_swivel_chair'
  | 'sculpted_trash_bin'
  | 'sculpted_pedal_bin'
  | 'sculpted_slippers'
  | 'sculpted_wall_clock'
  | 'sculpted_painting';

export interface CustomInteriorObject {
  id: string;
  name: string;
  kind: CustomInteriorSpawnKind;
  floor: InteriorFloor;
  category: InteriorCategory;
  transform: InteriorTransform;
}

export interface InteriorSavedLayout {
  version: 1;
  overrides: Record<string, InteriorTransform>;
  stairs: StairParams;
  customItems: CustomInteriorObject[];
}

export interface InteriorItemInfo {
  id: string;
  name: string;
  floor: InteriorFloor;
  category: InteriorCategory;
  isCustom: boolean;
  isStairs: boolean;
  transform: InteriorTransform;
  /** Approximate unscaled base size in meters (W, H, D) so user sees real meter dimensions */
  baseSize: { w: number; h: number; d: number };
}

export type InteriorGridSnap = 0 | 0.05 | 0.1 | 0.25 | 0.5;
export type InteriorCameraMode = 'orbit' | 'top';

export interface InteriorEditorSnapshot {
  active: boolean;
  selectedId: string | null;
  selectedItem: InteriorItemInfo | null;
  items: InteriorItemInfo[];
  stairs: StairParams;
  floorView: InteriorFloor;
  cameraMode: InteriorCameraMode;
  gridSnap: InteriorGridSnap;
  lockProportions: boolean;
  showColliders: boolean;
  canUndo: boolean;
  canRedo: boolean;
  statusMessage: string | null;
}

export interface InteriorPaletteItem {
  kind: CustomInteriorSpawnKind;
  name: string;
  category: InteriorCategory;
  color: string;
}

export const INTERIOR_PALETTE: InteriorPaletteItem[] = [
  { kind: 'wall_cream', name: 'Cream Wall', category: 'walls', color: '#ede3ce' },
  { kind: 'wall_mint', name: 'Mint Wall', category: 'walls', color: '#cfe0d2' },
  { kind: 'wall_wood', name: 'Wood Partition', category: 'walls', color: '#b58456' },
  { kind: 'floor_tatami', name: 'Tatami Slab', category: 'floors', color: '#a8b86a' },
  { kind: 'floor_wood', name: 'Wood Floor Slab', category: 'floors', color: '#c49664' },
  { kind: 'floor_tile', name: 'Tile Floor Slab', category: 'floors', color: '#9ac2d6' },
  { kind: 'table_low', name: 'Chabudai Table', category: 'furniture', color: '#d98476' },
  { kind: 'sculpted_chabudai', name: 'Chabudai + Zabuton Set', category: 'furniture', color: '#d48d72' },
  { kind: 'table_dining', name: 'Dining Table', category: 'furniture', color: '#dcb988' },
  { kind: 'chair_green', name: 'Green Chair', category: 'furniture', color: '#68ae64' },
  { kind: 'sculpted_swivel_chair', name: 'Swivel Desk Chair', category: 'furniture', color: '#5c9c64' },
  { kind: 'sofa', name: 'Plush Sofa', category: 'furniture', color: '#e7a896' },
  { kind: 'sculpted_sofa', name: 'Detailed Parlor Sofa', category: 'furniture', color: '#e39e8c' },
  { kind: 'sculpted_sideboard', name: 'Iconic Sideboard', category: 'furniture', color: '#b88856' },
  { kind: 'sculpted_tv_cabinet', name: 'TV & Slate Cabinet', category: 'furniture', color: '#6a8298' },
  { kind: 'sculpted_phone_stand', name: 'Hallway Phone Stand', category: 'furniture', color: '#a87d52' },
  { kind: 'sculpted_fridge', name: 'Retro Refrigerator', category: 'furniture', color: '#c8dce0' },
  { kind: 'sculpted_stove', name: 'Gas Stove Counter', category: 'furniture', color: '#cfd6dc' },
  { kind: 'sculpted_kitchen_sink', name: 'Kitchen Sink Counter', category: 'furniture', color: '#c6d0d6' },
  { kind: 'sculpted_bathtub', name: 'Ofuro Bathtub', category: 'furniture', color: '#9ad2e6' },
  { kind: 'sculpted_toilet', name: 'Porcelain Toilet', category: 'furniture', color: '#f2f4f0' },
  { kind: 'sculpted_vanity', name: 'Washroom Vanity Sink', category: 'furniture', color: '#dbe8ed' },
  { kind: 'sculpted_washer', name: 'Washing Machine', category: 'furniture', color: '#e2eaef' },
  { kind: 'bookshelf', name: 'Tall Bookshelf', category: 'furniture', color: '#cca472' },
  { kind: 'cabinet_pink', name: 'Pink Cabinet', category: 'furniture', color: '#dc8484' },
  { kind: 'sculpted_laundry_basket', name: 'Woven Laundry Basket', category: 'props', color: '#c8a878' },
  { kind: 'sculpted_trash_bin', name: 'Study Trash Bin', category: 'props', color: '#7ea8b4' },
  { kind: 'sculpted_pedal_bin', name: 'Kitchen Pedal Trash Bin', category: 'props', color: '#7c9f8b' },
  { kind: 'sculpted_slippers', name: 'House Slippers Pair', category: 'props', color: '#c88254' },
  { kind: 'sculpted_wall_clock', name: 'Square Wall Clock', category: 'props', color: '#d8b482' },
  { kind: 'sculpted_painting', name: 'Framed Wildflower Art', category: 'props', color: '#d9c69e' },
  { kind: 'zabuton', name: 'Zabuton Cushion', category: 'props', color: '#8ec4e6' },
  { kind: 'plant', name: 'Potted Plant', category: 'props', color: '#4b9652' },
  { kind: 'lamp', name: 'Ceiling Lamp', category: 'props', color: '#f2e4c4' },
];

export const INTERIOR_STORAGE_KEY = 'nobita_interior_layout_v3';

export function cloneTransform(t: InteriorTransform): InteriorTransform {
  return {
    x: t.x,
    y: t.y,
    z: t.z,
    rotY: t.rotY,
    scaleX: t.scaleX,
    scaleY: t.scaleY,
    scaleZ: t.scaleZ,
    visible: t.visible,
  };
}

export function cloneStairParams(s: StairParams): StairParams {
  return { ...s };
}

export function cloneInteriorLayout(l: InteriorSavedLayout): InteriorSavedLayout {
  const overrides: Record<string, InteriorTransform> = {};
  for (const [k, v] of Object.entries(l.overrides)) {
    overrides[k] = cloneTransform(v);
  }
  return {
    version: 1,
    overrides,
    stairs: cloneStairParams(l.stairs),
    customItems: l.customItems.map((c) => ({
      ...c,
      transform: cloneTransform(c.transform),
    })),
  };
}

export function createEmptyInteriorLayout(): InteriorSavedLayout {
  return {
    version: 1,
    overrides: {},
    stairs: cloneStairParams(DEFAULT_STAIR_PARAMS),
    customItems: [],
  };
}

export function loadSavedInteriorLayout(): InteriorSavedLayout {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return createEmptyInteriorLayout();
    }
    const raw = window.localStorage.getItem(INTERIOR_STORAGE_KEY);
    if (!raw) return createEmptyInteriorLayout();
    const parsed = JSON.parse(raw) as Partial<InteriorSavedLayout>;
    if (!parsed || typeof parsed !== 'object') return createEmptyInteriorLayout();
    const stairs: StairParams = {
      ...DEFAULT_STAIR_PARAMS,
      ...(parsed.stairs || {}),
    };
    const overrides: Record<string, InteriorTransform> = {};
    if (parsed.overrides && typeof parsed.overrides === 'object') {
      for (const [id, t] of Object.entries(parsed.overrides)) {
        if (t && typeof t.x === 'number' && typeof t.z === 'number') {
          overrides[id] = {
            x: Number(t.x) || 0,
            y: Number(t.y) || 0,
            z: Number(t.z) || 0,
            rotY: Number(t.rotY) || 0,
            scaleX: Math.max(0.15, Number(t.scaleX) || 1),
            scaleY: Math.max(0.15, Number(t.scaleY) || 1),
            scaleZ: Math.max(0.15, Number(t.scaleZ) || 1),
            visible: t.visible !== false,
          };
        }
      }
    }
    const customItems: CustomInteriorObject[] = Array.isArray(parsed.customItems)
      ? parsed.customItems
          .filter((c) => c && typeof c.id === 'string' && typeof c.kind === 'string' && c.transform)
          .map((c) => ({
            id: c.id,
            name: c.name || c.kind,
            kind: c.kind,
            floor: c.floor || '1F',
            category: c.category || 'furniture',
            transform: {
              x: Number(c.transform.x) || 2.5,
              y: Number(c.transform.y) || 0.25,
              z: Number(c.transform.z) || 4.0,
              rotY: Number(c.transform.rotY) || 0,
              scaleX: Math.max(0.15, Number(c.transform.scaleX) || 1),
              scaleY: Math.max(0.15, Number(c.transform.scaleY) || 1),
              scaleZ: Math.max(0.15, Number(c.transform.scaleZ) || 1),
              visible: c.transform.visible !== false,
            },
          }))
      : [];
    return {
      version: 1,
      overrides,
      stairs,
      customItems,
    };
  } catch {
    return createEmptyInteriorLayout();
  }
}

export function saveInteriorLayout(layout: InteriorSavedLayout): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(INTERIOR_STORAGE_KEY, JSON.stringify(layout));
    }
  } catch {
    // Ignore storage quota / sandbox restrictions
  }
}

export function clearSavedInteriorLayout(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(INTERIOR_STORAGE_KEY);
    }
  } catch {
    // Ignore
  }
}
