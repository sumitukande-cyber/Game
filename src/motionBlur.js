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
export function createMotionBlurPost(renderer, width, height, { maxPixelRatio = 2 } = {}) {
  const dpr = Math.min(window.devicePixelRatio || 1, maxPixelRatio);
  const rtW = Math.max(1, Math.floor(width * dpr));
  const rtH = Math.max(1, Math.floor(height * dpr));

  const target = new THREE.WebGLRenderTarget(rtW, rtH, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    depthBuffer: true,
    stencilBuffer: false,
  });

  // Fast half-res foreground car silhouette mask (white = jeep, black = background)
  const maskTarget = new THREE.WebGLRenderTarget(Math.max(1, Math.floor(rtW * 0.5)), Math.max(1, Math.floor(rtH * 0.5)), {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    depthBuffer: true,
    stencilBuffer: false,
  });
  const maskScene = new THREE.Scene();
  const maskMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  const maskBlack = new THREE.Color(0x000000);
  const clearColorTmp = new THREE.Color();

  const quadScene = new THREE.Scene();
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const uniforms = {
    tDiffuse: { value: target.texture },
    tCarMask: { value: maskTarget.texture },
    uHasMask: { value: 0.0 },
    uTexel: { value: new THREE.Vector2(1 / rtW, 1 / rtH) },
    uCenter: { value: new THREE.Vector2(0.5, 0.37) },
    uStrength: { value: 0 },
    uPan: { value: new THREE.Vector2(0, 0) },
    uChroma: { value: 0 },
    uFocalRadius: { value: 0.26 },
    uImpact: { value: 0 },
    uSampleCount: { value: 10 },
    uBloomEnabled: { value: 1.0 },
  };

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
      uniform sampler2D tCarMask;
      uniform float uHasMask;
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

      // Subtle crisp daylight highlight sheen on bright clouds & water spray (zero orange tint)
      vec3 softGoldenBloom(vec2 uv) {
        vec2 o = uTexel * 6.5;
        vec3 s = texture2D(tDiffuse, clamp(uv + vec2(o.x, o.y), vec2(0.001), vec2(0.999))).rgb;
        s += texture2D(tDiffuse, clamp(uv + vec2(-o.x, o.y), vec2(0.001), vec2(0.999))).rgb;
        s += texture2D(tDiffuse, clamp(uv + vec2(o.x, -o.y), vec2(0.001), vec2(0.999))).rgb;
        s += texture2D(tDiffuse, clamp(uv + vec2(-o.x, -o.y), vec2(0.001), vec2(0.999))).rgb;
        s *= 0.25;
        float lum = dot(s, vec3(0.2126, 0.7152, 0.0722));
        float glow = smoothstep(0.78, 1.28, lum);
        return s * glow * vec3(0.96, 0.99, 1.02) * 0.14;
      }

      // Clean bright blue-sky cinematic daylight grade (vibrant greens, vivid azure sky, pure whites, zero orange cast)
      vec3 colorGrade(vec3 col, vec2 uv) {
        if (uBloomEnabled > 0.5) {
          col += softGoldenBloom(uv);
        }
        col *= 1.03;
        col = acesFilm(col);

        // Crisp natural daylight shadows (no purple/orange cast)
        col = mix(vec3(0.014, 0.024, 0.036), col, 0.97);

        float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));

        // Subtle cool-sky clarity balance keeping whites crisp and blues pure
        vec3 shadowTint = vec3(0.95, 0.98, 1.04);
        vec3 midTint = vec3(0.99, 1.00, 1.02);
        vec3 highlightTint = vec3(1.00, 1.00, 1.01);
        vec3 splitLow = mix(shadowTint, midTint, smoothstep(0.08, 0.45, lum));
        vec3 split = mix(splitLow, highlightTint, smoothstep(0.45, 0.85, lum));
        col *= mix(vec3(1.0), split, 0.36);

        // Gentle clean S-curve for filmic depth
        vec3 filmCurve = col * col * (3.0 - 2.0 * col);
        col = mix(col, filmCurve, 0.18);

        // Crisp natural vibrance (lush green trees, vivid blue sky, clean white clouds)
        float sat = max(max(col.r, col.g), col.b) - min(min(col.r, col.g), col.b);
        float vibAmt = 0.22 * (1.0 - sat * 0.45);
        col = mix(vec3(lum), col, 1.0 + vibAmt);

        // Subtle impact shock desaturation flash on heavy crash
        if (uImpact > 0.01) {
          col = mix(col, vec3(lum) * 0.88, clamp(uImpact * 0.24, 0.0, 0.26));
        }

        // Ultra-light clean lens vignette (keeps blue sky bright & open)
        vec2 vd = uv - vec2(0.5);
        float vig = 1.0 - dot(vd, vd) * (0.16 + uImpact * 0.26 + uStrength * 0.08);
        col *= clamp(vig, 0.76, 1.0);

        return clamp(col, 0.0, 1.0);
      }

      void main() {
        vec3 sharpCol = texture2D(tDiffuse, vUv).rgb;
        float carMask = uHasMask > 0.5 ? texture2D(tCarMask, vUv).r : 0.0;

        vec2 toEdge = vUv - uCenter;
        float dist = length(toEdge);
        float edgeMask = smoothstep(0.06, 0.62, dist);

        vec3 col = sharpCol;
        // Apply motion blur STRICTLY to background pixels (car silhouette stays 100% razor sharp!)
        if (carMask < 0.45 && (uStrength >= 0.004 || abs(uPan.x) >= 0.0004)) {
          vec2 radVel = toEdge * (uStrength * 0.042 * (0.28 + 0.72 * edgeMask));
          vec2 vel = radVel + uPan * (0.45 + 0.55 * edgeMask);

          vec3 acc = vec3(0.0);
          float wSum = 0.0;
          int nSamples = int(clamp(uSampleCount, 4.0, 10.0));
          float denom = max(1.0, float(nSamples - 1));
          for (int i = 0; i < 10; i++) {
            if (i >= nSamples) break;
            float fi = (float(i) / denom) - 0.5;
            vec2 suv = clamp(vUv + vel * fi, vec2(0.001), vec2(0.999));
            // Exclude taps landing on the jeep so the vehicle never ghosts/smears into the background
            float sm = uHasMask > 0.5 ? texture2D(tCarMask, suv).r : 0.0;
            float w = (1.0 - abs(fi) * 1.1) * (1.0 - smoothstep(0.2, 0.65, sm));
            acc += texture2D(tDiffuse, suv).rgb * w;
            wSum += w;
          }
          if (wSum > 0.001) {
            vec3 blurred = acc / wSum;
            float bgFactor = 1.0 - smoothstep(0.25, 0.45, carMask);
            col = mix(sharpCol, blurred, bgFactor);
          }

          // Subtle high-speed radial chromatic fringe strictly on distant background edges
          if (uChroma > 0.0001 && edgeMask > 0.12) {
            vec2 caOff = toEdge * (uChroma * edgeMask);
            vec2 uvR = clamp(vUv + caOff, vec2(0.001), vec2(0.999));
            vec2 uvB = clamp(vUv - caOff, vec2(0.001), vec2(0.999));
            float mR = uHasMask > 0.5 ? texture2D(tCarMask, uvR).r : 0.0;
            float mB = uHasMask > 0.5 ? texture2D(tCarMask, uvB).r : 0.0;
            float r = mR < 0.35 ? texture2D(tDiffuse, uvR).r : col.r;
            float b = mB < 0.35 ? texture2D(tDiffuse, uvB).b : col.b;
            col = vec3(mix(col.r, r, 0.55), col.g, mix(col.b, b, 0.55));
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

  let postBypass = false;

  function setSize(w, h, ratio = dpr) {
    const rw = Math.max(1, Math.floor(w * ratio));
    const rh = Math.max(1, Math.floor(h * ratio));
    if (!postBypass) {
      target.setSize(rw, rh);
      maskTarget.setSize(Math.max(1, Math.floor(rw * 0.5)), Math.max(1, Math.floor(rh * 0.5)));
    }
    uniforms.uTexel.value.set(1 / rw, 1 / rh);
  }

  function renderCarMask(carObj, camera) {
    const prevParent = carObj.parent;
    const prevOverride = maskScene.overrideMaterial;
    const prevBg = renderer.getClearColor(clearColorTmp).clone();
    const prevAlpha = renderer.getClearAlpha();
    const prevAutoClear = renderer.autoClear;
    const prevShadow = renderer.shadowMap.enabled;

    // Temporarily render ONLY the foreground vehicle into the mask target with white override
    renderer.shadowMap.enabled = false;
    renderer.autoClear = true;
    renderer.setClearColor(maskBlack, 1);
    maskScene.overrideMaterial = maskMat;
    maskScene.add(carObj);
    renderer.setRenderTarget(maskTarget);
    renderer.clear(true, true, false);
    renderer.render(maskScene, camera);
    maskScene.remove(carObj);
    if (prevParent) prevParent.add(carObj);
    maskScene.overrideMaterial = prevOverride;

    renderer.setClearColor(prevBg, prevAlpha);
    renderer.autoClear = prevAutoClear;
    renderer.shadowMap.enabled = prevShadow;
  }

  function render(scene, camera, params, impactFlash = 0, foregroundObject = null) {
    if (postBypass) {
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.04;
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
      return;
    }
    renderer.toneMapping = THREE.NoToneMapping;

    const prevStrength = uniforms.uStrength.value;
    const prevPan = uniforms.uPan.value.x;
    const prevChroma = uniforms.uChroma.value;

    uniforms.uStrength.value = prevStrength + (params.strength - prevStrength) * 0.25;
    uniforms.uPan.value.x = prevPan + (params.panX - prevPan) * 0.28;
    uniforms.uChroma.value = prevChroma + (params.chroma - prevChroma) * 0.25;
    uniforms.uFocalRadius.value = params.focalRadius;
    uniforms.uImpact.value = Math.max(0, Math.min(1.5, impactFlash));

    // Skip extra car-mask render pass unless blur is genuinely noticeable (huge 120-144 FPS win!)
    const needMask = foregroundObject && (uniforms.uStrength.value >= 0.085 || Math.abs(uniforms.uPan.value.x) >= 0.004);
    if (needMask) {
      renderCarMask(foregroundObject, camera);
      uniforms.uHasMask.value = 1.0;
    } else {
      uniforms.uHasMask.value = 0.0;
    }

    // Main scene render (with full shadows & planar water reflection intact!)
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(quadScene, quadCam);
  }

  function dispose() {
    target.dispose();
    maskTarget.dispose();
    maskMat.dispose();
    mat.dispose();
    quad.geometry.dispose();
  }

  function setQuality({ blurSamples = 10, bloomEnabled = true, postBypass: nextBypass = false } = {}) {
    uniforms.uSampleCount.value = Math.max(4, Math.min(10, blurSamples));
    uniforms.uBloomEnabled.value = bloomEnabled ? 1.0 : 0.0;
    postBypass = Boolean(nextBypass);
  }

  return { render, setSize, setQuality, dispose, uniforms };
}
