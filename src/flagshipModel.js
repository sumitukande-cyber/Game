import * as THREE from 'three';

function makeDummyMat() {
  return { emissiveIntensity: 0, color: new THREE.Color(0xffffff) };
}

/**
 * Creates a smooth beveled rounded-corner 3D box geometry (no sharp edges)
 * so glossy clearcoat highlights wrap cleanly around every SUV panel.
 */
function makeBeveledBoxGeo(w, h, d, radius = 0.08, bevelSegs = 3) {
  const r = Math.min(radius, w * 0.42, h * 0.42, d * 0.42);
  const iw = Math.max(0.004, w - r * 2);
  const ih = Math.max(0.004, h - r * 2);
  const id = Math.max(0.004, d - r * 2);
  const hw = iw / 2;
  const hh = ih / 2;

  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hh);
  shape.lineTo(hw, -hh);
  shape.lineTo(hw, hh);
  shape.lineTo(-hw, hh);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: id,
    bevelEnabled: true,
    bevelThickness: r,
    bevelSize: r,
    bevelSegments: bevelSegs,
    curveSegments: bevelSegs,
  });
  geo.center();
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a flat rounded-rectangle pane (for flush rounded Defender side windows).
 */
function makeRoundedWindowGeo(w, h, d, radius = 0.08) {
  const r = Math.min(radius, w * 0.42, h * 0.42);
  const hw = w / 2;
  const hh = h / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: d,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 2,
    curveSegments: 6,
  });
  geo.center();
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a curved fender arch flare wrapping cleanly around a wheel well.
 */
function makeArchFlareGeo(innerR, outerR, width, startAng = 0.16, endAng = Math.PI - 0.16) {
  const shape = new THREE.Shape();
  const segs = 14;
  for (let i = 0; i <= segs; i++) {
    const a = startAng + (i / segs) * (endAng - startAng);
    const x = Math.cos(a) * outerR;
    const y = Math.sin(a) * outerR;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  for (let i = segs; i >= 0; i--) {
    const a = startAng + (i / segs) * (endAng - startAng);
    shape.lineTo(Math.cos(a) * innerR, Math.sin(a) * innerR);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.022,
    bevelSegments: 2,
  });
  geo.center();
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function makeHoneycombGrilleTex() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#0c0e13';
  g.fillRect(0, 0, 256, 128);
  g.strokeStyle = '#232833';
  g.lineWidth = 3;
  const stepX = 18;
  const stepY = 14;
  for (let row = 0; row < 12; row++) {
    for (let col = 0; col < 16; col++) {
      const cx = col * stepX + (row % 2 ? stepX * 0.5 : 0);
      const cy = row * stepY;
      g.beginPath();
      g.arc(cx, cy, 5.5, 0, Math.PI * 2);
      g.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.encoding = THREE.sRGBEncoding;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Rounded-corner gloss-black Flagship SUV modeled directly after suv-gloss-black.png.
 */
export function createProceduralFlagshipSuv(scene, spec, { isLowEnd = false, isMobile = false } = {}) {
  const modelScale = spec.scale || 1.20;
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';

  const bodyRestY = 0.14;
  const body = new THREE.Group();
  body.position.y = bodyRestY;
  root.add(body);

  const modelWrap = new THREE.Group();
  modelWrap.scale.setScalar(modelScale);
  body.add(modelWrap);

  const paintMat = new THREE.MeshPhysicalMaterial({
    name: 'paint',
    color: spec.defaultColor ?? 0x050608,
    metalness: 0.08,
    roughness: 0.09,
    clearcoat: 0.92,
    clearcoatRoughness: 0.06,
    reflectivity: 0.82,
    envMapIntensity: (isMobile || isLowEnd) ? 0.52 : 0.46,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    name: 'trim_black',
    color: 0x13161c,
    metalness: 0.16,
    roughness: 0.64,
    envMapIntensity: 0.28,
  });

  const grilleTex = makeHoneycombGrilleTex();
  const grilleMat = new THREE.MeshStandardMaterial({
    name: 'grille_mesh',
    color: 0x12151c,
    map: grilleTex,
    metalness: 0.3,
    roughness: 0.48,
    envMapIntensity: 0.32,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    name: 'glass',
    color: 0x7a92a8,
    metalness: 0.16,
    roughness: 0.04,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    clearcoat: 0.92,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.45,
  });

  const drlMat = new THREE.MeshStandardMaterial({
    name: 'headlight_drl',
    color: 0xf7fbff,
    emissive: 0xebf4ff,
    emissiveIntensity: 1.45,
    roughness: 0.12,
  });

  const roofLedMat = new THREE.MeshStandardMaterial({
    name: 'roof_led',
    color: 0xfafcff,
    emissive: 0xfff4d8,
    emissiveIntensity: 1.35,
    roughness: 0.14,
  });

  const brakeLightMat = new THREE.MeshStandardMaterial({
    name: 'taillight',
    color: 0x991212,
    emissive: 0xff1e18,
    emissiveIntensity: 0.45,
    roughness: 0.22,
  });

  const reverseLightMat = new THREE.MeshStandardMaterial({
    name: 'reverselight',
    color: 0xdce4ee,
    emissive: 0xffffff,
    emissiveIntensity: 0.0,
    roughness: 0.2,
  });

  const towHookMat = new THREE.MeshStandardMaterial({
    name: 'tow_hook_red',
    color: 0xe62b22,
    metalness: 0.24,
    roughness: 0.32,
    envMapIntensity: 0.45,
  });

  const chromeMarkerMat = new THREE.MeshStandardMaterial({
    name: 'white_marker',
    color: 0xe5ebf2,
    metalness: 0.25,
    roughness: 0.24,
    envMapIntensity: 0.5,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    name: 'tyre_rubber',
    color: 0x111317,
    metalness: 0.02,
    roughness: 0.90,
    envMapIntensity: 0.18,
  });

  const lugMat = new THREE.MeshStandardMaterial({
    name: 'tyre_lug',
    color: 0x171a20,
    metalness: 0.04,
    roughness: 0.88,
    envMapIntensity: 0.16,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    name: 'alloy_rim',
    color: 0x20252f,
    metalness: 0.68,
    roughness: 0.30,
    envMapIntensity: 0.72,
  });
  rimMat.userData.__isWheelRim = true;

  const rimDishMat = new THREE.MeshStandardMaterial({
    name: 'rim_dish',
    color: 0x0c0e12,
    metalness: 0.35,
    roughness: 0.55,
    envMapIntensity: 0.22,
  });

  const caliperMat = new THREE.MeshStandardMaterial({
    name: 'caliper_red',
    color: 0xd0221a,
    metalness: 0.35,
    roughness: 0.35,
  });

  const brakeDiscMat = new THREE.MeshStandardMaterial({
    name: 'brake_disc',
    color: 0x5c636e,
    metalness: 0.78,
    roughness: 0.34,
  });

  const addMesh = (parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  const addCyl = (parent, rt, rb, len, mat, x, y, z, rx = 0, ry = 0, rz = 0, seg = 14) =>
    addMesh(parent, new THREE.CylinderGeometry(rt, rb, len, seg), mat, x, y, z, rx, ry, rz);

  // Lower chassis tray + sleek beveled gloss-black lower body
  addMesh(modelWrap, makeBeveledBoxGeo(1.70, 0.22, 3.60, 0.05, 2), trimMat, 0, 0.44, -0.02);
  addMesh(modelWrap, makeBeveledBoxGeo(1.86, 0.66, 3.78, 0.11, 3), paintMat, 0, 0.85, 0.02);
  // Beltline body shoulder with smooth wrap-around bevel
  addMesh(modelWrap, makeBeveledBoxGeo(1.88, 0.18, 3.72, 0.06, 3), paintMat, 0, 1.16, 0.04);

  // Rounded-corner upper cabin & curved-edge roof crown
  addMesh(modelWrap, makeBeveledBoxGeo(1.72, 0.64, 2.38, 0.11, 3), paintMat, 0, 1.54, 0.65);
  // Swept rounded A-pillar windshield frame
  addMesh(modelWrap, makeBeveledBoxGeo(1.68, 0.64, 0.16, 0.06, 2), paintMat, 0, 1.52, -0.56, 0.26, 0, 0);
  // Smooth rounded roof cap
  addMesh(modelWrap, makeBeveledBoxGeo(1.68, 0.10, 2.32, 0.05, 3), paintMat, 0, 1.85, 0.65);

  // Rounded-corner tinted windshield, rear glass, and 3 flush rounded Defender side windows
  addMesh(modelWrap, makeRoundedWindowGeo(1.52, 0.50, 0.04, 0.07), glassMat, 0, 1.52, -0.60, 0.26, 0, 0);
  addMesh(modelWrap, makeRoundedWindowGeo(1.36, 0.42, 0.04, 0.07), glassMat, 0, 1.54, 1.84);

  const sideWinGeo = makeRoundedWindowGeo(0.60, 0.42, 0.04, 0.10);
  const archFlareGeo = makeArchFlareGeo(0.55, 0.72, 0.20);
  const stepGeo = makeBeveledBoxGeo(0.18, 0.08, 1.56, 0.035, 2);

  for (const sx of [-1, 1]) {
    const winRotY = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
    addMesh(modelWrap, sideWinGeo, glassMat, sx * 0.865, 1.54, -0.09, 0, winRotY, 0);
    addMesh(modelWrap, sideWinGeo, glassMat, sx * 0.865, 1.54, 0.63, 0, winRotY, 0);
    addMesh(modelWrap, sideWinGeo, glassMat, sx * 0.865, 1.54, 1.35, 0, winRotY, 0);

    // Flush rounded door handles & front fender vent garnish
    addMesh(modelWrap, makeBeveledBoxGeo(0.04, 0.045, 0.18, 0.015, 2), trimMat, sx * 0.945, 1.12, -0.18);
    addMesh(modelWrap, makeBeveledBoxGeo(0.04, 0.045, 0.18, 0.015, 2), trimMat, sx * 0.945, 1.12, 0.66);
    addMesh(modelWrap, makeBeveledBoxGeo(0.035, 0.10, 0.14, 0.015, 2), grilleMat, sx * 0.945, 1.06, -0.94);

    // Smooth curved wheel arch flares
    for (const wz of [-1.24, 1.24]) {
      addMesh(modelWrap, archFlareGeo, paintMat, sx * 0.96, 0.56, wz);
    }

    // Rounded side running boards with crisp white marker strips
    addMesh(modelWrap, stepGeo, trimMat, sx * 0.97, 0.48, 0.0);
    addMesh(modelWrap, makeBeveledBoxGeo(0.035, 0.038, 0.18, 0.01, 2), chromeMarkerMat, sx * 1.055, 0.48, -0.52);
    addMesh(modelWrap, makeBeveledBoxGeo(0.035, 0.038, 0.18, 0.01, 2), chromeMarkerMat, sx * 1.055, 0.48, 0.52);
  }

  // Sculpted beveled hood + raised central power dome
  const baseHoodPos = new THREE.Vector3(0, 1.18 * modelScale, -0.78 * modelScale);
  const hoodPivot = new THREE.Group();
  hoodPivot.position.copy(baseHoodPos);
  const hoodInner = new THREE.Group();
  hoodInner.scale.setScalar(modelScale);
  addMesh(hoodInner, makeBeveledBoxGeo(1.64, 0.10, 1.10, 0.045, 3), paintMat, 0, 0.02, -0.53);
  addMesh(hoodInner, makeBeveledBoxGeo(0.76, 0.08, 0.68, 0.035, 3), paintMat, 0, 0.075, -0.49);
  addMesh(hoodInner, makeBeveledBoxGeo(0.48, 0.045, 0.24, 0.015, 2), trimMat, 0, 0.095, -0.36);
  hoodPivot.add(hoodInner);
  body.add(hoodPivot);

  // Rounded-corner Defender front grille fascia + C-bracket DRLs + beveled bumper + red tow shackles
  const baseFrontBumperPos = new THREE.Vector3(0, 0.62 * modelScale, -1.90 * modelScale);
  const frontBumperPivot = new THREE.Group();
  frontBumperPivot.position.copy(baseFrontBumperPos);
  const fbInner = new THREE.Group();
  fbInner.scale.setScalar(modelScale);

  // Beveled upper grille surround + textured honeycomb center
  addMesh(fbInner, makeBeveledBoxGeo(1.86, 0.42, 0.16, 0.06, 3), paintMat, 0, 0.34, 0.03);
  addMesh(fbInner, makeBeveledBoxGeo(0.96, 0.32, 0.07, 0.03, 2), grilleMat, 0, 0.34, -0.03);

  // Square C-bracket DRL headlights on left & right
  for (const sx of [-0.66, 0.66]) {
    const sign = Math.sign(sx);
    addMesh(fbInner, makeBeveledBoxGeo(0.36, 0.31, 0.09, 0.04, 2), grilleMat, sx, 0.34, -0.015);
    addMesh(fbInner, makeBeveledBoxGeo(0.28, 0.036, 0.03, 0.01, 2), drlMat, sx, 0.455, -0.055);
    addMesh(fbInner, makeBeveledBoxGeo(0.28, 0.036, 0.03, 0.01, 2), drlMat, sx, 0.225, -0.055);
    addMesh(fbInner, makeBeveledBoxGeo(0.036, 0.26, 0.03, 0.01, 2), drlMat, sx + sign * 0.125, 0.34, -0.055);
    addCyl(fbInner, 0.062, 0.062, 0.04, drlMat, sx, 0.34, -0.05, Math.PI / 2, 0, 0, 14);
  }

  // Wrap-around beveled front bumper + fog pods + bright red front tow shackles
  addMesh(fbInner, makeBeveledBoxGeo(1.96, 0.22, 0.26, 0.07, 3), paintMat, 0, 0.0, -0.04);
  addMesh(fbInner, makeBeveledBoxGeo(1.48, 0.14, 0.18, 0.04, 2), trimMat, 0, -0.14, -0.02);
  for (const sx of [-0.68, 0.68]) {
    for (let px = -0.08; px <= 0.09; px += 0.08) {
      addMesh(fbInner, makeBeveledBoxGeo(0.052, 0.042, 0.03, 0.01, 1), drlMat, sx + px, 0.02, -0.17);
      addMesh(fbInner, makeBeveledBoxGeo(0.052, 0.042, 0.03, 0.01, 1), drlMat, sx + px, -0.04, -0.17);
    }
  }
  for (const sx of [-0.46, 0.46]) {
    addMesh(fbInner, makeBeveledBoxGeo(0.075, 0.11, 0.09, 0.02, 2), towHookMat, sx, -0.15, -0.13);
  }
  frontBumperPivot.add(fbInner);
  body.add(frontBumperPivot);

  // Full-length tubular roof rack + white side markers + front slim LED lightbar
  const roofRackGroup = new THREE.Group();
  roofRackGroup.scale.setScalar(modelScale);
  for (const sx of [-0.76, 0.76]) {
    addMesh(roofRackGroup, makeBeveledBoxGeo(0.055, 0.08, 2.26, 0.02, 2), trimMat, sx, 1.94, 0.65);
    addMesh(roofRackGroup, makeBeveledBoxGeo(0.064, 0.035, 0.28, 0.01, 1), chromeMarkerMat, sx, 1.94, 0.10);
    addMesh(roofRackGroup, makeBeveledBoxGeo(0.064, 0.035, 0.28, 0.01, 1), chromeMarkerMat, sx, 1.94, 1.22);
  }
  for (let rz = -0.42; rz <= 1.78; rz += 0.36) {
    addMesh(roofRackGroup, makeBeveledBoxGeo(1.52, 0.04, 0.05, 0.015, 1), trimMat, 0, 1.92, rz);
  }
  addMesh(roofRackGroup, makeBeveledBoxGeo(1.44, 0.08, 0.11, 0.025, 2), trimMat, 0, 1.95, -0.49);
  for (let lx = -0.60; lx <= 0.61; lx += 0.12) {
    addMesh(roofRackGroup, makeBeveledBoxGeo(0.084, 0.048, 0.03, 0.01, 1), roofLedMat, lx, 1.95, -0.545);
  }
  body.add(roofRackGroup);

  // Smooth rounded wing mirrors
  const mirrorHousingGeo = makeBeveledBoxGeo(0.15, 0.16, 0.13, 0.04, 2);
  const mirrorLGroup = new THREE.Group();
  mirrorLGroup.position.set(-1.02 * modelScale, 1.32 * modelScale, -0.48 * modelScale);
  const mlInner = new THREE.Group();
  mlInner.scale.setScalar(modelScale);
  addMesh(mlInner, makeBeveledBoxGeo(0.12, 0.04, 0.05, 0.015, 1), trimMat, 0.06, -0.02, 0);
  addMesh(mlInner, mirrorHousingGeo, paintMat, -0.04, 0.02, 0);
  mirrorLGroup.add(mlInner);
  body.add(mirrorLGroup);

  const mirrorRGroup = new THREE.Group();
  mirrorRGroup.position.set(1.02 * modelScale, 1.32 * modelScale, -0.48 * modelScale);
  const mrInner = new THREE.Group();
  mrInner.scale.setScalar(modelScale);
  addMesh(mrInner, makeBeveledBoxGeo(0.12, 0.04, 0.05, 0.015, 1), trimMat, -0.06, -0.02, 0);
  addMesh(mrInner, mirrorHousingGeo, paintMat, 0.04, 0.02, 0);
  mirrorRGroup.add(mrInner);
  body.add(mirrorRGroup);

  // Beveled rear bumper & LED tail lamps
  const rearBumperGroup = new THREE.Group();
  rearBumperGroup.position.set(0, 0.56 * modelScale, 1.92 * modelScale);
  const rbInner = new THREE.Group();
  rbInner.scale.setScalar(modelScale);
  addMesh(rbInner, makeBeveledBoxGeo(1.90, 0.22, 0.22, 0.06, 3), paintMat, 0, 0, 0);
  for (const sx of [-0.74, 0.74]) {
    addMesh(rbInner, makeBeveledBoxGeo(0.18, 0.26, 0.06, 0.02, 2), brakeLightMat, sx, 0.34, -0.02);
    addMesh(rbInner, makeBeveledBoxGeo(0.12, 0.06, 0.04, 0.01, 1), reverseLightMat, sx * 0.78, 0.02, 0.11);
  }
  rearBumperGroup.add(rbInner);
  body.add(rearBumperGroup);

  // Tailgate spare wheel
  const baseSparePos = new THREE.Vector3(0, 1.06 * modelScale, 1.94 * modelScale);
  const spareGroup = new THREE.Group();
  spareGroup.position.copy(baseSparePos);
  const spInner = new THREE.Group();
  spInner.scale.setScalar(modelScale);
  addCyl(spInner, 0.43, 0.43, 0.26, tireMat, 0, 0, 0, Math.PI / 2, 0, 0, 20);
  addCyl(spInner, 0.26, 0.26, 0.28, rimDishMat, 0, 0, 0, Math.PI / 2, 0, 0, 16);
  addCyl(spInner, 0.08, 0.08, 0.30, towHookMat, 0, 0, 0, Math.PI / 2, 0, 0, 10);
  spareGroup.add(spInner);
  body.add(spareGroup);

  const cargoGroup = new THREE.Group();
  const antennaPivot = new THREE.Group();
  body.add(cargoGroup);
  body.add(antennaPivot);

  // Articulated 4x4 wheels matching suv-gloss-black.png (chunky dark tires + tread lugs + 10-spoke alloys + red hub)
  const wheelSpec = {
    FL: [-0.94 * modelScale, 0.50 * modelScale, -1.24 * modelScale, true],
    FR: [0.94 * modelScale, 0.50 * modelScale, -1.24 * modelScale, true],
    RL: [-0.94 * modelScale, 0.50 * modelScale, 1.24 * modelScale, false],
    RR: [0.94 * modelScale, 0.50 * modelScale, 1.24 * modelScale, false],
  };
  const wheels = {};
  const wheelMounts = {};
  const wheelRadius = 0.50 * modelScale;
  const wheelWidth = 0.38 * modelScale;
  const lugGeo = new THREE.BoxGeometry(wheelWidth * 0.88, 0.036 * modelScale, 0.085 * modelScale);

  for (const [k, [wx, wy, wz, isFront]] of Object.entries(wheelSpec)) {
    const side = Math.sign(wx);
    const mount = new THREE.Group();
    mount.position.set(wx, wy, wz);
    const steerGroup = new THREE.Group();
    const spinGroup = new THREE.Group();
    spinGroup.name = `wheel_${k}`;
    mount.add(steerGroup);
    steerGroup.add(spinGroup);

    // Rounded-shoulder dark rubber tire
    const tire = new THREE.Mesh(
      new THREE.CylinderGeometry(wheelRadius * 0.985, wheelRadius * 0.985, wheelWidth, 24),
      tireMat
    );
    tire.rotation.z = Math.PI / 2;
    spinGroup.add(tire);

    const shoulder = new THREE.Mesh(
      new THREE.TorusGeometry(wheelRadius * 0.84, wheelWidth * 0.22, 8, 24),
      tireMat
    );
    shoulder.rotation.y = Math.PI / 2;
    shoulder.position.x = side * (wheelWidth * 0.28);
    spinGroup.add(shoulder);

    // Perimeter off-road tread blocks
    for (let l = 0; l < 14; l++) {
      const a = (l / 14) * Math.PI * 2;
      const lug = new THREE.Mesh(lugGeo, lugMat);
      lug.position.set(0, Math.cos(a) * wheelRadius * 0.985, Math.sin(a) * wheelRadius * 0.985);
      lug.rotation.x = a;
      spinGroup.add(lug);
    }

    // Recessed dish + outer rim ring + 10 spokes + red center hub
    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(wheelRadius * 0.62, wheelRadius * 0.62, wheelWidth + 0.012, 20),
      rimDishMat
    );
    rim.rotation.z = Math.PI / 2;
    spinGroup.add(rim);

    const rimLip = new THREE.Mesh(
      new THREE.TorusGeometry(wheelRadius * 0.60, 0.028 * modelScale, 8, 22),
      rimMat
    );
    rimLip.rotation.y = Math.PI / 2;
    rimLip.position.x = side * (wheelWidth * 0.51);
    spinGroup.add(rimLip);

    for (let s = 0; s < 5; s++) {
      const ang = (s / 5) * Math.PI;
      const spoke = new THREE.Mesh(
        new THREE.BoxGeometry(0.032, wheelRadius * 1.16, 0.052 * modelScale),
        rimMat
      );
      spoke.position.x = side * (wheelWidth * 0.515);
      spoke.rotation.x = ang;
      spinGroup.add(spoke);
    }

    const rotor = new THREE.Mesh(
      new THREE.CylinderGeometry(wheelRadius * 0.44, wheelRadius * 0.44, 0.06, 14),
      brakeDiscMat
    );
    rotor.rotation.z = Math.PI / 2;
    rotor.position.x = -side * 0.05;
    spinGroup.add(rotor);

    const caliper = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.14 * modelScale, 0.11 * modelScale),
      caliperMat
    );
    caliper.position.set(-side * 0.04, 0.16 * modelScale, isFront ? 0.13 * modelScale : -0.13 * modelScale);
    steerGroup.add(caliper);

    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(wheelRadius * 0.16, wheelRadius * 0.16, 0.075, 12),
      towHookMat
    );
    hub.rotation.z = Math.PI / 2;
    hub.position.x = side * (wheelWidth * 0.51);
    spinGroup.add(hub);

    root.add(mount);
    wheels[k] = {
      mount,
      steerGroup,
      steerPivot: steerGroup,
      spinGroup,
      baseX: wx,
      baseY: wy,
      baseZ: wz,
    };
    wheelMounts[k] = { x: wx, y: wy, z: wz, front: isFront };
  }

  // Lightweight shadow hull proxy on body
  const shadowGeo = new THREE.BoxGeometry(1.92 * modelScale, 1.38 * modelScale, 3.85 * modelScale);
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
  shadowMat.colorWrite = false;
  shadowMat.depthWrite = false;
  const shadowProxy = new THREE.Mesh(shadowGeo, shadowMat);
  shadowProxy.name = 'shadowProxy';
  shadowProxy.position.set(0, 1.05 * modelScale, 0.05 * modelScale);
  shadowProxy.castShadow = true;
  shadowProxy.receiveShadow = false;
  body.add(shadowProxy);

  scene.add(root);

  const parts = {
    frontBumper: frontBumperPivot,
    hood: hoodPivot,
    roofLights: roofRackGroup,
    mirrorL: mirrorLGroup,
    mirrorR: mirrorRGroup,
    rearBumper: rearBumperGroup,
    spareWheel: spareGroup,
  };

  const _crackTint = new THREE.Color(0xcfd6de);
  const _glassBase = new THREE.Color(0x7a92a8);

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
    paintMat,
    glassMat,
    baseColorHex: spec.defaultColor ?? 0x020202,
    headlightLMat: drlMat,
    headlightRMat: drlMat,
    headlightMat: drlMat,
    brakeLightMat,
    reverseLightMat,
    setCrackStage(stage = 0) {
      const s = Math.max(0, Math.min(3, stage | 0));
      glassMat.opacity = Math.min(0.84, 0.24 + s * 0.14);
      glassMat.roughness = Math.min(0.68, 0.04 + s * 0.18);
      glassMat.color.copy(_glassBase).lerp(_crackTint, s * 0.22);
    },
    setDamageTint(sc = 1) {
      const f = Math.max(0.4, Math.min(1, sc));
      paintMat.color.setHex(api.baseColorHex).multiplyScalar(f);
    },
    setPaintColor(hex) {
      api.baseColorHex = hex;
      const r = ((hex >> 16) & 255) / 255;
      const g = ((hex >> 8) & 255) / 255;
      const b = (hex & 255) / 255;
      const isDarkBlack = (r * 0.299 + g * 0.587 + b * 0.114) < 0.08;
      paintMat.color.setHex(isDarkBlack ? 0x050608 : hex);
      paintMat.metalness = isDarkBlack ? 0.08 : 0.18;
      paintMat.clearcoat = isDarkBlack ? 0.92 : 0.88;
      paintMat.reflectivity = isDarkBlack ? 0.82 : 0.72;
      paintMat.envMapIntensity = isDarkBlack ? ((isMobile || isLowEnd) ? 0.52 : 0.46) : 0.75;
    },
    setEnvironmentState(wetness = 0, mud = 0) {
      const w = Math.max(0, Math.min(1, wetness));
      const md = Math.max(0, Math.min(1, mud));
      paintMat.roughness = Math.max(0.04, Math.min(0.92, 0.09 - w * 0.05 + md * 0.26));
      paintMat.clearcoatRoughness = Math.max(0.02, 0.06 - w * 0.04 + md * 0.20);
      trimMat.roughness = Math.max(0.24, Math.min(0.92, 0.64 - w * 0.34 + md * 0.16));
    },
    resetDamage() {
      for (const pk in parts) {
        if (parts[pk]) parts[pk].visible = true;
      }
      api.setPaintColor(api.baseColorHex);
      api.setCrackStage(0);
      drlMat.emissiveIntensity = 1.45;
      roofLedMat.emissiveIntensity = 1.35;
      brakeLightMat.emissiveIntensity = 0.45;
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

  api.setPaintColor(api.baseColorHex);
  return api;
}

export const _dummyFlagshipHelper = makeDummyMat;
