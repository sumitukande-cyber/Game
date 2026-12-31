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
  for (let k = 0; k < 13; k++) {
    const y = 7 + k * 1.35;
    const len = 4.2 * (1 - k / 15);
    for (let b = 0; b < 4; b++) {
      const q = new THREE.PlaneGeometry(len * 0.95, len);
      q.translate(0, -len / 2, 0);
      q.rotateX(-1.18);
      q.rotateY(b * 1.57 + k * 0.7);
      q.translate(0, y, 0);
      crownParts.push(forceUpNormals(q));
    }
  }
  for (let b = 0; b < 2; b++) {
    const q = new THREE.PlaneGeometry(2, 4);
    q.translate(0, 25, 0);
    q.rotateY(b * 1.57);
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
  maxRocks = 420,
  maxLogs = 160,
  roadsideDensity = 0.80,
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
      hue: 0.20 + rng() * 0.07,
      sat: 0.12,
      lit: 0.74 + rng() * 0.24,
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

  const fernsSmall = sampleGrid(fernSmallStep, 0.45, maxFernsSmall, Math.min(maxAlt, 34), ({ x, z, h }) => {
    const s = 0.55 + rng() * 0.75;
    const sy = s * (0.85 + rng() * 0.32);
    return {
      x,
      z,
      h,
      s,
      sy,
      rx: (rng() - 0.5) * 0.18,
      ry: rng() * Math.PI * 2,
      rz: (rng() - 0.5) * 0.18,
      hue: 0.21 + rng() * 0.06,
      sat: 0.13,
      lit: 0.74 + rng() * 0.24,
    };
  });

  // Tall 3/4-car-height ferns (~1.65m - 2.35m tall) framing clearings and pine bases
  const fernsTall = sampleGrid(fernTallStep, 1.2, maxFernsTall, Math.min(maxAlt, 32), ({ x, z, h }) => {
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
      hue: 0.21 + rng() * 0.06,
      sat: 0.12,
      lit: 0.76 + rng() * 0.22,
    };
  });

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

  return { pines, fernsSmall, fernsTall, rocks, logs };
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

/** Procedural fallback matching dense-forest-terrain.html if GLB maps are unavailable. */
export function buildDenseForestFallbackTextures(maxAniso = 2) {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const makeTex = (w, h, draw, rep) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    t.anisotropy = Math.min(maxAniso, 4);
    if (rep) {
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
    }
    t.needsUpdate = true;
    return t;
  };
  const speckle = (g, w, h, cols, n, lx, ly) => {
    for (let i = 0; i < n; i++) {
      g.fillStyle = cols[(rnd() * cols.length) | 0];
      g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * lx, 1 + rnd() * ly);
    }
  };
  const barkTex = makeTex(
    128,
    256,
    (g, w, h) => {
      g.fillStyle = '#483427';
      g.fillRect(0, 0, w, h);
      speckle(g, w, h, ['#2d1f1d', '#684b32', '#3f2d21', '#856648'], 2200, 3, 18);
    },
    true
  );
  const soilTex = makeTex(
    512,
    512,
    (g, w, h) => {
      g.fillStyle = '#483427';
      g.fillRect(0, 0, w, h);
      speckle(g, w, h, ['#2d1f1d', '#684b32', '#99754d', '#444b2f', '#7a6144'], 18000, 5, 4);
    },
    true
  );
  const makeLeafTex = (cols, frond) =>
    makeTex(
      256,
      256,
      (g) => {
        g.lineCap = 'round';
        for (let i = 0; i < (frond ? 46 : 420); i++) {
          const t = rnd();
          const y = frond ? 250 - i * 5 : 20 + t * 225;
          const side = i % 2 ? 1 : -1;
          const spread = frond ? 90 * (1 - i / 50) : 15 + t * 105;
          const x = 128 + side * (frond ? 2 : rnd() * spread);
          g.strokeStyle = cols[(rnd() * cols.length) | 0];
          g.lineWidth = frond ? 7 : 3;
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(x + side * (frond ? spread : 18), y + (frond ? -18 : 10 + rnd() * 12));
          g.stroke();
        }
        g.strokeStyle = cols[0];
        g.lineWidth = 4;
        g.beginPath();
        g.moveTo(128, 8);
        g.lineTo(128, 256);
        g.stroke();
      },
      false
    );
  const canopyTex = makeLeafTex(['#26391d', '#36522a', '#476331', '#1d2e19'], false);
  const fernTex = makeLeafTex(['#4c6b25', '#6a8a32', '#85993d'], true);
  const rockTex = soilTex.clone();
  rockTex.needsUpdate = true;
  const logTex = barkTex.clone();
  logTex.needsUpdate = true;
  return { soilTex, barkTex, canopyTex, fernTex, rockTex, logTex };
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
    propDist = 195,
    registerSolidLogs = true,
    stoneModels = [],
  }
) {
  const { trunkGeo, crownGeo } = buildDensePineGeometries();
  const crownLodGeo = buildDensePineLodCrownGeometry();
  const fernGeo = buildCrossedFernGeometry();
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

  const trunkMat = new THREE.MeshStandardMaterial({
    color: FOREST_GRADE.base,
    map: barkTex,
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.22,
  });
  const crownMat = new THREE.MeshLambertMaterial({
    map: denseAssets.canopyTex,
    color: 0x8fa181,
    alphaTest: 0.4,
    side: THREE.DoubleSide,
  });
  const fernSmallMat = new THREE.MeshLambertMaterial({
    map: denseAssets.fernTex,
    color: 0x8ea073,
    alphaTest: 0.4,
    side: THREE.DoubleSide,
  });
  const fernTallMat = new THREE.MeshLambertMaterial({
    map: denseAssets.fernTex,
    color: 0x7c8e63,
    alphaTest: 0.4,
    side: THREE.DoubleSide,
  });
  const logMat = new THREE.MeshStandardMaterial({
    color: FOREST_GRADE.base,
    map: logBarkTex,
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.20,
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
      const meshes = parts.map(([geo, mat]) => {
        const im = new THREE.InstancedMesh(geo, mat, items.length);
        im.castShadow = false;
        im.receiveShadow = false;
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
        layers.push({ mesh: meshes[m], minDist: partMin, maxDist: partMax });
      }
    };

    addInstanced(
      b.pines,
      [
        [trunkGeo, trunkMat, 0, pineDist],
        [crownGeo, crownMat, 0, pineLodDist],
        [crownLodGeo, crownMat, pineLodDist, pineDist],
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


    addInstanced(b.logs, [[logGeo, logMat]], -0.14, propDist, (it, idx, gy, meshes, c) => {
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

  function update(cam, frustum, predFocus, distScale = 1.0) {
    const camX = cam.position.x;
    const camZ = cam.position.z;
    const focX = predFocus ? predFocus.x : camX;
    const focZ = predFocus ? predFocus.z : camZ;
    const scale = Math.max(0.8, distScale);

    for (let i = 0; i < chunks.length; i++) {
      const ch = chunks[i];
      if (!frustum.intersectsSphere(ch.sphere)) {
        for (let l = 0; l < ch.layers.length; l++) ch.layers[l].mesh.visible = false;
        continue;
      }
      const dCam = Math.hypot(ch.cx - camX, ch.cz - camZ);
      const dFoc = Math.hypot(ch.cx - focX, ch.cz - focZ);
      const d = Math.min(dCam, dFoc);
      for (let l = 0; l < ch.layers.length; l++) {
        const layer = ch.layers[l];
        const minD = layer.minDist > 0 ? layer.minDist * scale : -1;
        layer.mesh.visible = d > minD && d <= layer.maxDist * scale;
      }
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
