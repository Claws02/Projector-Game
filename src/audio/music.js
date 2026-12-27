// Music that follows the play. Each scene has a key, a tempo and four chords;
// layers join as the intensity rises: pad, bass, arpeggio, drums, lead.
// Notes are scheduled a little ahead of time on the audio clock, so the beat
// stays steady even when a frame is late.

const LOOKAHEAD = 0.14;  // s scheduled ahead
const TICK = 40;         // ms between scheduler runs

// chords: semitones from the root. A chord is any set; the first note is the bass.
const MIN7 = [0, 3, 7, 10];
const MAJ7 = [0, 4, 7, 11];
const up = (c, n) => c.map((v) => v + n);
export const SONGS = {
  home:   { bpm: 84,  root: 57, chords: [MIN7, up(MAJ7, 8), up(MAJ7, 3), up(MIN7, 7)], arp: [0, 2, 1, 3], swing: 0.1, drums: 0 },
  orbs:   { bpm: 104, root: 57, chords: [MIN7, up(MAJ7, 5), up(MAJ7, 8), up(MIN7, 7)], arp: [0, 1, 2, 3, 2, 1], swing: 0, drums: 1 },
  keepup: { bpm: 96,  root: 60, chords: [MAJ7, up(MIN7, 9), up(MAJ7, 5), up(MAJ7, 7)], arp: [0, 2, 3, 1], swing: 0.16, drums: 1 },
  storm:  { bpm: 126, root: 52, chords: [MIN7, MIN7, up(MAJ7, 8), up(MAJ7, 10)], arp: [0, 3, 2, 3], swing: 0, drums: 2 },
  volley: { bpm: 116, root: 55, chords: [MIN7, up(MAJ7, 10), up(MAJ7, 8), up(MAJ7, 10)], arp: [0, 2, 1, 2], swing: 0.08, drums: 2 },
  smash:  { bpm: 120, root: 54, chords: [MIN7, up(MAJ7, 3), up(MAJ7, 8), up(MAJ7, 10)], arp: [0, 1, 3, 2], swing: 0, drums: 2 },
  paint:  { bpm: 72,  root: 60, chords: [MAJ7, up(MIN7, 4), up(MAJ7, 5), up(MIN7, 9)], arp: [0, 1, 2, 3, 2, 1, 2, 1], swing: 0.12, drums: 0 },
  simon:  { bpm: 108, root: 62, chords: [MAJ7, up(MIN7, 2), up(MAJ7, 5), up(MAJ7, 7)], arp: [0, 2, 1, 3], swing: 0.14, drums: 1 },
  echo:   { bpm: 90,  root: 53, chords: [MIN7, up(MAJ7, 8), up(MAJ7, 3), up(MAJ7, 10)], arp: [0, 1, 2, 3], swing: 0, drums: 1 },
  pour:   { bpm: 80,  root: 58, chords: [MAJ7, up(MAJ7, 5), up(MIN7, 9), up(MAJ7, 5)], arp: [0, 2, 3, 2, 1, 3], swing: 0.1, drums: 0 },
  beat:   { bpm: 108, root: 57, chords: [MIN7, up(MAJ7, 8), up(MAJ7, 3), up(MAJ7, 10)], arp: [0, 2, 3, 1, 2, 3, 1, 2], swing: 0, drums: 2 },
  gloom:  { bpm: 132, root: 50, chords: [MIN7, up(MAJ7, 1), MIN7, up(MAJ7, 10)], arp: [0, 3, 1, 3], swing: 0, drums: 2 },
  silhouette: { bpm: 112, root: 56, chords: [MIN7, up(MAJ7, 5), up(MAJ7, 10), up(MAJ7, 3)], arp: [0, 2, 1, 3], swing: 0.06, drums: 2 },
};

export const beatsPerLoop = 16; // 4 bars; Echo's loops are cut to this

export function createMusic(ctx, out, { noise }) {
  let song = null;
  let level = 0.3;
  let shown = 0.3;
  let step = 0;       // sixteenths since the song began
  let nextAt = 0;
  let startAt = 0;
  let timer = null;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 5200;
  lp.connect(out);

  const hz = (n) => 440 * 2 ** ((n - 69) / 12);
  const sixteenth = () => 60 / song.bpm / 4;

  function voice(freq, t, { type = 'sawtooth', dur = 0.3, gain = 0.1, attack = 0.005, cutoff = 1200, detune = 0, env = 1 } = {}) {
    const o = ctx.createOscillator();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    o.detune.value = detune;
    f.type = 'lowpass';
    f.frequency.setValueAtTime(cutoff * (1 + env), t);
    f.frequency.exponentialRampToValueAtTime(Math.max(80, cutoff), t + dur * 0.6);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.setValueAtTime(gain, t + Math.max(attack, dur * 0.5));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f).connect(g).connect(lp);
    o.start(t);
    o.stop(t + dur + 0.02);
  }
  function hit(t, { from, to, dur, gain }) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + dur * 0.5);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(lp);
    o.start(t);
    o.stop(t + dur + 0.02);
  }
  function shh(t, { freq, dur, gain, type = 'highpass' }) {
    const s = ctx.createBufferSource();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    s.buffer = noise;
    f.type = type;
    f.frequency.value = freq;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(lp);
    s.start(t, (step * 0.137) % 1.5);
    s.stop(t + dur + 0.02);
  }

  function schedule(t) {
    const s = step % 16;
    const bar = Math.floor(step / 16) % 4;
    const chord = song.chords[bar];
    const L = shown;
    const len = sixteenth();
    if (s === 0) { // pad: a soft chord every bar
      chord.forEach((n, k) => voice(hz(song.root + n + (k > 2 ? -12 : 0)), t, { dur: len * 16.5, gain: 0.030 + 0.012 * L, attack: len * 3, cutoff: 500 + 900 * L, detune: k % 2 ? 7 : -7, env: 0.3 }));
    }
    const bassOn = song.drums === 2 ? s % 4 === 2 || s === 0 || s === 11 : s === 0 || s === 6 || s === 10;
    if (L > 0.12 && bassOn) voice(hz(song.root - 24 + chord[0] + (s === 11 ? 12 : 0)), t, { type: 'triangle', dur: len * 3, gain: 0.17, cutoff: 480 });
    if (L > 0.25 && s % 2 === 0) {
      const a = song.arp[(step / 2) % song.arp.length | 0];
      const oct = L > 0.7 && s % 8 === 4 ? 24 : 12;
      voice(hz(song.root + chord[a % chord.length] + oct), t + (s % 4 === 2 ? song.swing * len * 2 : 0), { type: 'square', dur: len * 2.4, gain: 0.018 + 0.022 * L, cutoff: 900 + 1800 * L });
    }
    if (song.drums && L > 0.35) {
      if (s % 4 === 0 && (song.drums === 2 || s % 8 === 0)) hit(t, { from: 130, to: 44, dur: 0.26, gain: 0.34 });
      if (s % 4 === 2) shh(t, { freq: 7000, dur: 0.05, gain: 0.045 });
    }
    if (song.drums && L > 0.55) {
      if (s === 4 || s === 12) { shh(t, { freq: 1500, dur: 0.16, gain: 0.10, type: 'bandpass' }); hit(t, { from: 210, to: 150, dur: 0.1, gain: 0.10 }); }
      if (s % 2 === 1) shh(t, { freq: 9000, dur: 0.03, gain: 0.022 });
    }
    if (L > 0.78 && (s === 0 || s === 3 || s === 6 || s === 10 || s === 12)) {
      const m = [3, 2, 4, 1, 3][[0, 3, 6, 10, 12].indexOf(s)];
      voice(hz(song.root + 24 + (chord[m % 4] ?? 0) - (m > 3 ? 0 : 12)), t, { type: 'sawtooth', dur: len * 2.6, gain: 0.026, cutoff: 2400 });
    }
  }

  function run() {
    if (!song || ctx.state !== 'running') return;
    if (nextAt < ctx.currentTime - 0.3) { // woke from a pause: carry on from now
      startAt += ctx.currentTime + 0.05 - nextAt;
      nextAt = ctx.currentTime + 0.05;
    }
    while (nextAt < ctx.currentTime + LOOKAHEAD) {
      if (step % 4 === 0) shown += (level - shown) * 0.45; // layers change on the beat
      schedule(nextAt);
      nextAt += sixteenth();
      step += 1;
    }
  }

  return {
    noise,
    play(name) {
      if (song === SONGS[name]) return;
      song = SONGS[name];
      step = 0;
      nextAt = startAt = ctx.currentTime + 0.06;
      shown = Math.min(shown, 0.4);
      timer ??= setInterval(run, TICK);
    },
    stop() { song = null; clearInterval(timer); timer = null; },
    setLevel(v) { level = Math.max(0, Math.min(1, v)); },
    beat() {
      if (!song) return 0;
      const b = (ctx.currentTime - startAt) / (60 / song.bpm);
      return b < 0 ? 0 : b % 1;
    },
    // Beats since the song began, as heard: later than scheduled by the output's delay
    // (a Bluetooth speaker can add a fifth of a second).
    position() {
      if (!song) return null;
      return ((ctx.currentTime - (ctx.outputLatency || ctx.baseLatency || 0) - startAt) * song.bpm) / 60;
    },
    // nth note of the current chord as a MIDI number, rising through octaves.
    chordNote(n) {
      if (!song) return 60 + n;
      const bar = Math.floor(Math.max(0, step - 1) / 16) % 4;
      const c = [...song.chords[bar]].map((v) => ((v % 12) + 12) % 12).sort((a, b) => a - b);
      return song.root + 12 + c[((n % c.length) + c.length) % c.length] + 12 * Math.floor(n / c.length);
    },
  };
}
