// A schematic, independent of the film clock and of the lab's particle state.
import { zh, onLang } from './i18n.js?v=3';
import { Pane, GLASS, RAKE, G } from './pane.js?v=1';

const root = document.getElementById('drop-study');
if (root) mount(root);

function mount(root) {
  const $ = selector => root.querySelector(selector);
  const text = (en, cn) => zh() ? cn : en;
  const speed = document.getElementById('rain-speed');
  const wipers = [...document.querySelectorAll('#rain [data-wiper]')];
  const query = new URLSearchParams(location.search);
  let kmh = Math.min(125, Math.max(0, +(query.get('rkmh') ?? speed.value)));
  let wiper = wipers.find(b => b.getAttribute('aria-pressed') === 'true')?.dataset.wiper ||
    query.get('wiper') || 'film';

  // A pair of equal footprints. Use the pane's spherical-cap volume and static release test.
  const pane = new Pane({ W: .05, H: .05, cap: 4, tracks: 4 });
  const radius = pane.radius(2 * pane.volume(.0009));
  const diameter = (2000 * radius).toFixed(1);
  function runs() {
    const air = kmh / 3.6 * Math.cos(RAKE);
    return pane.airK(radius) * air * air - G * Math.sin(RAKE) > pane.cRet / (radius * radius);
  }

  const bead = (x, y, r) => `<use href="#ds-bead" transform="translate(${x} ${y}) scale(${r / 20})"/>`;
  const specks = [
    [13,29,3.5],[19,72,6],[26,48,8],[35,21,4.5],[33,63,2],[42,81,4],[47,46,3],[54,29,7],
    [57,66,9],[69,40,4],[77,15,3],[85,55,11],[72,83,4],[92,22,6],[99,78,5],[110,38,4],
    [117,65,7],[126,20,3],[132,39,7],[130,82,3],[134,54,2],[81,32,2],[110,13,1.8]
  ].map(args => bead(...args)).join('');
  const defs = `<svg class="ds-defs" aria-hidden="true"><defs>
    <radialGradient id="ds-water" cx=".37" cy=".28" r=".74">
      <stop stop-color="#fbffff"/><stop offset=".48" stop-color="#d9eeef" stop-opacity=".84"/>
      <stop offset=".77" stop-color="#a0c9ce"/><stop offset=".92" stop-color="#e1f3f2"/>
      <stop offset="1" stop-color="#75a4ad"/>
    </radialGradient>
    <linearGradient id="ds-tint" x2="0" y2="1">
      <stop stop-color="#effafa"/><stop offset=".69" stop-color="#badbde"/><stop offset="1" stop-color="#7dadb7"/>
    </linearGradient>
    <linearGradient id="ds-film">
      <stop stop-color="#c5e5e6" stop-opacity="0"/><stop offset="1" stop-color="#95c9cf" stop-opacity=".6"/>
    </linearGradient>
    <pattern id="ds-hatch" width="6" height="6" patternUnits="userSpaceOnUse">
      <path d="M0 6 6 0" stroke="#809a98" stroke-width=".7"/>
    </pattern>
    <g id="ds-bead">
      <circle cy="1.8" r="20.4" fill="#24545b" fill-opacity=".10"/>
      <circle r="20" fill="url(#ds-water)" stroke="#38555b" stroke-width="1.35"/>
      <path d="M-14 -6Q-11 -14 -3 -15" stroke="#fff" stroke-width="3.7" stroke-linecap="round" fill="none"/>
      <path d="M3 16Q14 13 16 3" stroke="#649198" stroke-width="1.1" stroke-linecap="round" fill="none"/>
    </g>
    <g id="ds-glass">
      <path d="M10 75H138V81H10Z" fill="url(#ds-hatch)"/>
      <path d="M9 75H139" stroke="#25393a" stroke-width="1.6"/>
      <path d="M10 81H138" stroke="#93a6a4" stroke-width=".8"/>
    </g>
    <g id="ds-cap" transform="translate(-74 -75)">
      <path d="M36 75A41.93 41.93 0 0 1 112 75Z" fill="url(#ds-tint)" stroke="#34565d" stroke-width="1.35"/>
      <path d="M53 62Q62 54 77 55" stroke="white" stroke-width="3.1" fill="none" stroke-linecap="round"/>
      <path d="M49 72H102" stroke="#dff6f8" stroke-width="1.2"/>
    </g>
    <g id="ds-arrow" fill="none" stroke="#629805" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M0 0V22M-4.5 17L0 22 4.5 17"/>
    </g>
    <clipPath id="ds-wet"><path class="ds-wet-edge"/></clipPath>
  </defs></svg>`;
  const diagrams = [
    `<path d="M58 8V22 M72 4V17 M86 14V24" stroke="#769696" stroke-linecap="round" stroke-dasharray="4 3"/>
      <use href="#ds-arrow" transform="translate(111 29)"/>
      <g class="ds-fall">${bead(0,0,17)}</g>
      <use class="ds-splat" href="#ds-cap"/><use href="#ds-glass"/>`,
    `<use class="ds-rest" href="#ds-cap"/><use href="#ds-glass"/>
      <g class="ds-angle"><path d="M36 75L60 23" stroke="#537073" stroke-width="1.2" stroke-dasharray="3 2.5"/>
      <path d="M55 75A19 19 0 0 0 44 58" fill="none" stroke="#609600" stroke-width="2.2"/>
      <circle cx="36" cy="75" r="2.4" fill="#538100"/>
      <text x="66" y="36" font-size="18" fill="#2a4847" font-family="var(--mono)">${GLASS.contact}°</text></g>`,
    `<path d="M74 8V91" stroke="#94aaa8" stroke-dasharray="2 3"/>
      <path class="ds-trail" fill="url(#ds-tint)" stroke="#8eafb0" stroke-width="1"/>
      <g class="ds-pair">${bead(-22,7,16)}${bead(22,-7,16)}</g>
      <g class="ds-merged">${bead(0,0,20.16)}</g>
      <g class="ds-rise"><use href="#ds-arrow" transform="translate(123 58) rotate(180)"/></g>`,
    `<g transform="translate(0 1)">
      <g class="ds-blade">
        <rect x="-140" y="-12" width="140" height="131" fill="url(#ds-film)"/>
        <path d="M-82 26H-2M-40 31H-2M-107 55H-2M-69 58H-2M-32 78H-2" stroke="#7eb3bb" opacity=".8"/>
        <path d="M3 -13Q10 -4 7 7T11 25Q15 33 8 44T10 62Q13 72 8 82T9 116L2 116Z" fill="url(#ds-tint)" stroke="#62959a"/>
        <rect x="-4" y="-11" width="9" height="123" fill="#344446"/>
        <path d="M-1 -10V110" stroke="#9aa9a9" stroke-width="2"/>
        <rect x="-6" y="40" width="13" height="18" rx="2" fill="#637475" stroke="#2b3737"/>
        <circle cx=".5" cy="49" r="2.6" fill="#d1d9d8" stroke="#304043"/>
      </g>
      <g clip-path="url(#ds-wet)">${specks}</g>
      <use class="ds-sweep" href="#ds-arrow" transform="translate(16 46) rotate(-90)"/>
    </g>`
  ];
  root.innerHTML = defs + `<div class="ds-head"><span id="ds-title"></span>
    <button class="ds-transport" type="button"><svg viewBox="0 0 20 20" aria-hidden="true"><path/></svg></button>
    </div><div class="ds-stages" role="group" aria-labelledby="ds-title">
    ${diagrams.map((drawing,i) => `<button type="button" class="ds-stage" aria-describedby="ds-copy-${i}">
      <svg viewBox="0 0 148 98" aria-hidden="true">${drawing}</svg><span></span></button>`).join('')}
    </div><div class="ds-copy">${diagrams.map((_,i) => `<span id="ds-copy-${i}"></span>`).join('')}</div>`;

  const buttons = [...root.querySelectorAll('.ds-stage')];
  const notes = [...root.querySelectorAll('.ds-copy span')];
  const transport = $('.ds-transport');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = n => Math.min(1, Math.max(0, n));
  const ease = n => { const t = clamp(n); return t * t * (3 - 2 * t); };
  const transform = (selector, value) => $(selector).setAttribute('transform', value);
  const opacity = (selector, value) => $(selector).setAttribute('opacity', value);
  const resting = [.34, 1, .18, .47];

  // Each drawing keeps a legible pose when a different stage plays.
  function draw(i, t) {
    switch (i) {
      case 0: {
        const fall = clamp(t / .51), spread = clamp((t - .51) / .26);
        const h = 1 - .45 * ease(spread * 2);
        transform('.ds-fall', `translate(73 ${20 + 38 * fall ** 2 + 17 * (1 - h)}) scale(${1/h} ${h})`);
        opacity('.ds-fall', 1 - ease(spread * 2));
        const w = .48 + .52 * ease(spread * 1.8) + .2 * Math.sin(Math.PI * spread);
        const capH = 1.18 - .57 * ease(spread * 1.8) + .39 * ease((spread - .5) * 2);
        transform('.ds-splat', `translate(74 75) scale(${w} ${capH})`);
        opacity('.ds-splat', ease(spread * 2));
        break;
      }
      case 1: {
        const w = 1 + .2 * Math.exp(-6 * t) * Math.cos(13 * t);
        transform('.ds-rest', `translate(74 75) scale(${w} ${1 / w ** 2})`);
        opacity('.ds-angle', ease((t - .31) / .29));
        break;
      }
      case 2: {
        const join = ease((t - .25) / .24), up = runs() ? ease((t - .55) / .4) : 0;
        const y = 60 - up * 33, k = 1.2 - .92 * ease(t / .52);
        // Move centres together without shrinking the two contact areas.
        const pair = $('.ds-pair').children;
        for (const [j,side] of [-1,1].entries()) {
          pair[j].setAttribute('transform', `translate(${74 + side * 22 * k} ${60 - side * 7 * k}) scale(.8)`);
        }
        opacity('.ds-pair', 1 - join);
        opacity('.ds-merged', join);
        transform('.ds-merged', `translate(74 ${y}) scale(${1 + .28 * Math.sin(join * Math.PI)} 1)`);
        opacity('.ds-trail', up);
        $('.ds-trail').setAttribute('d', `M63 ${y+10}Q75 ${y+18} 73 82Q81 ${y+18} 85 ${y+10}Z`);
        opacity('.ds-rise', runs() ? 1 : 0);
        break;
      }
      case 3: {
        const parked = wiper === 'off';
        const u = parked ? 0 : ease(t);
        const x = -22 + u * 194;
        const sweep = `translate(${x} 0) skewX(-13)`;
        transform('.ds-blade', sweep);
        $('.ds-wet-edge').setAttribute('d', `M${x+7} 0H220V100H${x-16.1}Z`);
        opacity('.ds-sweep', parked ? 0 : ease(u * 5) * (1 - ease((u - .86) * 8)));
        opacity('.ds-blade', parked ? 0 : 1 - .55 * ease((u - .82) / .18));
        break;
      }
    }
  }

  let current = 0, elapsed = 0, frame = 0, timer = 0, last = 0, inView = false;
  let playing = !reduced.matches && query.get('rplay') !== '0';
  let single = false, ended = false;
  const stepMs = 3100;
  function updateTransport() {
    const label = playing ? text('Pause the diagram', '暂停示意动画') :
      ended ? text('Replay all four steps', '重播四个步骤') : text('Play the diagram', '播放示意动画');
    transport.title = label;
    transport.setAttribute('aria-label', label);
    $('.ds-transport path').setAttribute('d', playing ? 'M5 4H8.5V16H5ZM11.5 4H15V16H11.5Z' :
      ended ? 'M3 3V9H9L6.55 6.55A5 5 0 1 1 5 11H3A7 7 0 1 0 5.12 5.12Z' : 'M5 3L16 10L5 17Z');
  }
  function describe() {
    $('#ds-title').textContent = text('One drop, illustrated', '一滴雨的轨迹示意');
    const labels = zh() ? ['落下', '成珠', '汇流', '刮扫'] : ['Impact', 'Bead', 'Merge', 'Sweep'];
    buttons.forEach((b, i) => { b.querySelector('span').textContent = labels[i]; });
    notes[0].textContent = text('Seen from the side, a drop flattens as it hits the windscreen and spreads across the glass.',
      '雨滴撞上挡风玻璃，向四周铺开。从侧面看，水滴会短暂变扁。');
    notes[1].textContent = text(`Surface tension draws the water into a bead. Its edge meets the glass at ${GLASS.contact}°.`,
      `表面张力让水收拢成珠。在这块玻璃上，水珠边缘与玻璃的接触角是 ${GLASS.contact}°。`);
    notes[2].textContent = text(`Two 1.8 mm beads merge. At ${kmh} km/h, ${runs() ? 'air pushes the' : 'the'} ${diameter} mm bead ${runs() ? 'up the glass' : 'stays put'}.`,
      `两颗直径 1.8 毫米的水珠合成一颗直径 ${diameter} 毫米的水珠。当前车速为 ${kmh} 公里/小时，${runs() ? '气流会把它沿玻璃向上推' : '它仍停在原处'}。`);
    notes[3].textContent = wiper === 'off' ? text('The wiper is off. Turn it on to see how the blade clears the glass.',
      '雨刮已关闭。打开雨刮，就能看到刮片怎样带走水珠。') :
      text('The blade pushes a ridge of water ahead of it. A thin film lingers in its wake.',
        '刮片把水珠推到前缘，汇成一道水线。刮过的地方会短暂留下一层薄薄的水膜。');
    updateTransport();
  }
  function show(i) {
    current = i;
    elapsed = 0;
    buttons.forEach((b, index) => {
      b.setAttribute('aria-pressed', String(i === index));
      notes[index].setAttribute('aria-hidden', String(i !== index));
      draw(index, resting[index]);
    });
  }
  function tick(now) {
    frame = 0;
    if (last) elapsed += now - last;
    last = now;
    if (elapsed >= stepMs) {
      if (single || current === 3) {
        playing = false;
        ended = true;
        draw(current, resting[current]);
        updateTransport();
        return;
      }
      show(current + 1);
    }
    // The stroke rate changes, but the still illustration always shows the middle of the sweep.
    const duration = current === 3 && wiper === 'fast' ? 1125 : 2050;
    if (!reduced.matches) draw(current, clamp(elapsed / duration));
    // Keep the caption readable after a move, with no redraws during that hold.
    if (reduced.matches || elapsed >= duration) {
      timer = setTimeout(() => { frame = requestAnimationFrame(tick); }, stepMs - elapsed);
      return;
    }
    frame = requestAnimationFrame(tick);
  }
  function schedule() {
    if (frame) cancelAnimationFrame(frame);
    clearTimeout(timer);
    frame = last = 0;
    if (playing && inView && !document.hidden) frame = requestAnimationFrame(tick);
  }
  function step(index) {
    single = true;
    playing = !reduced.matches;
    ended = !playing;
    show(index);
    updateTransport();
    schedule();
  }
  buttons.forEach((b, i) => {
    b.addEventListener('click', () => step(i));
    b.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      event.preventDefault();
      const next = (i + (event.key === 'ArrowRight' ? 1 : 3)) % 4;
      buttons[next].focus();
      step(next);
    });
  });
  transport.addEventListener('click', () => {
    if (ended) { show(0); ended = single = false; }
    playing = !playing;
    updateTransport();
    schedule();
  });
  speed.addEventListener('input', () => {
    kmh = +speed.value;
    describe();
    if (current !== 2 || !playing) draw(2, resting[2]);
  });
  const wiperChanges = new MutationObserver(() => {
    wiper = wipers.find(b => b.getAttribute('aria-pressed') === 'true')?.dataset.wiper || wiper;
    describe();
    if (current !== 3 || !playing) draw(3, resting[3]);
  });
  wipers.forEach(b => wiperChanges.observe(b, { attributes: true, attributeFilter: ['aria-pressed'] }));
  document.addEventListener('visibilitychange', schedule);
  reduced.addEventListener('change', () => {
    if (!reduced.matches) return;
    playing = false;
    show(current);
    updateTransport();
    schedule();
  });
  onLang(describe);
  describe();
  show(0);
  new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting && entry.intersectionRatio >= .4;
    schedule();
  }, {threshold: [0, .4]}).observe(root);
}
