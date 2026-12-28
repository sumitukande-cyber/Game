/**
 * Pure, deterministic animated collapse physics for destructible world elements.
 * Zero Three.js dependencies — unit-tested directly with node:test.
 *
 * Models real-life collapse behavior:
 * - Speed & impact force govern creaking delay, initial tip velocity, and shatter burst.
 * - Inverted-pendulum gravity acceleration (alpha ~ (g/L) * sin(theta)) makes falling trees,
 *   posts, and pillars start slowly with a creak, accelerate naturally, slam into the ground,
 *   emit a dust-impact event, bounce slightly inelastically, and settle permanently.
 * - Multi-part structures (timber houses, stone temple) release pieces in structural order:
 *   struck wall planks -> porch/corner pillars -> gables & ridge beam -> roof slabs -> chimney.
 */

const G = 18.0;

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

/**
 * Computes physical collapse animation parameters scaled by real impact speed & force.
 */
export function createCollapseBody({
  type = 'pine',
  impactSpeed = 8,
  dirX = 0,
  dirZ = -1,
  broken = true,
  dmgRatio = 1,
}) {
  const len = Math.hypot(dirX, dirZ) || 1;
  const nx = dirX / len;
  const nz = dirZ / len;
  const spd = clamp(impactSpeed, 1.5, 36);
  const forceNorm = clamp(spd / 16, 0.12, 2.2);

  if (type === 'post') {
    return {
      type,
      nx,
      nz,
      broken,
      dmgRatio,
      angle: 0,
      targetAngle: broken ? Math.PI * 0.49 : clamp(dmgRatio * 0.42, 0.08, 0.42),
      angVel: broken ? clamp(1.6 + forceNorm * 3.8, 1.8, 8.5) : forceNorm * 1.6,
      delay: 0,
      elapsed: 0,
      gravityScale: 2.8,
      bounce: 0.28,
      bounced: false,
      justHitGround: false,
      settled: false,
      slideDist: 0,
      slideVel: broken ? clamp(spd * 0.38, 1.2, 8.5) : 0,
      wobble: 0,
      dropY: 0,
      dropVel: 0,
    };
  }

  if (type === 'pine' || type === 'broadleaf') {
    // High-speed slam snaps & drops fast; moderate hit makes wood creak/shudder before falling!
    const delay = broken ? clamp(0.42 - forceNorm * 0.26, 0.04, 0.40) : 0;
    const baseTilt = type === 'pine' ? Math.PI * 0.48 : Math.PI * 0.46;
    return {
      type,
      nx,
      nz,
      broken,
      dmgRatio,
      angle: 0,
      targetAngle: broken ? baseTilt : clamp(dmgRatio * 0.34, 0.06, 0.34),
      angVel: broken ? clamp(0.35 + forceNorm * 0.95, 0.35, 2.4) : clamp(0.3 + forceNorm * 0.5, 0.25, 1.2),
      delay,
      elapsed: 0,
      gravityScale: type === 'pine' ? 1.55 : 1.75,
      bounce: 0.16,
      bounced: false,
      justHitGround: false,
      settled: false,
      slideDist: 0,
      slideVel: broken ? clamp(forceNorm * 0.45, 0.15, 1.1) : 0,
      wobble: 0,
      dropY: 0,
      dropVel: 0,
    };
  }

  if (type === 'rock') {
    return {
      type,
      nx,
      nz,
      broken,
      dmgRatio,
      angle: 0,
      targetAngle: broken ? 0.85 : clamp(dmgRatio * 0.42, 0.08, 0.42),
      angVel: broken ? clamp(1.2 + forceNorm * 2.2, 1.2, 5.2) : clamp(0.6 + forceNorm * 1.1, 0.4, 2.5),
      delay: 0,
      elapsed: 0,
      gravityScale: 2.2,
      bounce: 0.14,
      bounced: false,
      justHitGround: false,
      settled: false,
      slideDist: 0,
      slideVel: broken ? clamp(spd * 0.16, 0.6, 3.6) : 0,
      wobble: 0,
      dropY: 0,
      dropVel: 0,
    };
  }

  if (type === 'terrace') {
    return {
      type,
      nx,
      nz,
      broken,
      dmgRatio,
      angle: 0,
      targetAngle: broken ? 0.24 : clamp(dmgRatio * 0.10, 0.03, 0.10),
      angVel: broken ? clamp(0.25 + forceNorm * 0.45, 0.2, 1.2) : 0.18,
      delay: broken ? clamp(0.22 - forceNorm * 0.10, 0.04, 0.22) : 0,
      elapsed: 0,
      gravityScale: 1.4,
      bounce: 0.06,
      bounced: false,
      justHitGround: false,
      settled: false,
      slideDist: 0,
      slideVel: broken ? clamp(forceNorm * 0.6, 0.2, 1.6) : 0,
      wobble: 0,
      dropY: 0,
      dropVel: 0,
    };
  }

  // Default fallback (single-group rigid fall)
  return {
    type,
    nx,
    nz,
    broken,
    dmgRatio,
    angle: 0,
    targetAngle: broken ? 0.45 : clamp(dmgRatio * 0.20, 0.04, 0.20),
    angVel: clamp(0.35 + forceNorm * 0.75, 0.3, 1.8),
    delay: broken ? clamp(0.25 - forceNorm * 0.12, 0.04, 0.25) : 0,
    elapsed: 0,
    gravityScale: 1.6,
    bounce: 0.10,
    bounced: false,
    justHitGround: false,
    settled: false,
    slideDist: 0,
    slideVel: 0,
    wobble: 0,
    dropY: 0,
    dropVel: 0,
  };
}

/**
 * Advances a single falling obstacle (tree, post, rock, terrace) with inverted-pendulum physics.
 */
export function stepCollapseBody(body, dtRaw) {
  body.justHitGround = false;
  if (body.settled) return body;
  const dt = Math.min(Math.max(dtRaw, 0), 0.05);
  body.elapsed += dt;

  // Creaking wood shudder before snapping loose!
  if (body.elapsed < body.delay) {
    const progress = body.elapsed / Math.max(body.delay, 0.001);
    body.wobble = Math.sin(body.elapsed * 38.0) * 0.025 * (1 - progress * 0.4);
    body.angle = Math.max(0, body.angle + 0.08 * dt);
    return body;
  }
  body.wobble = 0;

  if (body.broken) {
    // Inverted-pendulum gravity torque: slowly starts leaning, accelerates hard toward ground!
    const torque = Math.sin(Math.max(0.14, body.angle)) * body.gravityScale * 4.8;
    body.angVel += torque * dt;
    body.angle += body.angVel * dt;

    // Horizontal kick/slide decaying with ground friction
    if (body.slideVel > 0.01) {
      body.slideDist += body.slideVel * dt;
      body.slideVel *= Math.exp(-3.4 * dt);
    }

    if (body.angle >= body.targetAngle) {
      body.angle = body.targetAngle;
      if (!body.bounced && body.angVel > 1.1) {
        body.bounced = true;
        body.justHitGround = true;
        body.angVel = -body.angVel * body.bounce;
      } else {
        body.angVel = 0;
        body.settled = true;
        if (!body.bounced) {
          body.bounced = true;
          body.justHitGround = true;
        }
      }
    }
  } else {
    // Partial dent/lean: damped spring settling permanently at damaged angle
    const k = 26.0;
    const c = 6.2;
    body.angVel += (k * (body.targetAngle - body.angle) - c * body.angVel) * dt;
    body.angle = clamp(body.angle + body.angVel * dt, -0.1, body.targetAngle + 0.14);
    if (Math.abs(body.targetAngle - body.angle) < 0.004 && Math.abs(body.angVel) < 0.02) {
      body.angle = body.targetAngle;
      body.angVel = 0;
      body.settled = true;
    }
  }

  return body;
}

/**
 * Computes structural release timing & initial velocity for a single piece of a
 * multi-part destructible building (timber plank, pillar, window, door, gable, roof, chimney).
 *
 * @param {object} p
 * @param {'plank'|'window'|'door'|'porchPost'|'pillar'|'beam'|'gable'|'roof'|'chimney'|'tier'} p.role
 * @param {number} p.impactSpeed   Collision speed in m/s
 * @param {number} p.dirX          World-space impact direction X (normalized)
 * @param {number} p.dirZ          World-space impact direction Z (normalized)
 * @param {number} p.localDist     Approximate distance from impact point (0 = directly struck)
 * @param {number} p.rand          Deterministic random [0..1] for organic scatter
 * @param {boolean} p.fullCollapse Whether entire building is collapsing vs partial wall smash
 */
export function createHousePieceState({
  role = 'plank',
  impactSpeed = 10,
  dirX = 0,
  dirZ = -1,
  localDist = 2,
  rand = 0.5,
  fullCollapse = true,
}) {
  const spd = clamp(impactSpeed, 2, 34);
  const f = clamp(spd / 12, 0.25, 2.2);
  const rSigned = (rand - 0.5) * 2;
  const distFactor = clamp(localDist / 6.0, 0, 1);

  // Realistic staggered structural failure order — faster crash collapses faster!
  const speedScale = clamp(1.35 - f * 0.45, 0.32, 1.35);
  let delay = 0;
  let speedMul = 1.0;
  let lift = 1.4;
  let spin = 3.2;
  let bounce = 0.16;

  switch (role) {
    case 'plank':
      delay = distFactor * 0.42 * speedScale + rand * 0.12;
      speedMul = 0.65 - distFactor * 0.25;
      lift = 1.6 + rand * 2.2;
      spin = 3.6 + rand * 3.8;
      bounce = 0.22;
      break;
    case 'window':
    case 'door':
      delay = distFactor * 0.28 * speedScale + rand * 0.08;
      speedMul = 0.72 - distFactor * 0.22;
      lift = 1.2 + rand * 1.8;
      spin = 4.2 + rand * 3.2;
      bounce = 0.20;
      break;
    case 'porchPost':
      delay = (0.06 + distFactor * 0.28) * speedScale;
      speedMul = 0.42;
      lift = 0.8 + rand * 1.0;
      spin = 2.6 + rand * 1.8;
      bounce = 0.16;
      break;
    case 'pillar':
      delay = (0.20 + distFactor * 0.45) * speedScale;
      speedMul = 0.28;
      lift = 0.5 + rand * 0.7;
      spin = 1.7 + rand * 1.2;
      bounce = 0.12;
      break;
    case 'beam':
      delay = (0.44 + rand * 0.18) * speedScale;
      speedMul = 0.22;
      lift = 0.4 + rand * 0.6;
      spin = 1.4 + rand * 1.0;
      bounce = 0.10;
      break;
    case 'gable':
      delay = (0.48 + distFactor * 0.16) * speedScale;
      speedMul = 0.26;
      lift = 0.6 + rand * 0.8;
      spin = 1.6 + rand * 1.1;
      bounce = 0.12;
      break;
    case 'roof':
      // Roof panels hang briefly while timber cracks underneath, then slide & slam down!
      delay = (0.64 + rand * 0.22) * speedScale;
      speedMul = 0.24;
      lift = 0.3 + rand * 0.5;
      spin = 0.95 + rand * 0.55;
      bounce = 0.08;
      break;
    case 'chimney':
      delay = (0.52 + rand * 0.36) * speedScale;
      speedMul = 0.34;
      lift = 1.1 + rand * 1.5;
      spin = 2.8 + rand * 2.4;
      bounce = 0.16;
      break;
    case 'tier':
      delay = (0.18 + distFactor * 0.55) * speedScale;
      speedMul = 0.20;
      lift = 0.4 + rand * 0.5;
      spin = 0.8 + rand * 0.5;
      bounce = 0.06;
      break;
  }

  if (!fullCollapse) {
    // Partial hit pushes wall pieces slowly & creates localized wood cracking without full collapse
    speedMul *= 0.48;
    lift *= 0.55;
    delay *= 1.15;
  }

  const outSpeed = spd * speedMul * (0.65 + rand * 0.55);
  const spread = rSigned * clamp(1.2 + f * 1.8, 0.8, 4.2);
  const sideX = -dirZ;
  const sideZ = dirX;

  return {
    role,
    delay,
    elapsed: 0,
    released: false,
    settled: false,
    justHitGround: false,
    vx: dirX * outSpeed + sideX * spread * 0.65,
    vy: lift * (0.6 + f * 0.35),
    vz: dirZ * outSpeed + sideZ * spread * 0.65,
    rvx: rSigned * spin * (0.55 + 0.45 * f),
    rvy: ((rand * 7.3) % 1 - 0.5) * spin * 1.4,
    rvz: (rand < 0.5 ? -1 : 1) * spin * 0.75,
    wobbleX: 0,
    wobbleZ: 0,
    bounces: 0,
    maxBounces: role === 'roof' || role === 'tier' ? 1 : 2,
    bounce,
  };
}

/**
 * Advances one detached building piece's translation + rotation with gravity & ground bounce.
 * Mutates both `piece` and `pos`/`rot` objects passed in to stay zero-allocation on Android.
 */
export function stepHousePiece(piece, pos, rot, groundY, dtRaw) {
  piece.justHitGround = false;
  if (piece.settled) return false;
  const dt = Math.min(Math.max(dtRaw, 0), 0.05);
  piece.elapsed += dt;

  // Brief shudder/creak as wood cracks before giving way!
  if (piece.elapsed < piece.delay) {
    const s = Math.sin(piece.elapsed * 42.0) * 0.035;
    piece.wobbleX = s;
    piece.wobbleZ = -s * 0.7;
    return false;
  }
  if (!piece.released) {
    piece.released = true;
    piece.wobbleX = 0;
    piece.wobbleZ = 0;
  }

  piece.vy -= G * dt;
  pos.x += piece.vx * dt;
  pos.y += piece.vy * dt;
  pos.z += piece.vz * dt;
  rot.x += piece.rvx * dt;
  rot.y += piece.rvy * dt;
  rot.z += piece.rvz * dt;

  // Gentle air damping so large roof slabs tumble with real weight
  const drag = piece.role === 'roof' || piece.role === 'tier' ? 0.92 : 0.45;
  piece.vx *= Math.exp(-drag * dt);
  piece.vz *= Math.exp(-drag * dt);

  if (pos.y <= groundY) {
    pos.y = groundY;
    if (piece.bounces < piece.maxBounces && Math.abs(piece.vy) > 1.8) {
      piece.justHitGround = true;
      piece.bounces++;
      piece.vy = -piece.vy * piece.bounce;
      piece.vx *= 0.48;
      piece.vz *= 0.48;
      piece.rvx *= 0.42;
      piece.rvy *= 0.42;
      piece.rvz *= 0.42;
    } else {
      if (piece.bounces === 0 && Math.abs(piece.vy) > 1.2) {
        piece.justHitGround = true;
      }
      piece.vy = 0;
      piece.vx *= 0.25;
      piece.vz *= 0.25;
      piece.rvx *= 0.2;
      piece.rvy *= 0.2;
      piece.rvz *= 0.2;
      if (Math.hypot(piece.vx, piece.vz) < 0.14 && Math.abs(piece.rvx) + Math.abs(piece.rvz) < 0.16) {
        piece.vx = piece.vy = piece.vz = 0;
        piece.rvx = piece.rvy = piece.rvz = 0;
        piece.settled = true;
      }
    }
  }
  return true;
}

/**
 * Pure mapping from normalized vehicle damage [0..1] to visible body deformation,
 * windshield cracks, headlight failure, hood smoke/fire rates, and wreck/restart state.
 */
export function computeDamageVisualState(carDamage = 0, damageSide = 0, timeSec = 0) {
  const dmg = clamp(carDamage, 0, 1);
  const side = clamp(damageSide, -1, 1);
  const isWrecked = dmg >= 0.999;

  // Windshield crack stage: 0 clean, 1 spiderweb corner, 2 heavy across half, 3 shattered
  const crackStage = dmg >= 0.78 ? 3 : dmg >= 0.48 ? 2 : dmg >= 0.20 ? 1 : 0;

  // Hood pops slightly open and tilts unevenly as front frame bends
  const hoodPop = dmg > 0.12 ? clamp((dmg - 0.12) * 0.56, 0, 0.46) : 0;
  const hoodTwist = side * dmg * 0.12;

  // Front steel bumper sags & twists
  const bumperDrop = dmg * 0.18;
  const bumperTilt = side * dmg * 0.18;
  const bumperShiftZ = dmg * 0.14;

  // Headlight flicker above 50% damage, broken/dead one side above 65%, both out when wrecked
  let headLightL = 1.65;
  let headLightR = 1.65;
  if (isWrecked) {
    headLightL = 0.0;
    headLightR = 0.0;
  } else if (dmg > 0.45) {
    const flick = Math.sin(timeSec * 37.0) * Math.sin(timeSec * 19.0);
    if (side <= 0.15) headLightL = flick > 0.1 ? 1.1 : 0.15;
    if (side >= -0.15) headLightR = flick < -0.15 ? 1.1 : 0.15;
    if (dmg > 0.72) {
      if (side <= 0) headLightL = 0.05;
      else headLightR = 0.05;
    }
  }

  // Wheel camber & slight wobble when suspension takes serious hits
  const wheelCamber = dmg > 0.28 ? (dmg - 0.28) * 0.22 : 0;

  // Progressive engine smoke & fiery embers
  const smokeRate = dmg > 0.30 ? clamp((dmg - 0.30) / 0.70, 0, 1.0) : 0;
  const fireRate = dmg > 0.74 ? clamp((dmg - 0.74) / 0.26, 0, 1.0) : 0;

  return {
    dmg,
    side,
    isWrecked,
    crackStage,
    hoodPop,
    hoodTwist,
    bumperDrop,
    bumperTilt,
    bumperShiftZ,
    headLightL,
    headLightR,
    wheelCamber,
    smokeRate,
    fireRate,
    cargoTilt: dmg * 0.24 * (side >= 0 ? 1 : -1),
    chassisSquashZ: 1 - dmg * 0.075,
    chassisDropY: dmg * 0.12,
  };
}
