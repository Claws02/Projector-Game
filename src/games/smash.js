// Target Smash: grab a ball with a fist and throw it at the targets (or bat
// balls with your shadow). Bullseye 3, ring 1. Targets start to move as you warm up.

import { bounce, followHand, grabAndRelease, newBodyFields, touch, wallBounce } from '../game/physics.js';
import { createDirector } from '../game/director.js';
import { clamp, reachFor } from '../game/ghost.js';
import { fadeIn, leaving, trail, versusHud, versusResult } from './common.js';

const AMMO_R = 0.036;
const MAX_AMMO = 4;
const TARGET_R = 0.075;

export default {
  id: 'smash',
  title: 'Target Smash',
  icon: 'target',
  scene: 'smash',
  blurb: 'Make a fist to grab a ball. Open it to throw at a target!',
  batTip: 'Bat the balls into the targets!',
  pattern: { kind: 'grabThrow', speed: 0.7 },
  duration: 60,
  needsHandModel: false, // batting with your shadow works without hand tracking
  stars: { solo: [10, 22, 38], duo: [12, 26, 42] },

  create() {
    return { ammo: [], targets: [], scores: [0, 0], time: 0, ammoIn: 0, targetIn: 0.3, director: createDirector({ start: 0.1 }) };
  },

  step(s, input) {
    const { dt, aspect, hands, rng } = input;
    const events = [];
    const d = s.director;
    s.time += dt;
    d.step(dt);

    s.ammoIn -= dt;
    if (s.ammoIn <= 0 && s.ammo.filter((a) => !a.heldBy).length < MAX_AMMO) {
      s.ammoIn = 0.9;
      s.ammo.push({ x: AMMO_R + rng() * (aspect - 2 * AMMO_R), y: 0.42 + rng() * 0.25, vx: 0, vy: 0,
        r: AMMO_R, age: 0, phase: rng() * 9, ...newBodyFields() });
    }
    s.targetIn -= dt;
    if (s.targetIn <= 0 && s.targets.length < (d.level > 0.45 ? 3 : 2)) {
      s.targetIn = 1.1;
      const r = TARGET_R * d.pick(1.1, 0.8);
      s.targets.push({ x: r + rng() * (aspect - 2 * r), y: 0.17 + rng() * 0.25, r, age: 0, life: 8,
        sway: d.level > 0.35 ? d.pick(0.03, 0.14) : 0, phase: rng() * 6 });
    }

    const handByKey = grabAndRelease(s.ammo, hands, s.time, events);
    s.ammo = s.ammo.filter((a) => {
      a.age += dt;
      a.cooldown = Math.max(0, a.cooldown - dt);
      if (a.heldBy) {
        followHand(a, handByKey.get(a.heldBy), dt);
        a.age = Math.min(a.age, 8);
        return true;
      }
      if (!(s.time < a.thrownUntil)) {
        const k = 1 - 1.2 * dt; // resting balls slow down and wait to be picked up
        a.vx *= k;
        a.vy *= k;
      }
      a.x += a.vx * dt;
      a.y += a.vy * dt;
      wallBounce(a, aspect, { restitution: 0.8 });
      const nearFist = hands.some((h) => h.grip && Math.hypot(h.x - a.x, h.y - a.y) < 0.12);
      const hit = a.cooldown > 0 || a.age < 0.4 || nearFist ? null : touch(a, input);
      if (hit) {
        bounce(a, hit, { bounceKick: 0.35, maxSpeed: 1.8, touchCooldown: 0.3 });
        a.vx += hit.vx * 0.7;
        a.vy += hit.vy * 0.7 - 0.12;
        if (hit.moved) { // batting counts as a throw
          a.thrownBy = hit.player;
          a.thrownUntil = s.time + 1;
        }
        events.push({ type: 'nudge', x: a.x, y: a.y, player: hit.player });
      }
      return a.age < 14;
    });

    s.targets = s.targets.filter((t) => {
      t.age += dt;
      t.x0 ??= t.x;
      t.x = clamp(t.x0 + Math.sin(t.age * 1.6 + t.phase) * t.sway, t.r, aspect - t.r);
      for (const a of s.ammo) {
        if (a.heldBy || !(s.time < a.thrownUntil) || a.thrownBy < 0) continue;
        const dist = Math.hypot(a.x - t.x, a.y - t.y);
        if (dist >= t.r + a.r) continue;
        const points = dist < t.r * 0.4 + a.r * 0.5 ? 3 : 1;
        s.scores[a.thrownBy] += points;
        d.good(1.4);
        events.push({ type: 'pop', kind: points === 3 ? 'gold' : 'normal', color: '#ff5f6d', x: t.x, y: t.y, r: t.r,
          player: a.thrownBy, points, combo: points === 3 ? 4 : 0, label: points === 3 ? 'bullseye!' : '' });
        return false;
      }
      if (t.age >= t.life) {
        d.bad(0.6);
        events.push({ type: 'expire', x: t.x, y: t.y, r: t.r });
        return false;
      }
      return true;
    });
    return events;
  },

  draw(s, kit) {
    for (const t of s.targets) {
      const alpha = fadeIn(t.age) * leaving(t.life - t.age);
      kit.light(t.x, t.y, '#ff5f6d', 0.4 * alpha, 0.3);
      kit.target(t.x, t.y, t.r * (0.8 + 0.2 * fadeIn(t.age)), '#ff5f6d', { alpha });
    }
    for (const a of s.ammo) {
      const alpha = fadeIn(a.age) * (a.heldBy ? 1 : leaving(14 - a.age));
      const hot = s.time < a.thrownUntil;
      const color = hot && a.thrownBy >= 0 ? kit.PLAYERS[a.thrownBy] : '#8fb8ff';
      if (hot) trail(a, kit, color, alpha);
      kit.light(a.x, a.y, color, 0.35 * alpha, 0.26);
      kit.comet(a.x, a.y, a.r, color, { alpha, seed: a.phase });
      if (a.heldBy) kit.ring(a.x, a.y, a.r * 1.5, kit.PLAYERS[a.holder], { thick: 0.14 });
    }
  },

  hud: (s, players) => versusHud(s.scores, players),
  result: (s, players) => versusResult(s.scores, players),

  bot(s, me) {
    // Grab the nearest ball, carry it back, swing it toward a target, let go.
    const held = s.ammo.find((a) => a.heldBy && a.holder === me.player);
    const target = s.targets.find((t) => t.age > 0.3);
    if (held) {
      const side = held.heldBy.endsWith('L') ? 'left' : 'right';
      const S = side === 'left' ? 'L' : 'R';
      s.botAt ??= me.time;
      const t = me.time - s.botAt;
      const g = { x: me.x, signs: { [S]: 'Closed_Fist' } };
      if (!target) { g[side] = { x: me.x + (side === 'left' ? -0.15 : 0.15), y: me.shoulderY + 0.1 }; return g; }
      const sh = me.shoulder(side);
      const dx = target.x - sh.x;
      const dy = target.y - sh.y;
      const l = Math.hypot(dx, dy) || 1;
      if (t < 0.45) g[side] = { x: sh.x - (dx / l) * 0.12, y: sh.y - (dy / l) * 0.12 + 0.05 };
      else {
        g[side] = { x: sh.x + (dx / l) * me.reach * 1.2, y: sh.y + (dy / l) * me.reach * 1.2 };
        if (t > 0.56) g.signs[S] = 'Open_Palm';
        if (t > 1.2) s.botAt = null;
      }
      return g;
    }
    if (s.botAt && me.time - s.botAt < 0.9) return { x: me.x, left: me.left, right: me.right, signs: { L: 'Open_Palm', R: 'Open_Palm' } };
    s.botAt = null;
    const free = s.ammo.filter((a) => !a.heldBy && !(s.time < a.thrownUntil) && a.age > 0.3);
    if (!free.length) return {};
    const a = free.reduce((p, q) => (Math.abs(q.x - me.x) < Math.abs(p.x - me.x) ? q : p));
    const g = reachFor(me, a);
    const h = me[g.side];
    if (Math.hypot(h.x - a.x, h.y - a.y) < 0.16) g.signs[g.side === 'left' ? 'L' : 'R'] = 'Closed_Fist';
    return g;
  },
};
