# Games & How to Start Them

Step in front of the wall and the **home screen** wakes up: one glowing light per game at the edges, where
your hands reach. Do a light's **pattern** with a hand and that game starts. Patterns read your *hands*, not
your body, so walking past never starts anything, and only the light you're pointing at listens.

**Can't remember a pattern?**
- Move a hand near a light: its name and pattern appear in big letters and are spoken.
- Hold a hand on the **?** light to watch every game being played ("Show me").
- **Universal fallback:** hold a hand on *any* light for 3 s.
- When nobody's there, the wall plays the games by itself.

**Upright phones** show the games in pages of six. Hold a hand on the three dots for the next page.

**Tonight's show:** raise **both hands** for 1.4 s. Five games of 35 s in a row, the same five for everyone on
that date, then the finale: the Gloom, at full length. 18 stars to win.

**The first two times** you start a game, a demo shadow plays it for a few seconds before the 3-2-1.

**Leaving:** both hands up and still for 1.6 s (not in games that need your arms up, such as Echo, Lightfall, Silhouette and the Gloom), or
the pause button. Step out of the picture and the clock waits for you; after 12 s the wall goes home.

## The games

A **hit** needs a moving body part (at least 0.12 wall heights a second). Resting on a shadow only bumps.

| Light | Game (`id`) | Start pattern | Players | How to play | Needs hand model |
|---|---|---|---|---|---|
| Orb | **Orb Pop** (`orbs`) | Hold a hand on it for 1 s | 1–2 | Swipe orbs to pop them (+1). Six quick pops in a row set off a chain. Gold orbs need both players within ~1 s (+3 each). A fist grabs an orb, an open hand throws it; thrown orbs smash others (+2). | No (grab/throw: yes) |
| Lantern | **Keep It Up** (`keepup`) | Bounce it up twice | 1–2, co-op | Bat the lanterns up. Up to five at once. The team scores every bounce; a drop ends the streak. | No |
| Note | **Shadow Beat** (`beat`) | Wave at it, back and forth | 1–2 | Lights appear with a ring closing on them. Touch each one just as its ring closes: +2 on the beat, +1 a little early or late. Long lights are held, and a bar of light means duck. The lights follow the song, two bars at a time, and sit where this player's hands can reach. | No |
| Rings | **Echo** (`echo`) | Touch it, let go, touch it again | 1–2, co-op | Cover every light at the same moment. There are more lights than hands: every 5 s the wall replays your last loop as an echo, and the echo covers lights too. Lights are points, +1 for a quick set. 75 s. | No |
| Jar | **Lightfall** (`pour`) | Sweep a hand down over it | 1–2 | Light pours down one side, the jar waits on the other. Stand under the stream and slope an arm to the jar. Each full jar swaps the sides; later jars move. Two players each get a stream. | No |
| Eyes | **The Gloom** (`gloom`) | Sweep a hand up over it | 1–2, co-op | A shadow monster eats the light. Knock the falling sparks into it, and swat its arms before they reach the floor and it gets stronger. When it's worn out, both hands up brings the morning back. The round ends when you win, up to 75 s. | No |
| Figure | **Silhouette** (`silhouette`) | Both hands on it | 1–2 | Fill the shape of light before it closes. Up to 3 points a pose, for how well the body fits and the hands land. 14 poses. | No |
| Rock | **Shadow Storm** (`storm`) | Punch it | 1–2 | Catch stars (+1, +2 after five in a row). Rocks cost 2, unless you punch them fast enough to break them (+1). | No |
| Net | **Shadow Volley** (`volley`) | Two players touch it together | 1–2 | Shadow pong. Wide wall: guard your side. Upright wall: guard the floor, and the ball comes down on the other half. Solo, every return scores. Harder swings are faster. | No |
| Target | **Target Smash** (`smash`) | Grab it in a fist, then throw | 1–2 | Grab a ball (fist) and throw it (open hand), or bat it, at a target. Bullseye 3, ring 1. | No (throwing: yes) |
| Brush | **Light Paint** (`paint`) | Open palm for 1 s | 1–2, free play | Your hands paint light and the wall mirrors it; the pattern changes every 20 s. A fist wipes light away. It fades after 13 s. (Was Shadow Paint.) | No (wiping: yes) |
| Star | **Gesture Says** (`simon`) | Thumbs up | 1–2 | Copy the hand sign: first +2, second +1. "DON'T": keep still to score, copying costs 1. | **Yes**, hidden with `?hands=0` |

Without the hand model, sign patterns fall back to "hold a hand on it".

**Stars.** Every game but Light Paint gives up to three. The scores are in each game's `stars` and were set
from the built-in player (`npm run bench:games`), at very roughly an eighth, a third and half of what it scores.
**[not verified]** with people: expect to tune them.

## Costumes

Stars dress your shadow. The total over all games opens ten costumes, one after another: cat ears (1), bunny ears (3),
crown (6), bull horns (9), top hat (12), cape (15), bat wings (18), antlers (22), dragon (26) and angel wings (30).
A new one is put on as you win it. At home, **hold a hand on your head** for 0.6 s to change; each of two players picks
their own. Costumes are part of the drawn shadow only: they can't touch anything, so nobody scores more for wearing one.
In projector mode the shadow is your real one, so there are none.

## Clips

The last 12 s of a round and its result are filmed, with sound, and a **share** button shows with the results (and in the
pause menu). It holds the wall, never the camera's picture, stays in memory until you share it, and is replaced by the next
round's. Off in Settings → "Film the last seconds"; it also turns itself off on a device that can't film without losing frames.

**Difficulty** follows the player (`src/game/director.js`): good play speeds a game up, mistakes ease it off.

Bests are kept on the device, separately for one and two players. Nothing is sent anywhere.

## Developer shortcuts

| URL | Effect |
|---|---|
| `?game=<id>` | Skip the home screen and loop one game |
| `?show=1` | Start tonight's show as soon as someone steps in |
| `?round=20` | Override every game's round length |
| `?source=sim&bot=1&players=1` | Simulated players that really play |
| `?source=pointer` | Play with a mouse or a finger |
| `?debug=1` | fps, timings, each hand's gesture and grip |

Keys: `1`–`0` start one of the first ten games, `s` starts the show, `Esc`, `p` or space pauses.

## Adding a game

1. Create `src/games/<id>.js` with the module shape in `src/games/common.js`, including `bot()`: it plays the
   demo, the tests and the benches.
2. Add it to `GAMES` in `src/games/index.js`, a scene to `src/render/scenes.js` and a song to `src/audio/music.js`.
3. Give it a **distinct** start pattern (`test/patterns.test.js` checks) and, if needed, an icon in `src/render/kit.js`.
4. Run `npm run bench:games <id>` and set `stars`. `test/play.test.js` fails if playing doesn't earn stars or standing still does.
