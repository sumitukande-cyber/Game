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

  const vel = new Float32Array(maxParticles * 3);
  const life = new Float32Array(maxParticles);
  const maxLife = new Float32Array(maxParticles);
  const baseSize = new Float32Array(maxParticles);
  const growRate = new Float32Array(maxParticles);
  const gravScale = new Float32Array(maxParticles);
  const dragRate = new Float32Array(maxParticles);
  const baseAlpha = new Float32Array(maxParticles);

  for (let i = 0; i < maxParticles; i++) {
    pos[i * 3 + 1] = -999;
    alpha[i] = 0;
    size[i] = 1;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: particleTex },
      uPixelScale: { value: Math.min(window.devicePixelRatio || 1, 2) * 235.0 },
      uMaxPointSize: { value: maxPointSize },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aAlpha;
      uniform float uPixelScale;
      uniform float uMaxPointSize;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vColor = aColor;
        vAlpha = aAlpha;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float dist = max(-mv.z, 0.5);
        gl_PointSize = clamp(aSize * uPixelScale / dist, 1.0, uMaxPointSize);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        if (vAlpha <= 0.005) discard;
        vec4 tex = texture2D(uMap, gl_PointCoord);
        float a = tex.a * vAlpha;
        if (a <= 0.01) discard;
        gl_FragColor = vec4(vColor, a);
      }
    `,
    transparent: true,
    depthWrite: false,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 4;
  scene.add(points);

  let head = 0;

  function spawn(
    px, py, pz,
    vx, vy, vz,
    r, g, b,
    ttl = 0.7,
    startSize = 1.0,
    endGrow = 2.2,
    gravity = 3.0,
    drag = 1.8,
    opacity = 0.65
  ) {
    const i = head;
    head = (head + 1) % maxParticles;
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
    size[i] = startSize;
    alpha[i] = opacity * 0.25;
  }

  function clear() {
    for (let i = 0; i < maxParticles; i++) {
      life[i] = 0;
      alpha[i] = 0;
      pos[i * 3 + 1] = -999;
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.aAlpha.needsUpdate = true;
  }

  function update(dt) {
    let any = false;
    for (let i = 0; i < maxParticles; i++) {
      if (life[i] <= 0) continue;
      any = true;
      life[i] -= dt;
      const o = i * 3;
      if (life[i] <= 0) {
        pos[o + 1] = -999;
        alpha[i] = 0;
        continue;
      }
      const p = 1.0 - life[i] / maxLife[i]; // 0 -> 1 over lifetime
      const dFactor = Math.exp(-dt * dragRate[i]);
      vel[o] *= dFactor;
      vel[o + 2] *= dFactor;
      vel[o + 1] = vel[o + 1] * Math.exp(-dt * 0.45) - gravScale[i] * dt;
      pos[o] += vel[o] * dt;
      pos[o + 1] += vel[o + 1] * dt;
      pos[o + 2] += vel[o + 2] * dt;

      // Soft ramp-in then crisp natural dissipation fade (never lingers in mid-air!)
      const fadeIn = Math.min(1.0, p / 0.12);
      const fadeOut = Math.pow(1.0 - p, 1.75);
      alpha[i] = baseAlpha[i] * fadeIn * fadeOut;
      size[i] = baseSize[i] + growRate[i] * p;
    }
    if (any) {
      geo.attributes.position.needsUpdate = true;
      geo.attributes.aColor.needsUpdate = true;
      geo.attributes.aSize.needsUpdate = true;
      geo.attributes.aAlpha.needsUpdate = true;
    }
  }

  return { points, spawn, update, clear };
}
