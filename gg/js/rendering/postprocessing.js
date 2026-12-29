import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

/**
 * Custom Color Grading + optional Vignette + very subtle Film Grain pass (runs in linear space BEFORE OutputPass).
 * Keeps OutputPass as the SINGLE final tone-mapping & sRGB color-space conversion stage.
 */
const ColorGradingShader = {
    uniforms: {
        tDiffuse: { value: null },
        uTint: { value: new THREE.Vector3(1.0, 1.0, 1.0) },
        uSaturation: { value: 1.08 },
        uContrast: { value: 1.04 },
        uVignette: { value: 0.16 },
        uGrain: { value: 0.012 },
        uSharpness: { value: 0.36 },
        uResolution: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
        uTime: { value: 0.0 }
    },
    vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
    `,
    fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform vec3 uTint;
        uniform float uSaturation;
        uniform float uContrast;
        uniform float uVignette;
        uniform float uGrain;
        uniform float uSharpness;
        uniform vec2 uResolution;
        uniform float uTime;
        varying vec2 vUv;

        float hash(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        void main() {
            vec4 tex = texture2D(tDiffuse, vUv);
            vec3 col = tex.rgb;

            // Contrast-Adaptive Micro-Sharpen for crisp asphalt, signs, and GLB stone detail
            if (uSharpness > 0.01) {
                vec3 n = texture2D(tDiffuse, vUv + vec2(0.0, uResolution.y)).rgb;
                vec3 s = texture2D(tDiffuse, vUv - vec2(0.0, uResolution.y)).rgb;
                vec3 e = texture2D(tDiffuse, vUv + vec2(uResolution.x, 0.0)).rgb;
                vec3 w = texture2D(tDiffuse, vUv - vec2(uResolution.x, 0.0)).rgb;
                vec3 blur = (n + s + e + w) * 0.25;
                col = max(col + (col - blur) * uSharpness, vec3(0.0));
            }

            col *= uTint;

            // Contrast around mid-grey
            col = (col - 0.18) * uContrast + 0.18;

            // Saturation
            float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
            col = mix(vec3(luma), col, uSaturation);

            // Subtle radial vignette
            vec2 centered = vUv - 0.5;
            float vig = 1.0 - dot(centered, centered) * uVignette * 2.2;
            col *= clamp(vig, 0.7, 1.0);

            // Very subtle animated film grain
            float g = (hash(vUv * 512.0 + uTime) - 0.5) * uGrain;
            col += g;

            gl_FragColor = vec4(max(col, vec3(0.0)), tex.a);
        }
    `
};

/**
 * Official Three.js 0.170.0 EffectComposer pipeline:
 *   RenderPass -> Optional GTAOPass (High preset) -> Selective UnrealBloomPass -> ColorGradingPass -> OutputPass -> FXAA
 */
export function createPostProcessor(renderer, scene, camera, quality) {
    const useComposer = !!quality.enableBloom;
    if (!useComposer) {
        return {
            enabled: false,
            setEnabled() {},
            setAoEnabled() {},
            setMood() {},
            getParams: () => ({}),
            applyParams() {},
            resize() {},
            render() {
                renderer.render(scene, camera);
            }
        };
    }

    let composer = null;
    let gtaoPass = null;
    let bloomPass = null;
    let gradePass = null;
    let fxaaPass = null;

    try {
        const w = window.innerWidth;
        const h = window.innerHeight;
        const dpr = renderer.getPixelRatio();

        // Use lightweight 2x MSAA HalfFloatType RenderTarget on WebGL2 for crisp edges & smooth FPS
        if (renderer.capabilities.isWebGL2) {
            const rt = new THREE.WebGLRenderTarget(w * dpr, h * dpr, {
                type: THREE.HalfFloatType,
                samples: 2
            });
            composer = new EffectComposer(renderer, rt);
        } else {
            composer = new EffectComposer(renderer);
        }
        composer.setPixelRatio(dpr);
        composer.setSize(w, h);

        // 1. Base scene render (linear HDR)
        const renderPass = new RenderPass(scene, camera);
        composer.addPass(renderPass);

        // 2. Ground-Truth Ambient Occlusion (enabled by default on High desktop preset, toggleable)
        gtaoPass = new GTAOPass(scene, camera, w, h);
        gtaoPass.output = GTAOPass.OUTPUT.Default;
        gtaoPass.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.8, thickness: 1.0, scale: 1.0, samples: 12 });
        gtaoPass.blendIntensity = 0.55;
        gtaoPass.enabled = quality.aoQuality === 'high';
        composer.addPass(gtaoPass);

        // 3. Selective Bloom (tight radius so daytime textures stay razor-sharp)
        bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.12, 0.22, 0.92);
        composer.addPass(bloomPass);

        // 4. Color Grading + CAS Micro-Sharpen + Subtle Vignette + Very Subtle Film Grain
        gradePass = new ShaderPass(ColorGradingShader);
        gradePass.material.uniforms.uResolution.value.set(1 / (w * dpr), 1 / (h * dpr));
        composer.addPass(gradePass);

        // 5. Single final Tone Mapping + sRGB Conversion Stage (OutputPass)
        const outputPass = new OutputPass();
        composer.addPass(outputPass);

        // 6. FXAA fallback only on WebGL1 (WebGL2 uses crisp 4x hardware MSAA without FXAA blur/ANGLE warnings)
        if (!renderer.capabilities.isWebGL2) {
            fxaaPass = new ShaderPass(FXAAShader);
            fxaaPass.material.uniforms['resolution'].value.set(1 / (w * dpr), 1 / (h * dpr));
            composer.addPass(fxaaPass);
        }
    } catch (err) {
        console.warn('Post-processing fallback to direct renderer:', err);
        composer = null;
    }

    let postEnabled = !!composer;
    const api = {
        enabled: postEnabled,
        setEnabled(on) {
            postEnabled = !!on && !!composer;
            api.enabled = postEnabled;
        },
        setAoEnabled(on) {
            if (gtaoPass) gtaoPass.enabled = !!on;
        },
        getParams() {
            return {
                composerEnabled: postEnabled,
                aoEnabled: gtaoPass ? gtaoPass.enabled : false,
                aoBlend: gtaoPass ? gtaoPass.blendIntensity : 0.55,
                bloomStrength: bloomPass ? bloomPass.strength : 0.16,
                bloomThreshold: bloomPass ? bloomPass.threshold : 0.88,
                bloomRadius: bloomPass ? bloomPass.radius : 0.35,
                contrast: gradePass ? gradePass.uniforms.uContrast.value : 1.1,
                saturation: gradePass ? gradePass.uniforms.uSaturation.value : 1.16,
                vignette: gradePass ? gradePass.uniforms.uVignette.value : 0.18,
                grain: gradePass ? gradePass.uniforms.uGrain.value : 0.012
            };
        },
        applyParams(p) {
            if (p.composerEnabled !== undefined) api.setEnabled(p.composerEnabled);
            if (gtaoPass) {
                if (p.aoEnabled !== undefined) gtaoPass.enabled = !!p.aoEnabled;
                if (p.aoBlend !== undefined) gtaoPass.blendIntensity = p.aoBlend;
            }
            if (bloomPass) {
                if (p.bloomStrength !== undefined) bloomPass.strength = p.bloomStrength;
                if (p.bloomThreshold !== undefined) bloomPass.threshold = p.bloomThreshold;
                if (p.bloomRadius !== undefined) bloomPass.radius = p.bloomRadius;
            }
            if (gradePass) {
                if (p.contrast !== undefined) gradePass.uniforms.uContrast.value = p.contrast;
                if (p.saturation !== undefined) gradePass.uniforms.uSaturation.value = p.saturation;
                if (p.vignette !== undefined) gradePass.uniforms.uVignette.value = p.vignette;
                if (p.grain !== undefined) gradePass.uniforms.uGrain.value = p.grain;
            }
        },
        setMood(timeMode, weather) {
            if (!composer || !bloomPass || !gradePass) return;
            const isNight = timeMode === 'night';
            const isSunset = timeMode === 'sunset';
            const isRain = weather === 'monsoon';

            bloomPass.strength = isNight ? 0.42 : isSunset ? 0.28 : isRain ? 0.24 : 0.11;
            bloomPass.threshold = isNight ? 0.74 : isSunset ? 0.84 : 0.9;

            if (isNight) {
                gradePass.uniforms.uTint.value.set(0.92, 0.96, 1.1);
                gradePass.uniforms.uSaturation.value = 1.22;
                gradePass.uniforms.uContrast.value = 1.14;
                gradePass.uniforms.uVignette.value = 0.28;
            } else if (isSunset) {
                gradePass.uniforms.uTint.value.set(1.08, 0.96, 0.86);
                gradePass.uniforms.uSaturation.value = 1.24;
                gradePass.uniforms.uContrast.value = 1.12;
                gradePass.uniforms.uVignette.value = 0.24;
            } else if (isRain) {
                gradePass.uniforms.uTint.value.set(0.88, 0.95, 1.06);
                gradePass.uniforms.uSaturation.value = 0.96;
                gradePass.uniforms.uContrast.value = 1.14;
                gradePass.uniforms.uVignette.value = 0.26;
            } else {
                gradePass.uniforms.uTint.value.set(1.01, 0.99, 0.96);
                gradePass.uniforms.uSaturation.value = 1.03;
                gradePass.uniforms.uContrast.value = 1.12;
                gradePass.uniforms.uVignette.value = 0.2;
            }
        },
        resize() {
            if (!composer) return;
            const w = window.innerWidth;
            const h = window.innerHeight;
            const dpr = renderer.getPixelRatio();
            composer.setPixelRatio(dpr);
            composer.setSize(w, h);
            if (gtaoPass) gtaoPass.setSize(w, h);
            if (bloomPass) bloomPass.resolution.set(w, h);
            if (gradePass) gradePass.material.uniforms.uResolution.value.set(1 / (w * dpr), 1 / (h * dpr));
            if (fxaaPass) fxaaPass.material.uniforms['resolution'].value.set(1 / (w * dpr), 1 / (h * dpr));
        },
        render() {
            if (!composer || !postEnabled) {
                renderer.render(scene, camera);
                return;
            }
            if (gradePass) {
                gradePass.uniforms.uTime.value = performance.now() * 0.001;
            }
            composer.render();
        }
    };
    return api;
}
