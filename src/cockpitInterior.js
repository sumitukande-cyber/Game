/**
 * Detailed 3D Off-Road Cockpit Interior (Left-Hand Drive).
 *
 * Supports:
 *  - Procedural off-road buggy/4x4 rally cockpit (Jeep, Pickup, Off-Road Buggy)
 *  - Dedicated GLB Flagship SUV luxury cockpit (`suv-cockpit.glb`) with live animated
 *    steering wheel, live instrument cluster readout, live center off-road GPS screen,
 *    gear shifter kinematics, and rain wipers.
 *
 * Mounted directly inside `car.body` so it inherits every suspension bounce, pitch, roll,
 * and full 360° flip/tumble from the rigid-body vehicle physics solver.
 *
 * Coordinate convention:
 *  - Forward: -Z
 *  - Driver side (LHD): -X
 *  - Up: +Y
 */
import * as THREE from 'three';

const VEHICLE_COCKPIT_CAL = {
  jeep: {
    localEye: { x: -0.35, y: 1.24, z: 0.82 },
    pitchOffset: -0.14,
    offset: { x: 0, y: 0.36, z: -0.34 },
    scale: 1.0,
    paintHex: 0xc74a14,
    cageHex: 0x2a2d30,
  },
  pickup: {
    localEye: { x: -0.35, y: 1.24, z: 0.82 },
    pitchOffset: -0.14,
    offset: { x: 0, y: 0.34, z: -0.30 },
    scale: 1.02,
    paintHex: 0x274159,
    cageHex: 0x232629,
  },
  flagship: {
    // 1:1 aligned to suv-gloss-black.glb cabin coordinates (scale 1.20x, offset 0)
    localEye: { x: -0.40, y: 1.56, z: 0.06 },
    pitchOffset: -0.16,
    offset: { x: 0, y: 0, z: 0 },
    scale: 1.20,
    paintHex: 0x050608,
    cageHex: 0x1b1e24,
  },
  buggy: {
    // Dedicated tubular Baja/Dakar Off-Road Buggy cockpit matching cobalt blue offroad_buggy.glb
    localEye: { x: -0.34, y: 1.24, z: 0.90 },
    pitchOffset: -0.15,
    offset: { x: 0, y: 0.24, z: -0.26 },
    scale: 0.98,
    paintHex: 0x1e4ea8,
    cageHex: 0x262a30,
  },
  overlander: {
    // Tall luxury expedition SUV cockpit aligned behind Overlander boxy windscreen
    localEye: { x: -0.38, y: 1.32, z: 0.86 },
    pitchOffset: -0.15,
    offset: { x: 0, y: 0.34, z: -0.32 },
    scale: 1.06,
    paintHex: 0x1b4332,
    cageHex: 0x1c2026,
  },
  monarch: {
    // Balanced luxury 4x4 cockpit aligned inside Monarch SUV greenhouse
    localEye: { x: -0.36, y: 1.30, z: 0.74 },
    pitchOffset: -0.15,
    offset: { x: 0, y: 0.32, z: -0.28 },
    scale: 1.03,
    paintHex: 0x465242,
    cageHex: 0x1c2026,
  },
};

function getCockpitCalibration(vehicleId = 'jeep') {
  const c = VEHICLE_COCKPIT_CAL[vehicleId] || VEHICLE_COCKPIT_CAL.jeep;
  return {
    ...c,
    eye: {
      x: c.offset.x + c.localEye.x * c.scale,
      y: c.offset.y + c.localEye.y * c.scale,
      z: c.offset.z + c.localEye.z * c.scale,
    },
    look: {
      x: c.offset.x + c.localEye.x * c.scale,
      y: c.offset.y + (c.localEye.y - 0.14) * c.scale,
      z: c.offset.z - 12.0,
    },
  };
}

function makeCanvasTex(w, h, draw, aniso = 4) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.encoding = THREE.sRGBEncoding;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

function makeNoiseTex(base, v, rep) {
  const t = makeCanvasTex(
    256,
    256,
    (g) => {
      for (let x = 0; x < 256; x += 2) {
        for (let y = 0; y < 256; y += 2) {
          const n = Math.min(255, Math.max(0, Math.round(base + Math.random() * v)));
          g.fillStyle = `rgb(${n},${n},${n})`;
          g.fillRect(x, y, 2, 2);
        }
      }
    },
    2
  );
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rep, rep);
  return t;
}

function makeCarbonTex() {
  const t = makeCanvasTex(
    256,
    256,
    (g) => {
      for (let x = 0; x < 16; x++) {
        for (let y = 0; y < 16; y++) {
          const a = (x + y) % 4 < 2;
          const l = g.createLinearGradient(x * 16, y * 16, x * 16 + (a ? 16 : 0), y * 16 + (a ? 0 : 16));
          l.addColorStop(0, '#141618');
          l.addColorStop(0.5, '#54585e');
          l.addColorStop(1, '#141618');
          g.fillStyle = l;
          g.fillRect(x * 16, y * 16, 16, 16);
        }
      }
    },
    4
  );
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(4, 2);
  return t;
}

export function createCockpitInterior() {
  const root = new THREE.Group();
  root.name = 'cockpitInterior';
  root.visible = false;

  const procGroup = new THREE.Group();
  procGroup.name = 'proceduralCockpitRig';
  root.add(procGroup);

  const flagshipRig = new THREE.Group();
  flagshipRig.name = 'flagshipLuxuryCockpitRig';
  flagshipRig.visible = false;
  root.add(flagshipRig);

  const buggyRig = new THREE.Group();
  buggyRig.name = 'buggyCockpitRig';
  buggyRig.visible = false;
  root.add(buggyRig);

  const grain = makeNoiseTex(95, 118, 3);
  const carbonTex = makeCarbonTex();

  const M = {
    carbon: new THREE.MeshPhysicalMaterial({
      map: carbonTex,
      roughness: 0.42,
      clearcoat: 0.6,
      clearcoatRoughness: 0.24,
      envMapIntensity: 0.68,
    }),
    leather: new THREE.MeshStandardMaterial({
      color: 0x1a1714,
      roughness: 0.74,
      bumpMap: grain,
      bumpScale: 0.004,
      envMapIntensity: 0.42,
    }),
    metal: new THREE.MeshStandardMaterial({
      color: 0xa4acb5,
      metalness: 0.85,
      roughness: 0.36,
      roughnessMap: grain,
      envMapIntensity: 0.65,
    }),
    steel: new THREE.MeshStandardMaterial({
      color: 0x26292d,
      metalness: 0.55,
      roughness: 0.62,
      envMapIntensity: 0.42,
    }),
    red: new THREE.MeshStandardMaterial({
      color: 0xb4241a,
      roughness: 0.38,
      envMapIntensity: 0.9,
    }),
    stitch: new THREE.MeshStandardMaterial({
      color: 0xe8a82e,
      roughness: 0.76,
      emissive: 0x3a2404,
      emissiveIntensity: 0.25,
    }),
    paint: new THREE.MeshPhysicalMaterial({
      color: 0x123c32,
      metalness: 0.45,
      roughness: 0.36,
      clearcoat: 1.0,
      clearcoatRoughness: 0.14,
      envMapIntensity: 1.1,
    }),
    rubber: new THREE.MeshStandardMaterial({
      color: 0x181818,
      roughness: 0.85,
    }),
  };

  function add(geo, m, x = 0, y = 0, z = 0, p = procGroup) {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.castShadow = false;
    o.receiveShadow = false;
    p.add(o);
    return o;
  }

  function slab(w, h, d, r, m, x, y, z, p = procGroup) {
    const s = new THREE.Shape();
    const a = Math.max(0.001, w / 2 - r);
    const b = Math.max(0.001, h / 2 - r);
    s.absarc(a, b, r, 0, Math.PI / 2);
    s.absarc(-a, b, r, Math.PI / 2, Math.PI);
    s.absarc(-a, -b, r, Math.PI, Math.PI * 1.5);
    s.absarc(a, -b, r, Math.PI * 1.5, Math.PI * 2);
    const g = new THREE.ExtrudeGeometry(s, {
      depth: d,
      bevelEnabled: true,
      bevelSize: 0.012,
      bevelThickness: 0.012,
      bevelSegments: 2,
      curveSegments: 8,
    });
    g.translate(0, 0, -d / 2);
    return add(g, m, x, y, z, p);
  }

  function tube(pts, r, m, p = procGroup) {
    const curve = new THREE.CatmullRomCurve3(
      pts.map((a) => new THREE.Vector3(a[0], a[1], a[2])),
      false,
      'catmullrom',
      0.1
    );
    return add(new THREE.TubeGeometry(curve, 36, r, 10, false), m, 0, 0, 0, p);
  }

  // ── 1. Dashboard: leather cowl, carbon fascia, binnacle hood, vents & bolts ──
  slab(1.70, 0.30, 0.22, 0.06, M.leather, 0, 0.82, -0.12);
  slab(1.62, 0.17, 0.02, 0.04, M.carbon, 0, 0.80, 0.005);
  slab(0.56, 0.09, 0.24, 0.04, M.leather, -0.35, 1.00, -0.10);
  add(new THREE.BoxGeometry(1.72, 0.56, 0.12), M.leather, 0, 0.46, -0.18);

  for (const x of [-0.78, -0.08, 0.78]) {
    add(new THREE.TorusGeometry(0.045, 0.012, 8, 24), M.metal, x, 0.86, 0.035);
    for (let i = -2; i < 3; i++) {
      add(new THREE.BoxGeometry(0.075, 0.006, 0.012), M.steel, x, 0.86 + i * 0.014, 0.03);
    }
  }
  for (const x of [-0.66, -0.04, 0.66]) {
    for (const y of [-0.07, 0.07]) {
      add(new THREE.SphereGeometry(0.007, 8, 6), M.metal, x, 0.80 + y, 0.03);
    }
  }

  // ── 2. Live 1024x384 Twin-Dial Instrument Cluster (km/h 0–230, rpm 0–8k, gear & odo) ──
  const panelCanvas = document.createElement('canvas');
  panelCanvas.width = 1024;
  panelCanvas.height = 384;
  const pg = panelCanvas.getContext('2d');
  const panelTex = new THREE.CanvasTexture(panelCanvas);
  panelTex.encoding = THREE.sRGBEncoding;
  panelTex.anisotropy = 4;
  const panelMat = new THREE.MeshBasicMaterial({
    map: panelTex,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  add(new THREE.PlaneGeometry(0.46, 0.172), panelMat, -0.35, 0.925, 0.04);

  function drawDial(cx, val, max, name, redFrac, unitTxt) {
    pg.save();
    pg.translate(cx, 192);
    pg.fillStyle = '#07090a';
    pg.beginPath();
    pg.arc(0, 0, 176, 0, Math.PI * 2);
    pg.fill();
    pg.lineWidth = 10;
    pg.strokeStyle = '#c2c7cc';
    pg.stroke();

    pg.textAlign = 'center';
    pg.textBaseline = 'middle';
    const totalTicks = max > 50 ? 46 : 40;
    pg.font = 'bold 24px system-ui, sans-serif';
    for (let i = 0; i <= totalTicks; i++) {
      const f = i / totalTicks;
      const a = 2.36 + f * 4.71;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const isMajor = max > 50 ? i % 4 === 0 : i % 5 === 0;
      pg.strokeStyle = f >= redFrac ? '#ff3b2f' : '#eef1f4';
      pg.lineWidth = isMajor ? 7 : 3;
      pg.beginPath();
      pg.moveTo(c * (isMajor ? 136 : 149), s * (isMajor ? 136 : 149));
      pg.lineTo(c * 163, s * 163);
      pg.stroke();
      if (isMajor) {
        const lbl = max > 50 ? Math.round((max * i) / totalTicks / 10) * 10 : Math.round((max * i) / totalTicks);
        pg.fillStyle = f >= redFrac ? '#ff695e' : '#eef1f4';
        pg.fillText(String(lbl), c * 108, s * 108);
      }
    }

    pg.fillStyle = '#ffd670';
    pg.font = '800 32px system-ui, sans-serif';
    pg.fillText(unitTxt, 0, 56);
    pg.fillStyle = '#b9c2c9';
    pg.font = 'bold 22px system-ui, sans-serif';
    pg.fillText(name, 0, 96);

    const clamped = Math.max(0, Math.min(max, val));
    pg.rotate(2.36 + (clamped / max) * 4.71);
    pg.fillStyle = '#ff6a1f';
    pg.beginPath();
    pg.moveTo(-26, -8);
    pg.lineTo(146, -2.5);
    pg.lineTo(146, 2.5);
    pg.lineTo(-26, 8);
    pg.closePath();
    pg.fill();
    pg.fillStyle = '#d4d8dd';
    pg.beginPath();
    pg.arc(0, 0, 19, 0, Math.PI * 2);
    pg.fill();
    pg.fillStyle = '#181a1c';
    pg.beginPath();
    pg.arc(0, 0, 9, 0, Math.PI * 2);
    pg.fill();
    pg.restore();
  }

  function renderPanel(kmh, rpmK, gearTxt, odoKm, tripKm, dmg) {
    pg.clearRect(0, 0, 1024, 384);
    pg.fillStyle = '#0c0e10';
    pg.fillRect(0, 0, 1024, 384);

    drawDial(236, kmh, 230, 'km/h', 0.85, String(Math.round(kmh)));
    drawDial(788, rpmK, 8.0, 'x1000 rpm', 0.80, rpmK.toFixed(1));

    pg.fillStyle = '#121518';
    pg.fillRect(436, 56, 152, 272);
    pg.strokeStyle = dmg >= 0.6 ? '#ff4a3d' : '#f2b92e';
    pg.lineWidth = 4;
    pg.strokeRect(436, 56, 152, 272);

    pg.textAlign = 'center';
    pg.textBaseline = 'middle';
    pg.fillStyle = '#9aa6b2';
    pg.font = 'bold 20px system-ui, sans-serif';
    pg.fillText('GEAR', 512, 92);

    pg.fillStyle = '#ffd878';
    pg.font = '900 92px system-ui, sans-serif';
    pg.fillText(gearTxt, 512, 166);

    pg.fillStyle = '#8d99a6';
    pg.font = 'bold 18px system-ui, sans-serif';
    pg.fillText('ODO', 512, 234);
    pg.fillStyle = '#e7edf2';
    pg.font = 'bold 22px monospace';
    pg.fillText(odoKm.toFixed(1).padStart(7, '0'), 512, 260);
    pg.fillStyle = '#8d99a6';
    pg.font = 'bold 16px monospace';
    pg.fillText(`TRIP ${tripKm.toFixed(2)}`, 512, 294);

    panelTex.needsUpdate = true;
  }

  // ── 3. Live 512x320 Center Off-Road GPS / Route Screen ──
  const mapCanvas = document.createElement('canvas');
  mapCanvas.width = 512;
  mapCanvas.height = 320;
  const mg = mapCanvas.getContext('2d');
  const mapTex = new THREE.CanvasTexture(mapCanvas);
  mapTex.encoding = THREE.sRGBEncoding;
  mapTex.anisotropy = 4;
  const mapMat = new THREE.MeshBasicMaterial({
    map: mapTex,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  slab(0.30, 0.20, 0.04, 0.02, M.steel, 0.18, 0.86, 0.02);
  add(new THREE.PlaneGeometry(0.27, 0.17), mapMat, 0.18, 0.86, 0.055);

  function renderGps(label, distM, dmg, braking) {
    mg.fillStyle = '#0d1a14';
    mg.fillRect(0, 0, 512, 320);

    mg.strokeStyle = '#2f5a43';
    mg.lineWidth = 2;
    for (let i = 0; i < 9; i++) {
      mg.beginPath();
      mg.ellipse(360, 95, 30 + i * 28, 18 + i * 20, 0.4, 0, Math.PI * 2);
      mg.stroke();
    }
    mg.strokeStyle = '#ffb020';
    mg.lineWidth = 10;
    mg.lineCap = 'round';
    mg.beginPath();
    mg.moveTo(90, 320);
    mg.bezierCurveTo(130, 180, 330, 240, 300, 120);
    mg.lineTo(380, 42);
    mg.stroke();

    mg.fillStyle = '#ffffff';
    mg.beginPath();
    mg.arc(165, 224, 10, 0, Math.PI * 2);
    mg.fill();
    mg.fillStyle = '#ff6a1f';
    mg.beginPath();
    mg.arc(165, 224, 6, 0, Math.PI * 2);
    mg.fill();

    const dStr = Number.isFinite(distM) && distM >= 0 ? `${Math.round(distM)} m` : '---';
    mg.fillStyle = '#ffffff';
    mg.font = 'bold 34px system-ui, sans-serif';
    mg.fillText(`${label} ${dStr}`, 22, 46);

    mg.fillStyle = 'rgba(0,0,0,0.55)';
    mg.fillRect(16, 266, 480, 38);
    mg.font = 'bold 20px system-ui, sans-serif';
    mg.fillStyle = '#6fe08c';
    mg.fillText('4×4', 32, 292);
    mg.fillStyle = braking ? '#ff4a3d' : '#55655c';
    mg.fillText('BRK', 120, 292);
    mg.fillStyle = dmg >= 0.6 ? '#ff4a3d' : dmg >= 0.28 ? '#ffc24a' : '#55655c';
    mg.fillText(`DMG ${Math.round(dmg * 100)}%`, 204, 292);

    mapTex.needsUpdate = true;
  }

  // ── 4. Row of 5 Toggle Switches (first switch red) ──
  for (let i = 0; i < 5; i++) {
    const x = 0.07 + i * 0.056;
    const baseNut = add(new THREE.CylinderGeometry(0.014, 0.014, 0.01, 14), M.metal, x, 0.725, 0.035);
    baseNut.rotation.x = Math.PI / 2;
    const toggle = add(
      new THREE.CylinderGeometry(0.006, 0.008, 0.045, 10),
      i === 0 ? M.red : M.metal,
      x,
      0.725,
      0.06
    );
    toggle.rotation.x = i % 2 ? 1.0 : 2.1;
  }

  // ── 5. Stitched Leather Steering Wheel & Column ──
  const tilt = new THREE.Group();
  tilt.position.set(-0.35, 0.78, 0.24);
  tilt.rotation.x = -0.35;
  procGroup.add(tilt);

  const wheelGroup = new THREE.Group();
  tilt.add(wheelGroup);

  add(new THREE.TorusGeometry(0.19, 0.024, 18, 64), M.leather, 0, 0, 0, wheelGroup);
  const stitchGeo = new THREE.BoxGeometry(0.004, 0.011, 0.003);
  for (let i = 0; i < 90; i++) {
    const a = (i / 90) * Math.PI * 2;
    const st = add(stitchGeo, M.stitch, Math.cos(a) * 0.172, Math.sin(a) * 0.172, 0.016, wheelGroup);
    st.rotation.z = a + 1;
  }
  const stripe = add(new THREE.TorusGeometry(0.19, 0.0255, 12, 10, 0.22), M.red, 0, 0, 0, wheelGroup);
  stripe.rotation.z = Math.PI / 2 - 0.11;
  for (const a of [0, Math.PI, -Math.PI / 2]) {
    const sp = add(new THREE.BoxGeometry(0.15, 0.035, 0.014), M.metal, Math.cos(a) * 0.1, Math.sin(a) * 0.1, 0, wheelGroup);
    sp.rotation.z = a;
  }
  const hub = add(new THREE.CylinderGeometry(0.055, 0.062, 0.04, 28), M.carbon, 0, 0, 0.01, wheelGroup);
  hub.rotation.x = Math.PI / 2;
  const badge = add(new THREE.CylinderGeometry(0.022, 0.022, 0.012, 24), M.red, 0, 0, 0.035, wheelGroup);
  badge.rotation.x = Math.PI / 2;

  const colShaft = add(new THREE.CylinderGeometry(0.03, 0.03, 0.30, 16), M.steel, 0, 0, -0.17, tilt);
  colShaft.rotation.x = Math.PI / 2;

  // ── 6. Carbon Center Console, Live-Shifting Gear Stick & Handbrake ──
  slab(0.26, 0.14, 0.80, 0.04, M.carbon, 0.02, 0.45, 0.35);

  const shifterGroup = new THREE.Group();
  shifterGroup.position.set(0.04, 0.50, 0.28);
  procGroup.add(shifterGroup);
  tube([[0, 0, 0], [-0.01, 0.20, 0.04]], 0.013, M.metal, shifterGroup);
  add(new THREE.SphereGeometry(0.038, 22, 16), M.leather, -0.01, 0.22, 0.043, shifterGroup);
  add(new THREE.ConeGeometry(0.07, 0.10, 18, 1, true), M.leather, 0.04, 0.56, 0.29);

  tube([[0.14, 0.50, 0.50], [0.14, 0.66, 0.34]], 0.012, M.steel);
  tube([[0.14, 0.62, 0.38], [0.14, 0.68, 0.32]], 0.020, M.leather);

  // ── 7. Twin Leather Bucket Seats with Racing-Red Side Bolsters + Steel Floor ──
  for (const x of [-0.35, 0.42]) {
    slab(0.42, 0.12, 0.45, 0.05, M.leather, x, 0.36, 0.65);
    for (const s of [-0.18, 0.18]) {
      slab(0.08, 0.09, 0.45, 0.035, M.red, x + s, 0.43, 0.65);
    }
    if (x > 0) {
      slab(0.42, 0.56, 0.11, 0.05, M.leather, x, 0.72, 0.90);
      for (const s of [-0.18, 0.18]) {
        slab(0.07, 0.48, 0.12, 0.03, M.red, x + s, 0.74, 0.87);
      }
    }
  }
  slab(1.80, 0.05, 1.60, 0.02, M.steel, 0, 0.22, 0.30);

  // ── 8. Roll Cage, Windscreen Frame, Painted Doors, Side Mirrors & Vented Hood ──
  for (const s of [-1, 1]) {
    tube(
      [
        [s * 0.84, 0.35, -0.20],
        [s * 0.82, 0.95, -0.22],
        [s * 0.68, 1.55, 0.02],
        [s * 0.68, 1.62, 0.90],
      ],
      0.032,
      M.steel
    );
    slab(0.08, 0.50, 1.30, 0.02, M.paint, s * 0.88, 0.55, 0.35);
    tube(
      [
        [s * 0.84, 0.82, -0.10],
        [s * 0.84, 0.86, 0.90],
      ],
      0.028,
      M.steel
    );
    const mir = add(new THREE.SphereGeometry(0.07, 18, 14), M.paint, s * 0.92, 1.02, -0.20);
    mir.scale.set(1, 0.65, 0.45);
  }
  tube(
    [
      [-0.68, 1.55, 0.02],
      [0, 1.58, 0],
      [0.68, 1.55, 0.02],
    ],
    0.032,
    M.steel
  );

  const hood = slab(1.50, 0.04, 1.10, 0.015, M.paint, 0, 0.80, -0.82);
  hood.rotation.x = 0.08;
  for (const x of [-0.40, 0.40]) {
    const vent = slab(0.05, 0.035, 0.70, 0.01, M.steel, x, 0.83, -0.82);
    vent.rotation.x = 0.08;
  }

  const wiperL = add(new THREE.BoxGeometry(0.46, 0.012, 0.014), M.rubber, -0.32, 0.96, -0.24);
  const wiperR = add(new THREE.BoxGeometry(0.46, 0.012, 0.014), M.rubber, 0.30, 0.96, -0.24);
  wiperL.rotation.z = 0.06;
  wiperR.rotation.z = 0.06;

  // ═══════════════════════════════════════════════════════════════════════════
  // ── Dedicated Off-Road Buggy ("Baggi") Open-Air Tubular Rally Cockpit ──
  // ═══════════════════════════════════════════════════════════════════════════
  const B = {
    cage: new THREE.MeshStandardMaterial({ color: 0x272c34, metalness: 0.76, roughness: 0.38, envMapIntensity: 1.0 }),
    paint: new THREE.MeshPhysicalMaterial({ color: 0x1e4ea8, metalness: 0.52, roughness: 0.30, clearcoat: 0.95, clearcoatRoughness: 0.16, envMapIntensity: 1.15 }),
    suede: new THREE.MeshStandardMaterial({ color: 0x191b1f, roughness: 0.92, bumpMap: grain, bumpScale: 0.003 }),
    alum: new THREE.MeshStandardMaterial({ color: 0xa4acb5, metalness: 0.82, roughness: 0.38, envMapIntensity: 0.65 }),
    spring: new THREE.MeshStandardMaterial({ color: 0xf5b822, metalness: 0.35, roughness: 0.34, envMapIntensity: 0.95 }),
    harness: new THREE.MeshStandardMaterial({ color: 0xc9251c, roughness: 0.72 }),
    wire: new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.86 }),
  };

  // Floorpan (stripped aluminum tub) + narrow carbon center spine tunnel
  slab(1.66, 0.04, 1.56, 0.02, B.cage, 0, 0.22, 0.28, buggyRig);
  slab(1.48, 0.015, 1.38, 0.02, B.alum, 0, 0.245, 0.26, buggyRig);
  slab(0.22, 0.16, 0.96, 0.03, M.carbon, 0.02, 0.38, 0.28, buggyRig);
  // Subtle ribbed floor tread strips for tactile stripped-race look
  for (let i = 0; i < 6; i++) {
    add(new THREE.BoxGeometry(0.46, 0.008, 0.024), B.cage, -0.34, 0.256, -0.05 + i * 0.13, buggyRig);
    add(new THREE.BoxGeometry(0.46, 0.008, 0.024), B.cage, 0.38, 0.256, -0.05 + i * 0.13, buggyRig);
  }

  // Open-air tubular chromoly roll cage + gussets + side intrusion bars + roof X-brace
  for (const s of [-1, 1]) {
    // Main swept A-pillar -> roof rail -> rear B-pillar
    tube(
      [
        [s * 0.82, 0.26, -0.26],
        [s * 0.80, 0.92, -0.18],
        [s * 0.66, 1.54, 0.14],
        [s * 0.66, 1.58, 0.96],
        [s * 0.72, 0.32, 1.06],
      ],
      0.030,
      B.cage,
      buggyRig
    );
    // Forward shock-tower brace tube curving down toward nose
    tube(
      [
        [s * 0.80, 0.90, -0.18],
        [s * 0.68, 0.76, -0.78],
        [s * 0.50, 0.56, -1.28],
      ],
      0.024,
      B.cage,
      buggyRig
    );
    // Cobalt blue welded corner gusset on A-pillar top
    const gusset = add(new THREE.BoxGeometry(0.018, 0.14, 0.14), B.paint, s * 0.66, 1.48, 0.20, buggyRig);
    gusset.rotation.z = s * 0.26;
    gusset.rotation.x = 0.22;
    // Open side intrusion X-bars (no sedan doors!)
    tube(
      [
        [s * 0.82, 0.62, -0.20],
        [s * 0.78, 0.68, 0.98],
      ],
      0.024,
      B.paint,
      buggyRig
    );
    tube(
      [
        [s * 0.82, 0.44, -0.20],
        [s * 0.78, 0.48, 0.98],
      ],
      0.022,
      B.cage,
      buggyRig
    );
    // Lower side sill rocker bar
    tube(
      [
        [s * 0.82, 0.28, -0.22],
        [s * 0.78, 0.28, 1.00],
      ],
      0.028,
      B.cage,
      buggyRig
    );
    // Compact rally side mirror mounted to A-pillar tube (glass pushed cleanly past housing bevel!)
    const mArm = add(new THREE.BoxGeometry(0.11, 0.016, 0.016), B.cage, s * 0.87, 1.02, -0.14, buggyRig);
    mArm.rotation.z = s * 0.24;
    slab(0.13, 0.080, 0.022, 0.012, B.paint, s * 0.95, 1.05, -0.14, buggyRig);
    add(new THREE.PlaneGeometry(0.105, 0.056), M.metal, s * 0.95, 1.05, -0.115, buggyRig);
  }
  // Upper windshield header tube + center overhead roof V-brace
  tube(
    [
      [-0.66, 1.54, 0.14],
      [0, 1.57, 0.10],
      [0.66, 1.54, 0.14],
    ],
    0.030,
    B.cage,
    buggyRig
  );
  tube([[-0.64, 1.54, 0.14], [0, 1.58, 0.92]], 0.020, B.cage, buggyRig);
  tube([[0.64, 1.54, 0.14], [0, 1.58, 0.92]], 0.020, B.cage, buggyRig);
  // Subtle tinted polycarbonate header visor strip (keeps sky wide open!)
  const sunStripMat = new THREE.MeshBasicMaterial({ color: 0x0b1628, transparent: true, opacity: 0.52, side: THREE.DoubleSide });
  const sunStrip = add(new THREE.PlaneGeometry(1.30, 0.10), sunStripMat, 0, 1.50, 0.11, buggyRig);
  sunStrip.rotation.x = 0.22;
  // Compact overhead rear-view racing mirror (glass cleanly proud of beveled frame)
  add(new THREE.BoxGeometry(0.018, 0.07, 0.018), B.cage, 0.0, 1.52, 0.12, buggyRig);
  slab(0.20, 0.058, 0.020, 0.010, B.cage, 0.0, 1.46, 0.13, buggyRig);
  add(new THREE.PlaneGeometry(0.176, 0.040), M.metal, 0.0, 1.46, 0.154, buggyRig);

  // Tapered short cobalt-blue Baja nose cowling + exposed dual coilover shock towers!
  const buggyHood = slab(0.84, 0.045, 0.98, 0.03, B.paint, 0, 0.72, -0.78, buggyRig);
  buggyHood.rotation.x = 0.16;
  // Matte black center hood scoop stripe
  const hoodStripe = slab(0.24, 0.026, 0.86, 0.015, B.suede, 0, 0.752, -0.77, buggyRig);
  hoodStripe.rotation.x = 0.16;
  // Front tubular bull-bar crest peeking over nose
  tube(
    [
      [-0.48, 0.58, -1.28],
      [-0.32, 0.72, -1.32],
      [0.32, 0.72, -1.32],
      [0.48, 0.58, -1.28],
    ],
    0.022,
    B.cage,
    buggyRig
  );
  // Exposed left & right yellow coilover racing shocks + hoops peeking beyond fenders
  for (const s of [-1, 1]) {
    tube(
      [
        [s * 0.46, 0.62, -0.84],
        [s * 0.64, 0.88, -0.84],
        [s * 0.78, 0.64, -0.84],
      ],
      0.018,
      B.cage,
      buggyRig
    );
    const damper = add(new THREE.CylinderGeometry(0.026, 0.026, 0.40, 12), B.alum, s * 0.66, 0.68, -0.84, buggyRig);
    damper.rotation.z = s * 0.14;
    for (let k = 0; k < 6; k++) {
      const coil = add(new THREE.TorusGeometry(0.040, 0.0085, 8, 18), B.spring, s * (0.655 + k * 0.004), 0.56 + k * 0.042, -0.84, buggyRig);
      coil.rotation.x = Math.PI / 2;
      coil.rotation.y = s * 0.14;
    }
    // Reservoir canister clipped beside shock
    add(new THREE.CylinderGeometry(0.020, 0.020, 0.16, 10), B.paint, s * 0.60, 0.76, -0.78, buggyRig);
  }

  // Minimalist tubular dash bar (sits cleanly behind console pods so it never clips faces)
  tube(
    [
      [-0.80, 0.86, -0.14],
      [0, 0.86, -0.14],
      [0.80, 0.86, -0.14],
    ],
    0.026,
    B.cage,
    buggyRig
  );
  // Lower splash bulkhead behind nose
  slab(1.52, 0.46, 0.06, 0.03, B.cage, 0, 0.52, -0.22, buggyRig);
  // Sleek matte-dark motorsport driver instrument pod (raised slightly above steering wheel rim)
  const pod = slab(0.54, 0.22, 0.09, 0.028, B.cage, -0.34, 0.96, -0.02, buggyRig);
  pod.rotation.x = -0.08;
  // Subtle cobalt-blue bezel accent strip along top rim
  const podTrim = add(new THREE.BoxGeometry(0.46, 0.010, 0.012), B.paint, -0.34, 1.072, 0.028, buggyRig);
  podTrim.rotation.x = -0.08;
  // Glare visor brow over telemetry cluster
  const brow = slab(0.50, 0.028, 0.14, 0.012, B.suede, -0.34, 1.088, -0.04, buggyRig);
  brow.rotation.x = -0.06;

  // Live 1024x384 Telemetry Cluster (cleanly proud of beveled pod face!)
  const buggyCluster = add(new THREE.PlaneGeometry(0.44, 0.166), panelMat, -0.34, 0.962, 0.044, buggyRig);
  buggyCluster.rotation.x = -0.08;

  // Live RPM Shift-Light LED Bar mounted proudly above cluster (green -> amber -> red)
  const buggyShiftLeds = [];
  const ledColors = [0x22e06b, 0x22e06b, 0x22e06b, 0xffd026, 0xffa01a, 0xff3b2f, 0xff2218];
  slab(0.28, 0.034, 0.020, 0.008, B.suede, -0.34, 1.096, 0.032, buggyRig);
  for (let i = 0; i < 7; i++) {
    const lm = new THREE.MeshBasicMaterial({ color: i < 3 ? 0x0e331e : i < 5 ? 0x3b2d0a : 0x3b110f });
    const led = add(new THREE.CircleGeometry(0.0105, 12), lm, -0.34 + (i - 3) * 0.034, 1.096, 0.056, buggyRig);
    buggyShiftLeds.push({ mesh: led, mat: lm, onHex: ledColors[i], dimHex: i < 3 ? 0x0e331e : i < 5 ? 0x3b2d0a : 0x3b110f, threshold: 0.40 + i * 0.08 });
  }

  // Brushed aluminum center switch plate with 6 toggle switches, red safety start button & rotary dial
  const swPlate = slab(0.26, 0.18, 0.020, 0.014, B.alum, 0.05, 0.80, 0.012, buggyRig);
  swPlate.rotation.x = -0.10;
  for (let i = 0; i < 6; i++) {
    const sx = -0.03 + (i % 3) * 0.052;
    const sy = i < 3 ? 0.84 : 0.768;
    const nut = add(new THREE.CylinderGeometry(0.011, 0.011, 0.010, 10), B.cage, sx, sy, 0.036, buggyRig);
    nut.rotation.x = Math.PI / 2 - 0.10;
    const tog = add(
      new THREE.CylinderGeometry(0.005, 0.007, 0.038, 8),
      i === 0 ? B.harness : M.metal,
      sx,
      sy,
      0.054,
      buggyRig
    );
    tog.rotation.x = i % 2 ? 1.15 : 1.95;
  }
  // Red engine START button
  const startRing = add(new THREE.TorusGeometry(0.020, 0.005, 8, 18), B.cage, 0.135, 0.84, 0.038, buggyRig);
  startRing.rotation.x = -0.10;
  const startBtn = add(new THREE.CylinderGeometry(0.016, 0.016, 0.016, 16), B.harness, 0.135, 0.84, 0.042, buggyRig);
  startBtn.rotation.x = Math.PI / 2 - 0.10;
  // Rotary brake-bias / diff-lock knob
  const knob = add(new THREE.CylinderGeometry(0.015, 0.017, 0.022, 12), B.paint, 0.135, 0.765, 0.040, buggyRig);
  knob.rotation.x = Math.PI / 2 - 0.10;

  // Angled Center-Right Live Off-Road GPS Tablet (reuses mapMat, positioned clear of HUD steering wheel)
  const gpsMount = new THREE.Group();
  gpsMount.position.set(0.16, 0.965, 0.028);
  gpsMount.rotation.y = -0.18;
  gpsMount.rotation.x = -0.08;
  buggyRig.add(gpsMount);
  slab(0.28, 0.180, 0.024, 0.014, B.cage, 0, 0, 0, gpsMount);
  add(new THREE.PlaneGeometry(0.252, 0.154), mapMat, 0, 0, 0.028, gpsMount);

  // Passenger tubular rally grab handle
  tube(
    [
      [0.42, 0.84, -0.06],
      [0.46, 0.84, 0.05],
      [0.68, 0.84, 0.05],
      [0.72, 0.84, -0.06],
    ],
    0.015,
    B.paint,
    buggyRig
  );

  // Exposed braided wiring cable loop tucking cleanly beneath driver pod
  tube(
    [
      [-0.58, 0.86, -0.04],
      [-0.52, 0.74, -0.10],
      [-0.24, 0.74, -0.12],
      [-0.08, 0.77, -0.08],
    ],
    0.0085,
    B.wire,
    buggyRig
  );

  // ── Flat-Bottom D-Shaped Suede/Carbon Competition Steering Wheel ──
  const buggyTilt = new THREE.Group();
  buggyTilt.position.set(-0.34, 0.76, 0.30);
  buggyTilt.rotation.x = -0.28;
  buggyRig.add(buggyTilt);

  const buggyWheelGroup = new THREE.Group();
  buggyTilt.add(buggyWheelGroup);

  // Upper 280° suede rim arc + flat bottom bar (D-shape!)
  const rimArc = add(new THREE.TorusGeometry(0.168, 0.021, 14, 42, Math.PI * 1.56), B.suede, 0, 0, 0, buggyWheelGroup);
  rimArc.rotation.z = -Math.PI * 0.28;
  const flatBot = add(new THREE.BoxGeometry(0.228, 0.036, 0.038), B.suede, 0, -0.128, 0, buggyWheelGroup);
  flatBot.rotation.z = 0;
  // Cobalt-blue 12 o'clock center marker stripe
  const bStripe = add(new THREE.TorusGeometry(0.168, 0.0225, 10, 8, 0.20), B.paint, 0, 0, 0, buggyWheelGroup);
  bStripe.rotation.z = Math.PI / 2 - 0.10;
  // Brushed aluminum 3-spoke competition frame
  for (const a of [0.12, Math.PI - 0.12, -Math.PI / 2]) {
    const sp = add(new THREE.BoxGeometry(0.128, 0.030, 0.012), B.alum, Math.cos(a) * 0.082, Math.sin(a) * 0.082, -0.004, buggyWheelGroup);
    sp.rotation.z = a;
  }
  // Carbon center hub + anodized cobalt cap + twin red thumb buttons
  const bHub = add(new THREE.CylinderGeometry(0.048, 0.054, 0.036, 20), M.carbon, 0, 0, 0.008, buggyWheelGroup);
  bHub.rotation.x = Math.PI / 2;
  const bCap = add(new THREE.CylinderGeometry(0.020, 0.020, 0.010, 16), B.paint, 0, 0, 0.028, buggyWheelGroup);
  bCap.rotation.x = Math.PI / 2;
  for (const sx of [-0.072, 0.072]) {
    const tBtn = add(new THREE.CylinderGeometry(0.011, 0.011, 0.016, 12), B.harness, sx, 0.008, 0.010, buggyWheelGroup);
    tBtn.rotation.x = Math.PI / 2;
  }
  // Anodized aluminum paddle shifters tucked behind wheel rim
  for (const sx of [-0.11, 0.11]) {
    add(new THREE.BoxGeometry(0.036, 0.105, 0.008), B.alum, sx, 0.012, -0.032, buggyWheelGroup);
  }
  // Quick-release steering column shaft
  const bCol = add(new THREE.CylinderGeometry(0.026, 0.028, 0.30, 14), B.cage, 0, 0, -0.17, buggyTilt);
  bCol.rotation.x = Math.PI / 2;
  const qrCollar = add(new THREE.CylinderGeometry(0.038, 0.038, 0.032, 16), B.paint, 0, 0, -0.048, buggyTilt);
  qrCollar.rotation.x = Math.PI / 2;

  // ── Tall Rally Sequential Shifter + Vertical Hydraulic Handbrake ──
  const buggyShifterGroup = new THREE.Group();
  buggyShifterGroup.position.set(0.01, 0.46, 0.24);
  buggyRig.add(buggyShifterGroup);
  tube([[0, 0, 0], [0, 0.30, 0.02]], 0.011, B.alum, buggyShifterGroup);
  add(new THREE.CylinderGeometry(0.020, 0.017, 0.095, 14), B.harness, 0, 0.33, 0.024, buggyShifterGroup);
  slab(0.09, 0.05, 0.12, 0.016, B.cage, 0.01, 0.46, 0.24, buggyRig);

  // Tall vertical hydraulic drift handbrake beside shifter
  tube([[0.11, 0.46, 0.36], [0.11, 0.72, 0.30]], 0.011, B.alum, buggyRig);
  add(new THREE.CylinderGeometry(0.018, 0.018, 0.12, 12), B.paint, 0.11, 0.74, 0.295, buggyRig).rotation.x = 0.24;

  // ── Twin Molded Race Bucket Seats with Bright Red 4-Point Harness Straps ──
  for (const x of [-0.34, 0.40]) {
    slab(0.42, 0.09, 0.46, 0.04, B.suede, x, 0.31, 0.64, buggyRig);
    for (const s of [-0.19, 0.19]) {
      slab(0.075, 0.13, 0.46, 0.03, B.paint, x + s, 0.39, 0.64, buggyRig);
    }
    if (x > 0) {
      slab(0.40, 0.66, 0.09, 0.04, B.suede, x, 0.72, 0.89, buggyRig);
      for (const s of [-0.18, 0.18]) {
        slab(0.07, 0.56, 0.11, 0.028, B.cage, x + s, 0.74, 0.86, buggyRig);
      }
      // Twin red racing harness straps descending over passenger bucket seat
      for (const hs of [-0.085, 0.085]) {
        const strap = add(new THREE.BoxGeometry(0.044, 0.56, 0.014), B.harness, x + hs, 0.72, 0.83, buggyRig);
        strap.rotation.x = -0.10;
      }
    }
  }
  // Rear harness crossbar behind seats
  tube([[-0.70, 0.86, 1.00], [0.70, 0.86, 1.00]], 0.026, B.cage, buggyRig);

  // ═══════════════════════════════════════════════════════════════════════════
  // ── Redesigned Flagship SUV Luxury Cabin (Two-Tone Saddle Tan & Obsidian) ──
  // Aligned 1:1 with hollowed suv-gloss-black.glb greenhouse for both interior
  // camera and transparent-glass exterior inspection in Showroom & Chase Cam.
  // ═══════════════════════════════════════════════════════════════════════════
  const F = {
    obsidian: new THREE.MeshStandardMaterial({
      color: 0x111318,
      roughness: 0.74,
      metalness: 0.04,
      bumpMap: grain,
      bumpScale: 0.003,
      envMapIntensity: 0.34,
    }),
    cognac: new THREE.MeshStandardMaterial({
      color: 0x9e562a,
      roughness: 0.62,
      metalness: 0.03,
      bumpMap: grain,
      bumpScale: 0.004,
      envMapIntensity: 0.42,
    }),
    cognacStitch: new THREE.MeshStandardMaterial({
      color: 0xd48e54,
      roughness: 0.64,
      envMapIntensity: 0.5,
    }),
    alcantara: new THREE.MeshStandardMaterial({
      color: 0x22262e,
      roughness: 0.90,
      metalness: 0.02,
      envMapIntensity: 0.42,
    }),
    carpet: new THREE.MeshStandardMaterial({
      color: 0x121418,
      roughness: 0.95,
      metalness: 0.0,
    }),
    titanium: new THREE.MeshStandardMaterial({
      color: 0xb4bbc4,
      metalness: 0.25,
      roughness: 0.44,
      envMapIntensity: 0.38,
    }),
    pianoBlack: new THREE.MeshPhysicalMaterial({
      color: 0x090b0f,
      roughness: 0.22,
      metalness: 0.12,
      clearcoat: 0.45,
      clearcoatRoughness: 0.14,
      envMapIntensity: 0.28,
    }),
    amberGlow: new THREE.MeshBasicMaterial({ color: 0xf4a842 }),
    coolGlow: new THREE.MeshBasicMaterial({ color: 0x8ec5ff }),
    packOlive: new THREE.MeshStandardMaterial({ color: 0x3b4832, roughness: 0.78, metalness: 0.06 }),
  };

  // Floor carpet tub & front footwell bulkhead
  slab(1.62, 0.04, 2.94, 0.03, F.carpet, 0, 0.63, 0.62, flagshipRig);
  slab(1.56, 0.44, 0.06, 0.03, F.carpet, 0, 0.86, -0.84, flagshipRig);

  // Inner door cards, saddle-tan leather armrests, titanium pulls & speaker grilles
  for (const s of [-1, 1]) {
    // Main cabin door trim extending cleanly up to beltline sill (below y=1.45 glass)
    slab(0.07, 0.76, 2.08, 0.025, F.obsidian, s * 0.80, 1.03, 0.20, flagshipRig);
    // Warm saddle-tan upper leather door inlay & sculpted padded armrest
    slab(0.045, 0.20, 1.88, 0.02, F.cognac, s * 0.765, 1.22, 0.20, flagshipRig);
    slab(0.09, 0.07, 0.56, 0.025, F.cognac, s * 0.74, 1.09, -0.18, flagshipRig);
    slab(0.09, 0.07, 0.50, 0.025, F.cognac, s * 0.74, 1.09, 0.66, flagshipRig);
    // Brushed titanium door trim strip & speaker rings
    add(new THREE.BoxGeometry(0.014, 0.018, 1.76), F.titanium, s * 0.755, 1.32, 0.20, flagshipRig);
    add(new THREE.BoxGeometry(0.018, 0.018, 0.14), F.titanium, s * 0.75, 1.23, -0.34, flagshipRig);
    add(new THREE.BoxGeometry(0.018, 0.018, 0.14), F.titanium, s * 0.75, 1.23, 0.52, flagshipRig);
    // Subtle warm amber ambient LED light piping along door sill
    add(new THREE.BoxGeometry(0.012, 0.010, 1.70), F.amberGlow, s * 0.752, 1.14, 0.20, flagshipRig);

    // Cargo quarter side trim panels (visible through cargo quarter glass!)
    slab(0.08, 0.74, 0.86, 0.025, F.alcantara, s * 0.78, 1.04, 1.66, flagshipRig);
    add(new THREE.BoxGeometry(0.02, 0.04, 0.72), F.titanium, s * 0.74, 1.36, 1.66, flagshipRig);

    // Inner A-pillar, B-pillar & C-pillar Alcantara liners + slim brushed-titanium A-pillar grab handle
    tube(
      [
        [s * 0.78, 1.39, -0.84],
        [s * 0.75, 1.84, -0.49],
        [s * 0.74, 1.86, 2.08],
      ],
      0.030,
      F.alcantara,
      flagshipRig
    );
    tube([[s * 0.76, 1.40, 0.16], [s * 0.76, 1.85, 0.16]], 0.034, F.alcantara, flagshipRig);
    tube([[s * 0.76, 1.40, 1.19], [s * 0.76, 1.85, 1.19]], 0.038, F.alcantara, flagshipRig);

    // Signature Defender-style A-pillar off-road grab handle (brushed titanium)
    tube(
      [
        [s * 0.74, 1.42, -0.76],
        [s * 0.71, 1.54, -0.66],
        [s * 0.72, 1.67, -0.57],
      ],
      0.011,
      F.titanium,
      flagshipRig
    );
  }

  // Charcoal Alcantara headliner & overhead console dome light + frameless rearview mirror
  slab(1.44, 0.035, 2.58, 0.03, F.alcantara, 0, 1.865, 0.82, flagshipRig);
  slab(0.24, 0.028, 0.18, 0.015, F.pianoBlack, 0, 1.84, -0.34, flagshipRig);
  add(new THREE.BoxGeometry(0.16, 0.008, 0.04), F.coolGlow, 0, 1.825, -0.32, flagshipRig);
  // Rearview mirror & stem
  add(new THREE.CylinderGeometry(0.012, 0.012, 0.11, 10), F.pianoBlack, 0, 1.80, -0.53, flagshipRig);
  slab(0.24, 0.062, 0.024, 0.012, F.pianoBlack, 0, 1.74, -0.52, flagshipRig);
  add(new THREE.PlaneGeometry(0.215, 0.046), M.metal, 0, 1.74, -0.504, flagshipRig);

  // Luxury Sculpted Multi-Tier Dashboard (recessed cowl so panoramic displays stand proudly ahead)
  slab(1.56, 0.14, 0.32, 0.04, F.obsidian, 0, 1.24, -0.73, flagshipRig); // upper dash cowl (back edge z = -0.57)
  slab(1.52, 0.18, 0.24, 0.04, F.cognac, 0, 1.13, -0.62, flagshipRig);   // stitched saddle-tan lower fascia
  slab(1.50, 0.22, 0.16, 0.03, F.obsidian, 0, 0.94, -0.66, flagshipRig); // knee bolster
  // Horizontal brushed-titanium architectural dash crossbeam + passenger grab handle bar
  slab(1.48, 0.034, 0.04, 0.012, F.titanium, 0, 1.225, -0.47, flagshipRig);
  add(new THREE.BoxGeometry(1.42, 0.009, 0.014), F.amberGlow, 0, 1.202, -0.465, flagshipRig);
  // Passenger grab bar (right dash)
  tube(
    [
      [0.36, 1.19, -0.49],
      [0.39, 1.19, -0.42],
      [0.68, 1.19, -0.42],
      [0.71, 1.19, -0.49],
    ],
    0.014,
    F.titanium,
    flagshipRig
  );
  // Slim satin air-vent louvers across dash
  for (const vx of [-0.66, -0.15, 0.24, 0.66]) {
    slab(0.13, 0.040, 0.024, 0.008, F.pianoBlack, vx, 1.265, -0.475, flagshipRig);
    add(new THREE.BoxGeometry(0.10, 0.008, 0.016), F.titanium, vx, 1.265, -0.462, flagshipRig);
  }

  // Panoramic Dual Glass Cockpit Displays (Driver Gauge Cluster + Center Off-Road Nav Tablet)
  // Driver cluster hood & live screen (screen stands +7mm proud of extruded bezel front face!)
  slab(0.46, 0.028, 0.14, 0.012, F.obsidian, -0.40, 1.465, -0.52, flagshipRig);
  const flagClusterBezel = slab(0.42, 0.168, 0.024, 0.016, F.pianoBlack, -0.40, 1.375, -0.485, flagshipRig);
  flagClusterBezel.rotation.x = -0.08;
  const flagClusterScreen = add(new THREE.PlaneGeometry(0.38, 0.144), panelMat, -0.40, 1.375, -0.454, flagshipRig);
  flagClusterScreen.rotation.x = -0.08;

  // Floating angled panoramic center touchscreen (uses live mapMat, +6mm proud of bezel front face!)
  const flagNavMount = new THREE.Group();
  flagNavMount.position.set(0.06, 1.385, -0.465);
  flagNavMount.rotation.y = -0.18;
  flagNavMount.rotation.x = -0.06;
  flagshipRig.add(flagNavMount);
  slab(0.36, 0.21, 0.024, 0.014, F.pianoBlack, 0, 0, 0, flagNavMount);
  add(new THREE.BoxGeometry(0.34, 0.008, 0.014), F.titanium, 0, -0.102, 0.026, flagNavMount);
  add(new THREE.PlaneGeometry(0.33, 0.184), mapMat, 0, 0.004, 0.030, flagNavMount);

  // Forged-Carbon Center Console Tunnel, Rotary Terrain Mode Dial, Cupholders & Padded Armrest
  slab(0.30, 0.36, 0.96, 0.04, F.obsidian, 0, 0.84, -0.04, flagshipRig);
  slab(0.26, 0.04, 0.82, 0.025, M.carbon, 0, 1.03, -0.08, flagshipRig);
  // Dual brushed-titanium console rails
  for (const sx of [-0.14, 0.14]) {
    add(new THREE.BoxGeometry(0.018, 0.024, 0.82), F.titanium, sx, 1.045, -0.08, flagshipRig);
    add(new THREE.BoxGeometry(0.008, 0.008, 0.78), F.amberGlow, sx * 0.94, 1.015, -0.08, flagshipRig);
  }
  // Terrain response rotary dial + climate knobs on waterfall console
  const slopeConsole = slab(0.23, 0.16, 0.03, 0.018, F.pianoBlack, 0, 1.11, -0.45, flagshipRig);
  slopeConsole.rotation.x = -0.58;
  const dialTerrain = add(new THREE.CylinderGeometry(0.024, 0.026, 0.024, 18), F.titanium, 0.06, 1.06, -0.27, flagshipRig);
  add(new THREE.CylinderGeometry(0.016, 0.016, 0.026, 14), F.pianoBlack, 0.06, 1.064, -0.27, flagshipRig);
  add(new THREE.TorusGeometry(0.024, 0.003, 8, 20), F.amberGlow, 0.06, 1.055, -0.27, flagshipRig).rotation.x = Math.PI / 2;
  void dialTerrain;
  // Twin titanium-rimmed cupholders
  for (const cz of [-0.05, 0.05]) {
    const ring = add(new THREE.TorusGeometry(0.038, 0.006, 8, 20), F.titanium, 0.02, 1.054, cz, flagshipRig);
    ring.rotation.x = Math.PI / 2;
    add(new THREE.CylinderGeometry(0.034, 0.032, 0.02, 16), F.carpet, 0.02, 1.042, cz, flagshipRig);
  }
  // Sculpted saddle-tan padded center console armrest lid
  slab(0.25, 0.09, 0.34, 0.035, F.cognac, 0, 1.09, 0.27, flagshipRig);

  // Electronic luxury drive selector (`flagshipShifterGroup`)
  const flagshipShifterGroup = new THREE.Group();
  flagshipShifterGroup.position.set(-0.05, 1.045, -0.24);
  flagshipRig.add(flagshipShifterGroup);
  add(new THREE.CylinderGeometry(0.012, 0.015, 0.085, 12), F.titanium, 0, 0.045, 0, flagshipShifterGroup);
  slab(0.062, 0.038, 0.078, 0.014, F.cognac, 0, 0.096, 0, flagshipShifterGroup);
  add(new THREE.BoxGeometry(0.056, 0.012, 0.05), F.pianoBlack, 0, 1.114 - 1.045, 0.01, flagshipShifterGroup);

  // Brushed aluminum foot pedals (accelerator, brake, dead pedal)
  const pedalBrk = add(new THREE.BoxGeometry(0.09, 0.06, 0.014), F.titanium, -0.40, 0.77, -0.68, flagshipRig);
  pedalBrk.rotation.x = -0.52;
  const pedalGas = add(new THREE.BoxGeometry(0.048, 0.11, 0.014), F.titanium, -0.30, 0.76, -0.69, flagshipRig);
  pedalGas.rotation.x = -0.48;
  const deadPedal = add(new THREE.BoxGeometry(0.065, 0.14, 0.014), F.titanium, -0.55, 0.76, -0.66, flagshipRig);
  deadPedal.rotation.x = -0.58;

  // Sculpted Luxury Flat-Bottom Sport Steering Wheel & Column (`flagshipWheelGroup`)
  const flagshipTilt = new THREE.Group();
  flagshipTilt.position.set(-0.40, 1.24, -0.27);
  flagshipTilt.rotation.x = -0.26;
  flagshipRig.add(flagshipTilt);

  const flagshipWheelGroup = new THREE.Group();
  flagshipTilt.add(flagshipWheelGroup);

  // Upper 285° Saddle-Tan / Obsidian rim + flat bottom rim + metallic trim ring
  const fwArc = add(new THREE.TorusGeometry(0.148, 0.019, 14, 44, Math.PI * 1.58), F.cognac, 0, 0, 0, flagshipWheelGroup);
  fwArc.rotation.z = -Math.PI * 0.29;
  add(new THREE.BoxGeometry(0.20, 0.032, 0.034), F.obsidian, 0, -0.114, 0, flagshipWheelGroup);
  const fwTopMark = add(new THREE.TorusGeometry(0.148, 0.0205, 10, 8, 0.18), F.amberGlow, 0, 0, 0, flagshipWheelGroup);
  fwTopMark.rotation.z = Math.PI / 2 - 0.09;
  // Twin satin titanium Y-spokes + lower forked spoke
  for (const a of [0.12, Math.PI - 0.12, -Math.PI / 2]) {
    const sp = add(new THREE.BoxGeometry(0.115, 0.028, 0.014), F.titanium, Math.cos(a) * 0.075, Math.sin(a) * 0.075, -0.004, flagshipWheelGroup);
    sp.rotation.z = a;
  }
  const fHub = add(new THREE.CylinderGeometry(0.052, 0.056, 0.036, 22), F.obsidian, 0, 0, 0.008, flagshipWheelGroup);
  fHub.rotation.x = Math.PI / 2;
  const fRing = add(new THREE.TorusGeometry(0.044, 0.005, 8, 22), F.titanium, 0, 0, 0.026, flagshipWheelGroup);
  void fRing;
  const fCap = add(new THREE.CylinderGeometry(0.018, 0.018, 0.008, 16), F.cognac, 0, 0, 0.028, flagshipWheelGroup);
  fCap.rotation.x = Math.PI / 2;
  // Paddle shifters & column stalks
  for (const sx of [-0.105, 0.105]) {
    add(new THREE.BoxGeometry(0.032, 0.095, 0.008), F.titanium, sx, 0.012, -0.030, flagshipWheelGroup);
    add(new THREE.CylinderGeometry(0.007, 0.008, 0.12, 8), F.pianoBlack, sx * 0.9, 0.01, -0.075, flagshipTilt).rotation.z = Math.PI / 2;
  }
  const fCol = add(new THREE.CylinderGeometry(0.038, 0.044, 0.24, 14), F.obsidian, 0, 0, -0.14, flagshipTilt);
  fCol.rotation.x = Math.PI / 2;

  // Luxury Quilted Two-Tone Front Seats (Saddle-Tan Centers + Obsidian Side Bolsters + Headrests)
  let flagshipDriverHeadrest = null;
  function buildLuxurySeat(cx, cz, isDriver) {
    const seatG = new THREE.Group();
    seatG.position.set(cx, 0.72, cz);
    flagshipRig.add(seatG);

    // Seat base frame + quilted Saddle-Tan bottom cushion + Obsidian lateral thigh bolsters
    slab(0.42, 0.11, 0.48, 0.04, F.cognac, 0, 0.15, 0, seatG);
    for (const bx of [-0.21, 0.21]) {
      slab(0.09, 0.14, 0.48, 0.03, F.obsidian, bx, 0.19, 0, seatG);
    }
    // Backrest group reclined slightly back so headrest & top shoulder frame cleanly in side windows
    const backG = new THREE.Group();
    backG.position.set(0, 0.20, 0.20);
    backG.rotation.x = -0.16;
    seatG.add(backG);

    slab(0.40, 0.56, 0.11, 0.045, F.obsidian, 0, 0.30, 0.02, backG);
    slab(0.28, 0.48, 0.05, 0.025, F.cognac, 0, 0.30, -0.03, backG);
    // Horizontal diamond-quilted bolster ribs + subtle tan stitching bar
    for (let rib = 0; rib < 4; rib++) {
      slab(0.24, 0.065, 0.025, 0.012, F.cognacStitch, 0, 0.16 + rib * 0.105, -0.048, backG);
    }
    for (const bx of [-0.19, 0.19]) {
      slab(0.085, 0.52, 0.12, 0.032, F.obsidian, bx, 0.30, -0.01, backG);
    }

    // Separate headrest group (driver's toggles off in interior cam so it never blocks camera!)
    const hrG = new THREE.Group();
    hrG.position.set(0, 0.65, 0.01);
    backG.add(hrG);
    for (const px of [-0.065, 0.065]) {
      add(new THREE.CylinderGeometry(0.010, 0.010, 0.11, 8), F.titanium, px, -0.04, 0, hrG);
    }
    slab(0.24, 0.16, 0.10, 0.04, F.cognac, 0, 0.05, -0.01, hrG);
    slab(0.26, 0.11, 0.08, 0.035, F.obsidian, 0, 0.04, 0.02, hrG);
    if (isDriver) flagshipDriverHeadrest = backG;
  }
  buildLuxurySeat(-0.40, 0.02, true);
  buildLuxurySeat(0.40, 0.02, false);

  // Rear 2nd-Row Luxury Bench + 3 Sculpted Headrests (framed through Rear Door Glass!)
  slab(1.36, 0.13, 0.48, 0.045, F.cognac, 0, 0.87, 0.82, flagshipRig);
  for (const bx of [-0.66, 0.66]) {
    slab(0.11, 0.16, 0.48, 0.035, F.obsidian, bx, 0.91, 0.82, flagshipRig);
  }
  const rearBackG = new THREE.Group();
  rearBackG.position.set(0, 0.92, 1.04);
  rearBackG.rotation.x = -0.14;
  flagshipRig.add(rearBackG);
  slab(1.38, 0.56, 0.12, 0.045, F.obsidian, 0, 0.28, 0.02, rearBackG);
  for (const rx of [-0.42, 0.42]) {
    slab(0.38, 0.48, 0.05, 0.025, F.cognac, rx, 0.28, -0.03, rearBackG);
  }
  slab(0.34, 0.44, 0.04, 0.02, F.cognacStitch, 0, 0.28, -0.028, rearBackG); // center fold armrest outline
  for (const hx of [-0.44, 0.0, 0.44]) {
    const hScale = hx === 0 ? 0.84 : 1.0;
    slab(0.24 * hScale, 0.16 * hScale, 0.09, 0.035, F.cognac, hx, 0.66, -0.01, rearBackG);
    for (const px of [-0.055, 0.055]) {
      add(new THREE.CylinderGeometry(0.009, 0.009, 0.10, 8), F.titanium, hx + px, 0.57, 0, rearBackG);
    }
  }

  // Rear Cargo Floor Deck & Expedition Gear Case (visible through Cargo & Hatch Glass!)
  slab(1.38, 0.06, 0.88, 0.03, F.carpet, 0, 0.92, 1.66, flagshipRig);
  slab(0.56, 0.24, 0.42, 0.04, F.packOlive, -0.28, 1.08, 1.68, flagshipRig);
  add(new THREE.BoxGeometry(0.58, 0.03, 0.04), F.cognac, -0.28, 1.20, 1.54, flagshipRig);
  add(new THREE.BoxGeometry(0.58, 0.03, 0.04), F.cognac, -0.28, 1.20, 1.82, flagshipRig);
  slab(0.34, 0.20, 0.36, 0.035, F.cognac, 0.28, 1.06, 1.72, flagshipRig);

  // Subtle sculpted wing mirrors + dual cowl wipers visible in First-Person Interior Mode
  for (const s of [-1, 1]) {
    slab(0.15, 0.11, 0.09, 0.03, F.pianoBlack, s * 0.96, 1.38, -0.58, flagshipRig);
    add(new THREE.PlaneGeometry(0.12, 0.08), M.metal, s * 0.96, 1.38, -0.532, flagshipRig);
  }
  const flagshipWiperL = add(new THREE.BoxGeometry(0.46, 0.012, 0.014), M.rubber, -0.32, 1.425, -0.92, flagshipRig);
  const flagshipWiperR = add(new THREE.BoxGeometry(0.46, 0.012, 0.014), M.rubber, 0.30, 1.425, -0.92, flagshipRig);
  flagshipWiperL.rotation.z = 0.06;
  flagshipWiperR.rotation.z = 0.06;

  // Kept API-compatible (built-in flagshipRig is instant & zero-fetch!)
  async function loadSuvCockpit() {
    return true;
  }

  renderPanel(0, 0.9, '1', 0, 0, 0);
  renderGps('Route', 0, 0, false);

  let _smoothSteer = 0;
  let _activeVeh = 'jeep';
  let _wiperPhase = 0;
  let _panelTimer = 0;
  let _gpsTimer = 0;
  let _curRpmK = 0.9;
  let _curKmh = 0;
  let _lastPanelKey = '';
  let _lastGpsKey = '';
  let _isInteriorView = false;

  function setInteriorView(isInterior) {
    _isInteriorView = Boolean(isInterior);
    if (flagshipDriverHeadrest) {
      flagshipDriverHeadrest.visible = !(_isInteriorView && _activeVeh === 'flagship');
    }
  }

  function applyVehicleCalibration(vehicleId = 'jeep') {
    _activeVeh = vehicleId;
    const cal = getCockpitCalibration(vehicleId);
    root.position.set(cal.offset.x, cal.offset.y, cal.offset.z);
    root.scale.setScalar(cal.scale);
    M.paint.color.setHex(cal.paintHex);
    M.steel.color.setHex(cal.cageHex);
    B.paint.color.setHex(cal.paintHex);
    B.cage.color.setHex(cal.cageHex);

    const useFlagship = vehicleId === 'flagship';
    const useBuggy = vehicleId === 'buggy';
    procGroup.visible = !useFlagship && !useBuggy;
    flagshipRig.visible = useFlagship;
    buggyRig.visible = useBuggy;
    setInteriorView(_isInteriorView);
  }

  function update(dt, steerTarget, vs, inRain = false, telemetry = null) {
    const safeDt = Math.max(0.001, Math.min(0.1, dt || 0.016));
    const targetRot = -(steerTarget || 0) * 2.15;
    _smoothSteer += (targetRot - _smoothSteer) * (1 - Math.exp(-safeDt * 18));
    wheelGroup.rotation.z = _smoothSteer;
    buggyWheelGroup.rotation.z = _smoothSteer;
    flagshipWheelGroup.rotation.z = _smoothSteer;

    const isRev = Boolean(vs && (vs.reversing || vs.gear < 0));
    const g = (vs && vs.gear) || 1;
    const sxRot = isRev ? -0.20 : g % 2 === 1 ? 0.14 : -0.14;
    const szRot = isRev ? -0.16 : g <= 2 ? 0.09 : g <= 4 ? 0 : -0.09;
    shifterGroup.rotation.x = sxRot;
    shifterGroup.rotation.z = szRot;
    buggyShifterGroup.rotation.x = isRev ? -0.22 : g % 2 === 1 ? 0.18 : -0.18;
    flagshipShifterGroup.rotation.x = sxRot * 0.65;
    flagshipShifterGroup.rotation.z = szRot * 0.55;

    if (inRain) {
      _wiperPhase += safeDt * 3.1;
      const sweep = Math.sin(_wiperPhase) * 0.48 + 0.34;
      wiperL.rotation.z = sweep;
      wiperR.rotation.z = sweep;
      flagshipWiperL.rotation.z = sweep;
      flagshipWiperR.rotation.z = sweep;
    } else {
      wiperL.rotation.z = 0.06;
      wiperR.rotation.z = 0.06;
      flagshipWiperL.rotation.z = 0.06;
      flagshipWiperR.rotation.z = 0.06;
    }

    const wantKmh = telemetry && Number.isFinite(telemetry.kmh) ? telemetry.kmh : Math.abs((vs && vs.v) || 0) * 3.6;
    const wantRpmK = telemetry && Number.isFinite(telemetry.rpmK) ? telemetry.rpmK : 0.9;
    _curKmh += (wantKmh - _curKmh) * Math.min(1, safeDt * 14);
    _curRpmK += (wantRpmK - _curRpmK) * Math.min(1, safeDt * 14);

    // Update live RPM shift-light LED bar inside the Off-Road Buggy cockpit
    if (_activeVeh === 'buggy') {
      const rpmFrac = Math.max(0, Math.min(1, (_curRpmK - 0.85) / 6.6));
      for (let i = 0; i < buggyShiftLeds.length; i++) {
        const l = buggyShiftLeds[i];
        l.mat.color.setHex(rpmFrac >= l.threshold ? l.onHex : l.dimHex);
      }
    }

    _panelTimer += safeDt;
    if (_panelTimer >= 0.075) {
      _panelTimer = 0;
      const gearTxt = (telemetry && telemetry.gearTxt) || (isRev ? 'R' : String(g));
      const odoKm = (telemetry && telemetry.odoKm) || 0;
      const tripKm = (telemetry && telemetry.tripKm) || 0;
      const dmg = (telemetry && telemetry.damage) || (vs && vs.carDamage) || 0;
      const pKey = `${Math.round(_curKmh)}|${_curRpmK.toFixed(1)}|${gearTxt}|${odoKm.toFixed(1)}|${tripKm.toFixed(2)}|${Math.round(dmg * 50)}`;
      if (pKey !== _lastPanelKey) {
        _lastPanelKey = pKey;
        renderPanel(_curKmh, _curRpmK, gearTxt, odoKm, tripKm, dmg);
      }
    }

    _gpsTimer += safeDt;
    if (_gpsTimer >= 0.18) {
      _gpsTimer = 0;
      const label = (telemetry && telemetry.nextLabel) || 'Gate';
      const distM = telemetry && Number.isFinite(telemetry.nextDistM) ? telemetry.nextDistM : -1;
      const dmg = (telemetry && telemetry.damage) || (vs && vs.carDamage) || 0;
      const braking = Boolean((telemetry && telemetry.braking) || (vs && vs.braking));
      const gKey = `${label}|${Math.round(distM)}|${Math.round(dmg * 50)}|${braking ? 1 : 0}`;
      if (gKey !== _lastGpsKey) {
        _lastGpsKey = gKey;
        renderGps(label, distM, dmg, braking);
      }
    }
  }

  applyVehicleCalibration('jeep');

  return {
    root,
    wheelGroup,
    loadSuvCockpit,
    isSuvCockpitLoaded: () => true,
    setInteriorView,
    applyVehicleCalibration,
    getCalibration: () => getCockpitCalibration(_activeVeh),
    getShakeAmount: () => (_curRpmK / 7.2) * 0.0018,
    update,
  };
}
