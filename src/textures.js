/**
 * Procedural seamless texture, normal-map & physically calibrated PBR roughness-map
 * library for Kashmir Rally (Three.js r128 compatible, zero external files).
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
  blendNormals,
  invertRoughnessToSpecular,
} from './noise.js';

function configureRepeat(tex, rx = 1, ry = 1, maxAniso = 4) {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.anisotropy = Math.min(maxAniso, 8);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

function makeTex(bytes, size, rx, ry, maxAniso) {
  return configureRepeat(new THREE.DataTexture(bytes, size, size, THREE.RGBAFormat), rx, ry, maxAniso);
}

function makeNormalDataTexture(heightField, size, strength, rx, ry, maxAniso) {
  return makeTex(createNormalMapFromHeight(heightField, size, strength), size, rx, ry, maxAniso);
}

function writeGray(buf, idx, val) {
  const b = Math.round(clamp(val, 0, 1) * 255);
  buf[idx] = b;
  buf[idx + 1] = b;
  buf[idx + 2] = b;
  buf[idx + 3] = 255;
}

/** Dual-scale turf + soil micro-relief albedo, normal & high-contrast roughness maps (512x512). */
export function createTerrainTextures(maxAniso = 4) {
  const size = 512;
  const macroH = new Float32Array(size * size);
  const microH = new Float32Array(size * size);
  const albedo = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const ao = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const macro = tileableFbm2D(u, v, 3, 3, 0.48, 17);
      const ridge = tileableRidged2D(u, v, 8, 3, 0.5, 43);
      const turf = tileableFbm2D(u, v, 28, 3, 0.58, 89);
      const pebble = hash2(x, y, 313) * 2 - 1;

      macroH[y * size + x] = macro * 0.55 + (ridge - 0.5) * 0.45;
      microH[y * size + x] = turf * 0.72 + pebble * 0.28;

      const shade = clamp(0.93 + macro * 0.045 + (ridge - 0.5) * 0.045 + turf * 0.055 + pebble * 0.025, 0.78, 1.0);
      const warmShift = turf * 0.015 + macro * 0.01;
      const o = (y * size + x) * 4;
      albedo[o] = Math.round(clamp(shade + warmShift, 0, 1) * 255);
      albedo[o + 1] = Math.round(clamp(shade + warmShift * 0.35, 0, 1) * 255);
      albedo[o + 2] = Math.round(clamp(shade - warmShift * 0.45, 0, 1) * 255);
      albedo[o + 3] = 255;

      // Velvety matte turf (0.86-0.98) contrasting smooth damp rock ridges/pebbles (0.54-0.72)
      const smoothPatch = smoothstep((ridge - 0.62) / 0.28);
      writeGray(rough, o, lerp(0.91 + turf * 0.06 + pebble * 0.03, 0.56 + pebble * 0.06, smoothPatch));
      // Micro-cavity AO darkening in soil hollows and dense turf crevices
      writeGray(ao, o, clamp(0.84 + macro * 0.12 + turf * 0.14 + (ridge - 0.5) * 0.14, 0.46, 1.0));
    }
  }

  const baseN = createNormalMapFromHeight(macroH, size, 1.4);
  const detailN = createNormalMapFromHeight(microH, size, 1.75);
  return {
    map: makeTex(albedo, size, 48, 48, maxAniso),
    normalMap: makeTex(blendNormals(baseN, detailN, 0.78), size, 48, 48, maxAniso),
    roughnessMap: makeTex(rough, size, 48, 48, maxAniso),
    aoMap: makeTex(ao, size, 48, 48, maxAniso),
  };
}

/** Realistic mountain gravel road with damp twin tire ruts, dusty center crown & earthy dry verge (512x512). */
export function createRoadTextures(maxAniso = 4) {
  const size = 512;
  const macroH = new Float32Array(size * size);
  const detailH = new Float32Array(size * size);
  const albedo = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const ao = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const rutL = Math.exp(-Math.pow((u - 0.30) / 0.11, 2));
      const rutR = Math.exp(-Math.pow((u - 0.70) / 0.11, 2));
      const rut = clamp(rutL + rutR, 0, 1);
      const centerCrown = Math.exp(-Math.pow((u - 0.5) / 0.14, 2));
      const edgeDist = Math.abs(u - 0.5) * 2;
      const edge = Math.pow(edgeDist, 2.1);

      const n1 = tileableFbm2D(u, v, 4, 3, 0.5, 131);
      const n2 = tileableFbm2D(u, v, 18, 3, 0.56, 257);
      const stone = tileableRidged2D(u, v, 30, 2, 0.54, 409);
      const fineGravel = tileableFbm2D(u, v, 44, 2, 0.6, 541);
      const speck = hash2(x, y, 521) * 2 - 1;

      const chevronL = Math.sin((v * 28 + Math.abs(u - 0.30) * 16) * Math.PI * 2) * 0.5 + 0.5;
      const chevronR = Math.sin((v * 28 + Math.abs(u - 0.70) * 16) * Math.PI * 2) * 0.5 + 0.5;
      const tread = (chevronL * rutL + chevronR * rutR) * 0.14;

      macroH[y * size + x] = -rut * 0.36 + centerCrown * 0.14 + edge * 0.08 + n1 * 0.12 - tread * 0.22;
      detailH[y * size + x] = n2 * 0.34 + (stone - 0.5) * 0.58 + (fineGravel - 0.5) * 0.32 + speck * 0.16 - tread * 0.28;

      // Desaturated mountain soil & slate gravel (damp dark ruts, warm dusty crown, earthy dry verge)
      const rBase = lerp(0.51, 0.31, rut) + centerCrown * 0.055;
      const gBase = lerp(0.45, 0.27, rut) + centerCrown * 0.045;
      const bBase = lerp(0.36, 0.22, rut) + centerCrown * 0.032;

      const pebbleHi = smoothstep((stone - 0.70) / 0.2);
      const darkPebble = smoothstep((0.28 - fineGravel) / 0.18);
      const grain = n1 * 0.04 + n2 * 0.045 + (stone - 0.5) * 0.05 + speck * 0.024 - tread * 0.035;

      // Earthy gravel shoulder blend (never bright green so intersecting roads look natural!)
      const verge = smoothstep((edgeDist + n1 * 0.07 - 0.74) / 0.26);
      const rMix = lerp(rBase + grain + pebbleHi * 0.1 - darkPebble * 0.07, 0.42 + n2 * 0.04, verge * 0.7);
      const gMix = lerp(gBase + grain * 0.92 + pebbleHi * 0.09 - darkPebble * 0.065, 0.38 + n2 * 0.04, verge * 0.7);
      const bMix = lerp(bBase + grain * 0.8 + pebbleHi * 0.085 - darkPebble * 0.055, 0.29 + n2 * 0.03, verge * 0.7);

      const alphaEdge = 1 - smoothstep((edgeDist + n1 * 0.08 - 0.80) / 0.20);

      const o = (y * size + x) * 4;
      albedo[o] = Math.round(clamp(rMix, 0, 1) * 255);
      albedo[o + 1] = Math.round(clamp(gMix, 0, 1) * 255);
      albedo[o + 2] = Math.round(clamp(bMix, 0, 1) * 255);
      albedo[o + 3] = Math.round(clamp(alphaEdge, 0, 1) * 255);

      // Damp compacted ruts (0.38-0.52), polished pebbles (0.36-0.48), dusty gravel crown (0.86-0.96)
      const baseR = lerp(0.88 + edge * 0.08 + centerCrown * 0.04, 0.42, rut) + n2 * 0.06 - tread * 0.06;
      writeGray(rough, o, lerp(baseR, 0.38, pebbleHi * 0.72));
      writeGray(ao, o, clamp(0.95 - rut * 0.30 - tread * 0.40 + centerCrown * 0.03 + n2 * 0.07 - darkPebble * 0.14, 0.38, 1.0));
    }
  }

  const baseN = createNormalMapFromHeight(macroH, size, 2.05);
  const detailN = createNormalMapFromHeight(detailH, size, 2.45);
  return {
    map: makeTex(albedo, size, 1, 1, maxAniso),
    normalMap: makeTex(blendNormals(baseN, detailN, 0.78), size, 1, 1, maxAniso),
    roughnessMap: makeTex(rough, size, 1, 1, maxAniso),
    aoMap: makeTex(ao, size, 1, 1, maxAniso),
  };
}

/** Multi-octave water ripple maps with roughness + matching specular intensity map (512x512). */
export function createWaterTextures(maxAniso = 4) {
  const size = 512;
  const swellH = new Float32Array(size * size);
  const chopH = new Float32Array(size * size);
  const albedo = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const w1 = Math.sin((u * 4 + v * 2) * Math.PI * 2) * 0.14;
      const w2 = Math.sin((u * -3 + v * 5) * Math.PI * 2) * 0.1;
      const swell = tileableFbm2D(u, v, 3, 3, 0.5, 601) + w1 + w2;
      const chop = tileableFbm2D(u + swell * 0.04, v - swell * 0.04, 12, 3, 0.52, 733);
      const fine = tileableRidged2D(u, v, 14, 2, 0.5, 811);

      swellH[y * size + x] = swell * 0.6 + (1 - fine) * 0.35;
      chopH[y * size + x] = chop * 0.65 + (1 - fine) * 0.45;

      const caustic = smoothstep((fine - 0.62) / 0.28);
      const o = (y * size + x) * 4;
      albedo[o] = Math.round(clamp(0.15 + swell * 0.04 + caustic * 0.15, 0, 1) * 255);
      albedo[o + 1] = Math.round(clamp(0.54 + swell * 0.07 + chop * 0.05 + caustic * 0.18, 0, 1) * 255);
      albedo[o + 2] = Math.round(clamp(0.64 + swell * 0.06 + caustic * 0.16, 0, 1) * 255);
      albedo[o + 3] = 255;

      // Mirror-smooth open water swells (0.08-0.22) vs churned matte foam crests (0.65-0.80)
      writeGray(rough, o, lerp(0.10 + Math.abs(chop) * 0.12, 0.72, caustic * 0.85));
    }
  }

  const baseN = createNormalMapFromHeight(swellH, size, 1.9);
  const detailN = createNormalMapFromHeight(chopH, size, 2.2);
  const specBytes = invertRoughnessToSpecular(rough);
  return {
    map: makeTex(albedo, size, 28, 28, maxAniso),
    normalMap: makeTex(blendNormals(baseN, detailN, 0.72), size, 34, 34, maxAniso),
    roughnessMap: makeTex(rough, size, 28, 28, maxAniso),
    specularMap: makeTex(specBytes, size, 28, 28, maxAniso),
  };
}

/** Fractured Himalayan granite/slate rock albedo, normal & mineral roughness maps (256x256). */
export function createRockTextures(maxAniso = 4) {
  const size = 256;
  const macroH = new Float32Array(size * size);
  const microH = new Float32Array(size * size);
  const albedo = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const ao = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const warp = tileableFbm2D(u, v, 3, 3, 0.5, 911);
      const strata = Math.sin((v * 8 + warp * 1.4) * Math.PI * 2) * 0.5 + 0.5;
      const crack = tileableRidged2D(u + warp * 0.08, v, 5, 3, 0.5, 997);
      const grain = tileableFbm2D(u, v, 20, 3, 0.56, 1021);
      const speck = hash2(x, y, 1091) * 2 - 1;

      macroH[y * size + x] = strata * 0.35 + crack * 0.65;
      microH[y * size + x] = grain * 0.7 + speck * 0.3;

      const crevice = smoothstep((0.45 - crack) / 0.35);
      const lichen = smoothstep((grain - 0.35) / 0.35) * 0.08;
      const lum = clamp(0.84 + strata * 0.1 + grain * 0.09 - crevice * 0.28 + speck * 0.04, 0.44, 1.0);

      const o = (y * size + x) * 4;
      albedo[o] = Math.round(clamp(lum - lichen * 0.4, 0, 1) * 255);
      albedo[o + 1] = Math.round(clamp(lum + lichen * 0.45, 0, 1) * 255);
      albedo[o + 2] = Math.round(clamp(lum - lichen * 0.5 - strata * 0.02, 0, 1) * 255);
      albedo[o + 3] = 255;

      // Dusty cracks/lichen are very matte (0.94-0.99); cleaved quartz/slate flecks glint (0.48-0.68)
      const mica = smoothstep((speck - 0.65) / 0.35) * 0.24;
      writeGray(rough, o, lerp(0.76 - strata * 0.14 - mica, 0.97, Math.max(crevice, lichen * 6)));
      // Deep slate crack ambient occlusion
      writeGray(ao, o, clamp(1.0 - crevice * 0.68 + grain * 0.08 - (1 - strata) * 0.12, 0.25, 1.0));
    }
  }

  const baseN = createNormalMapFromHeight(macroH, size, 3.0);
  const detailN = createNormalMapFromHeight(microH, size, 1.9);
  return {
    map: makeTex(albedo, size, 1.5, 1.5, maxAniso),
    normalMap: makeTex(blendNormals(baseN, detailN, 0.68), size, 1.5, 1.5, maxAniso),
    roughnessMap: makeTex(rough, size, 1.5, 1.5, maxAniso),
    aoMap: makeTex(ao, size, 1.5, 1.5, maxAniso),
  };
}

/** Leaf-cluster & pine-needle albedo, normal & waxy cuticle roughness maps (256x256). */
export function createFoliageTextures(maxAniso = 4) {
  const size = 256;
  const height = new Float32Array(size * size);
  const albedo = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const ao = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const cluster = tileableFbm2D(u, v, 6, 3, 0.55, 1213);
      const leaf = tileableRidged2D(u, v, 16, 3, 0.52, 1301);
      const speck = hash2(x, y, 1373) * 2 - 1;
      height[y * size + x] = cluster * 0.42 + leaf * 0.48 + speck * 0.1;

      const shade = clamp(0.86 + cluster * 0.12 + (leaf - 0.5) * 0.16 + speck * 0.05, 0.62, 1.0);
      const o = (y * size + x) * 4;
      albedo[o] = Math.round(clamp(shade * 0.96, 0, 1) * 255);
      albedo[o + 1] = Math.round(clamp(shade * 1.02, 0, 1) * 255);
      albedo[o + 2] = Math.round(clamp(shade * 0.91, 0, 1) * 255);
      albedo[o + 3] = 255;

      // Waxy sunlit leaf faces (0.56-0.70) vs matte shadowed inner clusters (0.86-0.96)
      writeGray(rough, o, lerp(0.92, 0.58 + speck * 0.05, smoothstep((leaf - 0.35) / 0.45)));
      // Deep inner canopy cluster occlusion
      writeGray(ao, o, clamp(0.46 + leaf * 0.36 + cluster * 0.18, 0.34, 1.0));
    }
  }
  return {
    map: makeTex(albedo, size, 2, 2, maxAniso),
    normalMap: makeNormalDataTexture(height, size, 2.2, 2, 2, maxAniso),
    roughnessMap: makeTex(rough, size, 2, 2, maxAniso),
    aoMap: makeTex(ao, size, 2, 2, maxAniso),
  };
}

/** Timber/cedar-plank albedo, normal & satin-grain vs dry-seam roughness maps (256x256). */
export function createWoodTextures(maxAniso = 4) {
  const size = 256;
  const macroH = new Float32Array(size * size);
  const microH = new Float32Array(size * size);
  const albedo = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const ao = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const warp = tileableFbm2D(u, v, 2, 2, 0.45, 1451);
      const plankPos = (v * 6) % 1;
      const plankSeam = smoothstep(Math.min(plankPos, 1 - plankPos) / 0.06);
      const fiber = tileableFbm2D(u, v * 0.5, 16, 3, 0.52, 1523);
      const grain = Math.sin((v * 24 + warp * 0.65) * Math.PI * 2) * 0.5 + 0.5;
      const plankVar = hash2(0, Math.floor(v * 6), 1597) * 0.08 - 0.04;

      macroH[y * size + x] = plankSeam * 0.85;
      microH[y * size + x] = fiber * 0.55 + grain * 0.45;

      const shade = clamp((0.88 + plankVar + (grain - 0.5) * 0.07 + fiber * 0.08) * (0.72 + 0.28 * plankSeam), 0.55, 1.0);
      const o = (y * size + x) * 4;
      albedo[o] = Math.round(clamp(shade, 0, 1) * 255);
      albedo[o + 1] = Math.round(clamp(shade * 0.96, 0, 1) * 255);
      albedo[o + 2] = Math.round(clamp(shade * 0.9, 0, 1) * 255);
      albedo[o + 3] = 255;

      // Satin worn wood grain (0.68-0.80) vs bone-dry rough plank seams (0.96-0.99)
      writeGray(rough, o, lerp(0.98, 0.72 + (1 - grain) * 0.1 + fiber * 0.06, plankSeam));
      // Deep plank seam AO
      writeGray(ao, o, lerp(0.32, 0.92 + fiber * 0.08, plankSeam));
    }
  }
  const baseN = createNormalMapFromHeight(macroH, size, 2.2);
  const detailN = createNormalMapFromHeight(microH, size, 1.25);
  return {
    map: makeTex(albedo, size, 1.5, 1.5, maxAniso),
    normalMap: makeTex(blendNormals(baseN, detailN, 0.6), size, 1.5, 1.5, maxAniso),
    roughnessMap: makeTex(rough, size, 1.5, 1.5, maxAniso),
    aoMap: makeTex(ao, size, 1.5, 1.5, maxAniso),
  };
}

/** Scalloped terracotta roof tile albedo, normal & glazed-crest roughness maps (256x256). */
export function createRoofTextures(maxAniso = 4) {
  const size = 256;
  const macroH = new Float32Array(size * size);
  const microH = new Float32Array(size * size);
  const albedo = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const ao = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    const rowStep = (v * 8) % 1;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const wave = Math.sin(u * 14 * Math.PI * 2) * 0.5 + 0.5;
      const lip = smoothstep(rowStep / 0.14);
      const wear = tileableFbm2D(u, v, 6, 3, 0.5, 1733);
      const speck = hash2(x, y, 1787) * 2 - 1;

      macroH[y * size + x] = wave * 0.6 + lip * 0.4;
      microH[y * size + x] = wear * 0.72 + speck * 0.28;

      const shade = clamp((0.86 + (wave - 0.5) * 0.15 + wear * 0.12 + speck * 0.03) * (0.82 + 0.18 * lip), 0.58, 1.0);
      const o = (y * size + x) * 4;
      albedo[o] = Math.round(clamp(shade, 0, 1) * 255);
      albedo[o + 1] = Math.round(clamp(shade * 0.92, 0, 1) * 255);
      albedo[o + 2] = Math.round(clamp(shade * 0.88, 0, 1) * 255);
      albedo[o + 3] = 255;

      // Baked clay crests (0.48-0.64) vs dusty weathered overlap recesses (0.90-0.97)
      writeGray(rough, o, lerp(0.95, 0.52 + (1 - wave) * 0.16 + Math.max(0, wear) * 0.16, lip));
      // Strong AO shadow under scalloped tile overlaps & valleys
      writeGray(ao, o, lerp(0.36, 0.78 + wave * 0.22, lip));
    }
  }
  const baseN = createNormalMapFromHeight(macroH, size, 2.4);
  const detailN = createNormalMapFromHeight(microH, size, 1.1);
  return {
    map: makeTex(albedo, size, 2, 2, maxAniso),
    normalMap: makeTex(blendNormals(baseN, detailN, 0.5), size, 2, 2, maxAniso),
    roughnessMap: makeTex(rough, size, 2, 2, maxAniso),
    aoMap: makeTex(ao, size, 2, 2, maxAniso),
  };
}

/** Distant Himalayan peaks with powdery matte snow, rough rock & subtle ice-vein roughness (256x256). */
export function createMountainTextures(maxAniso = 4) {
  const size = 256;
  const macroH = new Float32Array(size * size);
  const microH = new Float32Array(size * size);
  const albedo = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const ao = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const warp = tileableFbm2D(u, v, 4, 3, 0.5, 1607);
      const ridge = tileableRidged2D(u, v, 6, 3, 0.52, 1709);
      const chute = tileableFbm2D(u * 2, v * 0.5, 8, 3, 0.52, 1811);
      const snowMix = smoothstep((0.52 - v + warp * 0.18 + (ridge - 0.5) * 0.25 + chute * 0.14) / 0.16);
      const mist = smoothstep((v - 0.72) / 0.28) * 0.78;

      macroH[y * size + x] = ridge * lerp(1.0, 0.42, snowMix) + chute * 0.25;
      microH[y * size + x] = warp * lerp(0.85, 0.2, snowMix);

      const rockR = 0.39 + ridge * 0.16 + warp * 0.05;
      const rockG = 0.46 + ridge * 0.15 + warp * 0.05;
      const rockB = 0.56 + ridge * 0.14 + warp * 0.05;
      const snowR = 0.94 + chute * 0.05;
      const snowG = 0.95 + chute * 0.04;
      const snowB = 0.98 + chute * 0.02;

      const o = (y * size + x) * 4;
      albedo[o] = Math.round(clamp(lerp(lerp(rockR, snowR, snowMix), 0.914, mist), 0, 1) * 255);
      albedo[o + 1] = Math.round(clamp(lerp(lerp(rockG, snowG, snowMix), 0.851, mist), 0, 1) * 255);
      albedo[o + 2] = Math.round(clamp(lerp(lerp(rockB, snowB, snowMix), 0.769, mist), 0, 1) * 255);
      albedo[o + 3] = 255;

      // Powdery snow (0.93-0.99), matte cliff rock (0.85-0.95), sparse sunlit ice veins (0.52-0.66)
      const iceVein = smoothstep((ridge - 0.82) / 0.15) * snowMix * 0.38;
      writeGray(rough, o, lerp(0.88 + Math.max(0, warp) * 0.07, 0.96 - iceVein, snowMix));
      // Deep atmospheric gully occlusion inside mountain chutes & valleys
      writeGray(ao, o, clamp(0.48 + ridge * 0.46 + snowMix * 0.14, 0.4, 1.0));
    }
  }
  const baseN = createNormalMapFromHeight(macroH, size, 2.4);
  const detailN = createNormalMapFromHeight(microH, size, 1.3);
  return {
    map: makeTex(albedo, size, 1, 1, maxAniso),
    normalMap: makeTex(blendNormals(baseN, detailN, 0.55), size, 1, 1, maxAniso),
    roughnessMap: makeTex(rough, size, 1, 1, maxAniso),
    aoMap: makeTex(ao, size, 1, 1, maxAniso),
  };
}

/** Procedural golden-hour Kashmir sky dome texture with soft fBm wispy clouds. */
export function createSkyTexture(maxAniso = 4) {
  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(width, height);
  const data = img.data;

  for (let y = 0; y < height; y++) {
    const v = y / (height - 1);
    const elev = clamp((0.5 - v) * 2.0, 0, 1);
    const skyT = Math.pow(smoothstep(elev / 0.36), 0.72);
    const zenithT = Math.pow(elev, 1.25);
    const baseR = lerp(lerp(0.914, 0.56, skyT), 0.36, zenithT);
    const baseG = lerp(lerp(0.851, 0.76, skyT), 0.61, zenithT);
    const baseB = lerp(lerp(0.769, 0.94, skyT), 0.89, zenithT);
    const band = Math.exp(-Math.pow((elev - 0.19) / 0.16, 2));

    for (let x = 0; x < width; x++) {
      const u = x / width;
      const warp = tileableFbm2D(u, v, 3, 3, 0.5, 2003);
      const cloudN = tileableFbm2D(u + warp * 0.06, v * 2 + warp * 0.04, 4, 4, 0.52, 2111);
      const wisp = smoothstep((cloudN * 0.5 + 0.5 - 0.45) / 0.28) * band * 0.72;

      const r = lerp(baseR, 1.0, wisp);
      const g = lerp(baseG, 0.98, wisp);
      const b = lerp(baseB, 0.95, wisp);

      const o = (y * width + x) * 4;
      data[o] = Math.round(clamp(r, 0, 1) * 255);
      data[o + 1] = Math.round(clamp(g, 0, 1) * 255);
      data[o + 2] = Math.round(clamp(b, 0, 1) * 255);
      data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = Math.min(maxAniso, 4);
  tex.needsUpdate = true;
  return tex;
}

/** Stamped painted sheet-metal normal + trail-dusted glossy roughness maps (256x256). */
export function createMetalMaps(maxAniso = 4) {
  const size = 256;
  const height = new Float32Array(size * size);
  const rough = new Uint8Array(size * size * 4);
  const brassRough = new Uint8Array(size * size * 4);
  const ao = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const peel = tileableFbm2D(u, v, 14, 3, 0.55, 2297) * 0.45;
      const brushed = tileableFbm2D(u * 2, v * 0.5, 20, 2, 0.5, 2381) * 0.22;
      const dust = smoothstep((tileableFbm2D(u, v, 5, 3, 0.5, 2411) + 0.15) / 0.65);
      const speck = (hash2(x, y, 2347) - 0.5) * 0.14;
      const seam = smoothstep(Math.min(u, 1 - u) / 0.015) * smoothstep(Math.min(v, 1 - v) / 0.015);

      height[y * size + x] = (peel + brushed + speck) * 0.7 + seam * 0.35;
      const o = (y * size + x) * 4;
      writeGray(rough, o, lerp(0.84, 0.28 + dust * 0.32 + Math.abs(peel) * 0.12, seam));
      writeGray(brassRough, o, 0.24 + (1 - seam) * 0.22 + dust * 0.24);
      writeGray(ao, o, lerp(0.45, 0.96 - dust * 0.08, seam));
    }
  }
  return {
    normalMap: makeNormalDataTexture(height, size, 1.15, 2, 2, maxAniso),
    roughnessMap: makeTex(rough, size, 2, 2, maxAniso),
    brassRoughnessMap: makeTex(brassRough, size, 2, 2, maxAniso),
    aoMap: makeTex(ao, size, 2, 2, maxAniso),
  };
}

/** Off-road knobby chevron tire tread normal, roughness & deep groove AO maps (256x256). */
export function createTireMaps(maxAniso = 4) {
  const size = 256;
  const height = new Float32Array(size * size);
  const rough = new Uint8Array(size * size * 4);
  const ao = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const chevron = Math.sin((u * 18 + Math.abs(v - 0.5) * 14) * Math.PI * 2);
      const lug = smoothstep((chevron + 0.15) / 0.35);
      const groove = Math.min(Math.abs(v - 0.5) * 2, 1);
      const centerChannel = smoothstep((groove - 0.07) / 0.05);
      const raised = lug * centerChannel;
      const grain = (hash2(x, y, 2503) - 0.5) * 0.08;
      height[y * size + x] = raised + grain;

      const o = (y * size + x) * 4;
      writeGray(rough, o, lerp(0.97, 0.62 + Math.abs(grain) * 0.6, raised));
      writeGray(ao, o, lerp(0.26, 0.98, raised));
    }
  }
  return {
    normalMap: makeNormalDataTexture(height, size, 2.8, 3, 1, maxAniso),
    roughnessMap: makeTex(rough, size, 3, 1, maxAniso),
    aoMap: makeTex(ao, size, 3, 1, maxAniso),
  };
}

/** Woven-fabric prayer-flag normal + dry matte cotton roughness maps (128x128). */
export function createClothMaps(maxAniso = 4) {
  const size = 128;
  const height = new Float32Array(size * size);
  const rough = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const warp = Math.sin(u * 32 * Math.PI * 2) * 0.5 + 0.5;
      const weft = Math.sin(v * 32 * Math.PI * 2) * 0.5 + 0.5;
      const fold = tileableFbm2D(u, v, 2, 2, 0.5, 2609) * 0.5;
      height[y * size + x] = (warp + weft) * 0.25 + fold;
      writeGray(rough, (y * size + x) * 4, 0.85 + (1 - (warp + weft) * 0.5) * 0.12);
    }
  }
  return {
    normalMap: makeNormalDataTexture(height, size, 1.4, 1, 1, maxAniso),
    roughnessMap: makeTex(rough, size, 1, 1, maxAniso),
  };
}

/** Plowed soil furrow normal, roughness & trough AO maps (128x128). */
export function createFurrowMaps(maxAniso = 4) {
  const size = 128;
  const height = new Float32Array(size * size);
  const rough = new Uint8Array(size * size * 4);
  const ao = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const row = Math.sin(v * 14 * Math.PI * 2) * 0.5 + 0.5;
      const clod = tileableFbm2D(u, v, 12, 3, 0.55, 2711);
      height[y * size + x] = row * 0.72 + clod * 0.28;
      const o = (y * size + x) * 4;
      writeGray(rough, o, lerp(0.62, 0.94, row) + clod * 0.04);
      writeGray(ao, o, lerp(0.42, 0.98, row) + clod * 0.06);
    }
  }
  return {
    normalMap: makeNormalDataTexture(height, size, 2.2, 3, 1, maxAniso),
    roughnessMap: makeTex(rough, size, 3, 1, maxAniso),
    aoMap: makeTex(ao, size, 3, 1, maxAniso),
  };
}

/** Soft radial contact-AO shadow decal texture grounding trees, boulders, huts, and the jeep. */
export function createContactAOTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.06, size / 2, size / 2, size * 0.49);
  g.addColorStop(0.0, 'rgba(18, 22, 16, 0.72)');
  g.addColorStop(0.45, 'rgba(18, 22, 16, 0.42)');
  g.addColorStop(0.75, 'rgba(18, 22, 16, 0.14)');
  g.addColorStop(1.0, 'rgba(18, 22, 16, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Procedural HDRI-style equirectangular sky dome & PMREM reflection map with a bright
 * golden Himalayan sun disc, atmospheric Mie scattering halo, cumulus clouds,
 * Rayleigh zenith gradient, and warm green/earth lower-hemisphere ground bounce.
 */
export function createHDRISkyTexture(sunDir = new THREE.Vector3(-14, 14, -8).normalize(), maxAniso = 4) {
  const width = 1024;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(width, height);
  const data = img.data;

  const sLen = Math.hypot(sunDir.x, sunDir.y, sunDir.z) || 1;
  const sx = sunDir.x / sLen;
  const sy = sunDir.y / sLen;
  const sz = sunDir.z / sLen;

  for (let y = 0; y < height; y++) {
    const v = y / (height - 1);
    const phi = v * Math.PI; // 0 zenith, PI nadir
    const sinPhi = Math.sin(phi);
    const dy = Math.cos(phi); // +1 zenith, 0 horizon, -1 nadir

    const elev = clamp(dy, 0, 1);
    const skyT = Math.pow(smoothstep(elev / 0.30), 0.72);
    const zenithT = Math.pow(elev, 1.15);

    // 5:30 PM golden-hour gradient: apricot-amber horizon (matches fog 0xd8a074) -> dusty rose -> twilight slate-blue zenith
    const skyR = lerp(lerp(0.92, 0.56, skyT), 0.14, zenithT);
    const skyG = lerp(lerp(0.66, 0.48, skyT), 0.27, zenithT);
    const skyB = lerp(lerp(0.46, 0.62, skyT), 0.58, zenithT);

    // Warm golden-earth lower-hemisphere bounce for authentic evening car paint & chrome reflections
    const downT = clamp(-dy * 1.8, 0, 1);
    const gndR = lerp(0.88, 0.26, downT);
    const gndG = lerp(0.64, 0.24, downT);
    const gndB = lerp(0.44, 0.18, downT);

    const cloudBand = Math.exp(-Math.pow((elev - 0.15) / 0.15, 2));

    for (let x = 0; x < width; x++) {
      const u = x / width;
      const theta = u * Math.PI * 2;
      const dx = -Math.cos(theta) * sinPhi;
      const dz = Math.sin(theta) * sinPhi;

      let r, g, b;
      if (dy >= 0) {
        r = skyR;
        g = skyG;
        b = skyB;
        // Layered drifting cumulus wisps with glowing sunset peach-gold rims
        const warp = tileableFbm2D(u, v, 3, 3, 0.5, 3109);
        const cloud = tileableFbm2D(u + warp * 0.055, v * 2 + warp * 0.03, 5, 4, 0.54, 3221);
        const density = smoothstep((cloud * 0.5 + 0.5 - 0.43) / 0.28) * cloudBand;
        const sunDot = Math.max(0, dx * sx + dy * sy + dz * sz);
        const silver = Math.pow(sunDot, 4) * 0.45;
        const cR = clamp(0.98 + silver * 0.8, 0, 1);
        const cG = clamp(0.76 + silver * 0.65, 0, 1);
        const cB = clamp(0.58 + silver * 0.35, 0, 1);
        const shade = lerp(0.68, 1.0, smoothstep((elev - 0.04) / 0.22));
        r = lerp(r, cR * shade, density * 0.80);
        g = lerp(g, cG * shade, density * 0.80);
        b = lerp(b, cB * shade, density * 0.80);

        // Rich golden-hour Mie scattering glow & intense low sunset sun disc
        const mie = Math.pow(sunDot, 6) * 0.42 + Math.pow(sunDot, 52) * 0.58;
        const disc = smoothstep((sunDot - 0.9960) / 0.0024);
        r += mie * 1.18 + disc * 1.35;
        g += mie * 0.78 + disc * 1.02;
        b += mie * 0.38 + disc * 0.58;

        // Zero-cost 360-degree Himalayan snow-peak silhouette ring baked into the skybox
        // (allows aggressive tight cam.far / dense evening fog with epic untouched mountain vistas!)
        if (elev < 0.24) {
          const farRidgeN = tileableRidged2D(u, 0.25, 7, 3, 0.54, 4111);
          const farPeakH = 0.055 + farRidgeN * 0.145;
          const farSlope = smoothstep((farPeakH - elev) / 0.005);
          if (farSlope > 0.01) {
            const sunFace = 0.5 + 0.5 * (dx * sx + dz * sz);
            const snowLine = smoothstep((elev - farPeakH * 0.48) / 0.045);
            const rockR = lerp(0.32, 0.58, sunFace);
            const rockG = lerp(0.28, 0.44, sunFace);
            const rockB = lerp(0.34, 0.39, sunFace);
            const snowR = lerp(0.68, 0.98, sunFace);
            const snowG = lerp(0.60, 0.80, sunFace);
            const snowB = lerp(0.66, 0.64, sunFace);
            const mr = lerp(rockR, snowR, snowLine);
            const mg = lerp(rockG, snowG, snowLine);
            const mb = lerp(rockB, snowB, snowLine);
            const baseHaze = smoothstep((0.085 - elev) / 0.085);
            const finR = lerp(mr, 0.85, baseHaze * 0.65);
            const finG = lerp(mg, 0.63, baseHaze * 0.65);
            const finB = lerp(mb, 0.46, baseHaze * 0.65);
            r = lerp(r, finR, farSlope * 0.90);
            g = lerp(g, finG, farSlope * 0.90);
            b = lerp(b, finB, farSlope * 0.90);
          }
          const nearRidgeN = tileableRidged2D(u + 0.37, 0.62, 5, 2, 0.52, 4219);
          const nearPeakH = 0.025 + nearRidgeN * 0.068;
          const nearSlope = smoothstep((nearPeakH - elev) / 0.004);
          if (nearSlope > 0.01) {
            const mist = smoothstep((0.06 - elev) / 0.06);
            r = lerp(r, lerp(0.38, 0.85, mist * 0.78), nearSlope * 0.85);
            g = lerp(g, lerp(0.31, 0.63, mist * 0.78), nearSlope * 0.85);
            b = lerp(b, lerp(0.32, 0.46, mist * 0.78), nearSlope * 0.85);
          }
        }
      } else {
        r = gndR;
        g = gndG;
        b = gndB;
      }

      const o = (y * width + x) * 4;
      data[o] = Math.round(clamp(r, 0, 1) * 255);
      data[o + 1] = Math.round(clamp(g, 0, 1) * 255);
      data[o + 2] = Math.round(clamp(b, 0, 1) * 255);
      data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = Math.min(maxAniso, 4);
  tex.needsUpdate = true;
  return tex;
}

/** Soft radial cloud/puff sprite for tire dust, water splashes, snow powder, and exhaust wisps. */
export function createParticleTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  g.addColorStop(0.0, 'rgba(255,255,255,0.92)');
  g.addColorStop(0.42, 'rgba(255,255,255,0.52)');
  g.addColorStop(0.78, 'rgba(255,255,255,0.14)');
  g.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}
