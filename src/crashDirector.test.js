import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CRASH_MODES,
  HEAVY_CUT_COOLDOWN,
  HEAVY_CUT_DURATION,
  HEAVY_IMPACT_THRESHOLD,
  WRECK_IMPACT_DURATION,
  WRECK_REVEAL_TIME,
  createCrashDirectorState,
  getCrashUiFlags,
  resetCrashDirector,
  resolveCrashSimDt,
  skipWreckToReveal,
  stepCrashDirector,
  computeCrashCameraPose,
} from './crashDirector.js';

test('Non-fatal crashes keep uninterrupted 1.0x gameplay without triggering cinematic film', () => {
  const st = createCrashDirectorState();
  const vs = { x: 10, y: 2, z: -20, a: 0, damageSide: 1 };

  // Moderate hit stays in normal racing mode
  stepCrashDirector(st, 0.016, {
    inPlay: true,
    carDamage: 0.25,
    collisionImpact: HEAVY_IMPACT_THRESHOLD - 1.0,
    vehicleState: vs,
    speedKmh: 38,
  });
  assert.equal(st.mode, CRASH_MODES.NONE);
  assert.equal(st.timeScale, 1.0);

  // Even a severe non-fatal hit stays in normal gameplay (film only plays on game over!)
  stepCrashDirector(st, 0.016, {
    inPlay: true,
    carDamage: 0.85,
    collisionImpact: HEAVY_IMPACT_THRESHOLD + 8.0,
    collisionX: 12,
    collisionZ: -22,
    collisionZone: 'front_right',
    vehicleState: vs,
    speedKmh: 92,
  });
  assert.equal(st.mode, CRASH_MODES.NONE);
  assert.equal(st.timeScale, 1.0);
  const ui = getCrashUiFlags(st);
  assert.equal(ui.isHeavyCut, false);
  assert.equal(ui.isWreckCinematic, false);
  assert.equal(ui.showLetterbox, false);
  assert.equal(ui.showWreckActions, false);
});

test('Fatal wreck steps through >=5s slow-mo impact -> orbit -> reveal and keeps letterbox before buttons', () => {
  const st = createCrashDirectorState();
  const vs = { x: 0, y: 4, z: 0, a: 0.4, damageSide: -1 };
  assert.ok(WRECK_REVEAL_TIME >= 5.0, 'wreck slow-mo must be at least 5.0s before button reveal');

  // Wrecked!
  stepCrashDirector(st, 0.016, {
    inPlay: true,
    carDamage: 1.0,
    collisionImpact: 14,
    collisionX: -2,
    collisionZ: -2,
    collisionZone: 'rear_left',
    vehicleState: vs,
    speedKmh: 84,
  });
  assert.equal(st.mode, CRASH_MODES.WRECK_IMPACT);
  assert.equal(st.timeScale, 0.20);
  assert.equal(st.peakSpeedKmh, 84);
  assert.equal(st.impactZone, 'rear_left');

  let ui = getCrashUiFlags(st);
  assert.equal(ui.showLetterbox, true);
  assert.equal(ui.hideRaceHud, true);
  assert.equal(ui.showWreckActions, false);

  // Step into orbit beat (around 2.0s)
  for (let i = 0; i < 40; i++) {
    stepCrashDirector(st, 0.05, { inPlay: true, carDamage: 1.0, vehicleState: vs });
  }
  assert.equal(st.mode, CRASH_MODES.WRECK_ORBIT);
  assert.ok(st.totalWreckElapsed >= WRECK_IMPACT_DURATION);
  ui = getCrashUiFlags(st);
  assert.equal(ui.showLetterbox, true);
  assert.equal(ui.showWreckActions, false);
  assert.equal(ui.allowEarlyReveal, true);

  // Step past WRECK_REVEAL_TIME (>= 5.0s) -> reveals Restart & Stages bar
  for (let i = 0; i < 80; i++) {
    stepCrashDirector(st, 0.05, { inPlay: true, carDamage: 1.0, vehicleState: vs });
  }
  assert.equal(st.mode, CRASH_MODES.WRECK_REVEAL);
  assert.ok(st.totalWreckElapsed >= WRECK_REVEAL_TIME);
  assert.equal(getCrashUiFlags(st).showWreckActions, true);
});

test('skipWreckToReveal reveals buttons early during orbit without resetting orbit pose', () => {
  const st = createCrashDirectorState();
  const vs = { x: 5, y: 1, z: -5, a: 0, damageSide: 1 };
  stepCrashDirector(st, 0.016, { inPlay: true, carDamage: 1.0, vehicleState: vs });
  for (let i = 0; i < 42; i++) {
    stepCrashDirector(st, 0.05, { inPlay: true, carDamage: 1.0, vehicleState: vs });
  }
  assert.equal(st.mode, CRASH_MODES.WRECK_ORBIT);
  const angleBefore = st.orbitAngle;
  const skipped = skipWreckToReveal(st);
  assert.equal(skipped, true);
  assert.equal(st.mode, CRASH_MODES.WRECK_REVEAL);
  assert.equal(st.orbitAngle, angleBefore);
});

test('computeCrashCameraPose produces telephoto orbit around wrecked car and keeps moving car centered in frame', () => {
  const st = createCrashDirectorState();
  const vs = { x: 20, y: 3, z: -40, a: 0, damageSide: 1 };
  const chase = { camX: 20, camY: 7.6, camZ: -30.2, lookX: 20, lookY: 4.5, lookZ: -45.2, fov: 56 };
  const out = {};

  stepCrashDirector(st, 0.016, { inPlay: true, carDamage: 1.0, collisionImpact: 12, collisionX: 22, collisionZ: -42, vehicleState: vs });
  computeCrashCameraPose(st, vs, chase, out);
  assert.equal(out.active, true);
  assert.ok(out.fov >= 46 && out.fov <= 54);
  const distToCar = Math.hypot(out.camX - vs.x, out.camZ - vs.z);
  assert.ok(distToCar >= 6.4 && distToCar <= 9.0);

  // Even if wrecked car slides 25m away from initial impact spot, lookAt stays locked on car!
  vs.x = 45;
  vs.z = -15;
  computeCrashCameraPose(st, vs, chase, out);
  assert.ok(Math.hypot(out.lookX - vs.x, out.lookZ - vs.z) < 0.5, 'look target must track sliding car center');
  assert.ok(Math.hypot(out.camX - vs.x, out.camZ - vs.z) >= 6.4);

  // Heavy cut return blend sweeps cleanly OUTSIDE the car radius (never clipping through car center)
  resetCrashDirector(st);
  vs.x = 10; vs.z = -10; vs.a = 0;
  stepCrashDirector(st, 0.016, { inPlay: true, carDamage: 0.4, collisionImpact: 10, collisionX: 10, collisionZ: -12, collisionZone: 'front', vehicleState: vs });
  for (let i = 0; i < 88; i++) {
    vs.z -= 0.15;
    chase.camX = vs.x; chase.camZ = vs.z + 9.8;
    chase.lookX = vs.x; chase.lookZ = vs.z - 5.2;
    stepCrashDirector(st, 0.05, { inPlay: true, carDamage: 0.4, vehicleState: vs });
    if (st.mode === CRASH_MODES.HEAVY_CUT) {
      computeCrashCameraPose(st, vs, chase, out);
      const clearR = Math.hypot(out.camX - vs.x, out.camZ - vs.z);
      assert.ok(clearR >= 6.4, `camera return arc must stay clear outside car, got ${clearR}`);
    }
  }

  // Reduced motion freezes orbit angle sweep
  resetCrashDirector(st, { reducedMotion: true });
  stepCrashDirector(st, 0.016, { inPlay: true, carDamage: 1.0, vehicleState: vs });
  const a0 = st.orbitAngle;
  for (let i = 0; i < 40; i++) {
    stepCrashDirector(st, 0.05, { inPlay: true, carDamage: 1.0, vehicleState: vs });
  }
  assert.equal(st.orbitAngle, a0);

  // simDt respects dilation safely
  assert.ok(resolveCrashSimDt(0.02, { timeScale: 0.20 }) < 0.01);
});

import { applyWreckStopControl, WRECK_MAX_STOP_SEC } from './crashDirector.js';
import { createVehicleState, stepVehiclePhysics } from './vehiclePhysics.js';

test('playtest: wrecked vehicle on a steep mountain downhill comes to a full stop within <= 10 seconds', () => {
  const st = createCrashDirectorState();
  // Steep downhill slope (-20% grade) where gravity would otherwise keep rolling a damaged car forever
  const steepSlopeQuery = {
    groundAt: (x, z) => z * 0.22,
    waterAt: () => false,
    waterDepthAt: () => 0,
    onRoadAt: () => true,
    rockyAt: () => 0,
    snowAt: () => false,
    obstacles: [],
  };
  const vs = createVehicleState(0, 0, 0, 0);
  vs.vx = 0;
  vs.vz = -24;
  vs.v = 24;
  vs.carDamage = 1.0;

  let stopTime = null;
  for (let i = 0; i < 240; i++) {
    const dt = 0.05;
    stepCrashDirector(st, dt, { inPlay: true, carDamage: 1.0, collisionImpact: i === 0 ? 16 : 0, vehicleState: vs });
    const simDt = resolveCrashSimDt(dt, st);
    const stopped = applyWreckStopControl(vs, st.totalWreckElapsed, dt);
    if (!stopped || vs.airborne) {
      stepVehiclePhysics(vs, { gas: 0, brk: 1, steerTarget: 0 }, steepSlopeQuery, simDt);
      applyWreckStopControl(vs, st.totalWreckElapsed, dt);
    }
    if (Math.hypot(vs.vx, vs.vz) === 0 && stopTime === null) {
      stopTime = st.totalWreckElapsed;
    }
  }
  assert.ok(stopTime !== null && stopTime <= WRECK_MAX_STOP_SEC, `expected wrecked car to stop <= ${WRECK_MAX_STOP_SEC}s, stopped at ${stopTime}s`);
  assert.equal(vs.vx, 0);
  assert.equal(vs.vz, 0);
  assert.equal(vs.v, 0);
});

