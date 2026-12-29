export function createNitroVFX() {
    function update(particles, active, x, y, z, heading, rig = null, nitroPct = 100, quarks = null) {
        if (rig?.nitroFlame) {
            rig.nitroFlame.visible = active;
            if (active) {
                const flick = 0.82 + Math.random() * 0.45;
                rig.nitroFlame.scale.set(flick, flick, 0.9 + Math.random() * 0.6);
            }
        }
        if (!active) return;

        const sinH = Math.sin(heading), cosH = Math.cos(heading);
        const ex = rig?.exhaustLocal?.x ?? 0.35;
        const ey = rig?.exhaustLocal?.y ?? 0.4;
        const ez = rig?.exhaustLocal?.z ?? 1.35;

        const wx = x + ex * cosH + ez * sinH;
        const wz = z - ex * sinH + ez * cosH;
        const power = 0.8 + (nitroPct / 100) * 0.6;

        quarks?.emitNitro(wx, y + ey, wz, heading);

        // Blazing additive exhaust flame core
        particles.emitGlow(wx, y + ey, wz, Math.random() < 0.4 ? 0xf97316 : 0xfef08a, 0.25, {
            vx: sinH * 4.5 * power + (Math.random() - 0.5) * 0.6,
            vz: cosH * 4.5 * power + (Math.random() - 0.5) * 0.6,
            scale: 0.85 * power,
            life: 0.2,
            grow: -0.4,
            opacity: 0.95
        });

        // Electric cyan plasma energy trail
        particles.emitGlow(wx + sinH * 0.35, y + ey, wz + cosH * 0.35, 0x38bdf8, 0.35, {
            vx: sinH * 6.5 + (Math.random() - 0.5) * 1.1,
            vz: cosH * 6.5 + (Math.random() - 0.5) * 1.1,
            scale: 1.0 * power,
            life: 0.34,
            grow: 1.1,
            opacity: 0.85
        });

        // Pink/red taillight streak ribbons
        particles.emitGlow(x + sinH * 1.1 + cosH * 0.5, y + 0.68, z + cosH * 1.1 - sinH * 0.5, 0xf43f5e, 0.05, {
            vx: sinH * 3.2,
            vz: cosH * 3.2,
            scale: 0.45,
            life: 0.24,
            grow: 0.3,
            opacity: 0.72
        });
        particles.emitGlow(x + sinH * 1.1 - cosH * 0.5, y + 0.68, z + cosH * 1.1 + sinH * 0.5, 0xf43f5e, 0.05, {
            vx: sinH * 3.2,
            vz: cosH * 3.2,
            scale: 0.45,
            life: 0.24,
            grow: 0.3,
            opacity: 0.72
        });
    }
    return { update };
}
