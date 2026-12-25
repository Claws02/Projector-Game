// Shadow Volley: shadow pong. The harder you swing, the faster it goes.
//
// On a wide wall two players each defend the edge on their side, and a ball past
// your edge scores for the other player. Solo, the far edge is a wall.
//
// An upright wall is too narrow to play across (two people leave no gap for a
// ball), so the court stands up: you defend the floor and send the ball to the
// ceiling. Two players each own half the floor, and the ball comes down on the
// other half, so you play in turns.

import { PLAY_TOP, bounce, clampSpeed, touch } from '../game/physics.js';
import { trail, versusHud, versusResult } from './common.js';

const R = 0.045;
const MAX_SPEED = 2;
const FLOOR = 0.95;

function serve(s, aspect, rng, toward = 0) {
  const x = s.up ? aspect * (0.3 + 0.4 * rng()) : aspect / 2;
  Object.assign(s.ball, { x, y: s.up ? PLAY_TOP + 0.1 : 0.42, vx: 0, vy: 0, cooldown: 0, spin: 0 });
  s.serveIn = 1.1;
  s.serveDir = toward || (rng() < 0.5 ? -1 : 1);
  s.rally = 0;
}

// Which side each player defends, from where their body is right now. Two
// players always get different sides.
function sidesOf(bodies, up) {
  const side = [null, null];
  if (bodies.length >= 2) {
    const [a, b] = bodies;
    side[a.player] = a.x <= b.x ? 'left' : 'right';
    side[b.player] = a.x <= b.x ? 'right' : 'left';
  } else for (const b of bodies) side[b.player] = up ? 'floor' : 'left';
  return side;
}

export default {
  id: 'volley',
  title: 'Shadow Volley',
  icon: 'net',
  scene: 'volley',
  blurb: 'Guard your edge. Hit the ball back!',
  soloTip: 'Guard the glowing line. Hit the ball back!',
  pattern: { kind: 'twoTouch', window: 0.8 },
  duration: 60,
  needsHandModel: false,
  stars: { solo: [8, 16, 26], duo: [6, 15, 30] },

  create({ aspect, rng }) {
    const s = { ball: { r: R }, scores: [0, 0], rally: 0, bestRally: 0, serveIn: 1, serveDir: 1, lastHitter: -1, side: [null, null], heat: 0, up: aspect < 0.8 };
    serve(s, aspect, rng, -1);
    return s;
  },

  step(s, input) {
    const { dt, aspect, bodies, players, rng } = input;
    const events = [];
    const b = s.ball;
    const side = (s.side = sidesOf(bodies, s.up));
    s.heat = Math.min(1, s.rally / 12);

    if (s.serveIn > 0) {
      s.serveIn -= dt;
      if (s.serveIn <= 0 && s.up) {
        b.vy = 0.34;
        b.vx = (rng() - 0.5) * 0.3 * aspect + (players >= 2 ? s.serveDir * aspect * 0.12 : 0);
      } else if (s.serveIn <= 0) {
        b.vx = 0.36 * s.serveDir * Math.max(0.7, Math.min(1.7, aspect));
        b.vy = (rng() - 0.5) * 0.35;
      }
      return events;
    }

    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.y < PLAY_TOP + b.r) {
      b.y = PLAY_TOP + b.r;
      b.vy = Math.abs(b.vy);
      if (s.up) events.push({ type: 'nudge', x: b.x, y: PLAY_TOP });
    }
    if (!s.up && b.y > 0.94 - b.r) { b.y = 0.94 - b.r; b.vy = -Math.abs(b.vy); }

    b.cooldown = Math.max(0, b.cooldown - dt);
    // Only a ball coming at you can be returned, so it never sticks to a body.
    const hit = b.cooldown > 0 ? null : touch(b, input);
    if (hit && (!s.up || b.vy > 0)) this.back(s, hit, input, events);

    if (s.up || players < 2) {
      // The sides without a player are walls.
      if (b.x > aspect - b.r) { b.vx = -Math.abs(b.vx); b.x = aspect - b.r; events.push({ type: 'nudge', x: aspect, y: b.y }); }
      if (s.up && b.x < b.r) { b.vx = Math.abs(b.vx); b.x = b.r; events.push({ type: 'nudge', x: 0, y: b.y }); }
    }
    const out = s.up ? (b.y > FLOOR + b.r ? (players < 2 ? 'floor' : b.x < aspect / 2 ? 'left' : 'right') : null)
      : b.x < -b.r ? 'left' : b.x > aspect + b.r ? 'right' : null;
    if (out) {
      const defender = side[0] === out ? 0 : side[1] === out ? 1 : -1;
      const scorer = players >= 2 && defender >= 0 ? 1 - defender : -1;
      const at = s.up ? { x: b.x, y: 0.85 } : { x: out === 'left' ? 0.12 : aspect - 0.12, y: Math.min(0.85, b.y) };
      if (scorer >= 0) {
        s.scores[scorer] += 1;
        events.push({ type: 'score', player: scorer, ...at, text: 'point!' });
      } else {
        events.push({ type: 'miss', ...at });
      }
      serve(s, aspect, rng, players < 2 ? -1 : 0);
    }
    return events;
  },

  // A hit sends the ball away from the edge you guard.
  back(s, hit, { aspect, players }, events) {
    const b = s.ball;
    const away = s.side[hit.player] === 'right' ? -1 : 1;
    if (!s.up && b.vx * away >= 0 && players < 2 && Math.abs(b.vx) >= 0.05) return;
    const cameDown = b.x;
    bounce(b, hit, { bounceKick: 0.12, maxSpeed: MAX_SPEED, touchCooldown: 0.35 });
    const swing = Math.min(1, Math.hypot(hit.vx, hit.vy) / 1.6);
    if (s.up) {
      b.vy = -Math.max(0.42 + 0.02 * s.rally + 0.4 * swing, 0.42);
      // Where the ball meets you steers it; with two players it always goes over.
      const flight = (2 * (b.y - PLAY_TOP)) / -b.vy;
      b.vx = players >= 2
        ? (aspect * (away > 0 ? 0.72 : 0.28) - b.x) / flight + hit.nx * 0.05
        : Math.max(-0.4, Math.min(0.4, hit.nx * 0.16 + hit.vx * 0.22 + (aspect / 2 - cameDown) * 0.2));
    } else {
      const base = 0.36 + 0.022 * s.rally + 0.35 * swing;
      b.vx = away * Math.max(base, Math.abs(b.vx) * 0.6) * Math.max(0.7, Math.min(1.7, aspect));
      b.vy = Math.max(-0.75, Math.min(0.75, b.vy * 0.6 + hit.vy * 0.25));
    }
    clampSpeed(b, MAX_SPEED);
    s.lastHitter = hit.player;
    if (hit.moved) { // a ball that lands on someone standing still comes back, but earns nothing
      s.rally += 1;
      s.bestRally = Math.max(s.bestRally, s.rally);
      if (players < 2) s.scores[hit.player] += 1; // solo: every return scores
    }
    events.push({ type: hit.moved ? 'bounce' : 'nudge', x: b.x, y: b.y, player: hit.player, count: s.rally });
  },

  draw(s, kit) {
    const { aspect } = kit;
    // Each defended edge is a line of that player's light.
    for (const p of [0, 1]) {
      const side = s.side[p];
      if (!side) continue;
      if (s.up) {
        const x0 = side === 'right' ? aspect / 2 + 0.01 : 0;
        const x1 = side === 'left' ? aspect / 2 - 0.01 : aspect;
        kit.seg(x0, FLOOR + 0.02, x1, FLOOR + 0.02, 0.007, kit.PLAYERS[p]);
        kit.light((x0 + x1) / 2, FLOOR, kit.PLAYERS[p], 0.3, 0.35);
        continue;
      }
      const x = side === 'left' ? 0.004 : aspect - 0.004;
      kit.seg(x, PLAY_TOP, x, 0.93, 0.007, kit.PLAYERS[p]);
      kit.light(x, 0.5, kit.PLAYERS[p], 0.35, 0.45);
    }
    if (s.up) kit.seg(0.01, PLAY_TOP, aspect - 0.01, PLAY_TOP, 0.004, '#d8cfc0', { alpha: 0.5, glow: false });
    else if (!s.side[1] && s.side[0]) kit.seg(aspect - 0.004, PLAY_TOP, aspect - 0.004, 0.93, 0.004, '#d8cfc0', { alpha: 0.5, glow: false });
    const b = s.ball;
    const color = s.heat > 0.66 ? '#ff7a3d' : s.heat > 0.33 ? '#ffc34d' : '#fff0b8';
    kit.light(b.x, b.y, color, 0.8 + s.heat, 0.55);
    if (s.serveIn > 0) kit.ring(b.x, b.y, b.r * (1.3 + Math.max(0, s.serveIn) * 1.6), color, { alpha: 0.7, thick: 0.08 });
    else {
      trail(b, kit, color);
      kit.smoke(b.x, b.y, color, { r: 0.025, power: 0.05 + 0.1 * s.heat, vx: b.vx * 0.3, vy: b.vy * 0.3 });
    }
    kit.comet(b.x, b.y, b.r, color);
  },

  hud(s, players) {
    return versusHud(s.scores, players, s.rally >= 2 ? `rally ${s.rally}` : ' ');
  },

  result(s, players) {
    if (players >= 2) {
      const r = versusResult(s.scores, players);
      r.lines[1] = `longest rally ${s.bestRally}`;
      return { ...r, value: s.bestRally };
    }
    return { headline: `${s.scores[0]} returns`, headlineColor: 0, lines: [`longest rally ${s.bestRally}`], value: s.scores[0] };
  },

  bot(s, me) {
    const b = s.ball;
    const mine = s.side[me.player] ?? 'left';
    if (s.up) {
      const home = mine === 'left' ? 0.3 : mine === 'right' ? 0.7 : 0.5;
      const g = { x: home * me.aspect, signs: {} };
      const ours = mine === 'floor' || (mine === 'left') === b.x < me.aspect / 2;
      if (b.vy <= 0 || !ours) return g;
      const meet = me.shoulderY - me.reach * 0.55; // swing up through it above the head
      const eta = (meet - b.y) / b.vy;
      const at = b.x + b.vx * Math.max(0, eta);
      const side = at < me.x ? 'left' : 'right';
      g[side] = eta > 0.14 ? { x: at, y: me.shoulderY - 0.03 } : { x: at, y: meet - 0.08 };
      return g;
    }
    const dir = mine === 'left' ? 1 : -1;
    const inset = 0.32 * me.size + 0.03;
    const guard = mine === 'left' ? inset : me.aspect - inset;
    const coming = b.vx * dir < 0;
    const g = { x: guard, signs: {} };
    const px = guard + dir * (0.105 * me.size + me.reach * 0.6);
    const eta = coming && Math.abs(b.vx) > 0.05 ? Math.max(0, (px + dir * R - b.x) / b.vx) : 9;
    let y = b.y + b.vy * Math.min(eta, 3);
    if (y < PLAY_TOP + R) y = 2 * (PLAY_TOP + R) - y;
    if (y > 0.94 - R) y = 2 * (0.94 - R) - y;
    // Hold the hand back at the right height, then push through the ball.
    g[mine === 'left' ? 'right' : 'left'] = { x: eta < 0.16 ? px + dir * 0.07 : px - dir * 0.05, y: Math.max(0.1, Math.min(0.92, y)) };
    if (y > me.shoulderY + me.reach * 0.9) g.crouch = 0.6;
    return g;
  },
};
