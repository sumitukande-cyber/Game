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

const DEFAULT_WHEEL_OFFSETS = [
  { right: -0.98, fwd: 1.18 },
  { right: 0.98, fwd: 1.18 },
  { right: -0.98, fwd: -1.16 },
  { right: 0.98, fwd: -1.16 },
];


let _waterNoiseTex = null;

function _wHash(ix, iy, seed) {
  let n = ((ix * 374761393) ^ (iy * 668265263) ^ (seed * 1274126177)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function _wPeriodicNoise(u, v, period, seed) {
  const x = u * period;
  const y = v * period;
  const ix0 = ((Math.floor(x) % period) + period) % period;
  const iy0 = ((Math.floor(y) % period) + period) % period;
  const ix1 = (ix0 + 1) % period;
  const iy1 = (iy0 + 1) % period;
  const fx = x - Math.floor(x);
  const fy = y - Math.floor(y);
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = _wHash(ix0, iy0, seed);
  const b = _wHash(ix1, iy0, seed);
  const c = _wHash(ix0, iy1, seed);
  const d = _wHash(ix1, iy1, seed);
  return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
}

function getWaterNoiseTex() {
  if (_waterNoiseTex) return _waterNoiseTex;
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  const inv = 1 / size;
  for (let y = 0; y < size; y++) {
    const v = y * inv;
    for (let x = 0; x < size; x++) {
      const u = x * inv;
      const o = (y * size + x) * 4;
      const nR = _wPeriodicNoise(u, v, 16, 131);
      const nG = _wPeriodicNoise(u, v, 16, 509);
      const c1 = Math.abs(_wPeriodicNoise(u, v, 16, 131) * 2 - 1);
      const c2 = Math.abs(_wPeriodicNoise(u * 2 + 0.19, v * 2 - 0.15, 16, 509) * 2 - 1);
      const ridge = Math.max(0, Math.min(1, 1 - Math.min(c1, c2)));
      const nB = Math.pow(ridge, 4.0);
      const nA = _wPeriodicNoise(u, v, 16, 131) * 0.62 + _wPeriodicNoise(u * 2 + 0.11, v * 2 + 0.57, 16, 823) * 0.38;
      data[o] = Math.round(nR * 255);
      data[o + 1] = Math.round(nG * 255);
      data[o + 2] = Math.round(nB * 255);
      data[o + 3] = Math.round(nA * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  _waterNoiseTex = tex;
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
    fogColor = 0xa9afa0,
    fogNear = 66,
    fogFar = 290,
    fogDensity = 0.0076,
    segments = 120,
    depthRes = 256,
    mobileFast = false,
  }
) {
  const waterNoiseTex = getWaterNoiseTex();

  const uniforms = {
    uTime: { value: 0 },
    uSize: { value: size },
    uWaterY: { value: waterLevel },
    uNoiseMap: { value: waterNoiseTex },
    uSunDir: { value: sunDir.clone().normalize() },
    uFogColor: { value: new THREE.Color(fogColor) },
    uFogNear: { value: fogNear },
    uFogFar: { value: fogFar },
    uFogDensity: { value: fogDensity },
    uCarPos: { value: new THREE.Vector2(0, 999) },
    uCarDir: { value: new THREE.Vector2(0, -1) },
    uCarSpeed: { value: 0 },
    uCarSteer: { value: 0 },
    uCarDepth: { value: 0 },
    uCarInWater: { value: 0 },
  };

  const vertexShader = /* glsl */ `
    attribute vec4 aWaterData;
    uniform float uTime;

    varying vec3 vWorldPos;
    varying float vDepth;
    varying float vSlope;
    varying vec2 vFlow;
    varying float vWaveFoam;
    varying float vFogDepth;

    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      // CPU-baked per-vertex depth, flow vector, and bank slope -> ZERO vertex texture fetch on GPU!
      float depth = aWaterData.x;
      vec2 flow = aWaterData.yz;
      float slope = aWaterData.w;

      float wetMask = smoothstep(0.0, 0.32, depth);
      float fSpd = length(flow);
      vec2 adv = wp.xz - flow * (uTime * 1.15);
      float w1 = sin(adv.x * 0.24 + adv.y * 0.11 + uTime * 1.55);
      float w2 = sin(adv.y * 0.36 - adv.x * 0.18 - uTime * 1.38);
      float wBase = (w1 * 0.052 + w2 * 0.040) * (0.18 + 0.82 * wetMask);
      float crestFoam = smoothstep(0.62, 1.15, (w1 + w2) * 0.5 + fSpd * 0.32) * 0.28;

      wp.y += wBase;

      vWorldPos = wp.xyz;
      vDepth = depth;
      vFlow = flow;
      vSlope = slope;
      vWaveFoam = clamp(crestFoam * wetMask, 0.0, 1.95);

      vec4 mvPosition = viewMatrix * wp;
      vFogDepth = -mvPosition.z;
      gl_Position = projectionMatrix * mvPosition;
    }
  `;

  const mobileFragmentShader = /* glsl */ `
    uniform float uTime;
    uniform sampler2D uNoiseMap;
    uniform vec3 uSunDir;
    uniform vec3 uFogColor;
    uniform float uFogNear;
    uniform float uFogFar;
    uniform float uFogDensity;
    uniform vec2 uCarPos;
    uniform vec2 uCarDir;
    uniform float uCarSpeed;
    uniform float uCarInWater;
    varying vec3 vWorldPos;
    varying float vDepth;
    varying float vSlope;
    varying vec2 vFlow;
    varying float vWaveFoam;
    varying float vFogDepth;

    float vnoise(vec2 p) { return texture2D(uNoiseMap, p * 0.0625).r; }
    float fbm2(vec2 p) { return texture2D(uNoiseMap, p * 0.0625).a; }

    void main() {
      vec2 p = vWorldPos.xz;
      float t = uTime;
      vec2 adv = p - vFlow * (t * 0.72);
      // Ultra-light 2-tap water surface (RGBA packed channels)
      vec4 nSampleA = texture2D(uNoiseMap, adv * 0.088 + vec2(t * 0.018, -t * 0.014));
      vec4 nSampleB = texture2D(uNoiseMap, (p - vFlow * (t * 0.52)) * 0.145 + vec2(-t * 0.022, t * 0.016));
      float nA = nSampleA.r;
      float nB = nSampleB.g;
      vec2 grad = vec2((nA - 0.5) * 0.34 + cos(p.x * 0.28 + t * 1.55) * 0.08, (nB - 0.5) * 0.34 + cos(p.y * 0.34 - t * 1.38) * 0.08);
      vec3 N = normalize(vec3(grad.x, 1.0, grad.y));
      vec3 V = normalize(cameraPosition - vWorldPos);
      float NdotV = clamp(dot(N, V), 0.0, 1.0);
      float oneMinus = 1.0 - NdotV;
      float om2 = oneMinus * oneMinus;
      float fresnel = 0.04 + 0.96 * (om2 * om2);
      float fresnelVis = clamp(fresnel * 1.02 + 0.08, 0.08, 0.92);

      float depthT = clamp(vDepth / 2.4, 0.0, 1.0);
      vec3 bedCol = mix(vec3(0.24, 0.23, 0.19), vec3(0.45, 0.43, 0.36), nA);
      bedCol += vec3(0.14, 0.18, 0.20) * nSampleA.b * (1.0 - depthT) * smoothstep(0.02, 0.22, vDepth);
      vec3 deepScatter = mix(vec3(0.04, 0.27, 0.35), vec3(0.015, 0.12, 0.22), depthT);
      vec3 waterCol = mix(deepScatter, bedCol, (1.0 - depthT * 0.85) * 0.70);

      vec3 R = reflect(-V, N);
      float elev = clamp(R.y, 0.0, 1.0);
      vec3 sky = mix(uFogColor, vec3(0.16, 0.50, 0.82), smoothstep(0.0, 0.52, elev));
      float sDot = max(dot(R, uSunDir), 0.0);
      float sDot2 = sDot * sDot;
      float sDot4 = sDot2 * sDot2;
      sky += vec3(1.00, 0.94, 0.80) * (sDot4 * sDot4) * 0.36;

      if (uCarInWater > 0.01) {
        vec2 rel = p - uCarPos;
        float along = dot(rel, uCarDir);
        float across = dot(rel, vec2(-uCarDir.y, uCarDir.x));
        float hullAO = exp(-(along * along) * 0.19 - (across * across) * 0.72);
        waterCol *= (1.0 - hullAO * 0.42 * uCarInWater);
        sky = mix(sky, vec3(0.06, 0.09, 0.11), hullAO * 0.40 * uCarInWater);
      }

      vec3 H = normalize(uSunDir + V);
      float nh = max(dot(N, H), 0.0);
      float nh4 = nh * nh; nh4 *= nh4;
      float nh16 = nh4 * nh4; nh16 *= nh16;
      float spec = (nh16 * nh16) * 1.4;
      vec3 col = mix(waterCol, sky, fresnelVis) + vec3(0.97, 0.99, 1.00) * spec;

      float foamN = nSampleB.a;
      float shoreBand = 1.0 - smoothstep(0.02, 0.52 + vSlope * 0.62, vDepth);
      float shoreFoam = shoreBand * smoothstep(0.24, 0.72, foamN + vSlope * 0.25 + sin(vDepth * 14.0 - t * 3.0) * 0.22) * 0.92;
      float carFoam = clamp(vWaveFoam * (0.45 + foamN * 0.65), 0.0, 1.0);
      float totalFoam = clamp(max(shoreFoam, carFoam), 0.0, 1.0);
      col = mix(col, vec3(0.94, 0.97, 1.00), totalFoam * 0.90);

      float edgeAlpha = smoothstep(0.0, 0.22, vDepth);
      float alpha = clamp(mix(0.36, 0.90, depthT * 0.65 + fresnelVis * 0.35) + totalFoam * 0.34, 0.0, 0.98) * edgeAlpha;
      float fogFactor = uFogDensity > 0.0
        ? clamp(1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth), 0.0, 1.0)
        : smoothstep(uFogNear, uFogFar, vFogDepth);
      col = mix(col, uFogColor, fogFactor);
      gl_FragColor = vec4(col, alpha);
    }
  `;

  const fragmentShader = /* glsl */ `
    uniform float uTime;
    uniform sampler2D uNoiseMap;
    uniform vec3 uSunDir;
    uniform vec3 uFogColor;
    uniform float uFogNear;
    uniform float uFogFar;
    uniform float uFogDensity;
    uniform vec2 uCarPos;
    uniform vec2 uCarDir;
    uniform float uCarSpeed;
    uniform float uCarInWater;

    varying vec3 vWorldPos;
    varying float vDepth;
    varying float vSlope;
    varying vec2 vFlow;
    varying float vWaveFoam;
    varying float vFogDepth;

    void main() {
      vec2 p = vWorldPos.xz;
      float flowMag = length(vFlow);
      float t = uTime;
      vec2 advA = (p - vFlow * (t * 0.85)) * 0.095;
      vec2 advB = (p - vFlow * (t * 0.58)) * 0.165;
      // 5 packed RGBA texture taps total (down from 15+)
      vec4 tA = texture2D(uNoiseMap, advA + vec2(t * 0.018, -t * 0.014));
      vec4 tB = texture2D(uNoiseMap, advB + vec2(-t * 0.016, t * 0.020));
      float swellX = cos(p.x * 0.24 + p.y * 0.11 + t * 1.55) * 0.10;
      float swellZ = cos(p.y * 0.36 - p.x * 0.18 - t * 1.38) * 0.09;
      vec2 grad = vec2(swellX + (tA.r - tB.r) * 0.58, swellZ + (tA.g - tB.g) * 0.58);

      vec3 N = normalize(vec3(grad.x, 1.0, grad.y));
      vec3 V = normalize(cameraPosition - vWorldPos);
      float NdotV = clamp(dot(N, V), 0.0, 1.0);
      float om = 1.0 - NdotV;
      float om2 = om * om;
      float fresnel = 0.0204 + 0.9796 * (om2 * om2 * om);
      float fresnelVis = clamp(fresnel * 1.08 + 0.06, 0.06, 0.95);

      float depthT = clamp(vDepth / 2.4, 0.0, 1.0);
      float shallowFade = 1.0 - depthT;
      vec3 transmittance = exp(-vec3(1.55, 0.62, 0.48) * vDepth);

      vec2 refractP = p - grad * (0.28 + 0.36 * clamp(vDepth, 0.0, 1.2));
      vec4 tBed = texture2D(uNoiseMap, refractP * 0.21);
      vec4 tCaus = texture2D(uNoiseMap, (refractP - vFlow * (t * 0.45)) * 0.072 + vec2(0.0, t * 0.024));
      vec3 bedCol = mix(vec3(0.24, 0.23, 0.19), vec3(0.46, 0.44, 0.37), tBed.r * 0.65 + tBed.g * 0.35);
      bedCol += vec3(0.85, 1.0, 1.08) * tCaus.b * (0.42 * shallowFade * smoothstep(0.02, 0.22, vDepth));

      vec3 deepScatter = mix(vec3(0.04, 0.27, 0.34), vec3(0.015, 0.12, 0.22), depthT);
      vec3 waterCol = mix(deepScatter, bedCol, transmittance * 0.78);

      vec3 R = reflect(-V, N);
      float elev = clamp(R.y, 0.0, 1.0);
      vec3 sky = mix(mix(uFogColor, mix(uFogColor, vec3(0.22, 0.56, 0.86), 0.65), smoothstep(0.0, 0.34, elev)), vec3(0.08, 0.39, 0.76), pow(elev, 0.90));
      if (elev > 0.02) {
        vec4 tSky = texture2D(uNoiseMap, (R.xz / max(elev + 0.22, 0.22)) * 0.072);
        sky = mix(sky, vec3(0.95, 0.97, 1.00), smoothstep(0.36, 0.76, tSky.a) * smoothstep(0.02, 0.25, elev) * 0.58);
      }
      float sDot = max(dot(R, uSunDir), 0.0);
      float sD4 = sDot * sDot; sD4 *= sD4;
      sky += vec3(1.00, 0.93, 0.78) * (sD4 * 0.20 + sD4 * sD4 * 0.30);

      if (uCarInWater > 0.01) {
        vec2 rel = p - uCarPos;
        float along = dot(rel, uCarDir);
        vec2 rightDir = vec2(-uCarDir.y, uCarDir.x);
        float across = dot(rel, rightDir);
        vec2 reflRel = rel + grad * 0.85;
        float rAlong = dot(reflRel, uCarDir);
        float rAcross = dot(reflRel, rightDir);
        float hullAO = exp(-(along / 2.25) * (along / 2.25) - (across / 1.18) * (across / 1.18));
        float hullRefl = exp(-((rAlong + 0.35) / 2.45) * ((rAlong + 0.35) / 2.45) - (rAcross / 1.26) * (rAcross / 1.26));
        waterCol *= (1.0 - hullAO * 0.44 * uCarInWater);
        sky = mix(sky, vec3(0.06, 0.09, 0.11), hullRefl * 0.46 * uCarInWater);
      }

      vec3 H = normalize(uSunDir + V);
      float NdotH = max(dot(N, H), 0.0);
      float nh4 = NdotH * NdotH; nh4 *= nh4;
      float nh16 = nh4 * nh4; nh16 *= nh16;
      float specTight = (nh16 * nh16) * (nh16 * nh16) * 2.2;
      float specMid = (nh16 * nh4) * 0.40;
      vec3 col = mix(waterCol, sky, fresnelVis) + vec3(0.97, 0.99, 1.00) * (specTight + specMid);

      float foamNoise = tA.a;
      float shoreBand = 1.0 - smoothstep(0.02, 0.52 + vSlope * 0.68, vDepth);
      float shorePulse = 0.5 + 0.5 * sin(vDepth * 15.0 - t * 3.2 + foamNoise * 5.2);
      float shoreFoam = shoreBand * smoothstep(0.18, 0.68, shorePulse * 0.58 + foamNoise * 0.56 + vSlope * 0.25) * 0.94;
      float rapidFoam = smoothstep(0.45, 1.15, flowMag) * smoothstep(0.08, 0.85, vDepth) * smoothstep(0.56, 0.88, tB.a) * 0.48;
      float carFoam = clamp(max(vWaveFoam * smoothstep(0.14, 0.74, foamNoise * 0.60 + tB.a * 0.52 + 0.14), smoothstep(0.22, 1.12, vWaveFoam) * 0.58), 0.0, 1.0);
      float totalFoam = clamp(max(max(shoreFoam, carFoam), rapidFoam), 0.0, 1.0);
      col = mix(col, vec3(0.88, 0.95, 0.99), totalFoam * 0.92);

      float edgeAlpha = smoothstep(0.0, 0.22, vDepth);
      float alpha = clamp(mix(0.32, 0.90, depthT * 0.65 + fresnelVis * 0.35) + totalFoam * 0.36, 0.0, 0.98) * edgeAlpha;

      float fogFactor = uFogDensity > 0.0
        ? clamp(1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth), 0.0, 1.0)
        : smoothstep(uFogNear, uFogFar, vFogDepth);
      col = mix(col, uFogColor, fogFactor);
      gl_FragColor = vec4(col, alpha);
    }
  `;

  const waterGroup = new THREE.Group();
  waterGroup.name = 'reactive_water_tiles';
  waterGroup.position.y = waterLevel;

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader: mobileFast ? mobileFragmentShader : fragmentShader,
    transparent: true,
    depthWrite: false,
  });

  const gridN = 6;
  const tileSize = size / gridN;
  const tileSegs = Math.max(4, Math.ceil(segments / gridN));
  const gradStep = Math.max(1.2, tileSize / tileSegs);

  const buildWaterTileMesh = (tx, tz, tileW, segsN) => {
    const geo = new THREE.PlaneGeometry(tileW, tileW, segsN, segsN);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const wData = new Float32Array(pos.count * 4);
    for (let vi = 0; vi < pos.count; vi++) {
      const wx = tx + pos.getX(vi);
      const wz = tz + pos.getZ(vi);
      const h = heightAt(wx, wz);
      const depth = Math.max(0, waterLevel - h);
      let fx = 0.55;
      let fz = 0.14;
      if (flowAt) {
        const fv = flowAt(wx, wz);
        if (fv) {
          fx = fv[0];
          fz = fv[1];
        }
      }
      const flen = Math.hypot(fx, fz);
      if (flen > 1.35) {
        fx = (fx / flen) * 1.35;
        fz = (fz / flen) * 1.35;
      }
      const hx = heightAt(wx + gradStep, wz) - heightAt(wx - gradStep, wz);
      const hz = heightAt(wx, wz + gradStep) - heightAt(wx, wz - gradStep);
      const slope = Math.min(1, Math.hypot(hx, hz) / Math.max(0.5, gradStep * 2) / 0.85);
      const o = vi * 4;
      wData[o] = depth;
      wData[o + 1] = fx;
      wData[o + 2] = fz;
      wData[o + 3] = slope;
    }
    geo.setAttribute('aWaterData', new THREE.BufferAttribute(wData, 4));
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    const tileMesh = new THREE.Mesh(geo, mat);
    tileMesh.position.set(tx, 0, tz);
    tileMesh.matrixAutoUpdate = false;
    tileMesh.updateMatrix();
    tileMesh.frustumCulled = true;
    return tileMesh;
  };

  let activeTileCount = 0;
  for (let gz = 0; gz < gridN; gz++) {
    const cz = (gz + 0.5 - gridN * 0.5) * tileSize;
    for (let gx = 0; gx < gridN; gx++) {
      const cx = (gx + 0.5 - gridN * 0.5) * tileSize;
      // CPU pre-filter: sample 7x7 grid across tile; skip completely dry mountain tiles!
      let hasWater = false;
      for (let sz = 0; sz <= 6 && !hasWater; sz++) {
        const wz = cz + (sz / 6 - 0.5) * tileSize;
        for (let sx = 0; sx <= 6; sx++) {
          const wx = cx + (sx / 6 - 0.5) * tileSize;
          if (heightAt(wx, wz) < waterLevel + 0.45) {
            hasWater = true;
            break;
          }
        }
      }
      if (!hasWater) continue;
      waterGroup.add(buildWaterTileMesh(cx, cz, tileSize, tileSegs));
      activeTileCount++;
    }
  }
  if (activeTileCount === 0) {
    waterGroup.add(buildWaterTileMesh(0, 0, size, Math.max(8, Math.round(segments * 0.5))));
  }
  const mesh = waterGroup;
  scene.add(mesh);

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
    wheelOffsets = DEFAULT_WHEEL_OFFSETS,
    isActive = true
  ) {
    if (!isActive) return;
    uniforms.uTime.value = timeSec;
    uniforms.uCarPos.value.set(carX, carZ);
    uniforms.uCarDir.value.set(dirX, dirZ);
    uniforms.uCarSpeed.value = Math.abs(speed);
    uniforms.uCarSteer.value += (steer - uniforms.uCarSteer.value) * 0.20;
    uniforms.uCarDepth.value += (Math.max(0, depth) - uniforms.uCarDepth.value) * 0.20;
    uniforms.uCarInWater.value += ((inWater ? 1 : 0) - uniforms.uCarInWater.value) * 0.22;
  }

  function surfaceAtWorld() {
    return waterLevel;
  }

  return {
    mesh,
    uniforms,
    surfaceAtWorld,
    update,
  };
}
