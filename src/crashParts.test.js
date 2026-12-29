import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HIT_ZONES,
  CAR_OBB_HALF_W,
  CAR_OBB_HALF_L,
  ZONE_PART_ORDER,
  classifyHitZone,
  selectPartForCrashZone,
  accumulateZoneDamage,
  deflectPointOutOfVehicleOBB,
  createDetachedPartBody,
  stepDetachedPartBody,
} from './crashParts.js';

test('classifyHitZone accurately maps hits across all 8 vehicle directions', () => {
  assert.equal(classifyHitZone(0, 1.9, 0, -1), HIT_ZONES.FRONT);
  assert.equal(classifyHitZone(-1.05, 1.75, 0.5, -0.7), HIT_ZONES.FRONT_LEFT);
  assert.equal(classifyHitZone(1.05, 1.75, -0.5, -0.7), HIT_ZONES.FRONT_RIGHT);
  assert.equal(classifyHitZone(-1.2, 0.1, 1, 0), HIT_ZONES.LEFT);
  assert.equal(classifyHitZone(1.2, -0.1, -1, 0), HIT_ZONES.RIGHT);
  assert.equal(classifyHitZone(-1.05, -1.75, 0.5, 0.7), HIT_ZONES.REAR_LEFT);
  assert.equal(classifyHitZone(1.05, -1.75, -0.5, 0.7), HIT_ZONES.REAR_RIGHT);
  assert.equal(classifyHitZone(0, -1.9, 0, 1), HIT_ZONES.REAR);
});

test('selectPartForCrashZone strictly detaches parts ONLY from the struck hit area', () => {
  // Front hits must NEVER detach rear or flank parts
  const detachedFront = new Set();
  const frontResults = [];
  for (let i = 0; i < 6; i++) {
    const k = selectPartForCrashZone(HIT_ZONES.FRONT, detachedFront);
    if (k) {
      detachedFront.add(k);
      frontResults.push(k);
    }
  }
  assert.deepEqual(frontResults, ZONE_PART_ORDER[HIT_ZONES.FRONT]);
  assert.equal(frontResults.includes('rearBumper'), false);
  assert.equal(frontResults.includes('spareWheel'), false);
  assert.equal(frontResults.includes('sideStepL'), false);
  assert.equal(frontResults.includes('sideStepR'), false);

  // Left-side hits must NEVER detach right-side parts or front/rear bumpers
  const detachedLeft = new Set();
  const leftResults = [];
  for (let i = 0; i < 6; i++) {
    const k = selectPartForCrashZone(HIT_ZONES.LEFT, detachedLeft);
    if (k) {
      detachedLeft.add(k);
      leftResults.push(k);
    }
  }
  assert.deepEqual(leftResults, ZONE_PART_ORDER[HIT_ZONES.LEFT]);
  assert.equal(leftResults.includes('mirrorR'), false);
  assert.equal(leftResults.includes('sideStepR'), false);
  assert.equal(leftResults.includes('snorkel'), false);
  assert.equal(leftResults.includes('rearBumper'), false);

  // Rear hits must NEVER detach hood/front bumper/grille
  const detachedRear = new Set();
  const rearResults = [];
  for (let i = 0; i < 6; i++) {
    const k = selectPartForCrashZone(HIT_ZONES.REAR, detachedRear);
    if (k) {
      detachedRear.add(k);
      rearResults.push(k);
    }
  }
  assert.equal(rearResults.includes('hood'), false);
  assert.equal(rearResults.includes('frontBumper'), false);
  assert.equal(rearResults.includes('grille'), false);
  assert.ok(rearResults.includes('rearBumper') && rearResults.includes('spareWheel'));
});

test('deflectPointOutOfVehicleOBB keeps falling debris and detached parts outside the car rigid body', () => {
  const vs = { x: 10, y: 2, z: -20, a: 0.4, vx: 0, vz: 0 };
  const fx = Math.sin(vs.a);
  const fz = -Math.cos(vs.a);
  const rx = -fz;
  const rz = fx;

  // Place a debris piece dead-center inside the car engine/cabin
  const pos = { x: 10 + fx * 0.4, y: 2.8, z: -20 + fz * 0.4 };
  const vel = { vx: 0, vy: -2, vz: 0 };
  const pushed = deflectPointOutOfVehicleOBB(pos, vel, vs, 0.25);
  assert.equal(pushed, true, 'piece inside car OBB must be pushed out');

  const lr = (pos.x - vs.x) * rx + (pos.z - vs.z) * rz;
  const lf = (pos.x - vs.x) * fx + (pos.z - vs.z) * fz;
  const outsideXY = Math.abs(lr) >= CAR_OBB_HALF_W + 0.24 || Math.abs(lf) >= CAR_OBB_HALF_L + 0.24;
  assert.equal(outsideXY, true, `deflected point must sit outside OBB bounds: lr=${lr.toFixed(2)}, lf=${lf.toFixed(2)}`);
});

test('detached part launches outward from hit side, bounces on terrain, and settles cleanly', () => {
  const vs = { x: 0, y: 0, z: 0, a: 0, vx: 0, vz: -12 };
  const part = createDetachedPartBody({
    key: 'sideStepL',
    zone: HIT_ZONES.LEFT,
    pos: { x: -1.05, y: 0.6, z: 0 },
    rot: { x: 0, y: 0, z: 0 },
    vs,
    impactSpeed: 10,
    dirX: 1,
    dirZ: 0,
    rand: 0.4,
  });

  // Left-side part must fling toward -X (outward from left side), not inward through the car
  assert.ok(part.vel.vx < -2.0, `expected left part velocity outward (-X), got vx=${part.vel.vx}`);
  assert.ok(part.vel.vy > 2.0, `expected upward pop velocity, got vy=${part.vel.vy}`);

  let groundHit = false;
  for (let i = 0; i < 240; i++) {
    stepDetachedPartBody(part, 0, vs, 1 / 60, 0.16);
    if (part.justHitGround) groundHit = true;
    if (part.settled) break;
  }
  assert.equal(groundHit, true);
  assert.equal(part.settled, true);
  assert.ok(part.pos.x < -1.4, `expected settled left part clearly outside left flank, got x=${part.pos.x}`);
});

test('accumulateZoneDamage tracks hit zone weights accurately without affecting unhit zone', () => {
  const zd = { front: 0, rear: 0, left: 0, right: 0 };
  accumulateZoneDamage(zd, HIT_ZONES.FRONT_RIGHT, 0.4);
  assert.ok(zd.front > 0.25);
  assert.ok(zd.right > 0.2);
  assert.equal(zd.rear, 0);
  assert.equal(zd.left, 0);
});
