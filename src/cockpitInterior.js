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
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const GLB_MAGIC = 0x46546c67;
const GLB_JSON_CHUNK = 0x4e4f534a;

function validateSelfContainedGlb(buf, url) {
  if (!buf || buf.byteLength < 28) throw new Error(`Invalid GLB header in ${url}`);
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
  for (const list of [gltfJson.buffers, gltfJson.images]) {
    if (!Array.isArray(list)) continue;
    for (const entry of list) {
      if (entry && typeof entry.uri === 'string' && !entry.uri.startsWith('data:')) {
        throw new Error(`Blocked external URI in ${url}: ${entry.uri}`);
      }
    }
  }
}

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
    // Dedicated suv-cockpit.glb scaled to match 1.20x muscular Flagship SUV body
    localEye: { x: -0.45, y: 1.32, z: 0.16 },
    pitchOffset: -0.12,
    offset: { x: 0, y: 0.36, z: -0.24 },
    scale: 1.20,
    paintHex: 0x0f1216,
    cageHex: 0x22262c,
  },
  buggy: {
    localEye: { x: -0.35, y: 1.24, z: 0.82 },
    pitchOffset: -0.15,
    offset: { x: 0, y: 0.24, z: -0.26 },
    scale: 0.96,
    paintHex: 0x123c32,
    cageHex: 0x2a2d30,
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

  const suvRig = new THREE.Group();
  suvRig.name = 'suvCockpitGlbRig';
  suvRig.visible = false;
  root.add(suvRig);

  const grain = makeNoiseTex(95, 118, 3);
  const carbonTex = makeCarbonTex();

  const M = {
    carbon: new THREE.MeshPhysicalMaterial({
      map: carbonTex,
      roughness: 0.34,
      clearcoat: 1.0,
      clearcoatRoughness: 0.14,
      envMapIntensity: 1.15,
    }),
    leather: new THREE.MeshStandardMaterial({
      color: 0x1e1914,
      roughness: 0.62,
      bumpMap: grain,
      bumpScale: 0.004,
      envMapIntensity: 0.75,
    }),
    metal: new THREE.MeshStandardMaterial({
      color: 0xd0d3d7,
      metalness: 0.92,
      roughness: 0.28,
      roughnessMap: grain,
      envMapIntensity: 1.25,
    }),
    steel: new THREE.MeshStandardMaterial({
      color: 0x35393e,
      metalness: 0.78,
      roughness: 0.44,
      envMapIntensity: 0.95,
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

  // Live handles for dedicated Flagship SUV GLB cockpit
  let suvRigLoaded = false;
  let suvWheelGroup = null;
  let suvShifterGroup = null;
  let suvWiperL = null;
  let suvWiperR = null;

  async function loadSuvCockpit(url = './models/suv-cockpit.glb') {
    if (suvRigLoaded) return true;
    try {
      const res = await fetch(url, { cache: 'default' });
      if (!res.ok) throw new Error(`HTTP ${res.status} loading ${url}`);
      const buf = await res.arrayBuffer();
      validateSelfContainedGlb(buf, url);
      const loader = new GLTFLoader();
      const baseDir = url.includes('/') ? url.slice(0, url.lastIndexOf('/') + 1) : '';
      const gltf = await new Promise((resolve, reject) => {
        loader.parse(buf, baseDir, resolve, (e) => reject(e instanceof Error ? e : new Error(String(e))));
      });

      const sceneObj = gltf.scene;
      sceneObj.traverse((obj) => {
        if (!obj.isMesh) return;
        obj.castShadow = false;
        obj.receiveShadow = false;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (!m) continue;
          const mn = (m.name || '').toLowerCase();
          if (mn.includes('glossblack')) {
            m.roughness = 0.14;
            m.metalness = 0.42;
            m.envMapIntensity = 1.45;
          } else if (mn.includes('leather')) {
            m.roughness = 0.56;
            m.envMapIntensity = 0.85;
          } else if (mn.includes('titanium') || mn.includes('gunmetal')) {
            m.metalness = 0.82;
            m.roughness = 0.26;
            m.envMapIntensity = 1.35;
          } else if (mn.includes('red')) {
            m.emissiveIntensity = 0.85;
          } else if (mn.includes('whiteled')) {
            m.emissiveIntensity = 1.2;
          }
        }
      });

      suvRig.add(sceneObj);
      suvRig.updateMatrixWorld(true);

      // Hide static dials/needles & static map bars so crisp live CanvasTextures take over cleanly
      const hideNames = new Set(['dial', 'dial.001', 'needle', 'needle.001']);
      sceneObj.traverse((obj) => {
        const nm = (obj.name || '').toLowerCase();
        if (hideNames.has(nm) || nm.startsWith('map_line')) {
          obj.visible = false;
        }
      });

      // Dark backing on cluster & centre_screen bezel panes + overlay live CanvasTextures
      const clusterNode = sceneObj.getObjectByName('cluster');
      if (clusterNode && clusterNode.isMesh) {
        clusterNode.material = new THREE.MeshStandardMaterial({ color: 0x050709, roughness: 0.22, metalness: 0.1 });
      }
      const centreNode = sceneObj.getObjectByName('centre_screen');
      if (centreNode && centreNode.isMesh) {
        centreNode.material = new THREE.MeshStandardMaterial({ color: 0x060a0d, roughness: 0.18, metalness: 0.12 });
      }

      const suvClusterPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.352, 0.172), panelMat);
      suvClusterPlane.position.set(-0.45, 1.02, -0.468);
      suvRig.add(suvClusterPlane);

      const suvGpsPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.30, 0.172), mapMat);
      suvGpsPlane.position.set(0.08, 1.02, -0.468);
      suvRig.add(suvGpsPlane);

      // Group tilted steering wheel nodes around column axis (-0.45, 0.83, -0.27)
      const suvTilt = new THREE.Group();
      suvTilt.position.set(-0.45, 0.83, -0.27);
      suvTilt.rotation.x = -0.32;
      suvRig.add(suvTilt);
      suvWheelGroup = new THREE.Group();
      suvTilt.add(suvWheelGroup);
      suvRig.updateMatrixWorld(true);

      for (const wName of ['wheel_rim', 'hub', 'spoke', 'spoke.001', 'spoke.002', 'marker']) {
        const wNode = sceneObj.getObjectByName(wName);
        if (wNode) suvWheelGroup.attach(wNode);
      }

      // Live shifting gear selector
      const shifterNode = sceneObj.getObjectByName('shifter');
      if (shifterNode) {
        suvShifterGroup = new THREE.Group();
        suvShifterGroup.position.set(-0.04, 0.59, -0.20);
        suvRig.add(suvShifterGroup);
        suvRig.updateMatrixWorld(true);
        suvShifterGroup.attach(shifterNode);
      }

      // Windshield wipers near SUV cowl base
      suvWiperL = add(new THREE.BoxGeometry(0.46, 0.012, 0.014), M.rubber, -0.34, 1.03, -0.78, suvRig);
      suvWiperR = add(new THREE.BoxGeometry(0.46, 0.012, 0.014), M.rubber, 0.28, 1.03, -0.78, suvRig);
      suvWiperL.rotation.z = 0.06;
      suvWiperR.rotation.z = 0.06;

      suvRigLoaded = true;
      applyVehicleCalibration(_activeVeh);
      return true;
    } catch (err) {
      console.warn(`Could not load SUV cockpit ${url}:`, err?.message || err);
      return false;
    }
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

  function applyVehicleCalibration(vehicleId = 'jeep') {
    _activeVeh = vehicleId;
    const cal = getCockpitCalibration(vehicleId);
    root.position.set(cal.offset.x, cal.offset.y, cal.offset.z);
    root.scale.setScalar(cal.scale);
    M.paint.color.setHex(cal.paintHex);
    M.steel.color.setHex(cal.cageHex);

    const useSuvGlb = vehicleId === 'flagship' && suvRigLoaded;
    procGroup.visible = !useSuvGlb;
    suvRig.visible = useSuvGlb;
  }

  function update(dt, steerTarget, vs, inRain = false, telemetry = null) {
    const safeDt = Math.max(0.001, Math.min(0.1, dt || 0.016));
    const targetRot = -(steerTarget || 0) * 2.15;
    _smoothSteer += (targetRot - _smoothSteer) * (1 - Math.exp(-safeDt * 18));
    wheelGroup.rotation.z = _smoothSteer;
    if (suvWheelGroup) suvWheelGroup.rotation.z = _smoothSteer;

    const isRev = Boolean(vs && (vs.reversing || vs.gear < 0));
    const g = (vs && vs.gear) || 1;
    const sxRot = isRev ? -0.20 : g % 2 === 1 ? 0.14 : -0.14;
    const szRot = isRev ? -0.16 : g <= 2 ? 0.09 : g <= 4 ? 0 : -0.09;
    shifterGroup.rotation.x = sxRot;
    shifterGroup.rotation.z = szRot;
    if (suvShifterGroup) {
      suvShifterGroup.rotation.x = sxRot * 0.7;
      suvShifterGroup.rotation.z = szRot * 0.7;
    }

    if (inRain) {
      _wiperPhase += safeDt * 3.1;
      const sweep = Math.sin(_wiperPhase) * 0.48 + 0.34;
      wiperL.rotation.z = sweep;
      wiperR.rotation.z = sweep;
      if (suvWiperL) suvWiperL.rotation.z = sweep;
      if (suvWiperR) suvWiperR.rotation.z = sweep;
    } else {
      wiperL.rotation.z = 0.06;
      wiperR.rotation.z = 0.06;
      if (suvWiperL) suvWiperL.rotation.z = 0.06;
      if (suvWiperR) suvWiperR.rotation.z = 0.06;
    }

    const wantKmh = telemetry && Number.isFinite(telemetry.kmh) ? telemetry.kmh : Math.abs((vs && vs.v) || 0) * 3.6;
    const wantRpmK = telemetry && Number.isFinite(telemetry.rpmK) ? telemetry.rpmK : 0.9;
    _curKmh += (wantKmh - _curKmh) * Math.min(1, safeDt * 14);
    _curRpmK += (wantRpmK - _curRpmK) * Math.min(1, safeDt * 14);

    _panelTimer += safeDt;
    if (_panelTimer >= 0.032) {
      _panelTimer = 0;
      const gearTxt = (telemetry && telemetry.gearTxt) || (isRev ? 'R' : String(g));
      const odoKm = (telemetry && telemetry.odoKm) || 0;
      const tripKm = (telemetry && telemetry.tripKm) || 0;
      const dmg = (telemetry && telemetry.damage) || (vs && vs.carDamage) || 0;
      renderPanel(_curKmh, _curRpmK, gearTxt, odoKm, tripKm, dmg);
    }

    _gpsTimer += safeDt;
    if (_gpsTimer >= 0.12) {
      _gpsTimer = 0;
      const label = (telemetry && telemetry.nextLabel) || 'Gate';
      const distM = telemetry && Number.isFinite(telemetry.nextDistM) ? telemetry.nextDistM : -1;
      const dmg = (telemetry && telemetry.damage) || (vs && vs.carDamage) || 0;
      const braking = Boolean((telemetry && telemetry.braking) || (vs && vs.braking));
      renderGps(label, distM, dmg, braking);
    }
  }

  applyVehicleCalibration('jeep');

  return {
    root,
    wheelGroup,
    loadSuvCockpit,
    isSuvCockpitLoaded: () => suvRigLoaded,
    applyVehicleCalibration,
    getCalibration: () => getCockpitCalibration(_activeVeh),
    getShakeAmount: () => (_curRpmK / 7.2) * 0.0018,
    update,
  };
}
