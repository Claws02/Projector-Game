// Gesture Says: copy the hand sign before time runs out. First to match scores
// 2, second 1. Watch out for "DON'T" prompts: hold still and win.
// Needs the hand-tracking model.

import { GESTURE_LABEL } from '../game/patterns.js';
import { versusHud, versusResult } from './common.js';

export const SIGNS = ['Closed_Fist', 'Open_Palm', 'Pointing_Up', 'Thumb_Up', 'Victory', 'ILoveYou'];
const HOLD = 0.25;      // s a sign must be held to count
const GAP = 0.7;        // s between prompts
const DONT_CHANCE = 0.2;

const nameOf = (sign) => GESTURE_LABEL[sign].split(' ').slice(0, -1).join(' ');
const emojiOf = (sign) => GESTURE_LABEL[sign].split(' ').at(-1);

export default {
  id: 'simon',
  title: 'Gesture Says',
  icon: 'star',
  scene: 'simon',
  blurb: 'Copy the hand sign, fast. If it says don\'t, keep still!',
  pattern: { kind: 'gesture', name: 'Thumb_Up', hold: 0.6 },
  duration: 60,
  needsHandModel: true,
  stars: { solo: [14, 28, 44], duo: [22, 45, 70] },

  create() {
    return { prompt: null, gapLeft: 1, round: 0, time: 0, scores: [0, 0], where: [null, null] };
  },

  step(s, { dt, hands, players, rng, aspect }) {
    const events = [];
    s.time += dt;
    for (const h of hands) s.where[h.player] = { x: h.x, y: h.y };
    const spot = (p) => s.where[p] ?? { x: aspect * (p ? 0.75 : 0.25), y: 0.6 };
    if (!s.prompt) {
      s.gapLeft -= dt;
      if (s.gapLeft > 0) return events;
      let sign = SIGNS[Math.floor(rng() * SIGNS.length)];
      if (sign === s.lastSign) sign = SIGNS[(SIGNS.indexOf(sign) + 1) % SIGNS.length];
      s.lastSign = sign;
      const window = Math.max(1.5, 4 - s.round * 0.15);
      s.prompt = {
        sign, window, left: window, age: 0,
        dont: s.round >= 3 && rng() < DONT_CHANCE,
        held: [0, 0], done: [false, false], matched: 0,
      };
      events.push({ type: 'prompt', sign, shown: true, say: `${s.prompt.dont ? "Don't! " : ''}${nameOf(sign)}` });
      return events;
    }

    const pr = s.prompt;
    pr.left -= dt;
    pr.age += dt;
    for (const p of [0, 1]) {
      if (pr.done[p]) continue;
      const showing = hands.some((h) => h.player === p && h.gesture === pr.sign);
      pr.held[p] = showing ? pr.held[p] + dt : 0;
      if (pr.held[p] < HOLD) continue;
      pr.done[p] = true;
      if (pr.dont) {
        s.scores[p] = Math.max(0, s.scores[p] - 1);
        events.push({ type: 'wrong', player: p, points: -1, ...spot(p) });
      } else {
        const points = pr.matched === 0 ? 2 : 1;
        pr.matched += 1;
        s.scores[p] += points;
        events.push({ type: 'correct', player: p, points, ...spot(p) });
      }
    }

    const everyoneDone = pr.done.filter(Boolean).length >= Math.max(1, players);
    if (pr.left <= 0 || (!pr.dont && everyoneDone)) {
      if (pr.dont) {
        for (const p of players >= 2 ? [0, 1] : [0]) {
          if (pr.done[p]) continue;
          s.scores[p] += 1;
          events.push({ type: 'correct', player: p, points: 1, ...spot(p) });
        }
      } else if (pr.matched === 0) {
        events.push({ type: 'miss', x: 0, y: 0 });
      }
      s.prompt = null;
      s.gapLeft = GAP;
      s.round += 1;
    }
    return events;
  },

  draw(s, kit) {
    const pr = s.prompt;
    const cx = kit.aspect / 2;
    if (!pr) return;
    const color = pr.dont ? '#ff6b6b' : '#9dff8a';
    const y = 0.27;
    const left = Math.max(0, pr.left / pr.window);
    const pop = Math.min(1, pr.age * 6);
    kit.light(cx, y, color, 1.1, 0.7);
    // The ring around the sign is the clock.
    kit.ring(cx, y, 0.118, color, { thick: 0.09, a0: -Math.PI / 2, a1: -Math.PI / 2 + Math.PI * 2 * Math.min(0.999, left) });
    kit.disc(cx, y, 0.1, [0.03, 0.02, 0.06], 0.82);
    kit.text(emojiOf(pr.sign), cx, y + 0.008, 0.12 * pop, { edge: 0, weight: 400 });
    if (pr.dont) {
      kit.seg(cx - 0.075, y + 0.075, cx + 0.075, y - 0.075, 0.009, '#ff4d4d');
      kit.text("DON'T!", cx, y + 0.165, 0.08, { color: '#ff8a7a' });
    } else kit.text(nameOf(pr.sign), cx, y + 0.165, 0.062);
    pr.done.forEach((d, p) => {
      if (d && s.where[p]) kit.ring(s.where[p].x, s.where[p].y, 0.06, kit.PLAYERS[p], { thick: 0.2 });
    });
  },

  hud: (s, players) => versusHud(s.scores, players),
  result: (s, players) => versusResult(s.scores, players),

  bot(s, me) {
    const pr = s.prompt;
    const up = pr && !pr.dont && pr.age > 0.45;
    const y = me.shoulderY - 0.02;
    return {
      x: me.x,
      right: { x: me.x + 0.24 * me.size, y: up ? y : y + 0.28 * me.size },
      signs: { L: 'None', R: up ? pr.sign : 'None' },
    };
  },
};
