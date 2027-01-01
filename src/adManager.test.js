import test from 'node:test';
import assert from 'node:assert/strict';
import { ADMOB_CONFIG } from './adConfig.js';
import { createAdGateState, shouldShowInterstitial, createAdManager } from './adManager.js';

test('ADMOB_CONFIG contains valid AdMob App ID and Ad Unit IDs', () => {
  assert.match(ADMOB_CONFIG.appId, /^ca-app-pub-\d+~\d+$/);
  assert.match(ADMOB_CONFIG.bannerAdUnitId, /^ca-app-pub-\d+\/\d+$/);
  assert.match(ADMOB_CONFIG.interstitialAdUnitId, /^ca-app-pub-\d+\/\d+$/);
  assert.equal(ADMOB_CONFIG.appId, 'ca-app-pub-7725369429955827~1624537739');
  assert.equal(ADMOB_CONFIG.bannerAdUnitId, 'ca-app-pub-7725369429955827/7314690561');
  assert.equal(ADMOB_CONFIG.interstitialAdUnitId, 'ca-app-pub-7725369429955827/9255615749');
});

test('shouldShowInterstitial enforces ready flag, race count, and cooldown', () => {
  const s = createAdGateState(0);
  // Not ready yet
  assert.equal(shouldShowInterstitial(s, 120_000), false);
  // Ready but only 1 race ended
  s.interstitialReady = true;
  s.racesSinceLastInterstitial = 1;
  assert.equal(shouldShowInterstitial(s, 120_000), false);
  // 2 races ended but still inside cooldown
  s.racesSinceLastInterstitial = 2;
  s.lastInterstitialShownAt = 100_000;
  assert.equal(shouldShowInterstitial(s, 150_000), false);
  // 2 races ended AND cooldown elapsed
  assert.equal(shouldShowInterstitial(s, 200_000), true);
});

test('createAdManager safely runs callback immediately on non-native web runtime', async () => {
  const mgr = createAdManager();
  assert.equal(await mgr.init(), false);
  assert.equal(await mgr.showMenuBanner(), false);
  assert.equal(await mgr.hideMenuBanner(), false);
  let ran = false;
  mgr.recordRaceEnded();
  mgr.recordRaceEnded();
  await mgr.maybeShowInterstitial(() => { ran = true; });
  assert.equal(ran, true);
});
