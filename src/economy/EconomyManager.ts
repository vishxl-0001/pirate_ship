import { CollectibleType } from '../config/collectibles';
import { SHIP_CATALOG, ShipId } from '../config/ships';
import { GameStateManager, UpgradeKey } from '../state/GameState';

export interface VoyageCargo {
  gold: number;
  emeralds: number;
  relics: number;
  items: Partial<Record<CollectibleType, number>>;
  collectedEntityIds: string[];
}

export interface AchievementDef {
  id: string;
  name: string;
  description: string;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first_voyage', name: 'Sea Legs', description: 'Complete your first voyage.' },
  { id: 'first_treasure', name: 'Plunderer', description: 'Collect your first ocean treasure.' },
  { id: 'first_emerald', name: 'Deep Gem', description: 'Discover an Abyssal Emerald.' },
  { id: 'gold_100', name: 'Full Chest', description: 'Collect 100 Gold across voyages.' },
  { id: 'first_boss', name: 'Leviathan Slayer', description: 'Defeat a regional sea monster boss.' },
  { id: 'first_ship', name: 'Fleet Admiral', description: 'Unlock a new vessel in the Shipyard.' },
  { id: 'ten_voyages', name: 'Master Navigator', description: 'Complete 10 voyages.' },
  { id: 'full_fleet', name: 'Not One Lost', description: 'Complete a voyage with all 3 ships surviving.' },
];

export const COSMETIC_CATALOG: Record<
  string,
  { category: 'sailColor' | 'flagStyle' | 'hullDesign' | 'lanternStyle' | 'figurehead'; name: string; costGold: number; costEmeralds: number }
> = {
  canvas: { category: 'sailColor', name: 'Weathered Canvas', costGold: 0, costEmeralds: 0 },
  obsidian: { category: 'sailColor', name: 'Obsidian Black', costGold: 120, costEmeralds: 0 },
  crimson: { category: 'sailColor', name: 'Crimson Corsair', costGold: 140, costEmeralds: 1 },
  emerald: { category: 'sailColor', name: 'Emerald Siren', costGold: 160, costEmeralds: 2 },
  jolly_roger: { category: 'flagStyle', name: 'Jolly Roger', costGold: 0, costEmeralds: 0 },
  kraken_crest: { category: 'flagStyle', name: 'Kraken Crest', costGold: 110, costEmeralds: 1 },
  golden_compass: { category: 'flagStyle', name: 'Golden Compass', costGold: 150, costEmeralds: 1 },
  dark_oak: { category: 'hullDesign', name: 'Dark Weathered Oak', costGold: 0, costEmeralds: 0 },
  ebony_tar: { category: 'hullDesign', name: 'Ebony Pitch & Tar', costGold: 140, costEmeralds: 0 },
  gilded_royal: { category: 'hullDesign', name: 'Gilded Royal Oak', costGold: 220, costEmeralds: 2 },
  amber: { category: 'lanternStyle', name: 'Warm Amber Oil', costGold: 0, costEmeralds: 0 },
  abyssal_teal: { category: 'lanternStyle', name: 'Abyssal Teal Flame', costGold: 90, costEmeralds: 1 },
  crimson_flame: { category: 'lanternStyle', name: 'Blood Crimson', costGold: 110, costEmeralds: 1 },
  brass_siren: { category: 'figurehead', name: 'Brass Siren', costGold: 0, costEmeralds: 0 },
  iron_kraken: { category: 'figurehead', name: 'Iron Kraken', costGold: 130, costEmeralds: 1 },
  golden_dragon: { category: 'figurehead', name: 'Golden Dragon', costGold: 240, costEmeralds: 2 },
};

export const SALVAGE_GOLD_RATIO = 0.25;

export class EconomyManager {
  public cargo: VoyageCargo = this.createEmptyCargo();

  constructor(private state: GameStateManager) {}

  public createEmptyCargo(): VoyageCargo {
    return { gold: 0, emeralds: 0, relics: 0, items: {}, collectedEntityIds: [] };
  }

  public resetCargo(): void {
    this.cargo = this.createEmptyCargo();
  }

  public addCargoPickup(
    entityId: string,
    type: CollectibleType,
    gold: number,
    emeralds: number,
    relics: number,
    maxGoldCapacity?: number
  ): { accepted: boolean; reason?: 'duplicate' | 'hold_full'; newlyUnlockedAchievements: string[] } {
    if (this.cargo.collectedEntityIds.includes(entityId)) {
      return { accepted: false, reason: 'duplicate', newlyUnlockedAchievements: [] };
    }
    const cleanGold = Math.max(0, Math.floor(gold));
    if (
      cleanGold > 0 &&
      typeof maxGoldCapacity === 'number' &&
      this.cargo.gold + cleanGold > maxGoldCapacity
    ) {
      return { accepted: false, reason: 'hold_full', newlyUnlockedAchievements: [] };
    }
    this.cargo.collectedEntityIds.push(entityId);
    this.cargo.gold += cleanGold;
    this.cargo.emeralds += Math.max(0, Math.floor(emeralds));
    this.cargo.relics += Math.max(0, Math.floor(relics));
    this.cargo.items[type] = (this.cargo.items[type] || 0) + 1;

    const unlocked: string[] = [];
    if (this.unlockAchievement('first_treasure')) unlocked.push('first_treasure');
    if (emeralds > 0 && this.unlockAchievement('first_emerald')) unlocked.push('first_emerald');
    return { accepted: true, newlyUnlockedAchievements: unlocked };
  }

  public canAfford(goldCost: number, emeraldCost = 0, relicCost = 0): boolean {
    return (
      this.state.data.gold >= goldCost &&
      this.state.data.emeralds >= emeraldCost &&
      this.state.data.relics >= relicCost
    );
  }

  public credit(gold: number, emeralds: number, relics: number, reason: string): boolean {
    const g = Math.floor(gold);
    const e = Math.floor(emeralds);
    const r = Math.floor(relics);
    if (g < 0 || e < 0 || r < 0) return false;
    this.state.data.gold += g;
    this.state.data.emeralds += e;
    this.state.data.relics += r;
    this.recordTx('credit', g, e, r, reason);
    this.state.save();
    return true;
  }

  public debit(gold: number, emeralds: number, relics: number, reason: string): boolean {
    const g = Math.floor(gold);
    const e = Math.floor(emeralds);
    const r = Math.floor(relics);
    if (g < 0 || e < 0 || r < 0 || !this.canAfford(g, e, r)) return false;
    this.state.data.gold -= g;
    this.state.data.emeralds -= e;
    this.state.data.relics -= r;
    this.recordTx('debit', -g, -e, -r, reason);
    this.state.save();
    return true;
  }

  public purchaseUpgrade(key: UpgradeKey): boolean {
    if (!(key in this.state.data.upgrades)) return false;
    const lvl = this.state.data.upgrades[key] || 0;
    if (lvl >= 5) return false;
    const cost = this.state.getUpgradeCost(key);
    if (!this.debit(cost, 0, 0, `Upgrade: ${key} rank ${lvl + 1}`)) return false;
    this.state.data.upgrades[key] = lvl + 1;
    this.state.save();
    return true;
  }

  public purchaseOrEquipShip(shipId: ShipId): { ok: boolean; action: 'equipped' | 'purchased' | 'failed' } {
    const def = SHIP_CATALOG[shipId];
    if (!def) return { ok: false, action: 'failed' };

    if (this.state.data.ownedShips.includes(shipId)) {
      this.state.data.equippedShip = shipId;
      this.state.save();
      return { ok: true, action: 'equipped' };
    }

    if (!this.debit(def.costGold, def.costEmeralds, def.costRelics, `Unlock Ship: ${def.name}`)) {
      return { ok: false, action: 'failed' };
    }

    this.state.data.ownedShips.push(shipId);
    this.state.data.equippedShip = shipId;
    this.unlockAchievement('first_ship');
    this.state.save();
    return { ok: true, action: 'purchased' };
  }

  public purchaseOrEquipCosmetic(cosmeticId: string): { ok: boolean; action: 'equipped' | 'purchased' | 'failed' } {
    const def = COSMETIC_CATALOG[cosmeticId];
    if (!def) return { ok: false, action: 'failed' };

    const alreadyOwned = this.state.data.customization.unlockedCosmetics.includes(cosmeticId);
    if (!alreadyOwned) {
      if (!this.debit(def.costGold, def.costEmeralds, 0, `Cosmetic: ${def.name}`)) {
        return { ok: false, action: 'failed' };
      }
      this.state.data.customization.unlockedCosmetics.push(cosmeticId);
    }

    const equipValue = cosmeticId === 'crimson_flame' ? 'crimson' : cosmeticId;
    (this.state.data.customization as unknown as Record<string, unknown>)[def.category] = equipValue;
    this.state.save();
    return { ok: true, action: alreadyOwned ? 'equipped' : 'purchased' };
  }

  public finalizeVoyageVictory(
    voyageId: string,
    levelId: number,
    stars: number,
    timeSec: number,
    score: number,
    baseRewardGold: number,
    enemiesDefeated: number,
    bossDefeated: boolean,
    allShipsSurvived: boolean
  ): {
    duplicateRejected: boolean;
    missionGold: number;
    cargoGold: number;
    totalGoldCredited: number;
    emeraldsCredited: number;
    relicsCredited: number;
    newlyUnlockedAchievements: string[];
  } {
    if (this.state.data.processedVoyageIds.includes(voyageId)) {
      return {
        duplicateRejected: true,
        missionGold: 0,
        cargoGold: 0,
        totalGoldCredited: 0,
        emeraldsCredited: 0,
        relicsCredited: 0,
        newlyUnlockedAchievements: [],
      };
    }

    this.state.data.processedVoyageIds.push(voyageId);

    const prev = this.state.data.completedLevels[levelId];
    const isFirstClear = !prev;
    const baseGold = isFirstClear ? baseRewardGold : Math.round(baseRewardGold * 0.35);
    const starBonus = (stars - 1) * (isFirstClear ? 50 : 20);
    const enemyGold = enemiesDefeated * 20;
    const missionGold = baseGold + starBonus + enemyGold;

    const cargoGold = this.cargo.gold;
    const totalGold = missionGold + cargoGold;
    const emeraldsCredited = this.cargo.emeralds;
    const relicsCredited = this.cargo.relics;

    this.state.data.gold += totalGold;
    this.state.data.emeralds += emeraldsCredited;
    this.state.data.relics += relicsCredited;

    // Transfer collected items into permanent inventory
    for (const [k, qty] of Object.entries(this.cargo.items)) {
      const type = k as CollectibleType;
      const count = qty || 0;
      if (count <= 0) continue;
      const existing = this.state.data.inventory[type];
      this.state.data.inventory[type] = {
        count: (existing?.count || 0) + count,
        firstDiscoveredAt: existing?.firstDiscoveredAt || Date.now(),
      };
      if (type === 'treasure_chest') {
        this.state.data.collectionStats.totalChestsOpened += count;
      }
    }

    this.state.data.collectionStats.totalGoldCollected += totalGold;
    this.state.data.collectionStats.totalEmeraldsCollected += emeraldsCredited;
    this.state.data.collectionStats.totalRelicsDiscovered += relicsCredited;
    this.state.data.collectionStats.totalVoyagesCompleted += 1;
    if (bossDefeated) this.state.data.collectionStats.totalBossesDefeated += 1;

    if (!prev) {
      this.state.data.completedLevels[levelId] = { stars, bestTimeSec: timeSec, bestScore: score };
    } else {
      prev.stars = Math.max(prev.stars, stars);
      prev.bestTimeSec = Math.min(prev.bestTimeSec, timeSec);
      prev.bestScore = Math.max(prev.bestScore, score);
    }
    if (levelId >= this.state.data.highestUnlockedLevel && levelId < 120) {
      this.state.data.highestUnlockedLevel = levelId + 1;
    }
    this.state.data.currentLevel = Math.min(120, levelId + 1);

    const newlyUnlocked: string[] = [];
    if (this.unlockAchievement('first_voyage')) newlyUnlocked.push('first_voyage');
    if (this.state.data.collectionStats.totalGoldCollected >= 100 && this.unlockAchievement('gold_100')) {
      newlyUnlocked.push('gold_100');
    }
    if (bossDefeated && this.unlockAchievement('first_boss')) newlyUnlocked.push('first_boss');
    if (allShipsSurvived && this.unlockAchievement('full_fleet')) newlyUnlocked.push('full_fleet');
    if (this.state.data.collectionStats.totalVoyagesCompleted >= 10 && this.unlockAchievement('ten_voyages')) {
      newlyUnlocked.push('ten_voyages');
    }

    this.recordTx('voyage_victory', totalGold, emeraldsCredited, relicsCredited, `Voyage ${levelId} complete`);
    this.state.save();

    return {
      duplicateRejected: false,
      missionGold,
      cargoGold,
      totalGoldCredited: totalGold,
      emeraldsCredited,
      relicsCredited,
      newlyUnlockedAchievements: newlyUnlocked,
    };
  }

  public finalizeVoyageDefeat(voyageId: string, levelId: number): {
    salvagedGold: number;
    lostGold: number;
    lostEmeralds: number;
    lostRelics: number;
  } {
    if (this.state.data.processedVoyageIds.includes(voyageId)) {
      return { salvagedGold: 0, lostGold: 0, lostEmeralds: 0, lostRelics: 0 };
    }
    this.state.data.processedVoyageIds.push(voyageId);

    const salvagedGold = Math.floor(this.cargo.gold * SALVAGE_GOLD_RATIO);
    const lostGold = Math.max(0, this.cargo.gold - salvagedGold);
    const lostEmeralds = this.cargo.emeralds;
    const lostRelics = this.cargo.relics;

    if (salvagedGold > 0) {
      this.state.data.gold += salvagedGold;
      this.state.data.collectionStats.totalGoldCollected += salvagedGold;
      this.recordTx('voyage_salvage', salvagedGold, 0, 0, `Salvage from Voyage ${levelId}`);
    }
    this.state.save();

    return { salvagedGold, lostGold, lostEmeralds, lostRelics };
  }

  private unlockAchievement(id: string): boolean {
    if (this.state.data.achievements.includes(id)) return false;
    this.state.data.achievements.push(id);
    return true;
  }

  private recordTx(
    kind: TransactionRecordKind,
    goldDelta: number,
    emeraldDelta: number,
    relicDelta: number,
    reason: string
  ): void {
    this.state.data.transactionHistory.push({
      id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
      kind,
      goldDelta,
      emeraldDelta,
      relicDelta,
      reason,
    });
    if (this.state.data.transactionHistory.length > 200) {
      this.state.data.transactionHistory.shift();
    }
  }
}

type TransactionRecordKind = 'credit' | 'debit' | 'voyage_victory' | 'voyage_salvage';
