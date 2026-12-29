/**
 * 2D Top HUD Navigation Arrow & Live Metre Distance Controller.
 *
 * Computes the relative bearing angle from the vehicle's forward vector
 * to the active checkpoint and drives a smooth 2D SVG arrow + live metre readout.
 */

/**
 * Computes 2D bearing angle (in radians, 0 = straight ahead, +PI/2 = right, -PI/2 = left)
 * and horizontal distance in whole metres.
 */
export function compute2DNavArrowState(fromX, fromZ, fwdX, fwdZ, targetX, targetZ) {
  const dx = targetX - fromX;
  const dz = targetZ - fromZ;
  const dist = Math.hypot(dx, dz);
  const fLen = Math.hypot(fwdX, fwdZ) || 1;
  const fx = fwdX / fLen;
  const fz = fwdZ / fLen;
  // Right-hand perpendicular in XZ plane: (-fz, fx)
  const rx = -fz;
  const rz = fx;
  const fwdDot = dx * fx + dz * fz;
  const rightDot = dx * rx + dz * rz;
  const angleRad = dist > 0.001 ? Math.atan2(rightDot, fwdDot) : 0;
  return {
    dx,
    dz,
    dist,
    metres: Math.max(0, Math.round(dist)),
    angleRad,
    angleDeg: (angleRad * 180) / Math.PI,
  };
}

export function createNavArrow2D({ wrapEl, arrowEl, distEl }) {
  let currentRad = 0;
  let initialized = false;
  let lastMetres = -1;
  let lastIsFinal = null;
  let lastVisible = false;
  let lastDegStr = '';

  function reset() {
    initialized = false;
    lastMetres = -1;
    lastIsFinal = null;
    lastDegStr = '';
  }

  function update({
    dt,
    visible,
    carX,
    carZ,
    fwdX,
    fwdZ,
    targetX,
    targetZ,
    isFinal = false,
  }) {
    if (!wrapEl || !arrowEl || !distEl) return;

    if (!visible) {
      if (lastVisible) {
        wrapEl.classList.add('hidden');
        lastVisible = false;
      }
      return;
    }

    if (!lastVisible) {
      wrapEl.classList.remove('hidden');
      lastVisible = true;
    }

    const state = compute2DNavArrowState(carX, carZ, fwdX, fwdZ, targetX, targetZ);

    if (!initialized) {
      currentRad = state.angleRad;
      initialized = true;
    } else {
      const diff = Math.atan2(
        Math.sin(state.angleRad - currentRad),
        Math.cos(state.angleRad - currentRad)
      );
      currentRad += diff * (1 - Math.exp(-Math.max(dt || 0.016, 0.001) * 14));
    }

    const degStr = ((currentRad * 180) / Math.PI).toFixed(1);
    if (degStr !== lastDegStr) {
      lastDegStr = degStr;
      arrowEl.style.transform = `rotate(${degStr}deg)`;
    }

    if (state.metres !== lastMetres) {
      lastMetres = state.metres;
      distEl.textContent = `${state.metres} m`;
    }

    if (isFinal !== lastIsFinal) {
      lastIsFinal = isFinal;
      wrapEl.classList.toggle('final', Boolean(isFinal));
    }
  }

  return {
    update,
    reset,
  };
}
