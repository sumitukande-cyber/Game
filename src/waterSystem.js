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

const MAX_RIPPLES = 10;

export function createReactiveWater(scene, { size, waterLevel, heightAt, sunDir, fogColor = 0xe2ccb0, fogNear = 105, fogFar = 470, reflWidth = 512, reflHeight = 256 }) {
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
        float across = abs(dot(rel, rightDir));
        float spd = clamp(uCarSpeed / 12.0, 0.15, 1.4);

        float bowDist = length(vec2(along - 1.45, across * 0.9));
        float bow = exp(-bowDist * bowDist * 0.9) * 0.18 * spd * uCarInWater;
        h += bow;
        foam += bow * 4.0;

        if (along < 1.8 && along > -13.0) {
          float back = 1.8 - along;
          float wakeX = 0.95 + back * 0.36;
          float arm = exp(-pow((across - wakeX) / (0.42 + back * 0.08), 2.0)) * exp(-back * 0.18) * spd * uCarInWater;
          float osc = 0.55 + 0.45 * sin(back * 4.2 - t * 6.0);
          h += arm * osc * 0.15;
          foam += arm * (0.55 + 0.45 * osc) * 0.95;

          float track = exp(-pow(across / 1.15, 2.0)) * exp(-back * 0.24) * spd * uCarInWater;
          foam += track * 0.72;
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
      float s = 0.0;
      float a = 0.5;
      for (int i = 0; i < 3; i++) {
        s += a * vnoise(p);
        p = p * 2.07 + vec2(1.7, 9.2);
        a *= 0.5;
      }
      return s;
    }

    float baseRipple(vec2 p, float t) {
      float h = fbm(p * 0.65 + vec2(t * 0.42, -t * 0.28)) * 0.24;
      h += fbm(p * 1.45 - vec2(t * 0.58, t * 0.36)) * 0.14;
      h += sin(p.x * 0.27 + t * 1.45) * 0.06 + sin(p.y * 0.34 - t * 1.25) * 0.05;
      return h;
    }

    void main() {
      vec2 p = vWorldPos.xz;
      float eps = 0.18;
      float hc = baseRipple(p, uTime);
      float hx = baseRipple(p + vec2(eps, 0.0), uTime);
      float hz = baseRipple(p + vec2(0.0, eps), uTime);
      vec2 grad = vec2(hc - hx, hc - hz) * 1.45;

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
      vec3 shallowCol = vec3(0.16, 0.64, 0.69);
      vec3 midCol     = vec3(0.06, 0.44, 0.56);
      vec3 deepCol    = vec3(0.03, 0.24, 0.38);
      vec3 waterCol = mix(shallowCol, midCol, smoothstep(0.0, 0.42, depthT));
      waterCol = mix(waterCol, deepCol, smoothstep(0.32, 1.0, depthT));

      float caustic = smoothstep(0.50, 0.78, fbm(p * 1.35 + vec2(uTime * 0.6, -uTime * 0.45)));
      waterCol += vec3(0.18, 0.26, 0.24) * caustic * (1.0 - depthT) * 0.85;

      vec3 R = reflect(-V, N);
      float rElev = clamp(R.y, 0.0, 1.0);
      vec3 skyRefl = mix(vec3(0.90, 0.84, 0.75), vec3(0.26, 0.56, 0.89), pow(rElev, 0.55));

      // Projective planar reflection perturbed by live wave & wake normals
      vec2 ndc = vClipPos.xy / max(vClipPos.w, 0.001);
      vec2 reflUv = vec2(ndc.x * 0.5 + 0.5, 0.5 - ndc.y * 0.5);
      vec2 distort = grad * (0.042 + 0.025 * (1.0 - depthT));
      vec2 sampleUv = clamp(reflUv + distort, vec2(0.004), vec2(0.996));
      vec3 planarCol = texture2D(uReflectionMap, sampleUv).rgb;
      float reflBlend = clamp(uHasReflection * 0.86, 0.0, 1.0);
      vec3 envRefl = mix(skyRefl, planarCol, reflBlend);

      vec3 H = normalize(uSunDir + V);
      float specTight = pow(max(dot(N, H), 0.0), 170.0) * 1.85;
      float specSoft  = pow(max(dot(N, H), 0.0), 28.0) * 0.30;
      vec3 sunGlint = vec3(1.0, 0.91, 0.72) * (specTight + specSoft);

      float reflWeight = clamp(mix(0.28, 0.90, fresnel), 0.0, 0.92);
      vec3 col = mix(waterCol, envRefl, reflWeight) + sunGlint;

      float foamNoise = fbm(p * 1.9 + vec2(uTime * 0.32, uTime * 0.24));
      float shoreBand = 1.0 - smoothstep(0.02, 0.62, vDepth);
      float shoreRipple = 0.5 + 0.5 * sin(vDepth * 14.0 - uTime * 2.8 + foamNoise * 4.5);
      float shoreFoam = shoreBand * smoothstep(0.22, 0.66, shoreRipple * 0.65 + foamNoise * 0.55) * 0.9;

      float lace = smoothstep(0.22, 0.78, foamNoise * 0.75 + 0.35);
      float carFoam = clamp(vWaveFoam * lace, 0.0, 1.0);
      float totalFoam = clamp(max(shoreFoam, carFoam), 0.0, 1.0);
      col = mix(col, vec3(0.94, 0.97, 0.99), totalFoam * 0.88);

      float edgeAlpha = smoothstep(0.0, 0.28, vDepth);
      float alpha = clamp(mix(0.42, 0.88, depthT * 0.7 + fresnel * 0.3) + totalFoam * 0.28, 0.0, 0.96) * edgeAlpha;

      float fogFactor = smoothstep(uFogNear, uFogFar, vFogDepth);
      col = mix(col, uFogColor, fogFactor);

      gl_FragColor = vec4(col, alpha);
    }
  `;

  const geo = new THREE.PlaneGeometry(size, size, 96, 96);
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
  function update(timeSec, carX, carZ, dirX, dirZ, speed, inWater, depth = 0) {
    uniforms.uTime.value = timeSec;
    uniforms.uCarPos.value.set(carX, carZ);
    uniforms.uCarDir.value.set(dirX, dirZ);
    uniforms.uCarSpeed.value = Math.abs(speed);
    uniforms.uCarInWater.value += ((inWater ? 1 : 0) - uniforms.uCarInWater.value) * 0.14;

    if (inWater && Math.abs(speed) > 1.0 && timeSec - lastEmitTime > 0.14) {
      lastEmitTime = timeSec;
      const strength = Math.min(1.4, 0.38 + Math.abs(speed) * 0.075 + depth * 0.25);
      addRipple(carX + dirX * 1.1, carZ + dirZ * 1.1, strength);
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
    _target.copy(reflCam.position).add(new THREE.Vector3(_lookDir.x, -_lookDir.y, _lookDir.z));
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
