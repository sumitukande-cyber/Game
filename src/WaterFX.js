import * as THREE from 'three';

const LIFE = 3;

export class WaterFX {
  constructor(scene, waterY = 0) {
    const isPhone = typeof navigator !== 'undefined' &&
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
    const isCompact = isPhone || (typeof navigator !== 'undefined' && ((navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4));
    const N = isCompact ? 8 : 14;
    const MAX = isCompact ? 320 : 640;
    const segs = isCompact ? 24 : 44;

    this.maxRipples = N;
    this.maxSpray = MAX;
    this.waterY = waterY; this.t = 0; this.r = 0; this.p = 0;
    this.timer = 0; this.wasIn = false; this._sprayUntil = -1;
    this._dirtyMin = MAX; this._dirtyMax = -1;
    this._o = { x: 0, z: 0 };

    // Waves: CPU-compacted live ripple slots (only iterates active ripples on GPU)
    this.ripples = Array.from({ length: N }, () => new THREE.Vector4(0, 0, -100, 0));
    this.gpuRipples = Array.from({ length: N }, () => new THREE.Vector4(0, 0, -100, 0));
    const g = new THREE.PlaneGeometry(36, 36, segs, segs).rotateX(-Math.PI / 2);
    this.waves = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uR: { value: this.gpuRipples }, uT: { value: 0 }, uCount: { value: 0 } },
      vertexShader: `
        uniform vec4 uR[${N}]; uniform float uT; uniform int uCount; varying float vH;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          float h = 0.0;
          for (int i = 0; i < ${N}; i++) {
            if (i >= uCount) break;
            float s = uR[i].w;
            float age = uT - uR[i].z;
            float d = distance(w.xz, uR[i].xy);
            float x = d - age * 4.0;
            h += s * exp(-x*x*1.5) * cos(x*4.0)
                 * (1.0 - age/${LIFE}.0) / (1.0 + d*0.25);
          }
          vH = h; w.y += h;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: `
        varying float vH;
        void main() {
          float foam = smoothstep(0.05, 0.3, vH);
          vec3 c = mix(vec3(0.05,0.12,0.14), vec3(0.85,0.92,0.95), foam);
          gl_FragColor = vec4(c, clamp(abs(vH)*3.0, 0.0, 0.8));
        }`
    }));
    this.waves.frustumCulled = false;
    this.waves.renderOrder = 2;
    this.waves.visible = false;
    scene.add(this.waves);

    // Spray droplets: 100% GPU-integrated ballistic motion (CPU writes birth attributes once on emit)
    this.pos = new Float32Array(MAX * 3);
    this.vel = new Float32Array(MAX * 3);
    this.birth = new Float32Array(MAX * 2); // [birthTime, maxLife]
    for (let i = 0; i < MAX; i++) {
      this.birth[i * 2] = -1000;
      this.birth[i * 2 + 1] = 0;
    }
    const pg = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(this.pos, 3);
    const velAttr = new THREE.BufferAttribute(this.vel, 3);
    const birthAttr = new THREE.BufferAttribute(this.birth, 2);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    velAttr.setUsage(THREE.DynamicDrawUsage);
    birthAttr.setUsage(THREE.DynamicDrawUsage);
    pg.setAttribute('position', posAttr);
    pg.setAttribute('aVel', velAttr);
    pg.setAttribute('aBirth', birthAttr);
    this.sprayMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uWaterY: { value: waterY },
      },
      vertexShader: `
        attribute vec3 aVel;
        attribute vec2 aBirth;
        uniform float uTime;
        uniform float uWaterY;
        varying float vL;
        void main() {
          float age = uTime - aBirth.x;
          float rem = aBirth.y - age;
          vec3 p = position + aVel * age + vec3(0.0, -4.9 * age * age, 0.0);
          float alive = (age >= 0.0 && rem > 0.0 && p.y >= uWaterY) ? 1.0 : 0.0;
          vL = alive * rem;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = alive > 0.5 ? clamp(180.0 / max(-mv.z, 0.1), 2.0, 40.0) : 0.0;
          gl_Position = alive > 0.5 ? (projectionMatrix * mv) : vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: `
        varying float vL;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (vL <= 0.0 || d > 0.5) discard;
          gl_FragColor = vec4(0.9, 0.95, 1.0, (0.5-d) * min(vL, 1.0) * 1.4);
        }`
    });
    this.spray = new THREE.Points(pg, this.sprayMat);
    this.spray.frustumCulled = false;
    this.spray.renderOrder = 3;
    this.spray.visible = false;
    scene.add(this.spray);
  }

  reset() {
    for (let i = 0; i < this.maxRipples; i++) this.ripples[i].set(0, 0, -100, 0);
    for (let i = 0; i < this.maxSpray; i++) {
      this.birth[i * 2] = -1000;
      this.birth[i * 2 + 1] = 0;
    }
    this.timer = 0;
    this.wasIn = false;
    this._sprayUntil = -1;
    this._dirtyMin = this.maxSpray;
    this._dirtyMax = -1;
    this.waves.visible = false;
    this.spray.visible = false;
    const birthAttr = this.spray.geometry.attributes.aBirth;
    birthAttr.updateRange.offset = 0;
    birthAttr.updateRange.count = this.maxSpray * 2;
    birthAttr.needsUpdate = true;
  }

  ripple(x, z, strength) {
    this.ripples[this.r++ % this.maxRipples].set(x, z, this.t, strength);
  }

  emit(o, dx, dz, out, up) {
    const i = this.p++ % this.maxSpray, k = i * 3, b = i * 2;
    const life = 0.6 + Math.random() * 0.8;
    this.pos[k]     = o.x + Math.random() - 0.5;
    this.pos[k + 1] = this.waterY + 0.1;
    this.pos[k + 2] = o.z + Math.random() - 0.5;
    this.vel[k]     = dx * out + (Math.random() - 0.5) * 2;
    this.vel[k + 1] = up * (0.5 + Math.random());
    this.vel[k + 2] = dz * out + (Math.random() - 0.5) * 2;
    this.birth[b]     = this.t;
    this.birth[b + 1] = life;
    if (this.t + life > this._sprayUntil) this._sprayUntil = this.t + life;
    if (i < this._dirtyMin) this._dirtyMin = i;
    if (i > this._dirtyMax) this._dirtyMax = i;
  }

  // car: Object3D, velocity: Vector3 (m/s), inWater: boolean
  update(dt, car, velocity, inWater) {
    this.t += dt; this.timer += dt;

    const c = car.position;
    const speed = Math.hypot(velocity.x, velocity.z);
    const fx = speed > 0.1 ? velocity.x / speed : 0;
    const fz = speed > 0.1 ? velocity.z / speed : 1;

    // Big burst on forceful entry
    if (inWater && !this.wasIn && speed > 4) {
      const force = Math.min(speed / 15, 1.5);
      this.ripple(c.x, c.z, 0.8 * force);
      const burstCount = Math.min(this.maxSpray, Math.round((this.maxSpray / 3) * force));
      for (let n = 0; n < burstCount; n++) {
        const a = Math.random() * Math.PI * 2;
        this.emit(c, Math.cos(a) + fx, Math.sin(a) + fz, 4 * force, 7 * force);
      }
    }
    this.wasIn = inWater;

    // Bow spray to both sides, plus spreading V-wake waves
    if (inWater && speed > 1) {
      const o = this._o;
      const sprayCount = Math.min(speed, 14);
      for (let n = 0; n < sprayCount; n++) {
        const s = n % 2 ? 1 : -1;
        o.x = c.x + fx * 1.2 - fz * s;
        o.z = c.z + fz * 1.2 + fx * s;
        this.emit(o, -fz * s, fx * s, speed * 0.3, speed * 0.2);
      }
      const wakeInterval = speed > 8 ? 0.068 : 0.1;
      if (this.timer > wakeInterval) {
        this.timer = 0;
        this.ripple(c.x + fx, c.z + fz, Math.min(speed * 0.025, 0.35));
      }
    }

    let activeRipples = 0;
    for (let i = 0; i < this.maxRipples; i++) {
      const rp = this.ripples[i];
      if (rp.w > 0.001) {
        const age = this.t - rp.z;
        if (age >= 0 && age <= LIFE) {
          this.gpuRipples[activeRipples++].copy(rp);
        }
      }
    }
    this.waves.visible = activeRipples > 0;
    if (activeRipples > 0) {
      this.waves.material.uniforms.uT.value = this.t;
      this.waves.material.uniforms.uCount.value = activeRipples;
      this.waves.position.set(c.x, this.waterY + 0.03, c.z);
    }

    // Upload only newly emitted droplet slices; GPU integrates all active spray every frame
    if (this._dirtyMax >= this._dirtyMin) {
      const start = this._dirtyMin;
      const count = this._dirtyMax - start + 1;
      const posAttr = this.spray.geometry.attributes.position;
      const velAttr = this.spray.geometry.attributes.aVel;
      const birthAttr = this.spray.geometry.attributes.aBirth;
      posAttr.updateRange.offset = start * 3;
      posAttr.updateRange.count = count * 3;
      velAttr.updateRange.offset = start * 3;
      velAttr.updateRange.count = count * 3;
      birthAttr.updateRange.offset = start * 2;
      birthAttr.updateRange.count = count * 2;
      posAttr.needsUpdate = true;
      velAttr.needsUpdate = true;
      birthAttr.needsUpdate = true;
      this._dirtyMin = this.maxSpray;
      this._dirtyMax = -1;
    }

    const alive = this.t <= this._sprayUntil;
    this.spray.visible = alive;
    if (alive) {
      this.sprayMat.uniforms.uTime.value = this.t;
      this.sprayMat.uniforms.uWaterY.value = this.waterY;
    }
  }
}
