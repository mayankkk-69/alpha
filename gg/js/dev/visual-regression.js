/**
 * Developer Visual Regression & GPU Benchmarking Harness (toggle with F8 or ?vr=1).
 * Provides the 8 fixed camera checkpoints, feature enable/disable switches (Shadows, LOD, Post-FX),
 * live renderer.info telemetry, and 1-click JSON/PNG capture for phase-by-phase comparisons.
 */
export const VR_PRESETS = [
    {
        id: 'main_road',
        label: 'Main Road',
        time: 'day',
        weather: 'clear',
        garage: false,
        camPos: [3.2, 4.2, 34],
        camLook: [0, 2.2, -16],
        vfxMode: null
    },
    {
        id: 'roundabout',
        label: 'Roundabout',
        time: 'day',
        weather: 'clear',
        garage: false,
        camPos: [14, 7.5, 16],
        camLook: [0, 2.5, 0],
        vfxMode: null
    },
    {
        id: 'garage',
        label: 'Garage Showcase',
        time: 'day',
        weather: 'clear',
        garage: true,
        camPos: null,
        camLook: null,
        vfxMode: null
    },
    {
        id: 'chai_stall',
        label: 'Chai Stall & NPCs',
        time: 'day',
        weather: 'clear',
        garage: false,
        camPos: [20, 3.2, 36],
        camLook: [15, 1.4, 31],
        vfxMode: null
    },
    {
        id: 'night_street',
        label: 'Nighttime Street',
        time: 'night',
        weather: 'clear',
        garage: false,
        camPos: [-6, 4.5, 36],
        camLook: [6, 2.5, -12],
        vfxMode: null
    },
    {
        id: 'monsoon_road',
        label: 'Monsoon Road',
        time: 'day',
        weather: 'monsoon',
        garage: false,
        camPos: [5, 3.2, 30],
        camLook: [-2, 1.0, 6],
        vfxMode: null
    },
    {
        id: 'vehicle_drift',
        label: 'Vehicle Drift',
        time: 'sunset',
        weather: 'clear',
        garage: false,
        camPos: [5.5, 2.4, 23],
        camLook: [0, 0.8, 18],
        vfxMode: 'drift'
    },
    {
        id: 'nitro_activation',
        label: 'Nitro Activation',
        time: 'night',
        weather: 'clear',
        garage: false,
        camPos: [2.4, 1.7, 23.8],
        camLook: [0, 0.8, 16.5],
        vfxMode: 'nitro'
    }
];

export function createVisualRegression(ctx) {
    const el = document.createElement('div');
    el.id = 'vrPanel';
    el.className = 'hidden fixed bottom-24 left-3 z-50 glass-strong rounded-2xl p-3 text-[11px] font-mono text-slate-100 w-[265px] pointer-events-auto shadow-2xl border border-cyan-400/40';
    el.innerHTML = `
        <div class="flex items-center justify-between mb-2">
            <span class="font-hud text-cyan-300 font-bold tracking-wider">VR SUITE (F8)</span>
            <button id="vrCloseBtn" class="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[10px]">Free Cam</button>
        </div>
        <div id="vrPresetGrid" class="grid grid-cols-2 gap-1 mb-2"></div>
        <div class="border-t border-white/10 pt-2 mb-2 space-y-1 text-[10px]">
            <label class="flex items-center justify-between cursor-pointer">
                <span>Shadows</span>
                <input id="vrSwShadows" type="checkbox" checked class="accent-cyan-400">
            </label>
            <label class="flex items-center justify-between cursor-pointer">
                <span>Geometry LOD</span>
                <input id="vrSwLOD" type="checkbox" ${ctx.quality.enableLOD ? 'checked' : ''} class="accent-cyan-400">
            </label>
            <label class="flex items-center justify-between cursor-pointer">
                <span>Post-FX Composer</span>
                <input id="vrSwPost" type="checkbox" ${ctx.quality.enableBloom ? 'checked' : ''} class="accent-cyan-400">
            </label>
            <label class="flex items-center justify-between cursor-pointer">
                <span>HDRI Environment</span>
                <input id="vrSwHdri" type="checkbox" ${ctx.quality.useHDRI !== false ? 'checked' : ''} class="accent-cyan-400">
            </label>
            <label class="flex items-center justify-between cursor-pointer">
                <span>PBR Surface Maps</span>
                <input id="vrSwPbr" type="checkbox" ${ctx.quality.usePBRMaps !== false ? 'checked' : ''} class="accent-cyan-400">
            </label>
            <label class="flex items-center justify-between cursor-pointer">
                <span>Blender GLTF Assets</span>
                <input id="vrSwGltf" type="checkbox" checked class="accent-cyan-400">
            </label>
            <label class="flex items-center justify-between cursor-pointer">
                <span>Custom GLSL Shaders</span>
                <input id="vrSwShaders" type="checkbox" checked class="accent-cyan-400">
            </label>
            <label class="flex items-center justify-between cursor-pointer">
                <span>three.quarks VFX</span>
                <input id="vrSwQuarks" type="checkbox" ${ctx.quality.particleQuality !== 'low' ? 'checked' : ''} class="accent-cyan-400">
            </label>
        </div>
        <div id="vrMetrics" class="bg-black/40 rounded-xl p-2 text-[10px] space-y-0.5 mb-2"></div>
        <div class="flex gap-1.5">
            <button id="vrSnapBtn" class="flex-1 py-1.5 rounded-xl bg-cyan-500/25 hover:bg-cyan-500/40 border border-cyan-400/50 text-cyan-200 font-bold text-[10px]">Save PNG</button>
            <button id="vrExportBtn" class="flex-1 py-1.5 rounded-xl bg-amber-500/25 hover:bg-amber-500/40 border border-amber-400/50 text-amber-200 font-bold text-[10px]">Run & Export JSON</button>
        </div>
    `;
    document.body.appendChild(el);

    const grid = el.querySelector('#vrPresetGrid');
    const metricsEl = el.querySelector('#vrMetrics');
    let visible = false;
    let locked = false;
    let activePreset = null;
    let fpsAccum = 0;
    let fpsFrames = 0;
    let fpsValue = 60;
    let avgMs = 16.6;

    VR_PRESETS.forEach(p => {
        const btn = document.createElement('button');
        btn.className = 'py-1 px-1.5 rounded-lg bg-white/5 hover:bg-cyan-500/25 border border-white/10 text-left text-[10px] truncate';
        btn.textContent = p.label;
        btn.onclick = () => applyPreset(p.id);
        grid.appendChild(btn);
    });

    function readStats() {
        const info = ctx.renderer.info;
        return {
            fps: fpsValue,
            frameMs: Number(avgMs.toFixed(2)),
            calls: info.render.calls,
            triangles: info.render.triangles,
            textures: info.memory.textures,
            geometries: info.memory.geometries,
            particles: ctx.vfx.particles.getActiveCount(),
            quality: ctx.quality.name,
            shadowMap: ctx.quality.shadowMapSize
        };
    }

    function applyPreset(id) {
        const p = VR_PRESETS.find(x => x.id === id);
        if (!p) return null;
        activePreset = p;

        if (!ctx.state.started) {
            ctx.state.started = true;
            document.getElementById('startScreen')?.classList.add('hidden');
            document.getElementById('hud')?.classList.remove('hidden');
        }

        ctx.setEnvMode(p.time, p.weather);
        ctx.toggleGarage(!!p.garage);

        if (!p.garage && p.camPos && p.camLook) {
            locked = true;
            ctx.camera.fov = p.vfxMode === 'nitro' ? 74 : 60;
            ctx.camera.updateProjectionMatrix();
            ctx.camera.position.set(p.camPos[0], p.camPos[1], p.camPos[2]);
            ctx.camera.lookAt(p.camLook[0], p.camLook[1], p.camLook[2]);
        } else {
            locked = false;
        }

        if (p.vfxMode === 'drift') {
            ctx.vfx.drift.update(ctx.vfx.particles, ctx.state.x, ctx.state.z, ctx.state.heading + 0.35, 1.0, 68);
        } else if (p.vfxMode === 'nitro') {
            ctx.vfx.nitro.update(ctx.vfx.particles, true, ctx.state.x, 0, ctx.state.z, ctx.state.heading, null, 100);
        }
        return readStats();
    }

    function updateStats(dt) {
        fpsFrames++;
        fpsAccum += dt;
        avgMs = avgMs * 0.85 + (dt * 1000) * 0.15;
        if (fpsAccum >= 0.35) {
            fpsValue = Math.round(fpsFrames / fpsAccum);
            fpsFrames = 0;
            fpsAccum = 0;
        }
        if (!visible) return;
        const s = readStats();
        metricsEl.innerHTML = `
            <div class="flex justify-between"><span>FPS / Frame</span><span class="text-emerald-300">${s.fps} / ${s.frameMs}ms</span></div>
            <div class="flex justify-between"><span>Draw Calls</span><span class="text-cyan-300">${s.calls}</span></div>
            <div class="flex justify-between"><span>Triangles</span><span class="text-cyan-300">${s.triangles.toLocaleString()}</span></div>
            <div class="flex justify-between"><span>Tex / Geo</span><span>${s.textures} / ${s.geometries}</span></div>
        `;
    }

    el.querySelector('#vrCloseBtn').onclick = () => {
        locked = false;
        activePreset = null;
        ctx.toggleGarage(false);
        ctx.camera.fov = 60;
        ctx.camera.updateProjectionMatrix();
    };
    el.querySelector('#vrSwShadows').onchange = e => {
        ctx.renderer.shadowMap.enabled = e.target.checked;
        ctx.scene.traverse(o => { if (o.material) o.material.needsUpdate = true; });
    };
    el.querySelector('#vrSwLOD').onchange = e => {
        ctx.quality.enableLOD = e.target.checked;
        ctx.rebuildCity();
    };
    el.querySelector('#vrSwPost').onchange = e => {
        ctx.setPostFxEnabled(e.target.checked);
    };
    el.querySelector('#vrSwHdri').onchange = e => {
        if (ctx.setHdriEnabled) ctx.setHdriEnabled(e.target.checked);
    };
    el.querySelector('#vrSwPbr').onchange = e => {
        if (ctx.setPbrMapsEnabled) ctx.setPbrMapsEnabled(e.target.checked);
    };
    el.querySelector('#vrSwGltf').onchange = e => {
        if (ctx.setGltfEnabled) ctx.setGltfEnabled(e.target.checked);
    };
    el.querySelector('#vrSwShaders').onchange = e => {
        if (ctx.setShadersEnabled) ctx.setShadersEnabled(e.target.checked);
    };
    el.querySelector('#vrSwQuarks').onchange = e => {
        if (ctx.setQuarksEnabled) ctx.setQuarksEnabled(e.target.checked);
    };
    el.querySelector('#vrSnapBtn').onclick = () => {
        if (ctx.renderNow) ctx.renderNow();
        const a = document.createElement('a');
        a.href = ctx.renderer.domElement.toDataURL('image/png');
        a.download = `galli_vr_${activePreset?.id || 'frame'}.png`;
        a.click();
    };
    el.querySelector('#vrExportBtn').onclick = async () => {
        const report = { capturedAt: new Date().toISOString(), presets: {} };
        for (const p of VR_PRESETS) {
            applyPreset(p.id);
            await new Promise(r => setTimeout(r, 350));
            report.presets[p.id] = readStats();
        }
        locked = false;
        const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'galli_vr_metrics.json';
        a.click();
    };

    function toggle(force) {
        visible = force !== undefined ? force : !visible;
        el.classList.toggle('hidden', !visible);
        if (!visible) locked = false;
    }

    const api = {
        toggle,
        capturePreset: applyPreset,
        readStats,
        updateStats,
        isLocked: () => locked,
        presets: VR_PRESETS
    };
    window.__GALLI_VR__ = api;

    if (new URLSearchParams(window.location.search).get('vr') === '1') {
        toggle(true);
    }

    return api;
}
