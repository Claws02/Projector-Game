// Keeps the frame rate by trading detail, one step at a time.
// Down quickly when frames are late, up once, slowly, when there's lots of room.

export function createGovernor({ levels = 4, start = 0, budget = 1000 / 60 } = {}) {
  let level = start;
  let slow = 0;
  let fast = 0;
  let raises = 0;
  let settle = 1;
  return {
    get level() { return level; },
    // frameMs: time since the last frame. Returns true when the level changed.
    step(frameMs) {
      const s = Math.min(frameMs, 200) / 1000;
      if (settle > 0) { settle -= s; return false; } // ignore the hitch a change causes
      if (frameMs > budget * 1.35) slow += s; else slow = Math.max(0, slow - s * 1.5);
      if (frameMs < budget * 1.1) fast += s; else fast = 0;
      if (slow > 0.9 && level < levels - 1) {
        level += 1;
        slow = fast = 0;
        settle = 1;
        return true;
      }
      if (fast > 12 && level > start && raises < 1) {
        level -= 1;
        raises += 1;
        slow = fast = 0;
        settle = 1;
        return true;
      }
      return false;
    },
  };
}
