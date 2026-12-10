export interface ColliderBox {
  id?: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  active?: boolean;
}

export interface FloorZone {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  y: number;
  minPlayerY?: number;
  maxPlayerY?: number;
  surface: 'grass' | 'road' | 'wood' | 'tatami' | 'tile' | 'dirt';
}

export interface StairZone {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  startZ: number;
  endZ: number;
  startY: number;
  endY: number;
}

export interface MapLandmark {
  id: string;
  name: string;
  subtitle: string;
  x: number;
  z: number;
  spawnX: number;
  spawnZ: number;
  spawnYaw: number;
  color: string;
  enterable?: boolean;
  category: 'home' | 'park' | 'school' | 'shop' | 'shrine' | 'nature' | 'lot';
}

export interface HouseRoom {
  id: string;
  name: string;
  floor: 1 | 2;
  // Local coordinates relative to NOBITA_HOUSE_ORIGIN
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  color: string;
}

export interface InteractiveItem {
  id: string;
  label: string;
  actionText: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  type: 'door' | 'drawer' | 'dorayaki' | 'doraemon' | 'anywhereDoor';
  floor?: 1 | 2 | 0;
  consumed?: boolean;
}

export interface HudSnapshot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  health: number;
  maxHealth: number;
  stamina: number;
  maxStamina: number;
  insideHouse: boolean;
  floor: 0 | 1 | 2;
  zoneName: string;
  nearbyPrompt: { id: string; label: string; actionText: string } | null;
  waypoint: { id: string; name: string; x: number; z: number } | null;
  dorayakiCount: number;
}

// World playable bounds
export const WORLD_HALF_SIZE = 95;

// Exact origin of Nobita's House in world coordinates (Southwest neighborhood, matching reference map)
export const NOBITA_HOUSE_ORIGIN = {
  x: -46,
  y: 0,
  z: 34,
};

// Player initial spawn: Sunny street sidewalk right outside Nobita's front gate, facing the house!
export const PLAYER_SPAWN = {
  x: NOBITA_HOUSE_ORIGIN.x - 1.0,
  y: 0,
  z: NOBITA_HOUSE_ORIGIN.z - 14.5, // Z = 19.5 (right along Central Street sidewalk)
  yaw: Math.PI, // Facing +Z (straight at Nobita's House front gate & terracotta roof!)
};

// Road definitions for both 3D world and radar minimap
export interface RoadSegment {
  x: number;
  z: number;
  width: number;
  length: number;
  orientation: 'EW' | 'NS';
}

export const WORLD_ROADS: RoadSegment[] = [
  // East-West streets
  { x: 0, z: -40, width: 8, length: 164, orientation: 'EW' }, // North Ave (Shopping -> Shrine -> School)
  { x: 0, z: 16, width: 8, length: 164, orientation: 'EW' },  // Central St (Nobita's House -> Park -> Forest)
  { x: 0, z: 58, width: 8, length: 164, orientation: 'EW' },  // South Blvd (Playground -> Parking Lot)
  // North-South streets
  { x: -30, z: 6, width: 8, length: 140, orientation: 'NS' }, // West St (Shopping -> Nobita's House)
  { x: 26, z: 6, width: 8, length: 140, orientation: 'NS' },  // East St (School -> Park -> Parking Lot)
];

// Landmarks matching the user's Doraemon neighborhood reference map
export const WORLD_LANDMARKS: MapLandmark[] = [
  {
    id: 'nobita-home',
    name: "Nobita's Home",
    subtitle: 'Enterable 2-Story House (1F & 2F)',
    x: NOBITA_HOUSE_ORIGIN.x,
    z: NOBITA_HOUSE_ORIGIN.z,
    spawnX: PLAYER_SPAWN.x,
    spawnZ: PLAYER_SPAWN.z,
    spawnYaw: Math.PI,
    color: '#ea580c',
    enterable: true,
    category: 'home',
  },
  {
    id: 'shopping-hall',
    name: 'Shopping Hall',
    subtitle: 'Market Street & Goda Goods',
    x: -50,
    z: -16,
    spawnX: -36,
    spawnZ: -16,
    spawnYaw: Math.PI / 2,
    color: '#2563eb',
    category: 'shop',
  },
  {
    id: 'festival-shrine',
    name: 'Festival Shrine',
    subtitle: 'Red Torii Gate & Lantern Steps',
    x: -2,
    z: -58,
    spawnX: -2,
    spawnZ: -44,
    spawnYaw: 0,
    color: '#dc2626',
    category: 'shrine',
  },
  {
    id: 'school',
    name: 'Elementary School',
    subtitle: 'Nobita & Friends School Campus',
    x: 48,
    z: -24,
    spawnX: 33,
    spawnZ: -18,
    spawnYaw: -Math.PI / 2,
    color: '#d97706',
    category: 'school',
  },
  {
    id: 'baseball-field',
    name: 'Baseball Field',
    subtitle: 'Vacant Lot (Akichi) & 3 Concrete Pipes',
    x: -8,
    z: -10,
    spawnX: -8,
    spawnZ: 8,
    spawnYaw: 0,
    color: '#16a34a',
    category: 'park',
  },
  {
    id: 'park',
    name: 'Central Park',
    subtitle: 'Slides, Swings & Shady Benches',
    x: 13,
    z: -4,
    spawnX: 13,
    spawnZ: 10,
    spawnYaw: 0,
    color: '#059669',
    category: 'park',
  },
  {
    id: 'forest',
    name: 'Back Mountain',
    subtitle: 'Urayama Forest Trail & Hilltop',
    x: 72,
    z: 6,
    spawnX: 54,
    spawnZ: 16,
    spawnYaw: -Math.PI / 2,
    color: '#15803d',
    category: 'nature',
  },
  {
    id: 'playground',
    name: 'South Playground',
    subtitle: 'Residential Block & Play Area',
    x: -4,
    z: 38,
    spawnX: -4,
    spawnZ: 22,
    spawnYaw: Math.PI,
    color: '#7c3aed',
    category: 'park',
  },
  {
    id: 'parking-lot',
    name: 'Parking Lot',
    subtitle: 'Neighborhood Lot & Barrier Gate',
    x: 44,
    z: 38,
    spawnX: 32,
    spawnZ: 38,
    spawnYaw: -Math.PI / 2,
    color: '#475569',
    category: 'lot',
  },
];

// Exact Canon Interior Rooms of Nobita's House (local coords relative to NOBITA_HOUSE_ORIGIN)
export const NOBITA_HOUSE_ROOMS: HouseRoom[] = [
  // 1F Rooms
  {
    id: 'genkan',
    name: 'Genkan (Entry)',
    floor: 1,
    minX: -2.2,
    maxX: 0.8,
    minZ: -5.8,
    maxZ: -2.8,
    color: '#cbd5e1',
  },
  {
    id: 'hallway',
    name: 'Main Hallway',
    floor: 1,
    minX: -2.2,
    maxX: 0.8,
    minZ: -2.8,
    maxZ: 5.8,
    color: '#d4a373',
  },
  {
    id: 'stairs-1f',
    name: 'Stairs to 2F',
    floor: 1,
    minX: 0.8,
    maxX: 2.4,
    minZ: -2.4,
    maxZ: 2.8,
    color: '#b08968',
  },
  {
    id: 'living-room',
    name: 'Living Room (Ima)',
    floor: 1,
    minX: -6.5,
    maxX: -2.2,
    minZ: -5.8,
    maxZ: 1.8,
    color: '#84a98c',
  },
  {
    id: 'kitchen',
    name: 'Kitchen & Dining',
    floor: 1,
    minX: -6.5,
    maxX: -2.2,
    minZ: 1.8,
    maxZ: 5.8,
    color: '#fef3c7',
  },
  {
    id: 'parents-room',
    name: "Parents' Washitsu",
    floor: 1,
    minX: 2.4,
    maxX: 6.5,
    minZ: 0.6,
    maxZ: 5.8,
    color: '#a3b18a',
  },
  {
    id: 'bath',
    name: 'Washroom & Ofuro',
    floor: 1,
    minX: 2.4,
    maxX: 6.5,
    minZ: -5.8,
    maxZ: 0.6,
    color: '#bae6fd',
  },

  // 2F Rooms
  {
    id: 'nobita-room',
    name: "Nobita's Bedroom",
    floor: 2,
    minX: -6.5,
    maxX: 0.5,
    minZ: -4.6,
    maxZ: 3.8,
    color: '#86efac',
  },
  {
    id: 'landing-2f',
    name: '2F Stair Landing',
    floor: 2,
    minX: 0.5,
    maxX: 2.6,
    minZ: -2.6,
    maxZ: 3.8,
    color: '#d4a373',
  },
  {
    id: 'balcony-2f',
    name: '2F Front Balcony',
    floor: 2,
    minX: -6.5,
    maxX: 0.5,
    minZ: -5.8,
    maxZ: -4.6,
    color: '#94a3b8',
  },
];

// Helper to check if a world position is inside Nobita's house structure
export function isInsideNobitaHouse(worldX: number, worldZ: number): boolean {
  const lx = worldX - NOBITA_HOUSE_ORIGIN.x;
  const lz = worldZ - NOBITA_HOUSE_ORIGIN.z;
  return lx >= -6.6 && lx <= 6.6 && lz >= -5.9 && lz <= 5.9;
}

export function getZoneName(worldX: number, worldY: number, worldZ: number): {
  zoneName: string;
  insideHouse: boolean;
  floor: 0 | 1 | 2;
} {
  const lx = worldX - NOBITA_HOUSE_ORIGIN.x;
  const lz = worldZ - NOBITA_HOUSE_ORIGIN.z;

  if (lx >= -6.6 && lx <= 6.6 && lz >= -5.9 && lz <= 5.9) {
    const floor: 1 | 2 = worldY >= 2.6 ? 2 : 1;
    const room = NOBITA_HOUSE_ROOMS.find(
      (r) => r.floor === floor && lx >= r.minX && lx <= r.maxX && lz >= r.minZ && lz <= r.maxZ,
    );
    return {
      zoneName: room ? `Nobita's House · ${room.name}` : `Nobita's House (${floor}F)`,
      insideHouse: true,
      floor,
    };
  }

  if (lx >= -10 && lx <= 10 && lz >= -12 && lz <= 11) {
    return { zoneName: "Nobita's Front Yard", insideHouse: false, floor: 0 };
  }

  let closest = WORLD_LANDMARKS[0];
  let bestDist = Infinity;
  for (const lm of WORLD_LANDMARKS) {
    const d = Math.hypot(worldX - lm.x, worldZ - lm.z);
    if (d < bestDist) {
      bestDist = d;
      closest = lm;
    }
  }
  if (bestDist < 28) {
    return { zoneName: closest.name, insideHouse: false, floor: 0 };
  }
  return { zoneName: 'Nobi Town Streets', insideHouse: false, floor: 0 };
}
