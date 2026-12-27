// Tonight's show: five short games in a row, the same five for everyone on the
// same date, then the Gloom as the finale. Scored in stars. It's the quickest way in (raise both hands) and a
// reason to come back tomorrow.

export const ACTS = 5;
export const ACT_SECONDS = 35;
export const SHOW_STARS = (ACTS + 1) * 3;

export const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function seedOf(str) {
  let h = 2166136261;
  for (const c of str) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

// games: registry entries allowed tonight. Opens with an easy one, never repeats,
// and always includes at least one of the shadow-only games when there is one.
export function planShow(date, games) {
  let seed = seedOf(date) % 2147483646 + 1;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const pool = games.filter((g) => g.show !== false);
  const take = (list) => list.splice(Math.floor(rnd() * list.length), 1)[0];
  const openers = pool.filter((g) => g.show === 'opener');
  const first = openers.length ? take(openers) : take([...pool]);
  const rest = pool.filter((g) => g !== first);
  const signature = rest.filter((g) => g.signature);
  const acts = [first];
  if (signature.length) {
    const pick = take(signature);
    rest.splice(rest.indexOf(pick), 1);
    acts.push(pick);
  }
  while (acts.length < Math.min(ACTS, pool.length)) acts.push(take(rest));
  // The signature game goes in the middle, not always second.
  if (acts.length > 3) acts.splice(2 + Math.floor(rnd() * 2), 0, acts.splice(1, 1)[0]);
  const finale = games.find((g) => g.finale);
  if (finale) acts.push(finale);
  return acts.map((g) => g.id);
}

export function createShow(date, games) {
  return { date, acts: planShow(date, games), at: 0, stars: [] };
}
export const currentAct = (show) => show.acts[show.at] ?? null;
export function finishAct(show, stars) {
  show.stars.push(stars);
  show.at += 1;
  return show.at < show.acts.length;
}
export const showStars = (show) => show.stars.reduce((a, b) => a + b, 0);
