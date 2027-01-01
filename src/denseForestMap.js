/**
 * Era 2 — Dense Forest Map Builder (Levels 11–20, Three.js r128 compatible).
 *
 * Built completely from scratch with zero external assets (100% procedural PBR textures & geometries):
 *  - Narrow winding wet-mud trails & glossy ochre-brown tire ruts
 *  - Towering buttress-root redwoods & jungle canopy trees with 2-tier progressive LOD streaming
 *  - Dense arched emerald fern walls, overhanging shrubs & drooping catenary liana vines
 *  - Hero Mossy Waterfall Rock Arch over the shallow reflective forest river at (-10, -42)
 *  - Rocky mossy stream rapids corridor & deep standing-water mud bog pits
 *  - Fallen mossy logs & wet river boulders acting as real solid hazards
 *  - Humid emerald-gold canopy sky dome, volumetric sun shafts, drifting jungle mist & floating spores
 *  - Pre-rendered 130x130 offscreen minimap bitmap
 */
import * as THREE from 'three';
import {
  clamp as nClamp,
  lerp as nLerp,
  smoothstep as nSmooth,
  fbm2D,
  ridgedNoise2D,
  warpedFbm2D,
  computeHeightFieldAO,
} from './noise.js';
import { createReactiveWater } from './waterSystem.js';
import {
  applyTerrainPbrEnhancement,
  createWaterfallShaderMaterial,
} from './envShaders.js';
import {
  LOD_NEAR,
  LOD_MID,
  computePredictiveFocus,
  groupItemsIntoChunks,
  classifyChunkLod,
  stepStreamingBudget,
} from './worldStreamer.js';
import {
  groundTreeTransform,
} from './modelLibrary.js';
import {
  FOG_HAZE_COLOR,
  FOG_HAZE_DENSITY,
  FOREST_SKY_FOG_COLOR,
  FOREST_SKY_FOG_DENSITY,
  FOREST_GRADE,
  computeTerrainTrailColor,
  generateDenseForestScatterSpecs,
  mountDenseForestChunkedWorld,
} from './denseForestTerrain.js';
import {
  roadSculptDelta,
  computeCuratedPlacements,
  buildLevelCourseSpec,
} from './levelCourse.js';
import { buildObstacleGrid, WHEEL_OFFSETS } from './vehiclePhysics.js';
import { createStaticEnvProps } from './staticEnvProps.js';
import { createChunkedTerrain, bakeTreeShadowAOIntoGrid } from './terrainChunks.js';
import { mountEqualCountFixedStones } from './stonePlacer.js';

const FOREST_WATER = -1.25;
const FOREST_ROAD_HALF_W = 5.0;
const FOREST_FOG_COLOR = FOREST_SKY_FOG_COLOR;
const FOREST_FOG_DENSITY = FOREST_SKY_FOG_DENSITY;

/** Winding shallow jungle river flowing directly beneath the Waterfall Arch (-10, -42) & East Rapids (96, 2). */
const forestRiverZ = (x) => -24 + 26 * Math.sin((x - 18) / 55);

/** Deep mud bog pits positioned directly inside low road dips along the F0–F5 rally network. */
const FOREST_MUD_PITS = [
  [16, 112, 12.0],    // F0 Central entry dip (Lv 11)
  [-116, 98, 13.0],   // F1 West Fern Hollow basin
  [132, 92, 12.0],    // F2 East Rapids approach hollow
  [34, -168, 14.0],   // F3 North Ridge mud bowl
  [10, 214, 16.0],    // F3 South Monsoon bog
  [-178, 128, 13.0],  // F3 SW Redwood hollow
  [186, -86, 13.0],   // F3 NE Deep Canopy sink
];

/** Rocky jungle rapids zones for authentic wheel articulation & splashy boulder weaving. */
const FOREST_RAPIDS_ZONES = [
  [96, 2, 34],
  [42, -18, 28],
  [-10, -42, 22],
  [202, 6, 28],
];

function isInMudPit(x, z) {
  for (let i = 0; i < FOREST_MUD_PITS.length; i++) {
    const [cx, cz, r] = FOREST_MUD_PITS[i];
    const dx = x - cx;
    const dz = z - cz;
    if (dx * dx + dz * dz < r * r) return true;
  }
  return false;
}

function mudPitFactor(x, z) {
  let best = 0;
  for (let i = 0; i < FOREST_MUD_PITS.length; i++) {
    const [cx, cz, r] = FOREST_MUD_PITS[i];
    const d = Math.hypot(x - cx, z - cz);
    if (d < r) {
      const f = nSmooth(1 - d / r);
      if (f > best) best = f;
    }
  }
  return best;
}

function forestRockyAt(x, z) {
  let best = 0;
  for (let i = 0; i < FOREST_RAPIDS_ZONES.length; i++) {
    const [cx, cz, r] = FOREST_RAPIDS_ZONES[i];
    const f = nSmooth(1 - Math.hypot(x - cx, z - cz) / r);
    if (f > best) best = f;
  }
  return best;
}

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Merge BufferGeometries (position, normal, uv) into one fast InstancedMesh geometry. */
function mergeSimple(geos) {
  let totalVerts = 0;
  const nis = geos.map((g) => {
    const ni = g.index ? g.toNonIndexed() : g.clone();
    if (!ni.attributes.normal) ni.computeVertexNormals();
    totalVerts += ni.attributes.position.count;
    return ni;
  });
  const pos = new Float32Array(totalVerts * 3);
  const nrm = new Float32Array(totalVerts * 3);
  const uv = new Float32Array(totalVerts * 2);
  let off = 0;
  for (const g of nis) {
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const u = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const i3 = (off + i) * 3;
      const i2 = (off + i) * 2;
      pos[i3] = p.getX(i);
      pos[i3 + 1] = p.getY(i);
      pos[i3 + 2] = p.getZ(i);
      nrm[i3] = n.getX(i);
      nrm[i3 + 1] = n.getY(i);
      nrm[i3 + 2] = n.getZ(i);
      if (u) {
        uv[i2] = u.getX(i);
        uv[i2 + 1] = u.getY(i);
      }
    }
    off += p.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setAttribute('uv2', new THREE.BufferAttribute(uv.slice(), 2));
  return out;
}



/** Procedural redwood fibrous dark bark texture (rich warm cedar-mahogany crevices with green moss). */
function createRedwoodBarkTexture(maxAniso = 4) {
  const size = 256;
  const c = document.createElement('canvas'); c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const groove = ridgedNoise2D(u * 14, v * 3.5, { octaves: 3, seed: 421 });
      const micro = fbm2D(u * 28, v * 12, { octaves: 2, seed: 887 });
      const moss = nSmooth((0.46 - v + micro * 0.25) / 0.28) * nSmooth((groove - 0.25) / 0.5) * 0.72;
      const r = nClamp(nLerp(56 + groove * 44 + micro * 16, 48, moss), 0, 255);
      const g = nClamp(nLerp(36 + groove * 24 + micro * 10, 74, moss), 0, 255);
      const b = nClamp(nLerp(24 + groove * 16 + micro * 7, 32, moss), 0, 255);
      const i = (y * size + x) * 4;
      img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.encoding = THREE.sRGBEncoding;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = maxAniso;
  t.needsUpdate = true;
  return t;
}

/** Overhead drooping catenary jungle liana vine drape geometry. */
function buildVineCurtainGeo() {
  const parts = [];
  for (let s = 0; s < 3; s++) {
    const zOff = (s - 1) * 1.6;
    const sag = 1.4 + s * 0.45;
    const pts = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const x = nLerp(-5.8, 5.8, t);
      const y = Math.pow(Math.abs(t - 0.5) * 2, 1.8) * sag + Math.sin(t * Math.PI * 3 + s) * 0.18;
      pts.push(new THREE.Vector3(x, y, zOff + Math.sin(t * Math.PI * 2 + s) * 0.35));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    parts.push(new THREE.TubeGeometry(curve, 12, 0.055 + s * 0.014, 4, false));
  }
  // Vertical hanging vine tendrils dropping lightly at the outer edges (never blocking view center)
  for (const side of [-4.6, -3.5, 3.6, 4.7]) {
    const drop = 2.6 + Math.abs(side) * 0.35;
    const pts = [
      new THREE.Vector3(side, 1.2, 0),
      new THREE.Vector3(side + Math.sin(side) * 0.25, 1.2 - drop * 0.5, 0.2),
      new THREE.Vector3(side - Math.sin(side) * 0.18, 1.2 - drop, -0.1),
    ];
    parts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 6, 0.036, 4, false));
  }
  return mergeSimple(parts);
}

/** Perturb rock geometry deterministically for mossy cliffs, boulders & waterfall arch stone. */
function noisyRock(geo, amp, freq, seed) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = fbm2D(x * freq + y * 0.4, z * freq - y * 0.3, { octaves: 3, seed });
    const r = ridgedNoise2D(x * freq * 1.1, z * freq * 1.1, { octaves: 2, seed: seed + 17 });
    const s = nClamp(1 + (n * 0.65 + (r - 0.5) * 0.55) * amp, 0.68, 1.42);
    p.setXYZ(i, x * s, y * s, z * s);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Create the complete self-contained Dense Forest 3D world (Era 2, Levels 11–20).
 */
export function createDenseForestMap(scene, opts) {
  const {
    isMobile = false,
    isLowRam = false,
    isSoftwareGl = false,
    maxAniso = 4,
    sunDir,
    terrainTex,
    rockTex,
    mossyRockTex,
    puddleMap,
    stoneModels = [],
    envModels,
    fogNear = 36,
    fogFar = 148,
    ensureUV2 = (g) => g,
  } = opts;

  const isLowEnd = isSoftwareGl || isLowRam;
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);

  const denseAssets = envModels.denseTerrain;
  const redwoodBarkTex = denseAssets ? denseAssets.barkTex : createRedwoodBarkTexture(maxAniso);

  // ── 1. Logical connected Dense Forest Rally Road Network (F0–F5) ──
  const routes = [
    // F0 Central Expedition Spine: Base Camp -> Mud Entry -> Waterfall Arch -> North Ridge
    [[0, 175], [0, 166], [16, 112], [22, 54], [8, -2], [-10, -42], [-24, -92], [-44, -152]],
    // F1 West Fern Hollow Circuit
    [[0, 166], [-68, 152], [-116, 98], [-118, 22], [-78, -32], [-10, -42]],
    // F2 East Rocky Rapids Circuit
    [[0, 166], [74, 148], [132, 92], [138, 22], [92, -18], [38, -32], [-10, -42]],
    // F3 Outer Rainforest Expedition Ring
    [[-44, -152], [34, -168], [124, -146], [186, -86], [204, 10], [178, 116], [108, 188], [10, 214], [-98, 194], [-178, 128], [-212, 22], [-206, -90], [-144, -162], [-44, -152]],
    // F4 West Arch Approach Connector
    [[-10, -42], [-92, -48], [-158, -68], [-206, -90]],
    // F5 East Rapids Connector
    [[138, 22], [204, 10]],
  ];

  const baseH = (x, z) => {
    const rolling = warpedFbm2D(x * 0.0082, z * 0.0082, { octaves: 3, warpStrength: 0.55, seed: 311 });
    const detail = fbm2D(x * 0.022, z * 0.022, { octaves: 2, seed: 719 });
    const ridge = ridgedNoise2D(x * 0.011, z * 0.011, { octaves: 2, seed: 947 });
    // Steep outer jungle canyon basin walls conceal the horizon naturally!
    const northRidge = 18 * Math.exp(-((x + 40) ** 2 + (z + 185) ** 2) / 15000);
    const westCliff = 16 * Math.exp(-((x + 250) ** 2 + (z + 20) ** 2) / 14000);
    const eastRidge = 14 * Math.exp(-((x - 245) ** 2 + (z - 25) ** 2) / 15000);
    const dist = Math.hypot(x, z);
    const rim = Math.max(0, dist - 255) * (0.36 + ridge * 0.14);
    return 4.2 + rolling * 5.8 + detail * 0.72 + northRidge + westCliff + eastRidge + rim;
  };

  const roadBaseY = (x, z) => {
    const rDist = Math.abs(z - forestRiverZ(x));
    const bogDip = mudPitFactor(x, z) * 0.95;
    const raw = nLerp(FOREST_WATER - 0.55, baseH(x, z) * 0.86, nSmooth((rDist - 6) / 30));
    return raw - bogDip + roadSculptDelta(x, z, 'forest');
  };

  const pts = [];
  const cells = {};
  const curves = routes.map((r) =>
    new THREE.CatmullRomCurve3(r.map((p) => new THREE.Vector3(p[0], 0, p[1]))).getSpacedPoints(380)
  );
  curves.forEach((c) => {
    c.forEach((p) => {
      const q = [p.x, p.z, roadBaseY(p.x, p.z)];
      pts.push(q);
      const k = Math.floor(p.x / 22) + ',' + Math.floor(p.z / 22);
      (cells[k] = cells[k] || []).push(q);
    });
  });

  function nearRoad(x, z) {
    let best = 484;
    let y = 0;
    const i = Math.floor(x / 22);
    const j = Math.floor(z / 22);
    for (let a = -1; a <= 1; a++) {
      for (let b = -1; b <= 1; b++) {
        const list = cells[(i + a) + ',' + (j + b)];
        if (!list) continue;
        for (let k = 0; k < list.length; k++) {
          const p = list[k];
          const q = (p[0] - x) ** 2 + (p[1] - z) ** 2;
          if (q < best) {
            best = q;
            y = p[2];
          }
        }
      }
    }
    return [Math.sqrt(best), y];
  }

  function H(x, z) {
    const [rd, y] = nearRoad(x, z);
    let h = baseH(x, z);
    // Carve shallow dark winding river channel
    const rDist = Math.abs(z - forestRiverZ(x));
    h = nLerp(h, FOREST_WATER - 1.35, nSmooth(1 - rDist / 16));
    // Carve slightly deeper mud bog bowls so glossy standing mud water pools in them
    const mf = mudPitFactor(x, z);
    if (mf > 0) h -= mf * 0.35;
    return nLerp(h, y, nSmooth((22 - rd) / 14));
  }

  // ── 2. Heightfield mesh & exact triangle lookup ──
  const N = isLowEnd ? 144 : (isMobile ? 168 : 196);
  const S = 680;
  const G = new Float32Array((N + 1) * (N + 1));
  for (let j = 0; j <= N; j++) {
    for (let i = 0; i <= N; i++) {
      G[j * (N + 1) + i] = H((i * S) / N - S / 2, (j * S) / N - S / 2);
    }
  }

  function hAt(x, z) {
    const u = nClamp(((x + S / 2) / S) * N, 0, N - 0.001);
    const w = nClamp(((z + S / 2) / S) * N, 0, N - 0.001);
    const i = u | 0;
    const j = w | 0;
    const fx = u - i;
    const fz = w - j;
    const k = j * (N + 1) + i;
    const hA = G[k], hB = G[k + 1], hC = G[k + N + 1], hD = G[k + N + 2];
    if (fx + fz <= 1) return hA + (hB - hA) * fx + (hC - hA) * fz;
    return hD + (hC - hD) * (1 - fx) + (hB - hD) * (1 - fz);
  }

  const tg = new THREE.PlaneGeometry(S, S, N, N);
  tg.rotateX(-Math.PI / 2);
  const P = tg.attributes.position;
  const col = new Float32Array(P.count * 3);
  const terrainAO = computeHeightFieldAO(G, N, S / N, 1.15, 0.48);

  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), z = P.getZ(i), h = G[i];
    P.setY(i, h);
    const slope = Math.hypot(hAt(x + 3, z) - hAt(x - 3, z), hAt(x, z + 3) - hAt(x, z - 3)) / 6;
    const micro = fbm2D(x * 0.06, z * 0.06, { octaves: 2, seed: 617 });
    const rdDist = nearRoad(x, z)[0];

    // Multi-tone lush vegetated ground palette (sunlit meadow sage, deep emerald fern shade, warm olive moss)
    const macro = fbm2D(x * 0.018 + micro * 0.14, z * 0.018 - micro * 0.12, { octaves: 2, seed: 823 });
    const tc = computeTerrainTrailColor(rdDist, FOREST_ROAD_HALF_W);
    const mudAmt = Math.max(mudPitFactor(x, z), nSmooth((FOREST_WATER + 0.95 - h) / 1.35) * 0.78);
    const mossMask = nSmooth((rdDist - FOREST_ROAD_HALF_W + 0.05) / 2.6) * (1.0 - mudAmt * 0.72) * (1.0 - nSmooth((slope - 0.52) / 0.30) * 0.45) * (0.76 + micro * 0.24);
    const mWarm = nClamp(macro * 0.5 + 0.5, 0, 1);
    const mFern = nSmooth((micro - 0.10) / 0.55);
    const mossColR = nLerp(nLerp(0.11, 0.25, mWarm), 0.32, mFern * 0.38);
    const mossColG = nLerp(nLerp(0.48, 0.70, mWarm), 0.62, mFern * 0.32);
    const mossColB = nLerp(nLerp(0.10, 0.15, mWarm), 0.17, mFern * 0.28);
    const trR = tc.r * 0.94, trG = tc.g * 0.80, trB = tc.b * 0.64;
    const gr = nLerp(trR, mossColR, mossMask * 0.90);
    const gg = nLerp(trG, mossColG, mossMask * 0.90);
    const gb = nLerp(trB, mossColB, mossMask * 0.90);
    const slopeDark = nClamp(nSmooth((slope - 0.48) / 0.35) * 0.32 + forestRockyAt(x, z) * 0.14, 0, 0.42);
    const canopyPatchShade = 1.0 - nSmooth((0.18 - macro) / 0.45) * mossMask * 0.20;
    const shade = (1.0 + micro * 0.08) * canopyPatchShade * (1.0 - mudAmt * 0.24) * (1.0 - slopeDark * 0.85) * (0.16 + terrainAO[i] * 0.84);
    col[i * 3] = gr * shade;
    col[i * 3 + 1] = gg * shade;
    col[i * 3 + 2] = gb * shade;
  }
  tg.setAttribute('color', new THREE.BufferAttribute(col, 3));
  ensureUV2(tg);
  tg.computeVertexNormals();

  const forestSoilTex = denseAssets.soilTex.clone();
  forestSoilTex.wrapS = THREE.RepeatWrapping;
  forestSoilTex.wrapT = THREE.RepeatWrapping;
  forestSoilTex.repeat.set(76, 76);
  forestSoilTex.needsUpdate = true;

  const landMat = new THREE.MeshStandardMaterial({
    color: 0xd4dfd0,
    vertexColors: true,
    map: forestSoilTex,
    normalMap: terrainTex ? terrainTex.normalMap : null,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: terrainTex ? terrainTex.roughnessMap : null,
    roughness: 1.0,
    metalness: 0.0,
    envMapIntensity: 0.06,
  });
  applyTerrainPbrEnhancement(landMat, FOREST_WATER, { wetHeight: 1.15, breakupStrength: 0.06, snowHeight: 25.0, snowBand: 4.5, compactNoise: isMobile || isLowEnd });
  const forestTerrain = createChunkedTerrain(group, tg, landMat, {
    N, S, tiles: 6, receiveShadow: true, maxDist: isLowEnd ? 480 : (isMobile ? 580 : 740),
  });

  // ── 3. Photorealistic flowing jungle river & rapids water ──
  const forestFlowAt = (x, z) => {
    const rZ = forestRiverZ(x);
    const d = Math.abs(z - rZ);
    const slope = (26 / 55) * Math.cos((x - 18) / 55);
    const inv = 1 / Math.hypot(1, slope);
    const rapidBoost = Math.hypot(x - 96, z - 2) < 42 ? 1.25 : 0.88;
    const w = Math.max(0.18, 1 - d / 26);
    return [inv * rapidBoost * w, slope * inv * rapidBoost * w];
  };
  const water = createReactiveWater(group, {
    size: S,
    waterLevel: FOREST_WATER,
    heightAt: hAt,
    flowAt: forestFlowAt,
    sunDir,
    fogColor: FOREST_FOG_COLOR,
    fogNear,
    fogFar,
    fogDensity: FOREST_FOG_DENSITY,
    reflWidth: 192,
    reflHeight: 108,
    segments: isLowEnd ? 32 : (isMobile ? 40 : 104),
    depthRes: isLowEnd ? 128 : 256,
    mobileFast: isMobile || isLowEnd,
  });

  // ── 4. Standing glossy brown mud bog puddle planes inside every mud pit (flush on unified terrain) ──
  const bogPuddleMat = new THREE.MeshStandardMaterial({
    map: puddleMap,
    color: 0x382a1e,
    transparent: true,
    opacity: 0.78,
    roughness: 0.07,
    metalness: 0.26,
    envMapIntensity: 1.50,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const bogGeo = new THREE.CircleGeometry(1, 20);
  bogGeo.rotateX(-Math.PI / 2);
  FOREST_MUD_PITS.forEach(([cx, cz, r]) => {
    const m = new THREE.Mesh(bogGeo, bogPuddleMat);
    m.position.set(cx, hAt(cx, cz) + 0.035, cz);
    m.scale.set(r * 0.72, 1, r * 0.58);
    group.add(m);
  });

  // Scatter smaller standing mud puddles on damp forest trail bends & stream approaches
  const forestRoadPuddles = [];
  const puddleRng = makeRng(5197);
  curves.forEach((c) => {
    for (let i = 10; i < c.length - 10; i += 14) {
      const p = c[i];
      if (isInMudPit(p.x, p.z)) continue;
      const rDist = Math.abs(p.z - forestRiverZ(p.x));
      const h = hAt(p.x, p.z);
      if (h > FOREST_WATER + 0.14 && (rDist < 42 || h < FOREST_WATER + 2.35)) {
        const px = p.x + (puddleRng() - 0.5) * 3.0;
        const pz = p.z + (puddleRng() - 0.5) * 3.0;
        const ph = hAt(px, pz);
        if (ph < FOREST_WATER + 0.12) continue;
        const rx = 2.0 + puddleRng() * 1.9;
        const rz = 1.6 + puddleRng() * 1.5;
        forestRoadPuddles.push({ x: px, z: pz, r: Math.max(rx, rz) });
        const pm = new THREE.Mesh(bogGeo, bogPuddleMat);
        pm.position.set(px, ph + 0.03, pz);
        pm.rotation.y = puddleRng() * Math.PI;
        pm.scale.set(rx, 1, rz);
        group.add(pm);
      }
    }
  });

  // ── 5. Hero Mossy Waterfall Rock Arch spanning (-10, -42) (Image 1!) ──
  const solid = [];
  const mossyArchMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: mossyRockTex.map,
    normalMap: mossyRockTex.normalMap,
    normalScale: new THREE.Vector2(1.5, 1.5),
    roughnessMap: mossyRockTex.roughnessMap,
    aoMap: mossyRockTex.aoMap,
    aoMapIntensity: 0.95,
    roughness: 0.88,
    metalness: 0.06,
    envMapIntensity: 0.82,
  });

  const archGroup = new THREE.Group();
  const archX = -10, archZ = -42;
  const archBaseY = Math.max(FOREST_WATER - 0.5, hAt(archX, archZ));
  archGroup.position.set(archX, archBaseY, archZ);
  archGroup.rotation.y = 0.22; // angled organically to frame incoming trail!

  // Left & right monumental rock buttress pillars (wide 15m clear driving lane between colliders!)
  for (const side of [-1, 1]) {
    const pGeo = noisyRock(new THREE.CylinderGeometry(3.8, 6.2, 15.5, 10, 4), 0.28, 0.22, side < 0 ? 113 : 229);
    const pillar = new THREE.Mesh(pGeo, mossyArchMat);
    pillar.position.set(side * 10.6, 6.2, 0);
    pillar.castShadow = !isLowRam;
    pillar.receiveShadow = true;
    archGroup.add(pillar);

    // Register solid rock pillar well clear of road center
    const wx = archX + Math.cos(0.22) * side * 10.6;
    const wz = archZ - Math.sin(0.22) * side * 10.6;
    solid.push({
      x: wx, z: wz, r: 4.4, type: 'cliff', hp: 1, broken: false,
      mesh: pillar, py: 6.2,
      origLocal: { x: side * 10.6, y: 6.2, z: 0, parentRotY: 0.22 },
    });
  }

  // Sweeping vaulted overhanging rock arch crown (clearance > 7.8m overhead)
  const archRingGeo = noisyRock(new THREE.TorusGeometry(10.8, 3.35, 10, 22, Math.PI), 0.24, 0.20, 409);
  const archRing = new THREE.Mesh(archRingGeo, mossyArchMat);
  archRing.position.set(0, 7.6, 0);
  archRing.scale.set(1.0, 0.85, 1.38);
  archRing.castShadow = !isLowRam;
  archRing.receiveShadow = true;
  archGroup.add(archRing);

  // Animated translucent cascading waterfall curtains pouring down right flank of the arch into the river!
  const wfMat = createWaterfallShaderMaterial({
    fogColor: FOREST_FOG_COLOR,
    fogNear,
    fogFar,
    fogDensity: FOREST_FOG_DENSITY,
    speed: 3.6,
  });
  const wfUniforms = wfMat.uniforms;

  // 3 staggered waterfall ribbons cascading beside the arch opening into the stream
  for (let i = 0; i < 3; i++) {
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(3.8 + i * 1.4, 15.8), wfMat);
    sheet.position.set(5.4 + i * 2.1, 7.2, 2.2 - i * 1.1);
    sheet.rotation.y = -0.35 + i * 0.12;
    archGroup.add(sheet);
  }
  // Whitewater mist puff ring at the base of the cascade
  const wfSprayGeo = new THREE.BufferGeometry();
  const wfPts = [];
  const rngWf = makeRng(808);
  const wfSprayN = isLowEnd ? 72 : 140;
  for (let i = 0; i < wfSprayN; i++) {
    wfPts.push(3.5 + rngWf() * 7.5, rngWf() * 4.5, -1.5 + rngWf() * 5.0);
  }
  wfSprayGeo.setAttribute('position', new THREE.Float32BufferAttribute(wfPts, 3));
  const wfSprayMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: wfUniforms.uTime,
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      void main() {
        vec3 p = position;
        p.y = mod(p.y + uTime * 1.4, 4.6);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp(240.0 / max(-mv.z, 0.5), 1.5, 18.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        gl_FragColor = vec4(0.902, 0.957, 0.925, (1.0 - d * 2.0) * 0.42);
      }
    `,
    transparent: true,
    depthWrite: false,
  });
  const wfSpray = new THREE.Points(wfSprayGeo, wfSprayMat);
  archGroup.add(wfSpray);
  group.add(archGroup);

  // ── 6. Sparse accent legacy GLB trees (~90% reduced) + tall dense-forest pines & ferns ──
  const { trees: T_GLB } = envModels;
  const streamChunks = [];
  const dm = new THREE.Object3D();
  const tintC = new THREE.Color();

  const qScale = isLowEnd ? 0.62 : (isMobile ? 0.85 : 1.0);
  const rng = makeRng(2026);
  // Sparse multi-species accent trees (trimmed for higher FPS)
  const pineSlots = computeCuratedPlacements({
    count: Math.round(40 * qScale),
    seed: 3101,
    bounds: [-275, 275, -265, 265],
    clusters: [{ x: -65, z: 105, r: 58 }, { x: 75, z: 95, r: 56 }, { x: -35, z: -125, r: 55 }],
    clusterShare: 0.25,
    lo: 1.15,
    hi: 1.78,
    aspectSpread: 0.12,
  });
  const oakSlots = computeCuratedPlacements({
    count: Math.round(32 * qScale),
    seed: 3209,
    bounds: [-270, 270, -260, 260],
    clusters: [{ x: -85, z: 18, r: 52 }, { x: 65, z: 22, r: 54 }],
    clusterShare: 0.25,
    lo: 1.12,
    hi: 1.72,
    aspectSpread: 0.12,
  });
  const ashSlots = computeCuratedPlacements({
    count: Math.round(28 * qScale),
    seed: 3313,
    bounds: [-275, 275, -265, 250],
    clusters: [{ x: -42, z: -182, r: 62 }, { x: 145, z: -158, r: 56 }],
    clusterShare: 0.25,
    lo: 1.15,
    hi: 1.78,
    aspectSpread: 0.12,
  });
  const birchSlots = computeCuratedPlacements({
    count: Math.round(25 * qScale),
    seed: 3389,
    bounds: [-270, 270, -260, 260],
    clusters: [{ x: -115, z: 85, r: 48 }, { x: 92, z: -72, r: 48 }],
    clusterShare: 0.25,
    lo: 1.12,
    hi: 1.72,
    aspectSpread: 0.12,
  });

  const filterTreeSlots = (slots, colR, tallMult = 1.12) => {
    const out = [];
    for (let i = 0; i < slots.length; i++) {
      const sl = slots[i];
      const h = hAt(sl.x, sl.z);
      const rd = nearRoad(sl.x, sl.z)[0];
      if (h < FOREST_WATER + 0.15 || rd < 5.1 || Math.hypot(sl.x, sl.z - 166) < 13.5 || Math.hypot(sl.x + 10, sl.z + 42) < 15.5) continue;
      const nt = fbm2D(sl.x * 0.04, sl.z * 0.04, { octaves: 2, seed: 733 }) * 0.12;
      const sW = sl.sW;
      const sH = sl.sH * tallMult;
      out.push({ x: sl.x, z: sl.z, h, sW, sH, rotY: sl.rotY, nt, colR });
    }
    return out;
  };
  const rwItems = filterTreeSlots(pineSlots, 0.62, 1.24);
  const brItems = filterTreeSlots(oakSlots, 0.64, 1.12);
  const ashItems = filterTreeSlots(ashSlots, 0.56, 1.18);
  const birchItems = filterTreeSlots(birchSlots, 0.40, 1.16);
  const willowItems = [];
  for (let i = 0; i < Math.round(20 * qScale); i++) {
    const wx = -255 + rng() * 510;
    const wz = forestRiverZ(wx) + (rng() < 0.5 ? -1 : 1) * (9.5 + rng() * 14);
    const wh = hAt(wx, wz);
    if (wh < FOREST_WATER + 0.12 || nearRoad(wx, wz)[0] < 5.2 || Math.hypot(wx + 10, wz + 42) < 17) continue;
    const sW = 1.05 + rng() * 0.45;
    willowItems.push({ x: wx, z: wz, h: wh, sW, sH: sW * (1.02 + rng() * 0.18), rotY: rng() * 6.283, nt: (rng() - 0.5) * 0.12, colR: 0.58 });
  }

  function addSpeciesChunks(items, treeAsset) {
    const rawChunks = groupItemsIntoChunks(items, 72);
    rawChunks.forEach((rc) => {
      const cnt = rc.items.length;
      if (!cnt) return;
      const trunkM = new THREE.InstancedMesh(treeAsset.barkGeo, treeAsset.barkMat, cnt);
      const folM = treeAsset.leafGeo && treeAsset.leafMat
        ? new THREE.InstancedMesh(treeAsset.leafGeo, treeAsset.leafMat, cnt)
        : null;
      const midM = new THREE.InstancedMesh(treeAsset.lodGeo, treeAsset.lodMat, cnt);
      trunkM.castShadow = false;
      trunkM.receiveShadow = true;
      trunkM.frustumCulled = false;
      trunkM.visible = false;
      group.add(trunkM, midM);
      if (folM) {
        folM.castShadow = false;
        folM.receiveShadow = false;
        if (treeAsset.depthMat) folM.customDepthMaterial = treeAsset.depthMat;
        folM.frustumCulled = false;
        folM.visible = false;
        group.add(folM);
      }
      midM.castShadow = false;
      midM.receiveShadow = false;
      midM.frustumCulled = false;
      midM.visible = true;

      const ms = folM ? [trunkM, folM] : [trunkM];
      for (let i = 0; i < cnt; i++) {
        const it = rc.items[i];
        const gy = groundTreeTransform(dm, it.x, it.z, hAt, treeAsset.trunkR, it.sW, it.sH, it.rotY, 0.22);
        it.h = gy;
        trunkM.setMatrixAt(i, dm.matrix);
        if (folM) folM.setMatrixAt(i, dm.matrix);
        midM.setMatrixAt(i, dm.matrix);

        const shade = 0.88 + it.nt * 0.5;
        tintC.setRGB(shade * 0.94, shade * 1.00, shade * 0.92);
        trunkM.setColorAt(i, tintC);
        if (folM) folM.setColorAt(i, tintC);
        midM.setColorAt(i, tintC);

        solid.push({
          x: it.x, z: it.z, r: Math.min(1.85, it.colR * it.sW),
          canopyBaseY: it.h + Math.max(2.8, it.sH * 3.0), maxBranches: 2, branchesBroken: 0,
          type: 'pine', permanent: true, hp: 1, broken: false,
          ms, midMesh: midM, idx: i, h: it.h, s: it.sW, sW: it.sW, sH: it.sH, rotY: it.rotY,
          origTint: [tintC.r, tintC.g, tintC.b],
        });
      }
      trunkM.instanceMatrix.needsUpdate = true;
      if (trunkM.instanceColor) trunkM.instanceColor.needsUpdate = true;
      if (folM) {
        folM.instanceMatrix.needsUpdate = true;
        if (folM.instanceColor) folM.instanceColor.needsUpdate = true;
      }
      midM.instanceMatrix.needsUpdate = true;
      if (midM.instanceColor) midM.instanceColor.needsUpdate = true;

      const cy = (rc.minY + rc.maxY) * 0.5 + 9.0;
      const rad = Math.hypot(72 * 0.74, (rc.maxY - rc.minY) * 0.5) + 18.0;
      streamChunks.push({
        cx: rc.cx,
        cz: rc.cz,
        sphere: new THREE.Sphere(new THREE.Vector3(rc.cx, cy, rc.cz), rad),
        nearMeshes: ms,
        shadowMeshes: [],
        midMesh: midM,
        lod: LOD_MID,
        alwaysMid: false,
      });
    });
  }

  addSpeciesChunks(rwItems, T_GLB.pine);
  addSpeciesChunks(brItems, T_GLB.oak);
  addSpeciesChunks(ashItems, T_GLB.ash);
  addSpeciesChunks(birchItems, T_GLB.birch);
  addSpeciesChunks(willowItems, T_GLB.willow);

  // ── 7. Dense-Forest-Terrain tall layered pines, crossed ferns (short + tall), rocks & fallen logs ──
  const forestDenseSpec = generateDenseForestScatterSpecs({
    bounds: [-325, 325, -325, 325],
    waterLevel: FOREST_WATER,
    minAboveWater: 0.14,
    maxAlt: 27,
    roadHalfW: FOREST_ROAD_HALF_W,
    hAt,
    roadDistAt: (px, pz) => nearRoad(px, pz)[0],
    skipPoint: (px, pz) => Math.hypot(px, pz - 166) < 11.5 || Math.hypot(px + 10, pz + 42) < 14.5,
    densityScale: qScale,
    pineStep: isLowEnd ? 8.8 : (isMobile ? 8.0 : 7.0),
    fernSmallStep: isLowEnd ? 4.6 : (isMobile ? 3.9 : 2.9),
    fernTallStep: isLowEnd ? 7.4 : (isMobile ? 6.4 : 5.2),
    rockStep: 12.5,
    logStep: 19.0,
    maxPines: isLowEnd ? 1050 : (isMobile ? 1400 : 2200),
    maxFernsSmall: isLowEnd ? 1300 : (isMobile ? 2100 : 5200),
    maxFernsTall: isLowEnd ? 640 : (isMobile ? 920 : 1750),
    maxGrassTufts: isLowEnd ? 700 : (isMobile ? 1050 : 2600),
    maxRocks: isLowEnd ? 280 : (isMobile ? 340 : 420),
    maxLogs: isLowEnd ? 120 : (isMobile ? 150 : 185),
    roadsideDensity: 0.58,
    seed: 7801,
  });
  // Bake directional canopy shadows + contact AO into terrain vertex colors (0 ms runtime GPU cost!)
  bakeTreeShadowAOIntoGrid(col, {
    N, S,
    trees: [...forestDenseSpec.pines, ...solid.filter((o) => o.type === 'pine' || o.type === 'broadleaf')],
    sunDir,
    baseShadowRadius: 4.3,
    shadowStrength: 0.38,
    contactRadius: 1.9,
    contactStrength: 0.28,
  });
  forestTerrain.applyBakedColors(col);
  const forestDenseField = mountDenseForestChunkedWorld(group, {
    denseAssets,
    spec: forestDenseSpec,
    hAt,
    solid,
    chunkSize: 72,
    pineLodDist: isLowEnd ? 48 : (isMobile ? 66 : 145),
    pineDist: isLowEnd ? 320 : (isMobile ? 390 : 540),
    fernSmallDist: isLowEnd ? 32 : (isMobile ? 42 : 84),
    fernTallDist: isLowEnd ? 48 : (isMobile ? 62 : 132),
    grassDist: isLowEnd ? 28 : (isMobile ? 36 : 72),
    propDist: isLowEnd ? 92 : (isMobile ? 115 : 195),
    registerSolidLogs: true,
    stoneModels,
    castSh: !isMobile && !isLowRam,
    isMobile: isMobile || isLowEnd,
  });

  // ── 8. Overhead drooping jungle liana vines spanning narrow muddy trails (Image 2!) ──
  const vineGeo = buildVineCurtainGeo();
  const vineMat = new THREE.MeshStandardMaterial({ color: 0x3b6e28, roughness: 0.88, metalness: 0.0 });
  const canopyAnchors = [...rwItems, ...brItems, ...forestDenseSpec.pines.slice(0, 800)];
  const vinePts = [];
  curves.forEach((c) => {
    for (let i = 14; i < c.length - 14; i += 24) {
      const p = c[i];
      const a = c[i - 1], b = c[i + 1];
      const dx = b.x - a.x, dz = b.z - a.z;
      const len = Math.hypot(dx, dz) || 1;
      const rx = dz / len, rz = -dx / len;
      const yaw = Math.atan2(dx, dz);
      const vh = hAt(p.x, p.z);
      if (vh < FOREST_WATER + 0.3 || Math.hypot(p.x + 10, p.z + 42) < 14) continue;
      let hasL = false, hasR = false;
      for (let t = 0; t < canopyAnchors.length; t++) {
        const tr = canopyAnchors[t];
        const vx = tr.x - p.x, vz = tr.z - p.z;
        const along = (vx * dx + vz * dz) / len;
        if (Math.abs(along) > 10) continue;
        const lat = vx * rx + vz * rz;
        if (lat >= -15 && lat <= -4) hasL = true;
        else if (lat >= 4 && lat <= 15) hasR = true;
        if (hasL && hasR) break;
      }
      if (hasL && hasR) {
        vinePts.push({ x: p.x, y: vh + 6.4 + rng() * 1.4, z: p.z, yaw });
      }
    }
  });
  const vineMesh = new THREE.InstancedMesh(vineGeo, vineMat, Math.max(1, vinePts.length));
  vineMesh.frustumCulled = false;
  vinePts.forEach((it, idx) => {
    dm.position.set(it.x, it.y, it.z);
    dm.scale.set(1.0, 1.0, 1.0);
    dm.rotation.set(0, it.yaw, 0);
    dm.updateMatrix();
    vineMesh.setMatrixAt(idx, dm.matrix);
  });
  vineMesh.instanceMatrix.needsUpdate = true;
  group.add(vineMesh);

  // ── 9. Intentional curve-edge fallen timber guardrails, trail guideposts & stream boulders ──
  const logGeo = new THREE.CylinderGeometry(0.40, 0.54, 5.2, 7);
  logGeo.rotateZ(Math.PI / 2);
  logGeo.translate(0, 0.34, 0);
  const logMat = new THREE.MeshStandardMaterial({
    map: redwoodBarkTex,
    color: FOREST_GRADE.base,
    roughness: 0.95,
    metalness: 0.0,
  });
  const postMat = new THREE.MeshStandardMaterial({
    color: FOREST_GRADE.base,
    roughness: 0.92,
    metalness: 0.0,
  });
  const junctionHubs = [[0, 166], [-10, -42], [-44, -152], [138, 22], [204, 10], [-206, -90]];
  const isNearHub = (x, z, d) => junctionHubs.some(([hx, hz]) => Math.hypot(x - hx, z - hz) < d);

  const logPts = [];
  curves.forEach((c) => {
    for (let i = 10; i < c.length - 10; i += 6) {
      const p = c[i], a = c[i - 3], b = c[i + 3];
      const tx = b.x - a.x, tz = b.z - a.z;
      const tl = Math.hypot(tx, tz) || 1;
      const ux = tx / tl, uz = tz / tl;
      const nx = -uz, nz = ux;
      const a0 = c[Math.max(0, i - 8)], b0 = c[Math.min(c.length - 1, i + 8)];
      const dx1 = p.x - a0.x, dz1 = p.z - a0.z;
      const dx2 = b0.x - p.x, dz2 = b0.z - p.z;
      const cross = dx1 * dz2 - dz1 * dx2;
      const curv = Math.abs(cross) / ((Math.hypot(dx1, dz1) * Math.hypot(dx2, dz2)) || 1);

      // Keep road junctions and hero Waterfall Arch open & readable
      if (isNearHub(p.x, p.z, 16)) continue;

      // Place fallen-timber barriers neatly parallel to OUTER edges of sharper bends
      if (curv > 0.14 && i % 12 === 4) {
        const outerSide = cross > 0 ? -1 : 1;
        const lx = p.x + nx * outerSide * (FOREST_ROAD_HALF_W + 2.15);
        const lz = p.z + nz * outerSide * (FOREST_ROAD_HALF_W + 2.15);
        if (nearRoad(lx, lz)[0] >= FOREST_ROAD_HALF_W + 0.9) {
          const lh = hAt(lx, lz);
          if (lh >= FOREST_WATER + 0.25) {
            logPts.push({ x: lx, y: lh - 0.10, z: lz, yaw: Math.atan2(ux, uz) + Math.PI * 0.5 });
          }
        }
      }

      // Trail guideposts intentionally omitted to keep road edges clean of small rods
    }
  });
  const logMesh = new THREE.InstancedMesh(logGeo, logMat, Math.max(1, logPts.length));
  logMesh.castShadow = !isLowRam;
  logMesh.receiveShadow = true;
  logMesh.frustumCulled = false;
  logPts.forEach((it, idx) => {
    dm.position.set(it.x, it.y, it.z);
    dm.scale.set(1, 1, 1);
    dm.rotation.set(0, it.yaw, 0);
    dm.updateMatrix();
    logMesh.setMatrixAt(idx, dm.matrix);
    solid.push({
      x: it.x, z: it.z, r: 0.98, type: 'fence', hp: 1, broken: false,
      ms: [logMesh], idx, h: it.y, s: 1, sW: 1, sH: 1, rotY: it.yaw,
    });
  });
  logMesh.instanceMatrix.needsUpdate = true;
  group.add(logMesh);

  // Roadside wooden trail guideposts removed so small shoulder rods never snag or clutter the road.

  // Equal-count fixed stones along the jungle river & rocky rapids (no collision, no animation)
  const riverStoneN = Math.round(280 * qScale);
  const riverStoneItems = [];
  for (let i = 0; i < riverStoneN * 6 && riverStoneItems.length < riverStoneN; i++) {
    const bx = nLerp(-260, 260, rng());
    const bz = forestRiverZ(bx) + nLerp(-19, 19, rng());
    if (nearRoad(bx, bz)[0] < 4.5) continue;
    riverStoneItems.push({ x: bx, z: bz, tone: 0.90 });
  }
  const forestRiverStones = mountEqualCountFixedStones(group, {
    stoneModels,
    items: riverStoneItems,
    hAt,
    seed: 8821,
    vehicleClearance: 0.44,
    lowMinH: 0.12,
    lowMaxH: 0.34,
    tallMinH: 0.56,
    tallMaxH: 1.24,
    tallFraction: 0.08,
    embedRatio: 0.24,
    maxFootprint: 2.5,
    castShadow: false,
    receiveShadow: true,
    tintSpread: 0.12,
    solid,
  });

  // Old sun shafts & floating spores removed for clean misty dense-forest fog atmosphere

  // ── 10b. Dynamic Per-Level Course Choreography (Turn Chevrons + Escalating Chicane Props) ──
  const makeChevronTex = () => {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#1b1512';
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = '#ffd54f';
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, 120, 120);
    ctx.fillStyle = '#f2b92e';
    ctx.beginPath();
    ctx.moveTo(32, 24);
    ctx.lineTo(96, 64);
    ctx.lineTo(32, 104);
    ctx.lineTo(52, 64);
    ctx.closePath();
    ctx.fill();
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    t.anisotropy = maxAniso;
    return t;
  };
  const chevronTex = makeChevronTex();
  const chevronBoardMat = new THREE.MeshStandardMaterial({
    map: chevronTex,
    roughness: 0.45,
    metalness: 0.1,
    emissive: new THREE.Color(0x3a2804),
    emissiveIntensity: 0.35,
  });
  const chevronPostGeo = new THREE.CylinderGeometry(0.06, 0.08, 1.5, 5);
  chevronPostGeo.translate(0, 0.75, 0);
  const chevronBoardGeo = new THREE.BoxGeometry(1.15, 0.78, 0.08);
  const chevronPool = Array.from({ length: 30 }, () => {
    const g = new THREE.Group();
    const pst = new THREE.Mesh(chevronPostGeo, postMat);
    const brd = new THREE.Mesh(chevronBoardGeo, chevronBoardMat);
    brd.position.set(0, 1.55, 0);
    g.add(pst, brd);
    g.visible = false;
    group.add(g);
    return { g, brd };
  });

  const crateMat = new THREE.MeshStandardMaterial({ color: 0x4f3822, map: redwoodBarkTex, roughness: 0.88, metalness: 0.0 });
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0x7a1f16, roughness: 0.45, metalness: 0.48 });
  const dynLogGeo = new THREE.CylinderGeometry(0.32, 0.42, 2.4, 7);
  dynLogGeo.rotateZ(Math.PI / 2);
  dynLogGeo.translate(0, 0.32, 0);
  const dynCrateGeo = new THREE.BoxGeometry(1.15, 1.05, 1.15);
  dynCrateGeo.translate(0, 0.52, 0);
  const dynBarrelGeo = new THREE.CylinderGeometry(0.42, 0.42, 1.05, 8);
  dynBarrelGeo.translate(0, 0.52, 0);

  const dynPool = Array.from({ length: 26 }, (_, di) => {
    const g = new THREE.Group();
    const sm = stoneModels.length ? stoneModels[di % stoneModels.length] : null;
    const mBoulder = sm ? new THREE.Mesh(sm.geometry, sm.material) : new THREE.Group();
    if (sm) {
      const targetH = 0.32;
      const sc = targetH / Math.max(0.18, sm.height || 1.0);
      mBoulder.scale.setScalar(sc);
      mBoulder.position.y = -0.06;
    }
    const mLog = new THREE.Mesh(dynLogGeo, logMat);
    const mCrate = new THREE.Mesh(dynCrateGeo, crateMat);
    const mBarrel = new THREE.Mesh(dynBarrelGeo, barrelMat);
    g.add(mBoulder, mLog, mCrate, mBarrel);
    g.visible = false;
    group.add(g);
    return { g, mBoulder, mLog, mCrate, mBarrel };
  });

  const dynamicSolid = [];
  const activeObstacles = [...solid];
  let obstacleGrid = buildObstacleGrid(activeObstacles, 18);

  function configureLevel(level) {
    dynamicSolid.length = 0;
    const spec = buildLevelCourseSpec(level, curves, hAt, FOREST_WATER, { roadHalfW: FOREST_ROAD_HALF_W });
    for (let i = 0; i < chevronPool.length; i++) {
      const slot = chevronPool[i];
      const ch = spec.chevrons[i];
      if (!ch) {
        slot.g.visible = false;
        continue;
      }
      slot.g.visible = true;
      slot.g.position.set(ch.x, ch.y, ch.z);
      slot.g.rotation.set(0, ch.yaw, 0);
      slot.brd.scale.x = ch.dirSign < 0 ? -1 : 1;
    }
    for (let i = 0; i < dynPool.length; i++) {
      const slot = dynPool[i];
      const hz = spec.hazards[i];
      if (!hz) {
        slot.g.visible = false;
        continue;
      }
      slot.g.visible = true;
      slot.g.position.set(hz.x, hz.y, hz.z);
      slot.g.rotation.set(0, hz.yaw, 0);
      slot.g.scale.setScalar(hz.scale);
      slot.mBoulder.visible = hz.kind === 'boulder';
      slot.mLog.visible = hz.kind === 'log';
      slot.mCrate.visible = hz.kind === 'crate';
      slot.mBarrel.visible = hz.kind === 'barrel';
      if (hz.kind !== 'boulder') {
        dynamicSolid.push({
          x: hz.x, z: hz.z, r: hz.r, type: hz.physType,
          hp: 1, broken: false, mesh: slot.g, py: hz.y, origRotY: hz.yaw, origScale: hz.scale,
        });
      } else {
        dynamicSolid.push({
          x: hz.x, z: hz.z, r: Math.max(0.28, hz.r * 0.72), height: Math.max(0.20, 0.34 * hz.scale),
          type: 'rock', permanent: true, fixedTerrain: true,
          hp: 1, broken: false, mesh: slot.g, py: hz.y, origRotY: hz.yaw, origScale: hz.scale,
        });
      }
    }
    activeObstacles.length = 0;
    for (let i = 0; i < solid.length; i++) activeObstacles.push(solid[i]);
    for (let i = 0; i < dynamicSolid.length; i++) activeObstacles.push(dynamicSolid[i]);
    obstacleGrid = buildObstacleGrid(activeObstacles, 18);
    physQuery.obstacleGrid = obstacleGrid;
    return spec;
  }

  // ── 11. Physics queries (exact surface, mud pits, water depth & non-negative terrain bumps) ──
  const waterDepthAt = (px, pz) => Math.max(0, FOREST_WATER - Math.max(hAt(px, pz), FOREST_WATER - 1.25));
  function isForestRoadPuddleAt(px, pz) {
    for (let i = 0; i < forestRoadPuddles.length; i++) {
      const p = forestRoadPuddles[i];
      const dx = px - p.x;
      const dz = pz - p.z;
      if (dx * dx + dz * dz < p.r * p.r) return true;
    }
    return false;
  }
  function surfaceAt(px, pz) {
    if (isInMudPit(px, pz) || isForestRoadPuddleAt(px, pz)) return 'mud';
    const th = hAt(px, pz);
    if (th < FOREST_WATER + 0.72 && th >= FOREST_WATER - 0.35) return 'mud';
    const rd = nearRoad(px, pz)[0];
    if (forestRockyAt(px, pz) > 0.62 && rd > FOREST_ROAD_HALF_W + 1.5) return 'rocky';
    if (rd <= FOREST_ROAD_HALF_W + 1.2) return 'road';
    if (rd <= FOREST_ROAD_HALF_W + 5.5) return 'gravel';
    return 'grass';
  }
  const groundAt = (px, pz) => {
    const th = Math.max(hAt(px, pz), FOREST_WATER - 1.15);
    const rd = nearRoad(px, pz)[0];
    const rough = forestRockyAt(px, pz);
    const bump = Math.max(0, fbm2D(px * 0.35, pz * 0.35, { octaves: 2, seed: 809 }));
    // Silky-smooth low-amplitude terrain undulation flush with the unified terrain mesh
    const offBump = bump * (0.005 + 0.018 * rough);
    if (rd <= FOREST_ROAD_HALF_W + 1.2) {
      const sb = rd <= FOREST_ROAD_HALF_W ? 1 : 1 - nSmooth((rd - FOREST_ROAD_HALF_W) / 1.2);
      return th + offBump * (1 - sb);
    }
    return th + offBump;
  };
  const findNearestRoadPoint = (px, pz) => {
    let best = null, bestD2 = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const d2 = (p[0] - px) ** 2 + (p[1] - pz) ** 2;
      if (d2 < bestD2) { bestD2 = d2; best = p; }
    }
    return best || [0, 165, groundAt(0, 165)];
  };

  // Ultra-lightweight static instanced PBR roadside & riverfront plants/rocks
  const forestProps = createStaticEnvProps(group, {
    curves,
    hAt,
    roadDistAt: (px, pz) => nearRoad(px, pz)[0],
    roadHalfW: FOREST_ROAD_HALF_W,
    waterLevel: FOREST_WATER,
    waterDistAt: (px, pz) => Math.abs(pz - forestRiverZ(px)),
    worldHalf: 270,
    rockTex,
    mossyRockTex,
    stoneModels,
    woodTex: { map: redwoodBarkTex, normalMap: null },
    isLowEnd,
    isMobile,
    seed: 9419,
  });

  // ── 12. Pre-rendered 130x130 offscreen minimap bitmap ──
  const mapBg = document.createElement('canvas');
  mapBg.width = 130; mapBg.height = 130;
  {
    const bg = mapBg.getContext('2d');
    const mp = (px, pz) => [(px + 300) / 600 * 130, (pz + 300) / 600 * 130];
    bg.fillStyle = '#253d22ee';
    bg.fillRect(0, 0, 130, 130);
    const bgLine = (arr, color, lw) => {
      bg.strokeStyle = color; bg.lineWidth = lw; bg.beginPath();
      arr.forEach((p, i) => bg[i ? 'lineTo' : 'moveTo'](...mp(...p)));
      bg.stroke();
    };
    const span = [...Array(36)].map((_, i) => i * 18 - 300);
    bgLine(span.map((x) => [x, forestRiverZ(x)]), '#285e68', 4.5);
    FOREST_MUD_PITS.forEach(([cx, cz, r]) => {
      bg.fillStyle = '#6b4729aa';
      bg.beginPath();
      bg.arc(...mp(cx, cz), Math.max(2, (r * 130) / 600), 0, 7);
      bg.fill();
    });
    curves.forEach((c) => bgLine(c.map((p) => [p.x, p.z]), '#8f6b43', 1.5));
    // Mark Waterfall Arch landmark
    bg.fillStyle = '#92e6df';
    bg.beginPath();
    bg.arc(...mp(archX, archZ), 3.2, 0, 7);
    bg.fill();
  }

  // Keep per-frame update lightweight & zero-allocation
  const _proj = new THREE.Matrix4();
  const _frust = new THREE.Frustum();
  const _targets = streamChunks.map(() => ({ lod: LOD_NEAR, dist: 0 }));
  let updateTick = 0;

  function update(dt, timeSec, cam, vs, curVegDistScale, fogColor, fogDensityCur, shadowRange = 28) {
    updateTick++;

    wfUniforms.uFogColor.value.copy(fogColor);
    wfUniforms.uFogDensity.value = fogDensityCur;
    water.uniforms.uFogColor.value.copy(fogColor);
    water.uniforms.uFogDensity.value = fogDensityCur;

    // ONLY water & waterfall simulate live when inside active render distance
    const waterRenderDist = 360;
    const fx = Math.sin(vs.a), fz = -Math.cos(vs.a);
    const curD = waterDepthAt(vs.x, vs.z);
    const nearRiver = Math.abs(vs.z - forestRiverZ(vs.x)) <= waterRenderDist;
    water.update(timeSec, vs.x, vs.z, fx, fz, vs.v, curD > 0.04, curD, vs.st, dt, groundAt, WHEEL_OFFSETS, nearRiver);

    if (Math.hypot(vs.x - archX, vs.z - archZ) <= waterRenderDist) {
      wfUniforms.uTime.value = timeSec;
    }

    // Keep chunk & dense forest visibility synchronized (zero alternating-frame flipbook switching)
    cam.updateMatrixWorld();
    _proj.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    _frust.setFromProjectionMatrix(_proj);
    for (let i = 0; i < streamChunks.length; i++) {
      const ch = streamChunks[i];
      const inF = _frust.intersectsSphere(ch.sphere);
      const lod = classifyChunkLod({
        cx: ch.cx, cz: ch.cz,
        camX: cam.position.x, camZ: cam.position.z,
        focusX: cam.position.x, focusZ: cam.position.z,
        nearDist: isLowEnd ? 32 : (isMobile ? 42 : 68),
        midDist: isLowEnd ? 320 : (isMobile ? 390 : 540),
        prevLod: ch.lod, hysteresis: 20,
        distScale: curVegDistScale, inFrustum: inF,
      });
      const dist = Math.hypot(ch.cx - cam.position.x, ch.cz - cam.position.z);
      _targets[i].lod = lod;
      _targets[i].dist = dist;
    }
    stepStreamingBudget(streamChunks, _targets, isMobile ? 10 : 14);
    for (let i = 0; i < streamChunks.length; i++) {
      const ch = streamChunks[i];
      const showNear = !ch.alwaysMid && ch.lod === LOD_NEAR;
      const showMid = ch.alwaysMid ? (ch.lod === LOD_NEAR || ch.lod === LOD_MID) : (ch.lod === LOD_MID);
      const nearShadow = !isMobile && !isLowEnd && !isLowRam && showNear && Math.hypot(ch.cx - vs.x, ch.cz - vs.z) <= shadowRange + 16;
      for (let m = 0; m < ch.nearMeshes.length; m++) {
        const nm = ch.nearMeshes[m];
        nm.visible = ch.alwaysMid ? showMid : showNear;
        if (nm.castShadow !== nearShadow) nm.castShadow = nearShadow;
      }
      ch.midMesh.visible = showMid;
    }
    forestTerrain.update(cam, _frust, (isLowEnd ? 480 : (isMobile ? 580 : 740)) * Math.max(0.85, curVegDistScale));
    if (forestRiverStones && forestRiverStones.update) {
      forestRiverStones.update(cam, _frust, 220 * curVegDistScale);
    }
    forestDenseField.update(cam, _frust, null, curVegDistScale, vs, shadowRange);
    forestProps.update(cam, _frust, curVegDistScale);
  }

  const physQuery = {
    groundAt,
    fastGroundAt: hAt,
    waterAt: (px, pz) => hAt(px, pz) < FOREST_WATER,
    waterDepthAt,
    waterSurfaceAt: (px, pz) => water.surfaceAtWorld(px, pz),
    surfaceAt,
    onRoadAt: (px, pz) => nearRoad(px, pz)[0] <= FOREST_ROAD_HALF_W + 0.9,
    rockyAt: forestRockyAt,
    snowAt: () => false,
    obstacles: activeObstacles,
    obstacleGrid,
    gripScale: 1.0,
    mudDrag: 1.0,
  };

  return {
    id: 'forest',
    group,
    water,
    mapBg,
    mapCoord: (px, pz) => [(px + 300) / 600 * 130, (pz + 300) / 600 * 130],
    waterLevel: FOREST_WATER,
    fogColor: FOREST_FOG_COLOR,
    fogDensity: FOREST_FOG_DENSITY,
    fogNear: 72,
    fogFar: 620,
    solid,
    curves,
    configureLevel,
    roadDistAt: (px, pz) => nearRoad(px, pz)[0],
    findNearestRoadPoint,
    hAt,
    riverDistAt: (px, pz) => Math.abs(pz - forestRiverZ(px)),
    physQuery,
    update,
  };
}
