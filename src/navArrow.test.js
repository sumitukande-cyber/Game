import test from 'node:test';
import assert from 'node:assert/strict';
import { compute2DNavArrowState } from './navArrow.js';

test('compute2DNavArrowState computes relative 2D bearing for ahead, right, left, and behind', () => {
  // Vehicle facing north (-Z): fwd = (0, -1)
  const ahead = compute2DNavArrowState(0, 0, 0, -1, 0, -120);
  assert.equal(ahead.metres, 120);
  assert.ok(Math.abs(ahead.angleDeg) < 1e-6);

  const right = compute2DNavArrowState(0, 0, 0, -1, 45, 0);
  assert.equal(right.metres, 45);
  assert.ok(Math.abs(right.angleDeg - 90) < 1e-6);

  const left = compute2DNavArrowState(0, 0, 0, -1, -30, 0);
  assert.equal(left.metres, 30);
  assert.ok(Math.abs(left.angleDeg + 90) < 1e-6);

  const behind = compute2DNavArrowState(0, 0, 0, -1, 0, 60);
  assert.equal(behind.metres, 60);
  assert.ok(Math.abs(Math.abs(behind.angleDeg) - 180) < 1e-6);
});

test('compute2DNavArrowState updates live metre distance as vehicle moves', () => {
  const far = compute2DNavArrowState(0, 0, 0, -1, 60, -80);
  assert.equal(far.metres, 100);

  const closer = compute2DNavArrowState(30, -40, 0.6, -0.8, 60, -80);
  assert.equal(closer.metres, 50);
  assert.ok(closer.metres < far.metres);
  assert.ok(Math.abs(closer.angleDeg) < 1e-5, 'expected 0 deg when heading directly toward target');
});
