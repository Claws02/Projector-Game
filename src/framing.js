// Auto-framing (phone mode): zooms and shifts the camera picture on the wall so a
// player's shadow is always a good size with its feet near the bottom, whether
// they stand 4 feet or 10 feet away, or sit down. Without it, a phone in portrait
// shows a body that fills the wall and leaves nowhere to play.
//
// Works on wall-normalized coordinates (s, t) *after* the plain cover fit:
//   s' = s * k + ox,   t' = t * k + oy
// Projector mode never uses this: there the real shadow sets the size.

import { IDENTITY, applyH } from './mapping.js';

const TORSO_OF_BODY = 0.29;    // shoulder line to hip line, as a share of standing height
const SHOULDERS_OF_BODY = 0.24;
const SHOULDERS_FROM_FLOOR = 0.82;
const FLOOR = 0.985;           // where feet go on the wall
const SETTLE = 0.7;            // s to settle on the home screen
const K_RANGE = [0.45, 1.6];

// scale: a game that needs more room around the body asks for a smaller one (game.bodyScale).
export const targetHeight = (aspect, players, scale = 1) => {
  const solo = 0.64 + 0.08 * Math.min(1, Math.max(0, (aspect - 0.46) / 1.0));
  return (players > 1 && aspect < 0.8 ? 0.5 : solo) * scale;
};

export function createFraming() {
  return { k: 1, ox: 0, oy: 0, ready: false, goal: null };
}

// Body measurements in wall-normalized coordinates under the plain cover fit.
export function measureBody(lms, cover, aspect) {
  const p = (i) => {
    const q = lms?.[i];
    if (!q) return null;
    const [s, t] = applyH(cover, q.x, q.y);
    return { x: s * aspect, y: t, vis: q.visibility ?? 1 };
  };
  const [ls, rs, lh, rh] = [p(11), p(12), p(23), p(24)];
  if (!ls || !rs) return null;
  const sx = (ls.x + rs.x) / 2;
  const sy = (ls.y + rs.y) / 2;
  let body = 0;
  if (lh && rh && Math.min(lh.vis, rh.vis) > 0.5) {
    body = Math.hypot(sx - (lh.x + rh.x) / 2, sy - (lh.y + rh.y) / 2) / TORSO_OF_BODY;
  }
  // Hips out of frame (or a deep bend): shoulders still tell the size.
  body = Math.max(body, Math.hypot(ls.x - rs.x, ls.y - rs.y) / SHOULDERS_OF_BODY);
  return body > 0.05 ? { x: sx, shoulderY: sy, body } : null;
}

// bodies: measureBody() results. view: the camera frame's edges on the wall
// under the cover fit, { left, right, top, bottom } in (aspect-scaled x, y).
export function frameGoal(bodies, aspect, view, scale = 1) {
  if (bodies.length === 0) return null;
  const size = bodies.reduce((m, b) => Math.max(m, b.body), 0);
  let k = targetHeight(aspect, bodies.length, scale) / size;
  const xs = bodies.map((b) => b.x);
  const spread = Math.max(...xs) - Math.min(...xs);
  if (spread > 0) k = Math.min(k, (aspect * 0.62) / spread);
  // Never shrink so far that the camera's own edges cut arms off mid-wall.
  const cover = Math.min(1, (aspect * 0.8) / (view.right - view.left));
  k = Math.max(K_RANGE[0], cover, Math.min(K_RANGE[1], k));

  const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
  // Keep the group on the wall but let them walk: only the middle is anchored.
  let ox = aspect / 2 - cx * k;
  // The camera's edges stay outside the wall when they can.
  const lo = aspect - view.right * k;
  const hi = -view.left * k;
  if (lo <= hi) ox = Math.min(hi, Math.max(lo, ox));
  else ox = aspect / 2 - ((view.left + view.right) / 2) * k;

  const feet = bodies.reduce((m, b) => Math.max(m, b.shoulderY + b.body * SHOULDERS_FROM_FLOOR), 0);
  // Legs out of the picture: rest the picture's bottom edge on the wall's.
  const floorY = Math.min(feet, view.bottom);
  const oy = (feet > view.bottom ? 1.002 : FLOOR) - floorY * k;
  return { k, ox, oy };
}

// locked: a round is running, so the wall must not move under the players.
export function stepFraming(f, goal, dt, locked) {
  if (!goal) return f;
  if (!f.ready) {
    Object.assign(f, goal, { ready: true });
    return f;
  }
  if (locked) return f;
  const a = 1 - Math.exp(-dt / SETTLE);
  f.k += (goal.k - f.k) * a;
  f.ox += (goal.ox - f.ox) * a;
  f.oy += (goal.oy - f.oy) * a;
  return f;
}

// cover fit, then the framing: camera (u, v) -> wall-normalized (s, t).
export function composeFraming(cover, f, aspect) {
  if (!f.ready) return cover ?? IDENTITY;
  const { k, oy } = f;
  const ox = f.ox / aspect;
  const [a, b, c, d, e, g, h, i, j] = cover;
  return [a * k + ox * h, b * k + ox * i, c * k + ox * j, d * k + oy * h, e * k + oy * i, g * k + oy * j, h, i, j];
}

// The camera frame's edges on the wall (x scaled by aspect) under a cover fit.
export function viewOf(cover, aspect) {
  const [x0, y0] = applyH(cover, 0, 0);
  const [x1, y1] = applyH(cover, 1, 1);
  return { left: Math.min(x0, x1) * aspect, right: Math.max(x0, x1) * aspect, top: Math.min(y0, y1), bottom: Math.max(y0, y1) };
}

// Is a body ready to play? Used for the "step back" coaching.
export function checkFraming(lms) {
  if (!lms) return 'none';
  const vis = (i) => { const p = lms[i]; return Boolean(p) && (p.visibility ?? 1) > 0.5 && p.x > -0.02 && p.x < 1.02 && p.y > -0.02 && p.y < 1.02; };
  if (!vis(0) && !(vis(11) && vis(12))) return 'none';
  if (!vis(11) || !vis(12)) return 'back';
  const width = Math.abs(lms[11].x - lms[12].x);
  if (width > 0.42) return 'back';
  if (lms[0] && lms[0].y < 0.02) return 'down';
  return 'ok';
}
