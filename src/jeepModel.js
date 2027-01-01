/**
 * Sculpted Rounded-Corner Metallic 4x4 Expedition Jeep builder.
 * Uses ONE-TIME baked studio metallic paint, chrome, tinted glass & LED lens
 * textures locked to object-space geometry UVs — stays glossy and shining from
 * every angle like a studio photograph with ZERO live reflection/envMap cost.
 *
 * Preserves the full adapter contract expected by main.js, garage.js, and vehiclePhysics.js.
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
  makeRoundedBoxGeo,
  makeProfiledBodyGeo,
  makeFenderArchGeo,
  addRoundedBox,
  makeSmoothAlloyWheel,
  applyBakedCarUVs,
  batchDirectMeshesByMaterial,
} from './carPaintBaker.js';

export function createRealisticJeep(scene, bodyColor = 0xe05a1b) {
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';

  const bodyRestY = 0.15;
  const body = new THREE.Group();
  body.position.y = bodyRestY;
  root.add(body);

  // ── Shared One-Time Baked Studio Materials ──
  const paintCtrl = createBakedPaintController(bodyColor);
  const paintMat = paintCtrl.mat;
  const roofCtrl = createBakedPaintController(0xefe9dd);
  const roofMat = roofCtrl.mat;
  const chromeMat = createBakedChromeMaterial(0xf5f8ff, 1.12);
  const darkChromeMat = createBakedChromeMaterial(0x8894a6, 0.86);
  const trimMat = createBakedTrimMaterial(0x1b1f27, 0.36);
  const rubberMat = createBakedTrimMaterial(0x14171c, 0.14);
  const tireMat = createBakedTireMaterial();
  const rimMat = createBakedRimMaterial(0xd4dce6);
  const hubMat = createBakedChromeMaterial(0xc62828, 0.92);
  const rotorMat = createBakedChromeMaterial(0x98a2b0, 0.72);
  const caliperMat = createBakedTrimMaterial(0xd9261c, 0.44);
  const glassMat = createBakedGlassMaterial();
  const glassBaseColor = glassMat.color.clone();

  const headlightLMat = createHeadlightLensMaterial('round');
  const headlightRMat = createHeadlightLensMaterial('round');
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

  // ── Underbody Frame & Rocker Sills ──
  addRoundedBox(body, 1.66, 0.22, 3.44, 0.06, rubberMat, 0, 0.50, 0, 0, 0, 0, 2);
  for (const sx of [-1, 1]) {
    // Gleaming brushed-chrome side running board steps
    addRoundedBox(body, 0.22, 0.07, 1.92, 0.03, chromeMat, sx * 0.96, 0.48, 0.05, 0, 0, 0, 2);
    addRoundedBox(body, 0.16, 0.05, 1.80, 0.02, rubberMat, sx * 0.96, 0.52, 0.05, 0, 0, 0, 2);
  }

  // ── Sculpted Rounded Main Body Hull (smooth curved side profile!) ──
  const hullProfile = [
    [-1.78, 0.56, 0.14], // lower front nose
    [-1.80, 1.12, 0.16], // rounded front grille face
    [-1.68, 1.24, 0.14], // upper nose crease
    [-0.56, 1.28, 0.10], // sculpted hood beltline
    [1.70, 1.28, 0.12],  // rear quarter shoulder
    [1.82, 1.14, 0.14],  // rounded tailgate top
    [1.82, 0.60, 0.14],  // lower rear apron
    [1.56, 0.52, 0.10],  // rear clearance cut
    [-1.54, 0.52, 0.10], // front clearance cut
  ];
  const mainHull = new THREE.Mesh(
    makeProfiledBodyGeo(hullProfile, 1.92, 0.12, 3, { minY: 0.48, maxY: 1.45, normalWeight: 0.46, heightWeight: 0.30 }),
    paintMat
  );
  body.add(mainHull);

  // Subtle recessed dark waist trim strip + chrome door handles on both flanks
  for (const sx of [-1, 1]) {
    addRoundedBox(body, 0.035, 0.055, 2.86, 0.015, chromeMat, sx * 0.955, 0.88, 0.08, 0, 0, 0, 2);
    // Front & rear door handles
    addRoundedBox(body, 0.05, 0.045, 0.18, 0.02, chromeMat, sx * 0.96, 1.14, -0.05, 0, 0, 0, 2);
    addRoundedBox(body, 0.05, 0.045, 0.18, 0.02, chromeMat, sx * 0.96, 1.14, 0.78, 0, 0, 0, 2);
    // Side mirror housings (rounded glossy painted cap + chrome stem)
    addRoundedBox(body, 0.14, 0.06, 0.08, 0.02, trimMat, sx * 0.96, 1.38, -0.44, 0, 0, 0, 2);
    addRoundedBox(body, 0.22, 0.16, 0.14, 0.055, paintMat, sx * 1.07, 1.42, -0.45, 0, 0, 0, 3);
    addRoundedBox(body, 0.18, 0.12, 0.04, 0.04, chromeMat, sx * 1.07, 1.42, -0.52, 0, 0, 0, 2);
  }

  // ── Rounded Flared Wheel Arches (4 fenders) ──
  const archGeo = makeFenderArchGeo(0.50, 0.61, 0.24, Math.PI * 0.92, 0.04);
  for (const [sx, sz] of [[-1, -1.22], [1, -1.22], [-1, 1.22], [1, 1.22]]) {
    const arch = new THREE.Mesh(archGeo, trimMat);
    arch.position.set(sx * 0.94, 0.56, sz);
    body.add(arch);
    // Subtle glossy body-colored upper lip accent
    const lip = new THREE.Mesh(makeFenderArchGeo(0.58, 0.63, 0.16, Math.PI * 0.80, 0.025), paintMat);
    lip.position.set(sx * 0.92, 0.57, sz);
    body.add(lip);
  }

  // ── Sculpted Rounded Clamshell Hood (detachable pivot!) ──
  const hoodPivot = new THREE.Group();
  hoodPivot.position.set(0, 1.28, -0.54);
  body.add(hoodPivot);
  const hoodMesh = addRoundedBox(hoodPivot, 1.76, 0.16, 1.24, 0.07, paintMat, 0, 0.02, -0.60, 0.03, 0, 0, 3);
  // Power dome center bulge + chrome hood latches
  addRoundedBox(hoodPivot, 0.92, 0.10, 0.92, 0.045, paintMat, 0, 0.09, -0.56, 0.04, 0, 0, 3);
  for (const sx of [-1, 1]) {
    addRoundedBox(hoodPivot, 0.07, 0.05, 0.14, 0.02, chromeMat, sx * 0.80, 0.04, -1.16, 0, 0, 0, 2);
  }

  // ── Rounded Panoramic Cabin Greenhouse & Sloped Windshield ──
  const cabinProfile = [
    [-0.64, 1.24, 0.08], // base of raked windshield
    [-0.36, 1.94, 0.16], // top of curved windshield
    [1.60, 1.94, 0.18],  // rounded rear roof corner
    [1.70, 1.24, 0.09],  // rear window base
  ];
  const cabinGlass = new THREE.Mesh(
    makeProfiledBodyGeo(cabinProfile, 1.66, 0.10, 3, { minY: 1.22, maxY: 1.98 }),
    glassMat
  );
  body.add(cabinGlass);

  // Rounded glossy contrast Alpine roof cap with chrome rain rails
  const roofMesh = addRoundedBox(body, 1.76, 0.17, 2.08, 0.08, roofMat, 0, 1.98, 0.62, 0, 0, 0, 3);
  for (const sx of [-1, 1]) {
    // Sleek A/B/C/D pillars framing windows cleanly
    addRoundedBox(body, 0.10, 0.78, 0.11, 0.04, paintMat, sx * 0.80, 1.60, -0.49, 0.36, 0, 0, 2);
    addRoundedBox(body, 0.09, 0.72, 0.11, 0.035, trimMat, sx * 0.81, 1.60, 0.22, 0, 0, 0, 2);
    addRoundedBox(body, 0.09, 0.72, 0.13, 0.035, trimMat, sx * 0.81, 1.60, 0.98, 0, 0, 0, 2);
    addRoundedBox(body, 0.10, 0.74, 0.14, 0.045, paintMat, sx * 0.80, 1.60, 1.60, -0.14, 0, 0, 2);
    // Chrome roof rack rails
    addRoundedBox(body, 0.06, 0.06, 1.78, 0.025, chromeMat, sx * 0.70, 2.09, 0.64, 0, 0, 0, 2);
  }
  // Roof crossbars
  addRoundedBox(body, 1.44, 0.045, 0.07, 0.02, darkChromeMat, 0, 2.11, 0.10, 0, 0, 0, 2);
  addRoundedBox(body, 1.44, 0.045, 0.07, 0.02, darkChromeMat, 0, 2.11, 1.18, 0, 0, 0, 2);

  // ── Rounded Off-Road Front Bumper + Bull-Bar + Skid Plate ──
  const frontBumperPivot = new THREE.Group();
  frontBumperPivot.position.set(0, 0.66, -1.78);
  body.add(frontBumperPivot);
  const frontBumperMesh = addRoundedBox(frontBumperPivot, 2.02, 0.28, 0.28, 0.10, trimMat, 0, 0, -0.05, 0, 0, 0, 3);
  // Brushed chrome skid plate
  addRoundedBox(frontBumperPivot, 1.02, 0.22, 0.18, 0.05, chromeMat, 0, -0.08, -0.09, 0.35, 0, 0, 2);
  // Rounded chrome bull-bar hoop
  const bullBarGeo = new THREE.CylinderGeometry(0.038, 0.038, 0.96, 12).rotateZ(Math.PI / 2);
  const bullTop = new THREE.Mesh(bullBarGeo, chromeMat);
  bullTop.position.set(0, 0.34, -0.14);
  frontBumperPivot.add(bullTop);
  for (const sx of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.32, 10), chromeMat);
    leg.position.set(sx * 0.44, 0.19, -0.14);
    frontBumperPivot.add(leg);
    // Red tow hooks
    addRoundedBox(frontBumperPivot, 0.08, 0.07, 0.10, 0.025, hubMat, sx * 0.58, -0.04, -0.18, 0, 0, 0, 2);
    // Fog light pods
    const fog = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.08, 12).rotateX(Math.PI / 2), headlightLMat);
    fog.position.set(sx * 0.72, 0.01, -0.17);
    frontBumperPivot.add(fog);
  }

  // ── Rounded Rear Bumper + Twin Chrome Exhaust Tips ──
  const rearBumperGroup = new THREE.Group();
  body.add(rearBumperGroup);
  addRoundedBox(rearBumperGroup, 2.02, 0.28, 0.26, 0.10, trimMat, 0, 0.65, 1.84, 0, 0, 0, 3);
  addRoundedBox(rearBumperGroup, 0.92, 0.16, 0.12, 0.04, darkChromeMat, 0, 0.58, 1.94, 0, 0, 0, 2);
  for (const sx of [-1, 1]) {
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.20, 14).rotateX(Math.PI / 2), chromeMat);
    tip.position.set(sx * 0.62, 0.50, 1.88);
    rearBumperGroup.add(tip);
  }

  // ── Signature Chrome 7-Slot Grille + Round LED Halo Headlights ──
  const grilleGroup = new THREE.Group();
  body.add(grilleGroup);
  addRoundedBox(grilleGroup, 1.00, 0.38, 0.09, 0.04, trimMat, 0, 0.98, -1.78, 0, 0, 0, 2);
  addRoundedBox(grilleGroup, 0.96, 0.34, 0.06, 0.03, chromeMat, 0, 0.98, -1.80, 0, 0, 0, 2);
  for (let i = -3; i <= 3; i++) {
    addRoundedBox(grilleGroup, 0.075, 0.25, 0.07, 0.02, rubberMat, i * 0.12, 0.98, -1.815, 0, 0, 0, 2);
  }

  // Round projector LED headlamps with chrome bezel rings
  for (const [sx, mat] of [[-1, headlightLMat], [1, headlightRMat]]) {
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.028, 10, 20), chromeMat);
    bezel.position.set(sx * 0.67, 0.99, -1.80);
    body.add(bezel);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.07, 18).rotateX(Math.PI / 2), mat);
    lens.position.set(sx * 0.67, 0.99, -1.79);
    body.add(lens);
    // Amber corner turn indicator pill
    addRoundedBox(body, 0.10, 0.07, 0.06, 0.025, new THREE.MeshBasicMaterial({ color: 0xffaa22 }), sx * 0.87, 0.99, -1.77, 0, 0, 0, 2);
  }

  // Sleek rounded ruby LED taillights + reverse lamps
  for (const sx of [-1, 1]) {
    addRoundedBox(body, 0.32, 0.22, 0.10, 0.045, trimMat, sx * 0.72, 1.01, 1.80, 0, 0, 0, 2);
    addRoundedBox(body, 0.26, 0.16, 0.08, 0.035, brakeLightMat, sx * 0.72, 1.01, 1.83, 0, 0, 0, 2);
    addRoundedBox(body, 0.20, 0.08, 0.07, 0.025, reverseLightMat, sx * 0.72, 0.84, 1.83, 0, 0, 0, 2);
  }

  // ── Roof Cargo (rounded expedition box & glossy crimson jerry can) ──
  const cargoGroup = new THREE.Group();
  body.add(cargoGroup);
  const crateMat = createBakedTrimMaterial(0x8e6b43, 0.26);
  const jerryCtrl = createBakedPaintController(0xc8281e);
  const roofCrateL = addRoundedBox(cargoGroup, 0.70, 0.28, 0.92, 0.06, crateMat, -0.34, 2.22, 0.56, 0, 0, 0, 3);
  addRoundedBox(cargoGroup, 0.72, 0.04, 0.08, 0.015, chromeMat, -0.34, 2.36, 0.34, 0, 0, 0, 2);
  addRoundedBox(cargoGroup, 0.72, 0.04, 0.08, 0.015, chromeMat, -0.34, 2.36, 0.78, 0, 0, 0, 2);
  const jerryCanR = addRoundedBox(cargoGroup, 0.32, 0.28, 0.44, 0.055, jerryCtrl.mat, 0.42, 2.22, 0.68, 0, 0, 0, 3);

  // ── Sculpted Rear-Mounted Alloy Spare Wheel ──
  const spareGroup = new THREE.Group();
  spareGroup.position.set(0.06, 1.24, 1.88);
  body.add(spareGroup);
  const spareTire = new THREE.Mesh(new THREE.CylinderGeometry(0.40, 0.40, 0.24, 20).rotateX(Math.PI / 2), tireMat);
  spareGroup.add(spareTire);
  const spareRing = new THREE.Mesh(new THREE.TorusGeometry(0.30, 0.08, 8, 18), tireMat);
  spareRing.position.z = 0.09;
  spareGroup.add(spareRing);
  const spareRim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.27, 16).rotateX(Math.PI / 2), rimMat);
  spareGroup.add(spareRim);
  const spareHub = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.30, 10).rotateX(Math.PI / 2), chromeMat);
  spareGroup.add(spareHub);

  // ── Whip Antenna ──
  const antennaPivot = new THREE.Group();
  antennaPivot.position.set(0.84, 1.26, -1.24);
  body.add(antennaPivot);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.018, 0.84, 8), chromeMat);
  mast.position.y = 0.42;
  antennaPivot.add(mast);

  // ── 4 Rounded 5-Spoke Alloy Wheels with Brake Rotors & Red Calipers ──
  const wheelR = 0.46;
  const wheelW = 0.34;
  const wheelMounts = {
    FL: { x: -0.99, y: 0.52, z: -1.22, radius: wheelR, front: true },
    FR: { x: 0.99, y: 0.52, z: -1.22, radius: wheelR, front: true },
    RL: { x: -0.99, y: 0.52, z: 1.22, radius: wheelR, front: false },
    RR: { x: 0.99, y: 0.52, z: 1.22, radius: wheelR, front: false },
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
      spokeCount: 5,
      baseY: wm.y,
    });
    w.mount.position.set(wm.x, wm.y, wm.z);
    root.add(w.mount);
    wheels[key] = w;
  }

  // Sculpted solid axles + chrome differentials
  const axleGeo = new THREE.CylinderGeometry(0.06, 0.06, 1.96, 10).rotateZ(Math.PI / 2);
  applyBakedCarUVs(axleGeo);
  const frontAxle = new THREE.Mesh(axleGeo, darkChromeMat);
  frontAxle.position.set(0, 0.52, -1.22);
  root.add(frontAxle);
  const rearAxle = new THREE.Mesh(axleGeo, darkChromeMat);
  rearAxle.position.set(0, 0.52, 1.22);
  root.add(rearAxle);

  const axles = { front: frontAxle, rear: rearAxle };

  scene.add(root);

  const _crackTint = new THREE.Color(0xd2dde6);
  const setCrackStage = (stage = 0) => {
    const s = Math.max(0, Math.min(3, stage | 0));
    glassMat.opacity = Math.min(0.95, 0.82 + s * 0.045);
    glassMat.color.copy(glassBaseColor).lerp(_crackTint, s * 0.25);
  };

  const parts = {
    frontBumper: frontBumperPivot,
    grille: grilleGroup,
    hood: hoodPivot,
    roofLights: roofMesh,
    roofCrateL,
    jerryCanR,
    rearBumper: rearBumperGroup,
    spareWheel: spareGroup,
    antenna: antennaPivot,
    cabin: cabinGlass,
    hoodPanel: hoodMesh,
    frontBumperMesh,
  };

  // Batch static sub-meshes per material so the rounded metallic Jeep stays super fast on mobile
  const protectedJeepParts = new Set([cabinGlass, roofMesh, hoodMesh, frontBumperMesh, roofCrateL, jerryCanR]);
  batchDirectMeshesByMaterial(body, protectedJeepParts);
  batchDirectMeshesByMaterial(hoodPivot, protectedJeepParts);
  batchDirectMeshesByMaterial(frontBumperPivot, protectedJeepParts);
  batchDirectMeshesByMaterial(rearBumperGroup);
  batchDirectMeshesByMaterial(grilleGroup);
  batchDirectMeshesByMaterial(spareGroup);

  return {
    root,
    body,
    bodyRestY,
    hoodPivot,
    frontBumperPivot,
    frontBumperRestPos: { x: 0, y: 0.66, z: -1.78 },
    cargoGroup,
    spareGroup,
    wheels,
    wheelMounts,
    axles,
    parts,
    glassMat,
    brakeLightMat,
    reverseLightMat,
    headlightMat,
    headlightLMat,
    headlightRMat,
    antennaPivot,
    setCrackStage,
    paintMat,
    baseColorHex: bodyColor,
    setDamageTint(sc = 1) {
      paintCtrl.setDamageTint(sc);
    },
    setPaintColor(hex) {
      this.baseColorHex = hex;
      paintCtrl.setColor(hex);
    },
    setEnvironmentState() {
      // One-time baked photo shine stays constant and radiant regardless of environment
    },
    resetDamage() {
      for (const pk in parts) {
        if (parts[pk]) parts[pk].visible = true;
      }
      hoodPivot.rotation.set(0, 0, 0);
      hoodPivot.position.set(0, 1.28, -0.54);
      frontBumperPivot.position.set(0, 0.66, -1.78);
      frontBumperPivot.rotation.set(0, 0, 0);
      cargoGroup.position.set(0, 0, 0);
      cargoGroup.rotation.set(0, 0, 0);
      spareGroup.position.set(0.06, 1.24, 1.88);
      spareGroup.rotation.set(0, 0, 0);
      headlightLMat.emissiveIntensity = 1.65;
      headlightRMat.emissiveIntensity = 1.65;
      headlightMat.emissiveIntensity = 1.65;
      paintCtrl.setDamageTint(1.0);
      body.scale.set(1, 1, 1);
      setCrackStage(0);
    },
  };
}
