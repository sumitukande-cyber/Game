import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createRoadParticleEmitterState,
  resetRoadParticleEmitterState,
  getSurfaceParticleProfile,
  emitRoadParticles,
} from './roadParticles.js';

function makeRng(seed = 1234) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeCapture() {
  const list = [];
  const spawn = (px, py, pz, vx, vy, vz, r, g, b, ttl, size, grow, grav, drag, opacity, sharp, seed, spin) => {
    list.push({ px, py, pz, vx, vy, vz, r, g, b, ttl, size, grow, grav, drag, opacity, sharp, seed, spin });
  };
  return { list, spawn };
}

test('idle, inactive, and airborne states emit zero particles', () => {
  const st = createRoadParticleEmitterState();
  const cap = makeCapture();

  assert.deepEqual(
    emitRoadParticles(st, 0.016, { active: false, speed: 20, surface: 'road' }, cap.spawn, makeRng()),
    { dustSpawned: 0, clodsSpawned: 0 }
  );
  assert.deepEqual(
    emitRoadParticles(st, 0.016, { active: true, airborne: true, speed: 22, surface: 'road' }, cap.spawn, makeRng()),
    { dustSpawned: 0, clodsSpawned: 0 }
  );
  assert.deepEqual(
    emitRoadParticles(st, 0.016, { active: true, speed: 0.1, throttle: 0, surface: 'road' }, cap.spawn, makeRng()),
    { dustSpawned: 0, clodsSpawned: 0 }
  );
  assert.equal(cap.list.length, 0);
});

test('forward driving on road kicks sharp clods and soft dust backward behind rear wheels', () => {
  const st = createRoadParticleEmitterState();
  const cap = makeCapture();
  const rng = makeRng(77);

  for (let i = 0; i < 6; i++) {
    emitRoadParticles(
      st,
      0.032,
      {
        active: true,
        airborne: false,
        speed: 14,
        throttle: 1,
        braking: false,
        slip: 0.18,
        surface: 'road',
        carX: 0,
        carY: 1.0,
        carZ: 0,
        fx: 0,
        fz: -1, // forward is -Z, so backward is +Z
        rx: 1,
        rz: 0,
        qualityMult: 1.0,
        groundAt: () => 1.0,
      },
      cap.spawn,
      rng
    );
  }

  const clods = cap.list.filter((p) => p.sharp > 0.5);
  const dust = cap.list.filter((p) => p.sharp < 0.5);
  assert.ok(clods.length > 0, 'expected sharp dirt clods to be emitted');
  assert.ok(dust.length > 0, 'expected soft dust puffs to be emitted');
  for (const p of clods) {
    assert.ok(p.pz > 1.3, `expected clod spawned behind rear wheel (z > 1.3), got ${p.pz}`);
    assert.ok(p.vz > 2.0, `expected clod kicked backward (+vz), got ${p.vz}`);
    assert.ok(p.vy > 0.5, `expected clod launched upward (+vy), got ${p.vy}`);
    assert.ok(p.grav > 8.0, 'expected strong gravity on clods for parabolic arc');
  }
  for (const p of dust) {
    assert.ok(p.pz > 1.4, `expected dust spawned behind rear wheel (z > 1.4), got ${p.pz}`);
    assert.ok(p.vz > 0.5, `expected dust drifting backward (+vz), got ${p.vz}`);
    assert.ok(p.grow > 1.0, 'expected dust puff to expand over lifetime');
  }
});

test('reversing flips particle ejection direction opposite forward driving', () => {
  const st = createRoadParticleEmitterState();
  const cap = makeCapture();

  for (let i = 0; i < 6; i++) {
    emitRoadParticles(
      st,
      0.032,
      {
        active: true,
        speed: -8,
        throttle: 0,
        braking: true,
        slip: 0.25,
        surface: 'gravel',
        carX: 0,
        carY: 0,
        carZ: 0,
        fx: 0,
        fz: -1,
        rx: 1,
        rz: 0,
        qualityMult: 1.0,
        groundAt: () => 0,
      },
      cap.spawn,
      makeRng(91)
    );
  }

  assert.ok(cap.list.length > 0);
  for (const p of cap.list) {
    assert.ok(p.vz < -0.5, `expected reverse spin to throw particles toward -Z, got ${p.vz}`);
  }
});

test('surfaces produce distinct palettes and mud/snow profiles out-emit rocky', () => {
  const road = getSurfaceParticleProfile('road');
  const mud = getSurfaceParticleProfile('mud');
  const snow = getSurfaceParticleProfile('snow');
  const rocky = getSurfaceParticleProfile('rocky');
  const water = getSurfaceParticleProfile('road', true);

  assert.ok(snow.dustRgb[0] > road.dustRgb[0] && snow.dustRgb[2] > mud.dustRgb[2]);
  assert.ok(mud.clodRgb[0] < road.clodRgb[0]);
  assert.ok(mud.clodRate > rocky.clodRate);
  assert.ok(water.dustRgb[2] > water.dustRgb[0]);
});

test('quality scaling increases emitted particle count monotonically and reset clears accumulators', () => {
  const runPreset = (qualityMult) => {
    const st = createRoadParticleEmitterState();
    const cap = makeCapture();
    for (let i = 0; i < 10; i++) {
      emitRoadParticles(
        st,
        0.025,
        {
          active: true,
          speed: 18,
          throttle: 1,
          slip: 0.4,
          surface: 'gravel',
          fx: 0,
          fz: -1,
          rx: 1,
          rz: 0,
          qualityMult,
          groundAt: () => 0,
        },
        cap.spawn,
        makeRng(55)
      );
    }
    resetRoadParticleEmitterState(st);
    assert.equal(st.dustAcc, 0);
    assert.equal(st.clodAcc, 0);
    return cap.list.length;
  };

  const low = runPreset(0.55);
  const med = runPreset(0.95);
  const high = runPreset(1.3);
  assert.ok(low < med && med < high, `expected low(${low}) < med(${med}) < high(${high})`);
});

test('high slipAngle fades in more billowing smoke particles on dry road', () => {
  const runSlip = (slipAngle) => {
    const st = createRoadParticleEmitterState();
    const cap = makeCapture();
    for (let i = 0; i < 15; i++) {
      emitRoadParticles(
        st,
        1 / 60,
        {
          active: true,
          airborne: false,
          speed: 28,
          throttle: 1,
          braking: false,
          slip: 0.1,
          slipAngle,
          surface: 'road',
          fx: 0,
          fz: -1,
          rx: 1,
          rz: 0,
          qualityMult: 1.0,
          groundAt: () => 0,
        },
        cap.spawn,
        makeRng(99)
      );
    }
    return cap.list.filter((p) => p.sharp < 0.5);
  };

  const straight = runSlip(0.0);
  const sliding = runSlip(0.52);
  assert.ok(sliding.length > straight.length, `expected more smoke when sliding (${sliding.length}) than straight (${straight.length})`);
  const avgOpacity = (arr) => arr.reduce((s, p) => s + p.opacity, 0) / Math.max(1, arr.length);
  assert.ok(avgOpacity(sliding) > avgOpacity(straight), 'expected higher smoke opacity during slide');
});
