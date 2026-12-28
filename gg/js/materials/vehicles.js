import * as THREE from 'three';

export function createCarPaintMaterial(colorHex) {
    return new THREE.MeshPhysicalMaterial({
        color: colorHex,
        roughness: 0.2,
        metalness: 0.46,
        clearcoat: 0.94,
        clearcoatRoughness: 0.08,
        envMapIntensity: 1.38
    });
}

export const sharedTireMaterial = new THREE.MeshStandardMaterial({ color: 0x141518, roughness: 0.88, envMapIntensity: 0.45 });
export const sharedRimMaterial = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.16, envMapIntensity: 1.25 });
export const sharedChromeMaterial = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, metalness: 0.94, roughness: 0.12, envMapIntensity: 1.45 });
export const sharedDarkTrimMaterial = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, envMapIntensity: 0.75 });
