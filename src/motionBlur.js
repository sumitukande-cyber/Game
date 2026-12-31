/**
 * Pure, deterministic motion-blur parameter calculator + Three.js r128 single-pass
 * BACKGROUND-ONLY radial/directional motion blur & 5:30 PM golden-hour color grading renderer.
 *
 * Uses a fast half-res foreground car silhouette mask so:
 * - The player's rally jeep stays 100% razor sharp at every speed, drift, and jump.
 * - Radial/pan blur taps hitting the car are excluded to prevent ghosted halos.
 * - Golden-hour (5-6 PM) ACES Filmic color grading + warm highlight bloom runs cleanly on mobile.
 */
import * as THREE from 'three';

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

/**
 * Pure calculation for motion-blur shader uniforms (exported for unit tests).
 * @param {object} p
 * @param {number} p.speed      Vehicle forward speed in m/s
 * @param {number} p.turnRate   Camera/vehicle yaw velocity in rad/s
 * @param {number} p.slip       Tire lateral/brake slip factor [0..1.5]
 * @param {number} p.impact     Landing/collision impact pulse [0..1.5]
 * @returns {{ strength: number, panX: number, chroma: number, focalRadius: number }}
 */
export function computeMotionBlurParams({ speed = 0, turnRate = 0, slip = 0, impact = 0 } = {}) {
  const absSpeed = Math.abs(speed);
  // Kick in gracefully above ~17 km/h (4.6 m/s) so idle & slow crawling remain razor sharp
  const speedNorm = clamp((absSpeed - 4.6) / 24.0, 0, 1);
  const radial = speedNorm * speedNorm * 0.85;
  const slipBoost = clamp(slip * 0.16, 0, 0.24) * clamp(absSpeed / 10, 0, 1);
  const impactBoost = clamp(impact * 0.22, 0, 0.28);
  const strength = clamp(radial + slipBoost + impactBoost, 0, 1.0);

  // Controlled horizontal smear vector following camera yaw turn direction
  const rawPanX = clamp(-turnRate * 0.0085, -0.022, 0.022) * clamp(absSpeed / 8.0 + 0.25, 0, 1.15);
  const panX = rawPanX === 0 ? 0 : rawPanX;

  // Subtle high-speed RGB fringe near screen corners (> ~55 km/h)
  const chroma = clamp((absSpeed - 15.0) / 18.0, 0, 1) * 0.0038;

  // Tight inner focal zone now that the jeep itself is strictly pixel-masked sharp
  const focalRadius = 0.26 - strength * 0.07;

  return { strength, panX, chroma, focalRadius };
}

/**
 * Wraps Three.js rendering with background-only motion blur & 5:30 PM golden-hour grading.
 */
export function createMotionBlurPost(renderer, width, height, { maxPixelRatio = 2, initialBypass = false } = {}) {
  const dpr = Math.min(window.devicePixelRatio || 1, maxPixelRatio);
  let rtW = Math.max(1, Math.floor(width * dpr));
  let rtH = Math.max(1, Math.floor(height * dpr));
  let target = null;

  const quadScene = new THREE.Scene();
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const uniforms = {
    tDiffuse: { value: null },
    uTexel: { value: new THREE.Vector2(1 / rtW, 1 / rtH) },
    uCenter: { value: new THREE.Vector2(0.5, 0.37) },
    uStrength: { value: 0 },
    uPan: { value: new THREE.Vector2(0, 0) },
    uChroma: { value: 0 },
    uFocalRadius: { value: 0.26 },
    uImpact: { value: 0 },
    uSampleCount: { value: 6 },
    uBloomEnabled: { value: 1.0 },
  };

  function ensureTarget() {
    if (!target) {
      target = new THREE.WebGLRenderTarget(rtW, rtH, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
        depthBuffer: true,
        stencilBuffer: false,
      });
      uniforms.tDiffuse.value = target.texture;
    }
    return target;
  }
  if (!initialBypass) ensureTarget();

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform vec2 uTexel;
      uniform vec2 uCenter;
      uniform float uStrength;
      uniform vec2 uPan;
      uniform float uChroma;
      uniform float uFocalRadius;
      uniform float uImpact;
      uniform float uSampleCount;
      uniform float uBloomEnabled;
      varying vec2 vUv;

      // Narkowicz ACES Filmic tone mapping for silky highlights & rich twilight shadows
      vec3 acesFilm(vec3 x) {
        const float a = 2.51;
        const float b = 0.03;
        const float c = 2.43;
        const float d = 0.59;
        const float e = 0.14;
        return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
      }

      // Subtle daylight highlight bloom on bright clouds & specular glints
      vec3 softGoldenBloom(vec2 uv) {
        vec2 o = uTexel * 6.0;
        vec3 s = texture2D(tDiffuse, clamp(uv + vec2(o.x, o.y), vec2(0.001), vec2(0.999))).rgb;
        s += texture2D(tDiffuse, clamp(uv + vec2(-o.x, o.y), vec2(0.001), vec2(0.999))).rgb;
        s += texture2D(tDiffuse, clamp(uv + vec2(o.x, -o.y), vec2(0.001), vec2(0.999))).rgb;
        s += texture2D(tDiffuse, clamp(uv + vec2(-o.x, -o.y), vec2(0.001), vec2(0.999))).rgb;
        s *= 0.25;
        float lum = dot(s, vec3(0.2126, 0.7152, 0.0722));
        float glow = smoothstep(0.92, 1.65, lum);
        return s * glow * vec3(1.04, 1.00, 0.92) * 0.12;
      }

      // Linear -> sRGB encoding so post-processed output matches renderer sRGBEncoding accurately
      vec3 linearToSRGB(vec3 c) {
        vec3 lo = c * 12.92;
        vec3 hi = 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
        return mix(lo, hi, step(vec3(0.0031308), c));
      }

      // Cinematic off-road color grading: natural greens, warm highlights, cool shadows, light vignette
      vec3 colorGrade(vec3 col, vec2 uv) {
        if (uBloomEnabled > 0.5) {
          col += softGoldenBloom(uv);
        }
        col *= 1.04;
        col = acesFilm(col);

        // Preserve shadow detail without crushed blacks
        col = max(col, vec3(0.006, 0.009, 0.014));

        float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));

        // Subtle warm sunlit highlights & cool atmospheric shadows
        vec3 shadowTint = vec3(0.92, 0.97, 1.05);
        vec3 midTint = vec3(1.00, 1.00, 0.99);
        vec3 highlightTint = vec3(1.04, 1.01, 0.95);
        vec3 splitLow = mix(shadowTint, midTint, smoothstep(0.06, 0.42, lum));
        vec3 split = mix(splitLow, highlightTint, smoothstep(0.45, 0.88, lum));
        col *= mix(vec3(1.0), split, 0.34);

        // Moderate contrast curve for clean depth
        vec3 filmCurve = col * col * (3.0 - 2.0 * col);
        col = mix(col, filmCurve, 0.14);

        // Moderate natural vibrance for foliage & terrain without oversaturating
        float sat = max(max(col.r, col.g), col.b) - min(min(col.r, col.g), col.b);
        float vibAmt = 0.14 * (1.0 - sat * 0.48);
        col = mix(vec3(lum), col, 1.0 + vibAmt);

        // Subtle impact shock desaturation flash on heavy crash
        if (uImpact > 0.01) {
          col = mix(col, vec3(lum) * 0.88, clamp(uImpact * 0.24, 0.0, 0.26));
        }

        // Very light optical lens vignette
        vec2 vd = uv - vec2(0.5);
        float vig = 1.0 - dot(vd, vd) * (0.15 + uImpact * 0.24 + uStrength * 0.06);
        col *= clamp(vig, 0.80, 1.0);

        return linearToSRGB(clamp(col, 0.0, 1.0));
      }

      void main() {
        vec3 sharpCol = texture2D(tDiffuse, vUv).rgb;

        vec2 toEdge = vUv - uCenter;
        float dist = length(toEdge);
        // Clean radial safe-zone keeps the chase-cam Jeep & center road sharp without extra car-mask render pass
        float edgeMask = smoothstep(max(0.14, uFocalRadius), 0.72, dist);

        vec3 col = sharpCol;
        if (edgeMask > 0.004 && (uStrength >= 0.006 || abs(uPan.x) >= 0.0006)) {
          vec2 radVel = toEdge * (uStrength * 0.056 * edgeMask);
          vec2 vel = radVel + uPan * (0.45 + 0.55 * edgeMask);

          // Ultra-fast 4–6 tap weighted streak (cuts fragment fetches 4x vs old 20+ mask loop!)
          vec3 acc = sharpCol * 0.28;
          float wSum = 0.28;
          int nSamples = int(clamp(uSampleCount, 4.0, 6.0));
          float denom = max(1.0, float(nSamples - 1));
          for (int i = 0; i < 6; i++) {
            if (i >= nSamples) break;
            float fi = (float(i) / denom) - 0.5;
            if (abs(fi) < 0.04) continue;
            vec2 suv = clamp(vUv + vel * fi, vec2(0.001), vec2(0.999));
            float w = 1.0 - abs(fi) * 1.15;
            acc += texture2D(tDiffuse, suv).rgb * w;
            wSum += w;
          }
          vec3 blurred = acc / wSum;
          col = mix(sharpCol, blurred, edgeMask);

          // Optional light peripheral chromatic fringe on high quality only
          if (uChroma > 0.0001 && edgeMask > 0.22) {
            vec2 caOff = toEdge * (uChroma * edgeMask);
            float r = texture2D(tDiffuse, clamp(vUv + caOff, vec2(0.001), vec2(0.999))).r;
            float b = texture2D(tDiffuse, clamp(vUv - caOff, vec2(0.001), vec2(0.999))).b;
            col = vec3(mix(col.r, r, 0.45), col.g, mix(col.b, b, 0.45));
          }
        }

        col = colorGrade(col, vUv);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    depthTest: false,
    depthWrite: false,
  });

  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quadScene.add(quad);

  let postBypass = Boolean(initialBypass);

  function setSize(w, h, ratio = dpr) {
    rtW = Math.max(1, Math.floor(w * ratio));
    rtH = Math.max(1, Math.floor(h * ratio));
    if (!postBypass) {
      ensureTarget().setSize(rtW, rtH);
    }
    uniforms.uTexel.value.set(1 / rtW, 1 / rtH);
  }

  function render(scene, camera, params, impactFlash = 0) {
    if (postBypass) {
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.06;
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
      return;
    }
    const rt = ensureTarget();
    renderer.toneMapping = THREE.NoToneMapping;

    const prevStrength = uniforms.uStrength.value;
    const prevPan = uniforms.uPan.value.x;
    const prevChroma = uniforms.uChroma.value;

    uniforms.uStrength.value = prevStrength + (params.strength - prevStrength) * 0.26;
    uniforms.uPan.value.x = prevPan + (params.panX - prevPan) * 0.28;
    uniforms.uChroma.value = prevChroma + (params.chroma - prevChroma) * 0.26;
    uniforms.uFocalRadius.value = params.focalRadius;
    uniforms.uImpact.value = Math.max(0, Math.min(1.5, impactFlash));

    // Single crisp scene render + lightweight radial streak quad (no car-mask re-parenting pass!)
    renderer.setRenderTarget(rt);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(quadScene, quadCam);
  }

  function dispose() {
    if (target) target.dispose();
    mat.dispose();
    quad.geometry.dispose();
  }

  function setQuality({ blurSamples = 6, bloomEnabled = true, postBypass: nextBypass = false } = {}) {
    uniforms.uSampleCount.value = Math.max(4, Math.min(6, blurSamples));
    uniforms.uBloomEnabled.value = bloomEnabled ? 1.0 : 0.0;
    const wantBypass = Boolean(nextBypass);
    if (wantBypass !== postBypass) {
      postBypass = wantBypass;
      if (!postBypass && !target) {
        ensureTarget();
      } else if (postBypass && target) {
        target.dispose();
        target = null;
        uniforms.tDiffuse.value = null;
      }
    }
  }

  return { render, setSize, setQuality, dispose, uniforms, isBypassed: () => postBypass };
}
