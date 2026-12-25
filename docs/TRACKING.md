# Tracking Pipeline

How a camera frame becomes a smooth shadow on the wall, and the knobs to tune it.

```
camera 30 Hz ──▶ ImageBitmap ──▶ [ Web Worker ]                         (src/tracker/worker.js)
                                  pose model (full → lite if slow)       (mediapipe.js)
                                  hand model on wrist-crop mosaic,       (hands.js)
                                  every other frame
              ◀── sample { detections, masks, hand readings } ──
render 60 Hz ──▶ PlayerTracks: confirm · dedupe · match · coast ·        (src/tracks.js)
                 Kalman filter · look ahead to now                       (src/filters.js)
             ──▶ framing: zoom so the shadow is a good size (phone mode)  (src/framing.js)
             ──▶ ShadowField: carry the mask to where the body is now,    (src/field.js)
                 distance and direction to the shadow at every point
             ──▶ HandStates: palm from filtered pose · gesture vote ·    (src/handstate.js)
                 grip hysteresis
             ──▶ games / home  ──▶  WebGL2 wall + Canvas 2D text         (src/render/)
```

## What fixes which glitch

| Glitch | Cause | Fix |
|---|---|---|
| Shadow blinks out | Pose model misses a frame, so the shadow vanished for that frame | A track **coasts** on its last shadow for 0.35 s, then fades over 0.3 s (`coast`, `fade`) |
| Shadow steps / lags | Shadow only changed at camera rate, showed the past, and inference blocked the render loop | Inference runs **in a worker**; landmarks are **predicted** to render time (`maxLead` 0.15 s, tapering off after 0.1 s because hands stop); the shadow field **carries each limb's shadow** along with them |
| Shadow vanishes between samples on a slow computer | Coasting was shorter than the time between samples | Coasting grows with the measured sample rate (`slack`) |
| Shadow cut off with a ruler | The camera picture ends mid-wall when zoomed out | It **fades** over the last 3% of the picture (`EDGE_FADE`) |
| Body fills an upright phone | Plain cover fit | **Auto-framing** to 64% of the wall (upright) or 72% (wide), 50% for two on an upright wall. Settles on the home screen, still during rounds |
| Ghost players | One-frame false detections | A new person must appear in **3 samples in a row** (`confirmSamples`) with a visible torso (`minVisibility`) and a real mask area (`minArea`) |
| P1/P2 swap | Model returns people in random order | Detections match tracks by **predicted** position; confirmed tracks win ties; one person reported twice is **deduped** (`dedupeDist`) |
| Jumpy hands / false punches | Raw landmark noise, so noisy velocity | **Kalman filter** on every landmark. Noise misses left and right by turns, movement keeps missing the same way; that difference (`wake`) decides how much it trusts a new sample |
| Wrong gesture flickers | Single misclassified frames | Gesture = **score-weighted vote of the last 3 readings**; grip adds hysteresis on top |
| Soft or blocky shadow edges | A mask is far coarser than the screen | The field stores **signed distance**, which stays smooth when enlarged, and the shader draws the edge from it |

## URL switches

| Param | Default | Use when |
|---|---|---|
| `model=lite\|full` | full, auto-switches to lite if average inference > 50 ms | Force a model to compare steadiness against speed |
| `worker=0` | worker on | Compare against main-thread tracking, or if the worker fails on a device (it also falls back automatically) |
| `delegate=cpu` | GPU, falling back to CPU | If GPU inference in the worker feels janky on a device |
| `gpu=0` | WebGL2 wall | Simple 2D wall (also the fallback without WebGL2) |
| `quality=0..3` | adapts to the frame rate | Fix the detail level (0 best) |
| `lead=20` | 0 | Extra camera delay to make up for, in ms, if the shadow trails you |
| `warp=0`, `framing=0` | on | Compare without the carried shadow or the zoom |
| `camwidth=640` | 1280 | Smaller camera picture (hand signs suffer, see `PROOFS.md`) |
| `debug=1` | off | Shows render fps, draw ms, shadow path, pipeline (`pose-full-gpu@worker`), camera Hz, inference ms, per-hand gesture |

## Measured here (headless Chromium, software GPU, fake camera)

Absolute numbers are meaningless on a software GPU. The comparison is what matters:

| Setup | Rendered frames in 10 s | Frames > 100 ms |
|---|---|---|
| lite model, CPU, **worker** | 230 | 1 |
| lite model, CPU, main thread | 83 | 74 |

GPU inference in the worker also loads and runs. Headless Chromium shares one software GPU
between the worker and the page, so it still stutters there; a real phone GPU doesn't have
that limit. **Not verified on an iPhone yet.** Check `?debug=1` on the device.

`npm run bench:tracking` compares the first version's tracking with this one; results and costs are in
[`PROOFS.md`](PROOFS.md).

Tuning constants live in `TRACK_DEFAULTS` (`src/tracks.js`), `Kalman2` (`src/filters.js`), the top of
`src/field.js` and `HandStates` (`src/handstate.js`).
