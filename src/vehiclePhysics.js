/**
 * Pure, deterministic 4-wheel off-road rally vehicle dynamics & weight-transfer physics module.
 *
 * Implements:
 * 1. Fixed-timestep sub-stepping (<= 1/60s) for frame-rate-independent consistency across 20-120 Hz & mobile.
 * 2. Real 5-speed automatic gearbox (+ Reverse & 4x4 Low-Range crawler mode) with shift hysteresis,
 *    parabolic diesel-turbo torque curve, RPM, and engine braking.
 * 3. True mass/inertia (1850 kg), quadratic aerodynamic drag (0.5 * rho * Cd * A * v^2),
 *    and calibrated 119 km/h (33.056 m/s) road top speed.
 * 4. Progressive brake pressure (ramps smoothly while pressed, releases IMMEDIATELY when released),
 *    front/rear brake bias (62/38), and dynamic longitudinal/lateral weight transfer.
 * 5. Pacejka-lite lateral & longitudinal tire grip curve with slip angle, traction circle,
 *    rear-biased drift breakaway, and self-aligning countersteering recovery torque.
 * 6. Independent 4-corner spring-damper wheel suspension (compression + asymmetric rebound + bump stops),
 *    pump/dump road pitch sequencing, and hard non-penetration floor clamp.
 * 7. Full surface model: road, gravel, grass, mud, rocky, snow, shallow water, deep water.
 * 8. Progressive grip recovery after airborne landings and inelastic material-aware collisions.
 */
import { resolveMaterialImpact, getMaterialProps } from './materialPhysics.js';
import {
  CAR_OBB_HALF_W,
  CAR_OBB_HALF_L,
  CRASH_PART_THRESHOLD,
  classifyHitZone,
  accumulateZoneDamage,
} from './crashParts.js';

const CAR_OBB_CORNER_R = 0.32;
const CAR_OBB_INNER_W = CAR_OBB_HALF_W - CAR_OBB_CORNER_R; // 0.93
const CAR_OBB_INNER_L = CAR_OBB_HALF_L - CAR_OBB_CORNER_R; // 1.62

export const WHEEL_OFFSETS = {
  FL: { right: -0.98, fwd: 1.18 },
  FR: { right: 0.98, fwd: 1.18 },
  RL: { right: -0.98, fwd: -1.16 },
  RR: { right: 0.98, fwd: -1.16 },
};

export const WHEEL_RADIUS = 0.52;
export const MAX_SPEED_KMH = 119;
export const MAX_SPEED_MS = MAX_SPEED_KMH / 3.6; // 33.0556 m/s exact

const VEHICLE_MASS = 1850;      // kg (heavy-duty 4x4 rally SUV)
const AIR_DENSITY = 1.225;      // kg/m^3
const AERO_CD_AREA = 1.12;      // Cd * A (off-road boxy SUV)
const CG_HEIGHT = 0.72;         // m
const WHEELBASE = 2.34;         // m
const TRACK_WIDTH = 1.96;       // m
const GRAVITY = 18.0;           // tuned game gravity scale for weighty slope feel
const AIR_GRAVITY = 12.2;       // weighty rally jump arc
const PHYS_G = 9.81;            // reference g for load-transfer normalization

export const AIR_MIN_SPEED = 16.5;       // ~60 km/h minimum speed off sharp drops
export const AIR_MIN_DROP_GAP = 0.28;    // Minimum 28cm true drop under chassis
export const AIR_CREST_MIN_SPEED = 19.0; // ~68 km/h minimum off smooth hill crests
export const AIR_CREST_MIN_VY = 2.2;     // Strong upward tangent velocity required
export const AIR_CREST_BREAK_DV = 2.6;   // Downward slope break required at crest
export const AIR_RELAUNCH_COOLDOWN = 0.30;

// 5-speed automatic gearbox speed bands (m/s) spanning cleanly up to 119 km/h (33.06 m/s)
export const GEAR_THRESHOLDS = [0, 7.2, 13.4, 19.4, 25.0, MAX_SPEED_MS];
const GEAR_TORQUE_MULT = [1.0, 1.38, 1.10, 0.90, 0.76, 0.68]; // index 0 = R, 1..5 = forward gears
const GEAR_ENGINE_BRAKE = [0, 3.6, 2.7, 2.0, 1.5, 1.15];

// Physical surface library (grip mu, rolling resistance, lateral damping scale, dust scale)
export const SURFACE_PROPS = {
  road:   { mu: 1.00, roll: 0.015, latGrip: 5.8,  topMult: 1.00, rough: 0.58, wheelSpinBase: 0.0, dustColor: [0.76, 0.67, 0.52] },
  gravel: { mu: 0.79, roll: 0.028, latGrip: 3.45, topMult: 0.86, rough: 0.90, wheelSpinBase: 0.14, dustColor: [0.68, 0.63, 0.56] },
  grass:  { mu: 0.74, roll: 0.042, latGrip: 3.6,  topMult: 0.78, rough: 0.86, wheelSpinBase: 0.08, dustColor: [0.54, 0.52, 0.36] },
  mud:    { mu: 0.48, roll: 0.075, latGrip: 2.05, topMult: 0.64, rough: 1.05, wheelSpinBase: 0.46, dustColor: [0.34, 0.26, 0.18] },
  rocky:  { mu: 0.76, roll: 0.048, latGrip: 3.3,  topMult: 0.72, rough: 1.24, wheelSpinBase: 0.16, dustColor: [0.52, 0.50, 0.48] },
  snow:   { mu: 0.46, roll: 0.046, latGrip: 1.9,  topMult: 0.66, rough: 0.74, wheelSpinBase: 0.34, dustColor: [0.93, 0.95, 0.99] },
};

const MAX_SUB_DT = 1 / 60;
const MAX_SUBSTEPS = 4;

// Zero-allocation spatial hash grid for O(1) obstacle collision lookup on hyper-dense forests
const _obsQueryBuf = [];
const _obsGridCache = new WeakMap();

export function buildObstacleGrid(obstacles, cellSize = 18) {
  const cells = new Map();
  let maxRad = 1.5;
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    if (!o) continue;
    const isArr = Array.isArray(o);
    const ox = isArr ? o[0] : o.x;
    const oz = isArr ? o[1] : o.z;
    const oRad = isArr ? o[2] : (o.r || 0.8);
    if (oRad > maxRad) maxRad = oRad;
    const gx = Math.floor(ox / cellSize);
    const gz = Math.floor(oz / cellSize);
    const key = gx * 73856093 ^ gz * 19349663;
    let bucket = cells.get(key);
    if (!bucket) {
      bucket = [];
      cells.set(key, bucket);
    }
    bucket.push(o);
  }
  return { cellSize, maxRad: Math.min(maxRad, 16), cells, length: obstacles.length };
}

function getCachedObstacleGrid(obstacles) {
  let g = _obsGridCache.get(obstacles);
  if (!g || g.length !== obstacles.length) {
    g = buildObstacleGrid(obstacles, 18);
    _obsGridCache.set(obstacles, g);
  }
  return g;
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

/**
 * Resolves the active physical driving surface string using query hooks (with backwards-compatible defaults).
 */
export function resolveSurface(query, x, z, y) {
  if (query.surfaceAt) {
    const s = query.surfaceAt(x, z, y);
    if (s && SURFACE_PROPS[s]) return s;
  }
  if (query.snowAt && query.snowAt(x, z, y)) return 'snow';
  if (query.mudAt && query.mudAt(x, z, y)) return 'mud';
  if (query.gravelAt && query.gravelAt(x, z, y)) return 'gravel';
  if (query.onRoadAt && query.onRoadAt(x, z)) return 'road';
  if (query.rockyAt && query.rockyAt(x, z) > 0.35) return 'rocky';
  return 'grass';
}

/**
 * Pure depth-based hydrodynamic model:
 * - Shallow (< 0.36m): preserves speed & throws dramatic directional spray sheets.
 * - Hub-deep (0.36m - 0.72m): progressive bow-wave drag & mild grip softening.
 * - Deep (>= 0.72m): strong quadratic v^2 hydrodynamic drag & traction loss while keeping 4x4 crawl escape.
 */
export const DEEP_WATER_THRESHOLD = 0.36;

export function computeWaterPhysics(waterDepth = 0, absSpeed = 0) {
  const depth = Math.max(0, waterDepth);
  if (depth <= 0.04) {
    return {
      wet: false,
      inDeep: false,
      submerge: 0,
      deepRatio: 0,
      muMult: 1.0,
      engineMult: 1.0,
      topSpeedCap: Infinity,
      rollResistAdd: 0,
      hydroDragDecel: 0,
      splashIntensity: 0,
    };
  }
  const submerge = clamp(depth / (WHEEL_RADIUS * 2.0), 0, 1.5);
  const inDeep = depth >= DEEP_WATER_THRESHOLD;
  const wadeRatio = clamp((depth - DEEP_WATER_THRESHOLD) / 0.42, 0, 1);
  const deepRatio = clamp((depth - 0.62) / 0.48, 0, 1);
  const wadeCurve = wadeRatio * wadeRatio;
  const deepCurve = deepRatio * deepRatio;

  const muMult = 1.0 - 0.05 * clamp(depth / 0.30, 0, 1) - 0.08 * wadeCurve - 0.05 * deepCurve;
  const engineMult = 1.0 - 0.01 * clamp(depth / 0.36, 0, 1) - 0.02 * wadeCurve - 0.02 * deepCurve;
  // Exact 30% steady top-speed decrease in deep water so accelerating cuts smoothly through ponds/rivers
  const deepCutFrac = clamp((depth - DEEP_WATER_THRESHOLD) / 0.44, 0, 1);
  const topSpeedCap = inDeep ? MAX_SPEED_MS * (1.0 - 0.30 * deepCutFrac) : MAX_SPEED_MS;
  const rollResistAdd = 0.012 * clamp(depth / 0.30, 0, 1) + 0.014 * wadeCurve + 0.012 * deepCurve;
  const hydroCd = 0.0022 * clamp(depth / 0.35, 0, 1) + 0.0018 * wadeCurve + 0.0016 * deepCurve;
  const hydroDragDecel = hydroCd * absSpeed * absSpeed;

  const spdNorm = clamp(absSpeed / 10.0, 0, 2.2);
  const splashIntensity = clamp(
    (0.32 + spdNorm * spdNorm * 1.05) * (0.52 + clamp(depth / 0.38, 0, 1.25)),
    0,
    2.5
  );

  return {
    wet: true,
    inDeep,
    submerge,
    deepRatio,
    muMult: clamp(muMult, 0.82, 1.0),
    engineMult: clamp(engineMult, 0.94, 1.0),
    topSpeedCap,
    rollResistAdd,
    hydroDragDecel,
    splashIntensity,
  };
}

/**
 * Parabolic diesel-turbo engine torque curve peaking in mid-range RPM (0.50 - 0.72).
 */
export function computeEngineTorqueCurve(rpm) {
  const r = clamp(rpm, 0.1, 1.08);
  const peakOffset = (r - 0.58) / 0.52;
  return clamp(1.10 - peakOffset * peakOffset * 0.42, 0.58, 1.12);
}

/**
 * Simplified Pacejka lateral grip factor given tire slip angle (radians).
 * Peaks smoothly near 0.17 rad (~10 deg), then tapers gently for controllable drifts.
 */
export function computeTireLateralFactor(slipAngleAbs) {
  const peak = 0.18;
  if (slipAngleAbs <= peak) {
    const t = slipAngleAbs / peak;
    return Math.sin(t * Math.PI * 0.5);
  }
  const over = clamp((slipAngleAbs - peak) / 0.55, 0, 1);
  return 1.0 - over * 0.32;
}

export function createVehicleState(x = 0, z = 124, y = 0, heading = 0) {
  return {
    x,
    z,
    y,
    a: heading,
    vx: 0,
    vz: 0,
    vy: 0,
    v: 0,
    yawRate: 0,
    st: 0,
    pitch: 0,
    roll: 0,
    pitchVel: 0,
    rollVel: 0,
    sus: 0,
    susV: 0,
    airborne: false,
    airTime: 0,
    airCooldown: 0,
    landGripRecover: 1.0,
    wheelSpin: 0,
    wheelSlip: 0,
    wheelY: { FL: 0, FR: 0, RL: 0, RR: 0 },
    wheelVelY: { FL: 0, FR: 0, RL: 0, RR: 0 },
    wheelComp: { FL: 0, FR: 0, RL: 0, RR: 0 },
    wheelGround: { FL: y, FR: y, RL: y, RR: y },
    wheelDepth: { FL: 0, FR: 0, RL: 0, RR: 0 },
    frontWeightRatio: 0.5,
    brakePressure: 0,
    gear: 1,
    rpm: 0.18,
    shiftTimer: 0,
    lowRange: false,
    diffLock: 0,
    surface: 'road',
    slipAngle: 0,
    drifting: false,
    antX: 0,
    antZ: 0,
    antVX: 0,
    antVZ: 0,
    slip: 0,
    longAccel: 0,
    latAccel: 0,
    landingImpact: 0,
    collisionImpact: 0,
    collisionX: 0,
    collisionZ: 0,
    waterSplash: 0,
    waterDepth: 0,
    wasInDeepWater: false,
    waterEntryImpact: 0,
    waterEntryLag: 0,
    dustAmount: 0,
    braking: false,
    reversing: false,
    throttle: false,
    hitStun: 0,
    slopeSin: 0,
    groundNormY: 1,
    carDamage: 0,
    damageSide: 0,
    zoneDamage: { front: 0, rear: 0, left: 0, right: 0 },
    lastHitZone: 'front',
    lastHitLocalX: 0,
    lastHitLocalZ: 0,
    lastHitDirX: 0,
    lastHitDirZ: 0,
    collisionZone: 'front',
    hitEvents: [],
    crashEvents: [],
  };
}

function updateGearbox(s, fwdSpeed, gas, brk, sinFwd, waterDeep, dt) {
  if (s.shiftTimer > 0) {
    s.shiftTimer = Math.max(0, s.shiftTimer - dt);
  }
  const absFwd = Math.abs(fwdSpeed);

  // Engage automatic 4x4 low-range crawler assist when climbing steep grades or wading deep water
  s.lowRange = (sinFwd > 0.16 || waterDeep > 0.42) && absFwd < 13.5;

  if (brk && fwdSpeed <= 0.4) {
    s.gear = -1;
    const revFrac = clamp(absFwd / 11.0, 0, 1);
    const wantRpm = clamp(0.22 + revFrac * 0.68 + (brk ? 0.10 : 0), 0.18, 1.0);
    s.rpm += (wantRpm - s.rpm) * (1 - Math.exp(-dt * 12));
    return;
  }

  // Ensure positive gear when moving forward
  if (s.gear < 1) s.gear = 1;

  // Hysteresis prevents rapid gear hunting on hills
  const upSpeed = GEAR_THRESHOLDS[s.gear];
  const downSpeed = s.gear > 1 ? GEAR_THRESHOLDS[s.gear - 1] * 0.80 : -1;

  if (s.gear < 5 && fwdSpeed > upSpeed + 0.6 && s.shiftTimer <= 0) {
    s.gear += 1;
    s.shiftTimer = 0.095;
  } else if (s.gear > 1 && fwdSpeed < downSpeed && s.shiftTimer <= 0) {
    s.gear -= 1;
    s.shiftTimer = 0.065;
  }

  const gLo = GEAR_THRESHOLDS[s.gear - 1];
  const gHi = GEAR_THRESHOLDS[s.gear];
  const frac = clamp((absFwd - gLo) / Math.max(1.5, gHi - gLo), 0, 1.05);
  const loadBonus = gas ? 0.14 + Math.max(0, sinFwd) * 0.18 : -0.05;
  const wantRpm = clamp(0.20 + frac * 0.72 + loadBonus, 0.16, 1.0);
  s.rpm += (wantRpm - s.rpm) * (1 - Math.exp(-dt * 11));
}

function stepSingle(s, input, query, dt) {
  const { gas = 0, brk = 0, steerTarget = 0 } = input;
  const prevVx = s.vx;
  const prevVz = s.vz;
  const prevA = s.a;

  // Speed-sensitive steering response & smooth gradual recentering
  const targetClamped = clamp(steerTarget, -1, 1);
  const isReturning = Math.abs(targetClamped) < Math.abs(s.st);
  const steerRate = isReturning ? 11.5 : 8.8;
  s.st += (targetClamped - s.st) * (1 - Math.exp(-dt * steerRate));

  const fx0 = Math.sin(s.a);
  const fz0 = -Math.cos(s.a);
  const rx0 = -fz0;
  const rz0 = fx0;

  let fwdSpeed = s.vx * fx0 + s.vz * fz0;
  let latSpeed = s.vx * rx0 + s.vz * rz0;

  // Sample exact 4-corner wheel contact heights & per-wheel water submergence independently
  const wGrounds = {};
  let sumG = 0;
  let sumWheelDepth = 0;
  let maxCornerG = -1e9;
  for (const key of ['FL', 'FR', 'RL', 'RR']) {
    const off = WHEEL_OFFSETS[key];
    const wx = s.x + rx0 * off.right + fx0 * off.fwd;
    const wz = s.z + rz0 * off.right + fz0 * off.fwd;
    const wg = query.groundAt(wx, wz);
    wGrounds[key] = wg;
    s.wheelGround[key] = wg;
    sumG += wg;
    if (wg > maxCornerG) maxCornerG = wg;

    let wd = 0;
    if (query.waterSurfaceAt) {
      wd = clamp(query.waterSurfaceAt(wx, wz) - wg, 0, 1.5);
    } else if (query.waterDepthAt) {
      wd = clamp(query.waterDepthAt(wx, wz), 0, 1.5);
    } else if (query.waterAt && query.waterAt(wx, wz)) {
      wd = 0.55;
    }
    if (s.wheelDepth) s.wheelDepth[key] = wd;
    sumWheelDepth += wd;
  }
  const avgGround = sumG * 0.25;
  const centerGround = query.groundAt(s.x, s.z);
  const supportGround = Math.max(centerGround, avgGround, maxCornerG - 0.36);

  // Surface & water sampling (check road FIRST so flooded/ford roads never trigger a sudden slam!)
  const surfaceName = resolveSurface(query, s.x, s.z, s.y);
  const surf = SURFACE_PROPS[surfaceName];
  s.surface = surfaceName;
  const road = surfaceName === 'road';
  const centerWaterDepth = query.waterSurfaceAt
    ? clamp(query.waterSurfaceAt(s.x, s.z) - centerGround, 0, 1.5)
    : query.waterDepthAt
      ? query.waterDepthAt(s.x, s.z)
      : query.waterAt(s.x, s.z)
        ? 0.55
        : 0;
  const waterDepth = Math.max(centerWaterDepth, sumWheelDepth * 0.25);
  s.waterDepth = waterDepth;
  const inDeepWater = !road && waterDepth >= DEEP_WATER_THRESHOLD;
  if (!s.wasInDeepWater && inDeepWater) {
    const hitSpeed = Math.abs(fwdSpeed);
    if (hitSpeed > 1.8) {
      const depthFactor = clamp((waterDepth - DEEP_WATER_THRESHOLD) / 0.64, 0.28, 1.0);
      // Instant speed drop proportional to entry hit force and water depth (off-road ponds/deep rivers ONLY)
      const entryCut = clamp((hitSpeed / 22.0) * (0.30 + 0.36 * depthFactor), 0.14, 0.62);
      fwdSpeed *= 1.0 - entryCut;
      latSpeed *= 1.0 - entryCut * 0.65;
      const impactPow = clamp((hitSpeed / 16.0) * (0.45 + 0.55 * depthFactor), 0.0, 1.8);
      s.waterEntryImpact = Math.max(s.waterEntryImpact, impactPow);
      s.waterEntryLag = Math.max(s.waterEntryLag, clamp((hitSpeed / 16.0) * (0.50 + 0.62 * depthFactor), 0.35, 1.25));
      s.pitchVel -= clamp(hitSpeed * 0.075 * depthFactor, 0, 1.15);
      s.susV -= clamp(hitSpeed * 0.11 * depthFactor, 0, 1.25);
    }
  }
  s.wasInDeepWater = inDeepWater;
  if (s.waterEntryLag > 0) {
    s.waterEntryLag = Math.max(0, road ? s.waterEntryLag - dt * 4.0 : s.waterEntryLag - dt);
  }
  const effectiveDepth = road ? Math.min(waterDepth, 0.28) : waterDepth;
  const waterInfo = computeWaterPhysics(effectiveDepth, Math.abs(fwdSpeed));
  const wet = waterDepth > 0.04;
  const rocky = query.rockyAt ? query.rockyAt(s.x, s.z) : (surfaceName === 'rocky' ? 0.8 : 0);

  // True 3D terrain slope angles & normal
  const frontG = (wGrounds.FL + wGrounds.FR) * 0.5;
  const rearG = (wGrounds.RL + wGrounds.RR) * 0.5;
  const leftG = (wGrounds.FL + wGrounds.RL) * 0.5;
  const rightG = (wGrounds.FR + wGrounds.RR) * 0.5;
  const dhFwd = frontG - rearG;
  const dhRight = rightG - leftG;
  const slopeFwdLen = Math.hypot(WHEELBASE, dhFwd);
  const slopeRightLen = Math.hypot(TRACK_WIDTH, dhRight);
  const sinFwd = dhFwd / slopeFwdLen;
  const sinRight = dhRight / slopeRightLen;
  const sinTotal = Math.min(0.95, Math.hypot(sinFwd, sinRight));
  const cosNormal = Math.sqrt(Math.max(0.08, 1 - sinTotal * sinTotal));
  s.slopeSin = sinFwd;
  s.groundNormY = cosNormal;

  // Dynamic weight transfer (normal load shift under acceleration/braking)
  const rawFrontRatio = clamp(0.50 - (s.longAccel * CG_HEIGHT) / (WHEELBASE * PHYS_G) * 0.65, 0.30, 0.72);
  s.frontWeightRatio += (rawFrontRatio - s.frontWeightRatio) * (1 - Math.exp(-dt * 14));

  // Progressive grip recovery after airborne touchdown
  if (s.landGripRecover < 1.0 && !s.airborne) {
    s.landGripRecover = Math.min(1.0, s.landGripRecover + dt * 3.1);
  }

  // Surface grip & buoyancy-adjusted traction (scaled by stage gripScale)
  const stageGripScale = clamp(query.gripScale !== undefined ? query.gripScale : 1.0, 0.65, 1.15);
  const stageMudDrag = clamp(query.mudDrag !== undefined ? query.mudDrag : 1.0, 0.80, 1.80);
  const baseMu = surf.mu * stageGripScale;
  const surfaceMu = baseMu * waterInfo.muMult * s.landGripRecover;
  const buoyancyLoad = 1.0 - waterInfo.deepRatio * 0.16;
  const tractionFactor = clamp(surfaceMu * (0.35 + 0.65 * cosNormal) * buoyancyLoad, 0.22, 1.05);

  // Automatic 4x4 differential lock ratio increases on loose surfaces, deep water, and steep climbs
  const wantDiffLock = (surfaceName === 'mud' || surfaceName === 'snow' || waterInfo.deepRatio > 0.2 || sinFwd > 0.2) ? 0.85 : 0.25;
  s.diffLock += (wantDiffLock - s.diffLock) * (1 - Math.exp(-dt * 6));

  const wasAirborne = s.airborne;
  s.airCooldown = Math.max(0, (s.airCooldown || 0) - dt);
  if (s.y - supportGround > 0.55 && s.vy > -2.5 && s.airCooldown <= 0) {
    s.airborne = true;
    s.airTime += dt;
  }

  // Progressive brake pressure while pressed; IMMEDIATE release when brake button is released!
  if (brk) {
    s.brakePressure = Math.min(1.0, s.brakePressure + dt * 5.8);
  } else {
    s.brakePressure = 0.0;
  }

  let appliedLongAccel = 0;
  let wheelSpinExtra = 0;

  if (!s.airborne) {
    // Update 5-speed gearbox & engine RPM
    updateGearbox(s, fwdSpeed, gas, brk, sinFwd, waterDepth, dt);

    const terrainTop = road
      ? MAX_SPEED_MS
      : Math.min(MAX_SPEED_MS, MAX_SPEED_MS * surf.topMult);
    // In off-road deep water, accelerating cuts smoothly through at 70% of surface top speed (30% reduction)
    const deepCutFrac = (!road && waterInfo.inDeep) ? clamp((waterDepth - DEEP_WATER_THRESHOLD) / 0.44, 0, 1) : 0;
    const deepTopCap = (!road && waterInfo.inDeep) ? terrainTop * (1.0 - 0.30 * deepCutFrac) : terrainTop;
    const topSpeed = Math.min(terrainTop, deepTopCap, waterInfo.topSpeedCap);

    // Aerodynamic quadratic drag: F_d = 0.5 * rho * Cd*A * v^2  =>  a_d = F_d / m
    const aeroDragDecel = (0.5 * AIR_DENSITY * AERO_CD_AREA * fwdSpeed * fwdSpeed) / VEHICLE_MASS;

    // 4x4 engine & torque delivery (strong enough to comfortably reach 119 km/h on flat road!)
    const baseEngine = road ? 15.8 : surfaceName === 'snow' ? 12.6 : surfaceName === 'mud' ? 12.2 : 14.4;
    const rawEngine = baseEngine * waterInfo.engineMult;
    const gearMult = s.gear > 0 ? GEAR_TORQUE_MULT[s.gear] : GEAR_TORQUE_MULT[0];
    const lowGearBoost = s.lowRange
      ? 1.0 + (1.0 - clamp(Math.abs(fwdSpeed) / 13.5, 0, 1)) * 0.62
      : (fwdSpeed < 10.5 ? 1.0 + (1.0 - clamp(fwdSpeed / 10.5, 0, 1)) * 0.42 : 1.0);
    // Subtle clutch-lift dip during automatic upshift (never stalls momentum)
    const shiftMult = s.shiftTimer > 0 ? 0.68 : 1.0;

    if (gas && s.hitStun <= 0) {
      const speedRatio = clamp(fwdSpeed / topSpeed, -0.5, 1.0);
      const rpmTorque = computeEngineTorqueCurve(s.rpm);
      // Progressive high-gear taper near top speed so acceleration meets 119 km/h decisively and smoothly
      const topTaper = speedRatio > 0.80 ? clamp(1 - (speedRatio - 0.80) / 0.28, 0.36, 1.0) : 1.0;
      const climbTraction = sinFwd > 0.14 && sinFwd < 0.58
        ? Math.max(tractionFactor, 0.86)
        : tractionFactor;
      let driveAccel = rawEngine * gearMult * 0.92 * lowGearBoost * rpmTorque * topTaper * shiftMult * climbTraction;
      if (s.waterEntryLag > 0) {
        driveAccel *= 1.0 - clamp(s.waterEntryLag * 0.88, 0, 0.82);
      }

      // Extra low-traction wheel spin in mud, snow, gravel & steep loose climbs
      if (surf.wheelSpinBase > 0 && fwdSpeed < topSpeed * 0.75) {
        wheelSpinExtra += surf.wheelSpinBase * (6.5 + (1 - tractionFactor) * 8.0);
      }

      // Near-vertical cliff stall limit (> ~36 deg)
      if (sinFwd > 0.58) {
        const cliffFactor = clamp(1 - (sinFwd - 0.58) / 0.16, 0.05, 1.0);
        driveAccel *= cliffFactor;
        wheelSpinExtra += (1 - cliffFactor) * 14.0;
      }

      // Hard physical engine governor at configured topSpeed (119 km/h on flat roads)
      if (fwdSpeed >= topSpeed && driveAccel > 0) {
        driveAccel = Math.max(0, Math.min(driveAccel, aeroDragDecel + fwdSpeed * surf.roll));
      }
      fwdSpeed += driveAccel * dt;
      appliedLongAccel += driveAccel;
    }

    s.braking = !!(brk && fwdSpeed > 0.5);
    s.reversing = !!(brk && fwdSpeed <= 0.5);

    if (brk) {
      if (fwdSpeed > 0.5) {
        // Progressive brake force (front 62% / rear 38% weighted dynamically by frontWeightRatio)
        const maxBrake = (surfaceName === 'snow' ? 11.5 : surfaceName === 'mud' ? 12.2 : road ? 22.8 : 17.8) * waterInfo.muMult;
        const gripWeight = 0.45 + 0.55 * cosNormal;
        const effBias = 0.82 + 0.36 * s.frontWeightRatio;
        const bDecel = maxBrake * (0.78 + 0.22 * s.brakePressure) * gripWeight * effBias * s.landGripRecover;
        fwdSpeed = Math.max(0, fwdSpeed - bDecel * dt);
        appliedLongAccel -= bDecel;
      } else if (fwdSpeed > -10.5) {
        // Strong 4x4 low-range reverse torque to back out of ravines/riverbanks
        const revAccel = 11.8 * Math.max(tractionFactor, 0.82) * (0.85 + 0.15 * s.brakePressure);
        fwdSpeed -= revAccel * dt;
        appliedLongAccel -= revAccel;
      }
    }

    // True projected gravity force along forward & lateral slope axes
    const slopePullFwd = GRAVITY * sinFwd * (sinFwd > 0 ? 1.05 : 0.72);
    const slopePullLat = GRAVITY * sinRight * 0.48;

    // Surface rolling resistance (kept realistic so road hits 119 km/h cleanly while mud drags heavily)
    const mudMult = surfaceName === 'mud' ? stageMudDrag : 1.0;
    const baseRoll = road ? 0.068 : rocky > 0.35 ? 0.28 : (0.14 + surf.roll * 2.1 * mudMult);
    const rollResist = baseRoll + waterInfo.rollResistAdd;

    // Natural gear engine braking when off throttle (stronger downhill & in lower gears)
    let engineBrake = 0;
    if (!gas && Math.abs(fwdSpeed) > 0.2) {
      const gBrake = s.gear > 0 ? GEAR_ENGINE_BRAKE[s.gear] : 1.8;
      if (sinFwd < -0.14) {
        engineBrake = Math.sign(fwdSpeed) * Math.min(5.2, Math.abs(fwdSpeed) * 0.24 + gBrake * 0.35);
      } else if (!brk) {
        // Smooth natural coasting (never an abrupt artificial stop!)
        const coastRate = Math.min(2.6, Math.abs(fwdSpeed) * 0.16 + gBrake * 0.32);
        engineBrake = Math.sign(fwdSpeed) * coastRate;
        appliedLongAccel -= engineBrake * 0.42;
      }
    }

    const hydroDrag = Math.sign(fwdSpeed) * waterInfo.hydroDragDecel;
    const aeroTerm = Math.sign(fwdSpeed) * aeroDragDecel;
    fwdSpeed -= (slopePullFwd + fwdSpeed * rollResist + engineBrake + hydroDrag + aeroTerm) * dt;

    // Hard speed cap: 119 km/h (33.056 m/s) on road; keeps off-road downhill speed physically controlled (<= 28.5 m/s)
    const downhillCap = road ? MAX_SPEED_MS : 28.5;
    fwdSpeed = clamp(fwdSpeed, -11.0, downhillCap);

    // Side-slope gravity pulls tires laterally downhill on steep cross-slopes
    latSpeed -= slopePullLat * (1 - clamp(surfaceMu * 0.55, 0, 0.72)) * dt;

    // Compute real tire slip angle & drifting state
    const slipAngle = Math.atan2(latSpeed, Math.max(1.5, Math.abs(fwdSpeed)));
    s.slipAngle = slipAngle;
    const absSlipAngle = Math.abs(slipAngle);
    const pacejkaLat = computeTireLateralFactor(absSlipAngle);

    // Combined Pacejka-lite traction circle + rear-axle trail-brake/power oversteer feel
    const loadRatio = clamp(Math.abs(appliedLongAccel) / 26.0, 0, 0.42);
    const baseGrip = surf.latGrip * stageGripScale * waterInfo.muMult * s.landGripRecover;
    const grip = baseGrip * (0.45 + 0.55 * cosNormal) * (1 - loadRatio) * (0.58 + 0.42 * pacejkaLat);
    latSpeed *= Math.exp(-grip * dt);

    // Drifting detection (significant lateral slip at meaningful speed)
    s.drifting = Math.abs(fwdSpeed) > 6.5 && (absSlipAngle > 0.16 || Math.abs(latSpeed) > 2.4);

    // Speed-sensitive steering yaw authority (stable at 119 km/h, agile at low/mid speed)
    const steerSign = Math.abs(fwdSpeed) < 0.18 ? 0 : clamp(fwdSpeed / 2.2, -1, 1);
    const speedFalloff = 1 + Math.abs(fwdSpeed) / 36.0;
    const turnGain = 2.24 * (0.55 + 0.45 * cosNormal) * (0.72 + 0.28 * s.landGripRecover);
    const targetYawRate = (s.st * steerSign * turnGain) / speedFalloff;

    // Self-aligning countersteering recovery torque opposes excessive slip angle naturally
    const alignYaw = s.drifting ? -Math.sign(slipAngle) * Math.min(0.45, absSlipAngle * 0.55) : 0;
    const yawRate = targetYawRate + alignYaw * (1 - Math.abs(s.st) * 0.35);
    s.a += yawRate * dt;
    s.yawRate = (s.a - prevA) / Math.max(dt, 0.001);
  } else {
    s.braking = false;
    s.reversing = false;
    s.drifting = false;
    // Aerodynamic drag & subtle directional mid-air steering feel for smooth landings
    fwdSpeed *= Math.exp(-0.10 * dt);
    latSpeed *= Math.exp(-0.16 * dt);
    const airSteerScale = clamp(Math.abs(fwdSpeed) / 10, 0.25, 1) * Math.sign(fwdSpeed || 1);
    s.a += s.st * 0.44 * airSteerScale * dt;
    s.yawRate = (s.a - prevA) / Math.max(dt, 0.001);
  }

  const fx = Math.sin(s.a);
  const fz = -Math.cos(s.a);
  const rx = -fz;
  const rz = fx;
  s.vx = fx * fwdSpeed + rx * latSpeed;
  s.vz = fz * fwdSpeed + rz * latSpeed;
  s.v = fwdSpeed;

  // Longitudinal & lateral acceleration for weight transfer
  const dvx = (s.vx - prevVx) / Math.max(dt, 0.001);
  const dvz = (s.vz - prevVz) / Math.max(dt, 0.001);
  const measLong = dvx * fx + dvz * fz;
  const measLat = dvx * rx + dvz * rz;
  s.longAccel += (clamp(appliedLongAccel * 0.6 + measLong * 0.4, -28, 24) - s.longAccel) * (1 - Math.exp(-dt * 12));
  s.latAccel += (clamp(measLat, -24, 24) - s.latAccel) * (1 - Math.exp(-dt * 10));

  // Horizontal integration + world bounds
  let nx = clamp(s.x + s.vx * dt, -345, 345);
  let nz = clamp(s.z + s.vz * dt, -345, 345);

  // Swept vertical bounds prevent high-speed airborne falls from tunneling through tree crowns or rocks
  const nextAirY = s.airborne ? s.y + s.vy * dt - 0.5 * AIR_GRAVITY * dt * dt : s.y;
  const yLo = Math.min(s.y, nextAirY);
  const yHi = Math.max(s.y, nextAirY) + 2.15;

  // Material-aware inelastic Rounded-OBB collision & rigid-body solver (with O(1) spatial hash grid!)
  const obsList = query.obstacles;
  let candidates = obsList;
  if (obsList.length > 64) {
    const grid = query.obstacleGrid || getCachedObstacleGrid(obsList);
    if (grid) {
      _obsQueryBuf.length = 0;
      const gCell = grid.cellSize;
      // Pad reach to include wide airborne tree canopies + displaced rigid obstacles
      const queryReach = CAR_OBB_HALF_L + 3.2 + grid.maxRad;
      const gMinX = Math.floor((nx - queryReach) / gCell);
      const gMaxX = Math.floor((nx + queryReach) / gCell);
      const gMinZ = Math.floor((nz - queryReach) / gCell);
      const gMaxZ = Math.floor((nz + queryReach) / gCell);
      for (let gx = gMinX; gx <= gMaxX; gx++) {
        for (let gz = gMinZ; gz <= gMaxZ; gz++) {
          const bucket = grid.cells.get(gx * 73856093 ^ gz * 19349663);
          if (!bucket) continue;
          for (let bi = 0; bi < bucket.length; bi++) _obsQueryBuf.push(bucket[bi]);
        }
      }
      // Always include currently displaced rigid obstacles even if shoved out of their original cell
      if (query.activeCollapses && query.activeCollapses.length) {
        for (let ai = 0; ai < query.activeCollapses.length; ai++) {
          const ao = query.activeCollapses[ai];
          if (ao && _obsQueryBuf.indexOf(ao) === -1) _obsQueryBuf.push(ao);
        }
      }
      candidates = _obsQueryBuf;
    }
  }
  for (let i = 0; i < candidates.length; i++) {
    const o = candidates[i];
    if (!o) continue;
    const isArr = Array.isArray(o);
    if (!isArr && o.hitCooldown > 0) {
      o.hitCooldown = Math.max(0, o.hitCooldown - dt);
    }
    const oType = isArr ? 'rock' : (o.type || 'rock');
    const isTreeObs = oType === 'pine' || oType === 'spruce' || oType === 'broadleaf';
    // Every tree is permanently rigid and never breaks/falls away
    const isPermanent = !isArr && (!!o.permanent || isTreeObs);
    const isDisplaced = !isArr && !isPermanent && !!o.broken;

    // Displaced single obstacles keep colliding dynamically at their live shifted world coordinates!
    const ox = isArr ? o[0] : (o.curX !== undefined ? o.curX : o.x);
    const oz = isArr ? o[1] : (o.curZ !== undefined ? o.curZ : o.z);
    const oRad = isArr ? o[2] : o.r;
    const prevHp = isArr ? 1.0 : (o.hp !== undefined ? o.hp : 1.0);

    // Quick coarse radial early-out (widened for tree canopy envelope during airtime)
    const oBaseY = isArr
      ? query.groundAt(ox, oz)
      : (o.curGroundY !== undefined
          ? o.curGroundY
          : (o.h !== undefined ? o.h : (o.y !== undefined ? o.y : query.groundAt(ox, oz))));
    const oHeight = (!isArr && o.height !== undefined)
      ? o.height
      : isTreeObs
        ? Math.max(10.0, (o.sH || o.s || 1.5) * 9.5)
        : oType === 'cliff'
          ? 20.0
          : oType === 'temple'
            ? 10.5
            : oType === 'hut'
              ? 4.8
              : oType === 'terrace'
                ? 2.2
                : oType === 'rock'
                  ? Math.max(1.2, oRad * 1.45)
                  : oType === 'cairn'
                    ? 1.6
                    : oType === 'foliage'
                      ? 1.5
                      : oType === 'crate'
                        ? 1.4
                        : oType === 'post' || oType === 'fence' || oType === 'barrel'
                          ? 1.3
                          : Math.max(1.5, oRad * 1.45);
    const oTopY = oBaseY + oHeight;

    // Two-zone 3D tree collider: solid narrow trunk at road level + tapered canopy cone in the air
    let effRad = oRad;
    if (isTreeObs) {
      const canopyBaseY = oBaseY + Math.min(3.4, oHeight * 0.24);
      const canopyMaxR = Math.min(3.8, Math.max(oRad * 2.25, ((isArr ? 1.2 : (o.sW || o.s || 1.2)) * 2.2)));
      if (yLo >= canopyBaseY || (s.airborne && yHi > canopyBaseY + 0.55)) {
        const checkY = clamp(yLo, canopyBaseY, oTopY);
        const hFrac = clamp((checkY - canopyBaseY) / Math.max(1.0, oTopY - canopyBaseY), 0, 1);
        effRad = Math.max(oRad, canopyMaxR * (1.0 - 0.72 * hFrac));
      }
    }

    const dxCoarse = nx - ox;
    const dzCoarse = nz - oz;
    const maxReach = effRad + CAR_OBB_HALF_L + 0.15;
    if (dxCoarse * dxCoarse + dzCoarse * dzCoarse >= maxReach * maxReach) continue;

    // True 3D swept vertical clearance check
    if (yLo > oTopY + 0.15 || yHi < oBaseY + 0.12) {
      continue;
    }

    // Exact Rounded-OBB vs Circle distance in vehicle-local space (+right, +fwd)
    const ocX = ox - nx;
    const ocZ = oz - nz;
    const relRight = ocX * rx + ocZ * rz;
    const relFwd = ocX * fx + ocZ * fz;
    const clampedR = clamp(relRight, -CAR_OBB_INNER_W, CAR_OBB_INNER_W);
    const clampedF = clamp(relFwd, -CAR_OBB_INNER_L, CAR_OBB_INNER_L);
    const offR = relRight - clampedR;
    const offF = relFwd - clampedF;
    const minDist = effRad + CAR_OBB_CORNER_R;

    let coreDist;
    let nLocalR;
    let nLocalF;
    if (offR === 0 && offF === 0) {
      // Deeply enclosed inside inner core box: push out toward nearest OBB face / deterministic side
      const dR = CAR_OBB_INNER_W - Math.abs(relRight);
      const dF = CAR_OBB_INNER_L - Math.abs(relFwd);
      if (dR < dF) {
        nLocalR = relRight >= 0 ? -1 : 1;
        nLocalF = 0;
        coreDist = -dR;
      } else {
        nLocalR = 0;
        nLocalF = relFwd >= 0 ? -1 : 1;
        coreDist = -dF;
      }
    } else {
      const offSq = offR * offR + offF * offF;
      if (offSq >= minDist * minDist) continue;
      coreDist = Math.sqrt(offSq);
      // Normal pointing FROM obstacle TOWARD car in local space
      nLocalR = -offR / coreDist;
      nLocalF = -offF / coreDist;
    }

    const pen = minDist - coreDist;
    if (pen <= 0) continue;

    // Guarantee a clean non-zero outward horizontal deflection vector even if dropping dead-center
    let nmx = nLocalR * rx + nLocalF * fx;
    let nmz = nLocalR * rz + nLocalF * fz;
    if (Math.hypot(nmx, nmz) < 0.01) {
      const vLen = Math.hypot(s.vx, s.vz);
      nmx = vLen > 0.25 ? -s.vx / vLen : rx;
      nmz = vLen > 0.25 ? -s.vz / vLen : rz;
    }
    const hitX = ox + nmx * effRad;
    const hitZ = oz + nmz * effRad;
    const contactRight = clampedR - nLocalR * CAR_OBB_CORNER_R;
    const contactFwd = clampedF - nLocalF * CAR_OBB_CORNER_R;

    const vn = s.vx * nmx + s.vz * nmz;
    const fallImpact = (s.airborne && s.vy < -1.0) ? -s.vy * 1.9 : 0;
    const landedOnTop = s.airborne && s.vy < -1.0 && (s.y >= oTopY - 1.15 || vn >= 0);

    // Secondary rigid-body shove against an already-displaced single obstacle (never ghost through!)
    if (isDisplaced) {
      if (oType === 'foliage') continue;
      const shoveForce = Math.max(2.2, Math.hypot(s.vx, s.vz) * 0.85);
      // Keep car & displaced prop physically separated and apply tactile resistance
      const pushOut = Math.min(pen * 0.45, 0.35);
      nx += nmx * pushOut;
      nz += nmz * pushOut;
      if (vn < 0) {
        const vtX = s.vx - vn * nmx;
        const vtZ = s.vz - vn * nmz;
        s.vx = vtX * 0.86 + nmx * Math.max(0.6, -vn * 0.14);
        s.vz = vtZ * 0.86 + nmz * Math.max(0.6, -vn * 0.14);
      }
      if (o.hitCooldown <= 0) {
        o.hitCooldown = 0.20;
        const outDirX = vn < 0 ? -nmx : (Math.hypot(s.vx, s.vz) > 0.3 ? s.vx / Math.hypot(s.vx, s.vz) : fx);
        const outDirZ = vn < 0 ? -nmz : (Math.hypot(s.vx, s.vz) > 0.3 ? s.vz / Math.hypot(s.vx, s.vz) : fz);
        s.hitEvents.push({
          obstacle: o,
          type: oType,
          permanent: false,
          broken: true,
          shove: true,
          hp: 0,
          impact: shoveForce,
          dirX: outDirX,
          dirZ: outDirZ,
          hitX,
          hitZ,
          zone: classifyHitZone(contactRight, contactFwd, nLocalR, nLocalF, CAR_OBB_HALF_W, CAR_OBB_HALF_L),
          debrisColor: getMaterialProps(oType).debrisColor,
          debrisCount: 3,
          hardness: getMaterialProps(oType).hardness,
        });
      }
      continue;
    }

    if (vn < 0 || landedOnTop) {
      const horizImpact = vn < 0 ? -vn : 0;
      const impact = Math.hypot(horizImpact, fallImpact);
      const speedMag = Math.hypot(s.vx, s.vz, s.airborne ? s.vy : 0) || 0.001;
      const headOn = landedOnTop
        ? clamp(impact / speedMag, 0.60, 1)
        : clamp(impact / speedMag, 0, 1);

      if (!isArr && o.hitCooldown > 0) {
        // Hard rejection stays enforced during cooldown so the car can never clip into a permanent tree!
        if (isTreeObs || !landedOnTop || s.y < oTopY - 0.45) {
          nx += nmx * (pen + (isTreeObs ? 0.08 : 0));
          nz += nmz * (pen + (isTreeObs ? 0.08 : 0));
        }
        const vtX = s.vx - (vn < 0 ? vn : 0) * nmx;
        const vtZ = s.vz - (vn < 0 ? vn : 0) * nmz;
        const minOut = isTreeObs && s.airborne ? 4.5 : (isTreeObs ? 0.8 : 0.0);
        s.vx = vtX * 0.68 + nmx * minOut;
        s.vz = vtZ * 0.68 + nmz * minOut;
        if (isTreeObs && landedOnTop) {
          s.vy = Math.max(1.2, -s.vy * 0.18);
        }
        continue;
      }

      const rawRes = resolveMaterialImpact({ type: oType, impactSpeed: impact, headOn, prevHp: isPermanent ? 1.0 : prevHp });
      const res = isPermanent
        ? {
            ...rawRes,
            passThrough: false,
            brokenNow: false,
            damagedNow: impact >= Math.max(1.6, rawRes.mat.dentSpeed * 0.62),
            nextHp: 1.0,
            restitution: isTreeObs ? (s.airborne ? 0.46 : 0.18) : 0.04,
            normalKeep: 0.0,
            tangentKeep: headOn > 0.55 ? 0.42 : Math.max(0.48, rawRes.mat.tangentKeep * 0.78),
            carDamageAdd: Math.max(isTreeObs && landedOnTop ? 0.09 : 0, rawRes.carDamageAdd * (isTreeObs ? 1.05 : 0.85)),
            hitStun: impact > 3.2 ? Math.min(0.26, impact * 0.022) : 0,
          }
        : rawRes;
      const cross = fx * nmz - fz * nmx;
      const hitZone = classifyHitZone(contactRight, contactFwd, nLocalR, nLocalF, CAR_OBB_HALF_W, CAR_OBB_HALF_L);

      if (!isArr && !isPermanent) {
        o.hp = res.nextHp;
        if (res.brokenNow) o.broken = true;
        if (res.damagedNow || res.brokenNow || res.carDamageAdd > 0.005) {
          o.hitCooldown = 0.45;
        }
      } else if (!isArr && isPermanent && (res.damagedNow || res.carDamageAdd > 0.005)) {
        o.hitCooldown = 0.35;
      }

      const vnIn = vn < 0 ? vn : 0;
      const vtX = s.vx - vnIn * nmx;
      const vtZ = s.vz - vnIn * nmz;

      if (res.passThrough) {
        s.vx = vtX * res.tangentKeep + (vnIn * res.normalKeep) * nmx;
        s.vz = vtZ * res.tangentKeep + (vnIn * res.normalKeep) * nmz;
        if (landedOnTop) {
          s.vy = Math.max(-4.5, s.vy * res.normalKeep);
        }
      } else {
        if (landedOnTop && !isTreeObs && s.y >= oTopY - 0.55) {
          s.y = Math.max(s.y, oTopY + 0.04);
          s.vy = Math.max(1.2, -s.vy * 0.25);
          const bounceN = -vnIn * res.restitution;
          s.vx = vtX * res.tangentKeep + nmx * bounceN;
          s.vz = vtZ * res.tangentKeep + nmz * bounceN;
        } else if (isTreeObs) {
          // Permanent rigid tree: hard outward rejection outside exact 3D canopy/trunk envelope!
          nx += nmx * (pen + (s.airborne ? 0.22 : 0.06));
          nz += nmz * (pen + (s.airborne ? 0.22 : 0.06));
          const minDeflect = s.airborne ? clamp(impact * 0.52, 5.2, 13.5) : (impact > 4.0 ? clamp(impact * 0.22, 1.4, 4.8) : 0);
          const bounceN = Math.max(-vnIn * res.restitution, minDeflect);
          s.vx = vtX * res.tangentKeep + nmx * bounceN;
          s.vz = vtZ * res.tangentKeep + nmz * bounceN;
          if (s.airborne && s.vy < 0) {
            s.vy = Math.max(1.4, -s.vy * 0.22);
          }
        } else {
          nx += nmx * pen;
          nz += nmz * pen;
          const bounceN = -vnIn * res.restitution;
          s.vx = vtX * res.tangentKeep + nmx * bounceN;
          s.vz = vtZ * res.tangentKeep + nmz * bounceN;
        }
      }

      if (res.damagedNow || res.brokenNow || res.carDamageAdd > 0.005) {
        const hardAmt = 0.25 + 0.75 * res.mat.hardness;
        const pitchSign = contactFwd >= 0 ? -1 : 1;
        s.pitchVel += pitchSign * clamp(impact * 0.22 * hardAmt * (0.4 + 0.6 * headOn), 0, 2.8);
        s.rollVel += clamp(cross * impact * 0.14 * hardAmt, -2.0, 2.0);
        s.susV -= clamp(impact * 0.26 * hardAmt, 0, 2.2);
        if (headOn < 0.88 && impact > 1.8) {
          s.a += clamp(-cross * impact * 0.016 * hardAmt, -0.14, 0.14);
        }
        if (res.hitStun > 0) {
          s.hitStun = Math.max(s.hitStun, res.hitStun);
        }
        if (res.carDamageAdd > 0.005) {
          const dMult = query.damageMult !== undefined ? query.damageMult : 1.0;
          const dmgAdd = res.carDamageAdd * dMult;
          s.carDamage = clamp(s.carDamage + dmgAdd, 0, 1);
          s.damageSide = clamp(s.damageSide * 0.7 + cross * 0.6, -1, 1);
          if (s.zoneDamage) accumulateZoneDamage(s.zoneDamage, hitZone, dmgAdd);
        }
        if (oType !== 'foliage' && impact >= CRASH_PART_THRESHOLD) {
          const outDirX = vn < 0 ? -nmx : (Math.hypot(s.vx, s.vz) > 0.3 ? s.vx / Math.hypot(s.vx, s.vz) : fx);
          const outDirZ = vn < 0 ? -nmz : (Math.hypot(s.vx, s.vz) > 0.3 ? s.vz / Math.hypot(s.vx, s.vz) : fz);
          s.lastHitZone = hitZone;
          s.lastHitLocalX = contactRight;
          s.lastHitLocalZ = contactFwd;
          s.lastHitDirX = outDirX;
          s.lastHitDirZ = outDirZ;
          if (!s.crashEvents) s.crashEvents = [];
          s.crashEvents.push({
            zone: hitZone,
            impact,
            dirX: outDirX,
            dirZ: outDirZ,
            localRight: contactRight,
            localFwd: contactFwd,
            hitX,
            hitZ,
            type: oType,
            broken: res.brokenNow,
          });
        }
        if (impact > s.collisionImpact) {
          s.collisionImpact = impact;
          s.collisionX = hitX;
          s.collisionZ = hitZ;
          s.collisionZone = hitZone;
        }
      }
      if (!isArr && (res.brokenNow || res.damagedNow || (oType === 'cliff' && impact >= res.mat.dentSpeed))) {
        const outDirX = vn < 0 ? -nmx : (Math.hypot(s.vx, s.vz) > 0.3 ? s.vx / Math.hypot(s.vx, s.vz) : fx);
        const outDirZ = vn < 0 ? -nmz : (Math.hypot(s.vx, s.vz) > 0.3 ? s.vz / Math.hypot(s.vx, s.vz) : fz);
        s.hitEvents.push({
          obstacle: o,
          type: oType,
          permanent: isPermanent,
          broken: res.brokenNow,
          hp: res.nextHp,
          impact,
          dirX: outDirX,
          dirZ: outDirZ,
          hitX,
          hitZ,
          zone: hitZone,
          debrisColor: res.mat.debrisColor,
          debrisCount: isPermanent ? Math.max(3, Math.floor(res.mat.debrisCount * 0.5)) : res.mat.debrisCount,
          hardness: res.mat.hardness,
        });
      }
    } else if (isArr || isTreeObs || (!o.broken && oType !== 'foliage')) {
      nx += nmx * pen;
      nz += nmz * pen;
    }
  }
  s.x = nx;
  s.z = nz;

  // Resample exact 4-corner wheel contact heights at new position (pump/dump roads drive pitch naturally!)
  const nextCenterG = query.groundAt(s.x, s.z);
  const wHeights = {};
  let nextAvgG = 0;
  let nextMaxCornerG = -1e9;
  for (const key of ['FL', 'FR', 'RL', 'RR']) {
    const off = WHEEL_OFFSETS[key];
    const wx = s.x + rx * off.right + fx * off.fwd;
    const wz = s.z + rz * off.right + fz * off.fwd;
    const wg = query.groundAt(wx, wz);
    wHeights[key] = wg;
    s.wheelGround[key] = wg;
    nextAvgG += wg;
    if (wg > nextMaxCornerG) nextMaxCornerG = wg;
  }
  nextAvgG *= 0.25;
  const targetG = Math.max(nextCenterG, nextAvgG, nextMaxCornerG - 0.36);

  // Vertical dynamics: ballistic rally airtime & progressive landing grip recovery
  if (s.airborne) {
    s.vy -= AIR_GRAVITY * dt;
    s.y += s.vy * dt;
    s.airTime += dt;
    if (s.y <= targetG) {
      const impactV = Math.max(0, -s.vy);
      s.y = targetG;
      s.vy = 0;
      s.airborne = false;
      s.airCooldown = AIR_RELAUNCH_COOLDOWN;
      if (wasAirborne && impactV > 1.4) {
        s.landingImpact = Math.max(s.landingImpact, clamp(impactV / 8.8, 0, 1.5));
        s.susV -= clamp(impactV * 0.65, 0.5, 4.8);
        s.pitchVel += clamp(s.longAccel * 0.012, -0.45, 0.45);
        // Progressive grip recovery after heavy landing compression
        s.landGripRecover = clamp(1.0 - impactV * 0.042, 0.58, 0.92);
      }
      s.airTime = 0;
    }
  } else {
    const gVel = clamp((targetG - s.y) / Math.max(dt, 0.001), -18, 18);
    const ballisticY = s.y + s.vy * dt - 0.5 * AIR_GRAVITY * dt * dt;
    const dropGap = ballisticY - targetG;
    const absFwd = Math.abs(fwdSpeed);
    const canLaunch = s.airCooldown <= 0;
    const isSharpDrop =
      canLaunch &&
      dropGap > AIR_MIN_DROP_GAP &&
      absFwd >= AIR_MIN_SPEED &&
      s.vy > -10.5;
    const isFastCrest =
      canLaunch &&
      absFwd >= AIR_CREST_MIN_SPEED &&
      s.vy >= AIR_CREST_MIN_VY &&
      gVel < s.vy - AIR_CREST_BREAK_DV;
    if (isSharpDrop || isFastCrest) {
      s.airborne = true;
      s.airTime = dt;
      s.vy = clamp(s.vy * 0.96, -5.5, 10.5);
      s.y = Math.max(targetG, s.y + s.vy * dt);
    } else {
      const spdBumpGain = 0.052 + clamp(Math.abs(fwdSpeed) / 22.0, 0, 1.0) * 0.145;
      const surfaceRough = surf.rough;
      const rawJolt = clamp(gVel - s.vy, -14, 14);
      const vertJolt = Math.abs(rawJolt) < 0.22 ? 0 : rawJolt - Math.sign(rawJolt) * 0.22;
      s.susV -= clamp(vertJolt * spdBumpGain * surfaceRough, -2.6, 2.6);

      // Front/rear pump & dump pitch velocity from independent axle elevation changes
      const nextF = (wHeights.FL + wHeights.FR) * 0.5;
      const nextR = (wHeights.RL + wHeights.RR) * 0.5;
      const pitchDelta = (nextF - nextR) - (frontG - rearG);
      s.pitchVel += clamp(pitchDelta * Math.abs(fwdSpeed) * 0.068, -0.68, 0.68);

      s.vy += (gVel - s.vy) * (1 - Math.exp(-dt * 22));
      s.y = targetG;
    }
  }

  // Central sprung chassis coil-over spring-damper with asymmetric bump/rebound & bump-stop progression
  const susK = s.airborne ? 20 : 48;
  const isRebound = s.susV > 0;
  const absSusV = Math.abs(s.susV);
  const hiSpeedValve = absSusV > 0.75 ? Math.min(4.2, (absSusV - 0.75) * 2.8) : 0;
  const susBumpStop = Math.abs(s.sus) > 0.17 ? (Math.abs(s.sus) - 0.17) * -120 * Math.sign(s.sus) : 0;
  const susC = s.airborne ? 5.2 : (isRebound ? 12.8 : 9.0) + hiSpeedValve;
  const susTarget = s.airborne ? 0.16 : 0;
  s.susV += (susK * (susTarget - s.sus) + susBumpStop - susC * s.susV) * dt;
  s.sus = clamp(s.sus + s.susV * dt, -0.22, 0.28);

  // Target chassis pitch & roll from the 4 actual independent wheel contact patches
  const tFront = (wHeights.FL + wHeights.FR) * 0.5;
  const tRear = (wHeights.RL + wHeights.RR) * 0.5;
  const tLeft = (wHeights.FL + wHeights.RL) * 0.5;
  const tRight = (wHeights.FR + wHeights.RR) * 0.5;
  const terrainPitch = s.airborne
    ? clamp(s.vy * 0.032 + (gas ? 0.075 : 0) - (brk ? 0.095 : 0), -0.32, 0.32)
    : Math.atan2(tFront - tRear, WHEELBASE);
  const terrainRoll = s.airborne
    ? clamp(s.roll * 0.94 + s.st * 0.14, -0.26, 0.26)
    : Math.atan2(tRight - tLeft, TRACK_WIDTH);

  // Weight transfer torques: rear squat under gas, front dive under brake, natural body roll in turns
  const squatDivePitch = clamp(s.longAccel * 0.0072, -0.13, 0.105);
  const bodyRoll = clamp(
    s.st * clamp(Math.abs(fwdSpeed) / 14, 0, 1.2) * Math.sign(fwdSpeed || 1) * 0.105 + s.latAccel * 0.0036,
    -0.19,
    0.19
  );

  const wantPitch = terrainPitch + squatDivePitch;
  const wantRoll = terrainRoll + bodyRoll;

  s.pitchVel += (40 * (wantPitch - s.pitch) - 10.2 * s.pitchVel) * dt;
  s.rollVel += (38 * (wantRoll - s.roll) - 9.6 * s.rollVel) * dt;
  s.pitch = clamp(s.pitch + s.pitchVel * dt, -0.62, 0.62);
  s.roll = clamp(s.roll + s.rollVel * dt, -0.54, 0.54);

  // Independent 4-corner spring-damper wheel travel with HARD NON-PENETRATION GUARANTEE
  for (const key of ['FL', 'FR', 'RL', 'RR']) {
    const exactOffset = wHeights[key] - s.y;
    if (s.airborne) {
      const airDroop = clamp(-0.18, exactOffset, 0.12);
      const wv = (airDroop - s.wheelY[key]) * 18;
      s.wheelVelY[key] = wv;
      s.wheelY[key] += (airDroop - s.wheelY[key]) * (1 - Math.exp(-dt * 18));
      if (s.wheelY[key] < exactOffset) {
        s.wheelY[key] = exactOffset;
        s.wheelVelY[key] = 0;
      }
    } else {
      const clampedTarget = clamp(exactOffset, -0.36, 0.62);
      if (clampedTarget >= s.wheelY[key]) {
        // Instant upward compression prevents clipping into ridges/rocks/pump crests
        s.wheelVelY[key] = clamp((clampedTarget - s.wheelY[key]) / Math.max(dt, 0.001), 0, 8);
        s.wheelY[key] = clampedTarget;
      } else {
        // Spring-damper rebound droop into potholes, dumps & troughs
        const springF = (clampedTarget - s.wheelY[key]) * 165 - s.wheelVelY[key] * 18.5;
        s.wheelVelY[key] += springF * dt;
        s.wheelY[key] += s.wheelVelY[key] * dt;
        if (s.wheelY[key] < clampedTarget - 0.08) s.wheelY[key] = clampedTarget;
        if (s.wheelY[key] > exactOffset && Math.abs(s.wheelY[key] - clampedTarget) < 0.004) {
          s.wheelY[key] = clampedTarget;
          s.wheelVelY[key] = 0;
        }
      }
      // Absolute floor guarantee: world tire bottom >= exact ground mesh height
      if (s.y + s.wheelY[key] < wHeights[key]) {
        s.wheelY[key] = wHeights[key] - s.y;
        s.wheelVelY[key] = 0;
      }
    }
    s.wheelComp[key] = clamp(s.wheelY[key] / 0.28, -1, 1);
  }

  // Wheel rotation driven by speed + real slip/spin on mud, snow, gravel & steep climbs
  s.wheelSlip = wheelSpinExtra > 0.2 ? clamp(wheelSpinExtra / 10.0, 0, 1.0) : 0;
  s.wheelSpin += ((fwdSpeed + wheelSpinExtra * 0.35) / WHEEL_RADIUS) * dt;

  // Secondary spring for flexible rally roof whip antenna
  const antTargetX = clamp(-s.latAccel * 0.025 - s.st * Math.abs(fwdSpeed) * 0.012, -0.45, 0.45);
  const antTargetZ = clamp(-s.longAccel * 0.028 - fwdSpeed * 0.014, -0.65, 0.35);
  s.antVX += (140 * (antTargetX - s.antX) - 7.5 * s.antVX) * dt;
  s.antVZ += (140 * (antTargetZ - s.antZ) - 7.5 * s.antVZ) * dt;
  s.antX = clamp(s.antX + s.antVX * dt, -0.7, 0.7);
  s.antZ = clamp(s.antZ + s.antVZ * dt, -0.8, 0.55);

  // Surface-, speed- & wheel-spin-dependent slip, splash, and dust telemetry
  const spinSlip = s.wheelSlip * 0.85;
  s.slip = s.airborne
    ? 0
    : clamp(
        Math.abs(latSpeed) / 4.2 + spinSlip + (s.braking && Math.abs(fwdSpeed) > 5.5 ? 0.72 * s.brakePressure : 0),
        0,
        1.5
      );
  const entrySplashBoost = s.waterEntryImpact > 0.05 ? s.waterEntryImpact * 1.25 : 0;
  s.waterSplash = !s.airborne && wet
    ? clamp(waterInfo.splashIntensity + s.landingImpact * 1.15 + entrySplashBoost, 0, 2.5)
    : 0;
  const surfDustBoost = surfaceName === 'gravel' ? 1.18 : surfaceName === 'mud' ? 0.92 : surfaceName === 'road' ? 0.94 : 1.02;
  s.dustAmount =
    !s.airborne && !wet
      ? clamp((Math.abs(fwdSpeed) / 13) * surfDustBoost + s.slip * 0.95 + s.landingImpact * 1.4, 0, 2.2)
      : 0;
}

/**
 * Advances vehicle physics using fixed-timestep sub-steps for stable, frame-rate-independent
 * dynamics across desktop, mobile Android, and low-FPS devices.
 */
export function stepVehiclePhysics(s, input, query, dtRaw) {
  const dtTotal = Math.min(Math.max(dtRaw, 0), 0.066);
  s.landingImpact = 0;
  s.collisionImpact = 0;
  s.waterEntryImpact = 0;
  if (s.hitEvents) s.hitEvents.length = 0;
  else s.hitEvents = [];
  if (s.crashEvents) s.crashEvents.length = 0;
  else s.crashEvents = [];
  s.hitStun = Math.max(0, (s.hitStun || 0) - dtTotal);
  s.throttle = !!(input && input.gas) && s.hitStun <= 0;

  if (dtTotal <= 0) return s;

  const steps = Math.min(MAX_SUBSTEPS, Math.max(1, Math.ceil(dtTotal / MAX_SUB_DT)));
  const subDt = dtTotal / steps;
  for (let i = 0; i < steps; i++) {
    stepSingle(s, input, query, subDt);
  }
  return s;
}
