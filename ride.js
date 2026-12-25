// The ride of the rally car: four wheels on springs, the body, the driver's helmet and the camera's soft mount.
// A port of the vertical part of scene/simulate.py in the film's source (same constants, same order of updates,
// the same fourteen substeps per 480 Hz record). Steering, drive and tyre grip are left to the caller as two
// forces in the plane (sx, sy), which are zero on a straight test road.
export const G = 9.81;
export const RATE = 480;
export const SUB = 14;

const WHEELBASE = 2.567, TRACK = 1.618, MASS = 1350, SPRUNG = 1170, CG_H = 0.48, CG_X = 0.05 * WHEELBASE;
const K_WHEEL = [85200, 85200, 73500, 73500], K_TYRE = 225000, C_TYRE = 400, M_UNSPRUNG = 45;
const I_PITCH = 1340, I_ROLL = 510, BUMP_TRAVEL = 0.061, DROOP_TRAVEL = 0.094, K_BUMPSTOP = 300000;
const K_BAR = [36000 * 0.56 / TRACK ** 2, 36000 * 0.44 / TRACK ** 2];
const C_BUMP = [3460, 2000], C_REB = [4740, 2640], V_KNEE = 0.22, REAR_DAMP = 0.92;
const LF = WHEELBASE / 2 - CG_X, LR = WHEELBASE / 2 + CG_X;
const XW = [WHEELBASE / 2 - CG_X, WHEELBASE / 2 - CG_X, -WHEELBASE / 2 - CG_X, -WHEELBASE / 2 - CG_X];
const YW = [TRACK / 2, -TRACK / 2, TRACK / 2, -TRACK / 2];
const FS = [0, 1, 2, 3].map(i => SPRUNG * G * (i < 2 ? LR : LF) / WHEELBASE / 2);
const N0 = FS.map(f => f + M_UNSPRUNG * G);

// The driver: harness Hz and damping, neck Hz and damping, share of sustained force braced. Rows are x, y, z.
const RIDER = [[5.2, 0.55, 5.1, 0.425, 0.31], [5.15, 0.34, 3.0, 0.33, 0.22], [8.5, 0.755, 9.0, 0.755, 0.25]];
const HELMET_C = [-0.19, 0.37, 1.09], SEAT_H = [-0.14, 0.37, 0.43], CAM_POS = [-0.44, -0.19, 1.03];

// The camera's mount: a mass on an arm, a hinge that gives about one axis and little about the two others.
const MOUNT_HZ = 5.797943, MOUNT_ZETA = 0.15, MOUNT_TILT = 0.305847334;
const MOUNT_STIFF = [[4.155646, 0.33], [5.069381, 0.33]];
const MOUNT_S0 = 1.52 * Math.PI / 180, MOUNT_P3 = 0.20, MOUNT_HARD = 4.0;
const MOUNT_EPS = 0.005 * Math.PI / 180, MOUNT_SLIDE = 0.72;
const MOUNT_PIVOT = [CAM_POS[0] - 0.021637403, CAM_POS[1] + 0.070514221, CAM_POS[2] + 0.03957089];
const MOUNT_COM = [-0.008326747, -0.108750221, -0.04677608], MOUNT_RHO = 0.06192;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => { const n = Math.hypot(a[0], a[1], a[2]); return [a[0] / n, a[1] / n, a[2] / n]; };
const AX1 = unit([0.05965902, Math.cos(MOUNT_TILT), Math.sin(MOUNT_TILT)]);
const BEARING = [0.699410251, 0.175046481, -0.692953122];
const AX2 = unit(BEARING.map((x, k) => x - dot(AX1, BEARING) * AX1[k]));
const AX3 = cross(AX1, AX2);
const AXES = [AX1, AX2, AX3];
const MOUNT_I = AXES.map(a => dot(MOUNT_COM, MOUNT_COM) - dot(MOUNT_COM, a) ** 2 + MOUNT_RHO ** 2);

export const CAR = {wheelbase: WHEELBASE, track: TRACK, mass: MASS, sprung: SPRUNG, unsprung: M_UNSPRUNG, cgH: CG_H, cgX: CG_X,
  tyreR: 0.317, kWheel: K_WHEEL, kTyre: K_TYRE, helmet: HELMET_C, helmetR: 0.14, seat: SEAT_H, cam: CAM_POS,
  pivot: MOUNT_PIVOT, joint: [-0.6, -0.08, 1.24], mountHz: MOUNT_HZ, mountZeta: MOUNT_ZETA,
  wheelX: [WHEELBASE / 2, WHEELBASE / 2, -WHEELBASE / 2, -WHEELBASE / 2], wheelY: YW,
  hopHz: Math.sqrt((K_TYRE + K_WHEEL[0]) / M_UNSPRUNG) / (2 * Math.PI),
  bounceHz: Math.sqrt(2 * (K_WHEEL[0] + K_WHEEL[2]) / SPRUNG) / (2 * Math.PI)};

export class Ride {
  // h: the ground height under FL, FR, RL, RR in metres. The car starts at rest on it.
  constructor(h = [0, 0, 0, 0]) {
    this.h = Float64Array.from(h);
    this.hd = new Float64Array(4);
    this.uz = Float64Array.from(h);
    this.uzd = new Float64Array(4);
    this.q = new Float64Array(4);
    this.F = Float64Array.from(N0);
    this.th = ((h[0] + h[1]) - (h[2] + h[3])) / 2 / WHEELBASE;          // pitch, nose up
    this.ph = ((h[0] + h[2]) - (h[1] + h[3])) / 2 / TRACK;              // roll, left side up
    this.Z = (h[0] + h[1] + h[2] + h[3]) / 4 + CG_H + CG_X * this.th;
    this.Zd = this.thd = this.phd = this.Zdd = this.thdd = this.phdd = 0;
    this.ma = new Float64Array(3); this.mad = new Float64Array(3);
    this.hd3 = new Float64Array(3); this.hdd3 = new Float64Array(3);
    this.torso = new Float64Array(3); this.torsod = new Float64Array(3);
    this.brace = new Float64Array(3);
    this.seat = new Float64Array(3);
    this.gaze = 0; this.chin = 0;
  }

  // One substep of dt seconds. h: the ground under the four tyres now. sx, sy: the tyres' forces in the plane
  // (N, forward and to the left). fx, fy: the cabin's specific force in the plane without gravity's part.
  // r, rd: yaw rate and its rate.
  step(dt, h, sx = 0, sy = 0, ax = 0, ay = 0, r = 0, rd = 0) {
    const q = this.q, uz = this.uz, uzd = this.uzd;
    for (let i = 0; i < 4; i++) {
      this.hd[i] = (h[i] - this.h[i]) / dt;                              // how fast the ground rises under the tyre
      this.h[i] = h[i];
      q[i] = uz[i] - (this.Z + XW[i] * this.th + YW[i] * this.ph - CG_H);   // compression beyond rest
    }
    let Fz = 0, Mth = 0, Mph = 0;
    for (let i = 0; i < 4; i++) {
      const front = i < 2;
      const qd = uzd[i] - (this.Zd + XW[i] * this.thd + YW[i] * this.phd);
      const lo = qd > 0 ? C_BUMP[0] : C_REB[0], hi = qd > 0 ? C_BUMP[1] : C_REB[1];
      const c = qd > -V_KNEE && qd < V_KNEE ? qd : qd > 0 ? V_KNEE : -V_KNEE;
      const Fd = (hi * qd + (lo - hi) * c) * (front ? 1 : REAR_DAMP);    // softer over the knee
      let F = Math.max(0, FS[i] + K_WHEEL[i] * q[i]) + Fd + K_BAR[front ? 0 : 1] * (q[i] - q[i ^ 1]);
      if (q[i] > BUMP_TRAVEL) F += K_BUMPSTOP * (q[i] - BUMP_TRAVEL);
      else if (q[i] < -DROOP_TRAVEL) F += K_BUMPSTOP * (q[i] + DROOP_TRAVEL);
      let N = N0[i] + K_TYRE * (this.h[i] - uz[i]);                       // the tyre is a spring that cannot pull
      if (N > 0) N += C_TYRE * (this.hd[i] - uzd[i]);
      if (N < 0) N = 0;
      uzd[i] += ((N - F) / M_UNSPRUNG - G) * dt;                         // the wheel and hub between tyre and spring
      uz[i] += uzd[i] * dt;
      this.F[i] = N;
      Fz += F; Mth += F * XW[i]; Mph += F * YW[i];
    }
    const share = SPRUNG / MASS;
    this.Zdd = Fz / SPRUNG - G;
    this.thdd = (Mth + CG_H * sx * share) / I_PITCH;
    this.phdd = (Mph + CG_H * sy * share) / I_ROLL;
    this.Zd += this.Zdd * dt; this.thd += this.thdd * dt; this.phd += this.phdd * dt;
    this.Z += this.Zd * dt; this.th += this.thd * dt; this.ph += this.phd * dt;
    // what the cabin feels: specific force less the level 1 g, in the car's axes, at the centre of gravity
    this.riders(dt, ax + G * this.th, ay + G * this.ph, this.Zdd, this.phdd, -this.thdd, rd, r * r);
  }

  riders(dt, fx, fy, fz, ox, oy, oz, r2) {
    const at = p => {
      const px = p[0] - CG_X, py = p[1], pz = p[2] - CG_H;
      return [fx + oy * pz - oz * py - r2 * px, fy + oz * px - ox * pz - r2 * py, fz + ox * py - oy * px];
    };
    // the soft mount
    let f = at(MOUNT_PIVOT);
    const lev = cross(MOUNT_COM, f), om = [ox, oy, oz], ma = this.ma, mad = this.mad;
    const w0 = 2 * Math.PI * MOUNT_HZ;
    for (let k = 0; k < 3; k++) {
      const a = AXES[k];
      const drive = -dot(lev, a) / MOUNT_I[k] - dot(om, a);
      const q = ma[k];
      if (k === 0) {
        const w2 = w0 * w0;
        const over = q > MOUNT_S0 ? q - MOUNT_S0 : q < -MOUNT_S0 ? q + MOUNT_S0 : 0;
        const net = drive - w2 * (q + MOUNT_P3 * q * q * q / (MOUNT_S0 * MOUNT_S0) + MOUNT_HARD * over);
        const hold = w2 * MOUNT_EPS;
        if (mad[0] === 0 && net >= -hold && net <= hold) continue;      // dry friction holds the joint
        let qd = mad[0] + (net - 2 * MOUNT_ZETA * w0 * mad[0]) * dt;
        const fr = MOUNT_SLIDE * hold * dt;
        if (qd >= -fr && qd <= fr && net >= -hold && net <= hold) qd = 0;
        else if (qd > 0) qd = qd > fr ? qd - fr : 0;
        else qd = qd < -fr ? qd + fr : 0;
        mad[0] = qd;
      } else {
        const w = w0 * MOUNT_STIFF[k - 1][0], z = MOUNT_STIFF[k - 1][1];
        mad[k] += (drive - 2 * z * w * mad[k] - w * w * q) * dt;
      }
      ma[k] += mad[k] * dt;
    }
    // the driver: helmet on neck and torso, braced against what lasts
    f = at(HELMET_C);
    const base = at(SEAT_H);
    this.seat[0] = base[0]; this.seat[1] = base[1]; this.seat[2] = base[2];
    for (let k = 0; k < 3; k++) {
      const [fh, zh, fn, zn, braced] = RIDER[k];
      const w = 2 * Math.PI * fh, v = 2 * Math.PI * fn;
      const aim = k === 1 ? 0.023 * this.gaze : k === 2 ? 0.006 - 0.017 * this.chin : 0;
      this.brace[k] += (f[k] - this.brace[k]) * dt / 0.35;
      const x = this.torso[k], y = this.hd3[k] - x - aim;
      const o1 = x > 0.017 ? x - 0.017 : x < -0.017 ? x + 0.017 : 0;
      const o2 = y > 0.028 ? y - 0.028 : y < -0.028 ? y + 0.028 : 0;
      const pull = v * v * (y + 4 * o2) + 2 * zn * v * (this.hdd3[k] - this.torsod[k]) - braced * this.brace[k];
      const belts = w * w * (x + 3 * o1) + 2 * zh * w * this.torsod[k];
      this.torsod[k] += ((6.4 * pull - 43.4 * belts) / 37 - base[k]) * dt;
      this.hdd3[k] += (-f[k] - pull) * dt;
      this.torso[k] += this.torsod[k] * dt;
      this.hd3[k] += this.hdd3[k] * dt;
    }
  }

  // The record of this instant, in the units of the film's channels.
  read(out = {}) {
    out.susp = Array.from(this.q);
    out.load = Array.from(this.F);
    out.wheel = Array.from(this.uz);
    out.z = this.Z - CG_X * this.th - CG_H;          // body height at the origin (mid wheelbase, on the ground at rest)
    out.pitch = -this.th;                             // nose down
    out.roll = this.ph;
    out.accZ = this.seat[2];
    out.head = [this.hd3[0], this.hd3[1], this.hd3[2]];
    const m = this.ma;
    out.mount = [0, 1, 2].map(k => m[0] * AX1[k] + m[1] * AX2[k] + m[2] * AX3[k]);
    return out;
  }
}

// Read telemetry.bin or rain.bin: a length, a JSON header, then arrays aligned to eight bytes.
export function unpack(buffer) {
  const n = new DataView(buffer).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, n)));
  return {head, at: 4 + n};
}
export function telemetry(buffer) {
  const {head, at} = unpack(buffer);
  const ch = {}, bytes = Math.ceil(head.n * 2 / 8) * 8;
  head.channels.forEach((c, k) => {
    const raw = new Int16Array(buffer, at + k * bytes, head.n);
    const a = new Float32Array(head.n), s = c.span / 65535;
    for (let i = 0; i < head.n; i++) a[i] = c.lo + (raw[i] + 32768) * s;
    ch[c.name] = a;
  });
  return {head, ch};
}
