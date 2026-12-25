// The GPU wall: smoke, light that shadows block, coloured shadows, glowing
// objects and bloom. Everything is drawn from the shadow field (src/field.js)
// and a short list of lights, puffs and objects that the games fill in each frame.
//
// createStage() returns null without WebGL2; src/render/kit.js then draws simple
// shapes on the 2D canvas instead.

import { createGL } from './gl.js';
import * as S from './shaders.js';
import { LAMP_GAIN, PLAYER_COLORS, SCENES, linear } from './scenes.js';

export const MAX_LIGHTS = 16;
export const MAX_PUFFS = 12;
const MAX_BONES = 26;
const FLOATS = 16;          // per object instance
const MAX_SPRITES = 700;

// Heaviest first. The governor (src/render/governor.js) steps down if a phone can't keep up.
export const QUALITY = [
  { name: 'high', dpr: 2, fluid: 128, dye: 300, light: 0.25, jacobi: 14, bloom: 4 },
  { name: 'medium', dpr: 1.5, fluid: 96, dye: 220, light: 0.22, jacobi: 10, bloom: 4 },
  { name: 'low', dpr: 1.15, fluid: 64, dye: 128, light: 0.18, jacobi: 8, bloom: 3 },
  { name: 'lowest', dpr: 1, fluid: 0, dye: 0, light: 0.14, jacobi: 0, bloom: 2 },
];

export function createStage(canvas, { gain = 1 } = {}) {
  const G = createGL(canvas);
  if (!G) return null;
  const { gl } = G;
  let P;
  try {
    P = Object.fromEntries(Object.entries({
      advect: S.ADVECT, force: S.FORCE, curl: S.CURL, vorticity: S.VORTICITY, divergence: S.DIVERGENCE,
      pressure: S.PRESSURE, gradient: S.GRADIENT, dye: S.DYE, light: S.LIGHT, wall: S.WALL,
      bright: S.BRIGHT, down: S.DOWN, up: S.UP, finish: S.FINISH,
    }).map(([k, src]) => [k, G.program(src)]));
    P.sprite = G.program(S.SPRITE_FRAG, S.SPRITE_VERT);
    P.grain = G.program(S.GRAIN_FRAG, S.GRAIN_VERT);
  } catch (err) {
    console.warn('Shaders failed; using the simple wall', err);
    return null;
  }

  // ---- fixed resources ------------------------------------------------------
  const grainTex = G.texture(256, 256, { wrap: gl.REPEAT, filter: gl.LINEAR_MIPMAP_LINEAR, data: noiseTexture(256) });
  gl.generateMipmap(gl.TEXTURE_2D);

  const sprites = { data: new Float32Array(MAX_SPRITES * FLOATS), n: 0 };
  const spriteVao = gl.createVertexArray();
  gl.bindVertexArray(spriteVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const spriteBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, spriteBuf);
  gl.bufferData(gl.ARRAY_BUFFER, sprites.data.byteLength, gl.DYNAMIC_DRAW);
  for (let k = 0; k < 4; k++) {
    gl.enableVertexAttribArray(1 + k);
    gl.vertexAttribPointer(1 + k, 4, gl.FLOAT, false, FLOATS * 4, k * 16);
    gl.vertexAttribDivisor(1 + k, 1);
  }
  const grainVao = gl.createVertexArray();
  const grainBuf = gl.createBuffer();
  gl.bindVertexArray(grainVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, grainBuf);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  // ---- sized resources ------------------------------------------------------
  let q = QUALITY[0];
  let aspect = 0;
  let R = null; // targets
  let maskTex = null;
  let distTex = null;
  let fieldSize = '';
  let lost = false;
  const mix = { lamps: [0, 1, 2].map(() => [0, 0, 0]), sky: [[0, 0, 0], [0, 0, 0]], ready: false };

  function resize(w, h, quality) {
    q = quality;
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    aspect = w / h;
    if (R) for (const t of [R.vel, R.dye, R.prs, R.curl, R.div, R.light, R.scene, ...R.bloom]) t?.free();
    R = { bloom: [] };
    if (q.fluid) {
      const fh = q.fluid;
      const fw = Math.max(32, Math.round(fh * aspect));
      R.vel = G.pingpong(fw, fh, 2);
      R.prs = G.pingpong(fw, fh, 1);
      R.curl = G.target(fw, fh, 1);
      R.div = G.target(fw, fh, 1);
      R.dye = G.pingpong(q.dye * aspect, q.dye, 4);
    } else {
      R.dye = G.pingpong(1, 1, 4);
    }
    R.light = G.target(w * q.light, h * q.light, 4);
    R.scene = G.target(w, h, 4);
    for (let k = 0, s = 0.5; k < q.bloom; k++, s /= 2) R.bloom.push(G.target(w * s * 0.5, h * s * 0.5, 4));
  }

  function uploadField(field) {
    const key = `${field.w}x${field.h}`;
    if (key !== fieldSize) {
      fieldSize = key;
      if (maskTex) { gl.deleteTexture(maskTex); gl.deleteTexture(distTex); }
      maskTex = G.texture(field.w, field.h, { filter: gl.LINEAR_MIPMAP_LINEAR });
      distTex = G.texture(field.dw, field.dh, { internal: gl.R8, format: gl.RED });
    }
    G.bind(0, maskTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, field.w, field.h, gl.RGBA, gl.UNSIGNED_BYTE, field.rgba);
    gl.generateMipmap(gl.TEXTURE_2D);
    G.bind(0, distTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, field.dw, field.dh, gl.RED, gl.UNSIGNED_BYTE, field.near8);
  }

  const boneP = new Float32Array(MAX_BONES * 4);
  const boneV = new Float32Array(MAX_BONES * 4);
  const puffP = new Float32Array(MAX_PUFFS * 4);
  const puffV = new Float32Array(MAX_PUFFS * 4);
  const puffC = new Float32Array(MAX_PUFFS * 4);
  const lightP = new Float32Array(MAX_LIGHTS * 4);
  const lightC = new Float32Array(MAX_LIGHTS * 4);

  function stepSmoke(f, dt, time) {
    const px = [1 / R.vel.w, 1 / R.vel.h];
    const nb = Math.min(MAX_BONES, f.bones.length);
    for (let k = 0; k < nb; k++) {
      const b = f.bones[k];
      boneP.set([b.ax, b.ay, b.bx, b.by], k * 4);
      boneV.set([b.vax, b.vay, b.vbx, b.vby], k * 4);
    }
    const np = Math.min(MAX_PUFFS, f.puffs.length);
    for (let k = 0; k < np; k++) {
      const p = f.puffs[k];
      puffP.set([p.x, p.y, p.r, 0], k * 4);
      puffV.set([p.vx ?? 0, p.vy ?? 0, p.push ?? 0, 0], k * 4);
      puffC.set([...p.color, 0], k * 4);
    }
    const A = (u) => gl.uniform1f(u('aspect'), aspect);
    const to = (pp, prog, tex, set) => { G.pass(prog, pp.write, tex, (u) => { A(u); set?.(u); }); pp.swap(); };
    to(R.vel, P.advect, { vel: R.vel.read.tex, src: R.vel.read.tex }, (u) => {
      gl.uniform1f(u('dt'), dt); gl.uniform1f(u('keep'), Math.exp(-dt * 0.9));
    });
    to(R.vel, P.force, { vel: R.vel.read.tex }, (u) => {
      gl.uniform4fv(u('bones'), boneP); gl.uniform4fv(u('speeds'), boneV); gl.uniform1i(u('nb'), nb);
      gl.uniform4fv(u('puffs'), puffP); gl.uniform4fv(u('puffV'), puffV); gl.uniform1i(u('np'), np);
      gl.uniform1f(u('time'), time);
    });
    G.pass(P.curl, R.curl, { vel: R.vel.read.tex }, (u) => { A(u); gl.uniform2fv(u('px'), px); });
    to(R.vel, P.vorticity, { vel: R.vel.read.tex, curl: R.curl.tex }, (u) => {
      gl.uniform2fv(u('px'), px); gl.uniform1f(u('dt'), dt); gl.uniform1f(u('amount'), 5);
    });
    G.pass(P.divergence, R.div, { vel: R.vel.read.tex }, (u) => { A(u); gl.uniform2fv(u('px'), px); });
    for (let k = 0; k < q.jacobi; k++) to(R.prs, P.pressure, { prs: R.prs.read.tex, div: R.div.tex }, (u) => gl.uniform2fv(u('px'), px));
    to(R.vel, P.gradient, { prs: R.prs.read.tex, vel: R.vel.read.tex }, (u) => gl.uniform2fv(u('px'), px));
    to(R.dye, P.dye, { vel: R.vel.read.tex, src: R.dye.read.tex }, (u) => {
      gl.uniform1f(u('dt'), dt); gl.uniform1f(u('keep'), Math.exp(-dt * 0.75));
      gl.uniform4fv(u('puffs'), puffP); gl.uniform4fv(u('puffC'), puffC); gl.uniform1i(u('np'), np);
    });
  }

  function drawLights(f) {
    const nl = Math.min(MAX_LIGHTS, f.lights.length);
    for (let k = 0; k < nl; k++) {
      const l = f.lights[k];
      lightP.set([l.x, l.y, l.reach, 0], k * 4);
      lightC.set([...l.color, 0], k * 4);
    }
    G.pass(P.light, R.light, { dist: distTex }, (u) => {
      gl.uniform1f(u('aspect'), aspect);
      gl.uniform4fv(u('lights'), lightP); gl.uniform4fv(u('lightC'), lightC); gl.uniform1i(u('nl'), nl);
      gl.uniform1f(u('block'), 1);
    });
  }

  // Scenes cross-fade, so changing games feels like changing the lights.
  function blendScene(name, dt) {
    const s = SCENES[name] ?? SCENES.home;
    const a = mix.ready ? 1 - Math.exp(-dt * 2.2) : 1;
    s.lamps.forEach((hex, k) => linear(hex).forEach((v, i) => { mix.lamps[k][i] += (v * LAMP_GAIN * gain - mix.lamps[k][i]) * a; }));
    s.sky.forEach((hex, k) => linear(hex).forEach((v, i) => { mix.sky[k][i] += (v - mix.sky[k][i]) * a; }));
    mix.ready = true;
  }

  // f: { field, bones, lights, puffs, scene, time, dt, wake, shadows, energy, flash, floorLight, grains, spread }
  function draw(f) {
    if (lost || !R) return;
    gl.disable(gl.BLEND);
    uploadField(f.field);
    blendScene(f.scene, f.dt);
    if (q.fluid && f.dt > 0) stepSmoke(f, Math.min(f.dt, 1 / 30), f.time);
    drawLights(f);
    G.pass(P.wall, R.scene, { mask: maskTex, dist: distTex, light: R.light.tex, dye: R.dye.read.tex, grain: grainTex }, (u) => {
      gl.uniform1f(u('aspect'), aspect);
      gl.uniform2f(u('maskSize'), f.field.w, f.field.h);
      gl.uniform3fv(u('lampA'), mix.lamps[0]); gl.uniform3fv(u('lampB'), mix.lamps[1]); gl.uniform3fv(u('lampC'), mix.lamps[2]);
      gl.uniform3fv(u('sky0'), mix.sky[0]); gl.uniform3fv(u('sky1'), mix.sky[1]);
      gl.uniform3fv(u('p1'), linear(PLAYER_COLORS[0])); gl.uniform3fv(u('p2'), linear(PLAYER_COLORS[1]));
      gl.uniform3fv(u('echoC'), linear(f.echoColor ?? '#cfc4ff'));
      gl.uniform1f(u('time'), f.time); gl.uniform1f(u('wake'), f.wake); gl.uniform1f(u('shadows'), f.shadows ? 1 : 0);
      gl.uniform1f(u('spread'), f.spread ?? 1); gl.uniform1f(u('energy'), f.energy ?? 0);
      gl.uniform1f(u('live'), f.live ? 1 : 0); gl.uniform1f(u('echoLight'), f.echoLight ?? 0);
      gl.uniform1f(u('floorLight'), f.floorLight ?? 0); gl.uniform1f(u('flash'), f.flash ?? 0);
    });

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindFramebuffer(gl.FRAMEBUFFER, R.scene.fbo);
    gl.viewport(0, 0, R.scene.w, R.scene.h);
    if (f.grains?.n) {
      gl.useProgram(P.grain.p);
      gl.uniform1f(P.grain.u('aspect'), aspect);
      gl.uniform1f(P.grain.u('size'), Math.max(2, f.grains.size * R.scene.h));
      gl.uniform3fv(P.grain.u('pal'), f.grains.palette);
      gl.bindVertexArray(grainVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, grainBuf);
      gl.bufferData(gl.ARRAY_BUFFER, f.grains.data.subarray(0, f.grains.n * 4), gl.STREAM_DRAW);
      gl.drawArrays(gl.POINTS, 0, f.grains.n);
    }
    if (sprites.n) {
      gl.useProgram(P.sprite.p);
      gl.uniform1f(P.sprite.u('aspect'), aspect);
      gl.uniform1f(P.sprite.u('time'), f.time);
      gl.bindVertexArray(spriteVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, spriteBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, sprites.data, 0, sprites.n * FLOATS);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, sprites.n);
    }
    gl.disable(gl.BLEND);
    sprites.n = 0;

    // Bloom: a pyramid of half sizes down, then back up, adding as it goes.
    const B = R.bloom;
    G.pass(P.bright, B[0], { src: R.scene.tex }, (u) => gl.uniform2f(u('px'), 1 / R.scene.w, 1 / R.scene.h));
    for (let k = 1; k < B.length; k++) G.pass(P.down, B[k], { src: B[k - 1].tex }, (u) => gl.uniform2f(u('px'), 0.5 / B[k].w, 0.5 / B[k].h));
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    for (let k = B.length - 1; k > 0; k--) G.pass(P.up, B[k - 1], { src: B[k].tex }, (u) => gl.uniform2f(u('px'), 0.5 / B[k].w, 0.5 / B[k].h));
    gl.disable(gl.BLEND);
    G.pass(P.finish, null, { src: R.scene.tex, bloom: B[0].tex }, (u) => {
      gl.uniform1f(u('amount'), 0.55); gl.uniform1f(u('time'), f.time);
    });
  }

  function sprite(shape, x, y, rx, ry, rot, color, alpha, { seed = 0, param = 0, glow = 1, p2 = 0, p3 = 0, p4 = 0 } = {}) {
    if (sprites.n >= MAX_SPRITES) return;
    const d = sprites.data;
    let i = sprites.n++ * FLOATS;
    d[i++] = x; d[i++] = y; d[i++] = rx; d[i++] = ry;
    d[i++] = rot; d[i++] = S.SHAPES[shape]; d[i++] = seed; d[i++] = param;
    d[i++] = color[0]; d[i++] = color[1]; d[i++] = color[2]; d[i++] = alpha;
    d[i++] = glow; d[i++] = p2; d[i++] = p3; d[i] = p4;
  }

  return {
    resize, draw, sprite,
    get spriteCount() { return sprites.n; },
    set lost(v) { lost = v; },
    get quality() { return q; },
    // GPU work per frame that doesn't depend on the machine (for docs/PROOFS.md).
    budget() {
      const px = R.scene.w * R.scene.h;
      const list = {
        smoke: q.fluid ? R.vel.w * R.vel.h * (2 + 1 + 4 + 5 + 5 + q.jacobi * 5 + 5) + R.dye.w * R.dye.h * 2 : 0,
        light: R.light.w * R.light.h * 12 * 6,
        wall: px * (4 + 15 + 7),
        finish: px * 2 + R.bloom.reduce((s, t) => s + t.w * t.h * 13, 0),
      };
      return { pixels: px, reads: list, total: Object.values(list).reduce((a, b) => a + b, 0) };
    },
  };
}

// Tileable noise: R = fine plaster, G = soft clouds, B = other soft clouds.
function noiseTexture(n) {
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const layer = (cells) => {
    const g = Float32Array.from({ length: cells * cells }, rnd);
    return (x, y) => {
      const u = (x / n) * cells;
      const v = (y / n) * cells;
      const i = Math.floor(u);
      const j = Math.floor(v);
      const s = (t) => t * t * (3 - 2 * t);
      const fx = s(u - i);
      const fy = s(v - j);
      const at = (a, b) => g[(((b % cells) + cells) % cells) * cells + (((a % cells) + cells) % cells)];
      return (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy;
    };
  };
  const fine = [16, 32, 64, 128].map(layer);
  const soft = [3, 6, 12, 24].map(layer);
  const other = [4, 8, 16, 32].map(layer);
  const sum = (ls, x, y) => ls.reduce((s, f, k) => s + f(x, y) * 0.5 ** (k + 1), 0) / 0.9375;
  const out = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const k = (y * n + x) * 4;
      out[k] = sum(fine, x, y) * 255;
      out[k + 1] = sum(soft, x, y) * 255;
      out[k + 2] = sum(other, x, y) * 255;
      out[k + 3] = 255;
    }
  }
  return out;
}
