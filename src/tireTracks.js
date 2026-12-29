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

  // Soft outer dirt-disturbance halo so edges blend naturally into road/grass
  const grad = ctx.createLinearGradient(0, 0, size, 0);
  grad.addColorStop(0.0, 'rgba(255,255,255,0.0)');
  grad.addColorStop(0.14, 'rgba(255,255,255,0.55)');
  grad.addColorStop(0.28, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.46, 'rgba(255,255,255,0.35)');
  grad.addColorStop(0.50, 'rgba(255,255,255,0.18)');
  grad.addColorStop(0.54, 'rgba(255,255,255,0.35)');
  grad.addColorStop(0.72, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.86, 'rgba(255,255,255,0.55)');
  grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Carve crisp knobby off-road chevron lug scratches across the band
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = 'rgba(0,0,0,0.62)';
  for (let y = 0; y < size; y += 16) {
    // Left chevron gap
    ctx.beginPath();
    ctx.moveTo(10, y);
    ctx.lineTo(58, y + 6);
    ctx.lineTo(58, y + 11);
    ctx.lineTo(10, y + 5);
    ctx.closePath();
    ctx.fill();
    // Right chevron gap (staggered)
    ctx.beginPath();
    ctx.moveTo(118, y + 8);
    ctx.lineTo(70, y + 14);
    ctx.lineTo(70, y + 19);
    ctx.lineTo(118, y + 13);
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
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 4));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: treadTex },
      uFogColor: { value: new THREE.Color(0xcad2da) },
      uFogNear: { value: 52.0 },
      uFogFar: { value: 210.0 },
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
      varying vec2 vUv;
      varying vec4 vTrackColor;
      varying float vFogDepth;
      void main() {
        vec4 tex = texture2D(uMap, vUv);
        float a = tex.a * vTrackColor.a;
        if (a <= 0.01) discard;
        float fogF = smoothstep(uFogNear, uFogFar, vFogDepth);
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

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  scene.add(mesh);

  const wheelKeys = Object.keys(wheelOffsets);
  const prevState = {};
  for (const k of wheelKeys) {
    prevState[k] = { valid: false, lx: 0, lz: 0, rx: 0, rz: 0, yL: 0, yR: 0, vCoord: 0, r: 0, g: 0, b: 0, a: 0 };
  }

  let head = 0;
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
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
    geo.attributes.uv.needsUpdate = true;
  }

  function update(vs, fx, fz, rx, rz, query) {
    const speed = Math.abs(vs.v);
    if (vs.airborne || speed < 0.25) {
      for (const k of wheelKeys) prevState[k].valid = false;
      return;
    }

    const slip = Math.min(1.5, vs.slip || 0);
    const skidBoost = (vs.braking ? 0.62 : 0) + (vs.throttle && speed < 14 ? 0.24 : 0) + slip * 0.58;
    const isSkid = vs.braking || slip > 0.28;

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

      const wy = query.groundAt(wx, wz);
      const isSnow = query.snowAt(wx, wz, wy);
      const surfName = vs.surface || (isSnow ? 'snow' : query.onRoadAt(wx, wz) ? 'road' : 'grass');
      const isMud = surfName === 'mud';
      const isGravel = surfName === 'gravel';
      const isRoad = surfName === 'road' || (!vs.surface && query.onRoadAt(wx, wz));

      // Tire width widens when skidding or digging deep ruts in mud/snow/gravel
      const halfW = 0.29 + (isSkid ? 0.09 : 0) + (isSnow || isMud ? 0.07 : 0) + (isGravel ? 0.03 : 0);
      const lx = wx - rx * halfW;
      const lz = wz - rz * halfW;
      const rxp = wx + rx * halfW;
      const rzp = wz + rz * halfW;
      const yL = query.groundAt(lx, lz) + 0.065;
      const yR = query.groundAt(rxp, rzp) + 0.065;

      // Surface-specific scratch color & high-contrast carved intensity
      let cr, cg, cb, ca;
      if (isSnow) {
        cr = 0.50; cg = 0.60; cb = 0.74;
        ca = Math.min(0.94, 0.66 + skidBoost * 0.28);
      } else if (isMud) {
        cr = 0.14; cg = 0.09; cb = 0.05;
        ca = Math.min(0.98, 0.76 + skidBoost * 0.22);
      } else if (isGravel) {
        cr = 0.24; cg = 0.20; cb = 0.16;
        ca = Math.min(0.94, 0.62 + skidBoost * 0.30);
      } else if (isRoad) {
        const darkT = Math.min(1, skidBoost * 0.9);
        cr = 0.16 - darkT * 0.10;
        cg = 0.11 - darkT * 0.07;
        cb = 0.07 - darkT * 0.05;
        ca = Math.min(0.96, 0.64 + skidBoost * 0.32);
      } else {
        cr = 0.15; cg = 0.11; cb = 0.06;
        ca = Math.min(0.92, 0.58 + skidBoost * 0.32);
      }

      const prev = prevState[key];
      if (!prev.valid) {
        prev.valid = true;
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

      const dx = (lx + rxp) * 0.5 - (prev.lx + prev.rx) * 0.5;
      const dz = (lz + rzp) * 0.5 - (prev.lz + prev.rz) * 0.5;
      const stepDist = Math.hypot(dx, dz);

      if (stepDist < 0.28) continue;
      if (stepDist > 4.5) {
        // Reset cleanly on teleport/reset
        prev.valid = false;
        continue;
      }

      const vNext = prev.vCoord + stepDist * 1.15;
      const segIdx = head;
      head = (head + 1) % maxSegments;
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
      geo.attributes.position.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
      geo.attributes.uv.needsUpdate = true;
      dirty = false;
    }
  }

  return { mesh, update, clear };
}
