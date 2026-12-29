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
    if (f.kind === 'steer') steerDrag = f.turn / 180;
    else if (f.kind === 'gas') touchGas = 1;
    else if (f.kind === 'brk') touchBrk = 1;
  }
  const brk = (touchBrk || keyBrk) ? 1 : 0;
  const gas = (!brk && (touchGas || keyGas)) ? 1 : 0;
  return { steerDrag, touchGas, touchBrk, gas, brk };
}
