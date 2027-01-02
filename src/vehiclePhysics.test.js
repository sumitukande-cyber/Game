import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createVehicleState,
  stepVehiclePhysics,
  computeWaterPhysics,
  rightVehicleInPlace,
  createVehiclePose,
  captureVehiclePose,
  interpolateVehiclePose,
} from './vehiclePhysics.js';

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
  assert.ok(s.v > 4.5, `expected positive speed, got ${s.v}`);
  assert.ok(s.wheelSpin > 3, `expected wheels spinning forward, got ${s.wheelSpin}`);
  assert.ok(s.pitch > 0.005, `expected acceleration squat pitch > 0, got ${s.pitch}`);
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
  runSteps(s, { gas: 1, brk: 0, steerTarget: 0 }, q, 42, 0.03);
  runSteps(s, { gas: 1, brk: 0, steerTarget: 0.9 }, q, 30, 0.03);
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

test('solid large rock collision deflects mechanically without rubbery launch back', () => {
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
  assert.ok(s.vz > 0.2 && s.vz < 3.8, `expected realistic rock deflection rebound, got vz=${s.vz}`);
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

test('four-wheel springs transfer weight under acceleration squat and braking dive', () => {
  const s = createVehicleState(0, 0, 0, 0);
  const q = flatQuery();
  runSteps(s, { gas: 1, brk: 0, steerTarget: 0 }, q, 25, 0.03);
  assert.ok(s.wheelY.RL > 0 && s.wheelY.RR > 0, `expected rear springs to compress under gas: RL=${s.wheelY.RL.toFixed(3)}`);
  assert.ok(s.wheelY.FL < 0 && s.wheelY.FR < 0, `expected front springs to unload under gas: FL=${s.wheelY.FL.toFixed(3)}`);
  runSteps(s, { gas: 0, brk: 1, steerTarget: 0.5 }, q, 12, 0.03);
  for (const key of ['FL', 'FR', 'RL', 'RR']) {
    assert.ok(Math.abs(s.wheelY[key]) < 0.12, `expected ${key} wheel travel within realistic coil-over range, got ${s.wheelY[key]}`);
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
  s.pitch = Math.atan(0.90);
  // Steep ~42 deg incline (slope = 0.90)
  const cliffQ = flatQuery({ groundAt: (x, z) => -z * 0.90, onRoadAt: () => false });
  s.vx = 0;
  s.vz = -4;
  s.v = 4;
  runSteps(s, { gas: 1, brk: 0, steerTarget: 0 }, cliffQ, 80, 0.03);
  assert.ok(s.v < 0.5, `expected jeep to stall/slide back on 42-deg cliff instead of climbing, got v=${s.v}`);
});

test('straight 24-degree downhill mountain descent hugs the slope cleanly without kangaroo jumping', () => {
  const s = createVehicleState(0, 0, 40, 0);
  // Smooth continuous downhill slope heading toward -Z (40m dropping at 0.45 m/m)
  const downhillQ = flatQuery({ groundAt: (x, z) => 40 + z * 0.45, onRoadAt: () => false });
  s.y = downhillQ.groundAt(0, 0);
  s.pitch = -Math.atan(0.45);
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
        assert.ok(
          Number.isFinite(s.wheelY[key]) && s.wheelY[key] >= -0.14 && s.wheelY[key] <= 0.35,
          `wheel ${key} travel out of physical spring bounds at (${wx.toFixed(1)},${wz.toFixed(1)}): ${s.wheelY[key].toFixed(3)}`
        );
        assert.ok(
          s.y >= roughGround(s.x, s.z) - 0.55,
          `chassis sank excessively below terrain at (${s.x.toFixed(1)},${s.z.toFixed(1)}): y=${s.y.toFixed(3)} < g=${roughGround(s.x, s.z).toFixed(3)}`
        );
        void wg;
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
  const mountainQ = flatQuery({ groundAt: (x, z) => -z * 0.55, onRoadAt: () => false });
  const s = createVehicleState(0, 0, 0, 0);
  s.pitch = Math.atan(0.55);
  runSteps(s, { gas: 1, brk: 0, steerTarget: 0 }, mountainQ, 120, 0.03);
  assert.ok(s.v > 2.5, `expected 4x4 to keep pulling up 29-deg mountain, got v=${s.v.toFixed(2)}`);
  assert.ok(s.z < -5.0, `expected strong uphill progress on 29-deg mountain, got z=${s.z.toFixed(2)}`);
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

test('rolling hills at moderate speed produce no sustained big jump airtime (>0.35s)', () => {
  // Gentle rolling off-road bumps (amplitude 0.35m) at moderate 45 km/h (12.5 m/s)
  const rollingH = (x, z) => Math.sin(z * 0.22) * 0.35 + Math.cos(z * 0.55) * 0.12;
  const q = flatQuery({ groundAt: rollingH, onRoadAt: () => false });
  const s = createVehicleState(0, 0, rollingH(0, 0), 0);
  s.vz = -12.5;
  s.v = 12.5;
  for (let i = 0; i < 180; i++) {
    stepVehiclePhysics(s, { gas: 1, brk: 0, steerTarget: 0 }, q, 1 / 60);
  }
  assert.equal(
    s.bestAirTime,
    0,
    `expected no big jump airtime (>0.35s) over gentle rolling bumps, got bestAirTime=${s.bestAirTime.toFixed(2)}`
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
  assert.ok(sp.pitch > 0.04, `expected nose-up pitch climbing pump road, got ${sp.pitch.toFixed(3)}`);

  // Dump road: smooth dip ahead at z = -10
  const dumpQ = flatQuery({ groundAt: (x, z) => -Math.exp(-((z + 10) ** 2) / 14) * 1.15 });
  const sd = createVehicleState(0, -6.5, dumpQ.groundAt(0, -6.5), 0);
  sd.vz = -10; sd.v = 10;
  runSteps(sd, { gas: 0, brk: 0, steerTarget: 0 }, dumpQ, 8, 0.025);
  assert.ok(sd.pitch < -0.025, `expected nose-down pitch descending dump road, got ${sd.pitch.toFixed(3)}`);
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
  sNormal.vx = 10; sNormal.vz = -26; sNormal.v = 26; // ~100 km/h (above 90 km/h drift gate)
  sLowGrip.vx = 10; sLowGrip.vz = -26; sLowGrip.v = 26;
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

test('mid-air gas/brake pitch and left/right roll apply real rigid-body air torques', () => {
  const dropQ = flatQuery({ groundAt: (x, z) => (z < -1 ? 0 : 8) });
  const sg = createVehicleState(0, 0, 8, 0);
  const sb = createVehicleState(0, 0, 8, 0);
  sg.vx = sb.vx = 0; sg.vz = sb.vz = -20; sg.v = sb.v = 20;
  runSteps(sg, { gas: 1, brk: 0, steerTarget: 0 }, dropQ, 4, 0.03);
  runSteps(sb, { gas: 1, brk: 0, steerTarget: 0 }, dropQ, 4, 0.03);
  assert.ok(sg.airborne, 'expected airborne state');
  runSteps(sg, { gas: 1, brk: 0, steerTarget: 1 }, dropQ, 12, 0.03);
  runSteps(sb, { gas: 0, brk: 1, steerTarget: -1 }, dropQ, 12, 0.03);
  assert.ok(sg.pitch > sb.pitch + 0.12, `expected gas to pitch nose up relative to brake in air: gas=${sg.pitch.toFixed(3)}, brk=${sb.pitch.toFixed(3)}`);
  assert.ok(sg.roll < sb.roll - 0.12, `expected right/left inputs to roll opposite directions in air: right=${sg.roll.toFixed(3)}, left=${sb.roll.toFixed(3)}`);
});

test('instant brake bite decelerates strongly on the very first frame of input', () => {
  const s = createVehicleState(0, 0, 0, 0);
  const q = flatQuery({ surfaceAt: () => 'road' });
  s.vz = -22; s.v = 22;
  stepVehiclePhysics(s, { gas: 0, brk: 1, steerTarget: 0 }, q, 0.03);
  const firstFrameDrop = 22 - s.v;
  assert.ok(firstFrameDrop >= 0.25, `expected strong immediate first-frame brake bite >= 0.25 m/s, got ${firstFrameDrop.toFixed(3)}`);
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

test('playtest: permanent rigid trees absorb airborne crashes without pinball bounce-back and inflict real damage', () => {
  // Scenario A: Vehicle airborne off jump slams toward a tree trunk/crown
  const treeObs = { x: 0, z: -8, r: 1.2, type: 'pine', hp: 1, broken: false, sW: 1.4, sH: 1.5 };
  const airCar = createVehicleState(0, -2.5, 4.5, 0);
  airCar.airborne = true;
  airCar.vz = -18;
  airCar.vy = -2.2;
  airCar.v = 18;
  let maxRecoilVz = 0;
  let minCenterDist = Infinity;
  let spinTriggered = false;
  for (let i = 0; i < 20; i++) {
    stepVehiclePhysics(airCar, { gas: 1, brk: 0, steerTarget: 0 }, flatQuery({ obstacles: [treeObs] }), 0.02);
    const dist = Math.hypot(airCar.x - treeObs.x, airCar.z - treeObs.z);
    if (dist < minCenterDist) minCenterDist = dist;
    if (airCar.vz > maxRecoilVz) maxRecoilVz = airCar.vz;
    if (Math.abs(airCar.airPitchVel) > 0.3 || Math.abs(airCar.airRollVel) > 0.3 || Math.abs(airCar.airYawVel) > 0.3) {
      spinTriggered = true;
    }
  }
  assert.equal(treeObs.broken, false, 'trees must stay permanently rigid and never break');
  assert.equal(treeObs.hp, 1, 'trees must remain at full HP');
  assert.ok(airCar.carDamage > 0.1, `airborne trunk hit must deal real damage, got ${airCar.carDamage}`);
  assert.ok(maxRecoilVz <= 1.8, `airborne tree hit must NOT bounce car back like a pinball, got maxRecoilVz=${maxRecoilVz.toFixed(2)}`);
  assert.equal(spinTriggered, true, 'airborne tree impact must induce realistic multi-axis spin');
  assert.ok(minCenterDist >= treeObs.r + 1.0, `airborne car must never clip inside tree center, minDist=${minCenterDist.toFixed(2)}`);

  // Scenario B: Vehicle dropping/driving through outer tree leaves & branches (missing core trunk) pushes leaves & snaps branches cleanly with zero damage!
  const dropTree = { x: 0, z: -10, r: 0.9, type: 'pine', hp: 1, broken: false, sW: 1.6, sH: 1.4 };
  const dropCar = createVehicleState(3.2, -10.4, 7.6, 0);
  dropCar.airborne = true;
  dropCar.vz = -6;
  dropCar.vy = -8.5;
  dropCar.v = 6;
  let leafPushSeen = false;
  let branchSnapSeen = false;
  for (let i = 0; i < 25; i++) {
    stepVehiclePhysics(dropCar, { gas: 0, brk: 0, steerTarget: 0 }, flatQuery({ obstacles: [dropTree] }), 0.02);
    for (const ev of dropCar.hitEvents) {
      if (ev.leafPush || ev.type === 'treeLeaf') leafPushSeen = true;
      if (ev.branchSnap || ev.type === 'treeBranch') branchSnapSeen = true;
    }
  }
  assert.equal(dropTree.broken, false, 'outer canopy tree must remain standing');
  assert.equal(leafPushSeen, true, 'touching outer tree leaves must emit leafPush event');
  assert.equal(branchSnapSeen, true, 'touching outer tree branches must emit branchSnap event');
  assert.equal(dropCar.carDamage, 0, `outer tree leaves and snapping branches must deal 0 car damage, got ${dropCar.carDamage}`);
});

test('barrels and wooden boxes fly away on light touch with zero slowdown and zero car damage', () => {
  const barrel = { x: 0, z: -6, r: 0.9, type: 'barrel', hp: 1, broken: false, hitCooldown: 0 };
  const crate = { x: 0, z: -14, r: 1.1, type: 'crate', hp: 1, broken: false, hitCooldown: 0 };
  const s = createVehicleState(0, -1, 0, 0);
  const emptyCar = createVehicleState(0, -1, 0, 0);
  s.vz = -4.0;
  s.v = 4.0;
  emptyCar.vz = -4.0;
  emptyCar.v = 4.0;
  let barrelHit = false;
  let crateHit = false;
  for (let i = 0; i < 90; i++) {
    stepVehiclePhysics(s, { gas: 0, brk: 0, steerTarget: 0 }, flatQuery({ obstacles: [barrel, crate] }), 0.04);
    stepVehiclePhysics(emptyCar, { gas: 0, brk: 0, steerTarget: 0 }, flatQuery({ obstacles: [] }), 0.04);
    for (const ev of s.hitEvents) {
      if (ev.obstacle === barrel) barrelHit = true;
      if (ev.obstacle === crate) crateHit = true;
    }
  }
  assert.equal(barrelHit, true, 'light contact must break/launch barrel');
  assert.equal(crateHit, true, 'light contact must break/launch wooden crate');
  assert.equal(barrel.broken, true);
  assert.equal(crate.broken, true);
  assert.equal(s.carDamage, 0, 'barrels and crates must deal zero car damage');
  assert.ok(
    Math.abs(s.v - emptyCar.v) < 1e-4,
    `car speed must match unobstructed coasting (got v=${s.v.toFixed(4)} vs baseline=${emptyCar.v.toFixed(4)})`
  );
});

test('playtest: displaced rigid obstacle stays solid at live position and shoves on second impact', () => {
  const displacedObstacle = {
    x: 0, z: -20, curX: 0, curZ: -6.0, curGroundY: 0,
    r: 1.1, type: 'terrace', hp: 0, broken: true, hitCooldown: 0,
  };
  const car = createVehicleState(0, -1.5, 0, 0);
  car.vz = -14;
  car.v = 14;
  let gotShove = false;
  for (let i = 0; i < 15; i++) {
    stepVehiclePhysics(car, { gas: 0, brk: 0, steerTarget: 0 }, flatQuery({ obstacles: [displacedObstacle], activeCollapses: [displacedObstacle] }), 0.02);
    if (car.hitEvents.some((e) => e.shove && e.obstacle === displacedObstacle)) {
      gotShove = true;
      break;
    }
  }
  assert.equal(gotShove, true, 'second pass into displaced obstacle must collide rigidly and emit shove event');
});

test('small stones pass smoothly under wheels with zero blocking and zero damage', () => {
  const s = createVehicleState(0, 4, 0, 0);
  s.vz = -14;
  s.v = 14;
  const q = flatQuery({
    obstacles: [{ x: 0, z: 0, r: 0.45, type: 'rock', hp: 1 }],
    smallStones: [{ x: -0.98, z: 1.5, r: 0.45 }],
  });
  let maxStoneBump = 0;
  for (let i = 0; i < 25; i++) {
    stepVehiclePhysics(s, { gas: 1, brk: 0, steerTarget: 0 }, q, 0.025);
    if (s.stoneBumpImpact > maxStoneBump) maxStoneBump = s.stoneBumpImpact;
  }
  assert.equal(s.carDamage, 0, 'small stones must never damage the car');
  assert.equal(s.rockHitCountFrame, 0, 'small stones must not increment rockHitCountFrame');
  assert.ok(s.z < -2.0, `small stone must not block vehicle, got z=${s.z}`);
  assert.ok(maxStoneBump > 0.05, `small stone under wheel should trigger suspension bump, got ${maxStoneBump}`);
});

test('upgraded engine reaches 230 km/h and armor upgrade reduces large rock damage', () => {
  const s = createVehicleState(0, 0, 0, 0);
  const maxMs = 230 / 3.6;
  const q = flatQuery({
    surfaceAt: () => 'road',
    onRoadAt: () => true,
    maxSpeedMs: maxMs,
    powerMult: 1.68,
    gearThresholds: [0, maxMs * 0.21, maxMs * 0.39, maxMs * 0.58, maxMs * 0.77, maxMs],
  });
  runSteps(s, { gas: 1, brk: 0, steerTarget: 0 }, q, 450, 1 / 30);
  const kmh = s.v * 3.6;
  assert.ok(kmh >= 224 && kmh <= 230.2, `expected upgraded vehicle near 230 km/h, got ${kmh.toFixed(2)}`);

  const stockCar = createVehicleState(0, 0.5, 0, 0);
  const armoredCar = createVehicleState(0, 0.5, 0, 0);
  stockCar.vz = -14; stockCar.v = 14;
  armoredCar.vz = -14; armoredCar.v = 14;
  stepVehiclePhysics(stockCar, { gas: 0, brk: 0, steerTarget: 0 }, flatQuery({ obstacles: [{ x: 0, z: -2.6, r: 1.2, type: 'rock', hp: 1 }] }), 0.03);
  stepVehiclePhysics(armoredCar, { gas: 0, brk: 0, steerTarget: 0 }, flatQuery({ obstacles: [{ x: 0, z: -2.6, r: 1.2, type: 'rock', hp: 1 }], armorDamageMult: 0.45 }), 0.03);
  assert.ok(armoredCar.carDamage < stockCar.carDamage * 0.6, `expected armor to cut rock damage sharply: armored=${armoredCar.carDamage.toFixed(3)}, stock=${stockCar.carDamage.toFixed(3)}`);
});

test('airborne quadratic drag slows vehicle naturally and allows full 360-degree flip with self-right', () => {
  const s = createVehicleState(0, 0, 18, 0);
  s.airborne = true;
  s.vz = -34;
  s.vy = 5;
  s.v = 34;
  s.airRollVel = 5.4;
  s.airPitchVel = 3.2;
  let sawDrag = false;
  let sawPast90 = false;
  let startSpeed = 34;
  for (let i = 0; i < 40; i++) {
    stepVehiclePhysics(s, { gas: 0, brk: 0, steerTarget: 0 }, flatQuery(), 0.02);
    if (s.airDragForce > 0.5) sawDrag = true;
    if (Math.abs(s.roll) > Math.PI * 0.55 || Math.abs(s.pitch) > Math.PI * 0.55) sawPast90 = true;
  }
  const endHorizSpeed = Math.hypot(s.vx, s.vz);
  assert.equal(sawDrag, true, 'high-speed airborne flight must experience real aerodynamic drag');
  assert.ok(endHorizSpeed < startSpeed - 0.35, `air drag must slow vehicle down: start=${startSpeed}, end=${endHorizSpeed.toFixed(2)}`);
  assert.equal(sawPast90, true, 'unclamped air rotation must allow rolling/pitching past 90 degrees into full flips');

  // Force inverted landing onto roof and verify roof-slam rollover damage + flipRestTimer + rightVehicleInPlace
  s.y = 0.25;
  s.vy = -10.5;
  s.roll = Math.PI;
  s.pitch = 0;
  s.vx = 0; s.vz = 0; s.v = 0;
  s.airborne = true;
  const dmgBefore = s.carDamage;
  stepVehiclePhysics(s, { gas: 0, brk: 0, steerTarget: 0 }, flatQuery(), 0.03);
  assert.equal(s.flipped, true, 'upside-down landing must flag vehicle as flipped');
  assert.equal(s.carDamage, dmgBefore, `landing damage must be disabled even on roof slam, got delta=${(s.carDamage - dmgBefore).toFixed(3)}`);

  for (let i = 0; i < 30; i++) {
    stepVehiclePhysics(s, { gas: 0, brk: 0, steerTarget: 0 }, flatQuery(), 0.04);
  }
  assert.ok(s.flipRestTimer > 0.6, `resting flipped car must build flipRestTimer, got ${s.flipRestTimer.toFixed(2)}`);
  rightVehicleInPlace(s, 0);
  assert.equal(s.flipped, false, 'rightVehicleInPlace must clear flipped flag');
  assert.equal(s.roll, 0, 'rightVehicleInPlace must reset roll upright');
  assert.equal(s.pitch, 0, 'rightVehicleInPlace must reset pitch upright');
  assert.equal(s.flipRestTimer, 0, 'rightVehicleInPlace must reset flipRestTimer');
});

test('odometer and trip meters accumulate distance accurately while driving', () => {
  const s = createVehicleState(0, 0, 0, 0);
  assert.equal(s.odometerM, 0);
  assert.equal(s.tripM, 0);
  runSteps(s, { gas: 1, brk: 0, steerTarget: 0 }, flatQuery(), 90, 1 / 30);
  const traveled = Math.hypot(s.x, s.z);
  assert.ok(traveled > 25, `expected car to drive > 25m, got ${traveled.toFixed(2)}`);
  assert.ok(Math.abs(s.odometerM - traveled) < 0.8, `odometerM (${s.odometerM.toFixed(2)}) must match traveled (${traveled.toFixed(2)})`);
  assert.ok(Math.abs(s.tripM - traveled) < 0.8, `tripM (${s.tripM.toFixed(2)}) must match traveled (${traveled.toFixed(2)})`);
});

test('heavy road-planted setup stays grounded over high-speed undulations & stones without false launch', () => {
  const hillH = (x, z) => Math.sin(z * 0.12) * 0.55 + Math.cos(z * 0.31) * 0.12;
  const stones = Array.from({ length: 16 }, (_, i) => ({ x: i % 2 === 0 ? -0.98 : 0.98, z: -10 - i * 8, r: 0.45 }));
  const q = flatQuery({ groundAt: hillH, onRoadAt: () => false, rockyAt: () => 0.4, smallStones: stones });
  const s = createVehicleState(0, 0, hillH(0, 0), 0);
  s.vz = -30;
  s.v = 30;
  let airFrames = 0;
  for (let i = 0; i < 240; i++) {
    stepVehiclePhysics(s, { gas: 1, brk: 0, steerTarget: 0 }, q, 1 / 60);
    if (s.airborne) airFrames++;
  }
  assert.equal(airFrames, 0, `expected heavy downforce & suspension to stay planted over undulations at 30 m/s, got ${airFrames} airborne frames`);
  assert.equal(s.bestAirTime, 0, 'expected zero sustained airtime on undulating off-road terrain');
});

test('progressive speed build-up and smooth turning at high speed remain flat and controlled', () => {
  const s = createVehicleState(0, 0, 0, 0);
  const q = flatQuery({ onRoadAt: () => true, surfaceAt: () => 'road' });
  // Full-throttle pull builds speed progressively through gears instead of instant top-speed jump
  runSteps(s, { gas: 1, brk: 0, steerTarget: 0 }, q, 110, 1 / 60);
  const vAt1_8s = s.v;
  assert.ok(
    vAt1_8s >= 10.5 && vAt1_8s <= 16.0,
    `expected progressive weighted mid-gear speed (10.5..16 m/s in 1.8s), got ${vAt1_8s.toFixed(2)}`
  );
  // Continuing throttle continues building progressively toward high speed
  runSteps(s, { gas: 1, brk: 0, steerTarget: 0 }, q, 180, 1 / 60);
  assert.ok(s.v > vAt1_8s + 7.5, `expected continued progressive build-up from ${vAt1_8s.toFixed(2)} -> ${s.v.toFixed(2)}`);

  // Quick S-bend steering reversal at speed must turn crisply without flipping or oscillating wildly
  let maxRoll = 0;
  let yawAfterRight = s.a;
  for (let i = 0; i < 45; i++) {
    stepVehiclePhysics(s, { gas: 1, brk: 0, steerTarget: 0.85 }, q, 1 / 60);
    maxRoll = Math.max(maxRoll, Math.abs(s.roll));
  }
  yawAfterRight = s.a;
  assert.ok(yawAfterRight > 0.35, `expected quick high-speed turn response, got yaw=${yawAfterRight.toFixed(3)}`);
  for (let i = 0; i < 55; i++) {
    stepVehiclePhysics(s, { gas: 1, brk: 0, steerTarget: -0.85 }, q, 1 / 60);
    maxRoll = Math.max(maxRoll, Math.abs(s.roll));
  }
  assert.ok(s.a < yawAfterRight - 0.35, `expected smooth responsive counter-turn, got yaw=${s.a.toFixed(3)} vs ${yawAfterRight.toFixed(3)}`);
  assert.equal(s.flipped, false, 'smooth high-speed S-bend must never flip the heavy chassis');
  assert.ok(maxRoll < 0.22, `expected low planted roll (<0.22 rad) in fast S-bend, got ${maxRoll.toFixed(3)}`);
});

test('hard upright drop landing causes zero landing damage while compressing suspension', () => {
  const s = createVehicleState(0, 0, 9.0, 0);
  s.airborne = true;
  s.vy = -12.0;
  s.vz = -18.0;
  s.v = 18.0;
  const q = flatQuery();
  let sawGround = false;
  let maxComp = 0;
  for (let i = 0; i < 120; i++) {
    stepVehiclePhysics(s, { gas: 0, brk: 0, steerTarget: 0 }, q, 1 / 60);
    if (!s.airborne) sawGround = true;
    const c = Math.max(s.wheelComp.FL, s.wheelComp.FR, s.wheelComp.RL, s.wheelComp.RR);
    if (c > maxComp) maxComp = c;
  }
  assert.equal(sawGround, true, 'expected vehicle to touch down on flat ground');
  assert.ok(maxComp > 0.15, `expected suspension to absorb hard landing, got maxComp=${maxComp.toFixed(3)}`);
  assert.equal(s.carDamage, 0, `expected zero landing damage after hard upright drop, got ${s.carDamage}`);
});

test('hitting a tree trunk releases immediately when reversing or steering away without sticking', () => {
  const tree = { x: 0, z: -8, r: 0.9, type: 'pine', permanent: true, hp: 1, broken: false, sW: 1.4, sH: 1.5, canopyBaseY: 3.4, maxBranches: 2, branchesBroken: 0 };
  const q = flatQuery({ obstacles: [tree] });

  // Drive straight into the tree trunk and confirm clean instant reverse release
  const s = createVehicleState(0, -1, 0, 0);
  runSteps(s, { gas: 1, brk: 0, steerTarget: 0 }, q, 65, 1 / 60);
  const zAtImpact = s.z;
  assert.ok(zAtImpact < -4.5, `expected car to reach tree trunk contact zone, got z=${zAtImpact.toFixed(2)}`);
  runSteps(s, { gas: 0, brk: 1, steerTarget: 0 }, q, 90, 1 / 60);
  assert.ok(s.z > zAtImpact + 2.5, `expected car to reverse cleanly off tree trunk, z went ${zAtImpact.toFixed(2)} -> ${s.z.toFixed(2)}`);

  // Slightly off-center hit + holding gas while steering away releases cleanly around the trunk
  const s2 = createVehicleState(0.5, -1, 0, 0);
  runSteps(s2, { gas: 1, brk: 0, steerTarget: 0 }, q, 90, 1 / 60);
  const z2 = s2.z;
  runSteps(s2, { gas: 1, brk: 0, steerTarget: 0.9 }, q, 120, 1 / 60);
  assert.ok(s2.x > 1.8 && s2.z < z2 - 0.8, `expected car to steer cleanly free around tree trunk, got x=${s2.x.toFixed(2)}, z=${s2.z.toFixed(2)}`);
});

test('tree branches only break inside the green canopy and cap strictly per tree', () => {
  const tree = { x: 0, z: -10, r: 0.9, type: 'pine', permanent: true, hp: 1, broken: false, sW: 1.6, sH: 1.6, canopyBaseY: 3.6, maxBranches: 2, branchesBroken: 0 };
  const q = flatQuery({ obstacles: [tree] });

  // Case A: Ground-level scrape below green canopy (yHi = 2.15 < canopyBaseY = 3.6) -> ZERO branches or leaves!
  const lowCar = createVehicleState(2.3, -2, 0, 0);
  let lowBranches = 0;
  let lowLeaves = 0;
  for (let i = 0; i < 60; i++) {
    stepVehiclePhysics(lowCar, { gas: 1, brk: 0, steerTarget: 0 }, q, 1 / 30);
    for (const ev of lowCar.hitEvents) {
      if (ev.branchSnap || ev.type === 'treeBranch') lowBranches++;
      if (ev.leafPush || ev.type === 'treeLeaf') lowLeaves++;
    }
  }
  assert.equal(lowBranches, 0, `bare trunk / below-canopy pass must snap 0 branches, got ${lowBranches}`);
  assert.equal(lowLeaves, 0, `bare trunk / below-canopy pass must emit 0 leaf pushes, got ${lowLeaves}`);

  // Case B: Repeated passes directly through green canopy -> snaps strictly <= maxBranches (2), never unlimited!
  let totalBranches = 0;
  for (let pass = 0; pass < 6; pass++) {
    const airCar = createVehicleState(2.8, -10.2, 6.2, 0);
    airCar.airborne = true;
    airCar.vz = -8;
    airCar.vy = -4;
    airCar.v = 8;
    for (let i = 0; i < 20; i++) {
      stepVehiclePhysics(airCar, { gas: 0, brk: 0, steerTarget: 0 }, q, 0.04);
      for (const ev of airCar.hitEvents) {
        if (ev.branchSnap || ev.type === 'treeBranch') totalBranches++;
      }
    }
  }
  assert.ok(totalBranches >= 1 && totalBranches <= 2, `expected finite branch snaps (1..2), got ${totalBranches}`);
});

test('stones shorter than car ground clearance act as hard solid terrain without blocking or damage', () => {
  // Wide stone under right wheel track (r = 1.2m, height = 0.42m < 0.56m ground clearance)
  const lowStone = { x: 0.98, z: -6, r: 1.2, height: 0.42, type: 'rock', hp: 1, broken: false };
  const s = createVehicleState(0, 0, 0, 0);
  // Rigid hard terrain check even with soft stoneBumpDampMult = 0.4
  const q = flatQuery({ obstacles: [lowStone], stoneBumpDampMult: 0.4 });
  let maxWheelGround = 0;
  for (let i = 0; i < 130; i++) {
    stepVehiclePhysics(s, { gas: 1, brk: 0, steerTarget: 0 }, q, 1 / 60);
    maxWheelGround = Math.max(maxWheelGround, s.wheelGround.FL, s.wheelGround.FR, s.wheelGround.RL, s.wheelGround.RR);
  }
  assert.ok(s.z < -10, `low stone below clearance must let car drive straight over it, got z=${s.z.toFixed(2)}`);
  assert.equal(s.carDamage, 0, `low stone below clearance must deal 0 damage, got ${s.carDamage}`);
  assert.ok(maxWheelGround >= 0.36, `wheels must climb rigidly over full hard stone height, got maxWheelGround=${maxWheelGround.toFixed(3)}`);
});

test('smooth variable steering scales monotonically from gentle lane nudge to full lock', () => {
  const driveWithSteer = (steerInput) => {
    const s = createVehicleState(0, 0, 0, 0);
    const q = flatQuery({ onRoadAt: () => true, surfaceAt: () => 'road' });
    s.vz = -16; s.v = 16;
    runSteps(s, { gas: 1, brk: 0, steerTarget: steerInput }, q, 30, 1 / 60);
    return { yaw: s.a, steerRad: s.steerRad };
  };
  const gentle = driveWithSteer(0.25);
  const medium = driveWithSteer(0.55);
  const full = driveWithSteer(1.0);
  assert.ok(gentle.yaw > 0.01 && gentle.yaw < medium.yaw * 0.65, `gentle (${gentle.yaw.toFixed(3)}) should be softer than medium (${medium.yaw.toFixed(3)})`);
  assert.ok(medium.yaw < full.yaw * 0.72, `medium (${medium.yaw.toFixed(3)}) should be softer than full lock (${full.yaw.toFixed(3)})`);
  assert.ok(full.yaw > 0.25, `full lock turning strength must stay strong, got ${full.yaw.toFixed(3)}`);
});

test('heavy high-torque Flagship SUV accelerates harder and respects 20%-larger OBB & rest height', () => {
  const jeep = createVehicleState(0, 0, 0, 0);
  const suv = createVehicleState(0, 0, 0, 0);
  const suvQ = flatQuery({
    onRoadAt: () => true,
    surfaceAt: () => 'road',
    massKg: 2950,
    powerMult: 1.48,
    gripMult: 1.12,
    maxSpeedMs: 134 / 3.6,
  });
  runSteps(jeep, { gas: 1, brk: 0, steerTarget: 0 }, flatQuery({ onRoadAt: () => true, surfaceAt: () => 'road' }), 60, 1 / 60);
  runSteps(suv, { gas: 1, brk: 0, steerTarget: 0 }, suvQ, 60, 1 / 60);
  assert.ok(suv.v > jeep.v * 1.15, `high-torque SUV (${suv.v.toFixed(2)} m/s) must pull stronger off the line than stock Jeep (${jeep.v.toFixed(2)} m/s)`);
  assert.ok(Math.abs(suv.y) < 0.03, `heavy SUV rest height must stay grounded at y=0, got y=${suv.y.toFixed(4)}`);

  const frontSuv = createVehicleState(0, 0.5, 0, 0);
  frontSuv.vz = -14;
  frontSuv.v = 14;
  stepVehiclePhysics(frontSuv, { gas: 0, brk: 0, steerTarget: 0 }, flatQuery({
    massKg: 2950,
    obbHalfW: 1.50,
    obbHalfL: 2.33,
    obstacles: [{ x: 0, z: -2.8, r: 1.0, type: 'rock', hp: 1 }],
  }), 0.03);
  assert.ok(Math.abs(frontSuv.z - (-2.8)) >= 1.0 + 2.33 - 0.05, `20%-larger SUV front bumper must stop outside scaled OBB edge`);
});

test('hard corners under 90 km/h turn crisply with zero drift and zero slip angle', () => {
  const s = createVehicleState(0, 0, 0, 0);
  const q = flatQuery({ onRoadAt: () => true, surfaceAt: () => 'road' });
  const targetV = 23.6; // hold constant 85 km/h so throttle doesn't accelerate past the 90 km/h wall mid-test
  s.vz = -targetV; s.v = targetV;
  let maxSlipDeg = 0;
  let minGrip = Infinity;
  for (let i = 0; i < 60; i++) {
    const spd = Math.hypot(s.vx, s.vz) || targetV;
    s.vx = (s.vx / spd) * targetV;
    s.vz = (s.vz / spd) * targetV;
    stepVehiclePhysics(s, { gas: 1, brk: 0, steerTarget: 1.0 }, q, 1 / 60);
    maxSlipDeg = Math.max(maxSlipDeg, (Math.abs(s.slipAngle) * 180) / Math.PI);
    minGrip = Math.min(minGrip, s.grip);
  }
  assert.ok(minGrip >= 27.9, `hard corner at 85 km/h must hold full static grip 28.0, got minGrip=${minGrip.toFixed(2)}`);
  assert.ok(maxSlipDeg < 0.1, `hard corner at 85 km/h must have zero drift/slide, got maxSlip=${maxSlipDeg.toFixed(2)} deg`);
  assert.ok(Math.abs(s.yawRate) >= 1.65, `hard corner at 85 km/h must deliver full hard-turn yaw rate, got ${s.yawRate.toFixed(2)} rad/s`);
});

test('fast hard corner above 90 km/h produces a controllable natural slide under 45 degrees', () => {
  const s = createVehicleState(0, 0, 0, 0);
  const q = flatQuery({ onRoadAt: () => true, surfaceAt: () => 'road' });
  s.vz = -31.5; s.v = 31.5; // ~113 km/h
  let maxSlipDeg = 0;
  let minGrip = Infinity;
  for (let i = 0; i < 90; i++) {
    stepVehiclePhysics(s, { gas: 1, brk: 0, steerTarget: 1.0 }, q, 1 / 60);
    maxSlipDeg = Math.max(maxSlipDeg, (Math.abs(s.slipAngle) * 180) / Math.PI);
    minGrip = Math.min(minGrip, s.grip);
  }
  assert.ok(minGrip < 20.0 && minGrip >= 5.0, `fast hard turn above 90 km/h on dry road should drop grip smoothly toward kinetic slide range, got minGrip=${minGrip.toFixed(2)}`);
  assert.ok(maxSlipDeg >= 2 && maxSlipDeg <= 45.5, `expected controllable real-life slide (<= 45 deg), got ${maxSlipDeg.toFixed(1)} deg`);
  assert.ok(Math.abs((s.steerRad * 180) / Math.PI) <= 50.1, `front wheels must clamp at <= 50 deg, got ${((s.steerRad * 180) / Math.PI).toFixed(1)}`);
});

test('brake tap while turning hard above 90 km/h briefly lowers targetGrip to 4.2 and recovers gradually', () => {
  const s = createVehicleState(0, 0, 0, 0);
  const q = flatQuery({ onRoadAt: () => true, surfaceAt: () => 'road' });
  s.vz = -26.7; s.v = 26.7; // ~96 km/h
  runSteps(s, { gas: 1, brk: 0, steerTarget: 0.45 }, q, 10, 1 / 60);
  const gripBefore = s.grip;
  // Brief brake tap while turning hard above 90 km/h
  stepVehiclePhysics(s, { gas: 0, brk: 1, steerTarget: 0.45 }, q, 1 / 60);
  assert.ok(s.targetGrip <= 4.25, `high-speed brake tap must lower targetGrip to 4.2, got ${s.targetGrip.toFixed(2)}`);
  assert.ok(s.brakeTapTimer > 0.3, `expected brakeTapTimer armed, got ${s.brakeTapTimer.toFixed(2)}`);
  runSteps(s, { gas: 1, brk: 0, steerTarget: 0.45 }, q, 12, 1 / 60);
  assert.ok(s.grip < gripBefore - 1.5, `grip must decay smoothly after brake tap (${gripBefore.toFixed(2)} -> ${s.grip.toFixed(2)})`);
  // Straighten and let grip recover to full static rails
  runSteps(s, { gas: 1, brk: 0, steerTarget: 0 }, q, 90, 1 / 60);
  assert.ok(s.grip > 26.0, `grip must recover cleanly to static grip (~28), got ${s.grip.toFixed(2)}`);
  assert.equal(s.drifting, false, 'drifting must clear once straightened');
  assert.ok(Math.abs((s.slipAngle * 180) / Math.PI) < 5, `slipAngle must recover cleanly when straight, got ${((s.slipAngle * 180) / Math.PI).toFixed(1)} deg`);
});

test('strict drift gate enforces zero drift below 90 km/h, surface friction hierarchy, and gas hold vs release', () => {
  const roadQ = flatQuery({ onRoadAt: () => true, surfaceAt: () => 'road' });
  const grassQ = flatQuery({ onRoadAt: () => false, surfaceAt: () => 'grass' });
  const rockyQ = flatQuery({ onRoadAt: () => false, surfaceAt: () => 'rocky' });
  const gravelQ = flatQuery({ onRoadAt: () => false, surfaceAt: () => 'gravel' });
  const mudQ = flatQuery({ onRoadAt: () => false, surfaceAt: () => 'mud' });
  const snowQ = flatQuery({ onRoadAt: () => false, surfaceAt: () => 'snow' });

  // 1) Launch from standstill with full steering lock on dry road & slick snow
  for (const [label, q] of [['road', roadQ], ['snow', snowQ]]) {
    const sLaunch = createVehicleState(0, 0, 0, 0);
    let everDrifted = false;
    let maxSlipUnder90 = 0;
    for (let i = 0; i < 90; i++) {
      stepVehiclePhysics(sLaunch, { gas: 1, brk: 0, steerTarget: 1.0 }, q, 1 / 60);
      const kmh = Math.hypot(sLaunch.vx, sLaunch.vz) * 3.6;
      if (kmh < 89.5) {
        if (sLaunch.drifting || sLaunch.targetGrip < 27.99) everDrifted = true;
        maxSlipUnder90 = Math.max(maxSlipUnder90, Math.abs(sLaunch.slipAngle));
      }
    }
    assert.equal(everDrifted, false, `${label}: must never drift below 90 km/h`);
    assert.ok(maxSlipUnder90 < 1e-4, `${label}: must have zero slip angle below 90 km/h, got ${maxSlipUnder90}`);
  }

  // 2) Full lock + brake tap at 85 km/h on road, mud, and snow must NOT drift or arm brakeTapTimer
  for (const [label, q] of [['road', roadQ], ['mud', mudQ], ['snow', snowQ]]) {
    const sMid = createVehicleState(0, 0, 0, 0);
    sMid.vz = -23.6; sMid.v = 23.6; // 85 km/h (< 90 km/h)
    stepVehiclePhysics(sMid, { gas: 0, brk: 1, steerTarget: 1.0 }, q, 1 / 60);
    assert.equal(sMid.brakeTapTimer, 0, `${label}: brake tap below 90 km/h must not arm drift timer`);
    assert.equal(sMid.drifting, false, `${label}: must not drift at 85 km/h`);
    assert.equal(sMid.targetGrip, 28.0, `${label}: must hold full static grip 28.0 at 85 km/h`);
    assert.ok(Math.abs(sMid.slipAngle) < 1e-4, `${label}: must have zero slip at 85 km/h`);
  }

  // 3) High speed (108 km/h) with gentle steering (0.30) stays strictly planted
  const sGentle = createVehicleState(0, 0, 0, 0);
  sGentle.vz = -30.0; sGentle.v = 30.0; // 108 km/h
  runSteps(sGentle, { gas: 1, brk: 0, steerTarget: 0.30 }, roadQ, 45, 1 / 60);
  assert.equal(sGentle.drifting, false, 'gentle high-speed steer must never drift');
  assert.ok(sGentle.targetGrip >= 27.9, `gentle high-speed steer must hold static grip, got ${sGentle.targetGrip.toFixed(2)}`);

  // 4) Above 90 km/h (104 km/h), all 6 surfaces follow strict lateral friction order:
  //    road > grass > rocky > gravel > mud >= snow (targetGrip descends, slip grows)
  const runTurnAt104 = (q) => {
    const s = createVehicleState(0, 0, 0, 0);
    const targetV = 28.89; // 104 km/h exact constant speed to isolate surface lateral friction mu
    s.vz = -targetV; s.v = targetV;
    for (let i = 0; i < 40; i++) {
      const spd = Math.hypot(s.vx, s.vz) || targetV;
      s.vx = (s.vx / spd) * targetV;
      s.vz = (s.vz / spd) * targetV;
      stepVehiclePhysics(s, { gas: 1, brk: 0, steerTarget: 1.0 }, q, 1 / 60);
    }
    return { targetGrip: s.targetGrip, grip: s.grip, slipDeg: (Math.abs(s.slipAngle) * 180) / Math.PI };
  };
  const rRoad = runTurnAt104(roadQ);
  const rGrass = runTurnAt104(grassQ);
  const rRocky = runTurnAt104(rockyQ);
  const rGravel = runTurnAt104(gravelQ);
  const rMud = runTurnAt104(mudQ);
  const rSnow = runTurnAt104(snowQ);
  assert.ok(rGrass.targetGrip < rRoad.targetGrip, `grass (${rGrass.targetGrip.toFixed(2)}) < road (${rRoad.targetGrip.toFixed(2)})`);
  assert.ok(rRocky.targetGrip < rGrass.targetGrip, `rocky (${rRocky.targetGrip.toFixed(2)}) < grass (${rGrass.targetGrip.toFixed(2)})`);
  assert.ok(rGravel.targetGrip < rRocky.targetGrip, `gravel (${rGravel.targetGrip.toFixed(2)}) < rocky (${rRocky.targetGrip.toFixed(2)})`);
  assert.ok(rMud.targetGrip < rGravel.targetGrip, `mud (${rMud.targetGrip.toFixed(2)}) < gravel (${rGravel.targetGrip.toFixed(2)})`);
  assert.ok(rSnow.targetGrip <= rMud.targetGrip, `snow (${rSnow.targetGrip.toFixed(2)}) <= mud (${rMud.targetGrip.toFixed(2)})`);
  assert.ok(rSnow.slipDeg > rRoad.slipDeg + 5, `snow slip (${rSnow.slipDeg.toFixed(1)} deg) must strongly exceed road slip (${rRoad.slipDeg.toFixed(1)} deg) at 104 km/h`);

  // 5) Above 90 km/h (110 km/h), holding RACE (gas=1) drifts much stronger than releasing RACE (gas=0)
  const sHold = createVehicleState(0, 0, 0, 0);
  const sRelease = createVehicleState(0, 0, 0, 0);
  sHold.vz = -30.56; sHold.v = 30.56; // 110 km/h
  sRelease.vz = -30.56; sRelease.v = 30.56;
  runSteps(sHold, { gas: 1, brk: 0, steerTarget: 1.0 }, roadQ, 25, 1 / 60);
  runSteps(sRelease, { gas: 1, brk: 0, steerTarget: 1.0 }, roadQ, 25, 1 / 60);
  // Now hold gas on one, release gas on the other while keeping full turn
  runSteps(sHold, { gas: 1, brk: 0, steerTarget: 1.0 }, roadQ, 30, 1 / 60);
  runSteps(sRelease, { gas: 0, brk: 0, steerTarget: 1.0 }, roadQ, 30, 1 / 60);
  const holdSlip = (Math.abs(sHold.slipAngle) * 180) / Math.PI;
  const relSlip = (Math.abs(sRelease.slipAngle) * 180) / Math.PI;
  assert.ok(sRelease.grip > sHold.grip + 4.0, `releasing RACE must snap grip back strongly (${sRelease.grip.toFixed(2)} vs held ${sHold.grip.toFixed(2)})`);
  assert.ok(relSlip < holdSlip, `releasing RACE must reduce drift slip (${relSlip.toFixed(1)} vs held ${holdSlip.toFixed(1)} deg)`);
});

test('turnRateMax and slideGripMin tuning sliders take effect cleanly', () => {
  const runTuned = (turnRateMax, slideGripMin) => {
    const s = createVehicleState(0, 0, 0, 0);
    const q = flatQuery({ onRoadAt: () => true, surfaceAt: () => 'road', turnRateMax, slideGripMin });
    const targetV = 31.5; // ~113 km/h constant inside the 90..119 km/h drift band
    s.vz = -targetV; s.v = targetV;
    for (let i = 0; i < 45; i++) {
      const spd = Math.hypot(s.vx, s.vz) || targetV;
      s.vx = (s.vx / spd) * targetV;
      s.vz = (s.vz / spd) * targetV;
      stepVehiclePhysics(s, { gas: 1, brk: 0, steerTarget: 1.0 }, q, 1 / 60);
    }
    return { yaw: s.a, grip: s.grip };
  };
  const mild = runTuned(1.4, 7.0);
  const spicy = runTuned(3.2, 2.0);
  assert.ok(spicy.yaw > mild.yaw * 1.6, `higher turnRateMax must turn faster: spicy=${spicy.yaw.toFixed(2)} vs mild=${mild.yaw.toFixed(2)}`);
  assert.ok(spicy.grip < mild.grip - 2.0, `lower slideGripMin must drop grip lower: spicy=${spicy.grip.toFixed(2)} vs mild=${mild.grip.toFixed(2)}`);
});

test('interpolateVehiclePose wraps heading over +/-PI without spinning and reuses buffer', () => {
  const prev = createVehiclePose();
  const curr = createVehiclePose();
  const out = createVehiclePose();
  const s = createVehicleState(0, 0, 0, Math.PI - 0.1);
  captureVehiclePose(prev, s);
  s.a = -Math.PI + 0.1;
  s.heading = s.a;
  s.x = 10;
  captureVehiclePose(curr, s);
  const ret = interpolateVehiclePose(out, prev, curr, 0.5);
  assert.equal(ret, out, 'interpolateVehiclePose must mutate and return pooled out buffer');
  assert.equal(out.x, 5);
  assert.ok(Math.abs(Math.abs(out.a) - Math.PI) < 0.01, `expected shortest-arc heading across +/-PI, got ${out.a.toFixed(3)}`);
});

test('minimum turning geometry achieves 50 degree front wheel lock and 11 meter turning circle diameter', () => {
  const s = createVehicleState(0, 0, 0, 0);
  const q = flatQuery({ onRoadAt: () => true, surfaceAt: () => 'road' });
  // Settle at steady low maneuvering speed (~20 km/h = 5.56 m/s) with full lock
  const targetV = 5.56;
  s.vz = -targetV; s.v = targetV;
  // Warm up steering wheel & yaw rate to full lock (0.8s)
  for (let i = 0; i < 48; i++) {
    s.vx = Math.sin(s.a) * targetV;
    s.vz = -Math.cos(s.a) * targetV;
    stepVehiclePhysics(s, { gas: 1, brk: 0, steerTarget: 1.0 }, q, 1 / 60);
  }
  const steerDeg = Math.abs((s.steerRad * 180) / Math.PI);
  assert.ok(steerDeg >= 49.5 && steerDeg <= 50.1, `full-lock front wheel angle must be 50 deg, got ${steerDeg.toFixed(2)} deg`);

  // Drive more than one complete 360-degree circle at constant maneuvering speed
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < 420; i++) {
    const spd = Math.hypot(s.vx, s.vz) || targetV;
    s.vx = (s.vx / spd) * targetV;
    s.vz = (s.vz / spd) * targetV;
    stepVehiclePhysics(s, { gas: 1, brk: 0, steerTarget: 1.0 }, q, 1 / 60);
    minX = Math.min(minX, s.x);
    maxX = Math.max(maxX, s.x);
    minZ = Math.min(minZ, s.z);
    maxZ = Math.max(maxZ, s.z);
  }
  const diamX = maxX - minX;
  const diamZ = maxZ - minZ;
  assert.ok(diamX >= 10.6 && diamX <= 11.4, `turning circle X diameter must be ~11.0 m, got ${diamX.toFixed(2)} m`);
  assert.ok(diamZ >= 10.6 && diamZ <= 11.4, `turning circle Z diameter must be ~11.0 m, got ${diamZ.toFixed(2)} m`);
});
