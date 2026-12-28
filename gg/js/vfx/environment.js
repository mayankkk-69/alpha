export function createEnvironmentVFX() {
    function update(dt, now, worldData) {
        worldData.clouds.forEach(c => {
            c.g.position.x += c.spd * dt;
            if (c.g.position.x > 165) c.g.position.x = -165;
        });

        if (worldData.flagMesh) {
            const p = worldData.flagMesh.geometry.attributes.position;
            for (let i = 0; i < p.count; i++) {
                p.setZ(i, Math.sin(now * 0.006 + p.getX(i) * 1.8) * (p.getX(i) + 1.9) * 0.08);
            }
            p.needsUpdate = true;
        }

        // Gentle wind-driven foliage sway across all trees
        if (worldData.trees) {
            const t = now * 0.0014;
            for (let i = 0; i < worldData.trees.length; i++) {
                const pivot = worldData.trees[i].userData?.swayPivot;
                if (!pivot) continue;
                const phase = worldData.trees[i].userData.swayPhase || 0;
                pivot.rotation.z = Math.sin(t + phase) * 0.032;
                pivot.rotation.x = Math.cos(t * 0.8 + phase) * 0.022;
            }
        }
    }
    return { update };
}
