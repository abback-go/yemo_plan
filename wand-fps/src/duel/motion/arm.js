// OWNER: duel/motion. Where the elbow is, and how a fist gets from one attitude to another.
//
// Shoulder and elbow belong to the body: two bones from the shoulder to the wrist give the elbow, it hangs
// below the hand and outside of it, and it does not care how the hand is turned. The wrist takes up the
// difference; only where it would have to bend further than a wrist can (LIMIT) does the forearm give way.
//
// A fist turns the way a real one does: the forearm swings to its new direction by the shortest way and the
// hand turns over about that forearm (pronation), never through the turn no arm can make (palm up, on past
// the little finger, to palm down). splitTurn / applyTurn write the offset of a transition in those two parts.
import { V, Q, RAD, clamp, expQ, logQ } from './math.js';

export const ARM = {
  upper: 0.3, fore: 0.27,
  shoulder: { R: [0.2, -0.27, 0.06], L: [-0.2, -0.27, 0.06] },   // view space, seated a little low and back
  limit: 62 * RAD,                                                // forearm off the hand's own axis; the arms draw 0.7 of it (43 degrees)
  inside: 0.07, below: 0.05,                                      // m: the elbow stays this far out from the middle of the view and under the hand
};
export const DEFAULT_POLE = { R: [0.42, -0.72, 0.16], L: [-0.42, -0.72, 0.16] };

/** rad/s the forearm may turn on its own (the elbow of a cut swings at about 20). */
const RATE = 24;

const _s = V(), _d = V(), _p = V(), _e = V(), _f = V(), _h = V(), _x = V(), _q = Q();

/** Turn unit vector v toward unit vector to by at most a radians. */
function toward(v, to, a) {
  const c = clamp(v.dot(to), -1, 1), t = Math.acos(c);
  if (t <= a) return v.copy(to);
  _x.crossVectors(v, to); if (_x.lengthSq() < 1e-10) _x.set(0, 0, 1);
  return v.applyQuaternion(_q.setFromAxisAngle(_x.normalize(), a));
}

/**
 * side 'R' | 'L', wrist (view space), handQ = attitude of the hand frame, pole = where the elbow
 * would like to be, mem = { f, fresh } carries the forearm from frame to frame (dt seconds).
 * Writes the elbow; returns how far the pose asks the wrist to bend (1 = exactly at the limit).
 */
export function solveElbow(side, wrist, handQ, pole, out, mem = null, dt = 0) {
  const { upper: a, fore: b } = ARM, m = side === 'R' ? 1 : -1;
  _s.fromArray(ARM.shoulder[side]);
  _d.subVectors(wrist, _s);
  let d = _d.length();
  _d.multiplyScalar(1 / Math.max(d, 1e-6));
  d = clamp(d, 0.12, (a + b) * 0.985);                    // a longer reach brings the shoulder along
  const along = (a * a - b * b + d * d) / (2 * d), off = Math.sqrt(Math.max(0, a * a - along * along));
  _p.subVectors(pole, _s); _p.addScaledVector(_d, -_p.dot(_d)).normalize();
  // measured from the wrist, so that the forearm keeps its length whatever the shoulder does
  _e.copy(_d).multiplyScalar(along - d).addScaledVector(_p, off);
  // the elbow hangs: never in front of the body's middle, never above the fist
  _e.x = m * Math.max(m * _e.x, ARM.inside - m * wrist.x); _e.y = Math.min(_e.y, -ARM.below);
  _f.copy(_e).normalize();
  _h.set(0, 0, 1).applyQuaternion(handQ);
  const bend = Math.acos(clamp(_f.dot(_h), -1, 1)) / ARM.limit;
  if (mem) {
    if (!mem.f) mem.f = V();
    if (mem.fresh) mem.f.copy(_f); else toward(mem.f, _f, RATE * dt);
    mem.fresh = false;
    _f.copy(mem.f);
  }
  const t = Math.acos(clamp(_f.dot(_h), -1, 1));
  if (t > ARM.limit) { _e.copy(_f); _f.copy(_h); toward(_f, _e, ARM.limit); if (mem) mem.f.copy(_f); }
  out.copy(wrist).addScaledVector(_f, b);
  return bend;
}

// ------------------------------------------------------------------ how a fist turns over
const REF = V(0, 1, 0.15).normalize(), TIP = V(0, 0, -1), _z0 = V(), _z1 = V(), _t = V(), _u = V(), _r = V(), _i = Q(), _S = Q();
const BACK = 145 * RAD;                                   // no hand turns through here

/**
 * How far the hand is turned over, radians, from the thumb standing up: + = palm up, - = palm down (-180 = thumb down).
 * q = attitude of the sword, fore = the hand's own axis toward the wrist in the sword frame.
 */
export function pronation(q, fore) {
  _z0.copy(fore).applyQuaternion(q).negate();             // where the forearm points
  _t.copy(TIP).applyQuaternion(q); _t.addScaledVector(_z0, -_t.dot(_z0));
  _u.copy(REF).addScaledVector(_z0, -REF.dot(_z0)); if (_u.lengthSq() < 1e-6) _u.set(0, 0, 1);
  _r.crossVectors(_z0, _u);
  let a = Math.atan2(_t.dot(_r), _t.dot(_u));
  if (a > BACK) a -= 2 * Math.PI;
  return a;
}

/**
 * now = swing * want * twist: writes the swing (rotation vector, view space) into swing and returns the angle of the twist,
 * taken the way a hand can go. axis (sword frame) = what goes by the shortest way while the hand turns over about it: the
 * forearm (`fore`), or the steel (BLADE) for a move that has to bring its point somewhere at once.
 */
export function splitTurn(now, want, fore, swing, axis = fore) {
  _z0.copy(axis).applyQuaternion(want).normalize(); _z1.copy(axis).applyQuaternion(now).normalize();
  _S.setFromUnitVectors(_z0, _z1);
  logQ(_S, swing);
  _i.copy(want).invert().multiply(_S.invert()).multiply(now);
  let a = 2 * Math.atan2(_i.x * axis.x + _i.y * axis.y + _i.z * axis.z, _i.w);
  // turning about the hand's own axis (toward the wrist) by +a turns the thumb the way pronation() counts negative or positive
  const way = pronation(want, fore) - pronation(now, fore);
  while (a - way > Math.PI) a -= 2 * Math.PI; while (a - way < -Math.PI) a += 2 * Math.PI;
  return a;
}
/** The steel, away from the point (sword frame). */
export const BLADE = V(0, 0, 1);
/** q = swing * q * twist (about `axis`). */
export function applyTurn(q, swing, twist, axis) {
  q.premultiply(expQ(swing, _q));
  return q.multiply(expQ(_x.copy(axis).multiplyScalar(twist), _q));
}
