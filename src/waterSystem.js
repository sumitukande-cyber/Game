/**
 * Photorealistic real-time interactive GLSL water surface for Kashmir Rally (Three.js r128 compatible).
 * Features:
 * - 256x256 RGBA terrain-depth + river-current flow-vector + bank-slope DataTexture
 * - Dual-phase flow-advected moving ripples & directional Gerstner-style swells (zero looping pop)
 * - True Schlick Fresnel (IOR 1.333, F0=0.0204) with crisp procedural sky/cloud/alpine reflection
 *   for single-pass 60/120/144 FPS mobile GPUs AND projective planar reflection blending on desktop
 * - Optical Beer-Lambert shallow transparency revealing shimmering pebbles & chromatic caustics
 * - Animated lapping shoreline foam, rapid current streaks, and steep-bank splash froth
 * - Live vehicle-reactive Kelvin V-wake displacement, curling bow crest, rear suction trough,
 *   dual carved tire trenches, steering-asymmetric surge, underside mirror darkening, and 16-slot
 *   expanding concentric ripple rings
 */
import * as THREE from 'three';
import { WaterSim, Spray } from './waterSim.js';

const MAX_RIPPLES = 16;
const DEFAULT_WHEEL_OFFSETS = [
  { right: -0.98, fwd: 1.18 },
  { right: 0.98, fwd: 1.18 },
  { right: -0.98, fwd: -1.16 },
  { right: 0.98, fwd: -1.16 },
];

function createSprayDropTexture() {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(16, 16, 2, 16, 16, 15);
  grad.addColorStop(0, 'rgba(255,255,255,1.0)');
  grad.addColorStop(0.45, 'rgba(235,248,255,0.85)');
  grad.addColorStop(1, 'rgba(220,242,255,0.0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 32, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

export function createReactiveWater(
  scene,
  {
    size,
    waterLevel,
    heightAt,
    flowAt = null,
    sunDir,
    fogColor = 0xa8d8f5,
    fogNear = 66,
    fogFar = 290,
    reflWidth = 512,
    reflHeight = 256,
    segments = 120,
    depthRes = 256,
  }
) {
  const dSize = depthRes;
  const depthBytes = new Uint8Array(dSize * dSize * 4);
  const invSpan = 1 / (dSize - 1);
  const gradStep = size / dSize;

  for (let j = 0; j < dSize; j++) {
    const z = (j * invSpan - 0.5) * size;
    for (let i = 0; i < dSize; i++) {
      const x = (i * invSpan - 0.5) * size;
      const h = heightAt(x, z);
      const d = Math.max(0, waterLevel - h);
      const dByte = Math.min(255, Math.round((d / 4.5) * 255));

      let fx = 0;
      let fz = 0;
      if (flowAt) {
        const fv = flowAt(x, z);
        if (fv) {
          fx = fv[0];
          fz = fv[1];
        }
      } else {
        // Gentle default drift across the valley when no custom flow field is supplied
        fx = 0.55;
        fz = 0.14;
      }
      const flen = Math.hypot(fx, fz);
      if (flen > 1.35) {
        fx = (fx / flen) * 1.35;
        fz = (fz / flen) * 1.35;
      }
      const gx = Math.max(0, Math.min(255, Math.round((fx / 1.35 * 0.5 + 0.5) * 255)));
      const gz = Math.max(0, Math.min(255, Math.round((fz / 1.35 * 0.5 + 0.5) * 255)));

      // Terrain shoreline slope for churning whitewater along steeper boulder/cliff banks
      const hx = heightAt(x + gradStep, z) - heightAt(x - gradStep, z);
      const hz = heightAt(x, z + gradStep) - heightAt(x, z - gradStep);
      const slope = Math.hypot(hx, hz) / Math.max(0.5, gradStep * 2);
      const slopeByte = Math.min(255, Math.round(Math.min(1, slope / 0.85) * 255));

      const o = (j * dSize + i) * 4;
      depthBytes[o] = dByte;
      depthBytes[o + 1] = gx;
      depthBytes[o + 2] = gz;
      depthBytes[o + 3] = slopeByte;
    }
  }

  const depthTex = new THREE.DataTexture(depthBytes, dSize, dSize, THREE.RGBAFormat);
  depthTex.magFilter = THREE.LinearFilter;
  depthTex.minFilter = THREE.LinearFilter;
  depthTex.wrapS = THREE.ClampToEdgeWrapping;
  depthTex.wrapT = THREE.ClampToEdgeWrapping;
  depthTex.needsUpdate = true;

  const reflRT = new THREE.WebGLRenderTarget(reflWidth, reflHeight, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    depthBuffer: true,
    stencilBuffer: false,
  });
  const reflCam = new THREE.PerspectiveCamera();
  const _camPos = new THREE.Vector3();
  const _lookDir = new THREE.Vector3();
  const _reflDir = new THREE.Vector3();
  const _up = new THREE.Vector3();
  const _target = new THREE.Vector3();

  const waterSim = new WaterSim({ nx: 160, nz: 96, cell: 0.125, originX: -10, originZ: -6 });
  const spray = new Spray(1500);
  const simBytes = new Uint8Array(waterSim.nx * waterSim.nz * 4);
  waterSim.packToRGBA(simBytes);
  const simTex = new THREE.DataTexture(simBytes, waterSim.nx, waterSim.nz, THREE.RGBAFormat);
  simTex.magFilter = THREE.LinearFilter;
  simTex.minFilter = THREE.LinearFilter;
  simTex.wrapS = THREE.ClampToEdgeWrapping;
  simTex.wrapT = THREE.ClampToEdgeWrapping;
  simTex.needsUpdate = true;

  const ripples = Array.from({ length: MAX_RIPPLES }, () => new THREE.Vector4(0, 0, -999, 0));
  let rippleHead = 0;

  const uniforms = {
    uTime: { value: 0 },
    uSize: { value: size },
    uWaterY: { value: waterLevel },
    uDepthMap: { value: depthTex },
    uSimMap: { value: simTex },
    uSimOrigin: { value: new THREE.Vector2(waterSim.originX, waterSim.originZ) },
    uSimInvSpan: { value: new THREE.Vector2(1 / waterSim.spanX, 1 / waterSim.spanZ) },
    uSimActive: { value: 0.0 },
    uReflectionMap: { value: reflRT.texture },
    uHasReflection: { value: 1.0 },
    uSunDir: { value: sunDir.clone().normalize() },
    uFogColor: { value: new THREE.Color(fogColor) },
    uFogNear: { value: fogNear },
    uFogFar: { value: fogFar },
    uCarPos: { value: new THREE.Vector2(0, 999) },
    uCarDir: { value: new THREE.Vector2(0, -1) },
    uCarSpeed: { value: 0 },
    uCarSteer: { value: 0 },
    uCarDepth: { value: 0 },
    uCarInWater: { value: 0 },
    uRipples: { value: ripples },
  };

  const vertexShader = /* glsl */ `
    uniform float uTime;
    uniform float uSize;
    uniform sampler2D uDepthMap;
    uniform sampler2D uSimMap;
    uniform vec2 uSimOrigin;
    uniform vec2 uSimInvSpan;
    uniform float uSimActive;
    uniform vec2 uCarPos;
    uniform vec2 uCarDir;
    uniform float uCarSpeed;
    uniform float uCarSteer;
    uniform float uCarDepth;
    uniform float uCarInWater;
    uniform vec4 uRipples[${MAX_RIPPLES}];

    varying vec3 vWorldPos;
    varying float vDepth;
    varying float vSlope;
    varying vec2 vFlow;
    varying float vWaveFoam;
    varying float vFogDepth;
    varying vec4 vClipPos;
    varying vec2 vSimUv;
    varying float vSimEdge;

    // Multi-directional Gerstner-inspired swell displacement advected along local river current
    float baseWave(vec2 p, vec2 flow, float t, out float crestFoam) {
      float fSpd = length(flow);
      vec2 adv = p - flow * (t * 1.15);
      float w1 = sin(adv.x * 0.24 + adv.y * 0.11 + t * 1.55);
      float w2 = sin(adv.y * 0.36 - adv.x * 0.18 - t * 1.38);
      float w3 = sin((adv.x * 0.62 + adv.y * 0.54) + t * 2.25);
      float w4 = sin((adv.x * -0.45 + adv.y * 0.78) - t * 1.95);
      float h = w1 * 0.048 + w2 * 0.036 + w3 * 0.022 + w4 * 0.015;
      // Subtle rapid chop in faster river channels
      float chop = sin(adv.x * 1.15 - adv.y * 0.85 + t * 3.1) * 0.016 * clamp(fSpd, 0.0, 1.2);
      crestFoam = smoothstep(0.68, 1.2, (w1 + w2) * 0.5 + fSpd * 0.32) * 0.28;
      return h + chop;
    }

    float interactiveWave(vec2 p, float t, out float foam) {
      float h = 0.0;
      foam = 0.0;

      for (int i = 0; i < ${MAX_RIPPLES}; i++) {
        vec4 rp = uRipples[i];
        float age = t - rp.z;
        if (age > 0.0 && age < 4.2 && rp.w > 0.01) {
          float dist = length(p - rp.xy);
          float radius = age * 4.1 + 0.50;
          float band = dist - radius;
          float env = exp(-band * band * 1.18) * exp(-age * 0.72) * rp.w;
          float ring = sin(band * 6.8) * env * 0.19;
          h += ring;
          foam += env * smoothstep(0.12, 0.92, sin(band * 6.8) * 0.5 + 0.5) * 0.92;
        }
      }

      if (uCarInWater > 0.01) {
        vec2 rel = p - uCarPos;
        float along = dot(rel, uCarDir);
        vec2 rightDir = vec2(-uCarDir.y, uCarDir.x);
        float signedAcross = dot(rel, rightDir);
        float across = abs(signedAcross);
        // Hydrodynamic wave displacement scales strongly with speed^2 AND depth
        float spdLin = clamp(uCarSpeed / 10.5, 0.12, 2.35);
        float depthBoost = 0.65 + clamp(uCarDepth / 0.72, 0.0, 1.05);
        float force = clamp((0.24 + spdLin * spdLin * 1.18) * depthBoost, 0.24, 3.8);
        // Steering-asymmetric wave surge throws a higher wall toward the outer tires
        float steerBias = 1.0 + clamp(-sign(signedAcross) * uCarSteer * 0.74, -0.38, 0.85);

        // Curling bow wave crest pushed forward ahead of front bumper & fenders
        float bowDist = length(vec2(along - 1.72, across * 0.68));
        float bow = exp(-bowDist * bowDist * 0.58) * 0.34 * force * uCarInWater;
        h += bow;
        foam += bow * 5.2;

        // Twin V-shaped side spray wings erupting outward from front wheels
        float frontWing = exp(-pow((along - 0.88) / 1.42, 2.0)) * exp(-pow((across - (1.12 + spdLin * 0.36)) / 0.64, 2.0));
        h += frontWing * 0.28 * force * steerBias * uCarInWater;
        foam += frontWing * 2.15 * force * uCarInWater;

        // Carved dual tire trenches immediately behind FL/FR/RL/RR wheels
        if (along < 1.4 && along > -13.5) {
          float tBack = 1.4 - along;
          float trench = exp(-pow((across - 1.0) / 0.46, 2.0)) * exp(-tBack * 0.21) * force * uCarInWater;
          h -= trench * 0.20;
          foam += trench * 1.38;
        }

        // Rear bumper suction trough / depression
        float troughDist = length(vec2(along + 1.25, across * 0.88));
        float trough = exp(-troughDist * troughDist * 0.96) * 0.21 * force * uCarInWater;
        h -= trough;

        // Divergent Kelvin V-wake arms (~39° wedge) with rolling turbulent crests
        if (along < 2.4 && along > -26.0) {
          float back = 2.4 - along;
          float wakeX = 1.08 + back * (0.36 + spdLin * 0.13);
          float arm = exp(-pow((across - wakeX) / (0.48 + back * 0.115), 2.0)) * exp(-back * 0.105) * force * steerBias * uCarInWater;
          float osc = 0.48 + 0.52 * sin(back * 4.8 - t * (6.8 + spdLin * 3.0));
          h += arm * osc * 0.29;
          foam += arm * (0.65 + 0.35 * osc) * 1.34;

          // Lingering aerated center trail drifting behind rear axle
          float track = exp(-pow(across / (1.42 + spdLin * 0.24), 2.0)) * exp(-back * 0.135) * force * uCarInWater;
          foam += track * 1.05;
        }
      }

      return h;
    }

    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vec2 uvD = wp.xz / uSize + 0.5;
      vec4 dSample = texture2D(uDepthMap, uvD);
      float depth = dSample.r * 4.5;
      vec2 flow = (dSample.gb * 2.0 - 1.0) * 1.35;
      float slope = dSample.a;

      float wetMask = smoothstep(0.0, 0.32, depth);
      float crestFoam = 0.0;
      float carFoam = 0.0;
      float wBase = baseWave(wp.xz, flow, uTime, crestFoam) * (0.18 + 0.82 * wetMask);
      float wCar = interactiveWave(wp.xz, uTime, carFoam) * smoothstep(0.0, 0.16, depth);

      vec2 simUv = (wp.xz - uSimOrigin) * uSimInvSpan;
      float inSimX = smoothstep(0.0, 0.08, simUv.x) * smoothstep(1.0, 0.92, simUv.x);
      float inSimY = smoothstep(0.0, 0.08, simUv.y) * smoothstep(1.0, 0.92, simUv.y);
      float simEdge = inSimX * inSimY * uSimActive;
      float simH = 0.0;
      float simFoam = 0.0;
      if (simEdge > 0.001) {
        vec4 simSample = texture2D(uSimMap, clamp(simUv, vec2(0.004), vec2(0.996)));
        simH = (simSample.r * 0.48 - 0.20) * simEdge * smoothstep(0.0, 0.12, depth);
        simFoam = simSample.g * 1.40 * simEdge * smoothstep(0.0, 0.12, depth);
      }

      wp.y += wBase + wCar + simH;

      vWorldPos = wp.xyz;
      vDepth = depth;
      vFlow = flow;
      vSlope = slope;
      vWaveFoam = clamp(carFoam + crestFoam * wetMask + simFoam, 0.0, 1.95);
      vSimUv = simUv;
      vSimEdge = simEdge;

      vec4 mvPosition = viewMatrix * wp;
      vFogDepth = -mvPosition.z;
      vClipPos = projectionMatrix * mvPosition;
      gl_Position = vClipPos;
    }
  `;

  const fragmentShader = /* glsl */ `
    uniform float uTime;
    uniform sampler2D uSimMap;
    uniform float uSimActive;
    uniform sampler2D uReflectionMap;
    uniform float uHasReflection;
    uniform vec3 uSunDir;
    uniform vec3 uFogColor;
    uniform float uFogNear;
    uniform float uFogFar;
    uniform vec2 uCarPos;
    uniform vec2 uCarDir;
    uniform float uCarSpeed;
    uniform float uCarInWater;
    uniform vec4 uRipples[${MAX_RIPPLES}];

    varying vec3 vWorldPos;
    varying float vDepth;
    varying float vSlope;
    varying vec2 vFlow;
    varying float vWaveFoam;
    varying float vFogDepth;
    varying vec4 vClipPos;
    varying vec2 vSimUv;
    varying float vSimEdge;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }

    float vnoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
        u.y
      );
    }

    float fbm2(vec2 p) {
      return vnoise(p) * 0.62 + vnoise(p * 2.13 + vec2(1.7, 9.2)) * 0.38;
    }

    // Crisp cellular caustic ridge pattern without expensive nested loops
    float causticPattern(vec2 p) {
      float n1 = abs(vnoise(p) * 2.0 - 1.0);
      float n2 = abs(vnoise(p * 1.72 + vec2(3.1, -2.4)) * 2.0 - 1.0);
      float ridge = 1.0 - min(n1, n2);
      return pow(clamp(ridge, 0.0, 1.0), 4.0);
    }

    // Dual-phase flow-advected wave normal gradient (zero stretching, seamless endless stream!)
    vec2 flowWaveGrad(vec2 p, vec2 flow, float t) {
      float cycle = 1.85;
      float ph0 = fract(t / cycle);
      float ph1 = fract(ph0 + 0.5);
      float wBlend = abs(ph0 * 2.0 - 1.0);

      vec2 p0 = p - flow * (ph0 * cycle * 0.92);
      vec2 p1 = p - flow * (ph1 * cycle * 0.92) + vec2(7.3, -4.1);

      float swellX = cos(p.x * 0.24 + p.y * 0.11 + t * 1.55) * 0.095 + cos(p.x * 0.62 + p.y * 0.54 + t * 2.25) * 0.06;
      float swellZ = cos(p.y * 0.36 - p.x * 0.18 - t * 1.38) * 0.085 + cos(p.y * 0.78 - p.x * 0.45 - t * 1.95) * 0.055;

      // High-frequency counter-scrolling capillary ripples along river current
      vec2 a0 = p0 * 1.45 + vec2(t * 0.32, -t * 0.24);
      vec2 a1 = p1 * 1.45 + vec2(-t * 0.26, t * 0.31);
      float n0x = vnoise(a0 + vec2(0.18, 0.0)) - vnoise(a0 - vec2(0.18, 0.0));
      float n0z = vnoise(a0 + vec2(0.0, 0.18)) - vnoise(a0 - vec2(0.0, 0.18));
      float n1x = vnoise(a1 + vec2(0.18, 0.0)) - vnoise(a1 - vec2(0.18, 0.0));
      float n1z = vnoise(a1 + vec2(0.0, 0.18)) - vnoise(a1 - vec2(0.0, 0.18));

      vec2 detail = mix(vec2(n0x, n0z), vec2(n1x, n1z), wBlend) * 1.15;
      // Extra micro-sparkle cross-ripples
      float m1 = (vnoise(p0 * 3.8 + vec2(t * 0.85, -t * 0.62)) - 0.5) * 0.24;
      float m2 = (vnoise(p1 * 3.8 - vec2(t * 0.72, t * 0.81)) - 0.5) * 0.24;
      return vec2(swellX + detail.x + m1, swellZ + detail.y + m2) * 1.28;
    }

    // Photorealistic single-pass sky + fluffy cumulus clouds + mountain silhouette + sun reflection
    // Ensures mobile GPUs get rich mirror-like reflections with zero 2nd scene render pass!
    vec3 evalProceduralSkyReflection(vec3 R, vec3 sunD) {
      float elev = clamp(R.y, 0.0, 1.0);
      vec3 horCol = vec3(0.659, 0.847, 0.961);
      vec3 midCol = vec3(0.14, 0.59, 0.88);
      vec3 zenCol = vec3(0.015, 0.44, 0.79);
      vec3 sky = mix(mix(horCol, midCol, pow(smoothstep(0.0, 0.32, elev), 0.72)), zenCol, pow(elev, 0.92));

      // Drifting sunlit white cumulus cloud layer projected onto virtual sky dome
      if (elev > 0.02) {
        vec2 cUv = R.xz / max(elev + 0.18, 0.18) * 1.15 + vec2(uTime * 0.012, uTime * 0.006);
        float billow = fbm2(cUv * 1.15);
        float fluff = vnoise(cUv * 2.85 - vec2(uTime * 0.01, 0.0));
        float cloudD = smoothstep(0.42, 0.72, billow * 0.72 + fluff * 0.34) * smoothstep(0.02, 0.18, elev);
        vec3 cloudDark = vec3(0.70, 0.81, 0.90);
        vec3 cloudLit = vec3(0.99, 1.00, 1.00);
        vec3 cloudCol = mix(cloudDark, cloudLit, smoothstep(0.35, 0.78, fluff * 0.65 + billow * 0.45));
        sky = mix(sky, cloudCol, cloudD * 0.88);
      }

      // Cool distant pine-green & alpine slate mountain reflection band hugging the horizon
      float az = atan(R.z, R.x);
      float peakH = 0.05 + 0.09 * vnoise(vec2(az * 3.8, 1.2)) + 0.035 * vnoise(vec2(az * 9.5, 4.7));
      float mtnMask = 1.0 - smoothstep(peakH - 0.012, peakH + 0.016, elev);
      float snowCap = smoothstep(peakH * 0.56, peakH * 0.88, elev);
      vec3 mtnCol = mix(vec3(0.18, 0.36, 0.34), vec3(0.86, 0.93, 0.98), snowCap * 0.72);
      mtnCol = mix(mtnCol, horCol, 0.45 * (1.0 - smoothstep(0.0, peakH, elev)));
      sky = mix(sky, mtnCol, mtnMask * 0.78);

      // Soft pure-white solar Mie glow in reflection
      float sDot = max(dot(R, sunD), 0.0);
      sky += vec3(0.96, 0.98, 1.00) * (pow(sDot, 10.0) * 0.16 + pow(sDot, 52.0) * 0.38);
      return sky;
    }

    void main() {
      vec2 p = vWorldPos.xz;
      float flowMag = length(vFlow);
      vec2 grad = flowWaveGrad(p, vFlow, uTime);

      // Single-pass analytic ripple normals so sky/cloud reflections bend across every car wave ring
      for (int i = 0; i < ${MAX_RIPPLES}; i++) {
        vec4 rp = uRipples[i];
        float age = uTime - rp.z;
        if (age > 0.0 && age < 4.2 && rp.w > 0.01) {
          vec2 d = p - rp.xy;
          float dist = length(d) + 0.001;
          float band = dist - (age * 4.1 + 0.50);
          float env = exp(-band * band * 1.18) * exp(-age * 0.72) * rp.w;
          float dhdr = cos(band * 6.8) * 6.8 * env * 0.105;
          grad -= (d / dist) * dhdr;
        }
      }

      // Add subtle Kelvin wake normal slopes around the moving SUV
      if (uCarInWater > 0.01) {
        vec2 rel = p - uCarPos;
        float along = dot(rel, uCarDir);
        vec2 rightDir = vec2(-uCarDir.y, uCarDir.x);
        float across = dot(rel, rightDir);
        if (along < 2.8 && along > -18.0 && abs(across) < 10.0) {
          float back = max(0.0, 2.2 - along);
          float wakeX = 1.08 + back * 0.40;
          float distArm = abs(across) - wakeX;
          float slopeArm = -sign(across) * sign(distArm) * exp(-distArm * distArm * 1.4) * exp(-back * 0.14) * 0.32 * uCarInWater * clamp(uCarSpeed / 10.0, 0.25, 1.8);
          grad += rightDir * slopeArm;
        }
      }

      // Blend high-res 0.125m WaterSim wave slope & foam normals directly onto reflection/lighting normal
      float liveSimFoam = 0.0;
      if (vSimEdge > 0.001 && uSimActive > 0.01) {
        vec4 simTap = texture2D(uSimMap, clamp(vSimUv, vec2(0.004), vec2(0.996)));
        vec2 simGrad = (simTap.ba * 2.0 - 1.0) * 1.2 * vSimEdge * smoothstep(0.0, 0.10, vDepth);
        grad -= simGrad * 1.15;
        liveSimFoam = simTap.g * 1.55 * vSimEdge * smoothstep(0.01, 0.14, vDepth);
      }

      vec3 N = normalize(vec3(grad.x, 1.0, grad.y));
      vec3 V = normalize(cameraPosition - vWorldPos);
      float NdotV = clamp(dot(N, V), 0.0, 1.0);

      // Physically accurate water Schlick Fresnel (IOR 1.333 => F0 = 0.0204)
      float fresnel = 0.0204 + 0.9796 * pow(1.0 - NdotV, 5.0);
      float fresnelVis = clamp(fresnel * 1.08 + 0.06, 0.06, 0.95);

      // Beer-Lambert optical color absorption from crystal-clear shallow bed to deep glacial teal-blue
      float depthT = clamp(vDepth / 2.4, 0.0, 1.0);
      float shallowFade = 1.0 - depthT;
      vec3 transmittance = exp(-vec3(1.55, 0.62, 0.48) * vDepth);

      // Procedural submerged river pebbles / gravel bed visible through crystal-clear shallows
      vec2 refractP = p - grad * (0.28 + 0.36 * clamp(vDepth, 0.0, 1.2));
      float peb1 = vnoise(refractP * 3.4);
      float peb2 = vnoise(refractP * 7.8 + vec2(4.2, -1.9));
      vec3 bedCol = mix(vec3(0.24, 0.23, 0.19), vec3(0.46, 0.44, 0.37), peb1 * 0.65 + peb2 * 0.35);
      // Shimmering chromatic underwater caustics dancing on riverbed stones
      vec2 cAdv = refractP - vFlow * (uTime * 0.45);
      float cR = causticPattern(cAdv * 1.15 + vec2(0.06, uTime * 0.38));
      float cG = causticPattern(cAdv * 1.15 + vec2(0.0, uTime * 0.38));
      float cB = causticPattern(cAdv * 1.15 + vec2(-0.06, uTime * 0.38));
      vec3 causticCol = vec3(cR * 0.85, cG * 1.0, cB * 1.08) * (0.58 * shallowFade * smoothstep(0.02, 0.22, vDepth));
      bedCol += causticCol * 0.62;

      vec3 deepScatter = mix(vec3(0.04, 0.27, 0.34), vec3(0.015, 0.12, 0.22), depthT);
      vec3 waterCol = mix(deepScatter, bedCol, transmittance * 0.78);
      // Slight sunlit subsurface turquoise scatter in churning wave crests
      float sss = pow(clamp(dot(V, -uSunDir + N * 0.55), 0.0, 1.0), 3.0) * (0.20 + vWaveFoam * 0.35);
      waterCol += vec3(0.08, 0.38, 0.40) * sss;

      // Sky, clouds & mountains reflection (single-pass procedural + desktop planar mirror blend)
      vec3 R = reflect(-V, N);
      vec3 procRefl = evalProceduralSkyReflection(R, uSunDir);
      vec2 ndc = vClipPos.xy / max(vClipPos.w, 0.001);
      vec2 reflUv = vec2(ndc.x * 0.5 + 0.5, 0.5 - ndc.y * 0.5);
      vec2 distort = grad * (0.048 + 0.036 * shallowFade);
      vec2 sampleUv = clamp(reflUv + distort, vec2(0.004), vec2(0.996));
      vec3 planarCol = texture2D(uReflectionMap, sampleUv).rgb;
      vec3 envRefl = mix(procRefl, planarCol, clamp(uHasReflection * 0.85, 0.0, 1.0));

      // Subtle dynamic vehicle hull mirror reflection & contact ambient occlusion on water surface!
      if (uCarInWater > 0.01) {
        vec2 rel = p - uCarPos;
        float along = dot(rel, uCarDir);
        vec2 rightDir = vec2(-uCarDir.y, uCarDir.x);
        float across = dot(rel, rightDir);
        vec2 reflRel = rel + grad * 0.85;
        float rAlong = dot(reflRel, uCarDir);
        float rAcross = dot(reflRel, rightDir);
        float hullAO = exp(-pow(along / 2.25, 2.0) - pow(across / 1.18, 2.0));
        float hullRefl = exp(-pow((rAlong + 0.35) / 2.45, 2.0) - pow(rAcross / 1.26, 2.0));
        waterCol *= (1.0 - hullAO * 0.44 * uCarInWater);
        envRefl = mix(envRefl, vec3(0.06, 0.09, 0.11), hullRefl * 0.46 * uCarInWater);
      }

      // Razor-sharp GGX-like pure white solar specular sparkle across wavelets
      vec3 H = normalize(uSunDir + V);
      float NdotH = max(dot(N, H), 0.0);
      float specTight = pow(NdotH, 320.0) * 3.4;
      float specMid = pow(NdotH, 48.0) * 0.42;
      float glintNoise = smoothstep(0.64, 0.94, vnoise(p * 4.4 + vec2(uTime * 1.55, -uTime * 1.25)));
      vec3 sunGlint = vec3(0.97, 0.99, 1.00) * (specTight + specMid + glintNoise * vWaveFoam * 0.48);

      vec3 col = mix(waterCol, envRefl, fresnelVis) + sunGlint;

      // Multi-layered shoreline, rapid current & vehicle whitewater foam
      vec2 fUvA = p * 1.7 - vFlow * (uTime * 0.55);
      vec2 fUvB = p * 4.3 + vec2(-uTime * 0.48, uTime * 0.36);
      float foamNoise = fbm2(fUvA);
      float foamFine = fbm2(fUvB);

      // Lapping shoreline meniscus + churning steeper-bank whitewater
      float shoreWidth = 0.52 + vSlope * 0.68;
      float shoreBand = 1.0 - smoothstep(0.02, shoreWidth, vDepth);
      float shorePulse = 0.5 + 0.5 * sin(vDepth * 15.0 - uTime * 3.2 + foamNoise * 5.2);
      float shoreFoam = shoreBand * smoothstep(0.18, 0.68, shorePulse * 0.58 + foamNoise * 0.56 + vSlope * 0.25) * 0.94;

      // Fast river-current foam streaks in narrow/rapid sections
      float rapidMask = smoothstep(0.45, 1.15, flowMag) * smoothstep(0.08, 0.85, vDepth);
      float rapidStreak = smoothstep(0.56, 0.88, fbm2(vec2(p.x * 0.85, p.y * 2.1) - vFlow * (uTime * 1.45)));
      float rapidFoam = rapidMask * rapidStreak * 0.48;

      // Vehicle bow wave & wake bubbly lace + aerated froth trail + WaterSim tire foam
      float lace = smoothstep(0.14, 0.74, foamNoise * 0.60 + foamFine * 0.52 + 0.14);
      float aerated = smoothstep(0.22, 1.12, vWaveFoam) * 0.58;
      float simLace = liveSimFoam * smoothstep(0.08, 0.65, foamFine * 0.65 + foamNoise * 0.45 + 0.25);
      float carFoam = clamp(max(max(vWaveFoam * lace, aerated), simLace), 0.0, 1.0);

      float totalFoam = clamp(max(max(shoreFoam, carFoam), rapidFoam), 0.0, 1.0);
      vec3 foamShade = mix(vec3(0.82, 0.91, 0.97), vec3(1.00, 1.00, 1.00), clamp(dot(N, uSunDir) * 0.65 + 0.35, 0.0, 1.0));
      col = mix(col, foamShade, totalFoam * 0.92);

      // Crystal-clear shallow edge alpha fade meeting wet darkened riverbank cleanly
      float edgeAlpha = smoothstep(0.0, 0.22, vDepth);
      float alpha = clamp(mix(0.32, 0.90, depthT * 0.65 + fresnelVis * 0.35) + totalFoam * 0.36, 0.0, 0.98) * edgeAlpha;

      float fogFactor = smoothstep(uFogNear, uFogFar, vFogDepth);
      col = mix(col, uFogColor, fogFactor);

      gl_FragColor = vec4(col, alpha);
    }
  `;

  const geo = new THREE.PlaneGeometry(size, size, segments, segments);
  geo.rotateX(-Math.PI / 2);

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = waterLevel;
  scene.add(mesh);

  // Live Spray droplet Points renderer fed directly by Spray (max = 1500)
  const sprayDrawBuf = new Float32Array(spray.max * 3);
  const sprayGeo = new THREE.BufferGeometry();
  const sprayPosAttr = new THREE.BufferAttribute(sprayDrawBuf, 3);
  sprayPosAttr.setUsage(THREE.DynamicDrawUsage);
  sprayGeo.setAttribute('position', sprayPosAttr);
  sprayGeo.setDrawRange(0, 0);
  const sprayMat = new THREE.PointsMaterial({
    map: createSprayDropTexture(),
    color: 0xf4fbff,
    size: 0.28,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.90,
    depthWrite: false,
  });
  const sprayPoints = new THREE.Points(sprayGeo, sprayMat);
  sprayPoints.frustumCulled = false;
  sprayPoints.visible = false;
  scene.add(sprayPoints);

  function addRipple(wx, wz, strength = 1.0) {
    ripples[rippleHead].set(wx, wz, uniforms.uTime.value, Math.min(1.7, Math.max(0.15, strength)));
    rippleHead = (rippleHead + 1) % MAX_RIPPLES;
  }

  let lastEmitTime = -1;
  let emitSide = 0;
  let wasSimActive = false;
  const sprayFrac = new Float32Array(4);

  function update(
    timeSec,
    carX,
    carZ,
    dirX,
    dirZ,
    speed,
    inWater,
    depth = 0,
    steer = 0,
    dt = 1 / 60,
    groundHeightAt = heightAt,
    wheelOffsets = DEFAULT_WHEEL_OFFSETS
  ) {
    const safeDt = Math.min(Math.max(dt || 1 / 60, 0.001), 0.08);
    uniforms.uTime.value = timeSec;
    uniforms.uCarPos.value.set(carX, carZ);
    uniforms.uCarDir.value.set(dirX, dirZ);
    uniforms.uCarSpeed.value = Math.abs(speed);
    uniforms.uCarSteer.value += (steer - uniforms.uCarSteer.value) * 0.20;
    uniforms.uCarDepth.value += (Math.max(0, depth) - uniforms.uCarDepth.value) * 0.20;
    uniforms.uCarInWater.value += ((inWater ? 1 : 0) - uniforms.uCarInWater.value) * 0.22;

    const absSpd = Math.abs(speed);
    if (inWater || depth > 0.01) {
      waterSim.recenter(carX, carZ);
    }

    // Per-wheel WaterSim.disturb & Spray.emit using actual terrain ground height
    const rightX = -dirZ;
    const rightZ = dirX;
    const wList = Array.isArray(wheelOffsets)
      ? wheelOffsets
      : [wheelOffsets.FL, wheelOffsets.FR, wheelOffsets.RL, wheelOffsets.RR];
    for (let wi = 0; wi < wList.length; wi++) {
      const w = wList[wi];
      if (!w) continue;
      const wx = carX + dirX * w.fwd + rightX * w.right;
      const wz = carZ + dirZ * w.fwd + rightZ * w.right;
      const surfY = waterLevel + waterSim.surface(wx, wz);
      const terrY = groundHeightAt(wx, wz);
      const wd = Math.max(0, Math.min(1.5, surfY - terrY));
      if (wd > 0.03 && absSpd > 0.3) {
        waterSim.disturb(wx, wz, dirX, dirZ, absSpd, wd, safeDt);
        const frontGain = w.fwd > 0 ? 170 : 80;
        const exactDrops = absSpd * Math.min(wd, 0.45) * frontGain * safeDt + sprayFrac[wi];
        const emitN = Math.floor(exactDrops);
        sprayFrac[wi] = exactDrops - emitN;
        if (emitN > 0) {
          spray.emit(
            emitN,
            wx,
            surfY + 0.05,
            wz,
            dirX * speed,
            dirZ * speed,
            Math.sign(w.right),
            absSpd
          );
        }
      } else {
        sprayFrac[wi] = 0;
      }
    }

    waterSim.update(safeDt);
    spray.update(safeDt, waterLevel);

    if (waterSim.isActive) {
      uniforms.uSimOrigin.value.set(waterSim.originX, waterSim.originZ);
      uniforms.uSimActive.value = 1.0;
      waterSim.packToRGBA(simBytes);
      simTex.needsUpdate = true;
      wasSimActive = true;
    } else if (wasSimActive) {
      uniforms.uSimActive.value = 0.0;
      waterSim.packToRGBA(simBytes);
      simTex.needsUpdate = true;
      wasSimActive = false;
    }

    if (spray.activeCount > 0) {
      let ptr = 0;
      let count = 0;
      const sPos = spray.position;
      const sLife = spray.life;
      for (let i = 0; i < spray.max; i++) {
        if (sLife[i] <= 0) continue;
        const sp = i * 3;
        sprayDrawBuf[ptr++] = sPos[sp];
        sprayDrawBuf[ptr++] = sPos[sp + 1];
        sprayDrawBuf[ptr++] = sPos[sp + 2];
        count++;
      }
      sprayGeo.setDrawRange(0, count);
      sprayPosAttr.needsUpdate = true;
      sprayPoints.visible = count > 0;
    } else if (sprayPoints.visible) {
      sprayGeo.setDrawRange(0, 0);
      sprayPoints.visible = false;
    }

    const cadence = Math.max(0.044, 0.18 - absSpd * 0.0072);
    if (inWater && absSpd > 0.5 && timeSec - lastEmitTime > cadence) {
      lastEmitTime = timeSec;
      const force = Math.min(1.7, 0.40 + (absSpd * absSpd) / 112 + depth * 0.36);
      emitSide = (emitSide + 1) % 4;
      if (emitSide === 0) {
        addRipple(carX + dirX * 1.25 - rightX * 1.0, carZ + dirZ * 1.25 - rightZ * 1.0, force);
      } else if (emitSide === 1) {
        addRipple(carX + dirX * 1.25 + rightX * 1.0, carZ + dirZ * 1.25 + rightZ * 1.0, force);
      } else if (emitSide === 2) {
        addRipple(carX - dirX * 1.15 - rightX * 0.96, carZ - dirZ * 1.15 - rightZ * 0.96, force * 0.78);
      } else {
        addRipple(carX - dirX * 1.15 + rightX * 0.96, carZ - dirZ * 1.15 + rightZ * 0.96, force * 0.78);
      }
    }
  }

  function surfaceAtWorld(x, z) {
    return waterLevel + waterSim.surface(x, z);
  }

  function renderReflection(renderer, targetScene, mainCamera) {
    mainCamera.getWorldPosition(_camPos);
    if (_camPos.y <= waterLevel + 0.05) {
      uniforms.uHasReflection.value = 0.0;
      return;
    }
    uniforms.uHasReflection.value = 1.0;

    reflCam.fov = mainCamera.fov;
    reflCam.aspect = mainCamera.aspect;
    reflCam.near = mainCamera.near;
    reflCam.far = mainCamera.far;
    reflCam.updateProjectionMatrix();

    mainCamera.getWorldDirection(_lookDir);
    _up.set(0, 1, 0).applyQuaternion(mainCamera.quaternion);

    reflCam.position.set(_camPos.x, 2 * waterLevel - _camPos.y, _camPos.z);
    _reflDir.set(_lookDir.x, -_lookDir.y, _lookDir.z);
    _target.copy(reflCam.position).add(_reflDir);
    reflCam.up.set(_up.x, _up.y, _up.z);
    reflCam.lookAt(_target);
    reflCam.updateMatrixWorld(true);

    const prevRT = renderer.getRenderTarget();
    mesh.visible = false;
    renderer.setRenderTarget(reflRT);
    renderer.clear(true, true, false);
    renderer.render(targetScene, reflCam);
    renderer.setRenderTarget(prevRT);
    mesh.visible = true;
  }

  return {
    mesh,
    sprayPoints,
    waterSim,
    spray,
    uniforms,
    addRipple,
    surfaceAtWorld,
    update,
    renderReflection,
    reflectionTarget: reflRT,
  };
}
