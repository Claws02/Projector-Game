# Shadow Wall (Projector-Game) — context for Claude

A wall game driven by your shadow: phone camera + screen today, projector later
(`docs/HARDWARE.md`). Pose/hand tracking → shadow field → 12 games of about a
minute on a WebGL2 wall. Plain ES modules, no build, no dependencies.

## Run / verify

```
npm test                                   # node --test test/*.test.js (Node 22+), about 40 s
npm run smoke                              # every game in Chrome (CHROME_PATH), about 50 s
npm run bench:games · npm run bench:tracking
npm run serve   → http://localhost:8000/?source=sim&bot=1&debug=1   # no camera needed
```

Camera needs HTTPS: test on a phone through GitHub Pages. `?source=sim&players=2`
simulates players, `&bot=1` makes them play, `?source=pointer` is the mouse.
`?film=1` stops the clock: step frames with `__step(dt, n)` (films, smoke test). `?debug=1` shows fps, inference/draw time, landmarks, gestures.

## Map

`src/main.js` boot, menu · `src/camera.js` opening the camera · `src/app.js` one frame, start to finish · `src/tracker/` camera →
models → landmarks (`sim.js`, `pointer.js` stand-ins) · `src/tracks.js`, `src/filters.js` who is
where, now · `src/framing.js` zoom · `src/field.js` the shadow as distances (games ask it) ·
`src/render/` the wall (`kit.js` is what games draw with) · `src/audio/` · `src/home.js` ·
`src/games/` the 12 games · `src/clip.js` share clips · `src/game/` flow, show, stars, costumes, difficulty, demo player, patterns, physics.

## Rules

- Every game and pattern must be playable in `?source=sim`, so tests and desk work don't need a camera.
- Every game has a `bot()` that plays by the real rules: it is the demo, the test and the bench. `test/play.test.js` fails if playing earns no stars or standing still does.
- Hits need a moving body part (`moved` from `touch()`).
- Costumes are drawn only: `ShadowField.dress()` must never change what games can feel (`test/new.test.js`).
- No word smaller than `MIN_TEXT`; at most three big flashes a second; every scene keeps the wall lit (tests check all three).
- Can't do something? Measure it, build the alternative, and add both to `docs/PROOFS.md`.
- Projector mode draws no shadows (the real shadow is the input). Keep both modes in mind for any render change.
- Game rules and patterns: `docs/GAMES.md` is the source of truth. Update it with the code.
- Tracking switches and costs: `docs/TRACKING.md`. Hold frame time on a phone; check `?debug=1`.

## Session protocol (CLAW repo standard v1)

- **Start:** read `docs/STATUS.md` before anything else. It's the hand-off: state, what's in flight, next up.
- **Finish:** in the same branch/PR as the work, add a dated entry at the top of `docs/LOG.md`
  (did / verified / left) and refresh `docs/STATUS.md` (In flight, Next up, Waiting on Caleb).
  `.claude/hooks/docs-check.sh` stops the session once if code changed and these didn't.
- Long-range plans stay in their own docs (`docs/ROADMAP.md` etc.); STATUS links to them, it doesn't copy them.
- Dated one-off reports (audits, reviews) go in `docs/archive/` once they're acted on.
