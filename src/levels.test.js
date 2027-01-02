import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LEVELS,
  LEVEL_TIERS,
  ACTS,
  MAPS,
  getLevelsForMap,
  isMapUnlocked,
  getLevelById,
  getLevelDifficultyProfile,
  isLevelUnlocked,
  getHighestUnlockedLevel,
  TESTING_UNLOCK_ALL,
  sanitizeCheckpointPositions,
  computeStars,
  formatTime,
} from './levels.js';

test('campaign contains 20 5-act adventure levels escalating with tight par timers across 2 maps', () => {
  assert.equal(LEVELS.length, 20);
  assert.equal(MAPS.valley.id, 'valley');
  assert.equal(MAPS.forest.id, 'forest');
  assert.ok(Array.isArray(ACTS) && ACTS.length === 5, 'Acts 1 through 5 must be defined');

  const valley = getLevelsForMap('valley');
  const forest = getLevelsForMap('forest');
  assert.equal(valley.length, 10);
  assert.equal(forest.length, 10);

  assert.equal(getLevelById(1).timeLimit, 55);
  assert.equal(formatTime(getLevelById(1).timeLimit), '0:55');
  assert.equal(getLevelById(10).timeLimit, 145);
  assert.equal(formatTime(getLevelById(10).timeLimit), '2:25');
  assert.equal(getLevelById(20).timeLimit, 165);
  assert.equal(formatTime(getLevelById(20).timeLimit), '2:45');

  const tierOrder = { SIMPLE: 0, EASY: 0, MEDIUM: 1, HARD: 1, HARDER: 2, EXTREME: 3 };
  for (let i = 0; i < LEVELS.length; i++) {
    const lv = LEVELS[i];
    assert.equal(lv.id, i + 1);
    assert.ok(ACTS.some((a) => a.id === lv.act), `level ${lv.id} needs valid act`);
    assert.ok(LEVEL_TIERS[lv.tier], `unknown tier ${lv.tier}`);
    assert.equal(lv.hardcore, lv.id >= 15, `level ${lv.id} hardcore flag mismatch`);
    assert.ok(lv.checkpoints.length >= 7, `level ${lv.id} needs >= 7 checkpoints`);
    assert.ok(typeof lv.courseStyle === 'string' && lv.courseStyle.length > 0);
    assert.ok(typeof lv.goalText === 'string' && lv.goalText.length > 0, `level ${lv.id} needs goalText`);
    assert.ok(typeof lv.failRule === 'string' && lv.failRule.length > 0, `level ${lv.id} needs failRule`);
    assert.ok(typeof lv.openingClue === 'string' && lv.openingClue.length > 0, `level ${lv.id} needs openingClue`);
    assert.ok(typeof lv.nextTeaser === 'string' && lv.nextTeaser.length > 0, `level ${lv.id} needs nextTeaser`);
    assert.ok(typeof lv.twistTitle === 'string' && lv.twistTitle.length > 0, `level ${lv.id} needs twistTitle`);
    assert.ok(Array.isArray(lv.events) && lv.events.length >= 1, `level ${lv.id} needs >= 1 twist event`);
    assert.ok(Math.abs(lv.spawn.x) <= 320 && Math.abs(lv.spawn.z) <= 320);

    for (const cp of lv.checkpoints) {
      assert.ok(Math.abs(cp.x) <= 320 && Math.abs(cp.z) <= 320, `level ${lv.id} cp out of bounds`);
    }
    const anom = lv.anomalies || {};
    for (const c of anom.crystals || []) {
      assert.ok(Math.abs(c.x) <= 320 && Math.abs(c.z) <= 320, `level ${lv.id} crystal out of bounds`);
    }
    for (const r of anom.speedRings || []) {
      assert.ok(Math.abs(r.x) <= 320 && Math.abs(r.z) <= 320, `level ${lv.id} ring out of bounds`);
    }
    for (const p of anom.portals || []) {
      assert.ok(Math.abs(p.x) <= 320 && Math.abs(p.z) <= 320, `level ${lv.id} portal out of bounds`);
      assert.ok(Math.abs(p.toX) <= 320 && Math.abs(p.toZ) <= 320, `level ${lv.id} portal dest out of bounds`);
    }
  }

  for (const group of [valley, forest]) {
    for (let i = 1; i < group.length; i++) {
      const prev = group[i - 1];
      const lv = group[i];
      assert.ok(tierOrder[lv.tier] >= tierOrder[prev.tier], `level ${lv.id} tier must progress monotonically`);
      assert.ok(lv.damageMult >= prev.damageMult, `level ${lv.id} damageMult should scale upward`);
      assert.ok(lv.gripScale <= prev.gripScale, `level ${lv.id} gripScale should tighten across levels`);
      assert.ok(lv.mudDrag >= prev.mudDrag, `level ${lv.id} mudDrag should scale upward`);
      assert.ok(lv.hazardLevel > prev.hazardLevel, `level ${lv.id} hazardLevel should advance each stage`);
      assert.ok(lv.checkpoints.length >= prev.checkpoints.length, `level ${lv.id} checkpoints should escalate`);
    }
  }
});

test('getLevelById, getLevelDifficultyProfile, computeStars, and formatTime work cleanly', () => {
  assert.equal(getLevelById(1).name, 'Valley Sprint');
  assert.equal(getLevelById(10).name, 'Valley Boss: Rift');
  assert.equal(getLevelById(11).map, 'forest');
  assert.equal(getLevelById(20).name, 'Omega Horizon (Final Boss)');
  assert.equal(getLevelById(999).id, 1);
  const p1 = getLevelDifficultyProfile(1);
  const p10 = getLevelDifficultyProfile(10);
  const p20 = getLevelDifficultyProfile(20);
  assert.ok(p10.gripScale < p1.gripScale);
  assert.ok(p20.mudDrag > p1.mudDrag);
  assert.ok(p1.goalText.length > 0 && p1.failRule.length > 0);
  const lv1 = getLevelById(1);
  assert.equal(computeStars(lv1, lv1.timeLimit * 0.55, 0.1), 3);
  assert.equal(computeStars(lv1, lv1.timeLimit * 0.20, 0.5), 2);
  assert.equal(computeStars(lv1, 5, 0.8), 1);
  assert.equal(formatTime(75.2), '1:16');
  assert.equal(formatTime(165), '2:45');
  assert.equal(formatTime(0), '0:00');
});

test('levels and Dense Forest map unlock strictly sequentially after Level 10', () => {
  if (TESTING_UNLOCK_ALL) {
    assert.equal(isMapUnlocked('valley', {}), true);
    assert.equal(isMapUnlocked('forest', {}), true);
    assert.equal(isLevelUnlocked(1, {}), true);
    assert.equal(isLevelUnlocked(20, {}), true);
    assert.equal(getHighestUnlockedLevel({}), 20);
    return;
  }
  assert.equal(isLevelUnlocked(1, {}), true);
  assert.equal(isLevelUnlocked(2, {}), false);
  assert.equal(isLevelUnlocked(10, {}), false);
  assert.equal(isLevelUnlocked(11, {}), false);
  assert.equal(isMapUnlocked('valley', {}), true);
  assert.equal(isMapUnlocked('forest', {}), false);
  assert.equal(getHighestUnlockedLevel({}), 1);

  const after9 = {};
  for (let id = 1; id <= 9; id++) after9[id] = { stars: 2, bestTime: 120 };
  assert.equal(isLevelUnlocked(10, after9), true);
  assert.equal(isMapUnlocked('forest', after9), false);
  assert.equal(isLevelUnlocked(11, after9), false);

  const after10 = { ...after9, 10: { stars: 3, bestTime: 260 } };
  assert.equal(isMapUnlocked('forest', after10), true);
  assert.equal(isLevelUnlocked(11, after10), true);
  assert.equal(isLevelUnlocked(12, after10), false);
  assert.equal(getHighestUnlockedLevel(after10), 11);
});

test('sanitizeCheckpointPositions clears checkpoints and anomalies from obstacles', () => {
  const sampleLevels = [
    {
      id: 1,
      checkpoints: [
        { x: 10, z: 20, label: 'On House' },
        { x: 80, z: 80, label: 'Already Clear' },
      ],
      anomalies: {
        crystals: [{ x: 10, z: 20, bonusSec: 6 }],
        speedRings: [{ x: 10, z: 20, radius: 6, boost: 1.3 }],
        portals: [{ x: 10, z: 20, toX: 10, toZ: 20, radius: 7 }],
        mirages: [{ x: 10, z: 20, forCp: 1 }],
      },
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
    assert.ok(Math.hypot(cp0.x - o.x, cp0.z - o.z) >= o.r + 6.49);
  }
  assert.equal(sampleLevels[0].checkpoints[1].x, 80);
  const c0 = sampleLevels[0].anomalies.crystals[0];
  assert.ok(Math.hypot(c0.x - 10, c0.z - 20) >= 4.5 + 3.0);
});
