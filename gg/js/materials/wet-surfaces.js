import * as THREE from 'three';
import { getPuddleTex } from '../textures.js';
import { createPuddleShaderMaterial } from '../shaders/puddle-shader.js';
import { isShadersEnabled } from '../shaders/shader-uniforms.js';

let sharedPuddleMat = null;

export function createPuddleMaterial() {
    if (isShadersEnabled()) {
        if (!sharedPuddleMat) {
            sharedPuddleMat = createPuddleShaderMaterial();
        }
        return sharedPuddleMat;
    }
    return new THREE.MeshStandardMaterial({
        map: getPuddleTex(),
        color: 0x93c5fd,
        metalness: 0.94,
        roughness: 0.05,
        envMapIntensity: 1.45,
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2
    });
}

/**
 * Calibrates physical wet-road reflectivity without expensive per-frame planar reflections.
 * Uses roughness/metalness + lightweight PMREM sky envMap intensity + shared GLSL shader uniforms.
 */
export function applyWetness(roadMat, puddleMats, isRain, isNight, isSunset) {
    if (roadMat) {
        roadMat.roughness = isRain ? 0.22 : (isNight ? 0.72 : 0.88);
        roadMat.metalness = isRain ? 0.32 : 0.0;
        roadMat.envMapIntensity = isRain ? 1.65 : 0.55;
        roadMat.needsUpdate = true;
    }

    if (puddleMats) {
        const op = isRain ? 0.78 : (isNight || isSunset) ? 0.45 : 0.16;
        const tint = isNight ? 0x3b5998 : isSunset ? 0x9a5b42 : 0x3b4d63;
        puddleMats.forEach(m => {
            if (m.isShaderMaterial) return;
            m.opacity = op;
            m.color.setHex(tint);
            m.roughness = isRain ? 0.04 : 0.12;
            m.envMapIntensity = isRain ? 1.85 : 0.9;
        });
    }
}
