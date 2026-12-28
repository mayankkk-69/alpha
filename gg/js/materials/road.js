import * as THREE from 'three';
import { getAsphaltTex, getSidewalkTex } from '../textures.js';
import { getPbrSurfaceMaps, applyPolyHavenPbr } from './pbr-loader.js';
import { patchWetRoadMaterial } from '../shaders/wet-road-shader.js';

/**
 * Opaque PBR road & sidewalk materials combining instant procedural maps,
 * Poly Haven photographic PBR upgrades (asphalt_02, concrete_pavement), and wet-road GLSL.
 */
export function createRoadMaterial(roadHex, repX = 1, repY = 1) {
    const baseTex = getAsphaltTex(roadHex);
    const tex = baseTex.clone();
    tex.needsUpdate = true;
    tex.repeat.set(repX, repY);
    tex.userData = { isShared: false };

    const pbr = getPbrSurfaceMaps(`road_${roadHex}_${repX}x${repY}`, baseTex.image, {
        normalStrength: 2.8,
        roughBase: 205,
        roughSpread: 55,
        repeatX: repX,
        repeatY: repY
    });

    const mat = new THREE.MeshStandardMaterial({
        map: tex,
        normalMap: pbr.normalMap,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughnessMap: pbr.roughnessMap,
        roughness: 0.9,
        metalness: 0.0,
        envMapIntensity: 0.45
    });
    applyPolyHavenPbr(mat, 'asphalt_02', {
        repeatX: repX,
        repeatY: repY,
        tint: 0xc2c6cc,
        normalScale: 1.15,
        aoIntensity: 0.7
    });
    return patchWetRoadMaterial(mat);
}

export function createSidewalkMaterial(sidewalkHex) {
    const swTex = getSidewalkTex(sidewalkHex);
    const pbr = getPbrSurfaceMaps(`sw_${sidewalkHex}`, swTex.image, {
        normalStrength: 2.2,
        roughBase: 215,
        roughSpread: 45,
        repeatX: 3,
        repeatY: 3
    });

    const mat = new THREE.MeshStandardMaterial({
        map: swTex,
        normalMap: pbr.normalMap,
        normalScale: new THREE.Vector2(0.65, 0.65),
        roughnessMap: pbr.roughnessMap,
        roughness: 0.92,
        metalness: 0.0,
        envMapIntensity: 0.3
    });
    return applyPolyHavenPbr(mat, 'concrete_pavement', {
        repeatX: 6,
        repeatY: 6,
        tint: 0xcfd3d8,
        normalScale: 0.95,
        aoIntensity: 0.75
    });
}
