// Simulated players, no camera needed: ?source=sim and the automated tests.
//
// Each player is a jointed figure that moves like a person: hands have a top
// speed and need time to arrive, feet step. By default the arms just swing. The
// app can give them goals (`sim.goals[k]`), which is how the built-in player
// plays every game for tests and films. Swinging and goals are both repeatable.

import { createGrid, downsampleInto } from '../shadows.js';
import { bodyParts, figureLandmarks, rasterizeBody, solveFigure, standing } from './figure.js';

export const SIM_FRAME = { width: 640, height: 480 };
const ASPECT = SIM_FRAME.width / SIM_FRAME.height;
const STEP = 1 / 120;
const HAND_SPEED = 3;     // body-heights/s a hand can reach (a quick adult swipe)
const WALK_SPEED = 0.9;

// script: per-player [enterAt, leaveAt] in seconds.
export function createSimTracker({ players = 2, gridW = 64, shapeW = 160, script, size = 0.8 } = {}) {
  const rows = (w) => Math.round(w / ASPECT);
  const timeline = script ?? [[1, Infinity], [4, Infinity]].slice(0, players);
  const t0 = performance.now() / 1000;
  const people = timeline.map((_, k) => createPerson(k, timeline.length, size));
  let lastT = 0;
  let clock = 0;

  const sim = {
    name: 'sim',
    frame: SIM_FRAME,
    goals: [null, null], // { left: {x, y}, right: {x, y}, x, crouch, signs: { L, R } } in camera heights
    people,
    get time() {
      return lastT;
    },

    // Moves everyone forward to time `now`.
    advance(now) {
      if (now < clock) clock = now;
      let n = 0;
      while (clock + STEP <= now + 1e-9 && n++ < 240) {
        clock += STEP;
        people.forEach((p, k) => stepPerson(p, sim.goals[k], clock, STEP));
      }
      if (n >= 240) clock = now;
    },

    detect(_video, now = performance.now() / 1000 - t0) {
      sim.advance(now);
      lastT = now;
      const detections = [];
      timeline.forEach(([enter, leave], k) => {
        if (now < enter || now >= leave) return;
        const joints = solveFigure(people[k].body);
        const shape = rasterizeBody(bodyParts(joints), shapeW, rows(shapeW), ASPECT, joints.B);
        detections.push({
          u: joints.neck.x / ASPECT,
          v: 0.45,
          landmarks: figureLandmarks(joints, ASPECT),
          mask: downsampleInto(createGrid(gridW, rows(gridW)), shape.data, shape.w, shape.h),
          shape,
        });
      });
      return { detections, fresh: true };
    },
  };
  return sim;
}

export function createPerson(k, count, size) {
  const x = ASPECT * (count > 1 ? (k === 0 ? 0.34 : 0.68) : 0.5);
  return { k, home: x, body: standing(x, size), vel: { left: [0, 0], right: [0, 0] }, vx: 0, step: 0 };
}

export function stepPerson(p, goal, t, dt) {
  const b = p.body;
  const B = b.size;
  const g = goal ?? swing(p, t); // {} means stand easy
  // Hips: walk toward the goal.
  const wantX = g.x ?? p.home;
  p.vx += ((wantX - b.x) * 36 - p.vx * 12) * dt;
  p.vx = Math.max(-WALK_SPEED, Math.min(WALK_SPEED, p.vx));
  b.x += p.vx * dt;
  b.crouch += ((g.crouch ?? 0) - b.crouch) * Math.min(1, dt * 9);
  b.lean += (Math.max(-0.3, Math.min(0.3, p.vx * 0.12 + (g.lean ?? 0))) - b.lean) * Math.min(1, dt * 8);
  // Hands: quick, but not instant.
  for (const side of ['left', 'right']) {
    const s = side === 'left' ? -1 : 1;
    const rest = { x: b.x + s * 0.17 * B, y: b.floor - 0.45 * B + Math.sin(t * 1.7 + p.k + s) * 0.006 };
    const to = g[side] ?? rest;
    const v = p.vel[side];
    const h = b[side];
    v[0] += ((to.x - h.x) * 260 - v[0] * 30) * dt;
    v[1] += ((to.y - h.y) * 260 - v[1] * 30) * dt;
    const speed = Math.hypot(v[0], v[1]);
    const max = HAND_SPEED * B;
    if (speed > max) { v[0] *= max / speed; v[1] *= max / speed; }
    h.x += v[0] * dt;
    h.y += v[1] * dt;
  }
  // Feet: step when the body has moved off them.
  const stance = (g.stance ?? 0.08) * B;
  for (const [foot, s] of [['footL', -1], ['footR', 1]]) {
    const f = b[foot];
    const want = b.x + s * stance + p.vx * 0.12;
    f.target ??= f.x;
    if (Math.abs(want - f.target) > 0.05 * B && !(b[s < 0 ? 'footR' : 'footL'].air > 0)) f.target = want;
    const left = f.target - f.x;
    f.air = Math.abs(left) > 0.004 ? 1 : 0;
    f.x += Math.sign(left) * Math.min(Math.abs(left), 3.4 * B * dt);
    f.y = b.floor - (f.air ? 0.025 * B * Math.min(1, Math.abs(left) / (0.04 * B)) : 0);
  }
}

// Default movement: both arms swing in wide arcs, so they pass over most of the wall.
function swing(p, t) {
  const b = p.body;
  const arm = (s) => {
    const a = -Math.PI / 2 + s * (0.5 + 0.95 * Math.sin(t * 2.2 + p.k + s));
    return { x: b.x + s * 0.105 * b.size + Math.cos(a) * 0.37 * b.size, y: b.floor - 0.79 * b.size + Math.sin(a) * 0.37 * b.size };
  };
  return { x: p.home + 0.16 * Math.sin(t * 0.6 + p.k * 2), left: arm(-1), right: arm(1) };
}

// Fake hand model: each player's right hand cycles through signs (a fist first,
// so it grabs and then throws as the arm swings); the left hand stays open.
const SIM_SIGNS = [['Closed_Fist', 1.2], ['Open_Palm', 1.2], ['Thumb_Up', 1.2], ['Victory', 1.2], ['Pointing_Up', 1.2]];
const SIM_CYCLE = SIM_SIGNS.reduce((s, [, d]) => s + d, 0);

export function simSign(t) {
  let at = ((t % SIM_CYCLE) + SIM_CYCLE) % SIM_CYCLE;
  for (const [sign, d] of SIM_SIGNS) {
    if (at < d) return sign;
    at -= d;
  }
  return 'None';
}

export function createSimHandTracker(sim) {
  return {
    name: 'sim-hands',
    detect(_video, detections) {
      const out = [];
      detections.forEach((d, k) => {
        const signs = sim.goals?.[k]?.signs;
        for (const [side, wrist] of [['L', 19], ['R', 20]]) {
          const p = d.landmarks[wrist];
          const auto = side === 'R' ? simSign(sim.time + k * 2) : 'Open_Palm';
          const gesture = sim.goals?.[k] ? signs?.[side] ?? 'None' : auto;
          out.push({ u: p.x, v: p.y, gesture, score: 0.9, landmarks: [] });
        }
      });
      return out;
    },
  };
}
