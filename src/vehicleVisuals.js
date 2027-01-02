/**
 * Live 3D Visual Tuning Applier for Kashmir Rally (Jeep, Pickup & Buggy).
 * Builds composite procedural rear spoilers (None / Trail Wing / Twin-Blade Rally),
 * applies Wheel Rim PBR finishes, and smoothly controls Suspension Lift Kit height.
 */
import * as THREE from 'three';

function createSpoilerGroup(vehicleId, styleId, bodyScale = 1.0) {
  if (!styleId || styleId === 'none') return null;

  const group = new THREE.Group();
  group.name = `tuning_spoiler_${vehicleId}_${styleId}`;

  const strutMat = new THREE.MeshStandardMaterial({
    color: 0x1d2024,
    roughness: 0.72,
    metalness: 0.25,
  });
  const wingMat = new THREE.MeshStandardMaterial({
    color: styleId === 'rally' ? 0xb8321f : 0x2a2e34,
    roughness: 0.28,
    metalness: 0.55,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xf2b92e,
    roughness: 0.35,
    metalness: 0.45,
  });

  // Calibrated rear deck/roof mounting coords per vehicle model (-Z forward)
  const cfg =
    vehicleId === 'pickup'
      ? { y: 2.26, z: 0.78, w: 1.62 }
      : vehicleId === 'flagship'
        ? { y: 1.91, z: 2.12, w: 1.64 }
        : vehicleId === 'monarch'
          ? { y: 2.04, z: 1.96, w: 1.54 }
          : vehicleId === 'overlander'
            ? { y: 1.96, z: 2.04, w: 1.66 }
            : vehicleId === 'buggy'
              ? { y: 2.08, z: 1.18, w: 1.72 }
              : { y: 2.34, z: 1.46, w: 1.56 };

  group.position.set(0, cfg.y * bodyScale, cfg.z * bodyScale);
  group.scale.setScalar(bodyScale);

  const pylonH = styleId === 'rally' ? 0.32 : 0.18;
  for (const sx of [-cfg.w * 0.32, cfg.w * 0.32]) {
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.06, pylonH, 0.20), strutMat);
    pylon.position.set(sx, pylonH * 0.5, 0.04);
    pylon.rotation.x = 0.22;
    group.add(pylon);
  }

  const mainBlade = new THREE.Mesh(
    new THREE.BoxGeometry(cfg.w, 0.055, styleId === 'rally' ? 0.32 : 0.24),
    wingMat
  );
  mainBlade.position.set(0, pylonH, 0.08);
  mainBlade.rotation.x = 0.14;
  group.add(mainBlade);

  if (styleId === 'rally') {
    const upperBlade = new THREE.Mesh(new THREE.BoxGeometry(cfg.w * 0.94, 0.04, 0.18), strutMat);
    upperBlade.position.set(0, pylonH + 0.14, 0.17);
    upperBlade.rotation.x = 0.20;
    group.add(upperBlade);
  }

  // Side endplates with rally gold edge strip
  for (const sx of [-cfg.w * 0.5, cfg.w * 0.5]) {
    const plateH = styleId === 'rally' ? 0.28 : 0.16;
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.035, plateH, 0.36), strutMat);
    plate.position.set(sx, pylonH + (styleId === 'rally' ? 0.05 : 0.0), 0.10);
    group.add(plate);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.035, 0.28), trimMat);
    stripe.position.set(sx, pylonH + (styleId === 'rally' ? 0.15 : 0.05), 0.10);
    group.add(stripe);
  }

  return group;
}

function collectRimMaterials(car) {
  if (car._cachedRimMats) return car._cachedRimMats;
  const found = [];
  const seen = new Set();

  const scanNode = (node) => {
    if (!node) return;
    node.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m || seen.has(m)) continue;
        const mn = (m.name || '').toLowerCase();
        const isRim =
          Boolean(m.userData && m.userData.__isWheelRim) ||
          mn.includes('alloy') ||
          mn.includes('rim') ||
          mn.includes('wheel_metal') ||
          (obj.parent && obj.parent.name && obj.parent.name.toLowerCase().includes('wheel') && !mn.includes('tyre') && !mn.includes('tire') && !mn.includes('rubber') && (m.metalness ?? 0) >= 0.35);
        if (isRim) {
          seen.add(m);
          found.push(m);
        }
      }
    });
  };

  if (car.wheels) {
    for (const k of ['FL', 'FR', 'RL', 'RR']) {
      if (car.wheels[k] && car.wheels[k].spinGroup) scanNode(car.wheels[k].spinGroup);
    }
  }
  car._cachedRimMats = found;
  return found;
}

export function applyVehicleVisualTuning(car, vehicleId, visuals) {
  if (!car || !visuals) return;

  // 1. Suspension Lift Kit height offset (applied every frame on body.position.y)
  const liftMeters = visuals.lift ? (visuals.lift.meters || 0) : 0;
  car.liftOffsetY = liftMeters;

  // 2. Wheel Rim PBR material tint/finish
  if (visuals.rims) {
    const isCustomDarkStock = visuals.rims.id === 'stock' && car.defaultRimColor !== undefined;
    const rimColorHex = isCustomDarkStock ? car.defaultRimColor : visuals.rims.color;
    const rimMats = collectRimMaterials(car);
    for (const m of rimMats) {
      if (m.color) m.color.setHex(rimColorHex);
      if (m.userData && m.userData.__isWheelRim && m.emissive) {
        m.emissive.setHex(rimColorHex).multiplyScalar(isCustomDarkStock ? 0.30 : 0.58);
      }
      if (typeof m.metalness === 'number') m.metalness = visuals.rims.metalness;
      if (typeof m.roughness === 'number') m.roughness = visuals.rims.roughness;
      m.needsUpdate = true;
    }
  }

  // 3. Rear Spoiler procedural 3D swap
  const wantSpoiler = visuals.spoiler ? visuals.spoiler.id : 'none';
  if (car._activeSpoilerId !== wantSpoiler) {
    if (car._spoilerGroup && car._spoilerGroup.parent) {
      car._spoilerGroup.parent.remove(car._spoilerGroup);
      car._spoilerGroup.traverse((o) => {
        if (o.isMesh) {
          o.geometry?.dispose?.();
          o.material?.dispose?.();
        }
      });
      car._spoilerGroup = null;
    }
    const nextGroup = createSpoilerGroup(vehicleId, wantSpoiler, car.visualScale || 1.0);
    if (nextGroup && car.body) {
      car.body.add(nextGroup);
      car._spoilerGroup = nextGroup;
    }
    car._activeSpoilerId = wantSpoiler;
  }
}
