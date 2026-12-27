// The drawing kit games use. World units: height 1, width `aspect`.
//
// Glowing things (orb, star, lantern, seg, ring...) go to the GPU stage as
// instanced shapes, lights and smoke. Text goes on the 2D canvas above it.
// Without WebGL2 the same calls draw simple versions on the 2D canvas.

import { linear, PLAYER_COLORS } from './scenes.js';

const FONT = '"Outfit", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const TAU = Math.PI * 2;
const CREAM = '#fff4de';
const INK = 'rgba(18, 10, 26, 0.92)';

// Nothing a player needs to read may be smaller than this share of the wall's
// height: from 8 feet, on a phone, smaller letters are below what a 20/20 eye
// resolves (the sums are in docs/PROOFS.md).
export const MIN_TEXT = 0.036;

export function createKit(canvas, stage) {
  const ctx = canvas.getContext('2d');
  const lights = [];
  const puffs = [];
  let W = 0;
  let H = 0;
  let time = 0;
  const px = (v) => v * H;
  const col = (c) => linear(c);
  const css = (c) => (Array.isArray(c) ? `rgb(${c.map((v) => Math.round(255 * Math.min(1, v) ** (1 / 2.2)))})` : c);

  // One glowing object. opts: { alpha, rot, seed, param, glow, light, reach }
  function put(shape, x, y, rx, ry, color, o = {}) {
    const { alpha = 1, rot = 0 } = o;
    if (alpha <= 0.003) return;
    if (stage) stage.sprite(shape, x, y, rx, ry, rot, col(color), alpha, o);
    else simple(shape, x, y, rx, ry, rot, color, alpha, o);
  }

  function light(x, y, color, power = 0.6, reach = 0.5) {
    if (!stage || power <= 0.01) return;
    const c = col(color);
    lights.push({ x, y, reach, color: [c[0] * power, c[1] * power, c[2] * power], power: power * reach });
  }

  // A puff of coloured smoke; push > 0 blows the air outward.
  function smoke(x, y, color, { r = 0.03, power = 0.12, vx = 0, vy = 0, push = 0 } = {}) {
    if (!stage) return;
    const c = col(color);
    puffs.push({ x, y, r, vx, vy, push, color: [c[0] * power, c[1] * power, c[2] * power] });
  }

  // ---- text -----------------------------------------------------------------

  function fit(str, size, weight, maxWidth) {
    let s = px(size);
    ctx.font = `${weight} ${s}px ${FONT}`;
    const w = ctx.measureText(str).width;
    if (w > px(maxWidth)) {
      s *= px(maxWidth) / w;
      ctx.font = `${weight} ${s}px ${FONT}`;
    }
    return s;
  }

  // Cream letters with a dark edge: readable on every scene and on a shadow.
  function text(str, x, y, size, { color = CREAM, align = 'center', weight = 800, alpha = 1, max = W / H * 0.94, small = false, edge = 1 } = {}) {
    if (alpha <= 0.01 || !str) return;
    const s = fit(str, small ? size : Math.max(size, MIN_TEXT), weight, max);
    ctx.globalAlpha = alpha;
    if (align === 'center') { // never runs off the side of the wall
      const half = ctx.measureText(str).width / (2 * H) + 0.012;
      x = half * 2 >= W / H ? W / H / 2 : Math.max(half, Math.min(W / H - half, x));
    }
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    if (edge) {
      ctx.lineWidth = s * 0.2 * edge;
      ctx.strokeStyle = INK;
      ctx.strokeText(str, px(x), px(y));
    }
    ctx.fillStyle = css(color);
    ctx.fillText(str, px(x), px(y));
    ctx.globalAlpha = 1;
  }

  // Word-wrapped, centred on (x, y) vertically too. Returns its height.
  function textBlock(str, x, y, size, o = {}) {
    const { max = W / H * 0.92, weight = 700, line = 1.18, valign = 'top' } = o;
    const s = Math.max(size, MIN_TEXT);
    ctx.font = `${weight} ${px(s)}px ${FONT}`;
    const lines = [];
    let cur = '';
    for (const word of str.split(' ')) {
      const next = cur ? `${cur} ${word}` : word;
      if (cur && ctx.measureText(next).width > px(max)) {
        lines.push(cur);
        cur = word;
      } else cur = next;
    }
    if (cur) lines.push(cur);
    const top = valign === 'middle' ? y - ((lines.length - 1) * s * line) / 2 : y;
    lines.forEach((l, k) => text(l, x, top + k * s * line, s, { ...o, weight, max }));
    return lines.length * s * line;
  }

  function panel(x, y, w, h, alpha = 0.72, r = 0.03) {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgb(16, 9, 26)';
    ctx.beginPath();
    ctx.roundRect(px(x), px(y), px(w), px(h), px(r));
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // ---- simple shapes for the fallback ----------------------------------------

  function simple(shape, x, y, rx, ry, rot, color, alpha, o) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.translate(px(x), px(y));
    ctx.rotate(rot);
    ctx.fillStyle = ctx.strokeStyle = css(color);
    const a = px(rx);
    const b = px(ry);
    ctx.beginPath();
    if (shape === 'ring' || shape === 'gate') {
      ctx.lineWidth = a * (shape === 'gate' ? 0.1 : o.param || 0.15);
      const full = !o.p3 || o.p3 - o.p2 >= TAU;
      ctx.arc(0, 0, a - ctx.lineWidth / 2, full ? 0 : o.p2, full ? TAU : o.p3);
      ctx.stroke();
    } else if (shape === 'seg') {
      ctx.lineCap = 'round';
      ctx.lineWidth = b * 2;
      ctx.moveTo(-a + b, 0);
      ctx.lineTo(a - b, 0);
      ctx.stroke();
    } else if (shape === 'star') {
      for (let k = 0; k < 10; k++) {
        const t = (k * Math.PI) / 5 - Math.PI / 2;
        ctx.lineTo(Math.cos(t) * a * (k % 2 ? 0.45 : 1), Math.sin(t) * a * (k % 2 ? 0.45 : 1));
      }
      ctx.fill();
    } else if (shape === 'jar') {
      ctx.lineWidth = a * 0.1;
      ctx.strokeRect(-a, -b, a * 2, b * 2);
      ctx.fillRect(-a, b - b * 2 * o.param, a * 2, b * 2 * o.param);
    } else if (shape === 'spark') { // soft dot
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, a);
      g.addColorStop(0, ctx.fillStyle);
      g.addColorStop(0.35, ctx.fillStyle);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.min(1, alpha) * 0.6;
      ctx.fillStyle = g;
      ctx.fillRect(-a, -a, a * 2, a * 2);
    } else {
      if (shape === 'rock') ctx.fillStyle = '#2a1c22';
      ctx.ellipse(0, 0, a, b, 0, 0, TAU);
      ctx.fill();
      if (shape === 'gold' || shape === 'target') {
        ctx.lineWidth = a * 0.14;
        ctx.strokeStyle = '#ffc83d';
        ctx.beginPath();
        ctx.arc(0, 0, a * 0.65, 0, TAU);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // ---- named shapes -----------------------------------------------------------

  const kit = {
    ctx, px, text, textBlock, panel, light, smoke, put, lights, puffs, CREAM,
    PLAYERS: PLAYER_COLORS,
    get aspect() { return W / H; },
    get time() { return time; },
    get gpu() { return Boolean(stage); },

    orb: (x, y, r, color, o) => put('orb', x, y, r, r, color, o),
    gold: (x, y, r, color, o) => put('gold', x, y, r, r, color, o),
    star: (x, y, r, color, o) => put('star', x, y, r, r, color, o),
    rock: (x, y, r, color, o) => put('rock', x, y, r, r, color, o),
    lantern: (x, y, r, color, o) => put('lantern', x, y, r * 0.92, r, color, o),
    comet: (x, y, r, color, o) => put('comet', x, y, r, r, color, o),
    target: (x, y, r, color, o) => put('target', x, y, r, r, color, o),
    spark: (x, y, r, color, alpha = 1) => put('spark', x, y, r, r, color, { alpha, glow: 0 }),
    disc: (x, y, r, color, alpha = 1) => put('disc', x, y, r, r, color, { alpha, glow: 0.05 }),
    jar: (x, y, rx, ry, color, fill, o) => put('jar', x, y, rx, ry, color, { ...o, param: fill, glow: 0.7 }),
    gate: (x, y, r, color, fill, o) => put('gate', x, y, r, r, color, { ...o, param: fill, glow: 0.25 }),
    // Thousands of points of light: data is x, y, heat, colour index per grain.
    grains(data, n, palette, size) {
      kit.points = { data, n, size, palette: Float32Array.from({ length: 12 }, (_, k) => col(palette[Math.floor(k / 3) % palette.length])[k % 3]) };
      if (stage) return;
      for (let i = 0; i < n; i += 3) {
        ctx.fillStyle = palette[data[i * 4 + 3]] ?? palette[0];
        ctx.fillRect(px(data[i * 4]), px(data[i * 4 + 1]), px(size * 0.5), px(size * 0.5));
      }
    },
    points: null,
    // Arc from a0 to a1 (radians), thickness as a share of r.
    ring: (x, y, r, color, { alpha = 1, thick = 0.12, a0 = 0, a1 = TAU, glow = 0.3 } = {}) =>
      put('ring', x, y, r, r, color, { alpha, param: thick, glow, p2: a0, p3: a1 }),
    seg(x0, y0, x1, y1, w, color, { alpha = 1, glow = true, flat = false, dark = false } = {}) {
      // dark: no light in it at all. flat: one even colour, so pieces laid end to end read as a single stroke.
      const len = Math.hypot(x1 - x0, y1 - y0) / 2;
      put('seg', (x0 + x1) / 2, (y0 + y1) / 2, len + w, w, color, { alpha, rot: Math.atan2(y1 - y0, x1 - x0), param: 1, p2: glow && !flat && !dark ? 1 : 0, p3: dark ? 2 : flat ? 1 : 0, glow: dark ? 0 : glow && !flat ? 1 : 0.1 });
    },

    // Portal and menu icons.
    icon(shape, x, y, r, { alpha = 1, color = '#ffd08a', t = time } = {}) {
      const o = { alpha, seed: x * 9 + y * 5 };
      switch (shape) {
        case 'orb': kit.gold(x, y, r, '#5fd4ff', o); break;
        case 'balloon': kit.lantern(x, y, r, '#ff9a4d', o); break;
        case 'rock': kit.rock(x, y, r, '#ff5a2a', { ...o, rot: t * 0.4 }); break;
        case 'net':
          kit.comet(x + Math.sin(t * 2.4) * r * 0.55, y - Math.abs(Math.cos(t * 2.4)) * r * 0.35, r * 0.42, '#fff0b8', o);
          kit.seg(x - r * 0.95, y + r * 0.35, x - r * 0.95, y - r * 0.35, r * 0.13, PLAYER_COLORS[0], { alpha });
          kit.seg(x + r * 0.95, y + r * 0.35, x + r * 0.95, y - r * 0.35, r * 0.13, PLAYER_COLORS[1], { alpha });
          break;
        case 'target': kit.target(x, y, r, '#ff5f6d', o); break;
        case 'brush':
          for (let k = 0; k < 9; k++) {
            const a = t * 1.6 - k * 0.42;
            kit.spark(x + Math.cos(a) * r * 0.75, y + Math.sin(a * 2) * r * 0.45, r * (0.5 - k * 0.035), k % 2 ? '#ff8a3d' : '#35e0d0', alpha * (1 - k / 10));
          }
          break;
        case 'star': kit.star(x, y, r, '#9dff8a', { ...o, rot: Math.sin(t) * 0.2 }); break;
        case 'beat': {
          const b = (t * 1.8) % 1;
          kit.orb(x, y, r * (0.52 + 0.12 * (1 - b)), '#5fe0ff', o);
          kit.ring(x, y, r * (1.25 - 0.6 * b), '#ff8fd0', { alpha: alpha * (0.3 + 0.7 * b), thick: 0.16 });
          break;
        }
        case 'gloom':
          kit.disc(x, y, r * 0.95, '#2a1048', alpha);
          kit.ring(x, y, r, '#8f5bff', { alpha, thick: 0.1 });
          for (const s of [-1, 1]) {
            kit.disc(x + s * r * 0.36, y - r * 0.1, r * 0.25, '#fff6d8', alpha);
            kit.disc(x + s * r * 0.36 + Math.sin(t) * r * 0.08, y - r * 0.05, r * 0.11, '#1a0828', alpha);
          }
          break;
        case 'echo':
          for (let k = 2; k >= 0; k--) kit.ring(x, y, r * (0.42 + 0.29 * k), '#b9a5ff', { alpha: alpha * (1 - k * 0.27), thick: 0.2 });
          break;
        case 'pour': kit.jar(x, y, r * 0.72, r * 0.9, '#ffcf5a', 0.45 + 0.25 * Math.sin(t * 1.3), o); break;
        case 'pose':
          kit.disc(x, y - r * 0.68, r * 0.26, '#fff2c0', alpha);
          kit.seg(x, y - r * 0.3, x, y + r * 0.2, r * 0.2, '#fff2c0', { alpha });
          kit.seg(x, y - r * 0.25, x - r * 0.75, y - r * 0.75, r * 0.1, '#fff2c0', { alpha });
          kit.seg(x, y - r * 0.25, x + r * 0.75, y - r * 0.05, r * 0.1, '#fff2c0', { alpha });
          kit.seg(x, y + r * 0.2, x - r * 0.4, y + r * 0.95, r * 0.12, '#fff2c0', { alpha });
          kit.seg(x, y + r * 0.2, x + r * 0.4, y + r * 0.95, r * 0.12, '#fff2c0', { alpha });
          break;
        case 'more':
          for (let k = -1; k <= 1; k++) kit.orb(x + k * r * 0.62, y + Math.sin(t * 2.2 + k) * r * 0.12, r * 0.26, '#ffd08a', o);
          kit.ring(x, y, r, '#ffd08a', { alpha: alpha * 0.7, thick: 0.08 });
          break;
        case 'help':
          kit.ring(x, y, r, '#fff2c0', { alpha, thick: 0.12 });
          text('?', x, y + r * 0.06, r * 1.35, { alpha });
          break;
        default: kit.orb(x, y, r, color, o);
      }
    },

    // Frame plumbing, used by the renderer.
    begin(w, h, t) {
      W = w;
      H = h;
      time = t;
      lights.length = 0;
      puffs.length = 0;
      kit.points = null;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, W, H);
    },
  };
  return kit;
}
