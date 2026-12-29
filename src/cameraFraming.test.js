import test from 'node:test';
import assert from 'node:assert/strict';
import { createChaseCameraState, resetChaseCameraState, stepChaseCamera } from './cameraFraming.js';

test('airborne transition blends smoothly frame-by-frame with zero step pop', () => {
  const cs = createChaseCameraState(0, 10, 0, 0);
  const vs = { x: 0, y: 10, z: 0, a: 0, v: 22, sus: 0, airborne: false };
  stepChaseCamera(cs, vs, 1 / 60, () => 10);

  // Instant transition into airborne state must not snap camera distance/height in 1 frame
  const prevY = cs.posY;
  const prevZ = cs.posZ;
  vs.airborne = true;
  stepChaseCamera(cs, vs, 1 / 60, () => 9);
  const dyStep = Math.abs(cs.posY - prevY);
  const dzStep = Math.abs(cs.posZ - prevZ);
  assert.ok(dyStep < 0.15, `expected smooth vertical entry into air framing, got dy=${dyStep.toFixed(3)}`);
  assert.ok(dzStep < 0.35, `expected smooth pullback entry into air framing, got dz=${dzStep.toFixed(3)}`);
  assert.ok(cs.airBlend > 0 && cs.airBlend < 0.25, `expected gradual airBlend ramp, got ${cs.airBlend.toFixed(3)}`);

  // Over ~0.5s airborne, airBlend approaches 1 cleanly, then settles back smoothly on landing
  for (let i = 0; i < 40; i++) stepChaseCamera(cs, vs, 1 / 60, () => 8);
  assert.ok(cs.airBlend > 0.85, `expected airBlend to climb smoothly in flight, got ${cs.airBlend.toFixed(3)}`);
  const preLandY = cs.posY;
  vs.airborne = false;
  stepChaseCamera(cs, vs, 1 / 60, () => 8);
  assert.ok(Math.abs(cs.posY - preLandY) < 0.15, 'landing must blend without sudden camera pop');
});

test('high-speed driving keeps horizontal framing tight without lagging behind vehicle', () => {
  const cs = createChaseCameraState(0, 0, 100, 0);
  const vs = { x: 0, y: 0, z: 100, a: 0, v: 30, sus: 0, airborne: false };
  for (let i = 0; i < 90; i++) {
    vs.z -= vs.v * (1 / 60);
    stepChaseCamera(cs, vs, 1 / 60, () => 0);
  }
  const distBehind = cs.posZ - vs.z;
  // Expected steady-state pullback at 30 m/s is ~11.25m + ~2.2m dynamic follow offset (~13.5m, never 18m+)
  assert.ok(distBehind >= 10.5 && distBehind <= 14.5, `expected tight high-speed follow distance, got ${distBehind.toFixed(2)}m`);
  assert.ok(Math.abs(cs.lookZ - (vs.z - 6.55)) < 2.2, 'look target must track crisply ahead of fast jeep');
});

test('ground clearance floor keeps chase camera safely above steep rear terrain', () => {
  const cs = createChaseCameraState(0, 0, 0, 0);
  resetChaseCameraState(cs, 0, 0, 0, 0);
  const vs = { x: 0, y: 0, z: 0, a: 0, v: 10, sus: 0, airborne: false };
  for (let i = 0; i < 60; i++) {
    stepChaseCamera(cs, vs, 1 / 60, (_x, z) => (z > 4 ? 12 : 0));
  }
  assert.ok(cs.posY >= 14.0, `expected camera raised safely above rear ridge (>=14.0m), got ${cs.posY.toFixed(2)}m`);
});

test('camera pulls back on acceleration, tucks on braking, leads into turns, and bounds rough shake', () => {
  const cs = createChaseCameraState(0, 0, 0, 0);
  const accVs = { x: 0, y: 0, z: 0, a: 0, v: 14, st: 0.8, longAccel: 14, latAccel: 6, roughShake: 0.08, sus: 0, airborne: false };
  for (let i = 0; i < 30; i++) stepChaseCamera(cs, accVs, 1 / 60, () => 0);
  assert.ok(cs.accelPull > 0.1, `expected positive accelPull during acceleration, got ${cs.accelPull.toFixed(3)}`);
  assert.ok(cs.turnLead > 0.3, `expected positive turnLead when steering right at speed, got ${cs.turnLead.toFixed(3)}`);
  assert.ok(cs.roughAmt > 0 && cs.roughAmt <= 0.032, `expected capped gentle roughAmt <= 0.032, got ${cs.roughAmt.toFixed(4)}`);

  const brkVs = { ...accVs, longAccel: -18, airborne: true };
  for (let i = 0; i < 40; i++) stepChaseCamera(cs, brkVs, 1 / 60, () => 0);
  assert.ok(cs.accelPull < -0.1, `expected forward camera tuck (accelPull < 0) on heavy braking, got ${cs.accelPull.toFixed(3)}`);
  assert.ok(cs.roughAmt < 0.005, `expected rough-terrain shake to fade out while airborne, got ${cs.roughAmt.toFixed(4)}`);
});
