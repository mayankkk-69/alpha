# Blender GLB/GLTF Export Specification (Galli Rush 3D)

Drop Draco-compressed `.glb` exports into `assets/models/` and register their relative paths in `assets/models/manifest.json`. Missing or `null` entries automatically use the built-in procedural fallback rigs.

## Coordinate & Scale Rules

- **Forward:** `-Z` (in Blender: model facing `-Y` exports to `-Z` when `+Y` Up is enabled)
- **Up:** `+Y`
- **Scale:** `1.0` Blender unit = `1.0` meter
- **Origin:** Centered on `X/Z`, bottom grounded flush at `Y = 0.0`

## Vehicle Node Naming (`vehicle`)

- `Paint_Primary` — mesh/material slot receiving live Garage paint color & clearcoat
- `Glass` — tinted windshield/window mso eshes
- `Wheel_FL`, `Wheel_FR`, `Wheel_RL`, `Wheel_RR` (4-wheelers) or `Wheel_F`, `Wheel_R` (2/3-wheelers)
- `Exhaust` — empty/mesh marking nitro flame & smoke emitter origin
- **Budgets:** `<= 35,000` triangles, `<= 12` materials, textures `<= 2048px`
