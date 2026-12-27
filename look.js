// The "look closer" panel: a frame of the film at 3840 x 2160 with the film's own mesh pass under a divider, a view
// that flies to a detail, and the film's four clay cutaways played in the same stage.
// The chapter's other stage, the same moment beside GPT-Ada, is pair.js; this file's parts are in `.look-rig`.
import { detailLayer } from './detail.js?v=1';

const root = document.getElementById('details'), rig = root.querySelector('.look-rig');
const $ = s => root.querySelector(s);
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const query = new URLSearchParams(location.search);
const FPS = 24, FILM_FRAMES = 960, FILM_SECONDS = 40, SPLIT = 57.5, FLIGHT = 850;
const MEDIA = 'media/look/';

// A detail is a 16:9 window on a film frame: `at` is its left, top and width on a 1920 x 1080 copy of the frame, and
// `spot` is where its mark stands on that copy when it should not stand in the middle of the window; `split` is where
// the divider goes when the view arrives, so that the subject shows on both sides of it.
// Every number in the texts is a constant of the film's source (NVlabs/nanolize, branch code2video-rally).
const DETAILS = {
  hands: { frame: 306, at: [170, 470, 460], split: 50, mark: 'Hands', name: 'the driver’s hands', title: 'The driver’s hands',
    text: 'Each glove is one skin: round tubes and lumps joined, remeshed at 1.2 mm and tied to fifteen finger bones, three to a digit. The knit is 0.11 mm of relief in rows 0.9 mm high. No cloth is simulated. The folds are shapes driven by how far each finger closes, and the glove bulges where it presses on the suede.' },
  wheel: { frame: 306, at: [395, 570, 430], split: 46, mark: 'Display', name: 'the wheel and its display', title: 'Wheel and display',
    text: 'The rim is 350 mm across and meshed 192 by 32 so that it stays round at 4K, with 260 balls of rubbed-off nap beside the places the hands hold. The display is 96 × 56 mm under ten shift lamps, with three finger marks on its glass. A full pull of a paddle is 3°: 2.7 mm at the pad.' },
  switches: { frame: 306, at: [830, 760, 430], split: 50, mark: 'Switches', name: 'the switch panel', title: 'Switch panel',
    text: 'A plate 200 × 160 mm. Ten toggles stand between twenty wire guard hoops, one of them knocked sideways. Of six lamps two are lit, and of eight breakers one has tripped. SPARE and TRIP 2 are handwritten on tape.' },
  forest: { frame: 306, at: [1080, 70, 640], split: 42, spot: [1330, 300], mark: 'Forest', name: 'the forest in mist', title: 'Forest and mist',
    text: 'A tree is grown from rules: a trunk that tapers and leans, whorls of branches that droop, dead stubs, twigs that carry the foliage. Sixty-four individuals were grown and the forest is copies of them. The nearest level of a tree may have 450,000 triangles; far ones are flat cards. The mist is 94 thin layers, so the forest comes into view gradually.' },
  visor: { frame: 306, at: [0, 318, 450], split: 28, mark: 'Visor', name: 'the visor', title: 'Reflections in the visor',
    text: 'The smoke visor carries a mirror coat with an index of 2.6, which returns about a fifth of the light head-on: the windscreen, the cage and the door window stand in it. The cab’s fill lights are hidden from reflections, so no white card shows. In the rain 64 beads sit on the helmet.' },
  road: { frame: 306, at: [930, 340, 640], split: 38, mark: 'Road', name: 'the wet road', title: 'The wet road',
    text: 'The water is a clear coat over the tarmac with an index of 1.33. In the grain its roughness is held between 0.18 and 0.26, so the image is soft, not gone; where water stands it is 0.05 to 0.12. The road is dark where its water mirrors trees. The cracks are in the mesh as well.' },
  water: { frame: 152, at: [930, 295, 800], split: 30, mark: 'Water', name: 'standing water', title: 'Standing water',
    text: 'Six seconds into the film the road holds a film of standing water. Its roughness runs from 0.05 to 0.12 from place to place, smooth enough to carry the sky and the trunks upside down. On the mesh side the same road is a flat metric lattice: the picture in it is all light.' },
  drops: { frame: 306, at: [1400, 50, 520], split: 24, spot: [1580, 170], mark: 'Drops', name: 'drops on the glass', title: 'Drops on the glass',
    text: 'Each bead is geometry on the pane, placed by the water model of the rain chapter, and light is followed through it: six transmission bounces allow for pane in, drop, pane out and a side glass. The mesh pass keeps the windscreen transparent, so the drops are only on the right of the divider.' },
};
const WHOLE = 'One frame of the Rainy film at its full 3840 × 2160. Left of the divider is the film’s own mesh pass: the same frame through the same camera, with a transparent windscreen, the road drawn as a metric lattice and the cab in blue.';
const CLAY = {
  chassis: { frames: 268, name: 'the rolling chassis', title: 'Rolling chassis',
    text: 'The cockpit lens moves out through the removable trim to the rolling chassis: the cage, the seat and its driver, four coil-overs and the wheels, 2.567 m between the axles and 1.618 m across. The clay passes use the animated Rainy scene and its driver, seen by a separate camera.' },
  paddle: { frames: 137, name: 'the hand on the paddle', title: 'Hand on the paddle',
    text: 'Glove, paddle, steering column and gear display during the upshift at 27.3 s. The working index rides the measured stroke of its own paddle, and the display turns from 4 to 5.' },
  suspension: { frames: 206, name: 'the suspension', title: 'Suspension',
    text: 'A low tracking shot from the rear quarter: the tyre deforms and the coil-over travels. Road and suspension follow the film’s saved steering, wheel loads, tyre heights and pose.' },
  camera: { frames: 130, name: 'the camera on its mount', title: 'Camera on its mount',
    text: 'The mounted camera and what it sees, shown on a display in front of it. The move ends on the film’s own view from the cockpit.' },
};

const el = {
  stage: $('.look-stage'), frames: [...root.querySelectorAll('.look-frame')], spots: $('.look-spots'), clip: $('.look-clip'), divider: $('.divider'),
  back: $('.look-back'), play: $('.look-play'), lead: $('.look-lead'), name: $('.look-name'), title: $('#look-title'), text: $('#look-text'),
  n: $('#look-n'), of: $('#look-of'), zoom: $('#look-zoom'), unit: $('#look-unit'), travel: rig.querySelector('.car-travel'), distance: rig.querySelector('.distance'),
  seek: $('#look-seek'), clock: $('#look-seconds'), tip: $('.look-tip'),
};
const first = query.get('look');
const state = {
  mode: Object.hasOwn(CLAY, first) ? 'clay' : 'film', detail: Object.hasOwn(DETAILS, first) ? first : null, clip: Object.hasOwn(CLAY, first) ? first : null,
  frame: Object.hasOwn(DETAILS, first) ? DETAILS[first].frame : first === '152' ? 152 : 306, last: Object.hasOwn(DETAILS, first) ? first : 'hands',
  split: query.has('split') ? Math.min(100, Math.max(0, +query.get('split') || 0)) : Object.hasOwn(DETAILS, first) ? DETAILS[first].split : SPLIT, wanted: !reduce.matches, seen: false, started: false, busy: 0,
};
const sharp = new Set();
const detail = detailLayer(['f', 'm']);

// ---------------------------------------------------------------- the film frame
const frameEl = id => el.frames.find(f => +f.dataset.frame === id);

/** Put a frame's two pictures so that the window `at` fills the stage (or the whole frame does). */
function place(id, at, glide) {
  const z = at ? 1920 / at[2] : 1, x = at ? -at[0] / 1920 * z * 100 : 0, y = at ? -at[1] / 1080 * z * 100 : 0;
  const frame = frameEl(id);
  const animate = glide && !reduce.matches;
  if (state.started) detail(at ? 'look-' + state.detail : null, frame.querySelectorAll('.look-final, .look-mesh'), animate ? FLIGHT : 0);
  for (const im of frame.querySelectorAll('img:not([data-detail])')) {
    im.style.transition = animate ? '' : 'none';
    im.style.transform = `translate(${x.toFixed(4)}%, ${y.toFixed(4)}%) scale(${z.toFixed(4)})`;
  }
  state.busy = animate ? performance.now() + FLIGHT : 0;
}

/** Fetch a frame's pictures: the 1280-wide copies first if they are not there yet, then the 3840-wide ones in their place. */
function fetchFrame(id) {
  const imgs = [...frameEl(id).querySelectorAll('img:not([data-detail])')];
  const small = Promise.all(imgs.map(im => {
    if (!im.getAttribute('src')) im.src = im.dataset.small;
    return im.decode ? im.decode().catch(() => {}) : Promise.resolve();
  }));
  if (!sharp.has(id)) {
    sharp.add(id);
    small.then(() => {
      for (const im of imgs) {
        const big = new Image();
        big.alt = im.alt; big.decoding = 'async'; big.src = im.dataset.sharp;
        const swap = () => {
          if (!im.isConnected) return;
          if (performance.now() < state.busy) { setTimeout(swap, 120); return; }     // not in the middle of a flight
          big.width = 3840; big.height = 2160;
          big.style.transition = 'none'; big.style.transform = im.style.transform;
          im.replaceWith(big);
          requestAnimationFrame(() => { big.style.transition = ''; });
        };
        big.decode().then(swap).catch(() => {});
      }
    });
  }
  return small;
}

function setSplit(v) {
  state.split = Math.min(100, Math.max(0, v));
  el.stage.style.setProperty('--split', state.split + '%');
  el.divider.value = state.split;
  el.divider.setAttribute('aria-valuetext', `Mesh on the left ${Math.round(state.split)} percent of the picture`);
}

// Keep the split still while the camera moves. Once the crop is in place, let
// the eye settle before moving the comparison across the selected part.
let selection = 0, gliding = 0, pause = 0, sweep = 0;
function stopSweep() {
  clearTimeout(pause);
  cancelAnimationFrame(sweep);
  return ++gliding;
}
function glideSplit(to, close, mine) {
  if (mine !== gliding || document.hidden || root.classList.contains('is-beside')) return;
  const from = state.split, duration = close ? 450 : FLIGHT;
  if (reduce.matches || Math.abs(to - from) < 0.5) { setSplit(to); return; }
  let t0;
  const step = now => {
    if (mine !== gliding) return;
    t0 ??= now;
    const k = Math.min(1, (now - t0) / duration);
    setSplit(k === 1 ? to : from + (to - from) * k * k * (3 - 2 * k));
    if (k < 1) sweep = requestAnimationFrame(step);
  };
  pause = setTimeout(() => { sweep = requestAnimationFrame(step); }, close ? FLIGHT + 130 : 0);
}

function showFilm(detail) {
  if (state.mode === 'film' && state.detail === detail) return;
  const d = detail ? DETAILS[detail] : null, id = d ? d.frame : state.frame;
  const change = !frameEl(id).classList.contains('on') || state.mode !== 'film';
  const chosen = ++selection, motion = stopSweep();
  if (state.mode === 'clay') el.clip.pause();
  state.mode = 'film'; state.detail = detail; state.frame = id;
  if (detail) state.last = detail;
  describe();
  const fly = () => {
    if (chosen !== selection) return;
    place(id, d && d.at, true);
    glideSplit(d ? d.split : SPLIT, !!d, motion);
  };
  if (!change) return fly();
  // another frame: bring it in whole, then fly
  fetchFrame(id).then(() => {
    if (chosen !== selection) return;
    place(id, null, false);
    for (const f of el.frames) f.classList.toggle('on', +f.dataset.frame === id);
    void frameEl(id).offsetWidth;
    if (d && !reduce.matches) requestAnimationFrame(fly);
    else fly();
  });
}

// ---------------------------------------------------------------- the clay clips
function button() {
  const on = !el.clip.paused;
  el.play.innerHTML = `<svg viewBox="0 0 20 20" aria-hidden="true"><use href="#${on ? 'pause' : 'play'}"/></svg>`;
  el.play.title = on ? 'Pause' : 'Play'; el.play.setAttribute('aria-label', el.play.title);
}
function sync() {
  if (state.mode !== 'clay') return;
  if (state.wanted && state.seen && !document.hidden) el.clip.play().catch(() => {}); else el.clip.pause();
}
function showClay(id) {
  ++selection;
  stopSweep();
  detail(null);
  const change = state.clip !== id || state.mode !== 'clay';
  state.mode = 'clay'; state.clip = id;
  if (change) {
    el.clip.poster = `${MEDIA}clay-${id}-0.webp`;
    el.clip.src = `${MEDIA}clay-${id}.mp4`;
    el.clip.load();
  }
  describe();
  sync();
}
function clayRail() {
  if (state.mode !== 'clay') return;
  const c = CLAY[state.clip], t = el.clip.currentTime || 0, part = Math.min(1, t * FPS / c.frames);
  el.n.textContent = Math.min(c.frames, Math.floor(t * FPS + 1e-3) + 1);
  el.clock.textContent = t.toFixed(2).padStart(5, '0');
  el.travel.style.transform = `translate3d(${100 * part}%,0,0)`; el.distance.style.transform = `scaleX(${part})`;
  if (document.activeElement !== el.seek) el.seek.value = Math.round(part * 1000);
}

// ---------------------------------------------------------------- what the page says
function describe() {
  const film = state.mode === 'film', d = film ? DETAILS[state.detail] : CLAY[state.clip];
  root.classList.toggle('is-clay', !film);
  root.classList.toggle('is-close', film && !!d);
  el.lead.textContent = film ? `Frame ${state.frame},` : 'Clay pass,';
  el.name.textContent = d ? d.name : 'as filmed';
  el.title.firstChild.data = d ? d.title : 'The whole frame';
  el.title.querySelector('span').textContent = film ? `frame ${state.frame}` : `${(d.frames / FPS).toFixed(1)} s`;
  el.text.textContent = d ? d.text : WHOLE;
  for (const b of root.querySelectorAll('[data-look]')) b.setAttribute('aria-pressed', String(film && b.dataset.look === state.detail));
  for (const b of root.querySelectorAll('[data-clay]')) b.setAttribute('aria-pressed', String(!film && b.dataset.clay === state.clip));
  for (const b of root.querySelectorAll('[data-zoom]')) b.setAttribute('aria-pressed', String(film && (b.dataset.zoom === 'close') === !!d));
  for (const b of el.spots.children) b.hidden = !film || DETAILS[b.dataset.look].frame !== state.frame;
  el.back.hidden = !(film && d); el.play.hidden = film;
  el.seek.disabled = film;
  el.of.textContent = film ? `of ${FILM_FRAMES}` : `of ${d.frames}`;
  el.zoom.textContent = film ? (d ? `${(1920 / d.at[2]).toFixed(1)}×` : '4K') : '1080p';
  el.unit.textContent = film ? (d ? 'closer' : 'frame') : 'clay';
  if (film) {
    const t = (state.frame - 1) / FPS, part = t / FILM_SECONDS;
    el.n.textContent = state.frame;
    el.clock.textContent = t.toFixed(2).padStart(5, '0');
    el.travel.style.transform = `translate3d(${100 * part}%,0,0)`; el.distance.style.transform = `scaleX(${part})`;
  } else clayRail();
}

// ---------------------------------------------------------------- the controls
function wire() {
  // marks on the frame, one for each detail
  for (const [id, d] of Object.entries(DETAILS)) {
    const b = document.createElement('button'), [mx, my] = d.spot || [d.at[0] + d.at[2] / 2, d.at[1] + d.at[2] * 9 / 32], cx = mx / 1920, cy = my / 1080;
    b.type = 'button'; b.className = 'spot' + (cx > 0.86 ? ' flip' : ''); b.dataset.look = id;
    b.style.left = `${(cx * 100).toFixed(2)}%`; b.style.top = `${(cy * 100).toFixed(2)}%`;
    b.innerHTML = `<i aria-hidden="true"></i><span>${d.mark}</span>`;
    b.setAttribute('aria-label', `Fly to ${d.name}`);
    el.spots.append(b);
  }
  root.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || !root.contains(b)) return;
    if (b.dataset.look) { el.tip.hidden = true; showFilm(b.dataset.look); }
    else if (b.dataset.clay) showClay(b.dataset.clay);
    else if (b.dataset.zoom) showFilm(b.dataset.zoom === 'close' ? state.last : null);
    else return;
    // a choice made below or beside the stage brings the stage back into view
    const r = el.stage.getBoundingClientRect();
    if (r.top < -1 || r.bottom > innerHeight + 1) el.stage.scrollIntoView({ block: 'nearest', behavior: reduce.matches ? 'auto' : 'smooth' });
  });
  el.back.addEventListener('click', () => showFilm(null));
  el.stage.addEventListener('keydown', e => { if (e.key === 'Escape' && state.mode === 'film' && state.detail) showFilm(null); });

  // the divider: drag anywhere on the picture, or the arrow keys on its slider
  let drag = false;
  const at = e => { const r = el.stage.getBoundingClientRect(); setSplit((e.clientX - r.left) / r.width * 100); };
  el.stage.addEventListener('pointerdown', e => {
    if (state.mode !== 'film' || e.button > 0 || e.target.closest('button')) return;
    drag = true; stopSweep(); at(e);
    try { el.stage.setPointerCapture(e.pointerId); } catch { /* a pointer that is already gone */ }
  });
  el.stage.addEventListener('pointermove', e => { if (drag) at(e); });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) el.stage.addEventListener(type, () => { drag = false; });
  el.divider.addEventListener('input', () => { stopSweep(); setSplit(+el.divider.value); });

  // the clip
  const v = el.clip;
  el.play.addEventListener('click', () => { state.wanted = v.paused; sync(); });
  const run = () => { clayRail(); if (!v.paused && state.mode === 'clay') requestAnimationFrame(run); };
  v.addEventListener('play', () => { button(); requestAnimationFrame(run); }); v.addEventListener('pause', button);
  v.addEventListener('timeupdate', clayRail); v.addEventListener('seeked', clayRail); v.addEventListener('loadedmetadata', clayRail);
  el.seek.addEventListener('input', () => {
    if (state.mode !== 'clay' || !v.duration) return;
    v.currentTime = Math.min(v.duration - 0.02, el.seek.value / 1000 * CLAY[state.clip].frames / FPS);
  });
  button();
}

function begin() {
  if (state.started) return;
  state.started = true;
  fetchFrame(state.frame).then(() => root.classList.add('has-view'));
  if (state.mode === 'film' && state.detail) place(state.frame, DETAILS[state.detail].at, false);
}

wire();
setSplit(state.split);
for (const f of el.frames) f.classList.toggle('on', +f.dataset.frame === state.frame);
if (state.mode === 'clay') showClay(state.clip);
else { describe(); if (state.detail) { el.tip.hidden = true; place(state.frame, DETAILS[state.detail].at, false); } }
new IntersectionObserver(([e]) => {
  state.seen = e.isIntersecting;
  if (e.isIntersecting) begin();
  sync();
  if (!e.isIntersecting) stopSweep();
}, { rootMargin: '300px 0px' }).observe(el.stage);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopSweep();
  sync();
});
reduce.addEventListener('change', stopSweep);
new MutationObserver(() => {
  if (root.classList.contains('is-beside')) stopSweep();
}).observe(root, { attributes: true, attributeFilter: ['class'] });
