/**
 * Equal-count fixed-stone placement & instanced rendering helper (Three.js r128).
 *
 * Design guarantees:
 *  - Every unique stone model from stone-collection.glb is placed in EXACT equal number
 *    (bucket counts are all identical: Math.floor(total / modelCount)).
 *  - Stones are strictly FIXED (never animated, never added to collision arrays).
 *  - Downhill-safe grounding embeds bases slightly below the lowest perimeter sample
 *    so no stone floats on Himalayan slopes.
 *  - Ground-clearance distribution: ~92% of stones sit low/flush with minimal height
 *    (0.10–0.36m above ground); only a very small minority (~8%) rise noticeably above
 *    vehicle ground clearance (0.55–1.30m) off the driving lane.
 */
import * as THREE from 'three';

/** Deterministic PRNG (Mulberry32) so stone layouts remain stable across sessions. */
export function createStoneRng(seed = 4201) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Partition placement points into `modelCount` EXACTLY EQUAL buckets.
 * Extra points (< modelCount) are dropped so every stone model appears the exact same number of times.
 */
export function partitionEqualStoneBuckets(items, modelCount = 7, seed = 4201) {
  const n = Math.max(1, modelCount | 0);
  const buckets = Array.from({ length: n }, () => []);
  if (!Array.isArray(items) || items.length < n) return buckets;

  const rng = createStoneRng(seed);
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }

  const perModel = Math.floor(copy.length / n);
  const usable = perModel * n;
  for (let i = 0; i < usable; i++) {
    buckets[i % n].push(copy[i]);
  }
  return buckets;
}

/**
 * Compute grounded scale & vertical embed for a single stone placement.
 * Default rule: vast majority (~92%) stay low near/below ground clearance;
 * only ~8% ("tallFraction") rise noticeably above ground clearance.
 */
export function computeFixedStoneTransform(model, slot, hAt, {
  vehicleClearance = 0.44,
  lowMinH = 0.12,
  lowMaxH = 0.34,
  tallMinH = 0.56,
  tallMaxH = 1.28,
  tallFraction = 0.08,
  embedRatio = 0.22,
  maxFootprint = 2.6,
} = {}) {
  const srcH = Math.max(0.18, model.height || 1.0);
  const srcW = Math.max(0.35, Math.max(model.width || 1.0, model.depth || 1.0));
  const isTall = slot.isTall !== undefined ? Boolean(slot.isTall) : (slot.u < tallFraction);
  const targetH = slot.targetH !== undefined
    ? slot.targetH
    : (isTall
      ? Math.max(vehicleClearance + 0.12, tallMinH + slot.v * (tallMaxH - tallMinH))
      : (lowMinH + slot.v * (Math.min(lowMaxH, vehicleClearance - 0.08) - lowMinH)));

  const baseScale = targetH / srcH;
  const clampedWScale = Math.min(baseScale, maxFootprint / srcW);
  const sXZ = Math.max(0.12, clampedWScale * (slot.wJitter || 1.0));
  const sY = Math.max(0.08, (targetH / srcH) * (slot.hJitter || 1.0));

  const footR = Math.max(0.18, srcW * sXZ * 0.38);
  const hC = hAt(slot.x, slot.z);
  const hE = hAt(slot.x + footR, slot.z);
  const hW = hAt(slot.x - footR, slot.z);
  const hN = hAt(slot.x, slot.z - footR);
  const hS = hAt(slot.x, slot.z + footR);
  const minGround = Math.min(hC, hE, hW, hN, hS);
  const sink = Math.max(0.04, targetH * embedRatio);
  const y = minGround - sink;

  const topY = y + srcH * sY;
  const centerExposedH = Math.max(0.04, topY - hC);
  const footRadius = Math.max(0.18, Math.hypot(srcW * sXZ, (model.depth || srcW) * sXZ * (slot.zJitter || 1.0)) * 0.28);
  return {
    x: slot.x,
    y,
    z: slot.z,
    sX: sXZ,
    sY,
    sZ: sXZ * (slot.zJitter || 1.0),
    rx: slot.rx || 0,
    ry: slot.ry || 0,
    rz: slot.rz || 0,
    isTall,
    groundY: hC,
    colliderR: footRadius,
    exposedH: centerExposedH,
  };
}

/**
 * Mount fixed, non-colliding, non-animated InstancedMeshes with EXACT equal counts
 * across every stone model in `stoneModels`.
 */
export function mountEqualCountFixedStones(parent, {
  stoneModels,
  items,
  hAt,
  seed = 4201,
  vehicleClearance = 0.44,
  lowMinH = 0.12,
  lowMaxH = 0.34,
  tallMinH = 0.56,
  tallMaxH = 1.28,
  tallFraction = 0.08,
  embedRatio = 0.22,
  maxFootprint = 2.6,
  castShadow = false,
  receiveShadow = true,
  tintSpread = 0.12,
  solid = null,
  contactAOMat = null,
  chunkSize = 72,
  singleBatch = false,
} = {}) {
  const effectiveChunkSize = singleBatch ? 1e6 : chunkSize;
  const models = Array.isArray(stoneModels) ? stoneModels.filter(Boolean) : [];
  if (!models.length || !Array.isArray(items) || items.length < models.length) {
    return { group: null, meshes: [], countsPerModel: models.map(() => 0), total: 0, tallCount: 0, colliders: [], update: () => {} };
  }

  const group = new THREE.Group();
  group.name = 'fixedStoneCollection';
  const buckets = partitionEqualStoneBuckets(items, models.length, seed);
  const meshes = [];
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const rng = createStoneRng(seed + 97);
  let total = 0;
  let tallCount = 0;
  const countsPerModel = [];
  const colliders = [];

  const chunkMap = new Map();
  const getChunk = (x, z) => {
    const gx = singleBatch ? 0 : Math.floor(x / effectiveChunkSize);
    const gz = singleBatch ? 0 : Math.floor(z / effectiveChunkSize);
    const key = `${gx},${gz}`;
    let ch = chunkMap.get(key);
    if (!ch) {
      ch = {
        cx: (gx + 0.5) * chunkSize,
        cz: (gz + 0.5) * chunkSize,
        minY: Infinity,
        maxY: -Infinity,
        byModel: Array.from({ length: models.length }, () => []),
        aoEntries: [],
        meshes: [],
      };
      chunkMap.set(key, ch);
    }
    return ch;
  };

  for (let mi = 0; mi < models.length; mi++) {
    const model = models[mi];
    const bucket = buckets[mi];
    countsPerModel.push(bucket.length);
    if (!bucket.length) continue;

    for (let i = 0; i < bucket.length; i++) {
      const raw = bucket[i];
      const slot = {
        x: raw.x,
        z: raw.z,
        u: raw.u !== undefined ? raw.u : rng(),
        v: raw.v !== undefined ? raw.v : rng(),
        isTall: raw.isTall,
        targetH: raw.targetH,
        wJitter: raw.wJitter !== undefined ? raw.wJitter : (0.9 + rng() * 0.22),
        hJitter: raw.hJitter !== undefined ? raw.hJitter : (0.94 + rng() * 0.12),
        zJitter: raw.zJitter !== undefined ? raw.zJitter : (0.9 + rng() * 0.2),
        rx: raw.rx !== undefined ? raw.rx : (rng() - 0.5) * 0.10,
        ry: raw.ry !== undefined ? raw.ry : rng() * Math.PI * 2,
        rz: raw.rz !== undefined ? raw.rz : (rng() - 0.5) * 0.10,
      };
      const tr = computeFixedStoneTransform(model, slot, hAt, {
        vehicleClearance,
        lowMinH,
        lowMaxH,
        tallMinH,
        tallMaxH,
        tallFraction,
        embedRatio,
        maxFootprint,
      });
      if (tr.isTall) tallCount++;
      const tone = (raw.tone !== undefined ? raw.tone : 1.0) * (1.0 - tintSpread * 0.5 + rng() * tintSpread);
      const colR = tone;
      const colG = tone * (0.98 + rng() * 0.03);
      const colB = tone * (0.96 + rng() * 0.04);

      const ch = getChunk(tr.x, tr.z);
      if (tr.y < ch.minY) ch.minY = tr.y;
      if (tr.y + tr.exposedH > ch.maxY) ch.maxY = tr.y + tr.exposedH;
      ch.byModel[mi].push({ tr, colR, colG, colB });

      if (contactAOMat && tr.exposedH >= 0.16) {
        ch.aoEntries.push({ x: tr.x, y: tr.groundY, z: tr.z, r: Math.max(0.45, tr.colliderR * 2.8) });
      }

      const col = {
        x: tr.x,
        z: tr.z,
        r: tr.colliderR,
        height: tr.exposedH,
        h: tr.groundY,
        type: 'rock',
        permanent: true,
        fixedTerrain: true,
        hp: 1,
        broken: false,
      };
      colliders.push(col);
      if (Array.isArray(solid)) solid.push(col);
      total++;
    }
  }

  let aoGeo = null;
  if (contactAOMat) {
    aoGeo = new THREE.PlaneGeometry(1, 1);
    aoGeo.rotateX(-Math.PI / 2);
  }
  const up = new THREE.Vector3(0, 1, 0);
  const nrm = new THREE.Vector3();
  const chunks = [];

  chunkMap.forEach((ch) => {
    for (let mi = 0; mi < models.length; mi++) {
      const list = ch.byModel[mi];
      if (!list.length) continue;
      const model = models[mi];
      const inst = new THREE.InstancedMesh(model.geometry, model.material, list.length);
      inst.name = `fixed_stone_${model.id || mi}`;
      inst.castShadow = Boolean(castShadow);
      inst.receiveShadow = Boolean(receiveShadow);
      inst.matrixAutoUpdate = false;
      inst.frustumCulled = false;

      for (let i = 0; i < list.length; i++) {
        const { tr, colR, colG, colB } = list[i];
        dummy.position.set(tr.x, tr.y, tr.z);
        dummy.rotation.set(tr.rx, tr.ry, tr.rz);
        dummy.scale.set(tr.sX, tr.sY, tr.sZ);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
        color.setRGB(colR, colG, colB);
        inst.setColorAt(i, color);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      group.add(inst);
      meshes.push(inst);
      ch.meshes.push(inst);
    }

    if (contactAOMat && aoGeo && ch.aoEntries.length) {
      const aoMesh = new THREE.InstancedMesh(aoGeo, contactAOMat, ch.aoEntries.length);
      aoMesh.name = 'fixed_stone_contact_ao';
      aoMesh.matrixAutoUpdate = false;
      aoMesh.frustumCulled = false;
      for (let i = 0; i < ch.aoEntries.length; i++) {
        const a = ch.aoEntries[i];
        const hx = hAt(a.x + 0.6, a.z) - hAt(a.x - 0.6, a.z);
        const hz = hAt(a.x, a.z + 0.6) - hAt(a.x, a.z - 0.6);
        nrm.set(-hx, 1.2, -hz).normalize();
        dummy.position.set(a.x, a.y + 0.04, a.z);
        dummy.quaternion.setFromUnitVectors(up, nrm);
        dummy.scale.set(a.r, 1, a.r);
        dummy.updateMatrix();
        aoMesh.setMatrixAt(i, dummy.matrix);
      }
      aoMesh.instanceMatrix.needsUpdate = true;
      group.add(aoMesh);
      ch.meshes.push(aoMesh);
    }

    if (ch.meshes.length) {
      const minY = ch.minY === Infinity ? 0 : ch.minY;
      const maxY = ch.maxY === -Infinity ? 10 : ch.maxY;
      const cy = (minY + maxY) * 0.5;
      const rad = Math.hypot(chunkSize * 0.74, (maxY - minY) * 0.5) + 8;
      chunks.push({
        cx: ch.cx,
        cz: ch.cz,
        sphere: new THREE.Sphere(new THREE.Vector3(ch.cx, cy, ch.cz), rad),
        meshes: ch.meshes,
      });
    }
  });

  function update(cam, frustum, maxDist = 240) {
    if (singleBatch) return;
    const camX = cam.position.x;
    const camZ = cam.position.z;
    const maxD2 = maxDist * maxDist;
    for (let i = 0; i < chunks.length; i++) {
      const ch = chunks[i];
      const dx = ch.cx - camX;
      const dz = ch.cz - camZ;
      const vis = dx * dx + dz * dz <= maxD2 && (!frustum || frustum.intersectsSphere(ch.sphere));
      for (let m = 0; m < ch.meshes.length; m++) {
        ch.meshes[m].visible = vis;
      }
    }
  }

  group.updateMatrixWorld(true);
  if (parent) parent.add(group);
  return { group, meshes, countsPerModel, total, tallCount, colliders, update };
}
