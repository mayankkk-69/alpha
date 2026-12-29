import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

/**
 * Poly Haven CC0 1K HDRI presets for each mood, with local assets/hdri/ override
 * and immediate high-dynamic-range procedural sky PMREM fallback.
 */
const HDRI_SOURCES = {
    day: {
        local: 'assets/hdri/day.hdr',
        remote: 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/kloofendal_48d_partly_cloudy_puresky_1k.hdr',
        intensity: 0.72
    },
    sunset: {
        local: 'assets/hdri/sunset.hdr',
        remote: 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/venice_sunset_1k.hdr',
        intensity: 0.85
    },
    night: {
        local: 'assets/hdri/night.hdr',
        remote: 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/moonless_golf_1k.hdr',
        intensity: 0.42
    },
    monsoon: {
        local: 'assets/hdri/monsoon.hdr',
        remote: 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/overcast_soil_puresky_1k.hdr',
        intensity: 0.65
    }
};

export function createHdriManager(renderer, scene, quality) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const rgbeLoader = new RGBELoader();
    rgbeLoader.setDataType(THREE.HalfFloatType);

    const cache = new Map();
    const loading = new Map();
    let proceduralRT = null;
    let enabled = quality.useHDRI !== false;
    let activeMood = 'day';

    function getMoodKey(timeMode, weather) {
        if (weather === 'monsoon') return 'monsoon';
        if (timeMode === 'sunset') return 'sunset';
        if (timeMode === 'night') return 'night';
        return 'day';
    }

    function applyProceduralFallback(skyMesh, moodKey) {
        if (!skyMesh) return;
        const envScene = new THREE.Scene();
        envScene.background = scene.background;
        const skyClone = new THREE.Mesh(
            new THREE.SphereGeometry(20, 16, 12),
            skyMesh.material.clone()
        );
        envScene.add(skyClone);

        // Add bright HDR directional sun/horizon accent so procedural fallback still gives crisp clearcoat highlights
        const sunAccent = new THREE.Mesh(
            new THREE.SphereGeometry(1.6, 8, 8),
            new THREE.MeshBasicMaterial({
                color: moodKey === 'sunset' ? 0xffa654 : moodKey === 'night' ? 0x93c5fd : 0xfff5d6
            })
        );
        sunAccent.material.color.multiplyScalar(moodKey === 'night' ? 1.5 : moodKey === 'monsoon' ? 1.8 : 4.2);
        sunAccent.position.set(12, moodKey === 'sunset' ? 3.5 : 10, -14);
        envScene.add(sunAccent);

        const nextRT = pmrem.fromScene(envScene, 0.035);
        if (proceduralRT) proceduralRT.dispose();
        proceduralRT = nextRT;

        skyClone.geometry.dispose();
        skyClone.material.dispose();
        sunAccent.geometry.dispose();
        sunAccent.material.dispose();

        if (!enabled || !cache.has(moodKey)) {
            scene.environment = proceduralRT.texture;
            scene.environmentIntensity = (HDRI_SOURCES[moodKey]?.intensity ?? 0.65) * 0.72;
        }
    }

    function loadHdrUrl(url) {
        return new Promise((resolve, reject) => {
            rgbeLoader.load(
                url,
                tex => {
                    tex.mapping = THREE.EquirectangularReflectionMapping;
                    const rt = pmrem.fromEquirectangular(tex);
                    tex.dispose();
                    resolve(rt);
                },
                undefined,
                reject
            );
        });
    }

    async function ensureMoodHdri(moodKey) {
        if (!enabled) return;
        if (cache.has(moodKey)) {
            if (activeMood === moodKey) {
                scene.environment = cache.get(moodKey).texture;
                scene.environmentIntensity = HDRI_SOURCES[moodKey].intensity;
            }
            return;
        }
        if (loading.has(moodKey)) return;

        const src = HDRI_SOURCES[moodKey] || HDRI_SOURCES.day;
        const promise = (async () => {
            try {
                // Load Poly Haven 1K HDRI directly without triggering 404 console errors for unpopulated local files
                const rt = await loadHdrUrl(src.remote);
                cache.set(moodKey, rt);
                if (enabled && activeMood === moodKey) {
                    scene.environment = rt.texture;
                    scene.environmentIntensity = src.intensity;
                }
            } catch {
                // Offline or blocked CDN: silently keep high-dynamic-range procedural fallback
            } finally {
                loading.delete(moodKey);
            }
        })();
        loading.set(moodKey, promise);
    }

    function applyMood(timeMode, weather, skyMesh) {
        const moodKey = getMoodKey(timeMode, weather);
        activeMood = moodKey;
        applyProceduralFallback(skyMesh, moodKey);

        if (enabled) {
            if (cache.has(moodKey)) {
                scene.environment = cache.get(moodKey).texture;
                scene.environmentIntensity = HDRI_SOURCES[moodKey].intensity;
            } else {
                ensureMoodHdri(moodKey);
            }
        }
    }

    function setEnabled(on, timeMode = 'day', weather = 'clear', skyMesh = null) {
        enabled = !!on;
        applyMood(timeMode, weather, skyMesh);
    }

    function dispose() {
        cache.forEach(rt => rt.dispose());
        cache.clear();
        if (proceduralRT) proceduralRT.dispose();
        pmrem.dispose();
    }

    return {
        isEnabled: () => enabled,
        applyMood,
        setEnabled,
        dispose
    };
}
