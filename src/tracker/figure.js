// A drawable person: joints from a few goals (where the hands, hips and feet
// should be), and a soft silhouette from the joints. The simulated players, the
// demo shadow on the home screen and the pose shapes in Silhouette all use it.
//
// Units: heights (x is not divided by an aspect ratio). `size` is the person's
// standing height.

import { createGrid } from '../shadows.js';

export const REACH = 0.375; // shoulder to palm, as a share of standing height

export function standing(x = 0.5, size = 0.8, floor = 0.96) {
  return {
    x, floor, size, crouch: 0, lean: 0,
    left: { x: x - 0.17 * size, y: floor - 0.44 * size },
    right: { x: x + 0.17 * size, y: floor - 0.44 * size },
    footL: { x: x - 0.075 * size, y: floor },
    footR: { x: x + 0.075 * size, y: floor },
  };
}

// Two-bone reach. bend: -1 / 1 picks which way the elbow or knee goes; in between it
// swings through the depth of the room, which on a wall looks like a shorter arm.
function limb(ax, ay, tx, ty, l1, l2, bend) {
  let dx = tx - ax;
  let dy = ty - ay;
  let d = Math.hypot(dx, dy) || 1e-6;
  const max = (l1 + l2) * 0.999;
  if (d > max) {
    dx *= max / d;
    dy *= max / d;
    d = max;
  }
  d = Math.max(d, Math.abs(l1 - l2) + 1e-4);
  const a = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))));
  const u = Math.hypot(dx, dy) || 1;
  const along = (Math.cos(a) * l1) / u;
  const off = (Math.sin(a) * l1 * bend) / u;
  return { mid: { x: ax + dx * along - dy * off, y: ay + dy * along + dx * off }, end: { x: ax + dx, y: ay + dy } };
}

const ease = (v) => { const k = Math.max(0, Math.min(1, v)); return k * k * (3 - 2 * k); };

export function solveFigure(g) {
  const B = g.size;
  const hipY = g.floor - (0.51 - 0.3 * g.crouch) * B;
  const hip = { x: g.x, y: hipY };
  const neck = { x: g.x + g.lean * 0.3 * B, y: hipY - 0.31 * B * Math.cos(g.lean) };
  const head = { x: neck.x + g.lean * 0.1 * B, y: neck.y - 0.108 * B };
  const sh = 0.108 * B;
  const shL = { x: neck.x - sh, y: neck.y + 0.03 * B };
  const shR = { x: neck.x + sh, y: neck.y + 0.03 * B };
  const hp = 0.058 * B;
  const hipL = { x: hip.x - hp, y: hip.y };
  const hipR = { x: hip.x + hp, y: hip.y };
  // Elbows point down and out; a raised hand that comes inward turns them outward too.
  const turn = (sh2, h, s) => 1 - 2 * ease((sh2.y - h.y) / (0.16 * B)) * ease((s * (sh2.x - h.x)) / (0.12 * B) + 0.5);
  const armL = limb(shL.x, shL.y, g.left.x, g.left.y, 0.17 * B, 0.205 * B, -turn(shL, g.left, -1));
  const armR = limb(shR.x, shR.y, g.right.x, g.right.y, 0.17 * B, 0.205 * B, turn(shR, g.right, 1));
  const legL = limb(hipL.x, hipL.y, g.footL.x, g.footL.y - 0.035 * B, 0.245 * B, 0.235 * B, 1);
  const legR = limb(hipR.x, hipR.y, g.footR.x, g.footR.y - 0.035 * B, 0.245 * B, 0.235 * B, -1);
  return { B, hip, neck, head, shL, shR, hipL, hipR, armL, armR, legL, legR };
}

// Rounded, tapered body parts: [ax, ay, bx, by, radiusA, radiusB].
export function bodyParts(j) {
  const { B } = j;
  const tip = (mid, end, l) => {
    const dx = end.x - mid.x;
    const dy = end.y - mid.y;
    const d = Math.hypot(dx, dy) || 1;
    return { x: end.x + (dx / d) * l * B, y: end.y + (dy / d) * l * B };
  };
  const hl = tip(j.armL.mid, j.armL.end, 0.045);
  const hr = tip(j.armR.mid, j.armR.end, 0.045);
  const P = (a, b, ra, rb) => [a.x, a.y, b.x, b.y, ra * B, rb * B];
  const chest = { x: (j.neck.x * 3 + j.hip.x) / 4, y: (j.neck.y * 3 + j.hip.y) / 4 + 0.02 * B };
  const waist = { x: (j.neck.x + j.hip.x * 2) / 3, y: (j.neck.y + j.hip.y * 2) / 3 };
  return [
    P({ x: j.head.x, y: j.head.y - 0.008 * B }, { x: j.head.x, y: j.head.y + 0.034 * B }, 0.062, 0.044),
    P(j.head, j.neck, 0.03, 0.036),
    P({ x: j.neck.x, y: j.neck.y + 0.012 * B }, { x: j.shL.x + 0.012 * B, y: j.shL.y + 0.012 * B }, 0.034, 0.034),
    P({ x: j.neck.x, y: j.neck.y + 0.012 * B }, { x: j.shR.x - 0.012 * B, y: j.shR.y + 0.012 * B }, 0.034, 0.034),
    P({ x: j.shL.x + 0.03 * B, y: j.shL.y + 0.03 * B }, { x: waist.x - 0.022 * B, y: waist.y }, 0.048, 0.043),
    P({ x: j.shR.x - 0.03 * B, y: j.shR.y + 0.03 * B }, { x: waist.x + 0.022 * B, y: waist.y }, 0.048, 0.043),
    P(chest, waist, 0.064, 0.062),
    P(waist, j.hip, 0.066, 0.072),
    P(j.hipL, j.hipR, 0.046, 0.046),
    P(j.shL, j.armL.mid, 0.034, 0.027), P(j.armL.mid, j.armL.end, 0.027, 0.018), P(j.armL.end, hl, 0.023, 0.017),
    P(j.shR, j.armR.mid, 0.034, 0.027), P(j.armR.mid, j.armR.end, 0.027, 0.018), P(j.armR.end, hr, 0.023, 0.017),
    P(j.hipL, j.legL.mid, 0.05, 0.034), P(j.legL.mid, j.legL.end, 0.034, 0.02),
    P(j.hipR, j.legR.mid, 0.05, 0.034), P(j.legR.mid, j.legR.end, 0.034, 0.02),
    P({ x: j.legL.end.x + 0.01 * B, y: j.legL.end.y + 0.018 * B }, { x: j.legL.end.x - 0.05 * B, y: j.legL.end.y + 0.022 * B }, 0.02, 0.014),
    P({ x: j.legR.end.x - 0.01 * B, y: j.legR.end.y + 0.018 * B }, { x: j.legR.end.x + 0.05 * B, y: j.legR.end.y + 0.022 * B }, 0.02, 0.014),
  ];
}

// Signed distance to the body (negative inside), with softly blended joints.
export function bodyDistance(parts, x, y, blend) {
  let d = 1e3;
  for (let k = 0; k < parts.length; k++) {
    const p = parts[k];
    const px = x - p[0];
    const py = y - p[1];
    const dx = p[2] - p[0];
    const dy = p[3] - p[1];
    const l2 = dx * dx + dy * dy;
    let t = l2 > 0 ? (px * dx + py * dy) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = px - dx * t;
    const ey = py - dy * t;
    const v = Math.sqrt(ex * ex + ey * ey) - (p[4] + (p[5] - p[4]) * t);
    const h = blend - Math.abs(d - v);
    d = Math.min(d, v) - (h > 0 ? (h * h) / (4 * blend) : 0);
  }
  return d;
}

function bounds(parts, pad) {
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const p of parts) {
    const r = Math.max(p[4], p[5]) + pad;
    x0 = Math.min(x0, p[0] - r, p[2] - r); x1 = Math.max(x1, p[0] + r, p[2] + r);
    y0 = Math.min(y0, p[1] - r, p[3] - r); y1 = Math.max(y1, p[1] + r, p[3] + r);
  }
  return [x0, x1, y0, y1];
}

// Soft 0..1 mask, like the vision model's: one-cell ramp at the edge.
export function rasterizeBody(parts, w, h, aspect, B) {
  const grid = createGrid(w, h);
  const [x0, x1, y0, y1] = bounds(parts, 0.02);
  const i0 = Math.max(0, Math.floor((x0 / aspect) * w));
  const i1 = Math.min(w, Math.ceil((x1 / aspect) * w));
  const j0 = Math.max(0, Math.floor(y0 * h));
  const j1 = Math.min(h, Math.ceil(y1 * h));
  for (let j = j0; j < j1; j++) {
    for (let i = i0; i < i1; i++) {
      const d = bodyDistance(parts, ((i + 0.5) / w) * aspect, (j + 0.5) / h, 0.02 * B);
      const m = 0.5 - d * h;
      grid.data[j * w + i] = m < 0 ? 0 : m > 1 ? 1 : m;
    }
  }
  return grid;
}

// Signed distance map on the shadow field's half-size grid (for echoes and demos).
export function bodyDistanceMap(parts, field, out, far = 0.4, blend = 0.015) {
  const { dw, dh, cell } = field;
  out ??= new Float32Array(dw * dh);
  out.fill(far);
  if (!parts.length) return out;
  const [x0, x1, y0, y1] = bounds(parts, 0.05);
  const i0 = Math.max(0, Math.floor(x0 / cell));
  const i1 = Math.min(dw, Math.ceil(x1 / cell));
  const j0 = Math.max(0, Math.floor(y0 / cell));
  const j1 = Math.min(dh, Math.ceil(y1 / cell));
  for (let j = j0; j < j1; j++) {
    for (let i = i0; i < i1; i++) out[j * dw + i] = Math.min(far, bodyDistance(parts, (i + 0.5) * cell, (j + 0.5) * cell, blend));
  }
  return out;
}

// Pose-model landmarks for a solved figure, normalized to a camera frame.
export function figureLandmarks(j, aspect) {
  const L = [];
  const put = (i, p) => {
    const x = p.x / aspect;
    const inside = x > -0.01 && x < 1.01 && p.y > -0.01 && p.y < 1.01;
    L[i] = { x, y: p.y, visibility: inside ? 0.99 : 0.25 };
  };
  const { B } = j;
  const off = (p, x, y) => ({ x: p.x + x * B, y: p.y + y * B });
  const along = (a, b, l) => {
    const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: b.x + ((b.x - a.x) / d) * l * B, y: b.y + ((b.y - a.y) / d) * l * B };
  };
  put(0, j.head);
  put(7, off(j.head, -0.045, 0)); put(8, off(j.head, 0.045, 0));
  put(11, j.shL); put(12, j.shR); put(13, j.armL.mid); put(14, j.armR.mid);
  put(15, j.armL.end); put(16, j.armR.end);
  put(17, along(j.armL.mid, j.armL.end, 0.03)); put(18, along(j.armR.mid, j.armR.end, 0.03));
  put(19, along(j.armL.mid, j.armL.end, 0.045)); put(20, along(j.armR.mid, j.armR.end, 0.045));
  put(23, j.hipL); put(24, j.hipR); put(25, j.legL.mid); put(26, j.legR.mid);
  put(27, j.legL.end); put(28, j.legR.end);
  put(31, off(j.legL.end, -0.05, 0.02)); put(32, off(j.legR.end, 0.05, 0.02));
  return L;
}
