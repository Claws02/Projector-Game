// One Euro filter (Casiez, Roussel & Vogel, CHI 2012): an adaptive low-pass
// filter for noisy interactive signals. The cutoff rises with speed, so it is
// rock-steady when you hold still and still snappy when you move fast.
//
//   minCutoff  Hz, smoothing at rest (lower = steadier, more lag when slow)
//   beta       how quickly the cutoff opens up with speed (higher = less lag)
//   dCutoff    Hz, smoothing of the speed estimate itself

const alpha = (cutoff, dt) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));

export class OneEuro {
  constructor({ minCutoff = 1.0, beta = 12.0, dCutoff = 1.0 } = {}) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.reset();
  }

  reset() {
    this.x = null;   // filtered value
    this.dx = 0;     // filtered derivative (units per second)
    this.raw = null; // previous raw sample
    this.t = null;
  }

  // Feeds sample x taken at time t (seconds). Returns the filtered value.
  filter(x, t) {
    if (this.x === null || this.t === null || t <= this.t) {
      if (this.x === null) this.x = x;
      this.raw = x;
      this.t = t;
      return this.x;
    }
    const dt = t - this.t;
    this.t = t;
    // Derivative from raw samples (not the lagging filtered value), so it's an
    // unbiased speed estimate for prediction.
    const rawDx = (x - this.raw) / dt;
    this.raw = x;
    this.dx += alpha(this.dCutoff, dt) * (rawDx - this.dx);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx);
    this.x += alpha(cutoff, dt) * (x - this.x);
    return this.x;
  }

  // Filtered value extrapolated to time t using the smoothed derivative.
  // Used to render between camera frames (latency compensation); capped so a
  // stale track never flies off.
  predict(t, maxLead = 0.1) {
    if (this.x === null) return 0;
    const lead = Math.min(maxLead, Math.max(0, t - this.t));
    return this.x + this.dx * lead;
  }
}

// A 2D point filter: one OneEuro per axis.
export class OneEuro2 {
  constructor(opts) {
    this.fx = new OneEuro(opts);
    this.fy = new OneEuro(opts);
  }

  filter(x, y, t) {
    return [this.fx.filter(x, t), this.fy.filter(y, t)];
  }

  predict(t, maxLead) {
    return [this.fx.predict(t, maxLead), this.fy.predict(t, maxLead)];
  }

  get velocity() {
    return [this.fx.dx, this.fy.dx];
  }
}

// Picture heights per second no hand reaches (a fast punch is about 3).
const TELEPORT = 5;

// Constant-velocity Kalman filter for a 2D point, with a damped look-ahead.
// This is what the tracks use: at 70 ms of camera + model delay it leaves about
// 40% less error on a moving hand than the One Euro version above, whose slow
// speed estimate (dCutoff 1 Hz) made its prediction no better than none. The
// comparison is `npm run bench:tracking`; the numbers are in docs/PROOFS.md.
//
//   accel   process noise while moving: how hard people change speed. Noise misses
//           left and right by turns, movement keeps missing the same way; so while
//           the last few misses cancel out it drops to `still`, and a hand held
//           steady doesn't shiver.
//   wake    how big a one-sided miss (camera units) counts as movement
//   noise   landmark noise variance (camera units squared)
//   damp    s; hands stop, so the look-ahead tapers off instead of running on
export class Kalman2 {
  constructor({ accel = 40, still = 0.005, noise = 1e-5, damp = 0.1, wake = 0.04 } = {}) {
    Object.assign(this, { accel, still, noise, damp, wake });
    this.mx = 0; this.my = 0; // running sum of recent misses
    this.stir = 0; // 0 still .. 1 moving
    this.t = null;
    this.x = 0; this.y = 0; this.vx = 0; this.vy = 0;
    this.a = 1e-4; this.b = 0; this.c = 1; // covariance [[a, b], [b, c]]
  }

  filter(x, y, t) {
    if (this.t === null || t - this.t > 0.6) { // first sample, or too old to trust the speed
      Object.assign(this, { x, y, vx: 0, vy: 0, mx: 0, my: 0, a: 1e-4, b: 0, c: 1, t });
      return [x, y];
    }
    const dt = t - this.t;
    if (dt <= 0) return [this.x, this.y];
    this.t = t;
    if (Math.hypot(x - this.x, y - this.y) > Math.max(0.1, TELEPORT * dt)) { // the model changed its mind: jump, don't fling
      Object.assign(this, { x, y, vx: 0, vy: 0, mx: 0, my: 0, a: 1e-4, b: 0, c: 1 });
      this.t = t;
      return [x, y];
    }
    const ex = x - (this.x + this.vx * dt);
    const ey = y - (this.y + this.vy * dt);
    this.mx = this.mx * 0.6 + ex;
    this.my = this.my * 0.6 + ey;
    const surprise = Math.hypot(this.mx, this.my) / this.wake;
    this.stir = Math.max(this.stir * 0.8, Math.min(1, surprise * surprise));
    const q = this.still + (this.accel - this.still) * this.stir * this.stir;
    const a = this.a + 2 * dt * this.b + dt * dt * this.c + (q * dt ** 3) / 3;
    const b = this.b + dt * this.c + (q * dt * dt) / 2;
    const c = this.c + q * dt;
    const s = a + this.noise;
    const k0 = a / s;
    const k1 = b / s;
    this.x += this.vx * dt + k0 * ex;
    this.y += this.vy * dt + k0 * ey;
    this.vx += k1 * ex;
    this.vy += k1 * ey;
    this.a = (1 - k0) * a;
    this.b = (1 - k0) * b;
    this.c = c - k1 * b;
    return [this.x, this.y];
  }

  predict(t, maxLead = 0.15) {
    if (this.t === null) return [0, 0];
    const lead = Math.min(maxLead, Math.max(0, t - this.t));
    const k = this.damp * (1 - Math.exp(-lead / this.damp));
    return [this.x + this.vx * k, this.y + this.vy * k];
  }

  get velocity() {
    return [this.vx, this.vy];
  }
}
