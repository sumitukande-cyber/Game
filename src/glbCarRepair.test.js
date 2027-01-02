import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractNormalizedAttribute,
  orientAndNormalizeSuvCoords,
  detectSuvWheelHubs,
  isPointInFusedWheel,
  repairSuvGeometryBuffers,
  classifySuvTriangle,
  computeCpuBakedVertexRgb,
} from './glbCarRepair.js';

test('extractNormalizedAttribute unpacks quantized Int16/Uint16 InterleavedBufferAttributes accurately', () => {
  // Simulate stride-10 Int16 interleaved vertex buffer [pos(3)+pad(1), nrm(3)+pad(1), uv(2)]
  const rawI16 = new Int16Array(20);
  rawI16[0] = 32767; rawI16[1] = -16384; rawI16[2] = 0;
  rawI16[10] = -32767; rawI16[11] = 32767; rawI16[12] = 16384;
  const posAttr = {
    isInterleavedBufferAttribute: true,
    count: 2,
    offset: 0,
    normalized: true,
    data: { array: rawI16, stride: 10 },
  };
  const posOut = extractNormalizedAttribute(posAttr, 3);
  assert.ok(Math.abs(posOut[0] - 1.0) < 1e-4);
  assert.ok(Math.abs(posOut[1] - (-0.5)) < 1e-3);
  assert.ok(Math.abs(posOut[3] - (-1.0)) < 1e-4);

  const rawU16 = new Uint16Array(rawI16.buffer);
  rawU16[8] = 65535; rawU16[9] = 32768;
  rawU16[18] = 0; rawU16[19] = 16384;
  const uvAttr = {
    isInterleavedBufferAttribute: true,
    count: 2,
    offset: 8,
    normalized: true,
    data: { array: rawU16, stride: 10 },
  };
  const uvOut = extractNormalizedAttribute(uvAttr, 2);
  assert.ok(Math.abs(uvOut[0] - 1.0) < 1e-4);
  assert.ok(Math.abs(uvOut[1] - 0.5) < 1e-3);
  assert.equal(uvOut[2], 0);
});

test('orientAndNormalizeSuvCoords maps +X front to -Z, grounds minY=0, and scales length cleanly', () => {
  // Raw bounds: X from -1.0 (rear) to +1.0 (front), Y from -0.5 to +0.5, Z from -0.4 to +0.4
  const rawPos = new Float32Array([
    1.0, 0.0, 0.0,   // front nose
    -1.0, 0.5, 0.0,  // top rear
    0.0, -0.5, 0.4,  // bottom side
  ]);
  const rawNrm = new Float32Array([
    1, 0, 0,
    -1, 0, 0,
    0, 0, 1,
  ]);
  const res = orientAndNormalizeSuvCoords(rawPos, rawNrm, { targetLength: 4.48, rawForwardAxis: '+x' });

  // Front nose (+X -> -Z)
  assert.ok(res.positions[2] < -2.2, `expected front nose at -Z <= -2.2, got ${res.positions[2]}`);
  // Rear (+Z)
  assert.ok(res.positions[5] > 2.2, `expected rear at +Z >= 2.2, got ${res.positions[5]}`);
  // Grounded minY = 0
  assert.ok(Math.abs(res.bounds.minY) < 1e-6);
  assert.ok(Math.abs((res.bounds.maxZ - res.bounds.minZ) - 4.48) < 1e-4);
  // Front normal points along -Z
  assert.ok(res.normals[2] < -0.99);
});

test('detectSuvWheelHubs locates 4 wheel hubs and strips fused static wheel regions cleanly', () => {
  const pts = [];
  const bounds = { minX: -1.0, maxX: 1.0, minY: 0, maxY: 2.28, minZ: -2.24, maxZ: 2.24 };
  // Inject clusters near front & rear tire ground contact patches
  for (let i = 0; i < 30; i++) {
    const dz = ((i % 5) - 2) * 0.14;
    const dy = 0.02 + Math.floor(i / 5) * 0.04;
    pts.push(-0.88, dy, -1.36 + dz);
    pts.push(0.88, dy, -1.36 + dz);
    pts.push(-0.88, dy, 1.38 + dz);
    pts.push(0.88, dy, 1.38 + dz);
  }
  const hubs = detectSuvWheelHubs(new Float32Array(pts), bounds);
  assert.ok(Math.abs(hubs.frontZ - (-1.36)) < 0.08);
  assert.ok(Math.abs(hubs.rearZ - 1.38) < 0.08);
  assert.ok(hubs.radius >= 0.42 && hubs.radius <= 0.52);

  // Inside fused wheel drum -> stripped
  assert.equal(isPointInFusedWheel(-0.90, 0.35, -1.36, hubs), true);
  // Above wheel arch flare / main door center -> kept intact
  assert.equal(isPointInFusedWheel(-0.90, 1.20, -1.36, hubs), false);
  assert.equal(isPointInFusedWheel(0.0, 0.80, 0.0, hubs), false);
});

test('repairSuvGeometryBuffers welds UV seams, levels bumpy roof outliers, and recomputes smooth normals', () => {
  // Build two adjacent triangles sharing a split (duplicated) seam vertex at center, plus a roof bump
  const pos = new Float32Array([
    -0.3, 2.07, 0.2,
    0.0, 2.12, 0.5,   // vertex 1 (bumpy peak, split copy A)
    0.0, 2.07, 0.0,
    0.0, 2.12, 0.5,   // vertex 3 (bumpy peak, split copy B at identical position)
    0.3, 2.07, 0.2,
    0.0, 2.07, 0.0,
  ]);
  const indices = new Uint16Array([0, 1, 2, 3, 4, 5]);
  const hubs = { frontZ: -1.37, rearZ: 1.37, radius: 0.46, centerY: 0.46, trackX: 0.88 };

  const out = repairSuvGeometryBuffers(pos, indices, hubs, { iterations: 2, symmetryStrength: 0.5 });
  assert.ok(out.weldedVertexCount < 6, 'duplicate seam vertices must weld into shared graph');
  // Bumpy copy A and copy B stay locked together after repair (no UV seam tearing!)
  assert.ok(Math.abs(out.positions[3] - out.positions[9]) < 1e-6);
  assert.ok(Math.abs(out.positions[4] - out.positions[10]) < 1e-6);
  assert.ok(Math.abs(out.positions[5] - out.positions[11]) < 1e-6);
  // Roof bump was pulled closer to flat roof plane (2.075)
  assert.ok(out.positions[4] < 2.12, `expected roof bump repaired down from 2.12, got ${out.positions[4]}`);
  // Unit-length normals produced
  const nLen = Math.hypot(out.normals[3], out.normals[4], out.normals[5]);
  assert.ok(Math.abs(nLen - 1.0) < 1e-4);
});

test('classifySuvTriangle separates wheels, transparent glass, headlights, taillights, trim & paint', () => {
  const hubs = { frontZ: -1.37, rearZ: 1.37, radius: 0.46, centerY: 0.46, trackX: 0.88 };
  assert.equal(classifySuvTriangle({ cx: -0.90, cy: 0.35, cz: -1.37, nx: -1, ny: 0, nz: 0, rgb: [20, 20, 20], hubs }), 'strip');
  assert.equal(classifySuvTriangle({ cx: 0.0, cy: 1.72, cz: -0.55, nx: 0, ny: 0.52, nz: -0.85, rgb: [195, 212, 208], hubs }), 'glass');
  assert.equal(classifySuvTriangle({ cx: -0.68, cy: 1.12, cz: -1.96, nx: 0, ny: 0.1, nz: -0.98, rgb: [240, 244, 248], hubs }), 'headlight');
  assert.equal(classifySuvTriangle({ cx: 0.72, cy: 1.24, cz: 2.02, nx: 0.1, ny: 0, nz: 0.99, rgb: [215, 32, 28], hubs }), 'taillight');
  assert.equal(classifySuvTriangle({ cx: 0.0, cy: 2.20, cz: 0.40, nx: 0, ny: 1, nz: 0, rgb: [30, 32, 34], hubs }), 'trim');
  assert.equal(classifySuvTriangle({ cx: 0.85, cy: 1.20, cz: 0.10, nx: 1, ny: 0, nz: 0, rgb: [75, 86, 68], hubs }), 'paint');
});

test('computeCpuBakedVertexRgb outputs achromatic AO for paint and linear baked shading for trim', () => {
  const bounds = { minY: 0, maxY: 2.28 };
  const pCol = computeCpuBakedVertexRgb({ nx: 0, ny: 1, nz: 0, y: 1.8, bounds, rawRgb: [70, 82, 66], ormRgb: [220, 120, 20], mode: 'paint' });
  assert.equal(pCol[0], pCol[1]);
  assert.equal(pCol[1], pCol[2]);
  assert.ok(pCol[0] > 0.65 && pCol[0] <= 1.15);

  const tCol = computeCpuBakedVertexRgb({ nx: -0.5, ny: 0.7, nz: -0.4, y: 1.2, bounds, rawRgb: [35, 38, 42], ormRgb: [240, 90, 180], mode: 'trim' });
  assert.ok(tCol[0] >= 0 && tCol[0] <= 1);
  assert.ok(tCol[2] > tCol[0], 'cool metallic trim tint should preserve channel balance');
});
