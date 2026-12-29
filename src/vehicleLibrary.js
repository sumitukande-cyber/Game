/**
 * Photorealistic GLB Vehicle Loader & Switcher (Three.js r128).
 *
 * Loads ONLY the two approved uploaded vehicles:
 *   - expedition_pickup.glb  (Expedition Pickup)
 *   - offroad_buggy.glb      (Off-Road Buggy)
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

export const VEHICLE_CATALOG = [
  { id: 'jeep', label: 'Classic Jeep', driveLabel: '4×4', kmhLabel: '119', defaultColor: 0xe05a1b },
  { id: 'pickup', label: 'Expedition Pickup', driveLabel: '4×4', kmhLabel: '119', file: './models/expedition_pickup.glb', paintMatName: 'pickup_paint_green', defaultColor: 0x2f5a38 },
  { id: 'buggy', label: 'Off-Road Buggy', driveLabel: 'AWD', kmhLabel: '119', file: './models/offroad_buggy.glb', paintMatName: 'buggy_paint_blue', defaultColor: 0x1e4ea8 },
];

function loadGlb(loader, url) {
  return new Promise((resolve, reject) => {
    loader.load(url, resolve, undefined, reject);
  });
}

function makeDummyMat() {
  return { emissiveIntensity: 0, color: new THREE.Color(0xffffff) };
}

function buildGlbVehicleAdapter(scene, spec, gltf, { maxAniso = 2, isLowEnd = false } = {}) {
  const root = new THREE.Group();
  root.name = `vehicle_${spec.id}`;
  root.visible = false;

  const body = new THREE.Group();
  body.name = `${spec.id}_body`;
  root.add(body);

  // Orient source GLB so headlamps face -Z (Kashmir Rally forward axis)
  const modelWrap = new THREE.Group();
  modelWrap.rotation.y = Math.PI;
  body.add(modelWrap);

  const rawScene = gltf.scene;
  rawScene.updateMatrixWorld(true);

  const paintMats = [];
  const bodyRoughEntries = [];
  let headlightMat = null;
  let brakeLightMat = null;
  const wheelNodes = [];
  let hoodNode = null;

  rawScene.traverse((obj) => {
    if (obj.isMesh) {
      // Enable crisp shadows on main chassis only; avoid heavy wheel shadow overhead on mobile
      const nm = (obj.name || '').toLowerCase();
      const pnm = obj.parent && obj.parent.name ? obj.parent.name.toLowerCase() : '';
      const isWheelMesh = nm.includes('wheel') || pnm.includes('wheel');
      obj.castShadow = !isLowEnd && !isWheelMesh;
      obj.receiveShadow = true;

      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => {
        if (!m) return;
        const mn = (m.name || '').toLowerCase();
        if (m.map) {
          m.map.anisotropy = Math.min(maxAniso, 2);
          m.map.needsUpdate = true;
        }
        if (mn === spec.paintMatName) {
          if (!paintMats.includes(m)) {
            m.metalness = Math.min(0.42, Math.max(0.24, m.metalness ?? 0.3));
            m.roughness = Math.min(0.42, Math.max(0.24, m.roughness ?? 0.3));
            m.envMapIntensity = 1.25;
            paintMats.push(m);
            bodyRoughEntries.push({ mat: m, baseRough: m.roughness, baseEnv: m.envMapIntensity });
          }
        } else if (mn.includes('headlamp')) {
          m.emissive = new THREE.Color(0xffdfa8);
          m.emissiveIntensity = 1.45;
          headlightMat = m;
        } else if (mn.includes('tail_lens')) {
          m.emissive = new THREE.Color(0xff1e10);
          m.emissiveIntensity = 0.45;
          brakeLightMat = m;
        } else if (mn.includes('glass')) {
          m.transparent = true;
          m.opacity = 0.42;
          m.roughness = 0.08;
          m.metalness = 0.15;
          m.envMapIntensity = 1.5;
        } else if (mn.includes('chrome') || mn.includes('alloy')) {
          m.envMapIntensity = 1.25;
        } else if (mn.includes('tyre') || mn.includes('rubber')) {
          m.roughness = 0.9;
          m.metalness = 0.0;
          bodyRoughEntries.push({ mat: m, baseRough: m.roughness, baseEnv: 0.35 });
        }
      });
    }
  });

  // Collect direct named nodes for wheels & hood
  const topNodes = [...rawScene.children];
  for (const child of topNodes) {
    const nm = (child.name || '').toLowerCase();
    if (nm.startsWith('wheel_')) wheelNodes.push(child);
    else if (nm === 'hood') hoodNode = child;
  }

  // Compute exact wheel bottoms so tires ALWAYS sit squarely on terrain y = 0
  let minWheelBottom = Infinity;
  const wheelBox = new THREE.Box3();
  for (const wn of wheelNodes) {
    wheelBox.setFromObject(wn);
    if (wheelBox.min.y < minWheelBottom) minWheelBottom = wheelBox.min.y;
  }
  const groundShiftY = Number.isFinite(minWheelBottom) ? -minWheelBottom : 0;

  // Move non-wheel meshes into modelWrap (inside body so suspension pitch/roll moves chassis)
  const chassisParts = topNodes.filter((c) => !wheelNodes.includes(c));
  for (const part of chassisParts) {
    modelWrap.add(part);
  }

  // Wrap each wheel into { mount, steerPivot, spinGroup, baseY } inside root so
  // independent suspension, steering, camber, and rolling match Kashmir Rally physics!
  const wheelWrap = new THREE.Group();
  wheelWrap.rotation.y = 0; // Positioned directly in root's -Z-forward coordinate frame
  root.add(wheelWrap);

  const wheels = {};
  const tmpPos = new THREE.Vector3();
  for (const wn of wheelNodes) {
    tmpPos.copy(wn.position);
    // Apply the Math.PI Y rotation into root space so FL/FR/RL/RR match steering & camber sides
    const rx = -tmpPos.x;
    const rz = -tmpPos.z;
    const ry = tmpPos.y + groundShiftY;
    const key = (rz < 0 ? 'F' : 'R') + (rx < 0 ? 'L' : 'R');

    const mount = new THREE.Group();
    mount.position.set(rx, ry, rz);
    const steerPivot = new THREE.Group();
    const spinGroup = new THREE.Group();

    // Reset wheel child transform and apply PI yaw inside spinGroup so hub/tread faces outward
    wn.position.set(0, 0, 0);
    wn.rotation.set(0, Math.PI, 0);
    spinGroup.add(wn);
    steerPivot.add(spinGroup);
    mount.add(steerPivot);
    wheelWrap.add(mount);

    wheels[key] = { mount, steerPivot, spinGroup, baseY: ry };
  }

  // Ensure all 4 wheel slots always exist even if a GLB omitted one
  for (const k of ['FL', 'FR', 'RL', 'RR']) {
    if (!wheels[k]) {
      const dummyG = new THREE.Group();
      wheels[k] = { mount: dummyG, steerPivot: dummyG, spinGroup: dummyG, baseY: 0.5 };
    }
  }

  // Keep GLB hood node intact in chassis; use safe pivot stub to avoid clipping on impact
  const hoodPivot = new THREE.Group();
  const baseHoodRotX = 0;
  const frontBumperPivot = new THREE.Group();
  const cargoGroup = new THREE.Group();
  const spareGroup = new THREE.Group();
  const antennaPivot = new THREE.Group();

  const primaryPaintMat = paintMats[0] || new THREE.MeshStandardMaterial({ color: spec.defaultColor });
  const headlightLMat = headlightMat || makeDummyMat();
  const headlightRMat = headlightMat || makeDummyMat();
  const resolvedHeadlightMat = headlightMat || makeDummyMat();
  const resolvedBrakeMat = brakeLightMat || makeDummyMat();
  const reverseLightMat = makeDummyMat();

  const bodyRestY = groundShiftY;
  body.position.y = bodyRestY;

  scene.add(root);

  const api = {
    id: spec.id,
    root,
    body,
    bodyRestY,
    hoodPivot,
    frontBumperPivot,
    cargoGroup,
    spareGroup,
    antennaPivot,
    wheels,
    axles: null,
    paintMat: primaryPaintMat,
    baseColorHex: spec.defaultColor,
    headlightLMat,
    headlightRMat,
    headlightMat: resolvedHeadlightMat,
    brakeLightMat: resolvedBrakeMat,
    reverseLightMat,
    setCrackStage() {},
    setPaintColor(hex) {
      api.baseColorHex = hex;
      for (const m of paintMats) {
        m.color.setHex(hex);
      }
      if (!paintMats.length && api.paintMat && api.paintMat.color) {
        api.paintMat.color.setHex(hex);
      }
    },
    setEnvironmentState(wetness = 0, mud = 0) {
      const w = Math.max(0, Math.min(1, wetness));
      const md = Math.max(0, Math.min(1, mud));
      for (const entry of bodyRoughEntries) {
        entry.mat.roughness = Math.max(0.08, Math.min(0.96, entry.baseRough - w * 0.24 + md * 0.28));
        if (entry.baseEnv !== undefined) {
          entry.mat.envMapIntensity = entry.baseEnv + w * 0.48 - md * 0.25;
        }
      }
    },
    resetDamage() {
      api.setPaintColor(api.baseColorHex);
      if (headlightMat) headlightMat.emissiveIntensity = 1.45;
      if (brakeLightMat) brakeLightMat.emissiveIntensity = 0.45;
      hoodPivot.rotation.set(baseHoodRotX, 0, 0);
      body.scale.set(1, 1, 1);
    },
  };

  // Preserve original GLB paint color until user picks a swatch
  if (primaryPaintMat.color) {
    api.baseColorHex = primaryPaintMat.color.getHex();
  }

  return api;
}

/**
 * Load both approved GLB vehicles (expedition_pickup.glb & offroad_buggy.glb).
 * Returns a map keyed by id: { pickup, buggy }.
 */
export async function loadExtraVehicles(scene, { maxAniso = 2, isLowEnd = false, onProgress } = {}) {
  const loader = new GLTFLoader();
  const glbSpecs = VEHICLE_CATALOG.filter((v) => !!v.file);
  const out = {};
  let done = 0;

  await Promise.all(
    glbSpecs.map(async (spec) => {
      const gltf = await loadGlb(loader, spec.file);
      out[spec.id] = buildGlbVehicleAdapter(scene, spec, gltf, { maxAniso, isLowEnd });
      done++;
      if (onProgress) onProgress(done / glbSpecs.length, `Loading ${spec.label}…`);
    })
  );

  return out;
}
