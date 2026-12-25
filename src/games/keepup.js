// Keep It Up (co-op): paper lanterns sink slowly; bounce them back up with your
// shadow. More lanterns join as you get better. The team scores every bounce.

import { bounce, touch, wallBounce } from '../game/physics.js';
import { createDirector } from '../game/director.js';
import { reachFor } from '../game/ghost.js';

const R = 0.058;
const COLORS = ['#ff8a3d', '#ffc34d', '#ff6b8b', '#c08bff'];
const MAX_LANTERNS = 5;

function lantern(s, x, y, phase = 0) {
  s.made += 1;
  return { x, y, vx: 0, vy: 0, r: R, cooldown: 0, phase, tilt: 0, color: COLORS[s.made % COLORS.length], warm: 0 };
}

export default {
  id: 'keepup',
  title: 'Keep It Up',
  icon: 'balloon',
  scene: 'keepup',
  blurb: "Bat the lanterns up. Don't let them touch the floor!",
  pattern: { kind: 'bounceUp', count: 2, speed: 0.5, window: 4 },
  duration: 60,
  needsHandModel: false,
  show: 'opener',
  stars: { solo: [15, 35, 60], duo: [20, 45, 75] },

  create({ aspect }) {
    const s = { balloons: [], respawns: [], time: 0, hits: [0, 0], streak: 0, bestStreak: 0, drops: 0, made: 0, director: createDirector({ start: 0.1 }) };
    s.balloons.push(lantern(s, aspect / 2, 0.15));
    return s;
  },

  step(s, input) {
    const { dt, aspect, hands, rng } = input;
    const events = [];
    const d = s.director;
    s.time += dt;
    d.step(dt);
    const want = Math.min(MAX_LANTERNS, 1 + Math.floor(s.time / 14) + (d.level > 0.6 ? 1 : 0));
    if (s.balloons.length + s.respawns.length < want) s.respawns.push(s.time);
    s.respawns = s.respawns.filter((at) => {
      if (s.time < at) return true;
      s.balloons.push(lantern(s, R + rng() * (aspect - 2 * R), -R, rng() * 6));
      return false;
    });

    const gravity = d.pick(0.24, 0.55);
    s.balloons = s.balloons.filter((b) => {
      b.vy += gravity * dt;
      const drag = 1 - 0.55 * dt;
      b.vx *= drag;
      b.vy *= drag;
      b.vx += Math.sin(s.time * 1.7 + b.phase) * 0.03 * dt; // air drift
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.tilt += (b.vx * 0.9 - b.tilt) * Math.min(1, dt * 5);
      b.warm = Math.max(0, b.warm - dt);
      wallBounce(b, aspect, { floor: false, restitution: 0.8 });
      if (b.y < b.r) b.y = b.r; // top is a soft ceiling

      b.cooldown = Math.max(0, b.cooldown - dt);
      const hit = b.cooldown > 0 ? null : touch(b, input);
      if (hit) {
        if (!hit.moved) { // resting on someone who isn't moving: it slides off
          const away = Math.sign(b.x - (input.bodies.find((q) => q.player === hit.player)?.x ?? b.x) || 1);
          b.x += hit.nx * 0.01;
          b.y += hit.ny * 0.01;
          b.vy = Math.min(b.vy, 0) * 0.5;
          b.vx = away * Math.max(0.16, Math.abs(b.vx));
          b.cooldown = 0.12;
          return true;
        }
        bounce(b, hit, { bounceKick: 0.42, maxSpeed: 1.3, touchCooldown: 0.28 });
        if (hit.ny < 0.5) b.vy = Math.min(b.vy, -0.55); // hits from below or the side lift it
        const h = hands.find((q) => q.player === hit.player && Math.hypot(q.x - b.x, q.y - b.y) < b.r + 0.12);
        b.vx += (h ? h.vx : hit.vx) * 0.35;
        b.vy += Math.min(0, h ? h.vy : hit.vy) * 0.3;
        b.warm = 1;
        s.hits[hit.player] += 1;
        s.streak += 1;
        s.bestStreak = Math.max(s.bestStreak, s.streak);
        d.good(0.5);
        events.push({ type: 'bounce', x: b.x, y: b.y, player: hit.player, count: s.streak });
      }

      if (b.y - b.r > 1) {
        s.drops += 1;
        s.streak = 0;
        d.bad(1.6);
        s.respawns.push(s.time + 1.2);
        events.push({ type: 'miss', x: b.x, y: 1 });
        return false;
      }
      return true;
    });
    return events;
  },

  draw(s, kit) {
    for (const b of s.balloons) {
      const low = Math.max(0, (b.y - 0.6) / 0.4); // glows redder as it nears the floor
      kit.light(b.x, b.y + 0.02, b.color, 0.55 + 0.5 * b.warm, 0.42);
      kit.smoke(b.x, b.y - b.r * 0.6, b.color, { r: 0.018, power: 0.012, vy: -0.05 });
      const c = Math.cos(b.tilt);
      const sn = Math.sin(b.tilt);
      const at = (dx, dy) => [b.x + dx * c - dy * sn, b.y + dx * sn + dy * c];
      kit.seg(...at(-b.r * 0.3, b.r * 1.02), ...at(b.r * 0.3, b.r * 1.02), 0.006, '#3a1a22', { glow: false });
      kit.seg(...at(0, b.r * 1.05), ...at(Math.sin(s.time * 3 + b.phase) * 0.008, b.r * 1.7), 0.0028, b.color, { alpha: 0.9, glow: false });
      kit.lantern(b.x, b.y, b.r, b.color, { rot: b.tilt, seed: b.phase });
      if (low > 0) kit.ring(b.x, 0.985, 0.05 * low + 0.02, '#ff6b5a', { alpha: low * 0.8, thick: 0.18 });
    }
  },

  hud(s, players) {
    return { scores: s.hits, showP2: players >= 2, center: s.streak >= 3 ? `streak ${s.streak}` : '' };
  },

  result(s, players) {
    const team = s.hits[0] + s.hits[1];
    const lines = [`best streak ${s.bestStreak}`, `${s.drops} drop${s.drops === 1 ? '' : 's'}`];
    if (players >= 2) lines.unshift(`${s.hits[0]} : ${s.hits[1]}`);
    return { headline: `${team} bounces`, headlineColor: null, lines, value: team };
  },

  bot(s, me) {
    const list = s.balloons.filter((b) => b.vy > -0.1);
    if (!list.length) return {};
    const b = list.reduce((a, q) => (q.y > a.y ? q : a));
    if (b.y < 0.3) return { x: me.x + (b.x - me.x) * 0.4 };
    const g = reachFor(me, { x: b.x, y: Math.max(b.y + 0.02, me.shoulderY - 0.1), vx: b.vx }, { lead: 0.2 });
    // Wind up below, then swing.
    if (me[g.side].y < b.y + b.r * 1.3) g[g.side] = { x: b.x, y: b.y + 0.16 };
    return g;
  },
};
