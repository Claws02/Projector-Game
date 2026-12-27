# Limits, proofs and ways around them

Every time something looked impossible, it was measured first, then an alternative was built and
measured the same way. Labels: **[measured]** run here, with the command to repeat it ·
**[calculated]** from published sizes · **[not verified]** needs a real phone, camera or projector.

"Here" is a cloud computer: simulated players, or a photograph fed in as the camera, in headless
Chrome with a software GPU. Nothing below was measured on a phone.

| # | What won't work | Way around it | Before → after |
|---|---|---|---|
| 1 | A shadow with no delay | Aim the shadow where the body will be | Touch lands 111 ms late → **36 ms** |
| 2 | Playing in the middle of a phone screen your body fills | Zoom the camera picture out per player | Body 103% of the wall height → **64%** |
| 3 | Reading instructions on a phone from 8 ft | Big words, a voice, and a shadow that shows you | Hint letters 1.6 arcmin → **6.4 arcmin** |
| 4 | Games where only skill scores, if any touch counts | Hits need a moving body part | Standing still earned 3 stars in 4 games → **0 stars in all** |
| 5 | A projector throwing darkness | Always throw light, and more of it | Every scene ≥ 0.40 of full white |
| 6 | Reading hand signs from a small camera picture | Ask the camera for twice the pixels | Fist at 8 ft: about 19 px → **about 38 px** |
| 7 | Volley across an upright phone | Stand the court up | 0.12 of space for a 0.09 ball → a rally from floor to ceiling |
| 8 | Knowing from here if a phone holds 60 fps | Four detail levels that adjust by themselves | [not verified] on a phone |
| 9 | Following a slow computer's few samples | Patience that follows the sample rate | Player lost between samples → never lost |
| 10 | Opening a camera in every browser | Ask first, then full screen; say what's wrong | Four causes shown and fixed |
| 11 | A picture that stays on the beat by itself | Read the time from the song | Up to 0.65 beats off after 12 s → **under 0.06** |
| 12 | Filming the screen from a web page | Film the wall's own layers | A 15 s video with sound, no camera picture |
| 13 | A costume that is part of a real outline | Draw it into the shadow, not into the rules | Every costume visible, touch map unchanged |

## 1. A shadow with no delay

**Why not [measured].** The camera and the vision model take time, 50 to 100 ms on typical phones
[not verified for yours], so the picture always shows where you *were*. The first version tried to
predict, but its speed estimate was so slow that prediction did no better than none: with a 70 ms
delay a moving hand was off by 0.0805 of the picture height with it and 0.0804 without.

**What works.** A Kalman filter that tells shaking from moving, and a shadow that is carried forward
limb by limb (`src/filters.js`, `src/field.js`).

`npm run bench:tracking`, 34 reaches by a simulated player whose true position is known:

| Delay | Touch lands late, old → new | Hand off by | Shadow area wrong |
|---|---|---|---|
| 50 ms | 77 → **18 ms** | 11.6 → **7.3 cm** | 20.8 → **9.7%** |
| 70 ms | 111 → **36 ms** | 15.6 → **10.8 cm** | 22.0 → **10.8%** |
| 100 ms | 127 → **49 ms** | 17.7 → **12.8 cm** | 22.7 → **11.5%** |

**What it costs.** 1 or 2 reaches in 34 no longer registered, because the predicted hand turned back
before the target. Predicting every joint freely gave better touch times (7 to 25 ms) but sometimes drew a
stretched or doubled arm for a frame, so limbs may not grow longer than they were just seen, and elbows are
predicted half as far. A hand held still shakes a little more than before: 0.29% of the
picture instead of 0.18% when the model's own shake is 0.3%. The shadow ignores movements that
small, so it doesn't show there.

## 2. Playing in the middle of a phone your body fills

**Why not [measured].** Shown a photograph of a standing man as a 720×960 camera picture, the plain
fit to an upright phone makes him 103% of the wall's height. His arms leave the wall sideways, so
most of the wall can't be reached and the rest is covered.

**What works.** `src/framing.js` measures the body and zooms the camera picture (0.62× for that
photograph) so the shadow is 64% of the wall, feet on the floor. It settles on the home screen and
holds still during a round. Bodies filling 50%, 70% and 92% of the camera picture all end up within
0.09 of that size (`test/wall.test.js`). Projector mode never does this: there the real shadow sets the size.

## 3. Reading a phone from across the room

**Why not [calculated].** An iPhone 15's screen is about 141 mm tall. A sharp eye (20/20) needs
letters 5 arcminutes high. The first version's hints were 1.1 mm capitals: 1.6 arcminutes at 8 ft.

**What works.** Nothing is smaller than 3.6% of the wall (5.0 arcminutes), instructions are 4.6%
(6.4) and scores 8.5% (11.8). `test/legibility.test.js` draws every screen and fails if any word is smaller.
5 arcminutes is still only just readable, so nobody has to read: a **voice** says what to do, and a
**demo shadow** plays the game first, by the real rules, for people to copy.
A TV or computer screen makes it easy.

## 4. Any touch scoring

**Why not [measured].** `npm run bench:games` plays every game with a skilled built-in player and with
someone who just stands there. With "any touch counts", standing still scored:

| Game (upright phone) | Player | Standing still | Standing still, now |
|---|---|---|---|
| Orb Pop | 236 | **240** | 0 |
| Keep It Up | 169 | **155** | 0 |
| Shadow Volley | 125 | **92** | 0 |
| Lightfall (first try) | 7 | **40** | 0 |
| Target Smash | 57 | 37 | 0 |

**What works.** A hit needs a body part moving at 0.12 wall heights a second or more (a lazy swipe is about 0.5).
Resting on a shadow only bumps. In Lightfall the stream falls on one side and the jar waits on the
other. `test/play.test.js` checks both players in every game, on an upright phone and a wide wall.

## 5. A projector can't throw a shadow

**Why not.** A projector only adds light; black is just "no light". A dark scene leaves nothing for
your body to block, so your real shadow vanishes.

**What works.** Every scene keeps the wall lit: 0.28 to 0.44 of full white on a phone's own screen,
and 1.6 times that with `?mode=projector` (at least 0.40, checked in `test/wall.test.js`).
[calculated] In a dim room that adds 5% of the projector's white, the darkest scene's shadow is then
about 10 times darker than the wall around it. [not verified] on a real projector.

## 6. Hand signs from a small picture

**Why not [measured].** The real hand model was given four signs shrunk to a set size, turned and
shifted eight ways each, with camera noise (32 tries a size):

| Hand length in the picture | Right sign |
|---|---|
| 12 px | 25% |
| 16 px | 78% |
| 20 px | 91% |
| 26 to 34 px | 94% |
| 40 to 68 px | 78 to 94% |

Below about 20 px it falls apart. [calculated] From 8 ft a phone held upright sees about 3.4 m of
wall, so in a 640-line picture a fist is about 19 px: right on the edge, and worse further back.

**What works.** The camera is asked for 1280 pixels, which doubles that to about 38 px. The body
model shrinks its picture anyway, so it costs that model nothing. More pixels than that didn't help.
One try in ten to twenty is still wrong, so a sign must hold for a moment, and three readings vote.
No game needs signs except Gesture Says.

## 7. Volley on an upright phone

**Why not.** [calculated] An upright phone is 0.46 of its height wide. Two shadows at half the wall's height take
0.17 each with their arms down, which leaves 0.12 in all for a ball that is 0.09. [measured] With one player the
gap to the wall was so small that somebody standing still "returned" 92 balls in a minute.

**What works.** On an upright wall the court stands up. You defend the floor, the ball bounces off the
top and always comes down on the other player's half, so you take turns. Wide walls keep the
sideways court.

## 8. Will it hold 60 frames a second?

**Why it can't be answered here.** This computer has no GPU, so its frame times say nothing about a phone.

**What was done instead.** `src/render/governor.js` watches real frame times and steps through four
detail levels, down within about a second when frames are late. It settles on a level that holds 60 in
three made-up phones, from fast to very slow (`test/wall.test.js`). `?debug=1` shows the numbers on
the wall. [not verified] on an iPhone.

## 9. Slow computers

**Why not [measured].** With the real models on this computer's processor, samples came 1 to 3 times a second.
Tracks were dropped after 0.35 s without one, so the shadow vanished between samples and a round never started.

**What works.** The patience now follows the measured sample rate (`slack` in `src/tracks.js`). At 2.5
samples a second a player is never lost. The shadow then lags, but the game runs.

## 10. A camera that doesn't open

**What stops it.** Each of these was shown to fail before the fix and to work after it.

| Cause | Proof | What works instead |
|---|---|---|
| Safari shows no camera question while a page is in full screen (WebKit bugs [244250](https://bugs.webkit.org/show_bug.cgi?id=244250) and [274820](https://bugs.webkit.org/show_bug.cgi?id=274820), both open), and Start went to full screen first. iPads have page full screen; iPhones mostly don't. | [measured] `npm run smoke` with a stand-in camera that behaves that way: the old page never gets its answer, `full screen, ask`. | Camera first, then full screen: `ask, allowed, full screen`. If the tap is too old by then, the next tap does it. |
| No GPU drawing in workers. The worker failed on every picture, and the fallback on the page then crashed in the same way. | [measured] WebKitGTK 2.52, real models: "Something went wrong: GLctx.activeTexture" seconds after the camera opened. | The worker checks first; the page gives MediaPipe an ordinary canvas. Same browser, same models: the man in the photograph is found and becomes the player. |
| Old and new files mixed for ten minutes after an update, the time GitHub Pages lets a browser keep a file. | [measured] Second visit after an update, in Chrome: new page, old script. | The service worker always asks the server, and the page's own addresses carry the version: new page, new script. |
| An app's built-in browser without camera access. | [measured] The old message was "Couldn't start: This browser can't use the camera". | It says to open the page in Safari. |

**What can't be done.** A page can't open the camera without the player's yes, turn a "no" back into a question, or find
out why Safari said no. So the title screen says which of these it was, what to tap, and gives a short code.

**Not verified:** which of these it was on Caleb's phone.

## 11. Staying on the beat

**Why it won't stay by itself.** The game's clock counts frames and drops time when a frame is very late; the song runs on the
sound card. In the test the game's clock is 3% slow: after 12 s that is 0.36 s, or 0.65 of a beat at 108 beats a minute [calculated].

**What works [measured].** The game asks the song where it is, sound delay included, and glides to it. With the same slow clock and
uneven frames the lights are within 0.06 of a beat, on the right beat of the bar (`test/new.test.js`).
A touch is judged by where the shadow is predicted to be now (part 1). [not verified]: how it feels on a phone, and over Bluetooth
speakers, which add a delay that a browser doesn't always report.

## 12. A clip of the round

**What can't be done.** A web page can't start the phone's screen recorder, and it can't save to Photos without the player's tap.

**What works [measured].** The page draws the wall and its words on one canvas and records it with the game's sound. In Chrome, filming in
real time at 59 frames a second: 442×960, 15 s, picture and sound, 3.6 MB, handed to the share sheet as a video file. The camera's picture
isn't one of the layers. Where a browser can't record, or frames fall behind, there is no button and the game is unchanged.
[not verified] on an iPhone, where Safari's own recorder makes the mp4.

## 13. Costumes

**Why not in the outline.** Games feel the outline: wings would reach lights that arms can't, and score.

**What works [measured].** The costume goes into the drawn shadow after the rules have read it. All ten add visible shadow and leave the
touch map exactly as it was (`test/new.test.js`). Cost on this computer's processor: 0.1 to 1.7 ms a frame, the dragon the most.

## The real camera path

[measured] The real pose and hand models load and run in the worker under the page's security policy,
find the man in the photograph and take his outline, cap included. The hand model called his lower hand,
which is open, a thumbs up: one more reason a sign has to be held before it counts.
The vision files came from the same version's npm package, because the CDN can't be reached from here.
Photo: MediaPipe's own test images (Apache 2.0), not included in this repo.
