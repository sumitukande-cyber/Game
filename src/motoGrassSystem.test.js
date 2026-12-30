import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildMotoTreeGeometries } from './motoVegBuilder.js';
import {
  computeTuftGroundAnchor,
  buildGrassChunkBuffers,
  build20xGrassClusterGeometry,
  generate20xGrassFieldSpec,
} from './motoGrassSystem.js';

function countTris(geo) {
  return geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3;
}

test('Moto G57 trees stay under 250 triangles and root below ground', () => {
  for (const sp of ['pine', 'oak', 'birch', 'ash', 'willow']) {
    const { barkGeo, leafGeo, trunkR } = buildMotoTreeGeometries(sp);
    const totalTris = countTris(barkGeo) + countTris(leafGeo);
    assert.ok(totalTris > 40 && totalTris < 250, `${sp} tris (${totalTris}) must be crisp and under 250`);
    assert.ok(barkGeo.boundingBox.min.y <= -0.20, `${sp} bark root must embed >= 0.20m`);
    assert.ok(trunkR > 0.2, `${sp} trunkR must be positive`);
  }
});

test('computeTuftGroundAnchor aligns normal sign and strictly anchors below lowest slope edge', () => {
  // Slope rising along +Z (z=10 -> h=6): terrain faces toward -Z
  const hSlope = (x, z) => 2.0 + 0.6 * z + 0.25 * x;
  const anchor = computeTuftGroundAnchor(0, 0, 0.4, hSlope, 0.055);
  assert.ok(anchor.y <= anchor.minH - 0.055, 'anchor root y must sit below lowest perimeter sample');
  assert.ok(anchor.nz < 0, 'normal Z must face downhill (-Z) when height rises toward +Z');
  assert.ok(anchor.nx < 0, 'normal X must face downhill (-X) when height rises toward +X');
  assert.ok(anchor.ny > 0, 'normal Y must point upward');
});

test('buildGrassChunkBuffers embeds every blade base vertex strictly at or below terrain height', () => {
  const hHill = (x, z) => 3.5 + 0.55 * x - 0.48 * z + 0.35 * Math.sin(x * 0.4);
  const tufts = [];
  for (let i = 0; i < 40; i++) {
    tufts.push({
      x: (i % 8) * 1.3 - 4,
      z: Math.floor(i / 8) * 1.3 - 3,
      w: 0.48,
      h: 0.56,
      yaw: i * 0.7,
      species: i & 3,
      shade: 0.95,
    });
  }
  const buf = buildGrassChunkBuffers(tufts, hHill, { embed: 0.055, segments: 3 });
  assert.equal(buf.segments, 3);
  assert.equal(buf.bladesPerTuft, 5);
  assert.equal(buf.vertsPerBlade, 7);
  assert.equal(buf.trisPerBlade, 5);
  assert.equal(buf.vertCount, 40 * 35);
  assert.equal(buf.triCount, 40 * 25);
  assert.ok(buf.indices instanceof Uint16Array, 'small chunk should use compact Uint16Array');

  // Check every base vertex (vertices 0 and 1 of each 7-vertex curved blade) strictly embeds below/on terrain
  for (let i = 0; i < buf.vertCount; i++) {
    const x = buf.positions[i * 3];
    const y = buf.positions[i * 3 + 1];
    const z = buf.positions[i * 3 + 2];
    assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z));
    if (i % buf.vertsPerBlade < 2) {
      const groundY = hHill(x, z);
      assert.ok(y <= groundY + 0.002, `base vertex y=${y} must strictly stay below/on surface ${groundY}`);
    }
  }
});

test('generate20xGrassFieldSpec multiplies grass >= 180,000 tufts across full rally terrain', () => {
  const spec = generate20xGrassFieldSpec({
    bounds: [-340, 340, -334, 334],
    gridStep: 1.24,
    chunkSize: 36,
    waterLevel: -1.3,
    minAboveWater: 0.08,
    maxAlt: 42,
    roadHalfW: 3.2,
    curves: [],
    hAt: (x, z) => (Math.abs(z) < 12 ? -2.0 : 4.0 + Math.sin(x * 0.02) * 3.0),
    roadDistAt: (x, z) => Math.abs(x), // 6.4m wide North-South road excluded
    seed: 9001,
    densityScale: 1.0,
  });

  assert.ok(
    spec.totalTufts >= 180000,
    `Expected >= 180,000 tufts for 20x grass, got ${spec.totalTufts}`
  );
  assert.ok(spec.chunks.length > 200, 'Expected full map coverage across chunks');
  for (const ch of spec.chunks) {
    assert.ok(ch.tufts.length <= 5000, 'Every chunk must stay capped for smooth mobile rendering');
  }
});

test('build20xGrassClusterGeometry & 1.18m field spacing achieve >= 20x grass clumps over baseline', () => {
  // Build mock 30-blade GLB grass geometry (12 verts & 30 indices per blade)
  const bladeCount = 30;
  const vPerBlade = 12;
  const iPerBlade = 30;
  const pos = new Float32Array(bladeCount * vPerBlade * 3);
  const nrm = new Float32Array(bladeCount * vPerBlade * 3);
  const col = new Float32Array(bladeCount * vPerBlade * 3);
  const idx = new Uint32Array(bladeCount * iPerBlade);
  for (let b = 0; b < bladeCount; b++) {
    for (let v = 0; v < vPerBlade; v++) {
      const vi = (b * vPerBlade + v) * 3;
      pos[vi] = (v % 2 === 0 ? -0.02 : 0.02) + Math.cos(b) * 0.15;
      pos[vi + 1] = Math.floor(v / 2) * 0.08;
      pos[vi + 2] = Math.sin(b) * 0.15;
      nrm[vi + 1] = 1;
      col[vi] = 0.25; col[vi + 1] = 0.65; col[vi + 2] = 0.20;
    }
    for (let q = 0; q < 5; q++) {
      const bV = b * vPerBlade + q * 2;
      const bI = b * iPerBlade + q * 6;
      idx[bI] = bV; idx[bI + 1] = bV + 1; idx[bI + 2] = bV + 3;
      idx[bI + 3] = bV; idx[bI + 4] = bV + 3; idx[bI + 5] = bV + 2;
    }
  }
  const srcGeo = new THREE.BufferGeometry();
  srcGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  srcGeo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  srcGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  srcGeo.setIndex(new THREE.BufferAttribute(idx, 1));

  const clusterGeo = build20xGrassClusterGeometry(srcGeo, {
    targetBladesPerClump: 6,
    clumpsPerCluster: 4,
    rootSink: 0.025,
  });
  assert.equal(clusterGeo.userData.clumpCount, 4);
  assert.equal(countTris(clusterGeo), 6 * 10 * 4);
  assert.ok(clusterGeo.boundingBox.min.y < 0, 'cluster roots must sink cleanly below ground y=0');
  assert.ok(clusterGeo.index.array instanceof Uint16Array, 'compact cluster should use Uint16Array');

  const hAt = (x, z) => (Math.abs(z) < 12 ? -2.0 : 4.0 + Math.sin(x * 0.02) * 3.0);
  const roadDistAt = (x) => Math.abs(x);
  const baseSpec = generate20xGrassFieldSpec({
    bounds: [-344, 344, -338, 338],
    gridStep: 2.65,
    chunkSize: 36,
    waterLevel: -1.3,
    roadHalfW: 3.2,
    hAt,
    roadDistAt,
  });
  const denseSpec = generate20xGrassFieldSpec({
    bounds: [-344, 344, -338, 338],
    gridStep: 1.18,
    chunkSize: 36,
    waterLevel: -1.3,
    roadHalfW: 3.2,
    hAt,
    roadDistAt,
  });
  const totalRatio = (denseSpec.totalTufts * clusterGeo.userData.clumpCount) / baseSpec.totalTufts;
  assert.ok(totalRatio >= 20.0, `Expected >= 20x grass clumps over baseline, got ${totalRatio.toFixed(2)}x`);
});

