// OWNER: duel/combat. Where a melee blow lands. The blade's path across the picture is data
// (moves.js: sweep / stab), so the contact point lies where the drawn blade passes.
//
//   cut:    rays from the eye along the path, no more than 3 degrees apart. Every tick the REST of
//           the path is looked at against the foe as he stands now, and the contact is the point of
//           it closest to the crosshair (torso before limbs): the blow registers on the tick the
//           blade gets there, not when it first brushes an elbow at the edge of the picture.
//   thrust: the line of the crosshair, or the nearest line within the fan that meets the foe. It
//           registers when the point of the sword has run out that far, at the latest when it is
//           fully extended.
import * as THREE from 'three';
import { MELEE, sweepAt } from '../moves.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const RAD = Math.PI / 180;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;

const CUT_R = 0.07, STAB_R = 0.05;            // m, half thickness of the blow
const ROWS = [0, 6, -6, 12, -12];             // deg off the path that still count (blade width, haste)
const LIMB = 9;                               // deg of detour a torso contact is worth over a limb
const RINGS = [0, 3, 6, 9, 12];               // deg around the crosshair a thrust looks at
const STATIC = { hitboxes: false };

export function createSweep(ctx, foeOf) {
  const P = ctx.player;
  const F = V(), R = V(), U = V(), _az = [0, 0];
  const onlyFoe = { team: 'player', statics: false };

  /** Basis of the view (no roll, no recoil). */
  function view() {
    P.forward(F);
    R.set(Math.cos(P.yaw), 0, -Math.sin(P.yaw));
    U.crossVectors(R, F);
  }
  /** World direction az degrees right and el degrees up of the crosshair. */
  function dirAt(az, el, out = V()) {
    const a = az * RAD, e = el * RAD, c = Math.cos(e);
    return out.copy(F).multiplyScalar(c * Math.cos(a)).addScaledVector(R, c * Math.sin(a)).addScaledVector(U, Math.sin(e));
  }
  const cast = (dir, r, dist) => {
    const h = ctx.physics.sphereCast(P.eye, dir, r, dist, onlyFoe);
    return h && h.actor === foeOf() ? h : null;
  };
  /** Tip the path up or down so that its middle runs across the foe's body (at most MELEE.tiltDeg). */
  function tilt(def) {
    const e = foeOf();
    if (!e) return 0;
    const d = Math.max(0.6, Math.hypot(e.position.x - P.eye.x, e.position.z - P.eye.z) - 0.35), y = P.eye.y - e.position.y;
    const lo = Math.atan2(0.75 - y, d) / RAD, hi = Math.atan2(2.0 - y, d) / RAD, at = P.pitch / RAD + sweepAt(def, def.sweep[1][0], _az)[1];
    return clamp(clamp(at, lo, hi) - at, -MELEE.tiltDeg, MELEE.tiltDeg);
  }

  /** Best contact on the part of a cut's path after time t0: { t, az, h, dir } or null. */
  function onPath(def, t0) {
    const K = def.sweep, end = K[K.length - 1][0], off = tilt(def);
    let best = null, cost = 1e9;
    const from = Math.max(K[0][0], t0);
    if (from > end) return null;
    const span = Math.abs(sweepAt(def, end, [0, 0])[0] - sweepAt(def, from, [0, 0])[0]);
    const n = Math.max(1, Math.ceil(span / 3));
    for (let i = 0; i <= n; i++) {
      const t = lerp(from, end, i / n), [az, el] = sweepAt(def, t, _az);
      if (Math.abs(az) >= cost) continue;
      for (const row of ROWS) {
        const dir = dirAt(az, el + off + row), h = cast(dir, CUT_R, def.reach);
        if (!h) continue;
        const c = Math.abs(az) + Math.abs(row) * 0.6 + (h.part === 'limb' ? LIMB : 0);
        if (c < cost) { cost = c; best = { t, az, el: el + off + row, h, dir }; }
        if (h.part !== 'limb') break;
      }
    }
    return best;
  }
  /** Direction the edge travels in (world, unit) where the cut passes [az, el] at time t. */
  function cutDir(def, t, az, el) {
    const a = sweepAt(def, t - 0.004, [0, 0]), b = sweepAt(def, t + 0.004, [0, 0]);
    const d = dirAt(az + b[0] - a[0], el + b[1] - a[1]).sub(dirAt(az, el));
    return d.normalize().addScaledVector(F, 0.45).normalize();
  }
  /** Nearest line within the fan of a thrust that meets the foe: { h, dir, off } or null. */
  function inCone(def) {
    let limb = null;
    for (const ring of RINGS) {
      if (ring > def.fanDeg) break;
      for (let k = 0; k < (ring ? 10 : 1); k++) {
        const a = (k / 10) * Math.PI * 2, dir = dirAt(ring * Math.cos(a), ring * Math.sin(a)), h = cast(dir, STAB_R, def.reach + 0.2);
        if (!h) continue;
        if (h.part !== 'limb') return { h, dir, off: ring };
        if (!limb) limb = { h, dir, off: ring };
      }
      if (limb && ring >= limb.off + 6) break;
    }
    return limb;
  }

  return {
    /** What this blow would meet from here: { h, dir, … } or null. Decides blade or sword-light, and tells the arm where to go. */
    find(def) {
      const e = foeOf();
      if (!e || Math.hypot(e.position.x - P.position.x, e.position.z - P.position.z) > def.reach) return null;
      view();
      const m = def.sweep ? onPath(def, 0) : inCone(def);
      return m && ctx.physics.lineOfSight(P.eye, m.h.point) ? m : null;
    },
    reaches(def) { return !!this.find(def); },
    /** The contact of this tick, action time was -> now: { h, dir } with dir = the way the steel travels. */
    query(def, was, now) {
      if (!foeOf()) return null;
      view();
      if (def.sweep) {
        const m = onPath(def, was);
        return m && m.t <= now + 1e-9 ? { h: m.h, dir: cutDir(def, m.t, m.az, m.el) } : null;
      }
      const [a, b] = def.stab;
      if (now < a) return null;
      const m = inCone(def);
      if (!m) return null;
      const u = clamp((now - a) / (b - a), 0, 1);
      return u >= 1 - 1e-6 || m.h.distance <= lerp(MELEE.tip[0], MELEE.tip[1], u) ? { h: m.h, dir: m.dir.clone() } : null;
    },
    /** Stone the blade meets on this tick's stretch of its path (visible blade length only). */
    wall(def, was, now) {
      view();
      if (def.stab) {
        const u = clamp((now - def.stab[0]) / (def.stab[1] - def.stab[0]), 0, 1);
        return ctx.physics.raycast(P.eye, dirAt(0, 0), lerp(MELEE.tip[0], MELEE.tip[1], u), STATIC);
      }
      const K = def.sweep;
      if (now < K[0][0] || was > K[K.length - 1][0]) return null;
      for (const t of [(was + now) / 2, now]) {
        const [az, el] = sweepAt(def, t, _az), h = ctx.physics.raycast(P.eye, dirAt(az, el), MELEE.blade, STATIC);
        if (h) return h;
      }
      return null;
    },
    /** Free line straight ahead for at least d metres (a sword-light needs room to leave the blade). */
    clear(d) { view(); return !ctx.physics.raycast(P.eye, dirAt(0, 0), d, STATIC); },
    dirAt(az, el) { view(); return dirAt(az, el); },
    basis() { view(); return { f: F.clone(), r: R.clone(), u: U.clone() }; },
  };
}
