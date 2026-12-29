/**
 * Real-time interactive GLSL water surface for Kashmir Rally (Three.js r128 compatible).
 * Features:
 * - Terrain-depth DataTexture for Beer-Lambert shallow-turquoise -> deep-teal color absorption
 * - Animated multi-directional swells & scrolling detail ripples
 * - Schlick Fresnel sky & golden sun specular reflections matching the HDRI horizon
 * - Animated lacy white shoreline foam lapping against riverbanks & ford edges
 * - Live car-reactive V-shaped Kelvin bow wake, behind-wheel turbulent foam trail,
 *   and 10-slot expanding concentric ring ripples (single-pass analytic normal gradients)
 */
import * as THREE from 'three';

const MAX_RIPPLES = 12;

export function createReactiveWater(scene, { size, waterLevel, heightAt, sunDir, fogColor = 0xcad2da, fogNear = 52, fogFar = 210, reflWidth = 512, reflHeight = 256, segments = 112 }) {
  const dSize = 128;
  const depthBytes = new Uint8Array(dSize * dSize * 4);
  for (let j = 0; j < dSize; j++) {
    const z = (j / (dSize - 1) - 0.5) * size;
    for (let i = 0; i < dSize; i++) {
      const x = (i / (dSize - 1) - 0.5) * size;
      const d = Math.max(0, waterLevel - heightAt(x, z));
      const v = Math.min(255, Math.round((d / 4.5) * 255));
      const o = (j * dSize + i) * 4;
      depthBytes[o] = v;
      depthBytes[o + 1] = v;
      depthBytes[o + 2] = v;
      depthBytes[o + 3] = 255;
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

  const ripples = Array.from({ length: MAX_RIPPLES }, () => new THREE.Vector4(0, 0, -999, 0));
  let rippleHead = 0;

  const uniforms = {
    uTime: { value: 0 },
    uSize: { value: size },
    uWaterY: { value: waterLevel },
    uDepthMap: { value: depthTex },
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
    uniform vec2 uCarPos;
    uniform vec2 uCarDir;
    uniform float uCarSpeed;
    uniform float uCarSteer;
    uniform float uCarDepth;
    uniform float uCarInWater;
    uniform vec4 uRipples[${MAX_RIPPLES}];

    varying vec3 vWorldPos;
    varying float vDepth;
    varying float vWaveFoam;
    varying float vFogDepth;
    varying vec4 vClipPos;

    float baseWave(vec2 p, float t) {
      float w = sin(p.x * 0.27 + t * 1.45) * 0.045;
      w += sin(p.y * 0.34 - t * 1.25 + p.x * 0.14) * 0.038;
      w += sin((p.x + p.y) * 0.58 + t * 2.1) * 0.022;
      w += sin((p.x * 0.7 - p.y * 0.9) * 0.45 - t * 1.8) * 0.018;
      return w;
    }

    float interactiveWave(vec2 p, float t, out float foam) {
      float h = 0.0;
      foam = 0.0;

      for (int i = 0; i < ${MAX_RIPPLES}; i++) {
        vec4 rp = uRipples[i];
        float age = t - rp.z;
        if (age > 0.0 && age < 4.0 && rp.w > 0.01) {
          float dist = length(p - rp.xy);
          float radius = age * 3.8 + 0.55;
          float band = dist - radius;
          float env = exp(-band * band * 1.35) * exp(-age * 0.78) * rp.w;
          float ring = sin(band * 6.5) * env * 0.16;
          h += ring;
          foam += env * smoothstep(0.15, 0.95, sin(band * 6.5) * 0.5 + 0.5) * 0.85;
        }
      }

      if (uCarInWater > 0.01) {
        vec2 rel = p - uCarPos;
        float along = dot(rel, uCarDir);
        vec2 rightDir = vec2(-uCarDir.y, uCarDir.x);
        float signedAcross = dot(rel, rightDir);
        float across = abs(signedAcross);
        // Hydrodynamic wave displacement scales sharply with speed^2 AND water depth
        float spdLin = clamp(uCarSpeed / 11.0, 0.12, 2.2);
        float depthBoost = 0.65 + clamp(uCarDepth / 0.75, 0.0, 0.95);
        float force = clamp((0.20 + spdLin * spdLin * 1.12) * depthBoost, 0.20, 3.6);
        // Steering-asymmetric surge throws a heavier wave crest toward the outside wheels
        float steerBias = 1.0 + clamp(-sign(signedAcross) * uCarSteer * 0.68, -0.38, 0.78);

        // Curling bow wave wall piling up ahead of front bumper & fender flares
        float bowDist = length(vec2(along - 1.62, across * 0.72));
        float bow = exp(-bowDist * bowDist * 0.62) * 0.28 * force * uCarInWater;
        h += bow;
        foam += bow * 4.8;

        // Dual V-shaped side spray crests erupting outward from front left & right tires
        float frontWing = exp(-pow((along - 0.85) / 1.35, 2.0)) * exp(-pow((across - (1.08 + spdLin * 0.32)) / 0.62, 2.0));
        h += frontWing * 0.24 * force * steerBias * uCarInWater;
        foam += frontWing * 1.9 * force * uCarInWater;

        // Carved dual tire trenches immediately behind FL/FR/RL/RR wheel tracks
        if (along < 1.3 && along > -12.0) {
          float tBack = 1.3 - along;
          float trench = exp(-pow((across - 0.98) / 0.44, 2.0)) * exp(-tBack * 0.22) * force * uCarInWater;
          h -= trench * 0.16;
          foam += trench * 1.25;
        }

        // Subtle suction trough displaced directly behind the rear bumper
        float troughDist = length(vec2(along + 1.15, across * 0.92));
        float trough = exp(-troughDist * troughDist * 1.05) * 0.16 * force * uCarInWater;
        h -= trough;

        // Expanding divergent Kelvin V-wake arms (~39° wedge) + churning propeller-like tire froth
        if (along < 2.2 && along > -22.0) {
          float back = 2.2 - along;
          float wakeX = 1.06 + back * (0.35 + spdLin * 0.12);
          float arm = exp(-pow((across - wakeX) / (0.46 + back * 0.105), 2.0)) * exp(-back * 0.12) * force * steerBias * uCarInWater;
          float osc = 0.50 + 0.50 * sin(back * 4.9 - t * (6.4 + spdLin * 2.8));
          h += arm * osc * 0.24;
          foam += arm * (0.62 + 0.38 * osc) * 1.22;

          // Lingering aerated center trail drifting behind both rear tires
          float track = exp(-pow(across / (1.36 + spdLin * 0.22), 2.0)) * exp(-back * 0.15) * force * uCarInWater;
          foam += track * 0.95;
        }
      }

      return h;
    }

    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vec2 uvD = wp.xz / uSize + 0.5;
      float rawD = texture2D(uDepthMap, uvD).r;
      float depth = rawD * 4.5;
      float wetMask = smoothstep(0.0, 0.35, depth);

      float foam = 0.0;
      float wBase = baseWave(wp.xz, uTime) * (0.35 + 0.65 * wetMask);
      float wCar = interactiveWave(wp.xz, uTime, foam) * smoothstep(0.0, 0.15, depth);
      wp.y += wBase + wCar;

      vWorldPos = wp.xyz;
      vDepth = depth;
      vWaveFoam = clamp(foam, 0.0, 1.6);

      vec4 mvPosition = viewMatrix * wp;
      vFogDepth = -mvPosition.z;
      vClipPos = projectionMatrix * mvPosition;
      gl_Position = vClipPos;
    }
  `;

  const fragmentShader = /* glsl */ `
    uniform float uTime;
    uniform sampler2D uReflectionMap;
    uniform float uHasReflection;
    uniform vec3 uSunDir;
    uniform vec3 uFogColor;
    uniform float uFogNear;
    uniform float uFogFar;
    uniform vec4 uRipples[${MAX_RIPPLES}];

    varying vec3 vWorldPos;
    varying float vDepth;
    varying float vWaveFoam;
    varying float vFogDepth;
    varying vec4 vClipPos;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }
    float vnoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
        u.y
      );
    }
    float fbm(vec2 p) {
      float s = 0.55 * vnoise(p);
      p = p * 2.13 + vec2(1.7, 9.2);
      s += 0.30 * vnoise(p);
      return s;
    }

    vec2 baseWaveGrad(vec2 p, float t) {
      // Analytic wave normal gradient + single micro-ripple detail (eliminates 6x fbm finite-diff stalls on mobile!)
      float gx = cos(p.x * 0.27 + t * 1.45) * 0.08 + cos(p.x * 0.72 + p.y * 0.55 - t * 1.8) * 0.05;
      float gz = cos(p.y * 0.34 - t * 1.25) * 0.07 + cos(p.y * 0.85 - p.x * 0.42 + t * 1.6) * 0.05;
      float micro = (vnoise(p * 1.45 + vec2(t * 0.45, -t * 0.32)) - 0.5) * 0.22;
      float micro2 = (vnoise(p * 2.65 - vec2(t * 0.62, t * 0.41)) - 0.5) * 0.14;
      return vec2(gx + micro, gz + micro2) * 1.35;
    }

    void main() {
      vec2 p = vWorldPos.xz;
      vec2 grad = baseWaveGrad(p, uTime);

      // Single-pass analytic ripple gradient so HDRI sky reflections bend across every car wake ring
      for (int i = 0; i < ${MAX_RIPPLES}; i++) {
        vec4 rp = uRipples[i];
        float age = uTime - rp.z;
        if (age > 0.0 && age < 4.0 && rp.w > 0.01) {
          vec2 d = p - rp.xy;
          float dist = length(d) + 0.001;
          float band = dist - (age * 3.8 + 0.55);
          float env = exp(-band * band * 1.35) * exp(-age * 0.78) * rp.w;
          float dhdr = cos(band * 6.5) * 6.5 * env * 0.09;
          grad -= (d / dist) * dhdr;
        }
      }
      vec3 N = normalize(vec3(grad.x, 1.0, grad.y));

      vec3 V = normalize(cameraPosition - vWorldPos);
      float NdotV = clamp(dot(N, V), 0.0, 1.0);
      float fresnel = 0.06 + 0.76 * pow(1.0 - NdotV, 3.8);

      float depthT = clamp(vDepth / 2.2, 0.0, 1.0);
      // Natural Kashmir glacier-fed emerald-slate river tones under crisp Himalayan sky
      vec3 shallowCol = vec3(0.16, 0.44, 0.45);
      vec3 midCol     = vec3(0.06, 0.28, 0.36);
      vec3 deepCol    = vec3(0.02, 0.14, 0.24);
      vec3 waterCol = mix(shallowCol, midCol, smoothstep(0.0, 0.42, depthT));
      waterCol = mix(waterCol, deepCol, smoothstep(0.32, 1.0, depthT));

      // Dual-layer animated shallow underwater caustics shimmering across riverbeds
      float caustA = smoothstep(0.46, 0.78, fbm(p * 1.45 + vec2(uTime * 0.65, -uTime * 0.48)));
      float caustB = smoothstep(0.50, 0.82, fbm(p * 2.15 - vec2(uTime * 0.42, uTime * 0.56)));
      float caustic = caustA * 0.62 + caustB * 0.52;
      waterCol += vec3(0.20, 0.24, 0.21) * caustic * (1.0 - depthT) * 0.90;

      vec3 R = reflect(-V, N);
      float rElev = clamp(R.y, 0.0, 1.0);
      vec3 skyRefl = mix(vec3(0.875, 0.525, 0.282), vec3(0.24, 0.29, 0.44), pow(rElev, 0.58));

      // Projective planar reflection perturbed by live wave & wake normals
      vec2 ndc = vClipPos.xy / max(vClipPos.w, 0.001);
      vec2 reflUv = vec2(ndc.x * 0.5 + 0.5, 0.5 - ndc.y * 0.5);
      vec2 distort = grad * (0.052 + 0.032 * (1.0 - depthT));
      vec2 sampleUv = clamp(reflUv + distort, vec2(0.004), vec2(0.996));
      vec3 planarCol = texture2D(uReflectionMap, sampleUv).rgb;
      float reflBlend = clamp(uHasReflection * 0.88, 0.0, 1.0);
      vec3 envRefl = mix(skyRefl, planarCol, reflBlend);

      vec3 H = normalize(uSunDir + V);
      float specTight = pow(max(dot(N, H), 0.0), 195.0) * 2.8;
      float specSoft  = pow(max(dot(N, H), 0.0), 28.0) * 0.42;
      // Crisp dancing golden-orange sun sparkles on churned turbulent wake crests
      float glintNoise = smoothstep(0.66, 0.94, fbm(p * 3.8 + vec2(uTime * 1.4, -uTime * 1.1)));
      vec3 sunGlint = vec3(1.0, 0.78, 0.48) * (specTight + specSoft + glintNoise * vWaveFoam * 0.52);

      float reflWeight = clamp(mix(0.26, 0.92, fresnel), 0.0, 0.93);
      vec3 col = mix(waterCol, envRefl, reflWeight) + sunGlint;

      float foamNoise = fbm(p * 1.9 + vec2(uTime * 0.32, uTime * 0.24));
      float foamFine  = fbm(p * 4.6 - vec2(uTime * 0.65, -uTime * 0.52));
      float shoreBand = 1.0 - smoothstep(0.02, 0.65, vDepth);
      float shoreRipple = 0.5 + 0.5 * sin(vDepth * 14.5 - uTime * 2.9 + foamNoise * 4.5);
      float shoreFoam = shoreBand * smoothstep(0.20, 0.66, shoreRipple * 0.65 + foamNoise * 0.55) * 0.92;

      // Two-stage whitewater foam: crisp bubbly lace + softer aerated froth trailing behind wake arms
      float lace = smoothstep(0.18, 0.76, foamNoise * 0.62 + foamFine * 0.48 + 0.14);
      float aerated = smoothstep(0.25, 1.15, vWaveFoam) * 0.48;
      float carFoam = clamp(max(vWaveFoam * lace, aerated), 0.0, 1.0);
      float totalFoam = clamp(max(shoreFoam, carFoam), 0.0, 1.0);
      // Warm evening sunlit whitewater foam tint
      vec3 foamCol = mix(vec3(0.84, 0.80, 0.78), vec3(1.00, 0.90, 0.78), clamp(dot(N, uSunDir) * 0.7 + 0.3, 0.0, 1.0));
      col = mix(col, foamCol, totalFoam * 0.90);

      float edgeAlpha = smoothstep(0.0, 0.26, vDepth);
      float alpha = clamp(mix(0.40, 0.89, depthT * 0.7 + fresnel * 0.3) + totalFoam * 0.32, 0.0, 0.97) * edgeAlpha;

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

  function addRipple(wx, wz, strength = 1.0) {
    ripples[rippleHead].set(wx, wz, uniforms.uTime.value, Math.min(1.6, Math.max(0.15, strength)));
    rippleHead = (rippleHead + 1) % MAX_RIPPLES;
  }

  let lastEmitTime = -1;
  let emitSide = 0;
  function update(timeSec, carX, carZ, dirX, dirZ, speed, inWater, depth = 0, steer = 0) {
    uniforms.uTime.value = timeSec;
    uniforms.uCarPos.value.set(carX, carZ);
    uniforms.uCarDir.value.set(dirX, dirZ);
    uniforms.uCarSpeed.value = Math.abs(speed);
    uniforms.uCarSteer.value += (steer - uniforms.uCarSteer.value) * 0.20;
    uniforms.uCarDepth.value += (Math.max(0, depth) - uniforms.uCarDepth.value) * 0.20;
    uniforms.uCarInWater.value += ((inWater ? 1 : 0) - uniforms.uCarInWater.value) * 0.22;

    const absSpd = Math.abs(speed);
    const cadence = Math.max(0.048, 0.19 - absSpd * 0.0075);
    if (inWater && absSpd > 0.6 && timeSec - lastEmitTime > cadence) {
      lastEmitTime = timeSec;
      const rightX = -dirZ;
      const rightZ = dirX;
      // Nonlinear kinetic wave strength proportional to car speed^2 & water depth
      const force = Math.min(1.6, 0.38 + (absSpd * absSpd) / 118 + depth * 0.34);
      // Stagger ripple emission across front-left, front-right, and rear-center wheel wakes!
      emitSide = (emitSide + 1) % 3;
      if (emitSide === 0) {
        addRipple(carX + dirX * 1.18 - rightX * 0.98, carZ + dirZ * 1.18 - rightZ * 0.98, force * 0.95);
      } else if (emitSide === 1) {
        addRipple(carX + dirX * 1.18 + rightX * 0.98, carZ + dirZ * 1.18 + rightZ * 0.98, force * 0.95);
      } else {
        addRipple(carX - dirX * 0.95, carZ - dirZ * 0.95, force * 0.72);
      }
    }
  }

  function renderReflection(renderer, targetScene, mainCamera) {
    // Skip reflection rendering if camera is underwater
    mainCamera.getWorldPosition(_camPos);
    if (_camPos.y <= waterLevel + 0.05) {
      uniforms.uHasReflection.value = 0.0;
      return;
    }
    uniforms.uHasReflection.value = 1.0;

    // Mirror camera cleanly across horizontal plane y = waterLevel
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
    // Keep camera up pointing +Y so horizontal right (+X) matches mainCam; shader flips V (0.5 - ndc.y * 0.5)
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

  return { mesh, uniforms, addRipple, update, renderReflection, reflectionTarget: reflRT };
}
