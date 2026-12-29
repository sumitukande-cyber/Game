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

      const shade = clamp(0.92 + macro * 0.06 + (ridge - 0.5) * 0.065 + turf * 0.065 + pebble * 0.028, 0.74, 1.0);
      const warmShift = turf * 0.014 + macro * 0.012;
      const o = (y * size + x) * 4;
      albedo[o] = Math.round(clamp(shade + warmShift, 0, 1) * 255);
      albedo[o + 1] = Math.round(clamp(shade + warmShift * 0.45, 0, 1) * 255);
      albedo[o + 2] = Math.round(clamp(shade - warmShift * 0.35, 0, 1) * 255);
      albedo[o + 3] = 255;

      // Velvety matte turf (0.86-0.98) contrasting smooth damp rock ridges/pebbles (0.48-0.68)
      const smoothPatch = smoothstep((ridge - 0.58) / 0.28);
      writeGray(rough, o, lerp(0.92 + turf * 0.05 + pebble * 0.03, 0.50 + pebble * 0.06, smoothPatch));
      // Micro-cavity AO darkening in soil hollows and dense turf crevices
      writeGray(ao, o, clamp(0.80 + macro * 0.14 + turf * 0.16 + (ridge - 0.5) * 0.18, 0.42, 1.0));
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

      const pebbleHi = smoothstep((stone - 0.66) / 0.22);
      const darkPebble = smoothstep((0.30 - fineGravel) / 0.18);
      const dampPatch = smoothstep((n1 * 0.8 + (0.5 - fineGravel) * 0.45 - 0.16) / 0.28) * rut;
      const grain = n1 * 0.048 + n2 * 0.052 + (stone - 0.5) * 0.06 + speck * 0.026 - tread * 0.04;

      // Earthy gravel shoulder blend (never bright green so intersecting roads look natural!)
      const verge = smoothstep((edgeDist + n1 * 0.10 - 0.70) / 0.28);
      const rMix = lerp(rBase + grain + pebbleHi * 0.11 - darkPebble * 0.075 - dampPatch * 0.08, 0.40 + n2 * 0.045, verge * 0.72);
      const gMix = lerp(gBase + grain * 0.94 + pebbleHi * 0.10 - darkPebble * 0.07 - dampPatch * 0.075, 0.37 + n2 * 0.045, verge * 0.72);
      const bMix = lerp(bBase + grain * 0.84 + pebbleHi * 0.09 - darkPebble * 0.06 - dampPatch * 0.06, 0.30 + n2 * 0.035, verge * 0.72);

      const alphaEdge = 1 - smoothstep((edgeDist + n1 * 0.11 - 0.76) / 0.22);

      const o = (y * size + x) * 4;
      albedo[o] = Math.round(clamp(rMix, 0, 1) * 255);
      albedo[o + 1] = Math.round(clamp(gMix, 0, 1) * 255);
      albedo[o + 2] = Math.round(clamp(bMix, 0, 1) * 255);
      albedo[o + 3] = Math.round(clamp(alphaEdge, 0, 1) * 255);

      // Damp compacted ruts & wet puddles (0.24-0.46), polished pebbles (0.34-0.46), dusty gravel crown (0.86-0.96)
      const baseR = lerp(0.89 + edge * 0.07 + centerCrown * 0.04, 0.40, rut) - dampPatch * 0.16 + n2 * 0.06 - tread * 0.06;
      writeGray(rough, o, lerp(clamp(baseR, 0.22, 0.98), 0.35, pebbleHi * 0.72));
      writeGray(ao, o, clamp(0.94 - rut * 0.32 - dampPatch * 0.12 - tread * 0.40 + centerCrown * 0.03 + n2 * 0.08 - darkPebble * 0.16, 0.34, 1.0));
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

/** Stamped painted sheet-metal, crinkle-coat off-road armor & brushed alloy PBR maps (256x256). */
export function createMetalMaps(maxAniso = 4) {
  const size = 256;
  const height = new Float32Array(size * size);
  const armorH = new Float32Array(size * size);
  const rough = new Uint8Array(size * size * 4);
  const armorRough = new Uint8Array(size * size * 4);
  const brassRough = new Uint8Array(size * size * 4);
  const ao = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const peel = tileableFbm2D(u, v, 16, 3, 0.55, 2297) * 0.30;
      const brushed = tileableFbm2D(u * 3, v * 0.4, 24, 2, 0.5, 2381) * 0.24;
      const dust = smoothstep((tileableFbm2D(u, v, 5, 3, 0.5, 2411) + 0.20) / 0.68);
      const flake = (hash2(x, y, 2347) - 0.5) * 0.16;
      const crinkle = tileableFbm2D(u, v, 36, 2, 0.62, 2459) * 0.55 + flake * 0.45;
      const seam = smoothstep(Math.min(u, 1 - u) / 0.015) * smoothstep(Math.min(v, 1 - v) / 0.015);

      height[y * size + x] = (peel + brushed + flake * 0.5) * 0.55 + seam * 0.35;
      armorH[y * size + x] = crinkle * 0.85 + seam * 0.25;
      const o = (y * size + x) * 4;
      // Glossy clearcoat metal paint with subtle trail-dust variation (0.16-0.46) + dark panel seam
      writeGray(rough, o, lerp(0.76, 0.18 + dust * 0.22 + Math.abs(peel) * 0.08, seam));
      writeGray(armorRough, o, lerp(0.95, 0.66 + Math.abs(crinkle) * 0.22 + dust * 0.12, seam));
      writeGray(brassRough, o, 0.18 + (1 - seam) * 0.22 + dust * 0.18);
      writeGray(ao, o, lerp(0.42, 0.98 - dust * 0.06, seam));
    }
  }
  return {
    normalMap: makeNormalDataTexture(height, size, 0.72, 2, 2, maxAniso),
    armorNormalMap: makeNormalDataTexture(armorH, size, 1.85, 4, 4, maxAniso),
    roughnessMap: makeTex(rough, size, 2, 2, maxAniso),
    armorRoughnessMap: makeTex(armorRough, size, 4, 4, maxAniso),
    brassRoughnessMap: makeTex(brassRough, size, 2, 2, maxAniso),
    aoMap: makeTex(ao, size, 2, 2, maxAniso),
  };
}

/** Ribbed steel fuel drum maps: corrugated rolling hoops, brushed steel bands & weathered scratches (256x256). */
export function createBarrelMaps(maxAniso = 4) {
  const size = 256;
  const height = new Float32Array(size * size);
  const albedo = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const ao = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    // Two raised horizontal rolling hoops + top/bottom chimes
    const hoop1 = Math.exp(-Math.pow((v - 0.34) / 0.032, 2));
    const hoop2 = Math.exp(-Math.pow((v - 0.66) / 0.032, 2));
    const chime = Math.exp(-Math.pow((v - 0.04) / 0.028, 2)) + Math.exp(-Math.pow((v - 0.96) / 0.028, 2));
    const stripe = smoothstep((0.065 - Math.abs(v - 0.5)) / 0.015);
    const rib = Math.min(1, hoop1 + hoop2 + chime);
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const wear = tileableFbm2D(u, v, 8, 3, 0.55, 2903);
      const scratch = tileableRidged2D(u * 2, v, 14, 2, 0.5, 2971);
      const scuffed = smoothstep((scratch - 0.72 + wear * 0.14) / 0.14);
      height[y * size + x] = rib * 0.88 + (wear - 0.5) * 0.12 - scuffed * 0.14;

      const o = (y * size + x) * 4;
      const baseLum = clamp(0.88 + wear * 0.10 - scuffed * 0.18 + rib * 0.08, 0.56, 1.0);
      // Center hazard band slightly brighter/warm-gold tinted, worn edges darkened
      albedo[o] = Math.round(clamp(lerp(baseLum, 1.0, stripe * 0.55), 0, 1) * 255);
      albedo[o + 1] = Math.round(clamp(lerp(baseLum * 0.96, 0.94, stripe * 0.55), 0, 1) * 255);
      albedo[o + 2] = Math.round(clamp(lerp(baseLum * 0.92, 0.78, stripe * 0.45), 0, 1) * 255);
      albedo[o + 3] = 255;

      // Glossy enamel drum skin (0.30-0.44) vs scuffed bare steel ribs (0.20) vs dusty seams (0.72)
      writeGray(rough, o, lerp(0.36 + Math.max(0, wear) * 0.18, 0.20, Math.max(rib * 0.65, scuffed * 0.5)));
      writeGray(ao, o, clamp(0.88 + rib * 0.10 - Math.abs(v - 0.34 < 0.06 ? 0.12 : 0) - scuffed * 0.16, 0.45, 1.0));
    }
  }
  return {
    map: makeTex(albedo, size, 1, 1, maxAniso),
    normalMap: makeNormalDataTexture(height, size, 2.35, 1, 1, maxAniso),
    roughnessMap: makeTex(rough, size, 1, 1, maxAniso),
    aoMap: makeTex(ao, size, 1, 1, maxAniso),
  };
}

/** Strapped wooden expedition crate maps: plank slats, diagonal brace, corner brackets & nail heads (256x256). */
export function createCrateMaps(maxAniso = 4) {
  const size = 256;
  const height = new Float32Array(size * size);
  const albedo = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const ao = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const borderX = Math.min(u, 1 - u);
      const borderY = Math.min(v, 1 - v);
      const frame = (borderX < 0.12 || borderY < 0.12) ? 1 : 0;
      const diag = Math.abs(u - v) < 0.085 ? 1 : 0;
      const slat = Math.sin(v * 5 * Math.PI * 2);
      const slatSeam = smoothstep((Math.abs(slat) - 0.04) / 0.12);
      const cornerIron = (borderX < 0.13 && borderY < 0.13) ? 1 : 0;
      const grain = tileableFbm2D(u * 0.6, v * 2.5, 14, 3, 0.52, 3041);

      const raised = Math.max(frame, diag * 0.85, cornerIron * 1.1);
      height[y * size + x] = raised * 0.65 + slatSeam * 0.25 + grain * 0.15;

      const o = (y * size + x) * 4;
      const woodLum = clamp((0.86 + grain * 0.14) * (0.76 + 0.24 * slatSeam) * (frame || diag ? 1.08 : 0.94), 0.52, 1.0);
      const lum = cornerIron ? 0.34 + Math.abs(grain) * 0.08 : woodLum;
      albedo[o] = Math.round(clamp(lum, 0, 1) * 255);
      albedo[o + 1] = Math.round(clamp(lum * (cornerIron ? 1.02 : 0.94), 0, 1) * 255);
      albedo[o + 2] = Math.round(clamp(lum * (cornerIron ? 1.08 : 0.86), 0, 1) * 255);
      albedo[o + 3] = 255;

      writeGray(rough, o, cornerIron ? 0.34 : lerp(0.95, 0.72 + Math.max(0, grain) * 0.16, slatSeam));
      writeGray(ao, o, cornerIron ? 0.82 : lerp(0.38, 0.94, slatSeam) * (frame || diag ? 1.0 : 0.88));
    }
  }
  return {
    map: makeTex(albedo, size, 1, 1, maxAniso),
    normalMap: makeNormalDataTexture(height, size, 2.2, 1, 1, maxAniso),
    roughnessMap: makeTex(rough, size, 1, 1, maxAniso),
    aoMap: makeTex(ao, size, 1, 1, maxAniso),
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
export function createHDRISkyTexture(sunDir = new THREE.Vector3(-26, 11.2, -14).normalize(), maxAniso = 4) {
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

  // Horizon evening orange exact match to FOG_COLOR = 0xdf8648 (0.875, 0.525, 0.282)
  const horR = 0.875;
  const horG = 0.525;
  const horB = 0.282;

  for (let y = 0; y < height; y++) {
    const v = y / (height - 1);
    const phi = v * Math.PI; // 0 zenith, PI nadir
    const sinPhi = Math.sin(phi);
    const dy = Math.cos(phi); // +1 zenith, 0 horizon, -1 nadir

    const elev = clamp(dy, 0, 1);
    const midT = Math.pow(smoothstep(elev / 0.36), 0.78);
    const zenithT = Math.pow(elev, 1.05);

    // Rich 5:30 PM evening orange horizon -> warm apricot/rose -> twilight indigo-cobalt zenith
    const skyR = lerp(lerp(horR, 0.68, midT), 0.20, zenithT);
    const skyG = lerp(lerp(horG, 0.43, midT), 0.25, zenithT);
    const skyB = lerp(lerp(horB, 0.39, midT), 0.42, zenithT);

    // Warm terracotta-dusk lower-hemisphere earth bounce for grounded car reflections
    const downT = clamp(-dy * 1.8, 0, 1);
    const gndR = lerp(0.74, 0.24, downT);
    const gndG = lerp(0.48, 0.19, downT);
    const gndB = lerp(0.32, 0.16, downT);

    const lowCloudBand = Math.exp(-Math.pow((elev - 0.19) / 0.17, 2));
    const upperCloudBand = Math.exp(-Math.pow((elev - 0.44) / 0.22, 2));

    for (let x = 0; x < width; x++) {
      const u = x / width;
      const theta = u * Math.PI * 2;
      const dx = -Math.cos(theta) * sinPhi;
      const dz = Math.sin(theta) * sinPhi;

      let r, g, b;
      if (dy >= 0) {
        const sunDot = Math.max(0, dx * sx + dy * sy + dz * sz);
        const antiSun = Math.max(0, -(dx * sx + dz * sz));

        // Warm sunset azimuth glow brightening sky toward the low evening sun
        const sunHorizonGlow = Math.pow(sunDot, 2.4) * (1 - smoothstep(elev / 0.55));
        r = skyR + sunHorizonGlow * 0.16 - antiSun * 0.05 * smoothstep(elev / 0.35);
        g = skyG + sunHorizonGlow * 0.11 - antiSun * 0.04 * smoothstep(elev / 0.35);
        b = skyB + sunHorizonGlow * 0.02 + antiSun * 0.03 * smoothstep(elev / 0.35);

        // Layer 1: Sculpted hyper-realistic evening stratocumulus & cumulus banks
        const warp = tileableFbm2D(u, v, 3, 3, 0.52, 3109);
        const billow = tileableFbm2D(u + warp * 0.07, v * 2.3 + warp * 0.04, 5, 4, 0.56, 3221);
        const crispEdge = tileableRidged2D(u * 1.9 - warp * 0.03, v * 3.6, 6, 3, 0.52, 3389);
        const wispMicro = tileableFbm2D(u * 3.4 + warp * 0.02, v * 5.2, 8, 2, 0.5, 3467);

        const cloudMass = billow * 0.58 + 0.48 + (crispEdge - 0.5) * 0.24 + wispMicro * 0.12;
        const density = smoothstep((cloudMass - 0.37) / 0.26) * lowCloudBand;

        if (density > 0.005) {
          // 3D directional lighting inside cloud deck: glowing gold-orange rims vs plum-violet undersides
          const rimFactor = clamp(smoothstep((crispEdge * 0.65 + (elev - 0.08) * 1.6) / 0.95) * (0.45 + 0.55 * Math.pow(sunDot, 1.5)), 0, 1);
          const silverLining = Math.pow(sunDot, 5.5) * (1 - density * 0.45) * 0.55;
          const bellyShade = clamp(0.42 + 0.58 * smoothstep((billow + 0.25) / 0.65), 0, 1);

          // Deep dusk plum-slate underside -> fiery tangerine midtone -> blazing molten gold rim
          const darkR = lerp(0.32, 0.64, bellyShade);
          const darkG = lerp(0.22, 0.35, bellyShade);
          const darkB = lerp(0.29, 0.31, bellyShade);

          const litR = clamp(lerp(0.98, 1.00, rimFactor) + silverLining * 0.40, 0, 1.15);
          const litG = clamp(lerp(0.56, 0.80, rimFactor) + silverLining * 0.28, 0, 1.05);
          const litB = clamp(lerp(0.30, 0.50, rimFactor) + silverLining * 0.14, 0, 0.92);

          const cR = lerp(darkR, litR, rimFactor);
          const cG = lerp(darkG, litG, rimFactor);
          const cB = lerp(darkB, litB, rimFactor);
          const horizFade = smoothstep(elev / 0.065);
          r = lerp(r, cR, density * 0.90 * horizFade);
          g = lerp(g, cG, density * 0.90 * horizFade);
          b = lerp(b, cB, density * 0.90 * horizFade);
        }

        // Layer 2: High-altitude swept evening rose-amber cirrus & altocumulus sheets
        const cirrusN = tileableFbm2D(u * 1.45 + warp * 0.11, v * 5.8 - warp * 0.04, 6, 3, 0.52, 3511);
        const cirrusDen = smoothstep((cirrusN - 0.05) / 0.34) * upperCloudBand;
        if (cirrusDen > 0.005) {
          const sunKiss = 0.45 + 0.55 * Math.pow(sunDot, 2.0);
          r = lerp(r, lerp(0.86, 1.00, sunKiss), cirrusDen * 0.52);
          g = lerp(g, lerp(0.52, 0.72, sunKiss), cirrusDen * 0.52);
          b = lerp(b, lerp(0.46, 0.52, sunKiss), cirrusDen * 0.52);
        }

        // Radiant low evening sun Mie scattering & glowing amber solar disc
        const mie = Math.pow(sunDot, 5) * 0.28 + Math.pow(sunDot, 36) * 0.48;
        const disc = smoothstep((sunDot - 0.9960) / 0.0024);
        r += mie * 1.15 + disc * 1.35;
        g += mie * 0.68 + disc * 1.02;
        b += mie * 0.30 + disc * 0.62;

        // Distant jagged snow-dusted Himalayan peaks glowing orange on sunlit slopes, twilight violet in shadows
        if (elev < 0.28) {
          const farRidgeN = tileableRidged2D(u, 0.25, 8, 3, 0.56, 4111);
          const farCrag = tileableRidged2D(u * 2.4, 0.41, 6, 2, 0.52, 4391);
          const farPeakH = 0.056 + farRidgeN * 0.158 + farCrag * 0.022;
          const farSlope = smoothstep((farPeakH - elev) / 0.0042);
          if (farSlope > 0.01) {
            const sunFace = 0.5 + 0.5 * (dx * sx + dz * sz);
            const snowLine = smoothstep((elev - farPeakH * 0.40 + farCrag * 0.025) / 0.048);
            const rockR = lerp(0.24, 0.46, sunFace);
            const rockG = lerp(0.20, 0.34, sunFace);
            const rockB = lerp(0.28, 0.31, sunFace);
            const snowR = lerp(0.62, 0.98, sunFace);
            const snowG = lerp(0.50, 0.74, sunFace);
            const snowB = lerp(0.58, 0.54, sunFace);
            const mr = lerp(rockR, snowR, snowLine);
            const mg = lerp(rockG, snowG, snowLine);
            const mb = lerp(rockB, snowB, snowLine);
            const baseHaze = smoothstep((0.12 - elev) / 0.12);
            const peakMist = smoothstep((tileableFbm2D(u * 2.6, elev * 8.0, 4, 2, 0.5, 4519) + 0.08) / 0.42) * smoothstep((elev - 0.09) / 0.08) * 0.45;
            const mistAmt = Math.min(1, baseHaze * 0.84 + peakMist);
            const finR = lerp(mr, horR, mistAmt);
            const finG = lerp(mg, horG, mistAmt);
            const finB = lerp(mb, horB, mistAmt);
            r = lerp(r, finR, farSlope * 0.92);
            g = lerp(g, finG, farSlope * 0.92);
            b = lerp(b, finB, farSlope * 0.92);
          }
          const nearRidgeN = tileableRidged2D(u + 0.37, 0.62, 6, 2, 0.52, 4219);
          const nearPeakH = 0.020 + nearRidgeN * 0.072;
          const nearSlope = smoothstep((nearPeakH - elev) / 0.0036);
          if (nearSlope > 0.01) {
            const mist = smoothstep((0.082 - elev) / 0.082);
            r = lerp(r, lerp(0.28, horR, mist * 0.85), nearSlope * 0.86);
            g = lerp(g, lerp(0.22, horG, mist * 0.85), nearSlope * 0.86);
            b = lerp(b, lerp(0.24, horB, mist * 0.85), nearSlope * 0.86);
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

/**
 * Procedural vehicle mud-splatter overlay, fine branch-scratch normal map & mud roughness map.
 * Applied as a subtle multi-angle weathering layer over SUV clearcoat paint panels so realistic
 * brown earth splatters, streaks & dry crust accumulate dynamically from every angle!
 */
export function createVehicleWearMaps(maxAniso = 4) {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  // Deterministic pseudo-random generator
  let seed = 9187;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Lower-body heavy wet/dry mud crust gradient (concentrated toward bottom edge y=size)
  const baseGrad = ctx.createLinearGradient(0, size * 0.25, 0, size);
  baseGrad.addColorStop(0.0, 'rgba(92, 68, 44, 0.0)');
  baseGrad.addColorStop(0.45, 'rgba(84, 62, 39, 0.24)');
  baseGrad.addColorStop(0.75, 'rgba(72, 50, 31, 0.62)');
  baseGrad.addColorStop(1.0, 'rgba(54, 37, 23, 0.88)');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, size * 0.25, size, size * 0.75);

  // Organic layered mud splatters & wheel-flung diagonal streaks
  for (let i = 0; i < 420; i++) {
    const cx = rand() * size;
    // Skew splatter concentration toward lower 70% of panels
    const cy = size * (1.0 - Math.pow(rand(), 1.65) * 0.94);
    const rx = 2.5 + rand() * 14 * (0.45 + cy / size * 0.75);
    const ry = rx * (0.42 + rand() * 0.95);
    const ang = (rand() - 0.5) * 1.1;
    const tone = rand();
    const r = Math.round(lerp(56, 118, tone));
    const g = Math.round(lerp(39, 89, tone));
    const b = Math.round(lerp(24, 58, tone));
    const a = clamp((0.28 + rand() * 0.56) * (0.35 + 0.75 * (cy / size)), 0.08, 0.92);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    ctx.fillStyle = `rgba(${r},${g},${b},${a.toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Crisp fine mud flecks & vertical rain-runoff streaks
  for (let i = 0; i < 240; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 10 + rand() * 44;
    ctx.strokeStyle = `rgba(68, 49, 31, ${(0.12 + rand() * 0.24).toFixed(2)})`;
    ctx.lineWidth = 0.8 + rand() * 1.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rand() - 0.5) * 4, y + len);
    ctx.stroke();
  }

  // Fine trail branch scratches etched into paint surface
  const scratchCanvas = document.createElement('canvas');
  scratchCanvas.width = 256;
  scratchCanvas.height = 256;
  const sCtx = scratchCanvas.getContext('2d');
  sCtx.fillStyle = 'rgb(128,128,255)';
  sCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 36; i++) {
    const x0 = rand() * 256;
    const y0 = 20 + rand() * 216;
    const len = 28 + rand() * 90;
    const slope = (rand() - 0.5) * 14;
    sCtx.strokeStyle = rand() > 0.5 ? 'rgba(165,128,248,0.65)' : 'rgba(92,128,248,0.65)';
    sCtx.lineWidth = 0.8 + rand() * 1.0;
    sCtx.beginPath();
    sCtx.moveTo(x0, y0);
    sCtx.lineTo(x0 + len, y0 + slope);
    sCtx.stroke();
  }

  const mudOverlayMap = new THREE.CanvasTexture(c);
  mudOverlayMap.wrapS = THREE.RepeatWrapping;
  mudOverlayMap.wrapT = THREE.ClampToEdgeWrapping;
  mudOverlayMap.anisotropy = Math.min(maxAniso, 4);
  mudOverlayMap.needsUpdate = true;

  const scratchNormalMap = new THREE.CanvasTexture(scratchCanvas);
  scratchNormalMap.wrapS = THREE.RepeatWrapping;
  scratchNormalMap.wrapT = THREE.RepeatWrapping;
  scratchNormalMap.anisotropy = Math.min(maxAniso, 4);
  scratchNormalMap.needsUpdate = true;

  return { mudOverlayMap, scratchNormalMap };
}

/**
 * Rear glass mud spray texture with a crisp clean wiper-swept fan arc (inspired by river crossing reference).
 */
export function createRearGlassMudMap(maxAniso = 4) {
  const w = 256;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  // Coat window in organic dusty brown spray
  ctx.fillStyle = 'rgba(88, 66, 44, 0.72)';
  ctx.fillRect(0, 0, w, h);

  let seed = 4421;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 160; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = 1.5 + rand() * 7;
    const t = rand();
    ctx.fillStyle = `rgba(${Math.round(lerp(55, 128, t))},${Math.round(lerp(40, 102, t))},${Math.round(lerp(25, 72, t))},${(0.28 + rand() * 0.45).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Punch out crisp clean rear wiper sweep arc!
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = 'rgba(0,0,0,0.92)';
  ctx.beginPath();
  ctx.moveTo(w * 0.48, h * 0.96);
  ctx.arc(w * 0.48, h * 0.96, h * 0.86, Math.PI * 1.12, Math.PI * 1.88, false);
  ctx.closePath();
  ctx.fill();

  // Soft feather around wiper pivot & edges
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(w * 0.48, h * 0.96, h * 0.86, Math.PI * 1.10, Math.PI * 1.90, false);
  ctx.stroke();
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = Math.min(maxAniso, 4);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Circular radial mud-terrain tire sidewall texture featuring raised white sidewall lettering
 * and dusty tread shoulder molding.
 */
export function createTireSidewallMap(maxAniso = 4) {
  const size = 256;
  const cx = size / 2;
  const cy = size / 2;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  // Deep vulcanized rubber base disc
  ctx.fillStyle = '#1d1f23';
  ctx.fillRect(0, 0, size, size);

  // Outer shoulder dust ring catching ambient light
  const ringG = ctx.createRadialGradient(cx, cy, size * 0.25, cx, cy, size * 0.5);
  ringG.addColorStop(0.0, '#14161a');
  ringG.addColorStop(0.55, '#1f2125');
  ringG.addColorStop(0.82, '#2d2b28');
  ringG.addColorStop(0.95, '#4c4237');
  ringG.addColorStop(1.0, '#1a1b1e');
  ctx.fillStyle = ringG;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.495, 0, Math.PI * 2);
  ctx.fill();

  // Molded sidewall biting shoulder blocks around outer perimeter
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a);
    ctx.fillStyle = '#16181b';
    ctx.fillRect(size * 0.42, -7, size * 0.075, 14);
    ctx.fillStyle = 'rgba(130, 114, 92, 0.28)';
    ctx.fillRect(size * 0.45, -2, size * 0.04, 4);
    ctx.restore();
  }

  // Raised white off-road sidewall lettering arcs (matches orange expedition SUV reference!)
  const drawArcText = (txt, radius, startAng, dir = 1) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.font = '900 17px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(232, 230, 224, 0.88)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const step = 0.145 * dir;
    for (let i = 0; i < txt.length; i++) {
      const a = startAng + i * step;
      ctx.save();
      ctx.rotate(a);
      ctx.translate(0, -radius);
      ctx.fillText(txt[i], 0, 0);
      ctx.restore();
    }
    ctx.restore();
  };
  drawArcText('KASHMIR M/T', size * 0.365, -0.72, 1);
  drawArcText('ALL TERRAIN', size * 0.365, Math.PI - 0.72, 1);

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = Math.min(maxAniso, 4);
  tex.needsUpdate = true;
  return tex;
}

/** Wet dark slate river granite coated with velvety olive-moss patches (256x256). */
export function createMossyRockTextures(maxAniso = 4) {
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
      const crack = tileableRidged2D(u, v, 5, 3, 0.52, 5119);
      const grain = tileableFbm2D(u, v, 18, 3, 0.55, 5233);
      const mossPatch = tileableFbm2D(u + 0.17, v - 0.23, 4, 3, 0.5, 5407);
      const mossMask = smoothstep((mossPatch + 0.08 - v * 0.35) / 0.26);
      const wetBand = smoothstep((v - 0.52) / 0.28);

      macroH[y * size + x] = crack * 0.7 + mossMask * 0.15;
      microH[y * size + x] = grain * 0.75 + mossMask * 0.25;

      const stoneLum = clamp(0.46 + crack * 0.22 + grain * 0.08, 0.22, 0.78);
      const sR = lerp(stoneLum * 0.94, stoneLum * 0.48, wetBand);
      const sG = lerp(stoneLum * 0.97, stoneLum * 0.50, wetBand);
      const sB = lerp(stoneLum * 1.02, stoneLum * 0.54, wetBand);

      const mR = 0.23 + grain * 0.08;
      const mG = 0.34 + grain * 0.11;
      const mB = 0.14 + grain * 0.04;

      const o = (y * size + x) * 4;
      albedo[o] = Math.round(clamp(lerp(sR, mR, mossMask * 0.85), 0, 1) * 255);
      albedo[o + 1] = Math.round(clamp(lerp(sG, mG, mossMask * 0.85), 0, 1) * 255);
      albedo[o + 2] = Math.round(clamp(lerp(sB, mB, mossMask * 0.85), 0, 1) * 255);
      albedo[o + 3] = 255;

      // Wet waterline stone gleams (0.20-0.36); velvety moss is ultra matte (0.94)
      const rockR = lerp(0.76, 0.24, wetBand);
      writeGray(rough, o, lerp(rockR, 0.95, mossMask));
      writeGray(ao, o, clamp(0.48 + crack * 0.44 - mossMask * 0.12, 0.28, 1.0));
    }
  }
  const baseN = createNormalMapFromHeight(macroH, size, 2.8);
  const detailN = createNormalMapFromHeight(microH, size, 1.7);
  return {
    map: makeTex(albedo, size, 1, 1, maxAniso),
    normalMap: makeTex(blendNormals(baseN, detailN, 0.65), size, 1, 1, maxAniso),
    roughnessMap: makeTex(rough, size, 1, 1, maxAniso),
    aoMap: makeTex(ao, size, 1, 1, maxAniso),
  };
}

/** Soft irregular reflective road puddle alpha decal texture. */
export function createPuddleTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    const ny = (y / (size - 1)) * 2 - 1;
    for (let x = 0; x < size; x++) {
      const nx = (x / (size - 1)) * 2 - 1;
      const dist = Math.hypot(nx * 1.15, ny * 0.92);
      const warp = tileableFbm2D(x / size, y / size, 3, 3, 0.5, 6217) * 0.36;
      const mask = 1 - smoothstep((dist + warp - 0.56) / 0.26);
      const rim = smoothstep((dist + warp - 0.32) / 0.28);
      const o = (y * size + x) * 4;
      d[o] = Math.round(lerp(56, 86, rim));
      d[o + 1] = Math.round(lerp(66, 76, rim));
      d[o + 2] = Math.round(lerp(72, 62, rim));
      d[o + 3] = Math.round(mask * 225);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

