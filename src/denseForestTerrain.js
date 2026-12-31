/**
 * Dense Forest Terrain, Tall Layered Pines, Crossed Ferns, Rocks, Logs & Misty Fog System (Three.js r128).
 *
 * Matches the user-provided dense-forest-terrain.glb / dense-forest-terrain.html aesthetic:
 *  - Hazy sage-mist atmosphere (0x9fb0a4, FogExp2) with HemisphereLight(0xdfeaff, 0x3a3322, 0.95)
 *    and warm DirectionalLight(0xffe2b0, 1.5) at (40, 70, 20)
 *  - Speckled mossy-forest soil terrain vertex-blended smoothly toward a warm packed dirt trail
 *  - Tall 26m tapered pines with 13 drooping bough tiers + crown apex (upward-forced normals)
 *  - Two height tiers of crossed 6-frond ferns (low dense undergrowth + tall 3/4-car-height ferns)
 *  - Flat-shaded rough forest rocks & fallen mossy bark logs
 *  - Spatial 72m InstancedMesh chunking with fast frustum + long-distance culling (zero per-tree CPU loop)
 */
import * as THREE from 'three';
import { mountEqualCountFixedStones } from './stonePlacer.js';
import { applyFoliageTranslucencyShader, applyStableFoliageShader, applyStableLambertFoliageShader } from './envShaders.js';

// Warm natural forest color grade (~10% desaturated browns, neutral-cool shadows, slightly warmed highlights)
export const FOREST_GRADE = {
  shadow: 0x2d1f1d,    // #2E1F17 cooled & -10% sat
  dark: 0x483427,      // #4A3424 wet soil, trunks (-10% sat)
  base: 0x684b32,      // #6B4A2F dirt, wood (-10% sat)
  light: 0x99754d,     // #9A7449 dry ground (-10% sat, slightly warm)
  highlight: 0xc6a475, // #C4A272 sunlit edges, dust (-10% sat, slightly warm)
};
export const FOG_HAZE_COLOR = 0xa9afa0;
export const FOG_HAZE_DENSITY = 0.0044;
export const DENSE_HEMI_SKY = 0xcad6dc;
export const DENSE_HEMI_GROUND = FOREST_GRADE.shadow;
export const DENSE_SUN_COLOR = 0xd9bb8c;
export const DENSE_SUN_POS = [48, 68, 26];

export const CINEMATIC_SUN_POS = [-115, 48, -62];
export const CINEMATIC_SUN_COLOR = 0xfff0d0;
export const CINEMATIC_HEMI_SKY = 0x99c6f2;
export const CINEMATIC_HEMI_GROUND = 0x5c4c37;
export const VALLEY_FOG_COLOR = 0x4299fa;
export const VALLEY_FOG_DENSITY = 0.0029;
export const FOREST_SKY_FOG_COLOR = 0x3d8ff2;
export const FOREST_SKY_FOG_DENSITY = 0.0038;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Force upward vertex normals (0, 1, 0) so layered pine boughs and ferns receive soft sky illumination. */
export function forceUpNormals(geo) {
  const n = geo.attributes.normal;
  if (n) {
    for (let i = 0; i < n.count; i++) {
      n.setXYZ(i, 0, 1, 0);
    }
    n.needsUpdate = true;
  }
  return geo;
}

/** Merge textured BufferGeometries into a single static non-indexed BufferGeometry. */
export function mergeTexturedGeos(list) {
  let totalVerts = 0;
  const nonIdx = list.map((g) => {
    const a = g.index ? g.toNonIndexed() : g.clone();
    totalVerts += a.attributes.position.count;
    return a;
  });
  const pos = new Float32Array(totalVerts * 3);
  const nrm = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  let off3 = 0;
  let off2 = 0;
  for (let i = 0; i < nonIdx.length; i++) {
    const a = nonIdx[i];
    const pArr = a.attributes.position.array;
    const nArr = a.attributes.normal ? a.attributes.normal.array : null;
    const uArr = a.attributes.uv ? a.attributes.uv.array : null;
    pos.set(pArr, off3);
    if (nArr) nrm.set(nArr, off3);
    if (uArr) uvs.set(uArr, off2);
    off3 += pArr.length;
    off2 += (pArr.length / 3) * 2;
    a.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  out.setAttribute('uv2', new THREE.BufferAttribute(uvs.slice(), 2));
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

/**
 * Build the tall layered pine trunk & 13-tier bough crown matching dense-forest-terrain.html.
 */
export function buildDensePineGeometries() {
  const trunkGeo = new THREE.CylinderGeometry(0.10, 0.48, 26, 9, 1, true);
  trunkGeo.translate(0, 13, 0);
  if (trunkGeo.attributes.uv && !trunkGeo.attributes.uv2) {
    trunkGeo.setAttribute('uv2', trunkGeo.attributes.uv.clone());
  }
  trunkGeo.computeBoundingBox();
  trunkGeo.computeBoundingSphere();

  const crownParts = [];
  const tiers = 9;
  for (let k = 0; k < tiers; k++) {
    const t = k / (tiers - 1);
    const y = 7.4 + t * 15.8;
    const len = 4.95 * (1 - t * 0.68);
    for (let b = 0; b < 4; b++) {
      const q = new THREE.PlaneGeometry(len * 1.08, len * 1.06);
      q.translate(0, -len * 0.44, 0);
      q.rotateX(-1.12);
      q.rotateY(b * 1.5708 + k * 0.72);
      q.translate(0, y, 0);
      crownParts.push(forceUpNormals(q));
    }
  }
  for (let b = 0; b < 2; b++) {
    const q = new THREE.PlaneGeometry(2.4, 4.4);
    q.translate(0, 24.8, 0);
    q.rotateY(b * 1.5708);
    crownParts.push(forceUpNormals(q));
  }
  const crownGeo = mergeTexturedGeos(crownParts);
  crownParts.forEach((g) => g.dispose());
  return { trunkGeo, crownGeo };
}

/**
 * Lightweight 4-tier far-LOD pine crown (9 planes / 18 tris vs 54 planes / 108 tris)
 * keeping the tall layered silhouette intact at 120+ meters for 60-120 fps.
 */
/**
 * Mobile-optimized 5-tier dense pine crown (16 planes / 32 tris vs 38 planes / 76 tris).
 * Cuts alphaTest overdraw & vertex throughput by ~58% on Adreno/Mali GPUs while
 * keeping the lush layered Himalayan pine silhouette intact up close.
 */
export function buildDensePineMobileCrownGeometry() {
  const parts = [];
  const tiers = 5;
  for (let k = 0; k < tiers; k++) {
    const t = k / (tiers - 1);
    const y = 7.6 + t * 15.6;
    const len = 5.1 * (1 - t * 0.65);
    for (let b = 0; b < 3; b++) {
      const q = new THREE.PlaneGeometry(len * 1.12, len * 1.08);
      q.translate(0, -len * 0.42, 0);
      q.rotateX(-1.10);
      q.rotateY(b * 2.0944 + k * 0.68);
      q.translate(0, y, 0);
      parts.push(forceUpNormals(q));
    }
  }
  const apex = new THREE.PlaneGeometry(2.6, 4.8);
  apex.translate(0, 24.6, 0);
  parts.push(forceUpNormals(apex));
  const geo = mergeTexturedGeos(parts);
  parts.forEach((g) => g.dispose());
  return geo;
}

/**
 * BGMI / Free Fire-style OPAQUE low-poly far pine crown (3 stacked 7-sided cones = 21 tris).
 * Uses ZERO alphaTest / discard / DoubleSide so Adreno & Mali tile-based GPUs keep 100%
 * hardware Early-Z / Hidden Surface Removal active across the entire distant forest.
 * Vertex colors bake rich deep-pine skirt shadows transitioning to sunlit alpine tips.
 */
export function buildOpaquePineFarLodGeometry() {
  const tiers = [
    { r: 4.55, h: 10.2, y: 11.4, baseCol: [0.24, 0.39, 0.20], tipCol: [0.44, 0.64, 0.32] },
    { r: 3.45, h: 8.8,  y: 16.8, baseCol: [0.27, 0.44, 0.22], tipCol: [0.48, 0.68, 0.34] },
    { r: 2.15, h: 8.0,  y: 22.0, baseCol: [0.30, 0.48, 0.24], tipCol: [0.54, 0.74, 0.37] },
  ];
  const segs = 7;
  const totalVerts = tiers.length * segs * 3; // 3 * 7 * 3 = 63 verts (21 non-degenerate opaque tris)
  const posArr = new Float32Array(totalVerts * 3);
  const nrmArr = new Float32Array(totalVerts * 3);
  const colArr = new Float32Array(totalVerts * 3);
  let vi = 0;

  for (let ti = 0; ti < tiers.length; ti++) {
    const tr = tiers[ti];
    const baseY = tr.y - tr.h * 0.5;
    const tipY = tr.y + tr.h * 0.5;
    const yawOff = ti * 0.45;
    for (let k = 0; k < segs; k++) {
      const a0 = yawOff + (k / segs) * Math.PI * 2;
      const a1 = yawOff + ((k + 1) / segs) * Math.PI * 2;
      const x0 = Math.cos(a0) * tr.r;
      const z0 = Math.sin(a0) * tr.r;
      const x1 = Math.cos(a1) * tr.r;
      const z1 = Math.sin(a1) * tr.r;
      // Outward CCW winding when viewed from outside: (p0, tip, p1)
      const ux = 0 - x0, uy = tipY - baseY, uz = 0 - z0;
      const vx = x1 - x0, vy = 0, vz = z1 - z0;
      // cross(u, v) points outward for CCW (x0, baseY, z0) -> (0, tipY, 0) -> (x1, baseY, z1)
      let nx = vy * uz - vz * uy;
      let ny = vz * ux - vx * uz;
      let nz = vx * uy - vy * ux;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      nx /= nLen; ny /= nLen; nz /= nLen;

      const midX = (x0 + x1) * 0.5;
      const sunBoost = clamp(0.92 + (midX < 0 ? 0.12 : -0.06), 0.84, 1.08);
      const bR = tr.baseCol[0] * sunBoost, bG = tr.baseCol[1] * sunBoost, bB = tr.baseCol[2] * sunBoost;
      const tR = tr.tipCol[0] * sunBoost,  tG = tr.tipCol[1] * sunBoost,  tB = tr.tipCol[2] * sunBoost;

      const o = vi * 3;
      // Vertex 0: rim p0
      posArr[o] = x0; posArr[o + 1] = baseY; posArr[o + 2] = z0;
      nrmArr[o] = nx; nrmArr[o + 1] = ny;    nrmArr[o + 2] = nz;
      colArr[o] = bR; colArr[o + 1] = bG;    colArr[o + 2] = bB;
      // Vertex 1: apex tip
      posArr[o + 3] = 0;  posArr[o + 4] = tipY; posArr[o + 5] = 0;
      nrmArr[o + 3] = nx; nrmArr[o + 4] = ny;   nrmArr[o + 5] = nz;
      colArr[o + 3] = tR; colArr[o + 4] = tG;   colArr[o + 5] = tB;
      // Vertex 2: rim p1
      posArr[o + 6] = x1; posArr[o + 7] = baseY; posArr[o + 8] = z1;
      nrmArr[o + 6] = nx; nrmArr[o + 7] = ny;    nrmArr[o + 8] = nz;
      colArr[o + 6] = bR; colArr[o + 7] = bG;    colArr[o + 8] = bB;
      vi += 3;
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrmArr, 3));
  out.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

/**
 * Remap a BufferGeometry's UVs (and optional UV2) into a sub-rectangle of a packed texture atlas.
 */
export function remapGeoUVsToAtlasRegion(geo, uMin, uMax, vMin, vMax) {
  const remap = (attr) => {
    if (!attr) return;
    const uSpan = uMax - uMin;
    const vSpan = vMax - vMin;
    for (let i = 0; i < attr.count; i++) {
      const u = clamp(attr.getX(i), 0, 1);
      const v = clamp(attr.getY(i), 0, 1);
      attr.setXY(i, uMin + u * uSpan, vMin + v * vSpan);
    }
    attr.needsUpdate = true;
  };
  remap(geo.attributes.uv);
  remap(geo.attributes.uv2);
  return geo;
}

/**
 * Pack pine canopy + fern frond textures side-by-side into ONE shared GPU texture atlas
 * with 4px bleed gutters so pine crowns, small ferns, and tall ferns share a single
 * texture binding (zero rebind overhead per chunk on mobile GPUs).
 */
export function buildMobileFoliageAtlas(canopyTex, fernTex) {
  if (typeof document === 'undefined' || !canopyTex?.image || !fernTex?.image) return null;
  const tile = 256;
  const pad = 4;
  const inner = tile - pad * 2;
  const canvas = document.createElement('canvas');
  canvas.width = tile * 2;
  canvas.height = tile;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Left tile: pine canopy spray; Right tile: fern frond spray
  ctx.drawImage(canopyTex.image, pad, pad, inner, inner);
  ctx.drawImage(fernTex.image, tile + pad, pad, inner, inner);

  const tex = new THREE.CanvasTexture(canvas);
  tex.encoding = THREE.sRGBEncoding;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.min(2, Math.max(canopyTex.anisotropy || 1, fernTex.anisotropy || 1));
  tex.needsUpdate = true;

  const uPad = pad / (tile * 2);
  const vPad = pad / tile;
  return {
    texture: tex,
    canopyRegion: [uPad, 0.5 - uPad, vPad, 1 - vPad],
    fernRegion: [0.5 + uPad, 1.0 - uPad, vPad, 1 - vPad],
  };
}

export function buildDensePineLodCrownGeometry() {
  const parts = [];
  for (let k = 0; k < 4; k++) {
    const t = k / 3;
    const y = 7.8 + t * 14.5;
    const len = 4.5 * (1 - t * 0.62);
    for (let b = 0; b < 2; b++) {
      const q = new THREE.PlaneGeometry(len * 1.15, len * 1.15);
      q.translate(0, -len * 0.35, 0);
      q.rotateX(-1.05);
      q.rotateY(b * Math.PI * 0.5 + k * 0.78);
      q.translate(0, y, 0);
      parts.push(forceUpNormals(q));
    }
  }
  const apex = new THREE.PlaneGeometry(2.6, 5.2);
  apex.translate(0, 24.4, 0);
  parts.push(forceUpNormals(apex));
  const geo = mergeTexturedGeos(parts);
  parts.forEach((g) => g.dispose());
  return geo;
}

/** Build a lightweight 6-frond crossed fern cluster (12 tris total) with forced upward normals. */
export function buildCrossedFernGeometry() {
  const parts = [];
  for (let b = 0; b < 6; b++) {
    const q = new THREE.PlaneGeometry(0.9, 1.4);
    q.translate(0, 0.7, 0);
    q.rotateX(-0.85);
    q.rotateY(b * 1.05);
    parts.push(forceUpNormals(q));
  }
  const geo = mergeTexturedGeos(parts);
  parts.forEach((g) => g.dispose());
  return geo;
}

/** Build an opaque 7-blade 3D vertex-colored grass tuft (zero alphaTest discard overdraw, early-Z friendly). */
export function buildGrassTuftGeometry() {
  const gPos = [], gNrm = [], gCol = [], gIdx = [];
  const blades = 7;
  let gv = 0;
  for (let b = 0; b < blades; b++) {
    const a = (b / blades) * Math.PI * 2 + (b % 2) * 0.24;
    const dx = Math.cos(a), dz = Math.sin(a);
    const sx = -dz, sz = dx;
    const ox = dx * 0.08, oz = dz * 0.08;
    const h = 0.56 + (b % 3) * 0.16;
    const spread = 0.26 + (b % 2) * 0.12;
    const wBase = 0.056, wMid = 0.032;
    gPos.push(ox + sx * wBase, 0, oz + sz * wBase, ox - sx * wBase, 0, oz - sz * wBase);
    gPos.push(ox + dx * spread * 0.48 + sx * wMid, h * 0.56, oz + dz * spread * 0.48 + sz * wMid);
    gPos.push(ox + dx * spread * 0.48 - sx * wMid, h * 0.56, oz + dz * spread * 0.48 - sz * wMid);
    gPos.push(ox + dx * spread, h, oz + dz * spread);
    gNrm.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
    gCol.push(0.26, 0.42, 0.16, 0.26, 0.42, 0.16, 0.44, 0.68, 0.24, 0.44, 0.68, 0.24, 0.62, 0.86, 0.34);
    gIdx.push(gv, gv + 1, gv + 3, gv, gv + 3, gv + 2, gv + 2, gv + 3, gv + 4);
    gv += 5;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(gPos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(gNrm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(gCol, 3));
  geo.setIndex(gIdx);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}


/** Build fallen bark-wrapped forest log geometry matching dense-forest-terrain.html. */
export function buildFallenLogGeometry() {
  const log = new THREE.CylinderGeometry(0.3, 0.36, 5, 9);
  log.rotateZ(Math.PI / 2);
  log.computeBoundingBox();
  log.computeBoundingSphere();
  return log;
}

/**
 * Compute terrain vertex color multiplier blending off-trail forest soil (1,1,1)
 * smoothly toward a warm packed dirt trail (matching dense-forest-terrain.html).
 */
export function computeTerrainTrailColor(rdDist, roadHalfW = 5.0) {
  const shoulderStart = Math.max(1.6, roadHalfW * 0.56);
  const shoulderSpan = Math.max(2.2, roadHalfW * 0.78);
  const d = clamp((rdDist - shoulderStart) / shoulderSpan, 0, 1);
  // Blend dry light dirt (#9A7449 -10% sat) smoothly into damp shaded forest soil (#4A3424 / #2E1F17)
  return {
    r: 0.92 - 0.36 * d,
    g: 0.75 - 0.25 * d,
    b: 0.55 - 0.15 * d,
  };
}

/**
 * Generate deterministic jittered-grid scatter slots for tall dense pines, low/tall ferns,
 * rough rocks, and fallen logs across an entire rally map.
 */
export function generateDenseForestScatterSpecs({
  bounds,
  waterLevel = -1.3,
  minAboveWater = 0.12,
  maxAlt = 64,
  roadHalfW = 5.0,
  hAt,
  roadDistAt,
  skipPoint = null,
  densityScale = 1.0,
  pineStep = 7.6,
  fernSmallStep = 3.2,
  fernTallStep = 9.2,
  rockStep = 14.0,
  logStep = 28.0,
  maxPines = 2600,
  maxFernsSmall = 4800,
  maxFernsTall = 1150,
  maxGrassTufts = 9500,
  maxRocks = 420,
  maxLogs = 160,
  roadsideDensity = 0.86,
  seed = 7001,
}) {
  const rng = makeRng(seed);
  const [minX, maxX, minZ, maxZ] = bounds;
  const invScale = 1 / Math.sqrt(clamp(densityScale, 0.25, 1.5));

  const sampleGrid = (step, minRoadClear, maxCount, maxSlopeAlt, cb) => {
    const effStep = step * invScale;
    const raw = [];
    for (let x = minX; x < maxX; x += effStep) {
      for (let z = minZ; z < maxZ; z += effStep) {
        const px = x + rng() * effStep;
        const pz = z + rng() * effStep;
        if (skipPoint && skipPoint(px, pz)) continue;
        const rd = roadDistAt(px, pz);
        if (rd <= roadHalfW + minRoadClear) continue;
        const h = hAt(px, pz);
        if (h < waterLevel + minAboveWater || h > maxSlopeAlt) continue;
        raw.push({ x: px, z: pz, h });
      }
    }
    // Fisher-Yates shuffle so capping maxCount keeps uniform world distribution
    for (let i = raw.length - 1; i > 0; i--) {
      const j = (rng() * (i + 1)) | 0;
      const tmp = raw[i];
      raw[i] = raw[j];
      raw[j] = tmp;
    }
    const lim = Math.min(raw.length, Math.round(maxCount * clamp(densityScale, 0.35, 1.2)));
    const out = [];
    for (let i = 0; i < lim; i++) {
      out.push(cb(raw[i]));
    }
    return out;
  };

  const makePineItem = (x, z, h, tallBias = 0) => {
    const s = 0.68 + rng() * 0.58 + tallBias * 0.12;
    const sy = s * (0.94 + rng() * 0.36 + tallBias * 0.14);
    return {
      x,
      z,
      h,
      s,
      sy,
      rx: (rng() - 0.5) * 0.04,
      ry: rng() * Math.PI * 2,
      rz: (rng() - 0.5) * 0.04,
      hue: 0.25 + rng() * 0.06,
      sat: 0.28 + rng() * 0.14,
      lit: 0.72 + rng() * 0.24,
    };
  };

  const pines = sampleGrid(pineStep, 1.35, maxPines, maxAlt, ({ x, z, h }) =>
    makePineItem(x, z, h, 0)
  );

  // Add a lush ~80% tall pine corridor belt along both sides of the road (road stays 100% clear)
  if (roadsideDensity > 0) {
    const corridorStep = Math.max(3.9, pineStep * 0.76) * invScale;
    const corridorInner = roadHalfW + 1.45;
    const corridorOuter = roadHalfW + 19.5;
    const fillChance = clamp(roadsideDensity, 0, 0.95);
    const maxExtra = Math.round(maxPines * 0.32 * clamp(densityScale, 0.35, 1.2));
    let added = 0;
    for (let x = minX; x < maxX && added < maxExtra; x += corridorStep) {
      for (let z = minZ; z < maxZ && added < maxExtra; z += corridorStep) {
        const px = x + rng() * corridorStep;
        const pz = z + rng() * corridorStep;
        if (skipPoint && skipPoint(px, pz)) continue;
        const rd = roadDistAt(px, pz);
        if (rd < corridorInner || rd > corridorOuter) continue;
        if (rng() > fillChance) continue;
        const h = hAt(px, pz);
        if (h < waterLevel + minAboveWater || h > maxAlt) continue;
        pines.push(makePineItem(px, pz, h, 0.35));
        added++;
      }
    }
  }

  const fernsSmall = sampleGrid(fernSmallStep, 0.05, maxFernsSmall, Math.min(maxAlt, 34), ({ x, z, h }) => {
    const s = 0.62 + rng() * 0.88;
    const sy = s * (0.86 + rng() * 0.34);
    return {
      x,
      z,
      h,
      s,
      sy,
      rx: (rng() - 0.5) * 0.18,
      ry: rng() * Math.PI * 2,
      rz: (rng() - 0.5) * 0.18,
      hue: 0.24 + rng() * 0.06,
      sat: 0.34 + rng() * 0.14,
      lit: 0.70 + rng() * 0.24,
    };
  });

  // Tall 3/4-car-height ferns (~1.65m - 2.35m tall) framing clearings and pine bases
  const fernsTall = sampleGrid(fernTallStep, 0.75, maxFernsTall, Math.min(maxAlt, 32), ({ x, z, h }) => {
    const s = 1.65 + rng() * 0.90;
    const sy = s * (0.90 + rng() * 0.28);
    return {
      x,
      z,
      h,
      s,
      sy,
      rx: (rng() - 0.5) * 0.10,
      ry: rng() * Math.PI * 2,
      rz: (rng() - 0.5) * 0.10,
      hue: 0.25 + rng() * 0.06,
      sat: 0.32 + rng() * 0.12,
      lit: 0.68 + rng() * 0.24,
    };
  });

  // Lush roadside & clearing grass tufts framing the dirt track with bright green groundcover
  const grassTufts = [];
  const grassLim = Math.round(maxGrassTufts * clamp(densityScale, 0.35, 1.2));
  const grassStep = Math.max(1.55, fernSmallStep * 0.88) * invScale;
  const grassInner = Math.max(0.2, roadHalfW - 0.25);
  const grassOuter = roadHalfW + 17.5;
  for (let x = minX; x < maxX && grassTufts.length < grassLim; x += grassStep) {
    for (let z = minZ; z < maxZ && grassTufts.length < grassLim; z += grassStep) {
      const gx = x + rng() * grassStep;
      const gz = z + rng() * grassStep;
      if (skipPoint && skipPoint(gx, gz)) continue;
      const rd = roadDistAt(gx, gz);
      if (rd < grassInner) continue;
      // Super dense along both shoulders; scattered lush patches deeper under the pines
      if (rd > grassOuter && rng() > 0.36) continue;
      const h = hAt(gx, gz);
      if (h < waterLevel + minAboveWater || h > Math.min(maxAlt, 28)) continue;
      const edgeT = clamp((rd - grassInner) / 3.0, 0, 1);
      const s = (0.68 + rng() * 0.82) * (0.72 + 0.38 * edgeT);
      grassTufts.push({
        x: gx,
        z: gz,
        h,
        s,
        sy: s * (0.75 + rng() * 0.58),
        rx: (rng() - 0.5) * 0.14,
        ry: rng() * Math.PI * 2,
        rz: (rng() - 0.5) * 0.14,
        hue: 0.23 + rng() * 0.08,
        sat: 0.36 + rng() * 0.18,
        lit: 0.66 + rng() * 0.26,
      });
    }
  }

  const rocks = sampleGrid(rockStep, 0.95, maxRocks, maxAlt, ({ x, z, h }) => {
    const s = 0.42 + rng() * 1.25;
    const sy = s * (0.82 + rng() * 0.35);
    return {
      x,
      z,
      h,
      s,
      sy,
      rx: (rng() - 0.5) * 0.45,
      ry: rng() * Math.PI * 2,
      rz: (rng() - 0.5) * 0.45,
      hue: 0.20 + rng() * 0.06,
      sat: 0.08,
      lit: 0.72 + rng() * 0.26,
    };
  });

  const logs = sampleGrid(logStep, 2.6, maxLogs, Math.min(maxAlt, 28), ({ x, z, h }) => {
    const s = 0.65 + rng() * 0.60;
    const sy = s * (0.85 + rng() * 0.25);
    return {
      x,
      z,
      h,
      s,
      sy,
      rx: (rng() - 0.5) * 0.10,
      ry: rng() * Math.PI * 2,
      rz: (rng() - 0.5) * 0.10,
      hue: 0.08 + rng() * 0.04,
      sat: 0.10,
      lit: 0.72 + rng() * 0.26,
    };
  });

  return { pines, fernsSmall, fernsTall, grassTufts, rocks, logs };
}

/**
 * Tiny 64x32 misty sage-forest equirectangular reflection texture for vehicle PBR metallic/glass
 * reflections so removing the old blue/sunset skyboxes never leaves car metal dark.
 */
export function createMistyEnvTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 32;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 32);
  g.addColorStop(0.0, '#c8d4dc');
  g.addColorStop(0.42, '#aab0a1');
  g.addColorStop(0.56, '#5a4e3f');
  g.addColorStop(1.0, '#2d1f1d');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 32);
  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.encoding = THREE.sRGBEncoding;
  t.needsUpdate = true;
  return t;
}

/** True ping-pong RGB edge bleed into transparent pixels so cutout mipmaps never fringe black or sparkle. */
function bleedRgbaEdges(data, w, h, passes = 6) {
  let sumR = 0, sumG = 0, sumB = 0, cnt = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] > 64) {
      sumR += data[i];
      sumG += data[i + 1];
      sumB += data[i + 2];
      cnt++;
    }
  }
  const avgR = cnt ? Math.round(sumR / cnt) : 56;
  const avgG = cnt ? Math.round(sumG / cnt) : 82;
  const avgB = cnt ? Math.round(sumB / cnt) : 44;

  const bufA = new Uint8ClampedArray(data);
  const bufB = new Uint8ClampedArray(data);
  for (let pass = 0; pass < passes; pass++) {
    const src = pass % 2 === 0 ? bufA : bufB;
    const dst = pass % 2 === 0 ? bufB : bufA;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        if (src[i + 3] > 28) {
          dst[i] = src[i];
          dst[i + 1] = src[i + 1];
          dst[i + 2] = src[i + 2];
          dst[i + 3] = src[i + 3];
          continue;
        }
        let r = 0, g = 0, b = 0, c = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = y + dy;
          if (ny < 0 || ny >= h) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            if (nx < 0 || nx >= w) continue;
            const ni = (ny * w + nx) * 4;
            if (src[ni + 3] > 32) {
              r += src[ni];
              g += src[ni + 1];
              b += src[ni + 2];
              c++;
            }
          }
        }
        if (c > 0) {
          dst[i] = Math.round(r / c);
          dst[i + 1] = Math.round(g / c);
          dst[i + 2] = Math.round(b / c);
        } else {
          dst[i] = avgR;
          dst[i + 1] = avgG;
          dst[i + 2] = avgB;
        }
        dst[i + 3] = src[i + 3];
      }
    }
  }
  data.set(passes % 2 === 0 ? bufA : bufB);
}

/** High-clarity procedural forest textures with solid-core foliage & RGB alpha-bleed (zero shimmering/speckling). */
export function buildDenseForestFallbackTextures(maxAniso = 4, { compact = false } = {}) {
  let seed = 13;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const makeTex = (w, h, draw, rep, bleed = false) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    draw(ctx, w, h);
    if (bleed) {
      const imgData = ctx.getImageData(0, 0, w, h);
      bleedRgbaEdges(imgData.data, w, h, compact ? 4 : 6);
      ctx.putImageData(imgData, 0, 0);
    }
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    t.anisotropy = Math.min(maxAniso, 8);
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    if (rep) {
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
    } else {
      t.wrapS = THREE.ClampToEdgeWrapping;
      t.wrapT = THREE.ClampToEdgeWrapping;
    }
    t.needsUpdate = true;
    return t;
  };

  // Crisp fibrous alpine pine bark (256x512 desktop, 128x256 compact)
  const barkTex = makeTex(
    compact ? 128 : 256,
    compact ? 256 : 512,
    (g, w, h) => {
      g.fillStyle = '#433022';
      g.fillRect(0, 0, w, h);
      // Soft vertical bark ridges & deep shadow furrows
      for (let i = 0; i < 64; i++) {
        const x = rnd() * w;
        const bw = (compact ? 2.5 : 5) + rnd() * (compact ? 7 : 14);
        const grad = g.createLinearGradient(x, 0, x + bw, 0);
        grad.addColorStop(0.0, 'rgba(30,20,14,0.68)');
        grad.addColorStop(0.32, 'rgba(92,66,46,0.45)');
        grad.addColorStop(0.68, 'rgba(116,84,58,0.42)');
        grad.addColorStop(1.0, 'rgba(26,17,12,0.72)');
        g.fillStyle = grad;
        g.fillRect(x, 0, bw, h);
        // Repeat wrapped for seamless cylinder tiling
        if (x + bw > w) g.fillRect(x - w, 0, bw, h);
      }
      // Subtle horizontal bark plate cracks & alpine lichen flecks
      for (let i = 0; i < 240; i++) {
        const x = rnd() * w;
        const y = rnd() * h;
        g.fillStyle = i % 9 === 0 ? 'rgba(84,96,68,0.22)' : 'rgba(24,16,12,0.42)';
        g.fillRect(x, y, (compact ? 2 : 4) + rnd() * (compact ? 9 : 18), 1.5 + rnd() * 3.5);
      }
    },
    true
  );

  // Neutral-warm mossy forest loam (1024x1024 desktop, 512x512 compact)
  const soilSize = compact ? 512 : 1024;
  const soilScale = compact ? 0.5 : 1.0;
  const soilTex = makeTex(
    soilSize,
    soilSize,
    (g, w, h) => {
      g.fillStyle = '#867862';
      g.fillRect(0, 0, w, h);
      // Broad soft moisture & organic humus variation (seamless via wrapping stamps)
      const stampBlob = (cx, cy, r, rgba) => {
        const drawAt = (ox, oy) => {
          const gr = g.createRadialGradient(ox, oy, r * 0.08, ox, oy, r);
          gr.addColorStop(0, rgba);
          gr.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = gr;
          g.beginPath();
          g.arc(ox, oy, r, 0, Math.PI * 2);
          g.fill();
        };
        drawAt(cx, cy);
        if (cx - r < 0) drawAt(cx + w, cy);
        if (cx + r > w) drawAt(cx - w, cy);
        if (cy - r < 0) drawAt(cx, cy + h);
        if (cy + r > h) drawAt(cx, cy - h);
      };
      const patchCols = [
        'rgba(104,96,78,0.40)',
        'rgba(154,142,118,0.34)',
        'rgba(116,130,86,0.32)',
        'rgba(86,118,62,0.28)',
        'rgba(168,154,126,0.24)',
      ];
      for (let i = 0; i < 240; i++) {
        stampBlob(rnd() * w, rnd() * h, (42 + rnd() * 115) * soilScale, patchCols[(rnd() * patchCols.length) | 0]);
      }
      // Fine soil grit & rounded earth pebbles (organic anti-aliased dots, zero sharp squares)
      const gritCols = ['#5c5444', '#7b715c', '#a2957a', '#b6a88c', '#647d44', '#7e8e56'];
      const gritCount = compact ? 7000 : 12000;
      for (let i = 0; i < gritCount; i++) {
        const x = rnd() * w;
        const y = rnd() * h;
        const rx = (1.2 + rnd() * 3.8) * soilScale;
        g.fillStyle = gritCols[(rnd() * gritCols.length) | 0];
        g.globalAlpha = 0.24 + rnd() * 0.34;
        g.beginPath();
        g.ellipse(x, y, rx, rx * (0.55 + rnd() * 0.55), rnd() * Math.PI, 0, Math.PI * 2);
        g.fill();
      }
      // Subtle fallen pine needles for authentic alpine trail detail
      g.lineCap = 'round';
      const needleCount = compact ? 2000 : 3600;
      for (let i = 0; i < needleCount; i++) {
        const x = rnd() * w;
        const y = rnd() * h;
        const ang = rnd() * Math.PI * 2;
        const len = (5 + rnd() * 12) * soilScale;
        g.strokeStyle = i % 3 === 0 ? '#7c5532' : (i % 3 === 1 ? '#5b3d24' : '#8d6a43');
        g.globalAlpha = 0.20 + rnd() * 0.24;
        g.lineWidth = (1.0 + rnd() * 1.1) * Math.max(0.75, soilScale);
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
        g.stroke();
      }
      g.globalAlpha = 1.0;
    },
    true
  );

  // Solid-interior conifer bough spray (512x512 desktop, 256x256 compact)
  const folScale = compact ? 0.5 : 1.0;
  const canopyTex = makeTex(
    compact ? 256 : 512,
    compact ? 256 : 512,
    (g, w, h) => {
      if (compact) g.scale(0.5, 0.5);
      const dw = 512, dh = 512;
      const cx = dw * 0.5;
      // Solid overlapping dark-evergreen inner body so no horizontal transparent slits ever appear
      const drawLobe = (x0, y0, x1, y1, halfW, col) => {
        const dx = x1 - x0;
        const dy = y1 - y0;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        const mx = x0 + dx * 0.48;
        const my = y0 + dy * 0.48;
        g.fillStyle = col;
        g.beginPath();
        g.moveTo(x0 - nx * halfW * 0.85, y0 - ny * halfW * 0.85);
        g.quadraticCurveTo(mx - nx * halfW * 1.18, my - ny * halfW * 1.18, x1, y1);
        g.quadraticCurveTo(mx + nx * halfW * 1.18, my + ny * halfW * 1.18, x0 + nx * halfW * 0.85, y0 + ny * halfW * 0.85);
        g.closePath();
        g.fill();
      };

      // Dense broad under-canopy silhouette (prevents any see-through slats)
      g.fillStyle = '#1b3d17';
      g.beginPath();
      g.moveTo(cx, 32);
      g.quadraticCurveTo(cx + 102, 165, cx + 178, dh - 108);
      g.quadraticCurveTo(cx + 125, dh - 42, cx, dh - 30);
      g.quadraticCurveTo(cx - 125, dh - 42, cx - 178, dh - 108);
      g.quadraticCurveTo(cx - 102, 165, cx, 32);
      g.closePath();
      g.fill();

      // Chunky irregular outer evergreen bough tufts breaking up the smooth edge naturally
      const rows = 8;
      for (let i = 0; i < rows; i++) {
        const t = i / (rows - 1);
        const yBase = lerpOr(dh - 62, 108, t);
        const env = Math.sin(Math.pow(1 - t, 0.72) * Math.PI * 0.56) * (0.42 + 0.58 * (1 - t * 0.62));
        for (const side of [-1, 1]) {
          const reach = (182 + (rnd() - 0.35) * 42) * env;
          const tipX = cx + side * reach;
          const tipY = yBase - (16 + (1 - t) * 14) + (rnd() - 0.5) * 14;
          drawLobe(cx, yBase + 6, tipX, tipY + 6, 30 + 18 * env, '#234c1c');
          drawLobe(cx, yBase, lerpOr(cx, tipX, 0.96), lerpOr(yBase, tipY, 0.96), 24 + 14 * env, '#326825');
          // Secondary chunky diagonal pine tip tuft
          drawLobe(
            lerpOr(cx, tipX, 0.42),
            lerpOr(yBase, tipY, 0.42),
            lerpOr(cx, tipX, 1.02),
            tipY - (10 + rnd() * 14),
            16 + 9 * env,
            i >= 5 ? '#5c9635' : '#437c2a'
          );
        }
      }
      // Broad soft layered sunlit clusters inside the crown for rich painterly volume
      const clusterCols = ['#2a5921', '#3b7329', '#4f8c31', '#67a43c'];
      for (let i = 0; i < 42; i++) {
        const t = rnd();
        const y = 70 + t * (dh - 140);
        const env = Math.pow(1 - Math.abs(t - 0.54) * 1.45, 0.75);
        const span = Math.max(20, 145 * env);
        const x = cx + (rnd() - 0.5) * span * 1.75;
        const rx = 24 + rnd() * 24;
        const ry = 18 + rnd() * 18;
        g.fillStyle = clusterCols[(rnd() * clusterCols.length) | 0];
        g.beginPath();
        g.ellipse(x, y, rx, ry, (x > cx ? 0.35 : -0.35) + (rnd() - 0.5) * 0.25, 0, Math.PI * 2);
        g.fill();
      }
      // Solid feathered apex tuft
      drawLobe(cx, 128, cx, 26, 26, '#285620');
      drawLobe(cx, 114, cx, 24, 17, '#649e3a');
      // Subtle woody base stem
      g.strokeStyle = '#3b2b1d';
      g.lineWidth = 10;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(cx, dh - 14);
      g.lineTo(cx, dh - 102);
      g.stroke();
    },
    false,
    true
  );

  // Solid-core woodland fern frond (512x512 desktop, 256x256 compact)
  const fernTex = makeTex(
    compact ? 256 : 512,
    compact ? 256 : 512,
    (g, w, h) => {
      if (compact) g.scale(0.5, 0.5);
      const dw = 512, dh = 512;
      const cx = dw * 0.5;
      g.fillStyle = '#316a1b';
      g.beginPath();
      g.moveTo(cx, 24);
      g.quadraticCurveTo(cx + 84, 185, cx + 102, dh - 135);
      g.quadraticCurveTo(cx + 68, dh - 55, cx, dh - 30);
      g.quadraticCurveTo(cx - 68, dh - 55, cx - 102, dh - 135);
      g.quadraticCurveTo(cx - 84, 185, cx, 24);
      g.closePath();
      g.fill();

      const pairs = 10;
      for (let i = 0; i < pairs; i++) {
        const t = i / (pairs - 1);
        const y = dh - 52 - t * (dh - 118);
        const env = Math.sin(Math.pow(t, 0.58) * Math.PI * 0.90 + 0.16);
        const len = Math.max(36, 198 * env);
        const halfW = Math.max(11, 20 * (0.55 + 0.45 * env));
        for (const side of [-1, 1]) {
          const tipX = cx + side * len;
          const tipY = y - (20 + (1 - t) * 14);
          const grad = g.createLinearGradient(cx, y, tipX, tipY);
          grad.addColorStop(0.0, '#2d6619');
          grad.addColorStop(0.5, '#4e9127');
          grad.addColorStop(1.0, '#78b83a');
          g.fillStyle = grad;
          g.beginPath();
          g.moveTo(cx, y + halfW * 0.78);
          g.quadraticCurveTo(cx + side * len * 0.52, y + halfW * 0.62, tipX, tipY);
          g.quadraticCurveTo(cx + side * len * 0.50, y - 10 - halfW * 0.72, cx, y - halfW * 0.78);
          g.closePath();
          g.fill();
        }
      }
      g.strokeStyle = '#245214';
      g.lineWidth = 8;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(cx, dh - 14);
      g.lineTo(cx, 38);
      g.stroke();
      g.strokeStyle = 'rgba(148,210,82,0.48)';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(cx, dh - 22);
      g.lineTo(cx, 36);
      g.stroke();
    },
    false,
    true
  );

  // Solid-core lush emerald grass clump (128x128 compact / 256x256 desktop) for optional fallback consumers
  const grassTuftTex = makeTex(
    compact ? 128 : 256,
    compact ? 128 : 256,
    (g, w, h) => {
      if (compact) g.scale(0.5, 0.5);
      const dw = 256, dh = 256;
      const blades = [
        { bx: 0.24, tx: 0.08, ty: 0.32, bw: 24, colA: '#285a16', colB: '#66ad32' },
        { bx: 0.36, tx: 0.22, ty: 0.16, bw: 26, colA: '#2f6a1a', colB: '#77be3a' },
        { bx: 0.48, tx: 0.46, ty: 0.08, bw: 28, colA: '#2a6018', colB: '#6eb436' },
        { bx: 0.58, tx: 0.66, ty: 0.14, bw: 26, colA: '#316e1b', colB: '#7ec43e' },
        { bx: 0.70, tx: 0.86, ty: 0.26, bw: 25, colA: '#275915', colB: '#64a930' },
        { bx: 0.42, tx: 0.34, ty: 0.24, bw: 24, colA: '#36751e', colB: '#86cc42' },
        { bx: 0.62, tx: 0.76, ty: 0.34, bw: 23, colA: '#336f1c', colB: '#7bc23c' },
      ];
      for (const b of blades) {
        const x0 = b.bx * dw;
        const y0 = dh - 4;
        const x1 = b.tx * dw;
        const y1 = b.ty * dh;
        const mx = lerpOr(x0, x1, 0.45);
        const my = lerpOr(y0, y1, 0.55);
        const gr = g.createLinearGradient(x0, y0, x1, y1);
        gr.addColorStop(0.0, b.colA);
        gr.addColorStop(0.65, b.colB);
        gr.addColorStop(1.0, '#96d84e');
        g.fillStyle = gr;
        g.beginPath();
        g.moveTo(x0 - b.bw * 0.55, y0);
        g.quadraticCurveTo(mx - b.bw * 0.36, my, x1, y1);
        g.quadraticCurveTo(mx + b.bw * 0.36, my, x0 + b.bw * 0.55, y0);
        g.closePath();
        g.fill();
      }
    },
    false,
    true
  );

  const rockTex = soilTex.clone();
  rockTex.needsUpdate = true;
  const logTex = barkTex.clone();
  logTex.needsUpdate = true;
  return { soilTex, barkTex, canopyTex, fernTex, grassTuftTex, rockTex, logTex };
}

function lerpOr(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Mount spatially chunked tall pine trees, crossed ferns, mossy forest rocks & fallen logs
 * using the extracted dense-forest-terrain.glb textures and ultra-fast InstancedMesh culling.
 */
export function mountDenseForestChunkedWorld(
  parentGroup,
  {
    denseAssets,
    spec,
    hAt,
    solid = null,
    chunkSize = 72,
    pineLodDist = 135,
    pineDist = 385,
    fernSmallDist = 118,
    fernTallDist = 176,
    grassDist = 96,
    propDist = 195,
    registerSolidLogs = true,
    stoneModels = [],
    castSh = true,
    isMobile = false,
  }
) {
  const { trunkGeo, crownGeo: desktopCrownGeo } = buildDensePineGeometries();
  const crownGeo = isMobile ? buildDensePineMobileCrownGeometry() : desktopCrownGeo;
  if (isMobile) desktopCrownGeo.dispose();
  // Mobile uses opaque Early-Z conifer cones (zero alphaTest discard) for far pines!
  const crownLodGeo = isMobile ? buildOpaquePineFarLodGeometry() : buildDensePineLodCrownGeometry();
  const fernGeo = buildCrossedFernGeometry();
  // Pack canopy + fern textures into ONE shared atlas texture on mobile to minimize texture binds
  const mobileAtlas = isMobile ? buildMobileFoliageAtlas(denseAssets.canopyTex, denseAssets.fernTex) : null;
  if (mobileAtlas) {
    remapGeoUVsToAtlasRegion(crownGeo, ...mobileAtlas.canopyRegion);
    remapGeoUVsToAtlasRegion(fernGeo, ...mobileAtlas.fernRegion);
  }
  const canopyTexUse = mobileAtlas ? mobileAtlas.texture : denseAssets.canopyTex;
  const fernTexUse = mobileAtlas ? mobileAtlas.texture : denseAssets.fernTex;
  const grassGeo = buildGrassTuftGeometry();
  const logGeo = buildFallenLogGeometry();

  const barkTex = denseAssets.barkTex.clone();
  barkTex.wrapS = THREE.RepeatWrapping;
  barkTex.wrapT = THREE.RepeatWrapping;
  barkTex.repeat.set(2, 5);
  barkTex.needsUpdate = true;

  const logBarkTex = (denseAssets.logTex || denseAssets.barkTex).clone();
  logBarkTex.wrapS = THREE.RepeatWrapping;
  logBarkTex.wrapT = THREE.RepeatWrapping;
  logBarkTex.repeat.set(2, 2);
  logBarkTex.needsUpdate = true;

  const trunkMat = isMobile
    ? new THREE.MeshLambertMaterial({ color: 0xe8dcc8, map: barkTex })
    : new THREE.MeshStandardMaterial({
        color: 0xe8dcc8,
        map: barkTex,
        roughness: 0.96,
        metalness: 0.0,
        envMapIntensity: 0.06,
      });
  const crownLodMat = isMobile
    ? new THREE.MeshLambertMaterial({
        vertexColors: true,
        color: 0xffffff,
        side: THREE.FrontSide, // opaque Early-Z friendly!
      })
    : null;
  const crownMat = isMobile
    ? applyStableLambertFoliageShader(
        new THREE.MeshLambertMaterial({
          map: canopyTexUse,
          color: 0x82a468,
          alphaTest: 0.40,
          side: THREE.DoubleSide,
        }),
        { backDiffuse: 0.74, backIndirect: 0.84 }
      )
    : applyFoliageTranslucencyShader(
        new THREE.MeshStandardMaterial({
          map: denseAssets.canopyTex,
          color: 0x82a666,
          alphaTest: 0.40,
          roughness: 1.0,
          metalness: 0.0,
          envMapIntensity: 0.0,
          side: THREE.DoubleSide,
        }),
        { wrap: 0.36, translucency: 0.20, underFill: 0.20 }
      );
  const fernSmallMat = isMobile
    ? applyStableLambertFoliageShader(
        new THREE.MeshLambertMaterial({
          map: fernTexUse,
          color: 0x82aa5e,
          alphaTest: 0.40,
          side: THREE.DoubleSide,
        }),
        { backDiffuse: 0.74, backIndirect: 0.84 }
      )
    : applyFoliageTranslucencyShader(
        new THREE.MeshStandardMaterial({
          map: denseAssets.fernTex,
          color: 0x82ab5e,
          alphaTest: 0.40,
          roughness: 1.0,
          metalness: 0.0,
          envMapIntensity: 0.0,
          side: THREE.DoubleSide,
        }),
        { wrap: 0.38, translucency: 0.22, underFill: 0.20 }
      );
  const fernTallMat = isMobile
    ? applyStableLambertFoliageShader(
        new THREE.MeshLambertMaterial({
          map: fernTexUse,
          color: 0x6e944c,
          alphaTest: 0.40,
          side: THREE.DoubleSide,
        }),
        { backDiffuse: 0.72, backIndirect: 0.82 }
      )
    : applyFoliageTranslucencyShader(
        new THREE.MeshStandardMaterial({
          map: denseAssets.fernTex,
          color: 0x6f964e,
          alphaTest: 0.40,
          roughness: 1.0,
          metalness: 0.0,
          envMapIntensity: 0.0,
          side: THREE.DoubleSide,
        }),
        { wrap: 0.36, translucency: 0.20, underFill: 0.18 }
      );
  const grassTuftMat = isMobile
    ? applyStableLambertFoliageShader(
        new THREE.MeshLambertMaterial({
          color: 0xb6c4a6,
          vertexColors: true,
          side: THREE.DoubleSide,
        }),
        { backDiffuse: 0.76, backIndirect: 0.86 }
      )
    : applyFoliageTranslucencyShader(
        new THREE.MeshStandardMaterial({
          color: 0xcbd6be,
          vertexColors: true,
          roughness: 1.0,
          metalness: 0.0,
          envMapIntensity: 0.0,
          side: THREE.DoubleSide,
        }),
        { wrap: 0.38, translucency: 0.20, underFill: 0.20 }
      );
  const crownDepthMat = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: denseAssets.canopyTex,
    alphaTest: 0.40,
  });
  const logMat = isMobile
    ? new THREE.MeshLambertMaterial({ color: 0xe8dcc8, map: logBarkTex })
    : new THREE.MeshStandardMaterial({
        color: 0xe8dcc8,
        map: logBarkTex,
        roughness: 0.96,
        metalness: 0.0,
        envMapIntensity: 0.06,
      });

  const chunkMap = new Map();
  const getBucket = (x, z) => {
    const gx = Math.floor(x / chunkSize);
    const gz = Math.floor(z / chunkSize);
    const key = gx + ',' + gz;
    let b = chunkMap.get(key);
    if (!b) {
      b = {
        cx: (gx + 0.5) * chunkSize,
        cz: (gz + 0.5) * chunkSize,
        minY: Infinity,
        maxY: -Infinity,
        pines: [],
        fernsSmall: [],
        fernsTall: [],
        grassTufts: [],
        rocks: [],
        logs: [],
      };
      chunkMap.set(key, b);
    }
    return b;
  };

  const trackY = (b, y, topPad = 0) => {
    if (y < b.minY) b.minY = y;
    if (y + topPad > b.maxY) b.maxY = y + topPad;
  };

  for (let i = 0; i < spec.pines.length; i++) {
    const it = spec.pines[i];
    const b = getBucket(it.x, it.z);
    b.pines.push(it);
    trackY(b, it.h, it.sy * 27);
  }
  for (let i = 0; i < spec.fernsSmall.length; i++) {
    const it = spec.fernsSmall[i];
    const b = getBucket(it.x, it.z);
    b.fernsSmall.push(it);
    trackY(b, it.h, it.sy * 1.5);
  }
  for (let i = 0; i < spec.fernsTall.length; i++) {
    const it = spec.fernsTall[i];
    const b = getBucket(it.x, it.z);
    b.fernsTall.push(it);
    trackY(b, it.h, it.sy * 1.5);
  }
  const grassList = spec.grassTufts || [];
  for (let i = 0; i < grassList.length; i++) {
    const it = grassList[i];
    const b = getBucket(it.x, it.z);
    b.grassTufts.push(it);
    trackY(b, it.h, it.sy * 0.9);
  }
  for (let i = 0; i < spec.rocks.length; i++) {
    const it = spec.rocks[i];
    const b = getBucket(it.x, it.z);
    b.rocks.push(it);
    trackY(b, it.h, it.sy * 1.0);
  }
  for (let i = 0; i < spec.logs.length; i++) {
    const it = spec.logs[i];
    const b = getBucket(it.x, it.z);
    b.logs.push(it);
    trackY(b, it.h, 1.0);
  }

  const dm = new THREE.Object3D();
  const col = new THREE.Color();
  const chunks = [];

  const groundMinY = (x, z, r) => {
    const hC = hAt(x, z);
    const hE = hAt(x + r, z);
    const hW = hAt(x - r, z);
    const hN = hAt(x, z - r);
    const hS = hAt(x, z + r);
    return Math.min(hC, hE, hW, hN, hS);
  };

  chunkMap.forEach((b) => {
    const layers = [];

    const addInstanced = (items, parts, sink, maxDist, onItem = null, minDist = 0) => {
      if (!items.length) return;
      const meshes = parts.map(([geo, mat, , , partCast = false, depthMat = null, partReceive = partCast]) => {
        const im = new THREE.InstancedMesh(geo, mat, items.length);
        im.castShadow = false;
        im.receiveShadow = Boolean(partReceive);
        if (depthMat) im.customDepthMaterial = depthMat;
        im.frustumCulled = false;
        parentGroup.add(im);
        return im;
      });
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const gy = groundMinY(it.x, it.z, Math.max(0.28, it.s * 0.45)) - sink;
        dm.position.set(it.x, gy, it.z);
        dm.scale.set(it.s, it.sy, it.s);
        dm.rotation.set(it.rx, it.ry, it.rz);
        dm.updateMatrix();
        col.setHSL(it.hue, it.sat, it.lit);
        for (let m = 0; m < meshes.length; m++) {
          meshes[m].setMatrixAt(i, dm.matrix);
          meshes[m].setColorAt(i, col);
        }
        if (onItem) onItem(it, i, gy, meshes, col);
      }
      for (let m = 0; m < meshes.length; m++) {
        meshes[m].instanceMatrix.needsUpdate = true;
        if (meshes[m].instanceColor) meshes[m].instanceColor.needsUpdate = true;
        const partMin = parts[m][2] !== undefined ? parts[m][2] : minDist;
        const partMax = parts[m][3] !== undefined ? parts[m][3] : maxDist;
        const isCaster = Boolean(parts[m][4]);
        layers.push({ mesh: meshes[m], minDist: partMin, maxDist: partMax, isShadowCaster: isCaster });
      }
    };

    addInstanced(
      b.pines,
      [
        [trunkGeo, trunkMat, 0, pineDist, true, null, true],
        [crownGeo, crownMat, 0, pineLodDist, true, crownDepthMat, false],
        [crownLodGeo, crownLodMat || crownMat, pineLodDist, pineDist, false, null, false],
      ],
      0.34,
      pineDist,
      (it, idx, gy, meshes, c) => {
        if (!solid) return;
        solid.push({
          x: it.x,
          z: it.z,
          r: Math.min(1.65, 0.44 * it.s),
          canopyBaseY: gy + Math.max(2.6, it.sy * 5.2),
          maxBranches: 2,
          branchesBroken: 0,
          type: 'pine',
          permanent: true,
          hp: 1,
          broken: false,
          ms: meshes,
          idx,
          h: gy,
          s: it.s,
          sW: it.s,
          sH: it.sy,
          rotY: it.ry,
          origRx: it.rx,
          origRz: it.rz,
          origTint: [c.r, c.g, c.b],
        });
      }
    );

    addInstanced(b.fernsSmall, [[fernGeo, fernSmallMat]], 0.05, fernSmallDist);
    addInstanced(b.fernsTall, [[fernGeo, fernTallMat]], 0.08, fernTallDist);
    if (grassTuftMat && b.grassTufts.length) {
      addInstanced(b.grassTufts, [[grassGeo, grassTuftMat]], 0.04, grassDist);
    }


    addInstanced(b.logs, [[logGeo, logMat, 0, propDist, true, null]], -0.14, propDist, (it, idx, gy, meshes, c) => {
      if (!solid || !registerSolidLogs) return;
      solid.push({
        x: it.x,
        z: it.z,
        r: Math.max(0.65, it.s * 0.95),
        height: Math.max(0.32, it.sy * 0.55),
        type: 'fence',
        hp: 1,
        broken: false,
        ms: meshes,
        idx,
        h: gy,
        s: it.s,
        sW: it.s,
        sH: it.sy,
        rotY: it.ry,
        origRx: it.rx,
        origRz: it.rz,
        origTint: [c.r, c.g, c.b],
      });
    });

    if (!layers.length) return;
    const minY = b.minY === Infinity ? 0 : b.minY;
    const maxY = b.maxY === -Infinity ? 20 : b.maxY;
    const cy = (minY + maxY) * 0.5;
    const rad = Math.hypot(chunkSize * 0.74, (maxY - minY) * 0.5) + 12;
    chunks.push({
      cx: b.cx,
      cz: b.cz,
      sphere: new THREE.Sphere(new THREE.Vector3(b.cx, cy, b.cz), rad),
      layers,
    });
  });

  function update(cam, frustum, predFocus, distScale = 1.0, shadowPos = null, shadowRange = 24) {
    const camX = cam.position.x;
    const camZ = cam.position.z;
    const focX = predFocus ? predFocus.x : camX;
    const focZ = predFocus ? predFocus.z : camZ;
    const shX = shadowPos ? shadowPos.x : camX;
    const shZ = shadowPos ? shadowPos.z : camZ;
    const shLimit = shadowRange + chunkSize * 0.72;
    const scale = Math.max(0.55, distScale);
    const hystBase = isMobile ? 10 : 18;
    const minHystBase = isMobile ? 8 : 14;

    for (let i = 0; i < chunks.length; i++) {
      const ch = chunks[i];
      if (!frustum.intersectsSphere(ch.sphere)) {
        for (let l = 0; l < ch.layers.length; l++) {
          ch.layers[l].mesh.visible = false;
          if (ch.layers[l].isShadowCaster && ch.layers[l].mesh.castShadow) ch.layers[l].mesh.castShadow = false;
        }
        continue;
      }
      const d = Math.hypot(ch.cx - camX, ch.cz - camZ);
      const inShadowBand = castSh && Math.hypot(ch.cx - shX, ch.cz - shZ) <= shLimit;
      for (let l = 0; l < ch.layers.length; l++) {
        const layer = ch.layers[l];
        const prevVis = layer._vis === true;
        const hyst = prevVis ? hystBase : 0;
        const minD = layer.minDist > 0 ? Math.max(0, layer.minDist * scale - (prevVis ? minHystBase : 0)) : -1;
        const maxD = layer.maxDist * scale + hyst;
        const vis = d > minD && d <= maxD;
        layer._vis = vis;
        if (layer.mesh.visible !== vis) layer.mesh.visible = vis;
        if (layer.isShadowCaster) {
          const wantCast = vis && inShadowBand;
          if (layer.mesh.castShadow !== wantCast) layer.mesh.castShadow = wantCast;
        }
      }
    }
    if (fixedRocks && fixedRocks.update) {
      fixedRocks.update(cam, frustum, 220 * scale);
    }
  }

  const fixedRocks = mountEqualCountFixedStones(parentGroup, {
    stoneModels,
    items: spec.rocks.map((r) => ({ x: r.x, z: r.z, tone: 0.96 })),
    hAt,
    seed: 7307,
    vehicleClearance: 0.44,
    lowMinH: 0.12,
    lowMaxH: 0.34,
    tallMinH: 0.56,
    tallMaxH: 1.20,
    tallFraction: 0.08,
    embedRatio: 0.24,
    maxFootprint: 2.5,
    castShadow: false,
    receiveShadow: true,
    tintSpread: 0.10,
    solid,
  });
  return {
    chunks,
    counts: {
      pines: spec.pines.length,
      fernsSmall: spec.fernsSmall.length,
      fernsTall: spec.fernsTall.length,
      rocks: fixedRocks.total,
      rocksPerModel: fixedRocks.countsPerModel,
      logs: spec.logs.length,
    },
    update,
  };
}
