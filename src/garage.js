/**
 * Pure Garage, Upgrade Specs, Locked Buggy, Wallet Economy & Mission Evaluator module.
 * Zero Three.js / DOM dependencies — fully unit-tested with node:test.
 */

import { TESTING_UNLOCK_ALL } from './levels.js';

const GARAGE_STORAGE_KEY = 'kashmir_rally_garage_v2';
export const PICKUP_UNLOCK_PRICE = 3800;
export const FLAGSHIP_UNLOCK_PRICE = 11500;
export const BUGGY_UNLOCK_PRICE = 18500;
export const MONARCH_UNLOCK_PRICE = 0;
export const OVERLANDER_UNLOCK_PRICE = 28000;
export const MAX_UPGRADE_LEVEL = 5;
const REPLAY_PAYOUT_RATIO = 0.10;
const MISSED_MISSION_PAYOUT_RATIO = 0.10;
export const MAX_UPGRADED_SPEED_KMH = 230;

export const VEHICLE_BASE_SPECS = {
  jeep: {
    id: 'jeep',
    label: 'Classic Jeep',
    driveLabel: '4×4',
    baseSpeedKmh: 119,
    maxSpeedKmh: MAX_UPGRADED_SPEED_KMH,
    powerMult: 1.00,
    massKg: 1850,
    gripMult: 1.00,
    armorMult: 1.00,
    unlockPrice: 0,
    ownedByDefault: true,
    defaultColor: 0xe05a1b,
  },
  pickup: {
    id: 'pickup',
    label: 'Expedition Pickup',
    driveLabel: '4×4',
    baseSpeedKmh: 119,
    maxSpeedKmh: MAX_UPGRADED_SPEED_KMH,
    powerMult: 1.06,
    massKg: 1960,
    gripMult: 1.02,
    armorMult: 0.94, // heavier frame slightly tougher
    unlockPrice: PICKUP_UNLOCK_PRICE,
    ownedByDefault: false,
    defaultColor: 0x2f5a38,
  },
  flagship: {
    id: 'flagship',
    label: 'Flagship SUV',
    driveLabel: '4×4',
    baseSpeedKmh: 134,
    maxSpeedKmh: MAX_UPGRADED_SPEED_KMH,
    powerMult: 1.48,
    massKg: 2950,
    gripMult: 1.12,
    armorMult: 0.78, // heavy 20%-larger reinforced flagship chassis resists rock impacts
    unlockPrice: FLAGSHIP_UNLOCK_PRICE,
    ownedByDefault: false,
    defaultColor: 0x020202,
  },
  buggy: {
    id: 'buggy',
    label: 'Off-Road Buggy',
    driveLabel: 'AWD',
    baseSpeedKmh: 160,
    maxSpeedKmh: MAX_UPGRADED_SPEED_KMH,
    powerMult: 1.42,
    massKg: 1420,
    gripMult: 1.12,
    armorMult: 1.00,
    unlockPrice: BUGGY_UNLOCK_PRICE,
    ownedByDefault: false,
    defaultColor: 0x1e4ea8,
  },
  overlander: {
    id: 'overlander',
    label: 'Forest Overlander',
    driveLabel: '4×4',
    baseSpeedKmh: 152,
    maxSpeedKmh: MAX_UPGRADED_SPEED_KMH,
    powerMult: 1.56,
    massKg: 2780,
    gripMult: 1.18,
    armorMult: 0.74, // rugged expedition cladding & protective bumpers resist heavy impacts
    unlockPrice: OVERLANDER_UNLOCK_PRICE,
    ownedByDefault: false,
    defaultColor: 0x1b4332,
  },
  monarch: {
    id: 'monarch',
    label: 'Monarch Luxury 4×4',
    driveLabel: '4×4',
    baseSpeedKmh: 146,
    maxSpeedKmh: MAX_UPGRADED_SPEED_KMH,
    powerMult: 1.52,
    massKg: 2640,
    gripMult: 1.16,
    armorMult: 0.76, // reinforced steel bullbar & boxed off-road frame resists trail impacts
    unlockPrice: MONARCH_UNLOCK_PRICE,
    ownedByDefault: true,
    defaultColor: 0x465242,
  },
};

export const UPGRADE_DEFS = {
  engine: {
    id: 'engine',
    label: 'Engine & Turbo',
    shortDesc: 'Top speed 119 → 230 km/h & torque',
    costs: [1100, 1900, 3000, 4600, 6800],
    torqueMults: [1.00, 1.12, 1.25, 1.38, 1.52, 1.68],
    speedStepsStandard: [119, 141, 163, 185, 208, 230],
    speedStepsFlagship: [134, 153, 172, 191, 210, 230],
    speedStepsMonarch: [146, 163, 180, 197, 214, 230],
    speedStepsOverlander: [152, 168, 184, 200, 215, 230],
    speedStepsBuggy: [160, 174, 188, 202, 216, 230],
  },
  armor: {
    id: 'armor',
    label: 'Chassis Armor',
    shortDesc: 'Cuts rock & cliff impact damage',
    costs: [850, 1500, 2400, 3600, 5200],
    damageMults: [1.00, 0.88, 0.77, 0.66, 0.55, 0.45],
    detachBoosts: [1.00, 1.10, 1.20, 1.32, 1.44, 1.55],
  },
  suspension: {
    id: 'suspension',
    label: 'Rally Suspension',
    shortDesc: 'Absorbs stones & landing jolts',
    costs: [800, 1400, 2250, 3400, 4900],
    stabilityMults: [1.00, 1.14, 1.28, 1.42, 1.56, 1.72],
    bumpDampMults: [1.00, 0.88, 0.77, 0.66, 0.56, 0.48],
  },
  tires: {
    id: 'tires',
    label: 'Off-Road Tires',
    shortDesc: 'Boosts gravel, mud & snow grip',
    costs: [900, 1550, 2500, 3750, 5400],
    gripMults: [1.00, 1.08, 1.16, 1.24, 1.32, 1.40],
    mudDragMults: [1.00, 0.93, 0.86, 0.80, 0.74, 0.68],
  },
};

export const VISUAL_OPTIONS = {
  rims: [
    { id: 'stock', label: 'Stock Alloy', price: 0, color: 0xbec5cc, metalness: 0.78, roughness: 0.28 },
    { id: 'matte', label: 'Matte Black', price: 750, color: 0x1c2026, metalness: 0.24, roughness: 0.74 },
    { id: 'gold', label: 'Rally Gold', price: 1600, color: 0xd4a438, metalness: 0.84, roughness: 0.26 },
    { id: 'crimson', label: 'Crimson Bead', price: 2800, color: 0xb8321f, metalness: 0.65, roughness: 0.34 },
  ],
  spoiler: [
    { id: 'none', label: 'None', price: 0 },
    { id: 'trail', label: 'Trail Wing', price: 1200 },
    { id: 'rally', label: 'Twin-Blade', price: 2600 },
  ],
  lift: [
    { id: 'stock', label: 'Stock Height', price: 0, meters: 0.0 },
    { id: 'trail2', label: '+2" Trail Lift', price: 1400, meters: 0.14 },
    { id: 'exp4', label: '+4" Expedition', price: 3200, meters: 0.28 },
  ],
};

function clampInt(v, min, max) {
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n)) return min;
  return n < min ? min : n > max ? max : n;
}

export function createDefaultGarageState() {
  return {
    wallet: 0,
    ownedVehicles: ['jeep', 'monarch'],
    claimedMissions: {},
    upgrades: {
      jeep: { engine: 0, armor: 0, suspension: 0, tires: 0 },
      pickup: { engine: 0, armor: 0, suspension: 0, tires: 0 },
      flagship: { engine: 0, armor: 0, suspension: 0, tires: 0 },
      buggy: { engine: 0, armor: 0, suspension: 0, tires: 0 },
      monarch: { engine: 0, armor: 0, suspension: 0, tires: 0 },
      overlander: { engine: 0, armor: 0, suspension: 0, tires: 0 },
    },
    ownedVisuals: {
      rims: ['stock'],
      spoiler: ['none'],
      lift: ['stock'],
    },
    visuals: {
      jeep: { rims: 'stock', spoiler: 'none', lift: 'stock' },
      pickup: { rims: 'stock', spoiler: 'none', lift: 'stock' },
      flagship: { rims: 'stock', spoiler: 'none', lift: 'stock' },
      buggy: { rims: 'stock', spoiler: 'none', lift: 'stock' },
      monarch: { rims: 'stock', spoiler: 'none', lift: 'stock' },
      overlander: { rims: 'stock', spoiler: 'none', lift: 'stock' },
    },
  };
}

export function sanitizeGarageState(raw) {
  const base = createDefaultGarageState();
  if (!raw || typeof raw !== 'object') return base;

  base.wallet = Math.max(0, Math.floor(Number(raw.wallet) || 0));

  const owned = new Set(['jeep', 'monarch']);
  if (Array.isArray(raw.ownedVehicles)) {
    for (const id of raw.ownedVehicles) {
      if (VEHICLE_BASE_SPECS[id]) owned.add(id);
    }
  }
  base.ownedVehicles = Array.from(owned);

  if (raw.claimedMissions && typeof raw.claimedMissions === 'object') {
    for (const [k, v] of Object.entries(raw.claimedMissions)) {
      if (v) base.claimedMissions[k] = true;
    }
  }

  for (const vid of Object.keys(VEHICLE_BASE_SPECS)) {
    const srcU = raw.upgrades && raw.upgrades[vid];
    if (srcU && typeof srcU === 'object') {
      base.upgrades[vid] = {
        engine: clampInt(srcU.engine, 0, MAX_UPGRADE_LEVEL),
        armor: clampInt(srcU.armor, 0, MAX_UPGRADE_LEVEL),
        suspension: clampInt(srcU.suspension, 0, MAX_UPGRADE_LEVEL),
        tires: clampInt(srcU.tires, 0, MAX_UPGRADE_LEVEL),
      };
    }
  }

  for (const slot of ['rims', 'spoiler', 'lift']) {
    const validIds = new Set(VISUAL_OPTIONS[slot].map((o) => o.id));
    const defId = VISUAL_OPTIONS[slot][0].id;
    const ownedSet = new Set([defId]);
    if (raw.ownedVisuals && Array.isArray(raw.ownedVisuals[slot])) {
      for (const id of raw.ownedVisuals[slot]) {
        if (validIds.has(id)) ownedSet.add(id);
      }
    }
    base.ownedVisuals[slot] = Array.from(ownedSet);
    for (const vid of Object.keys(VEHICLE_BASE_SPECS)) {
      const picked = raw.visuals && raw.visuals[vid] && raw.visuals[vid][slot];
      base.visuals[vid][slot] = ownedSet.has(picked) ? picked : defId;
    }
  }

  return base;
}

export function loadGarageState() {
  try {
    if (typeof localStorage === 'undefined') return createDefaultGarageState();
    const raw = localStorage.getItem(GARAGE_STORAGE_KEY);
    return raw ? sanitizeGarageState(JSON.parse(raw)) : createDefaultGarageState();
  } catch {
    return createDefaultGarageState();
  }
}

function saveGarageState(state) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(GARAGE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors safely
  }
}

export function isVehicleOwned(state, vehicleId) {
  if (!VEHICLE_BASE_SPECS[vehicleId]) return false;
  if (TESTING_UNLOCK_ALL) return true;
  return Boolean(state && Array.isArray(state.ownedVehicles) && state.ownedVehicles.includes(vehicleId));
}

export function getVehicleVisuals(state, vehicleId) {
  const vis = (state && state.visuals && state.visuals[vehicleId]) || { rims: 'stock', spoiler: 'none', lift: 'stock' };
  const rimOpt = VISUAL_OPTIONS.rims.find((o) => o.id === vis.rims) || VISUAL_OPTIONS.rims[0];
  const spoilerOpt = VISUAL_OPTIONS.spoiler.find((o) => o.id === vis.spoiler) || VISUAL_OPTIONS.spoiler[0];
  const liftOpt = VISUAL_OPTIONS.lift.find((o) => o.id === vis.lift) || VISUAL_OPTIONS.lift[0];
  return { rims: rimOpt, spoiler: spoilerOpt, lift: liftOpt };
}

/**
 * Computes effective runtime physics specs for a vehicle + its garage upgrades + visual lift kit.
 * Single source of truth used by physics loop, Garage UI, HUD speedometer, and unit tests.
 */
export function resolveVehicleSpecs(vehicleId, state) {
  const base = VEHICLE_BASE_SPECS[vehicleId] || VEHICLE_BASE_SPECS.jeep;
  const u = (state && state.upgrades && state.upgrades[base.id]) || { engine: 0, armor: 0, suspension: 0, tires: 0 };
  const engLv = clampInt(u.engine, 0, MAX_UPGRADE_LEVEL);
  const armLv = clampInt(u.armor, 0, MAX_UPGRADE_LEVEL);
  const susLv = clampInt(u.suspension, 0, MAX_UPGRADE_LEVEL);
  const tireLv = clampInt(u.tires, 0, MAX_UPGRADE_LEVEL);

  const speedTable =
    base.id === 'buggy'
      ? UPGRADE_DEFS.engine.speedStepsBuggy
      : base.id === 'overlander'
        ? UPGRADE_DEFS.engine.speedStepsOverlander
        : base.id === 'monarch'
          ? UPGRADE_DEFS.engine.speedStepsMonarch
          : base.id === 'flagship'
            ? UPGRADE_DEFS.engine.speedStepsFlagship
            : UPGRADE_DEFS.engine.speedStepsStandard;
  const maxSpeedKmh = speedTable[engLv];
  const maxSpeedMs = maxSpeedKmh / 3.6;

  // Dynamic 5-speed automatic gearbox bands cleanly spanning up to maxSpeedMs (119 -> 230 km/h)
  const gearThresholds = [
    0,
    maxSpeedMs * 0.21,
    maxSpeedMs * 0.39,
    maxSpeedMs * 0.58,
    maxSpeedMs * 0.77,
    maxSpeedMs,
  ];

  const vis = getVehicleVisuals(state, base.id);

  return {
    vehicleId: base.id,
    label: base.label,
    driveLabel: base.driveLabel,
    maxSpeedKmh,
    maxSpeedMs,
    powerMult: base.powerMult * UPGRADE_DEFS.engine.torqueMults[engLv],
    massKg: base.massKg,
    armorDamageMult: base.armorMult * UPGRADE_DEFS.armor.damageMults[armLv],
    detachThresholdMult: UPGRADE_DEFS.armor.detachBoosts[armLv],
    suspensionStabilityMult: UPGRADE_DEFS.suspension.stabilityMults[susLv],
    stoneBumpDampMult: UPGRADE_DEFS.suspension.bumpDampMults[susLv],
    gripMult: base.gripMult * UPGRADE_DEFS.tires.gripMults[tireLv],
    mudDragMult: UPGRADE_DEFS.tires.mudDragMults[tireLv],
    liftMeters: vis.lift.meters,
    gearThresholds,
    levels: { engine: engLv, armor: armLv, suspension: susLv, tires: tireLv },
  };
}

export function getNextUpgradeCost(upgradeKey, currentLevel) {
  const def = UPGRADE_DEFS[upgradeKey];
  if (!def || currentLevel >= MAX_UPGRADE_LEVEL) return null;
  return def.costs[currentLevel];
}

export function purchaseVehicle(state, vehicleId) {
  const spec = VEHICLE_BASE_SPECS[vehicleId];
  if (!spec) return { ok: false, reason: 'invalid' };
  if (isVehicleOwned(state, vehicleId)) return { ok: false, reason: 'owned' };
  if (state.wallet < spec.unlockPrice) return { ok: false, reason: 'funds', shortfall: spec.unlockPrice - state.wallet };
  state.wallet -= spec.unlockPrice;
  state.ownedVehicles.push(vehicleId);
  saveGarageState(state);
  return { ok: true, spent: spec.unlockPrice, wallet: state.wallet };
}

export function purchaseUpgrade(state, vehicleId, upgradeKey) {
  if (!isVehicleOwned(state, vehicleId)) return { ok: false, reason: 'locked' };
  const def = UPGRADE_DEFS[upgradeKey];
  if (!def) return { ok: false, reason: 'invalid' };
  if (!state.upgrades[vehicleId]) state.upgrades[vehicleId] = { engine: 0, armor: 0, suspension: 0, tires: 0 };
  const cur = clampInt(state.upgrades[vehicleId][upgradeKey], 0, MAX_UPGRADE_LEVEL);
  if (cur >= MAX_UPGRADE_LEVEL) return { ok: false, reason: 'maxed' };
  const cost = def.costs[cur];
  if (state.wallet < cost) return { ok: false, reason: 'funds', shortfall: cost - state.wallet };
  state.wallet -= cost;
  state.upgrades[vehicleId][upgradeKey] = cur + 1;
  saveGarageState(state);
  return { ok: true, newLevel: cur + 1, spent: cost, wallet: state.wallet };
}

export function purchaseOrEquipVisual(state, vehicleId, slot, optionId) {
  if (!isVehicleOwned(state, vehicleId)) return { ok: false, reason: 'locked' };
  const list = VISUAL_OPTIONS[slot];
  if (!list) return { ok: false, reason: 'invalid' };
  const opt = list.find((o) => o.id === optionId);
  if (!opt) return { ok: false, reason: 'invalid' };

  if (!state.ownedVisuals[slot]) state.ownedVisuals[slot] = [list[0].id];
  const alreadyOwned = state.ownedVisuals[slot].includes(optionId);
  if (!alreadyOwned) {
    if (state.wallet < opt.price) return { ok: false, reason: 'funds', shortfall: opt.price - state.wallet };
    state.wallet -= opt.price;
    state.ownedVisuals[slot].push(optionId);
  }
  if (!state.visuals[vehicleId]) state.visuals[vehicleId] = { rims: 'stock', spoiler: 'none', lift: 'stock' };
  state.visuals[vehicleId][slot] = optionId;
  saveGarageState(state);
  return { ok: true, bought: !alreadyOwned, spent: alreadyOwned ? 0 : opt.price, wallet: state.wallet };
}

export function formatCoins(n) {
  const val = Math.max(0, Math.floor(Number(n) || 0));
  return `${val.toLocaleString('en-US')} CR`;
}

// ── Mission Tracking & Strict Bounty Payout Engine ──

export function createMissionState(level) {
  return {
    levelId: level ? level.id : 1,
    rockHits: 0,
    peakSpeedKmh: 0,
    brakeTimeSec: 0,
    recoveries: 0,
    jumpsLanded: 0,
    mudStalls: 0,
    crystalsCollected: 0,
    decoyHits: 0,
    boulderHits: 0,
    stormTouched: false,
    launchedOnce: false,
    mudStallCooldown: 0,
    damagePct: 0,
    timeLeft: level ? level.timeLimit : 95,
  };
}

export function stepMissionState(ms, snap, dt) {
  if (!ms || !snap) return ms;
  const speedKmh = Math.max(0, Number(snap.speedKmh) || 0);
  if (speedKmh > ms.peakSpeedKmh) ms.peakSpeedKmh = speedKmh;
  if (speedKmh >= 18) ms.launchedOnce = true;

  if (snap.braking && dt > 0) ms.brakeTimeSec += dt;
  if (snap.rockHitNow) ms.rockHits += 1;
  if (snap.jumpLandedNow) ms.jumpsLanded += 1;
  if (snap.recoveredNow) ms.recoveries += 1;
  if (snap.crystalsCollected !== undefined) {
    ms.crystalsCollected = Math.max(ms.crystalsCollected, Math.floor(Number(snap.crystalsCollected) || 0));
  }
  if (snap.decoyHits !== undefined) {
    ms.decoyHits = Math.max(ms.decoyHits, Math.floor(Number(snap.decoyHits) || 0));
  }
  if (snap.boulderHits !== undefined) {
    ms.boulderHits = Math.max(ms.boulderHits, Math.floor(Number(snap.boulderHits) || 0));
  }
  if (snap.stormTouched) ms.stormTouched = true;

  if (ms.mudStallCooldown > 0) ms.mudStallCooldown = Math.max(0, ms.mudStallCooldown - dt);
  if (ms.launchedOnce && snap.inMud && speedKmh < 2.0 && snap.gas && ms.mudStallCooldown <= 0) {
    ms.mudStalls += 1;
    ms.mudStallCooldown = 2.0;
  }

  ms.damagePct = Math.round(Math.max(0, Math.min(1, Number(snap.carDamage) || 0)) * 100);
  ms.timeLeft = Math.max(0, Number(snap.timeLeft) || 0);
  return ms;
}

/**
 * Evaluates a stage's unique mission condition against the live or final MissionState.
 * Returns { passed, failedEarly, text }.
 */
export function evaluateMissionStatus(level, ms) {
  const m = level && level.mission;
  if (!m || !ms) return { passed: true, failedEarly: false, text: 'Finish Stage' };

  const dmg = ms.damagePct;
  const peak = Math.floor(ms.peakSpeedKmh);
  const brk = ms.brakeTimeSec;
  const rec = ms.recoveries;
  const hits = ms.rockHits;
  const jumps = ms.jumpsLanded;
  const stalls = ms.mudStalls;
  const tLeft = Math.ceil(ms.timeLeft);
  const crystals = ms.crystalsCollected || 0;
  const decoys = ms.decoyHits || 0;
  const boulders = ms.boulderHits || 0;
  const stormTouched = Boolean(ms.stormTouched);

  let ok = true;
  let failedEarly = false;
  const parts = [];

  if (m.maxRockHits !== undefined) {
    const subOk = hits <= m.maxRockHits;
    ok = ok && subOk;
    if (!subOk) failedEarly = true;
    parts.push(`Rocks ${hits}/${m.maxRockHits}`);
  }
  if (m.maxDamagePct !== undefined) {
    const subOk = dmg <= m.maxDamagePct;
    ok = ok && subOk;
    if (!subOk) failedEarly = true;
    parts.push(`Dmg ${dmg}/${m.maxDamagePct}%`);
  }
  if (m.maxRecoveries !== undefined) {
    const subOk = rec <= m.maxRecoveries;
    ok = ok && subOk;
    if (!subOk) failedEarly = true;
    parts.push(`Rec ${rec}/${m.maxRecoveries}`);
  }
  if (m.maxBrakeSec !== undefined) {
    const subOk = brk <= m.maxBrakeSec;
    ok = ok && subOk;
    if (!subOk) failedEarly = true;
    parts.push(`Brake ${brk.toFixed(1)}/${m.maxBrakeSec}s`);
  }
  if (m.minPeakKmh !== undefined) {
    const subOk = peak >= m.minPeakKmh;
    ok = ok && subOk;
    parts.push(`Peak ${peak}/${m.minPeakKmh}`);
  }
  if (m.minJumps !== undefined) {
    const subOk = jumps >= m.minJumps;
    ok = ok && subOk;
    parts.push(`Jumps ${jumps}/${m.minJumps}`);
  }
  if (m.maxMudStalls !== undefined) {
    const subOk = stalls <= m.maxMudStalls;
    ok = ok && subOk;
    if (!subOk) failedEarly = true;
    parts.push(`Stalls ${stalls}/${m.maxMudStalls}`);
  }
  if (m.minTimeLeft !== undefined) {
    const subOk = tLeft >= m.minTimeLeft;
    ok = ok && subOk;
    parts.push(`Left ${tLeft}/${m.minTimeLeft}s`);
  }
  if (m.minCrystals !== undefined) {
    const subOk = crystals >= m.minCrystals;
    ok = ok && subOk;
    parts.push(`Crystals ${crystals}/${m.minCrystals}`);
  }
  if (m.maxDecoyHits !== undefined) {
    const subOk = decoys <= m.maxDecoyHits;
    ok = ok && subOk;
    if (!subOk) failedEarly = true;
    parts.push(`Decoys ${decoys}/${m.maxDecoyHits}`);
  }
  if (m.maxBoulderHits !== undefined) {
    const subOk = boulders <= m.maxBoulderHits;
    ok = ok && subOk;
    if (!subOk) failedEarly = true;
    parts.push(`Boulders ${boulders}/${m.maxBoulderHits}`);
  }
  if (m.noStormTouch) {
    const subOk = !stormTouched;
    ok = ok && subOk;
    if (!subOk) failedEarly = true;
    parts.push(stormTouched ? 'Storm HIT' : 'Storm Clear');
  }
  if (m.minSpeedKmh !== undefined && parts.length === 0) {
    parts.push(`Floor ${m.minSpeedKmh} km/h`);
  }

  return { passed: ok, failedEarly, text: parts.join(' · ') };
}

/**
 * Computes and awards wallet coins strictly according to the hard economy rule:
 *  - First-time clean mission pass: 100% of stage bounty
 *  - Stage finished but mission missed: tiny 10% completion stipend
 *  - Replay of already-claimed clean mission: tiny 10% replay payout
 */
export function awardStagePayout(state, level, ms, finishedInTime) {
  if (!finishedInTime || !level) {
    return { earned: 0, missionPassed: false, alreadyClaimed: false, mode: 'failed', wallet: state.wallet };
  }
  const fullBounty = Math.max(0, Math.floor(level.bounty || 400));
  const evalRes = evaluateMissionStatus(level, ms);
  const key = String(level.id);
  const alreadyClaimed = Boolean(state.claimedMissions && state.claimedMissions[key]);

  let earned = 0;
  let mode = 'missed';

  if (evalRes.passed && !alreadyClaimed) {
    earned = fullBounty;
    mode = 'clean-first';
    state.claimedMissions[key] = true;
  } else if (evalRes.passed && alreadyClaimed) {
    earned = Math.max(25, Math.round(fullBounty * REPLAY_PAYOUT_RATIO));
    mode = 'replay';
  } else {
    earned = Math.max(20, Math.round(fullBounty * MISSED_MISSION_PAYOUT_RATIO));
    mode = 'missed';
  }

  state.wallet += earned;
  saveGarageState(state);
  return {
    earned,
    fullBounty,
    missionPassed: evalRes.passed,
    alreadyClaimed,
    mode,
    statusText: evalRes.text,
    wallet: state.wallet,
  };
}
