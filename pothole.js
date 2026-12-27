// A centre-line cut through one test pothole from roads.js, at two sampling rates.
// Both sets share a clock: the centre is halfway between frames, or exactly ten 480 Hz steps.
import {zh, onLang} from './i18n.js?v=3';

const host = document.getElementById('pothole-study');
host.innerHTML = [
  '<section id="pothole" aria-labelledby="roadtitle">',
  '<div class="dip-head"><h3 id="roadtitle"></h3>',
  '<div class="dip-speed"><label for="velocity"><span></span><output id="reading" for="velocity"></output></label>',
  '<input id="velocity" type="range" class="slider" min="40" max="125" value="100" step="1" aria-describedby="dip-link"></div></div>',
  '<p id="roadnote"></p>',
  ...[24,480].map(rate => '<div class="dip-row"><div><b>' + rate + ' Hz</b><span id="count' + rate + '"></span></div>' +
    '<svg id="draw' + rate + '" aria-hidden="true" focusable="false"></svg></div>'),
  '<p class="dip-caption"><span id="dip-detail"></span> <span id="dip-link"></span></p></section>',
].join('');
const $ = id => host.querySelector('#' + id);
const speed = $('velocity'), span = 2.76, half = .48;
let linked = false, independent = 100;
const t = (cn, en) => zh() ? cn : en;

function chart(rate, velocity) {
  const svg = $('draw' + rate), width = svg.clientWidth, H = svg.clientHeight;
  if (!width || !H) return;
  const spacing = velocity / 3.6 / rate;
  const X = x => width * (.5 + x / span);
  const Y = x => 10 + (Math.abs(x) >= half ? 0 : .5 + .5 * Math.cos(x / half * Math.PI)) * (H - 19);
  // The profile and dimension marks are static even as the samples move.
  const shape = width + 'x' + H;
  if (shape !== svg.dataset.size) {
    svg.dataset.size = shape;
    let d = 'M0 10';
    for (let i = 0; i <= 100; i++) {
      const x = (i / 50 - 1) * half;
      d += 'L' + X(x).toFixed(2) + ' ' + Y(x).toFixed(2);
    }
    d += 'L' + width + ' 10';
    svg.innerHTML = '<path d="' + d + 'V' + H + 'H0Z" fill="#d1dfd951"/>' +
      '<path d="' + d + '" fill="none" stroke="#53645e" stroke-width="1.35"/>' +
      '<path d="M' + X(-half) + ' 0V' + H + 'M' + X(half) + ' 0V' + H + '" stroke="#83978f" stroke-dasharray="3 3"/>' +
      '<g></g>';
  }
  let count = 0, dots = '';
  const offset = rate === 24 ? .5 : 0, max = Math.ceil(span / (2 * spacing));
  const r = rate === 24 ? 4.6 : Math.min(3.15, width * spacing * .39 / span);
  for (let j = -max; j <= max; j++) {
    const x = (j + offset) * spacing;
    if (Math.abs(x) >= span / 2) continue;
    const inside = Math.abs(x) < half;
    if (inside) count++;
    dots += '<circle cx="' + X(x).toFixed(2) + '" cy="' + Y(x).toFixed(2) + '" r="' + r.toFixed(2) +
      '" stroke="' + (inside ? '#426805' : '#556562') + '" fill="' + (inside ? '#87c500' : '#fff') +
      '" stroke-width="' + (rate === 24 ? 1.6 : Math.min(.95, r * .5)).toFixed(2) + '"/>';
  }
  svg.lastElementChild.innerHTML = dots;
  const cm = (spacing * 100).toFixed(1);
  $('count' + rate).textContent = t('间距 ' + cm + ' 厘米  ·  坑内 ' + count + ' 点',
    cm + ' cm apart  ·  ' + count + ' in the dip');
}

function describe() {
  $('roadtitle').innerHTML = t('两帧之间的<em>一个坑</em>', 'A <em>pothole</em> between frames');
  host.querySelector('label span').textContent = t('试验车速', 'Test speed');
  $('dip-detail').textContent = t('坑中心恰好位于两个画面时刻之间。示意图放大了深度，省略了路面噪声。',
    'The dip is centred halfway between frames. Depth is exaggerated and road noise is omitted.');
  $('dip-link').textContent = linked ? t('车速与上方坑洼路面同步，仿真仍以完整频率运行。',
    'Speed is linked to the pothole test above. The simulation still runs at full rate.')
    : t('这里的车速只影响示意图。', 'This speed only changes the diagram.');
  host.classList.toggle('dip-linked', linked);
}
function draw() {
  const v = speed.valueAsNumber, step = (v / 3.6 / 24).toFixed(2);
  speed.style.setProperty('--fill', (v - 40) / 85 * 100 + '%');
  $('reading').textContent = v + ' km/h';
  speed.setAttribute('aria-valuetext', t('每小时 ' + v + ' 公里', v + ' km/h'));
  $('roadnote').innerHTML = t('这个坑长 <strong>96 厘米</strong>，深 7 厘米。每帧行进 ' + step + ' 米时，有多少个绿色采样点落在坑里？',
    'At ' + step + ' m per frame, can you spot a dip <strong>96 cm long</strong> and 7 cm deep?');
  chart(24, v); chart(480, v);
}
speed.addEventListener('input', () => {
  draw();
  if (linked) window.dispatchEvent(new CustomEvent('rally:test-speed', {detail: {kmh: speed.valueAsNumber}}));
  else independent = speed.valueAsNumber;
});
window.addEventListener('rally:ride', ({detail}) => {
  const active = detail.road === 'potholes', v = active ? Math.round(detail.kmh) : independent;
  if (linked === active && (!active || speed.valueAsNumber === v)) return;
  linked = active; speed.value = v; describe(); draw();
});
onLang(() => { describe(); draw(); });
new ResizeObserver(draw).observe($('draw24'));
describe(); draw();
