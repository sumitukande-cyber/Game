import test from 'node:test';
import assert from 'node:assert/strict';
import { computeMotionBlurParams } from './motionBlur.js';

test('idle and slow speeds produce zero radial blur and zero chromatic fringe', () => {
  const idle = computeMotionBlurParams({ speed: 0, turnRate: 0, slip: 0, impact: 0 });
  assert.equal(idle.strength, 0);
  assert.equal(idle.panX, 0);
  assert.equal(idle.chroma, 0);

  const crawl = computeMotionBlurParams({ speed: 4.5, turnRate: 0, slip: 0, impact: 0 });
  assert.equal(crawl.strength, 0);
  assert.equal(crawl.chroma, 0);
});

test('high speed ramps radial blur strength and edge chroma monotonically', () => {
  const mid = computeMotionBlurParams({ speed: 16, turnRate: 0, slip: 0, impact: 0 });
  const fast = computeMotionBlurParams({ speed: 30, turnRate: 0, slip: 0, impact: 0 });
  assert.ok(mid.strength > 0.05 && mid.strength < fast.strength, `expected mid (${mid.strength}) < fast (${fast.strength})`);
  assert.ok(fast.strength <= 1.0 && fast.strength > 0.55, `expected strong high-speed blur, got ${fast.strength}`);
  assert.ok(fast.chroma > mid.chroma && fast.chroma <= 0.004, `expected subtle edge chroma ramp`);
  assert.ok(fast.focalRadius < mid.focalRadius, 'expected focal zone to tighten slightly at top speed');
});

test('turning, drifting slip, and landing impacts add directional smear and clamp safely', () => {
  const turnL = computeMotionBlurParams({ speed: 14, turnRate: -2.0, slip: 0.8, impact: 0 });
  const turnR = computeMotionBlurParams({ speed: 14, turnRate: 2.0, slip: 0.8, impact: 0 });
  assert.ok(turnL.panX > 0 && turnR.panX < 0, 'expected opposite pan blur vectors for left vs right turns');

  const extreme = computeMotionBlurParams({ speed: 99, turnRate: 99, slip: 10, impact: 10 });
  assert.equal(extreme.strength, 1.0);
  assert.ok(Math.abs(extreme.panX) <= 0.035);
  assert.ok(extreme.chroma <= 0.004);
});
