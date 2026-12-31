import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FOG_HAZE_COLOR,
  FOG_HAZE_DENSITY,
  FOREST_GRADE,
  buildDensePineGeometries,
  buildDensePineLodCrownGeometry,
  buildCrossedFernGeometry,
  buildFallenLogGeometry,
  computeTerrainTrailColor,
  generateDenseForestScatterSpecs,
} from './denseForestTerrain.js';

test('fog constants match light warm forest haze palette', () => {
  assert.equal(FOG_HAZE_COLOR, 0xa9afa0);
  assert.equal(FOREST_GRADE.base, 0x684b32);
  assert.ok(FOG_HAZE_DENSITY >= 0.004 && FOG_HAZE_DENSITY < 0.010);
});

test('buildDensePineLodCrownGeometry creates far-LOD crown with drastically fewer verts', () => {
  const { crownGeo } = buildDensePineGeometries();
  const lodGeo = buildDensePineLodCrownGeometry();
  assert.equal(lodGeo.attributes.position.count, 9 * 6);
  assert.ok(lodGeo.attributes.position.count < crownGeo.attributes.position.count / 4);
  const nrm = lodGeo.attributes.normal;
  for (let i = 0; i < nrm.count; i++) {
    assert.equal(nrm.getY(i), 1);
  }
});

test('buildDensePineGeometries creates tall tapered trunk and 13-tier upward-normal crown', () => {
  const { trunkGeo, crownGeo } = buildDensePineGeometries();
  trunkGeo.computeBoundingBox();
  crownGeo.computeBoundingBox();

  // Trunk base grounded at y=0 and extends up to ~26m
  assert.ok(Math.abs(trunkGeo.boundingBox.min.y) < 0.05);
  assert.ok(trunkGeo.boundingBox.max.y >= 25.5 && trunkGeo.boundingBox.max.y <= 26.5);

  // Crown spans 13 bough tiers (4 planes each) + 2 apex planes = 54 planes * 6 verts = 324 verts
  assert.equal(crownGeo.attributes.position.count, 54 * 6);
  const nrm = crownGeo.attributes.normal;
  for (let i = 0; i < nrm.count; i++) {
    assert.equal(nrm.getX(i), 0);
    assert.equal(nrm.getY(i), 1);
    assert.equal(nrm.getZ(i), 0);
  }
});

test('buildCrossedFernGeometry builds 6 crossed fronds with upward normals', () => {
  const fernGeo = buildCrossedFernGeometry();
  assert.equal(fernGeo.attributes.position.count, 6 * 6);
  fernGeo.computeBoundingBox();
  assert.ok(fernGeo.boundingBox.max.y > 0.8 && fernGeo.boundingBox.max.y < 1.3);
  const nrm = fernGeo.attributes.normal;
  for (let i = 0; i < nrm.count; i++) {
    assert.equal(nrm.getY(i), 1);
  }
});

test('buildFallenLogGeometry returns a valid grounded geometry', () => {
  const log = buildFallenLogGeometry();
  assert.ok(log.boundingBox.max.x - log.boundingBox.min.x >= 4.9);
});

test('computeTerrainTrailColor blends warm dirt trail cleanly into mossy forest soil', () => {
  const onTrail = computeTerrainTrailColor(0.5, 5.0);
  const offTrail = computeTerrainTrailColor(15.0, 5.0);
  assert.ok(onTrail.r > onTrail.g && onTrail.r > offTrail.r);
  assert.ok(offTrail.r > 0.50 && offTrail.r < 0.65);
  assert.ok(offTrail.g > 0.45 && offTrail.g < 0.58);
  assert.ok(offTrail.b > 0.35 && offTrail.b < 0.48);
  assert.ok(onTrail.r > offTrail.r && onTrail.r > onTrail.g && onTrail.g > onTrail.b);
});

test('generateDenseForestScatterSpecs respects road clearance, water line, and includes tall 3/4-car-height ferns', () => {
  const hAt = (x, z) => (x > 90 ? -2.5 : 3.5);
  const roadDistAt = (x) => Math.abs(x);
  const spec = generateDenseForestScatterSpecs({
    bounds: [-100, 100, -100, 100],
    waterLevel: -1.3,
    roadHalfW: 5.0,
    hAt,
    roadDistAt,
    maxPines: 400,
    maxFernsSmall: 600,
    maxFernsTall: 200,
    maxRocks: 100,
    maxLogs: 40,
    seed: 123,
  });

  assert.ok(spec.pines.length > 50);
  assert.ok(spec.fernsSmall.length > 100);
  assert.ok(spec.fernsTall.length > 25);
  assert.ok(spec.rocks.length > 10);

  for (const p of spec.pines) {
    assert.ok(Math.abs(p.x) > 6.0, `pine too close to road: x=${p.x}`);
    assert.ok(p.x <= 90, `pine placed under water: x=${p.x}`);
  }
  for (const f of spec.fernsTall) {
    assert.ok(f.s >= 1.65 && f.s <= 2.55, `tall fern scale out of range: ${f.s}`);
  }
});
