# Work log: Projector-Game

Newest first. One entry per piece of work, written in the same PR as the work:
what was done, how it was checked, and what's left. Plans live in [`STATUS.md`](STATUS.md).

## 2026-12-27 · Shadow Wall 3

Caleb asked to make the game even better. Playing all ten games again showed what was missing: nothing to do in time with the
music, no big ending, nothing to win between rounds, and nothing to show a friend.

- **Did:**
  - **Shadow Beat:** lights to touch on the beat of the game's own song, with holds and ducks, placed where that player can reach.
  - **The Gloom:** a boss made of shadow, and the finale of tonight's show (now six acts, 18 stars).
  - **Costumes:** ten, opened by stars, drawn into the shadow and invisible to the rules.
  - **Clips:** the last seconds and the result as a video, with a share button.
  - A firework for each star on the results, alternating hints at home, and the demo shadow dresses up.
- **Verified:** unit tests 132 → 150, smoke 23 → 26 checks, every game and the whole show played in Chrome by `npm run smoke`, both new
  games beaten by the built-in player alone and in pairs, standing still earns nothing. A clip was filmed in real time in Chrome and opened as a video with sound.
  The Gloom was also played in WebKitGTK, the same engine family as Safari. `game_audit.py`: 0 FAIL, 0 WARN, 2 recorded exceptions.
- **Not verified:** a real phone: how the beat feels, the share button on an iPhone, frame rate while filming. Star scores come from the built-in player.
- **Left:** Caleb's phone test.

## 2026-12-25 · The camera didn't open on Caleb's phone

He merged Shadow Wall 2, tried it, and the camera didn't open. What his screen showed isn't known yet, so every
way we could prove was fixed, and the page now names the reason. Proofs: [`PROOFS.md`](PROOFS.md), part 10.

- **Did:** the camera is asked for before full screen, never after; a stopped tracking worker hands over to the page, with a canvas of
  its own; the camera picture shows until the wall has seen someone; `video` is no longer `display: none`; Start says Loading until it
  works; a clear message with a short code for each failure; the camera comes back after a call; updates can't leave old and new files mixed.
- **Verified:** unit tests 126 → 132, smoke 19 → 23 checks. Three of the four new smoke checks fail on the version before this one. In WebKitGTK
  (the same engine family as Safari) with the real models: before, "Something went wrong" right after the camera opened; now a man in a photograph becomes the player.
- **Not verified:** an iPhone.
- **Left:** Caleb's phone test.

## 2026-12-25 · Shadow Wall 2

Caleb asked for the game to be "100x better", with proof for every limit and for what was built instead.

- **Did:**
  - **Wall:** new WebGL2 renderer: three coloured lamps your body blocks, so shadows are coloured; smoke that moves with you; light, glow and thousands of grains. Four detail levels that adjust to the frame rate, and a simple wall without WebGL2.
  - **Shadow:** tracking predicts where you are now and carries each limb's shadow there; the picture zooms so every body fits the wall; games ask a distance field instead of a coarse mask.
  - **Games:** three new ones only a shadow can play (Echo, Lightfall, Silhouette). The other seven rebuilt: hits need a moving body, difficulty follows the player, rocks can be punched, volley works on an upright phone, paint became Light Paint. Stars, bests per number of players, tonight's show.
  - **First minute:** big spoken instructions, a demo shadow that plays each game first, one light listening at a time, coaching when you stand too close, mouse play without a camera.
  - **Sound:** generated music per game with layers that follow the play, effects in key with it, a narrator with captions.
  - **Shell:** pause menu, settings, reduced motion, security policy, crash message, works offline after the first start, credits, icon.
  - **Tools:** built-in players for every game, `bench:tracking`, `bench:games`, `smoke`, a CI job that plays every game in Chrome. Unit tests 66 → 126.
- **Verified:** `npm test` and `npm run smoke` pass. Real pose and hand models run in the page on a photograph of a person. Every screen looked at in headless Chrome (upright, wide, two players, projector mode, no WebGL2). Numbers in [`PROOFS.md`](PROOFS.md). `game_audit.py`: 1 FAIL and 8 WARN before, 0 and 0 now with 2 recorded exceptions.
- **Not verified:** anything on a real phone, camera in motion, speaker or projector. Star scores come from the built-in player, not from people.
- **Left:** the phone test in [`STATUS.md`](STATUS.md).

## 2026-12-12 · Adopt the CLAW repo standard

- **Did:** Added `docs/STATUS.md` (this repo's hand-off), `docs/LOG.md`, the session protocol in `CLAUDE.md` and the `.claude/hooks/docs-check.sh` Stop hook, which stops a session once if it changed files but not these two docs.
- **Verified:** The hook was run against a scratch repo: clean tree passes, a code change without docs is stopped with the message, the second stop is let through, work plus docs passes. Links in moved files were checked with grep.
- **Left:** iPhone debug lines (Caleb).

## Before this log

Last code change: Oct 24, 2026 (fluid tracking: worker inference, filtering, GPU shadows). Earlier history is in git log.
