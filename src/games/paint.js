// Light Paint (free play): your hands paint with light, and the wall mirrors it
// into a pattern that grows new arms every twenty seconds. With hand tracking,
// a fist wipes the light away (hands are open by default, so an open palm must not).
// Light fades after a while.

const FADE_AFTER = 13;  // s before a stroke point fades out
const MIN_STEP = 0.016;
const MAX_JUMP = 0.15;  // a bigger jump between frames starts a new stroke
const ERASE_R = 0.08;
const MAX_POINTS = 420;
const CHANGE = 20;      // s per pattern
export const PATTERNS = [
  { name: 'mirror', arms: 1, mirror: true },
  { name: 'flower', arms: 3, mirror: false },
  { name: 'snowflake', arms: 3, mirror: true },
];

export default {
  id: 'paint',
  title: 'Light Paint',
  icon: 'brush',
  scene: 'paint',
  blurb: 'Paint with your hands. Watch the pattern bloom!',
  pattern: { kind: 'gesture', name: 'Open_Palm', hold: 1 },
  duration: 60,
  needsHandModel: false,
  show: false,

  create({ handModel, aspect }) {
    return { strokes: [], open: new Map(), time: 0, ink: [0, 0], handModel, aspect, count: 0 };
  },

  step(s, { dt, hands, aspect }) {
    const events = [];
    s.time += dt;
    s.aspect = aspect;
    const pattern = Math.floor(s.time / CHANGE) % PATTERNS.length;
    if (pattern !== (s.pattern ?? 0)) events.push({ type: 'burst', x: aspect / 2, y: 0.45, color: '#ffffff', text: PATTERNS[pattern].name });
    s.pattern = pattern;
    const seen = new Set();
    for (const h of hands) {
      seen.add(h.key);
      if (s.handModel && h.gesture === 'Closed_Fist') {
        s.open.delete(h.key);
        let erased = 0;
        for (const st of s.strokes) {
          const before = st.pts.length;
          st.pts = st.pts.filter((p) => Math.hypot(p.x - h.x, p.y - h.y) > ERASE_R);
          erased += before - st.pts.length;
        }
        if (erased) events.push({ type: 'nudge', x: h.x, y: h.y, player: h.player });
        continue;
      }
      let st = s.open.get(h.key);
      const last = st?.pts.at(-1);
      const jump = last ? Math.hypot(h.x - last.x, h.y - last.y) : Infinity;
      if (!st || !last || jump > MAX_JUMP) {
        st = { player: h.player, hue: s.strokes.length, pts: [{ x: h.x, y: h.y, t: s.time, v: 0 }] };
        s.strokes.push(st);
        s.open.set(h.key, st);
      } else if (jump >= MIN_STEP) {
        st.pts.push({ x: h.x, y: h.y, t: s.time, v: Math.min(1, Math.hypot(h.vx, h.vy)) });
        const before = Math.floor(s.ink[h.player] / 0.4);
        s.ink[h.player] += jump;
        if (Math.floor(s.ink[h.player] / 0.4) > before) events.push({ type: 'grains', n: Math.round((1 - h.y) * 8), amount: 1, pan: (h.x / aspect) * 1.6 - 0.8 });
      }
    }
    for (const key of s.open.keys()) if (!seen.has(key)) s.open.delete(key);
    let total = s.strokes.reduce((n, st) => n + st.pts.length, 0);
    for (const st of s.strokes) {
      const n = st.pts.length;
      st.pts = st.pts.filter((p) => s.time - p.t < FADE_AFTER);
      total -= n - st.pts.length;
      if (total > MAX_POINTS) { const cut = Math.min(st.pts.length, total - MAX_POINTS); st.pts.splice(0, cut); total -= cut; }
    }
    s.strokes = s.strokes.filter((st) => st.pts.length > 0 || [...s.open.values()].includes(st));
    return events;
  },

  draw(s, kit) {
    const p = PATTERNS[s.pattern ?? 0];
    const cx = s.aspect / 2;
    const cy = 0.45;
    const copies = [];
    for (let k = 0; k < p.arms; k++) {
      const a = (k / p.arms) * Math.PI * 2;
      copies.push([Math.cos(a), Math.sin(a), 1]);
      if (p.mirror) copies.push([Math.cos(a), Math.sin(a), -1]);
    }
    const place = (q, [c, sn, m]) => {
      const x = (q.x - cx) * m;
      const y = q.y - cy;
      return [cx + x * c - y * sn, cy + x * sn + y * c];
    };
    for (const st of s.strokes) {
      const base = st.player === 1 ? ['#ff8a3d', '#ffc34d', '#ff5f8d'] : ['#35e0d0', '#5f9fff', '#b9a5ff'];
      for (let i = 1; i < st.pts.length; i++) {
        const a = st.pts[i - 1];
        const b = st.pts[i];
        const left = FADE_AFTER - (s.time - b.t);
        const alpha = Math.min(1, left / 3);
        const color = base[Math.floor(b.t * 0.9 + st.hue) % 3];
        const wide = (q) => 0.0035 + 0.0065 * (1 - (q.v ?? 0) * 0.75);
        const w = ((wide(a) + wide(b)) / 2) * alpha; // old light gets thinner, not dimmer
        copies.forEach((c, k) => {
          const [x0, y0] = place(a, c);
          const [x1, y1] = place(b, c);
          kit.seg(x0, y0, x1, y1, w * (k ? 0.8 : 1), color, { flat: true });
          if (i % 2) kit.spark(x1, y1, w * 5, color, 0.22 * alpha);
        });
      }
      const tip = st.pts.at(-1);
      if (tip && s.time - tip.t < 0.4) {
        for (const c of copies) {
          const [x, y] = place(tip, c);
          kit.light(x, y, base[0], 0.5, 0.3);
          kit.spark(x, y, 0.03, '#ffffff', 0.8);
        }
        kit.smoke(tip.x, tip.y, base[0], { r: 0.02, power: 0.05 });
      }
    }
  },

  hud(s) {
    return { scores: null, showP2: false, center: s.time < 6 && s.handModel ? 'a fist wipes it away' : '' };
  },

  result(s, players) {
    // Light length in "wall heights", a playful stat rather than a competitive score.
    const total = s.ink[0] + s.ink[1];
    const lines = [`${total.toFixed(1)} walls of light`];
    if (players >= 2) lines.push(`${s.ink[0].toFixed(1)} : ${s.ink[1].toFixed(1)}`);
    return { headline: 'Masterpiece!', headlineColor: null, lines, value: null };
  },

  bot(s, me) {
    const t = me.time;
    const r = me.reach * 0.62;
    const cy = me.shoulderY - 0.04;
    return {
      x: me.aspect / 2,
      left: { x: me.x - 0.12 - Math.cos(t * 1.9) * r * 0.7, y: cy + Math.sin(t * 1.35) * r },
      right: { x: me.x + 0.12 + Math.cos(t * 1.5) * r * 0.7, y: cy + Math.sin(t * 2.1) * r },
      signs: {},
    };
  },
};
