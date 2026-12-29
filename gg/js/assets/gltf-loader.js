import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { validateGltfAsset } from './asset-validator.js';

const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');

const gltfLoader = new GLTFLoader();
gltfLoader.setDRACOLoader(dracoLoader);

let gltfEnabled = true;
let manifestPromise = null;
const modelCache = new Map();
const pendingLoads = new Map();

export function setGltfEnabled(on) {
    gltfEnabled = !!on;
}

export function isGltfEnabled() {
    return gltfEnabled;
}

export async function getManifest() {
    if (!manifestPromise) {
        manifestPromise = fetch('assets/models/manifest.json')
            .then(r => (r.ok ? r.json() : {}))
            .catch(() => ({}));
    }
    return manifestPromise;
}

/**
 * Loads, caches, and validates a Blender GLB/GLTF asset listed in assets/models/manifest.json.
 * Uses SkeletonUtils.clone() for skinned/animated characters and preserves gltf.animations.
 * Returns null if disabled, unlisted, or invalid so procedural fallbacks always run cleanly.
 */
export async function loadValidatedGltf(key, category, pathOverride = null) {
    if (!gltfEnabled) return null;

    const manifest = await getManifest();
    const url = pathOverride || manifest?.[category]?.[key];
    if (!url) return null;

    const cloneEntry = entry => {
        if (!entry) return null;
        const cloned = entry.hasSkeleton
            ? SkeletonUtils.clone(entry.scene)
            : entry.scene.clone(true);
        return { scene: cloned, animations: entry.animations, report: entry.report };
    };

    if (modelCache.has(url)) return cloneEntry(modelCache.get(url));
    if (pendingLoads.has(url)) return cloneEntry(await pendingLoads.get(url));

    const promise = new Promise(resolve => {
        gltfLoader.load(
            url,
            gltf => {
                const report = validateGltfAsset(key, category, gltf.scene, true);
                if (report.warnings.length > 0) {
                    console.warn(`[GLTF Validator] ${key} (${url}):`, report.warnings);
                }
                let hasSkeleton = false;
                gltf.scene.traverse(o => { if (o.isSkinnedMesh) hasSkeleton = true; });
                const entry = {
                    scene: gltf.scene,
                    animations: gltf.animations || [],
                    hasSkeleton,
                    report
                };
                modelCache.set(url, entry);
                resolve(entry);
            },
            undefined,
            err => {
                console.warn(`[GLTF Loader] Fallback to procedural for ${key}:`, err?.message || err);
                modelCache.set(url, null);
                resolve(null);
            }
        );
    });

    pendingLoads.set(url, promise);
    const loaded = await promise;
    pendingLoads.delete(url);
    return cloneEntry(loaded);
}
