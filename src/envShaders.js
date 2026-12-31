/**
 * Shared mobile-fast GLSL environment shaders & PBR material extensions (Three.js r128).
 * - World-space wet shoreline sheen + macro anti-tiling breakup for terrain
 * - Zero-CPU GPU vertex wind sway for hyper-dense trees, shrubs, ferns & meadow grass
 * - Animated cascading mountain waterfall curtain shader with mist feathering & fog
 */
import * as THREE from 'three';

/**
 * Enhances a MeshStandardMaterial terrain mesh with:
 *  - Realistic capillary wet-shoreline darkening & glossy roughness near waterLevel
 *  - Subtle world-space macro breakup eliminating repeating texture tile grids
 *  - Preserves Three.js r128 shadows, PBR lighting, fog, and vertexColors cleanly.
 */
export function applyTerrainPbrEnhancement(material, waterLevel, { wetHeight = 1.25, breakupStrength = 0.085 } = {}) {
  material.customProgramCacheKey = () => `kashmir-terrain-wet-${wetHeight.toFixed(2)}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWetWaterY = { value: waterLevel };
    shader.uniforms.uWetHeight = { value: wetHeight };
    shader.uniforms.uBreakup = { value: breakupStrength };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vTerrainWp;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vTerrainWp = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWetWaterY;
        uniform float uWetHeight;
        uniform float uBreakup;
        varying vec3 vTerrainWp;
        float _tHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float _tNoise(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(_tHash(i), _tHash(i + vec2(1.0, 0.0)), f.x),
            mix(_tHash(i + vec2(0.0, 1.0)), _tHash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        // Macro anti-tiling + smooth continuous organic soil/mineral variation (zero pixelated grid)
        float mN1 = _tNoise(vTerrainWp.xz * 0.038);
        float mN2 = _tNoise(vTerrainWp.xz * 0.14 + vec2(5.2, -3.7));
        float gP1 = _tNoise(vTerrainWp.xz * 0.72);
        float gP2 = _tNoise(vTerrainWp.xz * 2.15 + vec2(-2.9, 4.1));
        float grainMask = 1.0 + (gP1 - 0.5) * 0.065 + (gP2 - 0.5) * 0.035;
        float macroShade = 1.0 + ((mN1 * 0.65 + mN2 * 0.35) - 0.5) * uBreakup * 2.0;
        diffuseColor.rgb *= macroShade * grainMask;

        // Wet darkened riverbanks & submerged pebble beds right near waterline
        float wetNoise = (mN2 - 0.5) * 0.42;
        float _wetMask = 1.0 - smoothstep(uWetWaterY - 0.15, uWetWaterY + uWetHeight + wetNoise, vTerrainWp.y);
        float _subMask = 1.0 - smoothstep(uWetWaterY - 0.9, uWetWaterY + 0.08, vTerrainWp.y);
        diffuseColor.rgb *= mix(1.0, 0.58, _wetMask * 0.85);
        // Subtle warm river-sandstone tint on shallow submerged gravel beds
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.06, 1.02, 0.92), _subMask * 0.42);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        // Gleaming wet rock/mud shoreline band catching crisp sky reflections
        float _rWet = 1.0 - smoothstep(uWetWaterY - 0.05, uWetWaterY + uWetHeight * 0.88, vTerrainWp.y);
        roughnessFactor = mix(roughnessFactor, 0.19, _rWet * 0.88);`
      );
  };
  return material;
}

/**
 * Photorealistic animated cascading waterfall GLSL curtain material with sunlit foam streaks,
 * roaring aerated base mist, soft lateral alpha feathering, and horizon fog matching.
 */
export function createWaterfallShaderMaterial({ fogColor = 0x9fb0a4, fogNear = 66, fogFar = 290, fogDensity = 0.0076, speed = 3.6 } = {}) {
  const uniforms = {
    uTime: { value: 0 },
    uSpeed: { value: speed },
    uFogColor: { value: new THREE.Color(fogColor) },
    uFogNear: { value: fogNear },
    uFogFar: { value: fogFar },
    uFogDensity: { value: fogDensity },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vFogDepth;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vFogDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uSpeed;
      uniform vec3 uFogColor;
      uniform float uFogNear;
      uniform float uFogFar;
      uniform float uFogDensity;
      varying vec2 vUv;
      varying float vFogDepth;

      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      void main() {
        float flow1 = noise(vec2(vUv.x * 16.0, vUv.y * 5.0 + uTime * uSpeed));
        float flow2 = noise(vec2(vUv.x * 32.0 + 3.1, vUv.y * 9.5 + uTime * (uSpeed * 1.65)));
        float flow3 = noise(vec2(vUv.x * 8.0 - 1.7, vUv.y * 2.8 + uTime * (uSpeed * 0.8)));
        float streak = smoothstep(0.24, 0.86, flow1 * 0.50 + flow2 * 0.34 + flow3 * 0.32);

        float edgeX = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
        float topLip = smoothstep(1.0, 0.88, vUv.y);
        float baseMist = smoothstep(0.0, 0.28, 1.0 - vUv.y);

        vec3 waterBlue = vec3(0.42, 0.68, 0.78);
        vec3 foamWhite = vec3(0.95, 0.99, 1.00);
        vec3 col = mix(waterBlue, foamWhite, clamp(streak * 0.88 + baseMist * 0.52, 0.0, 1.0));
        float alpha = (streak * 0.72 + baseMist * 0.38 + 0.16) * edgeX * (0.45 + 0.55 * topLip);

        float fogF = uFogDensity > 0.0
          ? clamp(1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth), 0.0, 1.0)
          : smoothstep(uFogNear, uFogFar, vFogDepth);
        col = mix(col, uFogColor, fogF);
        gl_FragColor = vec4(col, alpha * (1.0 - fogF * 0.72));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  return mat;
}
