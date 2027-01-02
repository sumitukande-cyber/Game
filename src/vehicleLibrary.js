/**
 * Sculpted Rounded-Corner Metallic Vehicle Library (Zero external 3D models / zero GLBs).
 *
 * Uses ONE-TIME baked studio metallic paint, chrome, tinted glass & LED lens
 * textures locked to object-space geometry UVs — every vehicle shines like a
 * glossy studio photograph with ZERO live reflection/envMap cost.
 *
 * Distinct silhouettes:
 *   - pickup   (Expedition Pickup — rounded double-cab rally truck with bed & roll bar)
 *   - flagship (Flagship SUV — sleek luxury monolith SUV with floating roof & lightbar)
 *   - buggy    (Off-Road Buggy — wide-body desert rally coupe with aero wing & roll cage)
 *
 * Preserves the exact vehicle adapter contract expected by main.js, garage.js, and vehiclePhysics.js.
 */
import * as THREE from 'three';
import {
  createBakedPaintController,
  createBakedChromeMaterial,
  createBakedRimMaterial,
  createBakedTrimMaterial,
  createBakedGlassMaterial,
  createBakedTireMaterial,
  createHeadlightLensMaterial,
  createTaillightLensMaterial,
  makeProfiledBodyGeo,
  makeFenderArchGeo,
  addRoundedBox,
  makeSmoothAlloyWheel,
  applyBakedCarUVs,
  batchDirectMeshesByMaterial,
  addCabinInterior,
  tumblehome,
} from './carPaintBaker.js';
import { buildOverlanderVehicle } from './overlanderModel.js';
import { loadMonarchVehicle } from './monarchModel.js';

export const VEHICLE_CATALOG = [
  { id: 'pickup', label: 'Expedition Pickup', driveLabel: '4×4', kmhLabel: '119', defaultColor: 0x3b6e45 },
  { id: 'flagship', label: 'Flagship SUV', driveLabel: '4×4', kmhLabel: '134', defaultColor: 0x161a22, obbHalfW: 1.38, obbHalfL: 2.15, groundClearance: 0.62 },
  { id: 'buggy', label: 'Off-Road Buggy', driveLabel: 'AWD', kmhLabel: '160', defaultColor: 0x2563eb },
  { id: 'monarch', label: 'Monarch Luxury 4×4', driveLabel: '4×4', kmhLabel: '146', defaultColor: 0x465242, obbHalfW: 1.06, obbHalfL: 2.24, groundClearance: 0.56, isGlb: true },
  { id: 'overlander', label: 'Forest Overlander', driveLabel: '4×4', kmhLabel: '152', defaultColor: 0x1b4332, obbHalfW: 1.36, obbHalfL: 2.34, groundClearance: 0.60 },
];

const _crackTintColor = new THREE.Color(0xd2dde6);

function buildSculptedVehicle(scene, spec) {
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';

  const isBuggy = spec.id === 'buggy';
  const isFlagship = spec.id === 'flagship';
  const isPickup = spec.id === 'pickup';
  const isOverlander = spec.id === 'overlander';

  const bodyRestY = isBuggy ? 0.14 : (isFlagship ? 0.20 : 0.18);
  const body = new THREE.Group();
  body.position.y = bodyRestY;
  root.add(body);

  // ── Shared One-Time Baked Studio Materials ──
  const paintCtrl = createBakedPaintController(spec.defaultColor);
  const paintMat = paintCtrl.mat;
  const roofColor = isFlagship ? 0x141820 : (isBuggy ? 0x1e293b : 0xeee8dc);
  const roofCtrl = createBakedPaintController(roofColor);
  const roofMat = roofCtrl.mat;
  const chromeMat = createBakedChromeMaterial(0xf5f8ff, 1.12);
  const darkChromeMat = createBakedChromeMaterial(0x8894a6, 0.88);
  const trimMat = createBakedTrimMaterial(0x1b1f27, 0.36);
  const rubberMat = createBakedTrimMaterial(0x14171c, 0.15);
  const tireMat = createBakedTireMaterial();
  const rimMat = createBakedRimMaterial(isFlagship ? 0xe0e6ef : (isBuggy ? 0xd4dbe4 : 0xc6ced8));
  const hubColor = isBuggy ? 0xf59e0b : (isFlagship ? 0xd4af37 : 0xc62828);
  const hubMat = createBakedChromeMaterial(hubColor, 0.96);
  const rotorMat = createBakedChromeMaterial(0x9aa4b2, 0.72);
  const caliperMat = createBakedTrimMaterial(isBuggy ? 0xf59e0b : (isFlagship ? 0xd4a428 : 0xd9261c), 0.45);
  const glassMat = createBakedGlassMaterial();
  const glassBaseColor = glassMat.color.clone();

  const hlStyle = isOverlander ? 'round' : 'bar';
  const headlightLMat = createHeadlightLensMaterial(hlStyle);
  const headlightRMat = createHeadlightLensMaterial(hlStyle);
  const headlightMat = {
    _i: 1.65,
    get emissiveIntensity() { return this._i; },
    set emissiveIntensity(v) {
      this._i = v;
      headlightLMat.emissiveIntensity = v;
      headlightRMat.emissiveIntensity = v;
    },
  };
  const brakeLightMat = createTaillightLensMaterial();
  const reverseLightMat = new THREE.MeshBasicMaterial({ color: 0x8f99a6 });
  Object.defineProperty(reverseLightMat, 'emissiveIntensity', {
    get() { return this._i ?? 0; },
    set(v) {
      this._i = v;
      const s = Math.max(0.32, Math.min(1, 0.35 + v * 0.65));
      this.color.setRGB(s, s, s);
    },
  });

  if (isOverlander) {
    return buildOverlanderVehicle({
      scene,
      spec,
      paintCtrl,
      chromeMat,
      darkChromeMat,
      trimMat: createBakedTrimMaterial(0x161a20, 0.24),
      rubberMat,
      headlightLMat,
      headlightRMat,
      headlightMat,
      brakeLightMat,
      reverseLightMat,
    });
  }

  // Dimensions tuned cleanly per vehicle archetype
  const W = isBuggy ? 1.82 : (isFlagship ? 2.08 : 1.96);
  const L = isBuggy ? 3.55 : (isFlagship ? 4.52 : 4.42);
  const chassisY = isBuggy ? 0.56 : (isFlagship ? 0.76 : 0.74);
  const wheelR = isBuggy ? 0.45 : (isFlagship ? 0.51 : 0.48);
  const wheelW = isBuggy ? 0.40 : (isFlagship ? 0.36 : 0.34);
  const trackX = isBuggy ? 1.00 : (isFlagship ? 1.03 : 0.98);
  const frontZ = isBuggy ? -1.26 : (isFlagship ? -1.38 : -1.36);
  const rearZ = isBuggy ? 1.24 : (isFlagship ? 1.40 : 1.38);

  // Underbody skid plate + frame rails
  addRoundedBox(body, W * 0.84, 0.20, L * 0.88, 0.06, rubberMat, 0, isBuggy ? 0.40 : 0.52, 0, 0, 0, 0, 2);

  // Mutable handles wired to adapter API
  let hoodMesh = null;
  let cabinMesh = null;
  let roofMesh = null;
  let hlL = null;
  let hlR = null;

  const hoodPivot = new THREE.Group();
  const cargoGroup = new THREE.Group();
  const spareGroup = new THREE.Group();
  body.add(hoodPivot);
  body.add(cargoGroup);
  body.add(spareGroup);

  const baseFrontBumperPos = new THREE.Vector3(0, chassisY - 0.14, -L * 0.5 - 0.02);
  const baseSparePos = new THREE.Vector3(0, chassisY + 0.18, L * 0.5 + 0.14);
  const frontBumperPivot = new THREE.Group();
  frontBumperPivot.position.copy(baseFrontBumperPos);
  body.add(frontBumperPivot);
  spareGroup.position.copy(baseSparePos);

  let frontBumperMesh = null;
  let rearBumperMesh = null;

  if (isPickup) {
    // ═══════════════════ EXPEDITION PICKUP (Double-Cab 4x4) ═══════════════════
    const pickupProfile = [
      [-2.18, 0.56, 0.14], // lower front nose
      [-2.20, 1.06, 0.16], // blunt chrome nose face
      [-2.05, 1.18, 0.16], // hood nose rounding
      [-0.78, 1.24, 0.12], // cowl line
      [0.86, 1.24, 0.10],  // rear of cab
      [2.16, 1.22, 0.12],  // bed rail top
      [2.22, 1.08, 0.14],  // tailgate lip
      [2.22, 0.58, 0.14],  // lower rear corner
      [1.92, 0.52, 0.10],
      [-1.90, 0.52, 0.10],
    ];
    const mainHull = new THREE.Mesh(
      makeProfiledBodyGeo(pickupProfile, W, 0.13, 3, {
        arches: [[-1.36, 0.3, 0.59], [1.38, 0.3, 0.59]],
        cabinCut: { z0: -0.80, z1: 0.78, floorY: 0.62 },
        minY: 0.48,
        maxY: 1.48,
        normalWeight: 0.46,
        heightWeight: 0.30,
      }),
      paintMat
    );
    body.add(mainHull);

    // Side running steps, chrome shoulder trim & door handles
    for (const sx of [-1, 1]) {
      addRoundedBox(body, 0.22, 0.065, 2.02, 0.03, chromeMat, sx * (W * 0.50), 0.48, -0.05, 0, 0, 0, 2);
      addRoundedBox(body, 0.035, 0.055, 3.60, 0.015, chromeMat, sx * (W * 0.50), 0.88, 0.02, 0, 0, 0, 2);
      addRoundedBox(body, 0.05, 0.045, 0.18, 0.02, chromeMat, sx * (W * 0.505), 1.11, -0.25, 0, 0, 0, 2);
      addRoundedBox(body, 0.05, 0.045, 0.18, 0.02, chromeMat, sx * (W * 0.505), 1.11, 0.46, 0, 0, 0, 2);
      // Rounded glossy side mirrors
      addRoundedBox(body, 0.14, 0.055, 0.08, 0.02, trimMat, sx * (W * 0.50), 1.32, -0.62, 0, 0, 0, 2);
      addRoundedBox(body, 0.24, 0.16, 0.15, 0.055, paintMat, sx * (W * 0.56), 1.36, -0.64, 0, 0, 0, 3);
      addRoundedBox(body, 0.19, 0.11, 0.04, 0.035, chromeMat, sx * (W * 0.56), 1.36, -0.71, 0, 0, 0, 2);
    }

    // Flared rounded wheel arches
    const archGeo = makeFenderArchGeo(0.52, 0.64, 0.26, Math.PI * 0.92, 0.04);
    for (const [sx, sz] of [[-1, frontZ], [1, frontZ], [-1, rearZ], [1, rearZ]]) {
      const arch = new THREE.Mesh(archGeo, trimMat);
      arch.position.set(sx * (W * 0.49), 0.33, sz);
      body.add(arch);
    }

    // Sculpted rounded hood with raised sport scoop
    hoodPivot.position.set(0, 1.24, -0.76);
    hoodMesh = addRoundedBox(hoodPivot, W * 0.92, 0.15, 1.36, 0.07, paintMat, 0, 0.02, -0.68, 0.04, 0, 0, 3);
    addRoundedBox(hoodPivot, 0.72, 0.10, 0.76, 0.045, paintMat, 0, 0.09, -0.62, 0.05, 0, 0, 3);
    addRoundedBox(hoodPivot, 0.50, 0.05, 0.08, 0.02, rubberMat, 0, 0.11, -0.98, 0, 0, 0, 2);

    // Double-cab rounded greenhouse + sloped windshield
    const cabProfile = [
      [-0.86, 1.20, 0.08],
      [-0.44, 1.88, 0.16],
      [0.72, 1.88, 0.16],
      [0.82, 1.20, 0.08],
    ];
    cabinMesh = new THREE.Mesh(
      makeProfiledBodyGeo(cabProfile, W * 0.87, 0.10, 3, { minY: 1.18, maxY: 1.92 }),
      glassMat
    );
    body.add(cabinMesh);
    roofMesh = addRoundedBox(body, W * 0.90, 0.16, 1.28, 0.08, roofMat, 0, 1.90, 0.15, 0, 0, 0, 3);
    for (const sx of [-1, 1]) {
      addRoundedBox(body, 0.10, 0.74, 0.12, 0.04, paintMat, sx * (W * 0.42), 1.54, -0.62, 0.46, 0, 0, 2);
      addRoundedBox(body, 0.09, 0.68, 0.12, 0.035, trimMat, sx * (W * 0.425), 1.54, 0.08, 0, 0, 0, 2);
      addRoundedBox(body, 0.12, 0.70, 0.15, 0.045, paintMat, sx * (W * 0.42), 1.54, 0.76, -0.10, 0, 0, 2);
      // Raised rounded pickup bed walls
      addRoundedBox(body, 0.14, 0.24, 1.38, 0.06, paintMat, sx * (W * 0.455), 1.28, 1.50, 0, 0, 0, 2);
      addRoundedBox(body, 0.10, 0.04, 1.34, 0.02, rubberMat, sx * (W * 0.455), 1.40, 1.50, 0, 0, 0, 2);
    }
    // Dark ribbed pickup bed liner + chrome sport roll-bar + strapped cargo box
    addRoundedBox(body, W * 0.78, 0.08, 1.30, 0.02, rubberMat, 0, 1.19, 1.50, 0, 0, 0, 2);
    const barTop = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, W * 0.78, 12).rotateZ(Math.PI / 2), chromeMat);
    barTop.position.set(0, 1.92, 0.96);
    cargoGroup.add(barTop);
    for (const sx of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.040, 0.040, 0.62, 10), chromeMat);
      leg.position.set(sx * (W * 0.37), 1.62, 0.96);
      cargoGroup.add(leg);
      const brace = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.88, 10), chromeMat);
      brace.position.set(sx * (W * 0.37), 1.58, 1.32);
      brace.rotation.x = 0.78;
      cargoGroup.add(brace);
    }
    addRoundedBox(cargoGroup, W * 0.66, 0.38, 0.86, 0.07, createBakedTrimMaterial(0x8e6b43, 0.25), 0, 1.39, 1.58, 0, 0, 0, 3);
    addRoundedBox(cargoGroup, W * 0.68, 0.04, 0.09, 0.015, chromeMat, 0, 1.58, 1.58, 0, 0, 0, 2);

    // Chrome front grille + twin LED headlights
    addRoundedBox(body, W * 0.56, 0.38, 0.09, 0.05, trimMat, 0, 0.95, -2.19, 0, 0, 0, 2);
    addRoundedBox(body, W * 0.52, 0.09, 0.07, 0.03, chromeMat, 0, 1.03, -2.22, 0, 0, 0, 2);
    addRoundedBox(body, W * 0.52, 0.09, 0.07, 0.03, chromeMat, 0, 0.87, -2.22, 0, 0, 0, 2);
    hlL = addRoundedBox(body, 0.40, 0.22, 0.09, 0.05, headlightLMat, -W * 0.36, 0.97, -2.18, 0, 0, 0, 2);
    hlR = addRoundedBox(body, 0.40, 0.22, 0.09, 0.05, headlightRMat, W * 0.36, 0.97, -2.18, 0, 0, 0, 2);

    // Rounded front & rear bumpers + skid plates + exhausts
    frontBumperMesh = addRoundedBox(frontBumperPivot, W * 1.03, 0.28, 0.28, 0.10, trimMat, 0, 0, -0.05, 0, 0, 0, 3);
    addRoundedBox(frontBumperPivot, 1.12, 0.20, 0.18, 0.05, chromeMat, 0, -0.08, -0.08, 0.32, 0, 0, 2);
    rearBumperMesh = addRoundedBox(body, W * 1.03, 0.26, 0.26, 0.10, trimMat, 0, 0.62, 2.24, 0, 0, 0, 3);
    for (const sx of [-1, 1]) {
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.20, 14).rotateX(Math.PI / 2), chromeMat);
      tip.position.set(sx * 0.66, 0.50, 2.27);
      body.add(tip);
      addRoundedBox(body, 0.32, 0.24, 0.10, 0.045, brakeLightMat, sx * (W * 0.40), 0.98, 2.20, 0, 0, 0, 2);
      addRoundedBox(body, 0.22, 0.08, 0.08, 0.025, reverseLightMat, sx * (W * 0.40), 0.80, 2.21, 0, 0, 0, 2);
    }
  } else if (isFlagship) {
    // ═══════════════════ FLAGSHIP SUV (Luxury Monolith) ═══════════════════
    const suvProfile = [
      [-2.24, 0.58, 0.18], // sleek rounded front lip
      [-2.26, 1.06, 0.20], // sculpted nose
      [-2.06, 1.24, 0.20], // smooth hood curve
      [-0.86, 1.32, 0.14], // cowl crest
      [1.82, 1.34, 0.16],  // sweeping luxury beltline
      [2.18, 1.26, 0.20],  // rounded rear haunch
      [2.26, 0.96, 0.18],  // sculpted tailgate
      [2.22, 0.60, 0.16],  // lower rear diffuser
      [1.92, 0.52, 0.12],
      [-1.92, 0.52, 0.12],
    ];
    const mainHull = new THREE.Mesh(
      makeProfiledBodyGeo(suvProfile, W, 0.15, 4, {
        arches: [[-1.38, 0.31, 0.61], [1.4, 0.31, 0.61]],
        cabinCut: { z0: -0.86, z1: 1.74, floorY: 0.64 },
        minY: 0.48,
        maxY: 1.56,
        normalWeight: 0.48,
        heightWeight: 0.30,
      }),
      paintMat
    );
    body.add(mainHull);

    // Sleek full-length chrome rocker accent + flush chrome door handles + rounded mirrors
    for (const sx of [-1, 1]) {
      addRoundedBox(body, 0.04, 0.06, 2.52, 0.02, chromeMat, sx * (W * 0.505), 0.68, 0.02, 0, 0, 0, 2);
      addRoundedBox(body, 0.04, 0.045, 2.95, 0.015, chromeMat, sx * (W * 0.505), 1.30, 0.42, 0, 0, 0, 2);
      addRoundedBox(body, 0.045, 0.045, 0.20, 0.02, chromeMat, sx * (W * 0.51), 1.16, -0.05, 0, 0, 0, 2);
      addRoundedBox(body, 0.045, 0.045, 0.20, 0.02, chromeMat, sx * (W * 0.51), 1.16, 0.88, 0, 0, 0, 2);
      // Aerodynamic rounded luxury side mirrors
      addRoundedBox(body, 0.14, 0.06, 0.09, 0.025, trimMat, sx * (W * 0.49), 1.38, -0.68, 0, 0, 0, 2);
      addRoundedBox(body, 0.24, 0.15, 0.18, 0.065, paintMat, sx * (W * 0.56), 1.42, -0.68, 0, 0, 0, 3);
      addRoundedBox(body, 0.18, 0.04, 0.14, 0.02, chromeMat, sx * (W * 0.57), 1.42, -0.75, 0, 0, 0, 2);
    }

    // Subtle sculpted body-color wheel arch lips
    const archGeo = makeFenderArchGeo(0.55, 0.67, 0.22, Math.PI * 0.90, 0.045);
    for (const [sx, sz] of [[-1, frontZ], [1, frontZ], [-1, rearZ], [1, rearZ]]) {
      const arch = new THREE.Mesh(archGeo, paintMat);
      arch.position.set(sx * (W * 0.49), 0.34, sz);
      body.add(arch);
    }

    // Sculpted rounded power-dome hood
    hoodPivot.position.set(0, 1.30, -0.82);
    hoodMesh = addRoundedBox(hoodPivot, W * 0.93, 0.16, 1.40, 0.08, paintMat, 0, 0.02, -0.70, 0.05, 0, 0, 3);
    addRoundedBox(hoodPivot, 1.18, 0.09, 1.10, 0.04, paintMat, 0, 0.07, -0.66, 0.06, 0, 0, 3);

    // Floating panoramic tinted glass greenhouse + curved fastback roof
    const suvCabProfile = [
      [-0.92, 1.26, 0.10],
      [-0.32, 1.98, 0.20],
      [1.82, 1.96, 0.22],
      [2.16, 1.26, 0.12],
    ];
    cabinMesh = new THREE.Mesh(
      makeProfiledBodyGeo(suvCabProfile, W * 0.88, 0.12, 3, { minY: 1.22, maxY: 2.02 }),
      glassMat
    );
    body.add(cabinMesh);
    roofMesh = addRoundedBox(body, W * 0.90, 0.15, 2.28, 0.08, roofMat, 0, 1.99, 0.72, 0, 0, 0, 3);
    // Integrated roof spoiler lip + shark-fin antenna + low-profile brushed chrome roof rails
    addRoundedBox(body, W * 0.84, 0.10, 0.34, 0.045, roofMat, 0, 1.99, 1.92, 0.18, 0, 0, 2);
    addRoundedBox(body, 0.08, 0.14, 0.22, 0.04, roofMat, 0, 2.10, 1.38, -0.25, 0, 0, 2);
    for (const sx of [-1, 1]) {
      addRoundedBox(body, 0.07, 0.06, 2.02, 0.03, chromeMat, sx * (W * 0.38), 2.08, 0.74, 0, 0, 0, 2);
    }

    // Wide chrome luxury slat grille + sleek twin-projector LED headlamps
    addRoundedBox(body, W * 0.60, 0.38, 0.09, 0.06, trimMat, 0, 1.00, -2.24, 0, 0, 0, 2);
    for (const oy of [-0.10, 0.0, 0.10]) {
      addRoundedBox(body, W * 0.56, 0.048, 0.07, 0.02, chromeMat, 0, 1.00 + oy, -2.27, 0, 0, 0, 2);
    }
    hlL = addRoundedBox(body, 0.44, 0.16, 0.10, 0.055, headlightLMat, -W * 0.39, 1.07, -2.21, 0, 0, 0, 2);
    hlR = addRoundedBox(body, 0.44, 0.16, 0.10, 0.055, headlightRMat, W * 0.39, 1.07, -2.21, 0, 0, 0, 2);

    // Full-width ruby LED rear lightbar
    addRoundedBox(body, W * 0.88, 0.14, 0.09, 0.045, trimMat, 0, 1.12, 2.22, 0, 0, 0, 2);
    addRoundedBox(body, W * 0.84, 0.09, 0.08, 0.035, brakeLightMat, 0, 1.12, 2.25, 0, 0, 0, 2);
    for (const sx of [-1, 1]) {
      addRoundedBox(body, 0.24, 0.07, 0.07, 0.025, reverseLightMat, sx * (W * 0.32), 0.96, 2.25, 0, 0, 0, 2);
    }

    // Rounded luxury bumpers + silver diffuser + quad chrome exhaust tips
    frontBumperMesh = addRoundedBox(frontBumperPivot, W * 1.01, 0.28, 0.28, 0.12, paintMat, 0, 0, -0.02, 0, 0, 0, 3);
    addRoundedBox(frontBumperPivot, 1.32, 0.16, 0.16, 0.05, chromeMat, 0, -0.09, -0.08, 0.26, 0, 0, 2);
    rearBumperMesh = addRoundedBox(body, W * 1.01, 0.28, 0.26, 0.12, paintMat, 0, 0.64, 2.24, 0, 0, 0, 3);
    addRoundedBox(body, 1.38, 0.16, 0.14, 0.05, darkChromeMat, 0, 0.56, 2.30, 0, 0, 0, 2);
    for (const ox of [-0.66, -0.50, 0.50, 0.66]) {
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.052, 0.18, 12).rotateX(Math.PI / 2), chromeMat);
      tip.position.set(ox, 0.54, 2.34);
      body.add(tip);
    }
  } else {
    // ═══════════════════ OFF-ROAD BUGGY (Dakar Rally Coupe) ═══════════════════
    const buggyProfile = [
      [-1.74, 0.44, 0.14], // low aero splitter nose
      [-1.76, 0.72, 0.18], // swept front hood curve
      [-1.22, 0.96, 0.20], // sculpted fender peak
      [1.24, 0.98, 0.18],  // muscular rear haunch
      [1.76, 0.88, 0.18],  // rounded tail deck
      [1.72, 0.48, 0.14],  // high departure rear
      [-1.44, 0.40, 0.12],
    ];
    const mainHull = new THREE.Mesh(
      makeProfiledBodyGeo(buggyProfile, W * 0.92, 0.14, 3, { arches: [[-1.26, 0.31, 0.55], [1.24, 0.31, 0.55]], minY: 0.36, maxY: 1.24, normalWeight: 0.50, heightWeight: 0.28 }),
      paintMat
    );
    body.add(mainHull);

    // Wide-body flared desert fenders over all 4 wheels
    const archGeo = makeFenderArchGeo(0.49, 0.62, 0.30, Math.PI * 0.98, 0.05);
    for (const [sx, sz] of [[-1, frontZ], [1, frontZ], [-1, rearZ], [1, rearZ]]) {
      const arch = new THREE.Mesh(archGeo, paintMat);
      arch.position.set(sx * (W * 0.47), 0.34, sz);
      body.add(arch);
    }

    // Sloped rounded front hood nose
    hoodPivot.position.set(0, 0.94, -0.52);
    hoodMesh = addRoundedBox(hoodPivot, W * 0.78, 0.14, 1.12, 0.07, paintMat, 0, -0.06, -0.58, 0.22, 0, 0, 3);
    addRoundedBox(hoodPivot, 0.54, 0.08, 0.56, 0.04, darkChromeMat, 0, -0.01, -0.52, 0.24, 0, 0, 2);

    // Rounded bubble canopy greenhouse + roof air scoop + internal roll cage accent
    const buggyCabProfile = [
      [-0.78, 0.92, 0.12],
      [-0.18, 1.56, 0.22],
      [0.82, 1.54, 0.22],
      [1.26, 0.94, 0.12],
    ];
    cabinMesh = new THREE.Mesh(
      makeProfiledBodyGeo(buggyCabProfile, W * 0.74, 0.12, 3, { minY: 0.90, maxY: 1.60 }),
      glassMat
    );
    body.add(cabinMesh);
    roofMesh = addRoundedBox(body, W * 0.70, 0.12, 1.06, 0.06, roofMat, 0, 1.56, 0.30, 0, 0, 0, 3);
    // Roof air intake scoop + LED roof lightbar
    addRoundedBox(body, 0.42, 0.14, 0.46, 0.06, paintMat, 0, 1.65, 0.28, 0, 0, 0, 2);
    addRoundedBox(body, 0.96, 0.08, 0.09, 0.03, headlightLMat, 0, 1.60, -0.22, 0, 0, 0, 2);

    // Curved rally side scoops
    for (const sx of [-1, 1]) {
      addRoundedBox(body, 0.16, 0.28, 0.74, 0.07, trimMat, sx * (W * 0.46), 0.78, 0.22, 0, 0, 0, 2);
      addRoundedBox(body, 0.06, 0.18, 0.12, 0.02, chromeMat, sx * (W * 0.50), 0.78, -0.10, 0, 0, 0, 2);
    }

    // High-mounted curved aero rear wing on sculpted pylons
    addRoundedBox(cargoGroup, W * 0.98, 0.07, 0.36, 0.03, paintMat, 0, 1.50, 1.52, 0.18, 0, 0, 3);
    for (const sx of [-1, 1]) {
      addRoundedBox(cargoGroup, 0.05, 0.18, 0.44, 0.02, trimMat, sx * (W * 0.49), 1.52, 1.52, 0, 0, 0, 2);
      addRoundedBox(cargoGroup, 0.07, 0.54, 0.16, 0.025, darkChromeMat, sx * (W * 0.30), 1.24, 1.48, 0.22, 0, 0, 2);
    }

    // Front aero splitter + tubular chrome bull bar + twin LED rally pods
    frontBumperMesh = addRoundedBox(frontBumperPivot, W * 0.98, 0.20, 0.28, 0.08, trimMat, 0, -0.02, -0.04, 0, 0, 0, 3);
    addRoundedBox(frontBumperPivot, W * 0.72, 0.06, 0.22, 0.03, chromeMat, 0, -0.10, -0.12, 0.18, 0, 0, 2);
    hlL = addRoundedBox(body, 0.36, 0.16, 0.09, 0.05, headlightLMat, -W * 0.32, 0.74, -1.72, 0, 0, 0, 2);
    hlR = addRoundedBox(body, 0.36, 0.16, 0.09, 0.05, headlightRMat, W * 0.32, 0.74, -1.72, 0, 0, 0, 2);

    rearBumperMesh = addRoundedBox(body, W * 0.92, 0.20, 0.22, 0.08, trimMat, 0, 0.54, 1.72, 0, 0, 0, 3);
    for (const sx of [-1, 1]) {
      const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 0.30, 14).rotateX(Math.PI / 2 - 0.16), chromeMat);
      exhaust.position.set(sx * 0.38, 0.62, 1.78);
      body.add(exhaust);
      addRoundedBox(body, 0.32, 0.14, 0.08, 0.04, brakeLightMat, sx * (W * 0.34), 0.78, 1.74, 0, 0, 0, 2);
      addRoundedBox(body, 0.18, 0.07, 0.07, 0.025, reverseLightMat, sx * (W * 0.34), 0.66, 1.74, 0, 0, 0, 2);
    }
  }

  // Sculpted rear-mounted spare wheel (pickup/buggy only — flagship stays sleek & clean!)
  if (!isFlagship) {
    const sr = wheelR * 0.74;
    const sTire = new THREE.Mesh(new THREE.CylinderGeometry(sr, sr, 0.22, 18).rotateX(Math.PI / 2), tireMat);
    const sRim = new THREE.Mesh(new THREE.CylinderGeometry(sr * 0.58, sr * 0.58, 0.25, 14).rotateX(Math.PI / 2), rimMat);
    spareGroup.add(sTire);
    spareGroup.add(sRim);
    if (isBuggy) {
      spareGroup.position.set(0, 1.04, 1.56);
      spareGroup.rotation.x = -0.85;
      baseSparePos.copy(spareGroup.position);
    }
  }

  // Sleek metallic antenna
  const antennaPivot = new THREE.Group();
  antennaPivot.position.set(W * 0.38, chassisY + 0.52, isFlagship ? -0.92 : -L * 0.36);
  body.add(antennaPivot);
  if (!isFlagship) {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.018, 0.72, 8), chromeMat);
    mast.position.y = 0.36;
    antennaPivot.add(mast);
  }

  // 4 Rounded Multi-Spoke Alloy Wheels with Brake Rotors & Colored Calipers
  const spokeCount = isFlagship ? 8 : (isBuggy ? 5 : 6);
  const wheelMounts = {
    FL: { x: -trackX, y: wheelR, z: frontZ, radius: wheelR, front: true },
    FR: { x: trackX, y: wheelR, z: frontZ, radius: wheelR, front: true },
    RL: { x: -trackX, y: wheelR, z: rearZ, radius: wheelR, front: false },
    RR: { x: trackX, y: wheelR, z: rearZ, radius: wheelR, front: false },
  };
  const wheels = {};
  for (const key of ['FL', 'FR', 'RL', 'RR']) {
    const wm = wheelMounts[key];
    const w = makeSmoothAlloyWheel({
      radius: wheelR,
      width: wheelW,
      tireMat,
      rimMat,
      chromeMat,
      hubMat,
      rotorMat,
      caliperMat,
      spokeCount,
      baseY: wm.y,
    });
    w.mount.position.set(wm.x, wm.y, wm.z);
    root.add(w.mount);
    wheels[key] = w;
  }

  // Sculpted solid chrome axles
  const axleGeo = new THREE.CylinderGeometry(0.06, 0.06, trackX * 2, 10).rotateZ(Math.PI / 2);
  applyBakedCarUVs(axleGeo);
  const frontAxle = new THREE.Mesh(axleGeo, darkChromeMat);
  frontAxle.position.set(0, wheelR, frontZ);
  root.add(frontAxle);
  const rearAxle = new THREE.Mesh(axleGeo, darkChromeMat);
  rearAxle.position.set(0, wheelR, rearZ);
  root.add(rearAxle);

  scene.add(root);

  const parts = {
    frontBumper: frontBumperMesh,
    rearBumper: rearBumperMesh,
    hood: hoodMesh,
    roof: roofMesh,
    cargo: cargoGroup,
    spare: spareGroup,
    headlightL: hlL,
    headlightR: hlR,
    cabin: cabinMesh,
  };

  // Batch static sub-meshes per material for smooth 60 FPS on mobile GPUs
  const protectedParts = new Set([frontBumperMesh, rearBumperMesh, hoodMesh, roofMesh, hlL, hlR, cabinMesh]);
  batchDirectMeshesByMaterial(body, protectedParts);
  batchDirectMeshesByMaterial(hoodPivot, protectedParts);
  batchDirectMeshesByMaterial(frontBumperPivot, protectedParts);
  batchDirectMeshesByMaterial(cargoGroup);
  batchDirectMeshesByMaterial(spareGroup);
  addCabinInterior(body, isBuggy
    ? { y: 0.86, front: -0.36, rows: [0.26], half: 0.3 }
    : isFlagship
      ? { y: 1.2, front: -0.62, rows: [0, 0.92], half: 0.44 }
      : { y: 1.1, front: -0.6, rows: [0.14], half: 0.4 });
  tumblehome(body, isBuggy ? 0.95 : isFlagship ? 1.3 : 1.22, 0.09);

  const api = {
    id: spec.id,
    root,
    body,
    bodyRestY,
    liftOffsetY: 0,
    obbHalfW: spec.obbHalfW !== undefined ? spec.obbHalfW : W * 0.52,
    obbHalfL: spec.obbHalfL !== undefined ? spec.obbHalfL : L * 0.50,
    groundClearance: spec.groundClearance !== undefined ? spec.groundClearance : 0.48,
    hoodPivot,
    frontBumperPivot,
    frontBumperRestPos: baseFrontBumperPos.clone(),
    cargoGroup,
    spareGroup,
    antennaPivot,
    wheels,
    wheelMounts,
    axles: { front: frontAxle, rear: rearAxle },
    parts,
    paintMat,
    glassMat,
    baseColorHex: spec.defaultColor,
    headlightLMat,
    headlightRMat,
    headlightMat,
    brakeLightMat,
    reverseLightMat,
    setCrackStage(stage = 0) {
      const s = Math.max(0, Math.min(3, stage | 0));
      glassMat.opacity = Math.min(0.95, 0.82 + s * 0.045);
      glassMat.color.copy(glassBaseColor).lerp(_crackTintColor, s * 0.25);
    },
    setDamageTint(sc = 1) {
      paintCtrl.setDamageTint(sc);
    },
    setPaintColor(hex) {
      api.baseColorHex = hex;
      paintCtrl.setColor(hex);
    },
    setEnvironmentState() {
      // One-time baked photo shine stays constant and radiant regardless of environment
    },
    resetDamage() {
      for (const pk in parts) {
        if (parts[pk]) parts[pk].visible = true;
      }
      paintCtrl.setDamageTint(1.0);
      api.setCrackStage(0);
      headlightMat.emissiveIntensity = 1.65;
      brakeLightMat.emissiveIntensity = 0.45;
      reverseLightMat.emissiveIntensity = 0;
      hoodPivot.rotation.set(0, 0, 0);
      frontBumperPivot.position.copy(baseFrontBumperPos);
      frontBumperPivot.rotation.set(0, 0, 0);
      cargoGroup.position.set(0, 0, 0);
      cargoGroup.rotation.set(0, 0, 0);
      spareGroup.position.copy(baseSparePos);
      spareGroup.rotation.set(0, 0, 0);
      if (isBuggy) spareGroup.rotation.x = -0.85;
      body.scale.set(1, 1, 1);
    },
  };

  return api;
}

export async function loadExtraVehicles(scene, { onProgress } = {}) {
  const out = {};
  for (let idx = 0; idx < VEHICLE_CATALOG.length; idx++) {
    const spec = VEHICLE_CATALOG[idx];
    if (spec.id === 'monarch') {
      out[spec.id] = await loadMonarchVehicle(scene, spec);
    } else {
      out[spec.id] = buildSculptedVehicle(scene, spec);
    }
    if (onProgress) onProgress((idx + 1) / VEHICLE_CATALOG.length, `Building ${spec.label}…`);
  }
  return out;
}
