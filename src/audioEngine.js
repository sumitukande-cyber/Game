/**
 * Real-world acoustic-modeled Web Audio API sound engine for Kashmir Rally.
 * Zero external audio files — 100% offline, calm, realistic, and tuned for peaceful driving.
 *
 * Uses pre-baked physical AudioBuffers (instead of harsh synth sawtooth/triangle waves):
 * - 4-stroke inline-4 combustion cycle loop (warm throaty diesel/petrol FJ40 rumble, pitched smoothly by RPM)
 * - Authentic key-turn ignition starter motor + compression chugs + smooth shutdown cough
 * - Granular gravel pebble-crunch loop, wet mud suction churn, soft grass/humus brush
 * - Calm rainforest canopy breeze, soothing distant river/waterfall whitewater, sparse leaf-rain droplets
 * - Musical distant forest birdsong with gentle natural warble contours (zero harsh high-pitch buzz!)
 * - Warm dual-tone Bosch-style SUV horn, deep damped chassis thud crashes & suspension landings
 */

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

const GEAR_SPEEDS = [0, 7.2, 13.4, 19.4, 25.0, 33.1];

/**
 * Pure parameter calculator (exported for unit tests).
 * Maps vehicle & environment telemetry to calm, realistic normalized audio levels.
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

  const isRunning = engineOn !== false;
  const rpm = !isRunning
    ? 0
    : inLobby
      ? 0.14
      : reversing
        ? clamp(0.24 + gearFrac * 0.58 + (throttle ? 0.14 : 0), 0.16, 1.0)
        : clamp(0.16 + gearFrac * 0.66 + (throttle ? 0.18 : -0.05), 0.14, 1.0);

  // Calm, warm real-cabin levels so you hear the peaceful forest around the 4x4
  const engineGain = !isRunning
    ? 0
    : inLobby
      ? 0.085
      : clamp(0.14 + rpm * 0.24 + (throttle ? 0.10 : 0), 0.10, 0.48);
  const engineFreq = !isRunning
    ? 0
    : 42 + rpm * 108 + (gear === 0 ? 10 : 0);
  const turboGain = isRunning && !inLobby && throttle && !reversing
    ? clamp((rpm - 0.48) * 0.055, 0, 0.04)
    : 0;

  const rollBase = inWater ? 0 : clamp((absSpeed - 0.6) / 15.0, 0, 1);
  const gravelGain = rollBase * (onRoad && !inSnow && !inMud ? 0.20 : inSnow ? 0.03 : inMud ? 0.07 : 0.10);
  const grassGain = rollBase * (!onRoad && !inSnow && !inMud ? 0.16 : 0.0);
  const snowGain = rollBase * (inSnow ? 0.20 : 0.0);
  const mudGain = inWater ? 0 : rollBase * (inMud ? 0.30 : 0.0);

  const skidRaw = clamp(slip * 0.78 + (braking && absSpeed > 4.5 ? 0.42 : 0), 0, 1);
  const skidGain = inWater
    ? 0
    : skidRaw * clamp((absSpeed - 2.0) / 8.5, 0, 1) * (inMud ? 0.07 : onRoad ? 0.15 : 0.10);

  const deepBoost = waterDepth >= 0.36 ? 1.28 : 1.0;
  const waterGain = inWater
    ? clamp(Math.pow(clamp(absSpeed / 13.0, 0, 1.35), 1.25) * clamp(0.40 + waterDepth * 0.50, 0.40, 1.05) * 0.40 * deepBoost, 0, 0.50)
    : 0;

  const altWind = clamp((altitude - 12) / 34, 0, 0.12);
  const windGain = inLobby
    ? clamp(0.055 + altWind * 0.6 + (inForest ? 0.025 : 0), 0.045, 0.14)
    : clamp(speedNorm * speedNorm * 0.20 + altWind + (inForest ? 0.055 : 0.03), 0.03, 0.28);

  const riverGain = clamp(1 - riverDist / 68.0, 0, 1) * (inForest ? 0.17 : 0.12);
  const brookGain = clamp(1 - riverDist / 32.0, 0, 1) * (inForest ? 0.14 : 0.09);
  const waterfallGain = clamp(1 - waterfallDist / 85.0, 0, 1) * 0.24;

  const effRain = clamp(rainLevel > 0 ? rainLevel : inForest ? 0.38 : 0, 0, 1);
  const rainGain = effRain * 0.16;

  // Soft peaceful woodland bed (uses gentle filtered rustle, never high-pitched whine!)
  const insectGain = inForest ? clamp((1 - speedNorm * 0.65) * 0.055, 0.015, 0.055) : 0;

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

/** Seamless brown/pink noise buffer — warm, velvety, soothing natural sound (never harsh static). */
function makeNaturalNoiseBuffer(ctx, durationSec = 4.0, brown = false) {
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
  // Crossfade seam so looping is 100% click-free
  const fade = Math.min(Math.floor(sr * 0.12), Math.floor(len * 0.1));
  for (let i = 0; i < fade; i++) {
    const t = i / fade;
    const j = len - fade + i;
    data[j] = data[j] * (1 - t) + data[i] * t;
  }
  return buf;
}

/**
 * Physically modeled 4-cylinder 4-stroke combustion AudioBuffer (FJ40-style warm off-road engine).
 * Smoothly loops with zero harsh sawtooth buzzing — sounds deep, throaty, and real!
 */
function makeFourCylinderEngineBuffer(ctx) {
  const sr = ctx.sampleRate;
  // Base cycle = 2 crank revolutions (4 firings) at ~850 RPM (~14.17 rev/s => 28.33 Hz firing rate)
  const baseHz = 14.17;
  const cycles = 4;
  const len = Math.floor((sr * cycles) / baseHz);
  const buf = ctx.createBuffer(1, len, sr);
  const d = buf.getChannelData(0);

  // Subtle realistic cylinder-to-cylinder variation so it breathes naturally
  const cylAmp = [1.0, 0.92, 0.98, 0.90];
  let prevNoise = 0;

  for (let i = 0; i < len; i++) {
    const phase = (i / len) * cycles; // 0 .. cycles (each integer = 2 revs = 4 firings)
    const crank = (phase * 4) % 4; // 0..4
    const cylIdx = Math.floor(crank);
    const u = crank - cylIdx; // 0..1 within one combustion stroke

    // Smooth asymmetric pressure pulse (sharp initial ignition thump, warm exponential tail)
    const pulse = Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.15)), 1.6) * Math.exp(-u * 2.75);
    const subThump = Math.sin(u * Math.PI * 2) * Math.exp(-u * 1.9);
    const harmonic2 = Math.sin(u * Math.PI * 4 + 0.4) * Math.exp(-u * 3.8) * 0.24;
    const harmonic3 = Math.sin(u * Math.PI * 6 + 0.9) * Math.exp(-u * 5.2) * 0.11;

    // Gentle lowpass exhaust air breath inside combustion stroke
    const breathRaw = (Math.random() * 2 - 1) * (0.2 + 0.8 * pulse);
    prevNoise = prevNoise * 0.86 + breathRaw * 0.14;

    const raw = (pulse * 0.62 + subThump * 0.34 + harmonic2 + harmonic3 + prevNoise * 0.32) * cylAmp[cylIdx];
    // Soft analog saturation (like muffler tube damping)
    d[i] = Math.tanh(raw * 1.35) * 0.72;
  }
  return buf;
}

/** Pre-baked granular pebble/gravel tire roll buffer (natural discrete tiny rock ticks). */
function makeGravelTextureBuffer(ctx) {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * 1.8);
  const buf = ctx.createBuffer(1, len, sr);
  const d = buf.getChannelData(0);

  // Soft bed of dirt hiss
  let lp = 0;
  for (let i = 0; i < len; i++) {
    lp = lp * 0.82 + (Math.random() * 2 - 1) * 0.18;
    d[i] = lp * 0.16;
  }
  // Scatter discrete pebble crunch taps
  const pebbles = 220;
  for (let p = 0; p < pebbles; p++) {
    const start = Math.floor(Math.random() * (len - 200));
    const amp = 0.2 + Math.random() * 0.65;
    const decay = 0.03 + Math.random() * 0.09;
    const freq = 0.28 + Math.random() * 0.48;
    for (let k = 0; k < 160; k++) {
      const env = Math.exp(-k * decay);
      d[start + k] += Math.sin(k * freq) * env * amp * (0.45 + 0.55 * Math.random());
    }
  }
  return buf;
}

/** Pre-baked calm rainfall droplet-on-leaves buffer (sparse organic taps, soothing not static). */
function makeRainDropletBuffer(ctx) {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * 2.5);
  const buf = ctx.createBuffer(1, len, sr);
  const d = buf.getChannelData(0);

  // Soft velvety background mist
  let b0 = 0;
  for (let i = 0; i < len; i++) {
    b0 = b0 * 0.90 + (Math.random() * 2 - 1) * 0.10;
    d[i] = b0 * 0.14;
  }
  // Sparse distinct leaf raindrops
  const drops = 260;
  for (let i = 0; i < drops; i++) {
    const s = Math.floor(Math.random() * (len - 260));
    const amp = 0.08 + Math.random() * 0.26;
    const tau = 35 + Math.random() * 85;
    const w = (850 + Math.random() * 2200) * Math.PI * 2 / sr;
    for (let k = 0; k < 240; k++) {
      d[s + k] += Math.sin(k * w) * Math.exp(-k / tau) * amp;
    }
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
  let rainBuf = null;

  let initialized = false;
  let graphsBuilt = false;
  let graphScheduled = false;
  let muted = false;
  let paused = false;
  let engineOn = true;
  let lastGear = 1;
  let birdTimer = 2.2;
  let thunderTimer = 24.0;
  let brookPlopTimer = 1.1;
  let revBeepTimer = 0;
  let crashCooldown = 0;
  let landCooldown = 0;
  let gravelPingCooldown = 0;
  let creakCooldown = 0;
  let lastThrottle = false;
  let lastSpeed = 0;
  let startGrace = 0;

  // Continuous nodes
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
    engBuf = makeFourCylinderEngineBuffer(ctx);
    gravelBuf = makeGravelTextureBuffer(ctx);
    rainBuf = makeRainDropletBuffer(ctx);

    // 1) Real 4-cylinder 4-stroke engine combustion loop + warm exhaust muffler cavity
    engSrc = ctx.createBufferSource();
    engSrc.buffer = engBuf;
    engSrc.loop = true;

    engSubSrc = ctx.createBufferSource();
    engSubSrc.buffer = engBuf;
    engSubSrc.loop = true;
    engSubSrc.playbackRate.value = 0.5;

    engFilter = ctx.createBiquadFilter();
    engFilter.type = 'lowpass';
    engFilter.frequency.value = 260;
    engFilter.Q.value = 1.4;

    engResFilter = ctx.createBiquadFilter();
    engResFilter.type = 'peaking';
    engResFilter.frequency.value = 115;
    engResFilter.Q.value = 1.8;
    engResFilter.gain.value = 5.5;

    engGain = ctx.createGain();
    engGain.gain.value = 0;

    const subGain = ctx.createGain();
    subGain.gain.value = 0.42;

    engSrc.connect(engFilter);
    engSubSrc.connect(subGain);
    subGain.connect(engFilter);
    engFilter.connect(engResFilter);
    engResFilter.connect(engGain);
    engGain.connect(master);
    engSrc.start();
    engSubSrc.start();

    // Subtle intake / turbo air rush (gentle bandpass breath, zero pure sine whistle)
    const intk = makeBufLoop(noisePink, 'bandpass', 620, 1.3);
    intakeFilter = intk.filter;
    intakeGain = intk.gain;

    // 2) Continuous surface foley loops
    const grav = makeBufLoop(gravelBuf, 'bandpass', 720, 0.7);
    gravelFilter = grav.filter;
    gravelGain = grav.gain;

    const gras = makeBufLoop(noiseBrown, 'bandpass', 380, 0.65);
    grassGain = gras.gain;

    const snw = makeBufLoop(noisePink, 'bandpass', 1200, 0.9);
    snowGain = snw.gain;

    // Wet thick mud suction/churn loop
    const mud = makeBufLoop(noiseBrown, 'bandpass', 240, 1.6);
    mudFilter = mud.filter;
    mudGain = mud.gain;

    const skd = makeBufLoop(gravelBuf, 'bandpass', 980, 1.15);
    skidFilter = skd.filter;
    skidGain = skd.gain;

    const wtr = makeBufLoop(noisePink, 'bandpass', 480, 0.55);
    waterFilter = wtr.filter;
    waterGain = wtr.gain;

    // 3) Calm, peaceful natural atmosphere loops
    const wnd = makeBufLoop(noiseBrown, 'lowpass', 260, 0.65);
    windFilter = wnd.filter;
    windGain = wnd.gain;

    const rvr = makeBufLoop(noiseBrown, 'lowpass', 390, 0.55);
    riverGain = rvr.gain;

    const wfall = makeBufLoop(noisePink, 'lowpass', 520, 0.5);
    waterfallGain = wfall.gain;

    const rain = makeBufLoop(rainBuf, 'lowpass', 2800, 0.6);
    rainGain = rain.gain;

    // Gentle peaceful woodland rustle (replaces piercing 4150Hz oscillator beep!)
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
    master.gain.value = muted || paused ? 0 : 0.78;

    // Gentle mastering low-shelf + soft compressor for warm, full, speaker-safe real-world sound
    const warmShelf = ctx.createBiquadFilter();
    warmShelf.type = 'lowshelf';
    warmShelf.frequency.value = 140;
    warmShelf.gain.value = 3.0;

    const airCut = ctx.createBiquadFilter();
    airCut.type = 'lowpass';
    airCut.frequency.value = 6800; // removes brittle digital fizz

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.knee.value = 16;
    comp.ratio.value = 4;
    comp.attack.value = 0.008;
    comp.release.value = 0.22;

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

  function setMuted(flag) {
    muted = !!flag;
    if (master && ctx) {
      master.gain.setTargetAtTime(muted || paused ? 0 : 0.78, ctx.currentTime, 0.05);
    }
    return muted;
  }

  function setPaused(flag) {
    paused = !!flag;
    if (!ctx || !master) return;
    if (paused) {
      master.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
      ctx.suspend().catch(() => {});
    } else if (!muted) {
      ctx.resume().catch(() => {});
      master.gain.setTargetAtTime(0.78, ctx.currentTime, 0.08);
    }
  }

  function ready() {
    return !!(graphsBuilt && ctx && master && !muted && !paused && ctx.state === 'running');
  }

  function playNoiseBurst(buf, duration, freqStart, freqEnd, gainPeak, q = 0.8, type = 'lowpass') {
    if (!ready()) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(Math.max(40, freqStart), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(gainPeak, now + Math.min(0.025, duration * 0.15));
    g.gain.exponentialRampToValueAtTime(0.0008, now + duration);
    src.connect(filter);
    filter.connect(g);
    g.connect(master);
    src.start(now, Math.random() * 1.5, duration + 0.06);
  }

  /** Crisp tactile brass/plastic key or dashboard switch click. */
  function playSwitchClick() {
    if (!ready()) return;
    playNoiseBurst(noisePink, 0.032, 2200, 780, 0.22, 1.4, 'bandpass');
    playNoiseBurst(noiseBrown, 0.026, 420, 140, 0.18, 1.0, 'lowpass');
  }

  /** Authentic 4x4 key-turn starter motor + heavy piston compression crank + warm catch & idle settle. */
  function playEngineStart() {
    if (!ready()) return;
    startGrace = 1.05;
    const now = ctx.currentTime;
    playSwitchClick();

    // Soft electric 12V starter solenoid whir + 3 real compression chugs using our engine sample
    const chug = ctx.createBufferSource();
    chug.buffer = engBuf;
    chug.playbackRate.setValueAtTime(0.42, now + 0.05);
    chug.playbackRate.linearRampToValueAtTime(0.68, now + 0.50);
    chug.playbackRate.exponentialRampToValueAtTime(1.42, now + 0.72);
    chug.playbackRate.exponentialRampToValueAtTime(0.92, now + 1.15);

    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(210, now + 0.05);
    flt.frequency.linearRampToValueAtTime(520, now + 0.72);
    flt.frequency.exponentialRampToValueAtTime(280, now + 1.15);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now + 0.05);
    g.gain.linearRampToValueAtTime(0.28, now + 0.18);
    g.gain.linearRampToValueAtTime(0.48, now + 0.70);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.25);

    chug.connect(flt);
    flt.connect(g);
    g.connect(master);
    chug.start(now + 0.05, 0, 1.28);

    // Subtle starter whir noise
    playNoiseBurst(noisePink, 0.48, 480, 620, 0.06, 2.2, 'bandpass');
    // Warm exhaust puff on catch
    setTimeout(() => playNoiseBurst(noiseBrown, 0.28, 220, 88, 0.22, 0.9, 'lowpass'), 490);
  }

  /** Realistic engine ignition-off shudder coast-down fading cleanly into peaceful silence. */
  function playEngineStop() {
    if (!ready()) return;
    startGrace = 0;
    const now = ctx.currentTime;
    playSwitchClick();

    const offSrc = ctx.createBufferSource();
    offSrc.buffer = engBuf;
    offSrc.playbackRate.setValueAtTime(0.92, now + 0.02);
    offSrc.playbackRate.exponentialRampToValueAtTime(0.32, now + 0.62);

    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(260, now + 0.02);
    flt.frequency.exponentialRampToValueAtTime(85, now + 0.62);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.32, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.66);

    offSrc.connect(flt);
    flt.connect(g);
    g.connect(master);
    offSrc.start(now + 0.02, 0, 0.70);

    playNoiseBurst(noiseBrown, 0.22, 180, 62, 0.14, 1.0, 'lowpass');
  }

  function setEngineOn(flag, { playSound = true } = {}) {
    const next = !!flag;
    const changed = next !== engineOn;
    engineOn = next;
    if (playSound) {
      if (next && (changed || startGrace <= 0)) playEngineStart();
      else if (!next && changed) playEngineStop();
    }
    if (!next && engGain && intakeGain && ctx) {
      engGain.gain.setTargetAtTime(0, ctx.currentTime, 0.09);
      intakeGain.gain.setTargetAtTime(0, ctx.currentTime, 0.07);
    }
    return engineOn;
  }

  function playRevBlip() {
    if (!ready() || !engineOn) return;
    playNoiseBurst(noiseBrown, 0.22, 260, 120, 0.12, 0.9, 'lowpass');
  }

  function playGearShift() {
    if (!ready()) return;
    // Soft clutch dip + gentle exhaust settle
    playNoiseBurst(noiseBrown, 0.11, 210, 88, 0.10, 1.0, 'lowpass');
  }

  function playSplash(intensity = 0.8) {
    if (!ready()) return;
    const k = clamp(intensity, 0.2, 1.4);
    playNoiseBurst(noisePink, 0.72, 760, 175, 0.36 * k, 0.55, 'lowpass');
    playNoiseBurst(noisePink, 0.48, 1950, 520, 0.20 * k, 0.75, 'bandpass');
  }

  /** Heavy deep-water plunge impact: low water-wall thud + wide churning splash sheet + spray hiss. */
  function playDeepWaterEntry(intensity = 1.0) {
    if (!ready()) return;
    const k = clamp(intensity, 0.28, 1.55);
    playNoiseBurst(noiseBrown, 0.38, 185, 52, 0.56 * k, 0.9, 'lowpass');
    playNoiseBurst(noisePink, 0.95, 920, 180, 0.46 * k, 0.5, 'lowpass');
    playNoiseBurst(noisePink, 0.72, 2400, 620, 0.28 * k, 0.72, 'bandpass');
    setTimeout(() => playNoiseBurst(noisePink, 0.58, 1650, 420, 0.22 * k, 0.8, 'bandpass'), 110);
  }

  function playLanding(intensity = 0.6) {
    if (!ready() || landCooldown > 0) return;
    landCooldown = 0.24;
    const k = clamp(intensity, 0.18, 1.25);
    // Damped spring-and-tire chassis thump (no arcade sine whistle)
    playNoiseBurst(noiseBrown, 0.26, 130, 42, 0.52 * k, 0.9, 'lowpass');
    playNoiseBurst(gravelBuf, 0.22, 680, 220, 0.18 * k, 0.8, 'bandpass');
  }

  /** Heavy steel-bumper & rock thump + damped gravel rattle. */
  function playCrash(intensity = 0.7) {
    if (!ready() || crashCooldown > 0) return;
    crashCooldown = 0.22;
    const k = clamp(intensity, 0.22, 1.35);
    playNoiseBurst(noiseBrown, 0.42, 155, 38, 0.64 * k, 0.85, 'lowpass');
    setTimeout(() => playNoiseBurst(noiseBrown, 0.24, 120, 44, 0.30 * k, 0.95, 'lowpass'), 95);
    playNoiseBurst(gravelBuf, 0.32, 1350, 280, 0.32 * k, 0.75, 'bandpass');
  }

  /** Crisp timber snap + hollow wooden body knock for fences, crates, posts & huts. */
  function playWoodBreak(intensity = 0.75) {
    if (!ready() || crashCooldown > 0) return;
    crashCooldown = 0.14;
    const k = clamp(intensity, 0.25, 1.3);
    playNoiseBurst(noisePink, 0.085, 1850, 460, 0.42 * k, 1.3, 'bandpass');
    playNoiseBurst(noiseBrown, 0.22, 260, 72, 0.48 * k, 1.15, 'lowpass');
    setTimeout(() => playNoiseBurst(noisePink, 0.06, 1400, 380, 0.26 * k, 1.5, 'bandpass'), 68);
  }

  /** Resonant hollow steel drum clang + rattle when smashing metal barrels. */
  function playMetalClank(intensity = 0.75) {
    if (!ready() || crashCooldown > 0) return;
    crashCooldown = 0.13;
    const k = clamp(intensity, 0.25, 1.3);
    const now = ctx.currentTime;
    const freqs = [245, 392, 618];
    for (let i = 0; i < freqs.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freqs[i] * (0.94 + Math.random() * 0.12), now);
      osc.frequency.exponentialRampToValueAtTime(freqs[i] * 0.86, now + 0.34);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime((i === 0 ? 0.20 : 0.11) * k, now + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0006, now + 0.36);
      osc.connect(g);
      g.connect(master);
      osc.start(now);
      osc.stop(now + 0.38);
    }
    playNoiseBurst(noisePink, 0.14, 1700, 520, 0.28 * k, 1.4, 'bandpass');
    playNoiseBurst(noiseBrown, 0.18, 220, 68, 0.36 * k, 1.0, 'lowpass');
  }

  /** Dry tumbling stone knock & gravel scatter when knocking down cairns or rocks. */
  function playStoneClatter(intensity = 0.75) {
    if (!ready() || crashCooldown > 0) return;
    crashCooldown = 0.14;
    const k = clamp(intensity, 0.25, 1.3);
    playNoiseBurst(noiseBrown, 0.18, 320, 82, 0.44 * k, 1.1, 'lowpass');
    playNoiseBurst(gravelBuf, 0.34, 1600, 420, 0.42 * k, 0.85, 'bandpass');
    setTimeout(() => playNoiseBurst(gravelBuf, 0.22, 1250, 340, 0.28 * k, 1.0, 'bandpass'), 85);
  }

  /** Soft leafy branch whip & rustle when brushing through shrubs or low foliage. */
  function playBrushRustle(intensity = 0.5) {
    if (!ready() || crashCooldown > 0) return;
    crashCooldown = 0.16;
    const k = clamp(intensity, 0.2, 1.0);
    playNoiseBurst(noisePink, 0.22, 2200, 680, 0.18 * k, 0.9, 'bandpass');
  }

  /** Deep solid permanent tree trunk impact + high canopy leaf shudder. */
  function playTreeCrash(intensity = 0.85) {
    if (!ready() || crashCooldown > 0) return;
    crashCooldown = 0.18;
    const k = clamp(intensity, 0.3, 1.35);
    playNoiseBurst(noiseBrown, 0.34, 165, 42, 0.68 * k, 0.95, 'lowpass');
    playNoiseBurst(noisePink, 0.11, 1050, 320, 0.34 * k, 1.2, 'bandpass');
    setTimeout(() => playNoiseBurst(noisePink, 0.42, 1950, 640, 0.22 * k, 0.85, 'bandpass'), 70);
  }

  /** Subtle mechanical/wooden rally-clock tick for final 10 seconds countdown. */
  function playCountdownTick(urgent = false) {
    if (!ready()) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(urgent ? 784 : 587.33, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0006, now);
    g.gain.linearRampToValueAtTime(urgent ? 0.055 : 0.036, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0005, now + (urgent ? 0.14 : 0.095));
    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + 0.16);
    playNoiseBurst(noisePink, 0.02, 2400, 1200, urgent ? 0.07 : 0.045, 2.0, 'bandpass');
  }

  /** Warm uplifting acoustic bell/brass arpeggio when completing a stage or unlocking Dense Forest. */
  function playLevelCompleteFanfare(unlockSpecial = false) {
    if (!ready()) return;
    const now = ctx.currentTime;
    const notes = unlockSpecial
      ? [392.0, 493.88, 587.33, 783.99, 987.77]
      : [392.0, 493.88, 587.33, 783.99];
    notes.forEach((f, idx) => {
      const t = now + idx * (unlockSpecial ? 0.11 : 0.095);
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      const ov = ctx.createOscillator();
      ov.type = 'sine';
      ov.frequency.setValueAtTime(f * 2, t);
      const flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(1600, t);
      flt.frequency.exponentialRampToValueAtTime(520, t + 1.4);
      const g = ctx.createGain();
      const og = ctx.createGain();
      og.gain.value = 0.22;
      g.gain.setValueAtTime(0.0006, t);
      g.gain.linearRampToValueAtTime(unlockSpecial ? 0.09 : 0.072, t + 0.035);
      g.gain.exponentialRampToValueAtTime(0.0005, t + (idx === notes.length - 1 ? 2.1 : 1.2));
      osc.connect(flt);
      ov.connect(og);
      og.connect(flt);
      flt.connect(g);
      g.connect(master);
      osc.start(t);
      ov.start(t);
      osc.stop(t + 2.2);
      ov.stop(t + 2.2);
    });
  }

  /** Delicate metallic underbody ping when fast tires kick small stones up on gravel/rock. */
  function playGravelPing() {
    if (!ready() || gravelPingCooldown > 0) return;
    gravelPingCooldown = 0.16 + Math.random() * 0.28;
    const now = ctx.currentTime;
    const f = 1480 + Math.random() * 1450;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f, now);
    osc.frequency.exponentialRampToValueAtTime(f * 0.82, now + 0.055);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0004, now);
    g.gain.linearRampToValueAtTime(0.014 + Math.random() * 0.012, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0004, now + 0.062);
    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  /** Subtle damped leaf-spring & rubber bushing creak on heavy bump rebound or landing. */
  function playSuspensionCreak(intensity = 0.5) {
    if (!ready() || creakCooldown > 0) return;
    creakCooldown = 0.65;
    const k = clamp(intensity, 0.2, 1.0);
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    const f0 = 135 + Math.random() * 35;
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.linearRampToValueAtTime(f0 * 1.28, now + 0.11);
    osc.frequency.linearRampToValueAtTime(f0 * 0.92, now + 0.24);
    const flt = ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.value = 340;
    flt.Q.value = 2.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0005, now);
    g.gain.linearRampToValueAtTime(0.045 * k, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0004, now + 0.26);
    osc.connect(flt);
    flt.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  /** Warm distant alpine bell chime for checkpoints (peaceful, never shrill). */
  function playCheckpointHorn() {
    if (!ready()) return;
    const now = ctx.currentTime;
    for (const f of [329.63, 440.0]) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.048, now + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0006, now + 0.95);
      osc.connect(g);
      g.connect(master);
      osc.start(now);
      osc.stop(now + 1.0);
    }
  }

  function playFlagChime() {
    if (!ready()) return;
    const now = ctx.currentTime;
    const freqs = [392.0, 523.25, 659.25];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.09);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now + idx * 0.09);
      g.gain.linearRampToValueAtTime(0.075 / (1 + idx * 0.25), now + idx * 0.09 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0006, now + idx * 0.09 + 1.55);
      osc.connect(g);
      g.connect(master);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 1.6);
    });
  }

  /** Warm dual-tone Bosch electromagnetic SUV horn through a filtered speaker cabinet. */
  function playHorn() {
    if (!ready()) return;
    const now = ctx.currentTime;
    const cabinet = ctx.createBiquadFilter();
    cabinet.type = 'bandpass';
    cabinet.frequency.value = 680;
    cabinet.Q.value = 0.85;
    const outG = ctx.createGain();
    outG.gain.setValueAtTime(0.001, now);
    outG.gain.linearRampToValueAtTime(0.22, now + 0.025);
    outG.gain.setValueAtTime(0.22, now + 0.30);
    outG.gain.exponentialRampToValueAtTime(0.0008, now + 0.42);
    cabinet.connect(outG);
    outG.connect(master);

    for (const f of [349.23, 440.0]) { // F4 + A4 warm road horn
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now);
      const overtone = ctx.createOscillator();
      overtone.type = 'sine';
      overtone.frequency.setValueAtTime(f * 2, now);
      const og = ctx.createGain();
      og.gain.value = 0.28;
      osc.connect(cabinet);
      overtone.connect(og);
      og.connect(cabinet);
      osc.start(now);
      overtone.start(now);
      osc.stop(now + 0.44);
      overtone.stop(now + 0.44);
    }
  }

  function playReverseBeep() {
    if (!ready()) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.028, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0006, now + 0.14);
    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  /** Soft, peaceful multi-note real-world forest songbird call with natural breath envelope. */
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
      g.gain.linearRampToValueAtTime(0.018, t + 0.024);
      g.gain.exponentialRampToValueAtTime(0.0004, t + 0.16);
      osc.connect(g);
      g.connect(master);
      osc.start(t);
      osc.stop(t + 0.18);
    }
  }

  /** Subtle gentle stream bubble drop. */
  function playBrookPlop() {
    if (!ready()) return;
    const now = ctx.currentTime;
    const base = 290 + Math.random() * 220;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.55, now + 0.065);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0004, now);
    g.gain.linearRampToValueAtTime(0.016, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0004, now + 0.078);
    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + 0.088);
  }

  /** Distant soft rolling thunder rumble in the rainforest valley. */
  function playThunder() {
    if (!ready()) return;
    playNoiseBurst(noiseBrown, 3.8, 125, 36, 0.22, 0.7, 'lowpass');
  }

  function update(dt, state = {}) {
    if (crashCooldown > 0) crashCooldown -= dt;
    if (landCooldown > 0) landCooldown -= dt;
    if (gravelPingCooldown > 0) gravelPingCooldown -= dt;
    if (creakCooldown > 0) creakCooldown -= dt;
    if (startGrace > 0) startGrace -= dt;
    if (!ready()) return;

    const effState = { ...state, engineOn: state.engineOn !== undefined ? state.engineOn : engineOn };
    const p = computeAudioParams(effState);
    const now = ctx.currentTime;

    if (!effState.inLobby && p.engineOn && effState.throttle && !lastThrottle && Math.abs(effState.speed || 0) < 5.5 && !effState.reversing) {
      playRevBlip();
    }
    lastThrottle = !!effState.throttle;
    lastSpeed = Math.abs(effState.speed || 0);

    if (!effState.inLobby && p.engineOn && p.gear !== lastGear && !effState.reversing && p.gear > 0 && lastGear > 0) {
      playGearShift();
    }
    lastGear = p.gear;

    const ts = clamp(state.timeScale !== undefined ? state.timeScale : 1.0, 0.2, 1.0);
    const pitchMul = 0.56 + 0.44 * ts;

    // Smoothly pitch our real 4-cylinder combustion sample (0.78 idle -> 2.35 redline)
    const rate = (p.engineOn ? (effState.inLobby ? 0.74 : 0.78 + p.rpm * 1.55) : 0.78) * pitchMul;
    engSrc.playbackRate.setTargetAtTime(rate, now, 0.055);
    engSubSrc.playbackRate.setTargetAtTime(rate * 0.5, now, 0.055);
    engFilter.frequency.setTargetAtTime((effState.inLobby ? 175 : 195 + p.rpm * 560 + (effState.throttle ? 95 : 0)) * (0.65 + 0.35 * ts), now, 0.06);
    engGain.gain.setTargetAtTime((startGrace > 0.35 ? 0.06 : p.engineGain) * (0.6 + 0.4 * ts), now, 0.12);

    intakeFilter.frequency.setTargetAtTime(520 + p.rpm * 640, now, 0.08);
    intakeGain.gain.setTargetAtTime(p.turboGain * ts, now, 0.08);

    gravelFilter.frequency.setTargetAtTime((580 + Math.min(620, lastSpeed * 24)) * pitchMul, now, 0.07);
    gravelGain.gain.setTargetAtTime(p.gravelGain * ts, now, 0.07);
    grassGain.gain.setTargetAtTime(p.grassGain * ts, now, 0.08);
    snowGain.gain.setTargetAtTime(p.snowGain * ts, now, 0.08);

    mudFilter.frequency.setTargetAtTime((185 + Math.min(340, lastSpeed * 20) + Math.sin(now * 6.5) * 35) * pitchMul, now, 0.08);
    mudGain.gain.setTargetAtTime(p.mudGain * ts, now, 0.08);

    skidFilter.frequency.setTargetAtTime((860 + p.rpm * 380) * pitchMul, now, 0.05);
    skidGain.gain.setTargetAtTime(p.skidGain * ts, now, 0.05);

    waterFilter.frequency.setTargetAtTime((380 + Math.min(650, lastSpeed * 38)) * pitchMul, now, 0.07);
    waterGain.gain.setTargetAtTime(p.waterGain * ts, now, 0.07);

    // Gentle occasional gravel stone ping against wheel-well on fast gravel/rock trails
    if (!effState.inLobby && !effState.inWater && !effState.inMud && !effState.inSnow && lastSpeed > 7.5 && (effState.onRoad || effState.surf === 'rock')) {
      const pingChance = (effState.surf === 'rock' ? 1.8 : 0.85) * dt * clamp((lastSpeed - 7.5) / 14, 0.15, 1.0);
      if (Math.random() < pingChance) playGravelPing();
    }

    // Gentle breathing wind swell through tall trees
    const breeze = 0.78 + 0.22 * Math.sin(now * 0.24);
    windFilter.frequency.setTargetAtTime(200 + p.rpm * 360 + lastSpeed * 12 + breeze * 85, now, 0.14);
    windGain.gain.setTargetAtTime(p.windGain * breeze, now, 0.14);

    riverGain.gain.setTargetAtTime(p.riverGain, now, 0.18);
    waterfallGain.gain.setTargetAtTime(p.waterfallGain, now, 0.22);
    rainGain.gain.setTargetAtTime(p.rainGain, now, 0.30);
    forestBedGain.gain.setTargetAtTime(p.insectGain * (0.85 + 0.15 * Math.sin(now * 0.45)), now, 0.40);

    // Peaceful spaced-out birdsong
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

    if (!effState.inLobby && p.engineOn && effState.reversing && lastSpeed > 0.6) {
      revBeepTimer -= dt;
      if (revBeepTimer <= 0) {
        playReverseBeep();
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
    update,
    playEngineStart,
    playEngineStop,
    playSwitchClick,
    playRevBlip,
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
    playGravelPing,
    playSuspensionCreak,
    playFlagChime,
    playCheckpointHorn,
    playHorn,
    playThunder,
  };
}
