/**
 * Pure procedural Web Audio API sound engine for Kashmir Rally.
 * Zero external audio files — works 100% offline inside Android Capacitor APKs & browsers.
 *
 * Includes:
 * - Multi-oscillator 4x4 engine with 5-speed automatic gear shifts, exhaust rumble & turbo whine
 * - Continuous surface-blended tire rolling (gravel crunch, meadow grass, alpine snow, water wade)
 * - Tire screech / gravel skid during drifting or hard braking
 * - Water splash bursts & speed-scaled wading rush
 * - Heavy inelastic crash impact crunch & suspension landing thud
 * - Speed/altitude wind rush, flowing river ambience & occasional Kashmir valley birdsong
 * - Rally horn (H key), reverse warning beep, and Himalayan bell discovery chime
 */

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

const GEAR_SPEEDS = [0, 7.5, 13.5, 19.5, 25.5, 34.0];

/**
 * Pure parameter calculator (exported for unit tests).
 * Maps vehicle & environment telemetry to normalized audio synthesis targets.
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
  altitude = 0,
  riverDist = 999,
} = {}) {
  const absSpeed = Math.abs(speed);
  const speedNorm = clamp(absSpeed / 30.0, 0, 1);

  // Automatic 5-speed gearbox mapping (for realistic RPM rise/drop shifts)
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
  const rpm = reversing
    ? clamp(0.24 + gearFrac * 0.65 + (throttle ? 0.14 : 0), 0.18, 1.0)
    : clamp(0.18 + gearFrac * 0.68 + (throttle ? 0.18 : -0.05), 0.16, 1.0);

  const engineGain = clamp(0.12 + rpm * 0.22 + (throttle ? 0.08 : 0), 0.08, 0.42);
  const engineFreq = 46 + rpm * 128 + (gear === 0 ? 14 : 0);
  const turboGain = throttle && !reversing ? clamp((rpm - 0.42) * 0.11, 0, 0.075) : 0;

  // Tire roll blended by physical surface
  const rollBase = inWater ? 0 : clamp((absSpeed - 0.6) / 14.0, 0, 1);
  const gravelGain = rollBase * (onRoad && !inSnow ? 0.24 : inSnow ? 0.04 : 0.14);
  const grassGain = rollBase * (!onRoad && !inSnow ? 0.22 : 0.0);
  const snowGain = rollBase * (inSnow ? 0.26 : 0.0);

  // Skid / drift screech (harder on gravel/packed road)
  const skidRaw = clamp(slip * 0.85 + (braking && absSpeed > 4.5 ? 0.48 : 0), 0, 1);
  const skidGain = inWater ? 0 : skidRaw * clamp((absSpeed - 2.0) / 8.0, 0, 1) * (onRoad ? 0.22 : 0.13);

  // Hydrodynamic water wading rush (scales with speed^1.6 * depth)
  const waterGain = inWater
    ? clamp(Math.pow(clamp(absSpeed / 14.0, 0, 1.3), 1.4) * clamp(0.4 + waterDepth * 0.45, 0.35, 1.0) * 0.45, 0, 0.48)
    : 0;

  // Wind rush scales with speed and mountain elevation
  const altWind = clamp((altitude - 12) / 30, 0, 0.16);
  const windGain = clamp(speedNorm * speedNorm * 0.28 + altWind + 0.025, 0.02, 0.36);

  // Ambient river roar when near water
  const riverGain = clamp((1 - riverDist / 65.0), 0, 1) * 0.16;

  // Valley birdsong probability factor (quieter at high altitude or high speed)
  const birdLevel = clamp((1 - altitude / 24) * (1 - speedNorm * 0.75), 0, 1);

  return {
    gear,
    rpm,
    engineFreq,
    engineGain,
    turboGain,
    gravelGain,
    grassGain,
    snowGain,
    skidGain,
    waterGain,
    windGain,
    riverGain,
    birdLevel,
  };
}

/** Create a reusable white/pink noise AudioBuffer for realistic natural textures. */
function makeNoiseBuffer(ctx, durationSec = 2.5, pink = false) {
  const len = Math.floor(ctx.sampleRate * durationSec);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  if (!pink) {
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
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
  return buf;
}

export function createAudioEngine() {
  let ctx = null;
  let master = null;
  let noiseWhite = null;
  let noisePink = null;
  let initialized = false;
  let muted = false;
  let paused = false;
  let lastGear = 1;
  let birdTimer = 1.6;
  let revBeepTimer = 0;
  let crashCooldown = 0;
  let landCooldown = 0;

  // Continuous nodes
  let engOsc1 = null, engOsc2 = null, engSub = null, turboOsc = null;
  let engFilter = null, engGain = null, turboGain = null;
  let gravelGain = null, gravelFilter = null;
  let grassGain = null, snowGain = null;
  let skidGain = null, skidFilter = null;
  let waterGain = null, waterFilter = null;
  let windGain = null, windFilter = null;
  let riverGain = null;

  function makeNoiseLoop(buf, filterType, freq, q = 1.0) {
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

  function init() {
    if (initialized) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      ctx = new AudioCtx();
    } catch (_) {
      return;
    }
    initialized = true;

    master = ctx.createGain();
    master.gain.value = muted || paused ? 0 : 0.72;

    // Gentle soft compressor so simultaneous crash + splash + engine never clips on phone speakers
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.knee.value = 12;
    comp.ratio.value = 5;
    comp.attack.value = 0.004;
    comp.release.value = 0.14;
    master.connect(comp);
    comp.connect(ctx.destination);

    noiseWhite = makeNoiseBuffer(ctx, 2.2, false);
    noisePink = makeNoiseBuffer(ctx, 3.0, true);

    // 1) Engine synth (dual detuned saw/tri + sub rumble + lowpass exhaust + turbo whistle)
    engOsc1 = ctx.createOscillator();
    engOsc1.type = 'sawtooth';
    engOsc2 = ctx.createOscillator();
    engOsc2.type = 'triangle';
    engSub = ctx.createOscillator();
    engSub.type = 'sine';
    engFilter = ctx.createBiquadFilter();
    engFilter.type = 'lowpass';
    engFilter.frequency.value = 260;
    engFilter.Q.value = 2.6;
    engGain = ctx.createGain();
    engGain.gain.value = 0;
    engOsc1.connect(engFilter);
    engOsc2.connect(engFilter);
    engSub.connect(engFilter);
    engFilter.connect(engGain);
    engGain.connect(master);
    engOsc1.start();
    engOsc2.start();
    engSub.start();

    turboOsc = ctx.createOscillator();
    turboOsc.type = 'sine';
    turboGain = ctx.createGain();
    turboGain.gain.value = 0;
    turboOsc.connect(turboGain);
    turboGain.connect(master);
    turboOsc.start();

    // 2) Continuous surface & atmosphere loops
    const grav = makeNoiseLoop(noiseWhite, 'bandpass', 1150, 0.9);
    gravelFilter = grav.filter;
    gravelGain = grav.gain;

    const gras = makeNoiseLoop(noisePink, 'bandpass', 620, 0.7);
    grassGain = gras.gain;

    const snw = makeNoiseLoop(noiseWhite, 'bandpass', 1950, 1.3);
    snowGain = snw.gain;

    const skd = makeNoiseLoop(noiseWhite, 'bandpass', 1450, 2.6);
    skidFilter = skd.filter;
    skidGain = skd.gain;

    const wtr = makeNoiseLoop(noisePink, 'bandpass', 580, 0.6);
    waterFilter = wtr.filter;
    waterGain = wtr.gain;

    const wnd = makeNoiseLoop(noisePink, 'lowpass', 340, 0.9);
    windFilter = wnd.filter;
    windGain = wnd.gain;

    const rvr = makeNoiseLoop(noisePink, 'lowpass', 460, 0.6);
    riverGain = rvr.gain;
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
      master.gain.setTargetAtTime(muted || paused ? 0 : 0.72, ctx.currentTime, 0.04);
    }
    return muted;
  }

  function setPaused(flag) {
    paused = !!flag;
    if (!ctx || !master) return;
    if (paused) {
      master.gain.setTargetAtTime(0, ctx.currentTime, 0.04);
      ctx.suspend().catch(() => {});
    } else if (!muted) {
      ctx.resume().catch(() => {});
      master.gain.setTargetAtTime(0.72, ctx.currentTime, 0.08);
    }
  }

  function playNoiseBurst(buf, duration, freqStart, freqEnd, gainPeak, q = 1.0, type = 'bandpass') {
    if (!ctx || !master || muted || paused || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(freqStart, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0008, now + duration);
    src.connect(filter);
    filter.connect(g);
    g.connect(master);
    src.start(now, Math.random() * 1.0, duration + 0.05);
  }

  function playGearShift() {
    if (!ctx || !master || muted || paused || ctx.state !== 'running') return;
    // Brief throttle-lift exhaust pop
    playNoiseBurst(noisePink, 0.08, 280, 95, 0.14, 1.2, 'lowpass');
  }

  function playSplash(intensity = 0.8) {
    if (!ctx || !master || muted || paused || ctx.state !== 'running') return;
    const k = clamp(intensity, 0.2, 1.5);
    playNoiseBurst(noisePink, 0.65, 920, 220, 0.42 * k, 0.6, 'lowpass');
    playNoiseBurst(noiseWhite, 0.42, 2400, 680, 0.26 * k, 0.85, 'bandpass');
  }

  function playLanding(intensity = 0.6) {
    if (!ctx || !master || muted || paused || ctx.state !== 'running' || landCooldown > 0) return;
    landCooldown = 0.22;
    const now = ctx.currentTime;
    const k = clamp(intensity, 0.18, 1.3);
    // Low suspension thud
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.22);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.45 * k, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + 0.26);
    // Dirt & gravel spray rattle
    playNoiseBurst(noiseWhite, 0.22, 850, 240, 0.18 * k, 1.0, 'bandpass');
  }

  function playCrash(intensity = 0.7) {
    if (!ctx || !master || muted || paused || ctx.state !== 'running' || crashCooldown > 0) return;
    crashCooldown = 0.18;
    const now = ctx.currentTime;
    const k = clamp(intensity, 0.25, 1.5);
    // Heavy inelastic steel frame crunch
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.30);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.55 * k, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + 0.34);
    // Metallic crumple + debris burst
    playNoiseBurst(noiseWhite, 0.28, 1800, 320, 0.38 * k, 0.7, 'bandpass');
    playNoiseBurst(noisePink, 0.45, 420, 90, 0.42 * k, 0.9, 'lowpass');
  }

  function playFlagChime() {
    if (!ctx || !master || muted || paused || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    // Warm Himalayan singing-bowl / bell chord (C5, E5, G5, C6)
    const freqs = [523.25, 659.25, 783.99, 1046.5];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.065);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now + idx * 0.065);
      g.gain.linearRampToValueAtTime(0.16 / (1 + idx * 0.25), now + idx * 0.065 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0008, now + idx * 0.065 + 1.35);
      osc.connect(g);
      g.connect(master);
      osc.start(now + idx * 0.065);
      osc.stop(now + idx * 0.065 + 1.4);
    });
  }

  function playHorn() {
    if (!ctx || !master || muted || paused || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    // Classic dual-tone rally jeep horn
    for (const f of [392, 493.88]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, now);
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = 1450;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.14, now + 0.025);
      g.gain.setValueAtTime(0.14, now + 0.28);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.36);
      osc.connect(filt);
      filt.connect(g);
      g.connect(master);
      osc.start(now);
      osc.stop(now + 0.38);
    }
  }

  function playReverseBeep() {
    if (!ctx || !master || muted || paused || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1120, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.055, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.16);
    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  function playBirdChirp() {
    if (!ctx || !master || muted || paused || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const base = 2400 + Math.random() * 1400;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.38, now + 0.06);
    osc.frequency.exponentialRampToValueAtTime(base * 0.92, now + 0.13);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0005, now);
    g.gain.linearRampToValueAtTime(0.022, now + 0.018);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.15);
    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  function update(dt, state) {
    if (crashCooldown > 0) crashCooldown -= dt;
    if (landCooldown > 0) landCooldown -= dt;
    if (!ctx || !initialized || muted || paused || ctx.state !== 'running') return;

    const p = computeAudioParams(state);
    const now = ctx.currentTime;

    if (p.gear !== lastGear && !state.reversing && p.gear > 0 && lastGear > 0) {
      playGearShift();
    }
    lastGear = p.gear;

    engOsc1.frequency.setTargetAtTime(p.engineFreq, now, 0.045);
    engOsc2.frequency.setTargetAtTime(p.engineFreq * 1.505, now, 0.045);
    engSub.frequency.setTargetAtTime(p.engineFreq * 0.5, now, 0.045);
    engFilter.frequency.setTargetAtTime(210 + p.rpm * 640, now, 0.05);
    engGain.gain.setTargetAtTime(p.engineGain, now, 0.05);

    turboOsc.frequency.setTargetAtTime(980 + p.rpm * 1650, now, 0.06);
    turboGain.gain.setTargetAtTime(p.turboGain, now, 0.06);

    gravelFilter.frequency.setTargetAtTime(860 + p.rpm * 950, now, 0.06);
    gravelGain.gain.setTargetAtTime(p.gravelGain, now, 0.06);
    grassGain.gain.setTargetAtTime(p.grassGain, now, 0.06);
    snowGain.gain.setTargetAtTime(p.snowGain, now, 0.06);

    skidFilter.frequency.setTargetAtTime(1180 + p.rpm * 720, now, 0.04);
    skidGain.gain.setTargetAtTime(p.skidGain, now, 0.04);

    waterFilter.frequency.setTargetAtTime(420 + Math.min(820, Math.abs(state.speed || 0) * 45), now, 0.06);
    waterGain.gain.setTargetAtTime(p.waterGain, now, 0.06);

    windFilter.frequency.setTargetAtTime(260 + p.rpm * 680 + Math.abs(state.speed || 0) * 18, now, 0.09);
    windGain.gain.setTargetAtTime(p.windGain, now, 0.09);

    riverGain.gain.setTargetAtTime(p.riverGain, now, 0.14);

    // Subtle valley birdsong in evening meadows
    birdTimer -= dt;
    if (birdTimer <= 0 && p.birdLevel > 0.25) {
      playBirdChirp();
      if (Math.random() < 0.45) setTimeout(playBirdChirp, 190);
      birdTimer = 3.2 + Math.random() * 5.8;
    }

    // Subtle reversing beep
    if (state.reversing && Math.abs(state.speed || 0) > 0.6) {
      revBeepTimer -= dt;
      if (revBeepTimer <= 0) {
        playReverseBeep();
        revBeepTimer = 0.72;
      }
    } else {
      revBeepTimer = 0.15;
    }
  }

  return {
    unlock,
    setMuted,
    isMuted: () => muted,
    setPaused,
    update,
    playSplash,
    playLanding,
    playCrash,
    playFlagChime,
    playHorn,
  };
}
