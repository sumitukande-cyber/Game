/**
 * Pure, deterministic 4-wheel vehicle dynamics & weight-transfer physics module.
 * Handles airborne gravity, 4-corner independent suspension heights, acceleration squat,
 * braking dive, cornering body roll, surface-responsive grip, and sliding obstacle collisions.
 */

export const WHEEL_OFFSETS = {
  FL: { right: -0.98, fwd: 1.18 },
  FR: { right: 0.98, fwd: 1.18 },
  RL: { right: -0.98, fwd: -1.16 },
  RR: { right: 0.98, fwd: -1.16 },
};

export const WHEEL_RADIUS = 0.52;
const GRAVITY = 21.0;

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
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
  };
}

/**
 * Advances vehicle physics by `dt` seconds.
 * `input`: { gas, brk, steerTarget } (steerTarget in [-1, 1])
 * `query`: {
 *   groundAt(x, z): number,
 *   waterAt(x, z): boolean,
 *   waterDepthAt?(x, z): number,
 *   onRoadAt(x, z): boolean,
 *   rockyAt(x, z): number,
 *   snowAt(x, z, y): boolean,
 *   obstacles: Array<[ox, oz, radius]>
 * }
 */
export function stepVehiclePhysics(s, input, query, dtRaw) {
  const dt = Math.min(Math.max(dtRaw, 0), 0.05);
  const { gas = 0, brk = 0, steerTarget = 0 } = input;

  s.landingImpact = 0;
  s.collisionImpact = 0;
  s.hitStun = Math.max(0, (s.hitStun || 0) - dt);
  s.throttle = !!gas && s.hitStun <= 0;

  // Smooth steering response (faster recentering than turn-in for tactile weight)
  const steerRate = Math.abs(steerTarget) < Math.abs(s.st) ? 14 : 9.5;
  s.st += (clamp(steerTarget, -1, 1) - s.st) * (1 - Math.exp(-dt * steerRate));

  const prevVx = s.vx;
  const prevVz = s.vz;
  const fx0 = Math.sin(s.a);
  const fz0 = -Math.cos(s.a);
  const rx0 = -fz0;
  const rz0 = fx0;

  let fwdSpeed = s.vx * fx0 + s.vz * fz0;
  let latSpeed = s.vx * rx0 + s.vz * rz0;

  const waterDepth = query.waterDepthAt ? query.waterDepthAt(s.x, s.z) : query.waterAt(s.x, s.z) ? 0.55 : 0;
  const wet = waterDepth > 0.05;
  const road = query.onRoadAt(s.x, s.z);
  const rocky = query.rockyAt(s.x, s.z);
  const snow = query.snowAt(s.x, s.z, s.y);

  // Sample 4-corner wheel ground contact patches
  const wHeights = {};
  const wGrounds = {};
  let sumG = 0;
  for (const key of ['FL', 'FR', 'RL', 'RR']) {
    const off = WHEEL_OFFSETS[key];
    const wx = s.x + rx0 * off.right + fx0 * off.fwd;
    const wz = s.z + rz0 * off.right + fz0 * off.fwd;
    const wg = query.groundAt(wx, wz);
    wGrounds[key] = wg;
    sumG += wg;
  }
  const avgGround = sumG * 0.25;
  const centerGround = query.groundAt(s.x, s.z);
  const maxCornerG = Math.max(wGrounds.FL, wGrounds.FR, wGrounds.RL, wGrounds.RR);
  // Keep body supported cleanly over ridges without floating too high above troughs
  const supportGround = Math.max(centerGround, avgGround, maxCornerG - 0.34);

  // Ground contact & true airborne ballistic gravity (do NOT trigger airborne just from climbing uphill!)
  const groundGap = s.y - supportGround;
  const wasAirborne = s.airborne;
  if (groundGap > 0.22) {
    s.airborne = true;
    s.airTime += dt;
  }

  let appliedLongAccel = 0;
  if (!s.airborne) {
    const frontG = (wGrounds.FL + wGrounds.FR) * 0.5;
    const rearG = (wGrounds.RL + wGrounds.RR) * 0.5;
    const slope = (frontG - rearG) / 2.34;
    const wetFactor = clamp(waterDepth / 0.85, 0, 1);

    const topSpeed = wet ? 17.5 - wetFactor * 7.5 : road ? 31.5 : snow ? 23.0 : 25.0;
    const engineForce = wet ? 14.5 - wetFactor * 5.2 : road ? 19.2 : snow ? 13.0 : 14.8;

    if (gas && s.hitStun <= 0) {
      const accel = engineForce * (1 - clamp(fwdSpeed / topSpeed, 0, 1));
      fwdSpeed += accel * dt;
      appliedLongAccel += accel;
    }

    s.braking = !!(brk && fwdSpeed > 0.45);
    s.reversing = !!(brk && fwdSpeed <= 0.45);

    if (brk) {
      if (fwdSpeed > 0.45) {
        const bDecel = snow ? 13 : wet ? 16 : road ? 26 : 21;
        fwdSpeed = Math.max(0, fwdSpeed - bDecel * dt);
        appliedLongAccel -= bDecel;
      } else if (fwdSpeed > -9.5) {
        fwdSpeed -= 8.5 * dt;
        appliedLongAccel -= 8.5;
      }
    }

    // Slope gravity, rolling resistance, hydrodynamic water drag, and engine braking
    const rollResist = wet ? 0.45 + wetFactor * 0.95 : road ? 0.11 : rocky > 0.3 ? 0.24 : 0.18;
    const slopePull = clamp(slope, -0.58, 0.58) * 9.5;
    fwdSpeed -= (slopePull + fwdSpeed * rollResist) * dt;
    if (!gas && !brk) {
      const coastDecel = Math.sign(fwdSpeed) * Math.min(2.4, Math.abs(fwdSpeed) * 3.0);
      fwdSpeed -= coastDecel * dt;
      appliedLongAccel -= coastDecel * 0.6;
    }

    // Lateral tire grip (playful slide on dirt, looser on snow/wet)
    const grip = wet ? 2.8 : snow ? 1.8 : road ? 5.8 : 3.5;
    latSpeed *= Math.exp(-grip * dt);

    // Responsive speed-sensitive steering yaw authority (smooth even at crawl & reverse)
    const steerSign = Math.abs(fwdSpeed) < 0.2 ? 0 : clamp(fwdSpeed / 2.2, -1, 1);
    const steerAuthority = 2.25 * steerSign / (1 + Math.abs(fwdSpeed) / 48);
    s.a += s.st * steerAuthority * dt;
  } else {
    s.braking = false;
    s.reversing = false;
    // Slight air drag & tiny mid-air yaw inertia
    fwdSpeed *= Math.exp(-0.08 * dt);
    latSpeed *= Math.exp(-0.15 * dt);
    s.a += s.st * 0.25 * clamp(fwdSpeed / 10, -1, 1) * dt;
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

  // Heavy inelastic steel crash response (zero rubber-ball bouncing!):
  // Head-on impacts crumple to a dead thud with nose-dive & brief hit-stun; glances scrape & yaw!
  const carRadius = 1.25;
  for (let i = 0; i < query.obstacles.length; i++) {
    const o = query.obstacles[i];
    const ox = o[0];
    const oz = o[1];
    const minDist = o[2] + carRadius;
    const dx = nx - ox;
    const dz = nz - oz;
    const distSq = dx * dx + dz * dz;
    if (distSq < minDist * minDist) {
      const dist = Math.sqrt(distSq) || 0.001;
      const nmx = dx / dist;
      const nmz = dz / dist;
      // Push cleanly outside overlap without elastic spring-back
      nx = ox + nmx * minDist;
      nz = oz + nmz * minDist;
      const vn = s.vx * nmx + s.vz * nmz;
      if (vn < 0) {
        const impact = -vn;
        const speedMag = Math.hypot(s.vx, s.vz) || 0.001;
        const headOn = clamp(impact / speedMag, 0, 1); // 1.0 = square nose impact, 0.0 = side scrape

        // Decompose into normal & tangent components
        const vtX = s.vx - vn * nmx;
        const vtZ = s.vz - vn * nmz;

        // Almost zero bounce (heavy 2-ton chassis absorbs energy into frame/tires)
        const restitution = headOn > 0.55 ? 0.0 : 0.02;
        const bounceN = -vn * restitution;

        // Strong scraping friction slows tangent slide realistically
        const tangentKeep = headOn > 0.55 ? 0.22 : 0.72;
        s.vx = vtX * tangentKeep + nmx * bounceN;
        s.vz = vtZ * tangentKeep + nmz * bounceN;

        // Heavy forward nose-dive crush, roll shudder & realistic off-center yaw twist
        const cross = fx * nmz - fz * nmx;
        s.pitchVel -= clamp(impact * 0.24 * (0.4 + 0.6 * headOn), 0, 2.8);
        s.rollVel += clamp(cross * impact * 0.16, -2.0, 2.0);
        s.susV -= clamp(impact * 0.28, 0, 2.2);
        if (headOn < 0.88 && impact > 1.8) {
          s.a += clamp(-cross * impact * 0.018, -0.14, 0.14);
        }
        // Brief throttle cut so car settles heavily after a solid hit instead of pinballing
        if (impact > 3.2) {
          s.hitStun = Math.max(s.hitStun, clamp(impact * 0.032, 0.12, 0.34));
        }

        if (impact > s.collisionImpact) {
          s.collisionImpact = impact;
          s.collisionX = ox + nmx * o[2];
          s.collisionZ = oz + nmz * o[2];
        }
      }
    }
  }
  s.x = nx;
  s.z = nz;

  // Resample ground height directly beneath new position
  const nextCenterG = query.groundAt(s.x, s.z);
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
  const targetG = Math.max(nextCenterG, nextAvgG, nextMaxCornerG - 0.34);

  // Vertical motion: real ballistic airtime over crests & spring-damped contact
  if (s.airborne) {
    s.vy -= GRAVITY * dt;
    s.y += s.vy * dt;
    if (s.y <= targetG) {
      const impactV = Math.max(0, -s.vy);
      s.y = targetG;
      s.vy = 0;
      s.airborne = false;
      if (wasAirborne && impactV > 1.8) {
        s.landingImpact = clamp(impactV / 10, 0, 1.5);
        s.susV -= clamp(impactV * 0.65, 0.5, 4.8);
        s.pitchVel += clamp((Math.random() - 0.5) * 0.4 + s.longAccel * 0.015, -0.8, 0.8);
      }
      s.airTime = 0;
    }
  } else {
    const gVel = clamp((targetG - s.y) / Math.max(dt, 0.001), -16, 16);
    // Launch smoothly off steep downward crests at speed!
    if (targetG < s.y - 0.16 && Math.abs(fwdSpeed) > 8.0) {
      s.airborne = true;
      s.vy = Math.max(gVel * 0.35, -0.4);
    } else {
      const vertJolt = gVel - s.vy;
      // Feed sharp bump velocity changes into chassis suspension compression
      s.susV -= clamp(vertJolt * 0.22, -2.6, 2.6);
      s.vy = gVel;
      s.y = targetG;
    }
  }

  // Chassis vertical spring-damper (plush heavy-duty coil-over with firm rebound control!)
  const susK = s.airborne ? 28 : 76;
  const susC = s.airborne ? 5.2 : 10.2;
  const susTarget = s.airborne ? 0.12 : 0;
  s.susV += (susK * (susTarget - s.sus) - susC * s.susV) * dt;
  s.sus = clamp(s.sus + s.susV * dt, -0.18, 0.28);

  // Target terrain pitch & roll from the 4 actual wheel contact patches
  const tFront = (wHeights.FL + wHeights.FR) * 0.5;
  const tRear = (wHeights.RL + wHeights.RR) * 0.5;
  const tLeft = (wHeights.FL + wHeights.RL) * 0.5;
  const tRight = (wHeights.FR + wHeights.RR) * 0.5;
  const terrainPitch = s.airborne ? clamp(s.vy * 0.025, -0.22, 0.22) : Math.atan2(tFront - tRear, 2.34);
  const terrainRoll = s.airborne ? s.roll * 0.96 : Math.atan2(tRight - tLeft, 1.96);

  // Weight transfer torques: squat under gas, nose-dive under brake, body roll in turns
  const squatDivePitch = clamp(s.longAccel * 0.0078, -0.12, 0.11);
  const bodyRoll = clamp(s.st * clamp(Math.abs(fwdSpeed) / 14, 0, 1.2) * Math.sign(fwdSpeed || 1) * 0.12 + s.latAccel * 0.0036, -0.2, 0.2);

  const wantPitch = terrainPitch + squatDivePitch;
  const wantRoll = terrainRoll + bodyRoll;

  // Second-order angular springs for realistic heavy SUV inertia
  s.pitchVel += (48 * (wantPitch - s.pitch) - 7.0 * s.pitchVel) * dt;
  s.rollVel += (44 * (wantRoll - s.roll) - 6.6 * s.rollVel) * dt;
  s.pitch = clamp(s.pitch + s.pitchVel * dt, -0.58, 0.58);
  s.roll = clamp(s.roll + s.rollVel * dt, -0.52, 0.52);

  // Compute independent vertical wheel hub offset in car.root space so tire bottoms always sit flush on terrain!
  // Note: w.mount is parented directly to car.root (world Y = s.y + 0.52 + s.wheelY[key]), NOT car.body.
  for (const key of ['FL', 'FR', 'RL', 'RR']) {
    const targetWheelOffset = s.airborne ? -0.18 : clamp(wHeights[key] - s.y, -0.34, 0.42);
    s.wheelY[key] += (targetWheelOffset - s.wheelY[key]) * (1 - Math.exp(-dt * 28));
    s.wheelComp[key] = clamp(s.wheelY[key] / 0.28, -1, 1);
  }

  // Wheel rotation angle driven by forward velocity
  s.wheelSpin += (fwdSpeed / WHEEL_RADIUS) * dt;

  // Secondary spring for flexible rally roof whip antenna
  const antTargetX = clamp(-s.latAccel * 0.025 - s.st * Math.abs(fwdSpeed) * 0.012, -0.45, 0.45);
  const antTargetZ = clamp(-s.longAccel * 0.028 - fwdSpeed * 0.014, -0.65, 0.35);
  s.antVX += (140 * (antTargetX - s.antX) - 7.5 * s.antVX) * dt;
  s.antVZ += (140 * (antTargetZ - s.antZ) - 7.5 * s.antVZ) * dt;
  s.antX = clamp(s.antX + s.antVX * dt, -0.7, 0.7);
  s.antZ = clamp(s.antZ + s.antVZ * dt, -0.8, 0.55);

  // Slip & surface particle emission intensities
  s.slip = s.airborne ? 0 : clamp(Math.abs(latSpeed) / 4.2 + (s.braking && Math.abs(fwdSpeed) > 5.5 ? 0.72 : 0), 0, 1.5);
  s.waterSplash = !s.airborne && wet ? clamp((Math.abs(fwdSpeed) / 7) * (0.45 + clamp(waterDepth / 0.5, 0, 0.85)) + s.landingImpact, 0, 1.7) : 0;
  s.dustAmount =
    !s.airborne && !wet
      ? clamp((Math.abs(fwdSpeed) / 13) * (road ? 0.92 : 1.05) + s.slip * 0.95 + s.landingImpact * 1.4, 0, 2.2)
      : 0;

  return s;
}
