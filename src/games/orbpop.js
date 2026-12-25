// Orb Pop: the original game. Touch orbs to pop them; gold orbs need both
// players; fists grab and throw orbs to smash others. Six quick pops in a row
// set off a chain that takes every orb nearby with it.

import { beginRound, createOrbField, stepOrbs } from '../game/orbs.js';
import { createDirector } from '../game/director.js';
import { reachFor } from '../game/ghost.js';
import { fadeIn, leaving, trail, versusHud, versusResult } from './common.js';

const COLORS = ['#5fd4ff', '#ff7ac0', '#b9a5ff', '#7affc4'];

export default {
  id: 'orbs',
  title: 'Orb Pop',
  icon: 'orb',
  scene: 'orbs',
  blurb: 'Swipe at the orbs to pop them. Six quick pops start a chain!',
  duoTip: 'Gold orbs need both of you.',
  pattern: { kind: 'dwell', hold: 1 },
  duration: 60,
  needsHandModel: false,
  show: 'opener',
  stars: { solo: [30, 65, 115], duo: [40, 80, 140] },

  create({ rng }) {
    const field = createOrbField({}, rng);
    beginRound(field);
    return { field, director: createDirector() };
  },

  step(s, input) {
    const d = s.director;
    d.step(input.dt);
    s.field.cfg.spawnEvery = d.pick(0.75, 0.28);
    s.field.cfg.maxOrbs = Math.round(d.pick(6, 11));
    s.field.cfg.speed = [d.pick(0.03, 0.12), d.pick(0.1, 0.34)];
    const events = stepOrbs(s.field, { ...input, scoring: true });
    for (const ev of events) {
      if (ev.type === 'pop') d.good(0.6);
      else if (ev.type === 'expire') d.bad(0.5);
    }
    return events;
  },

  draw(s, kit) {
    for (const o of s.field.orbs) {
      const alpha = fadeIn(o.age, 0.4) * leaving(o.life - o.age);
      const size = o.r * (0.7 + 0.3 * fadeIn(o.age, 0.4));
      const color = o.kind === 'gold' ? '#ffb03d' : COLORS[o.id % COLORS.length];
      if (kit.time < o.thrownUntil) trail(o, kit, color, alpha);
      kit.light(o.x, o.y, color, 0.42 * alpha, 0.34);
      (o.kind === 'gold' ? kit.gold : kit.orb)(o.x, o.y, size, color, { alpha, seed: o.phase });
      if (o.heldBy) kit.ring(o.x, o.y, o.r * 1.3, kit.PLAYERS[o.holder], { thick: 0.12 });
      if (o.kind !== 'gold') continue;
      // Show which player already touched it, so the other knows to go.
      o.touchedAt.forEach((at, p) => {
        if (s.field.time - at > 1.2) return;
        const a0 = p === 0 ? Math.PI / 2 : -Math.PI / 2;
        kit.ring(o.x, o.y, o.r * 1.35, kit.PLAYERS[p], { thick: 0.16, a0, a1: a0 + Math.PI });
      });
    }
  },

  hud(s, players) {
    const best = Math.max(...s.field.combo);
    return versusHud(s.field.scores, players, best >= 2 ? `${best + 1} in a row` : '');
  },

  result: (s, players) => versusResult(s.field.scores, players),

  bot(s, me) {
    const list = s.field.orbs.filter((o) => o.age > 0.25 && o.y < 0.92);
    if (!list.length) return {};
    const cost = (o) => Math.min(Math.hypot(o.x - me.left.x, o.y - me.left.y), Math.hypot(o.x - me.right.x, o.y - me.right.y)) + (o.y > 0.75 ? 0.3 : 0);
    const o = list.reduce((a, b) => (cost(b) < cost(a) ? b : a));
    return reachFor(me, o, { lead: 0.15 });
  },
};
