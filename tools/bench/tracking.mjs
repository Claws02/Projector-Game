// How far does the shadow trail the person? Old tracking vs the current one, on
// the same simulated player, whose true position is known at every instant.
//   npm run bench:tracking
//
// The camera delay can't be measured without a phone, so the bench runs at
// three plausible values. Landmarks get 0.3% of frame height of random noise.

import { PlayerTracks } from '../../src/tracks.js';
import { ShadowField } from '../../src/field.js';
import { HandStates, palmsFromPose } from '../../src/handstate.js';
import { occupancyFn } from '../../src/shadows.js';
import { createSimTracker, SIM_FRAME } from '../../src/tracker/sim.js';
import { bodyDistance, bodyParts, solveFigure } from '../../src/tracker/figure.js';
import { IDENTITY } from '../../src/mapping.js';

const ASPECT = SIM_FRAME.width / SIM_FRAME.height;
const SECONDS = 14;
const seeded = (s) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
const gauss = (r) => Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r());

// The player keeps reaching for new spots, about two a second, each a good
// distance from where that hand was.
function reaches(seed) {
  const r = seeded(seed);
  const list = [];
  const at = { left: [0.5, 0.6], right: [0.83, 0.6] };
  for (let t = 0.5, k = 0; t < SECONDS; t += 0.4 + r() * 0.25, k++) {
    const side = k % 2 ? 'left' : 'right';
    const lo = side === 'left' ? 0.32 : 0.7;
    let x;
    let y;
    do { x = lo + r() * 0.3; y = 0.08 + r() * 0.55; } while (Math.hypot(x - at[side][0], y - at[side][1]) < 0.28);
    at[side] = [x, y];
    list.push({ t, side, x, y });
  }
  return (t) => {
    const g = { x: ASPECT / 2 };
    for (const p of list) if (p.t <= t) g[p.side] = p;
    return g;
  };
}

function run({ latency, tracks: opts, warp, seed = 5 }) {
  const sim = createSimTracker({ players: 1, script: [[0, Infinity]] });
  const plan = reaches(seed);
  const r = seeded(seed * 7);
  const tracks = new PlayerTracks(opts);
  const hands = new HandStates();
  const field = new ShadowField({ warp });
  field.resize(ASPECT);
  const queue = [];
  let wrong = 0;
  let truth = 0;
  let e2 = 0;
  let n = 0;
  const dots = [];
  const delays = [];
  for (let i = 0; i < SECONDS * 60; i++) {
    const t = i / 60;
    sim.goals[0] = plan(t);
    if (i % 2 === 0) {
      const { detections } = sim.detect(null, t);
      for (const d of detections) d.landmarks.forEach((p) => { p.x += gauss(r) * 0.003 / ASPECT; p.y += gauss(r) * 0.003; });
      queue.push({ time: t, detections });
    } else sim.advance(t);
    while (queue.length && queue[0].time + latency <= t + 1e-9) tracks.ingest(queue.shift());
    const slots = tracks.update(t, 1 / 60);
    if (t < 1 || !slots[0].active) continue;
    let occ;
    if (warp === null) occ = occupancyFn(slots, IDENTITY, ASPECT);
    else {
      field.update({ slots, H: IDENTITY, invH: IDENTITY });
      occ = (x, y) => field.occ(x, y);
    }
    const palms = palmsFromPose(slots).map((p) => ({ ...p, x: p.u * ASPECT, y: p.v }));
    const hs = hands.update(palms, [], t, 1 / 60);
    const joints = solveFigure(sim.people[0].body);
    for (const h of hs) {
      const arm = h.side === 'L' ? joints.armL : joints.armR;
      e2 += (h.x - arm.end.x) ** 2 + (h.y - arm.end.y) ** 2;
      n += 1;
    }
    if (i % 7 === 0) {
      const parts = bodyParts(joints);
      for (let y = 0.01; y < 1; y += 0.025) {
        for (let x = 0.01; x < ASPECT; x += 0.025) {
          const real = bodyDistance(parts, x, y, 0.016) < 0;
          const seen = occ(x, y) >= 0;
          if (real) truth += 1;
          if (real !== seen) wrong += 1;
        }
      }
    }
    // A dot three quarters of the way along every long reach: when does the real
    // hand cover it, and when does the shadow?
    const parts = bodyParts(joints);
    for (const side of ['left', 'right']) {
      const goal = plan(t)[side];
      if (!goal || goal.t <= t - 1 / 60 || goal.t > t) continue;
      const from = sim.people[0].body[side];
      if (Math.hypot(goal.x - from.x, goal.y - from.y) < 0.25) continue;
      const x = from.x + (goal.x - from.x) * 0.75;
      const y = from.y + (goal.y - from.y) * 0.75;
      if (bodyDistance(parts, x, y, 0.016) > 0.05 && occ(x, y) < 0) dots.push({ x, y, real: 0, seen: 0, until: t + 0.6 });
    }
    for (const d of dots) {
      if (t > d.until) continue;
      if (!d.real && bodyDistance(parts, d.x, d.y, 0.016) < 0) d.real = t;
      if (!d.seen && occ(d.x, d.y) >= 0) d.seen = t;
    }
  }
  for (const d of dots) if (d.real && d.seen) delays.push(d.seen - d.real);
  delays.sort((a, b) => a - b);
  return { delay: delays.reduce((a, b) => a + b, 0) / delays.length, dots: delays.length, missed: dots.filter((d) => d.real && !d.seen).length, shadow: wrong / truth, hand: Math.sqrt(e2 / n) };
}

export const VARIANTS = {
  old: { tracks: { filterType: 'oneeuro', filter: { minCutoff: 1, beta: 12, dCutoff: 1 }, maxLead: 0.1 }, warp: null },
  'better filter, no warp': { tracks: { blend: false }, warp: false },
  'filter + warp (now)': { tracks: { blend: false }, warp: true },
};

export function compare(latency, seeds = [5, 11]) {
  const out = {};
  for (const [name, v] of Object.entries(VARIANTS)) {
    const rs = seeds.map((seed) => run({ latency, ...v, seed }));
    out[name] = Object.fromEntries(Object.keys(rs[0]).map((k) => [k, rs.reduce((s, q) => s + q[k], 0) / rs.length]));
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  // On a 1.75 m person drawn 0.8 of the wall tall, 0.01 of the wall is 2.2 cm.
  const cm = (v) => `${((v / 0.8) * 175).toFixed(1)} cm`;
  for (const latency of [0.05, 0.07, 0.1]) {
    console.log(`\ncamera + model delay ${latency * 1000} ms`);
    for (const [name, o] of Object.entries(compare(latency))) {
      console.log(`  ${name.padEnd(24)} touch lands ${(o.delay * 1000).toFixed(0).padStart(3)} ms late (${o.dots} reaches, ${o.missed} missed)   hand off by ${cm(o.hand).padStart(8)}   shadow area wrong ${(o.shadow * 100).toFixed(1).padStart(5)}%`);
    }
  }
}
