/**
 * Pure, deterministic Adaptive GPU & 480p/720p Resolution Scaler for Android devices.
 *
 * Caps internal WebGL render height strictly to 480p–720p (never wasting GPU fill-rate on 4K)
 * so mid- and low-end Android phones sustain 30–60 FPS with generous view distances and zero overheating.
 */

export const GPU_TIERS = [
  {
    name: 'eco',
    dprScale: 0.72,
    targetHeight: 480, // crisp 480p (854x480) for low-end / thermal-throttled Android GPUs
    blurSamples: 4,
    bloomEnabled: false,
    postBypass: true,  // direct-to-screen render (skips heavy offscreen RT copy)
    waterReflEvery: 0, // 0 = skip offscreen planar pass; Fresnel + evening sky dome shine
    vegDistScale: 0.80,
  },
  {
    name: 'balanced',
    dprScale: 0.88,
    targetHeight: 576, // smooth ~576p (1024x576) sweet-spot for Android 45-60 FPS
    blurSamples: 6,
    bloomEnabled: true,
    postBypass: true,  // fast single-pass direct rendering on mobile
    waterReflEvery: 3, // planar water reflection every 3rd frame when close to water
    vegDistScale: 0.94,
  },
  {
    name: 'high',
    dprScale: 1.0,
    targetHeight: 720, // sharp 720p HD cap (1280x720) — zero wasteful 4K rendering
    blurSamples: 8,
    bloomEnabled: true,
    postBypass: false,
    waterReflEvery: 2,
    vegDistScale: 1.08,
  },
];

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

/**
 * Compute internal WebGL framebuffer dimensions clamped cleanly to 480p–720p
 * while preserving viewport aspect ratio and aligning to even pixels for mobile GPUs.
 */
export function computeRenderResolution(
  cssWidth = 1280,
  cssHeight = 720,
  { dpr = 1, maxHeight = 720, minHeight = 360 } = {}
) {
  const safeW = Math.max(1, Number(cssWidth) || 1280);
  const safeH = Math.max(1, Number(cssHeight) || 720);
  const aspect = Math.max(0.5, safeW / safeH);
  const targetH = clamp(Math.round(safeH * Math.max(0.5, dpr)), minHeight, maxHeight);
  const h = Math.max(2, Math.round(targetH / 2) * 2);
  const w = Math.max(2, Math.round((h * aspect) / 2) * 2);
  return { w, h };
}

/**
 * Create a pure GPU scaler state object.
 */
export function createGpuScalerState({
  baseDpr = 1.0,
  minDpr = 0.72,
  startTier = 1,
  maxTier = GPU_TIERS.length - 1,
} = {}) {
  const clampedMax = Math.max(0, Math.min(GPU_TIERS.length - 1, maxTier));
  const tier = Math.max(0, Math.min(clampedMax, startTier));
  return {
    baseDpr,
    minDpr,
    maxTier: clampedMax,
    tier,
    emaMs: 16.67,
    cooldownSec: 1.5,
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
    targetHeight: preset.targetHeight,
    blurSamples: preset.blurSamples,
    bloomEnabled: preset.bloomEnabled,
    postBypass: Boolean(preset.postBypass),
    waterReflEvery: preset.waterReflEvery,
    vegDistScale: preset.vegDistScale,
  };
}

/**
 * Feed one measured frame delta (in milliseconds) into the scaler.
 * Returns { changed, settings, renderWaterRefl }.
 */
export function stepGpuScaler(state, frameMs) {
  const dtMs = Number.isFinite(frameMs) ? clamp(frameMs, 4, 120) : 16.67;
  const dtSec = dtMs * 0.001;

  state.frameCounter++;
  state.sampleCount++;
  const alpha = state.sampleCount < 6 ? 0.35 : 0.08;
  state.emaMs = state.emaMs + (dtMs - state.emaMs) * alpha;

  let changed = false;
  state.cooldownSec = Math.max(0, state.cooldownSec - dtSec);

  const maxAllowedTier = state.maxTier !== undefined ? state.maxTier : GPU_TIERS.length - 1;
  if (state.cooldownSec <= 0 && state.sampleCount >= 18) {
    // Drop a tier promptly if frame time exceeds ~24 ms (< ~41 FPS) to keep 30–60 FPS rock steady
    if (state.emaMs > 24.0 && state.tier > 0) {
      state.tier -= 1;
      state.cooldownSec = 2.5;
      changed = true;
    } else if (state.emaMs < 15.2 && state.tier < maxAllowedTier) {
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
