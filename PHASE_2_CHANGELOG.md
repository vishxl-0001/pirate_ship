# ABYSSAL WATCH — Phase 2 Changelog

## Newly Created Files
- `src/config/collectibles.ts`: Defined `COLLECTIBLE_CATALOG` across 5 rarities (`common`, `uncommon`, `rare`, `epic`, `legendary`) and 7 collectible types (`gold_doubloon`, `gold_ingot`, `emerald`, `treasure_chest`, `ancient_relic`, `ship_blueprint`, `kraken_pearl`).
- `src/config/ships.ts`: Defined `SHIP_CATALOG` with 5 unlockable vessels (`black_gale`, `sea_wolf`, `iron_corsair`, `emerald_siren`, `leviathans_bane`) and distinct hull, speed, turn, cargo, magnet radius, and cannon damage stats.
- `src/economy/EconomyManager.ts`: Centralized integer currency manager (`gold`, `emeralds`, `relics`), `VoyageCargo` tracking, idempotent `finalizeVoyageVictory()` and `finalizeVoyageDefeat()` (25% ordinary gold salvage), ship/cosmetic/upgrade transactions, transaction history ledger, and 8 achievements.
- `src/inventory/InventoryManager.ts`: Permanent inventory reader for discovered items and quantities.
- `src/collectibles/CollectibleSystem.ts`: Procedural 3D PBR collectible models (`createCollectibleMesh`), ocean wave floating, magnetic pull, chest lid opening animation, particle bursts, audio triggers, and duplicate-ID rejection.
- `src/collectibles/TreasureSpawner.ts`: Seeded `mulberry32` spawner placing Safe Route coin trails, Dangerous Route flanking chests/emeralds, and Hidden Route relics/blueprints.
- `src/ui/Treasury.ts`: **The Captain's Treasury** screen with collectible cards, achievement grid, and live rotating 3D WebGL item inspector.

## Modified Files
- `src/state/GameState.ts`: Upgraded save schema to `version: 4` with `emeralds`, `relics`, `ownedShips`, `equippedShip`, 12 functional `upgrades`, `inventory`, `achievements`, `transactionHistory`, and `collectionStats`, migrating v2/v3 saves cleanly.
- `src/ui/Shipyard.ts`: Redesigned with `Fleet (5 Ships)`, `Upgrades (12)` (showing `current → next` stats), and `Hull, Sails & Gear` (permanent purchase + free re-equip of owned cosmetics).
- `src/ui/MainMenu.ts`: Added `Captain's Treasury` navigation button.
- `src/ui/HUD.ts`: Added live Voyage Cargo bar (`Gold`, `Emeralds`, `Relics`), pickup toast notifications, and treasure blips on the minimap.
- `src/ui/EndScreens.ts`: Updated Victory and Defeat screens with cargo secured/salvaged breakdown and `Next Voyage`, `Shipyard`, `View Treasury`, and `Replay Voyage` buttons.
- `src/audio/AudioManager.ts`: Added `playCoinPickup()`, `playEmeraldPickup()`, `playChestOpen()`, `playRelicPickup()`, `playUnlockPurchase()`, and `playAchievement()`.
- `src/entities/PirateShip.ts`: Wired `maxSpeedStat`, `turnSpeedStat`, and `accelMultStat` from `SHIP_CATALOG` and upgrades.
- `src/main.ts`: Integrated `EconomyManager`, `InventoryManager`, `CollectibleSystem`, `TreasureSpawner`, `TreasuryScreen`, and boss `kraken_pearl` drops.

## Known Limitations & Missing Assets
- **Missing External 3D Models:** 0 external `.glb`/`.gltf` files exist for collectibles or the 5 ship hulls; all 7 collectibles and 5 ship variants use procedural Three.js PBR meshes.
- **Live Gameplay Screenshot Note:** In `run_phase2_tests.mjs`, `p2_gameplay_rear.png` captured the Main Menu before the `#mm-continue` transition completed; `p2_treasury.png` and `p2_shipyard_fleet.png` verified the new Treasury and 5-ship Shipyard UIs directly.
