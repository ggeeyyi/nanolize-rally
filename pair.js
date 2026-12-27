// "Look closer", beside GPT-Ada: one moment of the Rainy film next to the reference at the same elapsed time, each
// film's render over its own mesh pass, and a view that flies all four pictures to the same part.
// The moving previews share a 1920 x 1080 grid. The detail windows use the original 1080p and 4K sources.
// The chapter has two stages, the film on its own (look.js) and this one; this file also switches between them.
import { detailLayer } from './detail.js?v=1';

const root = document.getElementById('details'), rig = root.querySelector('.duo');
const $ = s => root.querySelector(s);
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const query = new URLSearchParams(location.search);
const FPS = 24, FLIGHT = 850;
const MEDIA = 'media/pair/', V = '?v=1';

// A pair is two windows of the same width, one on each film's 1920 x 1080 picture: `ada` and `ours` are the left
// and top of each. The films are two models of one shot, so the same part does not stand at the same pixel.
// Every number in the texts is a constant of the film's source (NVlabs/nanolize, branch code2video-rally).
const PAIRS = {
  hands: { frame: 306, wide: 420, ada: [545, 665], ours: [540, 700], name: 'the hands', title: 'The hands',
    text: 'Ours: each glove is one skin, remeshed at 1.2 mm and tied to fifteen finger bones, with a knit 0.11 mm deep.' },
  display: { frame: 306, wide: 360, ada: [476, 550], ours: [456, 540], name: 'the display', title: 'The display',
    text: 'Ours: a display of 96 × 56 mm under ten shift lamps, in a rim 350 mm across that is meshed 192 by 32. Both displays read fifth gear.' },
  switches: { frame: 306, wide: 420, ada: [840, 836], ours: [830, 762], name: 'the switch panel', title: 'The switch panel',
    text: 'Ours: a plate of 200 × 160 mm with ten toggles between twenty wire guard hoops, six lamps and eight breakers. SPARE and TRIP 2 are handwritten on tape.' },
  road: { frame: 306, wide: 640, ada: [1118, 200], ours: [1084, 192], name: 'the road ahead', title: 'The road ahead',
    text: 'Ours: the water is a clear coat over the tarmac with an index of 1.33, the cracks are in the mesh as well, and the mist is 94 layers of air.' },
  water: { frame: 152, wide: 640, ada: [1021, 386], ours: [964, 341], name: 'standing water', title: 'Standing water',
    text: 'Ours: where water stands its roughness is 0.05 to 0.12, smooth enough to carry the sky and the trunks upside down.' },
};
const WHOLE = 'Our frame and the GPT-Ada picture at the same elapsed time, each over its own mesh pass.';
// the four pictures of a frame, in the order of the cells: reference, ours, and under them the two mesh passes
const KINDS = ['a', 'n', 'am', 'nm'];
const detail = detailLayer(['a', 'f', 'am', 'm']);

const el = {
  stage: $('.pair-stage'), imgs: [...root.querySelectorAll('.pair-cell img')], lead: $('.pair-lead'), name: $('.pair-name'),
  title: $('#pair-title'), text: $('#pair-text'), n: $('#pair-n'), clock: $('#pair-seconds'),
  modes: [...root.querySelectorAll('[data-mode]')],
};
const first = query.get('pair');
const state = {
  pair: Object.hasOwn(PAIRS, first) ? first : first === 'whole' || first === '152' ? null : 'hands', last: Object.hasOwn(PAIRS, first) ? first : 'hands',
  frame: Object.hasOwn(PAIRS, first) ? PAIRS[first].frame : first === '152' ? 152 : 306, shown: 0, started: false, busy: 0,
};

/** Put the four pictures so that the pair's windows fill their cells (or the whole frames do). */
function place(glide) {
  const p = PAIRS[state.pair];
  const animate = glide && !reduce.matches;
  detail(p ? 'pair-' + state.pair : null, el.imgs.map(im => im.parentElement), animate ? FLIGHT : 0);
  el.imgs.forEach((im, i) => {
    const at = p ? (i % 2 ? p.ours : p.ada) : null, z = p ? 1920 / p.wide : 1;
    im.style.transition = animate ? '' : 'none';
    im.style.transform = at ? `translate(${(-at[0] / 1920 * z * 100).toFixed(4)}%, ${(-at[1] / 1080 * z * 100).toFixed(4)}%) scale(${z.toFixed(4)})` : 'none';
  });
}

/** Fetch the four pictures of a frame; resolves when they can be drawn. */
const ready = {};
function fetchFrame(id) {
  ready[id] ||= Promise.all(KINDS.map(k => {
    const im = new Image();
    im.decoding = 'async'; im.src = `${MEDIA}${k}${id}.webp${V}`;
    return im.decode().then(() => im.src);
  }));
  return ready[id];
}

function show(pair) {
  const p = PAIRS[pair], id = p ? p.frame : state.frame;
  state.pair = p ? pair : null; state.frame = id;
  if (p) state.last = pair;
  describe();
  const mine = ++state.busy;
  if (state.shown === id) { place(true); return; }
  fetchFrame(id).then(srcs => {
    if (mine !== state.busy) return;
    el.imgs.forEach((im, i) => { im.src = srcs[i]; });
    state.shown = id;
    place(false);
    rig.classList.add('has-view'); rig.classList.remove('no-view');
  }).catch(() => { if (mine === state.busy && !state.shown) rig.classList.add('no-view'); });
}

function describe() {
  const p = PAIRS[state.pair], t = (state.frame - 1) / FPS;
  rig.classList.toggle('is-close', !!p);
  el.lead.textContent = `${t.toFixed(2)} s in,`;
  el.name.textContent = p ? p.name : 'both whole frames';
  el.title.firstChild.data = (p ? p.title : 'The whole frame') + ' ';
  el.title.querySelector('span').textContent = `frame ${state.frame}`;
  el.text.textContent = p ? p.text : WHOLE;
  el.n.textContent = state.frame;
  el.clock.textContent = t.toFixed(2).padStart(5, '0');
  for (const b of root.querySelectorAll('[data-pair]')) b.setAttribute('aria-pressed', String(b.dataset.pair === state.pair));
  for (const b of root.querySelectorAll('[data-pzoom]')) b.setAttribute('aria-pressed', String((b.dataset.pzoom === 'close') === !!p));
}

root.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b || !root.contains(b)) return;
  if (b.dataset.pair) show(b.dataset.pair);
  else if (b.dataset.pzoom) show(b.dataset.pzoom === 'close' ? state.last : null);
  else return;
  // a choice made beside the stage brings the stage back into view
  const r = el.stage.getBoundingClientRect();
  if (r.top < -1 || r.bottom > innerHeight + 1) el.stage.scrollIntoView({ block: 'nearest', behavior: reduce.matches ? 'auto' : 'smooth' });
});
el.stage.addEventListener('keydown', e => { if (e.key === 'Escape' && state.pair) show(null); });

// ---------------------------------------------------------------- the chapter's two stages
// "#beside" is the old address of this comparison, and the first screen links to it: it opens the chapter with
// GPT-Ada beside the film. "#details" opens it with the film on its own.
function setMode(beside) {
  root.classList.toggle('is-beside', beside);
  for (const b of el.modes) b.setAttribute('aria-pressed', String((b.dataset.mode === 'beside') === beside));
}
for (const b of el.modes) b.addEventListener('click', () => setMode(b.dataset.mode === 'beside'));
document.addEventListener('click', e => {
  const a = e.target.closest?.('a[href="#beside"],a[href="#details"]');
  if (a) setMode(a.hash === '#beside');
});
addEventListener('hashchange', () => { if (location.hash === '#beside') setMode(true); else if (location.hash === '#details') setMode(false); });
setMode(location.hash === '#beside' || (query.has('pair') && !query.has('look')));

describe();
new IntersectionObserver(([e], io) => {
  if (!e.isIntersecting || state.started) return;
  state.started = true; io.disconnect();
  show(state.pair);
}, { rootMargin: '300px 0px' }).observe(el.stage);
