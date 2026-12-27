// Shadow Beat: the music is the game. Lights wait where your hands can reach and a
// ring closes on each one; be there when it lands. Some lights are held and followed,
// some come in pairs, and a bar of light at head height has to be ducked under.
//
// The clock is the song's own (input.song, in beats, from the audio clock), so what
// you see lands on what you hear, however late a frame is. Without sound the game
// counts by itself.

import { createDirector } from '../game/director.js';
import { targetHeight } from '../framing.js';
import { SONGS } from '../audio/music.js';
import { bodyOf, fadeIn, versusHud } from './common.js';

const AHEAD = 2.4;       // beats a light is on the wall before it lands
export const WINDOW = 0.42;  // beats early or late that still count (0.23 s)
export const PERFECT = 0.2;  // beats (0.11 s)
const EARLY = 1.1;       // arriving this long before and staying counts too, as "good"
const DUCK = 0.86;       // the bar's height, in body heights: a standing head reaches 1

// Where lights can be: x -1..1 (scaled to the reach of an arm), y in body heights.
const SPOTS = {
  L: [-1, 0.92], R: [1, 0.92], UL: [-0.72, 1.1], UR: [0.72, 1.1],
  DL: [-1, 0.66], DR: [1, 0.66], T: [0, 1.2],
};
// Two bars each: [beat, spot]            touch it as the ring lands
//                [beat, spot, to, beats] touch it, then follow it
//                [beat, 'duck']
export const PHRASES = [
  [
    [[0, 'L'], [2, 'R'], [4, 'L'], [6, 'R']],
    [[0, 'R'], [2, 'L'], [4, 'UR'], [6, 'UL']],
    [[0, 'UL'], [2, 'UR'], [4, 'L'], [4, 'R']],
    [[0, 'L'], [1, 'R'], [4, 'R'], [5, 'L']],
  ],
  [
    [[0, 'L'], [1, 'R'], [2, 'L'], [4, 'UR'], [5, 'UL'], [6, 'UR']],
    [[0, 'DL', 'UL', 2], [4, 'DR', 'UR', 2]],
    [[0, 'L'], [0, 'R'], [2, 'UL'], [2, 'UR'], [5, 'duck']],
    [[0, 'T'], [2, 'L'], [3, 'R'], [4, 'T'], [6, 'L'], [6, 'R']],
    [[0, 'R'], [1, 'L'], [3, 'duck'], [6, 'UL'], [6, 'UR']],
  ],
  [
    [[0, 'L'], [1, 'R'], [2, 'UL'], [3, 'UR'], [4, 'L'], [4.5, 'R'], [6, 'T']],
    [[0, 'UL', 'DL', 2], [2, 'UR', 'DR', 2], [5, 'duck'], [7, 'T']],
    [[0, 'DL', 'UL', 3], [0, 'DR', 'UR', 3], [4, 'L'], [5, 'R'], [6, 'L'], [7, 'R']],
    [[0, 'duck'], [2, 'UL'], [2, 'UR'], [4, 'duck'], [6, 'UL'], [6, 'UR']],
    [[0, 'R'], [0.5, 'L'], [2, 'R'], [2.5, 'L'], [4, 'DR', 'UR', 2], [6.5, 'UL']],
  ],
];

const wrap = (v, n) => v - Math.round(v / n) * n;

// A spot on the wall for one of the players.
function placeOf(s, spot, player) {
  const [x, y] = SPOTS[spot];
  const { aspect, duo } = s;
  const { size, neck, x: at } = s.bodies[player];
  const up = (h) => Math.max(0.2, neck + (0.8 - h) * size); // a height on this body
  let wx;
  if (!duo) {
    const reach = Math.min(aspect / 2 - 0.058, 0.47 * size);
    const free = aspect / 2 - 0.058 - reach;
    wx = aspect / 2 + Math.max(-free, Math.min(free, at - aspect / 2)) + x * reach;
  } else {
    const mid = player ? Math.max(aspect * 0.6, Math.min(aspect * 0.8, at)) : Math.max(aspect * 0.2, Math.min(aspect * 0.4, at));
    if (aspect < 0.8) { // two on an upright phone: only the outside and overhead are free
      const out = player ? 1 : -1;
      wx = x === 0 ? mid : Math.sign(x) === out ? (player ? aspect - 0.052 : 0.052) : mid - out * 0.05;
      if (Math.sign(x) === -out) return { x: wx, y: up(1.17) };
    } else wx = mid + x * Math.min(aspect / 4 - 0.055, 0.45 * size);
  }
  return { x: Math.max(0.05, Math.min(aspect - 0.05, wx)), y: up(y) };
}

function addPhrase(s, at, rng) {
  const tier = s.phrases === 0 ? 0 : s.director.level < 0.3 ? 0 : s.director.level < 0.62 ? 1 : 2;
  const list = PHRASES[tier];
  let k = s.phrases === 0 ? 0 : Math.floor(rng() * list.length);
  if (list[k] === s.last) k = (k + 1) % list.length;
  s.last = list[k];
  s.phrases += 1;
  for (const [beat, spot, to, beats] of list[k]) {
    if (spot === 'duck') {
      s.notes.push({ kind: 'duck', t: at + beat, beats: 0, y: Math.max(...s.bodies.slice(0, s.duo ? 2 : 1).map((b) => b.neck + (0.8 - DUCK) * b.size)), done: [0, 0], seen: 0 });
      continue;
    }
    for (let player = 0; player < (s.duo ? 2 : 1); player++) {
      const a = placeOf(s, spot, player);
      const b = to ? placeOf(s, to, player) : null;
      s.notes.push({ kind: beats ? 'hold' : 'tap', t: at + beat, x: a.x, y: a.y, from: a, to: b, beats: beats ?? 0, player, on: null, since: null, hit: false, fed: 0, seed: rng() * 9 });
    }
  }
}

export default {
  id: 'beat',
  title: 'Shadow Beat',
  icon: 'beat',
  scene: 'beat',
  blurb: 'Touch each light just as its ring closes. Hit the beat!',
  pattern: { kind: 'wave', speed: 0.5, count: 3 },
  duration: 60,
  needsHandModel: false,
  stars: { solo: [30, 75, 120], duo: [55, 140, 230] },

  create({ aspect, players }) {
    const duo = players >= 2;
    const size = targetHeight(aspect, players);
    const bodies = [0, 1].map((k) => ({ size, neck: 0.985 - 0.8 * size, x: aspect * (duo ? (k ? 0.7 : 0.3) : 0.5), sure: 0 }));
    return { aspect, duo, bodies, pos: -2, offset: null, next: 0, notes: [], scores: [0, 0], runs: [0, 0], best: 0, phrases: 0, perfect: 0, landed: 0,
      time: 0, bpm: SONGS.beat.bpm, director: createDirector({ start: 0.12, rise: 0.02, drop: 0.05, drift: 0.003 }) };
  },

  step(s, input) {
    const { dt, field, occ, rng, song } = input;
    const events = [];
    s.time += dt;
    s.pos += (dt * s.bpm) / 60;
    if (song !== undefined && song !== null) {
      s.offset ??= song - s.pos - wrap(song - s.pos, 4); // start in step with the bars
      const err = wrap(song - s.offset - s.pos, 4);
      s.pos += Math.abs(err) > 0.5 ? err * 0.2 : err * Math.min(1, dt * 5);
    }
    s.director.step(dt);
    s.bodies.forEach((b, k) => { // learn everyone's size at once, then follow slowly (a duck isn't shrinking)
      const now = bodyOf(field, k);
      if (!now) return;
      const a = Math.min(1, dt * (b.sure < 0.5 ? 12 : 0.5));
      b.sure += dt;
      for (const key of ['size', 'neck', 'x']) b[key] += (now[key] - b[key]) * a;
    });
    while (s.time > 0.4 && s.next < s.pos + AHEAD + 1) { addPhrase(s, s.next, rng); s.next += 8; }

    const inside = (x, y, p, r) => (field ? field.sdf(x, y, p) < r : occ(x, y) === p);
    s.notes = s.notes.filter((n) => {
      const until = n.t - s.pos;
      if (until > AHEAD) return true;
      if (n.kind === 'duck') return stepDuck(s, n, until, input, events);

      if (n.kind === 'hold' && n.hit) { // follow it
        const k = Math.min(1, -until / n.beats);
        const e = k * k * (3 - 2 * k);
        n.x = n.from.x + (n.to.x - n.from.x) * e;
        n.y = n.from.y + (n.to.y - n.from.y) * e;
        n.touching = inside(n.x, n.y, n.player, 0.045);
        while (-until >= (n.fed + 1) * 0.5 && n.fed < n.beats * 2) {
          n.fed += 1;
          if (n.touching) { s.scores[n.player] += 1; events.push({ type: 'feed', x: n.x, y: n.y, player: n.player, n: n.fed }); }
        }
        return -until < n.beats;
      }

      const touching = inside(n.x, n.y, n.player, 0.022);
      n.on ??= touching;                          // already there when it appeared: move away first
      if (touching && !n.on) n.since = s.pos;
      if (!touching) n.since = null;
      n.on = touching;
      let quality = 0;
      if (n.since !== null) {
        const off = Math.abs(n.since - n.t);
        if (off <= WINDOW) quality = off <= PERFECT ? 2 : 1;
        else if (n.since >= n.t - EARLY && until <= 0) quality = 1; // came early and waited
      }
      if (quality) {
        s.runs[n.player] += 1;
        s.best = Math.max(s.best, s.runs[n.player]);
        s.landed += 1;
        if (quality === 2) s.perfect += 1;
        const bonus = s.runs[n.player] >= 10 ? 1 : 0;
        s.scores[n.player] += quality + bonus;
        s.director.good(quality / 2);
        events.push({ type: 'pop', x: n.x, y: n.y, r: 0.05, player: n.player, points: quality + bonus, combo: s.runs[n.player], color: quality === 2 ? '#fff2c0' : undefined });
        if (s.runs[n.player] % 20 === 0) events.push({ type: 'burst', x: n.x, y: n.y, r: 0.09, player: n.player, color: '#ffd36b', text: `${s.runs[n.player]} in a row!` });
        n.hit = true;
        return n.kind === 'hold';
      }
      if (until < -WINDOW) {
        s.runs[n.player] = 0;
        s.director.bad();
        events.push({ type: 'expire', x: n.x, y: n.y, r: 0.05 });
        return false;
      }
      return true;
    });
    return events;
  },

  draw(s, kit) {
    const { aspect } = kit;
    for (const n of s.notes) {
      const until = n.t - s.pos;
      if (until > AHEAD) continue;
      const alpha = fadeIn(AHEAD - until, 0.5);
      const near = Math.max(0, Math.min(1, 1 - until / AHEAD));
      if (n.kind === 'duck') {
        const c = '#ff6b9a';
        kit.seg(0.02, n.y, aspect - 0.02, n.y, 0.006 + 0.012 * near ** 3, c, { alpha: alpha * (0.35 + 0.65 * near) });
        kit.light(aspect / 2, n.y, c, 0.7 * near ** 2, 0.4);
        // Two arrows come down onto the bar as it lands.
        for (const x of [aspect * 0.16, aspect * 0.84]) {
          const y = n.y - 0.035 - 0.12 * Math.max(0, until / AHEAD);
          kit.seg(x - 0.028, y - 0.028, x, y, 0.006, c, { alpha });
          kit.seg(x + 0.028, y - 0.028, x, y, 0.006, c, { alpha });
        }
        kit.text('Duck!', aspect / 2, n.y - 0.05, 0.06, { color: '#ffb0c8', alpha });
        continue;
      }
      const color = s.duo ? kit.PLAYERS[n.player] : n.x < aspect / 2 - 0.01 ? '#5fe0ff' : n.x > aspect / 2 + 0.01 ? '#ff8fd0' : '#ffe27a';
      if (n.kind === 'hold') {
        kit.seg(n.from.x, n.from.y, n.to.x, n.to.y, 0.011, color, { alpha: alpha * 0.4, flat: true });
        kit.ring(n.to.x, n.to.y, 0.034, color, { alpha: alpha * 0.6, thick: 0.18 });
      }
      kit.light(n.x, n.y, color, 0.25 + 0.7 * near ** 3, 0.3);
      if (n.hit) {
        kit.comet(n.x, n.y, n.touching ? 0.05 : 0.034, color, { seed: n.seed });
        if (n.touching) kit.smoke(n.x, n.y, color, { r: 0.03, power: 0.06 });
        continue;
      }
      kit.orb(n.x, n.y, 0.034 + 0.012 * near ** 4, color, { alpha, seed: n.seed });
      kit.ring(n.x, n.y, 0.05 + 0.11 * Math.max(0, until / AHEAD), color, { alpha: alpha * (0.4 + 0.6 * near), thick: 0.08 + 0.10 * near });
    }
    // The beat, along the floor.
    for (let k = 0; k < 4; k++) {
      const on = ((Math.floor(s.pos) % 4) + 4) % 4 === k;
      kit.spark(aspect * (0.2 + 0.2 * k), 0.968, on ? 0.05 * (1.2 - (((s.pos % 1) + 1) % 1) * 0.6) : 0.018, k === 0 ? '#ffd36b' : '#b9a5ff', on ? 1 : 0.6);
    }
  },

  hud(s, players) {
    const run = Math.max(...s.runs);
    return versusHud(s.scores, players, run >= 4 ? `${run} in a row` : '');
  },

  result(s, players) {
    const total = s.scores[0] + s.scores[1];
    return {
      headline: `${total} points`, headlineColor: players >= 2 ? null : 0,
      lines: [players >= 2 ? `${s.scores[0]} and ${s.scores[1]}` : `${s.perfect} right on the beat`, `${s.best} in a row`],
      value: total,
    };
  },

  // Waits beside the next light for each hand and goes in on the beat.
  bot(s, me) {
    const g = { x: s.duo ? me.aspect * (me.player ? 0.74 : 0.26) : me.aspect / 2, signs: {} };
    const soon = s.notes.filter((n) => n.t - s.pos < 1.5 && n.t + n.beats - s.pos > -0.15 && (n.kind === 'duck' || n.player === me.player)).sort((a, b) => a.t - b.t);
    const duck = soon.find((n) => n.kind === 'duck');
    if (duck && duck.t - s.pos < 0.7) { g.crouch = 0.95; return g; }
    const used = {};
    for (const n of soon) {
      if (n.kind === 'duck') continue;
      let side = n.x < me.x ? 'left' : 'right';
      if (Math.abs(n.x - me.x) < 0.02) side = used.right ? 'left' : 'right';
      if (used[side]) side = side === 'left' ? 'right' : 'left';
      if (used[side]) continue;
      used[side] = true;
      const left = n.t - s.pos;
      if (n.hit) { g[side] = { x: n.x, y: n.y }; continue; }
      const wait = { x: me.x + (n.x - me.x) * 0.6, y: n.y + 0.1 };
      const h = me[side];
      const travel = 0.2 + Math.hypot(n.x - h.x, n.y - h.y) * 0.85; // beats a hand needs from here
      g[side] = left < travel ? { x: n.x, y: n.y } : wait;
    }
    return g;
  },
};

// Did they get under it? Any moment around the landing with nobody above the bar.
function stepDuck(s, n, until, input, events) {
  const { aspect, field, occ, bodies } = input;
  if (Math.abs(until) <= WINDOW) {
    for (const b of bodies) {
      if (n.done[b.player] || b.y < 0) continue;
      let over = false;
      for (let x = 0.03; x < aspect && !over; x += 0.03) {
        for (const up of [0.012, 0.05, 0.1]) if (field ? field.sdf(x, n.y - up, b.player) < 0 : occ(x, n.y - up) === b.player) over = true;
      }
      if (over) continue;
      n.done[b.player] = 1;
      s.scores[b.player] += 2;
      s.runs[b.player] += 1;
      s.best = Math.max(s.best, s.runs[b.player]);
      s.director.good();
      events.push({ type: 'correct', x: b.x, y: n.y, player: b.player, points: 2 });
    }
  }
  if (until >= -WINDOW) return true;
  for (const b of bodies) {
    if (n.done[b.player]) continue;
    s.runs[b.player] = 0;
    s.director.bad();
    events.push({ type: 'miss', x: b.x, y: n.y, text: 'bonk' });
  }
  return false;
}
