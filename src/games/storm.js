// Shadow Storm: embers and stars fall faster and faster. Catch stars with your
// shadow (+1, more for a run of them). Rocks cost 2 if they land on you; dodge them,
// or punch them: a fast enough hit breaks a rock (+1).

import { touch } from '../game/physics.js';
import { createDirector } from '../game/director.js';
import { clamp } from '../game/ghost.js';
import { versusHud, versusResult } from './common.js';

const ROCK_POINTS = -2;
const PUNCH = 0.75;     // wall heights per second that breaks a rock
const WARN = 0.7; // s a rock's path glows before it falls

export default {
  id: 'storm',
  title: 'Shadow Storm',
  icon: 'rock',
  scene: 'storm',
  blurb: 'Catch the stars. Dodge the rocks, or punch them to bits!',
  pattern: { kind: 'punch', speed: 1.1 },
  duration: 60,
  needsHandModel: false,
  stars: { solo: [25, 60, 110], duo: [30, 70, 120] },

  create() {
    return { items: [], spawnIn: 0.5, time: 0, scores: [0, 0], run: [0, 0], director: createDirector({ start: 0.15 }) };
  },

  step(s, input) {
    const { dt, aspect, rng } = input;
    const events = [];
    const d = s.director;
    s.time += dt;
    d.step(dt * 1.5);
    s.spawnIn -= dt;
    if (s.spawnIn <= 0) {
      s.spawnIn = d.pick(0.75, 0.26) * Math.max(1, 1.5 - aspect * 0.6); // a narrow wall has less room to dodge
      const star = rng() < 0.6;
      const r = star ? 0.038 : 0.042 + rng() * 0.022;
      s.items.push({
        kind: star ? 'star' : 'rock',
        x: r + rng() * (aspect - 2 * r),
        y: -r * 1.5,
        vx: (rng() - 0.5) * 0.08,
        vy: d.pick(0.2, 0.62) * (0.85 + rng() * 0.4),
        r,
        wait: star ? 0 : WARN,
        spin: (rng() - 0.5) * 3,
        seed: rng() * 10,
      });
    }

    s.items = s.items.filter((it) => {
      if (it.wait > 0) { it.wait -= dt; return true; }
      it.x += it.vx * dt;
      it.y += it.vy * dt;
      if (it.y - it.r > 1) {
        if (it.kind === 'star') d.bad(0.25);
        return false;
      }
      const hit = it.y > 0 ? touch({ x: it.x, y: it.y, r: it.kind === 'rock' ? it.r * 0.75 : it.r }, input) : null;
      if (!hit) return true;
      const p = hit.player;
      if (it.kind === 'star') {
        s.run[p] += 1;
        const points = s.run[p] >= 5 ? 2 : 1;
        s.scores[p] += points;
        d.good(0.7);
        events.push({ type: 'pop', kind: points > 1 ? 'gold' : 'normal', color: '#ffe27a', x: it.x, y: it.y, r: it.r, player: p, points, combo: s.run[p] });
      } else if (Math.hypot(hit.vx, hit.vy) > PUNCH) {
        s.scores[p] += 1;
        d.good(0.8);
        events.push({ type: 'pop', kind: 'normal', color: '#ff8a4a', x: it.x, y: it.y, r: it.r * 1.4, player: p, points: 1, combo: 3, label: 'smash!' });
      } else {
        s.run[p] = 0;
        s.scores[p] = Math.max(0, s.scores[p] + ROCK_POINTS);
        d.bad(1.2);
        events.push({ type: 'hit', x: it.x, y: it.y, r: it.r, player: p, points: ROCK_POINTS });
      }
      return false;
    });
    return events;
  },

  draw(s, kit) {
    for (const it of s.items) {
      const rot = s.time * it.spin;
      if (it.wait > 0) {
        const k = 1 - it.wait / WARN;
        kit.light(it.x, 0.0, '#ff5a2a', 0.7 * k, 0.3);
        kit.spark(it.x, 0.02, 0.07 * k + 0.02, '#ff5a2a', k);
        continue;
      }
      if (it.kind === 'star') {
        kit.light(it.x, it.y, '#ffe27a', 0.45, 0.3);
        for (let k = 1; k < 4; k++) kit.spark(it.x - it.vx * 0.06 * k, it.y - it.vy * 0.06 * k, it.r * (1.2 - k * 0.22), '#ffd86a', 0.45 - k * 0.1);
        kit.star(it.x, it.y, it.r * 1.15, '#ffd86a', { rot });
      } else {
        kit.light(it.x, it.y, '#ff5a2a', 0.4, 0.26);
        kit.smoke(it.x, it.y - it.r * 0.8, '#ff4a1a', { r: 0.022, power: 0.05, vy: -0.1 });
        for (let k = 1; k < 5; k++) kit.spark(it.x - it.vx * 0.05 * k, it.y - it.vy * 0.05 * k - it.r * 0.4, it.r * (1.2 - k * 0.18), '#ff6a2a', 0.5 - k * 0.09);
        kit.rock(it.x, it.y, it.r * 1.1, '#ff5a2a', { rot, seed: it.seed });
      }
    }
  },

  hud(s, players) {
    const run = Math.max(...s.run);
    return versusHud(s.scores, players, run >= 5 ? `double stars x${run}` : '');
  },

  result: (s, players) => versusResult(s.scores, players, ' ★'),

  bot(s, me) {
    // Punch the rock that is about to land, with the arm that's nearer; the other
    // hand (or both, when it's quiet) goes for stars.
    const g = { x: me.x, signs: {} };
    const over = (i) => Math.abs(i.x - me.x) < 0.17 * me.size + 0.07;
    const rock = s.items.filter((i) => i.kind === 'rock' && i.wait <= 0 && over(i) && i.y < me.shoulderY + 0.1)
      .reduce((a, b) => (!a || b.y > a.y ? b : a), null);
    let busy = null;
    if (rock) {
      busy = rock.x < me.x ? 'left' : 'right';
      const meet = me.shoulderY - me.reach * 0.62;
      const eta = (meet - rock.y) / rock.vy;
      // Cock the fist low, then drive up through the rock.
      g[busy] = eta > 0.16 ? { x: rock.x, y: me.shoulderY - 0.02 } : { x: rock.x, y: meet - 0.1 };
    }
    const stars = s.items.filter((i) => i.kind === 'star' && i.y > 0.1 && i.y < 0.85);
    for (const side of ['left', 'right']) {
      if (side === busy) continue;
      const sh = me.shoulder(side);
      const near = stars.filter((i) => (side === 'left' ? i.x <= me.x + 0.04 : i.x >= me.x - 0.04))
        .reduce((a, b) => (!a || Math.hypot(b.x - sh.x, b.y - sh.y) < Math.hypot(a.x - sh.x, a.y - sh.y) ? b : a), null);
      if (near) g[side] = { x: near.x, y: near.y + near.vy * 0.15 };
      if (near && !rock && Math.abs(near.x - sh.x) > me.reach * 0.9) g.x = clamp(near.x - Math.sign(near.x - me.x) * me.reach * 0.7, 0.05, me.aspect - 0.05);
    }
    return g;
  },
};
