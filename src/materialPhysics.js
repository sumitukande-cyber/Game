/**
 * Real-life material hardness, softness, restitution, and permanent destruction physics.
 * Pure, deterministic module — zero Three.js dependencies (unit-tested with node:test).
 */

export const MATERIALS = {
  foliage: {
    hardness: 0.03,
    breakSpeed: 0.4,
    dentSpeed: 0.1,
    speedKeepOnBreak: 1.0,
    tangentKeep: 0.99,
    restitution: 0.0,
    solid: false,
    carDamageScale: 0.0,
    debrisColor: [0.24, 0.44, 0.16],
    debrisCount: 6,
  },
  treeLeaf: {
    hardness: 0.03,
    breakSpeed: 0.4,
    dentSpeed: 0.1,
    speedKeepOnBreak: 1.0,
    tangentKeep: 0.99,
    restitution: 0.0,
    solid: false,
    carDamageScale: 0.0,
    debrisColor: [0.20, 0.46, 0.16],
    debrisCount: 7,
  },
  treeBranch: {
    hardness: 0.09,
    breakSpeed: 0.6,
    dentSpeed: 0.15,
    speedKeepOnBreak: 0.97,
    tangentKeep: 0.96,
    restitution: 0.0,
    solid: false,
    carDamageScale: 0.0,
    debrisColor: [0.34, 0.24, 0.14],
    debrisCount: 5,
  },
  post: {
    hardness: 0.12,
    breakSpeed: 2.2,
    dentSpeed: 0.8,
    speedKeepOnBreak: 0.93,
    tangentKeep: 0.90,
    restitution: 0.0,
    solid: true,
    carDamageScale: 0.0,
    debrisColor: [0.46, 0.30, 0.18],
    debrisCount: 6,
  },
  broadleaf: {
    hardness: 0.48,
    breakSpeed: 10.5,
    dentSpeed: 2.0,
    speedKeepOnBreak: 0.56,
    tangentKeep: 0.70,
    restitution: 0.04,
    solid: true,
    carDamageScale: 0.24,
    debrisColor: [0.34, 0.25, 0.16],
    debrisCount: 9,
  },
  pine: {
    hardness: 0.60,
    breakSpeed: 14.0,
    dentSpeed: 2.2,
    speedKeepOnBreak: 0.42,
    tangentKeep: 0.64,
    restitution: 0.04,
    solid: true,
    carDamageScale: 0.30,
    debrisColor: [0.28, 0.19, 0.12],
    debrisCount: 10,
  },
  spruce: {
    hardness: 0.60,
    breakSpeed: 14.0,
    dentSpeed: 2.2,
    speedKeepOnBreak: 0.42,
    tangentKeep: 0.64,
    restitution: 0.04,
    solid: true,
    carDamageScale: 0.30,
    debrisColor: [0.26, 0.18, 0.11],
    debrisCount: 10,
  },
  terrace: {
    hardness: 0.66,
    breakSpeed: 10.0,
    dentSpeed: 2.2,
    speedKeepOnBreak: 0.38,
    tangentKeep: 0.60,
    restitution: 0.03,
    solid: true,
    carDamageScale: 0.28,
    debrisColor: [0.48, 0.40, 0.28],
    debrisCount: 9,
  },
  hut: {
    hardness: 0.76,
    breakSpeed: 10.5,
    dentSpeed: 2.0,
    speedKeepOnBreak: 0.32,
    tangentKeep: 0.48,
    restitution: 0.03,
    solid: true,
    carDamageScale: 0.32,
    debrisColor: [0.54, 0.34, 0.22],
    debrisCount: 12,
  },
  rock: {
    hardness: 0.92,
    breakSpeed: 15.0,
    dentSpeed: 2.0,
    speedKeepOnBreak: 0.22,
    tangentKeep: 0.42,
    restitution: 0.14,
    solid: true,
    carDamageScale: 0.44,
    debrisColor: [0.44, 0.42, 0.40],
    debrisCount: 10,
  },
  temple: {
    hardness: 0.95,
    breakSpeed: 16.5,
    dentSpeed: 2.2,
    speedKeepOnBreak: 0.14,
    tangentKeep: 0.32,
    restitution: 0.04,
    solid: true,
    carDamageScale: 0.38,
    debrisColor: [0.85, 0.78, 0.66],
    debrisCount: 10,
  },
  cliff: {
    hardness: 0.99,
    breakSpeed: 999,
    dentSpeed: 2.2,
    speedKeepOnBreak: 0.08,
    tangentKeep: 0.28,
    restitution: 0.12,
    solid: true,
    carDamageScale: 0.50,
    debrisColor: [0.48, 0.46, 0.44],
    debrisCount: 8,
  },
  fence: {
    hardness: 0.16,
    breakSpeed: 2.4,
    dentSpeed: 1.0,
    speedKeepOnBreak: 0.94,
    tangentKeep: 0.92,
    restitution: 0.0,
    solid: true,
    carDamageScale: 0.0,
    debrisColor: [0.52, 0.36, 0.22],
    debrisCount: 7,
  },
  crate: {
    hardness: 0.04,
    breakSpeed: 0.25,
    dentSpeed: 0.08,
    speedKeepOnBreak: 1.0,
    tangentKeep: 1.0,
    restitution: 0.0,
    solid: false,
    carDamageScale: 0.0,
    debrisColor: [0.62, 0.45, 0.26],
    debrisCount: 7,
  },
  barrel: {
    hardness: 0.05,
    breakSpeed: 0.25,
    dentSpeed: 0.08,
    speedKeepOnBreak: 1.0,
    tangentKeep: 1.0,
    restitution: 0.0,
    solid: false,
    carDamageScale: 0.0,
    debrisColor: [0.72, 0.26, 0.20],
    debrisCount: 5,
  },
  cairn: {
    hardness: 0.24,
    breakSpeed: 3.4,
    dentSpeed: 1.2,
    speedKeepOnBreak: 0.90,
    tangentKeep: 0.88,
    restitution: 0.0,
    solid: true,
    carDamageScale: 0.0,
    debrisColor: [0.52, 0.50, 0.47],
    debrisCount: 6,
  },
};

export const LARGE_ROCK_MIN_RADIUS = 0.72;
const HARD_DAMAGE_TYPES = new Set([
  'cliff',
  'temple',
  'terrace',
  'hut',
  'pine',
  'spruce',
  'broadleaf',
]);

export function isDamageableObstacle(type, radius = 1.0) {
  if (type === 'rock') return radius >= LARGE_ROCK_MIN_RADIUS;
  return HARD_DAMAGE_TYPES.has(type);
}

export function getMaterialProps(type) {
  return MATERIALS[type] || MATERIALS.rock;
}

/**
 * Pure collision solver using real-life material hardness & permanent destruction state.
 * Mutates nothing except returning the next impact response descriptor.
 *
 * @param {object} p
 * @param {string} p.type          Material key from MATERIALS
 * @param {number} p.impactSpeed   Normal impact velocity (> 0)
 * @param {number} p.headOn        [0..1] cosine alignment with surface normal
 * @param {number} p.prevHp        Remaining obstacle integrity [0..1]
 */
export function resolveMaterialImpact({ type = 'rock', impactSpeed = 0, headOn = 1, prevHp = 1.0, radius = 1.0 }) {
  const mat = getMaterialProps(type);
  const effectiveForce = impactSpeed * (0.45 + 0.55 * headOn);

  // Pushing/leaning gently while holding gas (below real dent threshold) causes ZERO destruction & ZERO car damage!
  if (mat.solid && effectiveForce < mat.dentSpeed) {
    return {
      passThrough: false,
      brokenNow: false,
      damagedNow: false,
      nextHp: prevHp,
      restitution: 0.0,
      normalKeep: 0.0,
      tangentKeep: mat.tangentKeep,
      carDamageAdd: 0.0,
      hitStun: 0.0,
      mat,
    };
  }

  // Only high enough speed/force computes real structural damage (no slow grinding to 0 HP!)
  const dmg = mat.breakSpeed >= 999 ? 0 : Math.min(1.5, effectiveForce / mat.breakSpeed);
  const nextHp = Math.max(0, prevHp - dmg);
  const brokenNow = prevHp > 0 && nextHp <= 0;
  const damagedNow = prevHp > nextHp && effectiveForce >= mat.dentSpeed;

  if (brokenNow) {
    // Smashing right through a soft/medium element preserves momentum proportional to its softness!
    const allowDmg = isDamageableObstacle(type, radius);
    return {
      passThrough: true,
      brokenNow: true,
      damagedNow: true,
      nextHp: 0,
      restitution: 0.0,
      normalKeep: mat.speedKeepOnBreak,
      tangentKeep: mat.tangentKeep,
      carDamageAdd: allowDmg ? mat.carDamageScale * Math.min(1.35, impactSpeed / 10) * 0.72 : 0.0,
      hitStun: allowDmg && mat.hardness > 0.45 ? Math.min(0.24, impactSpeed * 0.018) : 0,
      mat,
    };
  }

  // Solid impact against surviving hard material (rock, cliff, timber tree, masonry)
  const hardScale = 0.42 + 0.58 * mat.hardness;
  const allowDamage = isDamageableObstacle(type, radius);
  return {
    passThrough: !mat.solid,
    brokenNow: false,
    damagedNow,
    nextHp,
    restitution: headOn > 0.55 ? (mat.restitution > 0.08 ? 0.12 : 0.04) : mat.restitution,
    normalKeep: 0.0,
    tangentKeep: headOn > 0.55 ? Math.max(0.20, mat.tangentKeep * 0.65) : mat.tangentKeep,
    carDamageAdd: allowDamage ? mat.carDamageScale * hardScale * Math.min(1.65, impactSpeed / 9.0) : 0.0,
    hitStun: allowDamage && impactSpeed > 3.2 ? Math.min(0.26, impactSpeed * 0.022 * hardScale) : 0.0,
    mat,
  };
}
