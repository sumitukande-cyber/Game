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
  LOD_NEAR,
  LOD_MID,
  computePredictiveFocus,
  groupItemsIntoChunks,
  classifyChunkLod,
  stepStreamingBudget,
} from './worldStreamer.js';
import {
  buildAlpineSpruceLayers,
  buildBroadleafTreeLayers,
} from './treeBuilder.js';
import {
  roadSculptDelta,
  computeCuratedPlacements,
  buildLevelCourseSpec,
} from './levelCourse.js';

export const FOREST_WATER = -1.25;
export const FOREST_ROAD_HALF_W = 2.85;
export const FOREST_FOG_COLOR = 0x8d5e3c;

/** Winding shallow jungle river flowing directly beneath the Waterfall Arch (-10, -42) & East Rapids (96, 2). */
export const forestRiverZ = (x) => -24 + 26 * Math.sin((x - 18) / 55);

/** Deep mud bog pits positioned directly inside low road dips along the F0–F5 rally network. */
export const FOREST_MUD_PITS = [
  [16, 112, 12.0],    // F0 Central entry dip (Lv 11)
  [-116, 98, 13.0],   // F1 West Fern Hollow basin
  [132, 92, 12.0],    // F2 East Rapids approach hollow
  [34, -168, 14.0],   // F3 North Ridge mud bowl
  [10, 214, 16.0],    // F3 South Monsoon bog
  [-178, 128, 13.0],  // F3 SW Redwood hollow
  [186, -86, 13.0],   // F3 NE Deep Canopy sink
];

/** Rocky jungle rapids zones for authentic wheel articulation & splashy boulder weaving. */
export const FOREST_RAPIDS_ZONES = [
  [96, 2, 34],
  [42, -18, 28],
  [-10, -42, 22],
  [202, 6, 28],
];

export function isInMudPit(x, z) {
  for (let i = 0; i < FOREST_MUD_PITS.length; i++) {
    const [cx, cz, r] = FOREST_MUD_PITS[i];
    const dx = x - cx;
    const dz = z - cz;
    if (dx * dx + dz * dz < r * r) return true;
  }
  return false;
}

export function mudPitFactor(x, z) {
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

export function forestRockyAt(x, z) {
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

/** Procedural equirectangular humid emerald-gold rainforest canopy sky dome. */
export function createForestCanopySkyTexture(sunDir, maxAniso = 4) {
  const w = 512, h = 256;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');

  // Twilight forest zenith -> smoky amber dusk -> warm evening orange mist matching FOREST_FOG_COLOR (0x8d5e3c)
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, '#212636');
  grad.addColorStop(0.22, '#3d393f');
  grad.addColorStop(0.39, '#73503b');
  grad.addColorStop(0.50, '#8d5e3c');
  grad.addColorStop(0.64, '#563e2d');
  grad.addColorStop(1.0, '#231b15');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Volumetric evening orange cloud puffs & golden sunset breaks above canopy
  const rng = makeRng(9127);
  for (let i = 0; i < 42; i++) {
    const gx = rng() * w;
    const gy = h * (0.08 + rng() * 0.34);
    const gr = 16 + rng() * 40;
    const g = ctx.createRadialGradient(gx, gy, 1, gx, gy, gr);
    g.addColorStop(0, 'rgba(255,172,96,0.28)');
    g.addColorStop(0.52, 'rgba(218,124,68,0.12)');
    g.addColorStop(1, 'rgba(141,94,60,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(gx, gy, gr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Sunlit orange sunset glow aligned to sunDir
  const sunU = (Math.atan2(sunDir.z, sunDir.x) / (Math.PI * 2) + 0.5) * w;
  const sunV = (0.5 - Math.asin(nClamp(sunDir.y, -1, 1)) / Math.PI) * h;
  const sg = ctx.createRadialGradient(sunU, sunV, 4, sunU, sunV, 108);
  sg.addColorStop(0, 'rgba(255,224,166,0.92)');
  sg.addColorStop(0.25, 'rgba(248,154,76,0.48)');
  sg.addColorStop(0.62, 'rgba(198,108,58,0.16)');
  sg.addColorStop(1, 'rgba(141,94,60,0)');
  ctx.fillStyle = sg;
  ctx.fillRect(0, 0, w, h);

  // Layered distant evening misty redwood ridge silhouettes along horizon
  ctx.fillStyle = 'rgba(54,42,30,0.58)';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.52);
  for (let x = 0; x <= w; x += 4) {
    const ridge = Math.sin(x * 0.045) * 6 + Math.sin(x * 0.17) * 4 + (rng() - 0.5) * 3;
    ctx.lineTo(x, h * 0.46 + ridge);
  }
  ctx.lineTo(w, h * 0.54);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

/** Rich glossy ochre-brown mud rut road texture matching the rainforest reference photos. */
function createForestMudRoadTextures(maxAniso = 4) {
  const size = 256;
  const cMap = document.createElement('canvas'); cMap.width = size; cMap.height = size;
  const cRough = document.createElement('canvas'); cRough.width = size; cRough.height = size;
  const cNorm = document.createElement('canvas'); cNorm.width = size; cNorm.height = size;
  const gM = cMap.getContext('2d');
  const gR = cRough.getContext('2d');
  const gN = cNorm.getContext('2d');
  const imgM = gM.createImageData(size, size);
  const imgR = gR.createImageData(size, size);
  const imgN = gN.createImageData(size, size);
  const hBuf = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      // Organic faded alpha edge so trail melts seamlessly into dark fern humus
      const edgeDist = Math.min(u, 1 - u);
      const edgeNoise = fbm2D(u * 6.0, v * 10.0, { octaves: 2, seed: 811 }) * 0.08;
      const alpha = nClamp(nSmooth((edgeDist + edgeNoise - 0.02) / 0.16), 0, 1);

      // Deep glossy twin tire ruts around u=0.28 and u=0.72
      const rutL = Math.exp(-((u - 0.28) ** 2) / 0.011);
      const rutR = Math.exp(-((u - 0.72) ** 2) / 0.011);
      const rut = Math.min(1, rutL + rutR);
      const centerRidge = Math.exp(-((u - 0.50) ** 2) / 0.016);
      const n1 = fbm2D(u * 8.0, v * 12.0, { octaves: 3, seed: 331 });
      const n2 = fbm2D(u * 26.0, v * 26.0, { octaves: 2, seed: 577 });

      // Wet mud ruts = darker glossy warm ochre-brown; mossy center ridge = olive-brown
      const baseR = nLerp(86, 62, rut) + n1 * 18 + centerRidge * 14;
      const baseG = nLerp(64, 44, rut) + n1 * 13 + centerRidge * 18;
      const baseB = nLerp(42, 26, rut) + n1 * 8 + centerRidge * 6;
      const mossShoulder = nSmooth((0.20 - edgeDist) / 0.14) * 0.55;
      const r = nClamp(nLerp(baseR, 48, mossShoulder) + n2 * 10, 0, 255);
      const g = nClamp(nLerp(baseG, 62, mossShoulder) + n2 * 8, 0, 255);
      const b = nClamp(nLerp(baseB, 34, mossShoulder) + n2 * 5, 0, 255);

      // Roughness: glistening wet puddles inside ruts (low roughness ~0.18), damp earth outside (~0.74)
      const rough = nClamp((nLerp(0.76, 0.20, rut * (0.65 + n1 * 0.5)) - n2 * 0.06) * 255, 32, 240);
      const idx = (y * size + x) * 4;
      imgM.data[idx] = r; imgM.data[idx + 1] = g; imgM.data[idx + 2] = b; imgM.data[idx + 3] = Math.round(alpha * 255);
      imgR.data[idx] = rough; imgR.data[idx + 1] = rough; imgR.data[idx + 2] = rough; imgR.data[idx + 3] = 255;

      // Height for normal map (deep curved tire ruts + gravelly tread ripples)
      hBuf[y * size + x] = -rut * 0.65 + centerRidge * 0.25 + n2 * 0.18 + Math.sin(v * Math.PI * 18) * rut * 0.06;
    }
  }
  gM.putImageData(imgM, 0, 0);
  gR.putImageData(imgR, 0, 0);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const ym = (y - 1 + size) % size;
      const yp = (y + 1) % size;
      const dx = (hBuf[y * size + xp] - hBuf[y * size + xm]) * 3.8;
      const dy = (hBuf[yp * size + x] - hBuf[ym * size + x]) * 3.8;
      const len = Math.hypot(dx, dy, 1);
      const idx = (y * size + x) * 4;
      imgN.data[idx] = Math.round((-dx / len * 0.5 + 0.5) * 255);
      imgN.data[idx + 1] = Math.round((-dy / len * 0.5 + 0.5) * 255);
      imgN.data[idx + 2] = Math.round((1 / len * 0.5 + 0.5) * 255);
      imgN.data[idx + 3] = 255;
    }
  }
  gN.putImageData(imgN, 0, 0);

  const mk = (canvas) => {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = THREE.ClampToEdgeWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = maxAniso;
    t.needsUpdate = true;
    return t;
  };
  return { map: mk(cMap), roughnessMap: mk(cRough), normalMap: mk(cNorm) };
}

/** Alpha-cutout lush emerald tropical fern frond card texture. */
function createFernCardTexture(maxAniso = 4) {
  const size = 256;
  const c = document.createElement('canvas'); c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  // Central arching rachis stem
  ctx.strokeStyle = '#1e421b';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(size / 2, size - 4);
  ctx.lineTo(size / 2, 16);
  ctx.stroke();

  // Opposite paired serrated pinnae tapering to tip
  for (let i = 0; i < 15; i++) {
    const t = i / 14;
    const py = nLerp(size - 22, 24, t);
    const len = Math.sin(Math.pow(1 - t * 0.88, 0.85) * Math.PI * 0.85) * 96 + 10;
    const w = nLerp(13, 4.5, t);
    for (const side of [-1, 1]) {
      const grad = ctx.createLinearGradient(size / 2, py, size / 2 + side * len, py - 10);
      grad.addColorStop(0, '#1d4d20');
      grad.addColorStop(0.5, '#337a2b');
      grad.addColorStop(1, '#5fa338');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(size / 2, py + w * 0.45);
      ctx.quadraticCurveTo(size / 2 + side * len * 0.55, py - w * 0.9, size / 2 + side * len, py - 14);
      ctx.quadraticCurveTo(size / 2 + side * len * 0.55, py + w * 0.55, size / 2, py - w * 0.15);
      ctx.closePath();
      ctx.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = maxAniso;
  t.needsUpdate = true;
  return t;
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
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = maxAniso;
  t.needsUpdate = true;
  return t;
}

/** Bake soft spherical outward-and-upward normals onto foliage cards so sunlight filters naturally. */
function bakeCanopyNormals(geo, centerY, radiusY = 1.0, upBias = 0.56) {
  const p = geo.attributes.position;
  const n = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = (p.getY(i) - centerY) / Math.max(0.2, radiusY);
    const z = p.getZ(i);
    const nx = x;
    const ny = y * 0.62 + upBias;
    const nz = z;
    const len = Math.hypot(nx, ny, nz) || 1;
    n[i * 3] = nx / len;
    n[i * 3 + 1] = ny / len;
    n[i * 3 + 2] = nz / len;
  }
  geo.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  return geo;
}

/** Curved drooping bough card anchored at (0, yBase, 0) for lush layered redwood silhouettes. */
function rwBoughCard(w, len, yBase, yaw, droopPitch, sag) {
  const geo = new THREE.PlaneGeometry(w, len, 2, 3);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const u = (y + len * 0.5) / len;
    const zCurve = -sag * u * u + Math.abs(x / (w * 0.5)) * 0.18;
    p.setXYZ(i, x, y + len * 0.5, zCurve);
  }
  geo.rotateX(droopPitch);
  geo.rotateY(yaw);
  geo.translate(0, yBase, 0);
  return geo;
}

/** Hyper-realistic towering buttress-root rainforest redwood (organic curved fluted trunk + 12 limbs + 44 layered needle boughs). */
function buildGiantRedwoodLayers() {
  const trunkParts = [];
  const stem = new THREE.CylinderGeometry(0.32, 0.86, 15.8, 10, 6);
  stem.translate(0, 7.9, 0);
  const sp = stem.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    const y = sp.getY(i);
    const t = nClamp(y / 15.8, 0, 1);
    const bendX = Math.sin(t * Math.PI * 0.9) * 0.28 + t * t * 0.22;
    const bendZ = Math.cos(t * Math.PI * 0.7) * 0.18 - 0.18;
    let x = sp.getX(i);
    let z = sp.getZ(i);
    if (y < 2.9) {
      const ang = Math.atan2(z, x);
      const flare = Math.pow(1 - y / 2.9, 1.8) * (0.48 + 0.42 * Math.max(0, Math.cos(ang * 5)));
      x *= 1 + flare;
      z *= 1 + flare;
    }
    sp.setXYZ(i, x + bendX, y, z + bendZ);
  }
  stem.computeVertexNormals();
  trunkParts.push(stem);

  // 12 natural sweeping branch limbs emerging along upper 60% of trunk
  for (let i = 0; i < 12; i++) {
    const u = i / 11;
    const y = 5.4 + u * 8.2;
    const a = i * 2.399 + 0.4;
    const len = nLerp(4.2, 1.65, u);
    const bough = new THREE.CylinderGeometry(0.045, nLerp(0.18, 0.08, u), len, 5);
    bough.translate(0, len * 0.5, 0);
    bough.rotateZ(nLerp(1.18, 0.72, u));
    bough.rotateY(a);
    bough.translate(0, y, 0);
    trunkParts.push(bough);
  }
  const trunk = mergeSimple(trunkParts);

  // 44 curved drooping layered conifer-needle bough sprays with soft spherical canopy shading normals
  const cards = [];
  const tiers = [
    { y: 5.2, n: 6, w: 3.4, len: 3.9, pitch: 1.24, sag: 0.72, twist: 0.0 },
    { y: 6.6, n: 6, w: 3.2, len: 3.65, pitch: 1.18, sag: 0.64, twist: 0.54 },
    { y: 8.0, n: 6, w: 2.95, len: 3.35, pitch: 1.12, sag: 0.56, twist: 0.22 },
    { y: 9.4, n: 6, w: 2.68, len: 3.05, pitch: 1.04, sag: 0.48, twist: 0.86 },
    { y: 10.8, n: 5, w: 2.38, len: 2.72, pitch: 0.96, sag: 0.40, twist: 0.41 },
    { y: 12.1, n: 5, w: 2.04, len: 2.38, pitch: 0.82, sag: 0.32, twist: 0.73 },
    { y: 13.3, n: 4, w: 1.66, len: 1.98, pitch: 0.66, sag: 0.24, twist: 0.14 },
    { y: 14.3, n: 3, w: 1.28, len: 1.62, pitch: 0.42, sag: 0.14, twist: 0.92 },
    { y: 15.1, n: 3, w: 0.95, len: 1.32, pitch: 0.22, sag: 0.08, twist: 0.35 },
  ];
  for (const t of tiers) {
    for (let i = 0; i < t.n; i++) {
      const yaw = t.twist + (i / t.n) * Math.PI * 2 + Math.sin(i * 4.3 + t.y) * 0.18;
      const pitch = t.pitch + Math.cos(i * 3.1 + t.y) * 0.08;
      cards.push(rwBoughCard(t.w, t.len, t.y, yaw, pitch, t.sag));
    }
  }
  const foliage = mergeSimple(cards);
  bakeCanopyNormals(foliage, 10.2, 5.2, 0.56);
  return { trunk, foliage };
}

/** Lush multi-frond arched jungle fern cluster (7 radiating drooping fronds framing trail edges). */
function buildJungleFernGeo() {
  const parts = [];
  const count = 7;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + (i % 2) * 0.18;
    const len = 1.9 + (i % 3) * 0.32;
    const card = new THREE.PlaneGeometry(1.05, len, 1, 3);
    card.translate(0, len * 0.5, 0);
    const p = card.attributes.position;
    for (let vi = 0; vi < p.count; vi++) {
      const y = p.getY(vi);
      const t = y / len;
      p.setZ(vi, t * t * 1.12);
      p.setY(vi, y * (0.78 - t * 0.25));
    }
    card.rotateX(0.42 + (i % 2) * 0.18);
    card.rotateY(a);
    card.computeVertexNormals();
    parts.push(card);
  }
  return mergeSimple(parts);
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
    pineCardTex,
    broadCardTex,
    mossyBoulderGeo,
    pineLodGeo,
    pineLodMat,
    spruceLodGeo,
    spruceLodMat,
    broadLodGeo,
    broadLodMat,
    pineDepthMat,
    broadDepthMat,
    grassTuftGeo,
    grassCardMat,
    shrubCardGeo,
    shrubCardMat,
    contactAOGeo,
    contactAOMat,
    fogNear = 36,
    fogFar = 148,
    ensureUV2 = (g) => g,
  } = opts;

  const isLowEnd = isSoftwareGl || isLowRam;
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);

  const skyMap = createForestCanopySkyTexture(sunDir, maxAniso);
  const mudRoadTex = createForestMudRoadTextures(maxAniso);
  const fernCardTex = createFernCardTexture(maxAniso);
  const redwoodBarkTex = createRedwoodBarkTexture(maxAniso);

  // ── 1. Logical connected Dense Forest Rally Road Network (F0–F5) ──
  const routes = [
    // F0 Central Expedition Spine: Base Camp -> Mud Entry -> Waterfall Arch -> North Ridge
    [[0, 166], [16, 112], [22, 54], [8, -2], [-10, -42], [-24, -92], [-44, -152]],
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
    const rolling = warpedFbm2D(x * 0.0095, z * 0.0095, { octaves: 4, warpStrength: 0.8, seed: 311 });
    const detail = fbm2D(x * 0.032, z * 0.032, { octaves: 3, seed: 719 });
    const ridge = ridgedNoise2D(x * 0.012, z * 0.012, { octaves: 3, seed: 947 });
    // Steep outer jungle canyon basin walls conceal the horizon naturally!
    const northRidge = 18 * Math.exp(-((x + 40) ** 2 + (z + 185) ** 2) / 15000);
    const westCliff = 16 * Math.exp(-((x + 250) ** 2 + (z + 20) ** 2) / 14000);
    const eastRidge = 14 * Math.exp(-((x - 245) ** 2 + (z - 25) ** 2) / 15000);
    const dist = Math.hypot(x, z);
    const rim = Math.max(0, dist - 255) * (0.38 + ridge * 0.16);
    return 4.2 + rolling * 8.2 + detail * 2.1 + northRidge + westCliff + eastRidge + rim;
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
    new THREE.CatmullRomCurve3(r.map((p) => new THREE.Vector3(p[0], 0, p[1]))).getSpacedPoints(190)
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
    if (mf > 0) h -= mf * 0.55;
    return nLerp(h, y, nSmooth((13 - rd) / 9));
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
  const cHumus = new THREE.Color(0x28321b);
  const cMoss = new THREE.Color(0x2e4a23);
  const cDarkFern = new THREE.Color(0x1f3619);
  const cMud = new THREE.Color(0x4a3421);
  const cWetRock = new THREE.Color(0x3a3e38);
  const cTmp = new THREE.Color();
  const C = new THREE.Color();
  const terrainAO = computeHeightFieldAO(G, N, S / N, 1.25, 0.56);

  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), z = P.getZ(i), h = G[i];
    P.setY(i, h);
    const slope = Math.hypot(hAt(x + 3, z) - hAt(x - 3, z), hAt(x, z + 3) - hAt(x, z - 3)) / 6;
    const nWarp = warpedFbm2D(x * 0.02, z * 0.02, { octaves: 3, seed: 509 });
    const micro = fbm2D(x * 0.09, z * 0.09, { octaves: 2, seed: 617 });
    const rdDist = nearRoad(x, z)[0];

    C.copy(cDarkFern).lerp(cMoss, nSmooth((nWarp + 0.1) * 1.4));
    C.lerp(cHumus, nSmooth((6.8 - rdDist) / 4.2) * 0.72);
    const mudAmt = Math.max(mudPitFactor(x, z), nSmooth((FOREST_WATER + 1.0 - h) / 1.4) * 0.85);
    C.lerp(cMud, nClamp(mudAmt, 0, 1));
    const rMix = nClamp(nSmooth((slope - 0.30) / 0.32) + forestRockyAt(x, z) * 0.55, 0, 1);
    cTmp.copy(cWetRock).lerp(cMoss, 0.22);
    C.lerp(cTmp, rMix);
    C.offsetHSL(nWarp * 0.014, micro * 0.05, micro * 0.045);

    const ao = terrainAO[i];
    col[i * 3] = C.r * ao;
    col[i * 3 + 1] = C.g * ao;
    col[i * 3 + 2] = C.b * ao;
  }
  tg.setAttribute('color', new THREE.BufferAttribute(col, 3));
  ensureUV2(tg);
  tg.computeVertexNormals();

  const land = new THREE.Mesh(
    tg,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: terrainTex.map,
      normalMap: terrainTex.normalMap,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: terrainTex.roughnessMap,
      aoMap: terrainTex.aoMap,
      aoMapIntensity: 0.9,
      roughness: 0.94,
      metalness: 0.04,
      envMapIntensity: 0.38,
    })
  );
  land.receiveShadow = true;
  group.add(land);

  // ── 3. Dark reflective jungle river & stream water ──
  const water = createReactiveWater(group, {
    size: S,
    waterLevel: FOREST_WATER,
    heightAt: hAt,
    sunDir,
    fogColor: FOREST_FOG_COLOR,
    fogNear,
    fogFar,
    reflWidth: isLowEnd ? 224 : (isMobile ? 256 : 512),
    reflHeight: isLowEnd ? 126 : (isMobile ? 144 : 288),
    segments: isLowEnd ? 56 : (isMobile ? 72 : 96),
  });

  // ── 4. Glossy ochre-brown muddy rut trail strips ──
  const ROAD_COLS = [[-1.0, 0.05], [-0.52, 0.02], [0.0, 0.14], [0.52, 0.02], [1.0, 0.05]];
  const roadMat = new THREE.MeshStandardMaterial({
    map: mudRoadTex.map,
    normalMap: mudRoadTex.normalMap,
    normalScale: new THREE.Vector2(1.35, 1.35),
    roughnessMap: mudRoadTex.roughnessMap,
    roughness: 1.0,
    metalness: 0.08,
    envMapIntensity: 0.95,
    transparent: true,
    depthWrite: false,
    alphaTest: 0.03,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  curves.forEach((c, n) => {
    const cols = ROAD_COLS.length;
    const v = [], uv = [], ix = [];
    let dist = 0;
    c.forEach((p, i) => {
      if (i) dist += Math.hypot(p.x - c[i - 1].x, p.z - c[i - 1].z);
      const a = c[Math.max(0, i - 1)];
      const b = c[Math.min(c.length - 1, i + 1)];
      const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const nx = -(b.z - a.z) / l;
      const nz = (b.x - a.x) / l;
      for (let ci = 0; ci < cols; ci++) {
        const [lat, lift] = ROAD_COLS[ci];
        const x = p.x + nx * lat * FOREST_ROAD_HALF_W;
        const z = p.z + nz * lat * FOREST_ROAD_HALF_W;
        v.push(x, hAt(x, z) + lift + n * 0.004, z);
        uv.push(ci / (cols - 1), dist / 6.2);
      }
      if (i) {
        const row = i * cols;
        const prev = (i - 1) * cols;
        for (let ci = 0; ci < cols - 1; ci++) {
          const p0 = prev + ci, p1 = p0 + 1, c0 = row + ci, c1 = c0 + 1;
          ix.push(p0, p1, c0, p1, c1, c0);
        }
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    ensureUV2(g);
    g.setIndex(ix);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, roadMat);
    m.receiveShadow = true;
    group.add(m);
  });

  // Standing glossy brown mud bog puddle planes inside every mud pit
  const bogPuddleMat = new THREE.MeshStandardMaterial({
    map: puddleMap,
    color: 0x6b4729,
    transparent: true,
    opacity: 0.86,
    roughness: 0.06,
    metalness: 0.42,
    envMapIntensity: 1.9,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const bogGeo = new THREE.CircleGeometry(1, 20);
  bogGeo.rotateX(-Math.PI / 2);
  FOREST_MUD_PITS.forEach(([cx, cz, r]) => {
    const m = new THREE.Mesh(bogGeo, bogPuddleMat);
    m.position.set(cx, hAt(cx, cz) + 0.14, cz);
    m.scale.set(r * 0.72, 1, r * 0.58);
    group.add(m);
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
    solid.push({ x: wx, z: wz, r: 4.4, type: 'cliff', hp: 1, broken: false });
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
  const wfUniforms = {
    uTime: { value: 0 },
    uFogColor: { value: new THREE.Color(FOREST_FOG_COLOR) },
    uFogNear: { value: fogNear },
    uFogFar: { value: fogFar },
  };
  const wfMat = new THREE.ShaderMaterial({
    uniforms: wfUniforms,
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
      uniform vec3 uFogColor;
      uniform float uFogNear;
      uniform float uFogFar;
      varying vec2 vUv;
      varying float vFogDepth;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p){
        vec2 i = floor(p); vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
      }
      void main() {
        float flow1 = noise(vec2(vUv.x * 16.0, vUv.y * 5.0 + uTime * 3.4));
        float flow2 = noise(vec2(vUv.x * 30.0 + 3.1, vUv.y * 9.0 + uTime * 5.8));
        float streak = smoothstep(0.28, 0.88, flow1 * 0.62 + flow2 * 0.48);
        float edge = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
        float baseMist = smoothstep(0.0, 0.22, 1.0 - vUv.y);
        vec3 col = mix(vec3(0.62, 0.74, 0.70), vec3(0.95, 0.98, 0.97), streak * 0.85 + baseMist * 0.45);
        float alpha = (streak * 0.68 + baseMist * 0.34 + 0.14) * edge;
        float fogF = smoothstep(uFogNear, uFogFar, vFogDepth);
        col = mix(col, uFogColor, fogF);
        gl_FragColor = vec4(col, alpha * (1.0 - fogF * 0.7));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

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
  const wfSprayMat = new THREE.PointsMaterial({ color: 0xe6f4ec, size: 1.45, transparent: true, opacity: 0.42, depthWrite: false });
  const wfSpray = new THREE.Points(wfSprayGeo, wfSprayMat);
  archGroup.add(wfSpray);
  group.add(archGroup);

  // ── 6. Multi-species hyper-realistic rainforest canopy with progressive 2-tier LOD streaming ──
  const barkMat = new THREE.MeshStandardMaterial({
    map: redwoodBarkTex,
    roughness: 0.96,
    metalness: 0.0,
    normalMap: rockTex.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.40),
    envMapIntensity: 0.16,
  });
  const redwoodFolMat = new THREE.MeshStandardMaterial({
    map: pineCardTex,
    color: 0xaec29b,
    alphaTest: 0.28,
    side: THREE.DoubleSide,
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.22,
    emissive: new THREE.Color(0x0d1b0d),
    emissiveIntensity: 0.06,
  });
  const spruceFolMat = new THREE.MeshStandardMaterial({
    map: pineCardTex,
    color: 0x99b394,
    alphaTest: 0.28,
    side: THREE.DoubleSide,
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.22,
    emissive: new THREE.Color(0x0b160d),
    emissiveIntensity: 0.05,
  });
  const broadFolMat = new THREE.MeshStandardMaterial({
    map: broadCardTex,
    color: 0xb6c78c,
    alphaTest: 0.28,
    side: THREE.DoubleSide,
    roughness: 0.86,
    metalness: 0.0,
    envMapIntensity: 0.24,
    emissive: new THREE.Color(0x131f0e),
    emissiveIntensity: 0.06,
  });
  const rwDepth = pineDepthMat || new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: pineCardTex,
    alphaTest: 0.28,
  });
  const brDepth = broadDepthMat || new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: broadCardTex,
    alphaTest: 0.28,
  });

  const redwoodLayers = buildGiantRedwoodLayers();
  const spruceLayers = buildAlpineSpruceLayers();
  const broadLayers = buildBroadleafTreeLayers();
  const streamChunks = [];
  const dm = new THREE.Object3D();
  const aoM = new THREE.Object3D();
  const tintC = new THREE.Color();
  const _up = new THREE.Vector3(0, 1, 0);
  const _nrm = new THREE.Vector3();
  const terrainNormal = (x, z) => {
    const hx = hAt(x + 1.5, z) - hAt(x - 1.5, z);
    const hz = hAt(x, z + 1.5) - hAt(x, z - 1.5);
    return _nrm.set(-hx, 3, -hz).normalize();
  };

  const qScale = isLowEnd ? 0.46 : (isMobile ? 0.74 : 1.0);
  const rng = makeRng(2026);
  // Curated rainforest biome groves (redwood cathedral stands, broadleaf river glades, high spruce canyon ridges)
  const rwSlots = computeCuratedPlacements({
    count: Math.round(620 * qScale),
    seed: 3101,
    bounds: [-270, 270, -260, 260],
    clusters: [
      { x: -65, z: 105, r: 48 }, { x: 75, z: 95, r: 46 },
      { x: -165, z: -30, r: 52 }, { x: 165, z: -45, r: 50 },
      { x: -35, z: -125, r: 45 }, { x: 85, z: -135, r: 48 },
      { x: -140, z: 175, r: 44 }, { x: 130, z: 165, r: 44 },
    ],
    clusterShare: 0.70,
    lo: 0.94,
    hi: 1.50,
    aspectSpread: 0.16,
  });
  const brSlots = computeCuratedPlacements({
    count: Math.round(400 * qScale),
    seed: 3209,
    bounds: [-265, 265, -255, 255],
    clusters: [
      { x: -85, z: 18, r: 42 }, { x: 65, z: 22, r: 44 },
      { x: -140, z: 112, r: 38 }, { x: 120, z: 115, r: 38 },
      { x: 12, z: 195, r: 40 },
    ],
    clusterShare: 0.68,
    lo: 1.05,
    hi: 1.72,
    aspectSpread: 0.16,
  });
  const spSlots = computeCuratedPlacements({
    count: Math.round(280 * qScale),
    seed: 3313,
    bounds: [-275, 275, -265, 190],
    clusters: [
      { x: -42, z: -182, r: 54 }, { x: -222, z: -18, r: 52 },
      { x: 220, z: -22, r: 52 }, { x: 145, z: -158, r: 46 },
    ],
    clusterShare: 0.74,
    lo: 1.02,
    hi: 1.66,
    aspectSpread: 0.18,
  });

  const filterTreeSlots = (slots, yOff, colR) => {
    const out = [];
    for (let i = 0; i < slots.length; i++) {
      const sl = slots[i];
      const h = hAt(sl.x, sl.z);
      const rd = nearRoad(sl.x, sl.z)[0];
      if (h < FOREST_WATER + 0.15 || rd < 5.8 || Math.hypot(sl.x, sl.z - 166) < 15 || Math.hypot(sl.x + 10, sl.z + 42) < 17) continue;
      const nt = fbm2D(sl.x * 0.04, sl.z * 0.04, { octaves: 2, seed: 733 }) * 0.18;
      out.push({ x: sl.x, z: sl.z, h: h + yOff, sW: sl.sW, sH: sl.sH, rotY: sl.rotY, nt, colR });
    }
    return out;
  };
  const rwItems = filterTreeSlots(rwSlots, -0.35, 0.96);
  const brItems = filterTreeSlots(brSlots, -0.25, 0.84);
  const spItems = filterTreeSlots(spSlots, -0.28, 0.72);

  function addSpeciesChunks(items, layers, folMat, depthMat, lodGeo, lodMat, midScaleY = 1.0, aoMult = 4.6) {
    const rawChunks = groupItemsIntoChunks(items, 74);
    rawChunks.forEach((rc) => {
      const cnt = rc.items.length;
      if (!cnt) return;
      const trunkM = new THREE.InstancedMesh(layers.trunk, barkMat, cnt);
      const folM = new THREE.InstancedMesh(layers.foliage, folMat, cnt);
      const midM = new THREE.InstancedMesh(lodGeo, lodMat, cnt);
      const aoMsh = !isLowEnd ? new THREE.InstancedMesh(contactAOGeo, contactAOMat, cnt) : null;
      trunkM.castShadow = !isLowEnd;
      trunkM.receiveShadow = true;
      folM.castShadow = !isLowEnd;
      folM.receiveShadow = true;
      folM.customDepthMaterial = depthMat;
      trunkM.frustumCulled = false;
      folM.frustumCulled = false;
      midM.frustumCulled = false;
      midM.visible = false;
      group.add(trunkM, folM, midM);
      if (aoMsh) {
        aoMsh.frustumCulled = false;
        group.add(aoMsh);
      }

      for (let i = 0; i < cnt; i++) {
        const it = rc.items[i];
        dm.position.set(it.x, it.h, it.z);
        dm.scale.set(it.sW, it.sH, it.sW);
        dm.rotation.set(0, it.rotY, 0);
        dm.updateMatrix();
        trunkM.setMatrixAt(i, dm.matrix);
        folM.setMatrixAt(i, dm.matrix);

        dm.scale.set(it.sW, it.sH * midScaleY, it.sW);
        dm.updateMatrix();
        midM.setMatrixAt(i, dm.matrix);

        // Peaceful natural deep emerald / mossy olive tonal variety (no flat neon green!)
        const shade = 0.84 + it.nt * 0.9;
        tintC.setRGB(shade * 0.94, shade * 1.03, shade * 0.86);
        folM.setColorAt(i, tintC);
        midM.setColorAt(i, tintC);

        if (aoMsh) {
          aoM.position.set(it.x, it.h + 0.42, it.z);
          aoM.quaternion.setFromUnitVectors(_up, terrainNormal(it.x, it.z));
          aoM.scale.set(it.sW * aoMult, 1, it.sW * aoMult);
          aoM.updateMatrix();
          aoMsh.setMatrixAt(i, aoM.matrix);
        }

        solid.push({
          x: it.x, z: it.z, r: it.colR * it.sW, type: 'pine', hp: 1, broken: false,
          ms: [trunkM, folM], midMesh: midM, idx: i, h: it.h, s: it.sW, sW: it.sW, sH: it.sH, rotY: it.rotY,
          origTint: [tintC.r, tintC.g, tintC.b],
        });
      }
      trunkM.instanceMatrix.needsUpdate = true;
      folM.instanceMatrix.needsUpdate = true;
      if (folM.instanceColor) folM.instanceColor.needsUpdate = true;
      midM.instanceMatrix.needsUpdate = true;
      if (midM.instanceColor) midM.instanceColor.needsUpdate = true;
      if (aoMsh) aoMsh.instanceMatrix.needsUpdate = true;

      const cy = (rc.minY + rc.maxY) * 0.5 + 6.5;
      const rad = Math.hypot(74 * 0.74, (rc.maxY - rc.minY) * 0.5) + 12.0;
      streamChunks.push({
        cx: rc.cx,
        cz: rc.cz,
        sphere: new THREE.Sphere(new THREE.Vector3(rc.cx, cy, rc.cz), rad),
        nearMeshes: aoMsh ? [trunkM, folM, aoMsh] : [trunkM, folM],
        midMesh: midM,
        lod: LOD_NEAR,
      });
    });
  }

  addSpeciesChunks(rwItems, redwoodLayers, redwoodFolMat, rwDepth, pineLodGeo, pineLodMat, 1.92, 5.2);
  addSpeciesChunks(brItems, broadLayers, broadFolMat, brDepth, broadLodGeo || pineLodGeo, broadLodMat || pineLodMat, 1.0, 4.4);
  addSpeciesChunks(spItems, spruceLayers, spruceFolMat, rwDepth, spruceLodGeo || pineLodGeo, spruceLodMat || pineLodMat, 1.0, 3.8);

  // ── 7. Dense arched emerald fern walls, leafy shrubs & mossy grass tufts lining muddy trails ──
  const fernGeo = buildJungleFernGeo();
  const fernMat = new THREE.MeshStandardMaterial({
    map: fernCardTex,
    color: 0xa8c780,
    alphaTest: 0.24,
    side: THREE.DoubleSide,
    roughness: 0.86,
    metalness: 0.0,
    emissive: new THREE.Color(0x0d1b0a),
    emissiveIntensity: 0.05,
  });
  const fernPts = [];
  const shrubPts = [];
  const grassPts = [];
  curves.forEach((c) => {
    const step = isLowRam ? 3 : 2;
    for (let i = 2; i < c.length - 2; i += step) {
      const p = c[i];
      const a = c[i - 1], b = c[i + 1];
      const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l;
      for (const side of [-1, 1]) {
        if (rng() > 0.20) {
          const fx = p.x + nx * side * (FOREST_ROAD_HALF_W + nLerp(0.85, 3.6, rng()));
          const fz = p.z + nz * side * (FOREST_ROAD_HALF_W + nLerp(0.85, 3.6, rng()));
          const fh = hAt(fx, fz);
          if (fh >= FOREST_WATER + 0.05) {
            fernPts.push({ x: fx, z: fz, h: fh - 0.1, s: nLerp(0.75, 1.48, rng()), ry: rng() * Math.PI * 2 });
          }
        }
        if (shrubCardGeo && shrubCardMat && rng() > 0.56) {
          const sx = p.x + nx * side * (FOREST_ROAD_HALF_W + nLerp(2.2, 6.2, rng()));
          const sz = p.z + nz * side * (FOREST_ROAD_HALF_W + nLerp(2.2, 6.2, rng()));
          const sh = hAt(sx, sz);
          if (sh >= FOREST_WATER + 0.1) {
            shrubPts.push({ x: sx, z: sz, h: sh - 0.14, s: nLerp(0.82, 1.65, rng()), ry: rng() * Math.PI * 2 });
          }
        }
        if (grassTuftGeo && grassCardMat && rng() > 0.28) {
          const gx = p.x + nx * side * (FOREST_ROAD_HALF_W + nLerp(0.4, 2.8, rng()));
          const gz = p.z + nz * side * (FOREST_ROAD_HALF_W + nLerp(0.4, 2.8, rng()));
          const gh = hAt(gx, gz);
          if (gh >= FOREST_WATER + 0.05) {
            grassPts.push({ x: gx, z: gz, h: gh - 0.08, s: nLerp(0.72, 1.45, rng()), ry: rng() * Math.PI * 2 });
          }
        }
      }
    }
  });
  const fernMesh = new THREE.InstancedMesh(fernGeo, fernMat, Math.max(1, fernPts.length));
  fernMesh.frustumCulled = false;
  fernMesh.receiveShadow = true;
  fernPts.forEach((it, idx) => {
    dm.position.set(it.x, it.h, it.z);
    dm.scale.set(it.s, it.s * nLerp(0.8, 1.25, rng()), it.s);
    dm.rotation.set(0, it.ry, 0);
    dm.updateMatrix();
    fernMesh.setMatrixAt(idx, dm.matrix);
    tintC.setRGB(nLerp(0.78, 1.04, rng()), nLerp(0.88, 1.08, rng()), nLerp(0.72, 0.92, rng()));
    fernMesh.setColorAt(idx, tintC);
  });
  fernMesh.instanceMatrix.needsUpdate = true;
  if (fernMesh.instanceColor) fernMesh.instanceColor.needsUpdate = true;
  group.add(fernMesh);

  if (shrubCardGeo && shrubCardMat && shrubPts.length) {
    const shrubM = new THREE.InstancedMesh(shrubCardGeo, shrubCardMat, shrubPts.length);
    shrubM.frustumCulled = false;
    shrubM.receiveShadow = true;
    shrubPts.forEach((it, idx) => {
      dm.position.set(it.x, it.h, it.z);
      dm.scale.set(it.s, it.s * nLerp(0.78, 1.22, rng()), it.s);
      dm.rotation.set(0, it.ry, 0);
      dm.updateMatrix();
      shrubM.setMatrixAt(idx, dm.matrix);
      tintC.setRGB(nLerp(0.68, 0.92, rng()), nLerp(0.82, 1.02, rng()), nLerp(0.66, 0.86, rng()));
      shrubM.setColorAt(idx, tintC);
    });
    shrubM.instanceMatrix.needsUpdate = true;
    if (shrubM.instanceColor) shrubM.instanceColor.needsUpdate = true;
    group.add(shrubM);
  }

  if (grassTuftGeo && grassCardMat && grassPts.length) {
    const grassM = new THREE.InstancedMesh(grassTuftGeo, grassCardMat, grassPts.length);
    grassM.frustumCulled = false;
    grassM.receiveShadow = true;
    grassPts.forEach((it, idx) => {
      dm.position.set(it.x, it.h, it.z);
      dm.scale.set(it.s, it.s * nLerp(0.8, 1.3, rng()), it.s);
      dm.rotation.set(0, it.ry, 0);
      dm.updateMatrix();
      grassM.setMatrixAt(idx, dm.matrix);
      tintC.setRGB(nLerp(0.64, 0.88, rng()), nLerp(0.78, 0.98, rng()), nLerp(0.58, 0.78, rng()));
      grassM.setColorAt(idx, tintC);
    });
    grassM.instanceMatrix.needsUpdate = true;
    if (grassM.instanceColor) grassM.instanceColor.needsUpdate = true;
    group.add(grassM);
  }

  // ── 8. Overhead drooping jungle liana vines spanning narrow muddy trails (Image 2!) ──
  const vineGeo = buildVineCurtainGeo();
  const vineMat = new THREE.MeshStandardMaterial({ color: 0x3b4827, roughness: 0.92, metalness: 0.0 });
  const canopyAnchors = [...rwItems, ...brItems];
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
    color: 0x8b7d65,
    roughness: 0.95,
    metalness: 0.0,
  });
  const postGeo = new THREE.CylinderGeometry(0.11, 0.14, 1.35, 6);
  postGeo.translate(0, 0.67, 0);
  const postMat = new THREE.MeshStandardMaterial({
    color: 0x7b5e3c,
    roughness: 0.92,
    metalness: 0.0,
  });
  const junctionHubs = [[0, 166], [-10, -42], [-44, -152], [138, 22], [204, 10], [-206, -90]];
  const isNearHub = (x, z, d) => junctionHubs.some(([hx, hz]) => Math.hypot(x - hx, z - hz) < d);

  const logPts = [];
  const guidePostPts = [];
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
            solid.push({ x: lx, z: lz, r: 0.98, type: 'rock', hp: 1, broken: false });
          }
        }
      }

      // Pair low wooden trail guideposts along road shoulders & mud-bog approaches
      if (i % 18 === 0 || (curv > 0.18 && i % 6 === 0)) {
        for (const side of [-1, 1]) {
          const gx = p.x + nx * side * (FOREST_ROAD_HALF_W + 1.15);
          const gz = p.z + nz * side * (FOREST_ROAD_HALF_W + 1.15);
          if (nearRoad(gx, gz)[0] < FOREST_ROAD_HALF_W + 0.55) continue;
          const gh = hAt(gx, gz);
          if (gh >= FOREST_WATER + 0.12) {
            guidePostPts.push({ x: gx, y: gh - 0.08, z: gz, yaw: Math.atan2(ux, uz) });
          }
        }
      }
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
  });
  logMesh.instanceMatrix.needsUpdate = true;
  group.add(logMesh);

  if (guidePostPts.length) {
    const postMesh = new THREE.InstancedMesh(postGeo, postMat, guidePostPts.length);
    postMesh.castShadow = false;
    postMesh.receiveShadow = true;
    postMesh.frustumCulled = false;
    guidePostPts.forEach((it, idx) => {
      dm.position.set(it.x, it.y, it.z);
      dm.scale.set(1, 1, 1);
      dm.rotation.set(0, it.yaw, 0);
      dm.updateMatrix();
      postMesh.setMatrixAt(idx, dm.matrix);
    });
    postMesh.instanceMatrix.needsUpdate = true;
    group.add(postMesh);
  }

  // Mossy wet boulders along the jungle river & rocky rapids (Image 4!)
  const boulderN = Math.round(280 * qScale);
  const boulderMesh = new THREE.InstancedMesh(mossyBoulderGeo, mossyArchMat, boulderN);
  boulderMesh.castShadow = !isLowRam;
  boulderMesh.receiveShadow = true;
  boulderMesh.frustumCulled = false;
  let bCnt = 0;
  for (let i = 0; i < boulderN * 6 && bCnt < boulderN; i++) {
    const bx = nLerp(-260, 260, rng());
    const bz = forestRiverZ(bx) + nLerp(-19, 19, rng());
    const bh = hAt(bx, bz);
    if (nearRoad(bx, bz)[0] < 4.5) continue;
    const bs = nLerp(0.45, 1.55, rng());
    dm.position.set(bx, bh - 0.16, bz);
    dm.scale.set(bs, bs * nLerp(0.7, 1.1, rng()), bs);
    dm.rotation.set(rng() * 0.4, rng() * 6.28, rng() * 0.4);
    dm.updateMatrix();
    boulderMesh.setMatrixAt(bCnt, dm.matrix);
    solid.push({ x: bx, z: bz, r: bs * 0.78, type: 'rock', hp: 1, broken: false });
    bCnt++;
  }
  boulderMesh.count = bCnt;
  boulderMesh.instanceMatrix.needsUpdate = true;
  group.add(boulderMesh);

  // ── 10. Volumetric emerald-gold canopy sun shafts & drifting rainforest mist/spores ──
  const rayMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0xeef5b8) },
      uTime: { value: 0 },
      uIntensity: { value: 0.10 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vec4 mv = viewMatrix * wp;
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uTime;
      uniform float uIntensity;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        float fresnel = pow(abs(dot(vNormal, vViewDir)), 1.45);
        float vert = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.15, vUv.y);
        float shimmer = 0.82 + 0.18 * sin(uTime * 0.65 + vUv.y * 6.0);
        gl_FragColor = vec4(uColor, fresnel * vert * uIntensity * shimmer);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const shafts = [];
  const rayUp = new THREE.Vector3(0, 1, 0);
  const sDir = sunDir.clone().normalize();
  [
    [0, 12, 0, 7, 46],
    [-18, 15, -24, 9, 58],
    [16, 14, -18, 10, 56],
    [-38, 18, 18, 12, 62],
    [32, 16, 22, 11, 58],
  ].forEach(([ox, oy, oz, rad, len], idx) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.22, rad, len, 10, 1, true), rayMat);
    mesh.position.set(ox, oy, oz);
    mesh.quaternion.setFromUnitVectors(rayUp, sDir);
    mesh.renderOrder = 3;
    group.add(mesh);
    shafts.push({ mesh, ox, oy, oz, ph: idx * 1.4 });
  });

  // Floating sunlit golden pollen / rainforest spores swirling gently near the car
  const sporeGeo = new THREE.BufferGeometry();
  const spArr = [];
  const sporeCount = isLowEnd ? 96 : (isMobile ? 150 : 280);
  for (let i = 0; i < sporeCount; i++) {
    spArr.push(nLerp(-22, 22, rng()), nLerp(0.5, 9.5, rng()), nLerp(-22, 22, rng()));
  }
  sporeGeo.setAttribute('position', new THREE.Float32BufferAttribute(spArr, 3));
  const spores = new THREE.Points(
    sporeGeo,
    new THREE.PointsMaterial({ color: 0xffd792, size: 0.14, transparent: true, opacity: 0.58, depthWrite: false })
  );
  group.add(spores);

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

  const crateMat = new THREE.MeshStandardMaterial({ color: 0x8f663e, map: redwoodBarkTex, roughness: 0.88, metalness: 0.0 });
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0xb83624, roughness: 0.45, metalness: 0.48 });
  const dynLogGeo = new THREE.CylinderGeometry(0.32, 0.42, 2.4, 7);
  dynLogGeo.rotateZ(Math.PI / 2);
  dynLogGeo.translate(0, 0.32, 0);
  const dynCrateGeo = new THREE.BoxGeometry(1.15, 1.05, 1.15);
  dynCrateGeo.translate(0, 0.52, 0);
  const dynBarrelGeo = new THREE.CylinderGeometry(0.42, 0.42, 1.05, 8);
  dynBarrelGeo.translate(0, 0.52, 0);

  const dynPool = Array.from({ length: 26 }, () => {
    const g = new THREE.Group();
    const mBoulder = new THREE.Mesh(mossyBoulderGeo, mossyArchMat);
    mBoulder.position.y = 0.28;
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
      dynamicSolid.push({
        x: hz.x, z: hz.z, r: hz.r, type: hz.physType,
        hp: 1, broken: false, mesh: slot.g, py: hz.y,
      });
    }
    activeObstacles.length = 0;
    for (let i = 0; i < solid.length; i++) activeObstacles.push(solid[i]);
    for (let i = 0; i < dynamicSolid.length; i++) activeObstacles.push(dynamicSolid[i]);
    return spec;
  }

  // ── 11. Physics queries (exact surface, mud pits, water depth & non-negative terrain bumps) ──
  const waterDepthAt = (px, pz) => Math.max(0, FOREST_WATER - Math.max(hAt(px, pz), FOREST_WATER - 1.25));
  function surfaceAt(px, pz) {
    if (isInMudPit(px, pz)) return 'mud';
    const th = hAt(px, pz);
    if (th < FOREST_WATER + 0.65 && th >= FOREST_WATER - 0.35) return 'mud';
    const rd = nearRoad(px, pz)[0];
    if (forestRockyAt(px, pz) > 0.42 && rd > FOREST_ROAD_HALF_W + 0.2) return 'rocky';
    if (rd <= FOREST_ROAD_HALF_W + 0.45) return 'gravel'; // damp slick forest mud-gravel trail
    return 'grass';
  }
  function roadCrownLift(rd) {
    const lat = nClamp(rd / FOREST_ROAD_HALF_W, 0, 1);
    if (lat <= 0.52) return nLerp(0.14, 0.02, lat / 0.52);
    return nLerp(0.02, 0.05, (lat - 0.52) / 0.48);
  }
  const groundAt = (px, pz) => {
    const th = Math.max(hAt(px, pz), FOREST_WATER - 1.15);
    const rd = nearRoad(px, pz)[0];
    const rough = forestRockyAt(px, pz);
    const bump = Math.max(0, fbm2D(px * 0.42, pz * 0.42, { octaves: 3, seed: 809 }));
    const offBump = bump * (0.04 + 0.12 * rough);
    if (rd <= FOREST_ROAD_HALF_W + 0.55) {
      const sb = rd <= FOREST_ROAD_HALF_W ? 1 : 1 - nSmooth((rd - FOREST_ROAD_HALF_W) / 0.55);
      return th + Math.max((roadCrownLift(rd) + 0.02) * sb, offBump * (1 - sb));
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
  let updateTick = 0;

  function update(dt, timeSec, cam, vs, curVegDistScale, fogColor, fogNearCur, fogFarCur) {
    updateTick++;
    rayMat.uniforms.uTime.value = timeSec;
    wfUniforms.uTime.value = timeSec;
    wfUniforms.uFogColor.value.copy(fogColor);
    wfUniforms.uFogNear.value = fogNearCur;
    wfUniforms.uFogFar.value = fogFarCur;

    water.uniforms.uFogColor.value.copy(fogColor);
    water.uniforms.uFogNear.value = fogNearCur;
    water.uniforms.uFogFar.value = fogFarCur;
    const fx = Math.sin(vs.a), fz = -Math.cos(vs.a);
    const curD = waterDepthAt(vs.x, vs.z);
    water.update(timeSec, vs.x, vs.z, fx, fz, vs.v, curD > 0.04, curD, vs.st);

    // Move canopy god rays gently around driver
    for (let i = 0; i < shafts.length; i++) {
      const s = shafts[i];
      const f = i === 0 ? 1.0 : 0.6;
      s.mesh.position.x = s.ox + vs.x * f + Math.sin(timeSec * 0.14 + s.ph) * 2.2;
      s.mesh.position.y = s.oy + vs.y * 0.45;
      s.mesh.position.z = s.oz + vs.z * f;
    }

    // Drifting golden rainforest pollen / spores (throttled to 30Hz on low-end!)
    spores.position.set(vs.x, vs.y, vs.z);
    if (!isLowEnd || (updateTick & 1) === 0) {
      const pStep = isLowEnd ? dt * 2 : dt;
      const spPos = sporeGeo.attributes.position;
      for (let i = 0; i < spPos.count; i++) {
        let y = spPos.getY(i) - pStep * 0.35;
        if (y < 0.2) y = 9.5;
        spPos.setY(i, y);
      }
      spPos.needsUpdate = true;

      // Gentle cascading waterfall spray shimmer when close
      if (Math.hypot(vs.x - archX, vs.z - archZ) < fogFarCur + 22) {
        const p = wfSprayGeo.attributes.position;
        for (let i = 0; i < p.count; i++) {
          let y = p.getY(i) + pStep * 1.4;
          if (y > 4.6) y = 0.0;
          p.setY(i, y);
        }
        p.needsUpdate = true;
      }
    }

    // Predictive 2-tier progressive redwood chunk LOD streaming
    cam.updateMatrixWorld();
    _proj.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    _frust.setFromProjectionMatrix(_proj);
    const predFocus = computePredictiveFocus(vs.x, vs.z, vs.vx, vs.vz, vs.a, 1.65, 42);
    const targets = new Array(streamChunks.length);
    for (let i = 0; i < streamChunks.length; i++) {
      const ch = streamChunks[i];
      const inF = _frust.intersectsSphere(ch.sphere);
      const lod = classifyChunkLod({
        cx: ch.cx, cz: ch.cz,
        camX: cam.position.x, camZ: cam.position.z,
        focusX: predFocus.x, focusZ: predFocus.z,
        nearDist: isLowEnd ? 80 : (isMobile ? 90 : 112),
        midDist: isLowEnd ? 175 : (isMobile ? 195 : 235),
        prevLod: ch.lod, hysteresis: 14,
        distScale: curVegDistScale, inFrustum: inF,
      });
      const dist = Math.min(Math.hypot(ch.cx - cam.position.x, ch.cz - cam.position.z), Math.hypot(ch.cx - predFocus.x, ch.cz - predFocus.z));
      targets[i] = { lod, dist };
    }
    stepStreamingBudget(streamChunks, targets, isMobile ? 6 : 10);
    for (let i = 0; i < streamChunks.length; i++) {
      const ch = streamChunks[i];
      const showNear = ch.lod === LOD_NEAR;
      const showMid = ch.lod === LOD_MID;
      for (let m = 0; m < ch.nearMeshes.length; m++) ch.nearMeshes[m].visible = showNear;
      ch.midMesh.visible = showMid;
    }
  }

  return {
    id: 'forest',
    group,
    water,
    skyMap,
    mapBg,
    mapCoord: (px, pz) => [(px + 300) / 600 * 130, (pz + 300) / 600 * 130],
    waterLevel: FOREST_WATER,
    fogColor: FOREST_FOG_COLOR,
    fogNear: isLowEnd ? 40 : (isMobile ? 44 : 52),
    fogFar: isLowEnd ? 185 : (isMobile ? 210 : 245),
    solid,
    curves,
    configureLevel,
    roadDistAt: (px, pz) => nearRoad(px, pz)[0],
    findNearestRoadPoint,
    hAt,
    riverDistAt: (px, pz) => Math.abs(pz - forestRiverZ(px)),
    physQuery: {
      groundAt,
      waterAt: (px, pz) => hAt(px, pz) < FOREST_WATER,
      waterDepthAt,
      surfaceAt,
      onRoadAt: (px, pz) => nearRoad(px, pz)[0] <= FOREST_ROAD_HALF_W + 0.9,
      rockyAt: forestRockyAt,
      snowAt: () => false,
      obstacles: activeObstacles,
      gripScale: 1.0,
      mudDrag: 1.0,
    },
    update,
  };
}
