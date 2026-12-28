/**
 * Cinematic golden-hour atmospheric fog banks & volumetric sun shafts (god rays) (Three.js r128).
 * - Soft additive crepuscular rays streaming diagonally along `sunDir` through the valley & ridges
 * - Gentle drifting translucent valley mist sheets floating above riverbeds & foothills
 * - Radiant golden sun corona halo billboard aligned directly with the HDRI sun disc
 */
import * as THREE from 'three';

function createMistTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.04, size / 2, size / 2, size * 0.49);
  g.addColorStop(0.0, 'rgba(242,198,158,0.48)');
  g.addColorStop(0.38, 'rgba(232,182,140,0.26)');
  g.addColorStop(0.75, 'rgba(220,168,128,0.08)');
  g.addColorStop(1.0, 'rgba(220,168,128,0.0)');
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
  g.addColorStop(0.0, 'rgba(255,248,222,0.95)');
  g.addColorStop(0.18, 'rgba(255,222,165,0.52)');
  g.addColorStop(0.50, 'rgba(255,204,132,0.16)');
  g.addColorStop(1.0, 'rgba(255,190,115,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

export function createCinematicAtmosphere(scene, { sunDir, heightAt, waterLevel = -1.3 }) {
  const group = new THREE.Group();
  const sDir = sunDir.clone().normalize();

  // 1) Volumetric crepuscular sun shafts (soft tapered additive cones streaming diagonally from the sun)
  const rayMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0xffb85a) },
      uTime: { value: 0 },
      uIntensity: { value: 0.23 },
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
        // Soft grazing-angle fade so volumetric beam edges never look like hard geometry
        float fresnel = pow(abs(dot(vNormal, vViewDir)), 1.35);
        // Smooth top-to-bottom atmospheric scatter attenuation
        float vert = smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.14, vUv.y);
        float shimmer = 0.88 + 0.12 * sin(uTime * 0.45 + vUv.y * 5.0 + vUv.x * 6.283);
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
    [-72, 24, 34, 18, 96],
  ];
  for (let i = 0; i < rayOffsets.length; i++) {
    const [ox, oy, oz, rad, len] = rayOffsets[i];
    const geo = new THREE.CylinderGeometry(rad * 0.20, rad, len, 12, 1, true);
    const mesh = new THREE.Mesh(geo, rayMat);
    mesh.position.set(ox, oy, oz);
    mesh.quaternion.setFromUnitVectors(up, sDir);
    mesh.renderOrder = 3;
    group.add(mesh);
    shafts.push({ mesh, ox, oy, oz, ph: i * 1.13 });
  }

  // 2) Drifting translucent golden-hour valley fog banks hovering over riverbeds & hollows
  const mistTex = createMistTexture();
  const mistMat = new THREE.MeshBasicMaterial({
    map: mistTex,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
    fog: false,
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

  // 3) Radiant sun corona halo tracking camera far in the direction of `sunDir`
  const haloTex = createSunHaloTexture();
  const haloMat = new THREE.SpriteMaterial({
    map: haloTex,
    color: 0xffc97a,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending,
  });
  const sunHalo = new THREE.Sprite(haloMat);
  sunHalo.scale.set(96, 96, 1);
  sunHalo.renderOrder = 0;
  group.add(sunHalo);

  scene.add(group);

  function update(timeSec, focusX, focusY, focusZ) {
    rayMat.uniforms.uTime.value = timeSec;
    // Keep sun halo cleanly inside tight cam.far while aligned infinitely along sunDir
    sunHalo.position.set(focusX + sDir.x * 175, focusY + sDir.y * 175, focusZ + sDir.z * 175);

    // Subtle organic drifting of valley mist layers
    for (let i = 0; i < mistBanks.length; i++) {
      const b = mistBanks[i];
      b.m.position.x = b.bx + Math.sin(timeSec * 0.14 + b.ph) * 8.0;
      b.m.position.z = b.bz + Math.cos(timeSec * 0.11 + b.ph) * 5.0;
      b.m.position.y = b.baseY + Math.sin(timeSec * 0.22 + b.ph) * 0.35;
    }

    // Keep golden evening sun shafts sweeping gently near the car & forward valley
    for (let i = 0; i < shafts.length; i++) {
      const s = shafts[i];
      const follow = i === 0 ? 1.0 : 0.65;
      s.mesh.position.x = s.ox + focusX * follow + Math.sin(timeSec * 0.10 + s.ph) * 2.5;
      s.mesh.position.y = s.oy + focusY * (i === 0 ? 0.9 : 0.35);
      s.mesh.position.z = s.oz + focusZ * follow;
    }
  }

  return { group, rayMat, update };
}
