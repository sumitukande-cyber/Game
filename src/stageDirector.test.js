import test from 'node:test';
import assert from 'node:assert/strict';
import { getLevelById } from './levels.js';
import {
  createStageDirectorState,
  onCheckpointReached,
  restoreSectorCheckpoint,
  computeClockScale,
  stepStageDirector,
  getActiveTwistSummary,
  checkLevelFailure,
} from './stageDirector.js';
import {
  createMissionState,
  stepMissionState,
  evaluateMissionStatus,
} from './garage.js';

test('twist events fire on checkpoint and mark twistRevealedThisRun', () => {
  const lv2 = getLevelById(2);
  const st = createStageDirectorState(lv2);
  assert.equal(st.modifiers.gravityScale, 1.0);
  const res = onCheckpointReached(st, lv2, 2, { x: 0, z: 0, heading: 0, carDamage: 0 }, 140);
  assert.ok(res.triggered.length >= 1, 'Lv 2 should trigger moon gravity at cp 2');
  assert.ok(st.modifiers.gravityScale < 0.7, 'gravityScale should drop below 0.7');
  assert.equal(st.twistRevealedThisRun, true);
  assert.ok(getActiveTwistSummary(st).label.length > 0);
});

test('gravity flip-flop toggles between moon and heavy gravity each checkpoint', () => {
  const lv = {
    id: 99,
    hardcore: false,
    sectorStep: 3,
    events: [
      { atCp: 1, type: 'gravityFlipFlop', banner: 'FLIP', clue: 'Test', params: { gravityFlipFlop: true } },
    ],
    anomalies: {},
  };
  const st = createStageDirectorState(lv);
  onCheckpointReached(st, lv, 1, { x: 0, z: 0 }, 100);
  const g1 = st.modifiers.gravityScale;
  assert.ok(g1 < 0.7, 'first flip-flop phase starts in moon gravity');
  onCheckpointReached(st, lv, 2, { x: 0, z: 0 }, 95);
  assert.ok(st.modifiers.gravityScale > 1.3, 'next checkpoint flips to heavy gravity');
  onCheckpointReached(st, lv, 3, { x: 0, z: 0 }, 90);
  assert.ok(st.modifiers.gravityScale < 0.7, 'subsequent checkpoint flips back to moon gravity');
});

test('crystals, speed rings, warp portals, and mirage decoys resolve accurately', () => {
  const lv = {
    id: 98,
    hardcore: false,
    sectorStep: 3,
    events: [],
    anomalies: {
      crystals: [{ x: 10, z: 0, bonusSec: 7 }],
      speedRings: [{ x: 30, z: 0, radius: 6, boost: 1.4 }],
      portals: [{ x: 50, z: 0, toX: 120, toZ: 120, toHeading: 1.5, radius: 7, boostExit: 20, label: 'JUMP' }],
      mirages: [{ x: 80, z: 0, forCp: 2 }],
    },
  };
  const st = createStageDirectorState(lv);
  st.modifiers.mirageActive = true;

  stepStageDirector(st, 0.05, { x: 10, z: 0, speedKmh: 60 }, () => 0.5);
  assert.equal(st.crystalsCollected, 1);
  assert.equal(st.pendingTimeBonus, 7);
  assert.equal(st.crystals[0].collected, true);

  const rRes = stepStageDirector(st, 0.05, { x: 30, z: 0, speedKmh: 80 }, () => 0.5);
  assert.ok(rRes.speedBoostMult >= 1.39);
  assert.ok(st.modifiers.boostBurstTimer > 0);

  stepStageDirector(st, 0.05, { x: 50, z: 0, speedKmh: 90 }, () => 0.5);
  assert.ok(st.pendingWarp !== null);
  assert.equal(st.pendingWarp.toX, 120);
  assert.equal(st.portals[0].used, true);
  assert.ok(st.portalCooldown > 0);

  stepStageDirector(st, 0.05, { x: 80, z: 0, speedKmh: 70 }, () => 0.5);
  assert.equal(st.decoyHits, 1);
  assert.equal(st.mirages[0].hit, true);
});

test('pulsed steering scramble cycles off -> warn -> active -> off safely', () => {
  const lv = { id: 97, hardcore: false, events: [], anomalies: {} };
  const st = createStageDirectorState(lv);
  st.modifiers.scrambleIntervalSec = 10;
  st.modifiers.scrambleWarnSec = 2;
  st.modifiers.scrambleActiveSec = 3;

  stepStageDirector(st, 0.1, { x: 0, z: 0, speedKmh: 60 });
  assert.equal(st.modifiers.scramblePhase, 'off');
  assert.equal(st.modifiers.steerInvert, false);

  stepStageDirector(st, 0.1, { x: 0, z: 0, speedKmh: 60 });
  st.scrambleTimer = 5.1;
  stepStageDirector(st, 0.1, { x: 0, z: 0, speedKmh: 60 });
  assert.equal(st.modifiers.scramblePhase, 'warn');
  assert.equal(st.modifiers.steerInvert, false);

  st.scrambleTimer = 7.2;
  stepStageDirector(st, 0.1, { x: 0, z: 0, speedKmh: 60 });
  assert.equal(st.modifiers.scramblePhase, 'active');
  assert.equal(st.modifiers.steerInvert, true);

  st.scrambleTimer = 10.1;
  stepStageDirector(st, 0.1, { x: 0, z: 0, speedKmh: 60 });
  assert.equal(st.modifiers.scramblePhase, 'off');
  assert.equal(st.modifiers.steerInvert, false);
});

test('storm wall catches stalled player and sky boulder damages player under drop zone', () => {
  const lv = {
    id: 96,
    hardcore: true,
    events: [],
    anomalies: {
      stormWall: { startBehindM: 10 },
      skyBoulderZones: [{ x: 0, z: 0, radius: 30 }],
    },
  };
  const st = createStageDirectorState(lv);
  st.modifiers.stormActive = true;
  st.modifiers.stormSpeedMs = 20;
  st.modifiers.boulderRateSec = 0.5;

  stepStageDirector(st, 0.1, { x: 0, z: 0, speedKmh: 0 }, () => 0.5);
  for (let i = 0; i < 12; i++) {
    stepStageDirector(st, 0.1, { x: 0, z: 0, speedKmh: 0 }, () => 0.5);
  }
  assert.equal(st.stormTouching, true);
  assert.equal(st.stormTouchedEver, true);
  assert.ok(st.pendingStormDamage > 0);

  // Spawn and drop a boulder directly on player
  st.activeBoulders.push({ x: 0, z: 0, t: 1.5, fallSec: 1.55, radius: 4, startY: 36, hit: false, settledSec: 0 });
  stepStageDirector(st, 0.1, { x: 0, z: 0, speedKmh: 0 }, () => 0.5);
  assert.equal(st.boulderHits, 1);
});

test('computeClockScale handles overdrive, airborne freeze, and speed floor', () => {
  const st = createStageDirectorState(getLevelById(1));
  assert.equal(computeClockScale(st, 50, false), 1.0);
  st.modifiers.clockRate = 1.5;
  st.modifiers.airborneClockScale = 0.4;
  assert.ok(Math.abs(computeClockScale(st, 80, true) - 0.6) < 0.01);
  st.modifiers.speedFloorKmh = 60;
  st.modifiers.slowClockRate = 2.0;
  assert.equal(computeClockScale(st, 30, false), 2.0);
});

test('sector checkpoint save & restore works on Lv 1-14 and is blocked on hardcore Lv 15-20', () => {
  const lv14 = getLevelById(14);
  const st14 = createStageDirectorState(lv14);
  assert.equal(st14.hardcore, false);
  const cpStep = lv14.sectorStep;
  const r = onCheckpointReached(st14, lv14, cpStep, { x: 42, z: -30, heading: 0.7, carDamage: 0.6 }, 120);
  assert.equal(r.savedSector, true);
  const restored = restoreSectorCheckpoint(st14);
  assert.ok(restored !== null);
  assert.equal(restored.cpIndex, cpStep);
  assert.equal(restored.x, 42);
  assert.equal(restored.z, -30);

  const lv15 = getLevelById(15);
  const st15 = createStageDirectorState(lv15);
  assert.equal(st15.hardcore, true);
  const r15 = onCheckpointReached(st15, lv15, 3, { x: 10, z: 10, heading: 0, carDamage: 0 }, 150);
  assert.equal(r15.savedSector, false);
  assert.equal(restoreSectorCheckpoint(st15), null);
});

test('garage mission evaluator supports minCrystals, maxDecoyHits, maxBoulderHits, and noStormTouch', () => {
  const lvCrystal = { id: 1, timeLimit: 150, mission: { name: 'Gem', desc: '', minCrystals: 3 } };
  const ms1 = createMissionState(lvCrystal);
  stepMissionState(ms1, { speedKmh: 60, crystalsCollected: 2, timeLeft: 100 }, 0.1);
  assert.equal(evaluateMissionStatus(lvCrystal, ms1).passed, false);
  stepMissionState(ms1, { speedKmh: 60, crystalsCollected: 3, timeLeft: 99 }, 0.1);
  assert.equal(evaluateMissionStatus(lvCrystal, ms1).passed, true);

  const lvDecoy = { id: 3, timeLimit: 180, mission: { name: 'True', desc: '', maxDecoyHits: 0 } };
  const ms2 = createMissionState(lvDecoy);
  assert.equal(evaluateMissionStatus(lvDecoy, ms2).passed, true);
  stepMissionState(ms2, { speedKmh: 60, decoyHits: 1, timeLeft: 90 }, 0.1);
  assert.equal(evaluateMissionStatus(lvDecoy, ms2).passed, false);

  const lvStorm = { id: 12, timeLimit: 96, mission: { name: 'Outrun', desc: '', noStormTouch: true, maxBoulderHits: 0 } };
  const ms3 = createMissionState(lvStorm);
  assert.equal(evaluateMissionStatus(lvStorm, ms3).passed, true);
  stepMissionState(ms3, { speedKmh: 60, stormTouched: true, timeLeft: 60 }, 0.1);
  assert.equal(evaluateMissionStatus(lvStorm, ms3).passed, false);
});

test('checkLevelFailure enforces strict Game Over conditions across all fail modes', () => {
  // 1) Timeout & wreck
  const lv1 = getLevelById(1);
  const st1 = createStageDirectorState(lv1);
  const ms1 = createMissionState(lv1);
  assert.equal(checkLevelFailure(lv1, st1, ms1, { carDamage: 0, timeLeft: 20 }).failed, false);
  assert.equal(checkLevelFailure(lv1, st1, ms1, { carDamage: 0, timeLeft: 0 }).code, 'time_up');
  assert.equal(checkLevelFailure(lv1, st1, ms1, { carDamage: 1.0, timeLeft: 20 }).code, 'wrecked');

  // 2) Hull limit exceeded (Lv 6 max 35%)
  const lv6 = getLevelById(6);
  const st6 = createStageDirectorState(lv6);
  assert.equal(checkLevelFailure(lv6, st6, createMissionState(lv6), { carDamage: 0.35, timeLeft: 30 }).failed, false);
  assert.equal(checkLevelFailure(lv6, st6, createMissionState(lv6), { carDamage: 0.37, timeLeft: 30 }).code, 'hull_limit');

  // 3) Decoy trap hit (Lv 3)
  const lv3 = getLevelById(3);
  const st3 = createStageDirectorState(lv3);
  st3.decoyHits = 1;
  assert.equal(checkLevelFailure(lv3, st3, createMissionState(lv3), { carDamage: 0, timeLeft: 30 }).code, 'decoy_trap');

  // 4) Rockfall boulder hit (Lv 6)
  st6.boulderHits = 1;
  assert.equal(checkLevelFailure(lv6, st6, createMissionState(lv6), { carDamage: 0.1, timeLeft: 30 }).code, 'boulder_hit');

  // 5) Min-speed stall (Lv 5 >= 45 km/h)
  const lv5 = getLevelById(5);
  const st5 = createStageDirectorState(lv5);
  st5.modifiers.speedFloorKmh = 45;
  st5.speedBombArmed = true;
  for (let i = 0; i < 35; i++) {
    stepStageDirector(st5, 0.1, { x: 0, z: 0, speedKmh: 12, onRoad: true });
  }
  assert.equal(checkLevelFailure(lv5, st5, createMissionState(lv5), { carDamage: 0, timeLeft: 40 }).code, 'min_speed_stall');

  // 6) Deep off-road water flood
  const stW = createStageDirectorState(lv1);
  for (let i = 0; i < 20; i++) {
    stepStageDirector(stW, 0.1, { x: 0, z: 0, speedKmh: 20, waterDepth: 1.1, onRoad: false });
  }
  assert.equal(checkLevelFailure(lv1, stW, ms1, { carDamage: 0, timeLeft: 30 }).code, 'water_flood');

  // 7) Crossing shallow/on-road river ford safely does NOT flood player
  const stFord = createStageDirectorState(lv1);
  for (let i = 0; i < 15; i++) {
    stepStageDirector(stFord, 0.1, { x: 0, z: 0, speedKmh: 45, waterDepth: 1.1, onRoad: true });
  }
  assert.equal(checkLevelFailure(lv1, stFord, ms1, { carDamage: 0, timeLeft: 30 }).failed, false);

  // 8) Recovery forbidden (Lv 8) and Hardcore flip (Lv 15)
  const lv8 = getLevelById(8);
  const ms8 = createMissionState(lv8);
  ms8.recoveries = 1;
  assert.equal(checkLevelFailure(lv8, createStageDirectorState(lv8), ms8, { carDamage: 0, timeLeft: 40 }).code, 'recovery_forbidden');

  const lv15 = getLevelById(15);
  const st15 = createStageDirectorState(lv15);
  st15.flipRestSec = 3.0;
  assert.equal(checkLevelFailure(lv15, st15, createMissionState(lv15), { carDamage: 0, timeLeft: 40, flipped: true }).code, 'recovery_forbidden');

  // 9) Storm swallow (Lv 12)
  const lv12 = getLevelById(12);
  const st12 = createStageDirectorState(lv12);
  st12.modifiers.stormActive = true;
  st12.stormOverlapSec = 1.2;
  assert.equal(checkLevelFailure(lv12, st12, createMissionState(lv12), { carDamage: 0, timeLeft: 40 }).code, 'storm_caught');
});
