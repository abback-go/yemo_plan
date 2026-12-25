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

/**
 * The way both strands take through the air. The player looks along it, so a plain helix would be a ring hung in
 * front of the foe. Instead the pair dips below the line of sight and climbs to him, and it weaves flat (wide,
 * hardly deep) with crossings that come closer together in the picture the farther they are, like the ties of a
 * railway: x metres out the angle goes with the logarithm of x. Near the hands and near the stone there is no
 * turning at all, only opening and closing, so nothing can curl up there. On short spans the weave has no width.
 */
export class Pair {
  constructor() { this.A = V(); this.X = V(); this.da = V(); this.db = V(); this.dir = V(0, 0, -1); this.side = V(-1, 0, 0); this.up = V(0, 1, 0); this.ax = 0; this.bx = 0; this.len = 1; this.turns = 1; this.wide = 0; this.sag = 0; this.near = 0.3; this.n0 = 0.3; this.n1 = 0.3; this.l0 = 0; this.l1 = 1; }
  /** A0, A1: the hands (blue, gold); B0, B1: where they meet the stone. turns: whole weaves; wide: half width of the weave 1.5 m out; sag: how far the pair dips (m); near: share of the span over which the hands' strands come together. */
  set(A0, A1, B0, B1, turns, wide, sag, near) {
    this.A.addVectors(A0, A1).multiplyScalar(0.5); this.X.addVectors(B0, B1).multiplyScalar(0.5).sub(this.A);
    const L = this.len = Math.max(0.05, this.X.length()); this.dir.copy(this.X).multiplyScalar(1 / L);
    this.side.set(this.dir.z, 0, -this.dir.x); if (this.side.lengthSq() < 1e-6) this.side.set(-1, 0, 0); this.side.normalize(); this.up.crossVectors(this.dir, this.side);
    this.da.subVectors(A0, A1).multiplyScalar(0.5); this.ax = this.da.dot(this.dir); this.da.addScaledVector(this.dir, -this.ax);
    this.db.subVectors(B0, B1).multiplyScalar(0.5); this.bx = this.db.dot(this.dir); this.db.addScaledVector(this.dir, -this.bx);
    this.turns = turns; this.wide = wide; this.sag = sag; this.near = near;
    this.n0 = Math.min(near * L, 1.6); this.n1 = Math.min(0.32 * L, 1.3);
    this.l0 = Math.log(1 + 0.6 * this.n0); this.l1 = Math.log(1 + L - 0.8 * this.n1);
  }
  /** Point of strand sign (+1 blue / -1 gold) at u 0..1. */
  at(u, sign, out) {
    const L = this.len, x = u * L, c0 = smooth(0, this.n0, x), c1 = smooth(L - this.n1, L, x), g = smooth(0, 1, (Math.log(1 + x) - this.l0) / Math.max(1e-3, this.l1 - this.l0)), th = 2 * Math.PI * this.turns * g;
    const r = this.wide * Math.min(1, Math.pow(2.5 / (1 + x), 0.6)) * c0 * (1 - c1);
    return out.copy(this.A).addScaledVector(this.X, u).addScaledVector(this.up, -this.sag * Math.pow(1 - Math.min(1, u), 1.4) * (1 - Math.exp(-x / 0.8)) - sign * FLAT * r * Math.sin(th))
      .addScaledVector(this.dir, sign * (this.ax * (1 - u) + this.bx * u)).addScaledVector(this.da, sign * (1 - c0)).addScaledVector(this.db, sign * c1).addScaledVector(this.side, sign * r * Math.cos(th));
  }
}
const FLAT = 0.1;                                   // depth of the weave against its width

/**
 * The last stretch of a strand laid round whatever of him is in the way (shoulder plate, arm, thigh). Every node
 * keeps how far it was pushed aside, so the strand stays on the side of the arm it was on; when the way is free
 * it slides back like a string drawn tight.
 */
export class Drape {
  constructor(n = 28) { this.n = n; this.D = Array.from({ length: n }, () => V()); this.W = 1; this.len = 1; this._p = V(); this._d = V(); this._o = Array.from({ length: n }, () => V()); this.on = false; }
  reset() { for (const d of this.D) d.set(0, 0, 0); this.on = false; }
  /** u of node j. */
  u(j) { return 1 - (this.W / this.len) * (1 - j / (this.n - 1)); }
  /** One tick. at(u, out): the strand without the detour; push(p): moves p out of the stone, returns how far it was in. */
  step(dt, len, at, push) {
    const { n, D, _p: p, _d: d, _o: O } = this;
    this.len = len; this.W = Math.min(1.9, 0.92 * len);
    const back = Math.exp(-dt / 0.07); let any = false;
    for (let j = 0; j < n; j++) O[j].copy(D[j]);
    for (let j = 1; j < n - 1; j++) D[j].multiplyScalar(back);
    for (let pass = 0; pass < 6; pass++) {
      if (pass) for (let j = 1; j < n - 1; j++) D[j].lerp(d.addVectors(D[j - 1], D[j + 1]).multiplyScalar(0.5), 0.45);
      for (let j = 1; j < n - 1; j++) { at(this.u(j), p).add(D[j]); d.copy(p); if (push(p, j) > 0) { any = true; D[j].add(p.sub(d)); } }
    }
    const cap = SLIDE * dt;
    for (let j = 1; j < n - 1; j++) { d.subVectors(D[j], O[j]); const l = d.length(); if (l > cap) D[j].copy(O[j]).addScaledVector(d, cap / l); }
    this.on = any || D.some((x) => x.lengthSq() > 1e-8);
  }
  offset(u, out) {
    out.set(0, 0, 0); if (!this.on) return out;
    const x = (1 - (1 - u) * this.len / this.W) * (this.n - 1); if (x <= 0) return out;
    const i = Math.min(this.n - 2, Math.floor(x)), t = x - i, D = this.D, a = D[Math.max(0, i - 1)], b = D[i], c = D[i + 1], e = D[Math.min(this.n - 1, i + 2)], t2 = t * t, t3 = t2 * t;
    return out.addScaledVector(a, (-t3 + 2 * t2 - t) / 2).addScaledVector(b, (3 * t3 - 5 * t2 + 2) / 2).addScaledVector(c, (-3 * t3 + 4 * t2 + t) / 2).addScaledVector(e, (t3 - t2) / 2);
  }
}
const SLIDE = 7;                                    // m/s a strand is shoved aside at most: a faster arm goes through it
