// The demo shadow: a figure that plays a game by itself, for people to copy.
// It runs the real game with the real rules, so what it shows is always true.
// The same player drives simulated games in tests, benches and films.

import { ShadowField } from '../field.js';
import { REACH, bodyDistanceMap, bodyParts, solveFigure, standing } from '../tracker/figure.js';
import { stepPerson } from '../tracker/sim.js';
import { targetHeight } from '../framing.js';

// What a game's bot() gets to know about the body it's moving (wall units).
export function meOf(body, player, aspect, time) {
  const sy = body.floor - 0.79 * body.size;
  return {
    player, time, aspect, x: body.x, size: body.size, floor: body.floor,
    reach: REACH * body.size, shoulderY: sy,
    left: { x: body.left.x, y: body.left.y }, right: { x: body.right.x, y: body.right.y },
    shoulder: (side) => ({ x: body.x + (side === 'left' ? -1 : 1) * 0.105 * body.size, y: sy }),
  };
}

export function createGhost({ aspect, size = 0.6, x = aspect / 2 }) {
  const field = new ShadowField({ warp: false });
  field.resize(aspect);
  const person = { k: 0, home: x, body: standing(x, size, 0.985), vel: { left: [0, 0], right: [0, 0] }, vx: 0 };
  const hands = ['L', 'R'].map((side) => ({ key: `0${side}`, player: 0, side, x: 0, y: 0, vx: 0, vy: 0, grip: false, gesture: 'None', fresh: true }));
  let parts = null;
  return {
    field, person, hands,
    get parts() { return parts; },
    // goals: from game.bot(). Returns the input a game's step() expects.
    step(goals, dt, time, rng, extra = null) {
      stepPerson(person, goals ?? {}, time, dt);
      const j = solveFigure(person.body);
      parts = bodyParts(j);
      bodyDistanceMap(parts, field, field.dist[0]);
      field.dist[1].fill(0.4);
      field.setGhostMaps(extra);
      const ends = { L: j.armL.end, R: j.armR.end };
      for (const h of hands) {
        const p = ends[h.side];
        if (!h.fresh && dt > 0) {
          h.vx += ((p.x - h.x) / dt - h.vx) * 0.5;
          h.vy += ((p.y - h.y) / dt - h.vy) * 0.5;
        }
        h.fresh = false;
        h.x = p.x;
        h.y = p.y;
        h.gesture = goals?.signs?.[h.side] ?? 'None';
        h.grip = h.gesture === 'Closed_Fist';
      }
      const bone = (a, b, r, va, vb) => ({ player: 0, r, ax: a.x, ay: a.y, bx: b.x, by: b.y, vax: va[0], vay: va[1], vbx: vb[0], vby: vb[1] });
      const vL = [hands[0].vx, hands[0].vy];
      const vR = [hands[1].vx, hands[1].vy];
      field.bones = [
        bone(j.shL, j.armL.mid, 0.02, [person.vx, 0], vL.map((v) => v / 2)), bone(j.armL.mid, j.armL.end, 0.02, vL.map((v) => v / 2), vL),
        bone(j.shR, j.armR.mid, 0.02, [person.vx, 0], vR.map((v) => v / 2)), bone(j.armR.mid, j.armR.end, 0.02, vR.map((v) => v / 2), vR),
        bone(j.neck, j.hip, 0.05, [person.vx, 0], [person.vx, 0]),
      ];
      return { dt, time, aspect, rng, field, occ: (x2, y2) => (field.sdf(x2, y2, 0) < 0 ? 0 : -1), hands,
        bodies: [{ player: 0, x: person.body.x, y: person.body.floor - 0.6 * person.body.size }], players: 1, handModel: true };
    },
    me: (time) => meOf(person.body, 0, aspect, time),
  };
}

// Bot helpers: reach for a point with whichever hand is closer, walking if needed.
export function reachFor(me, target, { lead = 0 } = {}) {
  const x = target.x + (target.vx ?? 0) * lead;
  const y = target.y + (target.vy ?? 0) * lead;
  const side = x < me.x ? 'left' : 'right';
  const s = me.shoulder(side);
  const flat = Math.sqrt(Math.max(0.0004, me.reach ** 2 - (y - s.y) ** 2));
  const g = { x: me.x, signs: { L: 'None', R: 'None' } };
  if (Math.abs(x - s.x) > flat * 0.92) g.x = clamp(x - Math.sign(x - me.x) * (flat * 0.8 + 0.105 * me.size), 0.06, me.aspect - 0.06);
  g[side] = { x, y };
  g.side = side;
  return g;
}
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// A game played by the demo shadow, shown on the wall before a round, on the
// "show me" reel and when nobody is around.
export function createDemo(game, { aspect, handModel = true, rng = Math.random }) {
  const ghost = createGhost({ aspect, size: targetHeight(aspect, 1, game.bodyScale) });
  const state = game.create({ aspect, rng, players: 1, handModel });
  let time = 0;
  return {
    game, ghost, state,
    get time() { return time; },
    step(dt) {
      time += dt;
      const extra = game.shadowMap?.(state, ghost.field) ?? null;
      const input = ghost.step(game.bot(state, ghost.me(time)), dt, time, rng, extra);
      return game.step(state, input);
    },
    // What to lay over the wall while the demo has it to itself.
    maps: () => ({ stand: ghost.field.dist[0], extra: game.shadowMap?.(state, ghost.field) ?? null }),
    draw(kit) {
      game.draw(state, kit);
      for (const h of ghost.hands) kit.ring(h.x, h.y, 0.02, '#ffe9b0', { thick: 0.2, alpha: 0.7 });
    },
  };
}
