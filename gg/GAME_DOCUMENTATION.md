# Galli Rush 3D — Full Game Documentation

> Open-world 3D Indian city driving & racing game built with **Three.js (`0.170.0`)**, **pure custom CSS**, **Web Audio API**, **ES Modules**, and a **PHP satellite tile caching proxy** featuring a real satellite map of **New Delhi (Connaught Place)**.

---

## 1. Project Overview

| Item | Details |
| :--- | :--- |
| **Directory** | `c:\docker-lamp\htdocs\ALPHA\gg\` |
| **Run URL** | `http://localhost/ALPHA/gg/` (via `docker-lamp` Apache + PHP) |
| **Backup File** | [galli_rush_3d_open_world_indian_city.html](file:///c:/docker-lamp/htdocs/ALPHA/gg/galli_rush_3d_open_world_indian_city.html) (original single-file prototype, kept untouched) |
| **Rendering** | Three.js `0.170.0` (WebGL, PCFSoftShadowMap, anisotropic filtering, `maxPixelRatio: 1.75`) |
| **Audio** | 100% procedural **Web Audio API** (zero external MP3/WAV files) |
| **Satellite Map** | Real **Esri World Imagery** tiles centered on Connaught Place, New Delhi (`28.6315° N, 77.2167° E`, zoom `16`), proxied & disk-cached via PHP |
| **Persistence** | Browser `localStorage` (`galli_rush_3d_edition_v3`) |

> **Important:** Because the modular version uses ES modules (`<script type="module">`) and the PHP tile proxy (`api/tile.php`), open it via `http://localhost/ALPHA/gg/` rather than double-clicking `index.php`.

---

## 2. File Structure

```text
gg/
├── index.php                                  # Main HTML entry, importmap (three@0.170.0), HUD & GALLI_CONFIG
├── api/
│   └── tile.php                               # Safe PHP proxy & disk cache for satellite tiles
├── assets/
│   └── models/                                # Blender GLB/GLTF registry (manifest.json + BLENDER_SPEC.md)
├── cache/
│   └── tiles/                                 # Auto-created cache ({z}_{x}_{y}.jpg)
├── css/
│   └── styles.css                             # Extracted UI, glassmorphism, HUD, touch & animations
├── js/
│   ├── main.js                                # Core game loop, physics, missions, inputs & orchestration
│   ├── config.js                              # Biomes, 36 States/UTs, vehicles, paints, routes, grid
│   ├── storage.js                             # localStorage load/save helper
│   ├── audio.js                               # Procedural AudioSystem (engine, horn, radio, rain, siren)
│   ├── textures.js                            # Shared procedural textures, cache & GPU disposer
│   ├── satellite.js                           # 3x3 Delhi satellite mosaic loader & WebGL texture
│   ├── vehicles.js                            # Sculpted vehicle rigs + non-blocking GLB upgrade hook
│   ├── world.js                               # Sky, clouds, rain, instanced road markings, city & sat ground
│   ├── life.js                                # Spatial-grid NPCs, AI traffic, Zebu cows & Police SUV
│   ├── ui.js                                  # HUD, DPR radar (with Delhi sat underlay), Garage, Modals
│   ├── assets/
│   │   ├── asset-validator.js                 # GLTF scale, ground alignment, poly/tex/node validation
│   │   └── gltf-loader.js                     # Cached GLTFLoader + DRACOLoader with procedural fallback
│   ├── dev/
│   │   └── visual-regression.js               # F8 / ?vr=1 Visual Regression Suite (8 fixed cams & switches)
│   ├── environment/
│   │   ├── buildings.js                       # Multi-plot Indian shop-houses, LODs & roof props
│   │   ├── details.js                         # Central roundabout fountain, flag & highway gantry
│   │   ├── street-furniture.js                # Grounded chai stall, bus stop, signals, signs, bollards
│   │   ├── streetlights.js                    # Shared-geo lamp poles, additive halos & ground pools
│   │   └── vegetation.js                      # Root-flared trees, organic canopies & LODs
│   ├── materials/
│   │   ├── buildings.js                       # PBR facade, shutter & architectural materials
│   │   ├── glass.js                           # Clearcoat tinted automotive glass
│   │   ├── pbr-loader.js                      # Cached Sobel normalMap + roughnessMap PBR generator
│   │   ├── road.js                            # Opaque tiled PBR road & sidewalk materials
│   │   ├── vehicles.js                        # Clearcoat automotive paint, chrome, rims & tires
│   │   └── wet-surfaces.js                    # Puddle reflectivity & monsoon wetness calibration
│   ├── rendering/
│   │   ├── color-grading.js                   # Renderer exposure calibration per mood
│   │   ├── dev-tweakpane.js                   # F4 / Shift+P / ?dev=1 Tweakpane v4 live tuning panel
│   │   ├── hdri-env.js                        # Multi-mood Poly Haven HDRI loader + procedural PMREM fallback
│   │   ├── lighting.js                        # 4-layer lighting + distance-based shadow priority culling
│   │   ├── perf-panel.js                      # F3 / P live FPS, draw calls, triangles & memory monitor
│   │   ├── postprocessing.js                  # EffectComposer (GTAOPass, Bloom, ColorGrading, OutputPass, FXAA)
│   │   ├── quality.js                         # low / medium / high presets (shadows, HDRI, PBR, LOD, pools)
│   │   └── renderer.js                        # WebGLRenderer setup (PCFSoftShadowMap, ACESFilmicToneMapping)
│   ├── shaders/
│   │   ├── neon-sign-shader.js                # Custom GLSL neon border glow & night/sunset sign shader
│   │   ├── puddle-shader.js                   # Shared GLSL puddle mask, Fresnel & raindrop ripple shader
│   │   ├── shader-uniforms.js                 # Global shared shader uniforms & toggle
│   │   ├── water-shader.js                    # Animated GLSL fountain water wave & rim-foam shader
│   │   └── wet-road-shader.js                 # onBeforeCompile wet asphalt puddle & ripple specular shader
│   └── vfx/
│       ├── index.js                           # Unified VFX orchestrator
│       ├── camera-effects.js                  # Dynamic follow camera, drift roll, FOV, shake & victory cam
│       ├── collision.js                       # Impact sparks, tumbling debris & dust bursts
│       ├── drift.js                           # InstancedMesh skid pool + rear-tire smoke & completion burst
│       ├── environment.js                     # Cloud drift, flag wave & tree wind sway
│       ├── nitro.js                           # Exhaust flame cone, plasma trails & taillight streaks
│       ├── particles.js                       # Dual-layer GPU ShaderMaterial particle pool
│       ├── quarks-system.js                   # three.quarks BatchedRenderer VFX + GPU pool fallback
│       ├── vehicle-effects.js                 # Suspension, steering pivots, wheel spin & brake/blinker lights
│       └── weather.js                         # Monsoon rain streaks, thunder flashes & puddle spray
├── tools/
│   └── visual-test.mjs                        # Optional headless Chrome CDP visual regression runner
├── CHANGELOG.md                               # Phase-by-phase upgrade & dependency log
├── GAME_DOCUMENTATION.md                      # This file
├── ARCHITECTURE_DIAGRAMS.md                   # Mermaid architecture & flow diagrams
└── galli_rush_3d_open_world_indian_city.html  # Original single-file backup
```

---

## 3. Core Systems

### 3.1 Real Delhi Satellite Map Integration
- **Source:** Esri World Imagery public tile server (`World_Imagery/MapServer/tile/{z}/{y}/{x}`).
- **Center Coordinates:** Connaught Place, New Delhi — `lat: 28.6315`, `lon: 77.2167`, `zoom: 16`.
- **PHP Proxy (`api/tile.php`):**
  - Strictly validates integer `z` (`10–19`), `x`, and `y` within `(1 << z) - 1` bounds (prevents abuse / path traversal).
  - Checks `cache/tiles/{z}_{x}_{y}.jpg` first (`X-Tile-Cache: HIT`).
  - On cache miss (`X-Tile-Cache: MISS`), downloads via `cURL` (or `file_get_contents` fallback), stores with `LOCK_EX`, and serves with `Cache-Control: public, max-age=2592000`.
  - Eliminates browser CORS tainting so the tiles work cleanly inside both **WebGL textures** and **`<canvas>` radar**.
- **Client Mosaic (`js/satellite.js`):**
  - Fetches a `3×3` grid of `256×256` tiles and stitches them onto an offscreen **`768×768`** canvas.
  - Exposes `getSatelliteTexture()` for the 3D ground plane (`460×460` world units) and `getSatelliteCanvas()` for the circular GTA mini-map radar.
  - When **Delhi (`dl`)** and **`SAT`** are enabled, `applyGroundSatellite()` binds the real satellite mosaic to the outer `460×460` ground plane and the circular GTA radar while keeping streets opaque so directional shadow maps remain crisp.
  - **Offline Fallback:** If fewer than 3 tiles load, the game falls back cleanly to procedural ground/radar colors with zero crashes.

### 3.2 Open-World City & 36 Indian States/UTs (`js/config.js`, `js/world.js`)
- **City Grid:** `7×7` avenues (`ROAD_COORDS = [-144, -96, -48, 0, 48, 96, 144]`), `BLOCK_PITCH = 48`, `ROAD_W = 14`, `LANE_OFF = 3.5`, `WORLD_LIMIT = ±154`.
- **6 Distinct Biomes:** `urban`, `coastal`, `desert`, `himalayan`, `tropical`, `heartland` — each controls sky gradient, fog, ground/road/sidewalk colors, building palette, tree type (`neem`, `palm`, `banyan`, `pine`), lamp tint, and kerb colors.
- **All 28 States + 8 Union Territories (36 total):** Includes state license plate prefixes (`DL`, `MH`, `RJ`, `KL`, etc.), highway numbers (`NH-44`, `NH-48`, `NH-66`, etc.), and mapped biome.
- **Landmarks & Props:**
  - **Central Roundabout** at `(0, 0)` with water fountain & fluttering Indian tricolour flag.
  - **Overhead NH Highway Gantry** displaying state highway & name.
  - **City Hospital**, **Park Plaza**, **Petrol & Chai Hub** (with stall, umbrella, kettle, stool).
  - Multi-part buildings with cached facade + **night emissive window maps**, shop signboards (English + Hindi), rooftop Sintex water tanks, billboards, sagging catenary overhead wires on utility poles, **6 physical speed breakers**, **3 speed camera traps**, reflective puddles with monsoon ripples, parked autos/scooters, and **3 glowing in-world mission pads**.

### 3.3 Dynamic Time of Day & Weather (`js/world.js`)
- **Time Modes (`L`):** `day`, `sunset`, `night`.
  - Updates sky dome vertical gradient, fog distance/color, directional sun/moon light, hemisphere ambient light, additive streetlight halo sprites, ground glow pools, emissive building windows, puddle reflection opacity, and vehicle headlight beam cones.
- **Weather Modes (`M`):** `clear`, `monsoon`.
  - **Monsoon** activates `1,600` falling rain streak lines following the player, periodic **lightning screen flashes + thunder SFX**, expanding puddle ripple rings, darker overcast sky, closer fog, and tire water splash spray + SFX.

### 3.4 Vehicles (`js/vehicles.js`, `js/config.js`)
Each vehicle is a multi-part rig with spinning wheels (`rotation.x`), steerable front wheel pivots (`frontPivots`), body roll/pitch (`bodyTilt`), twin headlights/taillights, brightening brake lights, amber turn blinkers, state-prefix license plates, bumpers/fenders/mirrors/exhausts, volumetric headlight beam cone, optional neon underglow, and ground drop shadow.

| Key | Vehicle | Base Max Speed | Accel | Brake | Turn Rate | Radius |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: |
| `1` | Auto-Rickshaw | `55 km/h` | `30` | `58` | `2.35` | `1.35` |
| `2` | City Scooter | `85 km/h` | `42` | `70` | `2.65` | `0.95` |
| `3` | E-Rickshaw / Toto | `30 km/h` | `22` | `48` | `2.75` | `1.35` |
| `4` | City Hatchback | `140 km/h` | `52` | `84` | `2.05` | `1.72` |
| `5` | Street Bike | `165 km/h` | `68` | `90` | `2.55` | `0.98` |

### 3.5 Physics, Drift, Nitro & FX (`js/main.js`)
- **Hard Speed Caps:** Enforced per vehicle (scaled by `Engine Tune` upgrade level); **Nitro (`Shift + W`)** temporarily boosts cap to `1.25×` while draining nitro bar.
- **Drift Slip-Angle:** Holding `Space` or `Shift` while steering above `20 km/h` separates `velAngle` from `heading`, boosts turn rate (`1.42×`), earns live drift bonus (`₹`), recharges nitro faster (`18/s`), triggers tire screech audio, stamps pooled **skid marks** (`180`-slot ring buffer), and emits pooled **tire smoke particles** (`80`-slot ring buffer).
- **Speed Breakers:** Physical suspension impulse (`suspV = 2.6`) with gravity spring-back.
- **Close Calls:** Passing within `minD + 2.0` of AI traffic above `55 km/h` builds a `×1`–`×5` combo for instant cash (`+₹40 × combo`).
- **Dynamic Camera:** 3 modes (`Chase`, `Close`, `Overhead`), subtle impact shake, dynamic FOV boost at high speed/nitro, and radial edge speed lines.

### 3.6 Living City, AI & Police Heat (`js/life.js`, `js/main.js`)
- **52 Animated NPCs:** Walk along sidewalks with smooth per-axis AABB wall clamping (no teleport popping). Bumping an NPC triggers a dizzy star halo, boing SFX, Hinglish comic speech bubble (`"Arre bhai dekh ke!"`, `"Meri chai gir gayi!"`), and adds Police Heat.
- **18 Autonomous AI Vehicles & Zebu Cows:**
  - AI vehicles brake smoothly for the **player**, **other AI vehicles**, and **cows**.
  - Honk shockwave when stuck behind a cow; 6-second anti-deadlock turnaround.
  - **Zebu cows** feature humps, horns, 4 animated legs, moo SFX, and comic hops when honked at or bumped.
- **Police SUV & Heat Stars (`★`–`★★★`):**
  - Triggered by bumping NPCs or cows.
  - Spawns a flashing red/blue Police Interceptor SUV with siren audio that pursues the player.
  - Escape `> 62` units away for `12s` to evade and earn **`+₹250 CHALLAN EVADED!`**, or clear heat for free in the Garage.

### 3.7 Missions & Live 3D Garage (`js/ui.js`, `js/main.js`)
- **3 In-World Launch Pads** (drive onto slowly `< 18 km/h`):
  - **Cyan `(12, 14)`** → Garage
  - **Gold `(-12, 14)`** → Missions Hub
  - **Orange `(18, 24)`** → Garam Chai Express
- **Missions Hub (`E`):**
  - **Street Races (vs 2 AI Rivals):** *Roundabout Dash* (`₹600`), *NH Express Sprint* (`₹800`), *Bazaar Drift Loop* (`₹1000`).
  - **Time Trial:** Solo 6-gate sprint.
  - **Garam Chai Express:** 4-stop hot chai delivery with live temperature bar (drains over time and drops on crashes).
- **Live 3D Garage (`G`):** Orbiting showcase camera with:
  - **8 Paint Liveries** (`₹0–₹350`, per vehicle).
  - **4 Performance Upgrades** (`Lv 0–3`, `Engine Tune`, `Drift Tires`, `Brakes & Susp`, `Nitro Turbo`).
  - **3 Horn Packs** (`Dual-Tone`, `Air Horn`, `Truck Horn`).
  - **5 Night Underglow Neon Colors** (`₹250`).

### 3.8 Procedural Web Audio (`js/audio.js`)
- Continuous engine oscillator (`sine` for electric Toto, `sawtooth` for fuel vehicles) pitch-mapped to speed ratio.
- Filtered white-noise **tire screech** during drift/hard braking.
- Filtered **monsoon rain** ambience + low rumble **thunder**.
- Alternating police **siren**.
- 2 built-in procedural **radio stations (`R`)**: *Lofi Chai Groove* and *NH Synthwave*.
- One-shot SFX: horns, bump, boing, moo, puddle splash, speed-camera shutter, cash chime.

---

## 4. Controls Reference

| Action | Desktop Key | Mobile Touch |
| :--- | :--- | :--- |
| Drive / Reverse / Steer | `W A S D` or Arrow Keys | `GAS` / `◀` `▶` |
| Firm Brake / Handbrake Drift | `SPACE` | `BRK` |
| Nitro Boost (also drifts while turning) | `SHIFT` | `NOS` |
| Horn / Shockwave | `H` | `📢` |
| Missions Hub | `E` | Top toolbar `🏁` |
| Live 3D Garage | `G` | Top toolbar `🔧` |
| Day / Sunset / Night | `L` | Top toolbar `☀️` |
| Clear / Monsoon Weather | `M` | Top toolbar `🌤️` |
| Camera (Chase / Close / Overhead) | `C` | Top toolbar `C` |
| Radio (Off / Lofi / Synth) | `R` | Top toolbar `🔇` |
| Switch Vehicle | `1` – `5` | Bottom quick-switch dock |
| Toggle Real Delhi Satellite Map | `SAT` button | Top toolbar `🛰️ SAT` |
| Perf Monitor (Dev) | `F3` or `P` | — |
| Tweakpane Tuning Panel (Dev) | `F4` or `Shift + P` (or `?dev=1`) | — |
| Visual Regression Suite (Dev) | `F8` (or `?vr=1`) | — |

---

## 5. Persistence Schema (`localStorage`)

Key: `galli_rush_3d_edition_v3`

| Field | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `stateId` | `string` | `'dl'` | Selected state/UT ID |
| `vehIndex` | `number` | `0` | Active vehicle index (`0–4`) |
| `timeMode` | `string` | `'day'` | `'day'`, `'sunset'`, `'night'` |
| `weather` | `string` | `'clear'` | `'clear'`, `'monsoon'` |
| `satEnabled` | `boolean` | `true` | Delhi satellite ground/radar toggle |
| `cash` | `number` | `650` | Current `₹` wallet balance |
| `ownedPaints` | `Record<vehId, number[]>` | `{ ...: [0] }` | Unlocked paint indices per vehicle |
| `paintChoice` | `Record<vehId, number>` | `{ ...: 0 }` | Equipped paint index per vehicle |
| `upgrades` | `Record<vehId, {eng,tire,brk,nos}>` | all `0` | Upgrade levels (`0–3`) per vehicle |
| `ownedHorns` | `number[]` | `[0]` | Unlocked horn IDs |
| `hornChoice` | `number` | `0` | Equipped horn ID |
| `ownedGlows` | `string[]` | `['off']` | Unlocked underglow IDs |
| `glowChoice` | `string` | `'off'` | Equipped underglow ID |
| `bestTimes` | `Record<string, number>` | `{}` | Reserved for Time Trial records |

---

## 6. Performance, Rendering & Asset Pipeline Strategy

- **Shared Texture & PBR Cache (`js/textures.js`, `js/materials/pbr-loader.js`):** Asphalt, sidewalks, speed-breaker stripes, glow sprites, puddles, signboards, license plates, biome facade pools, and generated Sobel `normalMap` / `roughnessMap` surfaces are cached with `userData.isShared = true`.
- **Safe Disposer (`disposeWorldGroup`):** Rebuilding the city, sky, life, or missions disposes non-shared geometries, `InstancedMesh` buffers, and materials while preserving shared assets.
- **Instancing, LOD & Spatial Grid:**
  - Road dashes, double-yellow centerlines, zebra crossings, inner curbs (`js/world.js`), and `220` drift skid marks (`js/vfx/drift.js`) render via `THREE.InstancedMesh`.
  - City blocks (`120m`) and trees (`105m`) use `THREE.LOD` controlled by `quality.enableLOD`.
  - `52` NPCs use a zero-allocation `2.2m` spatial hash grid (`updateNpcSpatialGridAndAvoidance`) with `updateShadowPriorities()` culling off-frustum dynamic shadow casters.
- **Poly Haven HDRI + Blender GLB Pipeline (`js/rendering/hdri-env.js`, `js/assets/gltf-loader.js`, `js/assets/asset-validator.js`):**
  - Multi-mood 1K Poly Haven `.hdr` IBL (`day`, `sunset`, `night`, `monsoon`) with procedural HDR sky fallback.
  - Draco GLB/GLTF loader + validator (`manifest.json`) with seamless procedural fallbacks.
- **Object Pooling (`js/vfx/particles.js`):** Dual-layer `ShaderMaterial` particle engine (`NormalBlending` + `AdditiveBlending`) pre-allocated per quality preset (`120` / `200` / `280` capacity) with zero per-frame allocations.
- **DPR-Scaled Radar:** Uses `Math.min(devicePixelRatio, 2)` and strictly isolates `setLineDash()` inside `save()`/`restore()` blocks.

---

## 7. Known Gaps & Suggested Next Improvements

1. **Street Race Placement:** Currently awards full prize when reaching the final gate without checking whether the 2 AI rivals finished first.
2. **Time Trial Medals & `bestTimes`:** Add Gold/Silver/Bronze payout tiers and save/display personal bests in `saved.bestTimes`.
3. **Police SUV Collision & Bust:** Police SUV currently drives straight through buildings and has no "busted" distance/timer check.
4. **Separate `Shift` (Nitro) & Drift:** Right now holding `Shift + W + A/D` triggers both simultaneously.
5. **Expand Satellite Map Coverage:** Add center coordinates for other major cities (`Mumbai`, `Jaipur`, `Bengaluru`, `Kolkata`, `Kochi`) so `SAT` mode works dynamically for more than Delhi!
