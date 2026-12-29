# Galli Rush 3D — Mermaid Architecture & Flow Diagrams

Visual documentation for the modular **Galli Rush 3D** codebase in [gg](file:///c:/docker-lamp/htdocs/ALPHA/gg) (PHP + CSS + ES Modules + Three.js + Delhi Satellite Map).

---

## 1. Module Dependency Architecture

```mermaid
flowchart LR
    PHP["index.php\n(HTML Shell + GALLI_CONFIG)"]
    CSS["css/styles.css\n(HUD & Glass UI)"]
    TILE["api/tile.php\n(Esri Satellite Proxy + Cache)"]
    CACHE[("cache/tiles/*.jpg")]
    ESRI["Esri World Imagery\n(Connaught Place, Delhi)"]

    MAIN["js/main.js\n(Game Loop, Physics, Missions)"]
    CFG["js/config.js\n(Biomes, 36 States, Vehicles)"]
    STR["js/storage.js\n(localStorage)"]
    AUD["js/audio.js\n(Web Audio Synth & Radio)"]
    TEX["js/textures.js\n(Texture Cache & GPU Disposer)"]
    SAT["js/satellite.js\n(3x3 Stitched Mosaic)"]
    VEH["js/vehicles.js\n(3D Vehicle Rigs + GLB Hook)"]
    WLD["js/world.js\n(City, Instanced Roads, Sat Ground)"]
    LIF["js/life.js\n(Spatial-Grid NPCs, AI, Cows, Police)"]
    UI["js/ui.js\n(Radar, Garage, Modals, HUD)"]
    REN["js/rendering/*\n(HDRI, Lighting, Shadows, GTAO/Bloom, Tweakpane)"]
    MAT["js/materials/*\n(PBR Loader, Road, Vehicles, Glass)"]
    SHD["js/shaders/*\n(Wet Road, Puddle, Water, Neon Sign GLSL)"]
    ENV["js/environment/*\n(Buildings LOD, Trees LOD, Furniture)"]
    VFX["js/vfx/*\n(three.quarks + GPU Pool, Instanced Skids, Cam)"]
    AST["js/assets/*\n(Draco GLB Loader + Asset Validator)"]
    VR["js/dev/visual-regression.js\n(F8 8-Preset VR & Metrics Suite)"]

    PHP --> CSS
    PHP --> MAIN
    MAIN --> CFG
    MAIN --> STR
    MAIN --> AUD
    MAIN --> TEX
    MAIN --> SAT
    MAIN --> VEH
    MAIN --> WLD
    MAIN --> LIF
    MAIN --> UI
    MAIN --> REN
    MAIN --> VFX
    MAIN --> VR

    WLD --> ENV
    WLD --> MAT
    WLD --> REN
    WLD --> SHD
    MAT --> SHD
    VEH --> MAT
    VEH --> AST
    ENV --> AST
    MAT --> TEX

    SAT --> TILE
    TILE --> CACHE
    TILE --> ESRI
    SAT --> TEX

    WLD --> CFG
    WLD --> TEX
    WLD --> VEH
    WLD --> SAT

    LIF --> CFG
    LIF --> TEX
    LIF --> VEH

    UI --> CFG
    UI --> STR
    UI --> AUD
    UI --> WLD
    UI --> LIF
    UI --> SAT

    AUD --> CFG
    TEX --> CFG
    VEH --> CFG
    VEH --> TEX
```

---

## 2. Real Delhi Satellite Tile Loading & Caching

```mermaid
sequenceDiagram
    actor Player
    participant Browser as "js/main.js + satellite.js"
    participant Proxy as "api/tile.php"
    participant Disk as "cache/tiles/"
    participant Esri as "Esri World Imagery"
    participant Scene as "Three.js Ground + Radar"

    Player->>Browser: Opens http://localhost/ALPHA/gg/
    Browser->>Scene: Builds initial city (procedural ground fallback)
    Browser->>Proxy: Requests 9 tiles (3x3 grid around 28.6315, 77.2167, z=16)

    loop For each tile (z, x, y)
        Proxy->>Proxy: Validate integer z(10-19), x, y bounds
        Proxy->>Disk: Check {z}_{x}_{y}.jpg
        alt Cache HIT
            Disk-->>Proxy: Return cached JPEG
            Proxy-->>Browser: 200 image/jpeg (X-Tile-Cache: HIT)
        else Cache MISS
            Proxy->>Esri: GET /tile/{z}/{y}/{x}
            Esri-->>Proxy: Satellite JPEG bytes
            Proxy->>Disk: Save file with LOCK_EX
            Proxy-->>Browser: 200 image/jpeg (X-Tile-Cache: MISS)
        end
    end

    Browser->>Browser: Stitch 3x3 tiles into 768x768 offscreen canvas
    alt At least 3 tiles succeeded
        Browser->>Scene: Bind THREE.CanvasTexture to 460x460 ground plane
        Browser->>Scene: Draw mosaic underlay in circular GTA radar
        Browser-->>Player: Toast "Delhi Satellite Loaded"
    else Offline / Failed
        Browser-->>Player: Keep procedural ground & radar cleanly
    end
```

---

## 3. 60 FPS Frame Loop & Physics Pipeline

```mermaid
flowchart TD
    A["requestAnimationFrame(now)"] --> B["Compute clamped dt (max 0.05s)"]
    B --> C["vfx.environment.update\n(Clouds, Flag, Tree Sway)"]
    C --> D["vfx.weather.update\n(Rain, Lightning, Ripples, Spray)"]
    D --> E["vfx.particles.update\n(Dual-Layer Shader Pool)"]
    E --> F["updateNpcSpatialGridAndAvoidance\n(52 NPCs, Spatial Grid, Blend)"]
    F --> G["Update 18 AI Vehicles & Zebu Cows\n(Braking AI, Anti-Deadlock, Player Collision)"]
    G --> H["Update Horn Shockwave & Comic Speech Bubbles"]
    H --> I{"Game Started?"}

    I -- "No" --> J["Orbit Start-Screen Camera"] --> R["postProcessor.render(dt)\n(GTAO -> Bloom -> Grade -> Output -> FXAA)"]
    I -- "Yes" --> K{"In Garage?"}
    K -- "Yes" --> L["Orbit Garage Showcase Camera"] --> R
    K -- "No" --> M["Player Driving Physics\n(Throttle, Space Brake, Shift Nitro, Drift Slip)"]

    M --> N["Building Colliders, Mission Pads\nSpeed Breakers, Puddles & Speed Cams"]
    N --> O["Vehicle/Drift/Nitro VFX + Lighting\n(4-Layer Lights + Shadow Priority Cull)"]
    O --> P["Update Police SUV Chase AI (if Heat > 0)"]
    P --> Q["Update Active Mission, Rivals & 3D GPS Arrow"]
    Q --> S["vfx.camera.update\n(Follow, Drift Roll, FOV & Speed Lines)"]
    S --> T["Update SVG Speedometer, Nitro Arc & Audio"]
    T --> U["drawRadar() + perfPanel.update()"]
    U --> R
```

---

## 4. Player Vehicle Driving & Drift State Machine

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Cruising: Hold W / Up
    Idle --> Reversing: Hold S / Down

    Cruising --> Braking: Hold Space or S
    Braking --> Idle: Speed reaches 0

    Cruising --> Drifting: Steer (A/D) + Space/Shift (speed > 20)
    Drifting --> Cruising: Release Space/Shift or Steer
    note right of Drifting
        Separates velAngle from heading
        Stamps skid marks + smoke + screech
        Accumulates driftScore (paid if >= 25)
    end note

    Cruising --> NitroBoost: Hold Shift + W (nitro > 1)
    NitroBoost --> Cruising: Release Shift or nitro == 0
    note left of NitroBoost
        Top speed cap boosted 1.25x
        FOV +10 and edge speed lines
    end note

    Reversing --> Idle: Release S / Hold W
```

---

## 5. Mission Lifecycle

```mermaid
stateDiagram-v2
    [*] --> FreeRoam
    FreeRoam --> StreetRace: Missions Hub [E] or Gold Pad
    FreeRoam --> TimeTrial: Missions Hub [E]
    FreeRoam --> ChaiExpress: Missions Hub [E] or Orange Pad

    StreetRace --> Completed: Reach final checkpoint
    TimeTrial --> Completed: Reach final checkpoint
    ChaiExpress --> Completed: Deliver to all 4 stops (heat > 0)
    ChaiExpress --> Failed: chaiHeat reaches 0 (crash/time drain)

    StreetRace --> FreeRoam: Cancel [X]
    TimeTrial --> FreeRoam: Cancel [X]
    ChaiExpress --> FreeRoam: Cancel [X]

    Completed --> FreeRoam: Payout ₹ cash + clear markers
    Failed --> FreeRoam: Toast "Chai got cold!"
```

---

## 6. Police Heat & Evasion State Machine

```mermaid
stateDiagram-v2
    [*] --> Clear: heat == 0
    Clear --> Wanted1: Bump NPC or Cow
    Wanted1 --> Wanted2: Another bump
    Wanted2 --> Wanted3: Another bump (max 3 stars)

    state Wanted1 {
        [*] --> Pursuing
        Pursuing --> Evading: dist > 62
        Evading --> Pursuing: dist <= 62 (reset 12s timer)
    }

    Wanted1 --> Clear: Evade timer == 0 (+₹250) or Garage Clear
    Wanted2 --> Clear: Evade timer == 0 (+₹250) or Garage Clear
    Wanted3 --> Clear: Evade timer == 0 (+₹250) or Garage Clear
```

---

## 7. Procedural Web Audio Architecture

```mermaid
flowchart LR
    ENG["Engine Osc\n(sine / sawtooth)"] --> LP1["Lowpass 340Hz"] --> EG["engGain"] --> OUT["AudioContext Destination"]
    NOISE["White Noise Buffer\n(1.5s loop)"] --> BP1["Bandpass 1800Hz"] --> SG["screechGain"] --> OUT
    NOISE --> LP2["Lowpass 950Hz"] --> RG["rainGain"] --> OUT
    ONE["One-Shot Synth\n(Horn, Bump, Boing, Moo,\nSplash, Shutter, Cash, Thunder)"] --> OUT
    RAD["Procedural Radio\n(Lofi Chai / NH Synthwave)"] --> OUT
    SIR["Police Siren\n(660Hz / 880Hz)"] --> OUT
```

---

## 8. `localStorage` Persistence Schema (`galli_rush_3d_edition_v3`)

```mermaid
erDiagram
    PLAYER_SAVE {
        string stateId
        int vehIndex
        string timeMode
        string weather
        boolean satEnabled
        int cash
        int hornChoice
        string glowChoice
    }
    VEHICLE_CUSTOMIZATION {
        string vehicleId PK
        int paintChoice
        int[] ownedPaints
        int upgrade_eng
        int upgrade_tire
        int upgrade_brk
        int upgrade_nos
    }
    UNLOCKED_HORN {
        int hornId PK
        string name
    }
    UNLOCKED_GLOW {
        string glowId PK
        string hexColor
    }
    BEST_TIME {
        string routeId PK
        float seconds
    }

    PLAYER_SAVE ||--o{ VEHICLE_CUSTOMIZATION : configures
    PLAYER_SAVE ||--o{ UNLOCKED_HORN : owns
    PLAYER_SAVE ||--o{ UNLOCKED_GLOW : owns
    PLAYER_SAVE ||--o{ BEST_TIME : tracks
```
