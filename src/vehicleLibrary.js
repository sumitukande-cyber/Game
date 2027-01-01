/**
 * Simple Procedural Low-Poly Vehicle Library (Zero external 3D models / zero GLBs).
 *
 * Provides clean, lightweight geometric 4x4 models for:
 *   - pickup   (Expedition Pickup)
 *   - flagship (Flagship SUV)
 *   - buggy    (Off-Road Buggy)
 *
 * Preserves the exact vehicle adapter contract expected by main.js, garage.js, and vehiclePhysics.js.
 */
import * as THREE from 'three';

export const VEHICLE_CATALOG = [
  { id: 'pickup', label: 'Expedition Pickup', driveLabel: '4×4', kmhLabel: '119', defaultColor: 0x3b6e45 },
  { id: 'flagship', label: 'Flagship SUV', driveLabel: '4×4', kmhLabel: '134', defaultColor: 0x22262e, obbHalfW: 1.38, obbHalfL: 2.15, groundClearance: 0.62 },
  { id: 'buggy', label: 'Off-Road Buggy', driveLabel: 'AWD', kmhLabel: '160', defaultColor: 0x2563eb },
];

const _crackTintColor = new THREE.Color(0xd2dde6);

function makeBox(parent, w, h, d, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function makeSimpleWheel(radius, width, tireMat, rimMat, hubMat, baseY = radius) {
  const mount = new THREE.Group();
  const steerPivot = new THREE.Group();
  const spinGroup = new THREE.Group();
  mount.add(steerPivot);
  steerPivot.add(spinGroup);

  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 12), tireMat);
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  tire.receiveShadow = true;
  spinGroup.add(tire);

  const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, width + 0.02, 8), rimMat);
  rim.rotation.z = Math.PI / 2;
  spinGroup.add(rim);

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.22, radius * 0.22, width + 0.05, 6), hubMat);
  hub.rotation.z = Math.PI / 2;
  spinGroup.add(hub);

  return { mount, steerPivot, spinGroup, baseY, radius };
}

function buildSimpleVehicle(scene, spec) {
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';

  const bodyRestY = spec.id === 'buggy' ? 0.14 : (spec.id === 'flagship' ? 0.22 : 0.18);
  const body = new THREE.Group();
  body.position.y = bodyRestY;
  root.add(body);

  const isBuggy = spec.id === 'buggy';
  const isFlagship = spec.id === 'flagship';

  const paintMat = new THREE.MeshLambertMaterial({ color: spec.defaultColor });
  const trimMat = new THREE.MeshLambertMaterial({ color: 0x22252b });
  const roofMat = new THREE.MeshLambertMaterial({ color: isFlagship ? 0x2c313b : (isBuggy ? 0x1e293b : 0xe5e0d5) });
  const tireMat = new THREE.MeshLambertMaterial({ color: 0x1c1e22 });
  const rimMat = new THREE.MeshLambertMaterial({ color: isFlagship ? 0xb8c0ca : 0x8f98a3 });
  const hubMat = new THREE.MeshLambertMaterial({ color: isBuggy ? 0xf59e0b : 0xb91c1c });
  const glassBaseColor = new THREE.Color(0x284359);
  const glassMat = new THREE.MeshLambertMaterial({
    color: glassBaseColor.clone(),
    transparent: true,
    opacity: 0.62,
  });
  const headlightLMat = new THREE.MeshBasicMaterial({ color: 0xfff3c4 });
  const headlightRMat = new THREE.MeshBasicMaterial({ color: 0xfff3c4 });
  const headlightMat = {
    _i: 1.65,
    get emissiveIntensity() { return this._i; },
    set emissiveIntensity(v) {
      this._i = v;
      const t = Math.max(0.15, Math.min(1, v / 1.65));
      headlightLMat.color.setRGB(t, t * 0.95, t * 0.77);
      headlightRMat.color.setRGB(t, t * 0.95, t * 0.77);
    },
  };
  const brakeColor = new THREE.Color(0xaa1d1d);
  const brakeLightMat = new THREE.MeshBasicMaterial({ color: brakeColor.clone() });
  Object.defineProperty(brakeLightMat, 'emissiveIntensity', {
    get() { return this._i ?? 0.45; },
    set(v) {
      this._i = v;
      const s = Math.max(0.25, Math.min(1.5, 0.35 + v * 0.6));
      this.color.setRGB(Math.min(1, 0.85 * s), 0.1 * s, 0.08 * s);
    },
  });
  const reverseLightMat = new THREE.MeshBasicMaterial({ color: 0x444444 });
  Object.defineProperty(reverseLightMat, 'emissiveIntensity', {
    get() { return this._i ?? 0; },
    set(v) {
      this._i = v;
      const s = Math.max(0.22, Math.min(1, 0.25 + v * 0.75));
      this.color.setRGB(s, s, s);
    },
  });

  // Dimensions tuned cleanly per vehicle archetype
  const W = isBuggy ? 1.72 : (isFlagship ? 2.04 : 1.92);
  const L = isBuggy ? 3.45 : (isFlagship ? 4.45 : 4.35);
  const chassisY = isBuggy ? 0.56 : 0.74;
  const chassisH = isBuggy ? 0.42 : 0.58;
  const wheelR = isBuggy ? 0.44 : (isFlagship ? 0.50 : 0.48);
  const wheelW = isBuggy ? 0.38 : 0.34;
  const trackX = isBuggy ? 0.98 : (isFlagship ? 1.02 : 0.96);
  const frontZ = isBuggy ? -1.24 : -1.36;
  const rearZ = isBuggy ? 1.24 : 1.38;

  // Main chassis tub + underbody frame
  makeBox(body, W * 0.88, 0.22, L * 0.90, trimMat, 0, chassisY - chassisH * 0.5 + 0.04, 0);
  makeBox(body, W, chassisH, L, paintMat, 0, chassisY, 0);

  // Hood pivot (front)
  const hoodPivot = new THREE.Group();
  hoodPivot.position.set(0, chassisY + chassisH * 0.5, -0.45);
  body.add(hoodPivot);
  const hoodMesh = makeBox(hoodPivot, W * 0.94, 0.14, isBuggy ? 1.05 : 1.35, paintMat, 0, 0.07, isBuggy ? -0.58 : -0.78);

  // Cabin / Greenhouse
  const cabinZ = isBuggy ? 0.15 : (isFlagship ? 0.35 : -0.05);
  const cabinL = isBuggy ? 1.45 : (isFlagship ? 2.55 : 1.65);
  const cabinH = isBuggy ? 0.62 : 0.74;
  const cabinMesh = makeBox(body, W * 0.88, cabinH, cabinL, glassMat, 0, chassisY + chassisH * 0.5 + cabinH * 0.46, cabinZ);
  // Simple roof slab + pillars
  const roofMesh = makeBox(body, W * 0.92, 0.11, cabinL * 0.98, roofMat, 0, chassisY + chassisH * 0.5 + cabinH + 0.02, cabinZ);
  const cornerX = W * 0.43;
  const cornerZF = cabinZ - cabinL * 0.46;
  const cornerZR = cabinZ + cabinL * 0.46;
  for (const sx of [-1, 1]) {
    makeBox(body, 0.10, cabinH, 0.10, roofMat, sx * cornerX, chassisY + chassisH * 0.5 + cabinH * 0.48, cornerZF);
    makeBox(body, 0.10, cabinH, 0.10, roofMat, sx * cornerX, chassisY + chassisH * 0.5 + cabinH * 0.48, cornerZR);
  }

  // Front & rear bumpers
  const frontBumperPivot = new THREE.Group();
  const baseFrontBumperPos = new THREE.Vector3(0, chassisY - 0.10, -L * 0.5 - 0.09);
  frontBumperPivot.position.copy(baseFrontBumperPos);
  body.add(frontBumperPivot);
  const frontBumperMesh = makeBox(frontBumperPivot, W * 1.02, 0.24, 0.20, trimMat, 0, 0, 0);
  const rearBumperMesh = makeBox(body, W * 1.02, 0.24, 0.20, trimMat, 0, chassisY - 0.10, L * 0.5 + 0.09);

  // Headlights, taillights & reverse lamps
  const hlL = makeBox(body, 0.34, 0.18, 0.08, headlightLMat, -W * 0.34, chassisY + 0.08, -L * 0.5 - 0.02);
  const hlR = makeBox(body, 0.34, 0.18, 0.08, headlightRMat, W * 0.34, chassisY + 0.08, -L * 0.5 - 0.02);
  makeBox(body, 0.30, 0.16, 0.08, brakeLightMat, -W * 0.35, chassisY + 0.08, L * 0.5 + 0.02);
  makeBox(body, 0.30, 0.16, 0.08, brakeLightMat, W * 0.35, chassisY + 0.08, L * 0.5 + 0.02);
  makeBox(body, 0.20, 0.09, 0.08, reverseLightMat, -W * 0.35, chassisY - 0.08, L * 0.5 + 0.02);
  makeBox(body, 0.20, 0.09, 0.08, reverseLightMat, W * 0.35, chassisY - 0.08, L * 0.5 + 0.02);

  // Grille
  makeBox(body, W * 0.44, 0.24, 0.06, trimMat, 0, chassisY + 0.06, -L * 0.5 - 0.02);

  // Cargo / Roof rack group (simple)
  const cargoGroup = new THREE.Group();
  body.add(cargoGroup);
  const spareGroup = new THREE.Group();
  const baseSparePos = new THREE.Vector3(0, chassisY + 0.20, L * 0.5 + 0.16);
  spareGroup.position.copy(baseSparePos);
  body.add(spareGroup);

  if (spec.id === 'pickup') {
    // Simple open bed rails + cargo box
    makeBox(cargoGroup, W * 0.72, 0.34, 0.90, new THREE.MeshLambertMaterial({ color: 0x9c7f56 }), 0, chassisY + 0.44, 1.38);
    for (const sx of [-1, 1]) {
      makeBox(body, 0.10, 0.32, 1.35, paintMat, sx * (W * 0.46), chassisY + 0.44, 1.42);
    }
  } else if (isBuggy) {
    // Simple rear wing / roll bar
    makeBox(cargoGroup, W * 0.86, 0.08, 0.32, paintMat, 0, chassisY + 0.92, L * 0.42);
    makeBox(cargoGroup, 0.08, 0.45, 0.08, trimMat, -W * 0.30, chassisY + 0.68, L * 0.42);
    makeBox(cargoGroup, 0.08, 0.45, 0.08, trimMat, W * 0.30, chassisY + 0.68, L * 0.42);
  } else {
    // Flagship simple roof rail bars
    for (const sx of [-1, 1]) {
      makeBox(cargoGroup, 0.07, 0.08, cabinL * 0.78, trimMat, sx * W * 0.38, chassisY + chassisH * 0.5 + cabinH + 0.11, cabinZ);
    }
  }

  // Simple spare tire on rear
  const spareTire = new THREE.Mesh(new THREE.CylinderGeometry(wheelR * 0.78, wheelR * 0.78, 0.24, 10), tireMat);
  spareTire.rotation.x = Math.PI / 2;
  spareGroup.add(spareTire);

  // Simple antenna
  const antennaPivot = new THREE.Group();
  antennaPivot.position.set(W * 0.38, chassisY + 0.28, -L * 0.36);
  body.add(antennaPivot);
  makeBox(antennaPivot, 0.03, 0.75, 0.03, trimMat, 0, 0.37, 0);

  // 4 Simple articulated wheels
  const wheelMounts = {
    FL: { x: -trackX, y: wheelR, z: frontZ, radius: wheelR, front: true },
    FR: { x: trackX, y: wheelR, z: frontZ, radius: wheelR, front: true },
    RL: { x: -trackX, y: wheelR, z: rearZ, radius: wheelR, front: false },
    RR: { x: trackX, y: wheelR, z: rearZ, radius: wheelR, front: false },
  };
  const wheels = {};
  for (const key of ['FL', 'FR', 'RL', 'RR']) {
    const wm = wheelMounts[key];
    const w = makeSimpleWheel(wheelR, wheelW, tireMat, rimMat, hubMat, wm.y);
    w.mount.position.set(wm.x, wm.y, wm.z);
    root.add(w.mount);
    wheels[key] = w;
  }

  // Simple solid front & rear axle bars
  const axleGeo = new THREE.CylinderGeometry(0.06, 0.06, trackX * 2, 6).rotateZ(Math.PI / 2);
  const frontAxle = new THREE.Mesh(axleGeo, trimMat);
  frontAxle.position.set(0, wheelR, frontZ);
  root.add(frontAxle);
  const rearAxle = new THREE.Mesh(axleGeo, trimMat);
  rearAxle.position.set(0, wheelR, rearZ);
  root.add(rearAxle);

  scene.add(root);

  const parts = {
    frontBumper: frontBumperMesh,
    rearBumper: rearBumperMesh,
    hood: hoodMesh,
    roof: roofMesh,
    cargo: cargoGroup,
    spare: spareGroup,
    headlightL: hlL,
    headlightR: hlR,
    cabin: cabinMesh,
  };

  // Match headLightL/R emissiveIntensity getter/setter interface used by main.js
  Object.defineProperty(headlightLMat, 'emissiveIntensity', {
    get() { return this._i ?? 1.65; },
    set(v) {
      this._i = v;
      const t = Math.max(0.15, Math.min(1, v / 1.65));
      this.color.setRGB(t, t * 0.95, t * 0.77);
    },
  });
  Object.defineProperty(headlightRMat, 'emissiveIntensity', {
    get() { return this._i ?? 1.65; },
    set(v) {
      this._i = v;
      const t = Math.max(0.15, Math.min(1, v / 1.65));
      this.color.setRGB(t, t * 0.95, t * 0.77);
    },
  });

  const api = {
    id: spec.id,
    root,
    body,
    bodyRestY,
    liftOffsetY: 0,
    obbHalfW: spec.obbHalfW !== undefined ? spec.obbHalfW : W * 0.52,
    obbHalfL: spec.obbHalfL !== undefined ? spec.obbHalfL : L * 0.50,
    groundClearance: spec.groundClearance !== undefined ? spec.groundClearance : 0.48,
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
    baseColorHex: spec.defaultColor,
    headlightLMat,
    headlightRMat,
    headlightMat,
    brakeLightMat,
    reverseLightMat,
    setCrackStage(stage = 0) {
      const s = Math.max(0, Math.min(3, stage | 0));
      glassMat.opacity = Math.min(0.88, 0.62 + s * 0.09);
      glassMat.color.copy(glassBaseColor).lerp(_crackTintColor, s * 0.22);
    },
    setDamageTint(sc = 1) {
      const f = Math.max(0.4, Math.min(1, sc));
      paintMat.color.setHex(api.baseColorHex).multiplyScalar(f);
    },
    setPaintColor(hex) {
      api.baseColorHex = hex;
      paintMat.color.setHex(hex);
    },
    setEnvironmentState() {
      // Keep simple flat shading crisp regardless of wetness/mud
    },
    resetDamage() {
      for (const pk in parts) {
        if (parts[pk]) parts[pk].visible = true;
      }
      api.setPaintColor(api.baseColorHex);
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

export async function loadExtraVehicles(scene, { onProgress } = {}) {
  const out = {};
  VEHICLE_CATALOG.forEach((spec, idx) => {
    out[spec.id] = buildSimpleVehicle(scene, spec);
    if (onProgress) onProgress((idx + 1) / VEHICLE_CATALOG.length, `Building ${spec.label}…`);
  });
  return out;
}
