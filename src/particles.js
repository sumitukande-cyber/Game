/**
 * GPU-animated pooled particle system with custom GLSL soft-billboard shader (Three.js r128).
 * - Soft puffs (dust plumes, tire smoke, snow powder, water mist, exhaust wisps) run 100%
 *   on the GPU vertex shader via closed-form drag + gravity + fade + growth using a single uTime uniform.
 * - Only crisp bouncing dirt/gravel clods (sharpness > 0.5) use lightweight CPU ground-bounce checks.
 */
import * as THREE from 'three';

export function createMotionParticles(scene, particleTex, { maxParticles = 420, maxPointSize = 84.0 } = {}) {
  const pos = new Float32Array(maxParticles * 3);
  const vel = new Float32Array(maxParticles * 3);
  const col = new Float32Array(maxParticles * 3);
  const birth = new Float32Array(maxParticles * 4); // [birthTime, maxLife, baseSize, growRate]
  const phys = new Float32Array(maxParticles * 4);  // [dragRate, gravScale, baseAlpha, spinRate]
  const sharp = new Float32Array(maxParticles);
  const seed = new Float32Array(maxParticles);

  // CPU bounce tracking ONLY for solid clods (sharp > 0.5)
  const cpuVel = new Float32Array(maxParticles * 3);
  const cpuLife = new Float32Array(maxParticles);
  const cpuAge = new Float32Array(maxParticles);
  const bounced = new Uint8Array(maxParticles);
  const isClod = new Uint8Array(maxParticles);

  for (let i = 0; i < maxParticles; i++) {
    pos[i * 3 + 1] = -999;
    birth[i * 4] = -1000;
    birth[i * 4 + 1] = 0;
  }

  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
  const velAttr = new THREE.BufferAttribute(vel, 3).setUsage(THREE.DynamicDrawUsage);
  const colAttr = new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage);
  const birthAttr = new THREE.BufferAttribute(birth, 4).setUsage(THREE.DynamicDrawUsage);
  const physAttr = new THREE.BufferAttribute(phys, 4).setUsage(THREE.DynamicDrawUsage);
  const sharpAttr = new THREE.BufferAttribute(sharp, 1).setUsage(THREE.DynamicDrawUsage);
  const seedAttr = new THREE.BufferAttribute(seed, 1).setUsage(THREE.DynamicDrawUsage);

  geo.setAttribute('position', posAttr);
  geo.setAttribute('aVel', velAttr);
  geo.setAttribute('aColor', colAttr);
  geo.setAttribute('aBirth', birthAttr);
  geo.setAttribute('aPhys', physAttr);
  geo.setAttribute('aSharp', sharpAttr);
  geo.setAttribute('aSeed', seedAttr);

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: particleTex },
      uTime: { value: 0 },
      uPixelScale: { value: 691.5 },
      uMaxPointSize: { value: maxPointSize },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aVel;
      attribute vec3 aColor;
      attribute vec4 aBirth; // birthTime, maxLife, baseSize, growRate
      attribute vec4 aPhys;  // dragRate, gravScale, baseAlpha, spinRate
      attribute float aSharp;
      attribute float aSeed;
      uniform float uTime;
      uniform float uPixelScale;
      uniform float uMaxPointSize;
      varying vec3 vColor;
      varying float vAlpha;
      varying float vSharp;
      varying float vSeed;
      void main() {
        float maxLife = aBirth.y;
        float age = uTime - aBirth.x;
        if (maxLife <= 0.0 || age < 0.0 || age >= maxLife) {
          vAlpha = 0.0;
          gl_PointSize = 0.0;
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }
        float p = age / maxLife;
        vec3 wp = position;
        if (aSharp <= 0.5) {
          // Closed-form GPU drag + vertical gravity integration (matches CPU exp-drag ODE)
          float k = aPhys.x;
          float hDisp = k > 0.001 ? ((1.0 - exp(-k * age)) / k) : age;
          float kv = 0.35;
          float eV = exp(-kv * age);
          float vDisp = aVel.y * ((1.0 - eV) / kv) - aPhys.y * ((age / kv) - ((1.0 - eV) / (kv * kv)));
          wp.x += aVel.x * hDisp;
          wp.z += aVel.z * hDisp;
          wp.y += vDisp;
          float fadeIn = min(1.0, p / 0.14);
          float fadeOut = pow(1.0 - p, 1.65);
          vAlpha = aPhys.z * fadeIn * fadeOut;
        } else {
          // Clod positions are updated on CPU when bouncing off ground
          float fadeOut = p < 0.68 ? 1.0 : pow(1.0 - (p - 0.68) / 0.32, 1.35);
          vAlpha = aPhys.z * fadeOut;
        }
        float sz = aBirth.z + aBirth.w * p;
        vColor = aColor;
        vSharp = aSharp;
        vSeed = aSeed + aPhys.w * age;
        vec4 mv = modelViewMatrix * vec4(wp, 1.0);
        float dist = max(-mv.z, 0.5);
        gl_PointSize = clamp(sz * uPixelScale / dist, 1.5, uMaxPointSize);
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

  let simTime = 0;
  let head = 0;
  let liveUntil = -1;
  let usedSlots = 0;
  let dirtyMin = maxParticles;
  let dirtyMax = -1;
  let clodCount = 0;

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
    const i = head;
    head = (head + 1) % maxParticles;
    if (usedSlots < maxParticles) usedSlots++;

    const o = i * 3;
    const b4 = i * 4;
    pos[o] = px; pos[o + 1] = py; pos[o + 2] = pz;
    vel[o] = vx; vel[o + 1] = vy; vel[o + 2] = vz;
    col[o] = r; col[o + 1] = g; col[o + 2] = b;
    birth[b4] = simTime;
    birth[b4 + 1] = ttl;
    birth[b4 + 2] = startSize;
    birth[b4 + 3] = endGrow;
    phys[b4] = drag;
    phys[b4 + 1] = gravity;
    phys[b4 + 2] = opacity;
    phys[b4 + 3] = spin;
    sharp[i] = sharpness;
    seed[i] = initSeed;

    const wasClod = isClod[i];
    if (sharpness > 0.5) {
      isClod[i] = 1;
      if (!wasClod) clodCount++;
      cpuVel[o] = vx; cpuVel[o + 1] = vy; cpuVel[o + 2] = vz;
      cpuLife[i] = ttl;
      cpuAge[i] = 0;
      bounced[i] = 0;
    } else {
      isClod[i] = 0;
      if (wasClod) clodCount = Math.max(0, clodCount - 1);
      cpuLife[i] = 0;
    }

    if (simTime + ttl > liveUntil) liveUntil = simTime + ttl;
    if (i < dirtyMin) dirtyMin = i;
    if (i > dirtyMax) dirtyMax = i;
  }

  function clear() {
    for (let i = 0; i < usedSlots; i++) {
      birth[i * 4] = -1000;
      birth[i * 4 + 1] = 0;
      pos[i * 3 + 1] = -999;
      isClod[i] = 0;
      cpuLife[i] = 0;
      bounced[i] = 0;
    }
    head = 0;
    usedSlots = 0;
    liveUntil = -1;
    clodCount = 0;
    dirtyMin = maxParticles;
    dirtyMax = -1;
    birthAttr.updateRange.offset = 0;
    birthAttr.updateRange.count = maxParticles * 4;
    birthAttr.needsUpdate = true;
    points.visible = false;
    geo.setDrawRange(0, 0);
  }

  function update(dt, groundYAt = null) {
    simTime += dt;

    // Upload ONLY newly spawned particle slices (GPU handles all puff physics/fade/size/spin)
    if (dirtyMax >= dirtyMin) {
      const start = dirtyMin;
      const count = dirtyMax - start + 1;
      posAttr.updateRange.offset = start * 3; posAttr.updateRange.count = count * 3; posAttr.needsUpdate = true;
      velAttr.updateRange.offset = start * 3; velAttr.updateRange.count = count * 3; velAttr.needsUpdate = true;
      colAttr.updateRange.offset = start * 3; colAttr.updateRange.count = count * 3; colAttr.needsUpdate = true;
      birthAttr.updateRange.offset = start * 4; birthAttr.updateRange.count = count * 4; birthAttr.needsUpdate = true;
      physAttr.updateRange.offset = start * 4; physAttr.updateRange.count = count * 4; physAttr.needsUpdate = true;
      sharpAttr.updateRange.offset = start; sharpAttr.updateRange.count = count; sharpAttr.needsUpdate = true;
      seedAttr.updateRange.offset = start; seedAttr.updateRange.count = count; seedAttr.needsUpdate = true;
      dirtyMin = maxParticles;
      dirtyMax = -1;
    }

    // Lightweight CPU terrain bounce ONLY for active solid clods (sharp > 0.5)
    if (clodCount > 0 && groundYAt) {
      let cMin = maxParticles;
      let cMax = -1;
      let clodSpinDirty = false;
      for (let i = 0; i < usedSlots; i++) {
        if (!isClod[i]) continue;
        cpuAge[i] += dt;
        if (cpuAge[i] >= cpuLife[i]) {
          isClod[i] = 0;
          cpuLife[i] = 0;
          clodCount = Math.max(0, clodCount - 1);
          continue;
        }
        const o = i * 3;
        const b4 = i * 4;
        const dFactor = Math.exp(-dt * phys[b4]);
        cpuVel[o] *= dFactor;
        cpuVel[o + 2] *= dFactor;
        cpuVel[o + 1] = cpuVel[o + 1] * Math.exp(-dt * 0.35) - phys[b4 + 1] * dt;
        pos[o] += cpuVel[o] * dt;
        pos[o + 1] += cpuVel[o + 1] * dt;
        pos[o + 2] += cpuVel[o + 2] * dt;
        const gy = groundYAt(pos[o], pos[o + 2]) + 0.04;
        if (pos[o + 1] < gy) {
          pos[o + 1] = gy;
          if (!bounced[i] && Math.abs(cpuVel[o + 1]) > 0.6) {
            cpuVel[o + 1] = Math.abs(cpuVel[o + 1]) * 0.28;
            cpuVel[o] *= 0.56;
            cpuVel[o + 2] *= 0.56;
            phys[b4 + 3] *= 0.45;
            bounced[i] = 1;
            clodSpinDirty = true;
          } else {
            cpuVel[o + 1] = 0;
            cpuVel[o] *= 0.42;
            cpuVel[o + 2] *= 0.42;
            if (phys[b4 + 3] !== 0) {
              phys[b4 + 3] = 0;
              clodSpinDirty = true;
            }
          }
        }
        if (i < cMin) cMin = i;
        if (i > cMax) cMax = i;
      }
      if (cMax >= cMin) {
        const cCount = cMax - cMin + 1;
        posAttr.updateRange.offset = cMin * 3;
        posAttr.updateRange.count = cCount * 3;
        posAttr.needsUpdate = true;
        if (clodSpinDirty) {
          physAttr.updateRange.offset = cMin * 4;
          physAttr.updateRange.count = cCount * 4;
          physAttr.needsUpdate = true;
        }
      }
    }

    const alive = usedSlots > 0 && simTime <= liveUntil;
    points.visible = alive;
    if (alive) {
      geo.setDrawRange(0, usedSlots);
      mat.uniforms.uTime.value = simTime;
    } else {
      geo.setDrawRange(0, 0);
    }
  }

  return { points, spawn, update, clear, setDrawingHeight };
}
