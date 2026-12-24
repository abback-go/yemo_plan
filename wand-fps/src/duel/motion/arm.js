// OWNER: duel/motion. Where the elbow is: shoulder and elbow stay with the body, the hand is where
// the pose puts it. Two bones give the bend, the wrist limits have the last word, so the forearm
// (and the sleeve on it) always leaves the hand at an angle a wrist can make.
import { V, Q, RAD, clamp } from './math.js';

export const ARM = {
  upper: 0.3, fore: 0.27,
  shoulder: { R: [0.2, -0.27, 0.06], L: [-0.2, -0.27, 0.06] },   // view space, seated a little low and back
  flex: 70 * RAD, dev: 30 * RAD,                                  // wrist: palm/back, thumb/little finger
};
export const DEFAULT_POLE = { R: [0.42, -0.72, 0.16], L: [-0.42, -0.72, 0.16] };

/** The wrist gives a moment after the hand has turned: the forearm follows with this rate (1/s). */
const FOLLOW = 55;

const _s = V(), _d = V(), _p = V(), _e = V(), _f = V(), _qi = Q();

/**
 * side 'R' | 'L', wrist (view space), handQ = attitude of the hand frame, pole = where the elbow
 * would like to be, mem = { flex, dev, fresh } carries the wrist from frame to frame (dt seconds).
 * Writes the elbow; returns how far past the limits the pose asked to bend (1 = exactly at the
 * limit), which the clip checks print.
 */
export function solveElbow(side, wrist, handQ, pole, out, mem = null, dt = 0) {
  const { upper: a, fore: b } = ARM;
  _s.fromArray(ARM.shoulder[side]);
  _d.subVectors(wrist, _s);
  let d = _d.length();
  _d.multiplyScalar(1 / Math.max(d, 1e-6));
  d = clamp(d, 0.12, (a + b) * 0.985);                    // a longer reach brings the shoulder along
  const along = (a * a - b * b + d * d) / (2 * d), off = Math.sqrt(Math.max(0, a * a - along * along));
  _p.subVectors(pole, _s); _p.addScaledVector(_d, -_p.dot(_d)).normalize();
  // measured from the wrist, so that the forearm keeps its length whatever the shoulder does
  _e.copy(_d).multiplyScalar(along - d).addScaledVector(_p, off);
  _f.copy(_e).normalize();
  // ---- wrist: forearm direction in the hand frame, straight = +Z
  _qi.copy(handQ).invert(); _f.applyQuaternion(_qi);
  let flex = Math.atan2(_f.y, Math.hypot(_f.z, 1e-4) * (_f.z < 0 ? -1 : 1));
  let dev = Math.asin(clamp(_f.x, -1, 1));
  const r = Math.hypot(flex / ARM.flex, dev / ARM.dev);
  const k = r > 0.8 ? (0.8 + 0.2 * (1 - Math.exp(-(r - 0.8) / 0.2))) / r : 1;       // soft shoulder on the limit
  flex *= k; dev *= k;
  if (mem) {
    if (!mem.fresh) { const f = 1 - Math.exp(-FOLLOW * dt); flex = mem.flex + (flex - mem.flex) * f; dev = mem.dev + (dev - mem.dev) * f; }
    mem.flex = flex; mem.dev = dev; mem.fresh = false;
  }
  _f.set(Math.sin(dev), Math.sin(flex) * Math.cos(dev), Math.cos(flex) * Math.cos(dev)).applyQuaternion(handQ);
  out.copy(wrist).addScaledVector(_f, b);
  return r;
}
