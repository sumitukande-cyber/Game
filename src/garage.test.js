import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PICKUP_UNLOCK_PRICE,
  FLAGSHIP_UNLOCK_PRICE,
  BUGGY_UNLOCK_PRICE,
  MONARCH_UNLOCK_PRICE,
  OVERLANDER_UNLOCK_PRICE,
  MAX_UPGRADE_LEVEL,
  MAX_UPGRADED_SPEED_KMH,
  createDefaultGarageState,
  sanitizeGarageState,
  isVehicleOwned,
  resolveVehicleSpecs,
  purchaseVehicle,
  purchaseUpgrade,
  purchaseOrEquipVisual,
  createMissionState,
  stepMissionState,
  evaluateMissionStatus,
  awardStagePayout,
} from './garage.js';
import { LEVELS } from './levels.js';

test('default garage starts with 0 CR, Classic Jeep and Monarch owned, and Pickup/Flagship/Buggy/Overlander locked with proper prices', () => {
  const s = createDefaultGarageState();
  assert.equal(s.wallet, 0);
  assert.equal(isVehicleOwned(s, 'jeep'), true);
  assert.equal(isVehicleOwned(s, 'monarch'), true);
  assert.equal(isVehicleOwned(s, 'pickup'), false);
  assert.equal(isVehicleOwned(s, 'flagship'), false);
  assert.equal(isVehicleOwned(s, 'buggy'), false);
  assert.equal(isVehicleOwned(s, 'overlander'), false);
  assert.equal(PICKUP_UNLOCK_PRICE, 3800);
  assert.equal(FLAGSHIP_UNLOCK_PRICE, 11500);
  assert.equal(BUGGY_UNLOCK_PRICE, 18500);
  assert.equal(MONARCH_UNLOCK_PRICE, 0);
  assert.equal(OVERLANDER_UNLOCK_PRICE, 28000);
  assert.ok(OVERLANDER_UNLOCK_PRICE > BUGGY_UNLOCK_PRICE, 'Forest Overlander must be the highest-priced vehicle');
});

test('sanitizeGarageState clamps upgrades, prevents negative wallet, and protects locked vehicles', () => {
  const bad = sanitizeGarageState({
    wallet: -500,
    ownedVehicles: ['invalid_car'],
    upgrades: { jeep: { engine: 99, armor: -3, suspension: 2, tires: 'x' } },
    ownedVisuals: { rims: ['gold', 'fake_rim'] },
    visuals: { jeep: { rims: 'crimson', spoiler: 'rally', lift: 'exp4' } },
  });
  assert.equal(bad.wallet, 0);
  assert.equal(isVehicleOwned(bad, 'jeep'), true);
  assert.equal(isVehicleOwned(bad, 'monarch'), true);
  assert.equal(isVehicleOwned(bad, 'pickup'), false);
  assert.equal(isVehicleOwned(bad, 'flagship'), false);
  assert.equal(isVehicleOwned(bad, 'buggy'), false);
  assert.equal(isVehicleOwned(bad, 'overlander'), false);
  assert.equal(bad.upgrades.jeep.engine, MAX_UPGRADE_LEVEL);
  assert.equal(bad.upgrades.jeep.armor, 0);
  assert.equal(bad.upgrades.jeep.suspension, 2);
  assert.equal(bad.upgrades.jeep.tires, 0);
  // Unequips unowned visual safely
  assert.equal(bad.visuals.jeep.rims, 'stock');
  assert.equal(bad.visuals.jeep.spoiler, 'none');
  assert.equal(bad.visuals.jeep.lift, 'stock');
});

test('Jeep/Pickup scale from 119 → 230 km/h, Flagship 134 → 230, Overlander 152 → 230, and Buggy 160 → 230 km/h', () => {
  const s = createDefaultGarageState();
  const jeep0 = resolveVehicleSpecs('jeep', s);
  const pickup0 = resolveVehicleSpecs('pickup', s);
  const flagship0 = resolveVehicleSpecs('flagship', s);
  const buggy0 = resolveVehicleSpecs('buggy', s);
  const monarch0 = resolveVehicleSpecs('monarch', s);
  const over0 = resolveVehicleSpecs('overlander', s);
  assert.equal(jeep0.maxSpeedKmh, 119);
  assert.equal(flagship0.maxSpeedKmh, 134);
  assert.equal(monarch0.maxSpeedKmh, 146);
  assert.equal(over0.maxSpeedKmh, 152);
  assert.ok(monarch0.massKg >= 2500 && monarch0.powerMult > flagship0.powerMult, 'Monarch delivers upgraded high-torque 4x4 drivetrain');
  assert.ok(over0.massKg >= 2700 && over0.powerMult > flagship0.powerMult, 'Overlander has heavy high-torque SUV drivetrain');
  assert.ok(over0.gripMult >= 1.15 && over0.armorDamageMult <= flagship0.armorDamageMult, 'Overlander has top trail grip and rugged armor');
  assert.ok(flagship0.massKg >= 2800 && flagship0.massKg > pickup0.massKg, 'flagship must be the heaviest muscular SUV');
  assert.ok(flagship0.powerMult >= 1.45 && flagship0.powerMult > jeep0.powerMult, 'flagship must deliver high V8 torque');
  assert.ok(flagship0.armorDamageMult < jeep0.armorDamageMult, 'flagship reinforced chassis reduces impact damage');
  assert.equal(buggy0.maxSpeedKmh, 160);
  assert.ok(buggy0.powerMult > jeep0.powerMult * 1.35, 'buggy must have high base power');
  assert.ok(buggy0.massKg < jeep0.massKg, 'buggy must be lighter than jeep');

  s.upgrades.jeep.engine = MAX_UPGRADE_LEVEL;
  s.upgrades.flagship.engine = MAX_UPGRADE_LEVEL;
  s.upgrades.buggy.engine = MAX_UPGRADE_LEVEL;
  s.upgrades.monarch.engine = MAX_UPGRADE_LEVEL;
  s.upgrades.overlander.engine = MAX_UPGRADE_LEVEL;
  assert.equal(resolveVehicleSpecs('jeep', s).maxSpeedKmh, MAX_UPGRADED_SPEED_KMH);
  assert.equal(resolveVehicleSpecs('flagship', s).maxSpeedKmh, MAX_UPGRADED_SPEED_KMH);
  assert.equal(resolveVehicleSpecs('buggy', s).maxSpeedKmh, MAX_UPGRADED_SPEED_KMH);
  assert.equal(resolveVehicleSpecs('monarch', s).maxSpeedKmh, MAX_UPGRADED_SPEED_KMH);
  assert.equal(resolveVehicleSpecs('overlander', s).maxSpeedKmh, MAX_UPGRADED_SPEED_KMH);
});

test('Vehicle purchases, upgrades, and visual tuning enforce wallet funds strictly', () => {
  const s = createDefaultGarageState();
  assert.equal(purchaseVehicle(s, 'pickup').ok, false);
  assert.equal(purchaseVehicle(s, 'flagship').ok, false);
  assert.equal(purchaseVehicle(s, 'buggy').ok, false);
  assert.equal(purchaseVehicle(s, 'overlander').ok, false);
  assert.equal(purchaseUpgrade(s, 'pickup', 'engine').ok, false);
  assert.equal(purchaseUpgrade(s, 'flagship', 'engine').ok, false);
  assert.equal(purchaseUpgrade(s, 'buggy', 'engine').ok, false);
  assert.equal(purchaseUpgrade(s, 'overlander', 'engine').ok, false);

  s.wallet = PICKUP_UNLOCK_PRICE + FLAGSHIP_UNLOCK_PRICE + BUGGY_UNLOCK_PRICE + OVERLANDER_UNLOCK_PRICE + 5000;
  const buyPickup = purchaseVehicle(s, 'pickup');
  assert.equal(buyPickup.ok, true);
  assert.equal(isVehicleOwned(s, 'pickup'), true);
  const buyFlagship = purchaseVehicle(s, 'flagship');
  assert.equal(buyFlagship.ok, true);
  assert.equal(isVehicleOwned(s, 'flagship'), true);
  const buyBuggy = purchaseVehicle(s, 'buggy');
  assert.equal(buyBuggy.ok, true);
  assert.equal(isVehicleOwned(s, 'buggy'), true);
  const buyMonarch = purchaseVehicle(s, 'monarch');
  assert.equal(buyMonarch.ok, false);
  assert.equal(buyMonarch.reason, 'owned');
  assert.equal(isVehicleOwned(s, 'monarch'), true);
  const buyOverlander = purchaseVehicle(s, 'overlander');
  assert.equal(buyOverlander.ok, true);
  assert.equal(isVehicleOwned(s, 'overlander'), true);
  assert.equal(s.wallet, 5000);

  const upg = purchaseUpgrade(s, 'jeep', 'engine');
  assert.equal(upg.ok, true);
  assert.equal(upg.newLevel, 1);

  const vis = purchaseOrEquipVisual(s, 'buggy', 'rims', 'gold');
  assert.equal(vis.ok, true);
  assert.equal(vis.bought, true);
  assert.equal(s.visuals.buggy.rims, 'gold');

  // Re-equipping an already-owned visual on another car is free
  const walletBefore = s.wallet;
  const vis2 = purchaseOrEquipVisual(s, 'jeep', 'rims', 'gold');
  assert.equal(vis2.ok, true);
  assert.equal(vis2.bought, false);
  assert.equal(s.wallet, walletBefore);
});

test('strict payout pays 100% on first clean mission pass, 10% on missed or replay, and 0 on timeout', () => {
  const lv = LEVELS[0];
  const s = createDefaultGarageState();

  const failedRun = createMissionState(lv);
  assert.equal(awardStagePayout(s, lv, failedRun, false).earned, 0);
  assert.equal(s.wallet, 0);

  const missedRun = createMissionState(lv);
  missedRun.damagePct = 95;
  const missedPayout = awardStagePayout(s, lv, missedRun, true);
  assert.equal(missedPayout.mode, 'missed');
  assert.equal(missedPayout.earned, Math.round(lv.bounty * 0.10));

  const cleanRun = createMissionState(lv);
  cleanRun.crystalsCollected = (lv.mission && lv.mission.minCrystals) || 0;
  const firstClean = awardStagePayout(s, lv, cleanRun, true);
  assert.equal(firstClean.mode, 'clean-first');
  assert.equal(firstClean.earned, lv.bounty);

  const replayClean = awardStagePayout(s, lv, cleanRun, true);
  assert.equal(replayClean.mode, 'replay');
  assert.equal(replayClean.earned, Math.max(25, Math.round(lv.bounty * 0.10)));
});

test('all 20 levels have unique missions, positive bounties, and guaranteed-playable time limits', () => {
  assert.equal(LEVELS.length, 20);
  const seenNames = new Set();
  for (const lv of LEVELS) {
    assert.ok(lv.mission && lv.mission.name && lv.mission.desc, `level ${lv.id} missing mission`);
    assert.equal(seenNames.has(lv.mission.name), false, `duplicate mission name on level ${lv.id}: ${lv.mission.name}`);
    seenNames.add(lv.mission.name);
    assert.ok(lv.bounty >= 400, `level ${lv.id} bounty too low: ${lv.bounty}`);

    // Compute straight-line route distance and verify required average speed is strictly achievable
    let dist = 0;
    let prev = lv.spawn;
    for (const cp of lv.checkpoints) {
      dist += Math.hypot(cp.x - prev.x, cp.z - prev.z);
      prev = cp;
    }
    const reqAvgKmh = (dist / lv.timeLimit) * 3.6;
    assert.ok(reqAvgKmh <= 55, `level ${lv.id} timer too tight/impossible: req avg ${reqAvgKmh.toFixed(1)} km/h`);
  }
});

test('stepMissionState detects peak speed, rock hits, brake time, jumps, mud stalls, and recoveries', () => {
  const lv = { id: 1, timeLimit: 90, mission: { maxRockHits: 0, minPeakKmh: 70, maxBrakeSec: 5, minJumps: 1, maxRecoveries: 0, maxMudStalls: 0 } };
  const ms = createMissionState(lv);
  stepMissionState(ms, { speedKmh: 82, braking: false, gas: true, inMud: false, rockHitNow: false, jumpLandedNow: true, recoveredNow: false, carDamage: 0, timeLeft: 60 }, 0.5);
  assert.equal(evaluateMissionStatus(lv, ms).passed, true);

  stepMissionState(ms, { speedKmh: 0, braking: true, gas: true, inMud: true, rockHitNow: true, jumpLandedNow: false, recoveredNow: true, carDamage: 0.25, timeLeft: 55 }, 0.5);
  const res = evaluateMissionStatus(lv, ms);
  assert.equal(res.passed, false);
  assert.equal(res.failedEarly, true);
  assert.equal(ms.rockHits, 1);
  assert.equal(ms.recoveries, 1);
  assert.equal(ms.mudStalls, 1);
});
