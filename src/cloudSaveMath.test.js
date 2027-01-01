import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isSafeHttpsUrl,
  isValidFirebaseId,
  sanitizeProfilePayload,
  sanitizeSavePayload,
  mergeLocalAndCloudSave,
  formatAuthErrorMessage,
} from './cloudSaveMath.js';

test('isSafeHttpsUrl accepts valid https URLs and blocks javascript/data/http', () => {
  assert.equal(isSafeHttpsUrl('https://lh3.googleusercontent.com/a/avatar.png'), true);
  assert.equal(isSafeHttpsUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpsUrl('data:image/png;base64,abc'), false);
  assert.equal(isSafeHttpsUrl('http://example.com/a.png'), false);
  assert.equal(isSafeHttpsUrl(''), false);
});

test('isValidFirebaseId enforces safe charset and length bounds', () => {
  assert.equal(isValidFirebaseId('abc_123-XYZ'), true);
  assert.equal(isValidFirebaseId('bad/path'), false);
  assert.equal(isValidFirebaseId(''), false);
  assert.equal(isValidFirebaseId('x'.repeat(129)), false);
});

test('sanitizeProfilePayload strips unsafe photoURL and truncates fields', () => {
  const res = sanitizeProfilePayload({
    uid: 'user_123',
    displayName: 'A'.repeat(120),
    email: 'driver@example.com',
    photoURL: 'javascript:evil()',
    providerData: [{ providerId: 'google.com' }],
  });
  assert.equal(res.uid, 'user_123');
  assert.equal(res.displayName.length, 80);
  assert.equal(res.email, 'driver@example.com');
  assert.equal(res.photoURL, '');
  assert.equal(res.provider, 'google.com');
});

test('sanitizeSavePayload clamps invalid numbers and rejects unknown vehicles', () => {
  const saved = sanitizeSavePayload('uid_42', {
    wallet: -999,
    activeVehicleId: 'tank',
    odometerKm: 99999999,
    ownedVehicles: ['jeep', 'tank', 'buggy'],
    upgrades: { jeep: { engine: 99, armor: -2, suspension: 3, tires: 1 } },
    ownedVisuals: { rims: ['stock', 'hacked', 'gold'] },
    visuals: { jeep: { rims: 'gold', spoiler: 'hacked', lift: 'stock' } },
    levelProgress: { 1: { stars: 5, bestTime: 42.346 }, badKey: { stars: 1, bestTime: 10 } },
  });
  assert.equal(saved.wallet, 0);
  assert.equal(saved.activeVehicleId, 'jeep');
  assert.equal(saved.odometerKm, 10000000);
  assert.deepEqual(saved.ownedVehicles, ['jeep', 'pickup', 'flagship', 'buggy']);
  assert.equal(saved.upgrades.jeep.engine, 5);
  assert.equal(saved.upgrades.jeep.armor, 0);
  assert.deepEqual(saved.ownedVisuals.rims, ['stock', 'gold']);
  assert.equal(saved.visuals.jeep.spoiler, 'none');
  assert.deepEqual(saved.levelProgress, { 1: { stars: 3, bestTime: 42.35 } });
});

test('mergeLocalAndCloudSave preserves highest progress and fastest times', () => {
  const merged = mergeLocalAndCloudSave(
    {
      wallet: 1200,
      activeVehicleId: 'jeep',
      odometerKm: 18.5,
      ownedVehicles: ['jeep', 'pickup', 'flagship'],
      upgrades: { jeep: { engine: 2, armor: 1, suspension: 0, tires: 0 } },
      levelProgress: { 1: { stars: 2, bestTime: 55.2 }, 2: { stars: 3, bestTime: 61.0 } },
    },
    {
      wallet: 4500,
      activeVehicleId: 'buggy',
      odometerKm: 12.1,
      ownedVehicles: ['jeep', 'pickup', 'flagship', 'buggy'],
      upgrades: { jeep: { engine: 1, armor: 3, suspension: 1, tires: 0 } },
      levelProgress: { 1: { stars: 3, bestTime: 48.0 } },
    },
  );
  assert.equal(merged.garageState.wallet, 4500);
  assert.equal(merged.activeVehicleId, 'buggy');
  assert.equal(merged.odometerKm, 18.5);
  assert.equal(merged.garageState.upgrades.jeep.engine, 2);
  assert.equal(merged.garageState.upgrades.jeep.armor, 3);
  assert.deepEqual(merged.levelProgress['1'], { stars: 3, bestTime: 48 });
  assert.deepEqual(merged.levelProgress['2'], { stars: 3, bestTime: 61 });
});

test('formatAuthErrorMessage gives clear guidance for Google authorized domain and setup errors', () => {
  const domainMsg = formatAuthErrorMessage({ code: 'auth/unauthorized-domain' }, 'Google');
  assert.match(domainMsg, /Authorized domains/i);
  const disabledMsg = formatAuthErrorMessage({ code: 'auth/operation-not-allowed' }, 'Google');
  assert.match(disabledMsg, /Google Sign-In/i);
});
