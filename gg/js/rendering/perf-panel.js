/**
 * Developer-only performance monitor overlay (hidden by default; toggle with F3 or P).
 * Displays live FPS, frame time, draw calls, triangles, active particles,
 * renderer.info memory counts, shadow map size, and active quality preset.
 */
export function createPerfPanel(quality) {
    const el = document.createElement('div');
    el.id = 'perfPanel';
    el.className = 'hidden fixed top-16 left-3 z-50 glass-strong rounded-2xl p-3 text-[10px] font-mono text-slate-200 min-w-[205px] pointer-events-none select-none';
    el.innerHTML = '<div class="font-hud text-amber-300 font-bold mb-1">PERF MONITOR (F3 / P)</div><div id="perfBody"></div>';
    document.body.appendChild(el);

    const body = el.querySelector('#perfBody');
    let visible = false;
    let accum = 0;
    let frames = 0;
    let lastMs = 16.7;

    function toggle() {
        visible = !visible;
        el.classList.toggle('hidden', !visible);
    }

    function update(dt, renderer, activeParticles, postProcessor) {
        if (!visible) return;
        frames++;
        accum += dt;
        lastMs = lastMs * 0.85 + (dt * 1000) * 0.15;

        if (accum < 0.25) return;
        const fps = Math.round(frames / accum);
        frames = 0;
        accum = 0;

        const info = renderer.info;
        const mem = info.memory;
        const ren = info.render;
        const shadowRes = quality.shadowMapSize;
        const aniso = Math.min(renderer.capabilities.getMaxAnisotropy(), quality.maxAnisotropy);

        body.innerHTML = `
            <div class="flex justify-between"><span>FPS / Frame</span><span class="${fps >= 50 ? 'text-emerald-300' : fps >= 30 ? 'text-amber-300' : 'text-rose-300'}">${fps} • ${lastMs.toFixed(1)}ms</span></div>
            <div class="flex justify-between"><span>Draw Calls</span><span class="text-cyan-300">${ren.calls}</span></div>
            <div class="flex justify-between"><span>Triangles</span><span class="text-cyan-300">${ren.triangles.toLocaleString()}</span></div>
            <div class="flex justify-between"><span>Particles</span><span class="text-amber-200">${activeParticles}</span></div>
            <div class="flex justify-between"><span>Textures</span><span>${mem.textures}</span></div>
            <div class="flex justify-between"><span>Geometries</span><span>${mem.geometries}</span></div>
            <div class="flex justify-between"><span>Quality</span><span class="text-emerald-300 uppercase">${quality.name}</span></div>
            <div class="flex justify-between"><span>Shadow Map</span><span>${shadowRes}×${shadowRes}</span></div>
            <div class="flex justify-between"><span>Anisotropy</span><span>${aniso}×</span></div>
            <div class="flex justify-between"><span>Post-FX</span><span>${postProcessor?.enabled ? 'Composer' : 'Direct'}</span></div>
        `;
    }

    return { toggle, update };
}
