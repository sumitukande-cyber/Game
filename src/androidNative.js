/**
 * Native Android (Capacitor + Android WebView) Runtime Integration for Kashmir Rally.
 *
 * Handles:
 *  - Native Capacitor platform detection & Android WebView identification
 *  - Immersive landscape orientation lock + fullscreen request on first user interaction
 *  - Hardware Back Button navigation (in-race -> return to 3D lobby / close modal -> exit app)
 *  - Android app lifecycle pause/resume hooks (clean audio mute & delta-time reset)
 *  - Screen Wake Lock fallback alongside native FLAG_KEEP_SCREEN_ON
 */

export function isAndroidRuntime(win = typeof window !== 'undefined' ? window : null) {
  if (!win) return false;
  if (win.Capacitor?.isNativePlatform?.()) return true;
  const ua = win.navigator?.userAgent || '';
  return /Android/i.test(ua);
}

export function isCapacitorNative(win = typeof window !== 'undefined' ? window : null) {
  return Boolean(win && win.Capacitor && (win.Capacitor.isNativePlatform?.() || win.Capacitor.platform === 'android'));
}

/**
 * Pure Back-Button state router (unit-tested for deterministic Android navigation).
 * @returns {'close-overlay' | 'exit-race' | 'exit-app'}
 */
export function resolveAndroidBackAction({ overlayOpen = false, inRace = false } = {}) {
  if (overlayOpen) return 'close-overlay';
  if (inRace) return 'exit-race';
  return 'exit-app';
}

export function initAndroidNative({
  onPause,
  onResume,
  getNavState,
  onCloseOverlay,
  onExitRace,
} = {}) {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { isNative: false, dispose: () => {} };
  }

  const isNative = isCapacitorNative(window);
  const isAndroid = isAndroidRuntime(window);
  let wakeLock = null;
  let disposed = false;

  async function requestWakeLock() {
    if (disposed || document.hidden) return;
    try {
      if (navigator.wakeLock?.request && !wakeLock) {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener?.('release', () => { wakeLock = null; });
      }
    } catch (_) {
      // Safe fallback: native MainActivity also holds FLAG_KEEP_SCREEN_ON
    }
  }

  function releaseWakeLock() {
    try {
      if (wakeLock?.release) wakeLock.release();
    } catch (_) {}
    wakeLock = null;
  }

  function ensureLandscapeAndImmersive() {
    if (!isAndroid || disposed) return;
    try {
      if (screen.orientation?.lock) {
        Promise.resolve(screen.orientation.lock('landscape')).catch(() => {});
      }
    } catch (_) {}
    if (!isNative && !document.fullscreenElement && document.documentElement?.requestFullscreen) {
      try {
        Promise.resolve(document.documentElement.requestFullscreen({ navigationUI: 'hide' })).catch(() => {});
      } catch (_) {}
    }
    requestWakeLock();
  }

  const onFirstGesture = () => {
    ensureLandscapeAndImmersive();
    window.removeEventListener('pointerdown', onFirstGesture);
    window.removeEventListener('touchstart', onFirstGesture);
  };
  window.addEventListener('pointerdown', onFirstGesture, { passive: true });
  window.addEventListener('touchstart', onFirstGesture, { passive: true });

  const handleVisibility = () => {
    if (document.hidden) {
      releaseWakeLock();
      onPause?.();
    } else {
      requestWakeLock();
      onResume?.();
    }
  };
  const handleBlur = () => onPause?.();
  const handleFocus = () => {
    if (!document.hidden) {
      requestWakeLock();
      onResume?.();
    }
  };

  document.addEventListener('visibilitychange', handleVisibility);
  window.addEventListener('blur', handleBlur);
  window.addEventListener('focus', handleFocus);

  const capPlugins = window.Capacitor?.Plugins || {};
  const appPlugin = capPlugins.App;
  const statusBarPlugin = capPlugins.StatusBar;

  if (statusBarPlugin?.hide) {
    Promise.resolve(statusBarPlugin.hide()).catch(() => {});
  }

  let capAppStateHandle = null;
  let capBackHandle = null;

  if (appPlugin?.addListener) {
    try {
      capAppStateHandle = appPlugin.addListener('appStateChange', ({ isActive }) => {
        if (isActive) {
          requestWakeLock();
          onResume?.();
        } else {
          releaseWakeLock();
          onPause?.();
        }
      });
      capBackHandle = appPlugin.addListener('backButton', () => {
        const nav = getNavState ? getNavState() : {};
        const action = resolveAndroidBackAction(nav);
        if (action === 'close-overlay') onCloseOverlay?.();
        else if (action === 'exit-race') onExitRace?.();
        else if (appPlugin.exitApp) appPlugin.exitApp();
      });
    } catch (_) {}
  }

  return {
    isNative,
    isAndroid,
    ensureLandscapeAndImmersive,
    dispose() {
      disposed = true;
      releaseWakeLock();
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('touchstart', onFirstGesture);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('focus', handleFocus);
      Promise.resolve(capAppStateHandle).then((h) => h?.remove?.()).catch(() => {});
      Promise.resolve(capBackHandle).then((h) => h?.remove?.()).catch(() => {});
    },
  };
}
