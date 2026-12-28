import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LEVELS,
  LEVEL_TIERS,
  getLevelById,
  isLevelUnlocked,
  getHighestUnlockedLevel,
  sanitizeCheckpointPositions,
  computeStars,
  formatTime,
} from './levels.js';

test('campaign contains exactly 10 progressively harder levels across 4 tiers', () => {
  assert.equal(LEVELS.length, 10);
  const tierOrder = { SIMPLE: 0, HARD: 1, HARDER: 2, EXTREME: 3 };
  for (let i = 0; i < LEVELS.length; i++) {
    const lv = LEVELS[i];
    assert.equal(lv.id, i + 1);
    assert.ok(LEVEL_TIERS[lv.tier], `unknown tier ${lv.tier}`);
    assert.ok(lv.checkpoints.length >= 4, `level ${lv.id} needs >= 4 checkpoints`);
    assert.ok(Math.abs(lv.spawn.x) <= 320 && Math.abs(lv.spawn.z) <= 320);
    for (const cp of lv.checkpoints) {
      assert.ok(Math.abs(cp.x) <= 320 && Math.abs(cp.z) <= 320, `level ${lv.id} cp out of bounds`);
    }
    if (i > 0) {
      const prev = LEVELS[i - 1];
      assert.ok(tierOrder[lv.tier] >= tierOrder[prev.tier], 'tiers must progress monotonically');
      assert.ok(lv.damageMult >= prev.damageMult, `level ${lv.id} damageMult should scale upward`);
      assert.ok(lv.fogScale <= prev.fogScale, `level ${lv.id} fog visibility should tighten or stay equal`);
    }
  }
});

test('getLevelById, computeStars, and formatTime work cleanly', () => {
  assert.equal(getLevelById(5).name, 'Deep Jungle Trail');
  assert.equal(getLevelById(999).id, 1);
  const lv1 = getLevelById(1);
  assert.equal(computeStars(lv1, lv1.timeLimit * 0.55, 0.1), 3);
  assert.equal(computeStars(lv1, lv1.timeLimit * 0.30, 0.5), 2);
  assert.equal(computeStars(lv1, 5, 0.8), 1);
  assert.equal(formatTime(75.2), '1:16');
  assert.equal(formatTime(0), '0:00');
});

test('levels unlock strictly sequentially only after completing the previous level', () => {
  assert.equal(isLevelUnlocked(1, {}), true);
  assert.equal(isLevelUnlocked(2, {}), false);
  assert.equal(isLevelUnlocked(10, {}), false);
  assert.equal(getHighestUnlockedLevel({}), 1);

  const after1 = { 1: { stars: 2, bestTime: 48 } };
  assert.equal(isLevelUnlocked(2, after1), true);
  assert.equal(isLevelUnlocked(3, after1), false);
  assert.equal(getHighestUnlockedLevel(after1), 2);

  const after1And2 = { 1: { stars: 3, bestTime: 40 }, 2: { stars: 1, bestTime: 78 } };
  assert.equal(isLevelUnlocked(3, after1And2), true);
  assert.equal(isLevelUnlocked(4, after1And2), false);
  assert.equal(getHighestUnlockedLevel(after1And2), 3);
});

test('sanitizeCheckpointPositions moves checkpoints clear of every obstacle radius + margin', () => {
  const sampleLevels = [
    {
      id: 1,
      checkpoints: [
        { x: 10, z: 20, label: 'On House' },
        { x: 80, z: 80, label: 'Already Clear' },
      ],
    },
  ];
  const obstacles = [
    { x: 10, z: 20, r: 4.5, type: 'hut' },
    { x: 14, z: 22, r: 2.0, type: 'tree' },
  ];
  const moved = sanitizeCheckpointPositions(sampleLevels, obstacles, { margin: 6.5 });
  assert.equal(moved, 1);
  const cp0 = sampleLevels[0].checkpoints[0];
  for (const o of obstacles) {
    const d = Math.hypot(cp0.x - o.x, cp0.z - o.z);
    assert.ok(d >= o.r + 6.49, `expected cp0 clear of ${o.type} by >= ${o.r + 6.5}m, got ${d.toFixed(2)}m`);
  }
  assert.equal(sampleLevels[0].checkpoints[1].x, 80);
  assert.equal(sampleLevels[0].checkpoints[1].z, 80);
});
