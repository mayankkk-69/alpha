import * as THREE from 'three';
import { markSharedTex } from '../textures.js';

const pbrCache = new Map();
const polyHavenCache = new Map();
const polyHavenPending = new Map();
const texLoader = new THREE.TextureLoader();
texLoader.setCrossOrigin('anonymous');

let pbrEnabled = true;

export function setPbrEnabled(on) {
    pbrEnabled = !!on;
}

export function isPbrEnabled() {
    return pbrEnabled;
}

/**
 * Generates physically consistent Sobel tangent-space NormalMap and micro-grain RoughnessMap
 * from any diffuse CanvasTexture as an immediate procedural fallback.
 */
export function getPbrSurfaceMaps(key, sourceCanvas, opts = {}) {
    if (!pbrEnabled || !sourceCanvas) return { normalMap: null, roughnessMap: null };
    const cacheKey = `pbr_${key}`;
    if (pbrCache.has(cacheKey)) return pbrCache.get(cacheKey);

    const w = sourceCanvas.width;
    const h = sourceCanvas.height;
    const srcCtx = sourceCanvas.getContext('2d', { willReadFrequently: true });
    const srcData = srcCtx.getImageData(0, 0, w, h).data;

    const nCanvas = document.createElement('canvas');
    nCanvas.width = w; nCanvas.height = h;
    const nCtx = nCanvas.getContext('2d', { willReadFrequently: true });
    const nImg = nCtx.createImageData(w, h);
    const nData = nImg.data;

    const rCanvas = document.createElement('canvas');
    rCanvas.width = w; rCanvas.height = h;
    const rCtx = rCanvas.getContext('2d', { willReadFrequently: true });
    const rImg = rCtx.createImageData(w, h);
    const rData = rImg.data;

    const strength = opts.normalStrength ?? 2.4;
    const roughBase = opts.roughBase ?? 195;
    const roughSpread = opts.roughSpread ?? 48;
    const repX = opts.repeatX ?? 1;
    const repY = opts.repeatY ?? 1;

    const lumAt = (x, y) => {
        const cx = ((x % w) + w) % w;
        const cy = ((y % h) + h) % h;
        const idx = (cy * w + cx) * 4;
        return (srcData[idx] * 0.299 + srcData[idx + 1] * 0.587 + srcData[idx + 2] * 0.114) / 255;
    };

    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const tl = lumAt(x - 1, y - 1);
            const t  = lumAt(x,     y - 1);
            const tr = lumAt(x + 1, y - 1);
            const l  = lumAt(x - 1, y);
            const c  = lumAt(x,     y);
            const r  = lumAt(x + 1, y);
            const bl = lumAt(x - 1, y + 1);
            const b  = lumAt(x,     y + 1);
            const br = lumAt(x + 1, y + 1);

            const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
            const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);
            let nx = -dx * strength;
            let ny = -dy * strength;
            let nz = 1.0;
            const len = Math.hypot(nx, ny, nz) || 1;
            nx /= len; ny /= len; nz /= len;

            const idx = (y * w + x) * 4;
            nData[idx]     = Math.round((nx * 0.5 + 0.5) * 255);
            nData[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
            nData[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
            nData[idx + 3] = 255;

            const rv = Math.max(24, Math.min(255, Math.round(roughBase + (0.5 - c) * roughSpread)));
            rData[idx] = rv;
            rData[idx + 1] = rv;
            rData[idx + 2] = rv;
            rData[idx + 3] = 255;
        }
    }

    nCtx.putImageData(nImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);

    const normalMap = new THREE.CanvasTexture(nCanvas);
    normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
    normalMap.repeat.set(repX, repY);
    markSharedTex(normalMap);

    const roughnessMap = new THREE.CanvasTexture(rCanvas);
    roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
    roughnessMap.repeat.set(repX, repY);
    markSharedTex(roughnessMap);

    const bundle = { normalMap, roughnessMap };
    pbrCache.set(cacheKey, bundle);
    return bundle;
}

function loadTexAsync(url, isColor, repX, repY) {
    return new Promise(resolve => {
        texLoader.load(
            url,
            tex => {
                tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
                tex.repeat.set(repX, repY);
                if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
                markSharedTex(tex);
                resolve(tex);
            },
            undefined,
            () => resolve(null)
        );
    });
}

async function fetchPolyHavenTextures(slug) {
    if (polyHavenCache.has(slug)) return polyHavenCache.get(slug);
    if (polyHavenPending.has(slug)) return polyHavenPending.get(slug);

    const promise = (async () => {
        try {
            const resp = await fetch(`https://api.polyhaven.com/files/${slug}`);
            if (!resp.ok) return null;
            const json = await resp.json();
            const pick = slot =>
                json?.[slot]?.['1k']?.jpg?.url ||
                json?.[slot]?.['1k']?.png?.url ||
                null;
            const urls = {
                diff: pick('Diffuse'),
                nor: pick('nor_gl') || pick('Nor_gl'),
                rough: pick('Rough') || pick('rough'),
                ao: pick('AO') || pick('ao')
            };
            const [map, normalMap, roughnessMap, aoMap] = await Promise.all([
                urls.diff ? loadTexAsync(urls.diff, true, 1, 1) : null,
                urls.nor ? loadTexAsync(urls.nor, false, 1, 1) : null,
                urls.rough ? loadTexAsync(urls.rough, false, 1, 1) : null,
                urls.ao ? loadTexAsync(urls.ao, false, 1, 1) : null
            ]);
            const res = (map || normalMap) ? { map, normalMap, roughnessMap, aoMap } : null;
            polyHavenCache.set(slug, res);
            return res;
        } catch {
            return null;
        } finally {
            polyHavenPending.delete(slug);
        }
    })();

    polyHavenPending.set(slug, promise);
    return promise;
}

/**
 * Asynchronously upgrades a MeshStandardMaterial with real 1K photographic Poly Haven PBR maps
 * (albedo, normalMap, roughnessMap, aoMap) with UV tiling & caching, preserving procedural fallbacks.
 */
export function applyPolyHavenPbr(material, slug, opts = {}) {
    if (!pbrEnabled || !material || !slug) return material;
    const repX = opts.repeatX ?? 1;
    const repY = opts.repeatY ?? 1;
    const normalScale = opts.normalScale ?? 1.0;

    fetchPolyHavenTextures(slug).then(set => {
        if (!set || !pbrEnabled) return;
        const cloneRepeat = (srcTex) => {
            if (!srcTex) return null;
            if (repX === 1 && repY === 1) return srcTex;
            const t = srcTex.clone();
            t.repeat.set(repX, repY);
            t.needsUpdate = true;
            t.userData = { isShared: true };
            return t;
        };

        if (set.map && !opts.keepDiffuse) {
            material.map = cloneRepeat(set.map);
            if (opts.tint !== undefined) material.color.setHex(opts.tint);
        }
        if (set.normalMap) {
            material.normalMap = cloneRepeat(set.normalMap);
            material.normalScale.set(normalScale, normalScale);
        }
        if (set.roughnessMap) {
            material.roughnessMap = cloneRepeat(set.roughnessMap);
        }
        if (set.aoMap) {
            material.aoMap = cloneRepeat(set.aoMap);
            material.aoMapIntensity = opts.aoIntensity ?? 0.65;
        }
        material.needsUpdate = true;
    });
    return material;
}
