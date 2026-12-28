import * as THREE from 'three';
import { disposeWorldGroup, markSharedTex, getGlowSpriteTex } from '../textures.js';
import { loadValidatedGltf } from '../assets/gltf-loader.js';
import { createFountainWaterMaterial } from '../shaders/water-shader.js';
import { applyPolyHavenPbr } from '../materials/pbr-loader.js';
import { worldData } from '../world.js';

const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3(0, -1, 0);
const _raycaster = new THREE.Raycaster();
let rayTargets = [];

/**
 * Builds & visually enhances Map 2 ("Sea Keep Island") from sea_keep_lonely_watcher.glb:
 * - Upgrades Sea_Sea_0 & outer ocean to animated GLSL Fresnel water
 * - Applies max anisotropy + PBR roughness/env calibration to stone, cliffs & sand
 * - Strips static embedded Sky dome so dynamic Day/Sunset/Night/Monsoon lighting & HDRI shine
 * - Adds a warm watchtower beacon light + glow sprite at the keep's highest peak
 */
export async function buildSeaKeepMap(cityGroup) {
    disposeWorldGroup(cityGroup);

    worldData.colliders = [];
    worldData.speedBreakers = [];
    worldData.puddles = [];
    worldData.ripples = [];
    worldData.speedCams = [];
    worldData.landmarks = [{ x: 0, z: 0, name: 'Sea Keep', color: '#38bdf8' }];
    worldData.missionPads = [];
    worldData.lampSprites = [];
    worldData.lampPools = [];
    worldData.lampPositions = [];
    worldData.trees = [];
    worldData.facadeMats = [];
    worldData.puddleMats = [];
    rayTargets = [];

    const oceanWaterMat = createFountainWaterMaterial();

    // Extended animated ocean plane so horizon blends cleanly into atmospheric fog
    const seaFloor = new THREE.Mesh(
        new THREE.PlaneGeometry(760, 760).rotateX(-Math.PI / 2),
        oceanWaterMat
    );
    seaFloor.position.y = -0.04;
    seaFloor.receiveShadow = true;
    cityGroup.add(seaFloor);

    const res = await loadValidatedGltf('sea_keep', 'map');
    if (!res) {
        return { ok: false };
    }

    const model = res.scene;
    let seaY = null;

    // Enhance all embedded GLB meshes & materials
    model.traverse(obj => {
        if (/^Sky/i.test(obj.name)) {
            obj.visible = false;
            return;
        }
        if (obj.isMesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;

            if (/^Sea/i.test(obj.name)) {
                obj.material = oceanWaterMat;
                obj.castShadow = false;
                return;
            }

            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            mats.forEach(m => {
                if (!m) return;
                ['map', 'normalMap', 'roughnessMap', 'aoMap', 'emissiveMap'].forEach(slot => {
                    if (m[slot]) markSharedTex(m[slot]);
                });
                if (/Sand/i.test(obj.name)) {
                    m.roughness = 0.9;
                    m.metalness = 0.0;
                    m.envMapIntensity = 0.48;
                } else {
                    m.roughness = Math.min(0.86, Math.max(0.5, m.roughness ?? 0.76));
                    m.envMapIntensity = 0.72;
                    applyPolyHavenPbr(m, 'damaged_plaster', { keepDiffuse: true, repeatX: 4, repeatY: 4, normalScale: 0.82 });
                }
                m.needsUpdate = true;
            });
        }
    });

    // Normalize scale to ~280m island arena
    const rawBox = new THREE.Box3().setFromObject(model);
    const rawSize = new THREE.Vector3();
    rawBox.getSize(rawSize);
    const span = Math.max(rawSize.x, rawSize.z, 1);
    const scale = 280 / span;
    model.scale.multiplyScalar(scale);
    model.updateMatrixWorld(true);

    // Align Sea surface to y = 0 and center island around origin
    model.traverse(obj => {
        if (/^Sea/i.test(obj.name) && obj.isMesh && seaY === null) {
            const sb = new THREE.Box3().setFromObject(obj);
            seaY = sb.max.y;
        }
        if (obj.isMesh && obj.visible && !/^Sky/i.test(obj.name)) {
            rayTargets.push(obj);
        }
    });

    const scaledBox = new THREE.Box3().setFromObject(model);
    const center = new THREE.Vector3();
    scaledBox.getCenter(center);
    model.position.x -= center.x;
    model.position.z -= center.z;
    model.position.y -= (seaY !== null ? seaY : scaledBox.min.y);
    model.updateMatrixWorld(true);

    // Add warm watchtower beacon light + additive halo at the fortress peak
    const finalBox = new THREE.Box3().setFromObject(model);
    const peakY = Math.max(12, finalBox.max.y - 1.5);
    const beaconLight = new THREE.PointLight(0xffb347, 45, 95, 1.4);
    beaconLight.position.set(0, peakY, 0);
    const beaconSprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: getGlowSpriteTex(),
        color: 0xffc86b,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false
    }));
    beaconSprite.position.set(0, peakY, 0);
    beaconSprite.scale.set(14, 14, 1);
    worldData.lampSprites.push(beaconSprite);

    cityGroup.add(model, beaconLight, beaconSprite);
    return { ok: true, report: res.report };
}

export function clearSeaKeepTargets() {
    rayTargets = [];
}

/**
 * Raycasts downward onto the Sea Keep island & sea geometry so vehicles drive smoothly
 * across beach, ramps, and fortress terrain.
 */
export function sampleSeaKeepGroundY(x, z, curY = 0) {
    if (!rayTargets.length) return 0;
    _rayOrigin.set(x, 140, z);
    _raycaster.set(_rayOrigin, _rayDir);
    const hits = _raycaster.intersectObjects(rayTargets, false);
    if (hits.length > 0) {
        const y = hits[0].point.y;
        // Clamp sudden vertical rock walls so vehicles drive smoothly up ramps instead of snapping onto roofs
        if (y >= -0.2 && y <= 45 && Math.abs(y - curY) < 4.5) return Math.max(0, y);
    }
    return Math.max(0, curY);
}
