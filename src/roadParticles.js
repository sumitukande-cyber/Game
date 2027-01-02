/**
 * Pure, zero-GC rear-tire road particle emitter logic.
 * Drives surface-reactive dust plumes and ballistic dirt/gravel/mud/snow clods
 * kicked backward behind spinning vehicle tires.
 */

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

const SURFACE_PROFILES = {
  road: {
    dustRgb: [0.78, 0.64, 0.45],
    dustRgbAlt: [0.60, 0.47, 0.31],
    clodRgb: [0.11, 0.07, 0.04],
    clodRgbAlt: [0.72, 0.59, 0.41],
    dustRate: 30,
    clodRate: 44,
    dustOpacity: 0.64,
    clodOpacity: 0.96,
    clodSize: 0.17,
    dustSize: 0.80,
    dustGrow: 2.55,
    dustGravity: -0.78,
    clodGravity: 14.0,
  },
  gravel: {
    dustRgb: [0.78, 0.72, 0.63],
    dustRgbAlt: [0.60, 0.54, 0.45],
    clodRgb: [0.22, 0.20, 0.18],
    clodRgbAlt: [0.70, 0.65, 0.56],
    dustRate: 34,
    clodRate: 50,
    dustOpacity: 0.66,
    clodOpacity: 0.96,
    clodSize: 0.18,
    dustSize: 0.84,
    dustGrow: 2.7,
    dustGravity: -0.68,
    clodGravity: 15.0,
  },
  grass: {
    dustRgb: [0.62, 0.54, 0.36],
    dustRgbAlt: [0.46, 0.42, 0.26],
    clodRgb: [0.16, 0.36, 0.10],
    clodRgbAlt: [0.26, 0.18, 0.10],
    dustRate: 24,
    clodRate: 36,
    dustOpacity: 0.52,
    clodOpacity: 0.94,
    clodSize: 0.15,
    dustSize: 0.70,
    dustGrow: 2.25,
    dustGravity: -0.5,
    clodGravity: 13.0,
  },
  mud: {
    dustRgb: [0.44, 0.33, 0.21],
    dustRgbAlt: [0.28, 0.20, 0.12],
    clodRgb: [0.10, 0.06, 0.03],
    clodRgbAlt: [0.36, 0.25, 0.15],
    dustRate: 32,
    clodRate: 56,
    dustOpacity: 0.68,
    clodOpacity: 0.98,
    clodSize: 0.21,
    dustSize: 0.80,
    dustGrow: 2.2,
    dustGravity: 0.65,
    clodGravity: 14.0,
  },
  rocky: {
    dustRgb: [0.72, 0.68, 0.62],
    dustRgbAlt: [0.54, 0.50, 0.45],
    clodRgb: [0.24, 0.22, 0.19],
    clodRgbAlt: [0.64, 0.60, 0.54],
    dustRate: 22,
    clodRate: 34,
    dustOpacity: 0.50,
    clodOpacity: 0.94,
    clodSize: 0.15,
    dustSize: 0.66,
    dustGrow: 2.1,
    dustGravity: -0.45,
    clodGravity: 15.0,
  },
  snow: {
    dustRgb: [0.94, 0.97, 1.0],
    dustRgbAlt: [0.82, 0.89, 0.97],
    clodRgb: [0.84, 0.91, 0.98],
    clodRgbAlt: [0.98, 0.99, 1.0],
    dustRate: 36,
    clodRate: 40,
    dustOpacity: 0.70,
    clodOpacity: 0.94,
    clodSize: 0.18,
    dustSize: 0.90,
    dustGrow: 2.9,
    dustGravity: 0.25,
    clodGravity: 11.2,
  },
  water: {
    dustRgb: [0.88, 0.95, 1.0],
    dustRgbAlt: [0.74, 0.88, 0.96],
    clodRgb: [0.82, 0.92, 0.99],
    clodRgbAlt: [0.96, 0.99, 1.0],
    dustRate: 34,
    clodRate: 44,
    dustOpacity: 0.62,
    clodOpacity: 0.92,
    clodSize: 0.17,
    dustSize: 0.84,
    dustGrow: 2.45,
    dustGravity: 1.9,
    clodGravity: 13.0,
  },
};

export function getSurfaceParticleProfile(surface = 'road', inWater = false) {
  if (inWater) return SURFACE_PROFILES.water;
  return SURFACE_PROFILES[surface] || SURFACE_PROFILES.road;
}

export function createRoadParticleEmitterState() {
  return {
    dustAcc: 0,
    clodAcc: 0,
    wheelToggle: 0,
  };
}

export function resetRoadParticleEmitterState(state) {
  if (!state) return;
  state.dustAcc = 0;
  state.clodAcc = 0;
  state.wheelToggle = 0;
}

const _emitResult = { dustSpawned: 0, clodsSpawned: 0 };

function smoothstep01(e0, e1, x) {
  const t = clamp((x - e0) / Math.max(1e-6, e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Emit surface-matched dust plumes & ballistic dirt clods backward off spinning tires.
 * Blends tire smoke & dust smoothly with `p.slipAngle` while staying zero-allocation.
 */
export function emitRoadParticles(state, dt, p, spawnFn, randFn = Math.random) {
  _emitResult.dustSpawned = 0;
  _emitResult.clodsSpawned = 0;
  if (!state || !spawnFn || !p || !p.active || p.airborne) {
    return _emitResult;
  }
  const safeDt = clamp(dt || 0, 0, 0.05);
  if (safeDt <= 0) return _emitResult;

  const rawV = p.speed || 0;
  const absSpeed = Math.abs(rawV);
  const slip = clamp(Number(p.slip) || 0, 0, 1.5);
  const absSlipAngle = Math.abs(Number(p.slipAngle) || 0);
  const smokeFade = absSpeed >= 25.0 ? smoothstep01(0.22, 0.48, absSlipAngle) : 0;
  const throttle = clamp(Number(p.throttle) || 0, 0, 1);
  const braking = Boolean(p.braking);
  const inWater = Boolean(p.inWater);
  const surface = p.surface || 'road';

  // Require real wheel motion or loose-surface wheel-spin before throwing debris
  const wheelSpin = (throttle > 0.2 && absSpeed > 0.25) ? throttle * 0.55 : 0;
  const brakeSkid = (braking && absSpeed > 2.0) ? 0.72 : 0;
  const driveEnergy = absSpeed > 0.65 ? clamp((absSpeed - 0.5) / 12.0, 0, 1.55) : 0;
  const intensity = clamp(driveEnergy + slip * 0.75 + smokeFade * 1.15 + brakeSkid + wheelSpin * 0.55, 0, 2.5);

  if (intensity < 0.08) {
    state.dustAcc *= 0.85;
    state.clodAcc *= 0.85;
    return _emitResult;
  }

  const prof = getSurfaceParticleProfile(surface, inWater);
  const qMult = clamp(p.qualityMult !== undefined ? p.qualityMult : 1.0, 0.35, 1.5);
  const fx = p.fx !== undefined ? p.fx : 0;
  const fz = p.fz !== undefined ? p.fz : -1;
  const rx = p.rx !== undefined ? p.rx : -fz;
  const rz = p.rz !== undefined ? p.rz : fx;
  const dirSign = rawV >= -0.25 ? -1 : 1; // forward driving throws backward (-fx, -fz)
  const backX = fx * dirSign;
  const backZ = fz * dirSign;
  const groundAt = p.groundAt;

  // Rear wheels always lead the roostertail; include fronts during strong slip, mud, snow, or splashing
  const includeFront = slip > 0.26 || smokeFade > 0.45 || surface === 'mud' || surface === 'snow' || inWater;
  const wheels = p.wheels;
  const maxDust = Math.max(1, Math.round(5 * qMult));
  const maxClods = Math.max(2, Math.round(8 * qMult));

  const dustRate = prof.dustRate * (intensity + smokeFade * 0.65) * qMult;
  const clodRate = prof.clodRate * intensity * qMult;
  state.dustAcc = Math.min(state.dustAcc + dustRate * safeDt, maxDust);
  state.clodAcc = Math.min(state.clodAcc + clodRate * safeDt, maxClods);

  let dustSpawned = 0;
  let clodsSpawned = 0;
  const carX = p.carX || 0;
  const carY = p.carY || 0;
  const carZ = p.carZ || 0;
  const useSmokeTint = !inWater && (surface === 'road' || surface === 'rocky' || surface === 'gravel');

  while (state.clodAcc >= 1.0 && clodsSpawned < maxClods) {
    state.clodAcc -= 1.0;
    const wIdx = state.wheelToggle++;
    let wx, wy, wz;
    if (wheels && wheels.length) {
      const w = (includeFront || wheels.length <= 2) ? wheels[wIdx % wheels.length] : wheels[wheels.length - 2 + (wIdx % 2)];
      wx = w.x; wy = w.y; wz = w.z;
    } else {
      const side = (wIdx % 2 === 0 ? -1 : 1) * 0.98;
      const fwdOff = (includeFront && (wIdx % 4 >= 2)) ? 1.18 : -1.16;
      wx = carX + rx * side + fx * fwdOff;
      wz = carZ + rz * side + fz * fwdOff;
      wy = carY;
    }
    const sideBias = (wIdx % 2 === 0 ? -1 : 1);
    const gy = Number.isFinite(wy) ? wy : (groundAt ? groundAt(wx, wz) : 0);
    const latOff = (randFn() - 0.5) * 0.42 + sideBias * 0.08;
    const sx = wx + backX * (0.34 + randFn() * 0.24) + rx * latOff;
    const sz = wz + backZ * (0.34 + randFn() * 0.24) + rz * latOff;
    const sy = gy + 0.14 + randFn() * 0.22;

    // Ballistic arc kicked decisively backward, slightly outward, and upward off tire lugs
    const kick = clamp(2.6 + absSpeed * 0.36 + slip * 4.0 + throttle * 2.1 + brakeSkid * 1.6, 2.4, 14.0);
    const spdMul = 0.72 + randFn() * 0.58;
    const latFan = (randFn() - 0.5) * (1.8 + intensity * 1.8) + sideBias * (0.45 + randFn() * 0.65);
    const vx = backX * kick * spdMul + rx * latFan;
    const vz = backZ * kick * spdMul + rz * latFan;
    const vy = (1.85 + absSpeed * 0.16 + slip * 1.8 + throttle * 0.85) * (0.76 + randFn() * 0.56);

    const mixT = randFn();
    const cr = lerp(prof.clodRgb[0], prof.clodRgbAlt[0], mixT);
    const cg = lerp(prof.clodRgb[1], prof.clodRgbAlt[1], mixT);
    const cb = lerp(prof.clodRgb[2], prof.clodRgbAlt[2], mixT);

    const ttl = 0.42 + randFn() * 0.30;
    const size = prof.clodSize * (0.72 + randFn() * 0.78) * (0.85 + Math.min(0.45, intensity * 0.22));
    const seed = randFn() * Math.PI * 2;
    const spin = (randFn() - 0.5) * 16.0;
    const opacity = clamp(prof.clodOpacity * (0.86 + randFn() * 0.14), 0.65, 0.98);

    spawnFn(
      sx, sy, sz,
      vx, vy, vz,
      cr, cg, cb,
      ttl,
      size,
      0.04,
      prof.clodGravity,
      0.85,
      opacity,
      1.0,
      seed,
      spin
    );
    clodsSpawned++;
  }

  while (state.dustAcc >= 1.0 && dustSpawned < maxDust) {
    state.dustAcc -= 1.0;
    const wIdx = state.wheelToggle++;
    let wx, wy, wz;
    if (wheels && wheels.length) {
      const w = (includeFront || wheels.length <= 2) ? wheels[wIdx % wheels.length] : wheels[wheels.length - 2 + (wIdx % 2)];
      wx = w.x; wy = w.y; wz = w.z;
    } else {
      const side = (wIdx % 2 === 0 ? -1 : 1) * 0.98;
      const fwdOff = (includeFront && (wIdx % 4 >= 2)) ? 1.18 : -1.16;
      wx = carX + rx * side + fx * fwdOff;
      wz = carZ + rz * side + fz * fwdOff;
      wy = carY;
    }
    const sideBias = (wIdx % 2 === 0 ? -1 : 1);
    const gy = Number.isFinite(wy) ? wy : (groundAt ? groundAt(wx, wz) : 0);
    const latOff = (randFn() - 0.5) * 0.54 + sideBias * 0.12;
    const sx = wx + backX * (0.48 + randFn() * 0.36) + rx * latOff;
    const sz = wz + backZ * (0.48 + randFn() * 0.36) + rz * latOff;
    const sy = gy + 0.24 + randFn() * 0.30;

    // Soft wake billowing backward behind the tires with outward curl and gentle upward lift
    const drift = clamp(1.4 + absSpeed * 0.16 + slip * 1.6 + smokeFade * 1.2, 1.1, 6.4) * (0.68 + randFn() * 0.6);
    const latFan = (randFn() - 0.5) * (1.25 + intensity * 1.3) + sideBias * (0.35 + randFn() * 0.55);
    const vx = backX * drift + rx * latFan;
    const vz = backZ * drift + rz * latFan;
    const vy = (0.78 + absSpeed * 0.065 + slip * 0.72 + smokeFade * 0.55) * (0.74 + randFn() * 0.56);

    const mixT = randFn();
    let dr = lerp(prof.dustRgb[0], prof.dustRgbAlt[0], mixT);
    let dg = lerp(prof.dustRgb[1], prof.dustRgbAlt[1], mixT);
    let db = lerp(prof.dustRgb[2], prof.dustRgbAlt[2], mixT);
    if (useSmokeTint && smokeFade > 0.01) {
      const st = smokeFade * 0.65;
      dr = lerp(dr, 0.88, st);
      dg = lerp(dg, 0.88, st);
      db = lerp(db, 0.89, st);
    }

    const ttl = 0.72 + randFn() * 0.52 + smokeFade * 0.28;
    const size = prof.dustSize * (0.78 + randFn() * 0.54) * (0.74 + Math.min(0.68, intensity * 0.36 + smokeFade * 0.22));
    const endGrow = prof.dustGrow * (0.78 + randFn() * 0.52) * (0.78 + Math.min(0.65, intensity * 0.28 + smokeFade * 0.24));
    const opacity = clamp(prof.dustOpacity * (0.68 + Math.min(0.58, intensity * 0.34 + smokeFade * 0.24)), 0.24, 0.80);

    spawnFn(
      sx, sy, sz,
      vx, vy, vz,
      dr, dg, db,
      ttl,
      size,
      endGrow,
      prof.dustGravity,
      2.3,
      opacity,
      0.0,
      randFn() * Math.PI * 2,
      0.0
    );
    dustSpawned++;
  }

  _emitResult.dustSpawned = dustSpawned;
  _emitResult.clodsSpawned = clodsSpawned;
  return _emitResult;
}
