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
 * front of the foe. Instead the pair swoops below the line of sight and climbs to him, and it weaves flat (wide,
 * hardly deep) with crossings that come closer together in the picture the farther they are, like the ties of a
 * railway: x metres out the angle goes with the logarithm of x. Near the hands and near the stone there is no
 * turning at all, only opening and closing, so nothing can curl up there. On short spans there is no weave: each
 * strand runs straight from its hand to its own side of him.
 */
export class Pair {
  constructor() { this.A = V(); this.X = V(); this.da = V(); this.db = V(); this.dir = V(0, 0, -1); this.side = V(-1, 0, 0); this.up = V(0, 1, 0); this.ax = 0; this.bx = 0; this.len = 1; this.turns = 1; this.wide = 0; this.sag = 0; this.near = 0.3; this.n0 = 0.3; this.n1 = 0.3; this.l0 = 0; this.l1 = 1; this.join = 1; }
  /** A0, A1: the hands (blue, gold); B0, B1: where they meet the stone. turns: whole weaves; wide: half width of the weave (m); sag: how far the pair dips (m); near: share of the span over which the hands' strands come together. */
  set(A0, A1, B0, B1, turns, wide, sag, near) {
    this.A.addVectors(A0, A1).multiplyScalar(0.5); this.X.addVectors(B0, B1).multiplyScalar(0.5).sub(this.A);
    const L = this.len = Math.max(0.05, this.X.length()); this.dir.copy(this.X).multiplyScalar(1 / L);
    this.side.set(this.dir.z, 0, -this.dir.x); if (this.side.lengthSq() < 1e-6) this.side.set(-1, 0, 0); this.side.normalize(); this.up.crossVectors(this.dir, this.side);
    this.da.subVectors(A0, A1).multiplyScalar(0.5); this.ax = this.da.dot(this.dir); this.da.addScaledVector(this.dir, -this.ax);
    this.db.subVectors(B0, B1).multiplyScalar(0.5); this.bx = this.db.dot(this.dir); this.db.addScaledVector(this.dir, -this.bx);
    this.turns = turns; this.wide = wide; this.sag = sag; this.near = near;
    this.n0 = Math.min(near * L, 1.5); this.n1 = Math.min(0.58 * L, 2.8);
    this.join = smooth(1.6, 3.4, L);
    this.l0 = Math.log(1 + 0.35 * this.n0); this.l1 = Math.log(1 + L - 0.7 * this.n1);
  }
  /** Point of strand sign (+1 blue / -1 gold) at u 0..1. */
  at(u, sign, out) {
    const L = this.len, x = u * L, j = this.join, w = Math.min(1, Math.max(0, u)), c0 = w + (smooth(0, this.n0, x) - w) * j, c1 = w + (smooth(L - this.n1, L, x) - w) * j, g = smooth(-0.25, 1, (Math.log(1 + x) - this.l0) / Math.max(1e-3, this.l1 - this.l0));
    const th = 2 * Math.PI * this.turns * g, r = this.wide * c0 * (1 - c1) * j, dip = this.sag * (1 - Math.exp(-((x / (sign > 0 ? 1.5 : 0.8)) ** 1.5))) * Math.pow(1 - Math.min(1, u), 1.25);
    return out.copy(this.A).addScaledVector(this.X, u).addScaledVector(this.up, -dip - sign * FLAT * r * Math.sin(th))
      .addScaledVector(this.dir, sign * (this.ax * (1 - u) + this.bx * u)).addScaledVector(this.da, sign * (1 - c0)).addScaledVector(this.db, sign * c1).addScaledVector(this.side, sign * r * Math.cos(th));
  }
}
const FLAT = 0.1;                                   // depth of the weave against its width

/**
 * The last stretch of a strand laid round whatever of him is in the way (shoulder plate, arm, thigh). A string
 * drawn tight over something bends to one side only, so the whole detour goes one way round: of eight directions
 * across the strand the one that costs the least, kept until another is clearly shorter. Along it every node says
 * how far it must go to be out of the stone, and the string lies over those needs as their convex hull: it leaves
 * for the obstacle in a straight line and comes down from it in a straight line. When another way is the shorter one,
 * the whole detour slides round the stone to it: all nodes share one direction (`H`) at every moment, or the strand
 * would tie a knot in between.
 */
export class Drape {
  constructor(n = 28) {
    this.n = n; const list = () => Array.from({ length: n }, () => V());
    this.D = list(); this.P = list(); this.need = new Float64Array(n); this.a = new Float64Array(n); this.s = new Float64Array(n); this.H = V(1, 0, 0); this.W = 1; this.len = 1; this.way = -1; this.look = 0; this.on = false;
    this._p = V(); this._d = V(); this._h = V(); this._x = V(); this._y = V();
  }
  reset() { for (const d of this.D) d.set(0, 0, 0); this.s.fill(0); this.way = -1; this.look = 0; this.on = false; }
  /** u of node j. */
  u(j) { return 1 - (this.W / this.len) * (1 - j / (this.n - 1)); }
  /** m along h from p until it is out of the stone, starting `from` m out. */
  _out(p, h, from, push) {
    const q = this._p, inside = (t) => push(q.copy(p).addScaledVector(h, t));
    let lo = from, t = from;
    for (let k = 0; k < 10; k++) {
      const deep = inside(t);
      if (deep <= 0) { if (t > lo) for (let i = 0; i < 3; i++) { const m = (lo + t) / 2; if (inside(m) > 0) lo = m; else t = m; } return t; }
      if (t >= REACH) return REACH;
      lo = t; t = Math.min(REACH, t + Math.max(deep, 0.015));
    }
    return REACH;
  }
  /** Across the strand, a radians round it. */
  _dir(a, out) { return out.copy(this._x).multiplyScalar(Math.cos(a)).addScaledVector(this._y, Math.sin(a)); }
  /** Convex hull over `need`, 0 at both ends, into `a`. */
  _hull() {
    const { n, need, a } = this; let i = 0;
    while (i < n - 1) {
      let best = i + 1, slope = -Infinity;
      for (let j = i + 1; j < n; j++) { const v = ((j === n - 1 ? 0 : need[j]) - a[i]) / (j - i); if (v >= slope) { slope = v; best = j; } }
      for (let j = i + 1; j <= best; j++) a[j] = a[i] + slope * (j - i);
      i = best;
    }
  }
  /** One tick. at(u, out): the strand without the detour; push(p): moves p out of the stone, returns how far it was in. */
  step(dt, len, at, push) {
    const { n, D, P, need, a, s, _d: d, _h: h, _p: p } = this;
    this.len = len; this.W = Math.min(1.9, 0.92 * len);
    let first = -1, last = -1;
    for (let j = 0; j < n; j++) { at(this.u(j), P[j]); if (j > 0 && j < n - 1 && push(p.copy(P[j])) > 0) { if (first < 0) first = j; last = j; need[j] = 1; } else need[j] = 0; a[j] = 0; }
    if (first < 0 && !this.on) return;
    d.subVectors(P[n - 1], P[0]).normalize(); this._x.set(d.z, 0, -d.x).normalize(); this._y.crossVectors(d, this._x); if (this._y.y < 0) this._y.negate();
    let slid = 0;
    if (first >= 0) {
      if (this.way < 0 || --this.look <= 0) {
        let best = Infinity, pick = 0; const by = Math.max(1, Math.round((last - first) / 6));
        for (let k = 0; k < 8; k++) {
          this._dir(k * Math.PI / 4, h); let cost = 0; for (let j = first; j <= last && cost < best; j += by) if (need[j]) cost = Math.max(cost, this._out(P[j], h, 0, push));
          if (k === this.way) cost *= 0.6;
          if (cost < best) { best = cost; pick = k; }
        }
        this.look = pick === this.way ? 4 : 6; this.way = pick;
      }
      const goal = this.way * Math.PI / 4; let most = 0; for (const v of s) if (v > most) most = v;
      let ang = goal;
      if (most > 0.01) { const now = Math.atan2(this.H.dot(this._y), this.H.dot(this._x)), e = Math.atan2(Math.sin(goal - now), Math.cos(goal - now)), t = Math.min(Math.abs(e), 0.8 * SLIDE * dt / most); ang = now + Math.sign(e) * t; slid = t * most; }
      this._dir(ang, h);
      // on the way round, a node that finds no end of the stone in this direction waits where it is
      const out = (j, from) => { const t = this._out(P[j], h, from, push); return t < REACH ? t : Math.max(from, Math.min(s[j], REACH)); };
      for (let j = first; j <= last; j++) if (need[j]) need[j] = out(j, 0);
      this._hull();
      for (let pass = 0; pass < 2; pass++) { let more = false; for (let j = 1; j < n - 1; j++) if (a[j] > 0) { const t = out(j, a[j]); if (t > a[j]) { need[j] = t; more = true; } } if (!more) break; a.fill(0); this._hull(); }
      // a cord has some stiffness: the corners of the hull are rounded, never into the stone
      for (let pass = 0; pass < 6; pass++) for (let j = 1, was = 0; j < n - 1; j++) { const m = (was + 2 * a[j] + a[j + 1]) / 4; was = a[j]; a[j] = Math.max(need[j], m); }
    }
    if (first < 0) { h.copy(this.H).addScaledVector(d, -this.H.dot(d)); if (h.lengthSq() < 1e-6) h.copy(this._x); h.normalize(); }
    this.H.copy(h);
    const cap = Math.sqrt(Math.max(0, (SLIDE * dt) ** 2 - slid * slid)), back = 1 - Math.exp(-dt / 0.05); let any = false;
    for (let j = 1; j < n - 1; j++) { let e = (first >= 0 ? a[j] : 0) - s[j]; if (e < 0) e *= back; s[j] += Math.max(-cap, Math.min(cap, e)); }      // shoved aside at once, home again like a spring
    // every node went its own pace: the string between them is one
    for (let pass = 0; pass < 3; pass++) for (let j = 2, was = s[1]; j < n - 2; j++) { const v = s[j]; s[j] = (was + 2 * v + s[j + 1]) / 4; was = v; }
    for (let j = 1; j < n - 1; j++) { if (s[j] > 3e-4) any = true; else s[j] = 0; D[j].copy(h).multiplyScalar(s[j]); }
    this.on = any; if (!any) this.way = -1;
  }
  offset(u, out) {
    out.set(0, 0, 0); if (!this.on) return out;
    const x = (1 - (1 - u) * this.len / this.W) * (this.n - 1); if (x <= 0) return out;
    const i = Math.min(this.n - 2, Math.floor(x)), t = x - i, D = this.D, a = D[Math.max(0, i - 1)], b = D[i], c = D[i + 1], e = D[Math.min(this.n - 1, i + 2)], t2 = t * t, t3 = t2 * t;
    return out.addScaledVector(a, (-t3 + 2 * t2 - t) / 2).addScaledVector(b, (3 * t3 - 5 * t2 + 2) / 2).addScaledVector(c, (-3 * t3 + 4 * t2 + t) / 2).addScaledVector(e, (t3 - t2) / 2);
  }
}
const REACH = 0.5;                                  // m: the longest way round that is looked for
const SLIDE = 6.5;                                    // m/s a strand is shoved aside at most: a faster arm goes through it
