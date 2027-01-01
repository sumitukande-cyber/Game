/**
 * One-Time Baked Photorealistic Metallic Paint & Rounded Car Geometry Kit.
 *
 * Designed specifically for crisp, glossy, studio-photographed vehicle surfaces
 * with ZERO live reflection / envMap / PBR overhead:
 *   - All specular softbox streaks, horizon reflection creases, metallic flake,
 *     and curved clearcoat shine are baked ONCE into lightweight CanvasTextures
 *     and locked to object-space geometry UVs (like a real photograph — the shine
 *     stays fixed on the sculpted curves instead of shifting live per frame).
 *   - All body shells, hoods, roofs, bumpers, fenders, lights, and wheels use
 *     smooth rounded ExtrudeGeometry bevels & curved profiles with smooth vertex
 *     normals so every edge gleams like stamped automotive sheet metal.
 */
import * as THREE from 'three';

function clamp(v, lo = 0, hi = 1) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1e-6));
  return t * t * (3 - 2 * t);
}

function hexToRgb(hex) {
  const n = Number(hex) >>> 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbStr(r, g, b, a = 1) {
  const rr = Math.round(clamp(r, 0, 255));
  const gg = Math.round(clamp(g, 0, 255));
  const bb = Math.round(clamp(b, 0, 255));
  return a >= 1 ? `rgb(${rr},${gg},${bb})` : `rgba(${rr},${gg},${bb},${a})`;
}

function mixRgb(a, b, t) {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

function hash2(x, y) {
  const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return h - Math.floor(h);
}

function setupBakedTex(canvas, { repeat = false } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.encoding = THREE.sRGBEncoding;
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Draws a studio-photographed metallic clearcoat gradient for ANY car paint hex
 * directly onto a reusable 2D canvas.
 * Special calibration preserves sculpted shine even on Gloss Black and Alpine White.
 */
export function drawMetallicPaintCanvas(canvas, hex) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const W = canvas.width;
  const H = canvas.height;

  const raw = hexToRgb(hex);
  const lum = (0.299 * raw[0] + 0.587 * raw[1] + 0.114 * raw[2]) / 255;

  // Lift ultra-dark paints (e.g. Gloss Black 0x020202) slightly into rich obsidian
  // so reflection bands pop dramatically instead of crushing flat black.
  const isVeryDark = lum < 0.11;
  const isVeryLight = lum > 0.72;
  const base = isVeryDark
    ? mixRgb(raw, [28, 34, 46], 0.72)
    : isVeryLight
      ? mixRgb(raw, [202, 212, 224], 0.24)
      : raw;

  const deepShadow = isVeryDark
    ? [6, 8, 13]
    : isVeryLight
      ? mixRgb(base, [96, 112, 132], 0.48)
      : mixRgb(base, [10, 14, 24], 0.62);

  const lowerFlop = isVeryDark
    ? [24, 31, 44]
    : isVeryLight
      ? mixRgb(base, [148, 162, 180], 0.30)
      : mixRgb(base, [18, 22, 34], 0.28);

  const groundBounce = isVeryDark
    ? [58, 52, 48]
    : mixRgb(base, [205, 188, 162], isVeryLight ? 0.22 : 0.28);

  const horizonDark = isVeryDark
    ? [8, 11, 18]
    : isVeryLight
      ? mixRgb(base, [76, 94, 118], 0.58)
      : mixRgb(base, [12, 16, 28], 0.54);

  const horizonLine = isVeryDark
    ? [196, 222, 255]
    : isVeryLight
      ? [252, 254, 255]
      : mixRgb(base, [234, 245, 255], 0.78);

  const upperMid = isVeryDark
    ? [46, 58, 78]
    : isVeryLight
      ? mixRgb(base, [236, 242, 250], 0.45)
      : mixRgb(base, [225, 238, 255], 0.34);

  const crownSky = isVeryDark
    ? [168, 198, 232]
    : isVeryLight
      ? [255, 255, 255]
      : mixRgb(base, [242, 249, 255], 0.64);

  // Remember: Canvas Y=0 is top (UV v=1.0), Y=H is bottom (UV v=0.0)
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0.00, rgbStr(255, 255, 255));
  g.addColorStop(0.07, rgbStr(...crownSky));
  g.addColorStop(0.18, rgbStr(...upperMid));
  g.addColorStop(0.27, rgbStr(...mixRgb(upperMid, [255, 255, 255], isVeryDark ? 0.62 : 0.52)));
  g.addColorStop(0.36, rgbStr(...mixRgb(base, [255, 255, 255], isVeryDark ? 0.30 : 0.20)));
  // Signature crisp automotive studio horizon crease right across curved shoulders & doors
  g.addColorStop(0.455, rgbStr(...horizonLine));
  g.addColorStop(0.485, rgbStr(...horizonDark));
  g.addColorStop(0.56, rgbStr(...mixRgb(base, [14, 18, 26], isVeryLight ? 0.16 : 0.30)));
  g.addColorStop(0.68, rgbStr(...lowerFlop));
  g.addColorStop(0.80, rgbStr(...groundBounce));
  g.addColorStop(0.91, rgbStr(...mixRgb(deepShadow, groundBounce, 0.22)));
  g.addColorStop(1.00, rgbStr(...deepShadow));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // Baked longitudinal tonal sweep so front/rear ends gleam differently from mid doors
  const hSweep = ctx.createLinearGradient(0, 0, W, 0);
  hSweep.addColorStop(0.00, 'rgba(255,255,255,0.16)');
  hSweep.addColorStop(0.22, 'rgba(255,255,255,0.03)');
  hSweep.addColorStop(0.48, 'rgba(255,255,255,0.20)');
  hSweep.addColorStop(0.74, 'rgba(10,16,28,0.10)');
  hSweep.addColorStop(1.00, 'rgba(255,255,255,0.14)');
  ctx.fillStyle = hSweep;
  ctx.fillRect(0, 0, W, H);

  // Diagonal studio softbox glare ribbons (locked to car like a studio photo!)
  const drawSoftboxBand = (x0, y0, x1, y1, widthPx, alpha) => {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.strokeStyle = `rgba(244,250,255,${alpha})`;
    ctx.lineWidth = widthPx;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
  };
  drawSoftboxBand(-20, H * 0.36, W + 20, H * 0.08, 34, isVeryDark ? 0.38 : 0.28);
  drawSoftboxBand(-10, H * 0.28, W + 20, H * 0.00, 11, isVeryDark ? 0.62 : 0.44);
  drawSoftboxBand(W * 0.08, H * 0.50, W * 0.92, H * 0.39, 10, isVeryDark ? 0.46 : 0.30);
  drawSoftboxBand(W * 0.02, H * 0.78, W * 0.98, H * 0.69, 9, isVeryDark ? 0.20 : 0.14);

  // Fine metallic paint flake micro-sparkle (baked once, zero live cost)
  const flakeCount = 950;
  for (let i = 0; i < flakeCount; i++) {
    const fx = hash2(i, 1.37) * W;
    const fy = hash2(i, 9.73) * H;
    const bright = hash2(i, 4.19);
    if (bright > 0.62) {
      const a = (isVeryDark ? 0.24 : 0.15) * ((bright - 0.62) / 0.38);
      ctx.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`;
      ctx.fillRect(fx, fy, 1.4, 1.4);
    } else if (bright < 0.22) {
      ctx.fillStyle = 'rgba(0,0,0,0.08)';
      ctx.fillRect(fx, fy, 1.5, 1.5);
    }
  }
}

/**
 * Reusable baked glossy metallic paint material controller.
 * Keeps shine radiant and fixed on the car even in shadow & under ACESFilmic 0.78 exposure.
 */
export function createBakedPaintController(initialHex = 0xe05a1b) {
  let canvas = null;
  let tex = null;
  let baseHex = initialHex;

  if (typeof document !== 'undefined') {
    canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    drawMetallicPaintCanvas(canvas, initialHex);
    tex = setupBakedTex(canvas, { repeat: false });
  }

  const baseDiffuse = 0.34;
  const baseEmissive = 1.04;

  const mat = new THREE.MeshLambertMaterial({
    color: new THREE.Color(baseDiffuse, baseDiffuse, baseDiffuse),
    map: tex || null,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: tex || null,
    emissiveIntensity: baseEmissive,
  });

  if (!tex) {
    mat.color.setHex(initialHex);
    mat.emissive.setHex(0x000000);
    mat.emissiveIntensity = 0;
  }

  return {
    mat,
    texture: tex,
    setColor(hex) {
      baseHex = hex;
      if (canvas && tex) {
        drawMetallicPaintCanvas(canvas, hex);
        tex.needsUpdate = true;
      } else {
        mat.color.setHex(hex);
      }
    },
    setDamageTint(sc = 1) {
      const f = clamp(sc, 0.36, 1.0);
      if (tex) {
        mat.color.setScalar(baseDiffuse * f);
        mat.emissiveIntensity = baseEmissive * f;
      } else {
        mat.color.setHex(baseHex).multiplyScalar(f);
      }
    },
    getBaseHex() {
      return baseHex;
    },
  };
}

/**
 * Creates a static baked studio chrome material (zero live reflections).
 */
export function createBakedChromeMaterial(tintHex = 0xffffff, intensity = 1.08) {
  let tex = null;
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0.00, '#ffffff');
    g.addColorStop(0.16, '#dde8f6');
    g.addColorStop(0.32, '#ffffff');
    g.addColorStop(0.46, '#6e7b8d');
    g.addColorStop(0.50, '#1e2530');
    g.addColorStop(0.55, '#8e9bad');
    g.addColorStop(0.70, '#e8ecf2');
    g.addColorStop(0.84, '#9a9080');
    g.addColorStop(1.00, '#444b54');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    // Diagonal studio gleam
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(-10, 46);
    ctx.lineTo(138, 10);
    ctx.stroke();
    tex = setupBakedTex(c);
  }
  const col = new THREE.Color(tintHex);
  return new THREE.MeshLambertMaterial({
    color: col.clone().multiplyScalar(0.32),
    map: tex || null,
    emissive: col.clone(),
    emissiveMap: tex || null,
    emissiveIntensity: tex ? intensity : 0,
  });
}

/**
 * Creates a static baked brushed-alloy metallic wheel rim material.
 * Tagged with userData.__isWheelRim = true so vehicleVisuals.js rim finishes work smoothly.
 */
export function createBakedRimMaterial(tintHex = 0xd2d8e0) {
  let tex = null;
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    const rg = ctx.createRadialGradient(64, 64, 6, 64, 64, 64);
    rg.addColorStop(0.00, '#f8fbff');
    rg.addColorStop(0.28, '#9aa6b5');
    rg.addColorStop(0.55, '#eef3f9');
    rg.addColorStop(0.78, '#7a8594');
    rg.addColorStop(0.92, '#ffffff');
    rg.addColorStop(1.00, '#5a6370');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, 128, 128);
    // Brushed metallic highlight wedges
    ctx.save();
    ctx.translate(64, 64);
    for (let i = 0; i < 6; i++) {
      ctx.rotate(Math.PI / 3);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(20,28,38,0.16)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 64, 0, 0.45);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    tex = setupBakedTex(c);
  }
  const mat = new THREE.MeshLambertMaterial({
    color: new THREE.Color(tintHex),
    map: tex || null,
    emissive: new THREE.Color(tintHex).multiplyScalar(0.58),
    emissiveMap: tex || null,
    emissiveIntensity: tex ? 0.92 : 0,
  });
  mat.userData.__isWheelRim = true;
  mat.name = 'baked_alloy_rim';
  return mat;
}

/**
 * Creates a glossy satin-dark automotive trim material (bumpers, claddings, pillars, arches).
 */
export function createBakedTrimMaterial(hex = 0x1d2129, gloss = 0.28) {
  let tex = null;
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    const col = hexToRgb(hex);
    const top = mixRgb(col, [180, 198, 222], gloss);
    const bot = mixRgb(col, [8, 10, 14], 0.45);
    const g = ctx.createLinearGradient(0, 0, 0, 64);
    g.addColorStop(0.0, rgbStr(...top));
    g.addColorStop(0.32, rgbStr(...mixRgb(col, [130, 146, 168], gloss * 0.65)));
    g.addColorStop(0.65, rgbStr(...col));
    g.addColorStop(1.0, rgbStr(...bot));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    tex = setupBakedTex(c);
  }
  return new THREE.MeshLambertMaterial({
    color: new THREE.Color(0.52, 0.52, 0.52),
    map: tex || null,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: tex || null,
    emissiveIntensity: tex ? 0.66 : 0,
  });
}

/**
 * Creates a baked glossy automotive tinted window material with fixed diagonal sky glare streaks.
 */
export function createBakedGlassMaterial() {
  let tex = null;
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0.00, '#09111b');
    g.addColorStop(0.18, '#1a334e');
    g.addColorStop(0.46, '#2f587d');
    g.addColorStop(0.54, '#0f2033');
    g.addColorStop(0.80, '#234261');
    g.addColorStop(1.00, '#0c1622');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);

    // Crisp diagonal sky / studio softbox glare streaks
    ctx.save();
    ctx.strokeStyle = 'rgba(225,244,255,0.68)';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(-10, 82);
    ctx.lineTo(106, -10);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,0.82)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(22, 118);
    ctx.lineTo(138, 16);
    ctx.stroke();
    ctx.restore();

    tex = setupBakedTex(c);
  }
  const baseColor = new THREE.Color(0x8fb4d4);
  const mat = new THREE.MeshLambertMaterial({
    color: baseColor.clone().multiplyScalar(0.45),
    map: tex || null,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: tex || null,
    emissiveIntensity: tex ? 0.88 : 0,
    transparent: true,
    opacity: 0.82,
  });
  mat.userData.baseColor = baseColor.clone();
  return mat;
}

/**
 * Creates a baked off-road tire rubber material with subtle tread shading.
 */
export function createBakedTireMaterial() {
  let tex = null;
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 64;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#181b20';
    ctx.fillRect(0, 0, 128, 64);
    for (let x = 0; x < 128; x += 12) {
      ctx.fillStyle = '#292e36';
      ctx.fillRect(x, 6, 7, 22);
      ctx.fillRect(x + 4, 34, 7, 24);
      ctx.fillStyle = '#0f1115';
      ctx.fillRect(x + 7, 0, 5, 64);
    }
    tex = setupBakedTex(c, { repeat: true });
    tex.repeat.set(3, 1);
  }
  return new THREE.MeshLambertMaterial({
    color: new THREE.Color(0x2d323a),
    map: tex || null,
    emissive: new THREE.Color(0x161920),
    emissiveIntensity: 0.25,
  });
}

/**
 * Creates a glowing baked projector LED headlight lens texture (round or bar style).
 */
export function createHeadlightLensMaterial(style = 'bar') {
  let tex = null;
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = style === 'round' ? 128 : 64;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#151b24';
    ctx.fillRect(0, 0, c.width, c.height);
    if (style === 'round') {
      const rg = ctx.createRadialGradient(64, 64, 8, 64, 64, 58);
      rg.addColorStop(0.0, '#ffffff');
      rg.addColorStop(0.42, '#fff5d4');
      rg.addColorStop(0.68, '#9ec4ea');
      rg.addColorStop(0.84, '#ffffff');
      rg.addColorStop(1.0, '#2a3342');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(64, 64, 56, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(64, 64, 48, 0.25, Math.PI * 2 - 0.25);
      ctx.stroke();
    } else {
      // Twin LED projector pods + DRL blade
      const drawPod = (px, py, r) => {
        const rg = ctx.createRadialGradient(px, py, 2, px, py, r);
        rg.addColorStop(0.0, '#ffffff');
        rg.addColorStop(0.45, '#fff4cf');
        rg.addColorStop(0.80, '#8fb8e6');
        rg.addColorStop(1.0, '#202938');
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      };
      drawPod(40, 30, 20);
      drawPod(88, 30, 20);
      ctx.fillStyle = '#eef8ff';
      ctx.fillRect(8, 48, 112, 8);
    }
    tex = setupBakedTex(c);
  }
  const m = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.0, 0.96, 0.86),
    map: tex || null,
  });
  m._i = 1.65;
  Object.defineProperty(m, 'emissiveIntensity', {
    get() { return this._i; },
    set(v) {
      this._i = v;
      const t = clamp(v / 1.65, 0.28, 1.15);
      this.color.setRGB(Math.min(1, t), Math.min(1, t * 0.96), Math.min(1, t * 0.85));
    },
  });
  return m;
}

/**
 * Creates a sleek glowing ruby-red LED taillight material.
 */
export function createTaillightLensMaterial() {
  let tex = null;
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 64;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#2a0808';
    ctx.fillRect(0, 0, 128, 64);
    const g = ctx.createLinearGradient(0, 8, 0, 56);
    g.addColorStop(0.0, '#ff8e72');
    g.addColorStop(0.35, '#ff1f1a');
    g.addColorStop(0.75, '#b80909');
    g.addColorStop(1.0, '#440505');
    ctx.fillStyle = g;
    ctx.fillRect(8, 10, 112, 44);
    ctx.fillStyle = 'rgba(255,220,210,0.82)';
    ctx.fillRect(14, 18, 100, 7);
    ctx.fillRect(14, 38, 100, 6);
    tex = setupBakedTex(c);
  }
  const m = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.95, 0.22, 0.16),
    map: tex || null,
  });
  m._i = 0.45;
  Object.defineProperty(m, 'emissiveIntensity', {
    get() { return this._i; },
    set(v) {
      this._i = v;
      const s = clamp(0.45 + v * 0.55, 0.35, 1.35);
      this.color.setRGB(Math.min(1, 0.96 * s), Math.min(1, 0.18 * s), Math.min(1, 0.14 * s));
    },
  });
  return m;
}

/**
 * Assigns object-space baked studio reflection UVs locked directly to the mesh surface.
 * - Upward-facing panels & roofs sit at v ≈ 0.85..0.98 (bright sky + softbox peak).
 * - Rounded bevel corners sweep cleanly through v ≈ 0.58..0.85 (crisp white shine band!).
 * - Vertical door/fender flanks cross v ≈ 0.44..0.56 (signature horizon chrome line!).
 * - Lower rockers fade down to deep metallic shadow & warm ground bounce (v ≈ 0.05..0.28).
 */
export function applyBakedCarUVs(geo, opts = {}) {
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const pos = geo.attributes.position;
  const nrm = geo.attributes.normal;
  const uv = new Float32Array(pos.count * 2);

  const minY = opts.minY !== undefined ? opts.minY : bb.min.y;
  const maxY = opts.maxY !== undefined ? opts.maxY : bb.max.y;
  const spanY = Math.max(0.05, maxY - minY);
  const minZ = opts.minZ !== undefined ? opts.minZ : bb.min.z;
  const maxZ = opts.maxZ !== undefined ? opts.maxZ : bb.max.z;
  const spanZ = Math.max(0.05, maxZ - minZ);
  const minX = bb.min.x;
  const maxX = bb.max.x;
  const spanX = Math.max(0.05, maxX - minX);

  const heightWeight = opts.heightWeight !== undefined ? opts.heightWeight : 0.28;
  const normalWeight = opts.normalWeight !== undefined ? opts.normalWeight : 0.42;

  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const nx = nrm.getX(i);
    const ny = nrm.getY(i);
    const nz = nrm.getZ(i);

    const hNorm = clamp((py - minY) / spanY);
    const zNorm = clamp((pz - minZ) / spanZ);
    const xNorm = clamp((px - minX) / spanX);

    // Slight diagonal bias so both left/right and front/back panels have rich sheen
    const tilt = nx * 0.045 - nz * 0.035;
    const v = clamp(0.32 + ny * normalWeight + hNorm * heightWeight + tilt, 0.02, 0.98);
    // Smooth horizontal coordinate along car surface
    const u = clamp(0.06 + (Math.abs(nx) > Math.abs(nz) ? zNorm : xNorm) * 0.88, 0.02, 0.98);

    uv[i * 2] = u;
    uv[i * 2 + 1] = v;
  }

  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

/**
 * Helper: rounded rectangle THREE.Shape centered at (0, 0).
 */
export function makeRoundedRectShape(w, h, r) {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const rad = Math.min(r, hw * 0.9, hh * 0.9);
  const s = new THREE.Shape();
  s.moveTo(-hw + rad, -hh);
  s.lineTo(hw - rad, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + rad);
  s.lineTo(hw, hh - rad);
  s.quadraticCurveTo(hw, hh, hw - rad, hh);
  s.lineTo(-hw + rad, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - rad);
  s.lineTo(-hw, -hh + rad);
  s.quadraticCurveTo(-hw, -hh, -hw + rad, -hh);
  return s;
}

/**
 * Smooth rounded-corner automotive box (ExtrudeGeometry with curved bevels).
 * Dimensions (w, h, d) represent the FINAL outer envelope (including bevels).
 */
export function makeRoundedBoxGeo(w, h, d, radius = 0.08, bevelSegs = 3, uvOpts = {}) {
  const b = Math.min(radius, w * 0.34, h * 0.34, d * 0.34);
  const innerW = Math.max(0.01, w - b * 2);
  const innerH = Math.max(0.01, h - b * 2);
  const innerD = Math.max(0.01, d - b * 2);
  const seg = Math.min(bevelSegs, 2);
  const shape = makeRoundedRectShape(innerW, innerH, Math.max(0.004, b * 0.95));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerD,
    bevelEnabled: true,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: seg,
    curveSegments: Math.max(2, seg + 1),
  });
  geo.center();
  applyBakedCarUVs(geo, uvOpts);
  return geo;
}

/**
 * Smooth sculpted side-profile automotive body shell.
 * `pointsYZ` is an ordered array of `[z, y]` pairs (negative Z = front of car, positive Z = rear)
 * forming a closed rounded silhouette!
 * Extruded across X to exact total `width` including smooth rounded side bevels.
 */
export function makeProfiledBodyGeo(pointsYZ, width, bevelRadius = 0.10, bevelSegs = 2, uvOpts = {}) {
  const b = Math.min(bevelRadius, width * 0.30);
  const innerW = Math.max(0.04, width - b * 2);
  const seg = Math.min(bevelSegs, 2);

  // Build smooth rounded polygon path via quadratic corner fillets
  const n = pointsYZ.length;
  const shape = new THREE.Shape();
  for (let i = 0; i < n; i++) {
    const prev = pointsYZ[(i - 1 + n) % n];
    const curr = pointsYZ[i];
    const next = pointsYZ[(i + 1) % n];

    const dx1 = prev[0] - curr[0];
    const dy1 = prev[1] - curr[1];
    const len1 = Math.hypot(dx1, dy1) || 1;
    const dx2 = next[0] - curr[0];
    const dy2 = next[1] - curr[1];
    const len2 = Math.hypot(dx2, dy2) || 1;

    const r = Math.min(curr[2] !== undefined ? curr[2] : 0.12, len1 * 0.42, len2 * 0.42);
    const p1x = curr[0] + (dx1 / len1) * r;
    const p1y = curr[1] + (dy1 / len1) * r;
    const p2x = curr[0] + (dx2 / len2) * r;
    const p2y = curr[1] + (dy2 / len2) * r;

    if (i === 0) shape.moveTo(p1x, p1y);
    else shape.lineTo(p1x, p1y);
    shape.quadraticCurveTo(curr[0], curr[1], p2x, p2y);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerW,
    bevelEnabled: true,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: seg,
    curveSegments: 5,
  });
  // Center extrusion depth along Z first, then rotate so profile sits in Y-Z and depth runs along X!
  geo.translate(0, 0, -innerW * 0.5);
  geo.rotateY(-Math.PI / 2);
  applyBakedCarUVs(geo, uvOpts);
  return geo;
}

/**
 * Curved flared wheel arch fender lip sitting over each wheel.
 */
export function makeFenderArchGeo(innerR, outerR, depth, arcSpan = Math.PI * 0.96, bevel = 0.03) {
  const half = arcSpan * 0.5;
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outerR, Math.PI * 0.5 - half, Math.PI * 0.5 + half, false);
  shape.absarc(0, 0, innerR, Math.PI * 0.5 + half, Math.PI * 0.5 - half, true);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.02, depth - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: Math.min(bevel, (outerR - innerR) * 0.35),
    bevelSegments: 1,
    curveSegments: 10,
  });
  geo.translate(0, 0, -(depth - bevel * 2) * 0.5);
  geo.rotateY(-Math.PI / 2);
  applyBakedCarUVs(geo);
  return geo;
}

/**
 * Merges direct child meshes of `group` that share the exact same material
 * into a single BufferGeometry per material — cuts vehicle draw calls by ~6–8x
 * while keeping protected/detachable meshes completely untouched.
 */
export function batchDirectMeshesByMaterial(group, skipSet = null) {
  group.updateMatrixWorld(true);
  const buckets = new Map();
  const toRemove = [];

  for (const child of group.children) {
    if (!child.isMesh || !child.material || Array.isArray(child.material)) continue;
    if (skipSet && skipSet.has(child)) continue;
    const g = child.geometry;
    if (!g || !g.attributes.position) continue;
    const mat = child.material;
    if (!buckets.has(mat)) buckets.set(mat, []);
    buckets.get(mat).push(child);
  }

  for (const [mat, meshes] of buckets.entries()) {
    if (meshes.length < 2) continue;
    let totalVerts = 0;
    const prepared = [];
    for (const m of meshes) {
      const clone = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      clone.applyMatrix4(m.matrix);
      if (!clone.attributes.normal) clone.computeVertexNormals();
      const cnt = clone.attributes.position.count;
      if (!clone.attributes.uv) {
        clone.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(cnt * 2), 2));
      }
      prepared.push(clone);
      totalVerts += cnt;
    }
    const posArr = new Float32Array(totalVerts * 3);
    const nrmArr = new Float32Array(totalVerts * 3);
    const uvArr = new Float32Array(totalVerts * 2);
    let offset = 0;
    for (const g of prepared) {
      const cnt = g.attributes.position.count;
      posArr.set(g.attributes.position.array, offset * 3);
      nrmArr.set(g.attributes.normal.array, offset * 3);
      uvArr.set(g.attributes.uv.array, offset * 2);
      offset += cnt;
      g.dispose();
    }
    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    merged.setAttribute('normal', new THREE.BufferAttribute(nrmArr, 3));
    merged.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
    const batchMesh = new THREE.Mesh(merged, mat);
    group.add(batchMesh);
    for (const m of meshes) {
      toRemove.push(m);
    }
  }
  for (const m of toRemove) {
    group.remove(m);
  }
}

/**
 * Adds a rounded mesh with optional baked UV override to `parent`.
 */
export function addRoundedBox(parent, w, h, d, radius, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, segs = 3) {
  const m = new THREE.Mesh(makeRoundedBoxGeo(w, h, d, radius, segs), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

/**
 * Builds a sleek rounded alloy wheel with:
 *   - Rounded torus tire shoulders + tread cylinder
 *   - Deep-dish chrome outer barrel ring
 *   - Sculpted multi-spoke star alloy wheel (`spokeCount`: 5, 6, 8)
 *   - Center hub cap with lug accents
 *   - Inner brake rotor disc + performance brake caliper (non-spinning!)
 */
export function makeSmoothAlloyWheel({
  radius = 0.46,
  width = 0.34,
  tireMat,
  rimMat,
  chromeMat,
  hubMat,
  rotorMat,
  caliperMat,
  caliperColor = 0xd9261c,
  spokeCount = 6,
  baseY = radius,
}) {
  const mount = new THREE.Group();
  const steerPivot = new THREE.Group();
  const spinGroup = new THREE.Group();
  mount.add(steerPivot);
  steerPivot.add(spinGroup);

  // Smooth rounded tire carcass (24 radial segments for true circular look)
  const tireCore = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, width * 0.80, 24),
    tireMat
  );
  tireCore.rotation.z = Math.PI / 2;
  spinGroup.add(tireCore);

  // Rounded tire shoulder rings on both sidewalls
  const shoulderGeo = new THREE.TorusGeometry(radius * 0.78, radius * 0.22, 8, 22);
  shoulderGeo.rotateY(Math.PI / 2);
  for (const sx of [-1, 1]) {
    const sh = new THREE.Mesh(shoulderGeo, tireMat);
    sh.position.x = sx * width * 0.28;
    sh.scale.set(0.62, 1.0, 1.0);
    spinGroup.add(sh);
  }

  // Deep-dish polished outer rim lip barrel
  const rimR = radius * 0.62;
  const barrelMat = chromeMat || rimMat;
  const lipGeo = new THREE.TorusGeometry(rimR, radius * 0.055, 8, 22);
  lipGeo.rotateY(Math.PI / 2);
  for (const sx of [-1, 1]) {
    const lip = new THREE.Mesh(lipGeo, barrelMat);
    lip.position.x = sx * (width * 0.45);
    spinGroup.add(lip);
  }

  // Inner alloy drum
  const drum = new THREE.Mesh(
    new THREE.CylinderGeometry(rimR * 0.96, rimR * 0.96, width * 0.82, 20),
    new THREE.MeshBasicMaterial({ color: 0x161920 })
  );
  drum.rotation.z = Math.PI / 2;
  spinGroup.add(drum);

  // Sculpted alloy spokes (visible on both outer and inner wheel faces)
  const spokeGeo = new THREE.BoxGeometry(width * 0.14, rimR * 0.82, radius * (spokeCount >= 8 ? 0.095 : 0.135));
  for (let i = 0; i < spokeCount; i++) {
    const ang = (i / spokeCount) * Math.PI * 2;
    const spOuterL = new THREE.Mesh(spokeGeo, rimMat);
    spOuterL.position.set(-width * 0.36, Math.cos(ang) * rimR * 0.46, Math.sin(ang) * rimR * 0.46);
    spOuterL.rotation.x = ang;
    const spOuterR = new THREE.Mesh(spokeGeo, rimMat);
    spOuterR.position.set(width * 0.36, Math.cos(ang) * rimR * 0.46, Math.sin(ang) * rimR * 0.46);
    spOuterR.rotation.x = ang;
    spinGroup.add(spOuterL);
    spinGroup.add(spOuterR);
  }

  // Metallic center hub cap + recessed lug ring on both faces
  const hubGeo = new THREE.CylinderGeometry(radius * 0.19, radius * 0.21, width * 0.96, 12).rotateZ(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, hubMat);
  spinGroup.add(hub);
  const capGeo = new THREE.CylinderGeometry(radius * 0.11, radius * 0.11, width * 1.00, 12).rotateZ(Math.PI / 2);
  const cap = new THREE.Mesh(capGeo, barrelMat);
  spinGroup.add(cap);

  // Non-spinning brake rotor disc & performance caliper inside wheel
  const rMat = rotorMat || createBakedChromeMaterial(0x98a2b0, 0.72);
  const rotor = new THREE.Mesh(
    new THREE.CylinderGeometry(rimR * 0.72, rimR * 0.72, width * 0.24, 18).rotateZ(Math.PI / 2),
    rMat
  );
  steerPivot.add(rotor);

  const cMat = caliperMat || createBakedTrimMaterial(caliperColor, 0.42);
  const caliper = new THREE.Mesh(
    makeRoundedBoxGeo(width * 0.34, rimR * 0.44, rimR * 0.32, 0.03, 2),
    cMat
  );
  caliper.position.set(0, rimR * 0.14, rimR * 0.48);
  steerPivot.add(caliper);

  // Batch identical wheel materials (tire shoulders + spokes + caps) for mobile GPU speed
  batchDirectMeshesByMaterial(spinGroup);

  return { mount, steerPivot, spinGroup, baseY, radius };
}
