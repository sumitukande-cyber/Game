import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, getLevelDifficultyProfile } from './levels.js';
import {
  createRng,
  roadSculptDelta,
  computeCuratedPlacements,
  buildLevelCourseSpec,
} from './levelCourse.js';

function makeDummyCurves(centerPoints) {
  return centerPoints.map((pts) => {
    const out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      for (let s = 0; s < 30; s++) {
        const t = s / 30;
        out.push({ x: ax + (bx - ax) * t, z: az + (bz - az) * t });
      }
    }
    return out;
  });
}

test('createRng produces deterministic sequences per seed', () => {
  const a = createRng(42);
  const b = createRng(42);
  const c = createRng(43);
  const seqA = Array.from({ length: 8 }, () => a());
  const seqB = Array.from({ length: 8 }, () => b());
  const seqC = Array.from({ length: 8 }, () => c());
  assert.deepEqual(seqA, seqB);
  assert.notDeepEqual(seqA, seqC);
});

test('roadSculptDelta sculpts crests and whoops only near designed features', () => {
  assert.ok(roadSculptDelta(170, -28, 'valley') > 1.2, 'Valley east crest produces jump rise');
  assert.equal(roadSculptDelta(0, 0, 'valley'), 0, 'Non-feature coords stay unperturbed');
  assert.ok(roadSculptDelta(14, 34, 'forest') > 1.0, 'Forest avenue crest produces jump rise');
});

test('computeCuratedPlacements produces deterministic clustered coordinates within bounds', () => {
  const p1 = computeCuratedPlacements({
    count: 60,
    seed: 901,
    bounds: [-200, 200, -200, 200],
    clusters: [{ x: 40, z: -40, r: 30 }, { x: -80, z: 60, r: 25 }],
  });
  const p2 = computeCuratedPlacements({
    count: 60,
    seed: 901,
    bounds: [-200, 200, -200, 200],
    clusters: [{ x: 40, z: -40, r: 30 }, { x: -80, z: 60, r: 25 }],
  });
  assert.deepEqual(p1, p2);
  assert.equal(p1.length, 60);
  for (const item of p1) {
    assert.ok(item.x >= -200 && item.x <= 200 && item.z >= -200 && item.z <= 200);
    assert.ok(item.sW > 0 && item.sH > 0);
  }
});

test('buildLevelCourseSpec generates distinct escalating hazards and keeps spawn/checkpoints clear for all 20 levels', () => {
  const valleyCurves = makeDummyCurves([
    [[0, 128], [72, 122], [148, 86], [182, 12], [158, -74], [88, -112], [0, -138], [-86, -104], [-152, 74], [0, 128]],
    [[0, 128], [4, 78], [6, 30], [10, -28], [18, -88], [0, -138]],
    [[0, 128], [44, 146], [102, 166], [198, 136], [232, 72], [148, 86]],
    [[158, -74], [194, -124], [186, -184], [132, -248], [72, -238], [18, -196], [0, -138]],
    [[-86, 124], [-134, 178], [-144, 242], [-206, 206], [-224, 128], [-152, 74]],
    [[-152, 74], [-238, 56], [-250, -18], [-212, -108], [-124, -148], [-86, -104]],
  ]);
  const forestCurves = makeDummyCurves([
    [[0, 166], [16, 112], [22, 54], [8, -2], [-10, -42], [-24, -92], [-44, -152]],
    [[0, 166], [-68, 152], [-116, 98], [-118, 22], [-78, -32], [-10, -42]],
    [[0, 166], [74, 148], [132, 92], [138, 22], [92, -18], [38, -32], [-10, -42]],
    [[-44, -152], [34, -168], [124, -146], [186, -86], [204, 10], [178, 116], [108, 188], [10, 214], [-98, 194], [-178, 128], [-212, 22], [-206, -90], [-144, -162], [-44, -152]],
  ]);

  let valleyLv1Count = 0;
  let valleyLv10Count = 0;
  let forestLv11Count = 0;
  let forestLv20Count = 0;

  for (const lv of LEVELS) {
    const curves = lv.map === 'forest' ? forestCurves : valleyCurves;
    const spec = buildLevelCourseSpec(lv, curves, () => 2.5, -1.3);
    const prof = getLevelDifficultyProfile(lv);
    assert.equal(spec.levelId, lv.id);
    assert.equal(spec.hazardLevel, prof.hazardLevel);
    assert.ok(spec.hazards.length >= 2, `Level ${lv.id} must have stage hazards`);

    if (lv.id === 1) valleyLv1Count = spec.hazards.length;
    if (lv.id === 10) valleyLv10Count = spec.hazards.length;
    if (lv.id === 11) forestLv11Count = spec.hazards.length;
    if (lv.id === 20) forestLv20Count = spec.hazards.length;

    for (const h of spec.hazards) {
      assert.ok(Math.hypot(h.x - lv.spawn.x, h.z - lv.spawn.z) >= 16, `Lv ${lv.id} hazard clear of spawn`);
      for (const cp of lv.checkpoints) {
        assert.ok(Math.hypot(h.x - cp.x, h.z - cp.z) >= 12, `Lv ${lv.id} hazard clear of CP ${cp.label}`);
      }
    }
  }

  assert.ok(valleyLv10Count > valleyLv1Count, `Valley Lv10 (${valleyLv10Count}) has more hazards than Lv1 (${valleyLv1Count})`);
  assert.ok(forestLv20Count > forestLv11Count, `Forest Lv20 (${forestLv20Count}) has more hazards than Lv11 (${forestLv11Count})`);
});
