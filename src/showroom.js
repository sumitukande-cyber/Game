/**
 * Dedicated 3D Showroom & Garage Studio Scene (Three.js r128).
 * Keeps the 3D Lobby and 3D Garage completely separate from the live race world,
 * giving smooth 60+ FPS studio orbiting, clean framing, and crisp lighting for
 * paint, rim, spoiler, and lift-kit previews.
 */
import * as THREE from 'three';

export function createShowroomScene({ isLowEnd = false } = {}) {
  const sScene = new THREE.Scene();
  sScene.background = new THREE.Color(0x10151d);
  sScene.fog = new THREE.FogExp2(0x10151d, 0.032);

  // Studio environment gradient (sky ceiling -> warm horizon band -> dark floor bounce)
  const envCanvas = document.createElement('canvas');
  envCanvas.width = 128;
  envCanvas.height = 64;
  const eCtx = envCanvas.getContext('2d');
  const eg = eCtx.createLinearGradient(0, 0, 0, 64);
  eg.addColorStop(0.0, '#202630');
  eg.addColorStop(0.32, '#3d4654');
  eg.addColorStop(0.48, '#8a95a6');
  eg.addColorStop(0.56, '#1d222b');
  eg.addColorStop(1.0, '#0c0f14');
  eCtx.fillStyle = eg;
  eCtx.fillRect(0, 0, 128, 64);
  // Crisp neutral-white overhead softbox light bars for clean studio clearcoat highlights
  eCtx.fillStyle = 'rgba(255,255,255,0.92)';
  eCtx.fillRect(16, 8, 96, 6);
  eCtx.fillStyle = 'rgba(220,234,250,0.60)';
  eCtx.fillRect(8, 22, 42, 4);
  eCtx.fillRect(78, 22, 42, 4);
  const envTex = new THREE.CanvasTexture(envCanvas);
  envTex.mapping = THREE.EquirectangularReflectionMapping;
  envTex.encoding = THREE.sRGBEncoding;
  envTex.needsUpdate = true;
  sScene.environment = envTex;

  // 3-point studio lighting (neutral daylight key + cool sky fill + subtle rim backlight)
  const hemi = new THREE.HemisphereLight(0xd6e2f0, 0x161a20, 0.78);
  sScene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xf9f8f5, 1.65);
  keyLight.position.set(8, 12, 9);
  if (!isLowEnd) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -7;
    keyLight.shadow.camera.right = 7;
    keyLight.shadow.camera.top = 7;
    keyLight.shadow.camera.bottom = -7;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 32;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.04;
  }
  sScene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x7eb8ff, 0.95);
  rimLight.position.set(-9, 7, -10);
  sScene.add(rimLight);

  // Subtle floor texture (radial brushed dark concrete)
  const floorCanvas = document.createElement('canvas');
  floorCanvas.width = 512;
  floorCanvas.height = 512;
  const fCtx = floorCanvas.getContext('2d');
  const fg = fCtx.createRadialGradient(256, 256, 30, 256, 256, 256);
  fg.addColorStop(0.0, '#2a303a');
  fg.addColorStop(0.55, '#191e26');
  fg.addColorStop(1.0, '#10141b');
  fCtx.fillStyle = fg;
  fCtx.fillRect(0, 0, 512, 512);
  // Subtle concentric ring lines
  fCtx.strokeStyle = 'rgba(255,255,255,0.03)';
  fCtx.lineWidth = 2;
  for (let r = 48; r < 250; r += 36) {
    fCtx.beginPath();
    fCtx.arc(256, 256, r, 0, Math.PI * 2);
    fCtx.stroke();
  }
  const floorTex = new THREE.CanvasTexture(floorCanvas);
  floorTex.encoding = THREE.sRGBEncoding;

  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(42, 48),
    new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.72,
      metalness: 0.12,
      envMapIntensity: 0.45,
    })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.22;
  floor.receiveShadow = true;
  sScene.add(floor);

  // Rotating turntable platform group (raised 0.22m above studio floor — zero Z-fighting!)
  const turntable = new THREE.Group();
  const baseDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(4.5, 4.78, 0.22, 64),
    new THREE.MeshStandardMaterial({
      color: 0x242a34,
      roughness: 0.44,
      metalness: 0.32,
      envMapIntensity: 0.62,
    })
  );
  baseDisc.position.y = -0.11;
  baseDisc.receiveShadow = true;
  turntable.add(baseDisc);

  // Subtle dark lower plinth collar anchoring turntable onto studio floor
  const collarDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(4.78, 4.92, 0.06, 64),
    new THREE.MeshStandardMaterial({
      color: 0x151921,
      roughness: 0.65,
      metalness: 0.22,
    })
  );
  collarDisc.position.y = -0.19;
  collarDisc.receiveShadow = true;
  turntable.add(collarDisc);

  // Crisp glowing gold/amber accent ring around turntable top edge
  const accentRing = new THREE.Mesh(
    new THREE.TorusGeometry(4.52, 0.048, 12, 64),
    new THREE.MeshBasicMaterial({ color: 0xf5b82e })
  );
  accentRing.rotation.x = Math.PI / 2;
  accentRing.position.y = 0.008;
  turntable.add(accentRing);

  // Inner brushed metallic tread ring raised cleanly above baseDisc top face
  const innerRing = new THREE.Mesh(
    new THREE.RingGeometry(3.45, 4.28, 64),
    new THREE.MeshStandardMaterial({
      color: 0x2f3745,
      roughness: 0.56,
      metalness: 0.42,
      envMapIntensity: 0.55,
    })
  );
  innerRing.rotation.x = -Math.PI / 2;
  innerRing.position.y = 0.014;
  innerRing.receiveShadow = true;
  turntable.add(innerRing);

  // Soft studio contact shadow disc directly underneath the vehicle
  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = 128;
  aoCanvas.height = 128;
  const aoCtx = aoCanvas.getContext('2d');
  const ag = aoCtx.createRadialGradient(64, 64, 10, 64, 64, 60);
  ag.addColorStop(0.0, 'rgba(0,0,0,0.72)');
  ag.addColorStop(0.55, 'rgba(0,0,0,0.30)');
  ag.addColorStop(1.0, 'rgba(0,0,0,0)');
  aoCtx.fillStyle = ag;
  aoCtx.fillRect(0, 0, 128, 128);
  const aoDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(4.6, 6.2),
    new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(aoCanvas),
      transparent: true,
      depthWrite: false,
    })
  );
  aoDisc.rotation.x = -Math.PI / 2;
  aoDisc.position.y = 0.022;
  turntable.add(aoDisc);

  // Subtle architectural light pillars around the studio bay perimeter (depth cue!)
  const pillarGeo = new THREE.BoxGeometry(0.18, 9.5, 0.18);
  const pillarMat = new THREE.MeshBasicMaterial({ color: 0x3b485c });
  const stripGeo = new THREE.BoxGeometry(0.06, 7.6, 0.06);
  const warmStripMat = new THREE.MeshBasicMaterial({ color: 0xf5b82e });
  const coolStripMat = new THREE.MeshBasicMaterial({ color: 0x7cb8ff });
  const pillarCount = 8;
  const pillarR = 13.5;
  for (let i = 0; i < pillarCount; i++) {
    const a = (i / pillarCount) * Math.PI * 2 + 0.3;
    const p = new THREE.Mesh(pillarGeo, pillarMat);
    p.position.set(Math.sin(a) * pillarR, 4.75, Math.cos(a) * pillarR);
    p.lookAt(0, 4.75, 0);
    sScene.add(p);

    const st = new THREE.Mesh(stripGeo, i % 2 === 0 ? warmStripMat : coolStripMat);
    st.position.set(Math.sin(a) * (pillarR - 0.12), 4.6, Math.cos(a) * (pillarR - 0.12));
    st.lookAt(0, 4.6, 0);
    sScene.add(st);
  }

  // Overhead circular halo light truss echoing a motorsport showroom
  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(6.2, 0.10, 8, 64),
    new THREE.MeshBasicMaterial({ color: 0xeef3fa })
  );
  halo.rotation.x = Math.PI / 2;
  halo.position.y = 6.8;
  sScene.add(halo);

  sScene.add(turntable);

  let mountedCar = null;
  let origParent = null;

  function mountCar(carRoot, restY = 0) {
    if (!carRoot) return;
    if (mountedCar && mountedCar !== carRoot && origParent) {
      origParent.add(mountedCar);
    }
    if (carRoot.parent && carRoot.parent !== turntable) {
      origParent = carRoot.parent;
    }
    mountedCar = carRoot;
    carRoot.visible = true;
    carRoot.position.set(0, restY, 0);
    carRoot.rotation.set(0, 0, 0);
    if (carRoot.parent !== turntable) {
      turntable.add(carRoot);
    }
  }

  function unmountCar(targetParent) {
    if (!mountedCar) return;
    const dst = targetParent || origParent;
    if (dst) dst.add(mountedCar);
    mountedCar = null;
    origParent = null;
  }

  function update(dt, { isGarage = false, autoSpin = true } = {}) {
    if (autoSpin) {
      turntable.rotation.y += dt * (isGarage ? 0.14 : 0.24);
    }
    // Slight warm/cool halo mood shift between Lobby & Garage
    accentRing.material.color.setHex(isGarage ? 0xff7a3d : 0xf5b82e);
  }

  return { scene: sScene, turntable, mountCar, unmountCar, update };
}
