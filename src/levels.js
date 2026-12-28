/**
 * 10-Level Progressive Rally Campaign for Kashmir Rally.
 * Pure data + scoring/formatting helpers (zero Three.js dependencies — unit-tested with node:test).
 *
 * Difficulty tiers:
 *   1-3  : SIMPLE   (wide gravel roads, generous timers, low crash multiplier)
 *   4-6  : HARD     (terraces, jungle twists, boulder weaving, tighter timers)
 *   7-8  : HARDER   (steep snow ascents, high-speed canyon drops, heavier fog)
 *   9-10 : EXTREME  (cross-mountain gauntlets, strict timers, punishing damage)
 */

export const LEVEL_TIERS = {
  SIMPLE: { label: 'SIMPLE', color: '#35d07f' },
  HARD: { label: 'HARD', color: '#f2b92e' },
  HARDER: { label: 'HARDER', color: '#f07b2d' },
  EXTREME: { label: 'EXTREME', color: '#e03e2d' },
};

export const LEVELS = [
  {
    id: 1,
    name: 'Village Warmup',
    tier: 'SIMPLE',
    spawn: { x: 0, z: 124, h: 0 },
    timeLimit: 95,
    damageMult: 0.75,
    fogScale: 1.08,
    sunTint: 0xffd59c,
    checkpoints: [
      { x: 0, z: 92, label: 'Village Exit' },
      { x: 4, z: 58, label: 'Ford Approach' },
      { x: 6, z: 24, label: 'River Crossing' },
      { x: 18, z: -18, label: 'Valley Meadow' },
    ],
  },
  {
    id: 2,
    name: 'River Ford Splash',
    tier: 'SIMPLE',
    spawn: { x: 0, z: 124, h: 0 },
    timeLimit: 95,
    damageMult: 0.85,
    fogScale: 1.04,
    sunTint: 0xffce8f,
    checkpoints: [
      { x: 0, z: 86, label: 'Lower Trail' },
      { x: 6, z: 18, label: 'River Ford' },
      { x: 34, z: 46, label: 'East Bank' },
      { x: 56, z: 98, label: 'Lower Terrace' },
      { x: 20, z: 126, label: 'Village Square' },
    ],
  },
  {
    id: 3,
    name: 'Blue Lake Run',
    tier: 'SIMPLE',
    spawn: { x: 0, z: 108, h: 0 },
    timeLimit: 105,
    damageMult: 0.95,
    fogScale: 1.0,
    sunTint: 0xffc882,
    checkpoints: [
      { x: 6, z: 46, label: 'North Ford' },
      { x: 12, z: -12, label: 'Open Basin' },
      { x: 44, z: -48, label: 'Lake Road' },
      { x: 75, z: -72, label: 'South Shore' },
      { x: 96, z: -96, label: 'Blue Lake' },
      { x: 68, z: -122, label: 'North Cove' },
    ],
  },
  {
    id: 4,
    name: 'Terrace Zig-Zag',
    tier: 'HARD',
    spawn: { x: 28, z: 122, h: Math.PI * 0.48 },
    timeLimit: 100,
    damageMult: 1.08,
    fogScale: 0.96,
    sunTint: 0xffbd75,
    checkpoints: [
      { x: 52, z: 128, label: 'Terrace Gate' },
      { x: 72, z: 140, label: 'Mustard Step' },
      { x: 56, z: 158, label: 'Upper Ridge' },
      { x: 30, z: 148, label: 'Back Lane' },
      { x: 14, z: 108, label: 'Village Turn' },
      { x: 8, z: 48, label: 'River Sprint' },
      { x: -16, z: 12, label: 'West Bank' },
    ],
  },
  {
    id: 5,
    name: 'Deep Jungle Trail',
    tier: 'HARD',
    spawn: { x: -24, z: 120, h: -Math.PI * 0.35 },
    timeLimit: 105,
    damageMult: 1.15,
    fogScale: 0.90,
    sunTint: 0xf4ae6c,
    checkpoints: [
      { x: -58, z: 128, label: 'Forest Edge' },
      { x: -96, z: 156, label: 'Pine Bend' },
      { x: -128, z: 204, label: 'Deep Canopy' },
      { x: -140, z: 256, label: 'Deep Jungle' },
      { x: -186, z: 212, label: 'Moss Hollow' },
      { x: -214, z: 142, label: 'Log Outpost' },
      { x: -148, z: 86, label: 'Cliff Approach' },
    ],
  },
  {
    id: 6,
    name: 'Rock Garden Scramble',
    tier: 'HARD',
    spawn: { x: 86, z: -64, h: Math.PI * 0.35 },
    timeLimit: 110,
    damageMult: 1.24,
    fogScale: 0.88,
    sunTint: 0xffb36a,
    checkpoints: [
      { x: 126, z: -86, label: 'Boulder Mouth' },
      { x: 158, z: -116, label: 'Slate Pass' },
      { x: 190, z: -146, label: 'Rock Garden' },
      { x: 224, z: -172, label: 'East Spire' },
      { x: 238, z: -118, label: 'Scree Switchback' },
      { x: 212, z: -56, label: 'Gravel Slide' },
      { x: 164, z: -18, label: 'River Drop' },
      { x: 104, z: 24, label: 'East Ford' },
    ],
  },
  {
    id: 7,
    name: 'Snow Temple Ascent',
    tier: 'HARDER',
    spawn: { x: 64, z: -124, h: Math.PI * 0.16 },
    timeLimit: 115,
    damageMult: 1.32,
    fogScale: 0.82,
    sunTint: 0xeeb598,
    checkpoints: [
      { x: 84, z: -162, label: 'Snow Line' },
      { x: 108, z: -194, label: 'Ice Switchback' },
      { x: 138, z: -214, label: 'Shrine Curve' },
      { x: 124, z: -242, label: 'Prayer Gate' },
      { x: 132, z: -262, label: 'Snow Temple' },
      { x: 96, z: -272, label: 'West Summit' },
      { x: 46, z: -248, label: 'Glacier Crest' },
      { x: 2, z: -206, label: 'High Valley' },
    ],
  },
  {
    id: 8,
    name: 'Canyon Drop Dash',
    tier: 'HARDER',
    spawn: { x: 126, z: -248, h: -Math.PI * 0.45 },
    timeLimit: 115,
    damageMult: 1.40,
    fogScale: 0.80,
    sunTint: 0xe89a6e,
    checkpoints: [
      { x: 68, z: -224, label: 'Summit Plunge' },
      { x: 4, z: -188, label: 'Saddle Jump' },
      { x: -64, z: -146, label: 'West Prayer Gate' },
      { x: -122, z: -102, label: 'North Gorge' },
      { x: -184, z: -38, label: 'Canyon Rim' },
      { x: -244, z: 24, label: 'West Ridge' },
      { x: -196, z: 62, label: 'Waterfall Cliff' },
      { x: -136, z: 60, label: 'Mist Crossing' },
      { x: -72, z: 58, label: 'Canyon Exit' },
    ],
  },
  {
    id: 9,
    name: 'Iron Ridge Gauntlet',
    tier: 'EXTREME',
    spawn: { x: -252, z: 64, h: Math.PI * 0.65 },
    timeLimit: 125,
    damageMult: 1.55,
    fogScale: 0.76,
    sunTint: 0xe08256,
    checkpoints: [
      { x: -224, z: 146, label: 'West Slope' },
      { x: -148, z: 246, label: 'Deep Jungle' },
      { x: -78, z: 212, label: 'Timber Maze' },
      { x: -12, z: 144, label: 'Village Chute' },
      { x: 60, z: 140, label: 'Terrace Climb' },
      { x: 142, z: 98, label: 'East Pass' },
      { x: 218, z: 68, label: 'Village East' },
      { x: 196, z: -48, label: 'Valley Dash' },
      { x: 186, z: -144, label: 'Rock Garden' },
      { x: 84, z: -100, label: 'Blue Lake' },
    ],
  },
  {
    id: 10,
    name: 'Himalayan Summit Crown',
    tier: 'EXTREME',
    spawn: { x: 0, z: 122, h: 0 },
    timeLimit: 145,
    damageMult: 1.72,
    fogScale: 0.72,
    sunTint: 0xd9734c,
    checkpoints: [
      { x: 6, z: 32, label: 'River Ford' },
      { x: 62, z: 132, label: 'Mustard Terrace' },
      { x: 224, z: 74, label: 'East Hamlet' },
      { x: 190, z: -146, label: 'Rock Garden' },
      { x: 132, z: -260, label: 'Snow Temple' },
      { x: 22, z: -220, label: 'North Saddle' },
      { x: -96, z: -130, label: 'High Prayer Line' },
      { x: -248, z: 58, label: 'West Ridge' },
      { x: -168, z: 60, label: 'Waterfall Crest' },
      { x: -140, z: 252, label: 'Deep Jungle' },
      { x: 68, z: -88, label: 'Blue Lake' },
      { x: 0, z: 122, label: 'Crown Finish' },
    ],
  },
];

export function getLevelById(id) {
  return LEVELS.find((l) => l.id === id) || LEVELS[0];
}

export function isLevelUnlocked(levelId, progress = {}) {
  if (levelId <= 1) return true;
  return Boolean(progress && progress[levelId - 1]);
}

export function getHighestUnlockedLevel(progress = {}) {
  let highest = 1;
  for (const lv of LEVELS) {
    if (isLevelUnlocked(lv.id, progress)) highest = lv.id;
  }
  return highest;
}

/**
 * Ensures zero checkpoints overlap ANY solid world element (houses, temples, trees,
 * rocks, fences, crates, barrels, cairns, terrace walls, cliffs).
 * Mutates checkpoint x/z in place using a deterministic expanding spiral search
 * picking the nearest clear spot (preferring proximity to the road if roadDistAt is provided).
 */
export function sanitizeCheckpointPositions(levels, obstacles, opts = {}) {
  const margin = opts.margin ?? 6.5;
  const roadDistAt = opts.roadDistAt || null;
  const maxBound = opts.maxBound ?? 315;
  const obsList = (obstacles || []).map((o) =>
    Array.isArray(o)
      ? { x: o[0], z: o[1], r: o[2] ?? 1.5 }
      : { x: o.x, z: o.z, r: o.r ?? 1.5 }
  );

  const isClear = (cx, cz) => {
    if (Math.abs(cx) > maxBound || Math.abs(cz) > maxBound) return false;
    for (let i = 0; i < obsList.length; i++) {
      const o = obsList[i];
      const need = o.r + margin;
      const dx = cx - o.x;
      const dz = cz - o.z;
      if (dx * dx + dz * dz < need * need) return false;
    }
    return true;
  };

  let relocatedCount = 0;
  for (const lv of levels) {
    for (const cp of lv.checkpoints) {
      if (isClear(cp.x, cp.z)) continue;
      let best = null;
      let bestScore = Infinity;
      for (let rad = 2; rad <= 30; rad += 2) {
        for (let k = 0; k < 20; k++) {
          const ang = (k / 20) * Math.PI * 2;
          const nx = cp.x + Math.cos(ang) * rad;
          const nz = cp.z + Math.sin(ang) * rad;
          if (!isClear(nx, nz)) continue;
          const rDist = roadDistAt ? roadDistAt(nx, nz) : 0;
          const score = rad + rDist * 0.45;
          if (score < bestScore) {
            bestScore = score;
            best = { x: nx, z: nz };
          }
        }
        if (best && rad >= 10) break;
      }
      if (best) {
        cp.x = Math.round(best.x * 10) / 10;
        cp.z = Math.round(best.z * 10) / 10;
        relocatedCount++;
      }
    }
  }
  return relocatedCount;
}

export function computeStars(level, timeLeft, carDamage = 0) {
  const ratio = timeLeft / Math.max(1, level.timeLimit);
  if (ratio >= 0.42 && carDamage < 0.35) return 3;
  if (ratio >= 0.22 && carDamage < 0.65) return 2;
  return 1;
}

export function formatTime(sec) {
  const clamped = Math.max(0, Math.ceil(sec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

const STORAGE_KEY = 'kashmir_rally_progress_v1';

export function loadLevelProgress() {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveLevelProgress(levelId, stars, timeUsed) {
  try {
    if (typeof localStorage === 'undefined') return {};
    const data = loadLevelProgress();
    const prev = data[levelId];
    data[levelId] = {
      stars: Math.max(prev ? prev.stars : 0, stars),
      bestTime: prev ? Math.min(prev.bestTime, timeUsed) : timeUsed,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    return data;
  } catch {
    return {};
  }
}
