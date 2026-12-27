// Boot: the page around the wall. Title screen, camera and models, pause menu,
// settings. The game itself is src/app.js.

import { parseConfig } from './config.js';
import { createRenderer } from './render/index.js';
import { createAudio } from './audio/engine.js';
import { createApp } from './app.js';
import { openSave } from './save.js';
import { createCameraPipeline, createSimPipeline } from './tracker/pipeline.js';
import { createPointerPipeline } from './tracker/pointer.js';
import { runCalibration } from './calibrate.js';
import { createClips, shareClip } from './clip.js';
import { closeCamera, explain, isApple, openCamera, reviveCamera } from './camera.js';

const CORNERS = 'projector-game.corners';
const $ = (id) => document.getElementById(id);

const cfg = parseConfig(location.search);
const canvas = $('stage');
const video = $('cam');
const overlay = $('overlay');
const menu = $('menu');
const save = openSave();
const { settings } = save;
const setStatus = (msg) => { $('status').textContent = msg; };
const readJSON = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };

// A crash should say so, not leave a frozen wall.
let failed = false;
function crash(err) {
  console.error(err);
  if (failed) return;
  failed = true;
  $('oops').hidden = false;
  $('oopsText').textContent = String(err?.message ?? err).slice(0, 200);
}
window.addEventListener('error', (e) => { if (e.error) crash(e.error); });
window.addEventListener('unhandledrejection', (e) => console.error('unhandled', e.reason)); // logged: the wall is still running

if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches && !readJSON('shadow-wall')) settings.calm = true;

const renderer = createRenderer(canvas, $('wallgl'), {
  gpu: cfg.gpu, quality: cfg.quality ?? 0, fixedQuality: cfg.quality !== null || cfg.film, projector: cfg.mode === 'projector',
});
const audio = createAudio(settings);
const app = createApp({ cfg, renderer, audio, save, video, corners: readJSON(CORNERS) });
app.remap();
window.addEventListener('resize', () => app.remap());

// The last seconds of every round, ready to send. The button waits by the pause button.
const clips = createClips({ layers: [$('wallgl'), canvas], audio, enabled: () => settings.clips && !cfg.film && cfg.mode !== 'projector',
  onReady: () => { $('clip').hidden = $('clip2').hidden = false; } });
function filmStep(dt) {
  const { flow, game, gameState } = app;
  clips.step({ playing: flow.phase === 'playing', results: flow.phase === 'results', left: flow.timeLeft, close: game?.climax?.(gameState), title: game?.title ?? '', fps: app.stats.fps }, dt);
}
const share = () => { if (clips.clip) shareClip(clips.clip); };
$('clip').addEventListener('click', share);
$('clip2').addEventListener('click', share);

document.fonts?.load?.('800 40px Outfit').catch(() => {});

// ---- the loop ------------------------------------------------------------------

let last = performance.now();
function frame(nowMs) {
  if (failed) return;
  const ms = nowMs - last;
  last = nowMs;
  if (!app.paused && document.visibilityState === 'visible') {
    if (ms > 0) app.stats.fps += (1000 / ms - app.stats.fps) * 0.05;
    app.step(nowMs / 1000, Math.min(0.05, Math.max(0, ms / 1000)));
    if (ms < 250) renderer.pace(ms);
    filmStep(ms / 1000);
    if (previewing && overlay.hidden && app.players) preview(false); // seen: the shadow takes over
  }
  requestAnimationFrame(frame);
}
if (cfg.film) { // frames are stepped from outside, so films and tests are exact
  let t = 1;
  window.__step = (dt = 1 / 30, n = 1, blind = false) => {
    app.blind = blind;
    for (let k = 0; k < n; k++) app.step((t += dt), dt);
    app.blind = false;
    return t;
  };
} else requestAnimationFrame(frame);
if (cfg.debug || cfg.film) window.__shadowWall = Object.assign(app, { renderer, audio, save, cfg });

// ---- starting --------------------------------------------------------------------

// Safari hides the camera question while the page is in full screen, so this comes
// after the camera. The tap may be too old by then: the next one does it instead.
function goFullscreen() {
  const root = document.documentElement;
  if (!root.requestFullscreen || document.fullscreenElement) return;
  const go = () => Promise.resolve(root.requestFullscreen()).catch(() => {});
  if (navigator.userActivation?.isActive ?? false) go();
  else window.addEventListener('click', () => { if (!document.fullscreenElement) go(); }, { once: true });
}

let previewing = false;
function preview(on) {
  previewing = on;
  video.classList.toggle('show', on && cfg.mode !== 'projector');
}
video.classList.toggle('mirror', cfg.mirror);
const cameraFrame = () => ({ width: video.videoWidth, height: video.videoHeight });

async function start(source) {
  $('start').disabled = $('try').disabled = true;
  audio.unlock();
  audio.scene('home');
  keepAwake();
  try {
    let pipeline;
    let size;
    if (source === 'camera') {
      setStatus('Allow the camera. The picture never leaves this device.');
      await openCamera(video, cfg, { onWaiting: () => setStatus("Still waiting for the camera. If you don't see a question about it, reload this page in Safari or Chrome.") });
      goFullscreen();
      if (cfg.calibrate) { overlay.hidden = true; return runCalibration({ canvas, video, key: CORNERS }); }
      preview(true);
      setStatus('The camera is on. Getting ready to see you… (the first time takes a little longer)');
      pipeline = await createCameraPipeline(video, {
        worker: cfg.worker, model: cfg.model, delegate: cfg.delegate, hands: cfg.hands, maxPlayers: cfg.maxPlayers,
        onStatus: (msg) => console.info(msg),
      });
      size = cameraFrame;
    } else {
      goFullscreen();
      pipeline = source === 'pointer' ? createPointerPipeline(canvas, { hands: cfg.hands })
        : createSimPipeline({ players: cfg.simPlayers, hands: cfg.hands, lag: cfg.simLag });
      size = () => pipeline.frame;
    }
    overlay.hidden = true;
    $('pause').hidden = false;
    app.connect(pipeline, size);
  } catch (err) {
    console.error(err);
    preview(false);
    closeCamera(video);
    setStatus(explain(err, { apple: isApple() }));
    $('start').disabled = $('try').disabled = false;
  }
  return undefined;
}

async function keepAwake() {
  try { await navigator.wakeLock?.request('screen'); } catch { /* not fatal */ }
}

// ---- pause menu and settings -------------------------------------------------------

function openMenu(open) {
  app.paused = open;
  menu.hidden = !open;
  $('restart').hidden = !app.game;
  $('quit').hidden = !app.game;
  if (open) { audio.suspend(); $('resume').focus(); } else { audio.resume(); last = performance.now(); }
}
function bindSettings() {
  for (const key of ['music', 'sfx']) {
    $(key).value = String(Math.round(settings[key] * 100));
    $(key).addEventListener('input', () => { settings[key] = Number($(key).value) / 100; audio.applyVolumes(); save.write(); });
  }
  for (const key of ['voice', 'calm', 'clips']) {
    $(key).checked = settings[key];
    $(key).addEventListener('change', () => { settings[key] = $(key).checked; save.write(); });
  }
}
bindSettings();
$('start').addEventListener('click', () => start(cfg.source));
$('try').addEventListener('click', () => start('pointer'));
$('pause').addEventListener('click', () => openMenu(true));
$('resume').addEventListener('click', () => openMenu(false));
$('restart').addEventListener('click', () => { openMenu(false); app.restart(); });
$('quit').addEventListener('click', () => { openMenu(false); app.quit(); });
$('reload').addEventListener('click', () => location.reload());

window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return;
  if (!overlay.hidden) return;
  if (e.key === 'Escape' || e.key === 'p' || e.key === ' ') { e.preventDefault(); openMenu(menu.hidden); return; }
  if (!menu.hidden) return;
  if (e.key === 's') app.startShow();
  const n = '1234567890'.indexOf(e.key);
  if (n >= 0 && app.games[n]) app.startGame(app.games[n].id);
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    keepAwake();
    last = performance.now();
    if (!app.paused) audio.resume();
    if (overlay.hidden) reviveCamera(video, cfg).catch((err) => crash(new Error(explain(err, { apple: isApple() }))));
  } else {
    audio.suspend();
    if (overlay.hidden && app.game) openMenu(true);
  }
});
window.addEventListener('pagehide', () => audio.suspend());

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
$('start').textContent = { camera: 'Start', pointer: 'Play', sim: 'Start the demo players' }[cfg.source];
$('start').disabled = false; // it says Loading until a tap can do something
window.__booted = true; // see guard.js
if (cfg.autostart) start(cfg.source);
