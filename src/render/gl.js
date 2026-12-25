// Small WebGL2 helpers: programs with cached uniforms, render targets, full-screen passes.

export const FULLSCREEN_VERT = `#version 300 es
layout(location=0) in vec2 aPos;
out vec2 uv;                       // top-left origin, like the wall
void main() {
  uv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

export const HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;
`;

export function createGL(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  // Rendering to half-float textures: every iPhone and desktop GPU since ~2017.
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return null;
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

  const quad = gl.createVertexArray();
  gl.bindVertexArray(quad);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  function program(frag, vert = FULLSCREEN_VERT) {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag.startsWith('#version') ? frag : HEAD + frag]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
    const loc = new Map();
    const u = (name) => {
      if (!loc.has(name)) loc.set(name, gl.getUniformLocation(p, name));
      return loc.get(name);
    };
    return { p, u };
  }

  function texture(w, h, { internal = gl.RGBA8, format = gl.RGBA, type = gl.UNSIGNED_BYTE, filter = gl.LINEAR, wrap = gl.CLAMP_TO_EDGE, data = null } = {}) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter === gl.LINEAR_MIPMAP_LINEAR ? gl.LINEAR : filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data);
    return t;
  }

  // A half-float render target.
  function target(w, h, channels = 4) {
    w = Math.max(1, Math.round(w));
    h = Math.max(1, Math.round(h));
    const spec = channels === 1 ? { internal: gl.R16F, format: gl.RED } : channels === 2 ? { internal: gl.RG16F, format: gl.RG } : { internal: gl.RGBA16F, format: gl.RGBA };
    const tex = texture(w, h, { ...spec, type: gl.HALF_FLOAT });
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    return { tex, fbo, w, h, free() { gl.deleteTexture(tex); gl.deleteFramebuffer(fbo); } };
  }

  function pingpong(w, h, channels) {
    let a = target(w, h, channels);
    let b = target(w, h, channels);
    return {
      w: a.w, h: a.h,
      get read() { return a; },
      get write() { return b; },
      swap() { [a, b] = [b, a]; },
      free() { a.free(); b.free(); },
    };
  }

  function bind(unit, tex) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
  }

  // Runs a fragment shader over a target (null: the canvas).
  function pass(prog, out, textures, set) {
    gl.useProgram(prog.p);
    let k = 0;
    for (const [name, tex] of Object.entries(textures)) {
      bind(k, tex);
      gl.uniform1i(prog.u(name), k);
      k += 1;
    }
    set?.(prog.u);
    gl.bindFramebuffer(gl.FRAMEBUFFER, out ? out.fbo : null);
    gl.viewport(0, 0, out ? out.w : canvas.width, out ? out.h : canvas.height);
    gl.bindVertexArray(quad);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  return { gl, program, texture, target, pingpong, bind, pass, quad };
}
