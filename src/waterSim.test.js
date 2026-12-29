import test from 'node:test';
import assert from 'node:assert/strict';
import { WaterSim, Spray } from './waterSim.js';

test('WaterSim wave propagation remains finite and pushes ripples outward from wheel disturb', () => {
  const sim = new WaterSim();
  sim.disturb(0, 0, 1, 0, 10, 0.45, 0.016);
  const centerBefore = sim.surface(0, 0);
  const bowBefore = sim.surface(0.38, 0);
  assert.ok(centerBefore < 0, `expected wheel depression below 0, got ${centerBefore}`);
  assert.ok(bowBefore > centerBefore, `expected bow crest in front > depressed wheel center`);

  let maxFoam = 0;
  for (let i = 0; i < sim.foam.length; i++) {
    if (sim.foam[i] > maxFoam) maxFoam = sim.foam[i];
  }
  assert.ok(maxFoam > 0.1, `expected positive foam generated at wheel, got ${maxFoam}`);

  for (let s = 0; s < 30; s++) sim.update(1 / 60);
  const farH = sim.surface(0.9, 0.4);
  assert.ok(Number.isFinite(farH), 'expected finite height after 30 wave steps');
  assert.ok(Math.abs(farH) > 1e-4, `expected wave energy to radiate outward, got ${farH}`);
});

test('WaterSim recenter shifts active ripples seamlessly without losing state or overflowing', () => {
  const sim = new WaterSim({ originX: -10, originZ: -6 });
  sim.disturb(0, 0, 0, -1, 12, 0.5, 0.02);
  const before = sim.surface(0, 0);
  const moved = sim.recenter(3.0, 2.0);
  assert.equal(moved, true, 'expected recenter to shift grid when car moves > threshold');
  const after = sim.surface(0, 0);
  assert.ok(
    Math.abs(after - before) < 0.02,
    `expected world wave height at (0,0) preserved across recenter: before=${before}, after=${after}`
  );
});

test('WaterSim packToRGBA writes valid 0..255 height/foam/gradient bytes matching dimensions', () => {
  const sim = new WaterSim();
  sim.disturb(0, 0, 0, -1, 14, 0.6, 0.025);
  sim.update(1 / 60);
  const rgba = new Uint8Array(sim.nx * sim.nz * 4);
  sim.packToRGBA(rgba);
  let hasFoamByte = false;
  let hasDipByte = false;
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 1] > 5) hasFoamByte = true;
    if (rgba[i] < 100) hasDipByte = true;
  }
  assert.ok(hasFoamByte, 'expected green channel foam byte > 5');
  assert.ok(hasDipByte, 'expected red channel trough height byte < 100');
});

test('Spray emits ballistic droplets with gravity + air drag and retires splashes below water plane', () => {
  const spray = new Spray(200);
  spray.emit(24, 1.0, 0.95, 2.0, 0, -10, 1, 10);
  assert.ok(spray.isAlive(0), 'expected emitted droplet alive');
  const startY = spray.position[1];
  for (let i = 0; i < 15; i++) spray.update(1 / 60, 0.9);
  assert.ok(spray.position[1] > startY, 'expected upward initial ballistic arc');

  for (let i = 0; i < 120; i++) spray.update(1 / 60, 0.9);
  assert.equal(spray.activeCount, 0, 'expected all droplets retired after falling below waterLevel');
});
