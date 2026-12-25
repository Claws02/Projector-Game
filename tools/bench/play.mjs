// Plays a round of any game with the built-in player(s), no browser needed.
// Used by the tests, by `npm run bench:games` and to set the star scores.

import { ShadowField } from '../../src/field.js';
import { meOf } from '../../src/game/ghost.js';
import { bodyDistanceMap, bodyParts, solveFigure } from '../../src/tracker/figure.js';
import { createPerson, stepPerson } from '../../src/tracker/sim.js';
import { targetHeight } from '../../src/framing.js';
import { seeded } from '../../src/app.js';

export const SHAPES = { phone: 393 / 852, tablet: 4 / 3, wide: 16 / 9 };

// idle: players stand still instead of playing (to see what doing nothing scores).
export function play(game, { aspect = SHAPES.phone, players = 1, seconds = game.duration, seed = 1, fps = 30, idle = false, onFrame } = {}) {
  const rng = seeded(seed * 7919);
  const size = targetHeight(aspect, players, game.bodyScale);
  const field = new ShadowField({ warp: false });
  field.resize(aspect);
  const people = Array.from({ length: players }, (_, k) => {
    const p = createPerson(k, 1, size);
    const x = aspect * (players > 1 ? (k ? 0.7 : 0.3) : 0.5);
    p.home = x;
    p.body.floor = 0.985;
    const dx = x - p.body.x;
    for (const j of ['left', 'right', 'footL', 'footR']) { p.body[j].x += dx; p.body[j].y += 0.025; }
    p.body.x = x;
    return p;
  });
  const hands = people.flatMap((_, k) => ['L', 'R'].map((side) => ({ key: `${k}${side}`, player: k, side, x: 0, y: 0, vx: 0, vy: 0, grip: false, gesture: 'None', fresh: true })));
  const state = game.create({ aspect, rng, players, handModel: true });
  const events = [];
  const dt = 1 / fps;
  const smooth = 1 - 0.5 ** (dt * 60);
  for (let i = 0; i < seconds * fps; i++) {
    const time = 1 + i * dt;
    const extra = game.shadowMap?.(state, field) ?? null;
    const bones = [];
    people.forEach((p, k) => {
      const goals = idle ? {} : game.bot(state, meOf(p.body, k, aspect, time)) ?? {};
      if (players > 1 && goals.x !== undefined && !['volley', 'silhouette'].includes(game.id)) goals.x = k === 0 ? Math.min(goals.x, aspect / 2 - 0.05) : Math.max(goals.x, aspect / 2 + 0.05);
      stepPerson(p, goals, time, dt / 2);
      stepPerson(p, goals, time, dt / 2);
      const j = solveFigure(p.body);
      bodyDistanceMap(bodyParts(j), field, field.dist[k]);
      for (const h of hands.filter((q) => q.player === k)) {
        const e = h.side === 'L' ? j.armL.end : j.armR.end;
        if (!h.fresh) { h.vx += ((e.x - h.x) / dt - h.vx) * smooth; h.vy += ((e.y - h.y) / dt - h.vy) * smooth; }
        h.fresh = false;
        h.x = e.x;
        h.y = e.y;
        h.gesture = goals.signs?.[h.side] ?? 'None';
        h.grip = h.gesture === 'Closed_Fist';
      }
      const [l, r] = hands.filter((q) => q.player === k);
      const arm = (a, b, v0, v1) => bones.push({ player: k, r: 0.02, ax: a.x, ay: a.y, bx: b.x, by: b.y, vax: v0[0], vay: v0[1], vbx: v1[0], vby: v1[1] });
      arm(j.shL, j.armL.mid, [p.vx, 0], [l.vx / 2, l.vy / 2]); arm(j.armL.mid, j.armL.end, [l.vx / 2, l.vy / 2], [l.vx, l.vy]);
      arm(j.shR, j.armR.mid, [p.vx, 0], [r.vx / 2, r.vy / 2]); arm(j.armR.mid, j.armR.end, [r.vx / 2, r.vy / 2], [r.vx, r.vy]);
      bones.push({ player: k, r: 0.05, ax: j.neck.x, ay: j.neck.y, bx: j.hip.x, by: j.hip.y, vax: p.vx, vay: 0, vbx: p.vx, vby: 0 });
    });
    field.bones = bones;
    field.dist[2].fill(0.4);
    if (extra) field.dist[2].set(extra);
    for (let q = 0; q < field.near.length; q++) field.near[q] = Math.min(field.dist[0][q], field.dist[1][q], field.dist[2][q]);
    const bodies = people.map((p, k) => ({ player: k, x: p.body.x, y: p.body.floor - 0.6 * size }));
    const occ = (x, y) => (field.sdf(x, y, 0) < 0 ? 0 : players > 1 && field.sdf(x, y, 1) < 0 ? 1 : -1);
    const input = { dt, time, aspect, field, occ, hands, bodies, players, rng, handModel: true };
    const evs = game.step(state, input);
    events.push(...evs);
    onFrame?.(state, input, evs);
  }
  return { state, events, result: game.result(state, players) };
}
