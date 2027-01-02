/**
 * Modern Motorsport Web Audio API Sound Engine for Kashmir Rally.
 * Zero external audio files — 100% procedural Web Audio synthesis.
 *
 * Redesigned from scratch:
 * - Punchy turbocharged 4-cylinder rally exhaust + intake spool + wastegate flutter on lift/shift
 * - Crisp sequential gearbox clack & exhaust burble
 * - Layered sub-bass + chassis crunch crash SFX, coilover damper landing thump-hiss, steel skidplate clanks
 * - Modern motorsport UI clicks, checkpoint split-gate chimes, countdown telemetry ticks, victory & game-over cues
 * - Clean timer/gain lifecycle: zero stuttering, pitch-warped, or lingering audio glitches after Game Over
 */

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

const GEAR_SPEEDS = [0, 7.2, 13.4, 19.4, 25.0, 33.1];

/**
 * Pure parameter calculator (exported for unit tests).
 * Maps vehicle & environment telemetry to balanced normalized audio levels.
 */
export function computeAudioParams({
  speed = 0,
  throttle = false,
  braking = false,
  reversing = false,
  slip = 0,
  inWater = false,
  waterDepth = 0,
  onRoad = true,
  inSnow = false,
  inMud = false,
  inForest = false,
  altitude = 0,
  riverDist = 999,
  waterfallDist = 999,
  rainLevel = 0,
  engineOn = true,
  inLobby = false,
  gameOver = false,
} = {}) {
  const absSpeed = Math.abs(speed);
  const speedNorm = clamp(absSpeed / 30.0, 0, 1);

  let gear = 1;
  if (reversing) {
    gear = 0;
  } else {
    for (let g = 1; g < GEAR_SPEEDS.length - 1; g++) {
      if (absSpeed >= GEAR_SPEEDS[g]) gear = g + 1;
    }
  }
  const gearLo = gear === 0 ? 0 : GEAR_SPEEDS[gear - 1];
  const gearHi = gear === 0 ? 11.0 : GEAR_SPEEDS[gear];
  const gearFrac = clamp((absSpeed - gearLo) / Math.max(1, gearHi - gearLo), 0, 1);

  const isRunning = engineOn !== false && !gameOver;
  const rpm = !isRunning
    ? 0
    : inLobby
      ? 0.14
      : reversing
        ? clamp(0.24 + gearFrac * 0.58 + (throttle ? 0.14 : 0), 0.16, 1.0)
        : clamp(0.16 + gearFrac * 0.66 + (throttle ? 0.18 : -0.05), 0.14, 1.0);

  const engineGain = !isRunning
    ? 0
    : inLobby
      ? 0.075
      : clamp(0.15 + rpm * 0.25 + (throttle ? 0.11 : 0), 0.11, 0.50);
  const engineFreq = !isRunning
    ? 0
    : 46 + rpm * 116 + (gear === 0 ? 10 : 0);
  const turboGain = isRunning && !inLobby && throttle && !reversing
    ? clamp((rpm - 0.42) * 0.075, 0, 0.052)
    : 0;

  const rollBase = inWater || gameOver ? 0 : clamp((absSpeed - 0.6) / 15.0, 0, 1);
  const gravelGain = rollBase * (onRoad && !inSnow && !inMud ? 0.21 : inSnow ? 0.03 : inMud ? 0.07 : 0.10);
  const grassGain = rollBase * (!onRoad && !inSnow && !inMud ? 0.16 : 0.0);
  const snowGain = rollBase * (inSnow ? 0.21 : 0.0);
  const mudGain = inWater || gameOver ? 0 : rollBase * (inMud ? 0.30 : 0.0);

  const skidRaw = clamp(slip * 0.80 + (braking && absSpeed > 4.5 ? 0.44 : 0), 0, 1);
  const skidGain = inWater || gameOver
    ? 0
    : skidRaw * clamp((absSpeed - 2.0) / 8.5, 0, 1) * (inMud ? 0.07 : onRoad ? 0.16 : 0.10);

  const deepBoost = waterDepth >= 0.36 ? 1.28 : 1.0;
  const waterGain = inWater && !gameOver
    ? clamp(Math.pow(clamp(absSpeed / 13.0, 0, 1.35), 1.25) * clamp(0.40 + waterDepth * 0.50, 0.40, 1.05) * 0.42 * deepBoost, 0, 0.52)
    : 0;

  const altWind = clamp((altitude - 12) / 34, 0, 0.12);
  const windGain = inLobby || gameOver
    ? clamp(0.055 + altWind * 0.6 + (inForest ? 0.025 : 0), 0.045, 0.13)
    : clamp(speedNorm * speedNorm * 0.20 + altWind + (inForest ? 0.055 : 0.03), 0.03, 0.28);

  const riverGain = clamp(1 - riverDist / 68.0, 0, 1) * (inForest ? 0.16 : 0.11);
  const brookGain = clamp(1 - riverDist / 32.0, 0, 1) * (inForest ? 0.13 : 0.08);
  const waterfallGain = clamp(1 - waterfallDist / 85.0, 0, 1) * 0.22;

  const effRain = clamp(rainLevel > 0 ? rainLevel : inForest ? 0.38 : 0, 0, 1);
  const rainGain = effRain * 0.15;

  const insectGain = inForest ? clamp((1 - speedNorm * 0.65) * 0.05, 0.014, 0.05) : 0;

  const birdBase = inForest ? 1.0 : clamp(1 - altitude / 26, 0, 1);
  const birdLevel = inLobby ? Math.max(0.75, birdBase) : clamp(birdBase * (1 - speedNorm * 0.68), 0, 1);

  return {
    engineOn: isRunning,
    gear,
    rpm,
    engineFreq,
    engineGain,
    turboGain,
    gravelGain,
    grassGain,
    snowGain,
    mudGain,
    skidGain,
    waterGain,
    windGain,
    riverGain,
    brookGain,
    waterfallGain,
    rainGain,
    insectGain,
    birdLevel,
  };
}

function makeNaturalNoiseBuffer(ctx, durationSec = 3.0, brown = false) {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * durationSec);
  const buf = ctx.createBuffer(1, len, sr);
  const data = buf.getChannelData(0);

  if (brown) {
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.032 * w) / 1.032;
      data[i] = last * 3.1;
    }
  } else {
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
  }
  const fade = Math.min(Math.floor(sr * 0.12), Math.floor(len * 0.1));
  for (let i = 0; i < fade; i++) {
    const t = i / fade;
    const j = len - fade + i;
    data[j] = data[j] * (1 - t) + data[i] * t;
  }
  return buf;
}

/**
 * Modern rally turbocharged boxer/inline-4 combustion buffer:
 * crisp asymmetric firing bark + rich mid-order growl + subtle induction air pulse.
 */
function makeRallyEngineBuffer(ctx) {
  const sr = ctx.sampleRate;
  const baseHz = 15.0; // ~900 RPM base firing cycle
  const cycles = 4;
  const len = Math.floor((sr * cycles) / baseHz);
  const buf = ctx.createBuffer(1, len, sr);
  const d = buf.getChannelData(0);

  // Subtle uneven rally firing cadence for unmistakable character
  const cylAmp = [1.04, 0.91, 1.0, 0.88];
  const cylOffset = [0.0, 0.03, -0.02, 0.02];
  let lpNoise = 0;

  for (let i = 0; i < len; i++) {
    const phase = (i / len) * cycles;
    const crank = (phase * 4) % 4;
    const idx = Math.floor(crank);
    const u = clamp(crank - idx + cylOffset[idx], 0, 1);

    const punch = Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.25)), 1.45) * Math.exp(-u * 2.9);
    const fund = Math.sin(u * Math.PI * 2) * Math.exp(-u * 1.65);
    const bark2 = Math.sin(u * Math.PI * 4 + 0.35) * Math.exp(-u * 3.1) * 0.34;
    const bark3 = Math.sin(u * Math.PI * 6 + 0.85) * Math.exp(-u * 4.0) * 0.18;
    const bark4 = Math.sin(u * Math.PI * 8 + 1.2) * Math.exp(-u * 5.2) * 0.09;

    const air = (Math.random() * 2 - 1) * (0.18 + 0.82 * punch);
    lpNoise = lpNoise * 0.78 + air * 0.22;

    const raw = (punch * 0.54 + fund * 0.32 + bark2 + bark3 + bark4 + lpNoise * 0.26) * cylAmp[idx];
    d[i] = Math.tanh(raw * 1.45) * 0.74;
  }
  return buf;
}

/** Crisp granular pebble & loose gravel tire buffer. */
function makeGravelTextureBuffer(ctx) {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * 1.8);
  const buf = ctx.createBuffer(1, len, sr);
  const d = buf.getChannelData(0);

  let lp = 0;
  for (let i = 0; i < len; i++) {
    lp = lp * 0.80 + (Math.random() * 2 - 1) * 0.20;
    d[i] = lp * 0.15;
  }
  const pebbles = 240;
  for (let p = 0; p < pebbles; p++) {
    const start = Math.floor(Math.random() * (len - 200));
    const amp = 0.22 + Math.random() * 0.65;
    const decay = 0.032 + Math.random() * 0.09;
    const freq = 0.30 + Math.random() * 0.52;
    for (let k = 0; k < 150; k++) {
      d[start + k] += Math.sin(k * freq) * Math.exp(-k * decay) * amp * (0.5 + 0.5 * Math.random());
    }
  }
  return buf;
}

function makeRainDropletBuffer(ctx) {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * 2.5);
  const buf = ctx.createBuffer(1, len, sr);
  const d = buf.getChannelData(0);

  let b0 = 0;
  for (let i = 0; i < len; i++) {
    b0 = b0 * 0.90 + (Math.random() * 2 - 1) * 0.10;
    d[i] = b0 * 0.13;
  }
  for (let i = 0; i < 240; i++) {
    const s = Math.floor(Math.random() * (len - 260));
    const amp = 0.08 + Math.random() * 0.24;
    const tau = 35 + Math.random() * 85;
    const w = (850 + Math.random() * 2200) * Math.PI * 2 / sr;
    for (let k = 0; k < 220; k++) {
      d[s + k] += Math.sin(k * w) * Math.exp(-k / tau) * amp;
    }
  }
  return buf;
}

/** Wet viscous mud squelch, suction bubble pops, and sloppy tread-shear texture buffer. */
function makeMudSquelchBuffer(ctx) {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * 2.2);
  const buf = ctx.createBuffer(1, len, sr);
  const d = buf.getChannelData(0);

  let lp = 0;
  let hp = 0;
  let prev = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    lp = lp * 0.90 + w * 0.10;
    hp = lp - prev * 0.65;
    prev = lp;
    d[i] = hp * 0.28;
  }

  // Thick mud suction pops & sloppy tread churn impulses
  const squelches = 115;
  for (let s = 0; s < squelches; s++) {
    const start = Math.floor(Math.random() * (len - 900));
    const amp = 0.26 + Math.random() * 0.52;
    const pitchStart = 125 + Math.random() * 260;
    const pitchEnd = 65 + Math.random() * 140;
    const durSamples = Math.floor((0.025 + Math.random() * 0.045) * sr);
    let phase = 0;
    for (let k = 0; k < durSamples && start + k < len; k++) {
      const u = k / durSamples;
      const freq = pitchStart + (pitchEnd - pitchStart) * Math.pow(u, 0.72);
      phase += (Math.PI * 2 * freq) / sr;
      const env = Math.sin(Math.PI * u) * Math.exp(-u * 1.6);
      const grit = (Math.random() * 2 - 1) * 0.24 * (1 - u);
      d[start + k] += (Math.sin(phase) * 0.72 + grit) * env * amp;
    }
  }

  const fade = Math.min(Math.floor(sr * 0.12), Math.floor(len * 0.1));
  for (let i = 0; i < fade; i++) {
    const t = i / fade;
    const j = len - fade + i;
    d[j] = d[j] * (1 - t) + d[i] * t;
  }
  return buf;
}

export function createAudioEngine() {
  let ctx = null;
  let master = null;
  let noisePink = null;
  let noiseBrown = null;
  let engBuf = null;
  let gravelBuf = null;
  let mudBuf = null;
  let rainBuf = null;

  let initialized = false;
  let graphsBuilt = false;
  let graphScheduled = false;
  let muted = false;
  let paused = false;
  let engineOn = true;
  let lastGear = 1;
  let lastRpm = 0;
  let birdTimer = 2.4;
  let thunderTimer = 26.0;
  let brookPlopTimer = 1.2;
  let revBeepTimer = 0;
  let crashCooldown = 0;
  let landCooldown = 0;
  let gravelPingCooldown = 0;
  let mudSplatCooldown = 0;
  let creakCooldown = 0;
  let flutterCooldown = 0;
  let lastThrottle = false;
  let lastSpeed = 0;
  let startGrace = 0;
  let wasGameOver = false;

  const pendingTimers = new Set();

  // Continuous loop nodes
  let engSrc = null, engSubSrc = null, engFilter = null, engResFilter = null, engGain = null;
  let intakeGain = null, intakeFilter = null;
  let gravelGain = null, gravelFilter = null;
  let grassGain = null, snowGain = null;
  let mudGain = null, mudFilter = null;
  let skidGain = null, skidFilter = null;
  let waterGain = null, waterFilter = null;
  let windGain = null, windFilter = null;
  let riverGain = null, waterfallGain = null;
  let rainGain = null, forestBedGain = null;

  function scheduleSfx(fn, delayMs) {
    if (typeof setTimeout !== 'function') return null;
    const id = setTimeout(() => {
      pendingTimers.delete(id);
      if (ready()) fn();
    }, delayMs);
    pendingTimers.add(id);
    return id;
  }

  function cancelPendingSfx() {
    for (const id of pendingTimers) {
      clearTimeout(id);
    }
    pendingTimers.clear();
  }

  function makeBufLoop(buf, filterType, freq, q = 0.8) {
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start();
    return { src, filter, gain };
  }

  function buildAudioGraph() {
    if (graphsBuilt || !ctx || !master) return;
    graphsBuilt = true;

    noisePink = makeNaturalNoiseBuffer(ctx, 2.5, false);
    noiseBrown = makeNaturalNoiseBuffer(ctx, 2.5, true);
    engBuf = makeRallyEngineBuffer(ctx);
    gravelBuf = makeGravelTextureBuffer(ctx);
    mudBuf = makeMudSquelchBuffer(ctx);
    rainBuf = makeRainDropletBuffer(ctx);

    // 1) Twin-layer rally engine combustion + punchy exhaust cavity
    engSrc = ctx.createBufferSource();
    engSrc.buffer = engBuf;
    engSrc.loop = true;

    engSubSrc = ctx.createBufferSource();
    engSubSrc.buffer = engBuf;
    engSubSrc.loop = true;
    engSubSrc.playbackRate.value = 0.5;

    engFilter = ctx.createBiquadFilter();
    engFilter.type = 'lowpass';
    engFilter.frequency.value = 340;
    engFilter.Q.value = 1.2;

    engResFilter = ctx.createBiquadFilter();
    engResFilter.type = 'peaking';
    engResFilter.frequency.value = 135;
    engResFilter.Q.value = 1.6;
    engResFilter.gain.value = 5.0;

    engGain = ctx.createGain();
    engGain.gain.value = 0;

    const subGain = ctx.createGain();
    subGain.gain.value = 0.40;

    engSrc.connect(engFilter);
    engSubSrc.connect(subGain);
    subGain.connect(engFilter);
    engFilter.connect(engResFilter);
    engResFilter.connect(engGain);
    engGain.connect(master);
    engSrc.start();
    engSubSrc.start();

    // Turbo induction spool air whistle
    const intk = makeBufLoop(noisePink, 'bandpass', 1100, 2.6);
    intakeFilter = intk.filter;
    intakeGain = intk.gain;

    // 2) Surface tire & chassis loops
    const grav = makeBufLoop(gravelBuf, 'bandpass', 780, 0.75);
    gravelFilter = grav.filter;
    gravelGain = grav.gain;

    const gras = makeBufLoop(noiseBrown, 'bandpass', 390, 0.65);
    grassGain = gras.gain;

    const snw = makeBufLoop(noisePink, 'bandpass', 1350, 0.95);
    snowGain = snw.gain;

    const mud = makeBufLoop(mudBuf, 'bandpass', 320, 1.95);
    mudFilter = mud.filter;
    mudGain = mud.gain;

    const skd = makeBufLoop(gravelBuf, 'bandpass', 1120, 1.35);
    skidFilter = skd.filter;
    skidGain = skd.gain;

    const wtr = makeBufLoop(noisePink, 'bandpass', 520, 0.55);
    waterFilter = wtr.filter;
    waterGain = wtr.gain;

    // 3) Environmental atmosphere loops
    const wnd = makeBufLoop(noiseBrown, 'lowpass', 280, 0.65);
    windFilter = wnd.filter;
    windGain = wnd.gain;

    const rvr = makeBufLoop(noiseBrown, 'lowpass', 410, 0.55);
    riverGain = rvr.gain;

    const wfall = makeBufLoop(noisePink, 'lowpass', 540, 0.5);
    waterfallGain = wfall.gain;

    const rain = makeBufLoop(rainBuf, 'lowpass', 2900, 0.6);
    rainGain = rain.gain;

    const fbed = makeBufLoop(noisePink, 'bandpass', 950, 0.75);
    forestBedGain = fbed.gain;
  }

  function init() {
    if (initialized) return;
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      ctx = new AudioCtx();
    } catch (_) {
      return;
    }
    initialized = true;

    master = ctx.createGain();
    master.gain.value = muted || paused ? 0 : 0.80;

    const warmShelf = ctx.createBiquadFilter();
    warmShelf.type = 'lowshelf';
    warmShelf.frequency.value = 135;
    warmShelf.gain.value = 2.6;

    const airCut = ctx.createBiquadFilter();
    airCut.type = 'lowpass';
    airCut.frequency.value = 7800;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -11;
    comp.knee.value = 14;
    comp.ratio.value = 4.2;
    comp.attack.value = 0.005;
    comp.release.value = 0.18;

    master.connect(warmShelf);
    warmShelf.connect(airCut);
    airCut.connect(comp);
    comp.connect(ctx.destination);

    if (!graphScheduled) {
      graphScheduled = true;
      setTimeout(buildAudioGraph, 0);
    }
  }

  function unlock() {
    if (!initialized) init();
    if (ctx && ctx.state === 'suspended' && !paused) {
      ctx.resume().catch(() => {});
    }
  }

  function ready() {
    return !!(graphsBuilt && ctx && master && !muted && !paused && ctx.state === 'running');
  }

  function zeroVehicleLoops(timeConst = 0.03) {
    if (!graphsBuilt || !ctx) return;
    const now = ctx.currentTime;
    const nodes = [engGain, intakeGain, gravelGain, grassGain, snowGain, mudGain, skidGain, waterGain];
    for (let i = 0; i < nodes.length; i++) {
      if (nodes[i]) nodes[i].gain.setTargetAtTime(0, now, timeConst);
    }
  }

  /** Cleanly silence all continuous vehicle & timed SFX loops (used on Game Over / Reset / Lobby). */
  function silenceRaceAudio({ keepAmbience = false } = {}) {
    cancelPendingSfx();
    startGrace = 0;
    revBeepTimer = 0.25;
    mudSplatCooldown = 0.25;
    zeroVehicleLoops(0.025);
    if (!keepAmbience && graphsBuilt && ctx) {
      const now = ctx.currentTime;
      const amb = [windGain, riverGain, waterfallGain, rainGain, forestBedGain];
      for (let i = 0; i < amb.length; i++) {
        if (amb[i]) amb[i].gain.setTargetAtTime(0, now, 0.04);
      }
    }
  }

  function setMuted(flag) {
    muted = !!flag;
    if (muted) cancelPendingSfx();
    if (master && ctx) {
      master.gain.setTargetAtTime(muted || paused ? 0 : 0.80, ctx.currentTime, 0.04);
    }
    return muted;
  }

  function setPaused(flag) {
    paused = !!flag;
    if (paused) cancelPendingSfx();
    if (!ctx || !master) return;
    if (paused) {
      master.gain.setTargetAtTime(0, ctx.currentTime, 0.04);
      ctx.suspend().catch(() => {});
    } else if (!muted) {
      ctx.resume().catch(() => {});
      master.gain.setTargetAtTime(0.80, ctx.currentTime, 0.07);
    }
  }

  function playNoiseBurst(buf, duration, freqStart, freqEnd, gainPeak, q = 0.8, type = 'lowpass', delaySec = 0) {
    if (!ready()) return;
    const t0 = ctx.currentTime + delaySec;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(Math.max(40, freqStart), t0);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t0 + duration);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0008, t0);
    g.gain.linearRampToValueAtTime(gainPeak, t0 + Math.min(0.018, duration * 0.16));
    g.gain.exponentialRampToValueAtTime(0.0006, t0 + duration);
    src.connect(filter);
    filter.connect(g);
    g.connect(master);
    src.start(t0, Math.random() * 1.4, duration + 0.05);
  }

  function playTonePunch(fStart, fEnd, duration, gainPeak, type = 'sine', delaySec = 0) {
    if (!ready()) return;
    const t0 = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, fStart), t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, fEnd), t0 + duration);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0008, t0);
    g.gain.linearRampToValueAtTime(gainPeak, t0 + Math.min(0.012, duration * 0.15));
    g.gain.exponentialRampToValueAtTime(0.0005, t0 + duration);
    osc.connect(g);
    g.connect(master);
    osc.start(t0);
    osc.stop(t0 + duration + 0.03);
  }

  /** Crisp modern tactical motorsport UI click. */
  function playSwitchClick() {
    if (!ready()) return;
    playNoiseBurst(noisePink, 0.022, 3400, 1100, 0.18, 2.2, 'bandpass');
    playTonePunch(420, 190, 0.028, 0.06, 'triangle');
  }

  /** Snappy modern rally push-button ignition -> aggressive throttle bark -> idle settle. */
  function playEngineStart() {
    if (!ready()) return;
    startGrace = 0.72;
    const now = ctx.currentTime;
    playSwitchClick();

    const chug = ctx.createBufferSource();
    chug.buffer = engBuf;
    chug.playbackRate.setValueAtTime(0.55, now + 0.04);
    chug.playbackRate.exponentialRampToValueAtTime(1.62, now + 0.28);
    chug.playbackRate.exponentialRampToValueAtTime(0.92, now + 0.72);

    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(320, now + 0.04);
    flt.frequency.linearRampToValueAtTime(980, now + 0.28);
    flt.frequency.exponentialRampToValueAtTime(360, now + 0.72);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now + 0.04);
    g.gain.linearRampToValueAtTime(0.42, now + 0.26);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.76);

    chug.connect(flt);
    flt.connect(g);
    g.connect(master);
    chug.start(now + 0.04, 0, 0.80);

    playNoiseBurst(noisePink, 0.18, 900, 1450, 0.06, 2.0, 'bandpass', 0.04);
    playNoiseBurst(noiseBrown, 0.22, 290, 95, 0.24, 0.9, 'lowpass', 0.24);
  }

  /** Clean fuel-cut engine shutdown without lingering rattle. */
  function playEngineStop() {
    if (!ready()) return;
    startGrace = 0;
    cancelPendingSfx();
    const now = ctx.currentTime;
    playSwitchClick();

    const offSrc = ctx.createBufferSource();
    offSrc.buffer = engBuf;
    offSrc.playbackRate.setValueAtTime(0.90, now + 0.02);
    offSrc.playbackRate.exponentialRampToValueAtTime(0.38, now + 0.42);

    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(300, now + 0.02);
    flt.frequency.exponentialRampToValueAtTime(90, now + 0.42);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.24, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

    offSrc.connect(flt);
    flt.connect(g);
    g.connect(master);
    offSrc.start(now + 0.02, 0, 0.48);
  }

  function setEngineOn(flag, { playSound = true } = {}) {
    const next = !!flag;
    const changed = next !== engineOn;
    engineOn = next;
    if (!next) cancelPendingSfx();
    if (playSound) {
      if (next && (changed || startGrace <= 0)) playEngineStart();
      else if (!next && changed) playEngineStop();
    }
    if (!next) zeroVehicleLoops(0.03);
    return engineOn;
  }

  /** Turbo wastegate "stu-tu-tu" flutter on throttle lift / upshift. */
  function playTurboFlutter(intensity = 0.75) {
    if (!ready() || flutterCooldown > 0) return;
    flutterCooldown = 0.42;
    const k = clamp(intensity, 0.3, 1.2);
    for (let i = 0; i < 3; i++) {
      const d = i * 0.052;
      const amp = (0.065 - i * 0.016) * k;
      playNoiseBurst(noisePink, 0.042, 2600 - i * 320, 1450 - i * 210, amp, 3.6, 'bandpass', d);
    }
  }

  function playRevBlip() {
    if (!ready() || !engineOn) return;
    playNoiseBurst(noiseBrown, 0.16, 360, 150, 0.14, 0.9, 'lowpass');
    playTonePunch(78, 128, 0.12, 0.06, 'triangle');
  }

  /** Sequential rally dog-box mechanical shift clack + exhaust pop. */
  function playGearShift(upshift = true) {
    if (!ready()) return;
    playTonePunch(upshift ? 280 : 210, 110, 0.042, 0.075, 'triangle');
    playNoiseBurst(noisePink, 0.035, 1900, 680, 0.09, 2.2, 'bandpass');
    if (upshift && lastRpm > 0.48) {
      playNoiseBurst(noiseBrown, 0.08, 320, 90, 0.16, 1.1, 'lowpass', 0.02);
      playTurboFlutter(0.62);
    }
  }

  function playSplash(intensity = 0.8) {
    if (!ready()) return;
    const k = clamp(intensity, 0.2, 1.4);
    playNoiseBurst(noisePink, 0.65, 920, 210, 0.36 * k, 0.6, 'lowpass');
    playNoiseBurst(noisePink, 0.42, 2400, 640, 0.22 * k, 0.85, 'bandpass');
  }

  function playDeepWaterEntry(intensity = 1.0) {
    if (!ready()) return;
    const k = clamp(intensity, 0.28, 1.55);
    playTonePunch(92, 36, 0.26, 0.26 * k, 'sine');
    playNoiseBurst(noiseBrown, 0.34, 210, 56, 0.52 * k, 0.9, 'lowpass');
    playNoiseBurst(noisePink, 0.86, 1100, 200, 0.44 * k, 0.55, 'lowpass');
    playNoiseBurst(noisePink, 0.64, 2600, 720, 0.28 * k, 0.8, 'bandpass');
    scheduleSfx(() => playNoiseBurst(noisePink, 0.48, 1850, 480, 0.20 * k, 0.85, 'bandpass'), 110);
  }

  /** Coilover damper hydraulic compression thump + suspension air hiss. */
  function playLanding(intensity = 0.6) {
    if (!ready() || landCooldown > 0) return;
    landCooldown = 0.22;
    const k = clamp(intensity, 0.18, 1.25);
    playTonePunch(98, 36, 0.18, 0.24 * k, 'sine');
    playNoiseBurst(noiseBrown, 0.20, 160, 48, 0.44 * k, 0.95, 'lowpass');
    playNoiseBurst(noisePink, 0.12, 2200, 950, 0.11 * k, 1.5, 'bandpass');
    playNoiseBurst(gravelBuf, 0.18, 760, 260, 0.16 * k, 0.85, 'bandpass');
  }

  /** Punchy modern rally impact: sub-bass frame punch + tight chassis crunch + grit spray. */
  function playCrash(intensity = 0.7) {
    if (!ready() || crashCooldown > 0) return;
    crashCooldown = 0.20;
    const k = clamp(intensity, 0.22, 1.35);
    playTonePunch(108, 32, 0.26, 0.34 * k, 'triangle');
    playNoiseBurst(noiseBrown, 0.34, 220, 44, 0.56 * k, 0.9, 'lowpass');
    playNoiseBurst(gravelBuf, 0.24, 1650, 340, 0.28 * k, 0.85, 'bandpass');
    scheduleSfx(() => playNoiseBurst(noiseBrown, 0.18, 140, 52, 0.22 * k, 1.0, 'lowpass'), 85);
  }

  /** Crisp snapping timber crack + hollow plank break. */
  function playWoodBreak(intensity = 0.75) {
    if (!ready() || crashCooldown > 0) return;
    crashCooldown = 0.13;
    const k = clamp(intensity, 0.25, 1.3);
    playTonePunch(320, 115, 0.08, 0.18 * k, 'triangle');
    playNoiseBurst(noisePink, 0.075, 2200, 580, 0.40 * k, 1.4, 'bandpass');
    playNoiseBurst(noiseBrown, 0.19, 300, 82, 0.44 * k, 1.15, 'lowpass');
    scheduleSfx(() => playNoiseBurst(noisePink, 0.055, 1550, 420, 0.22 * k, 1.5, 'bandpass'), 62);
  }

  /** Metallic rally skid-plate / roll-bar clank with clean harmonic ring. */
  function playMetalClank(intensity = 0.75) {
    if (!ready() || crashCooldown > 0) return;
    crashCooldown = 0.13;
    const k = clamp(intensity, 0.25, 1.3);
    const now = ctx.currentTime;
    const freqs = [295, 468, 742, 1180];
    for (let i = 0; i < freqs.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freqs[i] * (0.96 + Math.random() * 0.08), now);
      osc.frequency.exponentialRampToValueAtTime(freqs[i] * 0.89, now + 0.28);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0008, now);
      g.gain.linearRampToValueAtTime((i === 0 ? 0.18 : 0.09) * k, now + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0005, now + 0.30);
      osc.connect(g);
      g.connect(master);
      osc.start(now);
      osc.stop(now + 0.32);
    }
    playNoiseBurst(noisePink, 0.12, 2100, 620, 0.24 * k, 1.5, 'bandpass');
    playTonePunch(118, 42, 0.14, 0.20 * k, 'sine');
  }

  /** Crisp slate-stone clatter & gravel scatter. */
  function playStoneClatter(intensity = 0.75) {
    if (!ready() || crashCooldown > 0) return;
    crashCooldown = 0.14;
    const k = clamp(intensity, 0.25, 1.3);
    playTonePunch(220, 95, 0.065, 0.14 * k, 'triangle');
    playNoiseBurst(noiseBrown, 0.15, 360, 90, 0.38 * k, 1.1, 'lowpass');
    playNoiseBurst(gravelBuf, 0.28, 1800, 480, 0.36 * k, 0.9, 'bandpass');
    scheduleSfx(() => playNoiseBurst(gravelBuf, 0.18, 1350, 380, 0.22 * k, 1.0, 'bandpass'), 78);
  }

  function playBrushRustle(intensity = 0.5) {
    if (!ready() || crashCooldown > 0) return;
    crashCooldown = 0.15;
    const k = clamp(intensity, 0.2, 1.0);
    playNoiseBurst(noisePink, 0.19, 2500, 740, 0.17 * k, 0.95, 'bandpass');
  }

  function playTreeCrash(intensity = 0.85) {
    if (!ready() || crashCooldown > 0) return;
    crashCooldown = 0.18;
    const k = clamp(intensity, 0.3, 1.35);
    playTonePunch(96, 30, 0.28, 0.36 * k, 'triangle');
    playNoiseBurst(noiseBrown, 0.30, 200, 46, 0.60 * k, 0.95, 'lowpass');
    playNoiseBurst(noisePink, 0.10, 1250, 360, 0.32 * k, 1.3, 'bandpass');
    scheduleSfx(() => playNoiseBurst(noisePink, 0.32, 2100, 720, 0.18 * k, 0.9, 'bandpass'), 65);
  }

  /** Modern pit-lane digital telemetry countdown tick. */
  function playCountdownTick(urgent = false) {
    if (!ready()) return;
    const f = urgent ? 1046.5 : 659.25;
    playTonePunch(f, f * 0.98, urgent ? 0.11 : 0.08, urgent ? 0.075 : 0.048, 'triangle');
    if (urgent) {
      playTonePunch(f * 1.5, f * 1.48, 0.09, 0.032, 'sine', 0.045);
    }
    playNoiseBurst(noisePink, 0.016, 3200, 1600, urgent ? 0.055 : 0.035, 2.4, 'bandpass');
  }

  /** Modern lush motorsport victory synth-chord swell. */
  function playLevelCompleteFanfare(unlockSpecial = false) {
    if (!ready()) return;
    const now = ctx.currentTime;
    const notes = unlockSpecial
      ? [392.0, 493.88, 587.33, 739.99, 987.77]
      : [392.0, 493.88, 587.33, 783.99];
    notes.forEach((f, idx) => {
      const t = now + idx * (unlockSpecial ? 0.085 : 0.075);
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      const ov = ctx.createOscillator();
      ov.type = 'sine';
      ov.frequency.setValueAtTime(f * 2, t);
      const flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(2200, t);
      flt.frequency.exponentialRampToValueAtTime(680, t + 1.35);
      const g = ctx.createGain();
      const og = ctx.createGain();
      og.gain.value = 0.24;
      g.gain.setValueAtTime(0.0006, t);
      g.gain.linearRampToValueAtTime(unlockSpecial ? 0.095 : 0.08, t + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0005, t + (idx === notes.length - 1 ? 1.85 : 1.05));
      osc.connect(flt);
      ov.connect(og);
      og.connect(flt);
      flt.connect(g);
      g.connect(master);
      osc.start(t);
      ov.start(t);
      osc.stop(t + 1.95);
      ov.stop(t + 1.95);
    });
  }

  /** Clean Game Over telemetry cue (no looping glitches). */
  function playGameOverCue(reason = 'wrecked') {
    if (!ready()) return;
    cancelPendingSfx();
    const notes = reason === 'timeUp' ? [523.25, 440.0, 329.63] : [293.66, 220.0, 146.83];
    notes.forEach((f, i) => {
      playTonePunch(f, f * 0.94, 0.24, 0.075 / (1 + i * 0.2), 'triangle', i * 0.11);
    });
    if (reason === 'wrecked') {
      playTonePunch(88, 28, 0.36, 0.22, 'sine', 0);
    }
  }

  function playGravelPing() {
    if (!ready() || gravelPingCooldown > 0) return;
    gravelPingCooldown = 0.15 + Math.random() * 0.24;
    const f = 1580 + Math.random() * 1400;
    playTonePunch(f, f * 0.80, 0.052, 0.016 + Math.random() * 0.01, 'sine');
  }

  /** Sloppy tire suction squelch & muddy wheel arch splatter impulse. */
  function playMudSplat(intensity = 0.65) {
    if (!ready() || mudSplatCooldown > 0) return;
    mudSplatCooldown = 0.16 + Math.random() * 0.18;
    const k = clamp(intensity, 0.22, 1.25);
    playNoiseBurst(mudBuf || noiseBrown, 0.12 + Math.random() * 0.06, 680 + Math.random() * 240, 185, 0.22 * k, 2.35, 'bandpass');
    playTonePunch(165 + Math.random() * 85, 78, 0.075, 0.065 * k, 'sine');
  }

  /** Coilover spring & damper valve hiss/creak. */
  function playSuspensionCreak(intensity = 0.5) {
    if (!ready() || creakCooldown > 0) return;
    creakCooldown = 0.58;
    const k = clamp(intensity, 0.2, 1.0);
    playNoiseBurst(noisePink, 0.13, 1850, 720, 0.075 * k, 1.8, 'bandpass');
    playTonePunch(145, 118, 0.18, 0.042 * k, 'triangle');
  }

  function playCheckpointHorn() {
    if (!ready()) return;
    playTonePunch(440.0, 440.0, 0.42, 0.055, 'sine', 0);
    playTonePunch(659.25, 659.25, 0.46, 0.045, 'triangle', 0.035);
  }

  /** Crisp modern motorsport gate-clear harmonic chime. */
  function playFlagChime() {
    if (!ready()) return;
    const freqs = [523.25, 659.25, 783.99];
    freqs.forEach((f, idx) => {
      playTonePunch(f, f * 1.003, 0.52, 0.072 / (1 + idx * 0.22), 'triangle', idx * 0.055);
    });
  }

  /** Punchy twin-trumpet rally air horn. */
  function playHorn() {
    if (!ready()) return;
    const now = ctx.currentTime;
    const cabinet = ctx.createBiquadFilter();
    cabinet.type = 'bandpass';
    cabinet.frequency.value = 820;
    cabinet.Q.value = 0.9;
    const outG = ctx.createGain();
    outG.gain.setValueAtTime(0.001, now);
    outG.gain.linearRampToValueAtTime(0.24, now + 0.018);
    outG.gain.setValueAtTime(0.24, now + 0.26);
    outG.gain.exponentialRampToValueAtTime(0.0008, now + 0.38);
    cabinet.connect(outG);
    outG.connect(master);

    for (const f of [370.0, 466.16]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, now);
      const overtone = ctx.createOscillator();
      overtone.type = 'triangle';
      overtone.frequency.setValueAtTime(f * 2, now);
      const og = ctx.createGain();
      og.gain.value = 0.24;
      osc.connect(cabinet);
      overtone.connect(og);
      og.connect(cabinet);
      osc.start(now);
      overtone.start(now);
      osc.stop(now + 0.40);
      overtone.stop(now + 0.40);
    }
  }

  function playBirdChirp(tropical = false) {
    if (!ready()) return;
    const now = ctx.currentTime;
    const notes = tropical ? 2 + Math.floor(Math.random() * 2) : 2;
    const base = tropical ? 1650 + Math.random() * 680 : 1900 + Math.random() * 650;
    for (let i = 0; i < notes; i++) {
      const t = now + i * (0.14 + Math.random() * 0.06);
      const f0 = base * (i % 2 === 0 ? 1.0 : 1.18);
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(f0 * (i % 2 === 0 ? 1.24 : 0.88), t + 0.075);
      osc.frequency.exponentialRampToValueAtTime(f0 * 0.96, t + 0.14);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0004, t);
      g.gain.linearRampToValueAtTime(0.016, t + 0.024);
      g.gain.exponentialRampToValueAtTime(0.0004, t + 0.16);
      osc.connect(g);
      g.connect(master);
      osc.start(t);
      osc.stop(t + 0.18);
    }
  }

  function playBrookPlop() {
    if (!ready()) return;
    const base = 290 + Math.random() * 220;
    playTonePunch(base, base * 1.55, 0.075, 0.015, 'sine');
  }

  function playThunder() {
    if (!ready()) return;
    playNoiseBurst(noiseBrown, 3.6, 130, 36, 0.22, 0.7, 'lowpass');
  }

  function playAnomalyFlip() {
    if (!ready()) return;
    playTonePunch(210, 560, 0.26, 0.085, 'triangle');
    playTonePunch(315, 840, 0.32, 0.055, 'sine', 0.07);
  }

  function playAnomalyDrop() {
    if (!ready()) return;
    playTonePunch(240, 64, 0.55, 0.14, 'sawtooth');
    playNoiseBurst(noiseBrown, 0.65, 220, 55, 0.16, 0.8, 'lowpass');
  }

  function playCrystalPickup() {
    if (!ready()) return;
    playTonePunch(659.25, 880, 0.16, 0.075, 'sine');
    playTonePunch(987.77, 1318.5, 0.24, 0.068, 'triangle', 0.05);
  }

  function playSpeedRing() {
    if (!ready()) return;
    playNoiseBurst(noisePink, 0.28, 600, 2600, 0.09, 1.4, 'bandpass');
    playTonePunch(280, 920, 0.26, 0.08, 'sawtooth');
  }

  function playWarpWhoosh() {
    if (!ready()) return;
    playNoiseBurst(noisePink, 0.48, 220, 3200, 0.16, 1.2, 'bandpass');
    playTonePunch(160, 1180, 0.38, 0.09, 'sine');
    playTonePunch(880, 220, 0.34, 0.07, 'triangle', 0.16);
  }

  function playMirageGlitch() {
    if (!ready()) return;
    playTonePunch(520, 190, 0.11, 0.07, 'square');
    playTonePunch(390, 130, 0.14, 0.065, 'sawtooth', 0.08);
  }

  function playScrambleWarn() {
    if (!ready()) return;
    playTonePunch(780, 740, 0.09, 0.055, 'square');
    playTonePunch(780, 740, 0.09, 0.055, 'square', 0.14);
  }

  function playSectorSave() {
    if (!ready()) return;
    playTonePunch(440, 440, 0.12, 0.06, 'triangle');
    playTonePunch(554.37, 554.37, 0.14, 0.06, 'triangle', 0.08);
    playTonePunch(659.25, 659.25, 0.26, 0.075, 'triangle', 0.16);
  }

  function playBoulderImpact() {
    if (!ready()) return;
    playNoiseBurst(noiseBrown, 0.42, 180, 48, 0.24, 0.65, 'lowpass');
    playTonePunch(110, 34, 0.28, 0.18, 'triangle');
  }

  function update(dt, state = {}) {
    if (crashCooldown > 0) crashCooldown -= dt;
    if (landCooldown > 0) landCooldown -= dt;
    if (gravelPingCooldown > 0) gravelPingCooldown -= dt;
    if (mudSplatCooldown > 0) mudSplatCooldown -= dt;
    if (creakCooldown > 0) creakCooldown -= dt;
    if (flutterCooldown > 0) flutterCooldown -= dt;
    if (startGrace > 0) startGrace -= dt;
    if (!ready()) return;

    const isGameOver = !!state.gameOver;
    if (isGameOver && !wasGameOver) {
      silenceRaceAudio({ keepAmbience: true });
    }
    wasGameOver = isGameOver;

    const effState = {
      ...state,
      engineOn: isGameOver ? false : (state.engineOn !== undefined ? state.engineOn : engineOn),
      gameOver: isGameOver,
    };
    const p = computeAudioParams(effState);
    const now = ctx.currentTime;

    if (!isGameOver && !effState.inLobby && p.engineOn) {
      if (effState.throttle && !lastThrottle && Math.abs(effState.speed || 0) < 6.5 && !effState.reversing) {
        playRevBlip();
      } else if (!effState.throttle && lastThrottle && lastRpm > 0.56 && !effState.reversing) {
        playTurboFlutter(clamp((lastRpm - 0.5) * 1.6, 0.45, 1.0));
      }
      if (p.gear !== lastGear && !effState.reversing && p.gear > 0 && lastGear > 0) {
        playGearShift(p.gear > lastGear);
      }
    }
    lastThrottle = !isGameOver && !!effState.throttle;
    lastSpeed = isGameOver ? 0 : Math.abs(effState.speed || 0);
    lastGear = p.gear;
    lastRpm = p.rpm;

    if (isGameOver) {
      zeroVehicleLoops(0.025);
    } else {
      // Never stretch engine/tire sample playback rates into glitchy sub-0.6x slow-mo during wrecks
      const rate = p.engineOn ? (effState.inLobby ? 0.78 : 0.80 + p.rpm * 1.60) : 0.80;
      engSrc.playbackRate.setTargetAtTime(rate, now, 0.05);
      engSubSrc.playbackRate.setTargetAtTime(rate * 0.5, now, 0.05);
      engFilter.frequency.setTargetAtTime(
        effState.inLobby ? 190 : 230 + p.rpm * 820 + (effState.throttle ? 180 : 0),
        now,
        0.05
      );
      engGain.gain.setTargetAtTime(startGrace > 0.3 ? 0.08 : p.engineGain, now, 0.09);

      intakeFilter.frequency.setTargetAtTime(920 + p.rpm * 1250, now, 0.07);
      intakeGain.gain.setTargetAtTime(p.turboGain, now, 0.07);

      gravelFilter.frequency.setTargetAtTime(620 + Math.min(680, lastSpeed * 26), now, 0.06);
      gravelGain.gain.setTargetAtTime(p.gravelGain, now, 0.06);
      grassGain.gain.setTargetAtTime(p.grassGain, now, 0.07);
      snowGain.gain.setTargetAtTime(p.snowGain, now, 0.07);

      mudFilter.frequency.setTargetAtTime(240 + Math.min(380, lastSpeed * 22) + Math.sin(now * 8.3) * 58 + Math.cos(now * 13.7) * 34, now, 0.05);
      mudGain.gain.setTargetAtTime(p.mudGain, now, 0.06);

      skidFilter.frequency.setTargetAtTime(980 + p.rpm * 440, now, 0.05);
      skidGain.gain.setTargetAtTime(p.skidGain, now, 0.05);

      waterFilter.frequency.setTargetAtTime(420 + Math.min(680, lastSpeed * 38), now, 0.06);
      waterGain.gain.setTargetAtTime(p.waterGain, now, 0.06);

      if (!effState.inLobby && !effState.inWater && (effState.inMud || effState.surf === 'mud') && lastSpeed > 1.8) {
        const splatChance = (1.6 + Math.min(3.4, lastSpeed * 0.24)) * dt;
        if (Math.random() < splatChance) {
          playMudSplat(clamp(0.35 + lastSpeed / 14 + (effState.slip || 0) * 0.45, 0.35, 1.15));
        }
      }

      if (!effState.inLobby && !effState.inWater && !effState.inMud && !effState.inSnow && lastSpeed > 7.5 && (effState.onRoad || effState.surf === 'rock')) {
        const pingChance = (effState.surf === 'rock' ? 1.8 : 0.85) * dt * clamp((lastSpeed - 7.5) / 14, 0.15, 1.0);
        if (Math.random() < pingChance) playGravelPing();
      }
    }

    const breeze = 0.78 + 0.22 * Math.sin(now * 0.24);
    windFilter.frequency.setTargetAtTime(210 + p.rpm * 340 + lastSpeed * 12 + breeze * 80, now, 0.14);
    windGain.gain.setTargetAtTime(p.windGain * breeze, now, 0.14);

    riverGain.gain.setTargetAtTime(p.riverGain, now, 0.18);
    waterfallGain.gain.setTargetAtTime(p.waterfallGain, now, 0.22);
    rainGain.gain.setTargetAtTime(p.rainGain, now, 0.30);
    forestBedGain.gain.setTargetAtTime(p.insectGain * (0.85 + 0.15 * Math.sin(now * 0.45)), now, 0.40);

    birdTimer -= dt;
    if (birdTimer <= 0 && p.birdLevel > 0.2) {
      playBirdChirp(!!effState.inForest);
      birdTimer = (effState.inForest ? 4.2 : 5.5) + Math.random() * 6.8;
    }

    if (p.brookGain > 0.03) {
      brookPlopTimer -= dt;
      if (brookPlopTimer <= 0) {
        playBrookPlop();
        brookPlopTimer = 0.75 + Math.random() * 1.3;
      }
    }

    if (effState.inForest) {
      thunderTimer -= dt;
      if (thunderTimer <= 0) {
        playThunder();
        thunderTimer = 28 + Math.random() * 32;
      }
    }

    if (!isGameOver && !effState.inLobby && p.engineOn && effState.reversing && lastSpeed > 0.6) {
      revBeepTimer -= dt;
      if (revBeepTimer <= 0) {
        playTonePunch(940, 920, 0.10, 0.026, 'sine');
        revBeepTimer = 0.85;
      }
    } else {
      revBeepTimer = 0.18;
    }
  }

  return {
    unlock,
    setMuted,
    isMuted: () => muted,
    setPaused,
    setEngineOn,
    isEngineOn: () => engineOn,
    silenceRaceAudio,
    update,
    playEngineStart,
    playEngineStop,
    playSwitchClick,
    playRevBlip,
    playTurboFlutter,
    playSplash,
    playDeepWaterEntry,
    playLanding,
    playCrash,
    playWoodBreak,
    playMetalClank,
    playStoneClatter,
    playBrushRustle,
    playTreeCrash,
    playCountdownTick,
    playLevelCompleteFanfare,
    playGameOverCue,
    playGravelPing,
    playMudSplat,
    playSuspensionCreak,
    playFlagChime,
    playCheckpointHorn,
    playHorn,
    playThunder,
    playAnomalyFlip,
    playAnomalyDrop,
    playCrystalPickup,
    playSpeedRing,
    playWarpWhoosh,
    playMirageGlitch,
    playScrambleWarn,
    playSectorSave,
    playBoulderImpact,
  };
}
