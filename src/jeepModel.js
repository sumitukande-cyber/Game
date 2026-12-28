/**
 * High-detail composite off-road rally 4x4 SUV builder (Kashmir Pahadi Rally Edition).
 * Preserves the iconic crimson red '12' livery, roof cargo load, and 'HORN OK PLEASE' plate.
 * Exposes articulated wheel mounts (FL, FR, RL, RR), dynamic brake/reverse lamps, and whip antenna.
 */
import * as THREE from 'three';

function makeSign(text, bg, fg, w, h, border = null) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = Math.round((512 * h) / w);
  const g = c.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, 512, c.height);
  if (border) {
    g.strokeStyle = border;
    g.lineWidth = Math.max(8, c.height * 0.08);
    g.strokeRect(4, 4, 504, c.height - 8);
  }
  g.fillStyle = fg;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `900 ${Math.min(c.height * 0.62, (860 / text.length) * 1.05)}px system-ui`;
  g.fillText(text, 256, c.height / 2);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45, metalness: 0.1 })
  );
}

function makePart(parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, ensureUV2) {
  if (ensureUV2) ensureUV2(geo);
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

export function createRealisticJeep(scene, bodyColor, numStr, { metalTex, tireTex, ensureUV2 }) {
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';

  // Sprung chassis group pivots independently from articulated wheel mounts (lifted for 4x4 tire clearance!)
  const bodyRestY = 0.15;
  const body = new THREE.Group();
  body.position.y = bodyRestY;
  root.add(body);

  // Calibrated clearcoat PBR materials gleaming under 5:30 PM golden-hour rays
  const paintMat = new THREE.MeshStandardMaterial({
    color: bodyColor,
    normalMap: metalTex.normalMap,
    normalScale: new THREE.Vector2(0.11, 0.11),
    roughnessMap: metalTex.roughnessMap,
    aoMap: metalTex.aoMap,
    aoMapIntensity: 0.45,
    roughness: 0.34,
    metalness: 0.64,
    envMapIntensity: 2.15,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0xf1e8d6,
    normalMap: metalTex.normalMap,
    normalScale: new THREE.Vector2(0.18, 0.18),
    roughnessMap: metalTex.roughnessMap,
    aoMap: metalTex.aoMap,
    aoMapIntensity: 0.5,
    roughness: 0.68,
    metalness: 0.14,
    envMapIntensity: 1.15,
  });
  const matteBlackMat = new THREE.MeshStandardMaterial({
    color: 0x1d1f23,
    normalMap: metalTex.normalMap,
    normalScale: new THREE.Vector2(0.25, 0.25),
    roughnessMap: metalTex.roughnessMap,
    roughness: 0.86,
    metalness: 0.22,
    envMapIntensity: 0.65,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe4e8ed,
    roughness: 0.08,
    metalness: 0.98,
    envMapIntensity: 2.2,
  });
  const gunmetalMat = new THREE.MeshStandardMaterial({
    color: 0x5c636e,
    roughness: 0.20,
    metalness: 0.92,
    envMapIntensity: 1.85,
  });
  const brakeDiscMat = new THREE.MeshStandardMaterial({
    color: 0x8b8e93,
    roughness: 0.32,
    metalness: 0.85,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x16242f,
    roughness: 0.03,
    metalness: 0.96,
    transparent: true,
    opacity: 0.74,
    envMapIntensity: 2.3,
    side: THREE.DoubleSide,
  });
  const interiorMat = new THREE.MeshStandardMaterial({
    color: 0x262120,
    roughness: 0.9,
    metalness: 0.05,
  });
  const seatMat = new THREE.MeshStandardMaterial({
    color: 0x4b362d,
    roughness: 0.82,
    metalness: 0.04,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x181a1c,
    normalMap: tireTex.normalMap,
    normalScale: new THREE.Vector2(1.4, 1.4),
    roughnessMap: tireTex.roughnessMap,
    aoMap: tireTex.aoMap,
    aoMapIntensity: 0.95,
    roughness: 1.0,
    metalness: 0.0,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfff8df,
    emissive: 0xffd27a,
    emissiveIntensity: 1.65,
    roughness: 0.1,
    metalness: 0.35,
  });
  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0x991812,
    emissive: 0xff1e10,
    emissiveIntensity: 0.45,
    roughness: 0.18,
    metalness: 0.15,
  });
  const reverseLightMat = new THREE.MeshStandardMaterial({
    color: 0xd8dce0,
    emissive: 0xffffff,
    emissiveIntensity: 0.0,
    roughness: 0.2,
    metalness: 0.2,
  });
  const cargoMat = new THREE.MeshStandardMaterial({
    color: 0x9c3224,
    roughness: 0.78,
    metalness: 0.04,
  });
  const jerryMat = new THREE.MeshStandardMaterial({
    color: 0x3b4d2f,
    roughness: 0.62,
    metalness: 0.28,
  });

  // --- UNDERBODY LADDER FRAME & SKID PLATES ---
  makePart(body, new THREE.BoxGeometry(1.42, 0.2, 3.1), matteBlackMat, 0, 0.56, 0.02, 0, 0, 0, ensureUV2);
  // Front sloped skid plate
  makePart(body, new THREE.BoxGeometry(1.16, 0.07, 0.62), gunmetalMat, 0, 0.56, -1.62, 0.42, 0, 0, ensureUV2);
  // Exhaust tailpipe (rear right)
  makePart(body, new THREE.CylinderGeometry(0.055, 0.06, 0.65, 10), chromeMat, 0.62, 0.56, 1.56, Math.PI / 2, 0, 0);

  // --- LOWER TUB & SCULPTED HOOD ---
  makePart(body, new THREE.BoxGeometry(1.88, 0.68, 3.22), paintMat, 0, 0.98, 0.02, 0, 0, 0, ensureUV2);
  // Tapered front hood / engine bay
  makePart(body, new THREE.BoxGeometry(1.66, 0.52, 1.18), paintMat, 0, 1.06, -1.12, 0, 0, 0, ensureUV2);
  // Raised hood power dome bulge
  makePart(body, new THREE.BoxGeometry(0.96, 0.08, 0.92), paintMat, 0, 1.35, -1.12, 0.04, 0, 0, ensureUV2);
  // Hood air louver vents
  for (const s of [-0.34, 0.34]) {
    makePart(body, new THREE.BoxGeometry(0.24, 0.03, 0.26), matteBlackMat, s, 1.38, -1.04);
  }
  // Hood rubber tie-down latches
  for (const s of [-0.74, 0.74]) {
    makePart(body, new THREE.BoxGeometry(0.06, 0.14, 0.08), matteBlackMat, s, 1.14, -1.52);
  }
  // Rear rally racing stripe accent along sides
  for (const s of [-0.945, 0.945]) {
    makePart(body, new THREE.BoxGeometry(0.02, 0.14, 2.95), roofMat, s, 0.92, 0.08);
    // Chrome door handle & hinges
    makePart(body, new THREE.BoxGeometry(0.05, 0.045, 0.2), chromeMat, s * 1.015, 1.16, 0.15);
    makePart(body, new THREE.BoxGeometry(0.04, 0.06, 0.12), matteBlackMat, s * 1.01, 1.12, -0.45);
    makePart(body, new THREE.BoxGeometry(0.04, 0.06, 0.12), matteBlackMat, s * 1.01, 0.84, -0.45);
  }

  // --- WIDENED FLARED WHEEL ARCHES / FENDERS & SIDE STEPS ---
  for (const sx of [-1, 1]) {
    // Side running board / rock slider
    makePart(body, new THREE.BoxGeometry(0.22, 0.08, 1.48), matteBlackMat, sx * 1.02, 0.56, 0.0, 0, 0, 0, ensureUV2);
    for (const sz of [-1.18, 1.16]) {
      // Top flared fender lip
      makePart(body, new THREE.BoxGeometry(0.32, 0.1, 1.12), matteBlackMat, sx * 1.02, 1.06, sz, 0, 0, 0, ensureUV2);
      // Angled front & rear fender skirts
      makePart(body, new THREE.BoxGeometry(0.3, 0.34, 0.1), matteBlackMat, sx * 1.02, 0.88, sz - 0.52, -0.32, 0, 0);
      makePart(body, new THREE.BoxGeometry(0.3, 0.34, 0.1), matteBlackMat, sx * 1.02, 0.88, sz + 0.52, 0.32, 0, 0);
    }
    // Rear mud flaps
    makePart(body, new THREE.BoxGeometry(0.42, 0.36, 0.04), matteBlackMat, sx * 0.98, 0.42, 1.62, 0.08, 0, 0);
    // Wing mirrors on stalks
    makePart(body, new THREE.BoxGeometry(0.18, 0.045, 0.045), matteBlackMat, sx * 1.04, 1.56, -0.46);
    makePart(body, new THREE.BoxGeometry(0.12, 0.2, 0.14), matteBlackMat, sx * 1.16, 1.6, -0.44);
    makePart(body, new THREE.PlaneGeometry(0.14, 0.16), chromeMat, sx * 1.16, 1.6, -0.365);
  }

  // --- RAISED AIR INTAKE SNORKEL (Right A-pillar) ---
  makePart(body, new THREE.CylinderGeometry(0.055, 0.055, 0.92, 10), matteBlackMat, 0.98, 1.72, -0.5, 0.18, 0, 0);
  makePart(body, new THREE.BoxGeometry(0.14, 0.14, 0.18), matteBlackMat, 0.98, 2.18, -0.42);

  // --- FRONT GRILLE, HEADLIGHTS & STEEL BULL-BAR BUMPER ---
  makePart(body, new THREE.BoxGeometry(1.56, 0.44, 0.08), chromeMat, 0, 1.08, -1.72);
  makePart(body, new THREE.BoxGeometry(1.48, 0.38, 0.08), paintMat, 0, 1.08, -1.74);
  // Iconic 7-slot grille
  for (let i = -3; i <= 3; i++) {
    makePart(body, new THREE.BoxGeometry(0.085, 0.28, 0.06), matteBlackMat, i * 0.135, 1.08, -1.78);
  }
  // Round projector headlights with chrome bezels
  for (const sx of [-0.59, 0.59]) {
    const bezel = makePart(body, new THREE.CylinderGeometry(0.145, 0.145, 0.06, 18), chromeMat, sx, 1.12, -1.76, Math.PI / 2, 0, 0);
    bezel.castShadow = false;
    makePart(body, new THREE.CylinderGeometry(0.115, 0.115, 0.05, 16), headlightMat, sx, 1.12, -1.78, Math.PI / 2, 0, 0);
    // Amber corner indicator
    makePart(body, new THREE.BoxGeometry(0.16, 0.06, 0.04), new THREE.MeshStandardMaterial({ color: 0xe6841c, emissive: 0xd96b10, emissiveIntensity: 0.4 }), sx * 1.18, 0.95, -1.76);
  }
  // Front heavy-duty steel bumper + bull bar loop + tow shackles
  makePart(body, new THREE.BoxGeometry(2.14, 0.22, 0.28), matteBlackMat, 0, 0.66, -1.78, 0, 0, 0, ensureUV2);
  makePart(body, new THREE.CylinderGeometry(0.04, 0.04, 0.88, 10), matteBlackMat, 0, 1.12, -1.88, 0, 0, Math.PI / 2);
  for (const sx of [-0.44, 0.44]) {
    makePart(body, new THREE.CylinderGeometry(0.04, 0.04, 0.48, 10), matteBlackMat, sx, 0.9, -1.88);
    // Red recovery tow shackle
    makePart(body, new THREE.BoxGeometry(0.08, 0.12, 0.12), paintMat, sx * 1.25, 0.62, -1.94);
    // Fog lamp inside front bumper
    makePart(body, new THREE.CylinderGeometry(0.075, 0.075, 0.06, 12), headlightMat, sx * 1.75, 0.66, -1.92, Math.PI / 2, 0, 0);
  }

  // --- REAR BUMPER, TAILGATE, BRAKE LIGHTS & ICONIC SIGNS ---
  makePart(body, new THREE.BoxGeometry(2.16, 0.24, 0.26), matteBlackMat, 0, 0.66, 1.66, 0, 0, 0, ensureUV2);
  for (const sx of [-0.82, 0.82]) {
    // Dynamic brake light clusters (brighten on braking!)
    makePart(body, new THREE.BoxGeometry(0.24, 0.28, 0.06), matteBlackMat, sx, 1.1, 1.64);
    makePart(body, new THREE.BoxGeometry(0.18, 0.16, 0.05), brakeLightMat, sx, 1.15, 1.67);
    // Dynamic reverse light lenses (illuminate when reversing!)
    makePart(body, new THREE.BoxGeometry(0.16, 0.08, 0.05), reverseLightMat, sx, 1.02, 1.67);
  }
  // Rear tailgate hinges
  for (const hy of [0.92, 1.22]) {
    makePart(body, new THREE.BoxGeometry(0.16, 0.06, 0.05), matteBlackMat, -0.78, hy, 1.64);
  }
  // High-mount center LED brake light bar (CHMSL) above rear glass
  makePart(body, new THREE.BoxGeometry(0.76, 0.085, 0.07), matteBlackMat, 0, 2.22, 1.62);
  makePart(body, new THREE.BoxGeometry(0.68, 0.05, 0.05), brakeLightMat, 0, 2.22, 1.655);
  // Rear corner safety reflectors & center trailer tow hitch receiver
  for (const sx of [-0.9, 0.9]) {
    makePart(body, new THREE.BoxGeometry(0.24, 0.07, 0.04), brakeLightMat, sx, 0.66, 1.795);
  }
  makePart(body, new THREE.BoxGeometry(0.18, 0.12, 0.22), gunmetalMat, 0, 0.46, 1.72);
  makePart(body, new THREE.CylinderGeometry(0.035, 0.035, 0.22, 8), chromeMat, 0, 0.46, 1.84, 0, 0, Math.PI / 2);
  // Rear bumper yellow rally sign ("HORN OK PLEASE")
  const hornSign = makeSign('HORN OK PLEASE', '#f2b92e', '#222', 1.38, 0.21, '#222');
  hornSign.position.set(0, 0.66, 1.805);
  body.add(hornSign);

  // Rear mounted spare tire (with alloy rim face & '12' rally number plate)
  const spareGroup = new THREE.Group();
  spareGroup.position.set(0, 1.34, 1.78);
  const spareTire = makePart(spareGroup, new THREE.CylinderGeometry(0.51, 0.51, 0.34, 22), tireMat, 0, 0, 0, Math.PI / 2, 0, 0, ensureUV2);
  spareTire.castShadow = true;
  makePart(spareGroup, new THREE.CylinderGeometry(0.29, 0.29, 0.36, 16), gunmetalMat, 0, 0, 0.02, Math.PI / 2, 0, 0);
  const numSign = makeSign(numStr, '#111', '#fff', 0.52, 0.52, '#f2b92e');
  numSign.position.set(0, 0, 0.205);
  spareGroup.add(numSign);
  body.add(spareGroup);

  // --- CABIN HARDTOP, REFLECTIVE WINDOWS & INTERIOR ---
  // Interior floor, dashboard, steering wheel & twin seats (visible through glass)
  makePart(body, new THREE.BoxGeometry(1.66, 0.26, 1.88), interiorMat, 0, 1.34, 0.56);
  makePart(body, new THREE.BoxGeometry(1.56, 0.32, 0.36), interiorMat, 0, 1.48, -0.32);
  // Twin front seats + headrests
  for (const sx of [-0.4, 0.4]) {
    makePart(body, new THREE.BoxGeometry(0.46, 0.54, 0.14), seatMat, sx, 1.62, 0.24, -0.14, 0, 0);
    makePart(body, new THREE.BoxGeometry(0.26, 0.18, 0.12), seatMat, sx, 1.98, 0.28);
  }
  // Roof panel & structural pillars (A, B, C)
  makePart(body, new THREE.BoxGeometry(1.88, 0.12, 2.0), roofMat, 0, 2.26, 0.6, 0, 0, 0, ensureUV2);
  // Front A-pillars (sloped backward toward roof edge)
  for (const sx of [-0.88, 0.88]) {
    makePart(body, new THREE.BoxGeometry(0.11, 0.96, 0.12), paintMat, sx, 1.78, -0.45, 0.2, 0, 0);
    // B-pillars & rear C-pillars
    makePart(body, new THREE.BoxGeometry(0.11, 0.92, 0.14), roofMat, sx, 1.78, 0.46);
    makePart(body, new THREE.BoxGeometry(0.14, 0.94, 0.2), roofMat, sx, 1.78, 1.48);
    // Lower window belt trim
    makePart(body, new THREE.BoxGeometry(0.08, 0.08, 1.98), matteBlackMat, sx, 1.36, 0.56);
  }
  // Rear upper header & lower sill around reflective rear glass
  makePart(body, new THREE.BoxGeometry(1.86, 0.12, 0.16), roofMat, 0, 2.18, 1.54);
  makePart(body, new THREE.BoxGeometry(1.86, 0.12, 0.16), roofMat, 0, 1.38, 1.54);
  // Reflective tinted glass panels (windshield, side windows, rear window)
  const frontGlass = makePart(body, new THREE.PlaneGeometry(1.66, 0.84), glassMat, 0, 1.79, -0.46, 0.2, 0, 0);
  frontGlass.castShadow = false;
  const rearGlass = makePart(body, new THREE.PlaneGeometry(1.54, 0.72), glassMat, 0, 1.78, 1.615);
  rearGlass.castShadow = false;
  // Rear glass wiper arm resting horizontally
  makePart(body, new THREE.BoxGeometry(0.42, 0.025, 0.035), matteBlackMat, -0.18, 1.5, 1.64, 0, 0, 0.14);
  for (const sx of [-0.91, 0.91]) {
    const sg = makePart(body, new THREE.PlaneGeometry(1.82, 0.72), glassMat, sx, 1.78, 0.54, 0, sx > 0 ? Math.PI / 2 : -Math.PI / 2, 0);
    sg.castShadow = false;
  }
  // Windshield wipers
  for (const wx of [-0.36, 0.26]) {
    makePart(body, new THREE.BoxGeometry(0.46, 0.025, 0.03), matteBlackMat, wx, 1.44, -0.57, 0.2, 0, 0.16);
  }

  // --- TUBULAR ROOF RACK, RALLY LED LIGHT BAR & EXPEDITION GEAR ---
  makePart(body, new THREE.BoxGeometry(1.84, 0.055, 1.98), matteBlackMat, 0, 2.36, 0.56);
  for (const sx of [-0.88, 0.88]) {
    makePart(body, new THREE.CylinderGeometry(0.03, 0.03, 1.96, 8), matteBlackMat, sx, 2.48, 0.56, Math.PI / 2, 0, 0);
  }
  for (const sz of [-0.42, 1.54]) {
    makePart(body, new THREE.CylinderGeometry(0.03, 0.03, 1.78, 8), matteBlackMat, 0, 2.48, sz, 0, 0, Math.PI / 2);
  }
  // Front roof rally LED light bar (4 bright pods)
  for (let i = -1.5; i <= 1.5; i += 1) {
    makePart(body, new THREE.CylinderGeometry(0.085, 0.085, 0.1, 12), matteBlackMat, i * 0.28, 2.46, -0.44, Math.PI / 2, 0, 0);
    makePart(body, new THREE.CylinderGeometry(0.068, 0.068, 0.04, 12), headlightMat, i * 0.28, 2.46, -0.49, Math.PI / 2, 0, 0);
  }
  // Iconic red strapped cargo packs + olive jerrycan on roof rack
  for (let i = -2; i <= 2; i++) {
    makePart(body, new THREE.BoxGeometry(0.24, 0.24, 1.15), cargoMat, i * 0.28 - 0.12, 2.51, 0.56, 0, 0, 0, ensureUV2);
  }
  makePart(body, new THREE.BoxGeometry(0.28, 0.34, 0.42), jerryMat, 0.68, 2.55, 0.94, 0, 0, 0, ensureUV2);
  // Black tie-down straps across cargo
  for (const sz of [0.22, 0.92]) {
    makePart(body, new THREE.BoxGeometry(1.76, 0.04, 0.06), matteBlackMat, 0, 2.65, sz);
  }

  // --- FLEXIBLE REAR RALLY WHIP ANTENNA ---
  const antennaPivot = new THREE.Group();
  antennaPivot.position.set(0.84, 1.4, 1.6);
  makePart(antennaPivot, new THREE.CylinderGeometry(0.012, 0.022, 1.65, 6), matteBlackMat, 0, 0.82, 0);
  makePart(antennaPivot, new THREE.SphereGeometry(0.032, 8, 8), paintMat, 0, 1.66, 0);
  body.add(antennaPivot);

  // --- 4 ARTICULATED INDEPENDENT WHEEL ASSEMBLIES ---
  const wheelCoords = {
    FL: [-0.98, 0.52, -1.18],
    FR: [0.98, 0.52, -1.18],
    RL: [-0.98, 0.52, 1.16],
    RR: [0.98, 0.52, 1.16],
  };
  const wheels = {};
  for (const key of ['FL', 'FR', 'RL', 'RR']) {
    const [wx, wy, wz] = wheelCoords[key];
    const side = Math.sign(wx);
    // Mount attaches to root so wheel rides terrain height independently of chassis pitch/roll
    const mount = new THREE.Group();
    mount.position.set(wx, wy, wz);
    const steerPivot = new THREE.Group();
    mount.add(steerPivot);
    const spinGroup = new THREE.Group();
    steerPivot.add(spinGroup);

    // Wide knobby rubber tire
    const tireGeo = ensureUV2(new THREE.CylinderGeometry(0.52, 0.52, 0.44, 24));
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    tire.receiveShadow = true;
    spinGroup.add(tire);

    // Recessed brake rotor inside wheel
    const rotor = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.06, 16), brakeDiscMat);
    rotor.rotation.z = Math.PI / 2;
    rotor.position.x = -side * 0.06;
    spinGroup.add(rotor);

    // Gunmetal alloy outer rim lip + center dish
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.46, 18), gunmetalMat);
    rim.rotation.z = Math.PI / 2;
    spinGroup.add(rim);

    // 5 sculpted alloy spokes + center chrome hub cap
    for (let s = 0; s < 5; s++) {
      const ang = (s / 5) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.48, 0.085), chromeMat);
      spoke.position.x = side * 0.215;
      spoke.rotation.x = ang;
      spinGroup.add(spoke);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.08, 12), chromeMat);
    hub.rotation.z = Math.PI / 2;
    hub.position.x = side * 0.235;
    spinGroup.add(hub);

    // Visible coil-over suspension strut inside fender well (attached visually to mount)
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.6, 8), paintMat);
    strut.position.set(-side * 0.26, 0.32, 0);
    mount.add(strut);

    root.add(mount);
    wheels[key] = { mount, steerPivot, spinGroup, baseX: wx, baseY: wy, baseZ: wz };
  }

  // Solid front & rear live axle tubes with central differential pumpkins
  const axles = {};
  for (const [name, az] of [['front', -1.18], ['rear', 1.16]]) {
    const axle = new THREE.Group();
    axle.position.set(0, 0.52, az);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.94, 8), matteBlackMat);
    tube.rotation.z = Math.PI / 2;
    tube.castShadow = true;
    axle.add(tube);
    const diff = new THREE.Mesh(new THREE.SphereGeometry(0.145, 10, 8), gunmetalMat);
    diff.position.set(name === 'front' ? 0.18 : 0, 0, 0);
    diff.castShadow = true;
    axle.add(diff);
    root.add(axle);
    axles[name] = axle;
  }

  scene.add(root);
  return {
    root,
    body,
    bodyRestY,
    wheels,
    axles,
    brakeLightMat,
    reverseLightMat,
    headlightMat,
    antennaPivot,
  };
}
