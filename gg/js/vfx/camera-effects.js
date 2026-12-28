import * as THREE from 'three';

/**
 * Event-driven cinematic camera controller (zero constant shake).
 * Handles smooth follow, dynamic speed/nitro FOV, subtle drift bank,
 * collision impact shake, speed-breaker suspension bounce, and short
 * mission-start / victory camera sequences.
 */
export function createCameraEffectsVFX() {
    let curRoll = 0;
    let curFov = 60;
    let cineMode = null; // null | 'start' | 'victory'
    let cineTimer = 0;
    let cineDur = 0;
    let cineAngle = 0;

    function triggerMissionStart() {
        cineMode = 'start';
        cineDur = 1.6;
        cineTimer = 1.6;
        cineAngle = -0.65;
    }

    function triggerVictory() {
        cineMode = 'victory';
        cineDur = 2.2;
        cineTimer = 2.2;
        cineAngle = 0;
    }

    const _targetCam = new THREE.Vector3();

    function clampCamOutsideColliders(px, pz, camPos, colliders) {
        if (!colliders || !colliders.length) return;
        const pad = 1.65;
        for (let i = 0; i < colliders.length; i++) {
            const c = colliders[i];
            if (camPos.x > c.minX - pad && camPos.x < c.maxX + pad && camPos.z > c.minZ - pad && camPos.z < c.maxZ + pad) {
                const steps = 6;
                for (let s = 1; s <= steps; s++) {
                    const t = 1 - s / steps;
                    const tx = px + (camPos.x - px) * t;
                    const tz = pz + (camPos.z - pz) * t;
                    if (!(tx > c.minX - pad && tx < c.maxX + pad && tz > c.minZ - pad && tz < c.maxZ + pad)) {
                        camPos.x = tx;
                        camPos.z = tz;
                        break;
                    }
                }
            }
        }
    }

    function update(dt, camera, state, usingNitro, steer = 0, colliders = null) {
        // Short cinematic sequences on mission start / completion
        if (cineTimer > 0) {
            cineTimer -= dt;
            const progress = 1 - Math.max(0, cineTimer / cineDur);
            if (cineMode === 'start') {
                const ang = state.heading + (-0.8 + progress * 0.8);
                const dist = 7.2 + progress * 4.0;
                const height = 2.6 + progress * 2.6;
                camera.position.lerp(
                    new THREE.Vector3(state.x + Math.sin(ang) * dist, height, state.z + Math.cos(ang) * dist),
                    Math.min(1, dt * 8)
                );
                camera.lookAt(state.x, 1.3, state.z);
            } else if (cineMode === 'victory') {
                cineAngle += dt * 1.9;
                const ang = state.heading + cineAngle;
                camera.position.lerp(
                    new THREE.Vector3(state.x + Math.sin(ang) * 9.5, 4.1, state.z + Math.cos(ang) * 9.5),
                    Math.min(1, dt * 7)
                );
                camera.lookAt(state.x, 1.2, state.z);
            }
            if (cineTimer <= 0) cineMode = null;
            return;
        }

        const bx = Math.sin(state.heading);
        const bz = Math.cos(state.heading);

        // Event-only impact shake (decays rapidly to zero)
        let sx = 0, sy = 0;
        if (state.shake > 0) {
            state.shake = Math.max(0, state.shake - dt * 2.6);
            sx = (Math.random() - 0.5) * state.shake;
            sy = (Math.random() - 0.5) * state.shake;
        }

        // Subtle suspension bounce synced to physical speed breakers & terrain elevation
        const suspBounce = state.suspY * 0.55;
        const gy = state.groundY || 0;

        if (state.camMode === 0) {
            _targetCam.set(state.x + bx * 10.6 + sx, gy + 4.9 + sy + suspBounce, state.z + bz * 10.6);
            clampCamOutsideColliders(state.x, state.z, _targetCam, colliders);
            camera.position.lerp(_targetCam, 8 * dt);
            camera.lookAt(state.x - bx * 4, gy + 1.4 + suspBounce * 0.5, state.z - bz * 4);
        } else if (state.camMode === 1) {
            _targetCam.set(state.x + bx * 6.0 + sx, gy + 2.75 + sy + suspBounce * 0.8, state.z + bz * 6.0);
            clampCamOutsideColliders(state.x, state.z, _targetCam, colliders);
            camera.position.lerp(_targetCam, 10 * dt);
            camera.lookAt(state.x - bx * 6, gy + 1.2 + suspBounce * 0.4, state.z - bz * 6);
        } else {
            _targetCam.set(state.x + sx, gy + 44 + sy, state.z + 16);
            camera.position.lerp(_targetCam, 6 * dt);
            camera.lookAt(state.x, gy, state.z);
        }

        // Subtle camera bank/roll while drifting (zero roll in normal driving)
        const targetRoll = (state.drifting && state.camMode !== 2) ? -steer * 0.048 : 0;
        curRoll += (targetRoll - curRoll) * Math.min(1, dt * 6.5);
        if (Math.abs(curRoll) > 0.0005) {
            camera.rotation.z += curRoll;
        }

        // Smooth dynamic FOV response for high speed & Nitro boost
        const ak = Math.abs(Math.round(state.speedKmh));
        const targetFov = 60 + (usingNitro ? 10 : 0) + Math.max(0, (ak - 75) / 90) * 12;
        curFov += (targetFov - curFov) * Math.min(1, dt * 7);
        camera.fov = curFov;
        camera.updateProjectionMatrix();

        // Speed lines only on Nitro or high speed
        const speedLines = document.getElementById('speedLines');
        if (speedLines) {
            speedLines.style.opacity = usingNitro ? '0.68' : (ak > 110 ? String(Math.min(0.5, (ak - 110) / 70)) : '0');
        }
    }

    return { update, triggerMissionStart, triggerVictory };
}
