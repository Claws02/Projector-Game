// Home screen: one glowing portal per game, plus "?" which shows each game being
// played. Raising both hands starts tonight's show.
//
// Portals sit in two columns at the wall's left and right edges, where hands
// reach while the body stays in the middle. Each portal starts its game when a
// hand performs that game's pattern on it (src/game/patterns.js). Only the portal
// a hand is near explains itself, in letters big enough to read from across a room.
//
// Nothing may sit where hands hang at rest, or standing still would start a game.
// On an upright phone that leaves four rows, so the games come in pages, turned
// by the "More" portal. Wider walls show everything at once.

import { createDetector, patternText, resetDetector, stepDetector } from './game/patterns.js';
import { touch } from './game/physics.js';

const HELP = { id: 'help', title: 'Show me', icon: 'help', pattern: { kind: 'dwell', hold: 0.8 } };
const MORE = { id: 'more', title: 'More games', icon: 'more', pattern: { kind: 'dwell', hold: 0.6 } };
const TALL = 0.8;        // below this aspect the wall counts as upright
const ROWS_TALL = 4;
export const SHOW_HOLD = 1.4; // s with both hands up to start the show

export function createHome(games, { handModel = true } = {}) {
  const portals = [...games, MORE, HELP].map((g) => ({
    id: g.id,
    game: g === HELP || g === MORE ? null : g,
    title: g.title,
    icon: g.icon,
    hint: g === HELP || g === MORE ? 'Hold a hand on it' : patternText(g.pattern, handModel),
    det: createDetector(g.pattern, { handModel }),
    x: 0, y: 0, hx: 0, hy: 0, r: 0.05, vx: 0, vy: 0, cooldown: 0, near: 0,
  }));
  return { all: portals, portals: [], page: 0, handModel, time: 0, layoutAspect: null, hover: null, hoverFor: 0, up: 0, armed: false };
}

// Two columns at the edges; left column fills first. Recomputed on resize.
export function layoutHome(home, aspect) {
  const tall = aspect < TALL;
  const games = home.all.filter((p) => p.game);
  const extra = (id) => home.all.find((p) => p.id === id);
  if (tall && games.length > ROWS_TALL * 2 - 1) {
    const per = ROWS_TALL * 2 - 2;
    const pages = Math.ceil(games.length / per);
    home.page %= pages;
    home.portals = [...games.slice(home.page * per, (home.page + 1) * per), extra('more'), extra('help')];
  } else home.portals = [...games, extra('help')];
  const n = home.portals.length;
  const leftCount = Math.ceil(n / 2);
  const rows = tall ? ROWS_TALL : leftCount;
  const top = 0.25;
  const bottom = tall ? 0.555 : 0.86;
  const spacing = rows > 1 ? (bottom - top) / (rows - 1) : 0;
  const r = Math.min(0.05, spacing * 0.36, aspect * 0.105);
  const margin = Math.max(r * 1.35, aspect * 0.085);
  home.portals.forEach((p, k) => {
    const left = k < leftCount;
    const row = left ? k : k - leftCount;
    p.column = left ? 'left' : 'right';
    p.hx = left ? margin : aspect - margin;
    p.hy = top + row * spacing;
    p.r = r;
    if (home.layoutAspect === null || !p.placed) {
      p.x = p.hx;
      p.y = p.hy + 0.05;
      p.placed = true;
    }
  });
  for (const p of home.all) if (!home.portals.includes(p)) p.placed = false;
  home.layoutAspect = aspect;
}

// Both hands well above the head, and they came down since the last time.
export function handsUp(slotsUp, home, dt) {
  if (!slotsUp) {
    home.armed = true;
    home.up = Math.max(0, home.up - dt * 2);
    return false;
  }
  if (!home.armed) return false;
  home.up += dt;
  if (home.up < SHOW_HOLD) return false;
  home.up = 0;
  home.armed = false;
  return true;
}

// active: false in ATTRACT (portals drift and react, but nothing can start).
// Returns events: { type: 'select', id } | { type: 'guide' } | { type: 'show' } | { type: 'hover' | 'nudge', ... }.
export function stepHome(home, input, { active }) {
  const { dt, aspect, hands } = input;
  if (home.layoutAspect !== aspect) layoutHome(home, aspect);
  home.time += dt;
  const events = [];

  // The portal being pointed at: nearest to any hand, with a little stickiness.
  let best = null;
  let bestD = Infinity;
  for (const p of home.portals) {
    const d = Math.min(...hands.map((h) => Math.hypot(h.x - p.hx, h.y - p.hy)), Infinity) - (p === home.hover ? 0.02 : 0);
    if (d < bestD) { best = p; bestD = d; }
  }
  const hover = active && !input.handsUp && best && bestD < best.r * 1.7 + 0.02 ? best : null;
  if (hover !== home.hover) {
    home.hover = hover;
    home.hoverFor = 0;
    if (hover) events.push({ type: 'hover', id: hover.id, n: home.portals.indexOf(hover) });
  }
  home.hoverFor += dt;

  for (const p of home.portals) {
    const held = p.det.heldKey && hands.find((h) => h.key === p.det.heldKey);
    p.near += ((p === home.hover ? 1 : 0) - p.near) * Math.min(1, dt * 9);
    if (held) {
      p.x += (held.x - p.x) * Math.min(1, dt * 20);
      p.y += (held.y - p.y) * Math.min(1, dt * 20);
      p.vx = 0;
      p.vy = 0;
    } else {
      // Spring home with damping, plus a slow idle bob.
      const bob = Math.sin(home.time * 1.3 + p.hy * 20) * 0.005;
      p.vx += ((p.hx - p.x) * 30 - p.vx * 6) * dt;
      p.vy += ((p.hy + bob - p.y) * 30 - p.vy * 6) * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    p.cooldown = Math.max(0, p.cooldown - dt);
    const hit = p.cooldown > 0 || held || p.near > 0.3 ? null : touch(p, input);
    if (hit) {
      p.vx += hit.nx * 0.25;
      p.vy += hit.ny * 0.25;
      p.cooldown = 0.35;
    }

    if (!active || input.handsUp) {
      resetDetector(p.det);
      p.det.progress = 0;
      continue;
    }
    // Detectors measure against the portal's resting spot so nudges don't move the goalposts.
    const spot = { x: held ? p.x : p.hx, y: held ? p.y : p.hy, r: p.r };
    // One light at a time: only the one being pointed at listens (and one being carried).
    const listening = p === home.hover || held;
    if (stepDetector(p.det, spot, listening ? input : { ...input, hands: [] })) {
      if (p.game) events.push({ type: 'select', id: p.id, x: p.x, y: p.y });
      else if (p.id === 'help') events.push({ type: 'guide' });
      else {
        home.page += 1;
        layoutHome(home, aspect);
        for (const q of home.portals) resetDetector(q.det);
        events.push({ type: 'page', x: p.x, y: p.y });
        break;
      }
    }
  }
  if (active && handsUp(input.handsUp, home, dt)) events.push({ type: 'show' });
  return events;
}

// info: { stars: { id: 0..3 }, show: { stars, tonight, coach } }
export function drawHome(home, kit, { active, info }) {
  const mid = kit.aspect / 2;
  for (const p of home.portals) {
    const grow = 1 + 0.28 * p.near;
    const alpha = active ? 1 : 0.55;
    kit.light(p.x, p.y, '#ffd9a0', (active ? 0.16 : 0.06) + 0.55 * p.near, 0.26);
    kit.icon(p.icon, p.x, p.y, p.r * grow, { alpha });
    if (p.det.progress > 0.02) {
      kit.ring(p.hx, p.hy, p.r * 1.75, '#fff2c0', { thick: 0.12, a0: -Math.PI / 2, a1: -Math.PI / 2 + Math.PI * 1.999 * p.det.progress });
    }
    const stars = p.game ? info.stars[p.id] ?? 0 : 0;
    const inward = p.column === 'left' ? 1 : -1; // stars stack beside the portal, toward the middle
    if (kit.aspect >= TALL) { // room for names: name inward of the light, stars under it
      const x = p.x + inward * p.r * 1.7;
      kit.text(p.title, x, p.y - (stars ? 0.012 : 0), 0.036, { align: p.column, alpha: alpha * 0.95, color: p === home.hover ? '#ffd9a0' : kit.CREAM });
      for (let k = 0; k < stars; k++) kit.star(x + inward * (0.014 + k * 0.028), p.y + 0.026, 0.012, '#ffd86a', { alpha, glow: 0.4 });
    } else for (let k = 0; k < stars; k++) kit.star(p.x + inward * p.r * grow * 1.5, p.y + (k - (stars - 1) / 2) * p.r * 0.7, p.r * 0.3, '#ffd86a', { alpha, glow: 0.4 });
  }
  if (!active) return;

  // The middle top of the wall belongs to whatever the hand is near.
  if (home.hover) {
    const p = home.hover;
    kit.text(p.title, mid, 0.07, 0.085, { max: kit.aspect * 0.94 });
    kit.textBlock(p.hint, mid, 0.14, 0.046, { color: '#ffd9a0', max: kit.aspect * 0.92 });
  } else {
    kit.text('Shadow Wall', mid, 0.07, 0.085, { max: kit.aspect * 0.94 });
    const s = info.show;
    const dress = Math.floor(home.time / 5) % 2 === 1;
    const line = dress ? (info.canDress ? 'Hand on your head: change costume' : 'Win a star to dress up your shadow')
      : s.tonight ? `Tonight's show: ${s.stars} of ${info.showStars} stars` : "Hands up for tonight's show";
    kit.textBlock(info.coach || line, mid, 0.14, 0.046, { color: '#ffd9a0', max: kit.aspect * 0.92 });
  }
  for (const d of info.dressing ?? []) if (d) kit.ring(d.at[0], d.at[1], 0.075, '#ffe27a', { thick: 0.16, a0: -Math.PI / 2, a1: -Math.PI / 2 + Math.PI * 1.999 * Math.min(1, d.k) });
  if (home.up > 0.05) kit.ring(mid, 0.3, 0.07, '#fff2c0', { thick: 0.16, a0: -Math.PI / 2, a1: -Math.PI / 2 + Math.PI * 1.999 * Math.min(1, home.up / SHOW_HOLD) });
}
