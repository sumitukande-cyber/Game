/**
 * Pooled, zero-GC Three.js r128 visual effects for Stage Director anomalies:
 *  - Time Crystals (+seconds pickups)
 *  - Speed Rings (turbo boost arches)
 *  - Warp Portals (instant teleport gates)
 *  - Mirage Decoy Pillars (violet false beacons)
 *  - Falling Sky Boulders + ground warning telegraph rings
 *  - Chasing Storm Wall atmospheric ring
 *
 * Every mesh & material is allocated once at startup and reused across all 20 stages.
 * No dynamic lights or shadow casting so mobile Lite/Med/High packs stay fast.
 */

export function createAnomalyFX(T, scene, opts = {}) {
  const maxCrystals = opts.maxCrystals || 14;
  const maxRings = opts.maxRings || 8;
  const maxPortals = opts.maxPortals || 4;
  const maxMirages = opts.maxMirages || 6;
  const maxBoulders = opts.maxBoulders || 4;

  const root = new T.Group();
  root.name = 'anomalyFXRoot';
  scene.add(root);

  // ── Shared geometries & materials ──
  const crystalGeo = new T.OctahedronGeometry(1.15, 0);
  const crystalHaloGeo = new T.TorusGeometry(1.65, 0.08, 6, 20);
  const crystalMat = new T.MeshBasicMaterial({
    color: 0x2df5a8,
    transparent: true,
    opacity: 0.92,
  });
  const crystalHaloMat = new T.MeshBasicMaterial({
    color: 0x7efce0,
    transparent: true,
    opacity: 0.65,
    blending: T.AdditiveBlending,
    depthWrite: false,
  });

  const ringGeo = new T.TorusGeometry(4.2, 0.34, 8, 24);
  const ringMat = new T.MeshBasicMaterial({
    color: 0x28dcff,
    transparent: true,
    opacity: 0.88,
    blending: T.AdditiveBlending,
    depthWrite: false,
  });
  const ringCooldownMat = new T.MeshBasicMaterial({
    color: 0x1a5c6e,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  });

  const portalTorusGeo = new T.TorusGeometry(5.0, 0.42, 10, 28);
  const portalDiscGeo = new T.CircleGeometry(4.65, 24);
  const portalTorusMat = new T.MeshBasicMaterial({
    color: 0x24ff9e,
    transparent: true,
    opacity: 0.92,
    blending: T.AdditiveBlending,
    depthWrite: false,
  });
  const portalDiscMat = new T.MeshBasicMaterial({
    color: 0x0ec9ff,
    transparent: true,
    opacity: 0.34,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    depthWrite: false,
  });

  const mirageColGeo = new T.CylinderGeometry(1.5, 2.2, 22, 10, 1, true);
  const mirageRingGeo = new T.RingGeometry(2.8, 3.9, 18);
  const mirageColMat = new T.MeshBasicMaterial({
    color: 0xa855f7,
    transparent: true,
    opacity: 0.38,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    depthWrite: false,
  });
  const mirageRingMat = new T.MeshBasicMaterial({
    color: 0xd8b4fe,
    transparent: true,
    opacity: 0.62,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    depthWrite: false,
  });

  const boulderGeo = new T.IcosahedronGeometry(2.05, 1);
  const boulderMat = new T.MeshLambertMaterial({ color: 0x4b5563 });
  const warnRingGeo = new T.RingGeometry(2.9, 3.85, 22);
  const warnRingMat = new T.MeshBasicMaterial({
    color: 0xff3b30,
    transparent: true,
    opacity: 0.82,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    depthWrite: false,
  });

  // Storm Wall cylinder centered around the car when stormActive
  const stormGeo = new T.CylinderGeometry(1, 1, 28, 28, 1, true);
  const stormMat = new T.MeshBasicMaterial({
    color: 0xe11d48,
    transparent: true,
    opacity: 0.0,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    depthWrite: false,
  });
  const stormMesh = new T.Mesh(stormGeo, stormMat);
  stormMesh.visible = false;
  stormMesh.renderOrder = 5;
  root.add(stormMesh);

  // ── Pre-allocated pools ──
  const crystalPool = [];
  for (let i = 0; i < maxCrystals; i++) {
    const g = new T.Group();
    const core = new T.Mesh(crystalGeo, crystalMat);
    core.position.y = 2.0;
    const halo = new T.Mesh(crystalHaloGeo, crystalHaloMat);
    halo.rotation.x = Math.PI * 0.5;
    halo.position.y = 0.7;
    g.add(core);
    g.add(halo);
    g.visible = false;
    root.add(g);
    crystalPool.push({ g, core, halo, baseY: 0 });
  }

  const ringPool = [];
  for (let i = 0; i < maxRings; i++) {
    const mesh = new T.Mesh(ringGeo, ringMat);
    mesh.visible = false;
    root.add(mesh);
    ringPool.push({ mesh, baseY: 0 });
  }

  const portalPool = [];
  for (let i = 0; i < maxPortals; i++) {
    const g = new T.Group();
    const torus = new T.Mesh(portalTorusGeo, portalTorusMat);
    const disc = new T.Mesh(portalDiscGeo, portalDiscMat);
    g.add(torus);
    g.add(disc);
    g.visible = false;
    root.add(g);
    portalPool.push({ g, torus, disc, baseY: 0 });
  }

  const miragePool = [];
  for (let i = 0; i < maxMirages; i++) {
    const g = new T.Group();
    const col = new T.Mesh(mirageColGeo, mirageColMat);
    col.position.y = 11.0;
    const ring = new T.Mesh(mirageRingGeo, mirageRingMat);
    ring.rotation.x = -Math.PI * 0.5;
    ring.position.y = 0.32;
    g.add(col);
    g.add(ring);
    g.visible = false;
    root.add(g);
    miragePool.push({ g, col, ring, baseY: 0 });
  }

  const boulderPool = [];
  for (let i = 0; i < maxBoulders; i++) {
    const rock = new T.Mesh(boulderGeo, boulderMat);
    rock.visible = false;
    const warn = new T.Mesh(warnRingGeo, warnRingMat);
    warn.rotation.x = -Math.PI * 0.5;
    warn.visible = false;
    root.add(rock);
    root.add(warn);
    boulderPool.push({ rock, warn });
  }

  function hideAll() {
    for (let i = 0; i < crystalPool.length; i++) crystalPool[i].g.visible = false;
    for (let i = 0; i < ringPool.length; i++) ringPool[i].mesh.visible = false;
    for (let i = 0; i < portalPool.length; i++) portalPool[i].g.visible = false;
    for (let i = 0; i < miragePool.length; i++) miragePool[i].g.visible = false;
    for (let i = 0; i < boulderPool.length; i++) {
      boulderPool[i].rock.visible = false;
      boulderPool[i].warn.visible = false;
    }
    stormMesh.visible = false;
  }

  function configure(stageState, hAt) {
    hideAll();
    if (!stageState || !hAt) return;

    const crystals = stageState.crystals || [];
    for (let i = 0; i < crystalPool.length; i++) {
      const slot = crystalPool[i];
      const item = crystals[i];
      if (!item) { slot.g.visible = false; continue; }
      slot.baseY = hAt(item.x, item.z);
      slot.g.position.set(item.x, slot.baseY, item.z);
      slot.g.visible = !item.collected;
    }

    const rings = stageState.speedRings || [];
    for (let i = 0; i < ringPool.length; i++) {
      const slot = ringPool[i];
      const item = rings[i];
      if (!item) { slot.mesh.visible = false; continue; }
      slot.baseY = hAt(item.x, item.z);
      slot.mesh.position.set(item.x, slot.baseY + 3.2, item.z);
      slot.mesh.material = ringMat;
      slot.mesh.visible = true;
    }

    const portals = stageState.portals || [];
    for (let i = 0; i < portalPool.length; i++) {
      const slot = portalPool[i];
      const item = portals[i];
      if (!item) { slot.g.visible = false; continue; }
      slot.baseY = hAt(item.x, item.z);
      slot.g.position.set(item.x, slot.baseY + 4.4, item.z);
      slot.g.rotation.y = item.toHeading || 0;
      slot.g.visible = !item.used;
    }

    const mirages = stageState.mirages || [];
    for (let i = 0; i < miragePool.length; i++) {
      const slot = miragePool[i];
      const item = mirages[i];
      if (!item) { slot.g.visible = false; continue; }
      slot.baseY = hAt(item.x, item.z);
      slot.g.position.set(item.x, slot.baseY, item.z);
      slot.g.visible = false; // enabled dynamically when mirageActive
    }
  }

  function update(dt, elapsedSec, stageState, carX, carZ, hAt) {
    if (!stageState) { hideAll(); return; }
    const t = elapsedSec || 0;

    // Crystals
    const crystals = stageState.crystals || [];
    for (let i = 0; i < crystalPool.length; i++) {
      const slot = crystalPool[i];
      const item = crystals[i];
      if (!item || item.collected) { slot.g.visible = false; continue; }
      slot.g.visible = true;
      slot.core.rotation.y = t * 2.2 + i * 0.9;
      slot.core.position.y = 2.0 + Math.sin(t * 3.1 + i) * 0.45;
      const hs = 0.88 + 0.16 * Math.sin(t * 4.0 + i);
      slot.halo.scale.set(hs, hs, hs);
    }

    // Speed Rings — orient softly toward player camera-friendly angle
    const rings = stageState.speedRings || [];
    for (let i = 0; i < ringPool.length; i++) {
      const slot = ringPool[i];
      const item = rings[i];
      if (!item) { slot.mesh.visible = false; continue; }
      slot.mesh.visible = true;
      slot.mesh.material = item.cooldown > 0 ? ringCooldownMat : ringMat;
      const s = item.cooldown > 0 ? 0.94 : 1.0 + 0.06 * Math.sin(t * 5.0 + i);
      slot.mesh.scale.set(s, s, s);
      const dx = carX - item.x;
      const dz = carZ - item.z;
      if (dx * dx + dz * dz < 190 * 190) {
        slot.mesh.rotation.y = Math.atan2(dx, dz);
      }
    }

    // Warp Portals
    const portals = stageState.portals || [];
    for (let i = 0; i < portalPool.length; i++) {
      const slot = portalPool[i];
      const item = portals[i];
      if (!item || item.used) { slot.g.visible = false; continue; }
      slot.g.visible = true;
      slot.torus.rotation.z = t * 1.9 + i;
      const ps = 0.96 + 0.07 * Math.sin(t * 3.8 + i);
      slot.g.scale.set(ps, ps, 1);
      const dx = carX - item.x;
      const dz = carZ - item.z;
      if (dx * dx + dz * dz < 220 * 220) {
        slot.g.rotation.y = Math.atan2(dx, dz);
      }
    }

    // Mirage Decoys
    const mirageOn = Boolean(stageState.modifiers && stageState.modifiers.mirageActive);
    const mirages = stageState.mirages || [];
    for (let i = 0; i < miragePool.length; i++) {
      const slot = miragePool[i];
      const item = mirages[i];
      if (!item || item.hit || !mirageOn) { slot.g.visible = false; continue; }
      slot.g.visible = true;
      const flicker = 0.85 + 0.15 * Math.sin(t * 9.5 + i * 2.1);
      slot.col.scale.set(flicker, 1, flicker);
      const rs = 0.9 + 0.25 * ((t * 1.3 + i * 0.4) % 1);
      slot.ring.scale.set(rs, rs, 1);
    }

    // Falling Sky Boulders
    const activeBoulders = stageState.activeBoulders || [];
    for (let i = 0; i < boulderPool.length; i++) {
      const slot = boulderPool[i];
      const b = activeBoulders[i];
      if (!b) {
        slot.rock.visible = false;
        slot.warn.visible = false;
        continue;
      }
      const gy = hAt ? hAt(b.x, b.z) : 0;
      const frac = Math.min(1, b.t / Math.max(0.01, b.fallSec));
      const fallY = gy + (1 - frac * frac) * b.startY + 1.4;
      slot.rock.visible = true;
      slot.rock.position.set(b.x, fallY, b.z);
      slot.rock.rotation.x += (dt || 0.016) * (b.t < b.fallSec ? 3.2 : 0.0);
      slot.rock.rotation.z += (dt || 0.016) * (b.t < b.fallSec ? 2.4 : 0.0);

      if (b.t < b.fallSec) {
        slot.warn.visible = true;
        slot.warn.position.set(b.x, gy + 0.35, b.z);
        const ws = 0.55 + frac * 0.72;
        slot.warn.scale.set(ws, ws, 1);
      } else {
        slot.warn.visible = false;
      }
    }

    // Chasing Storm Wall
    const stormActive = Boolean(stageState.modifiers && stageState.modifiers.stormActive);
    if (stormActive) {
      const gap = Math.max(0, stageState.stormPlayerDist - stageState.stormPathDist);
      const radius = Math.max(9.5, Math.min(68, 8.5 + gap * 1.1));
      const gy = hAt ? hAt(carX, carZ) : 0;
      stormMesh.visible = true;
      stormMesh.position.set(carX, gy + 10.5, carZ);
      stormMesh.scale.set(radius, 1, radius);
      const pulse = 0.5 + 0.5 * Math.sin(t * 6.0);
      stormMat.opacity = stageState.stormTouching ? (0.34 + 0.14 * pulse) : Math.max(0.06, 0.24 - gap * 0.003);
      stormMat.color.setHex(stageState.stormTouching ? 0xff2244 : 0xbe123c);
    } else {
      stormMesh.visible = false;
    }
  }

  function setVisible(visible) {
    root.visible = Boolean(visible);
  }

  return {
    root,
    configure,
    update,
    hideAll,
    setVisible,
  };
}
