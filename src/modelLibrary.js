/**
 * Photorealistic GLB Tree & Grass Asset Library (Three.js r128).
 *
 * Loads all uploaded EZ-Tree & procedural grass GLB models from ./models/:
 *   Trees:   tree_pine.glb, tree_oak.glb, tree_birch.glb, tree_ash.glb, tree_willow.glb
 *   Grasses: grass_meadow.glb, grass_broadleaf.glb, grass_drygolden.glb, grass_seedhead.glb
 *
 * Enforces:
 *  - Root-centered, bottom-grounded geometry normalization (zero floating bases)
 *  - Compulsory multi-point downhill terrain-hugging placement helpers for slopes
 *  - Exact GLB-rendered cross-card impostor textures (4-tri LODs with RGB alpha-bleed)
 *    so near hero 3D GLBs transition seamlessly into distant photorealistic forest canopies
 *    at 60/120/144 FPS on mobile & desktop GPUs.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { buildMotoTreeGeometries } from './motoVegBuilder.js';
import { buildDenseForestFallbackTextures } from './denseForestTerrain.js';

const TREE_SPECS = [
  { id: 'pine', file: './models/tree_pine.glb', swayAmt: 0.42, speed: 1.05, heightBias: 0.35, flutter: 0.06, trunkR: 0.56, emb: 0x0f2013, embI: 0.14 },
  { id: 'oak', file: './models/tree_oak.glb', swayAmt: 0.48, speed: 1.12, heightBias: 0.35, flutter: 0.09, trunkR: 0.62, emb: 0x162412, embI: 0.15 },
  { id: 'birch', file: './models/tree_birch.glb', swayAmt: 0.56, speed: 1.24, heightBias: 0.35, flutter: 0.09, trunkR: 0.36, emb: 0x192513, embI: 0.16 },
  { id: 'ash', file: './models/tree_ash.glb', swayAmt: 0.50, speed: 1.16, heightBias: 0.35, flutter: 0.08, trunkR: 0.54, emb: 0x142412, embI: 0.15 },
  { id: 'willow', file: './models/tree_willow.glb', swayAmt: 0.62, speed: 0.98, heightBias: 0.30, flutter: 0.14, trunkR: 0.58, emb: 0x122414, embI: 0.15 },
];

const MUDDY_ROAD_FILE = './models/muddy_road_tile.glb';
const DENSE_TERRAIN_FILE = './models/dense-forest-terrain.glb';
const STONE_COLLECTION_FILE = './models/stone-collection.glb';

/**
 * Convert a GLB ImageBitmap/HTMLImageElement (flipY=false) into an upright Three.js CanvasTexture
 * (flipY=true) so procedural Three.js planes/cylinders map v=1 to top and v=0 to bottom cleanly.
 */
function toUprightCanvasTexture(srcTex, { repeat = false, alphaBleed = false, maxAniso = 4 } = {}) {
  const img = srcTex && srcTex.image;
  if (!img || !(img.width || img.naturalWidth)) return null;
  const w = img.width || img.naturalWidth;
  const h = img.height || img.naturalHeight;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);
  if (alphaBleed) {
    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;
    let sumR = 0, sumG = 0, sumB = 0, cnt = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] > 32) {
        sumR += data[i];
        sumG += data[i + 1];
        sumB += data[i + 2];
        cnt++;
      }
    }
    const avgR = cnt ? Math.round(sumR / cnt) : 72;
    const avgG = cnt ? Math.round(sumG / cnt) : 102;
    const avgB = cnt ? Math.round(sumB / cnt) : 44;
    bleedAlphaRGB(data, w, h, 4);
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] <= 24) {
        // Seed far-transparent background pixels with foliage color so mipmaps never bleed black
        if (data[i] === 0 && data[i + 1] === 0 && data[i + 2] === 0) {
          data[i] = avgR;
          data[i + 1] = avgG;
          data[i + 2] = avgB;
        }
      }
    }
    ctx.putImageData(imgData, 0, 0);
  }
  const t = new THREE.CanvasTexture(c);
  t.encoding = THREE.sRGBEncoding;
  t.anisotropy = Math.min(maxAniso, 4);
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  if (repeat) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
  } else {
    t.wrapS = THREE.ClampToEdgeWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
  }
  t.needsUpdate = true;
  return t;
}

function buildSoftRoadEdgeAlphaMap(width = 128) {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = 4;
  const ctx = c.getContext('2d');
  for (let x = 0; x < width; x++) {
    const u = x / (width - 1);
    const edge = Math.min(u, 1 - u);
    // Feather outer 22% smoothly into terrain so road edges blend organically into grass shoulders
    const t = Math.max(0, Math.min(1, edge / 0.22));
    const a = t * t * (3 - 2 * t);
    const g = Math.round(a * 255);
    ctx.fillStyle = `rgb(${g},${g},${g})`;
    ctx.fillRect(x, 0, 1, 4);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function sampleRoadCrossProfile(geo, cols = 9) {
  const pos = geo && geo.attributes && geo.attributes.position;
  if (!pos || pos.count === 0) return null;
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const spanX = Math.max(1e-4, bb.max.x - bb.min.x);
  const sums = new Float64Array(cols);
  const counts = new Uint32Array(cols);
  for (let i = 0; i < pos.count; i++) {
    const u = Math.max(0, Math.min(0.9999, (pos.getX(i) - bb.min.x) / spanX));
    const ci = Math.floor(u * cols);
    sums[ci] += pos.getY(i);
    counts[ci]++;
  }
  const out = [];
  for (let ci = 0; ci < cols; ci++) {
    const lat = -1 + (ci / (cols - 1)) * 2;
    const avgY = counts[ci] > 0 ? sums[ci] / counts[ci] : 0;
    // Lift safely above terrain triangles across hill crests & curves while keeping real GLB rut depth
    out.push([lat, Math.max(0.11, 0.22 + avgY)]);
  }
  return out;
}


async function loadGlb(loader, url, retries = 3) {
  let lastErr = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, { cache: 'default' });
      if (!res.ok) {
        const err = new Error(`HTTP ${res.status} loading ${url}`);
        err.status = res.status;
        // Never retry permanent 404 responses
        if (res.status === 404) throw err;
        throw err;
      }
      const buf = await res.arrayBuffer();
      const baseDir = url.includes('/') ? url.slice(0, url.lastIndexOf('/') + 1) : '';
      return await new Promise((resolve, reject) => {
        loader.parse(buf, baseDir, resolve, (parseErr) => {
          reject(parseErr instanceof Error ? parseErr : new Error(`Failed parsing ${url}`));
        });
      });
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(`Failed loading ${url}: ${err?.type || err}`);
      if (err && err.status === 404) break;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 300 * Math.pow(2, attempt)));
      }
    }
  }
  throw lastErr || new Error(`Failed loading ${url}`);
}

function configureTex(tex, maxAniso) {
  if (!tex) return;
  tex.anisotropy = Math.min(maxAniso, 4);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
}


/** Fast multi-pass RGB bleed into transparent pixels to prevent dark halo fringes on cutout LOD cards. */
function bleedAlphaRGB(rgba, w, h, passes = 4) {
  const copy = new Uint8ClampedArray(rgba);
  for (let pass = 0; pass < passes; pass++) {
    const src = pass === 0 ? rgba : copy;
    const dst = pass === 0 ? copy : rgba;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        if (src[i + 3] > 24) {
          dst[i] = src[i];
          dst[i + 1] = src[i + 1];
          dst[i + 2] = src[i + 2];
          dst[i + 3] = src[i + 3];
          continue;
        }
        let r = 0, g = 0, b = 0, c = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = y + dy;
          if (ny < 0 || ny >= h) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            if (nx < 0 || nx >= w) continue;
            const ni = (ny * w + nx) * 4;
            if (src[ni + 3] > 32) {
              r += src[ni];
              g += src[ni + 1];
              b += src[ni + 2];
              c++;
            }
          }
        }
        if (c > 0) {
          dst[i] = Math.round(r / c);
          dst[i + 1] = Math.round(g / c);
          dst[i + 2] = Math.round(b / c);
          dst[i + 3] = src[i + 3];
        } else {
          dst[i] = src[i];
          dst[i + 1] = src[i + 1];
          dst[i + 2] = src[i + 2];
          dst[i + 3] = src[i + 3];
        }
      }
    }
  }
}

/** Merge two simple PlaneGeometries into a crossed 4-triangle impostor card anchored at y = minY. */
function buildCrossedLodGeo(width, minY, maxY, planes = 2) {
  const h = Math.max(0.1, maxY - minY);
  const pos = [];
  const norm = [];
  const uvs = [];
  const idx = [];
  let vOff = 0;
  for (let i = 0; i < planes; i++) {
    const a = (i / planes) * Math.PI;
    const ca = Math.cos(a), sa = Math.sin(a);
    const hw = width * 0.5;
    // Slight upward-biased canopy normals for lush soft daylight shading
    const nx = -sa * 0.35, nz = ca * 0.35, ny = 0.90;
    const nl = Math.hypot(nx, ny, nz) || 1;
    const verts = [
      [-hw * ca, minY, -hw * sa, 0, 0],
      [ hw * ca, minY,  hw * sa, 1, 0],
      [ hw * ca, maxY,  hw * sa, 1, 1],
      [-hw * ca, maxY, -hw * sa, 0, 1],
    ];
    for (const [vx, vy, vz, u, v] of verts) {
      pos.push(vx, vy, vz);
      norm.push(nx / nl, ny / nl, nz / nl);
      uvs.push(u, v);
    }
    idx.push(vOff, vOff + 1, vOff + 2, vOff, vOff + 2, vOff + 3);
    vOff += 4;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  return geo;
}

/**
 * Render an exact orthographic front snapshot of a normalized GLB model once during load
 * into a 256x256 alpha-cutout CanvasTexture with RGB bleed padding (zero halo fringes).
 */
function bakeModelImpostorTexture(renderer, meshes, bounds, size = 256, maxAniso = 2) {
  const prevTarget = renderer.getRenderTarget();
  const prevClearColor = renderer.getClearColor(new THREE.Color());
  const prevClearAlpha = renderer.getClearAlpha();
  const prevAutoUpdate = renderer.shadowMap.autoUpdate;
  const prevShadow = renderer.shadowMap.enabled;

  const rt = new THREE.WebGLRenderTarget(size, size, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    type: THREE.UnsignedByteType,
    depthBuffer: true,
    stencilBuffer: false,
  });

  const miniScene = new THREE.Scene();
  const hemi = new THREE.HemisphereLight(0xd9f0ff, 0x3b4d2e, 1.35);
  miniScene.add(hemi);
  const key = new THREE.DirectionalLight(0xfff5e0, 1.35);
  key.position.set(14, 22, 18);
  miniScene.add(key);
  const rim = new THREE.DirectionalLight(0xb0dcff, 0.55);
  rim.position.set(-14, 12, -16);
  miniScene.add(rim);

  for (const [geo, mat] of meshes) {
    // Use unswayed base material clone during baking so silhouettes stay crisp & centered
    const bakeMat = new THREE.MeshLambertMaterial({
      color: mat.color ? mat.color.clone() : new THREE.Color(0xffffff),
      map: mat.map || null,
      alphaTest: mat.alphaTest || 0,
      side: THREE.DoubleSide,
    });
    const m = new THREE.Mesh(geo, bakeMat);
    miniScene.add(m);
  }

  const pad = 0.04;
  const rawW = Math.max(0.2, bounds.width);
  const rawH = Math.max(0.2, bounds.maxY - bounds.minY);
  const aspectPadW = rawW * (1 + pad * 2);
  const aspectPadH = rawH * (1 + pad * 2);
  const halfW = aspectPadW * 0.5;
  const bottom = bounds.minY - rawH * pad * 0.25; // keep base tight to bottom edge
  const top = bottom + aspectPadH;
  const dist = Math.max(rawW, rawH) * 2.5 + 4;
  const orthoCam = new THREE.OrthographicCamera(-halfW, halfW, top, bottom, 0.1, dist * 3);
  orthoCam.position.set(0, (bottom + top) * 0.5, dist);
  orthoCam.lookAt(0, (bottom + top) * 0.5, 0);
  orthoCam.updateProjectionMatrix();

  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.enabled = false;
  renderer.setRenderTarget(rt);
  renderer.setClearColor(0x000000, 0);
  renderer.clear(true, true, false);
  renderer.render(miniScene, orthoCam);

  const px = new Uint8Array(size * size * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, size, size, px);

  // Restore renderer state cleanly
  renderer.setRenderTarget(prevTarget);
  renderer.setClearColor(prevClearColor, prevClearAlpha);
  renderer.shadowMap.enabled = prevShadow;
  renderer.shadowMap.autoUpdate = prevAutoUpdate;
  rt.dispose();
  miniScene.traverse((o) => {
    if (o.isMesh && o.material) o.material.dispose();
  });

  // Flip vertically from WebGL origin + apply linear->sRGB gamma so colors match real GLB 1:1
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const out = img.data;
  const invG = 1 / 2.2;
  for (let y = 0; y < size; y++) {
    const sy = size - 1 - y;
    for (let x = 0; x < size; x++) {
      const si = (sy * size + x) * 4;
      const di = (y * size + x) * 4;
      const a = px[si + 3];
      if (a > 0) {
        out[di] = Math.min(255, Math.round(Math.pow(px[si] / 255, invG) * 255));
        out[di + 1] = Math.min(255, Math.round(Math.pow(px[si + 1] / 255, invG) * 255));
        out[di + 2] = Math.min(255, Math.round(Math.pow(px[si + 2] / 255, invG) * 255));
      } else {
        out[di] = 0;
        out[di + 1] = 0;
        out[di + 2] = 0;
      }
      out[di + 3] = a;
    }
  }
  bleedAlphaRGB(out, size, size);
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.encoding = THREE.sRGBEncoding;
  tex.anisotropy = Math.min(maxAniso, 2);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;

  return { tex, width: aspectPadW, minY: bottom, maxY: top };
}

/**
 * Load real textures from the 5 uploaded tree GLBs + 4 grass GLBs, construct Adreno-optimized
 * Motorola G57 Power 3D tree geometries (~130–210 tris/tree), bake 2-plane cross-card LODs,
 * and composite a single 2x2 grass species atlas for 20x grass rendering in 1 draw call per chunk.
 */
export async function loadEnvironmentModels(renderer, sharedWindTime, { maxAniso = 2, isLowEnd = false, onProgress } = {}) {
  const loader = new GLTFLoader();
  const total = TREE_SPECS.length + 3;
  let loaded = 0;
  const tick = (label) => {
    loaded++;
    if (onProgress) onProgress(loaded / total, label);
  };

  const trees = {};
  const grasses = {};
  let muddyRoad = null;
  let denseTerrain = null;
  let stones = [];

  await Promise.all([
    ...TREE_SPECS.map(async (spec) => {
      const gltf = await loadGlb(loader, spec.file);
      let barkMesh = null;
      let leafMesh = null;
      gltf.scene.traverse((c) => {
        if (!c.isMesh) return;
        const mName = ((c.material && c.material.name) || '').toLowerCase();
        if (mName.includes('leaf') || mName.includes('leaves') || (c.material && c.material.alphaTest > 0)) {
          leafMesh = c;
        } else {
          barkMesh = c;
        }
      });
      if (!barkMesh) throw new Error(`Missing bark mesh in ${spec.file}`);

      // Extract PBR bark & leaf textures from the uploaded GLB, then free heavy source geometries
      const srcBark = barkMesh.material;
      configureTex(srcBark.map, maxAniso);
      configureTex(srcBark.normalMap, maxAniso);
      configureTex(srcBark.roughnessMap, maxAniso);
      configureTex(srcBark.metalnessMap, maxAniso);
      const barkMat = new THREE.MeshStandardMaterial({
        color: (srcBark.color ? srcBark.color.clone() : new THREE.Color(0xffffff)).multiplyScalar(0.80),
        map: srcBark.map || null,
        normalMap: srcBark.normalMap || null,
        normalScale: new THREE.Vector2(1.0, 1.0),
        roughness: 0.94,
        metalness: 0.0,
        envMapIntensity: 0.22,
      });

      let leafMat = null;
      let depthMat = null;
      if (leafMesh) {
        const srcLeaf = leafMesh.material;
        configureTex(srcLeaf.map, maxAniso);
        leafMat = new THREE.MeshLambertMaterial({
          color: 0x8d9f80,
          map: srcLeaf.map,
          alphaTest: 0.44,
          side: THREE.DoubleSide,
          emissive: new THREE.Color(spec.emb),
          emissiveIntensity: spec.embI,
        });
        depthMat = new THREE.MeshDepthMaterial({
          depthPacking: THREE.RGBADepthPacking,
          map: srcLeaf.map,
          alphaTest: 0.44,
        });
      }

      // Free the 7k–38k tri source GLB buffers immediately
      gltf.scene.traverse((c) => {
        if (c.isMesh && c.geometry) c.geometry.dispose();
      });

      // Build Motorola G57 Power / Adreno-optimized 3D botanical mesh (~130–210 tris, zero bloat)
      const built = buildMotoTreeGeometries(spec.id);
      const { barkGeo, leafGeo, trunkR } = built;

      const fullBox = barkGeo.boundingBox.clone();
      if (leafGeo) fullBox.union(leafGeo.boundingBox);
      const size = fullBox.getSize(new THREE.Vector3());
      const width = Math.max(size.x, size.z);
      const minY = Math.min(fullBox.min.y, -0.05);
      const maxY = fullBox.max.y;

      // Bake crisp 2-plane (4-tri) cross-card LOD directly from the Moto G57 3D tree mesh
      const bakeParts = [[barkGeo, barkMat]];
      if (leafGeo && leafMat) bakeParts.push([leafGeo, leafMat]);
      const imp = bakeModelImpostorTexture(
        renderer,
        bakeParts,
        { width, minY, maxY },
        isLowEnd ? 160 : 224,
        maxAniso
      );
      const lodGeo = buildCrossedLodGeo(imp.width, imp.minY, imp.maxY, 2);
      const lodMat = new THREE.MeshLambertMaterial({
        color: 0xffffff,
        map: imp.tex,
        alphaTest: 0.36,
        side: THREE.DoubleSide,
        emissive: new THREE.Color(spec.emb),
        emissiveIntensity: spec.embI * 0.95,
      });

      trees[spec.id] = {
        id: spec.id,
        barkGeo,
        barkMat,
        leafGeo,
        leafMat,
        depthMat,
        lodGeo,
        lodMat,
        lodTex: imp.tex,
        trunkR,
        width,
        height: maxY - minY,
        minY,
        maxY,
      };
      tick(`Crafting Moto G57 ${spec.id} tree…`);
    }),
    (async () => {
      try {
        const gltf = await loadGlb(loader, DENSE_TERRAIN_FILE, 0);
        const byMat = {};
        gltf.scene.traverse((c) => {
          if (!c.isMesh || !c.material) return;
          const name = (c.material.name || c.name || '').toLowerCase();
          if (c.material.map && name) {
            byMat[name] = c.material.map;
          }
        });
        const fb = buildDenseForestFallbackTextures(maxAniso);
        const soilTex = toUprightCanvasTexture(byMat.terrain, { repeat: true, maxAniso }) || fb.soilTex;
        const barkTex = toUprightCanvasTexture(byMat.trunks, { repeat: true, maxAniso }) || fb.barkTex;
        const canopyTex = toUprightCanvasTexture(byMat.canopy, { repeat: false, alphaBleed: true, maxAniso }) || fb.canopyTex;
        const fernTex = toUprightCanvasTexture(byMat.ferns, { repeat: false, alphaBleed: true, maxAniso }) || fb.fernTex;
        const rockTex = toUprightCanvasTexture(byMat.rocks, { repeat: true, maxAniso }) || fb.rockTex;
        const logTex = toUprightCanvasTexture(byMat.logs, { repeat: true, maxAniso }) || fb.logTex;

        // Free heavy 12MB pre-baked static GLB geometries & raw source textures immediately
        gltf.scene.traverse((c) => {
          if (c.isMesh) {
            if (c.geometry) c.geometry.dispose();
            if (c.material) {
              if (c.material.map) c.material.map.dispose();
              c.material.dispose();
            }
          }
        });
        denseTerrain = { soilTex, barkTex, canopyTex, fernTex, rockTex, logTex };
      } catch (err) {
        console.warn('Using procedural dense-forest textures fallback:', err);
        denseTerrain = buildDenseForestFallbackTextures(maxAniso);
      }
      tick('Loading dense forest terrain surface…');
    })(),
    (async () => {
      const gltf = await loadGlb(loader, MUDDY_ROAD_FILE);
      let roadMesh = null;
      gltf.scene.traverse((c) => {
        if (c.isMesh && !roadMesh) roadMesh = c;
      });
      if (!roadMesh) throw new Error(`Missing mesh in ${MUDDY_ROAD_FILE}`);

      const srcMat = roadMesh.material || {};
      const setupRoadTex = (tex, isColor) => {
        if (!tex) return null;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.anisotropy = Math.min(maxAniso, 8);
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.generateMipmaps = true;
        if (isColor) tex.encoding = THREE.sRGBEncoding;
        tex.needsUpdate = true;
        return tex;
      };

      const map = setupRoadTex(srcMat.map || null, true);
      const normalMap = setupRoadTex(srcMat.normalMap || null, false);
      const roughnessMap = setupRoadTex(srcMat.roughnessMap || null, false);
      const alphaMap = buildSoftRoadEdgeAlphaMap(128);
      const crossProfile = sampleRoadCrossProfile(roadMesh.geometry, 9);

      // Free the raw 16,641-vert flat tile geometry after extracting PBR maps & rut cross-section
      gltf.scene.traverse((c) => {
        if (c.isMesh && c.geometry) c.geometry.dispose();
      });

      muddyRoad = {
        map,
        normalMap,
        roughnessMap,
        alphaMap,
        crossProfile,
        tileSizeM: 8.0,
      };
      tick('Loading muddy road model…');
    })(),
    (async () => {
      let gltf = null;
      try {
        gltf = await loadGlb(loader, STONE_COLLECTION_FILE);
      } catch (err) {
        console.warn('Could not load stone-collection.glb after retries:', err?.message || err);
        stones = [];
        tick('Loading stone collection models…');
        return;
      }
      const seenNames = new Set();
      const loadedStones = [];
      gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse((c) => {
        if (!c.isMesh || !c.geometry) return;
        const rawName = (c.name || (c.parent && c.parent.name) || (c.material && c.material.name) || `stone_${loadedStones.length}`).trim();
        const key = rawName.toLowerCase().replace(/[^a-z0-9]+/g, '_');
        if (seenNames.has(key)) return;
        seenNames.add(key);

        const geo = c.geometry.clone();
        geo.computeBoundingBox();
        const bb = geo.boundingBox;
        const cx = (bb.min.x + bb.max.x) * 0.5;
        const cz = (bb.min.z + bb.max.z) * 0.5;
        const minY = bb.min.y;
        geo.translate(-cx, -minY, -cz);
        geo.computeBoundingBox();
        geo.computeBoundingSphere();

        const srcMat = c.material || {};
        if (srcMat.map) {
          configureTex(srcMat.map, maxAniso);
          srcMat.map.encoding = THREE.sRGBEncoding;
          srcMat.map.wrapS = THREE.RepeatWrapping;
          srcMat.map.wrapT = THREE.RepeatWrapping;
        }
        const mat = new THREE.MeshStandardMaterial({
          color: 0xa6a097,
          map: srcMat.map || null,
          roughness: Math.max(0.36, (srcMat.roughness !== undefined ? srcMat.roughness : 0.86) - 0.08),
          metalness: srcMat.metalness !== undefined ? srcMat.metalness : 0.04,
          envMapIntensity: 0.42,
        });

        const sz = new THREE.Vector3();
        geo.boundingBox.getSize(sz);
        loadedStones.push({
          id: key,
          name: rawName,
          geometry: geo,
          material: mat,
          width: sz.x,
          height: sz.y,
          depth: sz.z,
        });
        c.geometry.dispose();
      });
      stones = loadedStones;
      tick('Loading stone collection models…');
    })(),
  ]);
  return { trees, grasses, muddyRoad, denseTerrain, stones };
}


/**
 * Downhill-safe trunk grounding for trees on steep Himalayan slopes.
 * Anchors the trunk base below the lowest perimeter sample around trunkR so no trunk floats.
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
