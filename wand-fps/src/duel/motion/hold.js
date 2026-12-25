// OWNER: duel/motion. Fingers on a hilt that turns in the hand. While the sword goes end for end (flourish `reverse`) it
// never floats: the thumb and at least one other finger tip stay on it. Every finger looks for the handle on its own
// (small search over its joints, from where it was a moment ago): the ones it leaves behind stay half curled, the ones it
// comes to close on it. Run once, when the clips are baked.
import * as THREE from 'three';
import { fingerChain, thumbChain } from '../arms/hands.js';
import { clamp } from './math.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const HANDLE = { from: -0.06, to: 0.088, r: 0.0098 };          // the round of the grip and the pommel behind it, sword frame (arms/rapier.js SOLID)
const TIP_R = [0.0072, 0.0075, 0.007, 0.0062], BODY_R = [0.0092, 0.0094, 0.0089, 0.0078], THUMB_R = 0.0088;
const LOW = [-0.1, 0.12, 0.05], HIGH = [1.62, 1.72, 1.0], T_LOW = [-0.45, -0.35, -0.2, -0.1, -0.15], T_HIGH = [0.75, 0.7, 0.9, 0.95, 1.1];

/** Distance from p to the handle's axis (segment a..b); > 0 outside. */
const _d = V(), _e = V();
function away(p, a, b) { _d.subVectors(b, a); const u = clamp(_e.subVectors(p, a).dot(_d) / _d.lengthSq(), 0, 1); return _e.copy(a).addScaledVector(_d, u).distanceTo(p); }

/**
 * handInSword: arms.grip.handInSword. Returns { solve(rel, was, dt), gaps(rel, pose) }: rel = { p, q } the sword as seen from the closed fist.
 */
export function createHold(handInSword) {
  const M = handInSword.clone().invert(), a = V(), b = V(), J = [V(), V(), V(), V()], m = V(), T = new THREE.Matrix4();
  function lay(rel) {
    T.makeRotationFromQuaternion(rel.q).setPosition(...rel.p).premultiply(M);
    a.set(0, 0, HANDLE.from).applyMatrix4(T); b.set(0, 0, HANDLE.to).applyMatrix4(T);
  }
  /** Steel inside a finger, squared and summed over the bones. */
  function inside(r, tip) {
    let s = 0;
    for (let k = 0; k < 3; k++) for (const w of [0.35, 0.7, 1]) { const g = away(m.lerpVectors(J[k], J[k + 1], w), a, b) - HANDLE.r - (k === 2 && w === 1 ? tip : r); if (g < 0) s += g * g; }
    return s;
  }
  const costF = (i, x, spread, cup, was, pref) => {
    fingerChain(i, [x[0], x[1], x[2], spread], cup, J);
    const g = away(J[3], a, b) - HANDLE.r - TIP_R[i];
    let c = 2.2e4 * Math.min(g * g, 0.0009) + 1.6e5 * inside(BODY_R[i], TIP_R[i]);
    for (let k = 0; k < 3; k++) c += 0.35 * (x[k] - was[k]) ** 2 + 0.28 * (x[k] - pref[k]) ** 2;
    return c + 1.2 * (x[2] - 0.6 * x[1]) ** 2;
  };
  const costT = (x, was, pref, will) => {
    thumbChain(x, J);
    const g = away(J[3], a, b) - HANDLE.r - THUMB_R;
    let c = 4.5e4 * g * g + 1.6e5 * inside(0.0098, THUMB_R);
    for (let k = 0; k < 5; k++) c += 0.3 * (x[k] - was[k]) ** 2 + will * (x[k] - pref[k]) ** 2;
    return c;
  };
  /** Pattern search from `from` (or x0), no joint further than `step` away from x0. */
  function search(x0, lo, hi, step, cost, from = x0) {
    const x = [...from]; let best = cost(x);
    for (let h = step; h > 0.012; h *= 0.5) for (let n = 0; n < 6; n++) {
      let moved = false;
      for (let k = 0; k < x.length; k++) for (const s of [h, -h]) {
        const v = clamp(x[k] + s, Math.max(lo[k], x0[k] - step), Math.min(hi[k], x0[k] + step)), old = x[k];
        if (v === old) continue;
        x[k] = v; const c = cost(x);
        if (c < best - 1e-9) { best = c; moved = true; } else x[k] = old;
      }
      if (!moved) break;
    }
    return x;
  }
  return {
    /** Next hand shape: `was` = the one before, step = rad a joint may have moved since, rest = the shape a finger falls into when the hilt has left it; will = how much the thumb wants that shape. */
    solve(rel, was, step, rest, will = 0.12) {
      lay(rel);
      const o = { f: [], t: null, c: was.c + clamp(rest.c - was.c, -0.03, 0.03) };
      for (let i = 0; i < 4; i++) {
        const w = was.f[i], sp = w[3] + clamp(rest.f[i][3] - w[3], -0.04, 0.04);
        o.f.push([...search(w.slice(0, 3), LOW, HIGH, step, (x) => costF(i, x, sp, o.c, w, rest.f[i])), sp]);
      }
      const cost = (x) => costT(x, was.t, rest.t, will);
      o.t = search(was.t, T_LOW, T_HIGH, step, cost);
      // the thumb can come to rest on either side of the hilt: also try from as far as it can get toward the shape it wants
      const other = search(was.t, T_LOW, T_HIGH, step, cost, was.t.map((v, k) => v + clamp(rest.t[k] - v, -step, step)));
      if (cost(other) < cost(o.t)) o.t = other;
      return o;
    },
    /** Metres between each finger tip (index … little finger, thumb) and the surface of the hilt. */
    gaps(rel, pose) {
      lay(rel);
      const g = [0, 1, 2, 3].map((i) => { fingerChain(i, pose.f[i], pose.c, J); return away(J[3], a, b) - HANDLE.r - TIP_R[i]; });
      thumbChain(pose.t, J); g.push(away(J[3], a, b) - HANDLE.r - THUMB_R);
      return g;
    },
  };
}
