import { animateHumanoidBones } from '../assets/glb-enhancer.js';

export function createVehicleEffectsVFX() {
    let exhaustTimer = 0;

    function update(dt, rig, state, wspd, steer, sf, braking, keysW, particles = null) {
        state.suspY += state.suspV * dt;
        state.suspV -= 24 * dt;
        if (state.suspY < 0) {
            state.suspY = 0;
            state.suspV = 0;
        }

        state.wheelSpin += (wspd * dt) / rig.wRad;
        state.steerVis += (steer * 0.42 - state.steerVis) * Math.min(1, dt * 10);

        rig.wheels.forEach(w => { w.rotation.x = -state.wheelSpin; });
        rig.frontPivots.forEach(p => { p.rotation.y = state.steerVis; });
        rig.bodyTilt.rotation.z += (-steer * (state.drifting ? 0.13 : 0.06) * sf - rig.bodyTilt.rotation.z) * Math.min(1, dt * 10);
        rig.bodyTilt.rotation.x += ((braking ? 0.065 : keysW ? -0.04 : 0) - rig.bodyTilt.rotation.x) * Math.min(1, dt * 10);
        rig.brakeMat.emissiveIntensity = braking ? 2.8 : 0.3;

        // Blinking turn indicators when steering
        const blinkOn = Math.floor(performance.now() / 240) % 2 === 0;
        if (rig.blinkLMat) rig.blinkLMat.emissiveIntensity = (steer > 0.1 && blinkOn) ? 2.6 : 0;
        if (rig.blinkRMat) rig.blinkRMat.emissiveIntensity = (steer < -0.1 && blinkOn) ? 2.6 : 0;

        // Subtle animated exhaust puffs on fuel vehicles while accelerating
        if (particles && !rig.isElectric && rig.exhaustLocal && keysW) {
            exhaustTimer -= dt;
            if (exhaustTimer <= 0) {
                exhaustTimer = state.speedKmh > 60 ? 0.06 : 0.14;
                const sinH = Math.sin(state.heading), cosH = Math.cos(state.heading);
                const ex = rig.exhaustLocal.x;
                const ez = rig.exhaustLocal.z;
                const wx = state.x + ex * cosH + ez * sinH;
                const wz = state.z - ex * sinH + ez * cosH;
                particles.emit(wx, rig.exhaustLocal.y + state.suspY, wz, 0xcbd5e1, 0.55, {
                    scale: 0.28,
                    life: 0.32,
                    grow: 1.1,
                    spread: 0.45,
                    opacity: 0.32
                });
            }
        }

        // Animate Main Character seated on vehicle (realistic riding crouch, handlebar grip, corner lean & wind hair)
        if (rig.driver && rig.driver.anchor) {
            const d = rig.driver;
            const absSpd = Math.abs(state.speedKmh);
            d.phase += dt * (2.6 + sf * 5.0);
            const boostOrDrift = state.drifting || (state.nitro > 1 && absSpd > 60 && keysW);
            // Smooth MotoGP-style body hang-off lean into corners
            d.anchor.rotation.z += (-steer * (0.18 + sf * 0.22) - d.anchor.rotation.z) * Math.min(1, dt * 8);
            if (d.mixer) {
                d.mixer.update(dt * (boostOrDrift ? 1.45 : 0.9));
            } else if (d.bones) {
                animateHumanoidBones(d.bones, null, d.phase, 1, boostOrDrift ? 1 : 0, 'ride', steer, dt, {
                    speedKmh: absSpd,
                    braking,
                    accelerating: keysW,
                    drifting: state.drifting
                });
            } else if (d.isProcedural && d.rightArm) {
                const targetX = boostOrDrift ? 1.45 + Math.sin(d.phase * 2.4) * 0.35 : 0;
                d.rightArm.rotation.x += (targetX - d.rightArm.rotation.x) * Math.min(1, dt * 10);
            } else if (d.group) {
                d.group.rotation.x = 0.08 + Math.sin(d.phase * 0.7) * 0.035;
                d.group.rotation.y = Math.PI + steer * 0.22;
            }
        }

        rig.root.position.set(state.x, (state.groundY || 0) + state.suspY, state.z);
        rig.root.rotation.y = state.heading;
    }

    return { update };
}
