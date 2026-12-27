// The ride laboratory: the car's frame on a road, driven by the film's 480 Hz record or by the same model run
// live on a test road. One picture of the frame, one scope that follows a bump from the road to the lens.
import {Ride, CAR, G, RATE, SUB, telemetry} from './ride.js';
import {ROADS, RIPPLE, DS, table, height, meanAlong} from './roads.js?v=3';
import {tr, zh, onLang} from './i18n.js?v=3';

const root = document.getElementById('physics');
const $ = s => root.querySelector(s);
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const query = new URLSearchParams(location.search);
const WB = CAR.wheelbase, TR = CAR.track, R_TYRE = CAR.tyreR, WX = CAR.wheelX, WY = CAR.wheelY;
const WHEELS = ['FL', 'FR', 'RL', 'RR'];
const CAMERA_J = [-0.596, -0.19, 1.335];    // where the camera's arm clamps to the top bar of the main hoop

// ---- the record: the last seconds of the run, 480 rows a second ---------------------------------------------------
const FIELDS = ['t', 's', 'v', 'z', 'pitch', 'roll', 'u0', 'u1', 'u2', 'u3', 'q0', 'q1', 'q2', 'q3', 'accZ', 'hx', 'hy', 'hz', 'm0', 'm1', 'm2', 'road'];
const CAP = 4096;
const rec = {n: 0, t0: 0};
for (const f of FIELDS) rec[f] = new Float32Array(CAP);
const resetRecord = t => { rec.n = 0; rec.t0 = t; };
const latest = () => rec.t0 + (rec.n - 1) / RATE;
const row = () => rec.n++ % CAP;
function sample(t, out) {                       // the record at time t, between two rows
  const a = clamp((t - rec.t0) * RATE, Math.max(0, rec.n - CAP + 1), rec.n - 1);
  const i = Math.floor(a), f = a - i, p = i % CAP, q = Math.min(rec.n - 1, i + 1) % CAP;
  for (const k of FIELDS) out[k] = rec[k][p] + (rec[k][q] - rec[k][p]) * f;
  return out;
}
const KA = {}, KB = {}, NOW = {}, KEPT = {}, EDGE = {};
function kept(t, keys, out) {                   // the same run with `keys` poses a second and straight lines between
  const a = Math.floor(t * keys + 1e-6) / keys, f = (t - a) * keys;
  sample(a, KA); sample(a + 1 / keys, KB);
  for (const k of FIELDS) out[k] = KA[k] + (KB[k] - KA[k]) * f;
  return out;
}

// ---- state --------------------------------------------------------------------------------------------------------
const pick = (name, list, fallback) => list.includes(query.get(name)) ? query.get(name) : fallback;
// Start with the recorded run at its native rate. Deep links can still select any test road and view.
const state = {
  road: pick('road', Object.keys(ROADS), 'stage'), kmh: clamp(Math.round(+query.get('kmh')) || 0, 0, 125),
  keys: +pick('keys', ['24', '60', '120', '480'], '480'), rate: +pick('rate', ['1', '0.25', '0.05'], '1'),
  shake: query.get('shake') === '8' ? 8 : 1, view: pick('view', ['front', 'side', 'wheel', 'driver'], 'front'),
  playing: !reduce.matches && query.get('play') !== '0', t: +query.get('t') || 0, visible: false,
};
if (state.kmh && state.kmh < 40) state.kmh = 40;
if (!state.kmh) state.kmh = ROADS[state.road].kmh || 0;
let film = null, marks = [];                     // the film's channels and its events, once they are here
let ride = null, roadNow = null, sCar = 0, vCar = 25;
let stageRef = null, tracks = null;
const h4 = [0, 0, 0, 0], readout = {};

function startRoad() {
  if (state.road === 'stage') {
    if (!film) return;
    // Keep the requested instant exact, including on the very first frame of a seek.
    // Preload two seconds of history and the next pair of interpolation endpoints.
    state.t = clamp(state.t, 0, 40);
    const first = Math.max(0, Math.floor((state.t - SPAN - 1 / 24) * RATE));
    resetRecord(first / RATE);
    for (let i = first; i <= Math.min(film.n - 1, Math.ceil((state.t + 1 / 24) * RATE)); i++) pushStage(i / RATE);
    return;
  } else {
    roadNow = table(state.road);
    if (!state.kmh) state.kmh = ROADS[state.road].kmh;
    vCar = state.kmh / 3.6; sCar = 0;
    for (let i = 0; i < 4; i++) h4[i] = height(roadNow, sCar + WX[i], WY[i]);
    ride = new Ride(h4);
    for (let k = 0; k < 1.5 * RATE * SUB; k++) stepLab(1 / RATE / SUB);   // settle before the data begins, as the film's run does
    state.t = 0; resetRecord(0); pushLab();
  }
  advance(0.07);
}
function stepLab(dt) {
  sCar += vCar * dt;
  for (let i = 0; i < 4; i++) h4[i] = height(roadNow, sCar + WX[i], WY[i]);
  ride.step(dt, h4);
}
function pushLab() {
  const p = row(), o = ride.read(readout);
  rec.t[p] = latest(); rec.s[p] = sCar; rec.v[p] = vCar; rec.z[p] = o.z; rec.pitch[p] = o.pitch; rec.roll[p] = o.roll;
  for (let i = 0; i < 4; i++) { rec['u' + i][p] = o.wheel[i]; rec['q' + i][p] = o.susp[i]; }
  rec.accZ[p] = o.accZ; rec.hx[p] = o.head[0]; rec.hy[p] = o.head[1]; rec.hz[p] = o.head[2] - 0.006;
  rec.m0[p] = o.mount[0]; rec.m1[p] = o.mount[1]; rec.m2[p] = o.mount[2];
  rec.road[p] = h4[0] - meanAlong(roadNow, sCar + WX[0], 0.25 * vCar);
}
function pushStage(t) {
  const c = film.ch, a = clamp(t * RATE, 0, film.n - 1), i = Math.floor(a), j = Math.min(film.n - 1, i + 1), f = a - i;
  const at = k => c[k][i] + (c[k][j] - c[k][i]) * f, p = row(), th = -at('pitch'), ph = at('roll'), z = at('carZ');
  rec.t[p] = t; rec.s[p] = at('dist'); rec.v[p] = at('speed'); rec.z[p] = z; rec.pitch[p] = -th; rec.roll[p] = ph;
  WHEELS.forEach((w, k) => { const q = at('su' + w); rec['q' + k][p] = q; rec['u' + k][p] = q + z + WX[k] * th + WY[k] * ph; });
  rec.accZ[p] = at('accZ'); rec.hx[p] = at('headX'); rec.hy[p] = at('headY'); rec.hz[p] = at('headZ') - film.headRest;
  rec.m0[p] = at('mnt0'); rec.m1[p] = at('mnt1'); rec.m2[p] = at('mnt2');
  rec.road[p] = film.roadFL[i] + (film.roadFL[j] - film.roadFL[i]) * f;
}
// Advance the run by `seconds` of its own time. The record always reaches at least as far as state.t.
function advance(seconds) {
  let target = state.t + seconds;
  if (state.road === 'stage') {
    if (target >= 40) { resetRecord(0); pushStage(0); target %= 40; }
    while (latest() < Math.min(40, target + 1 / 24) - 1e-8) pushStage(latest() + 1 / RATE);
  } else {
    while (latest() < target) { for (let k = 0; k < SUB; k++) stepLab(1 / RATE / SUB); pushLab(); }
  }
  state.t = target;
}

// ---- the film's record ---------------------------------------------------------------------------------------------
const MARKS = {wash: 'the ford', land: 'lands', light: 'wheels go light', bump: 'bump', splash: 'splash'};
async function loadFilm() {
  const buffer = await (await fetch('media/data/telemetry.bin')).arrayBuffer();
  const {head, ch} = telemetry(buffer), n = head.n;
  const smooth = (a, half) => {                 // the mean over ± half rows
    const sum = new Float64Array(n + 1), out = new Float32Array(n);
    for (let i = 0; i < n; i++) sum[i + 1] = sum[i] + a[i];
    for (let i = 0; i < n; i++) { const lo = Math.max(0, i - half), hi = Math.min(n, i + half + 1); out[i] = (sum[hi] - sum[lo]) / (hi - lo); }
    return out;
  };
  // the road under the front-left tyre, less the mean of the half second around it
  const swell = smooth(ch.gzFL, 120), roadFL = new Float32Array(n);
  for (let i = 0; i < n; i++) roadFL[i] = ch.gzFL[i] - swell[i];
  let rest = 0; for (let i = 0; i < n; i++) rest += ch.headZ[i];
  // the two wheel tracks along the route on the 5 cm grid: where the front tyres ran, and the rear ones before them
  const s0 = ch.dist[0] - 14, s1 = ch.dist[n - 1] + 30, ns = Math.ceil((s1 - s0) / DS);
  const lay = (front, rear) => {
    const T = new Float32Array(ns).fill(NaN);
    const put = (a, off) => {
      let i = 0;
      for (let k = 0; k < ns; k++) {
        const s = s0 + k * DS;
        if (s < ch.dist[0] + off || s > ch.dist[n - 1] + off) continue;
        while (i < n - 2 && ch.dist[i + 1] + off < s) i++;
        const d = ch.dist[i + 1] - ch.dist[i];
        T[k] = a[i] + (a[i + 1] - a[i]) * (d > 0 ? clamp((s - ch.dist[i] - off) / d, 0, 1) : 0);
      }
    };
    put(rear, -WB / 2); put(front, WB / 2);
    let a = 0; while (isNaN(T[a])) a++;
    let b = ns - 1; while (isNaN(T[b])) b--;
    const ga = (T[a + 100] - T[a]) / 100, gb = (T[b] - T[b - 100]) / 100;
    for (let k = a - 1; k >= 0; k--) T[k] = T[k + 1] - ga;
    for (let k = b + 1; k < ns; k++) T[k] = T[k - 1] + gb;
    return T;
  };
  tracks = {s0, ns, L: lay(ch.gzFL, ch.gzRL), R: lay(ch.gzFR, ch.gzRR)};
  stageRef = smooth(ch.carZ, 240);               // the height the picture hangs on: the body without its quick motion
  film = {ch, n, roadFL, headRest: rest / n};
  root.classList.add('has-film');
  if (state.road === 'stage') { startRoad(); dirty = true; publish(undefined, true); }
  setTimeout(checkPort, 400);
  fetch('media/data/stage.json').then(r => r.json()).then(d => {
    const order = Object.keys(MARKS), list = d.events.filter(e => MARKS[e.kind]).sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.t - b.t);
    for (const e of list) if (!marks.some(m => Math.abs(m.t - e.t) < 0.3)) marks.push({t: e.t, text: MARKS[e.kind]});
    marks.sort((a, b) => a.t - b.t); dirty = true;
  }).catch(() => {});
}
function stageHeight(s, y) {
  const a = clamp((s - tracks.s0) / DS, 0, tracks.ns - 1.001), k = a | 0, f = a - k;
  const l = tracks.L[k] + (tracks.L[k + 1] - tracks.L[k]) * f, r = tracks.R[k] + (tracks.R[k + 1] - tracks.R[k]) * f;
  return r + (l - r) * clamp((y + TR / 2) / TR, -0.35, 1.35);
}
// Feed the live model the recorded road and forces, and say how closely it follows the film's own suspension record.
function checkPort() {
  const c = film.ch, n = film.n, gz = WHEELS.map(w => c['gz' + w]), su = WHEELS.map(w => c['su' + w]);
  const sum = new Float64Array(n + 1), grade = new Float32Array(n);
  for (let i = 0; i < n; i++) sum[i + 1] = sum[i] - c.pitch[i];
  for (let i = 0; i < n; i++) { const lo = Math.max(0, i - 120), hi = Math.min(n, i + 121); grade[i] = (sum[hi] - sum[lo]) / (hi - lo); }
  const S = new Ride(gz.map(a => a[0])), h = [0, 0, 0, 0], dt = 1 / RATE / SUB, from = Math.round(1.5 * RATE);
  const acc = WHEELS.map(() => [0, 0, 0, 0, 0, 0]);          // sums of e², x, y, x², y², xy
  let i = 0;
  const run = () => {
    for (const end = Math.min(n - 1, i + 1200); i < end; i++) {
      for (let k = 1; k <= SUB; k++) {
        const f = k / SUB, mix = a => a[i] + (a[i + 1] - a[i]) * f;
        for (let j = 0; j < 4; j++) h[j] = mix(gz[j]);
        const u = mix(c.speed), ax = mix(c.accX) + G * mix(c.pitch), ay = -mix(c.accY) - G * mix(c.roll);
        const bank = ((h[0] + h[2]) - (h[1] + h[3])) / 2 / TR;
        S.step(dt, h, CAR.mass * (ax + G * mix(grade)) + 0.47 * u * u, CAR.mass * (ay + G * bank), ax, ay);
      }
      if (i + 1 >= from) for (let j = 0; j < 4; j++) {
        const x = S.q[j], y = su[j][i + 1], a = acc[j];
        a[0] += (x - y) ** 2; a[1] += x; a[2] += y; a[3] += x * x; a[4] += y * y; a[5] += x * y;
      }
    }
    if (i < n - 1) return setTimeout(run, 0);
    const m = n - from; let worst = 0, r = 1;
    for (const a of acc) {
      worst = Math.max(worst, Math.sqrt(a[0] / m));
      r = Math.min(r, (a[5] - a[1] * a[2] / m) / Math.sqrt((a[3] - a[1] * a[1] / m) * (a[4] - a[2] * a[2] / m)));
    }
    const out = $('#port-check');
    out.textContent = `Checked in this browser a moment ago: given the film’s road, this model follows the film’s four suspension records within ${(worst * 1000).toFixed(1)} mm RMS (correlation ${(Math.floor(r * 1000) / 1000).toFixed(3)} or better).`;
    out.hidden = false;
  };
  run();
}

// ---- the picture --------------------------------------------------------------------------------------------------
const stageEl = $('.lab-stage'), canvas = $('.lab-view');
let THREE, view = null;
// The car is the film's own clay cutaway, taken from its scene file: one mesh for every part that moves on its own
// and every material on it. The file is gzipped; positions are 16-bit steps across each mesh's box, kept as differences.
async function fetchChassis() {
  const res = await fetch('media/lab/chassis.bin?v=1');
  if (!res.ok) throw new Error(res.status);
  return new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
function readChassis(buf) {
  const n = new DataView(buf).getUint32(4, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n))), base = 8 + n, nodes = {};
  for (const g of head.groups) {
    const q = new Uint16Array(buf.slice(base + g.at, base + g.at + g.nv * 6)), pos = new Float32Array(g.nv * 3);
    for (let a = 0; a < 3; a++) for (let i = 0, acc = 0, k = g.size[a] / 65535; i < g.nv; i++) { acc = (acc + q[a * g.nv + i]) & 65535; pos[i * 3 + a] = g.lo[a] + acc * k; }
    const bytes = new Uint8Array(buf, base + g.idx, g.len), idx = new (g.nv > 65535 ? Uint32Array : Uint16Array)(g.nt * 3);
    for (let i = 0, p = 0, last = 0; i < idx.length; i++) { let z = 0, s = 0, b; do { b = bytes[p++]; z |= (b & 127) << s; s += 7; } while (b & 128); idx[i] = last += (z >>> 1) ^ -(z & 1); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(buf, base + g.at + g.nv * 6, g.nv * 3), 3, true));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    (nodes[g.node] ||= []).push({geo, mat: head.materials[g.mat].name});
  }
  return {nodes, materials: head.materials};
}
async function makeView() {
  const file = fetchChassis().catch(e => { console.warn('chassis model:', e); return null; });   // it comes down while the renderer starts
  THREE = await import('./media/vendor/three.module.min.js');
  const renderer = new THREE.WebGLRenderer({canvas, antialias: true, powerPreference: 'high-performance'});
  const buf = await file;
  if (!buf) throw new Error('chassis');
  const model = readChassis(buf);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
  const scene = new THREE.Scene(), back = new THREE.Color('#0b171f');
  scene.background = back; scene.fog = new THREE.Fog(back, 9, 30);
  const cam = new THREE.PerspectiveCamera(30, 16 / 9, 0.1, 80);
  // The light of the film's clay stage in small: a soft box overhead, a strip ahead, a cyan edge behind and a low
  // fill at the wheels. The polished parts mirror them; one lamp along the soft box casts the shadows.
  { const room = new THREE.Scene(), glow = (c, k) => new THREE.MeshBasicMaterial({color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide});
    room.add(new THREE.Mesh(new THREE.SphereGeometry(40, 24, 12), new THREE.MeshBasicMaterial({color: '#111f29', side: THREE.BackSide})));
    for (const [w, h, m, x, y, z] of [[8, 6, glow('#eaf3fa', 7), 2, 10, -3.4], [10, 1.5, glow('#e8f2f8', 4), 10, 5, 2.4], [9, 1.7, glow('#62c8ea', 5), -5.5, 8.7, 6.6], [7, 2.2, glow('#8ab3d6', 2), -0.8, 3, -9]]) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); p.position.set(x, y, z); p.lookAt(0, 0.6, 0); room.add(p);
    }
    try { const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(room, 0.03).texture; pm.dispose(); } catch {} }
  scene.add(new THREE.HemisphereLight('#b9cfe0', '#0a1218', 0.55));
  const sun = new THREE.DirectionalLight('#ffffff', 2.4);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, {left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 22}); sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.012;
  scene.add(sun, sun.target);
  const rim = new THREE.DirectionalLight('#7fd3d8', 0.9); rim.position.set(-6, 3, 5); scene.add(rim);
  const skin = {};
  for (const m of model.materials) skin[m.name] = new THREE.MeshStandardMaterial({color: new THREE.Color().setRGB(m.color[0], m.color[1], m.color[2]), roughness: m.rough, metalness: m.metal});
  const faint = (opacity, more = {}) => new THREE.MeshBasicMaterial({color: '#d5dee3', transparent: true, opacity, depthWrite: false, ...more});
  const ghostMat = faint(0.24), ghostTyre = faint(0.13);
  const part = (name, into) => {                                       // every mesh of one moving part
    const g = new THREE.Group();
    for (const {geo, mat} of model.nodes[name] || []) { const m = new THREE.Mesh(geo, skin[mat]); m.castShadow = m.receiveShadow = true; g.add(m); }
    into.add(g); return g;
  };
  const shade = (name, into, mat, m) => {                              // one material of a part again, faint, for the kept poses
    const g = new THREE.Group();
    for (const p of model.nodes[name] || []) if (p.mat === mat) g.add(new THREE.Mesh(p.geo, m));
    into.add(g); return g;
  };
  // Inside the rig the axes are the car's: forward, left, up. The body carries the driver, the camera and four corners.
  const rig = new THREE.Group(); rig.rotation.x = -Math.PI / 2; scene.add(rig);
  const UPZ = new THREE.Vector3(0, 0, 1);
  const car = new THREE.Group(), ghost = new THREE.Group(); rig.add(car, ghost);
  const chassis = part('car', car); shade('car', ghost, 'Cutaway | tube', ghostMat);
  // the head turns about the base of the neck, so the helmet's centre moves as the record says
  const shell = model.nodes.head.find(p => p.mat === 'Studio / white').geo; shell.computeBoundingBox();
  const crown = shell.boundingBox.getCenter(new THREE.Vector3()), NECK = 0.19, neck = new THREE.Vector3(crown.x - 0.015, crown.y, crown.z - NECK);
  const nod = into => { const g = new THREE.Group(); g.position.copy(neck); into.add(g); return g; };
  const head = nod(car), ghostHead = nod(ghost);
  part('head', head).position.copy(neck).negate(); shade('head', ghostHead, 'Studio / white', ghostMat).position.copy(neck).negate();
  // The camera hangs by the driver's right shoulder. An arm from the cage ends in two rubber isolators and a socket;
  // under the socket sits the ball, and everything below the ball turns as the record's mount does.
  const pivot = new THREE.Vector3(...CAR.pivot), lens = new THREE.Vector3(...CAR.cam).sub(pivot);
  const tube = skin['Cutaway | tube'], dark = skin['Studio / dark'], bright = skin['Cutaway | bright'], rubber = skin['Studio / rubber'];
  const basis = (g, x, y, z) => g.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(...x), new THREE.Vector3(...y), new THREE.Vector3(...z)));
  const rodGeo = new THREE.CylinderGeometry(1, 1, 1, 28).rotateX(Math.PI / 2).translate(0, 0, 0.5);      // a unit rod along z
  const bar = (into, m, r, a, b) => {
    const mesh = new THREE.Mesh(rodGeo, m), d = b.clone().sub(a), len = d.length();
    mesh.position.copy(a); mesh.quaternion.setFromUnitVectors(UPZ, d.multiplyScalar(1 / len)); mesh.scale.set(r, r, len);
    mesh.castShadow = mesh.receiveShadow = true; into.add(mesh); return mesh;
  };
  const block = (into, m, x, y, z, at) => { const b = new THREE.Mesh(new THREE.BoxGeometry(x, y, z), m); b.position.copy(at); b.castShadow = b.receiveShadow = true; into.add(b); return b; };
  const slab = new THREE.Shape(); { const w = 0.041, h = 0.033, r = 0.012;
    slab.moveTo(-w + r, -h); slab.lineTo(w - r, -h); slab.quadraticCurveTo(w, -h, w, -h + r); slab.lineTo(w, h - r); slab.quadraticCurveTo(w, h, w - r, h);
    slab.lineTo(-w + r, h); slab.quadraticCurveTo(-w, h, -w, h - r); slab.lineTo(-w, -h + r); slab.quadraticCurveTo(-w, -h, -w + r, -h); }
  const bodyGeo = basis(new THREE.ExtrudeGeometry(slab, {depth: 0.085, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 3, curveSegments: 6}), [0, 1, 0], [0, 0, 1], [1, 0, 0]).translate(-0.093, 0, 0);
  const barrel = [[0, 0], [0.027, 0], [0.027, 0.010], [0.0305, 0.013]];             // radius, distance along the lens
  for (let x = 0.015; x < 0.0395; x += 0.002) barrel.push([Math.round(x * 500) % 2 ? 0.0305 : 0.0328, x]);   // the focus ring
  barrel.push([0.0305, 0.041], [0.029, 0.043], [0.029, 0.052], [0.0312, 0.054], [0.0312, 0.058], [0.029, 0.060], [0.029, 0.066], [0.035, 0.072], [0.035, 0.088],
    [0.041, 0.096], [0.041, 0.112], [0.0385, 0.112], [0.034, 0.098], [0.031, 0.094], [0, 0.094]);
  const lensGeo = basis(new THREE.LatheGeometry(barrel.map(([r, x]) => new THREE.Vector2(r, x)), 48), [0, 1, 0], [1, 0, 0], [0, 0, -1]);
  const camera = (into, m) => {                                        // the real one, or with m its faint copy
    const g = new THREE.Group(); g.position.copy(lens); g.rotation.set(0, 0.15, 0.31, 'ZYX'); into.add(g);
    for (const [geo, mat] of [[bodyGeo, skin['Cutaway | orange']], [lensGeo, dark]]) { const x = new THREE.Mesh(geo, m || mat); x.castShadow = x.receiveShadow = !m; g.add(x); }
    if (m) return g;
    const eyeGlass = new THREE.Mesh(new THREE.CircleGeometry(0.031, 40).rotateY(Math.PI / 2), skin['Cutaway | shield']); eyeGlass.position.x = 0.0945; g.add(eyeGlass);
    block(g, dark, 0.07, 0.052, 0.006, new THREE.Vector3(-0.05, 0, 0.04));                 // top plate
    block(g, dark, 0.026, 0.06, 0.05, new THREE.Vector3(-0.112, 0, -0.004));               // battery
    block(g, bright, 0.004, 0.02, 0.012, new THREE.Vector3(-0.126, 0.012, 0.008));
    for (const y of [-0.045, 0.045]) block(g, dark, 0.05, 0.004, 0.04, new THREE.Vector3(-0.05, y, 0));   // side plates of its cage
    const f = 0.55, w = 0.2, h = 0.11, o = new THREE.Vector3(0.1, 0, 0), c = [[w, h], [-w, h], [-w, -h], [w, -h]].map(([y, z]) => new THREE.Vector3(f, y, z)), pts = [];
    for (let i = 0; i < 4; i++) pts.push(o, c[i], c[i], c[(i + 1) % 4]);                 // what the lens sees
    g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({color: '#f6a74b', transparent: true, opacity: 0.8})));
    return g;
  };
  const mount = new THREE.Group(), ghostMount = new THREE.Group();
  for (const g of [mount, ghostMount]) { g.position.copy(pivot); g.rotation.order = 'XZY'; }
  car.add(mount); ghost.add(ghostMount);
  camera(mount); camera(ghostMount, ghostMat);
  { const ball = new THREE.Mesh(new THREE.SphereGeometry(0.017, 24, 16), bright); ball.castShadow = true; mount.add(ball);
    const foot = new THREE.Vector3(lens.x - 0.02, lens.y + 0.012, 0.004);
    bar(mount, bright, 0.007, new THREE.Vector3(), foot); block(mount, dark, 0.03, 0.03, 0.012, foot);
    const up = z => new THREE.Vector3(pivot.x, pivot.y, pivot.z + z), J = new THREE.Vector3(CAMERA_J[0], CAMERA_J[1], CAMERA_J[2]);
    bar(car, dark, 0.021, up(0.004), up(0.026));                                         // socket
    for (const z of [0.026, 0.054]) { bar(car, rubber, 0.025, up(z), up(z + 0.024)); bar(car, bright, 0.028, up(z + 0.024), up(z + 0.028)); }
    bar(car, tube, 0.011, up(0.082), J);                                                 // arm to the cage
    bar(car, dark, 0.031, J.clone().add(new THREE.Vector3(0, -0.028, 0)), J.clone().add(new THREE.Vector3(0, 0.028, 0)));
    bar(car, bright, 0.006, J.clone().add(new THREE.Vector3(0.036, -0.016, 0)), J.clone().add(new THREE.Vector3(-0.036, -0.016, 0)));
    bar(car, bright, 0.006, J.clone().add(new THREE.Vector3(0.036, 0.016, 0)), J.clone().add(new THREE.Vector3(-0.036, 0.016, 0))); }
  // Wheels, struts and links, placed the way the film's rig places them. The right-hand corners are the left ones in a mirror.
  const HX = WB / 2, HY = TR / 2, FOOT = new THREE.Vector3(0, -0.164, -0.072);
  const corners = [0, 1, 2, 3].map(i => {
    const front = i < 2, src = front ? 0 : 2, x = front ? HX : -HX, mirror = i % 2 ? -1 : 1;
    const side = new THREE.Group(); side.scale.y = mirror; car.add(side);
    const hub = part('knuckle' + src, side), spin = part('rot' + src, hub);
    const strut = part('strut' + src, side), coil = part('coil' + src, strut), shaft = part('shaft' + src, strut);
    coil.position.z = 0.207;
    const links = [[x - 0.254, 0.356, 0.177, 0, 0.681, -0.106], [x + 0.244, 0.356, 0.177, 0, 0.681, -0.106], [x, 0.198, 0.311, 0, 0.701, 0], [x - 0.104, 0.318, 0.283, -0.079, 0.681, -0.033]]
      .map(([bx, by, bz, ox, oy, oz], k) => { const l = part(`link${src}_${k}`, side); l.position.set(bx, by, bz); return {l, o: new THREE.Vector3(ox, oy - HY, oz)}; });
    const far = new THREE.Group(); far.scale.y = mirror; ghost.add(far);
    return {x, hub, spin, strut, coil, shaft, links, tyre: shade('rot' + src, far, 'Cutaway | tyre', ghostTyre), top: new THREE.Vector3(front ? 1.18 : -1.12, front ? 0.501 : 0.432, 0.825)};
  });
  const pv = new THREE.Vector3(), av = new THREE.Vector3();
  function seat(c, q) {                                                // one corner with its spring pressed in by q
    pv.set(c.x, HY, R_TYRE + q); c.hub.position.copy(pv);
    c.strut.position.copy(pv).add(FOOT);
    const len = av.copy(c.top).sub(c.strut.position).length();
    c.strut.quaternion.setFromUnitVectors(UPZ, av.multiplyScalar(1 / len));
    c.shaft.position.z = len; c.coil.scale.z = (len - 0.255) / 0.352;
    for (const {l, o} of c.links) { const d = av.copy(pv).add(o).sub(l.position).length(); l.quaternion.setFromUnitVectors(UPZ, av.multiplyScalar(1 / d)); l.scale.z = d; }
  }
  // the road: a ribbon that follows the heights under the car, with a line across every five metres
  const X0 = -12, NX = 401, DX = 0.1, NZ = 13, Z0 = -3, DZ = 0.5, EVERY = 5, NL = 9;
  const plane = new THREE.BufferGeometry(), pos = new Float32Array(NX * NZ * 3), nor = new Float32Array(NX * NZ * 3), idx = [];
  for (let i = 0; i < NX - 1; i++) for (let j = 0; j < NZ - 1; j++) { const a = i * NZ + j; idx.push(a, a + 1, a + NZ, a + 1, a + NZ + 1, a + NZ); }
  plane.setIndex(idx); plane.setAttribute('position', new THREE.BufferAttribute(pos, 3)); plane.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  const ground = new THREE.Mesh(plane, new THREE.MeshStandardMaterial({color: '#26343d', roughness: 0.42, metalness: 0, envMapIntensity: 0.22})); ground.receiveShadow = true; ground.frustumCulled = false; scene.add(ground);
  const lat = new Float32Array((NL * (NZ - 1) + 5 * (NX - 1)) * 6), lattice = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({color: '#7fb4bb', transparent: true, opacity: 0.3}));
  lattice.geometry.setAttribute('position', new THREE.BufferAttribute(lat, 3)); lattice.frustumCulled = false; scene.add(lattice);
  const hgt = new Float32Array(NX * NZ);
  const groundAt = (x, z) => {
    const fi = clamp((x - X0) / DX, 0, NX - 1.001), i = fi | 0, f = fi - i, fj = clamp((z - Z0) / DZ, 0, NZ - 1.001), j = fj | 0, g = fj - j;
    return (hgt[i * NZ + j] * (1 - g) + hgt[i * NZ + j + 1] * g) * (1 - f) + (hgt[(i + 1) * NZ + j] * (1 - g) + hgt[(i + 1) * NZ + j + 1] * g) * f + 0.006;
  };

  // The contact patch follows the same road surface as the wheel, even on a crest.
  const loop = new THREE.BufferAttribute(new Float32Array(48 * 3), 3);
  const patch = new THREE.LineLoop(new THREE.BufferGeometry().setAttribute('position', loop),
    new THREE.LineBasicMaterial({color: '#c6fc6f'}));
  patch.frustumCulled = false; scene.add(patch);
  function markRoad() {
    patch.visible = probe?.row === 0;
    if (!patch.visible) return;
    for (let i = 0; i < loop.count; i++) {
      const angle = i * 2 * Math.PI / loop.count;
      const x = HX + .25 * Math.sin(angle), z = -HY + .19 * Math.cos(angle);
      loop.setXYZ(i, x, groundAt(x, z) + .004, z);
    }
    loop.needsUpdate = true;
  }
  // Tint individual meshes, never the shared material or the comparison ghost.
  const seatShell = chassis.children.find(m => m.material === skin['Cutaway | seat']);
  const targets = [
    null,
    [corners[0].strut, corners[0].coil, new THREE.Vector3(0, 0, 0.176)],
    [seatShell, car, new THREE.Vector3(-0.14, 0.53, 0.47)],
    [head, head, crown.clone().sub(neck)],
    [mount, mount, lens],
  ];
  const tints = new Map(), originals = new Map(), mark = new THREE.Vector3();
  let lit = -1;
  function illuminate(index) {
    if (lit === index) return;
    for (const [mesh, material] of originals) mesh.material = material;
    originals.clear(); lit = index;
    targets[lit]?.[0]?.traverse(mesh => {
      if (!mesh.isMesh) return;
      const mat = mesh.material;
      if (!tints.has(mat)) {
        const tint = mat.clone();
        tint.color.set('#afe838'); tint.emissive.set('#588800');
        tints.set(mat, tint);
      }
      originals.set(mesh, mat); mesh.material = tints.get(mat);
    });
  }
  // This marker follows the projected surface even when the reader orbits the model.
  function locate() {
    if (lit < 0) { locator.hidden = true; return; }
    if (lit === 0) mark.set(HX, groundAt(HX, -HY), -HY);
    else targets[lit][1].localToWorld(mark.copy(targets[lit][2]));
    mark.project(cam);
    locator.hidden = Math.max(Math.abs(mark.x), Math.abs(mark.y), Math.abs(mark.z)) > 1;
    locator.style.left = (mark.x + 1) * 50 + '%'; locator.style.top = (1 - mark.y) * 50 + '%';
  }

  // the eye: bearing, height angle, distance, and the point looked at
  const views = {front: [38, 13, 5.9, 0.05, 0.6, 0], side: [90, 5, 6.2, 0, 0.6, 0], wheel: [52, 10, 2.6, 1.28, 0.42, -0.62], driver: [28, 12, 3, -0.05, 0.98, -0.3]};
  const asked = (query.get('eye') || '').split(',').map(Number);
  const eye = {a: asked.length === 6 && asked.every(isFinite) ? asked : views[state.view].slice(), from: null, to: null, at: 0};
  let drag = null, spinAngle = 0, lookY = 0;
  canvas.addEventListener('pointerdown', e => { if (!e.isPrimary || e.button) return; drag = {x: e.clientX, y: e.clientY, id: e.pointerId, moved: false}; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => {
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
    drag.moved = true; eye.to = null; eye.a[0] -= dx * 0.35;
    if (e.pointerType !== 'touch') eye.a[1] = clamp(eye.a[1] + dy * 0.2, 1, 60);
    drag.x = e.clientX; drag.y = e.clientY; markView(null); dirty = true;
  });
  for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, () => { drag = null; });

  let sharp = 2;
  function fit() {
    const w = stageEl.clientWidth, h = stageEl.clientHeight; if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, sharp)); renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); dirty = true;
  }
  new ResizeObserver(fit).observe(stageEl); fit();
  // A machine that cannot keep 25 pictures a second gives up the shadows and the extra pixels, once.
  const pace = {seen: 0, n: 0, sum: 0, done: query.get('fine') === '1'};
  function ease(now) {
    const gap = now - pace.seen; pace.seen = now;
    if (pace.done || !running() || gap > 1500) return;             // a longer gap is a pause, not a slow picture
    pace.sum += gap;
    if (++pace.n < 30) return;
    pace.done = true;
    if (pace.sum / pace.n > 40) { sun.castShadow = false; sharp = 1; fit(); }
  }

  const place = (group, P, ref) => { group.position.z = P.z - ref; group.rotation.set(P.roll, P.pitch, 0); };
  const riders = (h, arm, P, mag) => {
    h.rotation.set(clamp(-P.hy * mag / NECK, -0.45, 0.45), clamp(P.hx * mag / NECK, -0.45, 0.45), 0);
    h.position.z = neck.z + clamp(P.hz * mag, -0.05, 0.05);
    arm.rotation.set(P.m0 * mag, P.m1 * mag, P.m2 * mag);
  };
  function draw(P, K, dt, now) {
    const stage = state.road === 'stage', mag = state.shake;
    const ref = stage ? stageRef[clamp(Math.round(P.t * RATE), 0, film.n - 1)] : 0;
    if (!probe) lookY += ((stage ? 0 : P.z) - lookY) * Math.min(1, dt ? dt * 2.5 : 1);
    place(car, P, ref); riders(head, mount, P, mag);
    ghost.visible = !!K;
    if (K) { place(ghost, K, ref); riders(ghostHead, ghostMount, K, mag); }
    spinAngle += Math.min(P.v / R_TYRE, 11 / state.rate) * dt;        // no faster than the eye can count the spokes
    const spin = probe ? spinAngle + (P.s - sample(endTime(), EDGE).s) / R_TYRE : spinAngle;
    for (let i = 0; i < 4; i++) {
      const c = corners[i];
      seat(c, P['q' + i]); c.spin.rotation.y = spin;
      if (K) c.tyre.position.set(c.x, HY, R_TYRE + K['q' + i]);
    }
    // the ground around the car
    const s = P.s;
    for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) {
      const x = X0 + i * DX, y = -(Z0 + j * DZ);
      hgt[i * NZ + j] = (stage ? stageHeight(s + x, y) : height(roadNow, s + x, y)) - ref;
    }
    for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) {
      const k = i * NZ + j, a = k * 3;
      pos[a] = X0 + i * DX; pos[a + 1] = hgt[k]; pos[a + 2] = Z0 + j * DZ;
      const dx = (hgt[Math.min(NX - 1, i + 1) * NZ + j] - hgt[Math.max(0, i - 1) * NZ + j]) / (i && i < NX - 1 ? 2 * DX : DX);
      const dz = (hgt[i * NZ + Math.min(NZ - 1, j + 1)] - hgt[i * NZ + Math.max(0, j - 1)]) / (j && j < NZ - 1 ? 2 * DZ : DZ);
      const l = 1 / Math.hypot(dx, 1, dz); nor[a] = -dx * l; nor[a + 1] = l; nor[a + 2] = -dz * l;
    }
    plane.attributes.position.needsUpdate = true; plane.attributes.normal.needsUpdate = true;
    let p = 0; const first = Math.ceil((s + X0) / EVERY) * EVERY - s, far = X0 + (NX - 1) * DX;
    for (let n = 0; n < NL; n++) {
      const x = Math.min(far, first + n * EVERY);
      for (let j = 0; j < NZ - 1; j++) { const z = Z0 + j * DZ; lat[p++] = x; lat[p++] = groundAt(x, z); lat[p++] = z; lat[p++] = x; lat[p++] = groundAt(x, z + DZ); lat[p++] = z + DZ; }
    }
    for (let m = 0; m < 5; m++) {
      const z = -2 + m, j = m * 2 + 2;
      for (let i = 0; i < NX - 1; i++) { const x = X0 + i * DX; lat[p++] = x; lat[p++] = hgt[i * NZ + j] + 0.006; lat[p++] = z; lat[p++] = x + DX; lat[p++] = hgt[(i + 1) * NZ + j] + 0.006; lat[p++] = z; }
    }
    lattice.geometry.attributes.position.needsUpdate = true;
    // the eye
    if (eye.to) { const f = clamp((now - eye.at) / 700, 0, 1), e = f * f * (3 - 2 * f); for (let k = 0; k < 6; k++) eye.a[k] = eye.from[k] + (eye.to[k] - eye.from[k]) * e; if (f === 1) eye.to = null; }
    const [az, el, dist, tx, ty, tz] = eye.a, ca = az * Math.PI / 180, ce = el * Math.PI / 180;
    cam.position.set(tx + Math.cos(ca) * Math.cos(ce) * dist, ty + lookY + Math.sin(ce) * dist, tz - Math.sin(ca) * Math.cos(ce) * dist);
    cam.lookAt(tx, ty + lookY, tz);
    sun.target.position.set(0, lookY, 0); sun.position.set(2, 9 + lookY, -3.4);
    markRoad(); illuminate(probe?.row ?? -1);
    renderer.render(scene, cam);
    locate();
    ease(now);
  }
  const go = name => {
    const to = views[name].slice(); to[0] += Math.round((eye.a[0] - to[0]) / 360) * 360;
    if (reduce.matches) { eye.a = to; eye.to = null; } else { eye.from = eye.a.slice(); eye.to = to; eye.at = performance.now(); }
  };
  return {draw, go, busy: () => !!eye.to};
}

// ---- the scope: five rows from the road to the lens ---------------------------------------------------------------
const ROWS = [
  {key: 'road', name: 'Road under the front-left tyre', unit: 'mm', k: 1000, step: 5, digits: 0},
  {key: 'q0', name: 'Front-left suspension', unit: 'mm', k: 1000, step: 5, digits: 0},
  {key: 'accZ', name: 'Seat, up and down', unit: 'g', k: 1 / G, step: 0.25, digits: 2},
  {key: 'hz', name: 'Helmet, up and down', unit: 'mm', k: 1000, step: 2, digits: 1},
  {key: 'm1', name: 'Camera on its mount', unit: '°', k: 180 / Math.PI, step: 0.1, digits: 2},
];
const scopeEl = $('.scope-view'), sctx = scopeEl.getContext('2d'), SPAN = 2;
const INK = '#101210', MUTED = '#686e6b', LINE = '#5a9100', KEPT_LINE = '#8a9491', RULE = 'rgba(7,103,95,.22)', HAIR = 'rgba(7,103,95,.12)', PAPER = '#fdfdfd';
const SANS = '"OpenAI Sans","DM Sans",sans-serif', MONO = '"Geist Mono",ui-monospace,monospace';
let scopeW = 0, scopeH = 0, dirty = true, probe = null;
const running = () => state.playing && !probe;
const endTime = () => state.road === 'stage' ? state.t : Math.max(rec.t0, state.t - 1 / 24);
const calm = () => { for (const r of ROWS) r.half = r.step * 2; };
calm();
function fitScope() {
  const w = scopeEl.clientWidth, h = scopeEl.clientHeight, d = Math.min(devicePixelRatio || 1, 2);
  if (!w || !h) return;
  scopeW = w; scopeH = h; scopeEl.width = Math.round(w * d); scopeEl.height = Math.round(h * d); sctx.setTransform(d, 0, 0, d, 0, 0);
}
new ResizeObserver(() => { fitScope(); dirty = true; }).observe(scopeEl);
// Hover previews a moment. Click or tap to keep it while looking around the car.
// The running clock and its two-second window stay put until the reader releases it.
const locator = document.createElement('span'), meter = document.createElement('span');
locator.className = 'probe-spot'; meter.className = 'label probe-meter';
locator.hidden = meter.hidden = true;
for (const el of [locator, meter]) { el.setAttribute('aria-hidden','true'); stageEl.append(el); }
const tools = document.createElement('figcaption'), hint = document.createElement('span'), release = document.createElement('button');
tools.className = 'probe-tools'; hint.id = 'probe-help'; release.type = 'button'; release.hidden = true;
tools.append(hint, release); scopeEl.after(tools);
scopeEl.tabIndex = 0; scopeEl.setAttribute('role', 'slider'); scopeEl.setAttribute('aria-describedby', hint.id);
scopeEl.setAttribute('aria-valuemin','0'); scopeEl.setAttribute('aria-valuemax', String(SPAN * RATE));
scopeEl.setAttribute('aria-valuenow', String(SPAN * RATE));
function labelProbe() {
  const cn = zh();
  scopeEl.setAttribute('aria-label', cn ? '查看底盘记录。上下选择曲线，左右逐点查看，回车固定，Esc 退出。'
    : 'Inspect chassis records. Up and down select a trace, left and right step through samples, Enter pins, Escape exits.');
  const pinned = !!probe?.pinned;
  release.hidden = !pinned;
  release.textContent = cn ? '取消固定' : 'Unpin';
  hint.textContent = pinned ? (cn ? '已固定 · 拖动曲线逐点查看' : 'Pinned · drag to scrub')
    : (cn ? '在曲线上移动查看底盘，点按固定' : 'Move along a trace to inspect the car. Tap to pin.');
  tools.classList.toggle('is-pinned', pinned);
  if (!probe) {
    scopeEl.removeAttribute('aria-valuetext');
    scopeEl.setAttribute('aria-valuenow', String(SPAN * RATE));
  }
}
function selectProbe(row, t, pinned = false, keyboard = false) {
  if (!rec.n || (state.road === 'stage' && !film)) return;
  const end = endTime(), lo = Math.max(rec.t0, end - SPAN);
  const at = clamp(Math.round(t * RATE), Math.ceil(lo * RATE - 1e-6), Math.floor(end * RATE + 1e-6)) / RATE;
  const changed = !probe || probe.pinned !== pinned;
  if (!changed && probe.row === row && probe.t === at && probe.keyboard === keyboard) return;
  probe = {row, t: at, pinned, keyboard}; dirty = true;
  if (changed) { labelProbe(); playIcon(); }
}
function clearProbe() {
  if (!probe) return;
  probe = null; dirty = true;
  meter.hidden = locator.hidden = true; stageEl.classList.remove('inspecting');
  labelProbe(); playIcon();
}
function readProbe() {
  if (!probe) return;
  const R = ROWS[probe.row], time = probe.t.toFixed(3) + ' s';
  const rounded = (NOW[R.key] * R.k).toFixed(R.digits), value = (+rounded === 0 ? Math.abs(rounded).toFixed(R.digits) : rounded)
    + (R.unit === '°' ? '' : ' ') + R.unit;
  const text = tr(R.name) + '  ·  ' + value + '  ·  ' + time;
  if (meter.textContent !== text) meter.textContent = text;
  meter.hidden = false; stageEl.classList.add('inspecting');
  scopeEl.setAttribute('aria-valuenow', String(SPAN * RATE - Math.round((endTime() - probe.t) * RATE)));
  scopeEl.setAttribute('aria-valuetext', text + (probe.pinned ? (zh() ? '，已固定' : ', pinned') : ''));
}
function point(e, pinned) {
  const rect = scopeEl.getBoundingClientRect(), head = state.road === 'stage' ? 18 : 2;
  const w = rect.width - (rect.width < 520 ? 62 : 84), h = rect.height - head - 24;
  const row = clamp(Math.floor((e.clientY - rect.top - head) * ROWS.length / h), 0, ROWS.length - 1);
  const frac = clamp((e.clientX - rect.left) / w, 0, 1);
  selectProbe(row, endTime() - (1 - frac) * SPAN, pinned);
}
let press = null;
scopeEl.addEventListener('pointerdown', e => {
  if (!e.isPrimary || e.button !== 0) return;
  press = {id: e.pointerId, x: e.clientX, y: e.clientY, was: probe, moved: false};
  scopeEl.setPointerCapture(e.pointerId);
});
scopeEl.addEventListener('pointermove', e => {
  if (!e.isPrimary) return;
  if (press?.id === e.pointerId) {
    if (!press.moved && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 5) return;
    press.moved = true; point(e, true);
  } else if (e.pointerType === 'mouse' && !probe?.pinned) point(e, false);
});
scopeEl.addEventListener('pointerup', e => {
  if (press?.id !== e.pointerId) return;
  const {was, moved} = press; press = null;
  point(e, true);
  if (!moved && was?.pinned && was.row === probe?.row && Math.abs(was.t - probe.t) < 0.015) clearProbe();
});
scopeEl.addEventListener('pointercancel', () => {
  const was = press?.was; press = null;
  if (was?.pinned) selectProbe(was.row, was.t, true); else clearProbe();
});
const leave = () => { if (!press && !probe?.pinned && !probe?.keyboard) clearProbe(); };
scopeEl.addEventListener('pointerleave', leave);
window.addEventListener('scroll', leave, {passive: true});
scopeEl.addEventListener('focus', () => { if (!press && !probe && scopeEl.matches(':focus-visible')) selectProbe(0, endTime(), false, true); });
scopeEl.addEventListener('blur', () => { if (probe?.keyboard && !probe.pinned) clearProbe(); });
scopeEl.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const row = probe?.row ?? 0, t = probe?.t ?? endTime(), step = (e.shiftKey ? RATE / 24 : 1) / RATE;
  const to = {ArrowUp:[row - 1, t], ArrowDown:[row + 1, t], ArrowLeft:[row, t - step], ArrowRight:[row, t + step],
    Home:[row, endTime() - SPAN], End:[row, endTime()]};
  if (e.key === 'Enter' || e.key === ' ') {
    if (probe?.pinned) clearProbe(); else selectProbe(row, t, true, true);
  } else if (Object.hasOwn(to, e.key)) {
    const [r, at] = to[e.key]; selectProbe(clamp(r, 0, ROWS.length - 1), at, !!probe?.pinned, true);
  } else return;
  e.preventDefault();
});
window.addEventListener('keydown', e => { if (probe && e.key === 'Escape') clearProbe(); });
release.addEventListener('click', () => { if (release.matches(':focus-visible')) scopeEl.focus({preventScroll:true}); clearProbe(); });
labelProbe();
const trim = (v, step) => v >= 10 || step >= 1 ? String(Math.round(v)) : v.toFixed(step < 0.2 ? 1 : 2).replace(/\.?0+$/, '');
/** One row's two lines between records iA and iB: the kept poses joined by straight lines, and over them every record. */
function strokes(c, a, key, X, Y, tStart, lo, iA, iB) {
  c.lineJoin = 'round'; c.lineCap = 'round'; c.lineWidth = 2;
  if (state.keys < RATE) {
    const kA = Math.ceil(Math.max(tStart, rec.t0 + lo / RATE) * state.keys - 1e-6), kB = Math.floor(latest() * state.keys + 1e-6);
    c.strokeStyle = KEPT_LINE; c.beginPath();
    for (let k = kA; k <= kB; k++) { sample(k / state.keys, KA); const x = X(k / state.keys), y = Y(KA[key]); k === kA ? c.moveTo(x, y) : c.lineTo(x, y); }
    c.stroke();
    if (state.keys <= 60) { c.fillStyle = KEPT_LINE; for (let k = kA; k <= kB; k++) { sample(k / state.keys, KA); c.beginPath(); c.arc(X(k / state.keys), Y(KA[key]), state.keys === 24 ? 3 : 2, 0, 6.2832); c.fill(); } }
  }
  if (probe && ROWS[probe.row].key === key) c.lineWidth = 2.7;
  c.strokeStyle = LINE; c.beginPath();
  for (let i = iA; i <= iB; i++) { const x = X(rec.t0 + i / RATE), y = Y(a[i % CAP]); i === iA ? c.moveTo(x, y) : c.lineTo(x, y); }
  c.stroke();
}
function drawScope(tEnd) {
  if (!scopeW) fitScope();
  if (!scopeW) return;
  const c = sctx, W = scopeW, H = scopeH, small = W < 520, stage = state.road === 'stage';
  const head = stage ? 18 : 2, foot = 24, gutter = small ? 62 : 84, rows = ROWS.length, rh = (H - head - foot) / rows;
  const x0 = 0, x1 = W - gutter, tStart = tEnd - SPAN, X = t => x0 + (t - tStart) / SPAN * (x1 - x0);
  const lo = Math.max(0, rec.n - CAP + 1), iA = Math.max(lo, Math.floor((tStart - rec.t0) * RATE)), iB = Math.min(rec.n - 1, Math.ceil((tEnd - rec.t0) * RATE));
  const text = (s, x, y, font, color, align = 'left', halo = false) => {
    c.font = font; c.textAlign = align;
    if (halo) { c.lineWidth = 4; c.lineJoin = 'round'; c.strokeStyle = PAPER; c.strokeText(s, x, y); }
    c.fillStyle = color; c.fillText(s, x, y);
  };
  const label = `500 ${small ? 11 : 12.5}px ${SANS}`, tiny = `500 ${small ? 10 : 11}px ${MONO}`;
  c.clearRect(0, 0, W, H); c.textBaseline = 'alphabetic';
  const hover = probe?.t ?? null;
  // film frames along the foot: twenty records to each, a longer tick and the time every half second
  c.strokeStyle = RULE; c.lineWidth = 1; c.beginPath();
  for (let f = Math.ceil(tStart * 24 - 1e-6); f <= tEnd * 24 + 1e-6; f++) {
    const x = Math.round(X(f / 24)) + 0.5, long = f % 12 === 0;
    if (x < x0 || x > x1 || f / 24 < rec.t0 - 1e-6) continue;
    c.moveTo(x, H - foot + 3); c.lineTo(x, H - foot + (long ? 10 : 6));
  }
  c.stroke();
  for (let f = Math.ceil(tStart * 2 - 1e-6); f <= tEnd * 2 + 1e-6; f++) {
    const x = X(f / 2);
    if (x > 16 && x < x1 - 16 && f / 2 >= rec.t0 - 1e-6) text((f / 2).toFixed(1) + ' s', x, H - 2, tiny, MUTED, 'center');
  }
  // what happened on the stage
  if (stage) for (const m of marks) {
    if (m.t < tStart || m.t > tEnd) continue;
    const x = Math.round(X(m.t)) + 0.5, right = x > x1 - 90;
    c.strokeStyle = MUTED; c.lineWidth = 1; c.setLineDash([2, 3]); c.beginPath(); c.moveTo(x, head - 4); c.lineTo(x, H - foot); c.stroke(); c.setLineDash([]);
    text(tr(m.text), x + (right ? -5 : 5), 11, label, MUTED, right ? 'right' : 'left', true);
  }
  for (let r = 0; r < rows; r++) {
    const R = ROWS[r], top = head + r * rh, mid = top + rh * 0.65, amp = rh * 0.27, a = rec[R.key];
    if (probe?.row === r) { c.fillStyle = 'rgba(118,185,0,.10)'; c.fillRect(0,top + 1,W,rh - 1); }
    // the range follows the largest swing in view, in whole steps: out at once, back slowly
    let peak = 0; for (let i = iA; i <= iB; i++) { const v = Math.abs(a[i % CAP]) * R.k; if (v > peak) peak = v; }
    const want = Math.max(R.step * 2, Math.ceil(peak * 1.05 / R.step) * R.step);
    if (want > R.half) R.half = want; else if (!probe && want < R.half * 0.5) R.half = Math.max(want, R.half - R.step * 0.25);
    const Y = v => mid - clamp(v * R.k / R.half, -1.25, 1.25) * amp;
    c.lineWidth = 1;
    if (r || stage) { c.strokeStyle = RULE; c.beginPath(); c.moveTo(0, Math.round(top) + 0.5); c.lineTo(W, Math.round(top) + 0.5); c.stroke(); }
    c.strokeStyle = HAIR; c.beginPath(); c.moveTo(x0, Math.round(mid) + 0.5); c.lineTo(x1, Math.round(mid) + 0.5); c.stroke();
    if (iB > iA) {
      c.save(); c.beginPath(); c.rect(x0, top + 1, x1 - x0, rh - 1); c.clip();
      if (probe && r !== probe.row) c.globalAlpha = 0.48;
      strokes(c, a, R.key, X, Y, tStart, lo, iA, iB);
      if (hover !== null) { c.fillStyle = LINE; c.strokeStyle = PAPER; c.lineWidth = 2; c.beginPath(); c.arc(X(hover), Y(NOW[R.key]), 4.5, 0, 6.2832); c.fill(); c.stroke(); }
      c.restore();
    }
    const name = tr(R.name);
    text(name, x0, top + (small ? 14 : 16), label, INK, 'left', true);
    c.font = label;
    text('±' + trim(R.half, R.step) + ' ' + R.unit, x0 + c.measureText(name).width + 9, top + (small ? 14 : 16), tiny, MUTED, 'left', true);
    const v = NOW[R.key] * R.k, shown = Math.abs(v).toFixed(R.digits);
    text((v < 0 && +shown ? '−' : '') + shown, W - (small ? 17 : 24), mid + 5, `650 ${small ? 13 : 15}px ${MONO}`, INK, 'right');
    text(R.unit, W - (small ? 14 : 20), mid + 5, tiny, MUTED);
  }
  if (hover !== null) {
    const x = Math.round(X(hover)) + 0.5, right = x > x1 - 70;
    c.strokeStyle = MUTED; c.lineWidth = 1; c.beginPath(); c.moveTo(x, head); c.lineTo(x, H - foot); c.stroke();
    text(hover.toFixed(3) + ' s', x + (right ? -6 : 6), H - foot - 5, tiny, INK, right ? 'right' : 'left', true);
  }
}

// ---- the suspension's row again, under the picture ---------------------------------------------------------------
// Where the scope is out of sight (under the controls on a phone, behind the enlarged picture) the row that answers the
// road first stays with the picture. It is drawn on the scope's own scale.
const miniEl = $('.rig-trace'), mctx = miniEl.getContext('2d');
let miniW = 0, miniH = 0;
function fitMini() {
  const w = miniEl.clientWidth, h = miniEl.clientHeight, d = Math.min(devicePixelRatio || 1, 2);
  miniW = w; miniH = h;
  if (!w || !h) return;
  miniEl.width = Math.round(w * d); miniEl.height = Math.round(h * d); mctx.setTransform(d, 0, 0, d, 0, 0);
}
new ResizeObserver(() => { fitMini(); dirty = true; }).observe(miniEl);
function drawMini(tEnd) {
  if (!miniW || !miniH) return;
  const c = mctx, W = miniW, H = miniH, R = ROWS[1], a = rec[R.key], gutter = 62;
  const x0 = 0, x1 = W - gutter, tStart = tEnd - SPAN, X = t => x0 + (t - tStart) / SPAN * (x1 - x0);
  const lo = Math.max(0, rec.n - CAP + 1), iA = Math.max(lo, Math.floor((tStart - rec.t0) * RATE)), iB = Math.min(rec.n - 1, Math.ceil((tEnd - rec.t0) * RATE));
  const mid = H * 0.64, amp = H * 0.27, Y = v => mid - clamp(v * R.k / R.half, -1.25, 1.25) * amp;
  c.clearRect(0, 0, W, H); c.textBaseline = 'alphabetic'; c.lineWidth = 1;
  c.strokeStyle = HAIR; c.beginPath(); c.moveTo(x0, Math.round(mid) + 0.5); c.lineTo(x1, Math.round(mid) + 0.5); c.stroke();
  if (iB > iA) { c.save(); c.beginPath(); c.rect(x0, 0, x1 - x0, H); c.clip(); strokes(c, a, R.key, X, Y, tStart, lo, iA, iB); c.restore(); }
  if (probe) {
    c.fillStyle = LINE; c.strokeStyle = PAPER; c.lineWidth = 2; c.beginPath();
    c.arc(X(probe.t), Y(NOW[R.key]), 4.5, 0, 6.2832); c.fill(); c.stroke();
  }
  const label = `500 11px ${SANS}`, tiny = `500 10px ${MONO}`;
  const text = (s, x, font, color, align = 'left', y = 11) => {
    c.font = font; c.textAlign = align; c.lineWidth = 4; c.lineJoin = 'round'; c.strokeStyle = PAPER; c.strokeText(s, x, y); c.fillStyle = color; c.fillText(s, x, y);
  };
  const name = tr(R.name);
  text(name, x0, label, INK);
  text('±' + trim(R.half, R.step) + ' ' + R.unit, x0 + c.measureText(name).width + 8, tiny, MUTED);
  const v = NOW[R.key] * R.k, shown = Math.abs(v).toFixed(R.digits);
  text((v < 0 && +shown ? '−' : '') + shown, W - 17, `650 13px ${MONO}`, INK, 'right', mid + 5);
  text(R.unit, W - 14, tiny, MUTED, 'left', mid + 5);
}

// ---- controls and the clock ---------------------------------------------------------------------------------------
const el = {speed: $('#lab-speed'), speedNote: $('#speed-note'), kmh: $('#lab-kmh'), records: $('#lab-records'), clock: $('#lab-seconds'), rate: $('#lab-rate'),
  play: $('.lab-play'), road: $('.lab-road'), source: $('.lab-source'), hint: $('#road-hint'), roadNote: $('#road-note'), keysNote: $('#keys-note'), keysHint: $('#keys-hint'),
  keptN: $('#kept-n'), ghost: $('.lab-ghost'), mag: $('.lab-mag'), seek: $('#lab-seek'), travel: $('.lab-rail .car-travel'), distance: $('.lab-rail .distance'),
  gear: $('#lab-gear'), shake: $('#lab-shake'), span: $('#frame-span')};
const HINTS = {
  stage: () => 'The film’s own 40 seconds: 1,014 m of wet road, replayed from its 19,201 records.',
  tarmac: () => 'Wet tarmac in fair repair. Most of its ripple ends in the tyres.',
  gravel: () => 'Loose gravel, rough at every scale from a hand to a car length.',
  washboard: k => `Ripples ${RIPPLE} m apart. At ${k} km/h they arrive ${(k / 3.6 / RIPPLE).toFixed(1)} times a second; the wheels hop near ${CAR.hopHz.toFixed(0)}.`,
  potholes: () => 'The tyres meet a pothole or a raised patch every 11 m, alternating sides. Each pothole is 96 cm long and 7 cm deep.',
  brow: k => k >= 95 ? 'Two crests. At this speed all four wheels leave the road over them.' : 'Two crests. Above 95 km/h all four wheels leave the road over them.',
};
function describe() {
  const stage = state.road === 'stage', kmh = state.kmh, keys = state.keys;
  root.classList.toggle('is-stage', stage); root.classList.toggle('is-kept', keys < RATE);
  el.road.textContent = ROADS[state.road].on;
  el.source.textContent = stage ? 'Replay of the film’s record' : 'Model running in your browser';
  el.roadNote.textContent = stage ? '40 s of film' : ROADS[state.road].L + ' m loop';
  el.hint.textContent = HINTS[state.road](kmh);
  el.speed.disabled = stage;
  if (stage) el.speedNote.textContent = 'as driven';
  else { el.speed.value = kmh; el.speedNote.textContent = kmh + ' km/h'; el.speed.style.setProperty('--fill', (kmh - 40) / 85 * 100 + '%'); }
  el.keysNote.textContent = keys + ' a second';
  el.keysHint.textContent = keys >= RATE ? 'Every record is kept, twenty to a film frame.'
    : keys === 24 ? `Grey keeps one pose a film frame and joins them with straight lines. The wheels hop ${CAR.hopHz.toFixed(0)} times a second: too fast for 24 poses to follow.`
    : `Grey keeps ${keys} poses a second and joins them with straight lines.`;
  el.keptN.textContent = keys; el.ghost.textContent = `Grey: ${keys} poses a second`; el.ghost.hidden = keys >= RATE;
  el.rate.textContent = state.rate.toFixed(2) + '×';
  el.mag.hidden = state.shake === 1;
  const k = stage ? 100 : kmh;
  el.span.textContent = `At ${k} km/h a film frame covers ${(k / 3.6 / 24).toFixed(2)} m of road. One record covers ${(k / 3.6 / RATE * 100).toFixed(1)} cm.`;
}
function chips(name, value, set) {
  const all = root.querySelectorAll(`[data-${name}]`);
  for (const b of all) {
    b.setAttribute('aria-pressed', String(b.dataset[name] === String(value)));
    b.addEventListener('click', () => { for (const o of all) o.setAttribute('aria-pressed', String(o === b)); set(b.dataset[name]); describe(); dirty = true; });
  }
}
function markView(name) { for (const b of root.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', String(b.dataset.view === name)); }
// A small shared clock for the illustrated sample and pothole experiments.
let sentAt = -Infinity, sent = '';
function publish(now = performance.now(), force = false) {
  if (!force && now - sentAt < 1000 / 30) return;
  const road = state.road, t = probe?.t ?? endTime();
  const kmh = road === 'stage' && film ? film.ch.speed[clamp(Math.round(t * RATE), 0, film.n - 1)] * 3.6 : state.kmh;
  const detail = {road, kmh, t, playing: running(), focus: probe ? ROWS[probe.row].key : null, pinned: !!probe?.pinned};
  const key = JSON.stringify(detail);
  if (key === sent) return;
  sent = key; sentAt = now;
  window.dispatchEvent(new CustomEvent('rally:ride', {detail}));
}
function pickRoad(road, t = 0) {
  clearProbe(); state.road = road; state.kmh = ROADS[road].kmh || 0; state.t = t;
  calm(); startRoad(); dirty = true; publish(undefined, true);
}
chips('road', state.road, v => pickRoad(v));
chips('keys', state.keys, v => { state.keys = +v; });
chips('view', state.view, v => { state.view = v; view?.go(v); });
el.speed.addEventListener('input', () => { if (state.road === 'stage') return; state.kmh = +el.speed.value; vCar = state.kmh / 3.6; describe(); dirty = true; publish(undefined, true); });
el.shake.checked = state.shake === 8;
el.shake.addEventListener('change', () => { state.shake = el.shake.checked ? 8 : 1; describe(); dirty = true; });
el.rate.addEventListener('click', () => { state.rate = state.rate === 1 ? 0.25 : state.rate === 0.25 ? 0.05 : 1; describe(); });
function playIcon() {
  const on = running();
  el.play.innerHTML = `<svg viewBox="0 0 20 20" aria-hidden="true"><use href="#${on ? 'pause' : 'play'}"/></svg>`;
  el.play.title = on ? 'Pause' : 'Run'; el.play.setAttribute('aria-label', el.play.title);
}
function setPlaying(on) {
  clearProbe(); state.playing = on; playIcon(); dirty = true; last = performance.now();
}
el.play.addEventListener('click', () => {
  if (probe && state.road === 'stage') { state.t = probe.t; startRoad(); }
  setPlaying(!running());
});
el.seek.addEventListener('input', () => {
  if (state.road !== 'stage' || !film) return;
  clearProbe(); state.t = el.seek.valueAsNumber / 24; calm(); startRoad(); dirty = true;
});
window.addEventListener('rally:seek', e => {
  if (!Number.isFinite(e.detail?.t) || root.classList.contains('no-film')) return;
  begin(); setPlaying(false);
  for (const b of root.querySelectorAll('[data-road]')) b.setAttribute('aria-pressed', String(b.dataset.road === 'stage'));
  pickRoad('stage', clamp(e.detail.t, 0, 40)); describe();
});
window.addEventListener('rally:test-speed', e => {
  if (state.road !== 'potholes' || !Number.isFinite(e.detail?.kmh)) return;
  const speed = clamp(Math.round(e.detail.kmh), 40, 125);
  if (speed === state.kmh) return;
  el.speed.value = speed; el.speed.dispatchEvent(new Event('input'));
});
playIcon(); describe();
onLang(() => { labelProbe(); dirty = true; });

let last = 0;
const shown = {};
const put = (node, key, value) => { if (shown[key] !== value) { shown[key] = value; node.textContent = value; } };
function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.max(0, Math.min(0.1, (now - last) / 1000 || 0)); last = now;
  if (!state.visible || document.hidden) return;
  const stage = state.road === 'stage';
  if (stage && !film) return;
  if (!rec.n) startRoad();
  if (view?.busy()) dirty = true;
  const active = running(), changed = dirty;
  if (active) advance(dt * state.rate); else if (!dirty) return;
  dirty = false;
  const end = endTime(), td = probe?.t ?? end;
  sample(td, NOW);
  const K = state.keys < RATE && td - 1 / state.keys >= rec.t0 ? kept(td, state.keys, KEPT) : null;
  view?.draw(NOW, K, active ? dt * state.rate : 0, now);
  drawScope(end); drawMini(end); readProbe();
  publish(now, changed && !active);
  // the rail
  put(el.kmh, 'kmh', String(Math.round(NOW.v * 3.6)));
  put(el.records, 'records', (stage ? Math.round(td * RATE) : Math.round((td - rec.t0) * RATE) + 1).toLocaleString('en-US'));
  put(el.clock, 'clock', td.toFixed(2).padStart(5, '0'));
  const part = stage ? td / 40 : (NOW.s % roadNow.L) / roadNow.L;
  el.travel.style.transform = `translate3d(${100 * part}%,0,0)`; el.distance.style.transform = `scaleX(${part})`;
  if (stage) {
    const kmh = NOW.v * 3.6;
    el.seek.value = String(Math.round(td * 24));
    put(el.gear, 'gear', String(Math.round(film.ch.gear[clamp(Math.round(td * RATE), 0, film.n - 1)])));
    put(el.speedNote, 'note', 'as driven');
    el.speed.value = kmh; el.speed.style.setProperty('--fill', clamp((kmh - 40) / 85, 0, 1) * 100 + '%');
  } else shown.note = null;
}
requestAnimationFrame(tick);

// Only initialise the 3D view when it enters the viewport or a sample is sent here.
let started = false;
function begin() {
  if (started) return;
  started = true;
  loadFilm().catch(() => {                        // without the film's record the test roads still run
    root.classList.add('no-film');
    if (state.road === 'stage') root.querySelector('[data-road="tarmac"]').click();
  });
  makeView().then(v => { view = v; dirty = true; root.classList.add('has-view'); }).catch(e => {
    console.warn('ride picture:', e);
    if (e?.message === 'chassis') $('.lab-fail').textContent = 'The car’s model did not arrive or could not be unpacked in this browser. The traces below still run.';
    root.classList.add('no-view');
  });
}
new IntersectionObserver(([e]) => {
  state.visible = e.isIntersecting; dirty = true; last = performance.now();
  if (e.isIntersecting) begin();
}).observe(root);
document.addEventListener('visibilitychange', () => { last = performance.now(); });
