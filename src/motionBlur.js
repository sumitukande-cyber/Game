/**
 * Pure, deterministic motion-blur parameter calculator + Three.js r128 single-pass
 * radial/directional post-processing motion blur renderer.
 *
 * Blurs peripheral scenery, road edges, and rushing foliage proportionally to:
 * - Forward/reverse speed (radial zoom blur anchored on the jeep)
 * - Camera yaw turn rate & lateral drift slip (horizontal whip blur)
 * - Landing impact compression pulse
 * while keeping a sharp focal zone around the rally jeep itself.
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

  // Subtle horizontal smear vector following camera yaw turn direction
  const rawPanX = clamp(-turnRate * 0.012, -0.028, 0.028) * clamp(absSpeed / 8.0 + 0.25, 0, 1.2);
  const panX = rawPanX === 0 ? 0 : rawPanX;

  // Subtle high-speed RGB fringe near screen corners (> ~55 km/h)
  const chroma = clamp((absSpeed - 15.0) / 18.0, 0, 1) * 0.0038;

  // Keep center focal zone sharp around the jeep so vehicle details stay crisp
  const focalRadius = 0.26 - strength * 0.07;

  return { strength, panX, chroma, focalRadius };
}

/**
 * Wraps Three.js rendering with a lightweight, Android-friendly GPU radial + pan motion blur pass.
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

  const quadScene = new THREE.Scene();
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const uniforms = {
    tDiffuse: { value: target.texture },
    uCenter: { value: new THREE.Vector2(0.5, 0.37) }, // anchored around the jeep in chase view
    uStrength: { value: 0 },
    uPan: { value: new THREE.Vector2(0, 0) },
    uChroma: { value: 0 },
    uFocalRadius: { value: 0.26 },
    uImpact: { value: 0 },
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
      uniform vec2 uCenter;
      uniform float uStrength;
      uniform vec2 uPan;
      uniform float uChroma;
      uniform float uFocalRadius;
      uniform float uImpact;
      varying vec2 vUv;

      // Narkowicz ACES Filmic tone mapping for silky snow highlights & rich shadow depth
      vec3 acesFilm(vec3 x) {
        const float a = 2.51;
        const float b = 0.03;
        const float c = 2.43;
        const float d = 0.59;
        const float e = 0.14;
        return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
      }

      // Feature-film Kashmir golden-hour color grade
      vec3 colorGrade(vec3 col, vec2 uv) {
        // Gentle exposure balance prior to filmic rolloff
        col *= 1.08;
        col = acesFilm(col);

        // Luminance for split-toning & natural vibrance
        float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));

        // Cool slate-teal shadows vs warm golden-amber sunlit highlights
        vec3 shadowTint = vec3(0.92, 0.97, 1.05);
        vec3 highlightTint = vec3(1.06, 1.01, 0.91);
        vec3 split = mix(shadowTint, highlightTint, smoothstep(0.18, 0.78, lum));
        col *= mix(vec3(1.0), split, 0.65);

        // Subtle S-curve contrast without crushing foliage shadows
        col = mix(col, col * col * (3.0 - 2.0 * col), 0.24);

        // Calibrated natural vibrance (protects already saturated crimson jeep & flowers)
        float sat = max(max(col.r, col.g), col.b) - min(min(col.r, col.g), col.b);
        float vibAmt = 0.22 * (1.0 - sat * 0.65);
        col = mix(vec3(lum), col, 1.0 + vibAmt);

        // Subtle impact shock desaturation flash on heavy crash
        if (uImpact > 0.01) {
          col = mix(col, vec3(lum) * 0.85, clamp(uImpact * 0.28, 0.0, 0.30));
        }

        // Delicate optical cinema vignette framing the valley
        vec2 vd = uv - vec2(0.5);
        float vig = 1.0 - dot(vd, vd) * (0.34 + uImpact * 0.35 + uStrength * 0.14);
        col *= clamp(vig, 0.72, 1.0);

        return clamp(col, 0.0, 1.0);
      }

      void main() {
        vec2 toEdge = vUv - uCenter;
        float dist = length(toEdge);
        float edgeMask = smoothstep(uFocalRadius, 0.72, dist);

        vec3 col;
        // Skip the 10-tap velocity blur loop when stopped/crawling (fast & battery-friendly!)
        if (uStrength < 0.004 && abs(uPan.x) < 0.0004) {
          col = texture2D(tDiffuse, vUv).rgb;
        } else {
          vec2 radVel = toEdge * (uStrength * 0.052 * edgeMask);
          vec2 vel = radVel + uPan * (0.45 + 0.55 * edgeMask);

          vec3 acc = vec3(0.0);
          float wSum = 0.0;
          const int SAMPLES = 10;
          for (int i = 0; i < SAMPLES; i++) {
            float fi = (float(i) / float(SAMPLES - 1)) - 0.5;
            float w = 1.0 - abs(fi) * 1.15;
            vec2 suv = clamp(vUv + vel * fi, vec2(0.001), vec2(0.999));
            acc += texture2D(tDiffuse, suv).rgb * w;
            wSum += w;
          }
          col = acc / wSum;

          // Subtle high-speed radial chromatic fringe strictly along far screen edges
          if (uChroma > 0.0001 && edgeMask > 0.05) {
            vec2 caOff = toEdge * (uChroma * edgeMask);
            float r = texture2D(tDiffuse, clamp(vUv + caOff, vec2(0.001), vec2(0.999))).r;
            float b = texture2D(tDiffuse, clamp(vUv - caOff, vec2(0.001), vec2(0.999))).b;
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

  function setSize(w, h, ratio = dpr) {
    const rw = Math.max(1, Math.floor(w * ratio));
    const rh = Math.max(1, Math.floor(h * ratio));
    target.setSize(rw, rh);
  }

  function render(scene, camera, params, impactFlash = 0) {
    const prevStrength = uniforms.uStrength.value;
    const prevPan = uniforms.uPan.value.x;
    const prevChroma = uniforms.uChroma.value;

    uniforms.uStrength.value = prevStrength + (params.strength - prevStrength) * 0.25;
    uniforms.uPan.value.x = prevPan + (params.panX - prevPan) * 0.28;
    uniforms.uChroma.value = prevChroma + (params.chroma - prevChroma) * 0.25;
    uniforms.uFocalRadius.value = params.focalRadius;
    uniforms.uImpact.value = Math.max(0, Math.min(1.5, impactFlash));

    // Always run single-pass color grading post-process (1-tap when idle, 10-tap when fast)
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(quadScene, quadCam);
  }

  function dispose() {
    target.dispose();
    mat.dispose();
    quad.geometry.dispose();
  }

  return { render, setSize, dispose, uniforms };
}
