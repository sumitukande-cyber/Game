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
export function applyTerrainPbrEnhancement(
  material,
  waterLevel,
  { wetHeight = 1.25, breakupStrength = 0.085, snowHeight = 999.0, snowBand = 5.0 } = {}
) {
  material.customProgramCacheKey = () =>
    `kashmir-terrain-pbr2-wet-${wetHeight.toFixed(2)}-snow-${snowHeight.toFixed(1)}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWetWaterY = { value: waterLevel };
    shader.uniforms.uWetHeight = { value: wetHeight };
    shader.uniforms.uBreakup = { value: breakupStrength };
    shader.uniforms.uSnowHeight = { value: snowHeight };
    shader.uniforms.uSnowBand = { value: snowBand };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vTerrainWp;
        varying vec3 vTerrainNrm;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vTerrainWp = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vTerrainNrm = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWetWaterY;
        uniform float uWetHeight;
        uniform float uBreakup;
        uniform float uSnowHeight;
        uniform float uSnowBand;
        varying vec3 vTerrainWp;
        varying vec3 vTerrainNrm;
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
        // World-space domain-warped anti-tiling + multi-scale soil/gravel/mud/grass micro-variation
        vec2 _wRot = vec2(vTerrainWp.x * 0.80 - vTerrainWp.z * 0.60, vTerrainWp.x * 0.60 + vTerrainWp.z * 0.80);
        float mN1 = _tNoise(vTerrainWp.xz * 0.036);
        float mN2 = _tNoise(_wRot * 0.13 + vec2(5.2 + mN1 * 1.4, -3.7));
        float gP1 = _tNoise(vTerrainWp.xz * 0.68 + vec2(mN2 * 0.9, -mN1 * 0.8));
        float gP2 = _tNoise(_wRot * 2.45 + vec2(-2.9, 4.1));
        float gFine = _tNoise(vTerrainWp.xz * 7.2);
        float grainMask = 1.0 + (gP1 - 0.5) * 0.11 + (gP2 - 0.5) * 0.07 + (gFine - 0.5) * 0.045;
        float macroShade = 1.0 + ((mN1 * 0.60 + mN2 * 0.40) - 0.5) * uBreakup * 2.2;
        diffuseColor.rgb *= macroShade * grainMask;

        // Organic damp mud pockets & wet shorelines (dark rich soil, glossy reflection)
        float _nMud = smoothstep(0.60, 0.82, mN1 * 0.58 + mN2 * 0.42) * smoothstep(0.84, 0.97, clamp(vTerrainNrm.y, 0.0, 1.0)) * (1.0 - smoothstep(uWetWaterY + 3.5, uWetWaterY + 7.5, vTerrainWp.y));
        float wetNoise = (mN2 - 0.5) * 0.42;
        float _wetMask = clamp((1.0 - smoothstep(uWetWaterY - 0.15, uWetWaterY + uWetHeight + wetNoise, vTerrainWp.y)) + _nMud * 0.62, 0.0, 1.0);
        float _subMask = 1.0 - smoothstep(uWetWaterY - 0.9, uWetWaterY + 0.08, vTerrainWp.y);
        // Subtle gravel speckle breakup on dry slopes and verges
        float _gravelSpot = smoothstep(0.56, 0.86, gP1 * 0.55 + gP2 * 0.45) * smoothstep(0.68, 0.42, clamp(vTerrainNrm.y, 0.0, 1.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.06, 1.04, 1.00) * (0.88 + gFine * 0.24), _gravelSpot * 0.45);
        diffuseColor.rgb *= mix(1.0, 0.58, _wetMask * 0.84);
        // Subtle warm river-sandstone tint on shallow submerged gravel beds
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.07, 1.01, 0.90), _subMask * 0.40);`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float _snowMask = 0.0;
        float _snowDrift = 0.0;
        if (uSnowHeight < 500.0) {
          float sWarp = (mN1 - 0.5) * 3.4 + (mN2 - 0.5) * 1.6;
          float sAlt = vTerrainWp.y + sWarp;
          float elevSnow = smoothstep(uSnowHeight - uSnowBand * 0.42, uSnowHeight + uSnowBand * 0.62, sAlt);
          float elevRock = smoothstep(uSnowHeight - uSnowBand * 1.28, uSnowHeight - uSnowBand * 0.08, sAlt);
          float slopeFlat = smoothstep(0.42, 0.78, clamp(vTerrainNrm.y, 0.0, 1.0));
          // Steep alpine rock faces stay slate granite while ridges & summits collect wind-carved off-white snowpack
          float rockMask = clamp(elevRock * (1.0 - slopeFlat * 0.88), 0.0, 1.0);
          _snowMask = clamp(elevSnow * slopeFlat, 0.0, 1.0);
          // Sculpted wind-drift ripples & granular snow micro-detail
          float driftA = _tNoise(vec2(vTerrainWp.x * 0.22 + mN2 * 0.8, vTerrainWp.z * 0.55));
          float driftB = _tNoise(vTerrainWp.xz * 3.6);
          _snowDrift = clamp(driftA * 0.65 + driftB * 0.35, 0.0, 1.0);
          float snowShadowAmt = clamp((1.0 - _snowDrift) * 0.55 + (1.0 - slopeFlat) * 0.45, 0.0, 1.0);
          vec3 snowLit = vec3(0.86, 0.90, 0.94) * (0.95 + driftB * 0.05);
          vec3 snowBlueShadow = vec3(0.58, 0.71, 0.87);
          vec3 snowAlbedo = mix(snowLit, snowBlueShadow, snowShadowAmt * 0.42);
          vec3 alpineRock = vec3(0.30, 0.32, 0.36) * (0.84 + gP1 * 0.24 + gFine * 0.08);
          diffuseColor.rgb = mix(diffuseColor.rgb, alpineRock, rockMask * 0.76);
          diffuseColor.rgb = mix(diffuseColor.rgb, snowAlbedo, _snowMask * 0.96);
        }`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        // Dry dirt/gravel stays matte (~0.88-0.94); muddy pockets & shorelines turn glossy wet (~0.15-0.22)
        roughnessFactor = clamp(roughnessFactor + (gP1 - 0.5) * 0.10, 0.76, 0.96);
        float _rWet = clamp((1.0 - smoothstep(uWetWaterY - 0.05, uWetWaterY + uWetHeight * 0.90, vTerrainWp.y)) + _nMud * 0.68, 0.0, 1.0);
        roughnessFactor = mix(roughnessFactor, 0.17, _rWet * 0.90);
        if (uSnowHeight < 500.0) {
          roughnessFactor = mix(roughnessFactor, 0.44 + (1.0 - _snowDrift) * 0.22, _snowMask * 0.82);
        }`
      );
  };
  return material;
}

/**
 * Upgrades double-sided thin foliage (tree leaves, pine boughs, ferns, reeds, wildflowers)
 * using MeshStandardMaterial with view-space wrap sunlight + sunlit chlorophyll translucency
 * + soft underside sky fill so leaves never turn black at low sun angles.
 */
export function applyFoliageTranslucencyShader(
  material,
  { sunDir = [-115, 48, -62], wrap = 0.44, translucency = 0.34, underFill = 0.28 } = {}
) {
  const sArr = Array.isArray(sunDir) ? sunDir : [sunDir.x, sunDir.y, sunDir.z];
  const sVec = new THREE.Vector3(sArr[0], sArr[1], sArr[2]).normalize();
  material.customProgramCacheKey = () =>
    `kashmir-foliage-${wrap.toFixed(2)}-${translucency.toFixed(2)}-${underFill.toFixed(2)}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uFolSunDir = { value: sVec };
    shader.uniforms.uFolWrap = { value: wrap };
    shader.uniforms.uFolTranslucency = { value: translucency };
    shader.uniforms.uFolUnderFill = { value: underFill };

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uFolSunDir;
        uniform float uFolWrap;
        uniform float uFolTranslucency;
        uniform float uFolUnderFill;`
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        vec3 _fSunView = normalize((viewMatrix * vec4(uFolSunDir, 0.0)).xyz);
        vec3 _fViewDir = normalize(vViewPosition);
        float _fWrap = clamp((dot(geometry.normal, _fSunView) + uFolWrap) / (1.0 + uFolWrap), 0.0, 1.0);
        float _fBack = pow(clamp(dot(-_fViewDir, _fSunView), 0.0, 1.0), 1.8) * uFolTranslucency;
        reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.06, 0.99, 0.84) * (_fWrap * uFolWrap * 0.26 + _fBack);
        if (!gl_FrontFacing) {
          reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(0.24, 0.30, 0.25) * uFolUnderFill;
        }`
      );
  };
  material.needsUpdate = true;
  return material;
}

/**
 * Photorealistic animated cascading waterfall GLSL curtain material with sunlit foam streaks,
 * roaring aerated base mist, soft lateral alpha feathering, and horizon fog matching.
 */
export function createWaterfallShaderMaterial({ fogColor = 0xa9afa0, fogNear = 66, fogFar = 290, fogDensity = 0.0044, speed = 3.6 } = {}) {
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
