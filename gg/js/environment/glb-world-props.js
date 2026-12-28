import * as THREE from 'three';
import { loadValidatedGltf } from '../assets/gltf-loader.js';
import { enhancePropGlb } from '../assets/glb-enhancer.js';

const PICKUP_SPOTS = [
    { key: 'pickup_tank', label: 'NITRO TANK', type: 'nitro', x: 0, z: 32 },
    { key: 'collectible_gear', label: 'TURBO GEAR', type: 'cash', x: 48, z: 24 },
    { key: 'pickup_health', label: 'REPAIR KIT', type: 'cash', x: -48, z: 24 },
    { key: 'pickup_heart', label: 'STREET BONUS', type: 'cash', x: 48, z: -24 },
    { key: 'collectible_board', label: 'CYBER BOARD', type: 'nitro', x: -48, z: -24 },
    { key: 'lootbox', label: 'LOOTBOX', type: 'cash', x: 24, z: 0 }
];

function placeScaledProp(parent, key, x, y, z, targetSize, rotY = 0, kind = 'urban') {
    loadValidatedGltf(key, 'prop').then(res => {
        if (!res || !parent.parent) return;
        const m = enhancePropGlb(res.scene, kind);
        const b = new THREE.Box3().setFromObject(m);
        const s = new THREE.Vector3();
        b.getSize(s);
        const maxDim = Math.max(s.x, s.y, s.z, 0.01);
        m.scale.multiplyScalar(targetSize / maxDim);
        m.rotation.y = rotY;
        m.updateMatrixWorld(true);
        const fb = new THREE.Box3().setFromObject(m);
        const c = new THREE.Vector3();
        fb.getCenter(c);
        m.position.set(x - c.x, y - fb.min.y, z - c.z);
        parent.add(m);
    });
}

/**
 * Builds the Cyber Tech Showcase Plaza (using all remaining platform, terminal, sign,
 * pipe/cable, and turret GLB assets) plus spinning 3D street pickups along Delhi avenues.
 */
export function buildGlbShowcaseAndPickups(cityGroup) {
    const showcase = new THREE.Group();
    cityGroup.add(showcase);

    // Cyber Tech Hub perched cleanly on a corner plaza (x = 24, z = 24 sidewalk quadrant)
    const px = 24;
    const pz = 24;
    const py = 0.24;

    // 4 Modular Cyberpunk Platform decks
    placeScaledProp(showcase, 'platform_4x4', px, py, pz, 7.5, 0, 'urban');
    placeScaledProp(showcase, 'platform_4x2', px + 5.8, py, pz, 5.2, Math.PI / 2, 'urban');
    placeScaledProp(showcase, 'platform_2x2', px - 5.2, py, pz, 4.0, 0, 'urban');
    placeScaledProp(showcase, 'platform_4x1', px, py, pz + 5.2, 4.6, 0, 'urban');

    // Supports, Railings, Door, Pipes, Cables & Wall Light
    placeScaledProp(showcase, 'support', px - 3.6, py, pz - 3.4, 3.2, 0, 'urban');
    placeScaledProp(showcase, 'support_short', px + 3.6, py, pz - 3.4, 1.8, 0, 'urban');
    placeScaledProp(showcase, 'rail', px, py + 0.45, pz - 3.6, 3.4, 0, 'urban');
    placeScaledProp(showcase, 'door', px - 2.2, py + 0.45, pz - 3.2, 2.3, 0, 'urban');
    placeScaledProp(showcase, 'pipe', px + 4.4, py + 0.45, pz - 2.2, 2.6, Math.PI / 2, 'urban');
    placeScaledProp(showcase, 'cable', px + 2.4, py + 0.45, pz - 2.8, 1.6, 0.3, 'urban');
    placeScaledProp(showcase, 'cable_long', px - 0.8, py + 0.45, pz + 2.8, 2.8, 0, 'urban');
    placeScaledProp(showcase, 'light_square', px, py + 2.4, pz - 3.1, 0.9, 0, 'streetlight');

    // Terminals, TVs, Lever, Signs & Showcase Turrets/Teleporter
    placeScaledProp(showcase, 'computer_large', px - 1.6, py + 0.45, pz - 1.2, 2.2, 0.25, 'urban');
    placeScaledProp(showcase, 'computer', px + 1.6, py + 0.45, pz - 1.2, 1.4, -0.3, 'urban');
    placeScaledProp(showcase, 'lever', px + 0.2, py + 0.45, pz - 1.8, 1.1, 0, 'urban');
    placeScaledProp(showcase, 'tv_tower', px - 4.8, py + 0.4, pz - 2.4, 4.5, 0.4, 'urban');
    placeScaledProp(showcase, 'tv_1', px + 3.2, py + 0.45, pz + 1.2, 1.2, -0.6, 'urban');
    placeScaledProp(showcase, 'tv_2', px - 3.0, py + 0.45, pz + 1.4, 1.2, 0.6, 'urban');
    placeScaledProp(showcase, 'cyber_signs', px, py + 2.9, pz - 3.4, 3.6, 0, 'streetlight');
    placeScaledProp(showcase, 'turret_teleporter', px, py + 0.45, pz + 0.8, 2.1, 0, 'urban');
    placeScaledProp(showcase, 'turret_cannon', px + 5.6, py + 0.45, pz + 1.6, 1.9, -Math.PI / 4, 'urban');
    placeScaledProp(showcase, 'turret_gun', px - 5.0, py + 0.45, pz + 1.6, 1.7, Math.PI / 4, 'urban');
    placeScaledProp(showcase, 'turret_gun_dbl', px + 5.6, py + 0.45, pz - 1.6, 1.8, -Math.PI / 2, 'urban');

    // Spinning collectible 3D pickups on roads
    const pickups = [];
    PICKUP_SPOTS.forEach(spot => {
        const g = new THREE.Group();
        g.position.set(spot.x, 0.9, spot.z);
        cityGroup.add(g);

        const entry = {
            group: g,
            x: spot.x,
            z: spot.z,
            type: spot.type,
            label: spot.label,
            cooldown: 0,
            phase: Math.random() * 6.28
        };
        pickups.push(entry);

        loadValidatedGltf(spot.key, 'prop').then(res => {
            if (!res || !g.parent) return;
            const m = enhancePropGlb(res.scene, 'streetlight');
            const b = new THREE.Box3().setFromObject(m);
            const s = new THREE.Vector3();
            b.getSize(s);
            const maxDim = Math.max(s.x, s.y, s.z, 0.01);
            m.scale.multiplyScalar(1.25 / maxDim);
            m.updateMatrixWorld(true);
            const fb = new THREE.Box3().setFromObject(m);
            const c = new THREE.Vector3();
            fb.getCenter(c);
            m.position.set(-c.x, -c.y, -c.z);
            g.add(m);
        });
    });

    return pickups;
}

export function updateGlbPickups(pickups, dt, state, onCollect) {
    if (!pickups || !pickups.length) return;
    for (let i = 0; i < pickups.length; i++) {
        const p = pickups[i];
        if (p.cooldown > 0) {
            p.cooldown -= dt;
            if (p.cooldown <= 0) p.group.visible = true;
            continue;
        }
        p.phase += dt * 2.4;
        p.group.rotation.y = p.phase;
        p.group.position.y = 0.88 + Math.sin(p.phase * 1.5) * 0.16;

        if (state.started && !state.inGarage) {
            const dx = state.x - p.x;
            const dz = state.z - p.z;
            if (dx * dx + dz * dz < 3.2 * 3.2) {
                p.cooldown = 18.0;
                p.group.visible = false;
                if (onCollect) onCollect(p);
            }
        }
    }
}
