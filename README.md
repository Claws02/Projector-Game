# Shadow Wall (Projector-Game)

A wall of light you play with your shadow. Your body blocks three coloured lamps, so your shadow is made of
colour; smoke swirls when you move; things you touch glow, ring and pop in tune with the music. No controller:
prop up a phone, step back, and play.

![Six of the games](docs/images/games.jpg)

Where things stand and what's next: [`docs/STATUS.md`](docs/STATUS.md). What was done: [`docs/LOG.md`](docs/LOG.md).
What can't be done, why, and what was built instead: [`docs/PROOFS.md`](docs/PROOFS.md).

It runs on **just a phone** (camera + screen), on iPads and computers, and the same code drives a projector:
see [docs/HARDWARE.md](docs/HARDWARE.md).

## How it plays

- **Nobody there:** the wall plays its own games to show what it can do.
- **Someone steps in:** the **home screen**, one glowing light per game at the edges. Move a hand to a light and
  the wall says its name and how to start it. Hold any light for 3 s and it starts too.
- **Twelve games** of about a minute: Orb Pop, **Shadow Beat**, Keep It Up, Echo, Lightfall, **The Gloom**, Silhouette,
  Shadow Storm, Shadow Volley, Target Smash, Light Paint and Gesture Says. Rules and patterns: **[docs/GAMES.md](docs/GAMES.md)**.
- **New to a game?** A demo shadow plays it first, by the real rules, and you copy it.
- **Tonight's show:** raise both hands for five short games in a row, new ones every day, and the Gloom as the finale.
- **Costumes:** stars dress your shadow, from cat ears to dragon wings. Hold a hand on your head to change.
- **Clips:** the last seconds of each round, ready to share. Shadows only, never the camera's picture.
- **One or two players.** Someone can join halfway.

The camera picture never leaves the device.

## Run it

**On a phone.** The camera needs HTTPS, so use GitHub Pages:
1. Repo **Settings → Pages → Build and deployment → Deploy from a branch**, then pick the branch and `/ (root)`.
2. Open `https://claws02.github.io/projector-game/` on the phone and tap **Start**.

**On a desktop, no camera needed:**
```sh
npm run serve          # python3 -m http.server 8000
# open http://localhost:8000/?source=pointer          play with the mouse
# open http://localhost:8000/?source=sim&bot=1        watch simulated players play
```

**Tests** (Node 22+, no dependencies to install):
```sh
npm test                 # rules, tracking, legibility, every game played by the built-in player
npm run smoke            # every game in real Chrome, with pictures in tools/smoke/out/
npm run bench:tracking   # how far the shadow trails you, first version against this one
npm run bench:games      # what a good player and a still one score
```

## URL options

| Param | Effect |
|---|---|
| `mode=projector` | Uses the rear/USB camera, applies the calibrated corners, and doesn't draw shadows (your real shadow is the input) |
| `calibrate=1` | Tap the 4 corners of the projected image in the camera view (projector mode) |
| `source=pointer` | Play with a mouse or finger, no camera |
| `source=sim&bot=1&players=1\|2` | Simulated players; with `bot=1` they really play |
| `hands=0` | Turns off hand tracking (saves one model's worth of compute) |
| `model=lite\|full`, `worker=0`, `delegate=cpu`, `gpu=0`, `quality=0..3`, `lead=`, `camwidth=` | Tracking and rendering switches; see [docs/TRACKING.md](docs/TRACKING.md) |
| `debug=1` | Shows fps, inference/draw time, and each hand's gesture |
| `autostart=1` | Skips the Start tap (kiosk) |
| `game=<id>`, `show=1` | Skips the home screen: one game on a loop, or tonight's show |
| `round=20` | Overrides every game's round length |
| `mirror=0\|1`, `shadows=0\|1`, `cam=user\|environment` | Override the mode defaults |

## Code map

```
index.html              page shell, title screen, pause menu and settings
src/main.js             boot, camera, menu, the frame loop
src/app.js              one frame: samples → tracks → shadow field → home or game → picture and sound
src/config.js           URL options
src/tracker/            camera → worker → pose and hand models; sim.js + figure.js simulated people; pointer.js mouse
src/tracks.js           player tracks: confirm, dedupe, match, coast, filter, look ahead
src/filters.js          Kalman filter (and the One Euro filter it replaced)
src/framing.js          zooms the camera picture so every shadow is a good size
src/field.js            the shadow field: where shadows are now, distance and direction to them, how fast they move
src/handstate.js        palm position/velocity per hand, gesture vote, grip hysteresis
src/mapping.js          camera↔wall homography (phone cover-fit, projector 4-corner)
src/render/             stage.js + shaders.js the GPU wall · kit.js what games draw with · effects.js · scenes.js colours · governor.js detail
src/audio/              engine.js effects · music.js the songs · voice.js the narrator
src/home.js             home screen lights
src/game/               flow (phases) · show · stars · director (difficulty) · costumes · ghost (demo player) · patterns · physics · orbs
src/games/*.js          one module per game + registry (index.js)
src/clip.js             films the last seconds of a round
src/save.js             settings, bests and stars, on the device only
test/                   node:test unit tests
tools/bench/            measurements behind docs/PROOFS.md
tools/smoke/            plays every game in Chrome
docs/                   games, tracking, proofs, hardware plan, research, status, log
```
