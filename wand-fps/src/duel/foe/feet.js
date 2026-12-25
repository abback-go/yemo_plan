// OWNER: duel/foe. Footwork. Each foot is either PLANTED (its ball is a fixed point of the floor,
// nothing may move it) or SWINGING from where it left to where it will be needed. Three sources of
// steps share that rule:
//   gait    a phase clock while the body travels; stride and cadence follow the speed
//   stand   a foot steps home when the body has turned or drifted away from it
//   script  an attack or a reaction places a foot itself (step())
// A foot's point is the ball of the foot; the ankle sits BALL behind it and ANKLE above.
import { clamp, lerp, smoothstep, wrapA } from '../../ai/kit/rig.js';

export const ANKLE = 0.14, BALL = 0.2;
const TAU = Math.PI * 2;

// speed (m/s) -> stride period (s), fraction of it on the ground. On-ground travel stays near 1 m: what the leg can span.
const GAIT = [[0.4, 1.05, 0.68], [1.8, 0.82, 0.6], [3.2, 0.62, 0.46], [5.5, 0.58, 0.32], [10, 0.5, 0.2], [16, 0.42, 0.145], [26, 0.34, 0.11]];
export function gaitAt(v) {
  let k = 0; while (k < GAIT.length - 2 && v > GAIT[k + 1][0]) k++;
  const A = GAIT[k], B = GAIT[k + 1], u = clamp((v - A[0]) / (B[0] - A[0]), 0, 1);
  return [lerp(A[1], B[1], u), lerp(A[2], B[2], u)];
}

const APART = 0.52;                                // m between the balls of the feet when he shuffles sideways
const SPENT = 0.94;                                // share of the leg's length along the floor at which a planted foot can hold no longer

export class Feet {
  constructor() {
    this.f = [-1, 1].map((s) => ({ s, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, planted: true, u: 0, dur: 0.3, fx: 0, fz: 0, fyaw: 0, fp: 0, tx: 0, tz: 0, tyaw: 0, lift: 0.1, kick: 0, goal: null, gait: false, done: false, since: 9, over: 0, far: 0, h0: 0, rx: 0, rz: 0, psi: 0, w: 0, ex: 0, ez: 0, eu: 0, dyaw: 0, mode: 0 }));
    this.phase = 0; this.moving = false; this.landed = []; this.steps = 0;
  }
  /** home: [{ r, f, yaw }, ...] ball positions in the body frame. */
  reset(x, y, z, yaw, home) {
    this.moving = false; this.phase = 0; this.landed.length = 0; this.bx = x; this.by = y; this.bz = z;
    this.f.forEach((o, i) => { const h = home[i]; o.x = x + Math.cos(yaw) * h.r - Math.sin(yaw) * h.f; o.z = z - Math.sin(yaw) * h.r - Math.cos(yaw) * h.f; o.y = y; o.yaw = yaw + h.yaw; o.pitch = 0; o.planted = true; o.goal = null; o.since = 9; o.over = o.far = 0; });
  }
  lift(i, dur, lift, goal, kick = 0, gait = false) {
    const o = this.f[i];
    o.rx = o.x - this.bx; o.rz = o.z - this.bz;
    const h = o.planted ? 0 : o.y - this.by;                     // already in the air: a new swing from where it is
    if (h > 0.02) lift *= 0.6;
    if (o.planted) o.w = this.wFast || 0;
    o.ex = o.ez = o.dyaw = 0; o.mode = -1;
    Object.assign(o, { planted: false, u: 0, dur, lift, h0: h, kick, goal, gait, fx: o.x, fz: o.z, fyaw: o.yaw, fp: o.pitch, tx: o.x, tz: o.z, tyaw: o.yaw });
    this.steps++;
  }
  /** A foot that has only just begun to rise is put back where it stood. */
  stay(o) { Object.assign(o, { planted: true, goal: null, gait: false, pitch: 0, x: o.fx, z: o.fz, yaw: o.fyaw, y: this.by, over: 0 }); }
  /**
   * Scripted step: foot i lands `dur` from now at body-frame point { r, f, yaw } of where the body
   * will be by then. Before its time the foot stays exactly where it stood.
   */
  step(i, dur, at, lift = 0.12) { this.lift(i, dur, lift, at); }

  /**
   * B: { haste (stride period factor, < 1 = quicker), x, y, z, yaw, vx, vz (wished travel), pace (real speed), home, script (true: no steps of its own), predict(tau, out) -> { x, z, yaw } }
   */
  update(dt, B) {
    const { f } = this, speed = Math.hypot(B.vx, B.vz), cy = Math.cos(B.yaw), sy = Math.sin(B.yaw);
    const run = smoothstep(2.6, 5.2, speed), P = this._p || (this._p = { x: 0, z: 0, yaw: 0 });
    this.landed.length = 0; this.bx = B.x; this.by = B.y; this.bz = B.z; this.wFast = smoothstep(3, 8, B.pace);
    // sideways the legs can span less before they cross
    const side = speed > 0.05 ? Math.abs((B.vx * cy - B.vz * sy) / speed) : 0;
    let [T, duty] = gaitAt(speed); const lat = smoothstep(0.55, 0.9, side) * (1 - run); T *= (1 - 0.3 * side * (1 - run)) * (1 - 0.28 * lat) * (B.haste || 1);
    const gait = !B.script && speed > (this.moving ? 0.3 : 0.55);
    if (gait && !this.moving) {
      // the foot that is already behind the movement goes first
      const back = (o) => (o.x - B.x) * B.vx + (o.z - B.z) * B.vz;
      const first = back(f[0]) < back(f[1]) ? 0 : 1;
      this.phase = first === 0 ? duty - 1e-4 : (duty + 0.5 - 1e-4) % 1;
      f[first].done = false; f[1 - first].done = true;
    }
    this.moving = gait;
    if (gait) this.phase = (this.phase + dt / T) % 1;

    for (let i = 0; i < 2; i++) {
      const o = f[i], other = f[1 - i];
      o.since += dt;
      const psi = (this.phase + i * 0.5) % 1;
      if (o.planted) {
        if (gait) {
          if (psi < duty) o.done = false;
          // the leg is spent before its turn, or the body has turned over it: go now
          const twist = Math.abs(wrapA(o.yaw - B.yaw));
          const late = (o.over > 0.05 && psi > duty * 0.5 && (other.planted || run > 0.08)) || (o.over > 0 && o.over + B.pace * dt * 1.5 > 0.2) || (twist > 1.1 && other.planted) || twist > 1.9 || o.far > SPENT;
          if ((psi >= duty && psi < 0.97 && !o.done) || late) this.lift(i, Math.max(0.12, (1 - Math.max(psi, duty)) * T), lerp(0.13, 0.2, run) + 0.1 * smoothstep(8, 14, speed), null, lerp(0.15, 0.95, run), true), o.psi = psi;
        } else if (o.far > SPENT) this.lift(i, 0.2, 0.1, { home: true }, 0.1);           // thrown further than the leg is long: it goes at once, whatever the other one does
        else if (!B.script || o.over > 0.1) {
          const h = B.home[i];
          B.predict(0.22, P);
          const hx = P.x + Math.cos(P.yaw) * h.r - Math.sin(P.yaw) * h.f, hz = P.z - Math.sin(P.yaw) * h.r - Math.cos(P.yaw) * h.f;
          const e = Math.hypot(o.x - hx, o.z - hz) + Math.abs(wrapA(o.yaw - P.yaw - h.yaw)) * 0.32;
          const eo = this._err || 0;
          if (i === 0) this._err = e;
          const twist = Math.abs(wrapA(o.yaw - B.yaw - h.yaw));
          if ((e > 0.17 || o.over > 0.1) && (other.planted || twist > 1.7) && (other.since > 0.05 || twist > 1.3) && (i === 0 ? true : e >= eo || eo < 0.17)) this.lift(i, 0.24 + 0.1 * Math.min(1, e), 0.09 + 0.07 * Math.min(1, e), { home: true }, 0.1);
        }
      }
      if (!o.planted) {
        let left;
        if (o.gait && gait) {
          // locked to the stride: whenever it left the floor, it comes down on its own beat, never together with the other
          const rest = psi < o.psi - 1e-6 ? 0 : 1 - psi, d = dt / T;
          o.u = Math.min(1, o.u + Math.min(dt / 0.1, (1 - o.u) * d / (rest + d)));
          if (rest > 0) o.psi = psi;
          left = Math.max(rest * T, (1 - o.u) * 0.1);
        } else { o.u = Math.min(1, o.u + dt / o.dur); left = (1 - o.u) * o.dur; }
        const g = o.goal;
        B.predict(left, P);
        const c = Math.cos(P.yaw), s = Math.sin(P.yaw);
        let r, fw, yw;
        if (g && !g.home) { r = g.r; fw = g.f; yw = g.yaw || 0; }
        else {
          const h = B.home[i];
          r = lerp(h.r, o.s * 0.15, run); fw = lerp(h.f, BALL - 0.02 - 0.1 * (1 - run), Math.min(1, speed / 2.5)); yw = lerp(h.yaw, o.s * -0.06, run);      // walking he pushes off long and steps short
        }
        o.tx = P.x + c * r - s * fw; o.tz = P.z - s * r - c * fw; o.tyaw = P.yaw + yw;
        if (!g || g.home) {
          // land ahead by half of what the body will travel while this foot carries it
          const half = Math.min(0.5, speed * duty * T * 0.5) * (gait ? 1 : 0);
          if (speed > 0.05) {
            const ux = B.vx / speed, uz = B.vz / speed;
            // sideways he does not cross his legs: the leading foot opens, the trailing one is dragged up to it and stops APART short of it
            const at = (o.tx - P.x) * ux + (o.tz - P.z) * uz, lead = o.s * (B.vx * c - B.vz * s) > 0 ? 1 : -1;
            const go = lerp(half, half + lead * (APART / 2 + speed * T * 0.25) - at, gait ? lat : 0);
            o.tx += ux * go; o.tz += uz * go;
          }
        }
        const u = o.u, k = u * u * (3 - 2 * u);
        // a slow foot crosses the floor; a fast one is swung through under the body, or the leg would be left behind
        // (the frame of reference may change at once, when a blow stops him in full stride: the foot may not)
        o.w += clamp(smoothstep(3, 8, B.pace) - o.w, -dt / 0.13, dt / 0.13);
        const w = o.w, wx = o.fx + (o.tx - o.fx) * k, wz = o.fz + (o.tz - o.fz) * k, kb = u * u * (3 - 2 * u) * 0.75 + u * 0.25;
        const px = o.x, pz = o.z, mode = (gait ? 1 : 0) + (B.script ? 2 : 0);
        o.x = lerp(wx, B.x + lerp(o.rx, o.tx - P.x, kb), w); o.z = lerp(wz, B.z + lerp(o.rz, o.tz - P.z, kb), w);
        // his plans changed in mid-stride: the foot goes on from where it is and makes up the difference until it lands
        if (o.mode >= 0 && o.mode !== mode) { o.ex = px - o.x; o.ez = pz - o.z; o.eu = Math.min(u, 0.98); }
        o.mode = mode;
        if (o.ex || o.ez) { const e = (1 - u) / (1 - o.eu); o.x += o.ex * e; o.z += o.ez * e; }
        o.dyaw += wrapA(o.tyaw - o.fyaw - o.dyaw);              // one way round for the whole swing
        o.yaw = o.fyaw + o.dyaw * k;
        o.y = B.y + o.lift * Math.sin(Math.PI * Math.pow(u, 1.12)) + o.h0 * (1 - k);
        // toes trail off the floor, the heel kicks up behind, the sole comes down flat and hard
        o.pitch = o.fp * (1 - u) * (1 - u) + o.kick * Math.sin(Math.PI * Math.min(1, u * 1.35)) * (u < 0.741 ? 1 : 0) - 0.16 * smoothstep(0.55, 0.8, u) * (1 - smoothstep(0.86, 1, u));
        if (o.u >= 1) {
          Object.assign(o, { planted: true, goal: null, gait: false, pitch: 0, y: B.y, x: o.tx, z: o.tz, yaw: wrapA(o.tyaw), since: 0, over: 0, done: gait && psi >= duty });
          this.landed.push(i);
        }
      } else o.y = B.y;
    }
    return this.landed;
  }
  /** -1..1 which leg carries: for pelvis sway and hip roll. */
  get sway() { return Math.sin(this.phase * TAU); }
}
