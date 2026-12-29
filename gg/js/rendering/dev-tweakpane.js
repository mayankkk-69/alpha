import { SHADER_UNIFORMS } from '../shaders/shader-uniforms.js';

/**
 * Developer-only Tweakpane v4 live visual tuning panel (hidden by default; toggle with F4 or Shift+P).
 * Exposes Lighting, IBL, Post-Processing (GTAO, Bloom, Color Grading), Shaders, VFX & Quality Presets.
 */
export function createDevTweakpane(ctx) {
    let pane = null;
    let visible = false;
    let loading = false;

    const params = {
        sunIntensity: ctx.lighting.sunLight.intensity,
        hemiIntensity: ctx.lighting.hemiLight.intensity,
        envIntensity: ctx.scene.environmentIntensity ?? 0.72,
        exposure: ctx.renderer.toneMappingExposure,
        wetness: SHADER_UNIFORMS.uWetness.value,
        rainRipples: SHADER_UNIFORMS.uRainIntensity.value,
        shadersEnabled: true,
        hdriEnabled: ctx.quality.useHDRI !== false,
        quarksEnabled: ctx.vfx.quarks.isEnabled(),
        ...ctx.postProcessor.getParams()
    };

    async function ensurePane() {
        if (pane || loading) return;
        loading = true;
        try {
            const { Pane } = await import('tweakpane');
            pane = new Pane({ title: 'Galli Rush — Dev Tuning (F4)', expanded: true });
            pane.element.style.position = 'fixed';
            pane.element.style.top = '58px';
            pane.element.style.right = '12px';
            pane.element.style.zIndex = '60';
            pane.element.style.width = '280px';
            pane.hidden = !visible;

            const fLight = pane.addFolder({ title: 'Lighting & IBL', expanded: true });
            fLight.addBinding(params, 'sunIntensity', { min: 0, max: 5, step: 0.05 }).on('change', e => {
                ctx.lighting.sunLight.intensity = e.value;
            });
            fLight.addBinding(params, 'hemiIntensity', { min: 0, max: 2, step: 0.02 }).on('change', e => {
                ctx.lighting.hemiLight.intensity = e.value;
            });
            fLight.addBinding(params, 'envIntensity', { min: 0, max: 2, step: 0.02 }).on('change', e => {
                ctx.scene.environmentIntensity = e.value;
            });
            fLight.addBinding(params, 'exposure', { min: 0.5, max: 2.0, step: 0.02 }).on('change', e => {
                ctx.renderer.toneMappingExposure = e.value;
            });
            fLight.addBinding(params, 'hdriEnabled').on('change', e => {
                ctx.setHdriEnabled(e.value);
            });

            const fPost = pane.addFolder({ title: 'Post-Processing (AO / Bloom / Grade)', expanded: true });
            fPost.addBinding(params, 'composerEnabled').on('change', e => ctx.postProcessor.applyParams({ composerEnabled: e.value }));
            fPost.addBinding(params, 'aoEnabled').on('change', e => ctx.postProcessor.applyParams({ aoEnabled: e.value }));
            fPost.addBinding(params, 'aoBlend', { min: 0, max: 1.2, step: 0.02 }).on('change', e => ctx.postProcessor.applyParams({ aoBlend: e.value }));
            fPost.addBinding(params, 'bloomStrength', { min: 0, max: 1.2, step: 0.02 }).on('change', e => ctx.postProcessor.applyParams({ bloomStrength: e.value }));
            fPost.addBinding(params, 'bloomThreshold', { min: 0.4, max: 1.2, step: 0.02 }).on('change', e => ctx.postProcessor.applyParams({ bloomThreshold: e.value }));
            fPost.addBinding(params, 'contrast', { min: 0.8, max: 1.5, step: 0.01 }).on('change', e => ctx.postProcessor.applyParams({ contrast: e.value }));
            fPost.addBinding(params, 'saturation', { min: 0.5, max: 1.6, step: 0.01 }).on('change', e => ctx.postProcessor.applyParams({ saturation: e.value }));
            fPost.addBinding(params, 'vignette', { min: 0, max: 0.6, step: 0.01 }).on('change', e => ctx.postProcessor.applyParams({ vignette: e.value }));

            const fShaders = pane.addFolder({ title: 'GLSL Shaders & VFX', expanded: false });
            fShaders.addBinding(params, 'shadersEnabled').on('change', e => ctx.setShadersEnabled(e.value));
            fShaders.addBinding(params, 'wetness', { min: 0, max: 1, step: 0.02 }).on('change', e => {
                SHADER_UNIFORMS.uWetness.value = e.value;
            });
            fShaders.addBinding(params, 'rainRipples', { min: 0, max: 1, step: 0.02 }).on('change', e => {
                SHADER_UNIFORMS.uRainIntensity.value = e.value;
            });
            fShaders.addBinding(params, 'quarksEnabled').on('change', e => ctx.setQuarksEnabled(e.value));

            pane.addButton({ title: 'Export Tuned Preset JSON' }).on('click', () => {
                const blob = new Blob([JSON.stringify(params, null, 2)], { type: 'application/json' });
                const a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = 'galli_tuning_preset.json';
                a.click();
            });
        } catch (err) {
            console.warn('[Tweakpane] Failed to load dev panel:', err?.message || err);
        } finally {
            loading = false;
        }
    }

    async function toggle(force) {
        visible = force !== undefined ? force : !visible;
        if (visible && !pane) await ensurePane();
        if (pane) pane.hidden = !visible;
    }

    function sync() {
        if (!pane || !visible) return;
        params.sunIntensity = ctx.lighting.sunLight.intensity;
        params.hemiIntensity = ctx.lighting.hemiLight.intensity;
        params.envIntensity = ctx.scene.environmentIntensity ?? 0.72;
        params.exposure = ctx.renderer.toneMappingExposure;
        Object.assign(params, ctx.postProcessor.getParams());
        pane.refresh();
    }

    if (new URLSearchParams(window.location.search).get('dev') === '1') {
        toggle(true);
    }

    return { toggle, sync };
}
