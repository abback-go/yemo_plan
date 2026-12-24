// OWNER: duel/motion. Attitudes, rotation vectors, C1 rotation splines and the decay curves of the
// inertial transitions. Everything is in VIEW space: +X right, +Y up, -Z ahead, metres and radians.
import * as THREE from 'three';

export const RAD = Math.PI / 180;
export const TAU = Math.PI * 2;
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const Q = () => new THREE.Quaternion();
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (x) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
export const smoother = (x) => { const t = clamp(x, 0, 1); return t * t * t * (t * (6 * t - 15) + 10); };
/** 0 → 1 between a and b, smooth at both ends. */
export const ramp = (a, b, x) => smooth((x - a) / (b - a));

const UP = V(0, 1, 0), _z = V(), _x0 = V(), _y0 = V(), _x = V(), _y = V(), _m = new THREE.Matrix4(), _q = Q(), _q2 = Q(), _v = V();

/**
 * Attitude of the sword from [yaw, pitch, roll] in degrees.
 *   yaw, pitch   where the TIP points (yaw + = right of the view, pitch + = up)
 *   roll         where the wrist-side edge (+X) points, seen along the blade:
 *                0 = right (palm up), 90 = up (thumb up, knuckle bow below), 180 = left (palm down)
 * A cut leads with the knuckle-side edge (-X): right-to-left cuts want roll ~0, left-to-right ~180.
 */
export function swordAt([yaw, pitch, roll], out = Q()) {
  const a = yaw * RAD, b = pitch * RAD, c = roll * RAD;
  _z.set(-Math.sin(a) * Math.cos(b), -Math.sin(b), Math.cos(a) * Math.cos(b));       // sword +Z = away from the tip
  return basis(_z, c, 1, out);
}
/**
 * Attitude of the LEFT hand from [yaw, pitch, roll] in degrees.
 *   yaw, pitch   where the straight fingers point
 *   roll         where the back of the hand points: 0 = up (palm down), 90 = left (thumb up), 180 = down (palm up)
 */
export function handAt([yaw, pitch, roll], out = Q()) {
  const a = yaw * RAD, b = pitch * RAD, c = roll * RAD;
  _z.set(-Math.sin(a) * Math.cos(b), -Math.sin(b), Math.cos(a) * Math.cos(b));
  return basis(_z, c, 1, out);
}
function basis(z, roll, s, out) {
  // x0 = the horizontal direction to the right of the pointing direction; steep pitches stay well defined
  _x0.crossVectors(UP, z);
  if (_x0.lengthSq() < 1e-6) _x0.set(1, 0, 0);
  _x0.normalize();
  _y0.crossVectors(z, _x0);
  _x.copy(_x0).multiplyScalar(Math.cos(roll)).addScaledVector(_y0, s * Math.sin(roll));
  _y.crossVectors(z, _x);
  return out.setFromRotationMatrix(_m.makeBasis(_x, _y, z));
}
/** Attitude from a tip direction and the direction of the wrist-side edge (free of the yaw/pitch poles). */
export function swordDir(tip, edge, out = Q()) {
  _z.fromArray(tip).normalize().negate(); _x.fromArray(edge);
  _x.addScaledVector(_z, -_x.dot(_z)).normalize();
  return out.setFromRotationMatrix(_m.makeBasis(_x, _y.crossVectors(_z, _x), _z));
}

/**
 * Yaw and pitch of a sword held at p whose point `reach` metres up the blade appears in the world picture
 * az degrees right and el degrees above the crosshair. widen = tan(half world fov) / tan(half viewmodel fov).
 */
export function yawPitchTo(p, az, el, reach, widen) {
  const a = az * RAD, e = el * RAD, c = Math.cos(e);
  _v.set((c * Math.sin(a)) / widen, Math.sin(e) / widen, -c * Math.cos(a)).normalize();
  _x.fromArray(p);
  const b = _v.dot(_x), D = b * b - _x.lengthSq() + reach * reach;
  _v.multiplyScalar(b + Math.sqrt(Math.max(0, D))).sub(_x).normalize();
  return [Math.atan2(_v.x, -_v.z) / RAD, Math.asin(clamp(_v.y, -1, 1)) / RAD];
}

// ------------------------------------------------------------------ rotation vectors
/** Rotation vector (axis * angle, |angle| <= pi) of a unit quaternion. */
export function logQ(q, out) {
  const s = q.w < 0 ? -1 : 1, x = q.x * s, y = q.y * s, z = q.z * s, n = Math.hypot(x, y, z);
  const k = n < 1e-9 ? 2 : (2 * Math.atan2(n, q.w * s)) / n;
  return out.set(x * k, y * k, z * k);
}
export function expQ(v, out) {
  const a = v.length();
  if (a < 1e-9) return out.set(v.x / 2, v.y / 2, v.z / 2, 1).normalize();
  const s = Math.sin(a / 2) / a;
  return out.set(v.x * s, v.y * s, v.z * s, Math.cos(a / 2));
}
/** log(a^-1 b): the turn from a to b in a's own axes. */
export const deltaQ = (a, b, out) => logQ(_q.copy(a).invert().multiply(b), out);

/**
 * Cubic Hermite for rotations (Kim, Kim, Shin 1995): from qa to qb over h seconds with body-frame
 * angular velocities wa, wb. Returns the control rotation vectors; eval with rotSpline().
 */
export function rotSegment(qa, qb, wa, wb, h) {
  const w1 = wa.clone().multiplyScalar(h / 3), w3 = wb.clone().multiplyScalar(h / 3);
  const m = expQ(_v.copy(w1).negate(), Q()).multiply(_q2.copy(qa).invert()).multiply(qb).multiply(expQ(_v.copy(w3).negate(), Q()));
  return { q: qa, w1, w2: logQ(m, V()), w3 };
}
export function rotSpline(seg, u, out) {
  const n = 1 - u, b1 = 1 - n * n * n, b3 = u * u * u, b2 = 3 * u * u - 2 * b3;
  out.copy(seg.q);
  out.multiply(expQ(_v.copy(seg.w1).multiplyScalar(b1), _q));
  out.multiply(expQ(_v.copy(seg.w2).multiplyScalar(b2), _q));
  return out.multiply(expQ(_v.copy(seg.w3).multiplyScalar(b3), _q)).normalize();
}

// ------------------------------------------------------------------ inertial transitions
/**
 * What is left at u = t / T of a pose offset (1 → 0). A quintic that lands with zero speed and zero
 * acceleration. snap 0 leaves with zero speed too; snap 1 leaves at 3 / T, for actions that must
 * answer the key within the first frame.
 */
export function fadeOffset(u, snap) {
  if (u >= 1) return 0;
  const n = 1 - u, k = 1 - snap;
  return n * n * n * (1 + 3 * u * k + 6 * u * u * k);
}
/** Travel per unit of old speed at time t: starts at slope 1, brakes at once, gone (speed and acceleration too) at T. */
export function fadeSpeed(t, T) {
  if (t >= T) return 0;
  const n = 1 - t / T;
  return t * n * n * n;
}

/** Damped spring, semi-implicit with sub-steps (k = stiffness 1/s², z = damping ratio). */
export function spring(s, target, k, z, dt) {
  if (dt <= 0) return s.x;
  const n = Math.max(1, Math.ceil(dt * 480)), h = dt / n, c = 2 * z * Math.sqrt(k);
  for (let i = 0; i < n; i++) { s.v += (k * (target - s.x) - c * s.v) * h; s.x += s.v * h; }
  return s.x;
}
