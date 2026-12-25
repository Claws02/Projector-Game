// Live difficulty. Good play raises the level, mistakes lower it, and time nudges
// it up, so a child and an adult both spend most of a round close to their edge.
// Games read `level` (0..1) and turn it into speed, spawn rate or size.

export function createDirector({ start = 0.2, rise = 0.045, drop = 0.09, drift = 0.004, max = 1 } = {}) {
  return {
    level: start,
    good(w = 1) { this.level = Math.min(max, this.level + rise * w); },
    bad(w = 1) { this.level = Math.max(0, this.level - drop * w); },
    step(dt) { this.level = Math.min(max, this.level + drift * dt); },
    // Blend between an easy and a hard value.
    pick(easy, hard) { return easy + (hard - easy) * this.level; },
  };
}
