/**
 * Dense Forest Terrain, Opaque Scalloped Pines, Arching Ferns, Meadow Grass, Rocks & Logs (Three.js r128).
 *
 * Designed for crisp zero-flicker visuals and maximum render distance on mobile & desktop GPUs:
 *  - 100% opaque FrontSide sculpted scalloped conifer crowns (zero alphaTest / discard / overdraw)
 *  - Single-draw-call merged far-LOD pines (zero texture binds) extending seamlessly to 460-680m
 *  - Compact vertex-colored arching fern rosettes & meadow grass tufts (linear-calibrated palette)
 *  - Spatial InstancedMesh chunking with hysteresis + forward-biased distance culling
 */
import * as THREE from 'three';
import { buildTexturedPineCrownGeo, applyPineTextures } from './natureDetail.js';
import { mountEqualCountFixedStones } from './stonePlacer.js';

// Warm natural forest color grade (~10% desaturated browns, neutral-cool shadows, slightly warmed highlights)
export const FOREST_GRADE = {
  shadow: 0x2d1f1d,    // #2E1F17 cooled & -10% sat
  dark: 0x483427,      // #4A3424 wet soil, trunks (-10% sat)
  base: 0x684b32,      // #6B4A2F dirt, wood (-10% sat)
  light: 0x99754d,     // #9A7449 dry ground (-10% sat, slightly warm)
  highlight: 0xc6a475, // #C4A272 sunlit edges, dust (-10% sat, slightly warm)
};
export const FOG_HAZE_COLOR = 0xa9afa0;
export const FOG_HAZE_DENSITY = 0.0044;
export const DENSE_HEMI_SKY = 0xcad6dc;
export const DENSE_HEMI_GROUND = FOREST_GRADE.shadow;
export const DENSE_SUN_COLOR = 0xd9bb8c;
export const DENSE_SUN_POS = [48, 68, 26];

export const CINEMATIC_SUN_POS = [-115, 48, -62];
export const CINEMATIC_SUN_COLOR = 0xffe9c8;
export const CINEMATIC_HEMI_SKY = 0xb8cddb;
export const CINEMATIC_HEMI_GROUND = 0x263120;
export const VALLEY_FOG_COLOR = 0x9ab3c7;
export const VALLEY_FOG_DENSITY = 0.0018;
export const FOREST_SKY_FOG_COLOR = 0x89a2ad;
export const FOREST_SKY_FOG_DENSITY = 0.0024;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Force upward vertex normals (0, 1, 0) so layered pine boughs and ferns receive soft sky illumination. */
export function forceUpNormals(geo) {
  const n = geo.attributes.normal;
  if (n) {
    for (let i = 0; i < n.count; i++) {
      n.setXYZ(i, 0, 1, 0);
    }
    n.needsUpdate = true;
  }
  return geo;
}

/** Merge textured BufferGeometries into a single static non-indexed BufferGeometry. */
export function mergeTexturedGeos(list) {
  let totalVerts = 0;
  let hasAnyColor = false;
  const nonIdx = list.map((g) => {
    const a = g.index ? g.toNonIndexed() : g.clone();
    if (a.attributes.color) hasAnyColor = true;
    totalVerts += a.attributes.position.count;
    return a;
  });
  const pos = new Float32Array(totalVerts * 3);
  const nrm = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const col = hasAnyColor ? new Float32Array(totalVerts * 3).fill(1) : null;
  let off3 = 0;
  let off2 = 0;
  for (let i = 0; i < nonIdx.length; i++) {
    const a = nonIdx[i];
    const pArr = a.attributes.position.array;
    const nArr = a.attributes.normal ? a.attributes.normal.array : null;
    const uArr = a.attributes.uv ? a.attributes.uv.array : null;
    const cArr = a.attributes.color ? a.attributes.color.array : null;
    pos.set(pArr, off3);
    if (nArr) nrm.set(nArr, off3);
    if (uArr) uvs.set(uArr, off2);
    if (col && cArr) col.set(cArr, off3);
    off3 += pArr.length;
    off2 += (pArr.length / 3) * 2;
    a.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  out.setAttribute('uv2', new THREE.BufferAttribute(uvs.slice(), 2));
  if (col) out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

/** Convert sRGB channel [0..1] to linear space for Three.js r128 sRGBEncoding output. */
function srgbChanToLin(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/** Convert 24-bit hex sRGB color into [r, g, b] linear floats. */
export function hexToLinearRGB(hex) {
  const r = srgbChanToLin(((hex >> 16) & 255) / 255);
  const g = srgbChanToLin(((hex >> 8) & 255) / 255);
  const b = srgbChanToLin((hex & 255) / 255);
  return [r, g, b];
}

// Natural Himalayan sage-pine palette (linear calibrated — soft shadows, NO pitch-black undersides, NO neon lime!)
const PINE_COL_UNDER = hexToLinearRGB(0x284729);  // cool deep forest-emerald underside bounce
const PINE_COL_INNER = hexToLinearRGB(0x2f502c);  // tucked-in inner valley
const PINE_COL_MID   = hexToLinearRGB(0x3b5f33);  // rich natural conifer body
const PINE_COL_TIP   = hexToLinearRGB(0x4b723b);  // soft sunlit outer bough tip
const PINE_COL_APEX  = hexToLinearRGB(0x557c42);  // warm sunlit crown leader

const TRUNK_COL_BASE = hexToLinearRGB(0x3a2b20);  // soft damp mossy root flare AO
const TRUNK_COL_MID  = hexToLinearRGB(0x624733);  // warm weathered alpine pine bark
const TRUNK_COL_TOP  = hexToLinearRGB(0x463324);  // shadowed upper bark inside crown

/**
 * Append a single closed, drooping, scalloped star-bough tier (outer drooping lobes +
 * tucked-in inner valleys + closed dark underside cone) into non-indexed arrays.
 * 100% FrontSide manifold so mobile tile GPUs keep full hardware Early-Z / HSR.
 */
function appendScallopedPineTier(posArr, nrmArr, colArr, viRef, {
  lobes,
  yRim,
  yTop,
  yUnder,
  rOuter,
  rInner,
  droop,
  yawOff,
  colUnder,
  colInner,
  colMid,
  colTip,
  sunBoostBase = 1.0,
}) {
  const segs = lobes * 2;
  let vi = viRef.i;

  const pushTri = (ax, ay, az, ac, bx, by, bz, bc, cx, cy, cz, cc, nx, ny, nz) => {
    const o = vi * 3;
    posArr[o]     = ax; posArr[o + 1] = ay; posArr[o + 2] = az;
    posArr[o + 3] = bx; posArr[o + 4] = by; posArr[o + 5] = bz;
    posArr[o + 6] = cx; posArr[o + 7] = cy; posArr[o + 8] = cz;

    nrmArr[o]     = nx; nrmArr[o + 1] = ny; nrmArr[o + 2] = nz;
    nrmArr[o + 3] = nx; nrmArr[o + 4] = ny; nrmArr[o + 5] = nz;
    nrmArr[o + 6] = nx; nrmArr[o + 7] = ny; nrmArr[o + 8] = nz;

    colArr[o]     = ac[0]; colArr[o + 1] = ac[1]; colArr[o + 2] = ac[2];
    colArr[o + 3] = bc[0]; colArr[o + 4] = bc[1]; colArr[o + 5] = bc[2];
    colArr[o + 6] = cc[0]; colArr[o + 7] = cc[1]; colArr[o + 8] = cc[2];
    vi += 3;
  };

  for (let k = 0; k < segs; k++) {
    const a0 = yawOff + (k / segs) * Math.PI * 2;
    const a1 = yawOff + ((k + 1) / segs) * Math.PI * 2;
    const isOuter0 = (k & 1) === 0;
    const isOuter1 = !isOuter0;

    // Slight deterministic organic wobble per lobe so trees never look stamped cones
    const wob0 = 1.0 + Math.sin(k * 2.3 + yawOff * 3.1) * 0.08;
    const wob1 = 1.0 + Math.sin((k + 1) * 2.3 + yawOff * 3.1) * 0.08;
    const r0 = (isOuter0 ? rOuter : rInner) * wob0;
    const r1 = (isOuter1 ? rOuter : rInner) * wob1;
    const y0 = yRim + (isOuter0 ? -droop : droop * 0.55);
    const y1 = yRim + (isOuter1 ? -droop : droop * 0.55);

    const x0 = Math.cos(a0) * r0;
    const z0 = Math.sin(a0) * r0;
    const x1 = Math.cos(a1) * r1;
    const z1 = Math.sin(a1) * r1;

    // Outward CCW normal for upper skirt face (p0 -> tip -> p1)
    const ux = -x0, uy = yTop - y0, uz = -z0;
    const vx = x1 - x0, vy = y1 - y0, vz = z1 - z0;
    let nx = vy * uz - vz * uy;
    let ny = vz * ux - vx * uz;
    let nz = vx * uy - vy * ux;
    // Soften normal strongly upward so layered boughs read soft, rounded & painterly (no harsh faceted stripes!)
    const nLen = Math.hypot(nx, ny, nz) || 1;
    nx = (nx / nLen) * 0.42;
    ny = (ny / nLen) * 0.36 + 0.80;
    nz = (nz / nLen) * 0.42;
    const snLen = Math.hypot(nx, ny, nz) || 1;
    nx /= snLen; ny /= snLen; nz /= snLen;

    const midX = (x0 + x1) * 0.5;
    const midZ = (z0 + z1) * 0.5;
    const sideLift = clamp(sunBoostBase + (midX * -0.018 + midZ * -0.012), 0.90, 1.09);

    const c0Base = isOuter0 ? colTip : colInner;
    const c1Base = isOuter1 ? colTip : colInner;
    const c0 = [c0Base[0] * sideLift, c0Base[1] * sideLift, c0Base[2] * sideLift];
    const c1 = [c1Base[0] * sideLift, c1Base[1] * sideLift, c1Base[2] * sideLift];
    const cTop = [colMid[0] * sideLift, colMid[1] * sideLift, colMid[2] * sideLift];

    // Upper bough skirt face
    pushTri(x0, y0, z0, c0, 0, yTop, 0, cTop, x1, y1, z1, c1, nx, ny, nz);

    // Closed underside face: gently wrap normals outward/horizontal so undersides show rich emerald
    // shadow bounce instead of collapsing to pure pitch-black (#000000) under overhead lighting!
    const u0 = colUnder;
    const uMid = [colUnder[0] * 0.88, colUnder[1] * 0.88, colUnder[2] * 0.88];
    const midA = (a0 + a1) * 0.5;
    const unx = Math.cos(midA) * 0.88;
    const uny = -0.18;
    const unz = Math.sin(midA) * 0.88;
    pushTri(x1, y1, z1, u0, 0, yUnder, 0, uMid, x0, y0, z0, u0, unx, uny, unz);
  }
  viRef.i = vi;
}

/**
 * Append a flared tapered 6-sided closed bark trunk into non-indexed arrays (zero texture fetch needed for far LOD).
 */
function appendTaperedTrunk(posArr, nrmArr, colArr, viRef, {
  segs = 6,
  y0 = 0,
  yMid = 2.1,
  yTop = 24.4,
  rBase = 0.62,
  rMid = 0.42,
  rTop = 0.11,
}) {
  let vi = viRef.i;
  const rings = [
    { y: y0, r: rBase, c: TRUNK_COL_BASE },
    { y: yMid, r: rMid, c: TRUNK_COL_MID },
    { y: yTop, r: rTop, c: TRUNK_COL_TOP },
  ];
  const pushTri = (ax, ay, az, ac, bx, by, bz, bc, cx, cy, cz, cc, nx, ny, nz) => {
    const o = vi * 3;
    posArr[o]     = ax; posArr[o + 1] = ay; posArr[o + 2] = az;
    posArr[o + 3] = bx; posArr[o + 4] = by; posArr[o + 5] = bz;
    posArr[o + 6] = cx; posArr[o + 7] = cy; posArr[o + 8] = cz;
    nrmArr[o]     = nx; nrmArr[o + 1] = ny; nrmArr[o + 2] = nz;
    nrmArr[o + 3] = nx; nrmArr[o + 4] = ny; nrmArr[o + 5] = nz;
    nrmArr[o + 6] = nx; nrmArr[o + 7] = ny; nrmArr[o + 8] = nz;
    colArr[o]     = ac[0]; colArr[o + 1] = ac[1]; colArr[o + 2] = ac[2];
    colArr[o + 3] = bc[0]; colArr[o + 4] = bc[1]; colArr[o + 5] = bc[2];
    colArr[o + 6] = cc[0]; colArr[o + 7] = cc[1]; colArr[o + 8] = cc[2];
    vi += 3;
  };
  for (let ri = 0; ri < rings.length - 1; ri++) {
    const rA = rings[ri];
    const rB = rings[ri + 1];
    for (let k = 0; k < segs; k++) {
      const a0 = (k / segs) * Math.PI * 2;
      const a1 = ((k + 1) / segs) * Math.PI * 2;
      const ca0 = Math.cos(a0), sa0 = Math.sin(a0);
      const ca1 = Math.cos(a1), sa1 = Math.sin(a1);
      const ax = ca0 * rA.r, az = sa0 * rA.r;
      const bx = ca1 * rA.r, bz = sa1 * rA.r;
      const cx = ca1 * rB.r, cz = sa1 * rB.r;
      const dx = ca0 * rB.r, dz = sa0 * rB.r;
      const nx = Math.cos((a0 + a1) * 0.5);
      const nz = Math.sin((a0 + a1) * 0.5);
      // Outward CCW: a -> d -> b, b -> d -> c
      pushTri(ax, rA.y, az, rA.c, dx, rB.y, dz, rB.c, bx, rA.y, bz, rA.c, nx, 0.08, nz);
      pushTri(bx, rA.y, bz, rA.c, dx, rB.y, dz, rB.c, cx, rB.y, cz, rB.c, nx, 0.08, nz);
    }
  }
  viRef.i = vi;
}

/**
 * Build the tall sculpted Himalayan pine trunk & closed opaque scalloped star-crown.
 * Zero alphaTest, zero DoubleSide, zero shimmering flat planes!
 */
export function buildDensePineGeometries() {
  // Flared tapered 6-sided trunk (grounded y=0..25.6m) with baked root AO vertex colors + UVs
  const segs = 6;
  const rings = [
    { y: 0.0,  r: 0.62, v: 0.0, c: TRUNK_COL_BASE },
    { y: 2.0,  r: 0.43, v: 0.14, c: TRUNK_COL_MID },
    { y: 12.5, r: 0.30, v: 0.55, c: TRUNK_COL_MID },
    { y: 25.6, r: 0.09, v: 1.0, c: TRUNK_COL_TOP },
  ];
  const trunkTris = (rings.length - 1) * segs * 2;
  const tPos = new Float32Array(trunkTris * 9);
  const tNrm = new Float32Array(trunkTris * 9);
  const tUv  = new Float32Array(trunkTris * 6);
  const tCol = new Float32Array(trunkTris * 9);
  let tvi = 0;
  const pushTrunkTri = (p0, p1, p2, n0, n1, n2, uv0, uv1, uv2, c0, c1, c2) => {
    const o = tvi * 3;
    const u = tvi * 2;
    tPos[o] = p0[0]; tPos[o + 1] = p0[1]; tPos[o + 2] = p0[2];
    tPos[o + 3] = p1[0]; tPos[o + 4] = p1[1]; tPos[o + 5] = p1[2];
    tPos[o + 6] = p2[0]; tPos[o + 7] = p2[1]; tPos[o + 8] = p2[2];
    tNrm[o] = n0[0]; tNrm[o + 1] = n0[1]; tNrm[o + 2] = n0[2];
    tNrm[o + 3] = n1[0]; tNrm[o + 4] = n1[1]; tNrm[o + 5] = n1[2];
    tNrm[o + 6] = n2[0]; tNrm[o + 7] = n2[1]; tNrm[o + 8] = n2[2];
    tUv[u] = uv0[0]; tUv[u + 1] = uv0[1];
    tUv[u + 2] = uv1[0]; tUv[u + 3] = uv1[1];
    tUv[u + 4] = uv2[0]; tUv[u + 5] = uv2[1];
    tCol[o] = c0[0]; tCol[o + 1] = c0[1]; tCol[o + 2] = c0[2];
    tCol[o + 3] = c1[0]; tCol[o + 4] = c1[1]; tCol[o + 5] = c1[2];
    tCol[o + 6] = c2[0]; tCol[o + 7] = c2[1]; tCol[o + 8] = c2[2];
    tvi += 3;
  };
  for (let ri = 0; ri < rings.length - 1; ri++) {
    const rA = rings[ri];
    const rB = rings[ri + 1];
    for (let k = 0; k < segs; k++) {
      const u0 = k / segs;
      const u1 = (k + 1) / segs;
      const a0 = u0 * Math.PI * 2;
      const a1 = u1 * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);
      const n0 = [c0, 0.08, s0];
      const n1 = [c1, 0.08, s1];
      const pA0 = [c0 * rA.r, rA.y, s0 * rA.r];
      const pA1 = [c1 * rA.r, rA.y, s1 * rA.r];
      const pB0 = [c0 * rB.r, rB.y, s0 * rB.r];
      const pB1 = [c1 * rB.r, rB.y, s1 * rB.r];
      pushTrunkTri(pA0, pB0, pA1, n0, n0, n1, [u0, rA.v], [u0, rB.v], [u1, rA.v], rA.c, rB.c, rA.c);
      pushTrunkTri(pA1, pB0, pB1, n1, n0, n1, [u1, rA.v], [u0, rB.v], [u1, rB.v], rA.c, rB.c, rB.c);
    }
  }
  const trunkGeo = new THREE.BufferGeometry();
  trunkGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3));
  trunkGeo.setAttribute('normal', new THREE.BufferAttribute(tNrm, 3));
  trunkGeo.setAttribute('uv', new THREE.BufferAttribute(tUv, 2));
  trunkGeo.setAttribute('uv2', new THREE.BufferAttribute(tUv.slice(), 2));
  trunkGeo.setAttribute('color', new THREE.BufferAttribute(tCol, 3));
  trunkGeo.computeBoundingBox();
  trunkGeo.computeBoundingSphere();

  const crownGeo = buildDensePineMobileCrownGeometry();
  return { trunkGeo, crownGeo };
}

/**
 * Recreated lush opaque 5-tier scalloped Himalayan conifer crown (FrontSide closed shells).
 * 6 drooping bough lobes per skirt × 5 overlapping tiers = 120 opaque tris (zero alphaTest
 * discard, zero flat card planes, zero flickering edges).
 */
export function buildDensePineMobileCrownGeometry() {
  const tiers = [
    { lobes: 7, yRim: 6.7,  yTop: 13.4, yUnder: 8.2,  rOuter: 4.55, rInner: 3.12, droop: 1.08, yawOff: 0.0,  boost: 0.91 },
    { lobes: 7, yRim: 10.6, yTop: 17.2, yUnder: 12.1, rOuter: 3.92, rInner: 2.68, droop: 0.92, yawOff: 0.45, boost: 0.96 },
    { lobes: 6, yRim: 14.5, yTop: 20.8, yUnder: 15.8, rOuter: 3.22, rInner: 2.20, droop: 0.76, yawOff: 1.05, boost: 1.01 },
    { lobes: 6, yRim: 18.2, yTop: 24.0, yUnder: 19.3, rOuter: 2.42, rInner: 1.65, droop: 0.56, yawOff: 1.68, boost: 1.05 },
    { lobes: 5, yRim: 21.6, yTop: 27.1, yUnder: 22.3, rOuter: 1.52, rInner: 1.02, droop: 0.36, yawOff: 2.34, boost: 1.09 },
  ];
  let totalTris = 0;
  for (let i = 0; i < tiers.length; i++) totalTris += tiers[i].lobes * 4; // upper + underside
  const posArr = new Float32Array(totalTris * 9);
  const nrmArr = new Float32Array(totalTris * 9);
  const colArr = new Float32Array(totalTris * 9);
  const viRef = { i: 0 };

  for (let i = 0; i < tiers.length; i++) {
    const tr = tiers[i];
    const isApex = i === tiers.length - 1;
    appendScallopedPineTier(posArr, nrmArr, colArr, viRef, {
      lobes: tr.lobes,
      yRim: tr.yRim,
      yTop: tr.yTop,
      yUnder: tr.yUnder,
      rOuter: tr.rOuter,
      rInner: tr.rInner,
      droop: tr.droop,
      yawOff: tr.yawOff,
      colUnder: PINE_COL_UNDER,
      colInner: PINE_COL_INNER,
      colMid: isApex ? PINE_COL_APEX : PINE_COL_MID,
      colTip: isApex ? PINE_COL_APEX : PINE_COL_TIP,
      sunBoostBase: tr.boost,
    });
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrmArr, 3));
  out.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

/**
 * Matching-silhouette opaque Far-LOD pine crown (3 scalloped star tiers, 48 tris vs 112 near).
 * Uses the EXACT SAME linear-calibrated palette and silhouette heights as the near pine
 * so LOD swaps at 85-155m are practically invisible with zero pale-triangle pop-in!
 */
export function buildOpaquePineFarLodGeometry() {
  const tiers = [
    { lobes: 4, yRim: 7.2,  yTop: 15.6, yUnder: 8.5,  rOuter: 4.48, rInner: 3.08, droop: 0.95, yawOff: 0.12, boost: 0.92 },
    { lobes: 4, yRim: 13.8, yTop: 21.6, yUnder: 14.8, rOuter: 3.30, rInner: 2.28, droop: 0.72, yawOff: 0.88, boost: 1.01 },
    { lobes: 4, yRim: 20.2, yTop: 27.0, yUnder: 20.9, rOuter: 1.92, rInner: 1.30, droop: 0.42, yawOff: 1.56, boost: 1.08 },
  ];
  let totalTris = 0;
  for (let i = 0; i < tiers.length; i++) totalTris += tiers[i].lobes * 4;
  const posArr = new Float32Array(totalTris * 9);
  const nrmArr = new Float32Array(totalTris * 9);
  const colArr = new Float32Array(totalTris * 9);
  const viRef = { i: 0 };

  for (let i = 0; i < tiers.length; i++) {
    const tr = tiers[i];
    const isApex = i === tiers.length - 1;
    appendScallopedPineTier(posArr, nrmArr, colArr, viRef, {
      lobes: tr.lobes,
      yRim: tr.yRim,
      yTop: tr.yTop,
      yUnder: tr.yUnder,
      rOuter: tr.rOuter,
      rInner: tr.rInner,
      droop: tr.droop,
      yawOff: tr.yawOff,
      colUnder: PINE_COL_UNDER,
      colInner: PINE_COL_INNER,
      colMid: isApex ? PINE_COL_APEX : PINE_COL_MID,
      colTip: isApex ? PINE_COL_APEX : PINE_COL_TIP,
      sunBoostBase: tr.boost,
    });
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrmArr, 3));
  out.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

/**
 * Single-draw-call merged Far-LOD Pine (trunk + 3 scalloped tiers, 60 opaque tris total, zero texture fetches).
 * Cuts distant forest draw calls by 50% across 460-680m max render distance on mobile & desktop!
 */
export function buildMergedPineFarLodGeometry() {
  const tiers = [
    { lobes: 4, yRim: 7.2,  yTop: 15.6, yUnder: 8.5,  rOuter: 4.48, rInner: 3.08, droop: 0.95, yawOff: 0.12, boost: 0.92 },
    { lobes: 4, yRim: 13.8, yTop: 21.6, yUnder: 14.8, rOuter: 3.30, rInner: 2.28, droop: 0.72, yawOff: 0.88, boost: 1.01 },
    { lobes: 4, yRim: 20.2, yTop: 27.0, yUnder: 20.9, rOuter: 1.92, rInner: 1.30, droop: 0.42, yawOff: 1.56, boost: 1.08 },
  ];
  const trunkTris = 2 * 5 * 2; // 2 rings × 5 sides × 2 tris = 20 tris
  let crownTris = 0;
  for (let i = 0; i < tiers.length; i++) crownTris += tiers[i].lobes * 4;
  const totalTris = trunkTris + crownTris;

  const posArr = new Float32Array(totalTris * 9);
  const nrmArr = new Float32Array(totalTris * 9);
  const colArr = new Float32Array(totalTris * 9);
  const viRef = { i: 0 };

  appendTaperedTrunk(posArr, nrmArr, colArr, viRef, {
    segs: 5,
    y0: 0,
    yMid: 2.1,
    yTop: 23.0,
    rBase: 0.62,
    rMid: 0.42,
    rTop: 0.14,
  });

  for (let i = 0; i < tiers.length; i++) {
    const tr = tiers[i];
    const isApex = i === tiers.length - 1;
    appendScallopedPineTier(posArr, nrmArr, colArr, viRef, {
      lobes: tr.lobes,
      yRim: tr.yRim,
      yTop: tr.yTop,
      yUnder: tr.yUnder,
      rOuter: tr.rOuter,
      rInner: tr.rInner,
      droop: tr.droop,
      yawOff: tr.yawOff,
      colUnder: PINE_COL_UNDER,
      colInner: PINE_COL_INNER,
      colMid: isApex ? PINE_COL_APEX : PINE_COL_MID,
      colTip: isApex ? PINE_COL_APEX : PINE_COL_TIP,
      sunBoostBase: tr.boost,
    });
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrmArr, 3));
  out.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

/**
 * Remap a BufferGeometry's UVs (and optional UV2) into a sub-rectangle of a packed texture atlas.
 */
export function remapGeoUVsToAtlasRegion(geo, uMin, uMax, vMin, vMax) {
  const remap = (attr) => {
    if (!attr) return;
    const uSpan = uMax - uMin;
    const vSpan = vMax - vMin;
    for (let i = 0; i < attr.count; i++) {
      const u = clamp(attr.getX(i), 0, 1);
      const v = clamp(attr.getY(i), 0, 1);
      attr.setXY(i, uMin + u * uSpan, vMin + v * vSpan);
    }
    attr.needsUpdate = true;
  };
  remap(geo.attributes.uv);
  remap(geo.attributes.uv2);
  return geo;
}

/**
 * Pack pine canopy + fern frond textures side-by-side into ONE shared GPU texture atlas.
 * Kept for backwards compatibility with any external callers.
 */
export function buildMobileFoliageAtlas(canopyTex, fernTex) {
  if (typeof document === 'undefined' || !canopyTex?.image || !fernTex?.image) return null;
  const tile = 256;
  const pad = 4;
  const inner = tile - pad * 2;
  const canvas = document.createElement('canvas');
  canvas.width = tile * 2;
  canvas.height = tile;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.drawImage(canopyTex.image, pad, pad, inner, inner);
  ctx.drawImage(fernTex.image, tile + pad, pad, inner, inner);

  const tex = new THREE.CanvasTexture(canvas);
  tex.encoding = THREE.sRGBEncoding;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.min(2, Math.max(canopyTex.anisotropy || 1, fernTex.anisotropy || 1));
  tex.needsUpdate = true;

  const uPad = pad / (tile * 2);
  const vPad = pad / tile;
  return {
    texture: tex,
    canopyRegion: [uPad, 0.5 - uPad, vPad, 1 - vPad],
    fernRegion: [0.5 + uPad, 1.0 - uPad, vPad, 1 - vPad],
  };
}

export function buildDensePineLodCrownGeometry() {
  return buildOpaquePineFarLodGeometry();
}

// Natural woodland fern, shrub & grass palettes (sRGB → linear, cohesive muted Himalayan greens!)
const FERN_COL_BASE = hexToLinearRGB(0x233b1e);
const FERN_COL_MID  = hexToLinearRGB(0x345528);
const FERN_COL_TIP  = hexToLinearRGB(0x476c32);

const GRASS_COL_BASE = hexToLinearRGB(0x2c3f20); // earthy olive-moss base melts into damp soil
const GRASS_COL_MID  = hexToLinearRGB(0x3c5929);
const GRASS_COL_TIP  = hexToLinearRGB(0x507135);

const SHRUB_COL_BASE = hexToLinearRGB(0x23381f);
const SHRUB_COL_MID  = hexToLinearRGB(0x335329);
const SHRUB_COL_TOP  = hexToLinearRGB(0x486c34);

/**
 * Compact opaque 3-mound woodland shrub/bush cluster (FrontSide closed low-poly domes,
 * zero alphaTest discard, upward-softened normals so undersides never crush black).
 * Wraps tree trunk bases & road verges to eliminate bare-ground stick forests!
 */
export function buildWoodlandShrubGeometry() {
  const mounds = [
    { ox: 0.0,   oz: 0.0,   rx: 0.92, ry: 0.78, rz: 0.88, segs: 6 },
    { ox: 0.58,  oz: 0.26,  rx: 0.64, ry: 0.54, rz: 0.60, segs: 5 },
    { ox: -0.52, oz: -0.22, rx: 0.68, ry: 0.58, rz: 0.62, segs: 5 },
  ];
  let totalTris = 0;
  for (let i = 0; i < mounds.length; i++) totalTris += mounds[i].segs * 3; // lower skirt + upper cap
  const posArr = new Float32Array(totalTris * 9);
  const nrmArr = new Float32Array(totalTris * 9);
  const colArr = new Float32Array(totalTris * 9);
  let vi = 0;

  const pushTri = (ax, ay, az, ac, bx, by, bz, bc, cx, cy, cz, cc, nx, ny, nz) => {
    const o = vi * 3;
    posArr[o] = ax; posArr[o + 1] = ay; posArr[o + 2] = az;
    posArr[o + 3] = bx; posArr[o + 4] = by; posArr[o + 5] = bz;
    posArr[o + 6] = cx; posArr[o + 7] = cy; posArr[o + 8] = cz;
    nrmArr[o] = nx; nrmArr[o + 1] = ny; nrmArr[o + 2] = nz;
    nrmArr[o + 3] = nx; nrmArr[o + 4] = ny; nrmArr[o + 5] = nz;
    nrmArr[o + 6] = nx; nrmArr[o + 7] = ny; nrmArr[o + 8] = nz;
    colArr[o] = ac[0]; colArr[o + 1] = ac[1]; colArr[o + 2] = ac[2];
    colArr[o + 3] = bc[0]; colArr[o + 4] = bc[1]; colArr[o + 5] = bc[2];
    colArr[o + 6] = cc[0]; colArr[o + 7] = cc[1]; colArr[o + 8] = cc[2];
    vi += 3;
  };

  for (let mi = 0; mi < mounds.length; mi++) {
    const m = mounds[mi];
    const segs = m.segs;
    const midY = m.ry * 0.56;
    const topY = m.ry;
    const rMid = 0.72;
    for (let k = 0; k < segs; k++) {
      const a0 = (k / segs) * Math.PI * 2 + mi * 0.7;
      const a1 = ((k + 1) / segs) * Math.PI * 2 + mi * 0.7;
      const wob0 = 1 + Math.sin(k * 2.1 + mi * 1.9) * 0.09;
      const wob1 = 1 + Math.sin((k + 1) * 2.1 + mi * 1.9) * 0.09;
      const b0x = m.ox + Math.cos(a0) * m.rx * wob0;
      const b0z = m.oz + Math.sin(a0) * m.rz * wob0;
      const b1x = m.ox + Math.cos(a1) * m.rx * wob1;
      const b1z = m.oz + Math.sin(a1) * m.rz * wob1;
      const m0x = m.ox + Math.cos(a0) * m.rx * rMid * wob0;
      const m0z = m.oz + Math.sin(a0) * m.rz * rMid * wob0;
      const m1x = m.ox + Math.cos(a1) * m.rx * rMid * wob1;
      const m1z = m.oz + Math.sin(a1) * m.rz * rMid * wob1;
      const am = (a0 + a1) * 0.5;
      const nx = Math.cos(am) * 0.55;
      const nz = Math.sin(am) * 0.55;
      // Lower skirt (CCW outward)
      pushTri(b0x, 0, b0z, SHRUB_COL_BASE, m0x, midY, m0z, SHRUB_COL_MID, b1x, 0, b1z, SHRUB_COL_BASE, nx, 0.72, nz);
      pushTri(b1x, 0, b1z, SHRUB_COL_BASE, m0x, midY, m0z, SHRUB_COL_MID, m1x, midY, m1z, SHRUB_COL_MID, nx, 0.72, nz);
      // Rounded dome top
      pushTri(m0x, midY, m0z, SHRUB_COL_MID, m.ox, topY, m.oz, SHRUB_COL_TOP, m1x, midY, m1z, SHRUB_COL_MID, nx * 0.45, 0.94, nz * 0.45);
    }
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrmArr, 3));
  out.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

/**
 * Recreated opaque 5-frond arching woodland fern rosette (25 tris total, zero alphaTest,
 * zero stippled flat cutout planes, grounded flush at y = 0).
 */
export function buildCrossedFernGeometry() {
  const fronds = 5;
  const gPos = [];
  const gNrm = [];
  const gCol = [];
  const gIdx = [];
  let gv = 0;

  for (let b = 0; b < fronds; b++) {
    const a = (b / fronds) * Math.PI * 2 + (b % 2) * 0.16;
    const dx = Math.cos(a), dz = Math.sin(a);
    const sx = -dz, sz = dx;
    const len = 0.72 + (b % 2) * 0.16;
    const archH = 0.44 + (b % 3) * 0.08;
    const midR = len * 0.50;
    const midH = archH * 0.92;
    const tipH = archH * 0.56;
    const w0 = 0.055;
    const w1 = 0.195;
    const w2 = 0.135;

    // 7 vertices per arching frond: base L/R, mid L/center-ridge/R, outer L/R, pointed tip
    // Simplified sleek V-folded arching frond (6 verts, 4 tris) -> 5 fronds = 20 tris total!
    gPos.push(
      sx * w0, 0.0, sz * w0,
      -sx * w0, 0.0, -sz * w0,
      dx * midR + sx * w1, midH, dz * midR + sz * w1,
      dx * midR - sx * w1, midH, dz * midR - sz * w1,
      dx * (len * 0.78) + sx * w2, tipH + 0.09, dz * (len * 0.78) + sz * w2,
      dx * (len * 0.78) - sx * w2, tipH + 0.09, dz * (len * 0.78) - sz * w2,
      dx * len, tipH - 0.08, dz * len
    );
    for (let v = 0; v < 7; v++) gNrm.push(dx * 0.12, 0.99, dz * 0.12);
    gCol.push(
      ...FERN_COL_BASE, ...FERN_COL_BASE,
      ...FERN_COL_MID, ...FERN_COL_MID,
      ...FERN_COL_TIP, ...FERN_COL_TIP,
      ...FERN_COL_TIP
    );
    gIdx.push(
      gv, gv + 1, gv + 2,
      gv + 1, gv + 3, gv + 2,
      gv + 2, gv + 3, gv + 4,
      gv + 3, gv + 5, gv + 4,
      gv + 4, gv + 5, gv + 6
    );
    gv += 7;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(gPos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(gNrm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(gCol, 3));
  geo.setIndex(gIdx);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Recreated compact opaque 6-blade curved meadow grass tuft (18 tris total, zero alphaTest,
 * earthy olive-moss base fading seamlessly into terrain with natural sunlit meadow tips).
 */
export function buildGrassTuftGeometry() {
  const gPos = [];
  const gNrm = [];
  const gCol = [];
  const gIdx = [];
  const blades = 6;
  let gv = 0;

  for (let b = 0; b < blades; b++) {
    const isOuter = (b & 1) === 1;
    const a = (b / blades) * Math.PI * 2 + (isOuter ? 0.18 : 0.0);
    const dx = Math.cos(a), dz = Math.sin(a);
    const sx = -dz, sz = dx;
    const ox = dx * (isOuter ? 0.12 : 0.05);
    const oz = dz * (isOuter ? 0.12 : 0.05);
    const h = isOuter ? 0.28 + (b % 3) * 0.06 : 0.40 + (b % 2) * 0.09;
    const spread = isOuter ? 0.34 : 0.22;
    const wBase = 0.092;
    const wMid = 0.056;

    gPos.push(
      ox + sx * wBase, 0, oz + sz * wBase,
      ox - sx * wBase, 0, oz - sz * wBase,
      ox + dx * spread * 0.44 + sx * wMid, h * 0.58, oz + dz * spread * 0.44 + sz * wMid,
      ox + dx * spread * 0.44 - sx * wMid, h * 0.58, oz + dz * spread * 0.44 - sz * wMid,
      ox + dx * spread, h, oz + dz * spread
    );
    for (let v = 0; v < 5; v++) gNrm.push(dx * 0.14, 0.99, dz * 0.14);
    gCol.push(
      ...GRASS_COL_BASE, ...GRASS_COL_BASE,
      ...GRASS_COL_MID, ...GRASS_COL_MID,
      ...GRASS_COL_TIP
    );
    gIdx.push(gv, gv + 1, gv + 3, gv, gv + 3, gv + 2, gv + 2, gv + 3, gv + 4);
    gv += 5;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(gPos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(gNrm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(gCol, 3));
  geo.setIndex(gIdx);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}


/** Build fallen bark-wrapped forest log geometry matching dense-forest-terrain.html. */
export function buildFallenLogGeometry() {
  const log = new THREE.CylinderGeometry(0.3, 0.36, 5, 9);
  log.rotateZ(Math.PI / 2);
  log.computeBoundingBox();
  log.computeBoundingSphere();
  return log;
}

/**
 * Compute terrain vertex color multiplier blending off-trail forest soil (1,1,1)
 * smoothly toward a warm packed dirt trail (matching dense-forest-terrain.html).
 */
export function computeTerrainTrailColor(rdDist, roadHalfW = 5.0) {
  const shoulderStart = Math.max(1.6, roadHalfW * 0.56);
  const shoulderSpan = Math.max(2.2, roadHalfW * 0.78);
  const d = clamp((rdDist - shoulderStart) / shoulderSpan, 0, 1);
  // Blend dry light dirt (#9A7449 -10% sat) smoothly into damp shaded forest soil (#4A3424 / #2E1F17)
  return {
    r: 0.92 - 0.36 * d,
    g: 0.75 - 0.25 * d,
    b: 0.55 - 0.15 * d,
  };
}

/**
 * Generate deterministic jittered-grid scatter slots for tall dense pines, low/tall ferns,
 * rough rocks, and fallen logs across an entire rally map.
 */
export function generateDenseForestScatterSpecs({
  bounds,
  waterLevel = -1.3,
  minAboveWater = 0.12,
  maxAlt = 64,
  roadHalfW = 5.0,
  hAt,
  roadDistAt,
  skipPoint = null,
  densityScale = 1.0,
  pineStep = 7.6,
  fernSmallStep = 3.2,
  fernTallStep = 9.2,
  rockStep = 14.0,
  logStep = 28.0,
  maxPines = 2600,
  maxFernsSmall = 4800,
  maxFernsTall = 1150,
  maxGrassTufts = 9500,
  maxShrubs = 2600,
  maxRocks = 420,
  maxLogs = 160,
  roadsideDensity = 0.86,
  seed = 7001,
}) {
  const rng = makeRng(seed);
  const [minX, maxX, minZ, maxZ] = bounds;
  const invScale = 1 / Math.sqrt(clamp(densityScale, 0.25, 1.5));

  const sampleGrid = (step, minRoadClear, maxCount, maxSlopeAlt, cb) => {
    const effStep = step * invScale;
    const raw = [];
    for (let x = minX; x < maxX; x += effStep) {
      for (let z = minZ; z < maxZ; z += effStep) {
        const px = x + rng() * effStep;
        const pz = z + rng() * effStep;
        if (skipPoint && skipPoint(px, pz)) continue;
        const rd = roadDistAt(px, pz);
        if (rd <= roadHalfW + minRoadClear) continue;
        const h = hAt(px, pz);
        if (h < waterLevel + minAboveWater || h > maxSlopeAlt) continue;
        raw.push({ x: px, z: pz, h });
      }
    }
    // Fisher-Yates shuffle so capping maxCount keeps uniform world distribution
    for (let i = raw.length - 1; i > 0; i--) {
      const j = (rng() * (i + 1)) | 0;
      const tmp = raw[i];
      raw[i] = raw[j];
      raw[j] = tmp;
    }
    const lim = Math.min(raw.length, Math.round(maxCount * clamp(densityScale, 0.35, 1.2)));
    const out = [];
    for (let i = 0; i < lim; i++) {
      out.push(cb(raw[i]));
    }
    return out;
  };

  const makePineItem = (x, z, h, tallBias = 0) => {
    const s = 0.68 + rng() * 0.58 + tallBias * 0.12;
    const sy = s * (0.94 + rng() * 0.36 + tallBias * 0.14);
    return {
      x,
      z,
      h,
      s,
      sy,
      rx: (rng() - 0.5) * 0.04,
      ry: rng() * Math.PI * 2,
      rz: (rng() - 0.5) * 0.04,
      hue: 0.25 + rng() * 0.06,
      sat: 0.28 + rng() * 0.14,
      lit: 0.72 + rng() * 0.24,
    };
  };

  const pines = sampleGrid(pineStep, 1.35, maxPines, maxAlt, ({ x, z, h }) =>
    makePineItem(x, z, h, 0)
  );

  // Add a lush ~80% tall pine corridor belt along both sides of the road (road stays 100% clear)
  if (roadsideDensity > 0) {
    const corridorStep = Math.max(3.9, pineStep * 0.76) * invScale;
    const corridorInner = roadHalfW + 1.45;
    const corridorOuter = roadHalfW + 19.5;
    const fillChance = clamp(roadsideDensity, 0, 0.95);
    const maxExtra = Math.round(maxPines * 0.32 * clamp(densityScale, 0.35, 1.2));
    let added = 0;
    for (let x = minX; x < maxX && added < maxExtra; x += corridorStep) {
      for (let z = minZ; z < maxZ && added < maxExtra; z += corridorStep) {
        const px = x + rng() * corridorStep;
        const pz = z + rng() * corridorStep;
        if (skipPoint && skipPoint(px, pz)) continue;
        const rd = roadDistAt(px, pz);
        if (rd < corridorInner || rd > corridorOuter) continue;
        if (rng() > fillChance) continue;
        const h = hAt(px, pz);
        if (h < waterLevel + minAboveWater || h > maxAlt) continue;
        pines.push(makePineItem(px, pz, h, 0.35));
        added++;
      }
    }
  }

  const shuffleArr = (arr) => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = (rng() * (i + 1)) | 0;
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
  };

  // Prioritize ferns along road shoulders & pine bases first so vegetation reads lush from the cockpit
  const sampleRoadsideFirst = (step, minRoadClear, shoulderOuter, maxCount, maxSlopeAlt, cb) => {
    const effStep = step * invScale;
    const nearCands = [];
    const farCands = [];
    for (let x = minX; x < maxX; x += effStep) {
      for (let z = minZ; z < maxZ; z += effStep) {
        const px = x + rng() * effStep;
        const pz = z + rng() * effStep;
        if (skipPoint && skipPoint(px, pz)) continue;
        const rd = roadDistAt(px, pz);
        if (rd <= roadHalfW + minRoadClear) continue;
        const h = hAt(px, pz);
        if (h < waterLevel + minAboveWater || h > maxSlopeAlt) continue;
        if (rd <= roadHalfW + shoulderOuter) {
          nearCands.push({ x: px, z: pz, h });
        } else {
          farCands.push({ x: px, z: pz, h });
        }
      }
    }
    shuffleArr(nearCands);
    shuffleArr(farCands);
    const lim = Math.round(maxCount * clamp(densityScale, 0.35, 1.2));
    const nearQuota = Math.min(nearCands.length, Math.round(lim * 0.72));
    const out = [];
    for (let i = 0; i < nearQuota; i++) out.push(cb(nearCands[i]));
    for (let i = 0; i < farCands.length && out.length < lim; i++) out.push(cb(farCands[i]));
    for (let i = nearQuota; i < nearCands.length && out.length < lim; i++) out.push(cb(nearCands[i]));
    return out;
  };

  const fernsSmall = sampleRoadsideFirst(
    Math.max(1.75, fernSmallStep * 0.82),
    0.02,
    11.5,
    maxFernsSmall,
    Math.min(maxAlt, 34),
    ({ x, z, h }) => {
      const s = 0.78 + rng() * 0.98;
      const sy = s * (0.86 + rng() * 0.34);
      return {
        x,
        z,
        h,
        s,
        sy,
        rx: (rng() - 0.5) * 0.18,
        ry: rng() * Math.PI * 2,
        rz: (rng() - 0.5) * 0.18,
        hue: 0.24 + rng() * 0.06,
        sat: 0.34 + rng() * 0.14,
        lit: 0.70 + rng() * 0.24,
      };
    }
  );

  // Tall 3/4-car-height ferns (~1.65m - 2.35m tall) framing clearings and pine bases
  const fernsTall = sampleRoadsideFirst(
    Math.max(3.4, fernTallStep * 0.84),
    0.65,
    16.0,
    maxFernsTall,
    Math.min(maxAlt, 32),
    ({ x, z, h }) => {
      const s = 1.65 + rng() * 0.90;
      const sy = s * (0.90 + rng() * 0.28);
      return {
        x,
        z,
        h,
        s,
        sy,
        rx: (rng() - 0.5) * 0.10,
        ry: rng() * Math.PI * 2,
        rz: (rng() - 0.5) * 0.10,
        hue: 0.25 + rng() * 0.06,
        sat: 0.32 + rng() * 0.12,
        lit: 0.68 + rng() * 0.24,
      };
    }
  );

  // Lush roadside & clearing grass tufts: prioritize BOTH road shoulders first so every track edge
  // feels richly vegetated with ZERO extra GPU triangles or draw calls!
  const roadGrassCandidates = [];
  const deepGrassCandidates = [];
  const grassLim = Math.round(maxGrassTufts * clamp(densityScale, 0.35, 1.2));
  const grassStep = Math.max(1.38, fernSmallStep * 0.66) * invScale;
  const grassInner = Math.max(0.2, roadHalfW - 0.35);
  const grassShoulder = roadHalfW + 9.5;
  for (let x = minX; x < maxX; x += grassStep) {
    for (let z = minZ; z < maxZ; z += grassStep) {
      const gx = x + rng() * grassStep;
      const gz = z + rng() * grassStep;
      if (skipPoint && skipPoint(gx, gz)) continue;
      const rd = roadDistAt(gx, gz);
      if (rd < grassInner) continue;
      if (rd > grassShoulder && rng() > 0.22) continue;
      const h = hAt(gx, gz);
      if (h < waterLevel + minAboveWater || h > Math.min(maxAlt, 28)) continue;
      if (rd <= grassShoulder) {
        roadGrassCandidates.push({ gx, gz, h, rd });
      } else {
        deepGrassCandidates.push({ gx, gz, h, rd });
      }
    }
  }
  shuffleArr(roadGrassCandidates);
  shuffleArr(deepGrassCandidates);

  const grassTufts = [];
  const pushGrassItem = (item) => {
    const { gx, gz, h, rd } = item;
    const edgeT = clamp((rd - grassInner) / 2.6, 0, 1);
    const s = (1.18 + rng() * 0.92) * (0.80 + 0.32 * edgeT);
    grassTufts.push({
      x: gx,
      z: gz,
      h,
      s,
      sy: s * (0.82 + rng() * 0.48),
      rx: (rng() - 0.5) * 0.14,
      ry: rng() * Math.PI * 2,
      rz: (rng() - 0.5) * 0.14,
      hue: 0.23 + rng() * 0.08,
      sat: 0.36 + rng() * 0.18,
      lit: 0.66 + rng() * 0.26,
    });
  };
  const roadQuota = Math.min(roadGrassCandidates.length, Math.round(grassLim * 0.78));
  for (let i = 0; i < roadQuota; i++) pushGrassItem(roadGrassCandidates[i]);
  for (let i = 0; i < deepGrassCandidates.length && grassTufts.length < grassLim; i++) {
    pushGrassItem(deepGrassCandidates[i]);
  }
  for (let i = roadQuota; i < roadGrassCandidates.length && grassTufts.length < grassLim; i++) {
    pushGrassItem(roadGrassCandidates[i]);
  }

  const rocks = sampleGrid(rockStep, 0.95, maxRocks, maxAlt, ({ x, z, h }) => {
    const s = 0.42 + rng() * 1.25;
    const sy = s * (0.82 + rng() * 0.35);
    return {
      x,
      z,
      h,
      s,
      sy,
      rx: (rng() - 0.5) * 0.45,
      ry: rng() * Math.PI * 2,
      rz: (rng() - 0.5) * 0.45,
      hue: 0.20 + rng() * 0.06,
      sat: 0.08,
      lit: 0.72 + rng() * 0.26,
    };
  });

  const logs = sampleGrid(logStep, 2.6, maxLogs, Math.min(maxAlt, 28), ({ x, z, h }) => {
    const s = 0.65 + rng() * 0.60;
    const sy = s * (0.85 + rng() * 0.25);
    return {
      x,
      z,
      h,
      s,
      sy,
      rx: (rng() - 0.5) * 0.10,
      ry: rng() * Math.PI * 2,
      rz: (rng() - 0.5) * 0.10,
      hue: 0.08 + rng() * 0.04,
      sat: 0.10,
      lit: 0.72 + rng() * 0.26,
    };
  });

  // Lush rounded woodland shrubs wrapping road verges & pine trunk bases (kills naked-stick look!)
  const shrubs = [];
  const shrubLim = Math.round(maxShrubs * clamp(densityScale, 0.35, 1.2));
  const shrubCands = [];
  for (let i = 0; i < pines.length; i++) {
    const p = pines[i];
    if (rng() > 0.72) continue;
    const ang = rng() * Math.PI * 2;
    const dist = 1.05 + rng() * 2.15;
    const sx = p.x + Math.cos(ang) * dist;
    const sz = p.z + Math.sin(ang) * dist;
    if (skipPoint && skipPoint(sx, sz)) continue;
    const rd = roadDistAt(sx, sz);
    if (rd <= roadHalfW + 0.85) continue;
    const h = hAt(sx, sz);
    if (h < waterLevel + minAboveWater || h > Math.min(maxAlt, 28)) continue;
    shrubCands.push({ x: sx, z: sz, h, prio: rd <= roadHalfW + 16 ? 0 : 1 });
  }
  const shrubStep = Math.max(4.6, fernTallStep * 0.92) * invScale;
  for (let x = minX; x < maxX; x += shrubStep) {
    for (let z = minZ; z < maxZ; z += shrubStep) {
      const sx = x + rng() * shrubStep;
      const sz = z + rng() * shrubStep;
      if (skipPoint && skipPoint(sx, sz)) continue;
      const rd = roadDistAt(sx, sz);
      if (rd <= roadHalfW + 0.75 || (rd > roadHalfW + 17 && rng() > 0.34)) continue;
      const h = hAt(sx, sz);
      if (h < waterLevel + minAboveWater || h > Math.min(maxAlt, 26)) continue;
      shrubCands.push({ x: sx, z: sz, h, prio: rd <= roadHalfW + 14 ? 0 : 1 });
    }
  }
  shuffleArr(shrubCands);
  shrubCands.sort((a, b) => a.prio - b.prio);
  const shCount = Math.min(shrubCands.length, shrubLim);
  for (let i = 0; i < shCount; i++) {
    const { x, z, h } = shrubCands[i];
    const s = 0.76 + rng() * 0.72;
    shrubs.push({
      x,
      z,
      h,
      s,
      sy: s * (0.76 + rng() * 0.42),
      rx: (rng() - 0.5) * 0.12,
      ry: rng() * Math.PI * 2,
      rz: (rng() - 0.5) * 0.12,
      hue: 0.24 + rng() * 0.06,
      sat: 0.32,
      lit: 0.66 + rng() * 0.24,
    });
  }

  return { pines, fernsSmall, fernsTall, grassTufts, shrubs, rocks, logs };
}

/**
 * Tiny 64x32 misty sage-forest equirectangular reflection texture for vehicle PBR metallic/glass
 * reflections so removing the old blue/sunset skyboxes never leaves car metal dark.
 */
export function createMistyEnvTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 32;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 32);
  g.addColorStop(0.0, '#c8d4dc');
  g.addColorStop(0.42, '#aab0a1');
  g.addColorStop(0.56, '#5a4e3f');
  g.addColorStop(1.0, '#2d1f1d');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 32);
  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.encoding = THREE.sRGBEncoding;
  t.needsUpdate = true;
  return t;
}

/** True ping-pong RGB edge bleed into transparent pixels so cutout mipmaps never fringe black or sparkle. */
function bleedRgbaEdges(data, w, h, passes = 6) {
  let sumR = 0, sumG = 0, sumB = 0, cnt = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] > 64) {
      sumR += data[i];
      sumG += data[i + 1];
      sumB += data[i + 2];
      cnt++;
    }
  }
  const avgR = cnt ? Math.round(sumR / cnt) : 56;
  const avgG = cnt ? Math.round(sumG / cnt) : 82;
  const avgB = cnt ? Math.round(sumB / cnt) : 44;

  const bufA = new Uint8ClampedArray(data);
  const bufB = new Uint8ClampedArray(data);
  for (let pass = 0; pass < passes; pass++) {
    const src = pass % 2 === 0 ? bufA : bufB;
    const dst = pass % 2 === 0 ? bufB : bufA;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        if (src[i + 3] > 28) {
          dst[i] = src[i];
          dst[i + 1] = src[i + 1];
          dst[i + 2] = src[i + 2];
          dst[i + 3] = src[i + 3];
          continue;
        }
        let r = 0, g = 0, b = 0, c = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = y + dy;
          if (ny < 0 || ny >= h) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            if (nx < 0 || nx >= w) continue;
            const ni = (ny * w + nx) * 4;
            if (src[ni + 3] > 32) {
              r += src[ni];
              g += src[ni + 1];
              b += src[ni + 2];
              c++;
            }
          }
        }
        if (c > 0) {
          dst[i] = Math.round(r / c);
          dst[i + 1] = Math.round(g / c);
          dst[i + 2] = Math.round(b / c);
        } else {
          dst[i] = avgR;
          dst[i + 1] = avgG;
          dst[i + 2] = avgB;
        }
        dst[i + 3] = src[i + 3];
      }
    }
  }
  data.set(passes % 2 === 0 ? bufA : bufB);
}

/** High-clarity procedural forest textures with solid-core foliage & RGB alpha-bleed (zero shimmering/speckling). */
export function buildDenseForestFallbackTextures(maxAniso = 4, { compact = false } = {}) {
  let seed = 13;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const makeTex = (w, h, draw, rep, bleed = false) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    draw(ctx, w, h);
    if (bleed) {
      const imgData = ctx.getImageData(0, 0, w, h);
      bleedRgbaEdges(imgData.data, w, h, compact ? 4 : 6);
      ctx.putImageData(imgData, 0, 0);
    }
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    t.anisotropy = Math.min(maxAniso, 8);
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    if (rep) {
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
    } else {
      t.wrapS = THREE.ClampToEdgeWrapping;
      t.wrapT = THREE.ClampToEdgeWrapping;
    }
    t.needsUpdate = true;
    return t;
  };

  // Crisp fibrous alpine pine bark (256x512 desktop, 128x256 compact)
  const barkTex = makeTex(
    compact ? 128 : 256,
    compact ? 256 : 512,
    (g, w, h) => {
      g.fillStyle = '#433022';
      g.fillRect(0, 0, w, h);
      // Soft vertical bark ridges & deep shadow furrows
      for (let i = 0; i < 64; i++) {
        const x = rnd() * w;
        const bw = (compact ? 2.5 : 5) + rnd() * (compact ? 7 : 14);
        const grad = g.createLinearGradient(x, 0, x + bw, 0);
        grad.addColorStop(0.0, 'rgba(30,20,14,0.68)');
        grad.addColorStop(0.32, 'rgba(92,66,46,0.45)');
        grad.addColorStop(0.68, 'rgba(116,84,58,0.42)');
        grad.addColorStop(1.0, 'rgba(26,17,12,0.72)');
        g.fillStyle = grad;
        g.fillRect(x, 0, bw, h);
        // Repeat wrapped for seamless cylinder tiling
        if (x + bw > w) g.fillRect(x - w, 0, bw, h);
      }
      // Subtle horizontal bark plate cracks & alpine lichen flecks
      for (let i = 0; i < 240; i++) {
        const x = rnd() * w;
        const y = rnd() * h;
        g.fillStyle = i % 9 === 0 ? 'rgba(84,96,68,0.22)' : 'rgba(24,16,12,0.42)';
        g.fillRect(x, y, (compact ? 2 : 4) + rnd() * (compact ? 9 : 18), 1.5 + rnd() * 3.5);
      }
    },
    true
  );

  // Neutral-warm mossy forest loam (1024x1024 desktop, 512x512 compact)
  const soilSize = compact ? 512 : 1024;
  const soilScale = compact ? 0.5 : 1.0;
  const soilTex = makeTex(
    soilSize,
    soilSize,
    (g, w, h) => {
      g.fillStyle = '#726654';
      g.fillRect(0, 0, w, h);
      // Broad soft moisture & organic humus variation (seamless via wrapping stamps)
      const stampBlob = (cx, cy, r, rgba) => {
        const drawAt = (ox, oy) => {
          const gr = g.createRadialGradient(ox, oy, r * 0.08, ox, oy, r);
          gr.addColorStop(0, rgba);
          gr.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = gr;
          g.beginPath();
          g.arc(ox, oy, r, 0, Math.PI * 2);
          g.fill();
        };
        drawAt(cx, cy);
        if (cx - r < 0) drawAt(cx + w, cy);
        if (cx + r > w) drawAt(cx - w, cy);
        if (cy - r < 0) drawAt(cx, cy + h);
        if (cy + r > h) drawAt(cx, cy - h);
      };
      const patchCols = [
        'rgba(62,56,44,0.48)',
        'rgba(110,100,82,0.34)',
        'rgba(78,94,58,0.36)',
        'rgba(58,84,42,0.34)',
        'rgba(128,116,92,0.20)',
      ];
      for (let i = 0; i < 240; i++) {
        stampBlob(rnd() * w, rnd() * h, (42 + rnd() * 115) * soilScale, patchCols[(rnd() * patchCols.length) | 0]);
      }
      // Fine soil grit & rounded earth pebbles (organic anti-aliased dots, zero sharp squares)
      const gritCols = ['#3c362c', '#5a5140', '#7e725c', '#8e826a', '#486030', '#5e6e3e'];
      const gritCount = compact ? 7000 : 12000;
      for (let i = 0; i < gritCount; i++) {
        const x = rnd() * w;
        const y = rnd() * h;
        const rx = (1.2 + rnd() * 3.8) * soilScale;
        g.fillStyle = gritCols[(rnd() * gritCols.length) | 0];
        g.globalAlpha = 0.24 + rnd() * 0.34;
        g.beginPath();
        g.ellipse(x, y, rx, rx * (0.55 + rnd() * 0.55), rnd() * Math.PI, 0, Math.PI * 2);
        g.fill();
      }
      // Subtle fallen pine needles for authentic alpine trail detail
      g.lineCap = 'round';
      const needleCount = compact ? 2000 : 3600;
      for (let i = 0; i < needleCount; i++) {
        const x = rnd() * w;
        const y = rnd() * h;
        const ang = rnd() * Math.PI * 2;
        const len = (5 + rnd() * 12) * soilScale;
        g.strokeStyle = i % 3 === 0 ? '#7c5532' : (i % 3 === 1 ? '#5b3d24' : '#8d6a43');
        g.globalAlpha = 0.20 + rnd() * 0.24;
        g.lineWidth = (1.0 + rnd() * 1.1) * Math.max(0.75, soilScale);
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
        g.stroke();
      }
      g.globalAlpha = 1.0;
    },
    true
  );

  // Solid-interior conifer bough spray (512x512 desktop, 256x256 compact)
  const folScale = compact ? 0.5 : 1.0;
  const canopyTex = makeTex(
    compact ? 256 : 512,
    compact ? 256 : 512,
    (g, w, h) => {
      if (compact) g.scale(0.5, 0.5);
      const dw = 512, dh = 512;
      const cx = dw * 0.5;
      // Solid overlapping dark-evergreen inner body so no horizontal transparent slits ever appear
      const drawLobe = (x0, y0, x1, y1, halfW, col) => {
        const dx = x1 - x0;
        const dy = y1 - y0;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        const mx = x0 + dx * 0.48;
        const my = y0 + dy * 0.48;
        g.fillStyle = col;
        g.beginPath();
        g.moveTo(x0 - nx * halfW * 0.85, y0 - ny * halfW * 0.85);
        g.quadraticCurveTo(mx - nx * halfW * 1.18, my - ny * halfW * 1.18, x1, y1);
        g.quadraticCurveTo(mx + nx * halfW * 1.18, my + ny * halfW * 1.18, x0 + nx * halfW * 0.85, y0 + ny * halfW * 0.85);
        g.closePath();
        g.fill();
      };

      // Dense broad under-canopy silhouette (prevents any see-through slats)
      g.fillStyle = '#1b3d17';
      g.beginPath();
      g.moveTo(cx, 32);
      g.quadraticCurveTo(cx + 102, 165, cx + 178, dh - 108);
      g.quadraticCurveTo(cx + 125, dh - 42, cx, dh - 30);
      g.quadraticCurveTo(cx - 125, dh - 42, cx - 178, dh - 108);
      g.quadraticCurveTo(cx - 102, 165, cx, 32);
      g.closePath();
      g.fill();

      // Chunky irregular outer evergreen bough tufts breaking up the smooth edge naturally
      const rows = 8;
      for (let i = 0; i < rows; i++) {
        const t = i / (rows - 1);
        const yBase = lerpOr(dh - 62, 108, t);
        const env = Math.sin(Math.pow(1 - t, 0.72) * Math.PI * 0.56) * (0.42 + 0.58 * (1 - t * 0.62));
        for (const side of [-1, 1]) {
          const reach = (182 + (rnd() - 0.35) * 42) * env;
          const tipX = cx + side * reach;
          const tipY = yBase - (16 + (1 - t) * 14) + (rnd() - 0.5) * 14;
          drawLobe(cx, yBase + 6, tipX, tipY + 6, 30 + 18 * env, '#234c1c');
          drawLobe(cx, yBase, lerpOr(cx, tipX, 0.96), lerpOr(yBase, tipY, 0.96), 24 + 14 * env, '#326825');
          // Secondary chunky diagonal pine tip tuft
          drawLobe(
            lerpOr(cx, tipX, 0.42),
            lerpOr(yBase, tipY, 0.42),
            lerpOr(cx, tipX, 1.02),
            tipY - (10 + rnd() * 14),
            16 + 9 * env,
            i >= 5 ? '#5c9635' : '#437c2a'
          );
        }
      }
      // Broad soft layered sunlit clusters inside the crown for rich painterly volume
      const clusterCols = ['#2a5921', '#3b7329', '#4f8c31', '#67a43c'];
      for (let i = 0; i < 42; i++) {
        const t = rnd();
        const y = 70 + t * (dh - 140);
        const env = Math.pow(1 - Math.abs(t - 0.54) * 1.45, 0.75);
        const span = Math.max(20, 145 * env);
        const x = cx + (rnd() - 0.5) * span * 1.75;
        const rx = 24 + rnd() * 24;
        const ry = 18 + rnd() * 18;
        g.fillStyle = clusterCols[(rnd() * clusterCols.length) | 0];
        g.beginPath();
        g.ellipse(x, y, rx, ry, (x > cx ? 0.35 : -0.35) + (rnd() - 0.5) * 0.25, 0, Math.PI * 2);
        g.fill();
      }
      // Solid feathered apex tuft
      drawLobe(cx, 128, cx, 26, 26, '#285620');
      drawLobe(cx, 114, cx, 24, 17, '#649e3a');
      // Subtle woody base stem
      g.strokeStyle = '#3b2b1d';
      g.lineWidth = 10;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(cx, dh - 14);
      g.lineTo(cx, dh - 102);
      g.stroke();
    },
    false,
    true
  );

  // Solid-core woodland fern frond (512x512 desktop, 256x256 compact)
  const fernTex = makeTex(
    compact ? 256 : 512,
    compact ? 256 : 512,
    (g, w, h) => {
      if (compact) g.scale(0.5, 0.5);
      const dw = 512, dh = 512;
      const cx = dw * 0.5;
      g.fillStyle = '#316a1b';
      g.beginPath();
      g.moveTo(cx, 24);
      g.quadraticCurveTo(cx + 84, 185, cx + 102, dh - 135);
      g.quadraticCurveTo(cx + 68, dh - 55, cx, dh - 30);
      g.quadraticCurveTo(cx - 68, dh - 55, cx - 102, dh - 135);
      g.quadraticCurveTo(cx - 84, 185, cx, 24);
      g.closePath();
      g.fill();

      const pairs = 10;
      for (let i = 0; i < pairs; i++) {
        const t = i / (pairs - 1);
        const y = dh - 52 - t * (dh - 118);
        const env = Math.sin(Math.pow(t, 0.58) * Math.PI * 0.90 + 0.16);
        const len = Math.max(36, 198 * env);
        const halfW = Math.max(11, 20 * (0.55 + 0.45 * env));
        for (const side of [-1, 1]) {
          const tipX = cx + side * len;
          const tipY = y - (20 + (1 - t) * 14);
          const grad = g.createLinearGradient(cx, y, tipX, tipY);
          grad.addColorStop(0.0, '#2d6619');
          grad.addColorStop(0.5, '#4e9127');
          grad.addColorStop(1.0, '#78b83a');
          g.fillStyle = grad;
          g.beginPath();
          g.moveTo(cx, y + halfW * 0.78);
          g.quadraticCurveTo(cx + side * len * 0.52, y + halfW * 0.62, tipX, tipY);
          g.quadraticCurveTo(cx + side * len * 0.50, y - 10 - halfW * 0.72, cx, y - halfW * 0.78);
          g.closePath();
          g.fill();
        }
      }
      g.strokeStyle = '#245214';
      g.lineWidth = 8;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(cx, dh - 14);
      g.lineTo(cx, 38);
      g.stroke();
      g.strokeStyle = 'rgba(148,210,82,0.48)';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(cx, dh - 22);
      g.lineTo(cx, 36);
      g.stroke();
    },
    false,
    true
  );

  // Solid-core lush emerald grass clump (128x128 compact / 256x256 desktop) for optional fallback consumers
  const grassTuftTex = makeTex(
    compact ? 128 : 256,
    compact ? 128 : 256,
    (g, w, h) => {
      if (compact) g.scale(0.5, 0.5);
      const dw = 256, dh = 256;
      const blades = [
        { bx: 0.24, tx: 0.08, ty: 0.32, bw: 24, colA: '#285a16', colB: '#66ad32' },
        { bx: 0.36, tx: 0.22, ty: 0.16, bw: 26, colA: '#2f6a1a', colB: '#77be3a' },
        { bx: 0.48, tx: 0.46, ty: 0.08, bw: 28, colA: '#2a6018', colB: '#6eb436' },
        { bx: 0.58, tx: 0.66, ty: 0.14, bw: 26, colA: '#316e1b', colB: '#7ec43e' },
        { bx: 0.70, tx: 0.86, ty: 0.26, bw: 25, colA: '#275915', colB: '#64a930' },
        { bx: 0.42, tx: 0.34, ty: 0.24, bw: 24, colA: '#36751e', colB: '#86cc42' },
        { bx: 0.62, tx: 0.76, ty: 0.34, bw: 23, colA: '#336f1c', colB: '#7bc23c' },
      ];
      for (const b of blades) {
        const x0 = b.bx * dw;
        const y0 = dh - 4;
        const x1 = b.tx * dw;
        const y1 = b.ty * dh;
        const mx = lerpOr(x0, x1, 0.45);
        const my = lerpOr(y0, y1, 0.55);
        const gr = g.createLinearGradient(x0, y0, x1, y1);
        gr.addColorStop(0.0, b.colA);
        gr.addColorStop(0.65, b.colB);
        gr.addColorStop(1.0, '#96d84e');
        g.fillStyle = gr;
        g.beginPath();
        g.moveTo(x0 - b.bw * 0.55, y0);
        g.quadraticCurveTo(mx - b.bw * 0.36, my, x1, y1);
        g.quadraticCurveTo(mx + b.bw * 0.36, my, x0 + b.bw * 0.55, y0);
        g.closePath();
        g.fill();
      }
    },
    false,
    true
  );

  const rockTex = soilTex.clone();
  rockTex.needsUpdate = true;
  const logTex = barkTex.clone();
  logTex.needsUpdate = true;
  return { soilTex, barkTex, canopyTex, fernTex, grassTuftTex, rockTex, logTex };
}

function lerpOr(a, b, t) {
  return a + (b - a) * t;
}

/** Helper to emit a double-faced triangle with upward-biased normals (no DoubleSide backface darkening). */
function pushDoubleFacedTri(pos, nrm, col, a, b, c, ca, cb, cc, upBias = 0.72) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const nl = Math.hypot(nx, ny, nz) || 1;
  nx /= nl; ny /= nl; nz /= nl;
  if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
  // Bias normal gently upward so thin blades receive warm even sunlight from every camera angle
  let bx = nx * (1 - upBias);
  let by = ny * (1 - upBias) + upBias;
  let bz = nz * (1 - upBias);
  const bl = Math.hypot(bx, by, bz) || 1;
  bx /= bl; by /= bl; bz /= bl;

  // Front face
  pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  nrm.push(bx, by, bz, bx, by, bz, bx, by, bz);
  col.push(ca[0], ca[1], ca[2], cb[0], cb[1], cb[2], cc[0], cc[1], cc[2]);
  // Back face
  pos.push(a[0], a[1], a[2], c[0], c[1], c[2], b[0], b[1], b[2]);
  nrm.push(bx, by, bz, bx, by, bz, bx, by, bz);
  col.push(ca[0], ca[1], ca[2], cc[0], cc[1], cc[2], cb[0], cb[1], cb[2]);
}

function finalizeVertColorGeo(pos, nrm, col) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/** Tapered pine trunk with flared roots and subtle organic lean (hides bare straight stick look). */
export function buildOrganicPineTrunkGeo() {
  const geo = new THREE.CylinderGeometry(0.18, 0.72, 13.5, 7, 4);
  geo.translate(0, 6.75, 0);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const t = Math.max(0, Math.min(1, y / 13.5));
    const ang = Math.atan2(z, x);
    // Natural root flare near ground + slender mid-trunk taper
    const flare = t < 0.18 ? (1 - t / 0.18) ** 2 * (0.26 + 0.16 * Math.cos(ang * 4)) : 0;
    const taper = t < 0.25 ? 0.76 + (1 - t / 0.25) * 0.18 : 1.0 - (t - 0.25) * 0.18;
    const bendX = Math.sin(t * Math.PI * 0.85) * 0.16;
    const bendZ = Math.sin(t * Math.PI * 1.15) * 0.10;
    const radScale = taper + flare;
    p.setXYZ(i, x * radScale + bendX, y, z * radScale + bendZ);
  }
  geo.computeVertexNormals();
  const nrm = geo.attributes.normal;
  const cRoot = new THREE.Color(0x281b12);
  const cMid = new THREE.Color(0x573e29);
  const cTop = new THREE.Color(0x705137);
  const c = new THREE.Color();
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const t = Math.max(0, Math.min(1, p.getY(i) / 13.5));
    c.copy(t < 0.35 ? cRoot : cMid).lerp(t < 0.35 ? cMid : cTop, t < 0.35 ? t / 0.35 : (t - 0.35) / 0.65);
    const sd = Math.max(-1, Math.min(1, -nrm.getX(i) * 0.62 + nrm.getY(i) * 0.45 - nrm.getZ(i) * 0.46));
    const rootAO = t < 0.18 ? 0.74 + (t / 0.18) * 0.26 : 1.0;
    c.multiplyScalar(Math.max(0.45, Math.min(1.22, (0.95 + sd * 0.15) * rootAO)));
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/** Build one irregular star-scalloped drooping pine bough tier (closed underside, no flat cone edge). */
function appendOrganicScallopedPineTier(pos, col, {
  yBase,
  radius,
  height,
  lobes = 9,
  droop = 0.85,
  phase = 0,
  cUnder,
  cInner,
  cBody,
  cTip,
  cApex,
  tiltX = 0,
  tiltZ = 0,
}) {
  const ringN = lobes * 2;
  const apex = [tiltX * height, yBase + height, tiltZ * height];
  const centerUnder = [0, yBase + height * 0.16, 0];
  const ring = [];
  const ringCol = [];
  const tmp = new THREE.Color();

  for (let i = 0; i < ringN; i++) {
    const a = (i / ringN) * Math.PI * 2 + phase;
    const isOuter = (i & 1) === 0;
    const wob = Math.sin(a * 3.0 + phase * 5.1) * 0.08 + Math.cos(a * 2.0 - yBase * 0.9) * 0.06;
    const r = radius * (isOuter ? 1.04 + wob : 0.60 + wob * 0.5);
    const y = yBase + (isOuter ? -droop * (0.72 + Math.sin(a * 4.0 + phase) * 0.18) : height * 0.12);
    const vx = Math.cos(a) * r + tiltX * height * 0.18;
    const vz = Math.sin(a) * r + tiltZ * height * 0.18;
    ring.push([vx, y, vz]);

    // Sunlit outer branch tips vs tucked-in cool shaded inner notches
    const sunDot = Math.max(-1, Math.min(1, -Math.cos(a) * 0.62 - Math.sin(a) * 0.46));
    tmp.copy(isOuter ? cBody : cInner).lerp(isOuter ? cTip : cUnder, isOuter ? 0.52 + sunDot * 0.25 : 0.35);
    tmp.multiplyScalar(Math.max(0.58, Math.min(1.24, 0.96 + sunDot * 0.14)));
    ringCol.push([tmp.r, tmp.g, tmp.b]);
  }

  for (let i = 0; i < ringN; i++) {
    const j = (i + 1) % ringN;
    const a = ring[i];
    const b = ring[j];
    const ca = ringCol[i];
    const cb = ringCol[j];
    // Top sloped bough face
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], apex[0], apex[1], apex[2]);
    col.push(ca[0], ca[1], ca[2], cb[0], cb[1], cb[2], cApex.r, cApex.g, cApex.b);
    // Shaded underside face tucked upward toward trunk
    pos.push(b[0], b[1], b[2], a[0], a[1], a[2], centerUnder[0], centerUnder[1], centerUnder[2]);
    col.push(
      ca[0] * 0.72, ca[1] * 0.76, ca[2] * 0.80,
      cb[0] * 0.72, cb[1] * 0.76, cb[2] * 0.80,
      cUnder.r, cUnder.g, cUnder.b
    );
  }
}

/** 5-tier Himalayan deodar / pine crown with scalloped drooping boughs & baked canopy AO. */
export function buildOrganicPineCrownGeo() {
  const pos = [];
  const col = [];
  const tiers = [
    { yBase: 3.1, radius: 4.55, height: 4.6, lobes: 10, droop: 0.95, phase: 0.0, tiltX: 0.02, tiltZ: -0.01 },
    { yBase: 5.9, radius: 3.90, height: 4.5, lobes: 9, droop: 0.82, phase: 0.42, tiltX: -0.01, tiltZ: 0.02 },
    { yBase: 8.6, radius: 3.18, height: 4.3, lobes: 9, droop: 0.70, phase: 0.95, tiltX: 0.02, tiltZ: 0.02 },
    { yBase: 11.2, radius: 2.38, height: 4.0, lobes: 8, droop: 0.56, phase: 1.55, tiltX: -0.02, tiltZ: -0.01 },
    { yBase: 13.8, radius: 1.52, height: 4.7, lobes: 7, droop: 0.36, phase: 2.15, tiltX: 0.01, tiltZ: 0.01 },
  ];
  const cUnder = new THREE.Color(0x0f2b17);
  const cInner = new THREE.Color(0x163920);
  const cBody = new THREE.Color(0x27592d);
  const cTip = new THREE.Color(0x558a3c);
  const cApex = new THREE.Color(0x6c9d48);
  for (let i = 0; i < tiers.length; i++) {
    const t = tiers[i];
    const lift = 0.88 + (i / (tiers.length - 1)) * 0.24;
    appendOrganicScallopedPineTier(pos, col, {
      ...t,
      cUnder,
      cInner,
      cBody: cBody.clone().multiplyScalar(lift),
      cTip: cTip.clone().multiplyScalar(lift),
      cApex: cApex.clone().multiplyScalar(Math.min(1.18, lift + 0.04)),
    });
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/** Matching 3-tier scalloped far-LOD pine tree merged with tapered trunk (ultra-low poly, opaque). */
export function buildOrganicFarPineGeo() {
  const trunk = new THREE.CylinderGeometry(0.20, 0.62, 10.0, 4).translate(0, 5.0, 0).toNonIndexed();
  const tp = trunk.attributes.position;
  const tCol = new Float32Array(tp.count * 3);
  const tb = new THREE.Color(0x322217);
  const tt = new THREE.Color(0x694c34);
  const tc = new THREE.Color();
  for (let i = 0; i < tp.count; i++) {
    tc.copy(tb).lerp(tt, Math.max(0, Math.min(1, tp.getY(i) / 10.0)));
    tCol[i * 3] = tc.r; tCol[i * 3 + 1] = tc.g; tCol[i * 3 + 2] = tc.b;
  }
  trunk.setAttribute('color', new THREE.BufferAttribute(tCol, 3));

  const pos = [];
  const col = [];
  const cUnder = new THREE.Color(0x102c18);
  const cInner = new THREE.Color(0x173a21);
  const cBody = new THREE.Color(0x285b2e);
  const cTip = new THREE.Color(0x52863b);
  const cApex = new THREE.Color(0x689846);
  appendOrganicScallopedPineTier(pos, col, { yBase: 3.2, radius: 4.3, height: 6.2, lobes: 6, droop: 0.78, phase: 0.0, cUnder, cInner, cBody, cTip, cApex });
  appendOrganicScallopedPineTier(pos, col, { yBase: 7.4, radius: 3.2, height: 6.0, lobes: 6, droop: 0.60, phase: 0.6, cUnder, cInner, cBody, cTip, cApex });
  appendOrganicScallopedPineTier(pos, col, { yBase: 11.4, radius: 2.0, height: 6.6, lobes: 5, droop: 0.40, phase: 1.2, cUnder, cInner, cBody, cTip, cApex });
  const crown = new THREE.BufferGeometry();
  crown.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  crown.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  crown.computeVertexNormals();
  const merged = mergeTexturedGeos([trunk, crown]);
  trunk.dispose();
  crown.dispose();
  return merged;
}

/** Graceful 7-frond arching fern rosette (double-faced upward-biased blades, zero pyramid cones). */
export function buildArchingFernGeo({ scale = 1.0, frondCount = 7 } = {}) {
  const pos = [];
  const nrm = [];
  const col = [];
  const cRoot = [0.09, 0.22, 0.09];
  const cMid = [0.24, 0.50, 0.19];
  const cTip = [0.52, 0.74, 0.29];
  for (let i = 0; i < frondCount; i++) {
    const ang = (i / frondCount) * Math.PI * 2 + Math.sin(i * 2.7) * 0.18;
    const dx = Math.cos(ang), dz = Math.sin(ang);
    const sx = -dz, sz = dx;
    const len = (0.64 + (i % 3) * 0.11) * scale;
    const archH = (0.44 + ((i + 1) % 3) * 0.10) * scale;
    const w0 = 0.055 * scale;
    const w1 = 0.14 * scale;
    const w2 = 0.095 * scale;

    // 4 spine points forming a graceful arching curve with slight drooping tip
    const p0L = [sx * w0, 0.02 * scale, sz * w0];
    const p0R = [-sx * w0, 0.02 * scale, -sz * w0];
    const r1 = len * 0.38, y1 = archH * 0.76;
    const p1L = [dx * r1 + sx * w1, y1, dz * r1 + sz * w1];
    const p1R = [dx * r1 - sx * w1, y1, dz * r1 - sz * w1];
    const r2 = len * 0.74, y2 = archH * 0.96;
    const p2L = [dx * r2 + sx * w2, y2, dz * r2 + sz * w2];
    const p2R = [dx * r2 - sx * w2, y2, dz * r2 - sz * w2];
    const r3 = len * 1.02, y3 = archH * 0.54;
    const p3 = [dx * r3, y3, dz * r3];

    const shade = 0.88 + ((i * 37) % 10) * 0.024;
    const cr = [cRoot[0] * shade, cRoot[1] * shade, cRoot[2] * shade];
    const cm = [cMid[0] * shade, cMid[1] * shade, cMid[2] * shade];
    const ct = [Math.min(1, cTip[0] * shade), Math.min(1, cTip[1] * shade), Math.min(1, cTip[2] * shade)];

    pushDoubleFacedTri(pos, nrm, col, p0L, p0R, p1R, cr, cr, cm, 0.74);
    pushDoubleFacedTri(pos, nrm, col, p0L, p1R, p1L, cr, cm, cm, 0.74);
    pushDoubleFacedTri(pos, nrm, col, p1L, p1R, p2R, cm, cm, ct, 0.74);
    pushDoubleFacedTri(pos, nrm, col, p1L, p2R, p2L, cm, ct, ct, 0.74);
    pushDoubleFacedTri(pos, nrm, col, p2L, p2R, p3, ct, ct, ct, 0.74);
  }
  return finalizeVertColorGeo(pos, nrm, col);
}

/** Natural 9-blade arching wild grass clump (slender curved blades, zero cone pyramids). */
export function buildGrassClumpGeo({ scale = 1.0, bladeCount = 9 } = {}) {
  const pos = [];
  const nrm = [];
  const col = [];
  const cRoot = [0.12, 0.27, 0.10];
  const cMid = [0.30, 0.56, 0.20];
  const cTip = [0.62, 0.80, 0.32];
  for (let i = 0; i < bladeCount; i++) {
    const ang = (i / bladeCount) * Math.PI * 2 + Math.sin(i * 4.13) * 0.32;
    const rad = (0.04 + ((i * 53) % 11) * 0.014) * scale;
    const bx = Math.cos(ang) * rad;
    const bz = Math.sin(ang) * rad;
    const leanAng = ang + Math.sin(i * 1.9) * 0.45;
    const lx = Math.cos(leanAng), lz = Math.sin(leanAng);
    const sx = -lz, sz = lx;
    const h = (0.38 + ((i * 29) % 7) * 0.065) * scale;
    const bend = (0.14 + ((i * 17) % 5) * 0.05) * scale;
    const w0 = (0.036 + (i % 3) * 0.008) * scale;
    const w1 = w0 * 0.62;

    const p0L = [bx + sx * w0, 0.0, bz + sz * w0];
    const p0R = [bx - sx * w0, 0.0, bz - sz * w0];
    const p1L = [bx + lx * bend * 0.42 + sx * w1, h * 0.56, bz + lz * bend * 0.42 + sz * w1];
    const p1R = [bx + lx * bend * 0.42 - sx * w1, h * 0.56, bz + lz * bend * 0.42 - sz * w1];
    const p2 = [bx + lx * bend, h, bz + lz * bend];

    const shade = 0.86 + ((i * 43) % 9) * 0.034;
    const cr = [cRoot[0] * shade, cRoot[1] * shade, cRoot[2] * shade];
    const cm = [cMid[0] * shade, cMid[1] * shade, cMid[2] * shade];
    const ct = [Math.min(1, cTip[0] * shade), Math.min(1, cTip[1] * shade), Math.min(1, cTip[2] * shade)];

    pushDoubleFacedTri(pos, nrm, col, p0L, p0R, p1R, cr, cr, cm, 0.80);
    pushDoubleFacedTri(pos, nrm, col, p0L, p1R, p1L, cr, cm, cm, 0.80);
    pushDoubleFacedTri(pos, nrm, col, p1L, p1R, p2, cm, cm, ct, 0.80);
  }
  return finalizeVertColorGeo(pos, nrm, col);
}

/** Organic 4-puff leafy alpine bush cluster (replaces flattened single green dodecahedron pebble). */
export function buildOrganicShrubGeo({ scale = 1.0 } = {}) {
  const puffs = [
    { x: 0.0, y: 0.42, z: 0.0, rx: 0.62, ry: 0.44, rz: 0.58, seed: 1.1 },
    { x: 0.42, y: 0.30, z: 0.16, rx: 0.46, ry: 0.34, rz: 0.44, seed: 2.3 },
    { x: -0.38, y: 0.32, z: 0.22, rx: 0.48, ry: 0.36, rz: 0.42, seed: 3.7 },
    { x: -0.08, y: 0.28, z: -0.40, rx: 0.45, ry: 0.32, rz: 0.46, seed: 5.1 },
  ];
  const cBot = new THREE.Color(0x143319);
  const cMid = new THREE.Color(0x2c642d);
  const cTop = new THREE.Color(0x639841);
  const c = new THREE.Color();
  const geos = puffs.map((pf) => {
    const g = new THREE.DodecahedronGeometry(1.0, 0);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i);
      const ruff = 1.0 + Math.sin(vx * 5.2 + vy * 3.8 + vz * 4.7 + pf.seed * 2.1) * 0.14;
      p.setXYZ(
        i,
        vx * pf.rx * ruff * scale + pf.x * scale,
        Math.max(0.0, (vy * pf.ry * ruff + pf.y) * scale),
        vz * pf.rz * ruff * scale + pf.z * scale
      );
    }
    g.computeVertexNormals();
    const nrm = g.attributes.normal;
    const arr = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const t = Math.max(0, Math.min(1, p.getY(i) / (0.88 * scale)));
      c.copy(t < 0.45 ? cBot : cMid).lerp(t < 0.45 ? cMid : cTop, t < 0.45 ? t / 0.45 : (t - 0.45) / 0.55);
      const sd = Math.max(-1, Math.min(1, -nrm.getX(i) * 0.6 + nrm.getY(i) * 0.55 - nrm.getZ(i) * 0.45));
      const mult = Math.max(0.55, Math.min(1.24, 0.96 + sd * 0.18));
      c.multiplyScalar(mult);
      arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return g;
  });
  const merged = mergeTexturedGeos(geos);
  geos.forEach((g) => g.dispose());
  return merged;
}

/**
 * Mount spatially chunked tall pine trees, crossed ferns, mossy forest rocks & fallen logs
 * using the extracted dense-forest-terrain.glb textures and ultra-fast InstancedMesh culling.
 */
export function mountDenseForestChunkedWorld(
  parentGroup,
  {
    denseAssets,
    spec,
    hAt,
    solid = null,
    chunkSize = 96,
    pineLodDist = 155,
    pineDist = 660,
    fernSmallDist = 118,
    fernTallDist = 164,
    grassDist = 110,
    shrubDist = 185,
    propDist = 210,
    registerSolidLogs = true,
    stoneModels = [],
    castSh = true,
    isMobile = false,
    singleBatch = false,
  }
) {
  const effectiveChunkSize = singleBatch ? 1e6 : chunkSize;
  // Simple low-poly pine tree (cylinder trunk + 2 stacked cones, zero textures)
function bakeGradientVertexColors(geo, bottomHex, midHex, topHex, {
  midStop = 0.45,
  sunLift = 0.14,
  baseAO = 0.0,
  aoHeight = 0.25,
  jitter = 0.04,
} = {}) {
  geo.computeBoundingBox();
  if (!geo.attributes.normal) geo.computeVertexNormals();
  const pos = geo.attributes.position;
  const nrm = geo.attributes.normal;
  const minY = geo.boundingBox.min.y;
  const spanY = Math.max(0.05, geo.boundingBox.max.y - minY);
  const cBot = new THREE.Color(bottomHex);
  const cMid = new THREE.Color(midHex);
  const cTop = new THREE.Color(topHex);
  const c = new THREE.Color();
  const out = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = Math.max(0, Math.min(1, (y - minY) / spanY));
    if (t <= midStop) {
      c.copy(cBot).lerp(cMid, midStop > 0.001 ? t / midStop : 1);
    } else {
      c.copy(cMid).lerp(cTop, (t - midStop) / Math.max(0.001, 1 - midStop));
    }
    const nx = nrm ? nrm.getX(i) : 0;
    const ny = nrm ? nrm.getY(i) : 0.4;
    const nz = nrm ? nrm.getZ(i) : 0;
    const sunDot = Math.max(-1, Math.min(1, -nx * 0.62 + ny * 0.58 - nz * 0.46));
    const j = Math.sin(x * 7.7 + y * 5.3 + z * 9.1) * jitter;
    let mult = 0.96 + sunDot * sunLift + j;
    if (baseAO > 0 && t < aoHeight) {
      const k = 1 - t / Math.max(0.001, aoHeight);
      mult *= 1 - baseAO * k * k;
    }
    c.multiplyScalar(Math.max(0.45, Math.min(1.28, mult)));
    out[i * 3] = c.r;
    out[i * 3 + 1] = c.g;
    out[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(out, 3));
  return geo;
}

  const trunkGeo = buildOrganicPineTrunkGeo();
  const crownGeo = buildTexturedPineCrownGeo(isMobile ? 6 : 8);
  const farPineGeo = buildOrganicFarPineGeo();
  const fernGeo = buildArchingFernGeo({ scale: 1.0, frondCount: 5 });
  const grassGeo = buildGrassClumpGeo({ scale: 1.0, bladeCount: 6 });
  const shrubGeo = buildOrganicShrubGeo({ scale: 1.0 });

  const logGeo = new THREE.CylinderGeometry(0.32, 0.38, 4.8, 6);
  logGeo.rotateZ(Math.PI / 2);
  logGeo.translate(0, 0.32, 0);
  bakeGradientVertexColors(logGeo, 0x2e2014, 0x5c442d, 0x7e6b48, { midStop: 0.50, sunLift: 0.14, baseAO: 0.24, aoHeight: 0.30, jitter: 0.04 });

  const trunkMat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
  const crownMat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
  const farPineMat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
  const fernSmallMat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
  const fernTallMat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
  const grassTuftMat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
  const logMat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
  applyPineTextures(trunkMat, crownMat);


  const chunkMap = new Map();
  const getBucket = (x, z) => {
    const gx = singleBatch ? 0 : Math.floor(x / effectiveChunkSize);
    const gz = singleBatch ? 0 : Math.floor(z / effectiveChunkSize);
    const key = gx + ',' + gz;
    let b = chunkMap.get(key);
    if (!b) {
      b = {
        cx: (gx + 0.5) * chunkSize,
        cz: (gz + 0.5) * chunkSize,
        minY: Infinity,
        maxY: -Infinity,
        pines: [],
        fernsSmall: [],
        fernsTall: [],
        grassTufts: [],
        shrubs: [],
        rocks: [],
        logs: [],
      };
      chunkMap.set(key, b);
    }
    return b;
  };

  const trackY = (b, y, topPad = 0) => {
    if (y < b.minY) b.minY = y;
    if (y + topPad > b.maxY) b.maxY = y + topPad;
  };

  for (let i = 0; i < spec.pines.length; i++) {
    const it = spec.pines[i];
    const b = getBucket(it.x, it.z);
    b.pines.push(it);
    trackY(b, it.h, it.sy * 27);
  }
  for (let i = 0; i < spec.fernsSmall.length; i++) {
    const it = spec.fernsSmall[i];
    const b = getBucket(it.x, it.z);
    b.fernsSmall.push(it);
    trackY(b, it.h, it.sy * 1.5);
  }
  for (let i = 0; i < spec.fernsTall.length; i++) {
    const it = spec.fernsTall[i];
    const b = getBucket(it.x, it.z);
    b.fernsTall.push(it);
    trackY(b, it.h, it.sy * 1.5);
  }
  const grassList = spec.grassTufts || [];
  for (let i = 0; i < grassList.length; i++) {
    const it = grassList[i];
    const b = getBucket(it.x, it.z);
    b.grassTufts.push(it);
    trackY(b, it.h, it.sy * 0.9);
  }
  const shrubList = spec.shrubs || [];
  for (let i = 0; i < shrubList.length; i++) {
    const it = shrubList[i];
    const b = getBucket(it.x, it.z);
    b.shrubs.push(it);
    trackY(b, it.h, it.sy * 1.1);
  }
  for (let i = 0; i < spec.rocks.length; i++) {
    const it = spec.rocks[i];
    const b = getBucket(it.x, it.z);
    b.rocks.push(it);
    trackY(b, it.h, it.sy * 1.0);
  }
  for (let i = 0; i < spec.logs.length; i++) {
    const it = spec.logs[i];
    const b = getBucket(it.x, it.z);
    b.logs.push(it);
    trackY(b, it.h, 1.0);
  }

  const dm = new THREE.Object3D();
  const col = new THREE.Color();
  const chunks = [];

  const groundMinY = (x, z, r) => {
    const hC = hAt(x, z);
    const hE = hAt(x + r, z);
    const hW = hAt(x - r, z);
    const hN = hAt(x, z - r);
    const hS = hAt(x, z + r);
    return Math.min(hC, hE, hW, hN, hS);
  };

  chunkMap.forEach((b) => {
    const layers = [];

    const addInstanced = (items, parts, sink, maxDist, onItem = null, minDist = 0, neutralTint = false, useCenterY = false) => {
      if (!items.length) return;
      const meshes = parts.map(([geo, mat, , , partCast = false, depthMat = null, partReceive = partCast]) => {
        const im = new THREE.InstancedMesh(geo, mat, items.length);
        im.castShadow = false;
        im.receiveShadow = Boolean(partReceive);
        if (depthMat) im.customDepthMaterial = depthMat;
        im.matrixAutoUpdate = !singleBatch;
        im.frustumCulled = false;
        parentGroup.add(im);
        return im;
      });
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const gy = (useCenterY ? hAt(it.x, it.z) : groundMinY(it.x, it.z, Math.max(0.28, it.s * 0.45))) - sink;
        dm.position.set(it.x, gy, it.z);
        dm.scale.set(it.s, it.sy, it.s);
        dm.rotation.set(it.rx, it.ry, it.rz);
        dm.updateMatrix();
        if (neutralTint) {
          // Natural Himalayan forest variation: cool blue-spruce, deep emerald pine, sunlit olive
          const lum = clamp(0.78 + (it.lit - 0.68) * 1.15, 0.68, 1.24);
          const warm = 0.88 + clamp((it.hue - 0.22) * 2.2, 0, 0.24);
          const cool = 1.08 - (warm - 0.88) * 0.68;
          const seedVar = Math.sin(it.x * 1.73 + it.z * 2.19) * 0.06;
          col.setRGB(
            clamp(lum * (warm + seedVar), 0.56, 1.25),
            clamp(lum * (1.02 + seedVar * 0.5), 0.62, 1.26),
            clamp(lum * (cool - seedVar * 0.4), 0.56, 1.22)
          );
        } else {
          col.setHSL(it.hue, it.sat, it.lit);
        }
        for (let m = 0; m < meshes.length; m++) {
          meshes[m].setMatrixAt(i, dm.matrix);
          meshes[m].setColorAt(i, col);
        }
        if (onItem) onItem(it, i, gy, meshes, col);
      }
      for (let m = 0; m < meshes.length; m++) {
        meshes[m].instanceMatrix.needsUpdate = true;
        if (meshes[m].instanceColor) meshes[m].instanceColor.needsUpdate = true;
        const partMin = parts[m][2] !== undefined ? parts[m][2] : minDist;
        const partMax = parts[m][3] !== undefined ? parts[m][3] : maxDist;
        const isCaster = Boolean(parts[m][4]);
        layers.push({ mesh: meshes[m], minDist: partMin, maxDist: partMax, isShadowCaster: isCaster });
      }
    };

    addInstanced(
      b.pines,
      singleBatch
        ? [
            [trunkGeo, trunkMat, 0, 1e9, false, null, false],
            [crownGeo, crownMat, 0, 1e9, false, null, false],
          ]
        : [
            [trunkGeo, trunkMat, 0, pineLodDist, true, null, true],
            [crownGeo, crownMat, 0, pineLodDist, true, null, false],
            // Single-draw-call merged trunk + scalloped crown for max optimized horizon render distance!
            [farPineGeo, farPineMat, pineLodDist, pineDist, false, null, false],
          ],
      0.38,
      singleBatch ? 1e9 : pineDist,
      (it, idx, gy, meshes, c) => {
        if (!solid) return;
        solid.push({
          x: it.x,
          z: it.z,
          r: Math.min(1.65, 0.44 * it.s),
          canopyBaseY: gy + Math.max(2.6, it.sy * 5.2),
          maxBranches: 2,
          branchesBroken: 0,
          type: 'pine',
          permanent: true,
          hp: 1,
          broken: false,
          ms: meshes,
          idx,
          h: gy,
          s: it.s,
          sW: it.s,
          sH: it.sy,
          rotY: it.ry,
          origRx: it.rx,
          origRz: it.rz,
          origTint: [c.r, c.g, c.b],
        });
      },
      0,
      true
    );

    addInstanced(b.fernsSmall, [[fernGeo, fernSmallMat]], 0.02, fernSmallDist, null, 0, true, true);
    addInstanced(b.fernsTall, [[fernGeo, fernTallMat]], 0.04, fernTallDist, null, 0, true, true);
    if (grassTuftMat && b.grassTufts.length) {
      addInstanced(b.grassTufts, [[grassGeo, grassTuftMat]], 0.01, grassDist, null, 0, true, true);
    }
    if (b.shrubs && b.shrubs.length) {
      addInstanced(b.shrubs, [[shrubGeo, crownMat]], 0.06, shrubDist, null, 0, true, false);
    }


    addInstanced(b.logs, [[logGeo, logMat, 0, propDist, true, null]], -0.14, propDist, (it, idx, gy, meshes, c) => {
      if (!solid || !registerSolidLogs) return;
      solid.push({
        x: it.x,
        z: it.z,
        r: Math.max(0.65, it.s * 0.95),
        height: Math.max(0.32, it.sy * 0.55),
        type: 'fence',
        hp: 1,
        broken: false,
        ms: meshes,
        idx,
        h: gy,
        s: it.s,
        sW: it.s,
        sH: it.sy,
        rotY: it.ry,
        origRx: it.rx,
        origRz: it.rz,
        origTint: [c.r, c.g, c.b],
      });
    });

    if (!layers.length) return;
    const minY = b.minY === Infinity ? 0 : b.minY;
    const maxY = b.maxY === -Infinity ? 20 : b.maxY;
    const cy = (minY + maxY) * 0.5;
    const rad = Math.hypot(chunkSize * 0.74, (maxY - minY) * 0.5) + 12;
    chunks.push({
      cx: b.cx,
      cz: b.cz,
      sphere: new THREE.Sphere(new THREE.Vector3(b.cx, cy, b.cz), rad),
      layers,
    });
  });

  function update(cam, frustum, predFocus, distScale = 1.0, shadowPos = null, shadowRange = 24) {
    if (singleBatch) return;
    const camX = cam.position.x;
    const camZ = cam.position.z;
    const focX = predFocus ? predFocus.x : camX;
    const focZ = predFocus ? predFocus.z : camZ;
    const shX = shadowPos ? shadowPos.x : camX;
    const shZ = shadowPos ? shadowPos.z : camZ;
    const halfChunk = chunkSize * 0.5;
    const shLimit = shadowRange + chunkSize * 0.72;
    const scale = Math.max(0.55, distScale);
    const pineLodScale = Math.max(0.76, scale);
    const hystBase = isMobile ? 14 : 20;
    const minHystBase = isMobile ? 10 : 16;

    for (let i = 0; i < chunks.length; i++) {
      const ch = chunks[i];
      if (!frustum.intersectsSphere(ch.sphere)) {
        for (let l = 0; l < ch.layers.length; l++) {
          const lay = ch.layers[l];
          if (lay._vis !== false) {
            lay._vis = false;
            lay.mesh.visible = false;
            if (lay.isShadowCaster && lay.mesh.castShadow) lay.mesh.castShadow = false;
          }
        }
        continue;
      }
      // Measure distance to nearest edge of the chunk AABB so near trees in large chunks never drop to far LOD early
      const edgeCam = Math.hypot(
        Math.max(0, Math.abs(ch.cx - camX) - halfChunk),
        Math.max(0, Math.abs(ch.cz - camZ) - halfChunk)
      );
      const d = predFocus
        ? Math.min(
            edgeCam,
            Math.hypot(
              Math.max(0, Math.abs(ch.cx - focX) - halfChunk),
              Math.max(0, Math.abs(ch.cz - focZ) - halfChunk)
            ) + 20
          )
        : edgeCam;
      const inShadowBand = castSh && Math.hypot(ch.cx - shX, ch.cz - shZ) <= shLimit;
      for (let l = 0; l < ch.layers.length; l++) {
        const layer = ch.layers[l];
        const prevVis = layer._vis === true;
        const hyst = prevVis ? hystBase : 0;
        const minScale = layer.minDist === pineLodDist ? pineLodScale : scale;
        const maxScale = layer.maxDist === pineLodDist ? pineLodScale : scale;
        const minD = layer.minDist > 0 ? Math.max(0, layer.minDist * minScale - (prevVis ? minHystBase : 0)) : -1;
        const maxD = layer.maxDist * maxScale + hyst;
        const vis = d > minD && d <= maxD;
        layer._vis = vis;
        if (layer.mesh.visible !== vis) layer.mesh.visible = vis;
        if (layer.isShadowCaster) {
          const wantCast = vis && inShadowBand;
          if (layer.mesh.castShadow !== wantCast) layer.mesh.castShadow = wantCast;
        }
      }
    }
    if (fixedRocks && fixedRocks.update) {
      fixedRocks.update(cam, frustum, 220 * scale);
    }
  }

  const fixedRocks = mountEqualCountFixedStones(parentGroup, {
    stoneModels,
    items: spec.rocks.map((r) => ({ x: r.x, z: r.z, tone: 0.96 })),
    hAt,
    seed: 7307,
    vehicleClearance: 0.44,
    lowMinH: 0.12,
    lowMaxH: 0.34,
    tallMinH: 0.56,
    tallMaxH: 1.20,
    tallFraction: 0.08,
    embedRatio: 0.24,
    maxFootprint: 2.5,
    castShadow: false,
    receiveShadow: !singleBatch,
    tintSpread: 0.10,
    solid,
    singleBatch,
  });
  return {
    chunks,
    counts: {
      pines: spec.pines.length,
      fernsSmall: spec.fernsSmall.length,
      fernsTall: spec.fernsTall.length,
      grassTufts: (spec.grassTufts || []).length,
      shrubs: (spec.shrubs || []).length,
      rocks: fixedRocks.total,
      rocksPerModel: fixedRocks.countsPerModel,
      logs: spec.logs.length,
    },
    update,
  };
}
