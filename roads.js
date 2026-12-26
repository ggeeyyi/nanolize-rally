// Test roads for the ride laboratory: a table of heights on the film's own grid (5 cm along, 0.2 m across),
// each a loop so the car can drive it for as long as the page is open.
export const DS = 0.05, NY = 27, Y0 = -2.6, DY = 0.2;
const TAU = 2 * Math.PI;

function rng(seed) {
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
// Random roughness with a power-law spectrum, as ISO 8608 classes roads: g0 is the height spectrum in m^3 at
// 0.1 cycles a metre. Forty bands from a 25 m swell to 20 cm stones, each a whole number of cycles in the loop.
function roughness(H, ns, L, g0, power, seed) {
  const rand = rng(seed), count = 40, lo = Math.log(0.04), hi = Math.log(5);
  for (let i = 0; i < count; i++) {
    const n0 = Math.exp(lo + (hi - lo) * i / count), n1 = Math.exp(lo + (hi - lo) * (i + 1) / count);
    const n = Math.max(1, Math.round(Math.sqrt(n0 * n1) * L)) / L;
    const amp = Math.sqrt(2 * g0 * Math.pow(n / 0.1, -power) * (n1 - n0));
    const across = (rand() * 2 - 1) * Math.min(1.5, 0.7 * n), phase = rand() * TAU;
    for (let k = 0; k < ns; k++) {
      const a = TAU * n * k * DS + phase;
      for (let m = 0; m < NY; m++) H[k * NY + m] += amp * Math.sin(a + TAU * across * (Y0 + m * DY));
    }
  }
}
const bell = x => x <= -1 || x >= 1 ? 0 : 0.5 + 0.5 * Math.cos(Math.PI * x);
// A crest that rises over `up` metres and falls away over `down`.
const crest = (s, at, h, up, down) => h * Math.exp(-0.5 * ((s - at) / (s < at ? up : down)) ** 2);

export const RIPPLE = 0.9;       // metres between the washboard's crests
export const ROADS = {
  stage: {name: 'The film’s road', on: 'the film’s road', kmh: null},
  tarmac: {name: 'Wet tarmac', on: 'wet tarmac', L: 120, kmh: 100, make(H, ns, L) { roughness(H, ns, L, 64e-6, 2, 11); }},
  gravel: {name: 'Gravel', on: 'gravel', L: 120, kmh: 80, make(H, ns, L) { roughness(H, ns, L, 420e-6, 1.6, 5); }},
  washboard: {name: 'Washboard', on: 'washboard', L: 126, kmh: 45, make(H, ns, L) {
    roughness(H, ns, L, 16e-6, 2, 3);
    for (let k = 0; k < ns; k++) {
      const s = k * DS, a = 0.011 * (0.65 + 0.35 * Math.sin(TAU * s / 42)) * Math.sin(TAU * s / RIPPLE);
      for (let m = 0; m < NY; m++) H[k * NY + m] += a;
    }
  }},
  potholes: {name: 'Potholes', on: 'potholes', L: 132, kmh: 70, make(H, ns, L) {
    roughness(H, ns, L, 16e-6, 2, 7);
    for (let j = 0; j < 12; j++) {
      const at = 8 + 11 * j, side = j % 2 ? -0.81 : 0.81, patch = j % 3 === 2;
      for (let k = Math.floor((at - 1) / DS); k < (at + 1) / DS; k++) for (let m = 0; m < NY; m++) {
        const y = Y0 + m * DY, s = k * DS;
        H[(k % ns) * NY + m] += patch ? 0.035 * bell((s - at) / 0.3) : -0.06 * bell((s - at) / 0.42) * bell((y - side) / 0.55);
      }
    }
  }},
  brow: {name: 'Brow', on: 'a brow', L: 160, kmh: 110, make(H, ns, L) {
    roughness(H, ns, L, 16e-6, 2, 9);
    for (let k = 0; k < ns; k++) {
      const s = k * DS, a = crest(s, 44, 0.36, 5.2, 8) + crest(s, 122, 0.30, 4.6, 7.5);
      for (let m = 0; m < NY; m++) H[k * NY + m] += a;
    }
  }},
};

export function table(kind) {
  const road = ROADS[kind];
  if (road.H) return road;
  const ns = Math.round(road.L / DS), H = new Float32Array(ns * NY);
  road.make(H, ns, road.L);
  road.H = H; road.ns = ns;
  // running sums along the front-left tyre's line, for the half-second mean the scope takes away
  const m = Math.round((0.809 - Y0) / DY), sum = new Float64Array(ns + 1);
  for (let k = 0; k < ns; k++) sum[k + 1] = sum[k] + H[k * NY + m];
  road.sum = sum;
  return road;
}
export function height(road, s, y) {
  const ns = road.ns; let a = s / DS; a -= Math.floor(a / ns) * ns;
  let k = a | 0; const f = a - k; if (k >= ns) k = 0; const k1 = k + 1 === ns ? 0 : k + 1;
  const b = Math.min(NY - 1.001, Math.max(0, (y - Y0) / DY)), m = b | 0, g = b - m, H = road.H;
  return (H[k * NY + m] * (1 - g) + H[k * NY + m + 1] * g) * (1 - f) + (H[k1 * NY + m] * (1 - g) + H[k1 * NY + m + 1] * g) * f;
}
// The mean height along the front-left tyre's line over s ± half.
export function meanAlong(road, s, half) {
  const ns = road.ns, n = Math.max(1, Math.round(half / DS)), k = Math.round(s / DS);
  const part = i => { const w = Math.floor(i / ns), r = i - w * ns; return w * road.sum[ns] + road.sum[r]; };
  return (part(k + n) - part(k - n)) / (2 * n);
}
