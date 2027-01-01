// Public Google AdMob identifiers for Kashmir Rally (com.kashmirrally.game).
// Note: AdMob App ID and Ad Unit IDs are public client SDK identifiers, not secrets.
export const ADMOB_CONFIG = Object.freeze({
  publisherId: 'pub-7725369429955827',
  appId: 'ca-app-pub-7725369429955827~1624537739',
  bannerAdUnitId: 'ca-app-pub-7725369429955827/7314690561',
  interstitialAdUnitId: 'ca-app-pub-7725369429955827/9255615749',
  // Policy-friendly frequency caps (keeps racing uninterrupted)
  minRacesBetweenInterstitials: 2,
  interstitialCooldownMs: 90_000,
});
