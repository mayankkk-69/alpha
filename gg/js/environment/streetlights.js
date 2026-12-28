import * as THREE from 'three';
import { getGlowSpriteTex } from '../textures.js';
import { createLocalizedShading } from '../rendering/shadows.js';
import { loadValidatedGltf } from '../assets/gltf-loader.js';
import { enhancePropGlb } from '../assets/glb-enhancer.js';

function sharedGeo(geo) {
    geo.userData = { isShared: true };
    return geo;
}

const GEO_SL_BASE = sharedGeo(new THREE.CylinderGeometry(0.18, 0.24, 0.55, 8));
const GEO_SL_POLE = sharedGeo(new THREE.CylinderGeometry(0.08, 0.12, 5.5, 8));
const GEO_SL_ARM = sharedGeo(new THREE.BoxGeometry(1.1, 0.08, 0.09));
const GEO_SL_HOUSING = sharedGeo(new THREE.BoxGeometry(0.46, 0.14, 0.28));
const GEO_SL_POOL = sharedGeo(new THREE.PlaneGeometry(11, 11).rotateX(-Math.PI / 2));
const sharedSlDarkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6, metalness: 0.5 });

/**
 * Complete streetlight pole with curved bracket arm, lamp housing, additive glow halo sprite,
 * feathered ground pool, and base contact shading flush at sidewalk y = 0.24.
 */
export function createStreetlight(lx, lz, poleMat, lampCol) {
    const g = new THREE.Group();
    const glowTex = getGlowSpriteTex();

    const base = new THREE.Mesh(GEO_SL_BASE, sharedSlDarkMat);
    base.position.set(lx, 0.24 + 0.275, lz);

    const lp = new THREE.Mesh(GEO_SL_POLE, poleMat);
    lp.position.set(lx, 0.24 + 2.75, lz);
    lp.castShadow = true;

    const arm = new THREE.Mesh(GEO_SL_ARM, poleMat);
    arm.position.set(lx - 0.5, 0.24 + 5.45, lz);
    const housing = new THREE.Mesh(GEO_SL_HOUSING, sharedSlDarkMat);
    housing.position.set(lx - 1.0, 0.24 + 5.4, lz);

    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTex,
        color: lampCol,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false
    }));
    sprite.position.set(lx - 1.0, 5.45, lz);
    sprite.scale.set(4.5, 4.5, 1);

    const poolMat = new THREE.MeshBasicMaterial({
        map: glowTex,
        color: lampCol,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false
    });
    const poolDecal = new THREE.Mesh(GEO_SL_POOL, poolMat);
    poolDecal.position.set(lx - 1.0, 0.26, lz);

    const baseShade = createLocalizedShading(1.15, lx, lz, 0.252, 0.28);
    g.add(base, lp, arm, housing, sprite, poolDecal, baseShade);
    const slKey = Math.abs(Math.round(lx + lz)) % 2 === 0 ? 'streetlight' : 'streetlight_alt';
    loadValidatedGltf(slKey, 'prop').then(res => {
        if (!res || !g.parent) return;
        const model = enhancePropGlb(res.scene, 'streetlight');
        const box = new THREE.Box3().setFromObject(model);
        const sz = new THREE.Vector3();
        box.getSize(sz);
        const scale = sz.y > 0.0001 ? 5.9 / sz.y : 1;
        model.scale.multiplyScalar(scale);
        model.rotation.y = Math.PI / 2;
        model.updateMatrixWorld(true);
        const fitted = new THREE.Box3().setFromObject(model);
        const c = new THREE.Vector3();
        fitted.getCenter(c);
        // Align pole base near sidewalk edge (lx) with lamp arm overhanging toward -X road
        model.position.set(lx - fitted.max.x + 0.25, 0.24 - fitted.min.y, lz - c.z);
        g.remove(base, lp, arm, housing);
        g.add(model);
    });
    return { group: g, sprite, poolMat };
}
