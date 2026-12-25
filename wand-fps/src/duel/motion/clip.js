// OWNER: duel/motion. Clip format, baking and sampling.
//
// ============================================================ CLIP FORMAT (motion/clips/*.js)
// Every file in motion/clips/ exports an array of clips by default; they register by name.
//
//   { name: 'slash1',               unique. A clip whose name is an act id plays for that act;
//                                   flourishes are named freely and set `flourish: true`.
//     flourish: true,               listed for the flourish key (order: `order`, then name)
//     act: 'thrust',                a second way to play that act (index.js clipFor picks it)
//     link: ['thrust', …],          flourish may follow these acts by itself (see links.js), weight 1 each
//     dur: 0.42,                    s on the action clock; after it the clip holds its last keys
//     out: [0.2, 0.46],             s: the clip hands over to the live base pose (guard, run, air…).
//                                   Author the last keys near the guard so that this is a small move.
//     in: { t: 0.07, snap: 0.35, flow: 0, carry: 1 },   how the pose left behind is absorbed:
//                                   t = seconds, snap 0..1 = how abruptly it leaves (1 = at once),
//                                   flow 0 = the clip starts at its own speed (attacks), 1 = speed is
//                                   continuous (returns), carry = share of the old speed kept
//                                   point 0..1 = whose way is the shortest when the palm turns over: 0 the forearm's, 1 the
//                                   steel's (moves that must bring the point somewhere at once: 0.6)
//     R: [ key, … ],  L: [ key, … ],                    right hand with sword, left hand
//     S: [ key, … ],                                    finger play: the sword as seen from the hand. p, q = where the sword
//                                   stands in the frame R describes (the sword of a closed fist). p 0 and no turn = held;
//                                   anything else = the hilt runs through the fingers, R moves only the hand
//     F: [ { t, f, k }, … ],        fingers of the right hand on their own times (else the `f` of the R keys)
//     x: { strain: [[t, v], …], flip: …, free: …, scope: … },   scalar tracks, 0 when absent
//     family: 'wrist',              a variant of that flourish: the key draws one of them each time (with `hidden: true`)
//     beats: [[0.2, 'catch'], …],   moments announced as 'duel:flourish_beat' (links.js BEAT) and lit by flourish-light.js
//     cam: { roll: [[t, deg], …], pitch, yaw, fov },   what the head does with it (camera.js follow; the aim never moves)
//     stay: 'won',                  the last pose holds while duel.state is this
//     linkAt: 0.3,                  s: from here an automatic flourish may grow out of this clip (else when the act ends)
//     own: true,                    runs on its own clock instead of act.t (started by index.js from an event inside an act)
//     meet: { hold: 0.025, at: 0.055 },   the key at `at` falls on the tick the act touches (act.cutT): with time to spare the
//                                   pose of `hold` is kept until then, with too little the clip starts later
//     lag: 0.008 }                  s between one finger and the next (index first)
//
//   key = { t,                      s
//           p: [x, y, z],           R: centre of the grip, L: centre of the palm (view space, m)
//           d: [yaw, pitch, roll],  degrees, see math.js swordAt / handAt.  Or  q: Quaternion  or  dir: [tip, edge]
//           to: [az, el, roll],     instead of d (R only): degrees right / up of the crosshair at which the outer third
//                                   of the blade is SEEN. Same measure as moves.js sweepAt(): cuts are written with it.
//           f: finger pose,         name in arms.POSES or poses.js, or [name, name, weight], or a pose literal.
//                                   Only where it changes; R defaults to 'grip'.
//           e: [x, y, z],           where the elbow would like to be (optional)
//           k: 1, kp, kq }          speed through the key: 0 = stops here (top of a wind-up), 1 = natural, >1 = punched
//                                   (kp / kq override it for position / attitude). The first key is already
//                                   moving unless k: 0; the last key is at rest unless k is given.
//
// Rules: the pose at t = 0 is where the hand has ALREADY set off from; the first 17 ms must move the
// tip >= 8 px. Neighbouring keys turn the sword by less than 170 degrees. Runs through all keys are C1.
import { V, Q, RAD, swordAt, handAt, swordDir, yawPitchTo, deltaQ, rotSegment, rotSpline } from './math.js';

// ------------------------------------------------------------------ pose vector
/**
 * Scalar channels of a pose; attitudes are kept apart as quaternions. Sp and qS are the sword RELATIVE to the
 * closed fist that R describes: zero and identity while it is held (the fall alone uses them in view space).
 */
export const CH = { Rp: 0, Lp: 3, Rf: 6, Lf: 28, Re: 50, Le: 53, flip: 56, free: 57, strain: 58, Sp: 59, N: 62 };
export const SCALARS = ['flip', 'free', 'strain'];
export const FN = 22;                                    // 4 fingers x [mcp, pip, dip, spread], thumb x 5, cup

export class PoseV {
  constructor() { this.x = new Float64Array(CH.N); this.qR = Q(); this.qL = Q(); this.qS = Q(); }
  copy(o) { this.x.set(o.x); this.qR.copy(o.qR); this.qL.copy(o.qL); this.qS.copy(o.qS); return this; }
  /** this = this → o by w. */
  mix(o, w) {
    if (w <= 0) return this;
    if (w >= 1) return this.copy(o);
    for (let i = 0; i < CH.N; i++) this.x[i] += (o.x[i] - this.x[i]) * w;
    slerpNear(this.qR, o.qR, w); slerpNear(this.qL, o.qL, w); slerpNear(this.qS, o.qS, w);
    return this;
  }
}
const _qa = Q();
function slerpNear(a, b, w) { a.slerp(_qa.copy(b), w); }

export function fingersToArray(p, out = new Float64Array(FN)) {
  for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) out[i * 4 + k] = p.f[i][k];
  for (let k = 0; k < 5; k++) out[16 + k] = p.t[k];
  out[21] = p.c || 0;
  return out;
}
export function arrayToFingers(x, at, p) {
  for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) p.f[i][k] = x[at + i * 4 + k];
  for (let k = 0; k < 5; k++) p.t[k] = x[at + 16 + k];
  p.c = x[at + 21];
  return p;
}
/** Which finger (0 index … 3 pinky, thumb rides with the middle) a channel belongs to: decides its delay. */
const FINGER_OF = Array.from({ length: FN }, (_, c) => (c < 16 ? c >> 2 : c < 21 ? 0.6 : 2));

// ------------------------------------------------------------------ baking
/** Speed through a key: weighted mean of both sides, held down where the path turns back, times k. */
function limit(d0, d1, h0, h1, k, out) {
  // d0, d1: arrays (average velocity of the neighbouring spans)
  const n = d0.length;
  let a = 0, b = 0, dot = 0;
  for (let i = 0; i < n; i++) { out[i] = (h1 * d0[i] + h0 * d1[i]) / (h0 + h1); a += d0[i] * d0[i]; b += d1[i] * d1[i]; dot += d0[i] * d1[i]; }
  a = Math.sqrt(a); b = Math.sqrt(b);
  const turn = a > 1e-9 && b > 1e-9 ? Math.sqrt(Math.max(0, (1 + dot / (a * b)) / 2)) : 0;
  const cap = 2.6 * Math.min(a, b) * turn;
  let m = 0; for (let i = 0; i < n; i++) m += out[i] * out[i];
  m = Math.sqrt(m);
  const s = (m > cap ? cap / m : 1) * k;
  for (let i = 0; i < n; i++) out[i] *= s;
  return out;
}
/** keys: [{t, x: number[], k}] → C1 cubic Hermite track. */
export function bakeTrack(keys) {
  const n = keys.length;
  const K = keys.map((k) => ({ t: k.t, x: k.x, k: k.k, m: null }));
  const span = (i) => K[i].x.map((x, c) => (K[i + 1].x[c] - x) / Math.max(1e-6, K[i + 1].t - K[i].t));
  for (let i = 0; i < n; i++) {
    const m = new Array(K[i].x.length).fill(0);
    if (n > 1) {
      if (i === 0) { const d = span(0), k = K[0].k ?? 1; for (let c = 0; c < m.length; c++) m[c] = d[c] * k; }
      else if (i === n - 1) { const d = span(n - 2), k = K[i].k ?? 0; for (let c = 0; c < m.length; c++) m[c] = d[c] * k; }
      else limit(span(i - 1), span(i), K[i].t - K[i - 1].t, K[i + 1].t - K[i].t, K[i].k ?? 1, m);
    }
    K[i].m = m;
  }
  return K;
}
const find = (K, t) => { let i = 0; while (i < K.length - 1 && t >= K[i + 1].t) i++; return i; };
/** Channel c of a track at time t (held before the first and after the last key). */
export function trackAt(K, c, t) {
  const i = find(K, t), a = K[i], b = K[i + 1];
  if (!b || t <= a.t) return a.x[c];
  const h = b.t - a.t, u = (t - a.t) / h, u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * a.x[c] + (u3 - 2 * u2 + u) * h * a.m[c] + (3 * u2 - 2 * u3) * b.x[c] + (u3 - u2) * h * b.m[c];
}
export function bakeRot(keys) {
  const n = keys.length, w = [];
  const span = (i) => deltaQ(keys[i].q, keys[i + 1].q, V()).divideScalar(Math.max(1e-6, keys[i + 1].t - keys[i].t)).toArray();
  for (let i = 0; i < n; i++) {
    if (n === 1) { w.push(V()); continue; }
    if (i === 0) w.push(V().fromArray(span(0)).multiplyScalar(keys[0].k ?? 1));
    else if (i === n - 1) w.push(V().fromArray(span(n - 2)).multiplyScalar(keys[i].k ?? 0));
    else w.push(V().fromArray(limit(span(i - 1), span(i), keys[i].t - keys[i - 1].t, keys[i + 1].t - keys[i].t, keys[i].k ?? 1, [0, 0, 0])));
  }
  const segs = [];
  for (let i = 0; i < n - 1; i++) segs.push({ t: keys[i].t, h: keys[i + 1].t - keys[i].t, s: rotSegment(keys[i].q, keys[i + 1].q, w[i], w[i + 1], keys[i + 1].t - keys[i].t) });
  return { t0: keys[0].t, first: keys[0].q, last: keys[n - 1].q, end: keys[n - 1].t, segs };
}
export function rotAt(T, t, out) {
  if (!T.segs.length || t <= T.t0) return out.copy(T.first);
  if (t >= T.end) return out.copy(T.last);
  let i = 0; while (i < T.segs.length - 1 && t >= T.segs[i + 1].t) i++;
  const g = T.segs[i];
  return rotSpline(g.s, (t - g.t) / g.h, out);
}

/** Seen size of the hands' picture against the world's at rest: vertical fov 72 and 56 degrees. */
export const WIDEN = Math.tan(36 * RAD) / Math.tan(28 * RAD);
const attitude = (k, side, outer) => (k.q ? k.q.clone() : k.dir ? swordDir(k.dir[0], k.dir[1])
  : k.to ? swordAt([...yawPitchTo(k.p, k.to[0], k.to[1], outer, WIDEN), k.to[2]]) : (side === 'L' ? handAt : swordAt)(k.d));

/** resolve(f) → finger array. guard: base key used for whatever a clip leaves out. */
export function bakeClip(def, { resolve, guard, poles, outer }) {
  const c = { ...def, in: { t: 0.07, snap: 0.3, flow: 0, carry: 1, ...def.in }, lag: def.lag ?? 0.008, linkAt: def.linkAt ?? Infinity, tracks: {} };
  c.out = def.out || [def.dur, def.dur + 0.001];
  c.end = Math.max(def.dur, def.out ? c.out[1] : 0);
  for (const side of ['R', 'L', 'S']) {
    const keys = def[side] || (side === 'S' ? null : [{ t: 0, ...guard[side] }]);
    if (!keys) continue;
    const P = bakeTrack(keys.map((k) => ({ t: k.t, x: [...k.p], k: k.kp ?? k.k })));
    const Rr = bakeRot(keys.map((k) => ({ t: k.t, q: attitude(k, side, outer), k: k.kq ?? k.k })));
    const T = { P, Q: Rr };
    if (side !== 'S') {
      const fk = side === 'R' && def.F ? def.F : keys.filter((k) => k.f !== undefined);
      T.F = bakeTrack((fk.length ? fk : [{ t: 0, f: guard[side].f }]).map((k) => ({ t: k.t, x: [...resolve(k.f, side)], k: k.kf ?? 1 })));
      const ek = keys.filter((k) => k.e);
      T.E = bakeTrack((ek.length ? ek : [{ t: 0, e: poles[side] }]).map((k) => ({ t: k.t, x: [...k.e], k: 1 })));
    }
    c.tracks[side] = T;
  }
  c.scalars = {};
  if (def.cam) { c.cam = {}; for (const n in def.cam) c.cam[n] = bakeTrack(def.cam[n].map(([t, v, k]) => ({ t, x: [v], k }))); }
  for (const n of SCALARS) if (def.x && def.x[n]) c.scalars[n] = bakeTrack(def.x[n].map(([t, v, k]) => ({ t, x: [v], k })));
  return c;
}

/** Pose of a baked clip at time t (clip only, no hand-over to the base). */
export function sampleClip(c, t, out) {
  const x = out.x, { R, L, S } = c.tracks;
  for (let k = 0; k < 3; k++) {
    x[CH.Rp + k] = trackAt(R.P, k, t); x[CH.Lp + k] = trackAt(L.P, k, t);
    x[CH.Re + k] = trackAt(R.E, k, t); x[CH.Le + k] = trackAt(L.E, k, t);
    x[CH.Sp + k] = S ? trackAt(S.P, k, t) : 0;
  }
  rotAt(R.Q, t, out.qR); rotAt(L.Q, t, out.qL);
  if (S) rotAt(S.Q, t, out.qS); else out.qS.identity();
  for (let k = 0; k < FN; k++) {
    const d = FINGER_OF[k] * c.lag;
    x[CH.Rf + k] = trackAt(R.F, k, t - d); x[CH.Lf + k] = trackAt(L.F, k, t - d * 1.4);
  }
  for (const n of SCALARS) x[CH[n]] = c.scalars[n] ? trackAt(c.scalars[n], 0, t) : 0;
  return out;
}
