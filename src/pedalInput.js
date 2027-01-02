/**
 * Pure, layout-cache-friendly pedal hit-testing & multi-touch resolution for RACE / BRAKE.
 * Designed for zero-latency mobile touch:
 *  - Direct button hits resolve with zero geometry search.
 *  - Nearby edge taps resolve deterministically by shortest distance to cached rects.
 *  - Active BRAKE cleanly overrides active RACE on multi-touch without losing RACE state.
 */

export function distanceToRect(rect, cx, cy) {
  if (!rect || rect.width <= 0 || rect.height <= 0) return Infinity;
  const dx = cx < rect.left ? rect.left - cx : cx > rect.right ? cx - rect.right : 0;
  const dy = cy < rect.top ? rect.top - cy : cy > rect.bottom ? cy - rect.bottom : 0;
  return Math.hypot(dx, dy);
}

export function resolvePedalKind(gasRect, brkRect, cx, cy, pad = 26) {
  const dg = distanceToRect(gasRect, cx, cy);
  const db = distanceToRect(brkRect, cx, cy);
  if (dg > pad && db > pad) return 'none';
  if (dg === db) {
    const cg = Math.hypot(cx - (gasRect.left + gasRect.width * 0.5), cy - (gasRect.top + gasRect.height * 0.5));
    const cb = Math.hypot(cx - (brkRect.left + brkRect.width * 0.5), cy - (brkRect.top + brkRect.height * 0.5));
    return cb <= cg ? 'brk' : 'gas';
  }
  return db < dg ? 'brk' : 'gas';
}

export function resolvePedalInputs(fingersIterable, keyGas = 0, keyBrk = 0) {
  let steerDrag = null;
  let touchGas = 0;
  let touchBrk = 0;
  for (const f of fingersIterable) {
    if (f.kind === 'steer') {
      if (f.steerTarget !== undefined) steerDrag = f.steerTarget;
      else if (f.turn !== undefined) steerDrag = f.turn / 180;
    } else if (f.kind === 'gas') touchGas = 1;
    else if (f.kind === 'brk') touchBrk = 1;
  }
  const brk = (touchBrk || keyBrk) ? 1 : 0;
  const gas = (!brk && (touchGas || keyGas)) ? 1 : 0;
  return { steerDrag, touchGas, touchBrk, gas, brk };
}

export function applySteerDeadZone(raw, deadZone = 0.05) {
  const clamped = raw < -1 ? -1 : raw > 1 ? 1 : raw;
  const abs = Math.abs(clamped);
  if (abs < deadZone) return 0;
  const span = Math.max(1e-4, 1 - deadZone);
  return Math.sign(clamped) * ((abs - deadZone) / span);
}

export function applySteerCurve(val, expo = 1.18) {
  const clamped = val < -1 ? -1 : val > 1 ? 1 : val;
  if (clamped === 0) return 0;
  return Math.sign(clamped) * Math.pow(Math.abs(clamped), expo);
}

export function updateDragAnchor(anchorX, curX, maxDragPx = 82) {
  const dx = curX - anchorX;
  if (dx > maxDragPx) return curX - maxDragPx;
  if (dx < -maxDragPx) return curX + maxDragPx;
  return anchorX;
}

export function computePointerSteerTarget(anchorX, curX, maxDragPx = 82, deadZone = 0.05, expo = 1.18) {
  const raw = (curX - anchorX) / Math.max(1, maxDragPx);
  return applySteerCurve(applySteerDeadZone(raw, deadZone), expo);
}

/**
 * Safe radial wheel drag tracker in stage coordinates (works identically in landscape & portrait).
 * Guards the hub center (r < minRadius) so atan2 never spikes, clamps lock-to-lock to +/-maxDeg,
 * and falls back smoothly to horizontal swipe when dragging across the center hub.
 */
export function stepRadialWheelDrag(state, curX, curY, maxDeg = 120, minRadius = 20, horizRangePx = 82, deadZone = 0.05) {
  const rx = curX - state.cx;
  const ry = curY - state.cy;
  const r = Math.hypot(rx, ry);
  if (r >= minRadius) {
    const ang = Math.atan2(ry, rx) * (180 / Math.PI);
    if (state.hasAng) {
      let delta = ang - state.lastAng;
      if (delta > 180) delta -= 360;
      else if (delta < -180) delta += 360;
      // Ignore single-frame impossible teleport jumps
      if (Math.abs(delta) < 95) {
        state.wheelDeg = Math.max(-maxDeg, Math.min(maxDeg, state.wheelDeg + delta));
      }
    }
    state.lastAng = ang;
    state.hasAng = true;
    state.lastX = curX;
    const raw = state.wheelDeg / Math.max(1, maxDeg);
    return applySteerCurve(applySteerDeadZone(raw, deadZone), 1.12);
  }
  // Smooth horizontal fallback across the wheel center hub
  const dx = curX - (state.lastX !== undefined ? state.lastX : curX);
  state.lastX = curX;
  state.hasAng = false;
  const degDelta = (dx / Math.max(1, horizRangePx)) * maxDeg;
  state.wheelDeg = Math.max(-maxDeg, Math.min(maxDeg, state.wheelDeg + degDelta));
  const raw = state.wheelDeg / Math.max(1, maxDeg);
  return applySteerCurve(applySteerDeadZone(raw, deadZone), 1.12);
}

export function smoothSteerValue(current, target, dt, rate = 12) {
  const clampedDt = dt > 0 ? dt : 0;
  const alpha = 1 - Math.exp(-rate * clampedDt);
  const next = current + (target - current) * alpha;
  return (target === 0 && Math.abs(next) < 1e-4) ? 0 : next;
}

/**
 * Natural caster self-centering: crisp turn-in when commanding angle,
 * slightly quicker smooth return when relaxing or counter-steering back toward center.
 */
export function smoothSteerAsymmetric(current, target, dt, steerInRate = 9.5, returnRate = 12.5) {
  const returning = Math.abs(target) < Math.abs(current) || (target * current < 0);
  return smoothSteerValue(current, target, dt, returning ? returnRate : steerInRate);
}
