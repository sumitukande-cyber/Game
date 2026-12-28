import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hash2,
  valueNoise2D,
  gradientNoise2D,
  fbm2D,
  ridgedNoise2D,
  warpedFbm2D,
  tileableFbm2D,
  tileableRidged2D,
  createNormalMapFromHeight,
  blendNormals,
  invertRoughnessToSpecular,
  computeHeightFieldAO,
} from './noise.js';

test('hash2 is deterministic and strictly bounded in [0, 1)', () => {
  const a = hash2(12, -34, 7);
  const b = hash2(12, -34, 7);
  assert.equal(a, b);
  assert.ok(a >= 0 && a < 1);
  assert.notEqual(hash2(12, -34, 7), hash2(13, -34, 7));
});

test('valueNoise2D and gradientNoise2D stay finite and bounded in [-1, 1]', () => {
  for (let i = -20; i <= 20; i++) {
    const x = i * 0.37;
    const z = i * -0.53;
    const vn = valueNoise2D(x, z, 11);
    const gn = gradientNoise2D(x, z, 11);
    assert.ok(Number.isFinite(vn) && vn >= -1 && vn <= 1);
    assert.ok(Number.isFinite(gn) && gn >= -1 && gn <= 1);
  }
});

test('fbm2D, ridgedNoise2D, and warpedFbm2D are deterministic and properly ranged', () => {
  const f1 = fbm2D(3.1, -7.4, { octaves: 5, seed: 42 });
  const f2 = fbm2D(3.1, -7.4, { octaves: 5, seed: 42 });
  assert.equal(f1, f2);
  assert.ok(f1 >= -1 && f1 <= 1);

  const r = ridgedNoise2D(4.8, 2.2, { octaves: 4, seed: 99 });
  assert.ok(r >= 0 && r <= 1);

  const w = warpedFbm2D(1.5, -2.5, { octaves: 4, warpStrength: 0.7, seed: 21 });
  assert.ok(w >= -1 && w <= 1);
});

test('tileableFbm2D and tileableRidged2D match exactly across periodic boundaries', () => {
  for (const t of [0, 0.13, 0.47, 0.89]) {
    const u0 = tileableFbm2D(0, t, 4, 4, 0.5, 19);
    const u1 = tileableFbm2D(1, t, 4, 4, 0.5, 19);
    const v0 = tileableFbm2D(t, 0, 4, 4, 0.5, 19);
    const v1 = tileableFbm2D(t, 1, 4, 4, 0.5, 19);
    assert.ok(Math.abs(u0 - u1) < 1e-6);
    assert.ok(Math.abs(v0 - v1) < 1e-6);

    const r0 = tileableRidged2D(0, t, 4, 3, 0.5, 31);
    const r1 = tileableRidged2D(1, t, 4, 3, 0.5, 31);
    assert.ok(Math.abs(r0 - r1) < 1e-6);
  }
});

test('createNormalMapFromHeight produces valid unit-length RGB normals with alpha 255', () => {
  const size = 16;
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      height[y * size + x] = tileableFbm2D(x / size, y / size, 2, 3, 0.5, 5);
    }
  }
  const normals = createNormalMapFromHeight(height, size, 1.5);
  assert.equal(normals.length, size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const nx = (normals[i * 4] / 255) * 2 - 1;
    const ny = (normals[i * 4 + 1] / 255) * 2 - 1;
    const nz = (normals[i * 4 + 2] / 255) * 2 - 1;
    const len = Math.hypot(nx, ny, nz);
    assert.ok(Math.abs(len - 1) < 0.03, `expected unit normal, got ${len}`);
    assert.ok(nz > 0, 'tangent-space normal z should face outward');
    assert.equal(normals[i * 4 + 3], 255);
  }
});

test('blendNormals combines tangent-space maps into unit-length outward normals', () => {
  const size = 16;
  const h1 = new Float32Array(size * size);
  const h2 = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      h1[y * size + x] = tileableFbm2D(x / size, y / size, 2, 2, 0.5, 3);
      h2[y * size + x] = tileableRidged2D(x / size, y / size, 6, 2, 0.5, 29);
    }
  }
  const n1 = createNormalMapFromHeight(h1, size, 1.2);
  const n2 = createNormalMapFromHeight(h2, size, 1.8);
  const blended = blendNormals(n1, n2, 0.7);
  assert.equal(blended.length, size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const nx = (blended[i * 4] / 255) * 2 - 1;
    const ny = (blended[i * 4 + 1] / 255) * 2 - 1;
    const nz = (blended[i * 4 + 2] / 255) * 2 - 1;
    const len = Math.hypot(nx, ny, nz);
    assert.ok(Math.abs(len - 1) < 0.03, `expected unit blended normal, got ${len}`);
    assert.ok(nz > 0, 'blended normal z must face outward');
    assert.equal(blended[i * 4 + 3], 255);
  }
});

test('invertRoughnessToSpecular maps glossy/matte values linearly with alpha 255', () => {
  const rough = new Uint8Array([0, 0, 0, 255, 255, 255, 255, 255, 64, 64, 64, 255]);
  const spec = invertRoughnessToSpecular(rough);
  assert.deepEqual(
    Array.from(spec),
    [255, 255, 255, 255, 0, 0, 0, 255, 191, 191, 191, 255]
  );
});

test('computeHeightFieldAO darkens concave pit relative to flat plain and peak', () => {
  const N = 10;
  const stride = N + 1;
  const h = new Float32Array(stride * stride);
  for (let j = 0; j <= N; j++) {
    for (let i = 0; i <= N; i++) {
      const dx = i - 5;
      const dz = j - 5;
      h[j * stride + i] = 0.12 * (dx * dx + dz * dz); // realistic parabolic bowl
    }
  }
  const ao = computeHeightFieldAO(h, N, 2, 1.0, 0.35);
  const centerAO = ao[5 * stride + 5];
  const cornerAO = ao[0 * stride + 0];
  assert.ok(centerAO >= 0.35 && centerAO <= 1);
  assert.ok(cornerAO >= 0.35 && cornerAO <= 1);
  assert.ok(centerAO < cornerAO, `expected pit AO (${centerAO}) < corner AO (${cornerAO})`);
});
