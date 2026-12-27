// Dressing up: things your shadow can wear. They are shadow too, cut from the same
// light, but only for show: the rules never see them, so wings don't catch more.
//
// Each costume turns a body's anchors into a few simple shapes (wall units):
//   { cap: [ax, ay, bx, by, ra, rb] }  tapered stroke      { poly: [[x, y], ...], r }  rounded polygon
//   { ring: [x, y, R, r] }             halo

import { applyH } from '../mapping.js';

// Where things attach. B is the body's height; h(a, b) is a point a to the side of
// the middle of the head and b above it (in body heights), tilting with the head.
function frame({ head, neck, hip, shL, shR, B, vx = 0, time = 0, lift = 0 }) {
  let ux = head.x - neck.x;
  let uy = head.y - neck.y;
  const l = Math.hypot(ux, uy) || 1;
  // Half as much tilt as the head really has: it reads better and shakes less.
  ux = (ux / l) * 0.6;
  uy = (uy / l) * 0.6 - 0.4;
  const m = Math.hypot(ux, uy) || 1;
  ux /= m;
  uy /= m;
  return { head, neck, hip, shL, shR, B, vx, time, lift, h: (a, b) => [head.x + (-uy * a + ux * b) * B, head.y + (ux * a + uy * b) * B] };
}

// From tracked landmarks (left and right are the wall's, whatever the camera does).
export function anchorsOf(slot, H, aspect, time) {
  const lm = slot?.det?.landmarks;
  if (!lm) return null;
  const at = (i) => { const [s, t] = applyH(H, lm[i].x, lm[i].y); return { x: s * aspect, y: t }; };
  if ([0, 11, 12, 23, 24].some((i) => !lm[i] || (lm[i].visibility ?? 1) < 0.3)) return null;
  const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const [a, b] = [at(11), at(12)];
  const [shL, shR] = a.x <= b.x ? [a, b] : [b, a];
  const neck = mid(a, b);
  const hip = mid(at(23), at(24));
  const B = Math.hypot(neck.x - hip.x, neck.y - hip.y) / 0.285;
  if (B < 0.2 || B > 1.4) return null;
  const hands = [15, 16].filter((i) => (lm[i]?.visibility ?? 0) > 0.3).map(at);
  const lift = hands.length ? Math.max(...hands.map((h) => (neck.y - h.y) / (0.35 * B))) : 0;
  return frame({ head: at(0), neck, hip, shL, shR, B, vx: slot.wx ?? 0, time, lift: Math.max(0, Math.min(1, lift)) });
}
// From a drawn figure (the demo shadow).
export function anchorsOfFigure(j, time, vx = 0) {
  const lift = Math.max(j.neck.y - j.armL.end.y, j.neck.y - j.armR.end.y) / (0.35 * j.B);
  return frame({ head: j.head, neck: j.neck, hip: j.hip, shL: j.shL, shR: j.shR, B: j.B, vx, time, lift: Math.max(0, Math.min(1, lift)) });
}

const cap = (a, b, ra, rb) => ({ cap: [a[0], a[1], b[0], b[1], ra, rb] });
// A curved stroke through points, thinning from r0 to r1.
const curve = (pts, r0, r1) => pts.slice(1).map((p, k) => cap(pts[k], p, r0 + ((r1 - r0) * k) / (pts.length - 1), r0 + ((r1 - r0) * (k + 1)) / (pts.length - 1)));

function tail(f, { len = 0.34, tip = 0.012, up = 1 } = {}) {
  const side = f.vx > 0.05 ? -1 : 1; // trails behind you
  const pts = [];
  for (let k = 0; k <= 6; k++) {
    const t = k / 6;
    const sway = Math.sin(f.time * 3 - t * 3) * 0.05 * t;
    pts.push([f.hip.x + side * f.B * (0.04 + len * t * (1 - 0.25 * t) + sway * 0.4), f.hip.y + f.B * (0.05 + 0.10 * Math.sin(t * Math.PI * 0.8) - up * 0.26 * t * t + sway)]);
  }
  return { pts, shapes: curve(pts, 0.022 * f.B, tip * f.B) };
}

// One wing: bones like fingers with skin between them. s: -1 left, 1 right.
function wing(f, s, { span = 0.52, feather = false } = {}) {
  const { B } = f;
  if (f.small) span *= 0.62;
  const root = s < 0 ? [f.shL.x + 0.03 * B, f.shL.y + 0.03 * B] : [f.shR.x - 0.03 * B, f.shR.y + 0.03 * B];
  const beat = Math.sin(f.time * (2.2 + 5 * f.lift)) * (0.07 + 0.16 * f.lift) + 0.3 * f.lift;
  const at = (a, l) => [root[0] + s * Math.cos(a) * l * B, root[1] - Math.sin(a) * l * B];
  const angles = [1.02, 0.55, 0.08, -0.42].map((a) => a + beat);
  const tips = angles.map((a, k) => at(a, span * [0.92, 1, 0.86, 0.62][k]));
  if (feather) {
    const out = [cap(root, at(angles[0], span * 0.6), 0.035 * B, 0.03 * B)];
    for (let k = 0; k < 7; k++) {
      const a = angles[0] - 0.1 - k * 0.24;
      out.push(cap(at(angles[0], span * 0.5 * (1 - k / 9)), at(a, span * (1 - 0.065 * k)), 0.036 * B, 0.016 * B));
    }
    return out;
  }
  const edge = [root, tips[0]];
  for (let k = 1; k < 4; k++) { // the skin dips between two fingers
    const m = at((angles[k - 1] + angles[k]) / 2, span * [0, 0.64, 0.62, 0.48][k]);
    const [p, q] = [tips[k - 1], tips[k]];
    for (const t of [0.25, 0.5, 0.75, 1]) edge.push([0, 1].map((i) => (1 - t) ** 2 * p[i] + 2 * t * (1 - t) * m[i] + t * t * q[i]));
  }
  return [{ poly: edge, r: 0.004 * B }, cap(root, tips[0], 0.018 * B, 0.004 * B)];
}

function horn(f, s, big = 1) {
  const p = [[0.045, 0.045], [0.085, 0.062], [0.108, 0.095], [0.104, 0.135]].map(([a, b]) => f.h(s * (0.045 + (a - 0.045) * big), 0.045 + (b - 0.045) * big));
  return curve(p, 0.021 * f.B, 0.003 * f.B);
}

// In the order they are won. `stars`: how many you need in all.
export const COSTUMES = [
  { id: 'cat', name: 'Cat', stars: 1, make: (f) => [
    ...[-1, 1].map((s) => ({ poly: [f.h(s * 0.064, 0.02), f.h(s * 0.062, 0.115), f.h(s * 0.008, 0.062)], r: 0.004 * f.B })), ...tail(f).shapes] },
  { id: 'bunny', name: 'Bunny', stars: 3, make: (f) => [
    ...[-1, 1].flatMap((s) => { const flop = 0.012 * Math.sin(f.time * 2.4 + s) + s * 0.012; return curve([f.h(s * 0.026, 0.045), f.h(s * 0.036, 0.12), f.h(s * 0.046 + flop, 0.215)], 0.020 * f.B, 0.017 * f.B); }),
    { cap: [f.hip.x, f.hip.y + 0.03 * f.B, f.hip.x, f.hip.y + 0.03 * f.B, 0.035 * f.B, 0.035 * f.B] }] },
  { id: 'crown', name: 'Crown', stars: 6, make: (f) => [
    { poly: [f.h(-0.062, 0.05), f.h(-0.078, 0.135), f.h(-0.042, 0.098), f.h(0, 0.155), f.h(0.042, 0.098), f.h(0.078, 0.135), f.h(0.062, 0.05)], r: 0.003 * f.B },
    ...[[-0.078, 0.138], [0, 0.160], [0.078, 0.138]].map(([a, b]) => cap(f.h(a, b), f.h(a, b), 0.012 * f.B, 0.012 * f.B))] },
  { id: 'bull', name: 'Bull horns', stars: 9, make: (f) => [...horn(f, -1, 1.25), ...horn(f, 1, 1.25), ...tail(f, { len: 0.3, up: 0.6 }).shapes] },
  { id: 'hat', name: 'Top hat', stars: 12, make: (f) => [
    cap(f.h(-0.105, 0.055), f.h(0.105, 0.055), 0.010 * f.B, 0.010 * f.B),
    { poly: [f.h(-0.060, 0.05), f.h(-0.068, 0.205), f.h(0.068, 0.205), f.h(0.060, 0.05)], r: 0.003 * f.B }] },
  { id: 'cape', name: 'Hero cape', stars: 15, make: (f) => {
    const blow = Math.max(-1, Math.min(1, -f.vx * 1.4));
    const y = f.hip.y + 0.30 * f.B;
    const wave = (k) => Math.sin(f.time * 3 + k * 1.9) * 0.02 * f.B;
    const w = 0.24 * f.B;
    const x = f.hip.x + blow * 0.22 * f.B;
    return [{ poly: [[f.shL.x, f.shL.y - 0.02 * f.B], [f.shR.x, f.shR.y - 0.02 * f.B], [x + w, y + wave(0)], [x + w * 0.5, y + 0.03 * f.B + wave(1)], [x, y + wave(2)], [x - w * 0.5, y + 0.03 * f.B + wave(3)], [x - w, y + wave(4)]], r: 0.008 * f.B },
      ...[-1, 1].map((s) => ({ poly: [[f.neck.x + s * 0.02 * f.B, f.neck.y], [f.neck.x + s * 0.115 * f.B, f.neck.y - 0.085 * f.B], [f.neck.x + s * 0.12 * f.B, f.neck.y + 0.03 * f.B]], r: 0.003 * f.B }))];
  } },
  { id: 'bat', name: 'Bat wings', stars: 18, make: (f) => [...wing(f, -1), ...wing(f, 1),
    ...[-1, 1].map((s) => ({ poly: [f.h(s * 0.066, 0.015), f.h(s * 0.076, 0.13), f.h(s * 0.012, 0.062)], r: 0.003 * f.B }))] },
  { id: 'stag', name: 'Antlers', stars: 22, make: (f) => [-1, 1].flatMap((s) => {
    const p = (a, b) => f.h(s * a, b);
    return [...curve([p(0.03, 0.05), p(0.07, 0.11), p(0.125, 0.15), p(0.145, 0.235)], 0.013 * f.B, 0.006 * f.B), cap(p(0.07, 0.11), p(0.055, 0.185), 0.010 * f.B, 0.004 * f.B),
      cap(p(0.125, 0.15), p(0.185, 0.17), 0.009 * f.B, 0.004 * f.B), cap(p(0.112, 0.14), p(0.098, 0.215), 0.009 * f.B, 0.004 * f.B)];
  }) },
  { id: 'dragon', name: 'Dragon', stars: 26, make: (f) => {
    const t = tail(f, { len: 0.46, up: 0.9 });
    const [e, q] = [t.pts.at(-1), t.pts.at(-2)];
    const l = Math.hypot(e[0] - q[0], e[1] - q[1]) || 1;
    const d = [(e[0] - q[0]) / l, (e[1] - q[1]) / l];
    const go = (a, b) => [e[0] + (d[0] * a - d[1] * b) * f.B, e[1] + (d[1] * a + d[0] * b) * f.B];
    return [...wing(f, -1, { span: 0.6 }), ...wing(f, 1, { span: 0.6 }), ...horn(f, -1), ...horn(f, 1), ...t.shapes, { poly: [go(0.075, 0), go(-0.01, 0.045), go(-0.01, -0.045)], r: 0.003 * f.B }];
  } },
  { id: 'angel', name: 'Angel', stars: 30, make: (f) => [...wing(f, -1, { feather: true }), ...wing(f, 1, { feather: true }),
    { ring: [...f.h(0, 0.135 + 0.008 * Math.sin(f.time * 2)), 0.066 * f.B, 0.015 * f.B] }] },
];
export const costumeById = (id) => COSTUMES.find((c) => c.id === id) ?? null;
export const totalStars = (stars) => Object.values(stars).reduce((a, b) => a + b, 0);
export const unlocked = (total) => COSTUMES.filter((c) => total >= c.stars);
export const nextCostume = (total) => COSTUMES.find((c) => total < c.stars) ?? null;
// The one after this among those you have, then nothing, then round again.
export function changeCostume(id, total) {
  const ids = ['', ...unlocked(total).map((c) => c.id)];
  return ids[(ids.indexOf(id) + 1) % ids.length];
}

// Signed distance to a costume's shapes.
export function costumeDistance(shapes, x, y) {
  let best = 1e3;
  for (const s of shapes) {
    let d;
    if (s.cap) {
      const [ax, ay, bx, by, ra, rb] = s.cap;
      const dx = bx - ax;
      const dy = by - ay;
      const l2 = dx * dx + dy * dy;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0;
      d = Math.hypot(x - ax - dx * t, y - ay - dy * t) - ra - (rb - ra) * t;
    } else if (s.ring) d = Math.abs(Math.hypot(x - s.ring[0], (y - s.ring[1]) * 2.4) - s.ring[2]) - s.ring[3];
    else {
      let d2 = Infinity;
      let inside = false;
      const { poly } = s;
      for (let k = 0, j = poly.length - 1; k < poly.length; j = k++) {
        const [ax, ay] = poly[j];
        const [bx, by] = poly[k];
        const dx = bx - ax;
        const dy = by - ay;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
        d2 = Math.min(d2, (x - ax - dx * t) ** 2 + (y - ay - dy * t) ** 2);
        if (by > y !== ay > y && x < ((ax - bx) * (y - by)) / (ay - by) + bx) inside = !inside;
      }
      d = (inside ? -1 : 1) * Math.sqrt(d2) - s.r;
    }
    if (d < best) best = d;
  }
  return best;
}

export function costumeBounds(shapes, pad) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  const add = (x, y, r) => { x0 = Math.min(x0, x - r); x1 = Math.max(x1, x + r); y0 = Math.min(y0, y - r); y1 = Math.max(y1, y + r); };
  for (const s of shapes) {
    if (s.cap) { add(s.cap[0], s.cap[1], s.cap[4]); add(s.cap[2], s.cap[3], s.cap[5]); } else if (s.ring) add(s.ring[0], s.ring[1], s.ring[2] + s.ring[3]);
    else for (const [x, y] of s.poly) add(x, y, s.r);
  }
  return [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
}
