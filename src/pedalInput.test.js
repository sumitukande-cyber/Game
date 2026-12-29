import test from 'node:test';
import assert from 'node:assert/strict';
import { distanceToRect, resolvePedalKind, resolvePedalInputs } from './pedalInput.js';

const brkRect = { left: 100, right: 174, top: 300, bottom: 372, width: 74, height: 72 };
const gasRect = { left: 204, right: 288, top: 266, bottom: 372, width: 84, height: 106 };

test('resolvePedalKind hits RACE and BRAKE instantaneously inside bounds and expanded pad', () => {
  assert.equal(resolvePedalKind(gasRect, brkRect, 240, 320, 26), 'gas');
  assert.equal(resolvePedalKind(gasRect, brkRect, 130, 340, 26), 'brk');
  // Slight miss to right/bottom outside RACE still catches RACE
  assert.equal(resolvePedalKind(gasRect, brkRect, 304, 340, 26), 'gas');
  // Gap tap leans toward whichever button is closer
  assert.equal(resolvePedalKind(gasRect, brkRect, 198, 340, 26), 'gas');
  assert.equal(resolvePedalKind(gasRect, brkRect, 180, 340, 26), 'brk');
  // Distant tap returns none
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

  // Second finger presses BRAKE while finger 1 holds RACE -> BRAKE takes priority
  fingers.set('t2', { kind: 'brk', turn: 0 });
  assert.deepEqual(resolvePedalInputs(fingers.values(), 0, 0), {
    steerDrag: null,
    touchGas: 1,
    touchBrk: 1,
    gas: 0,
    brk: 1,
  });

  // Release BRAKE while holding RACE -> RACE resumes immediately
  fingers.delete('t2');
  assert.deepEqual(resolvePedalInputs(fingers.values(), 0, 0), {
    steerDrag: null,
    touchGas: 1,
    touchBrk: 0,
    gas: 1,
    brk: 0,
  });
});
