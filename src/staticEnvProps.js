/**
 * Ultra-lightweight, 100% static, GPU-instanced photorealistic PBR environment props
 * designed for smooth framerates on low-end devices.
 *
 * - Zero dynamic/live updates (matrices baked once, matrixAutoUpdate = false)
 * - Zero shadow-map overhead (castShadow = false, receiveShadow = false)
 * - Only 4 draw calls total across hundreds of grounded roadside details:
 *     1. Micro pebble & mineral gravel scatter along road shoulders (3D granular particle look)
 *     2. Weathered Himalayan granite scatter boulders outside widened driving lanes
 *     3. Chamfered white/ochre stone kilometer bollards along route curves
 *     4. Stacked pine timber log piles resting outside curves & village turnouts
 */
import * as THREE from 'three';
import { mountEqualCountFixedStones } from './stonePlacer.js';
import { applyFoliageTranslucencyShader, applyStableLambertFoliageShader } from './envShaders.js';

function makeRng(seed = 7717) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeBollardTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const ctx = c.getContext('2d');
  // Weathered lime-white stone shaft
  ctx.fillStyle = '#ddd7c9';
  ctx.fillRect(0, 0, 64, 128);
  // Subtle dirt splash near base
  const g = ctx.createLinearGradient(0, 80, 0, 128);
  g.addColorStop(0, 'rgba(90,74,54,0)');
  g.addColorStop(1, 'rgba(72,56,40,0.72)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 80, 64, 48);
  // Classic Himalayan ochre/saffron milestone cap
  ctx.fillStyle = '#c88c24';
  ctx.fillRect(0, 0, 64, 34);
  ctx.fillStyle = '#996816';
  ctx.fillRect(0, 32, 64, 5);
  const t = new THREE.CanvasTexture(c);
  t.encoding = THREE.sRGBEncoding;
  t.needsUpdate = true;
  return t;
}

export function createStaticEnvProps(parent, {
  curves = [],
  hAt,
  roadDistAt,
  roadHalfW = 5.6,
  waterLevel = -1.3,
  rockTex = null,
  mossyRockTex = null,
  stoneModels = [],
  solid = null,
  woodTex = null,
  isLowEnd = false,
  isMobile = false,
  waterDistAt = null,
  waterCenters = null,
  worldHalf = 285,
  seed = 9013,
} = {}) {
  const group = new THREE.Group();
  group.name = 'static_env_props';
  group.matrixAutoUpdate = false;
  const rng = makeRng(seed);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  // Sample clean roadside shoulder anchor positions strictly outside the driving lane
  const pebbleItems = [];
  const boulderItems = [];
  const bollardItems = [];
  const logItems = [];

  // Photorealistic riparian (river & pond) + meadow plant & rock varieties
  const cattailItems = [];
  const fernItems = [];
  const broadleafItems = [];
  const flowerItems = [];
  const riverCobbleItems = [];
  const slateSlabItems = [];
  const grassTuftItems = [];

  const maxPebbles = isLowEnd ? 520 : 1100;
  const maxBoulders = isLowEnd ? 75 : 150;
  const maxBollards = isLowEnd ? 48 : 88;
  const maxLogs = isLowEnd ? 24 : 44;

  const maxCattails = isLowEnd ? 190 : 380;
  const maxFerns = isLowEnd ? 180 : 360;
  const maxBroadleaf = isLowEnd ? 110 : 220;
  const maxFlowers = isLowEnd ? 220 : 460;
  const maxRiverCobbles = isLowEnd ? 260 : 520;
  const maxSlateSlabs = isLowEnd ? 95 : 190;
  const maxGrassTufts = isLowEnd ? 480 : 1100;

  for (let ci = 0; ci < curves.length; ci++) {
    const c = curves[ci];
    if (!c || c.length < 4) continue;

    for (let i = 2; i < c.length - 2; i++) {
      const p = c[i];
      const a = c[i - 1];
      const b = c[i + 1];
      const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const nx = -(b.z - a.z) / len;
      const nz = (b.x - a.x) / len;
      const yaw = Math.atan2(b.x - a.x, b.z - a.z);

      // Granular 3D pebbles along road edge shoulders (creates crisp particle/mineral look)
      if (pebbleItems.length < maxPebbles && i % 2 === 0) {
        const countHere = isLowEnd ? 1 : 2;
        for (let k = 0; k < countHere && pebbleItems.length < maxPebbles; k++) {
          const side = rng() < 0.5 ? -1 : 1;
          const lat = roadHalfW + 0.15 + rng() * 5.4;
          const px = p.x + nx * side * lat + (rng() - 0.5) * 1.1;
          const pz = p.z + nz * side * lat + (rng() - 0.5) * 1.1;
          const py = hAt(px, pz);
          if (py < waterLevel + 0.08) continue;
          if (roadDistAt && roadDistAt(px, pz) < roadHalfW - 0.15) continue;
          pebbleItems.push({
            x: px,
            y: py + 0.01,
            z: pz,
            sx: 0.08 + rng() * 0.22,
            sy: 0.03 + rng() * 0.09,
            sz: 0.08 + rng() * 0.20,
            ry: rng() * Math.PI * 2,
            rx: (rng() - 0.5) * 0.35,
            rz: (rng() - 0.5) * 0.35,
            tone: 0.56 + rng() * 0.42,
            warm: rng(),
          });
        }
      }

      // Himalayan white/ochre stone milestone bollards neatly framing outer edges
      if (bollardItems.length < maxBollards && i % 26 === 0) {
        const side = (ci + Math.floor(i / 26)) % 2 === 0 ? 1 : -1;
        const lat = roadHalfW + 1.15;
        const bx = p.x + nx * side * lat;
        const bz = p.z + nz * side * lat;
        const by = hAt(bx, bz);
        if (by > waterLevel + 0.25 && (!roadDistAt || roadDistAt(bx, bz) >= roadHalfW + 0.65)) {
          bollardItems.push({ x: bx, y: by - 0.06, z: bz, ry: yaw, s: 0.9 + rng() * 0.22 });
        }
      }

      // Static mossy granite shoulder boulders well clear of the smooth lane
      if (boulderItems.length < maxBoulders && i % 19 === 6) {
        const side = rng() < 0.5 ? -1 : 1;
        const lat = roadHalfW + 2.8 + rng() * 8.5;
        const rx = p.x + nx * side * lat;
        const rz = p.z + nz * side * lat;
        const ry = hAt(rx, rz);
        if (ry > waterLevel + 0.12 && (!roadDistAt || roadDistAt(rx, rz) >= roadHalfW + 2.0)) {
          const s = 0.42 + rng() * 0.88;
          boulderItems.push({
            x: rx,
            y: ry + s * 0.12,
            z: rz,
            sx: s * (0.85 + rng() * 0.45),
            sy: s * (0.48 + rng() * 0.38),
            sz: s * (0.82 + rng() * 0.45),
            rx: (rng() - 0.5) * 0.35,
            ry: rng() * Math.PI * 2,
            rz: (rng() - 0.5) * 0.35,
            tone: 0.72 + rng() * 0.28,
          });
        }
      }

      // Stacked static roadside timber logs near gentle turnouts
      if (logItems.length < maxLogs && i % 64 === 14) {
        const side = rng() < 0.5 ? -1 : 1;
        const lat = roadHalfW + 3.4 + rng() * 3.8;
        const lx = p.x + nx * side * lat;
        const lz = p.z + nz * side * lat;
        const ly = hAt(lx, lz);
        if (ly > waterLevel + 0.35 && (!roadDistAt || roadDistAt(lx, lz) >= roadHalfW + 2.5)) {
          const lYaw = yaw + (rng() - 0.5) * 0.35;
          const ox = Math.cos(lYaw);
          const oz = -Math.sin(lYaw);
          // 3 stacked logs per pile (bottom pair + top log)
          logItems.push({ x: lx - ox * 0.18, y: ly + 0.15, z: lz - oz * 0.18, ry: lYaw, s: 1.0 });
          logItems.push({ x: lx + ox * 0.18, y: ly + 0.15, z: lz + oz * 0.18, ry: lYaw, s: 0.96 });
          if (logItems.length < maxLogs) {
            logItems.push({ x: lx, y: ly + 0.42, z: lz, ry: lYaw + 0.03, s: 0.94 });
          }
        }
      }

      // Trailside alpine wildflowers & occasional ferns framing grassy verges
      if (flowerItems.length < maxFlowers && i % 7 === 3) {
        const side = rng() < 0.5 ? -1 : 1;
        const lat = roadHalfW + 0.9 + rng() * 14.0;
        const fx = p.x + nx * side * lat + (rng() - 0.5) * 2.2;
        const fz = p.z + nz * side * lat + (rng() - 0.5) * 2.2;
        const fy = hAt(fx, fz);
        if (fy > waterLevel + 0.25 && fy < 26 && (!roadDistAt || roadDistAt(fx, fz) >= roadHalfW + 0.8)) {
          flowerItems.push({
            x: fx, y: fy - 0.02, z: fz,
            s: 0.72 + rng() * 0.72,
            ry: rng() * Math.PI * 2,
            pal: Math.floor(rng() * 4),
          });
        }
      }
      if (fernItems.length < maxFerns && i % 11 === 5) {
        const side = rng() < 0.5 ? -1 : 1;
        const lat = roadHalfW + 1.5 + rng() * 12.0;
        const fx = p.x + nx * side * lat + (rng() - 0.5) * 1.8;
        const fz = p.z + nz * side * lat + (rng() - 0.5) * 1.8;
        const fy = hAt(fx, fz);
        if (fy > waterLevel + 0.2 && fy < 20 && (!roadDistAt || roadDistAt(fx, fz) >= roadHalfW + 1.2)) {
          fernItems.push({
            x: fx, y: fy - 0.04, z: fz,
            s: 0.85 + rng() * 0.95,
            ry: rng() * Math.PI * 2,
            tone: 0.78 + rng() * 0.34,
          });
        }
      }
      // Natural alpine & mountain grass tufts hugging gravel shoulders and clearings
      if (grassTuftItems.length < maxGrassTufts && i % 3 === 0) {
        const countTuft = isLowEnd ? 1 : 2;
        for (let gt = 0; gt < countTuft && grassTuftItems.length < maxGrassTufts; gt++) {
          const side = rng() < 0.5 ? -1 : 1;
          const lat = roadHalfW + 0.55 + rng() * 13.5;
          const gx = p.x + nx * side * lat + (rng() - 0.5) * 2.2;
          const gz = p.z + nz * side * lat + (rng() - 0.5) * 2.2;
          const gy = hAt(gx, gz);
          if (gy > waterLevel + 0.14 && gy < 18.5 && (!roadDistAt || roadDistAt(gx, gz) >= roadHalfW + 0.45)) {
            grassTuftItems.push({
              x: gx, y: gy - 0.03, z: gz,
              sx: 0.75 + rng() * 0.80,
              sy: 0.65 + rng() * 0.85,
              ry: rng() * Math.PI * 2,
              tone: 0.74 + rng() * 0.36,
            });
          }
        }
      }
    }
  }

  // Scatter dense photorealistic riparian plants & wet rocks around rivers, streams & ponds
  const tryPlaceRiparian = (px, pz) => {
    const py = hAt(px, pz);
    const rd = roadDistAt ? roadDistAt(px, pz) : 99;
    if (rd < roadHalfW + 0.55) return;
    const alt = py - waterLevel;

    // Right at waterline & damp bank (-0.18m .. +1.35m above water): cattails, broadleaf, wet cobbles, slate slabs
    if (alt >= -0.18 && alt <= 1.35) {
      const r = rng();
      if (r < 0.30 && cattailItems.length < maxCattails && alt >= -0.14 && alt <= 0.88) {
        cattailItems.push({
          x: px, y: py - 0.08, z: pz,
          sx: 0.8 + rng() * 0.55,
          sy: 0.78 + rng() * 0.85,
          ry: rng() * Math.PI * 2,
          tone: 0.78 + rng() * 0.28,
        });
      } else if (r < 0.48 && broadleafItems.length < maxBroadleaf && alt >= 0.0 && alt <= 1.15) {
        broadleafItems.push({
          x: px, y: py - 0.03, z: pz,
          s: 0.75 + rng() * 0.95,
          ry: rng() * Math.PI * 2,
          tone: 0.76 + rng() * 0.32,
        });
      } else if (r < 0.74 && riverCobbleItems.length < maxRiverCobbles && alt >= -0.16 && alt <= 1.25) {
        riverCobbleItems.push({
          x: px, y: py + 0.01, z: pz,
          sx: 0.16 + rng() * 0.46,
          sy: 0.06 + rng() * 0.18,
          sz: 0.16 + rng() * 0.42,
          rx: (rng() - 0.5) * 0.28,
          ry: rng() * Math.PI * 2,
          rz: (rng() - 0.5) * 0.28,
          tone: 0.34 + rng() * 0.32,
        });
      } else if (slateSlabItems.length < maxSlateSlabs && alt >= -0.05 && alt <= 1.35) {
        slateSlabItems.push({
          x: px, y: py - 0.02, z: pz,
          sx: 0.55 + rng() * 1.15,
          sy: 0.10 + rng() * 0.18,
          sz: 0.48 + rng() * 0.95,
          rx: (rng() - 0.5) * 0.18,
          ry: rng() * Math.PI * 2,
          rz: (rng() - 0.5) * 0.18,
          tone: 0.46 + rng() * 0.34,
        });
      }
    } else if (alt > 1.35 && alt <= 4.2) {
      // Moist upper banks: lush ferns & wildflower clusters
      if (rng() < 0.55 && fernItems.length < maxFerns) {
        fernItems.push({
          x: px, y: py - 0.04, z: pz,
          s: 0.9 + rng() * 1.15,
          ry: rng() * Math.PI * 2,
          tone: 0.76 + rng() * 0.32,
        });
      } else if (flowerItems.length < maxFlowers) {
        flowerItems.push({
          x: px, y: py - 0.02, z: pz,
          s: 0.8 + rng() * 0.78,
          ry: rng() * Math.PI * 2,
          pal: Math.floor(rng() * 4),
        });
      }
    }
  };

  // Explicit lake/pond rim sampling for guaranteed rich pond margins
  if (Array.isArray(waterCenters) && waterCenters.length) {
    for (let li = 0; li < waterCenters.length; li++) {
      const [lx, lz, lr] = waterCenters[li];
      const rimSamples = isLowEnd ? 70 : 140;
      for (let k = 0; k < rimSamples; k++) {
        const ang = (k / rimSamples) * Math.PI * 2 + (rng() - 0.5) * 0.18;
        const rad = lr * (0.72 + rng() * 0.56);
        tryPlaceRiparian(lx + Math.cos(ang) * rad, lz + Math.sin(ang) * rad);
      }
    }
  }

  // Broad river/stream/pond search using waterDistAt callback
  if (waterDistAt) {
    const tries = isLowEnd ? 1900 : 3800;
    for (let t = 0; t < tries; t++) {
      const px = (rng() * 2 - 1) * worldHalf;
      const pz = (rng() * 2 - 1) * worldHalf;
      const wd = waterDistAt(px, pz);
      if (wd > 26) continue;
      tryPlaceRiparian(px, pz);
    }
  }

  // Helper: build lightweight vertex-colored geometry with root embedded near y = 0
  function makeCattailGeos() {
    // Cluster of 4 tall reed stems + blades merged in a single BufferGeometry
    const parts = [];
    const offsets = [[0, 0, 0], [0.16, 0.08, 0.12], [-0.14, 0.10, -0.10], [0.06, -0.16, 0.16]];
    const stemPositions = [], stemNormals = [], stemColors = [], stemIndices = [];
    const headPositions = [], headNormals = [], headIndices = [];
    let sBase = 0, hBase = 0;
    const pushCyl = (posArr, nrmArr, colArr, idxArr, baseIdx, rBot, rTop, h, ox, oz, tiltX, tiltZ, segs, rgbBot, rgbTop) => {
      for (let y = 0; y <= 1; y++) {
        const r = y === 0 ? rBot : rTop;
        const cy = y * h;
        const dx = y * tiltX * h;
        const dz = y * tiltZ * h;
        const rgb = y === 0 ? rgbBot : rgbTop;
        for (let k = 0; k < segs; k++) {
          const a = (k / segs) * Math.PI * 2;
          const ca = Math.cos(a), sa = Math.sin(a);
          posArr.push(ox + dx + ca * r, cy, oz + dz + sa * r);
          nrmArr.push(ca, 0.15, sa);
          if (colArr) colArr.push(rgb[0], rgb[1], rgb[2]);
        }
      }
      for (let k = 0; k < segs; k++) {
        const n = (k + 1) % segs;
        idxArr.push(baseIdx + k, baseIdx + segs + k, baseIdx + segs + n);
        idxArr.push(baseIdx + k, baseIdx + segs + n, baseIdx + n);
      }
      return baseIdx + segs * 2;
    };
    offsets.forEach(([ox, oz, t], idx) => {
      const h = 1.45 + (idx % 3) * 0.24;
      const tx = (idx % 2 === 0 ? 1 : -1) * (0.04 + t * 0.5);
      const tz = (idx < 2 ? 1 : -1) * 0.05;
      sBase = pushCyl(stemPositions, stemNormals, stemColors, stemIndices, sBase, 0.032, 0.014, h, ox, oz, tx, tz, 4, [0.16, 0.28, 0.10], [0.34, 0.49, 0.18]);
      // Arching slender leaf blade beside each stalk
      const ang = idx * 1.65 + 0.4;
      const bx = Math.cos(ang), bz = Math.sin(ang);
      const px = -bz * 0.045, pz = bx * 0.045;
      const lh = 1.05 + (idx % 2) * 0.28;
      stemPositions.push(ox + px, 0, oz + pz, ox - px, 0, oz - pz, ox + bx * 0.34, lh, oz + bz * 0.34);
      stemNormals.push(bx * 0.3, 0.9, bz * 0.3, bx * 0.3, 0.9, bz * 0.3, bx * 0.4, 0.85, bz * 0.4);
      stemColors.push(0.14, 0.28, 0.09, 0.14, 0.28, 0.09, 0.38, 0.54, 0.20);
      stemIndices.push(sBase, sBase + 1, sBase + 2);
      sBase += 3;
      // Velvety dark brown cattail seed spike on 3 of the 4 stalks
      if (idx < 3) {
        const hx = ox + tx * (h * 0.80), hz = oz + tz * (h * 0.80);
        const hy = h * 0.72;
        const hSeg = 5;
        for (let y = 0; y <= 1; y++) {
          const cy = hy + y * 0.28;
          for (let k = 0; k < hSeg; k++) {
            const a = (k / hSeg) * Math.PI * 2;
            const ca = Math.cos(a), sa = Math.sin(a);
            headPositions.push(hx + ca * 0.044, cy, hz + sa * 0.044);
            headNormals.push(ca, 0.2, sa);
          }
        }
        for (let k = 0; k < hSeg; k++) {
          const n = (k + 1) % hSeg;
          headIndices.push(hBase + k, hBase + hSeg + k, hBase + hSeg + n);
          headIndices.push(hBase + k, hBase + hSeg + n, hBase + n);
        }
        hBase += hSeg * 2;
      }
    });
    const stemGeo = new THREE.BufferGeometry();
    stemGeo.setAttribute('position', new THREE.Float32BufferAttribute(stemPositions, 3));
    stemGeo.setAttribute('normal', new THREE.Float32BufferAttribute(stemNormals, 3));
    stemGeo.setAttribute('color', new THREE.Float32BufferAttribute(stemColors, 3));
    stemGeo.setIndex(stemIndices);
    const headGeo = new THREE.BufferGeometry();
    headGeo.setAttribute('position', new THREE.Float32BufferAttribute(headPositions, 3));
    headGeo.setAttribute('normal', new THREE.Float32BufferAttribute(headNormals, 3));
    headGeo.setIndex(headIndices);
    parts.push(stemGeo, headGeo);
    return { stemGeo, headGeo };
  }

  function makeFernGeo() {
    const fronds = 7;
    const pos = [], nrm = [], col = [], idx = [];
    let vBase = 0;
    for (let f = 0; f < fronds; f++) {
      const a = (f / fronds) * Math.PI * 2 + (f % 2) * 0.14;
      const dx = Math.cos(a), dz = Math.sin(a);
      const sx = -dz, sz = dx;
      const len = f % 2 === 0 ? 1.15 : 0.88;
      const hPeak = f % 2 === 0 ? 0.54 : 0.42;
      const wMax = 0.22;
      const segs = 3;
      for (let s = 0; s < segs; s++) {
        const t = s / segs;
        const r = t * len;
        const y = Math.sin(t * Math.PI * 0.78) * hPeak;
        const w = wMax * Math.sin((t + 0.15) * Math.PI * 0.82);
        pos.push(dx * r + sx * w, y, dz * r + sz * w);
        pos.push(dx * r - sx * w, y, dz * r - sz * w);
        const cr = 0.11 + t * 0.22, cg = 0.26 + t * 0.30, cb = 0.08 + t * 0.10;
        col.push(cr, cg, cb, cr, cg, cb);
        nrm.push(dx * 0.18, 0.96, dz * 0.18, dx * 0.18, 0.96, dz * 0.18);
      }
      // Pointed arching tip
      pos.push(dx * len, hPeak * 0.32, dz * len);
      col.push(0.36, 0.58, 0.16);
      nrm.push(dx * 0.3, 0.9, dz * 0.3);
      for (let s = 0; s < segs - 1; s++) {
        const i0 = vBase + s * 2;
        idx.push(i0, i0 + 1, i0 + 3, i0, i0 + 3, i0 + 2);
      }
      const last = vBase + (segs - 1) * 2;
      idx.push(last, last + 1, last + 2);
      vBase += segs * 2 + 1;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    return geo;
  }

  function makeBroadleafGeo() {
    const leaves = 5;
    const pos = [], nrm = [], col = [], idx = [];
    let vBase = 0;
    for (let l = 0; l < leaves; l++) {
      const a = (l / leaves) * Math.PI * 2 + (l % 2) * 0.22;
      const dx = Math.cos(a), dz = Math.sin(a);
      const sx = -dz, sz = dx;
      const h = 0.55 + (l % 3) * 0.22;
      const rMid = 0.42 + (l % 2) * 0.12;
      const rTip = rMid + 0.56;
      const w = 0.34;
      // Stem base + broad cupped paddle leaf (5 verts)
      pos.push(0, 0, 0);
      pos.push(dx * rMid + sx * w, h, dz * rMid + sz * w);
      pos.push(dx * rMid - sx * w, h, dz * rMid - sz * w);
      pos.push(dx * (rMid + 0.15), h + 0.08, dz * (rMid + 0.15));
      pos.push(dx * rTip, h - 0.12, dz * rTip);
      col.push(0.10, 0.24, 0.08, 0.16, 0.38, 0.12, 0.16, 0.38, 0.12, 0.20, 0.44, 0.14, 0.26, 0.50, 0.16);
      nrm.push(dx * 0.2, 0.96, dz * 0.2, dx * 0.1, 0.98, dz * 0.1, dx * 0.1, 0.98, dz * 0.1, 0, 1, 0, dx * 0.3, 0.92, dz * 0.3);
      idx.push(vBase, vBase + 1, vBase + 3, vBase, vBase + 3, vBase + 2);
      idx.push(vBase + 1, vBase + 4, vBase + 3, vBase + 3, vBase + 4, vBase + 2);
      vBase += 5;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    return geo;
  }

  function makeWildflowerGeos() {
    const stalks = 6;
    const sPos = [], sNrm = [], sIdx = [];
    const bPos = [], bNrm = [], bIdx = [];
    let sb = 0, bb = 0;
    for (let i = 0; i < stalks; i++) {
      const a = (i / stalks) * Math.PI * 2 + 0.2;
      const rad = 0.08 + (i % 3) * 0.14;
      const ox = Math.cos(a) * rad, oz = Math.sin(a) * rad;
      const h = 0.34 + (i % 3) * 0.14;
      const px = -Math.sin(a) * 0.04, pz = Math.cos(a) * 0.04;
      // Slender green stem triangle
      sPos.push(ox + px, 0, oz + pz, ox - px, 0, oz - pz, ox * 1.15, h, oz * 1.15);
      sNrm.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
      sIdx.push(sb, sb + 1, sb + 2);
      sb += 3;
      // Cupped multi-petal blossom crown (4-sided pyramid cap)
      const cx = ox * 1.15, cz = oz * 1.15, br = 0.085;
      bPos.push(cx, h - 0.02, cz);
      bPos.push(cx + br, h + 0.04, cz);
      bPos.push(cx, h + 0.04, cz + br);
      bPos.push(cx - br, h + 0.04, cz);
      bPos.push(cx, h + 0.04, cz - br);
      bNrm.push(0, 1, 0, 0.4, 0.9, 0, 0, 0.9, 0.4, -0.4, 0.9, 0, 0, 0.9, -0.4);
      bIdx.push(bb, bb + 1, bb + 2, bb, bb + 2, bb + 3, bb, bb + 3, bb + 4, bb, bb + 4, bb + 1);
      bb += 5;
    }
    const stemGeo = new THREE.BufferGeometry();
    stemGeo.setAttribute('position', new THREE.Float32BufferAttribute(sPos, 3));
    stemGeo.setAttribute('normal', new THREE.Float32BufferAttribute(sNrm, 3));
    stemGeo.setIndex(sIdx);
    const bloomGeo = new THREE.BufferGeometry();
    bloomGeo.setAttribute('position', new THREE.Float32BufferAttribute(bPos, 3));
    bloomGeo.setAttribute('normal', new THREE.Float32BufferAttribute(bNrm, 3));
    bloomGeo.setIndex(bIdx);
    return { stemGeo, bloomGeo };
  }

  const chunkSize = 72;
  const propChunkMap = new Map();
  const getPropChunk = (x, z, y) => {
    const gx = Math.floor(x / chunkSize);
    const gz = Math.floor(z / chunkSize);
    const key = `${gx},${gz}`;
    let ch = propChunkMap.get(key);
    if (!ch) {
      ch = {
        cx: (gx + 0.5) * chunkSize,
        cz: (gz + 0.5) * chunkSize,
        minY: Infinity,
        maxY: -Infinity,
        layers: [],
        bollards: [],
        logs: [],
        cattails: [],
        ferns: [],
        broadleafs: [],
        flowers: [],
        grassTufts: [],
      };
      propChunkMap.set(key, ch);
    }
    if (y < ch.minY) ch.minY = y;
    if (y > ch.maxY) ch.maxY = y;
    return ch;
  };
  for (let i = 0; i < bollardItems.length; i++) getPropChunk(bollardItems[i].x, bollardItems[i].z, bollardItems[i].y).bollards.push(bollardItems[i]);
  for (let i = 0; i < logItems.length; i++) getPropChunk(logItems[i].x, logItems[i].z, logItems[i].y).logs.push(logItems[i]);
  for (let i = 0; i < cattailItems.length; i++) getPropChunk(cattailItems[i].x, cattailItems[i].z, cattailItems[i].y).cattails.push(cattailItems[i]);
  for (let i = 0; i < fernItems.length; i++) getPropChunk(fernItems[i].x, fernItems[i].z, fernItems[i].y).ferns.push(fernItems[i]);
  for (let i = 0; i < broadleafItems.length; i++) getPropChunk(broadleafItems[i].x, broadleafItems[i].z, broadleafItems[i].y).broadleafs.push(broadleafItems[i]);
  for (let i = 0; i < flowerItems.length; i++) getPropChunk(flowerItems[i].x, flowerItems[i].z, flowerItems[i].y).flowers.push(flowerItems[i]);
  for (let i = 0; i < grassTuftItems.length; i++) getPropChunk(grassTuftItems[i].x, grassTuftItems[i].z, grassTuftItems[i].y).grassTufts.push(grassTuftItems[i]);

  // Shared geometries & materials across all 72m spatial chunks
  let kGeo = null, kMat = null;
  if (bollardItems.length) {
    kGeo = new THREE.CylinderGeometry(0.14, 0.19, 0.92, 6);
    kGeo.translate(0, 0.46, 0);
    kMat = new THREE.MeshStandardMaterial({ map: makeBollardTexture(), roughness: 0.86, metalness: 0.02 });
  }
  let lGeo = null, lMat = null;
  if (logItems.length) {
    lGeo = new THREE.CylinderGeometry(0.16, 0.19, 2.35, 7);
    lGeo.rotateX(Math.PI / 2);
    lMat = new THREE.MeshStandardMaterial({
      color: 0x684b32, roughness: 0.92, metalness: 0.0,
      map: woodTex ? woodTex.map : null, normalMap: woodTex ? woodTex.normalMap : null,
      normalScale: new THREE.Vector2(0.75, 0.75),
    });
  }
  let catStemGeo = null, catHeadGeo = null, catStemMat = null, catHeadMat = null;
  if (cattailItems.length) {
    const geos = makeCattailGeos();
    catStemGeo = geos.stemGeo;
    catHeadGeo = geos.headGeo;
    const _fastCat = isMobile || isLowEnd;
    catStemMat = _fastCat
      ? applyStableLambertFoliageShader(
          new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide })
        )
      : applyFoliageTranslucencyShader(
          new THREE.MeshStandardMaterial({
            color: 0xffffff, vertexColors: true, roughness: 0.62, metalness: 0.0,
            envMapIntensity: 0.54, side: THREE.DoubleSide,
          }),
          { wrap: 0.46, translucency: 0.34, underFill: 0.28 }
        );
    catHeadMat = _fastCat
      ? new THREE.MeshLambertMaterial({ color: 0x483427 })
      : new THREE.MeshStandardMaterial({ color: 0x483427, roughness: 0.96, metalness: 0.0 });
  }
  let fGeo = null, fMat = null;
  if (fernItems.length) {
    fGeo = makeFernGeo();
    fMat = (isMobile || isLowEnd)
      ? applyStableLambertFoliageShader(
          new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide })
        )
      : applyFoliageTranslucencyShader(
          new THREE.MeshStandardMaterial({
            color: 0xffffff, vertexColors: true, roughness: 0.62, metalness: 0.0,
            envMapIntensity: 0.56, side: THREE.DoubleSide,
          }),
          { wrap: 0.48, translucency: 0.38, underFill: 0.32 }
        );
  }
  let blGeo = null, blMat = null;
  if (broadleafItems.length) {
    blGeo = makeBroadleafGeo();
    blMat = (isMobile || isLowEnd)
      ? applyStableLambertFoliageShader(
          new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide })
        )
      : applyFoliageTranslucencyShader(
          new THREE.MeshStandardMaterial({
            color: 0xffffff, vertexColors: true, roughness: 0.44, metalness: 0.04,
            envMapIntensity: 0.64, side: THREE.DoubleSide,
          }),
          { wrap: 0.44, translucency: 0.32, underFill: 0.28 }
        );
  }
  let flStemGeo = null, flBloomGeo = null, flStMat = null, flBlMat = null;
  const flowerPalette = [0x6e98f2, 0xf2c94c, 0xb084e6, 0xf5f2ea];
  if (flowerItems.length) {
    const geos = makeWildflowerGeos();
    flStemGeo = geos.stemGeo;
    flBloomGeo = geos.bloomGeo;
    flStMat = (isMobile || isLowEnd)
      ? applyStableLambertFoliageShader(
          new THREE.MeshLambertMaterial({ color: 0x4c7833, side: THREE.DoubleSide })
        )
      : applyFoliageTranslucencyShader(
          new THREE.MeshStandardMaterial({
            color: 0x456f2e, roughness: 0.68, metalness: 0.0, envMapIntensity: 0.48, side: THREE.DoubleSide,
          }),
          { wrap: 0.46, translucency: 0.34, underFill: 0.28 }
        );
    flBlMat = (isMobile || isLowEnd)
      ? applyStableLambertFoliageShader(
          new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide })
        )
      : applyFoliageTranslucencyShader(
          new THREE.MeshStandardMaterial({
            color: 0xffffff, roughness: 0.54, metalness: 0.0, envMapIntensity: 0.52, side: THREE.DoubleSide,
          }),
          { wrap: 0.50, translucency: 0.40, underFill: 0.30 }
        );
  }
  let gtGeo = null, gtMat = null;
  if (grassTuftItems.length) {
    const gPos = [], gNrm = [], gCol = [], gIdx = [];
    const blades = 7;
    let gv = 0;
    for (let b = 0; b < blades; b++) {
      const a = (b / blades) * Math.PI * 2 + (b % 2) * 0.24;
      const dx = Math.cos(a), dz = Math.sin(a);
      const sx = -dz, sz = dx;
      const ox = dx * 0.08, oz = dz * 0.08;
      const h = 0.42 + (b % 3) * 0.14;
      const spread = 0.22 + (b % 2) * 0.10;
      const wBase = 0.042, wMid = 0.024;
      gPos.push(ox + sx * wBase, 0, oz + sz * wBase, ox - sx * wBase, 0, oz - sz * wBase);
      gPos.push(ox + dx * spread * 0.48 + sx * wMid, h * 0.56, oz + dz * spread * 0.48 + sz * wMid);
      gPos.push(ox + dx * spread * 0.48 - sx * wMid, h * 0.56, oz + dz * spread * 0.48 - sz * wMid);
      gPos.push(ox + dx * spread, h, oz + dz * spread);
      gNrm.push(0, 1, 0, 0, 1, 0, dx * 0.2, 0.96, dz * 0.2, dx * 0.2, 0.96, dz * 0.2, dx * 0.3, 0.92, dz * 0.3);
      gCol.push(0.14, 0.24, 0.09, 0.14, 0.24, 0.09, 0.26, 0.42, 0.15, 0.26, 0.42, 0.15, 0.40, 0.56, 0.22);
      gIdx.push(gv, gv + 1, gv + 3, gv, gv + 3, gv + 2, gv + 2, gv + 3, gv + 4);
      gv += 5;
    }
    gtGeo = new THREE.BufferGeometry();
    gtGeo.setAttribute('position', new THREE.Float32BufferAttribute(gPos, 3));
    gtGeo.setAttribute('normal', new THREE.Float32BufferAttribute(gNrm, 3));
    gtGeo.setAttribute('color', new THREE.Float32BufferAttribute(gCol, 3));
    gtGeo.setIndex(gIdx);
    gtMat = (isMobile || isLowEnd)
      ? applyStableLambertFoliageShader(
          new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide })
        )
      : applyFoliageTranslucencyShader(
          new THREE.MeshStandardMaterial({
            color: 0xffffff, vertexColors: true, roughness: 0.64, metalness: 0.0,
            envMapIntensity: 0.52, side: THREE.DoubleSide,
          }),
          { wrap: 0.48, translucency: 0.38, underFill: 0.32 }
        );
  }

  const propChunks = [];
  propChunkMap.forEach((ch) => {
    if (ch.bollards.length && kGeo) {
      const kMesh = new THREE.InstancedMesh(kGeo, kMat, ch.bollards.length);
      kMesh.castShadow = kMesh.receiveShadow = false;
      kMesh.matrixAutoUpdate = kMesh.frustumCulled = false;
      for (let i = 0; i < ch.bollards.length; i++) {
        const it = ch.bollards[i];
        dummy.position.set(it.x, it.y, it.z);
        dummy.rotation.set(0, it.ry, 0);
        dummy.scale.setScalar(it.s);
        dummy.updateMatrix();
        kMesh.setMatrixAt(i, dummy.matrix);
      }
      kMesh.instanceMatrix.needsUpdate = true;
      group.add(kMesh);
      ch.layers.push({ mesh: kMesh, maxDist: isLowEnd ? 115 : (isMobile ? 135 : 260) });
    }
    if (ch.logs.length && lGeo) {
      const lMesh = new THREE.InstancedMesh(lGeo, lMat, ch.logs.length);
      lMesh.castShadow = lMesh.receiveShadow = false;
      lMesh.matrixAutoUpdate = lMesh.frustumCulled = false;
      for (let i = 0; i < ch.logs.length; i++) {
        const it = ch.logs[i];
        dummy.position.set(it.x, it.y, it.z);
        dummy.rotation.set(0, it.ry, 0);
        dummy.scale.setScalar(it.s);
        dummy.updateMatrix();
        lMesh.setMatrixAt(i, dummy.matrix);
      }
      lMesh.instanceMatrix.needsUpdate = true;
      group.add(lMesh);
      ch.layers.push({ mesh: lMesh, maxDist: isLowEnd ? 105 : (isMobile ? 125 : 240) });
    }
    if (ch.cattails.length && catStemGeo) {
      const stemMesh = new THREE.InstancedMesh(catStemGeo, catStemMat, ch.cattails.length);
      const headMesh = new THREE.InstancedMesh(catHeadGeo, catHeadMat, ch.cattails.length);
      stemMesh.castShadow = stemMesh.receiveShadow = false;
      headMesh.castShadow = headMesh.receiveShadow = false;
      stemMesh.matrixAutoUpdate = headMesh.matrixAutoUpdate = false;
      stemMesh.frustumCulled = headMesh.frustumCulled = false;
      for (let i = 0; i < ch.cattails.length; i++) {
        const it = ch.cattails[i];
        dummy.position.set(it.x, it.y, it.z);
        dummy.rotation.set(0, it.ry, 0);
        dummy.scale.set(it.sx, it.sy, it.sx);
        dummy.updateMatrix();
        stemMesh.setMatrixAt(i, dummy.matrix);
        headMesh.setMatrixAt(i, dummy.matrix);
        tint.setRGB(it.tone, it.tone, it.tone);
        stemMesh.setColorAt(i, tint);
      }
      stemMesh.instanceMatrix.needsUpdate = true;
      headMesh.instanceMatrix.needsUpdate = true;
      if (stemMesh.instanceColor) stemMesh.instanceColor.needsUpdate = true;
      group.add(stemMesh, headMesh);
      ch.layers.push({ mesh: stemMesh, maxDist: isLowEnd ? 90 : (isMobile ? 110 : 210) });
      ch.layers.push({ mesh: headMesh, maxDist: isLowEnd ? 90 : (isMobile ? 110 : 210) });
    }
    if (ch.ferns.length && fGeo) {
      const fMesh = new THREE.InstancedMesh(fGeo, fMat, ch.ferns.length);
      fMesh.castShadow = fMesh.receiveShadow = false;
      fMesh.matrixAutoUpdate = fMesh.frustumCulled = false;
      for (let i = 0; i < ch.ferns.length; i++) {
        const it = ch.ferns[i];
        dummy.position.set(it.x, it.y, it.z);
        dummy.rotation.set(0, it.ry, 0);
        dummy.scale.setScalar(it.s);
        dummy.updateMatrix();
        fMesh.setMatrixAt(i, dummy.matrix);
        tint.setRGB(it.tone * 0.94, it.tone * 1.02, it.tone * 0.88);
        fMesh.setColorAt(i, tint);
      }
      fMesh.instanceMatrix.needsUpdate = true;
      if (fMesh.instanceColor) fMesh.instanceColor.needsUpdate = true;
      group.add(fMesh);
      ch.layers.push({ mesh: fMesh, maxDist: isLowEnd ? 70 : (isMobile ? 86 : 175) });
    }
    if (ch.broadleafs.length && blGeo) {
      const blMesh = new THREE.InstancedMesh(blGeo, blMat, ch.broadleafs.length);
      blMesh.castShadow = blMesh.receiveShadow = false;
      blMesh.matrixAutoUpdate = blMesh.frustumCulled = false;
      for (let i = 0; i < ch.broadleafs.length; i++) {
        const it = ch.broadleafs[i];
        dummy.position.set(it.x, it.y, it.z);
        dummy.rotation.set(0, it.ry, 0);
        dummy.scale.setScalar(it.s);
        dummy.updateMatrix();
        blMesh.setMatrixAt(i, dummy.matrix);
        tint.setRGB(it.tone, it.tone * 1.04, it.tone * 0.94);
        blMesh.setColorAt(i, tint);
      }
      blMesh.instanceMatrix.needsUpdate = true;
      if (blMesh.instanceColor) blMesh.instanceColor.needsUpdate = true;
      group.add(blMesh);
      ch.layers.push({ mesh: blMesh, maxDist: isLowEnd ? 70 : (isMobile ? 86 : 175) });
    }
    if (ch.flowers.length && flStemGeo) {
      const stMesh = new THREE.InstancedMesh(flStemGeo, flStMat, ch.flowers.length);
      const blMesh = new THREE.InstancedMesh(flBloomGeo, flBlMat, ch.flowers.length);
      stMesh.castShadow = stMesh.receiveShadow = false;
      blMesh.castShadow = blMesh.receiveShadow = false;
      stMesh.matrixAutoUpdate = blMesh.matrixAutoUpdate = false;
      stMesh.frustumCulled = blMesh.frustumCulled = false;
      for (let i = 0; i < ch.flowers.length; i++) {
        const it = ch.flowers[i];
        dummy.position.set(it.x, it.y, it.z);
        dummy.rotation.set(0, it.ry, 0);
        dummy.scale.setScalar(it.s);
        dummy.updateMatrix();
        stMesh.setMatrixAt(i, dummy.matrix);
        blMesh.setMatrixAt(i, dummy.matrix);
        tint.setHex(flowerPalette[it.pal % flowerPalette.length]);
        blMesh.setColorAt(i, tint);
      }
      stMesh.instanceMatrix.needsUpdate = true;
      blMesh.instanceMatrix.needsUpdate = true;
      if (blMesh.instanceColor) blMesh.instanceColor.needsUpdate = true;
      group.add(stMesh, blMesh);
      ch.layers.push({ mesh: stMesh, maxDist: isLowEnd ? 58 : (isMobile ? 68 : 145) });
      ch.layers.push({ mesh: blMesh, maxDist: isLowEnd ? 58 : (isMobile ? 68 : 145) });
    }
    if (ch.grassTufts.length && gtGeo) {
      const gtMesh = new THREE.InstancedMesh(gtGeo, gtMat, ch.grassTufts.length);
      gtMesh.castShadow = gtMesh.receiveShadow = false;
      gtMesh.matrixAutoUpdate = gtMesh.frustumCulled = false;
      for (let i = 0; i < ch.grassTufts.length; i++) {
        const it = ch.grassTufts[i];
        dummy.position.set(it.x, it.y, it.z);
        dummy.rotation.set(0, it.ry, 0);
        dummy.scale.set(it.sx, it.sy, it.sx);
        dummy.updateMatrix();
        gtMesh.setMatrixAt(i, dummy.matrix);
        tint.setRGB(it.tone * 0.96, it.tone * 1.04, it.tone * 0.86);
        gtMesh.setColorAt(i, tint);
      }
      gtMesh.instanceMatrix.needsUpdate = true;
      if (gtMesh.instanceColor) gtMesh.instanceColor.needsUpdate = true;
      group.add(gtMesh);
      ch.layers.push({ mesh: gtMesh, maxDist: isLowEnd ? 48 : (isMobile ? 56 : 120) });
    }
    if (ch.layers.length) {
      const minY = ch.minY === Infinity ? 0 : ch.minY;
      const maxY = ch.maxY === -Infinity ? 8 : ch.maxY + 2.5;
      const cy = (minY + maxY) * 0.5;
      const rad = Math.hypot(chunkSize * 0.74, (maxY - minY) * 0.5) + 6;
      propChunks.push({
        cx: ch.cx,
        cz: ch.cz,
        sphere: new THREE.Sphere(new THREE.Vector3(ch.cx, cy, ch.cz), rad),
        layers: ch.layers,
      });
    }
  });

  // Fixed equal-count stone collection (roadside + riverbank, ~92% low ground clearance, ~8% above, zero collision)
  const combinedStoneItems = [];
  for (let i = 0; i < pebbleItems.length; i++) {
    const it = pebbleItems[i];
    combinedStoneItems.push({ x: it.x, z: it.z, tone: Math.max(0.76, it.tone), isTall: false });
  }
  for (let i = 0; i < riverCobbleItems.length; i++) {
    const it = riverCobbleItems[i];
    combinedStoneItems.push({ x: it.x, z: it.z, tone: Math.max(0.70, it.tone * 1.15), isTall: false });
  }
  for (let i = 0; i < slateSlabItems.length; i++) {
    const it = slateSlabItems[i];
    combinedStoneItems.push({ x: it.x, z: it.z, tone: Math.max(0.72, it.tone * 1.1), isTall: false });
  }
  for (let i = 0; i < boulderItems.length; i++) {
    const it = boulderItems[i];
    combinedStoneItems.push({ x: it.x, z: it.z, tone: it.tone, isTall: (i % 4 === 0) });
  }
  const fixedStoneRes = mountEqualCountFixedStones(group, {
    stoneModels,
    items: combinedStoneItems,
    hAt,
    seed: seed + 311,
    vehicleClearance: 0.44,
    lowMinH: 0.11,
    lowMaxH: 0.30,
    tallMinH: 0.56,
    tallMaxH: 1.05,
    embedRatio: 0.24,
    maxFootprint: 2.2,
    castShadow: false,
    receiveShadow: true,
    tintSpread: 0.12,
    solid,
  });

  function update(cam, frustum, distScale = 1.0) {
    const camX = cam.position.x;
    const camZ = cam.position.z;
    const scale = Math.max(0.75, distScale);
    for (let i = 0; i < propChunks.length; i++) {
      const ch = propChunks[i];
      if (frustum && !frustum.intersectsSphere(ch.sphere)) {
        for (let l = 0; l < ch.layers.length; l++) ch.layers[l].mesh.visible = false;
        continue;
      }
      const d = Math.hypot(ch.cx - camX, ch.cz - camZ);
      for (let l = 0; l < ch.layers.length; l++) {
        const layer = ch.layers[l];
        layer.mesh.visible = d <= layer.maxDist * scale;
      }
    }
    if (fixedStoneRes && fixedStoneRes.update) {
      fixedStoneRes.update(cam, frustum, 220 * scale);
    }
  }

  group.updateMatrixWorld(true);
  parent.add(group);
  return {
    group,
    update,
    counts: {
      stones: fixedStoneRes.total,
      stonesPerModel: fixedStoneRes.countsPerModel,
      bollards: bollardItems.length,
      logs: logItems.length,
      cattails: cattailItems.length,
      ferns: fernItems.length,
      broadleaf: broadleafItems.length,
      flowers: flowerItems.length,
    },
  };
}
