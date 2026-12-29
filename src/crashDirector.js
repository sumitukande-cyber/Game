/**
 * Pure, deterministic Cinematic Crash & Damage Director for Kashmir Rally.
 * Zero Three.js / DOM dependencies — unit-tested directly with node:test.
 *
 * Orchestrates two dramatic tiers:
 * 1. Brief Heavy-Crash Cut ('heavy_cut'):
 *    Triggers on sharp non-fatal impacts (impact >= 6.5 while carDamage < 1) with a 4.0s cooldown.
 *    Slows simulation time briefly (0.32x -> 1.0x over ~1.1s), cuts to a dynamic 3/4 flank angle
 *    highlighting debris/sparks, shows ZERO restart/stages buttons, and automatically resumes
 *    normal driving right from the crash spot once finished.
 * 2. Fatal Wreck Cinematography ('wreck_impact' -> 'wreck_orbit' -> 'wreck_reveal'):
 *    Triggers when carDamage reaches 100% (>= 0.999).
 *    Drops simulation time to 0.24x for the low ground-level impact beat (0.0s - 1.1s),
 *    eases into a 0.55x slow-mo 360-style inspection orbit around the smoking wreck (1.1s - 3.8s),
 *    and then reveals bottom-docked Restart Stage & All Stages controls while keeping the wreck live.
 */

export const CRASH_MODES = Object.freeze({
  NONE: 'none',
  HEAVY_CUT: 'heavy_cut',
  WRECK_IMPACT: 'wreck_impact',
  WRECK_ORBIT: 'wreck_orbit',
  WRECK_REVEAL: 'wreck_reveal',
});

export const HEAVY_IMPACT_THRESHOLD = 5.4;
export const HEAVY_CUT_DURATION = 5.2;
export const HEAVY_CUT_COOLDOWN = 7.5;
export const WRECK_IMPACT_DURATION = 1.8;
export const WRECK_REVEAL_TIME = 5.5;

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep01(t) {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

/**
 * Resolves side sign (+1 right, -1 left) from actual collision contact relative to vehicle heading.
 */
export function resolveImpactSide(vehicleState, impactX, impactZ) {
  const a = vehicleState?.a || 0;
  const rx = Math.cos(a);
  const rz = Math.sin(a);
  if (Number.isFinite(impactX) && Number.isFinite(impactZ)) {
    const dx = impactX - (vehicleState?.x || 0);
    const dz = impactZ - (vehicleState?.z || 0);
    const rightDot = dx * rx + dz * rz;
    if (Math.abs(rightDot) > 0.12) {
      return rightDot >= 0 ? 1 : -1;
    }
  }
  const side = vehicleState?.damageSide || 0;
  return side >= 0 ? 1 : -1;
}

/**
 * Computes ideal initial cinematic camera angle offset around the car to showcase the exact hit area
 * and parts tearing away from that direction.
 */
export function resolveZoneCameraAngle(heading, side, zone = 'front') {
  switch (zone) {
    case 'front':
      return heading + side * 0.56;
    case 'front_left':
      return heading - 0.78;
    case 'front_right':
      return heading + 0.78;
    case 'left':
      return heading - 1.48;
    case 'right':
      return heading + 1.48;
    case 'rear_left':
      return heading - 2.32;
    case 'rear_right':
      return heading + 2.32;
    case 'rear':
      return heading + side * 2.58;
    default:
      return heading + side * 0.72;
  }
}

export function createCrashDirectorState({ reducedMotion = false } = {}) {
  return {
    mode: CRASH_MODES.NONE,
    elapsed: 0,
    totalWreckElapsed: 0,
    timeScale: 1.0,
    cooldown: 0,
    impactSide: 1,
    impactZone: 'front',
    impactStrength: 0,
    impactX: 0,
    impactZ: 0,
    baseHeading: 0,
    orbitAngle: 0,
    heavyAnchorX: 0,
    heavyAnchorZ: 0,
    peakSpeedKmh: 0,
    reducedMotion: Boolean(reducedMotion),
  };
}

export function resetCrashDirector(state, { reducedMotion } = {}) {
  state.mode = CRASH_MODES.NONE;
  state.elapsed = 0;
  state.totalWreckElapsed = 0;
  state.timeScale = 1.0;
  state.cooldown = 0;
  state.impactSide = 1;
  state.impactZone = 'front';
  state.impactStrength = 0;
  state.impactX = 0;
  state.impactZ = 0;
  state.baseHeading = 0;
  state.orbitAngle = 0;
  state.heavyAnchorX = 0;
  state.heavyAnchorZ = 0;
  state.peakSpeedKmh = 0;
  if (reducedMotion !== undefined) {
    state.reducedMotion = Boolean(reducedMotion);
  }
  return state;
}

/**
 * Allows player tap/key during the wreck orbit beat to reveal Restart / Stages controls early
 * without snapping or resetting the camera orbit.
 */
export function skipWreckToReveal(state) {
  if (
    state.mode === CRASH_MODES.WRECK_ORBIT ||
    (state.mode === CRASH_MODES.WRECK_IMPACT && state.totalWreckElapsed >= 0.35)
  ) {
    state.mode = CRASH_MODES.WRECK_REVEAL;
    state.elapsed = 0;
    state.timeScale = 0.45;
    state.totalWreckElapsed = Math.max(state.totalWreckElapsed, WRECK_REVEAL_TIME);
    return true;
  }
  return false;
}

/**
 * Advances the CrashDirector on the unscaled real-time clock (`realDt` in seconds).
 * Detects new heavy crashes and fatal wrecks, updates `timeScale`, and advances beat state.
 * Minimum 5.0 seconds slow-motion cinematography for both non-fatal crashes and fatal wrecks.
 */
export function stepCrashDirector(
  state,
  realDtRaw,
  {
    inPlay = false,
    carDamage = 0,
    collisionImpact = 0,
    collisionX = NaN,
    collisionZ = NaN,
    collisionZone = null,
    vehicleState = null,
    speedKmh = 0,
  } = {}
) {
  const realDt = clamp(realDtRaw || 0, 0, 0.1);
  if (state.cooldown > 0) {
    state.cooldown = Math.max(0, state.cooldown - realDt);
  }

  if (inPlay && Number.isFinite(speedKmh)) {
    state.peakSpeedKmh = Math.max(state.peakSpeedKmh, Math.round(Math.abs(speedKmh)));
  }

  const isWrecked = carDamage >= 0.999;

  // 1. Fatal wreck takes immediate priority over normal driving or a heavy-cut beat
  if (inPlay && isWrecked) {
    const isAlreadyWreckMode =
      state.mode === CRASH_MODES.WRECK_IMPACT ||
      state.mode === CRASH_MODES.WRECK_ORBIT ||
      state.mode === CRASH_MODES.WRECK_REVEAL;

    if (!isAlreadyWreckMode) {
      const side = resolveImpactSide(vehicleState, collisionX, collisionZ);
      const heading = vehicleState?.a || 0;
      const zone = collisionZone || vehicleState?.collisionZone || vehicleState?.lastHitZone || 'front';
      state.mode = CRASH_MODES.WRECK_IMPACT;
      state.elapsed = 0;
      state.totalWreckElapsed = 0;
      state.timeScale = state.reducedMotion ? 0.85 : 0.20;
      state.impactSide = side;
      state.impactZone = zone;
      state.impactStrength = Math.max(collisionImpact || 0, 8.0);
      state.impactX = Number.isFinite(collisionX) ? collisionX : (vehicleState?.x || 0);
      state.impactZ = Number.isFinite(collisionZ) ? collisionZ : (vehicleState?.z || 0);
      state.baseHeading = heading;
      state.orbitAngle = resolveZoneCameraAngle(heading, side, zone);
      return state;
    }
  }

  // 2. Non-fatal crashes keep uninterrupted real-time driving (no cinematic film cut)
  //    The slow-motion crash film plays strictly on game-over wreck (carDamage >= 1.0).

  // 3. Advance active beat timers
  if (state.mode === CRASH_MODES.HEAVY_CUT) {
    state.mode = CRASH_MODES.NONE;
    state.elapsed = 0;
    state.timeScale = 1.0;
    return state;
  }

  if (state.mode === CRASH_MODES.WRECK_IMPACT) {
    state.elapsed += realDt;
    state.totalWreckElapsed += realDt;
    state.timeScale = state.reducedMotion ? 0.85 : 0.20;
    if (!state.reducedMotion) {
      state.orbitAngle += realDt * state.impactSide * 0.16;
    }
    if (state.totalWreckElapsed >= WRECK_IMPACT_DURATION) {
      state.mode = CRASH_MODES.WRECK_ORBIT;
      state.elapsed = 0;
    }
    return state;
  }

  if (state.mode === CRASH_MODES.WRECK_ORBIT) {
    state.elapsed += realDt;
    state.totalWreckElapsed += realDt;
    const orbitSpan = Math.max(0.1, WRECK_REVEAL_TIME - WRECK_IMPACT_DURATION);
    const t = smoothstep01((state.totalWreckElapsed - WRECK_IMPACT_DURATION) / orbitSpan);
    state.timeScale = state.reducedMotion ? 0.85 : lerp(0.20, 0.45, t);
    if (!state.reducedMotion) {
      state.orbitAngle += realDt * state.impactSide * 0.42;
    }
    if (state.totalWreckElapsed >= WRECK_REVEAL_TIME) {
      state.mode = CRASH_MODES.WRECK_REVEAL;
      state.elapsed = 0;
      state.timeScale = 0.45;
    }
    return state;
  }

  if (state.mode === CRASH_MODES.WRECK_REVEAL) {
    state.elapsed += realDt;
    state.totalWreckElapsed += realDt;
    state.timeScale = state.reducedMotion ? 1.0 : 0.45;
    if (!state.reducedMotion) {
      state.orbitAngle += realDt * state.impactSide * 0.18;
    }
    return state;
  }

  state.timeScale = 1.0;
  return state;
}

export const WRECK_MAX_STOP_SEC = 10.0;

/**
 * Computes scaled simulation dt (`simDt`) while preventing zero/negative steps.
 */
export function resolveCrashSimDt(realDt, state) {
  const scale = state ? state.timeScale : 1.0;
  return clamp((realDt || 0.016) * scale, 0.0005, 0.05);
}

/**
 * Progressively brakes and locks residual linear/creep velocity after a fatal crash so the
 * wrecked car always comes to a complete halt (`0 m/s`) at the spot within <= 10.0 real seconds.
 * Returns `true` once the vehicle is completely stopped.
 */
export function applyWreckStopControl(vs, totalWreckElapsed = 0, realDtRaw = 0.016) {
  if (!vs) return true;
  const realDt = clamp(realDtRaw || 0, 0, 0.1);
  const t = Math.max(0, totalWreckElapsed || 0);

  if (t >= 9.0) {
    vs.vx = 0;
    vs.vz = 0;
    vs.v = 0;
    vs.yawRate = 0;
    vs.pitchVel = 0;
    vs.rollVel = 0;
    vs.braking = false;
    vs.reversing = false;
    vs.drifting = false;
    return true;
  }

  if (t > 0.35) {
    const ramp = smoothstep01((t - 0.35) / 8.0);
    const dampRate = lerp(0.55, 6.5, ramp);
    const k = Math.exp(-dampRate * realDt);
    vs.vx *= k;
    vs.vz *= k;
    vs.v *= k;
    vs.yawRate *= k;
    if (vs.airborne && vs.vy > 0 && t > 3.5) {
      vs.vy *= Math.exp(-2.0 * realDt);
    }
  }

  const horizSpd = Math.hypot(vs.vx || 0, vs.vz || 0);
  if (t >= 2.6 && horizSpd < 0.14 && !vs.airborne) {
    vs.vx = 0;
    vs.vz = 0;
    vs.v = 0;
    vs.yawRate = 0;
    vs.pitchVel = 0;
    vs.rollVel = 0;
    vs.braking = false;
    vs.reversing = false;
    vs.drifting = false;
    return true;
  }

  return false;
}

/**
 * Computes cinematic camera placement & FOV into a reusable output object (zero allocation).
 * Coordinates follow Kashmir Rally's convention where vehicle forward is (sin(a), -cos(a)).
 */
export function computeCrashCameraPose(state, vehicleState, chasePose, outPose = {}) {
  const mode = state?.mode || CRASH_MODES.NONE;
  if (mode === CRASH_MODES.NONE || !vehicleState) {
    outPose.active = false;
    outPose.blend = 0;
    outPose.camX = chasePose?.camX || 0;
    outPose.camY = chasePose?.camY || 0;
    outPose.camZ = chasePose?.camZ || 0;
    outPose.lookX = chasePose?.lookX || 0;
    outPose.lookY = chasePose?.lookY || 0;
    outPose.lookZ = chasePose?.lookZ || 0;
    outPose.fov = chasePose?.fov || 55;
    return outPose;
  }

  const vx = vehicleState.x || 0;
  const vy = vehicleState.y || 0;
  const vz = vehicleState.z || 0;
  const fwdX = Math.sin(vehicleState.a || 0);
  const fwdZ = -Math.cos(vehicleState.a || 0);

  if (mode === CRASH_MODES.HEAVY_CUT) {
    // Low 3/4 crash cam orbiting around live vehicle center, then polar-arcing smoothly back to chase cam
    const ang = state.orbitAngle;
    const p = clamp(state.elapsed / HEAVY_CUT_DURATION, 0, 1);
    const cutDist = lerp(6.8, 7.6, smoothstep01(p * 1.25));
    const cutHeight = lerp(2.05, 2.70, smoothstep01(p));
    const cutLookX = vx + fwdX * 0.25;
    const cutLookY = vy + 1.05;
    const cutLookZ = vz + fwdZ * 0.25;

    const returnBlend = p > 0.72 ? smoothstep01((p - 0.72) / 0.28) : 0;

    let camX = vx + Math.sin(ang) * cutDist;
    let camY = vy + cutHeight;
    let camZ = vz - Math.cos(ang) * cutDist;

    if (returnBlend > 0 && chasePose) {
      const cdx = chasePose.camX - vx;
      const cdz = chasePose.camZ - vz;
      const chaseDist = Math.max(4.5, Math.hypot(cdx, cdz));
      const chaseAng = Math.atan2(cdx, -cdz);
      let dAng = Math.atan2(Math.sin(chaseAng - ang), Math.cos(chaseAng - ang));
      if (Math.abs(Math.abs(dAng) - Math.PI) < 0.12) {
        dAng = (state.impactSide || 1) * Math.PI;
      }
      const arcAng = ang + dAng * returnBlend;
      const arcDist = lerp(cutDist, chaseDist, returnBlend);
      camX = vx + Math.sin(arcAng) * arcDist;
      camY = lerp(vy + cutHeight, chasePose.camY, returnBlend);
      camZ = vz - Math.cos(arcAng) * arcDist;
    }

    outPose.active = true;
    outPose.blend = 1 - returnBlend;
    outPose.camX = camX;
    outPose.camY = camY;
    outPose.camZ = camZ;
    outPose.lookX = lerp(cutLookX, chasePose?.lookX ?? cutLookX, returnBlend);
    outPose.lookY = lerp(cutLookY, chasePose?.lookY ?? cutLookY, returnBlend);
    outPose.lookZ = lerp(cutLookZ, chasePose?.lookZ ?? cutLookZ, returnBlend);
    outPose.fov = lerp(48, chasePose?.fov ?? 55, returnBlend);
    return outPose;
  }

  // Fatal wreck beats ('wreck_impact' -> 'wreck_orbit' -> 'wreck_reveal')
  const impactBeatT = smoothstep01(state.totalWreckElapsed / WRECK_IMPACT_DURATION);
  const orbitSpan = Math.max(0.1, WRECK_REVEAL_TIME - WRECK_IMPACT_DURATION);
  const orbitBlend = smoothstep01((state.totalWreckElapsed - WRECK_IMPACT_DURATION * 0.65) / orbitSpan);

  const ang = state.orbitAngle;
  const dirX = Math.sin(ang);
  const dirZ = -Math.cos(ang);

  const radius = lerp(6.8, 8.2, orbitBlend);
  const height = lerp(1.95, 2.85, orbitBlend);

  outPose.active = true;
  outPose.blend = 1.0;
  outPose.camX = vx + dirX * radius;
  outPose.camY = vy + height;
  outPose.camZ = vz + dirZ * radius;
  outPose.lookX = vx + fwdX * 0.22 * (1 - orbitBlend);
  outPose.lookY = vy + lerp(1.05, 1.15, impactBeatT);
  outPose.lookZ = vz + fwdZ * 0.22 * (1 - orbitBlend);
  outPose.fov = lerp(48, 52, orbitBlend);
  return outPose;
}

/**
 * Computes UI overlay flags directly from CrashDirector state so HUD, letterbox bars,
 * and post-wreck buttons stay strictly decoupled between non-fatal crashes and fatal wrecks.
 */
export function getCrashUiFlags(state) {
  const mode = state?.mode || CRASH_MODES.NONE;
  const isWreckCinematic =
    mode === CRASH_MODES.WRECK_IMPACT ||
    mode === CRASH_MODES.WRECK_ORBIT ||
    mode === CRASH_MODES.WRECK_REVEAL;
  return {
    mode,
    isHeavyCut: mode === CRASH_MODES.HEAVY_CUT,
    isWreckCinematic,
    showLetterbox: isWreckCinematic,
    hideRaceHud: isWreckCinematic,
    showWreckActions: mode === CRASH_MODES.WRECK_REVEAL,
    allowEarlyReveal:
      mode === CRASH_MODES.WRECK_ORBIT ||
      (mode === CRASH_MODES.WRECK_IMPACT && (state?.totalWreckElapsed || 0) >= 0.35),
  };
}
