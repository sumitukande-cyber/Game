/**
 * BGMI / Free Fire-style Mobile Terrain Optimizations (Three.js r128 compatible):
 *
 *  1. Seamless Tiled / Chunked Terrain Mesh (`createChunkedTerrain`)
 *     - Splits a monolithic (N x N) heightfield into (tiles x tiles) seamless square meshes
 *       sharing exact border vertices, UVs, UV2s, vertex colors, and precomputed vertex normals
 *       (zero cracks, zero T-junctions, 100% identical to `PlaneGeometry` winding).
 *     - Each tile carries a precomputed bounding Sphere so tiles behind the camera or past
 *       the fog cutoff are completely skipped via frustum + distance culling before draw.
 *
 *  2. Zero-Cost Baked Tree Canopy Shadows & Ground Contact AO (`bakeTreeShadowAOIntoGrid`)
 *     - Stamps soft directional sun-aligned tree canopy shadows + trunk contact AO directly
 *       into the terrain heightfield vertex-color buffer once at level load.
 *     - Gives rich dappled forest floor depth on Android/mobile even with real-time shadow
 *       maps disabled — 0.00 ms runtime GPU cost, 0 extra textures, 0 extra draw calls.
 */
import * as THREE from 'three';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Pure math helper: compute a directional ground shadow + contact AO factor [minShade..1.0]
 * on a heightfield grid from an array of tree descriptors ({ x, z, s, sW, sy, sH }).
 * Modifies `colorArray` (RGB floats, length (N+1)*(N+1)*3) in place and returns the count
 * of vertices darkened. Works identically in Node.js unit tests and browser runtime.
 */
export function bakeTreeShadowAOIntoGrid(
  colorArray,
  {
    N,
    S,
    trees = [],
    sunDir = { x: -0.88, y: 0.37, z: -0.47 },
    baseShadowRadius = 3.6,
    shadowStrength = 0.34,
    contactRadius = 1.65,
    contactStrength = 0.24,
    minFactor = 0.42,
  } = {}
) {
  const verts = (N + 1) * (N + 1);
  if (!colorArray || colorArray.length < verts * 3 || !trees.length || !(N > 0) || !(S > 0)) {
    return 0;
  }

  // Normalize horizontal sun direction to project canopy shadows away from the sun
  const sx = Number(sunDir.x) || 0;
  const sz = Number(sunDir.z) || 0;
  const sLen = Math.hypot(sx, sz) || 1;
  const castDx = -sx / sLen;
  const castDz = -sz / sLen;
  const sunElev = clamp(Number(sunDir.y) || 0.45, 0.24, 0.92);
  const castDistScale = clamp(1.0 / Math.max(0.42, sunElev), 0.7, 1.9);

  const cell = S / N;
  const halfS = S * 0.5;
  const shadeBuf = new Float32Array(verts);
  shadeBuf.fill(1.0);

  for (let t = 0; t < trees.length; t++) {
    const tr = trees[t];
    if (!tr || !Number.isFinite(tr.x) || !Number.isFinite(tr.z)) continue;
    const scaleW = clamp(Number(tr.sW ?? tr.s ?? 1.0), 0.45, 2.4);
    const scaleH = clamp(Number(tr.sH ?? tr.sy ?? tr.s ?? 1.0), 0.45, 2.4);

    // 1. Soft trunk contact AO right under the tree base
    const aoR = Math.max(cell * 0.9, contactRadius * scaleW);
    const aoR2 = aoR * aoR;
    const cx0 = clamp(Math.floor((tr.x - aoR + halfS) / cell), 0, N);
    const cx1 = clamp(Math.ceil((tr.x + aoR + halfS) / cell), 0, N);
    const cz0 = clamp(Math.floor((tr.z - aoR + halfS) / cell), 0, N);
    const cz1 = clamp(Math.ceil((tr.z + aoR + halfS) / cell), 0, N);
    for (let j = cz0; j <= cz1; j++) {
      const vz = j * cell - halfS;
      const dz = vz - tr.z;
      const dz2 = dz * dz;
      const row = j * (N + 1);
      for (let i = cx0; i <= cx1; i++) {
        const vx = i * cell - halfS;
        const dx = vx - tr.x;
        const d2 = dx * dx + dz2;
        if (d2 < aoR2) {
          const w = 1 - Math.sqrt(d2) / aoR;
          const f = 1 - contactStrength * w * w;
          const idx = row + i;
          if (f < shadeBuf[idx]) shadeBuf[idx] = f;
        }
      }
    }

    // 2. Soft sun-offset canopy shadow patch behind the tree
    const shDist = Math.min(9.5, 2.2 * scaleH * castDistScale);
    const shX = tr.x + castDx * shDist;
    const shZ = tr.z + castDz * shDist;
    const shR = Math.max(cell * 1.15, baseShadowRadius * scaleW * (0.85 + 0.15 * scaleH));
    const shR2 = shR * shR;
    const sx0 = clamp(Math.floor((shX - shR + halfS) / cell), 0, N);
    const sx1 = clamp(Math.ceil((shX + shR + halfS) / cell), 0, N);
    const sz0 = clamp(Math.floor((shZ - shR + halfS) / cell), 0, N);
    const sz1 = clamp(Math.ceil((shZ + shR + halfS) / cell), 0, N);
    for (let j = sz0; j <= sz1; j++) {
      const vz = j * cell - halfS;
      const dz = vz - shZ;
      const dz2 = dz * dz;
      const row = j * (N + 1);
      for (let i = sx0; i <= sx1; i++) {
        const vx = i * cell - halfS;
        const dx = vx - shX;
        const d2 = dx * dx + dz2;
        if (d2 < shR2) {
          const w = 1 - Math.sqrt(d2) / shR;
          const f = 1 - shadowStrength * w * w;
          const idx = row + i;
          // Multiply softly so overlapping forest canopy pools deeper shade without clipping black
          const next = shadeBuf[idx] * (0.58 + 0.42 * f);
          shadeBuf[idx] = Math.min(shadeBuf[idx], Math.max(minFactor, next));
        }
      }
    }
  }

  let modified = 0;
  for (let i = 0; i < verts; i++) {
    const f = Math.max(minFactor, shadeBuf[i]);
    if (f < 0.999) {
      const o = i * 3;
      // Slight cool blue-green shift in canopy shadow for natural sunlit alpine contrast
      colorArray[o] *= f * 0.96 + 0.04 * f;
      colorArray[o + 1] *= f * 0.99 + 0.01 * f;
      colorArray[o + 2] *= Math.min(1.0, f * 1.05);
      modified++;
    }
  }
  return modified;
}

/**
 * Pure zero-cost helper that bakes soft radial ground contact shadows under shrubs
 * and rocks directly into the terrain vertex-color buffer.
 */
export function bakeContactAOIntoGrid(
  colorArray,
  {
    N,
    S,
    items = [],
    baseRadius = 1.8,
    strength = 0.28,
    minFactor = 0.46,
  } = {}
) {
  const verts = (N + 1) * (N + 1);
  if (!colorArray || colorArray.length < verts * 3 || !items.length || !(N > 0) || !(S > 0)) {
    return 0;
  }
  const cell = S / N;
  const halfS = S * 0.5;
  const shadeBuf = new Float32Array(verts);
  shadeBuf.fill(1.0);
  for (let t = 0; t < items.length; t++) {
    const it = items[t];
    if (!it || !Number.isFinite(it.x) || !Number.isFinite(it.z)) continue;
    const scaleW = clamp(Number(it.sW ?? it.s ?? 1.0), 0.4, 2.6);
    const r = Math.max(cell * 0.78, baseRadius * scaleW);
    const r2 = r * r;
    const x0 = clamp(Math.floor((it.x - r + halfS) / cell), 0, N);
    const x1 = clamp(Math.ceil((it.x + r + halfS) / cell), 0, N);
    const z0 = clamp(Math.floor((it.z - r + halfS) / cell), 0, N);
    const z1 = clamp(Math.ceil((it.z + r + halfS) / cell), 0, N);
    for (let j = z0; j <= z1; j++) {
      const dz = j * cell - halfS - it.z;
      const dz2 = dz * dz;
      const row = j * (N + 1);
      for (let i = x0; i <= x1; i++) {
        const dx = i * cell - halfS - it.x;
        const d2 = dx * dx + dz2;
        if (d2 < r2) {
          const w = 1 - Math.sqrt(d2) / r;
          const f = 1 - strength * w * w;
          const idx = row + i;
          if (f < shadeBuf[idx]) shadeBuf[idx] = f;
        }
      }
    }
  }
  let modified = 0;
  for (let i = 0; i < verts; i++) {
    const f = Math.max(minFactor, shadeBuf[i]);
    if (f < 0.999) {
      const o = i * 3;
      colorArray[o] *= f * 0.97;
      colorArray[o + 1] *= f;
      colorArray[o + 2] *= Math.min(1.0, f * 1.03);
      modified++;
    }
  }
  return modified;
}

/**
 * Pure partitioning helper computing exact index ranges for seamless (tiles x tiles)
 * grid chunks covering a (0..N) heightfield without gaps or T-junctions.
 */
export function computeTerrainTileBounds(N, tiles = 6) {
  const safeTiles = Math.max(1, Math.min(N, Math.round(tiles)));
  const out = [];
  for (let tj = 0; tj < safeTiles; tj++) {
    const j0 = Math.floor((tj * N) / safeTiles);
    const j1 = Math.floor(((tj + 1) * N) / safeTiles);
    for (let ti = 0; ti < safeTiles; ti++) {
      const i0 = Math.floor((ti * N) / safeTiles);
      const i1 = Math.floor(((ti + 1) * N) / safeTiles);
      if (i1 > i0 && j1 > j0) {
        out.push({ ti, tj, i0, i1, j0, j1 });
      }
    }
  }
  return out;
}

/**
 * Split a prepared PlaneGeometry-derived terrain geometry (rotated -PI/2 around X,
 * with position, normal, uv, uv2, color attributes computed for the FULL grid)
 * into seamless, individually frustum-culled tile meshes.
 *
 * Returns { group, tiles, update(cam, frustum, maxDist), applyBakedColors(fullColorArr) }.
 */
export function createChunkedTerrain(
  parent,
  fullGeo,
  material,
  { N, S, tiles = 6, receiveShadow = true, maxDist = 480 } = {}
) {
  const group = new THREE.Group();
  group.name = 'chunked_terrain';
  group.matrixAutoUpdate = false;
  parent.add(group);

  const srcPos = fullGeo.attributes.position.array;
  const srcNrm = fullGeo.attributes.normal.array;
  const srcUv = fullGeo.attributes.uv.array;
  const srcUv2 = fullGeo.attributes.uv2 ? fullGeo.attributes.uv2.array : srcUv;
  const srcCol = fullGeo.attributes.color.array;
  const stride = N + 1;

  const bounds = computeTerrainTileBounds(N, tiles);
  const tileEntries = [];

  for (let t = 0; t < bounds.length; t++) {
    const b = bounds[t];
    const w = b.i1 - b.i0 + 1;
    const h = b.j1 - b.j0 + 1;
    const vCount = w * h;

    const pos = new Float32Array(vCount * 3);
    const nrm = new Float32Array(vCount * 3);
    const uv = new Float32Array(vCount * 2);
    const uv2 = new Float32Array(vCount * 2);
    const col = new Float32Array(vCount * 3);
    const globalIdx = new Uint32Array(vCount);

    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

    let vi = 0;
    for (let j = b.j0; j <= b.j1; j++) {
      const rowOff = j * stride;
      for (let i = b.i0; i <= b.i1; i++) {
        const gi = rowOff + i;
        globalIdx[vi] = gi;
        const g3 = gi * 3;
        const g2 = gi * 2;
        const v3 = vi * 3;
        const v2 = vi * 2;

        const x = srcPos[g3];
        const y = srcPos[g3 + 1];
        const z = srcPos[g3 + 2];
        pos[v3] = x;
        pos[v3 + 1] = y;
        pos[v3 + 2] = z;

        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (z < minZ) minZ = z;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
        if (z > maxZ) maxZ = z;

        nrm[v3] = srcNrm[g3];
        nrm[v3 + 1] = srcNrm[g3 + 1];
        nrm[v3 + 2] = srcNrm[g3 + 2];

        uv[v2] = srcUv[g2];
        uv[v2 + 1] = srcUv[g2 + 1];
        uv2[v2] = srcUv2[g2];
        uv2[v2 + 1] = srcUv2[g2 + 1];

        col[v3] = srcCol[g3];
        col[v3 + 1] = srcCol[g3 + 1];
        col[v3 + 2] = srcCol[g3 + 2];

        vi++;
      }
    }

    const qCount = (w - 1) * (h - 1);
    const indices = vCount > 65535 ? new Uint32Array(qCount * 6) : new Uint16Array(qCount * 6);
    let ii = 0;
    for (let j = 0; j < h - 1; j++) {
      for (let i = 0; i < w - 1; i++) {
        // Exact same diagonal & CCW upward winding as Three.js PlaneGeometry rotated -PI/2 around X
        const a = j * w + i;
        const b1 = a + 1;
        const c = (j + 1) * w + i;
        const d = c + 1;
        indices[ii++] = a;
        indices[ii++] = c;
        indices[ii++] = b1;
        indices[ii++] = c;
        indices[ii++] = d;
        indices[ii++] = b1;
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('uv2', new THREE.BufferAttribute(uv2, 2));
    const colAttr = new THREE.BufferAttribute(col, 3);
    geo.setAttribute('color', colAttr);
    geo.setIndex(new THREE.BufferAttribute(indices, 1));

    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    const radius = Math.hypot(maxX - cx, maxY - cy, maxZ - cz) + 4.0;
    const sphere = new THREE.Sphere(new THREE.Vector3(cx, cy, cz), radius);
    geo.boundingSphere = sphere.clone();
    geo.boundingBox = new THREE.Box3(
      new THREE.Vector3(minX, minY, minZ),
      new THREE.Vector3(maxX, maxY, maxZ)
    );

    const mesh = new THREE.Mesh(geo, material);
    mesh.receiveShadow = receiveShadow;
    mesh.castShadow = false;
    mesh.matrixAutoUpdate = false;
    mesh.frustumCulled = false; // managed explicitly via cached bounding sphere in update()
    group.add(mesh);

    tileEntries.push({
      mesh,
      sphere,
      cx,
      cz,
      halfDiag: Math.hypot(maxX - cx, maxZ - cz),
      colAttr,
      globalIdx,
    });
  }

  // Free the monolithic source geometry now that all tiles own their compact buffers
  fullGeo.dispose();

  function applyBakedColors(fullColorArr) {
    if (!fullColorArr) return;
    for (let t = 0; t < tileEntries.length; t++) {
      const te = tileEntries[t];
      const dst = te.colAttr.array;
      const gIdx = te.globalIdx;
      for (let vi = 0; vi < gIdx.length; vi++) {
        const g3 = gIdx[vi] * 3;
        const v3 = vi * 3;
        dst[v3] = fullColorArr[g3];
        dst[v3 + 1] = fullColorArr[g3 + 1];
        dst[v3 + 2] = fullColorArr[g3 + 2];
      }
      te.colAttr.needsUpdate = true;
    }
  }

  function update(cam, frustum, limitDist = maxDist) {
    if (tileEntries.length <= 1) return;
    const camX = cam.position.x;
    const camZ = cam.position.z;
    for (let t = 0; t < tileEntries.length; t++) {
      const te = tileEntries[t];
      const dx = te.cx - camX;
      const dz = te.cz - camZ;
      const edgeDist = Math.hypot(dx, dz) - te.halfDiag;
      const vis = edgeDist <= limitDist && frustum.intersectsSphere(te.sphere);
      if (te.mesh.visible !== vis) te.mesh.visible = vis;
    }
  }

  return {
    group,
    tiles: tileEntries,
    applyBakedColors,
    update,
    bounds: { S, N, count: tileEntries.length },
  };
}
