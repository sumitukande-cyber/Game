import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FOG_HAZE_COLOR,
  FOG_HAZE_DENSITY,
  FOREST_GRADE,
  hexToLinearRGB,
  buildDensePineGeometries,
  buildDensePineLodCrownGeometry,
  buildMergedPineFarLodGeometry,
  buildCrossedFernGeometry,
  buildGrassTuftGeometry,
  buildWoodlandShrubGeometry,
  buildFallenLogGeometry,
  computeTerrainTrailColor,
  generateDenseForestScatterSpecs,
} from './denseForestTerrain.js';

function assertFiniteNormalAndColor(geo) {
  const nrm = geo.attributes.normal;
  const col = geo.attributes.color;
  assert.ok(nrm && nrm.count > 0, 'geometry missing normals');
  assert.ok(col && col.count === nrm.count, 'geometry missing matching vertex colors');
  for (let i = 0; i < nrm.count; i++) {
    assert.ok(Number.isFinite(nrm.getX(i)) && Number.isFinite(nrm.getY(i)) && Number.isFinite(nrm.getZ(i)));
    const len = Math.hypot(nrm.getX(i), nrm.getY(i), nrm.getZ(i));
    assert.ok(len > 0.5 && len < 1.5, `non-unit normal at ${i}: ${len}`);
    assert.ok(col.getX(i) >= 0 && col.getX(i) <= 1.5);
    assert.ok(col.getY(i) >= 0 && col.getY(i) <= 1.5);
    assert.ok(col.getZ(i) >= 0 && col.getZ(i) <= 1.5);
  }
}

test('fog constants match light warm forest haze palette', () => {
  assert.equal(FOG_HAZE_COLOR, 0xa9afa0);
  assert.equal(FOREST_GRADE.base, 0x684b32);
  assert.ok(FOG_HAZE_DENSITY >= 0.004 && FOG_HAZE_DENSITY < 0.010);
});

test('hexToLinearRGB converts sRGB forest greens to proper linear values without pastel blow-out', () => {
  const [r, g, b] = hexToLinearRGB(0x568236);
  assert.ok(g > r && r > b);
  assert.ok(g > 0.15 && g < 0.30, `expected linear green in [0.15, 0.30], got ${g}`);
});

test('buildDensePineLodCrownGeometry creates matching opaque scalloped crown with fewer verts than near', () => {
  const { crownGeo } = buildDensePineGeometries();
  const lodGeo = buildDensePineLodCrownGeometry();
  assert.ok(lodGeo.attributes.position.count < crownGeo.attributes.position.count);
  assert.ok(lodGeo.boundingBox.max.y >= 26.5 && lodGeo.boundingBox.max.y <= 27.6);
  assert.ok(Math.abs(lodGeo.boundingBox.max.y - crownGeo.boundingBox.max.y) < 0.6);
  assertFiniteNormalAndColor(lodGeo);
});

test('buildMergedPineFarLodGeometry fuses trunk and scalloped crown into one draw call', () => {
  const farGeo = buildMergedPineFarLodGeometry();
  assert.ok(Math.abs(farGeo.boundingBox.min.y) < 0.05);
  assert.ok(farGeo.boundingBox.max.y >= 26.5 && farGeo.boundingBox.max.y <= 27.6);
  assert.ok(farGeo.attributes.position.count <= 210, 'merged far pine should stay lightweight');
  assertFiniteNormalAndColor(farGeo);
});

test('buildDensePineGeometries creates flared grounded trunk and closed 5-tier scalloped crown', () => {
  const { trunkGeo, crownGeo } = buildDensePineGeometries();
  trunkGeo.computeBoundingBox();
  crownGeo.computeBoundingBox();

  // Trunk base grounded at y=0 and extends up to ~25.6m
  assert.ok(Math.abs(trunkGeo.boundingBox.min.y) < 0.05);
  assert.ok(trunkGeo.boundingBox.max.y >= 25.0 && trunkGeo.boundingBox.max.y <= 26.5);
  assert.ok(trunkGeo.attributes.uv);

  // Closed scalloped 5-tier crown spans upper bough heights cleanly
  assert.ok(crownGeo.boundingBox.min.y >= 5.5 && crownGeo.boundingBox.min.y <= 7.0);
  assert.ok(crownGeo.boundingBox.max.y >= 26.5 && crownGeo.boundingBox.max.y <= 27.8);
  assertFiniteNormalAndColor(crownGeo);
});

test('buildCrossedFernGeometry builds compact grounded 5-frond arching rosette', () => {
  const fernGeo = buildCrossedFernGeometry();
  assert.ok(fernGeo.index && fernGeo.index.count === 5 * 15);
  fernGeo.computeBoundingBox();
  assert.ok(Math.abs(fernGeo.boundingBox.min.y) < 0.05);
  assert.ok(fernGeo.boundingBox.max.y > 0.35 && fernGeo.boundingBox.max.y < 0.85);
  assertFiniteNormalAndColor(fernGeo);
});

test('buildGrassTuftGeometry builds compact grounded 6-blade meadow grass tuft', () => {
  const grassGeo = buildGrassTuftGeometry();
  assert.ok(grassGeo.index && grassGeo.index.count === 6 * 9);
  grassGeo.computeBoundingBox();
  assert.ok(Math.abs(grassGeo.boundingBox.min.y) < 0.05);
  assert.ok(grassGeo.boundingBox.max.y > 0.28 && grassGeo.boundingBox.max.y < 0.65);
  assertFiniteNormalAndColor(grassGeo);
});

test('buildWoodlandShrubGeometry builds grounded opaque multi-mound shrub with upward normals', () => {
  const shrubGeo = buildWoodlandShrubGeometry();
  shrubGeo.computeBoundingBox();
  assert.ok(shrubGeo.boundingBox.min.y >= -0.25 && shrubGeo.boundingBox.min.y <= 0.05);
  assert.ok(shrubGeo.boundingBox.max.y >= 0.65 && shrubGeo.boundingBox.max.y <= 1.5);
  assertFiniteNormalAndColor(shrubGeo);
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
    maxShrubs: 300,
    maxRocks: 100,
    maxLogs: 40,
    seed: 123,
  });

  assert.ok(spec.pines.length > 50);
  assert.ok(spec.fernsSmall.length > 100);
  assert.ok(spec.fernsTall.length > 25);
  assert.ok(spec.shrubs.length > 50);
  assert.ok(spec.rocks.length > 10);

  for (const p of spec.pines) {
    assert.ok(Math.abs(p.x) > 6.0, `pine too close to road: x=${p.x}`);
    assert.ok(p.x <= 90, `pine placed under water: x=${p.x}`);
  }
  for (const s of spec.shrubs) {
    assert.ok(Math.abs(s.x) > 4.2, `shrub placed on road: x=${s.x}`);
    assert.ok(s.x <= 90, `shrub placed under water: x=${s.x}`);
  }
  for (const f of spec.fernsTall) {
    assert.ok(f.s >= 1.65 && f.s <= 2.55, `tall fern scale out of range: ${f.s}`);
  }
});
