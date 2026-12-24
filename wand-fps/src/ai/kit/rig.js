// OWNER: ai. Skeleton + posing helpers for the procedural enemy rigs.
//
// Bind pose: every bone has an IDENTITY bind rotation, so a bone's local axes
// equal the character axes at rest (Y up, forward = -Z, right = +X). Bone
// definitions give ABSOLUTE rest positions in character space; boneInverses
// are pure translations and are shared by every instance of a model.
//
// Posing happens in world space: FK rotations for the trunk, analytic
// two-bone IK for legs/arms (planted feet, aimed hands), and an orientation
// solver that turns "this bone's rest direction/pole must point here" into a
// local quaternion under the current parent transform.
import * as THREE from 'three';

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3();
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
const _eu = new THREE.Euler();

/** Template shared by all instances of a model: names, parents, rest positions, inverses. */
export class RigTemplate {
  /** defs: [[name, parentName|null, [x,y,z] absolute rest position]] */
  constructor(defs) {
    this.names = defs.map((d) => d[0]);
    this.index = new Map(this.names.map((n, i) => [n, i]));
    this.parent = defs.map((d) => (d[1] ? this.index.get(d[1]) : -1));
    this.abs = defs.map((d) => new THREE.Vector3(...d[2]));
    this.local = this.abs.map((p, i) => (this.parent[i] >= 0 ? p.clone().sub(this.abs[this.parent[i]]) : p.clone()));
    this.inverses = this.abs.map((p) => new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z));
  }
  rest(name) { return this.abs[this.index.get(name)]; }
}

/** One posable skeleton instance. */
export class Rig {
  constructor(tpl) {
    this.tpl = tpl;
    this.bones = tpl.names.map((n) => { const b = new THREE.Bone(); b.name = n; return b; });
    this.by = {};
    tpl.names.forEach((n, i) => { this.by[n] = this.bones[i]; const p = tpl.parent[i]; if (p >= 0) this.bones[p].add(this.bones[i]); });
    this.root = this.bones[0];
    this.collapsed = null;             // Set of bone indices kept at scale 0 by reset() (hidden rubble)
    this.skeleton = new THREE.Skeleton(this.bones, tpl.inverses.map((m) => m.clone()));
    this.reset();
  }
  reset() {
    const c = this.collapsed;
    this.bones.forEach((b, i) => { b.position.copy(this.tpl.local[i]); b.quaternion.identity(); const s = c && c.has(i) ? 0 : 1; b.scale.set(s, s, s); });
  }
  b(name) { return this.by[name]; }
  /** Local euler rotation (radians, order YXZ by default: yaw, then pitch, then roll). */
  rot(name, x, y = 0, z = 0, order = 'YXZ') {
    _eu.set(x, y, z, order);
    this.by[name].quaternion.setFromEuler(_eu);
    return this;
  }
  /** Multiply an extra local euler rotation onto the current one. */
  addRot(name, x, y = 0, z = 0, order = 'YXZ') {
    _eu.set(x, y, z, order);
    _q.setFromEuler(_eu);
    this.by[name].quaternion.multiply(_q);
    return this;
  }
  /** Offset a bone from its rest local position (character axes of the parent). */
  offset(name, x, y, z) {
    const i = this.tpl.index.get(name);
    this.by[name].position.copy(this.tpl.local[i]).add(_a.set(x, y, z));
    return this;
  }
  worldPos(name, out) { return this.by[name].getWorldPosition(out); }
  /** World position of a point given in the bone's local frame. */
  localToWorld(name, x, y, z, out) { return out.set(x, y, z).applyMatrix4(this.by[name].matrixWorld); }
  update(name) { this.by[name].updateMatrixWorld(true); }

  /**
   * Orient bone `name` so that its rest direction d0 (char space, unit) maps to world
   * direction d1 and its rest pole p0 maps (orthogonalised) toward world p1.
   */
  orient(name, d0, p0, d1, p1) {
    const bone = this.by[name];
    basis(d0, p0, _m);
    basis(d1, p1, _m2);
    _m2.multiply(_m.transpose());                   // R = F1 * F0^T
    _q.setFromRotationMatrix(_m2);                  // desired world rotation
    bone.parent.getWorldQuaternion(_q2);
    bone.quaternion.copy(_q2.invert().multiply(_q));
    bone.updateMatrixWorld(true);
  }
  /** Set a bone's WORLD rotation. */
  setWorldQuat(name, q) {
    const bone = this.by[name];
    bone.parent.getWorldQuaternion(_q2);
    bone.quaternion.copy(_q2.invert().multiply(q));
    bone.updateMatrixWorld(true);
  }

  /**
   * Two-bone IK: upper bone `u` (rest dir to child `l`), lower bone `l` (rest dir to `end`).
   * target: world point for `end`; pole: world direction the middle joint bends toward.
   * p0: rest pole of the chain (char space). Returns reach ratio (1 = fully extended).
   * hinge: keep the joint's axis for both bones, so neither turns over about its own length when the
   * chain folds past a right angle (duel; the old enemies are posed without it).
   */
  ik2(u, l, end, target, pole, p0, soft = 0.995, hinge = false) {
    const T = this.tpl;
    const iu = T.index.get(u), il = T.index.get(l), ie = T.index.get(end);
    const L1 = T.abs[il].distanceTo(T.abs[iu]), L2 = T.abs[ie].distanceTo(T.abs[il]);
    const d0u = _x.subVectors(T.abs[il], T.abs[iu]).normalize().clone();
    const d0l = _y.subVectors(T.abs[ie], T.abs[il]).normalize().clone();
    const A = this.by[u].getWorldPosition(_a);
    const dir = _b.subVectors(target, A);
    let dist = dir.length();
    if (dist < 1e-5) { dir.set(0, -1, 0); dist = 1e-5; } else dir.multiplyScalar(1 / dist);
    const maxR = (L1 + L2) * soft;
    const reach = dist / (L1 + L2);
    dist = Math.min(dist, maxR);
    dist = Math.max(dist, Math.abs(L1 - L2) + 1e-3);
    const ca = Math.min(1, Math.max(-1, (L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist)));
    const bend = _c.copy(pole).addScaledVector(dir, -pole.dot(dir));
    if (bend.lengthSq() < 1e-8) bend.set(0, 0, -1).addScaledVector(dir, -dir.z);
    bend.normalize();
    const mid = _d.copy(A).addScaledVector(dir, L1 * ca).addScaledVector(bend, L1 * Math.sqrt(Math.max(0, 1 - ca * ca)));
    const endP = _e.copy(A).addScaledVector(dir, dist);
    const du = new THREE.Vector3().subVectors(mid, A).normalize();
    const dl = new THREE.Vector3().subVectors(endP, mid).normalize();
    const bendC = bend.clone();
    if (hinge) {
      const ax = new THREE.Vector3().crossVectors(dir, bendC);              // the pole of each bone: its own direction turned a quarter about the joint
      this.orient(u, d0u, p0, du, new THREE.Vector3().crossVectors(ax, du));
      this.orient(l, d0l, p0, dl, new THREE.Vector3().crossVectors(ax, dl));
      return reach;
    }
    this.orient(u, d0u, p0, du, bendC);
    this.orient(l, d0l, p0, dl, bendC);
    return reach;
  }
}

/** Orthonormal basis matrix with Y = d, Z = p orthogonalised against d. */
export function basis(d, p, out) {
  _y.copy(d).normalize();
  _z.copy(p).addScaledVector(_y, -p.dot(_y));
  if (_z.lengthSq() < 1e-10) { _z.set(0, 0, 1).addScaledVector(_y, -_y.z); if (_z.lengthSq() < 1e-10) _z.set(1, 0, 0).addScaledVector(_y, -_y.x); }
  _z.normalize();
  _x.crossVectors(_y, _z);
  return out.makeBasis(_x, _y, _z);
}

/** World quaternion whose local -Z points along `fwd` and +Y toward `up`. */
export function lookQuat(fwd, up, out) {
  _z.copy(fwd).normalize().negate();
  _y.copy(up).addScaledVector(_z, -up.dot(_z));
  if (_y.lengthSq() < 1e-10) _y.set(0, 1, 0).addScaledVector(_z, -_z.y);
  _y.normalize();
  _x.crossVectors(_y, _z);
  _m.makeBasis(_x, _y, _z);
  return out.setFromRotationMatrix(_m);
}

/** Critically-damped-ish spring on a scalar / vector (used for secondary motion and hit reactions). */
export class Spring {
  constructor(k = 120, d = 14) { this.k = k; this.d = d; this.x = 0; this.v = 0; }
  step(target, dt) { const a = (target - this.x) * this.k - this.v * this.d; this.v += a * dt; this.x += this.v * dt; return this.x; }
  kick(dv) { this.v += dv; }
  reset(x = 0) { this.x = x; this.v = 0; }
}
export class Spring3 {
  constructor(k = 120, d = 14) { this.k = k; this.d = d; this.x = new THREE.Vector3(); this.v = new THREE.Vector3(); }
  step(target, dt) {
    _a.subVectors(target, this.x).multiplyScalar(this.k).addScaledVector(this.v, -this.d);
    this.v.addScaledVector(_a, dt); this.x.addScaledVector(this.v, dt); return this.x;
  }
  stepZero(dt) {
    _a.copy(this.x).multiplyScalar(-this.k).addScaledVector(this.v, -this.d);
    this.v.addScaledVector(_a, dt); this.x.addScaledVector(this.v, dt); return this.x;
  }
  kick(x, y, z) { this.v.x += x; this.v.y += y; this.v.z += z; }
  reset() { this.x.set(0, 0, 0); this.v.set(0, 0, 0); }
}

export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
/** Wrap an angle to [-PI, PI]. */
export const wrapA = (a) => { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; };
/** Exponential approach factor for rate r (1/s). */
export const ease = (r, dt) => 1 - Math.exp(-r * dt);
