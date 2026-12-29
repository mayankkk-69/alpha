import * as THREE from 'three';
import { getContactShadowTex } from '../textures.js';

/**
 * Configures tight, player-following directional shadow maps for crisp effective resolution.
 * Desktop High preset starts at 4096x4096 with tuned bias/normalBias and soft PCF radius.
 */
export function configureSunShadows(sunLight, quality) {
    const size = quality.shadowMapSize || 4096;
    const ext = quality.shadowExtent || 68;
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(size, size);
    sunLight.shadow.bias = -0.00035;
    sunLight.shadow.normalBias = 0.035;
    sunLight.shadow.radius = 2.6;
    sunLight.shadow.camera.near = 10;
    sunLight.shadow.camera.far = 280;
    sunLight.shadow.camera.left = -ext;
    sunLight.shadow.camera.right = ext;
    sunLight.shadow.camera.top = ext;
    sunLight.shadow.camera.bottom = -ext;
    sunLight.shadow.camera.updateProjectionMatrix();
}

/**
 * Soft contact-shadow decal underneath vehicles, NPCs, cows and trees.
 * Default opacity sits inside the 0.2-0.4 art-direction range.
 */
export function createContactShadow(width, depth, y = 0.025, opacity = 0.34) {
    const m = new THREE.Mesh(
        new THREE.PlaneGeometry(width, depth),
        new THREE.MeshBasicMaterial({
            map: getContactShadowTex(),
            transparent: true,
            opacity,
            depthWrite: false
        })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.y = y;
    return m;
}

/**
 * Localized circular contact shading around static props (roundabout, lamp posts, chai stalls).
 */
export function createLocalizedShading(radius, x = 0, z = 0, y = 0.022, opacity = 0.28) {
    const m = createContactShadow(radius * 2, radius * 2, y, opacity);
    m.position.set(x, y, z);
    return m;
}
