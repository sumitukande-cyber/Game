/**
 * Motorola G57 Power (Snapdragon 6s Gen 4 / Adreno TBDR) 20x Still Grass Field System.
 *
 * Engineered specifically for Adreno Tile-Based Deferred Rendering (TBDR):
 *  - ZERO `alphaTest` / ZERO `discard` shaders (solid tapered 3D blade tufts keep Early-Z / LRZ 100% active)
 *  - 20x world grass density (~190,000–225,000+ tufts everywhere off-road & above water)
 *  - Compulsory multi-point terrain slope sampling & root embedding so ZERO blades ever float
 *  - Compact 2x2 species atlas UV mapping (meadow, broadleaf, drygolden, seedhead) in ONE draw call per chunk
 *  - Dual-tier static chunk streaming (full 20x near tufts + sparse wider mid-range carpet)
 *  - 100% still (zero vertex wind animation)
 */
import * as THREE from 'three';
import { fbm2D } from './noise.js';

// Inset UVs within each 2x2 atlas quadrant to prevent mipmap/linear bleed across species
const QUAD_UV = [
  [0.03, 0.47, 0.53, 0.97], // 0: meadow    (TL)
  [0.53, 0.97, 0.53, 0.97], // 1: broadleaf (TR)
  [0.03, 0.47, 0.03, 0.47], // 2: drygolden (BL)
  [0.53, 0.97, 0.03, 0.47], // 3: seedhead  (BR)
];

// Subtle natural sunlit daylight tinting per species (bright emerald & golden tips blending smoothly with ground)
const SPECIES_TINT = [
  [0.92, 1.12, 0.80], // meadow
  [0.84, 1.05, 0.76], // broadleaf
  [1.16, 1.04, 0.66], // drygolden
  [1.00, 1.06, 0.78], // seedhead
];

// 4 slender, outward-fanning natural grass blades per tuft:
// [yawRad, widthMult, heightMult, leanOut, offsetR, offsetAngle]
const BLADE_LAYOUT = [
  [0.25, 0.85, 0.92, 0.34, 0.24, 0.20],
  [1.82, 0.78, 0.84, 0.38, 0.28, 1.75],
  [3.38, 0.88, 1.10, 0.30, 0.22, 3.30],
  [4.95, 0.76, 0.78, 0.42, 0.30, 4.85],
];

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Sample center + 4 footprint edges so every single tuft sits strictly anchored
 * into steep slopes, ditches, road shoulders, and riverbanks with zero floating bases.
 */
export function computeTuftGroundAnchor(x, z, radius, hAt, embed = 0.055) {
  const r = Math.max(0.22, radius);
  const hC = hAt(x, z);
  const hE = hAt(x + r, z);
  const hW = hAt(x - r, z);
  const hN = hAt(x, z - r);
  const hS = hAt(x, z + r);
  const minH = Math.min(hC, hE, hW, hN, hS);
  const maxH = Math.max(hC, hE, hW, hN, hS);
  const slopeDrop = maxH - minH;
  const y = minH - embed - Math.min(0.20, slopeDrop * 0.24);

  // Correct right-handed Three.js terrain normal: (hW - hE, 2*r, hN - hS)
  const nx = hW - hE;
  const ny = 2 * r;
  const nz = hN - hS;
  const nLen = Math.hypot(nx, ny, nz) || 1;
  return {
    y,
    minH,
    maxH,
    nx: nx / nLen,
    ny: ny / nLen,
    nz: nz / nLen,
  };
}

/**
 * Generate raw typed-array chunk geometry data (testable in Node without WebGL).
 * Returns { positions, normals, uvs, colorsU8, indices, vertCount, triCount, minY, maxY }.
 */
export function buildGrassChunkBuffers(tufts, hAt, { widthScale = 1.0, heightScale = 1.0, embed = 0.055, stride = 1 } = {}) {
  const count = Math.min(5200, Math.ceil(tufts.length / stride));
  const vertsPerTuft = BLADE_LAYOUT.length * 3; // 12 verts
  const trisPerTuft = BLADE_LAYOUT.length; // 4 tris
  const vertCount = count * vertsPerTuft;
  const idxCount = count * trisPerTuft * 3;

  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const colorsU8 = new Uint8Array(vertCount * 3);
  const indices = new Uint16Array(idxCount);

  let vCursor = 0;
  let iCursor = 0;
  let minY = Infinity;
  let maxY = -Infinity;

  for (let ti = 0, added = 0; ti < tufts.length && added < count; ti += stride, added++) {
    const t = tufts[ti];
    const wBase = t.w * widthScale;
    const hBase = t.h * heightScale;
    const anchor = computeTuftGroundAnchor(t.x, t.z, wBase * 0.78, hAt, embed);

    // Align up vector tightly to slope normal (86% slope-hugging)
    const tx = anchor.nx * 0.86;
    const ty = anchor.ny * 0.86 + 0.14;
    const tz = anchor.nz * 0.86;
    const tl = Math.hypot(tx, ty, tz) || 1;
    const ux = tx / tl;
    const uy = ty / tl;
    const uz = tz / tl;

    // Build orthonormal tangent basis from ground-aligned up vector
    let bx = uy;
    let by = -ux;
    let bz = 0;
    const bl = Math.hypot(bx, by, bz) || 1;
    bx /= bl;
    by /= bl;
    const fx = by * uz - bz * uy;
    const fy = bz * ux - bx * uz;
    const fz = bx * uy - by * ux;

    const quad = QUAD_UV[t.species & 3];
    const tint = SPECIES_TINT[t.species & 3];
    const shade = t.shade;

    // Soft sunlit meadow gradient: root blends cleanly into green soil (0.88), tips glow in sun (1.28)
    const rootR = Math.min(255, Math.max(0, Math.round(tint[0] * shade * 0.86 * 255)));
    const rootG = Math.min(255, Math.max(0, Math.round(tint[1] * shade * 0.92 * 255)));
    const rootB = Math.min(255, Math.max(0, Math.round(tint[2] * shade * 0.82 * 255)));
    const tipR = Math.min(255, Math.max(0, Math.round(tint[0] * shade * 1.28 * 255)));
    const tipG = Math.min(255, Math.max(0, Math.round(tint[1] * shade * 1.32 * 255)));
    const tipB = Math.min(255, Math.max(0, Math.round(tint[2] * shade * 1.20 * 255)));

    const uMid = (quad[0] + quad[1]) * 0.5;
    const cyRoot = anchor.y;
    if (cyRoot < minY) minY = cyRoot;
    if (cyRoot + hBase * 1.15 > maxY) maxY = cyRoot + hBase * 1.15;

    for (let bi = 0; bi < BLADE_LAYOUT.length; bi++) {
      const [bYaw, wM, hM, lean, offR, offAng] = BLADE_LAYOUT[bi];
      const ang = t.yaw + bYaw;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);

      // Scatter each blade root across tuft footprint so clumps read as organic tufts, not cones
      const oAng = t.yaw + offAng;
      const oca = Math.cos(oAng);
      const osa = Math.sin(oAng);
      const offDist = wBase * offR;
      const ox = t.x + (bx * oca + fx * osa) * offDist;
      const oy = cyRoot + (by * oca + fy * osa) * offDist;
      const oz = t.z + (bz * oca + fz * osa) * offDist;

      // Blade lateral axis & outward fan axis
      const rx = bx * ca + fx * sa;
      const ry = by * ca + fy * sa;
      const rz = bz * ca + fz * sa;

      const lx = fx * ca - bx * sa;
      const ly = fy * ca - by * sa;
      const lz = fz * ca - bz * sa;

      const hw = wBase * wM * 0.16;
      const bh = hBase * hM;
      const leanDist = lean * wBase * 0.65;
      const rootDrop = -0.025;

      // Vert 0: base left
      const v0 = vCursor++;
      positions[v0 * 3] = ox - rx * hw + ux * rootDrop;
      positions[v0 * 3 + 1] = oy - ry * hw + uy * rootDrop;
      positions[v0 * 3 + 2] = oz - rz * hw + uz * rootDrop;

      // Vert 1: base right
      const v1 = vCursor++;
      positions[v1 * 3] = ox + rx * hw + ux * rootDrop;
      positions[v1 * 3 + 1] = oy + ry * hw + uy * rootDrop;
      positions[v1 * 3 + 2] = oz + rz * hw + uz * rootDrop;

      // Vert 2: pointed outward-swept tip
      const v2 = vCursor++;
      positions[v2 * 3] = ox + ux * bh + lx * leanDist;
      positions[v2 * 3 + 1] = oy + uy * bh + ly * leanDist;
      positions[v2 * 3 + 2] = oz + uz * bh + lz * leanDist;

      // Upward-weighted smooth foliage normals so blades receive warm sunlit top lighting without harsh dark facets
      const nrmX = ux * 0.92 + lx * 0.36;
      const nrmY = uy * 0.92 + ly * 0.36;
      const nrmZ = uz * 0.92 + lz * 0.36;
      const nrmL = Math.hypot(nrmX, nrmY, nrmZ) || 1;
      const fnx = nrmX / nrmL;
      const fny = nrmY / nrmL;
      const fnz = nrmZ / nrmL;

      for (const vi of [v0, v1, v2]) {
        normals[vi * 3] = fnx;
        normals[vi * 3 + 1] = fny;
        normals[vi * 3 + 2] = fnz;
      }

      // UV slice inside this species quadrant
      const uSpan = (quad[1] - quad[0]) * 0.42;
      const uCenter = uMid + ((bi - 1.5) * 0.05);
      uvs[v0 * 2] = Math.max(quad[0], uCenter - uSpan);
      uvs[v0 * 2 + 1] = quad[2];
      uvs[v1 * 2] = Math.min(quad[1], uCenter + uSpan);
      uvs[v1 * 2 + 1] = quad[2];
      uvs[v2 * 2] = uCenter;
      uvs[v2 * 2 + 1] = quad[3];

      colorsU8[v0 * 3] = rootR; colorsU8[v0 * 3 + 1] = rootG; colorsU8[v0 * 3 + 2] = rootB;
      colorsU8[v1 * 3] = rootR; colorsU8[v1 * 3 + 1] = rootG; colorsU8[v1 * 3 + 2] = rootB;
      colorsU8[v2 * 3] = tipR; colorsU8[v2 * 3 + 1] = tipG; colorsU8[v2 * 3 + 2] = tipB;

      indices[iCursor++] = v0;
      indices[iCursor++] = v1;
      indices[iCursor++] = v2;
    }
  }

  return {
    positions,
    normals,
    uvs,
    colorsU8,
    indices,
    vertCount,
    triCount: count * trisPerTuft,
    minY: minY === Infinity ? 0 : minY,
    maxY: maxY === -Infinity ? 1 : maxY,
  };
}

/**
 * Generate chunked 20x grass placement descriptors across an entire rally map.
 * Fills every non-road, above-water terrain zone plus thick roadside verges.
 */
export function generate20xGrassFieldSpec({
  bounds,
  gridStep = 1.24,
  chunkSize = 36,
  waterLevel = -1.3,
  minAboveWater = 0.08,
  maxAlt = 42,
  roadHalfW = 3.2,
  curves = [],
  hAt,
  roadDistAt,
  skipPoint = null,
  seed = 9001,
  densityScale = 1.0,
}) {
  const rng = makeRng(seed);
  const effStep = gridStep / Math.sqrt(Math.max(0.1, densityScale));
  const [minX, maxX, minZ, maxZ] = bounds;
  const chunkBuckets = new Map();
  let totalTufts = 0;

  const pushTuft = (x, z, baseW, baseH, speciesOverride = -1) => {
    const kcx = Math.floor(x / chunkSize);
    const kcz = Math.floor(z / chunkSize);
    const key = kcx + ',' + kcz;
    let bucket = chunkBuckets.get(key);
    if (!bucket) {
      bucket = {
        cx: (kcx + 0.5) * chunkSize,
        cz: (kcz + 0.5) * chunkSize,
        tufts: [],
      };
      chunkBuckets.set(key, bucket);
    }
    if (bucket.tufts.length >= 5000) return;

    // Natural biome noise patches blend all 4 GLB species across meadows, hills, and riverbanks
    let species = speciesOverride;
    if (species < 0) {
      const bio = fbm2D(x * 0.018, z * 0.018, { octaves: 2, seed: 317 });
      const roll = rng();
      if (bio > 0.24) {
        species = roll < 0.52 ? 2 : (roll < 0.80 ? 3 : 0); // drygolden + seedhead sunny patches
      } else if (bio < -0.18) {
        species = roll < 0.58 ? 1 : 0; // broadleaf lush shady pockets
      } else {
        species = roll < 0.48 ? 0 : (roll < 0.72 ? 1 : (roll < 0.88 ? 3 : 2));
      }
    }
    const patchTint = 0.88 + fbm2D(x * 0.045, z * 0.045, { octaves: 2, seed: 619 }) * 0.16;
    bucket.tufts.push({
      x,
      z,
      w: baseW,
      h: baseH,
      yaw: rng() * Math.PI * 2,
      species,
      shade: Math.max(0.72, Math.min(1.12, patchTint + (rng() - 0.5) * 0.12)),
    });
    totalTufts++;
  };

  // 1. Dense full-terrain 20x grass carpet across all valid off-road land
  for (let gx = minX; gx <= maxX; gx += effStep) {
    for (let gz = minZ; gz <= maxZ; gz += effStep) {
      const x = gx + (rng() - 0.5) * effStep * 0.88;
      const z = gz + (rng() - 0.5) * effStep * 0.88;
      const h = hAt(x, z);
      if (h < waterLevel + minAboveWater || h > maxAlt) continue;
      if (skipPoint && skipPoint(x, z)) continue;
      const rd = roadDistAt(x, z);
      if (rd < roadHalfW + 0.22) continue;
      const sizeScale = 0.90 + rng() * 0.46;
      pushTuft(x, z, 0.74 * sizeScale, 0.54 * sizeScale * (0.85 + rng() * 0.36));
    }
  }

  // 2. Extra thick roadside & riverbank edging framing every trail closely
  const vergeSkip = densityScale < 0.5 ? 2 : 1;
  for (let ci = 0; ci < curves.length; ci++) {
    const c = curves[ci];
    for (let i = 1; i < c.length - 1; i += vergeSkip) {
      const p = c[i];
      const a = c[i - 1];
      const b = c[i + 1];
      const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const nx = -(b.z - a.z) / len;
      const nz = (b.x - a.x) / len;
      for (const side of [-1, 1]) {
        const subCount = densityScale >= 0.8 ? 2 : 1;
        for (let s = 0; s < subCount; s++) {
          const lat = roadHalfW + 0.30 + rng() * 2.8;
          const x = p.x + nx * side * lat + (rng() - 0.5) * 1.1;
          const z = p.z + nz * side * lat + (rng() - 0.5) * 1.1;
          const h = hAt(x, z);
          if (h < waterLevel + minAboveWater || h > maxAlt) continue;
          if (skipPoint && skipPoint(x, z)) continue;
          if (roadDistAt(x, z) < roadHalfW + 0.18) continue;
          const sc = 0.85 + rng() * 0.44;
          const sp = rng() < 0.45 ? 0 : (rng() < 0.72 ? 1 : 3);
          pushTuft(x, z, 0.92 * sc, 0.48 * sc, sp);
        }
      }
    }
  }

  return {
    chunks: Array.from(chunkBuckets.values()),
    totalTufts,
    chunkSize,
  };
}

function makeThreeGeo(buf) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(buf.positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(buf.normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(buf.uvs, 2));
  geo.setAttribute('color', new THREE.Uint8BufferAttribute(buf.colorsU8, 3, true));
  geo.setIndex(new THREE.BufferAttribute(buf.indices, 1));
  return geo;
}

/**
 * Create and mount the complete chunked 20x grass field into Three.js scene/group.
 * Returns { material, chunks, totalTufts, update(cam, frustum, predFocus, distScale) }.
 */
export function createMotoGrassField(parentGroup, opts) {
  const {
    atlasTex,
    nearDist = 42,
    midDist = 152,
    emissive = 0x26481d,
    emissiveIntensity = 0.28,
    hAt,
    ...specOpts
  } = opts;

  const spec = generate20xGrassFieldSpec({ ...specOpts, hAt });

  // ZERO alphaTest / ZERO discard -> keeps Motorola G57 Adreno Early-Z / LRZ hardware at full speed!
  const material = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    map: atlasTex || null,
    vertexColors: true,
    side: THREE.DoubleSide,
    emissive: new THREE.Color(emissive),
    emissiveIntensity,
  });

  const chunks = [];
  const halfDiag = spec.chunkSize * 0.74;

  for (let i = 0; i < spec.chunks.length; i++) {
    const ch = spec.chunks[i];
    if (!ch.tufts.length) continue;

    const nearBuf = buildGrassChunkBuffers(ch.tufts, hAt, {
      widthScale: 1.0,
      heightScale: 1.0,
      embed: 0.055,
      stride: 1,
    });
    const nearGeo = makeThreeGeo(nearBuf);
    const nearMesh = new THREE.Mesh(nearGeo, material);
    nearMesh.castShadow = false;
    nearMesh.receiveShadow = false;
    nearMesh.frustumCulled = false;
    nearMesh.visible = false;
    parentGroup.add(nearMesh);

    const midBuf = buildGrassChunkBuffers(ch.tufts, hAt, {
      widthScale: 1.85,
      heightScale: 1.15,
      embed: 0.085,
      stride: 2,
    });
    const midGeo = makeThreeGeo(midBuf);
    const midMesh = new THREE.Mesh(midGeo, material);
    midMesh.castShadow = false;
    midMesh.receiveShadow = false;
    midMesh.frustumCulled = false;
    midMesh.visible = false;
    parentGroup.add(midMesh);

    const cy = (nearBuf.minY + nearBuf.maxY) * 0.5;
    const rad = Math.hypot(halfDiag, (nearBuf.maxY - nearBuf.minY) * 0.5) + 2.5;
    const sphere = new THREE.Sphere(new THREE.Vector3(ch.cx, cy, ch.cz), rad);

    chunks.push({
      cx: ch.cx,
      cz: ch.cz,
      sphere,
      nearMesh,
      midMesh,
    });
  }

  function update(cam, frustum, predFocus, distScale = 1.0) {
    const effNear = nearDist * distScale;
    const effMid = midDist * distScale;
    const nearSq = effNear * effNear;
    const midSq = effMid * effMid;
    const camX = cam.position.x;
    const camZ = cam.position.z;
    const focX = predFocus ? predFocus.x : camX;
    const focZ = predFocus ? predFocus.z : camZ;

    for (let i = 0; i < chunks.length; i++) {
      const ch = chunks[i];
      if (!frustum.intersectsSphere(ch.sphere)) {
        ch.nearMesh.visible = false;
        ch.midMesh.visible = false;
        continue;
      }
      const dCamSq = (ch.cx - camX) ** 2 + (ch.cz - camZ) ** 2;
      const dFocSq = (ch.cx - focX) ** 2 + (ch.cz - focZ) ** 2;
      const dSq = Math.min(dCamSq, dFocSq);

      if (dSq <= nearSq) {
        ch.nearMesh.visible = true;
        ch.midMesh.visible = false;
      } else if (dSq <= midSq) {
        ch.nearMesh.visible = false;
        ch.midMesh.visible = true;
      } else {
        ch.nearMesh.visible = false;
        ch.midMesh.visible = false;
      }
    }
  }

  return {
    material,
    chunks,
    totalTufts: spec.totalTufts,
    update,
  };
}
