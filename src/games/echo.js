// Echo: the wall remembers your shadow and plays it back, so you can work with
// yourself. Rounds of light must all be covered at the same moment, and there are
// more of them than you have hands. Cover some, let the loop come round, and your
// echo keeps covering them while you take the rest.
//
// Every LOOP seconds the last loop becomes an echo that repeats in time. Clearing
// a set of gates frees the echoes and brings a harder set.

import { clamp } from '../game/ghost.js';
import { targetHeight } from '../framing.js';

export const LOOP = 5;          // s per loop
const RATE = 15;                // recorded frames per second (played back smoothly)
const FRAMES = LOOP * RATE;
const HOLD = 0.7;               // s all gates must be lit together
const SCALE = 127 / 0.4;

// Gate layouts on a unit wall: x is -1..1 from the middle (scaled to what arms can
// reach), y in body terms: 0 = floor, 1 = top of the head, 1.2 = raised hands.
export const SETS = [
  { gates: [[-0.8, 0.95], [0.8, 0.95]] },
  { gates: [[-0.8, 1.05], [0.8, 0.55]] },
  { gates: [[-0.85, 0.95], [0.85, 0.95], [0, 1.24]] },
  { gates: [[-0.85, 1.1], [0.85, 1.1], [-0.7, 0.45], [0.7, 0.45]] },
  { gates: [[-0.9, 0.8], [0.9, 0.8], [-0.4, 1.24], [0.4, 1.24]] },
  { gates: [[-0.85, 0.95], [0.85, 0.95]], orbit: 0.14 },
  { gates: [[-0.9, 1.1], [0.9, 0.5], [0, 1.26], [0.9, 1.1]] },
  { gates: [[-0.85, 1.12], [0.85, 1.12], [-0.85, 0.5], [0.85, 0.5], [0, 1.28]] },
  { gates: [[-0.85, 0.9], [0.85, 0.9], [0, 1.26]], orbit: 0.1 },
];
// How many echoes stay on the wall (older ones fade).
const keepFor = (n, players) => Math.min(4, Math.max(1, Math.ceil(n / (players >= 2 ? 3 : 2)) + 1));

function build(s, aspect, level, players) {
  const size = targetHeight(aspect, players);
  const def = SETS[level < SETS.length ? level : 3 + ((level - 3) % (SETS.length - 3))];
  const spread = Math.min(aspect / 2 - 0.06, 0.46 * size * (players >= 2 ? 1.7 : 1.02));
  const cx = aspect / 2;
  s.gates = def.gates.map(([x, y], k) => ({ hx: cx + x * spread, hy: 0.985 - y * size, x: 0, y: 0, r: 0.052, phase: k * 2.1, lit: 0, by: -1 }));
  s.orbit = def.orbit ?? 0;
  s.held = 0;
  place(s);
}

function place(s) {
  const a = (s.loopTime / LOOP) * Math.PI * 2;
  for (const g of s.gates) {
    g.x = g.hx + Math.cos(a + g.phase) * s.orbit * 0.5;
    g.y = g.hy + Math.sin(a + g.phase) * s.orbit;
  }
}

export default {
  id: 'echo',
  title: 'Echo',
  icon: 'echo',
  scene: 'echo',
  blurb: 'Cover every light at once. Your echo repeats your moves!',
  pattern: { kind: 'tapTwice', window: 3 },
  duration: 75,
  needsHandModel: false,
  signature: true,
  stars: { solo: [4, 8, 14], duo: [4, 9, 16] },

  create({ aspect, players }) {
    const s = { level: 0, score: 0, time: 0, loopTime: 0, loops: 0, echoes: [], rec: null, gates: [], held: 0, clearing: 0, players };
    build(s, aspect, 0, players);
    return s;
  },

  // The echoes, blended between recorded frames as distance maps so they move smoothly.
  shadowMap(s, field) {
    if (!s.echoes.length || s.clearing > 0) return null;
    const n = field.dw * field.dh;
    if (!s.map || s.map.length !== n) s.map = new Float32Array(n);
    s.map.fill(0.4);
    const f = (s.loopTime / LOOP) * FRAMES;
    const i0 = Math.floor(f) % FRAMES;
    const i1 = (i0 + 1) % FRAMES;
    const k = f - Math.floor(f);
    for (const e of s.echoes) {
      if (e.n !== n) continue;
      const a = i0 * n;
      const b = i1 * n;
      for (let q = 0; q < n; q++) {
        const v = (e.data[a + q] * (1 - k) + e.data[b + q] * k) / SCALE;
        if (v < s.map[q]) s.map[q] = v;
      }
    }
    return s.map;
  },

  step(s, input) {
    const { dt, aspect, field, players } = input;
    const events = [];
    s.time += dt;
    s.players = players;

    if (s.clearing > 0) {
      s.clearing -= dt;
      if (s.clearing <= 0) {
        s.level += 1;
        s.echoes = [];
        s.rec = null;
        s.loopTime = 0;
        build(s, aspect, s.level, players);
      }
      return events;
    }

    // Record this moment of the loop.
    if (field) {
      const n = field.dw * field.dh;
      if (!s.rec || s.rec.n !== n) s.rec = { n, data: new Int8Array(n * FRAMES), last: -1 };
      const at = Math.min(FRAMES - 1, Math.floor((s.loopTime / LOOP) * FRAMES));
      if (at !== s.rec.last) {
        const [d0, d1] = field.dist;
        for (let q = 0; q < n; q++) s.rec.data[at * n + q] = Math.max(-127, Math.min(127, Math.min(d0[q], d1[q]) * SCALE));
        for (let m = s.rec.last + 1; m < at; m++) s.rec.data.copyWithin(m * n, at * n, (at + 1) * n); // a skipped frame repeats
        s.rec.last = at;
      }
    }

    s.loopTime += dt;
    if (s.loopTime >= LOOP) {
      s.loopTime -= LOOP;
      s.loops += 1;
      if (s.rec && s.rec.last >= FRAMES * 0.8) {
        for (let m = s.rec.last + 1; m < FRAMES; m++) s.rec.data.copyWithin(m * s.rec.n, s.rec.last * s.rec.n, (s.rec.last + 1) * s.rec.n);
        s.echoes.push(s.rec);
        const keep = keepFor(s.gates.length, players) - 1;
        while (s.echoes.length > Math.max(1, keep)) s.echoes.shift();
        events.push({ type: 'loop', x: aspect / 2, y: 0.5 });
      }
      s.rec = null;
    }
    place(s);

    let all = true;
    for (const g of s.gates) {
      let by = -1;
      if (field) {
        const d = [field.sdf(g.x, g.y, 0), field.sdf(g.x, g.y, 1), field.sdf(g.x, g.y, 2)];
        const p = d.indexOf(Math.min(...d));
        if (d[p] < g.r * 0.35) by = p;
      } else by = input.occ(g.x, g.y);
      if (by >= 0 && g.by < 0) events.push({ type: 'nudge', x: g.x, y: g.y, player: Math.min(by, 1), color: '#b9a5ff' });
      g.by = by;
      g.lit = by >= 0 ? Math.min(1, g.lit + dt * 6) : Math.max(0, g.lit - dt * 5);
      if (by < 0) all = false;
    }
    s.held = all ? s.held + dt : Math.max(0, s.held - dt * 2);
    if (s.held >= HOLD) {
      const quick = s.loops - (s.loopsAtStart ?? 0) <= s.gates.length ? 1 : 0;
      s.loopsAtStart = s.loops;
      s.score += s.gates.length + quick;
      for (const g of s.gates) events.push({ type: 'burst', x: g.x, y: g.y, r: g.r, player: Math.max(0, Math.min(1, g.by)), color: '#d8c8ff' });
      events.push({ type: 'score', player: 0, x: aspect / 2, y: 0.42, text: `+${s.gates.length + quick}${quick ? ' quick!' : ''}` });
      s.clearing = 1.0;
      s.held = 0;
    }
    return events;
  },

  draw(s, kit) {
    const { aspect } = kit;
    const k = s.held / HOLD;
    if (s.clearing > 0) return;
    for (const g of s.gates) {
      const color = g.by === 2 ? '#b9a5ff' : g.by >= 0 ? kit.PLAYERS[g.by] : '#fff0c8';
      kit.light(g.x, g.y, color, 0.35 + 0.9 * g.lit, 0.32);
      kit.gate(g.x, g.y, g.r * (1.25 + 0.05 * Math.sin(s.time * 3 + g.phase)), color, g.lit > 0.5 ? Math.max(0.001, k) : 0, { alpha: 0.75 + 0.25 * g.lit });
      if (g.lit > 0.5) kit.smoke(g.x, g.y, color, { r: 0.03, power: 0.03 });
    }
    // The loop: a line of light that fills along the floor.
    const t = s.loopTime / LOOP;
    kit.seg(0.03, 0.965, aspect - 0.03, 0.965, 0.004, '#6a5aa8', { alpha: 0.5, glow: false });
    kit.seg(0.03, 0.965, 0.03 + (aspect - 0.06) * t, 0.965, 0.0065, '#b9a5ff');
    kit.spark(0.03 + (aspect - 0.06) * t, 0.965, 0.04, '#e8dcff', 1);
  },

  hud(s) {
    const lit = s.gates.filter((g) => g.by >= 0).length;
    return { scores: [s.score, 0], showP2: false, center: s.clearing > 0 ? 'All lit!' : `${lit} of ${s.gates.length} lit` };
  },

  result(s) {
    return { headline: `${s.score} lights`, headlineColor: null, lines: [`${s.level} set${s.level === 1 ? '' : 's'} cleared`], value: s.score };
  },

  // Holds a pair of gates for a full loop, then moves on to the pair no echo covers.
  bot(s, me) {
const turn = s.loops - (s.loopsAtStart ?? 0);
    if (s.players >= 2) { // each takes the gates on their side, two at a time
      const half = (g) => (g.hx < me.aspect / 2 - 0.02 ? 0 : g.hx > me.aspect / 2 + 0.02 ? 1 : turn % 2);
      const mine = s.gates.filter((g) => half(g) === me.player).sort((a, b) => a.hy - b.hy);
      const at = me.aspect / 2 + (me.player ? 1 : -1) * Math.max(0.11, Math.min(me.aspect * 0.22, 0.24));
      const g = { x: at, signs: {} };
      const two = mine.length > 2 ? [mine[turn % mine.length], mine[(turn + 1) % mine.length]] : mine;
      const [p, q] = [...two].sort((a, b) => a.x - b.x);
      if (p && q) { g.left = { x: p.x, y: p.y }; g.right = { x: q.x, y: q.y }; } else if (p) g[p.x < at ? 'left' : 'right'] = { x: p.x, y: p.y };
      return g;
    }
    const open = s.gates.map((g, k) => ({ g, k }));
    const pairs = [];
    const left = open.filter((o) => o.g.hx < me.aspect / 2 - 0.02).sort((a, b) => a.g.hy - b.g.hy);
    const right = open.filter((o) => o.g.hx > me.aspect / 2 + 0.02).sort((a, b) => a.g.hy - b.g.hy);
    const mid = open.filter((o) => Math.abs(o.g.hx - me.aspect / 2) <= 0.02);
    while (left.length || right.length) pairs.push([left.shift(), right.shift()]);
    for (const m of mid) pairs.push([m, null]);
    if (!pairs.length) return {};
    const [l, r] = pairs[turn % pairs.length];
    const g = { x: me.aspect / 2, signs: {} };
    if (l) g.left = { x: l.g.x, y: l.g.y };
    if (r) g.right = { x: r.g.x, y: r.g.y };
    const low = Math.max(l?.g.y ?? 0, r?.g.y ?? 0);
    if (low > me.shoulderY + me.reach * 0.8) g.crouch = clamp((low - me.shoulderY - me.reach * 0.8) / 0.18, 0, 0.8);
    return g;
  },
};
