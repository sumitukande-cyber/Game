/**
 * Motion-reactive pooled particle system with custom GLSL soft-billboard shader (Three.js r128).
 * Every particle smoothly expands, drifts with drag/gravity/thermal curl, and fades in/out over its life:
 * - Tire dust plumes & gravel roostertails proportional to speed, wheel-spin & drift slip
 * - Dark dirt clods/pebbles kicked backward off spinning tires
 * - Bright white braking/drift tire smoke
 * - High-altitude snow powder billows
 * - Fanned white water-spray arcs & rear froth mist in rivers/lakes
 * - Velocity-aware exhaust smoke wisps, collision sparks & landmark discovery bursts
 */
import * as THREE from 'three';

export function createMotionParticles(scene, particleTex, { maxParticles = 420, maxPointSize = 84.0 } = {}) {
  const pos = new Float32Array(maxParticles * 3);
  const col = new Float32Array(maxParticles * 3);
  const size = new Float32Array(maxParticles);
  const alpha = new Float32Array(maxParticles);
  const sharp = new Float32Array(maxParticles);
  const seed = new Float32Array(maxParticles);

  const vel = new Float32Array(maxParticles * 3);
  const life = new Float32Array(maxParticles);
  const maxLife = new Float32Array(maxParticles);
  const baseSize = new Float32Array(maxParticles);
  const growRate = new Float32Array(maxParticles);
  const gravScale = new Float32Array(maxParticles);
  const dragRate = new Float32Array(maxParticles);
  const baseAlpha = new Float32Array(maxParticles);
  const spinRate = new Float32Array(maxParticles);
  const bounced = new Uint8Array(maxParticles);

  for (let i = 0; i < maxParticles; i++) {
    pos[i * 3 + 1] = -999;
    alpha[i] = 0;
    size[i] = 1;
    sharp[i] = 0;
    seed[i] = 0;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aSharp', new THREE.BufferAttribute(sharp, 1));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1).setUsage(THREE.DynamicDrawUsage));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: particleTex },
      uPixelScale: { value: 691.5 },
      uMaxPointSize: { value: maxPointSize },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aAlpha;
      attribute float aSharp;
      attribute float aSeed;
      uniform float uPixelScale;
      uniform float uMaxPointSize;
      varying vec3 vColor;
      varying float vAlpha;
      varying float vSharp;
      varying float vSeed;
      void main() {
        vColor = aColor;
        vAlpha = aAlpha;
        vSharp = aSharp;
        vSeed = aSeed;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float dist = max(-mv.z, 0.5);
        gl_PointSize = clamp(aSize * uPixelScale / dist, 1.5, uMaxPointSize);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec3 vColor;
      varying float vAlpha;
      varying float vSharp;
      varying float vSeed;
      void main() {
        if (vAlpha <= 0.005) discard;
        vec4 tex = texture2D(uMap, gl_PointCoord);
        float softA = tex.a;

        float a;
        vec3 outCol = vColor;
        if (vSharp > 0.01) {
          // Crisp faceted pebble/dirt-clod chip rotated by per-particle seed
          vec2 p = gl_PointCoord - vec2(0.5);
          float cs = cos(vSeed);
          float sn = sin(vSeed);
          vec2 rp = vec2(p.x * cs - p.y * sn, p.x * sn + p.y * cs);
          float ang = (abs(rp.x) + abs(rp.y) > 0.0001) ? atan(rp.y, rp.x) : 0.0;
          float facet = 0.84 + 0.14 * cos(ang * 3.0 + vSeed) + 0.08 * sin(ang * 5.0 - vSeed * 0.7);
          float d = length(vec2(rp.x * 1.18, rp.y * 0.90)) / (0.42 * facet);
          float clodA = 1.0 - smoothstep(0.62, 1.0, d);
          float clodShade = 0.72 + 0.38 * clamp(-rp.y * 1.8 + 0.42, 0.0, 1.0);
          float shapeA = mix(softA, clodA, vSharp);
          a = shapeA * vAlpha;
          outCol = mix(vColor, vColor * clodShade, vSharp);
        } else {
          a = softA * vAlpha;
        }
        if (a <= 0.01) discard;
        gl_FragColor = vec4(outCol, a);
      }
    `,
    transparent: true,
    depthWrite: false,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 4;
  scene.add(points);

  points.visible = false;
  geo.setDrawRange(0, 0);

  let activeCount = 0;
  let head = 0;
  let colorsDirty = false;
  let sharpDirty = false;
  let seedDirty = false;

  function setDrawingHeight(heightPx = 720) {
    const h = Math.max(240, heightPx || 720);
    // True perspective world-space meters for ~55 deg vertical FOV across all resolutions
    mat.uniforms.uPixelScale.value = 691.5 * (h / 720.0);
    mat.uniforms.uMaxPointSize.value = Math.max(48.0, maxPointSize * (h / 720.0));
  }

  function spawn(
    px, py, pz,
    vx, vy, vz,
    r, g, b,
    ttl = 0.7,
    startSize = 1.0,
    endGrow = 2.2,
    gravity = 3.0,
    drag = 1.8,
    opacity = 0.65,
    sharpness = 0.0,
    initSeed = 0.0,
    spin = 0.0
  ) {
    let i;
    if (activeCount < maxParticles) {
      i = activeCount++;
    } else {
      i = head;
      head = (head + 1) % maxParticles;
    }
    const o = i * 3;
    pos[o] = px;
    pos[o + 1] = py;
    pos[o + 2] = pz;
    vel[o] = vx;
    vel[o + 1] = vy;
    vel[o + 2] = vz;
    col[o] = r;
    col[o + 1] = g;
    col[o + 2] = b;
    life[i] = ttl;
    maxLife[i] = ttl;
    baseSize[i] = startSize;
    growRate[i] = endGrow;
    gravScale[i] = gravity;
    dragRate[i] = drag;
    baseAlpha[i] = opacity;
    sharp[i] = sharpness;
    seed[i] = initSeed;
    spinRate[i] = spin;
    bounced[i] = 0;
    size[i] = startSize;
    alpha[i] = sharpness > 0.5 ? opacity * 0.85 : opacity * 0.25;
    colorsDirty = true;
    sharpDirty = true;
    seedDirty = true;
  }

  function clear() {
    for (let i = 0; i < activeCount; i++) {
      life[i] = 0;
      alpha[i] = 0;
      sharp[i] = 0;
      bounced[i] = 0;
      pos[i * 3 + 1] = -999;
    }
    activeCount = 0;
    head = 0;
    colorsDirty = false;
    sharpDirty = false;
    seedDirty = false;
    points.visible = false;
    geo.setDrawRange(0, 0);
  }

  function swapRemove(i, last) {
    if (i !== last) {
      const o = i * 3;
      const lo = last * 3;
      pos[o] = pos[lo]; pos[o + 1] = pos[lo + 1]; pos[o + 2] = pos[lo + 2];
      vel[o] = vel[lo]; vel[o + 1] = vel[lo + 1]; vel[o + 2] = vel[lo + 2];
      col[o] = col[lo]; col[o + 1] = col[lo + 1]; col[o + 2] = col[lo + 2];
      life[i] = life[last];
      maxLife[i] = maxLife[last];
      baseSize[i] = baseSize[last];
      growRate[i] = growRate[last];
      gravScale[i] = gravScale[last];
      dragRate[i] = dragRate[last];
      baseAlpha[i] = baseAlpha[last];
      sharp[i] = sharp[last];
      seed[i] = seed[last];
      spinRate[i] = spinRate[last];
      bounced[i] = bounced[last];
      size[i] = size[last];
      alpha[i] = alpha[last];
      colorsDirty = true;
      sharpDirty = true;
      seedDirty = true;
    }
    life[last] = 0;
    alpha[last] = 0;
    pos[last * 3 + 1] = -999;
  }

  function update(dt, groundYAt = null) {
    if (activeCount === 0) {
      if (points.visible) points.visible = false;
      return;
    }
    for (let i = activeCount - 1; i >= 0; i--) {
      life[i] -= dt;
      if (life[i] <= 0) {
        swapRemove(i, --activeCount);
        continue;
      }
      const o = i * 3;
      const p = 1.0 - life[i] / maxLife[i]; // 0 -> 1 over lifetime
      const dFactor = Math.exp(-dt * dragRate[i]);
      vel[o] *= dFactor;
      vel[o + 2] *= dFactor;
      vel[o + 1] = vel[o + 1] * Math.exp(-dt * 0.35) - gravScale[i] * dt;
      pos[o] += vel[o] * dt;
      pos[o + 1] += vel[o + 1] * dt;
      pos[o + 2] += vel[o + 2] * dt;

      // Single crisp ground bounce for flying dirt clods / gravel chips
      if (groundYAt && sharp[i] > 0.5) {
        const gy = groundYAt(pos[o], pos[o + 2]) + 0.04;
        if (pos[o + 1] < gy) {
          pos[o + 1] = gy;
          if (!bounced[i] && Math.abs(vel[o + 1]) > 0.6) {
            vel[o + 1] = Math.abs(vel[o + 1]) * 0.28;
            vel[o] *= 0.56;
            vel[o + 2] *= 0.56;
            spinRate[i] *= 0.45;
            bounced[i] = 1;
          } else {
            vel[o + 1] = 0;
            vel[o] *= 0.42;
            vel[o + 2] *= 0.42;
            spinRate[i] = 0;
          }
        }
      }

      if (spinRate[i] !== 0) {
        seed[i] += spinRate[i] * dt;
        seedDirty = true;
      }

      if (sharp[i] > 0.5) {
        const fadeOut = p < 0.68 ? 1.0 : Math.pow(1.0 - (p - 0.68) / 0.32, 1.35);
        alpha[i] = baseAlpha[i] * fadeOut;
        size[i] = baseSize[i] + growRate[i] * p;
      } else {
        const fadeIn = Math.min(1.0, p / 0.14);
        const fadeOut = Math.pow(1.0 - p, 1.65);
        alpha[i] = baseAlpha[i] * fadeIn * fadeOut;
        size[i] = baseSize[i] + growRate[i] * p;
      }
    }
    if (activeCount === 0) {
      points.visible = false;
      geo.setDrawRange(0, 0);
      return;
    }
    points.visible = true;
    geo.setDrawRange(0, activeCount);
    const posA = geo.attributes.position;
    const sizeA = geo.attributes.aSize;
    const alphaA = geo.attributes.aAlpha;
    posA.updateRange.offset = 0; posA.updateRange.count = activeCount * 3; posA.needsUpdate = true;
    sizeA.updateRange.offset = 0; sizeA.updateRange.count = activeCount; sizeA.needsUpdate = true;
    alphaA.updateRange.offset = 0; alphaA.updateRange.count = activeCount; alphaA.needsUpdate = true;
    if (colorsDirty) {
      const colA = geo.attributes.aColor;
      colA.updateRange.offset = 0; colA.updateRange.count = activeCount * 3; colA.needsUpdate = true;
      colorsDirty = false;
    }
    if (sharpDirty) {
      const shA = geo.attributes.aSharp;
      shA.updateRange.offset = 0; shA.updateRange.count = activeCount; shA.needsUpdate = true;
      sharpDirty = false;
    }
    if (seedDirty) {
      const sdA = geo.attributes.aSeed;
      sdA.updateRange.offset = 0; sdA.updateRange.count = activeCount; sdA.needsUpdate = true;
      seedDirty = false;
    }
  }

  return { points, spawn, update, clear, setDrawingHeight };
}
