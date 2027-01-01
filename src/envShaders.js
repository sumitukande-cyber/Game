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
let _terrainNoiseTex = null;

function _pHash(ix, iy, seed) {
  let n = ((ix * 374761393) ^ (iy * 668265263) ^ (seed * 1274126177)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function _periodicNoise(u, v, period, seed) {
  const x = u * period;
  const y = v * period;
  const ix0 = ((Math.floor(x) % period) + period) % period;
  const iy0 = ((Math.floor(y) % period) + period) % period;
  const ix1 = (ix0 + 1) % period;
  const iy1 = (iy0 + 1) % period;
  const fx = x - Math.floor(x);
  const fy = y - Math.floor(y);
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = _pHash(ix0, iy0, seed);
  const b = _pHash(ix1, iy0, seed);
  const c = _pHash(ix0, iy1, seed);
  const d = _pHash(ix1, iy1, seed);
  return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
}

function getTerrainNoiseTex() {
  if (_terrainNoiseTex) return _terrainNoiseTex;
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  const inv = 1 / size;
  for (let y = 0; y < size; y++) {
    const v = y * inv;
    for (let x = 0; x < size; x++) {
      const u = x * inv;
      const o = (y * size + x) * 4;
      const nR = _periodicNoise(u, v, 12, 101);
      const nG = _periodicNoise(u, v, 16, 307);
      const nB = _periodicNoise(u, v, 32, 613) * 0.65 + _periodicNoise(u, v, 64, 919) * 0.35;
      const nA = _periodicNoise(u, v, 64, 1223) * 0.55 + _periodicNoise(u, v, 128, 1601) * 0.45;
      data[o] = Math.round(nR * 255);
      data[o + 1] = Math.round(nG * 255);
      data[o + 2] = Math.round(nB * 255);
      data[o + 3] = Math.round(nA * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  _terrainNoiseTex = tex;
  return tex;
}

export function applyTerrainPbrEnhancement(
  material,
  waterLevel,
  { wetHeight = 1.25, breakupStrength = 0.085, snowHeight = 999.0, snowBand = 5.0, compactNoise = false } = {}
) {
  const noiseTex = getTerrainNoiseTex();
  material.customProgramCacheKey = () =>
    `kashmir-terrain-pbr3-tex-wet-${wetHeight.toFixed(2)}-snow-${snowHeight.toFixed(1)}-cmp-${compactNoise ? 1 : 0}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWetWaterY = { value: waterLevel };
    shader.uniforms.uWetHeight = { value: wetHeight };
    shader.uniforms.uBreakup = { value: breakupStrength };
    shader.uniforms.uSnowHeight = { value: snowHeight };
    shader.uniforms.uSnowBand = { value: snowBand };
    shader.uniforms.uTerrainNoiseMap = { value: noiseTex };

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
        uniform sampler2D uTerrainNoiseMap;
        varying vec3 vTerrainWp;
        varying vec3 vTerrainNrm;`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        // World-space domain-warped anti-tiling via hardware bilinear LUT taps (zero per-pixel sin/floor)
        vec2 _wRot = vec2(vTerrainWp.x * 0.80 - vTerrainWp.z * 0.60, vTerrainWp.x * 0.60 + vTerrainWp.z * 0.80);
        float mN1 = texture2D(uTerrainNoiseMap, vTerrainWp.xz * 0.0030).r;
        vec2 _tWarp = texture2D(uTerrainNoiseMap, _wRot * 0.0081 + vec2(mN1 * 0.09, -0.07)).ga;
        float mN2 = _tWarp.x;
        ${compactNoise
          ? `float gP1 = mN2;
        float gP2 = mN1;
        float gFine = _tWarp.y;`
          : `float gP1 = texture2D(uTerrainNoiseMap, vTerrainWp.xz * 0.0212 + vec2(mN2 * 0.03, -mN1 * 0.025)).b;
        vec2 _fSample = texture2D(uTerrainNoiseMap, _wRot * 0.068 + vec2(-0.11, 0.14)).ba;
        float gP2 = _fSample.x;
        float gFine = _fSample.y;`}
        float grainMask = 1.0 + (gP1 - 0.5) * 0.24 + (gP2 - 0.5) * 0.14 + (gFine - 0.5) * 0.08;
        float macroShade = 1.0 + ((mN1 * 0.58 + mN2 * 0.42) - 0.5) * max(uBreakup, 0.14) * 3.1;
        // Organic cloud/canopy depth dips so flat blank planes never read evenly bright or washed-out
        float _dipPool = smoothstep(0.30, 0.78, mN1 * 0.62 + mN2 * 0.38);
        float _microDip = smoothstep(0.28, 0.76, gP1 * 0.55 + gP2 * 0.45);
        float _depthDip = mix(0.72, 1.02, _dipPool) * mix(0.86, 1.04, _microDip);
        diffuseColor.rgb *= macroShade * grainMask * _depthDip;

        // Keep wetness strictly at actual river/lake shorelines (never turn dry flat plains glossy!)
        float wetNoise = (mN2 - 0.5) * 0.24;
        float _wetMask = 1.0 - smoothstep(uWetWaterY - 0.10, uWetWaterY + 0.38 + wetNoise, vTerrainWp.y);
        float _subMask = 1.0 - smoothstep(uWetWaterY - 0.90, uWetWaterY + 0.08, vTerrainWp.y);
        // Subtle gravel speckle breakup on dry slopes and verges
        float _gravelSpot = smoothstep(0.56, 0.86, gP1 * 0.55 + gP2 * 0.45) * smoothstep(0.68, 0.42, clamp(vTerrainNrm.y, 0.0, 1.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.02, 1.00, 0.96) * (0.84 + gFine * 0.22), _gravelSpot * 0.42);
        diffuseColor.rgb *= mix(1.0, 0.56, _wetMask * 0.82);
        // Subtle warm river-sandstone tint on shallow submerged gravel beds
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.04, 0.98, 0.88), _subMask * 0.40);`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Scale-invariant mossy vegetation mask AFTER vertexColors so shadow dips stay lush green
        float _gDom = (diffuseColor.g - diffuseColor.r) / max(0.015, diffuseColor.g);
        float _vegMask = smoothstep(0.02, 0.20, _gDom) * smoothstep(0.38, 0.78, clamp(vTerrainNrm.y, 0.0, 1.0)) * (1.0 - _wetMask * 0.65);
        float _vegPatch = clamp(mN1 * 0.55 + mN2 * 0.45, 0.0, 1.0);
        float _vegShadeHollow = smoothstep(0.42, 0.80, 1.0 - _vegPatch * 0.65 - gP1 * 0.35);
        vec3 _vegLush = mix(diffuseColor.rgb * vec3(0.64, 1.32, 0.58), diffuseColor.rgb * vec3(0.38, 0.78, 0.36), _vegShadeHollow * 0.70);
        _vegLush *= (0.92 + gFine * 0.14);
        diffuseColor.rgb = mix(diffuseColor.rgb, _vegLush, _vegMask * 0.92);
        float _snowMask = 0.0;
        float _snowDrift = 0.0;
        if (uSnowHeight < 500.0 && vTerrainWp.y > uSnowHeight - uSnowBand * 1.28 - 2.6) {
          float sWarp = (mN1 - 0.5) * 3.4 + (mN2 - 0.5) * 1.6;
          float sAlt = vTerrainWp.y + sWarp;
          float elevSnow = smoothstep(uSnowHeight - uSnowBand * 0.42, uSnowHeight + uSnowBand * 0.62, sAlt);
          float elevRock = smoothstep(uSnowHeight - uSnowBand * 1.28, uSnowHeight - uSnowBand * 0.08, sAlt);
          float slopeFlat = smoothstep(0.42, 0.78, clamp(vTerrainNrm.y, 0.0, 1.0));
          // Steep alpine rock faces stay slate granite while ridges & summits collect wind-carved off-white snowpack
          float rockMask = clamp(elevRock * (1.0 - slopeFlat * 0.88), 0.0, 1.0);
          _snowMask = clamp(elevSnow * slopeFlat, 0.0, 1.0);
          // Sculpted wind-drift ripples & granular snow micro-detail
          vec2 _drift = texture2D(uTerrainNoiseMap, vec2(vTerrainWp.x * 0.014 + mN2 * 0.05, vTerrainWp.z * 0.034)).ga;
          float driftA = _drift.x;
          float driftB = _drift.y;
          _snowDrift = clamp(driftA * 0.65 + driftB * 0.35, 0.0, 1.0);
          float snowShadowAmt = clamp((1.0 - _snowDrift) * 0.55 + (1.0 - slopeFlat) * 0.45, 0.0, 1.0);
          vec3 snowLit = vec3(0.80, 0.84, 0.89) * (0.94 + driftB * 0.06);
          vec3 snowBlueShadow = vec3(0.50, 0.63, 0.79);
          vec3 snowAlbedo = mix(snowLit, snowBlueShadow, snowShadowAmt * 0.48);
          vec3 alpineRock = vec3(0.26, 0.28, 0.32) * (0.82 + gP1 * 0.24 + gFine * 0.08);
          diffuseColor.rgb = mix(diffuseColor.rgb, alpineRock, rockMask * 0.78);
          diffuseColor.rgb = mix(diffuseColor.rgb, snowAlbedo, _snowMask * 0.96);
        }`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        // Dry dirt/grass is strictly matte (1.0); damp shorelines stay naturally muted (0.62)
        roughnessFactor = 1.0;
        float _rWet = 1.0 - smoothstep(uWetWaterY - 0.08, uWetWaterY + 0.35, vTerrainWp.y);
        roughnessFactor = mix(roughnessFactor, 0.62, _rWet * 0.75);
        if (uSnowHeight < 500.0) {
          roughnessFactor = mix(roughnessFactor, 0.86 + (1.0 - _snowDrift) * 0.12, _snowMask * 0.78);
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
/**
 * Ultra-fast mobile foliage shader fix for DoubleSide upward-normal foliage (pine boughs, ferns, grass):
 *  - Prevents Three.js DoubleSide from flipping (0,+1,0) normals straight down into pitch black (#000000)
 *  - Eliminates grazing Fresnel white specular glare (no black <-> chalk-white flashing)
 *  - Applies soft underside shading for crisp, natural 3D depth with zero extra texture taps.
 */
/**
 * Ultra-fast vertex-lit MeshLambertMaterial DoubleSide foliage helper for mobile GPUs.
 * Avoids per-pixel PBR/GGX/Fresnel/PMREM envMap lookups entirely (huge win on Adreno/Mali
 * where alphaTest disables Early-Z). Backfaces inherit softened front vertex light so
 * upward-normal pine boughs, ferns, and grass never flip to pitch black.
 */
export function applyStableLambertFoliageShader(
  material,
  { backDiffuse = 0.72, backIndirect = 0.82 } = {}
) {
  material.customProgramCacheKey = () =>
    `kashmir-lambert-fol-${backDiffuse.toFixed(2)}-${backIndirect.toFixed(2)}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uFolBackDiff = { value: backDiffuse };
    shader.uniforms.uFolBackInd = { value: backIndirect };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uFolBackDiff;
        uniform float uFolBackInd;`
      )
      .replace(
        '#include <lights_lambert_vertex>',
        `#include <lights_lambert_vertex>
        #ifdef DOUBLE_SIDED
          vLightBack = vLightFront * uFolBackDiff;
          vIndirectBack = vIndirectFront * uFolBackInd;
        #endif`
      );
  };
  material.needsUpdate = true;
  return material;
}

export function applyStableFoliageShader(
  material,
  { backDiffuse = 0.66, backIndirect = 0.76 } = {}
) {
  material.customProgramCacheKey = () =>
    `kashmir-foliage-stable-${backDiffuse.toFixed(2)}-${backIndirect.toFixed(2)}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uFolBackDiff = { value: backDiffuse };
    shader.uniforms.uFolBackInd = { value: backIndirect };
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uFolBackDiff;
        uniform float uFolBackInd;`
      )
      .replace(
        '#include <normal_fragment_begin>',
        `float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;
        vec3 normal = normalize( vNormal );
        vec3 geometryNormal = normal;`
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        reflectedLight.directSpecular = vec3(0.0);
        reflectedLight.indirectSpecular = vec3(0.0);
        if (!gl_FrontFacing) {
          reflectedLight.directDiffuse *= uFolBackDiff;
          reflectedLight.indirectDiffuse *= uFolBackInd;
        }`
      );
  };
  material.needsUpdate = true;
  return material;
}

export function applyFoliageTranslucencyShader(
  material,
  { sunDir = [-115, 48, -62], wrap = 0.44, translucency = 0.34, underFill = 0.28 } = {}
) {
  const sArr = Array.isArray(sunDir) ? sunDir : [sunDir.x, sunDir.y, sunDir.z];
  const sVec = new THREE.Vector3(sArr[0], sArr[1], sArr[2]).normalize();
  material.customProgramCacheKey = () =>
    `kashmir-foliage2-${wrap.toFixed(2)}-${translucency.toFixed(2)}-${underFill.toFixed(2)}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uFolSunDir = { value: sVec };
    shader.uniforms.uFolWrap = { value: wrap };
    shader.uniforms.uFolTranslucency = { value: translucency };
    shader.uniforms.uFolUnderFill = { value: underFill };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uFolSunDir;
        varying vec3 vFolSunView;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vFolSunView = normalize((viewMatrix * vec4(uFolSunDir, 0.0)).xyz);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uFolWrap;
        uniform float uFolTranslucency;
        uniform float uFolUnderFill;
        varying vec3 vFolSunView;`
      )
      .replace(
        '#include <normal_fragment_begin>',
        `float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;
        vec3 normal = normalize( vNormal );
        vec3 geometryNormal = normal;`
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        reflectedLight.directSpecular = vec3(0.0);
        reflectedLight.indirectSpecular = vec3(0.0);
        vec3 _fViewDir = normalize(vViewPosition);
        float _fWrap = clamp((dot(geometry.normal, vFolSunView) + uFolWrap) / (1.0 + uFolWrap), 0.0, 1.0);
        float _fBack = pow(clamp(dot(-_fViewDir, vFolSunView), 0.0, 1.0), 1.8) * uFolTranslucency;
        reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.04, 0.98, 0.86) * (_fWrap * uFolWrap * 0.22 + _fBack * 0.65);
        if (!gl_FrontFacing) {
          reflectedLight.directDiffuse *= 0.70;
          reflectedLight.indirectDiffuse *= 0.80;
          reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(0.18, 0.24, 0.19) * uFolUnderFill;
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
