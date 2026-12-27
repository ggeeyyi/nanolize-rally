// Twenty records per exposure. The endpoint at t=40 belongs to no subsequent frame.
import {zh, onLang} from './i18n.js?v=3';

const t = (cn, en) => (zh() ? cn : en);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const FPS = 24,
  HZ = 480,
  COUNT = HZ / FPS;
export function mountSamples({root, video, frame, jump, rain, slow, showRain}) {
  const $ = (id) => root.querySelector('#' + id);
  const meter = $('sample-meter'),
    trace = $('sample-trace');
  meter.innerHTML = `<p class="sample-caption"></p>
    <div id="diagram"><svg viewBox="0 0 170 262" fill="none" stroke="#22352f" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.55" aria-hidden="true">
<defs>
 <linearGradient id="metal"><stop stop-color="#c1d1c9"/><stop offset=".46" stop-color="white"/><stop offset="1" stop-color="#9bada8"/></linearGradient>
 <linearGradient id="rim"><stop stop-color="white"/><stop offset="1" stop-color="#dbe3df"/></linearGradient>
 <pattern id="stripe" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(43)"><path d="M0 0V5" stroke="#657d70" stroke-width="1.5"/></pattern>
 <g id="stud"><circle cx="0" cy="-13" r="2.5" fill="#fff" stroke-width="1.15"/></g>
 <g id="spoke"><path d="M-3 -18L-5 -33L4 -33L3 -18Z" fill="#fcfffc" stroke-width="1.1"/></g>
 <g id="tread"><path d="M-5 -47L-1 -51M3 -48L6 -51" stroke="#8ca098" stroke-width="1.4"/></g>
</defs>
<g stroke="#98aba4" stroke-width=".95" stroke-dasharray="3 4"><path d="M83 4V248M21 188H155M18 171H148M16 222H147"/></g>
<path d="M34 12H132L120 21H47Z" fill="url(#stripe)"/><rect x="60" y="21" width="46" height="7" rx="2" fill="url(#metal)"/><path d="M69 28H97L92 36H74Z" fill="#e2eae6"/><rect x="79" y="36" width="8" height="73" rx="2" fill="url(#metal)"/>
<g id="damper"><rect x="73" y="82" width="20" height="65" rx="3" fill="url(#metal)"/><path d="M73 95H93M73 99H93M73 119H93M73 123H93" stroke-width="1"/><rect x="56" y="109" width="54" height="6" rx="2" fill="#e3ebe7"/><path d="M72 136L66 163H100L94 136Z" fill="#fff"/></g>
<path id="springShadow" stroke="#365500" stroke-width="4.25"/><path id="spring" stroke="#90ca25" stroke-width="2.6"/>
<g id="wheel" transform="translate(83 186)"><circle r="52" fill="#24342f"/><circle r="45" stroke="#5f746d"/><circle r="40" fill="url(#rim)" stroke="#fff" stroke-width="2"/><circle r="34" stroke-width="1.1" fill="#adc0b7"/><g id="parts"></g><circle r="18" fill="#e7eeeb"/><g id="screws"></g><circle r="7" fill="#667d73"/><circle r="4" fill="white"/><path d="M57 0H72M57 -19H72M57 19H72M64 -18V18M61 -14L64 -19L67 -14M61 14L64 19L67 14" stroke="#5e9100" stroke-width="1.4"/></g>
</svg>
<div class="metrics">
<div><span class="mini" data-cn="左前悬架行程" data-en="Front-left travel"></span><span class="value"><b id="suspension"></b><small>mm</small></span></div>
<div><span class="mini" data-cn="座椅垂向加速度" data-en="Seat acceleration"></span><span class="value"><b id="seat"></b><small>g</small></span></div>
<div><span class="mini" data-cn="相机支架转角" data-en="Camera mount"></span><span class="value"><b id="cam"></b><small>°</small></span></div>
</div></div><span id="schema" data-cn="悬架示意图，位移已放大。读数来自影片记录。" data-en="Travel exaggerated for clarity. Values from the film."></span>
    <div class="sample-nav">
      <button id="sample-ford" type="button"></button>
      <a id="sample-link" href="#physics"></a>
    </div>`;
  trace.innerHTML = `<div class="sample-top">
    <b data-cn="左前悬架行程 · mm" data-en="Front-left travel · mm"></b>
    <span id="read"></span>
  </div>
  <svg id="plot" tabindex="0" role="slider" aria-valuemin="1" aria-valuemax="20" aria-orientation="horizontal"></svg>
  <div class="sample-tools">
    <div class="step-group"><button id="prev-frame" type="button">←</button>
    <span id="sample-frame"></span><button id="next-frame" type="button">→</button></div>
    <button type="button" id="pin"></button>
    <button type="button" id="sample-slow"></button>
  </div>
  <div class="sample-note"></div>`;
  const plot = $('plot'),
    pin = $('pin');
  let ch,
    active = false,
    n = frame(),
    k = 0,
    lock = false,
    rainShown = null,
    width = 0;
  const left = 31;
  for (const [root, part, count] of [
    ['parts', 'tread', 34],
    ['parts', 'spoke', 10],
    ['screws', 'stud', 5],
  ]) {
    for (let i = 0; i < count; i++) {
      const u = document.createElementNS('http://www.w3.org/2000/svg', 'use');
      u.setAttribute('href', '#' + part);
      u.setAttribute('transform', 'rotate(' + (i * 360) / count + ')');
      $(root).append(u);
    }
  }
  function shape(mm) {
    const dy = -0.48 * mm;
    $('wheel').setAttribute('transform', 'translate(83 ' + (186 + dy) + ')');
    $('damper').setAttribute('transform', 'translate(0 ' + dy + ')');
    const step = (72 + dy) / 5;
    let d = 'M62 36';
    for (let i = 0; i < 5; i++) {
      let y = 36 + i * step;
      d +=
        ' C62 ' +
        (y + step * 0.35) +
        ' 104 ' +
        (y + step * 0.34) +
        ' 104 ' +
        (y + step * 0.56) +
        ' S62 ' +
        (y + step * 0.78) +
        ' 62 ' +
        (y + step);
    }
    for (const name of ['springShadow', 'spring']) $(name).setAttribute('d', d);
  }
  function caption() {
    const wet = rain();
    if (rainShown === wet) return;
    rainShown = wet;
    meter.querySelector('p').innerHTML = wet
      ? t(
          '涉水时，左前轮激起水花，约 <strong>103 毫秒</strong>后泥水打上挡风玻璃。沿曲线滑动，查看一帧内悬架的变化。',
          'At the ford, muddy water hits the glass <strong>103 ms</strong> after the front-left tyre throws it up. Trace the suspension through a single frame.',
        )
      : t(
          '三种天气共用<strong>同一份行车记录</strong>。切换天气，观察同一时刻的路面和玻璃。',
          'All three skies share <strong>one vehicle record</strong>. Switch the weather to compare the road and glass at this instant.',
        );
  }
  function language() {
    for (const el of root.querySelectorAll('#sample-meter [data-cn], #sample-trace [data-cn]'))
      el.textContent = t(el.dataset.cn, el.dataset.en);
    $('prev-frame').setAttribute('aria-label', t('上一帧', 'Previous frame'));
    $('next-frame').setAttribute('aria-label', t('下一帧', 'Next frame'));
    plot.setAttribute('aria-label', t('选择帧内采样点', 'Choose a sample in this frame'));
    $('sample-ford').textContent = t('查看溅水 · 第 586 帧', 'Splash · frame 586');
    $('sample-link').textContent = t('在底盘上查看 ↘', 'View on chassis ↘');
    $('sample-slow').textContent = t('慢放 0.1×', 'Slow play 0.1×');
    trace.querySelector('.sample-note').textContent = t(
      '沿曲线滑动查看，点按固定。方向键逐点移动，Esc 取消固定。',
      'Trace the curve. Tap to pin, use arrow keys to step, or press Esc to release.',
    );
    rainShown = null;
    draw();
  }
  function draw() {
    if (!active) return;
    caption();
    $('sample-frame').textContent = t('第 ' + n + ' 帧', 'Frame ' + n);
    $('prev-frame').disabled = n === 1;
    $('next-frame').disabled = n === 960;
    if (!ch) {
      $('read').textContent = ch === null ? t('记录不可用', 'Records unavailable') : t('正在读取记录…', 'Loading records…');
      return;
    }
    const start = (n - 1) * COUNT,
      index = start + k;
    const row = Array.from(ch.suFL.subarray(start, start + COUNT), (v) => v * 1000);
    const mm = row[k];
    $('suspension').textContent = mm.toFixed(1);
    $('seat').textContent = (ch.accZ[index] / 9.81).toFixed(2);
    $('cam').textContent = ((ch.mnt1[index] * 180) / Math.PI).toFixed(2);
    $('read').textContent = String(k + 1).padStart(2, '0') + ' / 20  ·  ' + ((k * 1000) / HZ).toFixed(2) + ' ms';
    shape(mm);
    plot.setAttribute('aria-valuenow', k + 1);
    plot.setAttribute('aria-valuetext', t('采样点 ' + (k + 1) + '，', 'Sample ' + (k + 1) + ', ') + mm.toFixed(1) + ' mm');
    pin.textContent = lock ? t('取消固定', 'Unpin') : t('固定采样点', 'Pin sample');
    pin.setAttribute('aria-pressed', String(lock));
    const wide = plot.clientWidth,
      H = plot.clientHeight,
      sm = wide < 600;
    width = wide - left - (sm ? 11 : 24);
    const X = (i) => left + (i * width) / 20,
      Y = (n) => H - 24 - ((n + 40) * (H - 47)) / 112;
    const line = (x, y, u, v, c, d = '') =>
      '<path d="M' + x + ' ' + y + 'L' + u + ' ' + v + '" stroke="' + c + '" ' + d + '/>';
    const label = (x, y, s, anchor = 'start', color = '#4f5f59') =>
      '<text x="' +
      x +
      '" y="' +
      y +
      '" text-anchor="' +
      anchor +
      '" font-family="var(--mono)" font-size="' +
      (sm ? 10 : 11.5) +
      '" fill="' +
      color +
      '">' +
      s +
      '</text>';
    let g = '';
    for (const v of [-40, -20, 0, 20, 40, 60])
      g += line(left, Y(v), X(20), Y(v), v === 0 ? '#9cb1a8' : '#d9e2dc') + label(left - 7, Y(v) + 3, v, 'end');
    for (const i of [0, 5, 10, 15, 20])
      g +=
        line(X(i), 18, X(i), H - 22, '#ccdbd3', 'stroke-dasharray="2 3"') +
        label(
          X(i),
          H - 4,
          i === 20 ? '41.67 ms' : +((i * 1000) / 480).toFixed(2),
          i === 20 ? 'end' : i === 0 ? 'start' : 'middle',
        );
    const d = row.map((r, i) => (i === 0 ? 'M' : 'L') + X(i) + ' ' + Y(r)).join(' ');
    g += '<path d="' + d + '" fill="none" stroke="#658478" stroke-width="1.8" stroke-linejoin="round"/>';
    if (rainShown) {
      const evt = {
        584: [24.3058, t('左前轮溅水', 'Wheel splash')],
        586: [24.40863, t('泥水触及玻璃', 'Water hits glass')],
        594: [24.7086, t('第二股水', 'Second splash')],
      }[n];
      if (evt) {
        const xx = X((evt[0] - (n - 1) / 24) * 480),
          anchor = xx > wide * 0.6 ? 'end' : 'start';
        g +=
          line(xx, 17, xx, H - 22, '#a16220', 'stroke-dasharray="3 3"') +
          label(xx + (anchor === 'end' ? -3 : 3), 12, evt[1], anchor, '#945514');
      }
    }
    g += line(X(k), 18, X(k), H - 22, '#6ea301', 'stroke-width="1.4"');
    row.forEach((r, i) => {
      g +=
        '<circle cx="' +
        X(i) +
        '" cy="' +
        Y(r) +
        '" r="' +
        (i === k ? 6.6 : sm ? 3.4 : 4.3) +
        '" fill="' +
        (i === k ? '#76b900' : '#fff') +
        '" stroke="' +
        (i === k ? '#406b00' : '#41594e') +
        '" stroke-width="' +
        (i === k ? 2 : 1.5) +
        '"/>';
    });
    plot.innerHTML = g;
  }

  function inspect(on, splash = false) {
    if (active === on && !splash) return;
    active = on;
    root.classList.toggle('is-inspecting', on);
    meter.hidden = trace.hidden = !on;
    for (const id of ['show-samples', 'show-weather'])
      $(id).setAttribute('aria-pressed', String((id === 'show-samples') === on));
    if (on) {
      lock = false;
      n = splash ? 586 : frame();
      k = n === 586 ? 16 : 0;
      if (splash) showRain();
      jump(n);
      draw();
    } else slow(false);
  }
  function select(i, pinIt = false) {
    if (!active || !ch) return;
    if (!video.paused) jump(n);
    k = clamp(i, 0, COUNT - 1);
    lock = pinIt;
    draw();
  }
  function step(dir) {
    lock = false;
    jump(clamp(n + dir, 1, 960));
  }
  function fromPointer(e) {
    const x = e.clientX - plot.getBoundingClientRect().left;
    return Math.round(((x - left) * COUNT) / Math.max(1, width));
  }
  let drag = null;
  plot.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    drag = e.pointerId;
    plot.setPointerCapture(drag);
    select(fromPointer(e), true);
  });
  plot.addEventListener('pointermove', (e) => {
    if (e.pointerId === drag) select(fromPointer(e), true);
    else if (!lock && e.pointerType === 'mouse' && video.paused) select(fromPointer(e));
  });
  plot.addEventListener('lostpointercapture', () => {
    drag = null;
  });
  plot.addEventListener('keydown', (e) => {
    const at = {ArrowLeft: k - 1, ArrowRight: k + 1, ArrowDown: k - 1, ArrowUp: k + 1, Home: 0, End: 19};
    if (Object.hasOwn(at, e.key)) select(at[e.key], true);
    else if (e.key === 'Enter' || e.key === ' ') select(k, !lock);
    else if (e.key === 'Escape') select(k, false);
    else return;
    e.preventDefault();
  });
  pin.onclick = () => select(k, !lock);
  $('prev-frame').onclick = () => step(-1);
  $('next-frame').onclick = () => step(1);
  $('sample-ford').onclick = () => inspect(true, true);
  $('sample-slow').onclick = () => {
    lock = false;
    slow(true);
  };
  $('sample-link').onclick = () => {
    jump(n);
    window.dispatchEvent(new CustomEvent('rally:seek', {detail: {t: ((n - 1) * COUNT + k) / HZ}}));
  };
  $('show-samples').onclick = () => {
    if (!active) inspect(true, !video.paused && !video.ended);
  };
  $('show-weather').onclick = () => {
    inspect(false);
    if (location.hash === '#samples') history.replaceState(history.state, '', '#weather');
  };
  const followHash = () => {
    if (location.hash === '#samples') inspect(true, !new URLSearchParams(location.search).has('frame'));
    if (location.hash === '#weather') inspect(false);
  };
  window.addEventListener('hashchange', followHash);
  // The video presents just 2.4 pictures per second in slow motion. Read
  // the media clock in between those pictures to show the other samples.
  let raf = 0;
  function followSample() {
    raf = 0;
    if (!active || video.paused || video.ended || document.hidden || video.playbackRate > 0.25) return;
    const next = clamp(Math.floor(video.currentTime * HZ) - (n - 1) * COUNT, 0, COUNT - 1);
    if (k !== next && !video.seeking && !lock) {
      k = next;
      draw();
    }
    raf = requestAnimationFrame(followSample);
  }
  function restart() {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(followSample);
  }
  video.addEventListener('play', () => {
    if (active) {
      lock = false;
      draw();
      restart();
    }
  });
  video.addEventListener('ratechange', restart);
  document.addEventListener('visibilitychange', restart);
  new ResizeObserver(draw).observe(plot);
  onLang(language);
  language();
  return {
    followHash,
    data(values) {
      ch = values;
      draw();
    },
    cut() {
      if (active && rainShown !== rain()) draw();
    },
    frame(f) {
      if (!active) return;
      if (n !== f) {
        lock = false;
        n = f;
      }
      if (!video.paused) k = clamp(Math.floor(video.currentTime * HZ) - (n - 1) * COUNT, 0, COUNT - 1);
      draw();
    },
  };
}
