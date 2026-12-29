/**
 * Procedural stone & boulder geometry builders (Three.js r128).
 * All trees and grasses now load from the uploaded photorealistic GLB models via modelLibrary.js.
 */
import * as THREE from 'three';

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
  const g = new THREE.DodecahedronGeometry(1.0, 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const strata = Math.sin(y * 7.5 + x * 2.1) * 0.045;
    const n = 0.86 + Math.sin(x * 3.4 + z * 2.9) * 0.12 + Math.cos(y * 4.5 - x * 2.2) * 0.08 + strata;
    const flatY = y > 0.25 ? 0.25 * 0.54 + (y - 0.25) * 0.36 : (y > 0 ? y * 0.54 : y * 0.40);
    p.setXYZ(i, x * n * 1.22, flatY * n, z * n * 0.96);
  }
  g.translate(0, 0.12, 0);
  g.computeVertexNormals();
  return g;
}
