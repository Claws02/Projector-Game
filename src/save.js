// Everything kept on the device: settings, best scores, stars. One versioned
// record in localStorage. Nothing is ever sent anywhere.

import { costumeById } from './game/costumes.js';

const KEY = 'shadow-wall';
const VERSION = 1;
const OLD_BEST = 'projector-game.best.';

export const DEFAULT_SETTINGS = Object.freeze({ music: 0.7, sfx: 1, voice: true, calm: false, clips: true });

const fresh = () => ({ v: VERSION, settings: { ...DEFAULT_SETTINGS }, best: {}, stars: {}, wear: ['', ''], show: { date: '', stars: 0, best: 0 }, plays: {} });
const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : d);
const numbers = (o) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([, v]) => num(v, -1) >= 0));

// Anything damaged, tampered with or from another version falls back field by field.
export function clean(raw) {
  const d = fresh();
  if (!raw || typeof raw !== 'object' || raw.v !== VERSION) return d;
  const s = raw.settings ?? {};
  d.settings = {
    music: Math.min(1, num(s.music, d.settings.music)),
    sfx: Math.min(1, num(s.sfx, d.settings.sfx)),
    voice: typeof s.voice === 'boolean' ? s.voice : true,
    calm: typeof s.calm === 'boolean' ? s.calm : false,
    clips: typeof s.clips === 'boolean' ? s.clips : true,
  };
  d.best = numbers(raw.best);
  d.stars = numbers(raw.stars);
  d.plays = numbers(raw.plays);
  if (Array.isArray(raw.wear)) d.wear = [0, 1].map((k) => (costumeById(raw.wear[k]) ? raw.wear[k] : ''));
  if (raw.show && typeof raw.show === 'object') d.show = { date: String(raw.show.date ?? ''), stars: num(raw.show.stars, 0), best: num(raw.show.best, 0) };
  return d;
}

export function openSave(storage = safeStorage()) {
  let data;
  let isNew = false;
  try {
    const text = storage?.getItem(KEY);
    isNew = !text;
    data = clean(text ? JSON.parse(text) : null);
  } catch { data = fresh(); }
  if (isNew && storage) { // best scores from the first version of the game
    try {
      for (let k = 0; k < storage.length; k++) {
        const key = storage.key(k);
        if (!key?.startsWith(OLD_BEST)) continue;
        const v = Number(storage.getItem(key));
        if (Number.isFinite(v) && v > 0) data.best[key.slice(OLD_BEST.length)] = v;
      }
    } catch { /* fine: start clean */ }
  }
  const write = () => { try { storage?.setItem(KEY, JSON.stringify(data)); } catch { /* private mode: not kept */ } };
  return {
    data,
    settings: data.settings,
    write,
    // Returns { best before, isBest, newStars }.
    record(id, players, value, stars) {
      const key = players >= 2 ? `${id}.duo` : id;
      const before = data.best[key] ?? 0;
      const hadStars = data.stars[id] ?? 0;
      data.plays[id] = (data.plays[id] ?? 0) + 1;
      if (value !== null && value > before) data.best[key] = value;
      if (stars > hadStars) data.stars[id] = stars;
      write();
      return { before, isBest: value !== null && value > before, newStars: Math.max(0, stars - hadStars) };
    },
    recordShow(date, stars) {
      const s = data.show;
      const isBest = s.date !== date || stars > s.stars;
      if (isBest) { s.date = date; s.stars = stars; }
      s.best = Math.max(s.best, stars);
      write();
      return isBest;
    },
  };
}

function safeStorage() {
  try { return window.localStorage; } catch { return null; }
}
