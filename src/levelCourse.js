/**
 * Pure deterministic map aesthetics, sculpted road elevation & per-level course
 * choreography module (zero Three.js dependencies — unit-tested with node:test).
 */

export function createRng(seed = 2026) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function smooth(t) {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
}

/**
 * Authored rally road elevation sculpting (tabletop launch crests, rhythmic whoops,
 * and suspension-testing rises) so roads feel deliberately designed rather than random noise.
 */
const VALLEY_SCULPT_FEATURES = [
  // East Corniche launch crest (R0 near [172, -30])
  { x: 170, z: -28, r: 22, amp: 1.55, mode: 'crest' },
  // Meadow Straight tabletop jump (R1 near [12, -56])
  { x: 14, z: -58, r: 19, amp: 1.40, mode: 'crest' },
  // Mustang Terrace rhythm whoops (R2 near [144, 152])
  { x: 144, z: 152, r: 26, amp: 0.72, mode: 'whoops', freq: 0.34 },
  // North Rock Garden double rise (R3 near [182, -154])
  { x: 182, z: -154, r: 22, amp: 1.45, mode: 'crest' },
  // West Canyon rim ramp (R5 near [-228, -62])
  { x: -228, z: -62, r: 21, amp: 1.65, mode: 'crest' },
];

const FOREST_SCULPT_FEATURES = [
  // Redwood Avenue jump crest (F0 near [14, 34])
  { x: 14, z: 34, r: 18, amp: 1.25, mode: 'crest' },
  // West Fern Hollow rhythm whoops (F1 near [-116, 62])
  { x: -116, z: 62, r: 22, amp: 0.65, mode: 'whoops', freq: 0.36 },
  // East Rapids approach jump crest (F2 near [135, 58])
  { x: 135, z: 58, r: 19, amp: 1.35, mode: 'crest' },
  // Outer North Ridge launch mound (F3 near [80, -156])
  { x: 80, z: -156, r: 21, amp: 1.45, mode: 'crest' },
  // Outer West Swamp whoop sequence (F3 near [-195, -34])
  { x: -195, z: -34, r: 24, amp: 0.68, mode: 'whoops', freq: 0.32 },
];

export function roadSculptDelta(x, z, mapId = 'valley') {
  const feats = mapId === 'forest' ? FOREST_SCULPT_FEATURES : VALLEY_SCULPT_FEATURES;
  let delta = 0;
  for (let i = 0; i < feats.length; i++) {
    const f = feats[i];
    const d = Math.hypot(x - f.x, z - f.z);
    if (d >= f.r) continue;
    const w = smooth(1 - d / f.r);
    if (f.mode === 'crest') {
      delta += w * w * f.amp;
    } else if (f.mode === 'whoops') {
      delta += w * Math.sin((x + z) * (f.freq || 0.32)) * f.amp;
    }
  }
  return delta;
}

/**
 * Generates deterministic, aesthetically choreographed placement coordinates
 * arranged into scenic biome groves, roadside avenues, and natural cluster zones
 * rather than unorganized pure random scatter.
 */
export function computeCuratedPlacements({
  count,
  seed = 1001,
  bounds = [-320, 320, -320, 320],
  clusters = null,
  clusterShare = 0.65,
  clusterRadius = 38,
  jitter = 7.5,
  aspectSpread = 0.20,
  lo = 0.85,
  hi = 1.65,
}) {
  const rng = createRng(seed);
  const out = [];
  const [minX, maxX, minZ, maxZ] = bounds;
  const hasClusters = Array.isArray(clusters) && clusters.length > 0;
  const clusterCount = hasClusters ? Math.round(count * clusterShare) : 0;

  for (let i = 0; i < count; i++) {
    let x, z;
    if (i < clusterCount) {
      const c = clusters[i % clusters.length];
      const ang = rng() * Math.PI * 2;
      const rad = (0.18 + Math.sqrt(rng()) * 0.82) * (c.r || clusterRadius);
      x = clamp(c.x + Math.cos(ang) * rad + (rng() - 0.5) * jitter, minX, maxX);
      z = clamp(c.z + Math.sin(ang) * rad + (rng() - 0.5) * jitter, minZ, maxZ);
    } else {
      // Halton-like quasi-uniform distribution for balanced non-clumped fill
      const gx = ((i * 0.61803398875) % 1);
      const gz = ((i * 0.38196601125 + rng() * 0.14) % 1);
      x = minX + gx * (maxX - minX);
      z = minZ + gz * (maxZ - minZ);
    }
    const s = lo + rng() * (hi - lo);
    const sW = aspectSpread ? s * (1 - aspectSpread + rng() * aspectSpread * 1.85) : s;
    const sH = aspectSpread ? s * (1 - aspectSpread * 0.65 + rng() * aspectSpread * 1.80) : s;
    const rotY = rng() * Math.PI * 2;
    const tintRoll = rng();
    out.push({ x, z, s, sW, sH, rotY, tintRoll });
  }
  return out;
}

/**
 * Computes which route indices are closest to a given level's checkpoints
 * so chevrons and stage hazards are concentrated along the active stage!
 */
function pickStageRouteIndices(level, curves) {
  const counts = new Array(curves.length).fill(0);
  const pts = [level.spawn, ...(level.checkpoints || [])];
  for (const pt of pts) {
    if (!pt) continue;
    let bestIdx = 0;
    let bestD2 = Infinity;
    for (let ci = 0; ci < curves.length; ci++) {
      const c = curves[ci];
      for (let i = 0; i < c.length; i += 4) {
        const dx = c[i].x - pt.x;
        const dz = c[i].z - pt.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestIdx = ci;
        }
      }
    }
    counts[bestIdx]++;
  }
  const active = [];
  for (let i = 0; i < counts.length; i++) {
    if (counts[i] > 0) active.push(i);
  }
  return active.length ? active : [0];
}

function isPointClearOfTargets(x, z, level, minSpawnDist = 17, minCpDist = 14) {
  if (level.spawn) {
    const ds = Math.hypot(x - level.spawn.x, z - level.spawn.z);
    if (ds < minSpawnDist) return false;
  }
  const cps = level.checkpoints || [];
  for (let i = 0; i < cps.length; i++) {
    const dc = Math.hypot(x - cps[i].x, z - cps[i].z);
    if (dc < minCpDist) return false;
  }
  return true;
}

/**
 * Builds the deterministic per-level rally course specification:
 *  - `chevrons`: directional high-contrast turn warning arrows placed on outside corners
 *  - `hazards`: stage-specific chicane obstacles (crates, barrels, timber logs, rockfall boulders)
 *    scaled in density & placement tightness by `level.hazardLevel` (1..10 per map).
 */
export function buildLevelCourseSpec(level, curves, hAt, waterLevel = -1.3, opts = {}) {
  const hazardLevel = clamp(level.hazardLevel || 1, 1, 10);
  const roadHalfW = opts.roadHalfW ?? (level.map === 'forest' ? 2.85 : 3.2);
  const activeRouteIndices = pickStageRouteIndices(level, curves);
  const rng = createRng(1337 + level.id * 97);

  const chevrons = [];
  const hazards = [];

  // Target total dynamic obstacles scales cleanly across each map's 10 levels:
  // Level 1 / 11 (hazardLevel 1) => 2 gentle shoulder markers/crates
  // Level 10 / 20 (hazardLevel 10) => up to 24 chicane boulders/logs/barricades
  const maxChevrons = 10 + hazardLevel * 2;
  const maxHazards = Math.min(26, 2 + hazardLevel * 2 + (hazardLevel >= 7 ? 2 : 0));

  const kindPalette =
    level.map === 'forest'
      ? (hazardLevel <= 3 ? ['barrel', 'log'] : hazardLevel <= 6 ? ['log', 'boulder', 'crate'] : ['boulder', 'log', 'barrel'])
      : (hazardLevel <= 3 ? ['crate', 'barrel'] : hazardLevel <= 6 ? ['crate', 'barrel', 'boulder'] : ['boulder', 'crate', 'log', 'barrel']);

  // Walk active curves and identify genuine bends for chevrons + straight/bend sectors for hazards
  const candidates = [];
  for (const rIdx of activeRouteIndices) {
    const c = curves[rIdx];
    if (!c || c.length < 24) continue;
    for (let i = 10; i < c.length - 10; i += 8) {
      const p = c[i];
      const a = c[i - 5];
      const b = c[i + 5];
      const tx = b.x - a.x;
      const tz = b.z - a.z;
      const tl = Math.hypot(tx, tz) || 1;
      const ux = tx / tl;
      const uz = tz / tl;
      const nx = -uz;
      const nz = ux;
      const dx1 = p.x - a.x;
      const dz1 = p.z - a.z;
      const dx2 = b.x - p.x;
      const dz2 = b.z - p.z;
      const cross = dx1 * dz2 - dz1 * dx2;
      const curv = Math.abs(cross) / ((Math.hypot(dx1, dz1) * Math.hypot(dx2, dz2)) || 1);
      candidates.push({ p, ux, uz, nx, nz, cross, curv, rIdx, idx: i });
    }
  }

  // Sort sharpest turns first for chevrons
  const bendList = candidates.filter((it) => it.curv > 0.11).sort((a, b) => b.curv - a.curv);
  for (let i = 0; i < bendList.length && chevrons.length < maxChevrons; i++) {
    const it = bendList[i];
    const outerSide = it.cross > 0 ? -1 : 1;
    const cx = it.p.x + it.nx * outerSide * (roadHalfW + 2.35);
    const cz = it.p.z + it.nz * outerSide * (roadHalfW + 2.35);
    const cy = hAt(cx, cz);
    if (cy < waterLevel + 0.18) continue;
    if (!isPointClearOfTargets(cx, cz, level, 12, 9)) continue;
    // Keep spacing between chevrons so they never clump awkwardly
    if (chevrons.some((ch) => Math.hypot(ch.x - cx, ch.z - cz) < 16)) continue;
    // Face the oncoming traffic
    const yaw = Math.atan2(-it.ux, -it.uz);
    chevrons.push({
      x: cx,
      y: cy,
      z: cz,
      yaw,
      dirSign: it.cross > 0 ? 1 : -1,
    });
  }

  // Distribute dynamic hazards evenly along stage candidates
  const stride = Math.max(1, Math.floor(candidates.length / Math.max(1, maxHazards * 2)));
  let flip = 1;
  for (let i = 2; i < candidates.length && hazards.length < maxHazards; i += stride) {
    const it = candidates[i];
    flip = -flip;
    // Higher hazard levels pinch closer toward edge of driving lane (still leaving >= 3.8m passing room!)
    const shoulderRatio = hazardLevel <= 3
      ? 0.96 + rng() * 0.18
      : hazardLevel <= 6
      ? 0.72 + rng() * 0.25
      : 0.56 + rng() * 0.30;
    const lat = roadHalfW * shoulderRatio * flip;
    const hx = it.p.x + it.nx * lat;
    const hz = it.p.z + it.nz * lat;
    const hy = hAt(hx, hz);
    if (hy < waterLevel + 0.16) continue;
    if (!isPointClearOfTargets(hx, hz, level, 18, 14)) continue;
    if (hazards.some((hzItem) => Math.hypot(hzItem.x - hx, hzItem.z - hz) < 15)) continue;

    const kind = kindPalette[(hazards.length + level.id) % kindPalette.length];
    const scale = kind === 'boulder'
      ? 0.95 + (hazardLevel / 10) * 0.45
      : kind === 'log'
      ? 0.95 + rng() * 0.2
      : 0.95 + rng() * 0.18;
    const colRad = kind === 'boulder' ? 0.92 * scale : kind === 'log' ? 0.88 : 0.78;
    const physType = kind === 'boulder' ? 'rock' : kind === 'log' ? 'post' : kind === 'barrel' ? 'barrel' : 'crate';

    hazards.push({
      x: hx,
      y: hy,
      z: hz,
      yaw: Math.atan2(it.ux, it.uz) + (kind === 'log' ? Math.PI * 0.42 * flip : rng() * 0.5),
      kind,
      physType,
      r: colRad,
      scale,
    });
  }

  return {
    levelId: level.id,
    hazardLevel,
    chevrons,
    hazards,
  };
}
