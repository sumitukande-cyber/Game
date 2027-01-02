/**
 * Pure CPU 3D Vehicle Mesh Repair, Wheel Extraction, Panel Fairing,
 * Classification & Vertex Lighting Baker (Zero WebGL/DOM dependencies).
 *
 * Moves heavy GPU shader work (normal mapping, ORM/PBR clearcoat, clay bumps,
 * high vertex count inside fused tires) onto a one-time CPU pre-pass at load:
 *   1. Orients & normalizes car dimensions (+X/-Z calibration, ground y = 0).
 *   2. Detects 4 fused wheel hubs and strips static tire/rim triangles so real
 *      rotating/steering 4x4 wheels can be mounted inside lined wheel wells.
 *   3. Spatially welds UV-split vertices, applies feature-preserving Taubin
 *      smoothing + bilateral symmetry regularization + hood/roof/door/belly fairing
 *      ("repair the model that is not plain shape where needed"), and recomputes
 *      area-weighted smooth vertex normals on the CPU.
 *   4. Classifies triangles into paint, matte trim, translucent window glass,
 *      headlights, and taillights using hybrid geometry + sampled RGB pixel data.
 *   5. Bakes directional sun, hemisphere sky bounce, ambient occlusion, metallic
 *      glint, and surface UV coordinates directly on CPU so GPU runs ultra-fast
 *      MeshLambertMaterial / MeshBasicMaterial instead of heavy PBR shaders.
 */

function clamp(v, lo = 0, hi = 1) {
  return v < lo ? lo : v > hi ? hi : v;
}

function getNormalizedDivisor(arr) {
  if (!arr) return 1;
  if (arr instanceof Int16Array) return 32767;
  if (arr instanceof Uint16Array) return 65535;
  if (arr instanceof Int8Array) return 127;
  if (arr instanceof Uint8Array) return 255;
  return 1;
}

/**
 * Unpacks any Three.js BufferAttribute or InterleavedBufferAttribute (including
 * KHR_mesh_quantization normalized Int16/Uint16 interleaved views in Three r128)
 * into a tight, flat Float32Array on CPU.
 */
export function extractNormalizedAttribute(attr, itemSize = 3) {
  if (!attr) return null;
  const count = attr.count;
  const out = new Float32Array(count * itemSize);
  const isInterleaved = Boolean(attr.isInterleavedBufferAttribute || (attr.data && typeof attr.data.stride === 'number'));
  const rawArr = isInterleaved ? attr.data.array : attr.array;
  const stride = isInterleaved ? attr.data.stride : (attr.itemSize || itemSize);
  const offset = isInterleaved ? (attr.offset || 0) : 0;
  const scale = attr.normalized ? (1 / getNormalizedDivisor(rawArr)) : 1;

  for (let i = 0; i < count; i++) {
    const srcBase = i * stride + offset;
    const dstBase = i * itemSize;
    for (let k = 0; k < itemSize; k++) {
      out[dstBase + k] = rawArr[srcBase + k] * scale;
    }
  }
  return out;
}

/**
 * Orients a raw GLB position/normal buffer from horizontal +X-forward into game space
 * (-Z forward, +Y up, centered horizontally in X/Z, resting at y = 0) and scales
 * uniformly so total Z length matches `targetLength`.
 */
export function orientAndNormalizeSuvCoords(positions, normals, { targetLength = 4.48, rawForwardAxis = '+x' } = {}) {
  const count = Math.floor(positions.length / 3);
  const outPos = new Float32Array(count * 3);
  const outNrm = normals ? new Float32Array(count * 3) : null;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < count; i++) {
    const rx = positions[i * 3];
    const ry = positions[i * 3 + 1];
    const rz = positions[i * 3 + 2];

    let gx = rx;
    const gy = ry;
    let gz = rz;
    if (rawForwardAxis === '+x') {
      gx = rz;
      gz = -rx;
    } else if (rawForwardAxis === '-x') {
      gx = -rz;
      gz = rx;
    } else if (rawForwardAxis === '+z') {
      gx = -rx;
      gz = -rz;
    }

    outPos[i * 3] = gx;
    outPos[i * 3 + 1] = gy;
    outPos[i * 3 + 2] = gz;

    if (gx < minX) minX = gx;
    if (gx > maxX) maxX = gx;
    if (gy < minY) minY = gy;
    if (gy > maxY) maxY = gy;
    if (gz < minZ) minZ = gz;
    if (gz > maxZ) maxZ = gz;

    if (outNrm && normals) {
      const rnx = normals[i * 3];
      const rny = normals[i * 3 + 1];
      const rnz = normals[i * 3 + 2];
      let gnx = rnx;
      const gny = rny;
      let gnz = rnz;
      if (rawForwardAxis === '+x') {
        gnx = rnz;
        gnz = -rnx;
      } else if (rawForwardAxis === '-x') {
        gnx = -rnz;
        gnz = rnx;
      } else if (rawForwardAxis === '+z') {
        gnx = -rnx;
        gnz = -rnz;
      }
      const len = Math.hypot(gnx, gny, gnz) || 1;
      outNrm[i * 3] = gnx / len;
      outNrm[i * 3 + 1] = gny / len;
      outNrm[i * 3 + 2] = gnz / len;
    }
  }

  const spanZ = Math.max(0.01, maxZ - minZ);
  const scale = targetLength / spanZ;
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;

  for (let i = 0; i < count; i++) {
    outPos[i * 3] = (outPos[i * 3] - cx) * scale;
    outPos[i * 3 + 1] = (outPos[i * 3 + 1] - minY) * scale;
    outPos[i * 3 + 2] = (outPos[i * 3 + 2] - cz) * scale;
  }

  return {
    positions: outPos,
    normals: outNrm,
    scale,
    bounds: {
      minX: (minX - cx) * scale,
      maxX: (maxX - cx) * scale,
      minY: 0,
      maxY: (maxY - minY) * scale,
      minZ: (minZ - cz) * scale,
      maxZ: (maxZ - cz) * scale,
    },
  };
}

/**
 * Detects the 4 wheel centers & radii from lowest tire contact clusters in normalized space.
 */
export function detectSuvWheelHubs(positions, bounds) {
  const count = Math.floor(positions.length / 3);
  const lenZ = bounds.maxZ - bounds.minZ;
  const maxYCut = bounds.minY + 0.36;
  const minXAbs = 0.52;

  const quads = {
    FL: { sx: 0, sz: 0, minZ: Infinity, maxZ: -Infinity, minY: Infinity, n: 0 },
    FR: { sx: 0, sz: 0, minZ: Infinity, maxZ: -Infinity, minY: Infinity, n: 0 },
    RL: { sx: 0, sz: 0, minZ: Infinity, maxZ: -Infinity, minY: Infinity, n: 0 },
    RR: { sx: 0, sz: 0, minZ: Infinity, maxZ: -Infinity, minY: Infinity, n: 0 },
  };

  for (let i = 0; i < count; i++) {
    const x = positions[i * 3];
    const y = positions[i * 3 + 1];
    const z = positions[i * 3 + 2];
    if (y > maxYCut || Math.abs(x) < minXAbs || Math.abs(z) < lenZ * 0.14) continue;
    const key = z < 0 ? (x < 0 ? 'FL' : 'FR') : (x < 0 ? 'RL' : 'RR');
    const q = quads[key];
    q.sx += x;
    q.sz += z;
    if (z < q.minZ) q.minZ = z;
    if (z > q.maxZ) q.maxZ = z;
    if (y < q.minY) q.minY = y;
    q.n++;
  }

  const frontZ = quads.FL.n + quads.FR.n > 0
    ? (quads.FL.sz + quads.FR.sz) / (quads.FL.n + quads.FR.n)
    : -lenZ * 0.305;
  const rearZ = quads.RL.n + quads.RR.n > 0
    ? (quads.RL.sz + quads.RR.sz) / (quads.RL.n + quads.RR.n)
    : lenZ * 0.305;

  const rEsts = [];
  for (const q of Object.values(quads)) {
    if (q.n >= 20 && Number.isFinite(q.maxZ - q.minZ)) {
      const chordHalf = (q.maxZ - q.minZ) * 0.5;
      // Tire patch up to maxYCut = 0.36 spans below center: derive radius conservatively
      const rFromChord = Math.hypot(chordHalf, 0.20);
      rEsts.push(clamp(rFromChord, 0.42, 0.52));
    }
  }
  const radius = rEsts.length
    ? rEsts.reduce((a, b) => a + b, 0) / rEsts.length
    : 0.46;

  const trackSum =
    (quads.FL.n ? Math.abs(quads.FL.sx / quads.FL.n) : 0.85) +
    (quads.FR.n ? Math.abs(quads.FR.sx / quads.FR.n) : 0.85) +
    (quads.RL.n ? Math.abs(quads.RL.sx / quads.RL.n) : 0.85) +
    (quads.RR.n ? Math.abs(quads.RR.sx / quads.RR.n) : 0.85);
  const trackX = clamp(trackSum * 0.25, 0.78, 1.02);

  return {
    frontZ,
    rearZ,
    radius,
    centerY: radius,
    trackX,
  };
}

/**
 * Returns true if a point sits inside one of the 4 fused wheel drums (excluding fender arch lips above wheel top).
 */
export function isPointInFusedWheel(x, y, z, hubs, padRadius = 1.02) {
  const ax = Math.abs(x);
  if (ax < hubs.trackX - 0.30) return false;
  const az = z < 0 ? hubs.frontZ : hubs.rearZ;
  const dist = Math.hypot(z - az, y - hubs.centerY);
  // Carve tire + rim strictly inside the wheel well while keeping upper fender arch skin intact
  return dist < hubs.radius * padRadius && y < hubs.centerY + hubs.radius * 0.92;
}

/**
 * Welds duplicate UV-split vertices in a spatial cell hash, repairs AI non-planar lumps via
 * dihedral-preserving Taubin smoothing, panel fairing (roof/hood/doors/belly), bilateral X symmetry,
 * and recomputes clean smooth vertex normals on the CPU.
 */
export function repairSuvGeometryBuffers(positions, indices, hubs, { iterations = 3, symmetryStrength = 0.40 } = {}) {
  const vCount = Math.floor(positions.length / 3);
  const repaired = new Float32Array(positions);

  // 1. Spatial weld map (1.6mm cell tolerance bridges split UV island seams cleanly)
  const invCell = 625;
  const cellMap = new Map();
  const vToRep = new Int32Array(vCount);
  const repVerts = []; // lists of original vertex indices belonging to each welded rep
  const repPos = [];   // [x, y, z] per unique spatial vertex

  for (let i = 0; i < vCount; i++) {
    const x = repaired[i * 3];
    const y = repaired[i * 3 + 1];
    const z = repaired[i * 3 + 2];
    const key = `${Math.round(x * invCell)}_${Math.round(y * invCell)}_${Math.round(z * invCell)}`;
    let r = cellMap.get(key);
    if (r === undefined) {
      r = repVerts.length;
      cellMap.set(key, r);
      repVerts.push([i]);
      repPos.push(x, y, z);
    } else {
      repVerts[r].push(i);
    }
    vToRep[i] = r;
  }

  const uCount = repVerts.length;
  const uPos = new Float32Array(repPos);

  // 2. Build unique undirected edge adjacency on welded graph
  const neighbors = Array.from({ length: uCount }, () => []);
  const edgeSet = new Set();
  const triCount = Math.floor(indices.length / 3);
  for (let t = 0; t < triCount; t++) {
    const a = vToRep[indices[t * 3]];
    const b = vToRep[indices[t * 3 + 1]];
    const c = vToRep[indices[t * 3 + 2]];
    const pairs = [[a, b], [b, c], [c, a]];
    for (let k = 0; k < 3; k++) {
      const p0 = pairs[k][0];
      const p1 = pairs[k][1];
      if (p0 === p1) continue;
      const lo = p0 < p1 ? p0 : p1;
      const hi = p0 < p1 ? p1 : p0;
      const ek = lo * uCount + hi;
      if (!edgeSet.has(ek)) {
        edgeSet.add(ek);
        neighbors[lo].push(hi);
        neighbors[hi].push(lo);
      }
    }
  }

  // Classify each welded vertex panel weight so creases/rack stay crisp while panels iron flat
  const getSmoothWeight = (u) => {
    const x = uPos[u * 3];
    const y = uPos[u * 3 + 1];
    const z = uPos[u * 3 + 2];
    if (hubs && isPointInFusedWheel(x, y, z, hubs, 1.05)) return 0; // Don't pull wheel-arch rim inward
    if (y > 2.13) return 0.18; // Preserve crisp roof-rack rails
    if (z < -2.04) return 0.15; // Preserve bullbar / front grille crispness
    return 1.0;
  };

  // 3. Curvature-clamped shrink-free Taubin smoothing pass on CPU
  const scratch = new Float32Array(uPos.length);
  const lapPass = (factor) => {
    scratch.set(uPos);
    for (let u = 0; u < uCount; u++) {
      const nbrs = neighbors[u];
      if (nbrs.length < 2) continue;
      const w = getSmoothWeight(u);
      if (w <= 0) continue;

      const ux = uPos[u * 3];
      const uy = uPos[u * 3 + 1];
      const uz = uPos[u * 3 + 2];
      let ax = 0;
      let ay = 0;
      let az = 0;
      let wSum = 0;

      for (let j = 0; j < nbrs.length; j++) {
        const nb = nbrs[j];
        const dx = uPos[nb * 3] - ux;
        const dy = uPos[nb * 3 + 1] - uy;
        const dz = uPos[nb * 3 + 2] - uz;
        const d = Math.hypot(dx, dy, dz);
        if (d < 1e-6 || d > 0.16) continue;
        const nw = 1 / (d + 0.01);
        ax += dx * nw;
        ay += dy * nw;
        az += dz * nw;
        wSum += nw;
      }
      if (wSum > 0) {
        const s = factor * w;
        scratch[u * 3] = ux + clamp((ax / wSum) * s, -0.025, 0.025);
        scratch[u * 3 + 1] = uy + clamp((ay / wSum) * s, -0.025, 0.025);
        scratch[u * 3 + 2] = uz + clamp((az / wSum) * s, -0.025, 0.025);
      }
    }
    uPos.set(scratch);
  };

  for (let it = 0; it < iterations; it++) {
    lapPass(0.38);
    lapPass(-0.34);
  }

  // 4. Targeted automotive planar & undercarriage fairing
  for (let u = 0; u < uCount; u++) {
    let x = uPos[u * 3];
    let y = uPos[u * 3 + 1];
    let z = uPos[u * 3 + 2];

    // Undercarriage belly cleanup between front & rear axles (prevents drooping AI underside mesh)
    if (hubs && Math.abs(z) < Math.abs(hubs.frontZ) - hubs.radius * 0.85 && Math.abs(x) < 0.72 && y < 0.42) {
      y = Math.max(y, 0.41);
    }

    // Main roof sheet fairing (level bumpy dips inside main roof deck below rack rails)
    if (z > -0.25 && z < 1.80 && Math.abs(x) < 0.66 && y > 2.02 && y < 2.13) {
      const targetRoofY = 2.075 - Math.abs(x) * 0.015;
      y = y * 0.55 + targetRoofY * 0.45;
    }

    // Flat central bonnet fairing (levels wavy AI hood center while retaining sculpted edges)
    if (z > -1.78 && z < -0.78 && Math.abs(x) < 0.56 && y > 1.44 && y < 1.59) {
      const nbrs = neighbors[u];
      if (nbrs.length >= 3) {
        let sumY = 0;
        for (let j = 0; j < nbrs.length; j++) sumY += uPos[nbrs[j] * 3 + 1];
        const avgY = sumY / nbrs.length;
        y = y * 0.45 + avgY * 0.55;
      }
    }

    uPos[u * 3] = x;
    uPos[u * 3 + 1] = y;
    uPos[u * 3 + 2] = z;
  }

  // 5. Bilateral X-symmetry regularization (balances slight AI left/right asymmetry)
  if (symmetryStrength > 0) {
    const symCell = 45; // ~2.2cm spatial mirror lookup
    const symMap = new Map();
    for (let u = 0; u < uCount; u++) {
      const key = `${Math.round(uPos[u * 3] * symCell)}_${Math.round(uPos[u * 3 + 1] * symCell)}_${Math.round(uPos[u * 3 + 2] * symCell)}`;
      if (!symMap.has(key)) symMap.set(key, u);
    }
    const symCopy = new Float32Array(uPos);
    for (let u = 0; u < uCount; u++) {
      const x = uPos[u * 3];
      if (Math.abs(x) < 0.04) {
        symCopy[u * 3] = x * (1 - symmetryStrength);
        continue;
      }
      const y = uPos[u * 3 + 1];
      const z = uPos[u * 3 + 2];
      const mKey = `${Math.round(-x * symCell)}_${Math.round(y * symCell)}_${Math.round(z * symCell)}`;
      const m = symMap.get(mKey);
      if (m !== undefined && m !== u) {
        const mx = -uPos[m * 3];
        const my = uPos[m * 3 + 1];
        const mz = uPos[m * 3 + 2];
        if (Math.hypot(mx - x, my - y, mz - z) < 0.045) {
          symCopy[u * 3] = x + (mx - x) * symmetryStrength;
          symCopy[u * 3 + 1] = y + (my - y) * symmetryStrength;
          symCopy[u * 3 + 2] = z + (mz - z) * symmetryStrength;
        }
      }
    }
    uPos.set(symCopy);
  }

  // Write repaired coordinates back to all original (UV-split) vertices
  for (let u = 0; u < uCount; u++) {
    const x = uPos[u * 3];
    const y = uPos[u * 3 + 1];
    const z = uPos[u * 3 + 2];
    const list = repVerts[u];
    for (let k = 0; k < list.length; k++) {
      const vi = list[k];
      repaired[vi * 3] = x;
      repaired[vi * 3 + 1] = y;
      repaired[vi * 3 + 2] = z;
    }
  }

  // 6. Compute welded area-weighted smooth vertex normals on CPU
  const uNrm = new Float32Array(uCount * 3);
  for (let t = 0; t < triCount; t++) {
    const ia = indices[t * 3];
    const ib = indices[t * 3 + 1];
    const ic = indices[t * 3 + 2];
    const ax = repaired[ia * 3];
    const ay = repaired[ia * 3 + 1];
    const az = repaired[ia * 3 + 2];
    const bx = repaired[ib * 3];
    const by = repaired[ib * 3 + 1];
    const bz = repaired[ib * 3 + 2];
    const cx = repaired[ic * 3];
    const cy = repaired[ic * 3 + 1];
    const cz = repaired[ic * 3 + 2];

    const abx = bx - ax;
    const aby = by - ay;
    const abz = bz - az;
    const acx = cx - ax;
    const acy = cy - ay;
    const acz = cz - az;

    // Cross product magnitude = 2 * area (naturally weights larger faces smoothly!)
    const fnx = aby * acz - abz * acy;
    const fny = abz * acx - abx * acz;
    const fnz = abx * acy - aby * acx;

    const ra = vToRep[ia];
    const rb = vToRep[ib];
    const rc = vToRep[ic];
    uNrm[ra * 3] += fnx;
    uNrm[ra * 3 + 1] += fny;
    uNrm[ra * 3 + 2] += fnz;
    uNrm[rb * 3] += fnx;
    uNrm[rb * 3 + 1] += fny;
    uNrm[rb * 3 + 2] += fnz;
    uNrm[rc * 3] += fnx;
    uNrm[rc * 3 + 1] += fny;
    uNrm[rc * 3 + 2] += fnz;
  }

  const outNormals = new Float32Array(vCount * 3);
  for (let u = 0; u < uCount; u++) {
    const nx = uNrm[u * 3];
    const ny = uNrm[u * 3 + 1];
    const nz = uNrm[u * 3 + 2];
    const len = Math.hypot(nx, ny, nz) || 1;
    const sx = nx / len;
    const sy = ny / len;
    const sz = nz / len;
    const list = repVerts[u];
    for (let k = 0; k < list.length; k++) {
      const vi = list[k];
      outNormals[vi * 3] = sx;
      outNormals[vi * 3 + 1] = sy;
      outNormals[vi * 3 + 2] = sz;
    }
  }

  return {
    positions: repaired,
    normals: outNormals,
    weldedVertexCount: uCount,
  };
}

/**
 * Classifies one triangle into functional part buckets using hybrid 3D bounds + normal + texture RGB:
 *   'strip'     -> fused static wheels removed so live spinning/steering 4x4 wheels take over
 *   'glass'     -> windshield, side door/quarter glass, rear hatch window (made transparent)
 *   'headlight' -> front luminous headlamp lenses
 *   'taillight' -> rear crimson LED tail lamps
 *   'trim'      -> bullbar, bumpers, wheel flares, grille, roof rack, rocker cladding
 *   'paint'     -> metallic painted body panels (customizable in Garage Paint tab)
 */
export function classifySuvTriangle({ cx, cy, cz, nx, ny, nz, rgb, hubs }) {
  // 1. Strip fused wheel triangles strictly inside the wheel drums
  if (hubs && isPointInFusedWheel(cx, cy, cz, hubs, 1.03)) {
    return 'strip';
  }

  const r = rgb ? rgb[0] : 85;
  const g = rgb ? rgb[1] : 95;
  const b = rgb ? rgb[2] : 82;
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const sat = maxC > 0 ? (maxC - minC) / maxC : 0;

  // 2. Front headlight lenses (forward nose, mid-height, left/right outboard, bright neutral-warm)
  if (cz < -1.86 && cy > 0.85 && cy < 1.38 && Math.abs(cx) > 0.52 && lum > 0.58 && nz < -0.35) {
    return 'headlight';
  }

  // 3. Rear crimson taillights (tailgate outer flanks, vivid red dominance)
  if (cz > 1.85 && cy > 0.88 && cy < 1.56 && Math.abs(cx) > 0.58 && r > 120 && r > g * 1.45 && r > b * 1.45) {
    return 'taillight';
  }

  // 4. Translucent window greenhouse (windshield, side windows, rear cargo & hatch glass)
  //    Never catch lower body, roof rack (>2.02), or silver pillar vents/trim
  const inGreenhouseY = cy > 1.43 && cy < 2.00;
  const isLightGlassTint = lum >= 0.54 && sat < 0.24 && (g + b) * 0.5 >= r * 0.96;
  if (inGreenhouseY && isLightGlassTint) {
    const isWindshield = cz > -0.90 && cz < -0.22 && Math.abs(cx) < 0.72 && nz < -0.32 && ny > 0.22;
    const isSideGlass = cz >= -0.22 && cz <= 1.82 && Math.abs(nx) > 0.72 && Math.abs(cx) > 0.56;
    const isRearGlass = cz > 1.84 && cy > 1.48 && Math.abs(cx) < 0.62 && nz > 0.62;
    if (isWindshield || isSideGlass || isRearGlass) {
      return 'glass';
    }
  }

  // 4b. Strip coarse internal GLB cabin blobs (baked steering arch/dash/cowl/seats inside greenhouse)
  //     Preserves hood (cz < -0.64), steep windshield/roof, outer doors/pillars (|cx| >= 0.68), and floor (cy <= 0.68)
  const windshieldPlaneY = Math.min(1.90, 1.48 + (cz + 0.70) * 1.15);
  if (Math.abs(cx) < 0.68 && cz >= -0.64 && cz < 1.58 && cy > 0.68 && cy < windshieldPlaneY) {
    return 'strip';
  }

  // 5. Trim / Bullbar / Roof rack / Bumpers / Fender arches / Underbody / Dark grille
  if (
    cy > 2.12 || // roof rack rails & light pod
    cy < 0.72 || // rockers, chassis, lower mud flaps, front/rear diffusers
    cz < -2.06 || // front tubular bullbar & lower bumper nose
    (cz < -1.94 && Math.abs(cx) < 0.54 && cy < 1.38) || // central dark front grille mesh
    lum < 0.21 // matte dark plastic wheel flares, pillars, handles, mirrors
  ) {
    return 'trim';
  }

  // 6. Painted metallic bodywork
  return 'paint';
}

function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/**
 * Computes studio-baked CPU vertex color [r, g, b] (linear 0..1 RGB) combining:
 *   - Sampled texture albedo (or neutral scalar AO = 1 for repaintable `paint` bucket)
 *   - Directional alpine key sun + warm rim + cool sky hemisphere
 *   - Ground contact AO & panel bevel normal shading
 * Running this once on the CPU allows GPU materials to use ultra-fast MeshLambertMaterial
 * with zero per-pixel PBR/normal-map/env-map fragment calculations.
 */
export function computeCpuBakedVertexRgb({ nx, ny, nz, y, bounds, rawRgb, ormRgb, mode = 'trim' }) {
  const minY = bounds ? bounds.minY : 0;
  const maxY = bounds ? bounds.maxY : 2.28;
  const hNorm = clamp((y - minY) / Math.max(0.1, maxY - minY));

  // Studio key directional irradiance + cool overhead hemisphere + ground bounce AO
  const keyDot = clamp((-nx * 0.52 + ny * 0.72 - nz * 0.46) * 0.5 + 0.5);
  const skyFill = clamp(0.45 + ny * 0.35 + hNorm * 0.28);
  const groundAo = 0.62 + 0.38 * clamp((hNorm - 0.14) / 0.55);
  const ormAo = ormRgb ? 0.68 + 0.32 * (ormRgb[0] / 255) : 1.0;
  const metallicGlint = ormRgb && ormRgb[2] > 140 ? 1.0 + Math.pow(keyDot, 3) * 0.28 : 1.0;

  const shade = clamp((0.72 + keyDot * 0.24 + skyFill * 0.16) * groundAo * ormAo * metallicGlint, 0.50, 1.24);

  if (mode === 'paint') {
    // Paint mesh keeps vertex color achromatic so Garage paint swatches multiply cleanly!
    const scalar = clamp(shade, 0.66, 1.14);
    return [scalar, scalar, scalar];
  }

  const baseR = srgbToLinear((rawRgb ? rawRgb[0] : 40) / 255);
  const baseG = srgbToLinear((rawRgb ? rawRgb[1] : 44) / 255);
  const baseB = srgbToLinear((rawRgb ? rawRgb[2] : 48) / 255);
  // Gently lift ultra-dark trim so bullbar, grille & arch details read clearly in ACESFilmic
  const lift = 0.018 * (1 - clamp((baseR + baseG + baseB) / 3));
  return [
    clamp((baseR + lift) * shade, 0, 1),
    clamp((baseG + lift) * shade, 0, 1),
    clamp((baseB + lift) * shade, 0, 1),
  ];
}
