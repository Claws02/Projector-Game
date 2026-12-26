# Status: Projector-Game (Shadow Wall)

**Updated:** 2026-12-25 · **State:** Waiting on Caleb (merge the camera fix, then a phone test)
**One line:** A wall of light you play with your shadow: phone camera and screen today, a projector later. 10 games and a daily show.

This is the hand-off. Read it first; update it in the same PR as the work (see `CLAUDE.md`, Session protocol). History goes in [`LOG.md`](LOG.md).

## In flight

- The camera fix (`claude/camera-start`). Shadow Wall 2 is merged and live.

## Next up (ranked)

1. Ten minutes on a real iPhone with `?debug=1`: frame rate and detail level, does the shadow trail (try `?lead=20`), does the sound start, is the narrator clear from 8 ft.
2. Watch two people who have never seen it play. Then set the star scores and difficulty from what they do, not from the built-in player.
3. Projector mode on real hardware (`docs/HARDWARE.md`): brightness, corner calibration, and whether the camera confuses projected light with people.

## Later / ideas

- Pack it for the App Store with Capacitor once the phone test is good.
- Keep the vision files in the app instead of loading them from a CDN, for a first start without internet.
- More poses for Silhouette, more gate sets for Echo; both are plain lists.

## Waiting on Caleb

- Merge the pull request.
- The phone test above.

## Known issues

- On Caleb's phone the camera didn't open (Dec 25). Every cause we could prove is fixed; which one it was isn't confirmed. If it
  still fails, the title screen now gives the reason and a short code.
- Nothing here is confirmed on a phone yet: see "not verified" in [`PROOFS.md`](PROOFS.md).
- The first start needs internet (about 29 MB of vision files); after that it works offline.

## Read more

- [`GAMES.md`](GAMES.md) games and patterns · [`TRACKING.md`](TRACKING.md) tracking · [`PROOFS.md`](PROOFS.md) limits, measurements and what was built instead.
