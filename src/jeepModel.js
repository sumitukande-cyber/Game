/**
 * High-detail composite off-road expedition 4x4 SUV builder (Kashmir Pahadi Rally Edition).
 * Preserves the boxy orange-white SUV identity, rally number '12', roof rack cargo load,
 * rear spare tire, rear expedition ladder, and 'HORN OK PLEASE' bumper plate.
 * Exposes articulated wheel mounts (FL, FR, RL, RR), dynamic brake/reverse lamps, whip antenna,
 * and live PBR mud-splatter / wetness / rear-glass wiper-mask weathering across every angle.
 */
import * as THREE from 'three';

function makeWoodCrateTex() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#9c8a6e';
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 6; i++) {
    g.fillStyle = i % 2 === 0 ? '#8d7a5e' : '#a89678';
    g.fillRect(0, i * 21, 128, 19);
    g.fillStyle = '#534535';
    g.fillRect(0, i * 21 + 19, 128, 2);
  }
  g.strokeStyle = '#6c5a43';
  g.lineWidth = 10;
  g.strokeRect(5, 5, 118, 118);
  const t = new THREE.CanvasTexture(c);
  t.encoding = THREE.sRGBEncoding;
  t.needsUpdate = true;
  return t;
}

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
  tex.encoding = THREE.sRGBEncoding;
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
  m.castShadow = !mat || !mat.transparent;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

export function createRealisticJeep(scene, bodyColor, numStr, { metalTex, tireTex, wearTex = null, rearMudMap = null, sidewallMap = null, ensureUV2 }) {
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';

  // Sprung chassis group pivots independently from articulated wheel mounts (lifted for 4x4 tire clearance!)
  const bodyRestY = 0.15;
  const body = new THREE.Group();
  body.position.y = bodyRestY;
  root.add(body);

  // Calibrated automotive clearcoat PBR materials with subtle trail scratches & multi-angle reflections
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: bodyColor,
    normalMap: (wearTex && wearTex.scratchNormalMap) || metalTex.normalMap,
    normalScale: new THREE.Vector2(wearTex ? 0.14 : 0.09, wearTex ? 0.14 : 0.09),
    roughnessMap: metalTex.roughnessMap,
    aoMap: metalTex.aoMap,
    aoMapIntensity: 0.44,
    roughness: 0.28,
    metalness: 0.42,
    clearcoat: 0.88,
    clearcoatRoughness: 0.12,
    reflectivity: 0.92,
    envMapIntensity: 1.82,
  });
  // Dynamic PBR mud splatter overlay material (visible from front, rear, side & close-up angles!)
  const mudOverlayMat = wearTex && wearTex.mudOverlayMap ? new THREE.MeshStandardMaterial({
    map: wearTex.mudOverlayMap,
    transparent: true,
    opacity: 0.24,
    roughness: 0.88,
    metalness: 0.04,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
    envMapIntensity: 0.58,
  }) : null;
  const rearGlassMudMat = rearMudMap ? new THREE.MeshStandardMaterial({
    map: rearMudMap,
    transparent: true,
    opacity: 0.28,
    roughness: 0.88,
    metalness: 0.0,
    depthWrite: false,
    side: THREE.DoubleSide,
  }) : null;
  const sidewallMat = sidewallMap ? new THREE.MeshStandardMaterial({
    map: sidewallMap,
    roughness: 0.88,
    metalness: 0.02,
    envMapIntensity: 0.38,
  }) : null;
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0xece5d8,
    normalMap: metalTex.normalMap,
    normalScale: new THREE.Vector2(0.16, 0.16),
    roughnessMap: metalTex.roughnessMap,
    aoMap: metalTex.aoMap,
    aoMapIntensity: 0.48,
    roughness: 0.62,
    metalness: 0.10,
    envMapIntensity: 0.95,
  });
  const matteBlackMat = new THREE.MeshStandardMaterial({
    color: 0x1e2126,
    normalMap: metalTex.normalMap,
    normalScale: new THREE.Vector2(0.24, 0.24),
    roughnessMap: metalTex.roughnessMap,
    roughness: 0.84,
    metalness: 0.18,
    envMapIntensity: 0.62,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe6eaef,
    roughness: 0.10,
    metalness: 0.96,
    envMapIntensity: 1.85,
  });
  const gunmetalMat = new THREE.MeshStandardMaterial({
    color: 0x525963,
    roughness: 0.24,
    metalness: 0.88,
    envMapIntensity: 1.55,
  });
  const brakeDiscMat = new THREE.MeshStandardMaterial({
    color: 0x8f9399,
    roughness: 0.30,
    metalness: 0.88,
    envMapIntensity: 1.1,
  });
  const caliperMat = new THREE.MeshStandardMaterial({
    color: 0xb0281e,
    roughness: 0.38,
    metalness: 0.45,
    envMapIntensity: 0.9,
  });
  const springMat = new THREE.MeshStandardMaterial({
    color: 0xc99628,
    roughness: 0.35,
    metalness: 0.65,
    envMapIntensity: 1.0,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x13222d,
    roughness: 0.04,
    metalness: 0.20,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    reflectivity: 0.96,
    transparent: true,
    opacity: 0.54,
    envMapIntensity: 1.95,
    side: THREE.DoubleSide,
  });
  const interiorMat = new THREE.MeshStandardMaterial({
    color: 0x262423,
    normalMap: metalTex.normalMap,
    normalScale: new THREE.Vector2(0.08, 0.08),
    roughness: 0.92,
    metalness: 0.04,
    envMapIntensity: 0.3,
  });
  const seatMat = new THREE.MeshStandardMaterial({
    color: 0x47352c,
    roughness: 0.84,
    metalness: 0.03,
    envMapIntensity: 0.28,
  });
  // Detailed mud-terrain staggered chevron tread texture with dusty shoulder channels
  const treadC = document.createElement('canvas');
  treadC.width = 512;
  treadC.height = 128;
  const tg = treadC.getContext('2d');
  tg.fillStyle = '#4c4339'; // packed dry soil in deep grooves
  tg.fillRect(0, 0, 512, 128);
  // Darkened central water-sipe channels
  tg.fillStyle = '#2d2924';
  tg.fillRect(0, 54, 512, 20);
  // Alternating sculpted chevron mud-terrain lugs + shoulder biting blocks
  for (let i = 0; i < 20; i++) {
    const x0 = i * 25.6;
    // Left angled chevron block
    tg.fillStyle = '#181a1d';
    tg.beginPath();
    tg.moveTo(x0 + 2, 6);
    tg.lineTo(x0 + 18, 6);
    tg.lineTo(x0 + 24, 50);
    tg.lineTo(x0 + 8, 50);
    tg.closePath();
    tg.fill();
    // Subtle rubber scuff edge highlight
    tg.strokeStyle = '#323539';
    tg.lineWidth = 1.5;
    tg.stroke();
    // Right staggered angled chevron block
    tg.fillStyle = '#181a1d';
    tg.beginPath();
    tg.moveTo(x0 + 15, 78);
    tg.lineTo(x0 + 31, 78);
    tg.lineTo(x0 + 25, 122);
    tg.lineTo(x0 + 9, 122);
    tg.closePath();
    tg.fill();
    tg.stroke();
    // Shoulder dust/silt ribs catching light while spinning
    tg.fillStyle = '#7c7060';
    tg.fillRect(x0 + 20, 2, 4, 16);
    tg.fillRect((x0 + 6) % 512, 110, 4, 16);
  }
  const treadMap = new THREE.CanvasTexture(treadC);
  treadMap.encoding = THREE.sRGBEncoding;
  treadMap.wrapS = treadMap.wrapT = THREE.RepeatWrapping;
  treadMap.repeat.set(1, 1);

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: treadMap,
    normalMap: tireTex.normalMap,
    normalScale: new THREE.Vector2(1.4, 1.4),
    roughnessMap: tireTex.roughnessMap,
    aoMap: tireTex.aoMap,
    aoMapIntensity: 0.92,
    roughness: 0.92,
    metalness: 0.02,
    envMapIntensity: 0.45,
  });
  const lugMat = new THREE.MeshStandardMaterial({ color: 0x17191c, roughness: 0.90, metalness: 0.02 });
  const dustStripMat = new THREE.MeshStandardMaterial({ color: 0x736655, roughness: 0.96, metalness: 0.0 });
  const tireLugGeo = new THREE.BoxGeometry(0.16, 0.062, 0.135);
  const dustBarGeo = new THREE.BoxGeometry(0.42, 0.02, 0.08);
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfffbf0,
    emissive: 0xffe4aa,
    emissiveIntensity: 1.45,
    roughness: 0.08,
    metalness: 0.25,
  });
  const headlightLMat = headlightMat.clone();
  const headlightRMat = headlightMat.clone();
  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0x8e1611,
    emissive: 0xff1e10,
    emissiveIntensity: 0.42,
    roughness: 0.18,
    metalness: 0.12,
  });
  const reverseLightMat = new THREE.MeshStandardMaterial({
    color: 0xd8dce0,
    emissive: 0xffffff,
    emissiveIntensity: 0.0,
    roughness: 0.2,
    metalness: 0.2,
  });
  const cargoMat = new THREE.MeshStandardMaterial({
    color: 0x8d3428,
    normalMap: metalTex.normalMap,
    normalScale: new THREE.Vector2(0.16, 0.16),
    roughness: 0.82,
    metalness: 0.04,
    envMapIntensity: 0.35,
  });
  const jerryMat = new THREE.MeshStandardMaterial({
    color: 0x3b4a31,
    normalMap: metalTex.normalMap,
    normalScale: new THREE.Vector2(0.14, 0.14),
    roughness: 0.56,
    metalness: 0.32,
    envMapIntensity: 0.72,
  });

  // --- UNDERBODY LADDER FRAME & SKID PLATES ---
  makePart(body, new THREE.BoxGeometry(1.42, 0.2, 3.1), matteBlackMat, 0, 0.56, 0.02, 0, 0, 0, ensureUV2);
  // Front sloped skid plate
  makePart(body, new THREE.BoxGeometry(1.16, 0.07, 0.62), gunmetalMat, 0, 0.56, -1.62, 0.42, 0, 0, ensureUV2);
  // Exhaust tailpipe (rear right)
  makePart(body, new THREE.CylinderGeometry(0.055, 0.06, 0.65, 10), chromeMat, 0.62, 0.56, 1.56, Math.PI / 2, 0, 0);

  // --- LOWER TUB & ARTICULATED DAMAGEABLE HOOD ---
  makePart(body, new THREE.BoxGeometry(1.88, 0.68, 3.22), paintMat, 0, 0.98, 0.02, 0, 0, 0, ensureUV2);
  // Multi-angle PBR mud splatter overlay panels hugging lower body sides, rear tailgate & front nose
  if (mudOverlayMat) {
    const mSides = makePart(body, new THREE.PlaneGeometry(3.20, 0.68), mudOverlayMat, 0.946, 0.98, 0.02, 0, Math.PI / 2, 0);
    mSides.castShadow = false;
    const mLeft = makePart(body, new THREE.PlaneGeometry(3.20, 0.68), mudOverlayMat, -0.946, 0.98, 0.02, 0, -Math.PI / 2, 0);
    mLeft.castShadow = false;
    const mRear = makePart(body, new THREE.PlaneGeometry(1.86, 0.68), mudOverlayMat, 0, 0.98, 1.638);
    mRear.castShadow = false;
    const mFront = makePart(body, new THREE.PlaneGeometry(1.86, 0.68), mudOverlayMat, 0, 0.98, -1.598, 0, Math.PI, 0);
    mFront.castShadow = false;
  }
  // Hidden dark engine block + radiator core revealed when hood pops open on crashes!
  const engineBay = new THREE.Group();
  makePart(engineBay, new THREE.BoxGeometry(1.42, 0.44, 0.96), matteBlackMat, 0, 1.02, -1.16);
  makePart(engineBay, new THREE.BoxGeometry(0.76, 0.24, 0.52), gunmetalMat, 0, 1.24, -1.08);
  makePart(engineBay, new THREE.BoxGeometry(1.18, 0.34, 0.12), brakeDiscMat, 0, 1.08, -1.60);
  body.add(engineBay);

  // Articulated hood hinge pivot at windshield cowl so hood pops open & twists on frontal crashes!
  const hoodPivot = new THREE.Group();
  hoodPivot.position.set(0, 1.32, -0.54);
  makePart(hoodPivot, new THREE.BoxGeometry(1.66, 0.16, 1.18), paintMat, 0, -0.04, -0.58, 0, 0, 0, ensureUV2);
  // Raised hood power dome bulge
  makePart(hoodPivot, new THREE.BoxGeometry(0.96, 0.08, 0.92), paintMat, 0, 0.06, -0.58, 0.04, 0, 0, ensureUV2);
  // Hood air louver vents
  for (const s of [-0.34, 0.34]) {
    makePart(hoodPivot, new THREE.BoxGeometry(0.24, 0.03, 0.26), matteBlackMat, s, 0.09, -0.50);
  }
  // Hood rubber tie-down latches
  for (const s of [-0.74, 0.74]) {
    makePart(hoodPivot, new THREE.BoxGeometry(0.06, 0.14, 0.08), matteBlackMat, s, -0.14, -0.98);
  }
  body.add(hoodPivot);
  // Rear rally racing stripe accent, door seams & side number '12' expedition badge along flanks
  for (const s of [-0.945, 0.945]) {
    const sideSign = Math.sign(s);
    makePart(body, new THREE.BoxGeometry(0.02, 0.14, 2.95), roofMat, s, 0.92, 0.08);
    // Crisp door seam line for authentic body panel depth
    makePart(body, new THREE.BoxGeometry(0.015, 0.66, 0.018), matteBlackMat, s * 1.004, 0.98, 0.46);
    makePart(body, new THREE.BoxGeometry(0.015, 0.66, 0.018), matteBlackMat, s * 1.004, 0.98, -0.45);
    // Side expedition '12' rally number plate
    const sideBadge = makeSign(numStr, '#181a1f', '#ede7db', 0.42, 0.30, '#f2b92e');
    sideBadge.position.set(s * 1.016, 1.06, -0.02);
    sideBadge.rotation.y = sideSign > 0 ? Math.PI / 2 : -Math.PI / 2;
    body.add(sideBadge);
    // Chrome door handle & hinges
    makePart(body, new THREE.BoxGeometry(0.05, 0.045, 0.2), chromeMat, s * 1.015, 1.16, 0.15);
    makePart(body, new THREE.BoxGeometry(0.04, 0.06, 0.12), matteBlackMat, s * 1.01, 1.12, -0.45);
    makePart(body, new THREE.BoxGeometry(0.04, 0.06, 0.12), matteBlackMat, s * 1.01, 0.84, -0.45);
  }

  // --- WIDENED FLARED WHEEL ARCHES / FENDERS, INNER LINERS & SIDE STEPS ---
  const sideStepGroups = {};
  const fenderGroups = {};
  const mudFlapGroups = {};
  const mirrorGroups = {};
  for (const sx of [-1, 1]) {
    const sideKey = sx < 0 ? 'L' : 'R';
    // Side running board / rock slider (detachable flank part)
    const stepG = new THREE.Group();
    stepG.position.set(sx * 1.02, 0.56, 0.0);
    makePart(stepG, new THREE.BoxGeometry(0.22, 0.08, 1.48), matteBlackMat, 0, 0, 0, 0, 0, 0, ensureUV2);
    body.add(stepG);
    sideStepGroups[sideKey] = stepG;

    for (const sz of [-1.18, 1.16]) {
      const fKey = (sz < 0 ? 'F' : 'R') + sideKey;
      const fg = new THREE.Group();
      fg.position.set(sx * 1.02, 0.96, sz);
      // Top flared fender lip
      makePart(fg, new THREE.BoxGeometry(0.34, 0.11, 1.14), matteBlackMat, 0, 0.11, 0, 0, 0, 0, ensureUV2);
      // Angled front & rear fender skirts
      makePart(fg, new THREE.BoxGeometry(0.32, 0.34, 0.1), matteBlackMat, 0, -0.08, -0.53, -0.32, 0, 0);
      makePart(fg, new THREE.BoxGeometry(0.32, 0.34, 0.1), matteBlackMat, 0, -0.08, 0.53, 0.32, 0, 0);
      body.add(fg);
      fenderGroups[fKey] = fg;
      // Recessed dark wheel-arch inner liner stays attached to tub so undercarriage never looks hollow
      makePart(body, new THREE.BoxGeometry(0.38, 0.42, 0.96), interiorMat, sx * 0.78, 0.84, sz);
    }
    // Rear mud flaps
    const mfG = new THREE.Group();
    mfG.position.set(sx * 0.98, 0.42, 1.62);
    makePart(mfG, new THREE.BoxGeometry(0.42, 0.36, 0.04), matteBlackMat, 0, 0, 0, 0.08, 0, 0);
    body.add(mfG);
    mudFlapGroups[sideKey] = mfG;

    // Wing mirrors on stalks
    const mirG = new THREE.Group();
    mirG.position.set(sx * 1.10, 1.58, -0.45);
    makePart(mirG, new THREE.BoxGeometry(0.18, 0.045, 0.045), matteBlackMat, -sx * 0.06, -0.02, -0.01);
    makePart(mirG, new THREE.BoxGeometry(0.12, 0.2, 0.14), matteBlackMat, sx * 0.06, 0.02, 0.01);
    makePart(mirG, new THREE.PlaneGeometry(0.14, 0.16), chromeMat, sx * 0.06, 0.02, 0.085);
    body.add(mirG);
    mirrorGroups[sideKey] = mirG;
  }

  // --- RAISED AIR INTAKE SNORKEL (Right A-pillar) ---
  const snorkelGroup = new THREE.Group();
  snorkelGroup.position.set(0.98, 1.82, -0.48);
  makePart(snorkelGroup, new THREE.CylinderGeometry(0.055, 0.055, 0.92, 10), matteBlackMat, 0, -0.10, -0.02, 0.18, 0, 0);
  makePart(snorkelGroup, new THREE.BoxGeometry(0.14, 0.14, 0.18), matteBlackMat, 0, 0.36, 0.06);
  body.add(snorkelGroup);

  // --- FRONT GRILLE, HEADLIGHTS & STEEL BULL-BAR BUMPER ---
  const grilleGroup = new THREE.Group();
  grilleGroup.position.set(0, 1.08, -1.75);
  makePart(grilleGroup, new THREE.BoxGeometry(1.56, 0.44, 0.08), chromeMat, 0, 0, 0.03);
  makePart(grilleGroup, new THREE.BoxGeometry(1.48, 0.38, 0.08), paintMat, 0, 0, 0.01);
  // Iconic 7-slot grille
  for (let i = -3; i <= 3; i++) {
    makePart(grilleGroup, new THREE.BoxGeometry(0.085, 0.28, 0.06), matteBlackMat, i * 0.135, 0, -0.03);
  }
  // Round projector headlights with chrome bezels (independent L/R flicker & break!)
  for (const sx of [-0.59, 0.59]) {
    const bezel = makePart(grilleGroup, new THREE.CylinderGeometry(0.145, 0.145, 0.06, 18), chromeMat, sx, 0.04, -0.01, Math.PI / 2, 0, 0);
    bezel.castShadow = false;
    makePart(grilleGroup, new THREE.CylinderGeometry(0.115, 0.115, 0.05, 16), sx < 0 ? headlightLMat : headlightRMat, sx, 0.04, -0.03, Math.PI / 2, 0, 0);
    // Amber corner indicator
    makePart(grilleGroup, new THREE.BoxGeometry(0.16, 0.06, 0.04), new THREE.MeshStandardMaterial({ color: 0xe6841c, emissive: 0xd96b10, emissiveIntensity: 0.4 }), sx * 1.18, -0.13, -0.01);
  }
  body.add(grilleGroup);
  // Front heavy-duty steel bumper + bull bar loop + tow shackles (pivots/sags on crash!)
  const frontBumperPivot = new THREE.Group();
  frontBumperPivot.position.set(0, 0.66, -1.78);
  makePart(frontBumperPivot, new THREE.BoxGeometry(2.14, 0.22, 0.28), matteBlackMat, 0, 0, 0, 0, 0, 0, ensureUV2);
  makePart(frontBumperPivot, new THREE.CylinderGeometry(0.04, 0.04, 0.88, 10), matteBlackMat, 0, 0.46, -0.10, 0, 0, Math.PI / 2);
  for (const sx of [-0.44, 0.44]) {
    makePart(frontBumperPivot, new THREE.CylinderGeometry(0.04, 0.04, 0.48, 10), matteBlackMat, sx, 0.24, -0.10);
    makePart(frontBumperPivot, new THREE.BoxGeometry(0.08, 0.12, 0.12), paintMat, sx * 1.25, -0.04, -0.16);
    makePart(frontBumperPivot, new THREE.CylinderGeometry(0.075, 0.075, 0.06, 12), sx < 0 ? headlightLMat : headlightRMat, sx * 1.75, 0, -0.14, Math.PI / 2, 0, 0);
  }
  body.add(frontBumperPivot);

  // --- REAR BUMPER, TAILGATE, VERTICAL TAILLIGHTS, LADDER & ICONIC SIGNS ---
  const rearBumperGroup = new THREE.Group();
  rearBumperGroup.position.set(0, 0.66, 1.72);
  makePart(rearBumperGroup, new THREE.BoxGeometry(2.16, 0.24, 0.26), matteBlackMat, 0, 0, -0.06, 0, 0, 0, ensureUV2);
  for (const sx of [-0.9, 0.9]) {
    makePart(rearBumperGroup, new THREE.BoxGeometry(0.24, 0.07, 0.04), brakeLightMat, sx, 0, 0.075);
  }
  makePart(rearBumperGroup, new THREE.BoxGeometry(0.18, 0.12, 0.22), gunmetalMat, 0, -0.20, 0.0);
  makePart(rearBumperGroup, new THREE.CylinderGeometry(0.035, 0.035, 0.22, 8), chromeMat, 0, -0.20, 0.12, 0, 0, Math.PI / 2);
  // Rear bumper yellow rally sign ("HORN OK PLEASE")
  const hornSign = makeSign('HORN OK PLEASE', '#f2b92e', '#222', 1.38, 0.21, '#222');
  hornSign.position.set(0, 0, 0.085);
  rearBumperGroup.add(hornSign);
  body.add(rearBumperGroup);

  const amberMat = new THREE.MeshStandardMaterial({ color: 0xe88b1c, emissive: 0xd96b10, emissiveIntensity: 0.35, roughness: 0.22 });
  for (const sx of [-0.82, 0.82]) {
    // Tall vertical multi-lens expedition taillight clusters (amber turn / red brake / white reverse)
    makePart(body, new THREE.BoxGeometry(0.24, 0.44, 0.08), matteBlackMat, sx, 1.18, 1.64);
    makePart(body, new THREE.BoxGeometry(0.18, 0.12, 0.05), amberMat, sx, 1.32, 1.68);
    makePart(body, new THREE.BoxGeometry(0.18, 0.16, 0.05), brakeLightMat, sx, 1.16, 1.68);
    makePart(body, new THREE.BoxGeometry(0.16, 0.09, 0.05), reverseLightMat, sx, 1.01, 1.68);
  }
  // Compact rear expedition ladder mounted on left tailgate edge (inspired by orange G4 SUV reference)
  const ladder = new THREE.Group();
  ladder.position.set(-0.62, 1.72, 1.675);
  for (const lx of [-0.14, 0.14]) {
    makePart(ladder, new THREE.CylinderGeometry(0.018, 0.018, 0.92, 8), matteBlackMat, lx, 0, 0.03);
  }
  for (const ly of [-0.36, -0.12, 0.12, 0.36]) {
    makePart(ladder, new THREE.CylinderGeometry(0.016, 0.016, 0.30, 8), matteBlackMat, 0, ly, 0.035, 0, 0, Math.PI / 2);
  }
  makePart(ladder, new THREE.BoxGeometry(0.30, 0.04, 0.09), matteBlackMat, 0, 0.45, -0.01);
  makePart(ladder, new THREE.BoxGeometry(0.30, 0.04, 0.09), matteBlackMat, 0, -0.45, -0.01);
  body.add(ladder);
  // Rear tailgate hinges
  for (const hy of [0.92, 1.22]) {
    makePart(body, new THREE.BoxGeometry(0.16, 0.06, 0.05), matteBlackMat, -0.78, hy, 1.64);
  }
  // High-mount center LED brake light bar (CHMSL) above rear glass
  makePart(body, new THREE.BoxGeometry(0.76, 0.085, 0.07), matteBlackMat, 0, 2.22, 1.62);
  makePart(body, new THREE.BoxGeometry(0.68, 0.05, 0.05), brakeLightMat, 0, 2.22, 1.655);

  // Rear mounted spare tire (white-lettered sidewall, alloy rim face & '12' rally number plate)
  const spareGroup = new THREE.Group();
  spareGroup.position.set(0.08, 1.34, 1.78);
  const spareTire = makePart(spareGroup, new THREE.CylinderGeometry(0.51, 0.51, 0.34, 24), tireMat, 0, 0, 0, Math.PI / 2, 0, 0, ensureUV2);
  spareTire.castShadow = true;
  if (sidewallMat) {
    const sw = makePart(spareGroup, new THREE.CircleGeometry(0.505, 24), sidewallMat, 0, 0, 0.172);
    sw.castShadow = false;
  }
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
  // Reflective tinted glass panels (windshield, side windows, rear window) + progressive crack overlay
  const frontGlass = makePart(body, new THREE.PlaneGeometry(1.66, 0.84), glassMat, 0, 1.79, -0.46, 0.2, 0, 0);
  frontGlass.castShadow = false;
  const crackCanvas = document.createElement('canvas');
  crackCanvas.width = 256;
  crackCanvas.height = 128;
  const crackTex = new THREE.CanvasTexture(crackCanvas);
  crackTex.encoding = THREE.sRGBEncoding;
  const crackMat = new THREE.MeshBasicMaterial({
    map: crackTex,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const frontCrack = makePart(body, new THREE.PlaneGeometry(1.64, 0.82), crackMat, 0, 1.79, -0.468, 0.2, 0, 0);
  frontCrack.castShadow = false;
  frontCrack.visible = false;
  const rearGlass = makePart(body, new THREE.PlaneGeometry(1.54, 0.72), glassMat, 0, 1.78, 1.615);
  rearGlass.castShadow = false;
  // Rear window mud spray film with crisp clean wiper-swept fan arc!
  if (rearGlassMudMat) {
    const rearMud = makePart(body, new THREE.PlaneGeometry(1.54, 0.72), rearGlassMudMat, 0, 1.78, 1.619);
    rearMud.castShadow = false;
  }
  const rearCrack = makePart(body, new THREE.PlaneGeometry(1.52, 0.70), crackMat, 0, 1.78, 1.622);
  rearCrack.castShadow = false;
  rearCrack.visible = false;
  let lastCrackStage = 0;
  function setCrackStage(stage) {
    if (stage === lastCrackStage) return;
    lastCrackStage = stage;
    const g = crackCanvas.getContext('2d');
    g.clearRect(0, 0, 256, 128);
    if (stage <= 0) {
      frontCrack.visible = false;
      rearCrack.visible = false;
      crackTex.needsUpdate = true;
      return;
    }
    g.strokeStyle = 'rgba(235, 244, 255, 0.85)';
    const centers = [[70, 52], [190, 46], [128, 80]];
    for (let c = 0; c < Math.min(stage, centers.length); c++) {
      const [cx, cy] = centers[c];
      g.lineWidth = 1.6;
      for (let r = 10; r <= 18 + stage * 10; r += 11) {
        g.beginPath();
        g.arc(cx, cy, r, 0, Math.PI * 2);
        g.stroke();
      }
      g.lineWidth = 2.0;
      for (let a = 0; a < 9 + stage * 2; a++) {
        const ang = (a / (9 + stage * 2)) * Math.PI * 2 + c * 0.4;
        const len = 28 + ((a * 19 + c * 31) % 44);
        g.beginPath();
        g.moveTo(cx, cy);
        g.lineTo(cx + Math.cos(ang) * len * 0.55, cy + Math.sin(ang) * len * 0.45);
        g.lineTo(cx + Math.cos(ang + 0.14) * len, cy + Math.sin(ang + 0.14) * len * 0.72);
        g.stroke();
      }
    }
    frontCrack.visible = true;
    rearCrack.visible = stage >= 2;
    crackTex.needsUpdate = true;
  }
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
  const roofLightsGroup = new THREE.Group();
  roofLightsGroup.position.set(0, 2.46, -0.45);
  for (let i = -1.5; i <= 1.5; i += 1) {
    makePart(roofLightsGroup, new THREE.CylinderGeometry(0.085, 0.085, 0.1, 12), matteBlackMat, i * 0.28, 0, 0.01, Math.PI / 2, 0, 0);
    makePart(roofLightsGroup, new THREE.CylinderGeometry(0.068, 0.068, 0.04, 12), headlightMat, i * 0.28, 0, -0.04, Math.PI / 2, 0, 0);
  }
  body.add(roofLightsGroup);
  // Wooden slatted expedition crate, strapped packs & yellow/olive jerrycans on roof rack
  const cargoGroup = new THREE.Group();
  const crateMat = new THREE.MeshStandardMaterial({ map: makeWoodCrateTex(), roughness: 0.88, metalness: 0.02, envMapIntensity: 0.26 });
  const yellowJerryMat = new THREE.MeshStandardMaterial({ color: 0xc9a028, roughness: 0.48, metalness: 0.28, envMapIntensity: 0.65 });
  const roofCrateL = new THREE.Group();
  roofCrateL.position.set(-0.35, 2.53, 0.72);
  makePart(roofCrateL, new THREE.BoxGeometry(0.62, 0.34, 0.76), crateMat, 0.01, 0.02, -0.34, 0, 0, 0, ensureUV2);
  makePart(roofCrateL, new THREE.BoxGeometry(0.46, 0.24, 0.64), cargoMat, -0.01, -0.03, 0.40, 0, 0, 0, ensureUV2);
  cargoGroup.add(roofCrateL);
  const jerryCanR = new THREE.Group();
  jerryCanR.position.set(0.40, 2.53, 0.72);
  makePart(jerryCanR, new THREE.BoxGeometry(0.28, 0.36, 0.42), jerryMat, 0.16, 0.03, 0.22, 0, 0, 0, ensureUV2);
  makePart(jerryCanR, new THREE.BoxGeometry(0.26, 0.34, 0.40), yellowJerryMat, -0.16, 0.02, 0.22, 0, 0, 0, ensureUV2);
  makePart(jerryCanR, new THREE.BoxGeometry(0.48, 0.20, 0.56), cargoMat, -0.04, -0.05, -0.46, 0, 0, 0, ensureUV2);
  cargoGroup.add(jerryCanR);
  // Crossbar tie-down straps across expedition cargo
  for (const sz of [0.22, 0.94]) {
    makePart(cargoGroup, new THREE.BoxGeometry(1.76, 0.04, 0.06), matteBlackMat, 0, 2.72, sz);
  }
  body.add(cargoGroup);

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
  const wheelMounts = {
    FL: { x: -0.98, y: 0.52, z: -1.18, front: true },
    FR: { x: 0.98, y: 0.52, z: -1.18, front: true },
    RL: { x: -0.98, y: 0.52, z: 1.16, front: false },
    RR: { x: 0.98, y: 0.52, z: 1.16, front: false },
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

    // Wide knobby rubber tire + white-lettered sidewall rings + sculpted alternating 3D tread lugs!
    const tireGeo = ensureUV2(new THREE.CylinderGeometry(0.51, 0.51, 0.44, 24));
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    tire.receiveShadow = true;
    spinGroup.add(tire);
    if (sidewallMat) {
      const swOut = new THREE.Mesh(new THREE.CircleGeometry(0.506, 24), sidewallMat);
      swOut.position.x = side * 0.221;
      swOut.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      spinGroup.add(swOut);
    }
    for (let l = 0; l < 12; l++) {
      const ang = (l / 12) * Math.PI * 2;
      const ly = Math.cos(ang) * 0.51;
      const lz = Math.sin(ang) * 0.51;
      const lug = new THREE.Mesh(tireLugGeo, lugMat);
      lug.position.set(l % 2 === 0 ? -0.115 : 0.115, ly, lz);
      lug.rotation.x = ang;
      spinGroup.add(lug);
      if (l % 2 === 0) {
        const rib = new THREE.Mesh(dustBarGeo, dustStripMat);
        rib.position.set(0, Math.cos(ang + 0.26) * 0.512, Math.sin(ang + 0.26) * 0.512);
        rib.rotation.x = ang + 0.26;
        spinGroup.add(rib);
      }
    }

    // Recessed brake rotor + red rally caliper inside wheel
    const rotor = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.06, 16), brakeDiscMat);
    rotor.rotation.z = Math.PI / 2;
    rotor.position.x = -side * 0.06;
    spinGroup.add(rotor);
    const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.15, 0.11), caliperMat);
    caliper.position.set(-side * 0.04, 0.17, key === 'FL' || key === 'FR' ? 0.14 : -0.14);
    steerPivot.add(caliper);

    // Gunmetal alloy outer rim lip + center dish
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.46, 18), gunmetalMat);
    rim.rotation.z = Math.PI / 2;
    spinGroup.add(rim);

    // 5 sculpted alloy spokes, 5 lug nuts + center chrome hub cap
    for (let s = 0; s < 5; s++) {
      const ang = (s / 5) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.48, 0.085), chromeMat);
      spoke.position.x = side * 0.215;
      spoke.rotation.x = ang;
      spinGroup.add(spoke);
      const lug = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.05, 6), chromeMat);
      lug.rotation.z = Math.PI / 2;
      lug.position.set(side * 0.238, Math.cos(ang + 0.31) * 0.12, Math.sin(ang + 0.31) * 0.12);
      spinGroup.add(lug);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.08, 12), chromeMat);
    hub.rotation.z = Math.PI / 2;
    hub.position.x = side * 0.235;
    spinGroup.add(hub);

    // Visible coil-over suspension damper + spring coils inside fender well
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.62, 8), gunmetalMat);
    strut.position.set(-side * 0.26, 0.32, 0);
    mount.add(strut);
    for (let c = 0; c < 4; c++) {
      const coil = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.012, 6, 12), springMat);
      coil.rotation.x = Math.PI / 2;
      coil.position.set(-side * 0.26, 0.18 + c * 0.095, 0);
      mount.add(coil);
    }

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
  const _tireBase = new THREE.Color(0xffffff);
  const _tireWet = new THREE.Color(0x6e6a64);
  const _tireMud = new THREE.Color(0x7c5d41);
  const _dustBase = new THREE.Color(0x736655);
  const _dustMud = new THREE.Color(0x4b3522);
  const _trimBase = new THREE.Color(0x1e2126);
  const _trimMud = new THREE.Color(0x3a2b1e);
  const _envTmp = new THREE.Color();

  const parts = {
    frontBumper: frontBumperPivot,
    grille: grilleGroup,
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
    ladder,
    antenna: antennaPivot,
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
    brakeLightMat,
    reverseLightMat,
    headlightMat,
    headlightLMat,
    headlightRMat,
    antennaPivot,
    setCrackStage,
    paintMat,
    baseColorHex: bodyColor,
    setPaintColor(hex) {
      this.baseColorHex = hex;
      paintMat.color.setHex(hex);
    },
    setEnvironmentState(wetness = 0, mudAmount = 0) {
      const w = Math.max(0, Math.min(1, wetness));
      const m = Math.max(0, Math.min(1, mudAmount));
      // Glossy wet sheen across paint & dark wet rubber during/after water crossings
      paintMat.clearcoatRoughness = Math.max(0.03, 0.12 - w * 0.09 + m * 0.20);
      paintMat.roughness = Math.max(0.14, Math.min(0.70, 0.28 - w * 0.14 + m * 0.24));
      tireMat.roughness = Math.max(0.18, Math.min(0.96, 0.90 - w * 0.62 + m * 0.04));
      tireMat.envMapIntensity = 0.48 + w * 0.95;
      _envTmp.copy(_tireBase).lerp(_tireMud, m * 0.65).lerp(_tireWet, w * 0.55);
      tireMat.color.copy(_envTmp);
      _envTmp.copy(_dustBase).lerp(_dustMud, Math.max(m * 0.85, w * 0.6));
      dustStripMat.color.copy(_envTmp);
      _envTmp.copy(_trimBase).lerp(_trimMud, m * 0.72);
      matteBlackMat.color.copy(_envTmp);
      matteBlackMat.roughness = Math.max(0.24, Math.min(0.94, 0.84 - w * 0.52 + m * 0.10));
      // Drive real mud-splatter overlays on body panels & rear glass wiper-swept film!
      if (mudOverlayMat) {
        mudOverlayMat.opacity = Math.min(0.94, 0.16 + m * 0.78);
        mudOverlayMat.roughness = Math.max(0.18, 0.90 - w * 0.68);
        mudOverlayMat.envMapIntensity = 0.35 + w * 0.95;
      }
      if (rearGlassMudMat) {
        rearGlassMudMat.opacity = Math.min(0.90, 0.18 + m * 0.70);
      }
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
      this.setEnvironmentState(0, 0.16);
      body.scale.set(1, 1, 1);
      setCrackStage(0);
    },
  };
}
