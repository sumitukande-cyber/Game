/**
 * Multi-part destructible timber-and-stone alpine cottages and pagoda temple builders.
 * Every wall plank, corner pillar, porch post, window, door, gable, roof panel,
 * ridge beam, and chimney stone is an independent Three.js mesh that cracks, creaks,
 * breaks away, and falls with gravity + bounce in structural order upon impact.
 *
 * Shares cached materials & geometries for low RAM & fast draw calls on Android.
 */
import * as THREE from 'three';
import { createHousePieceState, stepHousePiece, getRestoreDelayForType } from './collapsePhysics.js';
import { deflectPointOutOfVehicleOBB } from './crashParts.js';

const _structTmpPos = { x: 0, y: 0, z: 0 };
const _structTmpVel = { vx: 0, vy: 0, vz: 0 };
const HEARTH_MAT = new THREE.MeshLambertMaterial({
  color: 0x3b261b,
  emissive: 0x8a3a10,
  emissiveIntensity: 0.45,
});

function wrapAngleDiff(target, from) {
  let d = (target - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

const PIECE_RAD_BY_ROLE = {
  plank: 0.56,
  window: 0.44,
  door: 0.58,
  porchPost: 0.34,
  pillar: 0.38,
  beam: 0.65,
  gable: 0.85,
  roof: 1.35,
  chimney: 0.46,
  tier: 0.92,
  crate: 0.48,
  barrel: 0.42,
};

const PIECE_RESIST_BY_ROLE = {
  plank: 0.035,
  window: 0.025,
  door: 0.04,
  porchPost: 0.045,
  pillar: 0.08,
  beam: 0.075,
  gable: 0.085,
  roof: 0.14,
  chimney: 0.085,
  tier: 0.16,
  crate: 0.0,
  barrel: 0.0,
};

function stepStructLifecycle(record, pieces, x, y, z, cosR, sinR, dt, restoreDt, onGroundThud, vs, resetFn, groundAt = null) {
  if (!record.hasActiveAnim && !record.displaced) return;
  const rDt = Math.min(Math.max(restoreDt || dt || 0, 0), 0.1);

  if (record.returning) {
    record.returnProgress = Math.min(1, (record.returnProgress || 0) + rDt / 1.15);
    const t = record.returnProgress;
    const e = t * t * (3 - 2 * t);
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      if (!p.damaged || !p.retPos) continue;
      p.curPos.x = p.retPos.x + (p.restPos.x - p.retPos.x) * e;
      p.curPos.y = p.retPos.y + (p.restPos.y - p.retPos.y) * e;
      p.curPos.z = p.retPos.z + (p.restPos.z - p.retPos.z) * e;
      p.curRot.x = p.retRot.x + p.retDelta.x * e;
      p.curRot.y = p.retRot.y + p.retDelta.y * e;
      p.curRot.z = p.retRot.z + p.retDelta.z * e;
      if (groundAt) {
        const wx = x + p.curPos.x * cosR + p.curPos.z * sinR;
        const wz = z - p.curPos.x * sinR + p.curPos.z * cosR;
        const minLocalY = groundAt(wx, wz) - y + p.floorY;
        if (p.curPos.y < minLocalY) p.curPos.y = minLocalY;
      }
      p.mesh.position.set(p.curPos.x, p.curPos.y, p.curPos.z);
      p.mesh.rotation.set(p.curRot.x, p.curRot.y, p.curRot.z);
    }
    if (record.returnProgress >= 1) {
      resetFn();
    }
    return;
  }

  let anyActive = false;
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (!p.damaged || !p.phys) continue;

    // Sample live terrain height directly underneath this exact piece's world coordinates!
    const wx = x + p.curPos.x * cosR + p.curPos.z * sinR;
    const wz = z - p.curPos.x * sinR + p.curPos.z * cosR;
    const localFloorY = (groundAt ? groundAt(wx, wz) - y : 0) + p.floorY;

    if (p.active) {
      stepHousePiece(p.phys, p.curPos, p.curRot, localFloorY, dt);
      if (groundAt && p.phys.released) {
        const nwx = x + p.curPos.x * cosR + p.curPos.z * sinR;
        const nwz = z - p.curPos.x * sinR + p.curPos.z * cosR;
        const postFloorY = (groundAt(nwx, nwz) - y) + p.floorY;
        if (p.curPos.y < postFloorY) p.curPos.y = postFloorY;
      }
    } else if (p.curPos.y < localFloorY) {
      // Never sink underneath sloped terrain even when resting
      p.curPos.y = localFloorY;
    }

    // Keep EVERY displaced piece (falling OR resting) physically rigid against the vehicle hull!
    const shoved = resolveRigidPieceVsVehicle(p, x, y, z, cosR, sinR, localFloorY, vs, dt);
    if (shoved) {
      record.restoreTimer = Math.min(record.restoreTimer || 0, Math.max(0, (record.restoreDelay || 12) - 4.0));
      p.active = true;
    }

    p.mesh.position.set(p.curPos.x + p.phys.wobbleX, p.curPos.y, p.curPos.z + p.phys.wobbleZ);
    p.mesh.rotation.set(p.curRot.x, p.curRot.y, p.curRot.z);
    if (p.phys.justHitGround && onGroundThud) {
      const hx = x + p.curPos.x * cosR + p.curPos.z * sinR;
      const hz = z - p.curPos.x * sinR + p.curPos.z * cosR;
      onGroundThud(hx, y + localFloorY + 0.25, hz, p.role);
    }
    if (p.phys.settled) p.active = false;
    else anyActive = true;
  }
  record.hasActiveAnim = anyActive;

  if (record.displaced) {
    record.restoreTimer = (record.restoreTimer || 0) + rDt;
    const delay = record.restoreDelay || getRestoreDelayForType(record.type);
    if (!anyActive && record.restoreTimer >= delay) {
      const blocked = Boolean(vs && Math.hypot(vs.x - x, vs.z - z) < (record.r || 2) + 2.6);
      if (!blocked) {
        record.returning = true;
        record.returnProgress = 0;
        record.hasActiveAnim = true;
        for (let i = 0; i < pieces.length; i++) {
          const p = pieces[i];
          if (!p.damaged) continue;
          p.retPos = { x: p.curPos.x, y: p.curPos.y, z: p.curPos.z };
          p.retRot = { x: p.curRot.x, y: p.curRot.y, z: p.curRot.z };
          p.retDelta = {
            x: wrapAngleDiff(p.restRot.x, p.curRot.x),
            y: wrapAngleDiff(p.restRot.y, p.curRot.y),
            z: wrapAngleDiff(p.restRot.z, p.curRot.z),
          };
        }
      }
    }
  }
}

function resolveRigidPieceVsVehicle(p, origX, origY, origZ, cosR, sinR, floorY, vs, dt) {
  const phys = p.phys;
  if (!vs || !phys) return false;
  // Unreleased pieces sit on the intact structure; let structure collision handle them until detached
  if (!phys.released) return false;

  _structTmpPos.x = origX + p.curPos.x * cosR + p.curPos.z * sinR;
  _structTmpPos.y = origY + p.curPos.y;
  _structTmpPos.z = origZ - p.curPos.x * sinR + p.curPos.z * cosR;

  _structTmpVel.vx = phys.vx * cosR + phys.vz * sinR;
  _structTmpVel.vy = phys.vy;
  _structTmpVel.vz = -phys.vx * sinR + phys.vz * cosR;

  const pieceMargin = Math.max(0.32, p.hitR || PIECE_RAD_BY_ROLE[p.role] || 0.45);
  if (!deflectPointOutOfVehicleOBB(_structTmpPos, _structTmpVel, vs, pieceMargin)) {
    return false;
  }

  // Wake settled piece cleanly and kick it outward above terrain
  phys.settled = false;
  phys.bounces = Math.min(phys.bounces, 1);
  const dx = _structTmpPos.x - origX;
  const dz = _structTmpPos.z - origZ;
  p.curPos.x = dx * cosR - dz * sinR;
  p.curPos.y = Math.max(floorY, _structTmpPos.y - origY);
  p.curPos.z = dx * sinR + dz * cosR;
  phys.vx = _structTmpVel.vx * cosR - _structTmpVel.vz * sinR;
  phys.vy = Math.max(1.1, _structTmpVel.vy);
  phys.vz = _structTmpVel.vx * sinR + _structTmpVel.vz * cosR;

  // Add believable spin & tactile vehicle resistance only for heavy rigid debris (crates & barrels fly free with zero car drag!)
  const carSpd = Math.hypot(vs.vx || 0, vs.vz || 0);
  const isLightProp = p.role === 'crate' || p.role === 'barrel';
  if (isLightProp) {
    const kickLift = Math.max(2.6, Math.min(7.5, carSpd * 0.42 + 2.4));
    phys.vy = Math.max(phys.vy, kickLift);
    phys.vx *= 1.35;
    phys.vz *= 1.35;
    const spinBoost = Math.min(12.0, 4.5 + carSpd * 0.55);
    phys.rvx += (p.curPos.z >= 0 ? 1 : -1) * spinBoost * 0.45;
    phys.rvy += ((Math.abs(p.curPos.x + p.curPos.z) % 1) - 0.5) * spinBoost * 0.6;
    phys.rvz += (p.curPos.x >= 0 ? -1 : 1) * spinBoost * 0.45;
  } else if (carSpd > 0.8) {
    const spinBoost = Math.min(8.0, 2.0 + carSpd * 0.35);
    phys.rvx += (p.curPos.z >= 0 ? 1 : -1) * spinBoost * 0.25;
    phys.rvz += (p.curPos.x >= 0 ? -1 : 1) * spinBoost * 0.25;
    const resist = PIECE_RESIST_BY_ROLE[p.role] || 0.05;
    if (resist > 0) {
      const damp = Math.max(0.75, 1.0 - resist * Math.min(1.0, (dt || 0.016) * 24));
      vs.vx *= damp;
      vs.vz *= damp;
      vs.v *= damp;
      vs.susV = (vs.susV || 0) - resist * Math.min(2.2, carSpd * 0.14);
    }
  }
  return true;
}

function applyUV2(geo, ensureUV2 = null) {
  if (ensureUV2) return ensureUV2(geo);
  if (geo && geo.attributes && geo.attributes.uv && !geo.attributes.uv2) {
    geo.setAttribute('uv2', geo.attributes.uv);
  }
  return geo;
}

function makeBox(parent, w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0, castSh = true, ensureUV2 = null) {
  const geo = applyUV2(new THREE.BoxGeometry(w, h, d), ensureUV2);
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = castSh;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function makeGableGeo(width, height, depth) {
  const hw = width * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, 0);
  shape.lineTo(hw, 0);
  shape.lineTo(0, height);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geo.translate(0, 0, -depth * 0.5);
  return applyUV2(geo);
}

/**
 * Creates a reusable piece descriptor storing its original rest transform & ground clearance.
 */
function trackPiece(list, mesh, role, restFloorOffset = 0.14, hitR = null) {
  list.push({
    mesh,
    role,
    hitR: hitR !== null ? hitR : (PIECE_RAD_BY_ROLE[role] || 0.45),
    restPos: { x: mesh.position.x, y: mesh.position.y, z: mesh.position.z },
    restRot: { x: mesh.rotation.x, y: mesh.rotation.y, z: mesh.rotation.z },
    curPos: { x: mesh.position.x, y: mesh.position.y, z: mesh.position.z },
    curRot: { x: mesh.rotation.x, y: mesh.rotation.y, z: mesh.rotation.z },
    floorY: restFloorOffset,
    phys: null,
    active: false,
    damaged: false,
  });
}

/**
 * Builds a multi-part destructible Kashmir timber-and-stone chalet cottage.
 * Returns `{ group, record, triggerImpact, step, reset }`.
 */
export function buildDestructibleHut(
  scene,
  x,
  z,
  y,
  rotY,
  { woodMat, rockMat, roofMat, winLitMat, darkTimberMat, winFrameMat, ensureUV2, castSh = true }
) {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  group.rotation.y = rotY;

  const cedarMat = woodMat(0x8c5e3b);
  const cedarDark = woodMat(0x6e472c);
  const stoneMat = rockMat(0x6c665f);
  const chimneyStone = rockMat(0x5e5853);
  const capStone = rockMat(0x4a4541);
  const hearthMat = HEARTH_MAT;
  const pieces = [];

  // --- DRY-STONE PLINTH FOUNDATION (stays low as rugged rubble base) ---
  makeBox(group, 6.8, 0.95, 0.55, stoneMat, 0, 0.42, 2.68, 0, 0, 0, castSh, ensureUV2);
  makeBox(group, 6.8, 0.95, 0.55, stoneMat, 0, 0.42, -2.68, 0, 0, 0, castSh, ensureUV2);
  makeBox(group, 0.55, 0.95, 4.9, stoneMat, -3.12, 0.42, 0, 0, 0, 0, castSh, ensureUV2);
  makeBox(group, 0.55, 0.95, 4.9, stoneMat, 3.12, 0.42, 0, 0, 0, 0, castSh, ensureUV2);
  // Hollow cabin interior floor + dim warm hearth ember glow visible once walls burst open!
  makeBox(group, 5.75, 0.22, 4.85, darkTimberMat, 0, 0.88, 0, 0, 0, 0, false, ensureUV2);
  makeBox(group, 1.2, 0.28, 1.0, hearthMat, -0.8, 1.08, -1.2, 0, 0, 0, false);

  // --- 4 SEPARATE CORNER TIMBER PILLARS ---
  for (const sx of [-2.96, 2.96]) {
    for (const sz of [-2.46, 2.46]) {
      const p = makeBox(group, 0.30, 3.15, 0.30, darkTimberMat, sx, 2.52, sz, 0, 0, 0, castSh, ensureUV2);
      trackPiece(pieces, p, 'pillar', 0.22);
    }
  }

  // --- LEFT & RIGHT WALLS: 3 SEPARATE HORIZONTAL TIMBER PLANKS PER SIDE ---
  for (const sx of [-2.96, 2.96]) {
    for (let t = 0; t < 3; t++) {
      const py = 1.46 + t * 0.98;
      // Split each tier into 2 planks (front half & back half) so crashes punch holes cleanly!
      for (const sz of [-1.22, 1.22]) {
        const plank = makeBox(
          group,
          0.22,
          0.98,
          2.44,
          t % 2 === 0 ? cedarMat : cedarDark,
          sx,
          py,
          sz,
          0,
          0,
          0,
          castSh,
          ensureUV2
        );
        trackPiece(pieces, plank, 'plank', 0.14);
      }
    }
  }

  // --- FRONT & BACK WALLS: SEPARATE PLANK SEGMENTS + WINDOWS + ENTRY DOOR ---
  for (const dir of [1, -1]) {
    const wz = dir * 2.46;
    // Lower sill plank row (left, center/back, right)
    for (const sx of [-1.76, 1.76]) {
      const lowP = makeBox(group, 2.48, 1.04, 0.22, cedarMat, sx, 1.46, wz, 0, 0, 0, castSh, ensureUV2);
      trackPiece(pieces, lowP, 'plank', 0.14);
    }
    // Upper lintel plank row
    for (const sx of [-1.76, 1.76]) {
      const topP = makeBox(group, 2.48, 0.86, 0.22, cedarDark, sx, 3.60, wz, 0, 0, 0, castSh, ensureUV2);
      trackPiece(pieces, topP, 'plank', 0.14);
    }
    // Center wall section: front has wooden door + top transom; back has split planks
    if (dir === 1) {
      const door = makeBox(group, 1.12, 1.98, 0.14, darkTimberMat, 0, 1.98, wz + 0.08, 0, 0, 0, castSh);
      trackPiece(pieces, door, 'door', 0.16);
      const lintel = makeBox(group, 1.66, 0.96, 0.22, cedarMat, 0, 3.48, wz, 0, 0, 0, castSh);
      trackPiece(pieces, lintel, 'plank', 0.14);
    } else {
      for (let t = 0; t < 3; t++) {
        const bp = makeBox(group, 1.64, 0.90, 0.22, t % 2 === 0 ? cedarDark : cedarMat, 0, 1.46 + t * 0.98, wz, 0, 0, 0, castSh);
        trackPiece(pieces, bp, 'plank', 0.14);
      }
    }
    // Twin casement windows built as separate destructible units + enclosed side/center plank jambs
    for (const sx of [-1.68, 1.68]) {
      const wg = new THREE.Group();
      wg.position.set(sx, 2.58, wz + dir * 0.07);
      const pane = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.94, 0.04), winLitMat);
      wg.add(pane);
      makeBox(wg, 1.14, 0.10, 0.12, winFrameMat, 0, 0.50, 0, 0, 0, 0, false);
      makeBox(wg, 1.14, 0.10, 0.12, winFrameMat, 0, -0.50, 0, 0, 0, 0, false);
      makeBox(wg, 0.10, 0.94, 0.12, winFrameMat, -0.51, 0, 0, 0, 0, 0, false);
      makeBox(wg, 0.10, 0.94, 0.12, winFrameMat, 0.51, 0, 0, 0, 0, 0, false);
      makeBox(wg, 0.09, 0.94, 0.04, winFrameMat, 0, 0, dir * 0.06, 0, 0, 0, false);
      makeBox(wg, 0.94, 0.09, 0.04, winFrameMat, 0, 0, dir * 0.08, 0, 0, 0, false);
      group.add(wg);
      trackPiece(pieces, wg, 'window', 0.25);
      // Outer plank jamb between window edge (±2.25) and corner pillar (±2.96)
      const sign = Math.sign(sx);
      trackPiece(pieces, makeBox(group, 0.66, 1.28, 0.22, cedarMat, sign * 2.58, 2.58, wz, 0, 0, 0, castSh), 'plank', 0.14);
      // Inner plank jamb between window edge (±1.11) and door/center (±0.56)
      trackPiece(pieces, makeBox(group, 0.58, 1.28, 0.22, cedarDark, sign * 0.85, 2.58, wz, 0, 0, 0, castSh), 'plank', 0.14);
    }
  }

  // --- HORIZONTAL UPPER BELT BEAMS (separate front/back/left/right) ---
  trackPiece(pieces, makeBox(group, 6.26, 0.22, 0.30, darkTimberMat, 0, 4.02, 2.48, 0, 0, 0, castSh), 'beam', 0.14);
  trackPiece(pieces, makeBox(group, 6.26, 0.22, 0.30, darkTimberMat, 0, 4.02, -2.48, 0, 0, 0, castSh), 'beam', 0.14);
  trackPiece(pieces, makeBox(group, 0.30, 0.22, 5.18, darkTimberMat, -2.98, 4.02, 0, 0, 0, 0, castSh), 'beam', 0.14);
  trackPiece(pieces, makeBox(group, 0.30, 0.22, 5.18, darkTimberMat, 2.98, 4.02, 0, 0, 0, 0, castSh), 'beam', 0.14);

  // --- FRONT WOODEN PORCH DECK, STONE ENTRY STEPS & SEPARATE PORCH POSTS ---
  makeBox(group, 6.1, 0.24, 1.55, cedarDark, 0, 0.96, 3.24, 0, 0, 0, castSh, ensureUV2);
  makeBox(group, 2.2, 0.42, 0.62, stoneMat, 0, 0.22, 4.22, 0, 0, 0, false, ensureUV2);
  makeBox(group, 1.9, 0.42, 0.56, stoneMat, 0, 0.64, 3.98, 0, 0, 0, false, ensureUV2);
  for (const sx of [-2.58, 2.58]) {
    trackPiece(pieces, makeBox(group, 0.24, 2.86, 0.24, darkTimberMat, sx, 2.50, 3.84, 0, 0, 0, castSh), 'porchPost', 0.18);
    // Diagonal timber knee-brace supporting porch beam
    makeBox(group, 0.12, 0.68, 0.12, darkTimberMat, sx * 0.92, 3.55, 3.84, 0, 0, sx < 0 ? -0.78 : 0.78, false);
  }
  trackPiece(pieces, makeBox(group, 5.95, 0.22, 0.30, darkTimberMat, 0, 3.92, 3.84, 0, 0, 0, castSh), 'beam', 0.14);

  // --- FRONT & BACK GABLE TRIANGLES (real extruded wood walls under the roof ridge!) ---
  const gableGeo = makeGableGeo(5.15, 2.02, 0.22);
  for (const sx of [-2.96, 2.96]) {
    const gable = new THREE.Mesh(gableGeo, cedarDark);
    gable.position.set(sx, 4.08, 0);
    gable.rotation.y = Math.PI / 2;
    gable.castShadow = castSh;
    gable.receiveShadow = true;
    group.add(gable);
    trackPiece(pieces, gable, 'gable', 0.25);
  }

  // --- SPLIT OVERHANGING SHINGLED ROOF PANELS (4 independent slabs) + RIDGE BEAM ---
  const rMat = roofMat(0x7c2f24);
  for (const side of [-1, 1]) {
    for (const halfX of [-1.84, 1.84]) {
      const slab = makeBox(
        group,
        3.68,
        0.22,
        4.48,
        rMat,
        halfX,
        4.92,
        side * 1.66,
        side * 0.56,
        0,
        0,
        castSh,
        ensureUV2
      );
      trackPiece(pieces, slab, 'roof', 0.18);
    }
  }
  trackPiece(pieces, makeBox(group, 7.65, 0.32, 0.38, darkTimberMat, 0, 6.08, 0, 0, 0, 0, castSh), 'beam', 0.18);
  // Subtle overhanging eaves fascia snow-trim caps along front & rear roof edges
  makeBox(group, 7.45, 0.16, 0.16, capStone, 0, 3.74, 3.68, 0, 0, 0, false);
  makeBox(group, 7.45, 0.16, 0.16, capStone, 0, 3.74, -3.68, 0, 0, 0, false);

  // --- STACKED MULTI-BLOCK STONE CHIMNEY (tumbles block-by-block!) ---
  for (let i = 0; i < 3; i++) {
    trackPiece(pieces, makeBox(group, 0.84, 0.72, 0.84, chimneyStone, 2.02, 4.65 + i * 0.74, -0.92, 0, 0, 0, castSh), 'chimney', 0.36);
  }
  trackPiece(pieces, makeBox(group, 1.12, 0.24, 1.12, capStone, 2.02, 6.62, -0.92, 0, 0, 0, castSh), 'chimney', 0.14);

  scene.add(group);

  // Reusable local vector math for converting world impact direction into cottage local space
  const cosR = Math.cos(rotY);
  const sinR = Math.sin(rotY);

  const record = {
    x,
    z,
    r: 3.6,
    type: 'hut',
    hp: 1,
    broken: false,
    py: y,
    origRotY: rotY,
    pieces,
    hasActiveAnim: false,
    displaced: false,
    restoreTimer: 0,
    restoreDelay: getRestoreDelayForType('hut'),
    returning: false,
    returnProgress: 0,
  };

  function triggerImpact(dirX, dirZ, impactSpeed, fullCollapse) {
    // Rotate world direction into cottage local space
    const lx = dirX * cosR - dirZ * sinR;
    const lz = dirX * sinR + dirZ * cosR;
    // Struck wall side approximate local coordinate
    const hitLocalX = -lx * 2.8;
    const hitLocalZ = -lz * 2.4;

    record.hasActiveAnim = true;
    record.displaced = true;
    record.restoreTimer = 0;
    record.returning = false;
    record.returnProgress = 0;
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      if (p.damaged && !fullCollapse) continue;
      const dist = Math.hypot(p.curPos.x - hitLocalX, p.curPos.z - hitLocalZ);
      // Partial bump only detaches nearby wall planks/windows/porch posts; full collapse drops everything!
      if (!fullCollapse && dist > 3.1 && p.role !== 'chimney') continue;
      if (!fullCollapse && p.role === 'roof') continue;
      if (p.damaged && p.phys && p.phys.released) continue;

      const seed = Math.abs(Math.sin((i + 1) * 12.9898 + x * 0.37 + z * 0.19)) % 1;
      p.phys = createHousePieceState({
        role: p.role,
        impactSpeed,
        dirX: lx,
        dirZ: lz,
        localDist: dist,
        rand: seed,
        fullCollapse,
      });
      p.active = true;
      p.damaged = true;
    }
  }

  function step(dt, onGroundThud, vs = null, restoreDt = dt, groundAt = null) {
    stepStructLifecycle(record, pieces, x, y, z, cosR, sinR, dt, restoreDt, onGroundThud, vs, reset, groundAt);
  }

  function reset() {
    record.hp = 1;
    record.broken = false;
    record.hitCooldown = 0;
    record.hasActiveAnim = false;
    record.displaced = false;
    record.restoreTimer = 0;
    record.returning = false;
    record.returnProgress = 0;
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      p.active = false;
      p.damaged = false;
      p.phys = null;
      p.retPos = null;
      p.curPos.x = p.restPos.x;
      p.curPos.y = p.restPos.y;
      p.curPos.z = p.restPos.z;
      p.curRot.x = p.restRot.x;
      p.curRot.y = p.restRot.y;
      p.curRot.z = p.restRot.z;
      p.mesh.position.set(p.restPos.x, p.restPos.y, p.restPos.z);
      p.mesh.rotation.set(p.restRot.x, p.restRot.y, p.restRot.z);
    }
  }

  const cullSphere = new THREE.Sphere(new THREE.Vector3(x, y + 3.2, z), 9.5);
  return { group, record, triggerImpact, step, reset, cullSphere, maxCullDist: 440 };
}

/**
 * Shared helper for compact multi-part destructible roadside props (terrace segment, fence, crates, barrels, cairns).
 */
function finalizePropStruct(scene, group, x, y, z, r, type, pieces) {
  scene.add(group);
  const rotY = group.rotation.y || 0;
  const cosR = Math.cos(rotY);
  const sinR = Math.sin(rotY);
  const record = {
    x, z, r, type, hp: 1, broken: false, hitCooldown: 0, py: y, pieces,
    hasActiveAnim: false, displaced: false, restoreTimer: 0, restoreDelay: getRestoreDelayForType(type), returning: false, returnProgress: 0,
  };

  function triggerImpact(dirX, dirZ, impactSpeed, fullCollapse) {
    const lx = dirX * cosR - dirZ * sinR;
    const lz = dirX * sinR + dirZ * cosR;
    const isLightStack = type === 'crate' || type === 'barrel';
    const launchAll = isLightStack || fullCollapse;
    record.hasActiveAnim = true;
    record.displaced = true;
    record.restoreTimer = 0;
    record.returning = false;
    record.returnProgress = 0;
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      if (p.damaged && p.phys && p.phys.released) continue;
      if (!launchAll && i > Math.ceil(pieces.length * 0.55)) continue;
      const seed = Math.abs(Math.sin((i + 1) * 17.13 + x * 0.41 + z * 0.27)) % 1;
      p.phys = createHousePieceState({
        role: p.role,
        impactSpeed: isLightStack ? Math.max(5.5, impactSpeed) : impactSpeed,
        dirX: lx,
        dirZ: lz,
        localDist: isLightStack ? i * 0.25 : i * 0.65,
        rand: seed,
        fullCollapse: launchAll,
      });
      p.active = true;
      p.damaged = true;
    }
  }

  function step(dt, onGroundThud, vs = null, restoreDt = dt, groundAt = null) {
    stepStructLifecycle(record, pieces, x, y, z, cosR, sinR, dt, restoreDt, onGroundThud, vs, reset, groundAt);
  }

  function reset() {
    record.hp = 1;
    record.broken = false;
    record.hitCooldown = 0;
    record.hasActiveAnim = false;
    record.displaced = false;
    record.restoreTimer = 0;
    record.returning = false;
    record.returnProgress = 0;
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      p.active = false;
      p.damaged = false;
      p.phys = null;
      p.retPos = null;
      p.curPos.x = p.restPos.x;
      p.curPos.y = p.restPos.y;
      p.curPos.z = p.restPos.z;
      p.curRot.x = p.restRot.x;
      p.curRot.y = p.restRot.y;
      p.curRot.z = p.restRot.z;
      p.mesh.position.set(p.restPos.x, p.restPos.y, p.restPos.z);
      p.mesh.rotation.set(p.restRot.x, p.restRot.y, p.restRot.z);
    }
  }

  const cullSphere = new THREE.Sphere(new THREE.Vector3(x, y + 1.2, z), Math.max(4.5, r * 2.2));
  return { group, record, triggerImpact, step, reset, cullSphere, maxCullDist: 250 };
}

/**
 * Multi-part destructible terraced crop field segment (breaks into furrowed dirt beds & stone retaining blocks!).
 */
export function buildDestructibleTerraceSegment(scene, x, z, y, height, soilMat, stoneMat, castSh = false) {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  const pieces = [];
  // Split soil bed into 2 side-by-side furrowed slabs + 4 stacked dry-stone retaining blocks along front face
  for (const sx of [-1.24, 1.24]) {
    trackPiece(pieces, makeBox(group, 2.42, height, 5.8, soilMat, sx, height * 0.5, 0, 0, 0, 0, castSh), 'tier', 0.25);
  }
  for (const sx of [-1.85, -0.62, 0.62, 1.85]) {
    trackPiece(pieces, makeBox(group, 1.18, Math.min(0.68, height * 0.6), 0.55, stoneMat, sx, 0.34, 2.95, 0, 0, 0, castSh), 'chimney', 0.22);
    if (height > 1.25) {
      trackPiece(pieces, makeBox(group, 1.12, 0.58, 0.52, stoneMat, sx, 0.96, 2.90, 0, 0, 0, castSh), 'chimney', 0.22);
    }
  }
  return finalizePropStruct(scene, group, x, y, z, 2.8, 'terrace', pieces);
}

/**
 * Multi-part destructible wooden split-rail fence (posts + upper/lower rails snap independently).
 */
export function buildDestructibleFence(scene, x, z, y, rotY, woodM, castSh = false) {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  group.rotation.y = rotY;
  const pieces = [];
  for (const sx of [-2.0, 0, 2.0]) {
    trackPiece(pieces, makeBox(group, 0.22, 1.38, 0.22, woodM, sx, 0.69, 0, 0, 0, 0, castSh), 'porchPost', 0.12);
  }
  for (const sy of [0.52, 1.04]) {
    for (const sx of [-1.0, 1.0]) {
      trackPiece(pieces, makeBox(group, 2.05, 0.14, 0.10, woodM, sx, sy, 0.08, 0, 0, 0, castSh), 'plank', 0.08);
    }
  }
  return finalizePropStruct(scene, group, x, y, z, 2.2, 'fence', pieces);
}

/**
 * Multi-part stacked wooden supply crates (4 light crates fly & scatter cleanly on touch!).
 */
export function buildDestructibleCrateStack(scene, x, z, y, woodLight, woodDark, castSh = false) {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  const pieces = [];
  trackPiece(pieces, makeBox(group, 0.95, 0.92, 0.95, woodLight, -0.54, 0.46, 0.12, 0, 0.15, 0, castSh), 'crate', 0.45);
  trackPiece(pieces, makeBox(group, 0.92, 0.92, 0.92, woodDark, 0.52, 0.46, -0.08, 0, -0.2, 0, castSh), 'crate', 0.45);
  trackPiece(pieces, makeBox(group, 0.88, 0.88, 0.88, woodLight, 0.05, 1.36, 0.02, 0, 0.35, 0, castSh), 'crate', 0.42);
  trackPiece(pieces, makeBox(group, 0.66, 0.62, 0.66, woodDark, -0.78, 0.31, -0.68, 0, 0.5, 0, castSh), 'crate', 0.30);
  return finalizePropStruct(scene, group, x, y, z, 1.55, 'crate', pieces);
}

/**
 * Multi-part roadside fuel barrels / wooden drums (fly, roll & scatter freely on light contact).
 */
export function buildDestructibleBarrelStack(scene, x, z, y, redMat, metalMat, castSh = false) {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  const geo = applyUV2(new THREE.CylinderGeometry(0.38, 0.38, 1.02, 14));
  const hoopGeo = new THREE.TorusGeometry(0.385, 0.022, 6, 14);
  const pieces = [];
  const positions = [[-0.44, 0.51, 0.18], [0.44, 0.51, 0.14], [0.02, 0.51, -0.52], [-0.04, 1.52, 0.04]];
  positions.forEach(([px, py, pz], i) => {
    const drumGroup = new THREE.Group();
    const m = new THREE.Mesh(geo, i % 2 === 0 ? redMat : metalMat);
    m.castShadow = castSh;
    m.receiveShadow = true;
    drumGroup.add(m);
    for (const hy of [-0.18, 0.18]) {
      const hoop = new THREE.Mesh(hoopGeo, metalMat);
      hoop.rotation.x = Math.PI / 2;
      hoop.position.y = hy;
      drumGroup.add(hoop);
    }
    drumGroup.position.set(px, py, pz);
    group.add(drumGroup);
    trackPiece(pieces, drumGroup, 'barrel', 0.46, 0.44);
  });
  return finalizePropStruct(scene, group, x, y, z, 1.35, 'barrel', pieces);
}

/**
 * Multi-part stacked mountain stone cairn (topples stone by stone).
 */
export function buildDestructibleCairn(scene, x, z, y, stoneMat, castSh = false) {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  const pieces = [];
  const sizes = [[0.92, 0.42, 0.88, 0.21], [0.74, 0.38, 0.72, 0.61], [0.58, 0.34, 0.56, 0.96], [0.38, 0.28, 0.36, 1.26]];
  sizes.forEach(([w, h, d, py], i) => {
    trackPiece(pieces, makeBox(group, w, h, d, stoneMat, (i % 2 ? 0.04 : -0.04), py, 0, 0, i * 0.6, 0, castSh), 'chimney', h * 0.5);
  });
  return finalizePropStruct(scene, group, x, y, z, 1.05, 'cairn', pieces);
}

/**
 * Builds a multi-tier destructible mountain temple so hitting it cracks and topples pagoda tiers.
 */
export function buildDestructibleTemple(scene, x, z, y, { rockMat, brassRoofMat, castSh = true }) {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  const stoneM = rockMat(0xf1e8d6);
  const pieces = [];

  for (let i = 0; i < 3; i++) {
    const w = 7 - i * 2;
    const base = makeBox(group, w, 2, w, stoneM, 0, 1 + i * 2.6, 0, 0, 0, 0, castSh);
    trackPiece(pieces, base, 'tier', 1.0);
    // Molded stone cornice band beneath each pagoda roof tier
    makeBox(group, w + 0.38, 0.26, w + 0.38, stoneM, 0, 1.92 + i * 2.6, 0, 0, 0, 0, false);
    const roof = new THREE.Mesh(applyUV2(new THREE.ConeGeometry(6 - i * 1.6, 1.28, 4)), brassRoofMat);
    roof.position.set(0, 2.55 + i * 2.6, 0);
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = castSh;
    roof.receiveShadow = true;
    group.add(roof);
    trackPiece(pieces, roof, 'roof', 0.45);
  }
  // Ornate brass temple Kalash finial spire crowning the pagoda peak
  const spire = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.75, 8), brassRoofMat);
  spire.position.set(0, 9.25, 0);
  spire.castShadow = castSh;
  group.add(spire);
  trackPiece(pieces, spire, 'chimney', 0.35);
  scene.add(group);

  const record = {
    x, z, r: 4.0, type: 'temple', hp: 1, broken: false, py: y, pieces,
    hasActiveAnim: false, displaced: false, restoreTimer: 0, restoreDelay: getRestoreDelayForType('temple'), returning: false, returnProgress: 0,
  };

  function triggerImpact(dirX, dirZ, impactSpeed, fullCollapse) {
    record.hasActiveAnim = true;
    record.displaced = true;
    record.restoreTimer = 0;
    record.returning = false;
    record.returnProgress = 0;
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      if (!fullCollapse && i < 2) continue;
      if (p.damaged && p.phys && p.phys.released) continue;
      const seed = Math.abs(Math.sin((i + 3) * 19.31)) % 1;
      p.phys = createHousePieceState({
        role: p.role,
        impactSpeed,
        dirX,
        dirZ,
        localDist: Math.max(0, 5 - i),
        rand: seed,
        fullCollapse,
      });
      p.active = true;
      p.damaged = true;
    }
  }

  function step(dt, onGroundThud, vs = null, restoreDt = dt, groundAt = null) {
    stepStructLifecycle(record, pieces, x, y, z, 1, 0, dt, restoreDt, onGroundThud, vs, reset, groundAt);
  }

  function reset() {
    record.hp = 1;
    record.broken = false;
    record.hitCooldown = 0;
    record.hasActiveAnim = false;
    record.displaced = false;
    record.restoreTimer = 0;
    record.returning = false;
    record.returnProgress = 0;
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      p.active = false;
      p.damaged = false;
      p.phys = null;
      p.retPos = null;
      p.curPos.x = p.restPos.x;
      p.curPos.y = p.restPos.y;
      p.curPos.z = p.restPos.z;
      p.curRot.x = p.restRot.x;
      p.curRot.y = p.restRot.y;
      p.curRot.z = p.restRot.z;
      p.mesh.position.set(p.restPos.x, p.restPos.y, p.restPos.z);
      p.mesh.rotation.set(p.restRot.x, p.restRot.y, p.restRot.z);
    }
  }

  const cullSphere = new THREE.Sphere(new THREE.Vector3(x, y + 4.8, z), 11.5);
  return { group, record, triggerImpact, step, reset, cullSphere, maxCullDist: 480 };
}
