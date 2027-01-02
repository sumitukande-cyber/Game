/**
 * Pure Stage Director & Rule-Flip Twist Engine for Kashmir Rally.
 * Zero Three.js or DOM dependencies — fully unit-tested with node:test.
 *
 * Drives all 20 adventure stages:
 *  - Mid-stage rule flips & cryptic radio dispatches
 *  - Real physics modifiers (gravity, crosswind, steering scramble, ice grip, turbo overdrive)
 *  - Time Crystals (+seconds), Speed Rings, Warp Portals, Mirage Decoys
 *  - Falling Sky Boulders (telegraphed ground ring -> impact)
 *  - Chasing Storm Wall (distance tracking + hull drain)
 *  - Sector checkpoint saves (Lv 1–14) vs Hardcore restarts (Lv 15–20)
 */

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function createDefaultModifiers() {
  return {
    gravityScale: 1.0,
    airTimeScale: 1.0,
    windX: 0,
    windZ: 0,
    windStrength: 0,
    windDir: 1,
    steerInvert: false,
    gripOverride: null,
    mudDragMult: 1.0,
    speedBoostMult: 1.0,
    boostBurstTimer: 0,
    boostBurstMult: 1.0,
    clockRate: 1.0,
    airborneClockScale: 1.0,
    speedFloorKmh: 0,
    slowClockRate: 1.0,
    eclipseAmt: 0,
    fogMult: 1.0,
    lightning: false,
    lightningFlash: 0,
    beaconPulse: false,
    beaconHideSec: 3.5,
    beaconShowSec: 4.5,
    beaconHidden: false,
    mirageActive: false,
    livingBog: false,
    gravityFlipFlop: false,
    scrambleIntervalSec: 0,
    scrambleWarnSec: 2.8,
    scrambleActiveSec: 4.2,
    scramblePhase: 'off', // 'off' | 'warn' | 'active'
    boulderRateSec: 0,
    stormActive: false,
    stormSpeedMs: 14.0,
    stormDrainPerSec: 0.14,
  };
}

export function createStageDirectorState(level) {
  const anom = (level && level.anomalies) || {};
  return {
    levelId: level ? level.id : 1,
    hardcore: Boolean(level && level.hardcore),
    sectorStep: (level && level.sectorStep) || 0,
    elapsedSec: 0,
    triggeredEventIndices: new Set(),
    modifiers: createDefaultModifiers(),
    sectorSave: null, // { cpIndex, x, z, heading, timeLeft, carDamage, modifiersSnapshot, triggeredEvents }
    radio: { text: (level && level.openingClue) || '', accent: 'amber', ttl: 5.5, seq: 1 },
    banner: { text: '', accent: 'amber', ttl: 0, seq: 0 },
    twistRevealedThisRun: false,
    activeHint: '',
    // Internal timers
    scrambleTimer: 0,
    livingBogTimer: 0,
    livingBogBoost: false,
    lightningTimer: 2.6,
    beaconTimer: 0,
    boulderTimer: 1.5,
    portalCooldown: 0,
    ringCooldown: 0,
    // Interactive anomalies state
    crystals: (anom.crystals || []).map((c, idx) => ({
      id: idx,
      x: c.x,
      z: c.z,
      bonusSec: c.bonusSec || 6,
      collected: false,
    })),
    speedRings: (anom.speedRings || []).map((r, idx) => ({
      id: idx,
      x: r.x,
      z: r.z,
      radius: r.radius || 6.0,
      boost: r.boost || 1.35,
      cooldown: 0,
    })),
    portals: (anom.portals || []).map((p, idx) => ({
      id: idx,
      x: p.x,
      z: p.z,
      toX: p.toX,
      toZ: p.toZ,
      toHeading: p.toHeading || 0,
      radius: p.radius || 7.2,
      boostExit: p.boostExit || 18,
      label: p.label || 'WARP PORTAL',
      used: false,
    })),
    mirages: (anom.mirages || []).map((m, idx) => ({
      id: idx,
      x: m.x,
      z: m.z,
      forCp: m.forCp ?? -1,
      hit: false,
    })),
    skyBoulderZones: (anom.skyBoulderZones || []).map((z) => ({ ...z })),
    activeBoulders: [], // pooled slots: { x, z, y, startY, t, fallSec, radius, hit }
    stormSpec: anom.stormWall ? { ...anom.stormWall } : null,
    stormPathDist: -((anom.stormWall && anom.stormWall.startBehindM) || 48),
    stormPlayerDist: 0,
    stormTouching: false,
    stormTouchedEver: false,
    // Counters for mission & HUD
    crystalsCollected: 0,
    decoyHits: 0,
    boulderHits: 0,
    pendingWarp: null,
    pendingTimeBonus: 0,
    pendingStormDamage: 0,
    lastSfxEvents: [],
    lastVehicleX: level && level.spawn ? level.spawn.x : 0,
    lastVehicleZ: level && level.spawn ? level.spawn.z : 0,
    lastPlayerMovedInit: false,
    gravityFlipParity: 0,
    // Survival & strict Game Over state
    stallGraceLimit: (level && level.mission && level.mission.stallFailSec) || 3.0,
    stallGraceLeft: (level && level.mission && level.mission.stallFailSec) || 3.0,
    speedBombArmed: false,
    speedBombGraceWait: 0,
    waterFloodSec: 0,
    waterFloodLimit: 1.8,
    stormOverlapSec: 0,
    stormOverlapLimit: (level && level.mission && level.mission.noStormTouch) ? 1.0 : 2.0,
    flipRestSec: 0,
    recoveries: 0,
  };
}

function pushRadio(st, text, accent = 'amber', ttl = 5.2) {
  if (!text) return;
  st.radio = { text, accent, ttl, seq: st.radio.seq + 1 };
}

function pushBanner(st, text, accent = 'amber', ttl = 2.6) {
  if (!text) return;
  st.banner = { text, accent, ttl, seq: st.banner.seq + 1 };
}

export function applyTwistEvent(st, ev) {
  const m = st.modifiers;
  const p = ev.params || {};

  if (p.gravityScale !== undefined) m.gravityScale = clamp(p.gravityScale, 0.38, 2.0);
  if (p.airTimeScale !== undefined) m.airTimeScale = clamp(p.airTimeScale, 0.5, 1.5);
  if (p.speedBoostMult !== undefined) m.speedBoostMult = clamp(p.speedBoostMult, 0.8, 1.75);
  if (p.clockRate !== undefined) m.clockRate = clamp(p.clockRate, 0.4, 2.2);
  if (p.airborneClockScale !== undefined) m.airborneClockScale = clamp(p.airborneClockScale, 0.15, 1.0);
  if (p.speedFloorKmh !== undefined) {
    const prevFloor = m.speedFloorKmh;
    m.speedFloorKmh = Math.max(0, p.speedFloorKmh);
    if (m.speedFloorKmh <= 0) {
      st.speedBombArmed = false;
      st.speedBombGraceWait = 0;
    } else if (m.speedFloorKmh > prevFloor) {
      const nextLimit = p.stallFailSec || st.stallGraceLimit || 3.0;
      st.stallGraceLimit = nextLimit;
      st.stallGraceLeft = nextLimit;
      st.speedBombArmed = false;
      st.speedBombGraceWait = 2.5;
    }
  }
  if (p.stallFailSec !== undefined) {
    st.stallGraceLimit = Math.max(1.0, p.stallFailSec);
    st.stallGraceLeft = Math.min(st.stallGraceLeft, st.stallGraceLimit);
  }
  if (p.slowClockRate !== undefined) m.slowClockRate = clamp(p.slowClockRate, 1.0, 3.0);
  if (p.eclipseAmt !== undefined) m.eclipseAmt = clamp(p.eclipseAmt, 0, 1);
  if (p.fogMult !== undefined) m.fogMult = clamp(p.fogMult, 0.5, 2.2);
  if (p.lightning !== undefined) m.lightning = Boolean(p.lightning);
  if (p.beaconPulse !== undefined) {
    m.beaconPulse = Boolean(p.beaconPulse);
    st.beaconTimer = 0;
    m.beaconHidden = false;
  }
  if (p.beaconHideSec !== undefined) m.beaconHideSec = p.beaconHideSec;
  if (p.beaconShowSec !== undefined) m.beaconShowSec = p.beaconShowSec;
  if (p.mirageActive !== undefined) m.mirageActive = Boolean(p.mirageActive);
  if (p.livingBog !== undefined) {
    m.livingBog = Boolean(p.livingBog);
    st.livingBogTimer = 0;
  }
  if (p.gravityFlipFlop !== undefined) {
    m.gravityFlipFlop = Boolean(p.gravityFlipFlop);
    if (m.gravityFlipFlop) {
      st.gravityFlipParity = 0;
      m.gravityScale = 0.48;
    }
  }
  if (p.gripOverride !== undefined) m.gripOverride = p.gripOverride;
  if (p.windStrength !== undefined) m.windStrength = p.windStrength;
  if (p.windFlip) m.windDir = -m.windDir;
  if (p.scrambleIntervalSec !== undefined) {
    m.scrambleIntervalSec = p.scrambleIntervalSec;
    if (p.scrambleIntervalSec <= 0) {
      m.scramblePhase = 'off';
      m.steerInvert = false;
      st.scrambleTimer = 0;
    } else {
      st.scrambleTimer = 0.5;
    }
  }
  if (p.scrambleWarnSec !== undefined) m.scrambleWarnSec = p.scrambleWarnSec;
  if (p.scrambleActiveSec !== undefined) m.scrambleActiveSec = p.scrambleActiveSec;
  if (p.scrambleActive === false) {
    m.scramblePhase = 'off';
    m.steerInvert = false;
    m.scrambleIntervalSec = 0;
  }
  if (p.boulderRateSec !== undefined) {
    m.boulderRateSec = p.boulderRateSec;
    if (p.boulderRateSec <= 0) st.activeBoulders.length = 0;
  }
  if (p.stormActive !== undefined) {
    m.stormActive = Boolean(p.stormActive);
    if (m.stormActive && st.stormPathDist >= st.stormPlayerDist - 12) {
      st.stormPathDist = st.stormPlayerDist - 42;
    }
  }
  if (p.stormSpeedMs !== undefined) m.stormSpeedMs = p.stormSpeedMs;
  if (p.stormDrainPerSec !== undefined) m.stormDrainPerSec = p.stormDrainPerSec;

  if (ev.type === 'scrambleOff') {
    m.scrambleIntervalSec = 0;
    m.scramblePhase = 'off';
    m.steerInvert = false;
  }

  st.twistRevealedThisRun = true;
  st.activeHint = ev.banner || '';
  pushBanner(st, ev.banner, ev.accent || 'amber', 2.8);
  pushRadio(st, ev.clue, ev.accent || 'amber', 5.6);
  st.lastSfxEvents.push(ev.type === 'eclipse' || ev.type === 'blackout' ? 'anomalyDrop' : 'anomalyFlip');
}

export function saveSectorCheckpoint(st, cpIndex, vehicleSnap, levelTimeLeft) {
  if (!st || st.hardcore) return false;
  const step = st.sectorStep || 3;
  if (cpIndex <= 0) return false;
  // Save every sectorStep checkpoints, or always at the midpoint of long stages
  if (cpIndex % step !== 0) return false;
  st.sectorSave = {
    cpIndex,
    x: vehicleSnap.x,
    z: vehicleSnap.z,
    heading: vehicleSnap.heading || 0,
    timeLeft: Math.max(levelTimeLeft, 45),
    carDamage: Math.min(vehicleSnap.carDamage || 0, 0.25),
    modifiersSnapshot: { ...st.modifiers },
    triggeredEvents: Array.from(st.triggeredEventIndices),
  };
  st.lastSfxEvents.push('sectorSave');
  pushBanner(st, `SECTOR ${Math.floor(cpIndex / step)} SAVED`, 'emerald', 1.8);
  return true;
}

export function restoreSectorCheckpoint(st) {
  if (!st || st.hardcore || !st.sectorSave) return null;
  const s = st.sectorSave;
  st.modifiers = { ...s.modifiersSnapshot };
  st.triggeredEventIndices = new Set(s.triggeredEvents);
  st.modifiers.steerInvert = false;
  st.modifiers.scramblePhase = 'off';
  st.scrambleTimer = 0;
  st.activeBoulders.length = 0;
  st.stormPathDist = st.stormPlayerDist - 46;
  st.stormTouching = false;
  st.pendingWarp = null;
  st.pendingStormDamage = 0;
  st.waterFloodSec = 0;
  st.stormOverlapSec = 0;
  st.flipRestSec = 0;
  st.stallGraceLeft = st.stallGraceLimit || 3.0;
  st.speedBombArmed = false;
  st.speedBombGraceWait = st.modifiers.speedFloorKmh > 0 ? 2.5 : 0;
  pushRadio(st, 'Sector checkpoint restored! Car repaired — push forward.', 'emerald', 4.0);
  return {
    cpIndex: s.cpIndex,
    x: s.x,
    z: s.z,
    heading: s.heading,
    timeLeft: Math.max(s.timeLeft, 48),
  };
}

export function onCheckpointReached(st, level, cpIndex, vehicleSnap, levelTimeLeft) {
  if (!st || !level) return { triggered: [], savedSector: false };
  const triggered = [];
  const evs = level.events || [];
  for (let i = 0; i < evs.length; i++) {
    if (st.triggeredEventIndices.has(i)) continue;
    if (evs[i].atCp === cpIndex) {
      st.triggeredEventIndices.add(i);
      applyTwistEvent(st, evs[i]);
      triggered.push(evs[i]);
    }
  }
  // Toggle Gravity Flip-Flop on every checkpoint once armed
  if (st.modifiers.gravityFlipFlop && triggered.every((e) => e.type !== 'gravityFlipFlop')) {
    st.gravityFlipParity = (st.gravityFlipParity + 1) % 2;
    const isHeavy = st.gravityFlipParity === 1;
    st.modifiers.gravityScale = isHeavy ? 1.68 : 0.46;
    pushBanner(st, isHeavy ? 'HEAVY GRAVITY · 1.68×' : 'LOW GRAVITY · 0.46×', isHeavy ? 'red' : 'cyan', 1.8);
    st.lastSfxEvents.push('anomalyFlip');
  }
  const savedSector = saveSectorCheckpoint(st, cpIndex, vehicleSnap, levelTimeLeft);
  return { triggered, savedSector };
}

export function computeClockScale(st, speedKmh, airborne) {
  const m = st.modifiers;
  let rate = m.clockRate;
  if (airborne && m.airborneClockScale < 1.0) {
    rate *= m.airborneClockScale;
  }
  if (m.speedFloorKmh > 0 && speedKmh < m.speedFloorKmh) {
    rate = Math.max(rate, m.slowClockRate);
  }
  return clamp(rate, 0.2, 2.8);
}

/**
 * Advances active anomalies, timed twist cycles, pickups, warps, mirages, sky boulders & storm wall.
 * Returns { clockScale, windX, windZ, gravityScale, steerInvert, gripOverride, mudDragMult, speedBoostMult, sfxEvents }.
 */
export function stepStageDirector(st, dt, snap, randFn = Math.random) {
  st.lastSfxEvents.length = 0;
  st.pendingTimeBonus = 0;
  st.pendingStormDamage = 0;
  st.pendingWarp = null;

  if (!st || !snap) return st.modifiers;
  const safeDt = clamp(dt || 0.016, 0, 0.1);
  st.elapsedSec += safeDt;

  const m = st.modifiers;
  if (st.radio.ttl > 0) st.radio.ttl = Math.max(0, st.radio.ttl - safeDt);
  if (st.banner.ttl > 0) st.banner.ttl = Math.max(0, st.banner.ttl - safeDt);
  if (st.portalCooldown > 0) st.portalCooldown = Math.max(0, st.portalCooldown - safeDt);
  if (st.ringCooldown > 0) st.ringCooldown = Math.max(0, st.ringCooldown - safeDt);

  // Decay temporary speed-ring boost burst
  if (m.boostBurstTimer > 0) {
    m.boostBurstTimer = Math.max(0, m.boostBurstTimer - safeDt);
    if (m.boostBurstTimer <= 0) m.boostBurstMult = 1.0;
  }

  // Track horizontal progress for chasing Storm Wall
  const x = snap.x || 0;
  const z = snap.z || 0;
  if (!st.lastPlayerMovedInit) {
    st.lastVehicleX = x;
    st.lastVehicleZ = z;
    st.lastPlayerMovedInit = true;
  } else {
    const moved = Math.hypot(x - st.lastVehicleX, z - st.lastVehicleZ);
    if (moved < 35) st.stormPlayerDist += moved;
    st.lastVehicleX = x;
    st.lastVehicleZ = z;
  }

  // 1) Pulsed Signal Scramble (safe telegraphing: off -> warn -> active -> off)
  if (m.scrambleIntervalSec > 0) {
    st.scrambleTimer += safeDt;
    const cycle = m.scrambleIntervalSec;
    const t = st.scrambleTimer % cycle;
    const activeStart = Math.max(1, cycle - m.scrambleActiveSec);
    const warnStart = Math.max(0.5, activeStart - m.scrambleWarnSec);
    if (t >= activeStart) {
      if (m.scramblePhase !== 'active') {
        m.scramblePhase = 'active';
        m.steerInvert = true;
        pushBanner(st, 'STEERING INVERTED!', 'violet', 1.6);
        st.lastSfxEvents.push('scrambleHit');
      }
    } else if (t >= warnStart) {
      if (m.scramblePhase !== 'warn') {
        m.scramblePhase = 'warn';
        m.steerInvert = false;
        st.lastSfxEvents.push('scrambleWarn');
      }
    } else {
      if (m.scramblePhase !== 'off') {
        m.scramblePhase = 'off';
        m.steerInvert = false;
      }
    }
  } else {
    m.scramblePhase = 'off';
    m.steerInvert = false;
  }

  // 2) Living Bog alternating mud traction vs slingshot boost
  if (m.livingBog) {
    st.livingBogTimer += safeDt;
    const bogCycle = st.livingBogTimer % 7.0;
    const wantBoost = bogCycle >= 4.2;
    if (wantBoost !== st.livingBogBoost) {
      st.livingBogBoost = wantBoost;
      if (wantBoost) {
        m.mudDragMult = 0.62;
        m.gripOverride = null;
        m.boostBurstMult = Math.max(m.boostBurstMult, 1.32);
        m.boostBurstTimer = 2.6;
        st.lastSfxEvents.push('speedRing');
      } else {
        m.mudDragMult = 1.48;
        m.gripOverride = 0.68;
      }
    }
  } else {
    m.mudDragMult = 1.0;
  }

  // 3) Phantom Crosswind Gale oscillation
  if (m.windStrength > 0.05) {
    const gust = 0.68 + 0.32 * Math.sin(st.elapsedSec * 1.4);
    m.windX = m.windDir * m.windStrength * gust;
    m.windZ = Math.sin(st.elapsedSec * 0.7) * m.windStrength * 0.25;
  } else {
    m.windX = 0;
    m.windZ = 0;
  }

  // 4) Lightning Flashes during Blackout
  if (m.lightning) {
    if (m.lightningFlash > 0) {
      m.lightningFlash = Math.max(0, m.lightningFlash - safeDt * 1.5);
    }
    st.lightningTimer -= safeDt;
    if (st.lightningTimer <= 0) {
      m.lightningFlash = 1.0;
      st.lightningTimer = 2.4 + randFn() * 2.8;
      st.lastSfxEvents.push('thunder');
    }
  } else {
    m.lightningFlash = 0;
  }

  // 5) Blinking Beacons (Twin Echoes)
  if (m.beaconPulse) {
    st.beaconTimer += safeDt;
    const span = Math.max(1, m.beaconShowSec + m.beaconHideSec);
    m.beaconHidden = (st.beaconTimer % span) >= m.beaconShowSec;
  } else {
    m.beaconHidden = false;
  }

  // 6) Time Crystals (+seconds)
  for (let i = 0; i < st.crystals.length; i++) {
    const c = st.crystals[i];
    if (c.collected) continue;
    if (Math.hypot(x - c.x, z - c.z) <= 5.6) {
      c.collected = true;
      st.crystalsCollected++;
      st.pendingTimeBonus += c.bonusSec;
      pushBanner(st, `+${c.bonusSec}s CRYSTAL!`, 'emerald', 1.4);
      st.lastSfxEvents.push('crystal');
    }
  }

  // 7) Speed Rings (turbo burst)
  for (let i = 0; i < st.speedRings.length; i++) {
    const r = st.speedRings[i];
    if (r.cooldown > 0) {
      r.cooldown = Math.max(0, r.cooldown - safeDt);
      continue;
    }
    if (Math.hypot(x - r.x, z - r.z) <= r.radius) {
      r.cooldown = 3.5;
      m.boostBurstMult = Math.max(m.boostBurstMult, r.boost);
      m.boostBurstTimer = 3.2;
      st.lastSfxEvents.push('speedRing');
      pushBanner(st, 'SPEED BOOST!', 'cyan', 1.2);
    }
  }

  // 8) Warp Portals (instant flash jump across map)
  if (st.portalCooldown <= 0) {
    for (let i = 0; i < st.portals.length; i++) {
      const p = st.portals[i];
      if (p.used) continue;
      if (Math.hypot(x - p.x, z - p.z) <= p.radius) {
        p.used = true;
        st.portalCooldown = 4.0;
        st.pendingWarp = {
          toX: p.toX,
          toZ: p.toZ,
          toHeading: p.toHeading,
          boostExit: p.boostExit,
          label: p.label,
        };
        st.lastVehicleX = p.toX;
        st.lastVehicleZ = p.toZ;
        st.lastSfxEvents.push('warp');
        pushBanner(st, p.label, 'emerald', 2.0);
        break;
      }
    }
  }

  // 9) Mirage Decoy Pillars (trap! instant fail on decoy-strict stages)
  if (m.mirageActive) {
    for (let i = 0; i < st.mirages.length; i++) {
      const mg = st.mirages[i];
      if (mg.hit) continue;
      if (Math.hypot(x - mg.x, z - mg.z) <= 6.2) {
        mg.hit = true;
        st.decoyHits++;
        st.lastSfxEvents.push('mirage');
        pushRadio(st, 'DECOY TRAP HIT! Follow the top Yellow Compass only.', 'violet', 3.4);
      }
    }
  }

  // 10) Falling Sky Boulders (telegraphed ring -> impact -> despawn)
  if (m.boulderRateSec > 0 && st.skyBoulderZones.length > 0) {
    st.boulderTimer -= safeDt;
    if (st.boulderTimer <= 0 && st.activeBoulders.length < 4) {
      st.boulderTimer = m.boulderRateSec;
      // Pick zone nearest player for drama, or spawn near player trajectory
      let chosen = st.skyBoulderZones[0];
      let bestD = Infinity;
      for (let i = 0; i < st.skyBoulderZones.length; i++) {
        const d = Math.hypot(x - st.skyBoulderZones[i].x, z - st.skyBoulderZones[i].z);
        if (d < bestD) { bestD = d; chosen = st.skyBoulderZones[i]; }
      }
      if (bestD < 135) {
        const ang = randFn() * Math.PI * 2;
        const rad = 6 + randFn() * 14;
        st.activeBoulders.push({
          x: x + Math.cos(ang) * rad,
          z: z + Math.sin(ang) * rad,
          t: 0,
          fallSec: 1.55,
          radius: 3.6,
          startY: 36,
          hit: false,
          settledSec: 0,
        });
      }
    }
  }
  for (let i = st.activeBoulders.length - 1; i >= 0; i--) {
    const b = st.activeBoulders[i];
    if (b.t < b.fallSec) {
      b.t = Math.min(b.fallSec, b.t + safeDt);
      if (b.t >= b.fallSec && !b.hit) {
        b.hit = true;
        if (Math.hypot(x - b.x, z - b.z) <= b.radius + 1.8) {
          st.boulderHits++;
          st.pendingStormDamage += 0.16;
          st.lastSfxEvents.push('boulderHit');
          pushBanner(st, 'ROCKFALL HIT!', 'red', 1.4);
        }
      }
    } else {
      b.settledSec += safeDt;
      if (b.settledSec > 2.2) st.activeBoulders.splice(i, 1);
    }
  }

  // 11) Chasing Storm Wall
  if (m.stormActive) {
    st.stormPathDist += m.stormSpeedMs * safeDt;
    const gap = st.stormPlayerDist - st.stormPathDist;
    st.stormTouching = gap <= 4.0;
    if (st.stormTouching) {
      st.stormTouchedEver = true;
      st.pendingStormDamage += m.stormDrainPerSec * safeDt;
      st.stormOverlapSec += safeDt;
    } else {
      st.stormOverlapSec = Math.max(0, st.stormOverlapSec - safeDt * 1.5);
    }
  } else {
    st.stormTouching = false;
    st.stormOverlapSec = Math.max(0, st.stormOverlapSec - safeDt * 1.5);
  }

  const speedKmh = Math.abs(snap.speedKmh || 0);

  // 12) Speed-Floor Bomb Timer
  if (m.speedFloorKmh > 0) {
    if (!st.speedBombArmed) {
      if (st.speedBombGraceWait > 0) {
        st.speedBombGraceWait = Math.max(0, st.speedBombGraceWait - safeDt);
      }
      if (st.speedBombGraceWait <= 0 && (speedKmh >= m.speedFloorKmh || st.elapsedSec >= 4.0)) {
        st.speedBombArmed = true;
      }
    }
    if (st.speedBombArmed) {
      if (speedKmh < m.speedFloorKmh) {
        st.stallGraceLeft = Math.max(0, st.stallGraceLeft - safeDt);
      } else {
        st.stallGraceLeft = Math.min(st.stallGraceLimit, st.stallGraceLeft + safeDt * 1.25);
      }
    }
  } else {
    st.speedBombArmed = false;
    st.stallGraceLeft = st.stallGraceLimit;
  }

  // 13) Deep Water Engine Flood & Sustained Flip Tracker
  const depth = Math.max(0, Number(snap.waterDepth) || 0);
  const inDeepFlood = (depth >= 0.92 && !snap.onRoad) || (depth >= 1.12 && speedKmh < 8);
  if (inDeepFlood) {
    st.waterFloodSec = Math.min(st.waterFloodLimit + 1, st.waterFloodSec + safeDt);
  } else {
    st.waterFloodSec = Math.max(0, st.waterFloodSec - safeDt * 2.5);
  }

  if (snap.flipped && speedKmh < 6) {
    st.flipRestSec += safeDt;
  } else {
    st.flipRestSec = Math.max(0, st.flipRestSec - safeDt * 3.0);
  }
  if (snap.recoveries !== undefined) {
    st.recoveries = Math.max(st.recoveries || 0, Number(snap.recoveries) || 0);
  }

  const effBoostMult = Math.max(m.speedBoostMult, m.boostBurstMult);
  return {
    gravityScale: m.gravityScale,
    windX: m.windX,
    windZ: m.windZ,
    steerInvert: m.steerInvert,
    gripOverride: m.gripOverride,
    mudDragMult: m.mudDragMult,
    speedBoostMult: effBoostMult,
    clockScale: computeClockScale(st, speedKmh, Boolean(snap.airborne)),
    stormGapM: m.stormActive ? Math.round(st.stormPlayerDist - st.stormPathDist) : null,
    sfxEvents: st.lastSfxEvents,
  };
}

export function checkLevelFailure(level, st, missionState, snap = {}) {
  const m = (level && level.mission) || {};
  const strict = Boolean(m.strictFail);
  const dmg = Math.max(0, Number(snap.carDamage) || 0);
  const dmgPct = Math.round(dmg * 100);
  const timeLeft = snap.timeLeft !== undefined ? Number(snap.timeLeft) : 1;

  if (dmg >= 0.999) {
    return {
      failed: true,
      code: 'wrecked',
      title: 'VEHICLE WRECKED',
      detail: 'Chassis destroyed (100% hull damage).',
    };
  }
  if (timeLeft <= 0) {
    return {
      failed: true,
      code: 'time_up',
      title: 'OUT OF TIME',
      detail: 'Stage clock reached 0:00 before crossing the finish line.',
    };
  }
  if (strict && m.maxDamagePct !== undefined && dmgPct > m.maxDamagePct) {
    return {
      failed: true,
      code: 'hull_limit',
      title: 'HULL LIMIT EXCEEDED',
      detail: `Hull damage reached ${dmgPct}% (max allowed ${m.maxDamagePct}%).`,
    };
  }
  if (strict && m.maxDecoyHits !== undefined && ((st && st.decoyHits) || 0) > m.maxDecoyHits) {
    return {
      failed: true,
      code: 'decoy_trap',
      title: 'DECOY TRAP TRIGGERED',
      detail: 'You hit a fake purple pillar instead of following the compass.',
    };
  }
  if (strict && m.maxBoulderHits !== undefined && ((st && st.boulderHits) || 0) > m.maxBoulderHits) {
    return {
      failed: true,
      code: 'boulder_hit',
      title: 'CRUSHED BY ROCKFALL',
      detail: 'Struck directly by a falling mountain boulder.',
    };
  }
  if (st && st.modifiers && st.modifiers.stormActive) {
    const stormLimit = st.stormOverlapLimit || 2.0;
    const hitLimit = strict && m.noStormTouch ? Math.min(stormLimit, 0.8) : stormLimit;
    if (st.stormOverlapSec >= hitLimit) {
      return {
        failed: true,
        code: 'storm_caught',
        title: 'CAUGHT BY THE STORM',
        detail: 'The chasing crimson storm wall overtook your vehicle.',
      };
    }
  }
  if (st && st.speedBombArmed && st.modifiers && st.modifiers.speedFloorKmh > 0 && st.stallGraceLeft <= 0) {
    return {
      failed: true,
      code: 'min_speed_stall',
      title: `STALLED BELOW ${st.modifiers.speedFloorKmh} KM/H`,
      detail: `Speed stayed under ${st.modifiers.speedFloorKmh} km/h for too long.`,
    };
  }
  if (st && st.waterFloodSec >= (st.waterFloodLimit || 1.8)) {
    return {
      failed: true,
      code: 'water_flood',
      title: 'ENGINE FLOODED',
      detail: 'Vehicle submerged in deep off-road water and stalled.',
    };
  }
  const recs = Math.max((missionState && missionState.recoveries) || 0, (st && st.recoveries) || 0);
  if (strict && m.maxRecoveries === 0 && (recs > 0 || (level && level.hardcore && st && st.flipRestSec >= 2.6))) {
    return {
      failed: true,
      code: 'recovery_forbidden',
      title: level && level.hardcore ? 'HARDCORE ROLLOVER' : 'RECOVERY FORBIDDEN',
      detail: level && level.hardcore
        ? 'Vehicle overturned in Hardcore Protocol.'
        : 'Road recovery (R) is disabled on this stage.',
    };
  }
  if (strict && m.maxMudStalls !== undefined && ((missionState && missionState.mudStalls) || 0) > m.maxMudStalls) {
    return {
      failed: true,
      code: 'mud_stalls',
      title: 'STUCK IN DEEP MUD',
      detail: 'Vehicle bogged down and lost all momentum.',
    };
  }
  return { failed: false, code: '', title: '', detail: '' };
}

export function getActiveTwistSummary(st) {
  if (!st) return { label: '', accent: 'amber', warn: '' };
  const m = st.modifiers;
  const tags = [];
  let accent = 'amber';
  let warn = '';

  if (st.waterFloodSec > 0.35) {
    warn = `FLOODING! ${Math.max(0, (st.waterFloodLimit || 1.8) - st.waterFloodSec).toFixed(1)}s`;
  } else if (st.speedBombArmed && m.speedFloorKmh > 0 && st.stallGraceLeft < (st.stallGraceLimit || 3.0) * 0.92) {
    warn = `SPEED < ${m.speedFloorKmh}! ${st.stallGraceLeft.toFixed(1)}s`;
  } else if (m.stormActive && st.stormTouching) {
    warn = `STORM CATCHING! ${Math.max(0, (st.stormOverlapLimit || 2.0) - st.stormOverlapSec).toFixed(1)}s`;
  }

  if (m.gravityFlipFlop) { tags.push(m.gravityScale > 1.2 ? 'HEAVY GRAV' : 'MOON GRAV'); accent = m.gravityScale > 1.2 ? 'red' : 'cyan'; }
  else if (m.gravityScale < 0.8) { tags.push(`GRAV ${m.gravityScale.toFixed(2)}×`); accent = 'cyan'; }
  if (m.stormActive) { tags.push(`STORM ${Math.max(0, Math.round(st.stormPlayerDist - st.stormPathDist))}m`); accent = 'red'; }
  if (m.scramblePhase === 'warn') { tags.push('STEER ALERT'); accent = 'violet'; }
  else if (m.scramblePhase === 'active') { tags.push('STEER INVERT'); accent = 'violet'; }
  if (m.speedFloorKmh > 0) { tags.push(`MIN ${m.speedFloorKmh} KM/H`); accent = 'amber'; }
  if (m.clockRate > 1.15) { tags.push(`CLOCK ${m.clockRate.toFixed(1)}×`); accent = 'red'; }
  if (m.airborneClockScale < 0.8) { tags.push('AIR FREEZE'); accent = 'cyan'; }
  if (m.gripOverride !== null) { tags.push('ICE GRIP'); accent = 'cyan'; }
  if (m.eclipseAmt > 0.35) { tags.push(m.lightning ? 'BLACKOUT' : 'ECLIPSE'); accent = 'red'; }
  if (m.windStrength > 0.5) { tags.push('CROSSWIND'); accent = 'cyan'; }
  if (m.livingBog) { tags.push(st.livingBogBoost ? 'BOG BOOST' : 'DEEP MUD'); accent = 'emerald'; }
  if (m.mirageActive) { tags.push('DECOY TRAPS'); accent = 'violet'; }
  if (m.beaconPulse && m.beaconHidden) { tags.push('NO BEACON'); accent = 'violet'; }
  if (m.boostBurstTimer > 0) { tags.push('TURBO'); accent = 'cyan'; }
  if (warn) accent = 'red';
  return {
    label: warn || tags.slice(0, 3).join(' · '),
    accent,
    warn,
  };
}
