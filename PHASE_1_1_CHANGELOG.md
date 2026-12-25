# ABYSSAL WATCH — Phase 1.1 Independent Audit Corrections

## Specific Corrections Applied
1. **Strict Finish-Line Crossing (`src/navigation/NavigationSystem.ts`)**
   - Removed the `remainingDistance <= arrivalRadius` fallback trigger.
   - `hasReachedDestination()` now requires `dotForward > 1e-6` along `finishNormal` AND segment intersection between `(prevWorldX, prevWorldZ) -> (worldX, worldZ)` and `(finishLineA -> finishLineB)`.

2. **True 3D World-Space Directional Velocity (`src/entities/PirateShip.ts`, `src/entities/SeaMonsters.ts`, `src/combat/CombatSystem.ts`, `src/world/SkyWeatherSystem.ts`)**
   - Added `velX` and `velZ` to `PirateShip` computed from `velocityHeading` and `speed`.
   - Updated `SeaMonsters.ts` (`retreating`, `swimming`, `approaching`, `telegraphing`, `attacking`) to use `ship.velX` and `ship.velZ` instead of adding `ship.speed` to `m.position.x`.
   - Updated `CombatSystem.dropDepthCharge()` to use `flagship.velX` / `flagship.velZ` and heading-aligned stern offset.
   - Updated `SkyWeatherSystem.ts` island streaming to respawn islands at a 360° perimeter around `fleetCenter` instead of assuming `+X` travel.

3. **Exact Boss Entity Tracking (`src/main.ts`)**
   - Added `bossEntityId` when spawning the mandatory boss encounter and tracked `bossDefeated` strictly against that exact entity ID, so ordinary monsters of the same species no longer block victory.

4. **Unbounded Persistent Reward Transaction IDs (`src/state/GameState.ts`)**
   - Removed the 100-item `.slice(-100)` / `.shift()` cap on `processedVoyageIds` so duplicate victory submissions remain rejected after 101+ subsequent transactions.

5. **Full Ship Reset & Natural Ocean Boundaries (`src/entities/PirateShip.ts`, `src/main.ts`)**
   - Added `PirateShip.resetNavigationState()` resetting `heading`, `velocityHeading`, `steerVelocity`, `targetThrottle`, `speed`, `velX`, `velZ`, `hullGroup` transform, and `wake.reset()`.
   - Cleared `this.keys` in `startVoyage()`.
   - Enforced `this.nav.outOfBounds` with gentle rudder and current guidance back toward the charted region center.

6. **Campaign Distance Progression (`src/config/levels.ts`)**
   - Fixed the Level 3 (820m) → Level 4 (585m) regression; Level 4+ now scales monotonically from `850m` up to `2650m` (`850 + min(1800, (id - 4) * 45)`).

7. **Audio Lifecycle & Optional Recorded Assets (`src/audio/AudioManager.ts`, `src/main.ts`)**
   - Explicitly called `this.sound.setPaused(false)` in `startVoyage()` and menu transitions so restarting while paused always resumes audio.
   - Added optional asset preloading for `anchor-chain.wav`, `hull-creak.wav`, `sail-raise.wav`, `rope-tension.wav`, `departure-horn.wav`, and `hull-waves.wav` (not included in repo; falls back to procedural audio when absent).

8. **Raw Unclamped FPS / Frame Time (`src/main.ts`)**
   - Measured `rawFrameTimeMs` from unclamped `rawDt` for `DebugOverlay` while keeping `dt = Math.min(0.05, rawDt)` strictly for physics stability.

## Honest Disclosure of Limitations
- Hardware-accelerated GPU browser FPS (e.g., RTX 3050) was **not** measured on this host (tested in headless Chromium SwiftShader).
- `TEST_10_flagship_destroyed_and_boss_id` was verified in code (`src/main.ts:703, 734, 803-808`) rather than triggered in a full live 3D playthrough.
- Recorded departure `.wav` files (`anchor-chain.wav`, etc.) are supported by `AudioManager` loader hooks but are not present in `public/audio/`.
