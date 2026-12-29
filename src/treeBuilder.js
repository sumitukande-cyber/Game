/**
 * Hyper-realistic procedural botanical foliage & tree builder (Three.js r128 compatible).
 * Uses high-resolution procedural alpha-cutout canvas textures (pine needle sprays, serrated
 * Chinar/broadleaf twig clusters, grass blades, leafy shrubs, and alpine wildflower sprays)
 * mounted on curved, layered 3D branch cards with baked outward-spherical vertex normals so
 * sunlight filters naturally through airy real-life silhouettes instead of solid cones/balls.
 */
import * as THREE from 'three';

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Merge multiple non-indexed BufferGeometries (position, normal, uv) into one fast InstancedMesh geometry. */
function mergeSimple(geos) {
  let totalVerts = 0;
  const nonIndexed = geos.map((g) => {
    const ni = g.index ? g.toNonIndexed() : g.clone();
    if (!ni.attributes.normal) ni.computeVertexNormals();
    totalVerts += ni.attributes.position.count;
    return ni;
  });

  const pos = new Float32Array(totalVerts * 3);
  const nrm = new Float32Array(totalVerts * 3);
  const uv = new Float32Array(totalVerts * 2);

  let offset = 0;
  for (const g of nonIndexed) {
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const u = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const i3 = (offset + i) * 3;
      const i2 = (offset + i) * 2;
      pos[i3] = p.getX(i);
      pos[i3 + 1] = p.getY(i);
      pos[i3 + 2] = p.getZ(i);
      nrm[i3] = n.getX(i);
      nrm[i3 + 1] = n.getY(i);
      nrm[i3 + 2] = n.getZ(i);
      if (u) {
        uv[i2] = u.getX(i);
        uv[i2 + 1] = u.getY(i);
      }
    }
    offset += p.count;
    g.dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setAttribute('uv2', new THREE.BufferAttribute(uv.slice(), 2));
  return out;
}

/** Bake soft spherical outward-and-upward normals onto foliage cards (AAA canopy shading). */
function bakeSphericalNormals(geo, centerY, radiusY = 1.0, upBias = 0.55) {
  const p = geo.attributes.position;
  const n = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = (p.getY(i) - centerY) / Math.max(0.2, radiusY);
    const z = p.getZ(i);
    let nx = x;
    let ny = y * 0.65 + upBias;
    let nz = z;
    const len = Math.hypot(nx, ny, nz) || 1;
    n[i * 3] = nx / len;
    n[i * 3 + 1] = ny / len;
    n[i * 3 + 2] = nz / len;
  }
  geo.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  return geo;
}

/** Procedural 512x512 alpha-cutout Himalayan Deodar pine needle bough spray. */
export function createPineNeedleCardTexture(maxAniso = 4) {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  const rng = makeRng(4201);

  const drawNeedleFan = (bx, by, angle, len, count, tone) => {
    for (let i = 0; i < count; i++) {
      const spread = (rng() - 0.5) * 1.48;
      const a = angle + spread;
      const nl = len * (0.58 + rng() * 0.58);
      const ex = bx + Math.cos(a) * nl;
      const ey = by + Math.sin(a) * nl;

      const grad = ctx.createLinearGradient(bx, by, ex, ey);
      if (tone === 0) {
        grad.addColorStop(0, '#142a1d');
        grad.addColorStop(0.55, '#1e402c');
        grad.addColorStop(1, '#2b593c');
      } else if (tone === 1) {
        grad.addColorStop(0, '#1a3524');
        grad.addColorStop(0.55, '#2b5638');
        grad.addColorStop(1, '#41784e');
      } else {
        grad.addColorStop(0, '#22412a');
        grad.addColorStop(0.6, '#3b6d43');
        grad.addColorStop(1, '#5d9158');
      }

      ctx.strokeStyle = grad;
      ctx.lineWidth = 2.6 + rng() * 1.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.quadraticCurveTo(
        bx + Math.cos(a) * nl * 0.5,
        by + Math.sin(a) * nl * 0.5 + 3,
        ex,
        ey
      );
      ctx.stroke();
    }
  };

  // Main woody pine stem & branching sub-twigs from bottom-center (256, 502) upward
  const drawBranch = (x0, y0, angle, len, width, depth) => {
    const x1 = x0 + Math.cos(angle) * len;
    const y1 = y0 + Math.sin(angle) * len;

    ctx.strokeStyle = depth === 0 ? '#402c1e' : '#4a3525';
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    // Coat twig with dense individual pine needles
    const steps = depth === 0 ? 11 : depth === 1 ? 8 : 5;
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const px = x0 + (x1 - x0) * t;
      const py = y0 + (y1 - y0) * t;
      const tone = py < 190 ? 2 : py < 340 ? 1 : 0;
      const nLen = (depth === 0 ? 44 : 34) * (1 - t * 0.3);
      drawNeedleFan(px, py, angle - 0.85, nLen, 11, tone);
      drawNeedleFan(px, py, angle + 0.85, nLen, 11, tone);
    }

    if (depth < 2) {
      const kids = depth === 0 ? 5 : 2;
      for (let k = 0; k < kids; k++) {
        const kt = 0.22 + (k / Math.max(1, kids - 1)) * 0.65;
        const px = x0 + (x1 - x0) * kt;
        const py = y0 + (y1 - y0) * kt;
        const side = k % 2 === 0 ? -1 : 1;
        const cAngle = angle + side * (0.62 + rng() * 0.36);
        const cLen = len * (0.58 - kt * 0.22);
        drawBranch(px, py, cAngle, cLen, width * 0.62, depth + 1);
      }
    } else {
      drawNeedleFan(x1, y1, angle, 38, 13, y1 < 200 ? 2 : 1);
    }
  };

  drawBranch(256, 498, -Math.PI / 2, 425, 11, 0);
  // Extra lush lower flanking shoots for broad conifer bough fullness
  drawBranch(256, 452, -Math.PI / 2 - 0.88, 195, 7, 1);
  drawBranch(256, 452, -Math.PI / 2 + 0.88, 195, 7, 1);
  drawBranch(256, 378, -Math.PI / 2 - 0.72, 165, 6, 1);
  drawBranch(256, 378, -Math.PI / 2 + 0.72, 165, 6, 1);

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

/** Procedural 512x512 alpha-cutout Himalayan Chinar / broadleaf twig & serrated leaf spray. */
export function createBroadleafCardTexture(maxAniso = 4) {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  const rng = makeRng(8807);

  const drawLeaf = (x, y, ang, scale, shade) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.scale(scale, scale);

    // Classic pointed ovate/Chinar-lobed silhouette
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-20, -14, -34, -32, -16, -48);
    ctx.bezierCurveTo(-18, -62, -6, -74, 0, -86);
    ctx.bezierCurveTo(6, -74, 18, -62, 16, -48);
    ctx.bezierCurveTo(34, -32, 20, -14, 0, 0);
    ctx.closePath();

    const g = ctx.createLinearGradient(0, 0, 0, -86);
    if (shade === 0) {
      g.addColorStop(0, '#1f411b');
      g.addColorStop(0.55, '#2d5c24');
      g.addColorStop(1, '#3e772d');
    } else if (shade === 1) {
      g.addColorStop(0, '#2c5820');
      g.addColorStop(0.55, '#427b2b');
      g.addColorStop(1, '#5d9b37');
    } else {
      g.addColorStop(0, '#3e6e24');
      g.addColorStop(0.5, '#619931');
      g.addColorStop(1, '#84b945');
    }
    ctx.fillStyle = g;
    ctx.fill();

    // Subtle midrib vein
    ctx.strokeStyle = 'rgba(180, 210, 120, 0.34)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -4);
    ctx.lineTo(0, -76);
    ctx.stroke();

    ctx.restore();
  };

  // Twigs branching naturally across the card
  const twigs = [
    [256, 488, 256, 130, 8],
    [256, 410, 128, 270, 5],
    [256, 390, 392, 255, 5],
    [256, 300, 148, 175, 4],
    [256, 285, 368, 168, 4],
    [256, 220, 200, 108, 3.5],
    [256, 212, 325, 112, 3.5],
  ];
  ctx.strokeStyle = '#473322';
  ctx.lineCap = 'round';
  for (const [x0, y0, x1, y1, w] of twigs) {
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }

  // Cluster 62 varied overlapping leaves around twig structure
  for (let i = 0; i < 62; i++) {
    const t = twigs[i % twigs.length];
    const u = 0.25 + rng() * 0.78;
    const lx = t[0] + (t[2] - t[0]) * u + (rng() - 0.5) * 86;
    const ly = t[1] + (t[3] - t[1]) * u + (rng() - 0.5) * 76;
    const ang = (rng() - 0.5) * 2.2;
    const sc = 0.58 + rng() * 0.44;
    const shade = ly < 210 ? 2 : ly < 330 ? 1 : 0;
    drawLeaf(lx, ly, ang, sc, shade);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

/** Procedural 256x256 alpha-cutout alpine grass blade tuft texture. */
export function createGrassTuftTexture(maxAniso = 4) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  const rng = makeRng(3311);

  for (let i = 0; i < 34; i++) {
    const bx = 56 + rng() * 144;
    const bend = (bx - 128) * (0.45 + rng() * 0.65) + (rng() - 0.5) * 32;
    const h = 110 + rng() * 125;
    const w = 4.5 + rng() * 4.5;

    const g = ctx.createLinearGradient(bx, size, bx + bend, size - h);
    const warm = rng() > 0.65;
    g.addColorStop(0, warm ? '#3b4f1b' : '#2c4f1d');
    g.addColorStop(0.55, warm ? '#6f8e2e' : '#4e832c');
    g.addColorStop(1, warm ? '#a8b648' : '#7eb044');

    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(bx - w * 0.5, size);
    ctx.quadraticCurveTo(bx + bend * 0.35 - w * 0.25, size - h * 0.55, bx + bend, size - h);
    ctx.quadraticCurveTo(bx + bend * 0.35 + w * 0.25, size - h * 0.55, bx + w * 0.5, size);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

/** Procedural 256x256 alpha-cutout wildflower stem & petal spray texture. */
export function createWildflowerTexture(maxAniso = 4) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  const rng = makeRng(7719);

  const petals = ['#f6d448', '#eb6283', '#f5f1e4', '#e89d3c'];
  for (let i = 0; i < 11; i++) {
    const bx = 76 + rng() * 104;
    const tx = bx + (rng() - 0.5) * 90;
    const ty = 42 + rng() * 105;

    ctx.strokeStyle = '#3f6e27';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(bx, size);
    ctx.quadraticCurveTo((bx + tx) * 0.5, size * 0.65, tx, ty);
    ctx.stroke();

    const col = petals[i % petals.length];
    ctx.fillStyle = col;
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(tx + Math.cos(a) * 8, ty + Math.sin(a) * 8, 6.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#c98216';
    ctx.beginPath();
    ctx.arc(tx, ty, 4.8, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

/** Gently bent, root-flared organic tree trunk. */
function organicTrunk(baseR, topR, height, curveX, curveZ, radialSegs = 8) {
  const geo = new THREE.CylinderGeometry(topR, baseR, height, radialSegs, 6);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const vx = p.getX(i);
    const vy = p.getY(i);
    const vz = p.getZ(i);
    const t = Math.max(0, Math.min(1, (vy + height * 0.5) / height));
    const ang = Math.atan2(vz, vx);
    const rootLobe = 1 + Math.pow(1 - t, 3.0) * (0.48 + 0.24 * Math.sin(ang * 5.0));
    const bend = t * t;
    p.setXYZ(i, vx * rootLobe + bend * curveX, vy, vz * rootLobe + bend * curveZ);
  }
  geo.translate(0, height * 0.5 - 0.24, 0);
  geo.computeVertexNormals();
  return geo;
}

/** Curved bough card extending outward from trunk anchor at (0, yBase, 0). */
function boughCard(w, len, yBase, yaw, droopPitch, sag) {
  const geo = new THREE.PlaneGeometry(w, len, 2, 3);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i); // -len/2 (base) .. +len/2 (tip)
    const u = (y + len * 0.5) / len;
    // Slight natural arch along bough length + subtle cupping across width
    const zCurve = -sag * u * u + Math.abs(x / (w * 0.5)) * 0.16;
    p.setXYZ(i, x, y + len * 0.5, zCurve);
  }
  geo.rotateX(droopPitch);
  geo.rotateY(yaw);
  geo.translate(0, yBase, 0);
  return geo;
}

/** Angled leafy cluster card placed around crown center. */
function leafCard(w, h, cx, cy, cz, rx, ry, rz) {
  const geo = new THREE.PlaneGeometry(w, h, 2, 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    // Subtle dome curvature so cards catch rim light softly from all angles
    const bulge = (1 - (x * x) / (w * w * 0.5) - (y * y) / (h * h * 0.5)) * 0.24;
    p.setZ(i, bulge);
  }
  geo.rotateX(rx);
  geo.rotateY(ry);
  geo.rotateZ(rz);
  geo.translate(cx, cy, cz);
  return geo;
}

/**
 * Returns instanced geometries for a hyper-realistic Himalayan Deodar / Spruce pine tree:
 * - trunk: curved root-flared grooved bark trunk + lower branch stubs
 * - foliage: 34 multi-tiered drooping alpha-cutout needle-spray cards with baked spherical normals
 */
export function buildPineTreeLayers() {
  const trunkParts = [organicTrunk(0.36, 0.055, 7.6, 0.16, -0.09, 8)];
  for (let i = 0; i < 5; i++) {
    const b = new THREE.CylinderGeometry(0.03, 0.075, 1.55, 5);
    b.rotateZ(1.16);
    b.rotateY(i * 1.28 + 0.4);
    b.translate(0, 1.65 + i * 0.62, 0);
    trunkParts.push(b);
  }
  const trunk = mergeSimple(trunkParts);

  const cards = [];
  const tiers = [
    { y: 1.85, n: 6, w: 2.65, len: 2.90, pitch: 1.24, sag: 0.52, twist: 0.0 },
    { y: 2.65, n: 6, w: 2.38, len: 2.60, pitch: 1.18, sag: 0.46, twist: 0.52 },
    { y: 3.45, n: 5, w: 2.08, len: 2.28, pitch: 1.10, sag: 0.40, twist: 0.21 },
    { y: 4.25, n: 5, w: 1.78, len: 1.98, pitch: 0.99, sag: 0.34, twist: 0.85 },
    { y: 5.05, n: 5, w: 1.48, len: 1.70, pitch: 0.86, sag: 0.26, twist: 0.39 },
    { y: 5.82, n: 4, w: 1.18, len: 1.42, pitch: 0.68, sag: 0.18, twist: 0.72 },
    { y: 6.52, n: 3, w: 0.92, len: 1.25, pitch: 0.36, sag: 0.10, twist: 0.15 },
    { y: 7.05, n: 3, w: 0.72, len: 1.08, pitch: 0.20, sag: 0.06, twist: 0.95 },
  ];
  for (const t of tiers) {
    for (let i = 0; i < t.n; i++) {
      const yaw = t.twist + (i / t.n) * Math.PI * 2 + (Math.sin(i * 4.3 + t.y) * 0.18);
      const jitterPitch = t.pitch + Math.cos(i * 3.1 + t.y) * 0.09;
      cards.push(boughCard(t.w, t.len, t.y, yaw, jitterPitch, t.sag));
    }
  }
  const foliage = mergeSimple(cards);
  bakeSphericalNormals(foliage, 4.2, 3.2, 0.58);

  return { trunk, foliage };
}

/**
 * 3rd distinct species: tall, slender windswept Himalayan Alpine Spruce / Cypress
 * providing dramatic vertical variety against wider Deodar pines and Chinar trees.
 */
export function buildAlpineSpruceLayers() {
  const trunkParts = [organicTrunk(0.30, 0.04, 9.2, -0.14, 0.11, 7)];
  for (let i = 0; i < 4; i++) {
    const b = new THREE.CylinderGeometry(0.025, 0.055, 1.05, 5);
    b.rotateZ(-1.08);
    b.rotateY(i * 1.55 + 0.3);
    b.translate(0, 2.1 + i * 0.85, 0);
    trunkParts.push(b);
  }
  const trunk = mergeSimple(trunkParts);

  const cards = [];
  const tiers = [
    { y: 2.0, n: 5, w: 1.75, len: 1.95, pitch: 1.18, sag: 0.38, twist: 0.1 },
    { y: 2.9, n: 5, w: 1.58, len: 1.78, pitch: 1.12, sag: 0.34, twist: 0.6 },
    { y: 3.8, n: 5, w: 1.42, len: 1.62, pitch: 1.05, sag: 0.30, twist: 0.25 },
    { y: 4.7, n: 4, w: 1.28, len: 1.48, pitch: 0.96, sag: 0.25, twist: 0.85 },
    { y: 5.55, n: 4, w: 1.12, len: 1.32, pitch: 0.85, sag: 0.20, twist: 0.42 },
    { y: 6.4, n: 4, w: 0.96, len: 1.18, pitch: 0.72, sag: 0.16, twist: 0.92 },
    { y: 7.2, n: 3, w: 0.80, len: 1.05, pitch: 0.52, sag: 0.12, twist: 0.31 },
    { y: 7.95, n: 3, w: 0.64, len: 0.95, pitch: 0.30, sag: 0.08, twist: 0.74 },
    { y: 8.55, n: 2, w: 0.52, len: 0.92, pitch: 0.14, sag: 0.04, twist: 0.15 },
  ];
  for (const t of tiers) {
    for (let i = 0; i < t.n; i++) {
      const yaw = t.twist + (i / t.n) * Math.PI * 2 + Math.sin(i * 5.7 + t.y) * 0.2;
      const jitterPitch = t.pitch + Math.cos(i * 2.9 + t.y) * 0.08;
      cards.push(boughCard(t.w, t.len, t.y, yaw, jitterPitch, t.sag));
    }
  }
  const foliage = mergeSimple(cards);
  bakeSphericalNormals(foliage, 5.2, 3.8, 0.55);

  return { trunk, foliage };
}

/**
 * Returns instanced geometries for a hyper-realistic Himalayan Chinar / broadleaf valley tree:
 * - trunk: gnarled root-flared trunk + forked primary & secondary limbs
 * - foliage: 20 layered alpha-cutout serrated Chinar leaf cards with soft crown shading normals
 */
export function buildBroadleafTreeLayers() {
  const trunkParts = [
    organicTrunk(0.40, 0.16, 3.45, 0.18, 0.09, 8),
    (() => {
      const b = new THREE.CylinderGeometry(0.055, 0.135, 2.35, 6);
      b.rotateZ(-0.62);
      b.translate(0.78, 3.25, 0.14);
      return b;
    })(),
    (() => {
      const b = new THREE.CylinderGeometry(0.055, 0.125, 2.15, 6);
      b.rotateZ(0.58);
      b.rotateY(0.42);
      b.translate(-0.72, 3.12, -0.22);
      return b;
    })(),
    (() => {
      const b = new THREE.CylinderGeometry(0.05, 0.115, 2.05, 6);
      b.rotateX(0.54);
      b.translate(0.12, 3.18, 0.68);
      return b;
    })(),
    (() => {
      const b = new THREE.CylinderGeometry(0.045, 0.105, 1.9, 6);
      b.rotateX(-0.56);
      b.translate(-0.18, 3.28, -0.62);
      return b;
    })(),
  ];
  const trunk = mergeSimple(trunkParts);

  const cards = [];
  const centers = [
    [0.0, 4.35, 0.0, 2.45],
    [-1.08, 3.75, -0.45, 2.05],
    [1.12, 3.85, 0.35, 2.08],
    [0.12, 3.68, 1.05, 1.95],
    [-0.18, 3.82, -1.02, 1.95],
    [-0.78, 4.48, 0.62, 1.88],
    [0.75, 4.55, -0.58, 1.85],
    [0.0, 5.05, -0.1, 1.82],
  ];
  centers.forEach(([cx, cy, cz, sz], idx) => {
    const yawBase = idx * 0.92;
    cards.push(leafCard(sz, sz, cx, cy, cz, 0.28, yawBase, 0.14));
    cards.push(leafCard(sz * 0.96, sz * 0.96, cx, cy + 0.08, cz, -0.24, yawBase + 1.08, -0.12));
    if (idx < 4) {
      cards.push(leafCard(sz * 0.88, sz * 0.88, cx, cy + 0.14, cz, 1.15, yawBase + 0.45, 0.0));
    }
  });
  const foliage = mergeSimple(cards);
  bakeSphericalNormals(foliage, 4.15, 1.9, 0.68);

  return { trunk, foliage };
}

/** Crossed 3-plane botanical grass tuft card geometry (replaces solid cones). */
export function buildGrassTuftGeo() {
  const parts = [];
  for (let i = 0; i < 3; i++) {
    const g = new THREE.PlaneGeometry(0.95, 0.85, 1, 1);
    g.translate(0, 0.40, 0);
    g.rotateY((i / 3) * Math.PI);
    parts.push(g);
  }
  const merged = mergeSimple(parts);
  bakeSphericalNormals(merged, 0.45, 0.65, 1.0);
  return merged;
}

/** Crossed 3-plane leafy alpine shrub geometry (replaces icosahedron balls). */
export function buildShrubCardGeo() {
  const parts = [];
  for (let i = 0; i < 4; i++) {
    const g = new THREE.PlaneGeometry(1.45, 1.25, 1, 1);
    g.translate(0, 0.56, 0);
    g.rotateX(i % 2 === 0 ? 0.22 : -0.22);
    g.rotateY((i / 4) * Math.PI);
    parts.push(g);
  }
  const merged = mergeSimple(parts);
  bakeSphericalNormals(merged, 0.55, 0.8, 0.88);
  return merged;
}

/** Crossed 2-plane wildflower spray card geometry. */
export function buildWildflowerCardGeo() {
  const parts = [];
  for (let i = 0; i < 2; i++) {
    const g = new THREE.PlaneGeometry(0.75, 0.72, 1, 1);
    g.translate(0, 0.34, 0);
    g.rotateY((i / 2) * Math.PI + 0.3);
    parts.push(g);
  }
  const merged = mergeSimple(parts);
  bakeSphericalNormals(merged, 0.35, 0.5, 1.0);
  return merged;
}

/** Angular low-poly granite pebble/cobble geometry for grounded roadside gravel scatter. */
export function buildRoadsideStoneGeo() {
  const g = new THREE.DodecahedronGeometry(0.24, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const squash = y > 0 ? 0.58 : 0.42;
    const j = 0.85 + Math.sin(x * 13 + z * 17) * 0.18;
    p.setXYZ(i, x * j * 1.15, y * squash, z * j);
  }
  g.translate(0, 0.03, 0);
  g.computeVertexNormals();
  return g;
}

/** Smooth flattened wet river boulder geometry for mossy alpine stream & riverbanks. */
export function buildMossyBoulderGeo() {
  const g = new THREE.DodecahedronGeometry(1.0, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const n = 0.88 + Math.sin(x * 3.1 + z * 2.7) * 0.11 + Math.cos(y * 4.2 - x * 1.9) * 0.07;
    const flatY = y > 0 ? y * 0.56 : y * 0.42;
    p.setXYZ(i, x * n * 1.18, flatY * n, z * n * 0.96);
  }
  g.translate(0, 0.12, 0);
  g.computeVertexNormals();
  return g;
}

/**
 * Ultra-low-poly 2-plane crossed silhouette card (4 triangles total) matching the exact
 * height/width proportions of each hero tree species for seamless mid-distance LOD1 streaming.
 */
export function buildTreeLodGeo(type = 'pine') {
  const w = type === 'spruce' ? 3.8 : type === 'broadleaf' ? 5.6 : 5.4;
  const h = type === 'spruce' ? 9.4 : type === 'broadleaf' ? 6.6 : 7.8;
  const parts = [];
  for (let i = 0; i < 2; i++) {
    const p = new THREE.PlaneGeometry(w, h, 1, 1);
    p.translate(0, h * 0.5 - 0.24, 0);
    p.rotateY(i * Math.PI * 0.5);
    parts.push(p);
  }
  const merged = mergeSimple(parts);
  bakeSphericalNormals(merged, h * 0.52, h * 0.48, 0.55);
  return merged;
}

/** Procedural 256x256 alpha-cutout full-tree silhouette card for zero-pop LOD1 transitions. */
export function createTreeLodTexture(type = 'pine', maxAniso = 2) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  const rng = makeRng(type === 'spruce' ? 5511 : type === 'broadleaf' ? 6621 : 4419);

  // Subtle woody trunk inside silhouette base
  ctx.fillStyle = '#3b2b1e';
  ctx.fillRect(size * 0.465, type === 'broadleaf' ? size * 0.48 : size * 0.22, size * 0.07, size * 0.78);

  if (type === 'broadleaf') {
    // Airy rounded Chinar / birch cluster crown
    for (let i = 0; i < 38; i++) {
      const a = rng() * Math.PI * 2;
      const r = Math.pow(rng(), 0.65) * size * 0.34;
      const lx = size * 0.5 + Math.cos(a) * r;
      const ly = size * 0.38 + Math.sin(a) * r * 0.74;
      const rad = 16 + rng() * 20;
      const shade = ly < size * 0.34 ? 2 : ly < size * 0.48 ? 1 : 0;
      ctx.fillStyle = shade === 2 ? '#5d8639' : shade === 1 ? '#41692d' : '#2b4a20';
      ctx.beginPath();
      ctx.arc(lx, ly, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Tiered drooping conifer silhouette (wider Deodar pine vs narrow tall Alpine spruce)
    const tiers = type === 'spruce' ? 11 : 9;
    const maxW = type === 'spruce' ? size * 0.38 : size * 0.46;
    for (let t = 0; t < tiers; t++) {
      const u = t / (tiers - 1); // 0 top, 1 bottom
      const ty = size * (0.06 + u * 0.72);
      const tw = maxW * (0.18 + Math.pow(u, 0.85) * 0.82);
      const th = size * (type === 'spruce' ? 0.13 : 0.15);
      const col = u < 0.35 ? '#356145' : u < 0.70 ? '#244732' : '#183222';
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(size * 0.5, ty - th * 0.55);
      ctx.quadraticCurveTo(size * 0.5 + tw * 0.55, ty + th * 0.1, size * 0.5 + tw, ty + th * 0.65);
      ctx.lineTo(size * 0.5 + tw * 0.25, ty + th * 0.42);
      ctx.lineTo(size * 0.5, ty + th * 0.58);
      ctx.lineTo(size * 0.5 - tw * 0.25, ty + th * 0.42);
      ctx.lineTo(size * 0.5 - tw, ty + th * 0.65);
      ctx.quadraticCurveTo(size * 0.5 - tw * 0.55, ty + th * 0.1, size * 0.5, ty - th * 0.55);
      ctx.closePath();
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = Math.min(maxAniso, 2);
  tex.needsUpdate = true;
  return tex;
}

