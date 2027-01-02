/**
 * Procedural Playful Adventure Course System for Kashmir Rally (Valley & Dense Forest).
 *
 * Exports pure deterministic layout/physics helpers (Node-testable, zero Three.js dependency)
 * plus a procedural PBR Three.js r128 builder that creates:
 *  - Drivable Wooden Stunt Launch Ramps (parabolic takeoff lip + chevron rails + truss struts)
 *  - Elevated Timber Adventure Bridges (spanning river crossings as a fast high-line vs river ford!)
 *  - Animated Turbo Speed-Boost Chevron Pads (flush on terrain, triggers physics boost surge!)
 *  - Floating Spinning Gold Adventure Stars / Rally Coins (along racing lines + mid-air jump arcs!)
 *  - Vibrant Rally Landmark Banner Arches & Pennant Flags framing jumps, starts, and river crossings!
 *
 * Zero external GLB files — 100% crisp procedural mobile PBR.
 */

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Hand-authored adventurous set-pieces aligned directly along real route tangents.
 * Convention: yaw=0 faces -Z (matches vehicle heading=0 in Kashmir Rally!).
 */
function headingFromVec(dx, dz) {
  return Math.atan2(dx, -dz);
}

/** Build a ramp/bridge spec from start (x0,z0) to end (x1,z1) on a road curve. */
function makeDeck(x0, z0, x1, z1, width, peakH, kind = 'ramp') {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const len = Math.hypot(dx, dz) || 1;
  const cx = (x0 + x1) * 0.5;
  const cz = (z0 + z1) * 0.5;
  const yaw = headingFromVec(dx, dz);
  const fx = dx / len;
  const fz = dz / len;
  const rx = -fz;
  const rz = fx;
  return { cx, cz, x0, z0, x1, z1, len, width, halfW: width * 0.5, peakH, yaw, fx, fz, rx, rz, kind };
}

function makePad(x, z, tx, tz, strength = 1.0, len = 10.5, width = 5.4) {
  const dl = Math.hypot(tx, tz) || 1;
  const fx = tx / dl;
  const fz = tz / dl;
  const rx = -fz;
  const rz = fx;
  return { x, z, fx, fz, rx, rz, yaw: headingFromVec(fx, fz), strength, len, width, halfL: len * 0.5, halfW: width * 0.5 };
}

function makeArch(x, z, tx, tz, label = 'RALLY', color = '#ff6a1a', width = 12.2, height = 7.4) {
  const dl = Math.hypot(tx, tz) || 1;
  const fx = tx / dl;
  const fz = tz / dl;
  return { x, z, fx, fz, yaw: headingFromVec(fx, fz), label, color, width, height };
}

/** Generate playful ribbon of gold stars from (x0,z0) to (x1,z1) with optional parabolic jump arc. */
function makeCoinLine(x0, z0, x1, z1, count, baseLift = 1.25, arcPeak = 0) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const arc = arcPeak > 0 ? Math.sin(t * Math.PI) * arcPeak : 0;
    out.push({
      x: x0 + (x1 - x0) * t,
      z: z0 + (z1 - z0) * t,
      lift: baseLift + arc,
      value: arcPeak > 1.2 ? 35 : 25,
      isAirBonus: arcPeak > 1.2,
    });
  }
  return out;
}

/**
 * Generates deterministic adventure course layout tailored to Valley or Dense Forest.
 * Every spawn sightline immediately frames a Rally Arch, Boost Pad, Gold Star trail, and Stunt Ramp!
 */
export function buildAdventureLayout(mapId = 'valley') {
  if (mapId === 'forest') {
    const ramps = [
      // Immediate Spawn vista jump on F0 canopy spine!
      makeDeck(1, 134, 4, 118, 6.2, 2.75, 'ramp'),
      // Mid-spine forest jump approaching central river crossing
      makeDeck(6, 52, 9, 36, 6.0, 2.65, 'ramp'),
      // North canopy kicker returning south
      makeDeck(-8, -112, -16, -128, 6.0, 2.55, 'ramp'),
      // East rapids high-speed launch
      makeDeck(174, 42, 186, 26, 6.2, 2.85, 'ramp'),
      // West swamp jump skipping the deep bog!
      makeDeck(-154, 96, -168, 78, 6.4, 2.95, 'ramp'),
      // Timber Adventure Bridge spanning the Dense Forest river crossing (alternate right side high-line)
      makeDeck(-14, 18, -14, -22, 5.6, 2.9, 'bridge'),
      // Second Timber Bridge on East rapids
      makeDeck(142, 16, 146, -24, 5.6, 2.7, 'bridge'),
    ];

    const boostPads = [
      // Right ahead of spawn so players feel instant thrill!
      makePad(0.5, 150, 1, -10, 1.05),
      makePad(5, 76, 1, -10, 1.0),
      makePad(-4, -56, -1, -10, 1.0),
      makePad(72, 156, 10, -2, 1.05),
      makePad(162, 68, 6, -10, 1.15),
      makePad(118, -108, -10, -2, 1.05),
      makePad(-98, -126, -10, 4, 1.0),
      makePad(-164, -36, -2, 10, 1.1),
      makePad(-138, 126, 10, 4, 1.1),
      makePad(18, 96, 1, -10, 1.0),
    ];

    const arches = [
      makeArch(0, 158, 0, -1, 'CANOPY START', '#ff6a1a', 12.6, 7.6),
      makeArch(2, 104, 2, -16, 'BIG AIR', '#ffb703', 12.2, 7.4),
      makeArch(-14, 0, 0, -1, 'RIVER BRIDGE', '#14b8a6', 12.0, 7.2),
      makeArch(176, 56, 12, -16, 'TURBO ZONE', '#06b6d4', 12.4, 7.4),
      makeArch(-158, 104, -14, -18, 'BOG JUMP', '#f59e0b', 12.6, 7.6),
      makeArch(-10, -138, -8, -16, 'SUMMIT LOOP', '#ef4444', 12.2, 7.4),
    ];

    const coins = [
      ...makeCoinLine(0.3, 155, 2.5, 136, 4, 1.2, 0),
      ...makeCoinLine(4, 118, 7, 96, 4, 2.8, 2.6), // air arc over spawn jump!
      ...makeCoinLine(5, 86, 6, 56, 4, 1.2, 0),
      ...makeCoinLine(9, 36, 12, 14, 4, 2.5, 2.3),
      ...makeCoinLine(-14, 12, -14, -16, 4, 3.6, 0.4), // across timber bridge!
      ...makeCoinLine(162, 64, 174, 44, 3, 1.2, 0),
      ...makeCoinLine(186, 26, 198, 4, 4, 2.8, 2.8),
      ...makeCoinLine(144, 10, 145, -18, 3, 3.5, 0.4),
      ...makeCoinLine(-144, 114, -154, 98, 3, 1.2, 0),
      ...makeCoinLine(-168, 78, -182, 56, 4, 2.9, 2.9),
      ...makeCoinLine(-8, -98, -16, -124, 3, 1.8, 1.4),
      ...makeCoinLine(44, 164, 102, 148, 5, 1.2, 0),
      ...makeCoinLine(112, -110, 48, -126, 5, 1.2, 0),
    ];

    return { mapId: 'forest', ramps, boostPads, arches, coins };
  }

  // Default: Himalayan Valley (Levels 1–10) — unforgettable playful playground right from spawn (0, 128) heading North!
  const ramps = [
    // Iconic Spawn vista stunt ramp on R1 spine right ahead of Village Warmup start!
    makeDeck(2.5, 92, 4.5, 76, 6.4, 2.85, 'ramp'),
    // River Ford launch ramp (alternative jump or hit the splash right next to it!)
    makeDeck(6.5, 44, 8.5, 28, 6.2, 2.9, 'ramp'),
    // Fast East Terrace jump on R0/R2 corniche
    makeDeck(158, 74, 170, 56, 6.2, 2.75, 'ramp'),
    // NE Rock Garden launch on R3 approaching Snow Temple
    makeDeck(186, -148, 176, -168, 6.2, 2.8, 'ramp'),
    // West Waterfall Cliff mega-kicker on R5
    makeDeck(-236, 16, -242, -4, 6.4, 3.05, 'ramp'),
    // SW Jungle Loop roller jump on R4
    makeDeck(-112, 152, -128, 168, 6.2, 2.65, 'ramp'),
    // Elevated Curved Timber Adventure Bridge spanning the main central river beside the ford!
    makeDeck(-6, 18, -6, -22, 5.8, 3.1, 'bridge'),
    // Second Timber Creek Bridge on the East valley return loop
    makeDeck(174, 2, 174, -36, 5.6, 2.65, 'bridge'),
  ];

  const boostPads = [
    // Immediate welcome boost pad right in front of Valley spawn!
    makePad(1.2, 108, 2.5, -18, 1.05, 11.5, 5.6),
    makePad(5.2, 60, 1.5, -16, 1.05),
    makePad(10.5, -52, 2, -16, 1.0),
    makePad(58, 124, 14, -2, 1.05),
    makePad(134, 96, 12, -10, 1.0),
    makePad(168, -28, -4, -14, 1.15),
    makePad(72, -118, -14, -4, 1.05),
    makePad(-66, -112, -12, 8, 1.05),
    makePad(-156, 12, 1, 14, 1.1),
    makePad(-108, 126, 12, 2, 1.05),
  ];

  const arches = [
    // Placed cleanly past the village bunting flags so lettering reads 100% unobstructed from spawn!
    makeArch(1.4, 102.5, 2.0, -16, 'VALLEY RALLY', '#ff6a1a', 13.0, 7.2),
    makeArch(4.8, 66, 2.0, -16, 'STUNT JUMP', '#ffb703', 12.6, 7.8),
    makeArch(-6, -2, 0, -1, 'TIMBER BRIDGE', '#14b8a6', 12.2, 7.4),
    makeArch(166, 62, 12, -18, 'TURBO LANE', '#06b6d4', 12.4, 7.4),
    makeArch(8, -124, -12, -6, 'SUMMIT GATE', '#ef4444', 12.6, 7.6),
    makeArch(-154, 48, 0, -1, 'CANYON RUN', '#f59e0b', 12.4, 7.4),
  ];

  const coins = [
    // Immediate sightline ribbon leading cleanly under the arch & across the turbo pad!
    ...makeCoinLine(0.6, 119, 2.2, 95, 4, 1.25, 0),
    // Sparkling mid-air arc over the Spawn Stunt Ramp!
    ...makeCoinLine(4.5, 76, 6.5, 54, 4, 2.9, 2.8),
    // Second stunt arc approaching the river!
    ...makeCoinLine(8.5, 28, 10.0, 6, 4, 2.9, 2.9),
    // High-line bridge bonus stars!
    ...makeCoinLine(-6, 14, -6, -18, 5, 3.7, 0.45),
    // North spine chase ribbon
    ...makeCoinLine(10, -40, 14, -92, 4, 1.25, 0),
    // East cornice & jump arc
    ...makeCoinLine(44, 124, 118, 104, 5, 1.25, 0),
    ...makeCoinLine(170, 56, 182, 34, 4, 2.75, 2.6),
    ...makeCoinLine(174, -4, 174, -30, 3, 3.4, 0.4),
    // Snow Temple ramp arc
    ...makeCoinLine(176, -168, 162, -194, 4, 2.85, 2.7),
    // West Waterfall Cliff mega jump arc
    ...makeCoinLine(-242, -4, -246, -32, 4, 3.1, 3.2),
    // SW Jungle Loop line
    ...makeCoinLine(-128, 168, -144, 184, 4, 2.6, 2.2),
    // Return ring ribbon
    ...makeCoinLine(-102, 126, -32, 128, 4, 1.25, 0),
  ];

  return { mapId: 'valley', ramps, boostPads, arches, coins };
}

/**
 * Pure deck elevation sampler: returns elevated drivable height if (x, z) is on any ramp or bridge.
 * Ramps follow a smooth parabolic takeoff curve with a crisp lip so vehicles soar cleanly into the air!
 * Bridges rise gently on both ends into a solid elevated flat deck above water.
 */
export function sampleRampDeck(x, z, ramps, baseTerrainH = 0, hAtFn = null) {
  if (!ramps || !ramps.length) return { onRamp: false, height: baseTerrainH, kind: null };
  let bestH = baseTerrainH;
  let onDeck = false;
  let hitKind = null;

  for (let i = 0; i < ramps.length; i++) {
    const r = ramps[i];
    const dx = x - r.cx;
    const dz = z - r.cz;
    const u = dx * r.fx + dz * r.fz; // longitudinal [-len/2 .. +len/2]
    const v = dx * r.rx + dz * r.rz; // lateral [-halfW .. +halfW]
    if (Math.abs(v) > r.halfW + 0.15) continue;
    const halfL = r.len * 0.5;
    if (u < -halfL - 0.15 || u > halfL + 0.15) continue;

    const t = clamp((u + halfL) / r.len, 0, 1);
    let deckY = baseTerrainH;
    if (r.kind === 'bridge') {
      const h0 = hAtFn ? hAtFn(r.x0, r.z0) : baseTerrainH;
      const h1 = hAtFn ? hAtFn(r.x1, r.z1) : baseTerrainH;
      const endBase = h0 + (h1 - h0) * t;
      const archLift = Math.sin(t * Math.PI) * r.peakH;
      deckY = endBase + archLift;
    } else {
      // Smooth concave-up kicker ramp anchored to entry terrain height (h0)
      const h0 = hAtFn ? hAtFn(r.x0, r.z0) : baseTerrainH;
      const hEnd = hAtFn ? Math.max(h0, hAtFn(r.x1, r.z1) - 0.4) : h0;
      const slopeBase = h0 + (hEnd - h0) * t;
      const curve = t * t * (1.25 - 0.25 * t); // smooth approach -> steep playful launch lip!
      deckY = slopeBase + r.peakH * curve;
    }

    if (deckY > bestH - 0.08) {
      bestH = Math.max(bestH, deckY);
      onDeck = true;
      hitKind = r.kind;
    }
  }
  return { onRamp: onDeck, height: bestH, kind: hitKind };
}

/** Fast boolean check used by physics crest-clamp exemption so stunt ramps truly launch! */
export function isOnAdventureRamp(x, z, ramps) {
  if (!ramps || !ramps.length) return false;
  for (let i = 0; i < ramps.length; i++) {
    const r = ramps[i];
    if (r.kind !== 'ramp') continue;
    const dx = x - r.cx;
    const dz = z - r.cz;
    const u = dx * r.fx + dz * r.fz;
    const v = dx * r.rx + dz * r.rz;
    if (Math.abs(u) <= r.len * 0.5 + 0.4 && Math.abs(v) <= r.halfW + 0.2) return true;
  }
  return false;
}

/** Returns boost pad strength (>0) if vehicle tires overlap any glowing turbo chevron pad. */
export function findBoostPadHit(x, z, boostPads) {
  if (!boostPads || !boostPads.length) return 0;
  for (let i = 0; i < boostPads.length; i++) {
    const p = boostPads[i];
    const dx = x - p.x;
    const dz = z - p.z;
    const u = dx * p.fx + dz * p.fz;
    const v = dx * p.rx + dz * p.rz;
    if (Math.abs(u) <= p.halfL && Math.abs(v) <= p.halfW) return p.strength;
  }
  return 0;
}

/** Checks floating star/coin pickups within generous playful trigger radius (works mid-air too!). */
export function checkCoinPickups(x, y, z, coinsState, radius = 3.2) {
  const picked = [];
  if (!coinsState || !coinsState.length) return picked;
  const r2 = radius * radius;
  for (let i = 0; i < coinsState.length; i++) {
    const c = coinsState[i];
    if (c.collected) continue;
    const dx = x - c.x;
    const dz = z - c.z;
    const dy = (y + 1.0) - c.worldY;
    if (dx * dx + dz * dz <= r2 && Math.abs(dy) <= 3.6) {
      c.collected = true;
      picked.push(c);
    }
  }
  return picked;
}

/* ─────────────────────────── Procedural PBR Canvas Textures ─────────────────────────── */

function makeChevronCanvasTex(THREE, bgHex, stripeHex, repeatY = 1) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = stripeHex;
  for (let i = -2; i < 6; i++) {
    const y = i * 64;
    ctx.beginPath();
    ctx.moveTo(0, y + 40);
    ctx.lineTo(128, y + 6);
    ctx.lineTo(256, y + 40);
    ctx.lineTo(256, y + 64);
    ctx.lineTo(128, y + 30);
    ctx.lineTo(0, y + 64);
    ctx.closePath();
    ctx.fill();
  }
  // Crisp outer edge glow stripes
  ctx.fillStyle = '#ffffff';
  ctx.globalAlpha = 0.72;
  ctx.fillRect(10, 0, 10, 256);
  ctx.fillRect(236, 0, 10, 256);
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, repeatY);
  tex.encoding = THREE.sRGBEncoding;
  return tex;
}

function makeTimberPlankTex(THREE) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#6d4c32';
  ctx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 12; row++) {
    const y = (row * 256) / 12;
    const h = 256 / 12;
    const shade = 0.86 + ((row * 37) % 19) * 0.014;
    ctx.fillStyle = `rgb(${Math.round(118 * shade)},${Math.round(80 * shade)},${Math.round(48 * shade)})`;
    ctx.fillRect(0, y + 1, 256, h - 2);
    ctx.fillStyle = 'rgba(28,16,8,0.45)';
    ctx.fillRect(0, y, 256, 2);
    // Subtle wood grain lines
    ctx.strokeStyle = 'rgba(42,24,10,0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, y + h * 0.45);
    ctx.bezierCurveTo(85, y + h * 0.25, 170, y + h * 0.72, 256, y + h * 0.4);
    ctx.stroke();
  }
  // Bold motorsport yellow/orange chevron stripes + side curb paint right onto ramp deck!
  ctx.fillStyle = '#ffb703';
  ctx.fillRect(0, 0, 18, 256);
  ctx.fillRect(238, 0, 18, 256);
  ctx.fillStyle = '#ff6a1a';
  ctx.globalAlpha = 0.85;
  for (let i = 0; i < 3; i++) {
    const cy = 36 + i * 86;
    ctx.beginPath();
    ctx.moveTo(46, cy + 44);
    ctx.lineTo(128, cy);
    ctx.lineTo(210, cy + 44);
    ctx.lineTo(210, cy + 68);
    ctx.lineTo(128, cy + 24);
    ctx.lineTo(46, cy + 68);
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 1);
  tex.encoding = THREE.sRGBEncoding;
  return tex;
}

function makeBannerTex(THREE, label, accentColor) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#141923';
  ctx.fillRect(0, 0, 512, 128);
  // Checkered motorsport endcaps
  for (let side = 0; side < 2; side++) {
    const ox = side === 0 ? 0 : 448;
    for (let cy = 0; cy < 4; cy++) {
      for (let cx = 0; cx < 2; cx++) {
        ctx.fillStyle = (cx + cy) % 2 === 0 ? '#f8fafc' : '#0f172a';
        ctx.fillRect(ox + cx * 32, cy * 32, 32, 32);
      }
    }
  }
  // Accent bars
  ctx.fillStyle = accentColor;
  ctx.fillRect(64, 0, 384, 10);
  ctx.fillRect(64, 118, 384, 10);
  // Crisp headline text with drop shadow
  ctx.shadowColor = 'rgba(0,0,0,0.85)';
  ctx.shadowBlur = 8;
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 44px "Inter", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 256, 66);

  const tex = new THREE.CanvasTexture(c);
  tex.encoding = THREE.sRGBEncoding;
  return tex;
}

/* ─────────────────────────── Procedural PBR 3D Builder ─────────────────────────── */

export function createAdventureCourse3D(THREE, parentGroup, layout, hAt, { maxAniso = 2 } = {}) {
  const root = new THREE.Group();
  parentGroup.add(root);

  const woodTex = makeTimberPlankTex(THREE);
  if (woodTex) woodTex.anisotropy = Math.min(4, maxAniso);
  const rampDeckMat = new THREE.MeshStandardMaterial({
    map: woodTex,
    color: 0xffffff,
    roughness: 0.78,
    metalness: 0.04,
  });
  const boostTex = makeChevronCanvasTex(THREE, '#072a36', '#00f0ff', 2.4);
  if (boostTex) boostTex.anisotropy = Math.min(4, maxAniso);
  const boostMat = new THREE.MeshStandardMaterial({
    map: boostTex,
    emissive: new THREE.Color(0x00d8ff),
    emissiveMap: boostTex,
    emissiveIntensity: 0.95,
    roughness: 0.35,
    metalness: 0.25,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const railYellowMat = new THREE.MeshStandardMaterial({ color: 0xffb703, roughness: 0.42, metalness: 0.18 });
  const railOrangeMat = new THREE.MeshStandardMaterial({ color: 0xff5a1f, roughness: 0.42, metalness: 0.16 });
  const trussDarkMat = new THREE.MeshStandardMaterial({ color: 0x262c36, roughness: 0.52, metalness: 0.72 });
  const postWoodMat = new THREE.MeshStandardMaterial({ color: 0x4b3320, roughness: 0.9, metalness: 0.02 });
  const coinGoldMat = new THREE.MeshStandardMaterial({
    color: 0xffd02b,
    emissive: new THREE.Color(0xff9a00),
    emissiveIntensity: 0.55,
    roughness: 0.22,
    metalness: 0.88,
  });
  const coinHaloMat = new THREE.MeshBasicMaterial({
    color: 0xffe875,
    transparent: true,
    opacity: 0.45,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const pennantColors = [0xff5a1f, 0xffd02b, 0x06b6d4, 0xef4444, 0x22c55e];
  const pennantMats = pennantColors.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, side: THREE.DoubleSide }));

  // 1. Drivable Wooden Stunt Ramps & Elevated Timber Bridges (matched 1:1 with sampleRampDeck!)
  for (let i = 0; i < layout.ramps.length; i++) {
    const r = layout.ramps[i];
    const segs = r.kind === 'bridge' ? 14 : 10;
    const h0 = hAt(r.x0, r.z0);
    const hEnd = r.kind === 'bridge' ? hAt(r.x1, r.z1) : Math.max(h0, hAt(r.x1, r.z1) - 0.4);
    const deckThick = 0.42;

    const grp = new THREE.Group();
    const pos = [];
    const uv = [];
    const idx = [];
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const lx = r.x0 + (r.x1 - r.x0) * t;
      const lz = r.z0 + (r.z1 - r.z0) * t;
      const deckY = r.kind === 'bridge'
        ? h0 + (hEnd - h0) * t + Math.sin(t * Math.PI) * r.peakH
        : h0 + (hEnd - h0) * t + r.peakH * (t * t * (1.25 - 0.25 * t));

      const leftX = lx - r.rx * r.halfW;
      const leftZ = lz - r.rz * r.halfW;
      const rightX = lx + r.rx * r.halfW;
      const rightZ = lz + r.rz * r.halfW;

      // Top face vertices
      pos.push(leftX, deckY, leftZ, rightX, deckY, rightZ);
      uv.push(0, t * 2, 1, t * 2);
      // Bottom skirt vertices for solid silhouette
      pos.push(leftX, deckY - deckThick, leftZ, rightX, deckY - deckThick, rightZ);
      uv.push(0, t * 2, 1, t * 2);

      if (s < segs) {
        const a = s * 4;
        const b = (s + 1) * 4;
        // Top deck
        idx.push(a, b, a + 1, a + 1, b, b + 1);
        // Side skirts
        idx.push(a, a + 2, b, b, a + 2, b + 2);
        idx.push(a + 1, b + 1, a + 3, a + 3, b + 1, b + 3);
        // Underside
        idx.push(a + 2, a + 3, b + 2, b + 2, a + 3, b + 3);
      }
      // Lip backcap on ramps
      if (r.kind === 'ramp' && s === segs) {
        const baseG = Math.min(hAt(leftX, leftZ), hAt(rightX, rightZ)) - 0.6;
        const c = pos.length / 3;
        pos.push(leftX, baseG, leftZ, rightX, baseG, rightZ);
        uv.push(0, 0, 1, 0);
        idx.push(s * 4, s * 4 + 1, c, c, s * 4 + 1, c + 1);
      }

      // Supporting truss/timber pilings & side safety guardrails
      if (s > 0 && s % 2 === 0) {
        for (const side of [-1, 1]) {
          const px = lx + r.rx * (r.halfW - 0.16) * side;
          const pz = lz + r.rz * (r.halfW - 0.16) * side;
          const groundY = hAt(px, pz) - 0.7;
          const strutH = Math.max(0.4, deckY - groundY);
          const strut = new THREE.Mesh(
            new THREE.BoxGeometry(r.kind === 'bridge' ? 0.36 : 0.28, strutH, r.kind === 'bridge' ? 0.36 : 0.28),
            r.kind === 'bridge' ? postWoodMat : trussDarkMat
          );
          strut.position.set(px, groundY + strutH * 0.5, pz);
          strut.castShadow = true;
          strut.receiveShadow = true;
          grp.add(strut);

          // Curb / guardrail post
          const bollardH = r.kind === 'bridge' ? 1.15 : 0.58;
          const bollard = new THREE.Mesh(
            new THREE.BoxGeometry(0.24, bollardH, 0.24),
            s >= segs - 2 && r.kind === 'ramp' ? railOrangeMat : railYellowMat
          );
          bollard.position.set(px, deckY + bollardH * 0.5, pz);
          grp.add(bollard);
        }
      }
    }

    const deckGeo = new THREE.BufferGeometry();
    deckGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    deckGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    deckGeo.setIndex(idx);
    deckGeo.computeVertexNormals();
    const deckMesh = new THREE.Mesh(deckGeo, rampDeckMat);
    deckMesh.receiveShadow = true;
    deckMesh.castShadow = true;
    grp.add(deckMesh);

    // Bright yellow/orange glowing ramp lip strip so drivers read the takeoff cleanly from far away!
    if (r.kind === 'ramp') {
      const lipY = h0 + (hEnd - h0) + r.peakH + 0.04;
      const lip = new THREE.Mesh(
        new THREE.BoxGeometry(r.width + 0.16, 0.14, 0.72),
        new THREE.MeshStandardMaterial({
          color: 0xffb703,
          emissive: new THREE.Color(0xff6a00),
          emissiveIntensity: 0.65,
          roughness: 0.3,
        })
      );
      lip.position.set(r.x1 - r.fx * 0.32, lipY, r.z1 - r.fz * 0.32);
      lip.rotation.y = r.yaw;
      grp.add(lip);

      // Pair of tall motorsport flags marking the ramp lip
      for (const side of [-1, 1]) {
        const fx = r.x1 + r.rx * (r.halfW + 0.45) * side;
        const fz = r.z1 + r.rz * (r.halfW + 0.45) * side;
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 4.2, 6), trussDarkMat);
        pole.position.set(fx, lipY - 0.8 + 2.1, fz);
        grp.add(pole);
        const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.72), side > 0 ? railOrangeMat : railYellowMat);
        flag.material.side = THREE.DoubleSide;
        flag.position.set(fx + r.rx * 0.75 * side, lipY + 2.9, fz + r.rz * 0.75 * side);
        flag.rotation.y = r.yaw + Math.PI * 0.5;
        grp.add(flag);
      }
    } else {
      // Side cable top rails along bridge deck for safety & unmistakable silhouette
      const railPointsL = [];
      const railPointsR = [];
      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        const lx = r.x0 + (r.x1 - r.x0) * t;
        const lz = r.z0 + (r.z1 - r.z0) * t;
        const deckY = h0 + (hEnd - h0) * t + Math.sin(t * Math.PI) * r.peakH + 1.08;
        railPointsL.push(new THREE.Vector3(lx - r.rx * (r.halfW - 0.16), deckY, lz - r.rz * (r.halfW - 0.16)));
        railPointsR.push(new THREE.Vector3(lx + r.rx * (r.halfW - 0.16), deckY, lz + r.rz * (r.halfW - 0.16)));
      }
      for (const pts of [railPointsL, railPointsR]) {
        const tube = new THREE.Mesh(
          new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.09, 5, false),
          railYellowMat
        );
        grp.add(tube);
      }
    }

    root.add(grp);
  }

  // 2. Animated Turbo Speed-Boost Chevron Pads (raised cleanly above road chord with side curbs!)
  for (let i = 0; i < layout.boostPads.length; i++) {
    const p = layout.boostPads[i];
    const segs = 8;
    const pos = [];
    const uv = [];
    const idx = [];
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const u = (t - 0.5) * p.len;
      const cx = p.x + p.fx * u;
      const cz = p.z + p.fz * u;
      const lx = cx - p.rx * p.halfW;
      const lz = cz - p.rz * p.halfW;
      const rx = cx + p.rx * p.halfW;
      const rz = cz + p.rz * p.halfW;
      const baseCenterY = Math.max(hAt(lx, lz), hAt(cx, cz), hAt(rx, rz));
      pos.push(lx, baseCenterY + 0.16, lz, rx, baseCenterY + 0.16, rz);
      uv.push(0, t, 1, t);
      if (s < segs) {
        const a = s * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const padMeshMat = boostMat.clone();
    padMeshMat.side = THREE.DoubleSide;
    const mesh = new THREE.Mesh(geo, padMeshMat);
    mesh.receiveShadow = true;
    root.add(mesh);

    // Side glowing marker beacons so players spot turbo pads ahead from 100m!
    for (const side of [-1, 1]) {
      const bx = p.x + p.rx * (p.halfW + 0.35) * side;
      const bz = p.z + p.rz * (p.halfW + 0.35) * side;
      const by = hAt(bx, bz);
      const pod = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.85, 0.32),
        new THREE.MeshStandardMaterial({
          color: 0x06b6d4,
          emissive: new THREE.Color(0x00e5ff),
          emissiveIntensity: 0.9,
          roughness: 0.25,
        })
      );
      pod.position.set(bx, by + 0.42, bz);
      root.add(pod);
    }
  }

  // 3. Vibrant Rally Festival Banner Arches & Pennant Flags
  const pennants = [];
  for (let i = 0; i < layout.arches.length; i++) {
    const a = layout.arches[i];
    const ag = new THREE.Group();
    const baseY = hAt(a.x, a.z);
    ag.position.set(a.x, baseY, a.z);
    ag.rotation.y = a.yaw;

    const hw = a.width * 0.5;
    for (const side of [-1, 1]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.65, a.height, 0.65), trussDarkMat);
      col.position.set(hw * side, a.height * 0.5 - 0.5, 0);
      col.castShadow = true;
      ag.add(col);
      const sleeve = new THREE.Mesh(
        new THREE.BoxGeometry(0.76, 1.8, 0.76),
        new THREE.MeshStandardMaterial({ color: a.color, roughness: 0.45 })
      );
      sleeve.position.set(hw * side, 0.85, 0);
      ag.add(sleeve);
    }

    const bannerTex = makeBannerTex(THREE, a.label, a.color);
    const bannerMat = new THREE.MeshStandardMaterial({
      map: bannerTex,
      roughness: 0.42,
      metalness: 0.1,
      emissive: new THREE.Color(a.color),
      emissiveIntensity: 0.14,
      side: THREE.DoubleSide,
    });
    const beam = new THREE.Mesh(new THREE.BoxGeometry(a.width + 0.8, 1.85, 0.42), bannerMat);
    beam.position.y = a.height - 0.85;
    beam.castShadow = true;
    ag.add(beam);

    // Waving colorful triangle pennants strung along top of banner
    const flagCount = 7;
    for (let f = 0; f < flagCount; f++) {
      const fx = -hw + 1.0 + ((a.width - 2.0) * f) / (flagCount - 1);
      const pMesh = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.88, 3), pennantMats[(i + f) % pennantMats.length]);
      pMesh.rotation.z = Math.PI;
      pMesh.scale.z = 0.2;
      pMesh.position.set(fx, a.height + 0.45, 0);
      ag.add(pMesh);
      pennants.push({ mesh: pMesh, phase: i * 1.3 + f * 0.7 });
    }

    root.add(ag);
  }

  // 4. Spinning Glowing Gold Adventure Stars / Rally Coins
  const coinsState = [];
  const starGeo = new THREE.OctahedronGeometry(0.82, 0);
  const haloGeo = new THREE.RingGeometry(0.95, 1.24, 16);
  for (let i = 0; i < layout.coins.length; i++) {
    const c = layout.coins[i];
    const groundY = hAt(c.x, c.z);
    const worldY = groundY + c.lift;
    const cg = new THREE.Group();
    cg.position.set(c.x, worldY, c.z);

    const star = new THREE.Mesh(starGeo, coinGoldMat);
    star.scale.set(1.0, 1.18, 0.46);
    const halo = new THREE.Mesh(haloGeo, coinHaloMat);
    cg.add(star, halo);
    root.add(cg);

    coinsState.push({
      x: c.x,
      z: c.z,
      worldY,
      baseY: worldY,
      value: c.value,
      isAirBonus: c.isAirBonus,
      collected: false,
      popT: 0,
      phase: i * 0.45,
      group: cg,
      star,
      halo,
    });
  }

  function resetCoins() {
    for (let i = 0; i < coinsState.length; i++) {
      const c = coinsState[i];
      c.collected = false;
      c.popT = 0;
      c.group.visible = true;
      c.group.scale.setScalar(1);
      c.group.position.y = c.baseY;
    }
  }

  function update(dt, elapsedSec) {
    // Scroll cyan turbo chevrons briskly forward along pads!
    if (boostTex) {
      boostTex.offset.y = -((elapsedSec * 1.65) % 1);
    }
    // Gentle pennant flutter
    for (let i = 0; i < pennants.length; i++) {
      const pn = pennants[i];
      pn.mesh.rotation.x = Math.sin(elapsedSec * 4.5 + pn.phase) * 0.24;
    }
    // Spin & bob floating adventure stars + snappy pickup burst scale-out
    for (let i = 0; i < coinsState.length; i++) {
      const c = coinsState[i];
      if (!c.collected) {
        c.star.rotation.y = elapsedSec * 2.6 + c.phase;
        c.halo.rotation.y = -elapsedSec * 1.5 + c.phase;
        c.group.position.y = c.baseY + Math.sin(elapsedSec * 3.1 + c.phase) * 0.24;
      } else if (c.group.visible) {
        c.popT += dt * 4.2;
        if (c.popT >= 1) {
          c.group.visible = false;
        } else {
          const sc = 1 + c.popT * 1.45;
          c.group.scale.setScalar(sc);
          c.group.position.y = c.baseY + c.popT * 2.2;
          c.star.rotation.y += dt * 14;
        }
      }
    }
  }

  return {
    root,
    coinsState,
    resetCoins,
    update,
    sampleDeck: (x, z, baseH) => sampleRampDeck(x, z, layout.ramps, baseH, hAt),
    onRampAt: (x, z) => isOnAdventureRamp(x, z, layout.ramps),
    boostPadAt: (x, z) => findBoostPadHit(x, z, layout.boostPads),
    checkPickups: (x, y, z) => checkCoinPickups(x, y, z, coinsState, 3.4),
    totalCoins: () => coinsState.length,
    collectedCount: () => coinsState.reduce((n, c) => n + (c.collected ? 1 : 0), 0),
  };
}
