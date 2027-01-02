/**
 * Pure, deterministic 4-wheel rigid-body spring-damper suspension & vehicle dynamics solver.
 *
 * Feature 1 (Reference Code 1 step() solver mapped cleanly to Kashmir Rally's -Z-forward frame):
 * - True quaternion rigid body: M = 1200 kg, I = (1400, 1500, 600), g = 9.81 m/s^2.
 * - 8 fixed substeps per frame for rock-solid spring-damper stability on desktop & Android.
 * - Four independent coil-over wheel springs (k = 32000 N/m, bump stop = 150000 N/m past 0.30 m,
 *   damper = 3800 Ns/m, rest drop = 0.45 m) mounted at each vehicle's actual .glb wheel node coords.
 * - True airtime hangtime tracking (bestAirTime / lastAirTime), air resistance (-0.6 * |v| * v),
 *   and mid-air pitch/roll control torques.
 * - 8-corner body ground contact solver for hard landings, bottom-outs, and full 360-degree rollovers.
 * - Preserves existing surface/water physics, garage speed/power/armor upgrades, obstacle solver,
 *   small-stone pass-under (to be upgraded in Feature 2), gearbox/RPM, and odometer telemetry.
 */
import {
  resolveMaterialImpact,
  getMaterialProps,
  LARGE_ROCK_MIN_RADIUS,
  isDamageableObstacle,
} from './materialPhysics.js';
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

const DEFAULT_WHEEL_MOUNTS = {
  FL: { x: -0.98, y: 0.52, z: -1.18, front: true },
  FR: { x: 0.98, y: 0.52, z: -1.18, front: true },
  RL: { x: -0.98, y: 0.52, z: 1.16, front: false },
  RR: { x: 0.98, y: 0.52, z: 1.16, front: false },
};

const WHEEL_KEYS = ['FL', 'FR', 'RL', 'RR'];

// Heavy, planted 4x4 rigid-body constants (mapped from +X forward to Kashmir Rally -Z forward)
const VEHICLE_MASS = 3600;        // kg (heavy armored Himalayan 4x4 planted firmly to road)
const INERTIA_X = 4800;           // pitch around X (rock-solid heavy stability over crests)
const INERTIA_Y = 2900;           // yaw around Y (agile, silky-smooth rally turning)
const INERTIA_Z = 2400;           // roll around Z (resists tipping through fast sharp turns)
const PHYS_G = 16.5;              // m/s^2 (firm heavy road-hugging weight, kills floaty launch)
const SPRING_COMP_OFFSET = 0.9;   // m
const SPRING_K = 120000;          // N/m (weighted coil-over spring, REST_COMP = 0.12375 m)
const BUMP_COMP_LIMIT = 0.28;     // m
const BUMP_K = 165000;            // N/m
const DAMPER_BUMP = 14800;        // Ns/m, absorbs bumps softly without launching chassis upward
const DAMPER_REBOUND = 26000;     // Ns/m, critically overdamped rebound tracks dips & prevents hop
const ANTI_ROLL_K = 12800;        // N/m, flat planted cornering with subtle natural body roll
const COM_SHIFT_Z = 0.11;         // m, forward bias for crisp turn-in & squat/dive balance
const TIRE_CONTACT_H = 0.42;      // m, longitudinal pitch lever height below COM
const TIRE_ROLL_H = 0.23;         // m, low roll-center keeps high-speed turns flat & planted
const DRIVE_FRONT = 0.72;         // AWD rally torque split for instant smooth corner-exit drive
const DRIVE_REAR = 1.28;
const LONG_GRIP_USE = 0.20;       // preserve maximum lateral bite during full-throttle turns
const MAX_STEER_DEG = 50;
const MAX_STEER_RAD = (MAX_STEER_DEG * Math.PI) / 180; // 50 deg exact max front wheel lock
const TAN_MAX_STEER = Math.tan(MAX_STEER_RAD);
const MIN_TURN_DIAMETER_M = 11.0; // minimum turning circle diameter (m)
const MIN_TURN_RADIUS_M = MIN_TURN_DIAMETER_M * 0.5; // 5.5 m exact minimum turning radius
const STEER_SLEW_RATE = 16.0;     // rad/s visual wheel tracking for smoothed 50 deg steer input
const DEFAULT_TURN_RATE_MAX = 1.85; // rad/s (~106 deg/s crisp hard-turn authority up to 90 km/h)
const DEFAULT_BASE_GRIP = 28.0;     // rock-solid static tire-to-ground grip below drift limit
const DEFAULT_SLIDE_GRIP = 5.2;     // progressive kinetic slide grip above 90 km/h when friction breaks
const BRAKE_TAP_GRIP = 4.2;         // real-life weight-transfer rear breakaway on >=90 km/h brake tap
const MIN_DRIFT_SPEED_KMH = 90.0;   // hard zero-drift / zero-slide wall below 90 km/h
const MAX_SLIP_RAD = (45 * Math.PI) / 180; // soft drift slip cap at 45 deg
const WHEEL_DROP_MAX = 0.45;      // m (full droop in air)
const WHEEL_COMP_MAX = 0.4;       // m (max visual travel)
const AIR_DRAG_QUAD = 1.85;       // F += vel * (-1.85 * |vel|), scaled with heavy 3600kg mass
const DOWNFORCE_COEFF = 0.0175;   // m/s^2 per (m/s)^2 heavy aero suction keeps tires glued down
const DOWNFORCE_MAX_G = 15.0;     // max downward downforce acceleration (m/s^2)
const BODY_HIT_K = 185000;        // N/m
const BODY_HIT_C = 17500;         // Ns/m
const BODY_HIT_FRIC = 1800;       // Ns/m
const SUBSTEPS = 8;               // exact fixed substeps

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

// Exact rest equilibrium so tire bottoms sit squarely at ground y = 0 at spawn/rest
const REST_COMP = (VEHICLE_MASS * PHYS_G) / (4 * SPRING_K); // 0.12375 m exact
export const COM_LOCAL_Y = SPRING_COMP_OFFSET - REST_COMP;
const REST_DROP = WHEEL_DROP_MAX - REST_COMP;

const WHEEL_RADIUS = 0.45;
export const CAR_GROUND_CLEARANCE = 0.56; // undercarriage height above flat ground (m)
const MAX_SPEED_KMH = 119;
const MAX_SPEED_MS = MAX_SPEED_KMH / 3.6; // 33.0556 m/s exact

// 5-speed automatic gearbox speed bands (m/s) spanning cleanly up to 119 km/h (33.06 m/s)
const GEAR_THRESHOLDS = [0, 7.2, 13.4, 19.4, 25.0, MAX_SPEED_MS];

// Physical surface library (grip mu, rolling resistance, rough scale, dust color, lateral grip scale)
const SURFACE_PROPS = {
  road:   { mu: 1.05, latScale: 1.08, roll: 0.015, topMult: 1.00, rough: 0.58, wheelSpinBase: 0.0, dustColor: [0.76, 0.67, 0.52] },
  gravel: { mu: 0.74, latScale: 0.64, roll: 0.028, topMult: 0.86, rough: 0.90, wheelSpinBase: 0.14, dustColor: [0.68, 0.63, 0.56] },
  grass:  { mu: 0.78, latScale: 0.78, roll: 0.042, topMult: 0.78, rough: 0.86, wheelSpinBase: 0.08, dustColor: [0.54, 0.52, 0.36] },
  mud:    { mu: 0.50, latScale: 0.48, roll: 0.075, topMult: 0.64, rough: 1.05, wheelSpinBase: 0.46, dustColor: [0.34, 0.26, 0.18] },
  rocky:  { mu: 0.76, latScale: 0.72, roll: 0.048, topMult: 0.72, rough: 1.24, wheelSpinBase: 0.16, dustColor: [0.52, 0.50, 0.48] },
  snow:   { mu: 0.44, latScale: 0.40, roll: 0.046, topMult: 0.66, rough: 0.74, wheelSpinBase: 0.34, dustColor: [0.93, 0.95, 0.99] },
};

// 8-corner body collision box (mapped from Reference Code 1 x:±1.5, y:-0.15/0.85, z:±0.75)
const BODY_CORNERS = [];
for (const x of [-0.75, 0.75]) {
  for (const y of [-0.15, 0.85]) {
    for (const z of [-1.5, 1.5]) {
      BODY_CORNERS.push({ x, y, z });
    }
  }
}

// Zero-allocation spatial hash grid for O(1) obstacle collision lookup on hyper-dense forests
const _obsQueryBuf = [];
const _obsGridCache = new WeakMap();

// Preallocated math scratch vectors/quaternions (zero GC in 8-substep loop!)
const _up = { x: 0, y: 1, z: 0 };
const _fwd = { x: 0, y: 0, z: -1 };
const _right = { x: 1, y: 0, z: 0 };
const _F = { x: 0, y: 0, z: 0 };
const _T = { x: 0, y: 0, z: 0 };
const _wq = { x: 0, y: 0, z: 0 };
const _r = { x: 0, y: 0, z: 0 };
const _a = { x: 0, y: 0, z: 0 };
const _rc = { x: 0, y: 0, z: 0 };
const _v = { x: 0, y: 0, z: 0 };
const _n = { x: 0, y: 1, z: 0 };
const _wf = { x: 0, y: 0, z: -1 };
const _side = { x: 1, y: 0, z: 0 };
const _force = { x: 0, y: 0, z: 0 };
const _cross = { x: 0, y: 0, z: 0 };
const _tLocal = { x: 0, y: 0, z: 0 };
const _invQ = { x: 0, y: 0, z: 0, w: 1 };
const _dq = { x: 0, y: 0, z: 0, w: 1 };
const _tmpQ = { x: 0, y: 0, z: 0, w: 1 };

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function vSet(out, x, y, z) {
  out.x = x;
  out.y = y;
  out.z = z;
  return out;
}

function vCross(out, a, b) {
  const ax = a.x, ay = a.y, az = a.z;
  const bx = b.x, by = b.y, bz = b.z;
  out.x = ay * bz - az * by;
  out.y = az * bx - ax * bz;
  out.z = ax * by - ay * bx;
  return out;
}

function vDot(a, b) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function vNormalize(out) {
  const len = Math.hypot(out.x, out.y, out.z);
  if (len > 1e-8) {
    const inv = 1 / len;
    out.x *= inv;
    out.y *= inv;
    out.z *= inv;
  }
  return out;
}

function applyQuat(out, x, y, z, q) {
  const qx = q.x, qy = q.y, qz = q.z, qw = q.w;
  const ix = qw * x + qy * z - qz * y;
  const iy = qw * y + qz * x - qx * z;
  const iz = qw * z + qx * y - qy * x;
  const iw = -qx * x - qy * y - qz * z;
  out.x = ix * qw + iw * -qx + iy * -qz - iz * -qy;
  out.y = iy * qw + iw * -qy + iz * -qx - ix * -qz;
  out.z = iz * qw + iw * -qz + ix * -qy - iy * -qx;
  return out;
}

function qInvert(out, q) {
  out.x = -q.x;
  out.y = -q.y;
  out.z = -q.z;
  out.w = q.w;
  return out;
}

function qNormalize(q) {
  const len = Math.hypot(q.x, q.y, q.z, q.w);
  if (len > 1e-8) {
    const inv = 1 / len;
    q.x *= inv;
    q.y *= inv;
    q.z *= inv;
    q.w *= inv;
  } else {
    q.x = 0; q.y = 0; q.z = 0; q.w = 1;
  }
  return q;
}

function qSetFromAxisAngle(out, ax, ay, az, angle) {
  const half = angle * 0.5;
  const s = Math.sin(half);
  out.x = ax * s;
  out.y = ay * s;
  out.z = az * s;
  out.w = Math.cos(half);
  return out;
}

function qMul(out, a, b) {
  const ax = a.x, ay = a.y, az = a.z, aw = a.w;
  const bx = b.x, by = b.y, bz = b.z, bw = b.w;
  out.x = aw * bx + ax * bw + ay * bz - az * by;
  out.y = aw * by - ax * bz + ay * bw + az * bx;
  out.z = aw * bz + ax * by - ay * bx + az * bw;
  out.w = aw * bw - ax * bx - ay * by - az * bz;
  return out;
}

function rotateAroundUnitAxis(out, v, axis, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const d = vDot(axis, v);
  const cx = axis.y * v.z - axis.z * v.y;
  const cy = axis.z * v.x - axis.x * v.z;
  const cz = axis.x * v.y - axis.y * v.x;
  out.x = v.x * c + cx * s + axis.x * d * (1 - c);
  out.y = v.y * c + cy * s + axis.y * d * (1 - c);
  out.z = v.z * c + cz * s + axis.z * d * (1 - c);
  return out;
}

function headingToQuat(out, heading) {
  return qSetFromAxisAngle(out, 0, 1, 0, -heading);
}

function seedFromState(x, z, a, spd) {
  const s = Math.sin(x * 12.9898 + z * 78.233 + a * 37.719 + spd * 19.31) * 43758.5453;
  return s - Math.floor(s);
}

function writeSyncSnapshot(s) {
  s._syncX = s.x;
  s._syncY = s.y;
  s._syncZ = s.z;
  s._syncVx = s.vx;
  s._syncVy = s.vy;
  s._syncVz = s.vz;
  s._syncA = s.a;
  s._syncPitch = s.pitch;
  s._syncRoll = s.roll;
  s._syncAirPV = s.airPitchVel;
  s._syncAirRV = s.airRollVel;
  s._syncAirYV = s.airYawVel;
  s._syncAirborne = s.airborne;
}

function pullExternalStateEdits(s) {
  if (s._syncX === undefined) {
    writeSyncSnapshot(s);
    return;
  }
  const posEdited =
    Math.abs(s.x - s._syncX) > 1e-6 ||
    Math.abs(s.y - s._syncY) > 1e-6 ||
    Math.abs(s.z - s._syncZ) > 1e-6;
  const velEdited =
    Math.abs(s.vx - s._syncVx) > 1e-6 ||
    Math.abs(s.vy - s._syncVy) > 1e-6 ||
    Math.abs(s.vz - s._syncVz) > 1e-6;
  const rotEdited =
    Math.abs(s.a - s._syncA) > 1e-6 ||
    Math.abs(s.pitch - s._syncPitch) > 1e-6 ||
    Math.abs(s.roll - s._syncRoll) > 1e-6;
  const angVelEdited =
    Math.abs((s.airPitchVel || 0) - (s._syncAirPV || 0)) > 1e-6 ||
    Math.abs((s.airRollVel || 0) - (s._syncAirRV || 0)) > 1e-6 ||
    Math.abs((s.airYawVel || 0) - (s._syncAirYV || 0)) > 1e-6;

  if (posEdited) {
    s.pos.x = s.x;
    s.pos.y = s.y + COM_LOCAL_Y;
    s.pos.z = s.z;
  }
  if (velEdited) {
    s.vel.x = s.vx;
    s.vel.y = s.vy;
    s.vel.z = s.vz;
  }
  if (rotEdited) {
    // Rebuild quaternion from yaw (-a around Y), pitch (X), roll (Z) matching XZY order
    const qy = { x: 0, y: 0, z: 0, w: 1 };
    const qx = { x: 0, y: 0, z: 0, w: 1 };
    const qz = { x: 0, y: 0, z: 0, w: 1 };
    const qt = { x: 0, y: 0, z: 0, w: 1 };
    qSetFromAxisAngle(qy, 0, 1, 0, -s.a);
    qSetFromAxisAngle(qx, 1, 0, 0, s.pitch);
    qSetFromAxisAngle(qz, 0, 0, 1, s.roll);
    qMul(qt, qy, qx);
    qMul(s.quat, qt, qz);
    qNormalize(s.quat);
  }
  if (angVelEdited) {
    s.angVel.x = s.airPitchVel || 0;
    s.angVel.y = -(s.airYawVel || 0);
    s.angVel.z = s.airRollVel || 0;
  }
  if (s.airborne && !s._syncAirborne && s.pos.y < s.y + COM_LOCAL_Y + 0.05) {
    s.pos.y = s.y + COM_LOCAL_Y;
  }
}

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

/**
 * Gently rights a flipped/inverted vehicle upright onto its tires while preserving earned damage.
 */
export function rightVehicleInPlace(s, groundY) {
  if (!s) return s;
  const gY = groundY !== undefined ? groundY : s.y;
  s.y = gY + 0.25;
  s.pos.x = s.x;
  s.pos.y = s.y + COM_LOCAL_Y;
  s.pos.z = s.z;
  s.vel.x = 0; s.vel.y = 0; s.vel.z = 0;
  s.vx = 0; s.vy = 0; s.vz = 0; s.v = 0;
  headingToQuat(s.quat, s.a || 0);
  s.angVel.x = 0; s.angVel.y = 0; s.angVel.z = 0;
  s.pitch = 0; s.roll = 0;
  s.pitchVel = 0; s.rollVel = 0;
  s.airPitchVel = 0; s.airRollVel = 0; s.airYawVel = 0;
  s.yawRate = 0;
  s.heading = s.a || 0;
  s.grip = DEFAULT_BASE_GRIP;
  s.targetGrip = DEFAULT_BASE_GRIP;
  s.brakeTapTimer = 0;
  s._prevBrk = false;
  s.airborne = false;
  s.airTime = 0;
  s.flipped = false;
  s.flipRestTimer = 0;
  s.rolloverImpact = 0;
  s.sus = 0;
  s.susV = 0;
  for (const k of WHEEL_KEYS) {
    s.wheelY[k] = 0;
    s.wheelDrops[k] = REST_DROP;
    s.wheelVelY[k] = 0;
    s.wheelComp[k] = 0;
  }
  writeSyncSnapshot(s);
  return s;
}

/**
 * Allocates a reusable vehicle render pose buffer for zero-GC 60 Hz -> display interpolation.
 */
export function createVehiclePose() {
  return {
    x: 0,
    y: 0,
    z: 0,
    pos: { x: 0, y: COM_LOCAL_Y, z: 0 },
    quat: { x: 0, y: 0, z: 0, w: 1 },
    a: 0,
    v: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    wheelSpin: 0,
    wheelSteerRad: 0,
    st: 0,
    sus: 0,
    longAccel: 0,
    latAccel: 0,
    slipAngle: 0,
    grip: DEFAULT_BASE_GRIP,
    antX: 0,
    antZ: 0,
    wheelY: { FL: 0, FR: 0, RL: 0, RR: 0 },
  };
}

/**
 * Snapshots render-relevant transforms & telemetry into `out` without allocating.
 */
export function captureVehiclePose(out, s) {
  out.x = s.x;
  out.y = s.y;
  out.z = s.z;
  out.pos.x = s.pos.x;
  out.pos.y = s.pos.y;
  out.pos.z = s.pos.z;
  out.quat.x = s.quat.x;
  out.quat.y = s.quat.y;
  out.quat.z = s.quat.z;
  out.quat.w = s.quat.w;
  out.a = s.a;
  out.v = s.v;
  out.vx = s.vx;
  out.vy = s.vy;
  out.vz = s.vz;
  out.wheelSpin = s.wheelSpin;
  out.wheelSteerRad = s.wheelSteerRad;
  out.st = s.st;
  out.sus = s.sus;
  out.longAccel = s.longAccel;
  out.latAccel = s.latAccel;
  out.slipAngle = s.slipAngle;
  out.grip = s.grip;
  out.antX = s.antX;
  out.antZ = s.antZ;
  out.wheelY.FL = s.wheelY.FL;
  out.wheelY.FR = s.wheelY.FR;
  out.wheelY.RL = s.wheelY.RL;
  out.wheelY.RR = s.wheelY.RR;
  return out;
}

/**
 * Linearly / nlerp interpolates between fixed-step physics poses `prev` and `curr` at `alpha` in [0, 1].
 */
export function interpolateVehiclePose(out, prev, curr, alpha) {
  const t = alpha < 0 ? 0 : alpha > 1 ? 1 : alpha;
  const invT = 1 - t;

  out.x = prev.x * invT + curr.x * t;
  out.y = prev.y * invT + curr.y * t;
  out.z = prev.z * invT + curr.z * t;
  out.pos.x = prev.pos.x * invT + curr.pos.x * t;
  out.pos.y = prev.pos.y * invT + curr.pos.y * t;
  out.pos.z = prev.pos.z * invT + curr.pos.z * t;

  // Shortest-path quaternion nlerp (zero heap allocation)
  const dot =
    prev.quat.x * curr.quat.x +
    prev.quat.y * curr.quat.y +
    prev.quat.z * curr.quat.z +
    prev.quat.w * curr.quat.w;
  const sB = dot < 0 ? -t : t;
  let qx = prev.quat.x * invT + curr.quat.x * sB;
  let qy = prev.quat.y * invT + curr.quat.y * sB;
  let qz = prev.quat.z * invT + curr.quat.z * sB;
  let qw = prev.quat.w * invT + curr.quat.w * sB;
  const qLen = Math.hypot(qx, qy, qz, qw);
  if (qLen > 1e-8) {
    const qInv = 1 / qLen;
    qx *= qInv;
    qy *= qInv;
    qz *= qInv;
    qw *= qInv;
  } else {
    qx = 0; qy = 0; qz = 0; qw = 1;
  }
  out.quat.x = qx;
  out.quat.y = qy;
  out.quat.z = qz;
  out.quat.w = qw;

  // Shortest-arc heading wrap
  let da = curr.a - prev.a;
  if (da > Math.PI) da -= Math.PI * 2;
  else if (da < -Math.PI) da += Math.PI * 2;
  out.a = prev.a + da * t;

  out.v = prev.v * invT + curr.v * t;
  out.vx = prev.vx * invT + curr.vx * t;
  out.vy = prev.vy * invT + curr.vy * t;
  out.vz = prev.vz * invT + curr.vz * t;
  out.wheelSpin = prev.wheelSpin * invT + curr.wheelSpin * t;
  out.wheelSteerRad = prev.wheelSteerRad * invT + curr.wheelSteerRad * t;
  out.st = prev.st * invT + curr.st * t;
  out.sus = prev.sus * invT + curr.sus * t;
  out.longAccel = prev.longAccel * invT + curr.longAccel * t;
  out.latAccel = prev.latAccel * invT + curr.latAccel * t;
  out.slipAngle = prev.slipAngle * invT + curr.slipAngle * t;
  out.grip = prev.grip * invT + curr.grip * t;
  out.antX = prev.antX * invT + curr.antX * t;
  out.antZ = prev.antZ * invT + curr.antZ * t;
  out.wheelY.FL = prev.wheelY.FL * invT + curr.wheelY.FL * t;
  out.wheelY.FR = prev.wheelY.FR * invT + curr.wheelY.FR * t;
  out.wheelY.RL = prev.wheelY.RL * invT + curr.wheelY.RL * t;
  out.wheelY.RR = prev.wheelY.RR * invT + curr.wheelY.RR * t;
  return out;
}

/**
 * Resolves the active physical driving surface string using query hooks.
 */
function resolveSurface(query, x, z, y) {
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

const DEEP_WATER_THRESHOLD = 0.36;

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

export function createVehicleState(x = 0, z = 124, y = 0, heading = 0) {
  const quat = { x: 0, y: 0, z: 0, w: 1 };
  headingToQuat(quat, heading);
  const s = {
    // True rigid-body state (Reference Code 1)
    pos: { x, y: y + COM_LOCAL_Y, z },
    vel: { x: 0, y: 0, z: 0 },
    quat,
    angVel: { x: 0, y: 0, z: 0 },
    steerRad: 0,
    wheelSteerRad: 0,
    bestAirTime: 0,
    lastAirTime: 0,
    touchingWheels: 4,
    wheelDrops: { FL: REST_DROP, FR: REST_DROP, RL: REST_DROP, RR: REST_DROP },
    mounts: null,

    // Derived ground-base coordinates & telemetry kept synced for camera/HUD/FX/audio/tracks
    x,
    z,
    y,
    a: heading,
    heading,
    vx: 0,
    vz: 0,
    vy: 0,
    v: 0,
    yawRate: 0,
    grip: DEFAULT_BASE_GRIP,
    targetGrip: DEFAULT_BASE_GRIP,
    brakeTapTimer: 0,
    _prevBrk: false,
    st: 0,
    pitch: 0,
    roll: 0,
    pitchVel: 0,
    rollVel: 0,
    airPitchVel: 0,
    airRollVel: 0,
    airYawVel: 0,
    airDragForce: 0,
    flipped: false,
    flipRestTimer: 0,
    rolloverImpact: 0,
    odometerM: 0,
    tripM: 0,
    sus: 0,
    susV: 0,
    airborne: false,
    airTime: 0,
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
    throttleSmooth: 0,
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
    stoneBumpImpact: 0,
    rockHitCountFrame: 0,
    hitEvents: [],
    crashEvents: [],
  };
  writeSyncSnapshot(s);
  return s;
}

function updateGearbox(s, fwdSpeed, gas, brk, sinFwd, waterDeep, dt, gearThresholds = GEAR_THRESHOLDS) {
  if (s.shiftTimer > 0) s.shiftTimer = Math.max(0, s.shiftTimer - dt);
  const absFwd = Math.abs(fwdSpeed);
  s.lowRange = (sinFwd > 0.16 || waterDeep > 0.42) && absFwd < 13.5;

  if (brk && fwdSpeed <= 0.4) {
    s.gear = -1;
    const revFrac = clamp(absFwd / 11.0, 0, 1);
    const wantRpm = clamp(0.22 + revFrac * 0.68 + (brk ? 0.10 : 0), 0.18, 1.0);
    s.rpm += (wantRpm - s.rpm) * (1 - Math.exp(-dt * 12));
    return;
  }

  if (s.gear < 1) s.gear = 1;
  const upSpeed = gearThresholds[s.gear];
  const downSpeed = s.gear > 1 ? gearThresholds[s.gear - 1] * 0.80 : -1;

  if (s.gear < 5 && fwdSpeed > upSpeed + 0.6 && s.shiftTimer <= 0) {
    s.gear += 1;
    s.shiftTimer = 0.095;
  } else if (s.gear > 1 && fwdSpeed < downSpeed && s.shiftTimer <= 0) {
    s.gear -= 1;
    s.shiftTimer = 0.065;
  }

  const gLo = gearThresholds[s.gear - 1];
  const gHi = gearThresholds[s.gear];
  const frac = clamp((absFwd - gLo) / Math.max(1.5, gHi - gLo), 0, 1.05);
  const loadBonus = gas ? 0.14 + Math.max(0, sinFwd) * 0.18 : -0.05;
  const wantRpm = clamp(0.20 + frac * 0.72 + loadBonus, 0.16, 1.0);
  s.rpm += (wantRpm - s.rpm) * (1 - Math.exp(-dt * 11));
}

function getStoneObstacleHeight(o, isArr, oRad) {
  if (!isArr && o.height !== undefined) return o.height;
  if (!isArr && o.sH !== undefined) return Math.max(0.2, o.sH * 0.85);
  return oRad < LARGE_ROCK_MIN_RADIUS ? Math.max(0.18, oRad * 0.85) : Math.max(0.25, oRad * 1.45);
}

function sampleWheelBumpHeight(smallStones, wx, wz, dampMult, clearance = CAR_GROUND_CLEARANCE) {
  if (!smallStones || !smallStones.length) return 0;
  let liftMax = 0;
  for (let si = 0; si < smallStones.length; si++) {
    const st = smallStones[si];
    const dx = wx - st.x;
    const dz = wz - st.z;
    const sr = st.r || 0.35;
    if (dx > sr || dx < -sr || dz > sr || dz < -sr) continue;
    const dSq = dx * dx + dz * dz;
    if (dSq < sr * sr) {
      const rNorm = Math.sqrt(dSq) / sr;
      if (st.h !== undefined) {
        // Hard rock dome beneath clearance: rigid full-height stone terrain profile (no soft flattening)
        const dome = Math.pow(Math.max(0, 1 - rNorm * rNorm), 0.70);
        const maxH = Math.min(st.h, clearance * 0.98);
        const lift = maxH * dome;
        if (lift > liftMax) liftMax = lift;
      } else {
        const frac = 1.0 - rNorm;
        const maxH = Math.min(0.085, sr * 0.22);
        const lift = maxH * frac * dampMult;
        if (lift > liftMax) liftMax = lift;
      }
    }
  }
  return liftMax;
}

const _terrainStoneBuf = [];
function sampleObstacleTerrainLift(query, wx, wz, clearance, dampMult) {
  const obsList = query.obstacles;
  if (!obsList || !obsList.length) return 0;
  let cands = obsList;
  if (obsList.length > 64) {
    const grid = query.obstacleGrid || getCachedObstacleGrid(obsList);
    if (grid) {
      _terrainStoneBuf.length = 0;
      const gCell = grid.cellSize;
      const gx = Math.floor(wx / gCell);
      const gz = Math.floor(wz / gCell);
      for (let ix = gx - 1; ix <= gx + 1; ix++) {
        for (let iz = gz - 1; iz <= gz + 1; iz++) {
          const bucket = grid.cells.get(ix * 73856093 ^ iz * 19349663);
          if (!bucket) continue;
          for (let bi = 0; bi < bucket.length; bi++) _terrainStoneBuf.push(bucket[bi]);
        }
      }
      cands = _terrainStoneBuf;
    }
  }
  let liftMax = 0;
  for (let i = 0; i < cands.length; i++) {
    const o = cands[i];
    if (!o) continue;
    const isArr = Array.isArray(o);
    const oType = isArr ? 'rock' : (o.type || 'rock');
    if (oType !== 'rock') continue;
    if (!isArr && o.broken) continue;
    const oRad = isArr ? o[2] : o.r;
    const stoneH = getStoneObstacleHeight(o, isArr, oRad);
    if (stoneH > clearance * 1.05 && oRad >= LARGE_ROCK_MIN_RADIUS) continue;
    const ox = isArr ? o[0] : (o.curX !== undefined ? o.curX : o.x);
    const oz = isArr ? o[1] : (o.curZ !== undefined ? o.curZ : o.z);
    const dx = wx - ox;
    const dz = wz - oz;
    const rad = Math.max(0.32, oRad);
    if (dx > rad || dx < -rad || dz > rad || dz < -rad) continue;
    const dSq = dx * dx + dz * dz;
    if (dSq < rad * rad) {
      const rNorm = Math.sqrt(dSq) / rad;
      // Convex hard rock cap: firm rigid rock elevation without spongy damping
      const dome = Math.pow(Math.max(0, 1 - rNorm * rNorm), 0.70);
      const lift = Math.min(stoneH, clearance * 0.98) * dome;
      if (lift > liftMax) liftMax = lift;
    }
  }
  return liftMax;
}

function applyForceAt(r, f) {
  _F.x += f.x;
  _F.y += f.y;
  _F.z += f.z;
  vCross(_cross, r, f);
  _T.x += _cross.x;
  _T.y += _cross.y;
  _T.z += _cross.z;
}

function applyWorldTorqueImpulseAt(s, jx, jy, jz, rx, ry, rz) {
  // Local torque from impulse r x J (linear velocity is already resolved by material impact)
  const tx = ry * jz - rz * jy;
  const ty = rz * jx - rx * jz;
  const tz = rx * jy - ry * jx;
  qInvert(_invQ, s.quat);
  applyQuat(_tLocal, tx, ty, tz, _invQ);
  s.angVel.x += _tLocal.x / INERTIA_X;
  s.angVel.y += _tLocal.y / INERTIA_Y;
  s.angVel.z += _tLocal.z / INERTIA_Z;
}

function resolveObstacles(s, query, dt) {
  const obsList = query.obstacles;
  if (!obsList || !obsList.length) return;
  const fastGroundAt = query.fastGroundAt || query.groundAt;

  const fx = Math.sin(s.a);
  const fz = -Math.cos(s.a);
  const rx = -fz;
  const rz = fx;
  let nx = clamp(s.pos.x, -345, 345);
  let nz = clamp(s.pos.z, -345, 345);
  const groundY = s.pos.y - COM_LOCAL_Y;
  const yLo = groundY;
  const yHi = groundY + 2.15;
  const vehArmorMult = query.armorDamageMult !== undefined ? clamp(query.armorDamageMult, 0.25, 1.5) : 1.0;
  const vehDetachMult = query.detachThresholdMult !== undefined ? clamp(query.detachThresholdMult, 1.0, 2.0) : 1.0;
  const vehStoneDamp = query.stoneBumpDampMult !== undefined ? clamp(query.stoneBumpDampMult, 0.35, 1.2) : 1.0;
  const vehMassKg = query.massKg !== undefined ? clamp(query.massKg, 1100, 4200) : 1850;
  const massRatio = clamp(vehMassKg / 1850, 0.75, 1.85);
  const ramImpactMult = 0.85 + 0.15 * massRatio;
  const hitStunMassScale = 1 / Math.pow(massRatio, 0.35);
  const obbHalfW = query.obbHalfW !== undefined ? clamp(query.obbHalfW, 0.9, 2.2) : CAR_OBB_HALF_W;
  const obbHalfL = query.obbHalfL !== undefined ? clamp(query.obbHalfL, 1.4, 3.0) : CAR_OBB_HALF_L;
  const obbInnerW = obbHalfW - CAR_OBB_CORNER_R;
  const obbInnerL = obbHalfL - CAR_OBB_CORNER_R;

  let candidates = obsList;
  if (obsList.length > 64) {
    const grid = query.obstacleGrid || getCachedObstacleGrid(obsList);
    if (grid) {
      _obsQueryBuf.length = 0;
      const gCell = grid.cellSize;
      const queryReach = obbHalfL + 3.2 + grid.maxRad;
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
    if (!isArr) {
      if (o.hitCooldown > 0) o.hitCooldown = Math.max(0, o.hitCooldown - dt);
      if (o.branchCooldown > 0) o.branchCooldown = Math.max(0, o.branchCooldown - dt);
      if (o.leafCooldown > 0) o.leafCooldown = Math.max(0, o.leafCooldown - dt);
    }
    const oType = isArr ? 'rock' : (o.type || 'rock');
    const isTreeObs = oType === 'pine' || oType === 'spruce' || oType === 'broadleaf';
    const isLightProp = oType === 'crate' || oType === 'barrel';
    const isPermanent = !isArr && (!!o.permanent || !!o.fixedTerrain || isTreeObs || oType === 'rock');
    const isDisplaced = !isArr && !isPermanent && !!o.broken;

    const ox = isArr ? o[0] : (o.curX !== undefined ? o.curX : o.x);
    const oz = isArr ? o[1] : (o.curZ !== undefined ? o.curZ : o.z);
    const oRad = isArr ? o[2] : o.r;
    const prevHp = isArr ? 1.0 : (o.hp !== undefined ? o.hp : 1.0);

    // Fixed hard-terrain stones: stones <= ground clearance act as hard drivable terrain (lift wheels, zero damage).
    // Stones > ground clearance act as immovable hard terrain that stops/deflects and damages the car!
    if (oType === 'cairn') continue;
    const stoneClearance = query.groundClearance !== undefined ? query.groundClearance : CAR_GROUND_CLEARANCE;
    let rockClearanceDmgMult = 1.0;
    const isFixedRock = oType === 'rock';
    if (isFixedRock) {
      const stoneHeight = getStoneObstacleHeight(o, isArr, oRad);
      if (stoneHeight <= stoneClearance) {
        const dxS = nx - ox;
        const dzS = nz - oz;
        const reachS = obbHalfL + oRad + 0.25;
        if (dxS * dxS + dzS * dzS < reachS * reachS && !s.airborne) {
          const sp = Math.hypot(s.vel.x, s.vel.z);
          if (sp > 0.6) {
            const hRatio = clamp(stoneHeight / Math.max(0.18, stoneClearance), 0.15, 1.0);
            const bump = clamp(hRatio * (0.28 + 0.26 * Math.min(1, sp / 18)) * vehStoneDamp, 0.05, 0.72);
            s.stoneBumpImpact = Math.max(s.stoneBumpImpact || 0, bump);
          }
        }
        continue;
      }
      // Stone is bigger/taller than car ground clearance — real hard-terrain excess-height damage multiplier!
      const clearanceExcess = stoneHeight - stoneClearance;
      rockClearanceDmgMult = clamp(0.48 + (clearanceExcess / Math.max(0.22, stoneClearance)) * 0.85, 0.48, 1.85);
    }
    if (oType === 'post') continue;

    const oBaseY = isArr
      ? fastGroundAt(ox, oz)
      : (o.curGroundY !== undefined
          ? o.curGroundY
          : (o.h !== undefined ? o.h : (o.y !== undefined ? o.y : fastGroundAt(ox, oz))));
    const oHeight = (!isArr && o.height !== undefined)
      ? o.height
      : isTreeObs
        ? Math.max(10.0, (o.sH || o.s || 1.5) * 9.5)
        : oType === 'cliff' ? 20.0
          : oType === 'temple' ? 10.5
            : oType === 'hut' ? 4.8
              : oType === 'terrace' ? 2.2
                : oType === 'rock' ? Math.max(1.2, oRad * 1.45)
                  : oType === 'cairn' ? 1.6
                    : oType === 'foliage' ? 1.5
                      : oType === 'crate' ? 1.4
                        : (oType === 'fence' || oType === 'barrel') ? 1.3
                          : Math.max(1.5, oRad * 1.45);
    const oTopY = oBaseY + oHeight;

    // For trees, compute exact core solid wood trunk radius vs outer branches & soft leaf crown
    let effRad = oRad;
    let treeTrunkR = oRad;
    let treeBranchR = 0;
    let treeLeafR = 0;
    let treeInTrunkY = true;
    let treeInBranchY = false;
    let treeInLeafY = false;
    let treeCanopyBaseY = oTopY;
    if (isTreeObs) {
      const scaleW = isArr ? 1.2 : (o.sW || o.s || 1.2);
      const trunkTopY = oBaseY + oHeight * 0.78;
      const trunkHFrac = clamp((yLo - oBaseY) / Math.max(1.0, oHeight * 0.78), 0, 1);
      treeTrunkR = oRad * (1.0 - 0.36 * trunkHFrac);
      treeInTrunkY = yLo <= trunkTopY;

      // Green foliage / canopy starts strictly above bare lower trunk
      const canopyBaseY = (!isArr && o.canopyBaseY !== undefined)
        ? o.canopyBaseY
        : (oBaseY + Math.max(2.35, oHeight * 0.24));
      const branchBaseY = (!isArr && o.branchBaseY !== undefined)
        ? o.branchBaseY
        : (canopyBaseY + 0.15);
      treeCanopyBaseY = canopyBaseY;
      const leafMaxR = Math.min(3.9, Math.max(oRad * 2.35, scaleW * 2.25));
      if (yHi >= canopyBaseY) {
        const checkY = clamp(Math.max(yLo, yHi * 0.5 + yLo * 0.5), canopyBaseY, oTopY);
        const hFrac = clamp((checkY - canopyBaseY) / Math.max(1.0, oTopY - canopyBaseY), 0, 1);
        treeLeafR = Math.max(oRad * 1.25, leafMaxR * (1.0 - 0.58 * hFrac));
        treeInLeafY = true;
      }
      if (yHi >= branchBaseY) {
        const checkBY = clamp(Math.max(yLo, yHi * 0.5 + yLo * 0.5), branchBaseY, oTopY);
        const bFrac = clamp((checkBY - branchBaseY) / Math.max(1.0, oTopY - branchBaseY), 0, 1);
        treeBranchR = Math.max(oRad * 1.12, leafMaxR * 0.76 * (1.0 - 0.62 * bFrac));
        treeInBranchY = true;
      }
      effRad = Math.max(treeInTrunkY ? treeTrunkR : 0.25, treeLeafR, treeBranchR);
    }

    const dxCoarse = nx - ox;
    const dzCoarse = nz - oz;
    const maxReach = effRad + obbHalfL + 0.15;
    if (dxCoarse * dxCoarse + dzCoarse * dzCoarse >= maxReach * maxReach) continue;
    if (yLo > oTopY + 0.15 || yHi < oBaseY + 0.12) continue;

    // Exact Rounded-OBB vs Circle distance in vehicle-local space
    const ocX = ox - nx;
    const ocZ = oz - nz;
    const relRight = ocX * rx + ocZ * rz;
    const relFwd = ocX * fx + ocZ * fz;
    const clampedR = clamp(relRight, -obbInnerW, obbInnerW);
    const clampedF = clamp(relFwd, -obbInnerL, obbInnerL);
    const offR = relRight - clampedR;
    const offF = relFwd - clampedF;
    const minDist = effRad + CAR_OBB_CORNER_R;

    let coreDist, nLocalR, nLocalF;
    if (offR === 0 && offF === 0) {
      const dR = obbInnerW - Math.abs(relRight);
      const dF = obbInnerL - Math.abs(relFwd);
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
      nLocalR = -offR / coreDist;
      nLocalF = -offF / coreDist;
    }

    const pen = minDist - coreDist;
    if (pen <= 0) continue;

    let nmx = nLocalR * rx + nLocalF * fx;
    let nmz = nLocalR * rz + nLocalF * fz;
    if (Math.hypot(nmx, nmz) < 0.01) {
      const vLen = Math.hypot(s.vel.x, s.vel.z);
      nmx = vLen > 0.25 ? -s.vel.x / vLen : rx;
      nmz = vLen > 0.25 ? -s.vel.z / vLen : rz;
    }
    const hitX = ox + nmx * effRad;
    const hitZ = oz + nmz * effRad;
    const contactRight = clampedR - nLocalR * CAR_OBB_CORNER_R;
    const contactFwd = clampedF - nLocalF * CAR_OBB_CORNER_R;
    const rContactX = hitX - nx;
    const rContactZ = hitZ - nz;

    const vn = s.vel.x * nmx + s.vel.z * nmz;
    const fallImpact = (s.airborne && s.vel.y < -1.0) ? -s.vel.y * 1.9 : 0;
    const landedOnTop = s.airborne && s.vel.y < -1.0 && (groundY >= oTopY - 1.15 || vn >= 0);

    // Lightweight barrels & wooden boxes: zero car pushback, zero slowdown, instant fly-away scatter on any light touch!
    if (isLightProp) {
      const vHoriz = Math.hypot(s.vel.x, s.vel.z);
      const outDirX = vHoriz > 0.35 ? s.vel.x / vHoriz : (vn < 0 ? -nmx : fx);
      const outDirZ = vHoriz > 0.35 ? s.vel.z / vHoriz : (vn < 0 ? -nmz : fz);
      const launchImpact = Math.max(4.8, vHoriz * 1.15) * ramImpactMult;
      const hitZone = classifyHitZone(contactRight, contactFwd, nLocalR, nLocalF, obbHalfW, obbHalfL);

      if (isDisplaced) {
        if (!isArr && o.hitCooldown <= 0) {
          o.hitCooldown = 0.16;
          s.hitEvents.push({
            obstacle: o, type: oType, permanent: false, broken: true, shove: true, hp: 0,
            impact: launchImpact, dirX: outDirX, dirZ: outDirZ, hitX, hitZ,
            zone: hitZone,
            debrisColor: getMaterialProps(oType).debrisColor, debrisCount: 2, hardness: getMaterialProps(oType).hardness,
          });
        }
      } else {
        if (!isArr) {
          o.hp = 0;
          o.broken = true;
          o.hitCooldown = 0.24;
        }
        s.hitEvents.push({
          obstacle: o, type: oType, permanent: false, broken: true, hp: 0,
          impact: launchImpact, dirX: outDirX, dirZ: outDirZ, hitX, hitZ,
          zone: hitZone,
          debrisColor: getMaterialProps(oType).debrisColor, debrisCount: getMaterialProps(oType).debrisCount, hardness: getMaterialProps(oType).hardness,
        });
      }
      continue;
    }

    // Multi-part realistic tree collision:
    //  - Branches & leaves ONLY react when strictly touching the GREEN canopy area (yHi >= canopyBaseY).
    //  - Each tree has a strict finite branch limit (default 2) + 2s cooldown (NEVER unlimited cutting).
    //  - ONLY the inner core wooden trunk acts as a hard solid obstacle!
    if (isTreeObs) {
      const trunkMinDist = treeTrunkR + CAR_OBB_CORNER_R;
      const hitsTrunk = treeInTrunkY && coreDist < trunkMinDist;

      if (!hitsTrunk) {
        const touchesGreenArea = yHi >= treeCanopyBaseY && treeInLeafY;
        if (!touchesGreenArea) continue;

        const speedMag = Math.hypot(s.vel.x, s.vel.z, s.airborne ? s.vel.y : 0);
        const outDirX = speedMag > 0.35 ? s.vel.x / speedMag : (vn < 0 ? -nmx : fx);
        const outDirZ = speedMag > 0.35 ? s.vel.z / speedMag : (vn < 0 ? -nmz : fz);
        const maxBranches = (!isArr && o.maxBranches !== undefined) ? o.maxBranches : 2;
        const brokenBranches = (!isArr && o.branchesBroken) || 0;
        const branchHit = treeInBranchY && coreDist < treeBranchR + CAR_OBB_CORNER_R;
        const leafHit = coreDist < treeLeafR + CAR_OBB_CORNER_R;
        const hitZone = classifyHitZone(contactRight, contactFwd, nLocalR, nLocalF, obbHalfW, obbHalfL);

        if (branchHit && brokenBranches < maxBranches && speedMag >= 2.2 && (isArr || !(o.branchCooldown > 0))) {
          if (!isArr) {
            o.branchesBroken = brokenBranches + 1;
            o.branchCooldown = 2.0;
          }
          // Minimal twig snap resistance without deflecting steering or damaging car
          s.vel.x *= 0.985;
          s.vel.z *= 0.985;
          if (s.airborne && s.vel.y < -1.0) s.vel.y *= 0.94;
          s.hitEvents.push({
            obstacle: o,
            type: 'treeBranch',
            permanent: true,
            broken: true,
            branchSnap: true,
            hp: 1,
            impact: Math.max(3.2, speedMag),
            dirX: outDirX,
            dirZ: outDirZ,
            hitX: ox + nmx * treeBranchR,
            hitZ: oz + nmz * treeBranchR,
            hitY: clamp(Math.max(yLo + 0.85, treeCanopyBaseY + 0.25), treeCanopyBaseY, oTopY),
            zone: hitZone,
            debrisColor: [0.34, 0.24, 0.14],
            debrisCount: 5,
            hardness: 0.09,
          });
        }
        if (leafHit && speedMag >= 1.5 && (isArr || !(o.leafCooldown > 0))) {
          if (!isArr) o.leafCooldown = 0.45;
          s.hitEvents.push({
            obstacle: o,
            type: 'treeLeaf',
            permanent: true,
            broken: false,
            leafPush: true,
            hp: 1,
            impact: Math.max(2.0, speedMag),
            dirX: outDirX,
            dirZ: outDirZ,
            hitX: ox + nmx * treeLeafR,
            hitZ: oz + nmz * treeLeafR,
            hitY: clamp(Math.max(yLo + 0.75, treeCanopyBaseY + 0.15), treeCanopyBaseY, oTopY),
            zone: hitZone,
            debrisColor: [0.20, 0.46, 0.16],
            debrisCount: 6,
            hardness: 0.03,
          });
        }
        continue;
      }
    }

    // Use true core trunk penetration for solid trunk hits
    const solidPen = isTreeObs ? Math.max(0, (treeTrunkR + CAR_OBB_CORNER_R) - coreDist) : pen;
    const solidHitX = isTreeObs ? ox + nmx * treeTrunkR : hitX;
    const solidHitZ = isTreeObs ? oz + nmz * treeTrunkR : hitZ;

    if (isDisplaced) {
      if (oType === 'foliage') continue;
      const shoveForce = Math.max(2.2, Math.hypot(s.vel.x, s.vel.z) * 0.85) * ramImpactMult;
      const pushOut = Math.min(solidPen * 0.45, 0.35);
      nx += nmx * pushOut;
      nz += nmz * pushOut;
      if (vn < 0) {
        const vtX = s.vel.x - vn * nmx;
        const vtZ = s.vel.z - vn * nmz;
        s.vel.x = vtX * 0.86 + nmx * Math.max(0.6, -vn * 0.14);
        s.vel.z = vtZ * 0.86 + nmz * Math.max(0.6, -vn * 0.14);
      }
      if (o.hitCooldown <= 0) {
        o.hitCooldown = 0.20;
        const outDirX = vn < 0 ? -nmx : (Math.hypot(s.vel.x, s.vel.z) > 0.3 ? s.vel.x / Math.hypot(s.vel.x, s.vel.z) : fx);
        const outDirZ = vn < 0 ? -nmz : (Math.hypot(s.vel.x, s.vel.z) > 0.3 ? s.vel.z / Math.hypot(s.vel.x, s.vel.z) : fz);
        s.hitEvents.push({
          obstacle: o, type: oType, permanent: false, broken: true, shove: true, hp: 0,
          impact: shoveForce, dirX: outDirX, dirZ: outDirZ, hitX: solidHitX, hitZ: solidHitZ,
          zone: classifyHitZone(contactRight, contactFwd, nLocalR, nLocalF, obbHalfW, obbHalfL),
          debrisColor: getMaterialProps(oType).debrisColor, debrisCount: 3, hardness: getMaterialProps(oType).hardness,
        });
      }
      continue;
    }

    if (vn < 0 || landedOnTop) {
      const horizImpact = vn < 0 ? -vn : 0;
      const impact = Math.hypot(horizImpact, fallImpact);
      const speedMag = Math.hypot(s.vel.x, s.vel.z, s.airborne ? s.vel.y : 0) || 0.001;
      const headOn = landedOnTop ? clamp(impact / speedMag, 0.60, 1) : clamp(impact / speedMag, 0, 1);

      if (!isArr && o.hitCooldown > 0) {
        if (isTreeObs || !landedOnTop || groundY < oTopY - 0.45) {
          nx += nmx * (solidPen + (isTreeObs ? 0.12 : 0));
          nz += nmz * (solidPen + (isTreeObs ? 0.12 : 0));
        }
        // Only strip inward velocity; preserve full outward/reverse/steering velocity so car never sticks to trees!
        if (vn < 0) {
          const vtX = s.vel.x - vn * nmx;
          const vtZ = s.vel.z - vn * nmz;
          const scrapeKeep = Math.pow(isTreeObs ? 0.92 : 0.90, dt * 60);
          s.vel.x = vtX * scrapeKeep;
          s.vel.z = vtZ * scrapeKeep;
        }
        if (isTreeObs && landedOnTop && s.vel.y < 0) s.vel.y = Math.min(0.0, s.vel.y * 0.55);
        continue;
      }

      const rawRes = resolveMaterialImpact({ type: oType, impactSpeed: impact, headOn, prevHp: isPermanent ? 1.0 : prevHp, radius: oRad });
      const canDamage = isFixedRock ? true : isDamageableObstacle(oType, effRad);
      const scaledCarDamageAdd = canDamage ? rawRes.carDamageAdd * (isFixedRock ? rockClearanceDmgMult : 1.0) : 0.0;
      const res = isPermanent
        ? {
            ...rawRes,
            passThrough: false,
            brokenNow: false,
            damagedNow: impact >= Math.max(1.6, rawRes.mat.dentSpeed * 0.7),
            nextHp: 1.0,
            restitution: isTreeObs ? 0.08 : (canDamage ? 0.12 : 0.04),
            normalKeep: 0.0,
            tangentKeep: isTreeObs
              ? (headOn > 0.65 ? 0.52 : 0.78)
              : (headOn > 0.55 ? 0.40 : Math.max(0.46, rawRes.mat.tangentKeep * 0.78)),
            carDamageAdd: scaledCarDamageAdd,
            hitStun: canDamage && impact > 2.8 ? Math.min(isTreeObs ? 0.14 : 0.24, impact * (isTreeObs ? 0.012 : 0.022)) : 0.0,
          }
        : {
            ...rawRes,
            carDamageAdd: scaledCarDamageAdd,
            hitStun: canDamage ? rawRes.hitStun : 0.0,
          };
      const cross = fx * nmz - fz * nmx;
      const hitZone = classifyHitZone(contactRight, contactFwd, nLocalR, nLocalF, obbHalfW, obbHalfL);

      if (!isArr && !isPermanent) {
        o.hp = res.nextHp;
        if (res.brokenNow) o.broken = true;
        if (res.damagedNow || res.brokenNow || res.carDamageAdd > 0.005) o.hitCooldown = 0.42;
      } else if (!isArr && isPermanent && (res.damagedNow || res.carDamageAdd > 0.005)) {
        o.hitCooldown = 0.32;
      }

      const vnIn = vn < 0 ? vn : 0;
      const vtX = s.vel.x - vnIn * nmx;
      const vtZ = s.vel.z - vnIn * nmz;

      if (res.passThrough) {
        s.vel.x = vtX * res.tangentKeep + (vnIn * res.normalKeep) * nmx;
        s.vel.z = vtZ * res.tangentKeep + (vnIn * res.normalKeep) * nmz;
        if (landedOnTop) s.vel.y = Math.max(-4.5, s.vel.y * res.normalKeep);
      } else if (landedOnTop && !isTreeObs && groundY >= oTopY - 0.55) {
        s.pos.y = Math.max(s.pos.y, oTopY + COM_LOCAL_Y + 0.04);
        s.vel.y = Math.max(0.4, -s.vel.y * 0.16);
        const bounceN = -vnIn * res.restitution;
        s.vel.x = vtX * res.tangentKeep + nmx * bounceN;
        s.vel.z = vtZ * res.tangentKeep + nmz * bounceN;
      } else if (isTreeObs) {
        // Hard core trunk collision with clean outward release so car NEVER sticks or traps throttle
        nx += nmx * (solidPen + 0.14);
        nz += nmz * (solidPen + 0.14);
        const rSeed = seedFromState(ox, oz, s.a, impact);
        const recoil = clamp(-vnIn * 0.12, 0.35, 1.35) / Math.pow(massRatio, 0.25);
        s.vel.x = vtX * res.tangentKeep + nmx * recoil;
        s.vel.z = vtZ * res.tangentKeep + nmz * recoil;
        if (s.airborne) {
          if (s.vel.y > 0) s.vel.y *= 0.18;
          else s.vel.y *= 0.62;
          const spinKick = clamp(impact * 0.22, 0.8, 4.4) / Math.pow(massRatio, 0.3);
          s.angVel.x = clamp(s.angVel.x + (contactFwd >= 0 ? -1 : 1) * spinKick * 0.85, -7.0, 7.0);
          s.angVel.z = clamp(s.angVel.z + (cross !== 0 ? Math.sign(cross) : (rSeed > 0.5 ? 1 : -1)) * spinKick * 0.95, -7.5, 7.5);
          s.angVel.y = clamp(s.angVel.y + cross * spinKick * 0.8, -5.8, 5.8);
        } else {
          applyWorldTorqueImpulseAt(s, nmx * impact * 780, 0, nmz * impact * 780, rContactX, 0.15, rContactZ);
          if (!s.airborne && impact > 1.2) {
            s.yawRate = clamp(s.yawRate + clamp(cross * impact * 0.24, -1.5, 1.5), -4.0, 4.0);
          }
        }
      } else {
        nx += nmx * (solidPen + (canDamage ? 0.04 : 0.0));
        nz += nmz * (solidPen + (canDamage ? 0.04 : 0.0));
        const minRockDeflect = canDamage && impact > 3.5 ? clamp(impact * 0.16, 0.6, 4.2) / Math.sqrt(massRatio) : 0;
        const bounceN = Math.max(-vnIn * res.restitution, minRockDeflect);
        s.vel.x = vtX * res.tangentKeep + nmx * bounceN;
        s.vel.z = vtZ * res.tangentKeep + nmz * bounceN;
        if (impact > 2.2) {
          const jMag = impact * (canDamage ? 1150 : 620);
          applyWorldTorqueImpulseAt(s, nmx * jMag * 0.35, 0, nmz * jMag * 0.35, rContactX, 0.12, rContactZ);
          if (canDamage) {
            s.yawRate = clamp(s.yawRate + clamp(cross * impact * 0.16, -1.2, 1.2), -4.0, 4.0);
          }
        }
      }

      if (res.damagedNow || res.brokenNow || res.carDamageAdd > 0.005) {
        if (res.hitStun > 0) s.hitStun = Math.max(s.hitStun, res.hitStun * hitStunMassScale);
        if (canDamage && res.carDamageAdd > 0.005) {
          const dMult = query.damageMult !== undefined ? query.damageMult : 1.0;
          const dmgAdd = res.carDamageAdd * dMult * vehArmorMult;
          s.carDamage = clamp(s.carDamage + dmgAdd, 0, 1);
          s.damageSide = clamp(s.damageSide * 0.7 + cross * 0.6, -1, 1);
          s.rockHitCountFrame = (s.rockHitCountFrame || 0) + 1;
          if (s.zoneDamage) accumulateZoneDamage(s.zoneDamage, hitZone, dmgAdd);
        }
        if (canDamage && impact >= CRASH_PART_THRESHOLD * vehDetachMult) {
          const outDirX = vn < 0 ? -nmx : (Math.hypot(s.vel.x, s.vel.z) > 0.3 ? s.vel.x / Math.hypot(s.vel.x, s.vel.z) : fx);
          const outDirZ = vn < 0 ? -nmz : (Math.hypot(s.vel.x, s.vel.z) > 0.3 ? s.vel.z / Math.hypot(s.vel.x, s.vel.z) : fz);
          s.lastHitZone = hitZone;
          s.lastHitLocalX = contactRight;
          s.lastHitLocalZ = contactFwd;
          s.lastHitDirX = outDirX;
          s.lastHitDirZ = outDirZ;
          if (!s.crashEvents) s.crashEvents = [];
          s.crashEvents.push({
            zone: hitZone, impact, dirX: outDirX, dirZ: outDirZ,
            localRight: contactRight, localFwd: contactFwd,
            hitX: solidHitX, hitZ: solidHitZ, type: oType, broken: res.brokenNow,
          });
        }
        if (canDamage && impact > s.collisionImpact) {
          s.collisionImpact = impact;
          s.collisionX = solidHitX;
          s.collisionZ = solidHitZ;
          s.collisionZone = hitZone;
        }
      }
      if (!isArr && (res.brokenNow || res.damagedNow || (oType === 'cliff' && impact >= res.mat.dentSpeed))) {
        const outDirX = vn < 0 ? -nmx : (Math.hypot(s.vel.x, s.vel.z) > 0.3 ? s.vel.x / Math.hypot(s.vel.x, s.vel.z) : fx);
        const outDirZ = vn < 0 ? -nmz : (Math.hypot(s.vel.x, s.vel.z) > 0.3 ? s.vel.z / Math.hypot(s.vel.x, s.vel.z) : fz);
        s.hitEvents.push({
          obstacle: o, type: oType, permanent: isPermanent, broken: res.brokenNow,
          hp: res.nextHp, impact, dirX: outDirX, dirZ: outDirZ, hitX: solidHitX, hitZ: solidHitZ, zone: hitZone,
          debrisColor: res.mat.debrisColor,
          debrisCount: isPermanent ? Math.max(3, Math.floor(res.mat.debrisCount * 0.5)) : res.mat.debrisCount,
          hardness: res.mat.hardness,
        });
      }
    } else if (isArr || isTreeObs || (!o.broken && oType !== 'foliage')) {
      nx += nmx * solidPen;
      nz += nmz * solidPen;
    }
  }

  s.pos.x = nx;
  s.pos.z = nz;
}

/**
 * Single fixed substep implementing Reference Code 1's step(dt) rigid-body 4-wheel spring solver.
 */
function stepSub(s, input, query, dt) {
  const fastGroundAt = query.fastGroundAt || query.groundAt;
  const { gas = 0, brk = 0, steerTarget = 0 } = input;
  const prevVx = s.vel.x;
  const prevVz = s.vel.z;
  const prevX = s.pos.x;
  const prevZ = s.pos.z;
  const prevA = s.a;
  const wasAirborne = s.airborne;

  // Dynamic vehicle specs & garage upgrades
  const twistSpeedBoost = query.speedBoostMult !== undefined ? clamp(query.speedBoostMult, 0.6, 1.8) : 1.0;
  const twistGravScale = query.gravityScale !== undefined ? clamp(query.gravityScale, 0.35, 2.2) : 1.0;
  const twistWindX = query.windForceX || 0;
  const twistWindZ = query.windForceZ || 0;
  const twistSteerInvert = Boolean(query.steerInvert);
  const vehMaxSpeedMs = (query.maxSpeedMs !== undefined ? clamp(query.maxSpeedMs, MAX_SPEED_MS, 240 / 3.6) : MAX_SPEED_MS) * twistSpeedBoost;
  const vehPowerMult = (query.powerMult !== undefined ? clamp(query.powerMult, 0.6, 2.5) : 1.0) * (twistSpeedBoost > 1.0 ? 1 + (twistSpeedBoost - 1) * 0.65 : 1.0);
  const vehMassKg = query.massKg !== undefined ? clamp(query.massKg, 1100, 4200) : 1850;
  const massRatio = clamp(vehMassKg / 1850, 0.75, 1.85);
  const massWeightMult = clamp(1 + (massRatio - 1) * 0.85, 0.74, 1.80);
  const effMass = VEHICLE_MASS * massWeightMult;
  const effInertiaX = INERTIA_X * clamp(1 + (massRatio - 1) * 1.15, 0.68, 2.25);
  const effInertiaY = INERTIA_Y * clamp(1 + (massRatio - 1) * 1.65, 0.60, 2.80);
  const effInertiaZ = INERTIA_Z * clamp(1 + (massRatio - 1) * 1.15, 0.68, 2.25);
  const yawInertiaRatio = effInertiaY / INERTIA_Y;
  const effSpringK = SPRING_K * massWeightMult;
  const effBumpK = BUMP_K * massWeightMult;
  const effDamperBump = DAMPER_BUMP * massWeightMult;
  const effDamperRebound = DAMPER_REBOUND * massWeightMult;
  const effAntiRollK = ANTI_ROLL_K * massWeightMult;
  const vehGripMult = query.gripMult !== undefined ? clamp(query.gripMult, 0.75, 1.75) : 1.0;
  const vehMudDragMult = query.mudDragMult !== undefined ? clamp(query.mudDragMult, 0.5, 1.2) : 1.0;
  const vehArmorMult = query.armorDamageMult !== undefined ? clamp(query.armorDamageMult, 0.25, 1.5) : 1.0;
  const vehStoneDamp = query.stoneBumpDampMult !== undefined ? clamp(query.stoneBumpDampMult, 0.35, 1.2) : 1.0;
  const vehGears = query.gearThresholds || GEAR_THRESHOLDS;
  const stageGripScale = clamp(query.gripScale !== undefined ? query.gripScale : 1.0, 0.52, 1.25);
  const stageMudDrag = clamp((query.mudDrag !== undefined ? query.mudDrag : 1.0) * vehMudDragMult, 0.55, 1.95);
  const dMultGlobal = query.damageMult !== undefined ? query.damageMult : 1.0;

  // Basis vectors in world space (-Z forward, +Y up, +X right)
  applyQuat(_up, 0, 1, 0, s.quat);
  applyQuat(_fwd, 0, 0, -1, s.quat);
  applyQuat(_right, 1, 0, 0, s.quat);

  // World-space angular velocity: wq = w.applyQuaternion(q)
  applyQuat(_wq, s.angVel.x, s.angVel.y, s.angVel.z, s.quat);

  // Smooth front wheel visual steer (up to 50 deg) tracking control steer input
  const speed = Math.hypot(s.vel.x, s.vel.y, s.vel.z);
  const rawTarget = twistSteerInvert ? -steerTarget : steerTarget;
  const targetClamped = clamp(rawTarget, -1, 1);
  const wantSteer = targetClamped * MAX_STEER_RAD;
  const inertiaSteerScale = 1 / Math.pow(yawInertiaRatio, 0.25);
  const steerSlew = STEER_SLEW_RATE * inertiaSteerScale;
  s.steerRad += (wantSteer - s.steerRad) * (1 - Math.exp(-steerSlew * dt));
  s.wheelSteerRad = -s.steerRad; // rotate around +Y so right input (+X) steers front wheels right
  s.st = clamp(s.steerRad / MAX_STEER_RAD, -1, 1);

  // Smooth progressive throttle spool: weighted momentum build-up scaled by vehicle mass
  if (gas && s.hitStun <= 0) {
    const spoolRate = 1.45 / Math.pow(massWeightMult, 0.42);
    s.throttleSmooth = Math.min(1.0, (s.throttleSmooth || 0) + dt * spoolRate);
  } else {
    s.throttleSmooth = Math.max(0.0, (s.throttleSmooth || 0) - dt * 8.5);
  }

  // Progressive brake pressure + strict >=60 km/h brake-tap slide initiation window
  const brkPressedNow = Boolean(brk);
  const curSpdKmhPre = Math.hypot(s.vel.x, s.vel.z) * 3.6;
  if (curSpdKmhPre < MIN_DRIFT_SPEED_KMH) {
    s.brakeTapTimer = 0;
  } else if (brkPressedNow && !s._prevBrk && Math.abs(targetClamped) >= 0.45) {
    s.brakeTapTimer = 0.42;
  }
  s._prevBrk = brkPressedNow;
  if (s.brakeTapTimer > 0) s.brakeTapTimer = Math.max(0, s.brakeTapTimer - dt);
  if (brkPressedNow) s.brakePressure = Math.min(1.0, s.brakePressure + dt * 5.8);
  else s.brakePressure = 0.0;

  // Surface & water sampling at chassis center
  const centerGround = query.groundAt(s.pos.x, s.pos.z);
  const surfaceName = resolveSurface(query, s.pos.x, s.pos.z, s.pos.y - COM_LOCAL_Y);
  const surf = SURFACE_PROPS[surfaceName];
  s.surface = surfaceName;
  const road = surfaceName === 'road';

  const fwdHorizLen = Math.hypot(_fwd.x, _fwd.z) || 1;
  const fwdSpeed = s.vel.x * (_fwd.x / fwdHorizLen) + s.vel.z * (_fwd.z / fwdHorizLen);

  const centerWaterDepth = query.waterSurfaceAt
    ? clamp(query.waterSurfaceAt(s.pos.x, s.pos.z) - centerGround, 0, 1.5)
    : query.waterDepthAt
      ? query.waterDepthAt(s.pos.x, s.pos.z)
      : (query.waterAt && query.waterAt(s.pos.x, s.pos.z))
        ? 0.55
        : 0;

  // Reset forces & torques (gravity scale + crosswind gale + speed-based aerodynamic downforce)
  const horizSpeed = Math.hypot(s.vel.x, s.vel.z);
  const downforceN = effMass * Math.min(DOWNFORCE_MAX_G, DOWNFORCE_COEFF * horizSpeed * horizSpeed) * (twistGravScale < 0.8 ? twistGravScale : 1.0);
  vSet(_F, twistWindX * effMass, -PHYS_G * twistGravScale * effMass - downforceN, twistWindZ * effMass);
  vSet(_T, 0, 0, 0);

  const mounts = query.wheelMounts || s.mounts || DEFAULT_WHEEL_MOUNTS;
  const smallStones = query.smallStones || null;
  let sumWheelDepth = 0;
  let touching = 0;
  let compSum = 0;
  let maxCompVel = 0;
  let maxWheelN = 0;
  const upSafe = Math.max(_up.y, 0.3);

  // Per-wheel water & effective friction/top speed before wheel force loop
  const roughWaterDepth = Math.max(centerWaterDepth, s.waterDepth || 0);
  const inDeepWater = !road && roughWaterDepth >= DEEP_WATER_THRESHOLD;
  if (!s.wasInDeepWater && inDeepWater && Math.abs(fwdSpeed) > 1.8) {
    const depthFactor = clamp((roughWaterDepth - DEEP_WATER_THRESHOLD) / 0.64, 0.28, 1.0);
    const entryCut = clamp((Math.abs(fwdSpeed) / 22.0) * (0.28 + 0.34 * depthFactor) / Math.pow(massRatio, 0.28), 0.12, 0.58);
    s.vel.x *= 1.0 - entryCut;
    s.vel.z *= 1.0 - entryCut;
    const impactPow = clamp((Math.abs(fwdSpeed) / 16.0) * (0.45 + 0.55 * depthFactor), 0.0, 1.8);
    s.waterEntryImpact = Math.max(s.waterEntryImpact, impactPow);
    s.waterEntryLag = Math.max(s.waterEntryLag, clamp((Math.abs(fwdSpeed) / 16.0) * (0.50 + 0.62 * depthFactor), 0.35, 1.25));
  }
  s.wasInDeepWater = inDeepWater;
  if (s.waterEntryLag > 0) {
    s.waterEntryLag = Math.max(0, road ? s.waterEntryLag - dt * 4.0 : s.waterEntryLag - dt);
  }

  const effectiveDepth = road ? Math.min(roughWaterDepth, 0.28) : roughWaterDepth;
  const waterInfo = computeWaterPhysics(effectiveDepth, Math.abs(fwdSpeed));
  const terrainTop = road
    ? vehMaxSpeedMs
    : Math.min(vehMaxSpeedMs, vehMaxSpeedMs * Math.max(surf.topMult, surf.topMult * (0.94 + 0.06 * vehGripMult)));
  const deepCutFrac = (!road && waterInfo.inDeep) ? clamp((roughWaterDepth - DEEP_WATER_THRESHOLD) / 0.44, 0, 1) : 0;
  const topSpeed = Math.min(terrainTop, terrainTop * (1.0 - 0.30 * deepCutFrac));
  const surfMu = surf.mu * stageGripScale * vehGripMult * waterInfo.muMult * s.landGripRecover;

  const mudMult = surfaceName === 'mud' ? stageMudDrag : 1.0;
  const speedHeadroom = vehMaxSpeedMs / MAX_SPEED_MS;
  const speedBrakeScale = 1.0 + Math.max(0, speedHeadroom - 1.0) * 0.38;
  const rollDragWheel = 72 * (road ? 1.0 : 1.0 + surf.roll * 12 * mudMult) + waterInfo.rollResistAdd * 540;
  const hydroDragWheel = waterInfo.hydroDragDecel * (VEHICLE_MASS * 0.25) * 0.56;

  // Steep slope normal guard (> ~36 deg off-road cliff stalls realistically)
  const sinFwd = clamp(_fwd.y, -0.95, 0.95);
  s.slopeSin = sinFwd;
  const cliffDriveFactor = sinFwd > 0.58 ? clamp(1 - (sinFwd - 0.58) / 0.14, 0.04, 1.0) : 1.0;
  const lagMult = s.waterEntryLag > 0 ? 1.0 - clamp(s.waterEntryLag * 0.85, 0, 0.78) : 1.0;
  // Progressive multi-gear torque curve: realistic weighted build-up through gears without canceling vehicle mass
  const throttleRamp = 0.50 + 0.50 * (s.throttleSmooth || 0);
  const gearProgress = clamp((Math.abs(fwdSpeed) - 4.5) / Math.max(8, vehMaxSpeedMs - 4.5), 0, 1);
  const torqueCurve = 1.00 - 0.42 * Math.pow(gearProgress, 0.90);
  const lowEndTorqueBoost = 1 + Math.max(0, vehPowerMult - 1.25) * (massRatio > 1.1 ? 1.05 : 0.12) * (1 - gearProgress * 0.65);
  const hillAssist = sinFwd > 0.12 ? 1.0 + clamp(sinFwd * 1.95, 0, 1.15) : 1.0;
  const engineMassFactor = Math.pow(massWeightMult, 0.20);
  const engineForceWheel = 7600 * engineMassFactor * lowEndTorqueBoost * throttleRamp * torqueCurve * hillAssist * vehPowerMult * waterInfo.engineMult * cliffDriveFactor * lagMult;

  // === Reference Code 1 four-wheel spring-damper suspension loop ===
  const eps = 0.26;
  const stoneClearance = query.groundClearance !== undefined ? query.groundClearance : CAR_GROUND_CLEARANCE;
  for (let i = 0; i < 4; i++) {
    const key = WHEEL_KEYS[i];
    const m = mounts[key] || DEFAULT_WHEEL_MOUNTS[key];

    // Mount offset in chassis COM frame (matches Reference Code 1 m.p = (x, 0, z))
    applyQuat(_r, m.x, 0, m.z + COM_SHIFT_Z, s.quat);
    _a.x = s.pos.x + _r.x;
    _a.y = s.pos.y + _r.y;
    _a.z = s.pos.z + _r.z;

    let wg = query.groundAt(_a.x, _a.z);
    const smallLift = sampleWheelBumpHeight(smallStones, _a.x, _a.z, vehStoneDamp, stoneClearance);
    const obsLift = sampleObstacleTerrainLift(query, _a.x, _a.z, stoneClearance, vehStoneDamp);
    const bumpLift = Math.max(smallLift, obsLift);
    const onHardRock = bumpLift > 0.025;
    if (bumpLift > 0) {
      wg += bumpLift;
      s.stoneBumpImpact = Math.max(s.stoneBumpImpact || 0, bumpLift * 4.0);
    }
    s.wheelGround[key] = wg;

    let wd = 0;
    if (query.waterSurfaceAt) wd = clamp(query.waterSurfaceAt(_a.x, _a.z) - wg, 0, 1.5);
    else if (query.waterDepthAt) wd = clamp(query.waterDepthAt(_a.x, _a.z), 0, 1.5);
    else if (query.waterAt && query.waterAt(_a.x, _a.z)) wd = 0.55;
    s.wheelDepth[key] = wd;
    sumWheelDepth += wd;

    const comp = SPRING_COMP_OFFSET - (_a.y - wg) / upSafe;
    let drop = WHEEL_DROP_MAX;

    if (comp > 0 && _up.y > 0.3) {
      touching++;
      drop = WHEEL_DROP_MAX - Math.min(comp, WHEEL_COMP_MAX);
      compSum += comp;

      // Ground normal by finite differences including low terrain-acting stones
      const liftL = Math.max(sampleWheelBumpHeight(smallStones, _a.x - eps, _a.z, vehStoneDamp, stoneClearance), sampleObstacleTerrainLift(query, _a.x - eps, _a.z, stoneClearance, vehStoneDamp));
      const liftR = Math.max(sampleWheelBumpHeight(smallStones, _a.x + eps, _a.z, vehStoneDamp, stoneClearance), sampleObstacleTerrainLift(query, _a.x + eps, _a.z, stoneClearance, vehStoneDamp));
      const liftD = Math.max(sampleWheelBumpHeight(smallStones, _a.x, _a.z - eps, vehStoneDamp, stoneClearance), sampleObstacleTerrainLift(query, _a.x, _a.z - eps, stoneClearance, vehStoneDamp));
      const liftU = Math.max(sampleWheelBumpHeight(smallStones, _a.x, _a.z + eps, vehStoneDamp, stoneClearance), sampleObstacleTerrainLift(query, _a.x, _a.z + eps, stoneClearance, vehStoneDamp));
      const hL = fastGroundAt(_a.x - eps, _a.z) + liftL;
      const hR = fastGroundAt(_a.x + eps, _a.z) + liftR;
      const hD = fastGroundAt(_a.x, _a.z - eps) + liftD;
      const hU = fastGroundAt(_a.x, _a.z + eps) + liftU;
      vSet(_n, hL - hR, 2 * eps, hD - hU);
      vNormalize(_n);

      // Contact lever arm rc = r + up * -0.45 and contact velocity v = vel + wq x rc
      _rc.x = _r.x - _up.x * TIRE_CONTACT_H;
      _rc.y = _r.y - _up.y * TIRE_CONTACT_H;
      _rc.z = _r.z - _up.z * TIRE_CONTACT_H;
      vCross(_cross, _wq, _rc);
      _v.x = s.vel.x + _cross.x;
      _v.y = s.vel.y + _cross.y;
      _v.z = s.vel.z + _cross.z;

      const vDotN = vDot(_v, _n);
      if (-vDotN > maxCompVel) maxCompVel = -vDotN;

      // Weighted spring + bump stop + blow-off damper + lateral anti-roll sway bar (extra firm on hard rock terrain)
      const oppKey = key[0] + (key[1] === 'L' ? 'R' : 'L');
      const curSelfComp = clamp((s.wheelY[key] || 0) + REST_COMP, 0, WHEEL_COMP_MAX);
      const curOppComp = clamp((s.wheelY[oppKey] || 0) + REST_COMP, 0, WHEEL_COMP_MAX);
      const antiRollF = (curSelfComp - curOppComp) * effAntiRollK;
      const bump = comp > BUMP_COMP_LIMIT ? (comp - BUMP_COMP_LIMIT) * effBumpK : 0;
      const dampForce = vDotN < 0
        ? -(onHardRock ? effDamperBump * 1.18 : effDamperBump) * Math.max(vDotN, -2.5)
        : -effDamperRebound * vDotN;
      const rockSpring = onHardRock ? effSpringK * 1.14 : effSpringK;
      const N = Math.max(0, rockSpring * comp + bump + antiRollF + dampForce);
      if (N > maxWheelN) maxWheelN = N;

      vSet(_force, _n.x * N, _n.y * N, _n.z * N);
      applyForceAt(_r, _force);

      // Wheel forward direction projected onto ground plane
      if (m.front) rotateAroundUnitAxis(_wf, _fwd, _up, -s.steerRad);
      else vSet(_wf, _fwd.x, _fwd.y, _fwd.z);
      const fDotN = vDot(_wf, _n);
      _wf.x -= _n.x * fDotN;
      _wf.y -= _n.y * fDotN;
      _wf.z -= _n.z * fDotN;
      vNormalize(_wf);

      // Side vector = n x f (points RIGHT when fwd = -Z, up = +Y)
      vCross(_side, _n, _wf);

      const vDotF = vDot(_v, _wf);
      const vDotS = vDot(_v, _side);
      // Grip of the material under THIS wheel (low rocks below clearance provide hard-rock traction)
      const wSurf = onHardRock ? SURFACE_PROPS.rocky : SURFACE_PROPS[resolveSurface(query, _a.x, _a.z, wg)];
      const wMu = wSurf.mu * stageGripScale * vehGripMult * waterInfo.muMult * s.landGripRecover;
      // Load sensitivity: a heavily loaded tyre gains less grip than its extra load
      const load = N / (effMass * PHYS_G * 0.25);
      const loadSens = clamp(1.08 - 0.05 * load, 0.86, 1.06);
      const lim = 1.1 * wMu * N * loadSens;
      // Longitudinal drive / brake / rolling / hydro + natural tire cornering scrub drag
      const latGripScale = effMass * 0.35; // gentle longitudinal grip budget
      let longF = 0;
      if (gas && s.hitStun <= 0 && speed < topSpeed) {
        const holdF = rollDragWheel * speed + 0.15 * AIR_DRAG_QUAD * speed * speed;
        const govBlend = speed > topSpeed - 0.6 ? clamp((topSpeed - speed) / 0.6, 0, 1) : 1;
        longF += holdF + (engineForceWheel * (m.front ? DRIVE_FRONT : DRIVE_REAR) - holdF) * govBlend;
      } else if (gas && s.hitStun <= 0 && vDotF >= topSpeed) {
        // Hold speed smoothly right at governed topSpeed
        longF += Math.min(engineForceWheel, rollDragWheel * vDotF + 0.15 * AIR_DRAG_QUAD * vDotF * vDotF);
      }
      if (brk) {
        const bMag = vDotF > 1 ? 13200 * massWeightMult * speedBrakeScale * (0.78 + 0.22 * s.brakePressure) : 5600 * massWeightMult * Math.min(1.4, vehPowerMult);
        longF -= bMag;
      }
      const steerScrubDrag = m.front ? Math.abs(s.steerRad) * Math.abs(vDotF) * 42 : 0;
      const hillEngineBrake = (!gas && !brk && sinFwd < -0.12 && vDotF > 12)
        ? (vDotF - 12) * 320 * clamp(-sinFwd / 0.35, 0.3, 1.4)
        : ((!gas && !brk && _up.y >= 0.925 && sinFwd < -0.04 && vDotF > 0 && vDotF < 14)
          ? vDotF * 280 * clamp(-sinFwd / 0.18, 0.4, 1.5)
          : 0);
      longF -= vDotF * rollDragWheel + Math.sign(vDotF) * (hydroDragWheel + steerScrubDrag) + hillEngineBrake;
      longF = clamp(longF, -Math.max(lim, latGripScale), Math.max(lim, latGripScale));

      vSet(_force, _wf.x * longF, _wf.y * longF, _wf.z * longF);
      applyForceAt(_rc, _force);
    }

    const prevWY = s.wheelY[key] || 0;
    const newWY = REST_DROP - drop; // 0 at rest, +0.308 compressed over bump, -0.092 drooped in air
    s.wheelVelY[key] = (newWY - prevWY) / Math.max(dt, 1e-4);
    s.wheelY[key] = newWY;
    s.wheelDrops[key] = drop;
    s.wheelComp[key] = clamp(newWY / 0.28, -1, 1);
  }

  // Update exact water depth average from the 4 wheels
  const waterDepth = Math.max(centerWaterDepth, sumWheelDepth * 0.25);
  s.waterDepth = waterDepth;
  s.touchingWheels = touching;
  s.groundNormY = clamp(_up.y, 0, 1);

  // Suspension telemetry (for camera & subtle audio creak)
  const wantSus = touching > 0 ? clamp((REST_COMP - compSum / touching) * 0.65, -0.22, 0.22) : -0.08;
  s.susV = (wantSus - s.sus) / Math.max(dt, 1e-4);
  s.sus = wantSus;

  // === 8-corner body ground hits (including low rocks acting as solid hard terrain) ===
  let bodyHardHitV = 0;
  let bodyTouching = false;
  for (let i = 0; i < 8; i++) {
    const c = BODY_CORNERS[i];
    applyQuat(_r, c.x, c.y, c.z, s.quat);
    _a.x = s.pos.x + _r.x;
    _a.y = s.pos.y + _r.y;
    _a.z = s.pos.z + _r.z;
    const cornerGround = fastGroundAt(_a.x, _a.z) + sampleObstacleTerrainLift(query, _a.x, _a.z, stoneClearance, 1.0);
    const d = cornerGround - _a.y;
    if (d > 0) {
      bodyTouching = true;
      vCross(_cross, _wq, _r);
      _v.x = s.vel.x + _cross.x;
      _v.y = s.vel.y + _cross.y;
      _v.z = s.vel.z + _cross.z;
      const N = Math.max(0, BODY_HIT_K * d - BODY_HIT_C * _v.y);
      if (_v.y < -6) {
        bodyHardHitV = Math.max(bodyHardHitV, -_v.y);
      }
      vSet(_force, -_v.x * BODY_HIT_FRIC, N, -_v.z * BODY_HIT_FRIC);
      applyForceAt(_r, _force);
    }
  }
  // Landing damage completely removed: still track rollover orientation flag/impact feel only
  if (bodyHardHitV > 6 && _up.y < 0.34) {
    s.rolloverImpact = Math.max(s.rolloverImpact || 0, bodyHardHitV);
  }

  // === Quadratic air resistance ===
  const dragScalar = -AIR_DRAG_QUAD * speed;
  _F.x += s.vel.x * dragScalar;
  _F.y += s.vel.y * dragScalar;
  _F.z += s.vel.z * dragScalar;
  s.airDragForce = (AIR_DRAG_QUAD * speed * speed) / VEHICLE_MASS;

  // Transform world torque into local body frame
  qInvert(_invQ, s.quat);
  applyQuat(_tLocal, _T.x, _T.y, _T.z, _invQ);

  const isGroundedUpright = touching >= 2 && _up.y >= 0.45 && !s.flipped;
  const turnRateMax = query.turnRateMax !== undefined ? clamp(query.turnRateMax, 0.8, 3.5) : DEFAULT_TURN_RATE_MAX;
  const slideGripMin = query.slideGripMin !== undefined ? clamp(query.slideGripMin, 1.5, 9.5) : DEFAULT_SLIDE_GRIP;
  const speedKmh = Math.hypot(s.vel.x, s.vel.z) * 3.6;
  const speedTopKmh = Math.max(105, vehMaxSpeedMs * 3.6);
  // Keep 100% hard-turn authority all the way up to 90 km/h, easing gently only above 90 km/h
  const highEase = 1.0 - 0.22 * smoothstep(MIN_DRIFT_SPEED_KMH, speedTopKmh, speedKmh);
  // Exact 11 m minimum turning diameter (R_min = 5.5 m) at 50 deg full lock via Ackermann geometry
  const steerAbs = Math.abs(targetClamped);
  const ackermannTanRatio = steerAbs > 1e-4 ? (Math.tan(steerAbs * MAX_STEER_RAD) / TAN_MAX_STEER) : 0;
  const crawlBoost = gas && speedKmh < 12.0 ? (1.0 - smoothstep(4.0, 12.0, speedKmh)) * 0.55 * ackermannTanRatio : 0;
  const geomYawMag = Math.max((Math.abs(fwdSpeed) / MIN_TURN_RADIUS_M) * ackermannTanRatio, crawlBoost);
  const maxSafeYawMag = steerAbs * turnRateMax * highEase;
  const turnSign = fwdSpeed >= -0.4 ? 1 : -1;
  const steerDir = targetClamped >= 0 ? 1 : -1;
  const targetYawMag = Math.min(geomYawMag, maxSafeYawMag);

  // Strict 90 km/h zero-drift wall + real-life friction-circle throttle drift:
  // - Below 90 km/h: ZERO drift, ZERO slide on every surface (100% locked static tire grip + full hard turn).
  // - At/above 90 km/h: drifting depends on the ground's coefficient of friction (muRaw),
  //   strengthens when RACE (gas) + TURN are held continuously, and snaps back as soon as RACE is released.
  const muRaw = Math.max(0.22, (surf.mu || 1.0) * (surf.latScale || 1.0) * stageGripScale * vehGripMult * waterInfo.muMult * s.landGripRecover);
  const throttleActive = Boolean(gas);
  // Continuous throttle spends longitudinal tire friction budget, lowering lateral friction circle
  const throttleLatMult = throttleActive ? 0.62 : 1.0;
  const maxLatAccel = muRaw * throttleLatMult * 9.81;
  const demandedLatAccel = Math.abs(fwdSpeed * s.yawRate);
  const fricRatio = demandedLatAccel / Math.max(1.8, maxLatAccel);
  const brakeTapActive = speedKmh >= MIN_DRIFT_SPEED_KMH && s.brakeTapTimer > 0 && Math.abs(targetClamped) >= 0.45;
  const frictionWeakness = clamp((1.14 - muRaw) / 0.98, 0, 1); // road 0.01 < grass 0.54 < rocky 0.61 < gravel 0.68 < mud 0.92 < snow 0.98
  const turnThreshold = 0.66 - frictionWeakness * 0.22; // very strict on dry road (0.66), earlier on slick mud/snow (0.44)
  const hardTurn = Math.abs(targetClamped) >= turnThreshold || brakeTapActive;
  const overFrictionLimit = fricRatio >= 1.12 || (brakeTapActive && fricRatio >= 0.55);

  let slideFactor = 0;
  if (speedKmh >= MIN_DRIFT_SPEED_KMH && hardTurn && overFrictionLimit) {
    const spdRamp = smoothstep(MIN_DRIFT_SPEED_KMH, MIN_DRIFT_SPEED_KMH + 22.0, speedKmh);
    const overRamp = brakeTapActive
      ? smoothstep(0.50, 1.35, fricRatio)
      : smoothstep(1.06, 2.00, fricRatio);
    const strRamp = smoothstep(turnThreshold - 0.08, 0.96, Math.abs(targetClamped));
    // Surface friction weakness scales slide depth strongly: tarmac grips hard, gravel/mud/snow break wider
    const surfaceSlideMult = 0.42 + frictionWeakness * 0.58;
    // Holding RACE continuously drives power-slide; releasing RACE snaps grip back sharply
    const throttleDriftMult = brakeTapActive ? 1.0 : (throttleActive ? 1.0 : 0.06);
    slideFactor = clamp(spdRamp * overRamp * strRamp * surfaceSlideMult * throttleDriftMult, 0, 1);
  }

  let wantGrip = DEFAULT_BASE_GRIP - (DEFAULT_BASE_GRIP - slideGripMin) * slideFactor;
  if (brakeTapActive && fricRatio >= 0.55) {
    wantGrip = Math.min(wantGrip, BRAKE_TAP_GRIP);
  }
  if (speedKmh < MIN_DRIFT_SPEED_KMH) {
    wantGrip = DEFAULT_BASE_GRIP;
    s.targetGrip = DEFAULT_BASE_GRIP;
    s.grip = DEFAULT_BASE_GRIP;
  } else {
    s.targetGrip = wantGrip;
    // Snap back rapidly when releasing RACE / straightening; break smoothly when entering drift
    const gripRate = s.targetGrip < s.grip ? 5.6 : (throttleActive ? 4.8 : 10.5);
    s.grip += (s.targetGrip - s.grip) * (1 - Math.exp(-gripRate * dt));
  }

  // Mid-air pitch/roll control vs grounded subtle cornering body roll
  if (!touching && !bodyTouching) {
    _tLocal.x += (gas - brk) * 5200 * massWeightMult;          // Gas = nose up, Brake = nose down
    _tLocal.z += -targetClamped * 3800 * massWeightMult;       // Right = roll right, Left = roll left
  } else if (isGroundedUpright) {
    // Subtle cornering body roll torque driven by centripetal acceleration & lateral slip
    const centripetalLat = fwdSpeed * s.yawRate;
    const rollTorque = effMass * clamp(centripetalLat, -18, 18) * 0.50;
    _tLocal.z += rollTorque;
    // Pitch/roll damping keeps suspension planted through fast switches
    _tLocal.x -= s.angVel.x * effInertiaX * 1.4;
    _tLocal.z -= s.angVel.z * effInertiaZ * 2.0;
    // Grounded heading yaw is handled directly below via yawRate
    _tLocal.y = 0;
    s.angVel.y = 0;
  }

  // Integrate angular velocity & damping
  s.angVel.x += (_tLocal.x / effInertiaX) * dt;
  s.angVel.y += (_tLocal.y / effInertiaY) * dt;
  s.angVel.z += (_tLocal.z / effInertiaZ) * dt;
  const angDamp = Math.max(0, 1 - (touching || bodyTouching ? 2.1 : 0.15) * dt);
  s.angVel.x *= angDamp;
  s.angVel.y *= angDamp;
  s.angVel.z *= angDamp;

  // Integrate linear velocity & position
  const invM = 1 / effMass;
  s.vel.x += _F.x * invM * dt;
  s.vel.y += _F.y * invM * dt;
  s.vel.z += _F.z * invM * dt;

  // Separated Heading + Velocity Sliding Solver (grounded & upright)
  if (isGroundedUpright) {
    const targetYaw = s.hitStun <= 0 ? (turnSign * steerDir * targetYawMag) : 0;
    s.yawRate += (targetYaw - s.yawRate) * (1 - Math.exp(-9.5 * dt));
    const headingDelta = s.yawRate * dt;
    if (Math.abs(headingDelta) > 1e-8) {
      qSetFromAxisAngle(_dq, 0, 1, 0, -headingDelta);
      qMul(_tmpQ, _dq, s.quat);
      s.quat.x = _tmpQ.x;
      s.quat.y = _tmpQ.y;
      s.quat.z = _tmpQ.z;
      s.quat.w = _tmpQ.w;
      qNormalize(s.quat);
      applyQuat(_up, 0, 1, 0, s.quat);
      applyQuat(_fwd, 0, 0, -1, s.quat);
      applyQuat(_right, 1, 0, 0, s.quat);
    }

    // Recompute horizontal heading & right basis after yaw step
    const hLen = Math.hypot(_fwd.x, _fwd.z) || 1;
    const hfx = _fwd.x / hLen;
    const hfz = _fwd.z / hLen;
    const hrx = -hfz;
    const hrz = hfx;

    const steepCrossSlopeIdle = !gas && !brk && Math.abs(targetClamped) < 0.05 && _up.y < 0.925;
    if (!steepCrossSlopeIdle) {
      let vFwd = s.vel.x * hfx + s.vel.z * hfz;
      const vSideRaw = s.vel.x * hrx + s.vel.z * hrz;
      const preSpd = Math.hypot(vFwd, vSideRaw);
      let vSide = 0;
      if (speedKmh < MIN_DRIFT_SPEED_KMH && s.hitStun <= 0) {
        // Hard zero-drift / zero-slide lock below 60 km/h: 100% tire-to-ground tracking along heading
        // (preserve pure external broadside motion such as side-shove impacts where |vSide| >> |vFwd|)
        if (Math.abs(vFwd) >= Math.abs(vSideRaw) * 0.5) {
          vSide = 0;
          if (preSpd > 0.01) vFwd = Math.sign(vFwd || (fwdSpeed >= 0 ? 1 : -1)) * preSpd;
        } else {
          vSide = vSideRaw * Math.exp(-DEFAULT_BASE_GRIP * 0.5 * dt);
        }
      } else {
        const alreadySideSlipping = Math.abs(vSideRaw) > 2.2 && speedKmh >= MIN_DRIFT_SPEED_KMH;
        const inKineticSlide = slideFactor > 0.01 || s.grip < DEFAULT_BASE_GRIP - 1.5 || alreadySideSlipping;
        const effGrip = inKineticSlide
          ? (s.grip * (surf.latScale || 1.0) * stageGripScale * vehGripMult * waterInfo.muMult * s.landGripRecover)
          : Math.max(24.0, s.grip * Math.max(0.95, surf.latScale || 1.0) * Math.max(0.95, stageGripScale) * vehGripMult * s.landGripRecover);
        vSide = vSideRaw * Math.exp(-effGrip * dt);
      }

      // Soft cap lateral slip around 38–45 deg at driving speeds
      const absFwd = Math.abs(vFwd);
      if (preSpd > 3.5 && absFwd > 1.0) {
        const curSlipAbs = Math.atan2(Math.abs(vSide), absFwd);
        const softStart = (38 * Math.PI) / 180;
        if (curSlipAbs > softStart) {
          const span = MAX_SLIP_RAD - softStart;
          const cappedAngle = softStart + span * Math.tanh((curSlipAbs - softStart) / Math.max(0.01, span));
          const maxSide = absFwd * Math.tan(Math.min(cappedAngle, MAX_SLIP_RAD - 0.004));
          const capBlend = 1 - Math.exp(-22.0 * dt);
          vSide += (Math.sign(vSide) * maxSide - vSide) * capBlend;
          const hardMaxSide = absFwd * Math.tan(MAX_SLIP_RAD - 0.003);
          if (Math.abs(vSide) > hardMaxSide) vSide = Math.sign(vSide) * hardMaxSide;
        }
      }

      // Preserve most speed while sliding (lose only a modest tire scrub fraction)
      const postSpd = Math.hypot(vFwd, vSide);
      if (preSpd > 1.5 && postSpd < preSpd && absFwd > 0.5) {
        const scrubLoss = preSpd - postSpd;
        vFwd += Math.sign(vFwd) * scrubLoss * 0.72;
      }

      s.vel.x = vFwd * hfx + vSide * hrx;
      s.vel.z = vFwd * hfz + vSide * hrz;
    }
  }

  // Idle hill-hold parking brake so the car stays planted at 0 km/h on normal slopes when controls are released
  // (preserves natural gravity slide on extreme steep cross-slopes where groundNormY < 0.925)
  if (!gas && !brk && !wasAirborne && touching >= 2 && s.hitStun <= 0 && _up.y >= 0.925) {
    const curHorizSpd = Math.hypot(s.vel.x, s.vel.z);
    if (curHorizSpd < 2.2) {
      const holdDamp = Math.exp(-dt * 18.0);
      s.vel.x *= holdDamp;
      s.vel.z *= holdDamp;
      s.yawRate *= holdDamp;
      if (curHorizSpd < 0.14) {
        s.vel.x = 0;
        s.vel.z = 0;
        s.yawRate *= Math.exp(-dt * 24.0);
      }
    }
  }

  // Smooth ground-hugging crest clamp: suppresses upward spring catapult on undulations when grounded (relaxed in low gravity)
  if (!wasAirborne && touching >= 2 && s.vel.y > 0 && twistGravScale >= 0.8) {
    const slopeFollowVy = Math.max(0, fwdSpeed * Math.max(0, sinFwd));
    const maxUpKick = slopeFollowVy + 0.85;
    if (s.vel.y > maxUpKick) {
      s.vel.y += (maxUpKick - s.vel.y) * Math.min(1, dt * 18.0);
    }
  }

  s.pos.x = clamp(s.pos.x + s.vel.x * dt, -345, 345);
  s.pos.y += s.vel.y * dt;
  s.pos.z = clamp(s.pos.z + s.vel.z * dt, -345, 345);

  // Quaternion pitch/roll integration (and full 3-axis spin integration when airborne / flipped)
  const wyInt = isGroundedUpright ? 0 : s.angVel.y;
  const wLen = Math.hypot(s.angVel.x, wyInt, s.angVel.z);
  if (wLen > 1e-6) {
    qSetFromAxisAngle(_dq, s.angVel.x / wLen, wyInt / wLen, s.angVel.z / wLen, wLen * dt);
    qMul(_tmpQ, s.quat, _dq);
    s.quat.x = _tmpQ.x;
    s.quat.y = _tmpQ.y;
    s.quat.z = _tmpQ.z;
    s.quat.w = _tmpQ.w;
    qNormalize(s.quat);
  }

  // Airtime tracking & hard landing impact (Reference Code 1 line 95 + roof ground contact)
  if (touching === 0 && !bodyTouching) {
    s.airborne = true;
    s.airTime += dt;
    s.flipRestTimer = 0;
  } else {
    if (wasAirborne && s.airTime > 0.12) {
      if (s.airTime > 0.35) {
        s.bestAirTime = Math.max(s.bestAirTime || 0, s.airTime);
        s.lastAirTime = s.airTime;
      }
      const impactV = Math.max(0, -s.vel.y, maxCompVel * 0.7);
      if (impactV > 1.4) {
        s.landingImpact = Math.max(s.landingImpact, clamp(impactV / 8.2, 0, 1.8));
        s.landGripRecover = clamp(1.0 - impactV * 0.035, 0.65, 0.94);
        // Zero landing damage per user request
      }
    }
    s.airborne = false;
    s.airTime = 0;
  }

  // Progressive grip recovery after landing
  if (s.landGripRecover < 1.0 && !s.airborne) {
    s.landGripRecover = Math.min(1.0, s.landGripRecover + dt * 3.1);
  }

  // Resolve solid obstacles (rocks, cliffs, trees, destructibles)
  resolveObstacles(s, query, dt);

  // Re-derive basis & Euler telemetry from updated quaternion
  applyQuat(_up, 0, 1, 0, s.quat);
  applyQuat(_fwd, 0, 0, -1, s.quat);
  applyQuat(_right, 1, 0, 0, s.quat);

  s.x = s.pos.x;
  s.y = s.pos.y - COM_LOCAL_Y;
  s.z = s.pos.z;
  s.vx = s.vel.x;
  s.vy = s.vel.y;
  s.vz = s.vel.z;
  s.a = Math.atan2(_fwd.x, -_fwd.z);
  s.heading = s.a;
  s.pitch = Math.asin(clamp(_fwd.y, -1, 1));
  s.roll = Math.atan2(_right.y, _up.y);
  s.pitchVel = s.angVel.x;
  s.rollVel = s.angVel.z;
  s.airPitchVel = s.angVel.x;
  s.airRollVel = s.angVel.z;
  s.airYawVel = isGroundedUpright ? s.yawRate : -s.angVel.y;

  if (!isGroundedUpright) {
    const dyaw = s.a - prevA;
    const wrappedDyaw = dyaw > Math.PI ? dyaw - Math.PI * 2 : dyaw < -Math.PI ? dyaw + Math.PI * 2 : dyaw;
    s.yawRate = wrappedDyaw / Math.max(dt, 1e-4);
  }

  const fx = Math.sin(s.a), fz = -Math.cos(s.a);
  const rx = -fz, rz = fx;
  const curFwdSpeed = s.vx * fx + s.vz * fz;
  const curLatSpeed = s.vx * rx + s.vz * rz;
  s.v = curFwdSpeed;

  s.braking = !!(brk && curFwdSpeed > 0.5 && !s.airborne);
  s.reversing = !!(brk && curFwdSpeed <= 0.5 && !s.airborne);
  s.slipAngle = Math.atan2(curLatSpeed, Math.max(1.5, Math.abs(curFwdSpeed)));
  const curSpeedKmh = Math.hypot(s.vx, s.vz) * 3.6;
  s.drifting = !s.airborne && curSpeedKmh >= MIN_DRIFT_SPEED_KMH && Math.abs(s.slipAngle) > 0.22 && (Math.abs(curLatSpeed) > 3.0 || s.targetGrip < 15.0);

  // Flip detection & resting timer for Self-Right button
  if (!s.airborne && _up.y < 0.34) {
    s.flipped = true;
    if (Math.hypot(s.vx, s.vz) < 1.25) s.flipRestTimer = (s.flipRestTimer || 0) + dt;
    else s.flipRestTimer = 0;
  } else if (_up.y > 0.65 && !s.airborne) {
    s.flipped = false;
    s.flipRestTimer = 0;
  }

  // Acceleration telemetry & dynamic weight transfer ratio
  const dvx = (s.vx - prevVx) / Math.max(dt, 1e-4);
  const dvz = (s.vz - prevVz) / Math.max(dt, 1e-4);
  const measLong = dvx * fx + dvz * fz;
  const measLat = dvx * rx + dvz * rz;
  s.longAccel += (clamp(measLong, -28, 24) - s.longAccel) * (1 - Math.exp(-dt * 12));
  s.latAccel += (clamp(measLat, -24, 24) - s.latAccel) * (1 - Math.exp(-dt * 10));
  const rawFrontRatio = clamp(0.50 - (s.longAccel * 0.72) / (2.34 * PHYS_G) * 0.65, 0.30, 0.72);
  s.frontWeightRatio += (rawFrontRatio - s.frontWeightRatio) * (1 - Math.exp(-dt * 14));

  // Gearbox & RPM
  updateGearbox(s, curFwdSpeed, gas, brk, sinFwd, waterDepth, dt, vehGears);

  // Odometer & trip meters
  const stepDist = Math.hypot(s.pos.x - prevX, s.pos.z - prevZ);
  if (stepDist > 0 && stepDist < 12) {
    s.odometerM = (s.odometerM || 0) + stepDist;
    s.tripM = (s.tripM || 0) + stepDist;
  }

  // Wheel rotation (smooth slip fade near topSpeed so mud/gravel spin accurately under throttle)
  const slipSpeedFade = clamp((topSpeed - Math.abs(curFwdSpeed)) / Math.max(2.5, topSpeed * 0.25), 0.15, 1.0);
  const wheelSpinExtra = (gas && surf.wheelSpinBase > 0 && Math.abs(curFwdSpeed) < topSpeed * 0.99)
    ? surf.wheelSpinBase * (6.5 + (1 - surfMu) * 8.0) * slipSpeedFade
    : 0;
  s.wheelSlip = wheelSpinExtra > 0.2 ? clamp(wheelSpinExtra / 10.0, 0, 1.0) : 0;
  s.wheelSpin += ((curFwdSpeed + wheelSpinExtra * 0.35) / WHEEL_RADIUS) * dt;

  // Flexible rally roof antenna secondary spring
  const antTargetX = clamp(-s.latAccel * 0.025 - s.st * Math.abs(curFwdSpeed) * 0.012, -0.45, 0.45);
  const antTargetZ = clamp(-s.longAccel * 0.028 - curFwdSpeed * 0.014, -0.65, 0.35);
  s.antVX += (140 * (antTargetX - s.antX) - 7.5 * s.antVX) * dt;
  s.antVZ += (140 * (antTargetZ - s.antZ) - 7.5 * s.antVZ) * dt;
  s.antX = clamp(s.antX + s.antVX * dt, -0.7, 0.7);
  s.antZ = clamp(s.antZ + s.antVZ * dt, -0.8, 0.55);

  // Slip, water spray & dust telemetry
  const wet = waterDepth > 0.04;
  const latSlipTerm = curSpeedKmh >= MIN_DRIFT_SPEED_KMH ? Math.abs(curLatSpeed) / 4.2 : 0;
  s.slip = s.airborne
    ? 0
    : clamp(
        latSlipTerm + s.wheelSlip * 0.85 + (s.braking && Math.abs(curFwdSpeed) > 5.5 ? 0.72 * s.brakePressure : 0),
        0,
        1.5
      );
  const entrySplashBoost = s.waterEntryImpact > 0.05 ? s.waterEntryImpact * 1.25 : 0;
  s.waterSplash = !s.airborne && wet
    ? clamp(waterInfo.splashIntensity + s.landingImpact * 1.15 + entrySplashBoost, 0, 2.5)
    : 0;
  const surfDustBoost = surfaceName === 'gravel' ? 1.18 : surfaceName === 'mud' ? 0.92 : surfaceName === 'road' ? 0.94 : 1.02;
  s.dustAmount = !s.airborne && !wet
    ? clamp((Math.abs(curFwdSpeed) / 13) * surfDustBoost + s.slip * 0.95 + s.landingImpact * 1.4, 0, 2.2)
    : 0;
}

/**
 * Advances vehicle physics with 8 fixed substeps per frame (exact Reference Code 1 cadence).
 */
export function stepVehiclePhysics(s, input, query, dtRaw) {
  const dtTotal = Math.min(Math.max(dtRaw, 0), 0.066);
  s.landingImpact = 0;
  s.collisionImpact = 0;
  s.waterEntryImpact = 0;
  s.stoneBumpImpact = 0;
  s.rockHitCountFrame = 0;
  s.rolloverImpact = 0;
  s.airDragForce = 0;
  if (s.hitEvents) s.hitEvents.length = 0;
  else s.hitEvents = [];
  if (s.crashEvents) s.crashEvents.length = 0;
  else s.crashEvents = [];
  s.hitStun = Math.max(0, (s.hitStun || 0) - dtTotal);
  s.throttle = !!(input && input.gas) && s.hitStun <= 0;

  if (dtTotal <= 0) return s;

  pullExternalStateEdits(s);

  const steps = (query && query.substeps > 0) ? Math.min(8, Math.max(2, query.substeps | 0)) : SUBSTEPS;
  const subDt = dtTotal / steps;
  for (let i = 0; i < steps; i++) {
    stepSub(s, input, query, subDt);
  }
  writeSyncSnapshot(s);
  return s;
}
