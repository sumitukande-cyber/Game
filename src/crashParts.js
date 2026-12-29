/**
 * Pure, deterministic Directional Vehicle Part Detachment & Rigid-Body OBB Deflection Module.
 * Zero Three.js / DOM dependencies — unit-tested directly with node:test.
 *
 * Enforces two core physical invariants:
 * 1. Directional Part Loss: Every crash impact selects an intact detachable part strictly
 *    from the struck hit zone (front, front_left, front_right, left, right, rear_left,
 *    rear_right, rear). Opposite or unhit sides NEVER shed parts.
 * 2. Zero In-Body Clipping: Any external flying piece (debris chunk, collapsing beam/plank,
 *    tree/post cap, or detached car part) intersecting the vehicle's 3D OBB hull is pushed
 *    cleanly outside the rigid body boundary and deflected outward.
 */

export const HIT_ZONES = Object.freeze({
  FRONT: 'front',
  FRONT_LEFT: 'front_left',
  FRONT_RIGHT: 'front_right',
  LEFT: 'left',
  RIGHT: 'right',
  REAR_LEFT: 'rear_left',
  REAR_RIGHT: 'rear_right',
  REAR: 'rear',
});

export const CAR_OBB_HALF_W = 1.25;
export const CAR_OBB_HALF_L = 1.94;
export const CAR_OBB_HEIGHT = 2.48;
export const CRASH_PART_THRESHOLD = 3.6;

/**
 * Strictly zone-scoped part detachment priority lists.
 * Only parts physically mounted at that hit area can ever break loose from a hit there.
 */
export const ZONE_PART_ORDER = Object.freeze({
  [HIT_ZONES.FRONT]: ['frontBumper', 'grille', 'hood', 'roofLights'],
  [HIT_ZONES.FRONT_LEFT]: ['fenderFL', 'mirrorL', 'frontBumper', 'hood', 'roofLights'],
  [HIT_ZONES.FRONT_RIGHT]: ['fenderFR', 'mirrorR', 'snorkel', 'frontBumper', 'hood'],
  [HIT_ZONES.LEFT]: ['sideStepL', 'mirrorL', 'fenderFL', 'fenderRL', 'roofCrateL'],
  [HIT_ZONES.RIGHT]: ['sideStepR', 'mirrorR', 'snorkel', 'fenderFR', 'fenderRR', 'jerryCanR'],
  [HIT_ZONES.REAR_LEFT]: ['mudFlapL', 'ladder', 'fenderRL', 'rearBumper', 'spareWheel'],
  [HIT_ZONES.REAR_RIGHT]: ['mudFlapR', 'antenna', 'fenderRR', 'rearBumper', 'spareWheel'],
  [HIT_ZONES.REAR]: ['rearBumper', 'spareWheel', 'ladder', 'antenna', 'mudFlapL', 'mudFlapR'],
});

/**
 * Local-space outward mount normal (+right, +fwd, +up) & mass feel per detachable part key.
 */
export const PART_LAUNCH_PROFILES = Object.freeze({
  frontBumper: { r: 0.0, f: 1.0, u: 0.45, spin: 7.5 },
  grille:      { r: 0.0, f: 1.0, u: 0.55, spin: 8.5 },
  hood:        { r: 0.0, f: 0.65, u: 1.15, spin: 6.2 },
  roofLights:  { r: 0.0, f: 0.70, u: 1.05, spin: 9.2 },
  fenderFL:    { r: -0.92, f: 0.55, u: 0.55, spin: 8.8 },
  fenderFR:    { r: 0.92, f: 0.55, u: 0.55, spin: 8.8 },
  mirrorL:     { r: -1.0, f: 0.25, u: 0.75, spin: 12.5 },
  mirrorR:     { r: 1.0, f: 0.25, u: 0.75, spin: 12.5 },
  snorkel:     { r: 0.95, f: 0.25, u: 0.85, spin: 9.0 },
  sideStepL:   { r: -1.0, f: 0.0, u: 0.35, spin: 7.0 },
  sideStepR:   { r: 1.0, f: 0.0, u: 0.35, spin: 7.0 },
  fenderRL:    { r: -0.92, f: -0.55, u: 0.55, spin: 8.8 },
  fenderRR:    { r: 0.92, f: -0.55, u: 0.55, spin: 8.8 },
  roofCrateL:  { r: -0.65, f: -0.10, u: 1.15, spin: 6.8 },
  jerryCanR:   { r: 0.65, f: -0.15, u: 1.10, spin: 7.8 },
  mudFlapL:    { r: -0.60, f: -0.95, u: 0.35, spin: 11.0 },
  mudFlapR:    { r: 0.60, f: -0.95, u: 0.35, spin: 11.0 },
  ladder:      { r: -0.45, f: -1.0, u: 0.65, spin: 7.4 },
  antenna:     { r: 0.55, f: -0.95, u: 1.05, spin: 13.0 },
  rearBumper:  { r: 0.0, f: -1.0, u: 0.45, spin: 7.2 },
  spareWheel:  { r: 0.08, f: -1.0, u: 0.70, spin: 6.0 },
});

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

/**
 * Classifies an impact contact in vehicle-local coordinates (+right, +fwd) into one of 8 hit zones.
 */
export function classifyHitZone(
  localRight = 0,
  localFwd = 0,
  inRight = 0,
  inFwd = 0,
  halfW = CAR_OBB_HALF_W,
  halfL = CAR_OBB_HALF_L
) {
  // Normalize contact coordinates and blend gently with inward force direction
  const uR = clamp(localRight / Math.max(halfW, 0.25), -1, 1);
  const uF = clamp(localFwd / Math.max(halfL, 0.25), -1, 1);
  // Note: inward vector points FROM obstacle INTO car, so struck car surface is (-inRight, -inFwd)
  const wR = clamp(uR * 0.78 + (-inRight) * 0.22, -1, 1);
  const wF = clamp(uF * 0.78 + (-inFwd) * 0.22, -1, 1);

  if (wF >= 0.44) {
    if (wR <= -0.36) return HIT_ZONES.FRONT_LEFT;
    if (wR >= 0.36) return HIT_ZONES.FRONT_RIGHT;
    return HIT_ZONES.FRONT;
  }
  if (wF <= -0.44) {
    if (wR <= -0.36) return HIT_ZONES.REAR_LEFT;
    if (wR >= 0.36) return HIT_ZONES.REAR_RIGHT;
    return HIT_ZONES.REAR;
  }
  return wR < 0 ? HIT_ZONES.LEFT : HIT_ZONES.RIGHT;
}

/**
 * Selects the next attached part located specifically in `zone` (or null if all parts there detached).
 * Accepts an optional `availableSet` (Set or object map) so vehicle-specific trim differences work cleanly.
 */
export function selectPartForCrashZone(zone, detachedSet, availableSet = null) {
  const candidates = ZONE_PART_ORDER[zone] || ZONE_PART_ORDER[HIT_ZONES.FRONT];
  for (let i = 0; i < candidates.length; i++) {
    const key = candidates[i];
    if (detachedSet && detachedSet.has(key)) continue;
    if (availableSet && !(availableSet instanceof Set ? availableSet.has(key) : availableSet[key])) {
      continue;
    }
    return key;
  }
  return null;
}

/**
 * Maps a detailed 8-direction zone into primary axle/side damage axes (+front/rear/left/right).
 */
export function accumulateZoneDamage(zoneDamage, zone, dmgAmt) {
  if (!zoneDamage || dmgAmt <= 0) return zoneDamage;
  switch (zone) {
    case HIT_ZONES.FRONT:
      zoneDamage.front = clamp(zoneDamage.front + dmgAmt, 0, 1);
      break;
    case HIT_ZONES.FRONT_LEFT:
      zoneDamage.front = clamp(zoneDamage.front + dmgAmt * 0.72, 0, 1);
      zoneDamage.left = clamp(zoneDamage.left + dmgAmt * 0.65, 0, 1);
      break;
    case HIT_ZONES.FRONT_RIGHT:
      zoneDamage.front = clamp(zoneDamage.front + dmgAmt * 0.72, 0, 1);
      zoneDamage.right = clamp(zoneDamage.right + dmgAmt * 0.65, 0, 1);
      break;
    case HIT_ZONES.LEFT:
      zoneDamage.left = clamp(zoneDamage.left + dmgAmt, 0, 1);
      break;
    case HIT_ZONES.RIGHT:
      zoneDamage.right = clamp(zoneDamage.right + dmgAmt, 0, 1);
      break;
    case HIT_ZONES.REAR_LEFT:
      zoneDamage.rear = clamp(zoneDamage.rear + dmgAmt * 0.72, 0, 1);
      zoneDamage.left = clamp(zoneDamage.left + dmgAmt * 0.65, 0, 1);
      break;
    case HIT_ZONES.REAR_RIGHT:
      zoneDamage.rear = clamp(zoneDamage.rear + dmgAmt * 0.72, 0, 1);
      zoneDamage.right = clamp(zoneDamage.right + dmgAmt * 0.65, 0, 1);
      break;
    case HIT_ZONES.REAR:
      zoneDamage.rear = clamp(zoneDamage.rear + dmgAmt, 0, 1);
      break;
  }
  return zoneDamage;
}

/**
 * Pushes any point `(pos.x, pos.y, pos.z)` (and reflects optional `vel`) cleanly outside the
 * vehicle's 3D Oriented Bounding Box so flying debris, beams, or car parts NEVER clip inside.
 * Zero allocations — mutates `pos` (and `vel` if provided) in place and returns boolean `pushed`.
 */
export function deflectPointOutOfVehicleOBB(
  pos,
  vel,
  vs,
  margin = 0.24,
  halfW = CAR_OBB_HALF_W,
  halfL = CAR_OBB_HALF_L,
  hullH = CAR_OBB_HEIGHT
) {
  if (!pos || !vs) return false;
  const py = pos.y;
  const bottomY = vs.y - 0.12;
  const topY = vs.y + hullH + margin * 0.5;
  if (py < bottomY || py > topY) return false;

  const dx = pos.x - vs.x;
  const dz = pos.z - vs.z;
  const fx = Math.sin(vs.a);
  const fz = -Math.cos(vs.a);
  const rx = -fz;
  const rz = fx;

  const lr = dx * rx + dz * rz;
  const lf = dx * fx + dz * fz;
  const hw = halfW + margin;
  const hl = halfL + margin;

  if (Math.abs(lr) >= hw || Math.abs(lf) >= hl) return false;

  const penR = hw - Math.abs(lr);
  const penF = hl - Math.abs(lf);
  const penUp = topY - py;

  // If high near roof/hood top, bounce cleanly UP onto/over roof instead of snapping sideways
  if (py > vs.y + hullH - 0.45 && penUp < Math.min(penR, penF) + 0.35) {
    pos.y = topY + 0.02;
    if (vel) {
      vel.vy = Math.max(vel.vy, 2.2);
    }
    return true;
  }

  let nmx = 0;
  let nmz = 0;
  let push = 0;
  if (penR <= penF) {
    const sgnR = lr >= 0 ? 1 : -1;
    nmx = rx * sgnR;
    nmz = rz * sgnR;
    push = penR + 0.02;
  } else {
    const sgnF = lf >= 0 ? 1 : -1;
    nmx = fx * sgnF;
    nmz = fz * sgnF;
    push = penF + 0.02;
  }

  pos.x += nmx * push;
  pos.z += nmz * push;

  if (vel) {
    const vn = vel.vx * nmx + vel.vz * nmz;
    const carVn = (vs.vx || 0) * nmx + (vs.vz || 0) * nmz;
    const minOut = Math.max(1.4, carVn + 1.6);
    if (vn < minOut) {
      const dv = minOut - vn;
      vel.vx += nmx * dv;
      vel.vz += nmz * dv;
    }
    vel.vy = Math.max(vel.vy, 0.8);
  }
  return true;
}

/**
 * Computes initial ballistic physics for a car part torn loose at `(worldX, worldY, worldZ)`
 * so it flings outward from the struck car side/end without passing into the car chassis.
 */
export function createDetachedPartBody({
  key,
  zone,
  pos,
  rot,
  vs,
  impactSpeed = 8,
  dirX = 0,
  dirZ = -1,
  rand = 0.5,
}) {
  const prof = PART_LAUNCH_PROFILES[key] || { r: 0, f: 1, u: 0.6, spin: 8.0 };
  const fx = Math.sin(vs?.a || 0);
  const fz = -Math.cos(vs?.a || 0);
  const rx = -fz;
  const rz = fx;

  // Outward vector from vehicle center through the part's mount direction
  let outX = rx * prof.r + fx * prof.f;
  let outZ = rz * prof.r + fz * prof.f;
  const outLen = Math.hypot(outX, outZ) || 1;
  outX /= outLen;
  outZ /= outLen;

  // Blend mount outward normal with vehicle impact recoil direction (away from car!)
  const spd = clamp(impactSpeed, 3.0, 32.0);
  const rSigned = (rand - 0.5) * 2;
  const sideX = -outZ;
  const sideZ = outX;

  // Launch speed scales realistically with crash violence, always escaping the car hull cleanly
  const kick = clamp(2.8 + spd * 0.42, 3.4, 13.5);
  const carInherit = 0.25;

  const state = {
    key,
    zone,
    pos: { x: pos.x, y: pos.y, z: pos.z },
    rot: { x: rot.x, y: rot.y, z: rot.z },
    vel: {
      vx: (vs?.vx || 0) * carInherit + outX * kick - dirX * spd * 0.14 + sideX * rSigned * 1.8,
      vy: clamp(prof.u * (3.2 + spd * 0.28) + rand * 1.6, 2.6, 9.2),
      vz: (vs?.vz || 0) * carInherit + outZ * kick - dirZ * spd * 0.14 + sideZ * rSigned * 1.8,
    },
    angVel: {
      rx: rSigned * prof.spin * 0.85,
      ry: ((rand * 5.7) % 1 - 0.5) * prof.spin * 1.2,
      rz: (rand < 0.5 ? -1 : 1) * prof.spin * 0.9,
    },
    bounces: 0,
    settled: false,
    justHitGround: false,
  };

  // Guarantee initial spawn position & velocity are already clear outside the car OBB
  if (vs) {
    deflectPointOutOfVehicleOBB(state.pos, state.vel, vs, 0.20);
  }
  return state;
}

/**
 * Steps a detached car part with gravity, terrain bounce, rolling settle, and OBB car deflection.
 */
export function stepDetachedPartBody(part, groundY, vs, dtRaw, floorOffset = 0.16) {
  part.justHitGround = false;
  if (part.settled) return false;
  const dt = Math.min(Math.max(dtRaw || 0, 0), 0.05);
  if (dt <= 0) return false;

  part.vel.vy -= 18.0 * dt;
  part.pos.x += part.vel.vx * dt;
  part.pos.y += part.vel.vy * dt;
  part.pos.z += part.vel.vz * dt;
  part.rot.x += part.angVel.rx * dt;
  part.rot.y += part.angVel.ry * dt;
  part.rot.z += part.angVel.rz * dt;

  // Never allow detached part back inside the car rigid body!
  if (vs) {
    deflectPointOutOfVehicleOBB(part.pos, part.vel, vs, 0.22);
  }

  const floor = groundY + floorOffset;
  if (part.pos.y <= floor) {
    part.pos.y = floor;
    if (part.bounces < 3 && Math.abs(part.vel.vy) > 1.35) {
      part.justHitGround = true;
      part.bounces++;
      part.vel.vy = -part.vel.vy * 0.34;
      part.vel.vx *= 0.62;
      part.vel.vz *= 0.62;
      part.angVel.rx *= 0.56;
      part.angVel.ry *= 0.56;
      part.angVel.rz *= 0.56;
    } else {
      if (part.bounces === 0 && Math.abs(part.vel.vy) > 1.0) {
        part.justHitGround = true;
      }
      part.vel.vy = 0;
      part.vel.vx *= Math.exp(-7.5 * dt);
      part.vel.vz *= Math.exp(-7.5 * dt);
      part.angVel.rx *= Math.exp(-8.5 * dt);
      part.angVel.ry *= Math.exp(-8.5 * dt);
      part.angVel.rz *= Math.exp(-8.5 * dt);
      if (Math.hypot(part.vel.vx, part.vel.vz) < 0.14) {
        part.vel.vx = part.vel.vy = part.vel.vz = 0;
        part.angVel.rx = part.angVel.ry = part.angVel.rz = 0;
        part.settled = true;
      }
    }
  }
  return true;
}
