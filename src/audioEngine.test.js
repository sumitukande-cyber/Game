import test from 'node:test';
import assert from 'node:assert/strict';
import { computeAudioParams } from './audioEngine.js';

test('idle state stays in gear 1 with low engine RPM and silent tires/skid/water', () => {
  const p = computeAudioParams({ speed: 0, throttle: false, onRoad: true });
  assert.equal(p.gear, 1);
  assert.ok(p.rpm < 0.25);
  assert.equal(p.gravelGain, 0);
  assert.equal(p.skidGain, 0);
  assert.equal(p.waterGain, 0);
  assert.equal(p.turboGain, 0);
});

test('accelerating through speeds shifts gears upward and raises engine frequency', () => {
  const g1 = computeAudioParams({ speed: 4, throttle: true });
  const g3 = computeAudioParams({ speed: 15, throttle: true });
  const g5 = computeAudioParams({ speed: 29, throttle: true });
  assert.equal(g1.gear, 1);
  assert.equal(g3.gear, 3);
  assert.equal(g5.gear, 5);
  assert.ok(g5.engineFreq > g1.engineFreq * 0.9);
  assert.ok(g5.windGain > g1.windGain);
  assert.ok(g5.turboGain >= 0);
});

test('surface selection blends gravel, grass, snow, and water audio accurately', () => {
  const road = computeAudioParams({ speed: 14, onRoad: true, inSnow: false, inWater: false });
  const grass = computeAudioParams({ speed: 14, onRoad: false, inSnow: false, inWater: false });
  const snow = computeAudioParams({ speed: 14, onRoad: false, inSnow: true, inWater: false });
  const water = computeAudioParams({ speed: 14, inWater: true, waterDepth: 0.9 });

  assert.ok(road.gravelGain > grass.gravelGain);
  assert.ok(grass.grassGain > road.grassGain);
  assert.ok(snow.snowGain > 0.2);
  assert.equal(water.gravelGain, 0);
  assert.equal(water.skidGain, 0);
  assert.ok(water.waterGain > 0.25);
});

test('braking and slip engage tire skid sound while river proximity boosts river ambience', () => {
  const calm = computeAudioParams({ speed: 18, braking: false, slip: 0, riverDist: 120 });
  const skid = computeAudioParams({ speed: 18, braking: true, slip: 0.85, riverDist: 8 });
  assert.ok(skid.skidGain > calm.skidGain);
  assert.ok(skid.riverGain > calm.riverGain);
});
