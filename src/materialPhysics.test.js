import test from 'node:test';
import assert from 'node:assert/strict';
import { MATERIALS, resolveMaterialImpact, LARGE_ROCK_MIN_RADIUS, isDamageableObstacle } from './materialPhysics.js';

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

test('hard pine tree resists slow bump with realistic car damage, then snaps on high-speed crash', () => {
  const bump = resolveMaterialImpact({ type: 'pine', impactSpeed: 5.5, headOn: 1.0, prevHp: 1.0 });
  assert.equal(bump.brokenNow, false);
  assert.equal(bump.damagedNow, true);
  assert.ok(bump.nextHp > 0 && bump.nextHp < 1.0);
  assert.ok(bump.carDamageAdd > 0.05 && bump.carDamageAdd < 0.25, `expected moderate pine bump damage, got ${bump.carDamageAdd}`);
  assert.ok(bump.restitution <= 0.08, `tree must absorb energy instead of bouncing car back, got restitution=${bump.restitution}`);

  const smash = resolveMaterialImpact({ type: 'pine', impactSpeed: 16.0, headOn: 1.0, prevHp: bump.nextHp });
  assert.equal(smash.brokenNow, true);
  assert.equal(smash.passThrough, true);
  assert.ok(smash.normalKeep < 0.6 && smash.normalKeep > 0.35);
  assert.ok(smash.carDamageAdd > bump.carDamageAdd, 'high-speed pine crash must inflict more car damage than slow bump');
});

test('hard boulder/rock deflects vehicle mechanically and chips permanently before shattering', () => {
  const hit = resolveMaterialImpact({ type: 'rock', impactSpeed: 8.0, headOn: 1.0, prevHp: 1.0 });
  assert.equal(hit.brokenNow, false);
  assert.equal(hit.damagedNow, true);
  assert.ok(hit.restitution >= 0.10 && hit.restitution <= 0.25, `expected realistic rock deflection restitution, got ${hit.restitution}`);
  assert.ok(hit.carDamageAdd > 0.12, 'hard large rock hit should dent jeep body noticeably');

  const shatter = resolveMaterialImpact({ type: 'rock', impactSpeed: 18.0, headOn: 1.0, prevHp: hit.nextHp });
  assert.equal(shatter.brokenNow, true);
});

test('only hard real-life obstacles deal damage while crates, barrels, leaves, branches, fences, cairns, posts, and small stones deal zero damage', () => {
  assert.equal(isDamageableObstacle('cliff', 1.0), true);
  assert.equal(isDamageableObstacle('rock', LARGE_ROCK_MIN_RADIUS), true);
  assert.equal(isDamageableObstacle('rock', 1.5), true);
  assert.equal(isDamageableObstacle('rock', LARGE_ROCK_MIN_RADIUS - 0.05), false);
  for (const t of ['pine', 'spruce', 'broadleaf', 'terrace', 'hut', 'temple']) {
    assert.equal(isDamageableObstacle(t, 2.0), true, `${t} must be damageable on hard hit`);
  }
  for (const t of ['foliage', 'treeLeaf', 'treeBranch', 'post', 'barrel', 'crate', 'fence', 'cairn']) {
    assert.equal(isDamageableObstacle(t, 2.0), false, `${t} must deal 0 car damage`);
    const res = resolveMaterialImpact({ type: t, impactSpeed: 12.0, headOn: 1.0, prevHp: 1.0 });
    assert.equal(res.carDamageAdd, 0, `${t} impact must produce 0 carDamageAdd`);
  }
});

import { createVehicleState, stepVehiclePhysics } from './vehiclePhysics.js';

test('indestructible granite cliff never breaks and inflicts strong vehicle crumple damage', () => {
  const res = resolveMaterialImpact({ type: 'cliff', impactSpeed: 22.0, headOn: 1.0, prevHp: 1.0 });
  assert.equal(res.brokenNow, false);
  assert.equal(res.nextHp, 1.0);
  assert.ok(res.carDamageAdd > 0.35);
});

test('holding gas / gentle low-speed nudges never destroy a half-damaged house, tree, or rock', () => {
  for (const type of ['hut', 'pine', 'rock']) {
    let hp = 0.5;
    let totalCarDmg = 0;
    for (let i = 0; i < 60; i++) {
      const res = resolveMaterialImpact({ type, impactSpeed: 1.2, headOn: 1.0, prevHp: hp });
      hp = res.nextHp;
      totalCarDmg += res.carDamageAdd;
      assert.equal(res.brokenNow, false, `${type} must not break from gentle push`);
      assert.equal(res.damagedNow, false, `${type} must not take damage below dentSpeed`);
    }
    assert.equal(hp, 0.5, `${type} HP must remain strictly unchanged when pushing slowly`);
    assert.equal(totalCarDmg, 0, `${type} gentle push must add zero car damage`);
  }
});

test('real physics loop: keeping gas held after hitting a house half-way does not keep destroying it', () => {
  const hut = { x: 0, z: 112, r: 3.6, type: 'hut', hp: 1.0, broken: false, hitCooldown: 0 };
  const query = {
    obstacles: [hut],
    groundAt: () => 0,
    waterAt: () => false,
    waterDepthAt: () => 0,
    onRoadAt: () => true,
    rockyAt: () => 0,
    snowAt: () => false,
  };
  const s = createVehicleState(0, 117.0, 0, 0);
  s.vx = 0;
  s.vz = -6.0; // real impact speed ~6 m/s -> partially destroys hut (NOT full destroy)
  for (let i = 0; i < 60; i++) {
    stepVehiclePhysics(s, { gas: 1, brk: 0, steerTarget: 0 }, query, 1 / 60);
  }
  assert.ok(hut.hp < 1.0 && hut.hp > 0.25, `expected hut partially damaged, got hp=${hut.hp}`);
  assert.equal(hut.broken, false, 'holding RACE against a half-destroyed house must NOT finish destroying it');
  const hpAfterFirstHit = hut.hp;
  const dmgAfterFirstHit = s.carDamage;

  // Continue holding RACE pressed against the same half-destroyed house for 3 full seconds!
  for (let i = 0; i < 180; i++) {
    stepVehiclePhysics(s, { gas: 1, brk: 0, steerTarget: 0 }, query, 1 / 60);
  }
  assert.equal(hut.hp, hpAfterFirstHit, 'hut HP must not decrease while continuously pressing gas into it');
  assert.equal(hut.broken, false, 'hut must remain standing half-destroyed until hit with real speed again');
  assert.equal(s.carDamage, dmgAfterFirstHit, 'car must not accumulate extra damage from leaning with gas held');

  // Backing up and slamming at high speed finishes destroying it cleanly
  s.z = 117.0;
  s.vz = -12.0;
  hut.hitCooldown = 0;
  stepVehiclePhysics(s, { gas: 1, brk: 0, steerTarget: 0 }, query, 1 / 60);
  assert.equal(hut.broken, true, 'high-speed hit should finish collapsing the damaged house');
});
