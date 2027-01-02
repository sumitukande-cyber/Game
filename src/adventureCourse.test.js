import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAdventureLayout,
  sampleRampDeck,
  isOnAdventureRamp,
  findBoostPadHit,
  checkCoinPickups,
} from './adventureCourse.js';

test('Valley and Forest layouts include ramps, bridges, boost pads, arches, and gold coins', () => {
  for (const mapId of ['valley', 'forest']) {
    const layout = buildAdventureLayout(mapId);
    assert.ok(layout.ramps.filter((r) => r.kind === 'ramp').length >= 5, `${mapId} needs stunt ramps`);
    assert.ok(layout.ramps.filter((r) => r.kind === 'bridge').length >= 2, `${mapId} needs timber bridges`);
    assert.ok(layout.boostPads.length >= 8, `${mapId} needs boost pads`);
    assert.ok(layout.arches.length >= 5, `${mapId} needs landmark arches`);
    assert.ok(layout.coins.length >= 30, `${mapId} needs playful coin ribbons & air arcs`);
  }
});

test('sampleRampDeck smoothly elevates up parabolic stunt ramps and returns flat outside', () => {
  const layout = buildAdventureLayout('valley');
  const ramp = layout.ramps.find((r) => r.kind === 'ramp');
  const baseH = 5.0;
  const entry = sampleRampDeck(ramp.x0, ramp.z0, [ramp], baseH, () => baseH);
  const mid = sampleRampDeck(ramp.cx, ramp.cz, [ramp], baseH, () => baseH);
  const lip = sampleRampDeck(ramp.x1 - ramp.fx * 0.2, ramp.z1 - ramp.fz * 0.2, [ramp], baseH, () => baseH);
  const far = sampleRampDeck(ramp.cx + 40, ramp.cz + 40, [ramp], baseH, () => baseH);

  assert.equal(entry.onRamp, true);
  assert.equal(mid.onRamp, true);
  assert.equal(lip.onRamp, true);
  assert.equal(far.onRamp, false);
  assert.ok(mid.height > entry.height + 0.4, `expected mid ramp elevation above entry`);
  assert.ok(lip.height > mid.height + 1.1, `expected steep launch lip elevation`);
  assert.equal(isOnAdventureRamp(ramp.cx, ramp.cz, [ramp]), true);
  assert.equal(isOnAdventureRamp(ramp.cx + 40, ramp.cz + 40, [ramp]), false);
});

test('findBoostPadHit detects vehicle crossing boost pad and ignores outside', () => {
  const layout = buildAdventureLayout('valley');
  const pad = layout.boostPads[0];
  assert.ok(findBoostPadHit(pad.x, pad.z, [pad]) > 0.5);
  assert.equal(findBoostPadHit(pad.x + 25, pad.z + 25, [pad]), 0);
});

test('checkCoinPickups awards coins once and handles vertical mid-air arcs', () => {
  const coins = [
    { x: 0, z: 0, worldY: 2.0, value: 25, collected: false },
    { x: 10, z: 0, worldY: 12.0, value: 35, collected: false },
  ];
  const hit1 = checkCoinPickups(0.5, 1.0, 0.5, coins, 3.2);
  assert.equal(hit1.length, 1);
  assert.equal(hit1[0].value, 25);
  assert.equal(coins[0].collected, true);

  // Duplicate check won't re-award
  assert.equal(checkCoinPickups(0.5, 1.0, 0.5, coins, 3.2).length, 0);
  // Too low for high mid-air coin
  assert.equal(checkCoinPickups(10, 1.0, 0, coins, 3.2).length, 0);
  // Jumping cleanly through it collects!
  assert.equal(checkCoinPickups(10, 10.5, 0, coins, 3.2).length, 1);
});
