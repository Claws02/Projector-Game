// Lightfall: thousands of grains of light pour down the wall and pile against
// your shadow. The light falls on one side and the jar waits on the other: step
// under the stream, hold out an arm and tilt it until the light runs home.
// Slow and precise wins; it's the opposite of a punching game.
//
// Standing still scores nothing because the stream falls past you. Each player
// has their own stream and jar; every full jar swaps the sides.

import { clamp } from '../game/ghost.js';

const COUNT = 2600;
const GRAVITY = 0.62;
const JAR_NEED = 520;         // grains to fill one
const COLORS = ['#ffcf5a', '#5f8dff'];

function newJar(s, lane, rng) {
  lane.side = -lane.side;
  lane.jar = { x: lane.cx + lane.side * lane.w * (0.86 + rng() * 0.14), y: 0.68 + rng() * 0.09, rx: Math.max(0.038, Math.min(0.055, lane.w * 0.27)), ry: 0.075, got: 0, glow: 0, age: 0 };
  lane.jar.x0 = lane.jar.x;
  lane.jar.y0 = lane.jar.y;
  lane.from = lane.at;
  lane.move = 0;
}

export default {
  id: 'pour',
  title: 'Lightfall',
  icon: 'pour',
  scene: 'pour',
  blurb: 'Step under the light. Tilt an arm to pour it into the jar!',
  pattern: { kind: 'swipeDown', speed: 0.8 },
  duration: 60,
  needsHandModel: false,
  signature: true,
  bodyScale: 0.78, // room for a jar on each side
  stars: { solo: [3, 8, 14], duo: [5, 12, 20] },

  create({ aspect, rng, players }) {
    const s = {
      x: new Float32Array(COUNT), y: new Float32Array(COUNT), vx: new Float32Array(COUNT), vy: new Float32Array(COUNT),
      heat: new Float32Array(COUNT), kind: new Uint8Array(COUNT), out: new Float32Array(COUNT * 4),
      time: 0, filled: 0, scores: [0, 0], ping: 0, total: 0, n: 0, born: 0, flow: 0, lanes: [],
    };
    const n = players >= 2 ? 2 : 1;
    this.lanes(s, aspect, n, rng);
    s.y.fill(2);
    return s;
  },

  lanes(s, aspect, n, rng) {
    const w = Math.min(aspect / (2 * n) - (n > 1 ? 0.03 : 0.055), 0.26);
    s.lanes = [];
    for (let k = 0; k < n; k++) {
      const cx = aspect * (n > 1 ? 0.25 + 0.5 * k : 0.5);
      const lane = { cx, w, side: k ? 1 : -1, at: cx, from: cx, move: 1, filled: 0, kind: 0 };
      newJar(s, lane, rng);
      lane.at = lane.from = lane.cx - lane.side * lane.w * 0.3;
      s.lanes.push(lane);
    }
  },

  step(s, input) {
    const { dt, aspect, field, rng } = input;
    const events = [];
    s.time += dt;
    if (input.players >= 2 && s.lanes.length < 2) this.lanes(s, aspect, 2, rng); // someone joined
    s.born = Math.min(COUNT, s.born + dt * 560);
    const lanes = s.lanes.length;
    for (const l of s.lanes) {
      l.move = Math.min(1, l.move + dt / 1.2);
      const k = l.move * l.move * (3 - 2 * l.move);
      const to = l.cx - l.side * l.w * 0.3 + Math.sin(s.time * 0.8 + l.cx) * Math.min(0.03, 0.008 * l.filled);
      l.at = l.from + (to - l.from) * k;
      l.kind = l.filled % 2; // every other jar pours blue
      // From the third jar on, jars bob; later they swing out and back as well.
      l.jar.y = l.jar.y0 + Math.sin(l.jar.age * 1.1) * Math.min(0.05, Math.max(0, l.filled - 1) * 0.012);
      l.jar.x = l.jar.x0 - l.side * (0.5 - 0.5 * Math.cos(l.jar.age * 0.8)) * Math.min(l.w * 0.3, Math.max(0, l.filled - 4) * 0.012);
    }

    let caught = 0;
    let catchX = 0;
    const live = Math.floor(s.born);
    s.n = live;
    const spawn = (i) => {
      const l = s.lanes[i % lanes];
      s.x[i] = l.at + (rng() - 0.5) * 0.045;
      s.y[i] = -0.02 - rng() * 0.12;
      s.vx[i] = (rng() - 0.5) * 0.05;
      s.vy[i] = 0.16 + rng() * 0.08;
      s.heat[i] = 0.5;
      s.kind[i] = l.kind;
    };
    const drag = 1 - 0.35 * dt;
    for (let i = 0; i < live; i++) {
      if (s.y[i] > 1.02 || s.x[i] < -0.05 || s.x[i] > aspect + 0.05) {
        // Waits its turn above the wall, so the stream stays even.
        if (rng() < dt * 1.3) spawn(i);
        continue;
      }
      s.vy[i] += GRAVITY * dt;
      s.vx[i] *= drag;
      s.vy[i] *= drag;
      let x = s.x[i] + s.vx[i] * dt;
      let y = s.y[i] + s.vy[i] * dt;
      s.heat[i] += (0.35 - s.heat[i]) * dt * 2;
      const d = field && y > 0 ? field.sdf(x, y) : 1;
      if (d < 0.008) {
        const [nx, ny] = field.normal(x, y);
        const push = 0.008 - d;
        x += nx * Math.min(push, 0.03);
        y += ny * Math.min(push, 0.03);
        const vn = s.vx[i] * nx + s.vy[i] * ny;
        if (vn < 0) {
          s.vx[i] -= vn * nx * 1.12;
          s.vy[i] -= vn * ny * 1.12;
        }
        if (i % 4 === 0) { // a sweeping arm flicks grains along with it
          const [bx, by] = field.velocity(x, y);
          s.vx[i] += bx * 0.10;
          s.vy[i] += by * 0.10;
        }
        const grip = 1 - 2.2 * dt; // light clings a little, so a gentle slope pours slowly
        s.vx[i] = s.vx[i] * grip + (rng() - 0.5) * 0.05;
        s.vy[i] *= grip;
        s.heat[i] = Math.min(1, s.heat[i] + dt * 5);
      }
      for (const l of s.lanes) {
        const j = l.jar;
        const dx = x - j.x;
        const top = j.y - j.ry;
        // The jar draws in light that comes close to its mouth.
        if (y < top && y > top - 0.12 && Math.abs(dx) < j.rx * 2.4) {
          s.vx[i] += (-dx * 26 - s.vx[i] * 5) * dt;
          continue;
        }
        if (y <= top || y >= j.y + j.ry) continue;
        if (Math.abs(dx) < j.rx * 0.86 && s.y[i] <= top + 0.03) {
          if (j.got < JAR_NEED) {
            j.got += 1;
            caught += 1;
            catchX += x;
            j.glow = 1;
          }
          y = 2;
          break;
        }
        // Glass sides are solid from outside.
        if (Math.abs(dx) < j.rx + 0.008 && Math.abs(dx) > j.rx * 0.86) {
          x = j.x + Math.sign(dx) * (j.rx + 0.009);
          s.vx[i] = Math.sign(dx) * Math.abs(s.vx[i]) * 0.4;
        }
      }
      s.x[i] = x;
      s.y[i] = y;
    }
    s.total += caught;
    s.flow += (caught / Math.max(dt, 1e-3) - s.flow) * Math.min(1, dt * 4);
    s.ping -= dt;
    if (caught && s.ping <= 0) {
      s.ping = 0.075;
      const j = s.lanes.reduce((a, b) => (b.jar.glow > a.jar.glow ? b : a)).jar;
      events.push({ type: 'grains', n: Math.floor((j.got / JAR_NEED) * 12), amount: Math.min(1, s.flow / 120), pan: (catchX / caught / aspect) * 1.6 - 0.8 });
    }
    s.lanes.forEach((l, k) => {
      const j = l.jar;
      j.age += dt;
      j.glow = Math.max(0, j.glow - dt * 3);
      if (j.got < JAR_NEED) return;
      s.filled += 1;
      l.filled += 1;
      // The lane belongs to whoever stands in it.
      const owner = input.bodies.reduce((a, b) => (!a || Math.abs(b.x - l.cx) < Math.abs(a.x - l.cx) ? b : a), null)?.player ?? k;
      s.scores[owner] += 1;
      events.push({ type: 'burst', x: j.x, y: j.y, r: 0.09, player: owner, color: COLORS[l.kind], text: 'full!' });
      newJar(s, l, rng);
    });
    return events;
  },

  draw(s, kit) {
    for (const l of s.lanes) {
      kit.light(l.at, 0.0, COLORS[l.kind], 1.0, 0.55);
      kit.spark(l.at, 0.0, 0.09, COLORS[l.kind], 0.9);
    }
    for (let i = 0; i < s.n; i++) {
      s.out[i * 4] = s.x[i];
      s.out[i * 4 + 1] = s.y[i];
      s.out[i * 4 + 2] = s.heat[i];
      s.out[i * 4 + 3] = s.kind[i];
    }
    kit.grains(s.out, s.n, COLORS, 0.0095);
    for (const { jar: j, kind } of s.lanes) {
      const fill = Math.min(1, j.got / JAR_NEED);
      kit.light(j.x, j.y, COLORS[kind], 0.25 + fill * 0.7 + j.glow * 0.3, 0.4);
      kit.jar(j.x, j.y, j.rx * 1.14, j.ry * 1.12, COLORS[kind], fill * 0.93, { alpha: Math.min(1, j.age * 3), seed: j.x * 9 });
    }
  },

  hud(s, players) {
    return { scores: players >= 2 ? s.scores : [s.filled, 0], showP2: players >= 2, center: s.flow > 60 ? 'lovely pour' : '' };
  },

  result(s, players) {
    const lines = [`${s.total.toLocaleString('en-US')} grains of light`];
    if (players >= 2) lines.unshift(`${s.scores[0]} : ${s.scores[1]}`);
    return { headline: `${s.filled} jar${s.filled === 1 ? '' : 's'}`, headlineColor: null, lines, value: s.filled };
  },

  // Stands under the stream with an arm sloping down to the jar.
  bot(s, me) {
    const l = s.lanes[me.player] ?? s.lanes[0];
    const { jar, side: dir } = l;
    const side = dir < 0 ? 'left' : 'right';
    const g = { x: clamp(l.at - dir * 0.1 * me.size, 0.05, me.aspect - 0.05), signs: {} };
    // Feels for the right spot, like a person does: slides the hand until light goes in.
    l.feel ??= 0;
    if (l.move >= 1 && jar.age > 1 && s.flow < 130) l.feel += (me.time - (l.felt ?? me.time)) * 1.3;
    l.felt = me.time;
    const back = jar.rx * 0.55 + 0.045 + 0.04 * Math.sin(l.feel);
    const lip = { x: jar.x - dir * back, y: jar.y - jar.ry - 0.035 };
    g[side] = lip;
    return g;
  },
};
