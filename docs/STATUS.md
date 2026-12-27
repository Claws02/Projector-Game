# Status: Projector-Game (Shadow Wall)

**Updated:** 2026-12-27 · **State:** Waiting on Caleb (merge Shadow Wall 3, then a phone test)
**One line:** A wall of light you play with your shadow: phone camera and screen today, a projector later. 12 games, costumes to win, clips to share and a daily show with a boss at the end.

This is the hand-off. Read it first; update it in the same PR as the work (see `CLAUDE.md`, Session protocol). History goes in [`LOG.md`](LOG.md).

## In flight

- Shadow Wall 3 (`claude/shadow-wall-3`). Shadow Wall 2 and the camera fix are merged and live.

## Next up (ranked)

1. Ten minutes on a real iPhone with `?debug=1`: does the camera open, frame rate and detail level, does the shadow trail (try `?lead=20`), does the sound start, does Shadow Beat feel on the beat, does the share button give a video, is the narrator clear from 8 ft.
2. Watch two people who have never seen it play. Then set the star scores and difficulty from what they do, not from the built-in player.
3. Projector mode on real hardware (`docs/HARDWARE.md`): brightness, corner calibration, and whether the camera confuses projected light with people.

## Later / ideas

- Pack it for the App Store with Capacitor once the phone test is good.
- Keep the vision files in the app instead of loading them from a CDN, for a first start without internet.
- More poses for Silhouette, more gate sets for Echo, more phrases for Shadow Beat, more costumes; all are plain lists.

## Waiting on Caleb

- Merge the pull request.
- The phone test above.

## Known issues

- On Caleb's phone the camera didn't open (Dec 25). Every cause we could prove is fixed and live; he hasn't said yet whether it
  opens now. If it still fails, the title screen now gives the reason and a short code.
- Nothing here is confirmed on a phone yet: see "not verified" in [`PROOFS.md`](PROOFS.md).
- The first start needs internet (about 29 MB of vision files); after that it works offline.

## Read more

- [`GAMES.md`](GAMES.md) games and patterns · [`TRACKING.md`](TRACKING.md) tracking · [`PROOFS.md`](PROOFS.md) limits, measurements and what was built instead.
