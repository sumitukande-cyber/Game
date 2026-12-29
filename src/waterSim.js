/**
 * Pure JavaScript port of the Kotlin WaterSim + Spray river-crossing simulation.
 * Zero Three.js dependencies so it runs identically in Node tests and WebGL frames.
 *
 * Axes:
 * - x, z = horizontal world plane (cell = 0.125m across 160x96 => 20m x 12m high-res sim window)
 * - y = vertical height above still water surface (y = 0 relative to map waterLevel)
 */

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export class WaterSim {
  constructor({
    nx = 160,
    nz = 96,
    cell = 0.125,
    originX = -10,
    originZ = -6,
    waveSpeed = 1.7,
    step = 1 / 60,
  } = {}) {
    this.nx = nx;
    this.nz = nz;
    this.cell = cell;
    this.spanX = (nx - 1) * cell;
    this.spanZ = (nz - 1) * cell;
    this.originX = originX;
    this.originZ = originZ;
    this.waveSpeed = waveSpeed;
    this.step = step;

    const total = nx * nz;
    this.height = new Float32Array(total);
    this.previous = new Float32Array(total);
    this.next = new Float32Array(total);
    this.foam = new Float32Array(total);
    this.pending = 0;
    this.isActive = false;
  }

  /**
   * Slides the 20m x 12m high-resolution wave grid by integer cell increments so it
   * stays centered over whichever river crossing, stream, or lake the car is entering
   * without reallocating buffers or discarding surviving wave ripples.
   */
  recenter(targetX, targetZ) {
    const cx = this.originX + this.spanX * 0.5;
    const cz = this.originZ + this.spanZ * 0.5;
    const dx = targetX - cx;
    const dz = targetZ - cz;
    if (Math.abs(dx) < 2.25 && Math.abs(dz) < 1.5) return false;

    const shiftI = Math.round(dx / this.cell);
    const shiftJ = Math.round(dz / this.cell);
    if (shiftI === 0 && shiftJ === 0) return false;

    this.originX += shiftI * this.cell;
    this.originZ += shiftJ * this.cell;

    const nx = this.nx;
    const nz = this.nz;
    if (Math.abs(shiftI) >= nx || Math.abs(shiftJ) >= nz) {
      this.height.fill(0);
      this.previous.fill(0);
      this.next.fill(0);
      this.foam.fill(0);
      this.isActive = false;
      return true;
    }

    const h = this.height;
    const p = this.previous;
    const f = this.foam;

    const jStart = shiftJ >= 0 ? 0 : nz - 1;
    const jEnd = shiftJ >= 0 ? nz : -1;
    const jStep = shiftJ >= 0 ? 1 : -1;
    const iStart = shiftI >= 0 ? 0 : nx - 1;
    const iEnd = shiftI >= 0 ? nx : -1;
    const iStep = shiftI >= 0 ? 1 : -1;

    for (let j = jStart; j !== jEnd; j += jStep) {
      const sj = j + shiftJ;
      const rowOff = j * nx;
      const sRowOff = sj * nx;
      const jValid = sj > 0 && sj < nz - 1 && j > 0 && j < nz - 1;
      for (let i = iStart; i !== iEnd; i += iStep) {
        const si = i + shiftI;
        const dst = rowOff + i;
        if (jValid && si > 0 && si < nx - 1 && i > 0 && i < nx - 1) {
          const src = sRowOff + si;
          h[dst] = h[src];
          p[dst] = p[src];
          f[dst] = f[src];
        } else {
          h[dst] = 0;
          p[dst] = 0;
          f[dst] = 0;
        }
      }
    }
    return true;
  }

  /** Call once per frame. A fixed time step keeps the waves stable at any frame rate. */
  update(dt) {
    if (!this.isActive) return;
    this.pending = Math.min(this.pending + Math.max(0, dt), 0.1);
    while (this.pending >= this.step) {
      this._waveStep();
      this.pending -= this.step;
    }
  }

  _waveStep() {
    const nx = this.nx;
    const nz = this.nz;
    const height = this.height;
    const previous = this.previous;
    const next = this.next;
    const foam = this.foam;
    const ratio = (this.waveSpeed * this.step) / this.cell;
    const k = Math.min(0.45, ratio * ratio); // must stay below 0.5 for CFL stability

    let maxEnergy = 0;
    for (let j = 1; j < nz - 1; j++) {
      const row = j * nx;
      for (let i = 1; i < nx - 1; i++) {
        const c = row + i;
        const hc = height[c];
        const lap = height[c - 1] + height[c + 1] + height[c - nx] + height[c + nx] - 4 * hc;
        const nh = clamp(hc + (hc - previous[c]) * 0.985 + k * lap, -0.2, 0.28);
        next[c] = nh;
        const nf = foam[c] * 0.97;
        foam[c] = nf;
        const e = Math.abs(nh) + nf;
        if (e > maxEnergy) maxEnergy = e;
      }
    }

    const old = this.previous;
    this.previous = this.height;
    this.height = next;
    this.next = old;

    if (maxEnergy < 0.0012) {
      this.height.fill(0);
      this.previous.fill(0);
      this.foam.fill(0);
      this.isActive = false;
    }
  }

  /** A wheel at (x,z) pushes water down under it and piles it up in front (dirX,dirZ). */
  disturb(x, z, dirX, dirZ, speed, depth, dt) {
    const power = speed * Math.min(Math.max(0, depth) / 0.4, 1) * dt;
    if (power <= 0.0001) return;
    this._splat(x, z, -1.1 * power, 0.3, this.height, -0.2, 0.28);
    this._splat(x + dirX * 0.38, z + dirZ * 0.38, 0.65 * power, 0.28, this.height, -0.2, 0.28);
    this._splat(x, z, 2.5 * power, 0.35, this.foam, 0, 1.6);
    this.isActive = true;
  }

  _splat(x, z, amount, radius, target, minVal, maxVal) {
    const cell = this.cell;
    const ox = this.originX;
    const oz = this.originZ;
    const nx = this.nx;
    const nz = this.nz;
    const ci = Math.round((x - ox) / cell);
    const cj = Math.round((z - oz) / cell);
    const r = Math.ceil((radius * 2) / cell);
    const j0 = Math.max(1, cj - r);
    const j1 = Math.min(nz - 2, cj + r);
    const i0 = Math.max(1, ci - r);
    const i1 = Math.min(nx - 2, ci + r);
    if (j0 > j1 || i0 > i1) return;

    const invR2 = 1 / (radius * radius);
    for (let j = j0; j <= j1; j++) {
      const dz = oz + j * cell - z;
      const dz2 = dz * dz;
      const row = j * nx;
      for (let i = i0; i <= i1; i++) {
        const dx = ox + i * cell - x;
        const idx = row + i;
        target[idx] = clamp(target[idx] + amount * Math.exp(-(dx * dx + dz2) * invR2), minVal, maxVal);
      }
    }
  }

  /** Water surface height displacement at any world point (x, z); 0 outside active grid. */
  surface(x, z) {
    const cell = this.cell;
    const fx = (x - this.originX) / cell;
    const fz = (z - this.originZ) / cell;
    if (fx < 0 || fz < 0 || fx > this.nx - 1 || fz > this.nz - 1) return 0;

    const cfx = Math.min(fx, this.nx - 1.001);
    const cfz = Math.min(fz, this.nz - 1.001);
    const i = cfx | 0;
    const j = cfz | 0;
    const a = cfx - i;
    const b = cfz - j;
    const nx = this.nx;
    const h = this.height;
    const c00 = h[j * nx + i];
    const c10 = h[j * nx + i + 1];
    const c01 = h[(j + 1) * nx + i];
    const c11 = h[(j + 1) * nx + i + 1];
    return (c00 * (1 - a) + c10 * a) * (1 - b) + (c01 * (1 - a) + c11 * a) * b;
  }

  /**
   * Packs live wave height, foam, and wave slope gradients into a 160x96 RGBA Uint8Array
   * for single-lookup WebGL vertex + normal + foam evaluation.
   */
  packToRGBA(outBytes) {
    const nx = this.nx;
    const nz = this.nz;
    const h = this.height;
    const f = this.foam;
    const inv2Cell = 1 / (2 * this.cell);
    for (let j = 0; j < nz; j++) {
      const jm = j > 0 ? j - 1 : 0;
      const jp = j < nz - 1 ? j + 1 : nz - 1;
      const row = j * nx;
      for (let i = 0; i < nx; i++) {
        const c = row + i;
        const im = i > 0 ? i - 1 : 0;
        const ip = i < nx - 1 ? i + 1 : nx - 1;
        const hc = h[c];
        const fc = f[c];
        const dHdx = (h[row + ip] - h[row + im]) * inv2Cell;
        const dHdz = (h[jp * nx + i] - h[jm * nx + i]) * inv2Cell;
        const o = c * 4;
        outBytes[o] = Math.round(clamp((hc + 0.2) / 0.48, 0, 1) * 255);
        outBytes[o + 1] = Math.round(clamp(fc / 1.4, 0, 1) * 255);
        outBytes[o + 2] = Math.round(clamp((dHdx / 1.2) * 0.5 + 0.5, 0, 1) * 255);
        outBytes[o + 3] = Math.round(clamp((dHdz / 1.2) * 0.5 + 0.5, 0, 1) * 255);
      }
    }
  }
}

/** Spray droplets: thrown by a wheel, then only gravity and air drag act on them. */
export class Spray {
  constructor(max = 1500) {
    this.max = max;
    this.position = new Float32Array(max * 3);
    this.velocity = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.cursor = 0;
    this.activeCount = 0;
    this._seed = 1337;
  }

  _rand() {
    this._seed = (this._seed * 1664525 + 1013904223) >>> 0;
    return this._seed / 4294967296;
  }

  emit(count, x, y, z, vx, vz, side, speed) {
    const nCount = count | 0;
    if (nCount <= 0) return;
    const invSpd = 1 / Math.max(speed, 0.1);
    const upScale = Math.min(speed / 3.5, 1.3);
    for (let k = 0; k < nCount; k++) {
      const idx = this.cursor;
      const p = idx * 3;
      this.cursor = (this.cursor + 1) % this.max;

      this.position[p] = x + this._rand() * 0.25;
      this.position[p + 1] = y;
      this.position[p + 2] = z + (this._rand() - 0.5) * 0.2;

      const forward = 0.45 + this._rand() * 0.55;
      const out = side * this._rand() * speed * 0.6;
      this.velocity[p] = vx * forward - vz * invSpd * out;
      this.velocity[p + 1] = (0.6 + this._rand() * 2.2) * upScale;
      this.velocity[p + 2] = vz * forward + vx * invSpd * out;
      this.life[idx] = 1.2;
    }
    this.activeCount = this.max;
  }

  update(dt, surfaceY = 0) {
    const drag = Math.max(0, 1 - 0.5 * dt);
    const max = this.max;
    const pos = this.position;
    const vel = this.velocity;
    const life = this.life;
    let alive = 0;

    for (let n = 0; n < max; n++) {
      const lf = life[n];
      if (lf <= 0) continue;
      const p = n * 3;
      vel[p + 1] -= 9.81 * dt;
      vel[p] *= drag;
      vel[p + 1] *= drag;
      vel[p + 2] *= drag;
      pos[p] += vel[p] * dt;
      pos[p + 1] += vel[p + 1] * dt;
      pos[p + 2] += vel[p + 2] * dt;

      const nextLife = lf - dt;
      if (nextLife <= 0 || (pos[p + 1] < surfaceY && vel[p + 1] < 0)) {
        life[n] = 0;
      } else {
        life[n] = nextLife;
        alive++;
      }
    }
    this.activeCount = alive;
  }

  isAlive(n) {
    return this.life[n] > 0;
  }
}
