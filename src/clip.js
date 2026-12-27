// A clip of the last seconds of a round, to keep or send. It films the wall, so it
// holds shadows and light and never the camera's picture. It stays in memory on
// this device until someone shares it, and the next round's clip replaces it.
//
// Filming must never cost the game its smoothness: it only starts when frames are
// on time, stops at once when they fall behind, and doesn't try again after two of those.

export const CLIP_TAIL = 12;     // s before the end of a round
const AFTER = 3.2;               // s of results, so the score and stars are in it
const LONGEST = 24;
const HEIGHT = 960;
const TYPES = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];

export const pickType = (supported) => TYPES.find((t) => supported(t)) ?? null;

// layers: canvases to put on top of each other, back to front.
export function createClips({ layers, audio, enabled = () => true, onReady = () => {}, Recorder = globalThis.MediaRecorder } = {}) {
  const type = Recorder?.isTypeSupported ? pickType((t) => Recorder.isTypeSupported(t)) : null;
  let rec = null;
  let canvas = null;
  let ctx = null;
  let chunks = [];
  let ran = 0;
  let after = 0;
  let slow = 0;
  let misses = 0;
  let off = !type || !layers[0]?.captureStream;
  let clip = null;
  let frame = 0;

  function start() {
    const src = layers.find((l) => !l.hidden) ?? layers[0];
    canvas ??= document.createElement('canvas');
    canvas.height = HEIGHT;
    canvas.width = 2 * Math.round((HEIGHT * src.width) / src.height / 2);
    if (canvas.width > 1280) { canvas.height = 2 * Math.round((1280 * src.height) / src.width / 2); canvas.width = 1280; }
    ctx = canvas.getContext('2d', { alpha: false });
    chunks = [];
    ran = after = slow = 0;
    try {
      const stream = canvas.captureStream(30);
      const sound = audio?.track;
      if (sound) stream.addTrack(sound);
      const r = new Recorder(stream, { mimeType: type, videoBitsPerSecond: 5e6 });
      r.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data); };
      r.onerror = () => { off = true; };
      r.start(1000);
      rec = r;
    } catch (err) {
      console.info('no clips here:', err?.message ?? err);
      off = true;
      rec = null;
    }
  }

  function stop(keep, name) {
    const r = rec;
    rec = null;
    if (!r) return;
    r.onstop = () => {
      r.stream.getVideoTracks().forEach((t) => t.stop()); // the sound track belongs to the game
      if (!keep || !chunks.length) return;
      const mime = type.split(';')[0];
      clip = { name, file: new File(chunks, `${name}.${mime.endsWith('mp4') ? 'mp4' : 'webm'}`, { type: mime }) };
      onReady(clip);
    };
    try { r.stop(); } catch { /* already stopped */ }
  }

  return {
    get filming() { return Boolean(rec); },
    get clip() { return clip; },
    get available() { return !off; },
    // Call once a frame, right after drawing.
    // s: { playing, results, left (s of the round to go), close (its climax is near), title, fps }
    step(s, dt) {
      if (off) return;
      if (!rec) {
        if (s.playing && (s.left <= CLIP_TAIL || s.close) && s.left > 2 && s.fps > 45 && enabled()) start();
        return;
      }
      ran += dt;
      slow = Math.max(0, slow + (s.fps < 40 ? dt : -dt));
      if (slow > 1.5) { misses += 1; off = misses >= 2; stop(false); return; }
      if (s.results) after += dt;
      const ended = after >= AFTER || (!s.playing && !s.results);
      if (ended || ran > LONGEST) { stop(after > 0.5 || ran > 5, `Shadow Wall ${s.title}`); return; }
      if (frame++ % 2 && s.fps > 50) return; // 30 pictures a second are plenty
      for (const l of layers) if (!l.hidden && l.width) ctx.drawImage(l, 0, 0, canvas.width, canvas.height);
    },
  };
}

// Straight to the phone's share sheet where there is one, else a download.
export async function shareClip(clip, nav = navigator) {
  if (nav.canShare?.({ files: [clip.file] })) {
    try { await nav.share({ files: [clip.file], title: clip.name }); return 'shared'; } catch (err) { if (err?.name === 'AbortError') return 'cancelled'; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(clip.file);
  a.download = clip.file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return 'saved';
}
