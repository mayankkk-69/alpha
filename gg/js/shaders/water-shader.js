import * as THREE from 'three';
import { SHADER_UNIFORMS } from './shader-uniforms.js';

/**
 * Custom GLSL animated fountain water shader with dual-layer scrolling ripples,
 * Fresnel sky reflection, caustic highlights, and soft rim foam.
 */
export function createFountainWaterMaterial() {
    return new THREE.ShaderMaterial({
        uniforms: {
            uTime: SHADER_UNIFORMS.uTime,
            uSkyColor: SHADER_UNIFORMS.uSkyColor,
            uHorizonColor: SHADER_UNIFORMS.uHorizonColor,
            uSunColor: SHADER_UNIFORMS.uSunColor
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
            uniform vec3 uSkyColor;
            uniform vec3 uHorizonColor;
            uniform vec3 uSunColor;
            varying vec2 vUv;
            varying vec3 vWorldPos;

            void main() {
                vec2 centered = (vUv - 0.5) * 2.0;
                float rad = length(centered);

                // Dual concentric + scrolling caustic wave pattern
                float w1 = sin(rad * 18.0 - uTime * 3.2) * 0.5 + 0.5;
                float w2 = sin(centered.x * 12.0 + uTime * 1.9) * cos(centered.y * 12.0 - uTime * 2.1) * 0.5 + 0.5;
                float wave = w1 * 0.55 + w2 * 0.45;

                vec3 viewDir = normalize(cameraPosition - vWorldPos);
                float fresnel = pow(1.0 - max(dot(viewDir, vec3(0.0, 1.0, 0.0)), 0.0), 2.5);

                vec3 deepCol = vec3(0.02, 0.32, 0.52);
                vec3 shallowCol = mix(vec3(0.06, 0.58, 0.78), uSkyColor, 0.35);
                vec3 base = mix(deepCol, shallowCol, wave * 0.7 + 0.2);
                base = mix(base, uHorizonColor, fresnel * 0.55);

                // Specular sun glint + white edge foam near pedestal & outer wall
                float foam = smoothstep(0.86, 0.98, rad) + smoothstep(0.36, 0.24, rad) * 0.45;
                base += uSunColor * pow(wave, 4.0) * 0.28 + vec3(0.85, 0.95, 1.0) * clamp(foam, 0.0, 0.55);

                gl_FragColor = vec4(base, 0.92);
            }
        `,
        transparent: true
    });
}
