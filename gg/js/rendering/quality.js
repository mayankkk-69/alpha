export const QUALITY_PRESETS = {
    low: {
        name: 'low',
        maxPixelRatio: 1.0,
        shadowMapSize: 1024,
        shadowExtent: 60,
        maxAnisotropy: 4,
        textureQuality: 'medium',
        particlePool: 120,
        skidPool: 100,
        rainCount: 800,
        nearbyPointLights: 1,
        enableBloom: false,
        useHDRI: false,
        usePBRMaps: false,
        aoQuality: 'low',
        reflectionQuality: 'low',
        particleQuality: 'low',
        enableLOD: true,
        fogQuality: 'standard',
        npcDetailDist: 40,
        trafficDetailDist: 55
    },
    medium: {
        name: 'medium',
        maxPixelRatio: 1.25,
        shadowMapSize: 1024,
        shadowExtent: 64,
        maxAnisotropy: 8,
        textureQuality: 'medium',
        particlePool: 160,
        skidPool: 140,
        rainCount: 1000,
        nearbyPointLights: 2,
        enableBloom: true,
        useHDRI: true,
        usePBRMaps: true,
        aoQuality: 'medium',
        reflectionQuality: 'medium',
        particleQuality: 'medium',
        enableLOD: true,
        fogQuality: 'high',
        npcDetailDist: 50,
        trafficDetailDist: 70
    },
    high: {
        name: 'high',
        maxPixelRatio: 1.35,
        shadowMapSize: 1024,
        shadowExtent: 52,
        maxAnisotropy: 8,
        textureQuality: 'high',
        particlePool: 180,
        skidPool: 140,
        rainCount: 900,
        nearbyPointLights: 2,
        enableBloom: true,
        useHDRI: true,
        usePBRMaps: true,
        aoQuality: 'medium',
        reflectionQuality: 'high',
        particleQuality: 'high',
        enableLOD: true,
        fogQuality: 'high',
        npcDetailDist: 45,
        trafficDetailDist: 65
    }
};

export function detectQualityPreset() {
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || window.innerWidth < 768;
    const cores = navigator.hardwareConcurrency || 4;
    if (isMobile) return QUALITY_PRESETS.low;
    if (cores <= 4) return QUALITY_PRESETS.medium;
    return QUALITY_PRESETS.high;
}
