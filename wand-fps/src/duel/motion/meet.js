// OWNER: duel/motion. The parry goes to where the blow is. The clip gives the pose; in the last hundredths of
// a second before contact the wrist turns the blade, and the hand pushes it, toward the nearest point of his
// blade: high, low, left or right. Per rendered frame, added after the clip and the layers. combat measures the
// meeting point on this blade, so the sparks fly where steel and stone touch.
// A thrust sent into the middle of a volley still has to take the stones that are on their way: a stretched arm is further
// from their place than combat's reach.js may carry it, so the fist sets off toward it by itself. So it does in a parry when
// the player is looking away and the stone comes in at the edge of the picture.
import { CH } from './clip.js';
import { STONE } from './clips/parry.js';
import { DEV } from '../events.js';
import { V, Q, RAD, clamp, smooth, expQ } from './math.js';

const NEAR = 0.5, FAR = 1.9;            // m between the blades: all of it / none of it
const REACH = 0.5;                     // m the meeting point may be carried
const HAND = 0.12, TURN = 34 * RAD;      // what the hand and the wrist do of it
const DOWN = 0.13, SINK = 0.05;          // m: a guard is carried down no further than this (it stays a guard), the hand no more than that; the right-hand guard stays on the right
const IN = 60, OUT = 13;                // 1/s
const LEAD = 0.6;                       // pictures
const CROSS = 0.18, SOON = 0.08, FORTE = 0.375, NEAR_BY = 0.06;      // m the fist is carried at most, s before the stone, m from the fist to where the steel takes it, m beside the place of the beat that reach.js covers alone

export function createMeet(ctx, duel, blows) {
  const D = V(), a = V(), b = V(), u = V(), v = V(), w = V(), g = V(), at = V(), _v = V(), _q = Q();
  let arm = 0.5;                        // grip to meeting point
  const X = V();                        // of the fist, toward a stone
  let locked = false, seen = false;
  const h0 = V(), h1 = V(), n0 = V(), n1 = V();   // his blade a picture ago, and where it will be in the next one
  ctx.events.on(DEV.PARRY, (p) => { locked = p.source === 'melee'; });

  /** Nearest points of the segments p+s*u and q+t*v; g = from the first to the second, returns s 0..1. */
  function gap(p, p1, q, q1) {
    u.subVectors(p1, p); v.subVectors(q1, q); w.subVectors(p, q);
    const A = u.dot(u), B = u.dot(v), C = v.dot(v), d = u.dot(w), e = v.dot(w), den = A * C - B * B;
    let s = den > 1e-6 ? clamp((B * e - C * d) / den, 0.18, 0.8) : 0.5;
    const t = clamp((B * s + e) / C, 0, 1);
    s = clamp((B * t - d) / A, 0.18, 0.8);
    g.copy(q).addScaledVector(v, t).sub(at.copy(p).addScaledVector(u, s));
    return s;
  }

  /** How far the forte is from the way of the next stone (view space, in the picture): that of the pose o, or of the beat that is made for it. False: none is near. */
  function across(o, out) {
    const s = blows.stones[0], C = ctx.render.camera, T = (f) => Math.tan((f * Math.PI) / 360);
    const act = duel.act, stab = act.id === 'thrust'; if (!s || s.due > SOON || !(stab || act.id === 'parry' || act.id === 'parry_hit')) return false;
    at.copy(s.v).sub(ctx.player.velocity).multiplyScalar(Math.max(0, s.due)).add(s.p).sub(C.position).applyQuaternion(_q.copy(C.quaternion).invert());
    if (at.z > -0.3) return false;
    const k = T(C.fov) / T(ctx.render.viewmodel.camera.fov);                                    // the hands are seen through a longer lens
    if (stab) { a.set(0, 0, -FORTE).applyQuaternion(o.qR); a.x += o.x[CH.Rp]; a.y += o.x[CH.Rp + 1]; } else a.fromArray(STONE[s.i] || STONE[0]);
    out.set(at.x / k - a.x, at.y / k - a.y, 0);
    out.setLength(clamp(0.85 * (out.length() - (stab ? 0 : NEAR_BY)), 0, CROSS));
    return true;
  }

  return {
    offset: D,
    reset() { D.set(0, 0, 0); X.set(0, 0, 0); locked = seen = false; },
    /** dt real seconds. Adds to the pose vector x and to qR. */
    apply(o, dt) {
      const act = duel.act, A = duel.arms.anchors, F = duel.foe && duel.foe.anchors;
      let k = 0;
      if (across(o, _v)) X.lerp(_v, 1 - Math.exp(-IN * dt)); else X.multiplyScalar(Math.exp(-OUT * dt));
      if (X.lengthSq() > 1e-7) { o.x[CH.Rp] += X.x; o.x[CH.Rp + 1] += X.y; } else X.set(0, 0, 0);
      // on contact the steel stays on the stone while the world holds its breath (a perfect parry has already ended his attack)
      const bite = act.id === 'parry_hit' && act.t < 0.025 && locked;
      if ((act.id === 'parry' && act.t < 0.21) || bite) {
        if (F && duel.foe.enemy && duel.foe.enemy.alive !== false && (duel.foe.attack || bite)) {
          // contact is judged against this picture: aim at where the stone will be by then
          n0.copy(F.blade); n1.copy(F.tip); if (seen && !bite) { n0.multiplyScalar(1 + LEAD).addScaledVector(h0, -LEAD); n1.multiplyScalar(1 + LEAD).addScaledVector(h1, -LEAD); }
          const s = gap(A.base, A.tip, n0, n1);
          k = smooth(clamp((FAR - g.length()) / (FAR - NEAR), 0, 1));
          if (k > 0) {
            arm = 0.12 + s * a.copy(A.base).distanceTo(b.copy(A.tip));
            g.applyQuaternion(_q.copy(ctx.render.camera.quaternion).invert());
            g.z = clamp(g.z, -0.2, 0.05);                       // forward, never back into the face
            // the steel lies ON the stone, not through its middle line
            const l = g.length(); if (l > 0.02) g.multiplyScalar((l - 0.08) / l);
            g.add(D); g.y = Math.max(g.y, -DOWN); g.x = Math.max(g.x, duel.motion.side === 'b' ? -0.09 : -1); if (g.length() > REACH) g.setLength(REACH);
            D.lerp(g.multiplyScalar(k), 1 - Math.exp(-IN * dt));
          }
        }
      }
      if (F) { h0.copy(F.blade); h1.copy(F.tip); seen = true; }
      if (k <= 0) D.multiplyScalar(Math.exp(-OUT * dt));
      if (D.lengthSq() < 1e-7) { D.set(0, 0, 0); return; }
      // the wrist first: about the axis square to the blade; then the arm
      a.set(0, 0, -1).applyQuaternion(o.qR);
      _v.crossVectors(a, D).divideScalar(Math.max(arm, 0.3));
      const turn = _v.length(), part = turn > TURN ? TURN / turn : 1;
      o.qR.premultiply(expQ(_v.multiplyScalar(0.85 * part), _q));
      b.copy(D).multiplyScalar(0.15 + 0.85 * (1 - part)); if (b.length() > HAND) b.setLength(HAND);
      if (D.y < 0) b.y = Math.max(-SINK, 0.36 * D.y);           // a low blow is met lower down
      b.x = Math.max(b.x, -0.035);                              // the fist stays out of the middle of the picture: he is there
      for (let c = 0; c < 3; c++) o.x[CH.Rp + c] += b.getComponent(c);
    },
  };
}
