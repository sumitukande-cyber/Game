/**
 * Deterministic 2D procedural noise utilities (zero external dependencies).
 * Provides value noise, Perlin-style gradient noise, fBm, ridged multifractal,
 * domain-warped fBm, strictly periodic tileable fBm, and seamless normal maps.
 */

export function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(t) {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

/** Quintic fade curve (zero first & second derivatives at grid edges). */
export function fade(t) {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/** Deterministic integer hash returning a value in [0, 1). */
export function hash2(ix, iz, seed = 0) {
  let h = (Math.imul(ix | 0, 374761393) + Math.imul(iz | 0, 668265263) + Math.imul(seed | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) | 0;
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

function gradDot(ix, iz, dx, dz, seed) {
  const angle = hash2(ix, iz, seed) * Math.PI * 2;
  return Math.cos(angle) * dx + Math.sin(angle) * dz;
}

/** Smooth 2D value noise in [-1, 1]. */
export function valueNoise2D(x, z, seed = 0) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = fade(x - ix);
  const fz = fade(z - iz);

  const a = hash2(ix, iz, seed);
  const b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed);
  const d = hash2(ix + 1, iz + 1, seed);

  return lerp(lerp(a, b, fx), lerp(c, d, fx), fz) * 2 - 1;
}

/** Smooth 2D Perlin-style gradient noise in roughly [-1, 1]. */
export function gradientNoise2D(x, z, seed = 0) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const dx = x - ix;
  const dz = z - iz;
  const u = fade(dx);
  const v = fade(dz);

  const n00 = gradDot(ix, iz, dx, dz, seed);
  const n10 = gradDot(ix + 1, iz, dx - 1, dz, seed);
  const n01 = gradDot(ix, iz + 1, dx, dz - 1, seed);
  const n11 = gradDot(ix + 1, iz + 1, dx - 1, dz - 1, seed);

  // Scale by ~1.414 so peaks reach near [-1, 1].
  return clamp(lerp(lerp(n00, n10, u), lerp(n01, n11, u), v) * 1.41421356, -1, 1);
}

/** Multi-octave Fractal Brownian Motion in roughly [-1, 1]. */
export function fbm2D(x, z, { octaves = 4, lacunarity = 2.02, gain = 0.5, seed = 0 } = {}) {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += gradientNoise2D(x * freq, z * freq, seed + i * 97) * amp;
    norm += amp;
    freq *= lacunarity;
    amp *= gain;
  }
  return norm > 0 ? sum / norm : 0;
}

/** Ridged multifractal noise in [0, 1] for sharp alpine ridges and rock strata. */
export function ridgedNoise2D(x, z, { octaves = 4, lacunarity = 2.05, gain = 0.5, seed = 101 } = {}) {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let freq = 1;
  let weight = 1;
  for (let i = 0; i < octaves; i++) {
    let signal = 1 - Math.abs(gradientNoise2D(x * freq, z * freq, seed + i * 131));
    signal = signal * signal * weight;
    weight = clamp(signal * 1.8, 0.25, 1);
    sum += signal * amp;
    norm += amp;
    freq *= lacunarity;
    amp *= gain;
  }
  return clamp(norm > 0 ? sum / norm : 0, 0, 1);
}

/** Domain-warped fBm for organic contours, erosion channels, and biome borders. */
export function warpedFbm2D(
  x,
  z,
  { octaves = 4, lacunarity = 2.0, gain = 0.5, warpStrength = 0.65, warpFreq = 0.85, seed = 211 } = {}
) {
  const wx = fbm2D(x * warpFreq, z * warpFreq, { octaves: 2, seed: seed + 31 });
  const wz = fbm2D(x * warpFreq + 5.2, z * warpFreq + 1.3, { octaves: 2, seed: seed + 67 });
  return fbm2D(x + wx * warpStrength, z + wz * warpStrength, { octaves, lacunarity, gain, seed });
}

/** Strictly periodic 2D gradient noise over period [0, period) in [-1, 1]. */
export function periodicGradientNoise2D(x, z, period, seed = 0) {
  const p = Math.max(1, Math.round(period));
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const dx = x - ix;
  const dz = z - iz;
  const u = fade(dx);
  const v = fade(dz);

  const x0 = ((ix % p) + p) % p;
  const x1 = (x0 + 1) % p;
  const z0 = ((iz % p) + p) % p;
  const z1 = (z0 + 1) % p;

  const n00 = gradDot(x0, z0, dx, dz, seed);
  const n10 = gradDot(x1, z0, dx - 1, dz, seed);
  const n01 = gradDot(x0, z1, dx, dz - 1, seed);
  const n11 = gradDot(x1, z1, dx - 1, dz - 1, seed);

  return clamp(lerp(lerp(n00, n10, u), lerp(n01, n11, u), v) * 1.41421356, -1, 1);
}

/**
 * Tileable multi-octave fBm over UV in [0, 1)^2.
 * Guarantees value(0, v) === value(1, v) and value(u, 0) === value(u, 1).
 */
export function tileableFbm2D(u, v, basePeriod = 4, octaves = 4, gain = 0.5, seed = 0) {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let period = Math.max(1, Math.round(basePeriod));
  for (let i = 0; i < octaves; i++) {
    sum += periodicGradientNoise2D(u * period, v * period, period, seed + i * 73) * amp;
    norm += amp;
    period *= 2;
    amp *= gain;
  }
  return norm > 0 ? sum / norm : 0;
}

/** Tileable ridged noise over UV in [0, 1)^2, returning [0, 1]. */
export function tileableRidged2D(u, v, basePeriod = 4, octaves = 4, gain = 0.5, seed = 53) {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let period = Math.max(1, Math.round(basePeriod));
  for (let i = 0; i < octaves; i++) {
    const s = 1 - Math.abs(periodicGradientNoise2D(u * period, v * period, period, seed + i * 109));
    sum += s * s * amp;
    norm += amp;
    period *= 2;
    amp *= gain;
  }
  return clamp(norm > 0 ? sum / norm : 0, 0, 1);
}

/**
 * Converts a periodic scalar height field (size x size) into a seamless RGBA
 * tangent-space normal map Uint8Array using an isotropic Scharr gradient kernel.
 */
export function createNormalMapFromHeight(heightField, size, strength = 2.0) {
  const data = new Uint8Array(size * size * 4);
  const idx = (x, y) => ((y + size) % size) * size + ((x + size) % size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Scharr kernel (3 / 10 / 3) gives superior rotational isotropy vs Sobel (1 / 2 / 1)
      const tl = heightField[idx(x - 1, y - 1)];
      const t = heightField[idx(x, y - 1)];
      const tr = heightField[idx(x + 1, y - 1)];
      const l = heightField[idx(x - 1, y)];
      const r = heightField[idx(x + 1, y)];
      const bl = heightField[idx(x - 1, y + 1)];
      const b = heightField[idx(x, y + 1)];
      const br = heightField[idx(x + 1, y + 1)];

      const dX = (3 * tr + 10 * r + 3 * br - (3 * tl + 10 * l + 3 * bl)) * (strength * 0.25);
      const dY = (3 * bl + 10 * b + 3 * br - (3 * tl + 10 * t + 3 * tr)) * (strength * 0.25);
      const invLen = 1 / Math.hypot(dX, dY, 1);

      const nx = -dX * invLen;
      const ny = -dY * invLen;
      const nz = invLen;

      const o = (y * size + x) * 4;
      data[o] = Math.round((nx * 0.5 + 0.5) * 255);
      data[o + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[o + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[o + 3] = 255;
    }
  }
  return data;
}

/**
 * Blends a base tangent-space RGBA normal map with a detail tangent-space normal map
 * using whiteout blending (preserves crisp micro-relief without flattening slopes).
 */
export function blendNormals(baseRgba, detailRgba, detailWeight = 0.65) {
  const len = baseRgba.length;
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i += 4) {
    const bx = (baseRgba[i] / 255) * 2 - 1;
    const by = (baseRgba[i + 1] / 255) * 2 - 1;
    const bz = (baseRgba[i + 2] / 255) * 2 - 1;

    const dx = ((detailRgba[i] / 255) * 2 - 1) * detailWeight;
    const dy = ((detailRgba[i + 1] / 255) * 2 - 1) * detailWeight;
    const dz = (detailRgba[i + 2] / 255) * 2 - 1;

    const nx = bx + dx;
    const ny = by + dy;
    const nz = Math.max(0.05, bz * Math.max(0.2, dz));
    const inv = 1 / Math.hypot(nx, ny, nz);

    out[i] = Math.round((nx * inv * 0.5 + 0.5) * 255);
    out[i + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
    out[i + 2] = Math.round((nz * inv * 0.5 + 0.5) * 255);
    out[i + 3] = 255;
  }
  return out;
}

/**
 * Converts a linear RGBA roughness map into a matching specular intensity map
 * (brighter = smoother/glossier, darker = rougher/matte) with alpha preserved.
 */
export function invertRoughnessToSpecular(roughRgba) {
  const out = new Uint8Array(roughRgba.length);
  for (let i = 0; i < roughRgba.length; i += 4) {
    const r = roughRgba[i] / 255;
    const s = Math.round(clamp(1 - r, 0, 1) * 255);
    out[i] = s;
    out[i + 1] = s;
    out[i + 2] = s;
    out[i + 3] = 255;
  }
  return out;
}

/**
 * Computes horizon-based ambient occlusion (sky visibility) for a (gridN+1)x(gridN+1)
 * heightfield. Returns a Float32Array in [minAO, 1.0], where valleys, riverbanks,
 * and cliff bases darken naturally while exposed ridges stay bright.
 */
export function computeHeightFieldAO(heights, gridN, cellSize, strength = 1.0, minAO = 0.42) {
  const stride = gridN + 1;
  const out = new Float32Array(stride * stride);
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ];
  const steps = [1, 3, 6];

  for (let j = 0; j <= gridN; j++) {
    for (let i = 0; i <= gridN; i++) {
      const h0 = heights[j * stride + i];
      let occSum = 0;
      for (let d = 0; d < 8; d++) {
        const dx = dirs[d][0];
        const dz = dirs[d][1];
        let maxSin = 0;
        for (let s = 0; s < steps.length; s++) {
          const r = steps[s];
          const ni = clamp(i + dx * r, 0, gridN);
          const nj = clamp(j + dz * r, 0, gridN);
          const dist = Math.hypot((ni - i) * cellSize, (nj - j) * cellSize);
          if (dist <= 0) continue;
          const dh = heights[nj * stride + ni] - h0;
          if (dh > 0) {
            const sinAngle = dh / Math.hypot(dh, dist * 0.9);
            if (sinAngle > maxSin) maxSin = sinAngle;
          }
        }
        occSum += maxSin;
      }
      const occ = (occSum / 8) * strength;
      out[j * stride + i] = clamp(1 - occ, minAO, 1);
    }
  }
  return out;
}
