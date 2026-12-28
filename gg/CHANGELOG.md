# Galli Rush 3D — Visual & Architecture Upgrade CHANGELOG

## Real GLB Integration from `gg/GLB/`
**Date:** 2026-12-28

### Modified Files
- `assets/models/manifest.json` — Wired real `.glb` models from `GLB/`:
  - `vehicle.bike`: `GLB/kawasaki_ninja_h2r____super_bike_3d_model.glb` (`8.64 MB`)
  - `vehicle.car`: `GLB/bmw_m4_widebody__www.vecarz.com.glb` (`21.48 MB`)
  - `vehicle.toto`: `GLB/free_zuk_3d_model.glb` (`3.71 MB`)
  - `vehicle.police_suv`: `GLB/2013_bentley_continental_gt_v8_-_patrol.glb` (`12.35 MB`)
  - `prop.streetlight`: `GLB/Streetlight.glb` (`0.02 MB`)
- `js/vehicles.js`, `js/life.js`, `js/environment/streetlights.js`, `js/assets/asset-validator.js` — Added automatic `Box3` scaling, `Z`-forward auto-orientation, `min.y = 0` grounding, embedded light stripping, and `16×` anisotropic texture filtering for Sketchfab GLBs.

---

## Map 2 Integration — Sea Keep Island (`sea_keep_lonely_watcher.glb`)
**Date:** 2026-12-26

### Added Files & Assets
- `assets/models/maps/sea_keep_lonely_watcher.glb` — Validated glTF 2.0 island fortress diorama (`18.39 MB`).
- `js/environment/sea-keep-map.js` — `buildSeaKeepMap()` & `sampleSeaKeepGroundY()` downward terrain raycaster, stripping the static embedded `Sky` node so dynamic Day/Sunset/Night/Monsoon lighting & HDRI remain active while aligning Sea level at `y = 0`.

### Modified Files
- `assets/models/manifest.json` & `js/assets/asset-validator.js` — Added `map.sea_keep` entry and `map` category validation budget.
- `index.php` — Added `🗺️/🏝️ MAP 2` switcher button (`#btnMap`) in the top-right toolbar.
- `js/vfx/vehicle-effects.js`, `js/vfx/camera-effects.js`, `js/main.js` — Added `switchMap()` toggling cleanly between Map 1 (Indian City) and Map 2 (Sea Keep Island) with live `state.groundY` terrain elevation.

---

## Real Asset Integration Milestone (Steps 1–5 Code Infrastructure & Visual Fixes)
**Date:** 2026-12-26

### Added Files
- `assets/models/ASSET_ACQUISITION_CHECKLIST.md` — Audited inventory and CC0/CC-BY download sources for all 11 model categories (`auto`, `bike`, `scooter`, `car`, `toto`, `police_suv`, `pedestrian`, `shop_block`, `streetlight`, `tree`, `chai_stall`/`bus_stop`). All local `.glb` slots remain `null` until actual `.glb` binaries are placed on disk.

### Modified Files
- `assets/models/manifest.json` — Expanded slots cleanly for `vehicle` (`police_suv`), `pedestrian` (`civilian_a`, `civilian_b`), `prop` (`streetlight`), and `tree` (`palm`, `pine`), keeping unpopulated entries `null`.
- `js/assets/gltf-loader.js` & `js/life.js` — Added `SkeletonUtils.clone` + `THREE.AnimationMixer` clip playback for rigged GLB pedestrians and `police_suv` upgrade hook.
- `js/materials/pbr-loader.js`, `js/materials/road.js`, `js/materials/buildings.js`, `js/environment/buildings.js`, `js/environment/vegetation.js` — Added `applyPolyHavenPbr()` fetching real 1K photographic Poly Haven PBR sets (`asphalt_02`, `concrete_pavement`, `damaged_plaster`, `red_brick_03`, `corrugated_iron`, `bark_brown_02`, `fabric_pattern_07`), replaced neon cartoon colors with a weathered Indian street palette, and replaced smooth clay tree spheres with crossed alpha-cutout leaf cards (`getLeafClusterTex()`).
- `js/vfx/camera-effects.js`, `js/vehicles.js`, `js/world.js`, `js/main.js`, `js/rendering/postprocessing.js` — Added chase camera wall/awning clearance (`clampCamOutsideColliders`), shrunk/lowered `headBeam` and `gpsArrow`, removed low shopfront cables & raised street powerlines (`y = 7.95`), and toned down Day saturation (`1.03`) for realistic contrast.

---

## Post-Phase 6 Fixes — Pure CSS Migration & Console Error Cleanup
**Date:** 2026-12-26

### Modified Files
- `index.php` — Removed `<script src="https://cdn.tailwindcss.com"></script>` and switched `"three.quarks"` importmap URL to `?external=three` so `three.quarks` shares the page's single `three@0.170.0` module instance.
- `css/styles.css` — Added native CSS base resets and all layout, grid, spacing, typography, color, and responsive utility rules so the entire UI runs in pure CSS with zero Tailwind dependency.
- `js/main.js` — Fixed `ReferenceError: Cannot access 'devPane' before initialization` by declaring `let devPane = null;` before `refreshEnv()`.
- `js/rendering/hdri-env.js` — Removed unpopulated local `assets/hdri/*.hdr` pre-fetch so Poly Haven 1K HDRIs load cleanly without console `404` errors (preserving procedural HDR fallback).
- `js/textures.js` & `js/materials/pbr-loader.js` — Added `{ willReadFrequently: true }` to `getContext('2d', ...)` on textures read via `getImageData()`.

---

## Phase 6 — Post-Processing AO (`GTAOPass`) & Tweakpane Developer Tuning Panel

**Date:** 2026-12-26

### Added Files

- `js/rendering/dev-tweakpane.js` — Developer-only **Tweakpane v4** live tuning overlay (hidden by default; toggle with `F4`, `Shift+P`, or `?dev=1`), exposing Lighting & IBL, Post-Processing (`Composer`, `GTAO`, `Bloom`, `Color Grading`), GLSL Shaders (`Wetness`, `Rain Ripples`), `three.quarks`, and JSON preset export.

### Modified Files

- `index.php` — Added `"tweakpane": "https://cdn.jsdelivr.net/npm/tweakpane@4/dist/tweakpane.min.js"` to the ES module importmap.
- `js/rendering/postprocessing.js` — Integrated Three.js `0.170.0` `GTAOPass` (enabled on `high` preset, toggleable at runtime via `setAoEnabled()`), plus `getParams()` / `applyParams()` for live Tweakpane bindings.
- `js/main.js` — Wired `devPane` (`F4` / `Shift+P`) and `devPane.sync()` on environment/mood changes.

### Dependencies

- `tweakpane@4` (loaded lazily on dev-panel open).
- Built-in Three.js `0.170.0` `GTAOPass`.

---

r

## Phase 5 — `three.quarks` Particle VFX System

**Date:** 2026-12-26

### Added Files

- `js/vfx/quarks-system.js` — `createQuarksSystem()` wrapping `three.quarks` (`BatchedRenderer` + pooled `ParticleSystem` emitters for drift smoke plumes, additive StretchedBillBoard nitro exhaust flames, collision sparks with gravity, and tire water spray), with quality-scaled particle budgets, safe async CDN import fallback, and `setEnabled()` switch.

### Modified Files

- `index.php` — Added `"three.quarks": "https://esm.sh/three.quarks@0.17.0?external=three"` to the ES module importmap.
- `js/vfx/index.js`, `js/vfx/drift.js`, `js/vfx/nitro.js`, `js/vfx/collision.js`, `js/vfx/weather.js`, `js/main.js` — Bridged `three.quarks` emitters with the existing dual-layer GPU `particles.js` fallback.
- `js/dev/visual-regression.js` — Added **three.quarks VFX** live toggle in the `F8` VR Suite.

### Dependencies

- `three.quarks@0.170.0` (paired via `?external=three`).

---

## Phase 4 — Custom GLSL Shaders (Wet Roads, Puddles, Fountain Water & Neon Signs)

**Date:** 2026-12-26

### Added Files

- `js/shaders/shader-uniforms.js` — Shared global shader uniforms (`uTime`, `uWetness`, `uRainIntensity`, `uNightBoost`, `uSkyColor`, `uHorizonColor`, `uSunColor`, `uShadersEnabled`) updated cleanly per mood and frame with zero allocations.
- `js/shaders/wet-road-shader.js` — `patchWetRoadMaterial()` via `onBeforeCompile` adding world-space wet puddle patches, damp asphalt albedo darkening, and animated raindrop ripple specular roughness modulation while keeping Three.js shadows, PBR maps, and fog intact.
- `js/shaders/puddle-shader.js` — Single shared `ShaderMaterial` for all street puddles featuring organic edges, Fresnel sky reflection, and concentric raindrop ripple rings.
- `js/shaders/water-shader.js` — Animated GLSL fountain water shader with dual wave interference, Fresnel sky reflection, sun glint, and basin rim foam.
- `js/shaders/neon-sign-shader.js` — Custom emissive sign shader preserving readable shop/billboard text while adding subtle neon border glow, scanlines, and night/sunset flicker.

### Modified Files

- `js/materials/road.js`, `js/materials/wet-surfaces.js`, `js/environment/details.js`, `js/environment/buildings.js`, `js/world.js`, `js/main.js`, `js/dev/visual-regression.js` — Wired custom GLSL shaders and added **Custom GLSL Shaders** toggle in the `F8` VR Suite.

---

## Phase 3 — Blender GLB/GLTF Asset Pipeline, Asset Validator & Procedural Fallbacks

**Date:** 2026-12-26

### Added Files

- `js/assets/asset-validator.js` — `validateGltfAsset()` enforcing category triangle/material/texture-resolution budgets (`vehicle`, `building`, `prop`, `tree`), scale/orientation checks, automatic `Box3` ground alignment (`min.y -> 0`), shadow tagging, and vehicle node verification (`Wheel_FL/FR/RL/RR`, `Wheel_F/R`, `Paint_Primary`, `Exhaust`).
- `js/assets/gltf-loader.js` — Cached `GLTFLoader` + `DRACOLoader` pipeline reading `assets/models/manifest.json` with a clean `setGltfEnabled()` switch and zero-error procedural fallback when entries are `null` or missing.
- `assets/models/manifest.json` & `assets/models/BLENDER_SPEC.md` — Asset registry and Blender export specification.

### Modified Files

- `js/vehicles.js` — Added non-blocking GLB upgrade inside `buildVehicleRig()` preserving live paint customization, glass, wheels, front steering pivots, exhaust nitro flame, headlights, brake/blinker emissives, underglow, and contact shadows, with full procedural fallback.
- `js/environment/street-furniture.js` — Added non-blocking GLB upgrade hooks for `createChaiStall()` and `createBusStop()`.
- `js/main.js` & `js/dev/visual-regression.js` — Wired `setGltfEnabled()` toggle into the `F8` VR Suite.

### Dependencies

- Uses built-in Three.js `0.170.0` `GLTFLoader` & `DRACOLoader` (Draco decoder CDN `1.5.7`).

---

## Phase 2 — Poly Haven HDRIs, PBR Surface Materials & Distance-Based Shadow Priority

**Date:** 2026-12-26

### Added Files

- `js/rendering/hdri-env.js` — `createHdriManager()` using `RGBELoader` + `PMREMGenerator` for Day (`kloofendal_48d_partly_cloudy_puresky`), Sunset (`venice_sunset`), Night (`moonless_golf`), and Monsoon (`overcast_soil_puresky`) 1K Poly Haven HDRIs (with local `assets/hdri/<mood>.hdr` override and high-dynamic-range procedural sky PMREM fallback), calibrated `environmentIntensity` per mood, and clean enable/disable switch.
- `js/materials/pbr-loader.js` — `getPbrSurfaceMaps()` generating cached tangent-space Sobel `normalMap` and micro-variance `roughnessMap` textures with a clean `setPbrEnabled()` toggle.

### Modified Files

- `js/materials/road.js`, `js/materials/buildings.js`, `js/materials/vehicles.js`, `js/materials/glass.js` — Wired `normalMap`, `roughnessMap`, `normalScale`, and `envMapIntensity` across asphalt roads, sidewalks, building facades, shutters, clearcoat automotive paint (`clearcoat: 0.94`, `envMapIntensity: 1.38`), chrome, and tinted glass.
- `js/rendering/quality.js` — Added `useHDRI` and `usePBRMaps` quality flags (`false` on `low` mobile preset, `true` on `medium`/`high`).
- `js/rendering/lighting.js` — Added `updateShadowPriorities()` to enable `castShadow` only on dynamic AI traffic/NPCs within the active shadow frustum (`shadowExtent + 14m`) while prioritizing the player vehicle.
- `js/main.js` & `js/dev/visual-regression.js` — Replaced the low-poly sky PMREM clone with `hdriManager`, throttled `updateShadowPriorities()` every 6 frames, and added **HDRI Environment** and **PBR Surface Maps** toggles to the `F8` VR Suite.

### Dependencies

- Uses built-in Three.js `0.170.0` `three/addons/loaders/RGBELoader.js` (no new external packages).

---

## Phase 1 — Grounding, Geometry Optimization, Instancing, NPC Spatial Grid & Visual Regression Suite

**Date:** 2026-12-26

### Modified Files

- `js/environment/buildings.js`
  - Fixed floating rooftop billboards by adding steel stanchion struts (`GEO_BB_STRUT`) and horizontal crossbars (`GEO_BB_CROSS`) anchored to the roof deck.
  - Replaced per-block duplicate `BoxGeometry` / `CylinderGeometry` / `MeshStandardMaterial` allocations with shared unit primitives (`GEO_UNIT_BOX`, `GEO_PIPE_UNIT`, `GEO_BALCONY_SLAB`, `GEO_SHUTTER_UNIT`, `GEO_AWNING_UNIT`, `GEO_SIGN_UNIT`) and cached materials (`getAwnMat`, `getCachedSignMat`).
  - Anchored buildings, pilasters, shop shutters, steps, crates, and potted plants flush to the sidewalk plane (`y = 0.24`), and connected shop sign boards with wall-mount brackets (`GEO_BRACKET`).
  - Wrapped city blocks in distance-based `THREE.LOD` (`0m` detailed block, `120m` low-detail silhouette proxy), toggleable via `quality.enableLOD`.
- `js/environment/street-furniture.js`
  - Fixed floating/clipping props (`createChaiStall`, `createTrafficSignal`, `createRoadSign`, `createBusStop`, `createBench`, `createDustbin`, `createBollard`, `createSpeedCamera`) so local `y = 0` sits flush on sidewalk surfaces (`y = 0.24`) with concrete mounting plinths and collars.
  - Extracted shared geometry & material caches across all furniture pieces.
- `js/environment/streetlights.js`
  - Aligned streetlight base flange, pole, arm, housing, and contact shading flush at `y = 0.24` using shared geometries (`GEO_SL_BASE`, `GEO_SL_POLE`, `GEO_SL_ARM`, `GEO_SL_HOUSING`, `GEO_SL_POOL`).
- `js/environment/details.js`
  - Shared roundabout curb block and shrub geometries (`GEO_RB_CURB`, `GEO_RB_BUSH`) and added concrete foundation plinths (`GEO_GANTRY_PLINTH`) under the overhead highway gantry pillars.
- `js/environment/vegetation.js`
  - Aligned tree root flares and contact shadows cleanly onto sidewalk/park elevation (`baseY`) and added distance-based `THREE.LOD` (`105m` simplified crown proxy) while preserving canopy wind-sway.
- `js/world.js`
  - Converted dashed road markings, double-yellow avenues, zebra crossings, and inner block curb borders into `THREE.InstancedMesh` batches.
  - Grounded City Hospital (`y = 0.24` base + bracketed rooftop sign), Chai Hub canopy columns, and park turf/trees flush to sidewalks.
  - Forwarded `enableLOD` toggle into `buildCity()`.
- `js/vfx/drift.js`
  - Replaced 220 individual skid-mark `THREE.Mesh` instances with a single `THREE.InstancedMesh` pool (`1` draw call total, zero per-frame allocations).
- `js/life.js` & `js/main.js`
  - Aligned NPC shoe bottoms flush to `y = 0.0` local (`y = 0.24` sidewalk surface) and cow hooves flush to road surface, using shared NPC/cow geometries.
  - Replaced `O(N²)` NPC pairwise separation in `main.js` with zero-allocation spatial hash grid `updateNpcSpatialGridAndAvoidance()` (`NPC_CELL_SIZE = 2.2m`) in `life.js`, adding smooth walk/recoil animation blending, vertical stride bob, and oncoming vehicle avoidance.
  - Eliminated per-frame `Vector3` allocations inside `animate()` (`_projVec`, `_garageLook`) and wired the Visual Regression Suite (`F8` / `?vr=1`).
- `js/textures.js`
  - Updated `disposeWorldGroup()` to dispose `InstancedMesh` instance buffers cleanly on world rebuilds.
- `js/rendering/postprocessing.js`
  - Added live `setEnabled(on)` runtime toggle so post-processing can be cleanly switched on/off from the VR Suite (`F8`).

### Added Files

- `js/dev/visual-regression.js` — Developer-only Visual Regression & GPU Telemetry panel (`F8` or `?vr=1`) with 8 fixed camera presets (`Main Road`, `Roundabout`, `Garage Showcase`, `Chai Stall`, `Nighttime Street`, `Monsoon Road`, `Vehicle Drift`, `Nitro Activation`), live feature switches (Shadows, Geometry LOD, Post-FX), canvas PNG capture, and JSON benchmark export.
- `tools/visual-test.mjs` — Optional headless Chrome CDP visual regression & metrics script (when Node/Chrome DevTools access is permitted).
- `CHANGELOG.md` — Phase-by-phase change & benchmark log.

### Dependencies

- No external npm or CDN packages added in Phase 1 (`three@0.170.0` preserved).

### Known Notes / Pending Next Phases

- Phase 2 (Poly Haven HDRIs + PBR surface maps), Phase 3 (Blender GLB/GLTF asset pipeline + validator), Phase 4 (Custom GLSL shaders), Phase 5 (`three.quarks` particle engine), and Phase 6 (AO + Tweakpane + final tuning) remain queued pending Phase 1 visual verification.
