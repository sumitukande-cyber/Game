/**
 * Pure, deterministic Adaptive GPU & 480p/720p Resolution Scaler for Android devices.
 *
 * Caps internal WebGL render height strictly to 480p–720p (never wasting GPU fill-rate on 4K)
 * so mid- and low-end Android phones sustain 30–60 FPS with generous view distances and zero overheating.
 */

const GPU_TIERS = [
  {
    name: 'eco',
    dprScale: 0.72,
    targetHeight: 480, // crisp 480p (854x480) for low-end / thermal-throttled Android GPUs
    blurSamples: 4,
    bloomEnabled: false,
    postBypass: true,  // direct-to-screen render (skips heavy offscreen RT copy)
    waterReflEvery: 0, // 0 = skip offscreen planar pass; Fresnel + evening sky dome shine
    vegDistScale: 0.62,
    shadowRange: 12,
    shadowStep: 1,     // keep shadow cadence steady every frame to avoid half-rate shadow judder
  },
  {
    name: 'balanced',
    dprScale: 0.88,
    targetHeight: 576, // smooth ~576p (1024x576) sweet-spot for Android 45-60 FPS
    blurSamples: 6,
    bloomEnabled: true,
    postBypass: true,  // fast single-pass direct rendering on mobile
    waterReflEvery: 3, // planar water reflection every 3rd frame when close to water
    vegDistScale: 0.82,
    shadowRange: 16,
    shadowStep: 1,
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
    shadowRange: 28,
    shadowStep: 1,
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
 * Resolve the target minimum frame interval (ms) for clean, even vsync pacing.
 * - Software GL: 0 (throttled separately by afterDraw)
 * - Lobby/Garage: 30 FPS (33.33 ms) to avoid idle GPU spin and heat
 * - Gameplay (desktop & mobile): 60 FPS (16.67 ms) — prevents unbounded 144/240 Hz
 *   desktop burn and 90/120 Hz mobile heat while avoiding uneven 45 FPS caps that
 *   halve 60 Hz screens down to 30 FPS.
 */
export const FPS_CAPS = [60, 90, 120];

export function normalizeFpsCap(fps) {
  const n = Number(fps);
  return FPS_CAPS.includes(n) ? n : 60;
}

export function resolveTargetFrameMs({
  isSoftwareGl = false,
  isMobile = false,
  inLobby = false,
  maxFps = 60,
} = {}) {
  void isMobile;
  if (isSoftwareGl) return 0;
  if (inLobby) return 1000 / 30;
  return 1000 / normalizeFpsCap(maxFps);
}

/**
 * Accumulator-based frame pacing check so 60/120/144/240 Hz monitors hit a steady
 * target FPS without dropping to 48 FPS on 144 Hz or bursting after tab switches.
 */
export function checkFramePacing(nowMs, nextDueMs, targetFrameMs, toleranceMs = 1.5) {
  if (!(targetFrameMs > 0)) {
    return { render: true, nextDueMs: 0 };
  }
  if (!(nextDueMs > 0)) {
    return { render: true, nextDueMs: nowMs + targetFrameMs };
  }
  if (nowMs < nextDueMs - toleranceMs) {
    return { render: false, nextDueMs };
  }
  let next = nextDueMs + targetFrameMs;
  if (nowMs - next > targetFrameMs) {
    // Tab switch or long hitch: snap forward instead of burst-rendering catch-up frames
    next = nowMs + targetFrameMs;
  }
  return { render: true, nextDueMs: next };
}

/**
 * Reset EMA/cooldown after quality preset changes or lobby-to-race transitions
 * so stale capped/loading frames do not immediately downgrade quality.
 */
export function resetGpuScaler(state, cooldownSec = 2.0) {
  state.emaMs = 16.67;
  state.cooldownSec = cooldownSec;
  state.sampleCount = 0;
  return state;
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
    shadowRange: preset.shadowRange,
    shadowStep: preset.shadowStep,
  };
}

/**
 * Feed one measured frame delta (in milliseconds) into the scaler.
 * Optional opts: { targetFrameMs, workMs, skip } prevent capped frames (e.g. 30 FPS)
 * from being misread as a slow device and falsely downgrading quality.
 * Returns { changed, settings, renderWaterRefl }.
 */
export function stepGpuScaler(state, frameMs, opts = {}) {
  const { targetFrameMs = 0, workMs = null, skip = false } = opts || {};
  if (skip) {
    const settings = getGpuTierSettings(state);
    return { changed: false, settings, renderWaterRefl: false };
  }

  const rawDtMs = Number.isFinite(frameMs) ? clamp(frameMs, 4, 120) : 16.67;
  const dtSec = rawDtMs * 0.001;

  const hasSub60Cap = targetFrameMs > 17.5;
  const hasWorkMs = Number.isFinite(workMs);
  let effectiveMs = rawDtMs;
  let allowPromote = true;

  if (hasSub60Cap) {
    const cpuOverloaded = hasWorkMs && workMs > targetFrameMs * 0.8;
    const missedCap = rawDtMs > targetFrameMs + 4.5;
    if (!missedCap && !cpuOverloaded) {
      // Frame cleanly hit the intentional cap (e.g. 30 FPS) — hold steady, never downgrade
      effectiveMs = 16.67;
      allowPromote = false;
    } else if (cpuOverloaded && !missedCap) {
      effectiveMs = Math.max(25.5, rawDtMs);
      allowPromote = false;
    } else {
      // Actually missed the cap budget
      effectiveMs = Math.max(25.5, 24.0 + (rawDtMs - targetFrameMs));
      allowPromote = false;
    }
  }

  state.frameCounter++;
  state.sampleCount++;
  const alpha = state.sampleCount < 6 ? 0.35 : 0.08;
  state.emaMs = state.emaMs + (effectiveMs - state.emaMs) * alpha;

  let changed = false;
  state.cooldownSec = Math.max(0, state.cooldownSec - dtSec);

  const maxAllowedTier = state.maxTier !== undefined ? state.maxTier : GPU_TIERS.length - 1;
  if (state.cooldownSec <= 0 && state.sampleCount >= 18) {
    // Drop a tier promptly if frame time exceeds ~24 ms (< ~41 FPS) to keep 30–60 FPS rock steady
    if (state.emaMs > 24.0 && state.tier > 0) {
      state.tier -= 1;
      state.cooldownSec = 3.5;
      changed = true;
    } else if (allowPromote && state.emaMs < 15.2 && state.tier < maxAllowedTier) {
      state.tier += 1;
      state.cooldownSec = 6.0;
      changed = true;
    }
  }

  const settings = getGpuTierSettings(state);
  const renderWaterRefl =
    settings.waterReflEvery > 0 && state.frameCounter % settings.waterReflEvery === 0;

  return { changed, settings, renderWaterRefl };
}
