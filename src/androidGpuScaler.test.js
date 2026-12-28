import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGpuScalerState,
  getGpuTierSettings,
  stepGpuScaler,
} from './androidGpuScaler.js';

test('starts at requested tier with bounded DPR and valid shader knobs', () => {
  const s = createGpuScalerState({ baseDpr: 1.25, minDpr: 0.75, startTier: 2 });
  const cfg = getGpuTierSettings(s);
  assert.equal(cfg.name, 'high');
  assert.equal(cfg.dpr, 1.25);
  assert.equal(cfg.blurSamples, 10);
  assert.equal(cfg.bloomEnabled, true);
  assert.equal(cfg.waterReflEvery, 1);
});

test('sustained slow mobile frames step down smoothly from high -> balanced -> eco', () => {
  const s = createGpuScalerState({ baseDpr: 1.25, minDpr: 0.75, startTier: 2 });
  for (let i = 0; i < 90; i++) {
    stepGpuScaler(s, 36); // 90 * 36ms = 3.24s -> passes 1.5s startup cooldown once
  }
  assert.equal(s.tier, 1);
  assert.equal(getGpuTierSettings(s).bloomEnabled, true);
  assert.equal(getGpuTierSettings(s).waterReflEvery, 2);

  for (let i = 0; i < 80; i++) {
    stepGpuScaler(s, 36); // +2.88s -> passes 2.5s step cooldown to eco
  }
  assert.equal(s.tier, 0);
  const eco = getGpuTierSettings(s);
  assert.equal(eco.name, 'eco');
  assert.ok(eco.dpr >= 0.75 && eco.dpr < 1.25);
  assert.equal(eco.blurSamples, 4);
  assert.equal(eco.bloomEnabled, false);
  assert.equal(eco.waterReflEvery, 0);
});

test('single GC spike does NOT cause quality thrashing', () => {
  const s = createGpuScalerState({ baseDpr: 1.25, minDpr: 0.75, startTier: 2 });
  for (let i = 0; i < 90; i++) {
    stepGpuScaler(s, 14);
  }
  // Inject a single 110ms hiccup
  const res = stepGpuScaler(s, 110);
  assert.equal(s.tier, 2);
  assert.equal(res.changed, false);
});

test('sustained fast frames promote back up safely to high tier', () => {
  const s = createGpuScalerState({ baseDpr: 1.25, minDpr: 0.75, startTier: 0 });
  for (let i = 0; i < 800; i++) {
    stepGpuScaler(s, 12.5); // 80 FPS headroom
  }
  assert.equal(s.tier, 2);
  assert.equal(getGpuTierSettings(s).name, 'high');
});
