// The rules of the games that only a shadow can play, and of the home screen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GAMES, gameById } from '../src/games/index.js';
import { LOOP, SETS } from '../src/games/echo.js';
import { POSES } from '../src/games/silhouette.js';
import { HIT_SPEED, touch } from '../src/game/physics.js';
import { createDetector, stepDetector } from '../src/game/patterns.js';
import { SHOW_HOLD, createHome, handsUp, layoutHome, stepHome } from '../src/home.js';
import { REACH, solveFigure } from '../src/tracker/figure.js';
import { SHAPES, play } from '../tools/bench/play.mjs';

test('hits need a moving body part', () => {
  const at = (v) => touch({ x: 0.5, y: 0.5, r: 0.05 }, { field: { sdf: (_x, _y, p) => (p === 0 ? 0 : 1), normal: () => [0, -1], velocity: () => [v, 0] } });
  assert.equal(at(HIT_SPEED * 0.8).moved, false);
  assert.equal(at(HIT_SPEED * 1.2).moved, true);
});

test('echo: what you did one loop ago comes back and covers lights for you', () => {
  const g = gameById('echo');
  let withEcho = 0;
  play(g, { seconds: 45, onFrame: (s) => { if (s.gates.length > 2 && s.gates.every((q) => q.by >= 0) && s.gates.some((q) => q.by === 2)) withEcho += 1; } });
  assert.ok(withEcho > 10, 'sets with more lights than hands get cleared with an echo');
  assert.ok(SETS.some((x) => x.gates.length >= 4));
  assert.ok(LOOP >= 4 && LOOP <= 8);
});

test('pour: light only reaches the jar over an arm, and each full jar swaps the sides', () => {
  const g = gameById('pour');
  const sides = [];
  const { state } = play(g, { seconds: 30, onFrame: (s) => { if (sides.at(-1) !== s.lanes[0].side) sides.push(s.lanes[0].side); } });
  assert.ok(state.filled >= 4);
  assert.equal(sides.length, state.filled + 1);
  assert.equal(play(g, { seconds: 20, idle: true }).state.filled, 0);
});

test('pour: a second player who steps in late gets a stream of their own', () => {
  const g = gameById('pour');
  const s = g.create({ aspect: 1.5, rng: Math.random, players: 1 });
  assert.equal(s.lanes.length, 1);
  g.step(s, { dt: 0.03, aspect: 1.5, rng: Math.random, players: 2, bodies: [], hands: [], occ: () => -1 });
  assert.equal(s.lanes.length, 2);
});

test('silhouette: every pose is one a person can make', () => {
  const size = 0.64;
  for (const p of POSES) {
    for (const [side, h] of [['armL', p.l], ['armR', p.r]]) {
      const body = { x: 0.5, floor: 0.985, size, lean: p.lean ?? 0, crouch: p.crouch ?? 0, footL: { x: 0.45, y: 0.985 }, footR: { x: 0.55, y: 0.985 },
        left: { x: 0.5 + p.l[0] * size, y: 0.985 - p.l[1] * size }, right: { x: 0.5 + p.r[0] * size, y: 0.985 - p.r[1] * size } };
      const j = solveFigure(body);
      const want = { x: 0.5 + h[0] * size, y: 0.985 - h[1] * size };
      const off = Math.hypot(j[side].end.x - want.x, j[side].end.y - want.y);
      assert.ok(off < 0.1 * size, `${p.name} ${side}: hand ends ${(off / size).toFixed(2)} body heights off (reach ${REACH})`);
    }
  }
});

test('volley: on an upright wall the court stands up; on a wide one it lies across', () => {
  const g = gameById('volley');
  const make = (aspect) => g.create({ aspect, rng: Math.random, players: 1 });
  assert.equal(make(SHAPES.phone).up, true);
  assert.equal(make(SHAPES.wide).up, false);
});

const hand = (o) => ({ key: '0L', player: 0, side: 'L', x: 0, y: 0, vx: 0, vy: 0, grip: false, gesture: 'None', ...o });
const portal = { x: 0.2, y: 0.3, r: 0.05 };
const feed = (pattern, frames) => {
  const d = createDetector(pattern);
  let k = 0;
  for (const hands of frames) if (stepDetector(d, portal, { dt: 1 / 30, time: (k += 1) / 30, hands, players: 1 })) return k;
  return -1;
};
test('patterns: touch twice, sweep down and two hands each need exactly that', () => {
  const on = [hand({ x: 0.2, y: 0.3 })];
  const twice = [...Array(6).fill(on), ...Array(6).fill([]), ...Array(6).fill(on)];
  assert.ok(feed({ kind: 'tapTwice', window: 3 }, twice) > 0);
  assert.equal(feed({ kind: 'tapTwice', window: 3 }, Array(40).fill(on)), -1);
  assert.ok(feed({ kind: 'swipeDown', speed: 0.8 }, Array(5).fill([hand({ x: 0.2, y: 0.3, vy: 1.2 })])) > 0);
  assert.equal(feed({ kind: 'swipeDown', speed: 0.8 }, Array(5).fill([hand({ x: 0.2, y: 0.3, vy: -1.2 })])), -1);
  assert.ok(feed({ kind: 'twoHands', hold: 0.5 }, Array(30).fill([...on, hand({ key: '0R', side: 'R', x: 0.21, y: 0.31 })])) > 0);
  assert.equal(feed({ kind: 'twoHands', hold: 0.5 }, Array(30).fill(on)), -1);
});

const input = (o) => ({ dt: 1 / 30, time: 0, aspect: SHAPES.phone, occ: () => -1, hands: [], players: 1, ...o });
test('home: every game is on some page of an upright wall, away from resting hands', () => {
  const home = createHome(GAMES);
  const seen = new Set();
  for (let page = 0; page < 3; page++) {
    home.page = page;
    layoutHome(home, SHAPES.phone);
    for (const p of home.portals) {
      seen.add(p.id);
      for (const s of [-1, 1]) { // arms hanging down
        const d = Math.hypot(SHAPES.phone / 2 + s * 0.17 * 0.64 - p.hx, 0.985 - 0.45 * 0.64 - p.hy);
        assert.ok(d > p.r * 1.7 + 0.03, `${p.id} is ${d.toFixed(2)} from a resting hand`);
      }
    }
  }
  for (const g of GAMES) assert.ok(seen.has(g.id), g.id);
});

test('home: only the light being pointed at listens', () => {
  const home = createHome(GAMES);
  stepHome(home, input({}), { active: true });
  const a = home.portals[0];
  for (let k = 0; k < 10; k++) stepHome(home, input({ hands: [hand({ x: a.hx, y: a.hy + a.r * 0.6 })], time: k / 30 }), { active: true });
  assert.deepEqual(home.portals.filter((p) => p.det.progress > 0 || p.det.fallback > 0).map((p) => p.id), [a.id]);
});

test('home: raised hands start the show only after they have been down', () => {
  const home = createHome(GAMES);
  for (let t = 0; t < 3; t += 0.1) assert.equal(handsUp(true, home, 0.1), false, 'still up from leaving a game');
  handsUp(false, home, 0.1);
  let at = 0;
  while (!handsUp(true, home, 0.1)) at += 0.1;
  assert.ok(Math.abs(at - SHOW_HOLD) < 0.25);
});
