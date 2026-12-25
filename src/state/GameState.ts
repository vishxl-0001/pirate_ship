import { GraphicsPreset } from '../types/game';
import { ShipId, SHIP_CATALOG } from '../config/ships';
import { CollectibleType } from '../config/collectibles';

export type UpgradeKey =
  | 'hullIntegrity'
  | 'shipSpeed'
  | 'acceleration'
  | 'turnRate'
  | 'cannonPower'
  | 'harpoonPower'
  | 'missileCapacity'
  | 'reloadSpeed'
  | 'cargoCapacity'
  | 'collectionRadius'
  | 'escortProtection'
  | 'windBoost';

export type SailColorId = 'canvas' | 'obsidian' | 'crimson' | 'emerald';
export type FlagStyleId = 'jolly_roger' | 'kraken_crest' | 'golden_compass';
export type HullDesignId = 'dark_oak' | 'ebony_tar' | 'gilded_royal';
export type LanternStyleId = 'amber' | 'abyssal_teal' | 'crimson';
export type FigureheadId = 'brass_siren' | 'iron_kraken' | 'golden_dragon';

export interface ShipCustomization {
  sailColor: SailColorId;
  flagStyle: FlagStyleId;
  hullDesign: HullDesignId;
  lanternStyle: LanternStyleId;
  figurehead: FigureheadId;
  unlockedCosmetics: string[];
}

export interface LevelProgress {
  stars: number;
  bestTimeSec: number;
  bestScore: number;
}

export interface InventoryEntry {
  count: number;
  firstDiscoveredAt: number;
}

export interface TransactionRecord {
  id: string;
  timestamp: number;
  kind: 'credit' | 'debit' | 'voyage_victory' | 'voyage_salvage';
  goldDelta: number;
  emeraldDelta: number;
  relicDelta: number;
  reason: string;
}

export interface CollectionStats {
  totalGoldCollected: number;
  totalEmeraldsCollected: number;
  totalRelicsDiscovered: number;
  totalChestsOpened: number;
  totalVoyagesCompleted: number;
  totalBossesDefeated: number;
}

export interface GameSettings {
  graphicsPreset: GraphicsPreset;
  resolutionScale: number;
  oceanQuality: 'low' | 'medium' | 'high';
  shadowQuality: 'off' | 'low' | 'high';
  reflectionQuality: 'low' | 'high';
  particleDensity: number;
  masterVolume: number;
  musicVolume: number;
  ambienceVolume: number;
  combatVolume: number;
  creaturesVolume: number;
  uiVolume: number;
  sfxVolume: number;
  muted: boolean;
  reduceHorrorSounds: boolean;
  hudScale: number;
  highContrastText: boolean;
  screenShakeIntensity: number;
  motionBlur: boolean;
  cameraSensitivity: number;
  reducedMotion: boolean;
  helmExponent: number;
  helmDeadZone: number;
  horizontalLookDeg: number;
  verticalLookDeg: number;
  aimingSensitivity: number;
  cameraReturnMode: 'off' | 'gentle' | 'fast';
  invertY: boolean;
  controlScale: number;
  mirroredControls: boolean;
  hapticsEnabled: boolean;
  holdToRepeatFire: boolean;
  performanceMode: 'auto' | 'battery' | 'quality';
}

export interface SaveData {
  version: number;
  gold: number;
  emeralds: number;
  relics: number;
  highestUnlockedLevel: number;
  currentLevel: number;
  completedLevels: Record<number, LevelProgress>;
  processedVoyageIds: string[];
  ownedShips: ShipId[];
  equippedShip: ShipId;
  upgrades: Record<UpgradeKey, number>;
  customization: ShipCustomization;
  inventory: Partial<Record<CollectibleType, InventoryEntry>>;
  achievements: string[];
  transactionHistory: TransactionRecord[];
  collectionStats: CollectionStats;
  krakenbreakerUnlocked: boolean;
  settings: GameSettings;
}

const SAVE_KEY = 'abyssal_watch_save_v2';
export const CURRENT_SAVE_VERSION = 4;

export const DEFAULT_SAVE: SaveData = {
  version: CURRENT_SAVE_VERSION,
  gold: 350,
  emeralds: 2,
  relics: 0,
  highestUnlockedLevel: 3,
  currentLevel: 1,
  completedLevels: {},
  processedVoyageIds: [],
  ownedShips: ['black_gale'],
  equippedShip: 'black_gale',
  upgrades: {
    hullIntegrity: 0,
    shipSpeed: 0,
    acceleration: 0,
    turnRate: 0,
    cannonPower: 0,
    harpoonPower: 0,
    missileCapacity: 0,
    reloadSpeed: 0,
    cargoCapacity: 0,
    collectionRadius: 0,
    escortProtection: 0,
    windBoost: 0,
  },
  customization: {
    sailColor: 'canvas',
    flagStyle: 'jolly_roger',
    hullDesign: 'dark_oak',
    lanternStyle: 'amber',
    figurehead: 'brass_siren',
    unlockedCosmetics: ['canvas', 'jolly_roger', 'dark_oak', 'amber', 'brass_siren'],
  },
  inventory: {},
  achievements: [],
  transactionHistory: [],
  collectionStats: {
    totalGoldCollected: 0,
    totalEmeraldsCollected: 0,
    totalRelicsDiscovered: 0,
    totalChestsOpened: 0,
    totalVoyagesCompleted: 0,
    totalBossesDefeated: 0,
  },
  krakenbreakerUnlocked: true,
  settings: {
    graphicsPreset: 'high',
    resolutionScale: 1.0,
    oceanQuality: 'high',
    shadowQuality: 'high',
    reflectionQuality: 'high',
    particleDensity: 1.0,
    masterVolume: 0.78,
    musicVolume: 0.65,
    ambienceVolume: 0.75,
    combatVolume: 0.85,
    creaturesVolume: 0.85,
    uiVolume: 0.6,
    sfxVolume: 0.85,
    muted: false,
    reduceHorrorSounds: false,
    hudScale: 1.0,
    highContrastText: false,
    screenShakeIntensity: 1.0,
    motionBlur: false,
    cameraSensitivity: 1.0,
    reducedMotion: false,
    helmExponent: 1.35,
    helmDeadZone: 0.08,
    horizontalLookDeg: 90,
    verticalLookDeg: 45,
    aimingSensitivity: 0.65,
    cameraReturnMode: 'gentle',
    invertY: false,
    controlScale: 1.0,
    mirroredControls: false,
    hapticsEnabled: true,
    holdToRepeatFire: false,
    performanceMode: 'auto',
  },
};

export class GameStateManager {
  public data: SaveData;

  constructor() {
    this.data = this.load();
  }

  public load(): SaveData {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return structuredClone(DEFAULT_SAVE);
      const parsed = JSON.parse(raw) as Partial<SaveData>;

      const validShipIds = Object.keys(SHIP_CATALOG) as ShipId[];
      const ownedShips = Array.isArray(parsed.ownedShips)
        ? parsed.ownedShips.filter((id): id is ShipId => validShipIds.includes(id))
        : ['black_gale' as ShipId];
      if (!ownedShips.includes('black_gale')) ownedShips.unshift('black_gale');

      const equippedShip =
        parsed.equippedShip && ownedShips.includes(parsed.equippedShip)
          ? parsed.equippedShip
          : 'black_gale';

      const migrated: SaveData = {
        ...structuredClone(DEFAULT_SAVE),
        ...parsed,
        version: CURRENT_SAVE_VERSION,
        gold: typeof parsed.gold === 'number' && parsed.gold >= 0 ? Math.floor(parsed.gold) : DEFAULT_SAVE.gold,
        emeralds:
          typeof parsed.emeralds === 'number' && parsed.emeralds >= 0
            ? Math.floor(parsed.emeralds)
            : DEFAULT_SAVE.emeralds,
        relics:
          typeof parsed.relics === 'number' && parsed.relics >= 0
            ? Math.floor(parsed.relics)
            : DEFAULT_SAVE.relics,
        highestUnlockedLevel:
          typeof parsed.highestUnlockedLevel === 'number'
            ? Math.max(1, Math.min(120, Math.floor(parsed.highestUnlockedLevel)))
            : DEFAULT_SAVE.highestUnlockedLevel,
        currentLevel:
          typeof parsed.currentLevel === 'number'
            ? Math.max(1, Math.min(120, Math.floor(parsed.currentLevel)))
            : DEFAULT_SAVE.currentLevel,
        processedVoyageIds: Array.isArray(parsed.processedVoyageIds) ? parsed.processedVoyageIds : [],
        ownedShips,
        equippedShip,
        upgrades: { ...DEFAULT_SAVE.upgrades, ...(parsed.upgrades || {}) },
        customization: {
          ...DEFAULT_SAVE.customization,
          ...(parsed.customization || {}),
          unlockedCosmetics: Array.isArray(parsed.customization?.unlockedCosmetics)
            ? Array.from(new Set([...DEFAULT_SAVE.customization.unlockedCosmetics, ...parsed.customization.unlockedCosmetics]))
            : [...DEFAULT_SAVE.customization.unlockedCosmetics],
        },
        inventory: { ...(parsed.inventory || {}) },
        achievements: Array.isArray(parsed.achievements) ? Array.from(new Set(parsed.achievements)) : [],
        transactionHistory: Array.isArray(parsed.transactionHistory) ? parsed.transactionHistory.slice(-200) : [],
        collectionStats: { ...DEFAULT_SAVE.collectionStats, ...(parsed.collectionStats || {}) },
        settings: { ...DEFAULT_SAVE.settings, ...(parsed.settings || {}) },
        completedLevels: { ...(parsed.completedLevels || {}) },
      };
      return migrated;
    } catch {
      return structuredClone(DEFAULT_SAVE);
    }
  }

  public save(): void {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.data));
    } catch {
      // Storage unavailable
    }
  }

  public resetCampaign(): void {
    const keepSettings = structuredClone(this.data.settings);
    this.data = structuredClone(DEFAULT_SAVE);
    this.data.settings = keepSettings;
    this.save();
  }

  public createVoyageId(levelId: number): string {
    return `v_${levelId}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }

  public getUpgradeCost(key: UpgradeKey): number {
    const lvl = this.data.upgrades[key] || 0;
    return 120 + lvl * 140;
  }

  public getGameplayBonuses() {
    const u = this.data.upgrades;
    const ship = SHIP_CATALOG[this.data.equippedShip] || SHIP_CATALOG.black_gale;
    return {
      shipDef: ship,
      flagshipMaxHp: ship.baseHull + u.hullIntegrity * 25,
      escortMaxHp: 100 + u.escortProtection * 25,
      maxSpeed: ship.maxSpeed * (1 + u.shipSpeed * 0.07),
      speedMult: (ship.maxSpeed / 19.5) * (1 + u.shipSpeed * 0.07),
      accelMult: 1 + u.acceleration * 0.1,
      turnSpeed: ship.turnSpeed * (1 + u.turnRate * 0.08),
      cannonDamageMult: ship.cannonDamageBonus * (1 + u.cannonPower * 0.16),
      harpoonDamageMult: 1 + u.harpoonPower * 0.18,
      missileMaxAmmo: 4 + u.missileCapacity * 2,
      reloadMult: Math.max(0.55, 1 - u.reloadSpeed * 0.08),
      cargoCapacity: ship.cargoCapacity + u.cargoCapacity * 60,
      collectionRadiusBonus: ship.collectionRadiusBonus + u.collectionRadius * 2.5,
      boostDuration: 2.6 + u.windBoost * 0.55,
    };
  }
}
