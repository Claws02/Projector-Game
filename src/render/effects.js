// What an event looks like: sparks, rings, floating numbers, smoke, a nudge of
// light. Games emit events; nothing here changes the rules.

import { PLAYER_COLORS } from './scenes.js';

const MAX = 260;

export function createEffects() {
  let list = [];
  let shake = 0;
  let flash = 0;
  let energy = 0;
  const later = []; // puffs to add on the next draw

  const add = (p) => { if (list.length < MAX) list.push({ age: 0, ...p }); };

  function sparks(x, y, color, n, speed, r = 0.022, life = 0.7) {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + Math.random() * 0.6;
      const v = speed * (0.35 + Math.random() * 0.9);
      add({ kind: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: r * (0.6 + Math.random() * 0.8), life: life * (0.6 + Math.random() * 0.7), color });
    }
  }
  const ring = (x, y, r, color, life = 0.45, grow = 3) => add({ kind: 'ring', x, y, r, grow, life, color });
  const float = (text, x, y, color, size = 0.06) => add({ kind: 'text', text, x, y: Math.max(0.22, y), vx: 0, vy: -0.16, life: 1.0, color, size });
  const glow = (x, y, color, power = 1.2, reach = 0.5, life = 0.35) => add({ kind: 'light', x, y, color, power, reach, life });
  const puff = (x, y, color, o) => later.push({ x, y, color, o });

  function emit(ev, scene) {
    const mine = PLAYER_COLORS[ev.player] ?? '#fff4de';
    const c = ev.color ?? mine;
    switch (ev.type) {
      case 'pop': {
        const big = ev.kind === 'gold';
        sparks(ev.x, ev.y, big ? '#ffc83d' : c, big ? 26 : 14, big ? 0.75 : 0.5);
        ring(ev.x, ev.y, ev.r ?? 0.05, big ? '#ffc83d' : c);
        glow(ev.x, ev.y, big ? '#ffc83d' : c, big ? 2.2 : 1.3, big ? 0.8 : 0.5);
        puff(ev.x, ev.y, big ? '#ffc83d' : c, { r: 0.045, power: big ? 0.4 : 0.26, push: 1.2 });
        const label = ev.label || (ev.smash ? 'smash!' : '');
        float(`+${ev.coop ? ev.points * 2 : ev.points}${label ? ` ${label}` : ''}`, ev.x, ev.y, big ? '#ffc83d' : mine, big ? 0.075 : 0.06);
        energy = Math.min(1, energy + (big ? 0.22 : 0.1));
        break;
      }
      case 'hit':
        sparks(ev.x, ev.y, '#ff5a2a', 16, 0.6);
        puff(ev.x, ev.y, '#ff3a1a', { r: 0.07, power: 0.5, push: 1.8 });
        float(String(ev.points), ev.x, ev.y, '#ff7a5a');
        shake = Math.min(1, shake + 0.55);
        energy *= 0.6;
        break;
      case 'nudge':
        sparks(ev.x, ev.y, c, 4, 0.2, 0.014, 0.4);
        break;
      case 'bounce':
        ring(ev.x, ev.y, 0.05, mine, 0.35, 2.2);
        sparks(ev.x, ev.y, mine, 7, 0.32, 0.018);
        glow(ev.x, ev.y, mine, 1.0, 0.45);
        puff(ev.x, ev.y, mine, { r: 0.05, power: 0.25, push: 0.9 });
        if (ev.count) float(String(ev.count), ev.x, ev.y - 0.06, mine, 0.05);
        energy = Math.min(1, energy + 0.07);
        break;
      case 'firework':
        sparks(ev.x, ev.y, c, 26, 0.8, 0.024, 0.9);
        glow(ev.x, ev.y, c, 1.2, 0.5, 0.4);
        puff(ev.x, ev.y, c, { r: 0.05, power: 0.25, push: 1.4 });
        break;
      case 'feed': sparks(ev.x, ev.y, mine, 5, 0.3, 0.016, 0.45); break;
      case 'grab': ring(ev.x, ev.y, 0.07, mine, 0.25, 0.6); break;
      case 'throw': puff(ev.x, ev.y, mine, { r: 0.04, power: 0.3, push: 0.5 }); break;
      case 'score':
        float(ev.text ?? `+${ev.points ?? 1}`, ev.x, ev.y, mine, 0.075);
        sparks(ev.x, ev.y, mine, 22, 0.8);
        glow(ev.x, ev.y, mine, 2, 0.9);
        energy = Math.min(1, energy + 0.2);
        break;
      case 'miss':
        if (ev.x || ev.y) { float(ev.text ?? 'miss', ev.x, Math.min(0.9, ev.y), '#cdbfd8', 0.045); puff(ev.x, Math.min(0.98, ev.y), '#6a5a8a', { r: 0.06, power: 0.35, push: 0.6 }); }
        energy *= 0.7;
        break;
      case 'correct':
        float(`+${ev.points}`, ev.x, ev.y, mine, 0.08);
        sparks(ev.x, ev.y, mine, 18, 0.6);
        glow(ev.x, ev.y, mine, 1.6, 0.8);
        energy = Math.min(1, energy + 0.15);
        break;
      case 'wrong':
        float(String(ev.points), ev.x, ev.y, '#ff7a5a', 0.08);
        shake = Math.min(1, shake + 0.4);
        break;
      case 'burst': // a big moment: a gate opens, a pose lands
        sparks(ev.x, ev.y, c, 40, 1.0, 0.028, 1.0);
        ring(ev.x, ev.y, ev.r ?? 0.1, c, 0.7, 4);
        // Several at once (Echo's lights) share one glow, or the wall would flash white.
        if (list.some((p) => p.big && p.age < 0.3)) glow(ev.x, ev.y, c, 0.35, 0.5, 0.7);
        else add({ kind: 'light', big: true, x: ev.x, y: ev.y, color: c, power: list.length > 90 ? 1.2 : 2.4, reach: 1.2, life: 0.7 });
        puff(ev.x, ev.y, c, { r: 0.10, power: 0.35, push: 2.2 });
        if (ev.text) float(ev.text, ev.x, ev.y, c, 0.08);
        flash = 1;
        energy = Math.min(1, energy + 0.35);
        break;
      case 'dress':
        sparks(ev.x, ev.y, '#ffe27a', 26, 0.7, 0.024, 0.8);
        puff(ev.x, ev.y, mine, { r: 0.09, power: 0.35, push: 1.6 });
        if (ev.text) float(ev.text, ev.x, ev.y - 0.12, '#ffe27a', 0.06);
        break;
      case 'page':
        sparks(ev.x, ev.y, '#ffd08a', 16, 0.5);
        puff(ev.x, ev.y, '#ffd08a', { r: 0.06, power: 0.2, push: 1.2 });
        break;
      case 'select':
        sparks(ev.x, ev.y, '#ffd08a', 34, 0.9, 0.028, 0.9);
        ring(ev.x, ev.y, 0.08, '#ffd08a', 0.7, 5);
        puff(ev.x, ev.y, '#ffd08a', { r: 0.08, power: 0.45, push: 2.0 });
        flash = 1;
        break;
      case 'expire': puff(ev.x, ev.y, c ?? '#8a7ab0', { r: ev.r, power: 0.25 }); break;
    }
  }

  function draw(kit, dt, { reduceMotion }) {
    shake = Math.max(0, shake - dt * 2.6);
    flash = Math.max(0, flash - dt * 1.8);
    energy = Math.max(0, energy - dt * 0.07);
    for (const p of later) kit.smoke(p.x, p.y, p.color, p.o);
    later.length = 0;
    list = list.filter((p) => (p.age += dt) < p.life);
    for (const p of list) {
      const k = 1 - p.age / p.life;
      if (p.kind === 'light') {
        kit.light(p.x, p.y, p.color, p.power * k * k, p.reach);
        continue;
      }
      if (p.kind === 'ring') {
        kit.ring(p.x, p.y, p.r * (1 + (1 - k * k) * p.grow), p.color, { alpha: k * 0.9, thick: 0.10 * k + 0.02 });
        continue;
      }
      p.vx *= 1 - 1.8 * dt;
      p.vy = p.vy * (1 - 1.8 * dt) + (p.kind === 'spark' ? 0.25 * dt : 0);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'text') {
        const pop = 1 + 0.5 * Math.max(0, 1 - p.age * 9);
        kit.text(p.text, p.x, p.y, p.size * (reduceMotion ? 1 : pop), { color: p.color, alpha: Math.min(1, k * 2.2) });
      } else kit.spark(p.x, p.y, p.r * (0.5 + k), p.color, k);
    }
  }

  return {
    emit, draw,
    get shake() { return shake; },
    get flash() { return flash; },
    get energy() { return energy; },
    clear() { list = []; later.length = 0; },
  };
}
