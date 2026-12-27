// What's kept between visits, tonight's show, and difficulty.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS, clean, openSave } from '../src/save.js';
import { ACTS, createShow, currentAct, finishAct, planShow, showStars, today } from '../src/game/show.js';
import { createDirector } from '../src/game/director.js';
import { GAMES } from '../src/games/index.js';
import { availableGames } from '../src/games/index.js';

const fakeStorage = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { get length() { return m.size; }, key: (k) => [...m.keys()][k], getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
};

test('save: damaged, hostile or old data falls back field by field', () => {
  for (const bad of [null, 5, 'x', [], { v: 99 }, { v: 1, settings: 7, best: 'no' }]) assert.deepEqual(clean(bad).settings, DEFAULT_SETTINGS);
  const d = clean({ v: 1, settings: { music: 40, sfx: -1, voice: 'yes', calm: true }, best: { orbs: 12, bad: 'NaN', neg: -4 } });
  assert.deepEqual(d.settings, { music: 1, sfx: 1, voice: true, calm: true, clips: true });
  assert.deepEqual(d.best, { orbs: 12 });
});

test('save: records bests and stars, and survives a storage that refuses', () => {
  const st = fakeStorage();
  const s = openSave(st);
  assert.deepEqual(s.record('orbs', 1, 20, 2), { before: 0, isBest: true, newStars: 2 });
  assert.equal(s.record('orbs', 1, 10, 1).isBest, false);
  assert.equal(s.record('orbs', 2, 5, 0).isBest, true, 'two players keep their own best');
  assert.equal(openSave(st).data.best.orbs, 20);
  const broken = openSave({ getItem() { throw new Error('private'); }, setItem() { throw new Error('private'); } });
  assert.doesNotThrow(() => broken.record('orbs', 1, 3, 1));
});

test('save: best scores from the first version carry over', () => {
  const s = openSave(fakeStorage({ 'projector-game.best.storm': '41', 'projector-game.best.bad': 'x' }));
  assert.equal(s.data.best.storm, 41);
  assert.equal(s.data.best.bad, undefined);
});

test('show: same five games for everyone on a date, no repeats, always one only shadows can play', () => {
  const plans = new Set();
  for (let d = 1; d <= 60; d++) {
    const date = `2027-01-${d}`;
    for (const list of [availableGames(true), availableGames(false)]) {
      const acts = planShow(date, list);
      assert.deepEqual(acts, planShow(date, list));
      assert.equal(new Set(acts).size, ACTS + 1);
      assert.equal(acts.at(-1), 'gloom', 'the finale');
      assert.ok(acts.slice(0, -1).some((id) => GAMES.find((g) => g.id === id).signature), acts.join());
      assert.equal(GAMES.find((g) => g.id === acts[0]).show, 'opener');
      assert.ok(!acts.includes('paint'));
    }
    plans.add(planShow(date, GAMES).join());
  }
  assert.ok(plans.size > 30, `${plans.size} different shows in 60 days`);
  assert.equal(today(new Date(2027, 0, 5)), '2027-01-05');
});

test('show: runs through its acts and adds the stars up', () => {
  const s = createShow('2027-02-03', GAMES);
  let more = true;
  for (let k = 0; more; k++) { assert.ok(currentAct(s)); more = finishAct(s, k % 4); }
  assert.equal(s.stars.length, ACTS + 1);
  assert.equal(showStars(s), 0 + 1 + 2 + 3 + 0 + 1);
  assert.equal(currentAct(s), null);
});

test('director: gets harder with good play, eases off after mistakes, stays in range', () => {
  const d = createDirector();
  for (let k = 0; k < 100; k++) d.good();
  assert.equal(d.level, 1);
  assert.equal(d.pick(10, 20), 20);
  for (let k = 0; k < 100; k++) d.bad();
  assert.equal(d.level, 0);
});
