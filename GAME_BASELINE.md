# GAME_BASELINE: Shadow Wall

Profile: minigame
Engine/kit: own (plain ES modules, WebGL2, Web Audio, no dependencies)
Audience: general, may include under-13s. Nothing is collected or sent; the camera picture stays on the device.
Last audit: 2026-12-27, `game_audit.py --profile minigame`: 0 FAIL / 0 WARN / 2 ACCEPTED (was 1 FAIL / 8 WARN)

## Budgets
- Target: 60 fps on iPhone 15 in Lightfall with two players (2,600 grains)
- Pixel ratio cap: 2, stepping down to 1.5, 1.15 and 1 by itself (`src/render/governor.js`)
- Initial payload: about 0.36 MB of our own files, then about 29 MB of vision code and models once (kept by the service worker)
- Max live entities/particles: 700 shapes, 2,600 grains, 260 sparks

## Manual checks
| ID | Result | Evidence / notes |
|---|---|---|
| S4 safe areas | open | insets used in `style.css`; needs an iPhone |
| S8 orientation | ok | 393×852 and 1280×720 in headless Chrome, 2026-12-25 |
| S9 <= 2 taps to play | ok | Start, then a hand on a light |
| C2 pause menu order | ok | Resume · Restart · Settings · Quit; `npm run smoke` checks that pause stops the game |
| C5 settings persist | ok | `test/show.test.js` |
| C6 win/fail/restart | ok | results show stars, Again and Home; `test/flow.test.js` |
| C9 state x input table | ok | `src/game/flow.js`, `test/flow.test.js` |
| I1 touch + keyboard | ok | body, mouse or finger ("Try it without a camera"), keys 1–0, s, Esc |
| I2 target sizes | ok | buttons at least 44 px (`npm run smoke`) |
| V3 flashing <= 3/s | ok | `test/play.test.js` counts big bursts; warnings pulse slowly |
| V5 not color-only | ok | players differ by side, timbre and label; good and bad things differ by shape |
| V6 text size | ok | `test/legibility.test.js` |
| A1 audio on iPhone | open | needs an iPhone (silent switch, after a call) |
| A3 visual cues for sounds | ok | everything spoken is also written |
| P5 60 fps on device | open | needs an iPhone, `?debug=1` |
| P7 heap flat after 10 min | open | |
| L1 credits complete | ok | `CREDITS.md` |

## Accepted exceptions
- accept: V2 - scene and game colours live in one place each (`src/render/scenes.js` and the top of each game file); they are light colours for a shader, not interface colours, and every scene is checked for brightness by a test
- accept: X7 - there are no packages to lock: package.json lists no dependencies

## Accessibility features
- Shadow Beat shows the beat as closing rings, so it can be played without sound
- Reduce motion (follows the system setting), spoken instructions with captions, separate music and sound volume, large text, colour-blind safe player colours, playable with a mouse or finger, one hand is enough for every start pattern (3 s hold)
