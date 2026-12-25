// The ride laboratory: the car's frame on a road, driven by the film's 480 Hz record or by the same model run
// live on a test road. One picture of the frame, one scope that follows a bump from the road to the lens.
import {Ride, CAR, G, RATE, SUB, telemetry} from './ride.js';
import {ROADS, RIPPLE, DS, table, height, meanAlong} from './roads.js';

const root = document.getElementById('physics');
const $ = s => root.querySelector(s);
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const query = new URLSearchParams(location.search);
const WB = CAR.wheelbase, TR = CAR.track, R_TYRE = CAR.tyreR, WX = CAR.wheelX, WY = CAR.wheelY;
const WHEELS = ['FL', 'FR', 'RL', 'RR'];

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
const KA = {}, KB = {}, NOW = {}, KEPT = {}, HOVER = {};
function kept(t, keys, out) {                   // the same run with `keys` poses a second and straight lines between
  const a = Math.floor(t * keys + 1e-6) / keys, f = (t - a) * keys;
  sample(a, KA); sample(a + 1 / keys, KB);
  for (const k of FIELDS) out[k] = KA[k] + (KB[k] - KA[k]) * f;
  return out;
}

// ---- state --------------------------------------------------------------------------------------------------------
const pick = (name, list, fallback) => list.includes(query.get(name)) ? query.get(name) : fallback;
const state = {
  road: pick('road', Object.keys(ROADS), 'stage'), kmh: clamp(Math.round(+query.get('kmh')) || 0, 0, 125),
  keys: +pick('keys', ['24', '60', '120', '480'], '24'), rate: +pick('rate', ['1', '0.25', '0.05'], '1'),
  shake: query.get('shake') === '8' ? 8 : 1, view: pick('view', ['front', 'side', 'wheel'], 'front'),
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
    state.t = clamp(state.t, 0, 39.9);
    resetRecord(state.t); pushStage(state.t);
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
    if (target >= 40) { resetRecord(0); pushStage(0); target = Math.min(seconds, 0.07); }
    while (latest() < target) pushStage(latest() + 1 / RATE);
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
  if (state.road === 'stage') { startRoad(); dirty = true; }
  setTimeout(checkPort, 400);
  fetch('media/data/stage.json').then(r => r.json()).then(d => {
    const order = Object.keys(MARKS), list = d.events.filter(e => MARKS[e.kind]).sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.t - b.t);
    for (const e of list) if (!marks.some(m => Math.abs(m.t - e.t) < 0.3)) marks.push({t: e.t, text: MARKS[e.kind]});
    marks.sort((a, b) => a.t - b.t);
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
async function makeView() {
  THREE = await import('./media/vendor/three.module.min.js');
  const V = (x, y, z) => new THREE.Vector3(x, z, -y);              // car axes (forward, left, up) to the picture's
  const renderer = new THREE.WebGLRenderer({canvas, antialias: true, powerPreference: 'high-performance'});
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
  const scene = new THREE.Scene(), back = new THREE.Color('#0b171f');
  scene.background = back; scene.fog = new THREE.Fog(back, 9, 30);
  const cam = new THREE.PerspectiveCamera(30, 16 / 9, 0.1, 80);
  scene.add(new THREE.HemisphereLight('#b9cfe0', '#0a1218', 1.5));
  const sun = new THREE.DirectionalLight('#ffffff', 2.6);
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, {left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 22}); sun.shadow.bias = -0.0015; sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);
  const rim = new THREE.DirectionalLight('#7fd3d8', 0.9); rim.position.set(-6, 3, -5); scene.add(rim);
  const mat = (color, rough = 0.7, more = {}) => new THREE.MeshStandardMaterial({color, roughness: rough, metalness: 0.05, ...more});
  const clay = mat('#7f97aa'), dark = mat('#1d262d', 0.6), rubber = mat('#1d262d', 0.75, {side: THREE.DoubleSide}), steel = mat('#a9b6c0', 0.45, {metalness: 0.5});
  const teal = mat('#27a8a6', 0.5), orange = mat('#f28a1e', 0.5), suit = mat('#b3c3cf', 0.85), white = mat('#eef2f5', 0.4);
  const faint = (opacity, more = {}) => new THREE.MeshBasicMaterial({color: '#d5dee3', transparent: true, opacity, depthWrite: false, ...more});
  const ghostMat = faint(0.26), ghostTyre = faint(0.13, {side: THREE.DoubleSide});
  const UP = new THREE.Vector3(0, 1, 0), tmp = new THREE.Vector3();
  const rod = new THREE.CylinderGeometry(1, 1, 1, 10);
  const link = (mesh, a, b) => {                                       // lay a unit rod from a to b
    mesh.position.addVectors(a, b).multiplyScalar(0.5);
    const len = tmp.subVectors(b, a).length();
    mesh.scale.set(mesh.userData.r, len, mesh.userData.r);
    mesh.quaternion.setFromUnitVectors(UP, tmp.multiplyScalar(1 / len));
  };
  const tube = (parent, m, r, a, b) => {
    const mesh = new THREE.Mesh(rod, m); mesh.userData.r = r; mesh.castShadow = m !== ghostMat;
    if (a) link(mesh, a, b);
    parent.add(mesh); return mesh;
  };
  // the frame: one side's nodes, mirrored
  const N = {fl: [1.62, 0.26, 0.24], fu: [1.62, 0.26, 0.56], al: [0.86, 0.46, 0.20], au: [0.90, 0.50, 0.66], at: [0.30, 0.44, 1.30],
    bl: [-0.52, 0.46, 0.20], bm: [-0.56, 0.54, 0.66], bt: [-0.54, 0.44, 1.34], rl: [-1.56, 0.30, 0.28], ru: [-1.56, 0.30, 0.74],
    sf: [1.30, 0.36, 0.76], sr: [-1.30, 0.40, 0.88]};
  const side = [['fl', 'al'], ['al', 'bl'], ['bl', 'rl'], ['fu', 'au'], ['au', 'bm'], ['bm', 'ru'], ['fl', 'fu'], ['al', 'au'], ['bl', 'bm'], ['rl', 'ru'],
    ['au', 'at'], ['at', 'bt'], ['bm', 'bt'], ['bt', 'ru'], ['al', 'bm', 1], ['fl', 'au', 1], ['bl', 'ru', 1], ['fu', 'sf', 1], ['au', 'sf', 1], ['bm', 'sr', 1], ['ru', 'sr', 1]];
  const across = ['fl', 'fu', 'al', 'au', 'at', 'bl', 'bm', 'bt', 'rl', 'ru'];
  const node = (k, s) => V(N[k][0], s * N[k][1], N[k][2]);
  function frame(m) {
    const g = new THREE.Group();
    for (const s of [1, -1]) for (const [a, b, thin] of side) tube(g, m, thin ? 0.016 : 0.023, node(a, s), node(b, s));
    for (const k of across) tube(g, m, 0.021, node(k, 1), node(k, -1));
    tube(g, m, 0.016, node('at', 1), node('bt', -1)); tube(g, m, 0.016, node('bm', 1), node('bt', -1));
    tube(g, m, 0.016, V(0.2, 0.47, 0.2), V(0.2, -0.47, 0.2)); tube(g, m, 0.016, V(-0.16, 0.47, 0.2), V(-0.16, -0.47, 0.2));
    return g;
  }
  const car = frame(clay), ghost = frame(ghostMat);
  scene.add(car, ghost);
  // the driver, on the left
  const body = new THREE.Group(); car.add(body);
  const box = (m, w, h, d, at, rz = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.copy(at); b.rotation.z = rz; b.castShadow = true; body.add(b); return b; };
  box(clay, 0.46, 0.07, 0.42, V(-0.06, 0.37, 0.33)); box(clay, 0.08, 0.66, 0.42, V(-0.36, 0.37, 0.66), -0.2);
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.125, 0.3, 6, 14), suit); torso.position.copy(V(-0.2, 0.37, 0.7)); torso.rotation.z = -0.16; torso.castShadow = true; body.add(torso);
  for (const s of [1, -1]) {
    tube(body, suit, 0.045, V(-0.2, 0.37 + 0.17 * s, 0.86), V(0.12, 0.37 + 0.2 * s, 0.68)); tube(body, suit, 0.04, V(0.12, 0.37 + 0.2 * s, 0.68), V(0.42, 0.37 + 0.15 * s, 0.82));
    tube(body, suit, 0.06, V(-0.08, 0.37 + 0.1 * s, 0.42), V(0.42, 0.37 + 0.1 * s, 0.46)); tube(body, suit, 0.05, V(0.42, 0.37 + 0.1 * s, 0.46), V(0.86, 0.37 + 0.09 * s, 0.3));
  }
  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.016, 8, 28), dark); wheelRim.position.copy(V(0.45, 0.37, 0.82)); wheelRim.rotation.set(0, Math.PI / 2, 0); wheelRim.rotateX(0.38); body.add(wheelRim);
  tube(body, clay, 0.018, V(0.45, 0.37, 0.82), V(0.9, 0.37, 0.64));
  const helmetRest = V(...CAR.helmet), ball = new THREE.SphereGeometry(CAR.helmetR, 28, 20);
  const helmet = new THREE.Group(); body.add(helmet);
  const shell = new THREE.Mesh(ball, white); shell.castShadow = true;
  const visor = new THREE.Mesh(new THREE.SphereGeometry(CAR.helmetR * 1.02, 20, 10, Math.PI - 0.95, 1.9, 1.02, 0.56), dark);
  helmet.add(shell, visor);
  const ghostHelmet = new THREE.Mesh(ball, ghostMat); ghost.add(ghostHelmet);
  // the camera on its soft mount, behind the driver's right shoulder
  const pivot = V(...CAR.pivot), joint = V(...CAR.joint), lens = V(...CAR.cam).sub(pivot);
  tube(car, clay, 0.014, V(-0.54, -0.08, 1.34), joint);
  const knuckle = new THREE.Mesh(new THREE.SphereGeometry(0.03, 14, 10), steel); knuckle.position.copy(joint); car.add(knuckle);
  const mount = new THREE.Group(); mount.position.copy(pivot); car.add(mount);
  tube(mount, steel, 0.012, joint.clone().sub(pivot), new THREE.Vector3());
  tube(mount, steel, 0.012, new THREE.Vector3(), lens);
  const camGeo = new THREE.BoxGeometry(0.1, 0.07, 0.075), YAW = 0.31;
  const camBox = new THREE.Mesh(camGeo, orange); camBox.position.copy(lens); camBox.rotation.y = YAW; camBox.castShadow = true; mount.add(camBox);
  { const f = 0.55, w = 0.2, hgt = 0.11, pts = [];                    // what the lens sees, as four edges and a rectangle
    const dir = (a, b) => new THREE.Vector3(Math.cos(YAW) * f - Math.sin(YAW) * a, b, -Math.sin(YAW) * f - Math.cos(YAW) * a).add(lens);
    const c = [dir(w, hgt), dir(-w, hgt), dir(-w, -hgt), dir(w, -hgt)];
    for (let i = 0; i < 4; i++) pts.push(lens, c[i], c[i], c[(i + 1) % 4]);
    mount.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({color: '#f6a74b', transparent: true, opacity: 0.8}))); }
  const ghostMount = new THREE.Group(); ghostMount.position.copy(pivot); ghost.add(ghostMount);
  const ghostCam = new THREE.Mesh(camGeo, ghostMat); ghostCam.position.copy(lens); ghostCam.rotation.y = YAW; ghostMount.add(ghostCam);
  // wheels, arms and springs
  const profile = []; { const w = 0.115, add = (x, r) => profile.push(new THREE.Vector2(r, x));
    add(-w, R_TYRE - 0.1); add(-w, R_TYRE - 0.03);
    for (let i = 0; i <= 10; i++) { const x = -w + 0.008 + (2 * w - 0.028) * i / 10, r = R_TYRE - (i % 2 ? 0.012 : 0); add(x, r); add(x + 0.012, r); }
    add(w, R_TYRE - 0.03); add(w, R_TYRE - 0.1); }
  const tyreGeo = new THREE.LatheGeometry(profile, 40); tyreGeo.rotateX(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(R_TYRE - 0.095, R_TYRE - 0.095, 0.16, 28); rimGeo.rotateX(Math.PI / 2);
  const spoke = new THREE.BoxGeometry(0.4, 0.035, 0.17);
  const helix = (() => { const pts = [], turns = 7; for (let i = 0; i <= turns * 16; i++) { const a = i / 16 * 6.2832; pts.push(new THREE.Vector3(Math.cos(a) * 0.052, i / (turns * 16) - 0.5, Math.sin(a) * 0.052)); }
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), turns * 16, 0.011, 6); })();
  const corners = [0, 1, 2, 3].map(i => {
    const front = i < 2, s = WY[i] > 0 ? 1 : -1, x = WX[i];
    const g = new THREE.Group(); g.position.copy(V(x, WY[i], R_TYRE)); scene.add(g);
    const spin = new THREE.Group(); g.add(spin);
    const tyre = new THREE.Mesh(tyreGeo, rubber); tyre.castShadow = true; spin.add(tyre, new THREE.Mesh(rimGeo, steel));
    for (let k = 0; k < 3; k++) { const b = new THREE.Mesh(spoke, clay); b.rotation.z = k * Math.PI / 3; spin.add(b); }
    const shade = new THREE.Mesh(tyreGeo, ghostTyre); shade.position.copy(g.position); scene.add(shade);
    const inner = front ? [[1.5, 0.27, 0.25], [1.06, 0.4, 0.22], [1.48, 0.28, 0.52], [1.1, 0.42, 0.56]] : [[-1.06, 0.42, 0.24], [-1.5, 0.3, 0.28], [-1.1, 0.44, 0.58], [-1.48, 0.31, 0.62]];
    const top = N[front ? 'sf' : 'sr'], spring = new THREE.Mesh(helix, front ? orange : teal);
    spring.userData.r = 1; spring.castShadow = true; scene.add(spring);
    return {g, spin, shade, s, x, in: inner.map(p => V(p[0], s * p[1], p[2])), top: V(top[0], s * top[1], top[2]), spring,
      arms: [0, 1, 2, 3].map(() => tube(scene, clay, 0.016)), damper: tube(scene, steel, 0.022),
      lo: new THREE.Vector3(), hi: new THREE.Vector3(), foot: new THREE.Vector3(), w: [0, 1, 2, 3].map(() => new THREE.Vector3()), t: new THREE.Vector3()};
  });
  // the road: a ribbon that follows the heights under the car, with a line across every five metres
  const X0 = -12, NX = 401, DX = 0.1, NZ = 13, Z0 = -3, DZ = 0.5, EVERY = 5, NL = 9;
  const plane = new THREE.BufferGeometry(), pos = new Float32Array(NX * NZ * 3), nor = new Float32Array(NX * NZ * 3), idx = [];
  for (let i = 0; i < NX - 1; i++) for (let j = 0; j < NZ - 1; j++) { const a = i * NZ + j; idx.push(a, a + 1, a + NZ, a + 1, a + NZ + 1, a + NZ); }
  plane.setIndex(idx); plane.setAttribute('position', new THREE.BufferAttribute(pos, 3)); plane.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  const ground = new THREE.Mesh(plane, new THREE.MeshStandardMaterial({color: '#26343d', roughness: 0.42, metalness: 0})); ground.receiveShadow = true; ground.frustumCulled = false; scene.add(ground);
  const lat = new Float32Array((NL * (NZ - 1) + 5 * (NX - 1)) * 6), lattice = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({color: '#7fb4bb', transparent: true, opacity: 0.3}));
  lattice.geometry.setAttribute('position', new THREE.BufferAttribute(lat, 3)); lattice.frustumCulled = false; scene.add(lattice);
  const hgt = new Float32Array(NX * NZ);
  const groundAt = (x, z) => {
    const fi = clamp((x - X0) / DX, 0, NX - 1.001), i = fi | 0, f = fi - i, fj = clamp((z - Z0) / DZ, 0, NZ - 1.001), j = fj | 0, g = fj - j;
    return (hgt[i * NZ + j] * (1 - g) + hgt[i * NZ + j + 1] * g) * (1 - f) + (hgt[(i + 1) * NZ + j] * (1 - g) + hgt[(i + 1) * NZ + j + 1] * g) * f + 0.006;
  };

  // the eye: bearing, height angle, distance, and the point looked at
  const views = {front: [-38, 15, 5.9, 0.1, 0.55, 0], side: [-90, 5, 6.7, 0, 0.56, 0], wheel: [-152, 4, 3.7, -0.95, 0.42, 0.45]};
  const eye = {a: views[state.view].slice(), from: null, to: null, at: 0};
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

  function fit() {
    const w = stageEl.clientWidth, h = stageEl.clientHeight; if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); dirty = true;
  }
  new ResizeObserver(fit).observe(stageEl); fit();

  const place = (group, P, ref) => { group.position.set(0, P.z - ref, 0); group.rotation.set(P.roll, 0, -P.pitch); };
  const riders = (head, arm, P, mag) => {
    head.position.set(helmetRest.x + P.hx * mag, helmetRest.y + P.hz * mag, helmetRest.z - P.hy * mag);
    arm.rotation.set(P.m0 * mag, P.m2 * mag, -P.m1 * mag);
  };
  function draw(P, K, dt, now) {
    const stage = state.road === 'stage', mag = state.shake;
    const ref = stage ? stageRef[clamp(Math.round(P.t * RATE), 0, film.n - 1)] : 0;
    lookY += ((stage ? 0 : P.z) - lookY) * Math.min(1, dt ? dt * 2.5 : 1);
    place(car, P, ref); car.updateMatrixWorld(true);
    riders(helmet, mount, P, mag);
    ghost.visible = !!K;
    if (K) { place(ghost, K, ref); riders(ghostHelmet, ghostMount, K, mag); }
    spinAngle -= P.v * dt / R_TYRE;
    for (let i = 0; i < 4; i++) {
      const c = corners[i], hub = P['u' + i] - ref + R_TYRE - 0.012;
      c.g.position.y = hub; c.spin.rotation.z = spinAngle;
      c.shade.visible = !!K; if (K) c.shade.position.y = K['u' + i] - ref + R_TYRE - 0.012;
      c.lo.set(c.x, hub - 0.13, -c.s * (TR / 2 - 0.11)); c.hi.set(c.x, hub + 0.13, -c.s * (TR / 2 - 0.13));
      for (let k = 0; k < 4; k++) { c.w[k].copy(c.in[k]); car.localToWorld(c.w[k]); link(c.arms[k], c.w[k], k < 2 ? c.lo : c.hi); }
      c.foot.copy(c.w[0]).add(c.w[1]).multiplyScalar(0.5).lerp(c.lo, 0.72); c.t.copy(c.top); car.localToWorld(c.t);
      link(c.spring, c.t, c.foot); link(c.damper, c.t, c.foot);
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
    sun.target.position.set(0, lookY, 0); sun.position.set(3.5, 8 + lookY, 4.5);
    renderer.render(scene, cam);
  }
  const go = name => {
    const to = views[name].slice(); to[0] += Math.round((eye.a[0] - to[0]) / 360) * 360;
    if (reduce.matches) { eye.a = to; eye.to = null; } else { eye.from = eye.a.slice(); eye.to = to; eye.at = performance.now(); }
  };
  return {draw, go, busy: () => !!eye.to};
}

// ---- the scope: five rows from the road to the lens ---------------------------------------------------------------
const ROWS = [
  {key: 'road', name: 'Road under the front-left tyre', unit: 'mm', k: 1000, step: 10, digits: 0},
  {key: 'q0', name: 'Front-left suspension', unit: 'mm', k: 1000, step: 10, digits: 0},
  {key: 'accZ', name: 'Seat, up and down', unit: 'g', k: 1 / G, step: 0.25, digits: 2},
  {key: 'hz', name: 'Helmet, up and down', unit: 'mm', k: 1000, step: 2, digits: 1},
  {key: 'm1', name: 'Camera on its mount', unit: '°', k: 180 / Math.PI, step: 0.1, digits: 2},
];
const scopeEl = $('.scope-view'), sctx = scopeEl.getContext('2d'), SPAN = 2;
const INK = '#101210', MUTED = '#686e6b', LINE = '#5a9100', KEPT_LINE = '#8a9491', RULE = 'rgba(7,103,95,.22)', HAIR = 'rgba(7,103,95,.12)', PAPER = '#fdfdfd';
const SANS = '"OpenAI Sans","DM Sans",sans-serif', MONO = '"Geist Mono",ui-monospace,monospace';
let scopeW = 0, scopeH = 0, hoverX = null, dirty = true;
const calm = () => { for (const r of ROWS) r.half = r.step * 2; };
calm();
function fitScope() {
  const w = scopeEl.clientWidth, h = scopeEl.clientHeight, d = Math.min(devicePixelRatio || 1, 2);
  if (!w || !h) return;
  scopeW = w; scopeH = h; scopeEl.width = Math.round(w * d); scopeEl.height = Math.round(h * d); sctx.setTransform(d, 0, 0, d, 0, 0);
}
new ResizeObserver(() => { fitScope(); dirty = true; }).observe(scopeEl);
scopeEl.addEventListener('pointermove', e => { hoverX = e.clientX - scopeEl.getBoundingClientRect().left; dirty = true; });
for (const n of ['pointerleave', 'pointercancel']) scopeEl.addEventListener(n, () => { hoverX = null; dirty = true; });
const trim = (v, step) => v >= 10 || step >= 1 ? String(Math.round(v)) : v.toFixed(step < 0.2 ? 1 : 2).replace(/\.?0+$/, '');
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
  const hover = hoverX !== null && hoverX >= x0 && hoverX <= x1 && rec.n > 1 ? clamp(tStart + (hoverX - x0) / (x1 - x0) * SPAN, rec.t0, tEnd) : null;
  if (hover !== null) sample(hover, HOVER);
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
    text(m.text, x + (right ? -5 : 5), 11, label, MUTED, right ? 'right' : 'left', true);
  }
  for (let r = 0; r < rows; r++) {
    const R = ROWS[r], top = head + r * rh, mid = top + rh * 0.65, amp = rh * 0.27, a = rec[R.key];
    // the range follows the largest swing in view, in whole steps: out at once, back slowly
    let peak = 0; for (let i = iA; i <= iB; i++) { const v = Math.abs(a[i % CAP]) * R.k; if (v > peak) peak = v; }
    const want = Math.max(R.step * 2, Math.ceil(peak * 1.05 / R.step) * R.step);
    if (want > R.half) R.half = want; else if (want < R.half * 0.5) R.half = Math.max(want, R.half - R.step * 0.25);
    const Y = v => mid - clamp(v * R.k / R.half, -1.25, 1.25) * amp;
    c.lineWidth = 1;
    if (r || stage) { c.strokeStyle = RULE; c.beginPath(); c.moveTo(0, Math.round(top) + 0.5); c.lineTo(W, Math.round(top) + 0.5); c.stroke(); }
    c.strokeStyle = HAIR; c.beginPath(); c.moveTo(x0, Math.round(mid) + 0.5); c.lineTo(x1, Math.round(mid) + 0.5); c.stroke();
    if (iB > iA) {
      c.save(); c.beginPath(); c.rect(x0, top + 1, x1 - x0, rh - 1); c.clip();
      c.lineJoin = 'round'; c.lineCap = 'round'; c.lineWidth = 2;
      if (state.keys < RATE) {                                       // the kept poses and the straight lines between them
        const kA = Math.ceil(Math.max(tStart, rec.t0 + lo / RATE) * state.keys - 1e-6), kB = Math.floor(latest() * state.keys + 1e-6);
        c.strokeStyle = KEPT_LINE; c.beginPath();
        for (let k = kA; k <= kB; k++) { sample(k / state.keys, KA); const x = X(k / state.keys), y = Y(KA[R.key]); k === kA ? c.moveTo(x, y) : c.lineTo(x, y); }
        c.stroke();
        if (state.keys <= 60) { c.fillStyle = KEPT_LINE; for (let k = kA; k <= kB; k++) { sample(k / state.keys, KA); c.beginPath(); c.arc(X(k / state.keys), Y(KA[R.key]), state.keys === 24 ? 3 : 2, 0, 6.2832); c.fill(); } }
      }
      c.strokeStyle = LINE; c.beginPath();
      for (let i = iA; i <= iB; i++) { const x = X(rec.t0 + i / RATE), y = Y(a[i % CAP]); i === iA ? c.moveTo(x, y) : c.lineTo(x, y); }
      c.stroke();
      if (hover !== null) { c.fillStyle = LINE; c.strokeStyle = PAPER; c.lineWidth = 2; c.beginPath(); c.arc(X(hover), Y(HOVER[R.key]), 4.5, 0, 6.2832); c.fill(); c.stroke(); }
      c.restore();
    }
    text(R.name, x0, top + (small ? 14 : 16), label, INK, 'left', true);
    text('±' + trim(R.half, R.step) + ' ' + R.unit, x0 + c.measureText(R.name).width + 9, top + (small ? 14 : 16), tiny, MUTED, 'left', true);
    const v = (hover !== null ? HOVER[R.key] : rec.n ? a[(rec.n - 1) % CAP] : 0) * R.k, shown = Math.abs(v).toFixed(R.digits);
    text((v < 0 && +shown ? '−' : '') + shown, W - (small ? 17 : 24), mid + 5, `650 ${small ? 13 : 15}px ${MONO}`, INK, 'right');
    text(R.unit, W - (small ? 14 : 20), mid + 5, tiny, MUTED);
  }
  if (hover !== null) {
    const x = Math.round(X(hover)) + 0.5, right = x > x1 - 70;
    c.strokeStyle = MUTED; c.lineWidth = 1; c.beginPath(); c.moveTo(x, head); c.lineTo(x, H - foot); c.stroke();
    text(HOVER.t.toFixed(3) + ' s', x + (right ? -6 : 6), H - foot - 5, tiny, INK, right ? 'right' : 'left', true);
  }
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
  potholes: () => 'A hole or a raised patch every 11 m, left and right in turn.',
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
  if (!stage) { el.speed.value = kmh; el.speedNote.textContent = kmh + ' km/h'; el.speed.style.setProperty('--fill', (kmh - 40) / 85 * 100 + '%'); }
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
chips('road', state.road, v => { state.road = v; state.kmh = ROADS[v].kmh || 0; state.t = 0; calm(); startRoad(); });
chips('keys', state.keys, v => { state.keys = +v; });
chips('view', state.view, v => { state.view = v; view?.go(v); });
el.speed.addEventListener('input', () => { if (state.road === 'stage') return; state.kmh = +el.speed.value; vCar = state.kmh / 3.6; describe(); });
el.shake.checked = state.shake === 8;
el.shake.addEventListener('change', () => { state.shake = el.shake.checked ? 8 : 1; describe(); dirty = true; });
el.rate.addEventListener('click', () => { state.rate = state.rate === 1 ? 0.25 : state.rate === 0.25 ? 0.05 : 1; describe(); });
function setPlaying(on) {
  state.playing = on;
  el.play.innerHTML = `<svg viewBox="0 0 20 20" aria-hidden="true"><use href="#${on ? 'pause' : 'play'}"/></svg>`;
  el.play.title = on ? 'Pause' : 'Run'; el.play.setAttribute('aria-label', el.play.title);
}
el.play.addEventListener('click', () => setPlaying(!state.playing));
el.seek.addEventListener('input', () => { if (state.road !== 'stage' || !film) return; state.t = el.seek.valueAsNumber / 24; calm(); startRoad(); dirty = true; });
setPlaying(state.playing); describe();

let last = 0;
const shown = {};
const put = (node, key, value) => { if (shown[key] !== value) { shown[key] = value; node.textContent = value; } };
function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.1, (now - last) / 1000 || 0); last = now;
  if (!state.visible || document.hidden) return;
  const stage = state.road === 'stage';
  if (stage && !film) return;
  if (!rec.n) startRoad();
  if (view?.busy()) dirty = true;
  if (state.playing) advance(dt * state.rate); else if (!dirty) return;
  dirty = false;
  const td = Math.max(rec.t0, state.t - 1 / 24);                      // one film frame back, so the kept poses have both their ends
  sample(td, NOW);
  const K = state.keys < RATE && td - 1 / state.keys >= rec.t0 ? kept(td, state.keys, KEPT) : null;
  view?.draw(NOW, K, state.playing ? dt * state.rate : 0, now);
  drawScope(td);
  // the rail
  put(el.kmh, 'kmh', String(Math.round(NOW.v * 3.6)));
  put(el.records, 'records', (stage ? Math.round(td * RATE) : rec.n).toLocaleString('en-US'));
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

// Fetch the record and the picture when the chapter comes into view, or once the first screen has had its turn.
let started = false;
function begin() {
  if (started) return;
  started = true;
  loadFilm().catch(() => {                        // without the film's record the test roads still run
    root.classList.add('no-film');
    if (state.road === 'stage') root.querySelector('[data-road="tarmac"]').click();
  });
  makeView().then(v => { view = v; dirty = true; root.classList.add('has-view'); }).catch(() => root.classList.add('no-view'));
}
new IntersectionObserver(([e]) => {
  state.visible = e.isIntersecting; dirty = true; last = performance.now();
  if (e.isIntersecting) begin();
}).observe(root);
const later = () => setTimeout(begin, 3500);
if (document.readyState === 'complete') later(); else addEventListener('load', later, {once: true});
document.addEventListener('visibilitychange', () => { last = performance.now(); });
