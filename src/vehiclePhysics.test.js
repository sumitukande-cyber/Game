import test from 'node:test';
import assert from 'node:assert/strict';
import { createVehicleState, stepVehiclePhysics, computeWaterPhysics } from './vehiclePhysics.js';

const flatQuery = (overrides = {}) => ({
  groundAt: () => 0,
  waterAt: () => false,
  onRoadAt: () => true,
  rockyAt: () => 0,
  snowAt: () => false,
  obstacles: [],
  ...overrides,
});

function runSteps(state, input, query, count = 30, dt = 0.03) {
  for (let i = 0; i < count; i++) stepVehiclePhysics(state, input, query, dt);
}

test('accelerating increases speed, spins wheels forward, and squats rear (positive pitch)', () => {
  const s = createVehicleState(0, 0, 0, 0);
  runSteps(s, { gas: 1, brk: 0, steerTarget: 0 }, flatQuery(), 25, 0.03);
  assert.ok(s.v > 8, `expected positive speed, got ${s.v}`);
  assert.ok(s.wheelSpin > 5, `expected wheels spinning forward, got ${s.wheelSpin}`);
  assert.ok(s.pitch > 0.02, `expected acceleration squat pitch > 0, got ${s.pitch}`);
  assert.ok(s.antZ < -0.05, `expected antenna whipping backward under gas, got ${s.antZ}`);
  assert.ok(s.dustAmount > 0.2, `expected dust emission on dirt road, got ${s.dustAmount}`);
});

test('braking causes forward nose-dive and engages reverse when stopped', () => {
  const s = createVehicleState(0, 0, 0, 0);
  const q = flatQuery();
  runSteps(s, { gas: 1, brk: 0, steerTarget: 0 }, q, 30, 0.03);
  const peakV = s.v;
  runSteps(s, { gas: 0, brk: 1, steerTarget: 0 }, q, 10, 0.03);
  assert.ok(s.v < peakV, 'expected braking to reduce speed');
  assert.ok(s.braking, 'expected braking flag active while moving forward');
  assert.ok(s.pitch < -0.01, `expected brake nose-dive pitch < 0, got ${s.pitch}`);

  // Brake until stopped then continue holding to reverse
  runSteps(s, { gas: 0, brk: 1, steerTarget: 0 }, q, 60, 0.03);
  assert.ok(s.reversing && s.v < -1, `expected reversing speed < -1, got ${s.v}`);
});

test('cornering produces smooth yaw change and dynamic lateral body roll', () => {
  const s = createVehicleState(0, 0, 0, 0);
  const q = flatQuery();
  runSteps(s, { gas: 1, brk: 0, steerTarget: 0 }, q, 25, 0.03);
  runSteps(s, { gas: 1, brk: 0, steerTarget: 0.9 }, q, 20, 0.03);
  assert.ok(s.a > 0.2, `expected yaw turn right, got ${s.a}`);
  assert.ok(Math.abs(s.roll) > 0.03, `expected visible cornering roll, got ${s.roll}`);
});

test('cresting a drop creates true airborne hangtime followed by compression landing impact', () => {
  const s = createVehicleState(0, 0, 5, 0);
  const dropQ = flatQuery({ groundAt: (x, z) => (z < -1 ? 0 : 5) });
  // Drive fast forward across the lip at z = -1
  s.vx = 0;
  s.vz = -18;
  s.v = 18;
  runSteps(s, { gas: 1, brk: 0, steerTarget: 0 }, dropQ, 5, 0.03);
  assert.ok(s.airborne, 'expected vehicle to become airborne over sudden drop');
  assert.ok(s.y > 0.5, `expected chassis staying elevated in air, got ${s.y}`);

  let maxLanding = 0;
  for (let i = 0; i < 60; i++) {
    stepVehiclePhysics(s, { gas: 0, brk: 0, steerTarget: 0 }, dropQ, 0.03);
    if (s.landingImpact > maxLanding) maxLanding = s.landingImpact;
  }
  assert.equal(s.airborne, false, 'expected vehicle to land back on ground');
  assert.ok(maxLanding > 0.2, `expected landing compression impact, got ${maxLanding}`);
});

test('solid obstacle collision absorbs impact heavily without bouncing backward', () => {
  const s = createVehicleState(0, 2.0, 0, 0);
  s.vz = -12;
  s.v = 12;
  const obsQ = flatQuery({ obstacles: [[0, 0, 1.5]] });
  let maxImpact = 0;
  stepVehiclePhysics(s, { gas: 0, brk: 0, steerTarget: 0 }, obsQ, 0.03);
  maxImpact = Math.max(maxImpact, s.collisionImpact);
  stepVehiclePhysics(s, { gas: 0, brk: 0, steerTarget: 0 }, obsQ, 0.03);
  maxImpact = Math.max(maxImpact, s.collisionImpact);
  const dist = Math.hypot(s.x - 0, s.z - 0);
  assert.ok(dist >= 1.5 + 1.25 - 1e-4, `expected car kept outside obstacle radius, got ${dist}`);
  assert.ok(maxImpact > 0, 'expected non-zero collision impact');
  assert.ok(s.vz < 0.8, `expected heavy inelastic stop without bouncing backward, got vz=${s.vz}`);
  assert.ok(s.hitStun > 0, 'expected brief hit-stun damping after solid head-on crash');
});

test('driving in water produces spray intensity and stronger drag than dry road', () => {
  const dry = createVehicleState(0, 0, 0, 0);
  const wet = createVehicleState(0, 0, 0, 0);
  runSteps(dry, { gas: 1, brk: 0, steerTarget: 0 }, flatQuery({ waterAt: () => false }), 40, 0.03);
  runSteps(wet, { gas: 1, brk: 0, steerTarget: 0 }, flatQuery({ waterAt: () => true, onRoadAt: () => false }), 40, 0.03);
  assert.ok(wet.v < dry.v, `expected wet speed (${wet.v}) < dry speed (${dry.v})`);
  assert.ok(wet.waterSplash > 0.3, `expected water splash > 0.3, got ${wet.waterSplash}`);
  assert.equal(wet.dustAmount, 0, 'expected zero dry dust while submerged in water');
});

test('wheels remain flush with terrain height during braking dive and acceleration squat', () => {
  const s = createVehicleState(0, 0, 0, 0);
  const q = flatQuery();
  runSteps(s, { gas: 1, brk: 0, steerTarget: 0 }, q, 25, 0.03);
  for (const key of ['FL', 'FR', 'RL', 'RR']) {
    assert.ok(Math.abs(s.wheelY[key]) < 0.02, `expected ${key} wheel flush on flat ground during acceleration, got ${s.wheelY[key]}`);
  }
  runSteps(s, { gas: 0, brk: 1, steerTarget: 0.5 }, q, 12, 0.03);
  for (const key of ['FL', 'FR', 'RL', 'RR']) {
    assert.ok(Math.abs(s.wheelY[key]) < 0.02, `expected ${key} wheel flush on flat ground during braking/turning, got ${s.wheelY[key]}`);
  }
});

test('climbing a steady uphill slope keeps the car grounded with traction', () => {
  const s = createVehicleState(0, 0, 0, 0);
  const slopeQ = flatQuery({ groundAt: (x, z) => Math.max(0, -z * 0.16) });
  runSteps(s, { gas: 1, brk: 0, steerTarget: 0 }, slopeQ, 60, 0.03);
  assert.equal(s.airborne, false, 'expected car to stay grounded while climbing uphill');
  assert.ok(s.v > 6, `expected steady uphill speed > 6, got ${s.v}`);
  assert.ok(s.z < -8, `expected car to make substantial uphill progress, got z=${s.z}`);
});

test('steep 42-degree mountain cliff prevents unrealistic fast climbing and stalls/slides back', () => {
  const s = createVehicleState(0, 0, 0, 0);
  // Steep ~42 deg incline (slope = 0.90)
  const cliffQ = flatQuery({ groundAt: (x, z) => Math.max(0, -z * 0.90), onRoadAt: () => false });
  s.vx = 0;
  s.vz = -12;
  s.v = 12;
  runSteps(s, { gas: 1, brk: 0, steerTarget: 0 }, cliffQ, 80, 0.03);
  assert.ok(s.v < 1.5, `expected jeep to stall/slow heavily on 42-deg cliff instead of flying up, got v=${s.v}`);
});

test('straight 24-degree downhill mountain descent hugs the slope cleanly without kangaroo jumping', () => {
  const s = createVehicleState(0, 0, 40, 0);
  // Smooth continuous downhill slope heading toward -Z (40m dropping at 0.45 m/m)
  const downhillQ = flatQuery({ groundAt: (x, z) => 40 + z * 0.45, onRoadAt: () => false });
  s.y = downhillQ.groundAt(0, 0);
  s.vy = -6.75; // initial slope-tangent vertical velocity at 15 m/s
  s.vz = -15;
  s.v = 15;
  let airborneFrames = 0;
  for (let i = 0; i < 90; i++) {
    stepVehiclePhysics(s, { gas: 0, brk: 0, steerTarget: 0 }, downhillQ, 0.03);
    if (s.airborne) airborneFrames++;
  }
  assert.equal(airborneFrames, 0, `expected zero false airborne jumps on straight downhill slope, got ${airborneFrames}`);
  assert.ok(s.v <= 29.0, `expected controlled downhill speed without runaway explosion, got v=${s.v}`);
});

test('wheels never sink below terrain across ridges, troughs, banked turns, and rough rocky corners', () => {
  // Multi-frequency undulating mountain terrain with steep ridges & gullies
  const roughGround = (x, z) =>
    Math.sin(x * 0.14) * 2.2 + Math.cos(z * 0.11) * 2.6 + Math.sin((x + z) * 0.25) * 0.75;
  const q = flatQuery({ groundAt: roughGround, onRoadAt: () => false, rockyAt: () => 0.8 });
  const corners = [
    [-250, -250, 0.4],
    [250, -250, -0.8],
    [-250, 250, 1.2],
    [250, 250, -1.6],
    [0, 0, 0],
    [120, -120, 2.1],
    [-180, 90, -0.3],
    [90, 210, 0.9],
  ];
  const offs = [
    ['FL', -0.98, 1.18],
    ['FR', 0.98, 1.18],
    ['RL', -0.98, -1.16],
    ['RR', 0.98, -1.16],
  ];
  for (const [sx, sz, hdg] of corners) {
    const s = createVehicleState(sx, sz, roughGround(sx, sz), hdg);
    for (let i = 0; i < 80; i++) {
      const steer = Math.sin(i * 0.13) * 0.75;
      stepVehiclePhysics(s, { gas: 1, brk: 0, steerTarget: steer }, q, 0.033);
      assert.ok(Number.isFinite(s.x) && Number.isFinite(s.y) && Number.isFinite(s.z), 'state must stay finite');
      const fx = Math.sin(s.a), fz = -Math.cos(s.a), rx = -fz, rz = fx;
      for (const [key, rOff, fOff] of offs) {
        const wx = s.x + rx * rOff + fx * fOff;
        const wz = s.z + rz * rOff + fz * fOff;
        const wg = roughGround(wx, wz);
        const tireBottomY = s.y + s.wheelY[key];
        assert.ok(
          tireBottomY >= wg - 1e-3,
          `wheel ${key} sank below terrain at (${wx.toFixed(1)},${wz.toFixed(1)}): bottom=${tireBottomY.toFixed(3)} < ground=${wg.toFixed(3)}`
        );
      }
    }
  }
});

test('fixed-timestep sub-stepping keeps physics consistent across 60Hz and slow 20Hz mobile frames', () => {
  const q = flatQuery({ groundAt: (x, z) => Math.sin(z * 0.08) * 1.4 });
  const sFast = createVehicleState(0, 0, 0, 0);
  const sSlow = createVehicleState(0, 0, 0, 0);
  // Simulate 1.5 seconds at 60Hz (90 x 1/60) vs 20Hz (30 x 1/20)
  for (let i = 0; i < 90; i++) stepVehiclePhysics(sFast, { gas: 1, brk: 0, steerTarget: 0.2 }, q, 1 / 60);
  for (let i = 0; i < 30; i++) stepVehiclePhysics(sSlow, { gas: 1, brk: 0, steerTarget: 0.2 }, q, 1 / 20);
  assert.ok(Math.abs(sFast.v - sSlow.v) < 1.0, `expected consistent speed across frame rates: 60Hz=${sFast.v.toFixed(2)}, 20Hz=${sSlow.v.toFixed(2)}`);
  assert.ok(Math.abs(sFast.z - sSlow.z) < 1.2, `expected consistent position across frame rates: 60Hz=${sFast.z.toFixed(2)}, 20Hz=${sSlow.z.toFixed(2)}`);
});

test('steep lateral cross-slope pulls vehicle realistically downhill when drifting across it', () => {
  const s = createVehicleState(0, 0, 0, 0);
  // Terrain slopes sharply down toward -X (right side higher than left side)
  const sideQ = flatQuery({ groundAt: (x) => x * 0.48, onRoadAt: () => false });
  runSteps(s, { gas: 0, brk: 0, steerTarget: 0 }, sideQ, 50, 0.03);
  assert.ok(s.x < -0.15, `expected cross-slope gravity to slide car downhill toward -X, got x=${s.x}`);
});

test('shallow water (< 0.36m) preserves high speed while throwing huge spray particles', () => {
  const dry = createVehicleState(0, 0, 0, 0);
  const shallow = createVehicleState(0, 0, 0, 0);
  dry.vz = -20; dry.v = 20;
  shallow.vz = -20; shallow.v = 20;
  runSteps(dry, { gas: 1, brk: 0, steerTarget: 0 }, flatQuery({ waterDepthAt: () => 0 }), 20, 0.03);
  runSteps(shallow, { gas: 1, brk: 0, steerTarget: 0 }, flatQuery({ waterDepthAt: () => 0.18 }), 20, 0.03);
  assert.ok(
    shallow.v > dry.v * 0.90,
    `expected shallow splash water to keep near-full speed: shallow=${shallow.v.toFixed(2)}, dry=${dry.v.toFixed(2)}`
  );
  assert.ok(
    shallow.waterSplash > 1.2,
    `expected massive spray intensity even in shallow high-speed water, got ${shallow.waterSplash.toFixed(2)}`
  );
});

test('deep water (tires fully submerged) applies strong quadratic hydrodynamic drag', () => {
  const shallow = createVehicleState(0, 0, 0, 0);
  const deep = createVehicleState(0, 0, 0, 0);
  shallow.vz = -20; shallow.v = 20;
  deep.vz = -20; deep.v = 20;
  runSteps(shallow, { gas: 1, brk: 0, steerTarget: 0 }, flatQuery({ waterDepthAt: () => 0.18, onRoadAt: () => false }), 35, 0.03);
  let maxDeepSplash = 0;
  for (let i = 0; i < 35; i++) {
    stepVehiclePhysics(deep, { gas: 1, brk: 0, steerTarget: 0 }, flatQuery({ waterDepthAt: () => 1.15, onRoadAt: () => false }), 0.03);
    if (deep.waterSplash > maxDeepSplash) maxDeepSplash = deep.waterSplash;
  }
  assert.ok(
    deep.v < 13.0 && deep.v < shallow.v * 0.65,
    `expected deep submerged water to slow vehicle significantly: deep=${deep.v.toFixed(2)}, shallow=${shallow.v.toFixed(2)}`
  );
  assert.ok(maxDeepSplash > 2.0, `expected massive bow-wave splash on entering deep river, got ${maxDeepSplash.toFixed(2)}`);
  assert.ok(deep.waterSplash > 0.5, `expected ongoing churning wake while wading deep river, got ${deep.waterSplash.toFixed(2)}`);
});

test('water over a road crossing causes zero sudden speed drop or entry slam', () => {
  const s = createVehicleState(0, 0, 0, 0);
  s.vz = -24; s.v = 24;
  let maxImpact = 0;
  for (let i = 0; i < 15; i++) {
    stepVehiclePhysics(s, { gas: 1, brk: 0, steerTarget: 0 }, flatQuery({ waterDepthAt: () => 0.85, onRoadAt: () => true }), 0.03);
    maxImpact = Math.max(maxImpact, s.waterEntryImpact || 0);
  }
  assert.equal(maxImpact, 0, `expected zero sudden deep-water entry impact on flooded road, got ${maxImpact}`);
  assert.ok(s.v >= 22.5, `expected road water crossing to stay smooth without sudden slowdown, got ${s.v.toFixed(2)}`);
  assert.ok(s.waterSplash > 0.5, `expected spray visuals to remain active on wet road, got ${s.waterSplash.toFixed(2)}`);
});

test('hydrodynamic drag increases monotonically from dry -> shallow -> hub-deep -> fully submerged', () => {
  const d0 = computeWaterPhysics(0.0, 18);
  const d1 = computeWaterPhysics(0.18, 18);
  const d2 = computeWaterPhysics(0.55, 18);
  const d3 = computeWaterPhysics(1.10, 18);
  assert.equal(d0.wet, false);
  assert.ok(d0.hydroDragDecel < d1.hydroDragDecel, 'shallow > dry drag');
  assert.ok(d1.hydroDragDecel < d2.hydroDragDecel, 'hub-deep > shallow drag');
  assert.ok(d2.hydroDragDecel < d3.hydroDragDecel, 'deep > hub-deep drag');
  assert.ok(d1.splashIntensity > 1.0, 'shallow high speed throws dramatic splash');
});

test('surface bump suspension excitation scales with vehicle speed', () => {
  const bumpQ = flatQuery({
    groundAt: (x, z) => (Math.sin(z * 1.4) * 0.18),
    onRoadAt: () => false,
    rockyAt: () => 0.7,
  });
  const slow = createVehicleState(0, 0, bumpQ.groundAt(0, 0), 0);
  const fast = createVehicleState(0, 0, bumpQ.groundAt(0, 0), 0);
  slow.vz = -4; slow.v = 4;
  fast.vz = -20; fast.v = 20;
  let maxSlowSus = 0, maxFastSus = 0;
  for (let i = 0; i < 40; i++) {
    stepVehiclePhysics(slow, { gas: 0, brk: 0, steerTarget: 0 }, bumpQ, 0.025);
    stepVehiclePhysics(fast, { gas: 0, brk: 0, steerTarget: 0 }, bumpQ, 0.025);
    maxSlowSus = Math.max(maxSlowSus, Math.abs(slow.susV));
    maxFastSus = Math.max(maxFastSus, Math.abs(fast.susV));
  }
  assert.ok(
    maxFastSus > maxSlowSus * 1.5,
    `expected faster speed over bumps to drive harder suspension motion: fast=${maxFastSus.toFixed(2)}, slow=${maxSlowSus.toFixed(2)}`
  );
});

test('full speed over a smooth hill crest launches vehicle into genuine airtime arc', () => {
  // Smooth uphill ramp peaking at z = -12, then sloping smoothly down
  const crestH = (x, z) => (z > -12 ? Math.max(0, (10 - z) * 0.22) : Math.max(0, 4.84 - (-12 - z) * 0.24));
  const q = flatQuery({ groundAt: crestH, onRoadAt: () => true });
  const s = createVehicleState(0, 4, crestH(0, 4), 0);
  s.vx = 0;
  s.vz = -24;
  s.v = 24;
  let maxAirTime = 0;
  let peakHeightAboveGround = 0;
  for (let i = 0; i < 120; i++) {
    stepVehiclePhysics(s, { gas: 1, brk: 0, steerTarget: 0 }, q, 1 / 60);
    if (s.airTime > maxAirTime) maxAirTime = s.airTime;
    const clearance = s.y - crestH(s.x, s.z);
    if (clearance > peakHeightAboveGround) peakHeightAboveGround = clearance;
  }
  assert.ok(maxAirTime >= 0.45, `expected genuine rally jump hangtime >= 0.45s at full speed, got ${maxAirTime.toFixed(2)}s`);
  assert.ok(peakHeightAboveGround >= 0.6, `expected clear air gap above crest >= 0.6m, got ${peakHeightAboveGround.toFixed(2)}m`);
});

test('4x4 low-range climbs full steep 29-degree dirt mountains without getting stuck', () => {
  // Continuous 29-deg mountain slope (rise/run = 0.55, sin ≈ 0.48)
  const mountainQ = flatQuery({ groundAt: (x, z) => Math.max(0, -z * 0.55), onRoadAt: () => false });
  const s = createVehicleState(0, 0, 0, 0);
  runSteps(s, { gas: 1, brk: 0, steerTarget: 0 }, mountainQ, 120, 0.03);
  assert.ok(s.v > 4.0, `expected 4x4 low-range to keep pulling up 29-deg mountain, got v=${s.v.toFixed(2)}`);
  assert.ok(s.z < -15, `expected strong uphill progress on 29-deg mountain, got z=${s.z.toFixed(2)}`);
});

test('4x4 crawls cleanly out of a deep submerged river pit instead of trapping the jeep', () => {
  // Deep bowl dropping 1.05m underwater at z=0 and rising steeply up a 21-deg bank for z < -3
  const pitQ = flatQuery({
    groundAt: (x, z) => (z > -3 ? 0 : Math.min(8, (-3 - z) * 0.38)),
    waterDepthAt: (x, z) => (z > -5 ? 1.05 : Math.max(0, 1.05 - (-5 - z) * 0.38)),
    onRoadAt: () => false,
  });
  const s = createVehicleState(0, 0, 0, 0);
  runSteps(s, { gas: 1, brk: 0, steerTarget: 0 }, pitQ, 140, 0.03);
  assert.ok(s.z < -14, `expected jeep to climb cleanly out of deep river pit, got z=${s.z.toFixed(2)}`);
  assert.ok(s.y > 3.5, `expected jeep well up onto dry bank, got y=${s.y.toFixed(2)}`);
});

test('minimum airtime criteria keeps jeep planted on normal rolling hills and bumps', () => {
  // Gentle rolling off-road bumps (amplitude 0.35m) at moderate 45 km/h (12.5 m/s)
  const rollingH = (x, z) => Math.sin(z * 0.22) * 0.35 + Math.cos(z * 0.55) * 0.12;
  const q = flatQuery({ groundAt: rollingH, onRoadAt: () => false });
  const s = createVehicleState(0, 0, rollingH(0, 0), 0);
  s.vz = -12.5;
  s.v = 12.5;
  let airborneFrames = 0;
  for (let i = 0; i < 180; i++) {
    stepVehiclePhysics(s, { gas: 1, brk: 0, steerTarget: 0 }, q, 1 / 60);
    if (s.airborne) airborneFrames++;
  }
  assert.equal(
    airborneFrames,
    0,
    `expected jeep to stay firmly planted over rolling bumps below minimum airtime threshold, got ${airborneFrames} air frames`
  );
});

test('normal flat road reaches configured 119 km/h maximum speed and never overshoots it', () => {
  const s = createVehicleState(0, 0, 0, 0);
  const q = flatQuery({ surfaceAt: () => 'road', onRoadAt: () => true });
  runSteps(s, { gas: 1, brk: 0, steerTarget: 0 }, q, 400, 1 / 30);
  const kmh = s.v * 3.6;
  assert.ok(kmh >= 117.0 && kmh <= 119.05, `expected flat road max speed near 119 km/h, got ${kmh.toFixed(2)} km/h`);
  assert.equal(s.gear, 5, `expected 5th gear engaged at top speed, got gear ${s.gear}`);
});

test('progressive gearbox shifts sequentially upward during full-throttle acceleration', () => {
  const s = createVehicleState(0, 0, 0, 0);
  const q = flatQuery({ surfaceAt: () => 'road' });
  const gearsSeen = new Set([s.gear]);
  for (let i = 0; i < 300; i++) {
    stepVehiclePhysics(s, { gas: 1, brk: 0, steerTarget: 0 }, q, 1 / 30);
    gearsSeen.add(s.gear);
  }
  for (const g of [1, 2, 3, 4, 5]) {
    assert.ok(gearsSeen.has(g), `expected gearbox to shift through gear ${g}, saw ${[...gearsSeen]}`);
  }
});

test('brake button builds progressive brake pressure and releases immediately on lift', () => {
  const s = createVehicleState(0, 0, 0, 0);
  const q = flatQuery({ surfaceAt: () => 'road' });
  s.vz = -22; s.v = 22;
  stepVehiclePhysics(s, { gas: 0, brk: 1, steerTarget: 0 }, q, 0.03);
  const p1 = s.brakePressure;
  runSteps(s, { gas: 0, brk: 1, steerTarget: 0 }, q, 8, 0.03);
  const p2 = s.brakePressure;
  assert.ok(p1 > 0 && p1 < 0.5, `expected initial progressive brake pressure, got ${p1}`);
  assert.ok(p2 > p1, `expected brake pressure to ramp up while held: p1=${p1}, p2=${p2}`);
  assert.ok(s.frontWeightRatio > 0.5, `expected forward weight transfer under braking, got ${s.frontWeightRatio}`);

  stepVehiclePhysics(s, { gas: 0, brk: 0, steerTarget: 0 }, q, 0.016);
  assert.equal(s.brakePressure, 0, 'expected brake pressure to drop immediately to 0 when released');
  assert.equal(s.braking, false, 'expected braking state off immediately when released');
});

test('releasing race throttle turns throttle OFF immediately and coasts naturally', () => {
  const s = createVehicleState(0, 0, 0, 0);
  const q = flatQuery({ surfaceAt: () => 'road' });
  runSteps(s, { gas: 1, brk: 0, steerTarget: 0 }, q, 45, 0.03);
  const speedBefore = s.v;
  stepVehiclePhysics(s, { gas: 0, brk: 0, steerTarget: 0 }, q, 0.016);
  assert.equal(s.throttle, false, 'expected throttle OFF immediately when Race button released');
  const speedAfterOne = s.v;
  assert.ok(speedAfterOne > speedBefore * 0.96, `expected natural coasting instead of sudden stop: before=${speedBefore}, after=${speedAfterOne}`);
  runSteps(s, { gas: 0, brk: 0, steerTarget: 0 }, q, 40, 0.03);
  assert.ok(s.v < speedBefore && s.v > 4.0, `expected smooth gradual deceleration during coast: ${s.v.toFixed(2)}`);
});

test('pump road pitches front up first and dump road dips front down first', () => {
  // Pump road: smooth mound ahead at z = -10
  const pumpQ = flatQuery({ groundAt: (x, z) => Math.exp(-((z + 10) ** 2) / 14) * 1.15 });
  const sp = createVehicleState(0, -6.5, pumpQ.groundAt(0, -6.5), 0);
  sp.vz = -10; sp.v = 10;
  runSteps(sp, { gas: 1, brk: 0, steerTarget: 0 }, pumpQ, 8, 0.025);
  assert.ok(sp.pitch > 0.08, `expected nose-up pitch climbing pump road, got ${sp.pitch.toFixed(3)}`);

  // Dump road: smooth dip ahead at z = -10
  const dumpQ = flatQuery({ groundAt: (x, z) => -Math.exp(-((z + 10) ** 2) / 14) * 1.15 });
  const sd = createVehicleState(0, -6.5, dumpQ.groundAt(0, -6.5), 0);
  sd.vz = -10; sd.v = 10;
  runSteps(sd, { gas: 0, brk: 0, steerTarget: 0 }, dumpQ, 8, 0.025);
  assert.ok(sd.pitch < -0.08, `expected nose-down pitch descending dump road, got ${sd.pitch.toFixed(3)}`);
});

test('surface physics differentiate road, gravel, grass, and mud traction and wheel spin', () => {
  const runSurf = (surf) => {
    const s = createVehicleState(0, 0, 0, 0);
    const q = flatQuery({ surfaceAt: () => surf, onRoadAt: () => surf === 'road' });
    runSteps(s, { gas: 1, brk: 0, steerTarget: 0 }, q, 60, 0.03);
    return s;
  };
  const road = runSurf('road');
  const gravel = runSurf('gravel');
  const grass = runSurf('grass');
  const mud = runSurf('mud');
  assert.ok(road.v > gravel.v, `road (${road.v.toFixed(2)}) > gravel (${gravel.v.toFixed(2)})`);
  assert.ok(gravel.v > mud.v, `gravel (${gravel.v.toFixed(2)}) > mud (${mud.v.toFixed(2)})`);
  assert.ok(grass.v > mud.v, `grass (${grass.v.toFixed(2)}) > mud (${mud.v.toFixed(2)})`);
  assert.ok(mud.wheelSlip > gravel.wheelSlip, `mud wheelSlip (${mud.wheelSlip.toFixed(2)}) > gravel wheelSlip (${gravel.wheelSlip.toFixed(2)})`);
});

test('landing from high jump triggers progressive grip recovery back to full traction', () => {
  const s = createVehicleState(0, 0, 5.5, 0);
  const dropQ = flatQuery({ groundAt: (x, z) => (z < -1 ? 0 : 5.5) });
  s.vz = -19; s.v = 19;
  runSteps(s, { gas: 1, brk: 0, steerTarget: 0 }, dropQ, 6, 0.03);
  assert.ok(s.airborne, 'expected vehicle airborne off high lip');

  let minGripOnLand = 1.0;
  for (let i = 0; i < 60; i++) {
    stepVehiclePhysics(s, { gas: 0, brk: 0, steerTarget: 0 }, dropQ, 0.025);
    if (!s.airborne && s.landGripRecover < minGripOnLand) minGripOnLand = s.landGripRecover;
  }
  assert.ok(minGripOnLand < 0.95, `expected softened traction right after hard landing, got ${minGripOnLand.toFixed(2)}`);
  assert.ok(s.landGripRecover > 0.98, `expected traction to recover progressively to ~1.0, got ${s.landGripRecover.toFixed(2)}`);
});

test('per-level gripScale and mudDrag scale traction and mud resistance cleanly', () => {
  const sNormal = createVehicleState(0, 0, 0, 0);
  const sLowGrip = createVehicleState(0, 0, 0, 0);
  sNormal.vx = 6; sNormal.vz = -16; sNormal.v = 16;
  sLowGrip.vx = 6; sLowGrip.vz = -16; sLowGrip.v = 16;
  runSteps(sNormal, { gas: 1, brk: 0, steerTarget: 0 }, flatQuery({ surfaceAt: () => 'gravel', onRoadAt: () => false, gripScale: 1.0 }), 12, 0.03);
  runSteps(sLowGrip, { gas: 1, brk: 0, steerTarget: 0 }, flatQuery({ surfaceAt: () => 'gravel', onRoadAt: () => false, gripScale: 0.72 }), 12, 0.03);
  assert.ok(Math.abs(sLowGrip.slipAngle) > Math.abs(sNormal.slipAngle), 'lower gripScale produces wider drift slip angle');

  const mEasy = createVehicleState(0, 0, 0, 0);
  const mHeavy = createVehicleState(0, 0, 0, 0);
  mEasy.vz = -12; mEasy.v = 12;
  mHeavy.vz = -12; mHeavy.v = 12;
  runSteps(mEasy, { gas: 0, brk: 0, steerTarget: 0 }, flatQuery({ surfaceAt: () => 'mud', onRoadAt: () => false, mudDrag: 1.0 }), 25, 0.03);
  runSteps(mHeavy, { gas: 0, brk: 0, steerTarget: 0 }, flatQuery({ surfaceAt: () => 'mud', onRoadAt: () => false, mudDrag: 1.45 }), 25, 0.03);
  assert.ok(mHeavy.v < mEasy.v, `higher mudDrag slows vehicle more in mud: heavy=${mHeavy.v.toFixed(2)}, easy=${mEasy.v.toFixed(2)}`);
});

test('mid-air steering rolls and turns smoothly without complete flipping', () => {
  const dropQ = flatQuery({ groundAt: (x, z) => (z < -1 ? 0 : 8) });
  const s = createVehicleState(0, 0, 8, 0);
  s.vx = 0; s.vz = -20; s.v = 20;
  runSteps(s, { gas: 1, brk: 0, steerTarget: 0 }, dropQ, 4, 0.03);
  assert.ok(s.airborne, 'expected airborne state');
  const yawStart = s.a;
  runSteps(s, { gas: 1, brk: 0, steerTarget: 1 }, dropQ, 8, 0.03);
  assert.ok(s.a > yawStart + 0.04, 'expected mid-air steer yaw adjustment');
  assert.ok(Math.abs(s.pitch) < 0.65 && Math.abs(s.roll) < 0.60, 'expected pitch and roll bounded without full flip');
});

test('instant brake bite decelerates strongly on the very first frame of input', () => {
  const s = createVehicleState(0, 0, 0, 0);
  const q = flatQuery({ surfaceAt: () => 'road' });
  s.vz = -22; s.v = 22;
  stepVehiclePhysics(s, { gas: 0, brk: 1, steerTarget: 0 }, q, 0.03);
  const firstFrameDrop = 22 - s.v;
  assert.ok(firstFrameDrop >= 0.45, `expected strong immediate first-frame brake bite >= 0.45 m/s, got ${firstFrameDrop.toFixed(3)}`);
  assert.equal(s.braking, true, 'expected braking flag immediately active');
});

test('per-wheel waterSurfaceAt measures submergence vs terrain height and applies water drag', () => {
  const s = createVehicleState(0, 0, 0, 0);
  s.vz = -16; s.v = 16;
  const riverQ = flatQuery({
    groundAt: (x, z) => (z < -0.5 ? -0.45 : 0.1),
    waterSurfaceAt: () => 0.05,
    onRoadAt: () => false,
  });
  stepVehiclePhysics(s, { gas: 0, brk: 0, steerTarget: 0 }, riverQ, 0.03);
  assert.ok(s.wheelDepth.FL > 0.35, `expected front wheel submerged in river dip, got ${s.wheelDepth.FL}`);
  assert.equal(s.wheelDepth.RL, 0, `expected rear wheel still on dry bank, got ${s.wheelDepth.RL}`);
  assert.ok(s.waterSplash > 0.2, `expected active water splash on front wheel entry, got ${s.waterSplash}`);
});

test('OBB collision prevents front/rear overhang from penetrating obstacles and records directional hit zone', () => {
  // Front collision against rock at z = -2.6 (car heading 0 faces -Z)
  const frontCar = createVehicleState(0, 0.5, 0, 0);
  frontCar.vz = -14;
  frontCar.v = 14;
  stepVehiclePhysics(frontCar, { gas: 0, brk: 0, steerTarget: 0 }, flatQuery({ obstacles: [{ x: 0, z: -2.6, r: 1.0, type: 'rock', hp: 1 }] }), 0.03);
  assert.ok(frontCar.crashEvents.length > 0, 'front impact should emit crashEvent');
  assert.ok(Math.abs(frontCar.z - (-2.6)) >= 1.0 + 1.94 - 0.05, `front bumper must stop outside rock OBB edge, got gap=${Math.abs(frontCar.z + 2.6)}`);
  assert.equal(frontCar.lastHitZone, 'front');
  assert.ok(frontCar.zoneDamage.front > 0 && frontCar.zoneDamage.rear === 0, 'front crash only damages front zone');

  // Left broadside collision (car heading 0, obstacle on left -X)
  const leftCar = createVehicleState(0, 0, 0, 0);
  leftCar.vx = -10;
  stepVehiclePhysics(leftCar, { gas: 0, brk: 0, steerTarget: 0 }, flatQuery({ obstacles: [{ x: -2.1, z: 0, r: 1.0, type: 'rock', hp: 1 }] }), 0.03);
  assert.ok(leftCar.crashEvents.length > 0, 'left impact should emit crashEvent');
  assert.equal(leftCar.lastHitZone, 'left');
  assert.ok(leftCar.zoneDamage.left > 0 && leftCar.zoneDamage.right === 0, 'left crash only damages left zone');

  // Rear collision while reversing (car heading 0, reversing toward +Z rock)
  const rearCar = createVehicleState(0, -3.0, 0, 0);
  rearCar.vz = 10;
  rearCar.v = -10;
  stepVehiclePhysics(rearCar, { gas: 0, brk: 1, steerTarget: 0 }, flatQuery({ obstacles: [{ x: 0, z: 0, r: 1.0, type: 'rock', hp: 1 }] }), 0.03);
  assert.ok(rearCar.crashEvents.length > 0, 'rear impact should emit crashEvent');
  assert.equal(rearCar.lastHitZone, 'rear');
  assert.ok(rearCar.zoneDamage.rear > 0 && rearCar.zoneDamage.front === 0, 'rear crash only damages rear zone');
});

test('playtest: permanent rigid trees block and deflect airborne cars off canopy and trunk with crash damage', () => {
  // Scenario A: Vehicle airborne off jump slams toward a tree trunk/crown
  const treeObs = { x: 0, z: -8, r: 1.2, type: 'pine', hp: 1, broken: false, sW: 1.4, sH: 1.5 };
  const airCar = createVehicleState(0, -2.5, 4.5, 0);
  airCar.airborne = true;
  airCar.vz = -18;
  airCar.vy = -2.2;
  airCar.v = 18;
  let carTookCrash = false;
  let deflectedOut = false;
  let minCenterDist = Infinity;
  for (let i = 0; i < 20; i++) {
    stepVehiclePhysics(airCar, { gas: 1, brk: 0, steerTarget: 0 }, flatQuery({ obstacles: [treeObs] }), 0.02);
    const dist = Math.hypot(airCar.x - treeObs.x, airCar.z - treeObs.z);
    if (dist < minCenterDist) minCenterDist = dist;
    if (airCar.carDamage > 0.05 && airCar.crashEvents.length > 0) carTookCrash = true;
    if (airCar.vz > 1.0) deflectedOut = true;
  }
  assert.equal(treeObs.broken, false, 'trees must stay permanently rigid and never break');
  assert.equal(treeObs.hp, 1, 'trees must remain at full HP');
  assert.equal(carTookCrash, true, 'airborne hit against tree must crash and damage the car');
  assert.equal(deflectedOut, true, 'airborne hit against tree must deflect the vehicle outward');
  assert.ok(minCenterDist >= treeObs.r + 1.0, `airborne car must never clip inside tree center, minDist=${minCenterDist.toFixed(2)}`);

  // Scenario B: Vehicle dropping vertically from the air onto wide upper tree canopy
  const dropTree = { x: 0, z: -10, r: 1.1, type: 'pine', hp: 1, broken: false, sW: 1.5, sH: 1.3 };
  const dropCar = createVehicleState(0, -10.8, 12.6, 0);
  dropCar.airborne = true;
  dropCar.vz = -4;
  dropCar.vy = -10.5;
  dropCar.v = 4;
  let dropHit = false;
  for (let i = 0; i < 25; i++) {
    stepVehiclePhysics(dropCar, { gas: 0, brk: 0, steerTarget: 0 }, flatQuery({ obstacles: [dropTree] }), 0.02);
    if (dropCar.hitEvents.length > 0) dropHit = true;
  }
  assert.equal(dropTree.broken, false, 'canopy-struck tree must remain permanently rigid');
  assert.equal(dropHit, true, 'landing from air onto a tree canopy must trigger impact event');
  assert.ok(dropCar.carDamage > 0.05, 'airborne landing onto tree canopy must inflict crash damage');
  assert.ok(Math.hypot(dropCar.x - dropTree.x, dropCar.z - dropTree.z) >= dropTree.r + 1.2, 'car dropping onto tree must be pushed clear outside trunk/canopy');
});

test('playtest: displaced rigid obstacle stays solid at live position and shoves on second impact', () => {
  const displacedRock = {
    x: 0, z: -20, curX: 0, curZ: -6.0, curGroundY: 0,
    r: 1.1, type: 'rock', hp: 0, broken: true, hitCooldown: 0,
  };
  const car = createVehicleState(0, -1.5, 0, 0);
  car.vz = -14;
  car.v = 14;
  let gotShove = false;
  for (let i = 0; i < 15; i++) {
    stepVehiclePhysics(car, { gas: 0, brk: 0, steerTarget: 0 }, flatQuery({ obstacles: [displacedRock], activeCollapses: [displacedRock] }), 0.02);
    if (car.hitEvents.some((e) => e.shove && e.obstacle === displacedRock)) {
      gotShove = true;
      break;
    }
  }
  assert.equal(gotShove, true, 'second pass into displaced rock must collide rigidly and emit shove event');
});


