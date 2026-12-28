import test from 'node:test';
import assert from 'node:assert/strict';
import { MATERIALS, resolveMaterialImpact } from './materialPhysics.js';

test('material hardness increases realistically from foliage -> wood -> brick/hut -> rock -> cliff', () => {
  assert.ok(MATERIALS.foliage.hardness < MATERIALS.post.hardness);
  assert.ok(MATERIALS.post.hardness < MATERIALS.broadleaf.hardness);
  assert.ok(MATERIALS.broadleaf.hardness < MATERIALS.pine.hardness);
  assert.ok(MATERIALS.pine.hardness < MATERIALS.hut.hardness);
  assert.ok(MATERIALS.hut.hardness < MATERIALS.rock.hardness);
  assert.ok(MATERIALS.rock.hardness < MATERIALS.cliff.hardness);
});

test('soft wooden marker post breaks cleanly at low speed while preserving car momentum', () => {
  const res = resolveMaterialImpact({ type: 'post', impactSpeed: 5.0, headOn: 1.0, prevHp: 1.0 });
  assert.equal(res.brokenNow, true);
  assert.equal(res.passThrough, true);
  assert.ok(res.normalKeep > 0.85, `expected soft post to barely slow car, got ${res.normalKeep}`);
  assert.ok(res.carDamageAdd < 0.05, 'soft wood post should barely dent a steel jeep');
});

test('hard pine tree resists slow bump permanently with dent, then snaps on high-speed crash', () => {
  const bump = resolveMaterialImpact({ type: 'pine', impactSpeed: 5.5, headOn: 1.0, prevHp: 1.0 });
  assert.equal(bump.brokenNow, false);
  assert.equal(bump.damagedNow, true);
  assert.ok(bump.nextHp > 0 && bump.nextHp < 1.0);
  assert.ok(bump.carDamageAdd > 0.03);

  const smash = resolveMaterialImpact({ type: 'pine', impactSpeed: 16.0, headOn: 1.0, prevHp: bump.nextHp });
  assert.equal(smash.brokenNow, true);
  assert.equal(smash.passThrough, true);
  assert.ok(smash.normalKeep < 0.6 && smash.normalKeep > 0.35);
});

test('hard boulder/rock slows vehicle heavily and chips permanently before shattering', () => {
  const hit = resolveMaterialImpact({ type: 'rock', impactSpeed: 8.0, headOn: 1.0, prevHp: 1.0 });
  assert.equal(hit.brokenNow, false);
  assert.equal(hit.damagedNow, true);
  assert.ok(hit.restitution <= 0.02, 'rock crash must not bounce like rubber');
  assert.ok(hit.carDamageAdd > 0.12, 'hard rock hit should dent jeep body noticeably');

  const shatter = resolveMaterialImpact({ type: 'rock', impactSpeed: 18.0, headOn: 1.0, prevHp: hit.nextHp });
  assert.equal(shatter.brokenNow, true);
});

test('indestructible granite cliff never breaks and inflicts strong vehicle crumple damage', () => {
  const res = resolveMaterialImpact({ type: 'cliff', impactSpeed: 22.0, headOn: 1.0, prevHp: 1.0 });
  assert.equal(res.brokenNow, false);
  assert.equal(res.nextHp, 1.0);
  assert.ok(res.carDamageAdd > 0.35);
});
