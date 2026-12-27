// The renderer: puts the wall, the game and the words together each frame.
//   GPU canvas (stage.js): wall, coloured shadows, smoke, light, glowing objects
//   2D canvas on top (kit.js): text

import { Phase } from '../game/flow.js';
import { drawHome } from '../home.js';
import { createEffects } from './effects.js';
import { createGovernor } from './governor.js';
import { createKit } from './kit.js';
import { PROJECTOR_GAIN } from './scenes.js';
import { QUALITY, createStage } from './stage.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// opts: { gpu, quality (0 = best), projector, onLost }
export function createRenderer(canvas, glCanvas, { gpu = true, quality = 0, fixedQuality = false, projector = false } = {}) {
  const stageOpts = { gain: projector ? PROJECTOR_GAIN : 1 };
  let stage = gpu ? createStage(glCanvas, stageOpts) : null;
  if (!stage) glCanvas.hidden = true;
  let kit = createKit(canvas, stage);
  const effects = createEffects();
  const governor = createGovernor({ levels: QUALITY.length, start: quality });
  let W = 0;
  let H = 0;
  let simpleShadow = null;

  function resize() {
    const q = QUALITY[governor.level];
    const dpr = Math.min(window.devicePixelRatio || 1, q.dpr);
    const w = Math.max(2, Math.round(canvas.clientWidth * dpr));
    const h = Math.max(2, Math.round(canvas.clientHeight * dpr));
    W = canvas.width = w;
    H = canvas.height = h;
    stage?.resize(w, h, q);
  }

  // iOS drops GPU contexts when memory is tight: pause drawing, then rebuild.
  glCanvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    if (stage) stage.lost = true;
  });
  glCanvas.addEventListener('webglcontextrestored', () => {
    stage = createStage(glCanvas, stageOpts);
    kit = createKit(canvas, stage);
    glCanvas.hidden = !stage;
    resize();
  });

  // No WebGL2: a plain lit wall and one soft-edged shadow image.
  function drawSimpleWall(s) {
    const { ctx } = kit;
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#8a5a8f');
    g.addColorStop(0.5, '#a87f7a');
    g.addColorStop(1, '#5f7fa8');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    if (s.wake < 1) { ctx.fillStyle = `rgba(10,5,20,${(1 - s.wake) * 0.6})`; ctx.fillRect(0, 0, W, H); }
    if (!s.drawShadows && !s.field.live[2]) return;
    const f = s.field;
    if (!simpleShadow || simpleShadow.width !== f.w || simpleShadow.height !== f.h) {
      simpleShadow = document.createElement('canvas');
      simpleShadow.width = f.w;
      simpleShadow.height = f.h;
    }
    const c = simpleShadow.getContext('2d');
    const img = c.createImageData(f.w, f.h);
    for (let k = 0; k < f.w * f.h; k++) {
      const body = s.drawShadows ? Math.max(f.rgba[k * 4], f.rgba[k * 4 + 1]) : 0;
      const e = f.rgba[k * 4 + 2];
      const light = s.extraLight && e > body;
      img.data[k * 4] = light ? 255 : 18;
      img.data[k * 4 + 1] = light ? 240 : 10;
      img.data[k * 4 + 2] = light ? 200 : 34;
      img.data[k * 4 + 3] = Math.max(clamp((body - 64) * 1.8, 0, 240), clamp((e - 96) * 4, 0, s.extraDark ? 240 : 110));
    }
    c.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(simpleShadow, 0, 0, W, H);
  }

  // Seven segments' worth of rules about where things go: score corners, clock in the middle.
  function drawHud(s) {
    const { flow, players } = s;
    const a = W / H;
    const mid = a / 2;
    if (flow.phase === Phase.COUNTDOWN) {
      const left = flow.countdown - flow.phaseTime;
      kit.text(s.game.title, mid, 0.07, 0.085, { max: a * 0.94 });
      kit.textBlock(s.blurb, mid, 0.14, 0.046, { color: '#ffd9a0', max: a * 0.92 });
      if (s.act) kit.text(s.act, mid, 0.95, 0.042, { color: '#ffd9a0' });
      const n = Math.ceil(left);
      if (n <= 3 && n > 0) {
        const k = n - left;
        kit.ring(mid, 0.5, 0.1 + 0.05 * k, '#fff2c0', { alpha: 1 - k, thick: 0.08 });
        kit.text(String(n), mid, 0.505, 0.17 * (s.calm ? 1 : 1.25 - 0.25 * Math.min(1, k * 4)), { alpha: Math.min(1, (1 - k) * 3) });
      }
    } else if (flow.phase === Phase.PLAYING) {
      const hud = s.game.hud(s.gameState, players);
      const t = flow.timeLeft;
      const last = t <= 10 ? 1 - (t % 1) : 1;
      kit.text(String(Math.ceil(t)), mid, 0.055, 0.07 * (t <= 5 && !s.calm ? 1.35 - 0.35 * Math.min(1, last * 3) : 1), { color: t <= 5 ? '#ff9a7a' : kit.CREAM });
      kit.ring(mid, 0.055, 0.052, t <= 5 ? '#ff7a5a' : '#ffd9a0', { thick: 0.1, alpha: 0.85, a0: -Math.PI / 2, a1: -Math.PI / 2 + Math.PI * 1.999 * clamp(t / flow.duration, 0.001, 1) });
      if (hud.center && !flow.held) kit.text(hud.center, mid, 0.138, 0.042, { color: '#ffd9a0' });
      if (hud.scores) {
        kit.text(String(hud.scores[0]), 0.03, 0.058, 0.085, { color: kit.PLAYERS[0], align: 'left', max: a * 0.24 });
        if (hud.showP2) kit.text(String(hud.scores[1]), a - 0.03, 0.058, 0.085, { color: kit.PLAYERS[1], align: 'right', max: a * 0.24 });
      }
      if (flow.held) {
        kit.panel(0, 0.36, a, 0.26, 0.6, 0);
        kit.text('Paused', mid, 0.44, 0.09);
        kit.textBlock('Step back in to carry on', mid, 0.53, 0.046, { color: '#ffd9a0' });
      }
    } else if (flow.phase === Phase.RESULTS) drawResults(s, a, mid);

    if (s.exitProgress > 0.08) {
      kit.ring(mid, 0.3, 0.06, '#ff9a7a', { thick: 0.18, a0: -Math.PI / 2, a1: -Math.PI / 2 + Math.PI * 1.999 * Math.min(1, s.exitProgress) });
      kit.text('Hands up: leave', mid, 0.40, 0.045, { color: '#ffc0a8' });
    }
    if (s.caption && flow.phase === Phase.PLAYING && !flow.held) kit.textBlock(s.caption, mid, 0.9, 0.044, { max: a * 0.92 });
    if (s.coach && flow.phase !== Phase.HOME && flow.phase !== Phase.ATTRACT) kit.textBlock(s.coach, mid, 0.86, 0.05, { color: '#ffd9a0' });
  }

  function drawResults(s, a, mid) {
    const r = s.result;
    const t = s.flow.phaseTime;
    kit.text(r.headline, mid, 0.09, 0.1, { color: r.headlineColor === null ? kit.CREAM : kit.PLAYERS[r.headlineColor], max: a * 0.92 });
    // Stars land one by one.
    if (s.canStar) {
      const R = Math.min(0.06, a * 0.12);
      for (let k = 0; k < 3; k++) {
        const x = mid + (k - 1) * R * 2.3;
        const y = 0.215 + (k === 1 ? -0.012 : 0);
        const got = k < s.starsWon;
        const at = 0.5 + k * 0.35;
        const pop = clamp((t - at) * 5, 0, 1);
        kit.ring(x, y, R * 0.7, '#8a7ab0', { alpha: 0.6, thick: 0.12, glow: 0.1 });
        if (got && pop > 0) {
          kit.star(x, y, R * (1 + 0.6 * (1 - pop)), '#ffd04a', { alpha: pop, rot: (1 - pop) * 2 });
          kit.light(x, y, '#ffd04a', 0.35 * pop, 0.4);
        }
      }
    }
    const lines = [...r.lines];
    let y = 0.315;
    if (r.value !== null) lines.push(s.isBest ? 'New best!' : s.toNext ? `${s.toNext} more for the next star` : `Best ${s.bestBefore}`);
    if (s.costume) lines.unshift(`New costume: ${s.costume}!`);
    for (const l of lines.slice(0, 4)) {
      kit.text(l, mid, y, 0.044, { color: l === 'New best!' || l.startsWith('New costume') ? '#ffd04a' : kit.CREAM });
      y += 0.056;
    }
    for (const c of s.choices ?? []) {
      kit.light(c.x, c.y, c.color, 0.5, 0.35);
      kit.gate(c.x, c.y, c.r, c.color, Math.max(0.001, c.progress));
      kit.text(c.label, clamp(c.x, 0.1, a - 0.1), c.y + c.r + 0.045, 0.042, { max: a * 0.44 });
    }
    if (s.showTotal) kit.text(s.showTotal, mid, 0.95, 0.044, { color: '#ffd9a0' });
  }

  function drawHands(s) {
    for (const h of s.hands) {
      const c = kit.PLAYERS[h.player];
      kit.light(h.x, h.y, c, 0.22, 0.2);
      if (h.grip) kit.comet(h.x, h.y, 0.016, c, { glow: 1 });
      else kit.ring(h.x, h.y, 0.021, c, { thick: 0.2, alpha: 0.9 });
    }
  }

  function drawDebug(s) {
    const { ctx } = kit;
    const lines = [
      `${s.stats.fps.toFixed(0)} fps · draw ${s.stats.renderMs.toFixed(1)} ms · field ${s.stats.fieldMs.toFixed(1)} ms · ${stage ? stage.quality.name : 'simple'}`,
      `${s.trackerName} · ${s.stats.camFps.toFixed(0)} Hz · ${s.stats.inferMs.toFixed(1)} ms · lead ${s.stats.leadMs.toFixed(0)} ms`,
      `players ${s.players} · ${s.flow.phase}${s.game ? ` · ${s.game.id}` : ''} · zoom ${s.zoom.toFixed(2)}`,
    ];
    if (s.handTrackerName) lines.push(`${s.handTrackerName} ${s.stats.handMs.toFixed(1)} ms`);
    for (const h of s.hands) lines.push(`P${h.player + 1}${h.side} ${h.gesture}${h.grip ? ' (grip)' : ''}`);
    const size = Math.max(12, H * 0.016);
    ctx.font = `500 ${size}px ui-monospace, monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    lines.forEach((l, k) => {
      const y = H - (lines.length - k) * size * 1.35 - 4;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(4, y, ctx.measureText(l).width + 8, size * 1.3);
      ctx.fillStyle = '#9ef0c0';
      ctx.fillText(l, 8, y + 2);
    });
  }

  return {
    resize,
    emit: (ev) => effects.emit(ev),
    clearEffects: () => effects.clear(),
    get kit() { return kit; },
    get aspect() { return W / H; },
    get path() { return stage ? 'gpu' : 'simple'; },
    get stage() { return stage; },
    get qualityName() { return stage ? stage.quality.name : 'simple'; },
    get energy() { return effects.energy; },

    // Called with the time between frames; may lower the detail.
    pace(frameMs) {
      if (stage && !fixedQuality && governor.step(frameMs)) resize();
    },

    draw(s, dt) {
      kit.begin(W, H, s.time);
      if (!stage) drawSimpleWall(s);
      const { phase } = s.flow;
      const active = phase === Phase.HOME;
      if (s.demo) s.demo.draw(kit); // the demo shadow playing a game
      else if (phase === Phase.PLAYING || phase === Phase.COUNTDOWN) s.game.draw(s.gameState, kit);
      if ((phase === Phase.ATTRACT || active) && !s.reel) drawHome(s.home, kit, { active, info: s.info });
      if (phase === Phase.ATTRACT || s.reel) drawAttract(s);
      if (phase !== Phase.ATTRACT) drawHands(s);
      effects.draw(kit, dt, { reduceMotion: s.calm });
      drawHud(s);

      if (stage) {
        // Keep the brightest lights when there are more than the shader takes.
        if (kit.lights.length > 16) kit.lights.sort((p, q) => q.power - p.power).length = 16;
        const beat = s.calm ? 0 : (1 - s.beat) ** 3 * 0.35 * s.level;
        stage.draw({
          field: s.field, bones: s.field.bones, lights: kit.lights, puffs: kit.puffs, grains: kit.points,
          scene: s.scene, time: s.time, dt, wake: s.wake,
          shadows: s.drawShadows || s.field.live[2], live: s.drawShadows,
          energy: Math.min(1, effects.energy + beat), flash: s.calm ? 0 : effects.flash ** 2,
          floorLight: projector ? 0.05 : 0, echoLight: s.extraLight ? 1 : s.extraDark ? -1 : 0, echoColor: s.extraColor, spread: s.calm ? 0.6 : 1,
        });
        // A knock moves the picture a few pixels (never in calm mode).
        const k = s.calm ? 0 : effects.shake ** 2 * 7;
        const move = k > 0.05 ? `translate(${(Math.sin(s.time * 71) * k).toFixed(2)}px, ${(Math.cos(s.time * 83) * k).toFixed(2)}px) scale(1.01)` : '';
        if (glCanvas.style.transform !== move) glCanvas.style.transform = move;
      }
      if (s.debug) drawDebug(s);
    },
  };

  // Nobody here (or "show me"): the demo shadow plays, with the game's name.
  function drawAttract(s) {
    const a = W / H;
    if (!s.demo) return;
    kit.text(s.demo.game.title, a / 2, 0.07, 0.085, { max: a * 0.94 });
    kit.textBlock(s.demo.blurb, a / 2, 0.14, 0.046, { color: '#ffd9a0', max: a * 0.92 });
    if (s.reel || s.ready) kit.textBlock(s.reel ? `To start: ${s.demo.hint}` : 'Step into the light', a / 2, 0.93, 0.05, { valign: 'middle' });
  }
}
