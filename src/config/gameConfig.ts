export type QualityTier = 'low' | 'medium' | 'high';
export type DifficultyLevel = 'easy' | 'normal' | 'hard';
export type TimeOfDayPhase = 'day' | 'dusk' | 'night';
export type SurfaceTag = 'wood' | 'tatami' | 'tile' | 'concrete' | 'grass' | 'stairs';
export type GameLoopState =
  | 'MainMenu'
  | 'Hub'
  | 'Day'
  | 'Dusk'
  | 'Night'
  | 'Caught'
  | 'DaySummary'
  | 'Paused';
export type TorchMode = 'toggle' | 'hold';
export type TutorialKey = 'move' | 'sprint' | 'crouch' | 'interact' | 'torch' | 'switch';

export type CreatureArchetypeId =
  | 'generic'
  | 'hostess'
  | 'crooner'
  | 'collector'
  | 'perfectionist'
  | 'finale_boss';

export interface CreatureArchetypeConfig {
  id: CreatureArchetypeId;
  behaviorId: 'generic' | 'tidy' | 'sing' | 'display' | 'learn' | 'conduct';
  houseId: string;
  hearingMultiplier: number;
  sightMultiplier: number;
  visionConeDeg: number;
  visionRangeM: number;
  /** Multiplier applied to visionRangeM when the player's flashlight/torch is turned ON */
  torchRangeMultiplier: number;
  walkSpeed: number;
  searchSpeed: number;
  chaseSpeed: number;
  searchTimeMultiplier: number;
  alertWakeThreshold: number;
  /** Crooner aura parameters */
  singEffectRangeM?: number;
  singStaminaDrainMult?: number;
  /** Perfectionist learning parameters */
  memorySpotsCount?: number;
  emptySpotBonusSearchSec?: number;
  /** Hostess tidy parameters */
  messPriorityMultiplier?: number;
}

export interface DifficultyPresetConfig {
  label: string;
  hearingMultiplier: number;
  walkSpeedMultiplier: number;
  chaseSpeedMultiplier: number;
  visionRangeMultiplier: number;
  searchTimeSec: number;
  hidingCheckChance: number;
  alertFillMultiplier: number;
  alertDrainRate: number;
  duskPenaltySecOnWake: number;
  creaturesPerHouse: readonly [number, number, number, number, number, number];
}

export interface QualityTierConfig {
  maxPointLights: number;
  postProcessing: boolean;
  windowDust: boolean;
  indoorReverb: boolean;
  shadows: boolean;
  flashlightShadows: boolean;
  maxPixelRatio: number;
}

export interface WallSwitchConfig<F extends 'BASEMENT' | '1F' | '2F' = 'BASEMENT' | '1F' | '2F'> {
  id: string;
  roomId: string;
  wallId: string;
  lampId: string;
  label: string;
  floor: F;
  position: { x: number; y: number; z: number };
  normal: { x: number; y: number; z: number };
}

export interface HousePartSpotConfig {
  id: string;
  labelKey:
    | 'deskPart'
    | 'oshiirePart'
    | 'sideboardPart'
    | 'pianoBenchPart'
    | 'vanityPart'
    | 'washroomPart'
    | 'safePart'
    | 'registerPart'
    | 'highShelfPart'
    | 'freezerPart'
    | 'toyChestPart'
    | 'atticPart'
    | 'lanternPart'
    | 'sedanPart'
    | 'securityPart'
    | 'galleryPart'
    | 'displayCasePart'
    | 'dumbwaiterPart'
    | 'vaultPart';
  drawerId: string;
  roomId: string;
}

export interface HouseConfig {
  id: string;
  nameKey: 'house1' | 'house2' | 'house3' | 'house4' | 'house5' | 'house6';
  doorPos: { x: number; y: number; z: number };
  partCount: number;
  partSpots: HousePartSpotConfig[];
  unlocked: boolean;
}

export const INDOOR_PLAYER_SCALE = 0.88;

/**
 * Flush wall-mounted light switches for every room/hall/stair/wet-room in Nobita's House.
 * Positioned strictly 0.01 m off the wall surface, 1.2 m above the floor, ~0.15 m from each door frame.
 */
export const NOBITA_WALL_SWITCH_CONFIGS: readonly WallSwitchConfig<'1F' | '2F'>[] = [
  {
    id: 'sw_genkan',
    roomId: 'genkan',
    wallId: 'genkan_east_wall',
    lampId: 'lamp_genkan',
    label: 'Genkan Light Switch',
    floor: '1F',
    position: { x: 7.21, y: 1.2, z: 0.45 },
    normal: { x: -1, y: 0, z: 0 },
  },
  {
    id: 'sw_parlor',
    roomId: 'parlor',
    wallId: 'parlor_east_partition',
    lampId: 'lamp_seating',
    label: 'Parlor Light Switch',
    floor: '1F',
    position: { x: 4.82, y: 1.45, z: 2.15 },
    normal: { x: -1, y: 0, z: 0 },
  },
  {
    id: 'sw_hall',
    roomId: 'hall_1f',
    wallId: 'hall_east_wall',
    lampId: 'lamp_hall',
    label: '1F Hall Light Switch',
    floor: '1F',
    position: { x: 7.21, y: 1.45, z: 2.25 },
    normal: { x: -1, y: 0, z: 0 },
  },
  {
    id: 'sw_stairs_bottom',
    roomId: 'stairs_bottom',
    wallId: 'stairs_west_partition',
    lampId: 'lamp_hall',
    label: 'Stairs Bottom Light Switch',
    floor: '1F',
    position: { x: 4.98, y: 1.45, z: 3.55 },
    normal: { x: 1, y: 0, z: 0 },
  },
  {
    id: 'sw_living',
    roomId: 'living',
    wallId: 'living_south_partition',
    lampId: 'lamp_living',
    label: 'Tatami Living Light Switch',
    floor: '1F',
    position: { x: 3.12, y: 1.45, z: 3.68 },
    normal: { x: 0, y: 0, z: 1 },
  },
  {
    id: 'sw_living_north',
    roomId: 'living',
    wallId: 'living_north_partition',
    lampId: 'lamp_living',
    label: 'Living-Kitchen Light Switch',
    floor: '1F',
    position: { x: 3.72, y: 1.45, z: 7.52 },
    normal: { x: 0, y: 0, z: -1 },
  },
  {
    id: 'sw_kitchen',
    roomId: 'kitchen',
    wallId: 'kitchen_south_partition',
    lampId: 'lamp_kitchen',
    label: 'Kitchen Light Switch',
    floor: '1F',
    position: { x: 5.92, y: 1.45, z: 7.68 },
    normal: { x: 0, y: 0, z: 1 },
  },
  {
    id: 'sw_kitchen_back',
    roomId: 'kitchen',
    wallId: 'kitchen_east_wall',
    lampId: 'lamp_kitchen',
    label: 'Kitchen Back Door Switch',
    floor: '1F',
    position: { x: 7.91, y: 1.45, z: 9.22 },
    normal: { x: -1, y: 0, z: 0 },
  },
  {
    id: 'sw_toilet',
    roomId: 'toilet',
    wallId: 'toilet_south_wall',
    lampId: 'lamp_toilet',
    label: 'Toilet Light Switch',
    floor: '1F',
    position: { x: 7.58, y: 1.45, z: 3.04 },
    normal: { x: 0, y: 0, z: 1 },
  },
  {
    id: 'sw_bath',
    roomId: 'bathroom',
    wallId: 'bathroom_west_wall',
    lampId: 'lamp_wing',
    label: 'Bathroom Light Switch',
    floor: '1F',
    position: { x: 7.38, y: 1.45, z: 5.82 },
    normal: { x: 1, y: 0, z: 0 },
  },
  {
    id: 'sw_wash',
    roomId: 'washroom',
    wallId: 'washroom_north_wall',
    lampId: 'lamp_wash',
    label: 'Washroom Light Switch',
    floor: '1F',
    position: { x: 7.58, y: 1.45, z: 7.51 },
    normal: { x: 0, y: 0, z: -1 },
  },
  {
    id: 'sw_stairs_top',
    roomId: 'stairs_top',
    wallId: 'landing_2f_back_wall',
    lampId: 'lamp_landing',
    label: 'Stairs Top Light Switch',
    floor: '2F',
    position: { x: 6.1, y: 4.55, z: 8.71 },
    normal: { x: 0, y: 0, z: -1 },
  },
  {
    id: 'sw_nobita',
    roomId: 'nobitaRoom',
    wallId: 'nobita_east_partition',
    lampId: 'lamp_nobita',
    label: 'Upstairs Study Light Switch',
    floor: '2F',
    position: { x: 4.82, y: 4.55, z: 7.38 },
    normal: { x: -1, y: 0, z: 0 },
  },
];

/**
 * Flush wall-mounted light switches for The Garden House (house2_garden).
 * Positioned strictly 0.01 m off each wall face, 1.2 m above the floor.
 */
export const HOUSE2_WALL_SWITCH_CONFIGS: readonly WallSwitchConfig<'1F' | '2F'>[] = [
  {
    id: 'h2_sw_genkan',
    roomId: 'genkan',
    wallId: 'h2_hall_east_wall',
    lampId: 'h2_lamp_genkan',
    label: 'Genkan Light Switch',
    floor: '1F',
    position: { x: 6.01, y: 1.2, z: 0.95 },
    normal: { x: -1, y: 0, z: 0 },
  },
  {
    id: 'h2_sw_hall',
    roomId: 'hall_1f',
    wallId: 'h2_hall_east_wall',
    lampId: 'h2_lamp_hall',
    label: '1F Hall Light Switch',
    floor: '1F',
    position: { x: 6.01, y: 1.45, z: 2.95 },
    normal: { x: -1, y: 0, z: 0 },
  },
  {
    id: 'h2_sw_music',
    roomId: 'musicRoom',
    wallId: 'h2_hall_music_wall',
    lampId: 'h2_lamp_music',
    label: 'Living Room Light Switch',
    floor: '1F',
    position: { x: 6.15, y: 1.45, z: 3.1 },
    normal: { x: 1, y: 0, z: 0 },
  },
  {
    id: 'h2_sw_tea',
    roomId: 'teaRoom',
    wallId: 'h2_tatami_east_wall',
    lampId: 'h2_lamp_tea',
    label: 'Tatami Room Light Switch',
    floor: '1F',
    position: { x: 3.73, y: 1.45, z: 2.05 },
    normal: { x: -1, y: 0, z: 0 },
  },
  {
    id: 'h2_sw_kitchen',
    roomId: 'diningKitchen',
    wallId: 'h2_hall_kitchen_wall',
    lampId: 'h2_lamp_kitchen',
    label: 'Kitchen Light Switch',
    floor: '1F',
    position: { x: 6.15, y: 1.45, z: 5.55 },
    normal: { x: 1, y: 0, z: 0 },
  },
  {
    id: 'h2_sw_annex',
    roomId: 'backCorridor',
    wallId: 'h2_tatami_east_wall',
    lampId: 'h2_lamp_annex',
    label: 'Stair Hall Switch',
    floor: '1F',
    position: { x: 3.87, y: 1.45, z: 4.85 },
    normal: { x: 1, y: 0, z: 0 },
  },
  {
    id: 'h2_sw_toilet',
    roomId: 'toilet',
    wallId: 'h2_toilet_south_wall',
    lampId: 'h2_lamp_toilet',
    label: 'Toilet Light Switch',
    floor: '1F',
    position: { x: 3.52, y: 1.45, z: 5.87 },
    normal: { x: 0, y: 0, z: 1 },
  },
  {
    id: 'h2_sw_wash',
    roomId: 'washroom',
    wallId: 'h2_wash_east_wall',
    lampId: 'h2_lamp_wash',
    label: 'Washroom Light Switch',
    floor: '1F',
    position: { x: 4.91, y: 1.45, z: 7.75 },
    normal: { x: -1, y: 0, z: 0 },
  },
  {
    id: 'h2_sw_bath',
    roomId: 'bathroom',
    wallId: 'h2_bath_east_wall',
    lampId: 'h2_lamp_bath',
    label: 'Bathroom Light Switch',
    floor: '1F',
    position: { x: 2.31, y: 1.45, z: 7.12 },
    normal: { x: -1, y: 0, z: 0 },
  },
  {
    id: 'h2_sw_landing',
    roomId: 'landing2F',
    wallId: 'h2_2f_parents_west',
    lampId: 'h2_lamp_landing',
    label: '2F Landing Light Switch',
    floor: '2F',
    position: { x: 6.01, y: 4.55, z: 7.55 },
    normal: { x: -1, y: 0, z: 0 },
  },
  {
    id: 'h2_sw_girl',
    roomId: 'girlBedroom',
    wallId: 'h2_2f_shizuka_north',
    lampId: 'h2_lamp_girl',
    label: "Shizuka's Room Light Switch",
    floor: '2F',
    position: { x: 3.45, y: 4.55, z: 4.53 },
    normal: { x: 0, y: 0, z: -1 },
  },
  {
    id: 'h2_sw_parents',
    roomId: 'parentsBedroom',
    wallId: 'h2_2f_parents_west',
    lampId: 'h2_lamp_parents',
    label: "Parents' Room Light Switch",
    floor: '2F',
    position: { x: 6.15, y: 4.55, z: 7.75 },
    normal: { x: 1, y: 0, z: 0 },
  },
  {
    id: 'h2_sw_study',
    roomId: 'lockedStudy',
    wallId: 'h2_2f_study_east',
    lampId: 'h2_lamp_study',
    label: 'Study Light Switch',
    floor: '2F',
    position: { x: 3.73, y: 4.55, z: 6.15 },
    normal: { x: -1, y: 0, z: 0 },
  },
];

/**
 * Flush wall-mounted light switches for The Corner Store (house3_store).
 * Positioned strictly 0.01 m off each wall face, 1.2 m above the floor.
 */
export const HOUSE3_WALL_SWITCH_CONFIGS: readonly WallSwitchConfig<'1F' | '2F'>[] = [
  {
    id: 'h3_sw_shop',
    roomId: 'shopFloor',
    wallId: 'h3_west_outer',
    lampId: 'h3_lamp_shop',
    label: 'Shop Floor Light Switch',
    floor: '1F',
    position: { x: 0.13, y: 1.45, z: 0.9 },
    normal: { x: 1, y: 0, z: 0 },
  },
  {
    id: 'h3_sw_storeroom',
    roomId: 'storeroom',
    wallId: 'h3_east_outer',
    lampId: 'h3_lamp_storeroom',
    label: 'Stock Bay Light Switch',
    floor: '1F',
    position: { x: 11.07, y: 1.45, z: 1.05 },
    normal: { x: -1, y: 0, z: 0 },
  },
  {
    id: 'h3_sw_kitchen',
    roomId: 'storeKitchen',
    wallId: 'h3_north_outer',
    lampId: 'h3_lamp_kitchen',
    label: 'Kitchen Light Switch',
    floor: '1F',
    position: { x: 6.3, y: 1.45, z: 10.27 },
    normal: { x: 0, y: 0, z: -1 },
  },
  {
    id: 'h3_sw_tatami',
    roomId: 'storeTatami',
    wallId: 'h3_west_outer',
    lampId: 'h3_lamp_tatami',
    label: 'Tatami Living Light Switch',
    floor: '1F',
    position: { x: 0.13, y: 1.45, z: 4.15 },
    normal: { x: 1, y: 0, z: 0 },
  },
  {
    id: 'h3_sw_genkan',
    roomId: 'sideGenkan',
    wallId: 'h3_east_outer',
    lampId: 'h3_lamp_genkan',
    label: 'Family Hall Light Switch',
    floor: '1F',
    position: { x: 11.07, y: 1.45, z: 6.05 },
    normal: { x: -1, y: 0, z: 0 },
  },
  {
    id: 'h3_sw_bath',
    roomId: 'storeBath',
    wallId: 'h3_wet_south_wall',
    lampId: 'h3_lamp_bath',
    label: 'Bath & Toilet Light Switch',
    floor: '1F',
    position: { x: 3.15, y: 1.45, z: 7.27 },
    normal: { x: 0, y: 0, z: 1 },
  },
  {
    id: 'h3_sw_landing',
    roomId: 'storeLanding2F',
    wallId: 'h3_2f_hall_north',
    lampId: 'h3_lamp_landing',
    label: '2F Hall Light Switch',
    floor: '2F',
    position: { x: 2.15, y: 4.55, z: 5.68 },
    normal: { x: 0, y: 0, z: -1 },
  },
  {
    id: 'h3_sw_gian',
    roomId: 'gianRoom',
    wallId: 'h3_2f_west_outer',
    lampId: 'h3_lamp_gian',
    label: "Gian's Room Light Switch",
    floor: '2F',
    position: { x: 0.13, y: 4.55, z: 6.1 },
    normal: { x: 1, y: 0, z: 0 },
  },
  {
    id: 'h3_sw_sibling',
    roomId: 'siblingRoom',
    wallId: 'h3_2f_east_outer',
    lampId: 'h3_lamp_sibling',
    label: "Jaiko's Room Light Switch",
    floor: '2F',
    position: { x: 11.07, y: 4.55, z: 6.0 },
    normal: { x: -1, y: 0, z: 0 },
  },
  {
    id: 'h3_sw_parents',
    roomId: 'storeParentsRoom',
    wallId: 'h3_2f_parents_north',
    lampId: 'h3_lamp_parents',
    label: "Parents' Room Light Switch",
    floor: '2F',
    position: { x: 6.15, y: 4.55, z: 4.38 },
    normal: { x: 0, y: 0, z: -1 },
  },
];

/**
 * Flush wall-mounted light switches for The Hilltop Mansion (house4_mansion).
 * Positioned strictly 0.01 m off each wall face, 1.2–1.45 m above the floor slab.
 */
export const HOUSE4_WALL_SWITCH_CONFIGS: readonly WallSwitchConfig[] = [
  {
    id: 'h4_sw_hall',
    roomId: 'grandHall',
    wallId: 'h4_hall_east_wall',
    lampId: 'h4_lamp_hall',
    label: 'Grand Hall Light Switch',
    floor: '1F',
    position: { x: 14.47, y: 1.45, z: 13.6 },
    normal: { x: -1, y: 0, z: 0 },
  },
  {
    id: 'h4_sw_living',
    roomId: 'mansionLiving',
    wallId: 'h4_living_west_wall',
    lampId: 'h4_lamp_living',
    label: 'Living Room Light Switch',
    floor: '1F',
    position: { x: 8.72, y: 1.45, z: 7.1 },
    normal: { x: -1, y: 0, z: 0 },
  },
  {
    id: 'h4_sw_dining',
    roomId: 'mansionDining',
    wallId: 'h4_living_dining_wall',
    lampId: 'h4_lamp_dining',
    label: 'Dining Room Light Switch',
    floor: '1F',
    position: { x: 12.6, y: 1.45, z: 5.28 },
    normal: { x: 0, y: 0, z: 1 },
  },
  {
    id: 'h4_sw_kitchen',
    roomId: 'mansionKitchen',
    wallId: 'h4_kitchen_east_wall',
    lampId: 'h4_lamp_kitchen',
    label: 'Modern Kitchen Light Switch',
    floor: '1F',
    position: { x: 14.32, y: 1.45, z: 3.8 },
    normal: { x: -1, y: 0, z: 0 },
  },
  {
    id: 'h4_sw_study',
    roomId: 'mansionStudy',
    wallId: 'h4_study_north_wall',
    lampId: 'h4_lamp_study',
    label: 'Study & Storage Switch',
    floor: '1F',
    position: { x: 16.5, y: 1.45, z: 4.88 },
    normal: { x: 0, y: 0, z: 1 },
  },
  {
    id: 'h4_sw_garage',
    roomId: 'mansionGarage',
    wallId: 'h4_garage_west_wall',
    lampId: 'h4_lamp_garage',
    label: 'Garage Light Switch',
    floor: '1F',
    position: { x: 18.88, y: 1.45, z: 11.4 },
    normal: { x: 1, y: 0, z: 0 },
  },
  {
    id: 'h4_sw_toilet',
    roomId: 'mansionToilet1F',
    wallId: 'h4_west_outer',
    lampId: 'h4_lamp_toilet',
    label: '1F Washroom & Bath Switch',
    floor: '1F',
    position: { x: 14.48, y: 1.45, z: 2.8 },
    normal: { x: 1, y: 0, z: 0 },
  },
  {
    id: 'h4_sw_gallery',
    roomId: 'trophyGallery',
    wallId: 'h4_2f_gallery_south',
    lampId: 'h4_lamp_gallery',
    label: 'Trophy & Medal Room Switch',
    floor: '2F',
    position: { x: 19.48, y: 4.65, z: 8.6 },
    normal: { x: 1, y: 0, z: 0 },
  },
  {
    id: 'h4_sw_heir',
    roomId: 'heirRoom',
    wallId: 'h4_2f_heir_east',
    lampId: 'h4_lamp_heir',
    label: "Suneo's Bedroom Light Switch",
    floor: '2F',
    position: { x: 6.72, y: 4.65, z: 3.1 },
    normal: { x: -1, y: 0, z: 0 },
  },
  {
    id: 'h4_sw_parents',
    roomId: 'parentsSuite',
    wallId: 'h4_2f_parents_west',
    lampId: 'h4_lamp_parents',
    label: "Parents' Bedroom Light Switch",
    floor: '2F',
    position: { x: 11.4, y: 4.65, z: 5.12 },
    normal: { x: 0, y: 0, z: -1 },
  },
  {
    id: 'h4_sw_guest',
    roomId: 'guestRoom',
    wallId: 'h4_2f_guest_east',
    lampId: 'h4_lamp_guest',
    label: 'Guest Room Light Switch',
    floor: '2F',
    position: { x: 19.6, y: 4.65, z: 5.12 },
    normal: { x: 0, y: 0, z: -1 },
  },
  {
    id: 'h4_sw_cellar',
    roomId: 'wineCellar',
    wallId: 'h4_b_north_wall',
    lampId: 'h4_lamp_cellar',
    label: 'Basement Storage Switch',
    floor: 'BASEMENT',
    position: { x: 10.6, y: -1.65, z: 2.09 },
    normal: { x: 0, y: 0, z: 1 },
  },
];

/**
 * Houses 1-6 progression config for Tsukimidai Nights.
 * House 1 is unlocked initially (3 parts); House 2 (house2_garden, 4 parts) unlocks once House 1 is repaired;
 * House 3 (house3_store, 5 parts) unlocks once House 2 is repaired; House 4 (house4_mansion, 7 parts)
 * unlocks once House 3 is repaired; Houses 5-6 stay locked stubs.
 */
export const HOUSES: readonly HouseConfig[] = [
  {
    id: 'house1',
    nameKey: 'house1',
    doorPos: { x: 25.0, y: 0.0, z: 4.2 },
    partCount: 3,
    partSpots: [
      { id: 'part_h1_desk', labelKey: 'deskPart', drawerId: 'drawer_desk_part', roomId: 'nobitaRoom' },
      { id: 'part_h1_oshiire', labelKey: 'oshiirePart', drawerId: 'drawer_oshiire_part', roomId: 'nobitaRoom' },
      { id: 'part_h1_sideboard', labelKey: 'sideboardPart', drawerId: 'drawer_sideboard_part', roomId: 'living' },
    ],
    unlocked: true,
  },
  {
    id: 'house2_garden',
    nameKey: 'house2',
    doorPos: { x: -1.02, y: 0.0, z: -14.65 },
    partCount: 4,
    partSpots: [
      { id: 'part_h2_piano_bench', labelKey: 'pianoBenchPart', drawerId: 'h2_piano_bench', roomId: 'musicRoom' },
      { id: 'part_h2_vanity', labelKey: 'vanityPart', drawerId: 'h2_vanity_secret', roomId: 'girlBedroom' },
      { id: 'part_h2_washroom', labelKey: 'washroomPart', drawerId: 'h2_mirror_screw_cover', roomId: 'washroom' },
      { id: 'part_h2_safe', labelKey: 'safePart', drawerId: 'h2_study_safe', roomId: 'lockedStudy' },
    ],
    unlocked: false,
  },
  {
    id: 'house3_store',
    nameKey: 'house3',
    doorPos: { x: 39.2, y: 0.0, z: 26.2 },
    partCount: 5,
    partSpots: [
      { id: 'part_h3_register', labelKey: 'registerPart', drawerId: 'h3_cash_register', roomId: 'shopFloor' },
      { id: 'part_h3_high_shelf', labelKey: 'highShelfPart', drawerId: 'h3_high_shelf', roomId: 'storeroom' },
      { id: 'part_h3_freezer', labelKey: 'freezerPart', drawerId: 'h3_freezer_chest', roomId: 'shopFloor' },
      { id: 'part_h3_toy_chest', labelKey: 'toyChestPart', drawerId: 'h3_toy_chest', roomId: 'gianRoom' },
      { id: 'part_h3_attic', labelKey: 'atticPart', drawerId: 'h3_attic_floorboards', roomId: 'attic' },
    ],
    unlocked: false,
  },
  {
    id: 'house4_mansion',
    nameKey: 'house4',
    doorPos: { x: 48.9, y: 0.0, z: 14.2 },
    partCount: 7,
    partSpots: [
      { id: 'part_h4_lantern', labelKey: 'lanternPart', drawerId: 'h4_koi_lantern', roomId: 'mansionGarage' },
      { id: 'part_h4_trunk', labelKey: 'sedanPart', drawerId: 'h4_sedan_trunk', roomId: 'mansionGarage' },
      { id: 'part_h4_security', labelKey: 'securityPart', drawerId: 'h4_security_alcove', roomId: 'securityRoom' },
      { id: 'part_h4_gallery', labelKey: 'galleryPart', drawerId: 'h4_gallery_pedestal', roomId: 'trophyGallery' },
      { id: 'part_h4_display_case', labelKey: 'displayCasePart', drawerId: 'h4_heir_display_case', roomId: 'heirRoom' },
      { id: 'part_h4_dumbwaiter', labelKey: 'dumbwaiterPart', drawerId: 'h4_dumbwaiter_2f', roomId: 'landing2FMansion' },
      { id: 'part_h4_vault', labelKey: 'vaultPart', drawerId: 'h4_vault_pedestal', roomId: 'basementVault' },
    ],
    unlocked: false,
  },
  {
    id: 'house5',
    nameKey: 'house5',
    doorPos: { x: -20.6, y: 0.0, z: 14.8 },
    partCount: 7,
    partSpots: [],
    unlocked: false,
  },
  {
    id: 'house6',
    nameKey: 'house6',
    doorPos: { x: 49.5, y: 0.0, z: -17.2 },
    partCount: 8,
    partSpots: [],
    unlocked: false,
  },
];

/**
 * Single source of truth for all gameplay, camera, audio, lighting, clock, hub, and feel numbers.
 */
export const GAME_CONFIG = {
  player: {
    walkSpeed: 2.45, // m/s
    runSpeed: 3.85, // m/s
    crouchSpeed: 1.45, // m/s
    staminaMaxSec: 11.0, // generous continuous sprint duration
    staminaRechargeSec: 5.5, // brisk stamina recharge
    staminaRechargeDelaySec: 0.4,
    eyeHeightStand: 1.52, // m (outdoors; ~1.34 m indoors with 0.88 indoorPlayerScale)
    eyeHeightCrouch: 0.96, // m (outdoors)
    crouchBlendSpeed: 12.0,
    capsuleRadius: 0.25, // m (outdoors)
    capsuleHeightStand: 1.52, // m
    capsuleHeightCrouch: 0.98, // m
    stepUpHeight: 0.25, // m (outdoors)
    indoorStepUpHeight: 0.3, // m (indoors: stairs stay climbable)
    crateStepUpHeight: 0.64, // m (allows climbing 0.6 m stacked storeroom crates)
    indoorPlayerScale: INDOOR_PLAYER_SCALE, // 0.88 default (Dev slider 0.55..1.0)
    indoorScaleMin: 0.55,
    indoorScaleMax: 1.0,
    indoorSpeedMultiplier: 0.85,
    maxWalkableSlopeDeg: 32, // max walkable off-trail slope on Urayama hill
    accel: 22.0,
    decel: 28.0,
    airControl: 0.4,
    gravity: 22.0,
    jumpSpeed: 5.8,
    landingDipMax: 0.14, // m
    landingDipRecovery: 10.5,
    headBobAmpWalk: 0.024,
    headBobAmpRun: 0.038,
    headBobAmpCrouch: 0.012,
  },
  camera: {
    nearPlane: 0.03, // m (outdoors)
    nearPlaneIndoor: 0.02, // m (indoors)
    farPlaneHigh: 560,
    farPlaneMedium: 380,
    farPlaneLow: 260,
    fovMin: 65,
    fovMax: 100,
    defaultOutdoorFov: 75,
    indoorFovDelta: 10, // outdoors 75 -> indoors 85
    doorFovBlendSec: 0.4,
    sprintFovBonus: 5.0,
    wallClipMargin: 0.14,
  },
  time: {
    dayLengthSec: 600, // 10:00 min real-time day
    duskLengthSec: 60, // last 60s of the day is dusk
    nightLengthSec: 120, // 2:00 min night countdown to reach hub
    timeSpeedOptions: [1, 5, 20] as const,
    introFadeSec: 3.4,
    caughtFlashSec: 1.6,
    transitionFadeSec: 0.55,
  },
  hub: {
    shrineCenter: { x: -14.7, z: -69.5 }, // Widened Mid-Mountain Pathway Clearing (18.0 m elevation along climbing path)
    safeZoneRadius: 12.5, // m around Mid-Mountain Hub clearing
    spawnPos: { x: -14.6, z: -66.9, yaw: Math.PI }, // on flat mid-mountain clearing facing Shrine, Machine & NPC
    stationSpawnPos: { x: -29.2, z: -25.5, yaw: -Math.PI * 0.48 }, // facing town from station
    machinePos: { x: -16.6, z: -68.3 },
    npcPos: { x: -13.0, z: -68.1 },
    totalRepairStages: 6,
  },
  hiding: {
    transitionDuration: 0.5, // s smooth lerp into/out of hiding spot
    maxYawRad: (40 * Math.PI) / 180, // ±40 deg peek range
    maxPitchRad: (22 * Math.PI) / 180, // ±22 deg vertical peek
    breathMaxSec: 6.0, // max hold-breath duration
    breathRechargeSec: 8.0, // full recharge duration
    doorNoiseRadius: 3.0, // m subtle sound when closing hide door from inside
  },
  switches: {
    wallOffset: 0.01,
    floorHeightOffset: 1.2,
    doorFrameOffset: 0.15,
    raycastTolerance: 0.05,
    maxSnapDistance: 2.5,
  },
  noiseRadii: {
    crouchStep: 2.0,
    walkStep: 5.0,
    runStep: 11.0,
    gentle: 3.0,
    normal: 5.0,
    slam: 9.0,
    crash: 12.0,
    slidingDoor: 6.0,
    hingeDoor: 5.0,
    lightSwitch: 3.0,
    drawerSlide: 4.5,
    knockedPropMin: 9.0,
    knockedPropMax: 12.0,
    landSoft: 4.5,
    landHard: 8.0,
    creatureDoor: 6.5,
    pianoKey: 14.0,
    pianoBenchCreak: 7.0,
    breakerRestore: 4.0,
    gardenGate: 5.5,
    windChime: 4.0,
    // House 3 (The Corner Store) mechanics
    shutterCrank: 10.0,
    cashRegister: 8.0,
    attractor: 20.0,
    crateDrag: 5.0,
    freezerDrop: 9.0,
    musicBox: 6.0,
    atticLadder: 7.0,
    // House 4 (The Hilltop Mansion) security & gadgets
    trellisDrop: 5.0,
    dumbwaiterRide: 7.0,
    vaultWheel: 8.0,
    securityPanel: 4.0,
    cameraChirp: 12.0,
    laserTrip: 14.0,
    alarmSiren: 15.0,
  },
  security: {
    cameraDetectionSec: 1.2,
    cameraTorchMult: 2.0,
    cameraCrouchMult: 0.7,
    cameraPanPeriodSec: 6.0,
    camerasDisableSec: 60.0,
    lasersDisableSec: 45.0,
    junctionDisableSec: 30.0,
    alarmDurationSec: 20.0,
    galleryLockSec: 20.0,
    securityCooldownSec: 25.0,
    dumbwaiterHoldSec: 6.0,
    junctionHoldSec: 2.0,
    displayCaseCode: ['Crown', 'Star', 'Key', 'Mirror'] as const,
  },
  creature: {
    heightM: 1.9, // 1.9 m tall uncanny mascot
    capsuleRadius: 0.34,
    eyeHeight: 1.58,
    visionConeDeg: 70, // 70 deg total cone (+/- 35 deg)
    visionRangeM: 12.0, // 12 m base vision range
    darkVisionFactor: 0.5, // half range when player is in the dark / torch off
    walkSpeed: 1.55, // m/s investigating / returning / patrolling
    searchSpeed: 1.3, // m/s room search sweep
    chaseSpeed: 2.95, // m/s (< player's 3.85 m/s run, fair escape window!)
    wakeGraceSec: 1.6, // s stand-up/roar startup grace when waking from sleep
    indoorSpeedMultiplier: 0.85, // matches player's indoor speed multiplier
    grabRangeIndoor: 1.05, // m
    grabRangeOutdoor: 1.35, // m
    doorOpenRange: 1.35, // m — creature opens closed interior doors along its path
    suspiciousDurationSec: 2.2,
    loseSightSec: 2.6,
    repathIntervalSec: 0.45,
    stuckWindowSec: 1.4,
    stuckMinMoveM: 0.24,
    alertWakeThreshold: 1.0,
    alertSuspiciousThreshold: 0.35,
    heartbeatMaxDistM: 18.0,
    lensWarpMaxDistM: 11.5,
    house1Spawn: { x: 1.35, y: 0.25, z: 6.45, yaw: 0.72 }, // Tatami Living Room NW corner (clear of doorway & chabudai)
    house2Spawn: { x: 8.65, y: 0.25, z: 3.65, yaw: -2.2 }, // Living/Music Room near the upright piano
    house3Spawn: { x: 1.55, y: 0.25, z: 6.45, yaw: 0.75 }, // Tatami Living NW corner beside the karaoke set
    house4Spawn: { x: 4.0, y: 3.45, z: 13.5, yaw: 0 }, // Standing as "statue" inside 2F Collection Room display case
    house2Modifiers: {
      hearingMultiplier: 0.9, // Hostess hearing x0.9 (matches archetype config)
      searchTimeMultiplier: 1.2, // Search time +20%
      alertWakeThreshold: 0.82, // Slightly lower wake-up threshold than House 1 (1.0)
    },
    house3Modifiers: {
      hearingMultiplier: 1.15, // House 3 stacked hearing x1.15 on top of Crooner's x1.6
      searchTimeMultiplier: 1.3, // Search time +30%
      alertWakeThreshold: 0.70, // Lower wake-up threshold than House 2 (0.82)
    },
    house4Modifiers: {
      sightMultiplier: 1.2, // +20% sight range on top of Collector's 18 m cone
      alarmResponseMultiplier: 0.8, // -20% alarm reaction delay
      searchTimeMultiplier: 1.25,
      alertWakeThreshold: 0.72,
    },
    archetypes: {
      generic: {
        id: 'generic',
        behaviorId: 'generic',
        houseId: 'house1',
        hearingMultiplier: 1.0,
        sightMultiplier: 1.0,
        visionConeDeg: 70,
        visionRangeM: 12.0,
        torchRangeMultiplier: 1.0,
        walkSpeed: 1.55,
        searchSpeed: 1.3,
        chaseSpeed: 2.95,
        searchTimeMultiplier: 1.0,
        alertWakeThreshold: 1.0,
      },
      hostess: {
        id: 'hostess',
        behaviorId: 'tidy',
        houseId: 'house2_garden',
        hearingMultiplier: 0.9, // Hearing x0.9
        sightMultiplier: 1.0, // Sight x1.0
        visionConeDeg: 72,
        visionRangeM: 12.0,
        torchRangeMultiplier: 1.0,
        walkSpeed: 2.05,
        searchSpeed: 1.75,
        chaseSpeed: 3.4, // Speed 3.4 m/s
        searchTimeMultiplier: 1.2,
        alertWakeThreshold: 0.82,
        messPriorityMultiplier: 2.1, // Drawn to messes more than to footsteps
      },
      crooner: {
        id: 'crooner',
        behaviorId: 'sing',
        houseId: 'house3_store',
        hearingMultiplier: 1.6, // Hearing x1.6
        sightMultiplier: 0.5, // Sight x0.5
        visionConeDeg: 65,
        visionRangeM: 12.0, // effective 6.0 m via sightMultiplier x0.5
        torchRangeMultiplier: 1.0,
        walkSpeed: 2.8, // 2.8 m/s walking
        searchSpeed: 2.45,
        chaseSpeed: 3.9, // 3.9 m/s chasing
        searchTimeMultiplier: 1.15,
        alertWakeThreshold: 0.70,
        singEffectRangeM: 8.0, // within 8 m screen shakes & blurs + stamina drains faster
        singStaminaDrainMult: 1.85,
      },
      collector: {
        id: 'collector',
        behaviorId: 'display',
        houseId: 'house4',
        hearingMultiplier: 0.6, // Hearing x0.6
        sightMultiplier: 1.0,
        visionConeDeg: 90, // 90 deg vision cone
        visionRangeM: 18.0, // 18 m base sight range
        torchRangeMultiplier: 2.0, // torchlight spotted from 2x range (36 m)
        walkSpeed: 2.2,
        searchSpeed: 1.9,
        chaseSpeed: 3.6, // Speed 3.6 m/s
        searchTimeMultiplier: 1.1,
        alertWakeThreshold: 0.85,
      },
      perfectionist: {
        id: 'perfectionist',
        behaviorId: 'learn',
        houseId: 'house5',
        hearingMultiplier: 1.0, // Hearing x1.0
        sightMultiplier: 1.2, // Sight x1.2
        visionConeDeg: 78,
        visionRangeM: 12.0, // effective 14.4 m via sightMultiplier x1.2
        torchRangeMultiplier: 1.25,
        walkSpeed: 2.15,
        searchSpeed: 1.95,
        chaseSpeed: 3.5, // Speed 3.5 m/s
        searchTimeMultiplier: 1.15,
        alertWakeThreshold: 0.8,
        memorySpotsCount: 3, // remembers last 3 hiding spots
        emptySpotBonusSearchSec: 4.5, // gains bonus search time per empty hiding spot
      },
      finale_boss: {
        id: 'finale_boss',
        behaviorId: 'conduct',
        houseId: 'house6',
        hearingMultiplier: 1.2,
        sightMultiplier: 1.15,
        visionConeDeg: 84,
        visionRangeM: 14.0,
        torchRangeMultiplier: 1.5,
        walkSpeed: 2.3,
        searchSpeed: 2.0,
        chaseSpeed: 3.65,
        searchTimeMultiplier: 1.25,
        alertWakeThreshold: 0.75,
      },
    } as Record<CreatureArchetypeId, CreatureArchetypeConfig>,
    /** Placeholder house-to-archetype assignment table (Houses 3-6 reserved for future chapters) */
    houseArchetypeTable: {
      house1: ['generic'] as readonly CreatureArchetypeId[],
      house2_garden: ['hostess'] as readonly CreatureArchetypeId[],
      house3_store: ['crooner'] as readonly CreatureArchetypeId[],
      house3: ['crooner'] as readonly CreatureArchetypeId[],
      house4_mansion: ['collector'] as readonly CreatureArchetypeId[],
      house4: ['collector'] as readonly CreatureArchetypeId[],
      house5: ['perfectionist'] as readonly CreatureArchetypeId[],
      house6: ['hostess', 'crooner', 'finale_boss'] as readonly CreatureArchetypeId[],
    } as Record<string, readonly CreatureArchetypeId[]>,
    outdoorHubEntrance: { x: -0.8, z: -39.5 }, // Urayama South Bridge approach (outside hub safe zone!)
    outdoorSafeZoneBufferM: 1.8, // strictly stays outside hub safeZoneRadius + buffer
    outdoorPatrolNodes: [
      { id: 'st_nobita_gate', x: 21.8, z: 10.2, neighbors: ['st_mid_w', 'st_mid_e', 'st_main_22', 'st_shop_22'] },
      { id: 'st_main_22', x: 21.8, z: -11.0, neighbors: ['st_nobita_gate', 'st_main_18', 'st_main_44'] },
      { id: 'st_main_18', x: 18.2, z: -11.0, neighbors: ['st_main_22', 'st_main_w10', 'st_north_18'] },
      { id: 'st_north_18', x: 18.2, z: -31.5, neighbors: ['st_main_18', 'st_bridge_approach'] },
      { id: 'st_bridge_approach', x: -0.8, z: -31.5, neighbors: ['st_north_18', 'st_north_w10', 'st_bridge_lip'] },
      { id: 'st_bridge_lip', x: -0.8, z: -39.5, neighbors: ['st_bridge_approach'] },
      { id: 'st_north_w10', x: -10.5, z: -31.5, neighbors: ['st_bridge_approach', 'st_main_w10', 'st_north_rail'] },
      { id: 'st_north_rail', x: -31.5, z: -31.5, neighbors: ['st_north_w10', 'st_main_rail'] },
      { id: 'st_main_w10', x: -10.5, z: -11.0, neighbors: ['st_north_w10', 'st_main_18', 'st_main_rail', 'st_mid_w'] },
      { id: 'st_main_rail', x: -31.5, z: -11.0, neighbors: ['st_north_rail', 'st_main_w10', 'st_shop_rail'] },
      { id: 'st_mid_w', x: -10.5, z: 10.2, neighbors: ['st_main_w10', 'st_nobita_gate', 'st_shop_w10'] },
      { id: 'st_mid_e', x: 44.2, z: 10.2, neighbors: ['st_nobita_gate', 'st_main_44', 'st_shop_44'] },
      { id: 'st_main_44', x: 44.2, z: -11.0, neighbors: ['st_main_22', 'st_mid_e'] },
      { id: 'st_shop_w10', x: -10.5, z: 35.5, neighbors: ['st_mid_w', 'st_shop_22', 'st_shop_rail'] },
      { id: 'st_shop_22', x: 21.8, z: 35.5, neighbors: ['st_nobita_gate', 'st_shop_w10', 'st_shop_44'] },
      { id: 'st_shop_44', x: 44.2, z: 35.5, neighbors: ['st_mid_e', 'st_shop_22'] },
      { id: 'st_shop_rail', x: -31.5, z: 35.5, neighbors: ['st_main_rail', 'st_shop_w10'] },
    ] as const,
    outdoorPatrolRouteIds: [
      'st_main_22',
      'st_nobita_gate',
      'st_mid_w',
      'st_main_w10',
      'st_north_w10',
      'st_bridge_approach',
      'st_north_18',
      'st_main_18',
    ] as const,
  },
  difficulty: {
    defaultLevel: 'normal' as DifficultyLevel,
    presets: {
      easy: {
        label: 'Easy',
        hearingMultiplier: 0.82,
        walkSpeedMultiplier: 0.9,
        chaseSpeedMultiplier: 0.9,
        visionRangeMultiplier: 0.85,
        searchTimeSec: 10.0,
        hidingCheckChance: 0.35,
        alertFillMultiplier: 0.78,
        alertDrainRate: 0.14,
        duskPenaltySecOnWake: 12,
        creaturesPerHouse: [1, 1, 1, 1, 2, 2],
      },
      normal: {
        label: 'Normal',
        hearingMultiplier: 1.0,
        walkSpeedMultiplier: 1.0,
        chaseSpeedMultiplier: 1.0, // 3.6 m/s (< player 4.2 m/s)
        visionRangeMultiplier: 1.0, // 12.0 m
        searchTimeSec: 14.0,
        hidingCheckChance: 0.55,
        alertFillMultiplier: 1.0,
        alertDrainRate: 0.1,
        duskPenaltySecOnWake: 25,
        creaturesPerHouse: [1, 1, 1, 1, 2, 2],
      },
      hard: {
        label: 'Hard',
        hearingMultiplier: 1.22,
        walkSpeedMultiplier: 1.1,
        chaseSpeedMultiplier: 1.06, // 3.82 m/s (still < player 4.2 m/s!)
        visionRangeMultiplier: 1.2,
        searchTimeSec: 19.0,
        hidingCheckChance: 0.78,
        alertFillMultiplier: 1.28,
        alertDrainRate: 0.065,
        duskPenaltySecOnWake: 38,
        creaturesPerHouse: [1, 1, 1, 1, 2, 2],
      },
    } as Record<DifficultyLevel, DifficultyPresetConfig>,
  },
  footstepDistance: {
    walk: 0.75, // m per step
    run: 0.95, // m per step
    crouch: 0.6, // m per step
  },
  interaction: {
    maxRange: 2.0, // m (outdoors)
    indoorMaxRange: 1.8, // m (indoors)
    lookCosThreshold: 0.72, // ~44 deg cone around crosshair
    mobileVibrateMs: 10,
    pickupVibrateMs: 22,
  },
  lighting: {
    indoorAmbientDay: 0.28,
    indoorAmbientDusk: 0.23,
    indoorAmbientNight: 0.18,
    flashlight: {
      angleDeg: 28,
      distance: 14,
      penumbra: 0.52,
      decay: 1.5,
      intensity: 3.4,
      color: 0xfff4d9,
    },
    dustParticleCount: 52, // 40-60 floating dust motes (High only)
  },
  postProcess: {
    vignetteStrength: 0.35,
    nightVignetteMax: 0.78,
    filmGrainStrength: 0.04,
    bloomStrength: 0.26,
    bloomThreshold: 0.78,
    maxLensWarp: 0.12,
  },
  audio: {
    defaultMaster: 0.75,
    defaultSfx: 0.85,
    defaultAmbience: 0.7,
    defaultMusic: 0.5,
    trainIntervalMinSec: 60,
    trainIntervalMaxSec: 120,
    railCrossingPos: { x: -28.0, y: 1.0, z: -24.0 },
    kitchenFridgePos: { x: 7.5, y: 1.0, z: 10.18 },
    livingClockPos: { x: 4.8, y: 2.1, z: 5.55 },
  },
  hints: {
    autoHideSec: 10.0,
    toastDurationSec: 4.5,
  },
  qualityTiers: {
    low: {
      maxPointLights: 2,
      postProcessing: false,
      windowDust: false,
      indoorReverb: false,
      shadows: false,
      flashlightShadows: false,
      maxPixelRatio: 1,
    },
    medium: {
      maxPointLights: 3,
      postProcessing: true,
      windowDust: false,
      indoorReverb: true,
      shadows: true,
      flashlightShadows: false,
      maxPixelRatio: 1.5,
    },
    high: {
      maxPointLights: 4,
      postProcessing: true,
      windowDust: true,
      indoorReverb: true,
      shadows: true,
      flashlightShadows: true,
      maxPixelRatio: 2,
    },
  } as Record<QualityTier, QualityTierConfig>,
} as const;
