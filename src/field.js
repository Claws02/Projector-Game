// The shadow field: every player's shadow on one grid laid over the wall.
//
// Everything that needs to know where the shadows are reads this: collisions,
// the light that bends around them, the smoke they stir, and the drawing itself.
// World units: x in [0, aspect], y in [0, 1].
//
// Each render frame, for each player:
//   1. warp      The camera picture is 50-100 ms old. The tracks know where each
//                joint was in that picture and where it should be now, so the bones
//                carry the shadow forward: the body as one soft piece, the arms as
//                their own piece on top (they are what moves fast).
//   2. resample  camera space -> wall grid (through the inverse homography)
//   3. distance  a signed distance to the shadow's edge on a half-size grid:
//                exact touch tests, contact normals and soft light, all from one map
//
// Channel 2 holds shadows that aren't live people: echoes and the demo player.

import { applyH } from './mapping.js';
import { costumeBounds, costumeDistance } from './game/costumes.js';

const CELLS = 32000;      // grid cells for the whole wall, any shape of screen
const WARP_STEP = 4;      // displacement is computed every N cells, then interpolated
const FAR = 0.4;          // distances are capped here (world units)
const SMOOTH_TAU = 0.012; // s, just enough blending to hide model flicker

// [from, to, thickness (share of body height), arm?]: pose landmark pairs that
// carry the shadow. 'S' = middle of the shoulders, 'H' = middle of the hips.
const BONES = [
  [11, 13, 0.04, 1], [13, 15, 0.034, 1], [15, 19, 0.034, 1],
  [12, 14, 0.04, 1], [14, 16, 0.034, 1], [16, 20, 0.034, 1],
  ['S', 'H', 0.09], [11, 12, 0.055], ['S', 0, 0.06],
  [23, 25, 0.06], [25, 27, 0.045], [24, 26, 0.06], [26, 28, 0.045],
];

const mid = (a, b) => (a && b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : null);
function joint(lms, k) {
  if (k === 'S') return mid(lms[11], lms[12]);
  if (k === 'H') return mid(lms[23], lms[24]);
  return lms[k];
}

export class ShadowField {
  constructor({ warp = true, cells = CELLS } = {}) {
    this.warp = warp;
    this.cells = cells;
    this.aspect = 0;
    this.bones = [];
    this.live = [false, false, false];
    this.resize(1);
  }

  resize(aspect) {
    if (Math.abs(aspect - this.aspect) < 1e-6) return;
    this.aspect = aspect;
    this.h = 2 * Math.round(Math.sqrt(this.cells / aspect) / 2);
    this.w = 2 * Math.round((this.h * aspect) / 2);
    const n = this.w * this.h;
    this.chan = [0, 1, 2].map(() => new Float32Array(n));
    this.rgba = new Uint8Array(n * 4);
    // half-size distance grid
    this.dw = this.w / 2;
    this.dh = this.h / 2;
    this.cell = 1 / this.dh; // world size of one distance cell
    const m = this.dw * this.dh;
    this.dist = [0, 1, 2].map(() => new Float32Array(m).fill(FAR));
    this.near = new Float32Array(m).fill(FAR); // closest of the three
    this.near8 = new Uint8Array(m);
    this.live = [false, false, false];
  }

  // slots: from PlayerTracks.update(). H: camera -> wall (normalized), invH its inverse.
  // extra: signed distance map for channel 2 (same size as dist), or null.
  // stand: a distance map to show as player 1 when nobody is there (the demo shadow).
  update({ slots = [], H, invH, dt = 1 / 60, extra = null, stand = null }) {
    this.bones.length = 0;
    const keep = Math.exp(-dt / SMOOTH_TAU);
    for (let p = 0; p < 2; p++) {
      const det = slots[p]?.det;
      const src = det && (det.alpha ?? 1) >= 0.5 ? det.shape ?? det.mask : null;
      if (!src) {
        if (p === 0 && stand) this.#fromMap(0, stand);
        else if (this.live[p]) {
          this.chan[p].fill(0);
          this.dist[p].fill(FAR);
          this.live[p] = false;
        }
        continue;
      }
      const bones = this.#playerBones(p, det, H, dt);
      this.#resample(p, src, bones, invH, this.live[p] ? keep : 0);
      this.live[p] = true;
      this.#distance(p);
    }
    this.#fromMap(2, extra);
    this.#combine();
  }

  // Bones on the wall: where they are now, where the picture shows them, and speed.
  #playerBones(p, det, H, dt) {
    const out = [];
    const { aspect } = this;
    const lms = det.landmarks;
    const base = det.base ?? lms;
    this.last ??= [null, null];
    const last = this.last[p] ?? new Map();
    const next = new Map();
    const S = joint(lms, 'S');
    const Hp = joint(lms, 'H');
    let size = 0.65;
    if (S && Hp) {
      const [s0, t0] = applyH(H, S.x, S.y);
      const [s1, t1] = applyH(H, Hp.x, Hp.y);
      size = Math.max(0.3, Math.hypot((s0 - s1) * aspect, t0 - t1) / 0.29);
    }
    BONES.forEach(([i, j, thick, arm], k) => {
      const a = joint(lms, i);
      const b = joint(lms, j);
      const a0 = joint(base, i);
      const b0 = joint(base, j);
      if (!a || !b || !a0 || !b0) return;
      if ((a.visibility ?? 1) < 0.2 || (b.visibility ?? 1) < 0.2) return;
      const w = (q) => { const [s, t] = applyH(H, q.x, q.y); return [s * aspect, t]; };
      const [ax, ay] = w(a);
      const [bx, by] = w(b);
      const [px, py] = w(a0);
      const [qx, qy] = w(b0);
      const was = last.get(k);
      const inv = was && dt > 0 ? 1 / dt : 0;
      const bone = { player: p, r: thick * size, arm, ax, ay, bx, by, px, py, qx, qy, dax: ax - px, day: ay - py, dbx: bx - qx, dby: by - qy,
        vax: was ? cap((ax - was[0]) * inv) : 0, vay: was ? cap((ay - was[1]) * inv) : 0,
        vbx: was ? cap((bx - was[2]) * inv) : 0, vby: was ? cap((by - was[3]) * inv) : 0 };
      // Movements smaller than the model's own shake are left alone.
      calm(bone, 'dax', 'day');
      calm(bone, 'dbx', 'dby');
      next.set(k, [ax, ay, bx, by]);
      out.push(bone);
      this.bones.push(bone);
    });
    this.last[p] = next;
    return out;
  }

  #resample(p, src, bones, invH, keep) {
    const { w, h, aspect } = this;
    const out = this.chan[p];
    // Only the part of the wall this player can cover.
    let x0 = 0;
    let x1 = w;
    let y0 = 0;
    let y1 = h;
    if (bones.length >= 4) {
      let lx = Infinity;
      let hx = -Infinity;
      let ly = Infinity;
      let hy = -Infinity;
      for (const b of bones) {
        lx = Math.min(lx, b.ax, b.bx); hx = Math.max(hx, b.ax, b.bx);
        ly = Math.min(ly, b.ay, b.by); hy = Math.max(hy, b.ay, b.by);
      }
      const pad = 0.16;
      x0 = clampInt((lx - pad) * h, 0, w); x1 = clampInt((hx + pad) * h, 0, w);
      y0 = clampInt((ly - pad) * h, 0, h); y1 = clampInt((hy + pad * 1.6) * h, 0, h);
    }
    const arms = bones.filter((q) => q.arm);
    const body = bones.filter((q) => !q.arm);
    const warp = this.warp && body.length > 0;
    const gw = Math.floor((x1 - x0) / WARP_STEP) + 2;
    const gh = Math.floor((y1 - y0) / WARP_STEP) + 2;
    if (warp) {
      if (!this.g || this.g.length < gw * gh * 6) this.g = new Float32Array(gw * gh * 6);
      for (let j = 0, q = 0; j < gh; j++) {
        for (let i = 0; i < gw; i++, q += 6) {
          const x = (x0 + i * WARP_STEP + 0.5) / h;
          const y = (y0 + j * WARP_STEP + 0.5) / h;
          carry(body, arms, x, y, this.g, q);
        }
      }
    }
    const [a, b, c, d, e, f, g, hh, ii] = invH;
    const sd = src.data;
    const sw = src.w;
    const sh = src.h;
    const G = this.g;
    // The camera's mask at a wall point, bilinear.
    const sample = (x, y) => {
      const s = x / aspect;
      const z = g * s + hh * y + ii;
      const u = ((a * s + b * y + c) / z) * sw - 0.5;
      const v = ((d * s + e * y + f) / z) * sh - 0.5;
      if (u <= -0.5 || v <= -0.5 || u >= sw - 0.5 || v >= sh - 0.5) return 0;
      const ux = u < 0 ? 0 : u;
      const vy = v < 0 ? 0 : v;
      const u0 = ux | 0;
      const v0 = vy | 0;
      const u1 = u0 + 1 < sw ? u0 + 1 : u0;
      const r0 = v0 * sw;
      const r1 = v0 + 1 < sh ? r0 + sw : r0;
      const fu = ux - u0;
      const top = sd[r0 + u0] + (sd[r0 + u1] - sd[r0 + u0]) * fu;
      const bot = sd[r1 + u0] + (sd[r1 + u1] - sd[r1 + u0]) * fu;
      const val = top + (bot - top) * (vy - v0);
      // Where the camera's picture ends mid-wall, the shadow fades out instead of
      // being cut with a ruler (sides and top only: feet stand on the bottom edge).
      const rim = Math.min(ux, sw - 1 - ux, vy + 0) / (sw * EDGE_FADE);
      return rim < 1 ? val * Math.max(0, rim) : val;
    };
    for (let j = 0; j < h; j++) {
      const row = j * w;
      if (j < y0 || j >= y1) {
        out.fill(0, row, row + w);
        continue;
      }
      if (x0 > 0) out.fill(0, row, row + x0);
      if (x1 < w) out.fill(0, row + x1, row + w);
      const gj = (j - y0) / WARP_STEP;
      const g0 = gj | 0;
      const fy = gj - g0;
      const y = (j + 0.5) / h;
      for (let i = x0; i < x1; i++) {
        const x = (i + 0.5) / h;
        let val;
        if (!warp) val = sample(x, y);
        else {
          const gi = (i - x0) / WARP_STEP;
          const i0 = gi | 0;
          const fx = gi - i0;
          const q = (g0 * gw + i0) * 6;
          const r = q + gw * 6;
          const w00 = (1 - fx) * (1 - fy);
          const w10 = fx * (1 - fy);
          const w01 = (1 - fx) * fy;
          const w11 = fx * fy;
          const at = (n) => G[q + n] * w00 + G[q + 6 + n] * w10 + G[r + n] * w01 + G[r + 6 + n] * w11;
          const kept = at(2);
          val = kept > 0.01 ? sample(x - at(0), y - at(1)) * Math.min(1, kept) : 0;
          const armed = at(5);
          if (armed > 0.01) val = Math.max(val, sample(x - at(3), y - at(4)) * Math.min(1, armed));
        }
        out[row + i] = keep ? val + (out[row + i] - val) * keep : val;
      }
    }
  }

  // Signed distance to the 0.5 contour: + outside, - inside. The start values
  // come from the soft edge itself, so the contour is placed to sub-cell accuracy;
  // two chamfer sweeps then carry it outward and inward (error under 2-3%).
  #distance(p) {
    const { w, dw, dh, cell } = this;
    const c = this.chan[p];
    const d = this.dist[p];
    const half = (this.half ??= new Float32Array(1)).length === dw * dh ? this.half : (this.half = new Float32Array(dw * dh));
    for (let j = 0, k = 0; j < dh; j++) {
      for (let i = 0; i < dw; i++, k++) {
        const q = (2 * j) * w + 2 * i;
        half[k] = (c[q] + c[q + 1] + c[q + w] + c[q + w + 1]) * 0.25;
      }
    }
    // Only cells next to the contour get a value from the mask itself: the middle
    // of a real mask is rarely a clean 1, and must not count as an edge.
    for (let j = 0, k = 0; j < dh; j++) {
      for (let i = 0; i < dw; i++, k++) {
        const m = half[k];
        const inside = m >= 0.5;
        const edge = (i > 0 && half[k - 1] >= 0.5 !== inside) || (i < dw - 1 && half[k + 1] >= 0.5 !== inside)
          || (j > 0 && half[k - dw] >= 0.5 !== inside) || (j < dh - 1 && half[k + dw] >= 0.5 !== inside);
        d[k] = edge ? (0.5 - m) * cell : inside ? -FAR : FAR;
      }
    }
    chamfer(d, dw, dh, cell);
  }

  #fromMap(p, map) {
    const d = this.dist[p];
    const c = this.chan[p];
    if (!map) {
      if (this.live[p]) {
        c.fill(0);
        d.fill(FAR);
        this.live[p] = false;
      }
      return;
    }
    this.live[p] = true;
    d.set(map);
    // Coverage back from distance, bilinear, so the drawn edge stays smooth.
    const { w, h, dw, dh, cell } = this;
    for (let j = 0; j < h; j++) {
      const y = Math.max(0, Math.min(dh - 1.001, (j - 0.5) / 2));
      const j0 = y | 0;
      const fy = y - j0;
      const r0 = j0 * dw;
      const r1 = Math.min(dh - 1, j0 + 1) * dw;
      for (let i = 0; i < w; i++) {
        const x = Math.max(0, Math.min(dw - 1.001, (i - 0.5) / 2));
        const i0 = x | 0;
        const i1 = Math.min(dw - 1, i0 + 1);
        const fx = x - i0;
        const v = (d[r0 + i0] * (1 - fx) + d[r0 + i1] * fx) * (1 - fy) + (d[r1 + i0] * (1 - fx) + d[r1 + i1] * fx) * fy;
        const m = 0.5 - v / cell;
        c[j * w + i] = m < 0 ? 0 : m > 1 ? 1 : m;
      }
    }
  }

  // Adds a costume to what is drawn of player p's shadow, and to nothing the games
  // ask about: dist, near and chan stay as they were. Call after update().
  dress(p, shapes) {
    if (!shapes?.length || !this.live[p]) return;
    const { w, h, dw, dh, cell } = this;
    const [x0, y0, x1, y1] = costumeBounds(shapes, cell * 3);
    const i0 = Math.max(0, Math.floor(x0 / cell));
    const i1 = Math.min(dw - 1, Math.ceil(x1 / cell));
    const j0 = Math.max(0, Math.floor(y0 / cell));
    const j1 = Math.min(dh - 1, Math.ceil(y1 / cell));
    if (i1 <= i0 || j1 <= j0) return;
    const n = i1 - i0 + 1;
    if (!this.worn || this.worn.length < n * (j1 - j0 + 1)) this.worn = new Float32Array(n * (j1 - j0 + 1));
    const d = this.worn;
    d.fill(1, 0, n * (j1 - j0 + 1));
    for (const s of shapes) { // each shape only looks at the cells around it
      const one = [s];
      const [ax, ay, bx, by] = costumeBounds(one, cell * 3);
      const c0 = Math.max(i0, Math.floor(ax / cell));
      const c1 = Math.min(i1, Math.ceil(bx / cell));
      const r1 = Math.min(j1, Math.ceil(by / cell));
      for (let j = Math.max(j0, Math.floor(ay / cell)); j <= r1; j++) {
        for (let i = c0, q = (j - j0) * n + c0 - i0; i <= c1; i++, q++) {
          const v = costumeDistance(one, (i + 0.5) * cell, (j + 0.5) * cell);
          if (v < d[q]) d[q] = v;
        }
      }
    }
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const v = d[(j - j0) * n + i - i0];
        const e = Math.max(0, Math.min(255, (v + 0.1) * 510));
        const k = j * dw + i;
        if (e < this.near8[k]) this.near8[k] = e;
      }
    }
    for (let j = j0 * 2 + 1; j < Math.min(h, j1 * 2); j++) {
      const y = (j - 0.5) / 2 - j0;
      const r = (y | 0) * n;
      const fy = y - (y | 0);
      for (let i = i0 * 2 + 1; i < Math.min(w, i1 * 2); i++) {
        const x = (i - 0.5) / 2 - i0;
        const c = x | 0;
        const fx = x - c;
        const v = (d[r + c] * (1 - fx) + d[r + c + 1] * fx) * (1 - fy) + (d[r + n + c] * (1 - fx) + d[r + n + c + 1] * fx) * fy;
        const m = (0.5 - v * h) * 255;
        const q = (j * w + i) * 4 + p;
        if (m > this.rgba[q]) this.rgba[q] = m > 255 ? 255 : m;
      }
    }
  }

  // For the demo shadow: the caller has written dist[0] itself.
  setGhostMaps(extra) {
    this.live[0] = true;
    if (extra) this.dist[2].set(extra);
    else this.dist[2].fill(FAR);
  }

  #combine() {
    const [a, b, e] = this.chan;
    const out = this.rgba;
    for (let k = 0, q = 0; k < a.length; k++, q += 4) {
      out[q] = a[k] * 255;
      out[q + 1] = b[k] * 255;
      out[q + 2] = e[k] * 255;
    }
    const [d0, d1, d2] = this.dist;
    const { near, near8 } = this;
    for (let k = 0; k < near.length; k++) {
      const m = Math.min(d0[k], d1[k], d2[k]);
      near[k] = m;
      const v = (m + 0.1) * 510; // [-0.1, 0.4] -> 0..255
      near8[k] = v < 0 ? 0 : v > 255 ? 255 : v;
    }
  }

  // Distance to player p's shadow at a wall point (p = 2: echoes; p < 0: nearest of all).
  sdf(x, y, p = -1) {
    return bilinear(p < 0 ? this.near : this.dist[p], this.dw, this.dh, x * this.dh - 0.5, y * this.dh - 0.5);
  }

  // Unit vector pointing out of the shadow.
  normal(x, y, p = -1) {
    const e = this.cell * 1.5;
    const nx = this.sdf(x + e, y, p) - this.sdf(x - e, y, p);
    const ny = this.sdf(x, y + e, p) - this.sdf(x, y - e, p);
    const len = Math.hypot(nx, ny);
    return len > 1e-6 ? [nx / len, ny / len] : [0, -1];
  }

  // Which player's shadow covers this point (-1: none; echoes don't count).
  occ(x, y) {
    if (x < 0 || y < 0 || x >= this.aspect || y >= 1) return -1;
    const k = ((y * this.h) | 0) * this.w + Math.min(this.w - 1, (x * this.h) | 0);
    if (this.chan[0][k] >= 0.5) return 0;
    if (this.chan[1][k] >= 0.5) return 1;
    return -1;
  }

  // Speed of the body part nearest to a point.
  velocity(x, y, p = -1) {
    let best = Infinity;
    let vx = 0;
    let vy = 0;
    for (const b of this.bones) {
      if (p >= 0 && b.player !== p) continue;
      const [d, t] = segment(x, y, b);
      if (d - b.r >= best) continue;
      best = d - b.r;
      vx = b.vax + (b.vbx - b.vax) * t;
      vy = b.vay + (b.vby - b.vay) * t;
    }
    return [vx, vy];
  }

  // Share of the wall covered by a player's shadow.
  area(p) {
    const d = this.dist[p];
    let n = 0;
    for (let k = 0; k < d.length; k++) if (d[k] < 0) n++;
    return n / d.length;
  }
}

const EDGE_FADE = 0.03;
const SHAKE = 0.012; // world units of landmark noise to ignore
function calm(b, i, j) {
  const m = Math.hypot(b[i], b[j]);
  const k = m > SHAKE ? 1 - SHAKE / m : 0;
  b[i] *= k;
  b[j] *= k;
}

const cap = (v) => Math.max(-6, Math.min(6, v));
const clampInt = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(v)));

export function segment(x, y, b) {
  const dx = b.bx - b.ax;
  const dy = b.by - b.ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - b.ax) * dx + (y - b.ay) * dy) / l2)) : 0;
  return [Math.hypot(x - b.ax - dx * t, y - b.ay - dy * t), t];
}

// How the shadow at wall point (x, y) moved since the picture was taken.
// Writes six numbers at out[q]:
//   0,1  movement of the body (every bone votes, the nearest count most)
//   2    how much of the body's shadow to keep here: 0 where the picture still
//        shows an arm that has since moved away
//   3,4  movement of the nearest arm
//   5    1 where an arm is now, 0 away from it
export function carry(body, arms, x, y, out, q) {
  let sx = 0;
  let sy = 0;
  let sw = 0;
  let inBody = Infinity;
  for (const b of body) {
    const [d, t] = segment(x, y, b);
    const o = Math.max(0, d - b.r) + 0.012;
    const w = 1 / (o * o * o);
    sx += (b.dax + (b.dbx - b.dax) * t) * w;
    sy += (b.day + (b.dby - b.day) * t) * w;
    sw += w;
    inBody = Math.min(inBody, d / b.r);
  }
  out[q] = sx / sw;
  out[q + 1] = sy / sw;
  let kept = 1;
  let now = Infinity;
  let ax = 0;
  let ay = 0;
  let aw = 0;
  for (const b of arms) {
    const [d, t] = segment(x, y, b);
    const mx = b.dax + (b.dbx - b.dax) * t;
    const my = b.day + (b.dby - b.day) * t;
    const o = d + 0.006;
    const w = 1 / (o * o * o * o);
    ax += mx * w;
    ay += my * w;
    aw += w;
    now = Math.min(now, d / b.r);
    // Was this arm here in the picture, and has it left?
    const ex = b.qx - b.px;
    const ey = b.qy - b.py;
    const l2 = ex * ex + ey * ey;
    const u = l2 > 0 ? Math.max(0, Math.min(1, ((x - b.px) * ex + (y - b.py) * ey) / l2)) : 0;
    const was = Math.hypot(x - b.px - ex * u, y - b.py - ey * u) / b.r;
    if (was < 2) {
      const moved = Math.min(1, Math.hypot(b.dax + (b.dbx - b.dax) * u, b.day + (b.dby - b.day) * u) / 0.02);
      kept = Math.min(kept, 1 - moved * Math.min(1, (2 - was) / 0.6));
    }
  }
  if (inBody < 1.1) kept = 1; // the trunk is still there behind a passing arm
  out[q + 2] = kept;
  out[q + 3] = aw > 0 ? ax / aw : 0;
  out[q + 4] = aw > 0 ? ay / aw : 0;
  out[q + 5] = Math.max(0, Math.min(1, (1.7 - now) / 0.7));
}

export function chamfer(d, w, h, cell) {
  const s = cell;
  const g = cell * Math.SQRT2;
  const relax = (k, n, c) => {
    // Outside cells grow up from the edge, inside cells grow down from it.
    const v = d[n];
    if (d[k] > 0) { if (v + c < d[k]) d[k] = Math.max(v + c, v > 0 ? 0 : c * 0.5); }
    else if (v - c > d[k]) d[k] = Math.min(v - c, v < 0 ? 0 : -c * 0.5);
  };
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const k = j * w + i;
      if (i > 0) relax(k, k - 1, s);
      if (j > 0) {
        relax(k, k - w, s);
        if (i > 0) relax(k, k - w - 1, g);
        if (i < w - 1) relax(k, k - w + 1, g);
      }
    }
  }
  for (let j = h - 1; j >= 0; j--) {
    for (let i = w - 1; i >= 0; i--) {
      const k = j * w + i;
      if (i < w - 1) relax(k, k + 1, s);
      if (j < h - 1) {
        relax(k, k + w, s);
        if (i < w - 1) relax(k, k + w + 1, g);
        if (i > 0) relax(k, k + w - 1, g);
      }
    }
  }
}

function bilinear(d, w, h, x, y) {
  const cx = x < 0 ? 0 : x > w - 1 ? w - 1 : x;
  const cy = y < 0 ? 0 : y > h - 1 ? h - 1 : y;
  const x0 = cx | 0;
  const y0 = cy | 0;
  const x1 = x0 + 1 < w ? x0 + 1 : x0;
  const y1 = y0 + 1 < h ? y0 + 1 : y0;
  const fx = cx - x0;
  const fy = cy - y0;
  const top = d[y0 * w + x0] * (1 - fx) + d[y0 * w + x1] * fx;
  const bot = d[y1 * w + x0] * (1 - fx) + d[y1 * w + x1] * fx;
  return top * (1 - fy) + bot * fy;
}

export { FAR };
