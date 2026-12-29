import * as THREE from 'three';

/**
 * Shared global shader uniforms updated once per frame / mood transition (zero per-frame allocations).
 */
export const SHADER_UNIFORMS = {
    uTime: { value: 0 },
    uWetness: { value: 0 },
    uRainIntensity: { value: 0 },
    uNightBoost: { value: 0 },
    uSkyColor: { value: new THREE.Color(0x93c5fd) },
    uHorizonColor: { value: new THREE.Color(0xe2e8f0) },
    uSunColor: { value: new THREE.Color(0xffe9c4) },
    uShadersEnabled: { value: 1.0 }
};

let shadersEnabled = true;

export function setShadersEnabled(on) {
    shadersEnabled = !!on;
    SHADER_UNIFORMS.uShadersEnabled.value = shadersEnabled ? 1.0 : 0.0;
}

export function isShadersEnabled() {
    return shadersEnabled;
}

export function updateShaderEnvironment(timeMode, weather) {
    const isRain = weather === 'monsoon';
    const isNight = timeMode === 'night';
    const isSunset = timeMode === 'sunset';

    SHADER_UNIFORMS.uWetness.value = isRain ? 1.0 : (isNight ? 0.25 : 0.0);
    SHADER_UNIFORMS.uRainIntensity.value = isRain ? 1.0 : 0.0;
    SHADER_UNIFORMS.uNightBoost.value = isNight ? 1.0 : (isSunset || isRain ? 0.55 : 0.12);

    if (isRain) {
        SHADER_UNIFORMS.uSkyColor.value.setHex(0x475569);
        SHADER_UNIFORMS.uHorizonColor.value.setHex(0x94a3b8);
        SHADER_UNIFORMS.uSunColor.value.setHex(0xcbd5e1);
    } else if (isNight) {
        SHADER_UNIFORMS.uSkyColor.value.setHex(0x0f172a);
        SHADER_UNIFORMS.uHorizonColor.value.setHex(0x1e293b);
        SHADER_UNIFORMS.uSunColor.value.setHex(0x60a5fa);
    } else if (isSunset) {
        SHADER_UNIFORMS.uSkyColor.value.setHex(0x7c3aed);
        SHADER_UNIFORMS.uHorizonColor.value.setHex(0xfb923c);
        SHADER_UNIFORMS.uSunColor.value.setHex(0xffb36b);
    } else {
        SHADER_UNIFORMS.uSkyColor.value.setHex(0x38bdf8);
        SHADER_UNIFORMS.uHorizonColor.value.setHex(0xe0f2fe);
        SHADER_UNIFORMS.uSunColor.value.setHex(0xfff4cc);
    }
}
