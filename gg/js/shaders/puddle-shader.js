import * as THREE from 'three';
import { SHADER_UNIFORMS } from './shader-uniforms.js';

/**
 * Single shared GLSL shader material for all street puddles:
 * organic puddle silhouette, Fresnel sky reflection, and animated concentric raindrop ripples.
 */
export function createPuddleShaderMaterial() {
    return new THREE.ShaderMaterial({
        uniforms: {
            uTime: SHADER_UNIFORMS.uTime,
            uWetness: SHADER_UNIFORMS.uWetness,
            uRainIntensity: SHADER_UNIFORMS.uRainIntensity,
            uSkyColor: SHADER_UNIFORMS.uSkyColor,
            uHorizonColor: SHADER_UNIFORMS.uHorizonColor,
            uSunColor: SHADER_UNIFORMS.uSunColor,
            uShadersEnabled: SHADER_UNIFORMS.uShadersEnabled
        },
        vertexShader: /* glsl */ `
            varying vec2 vUv;
            varying vec3 vWorldPos;
            void main() {
                vUv = uv;
                vec4 wp = modelMatrix * vec4(position, 1.0);
                vWorldPos = wp.xyz;
                gl_Position = projectionMatrix * viewMatrix * wp;
            }
        `,
        fragmentShader: /* glsl */ `
            uniform float uTime;
            uniform float uWetness;
            uniform float uRainIntensity;
            uniform vec3 uSkyColor;
            uniform vec3 uHorizonColor;
            uniform vec3 uSunColor;
            uniform float uShadersEnabled;
            varying vec2 vUv;
            varying vec3 vWorldPos;

            float hash(vec2 p) {
                return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
            }

            void main() {
                if (uShadersEnabled < 0.5) discard;
                vec2 p = (vUv - 0.5) * 2.0;
                float r = length(p * vec2(1.0, 1.15));
                float wobble = sin(p.x * 4.5 + p.y * 3.1) * 0.08 + cos(p.y * 5.2 - p.x * 2.4) * 0.06;
                float mask = 1.0 - smoothstep(0.45, 0.92, r + wobble);
                if (mask <= 0.02) discard;

                vec3 viewDir = normalize(cameraPosition - vWorldPos);
                float fresnel = pow(1.0 - max(dot(viewDir, vec3(0.0, 1.0, 0.0)), 0.0), 3.0);
                vec3 refl = mix(uSkyColor * 0.6, uHorizonColor, clamp(fresnel + 0.25, 0.0, 1.0));

                // Animated raindrop ripple rings
                float ripple = 0.0;
                if (uRainIntensity > 0.05) {
                    vec2 cell = floor(vWorldPos.xz * 2.1);
                    vec2 f = fract(vWorldPos.xz * 2.1) - 0.5;
                    float t = fract(uTime * 1.65 + hash(cell));
                    float dist = length(f);
                    ripple = smoothstep(0.045, 0.0, abs(dist - t * 0.44)) * (1.0 - t) * uRainIntensity;
                }

                vec3 col = refl + uSunColor * (ripple * 0.55 + fresnel * 0.16);
                float alpha = mask * mix(0.22, 0.78, clamp(uWetness * 0.85 + 0.15, 0.0, 1.0));
                gl_FragColor = vec4(col, alpha);
            }
        `,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2
    });
}
