import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  bakeTreeShadowAOIntoGrid,
  computeTerrainTileBounds,
  createChunkedTerrain,
} from './terrainChunks.js';

test('computeTerrainTileBounds partitions grid seamlessly with zero gaps or overlaps', () => {
  const N = 168;
  const tiles = computeTerrainTileBounds(N, 6);
  assert.equal(tiles.length, 36);
  const covered = new Set();
  for (const t of tiles) {
    assert.ok(t.i1 > t.i0 && t.j1 > t.j0);
    for (let j = t.j0; j < t.j1; j++) {
      for (let i = t.i0; i < t.i1; i++) {
        const key = `${i},${j}`;
        assert.ok(!covered.has(key), `duplicate quad ${key}`);
        covered.add(key);
      }
    }
  }
  assert.equal(covered.size, N * N);
});

test('bakeTreeShadowAOIntoGrid darkens ground in sun-cast direction while clamping minFactor', () => {
  const N = 20;
  const S = 40;
  const cols = new Float32Array((N + 1) * (N + 1) * 3).fill(1.0);
  const modified = bakeTreeShadowAOIntoGrid(cols, {
    N,
    S,
    trees: [{ x: 0, z: 0, s: 1.2 }],
    sunDir: { x: -1, y: 0.6, z: 0 }, // shadow casts toward +X
  });
  assert.ok(modified > 0);
  // Vertex at (+4, 0) should be darkened more than vertex at (-4, 0)
  const idx = (x, z) => {
    const i = Math.round(((x + S / 2) / S) * N);
    const j = Math.round(((z + S / 2) / S) * N);
    return (j * (N + 1) + i) * 3;
  };
  const litX = idx(-6, 0);
  const shX = idx(4, 0);
  assert.ok(cols[shX] < cols[litX], `expected cast shadow at +X (${cols[shX]}) < lit -X (${cols[litX]})`);
  for (let k = 0; k < cols.length; k++) {
    assert.ok(cols[k] >= 0.40 && cols[k] <= 1.001);
  }
});

test('createChunkedTerrain builds exact tile count, applies baked colors, and frustum-culls tiles', () => {
  const N = 16;
  const S = 80;
  const geo = new THREE.PlaneGeometry(S, S, N, N);
  geo.rotateX(-Math.PI / 2);
  const vCount = geo.attributes.position.count;
  const colArr = new Float32Array(vCount * 3).fill(0.9);
  geo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  geo.setAttribute('uv2', geo.attributes.uv.clone());
  geo.computeVertexNormals();

  const parent = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const chunked = createChunkedTerrain(parent, geo, mat, { N, S, tiles: 4, maxDist: 45 });
  assert.equal(chunked.tiles.length, 16);

  // Baked color update propagates cleanly to tile buffers
  const nextColors = new Float32Array(vCount * 3).fill(0.5);
  chunked.applyBakedColors(nextColors);
  assert.ok(Math.abs(chunked.tiles[0].colAttr.array[0] - 0.5) < 1e-5);

  // Frustum looking strictly toward +Z culls tiles behind at -Z
  const cam = new THREE.PerspectiveCamera(60, 1.6, 0.5, 100);
  cam.position.set(0, 10, 0);
  cam.lookAt(0, 10, 40);
  cam.updateMatrixWorld();
  const proj = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  const frustum = new THREE.Frustum().setFromProjectionMatrix(proj);
  chunked.update(cam, frustum, 45);
  const visibleCount = chunked.tiles.filter((t) => t.mesh.visible).length;
  assert.ok(visibleCount > 0 && visibleCount < 16, `expected partial culling, got ${visibleCount}/16`);
});

import {
  buildOpaquePineFarLodGeometry,
  remapGeoUVsToAtlasRegion,
} from './denseForestTerrain.js';

test('buildOpaquePineFarLodGeometry produces lightweight opaque vertex-colored conifer cones', () => {
  const g = buildOpaquePineFarLodGeometry();
  // 3 scalloped tiers * 4 lobes * 4 tris (upper + underside) * 3 verts = 144 verts (48 opaque FrontSide tris, zero alphaTest)
  assert.equal(g.attributes.position.count, 144);
  assert.equal(g.attributes.normal.count, 144);
  assert.equal(g.attributes.color.count, 144);
  assert.equal(g.attributes.uv, undefined);
  g.computeBoundingBox();
  assert.ok(g.boundingBox.max.y > 24 && g.boundingBox.min.y > 5);
});

test('remapGeoUVsToAtlasRegion maps UVs strictly inside target atlas sub-rect', () => {
  const g = new THREE.PlaneGeometry(1, 1);
  remapGeoUVsToAtlasRegion(g, 0.51, 0.99, 0.02, 0.98);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    assert.ok(uv.getX(i) >= 0.51 - 1e-6 && uv.getX(i) <= 0.99 + 1e-6);
    assert.ok(uv.getY(i) >= 0.02 - 1e-6 && uv.getY(i) <= 0.98 + 1e-6);
  }
});
