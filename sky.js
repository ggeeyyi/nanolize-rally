// The weather panel: the film's 960 frames as they were rendered three times, Rainy, Cloudy and Sunny. One stream carries
// the three pictures stacked, so the bands on the stage are always the same frame; two dividers cut the stage into them.
import {mountSamples} from './samples.js?v=1';
import {telemetry} from './ride.js';

const root = document.getElementById('weather');
const $ = s => root.querySelector(s);
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const query = new URLSearchParams(location.search);
const FPS = 24, FRAMES = 960, RATE = 480, W = 1280, H = 720, GLIDE = 700, OPEN = 152;
const MEDIA = 'media/sky/', V = '?v=1';
const THIRD = 100 / 3;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Where the two dividers stand for each choice, in percent of the stage: Rainy is left of the first, Sunny right of
// the second, Cloudy between them.
const VIEWS = {all: [THIRD, 2 * THIRD], rainy: [100, 100], cloudy: [0, 100], sunny: [0, 0]};
const NAMES = {rainy: 'Rainy', cloudy: 'Cloudy', sunny: 'Sunny'};
// Every number in the texts is a constant of the film's source (NVlabs/nanolize, branch code2video-rally).
const PLACES = {
  bend: { frame: 152, title: 'Wet bend',
    text: 'In the rain, trees reflect in the wet bend. Under cloud cover the asphalt looks matte. In sunshine, shadows stretch across the road.' },
  mist: { frame: 306, title: 'Mist',
    text: 'In rain, 94 layers of mist soften the forest over 385 m. The cloudy scene has a light haze at 0.0010 per metre. The sunny scene has clear air.' },
  ford: { frame: 593, title: 'The ford',
    text: 'In the rain, the car crosses water 5 cm deep. Muddy spray hits the glass and the wiper clears it. In cloudy and sunny weather, the tyres kick up dust from the silt.' },
  tunnel: { frame: 940, title: 'Spruce tunnel',
    text: 'In rainy and cloudy weather, a gap in the clouds lights the last straight. In sunshine, the sun sits 65° above the horizon and the spruces cast shadows across the road.' },
};
const WHOLE = { title: 'The whole drive', note: '40 s',
  text: '960 frames, each rendered three times. Gear and speed on the rail are read from the car’s records, which the three films share.' };

const el = {
  stage: $('.sky-stage'), view: $('.sky-view'), film: $('.sky-film'), name: $('.sky-name'), play: $('.sky-play'), note: $('.sky-note'),
  edges: [...root.querySelectorAll('.divider')], looks: [...root.querySelectorAll('[data-sky]')], places: [...root.querySelectorAll('[data-place]')],
  title: $('#sky-title'), text: $('#sky-text'), n: $('#sky-n'), gear: $('#sky-gear'), kmh: $('#sky-kmh'), clock: $('#sky-seconds'),
  rate: $('#sky-rate'), seek: $('#sky-seek'), travel: $('.lab-rail .car-travel'), distance: $('.lab-rail .distance'),
};
const video = el.film, ctx = el.view.getContext('2d', {alpha: false}), poster = new Image();
const saving = !!(navigator.connection && navigator.connection.saveData);

const place0 = Object.hasOwn(PLACES, query.get('place')) ? query.get('place') : null;
const frame0 = place0 ? PLACES[place0].frame : clamp(Math.round(+query.get('frame')) || 0, 0, FRAMES);
const cut0 = (query.get('cut') || '').split(',').map(Number);
const state = {
  a: THIRD, b: 2 * THIRD, frame: frame0 || OPEN, place: place0 || (frame0 ? null : 'bend'), rate: 1, ride: null,
  wanted: !reduce.matches && !saving && !frame0 && query.get('play') !== '0', seen: false, started: false, shown: false, small: false, pending: null,
};
// Keep old links to the overcast render working.
const skyParam = query.get('sky');
const initialSky = skyParam === 'dry' ? 'cloudy' : skyParam === 'rain' ? 'rainy' : skyParam;
if (Object.hasOwn(VIEWS, initialSky)) [state.a, state.b] = VIEWS[initialSky];
else if (cut0.length === 2 && cut0.every(Number.isFinite)) { state.a = clamp(cut0[0], 0, 100); state.b = clamp(cut0[1], state.a, 100); }

// A single scratch layer, allocated only when a weather button is used.
// Both sides of the soft edge are read from the same decoded video frame.
let veil;
function paintEdge(src, k, layer, edge, soft) {
  if (!veil) {
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    veil = canvas.getContext('2d');
  }
  // The arc straightens and sharpens as a transition finishes. Push the
  // feather past the border so that a hidden band contributes no pixels.
  const radius = 50000 / soft;
  const x = edge + 2.6 * soft * (2 * edge / W - 1) ** 3 - radius;
  const mask = veil.createRadialGradient(x, H/2, radius-soft, x, H/2, radius+soft);
  mask.addColorStop(0, '#000');
  mask.addColorStop(1, 'rgba(0,0,0,0)');
  veil.globalCompositeOperation = 'copy';
  veil.fillStyle = mask;
  veil.fillRect(0, 0, W, H);
  veil.globalCompositeOperation = 'source-in';
  veil.drawImage(src, 0, layer*H*k, W*k, H*k, 0, 0, W, H);
  ctx.drawImage(veil.canvas, 0, 0);
}

// ---------------------------------------------------------------- the picture
/** Draw the three bands from the stream's present frame, or from the still of the opening frame before there is one. */
function paint() {
  const live = state.shown && video.readyState >= 2;
  if (state.shown && !live) return;  // retain the current picture while seeking
  const src = live ? video : poster.complete && poster.naturalWidth ? poster : null;
  if (!src) return;
  const k = (live ? video.videoWidth : poster.naturalWidth) / W;
  const {a, b, soft} = state;
  const xa = Math.round(a / 100 * W), xb = Math.round(b / 100 * W);
  const band = (i, x0, x1) => { if (x1 > x0) ctx.drawImage(src, x0 * k, i * H * k, (x1 - x0) * k, H * k, x0, 0, x1 - x0, H); };
  if (soft > 1) {
    // Never insert the cloudy pass in a direct Rainy ↔ Sunny transition.
    if (xb < W) band(2, 0, W);
    if (xb === W && xa !== xb) band(1, 0, W);
    else if (xb > xa) paintEdge(src, k, 1, xb, soft);
    if (xa === W) band(0, 0, W);
    else if (xa > 0) paintEdge(src, k, 0, xa, soft);
  } else {
    band(0, 0, xa); band(1, xa, xb); band(2, xb, W);
  }
  if (!root.classList.contains('has-view')) root.classList.add('has-view');
}

function setCut(a, b, soft = 0) {
  state.soft = soft;
  el.stage.style.setProperty('--edge-alpha', String(Math.max(0, 1-soft/22)));
  state.a = clamp(a, 0, 100); state.b = clamp(b, state.a, 100);
  el.stage.style.setProperty('--a', state.a + '%'); el.stage.style.setProperty('--b', state.b + '%');
  el.edges[0].value = state.a; el.edges[1].value = state.b;
  el.edges[0].setAttribute('aria-valuetext', `Rainy fills ${Math.round(state.a)} percent of the picture from the left`);
  el.edges[1].setAttribute('aria-valuetext', `Sunny fills ${Math.round(100 - state.b)} percent of the picture from the right`);
  paint(); named(); samples.cut();
}

/** Carry both dividers to a place. A hand on the picture stops it. */
let gliding = 0;
function cancelGlide() { ++gliding; }
function glide(to) {
  const from = [state.a, state.b], t0 = performance.now(), mine = ++gliding;
  const previous = state.soft || 0;
  if (reduce.matches || from.every((x,i) => Math.abs(x-to[i]) < .1)) { setCut(...to); return; }
  const step = now => {
    if (mine !== gliding) return;
    const k = reduce.matches ? 1 : clamp((now - t0) / GLIDE,0,1), e = k*k*(3-2*k);
    const soft = k === 1 ? 0 : Math.max(to === VIEWS.all ? 0 : 64*Math.sin(Math.PI*k), previous*(1-k));
    setCut(from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e, soft);
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// ---------------------------------------------------------------- what the page says
let said = '';
function named() {
  const view = Object.keys(VIEWS).find(k => Math.abs(VIEWS[k][0] - state.a) < 0.6 && Math.abs(VIEWS[k][1] - state.b) < 0.6) || '';
  const open = [state.a > 0.6 && 'rainy', state.b - state.a > 0.6 && 'cloudy', state.b < 99.4 && 'sunny'].filter(Boolean);
  const name = open.length === 3 ? 'three skies' : open.map(k => NAMES[k]).join(' and ');
  if (view + name === said) return;
  said = view + name;
  el.name.textContent = name;
  for (const b of el.looks) b.setAttribute('aria-pressed', String(b.dataset.sky === view));
}
function card() {
  const p = PLACES[state.place] || WHOLE;
  el.title.firstChild.data = p.title + ' ';
  el.title.querySelector('span').textContent = p.frame ? `frame ${p.frame}` : p.note;
  el.text.textContent = p.text;
  for (const b of el.places) b.setAttribute('aria-pressed', String(b.dataset.place === state.place));
}
const put = (node, text) => { if (node.textContent !== text) node.textContent = text; };
function rail() {
  const n = state.frame, part = (n - 1) / (FRAMES - 1);
  put(el.n, String(n));
  put(el.clock, ((n - 1) / FPS).toFixed(2).padStart(5, '0'));
  el.travel.style.transform = `translate3d(${100 * part}%,0,0)`; el.distance.style.transform = `scaleX(${part})`;
  if (!scrubbing) el.seek.value = n;
  samples.frame(n);
  if (state.ride) {
    const i = Math.min(state.ride.n - 1, (n - 1) * RATE / FPS);
    put(el.gear, String(Math.round(state.ride.gear[i]))); put(el.kmh, String(Math.round(state.ride.speed[i] * 3.6)));
  }
}
function button() {
  const on = !video.paused;
  el.play.innerHTML = `<svg viewBox="0 0 20 20" aria-hidden="true"><use href="#${on ? 'pause' : 'play'}"/></svg>`;
  el.play.title = on ? 'Pause' : 'Play'; el.play.setAttribute('aria-label', el.play.title);
}

// ---------------------------------------------------------------- the stream
const rvfc = !!video.requestVideoFrameCallback;
let cb = null, scrubbing = false;
/** A frame of the stream has been shown: it is the frame of all three bands. */
function tick(now, meta) {
  if (meta || !rvfc) cb = null;
  // A queued callback can describe the first frame even after a deep link or
  // a second seek has requested a new one. Do not flash the old telemetry.
  if (state.pending == null && video.readyState >= 2 && !video.seeking) {
    state.shown = true;
    state.frame = clamp(meta && !video.paused ? Math.round(meta.mediaTime * FPS) + 1 : Math.floor(video.currentTime * FPS + 1e-3) + 1, 1, FRAMES);
    paint(); rail();
  }
  watch();
}
function watch() {
  if (cb != null || !state.started) return;
  if (rvfc) cb = video.requestVideoFrameCallback(tick);
  else if (!video.paused) cb = requestAnimationFrame(tick);
}
function sync() {
  if (!state.started || root.classList.contains('no-film')) return;
  if (state.wanted && state.seen && !document.hidden) video.play().catch(() => {}); else video.pause();
}
function seekTo(n) {
  state.frame = clamp(Math.round(n), 1, FRAMES);
  rail();
  const t = (state.frame - 0.5) / FPS;                 // the middle of the frame's twenty-fourth of a second
  if (video.readyState >= 1) video.currentTime = t; else state.pending = t;
}
function source(small) {
  state.small = small; state.shown = false;
  video.src = MEDIA + (small ? 'weather-s.mp4' : 'weather.mp4') + V;
  video.preload = state.wanted ? 'auto' : 'metadata';
  video.defaultPlaybackRate = video.playbackRate = state.rate;
  video.load();
}
function begin() {
  if (state.started) return;
  state.started = true;
  poster.decoding = 'async';
  poster.onload = () => { if (state.frame === OPEN) paint(); };
  poster.onerror = () => { if (root.classList.contains('no-film')) root.classList.add('no-view'); };
  poster.src = MEDIA + 'weather.webp' + V;
  const pick = query.get('film');
  // the smaller stream where the stage is a phone's, or shows no more than its 768 pixels across
  const wide = el.stage.clientWidth;
  source(pick === 'small' || (pick !== 'big' && (saving || wide < 520 || wide * devicePixelRatio <= 800)));
  state.pending = (state.frame - 0.5) / FPS;
  watch();
  fetch('media/data/telemetry.bin').then(r => r.ok ? r.arrayBuffer() : Promise.reject()).then(buffer => {
    const {head, ch} = telemetry(buffer);
    state.ride = {n: head.n, gear: ch.gear, speed: ch.speed};
    samples.data(ch);
    root.classList.add('has-ride'); rail();
  }).catch(() => samples.data(null));
}

// ---------------------------------------------------------------- the controls
function wire() {
  video.addEventListener('loadedmetadata', () => { if (state.pending != null) { video.currentTime = state.pending; state.pending = null; } });
  video.addEventListener('play', () => { if (state.place) { state.place = null; card(); } button(); watch(); });
  video.addEventListener('pause', button);
  // a browser that reports no frame for a seek while paused is still drawn from: the place asked for has arrived
  for (const type of ['seeked', 'loadeddata']) video.addEventListener(type, () => { if (!rvfc || video.paused) tick(); });
  video.addEventListener('error', () => {
    if (!state.small) { source(true); state.pending = (state.frame - 0.5) / FPS; sync(); return; }
    // no film: the still of the opening frame stays, with its dividers
    root.classList.add('no-film'); el.note.hidden = false;
    state.frame = OPEN; state.place = 'bend'; state.shown = false; card(); rail(); paint();
    if (!(poster.complete && poster.naturalWidth)) root.classList.add('no-view');
  });

  root.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || !root.contains(b)) return;
    if (b.dataset.sky) glide(VIEWS[b.dataset.sky]);
    else if (b.dataset.place) {
      if (root.classList.contains('no-film')) return;
      state.wanted = false; video.pause();
      state.place = b.dataset.place; card();
      seekTo(PLACES[state.place].frame);
    } else return;
    const r = el.stage.getBoundingClientRect();
    if (r.top < -1 || r.bottom > innerHeight + 1) el.stage.scrollIntoView({ block: 'nearest', behavior: reduce.matches ? 'auto' : 'smooth' });
  });
  el.play.addEventListener('click', () => { state.wanted = video.paused; sync(); });
  el.rate.addEventListener('click', () => {
    state.rate = state.rate === 1 ? 0.5 : state.rate === 0.5 ? 0.25 : 1;
    video.defaultPlaybackRate = video.playbackRate = state.rate;
    el.rate.textContent = state.rate.toFixed(2) + '×';
  });
  el.seek.addEventListener('input', () => {
    scrubbing = true;
    const n = +el.seek.value, at = Object.keys(PLACES).find(k => PLACES[k].frame === n) || null;
    if (state.place !== at && video.paused) { state.place = at; card(); }
    seekTo(n);
  });
  for (const type of ['change', 'pointerup', 'blur']) el.seek.addEventListener(type, () => { scrubbing = false; });

  // the dividers: drag the nearer one from anywhere on the picture, or use the arrow keys on either
  let drag = null;
  const where = e => { const r = el.stage.getBoundingClientRect(); return clamp((e.clientX - r.left) / r.width * 100, 0, 100); };
  const move = x => { if (drag === 'a') setCut(x, Math.max(state.b, x)); else setCut(Math.min(state.a, x), x); };
  el.stage.addEventListener('pointerdown', e => {
    if (e.button > 0 || e.target.closest('button')) return;
    const x = where(e);
    // two dividers in one place: the one that would open Cloudy between them
    if (Math.abs(state.a - state.b) < 0.6) drag = state.a > 99 ? 'a' : state.a < 1 ? 'b' : x < state.a ? 'a' : 'b';
    else drag = Math.abs(x - state.a) <= Math.abs(x - state.b) ? 'a' : 'b';
    cancelGlide(); move(x);
    try { el.stage.setPointerCapture(e.pointerId); } catch { /* a pointer that is already gone */ }
  });
  el.stage.addEventListener('pointermove', e => { if (drag) move(where(e)); });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) el.stage.addEventListener(type, () => { drag = null; });
  el.stage.addEventListener('dblclick', e => { if (!e.target.closest('button')) glide(VIEWS.all); });
  el.edges[0].addEventListener('input', () => { cancelGlide(); const v = +el.edges[0].value; setCut(v, Math.max(state.b, v)); });
  el.edges[1].addEventListener('input', () => { cancelGlide(); const v = +el.edges[1].value; setCut(Math.min(state.a, v), v); });
  button();
}

const samples = mountSamples({
  root, video, frame: () => state.frame, rain: () => state.a > 0.6,
  showRain() { cancelGlide(); setCut(...VIEWS.rainy); },
  jump(n) {
    state.wanted = false;
    video.pause();
    state.place = null; card();
    if (n !== state.frame) seekTo(n);
  },
  slow(on) {
    if (!on && state.rate !== 0.1) return;
    state.rate = on ? 0.1 : 1;
    video.defaultPlaybackRate = video.playbackRate = state.rate;
    el.rate.textContent = state.rate.toFixed(2) + '×';
    if (on) { state.wanted = true; sync(); }
  },
});
wire();
setCut(state.a, state.b);
samples.followHash();
card(); rail();
new IntersectionObserver(([e]) => {
  state.seen = e.isIntersecting;
  if (e.isIntersecting) begin();
  sync();
}, { rootMargin: '300px 0px' }).observe(el.stage);
document.addEventListener('visibilitychange', sync);
