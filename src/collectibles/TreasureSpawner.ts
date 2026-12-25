import { LevelConfig } from '../types/game';
import { CollectibleSystem } from './CollectibleSystem';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministic seeded spawner creating:
 * - Safe Route coin trails
 * - Dangerous flanking chest & emerald routes
 * - Hidden off-axis relic & blueprint discoveries
 */
export class TreasureSpawner {
  public static populateForLevel(
    level: LevelConfig,
    voyageId: string,
    system: CollectibleSystem
  ): void {
    const rand = mulberry32(level.id * 7919 + 1337);
    const sx = level.startPosition.x;
    const sz = level.startPosition.z;
    const dx = level.destinationPosition.x - sx;
    const dz = level.destinationPosition.z - sz;
    const dist = Math.max(1, Math.hypot(dx, dz));
    const fwdX = dx / dist;
    const fwdZ = dz / dist;
    const sideX = -fwdZ;
    const sideZ = fwdX;

    let idx = 0;

    // 1. Safe Route: curved coin trail along main sailing corridor
    const trailCount = 7 + Math.min(8, Math.floor(level.id / 2));
    for (let i = 1; i <= trailCount; i++) {
      const t = (i / (trailCount + 1)) * 0.88 + 0.06;
      const sway = Math.sin(t * Math.PI * 3) * 14;
      const px = sx + fwdX * dist * t + sideX * sway;
      const pz = sz + fwdZ * dist * t + sideZ * sway;
      system.spawn(`${voyageId}_safe_${idx++}`, voyageId, 'gold_doubloon', px, pz, false);
    }

    // 2. Dangerous Flanking Routes: Emeralds, Gold Ingots & Treasure Chests
    for (const side of [-1, 1]) {
      const flankOffset = side * (55 + rand() * 30);
      const tBase = 0.35 + rand() * 0.35;
      const cx = sx + fwdX * dist * tBase + sideX * flankOffset;
      const cz = sz + fwdZ * dist * tBase + sideZ * flankOffset;

      system.spawn(`${voyageId}_danger_chest_${idx++}`, voyageId, 'treasure_chest', cx, cz, false);
      system.spawn(
        `${voyageId}_danger_em_${idx++}`,
        voyageId,
        'emerald',
        cx + fwdX * 22,
        cz + fwdZ * 22,
        false
      );
      system.spawn(
        `${voyageId}_danger_ing_${idx++}`,
        voyageId,
        'gold_ingot',
        cx - fwdX * 22,
        cz - fwdZ * 22,
        false
      );
    }

    // 3. Hidden Exploration Route (revealed on minimap when approaching)
    const hiddenSide = rand() > 0.5 ? 1 : -1;
    const hx = sx + fwdX * dist * 0.55 + sideX * hiddenSide * 135;
    const hz = sz + fwdZ * dist * 0.55 + sideZ * hiddenSide * 135;
    system.spawn(`${voyageId}_hidden_relic_${idx++}`, voyageId, 'ancient_relic', hx, hz, true);
    system.spawn(
      `${voyageId}_hidden_bp_${idx++}`,
      voyageId,
      'ship_blueprint',
      hx + fwdX * 24,
      hz + fwdZ * 24,
      true
    );
  }
}
