# Status: Projector-Game (Shadow Wall)

**Updated:** 2026-12-12 · **State:** Waiting on Caleb
**One line:** A wall game driven by your shadow: phone camera and screen today, a projector later. 7 games of 60 s rounds.

This is the hand-off. Read it first; update it in the same PR as the work (see `CLAUDE.md`, Session protocol). History goes in [`LOG.md`](LOG.md).

## In flight

Nothing open.

## Next up (ranked)

1. Fix whatever the iPhone debug lines show (`?debug=1` gives fps, inference and draw time).
2. Projector mode on real hardware (`docs/HARDWARE.md`, corner calibration in `src/mapping.js`).

## Later / ideas

- More games following the pattern guide in `docs/GAMES.md`.

## Waiting on Caleb

- Send the debug lines from an iPhone run (`?debug=1`) so the phone performance can be tuned.

## Known issues

None recorded.

## Read more

- [`GAMES.md`](GAMES.md) is the source of truth for games and patterns; [`TRACKING.md`](TRACKING.md) for tracking costs.
