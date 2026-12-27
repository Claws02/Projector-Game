// Every game has its own light. Colours are sRGB hex here and linear in the shaders.
//
// lamps: three coloured lamps that together light the wall. Because they add up,
//   a body in front of one leaves the other two colours: the coloured shadows.
// sky: what shows inside a shadow. A, B, C: object colours for the game.
//
// A projector can't show darkness as light, and a real shadow only shows on a lit
// wall, so no scene may be dimmer than MIN_WALL (test/scenes.test.js holds this).

export const PLAYER_COLORS = ['#35e0d0', '#ff8a3d'];
export const MIN_WALL = 0.10; // linear luminance at the middle of the wall

export const SCENES = {
  home:    { lamps: ['#c2478f', '#3f7fd6', '#d99a4a'], sky: ['#0b0820', '#3a1c5e'], A: '#ffd08a', B: '#7fe3ff', C: '#ff8fc7' },
  orbs:    { lamps: ['#b8459c', '#2f8fc4', '#c98a55'], sky: ['#07081f', '#24316e'], A: '#5fd4ff', B: '#ff7ac0', C: '#ffc83d' },
  keepup:  { lamps: ['#e0705c', '#7d6fd6', '#e0a652'], sky: ['#170a26', '#5a2350'], A: '#ff9a4d', B: '#ffd36b', C: '#ff6b8b' },
  storm:   { lamps: ['#4b6fd0', '#7a55b8', '#4f9fa8'], sky: ['#050a1c', '#1c3a5c'], A: '#ffe27a', B: '#ff5a2a', C: '#9fd8ff' },
  volley:  { lamps: ['#2fa39a', '#d4703f', '#8a8a6a'], sky: ['#05141a', '#174048'], A: '#fff0b8', B: '#35e0d0', C: '#ff8a3d' },
  smash:   { lamps: ['#c44a4a', '#5a62c8', '#c98f3f'], sky: ['#14060f', '#4a1c33'], A: '#ff5f6d', B: '#ffc83d', C: '#8fb8ff' },
  paint:   { lamps: ['#8a6fc8', '#4f9fc0', '#b89a78'], sky: ['#0a0a18', '#2a2a55'], A: '#35e0d0', B: '#ff8a3d', C: '#ffffff' },
  simon:   { lamps: ['#3f9a6a', '#4f78cc', '#b8a04a'], sky: ['#06120f', '#1a4038'], A: '#9dff8a', B: '#ffd36b', C: '#ff6b6b' },
  echo:    { lamps: ['#5f5ad0', '#b050a8', '#5f9fd0'], sky: ['#0a0722', '#33246e'], A: '#b9a5ff', B: '#7fe3ff', C: '#ffb8f0' },
  pour:    { lamps: ['#3a78b8', '#a8507a', '#c07a40'], sky: ['#060a1a', '#1a2c58'], A: '#ffcf5a', B: '#5fe0ff', C: '#ff7ad0' },
  beat:    { lamps: ['#d0459a', '#3f7fe0', '#c9803f'], sky: ['#0d0624', '#43186a'], A: '#5fe0ff', B: '#ff8fd0', C: '#ffe27a' },
  gloom:   { lamps: ['#8a58d0', '#4a78c8', '#c8667a'], sky: ['#0a0418', '#2c1450'], A: '#ffe27a', B: '#ff7ac0', C: '#b48aff' },
  silhouette: { lamps: ['#d05a7a', '#4a7fd0', '#d0a050'], sky: ['#120822', '#4a2060'], A: '#fff2c0', B: '#8affc8', C: '#ff7a7a' },
};

const srgb = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const cache = new Map();
export function linear(hex) {
  if (Array.isArray(hex)) return hex;
  let c = cache.get(hex);
  if (!c) {
    const n = parseInt(hex.slice(1), 16);
    c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => srgb(v / 255));
    cache.set(hex, c);
  }
  return c;
}
export const luminance = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

export const LAMP_GAIN = 0.54;
// Projectors under $50 are dim, and a shadow is only as dark as the wall is bright,
// so with a projector the lamps burn brighter than on a phone's own screen.
export const PROJECTOR_GAIN = 1.6;

// Light on the wall straight ahead with nobody in front of it, matching WALL in shaders.js.
export function wallLight(scene, gain = 1) {
  const sum = [0, 0, 0];
  scene.lamps.forEach((hex, k) => linear(hex).forEach((v, i) => { sum[i] += v * LAMP_GAIN * gain * [0.86, 0.88, 0.89][k]; }));
  return luminance(sum);
}
