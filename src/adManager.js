import { ADMOB_CONFIG } from './adConfig.js';

export function createAdGateState(nowMs = 0) {
  return {
    racesSinceLastInterstitial: 0,
    lastInterstitialShownAt: nowMs,
    interstitialReady: false,
    bannerVisible: false,
  };
}

export function shouldShowInterstitial(state, nowMs, config = ADMOB_CONFIG) {
  if (!state || !state.interstitialReady) return false;
  const minRaces = Number.isFinite(config?.minRacesBetweenInterstitials)
    ? config.minRacesBetweenInterstitials
    : 2;
  const cooldown = Number.isFinite(config?.interstitialCooldownMs)
    ? config.interstitialCooldownMs
    : 90_000;
  if (state.racesSinceLastInterstitial < minRaces) return false;
  if (nowMs - state.lastInterstitialShownAt < cooldown) return false;
  return true;
}

function getNativeAdMob() {
  if (typeof window === 'undefined') return null;
  const cap = window.Capacitor;
  if (!cap) return null;
  const isNative = typeof cap.isNativePlatform === 'function' ? cap.isNativePlatform() : false;
  if (!isNative) return null;
  const plugin = cap.Plugins && cap.Plugins.AdMob;
  return plugin || null;
}

export function createAdManager({ onPauseAudio, onResumeAudio } = {}) {
  const gate = createAdGateState(0);
  let initialized = false;
  let preparing = false;
  let showing = false;
  let bannerBusy = false;
  let pendingAfterShow = null;

  function setBannerBodyClass(active) {
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.toggle('ad-banner-active', Boolean(active));
    }
  }

  function finishPending() {
    if (!showing) return;
    showing = false;
    if (typeof onResumeAudio === 'function') {
      try { onResumeAudio(); } catch { /* ignore */ }
    }
    const cb = pendingAfterShow;
    pendingAfterShow = null;
    if (typeof cb === 'function') cb();
    void prepareInterstitial();
  }

  async function prepareInterstitial() {
    const admob = getNativeAdMob();
    if (!admob || !initialized || preparing || gate.interstitialReady) return false;
    preparing = true;
    try {
      await admob.prepareInterstitial({
        adId: ADMOB_CONFIG.interstitialAdUnitId,
        isTesting: false,
      });
      gate.interstitialReady = true;
      return true;
    } catch {
      gate.interstitialReady = false;
      return false;
    } finally {
      preparing = false;
    }
  }

  async function init() {
    const admob = getNativeAdMob();
    if (!admob || initialized) return false;
    try {
      await admob.initialize({
        initializeForTesting: false,
      });
      if (typeof admob.addListener === 'function') {
        admob.addListener('interstitialAdLoaded', () => {
          gate.interstitialReady = true;
        });
        admob.addListener('interstitialAdFailedToLoad', () => {
          gate.interstitialReady = false;
        });
        admob.addListener('interstitialAdDismissed', () => {
          gate.interstitialReady = false;
          finishPending();
        });
        admob.addListener('interstitialAdFailedToShow', () => {
          gate.interstitialReady = false;
          finishPending();
        });
      }
      initialized = true;
      void prepareInterstitial();
      return true;
    } catch {
      return false;
    }
  }

  async function showMenuBanner() {
    const admob = getNativeAdMob();
    if (!admob || !initialized || gate.bannerVisible || bannerBusy) return false;
    bannerBusy = true;
    try {
      await admob.showBanner({
        adId: ADMOB_CONFIG.bannerAdUnitId,
        adSize: 'ADAPTIVE_BANNER',
        position: 'BOTTOM_CENTER',
        margin: 0,
        isTesting: false,
      });
      gate.bannerVisible = true;
      setBannerBodyClass(true);
      return true;
    } catch {
      return false;
    } finally {
      bannerBusy = false;
    }
  }

  async function hideMenuBanner() {
    const admob = getNativeAdMob();
    setBannerBodyClass(false);
    if (!admob || !gate.bannerVisible || bannerBusy) {
      gate.bannerVisible = false;
      return false;
    }
    bannerBusy = true;
    try {
      if (typeof admob.removeBanner === 'function') {
        await admob.removeBanner();
      } else if (typeof admob.hideBanner === 'function') {
        await admob.hideBanner();
      }
      gate.bannerVisible = false;
      return true;
    } catch {
      gate.bannerVisible = false;
      return false;
    } finally {
      bannerBusy = false;
    }
  }

  function recordRaceEnded() {
    gate.racesSinceLastInterstitial += 1;
  }

  async function maybeShowInterstitial(afterFn) {
    const admob = getNativeAdMob();
    const now = Date.now();
    if (!admob || !initialized || showing || !shouldShowInterstitial(gate, now, ADMOB_CONFIG)) {
      if (typeof afterFn === 'function') afterFn();
      void prepareInterstitial();
      return false;
    }

    showing = true;
    gate.interstitialReady = false;
    gate.racesSinceLastInterstitial = 0;
    gate.lastInterstitialShownAt = now;
    pendingAfterShow = afterFn || null;
    if (typeof onPauseAudio === 'function') {
      try { onPauseAudio(); } catch { /* ignore */ }
    }
    try {
      await admob.showInterstitial();
      // Safety fallback if native dismissed event doesn't fire within 45s
      setTimeout(() => finishPending(), 45_000);
      return true;
    } catch {
      finishPending();
      return false;
    }
  }

  return {
    init,
    showMenuBanner,
    hideMenuBanner,
    recordRaceEnded,
    maybeShowInterstitial,
  };
}
