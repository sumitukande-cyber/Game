const VALID_VEHICLES = ['jeep', 'pickup', 'flagship', 'buggy'];
const VALID_RIMS = ['stock', 'matte', 'gold', 'crimson'];
const VALID_SPOILERS = ['none', 'trail', 'rally'];
const VALID_LIFTS = ['stock', 'trail2', 'exp4'];
const VALID_PROVIDERS = ['google.com', 'facebook.com', 'other'];
const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

export function isValidFirebaseId(id) {
  return typeof id === 'string' && VALID_ID_RE.test(id);
}

export function isSafeHttpsUrl(url) {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.length > 512) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function detectProviderId(user) {
  const providers = Array.isArray(user?.providerData) ? user.providerData : [];
  for (const p of providers) {
    if (p?.providerId === 'google.com') return 'google.com';
    if (p?.providerId === 'facebook.com') return 'facebook.com';
  }
  return 'other';
}

export function providerDisplayName(providerId) {
  if (providerId === 'google.com') return 'Google';
  if (providerId === 'facebook.com') return 'Facebook';
  return 'Account';
}

export function sanitizeProfilePayload(user) {
  const uid = String(user?.uid || '').trim();
  if (!isValidFirebaseId(uid)) {
    throw new Error('Invalid user identifier');
  }
  const rawName = String(user?.displayName || user?.email?.split('@')[0] || 'Rally Driver').trim();
  const displayName = (rawName || 'Rally Driver').slice(0, 80);
  const email = typeof user?.email === 'string' ? user.email.trim().slice(0, 160) : '';
  const photoURL = isSafeHttpsUrl(user?.photoURL) ? user.photoURL.trim().slice(0, 512) : '';
  const detected = detectProviderId(user);
  const provider = VALID_PROVIDERS.includes(detected) ? detected : 'other';
  return { uid, displayName, email, photoURL, provider };
}

function clampInt(val, min, max) {
  const n = Math.floor(Number(val));
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function clampNum(val, min, max) {
  const n = Number(val);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function sanitizeOwnedList(input, allowlist, defaultItem) {
  const set = new Set([defaultItem]);
  if (Array.isArray(input)) {
    for (const item of input) {
      if (allowlist.includes(item)) set.add(item);
    }
  }
  return Array.from(set).slice(0, 8);
}

export function sanitizeSavePayload(ownerId, input) {
  const uid = String(ownerId || '').trim();
  if (!isValidFirebaseId(uid)) {
    throw new Error('Invalid save owner identifier');
  }
  const src = input && typeof input === 'object' ? input : {};
  const g = src.garageState && typeof src.garageState === 'object' ? src.garageState : src;

  const wallet = clampInt(g.wallet ?? src.wallet ?? 0, 0, 100000000);
  const rawVeh = src.activeVehicleId;
  const activeVehicleId = VALID_VEHICLES.includes(rawVeh) ? rawVeh : 'jeep';
  const odometerKm = Number(clampNum(src.odometerKm ?? 0, 0, 10000000).toFixed(3));

  const ownedVehSet = new Set(['jeep', 'pickup', 'flagship']);
  if (Array.isArray(g.ownedVehicles)) {
    for (const v of g.ownedVehicles) {
      if (VALID_VEHICLES.includes(v)) ownedVehSet.add(v);
    }
  }
  const ownedVehicles = Array.from(ownedVehSet).slice(0, 4);

  const upgrades = {};
  for (const vid of VALID_VEHICLES) {
    const u = g.upgrades && g.upgrades[vid] && typeof g.upgrades[vid] === 'object' ? g.upgrades[vid] : {};
    upgrades[vid] = {
      engine: clampInt(u.engine, 0, 5),
      armor: clampInt(u.armor, 0, 5),
      suspension: clampInt(u.suspension, 0, 5),
      tires: clampInt(u.tires, 0, 5),
    };
  }

  const ownedVisuals = {
    rims: sanitizeOwnedList(g.ownedVisuals?.rims, VALID_RIMS, 'stock'),
    spoiler: sanitizeOwnedList(g.ownedVisuals?.spoiler, VALID_SPOILERS, 'none'),
    lift: sanitizeOwnedList(g.ownedVisuals?.lift, VALID_LIFTS, 'stock'),
  };

  const visuals = {};
  for (const vid of VALID_VEHICLES) {
    const vis = g.visuals && g.visuals[vid] && typeof g.visuals[vid] === 'object' ? g.visuals[vid] : {};
    visuals[vid] = {
      rims: ownedVisuals.rims.includes(vis.rims) ? vis.rims : 'stock',
      spoiler: ownedVisuals.spoiler.includes(vis.spoiler) ? vis.spoiler : 'none',
      lift: ownedVisuals.lift.includes(vis.lift) ? vis.lift : 'stock',
    };
  }

  const claimedMissions = {};
  if (g.claimedMissions && typeof g.claimedMissions === 'object') {
    for (const [k, v] of Object.entries(g.claimedMissions)) {
      if (Object.keys(claimedMissions).length >= 60) break;
      const safeKey = String(k).trim().slice(0, 48);
      if (v && safeKey && /^[a-zA-Z0-9_-]+$/.test(safeKey)) {
        claimedMissions[safeKey] = true;
      }
    }
  }

  const levelProgress = {};
  if (src.levelProgress && typeof src.levelProgress === 'object') {
    for (const [k, v] of Object.entries(src.levelProgress)) {
      if (Object.keys(levelProgress).length >= 30) break;
      const safeKey = String(k).trim();
      if (!/^\d{1,3}$/.test(safeKey) || !v || typeof v !== 'object') continue;
      levelProgress[safeKey] = {
        stars: clampInt(v.stars, 0, 3),
        bestTime: Number(clampNum(v.bestTime, 0, 86400).toFixed(2)),
      };
    }
  }

  return {
    ownerId: uid,
    wallet,
    activeVehicleId,
    odometerKm,
    ownedVehicles,
    upgrades,
    ownedVisuals,
    visuals,
    claimedMissions,
    levelProgress,
  };
}

export function mergeLocalAndCloudSave(localRaw, cloudRaw) {
  const local = sanitizeSavePayload('local', localRaw || {});
  if (!cloudRaw || typeof cloudRaw !== 'object') {
    return {
      garageState: {
        wallet: local.wallet,
        ownedVehicles: local.ownedVehicles,
        upgrades: local.upgrades,
        ownedVisuals: local.ownedVisuals,
        visuals: local.visuals,
        claimedMissions: local.claimedMissions,
      },
      activeVehicleId: local.activeVehicleId,
      odometerKm: local.odometerKm,
      levelProgress: local.levelProgress,
    };
  }
  const cloud = sanitizeSavePayload('cloud', cloudRaw);

  const ownedVehicles = Array.from(new Set([...local.ownedVehicles, ...cloud.ownedVehicles])).slice(0, 4);
  const upgrades = {};
  for (const vid of VALID_VEHICLES) {
    upgrades[vid] = {
      engine: Math.max(local.upgrades[vid].engine, cloud.upgrades[vid].engine),
      armor: Math.max(local.upgrades[vid].armor, cloud.upgrades[vid].armor),
      suspension: Math.max(local.upgrades[vid].suspension, cloud.upgrades[vid].suspension),
      tires: Math.max(local.upgrades[vid].tires, cloud.upgrades[vid].tires),
    };
  }

  const ownedVisuals = {
    rims: Array.from(new Set([...local.ownedVisuals.rims, ...cloud.ownedVisuals.rims])).slice(0, 8),
    spoiler: Array.from(new Set([...local.ownedVisuals.spoiler, ...cloud.ownedVisuals.spoiler])).slice(0, 8),
    lift: Array.from(new Set([...local.ownedVisuals.lift, ...cloud.ownedVisuals.lift])).slice(0, 8),
  };

  // Prefer cloud equipped visuals when cloud save exists (keeps cross-device look in sync)
  const visuals = {};
  for (const vid of VALID_VEHICLES) {
    visuals[vid] = {
      rims: ownedVisuals.rims.includes(cloud.visuals[vid].rims) ? cloud.visuals[vid].rims : local.visuals[vid].rims,
      spoiler: ownedVisuals.spoiler.includes(cloud.visuals[vid].spoiler) ? cloud.visuals[vid].spoiler : local.visuals[vid].spoiler,
      lift: ownedVisuals.lift.includes(cloud.visuals[vid].lift) ? cloud.visuals[vid].lift : local.visuals[vid].lift,
    };
  }

  const claimedMissions = { ...local.claimedMissions, ...cloud.claimedMissions };
  // Enforce max 60 mission keys
  const trimmedMissions = {};
  for (const [k, v] of Object.entries(claimedMissions)) {
    if (Object.keys(trimmedMissions).length >= 60) break;
    if (v) trimmedMissions[k] = true;
  }

  const levelProgress = {};
  const allLevelKeys = Array.from(new Set([...Object.keys(local.levelProgress), ...Object.keys(cloud.levelProgress)])).slice(0, 30);
  for (const key of allLevelKeys) {
    const a = local.levelProgress[key];
    const b = cloud.levelProgress[key];
    if (a && b) {
      const bestTime = a.bestTime > 0 && b.bestTime > 0 ? Math.min(a.bestTime, b.bestTime) : Math.max(a.bestTime, b.bestTime);
      levelProgress[key] = {
        stars: Math.max(a.stars, b.stars),
        bestTime,
      };
    } else {
      levelProgress[key] = a || b;
    }
  }

  const activeVehicleId = ownedVehicles.includes(cloud.activeVehicleId)
    ? cloud.activeVehicleId
    : ownedVehicles.includes(local.activeVehicleId)
      ? local.activeVehicleId
      : 'jeep';

  return {
    garageState: {
      wallet: Math.max(local.wallet, cloud.wallet),
      ownedVehicles,
      upgrades,
      ownedVisuals,
      visuals,
      claimedMissions: trimmedMissions,
    },
    activeVehicleId,
    odometerKm: Math.max(local.odometerKm, cloud.odometerKm),
    levelProgress,
  };
}

export function formatAuthErrorMessage(err, providerLabel = 'Sign-in') {
  const code = err?.code || '';
  switch (code) {
    case 'auth/popup-closed-by-user':
      return `${providerLabel} popup was closed before finishing.`;
    case 'auth/cancelled-popup-request':
      return 'Another sign-in popup is already open.';
    case 'auth/popup-blocked':
      return 'Popup blocked by browser. Allow popups and try again.';
    case 'auth/operation-not-allowed':
    case 'auth/configuration-not-found':
      if (providerLabel === 'Facebook') {
        return 'Facebook Login needs your Meta App ID & Secret enabled in Firebase Console (Authentication → Sign-in method → Facebook). Google Sign-In works right now.';
      }
      return `${providerLabel} is not enabled yet in Firebase Console.`;
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email using a different sign-in provider. Please use that provider.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized in Firebase Console (Authentication → Settings → Authorized domains).';
    case 'auth/network-request-failed':
      return 'Network error. Check your internet connection and retry.';
    case 'auth/requires-recent-login':
      return 'Please sign in again briefly to confirm account deletion.';
    default:
      return err?.message || `${providerLabel} failed. Please try again.`;
  }
}
