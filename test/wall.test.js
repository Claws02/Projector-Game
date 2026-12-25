// The shadow field, the framing and the looks: things that would quietly make the
// game worse without breaking it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ShadowField } from '../src/field.js';
import { checkFraming, composeFraming, createFraming, frameGoal, measureBody, stepFraming, targetHeight, viewOf } from '../src/framing.js';
import { IDENTITY, applyH, coverFit, invertH } from '../src/mapping.js';
import { Kalman2 } from '../src/filters.js';
import { PlayerTracks } from '../src/tracks.js';
import { createGovernor } from '../src/render/governor.js';
import { MIN_WALL, PROJECTOR_GAIN, SCENES, wallLight } from '../src/render/scenes.js';
import { GAMES } from '../src/games/index.js';
import { compare } from '../tools/bench/tracking.mjs';

const disc = (cx, cy, r, w = 160, h = 160) => {
  const data = new Float32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) data[j * w + i] = Math.max(0, Math.min(1, 0.5 + (r - Math.hypot((i + 0.5) / w - cx, (j + 0.5) / h - cy)) * w * 0.5));
  return { w, h, data };
};
const person = (x = 0.5, top = 0.2, size = 0.7) => {
  const lm = Array.from({ length: 33 }, () => ({ x, y: top + size / 2, visibility: 1 }));
  const at = (i, dx, y) => { lm[i] = { x: x + dx, y: top + y * size, visibility: 1 }; };
  at(0, 0, 0.07); at(11, 0.09, 0.18); at(12, -0.09, 0.18); at(23, 0.06, 0.47); at(24, -0.06, 0.47);
  at(27, 0.06, 0.96); at(28, -0.06, 0.96);
  return lm;
};

test('field: distances and directions match a known circle', () => {
  const f = new ShadowField({ warp: false });
  f.resize(1);
  f.update({ slots: [{ det: { shape: disc(0.5, 0.5, 0.2), landmarks: [], alpha: 1 } }], H: IDENTITY, invH: IDENTITY });
  assert.ok(Math.abs(f.sdf(0.5, 0.2, 0) - 0.1) < 0.012, `outside ${f.sdf(0.5, 0.2, 0)}`);
  assert.ok(f.sdf(0.5, 0.5, 0) < -0.15, 'deep inside');
  assert.equal(f.occ(0.5, 0.5), 0);
  assert.equal(f.occ(0.9, 0.9), -1);
  const [nx, ny] = f.normal(0.75, 0.5, 0);
  assert.ok(nx > 0.95 && Math.abs(ny) < 0.2, 'normal points away from the shadow');
  assert.ok(Math.abs(f.area(0) - Math.PI * 0.04) < 0.01);
});

test('field: a shadow at the edge of the camera picture fades instead of being cut', () => {
  const f = new ShadowField({ warp: false });
  f.resize(2); // the camera covers the middle half of a wide wall
  const H = [0.5, 0, 0.25, 0, 1, 0, 0, 0, 1];
  const full = { w: 100, h: 100, data: new Float32Array(10000).fill(1) };
  f.update({ slots: [{ det: { shape: full, landmarks: [], alpha: 1 } }], H, invH: invertH(H) });
  const row = Math.floor(f.h / 2) * f.w;
  const near = f.chan[0][row + Math.round(f.w * 0.253)];
  assert.ok(near < 0.5, `just inside the edge: ${near}`);
  assert.ok(f.chan[0][row + Math.round(f.w * 0.3)] > 0.95);
});

test('tracking: prediction beats no prediction, and the new shadow beats the old one', () => {
  const all = compare(0.07, [5]);
  const { old } = all;
  const now = all['filter + warp (now)'];
  assert.ok(now.delay < old.delay * 0.6, `touch lands ${now.delay} vs ${old.delay}`);
  assert.ok(now.hand < old.hand * 0.8, `hand off by ${now.hand} vs ${old.hand}`);
});

test('filter: predicts a steady swing, and stays calm when nothing moves', () => {
  const f = new Kalman2();
  for (let k = 0; k <= 30; k++) f.filter(k / 60, 0.5, k / 30);
  const [x] = f.predict(1.07, 0.15);
  assert.ok(Math.abs(x - 0.535) < 0.012, `predicted ${x}`);
  const g = new Kalman2();
  let seed = 5;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let sq = 0;
  for (let k = 0; k < 400; k++) { // the model's own shake: 0.3% of the picture
    g.filter(0.5 + 0.003 * Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd()), 0.5, k / 30);
    if (k >= 100) sq += (g.predict(k / 30 + 0.07, 0.15)[0] - 0.5) ** 2;
  }
  const shake = Math.sqrt(sq / 300);
  assert.ok(shake < 0.0045, `shakes by ${shake}`);
});

test('tracks: a slow computer keeps its players between samples', () => {
  const t = new PlayerTracks();
  const det = () => [{ u: 0.5, v: 0.5, landmarks: person(), mask: disc(0.5, 0.5, 0.3, 32, 32) }];
  let gaps = 0;
  for (let k = 0; k < 40; k++) {
    t.ingest({ time: k * 0.4, detections: det() });
    for (let s = 0; s < 8; s++) if (k > 8 && !t.update(k * 0.4 + s * 0.05, 0.05)[0].active) gaps++;
  }
  assert.equal(gaps, 0);
});

test('framing: near or far, the shadow ends up the same size with its feet on the floor', () => {
  const aspect = 393 / 852;
  const cover = coverFit(720, 1280, aspect, 1, true);
  for (const size of [0.5, 0.7, 0.92]) {
    const lm = person(0.5, 0.98 - size, size);
    const f = stepFraming(createFraming(), frameGoal([measureBody(lm, cover, aspect)], aspect, viewOf(cover, aspect)), 1, false);
    const H = composeFraming(cover, f, aspect);
    const [, head] = applyH(H, 0.5, 0.98 - size);
    const [, feet] = applyH(H, 0.5, 0.98);
    assert.ok(Math.abs(feet - head - targetHeight(aspect, 1)) < 0.09, `${size}: ${(feet - head).toFixed(2)}`);
    assert.ok(feet > 0.9 && feet < 1.05, `${size}: feet at ${feet.toFixed(2)}`);
  }
});

test('framing: the wall holds still during a round, and coaching is about the right thing', () => {
  const f = stepFraming(createFraming(), { k: 1, ox: 0, oy: 0 }, 0.1, false);
  stepFraming(f, { k: 0.5, ox: 0.2, oy: 0.2 }, 1, true);
  assert.equal(f.k, 1);
  assert.equal(checkFraming(person()), 'ok');
  assert.equal(checkFraming(null), 'none');
  const close = person();
  close[11].x = 0.8;
  close[12].x = 0.2;
  assert.equal(checkFraming(close), 'back');
});

test('scenes: every game has one, and each is bright enough to make a shadow with a projector', () => {
  for (const g of GAMES) assert.ok(SCENES[g.scene], g.id);
  for (const [id, scene] of Object.entries(SCENES)) {
    assert.ok(wallLight(scene) >= MIN_WALL, `${id}: ${wallLight(scene).toFixed(3)}`);
    assert.ok(wallLight(scene, PROJECTOR_GAIN) >= 0.4 && wallLight(scene, PROJECTOR_GAIN) < 0.95, `${id} with a projector`);
  }
});

test('governor: finds a level that holds 60 fps and then leaves it alone', () => {
  for (const cost of [[12, 9, 6, 4], [30, 21, 14, 8], [60, 44, 30, 15]]) {
    const g = createGovernor({ levels: 4 });
    let changes = 0;
    for (let t = 0; t < 60;) {
      const ms = Math.max(1000 / 60, Math.ceil(cost[g.level] / (1000 / 60)) * (1000 / 60));
      if (g.step(ms)) changes += 1;
      t += ms / 1000;
    }
    assert.ok(cost[g.level] <= 1000 / 60, `cost ${cost} settled at level ${g.level}`);
    assert.ok(changes <= 5, `${changes} changes`);
  }
});
