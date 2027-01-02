/**
 * Persistent 4-wheel surface scratching & tire-track / skid-mark system (Three.js r128 compatible).
 * Leaves smooth, surface-hugging chevron-tread ribbon quads behind FL, FR, RL, RR wheels.
 * Tracks dynamically adapt width, opacity, and color to the surface beneath each wheel:
 * - Packed gravel/dirt road: dark gouged dirt ruts; deep charcoal rubber scuffs on hard brake/drift
 * - Meadow grass/mud: muddy brown-olive churned turf scratches
 * - High-altitude snow: crisp cool-blue compressed snow grooves
 * - Submerged water: skips dry scratches (water wake handles rivers/lakes)
 */
import * as THREE from 'three';

function createTireTreadTexture() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  // Subtle dual-shoulder tread ribbon with soft outer feathering (no giant black ladder gaps)
  const grad = ctx.createLinearGradient(0, 0, size, 0);
  grad.addColorStop(0.0, 'rgba(255,255,255,0.0)');
  grad.addColorStop(0.16, 'rgba(255,255,255,0.38)');
  grad.addColorStop(0.32, 'rgba(255,255,255,0.72)');
  grad.addColorStop(0.46, 'rgba(255,255,255,0.42)');
  grad.addColorStop(0.50, 'rgba(255,255,255,0.28)');
  grad.addColorStop(0.54, 'rgba(255,255,255,0.42)');
  grad.addColorStop(0.68, 'rgba(255,255,255,0.72)');
  grad.addColorStop(0.84, 'rgba(255,255,255,0.38)');
  grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Fine gentle chevron tread modulation (soft alpha variation, not dark cutout stripes)
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = 'rgba(0,0,0,0.24)';
  for (let y = 0; y < size; y += 8) {
    ctx.beginPath();
    ctx.moveTo(16, y);
    ctx.lineTo(58, y + 3);
    ctx.lineTo(58, y + 5.5);
    ctx.lineTo(16, y + 2.5);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(112, y + 4);
    ctx.lineTo(70, y + 7);
    ctx.lineTo(70, y + 9.5);
    ctx.lineTo(112, y + 6.5);
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

export function createTireTrackSystem(scene, { wheelOffsets, maxSegments = 2200 }) {
  const treadTex = createTireTreadTexture();

  // Ring buffer of quads (4 vertices, 6 indices per segment)
  const positions = new Float32Array(maxSegments * 4 * 3);
  const colors = new Float32Array(maxSegments * 4 * 4); // RGBA for smooth per-wheel opacity & intensity
  const uvs = new Float32Array(maxSegments * 4 * 2);
  const indices = new Uint32Array(maxSegments * 6);

  for (let i = 0; i < maxSegments; i++) {
    const vBase = i * 4;
    const iBase = i * 6;
    indices[iBase + 0] = vBase + 0;
    indices[iBase + 1] = vBase + 1;
    indices[iBase + 2] = vBase + 2;
    indices[iBase + 3] = vBase + 1;
    indices[iBase + 4] = vBase + 3;
    indices[iBase + 5] = vBase + 2;
    // Hide uninitialized quads beneath world
    positions[vBase * 3 + 1] = -999;
    positions[(vBase + 1) * 3 + 1] = -999;
    positions[(vBase + 2) * 3 + 1] = -999;
    positions[(vBase + 3) * 3 + 1] = -999;
  }

  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage);
  const colAttr = new THREE.BufferAttribute(colors, 4).setUsage(THREE.DynamicDrawUsage);
  const uvAttr = new THREE.BufferAttribute(uvs, 2).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('color', colAttr);
  geo.setAttribute('uv', uvAttr);
  geo.setIndex(new THREE.BufferAttribute(indices, 1));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: treadTex },
      uFogColor: { value: new THREE.Color(0xa9afa0) },
      uFogNear: { value: 52.0 },
      uFogFar: { value: 210.0 },
      uFogDensity: { value: 0.0044 },
    },
    vertexShader: /* glsl */ `
      attribute vec4 color;
      varying vec2 vUv;
      varying vec4 vTrackColor;
      varying float vFogDepth;
      void main() {
        vUv = uv;
        vTrackColor = color;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vFogDepth = -mvPosition.z;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform vec3 uFogColor;
      uniform float uFogNear;
      uniform float uFogFar;
      uniform float uFogDensity;
      varying vec2 vUv;
      varying vec4 vTrackColor;
      varying float vFogDepth;
      void main() {
        vec4 tex = texture2D(uMap, vUv);
        float a = tex.a * vTrackColor.a;
        float fogF = uFogDensity > 0.0
          ? clamp(1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth), 0.0, 1.0)
          : smoothstep(uFogNear, uFogFar, vFogDepth);
        vec3 col = mix(vTrackColor.rgb, uFogColor, fogF);
        gl_FragColor = vec4(col, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });

  geo.setDrawRange(0, 0);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 2;
  scene.add(mesh);

  const wheelKeys = Object.keys(wheelOffsets);
  const prevState = {};
  for (const k of wheelKeys) {
    prevState[k] = { valid: false, cx: 0, cz: 0, lx: 0, lz: 0, rx: 0, rz: 0, yL: 0, yR: 0, vCoord: 0, r: 0, g: 0, b: 0, a: 0 };
  }

  let head = 0;
  let activeSegCount = 0;
  let dirty = false;

  function clear() {
    for (let i = 0; i < maxSegments; i++) {
      const vBase = i * 4;
      positions[vBase * 3 + 1] = -999;
      positions[(vBase + 1) * 3 + 1] = -999;
      positions[(vBase + 2) * 3 + 1] = -999;
      positions[(vBase + 3) * 3 + 1] = -999;
      colors[vBase * 4 + 3] = 0;
      colors[(vBase + 1) * 4 + 3] = 0;
      colors[(vBase + 2) * 4 + 3] = 0;
      colors[(vBase + 3) * 4 + 3] = 0;
    }
    for (const k of wheelKeys) prevState[k].valid = false;
    head = 0;
    activeSegCount = 0;
    geo.setDrawRange(0, 0);
    mesh.visible = false;
    posAttr.updateRange.offset = 0;
    posAttr.updateRange.count = -1;
    colAttr.updateRange.offset = 0;
    colAttr.updateRange.count = -1;
    uvAttr.updateRange.offset = 0;
    uvAttr.updateRange.count = -1;
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    uvAttr.needsUpdate = true;
  }

  function update(vs, fx, fz, rx, rz, query) {
    const speed = Math.abs(vs.v);
    if (vs.airborne || speed < 0.25) {
      for (const k of wheelKeys) prevState[k].valid = false;
      return;
    }

    const slip = Math.min(1.5, vs.slip || 0);
    const absSlipAngle = Math.abs(vs.slipAngle || 0);
    const slipT = speed >= 25.0 ? Math.max(0, Math.min(1, (absSlipAngle - 0.22) / (0.48 - 0.22))) : 0;
    const slipAngleFade = slipT * slipT * (3 - 2 * slipT);
    const skidBoost = (vs.braking ? 0.62 : 0) + (vs.throttle && speed < 14 ? 0.18 : 0) + slipAngleFade * 0.95 + slip * 0.22;
    const isSkid = vs.braking || slipAngleFade > 0.20 || slip > 0.42;

    const fastGroundAt = query.fastGroundAt || query.groundAt;
    let minSeg = maxSegments;
    let maxSeg = -1;
    let wrapped = false;

    for (let wi = 0; wi < wheelKeys.length; wi++) {
      const key = wheelKeys[wi];
      const off = wheelOffsets[key];
      const wx = vs.x + rx * off.right + fx * off.fwd;
      const wz = vs.z + rz * off.right + fz * off.fwd;

      const wet = query.waterAt(wx, wz);
      if (wet) {
        prevState[key].valid = false;
        continue;
      }

      const prev = prevState[key];
      let stepDist = 0;
      const minStep = isSkid ? 0.34 : 0.28;
      if (prev.valid) {
        stepDist = Math.hypot(wx - prev.cx, wz - prev.cz);
        if (stepDist < minStep) continue;
        if (stepDist > 4.5) {
          // Reset cleanly on teleport/reset
          prev.valid = false;
          continue;
        }
      }

      const wy = fastGroundAt(wx, wz);
      const isSnow = query.snowAt(wx, wz, wy);
      const surfName = vs.surface || (isSnow ? 'snow' : query.onRoadAt(wx, wz) ? 'road' : 'grass');
      const isMud = surfName === 'mud';
      const isGravel = surfName === 'gravel';
      const isRoad = surfName === 'road' || (!vs.surface && query.onRoadAt(wx, wz));

      // Realistic 4x4 tire tread half-width (~30-38cm total width), hugging terrain tightly
      const halfW = 0.155 + slipAngleFade * 0.036 + (vs.braking ? 0.018 : 0) + (isSnow || isMud ? 0.025 : 0);
      const lx = wx - rx * halfW;
      const lz = wz - rz * halfW;
      const rxp = wx + rx * halfW;
      const rzp = wz + rz * halfW;
      const trackLift = isRoad ? 0.024 : 0.014;
      const yL = fastGroundAt(lx, lz) + trackLift;
      const yR = fastGroundAt(rxp, rzp) + trackLift;

      // Subtle natural surface-matched tread impression; darkens & intensifies smoothly with slip angle & braking
      let cr, cg, cb, ca;
      if (isSnow) {
        cr = 0.56; cg = 0.66; cb = 0.78;
        ca = Math.min(0.68, 0.22 + skidBoost * 0.28);
      } else if (isMud) {
        cr = 0.21; cg = 0.15; cb = 0.09;
        ca = Math.min(0.70, 0.26 + skidBoost * 0.28);
      } else if (isGravel) {
        cr = 0.30 - slipAngleFade * 0.10; cg = 0.26 - slipAngleFade * 0.09; cb = 0.20 - slipAngleFade * 0.08;
        ca = Math.min(0.62, 0.16 + skidBoost * 0.30);
      } else if (isRoad) {
        const darkT = Math.min(1, slipAngleFade * 0.85 + (vs.braking ? 0.45 : 0));
        cr = 0.24 - darkT * 0.14;
        cg = 0.18 - darkT * 0.11;
        cb = 0.12 - darkT * 0.08;
        ca = Math.min(0.68, 0.08 + skidBoost * 0.38);
      } else {
        cr = 0.22 - slipAngleFade * 0.06; cg = 0.18 - slipAngleFade * 0.05; cb = 0.11 - slipAngleFade * 0.04;
        ca = Math.min(0.56, 0.14 + skidBoost * 0.28);
      }

      if (!prev.valid) {
        prev.valid = true;
        prev.cx = wx;
        prev.cz = wz;
        prev.lx = lx;
        prev.lz = lz;
        prev.rx = rxp;
        prev.rz = rzp;
        prev.yL = yL;
        prev.yR = yR;
        prev.vCoord = 0;
        prev.r = cr;
        prev.g = cg;
        prev.b = cb;
        prev.a = 0; // feather start of new track softly
        continue;
      }

      const vNext = prev.vCoord + stepDist * 1.15;
      const segIdx = head;
      head = (head + 1) % maxSegments;
      if (activeSegCount < maxSegments) activeSegCount++;
      if (head === 0) wrapped = true;
      if (segIdx < minSeg) minSeg = segIdx;
      if (segIdx > maxSeg) maxSeg = segIdx;
      const vBase = segIdx * 4;

      // Write quad vertices: [prevL, prevR, curL, curR]
      positions[(vBase + 0) * 3 + 0] = prev.lx;
      positions[(vBase + 0) * 3 + 1] = prev.yL;
      positions[(vBase + 0) * 3 + 2] = prev.lz;

      positions[(vBase + 1) * 3 + 0] = prev.rx;
      positions[(vBase + 1) * 3 + 1] = prev.yR;
      positions[(vBase + 1) * 3 + 2] = prev.rz;

      positions[(vBase + 2) * 3 + 0] = lx;
      positions[(vBase + 2) * 3 + 1] = yL;
      positions[(vBase + 2) * 3 + 2] = lz;

      positions[(vBase + 3) * 3 + 0] = rxp;
      positions[(vBase + 3) * 3 + 1] = yR;
      positions[(vBase + 3) * 3 + 2] = rzp;

      // Vertex RGBA
      colors[(vBase + 0) * 4 + 0] = prev.r;
      colors[(vBase + 0) * 4 + 1] = prev.g;
      colors[(vBase + 0) * 4 + 2] = prev.b;
      colors[(vBase + 0) * 4 + 3] = prev.a;

      colors[(vBase + 1) * 4 + 0] = prev.r;
      colors[(vBase + 1) * 4 + 1] = prev.g;
      colors[(vBase + 1) * 4 + 2] = prev.b;
      colors[(vBase + 1) * 4 + 3] = prev.a;

      colors[(vBase + 2) * 4 + 0] = cr;
      colors[(vBase + 2) * 4 + 1] = cg;
      colors[(vBase + 2) * 4 + 2] = cb;
      colors[(vBase + 2) * 4 + 3] = ca;

      colors[(vBase + 3) * 4 + 0] = cr;
      colors[(vBase + 3) * 4 + 1] = cg;
      colors[(vBase + 3) * 4 + 2] = cb;
      colors[(vBase + 3) * 4 + 3] = ca;

      // UVs mapped along track arc length
      uvs[(vBase + 0) * 2 + 0] = 0;
      uvs[(vBase + 0) * 2 + 1] = prev.vCoord;
      uvs[(vBase + 1) * 2 + 0] = 1;
      uvs[(vBase + 1) * 2 + 1] = prev.vCoord;
      uvs[(vBase + 2) * 2 + 0] = 0;
      uvs[(vBase + 2) * 2 + 1] = vNext;
      uvs[(vBase + 3) * 2 + 0] = 1;
      uvs[(vBase + 3) * 2 + 1] = vNext;

      prev.cx = wx;
      prev.cz = wz;
      prev.lx = lx;
      prev.lz = lz;
      prev.rx = rxp;
      prev.rz = rzp;
      prev.yL = yL;
      prev.yR = yR;
      prev.vCoord = vNext;
      prev.r = cr;
      prev.g = cg;
      prev.b = cb;
      prev.a = ca;
      dirty = true;
    }

    if (dirty) {
      if (wrapped) {
        posAttr.updateRange.offset = 0;
        posAttr.updateRange.count = -1;
        colAttr.updateRange.offset = 0;
        colAttr.updateRange.count = -1;
        uvAttr.updateRange.offset = 0;
        uvAttr.updateRange.count = -1;
      } else {
        const segCount = (maxSeg - minSeg) + 1;
        posAttr.updateRange.offset = minSeg * 12;
        posAttr.updateRange.count = segCount * 12;
        colAttr.updateRange.offset = minSeg * 16;
        colAttr.updateRange.count = segCount * 16;
        uvAttr.updateRange.offset = minSeg * 8;
        uvAttr.updateRange.count = segCount * 8;
      }
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
      uvAttr.needsUpdate = true;
      geo.setDrawRange(0, activeSegCount * 6);
      mesh.visible = activeSegCount > 0;
      dirty = false;
    }
  }

  return { mesh, update, clear };
}
