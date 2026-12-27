// Sound: one Web Audio graph, no files. Music, effects and voice have their own
// volume. The music (music.js) sets the key; every effect picks its notes from
// the chord that's playing, so the players' touches are part of the tune.
//
// Browsers only start audio after a tap (kiosks: --autoplay-policy=no-user-gesture-required),
// so call unlock() from one. iOS ignores touchstart; a click is fine.

import { SONGS, createMusic } from './music.js';
import { createVoice } from './voice.js';

export const midi = (n) => 440 * 2 ** ((n - 69) / 12);

export function createAudio(settings) {
  let ctx = null;
  let bus = null;
  let music = null;
  let out = null;
  let tap = null;
  const voice = createVoice(settings, (on) => duck(on));
  let lastNudge = 0;

  const ready = () => ctx && ctx.state === 'running';

  function build() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC({ latencyHint: 'interactive' });
    const master = ctx.createDynamicsCompressor();
    master.threshold.value = -14;
    master.ratio.value = 4;
    const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; };
    // Loud enough for a phone across the room, with a limiter and a soft
    // ceiling behind it: a compressor alone lets the first instant of a hit through.
    const ceiling = ctx.createWaveShaper();
    ceiling.curve = Float32Array.from({ length: 1025 }, (_, k) => { const x = k / 512 - 1; const a = Math.abs(x); return Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.27 * Math.tanh((a - 0.7) / 0.27)); });
    ceiling.connect(ctx.destination);
    out = ceiling;
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -4;
    limit.ratio.value = 20;
    limit.attack.value = 0.001;
    limit.release.value = 0.08;
    limit.connect(gain(0.92, ceiling));
    master.connect(gain(1.5, limit));
    const reverb = ctx.createConvolver();
    reverb.buffer = room(ctx, 2.4);
    const wet = gain(0.5, master);
    reverb.connect(wet);
    bus = { master, reverb, music: gain(1, master), sfx: gain(1, master) };
    bus.musicSend = gain(0.35, reverb);
    bus.sfxSend = gain(0.45, reverb);
    bus.music.connect(bus.musicSend);
    bus.sfx.connect(bus.sfxSend);
    music = createMusic(ctx, bus.music, { noise: noise(ctx) });
    applyVolumes();
  }

  function applyVolumes() {
    if (!bus) return;
    const t = ctx.currentTime;
    bus.music.gain.setTargetAtTime(0.75 * settings.music, t, 0.05);
    bus.sfx.gain.setTargetAtTime(0.9 * settings.sfx, t, 0.05);
  }

  function duck(on) {
    if (bus) bus.music.gain.setTargetAtTime(0.75 * settings.music * (on ? 0.45 : 1), ctx.currentTime, 0.12);
  }

  // One plucked or sustained note. at: seconds from now.
  function tone(freq, { type = 'sine', dur = 0.25, gain = 0.2, slide = 1, at = 0, attack = 0.004, cutoff = 0, pan = 0 } = {}) {
    if (!ready() || settings.sfx <= 0) return;
    const t = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slide !== 1) osc.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let out = osc;
    if (cutoff) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = cutoff;
      out.connect(f);
      out = f;
    }
    out.connect(env);
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      env.connect(p).connect(bus.sfx);
    } else env.connect(bus.sfx);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  function hiss({ dur = 0.25, gain = 0.2, from = 1200, to = 300, at = 0, q = 1 } = {}) {
    if (!ready() || settings.sfx <= 0) return;
    const t = ctx.currentTime + at;
    const src = ctx.createBufferSource();
    src.buffer = music.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = q;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const env = ctx.createGain();
    env.gain.setValueAtTime(gain, t);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(env).connect(bus.sfx);
    src.start(t, Math.random());
    src.stop(t + dur + 0.02);
  }

  // The nth note of the chord playing right now, starting from the middle.
  const chord = (n, octave = 0) => midi((music?.chordNote(n) ?? 60 + [0, 4, 7][((n % 3) + 3) % 3] + 12 * Math.floor(n / 3)) + 12 * octave);
  // Each player has a timbre, so you can hear who scored.
  const VOICE = [{ type: 'triangle', pan: -0.35 }, { type: 'square', cutoff: 1800, pan: 0.35 }];
  function pluck(n, player, { gain = 0.24, dur = 0.42, octave = 0, at = 0 } = {}) {
    const v = VOICE[player] ?? VOICE[0];
    tone(chord(n, octave), { ...v, gain: gain * (player === 1 ? 0.6 : 1), dur, at });
    tone(chord(n, octave + 1), { type: 'sine', gain: gain * 0.35, dur: dur * 1.5, at });
  }

  return {
    get ready() { return Boolean(ready()); },
    get context() { return ctx; },
    voice,
    unlock() {
      if (!ctx) build();
      if (ctx && ctx.state !== 'running') ctx.resume();
      voice.unlock();
    },
    applyVolumes,
    suspend() { ctx?.suspend(); voice.stop(); },
    resume() { ctx?.resume(); },
    // name: a song in SONGS. level 0..1: how many layers play.
    scene(name) { music?.play(SONGS[name] ? name : 'home'); },
    intensity(v) { music?.setLevel(v); },
    // Everything you hear, as a recordable track (for clips).
    get track() {
      if (!ctx?.createMediaStreamDestination) return null;
      if (!tap) { tap = ctx.createMediaStreamDestination(); out.connect(tap); }
      return tap.stream.getAudioTracks()[0] ?? null;
    },
    stopMusic() { music?.stop(); },
    // 0..1 through the current beat, for lights that pulse in time.
    get beat() { return ready() ? music.beat() : (performance.now() / 500) % 1; },
    // Beats into the song, or null without sound (games then count for themselves).
    get position() { return ready() ? music.position() : null; },
    say: (text, o) => voice.say(text, o),

    // ---- effects, by event ------------------------------------------------------
    play(ev) {
      const p = ev.player ?? 0;
      switch (ev.type) {
        case 'pop':
          if (ev.kind === 'gold') {
            [0, 1, 2, 4].forEach((n, k) => pluck(n + 2, p, { at: k * 0.055, gain: 0.2, dur: 0.6 }));
            hiss({ dur: 0.5, gain: 0.05, from: 5000, to: 9000 });
          } else pluck((ev.combo ?? 0) % 9, p);
          break;
        case 'bounce': pluck((ev.count ?? 0) % 7, p, { gain: 0.22, dur: 0.35 }); tone(110, { type: 'sine', dur: 0.12, gain: 0.25, slide: 0.6 }); break;
        case 'goldTouch': tone(chord(4), { dur: 0.7, gain: 0.12, attack: 0.03 }); break;
        case 'nudge':
          if (!ready() || ctx.currentTime - lastNudge < 0.1) return;
          lastNudge = ctx.currentTime;
          tone(chord(Math.floor(Math.random() * 3), -1), { dur: 0.16, gain: 0.12 });
          break;
        case 'grab': tone(chord(0, -1), { dur: 0.12, gain: 0.25, slide: 1.5 }); break;
        case 'throw': hiss({ dur: 0.3, gain: 0.14, from: 500, to: 2600 }); break;
        case 'hit': tone(70, { type: 'triangle', dur: 0.4, gain: 0.5, slide: 0.5 }); hiss({ dur: 0.35, gain: 0.25, from: 900, to: 140 }); break;
        case 'miss': tone(chord(1, -1), { type: 'triangle', dur: 0.5, gain: 0.14, slide: 0.6 }); break;
        case 'score': [0, 2, 4].forEach((n, k) => pluck(n, p, { at: k * 0.07 })); break;
        case 'prompt': tone(chord(2, 1), { dur: 0.25, gain: 0.12 }); break;
        case 'correct': pluck(2, p); pluck(4, p, { at: 0.08 }); break;
        case 'wrong': tone(chord(0, -2), { type: 'sawtooth', cutoff: 500, dur: 0.4, gain: 0.25, slide: 0.8 }); break;
        case 'grains': tone(chord(ev.n % 8, 1), { dur: 0.09, gain: 0.025 + 0.03 * Math.min(1, ev.amount), pan: ev.pan ?? 0 }); break;
        case 'burst':
          [0, 1, 2, 3, 4, 5].forEach((n, k) => pluck(n, p, { at: k * 0.045, gain: 0.2, dur: 0.9 }));
          tone(55, { dur: 0.7, gain: 0.5, slide: 0.6 });
          hiss({ dur: 0.9, gain: 0.12, from: 800, to: 7000, q: 0.6 });
          break;
        case 'select':
          [0, 1, 2, 3, 4].forEach((n, k) => pluck(n, 0, { at: k * 0.06, gain: 0.22, dur: 0.7 }));
          hiss({ dur: 0.7, gain: 0.1, from: 400, to: 5000, q: 0.7 });
          break;
        case 'firework': pluck(ev.n + 2, ev.n % 2, { gain: 0.16, dur: 0.6, octave: 1 }); hiss({ dur: 0.4, gain: 0.07, from: 3000, to: 900 }); break;
        case 'feed': pluck(ev.n % 8, p, { gain: 0.13, dur: 0.25, octave: 1 }); break;
        case 'reach': tone(chord(0, -2), { type: 'sawtooth', cutoff: 380, dur: 1.1, gain: 0.2, slide: 1.4, attack: 0.2 }); break;
        case 'loop': tone(chord(0, 1), { dur: 0.8, gain: 0.16 }); hiss({ dur: 0.5, gain: 0.08, from: 6000, to: 800 }); break;
        case 'dress': [0, 2, 4, 5].forEach((n, k) => pluck(n, p, { at: k * 0.06, gain: 0.18, dur: 0.6 })); hiss({ dur: 0.35, gain: 0.08, from: 900, to: 5200 }); break;
        case 'page': [0, 2, 4].forEach((n, k) => tone(chord(n), { dur: 0.25, gain: 0.12, at: k * 0.05 })); break;
        case 'hover': tone(chord(ev.n ?? 0, 0), { dur: 0.14, gain: 0.09 }); break;
        case 'wake': [0, 1, 2, 3].forEach((n, k) => tone(chord(n, -1), { type: 'triangle', dur: 2.2, gain: 0.12, attack: 0.3, at: k * 0.16 })); break;
        case 'sleep': [3, 2, 1, 0].forEach((n, k) => tone(chord(n, -1), { type: 'triangle', dur: 1.6, gain: 0.1, attack: 0.1, at: k * 0.18 })); break;
        case 'exit': tone(chord(2), { type: 'triangle', dur: 0.6, gain: 0.18, slide: 0.5 }); break;
        case 'count': tone(chord(ev.n > 0 ? 0 : 3, 1), { type: 'triangle', dur: ev.n > 0 ? 0.18 : 0.7, gain: 0.24 }); break;
        case 'tick': tone(chord(0, 2), { dur: 0.06, gain: 0.09 }); break;
        case 'roundEnd': [6, 4, 2, 3, 5, 7].forEach((n, k) => pluck(n, k % 2, { at: k * 0.1, gain: 0.2, dur: 1 })); break;
        case 'starWon': [0, 2, 4, 6].forEach((n, k) => pluck(n + (ev.n ?? 0) * 2, 0, { at: k * 0.05, gain: 0.2, dur: 0.8 })); break;
      }
    },
  };
}

// A small hall, made from decaying noise.
function room(ctx, seconds) {
  const n = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    let low = 0;
    for (let i = 0; i < n; i++) {
      const k = i / n;
      low += ((Math.random() * 2 - 1) - low) * (0.75 - 0.6 * k); // highs die first
      d[i] = low * (1 - k) ** 2.6 * (i < 400 ? i / 400 : 1);
    }
  }
  return buf;
}

function noise(ctx) {
  const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}
