/**
 * Motorola G57 Power (Snapdragon 6s Gen 4 / Adreno TBDR) Botanical Geometry & Atlas Builder.
 *
 * Crafts ultra-efficient, high-silhouette 3D trees (~130–210 tris/tree, zero bloat)
 * using the real bark & leaf textures from the uploaded GLB models, plus a single-draw-call
 * 2x2 grass species texture atlas from all 4 uploaded grass GLBs.
 *
 * Design rules for Adreno TBDR mobile GPUs:
 *  - Flared root collars embedded -0.26m so tree trunks NEVER float on steep slopes
 *  - Compact multi-part 3D trunks & spreading limbs (opaque bark, normal-mapped PBR)
 *  - Volumetric crossed-card sprig clusters with upward-domed spherical lighting normals
 *  - Completely static geometry (zero wind animation)
 */
import * as THREE from 'three';
import { BufferGeometryUtils } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Build a smooth segmented tapered bark tube along 3D control points.
 * Emits clean (position, normal, uv) buffers compatible with mergeBufferGeometries.
 */
function buildBranchTube(points, rStart, rEnd, radialSegs = 5, uvScaleV = 0.45) {
  const rings = points.length;
  const stride = radialSegs + 1;
  const pos = new Float32Array(rings * stride * 3);
  const nrm = new Float32Array(rings * stride * 3);
  const uvs = new Float32Array(rings * stride * 2);
  const idx = [];

  const up = new THREE.Vector3(0, 1, 0);
  const alt = new THREE.Vector3(1, 0, 0);
  const tan = new THREE.Vector3();
  const side = new THREE.Vector3();
  const bin = new THREE.Vector3();

  let cumLen = 0;
  for (let i = 0; i < rings; i++) {
    const p = points[i];
    const pPrev = points[Math.max(0, i - 1)];
    const pNext = points[Math.min(rings - 1, i + 1)];
    if (i > 0) cumLen += Math.hypot(p[0] - pPrev[0], p[1] - pPrev[1], p[2] - pPrev[2]);

    tan.set(pNext[0] - pPrev[0], pNext[1] - pPrev[1], pNext[2] - pPrev[2]);
    if (tan.lengthSq() < 1e-6) tan.set(0, 1, 0);
    else tan.normalize();

    const ref = Math.abs(tan.dot(up)) > 0.92 ? alt : up;
    side.crossVectors(ref, tan).normalize();
    bin.crossVectors(tan, side).normalize();

    const t = rings > 1 ? i / (rings - 1) : 0;
    const rad = rStart + (rEnd - rStart) * t;
    const vCoord = cumLen * uvScaleV;

    for (let s = 0; s <= radialSegs; s++) {
      const u = s / radialSegs;
      const ang = u * Math.PI * 2;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const nx = side.x * ca + bin.x * sa;
      const ny = side.y * ca + bin.y * sa;
      const nz = side.z * ca + bin.z * sa;

      const vIdx = i * stride + s;
      pos[vIdx * 3] = p[0] + nx * rad;
      pos[vIdx * 3 + 1] = p[1] + ny * rad;
      pos[vIdx * 3 + 2] = p[2] + nz * rad;

      nrm[vIdx * 3] = nx;
      nrm[vIdx * 3 + 1] = ny;
      nrm[vIdx * 3 + 2] = nz;

      uvs[vIdx * 2] = u;
      uvs[vIdx * 2 + 1] = vCoord;
    }
  }

  for (let i = 0; i < rings - 1; i++) {
    for (let s = 0; s < radialSegs; s++) {
      const a = i * stride + s;
      const b = a + 1;
      const c = (i + 1) * stride + s;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  return geo;
}

/**
 * Create a single UV-[0..1] leaf sprig card centered around (cx, cy, cz) with
 * spherical outward-and-upward lighting normals so canopies have lush 3D volume.
 */
function buildSprigCard({ cx, cy, cz, w, h, yaw = 0, pitch = 0, roll = 0, clusterCenter = [cx, cy, cz], bend = 0.08 }) {
  const geo = new THREE.PlaneGeometry(w, h, 1, 1);
  const pos = geo.attributes.position;
  // Subtle natural arch across card corners so foliage silhouettes catch sunlight cleanly
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    pos.setZ(i, -bend * (Math.abs(vx) / Math.max(w * 0.5, 0.01)) - Math.max(0, -vy) * bend * 0.5);
  }
  const eul = new THREE.Euler(pitch, yaw, roll, 'YXZ');
  geo.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(eul));
  geo.translate(cx, cy, cz);

  const nrm = geo.attributes.normal;
  const pAttr = geo.attributes.position;
  const [ox, oy, oz] = clusterCenter;
  const v = new THREE.Vector3();
  for (let i = 0; i < pAttr.count; i++) {
    v.set(pAttr.getX(i) - ox, (pAttr.getY(i) - oy) * 0.85 + Math.max(w, h) * 0.34, pAttr.getZ(i) - oz);
    if (v.lengthSq() < 1e-5) v.set(0, 1, 0);
    else v.normalize();
    nrm.setXYZ(i, v.x, v.y, v.z);
  }
  return geo;
}

/** Volumetric 3D crossed sprig cluster at a branch end / canopy lobe. */
function addCanopyCluster(list, rng, cx, cy, cz, rx, ry, crownCenter, cards = 3) {
  const baseYaw = rng() * Math.PI * 2;
  for (let i = 0; i < cards; i++) {
    const yaw = baseYaw + (i / cards) * Math.PI + (rng() - 0.5) * 0.25;
    const pitch = (rng() - 0.5) * 0.42 + (i % 2 === 0 ? 0.14 : -0.10);
    const roll = (rng() - 0.5) * 0.24;
    list.push(
      buildSprigCard({
        cx,
        cy,
        cz,
        w: rx * (1.85 + rng() * 0.30),
        h: ry * (1.85 + rng() * 0.30),
        yaw,
        pitch,
        roll,
        clusterCenter: crownCenter,
        bend: rx * 0.14,
      })
    );
  }
}

/** Flared drooping conifer bough whorl radiating around trunk axis. */
function addPineWhorl(list, rng, y, radius, droop, boughs = 5, yawOffset = 0, crownCenter = [0, 7.5, 0]) {
  for (let i = 0; i < boughs; i++) {
    const ang = yawOffset + (i / boughs) * Math.PI * 2 + (rng() - 0.5) * 0.22;
    const dist = radius * 0.52;
    const bx = Math.cos(ang) * dist;
    const bz = Math.sin(ang) * dist;
    const by = y - droop * 0.32;
    list.push(
      buildSprigCard({
        cx: bx,
        cy: by,
        cz: bz,
        w: radius * 1.18,
        h: radius * 1.05,
        yaw: -ang + Math.PI * 0.5,
        pitch: 0.60 + droop * 0.10, // spreading layered pine boughs catching sunlight cleanly
        roll: (rng() - 0.5) * 0.18,
        clusterCenter: crownCenter,
        bend: radius * 0.10,
      })
    );
  }
}

/** Cleanly normalize merged geometry bounds & ensure attributes match. */
function finalizePart(geos) {
  const merged = BufferGeometryUtils.mergeBufferGeometries(geos, false);
  for (let i = 0; i < geos.length; i++) geos[i].dispose();
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Build Adreno/Moto G57 Power 3D tree geometries (~120–210 total triangles per tree!).
 * All heights & widths closely match the real Kashmir Valley & Dense Forest GLB scale.
 */
export function buildMotoTreeGeometries(speciesId) {
  const rng = makeRng(
    speciesId === 'pine' ? 4011
      : speciesId === 'oak' ? 4027
      : speciesId === 'birch' ? 4049
      : speciesId === 'ash' ? 4073
      : 4099
  );
  const barkParts = [];
  const leafParts = [];
  let trunkR = 0.56;

  if (speciesId === 'pine') {
    trunkR = 0.54;
    // Tall tapered conifer trunk with flared root collar (-0.28m below 0 for steep slopes)
    barkParts.push(
      buildBranchTube(
        [[0, -0.28, 0], [0, 0.9, 0], [0.06, 4.2, -0.04], [0.04, 8.2, 0.05], [0, 11.8, 0]],
        0.54,
        0.09,
        6,
        0.42
      )
    );
    // 4 subtle stub support limbs at mid-trunk
    for (let i = 0; i < 4; i++) {
      const a = i * 1.57 + 0.4;
      const y0 = 3.2 + i * 1.4;
      barkParts.push(
        buildBranchTube(
          [[0, y0, 0], [Math.cos(a) * 1.15, y0 + 0.15, Math.sin(a) * 1.15]],
          0.14,
          0.04,
          4,
          0.45
        )
      );
    }
    const crownCenter = [0, 7.2, 0];
    addPineWhorl(leafParts, rng, 3.3, 3.35, 0.65, 5, 0.2, crownCenter);
    addPineWhorl(leafParts, rng, 5.1, 3.05, 0.58, 5, 0.8, crownCenter);
    addPineWhorl(leafParts, rng, 6.8, 2.55, 0.48, 5, 1.4, crownCenter);
    addPineWhorl(leafParts, rng, 8.4, 2.05, 0.36, 4, 0.4, crownCenter);
    addPineWhorl(leafParts, rng, 9.9, 1.48, 0.24, 4, 1.1, crownCenter);
    addCanopyCluster(leafParts, rng, 0, 11.3, 0, 0.92, 1.32, crownCenter, 3);
  } else if (speciesId === 'oak') {
    trunkR = 0.62;
    barkParts.push(
      buildBranchTube(
        [[0, -0.28, 0], [0, 0.85, 0], [0.12, 2.5, 0.08], [0.06, 4.1, -0.04]],
        0.64,
        0.34,
        6,
        0.45
      )
    );
    const limbs = [
      [2.1, 6.2, 0.9],
      [-2.0, 6.0, 1.2],
      [0.6, 6.4, -2.1],
      [-1.1, 6.6, -1.5],
    ];
    for (const [lx, ly, lz] of limbs) {
      barkParts.push(
        buildBranchTube(
          [[0.06, 3.7, 0], [lx * 0.55, 5.0, lz * 0.55], [lx, ly, lz]],
          0.26,
          0.09,
          4,
          0.45
        )
      );
    }
    const crownCenter = [0, 6.2, 0];
    addCanopyCluster(leafParts, rng, 0, 7.6, 0, 1.95, 1.75, crownCenter, 3);
    addCanopyCluster(leafParts, rng, 2.2, 6.4, 1.0, 1.75, 1.55, crownCenter, 3);
    addCanopyCluster(leafParts, rng, -2.1, 6.2, 1.2, 1.75, 1.55, crownCenter, 3);
    addCanopyCluster(leafParts, rng, 0.7, 6.6, -2.1, 1.70, 1.50, crownCenter, 3);
    addCanopyCluster(leafParts, rng, -1.3, 6.8, -1.4, 1.65, 1.48, crownCenter, 2);
    addCanopyCluster(leafParts, rng, 0.1, 5.5, 2.0, 1.55, 1.40, crownCenter, 2);
  } else if (speciesId === 'birch') {
    trunkR = 0.36;
    // Graceful twin-stemmed birch trunk
    barkParts.push(
      buildBranchTube(
        [[0, -0.26, 0], [0.05, 1.4, 0.04], [0.22, 4.6, 0.14], [0.34, 7.8, 0.05]],
        0.34,
        0.08,
        5,
        0.48
      )
    );
    barkParts.push(
      buildBranchTube(
        [[-0.08, -0.24, -0.05], [-0.26, 2.2, -0.18], [-0.52, 5.8, -0.32], [-0.42, 8.4, -0.22]],
        0.24,
        0.06,
        5,
        0.48
      )
    );
    barkParts.push(buildBranchTube([[0.20, 4.8, 0.12], [1.25, 6.8, 0.82]], 0.11, 0.04, 4, 0.45));
    barkParts.push(buildBranchTube([[-0.48, 5.4, -0.28], [-1.35, 7.2, 0.45]], 0.10, 0.04, 4, 0.45));
    const crownCenter = [0, 7.4, 0];
    addCanopyCluster(leafParts, rng, 0.32, 8.6, 0.05, 1.25, 1.45, crownCenter, 3);
    addCanopyCluster(leafParts, rng, -0.45, 8.9, -0.22, 1.18, 1.38, crownCenter, 3);
    addCanopyCluster(leafParts, rng, 1.25, 6.9, 0.80, 1.15, 1.25, crownCenter, 2);
    addCanopyCluster(leafParts, rng, -1.32, 7.2, 0.45, 1.15, 1.25, crownCenter, 2);
    addCanopyCluster(leafParts, rng, 0.15, 6.4, -1.15, 1.10, 1.22, crownCenter, 2);
  } else if (speciesId === 'ash') {
    trunkR = 0.54;
    barkParts.push(
      buildBranchTube(
        [[0, -0.28, 0], [0, 1.2, 0], [-0.08, 3.4, 0.05], [0.02, 5.2, 0]],
        0.52,
        0.26,
        6,
        0.44
      )
    );
    const limbs = [
      [1.8, 7.4, 0.9],
      [-1.7, 7.2, 1.1],
      [1.1, 7.6, -1.7],
      [-1.4, 7.3, -1.2],
    ];
    for (const [lx, ly, lz] of limbs) {
      barkParts.push(
        buildBranchTube(
          [[0, 4.6, 0], [lx * 0.52, 6.1, lz * 0.52], [lx, ly, lz]],
          0.21,
          0.07,
          4,
          0.44
        )
      );
    }
    const crownCenter = [0, 7.4, 0];
    addCanopyCluster(leafParts, rng, 0, 8.6, 0, 1.85, 1.55, crownCenter, 3);
    addCanopyCluster(leafParts, rng, 1.85, 7.3, 0.95, 1.65, 1.42, crownCenter, 3);
    addCanopyCluster(leafParts, rng, -1.75, 7.1, 1.10, 1.65, 1.42, crownCenter, 3);
    addCanopyCluster(leafParts, rng, 1.15, 7.5, -1.75, 1.62, 1.38, crownCenter, 3);
    addCanopyCluster(leafParts, rng, -1.45, 7.3, -1.25, 1.60, 1.36, crownCenter, 2);
  } else {
    // Willow: stout leaning lakeside trunk + wide arching branches + hanging weeping curtains
    trunkR = 0.58;
    barkParts.push(
      buildBranchTube(
        [[0, -0.28, 0], [0.08, 0.9, 0.04], [0.22, 2.4, 0.10], [0.18, 3.6, 0.06]],
        0.58,
        0.34,
        6,
        0.46
      )
    );
    const crownCenter = [0.15, 5.2, 0.05];
    const archPts = [];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.35;
      const mx = Math.cos(a) * 1.45;
      const mz = Math.sin(a) * 1.45;
      const ex = Math.cos(a) * 2.75;
      const ez = Math.sin(a) * 2.75;
      barkParts.push(
        buildBranchTube(
          [[0.18, 3.3, 0.06], [mx, 5.05, mz], [ex, 4.65, ez]],
          0.20,
          0.07,
          4,
          0.46
        )
      );
      archPts.push([ex, 4.65, ez, a]);
    }
    // Upper dome crown clusters
    addCanopyCluster(leafParts, rng, 0.15, 6.4, 0.05, 1.95, 1.55, crownCenter, 3);
    addCanopyCluster(leafParts, rng, 1.5, 5.8, 0.8, 1.55, 1.35, crownCenter, 2);
    addCanopyCluster(leafParts, rng, -1.5, 5.7, -0.8, 1.55, 1.35, crownCenter, 2);
    // Hanging weeping frond curtains cascading around limbs
    for (let i = 0; i < archPts.length; i++) {
      const [ex, ey, ez, a] = archPts[i];
      for (const dYaw of [-0.35, 0.35]) {
        const ca = a + dYaw;
        const cx = ex * 0.86 + Math.cos(ca) * 0.38;
        const cz = ez * 0.86 + Math.sin(ca) * 0.38;
        leafParts.push(
          buildSprigCard({
            cx,
            cy: ey - 1.35,
            cz,
            w: 1.85,
            h: 3.45,
            yaw: -ca + Math.PI * 0.5,
            pitch: 0.08,
            roll: 0,
            clusterCenter: crownCenter,
            bend: 0.12,
          })
        );
      }
    }
  }

  const barkGeo = finalizePart(barkParts);
  const leafGeo = finalizePart(leafParts);
  return { barkGeo, leafGeo, trunkR };
}

/** Draw an image source into a clamped atlas quadrant to eliminate mipmap seam bleeding. */
function drawQuadrant(ctx, tex, qx, qy, qSize, fallbackColors, seedOffset = 0) {
  const pad = 12;
  const x0 = qx * qSize;
  const y0 = qy * qSize;
  const rng = makeRng(7129 + seedOffset * 977);

  // Paint an opaque photorealistic blade-gradient & vein base beneath transparent GLB grass cutouts
  // so ZERO (0,0,0,0) black pixels appear while Adreno Early-Z stays 100% active without alphaTest!
  const [darkCol, midCol, tipCol, amberTip] = fallbackColors;
  const grad = ctx.createLinearGradient(0, y0 + qSize, 0, y0);
  grad.addColorStop(0.0, darkCol);
  grad.addColorStop(0.28, midCol);
  grad.addColorStop(0.76, tipCol);
  grad.addColorStop(1.0, amberTip);
  ctx.fillStyle = grad;
  ctx.fillRect(x0, y0, qSize, qSize);

  // Fine longitudinal vascular grass veins & sunlit central midribs
  const veinCount = 64;
  for (let i = 0; i < veinCount; i++) {
    const u = i / veinCount;
    const vx = x0 + u * qSize;
    const isMidrib = (i % 8 === 4);
    const w = isMidrib ? Math.max(2, qSize / 96) : Math.max(1, qSize / 160);
    ctx.fillStyle = isMidrib
      ? 'rgba(244,250,198,0.28)'
      : i % 2 === 0
      ? 'rgba(218,242,168,0.14)'
      : 'rgba(18,46,12,0.18)';
    ctx.fillRect(vx, y0, w, qSize);
  }

  // Organic chlorophyll mottling & subtle tip weathering flecks
  for (let i = 0; i < 42; i++) {
    const bx = x0 + rng() * qSize;
    const by = y0 + rng() * qSize;
    const bw = 6 + rng() * 18;
    const bh = 28 + rng() * 90;
    const isUpper = by < y0 + qSize * 0.42;
    ctx.fillStyle = isUpper
      ? `rgba(222,196,110,${(0.05 + rng() * 0.10).toFixed(3)})`
      : `rgba(28,62,18,${(0.06 + rng() * 0.10).toFixed(3)})`;
    ctx.fillRect(bx, by, bw, bh);
  }

  const img = tex && tex.image;
  if (img && (img.width > 0 || img.videoWidth > 0)) {
    ctx.save();
    ctx.globalAlpha = 0.78;
    ctx.drawImage(img, x0 + pad, y0 + pad, qSize - pad * 2, qSize - pad * 2);
    ctx.restore();
  }

  // Soft root ambient occlusion vignette at the bottom of the blade quadrant
  const aoGrad = ctx.createLinearGradient(0, y0 + qSize, 0, y0 + qSize * 0.72);
  aoGrad.addColorStop(0.0, 'rgba(16,32,12,0.42)');
  aoGrad.addColorStop(1.0, 'rgba(16,32,12,0.0)');
  ctx.fillStyle = aoGrad;
  ctx.fillRect(x0, y0 + qSize * 0.72, qSize, qSize * 0.28);

  // Subtle translucent sunlight sheen near blade tip
  const tipGrad = ctx.createLinearGradient(0, y0, 0, y0 + qSize * 0.24);
  tipGrad.addColorStop(0.0, 'rgba(248,242,190,0.22)');
  tipGrad.addColorStop(1.0, 'rgba(248,242,190,0.0)');
  ctx.fillStyle = tipGrad;
  ctx.fillRect(x0, y0, qSize, qSize * 0.24);
}

/**
 * Composite all 4 uploaded GLB grass textures (meadow, broadleaf, drygolden, seedhead)
 * into one single 1024x1024 2x2 CanvasTexture atlas so the 20x grass field renders ALL 4 species
 * in ONE opaque MeshLambertMaterial draw call per chunk with crisp cockpit close-up detail!
 */
export function buildGrassAtlasTexture(grassTexMap, maxAniso = 2) {
  const size = 1024;
  const half = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  drawQuadrant(ctx, grassTexMap.meadow, 0, 0, half, ['#2c551a', '#4f8c2f', '#82be4b', '#bcd868'], 1);
  drawQuadrant(ctx, grassTexMap.broadleaf, 1, 0, half, ['#234815', '#427b28', '#73ae42', '#a8cc5c'], 2);
  drawQuadrant(ctx, grassTexMap.drygolden, 0, 1, half, ['#54481b', '#8f7b30', '#c7b04c', '#ebd378'], 3);
  drawQuadrant(ctx, grassTexMap.seedhead, 1, 1, half, ['#345420', '#5e8c34', '#94b952', '#d2cf7a'], 4);

  const tex = new THREE.CanvasTexture(canvas);
  tex.encoding = THREE.sRGBEncoding;
  tex.anisotropy = Math.min(maxAniso, 4);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}
