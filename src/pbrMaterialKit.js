/**
 * Shared Procedural Mobile PBR Texture & Shader Kit (Three.js r128 compatible).
 *
 * Zero external assets / zero GLB files. Generates seamless compact procedural
 * PBR texture sets once at startup using noise.js:
 *  - dirt (packed rally gravel, pebbles & soil grain)
 *  - grass (alpine meadow blade tufts & moss relief)
 *  - rock (fractured granite/slate strata & lichen)
 *  - bark (deep vertical furrowed conifer bark)
 *  - foliage (crisp pine-needle / leaf cluster micro-detail)
 *  - tireTread (aggressive M/T off-road chevron lug normal + roughness)
 *  - metalFlake (subtle automotive clearcoat metallic micro-flake normal)
 *  - grille (recessed honeycomb metallic mesh albedo + normal)
 *
 * Also provides single-pass world-space biome terrain PBR, wind-sway foliage PBR,
 * furrowed bark PBR, and fractured rock PBR materials tailored for 30-60 FPS mobile.
 */
import * as THREE from 'three';
import {
  clamp,
  lerp,
  smoothstep,
  hash2,
  tileableFbm2D,
  tileableRidged2D,
  createNormalMapFromHeight,
} from './noise.js';

let _texCache = null;

/** Shared GPU uniform driving subtle breeze sway across foliage & grass materials. */
export const sharedWindTime = { value: 0 };

/** Advance shared foliage wind clock (safe zero-cost call once per frame). */
export function setSharedWindTime(seconds) {
  sharedWindTime.value = seconds;
}

function createDataTex(rgba, size, { isSRGB = false, repeat = true, maxAniso = 4, height = size } = {}) {
  const tex = new THREE.DataTexture(rgba, size, height, THREE.RGBAFormat);
  tex.encoding = isSRGB ? THREE.sRGBEncoding : THREE.LinearEncoding;
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = Math.max(1, maxAniso || 1);
  tex.needsUpdate = true;
  return tex;
}

function buildDirtMaps(size, maxAniso) {
  const height = new Float32Array(size * size);
  const albedo = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const macro = tileableFbm2D(u, v, 4, 3, 0.55, 17);
      const med = tileableFbm2D(u, v, 10, 3, 0.55, 53);
      const ridge = tileableRidged2D(u, v, 8, 2, 0.5, 91);
      // Small scattered rally pebbles
      const px = Math.floor(u * 24);
      const py = Math.floor(v * 24);
      const pRand = hash2(px, py, 211);
      const fx = (u * 24) - px - 0.5;
      const fy = (v * 24) - py - 0.5;
      const pDist = Math.hypot(fx, fy);
      const pebble = pRand > 0.62 ? Math.max(0, 1 - pDist / 0.24) * (0.45 + pRand * 0.45) : 0;
      const fine = (hash2(x, y, 409) - 0.5) * 0.14;

      const hVal = clamp(0.5 + macro * 0.24 + med * 0.20 + (ridge - 0.5) * 0.16 + pebble * 0.34 + fine, 0, 1);
      const idx = y * size + x;
      height[idx] = hVal;

      // Crisp high-contrast gravel pebbles & soil ruts
      const lum = clamp(0.36 + hVal * 0.72 + pebble * 0.20, 0.22, 1.0);
      const warm = 0.045 * (med + pebble);
      const o = idx * 4;
      albedo[o] = Math.round(clamp(lum + warm, 0, 1) * 255);
      albedo[o + 1] = Math.round(clamp(lum * 0.96, 0, 1) * 255);
      albedo[o + 2] = Math.round(clamp(lum * 0.88 - warm * 0.8, 0, 1) * 255);
      albedo[o + 3] = 255;
    }
  }
  const nrmData = createNormalMapFromHeight(height, size, 2.8);
  return {
    albedo: createDataTex(albedo, size, { isSRGB: true, maxAniso }),
    normal: createDataTex(nrmData, size, { isSRGB: false, maxAniso }),
  };
}

function buildGrassMaps(size, maxAniso) {
  const height = new Float32Array(size * size);
  const albedo = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const patch = tileableFbm2D(u, v, 5, 3, 0.55, 131);
      // Crisp directional turf blade tufts
      const bladeA = tileableRidged2D(u * 1.4, v * 0.7, 16, 2, 0.52, 167);
      const bladeB = tileableRidged2D(u * 0.8 + 0.31, v * 1.5 + 0.19, 20, 2, 0.48, 223);
      const speck = (hash2(x, y, 541) - 0.5) * 0.22;
      const hVal = clamp(0.42 + patch * 0.24 + (bladeA + bladeB) * 0.28 + speck, 0, 1);
      const idx = y * size + x;
      height[idx] = hVal;

      const lum = clamp(0.32 + hVal * 0.76, 0.18, 1.0);
      const o = idx * 4;
      albedo[o] = Math.round(clamp(lum * (0.86 + patch * 0.12), 0, 1) * 255);
      albedo[o + 1] = Math.round(clamp(lum * 1.08, 0, 1) * 255);
      albedo[o + 2] = Math.round(clamp(lum * 0.76, 0, 1) * 255);
      albedo[o + 3] = 255;
    }
  }
  const nrmData = createNormalMapFromHeight(height, size, 2.0);
  return {
    albedo: createDataTex(albedo, size, { isSRGB: true, maxAniso }),
    normal: createDataTex(nrmData, size, { isSRGB: false, maxAniso }),
  };
}

function buildRockMaps(size, maxAniso) {
  const height = new Float32Array(size * size);
  const albedo = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Layered sedimentary/slate strata + jagged cracks
      const warp = tileableFbm2D(u, v, 3, 2, 0.5, 311) * 0.14;
      const strata = Math.sin((v + warp) * Math.PI * 10) * 0.5 + 0.5;
      const crack = tileableRidged2D(u, v + warp * 0.5, 6, 3, 0.54, 349);
      const grit = tileableFbm2D(u, v, 14, 2, 0.5, 389);
      const hVal = clamp(0.28 + strata * 0.24 + crack * 0.36 + grit * 0.16, 0, 1);
      const idx = y * size + x;
      height[idx] = hVal;

      // Crisp dark crevices and mineral highlights
      const crevice = smoothstep(0.26, 0.72, crack);
      const lum = clamp(0.48 + hVal * 0.42 + crevice * 0.14, 0.30, 1.0);
      const o = idx * 4;
      albedo[o] = Math.round(clamp(lum * 0.99, 0, 1) * 255);
      albedo[o + 1] = Math.round(clamp(lum * 0.99, 0, 1) * 255);
      albedo[o + 2] = Math.round(clamp(lum * 1.02, 0, 1) * 255);
      albedo[o + 3] = 255;
    }
  }
  const nrmData = createNormalMapFromHeight(height, size, 3.1);
  return {
    albedo: createDataTex(albedo, size, { isSRGB: true, maxAniso }),
    normal: createDataTex(nrmData, size, { isSRGB: false, maxAniso }),
  };
}

function buildBarkMaps(size, maxAniso) {
  const height = new Float32Array(size * size);
  const albedo = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Vertically elongated furrowed conifer bark plates
      const warpU = tileableFbm2D(u, v, 3, 2, 0.5, 601) * 0.06;
      const furrow = tileableRidged2D(u + warpU, v, 10, 3, 0.52, 643);
      const verticalPlate = Math.sin((u + warpU * 1.4) * Math.PI * 16) * 0.5 + 0.5;
      const fine = (hash2(x, Math.floor(y * 0.5), 677) - 0.5) * 0.10;
      const hVal = clamp(0.18 + furrow * 0.46 + verticalPlate * 0.30 + fine, 0, 1);
      const idx = y * size + x;
      height[idx] = hVal;

      // Subtle bark multiplier (keeps vertex color rich warm-umber while etching deep grooves)
      const groove = smoothstep(0.20, 0.78, hVal);
      const r = lerp(0.40, 1.04, groove);
      const g = lerp(0.35, 0.96, groove);
      const b = lerp(0.30, 0.88, groove);
      const o = idx * 4;
      albedo[o] = Math.round(clamp(r, 0, 1) * 255);
      albedo[o + 1] = Math.round(clamp(g, 0, 1) * 255);
      albedo[o + 2] = Math.round(clamp(b, 0, 1) * 255);
      albedo[o + 3] = 255;
    }
  }
  const nrmData = createNormalMapFromHeight(height, size, 3.4);
  return {
    albedo: createDataTex(albedo, size, { isSRGB: true, maxAniso }),
    normal: createDataTex(nrmData, size, { isSRGB: false, maxAniso }),
  };
}

function buildFoliageMaps(size, maxAniso) {
  const height = new Float32Array(size * size);
  const albedo = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Clustered conifer needle rosettes / layered leaf sprays
      const clA = tileableRidged2D(u, v, 8, 3, 0.55, 811);
      const clB = tileableFbm2D(u + 0.17, v + 0.29, 14, 2, 0.55, 859);
      const radial = tileableRidged2D(u * 2.0, v * 2.0, 10, 2, 0.5, 887);
      const hVal = clamp(0.26 + clA * 0.36 + (clB * 0.5 + 0.5) * 0.24 + radial * 0.18, 0, 1);
      const idx = y * size + x;
      height[idx] = hVal;

      // High-contrast crisp sunlit needle tips vs deep tucked pocket gaps
      const tip = smoothstep(0.24, 0.82, hVal);
      const lum = lerp(0.30, 1.10, tip);
      const o = idx * 4;
      albedo[o] = Math.round(clamp(lum * 0.86, 0, 1) * 255);
      albedo[o + 1] = Math.round(clamp(lum * 1.04, 0, 1) * 255);
      albedo[o + 2] = Math.round(clamp(lum * 0.78, 0, 1) * 255);
      albedo[o + 3] = 255;
    }
  }
  const nrmData = createNormalMapFromHeight(height, size, 2.2);
  return {
    albedo: createDataTex(albedo, size, { isSRGB: true, maxAniso }),
    normal: createDataTex(nrmData, size, { isSRGB: false, maxAniso }),
  };
}

function buildTireTreadMaps(maxAniso) {
  const w = 256;
  const h = 128;
  const height = new Float32Array(w * h);
  const albedo = new Uint8Array(w * h * 4);
  const rough = new Uint8Array(w * h * 4);

  for (let y = 0; y < h; y++) {
    const v = y / h;
    // Sidewall margins vs center tread belt
    const inBelt = Math.abs(v - 0.5) < 0.42;
    const centerGroove = Math.abs(v - 0.5) < 0.04;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const chev = (u * 12 + Math.abs(v - 0.5) * 2.2) % 1;
      const lugOn = inBelt && !centerGroove && chev < 0.62;
      const shoulderLug = !inBelt && Math.abs(v - 0.5) < 0.47 && ((u * 24) % 1) < 0.48;
      const grain = (hash2(x, y, 991) - 0.5) * 0.08;
      const hVal = clamp((lugOn ? 0.85 : shoulderLug ? 0.62 : 0.14) + grain, 0, 1);
      const idx = y * w + x;
      height[idx] = hVal;

      const shade = lugOn ? 0.17 : shoulderLug ? 0.13 : 0.08;
      const dusty = (lugOn ? 0.015 : 0.035) * (0.5 + grain * 4);
      const o = idx * 4;
      albedo[o] = Math.round(clamp(shade + dusty * 1.15, 0, 1) * 255);
      albedo[o + 1] = Math.round(clamp(shade + dusty * 0.95, 0, 1) * 255);
      albedo[o + 2] = Math.round(clamp(shade + dusty * 0.72, 0, 1) * 255);
      albedo[o + 3] = 255;

      // Rubber lugs slightly smoother from rolling contact; grooves dusty & dead matte
      const rVal = lugOn ? 0.78 : 0.94;
      const rb = Math.round(rVal * 255);
      rough[o] = rb;
      rough[o + 1] = rb;
      rough[o + 2] = rb;
      rough[o + 3] = 255;
    }
  }
  const nrmData = new Uint8Array(w * h * 4);
  const idxAt = (x, y) => Math.max(0, Math.min(h - 1, y)) * w + ((x + w) % w);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (height[idxAt(x + 1, y)] - height[idxAt(x - 1, y)]) * 3.8;
      const dy = (height[idxAt(x, y + 1)] - height[idxAt(x, y - 1)]) * 3.8;
      const inv = 1 / Math.hypot(dx, dy, 1);
      const o = (y * w + x) * 4;
      nrmData[o] = Math.round(((-dx * inv) * 0.5 + 0.5) * 255);
      nrmData[o + 1] = Math.round(((-dy * inv) * 0.5 + 0.5) * 255);
      nrmData[o + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      nrmData[o + 3] = 255;
    }
  }
  return {
    albedo: createDataTex(albedo, w, { isSRGB: true, maxAniso, height: h }),
    normal: createDataTex(nrmData, w, { isSRGB: false, maxAniso, height: h }),
    roughness: createDataTex(rough, w, { isSRGB: false, maxAniso, height: h }),
  };
}

function buildMetalFlakeNormalMap(size = 128, maxAniso = 4) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const a = hash2(x, y, 1201) * Math.PI * 2;
      const tilt = hash2(x, y, 1237) * 0.22;
      const nx = Math.cos(a) * tilt;
      const ny = Math.sin(a) * tilt;
      const nz = Math.sqrt(Math.max(0.1, 1 - nx * nx - ny * ny));
      const o = (y * size + x) * 4;
      data[o] = Math.round((nx * 0.5 + 0.5) * 255);
      data[o + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[o + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[o + 3] = 255;
    }
  }
  const tex = createDataTex(data, size, { isSRGB: false, maxAniso });
  tex.repeat.set(8, 8);
  return tex;
}

function buildGrilleMaps(maxAniso = 4) {
  const w = 128;
  const h = 64;
  const height = new Float32Array(w * h);
  const albedo = new Uint8Array(w * h * 4);
  const cellX = 16;
  const cellY = 12;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const row = Math.floor(y / cellY);
      const lx = ((x + (row % 2 ? cellX * 0.5 : 0)) % cellX) / cellX - 0.5;
      const ly = ((y % cellY) / cellY) - 0.5;
      const d = Math.abs(lx) + Math.abs(ly);
      const isWire = d > 0.34;
      const idx = y * w + x;
      height[idx] = isWire ? 0.92 : 0.06;
      const o = idx * 4;
      const col = isWire ? 62 : 12;
      albedo[o] = col;
      albedo[o + 1] = col + (isWire ? 4 : 1);
      albedo[o + 2] = col + (isWire ? 10 : 3);
      albedo[o + 3] = 255;
    }
  }
  const nrmData = new Uint8Array(w * h * 4);
  const idxAt = (x, y) => ((y + h) % h) * w + ((x + w) % w);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (height[idxAt(x + 1, y)] - height[idxAt(x - 1, y)]) * 3.0;
      const dy = (height[idxAt(x, y + 1)] - height[idxAt(x, y - 1)]) * 3.0;
      const inv = 1 / Math.hypot(dx, dy, 1);
      const o = (y * w + x) * 4;
      nrmData[o] = Math.round(((-dx * inv) * 0.5 + 0.5) * 255);
      nrmData[o + 1] = Math.round(((-dy * inv) * 0.5 + 0.5) * 255);
      nrmData[o + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      nrmData[o + 3] = 255;
    }
  }
  return {
    albedo: createDataTex(albedo, w, { isSRGB: true, maxAniso, height: h }),
    normal: createDataTex(nrmData, w, { isSRGB: false, maxAniso, height: h }),
  };
}

/**
 * Returns singleton procedural PBR texture bundle (returns null safely in Node headless tests).
 */
export function getSharedPbrTextures({ isMobile = false, isLowEnd = false, maxAniso = 4 } = {}) {
  if (typeof document === 'undefined' && typeof Uint8Array === 'undefined') return null;
  if (_texCache) return _texCache;
  const size = isLowEnd ? 128 : (isMobile ? 256 : 256);
  const aniso = Math.min(maxAniso || 4, isLowEnd ? 2 : (isMobile ? 4 : 8));
  _texCache = {
    dirt: buildDirtMaps(size, aniso),
    grass: buildGrassMaps(size, aniso),
    rock: buildRockMaps(size, aniso),
    bark: buildBarkMaps(size, aniso),
    foliage: buildFoliageMaps(size, aniso),
    tireTread: buildTireTreadMaps(aniso),
    metalFlake: buildMetalFlakeNormalMap(128, aniso),
    grille: buildGrilleMaps(aniso),
  };
  return _texCache;
}

/**
 * Generates deterministic box/cylindrical UVs for procedural geometries that have none
 * (organic trunks, pine crowns, ferns, grass clumps, shrubs, rocks).
 */
export function ensureBoxUVs(geo, scale = 0.5) {
  if (!geo || !geo.attributes || !geo.attributes.position) return geo;
  if (geo.attributes.uv && geo.attributes.uv.count === geo.attributes.position.count) return geo;
  if (!geo.attributes.normal) geo.computeVertexNormals();
  const pos = geo.attributes.position;
  const nrm = geo.attributes.normal;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ax = Math.abs(nrm.getX(i));
    const ay = Math.abs(nrm.getY(i));
    const az = Math.abs(nrm.getZ(i));
    let u = 0;
    let v = 0;
    if (ay >= ax && ay >= az) {
      u = x * scale;
      v = z * scale;
    } else if (ax >= az) {
      u = z * scale;
      v = y * scale;
    } else {
      u = x * scale;
      v = y * scale;
    }
    uvs[i * 2] = u;
    uvs[i * 2 + 1] = v;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return geo;
}

/**
 * Generates seamless cylindrical bark UVs (u around trunk circumference, v along height)
 * so vertical bark furrows align naturally up every tree trunk and fallen log.
 */
export function ensureCylindricalUVs(geo, repeatU = 2.0, repeatV = 0.35) {
  if (!geo || !geo.attributes || !geo.attributes.position) return geo;
  const pos = geo.attributes.position;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const angle = Math.atan2(z, x) / (Math.PI * 2) + 0.5;
    uvs[i * 2] = angle * repeatU;
    uvs[i * 2 + 1] = y * repeatV;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return geo;
}

/**
 * Single-pass mobile PBR biome terrain material (Three.js r128 safe).
 * Blends packed gravel/dirt, meadow grass tufts, fractured slope slate, and wet
 * riverbank mud sheen in world space while preserving existing vertex color road
 * curves, baked tree shadows, and contact AO.
 */
export function createBiomeTerrainMaterial({
  waterLevel = -1.25,
  maxAniso = 4,
  isMobile = false,
  isLowEnd = false,
} = {}) {
  const pack = getSharedPbrTextures({ isMobile, isLowEnd, maxAniso });
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.90,
    metalness: 0.0,
    envMapIntensity: 0.44,
  });

  if (!pack || isLowEnd) {
    if (pack) {
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uDirtMap = { value: pack.dirt.albedo };
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vKmWorldPos;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvKmWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform sampler2D uDirtMap;\nvarying vec3 vKmWorldPos;')
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
vec3 tCol = texture2D(uDirtMap, vKmWorldPos.xz * 0.14).rgb;
diffuseColor.rgb *= mix(vec3(1.0), tCol * 1.20, 0.58);`
          );
      };
      mat.customProgramCacheKey = () => 'km-biome-terrain-low';
    }
    return mat;
  }

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uDirtMap = { value: pack.dirt.albedo };
    shader.uniforms.uGrassMap = { value: pack.grass.albedo };
    shader.uniforms.uRockMap = { value: pack.rock.albedo };
    shader.uniforms.uWaterY = { value: waterLevel };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vKmWorldPos;
varying vec3 vKmWorldNrm;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vKmWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vKmWorldNrm = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform sampler2D uDirtMap;
uniform sampler2D uGrassMap;
uniform sampler2D uRockMap;
uniform float uWaterY;
varying vec3 vKmWorldPos;
varying vec3 vKmWorldNrm;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
vec2 kmUvA = vKmWorldPos.xz * 0.34;
vec2 kmUvB = (mat2(0.80, -0.60, 0.60, 0.80) * vKmWorldPos.xz) * 0.088;
float kmDist = length(cameraPosition - vKmWorldPos);
float kmDetailFade = 1.0 - smoothstep(105.0, 270.0, kmDist);

// Infer grass vs packed dirt/road cleanly from painted vertex hue
float kmGreenBias = clamp((diffuseColor.g - max(diffuseColor.r, diffuseColor.b) * 0.88) * 6.0, 0.0, 1.0);
float kmSlopeMask = smoothstep(0.87, 0.65, vKmWorldNrm.y);

vec3 kmDirt = mix(
  texture2D(uDirtMap, kmUvA).rgb,
  texture2D(uDirtMap, kmUvB).rgb,
  0.38
);
vec3 kmGrass = mix(
  texture2D(uGrassMap, kmUvA * 1.15).rgb,
  texture2D(uGrassMap, kmUvB * 1.05).rgb,
  0.40
);
vec2 kmRockUv = abs(vKmWorldNrm.x) > abs(vKmWorldNrm.z)
  ? vKmWorldPos.zy * 0.14
  : vKmWorldPos.xy * 0.14;
vec3 kmRock = texture2D(uRockMap, mix(kmUvA * 0.65, kmRockUv, kmSlopeMask)).rgb;

vec3 kmDetail = mix(kmDirt, kmGrass, kmGreenBias);
kmDetail = mix(kmDetail, kmRock, kmSlopeMask);
// Decode sRGB-packed detail data to linear space so dark gravel crevices & turf gaps pop sharply
kmDetail = pow(max(kmDetail, vec3(0.02)), vec3(2.15));

// Grounding gamma & rich alpine saturation (prevents pale washed-out pastel look)
float kmLuma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
diffuseColor.rgb = mix(vec3(kmLuma), diffuseColor.rgb, 1.28) * vec3(0.74, 0.76, 0.70);
// Earthier warm rally gravel tint on roads, deeper lush emerald on meadows
diffuseColor.rgb = mix(diffuseColor.rgb * vec3(1.06, 0.86, 0.64), diffuseColor.rgb * vec3(0.82, 1.06, 0.72), kmGreenBias);

// High-frequency crisp albedo grain preserving baked vertex-color roads & tree AO
float kmMixAmt = mix(0.55, 0.96, kmDetailFade);
vec3 kmGain = clamp(kmDetail * 2.15 + 0.12, vec3(0.28), vec3(1.48));
diffuseColor.rgb *= mix(vec3(1.0), kmGain, kmMixAmt);

// Crisp stratified slate tint on steep cliff faces so ridges pop cleanly
vec3 kmRockLin = pow(max(kmRock, vec3(0.02)), vec3(2.0));
float kmCliffBoost = kmSlopeMask * 0.48;
diffuseColor.rgb = mix(diffuseColor.rgb, kmRockLin * vec3(0.46, 0.44, 0.41), kmCliffBoost);

// Rich damp soil darkening right at water shoreline
float kmWetBand = 1.0 - smoothstep(uWaterY + 0.05, uWaterY + 1.45, vKmWorldPos.y);
diffuseColor.rgb *= mix(1.0, 0.50, kmWetBand);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
float kmSlopeR = smoothstep(0.86, 0.66, vKmWorldNrm.y);
float kmWetR = 1.0 - smoothstep(uWaterY + 0.05, uWaterY + 1.35, vKmWorldPos.y);
// Matte turf/gravel (0.91), crisper stone strata (0.72), glossy wet shoreline mud (0.24)
roughnessFactor = mix(0.91, 0.72, kmSlopeR);
roughnessFactor = mix(roughnessFactor, 0.24, kmWetR * 0.88);`
      );
  };
  mat.customProgramCacheKey = () => `km-biome-terrain-${waterLevel.toFixed(2)}`;
  return mat;
}

/**
 * Furrowed conifer bark PBR material for tree trunks & fallen logs.
 */
export function createBarkPbrMaterial({ maxAniso = 4, isMobile = false, isLowEnd = false, color = 0xffffff, vertexColors = true } = {}) {
  const pack = getSharedPbrTextures({ isMobile, isLowEnd, maxAniso });
  const mat = new THREE.MeshStandardMaterial({
    color,
    vertexColors,
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.30,
  });
  if (pack) {
    mat.map = pack.bark.albedo;
    if (!isLowEnd) {
      mat.normalMap = pack.bark.normal;
      mat.normalScale = new THREE.Vector2(1.15, 1.15);
    }
  }
  return mat;
}

/**
 * Fractured granite/slate boulder PBR material.
 */
export function createRockPbrMaterial({
  maxAniso = 4,
  isMobile = false,
  isLowEnd = false,
  color = 0xffffff,
  vertexColors = true,
  flatShading = false,
  roughness = 0.82,
  envMapIntensity = 0.44,
} = {}) {
  const pack = getSharedPbrTextures({ isMobile, isLowEnd, maxAniso });
  const mat = new THREE.MeshStandardMaterial({
    color,
    vertexColors,
    flatShading,
    roughness,
    metalness: 0.02,
    envMapIntensity,
  });
  if (pack) {
    mat.map = pack.rock.albedo;
    if (!isLowEnd) {
      mat.normalMap = pack.rock.normal;
      mat.normalScale = new THREE.Vector2(0.92, 0.92);
    }
  }
  return mat;
}

/**
 * Crisp organic foliage PBR material for pine crowns, ferns, shrubs, and meadow grass.
 * Includes r128-safe soft upward normal lift (prevents harsh dark undersides) and optional
 * lightweight root-pinned GPU vertex wind sway.
 */
export function createFoliagePbrMaterial({
  maxAniso = 4,
  isMobile = false,
  isLowEnd = false,
  color = 0xffffff,
  vertexColors = true,
  roughness = 0.72,
  envMapIntensity = 0.48,
  windStrength = 0.0,
  windTimeUniform = null,
  upBlend = 0.42,
  side = THREE.FrontSide,
  useDetailMap = true,
} = {}) {
  const pack = getSharedPbrTextures({ isMobile, isLowEnd, maxAniso });
  const mat = new THREE.MeshStandardMaterial({
    color,
    vertexColors,
    roughness,
    metalness: 0.0,
    envMapIntensity,
    side,
  });
  if (pack && useDetailMap) {
    mat.map = pack.foliage.albedo;
    if (!isLowEnd) {
      mat.normalMap = pack.foliage.normal;
      mat.normalScale = new THREE.Vector2(0.55, 0.55);
    }
  }

  const hasWind = windStrength > 0.001 && windTimeUniform !== null;
  if (hasWind || upBlend > 0.01) {
    mat.onBeforeCompile = (shader) => {
      if (hasWind) {
        shader.uniforms.uWindTime = windTimeUniform;
        shader.uniforms.uWindStrength = { value: windStrength };
        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            `#include <common>
uniform float uWindTime;
uniform float uWindStrength;`
          )
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
float kmPin = clamp(transformed.y * 0.85, 0.0, 1.4);
kmPin = kmPin * kmPin;
float kmPhase = uWindTime * 1.65;
#ifdef USE_INSTANCING
  kmPhase += instanceMatrix[3][0] * 0.17 + instanceMatrix[3][2] * 0.21;
#else
  kmPhase += modelMatrix[3][0] * 0.17 + modelMatrix[3][2] * 0.21;
#endif
transformed.x += sin(kmPhase) * uWindStrength * kmPin;
transformed.z += cos(kmPhase * 0.78 + 1.2) * uWindStrength * 0.65 * kmPin;`
          );
      }

      if (upBlend > 0.01) {
        shader.uniforms.uUpBlend = { value: upBlend };
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vKmViewUp;')
          .replace(
            '#include <beginnormal_vertex>',
            '#include <beginnormal_vertex>\nvKmViewUp = normalize( (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz );'
          );
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform float uUpBlend;\nvarying vec3 vKmViewUp;')
          .replace(
            '#include <normal_fragment_begin>',
            `#include <normal_fragment_begin>
normal = normalize(mix(normal, normalize(vKmViewUp), uUpBlend));`
          );
      }
    };
    mat.customProgramCacheKey = () => `km-foliage-${hasWind ? windStrength.toFixed(3) : '0'}-${upBlend.toFixed(2)}`;
  }
  return mat;
}
