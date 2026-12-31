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
  { id: 'buggy', label: 'Off-Road Buggy', driveLabel: 'AWD', kmhLabel: '160', file: './models/offroad_buggy.glb', paintMatName: 'buggy_paint_blue', defaultColor: 0x1e4ea8 },
];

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

function makeDummyMat() {
  return { emissiveIntensity: 0, color: new THREE.Color(0xffffff) };
}
const _crackTintColor = new THREE.Color(0xcfd6de);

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
  const glassMats = [];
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
      const mats0 = Array.isArray(obj.material) ? obj.material : [obj.material];
      const isGlassObj = mats0.some((m) => m && ((m.name || '').toLowerCase().includes('glass') || m.transparent));
      obj.castShadow = !isGlassObj;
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
            const pMat = new THREE.MeshPhysicalMaterial({
              name: m.name,
              color: m.color ? m.color.clone() : new THREE.Color(spec.defaultColor),
              map: m.map || null,
              normalMap: m.normalMap || null,
              roughnessMap: m.roughnessMap || null,
              metalnessMap: m.metalnessMap || null,
              aoMap: m.aoMap || null,
              metalness: Math.min(0.45, Math.max(0.28, m.metalness ?? 0.34)),
              roughness: Math.min(0.36, Math.max(0.22, m.roughness ?? 0.28)),
              clearcoat: 0.88,
              clearcoatRoughness: 0.12,
              reflectivity: 0.92,
              envMapIntensity: 1.75,
            });
            m.userData.__krPhysicalPaint = pMat;
            paintMats.push(pMat);
            bodyRoughEntries.push({ mat: pMat, baseRough: pMat.roughness, baseEnv: pMat.envMapIntensity, isPaint: true });
          }
          return m.userData.__krPhysicalPaint;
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
          m.opacity = 0.44;
          m.roughness = 0.04;
          m.metalness = 0.18;
          m.envMapIntensity = 1.90;
          glassMats.push({
            mat: m,
            baseColor: m.color ? m.color.clone() : new THREE.Color(0xffffff),
            baseOpacity: 0.44,
            baseRough: 0.04,
          });
        } else if (mn.includes('chrome') || mn.includes('alloy')) {
          m.roughness = Math.min(0.22, m.roughness ?? 0.18);
          m.envMapIntensity = 1.65;
        } else if (mn.includes('tyre') || mn.includes('rubber')) {
          m.roughness = 0.88;
          m.metalness = 0.0;
          bodyRoughEntries.push({ mat: m, baseRough: m.roughness, baseEnv: 0.42 });
        }
        return m;
      });
      obj.material = Array.isArray(obj.material) ? mappedMats : mappedMats[0];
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

  // Move non-wheel/non-hood meshes into modelWrap (inside body so suspension pitch/roll moves chassis)
  const chassisParts = topNodes.filter((c) => !wheelNodes.includes(c) && c !== hoodNode);
  for (const part of chassisParts) {
    modelWrap.add(part);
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
    wheelMounts[key] = { x: rx, y: ry, z: rz, front: rz < 0 };
  }

  // Ensure all 4 wheel slots always exist even if a GLB omitted one
  const fallbackMounts = {
    FL: { x: -0.95, y: 0.5, z: -1.2, front: true },
    FR: { x: 0.95, y: 0.5, z: -1.2, front: true },
    RL: { x: -0.95, y: 0.5, z: 1.2, front: false },
    RR: { x: 0.95, y: 0.5, z: 1.2, front: false },
  };
  for (const k of ['FL', 'FR', 'RL', 'RR']) {
    if (!wheels[k]) {
      const dummyG = new THREE.Group();
      wheels[k] = { mount: dummyG, steerPivot: dummyG, spinGroup: dummyG, baseY: 0.5 };
      wheelMounts[k] = { ...fallbackMounts[k] };
    }
  }

  // Real articulated GLB hood mounted on cowl hinge in body (-Z forward) space!
  const hoodPivot = new THREE.Group();
  const baseHoodPos = new THREE.Vector3(0, 1.39, -0.96);
  if (hoodNode) {
    baseHoodPos.set(-hoodNode.position.x, hoodNode.position.y, -hoodNode.position.z);
    hoodPivot.position.copy(baseHoodPos);
    const hoodOrient = new THREE.Group();
    hoodOrient.rotation.y = Math.PI;
    hoodNode.position.set(0, 0, 0);
    hoodOrient.add(hoodNode);
    hoodPivot.add(hoodOrient);
  }
  body.add(hoodPivot);

  // Shared lightweight rugged off-road materials matched to GLB silhouette & dimensions
  const isPickup = spec.id === 'pickup';
  const trimBlackMat = new THREE.MeshStandardMaterial({ color: 0x1e2126, roughness: 0.82, metalness: 0.16 });
  const trimMetalMat = new THREE.MeshStandardMaterial({ color: 0x383e46, roughness: 0.45, metalness: 0.62 });
  const podGlowMat = new THREE.MeshStandardMaterial({ color: 0xfff8e2, emissive: 0xffe4aa, emissiveIntensity: 1.45, roughness: 0.12 });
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

  // Vehicle-calibrated coordinates from real GLB bounding boxes
  const frontZ = isPickup ? -2.36 : -1.92;
  const rearZ = isPickup ? 2.46 : 1.82;
  const halfBodyX = isPickup ? 0.88 : 0.92;
  const fAxleZ = isPickup ? -1.55 : -1.45;
  const rAxleZ = isPickup ? 1.55 : 1.25;
  const roofY = isPickup ? 2.20 : 2.02;
  const roofZ = isPickup ? -0.35 : -0.34;
  const mirZ = isPickup ? -0.82 : -0.62;
  const mirY = isPickup ? 1.52 : 1.38;

  // Front steel bull-bar / pre-runner stinger bumper
  const frontBumperPivot = new THREE.Group();
  const baseFrontBumperPos = new THREE.Vector3(0, 0.66, frontZ);
  frontBumperPivot.position.copy(baseFrontBumperPos);
  addTrimBox(frontBumperPivot, 1.94, 0.18, 0.22, trimBlackMat, 0, 0, 0);
  addTrimCyl(frontBumperPivot, 0.036, 0.036, 0.84, trimMetalMat, 0, 0.34, -0.08, 0, 0, Math.PI / 2);
  for (const sx of [-0.42, 0.42]) {
    addTrimCyl(frontBumperPivot, 0.034, 0.034, 0.36, trimMetalMat, sx, 0.18, -0.08);
    addTrimCyl(frontBumperPivot, 0.065, 0.065, 0.05, podGlowMat, sx * 1.4, 0.02, -0.11, Math.PI / 2, 0, 0);
  }
  body.add(frontBumperPivot);

  // Roof LED rally light bar
  const roofLightsGroup = new THREE.Group();
  roofLightsGroup.position.set(0, roofY, roofZ);
  addTrimBox(roofLightsGroup, 1.22, 0.06, 0.08, trimBlackMat, 0, -0.02, 0);
  for (let i = -1.5; i <= 1.5; i += 1) {
    addTrimCyl(roofLightsGroup, 0.072, 0.072, 0.08, trimBlackMat, i * 0.26, 0.03, 0, Math.PI / 2, 0, 0);
    addTrimCyl(roofLightsGroup, 0.056, 0.056, 0.03, podGlowMat, i * 0.26, 0.03, -0.045, Math.PI / 2, 0, 0);
  }
  body.add(roofLightsGroup);

  // Side rock sliders / nerf bars, flared fenders, mirrors, mudflaps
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

  // Right-side A-pillar snorkel
  const snorkelGroup = new THREE.Group();
  snorkelGroup.position.set(halfBodyX + 0.06, mirY + 0.20, mirZ - 0.05);
  addTrimCyl(snorkelGroup, 0.048, 0.048, 0.68, trimBlackMat, 0, -0.08, 0, 0.18, 0, 0);
  addTrimBox(snorkelGroup, 0.12, 0.12, 0.15, trimBlackMat, 0, 0.28, 0.05);
  body.add(snorkelGroup);

  // Rear steel bumper / cage guard
  const rearBumperGroup = new THREE.Group();
  rearBumperGroup.position.set(0, 0.64, rearZ);
  addTrimBox(rearBumperGroup, 1.92, 0.20, 0.20, trimBlackMat, 0, 0, 0);
  for (const sx of [-0.76, 0.76]) {
    addTrimBox(rearBumperGroup, 0.22, 0.06, 0.04, tailTrimMat, sx, 0, 0.11);
  }
  body.add(rearBumperGroup);

  // Rear spare tire assembly
  const spareGroup = new THREE.Group();
  const baseSparePos = new THREE.Vector3(0, isPickup ? 1.24 : 1.22, rearZ + (isPickup ? 0.02 : -0.10));
  spareGroup.position.copy(baseSparePos);
  addTrimCyl(spareGroup, 0.44, 0.44, 0.28, trimBlackMat, 0, 0, 0, Math.PI / 2, 0, 0);
  addTrimCyl(spareGroup, 0.24, 0.24, 0.30, trimMetalMat, 0, 0, 0, Math.PI / 2, 0, 0);
  body.add(spareGroup);

  // Rear-right flexible whip antenna
  const antennaPivot = new THREE.Group();
  antennaPivot.position.set(halfBodyX - 0.04, 1.34, rearZ - 0.16);
  addTrimCyl(antennaPivot, 0.012, 0.02, 1.38, trimBlackMat, 0, 0.68, 0);
  body.add(antennaPivot);

  // Expedition bed/roof cargo packs
  const cargoGroup = new THREE.Group();
  const roofCrateL = new THREE.Group();
  roofCrateL.position.set(-0.36, isPickup ? 1.44 : roofY + 0.12, isPickup ? 1.48 : 0.34);
  addTrimBox(roofCrateL, 0.52, 0.26, 0.64, cargoPackMat, 0, 0, 0);
  cargoGroup.add(roofCrateL);
  const jerryCanR = new THREE.Group();
  jerryCanR.position.set(0.38, isPickup ? 1.44 : roofY + 0.12, isPickup ? 1.48 : 0.34);
  addTrimBox(jerryCanR, 0.26, 0.30, 0.38, jerryOliveMat, 0, 0, 0);
  cargoGroup.add(jerryCanR);
  body.add(cargoGroup);

  const parts = {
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
    frontBumperRestPos: baseFrontBumperPos,
    cargoGroup,
    spareGroup,
    antennaPivot,
    wheels,
    wheelMounts,
    axles: null,
    parts,
    paintMat: primaryPaintMat,
    baseColorHex: spec.defaultColor,
    headlightLMat,
    headlightRMat,
    headlightMat: resolvedHeadlightMat,
    brakeLightMat: resolvedBrakeMat,
    reverseLightMat,
    setCrackStage(stage = 0) {
      const s = Math.max(0, Math.min(3, stage | 0));
      for (const g of glassMats) {
        g.mat.opacity = Math.min(0.84, g.baseOpacity + s * 0.13);
        g.mat.roughness = Math.min(0.68, g.baseRough + s * 0.18);
        if (g.mat.color) {
          g.mat.color.copy(g.baseColor).lerp(_crackTintColor, s * 0.22);
        }
      }
    },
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
        if (entry.isPaint && entry.mat.clearcoatRoughness !== undefined) {
          entry.mat.clearcoatRoughness = Math.max(0.03, 0.12 - w * 0.09 + md * 0.20);
        }
        if (entry.baseEnv !== undefined) {
          entry.mat.envMapIntensity = entry.baseEnv + w * 0.48 - md * 0.25;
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
      podGlowMat.emissiveIntensity = 1.45;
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
      try {
        const gltf = await loadGlb(loader, spec.file);
        out[spec.id] = buildGlbVehicleAdapter(scene, spec, gltf, { maxAniso, isLowEnd });
      } catch (err) {
        console.warn(`Could not load vehicle ${spec.file}:`, err?.message || err);
      }
      done++;
      if (onProgress) onProgress(done / glbSpecs.length, `Loading ${spec.label}…`);
    })
  );

  return out;
}
