export function createCollisionVFX() {
    function emitSparks(particles, x, z, count = 12, color = 0xfacc15, nx = 0, nz = 0, quarks = null) {
        quarks?.emitCollision(x, 0.65, z);
        // Bright additive directional sparks flying off impact normal
        for (let i = 0; i < count; i++) {
            const jitterX = (Math.random() - 0.5) * 7.0;
            const jitterZ = (Math.random() - 0.5) * 7.0;
            particles.emitGlow(x, 0.65, z, i % 3 === 0 ? 0xffffff : color, 3.8, {
                vx: nx * 5.2 + jitterX,
                vz: nz * 5.2 + jitterZ,
                gravity: 15,
                scale: 0.48,
                life: 0.42,
                grow: -0.3,
                opacity: 0.98
            });
        }

        // Tumbling dark debris flecks
        for (let i = 0; i < 4; i++) {
            particles.emit(x, 0.5, z, 0x334155, 3.2, {
                vx: nx * 3.0 + (Math.random() - 0.5) * 4.5,
                vz: nz * 3.0 + (Math.random() - 0.5) * 4.5,
                gravity: 18,
                scale: 0.38,
                life: 0.55,
                grow: -0.1,
                opacity: 0.9
            });
        }

        // Impact dust burst
        particles.emit(x, 0.4, z, 0xd6d3d1, 1.1, { scale: 1.5, life: 0.55, grow: 2.4, spread: 1.8, opacity: 0.5 });

        const fl = document.getElementById('flashOverlay');
        if (fl) {
            fl.style.opacity = '0.24';
            setTimeout(() => { fl.style.opacity = '0'; }, 70);
        }
    }
    return { emitSparks };
}
