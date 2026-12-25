// Can it be read from across a room? Draws every screen of every game on an upright
// phone with a stand-in canvas and checks the size of every word.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createKit, MIN_TEXT } from '../src/render/kit.js';
import { createHome, drawHome, stepHome } from '../src/home.js';
import { GAMES } from '../src/games/index.js';
import { SHAPES, play } from '../tools/bench/play.mjs';

const H = 1704;
const W = 786;
// Outfit at weight 800 averages under 0.5 em a letter in a sentence (measured in the browser).
function fakeCanvas(words) {
  const size = () => Number(/([\d.]+)px/.exec(ctx.font)[1]);
  const ctx = new Proxy({ font: '10px x', measureText: (s) => ({ width: [...s].length * size() * 0.5 }), fillText: (s, x) => words.push({ s, h: size() / H, x, half: ([...s].length * size() * 0.5) / 2, align: ctx.textAlign }), createRadialGradient: () => ({ addColorStop() {} }), createLinearGradient: () => ({ addColorStop() {} }) }, {
    get: (t, k) => (k in t ? t[k] : () => {}),
    set: (t, k, v) => { t[k] = v; return true; },
  });
  return { getContext: () => ctx };
}

function check(words, where) {
  for (const w of words) {
    if (!/[a-z0-9]/i.test(w.s)) continue; // emoji are pictures
    assert.ok(w.h >= MIN_TEXT * 0.97, `${where}: "${w.s}" is ${(w.h * 100).toFixed(1)}% of the wall`);
    if (w.align === 'center') assert.ok(w.x - w.half > -W * 0.02 && w.x + w.half < W * 1.02, `${where}: "${w.s}" runs off the wall`);
  }
}

test('nothing on the home screen is too small to read', () => {
  const words = [];
  const kit = createKit(fakeCanvas(words), null);
  const home = createHome(GAMES);
  for (let page = 0; page < 3; page++) {
    home.page = page;
    home.layoutAspect = null;
    stepHome(home, { dt: 0.03, time: 0, aspect: W / H, occ: () => -1, hands: [], players: 1 }, { active: true });
    for (const p of [null, ...home.portals]) {
      home.hover = p;
      kit.begin(W, H, 0);
      drawHome(home, kit, { active: true, info: { stars: { orbs: 3 }, show: { stars: 9, tonight: Boolean(p) } } });
    }
  }
  assert.ok(words.some((w) => w.s === 'Shadow Wall'));
  check(words, 'home');
});

test('nothing in a game is too small to read', () => {
  for (const game of GAMES) {
    const words = [];
    const kit = createKit(fakeCanvas(words), null);
    play(game, { aspect: SHAPES.phone, seconds: 12, fps: 20, onFrame: (s) => { kit.begin(W, H, s.time ?? 0); game.draw(s, kit); const { center } = game.hud(s, 1); if (center.trim()) kit.text(center, W / H / 2, 0.138, 0.042); } });
    check(words, game.id);
    const words2 = [];
    const k2 = createKit(fakeCanvas(words2), null);
    k2.begin(W, H, 0);
    k2.text(game.title, W / H / 2, 0.07, 0.085, { max: (W / H) * 0.94 });
    const h = k2.textBlock(game.blurb, W / H / 2, 0.14, 0.046, { max: (W / H) * 0.92 });
    assert.ok(0.14 + h < 0.40, `${game.id}: the how-to takes ${h.toFixed(2)} of the wall`);
    check(words2, `${game.id} intro`);
  }
});
