// OWNER: duel/tether. The free span between a hand and the first touch, as a string.
//
// The string is its chord plus a handful of standing modes a_n sin(n pi u). Each mode is a damped
// oscillator stepped exactly, so any time step is stable (slow motion, hit-stop) and tension is one
// number: slack it swings about a bow, drawn tight the same bow snaps through the chord and rings.
// Ends that move fast leave the middle behind (inertia), which is what bends the strand while the foe
// runs and while the player turns.
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const MODES = 7;
const VMAX = 5.2;                                  // m/s the string may swing on its own: faster is a jump to the eye, not a movement

export class Strand {
  constructor() {
    this.a = Array.from({ length: MODES }, () => V()); this.v = Array.from({ length: MODES }, () => V());
    this.bow = V(); this.sway = V();                      // rest shape of modes 1 and 2 (slack)
    this.va = V(); this.vb = V(); this.la = V(); this.lb = V(); this.fresh = true;
    this._x = V(); this._d = V(); this._k = V();
  }
  reset() { for (let n = 0; n < MODES; n++) { this.a[n].set(0, 0, 0); this.v[n].set(0, 0, 0); } this.bow.set(0, 0, 0); this.sway.set(0, 0, 0); this.fresh = true; }
  /**
   * One tick. A, B: ends. hz: pitch of the first mode. damp: 1/s. inertia 0..1. vmax: m/s left for its own swing.
   */
  step(dt, A, B, hz, damp, inertia, vmax = VMAX) {
    if (dt <= 0) return;
    const dir = this._d.subVectors(B, A), len = dir.length(); if (len > 1e-4) dir.multiplyScalar(1 / len);
    if (this.fresh) { this.la.copy(A); this.lb.copy(B); this.va.set(0, 0, 0); this.vb.set(0, 0, 0); this.fresh = false; }
    // the hands are only placed once per picture: their speed is read through a short filter
    this._drag(dt, A, this.la, this.va, dir, inertia, 1); this._drag(dt, B, this.lb, this.vb, dir, inertia, -1);
    const x = this._x;
    for (let n = 1; n <= MODES; n++) {
      const a = this.a[n - 1], v = this.v[n - 1], w = 2 * Math.PI * hz * n, l = Math.min(damp * (0.8 + 0.2 * n), w * 0.95), wd = Math.sqrt(w * w - l * l);
      const e = Math.exp(-l * dt), c = Math.cos(wd * dt), s = Math.sin(wd * dt), r = n === 1 ? this.bow : n === 2 ? this.sway : null;
      if (r) a.sub(r);
      x.copy(a);
      a.multiplyScalar(e * (c + l / wd * s)).addScaledVector(v, e * s / wd);
      v.multiplyScalar(e * (c - l / wd * s)).addScaledVector(x, -e * w * w / wd * s);
      if (r) a.add(r);
      // a string has no length to spare along itself
      a.addScaledVector(dir, -a.dot(dir)); v.addScaledVector(dir, -v.dot(dir));
      const cap = 0.36 / n; if (a.lengthSq() > cap * cap) a.setLength(cap);
    }
    let sum = 0; for (let n = 0; n < MODES; n++) sum += this.v[n].length();
    if (sum > vmax) for (let n = 0; n < MODES; n++) this.v[n].multiplyScalar(vmax / sum);
  }
  /** End P moved: what it does across the string leaves the string behind. even: sign of its share in the even modes. */
  _drag(dt, P, last, vel, dir, inertia, even) {
    const k = this._k, x = this._x;
    k.subVectors(P, last).multiplyScalar(1 / dt); if (k.lengthSq() > 3600) k.setLength(60);
    last.copy(P);
    x.copy(vel); vel.lerp(k, 1 - Math.exp(-dt / 0.022)); k.subVectors(vel, x); k.addScaledVector(dir, -k.dot(dir));
    for (let n = 1; n <= MODES; n++) this.v[n - 1].addScaledVector(k, -inertia * (2 / (n * Math.PI)) * (n % 2 ? 1 : even));
  }
  /** A bump of height `h` along `dir` runs in from the hand, `speed` spans per second. Like the pluck it only gives speed: nothing jumps. */
  packet(dir, h, speed, wide = 0.1) {
    for (let n = 1; n <= MODES; n++) { const k = n * Math.PI; this.v[n - 1].addScaledVector(dir, 2 * h * wide * Math.sqrt(Math.PI) * Math.exp(-((k * wide) ** 2) / 4) * k * speed); }
  }
  /** Struck at `at` (0..1) with `v` m/s along `dir`. */
  pluck(dir, v, at, wide = 0.15) {
    for (let n = 1; n <= MODES; n++) { const k = n * Math.PI; this.v[n - 1].addScaledVector(dir, 2 * v * wide * Math.sqrt(Math.PI) * Math.exp(-((k * wide) ** 2) / 4) * Math.sin(k * at)); }
  }
  offset(u, out) {
    out.set(0, 0, 0);
    for (let n = 1; n <= MODES; n++) out.addScaledVector(this.a[n - 1], Math.sin(n * Math.PI * u));
    return out;
  }
}

/** Two strings laid round each other: free at the hands and at the body, twisted together between them. */
export class Twist {
  constructor() { this.A = V(); this.X = V(); this.da = V(); this.db = V(); this._d = V(); this._p = V(); this._c = V(); this.len = 0; this.turns = 0; this.waist = 0.07; this.flare = 1; this.even = 0; this.near = 0.4; this.dir = V(0, 0, -1); }
  /** A0, A1: the hands; B0, B1: the far ends. turns: whole twists in the span; waist: radius (m) in the middle; flare 0..1: how far apart they are again at the far end; even 1 = constant pitch (in flight); near: share of the span over which they come together (drawn tight they run straight from the hands and meet late). */
  set(A0, A1, B0, B1, turns, waist, flare, even, near) {
    this.near = near;
    this.A.addVectors(A0, A1).multiplyScalar(0.5); this.X.addVectors(B0, B1).multiplyScalar(0.5).sub(this.A); this.len = this.X.length();
    this.da.subVectors(A0, A1).multiplyScalar(0.5); this.db.subVectors(B0, B1).multiplyScalar(0.5);
    this.turns = turns; this.waist = waist; this.flare = flare; this.even = even;
    this.dir.copy(this.X).multiplyScalar(1 / Math.max(1e-4, this.len));
  }
  /** Point of strand sign (+1 / -1) at u. */
  at(u, sign, out) {
    const d = this._d.lerpVectors(this.da, this.db, u), x = d.dot(this.dir), p = this._p.copy(d).addScaledVector(this.dir, -x), r = p.length();
    const near = this.near, far = Math.min(0.3, 1.5 / Math.max(1e-3, this.len));
    const closed = smooth(0, near, u) * (1 - this.flare * smooth(1 - far, 1, u)), k = r > 1e-5 ? 1 + (Math.min(this.waist, r) / r - 1) * closed : 1;
    const last = Math.min(0.98, 1 - 0.75 * far * this.flare);
    // one hand is ahead of the other (the point of the sword): what counts for the twist is the place along the axis, not the share of the strand
    const ahead = clamp(x / Math.max(0.5, this.len), -0.12, 0.12) * smooth(1.5, 4, this.len);
    const w = clamp(u + sign * ahead * smooth(0, 0.55, u) * (1 - smooth(0.7, last, u)), 0, 1);
    const e = this.even * Math.min(1, w / last) + (1 - this.even) * smooth(0.55 * near, last, w), th = 2 * Math.PI * this.turns * e;
    this._c.crossVectors(this.dir, p);
    out.copy(this.A).addScaledVector(this.X, u).addScaledVector(this.dir, sign * x).addScaledVector(p, sign * k * Math.cos(th)).addScaledVector(this._c, sign * k * Math.sin(th));
    return out;
  }
}
