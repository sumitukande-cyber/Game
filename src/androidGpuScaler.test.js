import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGpuScalerState,
  getGpuTierSettings,
  stepGpuScaler,
  computeRenderResolution,
} from './androidGpuScaler.js';
import { resolveAndroidBackAction } from './androidNative.js';

test('starts at requested tier with bounded DPR, 480p-720p targetHeight, and valid shader knobs', () => {
  const s = createGpuScalerState({ baseDpr: 1.25, minDpr: 0.75, startTier: 2 });
  const cfg = getGpuTierSettings(s);
  assert.equal(cfg.name, 'high');
  assert.equal(cfg.dpr, 1.25);
  assert.equal(cfg.targetHeight, 720);
  assert.equal(cfg.blurSamples, 8);
  assert.equal(cfg.bloomEnabled, true);
  assert.equal(cfg.waterReflEvery, 2);
});

test('computeRenderResolution caps 4K and QHD Android displays to 480p-720p with even pixel sizes', () => {
  const hd = computeRenderResolution(1920, 1080, { dpr: 2, maxHeight: 720 });
  assert.equal(hd.h, 720);
  assert.equal(hd.w, 1280);
  assert.equal(hd.w % 2, 0);
  assert.equal(hd.h % 2, 0);

  const sd = computeRenderResolution(915, 412, { dpr: 3, maxHeight: 480 });
  assert.equal(sd.h, 480);
  assert.ok(sd.w >= 1060 && sd.w <= 1070);
  assert.equal(sd.w % 2, 0);
});

test('sustained slow mobile frames step down smoothly from high -> balanced -> eco', () => {
  const s = createGpuScalerState({ baseDpr: 1.25, minDpr: 0.75, startTier: 2 });
  for (let i = 0; i < 90; i++) {
    stepGpuScaler(s, 36);
  }
  assert.equal(s.tier, 1);
  assert.equal(getGpuTierSettings(s).targetHeight, 576);
  assert.equal(getGpuTierSettings(s).bloomEnabled, true);
  assert.equal(getGpuTierSettings(s).waterReflEvery, 3);

  for (let i = 0; i < 80; i++) {
    stepGpuScaler(s, 36);
  }
  assert.equal(s.tier, 0);
  const eco = getGpuTierSettings(s);
  assert.equal(eco.name, 'eco');
  assert.equal(eco.targetHeight, 480);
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
  const res = stepGpuScaler(s, 110);
  assert.equal(s.tier, 2);
  assert.equal(res.changed, false);
});

test('sustained fast frames promote back up safely to high tier', () => {
  const s = createGpuScalerState({ baseDpr: 1.25, minDpr: 0.75, startTier: 0 });
  for (let i = 0; i < 800; i++) {
    stepGpuScaler(s, 12.5);
  }
  assert.equal(s.tier, 2);
  assert.equal(getGpuTierSettings(s).name, 'high');
});

test('maxTier caps mobile gaming/turbo mode below high tier to prevent thermal overload', () => {
  const s = createGpuScalerState({ baseDpr: 1.15, minDpr: 0.75, startTier: 0, maxTier: 1 });
  for (let i = 0; i < 800; i++) {
    stepGpuScaler(s, 8.3);
  }
  assert.equal(s.tier, 1);
  assert.equal(getGpuTierSettings(s).name, 'balanced');
});

test('resolveAndroidBackAction prioritizes closing overlays, then returning to lobby, then exiting app', () => {
  assert.equal(resolveAndroidBackAction({ overlayOpen: true, inRace: true }), 'close-overlay');
  assert.equal(resolveAndroidBackAction({ overlayOpen: false, inRace: true }), 'exit-race');
  assert.equal(resolveAndroidBackAction({ overlayOpen: false, inRace: false }), 'exit-app');
});
