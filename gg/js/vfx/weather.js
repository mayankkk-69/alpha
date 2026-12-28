import { sfx } from '../audio.js';

export function createWeatherVFX() {
    let thunderCD = 12;

    function update(dt, rainLines, ripples, puddles, particles, state, weather, driftVFX = null, quarks = null) {
        const isMonsoon = weather === 'monsoon';
        if (rainLines && rainLines.visible) {
            rainLines.position.set(state.x, 0, state.z);
            const arr = rainLines.geometry.attributes.position.array;
            for (let i = 0; i < arr.length; i += 6) {
                arr[i + 1] -= 44 * dt;
                arr[i + 4] -= 44 * dt;
                if (arr[i + 1] < 0) {
                    arr[i + 1] = 44;
                    arr[i + 4] = 42.4;
                }
            }
            rainLines.geometry.attributes.position.needsUpdate = true;

            thunderCD -= dt;
            if (thunderCD <= 0) {
                thunderCD = 14 + Math.random() * 14;
                const fl = document.getElementById('flashOverlay');
                if (fl) {
                    fl.style.opacity = '0.35';
                    setTimeout(() => { fl.style.opacity = '0'; }, 90);
                }
                sfx.playThunder();
            }

            ripples.forEach(r => {
                r.t = (r.t + dt * 1.8) % 2.2;
                const s = 0.4 + r.t * 1.6;
                r.mesh.scale.set(s, s, 1);
                r.mesh.material.opacity = Math.max(0, 0.55 - r.t * 0.26);
            });
        } else {
            ripples.forEach(r => { r.mesh.material.opacity = 0; });
        }

        // Subtle sunlit floating dust motes & golden shimmer in dry Day / Sunset
        if (state.started && !state.inGarage && !isMonsoon && Math.random() < 0.2) {
            particles.emitGlow(
                state.x + (Math.random() - 0.5) * 24,
                0.7 + Math.random() * 4.2,
                state.z + (Math.random() - 0.5) * 24,
                0xfef08a,
                0.22,
                { scale: 0.22, life: 1.35, grow: 0.04, spread: 0.65, opacity: 0.34 }
            );
        }

        // Wheel water spray, bouncing droplets, specular puddle shimmer & wet tire trails
        if (state.started && !state.inGarage && Math.abs(state.speedKmh) > 16) {
            const inPuddle = puddles.some(p => Math.hypot(p.x - state.x, p.z - state.z) < p.r);
            if (inPuddle || isMonsoon) {
                const bx = Math.sin(state.heading), bz = Math.cos(state.heading);
                const sx = Math.cos(state.heading), sz = -Math.sin(state.heading);

                if (driftVFX && inPuddle && Math.random() < 0.65) {
                    driftVFX.stamp(state.x + bx * 0.9 + sx * 0.55, state.z + bz * 0.9 + sz * 0.55, state.heading);
                    driftVFX.stamp(state.x + bx * 0.9 - sx * 0.55, state.z + bz * 0.9 - sz * 0.55, state.heading);
                }

                if (Math.random() < (inPuddle ? 0.85 : 0.42)) {
                    const usedQuarks = quarks?.emitWaterSpray(state.x + bx * 1.1, state.z + bz * 1.1);
                    // Fine mist spray
                    if (!usedQuarks) {
                        particles.emit(state.x + bx * 1.15, 0.24, state.z + bz * 1.15, 0xe0f2fe, 1.8, {
                            scale: 0.72, life: 0.38, grow: 1.5, spread: 1.9, opacity: 0.45
                        });
                    }
                    // Specular water droplets with gravity
                    if (inPuddle) {
                        particles.emitGlow(state.x + bx * 0.9 + sx * 0.6, 0.35, state.z + bz * 0.9 + sz * 0.6, 0xe0f2fe, 3.4, {
                            gravity: 13, scale: 0.34, life: 0.42, grow: -0.08, spread: 3.4, opacity: 0.92
                        });
                        particles.emitGlow(state.x + bx * 0.9 - sx * 0.6, 0.35, state.z + bz * 0.9 - sz * 0.6, 0xbae6fd, 3.4, {
                            gravity: 13, scale: 0.32, life: 0.42, grow: -0.08, spread: 3.4, opacity: 0.9
                        });
                        if (Math.random() < 0.24) sfx.playSplash();
                    }
                }
            }
        }
    }

    return { update };
}
