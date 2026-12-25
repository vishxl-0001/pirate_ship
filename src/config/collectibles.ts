export type CollectibleRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';

export type CollectibleType =
  | 'gold_doubloon'
  | 'gold_ingot'
  | 'emerald'
  | 'treasure_chest'
  | 'ancient_relic'
  | 'ship_blueprint'
  | 'kraken_pearl';

export interface CollectibleDef {
  type: CollectibleType;
  name: string;
  rarity: CollectibleRarity;
  goldValue: number;
  emeraldValue: number;
  relicValue: number;
  collectionRadius: number;
  description: string;
  discoveryHint: string;
  colorHex: string;
}

export const RARITY_COLORS: Record<CollectibleRarity, string> = {
  common: '#C5A46D',
  uncommon: '#5FA889',
  rare: '#287C89',
  epic: '#8C6BB1',
  legendary: '#D98A3C',
};

export const COLLECTIBLE_CATALOG: Record<CollectibleType, CollectibleDef> = {
  gold_doubloon: {
    type: 'gold_doubloon',
    name: 'Gold Doubloon',
    rarity: 'common',
    goldValue: 15,
    emeraldValue: 0,
    relicValue: 0,
    collectionRadius: 11,
    description: 'Stamped Spanish-era pirate coin recovered from floating wreckage.',
    discoveryHint: 'Found along primary shipping lanes and monster trails.',
    colorHex: '#C5A46D',
  },
  gold_ingot: {
    type: 'gold_ingot',
    name: 'Engraved Gold Ingot',
    rarity: 'uncommon',
    goldValue: 45,
    emeraldValue: 0,
    relicValue: 0,
    collectionRadius: 12,
    description: 'Heavy stamped bullion bar salvaged from sunken merchant galleons.',
    discoveryHint: 'Found in guarded cargo clusters and defeated sea predators.',
    colorHex: '#E0BA73',
  },
  emerald: {
    type: 'emerald',
    name: 'Abyssal Emerald',
    rarity: 'rare',
    goldValue: 0,
    emeraldValue: 1,
    relicValue: 0,
    collectionRadius: 12,
    description: 'Deep-sea faceted gemstone prized by master shipwrights.',
    discoveryHint: 'Discovered along dangerous hunting grounds and reefs.',
    colorHex: '#429B78',
  },
  treasure_chest: {
    type: 'treasure_chest',
    name: 'Weathered Treasure Chest',
    rarity: 'rare',
    goldValue: 80,
    emeraldValue: 1,
    relicValue: 0,
    collectionRadius: 13,
    description: 'Iron-bound oak chest overflowing with doubloons and cut gems.',
    discoveryHint: 'Positioned on high-risk flanking routes and abandoned rafts.',
    colorHex: '#287C89',
  },
  ancient_relic: {
    type: 'ancient_relic',
    name: 'Ancient Nautical Relic',
    rarity: 'epic',
    goldValue: 25,
    emeraldValue: 0,
    relicValue: 1,
    collectionRadius: 13,
    description: 'Brass-inlaid astrolabe bearing forgotten abyssal chart markings.',
    discoveryHint: 'Hidden off-route near distant rocky coves and wrecks.',
    colorHex: '#9C78C4',
  },
  ship_blueprint: {
    type: 'ship_blueprint',
    name: 'Shipwright Blueprint',
    rarity: 'epic',
    goldValue: 35,
    emeraldValue: 0,
    relicValue: 1,
    collectionRadius: 13,
    description: 'Wax-sealed parchment detailing reinforced galleon hull schematics.',
    discoveryHint: 'Hidden in secret exploration routes.',
    colorHex: '#B584C7',
  },
  kraken_pearl: {
    type: 'kraken_pearl',
    name: 'Kraken Pearl',
    rarity: 'legendary',
    goldValue: 120,
    emeraldValue: 2,
    relicValue: 1,
    collectionRadius: 16,
    description: 'Bioluminescent abyssal pearl formed inside an elder leviathan.',
    discoveryHint: 'Dropped by defeated regional bosses or guarded maelstroms.',
    colorHex: '#E08C45',
  },
};
