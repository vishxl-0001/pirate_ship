# ABYSSAL WATCH — Phase 1 Changelog

## Summary of Foundational Fixes
1. **Unrestricted 360-Degree Ship Navigation (`src/entities/PirateShip.ts`)**
   - Removed the `[-0.75, 0.75]` radian heading clamp.
   - Normalized `heading` to `[0, 2π)` via `NavigationSystem.wrapRadians()`.
   - Added adjustable sailing throttle (`W` increases speed, `S` reduces speed down to `0` or `-0.25` reverse), speed-dependent turning inertia, and leeway/drift (`velocityHeading` lagging `heading`).
   - Wired `speedUpgradeMult` from `GameStateManager.getGameplayBonuses()` directly into physical ship speed.

2. **World-Space Navigation System & Minimap (`src/navigation/NavigationSystem.ts`, `src/ui/HUD.ts`)**
   - Created `NavigationSystem` tracking world `(x, z)`, `headingDeg` (`0..359`), `speed`, `totalDistanceTraveled`, `destinationPos`, `remainingDistance`, `bearingDeg`, and `outOfBounds`.
   - Updated the HUD bottom-left minimap to render player heading, escort positions, gold destination diamond beacon, and enemy blips.
   - Separated `remainingObjectiveDistance` (`m to Dest`) from `totalDistanceTraveled` (`Traveled km`) in the top-center HUD.

3. **Destination-Based Victory & Finish-Line Crossing (`src/config/levels.ts`, `src/main.ts`)**
   - Removed artificial `distanceMeters += dxMoved * 2.4 * bonuses.speedMult`.
   - Extended `LevelConfig` with `startPosition`, `startHeadingRad`, `destinationPosition`, `arrivalRadius`, `finishLineWidth`, and `navigationBounds`.
   - Added `NavigationSystem.hasReachedDestination()` using segment-intersection against the finish line with forward-normal direction check (`dotForward > 0`), plus boss-defeat requirement on boss levels and alive-flagship requirement.
   - Added 3D twin-buoy destination beacons in the ocean scene.

4. **Local-Space 360-Degree Fleet Formation (`src/main.ts`)**
   - Transformed escort formation offsets into the flagship's local heading coordinate frame.
   - Added shortest-angle rotation (`NavigationSystem.shortestAngleDiff`) and soft ship-to-ship separation to prevent overlap.

5. **360-Degree Camera & Cutaway Plane Compatibility (`src/camera/CameraController.ts`, `src/world/OceanSystem.ts`)**
   - Replaced fixed `+Z` cutaway (`vWorldPos.z > uCutawayZ`) with arbitrary plane clipping (`dot(vWorldPos.xz - uCutawayOrigin, uCutawayNormal) > 0.0`).
   - Updated Rear, Side Cutaway, and Tactical cameras to orient dynamically around the fleet's live 360-degree heading.

6. **Balanced Monster Combat & Hull Upgrades (`src/entities/SeaMonsters.ts`)**
   - Replaced instant-kill `ship.takeDamage(ship.maxHp)` with species-specific damage (`18..45`), `retreating` recovery state (`2.6–2.8s`), and timed kraken/leviathan grapple attempts.

7. **Idempotent Victory & Save Migration (`src/state/GameState.ts`)**
   - Added `version: 3` save migration, unique `voyageId` per attempt, `processedVoyageIds` idempotency guard, first-clear vs. repeat-clear reward scaling, and upgrade key/gold validation.

8. **Ship Departure Audio & Cleanup (`src/audio/AudioManager.ts`, `src/ui/DebugOverlay.ts`)**
   - Added `playDepartureSequence()` (anchor chain clinks + deep maritime horn) triggered once per voyage.
   - Added geometry/material disposal on defeated/cleared monsters and shockwaves.
   - Added dev-only `DebugOverlay` (`F3` in `import.meta.env.DEV`).
