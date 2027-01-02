/**
 * Redesigned Low-Profile 3D Off-Road & Luxury Cockpit Interiors (Left-Hand Drive).
 *
 * Designed to mount 1:1 INSIDE each vehicle's real exterior `car.body` so the
 * player sees their actual chosen car's hood, fenders, A-pillars, side mirrors,
 * and crystal-clear windshield — paired with a sleek, modern, unobstructed
 * digital-analog cockpit:
 *   - Luxury SUV Cabin (`flagshipRig`): Flagship SUV & Monarch Luxury 4x4
 *     (Two-tone Obsidian & Cognac leather, slim dual OLED glass displays,
 *      brushed titanium crossbeam, ambient piping, paddle-shift D-wheel)
 *   - Expedition 4x4 Cabin (`procGroup`): Classic Jeep, Pickup & Overlander
 *     (Low-profile charcoal leather cowl, crisp OLED dials, center GPS tablet,
 *      brushed alloy toggle switchbank, passenger grab bar, 3-spoke rally wheel)
 *   - Baja Open-Air Cabin (`buggyRig`): Off-Road Buggy
 *     (Chromoly tubular roll cage, exposed yellow coilover shocks, 7-LED RPM bar)
 *
 * Coordinate convention:
 *   - Forward: -Z | Driver side (LHD): -X | Up: +Y
 */
import * as THREE from 'three';

const VEHICLE_COCKPIT_CAL = {
  jeep: {
    localEye: { x: -0.36, y: 1.27, z: 0.26 },
    pitchOffset: -0.15,
    offset: { x: 0, y: 0.26, z: -0.04 },
    scale: 0.95,
    paintHex: 0xc74a14,
    cageHex: 0x25282e,
  },
  pickup: {
    localEye: { x: -0.36, y: 1.27, z: 0.26 },
    pitchOffset: -0.15,
    offset: { x: 0, y: 0.22, z: -0.22 },
    scale: 0.96,
    paintHex: 0x274159,
    cageHex: 0x23262b,
  },
  overlander: {
    localEye: { x: -0.36, y: 1.27, z: 0.26 },
    pitchOffset: -0.15,
    offset: { x: 0, y: 0.16, z: -0.24 },
    scale: 1.00,
    paintHex: 0x1b4332,
    cageHex: 0x1c2026,
  },
  flagship: {
    // 1:1 aligned inside Flagship SUV greenhouse (real hood & mirrors visible)
    localEye: { x: -0.36, y: 1.27, z: 0.26 },
    pitchOffset: -0.15,
    offset: { x: 0, y: 0.26, z: -0.26 },
    scale: 1.02,
    paintHex: 0x050608,
    cageHex: 0x1b1e24,
  },
  monarch: {
    // 1:1 aligned inside Monarch Luxury 4x4 GLB cabin (real sculpted GLB hood y=1.50, roof y=2.02)
    localEye: { x: -0.36, y: 1.29, z: 0.26 },
    pitchOffset: -0.155,
    offset: { x: 0, y: 0.42, z: -0.06 },
    scale: 0.96,
    paintHex: 0x465242,
    cageHex: 0x1c2026,
  },
  buggy: {
    // Open-air Baja chromoly roll cage + exposed yellow coilover shock hoops
    localEye: { x: -0.34, y: 1.16, z: 0.68 },
    pitchOffset: -0.155,
    offset: { x: 0, y: 0.22, z: -0.24 },
    scale: 0.98,
    paintHex: 0x1e4ea8,
    cageHex: 0x262a30,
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
      y: c.offset.y + (c.localEye.y - 0.12) * c.scale,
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

function makeFineGrainTex(base = 122, spread = 24, rep = 5) {
  const t = makeCanvasTex(
    128,
    128,
    (g) => {
      for (let x = 0; x < 128; x++) {
        for (let y = 0; y < 128; y++) {
          const n = Math.min(255, Math.max(0, Math.round(base + (Math.random() - 0.5) * spread)));
          g.fillStyle = `rgb(${n},${n},${n})`;
          g.fillRect(x, y, 1, 1);
        }
      }
    },
    2
  );
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rep, rep);
  return t;
}

function makeMicroCarbonTex() {
  const t = makeCanvasTex(
    128,
    128,
    (g) => {
      g.fillStyle = '#11141a';
      g.fillRect(0, 0, 128, 128);
      for (let x = 0; x < 32; x++) {
        for (let y = 0; y < 32; y++) {
          const alt = (x + y) % 2 === 0;
          g.fillStyle = alt ? '#1b2029' : '#141820';
          g.fillRect(x * 4, y * 4, 3, 3);
        }
      }
    },
    4
  );
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(6, 3);
  return t;
}

export function createCockpitInterior() {
  const root = new THREE.Group();
  root.name = 'cockpitInterior';
  root.visible = false;

  const procGroup = new THREE.Group();
  procGroup.name = 'expeditionCockpitRig';
  root.add(procGroup);

  const flagshipRig = new THREE.Group();
  flagshipRig.name = 'luxuryCockpitRig';
  flagshipRig.visible = false;
  root.add(flagshipRig);

  const buggyRig = new THREE.Group();
  buggyRig.name = 'buggyCockpitRig';
  buggyRig.visible = false;
  root.add(buggyRig);

  const fineGrain = makeFineGrainTex(124, 24, 6);
  const carbonTex = makeMicroCarbonTex();

  // Lightweight, mobile-friendly PBR/Lambert materials with clean roughness contrast
  const M = {
    carbon: new THREE.MeshStandardMaterial({
      map: carbonTex,
      roughness: 0.44,
      metalness: 0.14,
      envMapIntensity: 0.55,
    }),
    leather: new THREE.MeshStandardMaterial({
      color: 0x16191f,
      roughness: 0.72,
      metalness: 0.04,
      bumpMap: fineGrain,
      bumpScale: 0.001,
      envMapIntensity: 0.36,
    }),
    softDash: new THREE.MeshStandardMaterial({
      color: 0x1d2128,
      roughness: 0.80,
      metalness: 0.03,
      bumpMap: fineGrain,
      bumpScale: 0.001,
      envMapIntensity: 0.30,
    }),
    alloy: new THREE.MeshStandardMaterial({
      color: 0xaab4c2,
      metalness: 0.76,
      roughness: 0.30,
      envMapIntensity: 0.62,
    }),
    steel: new THREE.MeshStandardMaterial({
      color: 0x262a31,
      metalness: 0.52,
      roughness: 0.48,
      envMapIntensity: 0.42,
    }),
    piano: new THREE.MeshStandardMaterial({
      color: 0x090b10,
      metalness: 0.18,
      roughness: 0.18,
      envMapIntensity: 0.45,
    }),
    red: new THREE.MeshStandardMaterial({
      color: 0xcc2c1f,
      roughness: 0.36,
      metalness: 0.12,
      envMapIntensity: 0.65,
    }),
    amberGlow: new THREE.MeshBasicMaterial({ color: 0xf5a638 }),
    cyanGlow: new THREE.MeshBasicMaterial({ color: 0x60a5fa }),
    paint: new THREE.MeshStandardMaterial({
      color: 0x123c32,
      metalness: 0.48,
      roughness: 0.32,
      envMapIntensity: 0.85,
    }),
    rubber: new THREE.MeshStandardMaterial({
      color: 0x15171b,
      roughness: 0.88,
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

  function slab(w, h, d, r, m, x, y, z, p = procGroup, bevel = 0.009) {
    const s = new THREE.Shape();
    const a = Math.max(0.001, w / 2 - r);
    const b = Math.max(0.001, h / 2 - r);
    s.absarc(a, b, r, 0, Math.PI / 2);
    s.absarc(-a, b, r, Math.PI / 2, Math.PI);
    s.absarc(-a, -b, r, Math.PI, Math.PI * 1.5);
    s.absarc(a, -b, r, Math.PI * 1.5, Math.PI * 2);
    const g = new THREE.ExtrudeGeometry(s, {
      depth: d,
      bevelEnabled: bevel > 0,
      bevelSize: bevel,
      bevelThickness: bevel,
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
    return add(new THREE.TubeGeometry(curve, 28, r, 10, false), m, 0, 0, 0, p);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // ── Shared Live OLED Instrument Cluster (1024x384) & Center Trail GPS (512x320) ──
  // ═══════════════════════════════════════════════════════════════════════════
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

  function drawDial(cx, val, max, name, redFrac, unitTxt) {
    pg.save();
    pg.translate(cx, 194);
    const bgGrad = pg.createRadialGradient(0, 0, 24, 0, 0, 174);
    bgGrad.addColorStop(0, '#0f1622');
    bgGrad.addColorStop(0.75, '#070a0f');
    bgGrad.addColorStop(1, '#05070b');
    pg.fillStyle = bgGrad;
    pg.beginPath();
    pg.arc(0, 0, 172, 0, Math.PI * 2);
    pg.fill();

    pg.lineWidth = 6;
    pg.strokeStyle = 'rgba(180,205,235,0.45)';
    pg.stroke();

    // Subtle arc halo along active sweep
    const frac = Math.max(0, Math.min(1, val / max));
    pg.lineWidth = 8;
    pg.strokeStyle = frac >= redFrac ? 'rgba(255,68,52,0.55)' : 'rgba(245,166,56,0.45)';
    pg.beginPath();
    pg.arc(0, 0, 160, 2.36, 2.36 + frac * 4.71);
    pg.stroke();

    pg.textAlign = 'center';
    pg.textBaseline = 'middle';
    const totalTicks = max > 50 ? 46 : 40;
    pg.font = 'bold 23px system-ui, sans-serif';
    for (let i = 0; i <= totalTicks; i++) {
      const f = i / totalTicks;
      const a = 2.36 + f * 4.71;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const isMajor = max > 50 ? i % 4 === 0 : i % 5 === 0;
      pg.strokeStyle = f >= redFrac ? '#ff4638' : '#dde6f0';
      pg.lineWidth = isMajor ? 5.5 : 2.2;
      pg.beginPath();
      pg.moveTo(c * (isMajor ? 136 : 148), s * (isMajor ? 136 : 148));
      pg.lineTo(c * 161, s * 161);
      pg.stroke();
      if (isMajor) {
        const lbl = max > 50 ? Math.round((max * i) / totalTicks / 10) * 10 : Math.round((max * i) / totalTicks);
        pg.fillStyle = f >= redFrac ? '#ff7466' : '#e4ecf5';
        pg.fillText(String(lbl), c * 110, s * 110);
      }
    }

    pg.fillStyle = '#f8fafc';
    pg.font = '800 38px system-ui, sans-serif';
    pg.fillText(unitTxt, 0, 56);
    pg.fillStyle = '#94a3b8';
    pg.font = '700 20px system-ui, sans-serif';
    pg.fillText(name, 0, 96);

    const clamped = Math.max(0, Math.min(max, val));
    pg.rotate(2.36 + (clamped / max) * 4.71);
    pg.fillStyle = '#ff6a1f';
    pg.beginPath();
    pg.moveTo(-22, -6);
    pg.lineTo(144, -2);
    pg.lineTo(144, 2);
    pg.lineTo(-22, 6);
    pg.closePath();
    pg.fill();
    pg.fillStyle = '#cfd8e3';
    pg.beginPath();
    pg.arc(0, 0, 16, 0, Math.PI * 2);
    pg.fill();
    pg.fillStyle = '#11151c';
    pg.beginPath();
    pg.arc(0, 0, 8, 0, Math.PI * 2);
    pg.fill();
    pg.restore();
  }

  function renderPanel(kmh, rpmK, gearTxt, odoKm, tripKm, dmg) {
    pg.clearRect(0, 0, 1024, 384);
    const bg = pg.createLinearGradient(0, 0, 0, 384);
    bg.addColorStop(0, '#090d14');
    bg.addColorStop(1, '#06080c');
    pg.fillStyle = bg;
    pg.fillRect(0, 0, 1024, 384);

    drawDial(232, kmh, 230, 'km/h', 0.85, String(Math.round(kmh)));
    drawDial(792, rpmK, 8.0, 'x1000 rpm', 0.80, rpmK.toFixed(1));

    // Sleek center OLED gear & trip computer card
    pg.fillStyle = '#0e141e';
    pg.fillRect(434, 48, 156, 288);
    pg.strokeStyle = dmg >= 0.6 ? '#ff4a3d' : 'rgba(245,184,46,0.72)';
    pg.lineWidth = 3;
    pg.strokeRect(434, 48, 156, 288);

    pg.textAlign = 'center';
    pg.textBaseline = 'middle';
    pg.fillStyle = '#94a3b8';
    pg.font = 'bold 19px system-ui, sans-serif';
    pg.fillText('GEAR', 512, 84);

    pg.fillStyle = '#ffd878';
    pg.font = '900 94px system-ui, sans-serif';
    pg.fillText(gearTxt, 512, 162);

    pg.fillStyle = '#7c8a99';
    pg.font = 'bold 17px system-ui, sans-serif';
    pg.fillText('ODO', 512, 232);
    pg.fillStyle = '#e7edf2';
    pg.font = 'bold 21px monospace';
    pg.fillText(odoKm.toFixed(1).padStart(7, '0'), 512, 258);
    pg.fillStyle = '#7c8a99';
    pg.font = 'bold 15px monospace';
    pg.fillText(`TRIP ${tripKm.toFixed(2)}`, 512, 294);

    panelTex.needsUpdate = true;
  }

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

  function renderGps(label, distM, dmg, braking) {
    const g = mg.createLinearGradient(0, 0, 0, 320);
    g.addColorStop(0, '#091511');
    g.addColorStop(1, '#07100c');
    mg.fillStyle = g;
    mg.fillRect(0, 0, 512, 320);

    // Clean topographic contour rings
    mg.strokeStyle = 'rgba(72,168,116,0.28)';
    mg.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      mg.beginPath();
      mg.ellipse(340, 110, 34 + i * 30, 20 + i * 21, 0.35, 0, Math.PI * 2);
      mg.stroke();
    }

    // Active amber route spline
    mg.strokeStyle = '#f5a623';
    mg.lineWidth = 9;
    mg.lineCap = 'round';
    mg.beginPath();
    mg.moveTo(96, 316);
    mg.bezierCurveTo(136, 185, 322, 232, 296, 116);
    mg.lineTo(378, 42);
    mg.stroke();

    mg.fillStyle = '#ffffff';
    mg.beginPath();
    mg.arc(165, 224, 9, 0, Math.PI * 2);
    mg.fill();
    mg.fillStyle = '#ff6a1f';
    mg.beginPath();
    mg.arc(165, 224, 5.5, 0, Math.PI * 2);
    mg.fill();

    const dStr = Number.isFinite(distM) && distM >= 0 ? `${Math.round(distM)} m` : '---';
    mg.fillStyle = '#f8fafc';
    mg.font = '800 34px system-ui, sans-serif';
    mg.fillText(`${label} · ${dStr}`, 22, 46);

    mg.fillStyle = 'rgba(6,10,14,0.72)';
    mg.fillRect(16, 266, 480, 38);
    mg.font = 'bold 20px system-ui, sans-serif';
    mg.fillStyle = '#4ade80';
    mg.fillText('4×4 LOW', 30, 292);
    mg.fillStyle = braking ? '#ff4a3d' : '#64748b';
    mg.fillText('BRAKE', 160, 292);
    mg.fillStyle = dmg >= 0.6 ? '#ff4a3d' : dmg >= 0.28 ? '#fbbf24' : '#94a3b8';
    mg.fillText(`HULL ${Math.max(0, 100 - Math.round(dmg * 100))}%`, 290, 292);

    mapTex.needsUpdate = true;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // ── 1. REDESIGNED 4×4 EXPEDITION COCKPIT (`procGroup`: Jeep, Pickup, Overlander)
  //       Sleek low-profile dash tucked inside real exterior shell (zero fake hood!)
  // ═══════════════════════════════════════════════════════════════════════════
  // Lower footwell bulkhead & sleek low-profile curved dash cowl
  slab(1.58, 0.28, 0.14, 0.04, M.softDash, 0, 0.80, -0.54, procGroup, 0.006);
  slab(1.60, 0.11, 0.28, 0.04, M.leather, 0, 0.99, -0.49, procGroup, 0.008); // main upper cowl (top y=1.055!)
  slab(1.56, 0.12, 0.18, 0.03, M.softDash, 0, 0.91, -0.46, procGroup, 0.006); // lower knee bolster
  // Crisp satin-alloy horizontal dash accent bar
  add(new THREE.BoxGeometry(1.50, 0.016, 0.022), M.alloy, 0, 0.985, -0.355, procGroup);
  add(new THREE.BoxGeometry(1.46, 0.006, 0.010), M.amberGlow, 0, 0.972, -0.352, procGroup);

  // Slim satin air vents tucked symmetrically along dash
  for (const vx of [-0.66, -0.14, 0.22, 0.66]) {
    slab(0.11, 0.036, 0.020, 0.008, M.piano, vx, 1.015, -0.355, procGroup, 0.004);
    add(new THREE.BoxGeometry(0.085, 0.006, 0.014), M.alloy, vx, 1.015, -0.344, procGroup);
  }

  // Passenger grab handle mounted neatly on right dash
  tube(
    [
      [0.34, 0.97, -0.36],
      [0.36, 0.97, -0.29],
      [0.64, 0.97, -0.29],
      [0.66, 0.97, -0.36],
    ],
    0.013,
    M.alloy,
    procGroup
  );

  // Slim low-profile driver OLED instrument binnacle (sits cleanly under windshield cowl!)
  slab(0.41, 0.020, 0.11, 0.008, M.leather, -0.36, 1.158, -0.43, procGroup, 0.005); // slim visor brow
  const expClusterBez = slab(0.38, 0.132, 0.018, 0.012, M.piano, -0.36, 1.088, -0.40, procGroup, 0.004);
  expClusterBez.rotation.x = -0.08;
  const expClusterScr = add(new THREE.PlaneGeometry(0.355, 0.118), panelMat, -0.36, 1.088, -0.384, procGroup);
  expClusterScr.rotation.x = -0.08;

  // Floating angled Center Stack Off-Road Nav Display (x=+0.04, completely clear of HUD wheel!)
  const expNavMount = new THREE.Group();
  expNavMount.position.set(0.04, 1.065, -0.385);
  expNavMount.rotation.y = -0.15;
  expNavMount.rotation.x = -0.07;
  procGroup.add(expNavMount);
  slab(0.30, 0.165, 0.018, 0.012, M.piano, 0, 0, 0, expNavMount, 0.004);
  add(new THREE.BoxGeometry(0.28, 0.007, 0.012), M.alloy, 0, -0.082, 0.014, expNavMount);
  add(new THREE.PlaneGeometry(0.275, 0.145), mapMat, 0, 0.002, 0.017, expNavMount);

  // Sleek recessed alloy rally switchbank below center screen
  const expSwPlate = slab(0.24, 0.072, 0.014, 0.010, M.alloy, 0.04, 0.915, -0.355, procGroup, 0.003);
  expSwPlate.rotation.x = -0.18;
  for (let i = 0; i < 5; i++) {
    const sx = -0.045 + i * 0.042;
    const base = add(new THREE.CylinderGeometry(0.009, 0.009, 0.008, 10), M.steel, sx, 0.916, -0.342, procGroup);
    base.rotation.x = Math.PI / 2 - 0.18;
    const tog = add(new THREE.CylinderGeometry(0.004, 0.0055, 0.028, 8), i === 0 ? M.red : M.alloy, sx, 0.916, -0.328, procGroup);
    tog.rotation.x = i % 2 ? 1.05 : 1.95;
  }

  // Sculpted 3-Spoke Sport-Rally Steering Wheel & Column (`wheelGroup`) — NO jagged stitch teeth!
  const tilt = new THREE.Group();
  tilt.position.set(-0.36, 0.985, -0.15);
  tilt.rotation.x = -0.24;
  procGroup.add(tilt);

  const wheelGroup = new THREE.Group();
  tilt.add(wheelGroup);

  add(new THREE.TorusGeometry(0.146, 0.0175, 18, 56), M.leather, 0, 0, 0, wheelGroup);
  const expTopStripe = add(new THREE.TorusGeometry(0.146, 0.0182, 12, 10, 0.16), M.red, 0, 0, 0, wheelGroup);
  expTopStripe.rotation.z = Math.PI / 2 - 0.08;
  for (const a of [0.10, Math.PI - 0.10, -Math.PI / 2]) {
    const sp = add(new THREE.BoxGeometry(0.112, 0.026, 0.012), M.alloy, Math.cos(a) * 0.072, Math.sin(a) * 0.072, -0.003, wheelGroup);
    sp.rotation.z = a;
  }
  const eHub = add(new THREE.CylinderGeometry(0.048, 0.052, 0.032, 24), M.carbon, 0, 0, 0.006, wheelGroup);
  eHub.rotation.x = Math.PI / 2;
  add(new THREE.TorusGeometry(0.040, 0.004, 8, 22), M.alloy, 0, 0, 0.023, wheelGroup);
  const eBadge = add(new THREE.CylinderGeometry(0.016, 0.016, 0.008, 18), M.red, 0, 0, 0.024, wheelGroup);
  eBadge.rotation.x = Math.PI / 2;
  for (const sx of [-0.088, 0.088]) {
    add(new THREE.BoxGeometry(0.018, 0.058, 0.006), M.alloy, sx, 0.012, -0.024, wheelGroup);
  }
  const colShaft = add(new THREE.CylinderGeometry(0.034, 0.040, 0.24, 14), M.steel, 0, 0, -0.14, tilt);
  colShaft.rotation.x = Math.PI / 2;

  // Slim center console tunnel, animated shifter, handbrake & inner carpet
  slab(0.24, 0.14, 0.72, 0.035, M.carbon, 0, 0.68, -0.04, procGroup, 0.006);
  const shifterGroup = new THREE.Group();
  shifterGroup.position.set(0.02, 0.74, -0.10);
  procGroup.add(shifterGroup);
  tube([[0, 0, 0], [-0.008, 0.16, 0.02]], 0.010, M.alloy, shifterGroup);
  add(new THREE.SphereGeometry(0.028, 16, 12), M.leather, -0.008, 0.175, 0.022, shifterGroup);
  add(new THREE.ConeGeometry(0.055, 0.075, 14, 1, true), M.leather, 0.02, 0.78, -0.10, procGroup);
  tube([[0.10, 0.74, 0.12], [0.10, 0.85, -0.01]], 0.010, M.steel, procGroup);

  // Twin bolstered trail seats (driver back hides cleanly in interior cam!)
  let procDriverBack = null;
  for (const x of [-0.36, 0.36]) {
    slab(0.42, 0.11, 0.45, 0.04, M.leather, x, 0.66, 0.22, procGroup, 0.008);
    for (const s of [-0.19, 0.19]) {
      slab(0.075, 0.13, 0.45, 0.03, M.red, x + s, 0.71, 0.22, procGroup, 0.006);
    }
    const backG = new THREE.Group();
    backG.position.set(x, 0.72, 0.44);
    backG.rotation.x = -0.14;
    procGroup.add(backG);
    slab(0.40, 0.56, 0.10, 0.04, M.leather, 0, 0.28, 0, backG, 0.008);
    for (const s of [-0.18, 0.18]) {
      slab(0.07, 0.50, 0.11, 0.028, M.red, s, 0.28, -0.02, backG, 0.006);
    }
    slab(0.22, 0.14, 0.09, 0.035, M.leather, 0, 0.64, -0.01, backG, 0.006);
    if (x < 0) procDriverBack = backG;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // ── 2. REDESIGNED LUXURY SUV CABIN (`flagshipRig`: Flagship SUV & Monarch 4×4)
  //       Two-Tone Obsidian & Cognac Saddle-Tan, Panoramic Dual OLED Glass Dash
  // ═══════════════════════════════════════════════════════════════════════════
  const F = {
    obsidian: new THREE.MeshStandardMaterial({
      color: 0x11141a,
      roughness: 0.72,
      metalness: 0.05,
      bumpMap: fineGrain,
      bumpScale: 0.001,
      envMapIntensity: 0.36,
    }),
    cognac: new THREE.MeshStandardMaterial({
      color: 0x9b5428,
      roughness: 0.60,
      metalness: 0.04,
      bumpMap: fineGrain,
      bumpScale: 0.001,
      envMapIntensity: 0.42,
    }),
    cognacStitch: new THREE.MeshStandardMaterial({
      color: 0xd0894f,
      roughness: 0.58,
      envMapIntensity: 0.45,
    }),
    alcantara: new THREE.MeshStandardMaterial({
      color: 0x20242c,
      roughness: 0.88,
      metalness: 0.02,
      envMapIntensity: 0.36,
    }),
    carpet: new THREE.MeshStandardMaterial({
      color: 0x101216,
      roughness: 0.95,
      metalness: 0.0,
    }),
    titanium: new THREE.MeshStandardMaterial({
      color: 0xb6bec8,
      metalness: 0.72,
      roughness: 0.32,
      envMapIntensity: 0.58,
    }),
    pianoBlack: new THREE.MeshStandardMaterial({
      color: 0x080a0e,
      roughness: 0.18,
      metalness: 0.18,
      envMapIntensity: 0.45,
    }),
    amberGlow: new THREE.MeshBasicMaterial({ color: 0xf4a842 }),
  };

  // Floor carpet & front footwell bulkhead
  slab(1.56, 0.04, 2.30, 0.03, F.carpet, 0, 0.50, 0.42, flagshipRig, 0.005);
  slab(1.52, 0.34, 0.08, 0.03, F.carpet, 0, 0.74, -0.56, flagshipRig, 0.005);

  // Inner door cards (tucked cleanly inside cabin width & below window sills so nothing pokes outside!)
  for (const s of [-1, 1]) {
    slab(0.05, 0.44, 1.84, 0.025, F.obsidian, s * 0.73, 0.80, 0.28, flagshipRig, 0.006);
    slab(0.04, 0.14, 1.72, 0.02, F.cognac, s * 0.708, 0.94, 0.28, flagshipRig, 0.005);
    slab(0.08, 0.055, 0.52, 0.02, F.cognac, s * 0.685, 0.84, -0.06, flagshipRig, 0.005);
    add(new THREE.BoxGeometry(0.012, 0.014, 1.64), F.titanium, s * 0.698, 1.01, 0.28, flagshipRig);
    add(new THREE.BoxGeometry(0.010, 0.007, 1.58), F.amberGlow, s * 0.695, 0.90, 0.28, flagshipRig);
  }

  // Sleek Low-Profile Multi-Tier Luxury Dashboard (top cowl at y=1.055 — wide open windshield!)
  slab(1.52, 0.10, 0.30, 0.035, F.obsidian, 0, 1.00, -0.49, flagshipRig, 0.008); // upper dash cowl
  slab(1.48, 0.13, 0.22, 0.03, F.cognac, 0, 0.91, -0.46, flagshipRig, 0.006);    // stitched saddle-tan fascia
  slab(1.46, 0.16, 0.14, 0.025, F.obsidian, 0, 0.78, -0.48, flagshipRig, 0.005); // lower bolster
  // Brushed-titanium horizontal architectural dash crossbeam + warm amber ambient line
  slab(1.44, 0.026, 0.030, 0.010, F.titanium, 0, 0.985, -0.35, flagshipRig, 0.004);
  add(new THREE.BoxGeometry(1.38, 0.007, 0.012), F.amberGlow, 0, 0.968, -0.348, flagshipRig);
  // Passenger luxury grab bar
  tube(
    [
      [0.34, 0.96, -0.37],
      [0.36, 0.96, -0.30],
      [0.64, 0.96, -0.30],
      [0.66, 0.96, -0.37],
    ],
    0.012,
    F.titanium,
    flagshipRig
  );
  // Slim satin air-vent louvers across dash
  for (const vx of [-0.64, -0.14, 0.22, 0.64]) {
    slab(0.11, 0.034, 0.018, 0.008, F.pianoBlack, vx, 1.015, -0.355, flagshipRig, 0.003);
    add(new THREE.BoxGeometry(0.085, 0.006, 0.012), F.titanium, vx, 1.015, -0.344, flagshipRig);
  }

  // Slim Panoramic Glass OLED Instrument Cluster (NO giant cinderblock hood!)
  slab(0.41, 0.018, 0.105, 0.008, F.obsidian, -0.36, 1.158, -0.43, flagshipRig, 0.004);
  const flagClusterBezel = slab(0.38, 0.132, 0.018, 0.012, F.pianoBlack, -0.36, 1.088, -0.40, flagshipRig, 0.004);
  flagClusterBezel.rotation.x = -0.08;
  const flagClusterScreen = add(new THREE.PlaneGeometry(0.355, 0.118), panelMat, -0.36, 1.088, -0.384, flagshipRig);
  flagClusterScreen.rotation.x = -0.08;

  // Floating angled panoramic center touchscreen (x=+0.04, clear of HUD wheel!)
  const flagNavMount = new THREE.Group();
  flagNavMount.position.set(0.04, 1.068, -0.385);
  flagNavMount.rotation.y = -0.15;
  flagNavMount.rotation.x = -0.06;
  flagshipRig.add(flagNavMount);
  slab(0.31, 0.172, 0.018, 0.012, F.pianoBlack, 0, 0, 0, flagNavMount, 0.004);
  add(new THREE.BoxGeometry(0.29, 0.007, 0.012), F.titanium, 0, -0.086, 0.014, flagNavMount);
  add(new THREE.PlaneGeometry(0.285, 0.152), mapMat, 0, 0.003, 0.017, flagNavMount);

  // Forged-Carbon Center Console Tunnel, Rotary Terrain Mode Dial, Cupholders & Padded Armrest
  slab(0.28, 0.24, 0.86, 0.035, F.obsidian, 0, 0.68, 0.04, flagshipRig, 0.006);
  slab(0.24, 0.035, 0.76, 0.02, M.carbon, 0, 0.81, 0.02, flagshipRig, 0.005);
  for (const sx of [-0.125, 0.125]) {
    add(new THREE.BoxGeometry(0.014, 0.018, 0.76), F.titanium, sx, 0.822, 0.02, flagshipRig);
    add(new THREE.BoxGeometry(0.006, 0.006, 0.72), F.amberGlow, sx * 0.94, 0.798, 0.02, flagshipRig);
  }
  const slopeConsole = slab(0.21, 0.14, 0.022, 0.014, F.pianoBlack, 0, 0.89, -0.32, flagshipRig, 0.004);
  slopeConsole.rotation.x = -0.58;
  add(new THREE.CylinderGeometry(0.022, 0.024, 0.020, 16), F.titanium, 0.055, 0.835, -0.15, flagshipRig);
  add(new THREE.CylinderGeometry(0.014, 0.014, 0.022, 12), F.pianoBlack, 0.055, 0.839, -0.15, flagshipRig);
  add(new THREE.TorusGeometry(0.022, 0.003, 8, 18), F.amberGlow, 0.055, 0.830, -0.15, flagshipRig).rotation.x = Math.PI / 2;

  for (const cz of [0.04, 0.14]) {
    const ring = add(new THREE.TorusGeometry(0.034, 0.005, 8, 18), F.titanium, 0.02, 0.830, cz, flagshipRig);
    ring.rotation.x = Math.PI / 2;
    add(new THREE.CylinderGeometry(0.030, 0.028, 0.018, 14), F.carpet, 0.02, 0.820, cz, flagshipRig);
  }
  slab(0.23, 0.075, 0.30, 0.03, F.cognac, 0, 0.865, 0.34, flagshipRig, 0.006);

  // Electronic luxury drive selector (`flagshipShifterGroup`)
  const flagshipShifterGroup = new THREE.Group();
  flagshipShifterGroup.position.set(-0.045, 0.825, -0.13);
  flagshipRig.add(flagshipShifterGroup);
  add(new THREE.CylinderGeometry(0.011, 0.014, 0.075, 10), F.titanium, 0, 0.040, 0, flagshipShifterGroup);
  slab(0.056, 0.032, 0.070, 0.012, F.cognac, 0, 0.085, 0, flagshipShifterGroup, 0.004);
  add(new THREE.BoxGeometry(0.050, 0.010, 0.045), F.pianoBlack, 0, 0.064, 0.008, flagshipShifterGroup);

  // Sculpted Luxury Flat-Bottom Sport Steering Wheel (`flagshipWheelGroup`)
  const flagshipTilt = new THREE.Group();
  flagshipTilt.position.set(-0.36, 0.985, -0.15);
  flagshipTilt.rotation.x = -0.24;
  flagshipRig.add(flagshipTilt);

  const flagshipWheelGroup = new THREE.Group();
  flagshipTilt.add(flagshipWheelGroup);

  const fwArc = add(new THREE.TorusGeometry(0.144, 0.017, 18, 52, Math.PI * 1.58), F.cognac, 0, 0, 0, flagshipWheelGroup);
  fwArc.rotation.z = -Math.PI * 0.29;
  add(new THREE.BoxGeometry(0.194, 0.028, 0.030), F.obsidian, 0, -0.112, 0, flagshipWheelGroup);
  const fwTopMark = add(new THREE.TorusGeometry(0.144, 0.0178, 12, 10, 0.16), F.amberGlow, 0, 0, 0, flagshipWheelGroup);
  fwTopMark.rotation.z = Math.PI / 2 - 0.08;
  for (const a of [0.10, Math.PI - 0.10, -Math.PI / 2]) {
    const sp = add(new THREE.BoxGeometry(0.112, 0.026, 0.012), F.titanium, Math.cos(a) * 0.072, Math.sin(a) * 0.072, -0.003, flagshipWheelGroup);
    sp.rotation.z = a;
  }
  const fHub = add(new THREE.CylinderGeometry(0.048, 0.052, 0.032, 22), F.obsidian, 0, 0, 0.006, flagshipWheelGroup);
  fHub.rotation.x = Math.PI / 2;
  add(new THREE.TorusGeometry(0.040, 0.004, 8, 22), F.titanium, 0, 0, 0.023, flagshipWheelGroup);
  const fCap = add(new THREE.CylinderGeometry(0.016, 0.016, 0.008, 16), F.cognac, 0, 0, 0.024, flagshipWheelGroup);
  fCap.rotation.x = Math.PI / 2;
  for (const sx of [-0.088, 0.088]) {
    add(new THREE.BoxGeometry(0.018, 0.058, 0.006), F.titanium, sx, 0.012, -0.024, flagshipWheelGroup);
    add(new THREE.CylinderGeometry(0.006, 0.007, 0.11, 8), F.pianoBlack, sx * 0.9, 0.01, -0.068, flagshipTilt).rotation.z = Math.PI / 2;
  }
  const fCol = add(new THREE.CylinderGeometry(0.034, 0.040, 0.24, 14), F.obsidian, 0, 0, -0.14, flagshipTilt);
  fCol.rotation.x = Math.PI / 2;

  // Luxury Quilted Two-Tone Front Seats + Rear Bench (visible inside transparent Flagship glass)
  let flagshipDriverBack = null;
  function buildLuxurySeat(cx, cz, isDriver) {
    const seatG = new THREE.Group();
    seatG.position.set(cx, 0.56, cz);
    flagshipRig.add(seatG);

    slab(0.40, 0.10, 0.44, 0.035, F.cognac, 0, 0.12, 0, seatG, 0.007);
    for (const bx of [-0.20, 0.20]) {
      slab(0.08, 0.13, 0.44, 0.028, F.obsidian, bx, 0.15, 0, seatG, 0.006);
    }
    const backG = new THREE.Group();
    backG.position.set(0, 0.16, 0.19);
    backG.rotation.x = -0.15;
    seatG.add(backG);

    slab(0.38, 0.52, 0.10, 0.04, F.obsidian, 0, 0.28, 0.02, backG, 0.007);
    slab(0.26, 0.44, 0.04, 0.02, F.cognac, 0, 0.28, -0.025, backG, 0.005);
    for (let rib = 0; rib < 4; rib++) {
      slab(0.22, 0.055, 0.02, 0.010, F.cognacStitch, 0, 0.14 + rib * 0.098, -0.042, backG, 0.004);
    }
    for (const bx of [-0.18, 0.18]) {
      slab(0.08, 0.48, 0.11, 0.03, F.obsidian, bx, 0.28, -0.01, backG, 0.006);
    }
    const hrG = new THREE.Group();
    hrG.position.set(0, 0.60, 0.01);
    backG.add(hrG);
    for (const px of [-0.06, 0.06]) {
      add(new THREE.CylinderGeometry(0.009, 0.009, 0.10, 8), F.titanium, px, -0.04, 0, hrG);
    }
    slab(0.22, 0.14, 0.09, 0.035, F.cognac, 0, 0.05, -0.01, hrG, 0.006);
    if (isDriver) flagshipDriverBack = backG;
  }
  buildLuxurySeat(-0.37, 0.20, true);
  buildLuxurySeat(0.37, 0.20, false);

  // Rear 2nd-Row Luxury Bench (cleanly inside Flagship cabin)
  slab(1.30, 0.12, 0.44, 0.04, F.cognac, 0, 0.68, 0.96, flagshipRig, 0.007);
  const rearBackG = new THREE.Group();
  rearBackG.position.set(0, 0.72, 1.16);
  rearBackG.rotation.x = -0.14;
  flagshipRig.add(rearBackG);
  slab(1.32, 0.52, 0.11, 0.04, F.obsidian, 0, 0.26, 0.02, rearBackG, 0.007);
  for (const rx of [-0.40, 0.40]) {
    slab(0.36, 0.44, 0.04, 0.02, F.cognac, rx, 0.26, -0.025, rearBackG, 0.005);
  }
  for (const hx of [-0.42, 0.0, 0.42]) {
    const hs = hx === 0 ? 0.84 : 1.0;
    slab(0.22 * hs, 0.14 * hs, 0.08, 0.03, F.cognac, hx, 0.62, -0.01, rearBackG, 0.005);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // ── 3. BAJA OPEN-AIR TUBULAR RALLY COCKPIT (`buggyRig`: Off-Road Buggy) ──
  // ═══════════════════════════════════════════════════════════════════════════
  const B = {
    cage: new THREE.MeshStandardMaterial({ color: 0x252a32, metalness: 0.72, roughness: 0.36, envMapIntensity: 0.8 }),
    paint: new THREE.MeshStandardMaterial({ color: 0x1e4ea8, metalness: 0.52, roughness: 0.28, envMapIntensity: 0.95 }),
    suede: new THREE.MeshStandardMaterial({ color: 0x181a1e, roughness: 0.90, bumpMap: fineGrain, bumpScale: 0.001 }),
    alum: new THREE.MeshStandardMaterial({ color: 0xa6aeb8, metalness: 0.80, roughness: 0.34, envMapIntensity: 0.65 }),
    spring: new THREE.MeshStandardMaterial({ color: 0xf5b822, metalness: 0.32, roughness: 0.32, envMapIntensity: 0.85 }),
    harness: new THREE.MeshStandardMaterial({ color: 0xcc261c, roughness: 0.68 }),
  };

  slab(1.62, 0.04, 1.50, 0.02, B.cage, 0, 0.22, 0.28, buggyRig);
  slab(1.44, 0.015, 1.32, 0.02, B.alum, 0, 0.245, 0.26, buggyRig);
  slab(0.22, 0.16, 0.94, 0.03, M.carbon, 0.02, 0.38, 0.28, buggyRig);

  for (const s of [-1, 1]) {
    tube(
      [
        [s * 0.80, 0.26, -0.26],
        [s * 0.78, 0.90, -0.18],
        [s * 0.64, 1.50, 0.14],
        [s * 0.64, 1.54, 0.94],
        [s * 0.70, 0.32, 1.04],
      ],
      0.028,
      B.cage,
      buggyRig
    );
    tube(
      [
        [s * 0.78, 0.88, -0.18],
        [s * 0.66, 0.74, -0.78],
        [s * 0.48, 0.56, -1.26],
      ],
      0.022,
      B.cage,
      buggyRig
    );
    tube([[s * 0.80, 0.60, -0.20], [s * 0.76, 0.66, 0.96]], 0.022, B.paint, buggyRig);
    tube([[s * 0.80, 0.42, -0.20], [s * 0.76, 0.46, 0.96]], 0.020, B.cage, buggyRig);
  }
  tube([[-0.64, 1.50, 0.14], [0, 1.53, 0.10], [0.64, 1.50, 0.14]], 0.028, B.cage, buggyRig);
  tube([[-0.62, 1.50, 0.14], [0, 1.54, 0.90]], 0.018, B.cage, buggyRig);
  tube([[0.62, 1.50, 0.14], [0, 1.54, 0.90]], 0.018, B.cage, buggyRig);

  // Tapered Baja nose cowling + exposed dual yellow coilover shock towers
  const buggyHood = slab(0.82, 0.042, 0.96, 0.03, B.paint, 0, 0.72, -0.78, buggyRig);
  buggyHood.rotation.x = 0.16;
  const hoodStripe = slab(0.22, 0.024, 0.84, 0.014, B.suede, 0, 0.750, -0.77, buggyRig);
  hoodStripe.rotation.x = 0.16;
  tube([[-0.46, 0.58, -1.26], [-0.30, 0.70, -1.30], [0.30, 0.70, -1.30], [0.46, 0.58, -1.26]], 0.020, B.cage, buggyRig);

  for (const s of [-1, 1]) {
    tube([[s * 0.46, 0.62, -0.84], [s * 0.64, 0.88, -0.84], [s * 0.76, 0.64, -0.84]], 0.017, B.cage, buggyRig);
    const damper = add(new THREE.CylinderGeometry(0.024, 0.024, 0.38, 12), B.alum, s * 0.65, 0.68, -0.84, buggyRig);
    damper.rotation.z = s * 0.14;
    for (let k = 0; k < 6; k++) {
      const coil = add(new THREE.TorusGeometry(0.038, 0.008, 8, 16), B.spring, s * (0.645 + k * 0.004), 0.56 + k * 0.042, -0.84, buggyRig);
      coil.rotation.x = Math.PI / 2;
      coil.rotation.y = s * 0.14;
    }
  }

  // Tubular dash bar + slim matte motorsport driver pod + 7-LED RPM shift bar
  tube([[-0.78, 0.84, -0.14], [0, 0.84, -0.14], [0.78, 0.84, -0.14]], 0.024, B.cage, buggyRig);
  slab(1.48, 0.42, 0.05, 0.02, B.cage, 0, 0.52, -0.22, buggyRig);
  const pod = slab(0.42, 0.15, 0.05, 0.016, B.cage, -0.34, 0.92, -0.02, buggyRig, 0.005);
  pod.rotation.x = -0.08;
  const buggyCluster = add(new THREE.PlaneGeometry(0.38, 0.132), panelMat, -0.34, 0.92, 0.016, buggyRig);
  buggyCluster.rotation.x = -0.08;

  const buggyShiftLeds = [];
  const ledColors = [0x22e06b, 0x22e06b, 0x22e06b, 0xffd026, 0xffa01a, 0xff3b2f, 0xff2218];
  slab(0.24, 0.026, 0.016, 0.006, B.suede, -0.34, 1.008, 0.012, buggyRig, 0.003);
  for (let i = 0; i < 7; i++) {
    const lm = new THREE.MeshBasicMaterial({ color: i < 3 ? 0x0e331e : i < 5 ? 0x3b2d0a : 0x3b110f });
    const led = add(new THREE.CircleGeometry(0.0085, 10), lm, -0.34 + (i - 3) * 0.030, 1.008, 0.025, buggyRig);
    buggyShiftLeds.push({ mesh: led, mat: lm, onHex: ledColors[i], dimHex: i < 3 ? 0x0e331e : i < 5 ? 0x3b2d0a : 0x3b110f, threshold: 0.40 + i * 0.08 });
  }

  // Center-stack GPS tablet + switch plate (shifted cleanly to x=+0.05!)
  const gpsMount = new THREE.Group();
  gpsMount.position.set(0.06, 0.92, 0.01);
  gpsMount.rotation.y = -0.15;
  gpsMount.rotation.x = -0.08;
  buggyRig.add(gpsMount);
  slab(0.28, 0.16, 0.018, 0.012, B.cage, 0, 0, 0, gpsMount, 0.004);
  add(new THREE.PlaneGeometry(0.256, 0.140), mapMat, 0, 0, 0.016, gpsMount);

  tube([[0.40, 0.84, -0.06], [0.43, 0.84, 0.04], [0.64, 0.84, 0.04], [0.68, 0.84, -0.06]], 0.013, B.paint, buggyRig);

  // Flat-bottom suede competition steering wheel
  const buggyTilt = new THREE.Group();
  buggyTilt.position.set(-0.34, 0.78, 0.30);
  buggyTilt.rotation.x = -0.26;
  buggyRig.add(buggyTilt);

  const buggyWheelGroup = new THREE.Group();
  buggyTilt.add(buggyWheelGroup);
  const rimArc = add(new THREE.TorusGeometry(0.150, 0.018, 14, 44, Math.PI * 1.56), B.suede, 0, 0, 0, buggyWheelGroup);
  rimArc.rotation.z = -Math.PI * 0.28;
  add(new THREE.BoxGeometry(0.204, 0.030, 0.032), B.suede, 0, -0.116, 0, buggyWheelGroup);
  const bStripe = add(new THREE.TorusGeometry(0.150, 0.019, 10, 8, 0.16), B.paint, 0, 0, 0, buggyWheelGroup);
  bStripe.rotation.z = Math.PI / 2 - 0.08;
  for (const a of [0.12, Math.PI - 0.12, -Math.PI / 2]) {
    const sp = add(new THREE.BoxGeometry(0.116, 0.026, 0.011), B.alum, Math.cos(a) * 0.074, Math.sin(a) * 0.074, -0.004, buggyWheelGroup);
    sp.rotation.z = a;
  }
  const bHub = add(new THREE.CylinderGeometry(0.045, 0.050, 0.032, 20), M.carbon, 0, 0, 0.007, buggyWheelGroup);
  bHub.rotation.x = Math.PI / 2;
  const bCap = add(new THREE.CylinderGeometry(0.018, 0.018, 0.008, 16), B.paint, 0, 0, 0.026, buggyWheelGroup);
  bCap.rotation.x = Math.PI / 2;
  for (const sx of [-0.088, 0.088]) {
    add(new THREE.BoxGeometry(0.018, 0.058, 0.006), B.alum, sx, 0.012, -0.024, buggyWheelGroup);
  }
  const bCol = add(new THREE.CylinderGeometry(0.024, 0.026, 0.28, 12), B.cage, 0, 0, -0.16, buggyTilt);
  bCol.rotation.x = Math.PI / 2;

  const buggyShifterGroup = new THREE.Group();
  buggyShifterGroup.position.set(0.01, 0.46, 0.24);
  buggyRig.add(buggyShifterGroup);
  tube([[0, 0, 0], [0, 0.28, 0.02]], 0.010, B.alum, buggyShifterGroup);
  add(new THREE.CylinderGeometry(0.018, 0.015, 0.085, 12), B.harness, 0, 0.31, 0.022, buggyShifterGroup);

  async function loadSuvCockpit() {
    return true;
  }

  renderPanel(0, 0.9, '1', 0, 0, 0);
  renderGps('Gate', 0, 0, false);

  let _smoothSteer = 0;
  let _activeVeh = 'jeep';
  let _panelTimer = 0.1;
  let _gpsTimer = 0.2;
  let _curRpmK = 0.9;
  let _curKmh = 0;
  let _lastPanelKey = '';
  let _lastGpsKey = '';
  let _isInteriorView = false;

  function setInteriorView(isInterior) {
    _isInteriorView = Boolean(isInterior);
    const useLux = _activeVeh === 'flagship' || _activeVeh === 'monarch';
    if (flagshipDriverBack) {
      flagshipDriverBack.visible = !(_isInteriorView && useLux);
    }
    if (procDriverBack) {
      procDriverBack.visible = !(_isInteriorView && !useLux && _activeVeh !== 'buggy');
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

    const useLuxury = vehicleId === 'flagship' || vehicleId === 'monarch';
    const useBuggy = vehicleId === 'buggy';
    procGroup.visible = !useLuxury && !useBuggy;
    flagshipRig.visible = useLuxury;
    buggyRig.visible = useBuggy;
    setInteriorView(_isInteriorView);
  }

  function update(dt, steerTarget, vs, inRain = false, telemetry = null) {
    void inRain;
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

    const wantKmh = telemetry && Number.isFinite(telemetry.kmh) ? telemetry.kmh : Math.abs((vs && vs.v) || 0) * 3.6;
    const wantRpmK = telemetry && Number.isFinite(telemetry.rpmK) ? telemetry.rpmK : 0.9;
    _curKmh += (wantKmh - _curKmh) * Math.min(1, safeDt * 14);
    _curRpmK += (wantRpmK - _curRpmK) * Math.min(1, safeDt * 14);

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
    getShakeAmount: () => (_curRpmK / 7.2) * 0.0014,
    update,
  };
}
