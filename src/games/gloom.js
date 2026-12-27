// The Gloom: a shadow with a mind of its own has settled on the wall and is eating
// the light. Knock sparks into it, swat the arms it reaches down with, and when it
// can't hold on any more, lift both hands and bring the morning back.
//
// It is a real shadow: a distance map in the field's third channel, so it blocks the
// lamps, colours the wall and shades the lights like the players' own bodies do.

import { bodyDistanceMap } from '../tracker/figure.js';
import { HIT_SPEED, touch, wallBounce } from '../game/physics.js';
import { createDirector } from '../game/director.js';
import { clamp } from '../game/ghost.js';
import { bodyOf, fadeIn, trail } from './common.js';

const SPARK_R = 0.036;
const SPARK_DAMAGE = 3;
const ARM_DAMAGE = 2;
const HEAL = 4;
const DAWN = 1.1;          // s with both hands up to finish it
const LIMBS = 7;
const OUT = 0.34;          // how far out an arm has to be before it can be swatted
export const WON_AFTER = 3.2; // s of morning before the round ends

const sizeOf = (aspect) => Math.min(0.14, aspect * 0.27);

export default {
  id: 'gloom',
  title: 'The Gloom',
  icon: 'gloom',
  scene: 'gloom',
  blurb: 'Knock the sparks into the monster. Swat its arms away!',
  pattern: { kind: 'swipeUp', speed: 0.8 },
  duration: 75,
  needsHandModel: false,
  signature: true,      // raised hands mean something here
  show: false,          // never one of the five acts: it is always the finale
  finale: true,
  extraColor: '#8f5bff',
  bodyScale: 0.8,       // room above everyone's head for it
  stars: { solo: [40, 100, 120], duo: [40, 100, 120] }, // 100 = beaten; the rest is seconds to spare

  create({ aspect, players }) {
    return { aspect, players, time: 0, hp: 100, x: aspect / 2, y: 0.28, vx: 0, R: sizeOf(aspect), hurt: 0, squash: 0, look: [0, 0], blink: 2,
      sparks: [], sparkIn: 0.2, arms: [], armIn: 3, stolen: 0, charge: 0, won: 0, burst: 0, parts: [], map: null, hits: 0, swats: 0,
      director: createDirector({ start: 0.1, rise: 0.03, drop: 0.08, drift: 0.006 }) };
  },

  shadowMap(s, field) {
    if (!s.parts.length) shape(s);
    if (s.won > 0.5) return null;
    s.map = bodyDistanceMap(s.parts, field, s.map?.length === field.dw * field.dh ? s.map : null, 0.4, 0.05);
    return s.parts.length ? s.map : null;
  },

  step(s, input) {
    const { dt, aspect, rng, bodies, hands } = input;
    const events = [];
    s.time += dt;
    s.players = Math.max(s.players, input.players ?? 1);
    const d = s.director;
    d.step(dt);
    s.hurt = Math.max(0, s.hurt - dt * 2.5);
    s.squash = Math.max(0, s.squash - dt * 3);
    s.stolen = Math.max(0, s.stolen - dt);
    s.blink -= dt;
    if (s.blink < -0.14) s.blink = 1.5 + rng() * 3;

    if (s.won > 0) { stepMorning(s, dt, events); shape(s); return events; }

    // It drifts, faster as it weakens, and swells with what it has eaten.
    const weak = 1 - s.hp / 100;
    const range = Math.max(0, aspect / 2 - s.R * 1.35);
    const wantX = aspect / 2 + Math.sin(s.time * (0.5 + 0.5 * weak)) * range * (0.55 + 0.45 * weak);
    s.x += (clearOf(bodies, wantX, aspect / 2, range, s.R) - s.x) * Math.min(1, dt * 2);
    s.y = 0.285 + 0.02 * Math.sin(s.time * 1.1) - 0.02 * s.squash;
    const b0 = bodies[Math.floor(s.time / 3) % Math.max(1, bodies.length)];
    if (b0) for (const [k, v] of [[0, clamp((b0.x - s.x) * 1.6, -1, 1)], [1, 0.5]]) s.look[k] += (v - s.look[k]) * Math.min(1, dt * 4);

    if (s.hp <= 0) { stepDawn(s, input, events); shape(s); return events; }

    // Sparks rise from the floor beside the players and hang within reach.
    s.sparkIn -= dt;
    if (s.sparkIn <= 0 && s.sparks.length < 2 + s.players) {
      s.sparkIn = d.pick(2.0, 1.15) / (s.players > 1 ? 1.5 : 1);
      const b = bodies.length ? bodies[Math.floor(rng() * bodies.length)] : { x: aspect / 2 };
      const side = rng() < 0.5 ? -1 : 1;
      const x = clamp(b.x + side * (0.12 + rng() * 0.12), 0.06, aspect - 0.06);
      s.sparks.push({ x, y: 1.03, vx: 0, vy: -0.42, r: SPARK_R, age: 0, home: 0.62 + rng() * 0.14, by: -1, cooldown: 0, seed: rng() * 9 });
    }
    s.sparks = s.sparks.filter((p) => stepSpark(s, p, input, events));

    // Arms reach down for the light on the floor.
    s.armIn -= dt;
    const most = (weak > 0.6 ? 2 : 1) + (s.players > 1 ? 1 : 0);
    if (s.armIn <= 0 && s.arms.length < most) {
      s.armIn = d.pick(3.4, 2.2);
      const b = bodies.length ? bodies[Math.floor(rng() * bodies.length)] : { x: aspect / 2 };
      const side = b.x > aspect / 2 + 0.02 ? -1 : b.x < aspect / 2 - 0.02 ? 1 : rng() < 0.5 ? -1 : 1;
      s.arms.push({ to: clamp(b.x + side * (0.13 + rng() * 0.05), 0.05, aspect - 0.05), k: 0, back: 0, time: d.pick(3.6, 2.2), x: s.x, y: s.y, phase: rng() * 9 });
      events.push({ type: 'reach', x: s.x, y: s.y });
    }
    s.arms = s.arms.filter((a) => stepArm(s, a, input, events));
    if (s.hp <= 0) {
      s.hp = 0;
      s.arms = [];
      s.sparks = [];
      s.hurt = 1;
      events.push({ type: 'burst', x: s.x, y: s.y, r: 0.12, color: '#b48aff' });
      events.push({ type: 'prompt', say: 'Both hands up! Bring back the light!', shown: true });
    }
    shape(s);
    return events;
  },

  draw(s, kit) {
    const { aspect } = kit;
    if (s.won > 0) {
      const k = Math.min(1, s.won / 1.2);
      kit.light(aspect / 2, 0.35, '#ffd9a0', 1.6 * k, 1.2);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + s.won * 0.25;
        const r = 0.13 + 0.05 * Math.sin(s.won * 2 + i);
        kit.seg(aspect / 2 + Math.cos(a) * r, 0.36 + Math.sin(a) * r, aspect / 2 + Math.cos(a) * (r + 0.09 * k), 0.36 + Math.sin(a) * (r + 0.09 * k), 0.007, '#ffd36b', { alpha: k });
      }
      kit.comet(aspect / 2, 0.36, 0.095 * k, '#ffcf5a', { seed: 2 });
      return;
    }
    // Eyes: they follow you, blink, and squeeze shut when it hurts.
    const e = s.R * 0.36;
    const shut = s.blink < 0 || s.hurt > 0.35;
    const angry = 1 - s.hp / 100;
    for (const side of [-1, 1]) {
      const x = s.x + side * s.R * 0.42;
      const y = s.y - s.R * 0.12;
      if (shut) {
        kit.seg(x - e * 0.8, y - side * e * 0.25, x + e * 0.8, y + side * e * 0.25, 0.007, '#fff2c0');
        continue;
      }
      kit.spark(x, y, e * 1.8, '#fff2c0', 0.35);
      kit.disc(x, y, e, '#fff6d8');
      kit.disc(x + s.look[0] * e * 0.42, y + s.look[1] * e * 0.42, e * 0.46, '#0c0216');
      if (angry > 0.3) kit.seg(x - e, y - e * (side < 0 ? 1.15 : 0.55), x + e, y - e * (side < 0 ? 0.55 : 1.15), 0.009, '#14052a', { dark: true });
    }
    const my = s.y + s.R * 0.5;
    const w = s.R * (0.32 + 0.2 * s.hurt);
    if (s.hurt > 0.3) kit.ring(s.x, my, s.R * 0.2, '#fff2c0', { thick: 0.3 });
    else for (let k = -2; k < 2; k++) kit.seg(s.x + (k / 2) * w, my + (k % 2 ? 0.012 : -0.004), s.x + ((k + 1) / 2) * w, my + (k % 2 ? -0.004 : 0.012), 0.005, '#fff2c0');
    kit.smoke(s.x + Math.sin(s.time * 3) * s.R, s.y - s.R * 0.4, '#5a2ab0', { r: 0.05, power: 0.05, vy: -0.05 });

    for (const a of s.arms) { // its grip glows where you can hit it
      if (a.k < OUT) continue;
      const danger = a.back ? 0 : a.k;
      kit.light(a.x, a.y, '#ff5ab0', 0.5 + 0.6 * danger, 0.24);
      kit.ring(a.x, a.y, 0.045 + 0.008 * Math.sin(s.time * 9), '#ff7ac0', { alpha: a.back ? 0.3 : 0.95, thick: 0.2 });
      kit.spark(a.x, a.y, 0.05, '#ff9ad0', 0.8);
    }
    for (const p of s.sparks) {
      const c = p.by >= 0 ? kit.PLAYERS[p.by] : '#ffe27a';
      trail(p, kit, c);
      kit.light(p.x, p.y, c, 0.5, 0.3);
      kit.comet(p.x, p.y, p.r * (1 + 0.08 * Math.sin(s.time * 6 + p.seed)), c, { alpha: fadeIn(p.age), seed: p.seed });
    }
    if (s.hp <= 0) {
      kit.text('Both hands up!', aspect / 2, 0.62, 0.075, { color: '#ffe27a' });
      kit.ring(aspect / 2, 0.75, 0.07, '#ffe27a', { thick: 0.2, a0: -Math.PI / 2, a1: -Math.PI / 2 + Math.PI * 1.999 * Math.max(0.001, s.charge / DAWN) });
      kit.light(aspect / 2, 0.75, '#ffe27a', 0.6 + 1.2 * (s.charge / DAWN), 0.7);
    } else { // how much of it is left
      const l = aspect * 0.18;
      const r = aspect * 0.82;
      kit.seg(l, 0.142, r, 0.142, 0.012, '#14052a', { dark: true });
      if (s.hp > 1) kit.seg(l, 0.142, l + (r - l) * (s.hp / 100), 0.142, 0.009, s.stolen > 0 ? '#ff5ab0' : '#b48aff', { flat: true });
    }
  },

  hud: () => ({ scores: null, showP2: false, center: '' }),

  // Worth filming from here on (src/clip.js).
  climax: (s) => s.hp < 22 || s.won > 0,

  // Beaten: the round ends early, after a moment of morning.
  finished: (s) => s.won > WON_AFTER,

  result(s) {
    const spare = s.won > 0 ? Math.max(0, Math.round(75 - s.wonAt)) : 0;
    const value = s.won > 0 ? 100 + spare : Math.min(99, Math.round(100 - s.hp));
    return s.won > 0
      ? { headline: 'The light is back!', headlineColor: null, lines: [`beaten in ${Math.round(s.wonAt)} seconds`], value }
      : { headline: 'It got away!', headlineColor: null, lines: [`${Math.round(s.hp)}% of it left`], value };
  },

  bot(s, me) {
    const g = { x: me.x, signs: {} };
    if (s.hp <= 0) {
      g.left = { x: me.x - 0.12 * me.size, y: me.floor - 1.16 * me.size };
      g.right = { x: me.x + 0.12 * me.size, y: me.floor - 1.16 * me.size };
      return g;
    }
    const taken = {};
    const aim = (o, power) => {
      let side = o.x < me.x ? 'left' : 'right';
      if (taken[side]) side = side === 'left' ? 'right' : 'left';
      if (taken[side]) return;
      taken[side] = true;
      const sh = me.shoulder(side);
      if (Math.abs(o.x - sh.x) > me.reach * 0.8) g.x = clamp(o.x - Math.sign(o.x - me.x) * me.reach * 0.6, 0.08, me.aspect - 0.08);
      // Swing up through it rather than leaning on it.
      const up = Math.sin(me.time * 9 + (side === 'left' ? 0 : 2)) * power;
      g[side] = { x: o.x, y: clamp(o.y + up, me.shoulderY - me.reach, me.shoulderY + me.reach) };
    };
    s.arms.filter((a) => !a.back && a.k > OUT + 0.12 && a.y > me.shoulderY - me.reach).sort((a, b) => b.k - a.k).slice(0, 1).forEach((a) => aim(a, 0.05));
    s.sparks.filter((p) => p.by < 0 && p.y < me.shoulderY + me.reach).sort((a, b) => Math.abs(a.x - me.x) - Math.abs(b.x - me.x)).slice(0, 2).forEach((p) => aim(p, 0.07));
    return g;
  },
};

function hurt(s, amount, ev, events, p) {
  s.hp -= amount / (s.players > 1 ? 1.5 : 1);
  s.hurt = 1;
  s.squash = 1;
  s.director.good();
  events.push({ type: 'pop', x: ev.x, y: ev.y, r: 0.05, player: p, points: amount, combo: s.hits + s.swats, color: '#ffe27a' });
}

function stepSpark(s, p, input, events) {
  const { dt, aspect } = input;
  p.age += dt;
  p.cooldown = Math.max(0, p.cooldown - dt);
  if (p.by < 0) { // hanging, waiting to be hit
    p.vy += ((p.home + Math.sin(p.age * 2 + p.seed) * 0.012 - p.y) * 9 - p.vy * 5) * dt;
    p.vx *= 1 - 2 * dt;
  } else { // on its way: bends toward the Gloom, so a rough aim is enough
    const dx = s.x - p.x;
    const dy = s.y - p.y;
    const l = Math.hypot(dx, dy) || 1;
    p.vx += ((dx / l) * 1.3 - p.vx) * Math.min(1, dt * 4);
    p.vy += ((dy / l) * 1.3 - p.vy) * Math.min(1, dt * 4);
    if (l < s.R * 1.05) {
      s.hits += 1;
      hurt(s, SPARK_DAMAGE, p, events, p.by);
      return false;
    }
  }
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  wallBounce(p, aspect, { floor: false });
  const hit = p.by < 0 && p.cooldown <= 0 && p.age > 0.35 ? touch(p, input) : null;
  if (hit) {
    if (hit.moved) {
      p.by = hit.player;
      p.vx = hit.vx * 0.5 + hit.nx * 0.3;
      p.vy = Math.min(-0.5, hit.vy * 0.5 + hit.ny * 0.3 - 0.5);
      events.push({ type: 'bounce', x: p.x, y: p.y, player: hit.player });
    } else { // leaning on it only pushes it aside
      p.vx += hit.nx * 0.18;
      p.cooldown = 0.2;
    }
  }
  return p.age < 14 && p.y > -0.1;
}

function stepArm(s, a, input, events) {
  const { dt, field, occ } = input;
  if (a.back) {
    a.k -= dt * 2.6;
    if (a.k <= 0) return false;
  } else a.k += dt / a.time;
  const e = a.k * a.k * (3 - 2 * Math.min(1, a.k));
  a.x = s.x + (a.to - s.x) * Math.min(1, e * 1.6) + Math.sin(s.time * 2.4 + a.phase) * 0.012;
  a.y = s.y + s.R * 0.4 + (0.93 - s.y - s.R * 0.4) * Math.min(1, e);
  if (a.back) return true;
  // A moving hit anywhere on its hand knocks it back.
  const o = { x: a.x, y: a.y, r: 0.05 };
  const hit = a.k > OUT ? touch(o, { field, occ }) : null;
  if (hit?.moved && Math.hypot(hit.vx, hit.vy) >= HIT_SPEED * 2 || (hit && !field)) {
    a.back = 1;
    s.swats += 1;
    hurt(s, ARM_DAMAGE, a, events, hit.player);
    return true;
  }
  if (a.k >= 1) {
    a.back = 1;
    s.hp = Math.min(100, s.hp + HEAL);
    s.stolen = 0.8;
    s.director.bad();
    events.push({ type: 'hit', x: a.x, y: 0.9, points: 'light stolen!' });
  }
  return true;
}

// Both hands of one player above their own head.
// On a wide wall it keeps to where nobody stands, so heads and faces don't merge.
function clearOf(bodies, want, mid, range, R) {
  if (range < 0.25) return want;
  const room = R + 0.14;
  const cost = (x) => Math.abs(x - want) + 3 * bodies.reduce((a, b) => a + Math.max(0, room - Math.abs(x - b.x)), 0);
  let best = want;
  for (let k = -6; k <= 6; k++) { const x = mid + (k / 6) * range; if (cost(x) < cost(best)) best = x; }
  return best;
}

function stepDawn(s, { bodies, hands, dt, field }, events) {
  const up = bodies.some((b) => {
    const it = bodyOf(field, b.player);
    const top = it ? it.neck - 0.14 * it.size : b.y - 0.2;
    const mine = hands.filter((h) => h.player === b.player);
    return mine.length >= 2 && mine.every((h) => h.y < top);
  });
  s.charge = up ? s.charge + dt : Math.max(0, s.charge - dt);
  s.hurt = 0.5 + 0.5 * Math.sin(s.time * 6);
  if (s.charge < DAWN) return;
  s.won = 0.001;
  s.wonAt = s.time;
  events.push({ type: 'burst', x: s.x, y: s.y, r: 0.16, color: '#ffe27a' });
  events.push({ type: 'prompt', say: 'You did it! The light is back!', shown: true });
}

function stepMorning(s, dt, events) {
  s.won += dt;
  s.burst -= dt;
  if (s.burst <= 0 && s.won < WON_AFTER - 0.8) {
    s.burst = 0.42;
    const a = s.won * 5;
    events.push({ type: 'firework', x: clamp(s.aspect / 2 + Math.cos(a) * s.aspect * 0.33, 0.06, s.aspect - 0.06), y: 0.4 + Math.sin(a) * 0.12, color: ['#ffe27a', '#7fe3ff', '#ff8fd0'][Math.floor(s.won / 0.42) % 3], n: Math.floor(s.won * 3) });
  }
}

// Its body: a lump with restless limbs, and an arm for each one reaching down.
function shape(s) {
  const { x, y, time } = s;
  const live = s.won > 0 ? Math.max(0, 1 - s.won * 2) : 1;
  const R = s.R * (1 + 0.05 * Math.sin(time * 2.2) - 0.14 * s.squash) * live * (0.86 + 0.14 * (s.hp / 100));
  const P = [];
  if (live <= 0) { s.parts = P; return; }
  P.push([x - R * 0.2, y - R * 0.12, x + R * 0.2, y - R * 0.12, R * 0.86, R * 0.86]);
  P.push([x, y, x, y + R * 0.5, R * 0.8, R * 0.62]);
  for (let k = 0; k < LIMBS; k++) { // tufts and tails around it
    const a = (k / LIMBS) * Math.PI * 2 + 0.35 * Math.sin(time * 1.3 + k * 2.1);
    const l = R * (1.18 + 0.22 * Math.sin(time * 2.7 + k * 1.7));
    P.push([x + Math.cos(a) * R * 0.6, y + Math.sin(a) * R * 0.6, x + Math.cos(a + 0.22) * l, y + Math.sin(a + 0.22) * l, R * 0.36, R * 0.05]);
  }
  for (const a of s.arms) {
    // A bent arm in three pieces, with fingers.
    const bend = Math.sin(time * 2 + a.phase) * 0.05 + (a.to < x ? -0.05 : 0.05);
    const q = (t) => [x + (a.x - x) * t + Math.sin(t * Math.PI) * bend, y + (a.y - y) * t];
    let p = q(0.1);
    for (let k = 1; k <= 4; k++) {
      const n = q(0.1 + 0.9 * (k / 4));
      P.push([p[0], p[1], n[0], n[1], 0.034 - 0.005 * (k - 1), 0.034 - 0.005 * k]);
      p = n;
    }
    for (const f of [-0.9, -0.3, 0.3, 0.9]) P.push([a.x, a.y, a.x + Math.sin(f) * 0.052, a.y + Math.cos(f) * 0.052, 0.013, 0.005]);
  }
  s.parts = P;
}
