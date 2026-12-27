// The rain panel: the film's glass with its water stepped live (pane.js), drawn over a dry-weather frame of the film.
import { Pane, GLASS, G, RAKE } from './pane.js?v=1';

const root = document.getElementById('rain');
const $ = s => root.querySelector(s);
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const query = new URLSearchParams(location.search);
const VEXT = 1.25;                          // the glass bulges above the straight top of its chart: the pane is carried a quarter higher
const SWING = 1.257, PERIOD = 1.639;        // the film's blade: how far it swings (radians) and how often (seconds), from its record
const RAINS = { light: 2, film: 5, steady: 8, heavy: 25, burst: 60 };
const WIPERS = { off: 0, film: PERIOD, fast: 0.9 };
const VIEWS = { cab: [0.5, 0.5, 1], glass: [0.6, 0.37, 1.42], close: [0.635, 0.475, 12] };
// what the ford throws in the film: its bow wave over the bonnet, and what the far bank throws back 0.30 s later
const FORD = [{ at: [0.5, 0.42], size: 1.7, strength: 1.0, dirt: 0.7, way: [0.12, 1.0], after: 0 },
  { at: [0.42, 0.5], size: 1.4, strength: 0.75, dirt: 0.6, way: [-0.25, 1.0], after: 0.30 }];
const pick = (name, table, fallback) => (query.get(name) in table ? query.get(name) : fallback);
const state = {
  rain: pick('rain', RAINS, 'film'), kmh: Math.min(125, Math.max(0, +(query.get('rkmh') ?? 100))), wiper: pick('wiper', WIPERS, 'film'),
  view: pick('glass', VIEWS, 'cab'), alone: query.get('alone') === '1', rate: [1, 0.25, 0.05].includes(+query.get('rrate')) ? +query.get('rrate') : 1,
  playing: !reduce.matches && query.get('rplay') !== '0', visible: false,
};
const el = {
  stage: $('.lab-stage'), canvas: $('.lab-view'), play: $('.lab-play'), rainNote: $('#rain-note'), rainHint: $('#rain-hint'), speed: $('#rain-speed'),
  speedNote: $('#rain-speed-note'), speedHint: $('#rain-speed-hint'), wiperNote: $('#wiper-note'), kmh: $('#rain-kmh'), drops: $('#rain-drops'),
  land: $('#rain-land'), mud: $('#rain-mud'), clock: $('#rain-seconds'), rate: $('#rain-rate'), alone: $('#rain-alone'), throw: $('#rain-throw'),
  clean: $('#rain-clean'), name: $('.rain-name'), tip: $('.rain-tip'),
};
const fmt = new Intl.NumberFormat('en-US');
let pane = null, gfx = null, glass = null, started = false, last = performance.now(), dirty = true;
const eye = { a: VIEWS[state.view].slice(), from: null, to: null, at: 0 };
/** A view by name. The close one is set so that a millimetre of glass is about seven pixels of the page, whatever its width. */
function viewOf(name) {
  const v = VIEWS[name].slice();
  if (name === 'close') v[2] = Math.min(32, Math.max(6, 7 / (0.6 * Math.max(el.stage.clientWidth, 200) / 1420)));
  return v;
}
const blade = { phase: Math.PI / 2, parked: 1, running: false, stopping: false, angle: 0, shown: 0, period: PERIOD };
const queue = [];                           // water still to be thrown: [when, what]
let landed0 = 0, landRate = 0, landClock = 0;

// ---------------------------------------------------------------- the pane and its picture
const image = src => new Promise((ok, no) => { const im = new Image(); im.decoding = 'async'; im.onload = () => ok(im); im.onerror = no; im.src = src; });
const apply = (M, x, y) => { const w = M[6] * x + M[7] * y + M[8]; return [(M[0] * x + M[1] * y + M[2]) / w, (M[3] * x + M[4] * y + M[5]) / w]; };

async function load() {
  const [info, cab, matte] = await Promise.all([fetch('media/lab/glass.json').then(r => r.json()), image('media/lab/cab.jpg'), image('media/lab/cab-glass.png')]);
  // M takes a point of the chart (u to the right, v up the glass, 0..1) to the frame (x to the right, y down, 0..1); Mi takes it back
  glass = { M: info.H, Mi: info.Hinv, W: info.pane.w, HC: info.pane.h, H: info.pane.h * VEXT, park: info.park, blade: info.blade };
  // where there is glass: the matte of the frame, asked through the chart
  const mc = document.createElement('canvas'); mc.width = 480; mc.height = 270;
  const c2 = mc.getContext('2d', { willReadFrequently: true }); c2.drawImage(matte, 0, 0, 480, 270);
  const px = c2.getImageData(0, 0, 480, 270).data, nx = Math.round(glass.W / 0.0025), ny = Math.round(glass.H / 0.0025), data = new Uint8Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const [fx, fy] = apply(glass.M, (i + 0.5) / nx, (j + 0.5) / ny * VEXT);
    if (fx > 0 && fx < 1 && fy > 0 && fy < 1) data[j * nx + i] = px[4 * ((fy * 270 | 0) * 480 + (fx * 480 | 0))] > 127 ? 1 : 0;
  }
  const small = matchMedia('(max-width: 700px)').matches;
  pane = new Pane({ W: glass.W, H: glass.H, mask: { nx, ny, data }, cap: small ? 24000 : 48000, rake: RAKE });
  gfx = makeView(cab, matte);
}

const SHARED = `
uniform mat3 uH; uniform vec3 uView; uniform vec2 uChart;
vec2 toFrame(vec2 p) { vec3 q = uH * vec3(p / uChart, 1.0); return q.xy / q.z; }
vec4 toClip(vec2 f) { vec2 s = (f - uView.xy) * uView.z; return vec4(s.x * 2.0, -s.y * 2.0, 0.0, 1.0); }`;
const INKS = `
const vec3 MUD = vec3(0.42, 0.31, 0.19);
const vec3 SUN = vec3(-0.4104, -0.6059, 0.6814);
const vec3 CLAY_GLASS = vec3(0.055, 0.165, 0.215), CLAY_WATER = vec3(0.66, 0.9, 0.94);`;

const VS_FULL = `#version 300 es
layout(location=0) in vec2 aCorner; out vec2 vS;
void main() { vS = vec2(aCorner.x * 0.5 + 0.5, 0.5 - aCorner.y * 0.5); gl_Position = vec4(aCorner, 0.0, 1.0); }`;

// The frame, the thrown water lying on its glass and the film of dirt that water leaves.
const FS_FULL = `#version 300 es
precision highp float;
in vec2 vS; out vec4 o;
uniform sampler2D uCab, uMatte, uSheet;
uniform vec3 uView; uniform mat3 uHinv; uniform vec2 uChart, uPane, uGrid; uniform float uAlone, uBlur, uTime;
${INKS}
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
vec3 sheet(vec2 st) { vec4 s = texture(uSheet, st); return vec3(s.r * s.r * 3e-3, s.g, s.b); }
void main() {
  vec2 f = uView.xy + (vS - 0.5) / uView.z;
  vec3 cab = texture(uCab, f, uBlur).rgb;
  float glass = texture(uMatte, f).r;
  if (uAlone > 0.5) cab = mix(vec3(dot(cab, vec3(0.3, 0.55, 0.15))) * vec3(0.86, 0.9, 0.92), CLAY_GLASS, glass);
  vec3 col = cab;
  vec3 q = uHinv * vec3(f, 1.0);
  vec2 m = q.xy / q.z * uChart, st = m / uPane;
  if (glass > 0.004 && st.x > 0.0 && st.x < 1.0 && st.y > 0.0 && st.y < 1.0) {
    vec3 s = sheet(st);
    vec2 e = 1.0 / uGrid;
    vec2 slope = vec2(sheet(st + vec2(e.x, 0.0)).x - sheet(st - vec2(e.x, 0.0)).x, sheet(st + vec2(0.0, e.y)).x - sheet(st - vec2(0.0, e.y)).x) / (2.0 * uPane * e);
    float h = s.x, wet = smoothstep(0.0, 4e-5, h), deep = clamp(h / 1.8e-3, 0.0, 1.0);
    // what is in it: clouds of dirt a hand wide, drawn out the way the water goes
    vec2 flow = vec2(0.0, -uTime * 0.35);
    float cloud = 0.6 * noise(m * 14.0 + flow) + 0.4 * noise(m * vec2(42.0, 30.0) + flow * 2.0);
    float streak = noise(vec2(m.x * 110.0, m.y * 9.0) + flow * 3.0);
    vec2 lean = vec2(-slope.x, slope.y) * 0.35 * wet;                                   // which way its face leans, on screen
    float lit = dot(normalize(vec3(lean, 1.0)), SUN);
    float cover = (1.0 - exp(-h * s.y / 0.9e-4)) * wet * 0.94;                          // how much the dirt in it hides
    vec3 through = uAlone > 0.5 ? CLAY_GLASS : texture(uCab, f + lean * vec2(0.5625, 1.0) * 0.02, uBlur + 2.0).rgb;
    vec3 body = mix(vec3(0.74, 0.68, 0.59), vec3(0.45, 0.38, 0.3), clamp(0.1 + 0.5 * deep + 1.1 * (cloud - 0.45) + 0.12 * (streak - 0.5), 0.0, 1.0)) * (0.72 + 0.42 * lit);
    if (uAlone > 0.5) { body = CLAY_WATER * (0.42 + 0.5 * lit + 0.25 * deep); cover = wet * (0.4 + 0.6 * deep); }       // in clay there is no dirt: only where the water is, and how thick
    vec3 water = mix(mix(col, through, wet), body, cover);
    water += vec3(1.0, 0.98, 0.94) * pow(max(lit, 0.0), 30.0) * 0.18 * wet;
    float film = clamp(s.z * (0.75 + 0.5 * cloud), 0.0, 1.0) * (1.0 - wet);             // the film of dirt it has left
    water = mix(water, uAlone > 0.5 ? CLAY_WATER * 0.7 : vec3(0.61, 0.54, 0.44) * (0.82 + 0.3 * streak), film * (uAlone > 0.5 ? 0.16 : 0.46));
    col = mix(col, water, glass);
  }
  o = vec4(col, 1.0);
}`;

// Every drop: a cap that shows the view through it small and upside down, drawn out behind while it runs.
const VS_DROP = `#version 300 es
layout(location=0) in vec2 aCorner; layout(location=1) in vec4 aDrop; layout(location=2) in vec4 aMore;
${SHARED}
uniform vec2 uPixels;
out vec2 vP; out vec2 vF; flat out vec4 vLook; flat out vec4 vAxes;
void main() {
  float r = aDrop.z;
  vec2 head = vec2(aDrop.w, aMore.x), side = vec2(head.y, -head.x);
  float tail = clamp(aMore.y / 0.2, 0.0, 1.0), len = 1.0 + 1.5 * tail;
  vec2 c = aDrop.xy, f0 = toFrame(c), fx = toFrame(c + side * r) - f0, fy = toFrame(c + head * r) - f0;
  vec2 sx = fx * uPixels * uView.z, sy = fy * uPixels * uView.z;
  float size = sqrt(abs(sx.x * sy.y - sx.y * sy.x));
  float grow = max(1.0, 1.3 / max(size, 1e-4));            // never thinner than a pixel: fainter instead
  vec2 local = vec2(aCorner.x, aCorner.y * len - (len - 1.0)) * grow;
  vF = f0 + fx * local.x + fy * local.y;
  vP = aCorner;
  vLook = vec4(aMore.z, pow(grow, -1.5), len, tail);
  vAxes = vec4(normalize(sx + 1e-9), normalize(sy + 1e-9));
  gl_Position = toClip(vF);
}`;
const FS_DROP = `#version 300 es
precision highp float;
in vec2 vP; in vec2 vF; flat in vec4 vLook; flat in vec4 vAxes; out vec4 o;
uniform sampler2D uCab, uMatte; uniform float uAlone; uniform vec2 uEye;
${INKS}
void main() {
  float len = vLook.z, tail = vLook.w, yr = vP.y * len - (len - 1.0);
  vec2 q;                                                   // across and along: 0 in the middle, 1 at the rim
  if (yr >= 0.0) q = vec2(vP.x, yr);
  else { float t = clamp(-yr / (2.0 * len - 1.0), 0.0, 1.0); q = vec2(vP.x / mix(1.0, 0.34, t * tail), -pow(t, 1.0 + tail)); }
  float d = length(q), soft = fwidth(d) * 1.3 + 1e-3, cover = 1.0 - smoothstep(1.0 - soft, 1.0, d);
  if (cover <= 0.0) discard;
  vec2 n = vAxes.xy * q.x + vAxes.zw * q.y;                 // which way its face leans, on screen
  vec3 n3 = normalize(vec3(n, sqrt(max(0.0, 1.0 - d * d)) + 0.2));
  float lit = max(dot(n3, SUN), 0.0), spec = pow(lit, 26.0);
  float far = smoothstep(0.4, 0.95, d) * max(dot(n, -normalize(SUN.xy)), 0.0);          // light gathered at the far rim
  vec3 col;
  if (uAlone > 0.5) col = CLAY_WATER * (0.42 + 0.7 * lit) + 0.5 * spec;
  else {
    // a drop is a lens: it shows what lies beyond the glass small and upside down, the sky at its foot and the road at its head
    vec2 look = uEye + (vF - uEye) * 0.25 - n * vec2(0.5625, 1.0) * vec2(0.3, 0.2);
    col = texture(uCab, clamp(look, vec2(0.3, 0.08), vec2(0.9, 0.52)), 2.5).rgb * 1.2;
    col *= mix(1.0, 0.38, smoothstep(0.78, 1.0, d));                                     // the rim sends its light elsewhere
    col += vec3(0.95, 0.98, 1.0) * (0.9 * spec + 0.5 * far);
    col = mix(col, MUD * (0.45 + 0.75 * lit) + 0.4 * spec, vLook.x * 0.9);
  }
  o = vec4(col, cover * vLook.y * texture(uMatte, vF).r);
}`;

// The strips of film that running drops and the blade leave: seen only while they break up.
const VS_TRACK = `#version 300 es
layout(location=0) in vec2 aCorner; layout(location=1) in vec4 aTrack; layout(location=2) in vec4 aLife;
${SHARED}
uniform vec2 uPixels; uniform float uTime;
out vec2 vP; out vec2 vF; flat out vec2 vLook;
void main() {
  if (uTime >= aLife.z || uTime < aLife.y || aTrack.w <= 0.0) { gl_Position = vec4(2.0, 2.0, 0.0, 1.0); return; }
  vec2 dir = vec2(cos(aTrack.z), sin(aTrack.z)), side = vec2(dir.y, -dir.x);
  vec2 c = aTrack.xy, f0 = toFrame(c), fa = toFrame(c + dir * aTrack.w * 0.5) - f0, fb = toFrame(c + side * aLife.x) - f0;
  float grow = max(1.0, 0.6 / max(length(fb * uPixels * uView.z), 1e-4));
  vF = f0 + fa * aCorner.y + fb * aCorner.x * grow;
  vP = aCorner;
  vLook = vec2((1.0 - (uTime - aLife.y) / max(aLife.z - aLife.y, 1e-3)) / grow, aLife.w);
  gl_Position = toClip(vF);
}`;
const FS_TRACK = `#version 300 es
precision highp float;
in vec2 vP; in vec2 vF; flat in vec2 vLook; out vec4 o;
uniform sampler2D uMatte; uniform float uAlone;
${INKS}
void main() {
  float across = 1.0 - smoothstep(0.35, 1.0, abs(vP.x)), ends = 1.0 - smoothstep(0.7, 1.0, abs(vP.y));
  vec3 col = uAlone > 0.5 ? CLAY_WATER : mix(vec3(0.86, 0.9, 0.93), MUD * 1.2, vLook.y);
  o = vec4(col, across * ends * vLook.x * mix(uAlone > 0.5 ? 0.3 : 0.17, 0.5, vLook.y) * texture(uMatte, vF).r);
}`;

// The blade and its arm.
const VS_BAR = `#version 300 es
layout(location=0) in vec2 aCorner;
${SHARED}
uniform vec4 uEnds; uniform float uHalf;
out vec2 vP; out vec2 vF;
void main() {
  vec2 d = normalize(uEnds.zw - uEnds.xy), s = vec2(d.y, -d.x);
  vF = toFrame(mix(uEnds.xy, uEnds.zw, aCorner.y * 0.5 + 0.5) + s * aCorner.x * uHalf);
  vP = aCorner;
  gl_Position = toClip(vF);
}`;
const FS_BAR = `#version 300 es
precision highp float;
in vec2 vP; in vec2 vF; out vec4 o;
uniform sampler2D uMatte; uniform vec4 uInk; uniform float uShine;
void main() {
  float edge = 1.0 - smoothstep(0.7, 1.0, abs(vP.x)), shine = smoothstep(0.3, 0.0, abs(vP.x + 0.3));
  o = vec4(uInk.rgb + uShine * shine, uInk.a * edge * texture(uMatte, vF).r);
}`;

function makeView(cab, matte) {
  const canvas = el.canvas, gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('no WebGL 2');
  const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const program = (vs, fs) => { const p = gl.createProgram(); gl.attachShader(p, shader(gl.VERTEX_SHADER, vs)); gl.attachShader(p, shader(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
    return { p, u }; };
  const P = { full: program(VS_FULL, FS_FULL), drop: program(VS_DROP, FS_DROP), track: program(VS_TRACK, FS_TRACK), bar: program(VS_BAR, FS_BAR) };
  const texture = (unit, source, mips, w, h) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
    if (source) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    if (mips) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; };
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  texture(0, cab, true); texture(1, matte, true);
  const sh = pane.sheet, sheetTex = texture(2, null, false, sh.nx, sh.ny), sheetBytes = new Uint8Array(sh.n * 4);
  let sheetStamp = -1;
  // one square, drawn once for the frame and once for every drop and strip
  const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const many = data => { const vao = gl.createVertexArray(), buf = gl.createBuffer(); gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
    for (const k of [1, 2]) { gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, 4, gl.FLOAT, false, 32, (k - 1) * 16); gl.vertexAttribDivisor(k, 1); }
    return { vao, buf }; };
  const plain = gl.createVertexArray(); gl.bindVertexArray(plain); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const dropData = new Float32Array(pane.cap * 8), drops = many(dropData), tracks = many(pane.tk);
  const Hm = glass.M, Hi = glass.Mi, mat = M => new Float32Array([M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]]);
  const eyeAt = apply(Hm, 0.52, 0.62);                      // where the road runs out of sight: the middle of every drop's little picture
  for (const k of ['drop', 'track', 'bar']) { gl.useProgram(P[k].p); gl.uniformMatrix3fv(P[k].u.uH, false, mat(Hm)); gl.uniform2f(P[k].u.uChart, glass.W, glass.HC); gl.uniform1i(P[k].u.uMatte, 1); }
  gl.useProgram(P.full.p); gl.uniformMatrix3fv(P.full.u.uHinv, false, mat(Hi)); gl.uniform2f(P.full.u.uChart, glass.W, glass.HC); gl.uniform2f(P.full.u.uPane, glass.W, glass.H);
  gl.uniform2f(P.full.u.uGrid, sh.nx, sh.ny); gl.uniform1i(P.full.u.uCab, 0); gl.uniform1i(P.full.u.uMatte, 1); gl.uniform1i(P.full.u.uSheet, 2);
  gl.useProgram(P.drop.p); gl.uniform1i(P.drop.u.uCab, 0); gl.uniform2f(P.drop.u.uEye, eyeAt[0], eyeAt[1]);
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  let lost = false;
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; root.classList.remove('has-view'); root.classList.add('no-view'); });

  function size() {
    const r = el.stage.getBoundingClientRect(), k = Math.min(devicePixelRatio || 1, 2, 2400 / Math.max(r.width, 1));
    const w = Math.max(2, Math.round(r.width * k)), h = Math.max(2, Math.round(r.height * k));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }
  const bar = (ends, half, ink, shine) => { gl.uniform4f(P.bar.u.uEnds, ends[0], ends[1], ends[2], ends[3]); gl.uniform1f(P.bar.u.uHalf, half);
    gl.uniform4f(P.bar.u.uInk, ink[0], ink[1], ink[2], ink[3]); gl.uniform1f(P.bar.u.uShine, shine); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };

  function draw() {
    if (lost) return;
    size();
    const [cx, cy, zoom] = eye.a, alone = state.alone ? 1 : 0;
    gl.viewport(0, 0, canvas.width, canvas.height);
    if (sh.stamp !== sheetStamp) { sheetStamp = sh.stamp; sh.pack(sheetBytes); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, sheetTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, sh.nx, sh.ny, gl.RGBA, gl.UNSIGNED_BYTE, sheetBytes); }
    gl.disable(gl.BLEND);
    gl.useProgram(P.full.p); gl.bindVertexArray(plain);
    gl.uniform3f(P.full.u.uView, cx, cy, zoom); gl.uniform1f(P.full.u.uAlone, alone); gl.uniform1f(P.full.u.uBlur, Math.log2(zoom) * 1.25); gl.uniform1f(P.full.u.uTime, pane.t % 1000);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.enable(gl.BLEND);
    gl.useProgram(P.track.p); gl.bindVertexArray(tracks.vao); gl.bindBuffer(gl.ARRAY_BUFFER, tracks.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, pane.tk);
    gl.uniform3f(P.track.u.uView, cx, cy, zoom); gl.uniform2f(P.track.u.uPixels, canvas.width, canvas.height); gl.uniform1f(P.track.u.uTime, pane.t); gl.uniform1f(P.track.u.uAlone, alone);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, pane.TN);
    const n = pane.pack(dropData);
    gl.useProgram(P.drop.p); gl.bindVertexArray(drops.vao); gl.bindBuffer(gl.ARRAY_BUFFER, drops.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, dropData, 0, n * 8);
    gl.uniform3f(P.drop.u.uView, cx, cy, zoom); gl.uniform2f(P.drop.u.uPixels, canvas.width, canvas.height); gl.uniform1f(P.drop.u.uAlone, alone);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    // the blade last: it lies on top of the water. Where it moved since the last picture it is drawn several times, fainter
    gl.useProgram(P.bar.p); gl.bindVertexArray(plain); gl.uniform3f(P.bar.u.uView, cx, cy, zoom);
    const moved = Math.abs(blade.angle - blade.shown), ghosts = moved > 0.11 ? 1 : Math.min(5, 1 + Math.round(moved / 0.02));     // too far apart to pass for a blur: one blade
    const rubber = alone ? [0.42, 0.5, 0.53] : [0.03, 0.035, 0.04], arm = alone ? [0.5, 0.58, 0.6] : [0.075, 0.08, 0.085];
    for (let g = 0; g < ghosts; g++) {
      const w = blade.shown + (blade.angle - blade.shown) * (g + 1) / ghosts, a = ghosts === 1 ? 1 : 0.5;
      bar(ends(w, 0.02, glass.blade.near + 0.02), 0.0045, [...arm, a], 0.14);
      bar(ends(w, glass.blade.near, glass.blade.far), 0.0068, [...rubber, a], 0.05);
    }
    blade.shown = blade.angle;
  }
  return { draw };
}

/** Two points of the blade's line on the glass at angle w: how far from the pivot each lies. */
function ends(w, a, b) {
  const { map, pivot } = glass.blade, c = Math.cos(w), s = Math.sin(w), dx = (map[0] * c + map[1] * s) * glass.W, dy = (map[2] * c + map[3] * s) * glass.HC;
  return [pivot[0] * glass.W + a * dx, pivot[1] * glass.HC + a * dy, pivot[0] * glass.W + b * dx, pivot[1] * glass.HC + b * dy];
}

// ---------------------------------------------------------------- the run
function wipe(dt) {
  const on = WIPERS[state.wiper] > 0;
  if (on && !blade.running) { blade.running = true; blade.stopping = false; blade.phase = Math.PI / 2; }
  if (on) { blade.stopping = false; blade.period = WIPERS[state.wiper]; }
  if (!on && blade.running) blade.stopping = true;
  if (blade.running && blade.parked <= 0.001) {
    const before = blade.phase;
    blade.phase += 2 * Math.PI * dt / blade.period;
    const turn = Math.floor((blade.phase - Math.PI / 2) / (2 * Math.PI)) > Math.floor((before - Math.PI / 2) / (2 * Math.PI));
    if (blade.stopping && turn) { blade.running = false; blade.stopping = false; blade.phase = Math.PI / 2; }
  }
  blade.parked = Math.min(1, Math.max(0, blade.parked + (blade.running ? -dt : dt) / 0.3));      // to and from where it rests
  const k = blade.parked * blade.parked * (3 - 2 * blade.parked);
  blade.angle = SWING * Math.sin(blade.phase) + (glass.park - SWING) * k;
  const { near, far, streak, gap } = glass.blade;            // the rubber has a nick: it wipes as two pieces and leaves a line between them
  pane.setBlades([ends(blade.angle, near, streak - gap / 2), ends(blade.angle, streak + gap / 2, far)]);
}

function throwFord() { for (const s of FORD) queue.push([pane.t + s.after, { x: s.at[0] * glass.W, y: s.at[1] * glass.HC, size: s.size, strength: s.strength, dirt: s.dirt, way: s.way }]); dirty = true; }

/** While the panel is paused, thrown water would wait unseen: step just far enough for it to land, and show that once. */
function settle() {
  if (state.playing || !queue.length) return;
  let until = pane.t;
  for (const q of queue) until = Math.max(until, q[0]);
  advance(until - pane.t + 0.15);
  dirty = true;
}

function advance(seconds) {
  const n = Math.max(1, Math.ceil(seconds * 120 - 1e-6)), dt = seconds / n;
  for (let k = 0; k < n; k++) {
    for (let q = queue.length - 1; q >= 0; q--) if (queue[q][0] <= pane.t) { pane.splash(queue[q][1]); queue.splice(q, 1); }
    wipe(dt);
    pane.step(dt);
  }
  landClock += seconds;
  if (landClock >= 0.5) { landRate = (pane.count.landed - landed0) / landClock; landed0 = pane.count.landed; landClock = 0; }
}

function readout() {
  el.kmh.textContent = state.kmh;
  el.drops.textContent = fmt.format(pane.live);
  el.land.textContent = fmt.format(Math.round(landRate / 10) * 10);
  const sh = pane.sheet; let v = 0;
  if (sh.active) for (let k = 0; k < sh.n; k++) v += sh.h[k];
  el.mud.textContent = fmt.format(Math.round(v * sh.dx * sh.dy * 1e6));
  el.clock.textContent = (pane.t % 100).toFixed(2).padStart(5, '0');
}

function tick(now) {
  requestAnimationFrame(tick);
  const real = Math.max(0, Math.min(0.05, (now - last) / 1000));      // a frame's own time can lie before the last one read
  last = now;
  if (!gfx || !state.visible || document.hidden) return;
  if (eye.to) {
    const k = Math.min(1, (now - eye.at) / 650), s = k * k * (3 - 2 * k);
    eye.a = eye.from.map((v, i) => i === 2 ? v * Math.pow(eye.to[2] / v, s) : v + (eye.to[i] - v) * s);
    if (k >= 1) eye.to = null;
    dirty = true;
  }
  if (state.playing) { advance(real * state.rate); dirty = true; }
  if (!dirty) return;
  dirty = false;
  gfx.draw();
  readout();
}

// ---------------------------------------------------------------- the controls
function chips(name, value, set) {
  const all = root.querySelectorAll(`[data-${name}]`);
  const mark = v => { for (const b of all) b.setAttribute('aria-pressed', String(b.dataset[name] === String(v))); };
  for (const b of all) b.addEventListener('click', () => { mark(b.dataset[name]); set(b.dataset[name]); dirty = true; });
  mark(value);
}

/** The narrowest bead that the air or gravity moves at this speed, as its width on the glass, and which way it goes. */
function letsGo(kmh) {
  const air = kmh / 3.6 * Math.cos(RAKE), pull = G * Math.sin(RAKE);
  for (let r = 0.0003; r < 0.006; r += 0.00002) {
    const push = pane.airK(r) * air * air;
    if (Math.abs(push - pull) > pane.cRet / (r * r)) return { mm: 2000 * r, up: push > pull };
  }
  return null;
}

function describe() {
  const mm = RAINS[state.rain], a = pane.arrivals(mm, state.kmh), go = letsGo(state.kmh);
  pane.rain = mm; pane.kmh = state.kmh;
  el.rainNote.textContent = `${mm} mm/h`;
  el.name.textContent = `${mm} mm/h of rain`;
  el.rainHint.textContent = `About ${fmt.format(Math.round(a.rate / 10) * 10)} drops a second land on the glass at this speed, each ${a.from.toFixed(1)} mm across or more`
    + (a.from > GLASS.minDrop + 0.05 ? `; of the ${fmt.format(Math.round(a.all / 100) * 100)} from 1 mm up, the smallest are left out.` : '. Their sizes follow Marshall and Palmer’s count of real rain, as in the film.');
  el.speedNote.textContent = `${state.kmh} km/h`;
  el.speed.style.setProperty('--fill', `${state.kmh / 125 * 100}%`);
  el.speedHint.textContent = !go ? 'At this speed the air’s push and the glass’s slope cancel: a bead stays where it lands.'
    : go.up ? `At this speed the air runs a bead up the glass once it is ${go.mm.toFixed(1)} mm wide. Narrower ones stay until one grows into them or the blade comes.`
      : `At this speed nothing moves until a bead is ${go.mm.toFixed(1)} mm wide; then it slides down the glass.`;
  const T = WIPERS[state.wiper];
  el.wiperNote.textContent = T ? `a stroke every ${(T / 2).toFixed(2)} s` : 'at rest';
}

function setPlaying(on) {
  state.playing = on;
  el.play.innerHTML = `<svg viewBox="0 0 20 20" aria-hidden="true"><use href="#${on ? 'pause' : 'play'}"/></svg>`;
  el.play.title = on ? 'Pause' : 'Run'; el.play.setAttribute('aria-label', el.play.title);
  last = performance.now(); dirty = true;
}
function setRate(v) { state.rate = v; el.rate.textContent = `${v.toFixed(2)}×`; el.rate.title = v === 1 ? 'Slow the rain down' : v === 0.25 ? 'Slower still' : 'Back to full speed'; }
function setView(name) {
  state.view = name;
  for (const b of root.querySelectorAll('[data-glass]')) b.setAttribute('aria-pressed', String(b.dataset.glass === name));
  if (reduce.matches) { eye.a = viewOf(name); eye.to = null; } else { eye.from = eye.a.slice(); eye.to = viewOf(name); eye.at = performance.now(); }
  dirty = true;
}

function wire() {
  chips('rain', state.rain, v => { state.rain = v; describe(); });
  chips('wiper', state.wiper, v => { state.wiper = v; describe(); });
  for (const b of root.querySelectorAll('[data-glass]')) b.addEventListener('click', () => setView(b.dataset.glass));
  setView(state.view); eye.a = viewOf(state.view); eye.to = null;
  el.speed.value = state.kmh;
  el.speed.addEventListener('input', () => { state.kmh = +el.speed.value; describe(); dirty = true; });
  el.alone.checked = state.alone;
  el.alone.addEventListener('change', () => { state.alone = el.alone.checked; dirty = true; });
  el.throw.addEventListener('click', () => { throwFord(); settle(); });
  el.clean.addEventListener('click', () => { pane.clear(); queue.length = 0; dirty = true; });
  el.play.addEventListener('click', () => setPlaying(!state.playing));
  el.rate.addEventListener('click', () => setRate(state.rate === 1 ? 0.25 : state.rate === 0.25 ? 0.05 : 1));
  setPlaying(state.playing); setRate(state.rate);
  // on the glass: a press throws water where it is; in the nearer views a drag moves the view
  let down = null;
  const c = el.canvas;
  c.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, cx: eye.a[0], cy: eye.a[1], moved: false }; });
  c.addEventListener('pointermove', e => {
    if (!down || !(e.buttons & 1)) return;
    const r = c.getBoundingClientRect(), dx = e.clientX - down.x, dy = e.clientY - down.y, z = eye.a[2];
    if (Math.hypot(dx, dy) > 6) down.moved = true;
    if (!down.moved || z <= 1.001 || eye.to) return;
    eye.a[0] = Math.min(1 - 0.5 / z, Math.max(0.5 / z, down.cx - dx / r.width / z)); eye.a[1] = Math.min(1 - 0.5 / z, Math.max(0.5 / z, down.cy - dy / r.height / z));
    dirty = true;
  });
  c.addEventListener('pointerup', e => {
    const d = down; down = null;
    if (!d || d.moved) return;
    const r = c.getBoundingClientRect(), z = eye.a[2], fx = eye.a[0] + ((e.clientX - r.left) / r.width - 0.5) / z, fy = eye.a[1] + ((e.clientY - r.top) / r.height - 0.5) / z;
    const [u, v] = apply(glass.Mi, fx, fy), x = u * glass.W, y = v * glass.HC;
    if (!pane.onAt(x, y)) return;
    queue.push([pane.t, { x, y, size: 0.62, strength: 0.9, dirt: 0.7, way: [0.1, 1] }]);
    el.tip.hidden = true; dirty = true;
    settle();
  });
  c.addEventListener('pointercancel', () => { down = null; });
}

function begin() {
  if (started) return;
  started = true;
  load().then(() => {
    wire(); describe();
    // for stills: ?warm=6 rains for six seconds before the first picture, &wash=0.4 throws the ford's water 0.4 s before it
    const warm = Math.min(30, +query.get('warm') || 0), wash = query.has('wash') ? Math.min(warm, +query.get('wash') || 0) : -1;
    if (warm > 0) { advance(wash >= 0 ? warm - wash : warm); if (wash >= 0) { throwFord(); advance(Math.max(wash, 1 / 120)); } }
    root.classList.add('has-view');
    last = performance.now(); dirty = true;
    requestAnimationFrame(tick);
  }).catch(err => { console.error('The rain panel could not start:', err); root.classList.add('no-view'); });
}
new IntersectionObserver(([e]) => {
  // Film previews below the chapter shouldn't compete with an offscreen
  // fragment shader. Keep the last rendered surface while scrolling past.
  state.visible = e.isIntersecting && e.intersectionRatio > 0;
  last = performance.now(); dirty = true;
  if (state.visible) begin();
}, { threshold: [0, .01] }).observe(el.stage);
document.addEventListener('visibilitychange', () => { last = performance.now(); });
new ResizeObserver(() => { if (state.view === 'close' && !eye.to) eye.a[2] = viewOf('close')[2]; dirty = true; }).observe(el.stage);

// ---------------------------------------------------------------- the film's own pass over this glass
// One clip holds two pictures, the clay pass above and the finished frames below: both are drawn from it, in step.
const reel = { video: null, views: [...root.querySelectorAll('.reel-view')], play: $('.reel-play'), wanted: !reduce.matches, seen: false };
function reelButton() {
  const on = reel.video && !reel.video.paused;
  reel.play.innerHTML = `<svg viewBox="0 0 20 20" aria-hidden="true"><use href="#${on ? 'pause' : 'play'}"/></svg>`;
  reel.play.title = on ? 'Pause' : 'Play'; reel.play.setAttribute('aria-label', reel.play.title);
}
function reelSync() {
  const v = reel.video;
  if (!v) return;
  if (reel.wanted && reel.seen && !document.hidden) v.play().catch(() => {}); else v.pause();
}
function reelBegin() {
  if (reel.video) return;
  const v = reel.video = document.createElement('video');
  v.muted = true; v.loop = true; v.playsInline = true; v.preload = 'auto'; v.src = 'media/lab/splash.mp4';
  const paint = () => {
    if (v.readyState < 2) return;
    for (const c of reel.views) {
      if (c.width !== 1280) { c.width = 1280; c.height = 720; }
      c.getContext('2d').drawImage(v, 0, c.dataset.half === 'final' ? 720 : 0, 1280, 720, 0, 0, 1280, 720);
    }
  };
  const loop = () => { paint(); if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(loop); else requestAnimationFrame(loop); };
  v.addEventListener('loadeddata', () => { root.classList.add('has-reel'); loop(); }, { once: true });
  v.addEventListener('seeked', paint);
  v.addEventListener('play', reelButton); v.addEventListener('pause', reelButton);
  v.addEventListener('error', () => root.classList.add('no-reel'));
  reelSync();
}
if (reel.views.length) {
  reelButton();
  reel.play.addEventListener('click', () => { reel.wanted = !reel.video || reel.video.paused; reelBegin(); reelSync(); });
  new IntersectionObserver(([e]) => { reel.seen = e.isIntersecting; if (reel.seen) reelBegin(); reelSync(); }, { rootMargin: '200px 0px' }).observe(reel.views[0]);
  document.addEventListener('visibilitychange', reelSync);
}
