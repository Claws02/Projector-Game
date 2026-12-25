// Opening the camera: the order, the second try, and what the player is told.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { closeCamera, explain, openCamera, reviveCamera } from '../src/camera.js';

const cfg = { facingMode: 'user', camWidth: 1280 };
const failure = (name) => Object.assign(new Error(name), { name });
let calls;
let answers;
const stream = () => { const track = { readyState: 'live', stop() { this.readyState = 'ended'; } }; return { getTracks: () => [track], getVideoTracks: () => [track] }; };
const makeVideo = (play = async () => { calls.push('play'); }) => ({ srcObject: null, paused: false, play });
const set = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });

beforeEach(() => {
  calls = [];
  answers = [];
  set('window', { isSecureContext: true });
  set('document', { fullscreenElement: null, async exitFullscreen() { calls.push('leave full screen'); } });
  set('navigator', { userAgent: '', maxTouchPoints: 0, mediaDevices: { async getUserMedia(c) {
    calls.push(c.video.width ? 'ask' : 'ask for anything');
    const a = answers.shift();
    if (a instanceof Error) throw a;
    return a ?? stream();
  } } });
});

test('camera: leaves full screen before asking, because Safari hides the question there', async () => {
  document.fullscreenElement = {};
  await openCamera(makeVideo(), cfg);
  assert.deepEqual(calls, ['leave full screen', 'ask', 'play']);
});

test('camera: a camera that refuses the size is asked again for any picture; a no is a no', async () => {
  answers = [failure('OverconstrainedError')];
  await openCamera(makeVideo(), cfg);
  assert.deepEqual(calls, ['ask', 'ask for anything', 'play']);
  calls = [];
  answers = [failure('NotAllowedError')];
  await assert.rejects(openCamera(makeVideo(), cfg), { name: 'NotAllowedError' });
  assert.deepEqual(calls, ['ask'], 'never ask twice after a no');
});

test('camera: an unanswered question is noticed, and a camera with no picture is let go', async () => {
  let waited = 0;
  navigator.mediaDevices.getUserMedia = () => new Promise((r) => { setTimeout(() => r(stream()), 40); });
  await openCamera(makeVideo(), cfg, { patience: 5, onWaiting: () => { waited += 1; } });
  assert.equal(waited, 1);
  const s = stream();
  navigator.mediaDevices.getUserMedia = async () => s;
  const video = makeVideo(() => new Promise(() => {}));
  await assert.rejects(openCamera(video, cfg, { pictureWait: 5 }), { name: 'NoPicture' });
  assert.equal(s.getTracks()[0].readyState, 'ended');
  assert.equal(video.srcObject, null);
});

test('camera: comes back after a call ended the picture', async () => {
  const video = makeVideo();
  await openCamera(video, cfg);
  await reviveCamera(video, cfg);
  assert.deepEqual(calls, ['ask', 'play'], 'a live camera is left alone');
  video.srcObject.getTracks()[0].stop();
  await reviveCamera(video, cfg);
  assert.deepEqual(calls, ['ask', 'play', 'ask', 'play']);
  closeCamera(video);
  await reviveCamera(video, cfg);
  assert.equal(calls.length, 4, 'a closed camera stays closed');
});

test('camera: every failure tells the player what to do', () => {
  assert.match(explain(failure('NotAllowedError'), { apple: true }), /Safari.*Allow/);
  assert.match(explain(failure('NoCameraHere'), { apple: true }), /Open this page in Safari/);
  assert.match(explain(failure('NotReadableError')), /Another app/);
  assert.match(explain(new Error('Failed to fetch dynamically imported module')), /internet/);
  assert.match(explain(new Error('odd')), /odd/);
});

test('page: the addresses carry the version, so an update is never half old', () => {
  const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)));
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const f of ['src/main.js', 'src/guard.js', 'style.css']) assert.ok(html.includes(`${f}?v=${version}`), `${f} needs ?v=${version}`);
  assert.doesNotMatch(readFileSync(new URL('../style.css', import.meta.url), 'utf8'), /#cam[^}]*display:\s*none/);
});
