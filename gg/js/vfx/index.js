import { createParticleEngine } from './particles.js';
import { createQuarksSystem } from './quarks-system.js';
import { createDriftVFX } from './drift.js';
import { createNitroVFX } from './nitro.js';
import { createCollisionVFX } from './collision.js';
import { createWeatherVFX } from './weather.js';
import { createVehicleEffectsVFX } from './vehicle-effects.js';
import { createEnvironmentVFX } from './environment.js';
import { createCameraEffectsVFX } from './camera-effects.js';

export function createVFXSystem(fxGroup, quality) {
    const particles = createParticleEngine(fxGroup, quality.particlePool);
    const quarks = createQuarksSystem(fxGroup, quality);
    const drift = createDriftVFX(fxGroup, quality.skidPool);
    const nitro = createNitroVFX();
    const collision = createCollisionVFX();
    const weather = createWeatherVFX();
    const vehicle = createVehicleEffectsVFX();
    const environment = createEnvironmentVFX();
    const camera = createCameraEffectsVFX();

    return { particles, quarks, drift, nitro, collision, weather, vehicle, environment, camera };
}
