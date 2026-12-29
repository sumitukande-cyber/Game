import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  buildDestructibleCrateStack,
  buildDestructibleBarrelStack,
} from './destructibleStructures.js';

test('crates and barrels stay above sloped terrain, remain rigid on second hit, and auto-return after 10-20s', () => {
  const scene = new THREE.Scene();
  const matA = new THREE.MeshBasicMaterial({ color: 0xaa8855 });
  const matB = new THREE.MeshBasicMaterial({ color: 0x554433 });
  // Uphill slope rising sharply along +X clear of the flat stack pad so pieces fly/slide onto it!
  const slopedGround = (wx, _wz) => Math.max(0, (wx - 1.2) * 0.45);

  const crates = buildDestructibleCrateStack(scene, 0, 0, 0, matA, matB, false);
  const barrels = buildDestructibleBarrelStack(scene, 0, 6, 0, matA, matB, false);

  crates.triggerImpact(1, 0, 14, true);
  barrels.triggerImpact(1, 0, 14, true);

  // Let every crate and barrel fly uphill, bounce, and settle
  for (let i = 0; i < 300; i++) {
    crates.step(1 / 60, null, null, 1 / 60, slopedGround);
    barrels.step(1 / 60, null, null, 1 / 60, slopedGround);
    for (const p of crates.record.pieces) {
      if (!p.damaged || !p.phys || !p.phys.released) continue;
      const gY = slopedGround(p.curPos.x, p.curPos.z);
      assert.ok(p.curPos.y >= gY + p.floorY - 1e-5, `crate piece sank below sloped ground: y=${p.curPos.y} min=${gY + p.floorY}`);
    }
    for (const p of barrels.record.pieces) {
      if (!p.damaged || !p.phys || !p.phys.released) continue;
      const gY = slopedGround(p.curPos.x, 6 + p.curPos.z);
      assert.ok(p.curPos.y >= gY + p.floorY - 1e-5, `barrel piece sank below sloped ground: y=${p.curPos.y} min=${gY + p.floorY}`);
    }
  }
  assert.equal(crates.record.hasActiveAnim, false, 'crates should settle cleanly');
  assert.equal(barrels.record.hasActiveAnim, false, 'barrels should settle cleanly');

  // Drive car directly into a settled crate piece -> must wake, shove outward above ground, and slow car!
  const targetCrate = crates.record.pieces[0];
  const beforeX = targetCrate.curPos.x;
  const beforeZ = targetCrate.curPos.z;
  const vs = {
    x: beforeX - 0.3,
    y: slopedGround(beforeX, beforeZ),
    z: beforeZ,
    a: -Math.PI / 2, // facing +X
    vx: 10,
    vz: 0,
    v: 10,
    susV: 0,
  };
  crates.step(1 / 60, null, vs, 1 / 60, slopedGround);
  const movedDist = Math.hypot(targetCrate.curPos.x - beforeX, targetCrate.curPos.z - beforeZ);
  assert.ok(movedDist > 0.2, `settled crate must remain rigid and shove outward on second hit, moved=${movedDist.toFixed(3)}`);
  assert.ok(vs.v < 10, 'shoving rigid crate must impart tactile resistance to the vehicle');
  assert.ok(
    targetCrate.curPos.y >= slopedGround(targetCrate.curPos.x, targetCrate.curPos.z) + targetCrate.floorY - 1e-5,
    'shoved crate must stay above terrain after second hit'
  );

  // Move car away and advance real time past 10-20s auto-return window
  vs.x = 40; vs.z = 40;
  for (let i = 0; i < 400; i++) {
    crates.step(0.05, null, vs, 0.05, slopedGround);
    barrels.step(0.05, null, vs, 0.05, slopedGround);
  }
  assert.equal(crates.record.displaced, false, 'crates must auto-return intact within 20s');
  assert.equal(barrels.record.displaced, false, 'barrels must auto-return intact within 20s');
  assert.equal(crates.record.hp, 1);
  assert.equal(barrels.record.hp, 1);
  for (const p of crates.record.pieces) {
    assert.ok(Math.abs(p.curPos.x - p.restPos.x) < 1e-5 && Math.abs(p.curPos.y - p.restPos.y) < 1e-5, 'crate must return to exact rest position');
  }
});
