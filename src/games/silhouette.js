// Silhouette: a shape of light opens on the wall. Fill it with your shadow before
// it closes. Two players each get their own.

import { bodyDistance, bodyParts, solveFigure, standing } from '../tracker/figure.js';
import { createDirector } from '../game/director.js';
import { clamp } from '../game/ghost.js';

const MARGIN = 0.034;   // how much roomier than the figure the shape is
const CLOSE = 0.85;     // s the result is shown

// Hands and feet in body heights from the middle of the feet: x sideways, y up.
export const POSES = [
  { name: 'Star', l: [-0.44, 0.95], r: [0.44, 0.95], stance: 0.19 },
  { name: 'Plane', l: [-0.47, 0.79], r: [0.47, 0.79] },
  { name: 'Hands up', l: [-0.16, 1.14], r: [0.16, 1.14] },
  { name: 'Disco', l: [-0.24, 0.48], r: [0.34, 1.08], stance: 0.15 },
  { name: 'Teapot', l: [-0.12, 0.56], r: [0.40, 0.98] },
  { name: 'Archer', l: [-0.48, 0.80], r: [0.16, 0.80], stance: 0.18 },
  { name: 'Sumo', l: [-0.34, 0.58], r: [0.34, 0.58], stance: 0.24, crouch: 0.45 },
  { name: 'Left lean', l: [-0.44, 1.02], r: [0.38, 0.52], stance: 0.17, lean: -0.22 },
  { name: 'Right lean', l: [-0.38, 0.52], r: [0.44, 1.02], stance: 0.17, lean: 0.22 },
  { name: 'Champion', l: [-0.26, 1.03], r: [0.26, 1.03], stance: 0.14 },
  { name: 'Robot', l: [-0.27, 0.98], r: [0.27, 0.62] },
  { name: 'Tree', l: [-0.05, 1.17], r: [0.05, 1.17] },
  { name: 'Surfer', l: [-0.42, 0.72], r: [0.42, 0.86], stance: 0.22, crouch: 0.3 },
  { name: 'Tiny', l: [-0.13, 0.42], r: [0.13, 0.42], crouch: 0.9, stance: 0.1 },
];

function figureFor(pose, x, size) {
  const f = standing(x, size, 0.985);
  f.crouch = pose.crouch ?? 0;
  f.lean = pose.lean ?? 0;
  const st = (pose.stance ?? 0.075) * size;
  f.footL.x = x - st;
  f.footR.x = x + st;
  f.left = { x: x + pose.l[0] * size, y: 0.985 - pose.l[1] * size };
  f.right = { x: x + pose.r[0] * size, y: 0.985 - pose.r[1] * size };
  return f;
}

// How well player p fills a shape: share of their shadow inside it, and how close
// the hands are to where they belong.
export function fit(field, target, p, hands) {
  const { cell } = field;
  const d = field.dist[p];
  let all = 0;
  let inside = 0;
  for (let k = 0; k < d.length; k++) {
    if (d[k] >= 0) continue;
    all += 1;
    if (target.map[k] < 0) inside += 1;
  }
  if (all * cell * cell < 0.006) return 0;
  const mine = hands.filter((h) => h.player === p);
  const need = [target.figure.left, target.figure.right];
  // Either hand may take either spot: mirrored cameras and turned backs are fine.
  const off = (a, b) => (a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0.5);
  const best = Math.min(off(mine[0], need[0]) + off(mine[1], need[1]), off(mine[0], need[1]) + off(mine[1], need[0])) / 2;
  const reach = clamp(1 - (best - 0.035) / 0.16, 0, 1);
  const body = clamp((inside / all - 0.55) / 0.4, 0, 1);
  return 0.5 * body + 0.5 * reach;
}

export default {
  id: 'silhouette',
  title: 'Silhouette',
  icon: 'pose',
  scene: 'silhouette',
  blurb: 'Fill the shape of light with your shadow!',
  pattern: { kind: 'twoHands', hold: 1 },
  duration: 60,
  needsHandModel: false,
  signature: true,
  stars: { solo: [20, 38, 60], duo: [36, 70, 110] },

  create() {
    return { time: 0, targets: [], scores: [0, 0], run: 0, bestRun: 0, poses: 0, gap: 0.6, done: 0, order: [], map: null, sizes: [0, 0], xs: [null, null], director: createDirector({ start: 0.1 }) };
  },

  // The shape, as an extra "shadow" the renderer draws as light.
  shadowMap(s, field) {
    if (!s.targets.length) return null;
    const n = field.dw * field.dh;
    if (!s.map || s.map.length !== n) s.map = new Float32Array(n);
    s.map.fill(0.4);
    for (const t of s.targets) {
      if (!t.map || t.map.length !== n) {
        t.map = new Float32Array(n);
        for (let k = 0; k < n; k++) t.map[k] = Math.min(0.4, bodyDistance(t.parts, ((k % field.dw) + 0.5) * field.cell, (Math.floor(k / field.dw) + 0.5) * field.cell, 0.02) - MARGIN * t.size);
      }
      for (let k = 0; k < n; k++) if (t.map[k] < s.map[k]) s.map[k] = t.map[k];
    }
    return s.map;
  },
  mapStyle: 'light',

  step(s, input) {
    const { dt, aspect, bodies, field, hands, rng } = input;
    const events = [];
    s.time += dt;
    // Everyone gets a shape their own size, where they stand.
    for (const b of bodies) {
      s.xs[b.player] = s.xs[b.player] === null ? b.x : s.xs[b.player] + (b.x - s.xs[b.player]) * Math.min(1, dt * 3);
      if (field) {
        const spine = field.bones.filter((q) => q.player === b.player && q.r > 0.045).sort((a, q) => Math.hypot(q.ax - q.bx, q.ay - q.by) - Math.hypot(a.ax - a.bx, a.ay - a.by))[0];
        const size = spine ? clamp(Math.hypot(spine.ax - spine.bx, spine.ay - spine.by) / 0.3, 0.45, 0.72) : 0.6;
        s.sizes[b.player] = s.sizes[b.player] ? s.sizes[b.player] + (size - s.sizes[b.player]) * Math.min(1, dt) : size;
      }
    }
    if (!s.targets.length) {
      s.gap -= dt;
      if (s.gap > 0 || !bodies.length) return events;
      if (!s.order.length) {
        s.order = POSES.map((_, k) => k);
        for (let k = s.order.length - 1; k > 0; k--) { const j = Math.floor(rng() * (k + 1)); [s.order[k], s.order[j]] = [s.order[j], s.order[k]]; }
        if (s.poses === 0) { s.order.splice(s.order.indexOf(0), 1); s.order.push(0); } // the star first: it needs no explaining
      }
      const pose = POSES[s.order.pop()];
      const time = s.director.pick(4.6, 2.3);
      s.targets = bodies.map((b) => {
        const size = (s.sizes[b.player] || 0.6) * 0.98;
        const half = Math.min(aspect / 2, Math.max(Math.abs(pose.l[0]), Math.abs(pose.r[0])) * size);
        const x = clamp(s.xs[b.player] ?? aspect / 2, half * 0.9, aspect - half * 0.9);
        const figure = figureFor(pose, x, size);
        const j = solveFigure(figure);
        // Where the hands really end up (arms have a length).
        figure.left = j.armL.end;
        figure.right = j.armR.end;
        return { player: b.player, pose, figure, parts: bodyParts(j), size, x, fit: 0, left: time, time, map: null };
      });
      s.poses += 1;
      events.push({ type: 'prompt', shown: true, say: pose.name });
      return events;
    }

    if (s.done > 0) {
      s.done -= dt;
      if (s.done <= 0) { s.targets = []; s.gap = 0.25; }
      return events;
    }
    let over = false;
    for (const t of s.targets) {
      t.left -= dt;
      if (field && t.map) {
        const v = fit(field, t, t.player, hands);
        t.fit += (v - t.fit) * Math.min(1, dt * 10);
      }
      if (t.left <= 0) over = true;
    }
    // Everyone's in place early: no need to wait.
    if (s.targets.every((t) => t.fit > 0.9)) { s.held = (s.held ?? 0) + dt; if (s.held > 0.35) over = true; } else s.held = 0;
    if (over) {
      s.held = 0;
      let good = 0;
      for (const t of s.targets) {
        const points = t.fit > 0.85 ? 3 : t.fit > 0.62 ? 2 : t.fit > 0.4 ? 1 : 0;
        t.points = points;
        s.scores[t.player] += points;
        good += points;
        const y = 0.985 - 0.75 * t.size;
        if (points) events.push({ type: points === 3 ? 'burst' : 'correct', x: t.x, y, r: 0.14, player: t.player, points, color: '#8affc8', text: points === 3 ? 'Perfect! +3' : undefined });
        else events.push({ type: 'miss', x: t.x, y, text: 'so close' });
      }
      const mean = good / s.targets.length;
      if (mean >= 2) { s.run += 1; s.director.good(3); } else { s.run = 0; s.director.bad(1); }
      s.bestRun = Math.max(s.bestRun, s.run);
      s.done = CLOSE;
    }
    return events;
  },

  draw(s, kit) {
    for (const t of s.targets) {
      const k = clamp(t.left / t.time, 0, 1);
      const color = t.fit > 0.85 ? '#8affc8' : t.fit > 0.5 ? '#ffe28a' : '#ff9a8a';
      const y = 0.985 - 0.6 * t.size;
      kit.light(t.x, y, color, 0.5 + 0.6 * t.fit, 0.55);
      // Spots for the hands: two rings that fill in when a hand arrives.
      for (const h of [t.figure.left, t.figure.right]) {
        kit.ring(h.x, h.y, 0.034, color, { thick: 0.2, alpha: 0.95 });
        kit.spark(h.x, h.y, 0.05, color, 0.55);
      }
      if (s.done > 0) continue;
      const w = Math.min(0.3, kit.aspect * 0.6);
      const cx = s.targets.length > 1 ? clamp(t.x, w / 4 + 0.02, kit.aspect - w / 4 - 0.02) : kit.aspect / 2;
      const ww = s.targets.length > 1 ? w / 2 : w;
      kit.seg(cx - ww / 2, 0.2, cx + ww / 2, 0.2, 0.006, '#4a3a6a', { alpha: 0.6, glow: false });
      if (k > 0.02) kit.seg(cx - (ww / 2) * k, 0.2, cx + (ww / 2) * k, 0.2, 0.008, color);
    }
  },

  hud(s, players) {
    const name = s.targets[0]?.pose.name ?? '';
    return { scores: s.scores, showP2: players >= 2 || s.scores[1] > 0, center: name };
  },

  result(s, players) {
    const [a, b] = s.scores;
    const lines = [`${s.poses} shapes`, `best run ${s.bestRun}`];
    if (players >= 2 || b) lines.unshift(`${a} : ${b}`);
    return { headline: `${a + b} points`, headlineColor: null, lines, value: a + b };
  },

  bot(s, me) {
    const t = s.targets.find((q) => q.player === me.player);
    if (!t || t.time - t.left < 0.3) return { x: me.x };
    const p = t.pose;
    return { x: t.x, left: t.figure.left, right: t.figure.right, crouch: p.crouch ?? 0, lean: p.lean ?? 0, stance: p.stance ?? 0.075, signs: {} };
  },
};
