# ABYSSAL WATCH — Phase 3 Report & Honest Reference Comparison

## 1. Tooling & Asset Availability (Explicit Gap Report)
- **Blender Availability:** `blender` is **not installed** on this Linux host (`which blender` returned none).
- **External GLB/GLTF Assets:** **0 external `.glb`/`.gltf` models** exist in the project or in `Abyssal-Watch-Phase-3.zip`. `src/assets/ModelLoader.ts` (`GLTFLoader`) is integrated and probes `./models/black_gale.glb` and `./models/kraken.glb`, falling back explicitly to our high-detail procedural Three.js stand-in meshes.
- **No Skeletal Rigs / AnimationClips:** Because Blender and external `.glb` hero assets are absent, ships and sea creatures use procedural vertex/joint animation rather than `AnimationMixer` skeletal clips.

## 2. Implemented Visual Upgrades (Matching Reference Direction)
1. **Black Gale Hero Stand-In (`src/entities/PirateShip.ts`, `src/rendering/ProceduralTextures.ts`)**
   - Added **5 recessed diamond-mullioned amber stern windows** (`sternWindowMap`) with brass pilasters and under-gallery corbels.
   - Added carved architrave and **3D Brass Compass Rose** emblem above the stern windows (`04-black-gale.png`).
   - Added **caged octagonal brass oil lanterns**, quarterdeck **grate hatch**, **binnacle pedestal**, **distinct figurehead silhouettes** (`brass_siren`, `iron_kraken`, `golden_dragon`), and named attachment sockets (`sockets.bowSpray`, `sternPort`, `sternStarboard`, `helm`, `flag`, `figurehead`).
   - Added near-black tarred lower hull gradient (`woodDiffuse`) and broad roughness variation (`woodRoughness`).
2. **Kraken Anatomy & Skin (`src/entities/SeaMonsters.ts`, `src/rendering/ProceduralTextures.ts`)**
   - Added mottled crimson-burgundy skin with pale scars (`krakenSkin`, `krakenNormal`) and **horizontal slit amber-gold eyes** (`krakenEye`) matching `05-kraken.png`.
   - Upgraded the 8 tentacles with paired rows of **concave cream-white sucker rings** (`TorusGeometry`) decreasing toward each tip.
3. **Eroded Cliffs & Lighthouse Landmark (`src/world/SkyWeatherSystem.ts`)**
   - Replaced cone islands with multi-tiered irregular basalt cliff formations, wet dark lower rock, and a stone coastal lighthouse with a glowing lantern beacon.
4. **Wireframe Inspection (`F4`) & `ModelLoader` (`src/main.ts`, `src/assets/ModelLoader.ts`)**
   - Added `F4` wireframe toggle in dev mode (`05_wireframe_stern.png`).

## 3. Honest Comparison Against Reference Sheets
- **01-stern.png & 04-black-gale.png vs. Runtime (`01_rear_view.png`, `04_stern_closeup.png`):**
  - *Matched:* Rear framing with both escorts visible, 5 diamond-mullioned stern windows, brass compass rose, twin caged lanterns, billowing stitched sails, curved wakes, and eroded cliffs.
  - *Remaining Gap:* Procedural Three.js geometry lacks sculpted baroque wood reliefs, deck crew characters, and fine rope blocks/belaying pins visible in the pre-rendered reference art.
- **02-cutaway.png vs. Runtime (`02_side_cutaway.png`):**
  - *Matched:* Live Z-rotated cutaway revealing the mottled crimson Kraken with horizontal-pupil eyes and suction-cup arms underwater.
  - *Remaining Gap:* At `0.1–0.76 FPS` in headless SwiftShader, the 1.8s wait captured the camera mid-lerp between Rear and Side views.
- **03-aerial.png vs. Runtime (`03_aerial_view.png`):**
  - *Matched:* 3-ship fleet turning in formation, waves, and horizon landmarks.
  - *Remaining Gap:* Rain streaks and whirlpool contrast are subtler than in `03-aerial.png`.
- **Diagnostics Note:** `DEV_OVERLAY_SAMPLE.txt` reported `Draw Calls: 1 | Triangles: 1` because `EffectComposer`'s final `OutputPass` full-screen quad resets `renderer.info.render` at the end of each frame.
