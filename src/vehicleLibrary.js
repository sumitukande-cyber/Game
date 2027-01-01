/**
 * Photorealistic GLB Vehicle Loader & Switcher (Three.js r128).
 *
 * Loads approved GLB vehicles:
 *   - expedition_pickup.glb   (Expedition Pickup)
 *   - suv-gloss-black.glb     (Flagship SUV)
 *   - offroad_buggy.glb       (Off-Road Buggy)
 *
 * Explicitly excludes offroad_4x4.glb per user instructions.
 *
 * Wraps each GLB in the exact runtime contract expected by Kashmir Rally's
 * physics, lobby paint swatches, steering/spin wheels, lighting, water sheen,
 * and car-sharp motion-blur mask so switching vehicles in the lobby is instant
 * (0ms toggle via root.visible).
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { BufferGeometryUtils } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createProceduralFlagshipSuv } from './flagshipModel.js';

export const VEHICLE_CATALOG = [
  { id: 'jeep', label: 'Classic Jeep', driveLabel: '4×4', kmhLabel: '119', defaultColor: 0xe05a1b },
  { id: 'pickup', label: 'Expedition Pickup', driveLabel: '4×4', kmhLabel: '119', file: './models/expedition_pickup.glb', paintMatName: 'pickup_paint_green', defaultColor: 0x2f5a38 },
  { id: 'flagship', label: 'Flagship SUV', driveLabel: '4×4', kmhLabel: '134', file: './models/suv-gloss-black.glb', paintMatName: 'paint', defaultColor: 0x020202, forwardAxis: '+x', hasFullBodyKit: true, scale: 1.20, obbHalfW: 1.50, obbHalfL: 2.33, groundClearance: 0.67 },
  { id: 'buggy', label: 'Off-Road Buggy', driveLabel: 'AWD', kmhLabel: '160', file: './models/offroad_buggy.glb', paintMatName: 'buggy_paint_blue', defaultColor: 0x1e4ea8 },
];

const GLB_MAGIC = 0x46546c67; // 'glTF'
const GLB_JSON_CHUNK = 0x4e4f534a; // 'JSON'

/**
 * Validates that an ArrayBuffer is a self-contained binary glTF 2.0 (GLB) asset
 * with zero external network URIs before passing it to Three.js GLTFLoader.
 */
function validateSelfContainedGlb(buf, url) {
  if (!buf || buf.byteLength < 28) {
    throw new Error(`Invalid GLB header in ${url}`);
  }
  const dv = new DataView(buf);
  const magic = dv.getUint32(0, true);
  const version = dv.getUint32(4, true);
  const totalLen = dv.getUint32(8, true);
  if (magic !== GLB_MAGIC || version !== 2 || totalLen < 28 || totalLen > buf.byteLength) {
    throw new Error(`Corrupt or unsupported GLB container in ${url}`);
  }
  const jsonLen = dv.getUint32(12, true);
  const jsonType = dv.getUint32(16, true);
  if (jsonType !== GLB_JSON_CHUNK || jsonLen <= 0 || 20 + jsonLen > buf.byteLength) {
    throw new Error(`Invalid JSON chunk in ${url}`);
  }
  const jsonText = new TextDecoder().decode(new Uint8Array(buf, 20, jsonLen));
  const gltfJson = JSON.parse(jsonText);
  const externalArrays = [gltfJson.buffers, gltfJson.images];
  for (const list of externalArrays) {
    if (!Array.isArray(list)) continue;
    for (const entry of list) {
      if (entry && typeof entry.uri === 'string' && !entry.uri.startsWith('data:')) {
        throw new Error(`Blocked external URI in ${url}: ${entry.uri}`);
      }
    }
  }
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
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('text/html')) {
        const err = new Error(`Missing GLB asset (HTML fallback) for ${url}`);
        err.noRetry = true;
        throw err;
      }
      const buf = await res.arrayBuffer();
      validateSelfContainedGlb(buf, url);
      const baseDir = url.includes('/') ? url.slice(0, url.lastIndexOf('/') + 1) : '';
      return await new Promise((resolve, reject) => {
        loader.parse(buf, baseDir, resolve, (parseErr) => {
          reject(parseErr instanceof Error ? parseErr : new Error(`Failed parsing ${url}`));
        });
      });
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(`Failed loading ${url}: ${err?.type || err}`);
      if (err && (err.status === 404 || err.noRetry)) break;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 300 * Math.pow(2, attempt)));
      }
    }
  }
  throw lastErr || new Error(`Failed loading ${url}`);
}

function makeDummyMat() {
  return { emissiveIntensity: 0, color: new THREE.Color(0xffffff) };
}
const _crackTintColor = new THREE.Color(0xcfd6de);
const _unitScaleVec = new THREE.Vector3(1, 1, 1);

function isDescendantOfAny(obj, targets) {
  if (!targets || !targets.length) return false;
  let cur = obj;
  while (cur) {
    if (targets.includes(cur)) return true;
    cur = cur.parent;
  }
  return false;
}

function countChildMeshes(node) {
  let count = 0;
  node.traverse((o) => {
    if (o.isMesh) count++;
  });
  return count;
}

function normalizeForMerge(srcGeo, keepAttrs, matrix) {
  const g = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
  for (const attrName of Object.keys(g.attributes)) {
    if (!keepAttrs.includes(attrName)) g.deleteAttribute(attrName);
  }
  if (!g.attributes.normal) g.computeVertexNormals();
  if (matrix) g.applyMatrix4(matrix);
  return g;
}

/**
 * Merge static meshes sharing identical single Materials inside `groupRoot` into
 * one BufferGeometry per material while preserving world-relative transforms.
 */
function mergeStaticGroupMeshes(groupRoot) {
  if (!groupRoot) return;
  groupRoot.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(groupRoot.matrixWorld).invert();
  const buckets = new Map();
  const unmergeable = [];

  groupRoot.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry || !obj.material) return;
    if (Array.isArray(obj.material)) {
      unmergeable.push(obj);
      return;
    }
    const rel = new THREE.Matrix4().multiplyMatrices(invRoot, obj.matrixWorld);
    let list = buckets.get(obj.material);
    if (!list) {
      list = [];
      buckets.set(obj.material, list);
    }
    list.push({ mesh: obj, rel });
  });

  if (buckets.size === 0 && unmergeable.length === 0) return;
  let needsMerge = false;
  for (const list of buckets.values()) {
    if (list.length > 1) {
      needsMerge = true;
      break;
    }
  }
  if (!needsMerge) return;

  const mergedMeshes = [];
  for (const item of unmergeable) {
    const rel = new THREE.Matrix4().multiplyMatrices(invRoot, item.matrixWorld);
    item.geometry = item.geometry.clone().applyMatrix4(rel);
    item.position.set(0, 0, 0);
    item.rotation.set(0, 0, 0);
    item.scale.set(1, 1, 1);
    mergedMeshes.push(item);
  }

  for (const [mat, list] of buckets.entries()) {
    if (list.length === 1) {
      const { mesh, rel } = list[0];
      mesh.geometry = mesh.geometry.clone().applyMatrix4(rel);
      mesh.position.set(0, 0, 0);
      mesh.rotation.set(0, 0, 0);
      mesh.scale.set(1, 1, 1);
      mergedMeshes.push(mesh);
      continue;
    }
    const commonAttrs = ['position', 'normal'];
    if (list.every((e) => e.mesh.geometry.attributes.uv)) commonAttrs.push('uv');
    if (list.every((e) => e.mesh.geometry.attributes.uv2)) commonAttrs.push('uv2');
    if (list.every((e) => e.mesh.geometry.attributes.color)) commonAttrs.push('color');

    const normalized = list.map((e) => normalizeForMerge(e.mesh.geometry, commonAttrs, e.rel));
    const mergedGeo = BufferGeometryUtils.mergeBufferGeometries(normalized, false);
    for (const g of normalized) g.dispose();

    if (mergedGeo) {
      const m = new THREE.Mesh(mergedGeo, mat);
      m.castShadow = list.some((e) => e.mesh.castShadow);
      m.receiveShadow = list.some((e) => e.mesh.receiveShadow);
      mergedMeshes.push(m);
    } else {
      for (const e of list) {
        e.mesh.geometry = e.mesh.geometry.clone().applyMatrix4(e.rel);
        e.mesh.position.set(0, 0, 0);
        e.mesh.rotation.set(0, 0, 0);
        e.mesh.scale.set(1, 1, 1);
        mergedMeshes.push(e.mesh);
      }
    }
  }

  groupRoot.clear();
  for (const m of mergedMeshes) groupRoot.add(m);
  groupRoot.updateMatrixWorld(true);
}

/**
 * Create a lightweight ~24-tri stepped hull shadow proxy so massive high-poly
 * GLB chassis never flood the shadow-map pass with 100k+ triangles.
 */
function buildSteppedVehicleShadowProxy(sizeX, minY, maxY, sizeZ, centerX, centerZ) {
  const totalH = Math.max(0.6, maxY - minY);
  const lowerH = totalH * 0.48;
  const upperH = totalH * 0.46;
  const lowerBox = new THREE.BoxGeometry(sizeX * 0.92, lowerH, sizeZ * 0.94);
  lowerBox.translate(centerX, minY + lowerH * 0.5, centerZ);
  const upperBox = new THREE.BoxGeometry(sizeX * 0.80, upperH, sizeZ * 0.58);
  upperBox.translate(centerX, minY + lowerH + upperH * 0.46, centerZ + sizeZ * 0.08);
  const merged = BufferGeometryUtils.mergeBufferGeometries(
    [lowerBox.toNonIndexed(), upperBox.toNonIndexed()],
    false
  );
  lowerBox.dispose();
  upperBox.dispose();
  const proxyMat = new THREE.MeshBasicMaterial({
    colorWrite: false,
    depthWrite: false,
  });
  const proxy = new THREE.Mesh(merged, proxyMat);
  proxy.name = 'shadowProxy';
  proxy.castShadow = true;
  proxy.receiveShadow = false;
  proxy.renderOrder = -10;
  return proxy;
}

function buildGlbVehicleAdapter(scene, spec, gltf, { maxAniso = 2, isLowEnd = false, isMobile = false } = {}) {
  const root = new THREE.Group();
  root.name = `vehicle_${spec.id}`;
  root.visible = false;

  const body = new THREE.Group();
  body.name = `${spec.id}_body`;
  root.add(body);

  // Align source GLB forward axis onto -Z (Kashmir Rally forward axis)
  const yawAlign = spec.forwardAxis === '+x' ? Math.PI / 2 : Math.PI;
  const cosAlign = Math.cos(yawAlign);
  const sinAlign = Math.sin(yawAlign);
  const alignMat = new THREE.Matrix4().makeRotationY(yawAlign);
  const rotatePosXZ = (p) => ({
    x: p.x * cosAlign + p.z * sinAlign,
    y: p.y,
    z: -p.x * sinAlign + p.z * cosAlign,
  });

  const modelScale = spec.scale || 1.0;

  const modelWrap = new THREE.Group();
  modelWrap.rotation.y = yawAlign;
  modelWrap.scale.setScalar(modelScale);
  body.add(modelWrap);

  const rawScene = gltf.scene;
  rawScene.updateMatrixWorld(true);

  // Unwrap single non-mesh wrapper node (e.g., Flagship SUV's root 'SUV' node)
  let workParent = rawScene;
  while (
    workParent.children.length === 1 &&
    !workParent.children[0].isMesh &&
    !(workParent.children[0].name || '').toLowerCase().startsWith('wheel_')
  ) {
    const wrapper = workParent.children[0];
    const hasPos = wrapper.position.lengthSq() > 1e-6;
    const hasRot = Math.abs(wrapper.quaternion.w - 1) > 1e-5;
    const hasScale = wrapper.scale.distanceToSquared(_unitScaleVec) > 1e-6;
    if (hasPos || hasRot || hasScale) break;
    workParent = wrapper;
  }

  const topNodes = [...workParent.children];
  const wheelNodes = [];
  let spareWheelNode = null;
  let hoodNode = null;
  const frontBumperNodes = [];
  const rearBumperNodes = [];
  const mirrorLNodes = [];
  const mirrorRNodes = [];

  const getAlignedBox = (node) => {
    const box = new THREE.Box3().setFromObject(node);
    box.applyMatrix4(alignMat);
    return box;
  };
  const tmpSize = new THREE.Vector3();
  const tmpCenter = new THREE.Vector3();

  // Pass 1: Named nodes (Pickup & Buggy)
  for (const child of topNodes) {
    const nm = (child.name || '').toLowerCase();
    if (nm.startsWith('wheel_')) wheelNodes.push(child);
    else if (nm === 'hood') hoodNode = child;
  }

  // Pass 2: Geometric detection for unnamed GLB assemblies (e.g. suv-gloss-black.glb)
  if (wheelNodes.length < 4) {
    for (const child of topNodes) {
      if (wheelNodes.includes(child) || child === hoodNode) continue;
      if (!child.isMesh && child.children.length >= 2) {
        const ab = getAlignedBox(child);
        const rp = rotatePosXZ(child.position);
        if (ab.min.y < 0.25 && ab.max.y < 1.15 && Math.abs(rp.x) > 0.55 && Math.abs(rp.z) > 0.80) {
          wheelNodes.push(child);
        } else if (!spareWheelNode && ab.min.y > 0.45 && Math.abs(rp.x) < 0.35 && rp.z > 1.80) {
          spareWheelNode = child;
        }
      }
    }
  }

  if (spec.hasFullBodyKit) {
    for (const child of topNodes) {
      if (wheelNodes.includes(child) || child === spareWheelNode || child === hoodNode) continue;
      const ab = getAlignedBox(child);
      ab.getSize(tmpSize);
      ab.getCenter(tmpCenter);

      if (child.isMesh) {
        const mat0 = Array.isArray(child.material) ? child.material[0] : child.material;
        const mn = mat0 ? (mat0.name || '').toLowerCase() : '';
        if (
          !hoodNode &&
          mn === spec.paintMatName &&
          Math.abs(tmpCenter.x) < 0.25 &&
          ab.min.z < -1.5 &&
          ab.max.z < -0.5 &&
          ab.min.y > 1.15 &&
          tmpSize.y < 0.35 &&
          tmpSize.x > 0.7 &&
          tmpSize.x < 1.5
        ) {
          hoodNode = child;
          continue;
        }
      }

      if (ab.min.x < -1.08 && ab.min.y > 1.25 && ab.max.y < 1.85) {
        mirrorLNodes.push(child);
      } else if (ab.max.x > 1.08 && ab.min.y > 1.25 && ab.max.y < 1.85) {
        mirrorRNodes.push(child);
      } else if (ab.max.z < -2.05 && ab.max.y < 0.86) {
        frontBumperNodes.push(child);
      } else if (ab.min.z > 2.28 && ab.max.y < 0.86) {
        rearBumperNodes.push(child);
      }
    }
  }

  // Pass 3: Configure materials cleanly with isolated wheel materials so rim swaps & braking never bleed to chassis/hubs
  const paintMats = [];
  const glassMats = [];
  const bodyRoughEntries = [];
  let headlightMat = null;
  let brakeLightMat = null;
  let primaryGlassMat = null;

  const wheelRimClones = new Map();
  let wheelHubLedClone = null;
  let wheelBarrelClone = null;
  const wheelAndSpareNodes = spareWheelNode ? [...wheelNodes, spareWheelNode] : wheelNodes;
  const detailedWheelAssemblies = new Set(
    wheelAndSpareNodes.filter((n) => countChildMeshes(n) > 8)
  );
  const meshBox = new THREE.Box3();
  const meshSize = new THREE.Vector3();

  workParent.traverse((obj) => {
    if (!obj.isMesh) return;
    const inWheelOrSpare = isDescendantOfAny(obj, wheelAndSpareNodes);
    const inDetailedAssembly = inWheelOrSpare && isDescendantOfAny(obj, [...detailedWheelAssemblies]);

    const mats0 = Array.isArray(obj.material) ? obj.material : [obj.material];
    const isGlassObj = mats0.some((m) => m && ((m.name || '').toLowerCase().includes('glass') || m.transparent));

    let castShadow = !isGlassObj;
    if (castShadow && inDetailedAssembly) {
      if (obj.geometry && !obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
      if (obj.geometry && obj.geometry.boundingBox) {
        meshBox.copy(obj.geometry.boundingBox).getSize(meshSize);
        // Only cast shadows for full tire/wheel barrel shells; skip hundreds of tiny tread lugs
        castShadow = Math.max(meshSize.x, meshSize.y, meshSize.z) > 0.55;
      } else {
        castShadow = false;
      }
    }
    obj.castShadow = castShadow;
    obj.receiveShadow = true;

    const srcMats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const mappedMats = srcMats.map((m) => {
      if (!m) return m;
      const mn = (m.name || '').toLowerCase();
      if (m.map) {
        m.map.anisotropy = Math.min(maxAniso, 2);
        m.map.needsUpdate = true;
      }

      if (mn === spec.paintMatName) {
        if (!m.userData.__krPhysicalPaint) {
          const isFlagshipGloss = spec.id === 'flagship';
          const useStandardPaint = isFlagshipGloss && (isMobile || isLowEnd);
          const baseRough = isFlagshipGloss ? (useStandardPaint ? 0.10 : 0.12) : Math.min(0.36, Math.max(0.22, m.roughness ?? 0.28));
          const baseClearcoatRough = isFlagshipGloss ? 0.035 : 0.12;
          const baseEnv = isFlagshipGloss ? (useStandardPaint ? 0.24 : 0.18) : 1.75;
          const paintCfg = {
            name: m.name,
            color: isFlagshipGloss
              ? new THREE.Color(spec.defaultColor)
              : (m.color ? m.color.clone() : new THREE.Color(spec.defaultColor)),
            map: m.map || null,
            normalMap: m.normalMap || null,
            roughnessMap: m.roughnessMap || null,
            metalnessMap: m.metalnessMap || null,
            aoMap: m.aoMap || null,
            metalness: isFlagshipGloss ? 0.0 : Math.min(0.45, Math.max(0.28, m.metalness ?? 0.34)),
            roughness: baseRough,
            envMapIntensity: baseEnv,
          };
          const pMat = useStandardPaint
            ? new THREE.MeshStandardMaterial(paintCfg)
            : new THREE.MeshPhysicalMaterial({
                ...paintCfg,
                clearcoat: isFlagshipGloss ? 0.72 : 0.88,
                clearcoatRoughness: baseClearcoatRough,
                reflectivity: isFlagshipGloss ? 0.28 : 1.0,
              });
          if (isFlagshipGloss) {
            pMat.side = THREE.DoubleSide;
            pMat.customProgramCacheKey = () => 'kr-flagship-cabin-cutout-v1';
            pMat.onBeforeCompile = (shader) => {
              shader.vertexShader = shader.vertexShader
                .replace(
                  '#include <common>',
                  `#include <common>\nvarying vec3 vFlagshipObjPos;`
                )
                .replace(
                  '#include <begin_vertex>',
                  `#include <begin_vertex>\nvFlagshipObjPos = position;`
                );
              shader.fragmentShader = shader.fragmentShader
                .replace(
                  '#include <common>',
                  `#include <common>
varying vec3 vFlagshipObjPos;
float krSdRoundRect(vec2 pt, vec2 center, vec2 halfExt, float r) {
  vec2 d = abs(pt - center) - (halfExt - vec2(r));
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r;
}`
                )
                .replace(
                  '#include <clipping_planes_fragment>',
                  `#include <clipping_planes_fragment>
{
  vec3 fp = vFlagshipObjPos;
  bool cutWin = false;
  // Front windshield aperture
  if (fp.x > 0.42 && fp.x < 0.98 && krSdRoundRect(vec2(fp.z, fp.y), vec2(0.0, 1.65), vec2(0.79, 0.218), 0.055) < 0.0) {
    cutWin = true;
  }
  // Rear tailgate aperture
  else if (fp.x < -2.18 && krSdRoundRect(vec2(fp.z, fp.y), vec2(0.0, 1.67), vec2(0.60, 0.168), 0.048) < 0.0) {
    cutWin = true;
  }
  // Left & Right side greenhouse windows (front door, rear door, cargo quarter)
  else if (abs(fp.z) > 0.84 && abs(fp.z) < 0.97) {
    if (fp.x < (0.745 - max(0.0, fp.y - 1.45) * 0.60) && krSdRoundRect(vec2(fp.x, fp.y), vec2(0.32, 1.64), vec2(0.435, 0.174), 0.045) < 0.0) {
      cutWin = true;
    } else if (krSdRoundRect(vec2(fp.x, fp.y), vec2(-0.69, 1.64), vec2(0.440, 0.172), 0.050) < 0.0) {
      cutWin = true;
    } else if (krSdRoundRect(vec2(fp.x, fp.y), vec2(-1.672, 1.64), vec2(0.382, 0.172), 0.050) < 0.0) {
      cutWin = true;
    }
  }
  // Internal flat beltline deck & greenhouse bottom cap between lower tub (y=1.40) and upper roof shell (y=1.37)
  if (!cutWin && fp.y > 1.335 && fp.y < 1.438 && abs(fp.z) < 0.845 && fp.x > -2.14 && fp.x < 0.82) {
    cutWin = true;
  }
  if (cutWin) discard;
}`
                );
            };
          }
          m.userData.__krPhysicalPaint = pMat;
          paintMats.push(pMat);
          bodyRoughEntries.push({
            mat: pMat,
            baseRough,
            baseClearcoatRough,
            baseEnv,
            isPaint: true,
          });
        }
        return m.userData.__krPhysicalPaint;
      }

      if (inWheelOrSpare) {
        if (mn.includes('redled') || mn.includes('tail_lens')) {
          if (!wheelHubLedClone) {
            wheelHubLedClone = m.clone();
            wheelHubLedClone.emissive = new THREE.Color(0xff1e10);
            wheelHubLedClone.emissiveIntensity = 0.28;
          }
          return wheelHubLedClone;
        }
        if (mn === 'gloss' || mn === 'steel' || mn.includes('alloy') || mn.includes('rim')) {
          if (!wheelRimClones.has(m)) {
            const c = m.clone();
            c.roughness = Math.min(0.28, c.roughness ?? 0.24);
            c.metalness = Math.max(0.75, c.metalness ?? 0.78);
            c.envMapIntensity = 1.55;
            c.userData = { ...(c.userData || {}), __isWheelRim: true };
            wheelRimClones.set(m, c);
          }
          return wheelRimClones.get(m);
        }
        if (mn === 'satin') {
          if (!wheelBarrelClone) {
            wheelBarrelClone = m.clone();
            wheelBarrelClone.roughness = 0.68;
            wheelBarrelClone.metalness = 0.32;
            wheelBarrelClone.envMapIntensity = 0.85;
          }
          return wheelBarrelClone;
        }
      }

      if (mn.includes('headlamp') || mn === 'whiteled') {
        m.emissive = new THREE.Color(0xffdfa8);
        m.emissiveIntensity = 1.45;
        headlightMat = m;
      } else if (mn.includes('tail_lens') || mn === 'redled') {
        m.emissive = new THREE.Color(0xff1e10);
        m.emissiveIntensity = 0.45;
        brakeLightMat = m;
      } else if (mn.includes('glass')) {
        const isFlagshipGlass = spec.id === 'flagship';
        const glassOp = isFlagshipGlass ? 0.18 : 0.44;
        const glassRough = isFlagshipGlass ? 0.04 : 0.04;
        if (isFlagshipGlass && m.color) m.color.setHex(0x24303c);
        m.transparent = true;
        m.opacity = glassOp;
        m.roughness = glassRough;
        m.metalness = isFlagshipGlass ? 0.08 : 0.18;
        m.envMapIntensity = isFlagshipGlass ? 0.75 : 1.90;
        if (isFlagshipGlass) m.depthWrite = false;
        if (!primaryGlassMat) primaryGlassMat = m;
        glassMats.push({
          mat: m,
          baseColor: m.color ? m.color.clone() : new THREE.Color(isFlagshipGlass ? 0x24303c : 0xffffff),
          baseOpacity: glassOp,
          baseRough: glassRough,
        });
      } else if (mn.includes('chrome') || mn.includes('alloy')) {
        if (spec.id === 'flagship') {
          if (m.color) m.color.setHex(0x16181c);
          m.roughness = 0.20;
          m.metalness = 0.55;
          m.envMapIntensity = 0.45;
        } else {
          m.roughness = Math.min(0.22, m.roughness ?? 0.18);
          m.envMapIntensity = 1.65;
        }
      } else if (mn === 'satin') {
        if (spec.id === 'flagship') {
          if (m.color) m.color.setHex(0x060708);
          m.roughness = 0.58;
          m.metalness = 0.04;
          m.envMapIntensity = 0.12;
        } else {
          m.roughness = 0.58;
          m.metalness = 0.28;
          m.envMapIntensity = 0.90;
        }
      } else if (mn === 'gloss') {
        if (spec.id === 'flagship') {
          if (m.color) m.color.setHex(0x050608);
          m.roughness = 0.28;
          m.metalness = 0.04;
          m.envMapIntensity = 0.12;
        } else {
          m.roughness = 0.16;
          m.metalness = 0.55;
          m.envMapIntensity = 1.55;
        }
      } else if (spec.id === 'flagship' && (mn === 'trim' || mn === 'steel')) {
        if (m.color) m.color.setHex(0x08090b);
        m.roughness = 0.46;
        m.metalness = 0.08;
        m.envMapIntensity = 0.12;
      } else if (mn.includes('tyre') || mn.includes('rubber')) {
        m.roughness = 0.88;
        m.metalness = 0.0;
        bodyRoughEntries.push({ mat: m, baseRough: m.roughness, baseEnv: 0.42 });
      }
      return m;
    });
    obj.material = Array.isArray(obj.material) ? mappedMats : mappedMats[0];
  });

  // Compute exact wheel bottoms so scaled tires ALWAYS sit squarely on terrain y = 0
  let minWheelBottom = Infinity;
  const wheelBox = new THREE.Box3();
  for (const wn of wheelNodes) {
    wheelBox.setFromObject(wn);
    if (wheelBox.min.y < minWheelBottom) minWheelBottom = wheelBox.min.y;
  }
  const groundShiftY = Number.isFinite(minWheelBottom) ? -minWheelBottom * modelScale : 0;

  // Move non-detached static body meshes into modelWrap (inside body so suspension pitch/roll moves chassis)
  const reservedSet = new Set([
    ...wheelNodes,
    ...(spareWheelNode ? [spareWheelNode] : []),
    ...(hoodNode ? [hoodNode] : []),
    ...frontBumperNodes,
    ...rearBumperNodes,
    ...mirrorLNodes,
    ...mirrorRNodes,
  ]);
  for (const part of topNodes) {
    if (!reservedSet.has(part)) modelWrap.add(part);
  }

  // Wrap each wheel into { mount, steerPivot, spinGroup, baseY } inside root so
  // independent suspension, steering, camber, and rolling match Kashmir Rally physics!
  const wheelWrap = new THREE.Group();
  wheelWrap.rotation.y = 0; // Positioned directly in root's -Z-forward coordinate frame
  root.add(wheelWrap);

  const wheels = {};
  const wheelMounts = {};
  const tmpPos = new THREE.Vector3();
  for (const wn of wheelNodes) {
    tmpPos.copy(wn.position);
    const rp = rotatePosXZ(tmpPos);
    const rx = rp.x * modelScale;
    const rz = rp.z * modelScale;
    const ry = rp.y * modelScale + groundShiftY;
    const key = (rz < 0 ? 'F' : 'R') + (rx < 0 ? 'L' : 'R');

    const mount = new THREE.Group();
    mount.position.set(rx, ry, rz);
    const steerPivot = new THREE.Group();
    const spinGroup = new THREE.Group();
    spinGroup.scale.setScalar(modelScale);
    const wheelOrient = new THREE.Group();
    wheelOrient.rotation.y = yawAlign;

    // Zero translation while preserving any baked left/right wheel yaw quaternion inside wheelOrient
    wn.position.set(0, 0, 0);
    wheelOrient.add(wn);
    spinGroup.add(wheelOrient);
    steerPivot.add(spinGroup);
    mount.add(steerPivot);
    wheelWrap.add(mount);

    wheels[key] = { mount, steerPivot, spinGroup, baseY: ry };
    wheelMounts[key] = { x: rx, y: ry, z: rz, front: rz < 0 };
  }

  // Ensure all 4 wheel slots always exist even if a GLB omitted one
  const fallbackMounts = {
    FL: { x: -0.95 * modelScale, y: 0.5 * modelScale, z: -1.2 * modelScale, front: true },
    FR: { x: 0.95 * modelScale, y: 0.5 * modelScale, z: -1.2 * modelScale, front: true },
    RL: { x: -0.95 * modelScale, y: 0.5 * modelScale, z: 1.2 * modelScale, front: false },
    RR: { x: 0.95 * modelScale, y: 0.5 * modelScale, z: 1.2 * modelScale, front: false },
  };
  for (const k of ['FL', 'FR', 'RL', 'RR']) {
    if (!wheels[k]) {
      const dummyG = new THREE.Group();
      wheels[k] = { mount: dummyG, steerPivot: dummyG, spinGroup: dummyG, baseY: 0.5 * modelScale };
      wheelMounts[k] = { ...fallbackMounts[k] };
    }
  }

  // Helper to mount baked-origin GLB nodes into a scaled local body-space pivot
  const mountNodesIntoPivot = (pivot, nodesList, rawCenter) => {
    pivot.position.set(rawCenter.x * modelScale, rawCenter.y * modelScale, rawCenter.z * modelScale);
    const orient = new THREE.Group();
    orient.rotation.y = yawAlign;
    orient.scale.setScalar(modelScale);
    orient.position.set(-rawCenter.x * modelScale, -rawCenter.y * modelScale, -rawCenter.z * modelScale);
    for (const n of nodesList) orient.add(n);
    pivot.add(orient);
  };

  // Real articulated GLB hood mounted on cowl hinge in body (-Z forward) space!
  const hoodPivot = new THREE.Group();
  const baseHoodPos = new THREE.Vector3(0, 1.39 * modelScale, -0.96 * modelScale);
  if (hoodNode) {
    if (hoodNode.position.lengthSq() > 0.01) {
      const rp = rotatePosXZ(hoodNode.position);
      baseHoodPos.set(rp.x * modelScale, rp.y * modelScale, rp.z * modelScale);
      hoodPivot.position.copy(baseHoodPos);
      const hoodOrient = new THREE.Group();
      hoodOrient.rotation.y = yawAlign;
      hoodOrient.scale.setScalar(modelScale);
      hoodNode.position.set(0, 0, 0);
      hoodOrient.add(hoodNode);
      hoodPivot.add(hoodOrient);
    } else {
      const hb = getAlignedBox(hoodNode);
      hb.getCenter(tmpCenter);
      const rawHoodCenter = new THREE.Vector3(tmpCenter.x, hb.max.y, hb.max.z);
      mountNodesIntoPivot(hoodPivot, [hoodNode], rawHoodCenter);
      baseHoodPos.copy(hoodPivot.position);
    }
  }
  body.add(hoodPivot);

  let frontBumperPivot;
  let baseFrontBumperPos;
  let cargoGroup;
  let spareGroup;
  let baseSparePos;
  let antennaPivot;
  let podGlowMat = null;
  let parts;

  if (spec.hasFullBodyKit) {
    // Full-detail GLB model (e.g. Flagship SUV): use real GLB bumpers, mirrors, and spare wheel
    frontBumperPivot = new THREE.Group();
    baseFrontBumperPos = new THREE.Vector3(0, 0.62 * modelScale, -2.36 * modelScale);
    if (frontBumperNodes.length) {
      const fbBox = new THREE.Box3();
      for (const n of frontBumperNodes) fbBox.union(getAlignedBox(n));
      fbBox.getCenter(tmpCenter);
      mountNodesIntoPivot(frontBumperPivot, frontBumperNodes, tmpCenter);
      baseFrontBumperPos.copy(frontBumperPivot.position);
    }
    body.add(frontBumperPivot);

    const rearBumperGroup = new THREE.Group();
    if (rearBumperNodes.length) {
      const rbBox = new THREE.Box3();
      for (const n of rearBumperNodes) rbBox.union(getAlignedBox(n));
      rbBox.getCenter(tmpCenter);
      mountNodesIntoPivot(rearBumperGroup, rearBumperNodes, tmpCenter);
    } else {
      rearBumperGroup.position.set(0, 0.56 * modelScale, 2.42 * modelScale);
    }
    body.add(rearBumperGroup);

    const mirrorLGroup = new THREE.Group();
    const mirrorRGroup = new THREE.Group();
    if (mirrorLNodes.length) {
      const mlBox = new THREE.Box3();
      for (const n of mirrorLNodes) mlBox.union(getAlignedBox(n));
      mlBox.getCenter(tmpCenter);
      mountNodesIntoPivot(mirrorLGroup, mirrorLNodes, tmpCenter);
      body.add(mirrorLGroup);
    }
    if (mirrorRNodes.length) {
      const mrBox = new THREE.Box3();
      for (const n of mirrorRNodes) mrBox.union(getAlignedBox(n));
      mrBox.getCenter(tmpCenter);
      mountNodesIntoPivot(mirrorRGroup, mirrorRNodes, tmpCenter);
      body.add(mirrorRGroup);
    }

    spareGroup = new THREE.Group();
    baseSparePos = new THREE.Vector3(0, 1.17 * modelScale, 2.52 * modelScale);
    if (spareWheelNode) {
      const spRot = rotatePosXZ(spareWheelNode.position);
      baseSparePos.set(spRot.x * modelScale, spRot.y * modelScale, spRot.z * modelScale);
      spareGroup.position.copy(baseSparePos);
      const spareOrient = new THREE.Group();
      spareOrient.rotation.y = yawAlign;
      spareOrient.scale.setScalar(modelScale);
      spareWheelNode.position.set(0, 0, 0);
      spareOrient.add(spareWheelNode);
      spareGroup.add(spareOrient);
    }
    body.add(spareGroup);

    // Lightweight anchor groups for frame update compatibility
    cargoGroup = new THREE.Group();
    antennaPivot = new THREE.Group();
    body.add(cargoGroup);
    body.add(antennaPivot);

    parts = {};
    if (frontBumperNodes.length) parts.frontBumper = frontBumperPivot;
    if (hoodNode) parts.hood = hoodPivot;
    if (mirrorLNodes.length) parts.mirrorL = mirrorLGroup;
    if (mirrorRNodes.length) parts.mirrorR = mirrorRGroup;
    if (rearBumperNodes.length) parts.rearBumper = rearBumperGroup;
    if (spareWheelNode) parts.spareWheel = spareGroup;
  } else {
    // Shared lightweight rugged off-road accessories matched to Pickup/Buggy silhouette & dimensions
    const isPickup = spec.id === 'pickup';
    const trimBlackMat = new THREE.MeshStandardMaterial({ color: 0x1e2126, roughness: 0.82, metalness: 0.16 });
    const trimMetalMat = new THREE.MeshStandardMaterial({ color: 0x383e46, roughness: 0.45, metalness: 0.62 });
    podGlowMat = new THREE.MeshStandardMaterial({ color: 0xfff8e2, emissive: 0xffe4aa, emissiveIntensity: 1.45, roughness: 0.12 });
    const tailTrimMat = new THREE.MeshStandardMaterial({ color: 0x9c1b14, emissive: 0xff1e10, emissiveIntensity: 0.35, roughness: 0.25 });
    const cargoPackMat = new THREE.MeshStandardMaterial({ color: 0x8d3428, roughness: 0.84, metalness: 0.05 });
    const jerryOliveMat = new THREE.MeshStandardMaterial({ color: 0x3b4a31, roughness: 0.56, metalness: 0.28 });

    const addTrimBox = (parent, w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      m.castShadow = true;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };
    const addTrimCyl = (parent, rt, rb, len, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, len, 10), mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      m.castShadow = true;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };

    const frontZ = isPickup ? -2.36 : -1.92;
    const rearZ = isPickup ? 2.46 : 1.82;
    const halfBodyX = isPickup ? 0.88 : 0.92;
    const fAxleZ = isPickup ? -1.55 : -1.45;
    const rAxleZ = isPickup ? 1.55 : 1.25;
    const roofY = isPickup ? 2.20 : 2.02;
    const roofZ = isPickup ? -0.35 : -0.34;
    const mirZ = isPickup ? -0.82 : -0.62;
    const mirY = isPickup ? 1.52 : 1.38;

    frontBumperPivot = new THREE.Group();
    baseFrontBumperPos = new THREE.Vector3(0, 0.66, frontZ);
    frontBumperPivot.position.copy(baseFrontBumperPos);
    addTrimBox(frontBumperPivot, 1.94, 0.18, 0.22, trimBlackMat, 0, 0, 0);
    addTrimCyl(frontBumperPivot, 0.036, 0.036, 0.84, trimMetalMat, 0, 0.34, -0.08, 0, 0, Math.PI / 2);
    for (const sx of [-0.42, 0.42]) {
      addTrimCyl(frontBumperPivot, 0.034, 0.034, 0.36, trimMetalMat, sx, 0.18, -0.08);
      addTrimCyl(frontBumperPivot, 0.065, 0.065, 0.05, podGlowMat, sx * 1.4, 0.02, -0.11, Math.PI / 2, 0, 0);
    }
    body.add(frontBumperPivot);

    const roofLightsGroup = new THREE.Group();
    roofLightsGroup.position.set(0, roofY, roofZ);
    addTrimBox(roofLightsGroup, 1.22, 0.06, 0.08, trimBlackMat, 0, -0.02, 0);
    for (let i = -1.5; i <= 1.5; i += 1) {
      addTrimCyl(roofLightsGroup, 0.072, 0.072, 0.08, trimBlackMat, i * 0.26, 0.03, 0, Math.PI / 2, 0, 0);
      addTrimCyl(roofLightsGroup, 0.056, 0.056, 0.03, podGlowMat, i * 0.26, 0.03, -0.045, Math.PI / 2, 0, 0);
    }
    body.add(roofLightsGroup);

    const sideStepGroups = {};
    const fenderGroups = {};
    const mudFlapGroups = {};
    const mirrorGroups = {};
    for (const sx of [-1, 1]) {
      const sk = sx < 0 ? 'L' : 'R';
      const stepG = new THREE.Group();
      stepG.position.set(sx * (halfBodyX + 0.06), 0.56, 0.02);
      addTrimBox(stepG, 0.16, 0.07, isPickup ? 1.55 : 1.18, trimBlackMat, 0, 0, 0);
      body.add(stepG);
      sideStepGroups[sk] = stepG;

      for (const [fKey, fz] of [['F' + sk, fAxleZ], ['R' + sk, rAxleZ]]) {
        const fg = new THREE.Group();
        fg.position.set(sx * (halfBodyX + 0.07), 0.96, fz);
        addTrimBox(fg, 0.22, 0.09, 0.96, trimBlackMat, 0, 0.08, 0);
        addTrimBox(fg, 0.20, 0.26, 0.08, trimBlackMat, 0, -0.06, -0.45, -0.30, 0, 0);
        addTrimBox(fg, 0.20, 0.26, 0.08, trimBlackMat, 0, -0.06, 0.45, 0.30, 0, 0);
        body.add(fg);
        fenderGroups[fKey] = fg;
      }

      const mirG = new THREE.Group();
      mirG.position.set(sx * (halfBodyX + 0.10), mirY, mirZ);
      addTrimBox(mirG, 0.16, 0.04, 0.04, trimBlackMat, -sx * 0.05, -0.02, 0);
      addTrimBox(mirG, 0.11, 0.16, 0.12, trimBlackMat, sx * 0.05, 0.02, 0);
      body.add(mirG);
      mirrorGroups[sk] = mirG;

      const mfG = new THREE.Group();
      mfG.position.set(sx * (halfBodyX + 0.03), 0.42, rearZ - 0.32);
      addTrimBox(mfG, 0.34, 0.30, 0.04, trimBlackMat, 0, 0, 0, 0.08, 0, 0);
      body.add(mfG);
      mudFlapGroups[sk] = mfG;
    }

    const snorkelGroup = new THREE.Group();
    snorkelGroup.position.set(halfBodyX + 0.06, mirY + 0.20, mirZ - 0.05);
    addTrimCyl(snorkelGroup, 0.048, 0.048, 0.68, trimBlackMat, 0, -0.08, 0, 0.18, 0, 0);
    addTrimBox(snorkelGroup, 0.12, 0.12, 0.15, trimBlackMat, 0, 0.28, 0.05);
    body.add(snorkelGroup);

    const rearBumperGroup = new THREE.Group();
    rearBumperGroup.position.set(0, 0.64, rearZ);
    addTrimBox(rearBumperGroup, 1.92, 0.20, 0.20, trimBlackMat, 0, 0, 0);
    for (const sx of [-0.76, 0.76]) {
      addTrimBox(rearBumperGroup, 0.22, 0.06, 0.04, tailTrimMat, sx, 0, 0.11);
    }
    body.add(rearBumperGroup);

    spareGroup = new THREE.Group();
    baseSparePos = new THREE.Vector3(0, isPickup ? 1.24 : 1.22, rearZ + (isPickup ? 0.02 : -0.10));
    spareGroup.position.copy(baseSparePos);
    addTrimCyl(spareGroup, 0.44, 0.44, 0.28, trimBlackMat, 0, 0, 0, Math.PI / 2, 0, 0);
    addTrimCyl(spareGroup, 0.24, 0.24, 0.30, trimMetalMat, 0, 0, 0, Math.PI / 2, 0, 0);
    body.add(spareGroup);

    antennaPivot = new THREE.Group();
    antennaPivot.position.set(halfBodyX - 0.04, 1.34, rearZ - 0.16);
    addTrimCyl(antennaPivot, 0.012, 0.02, 1.38, trimBlackMat, 0, 0.68, 0);
    body.add(antennaPivot);

    cargoGroup = new THREE.Group();
    const roofCrateL = new THREE.Group();
    roofCrateL.position.set(-0.36, isPickup ? 1.44 : roofY + 0.12, isPickup ? 1.48 : 0.34);
    addTrimBox(roofCrateL, 0.52, 0.26, 0.64, cargoPackMat, 0, 0, 0);
    cargoGroup.add(roofCrateL);
    const jerryCanR = new THREE.Group();
    jerryCanR.position.set(0.38, isPickup ? 1.44 : roofY + 0.12, isPickup ? 1.48 : 0.34);
    addTrimBox(jerryCanR, 0.26, 0.30, 0.38, jerryOliveMat, 0, 0, 0);
    cargoGroup.add(jerryCanR);
    body.add(cargoGroup);

    parts = {
      frontBumper: frontBumperPivot,
      hood: hoodPivot,
      roofLights: roofLightsGroup,
      fenderFL: fenderGroups.FL,
      fenderFR: fenderGroups.FR,
      fenderRL: fenderGroups.RL,
      fenderRR: fenderGroups.RR,
      mirrorL: mirrorGroups.L,
      mirrorR: mirrorGroups.R,
      snorkel: snorkelGroup,
      sideStepL: sideStepGroups.L,
      sideStepR: sideStepGroups.R,
      mudFlapL: mudFlapGroups.L,
      mudFlapR: mudFlapGroups.R,
      roofCrateL,
      jerryCanR,
      rearBumper: rearBumperGroup,
      spareWheel: spareGroup,
      antenna: antennaPivot,
    };
  }

  const primaryPaintMat = paintMats[0] || new THREE.MeshStandardMaterial({ color: spec.defaultColor });
  const headlightLMat = headlightMat || makeDummyMat();
  const headlightRMat = headlightMat || makeDummyMat();
  const resolvedHeadlightMat = headlightMat || makeDummyMat();
  const resolvedBrakeMat = brakeLightMat || makeDummyMat();
  const reverseLightMat = makeDummyMat();

  const bodyRestY = groundShiftY;
  body.position.y = bodyRestY;

  // Collapse hundreds of static GLB sub-meshes by material into minimal draw calls
  // while leaving articulated wheels, hood, mirrors, and bumpers cleanly separated.
  mergeStaticGroupMeshes(modelWrap);
  mergeStaticGroupMeshes(hoodPivot);
  mergeStaticGroupMeshes(frontBumperPivot);
  if (parts.rearBumper) mergeStaticGroupMeshes(parts.rearBumper);
  if (parts.mirrorL) mergeStaticGroupMeshes(parts.mirrorL);
  if (parts.mirrorR) mergeStaticGroupMeshes(parts.mirrorR);
  if (parts.spareWheel) mergeStaticGroupMeshes(parts.spareWheel);
  for (const k of ['FL', 'FR', 'RL', 'RR']) {
    if (wheels[k] && wheels[k].spinGroup) mergeStaticGroupMeshes(wheels[k].spinGroup);
  }

  // Replace heavy high-poly vehicle shadow rendering with one ~24-tri stepped hull shadow proxy
  if (spec.id === 'flagship' || isMobile || isLowEnd) {
    root.updateMatrixWorld(true);
    const hullBox = new THREE.Box3().setFromObject(body);
    if (!hullBox.isEmpty()) {
      const hSize = new THREE.Vector3();
      const hCenter = new THREE.Vector3();
      hullBox.getSize(hSize);
      hullBox.getCenter(hCenter);
      root.traverse((o) => {
        if (o.isMesh) o.castShadow = false;
      });
      const proxy = buildSteppedVehicleShadowProxy(
        hSize.x,
        Math.max(0.28, hullBox.min.y - bodyRestY),
        hullBox.max.y - bodyRestY,
        hSize.z,
        hCenter.x,
        hCenter.z
      );
      body.add(proxy);
    }
  }

  scene.add(root);

  const api = {
    id: spec.id,
    root,
    body,
    bodyRestY,
    visualScale: modelScale,
    obbHalfW: spec.obbHalfW,
    obbHalfL: spec.obbHalfL,
    groundClearance: spec.groundClearance,
    hoodPivot,
    frontBumperPivot,
    frontBumperRestPos: baseFrontBumperPos,
    cargoGroup,
    spareGroup,
    antennaPivot,
    wheels,
    wheelMounts,
    axles: null,
    parts,
    paintMat: primaryPaintMat,
    glassMat: primaryGlassMat,
    baseColorHex: spec.defaultColor,
    headlightLMat,
    headlightRMat,
    headlightMat: resolvedHeadlightMat,
    brakeLightMat: resolvedBrakeMat,
    reverseLightMat,
    setCrackStage: (() => {
      let lastCrackStage = -1;
      return (stage = 0) => {
        const s = Math.max(0, Math.min(3, stage | 0));
        if (s === lastCrackStage) return;
        lastCrackStage = s;
        for (const g of glassMats) {
          g.mat.opacity = Math.min(0.84, g.baseOpacity + s * 0.13);
          g.mat.roughness = Math.min(0.68, g.baseRough + s * 0.18);
          if (g.mat.color) {
            g.mat.color.copy(g.baseColor).lerp(_crackTintColor, s * 0.22);
          }
        }
      };
    })(),
    setDamageTint(sc = 1) {
      const f = Math.max(0.4, Math.min(1, sc));
      for (const m of paintMats) {
        m.color.setHex(api.baseColorHex).multiplyScalar(f);
      }
      if (!paintMats.length && api.paintMat && api.paintMat.color) {
        api.paintMat.color.setHex(api.baseColorHex).multiplyScalar(f);
      }
    },
    setPaintColor(hex) {
      api.baseColorHex = hex;
      const r = ((hex >> 16) & 255) / 255;
      const g = ((hex >> 8) & 255) / 255;
      const b = (hex & 255) / 255;
      const isDarkBlack = spec.id === 'flagship' && (r * 0.299 + g * 0.587 + b * 0.114) < 0.08;
      for (const m of paintMats) {
        m.color.setHex(hex);
        if (spec.id === 'flagship') {
          m.metalness = isDarkBlack ? 0.0 : 0.18;
          if ('clearcoat' in m) m.clearcoat = isDarkBlack ? 0.72 : 0.88;
          if ('reflectivity' in m) m.reflectivity = isDarkBlack ? 0.28 : 0.72;
          m.envMapIntensity = isDarkBlack ? ((isMobile || isLowEnd) ? 0.24 : 0.18) : 0.75;
        }
      }
      if (spec.id === 'flagship') {
        for (const entry of bodyRoughEntries) {
          if (entry.isPaint) entry.baseEnv = isDarkBlack ? ((isMobile || isLowEnd) ? 0.24 : 0.18) : 0.75;
        }
      }
      if (!paintMats.length && api.paintMat && api.paintMat.color) {
        api.paintMat.color.setHex(hex);
      }
    },
    setEnvironmentState(wetness = 0, mud = 0) {
      const w = Math.max(0, Math.min(1, wetness));
      const md = Math.max(0, Math.min(1, mud));
      for (const entry of bodyRoughEntries) {
        entry.mat.roughness = Math.max(0.03, Math.min(0.96, entry.baseRough - w * 0.24 + md * 0.28));
        if (entry.isPaint && entry.mat.clearcoatRoughness !== undefined) {
          const baseCcR = entry.baseClearcoatRough ?? 0.12;
          entry.mat.clearcoatRoughness = Math.max(0.02, baseCcR - w * 0.06 + md * 0.20);
        }
        if (entry.baseEnv !== undefined) {
          entry.mat.envMapIntensity = Math.max(0.08, entry.baseEnv * (1 + w * 0.32 - md * 0.22));
        }
      }
    },
    resetDamage() {
      for (const pk in parts) {
        if (parts[pk]) parts[pk].visible = true;
      }
      api.setPaintColor(api.baseColorHex);
      api.setCrackStage(0);
      if (headlightMat) headlightMat.emissiveIntensity = 1.45;
      if (brakeLightMat) brakeLightMat.emissiveIntensity = 0.45;
      if (podGlowMat) podGlowMat.emissiveIntensity = 1.45;
      hoodPivot.position.copy(baseHoodPos);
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

  // Preserve original GLB paint color until user picks a swatch (or use spec.defaultColor)
  if (spec.id === 'flagship') {
    api.setPaintColor(spec.defaultColor);
  } else if (primaryPaintMat.color) {
    api.baseColorHex = primaryPaintMat.color.getHex();
  }

  return api;
}

/**
 * Load all approved GLB vehicles (expedition_pickup.glb, suv-gloss-black.glb, offroad_buggy.glb).
 * Returns a map keyed by id: { pickup, flagship, buggy }.
 */
export async function loadExtraVehicles(scene, { maxAniso = 2, isLowEnd = false, isMobile = false, onProgress } = {}) {
  const loader = new GLTFLoader();
  const glbSpecs = VEHICLE_CATALOG.filter((v) => !!v.file);
  const out = {};
  let done = 0;

  await Promise.all(
    glbSpecs.map(async (spec) => {
      try {
        const gltf = await loadGlb(loader, spec.file);
        out[spec.id] = buildGlbVehicleAdapter(scene, spec, gltf, { maxAniso, isLowEnd, isMobile });
      } catch (err) {
        if (spec.id === 'flagship') {
          out[spec.id] = createProceduralFlagshipSuv(scene, spec, { isLowEnd, isMobile });
        } else {
          console.warn(`Could not load vehicle ${spec.file}:`, err?.message || err);
        }
      }
      done++;
      if (onProgress) onProgress(done / glbSpecs.length, `Loading ${spec.label}…`);
    })
  );

  return out;
}
