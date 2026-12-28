import test from 'node:test';
import assert from 'node:assert/strict';
import { createVehicleState, stepVehiclePhysics } from './vehiclePhysics.js';

const flatQuery = (overrides = {}) => ({
  groundAt: () => 0,
  waterAt: () => false,
  onRoadAt: () => true,
  rockyAt: () => 0,
  snowAt: () => false,
  obstacles: [],
  ...overrides,
});

function runSteps(state, input, query, count = 30, dt = 0.03) {
  for (let i = 0; i < count; i++) stepVehiclePhysics(state, input, query, dt);
}

test('accelerating increases speed, spins wheels forward, and squats rear (positive pitch)', () => {
  const s = createVehicleState(0, 0, 0, 0);
  runSteps(s, { gas: 1, brk: 0, steerTarget: 0 }, flatQuery(), 25, 0.03);
  assert.ok(s.v > 8, `expected positive speed, got ${s.v}`);
  assert.ok(s.wheelSpin > 5, `expected wheels spinning forward, got ${s.wheelSpin}`);
  assert.ok(s.pitch > 0.02, `expected acceleration squat pitch > 0, got ${s.pitch}`);
  assert.ok(s.antZ < -0.05, `expected antenna whipping backward under gas, got ${s.antZ}`);
  assert.ok(s.dustAmount > 0.2, `expected dust emission on dirt road, got ${s.dustAmount}`);
});

test('braking causes forward nose-dive and engages reverse when stopped', () => {
  const s = createVehicleState(0, 0, 0, 0);
  const q = flatQuery();
  runSteps(s, { gas: 1, brk: 0, steerTarget: 0 }, q, 30, 0.03);
  const peakV = s.v;
  runSteps(s, { gas: 0, brk: 1, steerTarget: 0 }, q, 10, 0.03);
  assert.ok(s.v < peakV, 'expected braking to reduce speed');
  assert.ok(s.braking, 'expected braking flag active while moving forward');
  assert.ok(s.pitch < -0.01, `expected brake nose-dive pitch < 0, got ${s.pitch}`);

  // Brake until stopped then continue holding to reverse
  runSteps(s, { gas: 0, brk: 1, steerTarget: 0 }, q, 60, 0.03);
  assert.ok(s.reversing && s.v < -1, `expected reversing speed < -1, got ${s.v}`);
});

test('cornering produces smooth yaw change and dynamic lateral body roll', () => {
  const s = createVehicleState(0, 0, 0, 0);
  const q = flatQuery();
  runSteps(s, { gas: 1, brk: 0, steerTarget: 0 }, q, 25, 0.03);
  runSteps(s, { gas: 1, brk: 0, steerTarget: 0.9 }, q, 20, 0.03);
  assert.ok(s.a > 0.2, `expected yaw turn right, got ${s.a}`);
  assert.ok(Math.abs(s.roll) > 0.03, `expected visible cornering roll, got ${s.roll}`);
});

test('cresting a drop creates true airborne hangtime followed by compression landing impact', () => {
  const s = createVehicleState(0, 0, 5, 0);
  const dropQ = flatQuery({ groundAt: (x, z) => (z < -1 ? 0 : 5) });
  // Drive fast forward across the lip at z = -1
  s.vx = 0;
  s.vz = -18;
  s.v = 18;
  runSteps(s, { gas: 1, brk: 0, steerTarget: 0 }, dropQ, 5, 0.03);
  assert.ok(s.airborne, 'expected vehicle to become airborne over sudden drop');
  assert.ok(s.y > 0.5, `expected chassis staying elevated in air, got ${s.y}`);

  let maxLanding = 0;
  for (let i = 0; i < 60; i++) {
    stepVehiclePhysics(s, { gas: 0, brk: 0, steerTarget: 0 }, dropQ, 0.03);
    if (s.landingImpact > maxLanding) maxLanding = s.landingImpact;
  }
  assert.equal(s.airborne, false, 'expected vehicle to land back on ground');
  assert.ok(maxLanding > 0.2, `expected landing compression impact, got ${maxLanding}`);
});

test('solid obstacle collision absorbs impact heavily without bouncing backward', () => {
  const s = createVehicleState(0, 2.0, 0, 0);
  s.vz = -12;
  s.v = 12;
  const obsQ = flatQuery({ obstacles: [[0, 0, 1.5]] });
  let maxImpact = 0;
  stepVehiclePhysics(s, { gas: 0, brk: 0, steerTarget: 0 }, obsQ, 0.03);
  maxImpact = Math.max(maxImpact, s.collisionImpact);
  stepVehiclePhysics(s, { gas: 0, brk: 0, steerTarget: 0 }, obsQ, 0.03);
  maxImpact = Math.max(maxImpact, s.collisionImpact);
  const dist = Math.hypot(s.x - 0, s.z - 0);
  assert.ok(dist >= 1.5 + 1.25 - 1e-4, `expected car kept outside obstacle radius, got ${dist}`);
  assert.ok(maxImpact > 0, 'expected non-zero collision impact');
  assert.ok(s.vz < 0.8, `expected heavy inelastic stop without bouncing backward, got vz=${s.vz}`);
  assert.ok(s.hitStun > 0, 'expected brief hit-stun damping after solid head-on crash');
});

test('driving in water produces spray intensity and stronger drag than dry road', () => {
  const dry = createVehicleState(0, 0, 0, 0);
  const wet = createVehicleState(0, 0, 0, 0);
  runSteps(dry, { gas: 1, brk: 0, steerTarget: 0 }, flatQuery({ waterAt: () => false }), 40, 0.03);
  runSteps(wet, { gas: 1, brk: 0, steerTarget: 0 }, flatQuery({ waterAt: () => true, onRoadAt: () => false }), 40, 0.03);
  assert.ok(wet.v < dry.v, `expected wet speed (${wet.v}) < dry speed (${dry.v})`);
  assert.ok(wet.waterSplash > 0.3, `expected water splash > 0.3, got ${wet.waterSplash}`);
  assert.equal(wet.dustAmount, 0, 'expected zero dry dust while submerged in water');
});

test('wheels remain flush with terrain height during braking dive and acceleration squat', () => {
  const s = createVehicleState(0, 0, 0, 0);
  const q = flatQuery();
  runSteps(s, { gas: 1, brk: 0, steerTarget: 0 }, q, 25, 0.03);
  for (const key of ['FL', 'FR', 'RL', 'RR']) {
    assert.ok(Math.abs(s.wheelY[key]) < 0.02, `expected ${key} wheel flush on flat ground during acceleration, got ${s.wheelY[key]}`);
  }
  runSteps(s, { gas: 0, brk: 1, steerTarget: 0.5 }, q, 12, 0.03);
  for (const key of ['FL', 'FR', 'RL', 'RR']) {
    assert.ok(Math.abs(s.wheelY[key]) < 0.02, `expected ${key} wheel flush on flat ground during braking/turning, got ${s.wheelY[key]}`);
  }
});

test('climbing a steady uphill slope keeps the car grounded with traction', () => {
  const s = createVehicleState(0, 0, 0, 0);
  const slopeQ = flatQuery({ groundAt: (x, z) => Math.max(0, -z * 0.16) });
  runSteps(s, { gas: 1, brk: 0, steerTarget: 0 }, slopeQ, 60, 0.03);
  assert.equal(s.airborne, false, 'expected car to stay grounded while climbing uphill');
  assert.ok(s.v > 6, `expected steady uphill speed > 6, got ${s.v}`);
  assert.ok(s.z < -8, `expected car to make substantial uphill progress, got z=${s.z}`);
});

