import * as THREE from 'three';
import { markSharedTex } from './textures.js';

/**
 * Loads a real 3x3 stitched satellite mosaic centered on Connaught Place, New Delhi
 * through the local PHP caching proxy (api/tile.php) to avoid CORS tainting on WebGL & Radar.
 */
const DEFAULT_CENTER = { lat: 28.6315, lon: 77.2167, zoom: 17 };
const TILE_SIZE = 256;
const GRID = 3; // 3x3 = 768x768 lightweight zoom-17 mosaic (9 requests instead of 25)

let stitchedCanvas = null;
let satelliteTexture = null;
let loadPromise = null;
let loadedOk = false;

function latLonToTile(lat, lon, z) {
    const n = 2 ** z;
    const x = Math.floor(((lon + 180) / 360) * n);
    const latRad = (lat * Math.PI) / 180;
    const y = Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n);
    return { x, y };
}

function loadTileImage(url) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = url;
    });
}

export function getSatelliteCanvas() {
    return loadedOk ? stitchedCanvas : null;
}

export function getSatelliteTexture() {
    return loadedOk ? satelliteTexture : null;
}

export function isSatelliteLoaded() {
    return loadedOk;
}

export function loadDelhiSatelliteMap() {
    if (loadPromise) return loadPromise;

    const cfg = window.GALLI_CONFIG || {};
    const proxy = cfg.tileProxyUrl || 'api/tile.php';
    const center = cfg.delhiCenter || DEFAULT_CENTER;
    const { x: cx, y: cy } = latLonToTile(center.lat, center.lon, center.zoom);

    const canvas = document.createElement('canvas');
    canvas.width = TILE_SIZE * GRID;
    canvas.height = TILE_SIZE * GRID;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const tasks = [];
    const half = Math.floor(GRID / 2);
    for (let dy = -half; dy <= half; dy++) {
        for (let dx = -half; dx <= half; dx++) {
            const tx = cx + dx;
            const ty = cy + dy;
            const url = `${proxy}?z=${center.zoom}&x=${tx}&y=${ty}`;
            tasks.push(
                loadTileImage(url)
                    .then(img => {
                        ctx.drawImage(img, (dx + half) * TILE_SIZE, (dy + half) * TILE_SIZE, TILE_SIZE, TILE_SIZE);
                        return true;
                    })
                    .catch(() => false)
            );
        }
    }

    loadPromise = Promise.all(tasks).then(results => {
        const successes = results.filter(Boolean).length;
        if (successes >= 3) {
            stitchedCanvas = canvas;
            satelliteTexture = new THREE.CanvasTexture(canvas);
            satelliteTexture.colorSpace = THREE.SRGBColorSpace;
            satelliteTexture.wrapS = THREE.ClampToEdgeWrapping;
            satelliteTexture.wrapT = THREE.ClampToEdgeWrapping;
            markSharedTex(satelliteTexture);
            loadedOk = true;
            return { ok: true, loaded: successes, total: GRID * GRID, texture: satelliteTexture };
        }
        loadedOk = false;
        return { ok: false, loaded: successes, total: GRID * GRID, texture: null };
    });

    return loadPromise;
}
