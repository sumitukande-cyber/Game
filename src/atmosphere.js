/**
 * Cinematic evening orange atmospheric fog banks, volumetric sun shafts,
 * and a drifting 3D hyper-realistic evening cloud deck (Three.js r128).
 */
import * as THREE from 'three';

function createMistTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.04, size / 2, size / 2, size * 0.49);
  g.addColorStop(0.0, 'rgba(235,165,112,0.32)');
  g.addColorStop(0.42, 'rgba(225,148,92,0.16)');
  g.addColorStop(0.78, 'rgba(218,136,80,0.05)');
  g.addColorStop(1.0, 'rgba(218,136,80,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function createSunHaloTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size * 0.5);
  g.addColorStop(0.0, 'rgba(255,228,176,0.92)');
  g.addColorStop(0.22, 'rgba(255,168,88,0.46)');
  g.addColorStop(0.55, 'rgba(235,120,56,0.14)');
  g.addColorStop(1.0, 'rgba(220,104,48,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Multi-lobed procedural evening cumulus cloud billboard with sunlit golden-orange crown
 * and soft dusk mauve-amber belly for 3D parallax overhead clouds.
 */
function createEveningCloudTexture(seed = 101) {
  const w = 256;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  let s = seed >>> 0;
  const rng = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  // Shaded lower cloud body (soft mauve-amber underside)
  const puffs = [];
  for (let i = 0; i < 22; i++) {
    const t = i / 21;
    const cx = w * (0.16 + t * 0.68 + (rng() - 0.5) * 0.08);
    const arch = Math.sin(t * Math.PI);
    const cy = h * (0.64 - arch * 0.24 + (rng() - 0.5) * 0.10);
    const r = h * (0.18 + arch * 0.22 + rng() * 0.08);
    puffs.push({ cx, cy, r, arch });
  }

  for (let i = 0; i < puffs.length; i++) {
    const p = puffs[i];
    const g = ctx.createRadialGradient(p.cx, p.cy + p.r * 0.18, p.r * 0.08, p.cx, p.cy + p.r * 0.1, p.r);
    g.addColorStop(0.0, 'rgba(132, 86, 86, 0.52)');
    g.addColorStop(0.55, 'rgba(154, 98, 84, 0.28)');
    g.addColorStop(1.0, 'rgba(154, 98, 84, 0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.cx, p.cy + p.r * 0.1, p.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Sunlit orange-gold upper crests & molten sunset rim highlights
  for (let i = 0; i < puffs.length; i++) {
    const p = puffs[i];
    const g = ctx.createRadialGradient(p.cx - p.r * 0.14, p.cy - p.r * 0.24, p.r * 0.06, p.cx, p.cy - p.r * 0.12, p.r * 0.92);
    g.addColorStop(0.0, 'rgba(255, 206, 134, 0.72)');
    g.addColorStop(0.42, 'rgba(255, 148, 76, 0.42)');
    g.addColorStop(0.82, 'rgba(222, 114, 68, 0.12)');
    g.addColorStop(1.0, 'rgba(222, 114, 68, 0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.cx, p.cy - p.r * 0.12, p.r * 0.92, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

export function createCinematicAtmosphere(scene, { sunDir, heightAt, waterLevel = -1.3 }) {
  const group = new THREE.Group();
  const sDir = sunDir.clone().normalize();

  // 1) Volumetric evening-orange crepuscular sun shafts
  const rayMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0xffb469) },
      uTime: { value: 0 },
      uIntensity: { value: 0.072 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vec4 mv = viewMatrix * wp;
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uTime;
      uniform float uIntensity;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        float fresnel = pow(abs(dot(vNormal, vViewDir)), 1.35);
        float vert = smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.14, vUv.y);
        float shimmer = 0.92 + 0.08 * sin(uTime * 0.35 + vUv.y * 4.0 + vUv.x * 6.283);
        float alpha = fresnel * vert * uIntensity * shimmer;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const shafts = [];
  const up = new THREE.Vector3(0, 1, 0);
  const rayOffsets = [
    [-6, 11, 2, 7.5, 58],
    [-22, 16, -24, 11, 78],
    [14, 18, -12, 12, 82],
    [-42, 22, -46, 16, 98],
    [28, 22, -52, 18, 102],
    [-58, 26, -18, 20, 108],
    [62, 28, -96, 24, 118],
  ];
  for (let i = 0; i < rayOffsets.length; i++) {
    const [ox, oy, oz, rad, len] = rayOffsets[i];
    const geo = new THREE.CylinderGeometry(rad * 0.20, rad, len, 10, 1, true);
    const mesh = new THREE.Mesh(geo, rayMat);
    mesh.position.set(ox, oy, oz);
    mesh.quaternion.setFromUnitVectors(up, sDir);
    mesh.renderOrder = 3;
    group.add(mesh);
    shafts.push({ mesh, ox, oy, oz, ph: i * 1.13 });
  }

  // 2) Drifting warm evening valley mist banks hovering over riverbeds
  const mistTex = createMistTexture();
  const mistMat = new THREE.MeshBasicMaterial({
    map: mistTex,
    color: 0xdf8648,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    fog: true,
  });
  const mistGeo = new THREE.PlaneGeometry(1, 1);
  mistGeo.rotateX(-Math.PI / 2);

  const mistBanks = [];
  const bankCoords = [
    [0, 38, 65, 42],
    [52, 22, 58, 38],
    [-64, 34, 70, 44],
    [115, -45, 76, 52],
    [-145, -18, 84, 54],
    [-185, 65, 62, 48],
    [165, 135, 92, 64],
    [-40, -135, 88, 56],
    [72, -165, 96, 60],
  ];
  for (let i = 0; i < bankCoords.length; i++) {
    const [bx, bz, sw, sd] = bankCoords[i];
    const m = new THREE.Mesh(mistGeo, mistMat);
    const baseY = Math.max(waterLevel + 1.8, heightAt(bx, bz) + 1.9);
    m.position.set(bx, baseY, bz);
    m.scale.set(sw, 1, sd);
    m.renderOrder = 1;
    group.add(m);
    mistBanks.push({ m, bx, bz, baseY, ph: i * 0.9 });
  }

  // 3) Live 3D Drifting Volumetric Evening Cloud Deck ringing the valley horizon & upper sky
  const cloudTexA = createEveningCloudTexture(307);
  const cloudTexB = createEveningCloudTexture(739);
  const cloudMatA = new THREE.SpriteMaterial({
    map: cloudTexA,
    color: 0xffd2a8,
    transparent: true,
    opacity: 0.86,
    depthWrite: false,
    fog: false,
  });
  const cloudMatB = new THREE.SpriteMaterial({
    map: cloudTexB,
    color: 0xffc092,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
    fog: false,
  });
  const clouds = [];
  const cloudCount = 14;
  for (let i = 0; i < cloudCount; i++) {
    const ang = (i / cloudCount) * Math.PI * 2 + (i % 2 ? 0.14 : -0.09);
    const dist = 215 + (i % 3) * 32;
    const alt = 48 + (i % 4) * 14;
    const sp = new THREE.Sprite(i % 2 === 0 ? cloudMatA : cloudMatB);
    const widthScale = 110 + (i % 3) * 28;
    sp.scale.set(widthScale, widthScale * 0.46, 1);
    sp.renderOrder = 0;
    group.add(sp);
    clouds.push({ sp, ang, dist, alt, speed: 0.0045 + (i % 3) * 0.0014 });
  }

  // 4) Radiant evening orange sun corona halo aligned with low evening sun
  const haloTex = createSunHaloTexture();
  const haloMat = new THREE.SpriteMaterial({
    map: haloTex,
    color: 0xffb86b,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending,
  });
  const sunHalo = new THREE.Sprite(haloMat);
  sunHalo.scale.set(112, 112, 1);
  sunHalo.renderOrder = 0;
  group.add(sunHalo);

  scene.add(group);

  function update(timeSec, focusX, focusY, focusZ) {
    rayMat.uniforms.uTime.value = timeSec;
    sunHalo.position.set(focusX + sDir.x * 235, focusY + sDir.y * 235, focusZ + sDir.z * 235);

    for (let i = 0; i < clouds.length; i++) {
      const cl = clouds[i];
      const a = cl.ang + timeSec * cl.speed;
      cl.sp.position.set(
        focusX + Math.cos(a) * cl.dist,
        focusY + cl.alt,
        focusZ + Math.sin(a) * cl.dist
      );
    }

    for (let i = 0; i < mistBanks.length; i++) {
      const b = mistBanks[i];
      b.m.position.x = b.bx + Math.sin(timeSec * 0.14 + b.ph) * 8.0;
      b.m.position.z = b.bz + Math.cos(timeSec * 0.11 + b.ph) * 5.0;
      b.m.position.y = b.baseY + Math.sin(timeSec * 0.22 + b.ph) * 0.35;
    }

    for (let i = 0; i < shafts.length; i++) {
      const s = shafts[i];
      const follow = i === 0 ? 1.0 : 0.65;
      s.mesh.position.x = s.ox + focusX * follow + Math.sin(timeSec * 0.10 + s.ph) * 2.5;
      s.mesh.position.y = s.oy + focusY * (i === 0 ? 0.9 : 0.35);
      s.mesh.position.z = s.oz + focusZ * follow;
    }
  }

  function setMood(r, g, b, mistOpacity = 0.24, rayIntensity = 0.068) {
    mistMat.color.setRGB(r, g, b);
    mistMat.opacity = mistOpacity;
    rayMat.uniforms.uIntensity.value = rayIntensity;
  }

  return { group, rayMat, mistMat, update, setMood };
}
