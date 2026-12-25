// Play without a camera: a figure on the wall follows the mouse or a finger. The
// nearer hand reaches for the pointer and the body walks along. Pressing makes a
// fist; W / S or the wheel raise and lower the other hand, both mouse buttons or
// two fingers move both hands.

import { createSimPipeline } from './pipeline.js';

export function createPointerPipeline(target, { hands = true } = {}) {
  const pipe = createSimPipeline({ players: 1, hands, script: [[0, Infinity]] });
  const points = new Map();
  let hover = null;
  let toCam = null; // set by the app: wall point -> camera heights
  let bodyX = null;
  const at = (e) => {
    const r = target.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.height, y: (e.clientY - r.top) / r.height };
  };
  const move = (e) => { if (points.has(e.pointerId)) points.set(e.pointerId, at(e)); if (e.pointerType === 'mouse') hover = at(e); };
  target.addEventListener('pointerdown', (e) => { points.set(e.pointerId, at(e)); });
  target.addEventListener('pointermove', move);
  for (const t of ['pointerup', 'pointercancel', 'pointerleave']) target.addEventListener(t, (e) => points.delete(e.pointerId));

  return {
    ...pipe,
    name: 'pointer',
    set toCam(f) { toCam = f; },
    // Called every frame, before poll.
    drive() {
      const list = [...points.values()];
      if (!list.length && hover) list.push(hover);
      const body = pipe.sim.people[0].body;
      const goal = { signs: { L: 'Open_Palm', R: 'Open_Palm' } };
      if (toCam && list.length) {
        const c = list.map((p) => toCam(p.x, p.y));
        const reach = 0.36 * body.size;
        bodyX ??= body.x;
        const mid = c.reduce((s, p) => s + p.x, 0) / c.length;
        if (Math.abs(mid - bodyX) > reach) bodyX = mid - Math.sign(mid - bodyX) * reach;
        goal.x = bodyX;
        if (c.length >= 2) {
          c.sort((a, b) => a.x - b.x);
          [goal.left, goal.right] = c;
        } else goal[c[0].x < body.x ? 'left' : 'right'] = c[0];
        const low = Math.max(...c.map((p) => p.y));
        if (low > body.floor - 0.42 * body.size) goal.crouch = Math.min(0.9, (low - body.floor + 0.42 * body.size) * 4);
        if (points.size) { const s = c.length >= 2 ? 'LR' : c[0].x < body.x ? 'L' : 'R'; for (const k of s) goal.signs[k] = 'Closed_Fist'; }
      }
      pipe.sim.goals[0] = goal;
    },
  };
}
