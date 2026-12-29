import * as THREE from 'three';
import { getShutterTex } from '../textures.js';
import { getPbrSurfaceMaps, applyPolyHavenPbr } from './pbr-loader.js';

let facadeCounter = 0;
export function createFacadeMaterial(facadeTex) {
    const pbr = getPbrSurfaceMaps(`fac_${facadeCounter++}`, facadeTex.map?.image, {
        normalStrength: 2.0,
        roughBase: 205,
        roughSpread: 65
    });
    const mat = new THREE.MeshStandardMaterial({
        map: facadeTex.map,
        normalMap: pbr.normalMap,
        normalScale: new THREE.Vector2(0.52, 0.52),
        roughnessMap: pbr.roughnessMap,
        emissive: 0xffffff,
        emissiveMap: facadeTex.emissiveMap,
        emissiveIntensity: 0,
        roughness: 0.84,
        envMapIntensity: 0.42
    });
    return applyPolyHavenPbr(mat, 'damaged_plaster', {
        keepDiffuse: true,
        repeatX: 2,
        repeatY: 2,
        normalScale: 0.55,
        aoIntensity: 0.45
    });
}

const shutterCache = new Map();
export function createShutterMaterial(hex) {
    if (shutterCache.has(hex)) return shutterCache.get(hex);
    const tex = getShutterTex(hex);
    const pbr = getPbrSurfaceMaps(`shut_${hex}`, tex.image, {
        normalStrength: 3.0,
        roughBase: 145,
        roughSpread: 55
    });
    const mat = new THREE.MeshStandardMaterial({
        map: tex,
        normalMap: pbr.normalMap,
        normalScale: new THREE.Vector2(0.8, 0.8),
        roughnessMap: pbr.roughnessMap,
        roughness: 0.58,
        metalness: 0.48,
        envMapIntensity: 0.65
    });
    applyPolyHavenPbr(mat, 'corrugated_iron', {
        keepDiffuse: true,
        repeatX: 1.5,
        repeatY: 1.5,
        normalScale: 0.85,
        aoIntensity: 0.5
    });
    shutterCache.set(hex, mat);
    return mat;
}

export const sharedParapetMaterial = applyPolyHavenPbr(
    new THREE.MeshStandardMaterial({ color: 0xbcb8b0, roughness: 0.88 }),
    'damaged_plaster',
    { repeatX: 2, repeatY: 1, tint: 0xbab6ae, normalScale: 0.7 }
);
export const sharedIronMaterial = new THREE.MeshStandardMaterial({ color: 0x1e242b, metalness: 0.65, roughness: 0.48 });
export const sharedAcMaterial = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.62, metalness: 0.25 });
export const sharedPipeMaterial = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.68, metalness: 0.35 });
export const sharedMumtyMaterial = applyPolyHavenPbr(
    new THREE.MeshStandardMaterial({ color: 0xaba79f, roughness: 0.88 }),
    'damaged_plaster',
    { repeatX: 2, repeatY: 2, tint: 0xaba79f, normalScale: 0.65 }
);
export const sharedWindowRecessMaterial = new THREE.MeshStandardMaterial({
    color: 0x0f1724,
    emissive: 0x0b1624,
    emissiveIntensity: 0.22,
    roughness: 0.08,
    metalness: 0.85,
    envMapIntensity: 1.45
});
export const sharedFrameMaterial = new THREE.MeshStandardMaterial({ color: 0x262f3d, roughness: 0.52, metalness: 0.45 });
export const sharedTankBlackMaterial = new THREE.MeshStandardMaterial({ color: 0x161b24, roughness: 0.62 });
export const sharedTankBlueMaterial = new THREE.MeshStandardMaterial({ color: 0x1d4e6b, roughness: 0.58 });

export function createParapetMaterial() {
    return sharedParapetMaterial;
}
