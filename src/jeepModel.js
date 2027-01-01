/**
 * Simple Low-Poly 4x4 Expedition Jeep builder (Zero external 3D models / lightweight flat shading).
 * Preserves the full adapter contract expected by main.js, garage.js, and vehiclePhysics.js.
 */
import * as THREE from 'three';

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

export function createRealisticJeep(scene, bodyColor = 0xe05a1b) {
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';

  const bodyRestY = 0.15;
  const body = new THREE.Group();
  body.position.y = bodyRestY;
  root.add(body);

  const paintMat = new THREE.MeshLambertMaterial({ color: bodyColor });
  const roofMat = new THREE.MeshLambertMaterial({ color: 0xece5d8 });
  const trimMat = new THREE.MeshLambertMaterial({ color: 0x20232a });
  const tireMat = new THREE.MeshLambertMaterial({ color: 0x1b1d21 });
  const rimMat = new THREE.MeshLambertMaterial({ color: 0x9aa3ad });
  const hubMat = new THREE.MeshLambertMaterial({ color: 0xb91c1c });
  const glassBaseColor = new THREE.Color(0x284359);
  const glassMat = new THREE.MeshLambertMaterial({
    color: glassBaseColor.clone(),
    transparent: true,
    opacity: 0.58,
  });

  const makeGlowMat = (r, g, b, init = 1.45) => {
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b) });
    m._i = init;
    Object.defineProperty(m, 'emissiveIntensity', {
      get() { return this._i; },
      set(v) {
        this._i = v;
        const s = Math.max(0.18, Math.min(1.2, v / 1.45));
        this.color.setRGB(Math.min(1, r * s), Math.min(1, g * s), Math.min(1, b * s));
      },
    });
    return m;
  };

  const headlightLMat = makeGlowMat(1.0, 0.94, 0.72, 1.65);
  const headlightRMat = makeGlowMat(1.0, 0.94, 0.72, 1.65);
  const headlightMat = {
    _i: 1.65,
    get emissiveIntensity() { return this._i; },
    set emissiveIntensity(v) {
      this._i = v;
      headlightLMat.emissiveIntensity = v;
      headlightRMat.emissiveIntensity = v;
    },
  };
  const brakeLightMat = makeGlowMat(0.92, 0.14, 0.10, 0.45);
  const reverseLightMat = makeGlowMat(0.85, 0.85, 0.85, 0.0);

  // Simple blocky 4x4 chassis & body
  makeBox(body, 1.68, 0.22, 3.42, trimMat, 0, 0.52, 0);
  makeBox(body, 1.88, 0.62, 3.56, paintMat, 0, 0.92, 0);

  // Hood pivot (front)
  const hoodPivot = new THREE.Group();
  hoodPivot.position.set(0, 1.32, -0.54);
  body.add(hoodPivot);
  const hoodMesh = makeBox(hoodPivot, 1.76, 0.14, 1.24, paintMat, 0, -0.02, -0.60);

  // Simple cabin + roof
  const cabinGlass = makeBox(body, 1.68, 0.72, 2.04, glassMat, 0, 1.56, 0.48);
  const roofMesh = makeBox(body, 1.76, 0.12, 2.12, roofMat, 0, 1.96, 0.48);
  for (const sx of [-1, 1]) {
    makeBox(body, 0.10, 0.72, 0.10, roofMat, sx * 0.80, 1.56, -0.48);
    makeBox(body, 0.10, 0.72, 0.10, roofMat, sx * 0.80, 1.56, 1.44);
  }

  // Front & rear bumpers
  const frontBumperPivot = new THREE.Group();
  frontBumperPivot.position.set(0, 0.66, -1.78);
  body.add(frontBumperPivot);
  const frontBumperMesh = makeBox(frontBumperPivot, 1.96, 0.24, 0.20, trimMat, 0, 0, 0);

  const rearBumperGroup = new THREE.Group();
  body.add(rearBumperGroup);
  makeBox(rearBumperGroup, 1.96, 0.24, 0.20, trimMat, 0, 0.66, 1.82);

  // Grille, headlights, brake lights & reverse lights
  const grilleGroup = new THREE.Group();
  body.add(grilleGroup);
  makeBox(grilleGroup, 0.92, 0.26, 0.06, trimMat, 0, 0.98, -1.79);
  makeBox(body, 0.30, 0.22, 0.08, headlightLMat, -0.66, 0.98, -1.79);
  makeBox(body, 0.30, 0.22, 0.08, headlightRMat, 0.66, 0.98, -1.79);
  makeBox(body, 0.26, 0.18, 0.08, brakeLightMat, -0.70, 0.98, 1.79);
  makeBox(body, 0.26, 0.18, 0.08, brakeLightMat, 0.70, 0.98, 1.79);
  makeBox(body, 0.18, 0.09, 0.08, reverseLightMat, -0.70, 0.80, 1.79);
  makeBox(body, 0.18, 0.09, 0.08, reverseLightMat, 0.70, 0.80, 1.79);

  // Simple roof cargo box
  const cargoGroup = new THREE.Group();
  body.add(cargoGroup);
  const roofCrateL = makeBox(cargoGroup, 0.66, 0.26, 0.90, new THREE.MeshLambertMaterial({ color: 0x9c825c }), -0.36, 2.15, 0.48);
  const jerryCanR = makeBox(cargoGroup, 0.30, 0.26, 0.44, new THREE.MeshLambertMaterial({ color: 0xb83222 }), 0.44, 2.15, 0.62);

  // Simple spare wheel on rear
  const spareGroup = new THREE.Group();
  spareGroup.position.set(0.08, 1.34, 1.78);
  body.add(spareGroup);
  const spareTire = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.22, 10), tireMat);
  spareTire.rotation.x = Math.PI / 2;
  spareGroup.add(spareTire);

  // Simple antenna
  const antennaPivot = new THREE.Group();
  antennaPivot.position.set(0.84, 1.24, -1.24);
  body.add(antennaPivot);
  makeBox(antennaPivot, 0.03, 0.82, 0.03, trimMat, 0, 0.41, 0);

  // 4 Simple articulated wheels
  const wheelR = 0.46;
  const wheelW = 0.34;
  const wheelMounts = {
    FL: { x: -0.98, y: 0.52, z: -1.22, radius: wheelR, front: true },
    FR: { x: 0.98, y: 0.52, z: -1.22, radius: wheelR, front: true },
    RL: { x: -0.98, y: 0.52, z: 1.22, radius: wheelR, front: false },
    RR: { x: 0.98, y: 0.52, z: 1.22, radius: wheelR, front: false },
  };
  const wheels = {};
  for (const key of ['FL', 'FR', 'RL', 'RR']) {
    const wm = wheelMounts[key];
    const w = makeSimpleWheel(wheelR, wheelW, tireMat, rimMat, hubMat, wm.y);
    w.mount.position.set(wm.x, wm.y, wm.z);
    root.add(w.mount);
    wheels[key] = w;
  }

  // Simple solid axles
  const axleGeo = new THREE.CylinderGeometry(0.06, 0.06, 1.96, 6).rotateZ(Math.PI / 2);
  const frontAxle = new THREE.Mesh(axleGeo, trimMat);
  frontAxle.position.set(0, 0.52, -1.22);
  root.add(frontAxle);
  const rearAxle = new THREE.Mesh(axleGeo, trimMat);
  rearAxle.position.set(0, 0.52, 1.22);
  root.add(rearAxle);

  const axles = { front: frontAxle, rear: rearAxle };

  scene.add(root);

  const _crackTint = new THREE.Color(0xd2dde6);
  const setCrackStage = (stage = 0) => {
    const s = Math.max(0, Math.min(3, stage | 0));
    glassMat.opacity = Math.min(0.88, 0.58 + s * 0.10);
    glassMat.color.copy(glassBaseColor).lerp(_crackTint, s * 0.22);
  };

  const parts = {
    frontBumper: frontBumperPivot,
    grille: grilleGroup,
    hood: hoodPivot,
    roofLights: roofMesh,
    roofCrateL,
    jerryCanR,
    rearBumper: rearBumperGroup,
    spareWheel: spareGroup,
    antenna: antennaPivot,
    cabin: cabinGlass,
    hoodPanel: hoodMesh,
    frontBumperMesh,
  };

  return {
    root,
    body,
    bodyRestY,
    hoodPivot,
    frontBumperPivot,
    frontBumperRestPos: { x: 0, y: 0.66, z: -1.78 },
    cargoGroup,
    spareGroup,
    wheels,
    wheelMounts,
    axles,
    parts,
    glassMat,
    brakeLightMat,
    reverseLightMat,
    headlightMat,
    headlightLMat,
    headlightRMat,
    antennaPivot,
    setCrackStage,
    paintMat,
    baseColorHex: bodyColor,
    setDamageTint(sc = 1) {
      const f = Math.max(0.4, Math.min(1, sc));
      paintMat.color.setHex(this.baseColorHex).multiplyScalar(f);
    },
    setPaintColor(hex) {
      this.baseColorHex = hex;
      paintMat.color.setHex(hex);
    },
    setEnvironmentState() {
      // Keep simple flat shading crisp regardless of wetness/mud
    },
    resetDamage() {
      for (const pk in parts) {
        if (parts[pk]) parts[pk].visible = true;
      }
      hoodPivot.rotation.set(0, 0, 0);
      hoodPivot.position.set(0, 1.32, -0.54);
      frontBumperPivot.position.set(0, 0.66, -1.78);
      frontBumperPivot.rotation.set(0, 0, 0);
      cargoGroup.position.set(0, 0, 0);
      cargoGroup.rotation.set(0, 0, 0);
      spareGroup.position.set(0.08, 1.34, 1.78);
      spareGroup.rotation.set(0, 0, 0);
      headlightLMat.emissiveIntensity = 1.45;
      headlightRMat.emissiveIntensity = 1.45;
      headlightMat.emissiveIntensity = 1.45;
      paintMat.color.setHex(this.baseColorHex);
      body.scale.set(1, 1, 1);
      setCrackStage(0);
    },
  };
}
