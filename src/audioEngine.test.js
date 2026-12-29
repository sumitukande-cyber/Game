import test from 'node:test';
import assert from 'node:assert/strict';
import { computeAudioParams, createAudioEngine } from './audioEngine.js';

test('idle state stays in gear 1 with low engine RPM and silent tires/skid/water', () => {
  const p = computeAudioParams({ speed: 0, throttle: false, onRoad: true });
  assert.equal(p.engineOn, true);
  assert.equal(p.gear, 1);
  assert.ok(p.rpm < 0.25);
  assert.equal(p.gravelGain, 0);
  assert.equal(p.mudGain, 0);
  assert.equal(p.skidGain, 0);
  assert.equal(p.waterGain, 0);
  assert.equal(p.turboGain, 0);
});

test('engine OFF silences engine, rpm, and turbo while preserving coasting tire and nature audio', () => {
  const p = computeAudioParams({
    engineOn: false,
    speed: 12,
    throttle: true,
    onRoad: true,
    inForest: true,
    waterfallDist: 20,
    riverDist: 10,
  });
  assert.equal(p.engineOn, false);
  assert.equal(p.rpm, 0);
  assert.equal(p.engineGain, 0);
  assert.equal(p.engineFreq, 0);
  assert.equal(p.turboGain, 0);
  assert.ok(p.gravelGain > 0);
  assert.ok(p.waterfallGain > 0.14);
  assert.ok(p.rainGain > 0.05);
  assert.ok(p.insectGain > 0);
  assert.ok(p.brookGain > 0.05);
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

test('surface selection blends gravel, grass, mud, snow, and water audio accurately', () => {
  const road = computeAudioParams({ speed: 14, onRoad: true, inSnow: false, inWater: false });
  const grass = computeAudioParams({ speed: 14, onRoad: false, inSnow: false, inWater: false });
  const mud = computeAudioParams({ speed: 14, onRoad: true, inMud: true, inWater: false });
  const snow = computeAudioParams({ speed: 14, onRoad: false, inSnow: true, inWater: false });
  const water = computeAudioParams({ speed: 14, inWater: true, waterDepth: 0.9 });

  assert.ok(road.gravelGain > grass.gravelGain);
  assert.ok(grass.grassGain > road.grassGain);
  assert.ok(mud.mudGain > 0.25);
  assert.ok(mud.gravelGain < road.gravelGain);
  assert.ok(snow.snowGain > 0.14);
  assert.equal(water.gravelGain, 0);
  assert.equal(water.mudGain, 0);
  assert.equal(water.skidGain, 0);
  assert.ok(water.waterGain > 0.25);
});

test('braking and slip engage tire skid sound while river/waterfall proximity boost ambience', () => {
  const calm = computeAudioParams({ speed: 18, braking: false, slip: 0, riverDist: 120, waterfallDist: 200 });
  const skid = computeAudioParams({ speed: 18, braking: true, slip: 0.85, riverDist: 8, waterfallDist: 15 });
  assert.ok(skid.skidGain > calm.skidGain);
  assert.ok(skid.riverGain > calm.riverGain);
  assert.ok(skid.waterfallGain > calm.waterfallGain);
});

test('createAudioEngine tracks engineOn state cleanly without browser AudioContext', () => {
  const eng = createAudioEngine();
  assert.equal(eng.isEngineOn(), true);
  assert.equal(eng.setEngineOn(false, { playSound: false }), false);
  assert.equal(eng.isEngineOn(), false);
  assert.equal(eng.setEngineOn(true, { playSound: true }), true);
  assert.equal(eng.isEngineOn(), true);
  assert.equal(typeof eng.playThunder, 'function');
  assert.equal(typeof eng.playSwitchClick, 'function');
  assert.equal(typeof eng.playCheckpointHorn, 'function');
  assert.equal(typeof eng.playWoodBreak, 'function');
  assert.equal(typeof eng.playCountdownTick, 'function');
  assert.equal(typeof eng.playLevelCompleteFanfare, 'function');
  assert.equal(typeof eng.playGravelPing, 'function');
  assert.equal(typeof eng.playSuspensionCreak, 'function');
});

test('inLobby mode keeps engine whisper-quiet while preserving peaceful ambient nature soundscape', () => {
  const lobby = computeAudioParams({ inLobby: true, speed: 0, altitude: 18, inForest: false });
  const drive = computeAudioParams({ inLobby: false, speed: 12, throttle: true, inForest: false });
  assert.ok(lobby.engineGain > 0 && lobby.engineGain < drive.engineGain * 0.5);
  assert.equal(lobby.turboGain, 0);
  assert.ok(lobby.windGain > 0.04);
  assert.ok(lobby.birdLevel >= 0.75);
});

