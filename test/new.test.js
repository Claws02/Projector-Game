// Shadow Beat, the Gloom, costumes and clips: the promises they make.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gameById } from '../src/games/index.js';
import { PERFECT, PHRASES, WINDOW } from '../src/games/beat.js';
import { COSTUMES, anchorsOfFigure, changeCostume, costumeById, nextCostume, unlocked } from '../src/game/costumes.js';
import { ShadowField } from '../src/field.js';
import { bodyDistanceMap, bodyParts, solveFigure, standing } from '../src/tracker/figure.js';
import { GAMES } from '../src/games/index.js';
import { CLIP_TAIL, createClips, pickType, shareClip } from '../src/clip.js';
import { SHAPES, play } from '../tools/bench/play.mjs';

const beat = gameById('beat');
const gloom = gameById('gloom');

test('beat: lights land on the song\'s own beats, even when frames are uneven and the sound runs late', () => {
  const s = beat.create({ aspect: SHAPES.phone, players: 1 });
  let clock = 7.3; // beats into the song when the round starts
  let k = 0;
  for (let t = 0; t < 12; ) {
    const dt = [0.016, 0.033, 0.05, 0.017][k++ % 4];
    t += dt;
    clock += (dt * s.bpm) / 60;
    beat.step(s, { dt: dt * 0.97, field: null, occ: () => -1, rng: () => 0.5, bodies: [], aspect: SHAPES.phone, song: clock }); // the game's clock runs 3% slow
  }
  const off = (((clock - s.pos) % 1) + 1.5) % 1 - 0.5;
  assert.ok(Math.abs(off) < 0.06, `${off.toFixed(3)} beats off`);
  assert.ok(Math.abs((((clock - s.pos) % 4) + 6) % 4 - 2) < 0.06, 'bars line up too');
});

test('beat: on time is worth more than early or late, and far off is worth nothing', () => {
  const hit = (when) => {
    const s = beat.create({ aspect: SHAPES.phone, players: 1 });
    const events = [];
    let n = null;
    for (let i = 0; i < 400 && !(n && s.pos > n.t + 1); i++) {
      const on = n && s.pos >= n.t + when && s.pos < n.t + when + 0.3;
      events.push(...beat.step(s, { dt: 1 / 60, field: null, occ: (x, y) => (on && Math.hypot(x - n.x, y - n.y) < 0.05 ? 0 : -1), rng: () => 0, bodies: [], aspect: SHAPES.phone }));
      n ??= s.notes[0];
    }
    return events.filter((e) => e.type === 'pop')[0]?.points ?? 0;
  };
  assert.equal(hit(0), 2);
  assert.equal(hit(PERFECT + 0.08), 1);
  assert.equal(hit(WINDOW + 0.1), 0);
  assert.equal(hit(-0.9), 0, 'a quick tap long before the ring closes');
});

test('beat: ducking works, standing tall does not', () => {
  let ducks = 0;
  play(beat, { seconds: 60, onFrame: (_s, _i, evs) => { ducks += evs.filter((e) => e.type === 'correct').length; } });
  assert.ok(ducks >= 3, `${ducks} ducked`);
  assert.equal(play(beat, { seconds: 40, idle: true }).result.value, 0);
  for (const tier of PHRASES) for (const p of tier) assert.ok(p.every(([b]) => b >= 0 && b < 8), 'phrases are two bars long');
});

test('gloom: it can be beaten with time to spare, ends early, and needs both hands up at the end', () => {
  let at = 0;
  let before = false;
  const { state } = play(gloom, { onFrame: (s, i) => { if (s.hp <= 0 && !s.won) before = true; if (!at && gloom.finished(s)) at = i.time; } });
  assert.ok(before, 'hands up comes first');
  assert.ok(at > 25 && at < 65, `over after ${at.toFixed(0)} s`);
  assert.ok(gloom.result(state).value > 100);
});

test('gloom: an arm that reaches the floor gives it strength back', () => {
  let stolen = 0;
  const { state } = play(gloom, { idle: true, seconds: 30, onFrame: (_s, _i, evs) => { stolen += evs.filter((e) => e.type === 'hit').length; } });
  assert.ok(stolen >= 3);
  assert.equal(state.hp, 100);
});

const dressed = (c, pose = {}) => {
  const f = new ShadowField({ warp: false });
  f.resize(1);
  const j = solveFigure(Object.assign(standing(0.5, 0.64, 0.985), pose));
  const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  f.update({ stand: bodyDistanceMap(bodyParts(j), f), H: I, invH: I });
  const plain = { rgba: f.rgba.slice(), dist: f.dist[0].slice(), near: f.near.slice() };
  const shapes = c.make(anchorsOfFigure(j, 1.2));
  f.dress(0, shapes);
  return { f, plain, shapes };
};
test('costumes: each one shows, and none changes what the games can feel', () => {
  for (const c of COSTUMES) {
    const { f, plain, shapes } = dressed(c);
    let more = 0;
    for (let k = 0; k < f.rgba.length; k += 4) if (f.rgba[k] > 128 && plain.rgba[k] <= 128) more += 1;
    assert.ok(more > 40, `${c.id} adds ${more} cells`);
    assert.deepEqual(f.dist[0], plain.dist, `${c.id} touches nothing`);
    assert.deepEqual(f.near, plain.near);
    assert.ok(JSON.stringify(shapes).indexOf('null') < 0, `${c.id} has a hole in its numbers`);
  }
});

test('costumes: won in order, all within reach, and changing goes round what you have', () => {
  const most = GAMES.filter((g) => g.stars).length * 3;
  COSTUMES.forEach((c, k) => assert.ok(k === 0 || c.stars > COSTUMES[k - 1].stars));
  assert.ok(COSTUMES.at(-1).stars <= most, `${most} stars exist`);
  assert.equal(unlocked(0).length, 0);
  assert.equal(nextCostume(0).id, 'cat');
  const seen = [];
  for (let id = '', k = 0; k < 4; k++) { id = changeCostume(id, 6); seen.push(id); }
  assert.deepEqual(seen, ['cat', 'bunny', 'crown', '']);
  assert.equal(changeCostume('angel', 3), '', 'something you no longer have comes off');
  assert.equal(costumeById('nonsense'), null);
});

// A stand-in recorder and canvas: what is filmed, when, and when it gives up.
function studio() {
  const log = [];
  class Recorder {
    static isTypeSupported(t) { return t === 'video/mp4'; }
    constructor(stream) { this.stream = stream; }
    start() { log.push('start'); }
    stop() { log.push('stop'); this.ondataavailable({ data: { size: 9 } }); this.onstop(); }
  }
  const stream = () => ({ addTrack() {}, getVideoTracks: () => [{ stop() {} }] });
  const canvas = () => ({ width: 100, height: 200, hidden: false, captureStream: stream, getContext: () => ({ drawImage: () => log.push('draw') }) });
  globalThis.document = { createElement: canvas };
  return { log, Recorder, layers: [canvas(), canvas()] };
}
const round = (clips, fps = 60) => {
  for (let left = 30; left > 0; left -= 0.1) clips.step({ playing: true, results: false, left, title: 'Orb Pop', fps }, 0.1);
  for (let t = 0; t < 5; t += 0.1) clips.step({ playing: false, results: true, left: 0, title: 'Orb Pop', fps }, 0.1);
};
test('clips: the end of the round and its result, ready to share', () => {
  const { log, Recorder, layers } = studio();
  let ready = null;
  const clips = createClips({ layers, Recorder, onReady: (c) => { ready = c; } });
  round(clips);
  assert.deepEqual(log.filter((l) => l !== 'draw'), ['start', 'stop']);
  const frames = log.filter((l) => l === 'draw').length / 2;
  assert.ok(frames > CLIP_TAIL * 5 && frames < CLIP_TAIL * 5 + 40, `${frames} pictures`);
  assert.equal(ready.file.name, 'Shadow Wall Orb Pop.mp4');
  assert.equal(pickType(() => false), null);
});
test('clips: never at the cost of the game', () => {
  const { log, Recorder, layers } = studio();
  const clips = createClips({ layers, Recorder });
  round(clips, 40);
  assert.equal(log.length, 0, 'a slow phone never starts');
  for (let n = 0; n < 3; n++) for (const fps of [60, 30, 30, 30, 30]) clips.step({ playing: true, results: false, left: 9, title: '', fps }, 1);
  assert.equal(clips.available, false, 'two rounds that fell behind and it stops trying');
  assert.equal(clips.clip, null);
  const off = createClips({ layers, Recorder, enabled: () => false });
  round(off);
  assert.equal(off.clip, null, 'switched off in settings');
});
test('clips: go to the share sheet, and nowhere if the player backs out', async () => {
  const sent = [];
  const clip = { name: 'x', file: {} };
  assert.equal(await shareClip(clip, { canShare: () => true, share: async (d) => { sent.push(d); } }), 'shared');
  assert.equal(sent.length, 1);
  assert.equal(await shareClip(clip, { canShare: () => true, share: async () => { throw Object.assign(new Error(), { name: 'AbortError' }); } }), 'cancelled');
});
