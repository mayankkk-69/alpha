import * as THREE from 'three';

export function createTintedGlassMaterial() {
    return new THREE.MeshPhysicalMaterial({
        color: 0x0c1b2e,
        roughness: 0.06,
        metalness: 0.35,
        transparent: true,
        opacity: 0.58,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        envMapIntensity: 1.35
    });
}
