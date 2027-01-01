/**
 * Simple Procedural Environment Asset Library (Zero external 3D models / zero GLBs).
 *
 * Provides:
 *  - 3 simple flat-shaded low-poly stone geometries (bottom-grounded at y=0)
 *  - Lightweight procedural ground/bark color maps from denseForestTerrain.js
 *  - Downhill-safe trunk grounding helper
 */
import * as THREE from 'three';
import { buildDenseForestFallbackTextures } from './denseForestTerrain.js';

function makeSimpleRockGeo(rx, ry, rz, detail = 0, seed = 1) {
  const geo = new THREE.DodecahedronGeometry(0.5, detail);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    // Tiny deterministic facet wobble so the 3 simple stones look distinct yet crisp
    const h = Math.sin(x * 7.3 + y * 5.1 + z * 9.7 + seed * 3.1) * 0.14 + 1.0;
    pos.setXYZ(i, x * rx * h, y * ry * (y < 0 ? 0.65 : h), z * rz * h);
  }
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  geo.translate(
    -(bb.min.x + bb.max.x) * 0.5,
    -bb.min.y,
    -(bb.min.z + bb.max.z) * 0.5
  );
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function bakeRockVertexColors(geo, baseHex, seed = 1) {
  const pos = geo.attributes.position;
  const nrm = geo.attributes.normal;
  const bb = geo.boundingBox;
  const minY = bb.min.y;
  const spanY = Math.max(0.05, bb.max.y - minY);
  const base = new THREE.Color(baseHex);
  const darkBase = base.clone().multiplyScalar(0.56).offsetHSL(0.02, -0.02, -0.02);
  const topTint = base.clone().lerp(new THREE.Color(0x6e8058), 0.24).multiplyScalar(1.16);
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ny = nrm ? nrm.getY(i) : 0.3;
    const nx = nrm ? nrm.getX(i) : 0;
    const nz = nrm ? nrm.getZ(i) : 0;
    const hT = Math.max(0, Math.min(1, (y - minY) / spanY));
    const mossT = Math.max(0, Math.min(1, ny * 0.85 + hT * 0.35 - 0.15));
    c.copy(darkBase).lerp(base, Math.pow(hT, 0.72)).lerp(topTint, mossT * 0.62);
    // Baked soft directional sun lift matching the alpine key sun (-X, +Y, -Z)
    const sunDot = Math.max(-1, Math.min(1, -nx * 0.68 + ny * 0.52 - nz * 0.44));
    const jitter = Math.sin(x * 9.1 + y * 6.7 + z * 11.3 + seed * 4.3) * 0.05;
    const mult = Math.max(0.70, Math.min(1.22, 0.96 + sunDot * 0.14 + jitter));
    c.multiplyScalar(mult);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

function buildSimpleStoneModels() {
  const specs = [
    { id: 'rock_simple_a', name: 'Simple Boulder', rx: 1.15, ry: 0.85, rz: 1.05, color: 0x8f8a82, seed: 1 },
    { id: 'rock_simple_b', name: 'Flat Slab', rx: 1.35, ry: 0.52, rz: 1.12, color: 0x7e7a72, seed: 2 },
    { id: 'rock_simple_c', name: 'Angular Rock', rx: 0.95, ry: 1.05, rz: 0.92, color: 0x999286, seed: 3 },
  ];
  return specs.map((sp) => {
    const geometry = makeSimpleRockGeo(sp.rx, sp.ry, sp.rz, 0, sp.seed);
    bakeRockVertexColors(geometry, sp.color, sp.seed);
    const material = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      vertexColors: true,
    });
    const sz = new THREE.Vector3();
    geometry.boundingBox.getSize(sz);
    return {
      id: sp.id,
      name: sp.name,
      geometry,
      material,
      width: sz.x,
      height: sz.y,
      depth: sz.z,
    };
  });
}

export async function loadEnvironmentModels(_renderer, { maxAniso = 2, isLowEnd = false, isMobile = false, onProgress } = {}) {
  const denseTerrain = buildDenseForestFallbackTextures(maxAniso, { compact: isLowEnd || isMobile });
  if (onProgress) onProgress(0.5, 'Building simple terrain…');
  const stones = buildSimpleStoneModels();
  if (onProgress) onProgress(1, 'Ready');
  return { trees: {}, denseTerrain, stones };
}

/**
 * Downhill-safe trunk grounding for trees on steep Himalayan slopes.
 */
export function groundTreeTransform(
  dummy,
  x,
  z,
  hAt,
  trunkR,
  scaleW,
  scaleH,
  rotY,
  embed = 0.16
) {
  const d = Math.max(0.28, trunkR * scaleW * 0.85);
  const hC = hAt(x, z);
  const hE = hAt(x + d, z);
  const hW = hAt(x - d, z);
  const hN = hAt(x, z - d);
  const hS = hAt(x, z + d);
  const y = Math.min(hC, hE, hW, hN, hS) - embed * Math.max(0.8, scaleW);
  dummy.position.set(x, y, z);
  dummy.rotation.set(0, rotY, 0);
  dummy.scale.set(scaleW, scaleH, scaleW);
  dummy.updateMatrix();
  return y;
}
