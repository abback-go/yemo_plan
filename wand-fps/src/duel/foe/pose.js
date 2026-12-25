// OWNER: duel/foe. Pose space of the sentinel duellist: one flat array of channels, keyframed
// clips that compile into per-group tracks (so shoulder, arm and blade can peak at different
// times), and the inertial blend that absorbs every change of clip without a pop.
//
// Authoring space (all key poses): metres [right, up, forward] from the point between the feet
// on the floor; angles in degrees [pitch, yaw, roll] with pitch + = bow forward, yaw + = turn to
// his left, roll + = lean to his right. Arms are written in that same space, then stored relative
// to the shoulder in the CHEST frame as direction + reach, so a hand swings on an arc and the
// torso's twist carries it.
import * as THREE from 'three';

const DEG = Math.PI / 180;
export const CH = {
  hip: 0,        // pelvis offset from rest: right, up, forward (m)
  hipR: 3, sp: 6, chR: 9, hd: 12,   // pitch, yaw, roll (rad)
  look: 15,      // 0..1 how much the head follows its target
  Rd: 16, Rr: 19, Rq: 20, Re: 24,   // sword arm: shoulder -> wrist direction, reach, blade attitude, elbow swivel
  Ld: 25, Lr: 28, Lq: 29, Le: 33,   // left arm: same, attitude of the open hand
  fi: 34,        // finger curl: index, others, thumb (0 open .. 1 fist)
  aim: 37,       // 0..1 chest follows the target's bearing
  N: 38,
};
const N = CH.N;
const GROUPS = { hip: [CH.hip, 3], hipR: [CH.hipR, 3], sp: [CH.sp, 3], ch: [CH.chR, 3], hd: [CH.hd, 3], look: [CH.look, 1], fi: [CH.fi, 3], aim: [CH.aim, 1] };
const ANGLES = new Set(['hipR', 'sp', 'ch', 'hd']);
const QUATS = [CH.Rq, CH.Lq], DIRS = [CH.Rd, CH.Ld];

/** Rest offsets of the torso chain and shoulders (character frame: x right, y up, -z forward). */
export const REST = {
  hips: new THREE.Vector3(0, 1.12, 0.02),
  spine: new THREE.Vector3(0, 0.26, 0),
  chest: new THREE.Vector3(0, 0.24, -0.02),
  shoulderR: new THREE.Vector3(0.56, 0.28, 0.02),
  shoulderL: new THREE.Vector3(-0.56, 0.28, 0.02),
};
const eu = new THREE.Euler(), q1 = new THREE.Quaternion(), m1 = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1);
/** Quaternion of an authored rotation (radians: bow, turn left, lean right). */
export function torsoQuat(p, y, r, out) { return out.setFromEuler(eu.set(-p, y, -r, 'YXZ')); }

/** Chest matrix (character frame) for torso channels stored in P. */
export function chestMatrix(P, out) {
  const v = new THREE.Vector3();
  out.compose(v.set(REST.hips.x + P[0], REST.hips.y + P[1], REST.hips.z - P[2]), torsoQuat(P[3], P[4], P[5], q1), one);
  out.multiply(m1.compose(REST.spine, torsoQuat(P[6], P[7], P[8], q1), one));
  return out.multiply(m1.compose(REST.chest, torsoQuat(P[9], P[10], P[11], q1), one));
}

/** Attitude of the blade: local -Y runs along the blade, -Z faces the cutting edge. */
export function bladeQuat(dir, edge, out = new THREE.Quaternion()) {
  const y = dir.clone().normalize().negate(), z = edge.clone().negate();
  z.addScaledVector(y, -z.dot(y)).normalize();
  const x = new THREE.Vector3().crossVectors(y, z);
  return out.setFromRotationMatrix(m1.makeBasis(x, y, z));
}
/** Attitude of the open left hand: local -Y along the fingers, +X out of the palm. */
export function palmQuat(fingers, palm, out = new THREE.Quaternion()) {
  const y = fingers.clone().normalize().negate(), x = palm.clone();
  x.addScaledVector(y, -x.dot(y)).normalize();
  const z = new THREE.Vector3().crossVectors(x, y);
  return out.setFromRotationMatrix(m1.makeBasis(x, y, z));
}
const A = ([r, u, f]) => new THREE.Vector3(r, u, -f);

/** The cutting edge leads the swing: unless a key says otherwise it faces the way the blade is about to go. */
function edgeOf(keys, k) {
  if (k.R.e) return A(k.R.e);
  const list = keys.filter((x) => x.R), i = list.indexOf(k), d = (j) => A(list[j].R.d).normalize();
  const mid = k.R.through && i > 0 && i < list.length - 1;
  return mid ? d(i + 1).sub(d(i - 1)) : i < list.length - 1 ? d(i + 1).sub(d(i)) : d(i).sub(d(i - 1));
}

/** Monotone cubic (Fritsch-Carlson) tangents: a key that is an extreme is reached with no speed and never overshot. */
function tangents(ts, vs, dim) {
  const n = ts.length, m = new Float64Array(n * dim);
  for (let c = 0; c < dim; c++) for (let k = 1; k < n - 1; k++) {
    const h0 = ts[k] - ts[k - 1], h1 = ts[k + 1] - ts[k];
    const d0 = (vs[k * dim + c] - vs[(k - 1) * dim + c]) / h0, d1 = (vs[(k + 1) * dim + c] - vs[k * dim + c]) / h1;
    if (d0 * d1 <= 0) continue;
    const w0 = 2 * h1 + h0, w1 = h1 + 2 * h0;
    m[k * dim + c] = (w0 + w1) / (w0 / d0 + w1 / d1);
  }
  return m;
}
function track(i0, dim, keys) {
  keys.sort((a, b) => a[0] - b[0]);
  const ts = keys.map((k) => k[0]), vs = new Float64Array(keys.length * dim);
  keys.forEach((k, i) => { for (let c = 0; c < dim; c++) vs[i * dim + c] = k[1][c]; });
  return { i0, dim, ts, vs, ms: tangents(ts, vs, dim), n: ts.length };
}
function sample(T, t, out) {
  const { ts, vs, ms, dim, n, i0 } = T;
  if (n === 1 || t <= ts[0]) { for (let c = 0; c < dim; c++) out[i0 + c] = vs[c]; return; }
  if (t >= ts[n - 1]) { for (let c = 0; c < dim; c++) out[i0 + c] = vs[(n - 1) * dim + c]; return; }
  let k = 0; while (t > ts[k + 1]) k++;
  const h = ts[k + 1] - ts[k], u = (t - ts[k]) / h, u2 = u * u, u3 = u2 * u;
  const a = 2 * u3 - 3 * u2 + 1, b = (u3 - 2 * u2 + u) * h, c0 = -2 * u3 + 3 * u2, d = (u3 - u2) * h;
  const p = k * dim, q = p + dim;
  for (let c = 0; c < dim; c++) out[i0 + c] = a * vs[p + c] + b * ms[p + c] + c0 * vs[q + c] + d * ms[q + c];
}

/** Unit directions and quaternions drift off the sphere while interpolating: bring them back. */
export function tidy(P) {
  for (const i of DIRS) { const l = Math.hypot(P[i], P[i + 1], P[i + 2]) || 1; P[i] /= l; P[i + 1] /= l; P[i + 2] /= l; }
  for (const i of QUATS) { const l = Math.hypot(P[i], P[i + 1], P[i + 2], P[i + 3]) || 1; P[i] /= l; P[i + 1] /= l; P[i + 2] /= l; P[i + 3] /= l; }
  return P;
}

/**
 * Compile a clip. keys: [{ t, hip, hipR, sp, ch, hd, look, aim, fi, R:{p,d,e,el}, L:{p,d,n,el} }]
 * Every group is optional in every key but the first (missing groups there come from `base`).
 */
export function compileClip(def, base = null) {
  const keys = def.keys.map((k) => ({ ...k }));
  if (base) for (const g of [...Object.keys(GROUPS), 'R', 'L']) if (keys[0][g] === undefined) keys[0][g] = base[g];
  const tracks = [];
  for (const g in GROUPS) {
    const [i0, dim] = GROUPS[g], list = [];
    for (const k of keys) if (k[g] !== undefined) {
      const v = [].concat(k[g]);
      list.push([k.t + ((def.lag && def.lag[g]) || 0) * (k === keys[0] ? 0 : 1), ANGLES.has(g) ? v.map((x) => x * DEG) : v]);
    }
    tracks.push(track(i0, dim, list));
  }
  // arms: into the chest frame the torso tracks give at the moment of the key
  const P = new Float64Array(N), M = new THREE.Matrix4(), Mi = new THREE.Matrix4(), Q = new THREE.Quaternion();
  for (const [g, sh, iD, iR, iQ, iE] of [['R', REST.shoulderR, CH.Rd, CH.Rr, CH.Rq, CH.Re], ['L', REST.shoulderL, CH.Ld, CH.Lr, CH.Lq, CH.Le]]) {
    const D = [], R = [], K = [], E = [];
    let prev = null;
    for (const k of keys) {
      if (!k[g]) continue;
      const a = k[g];
      for (const T of tracks) sample(T, k.t, P);
      Mi.copy(chestMatrix(P, M)).invert();
      Q.setFromRotationMatrix(Mi);
      const v = A(a.p).applyMatrix4(Mi).sub(sh), r = v.length();
      const q = g === 'R' ? bladeQuat(A(a.d), edgeOf(keys, k)) : palmQuat(A(a.d), A(a.n));
      q.premultiply(Q);
      if (prev && prev.dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      prev = q.clone();
      const t = k.t + ((def.lag && def.lag[g]) || 0) * (k === keys[0] ? 0 : 1), tq = t + ((def.lag && def.lag[g === 'R' ? 'blade' : 'palm']) || 0) * (k === keys[0] ? 0 : 1);
      D.push([t, [v.x / r, v.y / r, v.z / r]]); R.push([t, [r]]); E.push([t, [(a.el || 0) * DEG]]);
      K.push([tq, [q.x, q.y, q.z, q.w]]);
    }
    tracks.push(track(iD, 3, D), track(iR, 1, R), track(iQ, 4, K), track(iE, 1, E));
  }
  return { ...def, tracks, dur: def.dur || keys[keys.length - 1].t };
}
export function sampleClip(clip, t, out) {
  for (const T of clip.tracks) sample(T, t, out);
  return tidy(out);
}

/** out = a + (b - a) * k, quaternions on the near side. */
export function mixPose(a, b, k, out) {
  for (let i = 0; i < N; i++) out[i] = a[i] + (b[i] - a[i]) * k;
  for (const i of QUATS) {
    const d = a[i] * b[i] + a[i + 1] * b[i + 1] + a[i + 2] * b[i + 2] + a[i + 3] * b[i + 3];
    if (d < 0) for (let c = 0; c < 4; c++) out[i + c] = a[i + c] + (-b[i + c] - a[i + c]) * k;
  }
  return tidy(out);
}

const _c = new THREE.Matrix4(), _ci = new THREE.Matrix4(), _cq = new THREE.Quaternion(), _q = new THREE.Quaternion(), _h = new THREE.Vector3();
const ARMS = { R: [CH.Rd, CH.Rr, CH.Rq, REST.shoulderR], L: [CH.Ld, CH.Lr, CH.Lq, REST.shoulderL] };
/** Wrist and attitude of an arm in the character's own frame, whatever the trunk does. */
export function handOf(P, side, out) {
  const [iD, iR, iQ, sh] = ARMS[side];
  chestMatrix(P, _c); _cq.setFromRotationMatrix(_c);
  out.p.set(P[iD], P[iD + 1], P[iD + 2]).multiplyScalar(P[iR]).add(sh).applyMatrix4(_c);
  out.q.set(P[iQ], P[iQ + 1], P[iQ + 2], P[iQ + 3]).premultiply(_cq);
  return out;
}
/** The other way: the arm channels that put the wrist there with the trunk P has. */
export function setHand(P, side, p, q) {
  const [iD, iR, iQ, sh] = ARMS[side];
  chestMatrix(P, _c); _cq.setFromRotationMatrix(_c).invert();
  _h.copy(p).applyMatrix4(_ci.copy(_c).invert()).sub(sh);
  const l = _h.length() || 1; _q.copy(q).premultiply(_cq);
  const s = P[iQ] * _q.x + P[iQ + 1] * _q.y + P[iQ + 2] * _q.z + P[iQ + 3] * _q.w < 0 ? -1 : 1;
  P[iD] = _h.x / l; P[iD + 1] = _h.y / l; P[iD + 2] = _h.z / l; P[iR] = l;
  P[iQ] = _q.x * s; P[iQ + 1] = _q.y * s; P[iQ + 2] = _q.z * s; P[iQ + 3] = _q.w * s;
}

/**
 * Inertial blending: at a change of clip the difference in value AND speed between what was on
 * screen and what the new clip wants is kept and dies along a quintic. No cross-fade, no pop.
 */
export class Inertia {
  constructor() {
    this.out = new Float64Array(N); this.vel = new Float64Array(N);
    this.x0 = new Float64Array(N); this.v0 = new Float64Array(N); this.T = new Float64Array(N);
    this.A = new Float64Array(N); this.B = new Float64Array(N); this.C = new Float64Array(N); this.D = new Float64Array(N);
    this.t = 1e9; this.dur = 0; this.want = 0; this.keep = 1; this.fresh = true;
  }
  /**
   * The next step starts a new clip: absorb the seam in `seconds`. keep: how much of the old speed
   * lives on (1 = the limb swings through and returns, 0 = it was stopped dead by a blow).
   */
  cut(seconds, keep = 1) { this.want = seconds; this.keep = keep; }
  snap() { this.fresh = true; this.want = 0; this.t = 1e9; }
  /** Nothing left to absorb: from now on the target is shown as it comes. */
  rest() { this.want = 0; this.t = 1e9; }
  /** target: channels of the clip now; ahead: channels one dt later (its own speed). Returns the pose to show. */
  step(target, ahead, dt) {
    const { out, vel } = this;
    if (this.fresh) { out.set(target); vel.fill(0); this.fresh = false; return out; }
    for (const i of QUATS) {
      const d = out[i] * target[i] + out[i + 1] * target[i + 1] + out[i + 2] * target[i + 2] + out[i + 3] * target[i + 3];
      if (d < 0) for (let c = 0; c < 4; c++) { target[i + c] = -target[i + c]; ahead[i + c] = -ahead[i + c]; }
    }
    if (this.want > 0) {
      const T = this.want; this.want = 0; this.t = 0; this.dur = T;
      for (let i = 0; i < N; i++) {
        let x = out[i] - target[i], v = vel[i] * this.keep - (dt > 1e-7 ? (ahead[i] - target[i]) / dt : 0);
        const s = x < 0 ? -1 : 1; x *= s; v *= s;
        const t1 = T, a = Math.min(0, (-8 * v * t1 - 20 * x) / (t1 * t1));
        const t2 = t1 * t1, t3 = t2 * t1;
        this.x0[i] = x * s; this.v0[i] = v * s; this.T[i] = t1; this.D[i] = a * s;
        this.A[i] = (-s * (a * t2 + 6 * v * t1 + 12 * x)) / (2 * t3 * t2);
        this.B[i] = (s * (3 * a * t2 + 16 * v * t1 + 30 * x)) / (2 * t2 * t2);
        this.C[i] = (-s * (3 * a * t2 + 12 * v * t1 + 20 * x)) / (2 * t3);
      }
    }
    this.t += dt;
    const t = this.t, live = t < this.dur;
    for (let i = 0; i < N; i++) {
      let o = 0;
      if (live && t < this.T[i]) o = ((((this.A[i] * t + this.B[i]) * t + this.C[i]) * t + this.D[i] * 0.5) * t + this.v0[i]) * t + this.x0[i];
      const y = target[i] + o;
      if (dt > 1e-7) vel[i] = (y - out[i]) / dt;
      out[i] = y;
    }
    return tidy(out);
  }
}
