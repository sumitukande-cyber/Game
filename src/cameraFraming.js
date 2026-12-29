/**
 * Pure, deterministic chase-camera framing & air/road transition blender.
 *
 * Features:
 * - Smooth `airBlend` transition on jumps/landings (zero binary camera pop)
 * - Slight pullback during acceleration & subtle tuck under heavy braking
 * - Smooth cornering look-ahead rotation so curved & banked roads stay readable
 * - Gentle speed-based FOV/pullback & subtle rough-terrain micro-shake (never jarring)
 * - Ground-clearance safety floor so terrain behind never clips the camera
 */

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export function createChaseCameraState(x = 0, y = 5, z = 135, heading = 0) {
  const fx = Math.sin(heading);
  const fz = -Math.cos(heading);
  return {
    posX: x - fx * 9.8,
    posY: y + 4.45,
    posZ: z - fz * 9.8,
    lookX: x + fx * 5.2,
    lookY: y + 1.55,
    lookZ: z + fz * 5.2,
    fov: 55,
    airBlend: 0,
    accelPull: 0,
    turnLead: 0,
    roughAmt: 0,
    shake: 0,
  };
}

export function resetChaseCameraState(cs, x, y, z, heading, distance = 9.8, height = 4.45) {
  const fx = Math.sin(heading);
  const fz = -Math.cos(heading);
  cs.posX = x - fx * distance;
  cs.posY = y + height;
  cs.posZ = z - fz * distance;
  cs.lookX = x + fx * 5.2;
  cs.lookY = y + 1.55;
  cs.lookZ = z + fz * 5.2;
  cs.fov = 55;
  cs.airBlend = 0;
  cs.accelPull = 0;
  cs.turnLead = 0;
  cs.roughAmt = 0;
  cs.shake = 0;
}

export function stepChaseCamera(cs, vs, dt, groundAt) {
  const safeDt = clamp(dt, 0.001, 0.05);
  const fx = Math.sin(vs.a);
  const fz = -Math.cos(vs.a);
  const rx = -fz;
  const rz = fx;
  const absSpeed = Math.abs(vs.v || 0);

  // Smooth air-state transition (zero sudden framing step on takeoff or touchdown)
  const targetAir = vs.airborne ? 1 : 0;
  const airRate = vs.airborne ? 4.4 : 3.2;
  cs.airBlend += (targetAir - cs.airBlend) * (1 - Math.exp(-safeDt * airRate));

  // Subtle pullback during acceleration & slight forward tuck during braking
  const targetAccelPull = clamp((vs.longAccel || 0) * 0.022, -0.26, 0.36);
  cs.accelPull = (cs.accelPull || 0) + (targetAccelPull - (cs.accelPull || 0)) * (1 - Math.exp(-safeDt * 5.5));

  // Smooth lateral look-ahead sway into turns so sharp curves stay cleanly visible
  const spdTurnScale = clamp(absSpeed / 14, 0, 1);
  const targetTurnLead = clamp((vs.st || 0) * 0.85 * spdTurnScale + (vs.latAccel || 0) * 0.025, -0.95, 0.95);
  cs.turnLead = (cs.turnLead || 0) + (targetTurnLead - (cs.turnLead || 0)) * (1 - Math.exp(-safeDt * 5.2));

  // Gentle speed-based rough-terrain vibration (capped low so camera stays steady)
  const targetRough = vs.airborne ? 0 : clamp(vs.roughShake || 0, 0, 0.032);
  cs.roughAmt = (cs.roughAmt || 0) + (targetRough - (cs.roughAmt || 0)) * (1 - Math.exp(-safeDt * 12.0));

  // Dynamic speed + airtime FOV
  const wantFov = 55 + Math.min(9.5, absSpeed * 0.27) + cs.airBlend * 1.6;
  cs.fov += (wantFov - cs.fov) * (1 - Math.exp(-safeDt * 6.5));

  // Smoothly blended pullback & camera altitude
  const pullback = 9.3 + Math.min(2.5, absSpeed * 0.065) + cs.airBlend * 0.95 + cs.accelPull;
  const baseHeight = 4.45 + cs.airBlend * 0.55 + (vs.sus || 0) * 0.14;

  // Follow slightly behind outside edge of turn for smooth cornering rotation
  const wantX = vs.x - fx * pullback - rx * cs.turnLead * 0.55;
  const wantZ = vs.z - fz * pullback - rz * cs.turnLead * 0.55;
  let wantY = vs.y + baseHeight;
  if (groundAt) {
    wantY = Math.max(wantY, groundAt(wantX, wantZ) + 2.35);
  }

  // Tight horizontal follow + silky vertical blend
  const alphaXZ = 1 - Math.exp(-safeDt * (vs.airborne ? 11.5 : 13.5));
  const alphaY = 1 - Math.exp(-safeDt * (vs.airborne ? 8.8 : 10.8));
  cs.posX += (wantX - cs.posX) * alphaXZ;
  cs.posZ += (wantZ - cs.posZ) * alphaXZ;
  cs.posY += (wantY - cs.posY) * alphaY;

  // Damped look-ahead point keeps vertical framing steady over bumps & turns into curves
  const lookAhead = 5.2 + Math.min(1.8, absSpeed * 0.045);
  const wantLookX = vs.x + fx * lookAhead + rx * cs.turnLead * 0.42;
  const wantLookZ = vs.z + fz * lookAhead + rz * cs.turnLead * 0.42;
  const wantLookY = vs.y + 1.55 + (vs.sus || 0) * 0.16 - cs.airBlend * 0.12;
  const alphaLookXZ = 1 - Math.exp(-safeDt * 18.0);
  const alphaLookY = 1 - Math.exp(-safeDt * (vs.airborne ? 10.5 : 14.0));

  cs.lookX += (wantLookX - cs.lookX) * alphaLookXZ;
  cs.lookZ += (wantLookZ - cs.lookZ) * alphaLookXZ;
  cs.lookY += (wantLookY - cs.lookY) * alphaLookY;

  cs.shake *= Math.exp(-safeDt * 7.0);
  return cs;
}
