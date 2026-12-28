/**
 * Real-life material hardness, softness, restitution, and permanent destruction physics.
 * Pure, deterministic module — zero Three.js dependencies (unit-tested with node:test).
 */

export const MATERIALS = {
  foliage: {
    hardness: 0.04,
    breakSpeed: 1.4,
    dentSpeed: 0.5,
    speedKeepOnBreak: 0.99,
    tangentKeep: 0.96,
    restitution: 0.0,
    solid: false,
    carDamageScale: 0.0,
    debrisColor: [0.24, 0.42, 0.16],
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
    carDamageScale: 0.02,
    debrisColor: [0.46, 0.30, 0.18],
    debrisCount: 6,
  },
  broadleaf: {
    hardness: 0.40,
    breakSpeed: 8.8,
    dentSpeed: 3.0,
    speedKeepOnBreak: 0.62,
    tangentKeep: 0.72,
    restitution: 0.0,
    solid: true,
    carDamageScale: 0.10,
    debrisColor: [0.34, 0.25, 0.16],
    debrisCount: 9,
  },
  pine: {
    hardness: 0.56,
    breakSpeed: 13.0,
    dentSpeed: 4.0,
    speedKeepOnBreak: 0.48,
    tangentKeep: 0.68,
    restitution: 0.01,
    solid: true,
    carDamageScale: 0.14,
    debrisColor: [0.28, 0.19, 0.12],
    debrisCount: 10,
  },
  terrace: {
    hardness: 0.62,
    breakSpeed: 9.5,
    dentSpeed: 3.5,
    speedKeepOnBreak: 0.38,
    tangentKeep: 0.62,
    restitution: 0.0,
    solid: true,
    carDamageScale: 0.16,
    debrisColor: [0.48, 0.40, 0.28],
    debrisCount: 9,
  },
  hut: {
    hardness: 0.76,
    breakSpeed: 10.2,
    dentSpeed: 2.0,
    speedKeepOnBreak: 0.30,
    tangentKeep: 0.46,
    restitution: 0.01,
    solid: true,
    carDamageScale: 0.32,
    debrisColor: [0.54, 0.34, 0.22],
    debrisCount: 12,
  },
  rock: {
    hardness: 0.92,
    breakSpeed: 14.5,
    dentSpeed: 3.6,
    speedKeepOnBreak: 0.22,
    tangentKeep: 0.42,
    restitution: 0.02,
    solid: true,
    carDamageScale: 0.38,
    debrisColor: [0.44, 0.42, 0.40],
    debrisCount: 10,
  },
  temple: {
    hardness: 0.95,
    breakSpeed: 16.5,
    dentSpeed: 3.8,
    speedKeepOnBreak: 0.14,
    tangentKeep: 0.32,
    restitution: 0.02,
    solid: true,
    carDamageScale: 0.40,
    debrisColor: [0.85, 0.78, 0.66],
    debrisCount: 10,
  },
  cliff: {
    hardness: 0.99,
    breakSpeed: 999,
    dentSpeed: 5.5,
    speedKeepOnBreak: 0.08,
    tangentKeep: 0.28,
    restitution: 0.02,
    solid: true,
    carDamageScale: 0.46,
    debrisColor: [0.48, 0.46, 0.44],
    debrisCount: 8,
  },
  fence: {
    hardness: 0.16,
    breakSpeed: 2.8,
    dentSpeed: 1.0,
    speedKeepOnBreak: 0.88,
    tangentKeep: 0.88,
    restitution: 0.0,
    solid: true,
    carDamageScale: 0.03,
    debrisColor: [0.52, 0.36, 0.22],
    debrisCount: 7,
  },
  crate: {
    hardness: 0.22,
    breakSpeed: 3.4,
    dentSpeed: 1.2,
    speedKeepOnBreak: 0.84,
    tangentKeep: 0.86,
    restitution: 0.01,
    solid: true,
    carDamageScale: 0.04,
    debrisColor: [0.62, 0.45, 0.26],
    debrisCount: 9,
  },
  barrel: {
    hardness: 0.30,
    breakSpeed: 4.0,
    dentSpeed: 1.3,
    speedKeepOnBreak: 0.80,
    tangentKeep: 0.82,
    restitution: 0.02,
    solid: true,
    carDamageScale: 0.06,
    debrisColor: [0.72, 0.26, 0.20],
    debrisCount: 6,
  },
  cairn: {
    hardness: 0.38,
    breakSpeed: 4.8,
    dentSpeed: 1.6,
    speedKeepOnBreak: 0.72,
    tangentKeep: 0.78,
    restitution: 0.01,
    solid: true,
    carDamageScale: 0.09,
    debrisColor: [0.52, 0.50, 0.47],
    debrisCount: 8,
  },
};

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
export function resolveMaterialImpact({ type = 'rock', impactSpeed = 0, headOn = 1, prevHp = 1.0 }) {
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
    return {
      passThrough: true,
      brokenNow: true,
      damagedNow: true,
      nextHp: 0,
      restitution: 0.0,
      normalKeep: mat.speedKeepOnBreak,
      tangentKeep: mat.tangentKeep,
      carDamageAdd: mat.carDamageScale * Math.min(1.2, impactSpeed / 12) * 0.65,
      hitStun: mat.hardness > 0.45 ? Math.min(0.24, impactSpeed * 0.018) : 0,
      mat,
    };
  }

  // Solid impact against surviving hard material (steel/stone/thick timber)
  const hardScale = 0.35 + 0.65 * mat.hardness;
  return {
    passThrough: !mat.solid,
    brokenNow: false,
    damagedNow,
    nextHp,
    restitution: headOn > 0.55 ? 0.0 : mat.restitution,
    normalKeep: 0.0,
    tangentKeep: headOn > 0.55 ? Math.max(0.18, mat.tangentKeep * 0.65) : mat.tangentKeep,
    carDamageAdd: mat.carDamageScale * hardScale * Math.min(1.4, impactSpeed / 10),
    hitStun: impactSpeed > 3.2 ? Math.min(0.32, impactSpeed * 0.028 * hardScale) : 0,
    mat,
  };
}
