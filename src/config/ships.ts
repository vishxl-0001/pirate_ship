export type ShipId =
  | 'black_gale'
  | 'sea_wolf'
  | 'iron_corsair'
  | 'emerald_siren'
  | 'leviathans_bane';

export interface ShipCatalogDef {
  id: ShipId;
  name: string;
  role: string;
  description: string;
  modelAsset: string;
  baseHull: number;
  maxSpeed: number;
  turnSpeed: number;
  cargoCapacity: number;
  collectionRadiusBonus: number;
  cannonDamageBonus: number;
  costGold: number;
  costEmeralds: number;
  costRelics: number;
  scale: number;
  defaultHullTint: number;
  defaultSailTint: number;
}

export const SHIP_CATALOG: Record<ShipId, ShipCatalogDef> = {
  black_gale: {
    id: 'black_gale',
    name: 'Black Gale',
    role: 'Balanced Flagship',
    description: 'Dependable three-masted pirate galleon with balanced speed and broadsides.',
    modelAsset: 'procedural:lofted_galleon_v1 (no external .glb)',
    baseHull: 100,
    maxSpeed: 19.5,
    turnSpeed: 0.85,
    cargoCapacity: 250,
    collectionRadiusBonus: 0,
    cannonDamageBonus: 1.0,
    costGold: 0,
    costEmeralds: 0,
    costRelics: 0,
    scale: 1.08,
    defaultHullTint: 0xffffff,
    defaultSailTint: 0xffffff,
  },
  sea_wolf: {
    id: 'sea_wolf',
    name: 'Sea Wolf',
    role: 'Fast Interceptor',
    description: 'Streamlined hull built for rapid evasion, tight turns, and fast runs.',
    modelAsset: 'procedural:lofted_galleon_v1 (sleek variant)',
    baseHull: 90,
    maxSpeed: 23.5,
    turnSpeed: 1.15,
    cargoCapacity: 220,
    collectionRadiusBonus: 2,
    cannonDamageBonus: 0.95,
    costGold: 160,
    costEmeralds: 0,
    costRelics: 0,
    scale: 0.96,
    defaultHullTint: 0x8b959e,
    defaultSailTint: 0xd8d3c8,
  },
  iron_corsair: {
    id: 'iron_corsair',
    name: 'Iron Corsair',
    role: 'Armored Bruiser',
    description: 'Iron-plated oak hull engineered to withstand kraken grapples and storms.',
    modelAsset: 'procedural:lofted_galleon_v1 (armored variant)',
    baseHull: 150,
    maxSpeed: 17.5,
    turnSpeed: 0.72,
    cargoCapacity: 320,
    collectionRadiusBonus: 0,
    cannonDamageBonus: 1.25,
    costGold: 280,
    costEmeralds: 2,
    costRelics: 0,
    scale: 1.15,
    defaultHullTint: 0x5c646b,
    defaultSailTint: 0xa89f91,
  },
  emerald_siren: {
    id: 'emerald_siren',
    name: 'Emerald Siren',
    role: 'Treasure Hunter',
    description: 'Long-range salvage rig with expanded magnet radius and deep cargo holds.',
    modelAsset: 'procedural:lofted_galleon_v1 (explorer variant)',
    baseHull: 115,
    maxSpeed: 21.0,
    turnSpeed: 0.98,
    cargoCapacity: 450,
    collectionRadiusBonus: 6,
    cannonDamageBonus: 1.05,
    costGold: 380,
    costEmeralds: 4,
    costRelics: 1,
    scale: 1.05,
    defaultHullTint: 0x3b6e68,
    defaultSailTint: 0x9cd1c3,
  },
  leviathans_bane: {
    id: 'leviathans_bane',
    name: "Leviathan's Bane",
    role: 'Legendary Dreadnought',
    description: 'Massive flagship armed for elder abyssal bosses with heavy broadsides.',
    modelAsset: 'procedural:lofted_galleon_v1 (dreadnought variant)',
    baseHull: 190,
    maxSpeed: 20.0,
    turnSpeed: 0.82,
    cargoCapacity: 500,
    collectionRadiusBonus: 4,
    cannonDamageBonus: 1.45,
    costGold: 550,
    costEmeralds: 6,
    costRelics: 2,
    scale: 1.24,
    defaultHullTint: 0x6b2f32,
    defaultSailTint: 0x363a42,
  },
};
