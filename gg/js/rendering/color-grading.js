export function applyColorGrading(renderer, timeMode, weather, postProcessor = null) {
    const isNight = timeMode === 'night';
    const isSunset = timeMode === 'sunset';
    const isRain = weather === 'monsoon';

    if (isRain) {
        renderer.toneMappingExposure = isNight ? 1.05 : 0.92;
    } else if (isNight) {
        renderer.toneMappingExposure = 1.12;
    } else if (isSunset) {
        renderer.toneMappingExposure = 1.02;
    } else {
        renderer.toneMappingExposure = 0.94;
    }

    if (postProcessor && typeof postProcessor.setMood === 'function') {
        postProcessor.setMood(timeMode, weather);
    }
}
