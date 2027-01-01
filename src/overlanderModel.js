/**
 * Original Unbranded Modern Luxury Boxy Off-Road SUV ("Forest Overlander").
 *
 * Constructed systematically:
 *   1. Ladder chassis, brushed-metal underbody skid plates & tall visible coilover suspension
 *   2. Four oversized off-road wheels with geometric tread lug blocks & black multi-spoke rims
 *   3. Long, wide boxy metallic forest-green body shell with rounded corner transitions & sharp door seams
 *   4. Matte-black lower cladding, protective side steps & wide semicircular wheel-arch extensions
 *   5. Wide flat sculpted bonnet with raised outer side ridges & subtle front grille taper
 *   6. Nearly vertical front face with black mesh rectangular grille, twin circular LED headlights & rugged bumper
 *   7. Tall cabin with tilted rectangular windscreen, flat overhanging roof, roof rails, 4 doors & large mirrors
 *   8. Vertical rear with rectangular window, vertical rounded LED taillights, hinges, handle, plate & rear spare wheel
 *
 * Uses one-time baked studio clearcoat textures (carPaintBaker.js) for permanent
 * photorealistic metallic shine with zero live reflection cost.
 */
import * as THREE from 'three';
import {
  createBakedChromeMaterial,
  createBakedTrimMaterial,
  createBakedGlassMaterial,
  createBakedTireMaterial,
  createHeadlightLensMaterial,
  makeProfiledBodyGeo,
  makeFenderArchGeo,
  makeRoundedBoxGeo,
  addRoundedBox,
  applyBakedCarUVs,
  batchDirectMeshesByMaterial,
} from './carPaintBaker.js';

function createGrilleMeshMaterial() {
  let tex = null;
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 96;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#090b0f';
    ctx.fillRect(0, 0, 256, 96);

    // Crisp dark honeycomb / diamond off-road grille mesh
    ctx.strokeStyle = '#2b323e';
    ctx.lineWidth = 2.2;
    const stepX = 16;
    const stepY = 14;
    for (let row = -1; row <= 8; row++) {
      for (let col = -1; col <= 18; col++) {
        const cx = col * stepX + (row % 2 === 0 ? 0 : stepX * 0.5);
        const cy = row * stepY;
        ctx.beginPath();
        ctx.moveTo(cx, cy - 6);
        ctx.lineTo(cx + 7, cy);
        ctx.lineTo(cx, cy + 6);
        ctx.lineTo(cx - 7, cy);
        ctx.closePath();
        ctx.stroke();
      }
    }
    // Subtle satin bevel frame sheen
    const grad = ctx.createLinearGradient(0, 0, 0, 96);
    grad.addColorStop(0.0, 'rgba(255,255,255,0.14)');
    grad.addColorStop(0.35, 'rgba(255,255,255,0.02)');
    grad.addColorStop(1.0, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 96);

    tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.needsUpdate = true;
  }
  return new THREE.MeshLambertMaterial({
    color: new THREE.Color(0x1e232c),
    map: tex || null,
    emissive: new THREE.Color(0x141820),
    emissiveMap: tex || null,
    emissiveIntensity: 0.45,
  });
}

function createDarkWindowMaterial() {
  const m = createBakedGlassMaterial();
  m.opacity = 0.92;
  m.color.setHex(0x22303e);
  m.emissiveIntensity = 0.48;
  if (m.userData) m.userData.baseColor = m.color.clone();
  return m;
}

function addCarRoundedBox(parent, w, h, d, radius, mat, x, y, z, rx = 0, ry = 0, rz = 0, segs = 2, uvOpts = {}) {
  const m = new THREE.Mesh(makeRoundedBoxGeo(w, h, d, radius, segs, uvOpts), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

/**
 * Builds an oversized off-road wheel with geometric tread blocks & black 10-spoke alloy rim.
 * If `rearSpare === true`, builds a static vertical rear-door spare oriented along Z.
 */
function buildOffroadWheel({
  radius = 0.515,
  width = 0.37,
  tireMat,
  rimMat,
  darkBarrelMat,
  chromeMat,
  hubMat,
  rotorMat,
  caliperMat,
  rearSpare = false,
}) {
  const mount = new THREE.Group();
  const steerPivot = new THREE.Group();
  const spinGroup = new THREE.Group();
  mount.add(steerPivot);
  steerPivot.add(spinGroup);

  // Rubber carcass
  const carcass = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, width * 0.80, 24).rotateZ(Math.PI / 2),
    tireMat
  );
  spinGroup.add(carcass);

  // Rounded tire shoulders & sidewall step ribs
  const shoulderGeo = new THREE.TorusGeometry(radius * 0.77, radius * 0.225, 8, 24);
  shoulderGeo.rotateY(Math.PI / 2);
  const ribGeo = new THREE.TorusGeometry(radius * 0.72, radius * 0.032, 6, 24);
  ribGeo.rotateY(Math.PI / 2);
  for (const sx of [-1, 1]) {
    const sh = new THREE.Mesh(shoulderGeo, tireMat);
    sh.position.x = sx * width * 0.28;
    sh.scale.set(0.60, 1.0, 1.0);
    spinGroup.add(sh);

    const rib = new THREE.Mesh(ribGeo, tireMat);
    rib.position.x = sx * width * 0.43;
    spinGroup.add(rib);
  }

  // Aggressive staggered geometric off-road tread blocks around circumference
  const lugCount = 18;
  const centerLugGeo = new THREE.BoxGeometry(width * 0.30, 0.038, radius * 0.145);
  const sideLugGeo = new THREE.BoxGeometry(width * 0.26, 0.036, radius * 0.135);
  for (let i = 0; i < lugCount; i++) {
    const a = (i / lugCount) * Math.PI * 2;
    const sinA = Math.sin(a);
    const cosA = Math.cos(a);
    const lugR = radius + 0.008;

    // Alternating left-of-center / right-of-center block pattern
    const cLug = new THREE.Mesh(centerLugGeo, tireMat);
    cLug.position.set(i % 2 === 0 ? -width * 0.09 : width * 0.09, cosA * lugR, sinA * lugR);
    cLug.rotation.x = a;
    spinGroup.add(cLug);

    const aOff = a + (Math.PI / lugCount);
    const sSin = Math.sin(aOff);
    const sCos = Math.cos(aOff);
    for (const sx of [-1, 1]) {
      const sLug = new THREE.Mesh(sideLugGeo, tireMat);
      sLug.position.set(sx * width * 0.33, sCos * (lugR - 0.004), sSin * (lugR - 0.004));
      sLug.rotation.x = aOff;
      spinGroup.add(sLug);
    }
  }

  // Black multi-spoke off-road alloy rim (deep outer lip + dark barrel + 5 twin-spoke pairs)
  const rimR = radius * 0.59;
  const lipGeo = new THREE.TorusGeometry(rimR, radius * 0.052, 8, 24);
  lipGeo.rotateY(Math.PI / 2);
  for (const sx of [-1, 1]) {
    const lip = new THREE.Mesh(lipGeo, rimMat);
    lip.position.x = sx * (width * 0.44);
    spinGroup.add(lip);
  }

  const drum = new THREE.Mesh(
    new THREE.CylinderGeometry(rimR * 0.96, rimR * 0.96, width * 0.80, 20).rotateZ(Math.PI / 2),
    darkBarrelMat
  );
  spinGroup.add(drum);

  // 10 crisp sculpted spokes arranged as 5 split twin-spoke pairs
  const spokeGeo = new THREE.BoxGeometry(width * 0.13, rimR * 0.82, radius * 0.068);
  for (let p = 0; p < 5; p++) {
    const baseAng = (p / 5) * Math.PI * 2;
    for (const delta of [-0.14, 0.14]) {
      const ang = baseAng + delta;
      for (const sx of [-1, 1]) {
        const sp = new THREE.Mesh(spokeGeo, rimMat);
        sp.position.set(sx * width * 0.36, Math.cos(ang) * rimR * 0.47, Math.sin(ang) * rimR * 0.47);
        sp.rotation.x = ang;
        spinGroup.add(sp);
      }
    }
  }

  // Center hub & 5 metallic lug nuts on outer/inner face
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.18, radius * 0.20, width * 0.95, 14).rotateZ(Math.PI / 2),
    hubMat
  );
  spinGroup.add(hub);
  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.095, radius * 0.095, width * 1.00, 12).rotateZ(Math.PI / 2),
    rimMat
  );
  spinGroup.add(cap);
  const lugNutGeo = new THREE.CylinderGeometry(0.015, 0.015, width * 0.98, 6).rotateZ(Math.PI / 2);
  for (let b = 0; b < 5; b++) {
    const ba = (b / 5) * Math.PI * 2 + 0.31;
    const nut = new THREE.Mesh(lugNutGeo, chromeMat);
    nut.position.set(0, Math.cos(ba) * radius * 0.14, Math.sin(ba) * radius * 0.14);
    spinGroup.add(nut);
  }

  if (!rearSpare) {
    // Non-spinning vented brake rotor & rugged caliper
    const rotor = new THREE.Mesh(
      new THREE.CylinderGeometry(rimR * 0.72, rimR * 0.72, width * 0.22, 18).rotateZ(Math.PI / 2),
      rotorMat
    );
    steerPivot.add(rotor);

    const caliper = new THREE.Mesh(
      makeRoundedBoxGeo(width * 0.32, rimR * 0.44, rimR * 0.30, 0.025, 2),
      caliperMat
    );
    caliper.position.set(0, rimR * 0.16, rimR * 0.48);
    steerPivot.add(caliper);
  }

  batchDirectMeshesByMaterial(spinGroup);

  if (rearSpare) {
    // Orient wheel flat on vertical rear tailgate (face looking toward +Z)
    spinGroup.rotation.y = Math.PI / 2;
    return spinGroup;
  }

  return { mount, steerPivot, spinGroup, baseY: radius + 0.018, radius };
}

/**
 * Adds a crisp vertical shut-line / panel-gap strip cleanly recessed against body side.
 */
function addSeamLine(parent, w, h, d, mat, x, y, z, rx = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.x = rx;
  parent.add(m);
  return m;
}

/**
 * Builds the complete Overlander 4×4 luxury off-road SUV and returns its adapter object.
 */
export function buildOverlanderVehicle({
  scene,
  spec,
  paintCtrl,
  chromeMat,
  darkChromeMat,
  trimMat,
  rubberMat,
  headlightLMat,
  headlightRMat,
  headlightMat,
  brakeLightMat,
  reverseLightMat,
}) {
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';

  // High ground clearance + tall commanding proportions
  const bodyRestY = 0.22;
  const body = new THREE.Group();
  body.position.y = bodyRestY;
  root.add(body);

  const paintMat = paintCtrl.mat;
  const grilleMeshMat = createGrilleMeshMaterial();
  const glassMat = createDarkWindowMaterial();
  const glassBaseColor = glassMat.color.clone();
  const tireMat = createBakedTireMaterial();

  // Matte/satin black multi-spoke rims by default (supports visual tuning upgrades cleanly)
  const defaultRimColor = 0x101318;
  const rimMat = new THREE.MeshLambertMaterial({
    color: new THREE.Color(defaultRimColor),
    emissive: new THREE.Color(defaultRimColor).multiplyScalar(0.32),
    emissiveIntensity: 0.45,
  });
  rimMat.userData.__isWheelRim = true;
  rimMat.name = 'baked_alloy_rim';

  const darkBarrelMat = new THREE.MeshBasicMaterial({ color: 0x101318 });
  const hubMat = createBakedTrimMaterial(0x15181e, 0.35);
  const rotorMat = createBakedChromeMaterial(0x96a0ae, 0.72);
  const caliperMat = createBakedTrimMaterial(0x9a2018, 0.42);
  const seamMat = new THREE.MeshBasicMaterial({ color: 0x0b0e13 });
  const fogLensMat = new THREE.MeshBasicMaterial({ color: 0xfff5db });
  const coilSpringMat = createBakedChromeMaterial(0x4d6b57, 0.70);
  const plateBgMat = createBakedTrimMaterial(0xd7dce2, 0.18);

  // Dimensions (World meters; inside `body`, y_local = y_world - 0.22)
  const W = 2.06;
  const L = 4.64;
  const wheelR = 0.515; // outer tread lug radius ~0.533
  const wheelW = 0.37;
  const trackX = 0.99;
  const frontZ = -1.44;
  const rearZ = 1.40;

  // ── 1. LADDER CHASSIS, UNDERBODY COMPONENTS & TALL SUSPENSION ──
  // Central underbody armor floor + dual steel frame rails
  addRoundedBox(body, W * 0.72, 0.14, L * 0.88, 0.04, rubberMat, 0, 0.35, 0, 0, 0, 0, 2);
  for (const sx of [-1, 1]) {
    addRoundedBox(body, 0.10, 0.14, L * 0.90, 0.025, darkChromeMat, sx * 0.44, 0.30, 0, 0, 0, 0, 1);
  }
  // Transfer case & exhaust muffler / tailpipe visible under chassis
  addRoundedBox(body, 0.36, 0.18, 0.54, 0.05, darkChromeMat, 0.06, 0.24, 0.12, 0, 0, 0, 2);
  const exhaustPipe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042, 0.045, 0.42, 10).rotateX(Math.PI / 2 - 0.12),
    darkChromeMat
  );
  exhaustPipe.position.set(-0.56, 0.30, 2.20);
  body.add(exhaustPipe);

  // Tall visible coilover shock struts + helical coil rings + control arms at all 4 corners
  const coilRingGeo = new THREE.TorusGeometry(0.062, 0.015, 6, 12).rotateX(Math.PI / 2);
  for (const [sx, sz] of [[-1, frontZ], [1, frontZ], [-1, rearZ], [1, rearZ]]) {
    const strutX = sx * 0.68;
    const strutTilt = -sx * 0.18;
    const damper = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.036, 0.54, 10),
      darkChromeMat
    );
    damper.position.set(strutX, 0.42, sz);
    damper.rotation.z = strutTilt;
    body.add(damper);

    for (let c = 0; c < 4; c++) {
      const ring = new THREE.Mesh(coilRingGeo, coilSpringMat);
      ring.position.set(strutX + sx * (0.018 * (c - 1.5)), 0.36 + c * 0.058, sz);
      ring.rotation.z = strutTilt;
      body.add(ring);
    }

    // Lower suspension control arm reaching from frame rail out toward hub
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.055, 0.10), darkChromeMat);
    arm.position.set(sx * 0.64, 0.25, sz);
    arm.rotation.z = -sx * 0.16;
    body.add(arm);
  }

  // ── 2. MAIN BOXY BODY SHELL (Long, Wide Rectangular Silhouette with Slightly Rounded Corners) ──
  // With bevelSize = 0.085, profile bounds expand by +/-0.085 -> exact outer shell spans:
  //   X in [-1.03, +1.03], Y in [0.42, 1.16], Z in [-2.24, +2.24]
  const mainBodyProfile = [
    [-2.155, 0.505, 0.10], // lower vertical front corner -> Z=-2.24, Y=0.42
    [-2.155, 1.03, 0.10],  // upper front fascia shoulder -> Z=-2.24, Y=1.115
    [-2.06, 1.075, 0.08],  // nose-to-bonnet slight bevel -> Y=1.16
    [-0.84, 1.075, 0.07],  // base of windscreen / cowl -> Y=1.16
    [2.08, 1.075, 0.08],   // long horizontal beltline -> Y=1.16
    [2.155, 1.01, 0.10],   // rear corner shoulder -> Z=+2.24
    [2.155, 0.505, 0.10],  // lower vertical rear corner -> Z=+2.24, Y=0.42
    [1.86, 0.50, 0.08],
    [-1.86, 0.50, 0.08],
  ];
  const mainHull = new THREE.Mesh(
    makeProfiledBodyGeo(mainBodyProfile, W, 0.085, 2, {
      minY: 0.40,
      maxY: 1.85,
      normalWeight: 0.34,
      heightWeight: 0.22,
    }),
    paintMat
  );
  body.add(mainHull);

  // Subtle horizontal shoulder swage beltline molding & lower-body protective cladding + side steps
  for (const sx of [-1, 1]) {
    // Protective rugged matte-black lower cladding (front bumper to front arch, mid rocker, rear arch to rear)
    addRoundedBox(body, 0.07, 0.18, 1.44, 0.025, trimMat, sx * (W * 0.495), 0.48, -0.02, 0, 0, 0, 2);
    addRoundedBox(body, 0.07, 0.18, 0.36, 0.025, trimMat, sx * (W * 0.495), 0.48, 2.02, 0, 0, 0, 2);
    addRoundedBox(body, 0.07, 0.18, 0.32, 0.025, trimMat, sx * (W * 0.495), 0.48, -2.06, 0, 0, 0, 2);

    // Heavy-duty black protective side steps jutting below the doors
    addRoundedBox(body, 0.24, 0.065, 1.66, 0.025, trimMat, sx * (W * 0.525), 0.33, -0.02, 0, 0, 0, 2);
    addRoundedBox(body, 0.16, 0.022, 1.50, 0.01, darkChromeMat, sx * (W * 0.545), 0.365, -0.02, 0, 0, 0, 1);

    // Crisp matte-black side rub strip along mid door height
    addRoundedBox(body, 0.038, 0.052, 3.82, 0.012, trimMat, sx * (W * 0.503), 0.72, 0.00, 0, 0, 0, 2);

    // 4 Rectangular Door Panel Gaps / Sharp Shut Lines (fender seam, front-to-rear B-seam, rear door trailing seam, sills)
    addSeamLine(body, 0.024, 0.62, 0.018, seamMat, sx * (W * 0.501), 0.83, -0.82); // A-pillar / front door shut line
    addSeamLine(body, 0.024, 0.62, 0.018, seamMat, sx * (W * 0.501), 0.83, 0.08);  // B-pillar front/rear door seam
    addSeamLine(body, 0.024, 0.62, 0.018, seamMat, sx * (W * 0.501), 0.83, 1.02);  // Rear door trailing seam
    addSeamLine(body, 0.022, 0.016, 1.84, seamMat, sx * (W * 0.501), 0.56, 0.10);  // Door bottom shut line

    // Black rugged horizontal grab door handles (front & rear doors on both sides)
    addRoundedBox(body, 0.058, 0.052, 0.21, 0.02, trimMat, sx * (W * 0.514), 1.03, -0.07, 0, 0, 0, 2);
    addRoundedBox(body, 0.058, 0.052, 0.21, 0.02, trimMat, sx * (W * 0.514), 1.03, 0.86, 0, 0, 0, 2);
  }

  // Wide muscular semicircular wheel arches with thick black plastic extensions
  // Centered around wheel axis y_local = 0.315, giving ~9cm clear off-road suspension gap!
  const archGeo = makeFenderArchGeo(0.615, 0.775, 0.27, Math.PI * 0.96, 0.036);
  for (const [sx, sz] of [[-1, frontZ], [1, frontZ], [-1, rearZ], [1, rearZ]]) {
    const arch = new THREE.Mesh(archGeo, trimMat);
    arch.position.set(sx * (W * 0.498), 0.315, sz);
    body.add(arch);
  }

  // ── 3. BONNET (Wide Flat, Gently Rounded Outer Edges, Raised Side Sections, Downward Nose Curve) ──
  const hoodPivot = new THREE.Group();
  hoodPivot.position.set(0, 1.15, -0.84);
  body.add(hoodPivot);

  const hoodUvOpts = { minY: -0.55, maxY: 0.68, normalWeight: 0.30, heightWeight: 0.20 };
  const hoodMesh = addCarRoundedBox(hoodPivot, W * 0.955, 0.13, 1.34, 0.06, paintMat, 0, 0.02, -0.67, 0.045, 0, 0, 2, hoodUvOpts);
  // Subtle rounded nose brow sloping softly toward the top of the front grille
  addCarRoundedBox(hoodPivot, W * 0.93, 0.10, 0.22, 0.048, paintMat, 0, -0.015, -1.29, 0.22, 0, 0, 2, hoodUvOpts);
  // Slightly raised sections along both outer sides of the bonnet + dark side intake louvers
  for (const sx of [-1, 1]) {
    addCarRoundedBox(hoodPivot, 0.34, 0.065, 1.12, 0.03, paintMat, sx * 0.74, 0.085, -0.66, 0.045, 0, 0, 2, hoodUvOpts);
    addRoundedBox(hoodPivot, 0.16, 0.022, 0.28, 0.008, trimMat, sx * 0.76, 0.122, -0.34, 0.045, 0, 0, 1);
  }

  // ── 4. TALL BOXY CABIN, WINDSCREEN, 4 DOORS' FRAMES, QUARTER WINDOWS, ROOF & MIRRORS ──
  // Structural green upper greenhouse pillars + window frames framing genuine recessed tinted windows
  // Front windscreen frame (tilted slightly back ~16 deg from vertical)
  const wsTilt = 0.24;
  const cabUvOpts = { minY: 0.42, maxY: 2.38, normalWeight: 0.32, heightWeight: 0.20 };
  const cabinMesh = addRoundedBox(body, W * 0.85, 0.68, 0.06, 0.02, glassMat, 0, 1.51, -0.74, -wsTilt, 0, 0, 2);
  // Thick black windscreen perimeter gasket/border
  addRoundedBox(body, W * 0.91, 0.055, 0.07, 0.02, trimMat, 0, 1.83, -0.66, -wsTilt, 0, 0, 1);
  addRoundedBox(body, W * 0.91, 0.055, 0.07, 0.02, trimMat, 0, 1.19, -0.82, -wsTilt, 0, 0, 1);
  // Twin windshield wiper blades
  addRoundedBox(body, 0.62, 0.024, 0.028, 0.008, trimMat, -0.36, 1.24, -0.83, -wsTilt, 0, 0.06, 1);
  addRoundedBox(body, 0.62, 0.024, 0.028, 0.008, trimMat, 0.36, 1.24, -0.83, -wsTilt, 0, 0.06, 1);

  // Structural green pillars & thick black window surrounds along left & right cabin sides
  const cabUpperW = W * 0.94;
  for (const sx of [-1, 1]) {
    const sideX = sx * (cabUpperW * 0.5 - 0.045);
    const frameX = sx * (cabUpperW * 0.5 - 0.025);
    const glassX = sx * (cabUpperW * 0.5 - 0.055);

    // Painted A, C, D pillars + black B-pillar & upper header
    addCarRoundedBox(body, 0.11, 0.72, 0.12, 0.03, paintMat, sideX, 1.52, -0.74, -wsTilt, 0, 0, 2, cabUvOpts); // A-pillar
    addRoundedBox(body, 0.095, 0.68, 0.14, 0.02, trimMat, frameX, 1.51, 0.08, 0, 0, 0, 1);                 // B-pillar
    addCarRoundedBox(body, 0.11, 0.68, 0.14, 0.025, paintMat, sideX, 1.51, 1.04, 0, 0, 0, 2, cabUvOpts);    // C-pillar
    addCarRoundedBox(body, 0.11, 0.68, 0.18, 0.03, paintMat, sideX, 1.51, 2.08, 0.06, 0, 0, 2, cabUvOpts);  // D-pillar
    addCarRoundedBox(body, 0.11, 0.10, 2.74, 0.03, paintMat, sideX, 1.83, 0.78, 0, 0, 0, 2, cabUvOpts);     // Side roof rail header

    // Thick black outer window frame bars (tucked neatly behind A-pillar for seamless roofline)
    addRoundedBox(body, 0.045, 0.045, 2.60, 0.01, trimMat, frameX, 1.77, 0.78, 0, 0, 0, 1);
    addRoundedBox(body, 0.045, 0.055, 2.76, 0.012, trimMat, frameX, 1.19, 0.71, 0, 0, 0, 1);

    // 3 Distinct Dark Tinted Side Windows (straight edges + softly rounded corners):
    //   1) Front door window (-0.64 to -0.02)
    //   2) Rear door window (0.18 to 0.94)
    //   3) Smaller rear quarter window (1.14 to 1.94)
    addRoundedBox(body, 0.05, 0.52, 0.64, 0.05, glassMat, glassX, 1.48, -0.32, 0, 0, 0, 2);
    addRoundedBox(body, 0.05, 0.52, 0.78, 0.05, glassMat, glassX, 1.48, 0.56, 0, 0, 0, 2);
    addRoundedBox(body, 0.05, 0.50, 0.80, 0.05, glassMat, glassX, 1.48, 1.55, 0, 0, 0, 2);
    // Vertical black mullion bars framing quarter window cleanly
    addRoundedBox(body, 0.045, 0.56, 0.055, 0.01, trimMat, frameX, 1.48, 1.12, 0, 0, 0, 1);
    addRoundedBox(body, 0.045, 0.56, 0.055, 0.01, trimMat, frameX, 1.48, 1.98, 0, 0, 0, 1);

    // Large Rectangular Side Mirrors with Rounded Corners & Matte-Black Housings
    addRoundedBox(body, 0.14, 0.055, 0.08, 0.02, trimMat, sx * (W * 0.50), 1.24, -0.60, 0, 0, 0, 2);
    addRoundedBox(body, 0.22, 0.20, 0.13, 0.042, trimMat, sx * (W * 0.585), 1.30, -0.62, 0, 0, 0, 2);
    addRoundedBox(body, 0.16, 0.15, 0.03, 0.02, darkChromeMat, sx * (W * 0.59), 1.30, -0.565, 0, 0, 0, 1);
  }

  // Flat Slightly Overhanging Roof with Gently Curved Edges, Rounded Corners & Subtle Roof Rails
  const roofMesh = addCarRoundedBox(body, W * 0.96, 0.13, 2.94, 0.062, paintMat, 0, 1.90, 0.77, 0, 0, 0, 2, {
    minY: 0.40,
    maxY: 2.38,
    normalWeight: 0.30,
    heightWeight: 0.20,
  });
  // Subtle black drip-gutter rim hugging overhanging roof edge + twin low-profile roof rails
  addRoundedBox(body, W * 0.965, 0.032, 2.95, 0.025, trimMat, 0, 1.845, 0.77, 0, 0, 0, 1);
  for (const sx of [-1, 1]) {
    addRoundedBox(body, 0.055, 0.052, 2.42, 0.022, trimMat, sx * (W * 0.39), 2.005, 0.79, 0, 0, 0, 2);
    for (const sz of [-0.26, 0.79, 1.84]) {
      addRoundedBox(body, 0.048, 0.048, 0.10, 0.015, trimMat, sx * (W * 0.39), 1.97, sz, 0, 0, 0, 1);
    }
  }

  // ── 5. NEARLY VERTICAL FRONT FACE: BLACK MESH GRILLE, LARGE CIRCULAR LED HEADLIGHTS & RUGGED BUMPER ──
  // Matte-black front grille surround housing spanning across front nose (mainHull ends at Z=-2.24)
  addRoundedBox(body, W * 0.92, 0.42, 0.10, 0.045, trimMat, 0, 0.89, -2.23, 0, 0, 0, 2);

  // Center wide rectangular black grille with mesh canvas texture + crisp recessed perimeter frame
  addRoundedBox(body, 1.06, 0.36, 0.08, 0.035, trimMat, 0, 0.89, -2.25, 0, 0, 0, 2);
  const grilleFace = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 0.29), grilleMeshMat);
  grilleFace.rotation.y = Math.PI; // face -Z
  grilleFace.position.set(0, 0.89, -2.293);
  body.add(grilleFace);
  // Subtle horizontal matte-black slats inside grille (3 clean bars, zero brand emblem)
  for (const oy of [-0.075, 0.0, 0.075]) {
    addRoundedBox(body, 0.96, 0.022, 0.026, 0.008, trimMat, 0, 0.89 + oy, -2.288, 0, 0, 0, 1);
  }

  // Symmetrical Large Circular LED Headlights (rounded outer housing + dark inner ring + central circular LEDs)
  const buildCircularHeadlight = (sx, mat) => {
    const hx = sx * 0.72;
    const hy = 0.90;
    const hz = -2.26;

    // Rounded outer square-chamfered dark pod housing
    addRoundedBox(body, 0.34, 0.34, 0.08, 0.075, trimMat, hx, hy, hz + 0.015, 0, 0, 0, 2);

    // Outer circular satin bezel ring
    const outerRing = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.022, 10, 26), darkChromeMat);
    outerRing.position.set(hx, hy, hz - 0.03);
    body.add(outerRing);

    // Dark recessed inner barrel ring
    const innerRing = new THREE.Mesh(new THREE.TorusGeometry(0.122, 0.018, 8, 24), seamMat);
    innerRing.position.set(hx, hy, hz - 0.026);
    body.add(innerRing);

    // Glowing circular LED projector + halo lens (facing -Z)
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.125, 24), mat);
    lens.rotation.y = Math.PI;
    lens.position.set(hx, hy, hz - 0.032);
    body.add(lens);

    // Smaller crisp inner projector bezel
    const centerRing = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.010, 8, 18), darkChromeMat);
    centerRing.position.set(hx, hy, hz - 0.038);
    body.add(centerRing);

    return lens;
  };
  const hlL = buildCircularHeadlight(-1, headlightLMat);
  const hlR = buildCircularHeadlight(1, headlightRMat);

  // Thick Rugged Black Front Bumper + Lower Air Intake + Fog Lights + Metal Underbody Skid Plate
  const baseFrontBumperPos = new THREE.Vector3(0, 0.44, -2.30);
  const frontBumperPivot = new THREE.Group();
  frontBumperPivot.position.copy(baseFrontBumperPos);
  body.add(frontBumperPivot);

  const frontBumperMesh = addRoundedBox(frontBumperPivot, W * 1.045, 0.28, 0.30, 0.095, trimMat, 0, 0, -0.02, 0, 0, 0, 2);
  // Wide recessed lower air intake + grille mesh bars
  addRoundedBox(frontBumperPivot, 1.10, 0.14, 0.10, 0.03, seamMat, 0, -0.02, -0.135, 0, 0, 0, 1);
  for (const ox of [-0.30, 0.0, 0.30]) {
    addRoundedBox(frontBumperPivot, 0.03, 0.13, 0.04, 0.01, trimMat, ox, -0.02, -0.165, 0, 0, 0, 1);
  }
  addRoundedBox(frontBumperPivot, 1.06, 0.024, 0.04, 0.01, trimMat, 0, -0.02, -0.165, 0, 0, 0, 1);

  // Integrated circular fog lights + front recovery shackles
  for (const sx of [-1, 1]) {
    const fogRing = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.012, 8, 16), darkChromeMat);
    fogRing.position.set(sx * 0.78, 0.01, -0.172);
    frontBumperPivot.add(fogRing);

    const fogDisc = new THREE.Mesh(new THREE.CircleGeometry(0.048, 14), fogLensMat);
    fogDisc.rotation.y = Math.PI;
    fogDisc.position.set(sx * 0.78, 0.01, -0.175);
    frontBumperPivot.add(fogDisc);

    // Subtle matte recovery point
    addRoundedBox(frontBumperPivot, 0.055, 0.07, 0.09, 0.02, darkChromeMat, sx * 0.44, -0.12, -0.14, 0, 0, 0, 1);
  }

  // Brushed metallic silver underbody skid plate sweeping up beneath front bumper
  addRoundedBox(frontBumperPivot, 1.18, 0.22, 0.22, 0.045, chromeMat, 0, -0.13, -0.03, 0.42, 0, 0, 2);

  // ── 6. NEARLY VERTICAL REAR: RECTANGULAR WINDOW, VERTICAL TAILLIGHTS, HINGES, HANDLE, PLATE & SPARE ──
  // Rear tailgate frame + large rectangular rear window with rounded black trim (mainHull rear ends at +2.24)
  addRoundedBox(body, W * 0.74, 0.56, 0.08, 0.04, trimMat, 0, 1.48, 2.20, 0.05, 0, 0, 2);
  addRoundedBox(body, W * 0.68, 0.47, 0.07, 0.04, glassMat, 0, 1.48, 2.22, 0.05, 0, 0, 2);
  // Subtle rear wiper
  addRoundedBox(body, 0.36, 0.024, 0.025, 0.008, trimMat, 0.08, 1.28, 2.265, 0, 0, -0.08, 1);
  // High-mount third LED brake lamp under rear roof overhang
  addRoundedBox(body, 0.38, 0.042, 0.05, 0.015, brakeLightMat, 0, 1.84, 2.21, 0, 0, 0, 1);

  // Tailgate panel seam framing the side-hinged rear cargo door
  addSeamLine(body, 0.018, 0.62, 0.018, seamMat, -0.68, 0.85, 2.255);
  addSeamLine(body, 0.018, 0.62, 0.018, seamMat, 0.68, 0.85, 2.255);

  // Visible heavy-duty rear-door hinges on right edge + matte-black rear door handle on left
  for (const hy of [0.71, 1.01]) {
    addRoundedBox(body, 0.12, 0.065, 0.06, 0.02, trimMat, 0.67, hy, 2.265, 0, 0, 0, 1);
  }
  addRoundedBox(body, 0.16, 0.055, 0.065, 0.02, trimMat, -0.54, 0.87, 2.265, 0, 0, 0, 2);

  // Registration plate recess area + clean metallic blank plate frame
  addRoundedBox(body, 0.44, 0.20, 0.04, 0.02, trimMat, -0.54, 0.67, 2.255, 0, 0, 0, 1);
  addRoundedBox(body, 0.38, 0.14, 0.025, 0.012, plateBgMat, -0.54, 0.67, 2.275, 0, 0, 0, 1);

  // Two vertically arranged rectangular LED tail lights with rounded corners
  for (const sx of [-1, 1]) {
    const tx = sx * (W * 0.425);
    addRoundedBox(body, 0.18, 0.42, 0.085, 0.045, trimMat, tx, 0.86, 2.23, 0, 0, 0, 2);
    // Upper & lower stacked vertical LED blocks inside bezel
    addRoundedBox(body, 0.11, 0.14, 0.06, 0.03, brakeLightMat, tx, 0.955, 2.262, 0, 0, 0, 2);
    addRoundedBox(body, 0.11, 0.12, 0.06, 0.03, brakeLightMat, tx, 0.805, 2.262, 0, 0, 0, 2);
    addRoundedBox(body, 0.095, 0.052, 0.055, 0.018, reverseLightMat, tx, 0.705, 2.262, 0, 0, 0, 1);
  }

  // Thick matte-black rear bumper + silver skid insert + rear fog reflectors
  const rearBumperMesh = addRoundedBox(body, W * 1.04, 0.27, 0.28, 0.095, trimMat, 0, 0.45, 2.28, 0, 0, 0, 2);
  addRoundedBox(body, 1.24, 0.14, 0.14, 0.04, darkChromeMat, 0, 0.35, 2.35, 0, 0, 0, 2);
  for (const sx of [-1, 1]) {
    addRoundedBox(body, 0.18, 0.045, 0.04, 0.015, brakeLightMat, sx * 0.74, 0.46, 2.41, 0, 0, 0, 1);
  }

  // Full-Size Spare Wheel mounted centrally on the rear door
  const spareGroup = new THREE.Group();
  const baseSparePos = new THREE.Vector3(0, 0.95, 2.43);
  spareGroup.position.copy(baseSparePos);
  body.add(spareGroup);
  // Central spare carrier bracket + wheel
  addRoundedBox(spareGroup, 0.28, 0.28, 0.18, 0.04, trimMat, 0, 0, -0.09, 0, 0, 0, 1);
  const spareWheel = buildOffroadWheel({
    radius: wheelR * 0.92,
    width: wheelW * 0.86,
    tireMat,
    rimMat,
    darkBarrelMat,
    chromeMat,
    hubMat,
    rotorMat,
    caliperMat,
    rearSpare: true,
  });
  spareGroup.add(spareWheel);

  // Subtle black roof-fender whip / low-profile shark-fin antenna
  const antennaPivot = new THREE.Group();
  antennaPivot.position.set(0, 1.98, 1.72);
  body.add(antennaPivot);
  addRoundedBox(antennaPivot, 0.075, 0.11, 0.20, 0.03, trimMat, 0, 0.04, 0, -0.22, 0, 0, 2);

  // ── 7. FOUR OVERSIZED OFF-ROAD WHEELS & SOLID AXLES ──
  const wheelBaseY = wheelR + 0.018;
  const wheelMounts = {
    FL: { x: -trackX, y: wheelBaseY, z: frontZ, radius: wheelR, front: true },
    FR: { x: trackX, y: wheelBaseY, z: frontZ, radius: wheelR, front: true },
    RL: { x: -trackX, y: wheelBaseY, z: rearZ, radius: wheelR, front: false },
    RR: { x: trackX, y: wheelBaseY, z: rearZ, radius: wheelR, front: false },
  };
  const wheels = {};
  for (const key of ['FL', 'FR', 'RL', 'RR']) {
    const wm = wheelMounts[key];
    const w = buildOffroadWheel({
      radius: wheelR,
      width: wheelW,
      tireMat,
      rimMat,
      darkBarrelMat,
      chromeMat,
      hubMat,
      rotorMat,
      caliperMat,
      rearSpare: false,
    });
    w.mount.position.set(wm.x, wm.y, wm.z);
    root.add(w.mount);
    wheels[key] = w;
  }

  // Front & rear live axles + differential housings
  const axleGeo = new THREE.CylinderGeometry(0.058, 0.058, trackX * 1.96, 10).rotateZ(Math.PI / 2);
  applyBakedCarUVs(axleGeo);
  const frontAxle = new THREE.Mesh(axleGeo, darkChromeMat);
  frontAxle.position.set(0, wheelR, frontZ);
  const frontDiff = new THREE.Mesh(new THREE.SphereGeometry(0.135, 10, 8), darkChromeMat);
  frontDiff.position.set(-0.18, 0, 0);
  frontAxle.add(frontDiff);
  root.add(frontAxle);

  const rearAxle = new THREE.Mesh(axleGeo, darkChromeMat);
  rearAxle.position.set(0, wheelR, rearZ);
  const rearDiff = new THREE.Mesh(new THREE.SphereGeometry(0.145, 10, 8), darkChromeMat);
  rearDiff.position.set(0.16, 0, 0);
  rearAxle.add(rearDiff);
  root.add(rearAxle);

  scene.add(root);

  const cargoGroup = new THREE.Group();
  body.add(cargoGroup);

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

  // Batch static sub-meshes per material while preserving breakable/animated parts
  const protectedParts = new Set([frontBumperMesh, rearBumperMesh, hoodMesh, roofMesh, hlL, hlR, cabinMesh]);
  batchDirectMeshesByMaterial(body, protectedParts);
  batchDirectMeshesByMaterial(hoodPivot, protectedParts);
  batchDirectMeshesByMaterial(frontBumperPivot, protectedParts);
  batchDirectMeshesByMaterial(spareGroup);

  const api = {
    id: spec.id,
    root,
    body,
    bodyRestY,
    liftOffsetY: 0,
    obbHalfW: spec.obbHalfW !== undefined ? spec.obbHalfW : W * 0.54,
    obbHalfL: spec.obbHalfL !== undefined ? spec.obbHalfL : L * 0.50,
    groundClearance: spec.groundClearance !== undefined ? spec.groundClearance : 0.60,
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
    defaultRimColor,
    baseColorHex: spec.defaultColor,
    headlightLMat,
    headlightRMat,
    headlightMat,
    brakeLightMat,
    reverseLightMat,
    setCrackStage(stage = 0) {
      const s = Math.max(0, Math.min(3, stage | 0));
      glassMat.opacity = Math.min(0.96, 0.90 + s * 0.02);
      glassMat.color.copy(glassBaseColor).lerp(new THREE.Color(0xd2dde6), s * 0.25);
    },
    setDamageTint(sc = 1) {
      paintCtrl.setDamageTint(sc);
    },
    setPaintColor(hex) {
      api.baseColorHex = hex;
      paintCtrl.setColor(hex);
    },
    setEnvironmentState() {
      // One-time baked studio shine stays constant in every scene
    },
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
