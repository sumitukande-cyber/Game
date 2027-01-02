import test from 'node:test';
import assert from 'node:assert/strict';
import {
  distanceToRect,
  resolvePedalKind,
  resolvePedalInputs,
  applySteerDeadZone,
  applySteerCurve,
  updateDragAnchor,
  computePointerSteerTarget,
  stepRadialWheelDrag,
  smoothSteerValue,
  smoothSteerAsymmetric,
} from './pedalInput.js';

const brkRect = { left: 100, right: 174, top: 300, bottom: 372, width: 74, height: 72 };
const gasRect = { left: 204, right: 288, top: 266, bottom: 372, width: 84, height: 106 };

test('resolvePedalKind hits RACE and BRAKE instantaneously inside bounds and expanded pad', () => {
  assert.equal(resolvePedalKind(gasRect, brkRect, 240, 320, 26), 'gas');
  assert.equal(resolvePedalKind(gasRect, brkRect, 130, 340, 26), 'brk');
  assert.equal(resolvePedalKind(gasRect, brkRect, 304, 340, 26), 'gas');
  assert.equal(resolvePedalKind(gasRect, brkRect, 198, 340, 26), 'gas');
  assert.equal(resolvePedalKind(gasRect, brkRect, 180, 340, 26), 'brk');
  assert.equal(resolvePedalKind(gasRect, brkRect, 40, 120, 26), 'none');
  assert.equal(distanceToRect(null, 0, 0), Infinity);
});

test('resolvePedalInputs activates RACE instantly and pauses throttle while BRAKE is pressed', () => {
  const fingers = new Map();
  fingers.set('t1', { kind: 'gas', turn: 0 });
  assert.deepEqual(resolvePedalInputs(fingers.values(), 0, 0), {
    steerDrag: null,
    touchGas: 1,
    touchBrk: 0,
    gas: 1,
    brk: 0,
  });

  fingers.set('t2', { kind: 'brk', turn: 0 });
  assert.deepEqual(resolvePedalInputs(fingers.values(), 0, 0), {
    steerDrag: null,
    touchGas: 1,
    touchBrk: 1,
    gas: 0,
    brk: 1,
  });

  fingers.delete('t2');
  assert.deepEqual(resolvePedalInputs(fingers.values(), 0, 0), {
    steerDrag: null,
    touchGas: 1,
    touchBrk: 0,
    gas: 1,
    brk: 0,
  });
});

test('resolvePedalInputs prioritizes steerTarget over legacy turn angle', () => {
  const fingers = new Map();
  fingers.set('p1', { kind: 'steer', steerTarget: 0.65, turn: 180 });
  const res = resolvePedalInputs(fingers.values(), 1, 0);
  assert.equal(res.steerDrag, 0.65);
  assert.equal(res.gas, 1);
  assert.equal(res.brk, 0);
});

test('applySteerDeadZone zeroes inside 5% dead zone and applySteerCurve softens center gently', () => {
  assert.equal(applySteerDeadZone(0.0, 0.05), 0);
  assert.equal(applySteerDeadZone(0.049, 0.05), 0);
  assert.equal(applySteerDeadZone(-0.049, 0.05), 0);
  assert.ok(applySteerDeadZone(0.525, 0.05) > 0.49 && applySteerDeadZone(0.525, 0.05) < 0.51);
  assert.equal(applySteerDeadZone(1.4, 0.05), 1);
  assert.equal(applySteerDeadZone(-1.4, 0.05), -1);
  assert.ok(applySteerCurve(0.5, 1.18) < 0.5 && applySteerCurve(0.5, 1.18) > 0.4);
  assert.equal(applySteerCurve(1, 1.18), 1);
  assert.equal(applySteerCurve(-1, 1.18), -1);
});

test('updateDragAnchor and computePointerSteerTarget clamp drag travel smoothly', () => {
  assert.equal(updateDragAnchor(200, 250, 82), 200);
  assert.equal(updateDragAnchor(200, 320, 82), 238);
  assert.equal(updateDragAnchor(200, 80, 82), 162);
  assert.equal(computePointerSteerTarget(200, 203, 82, 0.05), 0);
  assert.equal(computePointerSteerTarget(200, 282, 82, 0.05), 1);
  assert.equal(computePointerSteerTarget(200, 118, 82, 0.05), -1);
});

test('stepRadialWheelDrag rotates smoothly clockwise/CCW and falls back safely across the hub', () => {
  const st = { cx: 100, cy: 100, wheelDeg: 0, lastX: 100, lastAng: -90, hasAng: true };
  // Rotate clockwise from 12 o'clock (100, 40) to ~2 o'clock (152, 70) -> +60 deg -> right steer
  const s1 = stepRadialWheelDrag(st, 152, 70, 120, 20, 82, 0.05);
  assert.ok(s1 > 0.4 && s1 < 0.55, `expected smooth right wheel turn around +0.46, got ${s1.toFixed(3)}`);
  // Cross near hub center (r < 20): horizontal move right still smoothly adds steer without jump
  const prevDeg = st.wheelDeg;
  stepRadialWheelDrag(st, 108, 102, 120, 20, 82, 0.05);
  assert.ok(Math.abs(st.wheelDeg - prevDeg) < 70, 'hub crossing must never spike wheel angle');
  // Clamp lock-to-lock at +/-120 deg
  st.wheelDeg = 115;
  st.hasAng = true;
  st.lastAng = 0;
  const full = stepRadialWheelDrag(st, 130, 145, 120, 20, 82, 0.05);
  assert.equal(full, 1, 'radial wheel must clamp cleanly at +1 lock');
});

test('smoothSteerValue and smoothSteerAsymmetric center quicker than turn-in', () => {
  let s = 0;
  for (let i = 0; i < 6; i++) s = smoothSteerValue(s, 1, 1 / 60, 12);
  assert.ok(s > 0.65 && s < 0.78, `expected exponential rise toward 1, got ${s.toFixed(3)}`);
  for (let i = 0; i < 90; i++) s = smoothSteerValue(s, 0, 1 / 60, 12);
  assert.equal(s, 0, 'expected smooth return to exact 0 center');

  const steerIn = smoothSteerAsymmetric(0, 1, 1 / 60, 9.5, 12.5);
  const steerReturn = smoothSteerAsymmetric(1, 0, 1 / 60, 9.5, 12.5);
  assert.ok((1 - steerReturn) > steerIn, 'expected caster return to be quicker than turn-in');
});
