import { COLLECTIBLE_CATALOG, CollectibleDef, CollectibleType } from '../config/collectibles';
import { GameStateManager } from '../state/GameState';

export interface InventoryItemView {
  def: CollectibleDef;
  count: number;
  discovered: boolean;
  firstDiscoveredAt: number | null;
}

export class InventoryManager {
  constructor(private state: GameStateManager) {}

  public getAllItems(): InventoryItemView[] {
    return (Object.keys(COLLECTIBLE_CATALOG) as CollectibleType[]).map((type) => {
      const def = COLLECTIBLE_CATALOG[type];
      const entry = this.state.data.inventory[type];
      return {
        def,
        count: entry?.count || 0,
        discovered: Boolean(entry && entry.count > 0),
        firstDiscoveredAt: entry?.firstDiscoveredAt || null,
      };
    });
  }

  public getQuantity(type: CollectibleType): number {
    return this.state.data.inventory[type]?.count || 0;
  }
}
