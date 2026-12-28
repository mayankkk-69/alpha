import * as THREE from 'three';

/**
 * GPU-instanced drift skid mark ring pool (1 draw call instead of 220 individual Meshes).
 */
export function createDriftVFX(fxGroup, skidPoolSize = 220) {
    const geo = new THREE.PlaneGeometry(0.2, 1.05);
    geo.rotateX(-Math.PI / 2);
    geo.userData = { isShared: true };
    const mat = new THREE.MeshBasicMaterial({ color: 0x0b0c10, transparent: true, opacity: 0.34, depthWrite: false });
    const instMesh = new THREE.InstancedMesh(geo, mat, skidPoolSize);
    instMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    instMesh.frustumCulled = false;

    const dummy = new THREE.Object3D();
    dummy.position.set(0, -50, 0);
    dummy.scale.set(0, 0, 0);
    dummy.updateMatrix();
    for (let i = 0; i < skidPoolSize; i++) {
        instMesh.setMatrixAt(i, dummy.matrix);
    }
    instMesh.instanceMatrix.needsUpdate = true;
    fxGroup.add(instMesh);

    let skidIndex = 0;

    function stamp(x, z, rotY) {
        dummy.position.set(x, 0.036, z);
        dummy.rotation.set(0, rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        instMesh.setMatrixAt(skidIndex, dummy.matrix);
        instMesh.instanceMatrix.needsUpdate = true;
        skidIndex = (skidIndex + 1) % skidPoolSize;
    }

    function update(particles, x, z, heading, screech, speedKmh = 40, quarks = null) {
        if (screech <= 0) return;
        const bx = Math.sin(heading), bz = Math.cos(heading);
        const sx = Math.cos(heading), sz = -Math.sin(heading);

        const lx = x + bx * 0.92 + sx * 0.56;
        const lz = z + bz * 0.92 + sz * 0.56;
        const rx = x + bx * 0.92 - sx * 0.56;
        const rz = z + bz * 0.92 - sz * 0.56;

        stamp(lx, lz, heading);
        stamp(rx, rz, heading);

        const usedQuarks = quarks?.emitDrift(x + bx * 0.95, z + bz * 0.95, speedKmh);
        const density = Math.min(1, 0.45 + Math.abs(speedKmh) / 100);
        if (!usedQuarks && Math.random() < density) {
            particles.emit(lx, 0.25, lz, 0xd4d4d8, 1.1, { scale: 1.45, life: 0.75, grow: 2.8, spread: 1.15, opacity: 0.32 });
            particles.emit(rx, 0.25, rz, 0xcbd5e1, 1.1, { scale: 1.45, life: 0.75, grow: 2.8, spread: 1.15, opacity: 0.32 });
        }
        if (Math.random() < 0.28) {
            particles.emit(x + bx * 1.15, 0.18, z + bz * 1.15, 0x9ca3af, 0.65, { scale: 0.7, life: 0.4, spread: 1.6, opacity: 0.26 });
        }
        if (Math.abs(speedKmh) > 55 && Math.random() < 0.3) {
            particles.emitGlow(lx, 0.16, lz, 0xffb347, 2.8, { scale: 0.14, life: 0.18, gravity: 15, spread: 4.8, opacity: 0.9 });
        }
    }

    function emitCompleteBurst(particles, x, z) {
        for (let i = 0; i < 16; i++) {
            const ang = (i / 16) * Math.PI * 2;
            particles.emitGlow(x, 0.7, z, i % 2 === 0 ? 0x34d399 : 0xfacc15, 2.8, {
                vx: Math.cos(ang) * 5.0,
                vz: Math.sin(ang) * 5.0,
                gravity: 6.5,
                scale: 0.65,
                life: 0.55,
                grow: -0.25,
                opacity: 0.95
            });
        }
    }

    return { stamp, update, emitCompleteBurst };
}
