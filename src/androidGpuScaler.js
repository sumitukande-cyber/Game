/**
 * Pure, deterministic Adaptive GPU Performance Scaler for Android & low-power devices.
 *
 * Uses a rolling EWMA frame-time average with hysteresis cooldowns so resolution
 * and shader quality step down smoothly when the phone GPU heats up or throttles,
 * and step back up cleanly when headroom returns — with zero flickering or thrashing.
 */

export const GPU_TIERS = [
  {
    name: 'eco',
    dprScale: 0.72,
    blurSamples: 4,
    bloomEnabled: false,
    waterReflEvery: 0, // 0 = skip planar reflection pass; Fresnel + HDRI sky still shine
    vegDistScale: 0.62,
  },
  {
    name: 'balanced',
    dprScale: 0.88,
    blurSamples: 6,
    bloomEnabled: true,
    waterReflEvery: 2, // render planar water reflection every 2nd frame
    vegDistScale: 0.82,
  },
  {
    name: 'high',
    dprScale: 1.0,
    blurSamples: 10,
    bloomEnabled: true,
    waterReflEvery: 1, // render planar water reflection every frame
    vegDistScale: 1.0,
  },
];

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

/**
 * Create a pure GPU scaler state object.
 * @param {object} opts
 * @param {number} opts.baseDpr   Initial target pixel ratio cap
 * @param {number} opts.minDpr    Hard floor pixel ratio (keeps text/car crisp)
 * @param {number} opts.startTier Initial tier index (0=eco, 1=balanced, 2=high)
 */
export function createGpuScalerState({
  baseDpr = 1.25,
  minDpr = 0.75,
  startTier = 2,
} = {}) {
  const tier = Math.max(0, Math.min(GPU_TIERS.length - 1, startTier));
  return {
    baseDpr,
    minDpr,
    tier,
    emaMs: 16.67,
    cooldownSec: 1.5, // wait a moment on startup before judging shaders
    sampleCount: 0,
    frameCounter: 0,
  };
}

/**
 * Compute concrete renderer parameters from the current scaler state.
 */
export function getGpuTierSettings(state) {
  const preset = GPU_TIERS[state.tier];
  const dpr = clamp(
    Math.round(state.baseDpr * preset.dprScale * 20) / 20,
    state.minDpr,
    state.baseDpr
  );
  return {
    tier: state.tier,
    name: preset.name,
    dpr,
    blurSamples: preset.blurSamples,
    bloomEnabled: preset.bloomEnabled,
    waterReflEvery: preset.waterReflEvery,
    vegDistScale: preset.vegDistScale,
  };
}

/**
 * Feed one measured frame delta (in milliseconds) into the scaler.
 * Returns { changed, settings, renderWaterRefl }.
 */
export function stepGpuScaler(state, frameMs) {
  // Ignore paused tabs, startup stalls, or invalid values
  const dtMs = Number.isFinite(frameMs) ? clamp(frameMs, 4, 120) : 16.67;
  const dtSec = dtMs * 0.001;

  state.frameCounter++;
  state.sampleCount++;
  // Smooth EWMA (~18 frames time constant) so one tiny GC hiccup doesn't downgrade graphics
  const alpha = state.sampleCount < 6 ? 0.35 : 0.08;
  state.emaMs = state.emaMs + (dtMs - state.emaMs) * alpha;

  let changed = false;
  state.cooldownSec = Math.max(0, state.cooldownSec - dtSec);

  if (state.cooldownSec <= 0 && state.sampleCount >= 18) {
    // Drop a tier promptly if frame time exceeds ~22.5 ms (< ~44 FPS)
    if (state.emaMs > 22.5 && state.tier > 0) {
      state.tier -= 1;
      state.cooldownSec = 2.5;
      changed = true;
    } else if (state.emaMs < 15.2 && state.tier < GPU_TIERS.length - 1) {
      // Promote back up conservatively only when comfortably faster than 65 FPS
      state.tier += 1;
      state.cooldownSec = 4.0;
      changed = true;
    }
  }

  const settings = getGpuTierSettings(state);
  const renderWaterRefl =
    settings.waterReflEvery > 0 && state.frameCounter % settings.waterReflEvery === 0;

  return { changed, settings, renderWaterRefl };
}
