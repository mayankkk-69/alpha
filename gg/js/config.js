export const BIOMES = {
    urban: { name: 'Urban Metro Expressway', icon: '🏙️', skyTop: '#1e4fa3', skyHor: '#9bd0f7', ground: 0x3b424c, road: '#25282e', sidewalk: '#7c828c', buildings: [0x3b4252, 0x4b5362, 0x6b5f52, 0x525965, 0x766858, 0x343b47], treeLeaf: 0x264424, treeType: 'neem', lampCol: 0xffe4b8, kerbA: '#c8a232', kerbB: '#18181b', fogDay: 0xb5c9de },
    coastal: { name: 'Coastal Island Fortress', icon: '🏝️', skyTop: '#0284c7', skyHor: '#fde6c4', ground: 0x0b3a53, road: '#2e333b', sidewalk: '#cbbca4', buildings: [0xd4c3a3], treeLeaf: 0x2b4f26, treeType: 'palm', lampCol: 0xffbd69, kerbA: '#d6d3cd', kerbB: '#0f4c75', fogDay: 0xd6e8f5 }
};

// Focused 2-Map Roster: Map 1 (Delhi Satellite City) & Map 2 (Sea Keep 3D GLB)
export const INDIAN_STATES = [
    { id: 'dl', name: 'Delhi', plate: 'DL', hw: 'NH-44', biome: 'urban', mapType: 'city' },
    { id: 'sea_keep', name: 'Sea Keep Island', plate: 'SK', hw: '3D GLB', biome: 'coastal', mapType: 'sea_keep' }
];

export const VEHICLES = [
    { id: 'auto', key: '1', name: 'Auto-Rickshaw', short: 'AUTO', icon: '🛺', maxKmh: 55, accel: 30, brake: 58, turnRate: 2.35, radius: 1.35, wRad: 0.30, defCol: 0x15803d, engBase: 55 },
    { id: 'scooter', key: '2', name: 'City Scooter', short: 'SCOOTER', icon: '🛵', maxKmh: 85, accel: 42, brake: 70, turnRate: 2.65, radius: 0.95, wRad: 0.27, defCol: 0x06b6d4, engBase: 72 },
    { id: 'toto', key: '3', name: 'E-Rickshaw / Toto', short: 'TOTO', icon: '🔋', maxKmh: 30, accel: 22, brake: 48, turnRate: 2.75, radius: 1.35, wRad: 0.29, defCol: 0x2563eb, engBase: 138 },
    { id: 'car', key: '4', name: 'City Hatchback', short: 'CAR', icon: '🚗', maxKmh: 140, accel: 52, brake: 84, turnRate: 2.05, radius: 1.72, wRad: 0.36, defCol: 0xef4444, engBase: 46 },
    { id: 'bike', key: '5', name: 'Street Bike', short: 'BIKE', icon: '🏍️', maxKmh: 165, accel: 68, brake: 90, turnRate: 2.55, radius: 0.98, wRad: 0.34, defCol: 0xf97316, engBase: 68 }
];

export const CHARACTERS = [
    { id: 'rider', name: 'Delhi Rider', short: 'RIDER', icon: '🏍️', kind: 'procedural' },
    { id: 'anime_girl', name: 'Kuro', short: 'KURO', icon: '👧', kind: 'pedestrian', glbKey: 'civilian_a' },
    { id: 'bot_legs', name: 'Cyber Mech', short: 'MECH', icon: '🤖', kind: 'pedestrian', glbKey: 'bot_legs' },
    { id: 'bot_large', name: 'Titan Bot', short: 'TITAN', icon: '🦾', kind: 'pedestrian', glbKey: 'bot_large' },
    { id: 'bot_flying', name: 'Aero Drone', short: 'DRONE', icon: '🛸', kind: 'pedestrian', glbKey: 'bot_flying' },
    { id: 'priestess', name: 'Priestess', short: 'PRIEST', icon: '👘', kind: 'character', glbKey: 'priestess' }
];

export const PAINTS = [
    { name: 'Factory', hex: null, cost: 0 },
    { name: 'Saffron', hex: 0xf97316, cost: 150 },
    { name: 'Royal Blue', hex: 0x2563eb, cost: 150 },
    { name: 'Emerald', hex: 0x10b981, cost: 180 },
    { name: 'Crimson', hex: 0xdc2626, cost: 200 },
    { name: 'Gold', hex: 0xeab308, cost: 250 },
    { name: 'Pearl', hex: 0xf1f5f9, cost: 220 },
    { name: 'Stealth', hex: 0x1e293b, cost: 350 }
];

export const GLOWS = [
    { id: 'off', name: 'Off', hex: 0x000000, css: '#334155', cost: 0 },
    { id: 'cyan', name: 'Cyan', hex: 0x22d3ee, css: '#22d3ee', cost: 250 },
    { id: 'saffron', name: 'Saffron', hex: 0xf97316, css: '#f97316', cost: 250 },
    { id: 'magenta', name: 'Pink', hex: 0xe879f9, css: '#e879f9', cost: 250 },
    { id: 'emerald', name: 'Green', hex: 0x34d399, css: '#34d399', cost: 250 }
];

export const HORNS = [
    { id: 0, name: 'Dual-Tone', freqs: [410, 515], cost: 0 },
    { id: 1, name: 'Air Horn', freqs: [523, 659, 784], cost: 200 },
    { id: 2, name: 'Truck Horn', freqs: [220, 277], cost: 300 }
];

export const NPC_QUIPS = ['Arre bhai dekh ke!', 'Meri chai gir gayi!', 'Oye pilot!', 'Horn nahi hai kya?', 'Signal dekh!'];

export const SHOP_SIGNS = [
    ['Sharma Kirana / किराना', '#1d4ed8', '#fef08a'],
    ['Royal Sweets / मिठाई', '#c2410c', '#fef08a'],
    ['Chai Point / चाय', '#713f12', '#fde047'],
    ['Medical 24x7 / दवा', '#b91c1c', '#ffffff'],
    ['Auto Parts / स्पेयर', '#15803d', '#ffffff'],
    ['Gupta Mobile', '#0f766e', '#ffffff']
];

export const BILLBOARDS = [
    ['GARMA GARAM CHAI', 'Fresh Kulhad Daily', '#7c2d12', '#fde047'],
    ['SUPER TYRES', 'Monsoon Grip', '#1e293b', '#f97316'],
    ['DESI MASALA', 'Asli Swad', '#b91c1c', '#fef08a'],
    ['FAST 5G FIBER', 'Zero Lag', '#0c4a6e', '#38bdf8']
];

export const RACE_ROUTES = [
    { name: 'Roundabout Dash', reward: 600, pts: [[0, 48], [48, 48], [48, -48], [0, -48], [-48, -48], [-48, 0]] },
    { name: 'NH Express Sprint', reward: 800, pts: [[0, 96], [48, 96], [96, 96], [96, 0], [48, -48], [0, -96]] },
    { name: 'Bazaar Drift Loop', reward: 1000, pts: [[-48, -48], [-96, -48], [-96, 48], [-48, 96], [48, 48], [0, 0]] }
];

export const TRIAL_ROUTE = [[0, 48], [48, 48], [96, 0], [48, -48], [0, -96], [-48, -48]];

export const CHAI_STOPS = [
    { x: -36, z: 36, name: 'City Hospital' },
    { x: 36, z: -36, name: 'Park Plaza' },
    { x: -36, z: -36, name: 'Bazaar Market' },
    { x: 0, z: 48, name: 'Residential Enclave' }
];

export const BLOCK_PITCH = 48;
export const ROAD_W = 14;
export const HALF_ROAD = ROAD_W / 2;
export const LANE_OFF = 3.5;
export const GRID_RANGE = [-3, -2, -1, 0, 1, 2, 3];
export const ROAD_COORDS = GRID_RANGE.map(i => i * BLOCK_PITCH);
export const WORLD_LIMIT = 3 * BLOCK_PITCH + 10;
