import test from 'node:test';
import assert from 'node:assert/strict';
import {
  partitionEqualStoneBuckets,
  computeFixedStoneTransform,
} from './stonePlacer.js';

test('partitionEqualStoneBuckets places every stone model in exact equal count', () => {
  const items = Array.from({ length: 103 }, (_, i) => ({ x: i, z: -i }));
  const buckets = partitionEqualStoneBuckets(items, 7, 4201);
  assert.equal(buckets.length, 7);
  for (const b of buckets) {
    assert.equal(b.length, 14); // floor(103 / 7) === 14
  }
});

test('computeFixedStoneTransform grounds stone below lowest slope sample and keeps low stones under clearance', () => {
  const model = { width: 2.0, height: 1.6, depth: 1.8 };
  const slopedHAt = (x, z) => 5.0 - x * 0.2 + z * 0.1;
  const lowTr = computeFixedStoneTransform(model, { x: 0, z: 0, u: 0.5, v: 0.5 }, slopedHAt, {
    vehicleClearance: 0.44,
    tallFraction: 0.08,
  });
  assert.equal(lowTr.isTall, false);
  assert.ok(lowTr.exposedH < 0.44, `expected low stone exposedH < 0.44, got ${lowTr.exposedH}`);
  assert.ok(lowTr.y < slopedHAt(0, 0), 'stone base must sit below terrain surface (no floating)');

  const tallTr = computeFixedStoneTransform(model, { x: 0, z: 0, u: 0.02, v: 0.8 }, slopedHAt, {
    vehicleClearance: 0.44,
    tallFraction: 0.08,
  });
  assert.equal(tallTr.isTall, true);
  assert.ok(tallTr.exposedH > 0.44, `expected tall stone above clearance, got ${tallTr.exposedH}`);
});
