/**
 * Pure, deterministic 4-wheel off-road rally vehicle dynamics & weight-transfer physics module.
 *
 * Key physics invariants:
 * 1. Fixed-timestep sub-stepping (<= 1/60s) for rock-solid consistency across 30-120 Hz & mobile.
 * 2. True gravity projection along both longitudinal & lateral terrain slope angles (sin/cos theta):
 *    - Realistic climbing speed on moderate hills (8-22 deg), heavy labor on steep slopes (28-36 deg),
 *      and genuine wheelspin/stall/rollback on near-vertical cliffs (> 40 deg).
 * 3. Curvature-based ballistic airborne launch: straight downhill slopes NEVER trigger false jumping,
 *    while sharp crests at speed launch naturally with tangent velocity and gravity.
 * 4. Hard wheel non-penetration clamp: tires compress instantly upward onto the exact ground mesh
 *    surface (never sinking inside the terrain or road) and droop smoothly into troughs/air.
 * 5. Combined Pacejka-lite grip circle & asymmetric bump/rebound suspension damping.
 * 6. Heavy inelastic steel crash response (zero rubber-ball bouncing).
 */
import { resolveMaterialImpact } from './materialPhysics.js';

export const WHEEL_OFFSETS = {
  FL: { right: -0.98, fwd: 1.18 },
  FR: { right: 0.98, fwd: 1.18 },
  RL: { right: -0.98, fwd: -1.16 },
  RR: { right: 0.98, fwd: -1.16 },
};

export const WHEEL_RADIUS = 0.52;
const GRAVITY = 18.0;
const AIR_GRAVITY = 12.2; // Weighty rally gravity arc
export const AIR_MIN_SPEED = 16.5;       // ~60 km/h minimum speed required to leave the ground off a sharp drop
export const AIR_MIN_DROP_GAP = 0.28;    // Minimum 28cm true vertical drop under the jeep (ignores bumps/crowns)
export const AIR_CREST_MIN_SPEED = 19.0; // ~68 km/h minimum speed to launch off a smooth hill crest
export const AIR_CREST_MIN_VY = 2.2;     // Strong upward slope velocity required before cresting
export const AIR_CREST_BREAK_DV = 2.6;   // Clear downward slope break required at the crest
export const AIR_RELAUNCH_COOLDOWN = 0.30; // Post-landing settle time prevents double-bouncing into air
const WHEELBASE = 2.34;
const TRACK_WIDTH = 1.96;
const MAX_SUB_DT = 1 / 60;
const MAX_SUBSTEPS = 4;

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

/**
 * Pure depth-based hydrodynamic model modeled after Forza Horizon 5 / SnowRunner / BeamNG:
 * - Shallow (< 0.36m, lower tread only): car retains near-full speed & throws huge sheets of spray.
 * - Hub-deep (0.36m - 0.72m): progressive bow-wave drag & mild grip softening ramp in smoothly.
 * - Deep (>= 0.72m, tires mostly/fully submerged): strong nonlinear v^2 hydrodynamic drag slows the jeep.
 */
export function computeWaterPhysics(waterDepth = 0, absSpeed = 0) {
  const depth = Math.max(0, waterDepth);
  if (depth <= 0.04) {
    return {
      wet: false,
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
  // 0 throughout shallow splash (< 0.36m), ramps smoothly 0->1 from 0.36m to 1.05m
  const wadeRatio = clamp((depth - 0.36) / 0.42, 0, 1);
  const deepRatio = clamp((depth - 0.62) / 0.48, 0, 1);
  const wadeCurve = wadeRatio * wadeRatio;
  const deepCurve = deepRatio * deepRatio;

  // Shallow water keeps grip crisp (~0.92); even deep water retains 4x4 crawling potential so you never get permanently trapped!
  const muMult = 1.0 - 0.08 * clamp(depth / 0.30, 0, 1) - 0.20 * wadeCurve - 0.12 * deepCurve;
  const engineMult = 1.0 - 0.02 * clamp(depth / 0.36, 0, 1) - 0.12 * wadeCurve - 0.18 * deepCurve;
  // Never slam top speed down in shallow puddles/fords
  const topSpeedCap = deepRatio > 0.02
    ? 29.5 - 11.5 * deepCurve - 5.2 * wadeRatio
    : 29.5 - 2.2 * wadeCurve;
  const rollResistAdd = 0.025 * clamp(depth / 0.30, 0, 1) + 0.26 * wadeCurve + 0.40 * deepCurve;
  // Real quadratic hydrodynamic drag F_d ~ rho * Cd * A_submerged * v^2
  const hydroCd = 0.0022 * clamp(depth / 0.35, 0, 1) + 0.024 * wadeCurve + 0.056 * deepCurve;
  const hydroDragDecel = hydroCd * absSpeed * absSpeed;
  // Dramatic splash spray even in shallow high-speed water (scales with speed^2 + depth)!
  const spdNorm = clamp(absSpeed / 10.5, 0, 2.2);
  const splashIntensity = clamp(
    (0.28 + spdNorm * spdNorm * 0.95) * (0.48 + clamp(depth / 0.42, 0, 1.15)),
    0,
    2.4
  );

  return {
    wet: true,
    submerge,
    deepRatio,
    muMult: clamp(muMult, 0.56, 1.0),
    engineMult: clamp(engineMult, 0.65, 1.0),
    topSpeedCap,
    rollResistAdd,
    hydroDragDecel,
    splashIntensity,
  };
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
    wheelSpin: 0,
    wheelY: { FL: 0, FR: 0, RL: 0, RR: 0 },
    wheelComp: { FL: 0, FR: 0, RL: 0, RR: 0 },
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
    dustAmount: 0,
    braking: false,
    reversing: false,
    throttle: false,
    hitStun: 0,
    slopeSin: 0,
    groundNormY: 1,
    carDamage: 0,
    damageSide: 0,
    hitEvents: [],
  };
}

function stepSingle(s, input, query, dt) {
  const { gas = 0, brk = 0, steerTarget = 0 } = input;
  const prevVx = s.vx;
  const prevVz = s.vz;

  // Smooth steering response (faster recentering than turn-in for tactile weight)
  const steerRate = Math.abs(steerTarget) < Math.abs(s.st) ? 14.5 : 9.2;
  s.st += (clamp(steerTarget, -1, 1) - s.st) * (1 - Math.exp(-dt * steerRate));

  const fx0 = Math.sin(s.a);
  const fz0 = -Math.cos(s.a);
  const rx0 = -fz0;
  const rz0 = fx0;

  let fwdSpeed = s.vx * fx0 + s.vz * fz0;
  let latSpeed = s.vx * rx0 + s.vz * rz0;

  const waterDepth = query.waterDepthAt ? query.waterDepthAt(s.x, s.z) : query.waterAt(s.x, s.z) ? 0.55 : 0;
  const waterInfo = computeWaterPhysics(waterDepth, Math.abs(fwdSpeed));
  const wet = waterInfo.wet;
  const road = query.onRoadAt(s.x, s.z);
  const rocky = query.rockyAt(s.x, s.z);
  const snow = query.snowAt(s.x, s.z, s.y);

  // Sample exact 4-corner wheel contact heights
  const wGrounds = {};
  let sumG = 0;
  let maxCornerG = -1e9;
  for (const key of ['FL', 'FR', 'RL', 'RR']) {
    const off = WHEEL_OFFSETS[key];
    const wx = s.x + rx0 * off.right + fx0 * off.fwd;
    const wz = s.z + rz0 * off.right + fz0 * off.fwd;
    const wg = query.groundAt(wx, wz);
    wGrounds[key] = wg;
    sumG += wg;
    if (wg > maxCornerG) maxCornerG = wg;
  }
  const avgGround = sumG * 0.25;
  const centerGround = query.groundAt(s.x, s.z);
  // Chassis datum sits cleanly on the average plane while never dropping deep under a high corner
  const supportGround = Math.max(centerGround, avgGround, maxCornerG - 0.36);

  // True 3D terrain slope angles & surface normal
  const frontG = (wGrounds.FL + wGrounds.FR) * 0.5;
  const rearG = (wGrounds.RL + wGrounds.RR) * 0.5;
  const leftG = (wGrounds.FL + wGrounds.RL) * 0.5;
  const rightG = (wGrounds.FR + wGrounds.RR) * 0.5;
  const dhFwd = frontG - rearG;
  const dhRight = rightG - leftG;
  const slopeFwdLen = Math.hypot(WHEELBASE, dhFwd);
  const slopeRightLen = Math.hypot(TRACK_WIDTH, dhRight);
  const sinFwd = dhFwd / slopeFwdLen;     // + = uphill ahead, - = downhill ahead
  const sinRight = dhRight / slopeRightLen; // + = higher on right side
  const sinTotal = Math.min(0.95, Math.hypot(sinFwd, sinRight));
  const cosNormal = Math.sqrt(Math.max(0.08, 1 - sinTotal * sinTotal));
  s.slopeSin = sinFwd;
  s.groundNormY = cosNormal;

  // Surface grip & power coefficients (shallow water barely cuts grip/speed; deep water adds real drag)
  const baseMu = snow ? 0.48 : road ? 1.0 : rocky > 0.35 ? 0.78 : 0.82;
  const surfaceMu = baseMu * waterInfo.muMult;
  // Normal force drops on steep slopes (cos(theta)) and subtly with deep-water buoyancy
  const buoyancyLoad = 1.0 - waterInfo.deepRatio * 0.16;
  const tractionFactor = clamp(surfaceMu * (0.35 + 0.65 * cosNormal) * buoyancyLoad, 0.22, 1.05);

  const wasAirborne = s.airborne;
  s.airCooldown = Math.max(0, (s.airCooldown || 0) - dt);
  // Note: Only enter airborne here if clearly floating well above the ground (never from uphill step or bump!)
  if (s.y - supportGround > 0.55 && s.vy > -2.5 && s.airCooldown <= 0) {
    s.airborne = true;
    s.airTime += dt;
  }

  let appliedLongAccel = 0;
  let wheelSpinExtra = 0;

  if (!s.airborne) {
    const terrainTop = road ? 29.5 : snow ? 20.5 : rocky > 0.35 ? 21.5 : 23.5;
    const topSpeed = Math.min(terrainTop, waterInfo.topSpeedCap);

    // Automatic 4x4 Low-Range crawler gear boost at climb/pit speeds so the jeep can ALWAYS climb real mountains & escape deep pits!
    const baseEngine = road ? 16.5 : snow ? 12.8 : 14.8;
    const rawEngine = baseEngine * waterInfo.engineMult;
    const lowGearBoost = fwdSpeed < 10.5 ? 1.0 + (1.0 - clamp(fwdSpeed / 10.5, 0, 1)) * 0.58 : 1.0;

    if (gas && s.hitStun <= 0) {
      const speedRatio = clamp(fwdSpeed / topSpeed, -0.5, 1.0);
      // Strong low-range diesel torque off the line and on steep hills; gentle taper toward top speed
      const torqueCurve = fwdSpeed < 6 ? 1.12 : 1 - speedRatio * 0.88;
      // Keep healthy climbing grip even on 28-35° mountain slopes (normal force drops cleanly above ~36°)
      const climbTraction = sinFwd > 0.14 && sinFwd < 0.58 ? Math.max(tractionFactor, 0.86) : tractionFactor;
      let driveAccel = rawEngine * lowGearBoost * Math.max(0, torqueCurve) * climbTraction;

      // Hard physical limit ONLY on near-vertical cliffs (> 36°, sin > 0.58)
      if (sinFwd > 0.58) {
        const cliffFactor = clamp(1 - (sinFwd - 0.58) / 0.16, 0.05, 1.0);
        driveAccel *= cliffFactor;
        wheelSpinExtra = (1 - cliffFactor) * 14.0;
      }
      fwdSpeed += driveAccel * dt;
      appliedLongAccel += driveAccel;
    }

    s.braking = !!(brk && fwdSpeed > 0.5);
    s.reversing = !!(brk && fwdSpeed <= 0.5);

    if (brk) {
      if (fwdSpeed > 0.5) {
        const bDecel = (snow ? 11.5 : road ? 22.0 : 17.5) * waterInfo.muMult * (0.45 + 0.55 * cosNormal);
        fwdSpeed = Math.max(0, fwdSpeed - bDecel * dt);
        appliedLongAccel -= bDecel;
      } else if (fwdSpeed > -10.5) {
        // Strong 4x4 low-range reverse torque to easily back out of any deep ravine or riverbank
        const revAccel = 11.8 * Math.max(tractionFactor, 0.82);
        fwdSpeed -= revAccel * dt;
        appliedLongAccel -= revAccel;
      }
    }

    // True projected gravity force along both forward & lateral slope axes!
    const slopePullFwd = GRAVITY * sinFwd * (sinFwd > 0 ? 1.05 : 0.72);
    const slopePullLat = GRAVITY * sinRight * 0.48;
    const baseRoll = road ? 0.14 : rocky > 0.35 ? 0.30 : 0.23;
    const rollResist = baseRoll + waterInfo.rollResistAdd;

    // Natural downhill engine braking so descending mountains stays controlled & weighty
    let engineBrake = 0;
    if (sinFwd < -0.14 && !gas) {
      engineBrake = Math.sign(fwdSpeed) * Math.min(4.8, Math.abs(fwdSpeed) * 0.22);
    }
    if (!gas && !brk) {
      const coastDecel = Math.sign(fwdSpeed) * Math.min(2.8, Math.abs(fwdSpeed) * 2.6);
      fwdSpeed -= coastDecel * dt;
      appliedLongAccel -= coastDecel * 0.55;
    }

    // Progressive quadratic hydrodynamic drag (zero sudden slowdown in shallow splash water!)
    const hydroDrag = Math.sign(fwdSpeed) * waterInfo.hydroDragDecel;
    fwdSpeed -= (slopePullFwd + fwdSpeed * rollResist + engineBrake + hydroDrag) * dt;
    // Clamp runaway speed on long mountain descents (terminal speed ~35 m/s on road / 28.5 off-road)
    fwdSpeed = clamp(fwdSpeed, -11.0, road ? 35.0 : 28.5);

    // Side-slope gravity pulls tires laterally downhill on steep cross-slopes
    latSpeed -= slopePullLat * (1 - clamp(surfaceMu * 0.55, 0, 0.72)) * dt;

    // Combined Pacejka-lite grip circle: heavy braking/accel eats slightly into lateral cornering grip
    const loadRatio = clamp(Math.abs(appliedLongAccel) / 26.0, 0, 0.42);
    const baseGrip = (snow ? 1.85 : road ? 5.6 : 3.4) * waterInfo.muMult;
    const grip = baseGrip * (0.45 + 0.55 * cosNormal) * (1 - loadRatio);
    latSpeed *= Math.exp(-grip * dt);

    // Speed-sensitive steering yaw authority (smooth even at crawl & reverse)
    const steerSign = Math.abs(fwdSpeed) < 0.18 ? 0 : clamp(fwdSpeed / 2.2, -1, 1);
    const steerAuthority = (2.22 * steerSign / (1 + Math.abs(fwdSpeed) / 46)) * (0.55 + 0.45 * cosNormal);
    s.a += s.st * steerAuthority * dt;
  } else {
    s.braking = false;
    s.reversing = false;
    // Gentle air drag & minimal mid-air yaw control
    fwdSpeed *= Math.exp(-0.10 * dt);
    latSpeed *= Math.exp(-0.16 * dt);
    s.a += s.st * 0.22 * clamp(fwdSpeed / 10, -1, 1) * dt;
  }

  const fx = Math.sin(s.a);
  const fz = -Math.cos(s.a);
  const rx = -fz;
  const rz = fx;
  s.vx = fx * fwdSpeed + rx * latSpeed;
  s.vz = fz * fwdSpeed + rz * latSpeed;
  s.v = fwdSpeed;

  // Compute longitudinal & lateral G for weight transfer
  const dvx = (s.vx - prevVx) / Math.max(dt, 0.001);
  const dvz = (s.vz - prevVz) / Math.max(dt, 0.001);
  const measLong = dvx * fx + dvz * fz;
  const measLat = dvx * rx + dvz * rz;
  s.longAccel += (clamp(appliedLongAccel * 0.6 + measLong * 0.4, -28, 24) - s.longAccel) * (1 - Math.exp(-dt * 12));
  s.latAccel += (clamp(measLat, -24, 24) - s.latAccel) * (1 - Math.exp(-dt * 10));

  // Horizontal integration + world bounds
  let nx = clamp(s.x + s.vx * dt, -345, 345);
  let nz = clamp(s.z + s.vz * dt, -345, 345);

  // Real-life material-aware collision & permanent destruction solver (zero rubber-ball bouncing & zero hold-gas grinding!)
  const carRadius = 1.25;
  for (let i = 0; i < query.obstacles.length; i++) {
    const o = query.obstacles[i];
    if (o && o.broken) continue;
    const isArr = Array.isArray(o);
    if (!isArr && o.hitCooldown > 0) {
      o.hitCooldown = Math.max(0, o.hitCooldown - dt);
    }
    const ox = isArr ? o[0] : o.x;
    const oz = isArr ? o[1] : o.z;
    const oRad = isArr ? o[2] : o.r;
    const oType = isArr ? 'rock' : (o.type || 'rock');
    const prevHp = isArr ? 1.0 : (o.hp !== undefined ? o.hp : 1.0);
    const minDist = oRad + carRadius;
    const dx = nx - ox;
    const dz = nz - oz;
    const distSq = dx * dx + dz * dz;
    if (distSq < minDist * minDist) {
      const dist = Math.sqrt(distSq) || 0.001;
      const nmx = dx / dist;
      const nmz = dz / dist;
      const vn = s.vx * nmx + s.vz * nmz;
      if (vn < 0) {
        const impact = -vn;
        const speedMag = Math.hypot(s.vx, s.vz) || 0.001;
        const headOn = clamp(impact / speedMag, 0, 1);

        // If already in hitCooldown (e.g. still pressing gas into the same obstacle), hold solid contact without extra damage!
        if (!isArr && o.hitCooldown > 0) {
          nx = ox + nmx * minDist;
          nz = oz + nmz * minDist;
          const vtX = s.vx - vn * nmx;
          const vtZ = s.vz - vn * nmz;
          s.vx = vtX * 0.68;
          s.vz = vtZ * 0.68;
          continue;
        }

        const res = resolveMaterialImpact({ type: oType, impactSpeed: impact, headOn, prevHp });
        const cross = fx * nmz - fz * nmx;

        if (!isArr) {
          o.hp = res.nextHp;
          if (res.brokenNow) o.broken = true;
          if (res.damagedNow || res.brokenNow || res.carDamageAdd > 0.005) {
            o.hitCooldown = 0.45;
          }
        }

        const vtX = s.vx - vn * nmx;
        const vtZ = s.vz - vn * nmz;

        if (res.passThrough) {
          // Smashing through soft/medium material keeps realistic fraction of forward speed!
          s.vx = vtX * res.tangentKeep + (vn * res.normalKeep) * nmx;
          s.vz = vtZ * res.tangentKeep + (vn * res.normalKeep) * nmz;
        } else {
          // Hard surviving element stops & scrapes vehicle with minimal elastic bounce
          nx = ox + nmx * minDist;
          nz = oz + nmz * minDist;
          const bounceN = -vn * res.restitution;
          s.vx = vtX * res.tangentKeep + nmx * bounceN;
          s.vz = vtZ * res.tangentKeep + nmz * bounceN;
        }

        if (res.damagedNow || res.brokenNow || res.carDamageAdd > 0.005) {
          const hardAmt = 0.25 + 0.75 * res.mat.hardness;
          s.pitchVel -= clamp(impact * 0.22 * hardAmt * (0.4 + 0.6 * headOn), 0, 2.8);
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
            s.carDamage = clamp(s.carDamage + res.carDamageAdd * dMult, 0, 1);
            s.damageSide = clamp(s.damageSide * 0.7 + cross * 0.6, -1, 1);
          }
          if (impact > s.collisionImpact) {
            s.collisionImpact = impact;
            s.collisionX = ox + nmx * oRad;
            s.collisionZ = oz + nmz * oRad;
          }
        }
        if (!isArr && (res.brokenNow || res.damagedNow)) {
          s.hitEvents.push({
            obstacle: o,
            type: oType,
            broken: res.brokenNow,
            hp: res.nextHp,
            impact,
            dirX: -nmx,
            dirZ: -nmz,
            hitX: ox + nmx * oRad,
            hitZ: oz + nmz * oRad,
            debrisColor: res.mat.debrisColor,
            debrisCount: res.mat.debrisCount,
            hardness: res.mat.hardness,
          });
        }
      } else if (isArr || (!o.broken && o.type !== 'foliage')) {
        nx = ox + nmx * minDist;
        nz = oz + nmz * minDist;
      }
    }
  }
  s.x = nx;
  s.z = nz;

  // Resample exact ground mesh heights beneath every wheel at new position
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
    nextAvgG += wg;
    if (wg > nextMaxCornerG) nextMaxCornerG = wg;
  }
  nextAvgG *= 0.25;
  const targetG = Math.max(nextCenterG, nextAvgG, nextMaxCornerG - 0.36);

  // Vertical dynamics: realistic rally airtime over crests at speed (NO kangaroo jumping on straight downhill slopes!)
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
        s.susV -= clamp(impactV * 0.62, 0.5, 4.6);
        s.pitchVel += clamp(s.longAccel * 0.012, -0.45, 0.45);
      }
      s.airTime = 0;
    }
  } else {
    const gVel = clamp((targetG - s.y) / Math.max(dt, 0.001), -18, 18);
    // Expected free-fall position continuing with current tangent vertical velocity under gravity
    const ballisticY = s.y + s.vy * dt - 0.5 * AIR_GRAVITY * dt * dt;
    // Strict minimum airtime criteria: normal bumps, road crowns & moderate-speed hills stay firmly planted!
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
      // Preserve real tangent momentum only (no artificial upward boost!)
      s.vy = clamp(s.vy * 0.96, -5.5, 10.5);
      s.y = Math.max(targetG, s.y + s.vy * dt);
    } else {
      // Plush off-road suspension: filter out tiny micro-bump chatter (< 0.22 m/s), absorb real bumps smoothly!
      const spdBumpGain = 0.048 + clamp(Math.abs(fwdSpeed) / 22.0, 0, 1.0) * 0.135;
      const surfaceRough = road ? 0.62 : rocky > 0.35 ? 1.18 : 0.92;
      const rawJolt = clamp(gVel - s.vy, -14, 14);
      const vertJolt = Math.abs(rawJolt) < 0.22 ? 0 : rawJolt - Math.sign(rawJolt) * 0.22;
      s.susV -= clamp(vertJolt * spdBumpGain * surfaceRough, -2.5, 2.5);
      // Smooth pitch weight transfer without nervous chatter
      const nextF = (wHeights.FL + wHeights.FR) * 0.5;
      const nextR = (wHeights.RL + wHeights.RR) * 0.5;
      s.pitchVel += clamp(((nextF - nextR) - (frontG - rearG)) * Math.abs(fwdSpeed) * 0.055, -0.55, 0.55);
      // Tight vertical tracking on straight slopes so downhill acceleration never triggers false hops
      s.vy += (gVel - s.vy) * (1 - Math.exp(-dt * 22));
      s.y = targetG;
    }
  }

  // Plush heavy-duty long-travel coil-over suspension (planted heavy SUV, absorbs landings deeply with zero buzz!)
  const susK = s.airborne ? 20 : 48;
  const isRebound = s.susV > 0;
  const absSusV = Math.abs(s.susV);
  const hiSpeedValve = absSusV > 0.75 ? Math.min(4.2, (absSusV - 0.75) * 2.8) : 0;
  const susC = s.airborne ? 5.2 : (isRebound ? 12.8 : 9.0) + hiSpeedValve;
  const susTarget = s.airborne ? 0.16 : 0;
  s.susV += (susK * (susTarget - s.sus) - susC * s.susV) * dt;
  s.sus = clamp(s.sus + s.susV * dt, -0.22, 0.28);

  // Target terrain pitch & roll from the 4 actual wheel contact patches
  const tFront = (wHeights.FL + wHeights.FR) * 0.5;
  const tRear = (wHeights.RL + wHeights.RR) * 0.5;
  const tLeft = (wHeights.FL + wHeights.RL) * 0.5;
  const tRight = (wHeights.FR + wHeights.RR) * 0.5;
  const terrainPitch = s.airborne ? clamp(s.vy * 0.032, -0.28, 0.28) : Math.atan2(tFront - tRear, WHEELBASE);
  const terrainRoll = s.airborne ? s.roll * 0.96 : Math.atan2(tRight - tLeft, TRACK_WIDTH);

  // Weight transfer torques: squat under gas, nose-dive under brake, body roll in turns
  const squatDivePitch = clamp(s.longAccel * 0.0068, -0.12, 0.10);
  const bodyRoll = clamp(s.st * clamp(Math.abs(fwdSpeed) / 14, 0, 1.2) * Math.sign(fwdSpeed || 1) * 0.10 + s.latAccel * 0.0032, -0.18, 0.18);

  const wantPitch = terrainPitch + squatDivePitch;
  const wantRoll = terrainRoll + bodyRoll;

  // Heavy overdamped chassis angular springs (wheels dance freely while cabin stays composed & solid!)
  s.pitchVel += (38 * (wantPitch - s.pitch) - 10.4 * s.pitchVel) * dt;
  s.rollVel += (36 * (wantRoll - s.roll) - 9.8 * s.rollVel) * dt;
  s.pitch = clamp(s.pitch + s.pitchVel * dt, -0.62, 0.62);
  s.roll = clamp(s.roll + s.rollVel * dt, -0.54, 0.54);

  // HARD NON-PENETRATION WHEEL MOUNT:
  // Wheels droop smoothly downward into troughs/air, and compress INSTANTLY upward onto the exact ground surface!
  // This mathematically guarantees tires NEVER sink below the terrain or road on ANY corner of the map.
  for (const key of ['FL', 'FR', 'RL', 'RR']) {
    const exactOffset = wHeights[key] - s.y;
    if (s.airborne) {
      const airDroop = clamp(-0.18, exactOffset, 0.12);
      s.wheelY[key] += (airDroop - s.wheelY[key]) * (1 - Math.exp(-dt * 18));
      // Even in air, never let a falling tire clip underground!
      if (s.wheelY[key] < exactOffset) s.wheelY[key] = exactOffset;
    } else {
      const clampedTarget = clamp(exactOffset, -0.36, 0.62);
      if (clampedTarget >= s.wheelY[key]) {
        // Instant upward compression prevents tire clipping into ground on bumps/ridges
        s.wheelY[key] = clampedTarget;
      } else {
        // Smooth rebound droop into dips/potholes
        s.wheelY[key] += (clampedTarget - s.wheelY[key]) * (1 - Math.exp(-dt * 24));
      }
      // Absolute floor guarantee: world tire bottom >= exact ground height
      if (s.y + s.wheelY[key] < wHeights[key]) {
        s.wheelY[key] = wHeights[key] - s.y;
      }
    }
    s.wheelComp[key] = clamp(s.wheelY[key] / 0.28, -1, 1);
  }

  // Wheel rotation angle driven by forward speed + uphill wheelspin when stalling on steep cliffs
  s.wheelSpin += ((fwdSpeed + wheelSpinExtra * 0.35) / WHEEL_RADIUS) * dt;

  // Secondary spring for flexible rally roof whip antenna
  const antTargetX = clamp(-s.latAccel * 0.025 - s.st * Math.abs(fwdSpeed) * 0.012, -0.45, 0.45);
  const antTargetZ = clamp(-s.longAccel * 0.028 - fwdSpeed * 0.014, -0.65, 0.35);
  s.antVX += (140 * (antTargetX - s.antX) - 7.5 * s.antVX) * dt;
  s.antVZ += (140 * (antTargetZ - s.antZ) - 7.5 * s.antVZ) * dt;
  s.antX = clamp(s.antX + s.antVX * dt, -0.7, 0.7);
  s.antZ = clamp(s.antZ + s.antVZ * dt, -0.8, 0.55);

  // Slip & surface particle emission intensities
  const spinSlip = wheelSpinExtra > 0.5 ? clamp(wheelSpinExtra / 10, 0, 0.85) : 0;
  s.slip = s.airborne ? 0 : clamp(Math.abs(latSpeed) / 4.2 + spinSlip + (s.braking && Math.abs(fwdSpeed) > 5.5 ? 0.72 : 0), 0, 1.5);
  s.waterSplash = !s.airborne && wet ? clamp(waterInfo.splashIntensity + s.landingImpact * 1.15, 0, 2.5) : 0;
  s.dustAmount =
    !s.airborne && !wet
      ? clamp((Math.abs(fwdSpeed) / 13) * (road ? 0.92 : 1.05) + s.slip * 0.95 + s.landingImpact * 1.4, 0, 2.2)
      : 0;
}

/**
 * Advances vehicle physics using fixed-timestep sub-steps for stable, frame-rate-independent
 * contact handling across desktop, mobile Android, and low-FPS devices.
 */
export function stepVehiclePhysics(s, input, query, dtRaw) {
  const dtTotal = Math.min(Math.max(dtRaw, 0), 0.066);
  s.landingImpact = 0;
  s.collisionImpact = 0;
  if (s.hitEvents) s.hitEvents.length = 0;
  else s.hitEvents = [];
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
