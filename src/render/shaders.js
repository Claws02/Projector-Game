// Fragment shaders for the wall. World space: p = uv * vec2(aspect, 1).
//
// Render targets store the wall upside down (GL's origin is bottom-left, `uv`
// is top-left), so sampling one of our own targets uses `T(uv)`; textures
// uploaded from arrays (shadow, distance) use `uv` as is.

const COMMON = `
in vec2 uv;
out vec4 o;
uniform float aspect;
vec2 T(vec2 q) { return vec2(q.x, 1.0 - q.y); }
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
`;

// ---- smoke (stable fluids, Stam 1999) ---------------------------------------

export const ADVECT = `${COMMON}
uniform sampler2D vel, src;
uniform float dt, keep;
void main() {
  vec2 v = texture(vel, T(uv)).xy;
  vec2 q = uv - dt * v / vec2(aspect, 1.0);
  o = texture(src, T(q)) * keep;
}`;

// People and objects push the air: each bone is a moving capsule.
export const FORCE = `${COMMON}
uniform sampler2D vel;
uniform vec4 bones[26];
uniform vec4 speeds[26];
uniform int nb;
uniform vec4 puffs[12];   // x, y, radius, -
uniform vec4 puffV[12];   // vx, vy, push outward, -
uniform int np;
uniform float time;
void main() {
  vec2 p = uv * vec2(aspect, 1.0);
  vec2 v = texture(vel, T(uv)).xy;
  for (int i = 0; i < nb; i++) {
    vec2 a = bones[i].xy, ab = bones[i].zw - a;
    float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
    float d = length(p - a - ab * t);
    vec2 bv = mix(speeds[i].xy, speeds[i].zw, t);
    v = mix(v, bv, smoothstep(0.075, 0.02, d) * min(1.0, length(bv) * 2.0));
  }
  for (int i = 0; i < np; i++) {
    vec2 d = p - puffs[i].xy;
    float w = exp(-dot(d, d) / (puffs[i].z * puffs[i].z));
    v += (puffV[i].xy + normalize(d + 1e-5) * puffV[i].z) * w;
  }
  // A slow draught, so still air never looks frozen.
  v += 0.0016 * vec2(sin(p.y * 7.0 + time * 0.5), cos(p.x * 6.0 - time * 0.4) - 0.35);
  o = vec4(v, 0.0, 1.0);
}`;

export const CURL = `${COMMON}
uniform sampler2D vel;
uniform vec2 px;
void main() {
  float l = texture(vel, T(uv - vec2(px.x, 0))).y, r = texture(vel, T(uv + vec2(px.x, 0))).y;
  float t = texture(vel, T(uv - vec2(0, px.y))).x, b = texture(vel, T(uv + vec2(0, px.y))).x;
  o = vec4(0.5 * (r - l - b + t), 0, 0, 1);
}`;

export const VORTICITY = `${COMMON}
uniform sampler2D vel, curl;
uniform vec2 px;
uniform float dt, amount;
void main() {
  float l = texture(curl, T(uv - vec2(px.x, 0))).x, r = texture(curl, T(uv + vec2(px.x, 0))).x;
  float t = texture(curl, T(uv - vec2(0, px.y))).x, b = texture(curl, T(uv + vec2(0, px.y))).x;
  float c = texture(curl, T(uv)).x;
  vec2 f = vec2(abs(b) - abs(t), abs(l) - abs(r));
  f *= amount * c / (length(f) + 1e-4);
  o = vec4(clamp(texture(vel, T(uv)).xy + f * dt, -3.0, 3.0), 0, 1);
}`;

export const DIVERGENCE = `${COMMON}
uniform sampler2D vel;
uniform vec2 px;
void main() {
  float l = texture(vel, T(uv - vec2(px.x, 0))).x, r = texture(vel, T(uv + vec2(px.x, 0))).x;
  float t = texture(vel, T(uv - vec2(0, px.y))).y, b = texture(vel, T(uv + vec2(0, px.y))).y;
  vec2 c = texture(vel, T(uv)).xy;
  if (uv.x < px.x) l = -c.x; if (uv.x > 1.0 - px.x) r = -c.x;
  if (uv.y < px.y) t = -c.y; if (uv.y > 1.0 - px.y) b = -c.y;
  o = vec4(0.5 * (r - l + b - t), 0, 0, 1);
}`;

export const PRESSURE = `${COMMON}
uniform sampler2D prs, div;
uniform vec2 px;
void main() {
  float l = texture(prs, T(uv - vec2(px.x, 0))).x, r = texture(prs, T(uv + vec2(px.x, 0))).x;
  float t = texture(prs, T(uv - vec2(0, px.y))).x, b = texture(prs, T(uv + vec2(0, px.y))).x;
  o = vec4((l + r + t + b - texture(div, T(uv)).x) * 0.25, 0, 0, 1);
}`;

export const GRADIENT = `${COMMON}
uniform sampler2D prs, vel;
uniform vec2 px;
void main() {
  float l = texture(prs, T(uv - vec2(px.x, 0))).x, r = texture(prs, T(uv + vec2(px.x, 0))).x;
  float t = texture(prs, T(uv - vec2(0, px.y))).x, b = texture(prs, T(uv + vec2(0, px.y))).x;
  o = vec4(texture(vel, T(uv)).xy - 0.5 * vec2(r - l, b - t), 0, 1);
}`;

export const DYE = `${COMMON}
uniform sampler2D vel, src;
uniform float dt, keep;
uniform vec4 puffs[12];
uniform vec4 puffC[12];
uniform int np;
void main() {
  vec2 p = uv * vec2(aspect, 1.0);
  vec2 v = texture(vel, T(uv)).xy;
  vec3 c = texture(src, T(uv - dt * v / vec2(aspect, 1.0))).rgb * keep;
  for (int i = 0; i < np; i++) {
    vec2 d = p - puffs[i].xy;
    c += puffC[i].rgb * exp(-dot(d, d) / (puffs[i].z * puffs[i].z));
  }
  o = vec4(min(c, vec3(3.0)), 1.0);
}`;

// ---- light: every glowing thing lights the wall, and shadows block it --------

export const LIGHT = `${COMMON}
uniform sampler2D dist;
uniform vec4 lights[16];    // x, y, reach, -
uniform vec4 lightC[16];
uniform int nl;
uniform float block;        // 0: shadows don't block
float sdf(vec2 p) { return texture(dist, p / vec2(aspect, 1.0)).r * 0.5 - 0.1; }
void main() {
  vec2 p = uv * vec2(aspect, 1.0);
  vec3 sum = vec3(0.0);
  for (int i = 0; i < nl; i++) {
    vec2 to = lights[i].xy - p;
    float far = length(to);
    float reach = lights[i].z;
    if (far > reach) continue;
    float fall = 1.0 - far / reach;
    fall *= fall;
    float vis = 1.0;
    if (block > 0.0) {
      vec2 dir = to / max(far, 1e-4);
      float t = 0.006 + 0.01 * hash(gl_FragCoord.xy);
      float stop = far - 0.045;      // a light touched by a shadow still shines
      for (int k = 0; k < 12 && t < stop; k++) {
        float h = sdf(p + dir * t);
        vis = min(vis, 0.5 + 9.0 * h / (0.05 + t));
        if (vis < 0.0) break;
        t += clamp(h, 0.012, 0.12);
      }
      vis = clamp(vis, 0.0, 1.0);
    }
    sum += lightC[i].rgb * fall * (0.35 + 0.65 * fall) * vis;
  }
  o = vec4(sum, 1.0);
}`;

// ---- the wall ----------------------------------------------------------------

export const WALL = `${COMMON}
uniform sampler2D mask;     // shadow coverage: r = P1, g = P2, b = echoes
uniform sampler2D dist;
uniform sampler2D light;
uniform sampler2D dye;
uniform sampler2D grain;    // tileable noise
uniform vec2 maskSize;
uniform vec3 lampA, lampB, lampC;
uniform vec3 sky0, sky1;    // what shows inside a shadow
uniform vec3 p1, p2, echoC;
uniform float time, wake, shadows, spread, energy, floorLight;
uniform float flash, live, echoLight; // live: draw the players; echoLight: channel b is a shape of light (1), a pale echo (0) or a thing of darkness (-1)

vec4 cubic(float v) {
  vec4 n = vec4(1.0, 2.0, 3.0, 4.0) - v;
  vec4 s = n * n * n;
  float x = s.x, y = s.y - 4.0 * s.x, z = s.z - 4.0 * s.y + 6.0 * s.x;
  return vec4(x, y, z, 6.0 - x - y - z) / 6.0;
}
// Smooth, rounded contours from a small mask: bicubic from 4 bilinear taps.
vec4 bicubic(vec2 q) {
  vec2 inv = 1.0 / maskSize;
  q = q * maskSize - 0.5;
  vec2 f = fract(q);
  q -= f;
  vec4 xc = cubic(f.x), yc = cubic(f.y);
  vec4 c = q.xxyy + vec2(-0.5, 1.5).xyxy;
  vec4 s = vec4(xc.xz + xc.yw, yc.xz + yc.yw);
  vec4 off = (c + vec4(xc.yw, yc.yw) / s) * inv.xxyy;
  float sx = s.x / (s.x + s.y), sy = s.z / (s.z + s.w);
  return mix(mix(texture(mask, off.yw), texture(mask, off.xw), sx), mix(texture(mask, off.yz), texture(mask, off.xz), sx), sy);
}
// The same people lit from another angle: bigger, shifted and softer.
float soft(vec2 p, vec2 shift, float grow, float lod) {
  vec2 c = vec2(aspect * 0.5, 0.75);
  vec2 q = ((p - c) / grow + c - shift) / vec2(aspect, 1.0);
  vec2 e = 1.6 * exp2(lod - 1.0) / maskSize;
  vec3 s = textureLod(mask, q, lod).rgb * 2.0
    + textureLod(mask, q + e * vec2(1, 0.4), lod).rgb + textureLod(mask, q - e * vec2(1, 0.4), lod).rgb
    + textureLod(mask, q + e * vec2(-0.4, 1), lod).rgb + textureLod(mask, q - e * vec2(-0.4, 1), lod).rgb;
  s /= 6.0;
  return clamp(max(max(s.r, s.g) * live, s.b * (echoLight < 0.0 ? 1.0 : 0.55 * (1.0 - echoLight))), 0.0, 1.0);
}
void main() {
  vec2 p = uv * vec2(aspect, 1.0);
  vec3 n = texture(grain, p * 1.7).rgb;
  float plaster = 0.90 + 0.13 * n.r + 0.05 * texture(grain, p * 7.3).g;

  // Three coloured lamps that add up to the wall's light. Where a body blocks one,
  // the other two still arrive: that is what makes the coloured shadows.
  float sa = 0.0, sb = 0.0, sc = 0.0;
  if (shadows > 0.0) {
    sa = soft(p, vec2(-0.050, 0.012) * spread, 1.04, 1.6);
    sb = soft(p, vec2(0.050, 0.012) * spread, 1.04, 1.6);
    sc = soft(p, vec2(0.0, -0.02) * spread, 1.10, 2.6);
  }
  float drift = 0.03 * sin(time * 0.17);
  vec2 q = uv - 0.5;
  vec3 lit = lampA * (1.15 - 0.75 * length(q - vec2(-0.30 + drift, -0.25))) * (1.0 - 0.92 * sa)
           + lampB * (1.15 - 0.75 * length(q - vec2(0.30 + drift, -0.20))) * (1.0 - 0.92 * sb)
           + lampC * (1.10 - 0.60 * length(q - vec2(0.0, 0.35))) * (1.0 - 0.85 * sc);
  float corner = 1.0 - 0.42 * dot(q, q) * 1.6;
  lit *= corner * mix(0.32, 1.0, wake) * (1.0 + 0.05 * energy);
  lit = max(lit, vec3(floorLight));

  vec3 glow = texture(light, T(uv)).rgb;
  vec3 smoke = texture(dye, T(uv)).rgb;
  vec3 col = lit * plaster + glow * plaster + smoke * (0.75 + 0.5 * n.g);
  col += flash * 0.10;

  if (shadows > 0.0) {
    vec4 m = bicubic(uv);
    vec3 w = max(fwidth(m.rgb) * 0.75, vec3(1e-4));
    vec3 cov = smoothstep(vec3(0.47) - w, vec3(0.47) + w, m.rgb);
    float body = max(cov.r, cov.g) * live;
    vec2 e = 1.0 / vec2(textureSize(dist, 0));
    float d = (texture(dist, uv + e * vec2(0.7, 0.3)).r + texture(dist, uv - e * vec2(0.7, 0.3)).r
      + texture(dist, uv + e * vec2(-0.3, 0.7)).r + texture(dist, uv - e * vec2(-0.3, 0.7)).r) * 0.125 - 0.1;

    // Inside a shadow: a deep sky, slowly turning, with stars that wake with energy.
    vec2 sp = p * 2.2 + vec2(time * 0.004, time * -0.006);
    float neb = texture(grain, sp * 0.35 + 0.02 * n.rg).g * 0.65 + texture(grain, sp * 0.8).r * 0.35;
    vec3 inside = mix(sky0, sky1, smoothstep(0.35, 0.8, neb)) * (0.75 + 0.35 * energy);
    vec2 cell = floor(p * 46.0);
    float h = hash(cell);
    vec2 sc2 = fract(p * 46.0) - vec2(hash(cell + 3.1), hash(cell + 7.7));
    float tw = 0.55 + 0.45 * sin(time * (1.0 + 3.0 * hash(cell + 1.7)) + h * 40.0);
    inside += step(0.93, h) * smoothstep(0.16, 0.0, length(sc2)) * tw * (0.35 + 0.9 * energy) * vec3(1.0, 0.95, 0.85);
    inside += smoke * 0.18;

    // Each player's rim glows in their colour.
    vec3 rimC = cov.r >= cov.g ? p1 : p2;
    float rim = exp(min(d, 0.0) * 210.0) + 0.22 * exp(min(d, 0.0) * 60.0);
    vec3 fig = inside + rimC * rim * (0.42 + 0.35 * energy) + glow * exp(min(d, 0.0) * 70.0) * 0.5;

    // Echoes: a lighter shade with a bright outline.
    // With echoLight they are the opposite: an opening full of light.
    float line = smoothstep(0.42, 0.05, abs(m.b - 0.5));
    float el = max(echoLight, 0.0);
    vec3 shade = mix(col * 0.30 + echoC * 0.10, col * 0.55 + echoC * (0.85 + 0.25 * n.g), el);
    if (echoLight < 0.0) {
      float boil = texture(grain, p * 1.1 + vec2(sin(time * 0.5), -time * 0.09) * 0.4).g;
      shade = sky0 * 0.5 + echoC * (0.02 + 0.16 * smoothstep(0.52, 0.85, boil));
    }
    col = mix(col, shade, cov.b * (echoLight < 0.0 ? 0.97 : 0.88));
    col += echoC * line * step(0.02, m.b) * (0.55 + 0.6 * el);
    fig += echoC * cov.b * el * 0.22;
    col = mix(col, fig, body);
  }
  o = vec4(col, 1.0);
}`;

// ---- bloom and finish --------------------------------------------------------

export const BRIGHT = `${COMMON}
uniform sampler2D src;
uniform vec2 px;
void main() {
  vec3 c = vec3(0.0);
  c += texture(src, T(uv + px * vec2(-1, -1))).rgb + texture(src, T(uv + px * vec2(1, -1))).rgb;
  c += texture(src, T(uv + px * vec2(-1, 1))).rgb + texture(src, T(uv + px * vec2(1, 1))).rgb;
  c = min(c * 0.25, vec3(8.0));
  float l = max(c.r, max(c.g, c.b));
  o = vec4(c * smoothstep(0.95, 1.9, l), 1.0);
}`;

export const DOWN = `${COMMON}
uniform sampler2D src;
uniform vec2 px;
void main() {
  vec3 c = texture(src, T(uv)).rgb * 4.0;
  c += texture(src, T(uv - px)).rgb + texture(src, T(uv + px)).rgb;
  c += texture(src, T(uv + vec2(px.x, -px.y))).rgb + texture(src, T(uv + vec2(-px.x, px.y))).rgb;
  o = vec4(c / 8.0, 1.0);
}`;

export const UP = `${COMMON}
uniform sampler2D src;
uniform vec2 px;
void main() {
  vec3 c = texture(src, T(uv + vec2(-2.0 * px.x, 0))).rgb + texture(src, T(uv + vec2(2.0 * px.x, 0))).rgb;
  c += texture(src, T(uv + vec2(0, -2.0 * px.y))).rgb + texture(src, T(uv + vec2(0, 2.0 * px.y))).rgb;
  c += 2.0 * (texture(src, T(uv + vec2(-px.x, px.y))).rgb + texture(src, T(uv + px)).rgb);
  c += 2.0 * (texture(src, T(uv + vec2(px.x, -px.y))).rgb + texture(src, T(uv - px)).rgb);
  o = vec4(c / 12.0, 1.0);
}`;

export const FINISH = `${COMMON}
uniform sampler2D src, bloom;
uniform float amount, time;
void main() {
  vec3 c = texture(src, T(uv)).rgb + texture(bloom, T(uv)).rgb * amount;
  // Soft shoulder: bright lights roll off to white instead of clipping flat.
  c = c / (1.0 + max(max(c.r, max(c.g, c.b)) - 0.8, 0.0) * 0.55);
  c = pow(max(c, 0.0), vec3(1.0 / 2.2));
  c += (hash(uv * 917.0 + fract(time)) - 0.5) / 255.0 * 2.0;
  o = vec4(c, 1.0);
}`;

// ---- objects: one instanced quad each, shaped by distance functions ------------

export const SPRITE_VERT = `#version 300 es
layout(location=0) in vec2 aPos;
layout(location=1) in vec4 a0;   // x, y, half width, half height (world)
layout(location=2) in vec4 a1;   // rotation, shape, seed, param
layout(location=3) in vec4 a2;   // color, alpha
layout(location=4) in vec4 a3;   // glow, param2, param3, param4
uniform float aspect;
out vec2 q;                      // -1..1 across the shape, with room for glow
flat out vec4 b1, b2, b3;
flat out vec2 half_;
void main() {
  float room = 1.0 + a3.x;
  q = aPos * room;
  vec2 l = aPos * a0.zw * room;
  float c = cos(a1.x), s = sin(a1.x);
  vec2 w = a0.xy + vec2(c * l.x - s * l.y, s * l.x + c * l.y);
  gl_Position = vec4(w.x / aspect * 2.0 - 1.0, 1.0 - w.y * 2.0, 0.0, 1.0);
  b1 = a1; b2 = a2; b3 = a3; half_ = a0.zw;
}`;

export const SHAPES = { orb: 0, gold: 1, star: 2, rock: 3, lantern: 4, comet: 5, target: 6, ring: 7, spark: 8, seg: 9, jar: 10, disc: 11, balloon: 12, gate: 13 };

export const SPRITE_FRAG = `#version 300 es
precision highp float;
in vec2 q;
flat in vec4 b1, b2, b3;
flat in vec2 half_;
out vec4 o;
uniform float time;
float h1(float n) { return fract(sin(n * 91.345) * 47453.545); }
float n1(vec2 p, float s) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = h1(dot(i, vec2(1.0, 57.0)) + s), b = h1(dot(i + vec2(1, 0), vec2(1.0, 57.0)) + s);
  float c = h1(dot(i + vec2(0, 1), vec2(1.0, 57.0)) + s), d = h1(dot(i + vec2(1, 1), vec2(1.0, 57.0)) + s);
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float star5(vec2 p, float r, float rf) {
  const vec2 k1 = vec2(0.809016994, -0.587785252), k2 = vec2(-0.809016994, -0.587785252);
  p.x = abs(p.x);
  p -= 2.0 * max(dot(k1, p), 0.0) * k1;
  p -= 2.0 * max(dot(k2, p), 0.0) * k2;
  p.x = abs(p.x); p.y -= r;
  vec2 ba = rf * vec2(-k1.y, k1.x) - vec2(0, 1);
  float h = clamp(dot(p, ba) / dot(ba, ba), 0.0, r);
  return length(p - ba * h) * sign(p.y * ba.x - p.x * ba.y);
}
void main() {
  int shape = int(b1.y + 0.5);
  float seed = b1.z, prm = b1.w;
  vec3 c = b2.rgb;
  float alpha = b2.a;
  float r = length(q);
  float aa = fwidth(r) * 1.2 + 1e-4;
  vec3 col = vec3(0.0);
  float a = 0.0;     // how much it covers the wall
  float add = 0.0;   // light on top
  if (shape == 0 || shape == 1) {               // glass bubble with a light inside
    a = smoothstep(1.0 + aa, 1.0 - aa, r);
    float z = sqrt(max(0.0, 1.0 - r * r));
    float swirl = n1(q * 2.2 + vec2(sin(time * 0.7 + seed), cos(time * 0.6 + seed)) * 0.8, seed);
    float core = exp(-r * r * 3.2) * (0.9 + 0.25 * sin(time * 2.0 + seed * 7.0));
    float rim = pow(1.0 - z, 2.2);
    col = c * (0.22 + 0.55 * swirl * (1.0 - r * 0.6)) + c * core * 1.5 + mix(c, vec3(1.0), 0.45) * rim * 1.25;
    if (shape == 1) {
      float band = smoothstep(0.09, 0.03, abs(r - 0.70));
      col += vec3(1.0, 0.82, 0.38) * band * 1.4;
    }
    vec2 hl = q - vec2(-0.36, -0.42);
    col += vec3(1.0) * smoothstep(0.24, 0.02, length(hl * vec2(1.0, 1.5))) * 0.95;
    col += vec3(1.0) * smoothstep(0.10, 0.0, length(q - vec2(0.42, 0.46))) * 0.35;
    a *= 0.93;
    add = exp(-max(r - 1.0, 0.0) * 4.2) * 0.34 * step(1.0, r);
  } else if (shape == 2) {                      // star
    float d = star5(vec2(q.x, -q.y), 0.98, 0.46) - 0.02;
    float w = fwidth(d) + 1e-4;
    a = smoothstep(w, -w, d);
    col = mix(c * 1.1, vec3(1.0, 0.98, 0.9) * 1.7, smoothstep(0.0, -0.32, d)) + c * smoothstep(0.08, 0.0, abs(d)) * 0.5;
    add = exp(-max(d, 0.0) * 4.5) * 0.45 * (1.0 - a);
  } else if (shape == 3) {                      // rock with embers in its cracks
    float an = atan(q.y, q.x);
    float edge = 0.80 + 0.13 * sin(an * 3.0 + seed) + 0.07 * sin(an * 7.0 + seed * 2.3);
    float d = r - edge;
    float w = fwidth(d) + 1e-4;
    a = smoothstep(w, -w, d);
    vec2 cp = q * 2.6 + seed;
    float crack = abs(n1(cp, seed) - 0.5);
    float shade = 0.5 + 0.5 * dot(normalize(vec3(q, 0.7)), normalize(vec3(-0.5, -0.7, 0.6)));
    col = mix(vec3(0.05, 0.035, 0.05), vec3(0.30, 0.20, 0.20), shade * n1(q * 6.0, seed));
    col += c * smoothstep(0.07, 0.0, crack) * (1.2 + 0.5 * sin(time * 6.0 + seed)) * 1.6;
    col += c * smoothstep(0.10, 0.0, -d) * 0.55;
    add = exp(-max(d, 0.0) * 5.0) * 0.30 * (1.0 - a);
  } else if (shape == 4 || shape == 12) {       // paper lantern / balloon
    vec2 p = q; 
    if (shape == 12) p.y += 0.10 * p.x * p.x;
    float d = length(p / vec2(0.92, 1.0)) - 0.97;
    float w = fwidth(d) + 1e-4;
    a = smoothstep(w, -w, d);
    float rib = 0.5 + 0.5 * cos(asin(clamp(p.x / max(0.05, 0.92 * sqrt(max(0.0, 1.0 - p.y * p.y))), -1.0, 1.0)) * 8.0);
    float hot = exp(-dot(p - vec2(0, 0.35), p - vec2(0, 0.35)) * 1.7) * (0.9 + 0.12 * sin(time * 9.0 + seed) + 0.08 * sin(time * 23.0 + seed));
    col = c * (0.50 + 0.25 * rib) + mix(c, vec3(1.0, 0.85, 0.5), 0.6) * hot * 1.5;
    col *= 1.0 - 0.35 * smoothstep(0.6, 1.0, r);
    col += vec3(1.0) * smoothstep(0.22, 0.0, length((q - vec2(-0.38, -0.45)) * vec2(1.3, 1.0))) * 0.5;
    add = exp(-max(d, 0.0) * 3.8) * 0.36 * (1.0 - a);
  } else if (shape == 5) {                      // comet ball
    a = smoothstep(1.0 + aa, 1.0 - aa, r);
    float boil = n1(q * 3.0 + time * 1.6, seed) * 0.6 + n1(q * 6.0 - time * 2.1, seed + 3.0) * 0.4;
    col = mix(c * 0.9, vec3(1.0, 0.98, 0.92) * 1.9, smoothstep(1.05, 0.15, r + 0.30 * boil));
    add = exp(-max(r - 1.0, 0.0) * 3.0) * 0.55 * (1.0 - a);
  } else if (shape == 6) {                      // target
    float w = aa;
    float outer = smoothstep(1.0 + w, 1.0 - w, r);
    float rings = 0.5 + 0.5 * cos(r * 15.7);
    float bull = smoothstep(0.30 + w, 0.30 - w, r);
    a = outer * 0.94;
    col = mix(vec3(0.10, 0.06, 0.16), c * 1.05, smoothstep(0.42, 0.58, rings));
    col = mix(col, vec3(1.0, 0.80, 0.30) * (1.35 + 0.25 * sin(time * 5.0)), bull);
    col += c * smoothstep(0.08, 0.0, abs(r - 0.96)) * 0.9;
    add = exp(-max(r - 1.0, 0.0) * 5.0) * 0.30 * (1.0 - outer);
  } else if (shape == 7) {                      // ring or arc; prm = thickness, b3.y..z = angles
    float th = prm;
    float d = abs(r - (1.0 - th * 0.5)) - th * 0.5;
    float an = atan(q.y, q.x);
    float span = b3.z - b3.y;
    float on = 1.0;
    if (span < 6.28) {
      float rel = mod(an - b3.y, 6.2831853);
      on = smoothstep(0.02, -0.02, rel - span);
    }
    float w = fwidth(r) + 1e-4;
    a = smoothstep(w, -w, d) * on;
    col = c * 1.25;
    add = exp(-max(d, 0.0) * 9.0) * 0.4 * on * (1.0 - a);
  } else if (shape == 8) {                      // spark: light only
    add = exp(-r * r * 5.0) + exp(-r * r * 60.0) * 1.6;
    add *= smoothstep(1.0, 0.7, r);
  } else if (shape == 9) {                      // glowing segment
    vec2 l = q * half_;
    float len = half_.x - half_.y;
    float d = length(vec2(max(abs(l.x) - len, 0.0), l.y)) / half_.y;
    float w = fwidth(d) + 1e-4;
    a = smoothstep(1.0 + w, 1.0 - w, d) * prm;
    col = mix(c, vec3(1.0), b3.z > 1.5 ? 0.0 : b3.z > 0.5 ? 0.3 : 0.35 * smoothstep(0.9, 0.0, d)) * 1.15;
    add = exp(-max(d - 1.0, 0.0) * 1.6) * 0.5 * (1.0 - a) * step(0.01, b3.x);
  } else if (shape == 10) {                     // jar of light, filled to prm
    vec2 l = q;
    vec2 e = abs(l) - vec2(0.80, 0.86);
    float d = length(max(e, 0.0)) + min(max(e.x, e.y), 0.0) - 0.12;
    float w = fwidth(d) + 1e-4;
    float in_ = smoothstep(w, -w, d);
    float wall = smoothstep(0.13, 0.09, abs(d + 0.05)) * step(-0.86, l.y);
    float top = 1.0 - 2.0 * prm + 0.025 * sin(l.x * 7.0 + time * 3.0);
    float full = smoothstep(top - 0.02, top + 0.02, l.y) * in_;
    a = max(in_ * 0.42, wall);
    col = mix(vec3(0.10, 0.07, 0.18), c * (0.9 + 0.5 * n1(l * 5.0 + time * 0.8, seed)), full);
    col += mix(c, vec3(1.0), 0.5) * wall * 0.8;
    a = max(a, full * 0.92);
    add = exp(-max(d, 0.0) * 5.0) * 0.28 * (0.3 + prm) * (1.0 - in_);
  } else if (shape == 11) {                     // plain soft disc
    a = smoothstep(1.0 + aa, 1.0 - aa, r);
    col = c;
  } else {                                      // gate: a round of light to stand in; prm = filled
    float d = abs(r - 0.93);
    a = smoothstep(0.06, 0.03, d);
    col = c * 1.3;
    float beam = smoothstep(1.0, 0.0, r);
    add = beam * (0.20 + 0.75 * prm) + exp(-d * 16.0) * 0.4;
    float an = atan(q.x, -q.y) / 6.2831853 + 0.5;
    a = max(a, smoothstep(0.90, 0.88, r) * smoothstep(0.76, 0.78, r) * step(fract(an + 0.5), prm) * 0.9);
  }
  a = clamp(a, 0.0, 1.0) * alpha;
  // Premultiplied: alpha covers the wall, the rest is added light.
  o = vec4(col * a + c * add * alpha, a);
}`;

// Thousands of grains of light (Lightfall): plain points, additive.
export const GRAIN_VERT = `#version 300 es
layout(location=0) in vec4 a;    // x, y, heat, colour index
uniform float aspect, size;
uniform vec3 pal[4];
out vec3 c;
void main() {
  gl_Position = vec4(a.x / aspect * 2.0 - 1.0, 1.0 - a.y * 2.0, 0.0, 1.0);
  gl_PointSize = size;
  c = pal[int(a.w + 0.5)] * (0.55 + 0.9 * a.z);
}`;
export const GRAIN_FRAG = `#version 300 es
precision mediump float;
in vec3 c;
out vec4 o;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r = dot(q, q);
  float f = exp(-r * 3.0) * smoothstep(1.0, 0.6, r);
  o = vec4(c * f, f * 0.35);
}`;
