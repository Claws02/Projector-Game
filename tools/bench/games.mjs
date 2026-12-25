// What does a steady player score? Plays every game with the built-in player on
// phone-shaped and wide walls, and with players who only stand there.
//   npm run bench:games [game id]
// These scores set the stars. They show that each game can be won and that doing
// nothing doesn't win it; how it feels to a person only a person can say.

import { GAMES } from '../../src/games/index.js';
import { starsFor } from '../../src/game/stars.js';
import { SHAPES, play } from './play.mjs';

const only = process.argv[2];
const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
console.log('game        | solo phone | solo wide | still phone | duo phone | duo wide | stars solo/duo');
for (const g of GAMES) {
  if (only && !only.split(',').includes(g.id)) continue;
  const run = (o, seeds = [1, 2, 3]) => med(seeds.map((seed) => play(g, { ...o, seed }).result.value ?? 0));
  const row = [run({ aspect: SHAPES.phone }), run({ aspect: SHAPES.wide }), run({ aspect: SHAPES.phone, idle: true }, [1]), run({ aspect: SHAPES.phone, players: 2 }), run({ aspect: SHAPES.wide, players: 2 })];
  console.log(`${g.id.padEnd(12)}| ${row.map((v) => String(v).padStart(8)).join(' | ')} | ${g.stars ? row.map((v, k) => (k === 2 ? `still ${starsFor(g, v, 1)}` : starsFor(g, v, k > 2 ? 2 : 1))).join(' ') : '-'}`);
}
