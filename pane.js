// Rain on a pane, by the rules of the film's water simulation (water/wet.py in the source), stepped live.
// Lengths in metres; x to the right and y up the glass, seen from the dry side.

export const G = 9.81;
const CAPILLARY = Math.sqrt(0.072 / (1000 * G));      // 2.7 mm: a drop taller than about twice this flattens
const TAU = Math.PI * 2;

// the film's glass: a used pane with a thin oily film on it ("filmed"), and what its build asked for
export const GLASS = { contact: 65, slide: 5.2, film: 1.0, fan: 0.3, beadLife: [0.3, 1.0], minDrop: 1.0, rain: 5 };
export const BLADE = { width: 0.008, holds: 6e-7 };
// The pane's slope from level and its glass area are not in the film's record as such: its 125,692 landings, set
// against the car's speed, say 33 degrees and 1.19 m2 (tools/pane_check.mjs).
export const RAKE = 33.1 * Math.PI / 180;
export const MUD = [0.42, 0.31, 0.19];
export const ARRIVED = 0, BEAD = 1, RESIDUE = 2, RELEASE = 4, SPATTER = 6;

const slope = R => 4.1 * Math.max(R, 1e-3) ** -0.21;
/** Raindrops in a cubic metre of air that are d mm across or more (Marshall and Palmer). */
export const rainDensity = (R, d = 0) => R <= 0 ? 0 : 8000 / slope(R) * Math.exp(-slope(R) * d);
/** How fast a raindrop d mm across falls, m/s (Atlas, Srivastava and Sekhon). */
export const fallSpeed = d => Math.max(9.65 - 10.3 * Math.exp(-0.6 * d), 0.3);

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

/** A smooth field of 0..1 over a grid: one random value every `pitch` cells, blended between them. */
function noise2(ny, nx, pitch, rnd) {
  const my = (ny / pitch | 0) + 3, mx = (nx / pitch | 0) + 3, g = new Float32Array(my * mx);
  for (let k = 0; k < g.length; k++) g[k] = rnd();
  const out = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) {
    const fy = j / pitch, j0 = fy | 0, b0 = fy - j0, b = b0 * b0 * (3 - 2 * b0);
    for (let i = 0; i < nx; i++) {
      const fx = i / pitch, i0 = fx | 0, a0 = fx - i0, a = a0 * a0 * (3 - 2 * a0), k = j0 * mx + i0;
      out[j * nx + i] = (g[k] * (1 - a) + g[k + 1] * a) * (1 - b) + (g[k + mx] * (1 - a) + g[k + mx + 1] * a) * b;
    }
  }
  return out;
}

/** Thrown water as one sheet on a grid of cells: how thick it lies (h), how much dirt is in it (m), and the film
 *  of dirt it has left on the glass (D). It arrives as a front, is carried by gravity and air the faster the
 *  thicker it is, tears where it has become thin, and a blade takes all of it along. */
class Sheet {
  // The one rule here that is not the film's: water that stands taller than this is taken by the air as spray.
  // Without it the film's flow law lets water pile up without end where the air's push and gravity's pull meet.
  static TALLEST = 0.0025;

  constructor(pane, cell, rnd) {
    this.pane = pane; this.rnd = rnd;
    const nx = this.nx = Math.max(8, Math.round(pane.W / cell)), ny = this.ny = Math.max(8, Math.round(pane.H / cell));
    this.dx = pane.W / nx; this.dy = pane.H / ny;
    const n = this.n = nx * ny;
    this.h = new Float32Array(n); this.m = new Float32Array(n); this.D = new Float32Array(n);
    this.vx = new Float32Array(n); this.vy = new Float32Array(n); this.ue = new Float32Array(n); this.un = new Float32Array(n);
    this.dh = new Float32Array(n); this.dm = new Float32Array(n); this.moves = []; this.most = 4;
    this.on = new Uint8Array(n);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) this.on[j * nx + i] = pane.onAt((i + 0.5) * this.dx, (j + 0.5) * this.dy) ? 1 : 0;
    this.mob = noise2(ny, nx, 0.03 / this.dx, rnd);
    this.hb = noise2(ny, nx, 0.012 / this.dx, rnd);
    for (let k = 0; k < n; k++) {
      this.mob[k] = 0.55 + 0.9 * this.mob[k];
      this.hb[k] = 30e-6 * (pane.contact / 30) ** 1.5 * (0.4 + 1.4 * this.hb[k]);     // how thin it can lie before it tears
    }
    this.pull = 0.25 * pane.contact / 60;             // m/s at which a torn edge pulls back
    this.ks = 6.0;                                    // shear of the air on a wavy film
    this.px = null; this.py = null; this.pending = []; this.active = false; this.stamp = 0;
    this.ridgeV = 0; this.ridgeM = 0; this.strip = []; this.left = []; this.thrown = 0;
  }

  clear() {
    this.h.fill(0); this.m.fill(0); this.D.fill(0); this.px = this.py = null; this.pending = [];
    this.active = false; this.ridgeV = this.ridgeM = 0; this.strip.length = 0; this.stamp++;
  }

  thick(x, y) {
    const i = Math.min(this.nx - 1, Math.max(0, x / this.dx | 0)), j = Math.min(this.ny - 1, Math.max(0, y / this.dy | 0));
    return this.h[j * this.nx + i];
  }

  /** Water is thrown over the pane: a front that crosses it along `way` at 9 m/s. */
  throw(s, t) {
    const { nx, ny, dx, dy, n, rnd } = this, size = s.size ?? 0.4, strength = s.strength ?? 1, dirt = s.dirt ?? 0.7;
    let wx = s.way ? s.way[0] : (s.x <= 0.5 * this.pane.W ? 1 : -1), wy = s.way ? s.way[1] : 0.35;
    const wl = Math.hypot(wx, wy) || 1; wx /= wl; wy /= wl;
    const lobes = noise2(ny, nx, 0.06 / dx, rnd), ropes = noise2(ny, nx, 0.015 / dx, rnd), late = noise2(ny, nx, 0.04 / dx, rnd);
    const h0 = new Float32Array(n), ta = new Float32Array(n);
    let first = Infinity, left = 0;
    for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++, k++) {
      if (!this.on[k]) continue;
      const X = (i + 0.5) * dx - s.x, Y = (j + 0.5) * dy - s.y;
      let env = Math.min(1, Math.max(0, (1.15 - Math.hypot(X, Y) / Math.max(0.5 * size, 1e-6)) / 0.45));
      env = env * env * (3 - 2 * env);
      const v = 0.0012 * strength * env * (0.35 + 1.3 * lobes[k] ** 1.5) * (0.6 + 0.8 * ropes[k]);
      if (v <= 0) continue;
      h0[k] = v; left++;
      ta[k] = X * wx + Y * wy;
      if (ta[k] < first) first = ta[k];
    }
    if (!left) return;
    for (let k = 0; k < n; k++) if (h0[k] > 0) ta[k] = t + (ta[k] - first) / 9 + 0.02 * late[k];
    this.pending.push({ ta, h0, dirt, wx: wx * 1.2 * strength, wy: wy * 1.2 * strength, left });
    this.thrown++;
  }

  arrive(t1) {
    for (const p of this.pending) {
      for (let k = 0; k < this.n; k++) {
        if (p.h0[k] > 0 && p.ta[k] <= t1) {
          this.h[k] += p.h0[k]; this.m[k] += p.h0[k] * p.dirt;
          if (!this.px) { this.px = new Float32Array(this.n); this.py = new Float32Array(this.n); }
          this.px[k] = p.wx; this.py[k] = p.wy;
          p.h0[k] = 0; p.left--; this.active = true;
        }
      }
    }
    if (this.pending.length) this.pending = this.pending.filter(p => p.left > 0);
  }

  /** One step. Returns the droplets the sheet left behind in it: x, y, volume, dirt, four numbers each. */
  step(t1, dt, gx, gy, ux, uy) {
    const left = this.left; left.length = 0;
    this.arrive(t1);
    if (!this.active) return left;
    const { h, m, D, vx, vy, ue, un, dh, dm, on, mob, hb, nx, ny, n, dx, dy } = this;
    const U = Math.hypot(ux, uy), cap = Math.max(0.07 * U, 1e-6), inv = cap / Math.max(U, 1e-6), kU = this.ks * U * U / cap;
    const px = this.px, py = this.py;
    let vm = 0, pm = 0, i0 = nx, i1 = -1, j0 = ny, j1 = -1;
    // gravity moves a thin film as the square of its thickness, a thick one much less; the air drags a film in
    // proportion to its thickness, up to the few hundredths of its own speed at which wind drives any water
    for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++, k++) {
      const hk = h[k];
      if (hk > 0) {
        const q4 = hk / 4e-4, kg = 3.3e5 * hk / (1 + q4 * Math.sqrt(q4)), z = kU * hk, ka = (z < 3 ? z * (27 + z * z) / (27 + 9 * z * z) : 1) * inv;      // tanh(z), to a fiftieth
        let a = mob[k] * (hk * kg * gx + ka * ux), b = mob[k] * (hk * kg * gy + ka * uy);
        if (px) { a += px[k]; b += py[k]; }
        vx[k] = a; vy[k] = b;
        const q = Math.max(Math.abs(a), Math.abs(b));
        if (q > vm) vm = q;
        if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j;
      } else { vx[k] = 0; vy[k] = 0; }
    }
    if (px) {                                         // the way thrown water still goes by itself
      const f = Math.exp(-dt / 0.12);
      for (let k = 0; k < n; k++) { px[k] *= f; py[k] *= f; const q = Math.max(Math.abs(px[k]), Math.abs(py[k])); if (q > pm) pm = q; }
      if (pm < 0.02) this.px = this.py = null;
    }
    for (const k of this.strip) { vx[k] = 0; vy[k] = 0; }     // a blade is a wall: nothing flows where it has just been
    const least = Math.min(dx, dy), sub = Math.min(this.most, Math.max(1, Math.ceil(vm * dt / (0.45 * least)))), lim = 0.45 * least * sub / dt;
    i0 = Math.max(0, i0 - 1); j0 = Math.max(0, j0 - 1); i1 = Math.min(nx - 1, i1 + 1); j1 = Math.min(ny - 1, j1 + 1);
    for (let j = j0; j <= j1; j++) for (let i = i0, k = j * nx + i0; i <= i1; i++, k++) {       // how fast it crosses each cell's right and upper side
      let a = vx[k], b = vy[k];
      if (vm > lim) { a = vx[k] = Math.max(-lim, Math.min(lim, a)); b = vy[k] = Math.max(-lim, Math.min(lim, b)); }
      ue[k] = i < nx - 1 ? 0.5 * (a + Math.max(-lim, Math.min(lim, vx[k + 1]))) : Math.max(a, 0);
      un[k] = j < ny - 1 ? 0.5 * (b + Math.max(-lim, Math.min(lim, vy[k + nx]))) : Math.max(b, 0);
    }
    const ds = dt / sub, sx = ds / dx, sy = ds / dy;
    for (let s = 0; s < sub; s++) {                   // each cell gives to the one the water goes to
      for (let j = j0; j <= j1; j++) for (let i = i0, k = j * nx + i0; i <= i1; i++, k++) {
        let u = ue[k];
        if (u !== 0) {
          if (i === nx - 1) { dh[k] -= h[k] * u * sx; dm[k] -= m[k] * u * sx; }        // over the edge: it has left the pane
          else { const from = u > 0 ? k : k + 1, fh = h[from] * u * sx, fm = m[from] * u * sx; dh[k] -= fh; dh[k + 1] += fh; dm[k] -= fm; dm[k + 1] += fm; }
        }
        u = un[k];
        if (u !== 0) {
          if (j === ny - 1) { dh[k] -= h[k] * u * sy; dm[k] -= m[k] * u * sy; }
          else { const from = u > 0 ? k : k + nx, fh = h[from] * u * sy, fm = m[from] * u * sy; dh[k] -= fh; dh[k + nx] += fh; dm[k] -= fm; dm[k + nx] += fm; }
        }
        if (i === 0 && vx[k] < 0) { dh[k] += h[k] * vx[k] * sx; dm[k] += m[k] * vx[k] * sx; }
        if (j === 0 && vy[k] < 0) { dh[k] += h[k] * vy[k] * sy; dm[k] += m[k] * vy[k] * sy; }
      }
      for (let j = j0; j <= j1; j++) for (let i = i0, k = j * nx + i0; i <= i1; i++, k++) {
        let v = h[k] + dh[k], w = m[k] + dm[k];
        dh[k] = 0; dm[k] = 0;
        if (!(v > 0) || !on[k]) { v = 0; w = 0; }
        else if (v > Sheet.TALLEST) { w *= Sheet.TALLEST / v; v = Sheet.TALLEST; }      // not in the film: see TALLEST
        h[k] = v; m[k] = w > 0 ? w : 0;
      }
    }
    for (const k of this.strip) {                     // what ran in behind the blade all the same goes with it
      this.ridgeV += h[k] * dx * dy; this.ridgeM += m[k] * dx * dy; h[k] = 0; m[k] = 0;
    }
    if (this.ridgeV > 3e-6) { this.ridgeM *= 3e-6 / this.ridgeV; this.ridgeV = 3e-6; }
    this.strip.length = 0;
    // where it has become thin it tears: the water is pulled into the thicker water beside it, which is how a rim
    // grows; a thin patch with nothing thicker beside it stays as droplets
    const share = Math.min(1, this.pull * dt / least), moves = this.moves;
    moves.length = 0;
    let top = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0, k = j * nx + i0; i <= i1; i++, k++) {
      const hk = h[k];
      if (hk <= 0) continue;
      if (hk < 2e-6) { D[k] = Math.min(1, D[k] + 0.3 * m[k] / hk); h[k] = 0; m[k] = 0; continue; }      // it has dried to a film of dirt
      if (hk > top) top = hk;
      if (hk >= hb[k]) continue;
      const e = i < nx - 1 ? h[k + 1] : 0, w = i > 0 ? h[k - 1] : 0, nn = j < ny - 1 ? h[k + nx] : 0, ss = j > 0 ? h[k - nx] : 0;
      if (!(Math.min(e, w, nn, ss) <= 0 || hk < 0.35 * hb[k])) continue;      // it tears from its edge and its thinnest spots
      let best = k + 1, hn = e;
      if (w > hn) { hn = w; best = k - 1; }
      if (nn > hn) { hn = nn; best = k + nx; }
      if (ss > hn) { hn = ss; best = k - nx; }
      moves.push(k, hn > hk ? best : -1);
    }
    for (let q = 0; q < moves.length; q += 2) {
      const k = moves[q], to = moves[q + 1];
      if (!(h[k] > 0)) continue;
      const c = m[k] / h[k];
      if (to >= 0) {
        const mh = h[k] * share, mm = m[k] * share;
        D[k] = Math.min(1, D[k] + 0.15 * share * c);
        h[k] -= mh; m[k] -= 0.7 * mm; h[to] += mh; m[to] += 0.7 * mm;      // some of the dirt stays on the glass
      } else {
        left.push((k % nx + 0.5) * dx, ((k / nx | 0) + 0.5) * dy, h[k] * dx * dy, Math.min(1, c));
        D[k] = Math.min(1, D[k] + 0.3 * c); h[k] = 0; m[k] = 0;
      }
    }
    this.active = top > 0 || this.pending.length > 0;
    this.stamp++;
    return left;
  }

  /** A blade goes from a0-b0 to a1-b1 in this step: it takes the thrown water it passes along, and most of the film. */
  sweep(a0x, a0y, b0x, b0y, a1x, a1y, b1x, b1y) {
    const { nx, ny, dx, dy, h, m, D, on } = this;
    const i0 = Math.max(0, (Math.min(a0x, b0x, a1x, b1x) / dx | 0) - 2), i1 = Math.min(nx, (Math.max(a0x, b0x, a1x, b1x) / dx | 0) + 3);
    const j0 = Math.max(0, (Math.min(a0y, b0y, a1y, b1y) / dy | 0) - 2), j1 = Math.min(ny, (Math.max(a0y, b0y, a1y, b1y) / dy | 0) + 3);
    let any = false;
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
      const k = j * nx + i;
      if (!on[k]) continue;
      const X = (i + 0.5) * dx, Y = (j + 0.5) * dy;
      const s0 = (b0x - a0x) * (Y - a0y) - (b0y - a0y) * (X - a0x), s1 = (b1x - a1x) * (Y - a1y) - (b1y - a1y) * (X - a1x);
      if (s0 * s1 > 0 || s0 === s1) continue;
      const f = s0 / (s0 - s1), ax = a0x + f * (a1x - a0x), ay = a0y + f * (a1y - a0y), bx = b0x + f * (b1x - b0x), by = b0y + f * (b1y - b0y);
      const u = ((X - ax) * (bx - ax) + (Y - ay) * (by - ay)) / Math.max((bx - ax) ** 2 + (by - ay) ** 2, 1e-12);
      if (u < 0 || u > 1) continue;
      this.strip.push(k);
      if (D[k] > 0) { D[k] *= 0.3; any = true; }      // each stroke takes most of the film of dirt with it
      if (h[k] > 0) { this.ridgeV += h[k] * dx * dy; this.ridgeM += m[k] * dx * dy; h[k] = 0; m[k] = 0; any = true; }
    }
    // the water goes before the blade; it holds a few millilitres, the rest is flung off its end
    if (this.ridgeV > 3e-6) { this.ridgeM *= 3e-6 / this.ridgeV; this.ridgeV = 3e-6; }
    if (any) this.stamp++;
  }

  /** The blade turns round or stops: the line of water it pushed stays as a line of dirt. */
  strokeEnd(ax, ay, bx, by, sign) {
    this.strip.length = 0;
    const cv = this.ridgeV, cm = this.ridgeM;
    this.ridgeV = this.ridgeM = 0;
    if (cv <= 0) return;
    const { nx, ny, dx, dy } = this, L = Math.hypot(bx - ax, by - ay) || 1e-6, far = 1.6 * Math.max(dx, dy), cells = [];
    for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++, k++) {
      if (!this.on[k]) continue;
      const X = (i + 0.5) * dx, Y = (j + 0.5) * dy, ahead = sign * ((bx - ax) * (Y - ay) - (by - ay) * (X - ax)) / L;
      if (ahead <= 0 || ahead > far) continue;
      const u = ((X - ax) * (bx - ax) + (Y - ay) * (by - ay)) / (L * L);
      if (u >= 0 && u <= 1) cells.push(k);
    }
    for (const k of cells) {
      this.h[k] += cv / (cells.length * dx * dy); this.m[k] += cm / (cells.length * dx * dy);
      this.D[k] = Math.min(1, this.D[k] + 0.6 * cm / cv);
    }
    if (cells.length) { this.active = true; this.stamp++; }
  }

  /** The sheet as bytes for a texture, softened as the film softens it: thickness (root of h over 3 mm), share of dirt, film of dirt. */
  pack(out) {
    const { nx, ny, h, m, D } = this;
    const at = (a, i, j) => a[Math.min(ny - 1, Math.max(0, j)) * nx + Math.min(nx - 1, Math.max(0, i))];
    for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++, k++) {
      let H = 0, M = 0, F = 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const w = (a ? 1 : 2) * (b ? 1 : 2);
        H += w * at(h, i + a, j + b); M += w * at(m, i + a, j + b); F += w * at(D, i + a, j + b);
      }
      H /= 16; M /= 16; F /= 16;
      out[4 * k] = H < 4e-6 ? 0 : Math.min(255, Math.sqrt(H / 3e-3) * 255 + 0.5);
      out[4 * k + 1] = H > 0 ? Math.min(255, M / H * 255 + 0.5) : 0;
      out[4 * k + 2] = Math.min(255, F * 255 + 0.5);
      out[4 * k + 3] = 255;
    }
    return out;
  }
}

export class Pane {
  /** W, H: the pane's size. mask: {nx, ny, data} saying where there is glass (default: all of it).
   *  rake: the pane's slope, radians from level. cap: the most drops that are kept at once. */
  constructor({ W, H, mask = null, rake = RAKE, seed = 11, cap = 48000, tracks = 16384, cell = 0.007, glass = GLASS } = {}) {
    this.W = W; this.H = H; this.mask = mask; this.rake = rake; this.cap = cap;
    this.rnd = mulberry(seed);
    this.contact = glass.contact; this.fan = glass.fan; this.film = glass.film; this.beadLife = glass.beadLife; this.minDrop = glass.minDrop;
    const th = glass.contact * Math.PI / 180;
    this.cTh = Math.PI * (2 - 3 * Math.cos(th) + Math.cos(th) ** 3) / (3 * Math.sin(th) ** 3);      // volume of a cap = cTh r^3
    this.tanH = Math.tan(th / 2); this.hMax = 2 * CAPILLARY * Math.sin(th / 2); this.rFlat = this.hMax / this.tanH;
    this.cRet = G * (glass.slide / 2000) ** 2;        // what holds a drop: an acceleration of cRet / r^2
    this.kAir = 1.0e-4; this.vGain = 3e3; this.vMax = 1.5; this.shedH = 12e-6; this.holdDyn = 0.6;
    this.volGone = this.volume(0.0003);               // a running drop that has less left than this is gone
    this.accX = this.accY = this.airX = this.airY = this.airTan = 0;
    // the drops
    const F = () => new Float32Array(cap);
    this.x = F(); this.y = F(); this.r = F(); this.vol = F(); this.hx = F(); this.hy = F(); this.speed = F(); this.gone = F();
    this.beadGap = F(); this.trackGap = F(); this.jit = F(); this.ph1 = F(); this.ph2 = F(); this.life = F(); this.dirty = F(); this.born = F();
    this.kind = new Uint8Array(cap); this.alive = new Uint8Array(cap); this.run = new Uint8Array(cap);
    this.next = new Int32Array(cap); this.prev = new Int32Array(cap); this.cellOf = new Int32Array(cap);
    this.free = []; this.hi = 0; this.live = 0; this.rMax = 0.001;
    this.CS = 0.004; this.gx = Math.ceil(W / this.CS) + 1; this.gy = Math.ceil(H / this.CS) + 1;
    this.head = new Int32Array(this.gx * this.gy).fill(-1);
    this.hits = [];
    // what running drops and blades leave: thin strips of film that are gone within the second
    this.TN = tracks; this.tk = new Float32Array(tracks * 8); this.tkAt = 0; this.tkLive = 0;
    this.sheet = new Sheet(this, cell, this.rnd);
    let area = 0;
    for (let k = 0; k < this.sheet.n; k++) area += this.sheet.on[k];
    this.area = area * this.sheet.dx * this.sheet.dy;
    // the world round it
    this.t = 0; this.rain = glass.rain; this.kmh = 100; this.lateral = 0; this.maxRate = 4500;
    this.blades = []; this.count = { landed: 0, leftOut: 0, wiped: 0, ranOff: 0, merged: 0 };
    this.water = 0; this.running = 0;
  }

  onAt(x, y) {
    if (x < 0 || x > this.W || y < 0 || y > this.H) return false;
    const m = this.mask;
    if (!m) return true;
    return m.data[Math.min(m.ny - 1, y / this.H * m.ny | 0) * m.nx + Math.min(m.nx - 1, x / this.W * m.nx | 0)] !== 0;
  }
  radius(vol) { const r = Math.cbrt(vol / this.cTh); return r <= this.rFlat ? r : Math.sqrt(vol / (this.cTh * this.rFlat)); }
  volume(r) { return r <= this.rFlat ? this.cTh * r ** 3 : this.cTh * this.rFlat * r * r; }
  /** The air's hold on a drop of contact radius r: a small drop lies inside the slow air on the glass and feels less of it. */
  airK(r) { return this.kAir * Math.min(5, Math.pow(r / 0.0009, 1.1)) / r; }

  /** How many drops a second this rain lands on the pane at this speed, and the smallest drop that is followed. */
  arrivals(rain = this.rain, kmh = this.kmh) {
    const V = kmh / 3.6, L = slope(rain), sin = Math.sin(this.rake), cos = Math.cos(this.rake);
    const mean = d0 => { let s = 0; for (let q = 0; q < 24; q++) s += fallSpeed(Math.min(6, d0 - Math.log(1 - (q + 0.5) / 24) / L)); return s / 24; };
    const rate = d0 => rainDensity(rain, d0) * this.area * (V * sin + mean(d0) * cos);
    let d = this.minDrop;
    const r0 = rate(d);
    if (r0 > this.maxRate) d += Math.log(r0 / this.maxRate) / L;     // too many to follow: the smallest are left out
    return { rate: rate(d), from: d, all: r0 };
  }

  link(i) {
    const c = Math.min(this.gy - 1, Math.max(0, this.y[i] / this.CS | 0)) * this.gx + Math.min(this.gx - 1, Math.max(0, this.x[i] / this.CS | 0));
    this.cellOf[i] = c; this.prev[i] = -1; this.next[i] = this.head[c];
    if (this.head[c] >= 0) this.prev[this.head[c]] = i;
    this.head[c] = i;
  }
  unlink(i) {
    const p = this.prev[i], n = this.next[i];
    if (p >= 0) this.next[p] = n; else this.head[this.cellOf[i]] = n;
    if (n >= 0) this.prev[n] = p;
  }
  /** The drops that a drop of radius r at (x, y) lies on. */
  touch(x, y, r, me = -1) {
    const out = this.hits; out.length = 0;
    const reach = r + this.rMax, CS = this.CS, gx = this.gx;
    const i0 = Math.max(0, (x - reach) / CS | 0), i1 = Math.min(gx - 1, (x + reach) / CS | 0);
    const j0 = Math.max(0, (y - reach) / CS | 0), j1 = Math.min(this.gy - 1, (y + reach) / CS | 0);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      for (let k = this.head[j * gx + i]; k >= 0; k = this.next[k]) {
        if (k === me) continue;
        const dx = this.x[k] - x, dy = this.y[k] - y, rr = r + this.r[k];
        if (dx * dx + dy * dy < rr * rr) out.push(k);
      }
    }
    return out;
  }

  kill(i) { this.unlink(i); this.alive[i] = 0; this.free.push(i); this.live--; }

  make(x, y, vol, kind, dirty = 0, run = 0) {
    let i;
    if (this.free.length) i = this.free.pop(); else if (this.hi < this.cap) i = this.hi++; else return -1;
    const rnd = this.rnd, r = this.radius(vol);
    this.x[i] = x; this.y[i] = y; this.vol[i] = vol; this.r[i] = r; this.dirty[i] = dirty; this.kind[i] = kind;
    this.speed[i] = 0; this.gone[i] = 0; this.beadGap[i] = 0; this.trackGap[i] = 0; this.born[i] = this.t;
    this.jit[i] = 0.75 + 0.5 * rnd(); this.ph1[i] = TAU * rnd(); this.ph2[i] = TAU * rnd();
    this.life[i] = kind === BEAD || kind === RESIDUE          // fine beads dry away, sooner in air that moves
      ? this.t + (this.beadLife[0] + (this.beadLife[1] - this.beadLife[0]) * rnd()) / (1 + this.airTan / 10) : Infinity;
    this.alive[i] = 1; this.run[i] = run;
    this.drive(x, r);
    const mag = Math.hypot(this.dAx, this.dAy);
    if (mag > 1e-6) { this.hx[i] = this.dAx / mag; this.hy[i] = this.dAy / mag; } else { const an = TAU * rnd(); this.hx[i] = Math.cos(an); this.hy[i] = Math.sin(an); }
    if (r > this.rMax) this.rMax = r;
    this.link(i); this.live++;
    return i;
  }

  /** Put water down at (x, y): it takes up whatever it lands on, and is one drop afterwards. */
  place(x, y, vol, kind, dirty = 0) {
    let run = 0, hosts = this.touch(x, y, this.radius(vol));
    for (let pass = 0; pass < 4 && hosts.length; pass++) {
      for (const h of hosts) {
        const w = this.vol[h];
        x = (x * vol + this.x[h] * w) / (vol + w); y = (y * vol + this.y[h] * w) / (vol + w);
        dirty = (dirty * vol + this.dirty[h] * w) / (vol + w);
        vol += w; run = run || this.run[h];
        this.kill(h); this.count.merged++;
      }
      hosts = this.touch(x, y, this.radius(vol));
    }
    return this.make(Math.min(Math.max(x, 0), this.W), Math.min(Math.max(y, 0), this.H), vol, kind, dirty, run);
  }

  /** The acceleration that pulls and pushes a drop of radius r at x along the pane; the air parts over the pane,
   *  outward on either side of its middle. Left in dAx, dAy. */
  drive(x, r) {
    const ux = this.airX + this.fan * (2 * x / this.W - 1) * this.airTan, uy = this.airY;
    const ka = this.airK(Math.max(r, 1e-5)) * Math.hypot(ux, uy);
    this.dAx = this.accX + ka * ux; this.dAy = this.accY + ka * uy;
  }

  track(x, y, hx, hy, len, wid, life, dirty) {
    const o = this.tkAt * 8, a = this.tk;         // x, y, which way it lies, how long, how wide, from when, until when, how dirty
    a[o] = x; a[o + 1] = y; a[o + 2] = Math.atan2(hy, hx); a[o + 3] = len; a[o + 4] = wid; a[o + 5] = this.t; a[o + 6] = this.t + life; a[o + 7] = dirty;
    this.tkAt = (this.tkAt + 1) % this.TN;
  }

  /** Blades for the coming step: [[ax, ay, bx, by], ...], the two ends of each piece of rubber on the glass (or none). */
  setBlades(list) {
    if (!list || !list.length) { for (const b of this.blades) if (b.sign) this.strokeEnd(b, b.a0x, b.a0y, b.b0x, b.b0y); this.blades.length = 0; return; }
    while (this.blades.length < list.length) {
      const n = 12, rnd = this.rnd, b = { sign: 0, idle: 0, carries: 0, last: -1e9, fresh: true, pos: [], wgt: [], need: [], gone: new Float32Array(n) };
      for (let q = 0; q < n; q++) { b.pos.push(0.04 + 0.92 * rnd()); b.wgt.push(0.3 + 0.7 * rnd() ** 2); b.need.push(0.008 + 0.012 * rnd()); }
      this.blades.push(b);
    }
    list.forEach((p, s) => { const b = this.blades[s]; b.a1x = p[0]; b.a1y = p[1]; b.b1x = p[2]; b.b1y = p[3]; });
  }

  strokeEnd(b, ax, ay, bx, by) {
    const L = Math.hypot(bx - ax, by - ay) || 1e-6, nx = -(by - ay) / L, ny = (bx - ax) / L, rnd = this.rnd;
    // the water it carried is let go along it and runs off
    const vb = Math.floor(b.carries / 2e-8) * 2e-8;
    b.carries = 0;
    if (vb > 2e-9) {
      const n = Math.min(14, Math.max(3, vb / 4e-8 | 0)), w = [];
      let sum = 0;
      for (let q = 0; q < n; q++) { w.push(0.4 + rnd()); sum += w[q]; }
      for (let q = 0; q < n; q++) {
        const u = 0.06 + 0.88 * rnd(), off = b.sign * (0.002 + 0.004 * rnd()), px = ax + u * (bx - ax) + nx * off, py = ay + u * (by - ay) + ny * off;
        if (this.onAt(px, py)) this.place(px, py, vb * w[q] / sum, RELEASE, 0);
      }
    }
    this.sheet.strokeEnd(ax, ay, bx, by, b.sign);
    b.sign = 0;
  }

  sweep(b, dt) {
    if (b.fresh) { b.fresh = false; b.a0x = b.a1x; b.a0y = b.a1y; b.b0x = b.b1x; b.b0y = b.b1y; return; }
    let { a0x, a0y, b0x, b0y, a1x, a1y, b1x, b1y } = b;
    b.a0x = a1x; b.a0y = a1y; b.b0x = b1x; b.b0y = b1y;
    const ex = b0x - a0x, ey = b0y - a0y, L = Math.hypot(ex, ey);
    if (L < 1e-6) return;
    const nx = -ey / L, ny = ex / L, vn = (0.5 * (a1x + b1x - a0x - b0x) * nx + 0.5 * (a1y + b1y - a0y - b0y) * ny) / dt;
    const sign = Math.abs(vn) < 0.01 ? 0 : vn > 0 ? 1 : -1, t = this.t;
    if (!sign) { b.idle += dt; if (b.sign && b.idle > 0.08) this.strokeEnd(b, a0x, a0y, b0x, b0y); return; }
    b.idle = 0;
    if (b.sign && sign !== b.sign) this.strokeEnd(b, a0x, a0y, b0x, b0y);
    b.sign = sign;
    const lx = nx * sign * 0.5 * BLADE.width, ly = ny * sign * 0.5 * BLADE.width;      // the edge that goes first takes the drop
    a0x += lx; b0x += lx; a1x += lx; b1x += lx; a0y += ly; b0y += ly; a1y += ly; b1y += ly;
    this.sheet.sweep(a0x, a0y, b0x, b0y, a1x, a1y, b1x, b1y);
    const pad = this.rMax + 0.002, x0 = Math.min(a0x, b0x, a1x, b1x) - pad, x1 = Math.max(a0x, b0x, a1x, b1x) + pad;
    const y0 = Math.min(a0y, b0y, a1y, b1y) - pad, y1 = Math.max(a0y, b0y, a1y, b1y) + pad;
    const crossed = (px, py, r) => {
      const s0 = (b0x - a0x) * (py - a0y) - (b0y - a0y) * (px - a0x), s1 = (b1x - a1x) * (py - a1y) - (b1y - a1y) * (px - a1x);
      if (s0 * s1 > 0 || s0 === s1) return false;
      const f = s0 / (s0 - s1), ax = a0x + f * (a1x - a0x), ay = a0y + f * (a1y - a0y), bx = b0x + f * (b1x - b0x), by = b0y + f * (b1y - b0y);
      const ll = Math.max((bx - ax) ** 2 + (by - ay) ** 2, 1e-12), u = ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / ll, q = r / Math.sqrt(ll);
      return u >= -q && u <= 1 + q;
    };
    const { x, y, alive } = this;
    for (let i = 0; i < this.hi; i++) {
      if (!alive[i] || x[i] < x0 || x[i] > x1 || y[i] < y0 || y[i] > y1 || !crossed(x[i], y[i], this.r[i])) continue;
      b.carries = Math.min(b.carries + this.vol[i], BLADE.holds);      // the blade carries at most 0.6 ml: the rest runs off its ends
      b.last = t; this.count.wiped++;
      this.kill(i);
    }
    const tk = this.tk;                               // it takes trails and film with it, as it takes drops
    for (let o = 0; o < tk.length; o += 8) {
      if (tk[o + 6] <= t || tk[o] < x0 || tk[o] > x1 || tk[o + 1] < y0 || tk[o + 1] > y1) continue;
      if (crossed(tk[o], tk[o + 1], 0)) tk[o + 6] = t;
    }
    if (t - b.last > 0.6 || this.film <= 0) return;   // a blade on a dry pane leaves nothing
    // behind the blade: fine lines along its way where the rubber is worn, gone within the second, and a few beads
    const rnd = this.rnd;
    for (let q = 0; q < b.pos.length; q++) {
      const u = b.pos[q], p0x = a0x + u * (b0x - a0x), p0y = a0y + u * (b0y - a0y), p1x = a1x + u * (b1x - a1x), p1y = a1y + u * (b1y - a1y);
      const d = Math.hypot(p1x - p0x, p1y - p0y);
      b.gone[q] += d;
      if (b.gone[q] < b.need[q] || d <= 0) continue;
      const ln = b.gone[q], hx = (p1x - p0x) / d, hy = (p1y - p0y) / d, mx = p1x - hx * ln / 2, my = p1y - hy * ln / 2;
      b.gone[q] = 0;
      if (!this.onAt(mx, my)) continue;
      const w = (0.00015 + 0.0005 * rnd()) * b.wgt[q];
      this.track(mx, my, hx, hy, ln, w, (0.25 + 0.6 * rnd()) * this.film, 0);
      if (rnd() < 0.22 * b.wgt[q]) {
        const rb = 0.00018 + 0.0003 * rnd();
        if (!this.touch(mx, my, rb).length) this.make(mx, my, this.volume(rb), RESIDUE, 0);
      }
    }
  }

  /** Water thrown over the pane: at (x, y), `size` metres across, strength 0..1 (1: a good millimetre thick), dirt 0..1. */
  splash(s) {
    const size = s.size ?? 0.4, strength = s.strength ?? 1, dirt = s.dirt ?? 0.7, rnd = this.rnd;
    this.sheet.throw(s, this.t);
    for (let q = 0; q < (160 * strength | 0); q++) {  // and what flies with it
      const an = TAU * rnd(), rr = 0.55 * size * Math.abs(Math.sqrt(-2 * Math.log(Math.max(rnd(), 1e-12))) * Math.cos(TAU * rnd()));
      const px = s.x + rr * Math.cos(an), py = s.y + rr * Math.sin(an);
      if (this.onAt(px, py)) this.place(px, py, this.volume(0.0005 + 0.002 * rnd() ** 2), SPATTER, dirt);
    }
  }

  clear() {
    for (let i = 0; i < this.hi; i++) if (this.alive[i]) this.kill(i);
    this.hi = 0; this.free.length = 0; this.head.fill(-1); this.tk.fill(0); this.sheet.clear();
  }

  step(dt) {
    const t = this.t, t1 = t + dt, rnd = this.rnd, V = this.kmh / 3.6;
    const sin = Math.sin(this.rake), cos = Math.cos(this.rake);
    // gravity as the pane feels it and the air past it, along the glass
    const accX = this.accX = this.lateral, accY = this.accY = -G * sin, aMag = Math.hypot(accX, accY);
    const airX = this.airX = 0, airY = this.airY = V * cos, air2 = airX * airX + airY * airY, airTan = this.airTan = Math.sqrt(air2);
    const { x, y, r, vol, alive, run, cRet, holdDyn, shedH } = this;
    let rMax = 0.0005, water = 0, running = 0;
    for (let i = 0; i < this.hi; i++) {
      if (!alive[i]) continue;
      if (this.life[i] < t1) { this.kill(i); continue; }      // beads dry away
      let ri = r[i];
      if (!run[i]) {                                  // a drop that sits: does it let go?
        const rr = ri * ri, ak = this.airK(Math.max(ri, 1e-5));
        if (rr * aMag + ak * air2 * rr > cRet) {
          const ka = ak * airTan, ax = accX + ka * airX, ay = accY + ka * airY;
          if (Math.hypot(ax, ay) > cRet / rr) run[i] = 1;
        }
      } else {                                        // a drop that runs
        this.drive(x[i], ri);
        const ax = this.dAx, ay = this.dAy, mag = Math.hypot(ax, ay), hold = holdDyn * cRet / (ri * ri);
        if (mag <= hold) { run[i] = 0; this.speed[i] = 0; }
        else {
          const v = Math.min(this.vMax, this.vGain * ri * ri * Math.min(1, (ri / 0.002) ** 2) * (mag - hold)) * this.jit[i];
          const s = this.gone[i], wob = (0.30 * Math.sin(s / (9 * ri) + this.ph1[i]) + 0.18 * Math.sin(s / (3.7 * ri) + this.ph2[i])) * Math.min(1, aMag * 0.6 / mag + 0.25);
          const cw = Math.cos(wob), sw = Math.sin(wob), hx = (ax * cw - ay * sw) / mag, hy = (ax * sw + ay * cw) / mag, step = v * dt;
          const nx = x[i] + hx * step, ny = y[i] + hy * step;
          if (!this.onAt(nx, ny)) { this.kill(i); this.count.ranOff++; continue; }      // it runs off the pane
          this.unlink(i);
          x[i] = nx; y[i] = ny; this.gone[i] = s + step; this.hx[i] = hx; this.hy[i] = hy; this.speed[i] = v;
          this.link(i);
          for (const h of this.touch(nx, ny, ri, i)) {         // what lies in its way becomes part of it
            const w = vol[h];
            this.dirty[i] = (this.dirty[i] * vol[i] + this.dirty[h] * w) / (vol[i] + w);
            vol[i] += w; this.kill(h); this.count.merged++;
          }
          vol[i] -= shedH * 2 * ri * step;            // the film it leaves
          this.beadGap[i] += step; this.trackGap[i] += step;
          if (this.trackGap[i] > Math.max(2.5 * ri, 0.004)) {          // a stretch of that film, as a piece of its own
            const ln = this.trackGap[i];
            this.trackGap[i] = 0;
            this.track(nx - hx * ln / 2, ny - hy * ln / 2, hx, hy, ln, 0.75 * ri, 0.5 + 0.9 * rnd(), this.dirty[i]);
          }
          if (this.beadGap[i] > (5 + 8 * rnd()) * ri) {                // and a small drop that stays behind
            this.beadGap[i] = 0;
            const rb = ri * (0.12 + 0.2 * rnd()), vb = this.volume(rb), bx = nx - hx * (ri + rb) * 1.1, by = ny - hy * (ri + rb) * 1.1;
            if (vol[i] > 3 * vb && this.onAt(bx, by) && !this.touch(bx, by, rb, i).length) { vol[i] -= vb; this.make(bx, by, vb, BEAD, this.dirty[i]); }
          }
          if (vol[i] <= this.volGone) { this.kill(i); continue; }      // it has spent itself in its own trail
          ri = r[i] = this.radius(vol[i]);
          running++;
        }
      }
      if (ri > rMax) rMax = ri;
      water += vol[i];
    }
    this.rMax = rMax; this.water = water; this.running = running;
    // ---- what arrives in this step
    if (this.rain > 0) {
      const L = slope(this.rain), from = this.arrivals().from, vCap = fallSpeed(6) + V + 0.5;
      const want = rainDensity(this.rain, from) * vCap * this.W * this.H * dt;
      let n = Math.floor(want) + (rnd() < want % 1 ? 1 : 0);
      const sheet = this.sheet;
      while (n-- > 0) {
        const px = rnd() * this.W, py = rnd() * this.H, d = Math.min(from - Math.log(1 - rnd()) / L, 6), into = V * sin + fallSpeed(d) * cos;
        if (rnd() >= into / vCap || !this.onAt(px, py)) continue;
        if (sheet.active && sheet.thick(px, py) > 6e-5) continue;     // it fell into the thrown water: no drop of its own
        const v = Math.PI / 6 * (d * 1e-3) ** 3;
        if (this.live >= this.cap && !this.touch(px, py, this.radius(v)).length) { this.count.leftOut++; continue; }
        this.place(px, py, v, ARRIVED, 0);
        this.count.landed++;
        if (d >= 1.5) {                               // a large drop breaks on the glass: fine droplets round it
          const rj = this.radius(v);
          for (let q = (1 + 4 * rnd()) * Math.min(1, Math.hypot(V, fallSpeed(d)) / 8) | 0; q > 0; q--) {
            const an = TAU * rnd(), rr = rj * (1.5 + 6 * rnd() ** 1.5), sx = px + rr * Math.cos(an), sy = py + rr * Math.sin(an), rb = 0.00008 + 0.00024 * rnd() ** 2;
            if (this.onAt(sx, sy) && !this.touch(sx, sy, rb).length) this.make(sx, sy, this.volume(rb), BEAD, 0);
          }
        }
      }
    }
    for (const b of this.blades) this.sweep(b, dt);
    const sheet = this.sheet;
    if (sheet.active || sheet.pending.length) {
      const left = sheet.step(t1, dt, accX, accY, airX, airY);
      for (let q = 0; q < left.length; q += 4) {      // droplets the sheet leaves: most of it is too little to stand as a drop
        if (rnd() >= 0.4) continue;
        const px = left[q] + (rnd() - 0.5) * 2.4 * sheet.dx, py = left[q + 1] + (rnd() - 0.5) * 2.4 * sheet.dy;
        if (this.onAt(px, py)) this.place(px, py, left[q + 2] * (0.04 + 0.16 * rnd()), RESIDUE, 0.5 * left[q + 3]);
      }
      for (let i = 0; i < this.hi; i++) if (alive[i] && this.born[i] < t1 && sheet.thick(x[i], y[i]) > 6e-5) this.kill(i);      // a drop the sheet covers is part of it
    }
    this.t = t1;
  }

  /** Every drop for the picture: x, y, radius, heading x, heading y, speed, dirt, a number of its own. Returns how many. */
  pack(out) {
    let n = 0;
    const { x, y, r, hx, hy, speed, dirty, jit, alive } = this, most = out.length / 8 | 0;
    for (let i = 0; i < this.hi && n < most; i++) {
      if (!alive[i]) continue;
      const o = n++ * 8;
      out[o] = x[i]; out[o + 1] = y[i]; out[o + 2] = r[i]; out[o + 3] = hx[i]; out[o + 4] = hy[i]; out[o + 5] = speed[i]; out[o + 6] = dirty[i]; out[o + 7] = jit[i];
    }
    return n;
  }
}
