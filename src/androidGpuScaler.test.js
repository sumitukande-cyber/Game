import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGpuScalerState,
  getGpuTierSettings,
  stepGpuScaler,
  resetGpuScaler,
  resolveTargetFrameMs,
  checkFramePacing,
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

test('resolveTargetFrameMs enforces even 60 FPS gameplay cap on desktop and mobile, and 30 FPS in lobby', () => {
  assert.equal(resolveTargetFrameMs({ isSoftwareGl: true, isMobile: false, inLobby: false }), 0);
  assert.ok(Math.abs(resolveTargetFrameMs({ isSoftwareGl: false, isMobile: false, inLobby: false }) - 1000 / 60) < 0.01);
  assert.ok(Math.abs(resolveTargetFrameMs({ isSoftwareGl: false, isMobile: true, inLobby: false }) - 1000 / 60) < 0.01);
  assert.ok(Math.abs(resolveTargetFrameMs({ isSoftwareGl: false, isMobile: false, inLobby: true }) - 1000 / 30) < 0.01);
  assert.ok(Math.abs(resolveTargetFrameMs({ isSoftwareGl: false, isMobile: true, inLobby: true }) - 1000 / 30) < 0.01);
});

test('checkFramePacing holds ~60 FPS on 60 Hz, 144 Hz, and 240 Hz monitors without dropping to 48 FPS or bursting', () => {
  const target = 1000 / 60;
  for (const hz of [60, 120, 144, 240]) {
    const step = 1000 / hz;
    let nextDue = 0;
    let rendered = 0;
    for (let t = 0; t < 2000; t += step) {
      const p = checkFramePacing(t, nextDue, target, 1.5);
      nextDue = p.nextDueMs;
      if (p.render) rendered++;
    }
    const fps = rendered / 2;
    assert.ok(fps >= 58 && fps <= 62, `expected ~60 FPS on ${hz} Hz display, got ${fps}`);
  }
  // Tab-switch gap snaps forward instead of triggering burst catch-up frames
  const afterTab = checkFramePacing(5000, 100, target, 1.5);
  assert.equal(afterTab.render, true);
  assert.ok(afterTab.nextDueMs >= 5000);
});

test('stepGpuScaler does NOT misread an intentional 30 FPS cap as a slow device', () => {
  const s = createGpuScalerState({ baseDpr: 1.0, minDpr: 0.72, startTier: 2 });
  for (let i = 0; i < 180; i++) {
    stepGpuScaler(s, 33.4, { targetFrameMs: 1000 / 30, workMs: 8 });
  }
  assert.equal(s.tier, 2, 'capped 30 FPS frames hitting budget must not downgrade quality');

  // If frames genuinely miss the 30 FPS cap (45 ms), quality still steps down
  for (let i = 0; i < 180; i++) {
    stepGpuScaler(s, 45.0, { targetFrameMs: 1000 / 30, workMs: 32 });
  }
  assert.ok(s.tier < 2, 'genuinely slow frames missing 30 FPS cap should still downgrade');
});

test('resetGpuScaler clears stale EMA and skip option ignores paused/lobby frames', () => {
  const s = createGpuScalerState({ baseDpr: 1.0, minDpr: 0.72, startTier: 2 });
  stepGpuScaler(s, 40, { skip: true });
  assert.equal(s.sampleCount, 0);
  for (let i = 0; i < 10; i++) stepGpuScaler(s, 40);
  assert.ok(s.emaMs > 24);
  resetGpuScaler(s, 2.0);
  assert.equal(s.sampleCount, 0);
  assert.equal(s.emaMs, 16.67);
  assert.equal(s.cooldownSec, 2.0);
});


test('resolveTargetFrameMs supports 60/90/120 FPS gameplay caps and falls back safely to 60', () => {
  assert.ok(Math.abs(resolveTargetFrameMs({ maxFps: 60 }) - 1000 / 60) < 0.01);
  assert.ok(Math.abs(resolveTargetFrameMs({ maxFps: 90 }) - 1000 / 90) < 0.01);
  assert.ok(Math.abs(resolveTargetFrameMs({ maxFps: 120 }) - 1000 / 120) < 0.01);
  assert.ok(Math.abs(resolveTargetFrameMs({ maxFps: 999 }) - 1000 / 60) < 0.01);
  assert.ok(Math.abs(resolveTargetFrameMs({ inLobby: true, maxFps: 120 }) - 1000 / 30) < 0.01);
});
