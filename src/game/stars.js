// One to three stars per round. Every game lists the scores that earn them for a
// 60 s round (`stars: { solo: [..3], duo: [..3] }`); shorter acts scale down.
// The numbers come from the built-in player (tools/bench/games.mjs), then rounded
// down a little: they are a first guess until real people have played.

export function starsFor(game, value, players, seconds = game.duration) {
  const table = game.stars?.[players >= 2 ? 'duo' : 'solo'];
  if (!table || value === null) return 0;
  const k = Math.min(1, seconds / game.duration);
  return table.filter((need) => value >= need * k - 1e-9).length;
}

// Score still needed for the next star, or null with all three.
export function nextStar(game, value, players, seconds = game.duration) {
  const table = game.stars?.[players >= 2 ? 'duo' : 'solo'];
  if (!table || value === null) return null;
  const k = Math.min(1, seconds / game.duration);
  const next = table.find((need) => value < need * k - 1e-9);
  return next === undefined ? null : Math.ceil(next * k - 1e-9) - value;
}
