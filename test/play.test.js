// Is every game worth playing? Played by the built-in player on an upright phone
// and a wide wall: somebody who plays must do well, somebody who stands there must not.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GAMES } from '../src/games/index.js';
import { starsFor, nextStar } from '../src/game/stars.js';
import { SHAPES, play } from '../tools/bench/play.mjs';

const SECONDS = 24;
for (const game of GAMES.filter((g) => g.stars)) {
  for (const [shape, aspect] of [['phone', SHAPES.phone], ['wide', SHAPES.wide]]) {
    test(`${game.id}: playing earns stars, standing still doesn't (${shape})`, () => {
      const good = play(game, { aspect, seconds: SECONDS }).result.value;
      const still = play(game, { aspect, seconds: SECONDS, idle: true }).result.value;
      assert.ok(starsFor(game, good, 1, SECONDS) >= 2, `player scored ${good}`);
      assert.equal(starsFor(game, still, 1, SECONDS), 0, `standing still scored ${still}`);
    });
  }
  test(`${game.id}: two players can play it on an upright phone`, () => {
    const r = play(game, { aspect: SHAPES.phone, players: 2, seconds: SECONDS }).result;
    assert.ok(starsFor(game, r.value, 2, SECONDS) >= 1, `scored ${r.value}`);
  });
}

test('stars: thresholds rise, scale with shorter acts, and say what is missing', () => {
  for (const g of GAMES.filter((q) => q.stars)) {
    for (const t of [g.stars.solo, g.stars.duo]) assert.ok(t.length === 3 && t[0] < t[1] && t[1] < t[2], g.id);
  }
  const g = { duration: 60, stars: { solo: [10, 20, 40], duo: [10, 20, 40] } };
  assert.equal(starsFor(g, 20, 1), 2);
  assert.equal(starsFor(g, 20, 1, 30), 3);
  assert.equal(starsFor(g, null, 1), 0);
  assert.equal(nextStar(g, 12, 1), 8);
  assert.equal(nextStar(g, 40, 1), null);
});

// Photosensitive safety: at most three big flashes in any second (WCAG 2.3.1).
test('no game sets off more than three big bursts a second', () => {
  for (const g of GAMES) {
    const at = [];
    play(g, { aspect: SHAPES.phone, seconds: 20, onFrame: (_s, i, evs) => { for (const e of evs) if (e.type === 'burst' && (e.r ?? 0) > 0.1) at.push(i.time); } });
    for (const t of at) assert.ok(at.filter((q) => q >= t && q < t + 1).length <= 3, g.id);
  }
});
