import * as THREE from 'three';
import { configureSunShadows } from './shadows.js';

export function createLighting(scene, quality) {
    // Low, cool ambient bounce so shadowed building faces have rich depth instead of looking flat
    const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x1e293b, 0.38);
    scene.add(hemiLight);

    // Strong low-angle key sun casting long, readable shadows across the streets
    const sunLight = new THREE.DirectionalLight(0xffe9c4, 2.65);
    sunLight.position.set(78, 56, 48);
    configureSunShadows(sunLight, quality);
    scene.add(sunLight);
    scene.add(sunLight.target);

    const poolSize = quality.nearbyPointLights ?? 4;
    const nearbyPointLights = [];
    for (let i = 0; i < poolSize; i++) {
        const pl = new THREE.PointLight(0xffbd69, 0, 32, 1.5);
        pl.position.set(0, 5.4, 0);
        pl.visible = false;
        scene.add(pl);
        nearbyPointLights.push(pl);
    }

    const headSpot = new THREE.SpotLight(0xfff7d6, 0, 48, Math.PI / 5.0, 0.5, 1.3);
    headSpot.castShadow = false;
    headSpot.visible = false;
    scene.add(headSpot);
    scene.add(headSpot.target);

    return {
        hemiLight,
        sunLight,
        nearbyPointLights,
        headSpot,
        lastLightColor: 0xffbd69
    };
}

export function updateLightingMood(lighting, timeMode, weather) {
    const isNight = timeMode === 'night';
    const isSun = timeMode === 'sunset';
    const isRain = weather === 'monsoon';

    // Layer 1: Controlled Hemisphere bounce (never washes out shadows)
    if (isRain) {
        lighting.hemiLight.color.setHex(0x7c93b0);
        lighting.hemiLight.groundColor.setHex(0x111827);
        lighting.hemiLight.intensity = isNight ? 0.28 : 0.45;
    } else if (isNight) {
        lighting.hemiLight.color.setHex(0x3b5998);
        lighting.hemiLight.groundColor.setHex(0x1b1035);
        lighting.hemiLight.intensity = 0.34;
    } else if (isSun) {
        lighting.hemiLight.color.setHex(0xfdb88a);
        lighting.hemiLight.groundColor.setHex(0x3d1c33);
        lighting.hemiLight.intensity = 0.46;
    } else {
        lighting.hemiLight.color.setHex(0x9bd0ff);
        lighting.hemiLight.groundColor.setHex(0x1f2937);
        lighting.hemiLight.intensity = 0.42;
    }

    // Layer 2: Punchy directional sunlight / moonlight
    if (isRain) {
        lighting.sunLight.color.setHex(isNight ? 0x60a5fa : 0xcbd5e1);
        lighting.sunLight.intensity = isNight ? 0.4 : 1.05;
    } else if (isNight) {
        lighting.sunLight.color.setHex(0x818cf8);
        lighting.sunLight.intensity = 0.45;
    } else if (isSun) {
        lighting.sunLight.color.setHex(0xff8c42);
        lighting.sunLight.intensity = 2.55;
    } else {
        lighting.sunLight.color.setHex(0xffe9c4);
        lighting.sunLight.intensity = 2.65;
    }

    // Layer 3: Nearby PointLight pool
    const ptIntensity = isNight ? 32 : isSun ? 14 : isRain ? 14 : 0;
    const ptColor = isNight ? 0xffae4d : 0xffc670;
    lighting.lastLightColor = ptColor;
    lighting.nearbyPointLights.forEach(pl => {
        pl.color.setHex(ptColor);
        pl.intensity = ptIntensity;
        pl.visible = ptIntensity > 0;
    });

    // Layer 4: Vehicle Headlight SpotLight
    const spotIntensity = isNight ? 46 : isSun ? 22 : isRain ? 28 : 0;
    lighting.headSpot.intensity = spotIntensity;
    lighting.headSpot.visible = spotIntensity > 0;
}

export function followPlayerLight(lighting, x, z, timeMode) {
    if (timeMode === 'sunset') {
        lighting.sunLight.position.set(x + 92, 32, z - 56);
    } else if (timeMode === 'night') {
        lighting.sunLight.position.set(x + 58, 72, z + 46);
    } else {
        // Angled afternoon sun for long grounded shadows across streets
        lighting.sunLight.position.set(x + 76, 58, z + 48);
    }
    lighting.sunLight.target.position.set(x, 0, z);
}

export function updateNearbyPointLights(lighting, x, z, lampPositions) {
    const pool = lighting.nearbyPointLights;
    if (!pool.length || !lampPositions || !lampPositions.length) return;
    if (pool[0].intensity <= 0) {
        pool.forEach(pl => { pl.visible = false; });
        return;
    }

    const n = pool.length;
    const bestDist = new Array(n).fill(Infinity);
    const bestPos = new Array(n).fill(null);

    for (let i = 0; i < lampPositions.length; i++) {
        const lp = lampPositions[i];
        const dx = lp.x - x;
        const dz = lp.z - z;
        const d2 = dx * dx + dz * dz;
        if (d2 >= bestDist[n - 1]) continue;

        let pos = n - 1;
        while (pos > 0 && d2 < bestDist[pos - 1]) {
            bestDist[pos] = bestDist[pos - 1];
            bestPos[pos] = bestPos[pos - 1];
            pos--;
        }
        bestDist[pos] = d2;
        bestPos[pos] = lp;
    }

    for (let i = 0; i < n; i++) {
        const target = bestPos[i];
        if (target && bestDist[i] < 65 * 65) {
            pool[i].position.set(target.x - 1.0, 5.1, target.z);
            pool[i].visible = true;
        } else {
            pool[i].visible = false;
        }
    }
}

export function updatePlayerHeadlightSpot(lighting, x, y, z, heading) {
    const spot = lighting.headSpot;
    if (!spot || spot.intensity <= 0) return;

    const fwdX = -Math.sin(heading);
    const fwdZ = -Math.cos(heading);
    spot.position.set(x + fwdX * 1.4, y + 0.95, z + fwdZ * 1.4);
    spot.target.position.set(x + fwdX * 18, 0.1, z + fwdZ * 18);
    spot.visible = true;
}

/**
 * Distance-based dynamic shadow prioritization: keeps shadow casting enabled for nearby
 * AI vehicles and NPCs within the active shadow frustum, and disables off-frustum casters.
 */
export function updateShadowPriorities(state, aiTraffic, npcs, quality) {
    const r = (quality.shadowExtent || 64) + 14;
    const r2 = r * r;

    for (let i = 0; i < aiTraffic.length; i++) {
        const t = aiTraffic[i];
        const dx = t.mesh.position.x - state.x;
        const dz = t.mesh.position.z - state.z;
        const inRange = dx * dx + dz * dz < r2;
        if (t._castShadow !== inRange) {
            t._castShadow = inRange;
            t.mesh.traverse(obj => { if (obj.isMesh && obj.castShadow !== inRange) obj.castShadow = inRange; });
        }
    }

    for (let i = 0; i < npcs.length; i++) {
        const n = npcs[i];
        const dx = n.g.position.x - state.x;
        const dz = n.g.position.z - state.z;
        const inRange = dx * dx + dz * dz < r2;
        if (n._castShadow !== inRange) {
            n._castShadow = inRange;
            n.g.traverse(obj => { if (obj.isMesh && obj.castShadow !== inRange) obj.castShadow = inRange; });
        }
    }
}
