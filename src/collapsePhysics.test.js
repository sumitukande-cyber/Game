import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createCollapseBody,
  stepCollapseBody,
  createHousePieceState,
  stepHousePiece,
  computeDamageVisualState,
} from './collapsePhysics.js';

test('higher impact speed collapses pine trees faster with shorter creak delay', () => {
  const slow = createCollapseBody({ type: 'pine', impactSpeed: 6, dirX: 0, dirZ: -1, broken: true });
  const fast = createCollapseBody({ type: 'pine', impactSpeed: 22, dirX: 0, dirZ: -1, broken: true });

  assert.ok(fast.delay < slow.delay, 'fast hit should have shorter wood creaking delay');
  assert.ok(fast.angVel > slow.angVel, 'fast hit should impart stronger initial tip velocity');

  let slowTime = 0;
  let fastTime = 0;
  for (let i = 0; i < 160; i++) {
    if (!slow.settled) { stepCollapseBody(slow, 1 / 60); slowTime += 1 / 60; }
    if (!fast.settled) { stepCollapseBody(fast, 1 / 60); fastTime += 1 / 60; }
  }
  assert.ok(slow.settled && fast.settled, 'both trees should eventually settle on the ground');
  assert.ok(fastTime < slowTime, `expected fast collapse (${fastTime.toFixed(2)}s) < slow collapse (${slowTime.toFixed(2)}s)`);
});

test('falling tree accelerates under gravity (second half faster than first half) and triggers ground hit', () => {
  const tree = createCollapseBody({ type: 'pine', impactSpeed: 14, dirX: 1, dirZ: 0, broken: true });
  // Skip brief creak delay
  while (tree.elapsed < tree.delay) stepCollapseBody(tree, 1 / 60);
  const startVel = tree.angVel;
  let hitGroundSeen = false;
  let maxVelBeforeBounce = startVel;
  for (let i = 0; i < 120; i++) {
    stepCollapseBody(tree, 1 / 60);
    if (!tree.bounced && tree.angVel > maxVelBeforeBounce) maxVelBeforeBounce = tree.angVel;
    if (tree.justHitGround) hitGroundSeen = true;
    if (tree.settled) break;
  }
  assert.ok(maxVelBeforeBounce > startVel * 1.8, 'gravity torque must accelerate the falling trunk');
  assert.ok(hitGroundSeen, 'falling tree must emit a ground slam event for dust/sound');
  assert.equal(tree.angle, tree.targetAngle, 'settled tree must rest flush at targetAngle');
});

test('house pieces release in staggered structural order: wall planks -> pillars -> roof slabs', () => {
  const plank = createHousePieceState({ role: 'plank', impactSpeed: 12, dirX: 0, dirZ: -1, localDist: 0.5, rand: 0.2, fullCollapse: true });
  const pillar = createHousePieceState({ role: 'pillar', impactSpeed: 12, dirX: 0, dirZ: -1, localDist: 1.5, rand: 0.2, fullCollapse: true });
  const roof = createHousePieceState({ role: 'roof', impactSpeed: 12, dirX: 0, dirZ: -1, localDist: 2.0, rand: 0.2, fullCollapse: true });

  assert.ok(plank.delay < pillar.delay, 'struck wall plank must break before supporting pillar');
  assert.ok(pillar.delay < roof.delay, 'supporting pillar must buckle before roof slab drops');

  const pos = { x: 0, y: 4.5, z: 0 };
  const rot = { x: 0, y: 0, z: 0 };
  let roofHit = false;
  for (let i = 0; i < 240; i++) {
    stepHousePiece(roof, pos, rot, 0.2, 1 / 60);
    if (roof.justHitGround) roofHit = true;
    if (roof.settled) break;
  }
  assert.ok(roof.released, 'roof must release after delay');
  assert.ok(roofHit, 'roof must emit ground impact event');
  assert.equal(pos.y, 0.2, 'roof must settle cleanly at groundY');
});

test('computeDamageVisualState escalates cracks, hood pop, smoke, fire, and wrecked flag', () => {
  const clean = computeDamageVisualState(0, 0, 1);
  assert.equal(clean.crackStage, 0);
  assert.equal(clean.hoodPop, 0);
  assert.equal(clean.smokeRate, 0);
  assert.equal(clean.isWrecked, false);

  const mid = computeDamageVisualState(0.55, 0.8, 1.2);
  assert.equal(mid.crackStage, 2);
  assert.ok(mid.hoodPop > 0.15);
  assert.ok(mid.smokeRate > 0.2);
  assert.equal(mid.fireRate, 0);
  assert.equal(mid.isWrecked, false);

  const crit = computeDamageVisualState(0.88, -0.7, 2.0);
  assert.equal(crit.crackStage, 3);
  assert.ok(crit.smokeRate > 0.7);
  assert.ok(crit.fireRate > 0.4);
  assert.equal(crit.isWrecked, false);

  const dead = computeDamageVisualState(1.0, 0, 2.5);
  assert.equal(dead.isWrecked, true);
  assert.equal(dead.headLightL, 0);
  assert.equal(dead.headLightR, 0);
});
