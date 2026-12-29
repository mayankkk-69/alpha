# Galli Rush 3D — Asset Audit & Acquisition Checklist

## 1. Current Asset Audit (`assets/models/manifest.json`, `BLENDER_SPEC.md`, `gltf-loader.js`)
Every slot in `assets/models/manifest.json` is currently `null`, so the runtime falls back cleanly to procedural geometry in:
- `js/vehicles.js` (`buildVehicleRig`): `auto` (`1.64×1.9×2.48m`), `scooter` (`0.86×1.75×1.68m`), `bike` (`0.84×1.75×1.88m`), `toto` (`1.58×1.95×2.34m`), `car` (`1.96×1.6×3.72m`) — expects `Paint_Primary`, `Glass`, `Wheel_FL/FR/RL/RR` (or `Wheel_F/R`), `Exhaust`.
- `js/life.js` (`spawnCityLife`): `police_suv` (`car` spec + lightbar) and `52` sidewalk pedestrians (`~1.72m` height, animated via `THREE.AnimationMixer` when rigged GLB clips exist).
- `js/environment/buildings.js` (`buildCityBlockBuilding`): `20×16m` block footprints (`shop_block` modular kit).
- `js/environment/streetlights.js`, `street-furniture.js`, `vegetation.js`: streetlights (`~5.7m`), `chai_stall` (`2.8×3.2×1.3m`), `bus_stop` (`4.4×3.1×1.8m`), and street trees (`~4.8–6.8m`).

---

## 2. GLB Acquisition Checklist (Verified License Sources)
Place downloaded/Blender-prepared `.glb` files (following `BLENDER_SPEC.md`) inside `assets/models/` and update `assets/models/manifest.json`. **Do not add paths to `manifest.json` until the `.glb` file exists locally.**

| Priority | Slot Key | Target Spec / Animations | Verified Source Repositories (CC0 / CC-BY) | Status |
| :---: | :--- | :--- | :--- | :--- |
| 1 | `vehicle.auto` | Indian Bajaj RE style tuk-tuk (`Paint_Primary`, `Glass`, `Wheel_F/RL/RR`, `Exhaust`) | [Mint.gg](https://mint.gg) (CC0 metric Rickshaw GLBs) / [Sketchfab](https://sketchfab.com) ("Auto rickshaw CC0" / "Tuk-Tuk") | `[ ]` Pending local `.glb` |
| 2 | `vehicle.bike` | Street motorcycle (`Wheel_F`, `Wheel_R`, `Paint_Primary`, `Exhaust`) | [Poly Pizza](https://poly.pizza) (Motorcycle GLB) / [Sketchfab](https://sketchfab.com) CC0 | `[ ]` Pending local `.glb` |
| 2 | `vehicle.scooter` | City scooter/moped (`Wheel_F`, `Wheel_R`, `Paint_Primary`, `Exhaust`) | [Poly Pizza](https://poly.pizza) (Moped/Scooter GLB) | `[ ]` Pending local `.glb` |
| 3 | `vehicle.car` | Urban hatchback (`Wheel_FL/FR/RL/RR`, `Paint_Primary`, `Glass`, `Exhaust`) | [Kenney Racing/Car Kit](https://kenney.nl) (CC0, GLB mirrors on [3D Valley](https://3dvalley.com)) / [Quaternius](https://quaternius.com) | `[ ]` Pending local `.glb` |
| 4 | `vehicle.toto` | Indian E-Rickshaw canopy 3-wheeler | [Mint.gg](https://mint.gg) (Electric Rickshaw CC0 GLB) | `[ ]` Pending local `.glb` |
| 5 | `vehicle.police_suv` | Indian Police Interceptor SUV | [Kenney](https://kenney.nl) / [Sketchfab](https://sketchfab.com) CC0 SUV | `[ ]` Pending local `.glb` |
| 6 | `pedestrian.civilian_a`, `civilian_b` | Skinned humanoid GLB with `Walk` + `Idle` animation clips | [Quaternius Universal Base Characters](https://quaternius.com) (CC0 GLB) / [Mixamo](https://www.mixamo.com) (FBX -> Blender GLB) | `[ ]` Pending local `.glb` |
| 7 | `building.shop_block` | Modular Indian shopfront (`<= 25k` tris, grounded `y=0`) | [Kenney City Builder](https://kenney.nl) (CC0) / [Poly Pizza](https://poly.pizza) | `[ ]` Pending local `.glb` |
| 8 | `prop.streetlight` | Detailed metal streetlamp + fixture (`y=0` base) | [Poly Pizza](https://poly.pizza) / [Kenney City Kit](https://kenney.nl) | `[ ]` Pending local `.glb` |
| 9 | `tree.neem`, `palm`, `pine` | Trunk/branches + alpha-card foliage (`<= 10k` tris) | [Quaternius](https://quaternius.com) Nature Pack (CC0 GLB) / [Poly Pizza](https://poly.pizza) | `[ ]` Pending local `.glb` |
| 10 | `prop.chai_stall`, `bus_stop` | Detailed chai cart, umbrella, crates & bus shelter | [Poly Pizza](https://poly.pizza) / [Sketchfab](https://sketchfab.com) CC0 | `[ ]` Pending local `.glb` |
