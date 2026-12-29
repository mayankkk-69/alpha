import * as THREE from 'three';
import { SHADER_UNIFORMS } from './shader-uniforms.js';

/**
 * Custom GLSL shop & billboard sign shader: preserves crisp readable sign text while
 * adding subtle neon border glow, scanline shimmer, and time-of-day HDR emissive boost.
 */
export function createNeonSignMaterial(mapTex, seed = 0) {
    return new THREE.ShaderMaterial({
        uniforms: {
            uMap: { value: mapTex },
            uTime: SHADER_UNIFORMS.uTime,
            uNightBoost: SHADER_UNIFORMS.uNightBoost,
            uShadersEnabled: SHADER_UNIFORMS.uShadersEnabled,
            uSeed: { value: seed }
        },
        vertexShader: /* glsl */ `
            varying vec2 vUv;
            void main() {
                vUv = uv;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
        `,
        fragmentShader: /* glsl */ `
            uniform sampler2D uMap;
            uniform float uTime;
            uniform float uNightBoost;
            uniform float uShadersEnabled;
            uniform float uSeed;
            varying vec2 vUv;

            void main() {
                vec4 tex = texture2D(uMap, vUv);
                if (uShadersEnabled < 0.5) {
                    gl_FragColor = tex;
                    return;
                }

                // Subtle neon edge frame & gentle flicker at night/sunset without obscuring text
                vec2 edge = min(vUv, 1.0 - vUv);
                float border = 1.0 - smoothstep(0.01, 0.075, min(edge.x, edge.y));
                float flicker = 0.94 + 0.06 * sin(uTime * 11.0 + uSeed * 7.3) * sin(uTime * 3.1 + uSeed);
                float scan = 0.97 + 0.03 * sin(vUv.y * 80.0 + uTime * 3.0);

                float emissiveGain = mix(1.0, 1.48 * flicker, uNightBoost);
                vec3 col = tex.rgb * emissiveGain * scan;
                col += tex.rgb * border * (0.45 * uNightBoost);

                gl_FragColor = vec4(col, tex.a);
            }
        `
    });
}
