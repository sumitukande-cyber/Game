import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LOD_NEAR,
  LOD_MID,
  LOD_HIDDEN,
  computePredictiveFocus,
  groupItemsIntoChunks,
  classifyChunkLod,
  stepStreamingBudget,
  computeAtmosphericFog,
} from './worldStreamer.js';

test('computePredictiveFocus projects ahead along velocity vector when moving fast', () => {
  const f = computePredictiveFocus(0, 0, 20, 0, 0, 1.5, 45);
  assert.ok(f.x > 25, 'focus should shift strongly along +X velocity');
  assert.ok(Math.abs(f.z) < 0.01, 'z drift should remain zero');
});

test('computePredictiveFocus falls back to heading direction when nearly stationary', () => {
  const f = computePredictiveFocus(10, 20, 0, 0, 0, 1.5, 45);
  assert.ok(Math.abs(f.x - 10) < 0.01);
  assert.ok(f.z < 20, 'heading 0 points toward -Z');
});

test('groupItemsIntoChunks groups nearby items and tracks vertical bounds', () => {
  const items = [
    { x: 10, z: 10, h: 2 },
    { x: 25, z: 20, h: 9 },
    { x: 180, z: 15, h: 4 },
  ];
  const chunks = groupItemsIntoChunks(items, 80);
  assert.equal(chunks.length, 2);
  const c0 = chunks.find((c) => c.gx === 0);
  assert.equal(c0.items.length, 2);
  assert.equal(c0.minY, 2);
  assert.equal(c0.maxY, 9);
});

test('classifyChunkLod applies hysteresis and frustum culling cleanly', () => {
  // Right outside nearDist (96), already in LOD_NEAR stays NEAR due to hysteresis (10)
  const stayNear = classifyChunkLod({
    cx: 102, cz: 0, camX: 0, camZ: 0, focusX: 0, focusZ: 0,
    nearDist: 96, midDist: 170, prevLod: LOD_NEAR, hysteresis: 10, inFrustum: true,
  });
  assert.equal(stayNear, LOD_NEAR);

  // Coming from LOD_HIDDEN at 102 enters LOD_MID, not LOD_NEAR
  const enterMid = classifyChunkLod({
    cx: 102, cz: 0, camX: 0, camZ: 0, focusX: 0, focusZ: 0,
    nearDist: 96, midDist: 170, prevLod: LOD_HIDDEN, hysteresis: 10, inFrustum: true,
  });
  assert.equal(enterMid, LOD_MID);

  // Far chunk behind camera (not in frustum) is culled immediately
  const behind = classifyChunkLod({
    cx: 120, cz: 0, camX: 0, camZ: 0, focusX: 0, focusZ: 0,
    nearDist: 96, midDist: 170, prevLod: LOD_MID, inFrustum: false,
  });
  assert.equal(behind, LOD_HIDDEN);
});

test('stepStreamingBudget caps transitions per frame and prioritizes closest chunks', () => {
  const chunks = [
    { lod: LOD_HIDDEN },
    { lod: LOD_HIDDEN },
    { lod: LOD_HIDDEN },
    { lod: LOD_HIDDEN },
  ];
  const targets = [
    { lod: LOD_MID, dist: 140 },
    { lod: LOD_NEAR, dist: 20 },
    { lod: LOD_MID, dist: 90 },
    { lod: LOD_NEAR, dist: 45 },
  ];
  const n = stepStreamingBudget(chunks, targets, 2);
  assert.equal(n, 2);
  assert.equal(chunks[1].lod, LOD_NEAR); // closest updated
  assert.equal(chunks[3].lod, LOD_NEAR); // 2nd closest updated
  assert.equal(chunks[0].lod, LOD_HIDDEN); // deferred
  assert.equal(chunks[2].lod, LOD_HIDDEN); // deferred
});

test('computeAtmosphericFog tightens mist over rivers and brightens alpine peaks', () => {
  const valley = computeAtmosphericFog({ baseNear: 44, baseFar: 170, altitude: 2, riverDist: 4 });
  const clearMid = computeAtmosphericFog({ baseNear: 44, baseFar: 170, altitude: 10, riverDist: 200 });
  const peak = computeAtmosphericFog({ baseNear: 44, baseFar: 170, altitude: 36, riverDist: 200 });

  assert.ok(valley.far < clearMid.far, 'river mist should pull fog horizon closer');
  assert.ok(valley.mistOpacity > clearMid.mistOpacity, 'valley mist should be thicker');
  assert.ok(peak.b > clearMid.b, 'high alpine fog should shift subtly cooler/brighter');
});
