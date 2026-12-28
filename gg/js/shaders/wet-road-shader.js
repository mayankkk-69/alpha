import * as THREE from 'three';
import { SHADER_UNIFORMS } from './shader-uniforms.js';

/**
 * Patches Three.js MeshStandardMaterial via onBeforeCompile to add world-space wet-asphalt
 * puddle patches, darkened damp stone albedo, and animated raindrop ripple specular glints
 * while preserving directional shadow maps, normalMaps, fog, and HDRI reflections.
 */
export function patchWetRoadMaterial(mat) {
    mat.onBeforeCompile = shader => {
        shader.uniforms.uTime = SHADER_UNIFORMS.uTime;
        shader.uniforms.uWetness = SHADER_UNIFORMS.uWetness;
        shader.uniforms.uRainIntensity = SHADER_UNIFORMS.uRainIntensity;
        shader.uniforms.uShadersEnabled = SHADER_UNIFORMS.uShadersEnabled;

        shader.vertexShader = shader.vertexShader
            .replace(
                '#include <common>',
                `#include <common>
                varying vec3 vWetWorldPos;`
            )
            .replace(
                '#include <worldpos_vertex>',
                `#include <worldpos_vertex>
                vWetWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
            );

        shader.fragmentShader = shader.fragmentShader
            .replace(
                '#include <common>',
                `#include <common>
                uniform float uTime;
                uniform float uWetness;
                uniform float uRainIntensity;
                uniform float uShadersEnabled;
                varying vec3 vWetWorldPos;

                float wetHash(vec2 p) {
                    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
                }
                float wetNoise(vec2 p) {
                    vec2 i = floor(p);
                    vec2 f = fract(p);
                    f = f * f * (3.0 - 2.0 * f);
                    return mix(
                        mix(wetHash(i), wetHash(i + vec2(1.0, 0.0)), f.x),
                        mix(wetHash(i + vec2(0.0, 1.0)), wetHash(i + vec2(1.0, 1.0)), f.x),
                        f.y
                    );
                }`
            )
            .replace(
                '#include <color_fragment>',
                `#include <color_fragment>
                float wetMask = 0.0;
                if (uShadersEnabled > 0.5 && uWetness > 0.01) {
                    float n = wetNoise(vWetWorldPos.xz * 0.14) * 0.65 + wetNoise(vWetWorldPos.xz * 0.42) * 0.35;
                    wetMask = smoothstep(0.42, 0.66, n) * uWetness;
                    // Damp asphalt darkens slightly while specular reflections rise
                    diffuseColor.rgb *= mix(1.0, 0.58, wetMask * 0.85);
                }`
            )
            .replace(
                '#include <roughnessmap_fragment>',
                `#include <roughnessmap_fragment>
                if (uShadersEnabled > 0.5 && uWetness > 0.01) {
                    float nR = wetNoise(vWetWorldPos.xz * 0.14) * 0.65 + wetNoise(vWetWorldPos.xz * 0.42) * 0.35;
                    float puddleW = smoothstep(0.46, 0.68, nR) * uWetness;
                    roughnessFactor = mix(roughnessFactor, 0.06, puddleW);

                    if (uRainIntensity > 0.05 && puddleW > 0.1) {
                        vec2 cell = floor(vWetWorldPos.xz * 1.3);
                        vec2 local = fract(vWetWorldPos.xz * 1.3) - 0.5;
                        float phase = fract(uTime * 1.45 + wetHash(cell));
                        float d = length(local);
                        float ring = smoothstep(0.04, 0.0, abs(d - phase * 0.46)) * (1.0 - phase);
                        roughnessFactor = max(0.03, roughnessFactor - ring * 0.05 * uRainIntensity);
                    }
                }`
            );
    };
    mat.customProgramCacheKey = () => 'wet_road_v1';
    return mat;
}
