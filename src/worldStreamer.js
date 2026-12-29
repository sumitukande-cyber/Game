/**
 * Intelligent Short-Distance World Streaming, Predictive Look-Ahead Preloading,
 * Progressive 3-Tier Hysteresis LOD & Elevation/Weather Atmospheric Fog Planner.
 *
 * Pure deterministic math (zero DOM or Three.js dependencies) so unit tests run directly
 * in Node.js and low-end Android devices get smooth, zero-stutter chunk pacing.
 */

export const LOD_NEAR = 0;   // Full-detail multi-card geometry, shadows & dense ground cover
export const LOD_MID = 1;    // Ultra-low-poly crossed silhouette LOD1 cards, no shadows
export const LOD_HIDDEN = 2; // Culled / unloaded outside fog horizon or behind view

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Predict an upcoming world focus point ahead along the vehicle's velocity or heading cone.
 * Ensures upcoming road chunks begin streaming in before the player reaches them.
 */
export function computePredictiveFocus(x, z, vx = 0, vz = 0, heading = 0, lookAheadSec = 1.65, maxLookAhead = 46) {
  const speed = Math.hypot(vx, vz);
  let dx = Math.sin(heading);
  let dz = -Math.cos(heading);
  if (speed > 1.5) {
    dx = vx / speed;
    dz = vz / speed;
  }
  const dist = Math.min(maxLookAhead, Math.max(8, speed * lookAheadSec));
  return {
    x: x + dx * dist,
    z: z + dz * dist,
    dist,
  };
}

/**
 * Group world item descriptors ({ x, z, h, ... }) into spatial grid chunks.
 */
export function groupItemsIntoChunks(items, gridSize = 84) {
  const map = new Map();
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const gx = Math.floor(it.x / gridSize);
    const gz = Math.floor(it.z / gridSize);
    const key = `${gx},${gz}`;
    let bucket = map.get(key);
    if (!bucket) {
      bucket = {
        key,
        gx,
        gz,
        cx: (gx + 0.5) * gridSize,
        cz: (gz + 0.5) * gridSize,
        minY: Infinity,
        maxY: -Infinity,
        items: [],
      };
      map.set(key, bucket);
    }
    if (it.h < bucket.minY) bucket.minY = it.h;
    if (it.h > bucket.maxY) bucket.maxY = it.h;
    bucket.items.push(it);
  }
  return Array.from(map.values());
}

/**
 * Classify a single chunk into LOD_NEAR (0), LOD_MID (1), or LOD_HIDDEN (2)
 * using both camera distance and predictive look-ahead distance, with hysteresis
 * margins to prevent visible popping/flicker right on LOD boundaries.
 */
export function classifyChunkLod({
  cx,
  cz,
  camX,
  camZ,
  focusX,
  focusZ,
  nearDist = 96,
  midDist = 172,
  prevLod = LOD_HIDDEN,
  hysteresis = 10,
  distScale = 1.0,
  inFrustum = true,
}) {
  const dCam = Math.hypot(cx - camX, cz - camZ);
  const dFocus = Math.hypot(cx - focusX, cz - focusZ);
  const effectiveDist = Math.min(dCam, dFocus);

  const nearLimit = Math.max(40, nearDist * distScale);
  const midLimit = Math.max(nearLimit + 28, midDist * distScale);

  // Immediately hide far chunks outside view frustum unless they sit close enough to cast shadows
  if (!inFrustum && dCam > nearLimit * 0.65) {
    return LOD_HIDDEN;
  }

  // Apply hysteresis cushion based on previous LOD to prevent boundary thrashing
  const nearEnter = prevLod === LOD_NEAR ? nearLimit + hysteresis : nearLimit;
  const midEnter = prevLod <= LOD_MID ? midLimit + hysteresis : midLimit;

  if (effectiveDist <= nearEnter) return LOD_NEAR;
  if (effectiveDist <= midEnter) return LOD_MID;
  return LOD_HIDDEN;
}

/**
 * Execute budgeted chunk state transitions per frame, prioritizing closest & predictive
 * road-ahead chunks first so mobile GPUs never suffer streaming frame spikes.
 *
 * Returns number of transitions performed.
 */
export function stepStreamingBudget(chunks, targetStates, maxTransitions = 6) {
  const pending = [];
  for (let i = 0; i < chunks.length; i++) {
    const ch = chunks[i];
    const t = targetStates[i];
    if (ch.lod !== t.lod) {
      pending.push({ ch, nextLod: t.lod, priority: t.dist });
    }
  }
  if (pending.length === 0) return 0;

  pending.sort((a, b) => a.priority - b.priority);
  const limit = Math.max(1, Math.min(pending.length, maxTransitions));
  for (let i = 0; i < limit; i++) {
    pending[i].ch.lod = pending[i].nextLod;
  }
  return limit;
}

/**
 * Compute smooth elevation- & river-proximity-aware atmospheric fog parameters.
 * Blends valley/river mist, mid-altitude pine haze, and high-altitude alpine fog seamlessly.
 */
export function computeAtmosphericFog({
  baseR = 0.816,
  baseG = 0.847,
  baseB = 0.871,
  baseNear = 42,
  baseFar = 165,
  altitude = 5,
  riverDist = 999,
  fogScale = 1.0,
  distScale = 1.0,
}) {
  const valleyMist = clamp(1 - riverDist / 52, 0, 1);
  const highAlpine = clamp((altitude - 14) / 26, 0, 1);
  const forestZone = clamp(1 - Math.abs(altitude - 9) / 8, 0, 1) * 0.35;

  // River valleys carry slightly denser cool mist; alpine summits turn crisper pale-blue haze
  const r = clamp(lerp(lerp(baseR, 0.785, valleyMist * 0.55), 0.855, highAlpine * 0.55) - forestZone * 0.02, 0, 1);
  const g = clamp(lerp(lerp(baseG, 0.830, valleyMist * 0.55), 0.885, highAlpine * 0.55) - forestZone * 0.005, 0, 1);
  const b = clamp(lerp(lerp(baseB, 0.865, valleyMist * 0.45), 0.920, highAlpine * 0.55) - forestZone * 0.015, 0, 1);

  const densityTight = 1 - valleyMist * 0.14 - highAlpine * 0.10;
  const near = Math.max(20, baseNear * fogScale * densityTight * Math.max(0.75, distScale));
  const far = Math.max(near + 62, baseFar * fogScale * densityTight * Math.max(0.76, distScale));
  const mistOpacity = clamp(0.22 + valleyMist * 0.18 + forestZone * 0.12 + highAlpine * 0.08, 0.16, 0.48);

  return { r, g, b, near, far, mistOpacity };
}
