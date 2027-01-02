/**
 * Monarch Luxury 4×4 ("luxury-offroad-suv.glb") — CPU-Processed & Repaired Vehicle Adapter.
 *
 * Performs one-time heavy processing on the CPU at boot:
 *   - Parses `luxury-offroad-suv.glb`, discards heavy GPU normalMap & ORM textures.
 *   - Welds UV-split seams, smooths lumpy AI polygons via Taubin & planar fairing,
 *     enforces L/R mirror symmetry, and computes crisp smooth vertex normals on CPU.
 *   - Strips static fused wheels from the GLB and replaces them with real spinning/steering
 *     off-road alloy wheels + brake rotors/calipers inside dark lined wheel-well arches.
 *   - Carves translucent tinted glass windows and populates a dual-row cabin interior.
 *   - Converts GPU materials from heavy PBR/Clearcoat to ultra-fast CPU-baked
 *     MeshLambertMaterial + vertex colors + single 256×256 CanvasTexture studio sheen.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  drawMetallicPaintCanvas,
  applyBakedCarUVs,
  createHeadlightLensMaterial,
  createTaillightLensMaterial,
  makeRoundedBoxGeo,
  buildWheel,
  batchDirectMeshesByMaterial,
} from './carPaintBaker.js';
import {
  extractNormalizedAttribute,
  orientAndNormalizeSuvCoords,
  detectSuvWheelHubs,
  repairSuvGeometryBuffers,
  classifySuvTriangle,
  computeCpuBakedVertexRgb,
} from './glbCarRepair.js';

const MODEL_URL = './models/luxury-offroad-suv.glb';

function readImagePixelsOnCpu(image, size = 512) {
  if (!image || typeof document === 'undefined') return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(image, 0, 0, size, size);
    const data = ctx.getImageData(0, 0, size, size).data;
    return { data, width: size, height: size };
  } catch {
    return null;
  }
}

function sampleCpuPixels(pixelBuf, u, v) {
  if (!pixelBuf) return null;
  const uu = ((u % 1) + 1) % 1;
  // Canvas row 0 is top (glTF flipY=false -> V=0 at top, V=1 at bottom)
  const vv = ((v % 1) + 1) % 1;
  const px = Math.min(pixelBuf.width - 1, Math.max(0, Math.floor(uu * pixelBuf.width)));
  const py = Math.min(pixelBuf.height - 1, Math.max(0, Math.floor(vv * pixelBuf.height)));
  const idx = (py * pixelBuf.width + px) * 4;
  return [pixelBuf.data[idx], pixelBuf.data[idx + 1], pixelBuf.data[idx + 2]];
}

function createCpuPaintController(defaultHex = 0x465242) {
  let baseHex = defaultHex;
  let canvas = null;
  let paintTex = null;
  if (typeof document !== 'undefined') {
    canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    drawMetallicPaintCanvas(canvas, baseHex);
    paintTex = new THREE.CanvasTexture(canvas);
    paintTex.encoding = THREE.sRGBEncoding;
    paintTex.wrapS = THREE.ClampToEdgeWrapping;
    paintTex.wrapT = THREE.ClampToEdgeWrapping;
    paintTex.minFilter = THREE.LinearMipmapLinearFilter;
    paintTex.magFilter = THREE.LinearFilter;
    paintTex.needsUpdate = true;
  }

  // Ultra-cheap GPU shader: Gouraud vertex lighting + CPU-baked studio metallic CanvasTexture
  const mat = new THREE.MeshLambertMaterial({
    color: new THREE.Color(paintTex ? 0xffffff : baseHex).convertSRGBToLinear(),
    map: paintTex || null,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: paintTex || null,
    emissiveIntensity: 0.14,
    vertexColors: true,
  });

  return {
    mat,
    texture: paintTex,
    setColor(hex) {
      baseHex = hex;
      if (canvas && paintTex) {
        drawMetallicPaintCanvas(canvas, hex);
        paintTex.needsUpdate = true;
      } else {
        mat.color.setHex(hex).convertSRGBToLinear();
      }
    },
    setDamageTint(sc = 1) {
      const s = Math.max(0.36, Math.min(1, sc));
      mat.color.setRGB(s, s, s);
      mat.emissiveIntensity = 0.14 * s;
    },
    getBaseHex() {
      return baseHex;
    },
  };
}

function createCpuRimMaterial(defaultHex = 0x1c2026) {
  const mat = new THREE.MeshLambertMaterial({
    color: new THREE.Color(defaultHex).convertSRGBToLinear(),
    emissive: new THREE.Color(defaultHex).convertSRGBToLinear().multiplyScalar(0.18),
  });
  mat.userData.__isWheelRim = true;
  mat.name = 'cpu_baked_alloy_rim';
  return mat;
}

function buildBufferGeoFromBucket(bucket, applyCarUV = false, yShift = 0) {
  if (!bucket.pos.length) return null;
  const posArr = new Float32Array(bucket.pos);
  if (yShift !== 0) {
    for (let i = 1; i < posArr.length; i += 3) {
      posArr[i] += yShift;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(bucket.nrm), 3));
  if (bucket.col.length === posArr.length) {
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(bucket.col), 3));
  }
  if (applyCarUV) {
    applyBakedCarUVs(geo, {
      minY: 0.45 + yShift,
      maxY: 2.35 + yShift,
      normalWeight: 0.28,
      heightWeight: 0.22,
    });
  }
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function buildLightCapsuleGeo(x0, x1, y, z, w, h, d) {
  const g = makeRoundedBoxGeo(w, h, d, Math.min(w, h, d) * 0.28, 1);
  g.translate((x0 + x1) * 0.5, y, z);
  return g;
}

function disposeGltfSource(rootObj) {
  rootObj.traverse((node) => {
    if (!node.isMesh) return;
    if (node.geometry) node.geometry.dispose();
    const mats = Array.isArray(node.material) ? node.material : [node.material];
    for (const m of mats) {
      if (!m) continue;
      for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) {
        if (m[key] && typeof m[key].dispose === 'function') {
          m[key].dispose();
        }
      }
      if (typeof m.dispose === 'function') m.dispose();
    }
  });
}

function createMonarchCabinInterior(body, bodyYShift) {
  const interior = new THREE.Group();
  interior.name = 'monarchCabinInterior';
  const seatMat = new THREE.MeshLambertMaterial({ color: 0x3b2718 });
  const dashMat = new THREE.MeshLambertMaterial({ color: 0x16191f });

  const addPart = (w, h, d, r, mat, x, y, z, rx = 0) => {
    const m = new THREE.Mesh(makeRoundedBoxGeo(w, h, d, r, 1), mat);
    m.position.set(x, y + bodyYShift, z);
    m.rotation.x = rx;
    interior.add(m);
  };

  // Front & rear saddle-tan leather seats + charcoal dashboard visible through clear windows
  for (const rowZ of [0.12, 1.02]) {
    for (const sx of [-0.42, 0.42]) {
      addPart(0.42, 0.14, 0.44, 0.05, seatMat, sx, 1.08, rowZ);
      addPart(0.42, 0.52, 0.12, 0.05, seatMat, sx, 1.38, rowZ + 0.22, -0.14);
      addPart(0.22, 0.15, 0.09, 0.04, seatMat, sx, 1.72, rowZ + 0.27, -0.08);
    }
  }
  addPart(1.48, 0.22, 0.34, 0.05, dashMat, 0, 1.28, -0.46);
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.022, 6, 18), dashMat);
  wheel.position.set(-0.42, 1.42 + bodyYShift, -0.22);
  wheel.rotation.x = -0.35;
  interior.add(wheel);

  batchDirectMeshesByMaterial(interior);
  for (const c of interior.children.slice()) {
    c.userData.exteriorCabinOnly = true;
    body.add(c);
  }
}

function buildFallbackMonarchBody(body, bodyYShift, paintMat, trimMat, glassMat) {
  const hull = new THREE.Mesh(makeRoundedBoxGeo(1.94, 0.84, 4.34, 0.14, 2), paintMat);
  hull.position.set(0, 1.04 + bodyYShift, 0);
  body.add(hull);
  const cab = new THREE.Mesh(makeRoundedBoxGeo(1.66, 0.62, 2.38, 0.10, 2), glassMat);
  cab.position.set(0, 1.70 + bodyYShift, 0.36);
  body.add(cab);
  const roof = new THREE.Mesh(makeRoundedBoxGeo(1.68, 0.10, 2.18, 0.04, 1), trimMat);
  roof.position.set(0, 2.04 + bodyYShift, 0.42);
  body.add(roof);
  return { hull, cab, roof };
}

export async function loadMonarchVehicle(scene, spec) {
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';

  const bodyRestY = 0.06;
  const bodyYShift = -bodyRestY;
  const body = new THREE.Group();
  body.position.y = bodyRestY;
  root.add(body);

  const paintCtrl = createCpuPaintController(spec.defaultColor || 0x465242);
  const paintMat = paintCtrl.mat;
  const trimMat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
  const wheelWellMat = new THREE.MeshLambertMaterial({ color: 0x0b0d11, side: THREE.DoubleSide });
  const chromeMat = new THREE.MeshLambertMaterial({ color: 0xcfd6e2 });
  const darkAxleMat = new THREE.MeshLambertMaterial({ color: 0x2a303a });
  const rimMat = createCpuRimMaterial(0x1c2026);
  const hubMat = new THREE.MeshLambertMaterial({ color: 0xd4af37 });
  const caliperMat = new THREE.MeshLambertMaterial({ color: 0xc62828 });
  const glassMat = new THREE.MeshLambertMaterial({
    color: new THREE.Color(0x284050).convertSRGBToLinear(),
    emissive: new THREE.Color(0x101a24),
    emissiveIntensity: 0.32,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const glassBaseColor = glassMat.color.clone();

  const headlightLMat = createHeadlightLensMaterial('round');
  const headlightRMat = createHeadlightLensMaterial('round');
  const headlightMat = {
    _i: 1.65,
    get emissiveIntensity() { return this._i; },
    set emissiveIntensity(v) {
      this._i = v;
      headlightLMat.emissiveIntensity = v;
      headlightRMat.emissiveIntensity = v;
    },
  };
  const brakeLightMat = createTaillightLensMaterial();
  const reverseLightMat = new THREE.MeshBasicMaterial({ color: 0x9aa4b2 });
  Object.defineProperty(reverseLightMat, 'emissiveIntensity', {
    get() { return this._i ?? 0; },
    set(v) {
      this._i = v;
      const s = Math.max(0.32, Math.min(1, 0.35 + v * 0.65));
      this.color.setRGB(s, s, s);
    },
  });

  const hoodPivot = new THREE.Group();
  hoodPivot.position.set(0, 1.46 + bodyYShift, -0.78);
  const frontBumperPivot = new THREE.Group();
  const baseFrontBumperPos = new THREE.Vector3(0, 0.72 + bodyYShift, -2.14);
  frontBumperPivot.position.copy(baseFrontBumperPos);
  const cargoGroup = new THREE.Group();
  const spareGroup = new THREE.Group();
  const baseSparePos = new THREE.Vector3(0, 1.18 + bodyYShift, 2.20);
  spareGroup.position.copy(baseSparePos);
  const antennaPivot = new THREE.Group();
  antennaPivot.position.set(0, 2.08 + bodyYShift, 1.56);

  body.add(hoodPivot);
  body.add(frontBumperPivot);
  body.add(cargoGroup);
  body.add(spareGroup);
  body.add(antennaPivot);

  let hubs = {
    frontZ: -1.372,
    rearZ: 1.372,
    radius: 0.458,
    centerY: 0.458,
    trackX: 0.90,
  };

  let paintMesh = null;
  let trimMesh = null;
  let cabinMesh = null;
  let loadedFromGlb = false;

  try {
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync(MODEL_URL);

    let srcMesh = null;
    gltf.scene.traverse((obj) => {
      if (!srcMesh && obj.isMesh && obj.geometry && obj.geometry.attributes.position) {
        srcMesh = obj;
      }
    });

    if (srcMesh) {
      gltf.scene.updateMatrixWorld(true);
      const srcGeo = srcMesh.geometry;
      const srcMat = Array.isArray(srcMesh.material) ? srcMesh.material[0] : srcMesh.material;
      const rawPos = extractNormalizedAttribute(srcGeo.attributes.position, 3);
      const rawNrm = extractNormalizedAttribute(srcGeo.attributes.normal, 3);
      const rawUv = extractNormalizedAttribute(srcGeo.attributes.uv, 2);

      // Apply node transform so world scale matches raw metric ratios before normalization
      const vCount = srcGeo.attributes.position.count;
      const worldPos = new Float32Array(vCount * 3);
      const tmpV = new THREE.Vector3();
      const matWorld = srcMesh.matrixWorld;
      for (let i = 0; i < vCount; i++) {
        tmpV.set(rawPos[i * 3], rawPos[i * 3 + 1], rawPos[i * 3 + 2]).applyMatrix4(matWorld);
        worldPos[i * 3] = tmpV.x;
        worldPos[i * 3 + 1] = tmpV.y;
        worldPos[i * 3 + 2] = tmpV.z;
      }

      const normRes = orientAndNormalizeSuvCoords(worldPos, rawNrm, {
        targetLength: 4.48,
        rawForwardAxis: '+x',
      });
      hubs = detectSuvWheelHubs(normRes.positions, normRes.bounds);

      const indices = srcGeo.index
        ? srcGeo.index.array
        : Uint32Array.from({ length: vCount }, (_, i) => i);

      // One-time CPU mesh welding, smoothing, panel fairing & bilateral symmetry
      const repaired = repairSuvGeometryBuffers(normRes.positions, indices, hubs, {
        iterations: 3,
        symmetryStrength: 0.42,
      });

      // Read source textures ONCE on CPU then drop heavy PBR GPU maps completely
      const colorPixels = srcMat && srcMat.map && srcMat.map.image
        ? readImagePixelsOnCpu(srcMat.map.image, 512)
        : null;
      const ormPixels = srcMat && srcMat.roughnessMap && srcMat.roughnessMap.image
        ? readImagePixelsOnCpu(srcMat.roughnessMap.image, 512)
        : null;

      const buckets = {
        paint: { pos: [], nrm: [], col: [] },
        trim: { pos: [], nrm: [], col: [] },
        glass: { pos: [], nrm: [], col: [] },
      };

      const triCount = Math.floor(indices.length / 3);
      const pRep = repaired.positions;
      const nRep = repaired.normals;

      for (let t = 0; t < triCount; t++) {
        const i0 = indices[t * 3];
        const i1 = indices[t * 3 + 1];
        const i2 = indices[t * 3 + 2];

        const ax = pRep[i0 * 3];
        const ay = pRep[i0 * 3 + 1];
        const az = pRep[i0 * 3 + 2];
        const bx = pRep[i1 * 3];
        const by = pRep[i1 * 3 + 1];
        const bz = pRep[i1 * 3 + 2];
        const cx = pRep[i2 * 3];
        const cy = pRep[i2 * 3 + 1];
        const cz = pRep[i2 * 3 + 2];

        // Skip degenerate slivers (< 0.01 mm^2 area)
        const ex1 = bx - ax;
        const ey1 = by - ay;
        const ez1 = bz - az;
        const ex2 = cx - ax;
        const ey2 = cy - ay;
        const ez2 = cz - az;
        const area2Sq =
          (ey1 * ez2 - ez1 * ey2) ** 2 +
          (ez1 * ex2 - ex1 * ez2) ** 2 +
          (ex1 * ey2 - ey1 * ex2) ** 2;
        if (area2Sq < 1e-11) continue;

        const mx = (ax + bx + cx) / 3;
        const my = (ay + by + cy) / 3;
        const mz = (az + bz + cz) / 3;

        const nax = nRep[i0 * 3];
        const nay = nRep[i0 * 3 + 1];
        const naz = nRep[i0 * 3 + 2];
        const nbx = nRep[i1 * 3];
        const nby = nRep[i1 * 3 + 1];
        const nbz = nRep[i1 * 3 + 2];
        const ncx = nRep[i2 * 3];
        const ncy = nRep[i2 * 3 + 1];
        const ncz = nRep[i2 * 3 + 2];

        const mnx = (nax + nbx + ncx) / 3;
        const mny = (nay + nby + ncy) / 3;
        const mnz = (naz + nbz + ncz) / 3;

        let rawRgb = null;
        let ormRgb = null;
        if (rawUv && colorPixels) {
          const u = (rawUv[i0 * 2] + rawUv[i1 * 2] + rawUv[i2 * 2]) / 3;
          const v = (rawUv[i0 * 2 + 1] + rawUv[i1 * 2 + 1] + rawUv[i2 * 2 + 1]) / 3;
          rawRgb = sampleCpuPixels(colorPixels, u, v);
          ormRgb = ormPixels ? sampleCpuPixels(ormPixels, u, v) : null;
        }

        const kind = classifySuvTriangle({
          cx: mx,
          cy: my,
          cz: mz,
          nx: mnx,
          ny: mny,
          nz: mnz,
          rgb: rawRgb,
          hubs,
        });

        if (kind === 'strip') continue;

        // Headlights/taillights become painted housings overlaid by live glowing LED lenses
        const targetKey = kind === 'glass' ? 'glass' : (kind === 'paint' ? 'paint' : 'trim');
        const dst = buckets[targetKey];

        const verts = [i0, i1, i2];
        for (let k = 0; k < 3; k++) {
          const vi = verts[k];
          const vx = pRep[vi * 3];
          const vy = pRep[vi * 3 + 1];
          const vz = pRep[vi * 3 + 2];
          const vnx = nRep[vi * 3];
          const vny = nRep[vi * 3 + 1];
          const vnz = nRep[vi * 3 + 2];
          dst.pos.push(vx, vy, vz);
          dst.nrm.push(vnx, vny, vnz);

          if (targetKey !== 'glass') {
            let vRgb = rawRgb;
            if (rawUv && colorPixels) {
              vRgb = sampleCpuPixels(colorPixels, rawUv[vi * 2], rawUv[vi * 2 + 1]);
            }
            const [cr, cg, cb] = computeCpuBakedVertexRgb({
              nx: vnx,
              ny: vny,
              nz: vnz,
              y: vy,
              bounds: normRes.bounds,
              rawRgb: vRgb,
              ormRgb,
              mode: targetKey,
            });
            dst.col.push(cr, cg, cb);
          }
        }
      }

      const paintGeo = buildBufferGeoFromBucket(buckets.paint, true, bodyYShift);
      const trimGeo = buildBufferGeoFromBucket(buckets.trim, false, bodyYShift);
      const glassGeo = buildBufferGeoFromBucket(buckets.glass, false, bodyYShift);

      if (paintGeo) {
        paintMesh = new THREE.Mesh(paintGeo, paintMat);
        body.add(paintMesh);
      }
      if (trimGeo) {
        trimMesh = new THREE.Mesh(trimGeo, trimMat);
        body.add(trimMesh);
      }
      if (glassGeo) {
        cabinMesh = new THREE.Mesh(glassGeo, glassMat);
        body.add(cabinMesh);
      }
      loadedFromGlb = Boolean(paintGeo || trimGeo);
    }

    disposeGltfSource(gltf.scene);
  } catch (err) {
    console.warn('Monarch GLB load failed, using sculpted CPU fallback:', err);
  }

  if (!loadedFromGlb) {
    const fb = buildFallbackMonarchBody(body, bodyYShift, paintMat, wheelWellMat, glassMat);
    paintMesh = fb.hull;
    cabinMesh = fb.cab;
    trimMesh = fb.roof;
  }

  // Dark upper inner wheel-well arch liners (semicircle cleanly tucked ABOVE wheel center y)
  const trackX = Math.max(0.90, hubs.trackX + 0.04);
  const wheelR = Math.max(0.45, Math.min(0.49, hubs.radius));
  const wheelW = 0.35;
  const frontZ = hubs.frontZ;
  const rearZ = hubs.rearZ;

  // Open-ended cylinder half-arch spanning purely the TOP half above axle center (y >= 0)
  const tubGeo = new THREE.CylinderGeometry(wheelR * 1.03, wheelR * 1.03, 0.34, 14, 1, true, 0, Math.PI);
  tubGeo.rotateZ(Math.PI / 2);
  tubGeo.rotateX(-Math.PI / 2);
  for (const [sx, wz] of [[-1, frontZ], [1, frontZ], [-1, rearZ], [1, rearZ]]) {
    const liner = new THREE.Mesh(tubGeo, wheelWellMat);
    liner.position.set(sx * (trackX - 0.14), wheelR + bodyYShift + 0.03, wz);
    body.add(liner);
    // Vertical inner fender wall plate closing the wheelhouse behind each strut
    const innerPlate = new THREE.Mesh(new THREE.CircleGeometry(wheelR * 1.02, 14, 0, Math.PI), wheelWellMat);
    innerPlate.rotation.y = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
    innerPlate.position.set(sx * (trackX - 0.30), wheelR + bodyYShift + 0.03, wz);
    body.add(innerPlate);
  }

  // Solid underbody chassis skid beam (fills any bottom gap cleanly above ground clearance)
  const bellySkid = new THREE.Mesh(
    makeRoundedBoxGeo(1.18, 0.12, Math.abs(rearZ - frontZ) + 0.4, 0.04, 1),
    wheelWellMat
  );
  bellySkid.position.set(0, 0.50 + bodyYShift, (frontZ + rearZ) * 0.5);
  body.add(bellySkid);

  // Flush glowing LED Projector Headlights + Ruby Tail Lights (wired to brake, reverse & damage!)
  const hlL = new THREE.Mesh(buildLightCapsuleGeo(-0.78, -0.52, 1.13 + bodyYShift, -2.04, 0.25, 0.14, 0.09), headlightLMat);
  const hlR = new THREE.Mesh(buildLightCapsuleGeo(0.52, 0.78, 1.13 + bodyYShift, -2.04, 0.25, 0.14, 0.09), headlightRMat);
  body.add(hlL, hlR);

  for (const sx of [-1, 1]) {
    const tail = new THREE.Mesh(makeRoundedBoxGeo(0.14, 0.34, 0.08, 0.025, 1), brakeLightMat);
    tail.position.set(sx * 0.76, 1.24 + bodyYShift, 2.12);
    body.add(tail);
    const rev = new THREE.Mesh(makeRoundedBoxGeo(0.12, 0.08, 0.07, 0.02, 1), reverseLightMat);
    rev.position.set(sx * 0.76, 0.99 + bodyYShift, 2.13);
    body.add(rev);
  }

  // Compact hood scoop accent & front tow hooks attached to articulated damage pivots
  const hoodScoop = new THREE.Mesh(makeRoundedBoxGeo(0.58, 0.05, 0.62, 0.02, 1), wheelWellMat);
  hoodScoop.position.set(0, 0.05, -0.54);
  hoodPivot.add(hoodScoop);

  const frontSkid = new THREE.Mesh(makeRoundedBoxGeo(0.92, 0.12, 0.16, 0.03, 1), chromeMat);
  frontSkid.rotation.x = 0.28;
  frontBumperPivot.add(frontSkid);

  // Batch static sub-meshes per material inside groups
  const protectedParts = new Set([paintMesh, trimMesh, cabinMesh, hlL, hlR]);
  batchDirectMeshesByMaterial(body, protectedParts);

  // Sculpted 2-row cabin seats + steering wheel visible inside transparent glass (hidden in 1st-person cockpit)
  createMonarchCabinInterior(body, bodyYShift);

  // Mount 4 live spinning & steering 4x4 alloy wheels + solid axles
  const wheelMounts = {
    FL: { x: -trackX, y: wheelR, z: frontZ, radius: wheelR, front: true },
    FR: { x: trackX, y: wheelR, z: frontZ, radius: wheelR, front: true },
    RL: { x: -trackX, y: wheelR, z: rearZ, radius: wheelR, front: false },
    RR: { x: trackX, y: wheelR, z: rearZ, radius: wheelR, front: false },
  };
  const wheels = {};
  const lambertCache = new WeakMap();
  for (const key of ['FL', 'FR', 'RL', 'RR']) {
    const wm = wheelMounts[key];
    const w = buildWheel(wheelR, wheelW, rimMat, chromeMat, hubMat, caliperMat, wm.y);
    w.mount.traverse((obj) => {
      if (!obj.isMesh || !obj.material || obj.material.isMeshLambertMaterial) return;
      const srcM = obj.material;
      let dstM = lambertCache.get(srcM);
      if (!dstM) {
        dstM = new THREE.MeshLambertMaterial({
          color: srcM.color ? srcM.color.clone() : new THREE.Color(0x22262c),
        });
        if (srcM.userData && srcM.userData.__isWheelRim) {
          dstM.userData.__isWheelRim = true;
        }
        lambertCache.set(srcM, dstM);
      }
      obj.material = dstM;
    });
    w.mount.position.set(wm.x, wm.y, wm.z);
    root.add(w.mount);
    wheels[key] = w;
  }

  const axleGeo = new THREE.CylinderGeometry(0.055, 0.055, trackX * 1.94, 10).rotateZ(Math.PI / 2);
  const frontAxle = new THREE.Mesh(axleGeo, darkAxleMat);
  frontAxle.position.set(0, wheelR, frontZ);
  const rearAxle = new THREE.Mesh(axleGeo, darkAxleMat);
  rearAxle.position.set(0, wheelR, rearZ);
  root.add(frontAxle, rearAxle);

  scene.add(root);

  const parts = {
    frontBumper: frontSkid,
    rearBumper: trimMesh,
    hood: hoodScoop,
    roof: trimMesh,
    cargo: cargoGroup,
    spare: spareGroup,
    headlightL: hlL,
    headlightR: hlR,
    cabin: cabinMesh,
  };

  const crackTint = new THREE.Color(0xd2dde6);
  const api = {
    id: spec.id,
    root,
    body,
    bodyRestY,
    liftOffsetY: 0,
    obbHalfW: spec.obbHalfW !== undefined ? spec.obbHalfW : 1.06,
    obbHalfL: spec.obbHalfL !== undefined ? spec.obbHalfL : 2.24,
    groundClearance: spec.groundClearance !== undefined ? spec.groundClearance : 0.56,
    defaultRimColor: 0x1c2026,
    hoodPivot,
    frontBumperPivot,
    frontBumperRestPos: baseFrontBumperPos.clone(),
    cargoGroup,
    spareGroup,
    antennaPivot,
    wheels,
    wheelMounts,
    axles: { front: frontAxle, rear: rearAxle },
    parts,
    paintMat,
    glassMat,
    baseColorHex: spec.defaultColor || 0x465242,
    headlightLMat,
    headlightRMat,
    headlightMat,
    brakeLightMat,
    reverseLightMat,
    setCrackStage(stage = 0) {
      const s = Math.max(0, Math.min(3, stage | 0));
      glassMat.opacity = Math.min(0.92, 0.46 + s * 0.14);
      glassMat.color.copy(glassBaseColor).lerp(crackTint, s * 0.28);
    },
    setDamageTint(sc = 1) {
      paintCtrl.setDamageTint(sc);
    },
    setPaintColor(hex) {
      api.baseColorHex = hex;
      paintCtrl.setColor(hex);
    },
    setEnvironmentState() {},
    resetDamage() {
      for (const pk in parts) {
        if (parts[pk]) parts[pk].visible = true;
      }
      paintCtrl.setDamageTint(1.0);
      api.setCrackStage(0);
      headlightMat.emissiveIntensity = 1.65;
      brakeLightMat.emissiveIntensity = 0.45;
      reverseLightMat.emissiveIntensity = 0;
      hoodPivot.rotation.set(0, 0, 0);
      frontBumperPivot.position.copy(baseFrontBumperPos);
      frontBumperPivot.rotation.set(0, 0, 0);
      cargoGroup.position.set(0, 0, 0);
      cargoGroup.rotation.set(0, 0, 0);
      spareGroup.position.copy(baseSparePos);
      spareGroup.rotation.set(0, 0, 0);
      body.scale.set(1, 1, 1);
    },
  };

  return api;
}
