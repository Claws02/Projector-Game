// Helpers shared by game modules.
//
// A game module is a plain object:
//   id, title, icon (portal shape), scene (its light and music, src/render/scenes.js),
//   blurb (how to play, one short line: it is spoken as well as shown),
//   pattern (how to start it from home, see src/game/patterns.js),
//   duration (s), needsHandModel (hidden from home when hand tracking is off),
//   stars { solo: [1, 2, 3 star scores], duo: [...] }, show ('opener' | false), signature
//   create(env) -> state                env: { aspect, rng, players, handModel }
//   step(state, input) -> events[]      input: { dt, time, aspect, field, occ, hands, bodies, players, rng }
//   draw(state, kit)                    kit: src/render/kit.js
//   hud(state, players) -> { scores, showP2, center }
//   result(state, players) -> { headline, headlineColor, lines, value }  (value: best-score metric or null)
//   bot(state, me) -> goals             how the built-in player plays it (src/game/ghost.js)
//   shadowMap(state, field) -> map      optional extra shadows (echoes, the shape to fit)

// Standard HUD for games scored per player.
export function versusHud(scores, players, center = '') {
  const showP2 = players >= 2 || scores[1] !== 0;
  return { scores, showP2, center: center || (showP2 ? `team ${scores[0] + scores[1]}` : '') };
}

// Standard results: winner + score line with 2 players, the score alone solo.
// The best-score metric is the team total, so co-op and versus both count.
export function versusResult(scores, players, unit = ' points') {
  const [a, b] = scores;
  if (players >= 2 || b !== 0) {
    return {
      headline: a === b ? "It's a tie!" : `${a > b ? 'Teal' : 'Orange'} wins!`,
      headlineColor: a === b ? null : a > b ? 0 : 1,
      lines: [`${a} : ${b}`, `team ${a + b}${unit}`],
      value: a + b,
    };
  }
  return { headline: `${a}${unit}`, headlineColor: 0, lines: [], value: a };
}

// A trail of light behind something quick.
export function trail(o, kit, color, alpha = 1) {
  const speed = Math.hypot(o.vx, o.vy);
  if (speed < 0.35) return;
  const n = 5;
  for (let k = 1; k <= n; k++) {
    kit.spark(o.x - o.vx * 0.022 * k, o.y - o.vy * 0.022 * k, o.r * (1.5 - k * 0.2), color, alpha * (0.55 - k * 0.09));
  }
}

export const near = (a, b, d) => Math.hypot(a.x - b.x, a.y - b.y) <= d;
export const fadeIn = (age, t = 0.3) => Math.min(1, age / t);

// A slow glow pulse before something disappears, instead of blinking
// (nothing on the wall may flash more than three times a second).
export const leaving = (remaining, t = 1.2) => (remaining >= t ? 1 : 0.35 + 0.65 * Math.abs(Math.cos((t - remaining) * 5)));

// Where a player really is and how big, from their spine: people don't all stand
// where the framing wants them, or the size it wants. neck: height on the wall of the
// middle of the shoulders, about 0.8 of a body up from the floor.
export function bodyOf(field, player) {
  let best = null;
  let most = 0;
  for (const b of field?.bones ?? []) {
    if (b.player !== player || b.arm || b.r < 0.045) continue;
    const l = Math.hypot(b.ax - b.bx, b.ay - b.by);
    if (l > most) { most = l; best = b; }
  }
  if (!best || most < 0.08) return null;
  return { x: (best.ax + best.bx) / 2, neck: Math.min(best.ay, best.by), size: Math.max(0.35, Math.min(1.1, most / 0.3)) };
}
