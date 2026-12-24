// OWNER: duel/motion. Tools for writing flourishes (no clips in here). A flourish is written as what the STEEL
// does (a curve) and how much of it the hand takes; the rest is finger play: the hilt moves in the fist
// (track S of the clip format), and the fingers give way where it does.
import { V, Q, RAD, clamp, smooth, expQ, logQ, swordAt, swordDir, yawPitchTo } from '../math.js';
import { arrayToFingers, bakeTrack, trackAt, bakeRot, rotAt, WIDEN } from '../clip.js';
import { GRIP } from '../../arms/index.js';

export const STEP = 1 / 120;
/** Where thumb and index hold the hilt while the other fingers let it swing (sword frame, m along the grip). */
export const PINCH = -0.045;

/** Scalar curve through [t, value, k] points (k: speed through the point, as in clip keys). */
export function curve(points) {
  const K = bakeTrack(points.map(([t, v, k]) => ({ t, x: [v], k })));
  return (t) => trackAt(K, 0, t);
}
/** Attitude curve through [t, Quaternion, k] points. */
export function turning(points) {
  const T = bakeRot(points.map(([t, q, k]) => ({ t, q, k })));
  return (t) => rotAt(T, t, Q());
}
/** Keys every `every` ticks from fn(t) -> key parts. */
export function dense(t0, t1, fn, every = 1) {
  const n = Math.max(1, Math.round((t1 - t0) / (STEP * every))), out = [];
  for (let i = 0; i <= n; i++) { const t = t0 + ((t1 - t0) * i) / n; out.push({ t, k: 1, ...fn(t) }); }
  return out;
}

/** Right-hand finger shapes: how far index, middle, ring, little finger and thumb have gone from the grip to `to`. */
export function fingersOf(resolve) {
  const obj = () => ({ f: [[], [], [], []], t: [], c: 0 }), at = (n) => arrayToFingers(resolve(n, 'R'), 0, obj());
  const grip = at('grip');
  return (w, to = 'release', thumb = to) => {
    const a = at(to), b = at(thumb), o = obj();
    for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) o.f[i][k] = grip.f[i][k] + (a.f[i][k] - grip.f[i][k]) * w[i];
    for (let k = 0; k < 5; k++) o.t[k] = grip.t[k] + (b.t[k] - grip.t[k]) * w[4];
    o.c = grip.c + (a.c - grip.c) * (w[2] + w[3]) / 2;
    return o;
  };
}

/** The sword in the fist: turned by q about the point z = at of the grip, and lifted off the palm by `lift` metres. */
export function inHand(q, at = PINCH, lift = 0) {
  const c = V(0, 0, at), r = c.clone().applyQuaternion(q);
  return { p: [c.x - r.x, c.y - r.y + lift, c.z - r.z], q: q.clone() };
}
const X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);
/**
 * End for end through the open hand, u 0..1: the hilt spins flat over palm and fingers (the point leaves past the finger
 * tips), and rolls about itself so that the knuckle bow swings over the open side and is back over the knuckles at the end.
 */
export function reversal(u, lift = 0, lead = 0) {
  const a = Math.PI * u, b = Math.PI * clamp(u + lead * Math.sin(Math.PI * u), 0, 1);
  const q = Q().setFromAxisAngle(Y, a).multiply(Q().setFromAxisAngle(Z, -b));
  return inHand(q, PINCH + (GRIP.flipAt - PINCH) * smooth(u), lift * Math.sin(Math.PI * clamp(u, 0, 1)));
}

/** Forearm of a relaxed wrist in the frame of the fist (sword axes): what makes an attitude easy or impossible for the arm. */
const ARM = V(0.79, -0.21, 0.57).normalize();
/**
 * Attitude of the steel in a reversed grip: point along `tip`, turned about itself so that the forearm comes from `arm`
 * (view-space direction from the hand toward the elbow).
 */
export function heldReversed(tip, arm) {
  const z = V(...tip).normalize(), a = V(...arm).normalize(), x0 = a.clone().addScaledVector(z, -a.dot(z)).normalize(), y0 = V().crossVectors(z, x0);
  // the fist looks along +z of the steel's point; the best turn puts ARM's part across the blade onto the arm's
  const w = -Math.atan2(ARM.y, ARM.x), x = x0.multiplyScalar(Math.cos(w)).addScaledVector(y0, Math.sin(w));
  return swordDir(tip, x.toArray());
}

/** Shortest turn that takes direction a to direction b. */
const between = (a, b) => Q().setFromUnitVectors(a, b);
const tipOf = (q) => V(0, 0, -1).applyQuaternion(q);
/** Unit direction, degrees right / up. */
export const aim = (yaw, pitch) => V(Math.sin(yaw * RAD) * Math.cos(pitch * RAD), Math.sin(pitch * RAD), -Math.cos(yaw * RAD) * Math.cos(pitch * RAD));

/**
 * The blade runs round a cone about `axis` and never twists on the way: every turn comes back to the same attitude.
 * rest = attitude it belongs to (guard). Returns at(turn, open) -> attitude, turn in rounds clockwise on the screen from
 * the rest direction, open = opening angle of the cone (1 = as wide as rest is from the axis).
 */
export function cone(axis, rest) {
  const t = tipOf(rest), base = between(t, axis).multiply(rest), w0 = logQ(between(axis, t), V());
  return {
    wide: w0.length(),
    at(turn, open, share = 1) {
      const w = w0.clone().applyAxisAngle(axis, turn * 2 * Math.PI).multiplyScalar(open * share);
      return expQ(w, Q()).multiply(base);
    },
  };
}

/** Degrees right / up of the crosshair at which the point of a sword held at p is seen. */
export function seen(p, q, reach) {
  const v = tipOf(q).multiplyScalar(reach).add(V(...p));
  return [Math.atan2(v.x * WIDEN, -v.z) / RAD, Math.atan2(v.y * WIDEN, Math.hypot(v.x * WIDEN, v.z)) / RAD];
}
/** Attitude of a sword held at p whose point is seen az / el degrees from the crosshair. */
export const pointing = (p, az, el, roll, reach) => swordAt([...yawPitchTo(p, az, el, reach, WIDEN), roll]);
/** Slower at both ends than in the middle: k 0 = even, 1 = from rest to rest. */
export const swell = (u, k) => u - (k / (2 * Math.PI)) * Math.sin(2 * Math.PI * u);
export { swordAt, swordDir };
