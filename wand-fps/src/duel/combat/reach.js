// OWNER: duel/combat. The last hand's breadth between the drawn sword and what it touches.
//
// A clip (motion) knows how a blow looks, not where the foe, a stone or a wall is on this very tick. Each
// tick combat may name one place the steel has to be (`aim`); this layer turns the arm and the sword, and the
// sword alone, never the camera, by what is still missing between the drawn blade and that place. It closes
// the loop on the pose that motion has just written, so whatever a clip does, on the frame of the contact
// the steel lies on the contact. Afterwards the arm comes back to the clip by itself.
//
//   aim(g)     every tick while wanted. g = { at: world point, w: 0..1 how much of the way,
//              u: which point of the blade (0 guard, 1 tip; left out: the nearest one between lo and hi),
//              turn: rad at most, hand: m at most the fist may be carried, whole: true = the arm turns about the
//              shoulder (a thrust stays a straight line), else the wrist turns the blade, depth: true = the
//              point of the blade goes to the very place, not only onto the line of sight to it,
//              out: s in which the arm is back with the clip afterwards }
//   kick(z, y, turn)   the arm gives under a blow and springs back (view space m, m, rad)
//   brace(w)   0..1: forte in front of the breast, two hands' worth of weight behind it, shaking
//   hold(w)    0..1: the arm stays stretched: breath and tremor, so that a held pose lives
//
// Runs once per rendered frame after arms.apply (duel/index.js calls combat.frame), so trails, flashes and
// the light on the blade follow the corrected sword.
import * as THREE from 'three';
import { swordAt } from '../motion/math.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (x) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
const SHOULDER = V(0.2, -0.27, 0.06);               // view space, as motion/arm.js has it
const KEYS = ['tip', 'base', 'guard', 'palmL', 'palmR'];
const STIFF = { turn: 4.6, hand: 1.1 };              // rad/s, m/s: as fast as the arm moves in the beam
/** Forte across the breast, point up and to the left: where a body goes that has to stand something. */
const BRACE = { p: V(0.115, -0.115, -0.36), q: swordAt([-51, 26, 65]) };

export function createReach(ctx, duel) {
  const goal = { on: false, out: 0.12, at: V(), w: 0, u: null, lo: 0.3, hi: 0.92, turn: 0.2, hand: 0.05, whole: false, depth: false };
  const now = { r: V(), p: V() }, was = { r: V(), p: V(), k: 0, hold: 0, out: 0.1 }, want = { r: V(), p: V() };
  const give = { z: 0, y: 0, a: 0, t: 9 };
  let fresh = false, bracing = 0, holding = 0, tBrace = 0, tHold = 0, life = 0, off = 9;
  const p0 = V(), q0 = Q();
  const last = V(), calm = { on: false, p: V(), q: Q() };
  const T = V(), p = V(), q = V(), c = V(), a = V(), b = V(), e = V(), _q = Q(), _x = V(), _inv = new THREE.Matrix4();
  const axisQ = (v, out) => { const l = v.length(); return l < 1e-7 ? out.identity() : out.setFromAxisAngle(_x.copy(v).multiplyScalar(1 / l), l); };

  /** World point -> the space the hands live in (their camera is narrower than the world's). */
  function toView(at, out) {
    const cam = ctx.render.camera, vm = ctx.render.viewmodel.camera, k = Math.tan((cam.fov * Math.PI) / 360) / Math.tan((vm.fov * Math.PI) / 360);
    out.copy(at).applyMatrix4(_inv.copy(cam.matrixWorld).invert());
    out.x /= k; out.y /= k;
    return out;
  }
  /** The point of the blade between lo and hi that is nearest to the line of sight b (unit, view space): [rad, u]. */
  function nearest(A, b, lo, hi) {
    let best = 9, u = lo;
    for (let i = 0; i <= 14; i++) { const x = lo + ((hi - lo) * i) / 14, ang = p.lerpVectors(A.base, A.tip, x).angleTo(b); if (ang < best) { best = ang; u = x; } }
    return [best, u];
  }
  /** Turn and shift of the fist that bring the blade there. False when it lies behind the eye. */
  function solve(o) {
    const A = duel.arms.anchorsView, R = duel.motion.pose.R;
    toView(goal.at, T);
    if (T.z > -0.25) return false;
    b.copy(T).normalize();
    let u = goal.u;
    if (u === null) u = nearest(A, b, goal.lo, goal.hi)[1];
    p.lerpVectors(A.base, A.tip, u);
    c.copy(goal.whole ? SHOULDER : R.p);
    if (goal.depth) {                                       // a guard: the wrist lays the blade across the way of what comes (in the plane of the picture), the fist carries it there
      a.subVectors(p, R.p); e.subVectors(T, R.p);
      let z = Math.atan2(a.x * e.y - a.y * e.x, a.x * e.x + a.y * e.y) * Math.min(1, Math.hypot(e.x, e.y) / Math.max(1e-6, Math.hypot(a.x, a.y)));
      z = clamp(z, -goal.turn, goal.turn);
      o.r.set(0, 0, z);
      o.p.copy(e).sub(a.applyQuaternion(axisQ(o.r, _q)));
      if (o.p.length() > goal.hand) o.p.setLength(goal.hand);
      return true;
    }
    // on the line of sight, as far from the pivot as it is now
    const L2 = p.distanceToSquared(c), d = b.dot(c), disc = d * d - c.lengthSq() + L2, s0 = p.length();
    const s = disc <= 0 ? Math.max(0.3, d) : Math.abs(d + Math.sqrt(disc) - s0) < Math.abs(d - Math.sqrt(disc) - s0) ? d + Math.sqrt(disc) : d - Math.sqrt(disc);
    q.copy(b).multiplyScalar(Math.max(0.3, s));
    a.subVectors(p, c); e.subVectors(q, c);
    o.r.crossVectors(a, e);
    const l = o.r.length(), ang = Math.atan2(l, a.dot(e));
    o.r.multiplyScalar(l > 1e-7 ? Math.min(ang, goal.turn) / l : 0);
    axisQ(o.r, _q);
    o.p.subVectors(R.p, c).applyQuaternion(_q).add(c).sub(R.p);
    // what the turn has left over, the arm carries
    a.applyQuaternion(_q).add(c);
    e.copy(b).multiplyScalar(a.dot(b)).sub(a);
    if (e.length() > goal.hand) e.setLength(goal.hand);
    o.p.add(e);
    return true;
  }

  const api = {
    /** The correction on screen: turn (rotation vector) and way of the fist, view space. */
    offset: now, goal,
    aim(g) {
      goal.u = null; goal.lo = 0.3; goal.hi = 0.92; goal.whole = goal.depth = false;
      goal.at.copy(g.at); goal.w = clamp(g.w, 0, 1); goal.turn = g.turn; goal.hand = g.hand;
      if (g.u !== undefined) goal.u = g.u;
      if (g.lo !== undefined) { goal.lo = g.lo; goal.hi = g.hi; }
      goal.whole = !!g.whole; goal.depth = !!g.depth; goal.out = g.out || 0.12;
      if (!goal.on) { was.r.copy(now.r); was.p.copy(now.p); was.k = 1; was.hold = 0; was.out = 0.08; }
      goal.on = fresh = true;
    },
    /** rad between the drawn blade (its stretch lo..hi) and a world point, as seen from the eye. */
    away: (at, lo, hi) => (toView(at, T).z > -0.25 ? 9 : nearest(duel.arms.anchorsView, b.copy(T).normalize(), lo, hi)[0]),
    /** Let go of the place: stay for `stay` s, then back to the clip within `out` s. */
    drop(stay = 0, out = goal.out) {
      if (!goal.on) return;
      goal.on = fresh = false;
      was.r.copy(now.r); was.p.copy(now.p); was.k = 1; was.hold = stay; was.out = out;
    },
    kick(z, y, turn) { give.z = z; give.y = y; give.a = turn; give.t = 0; },
    brace(w) { bracing = w; }, hold(w) { holding = w; },
    reset() { calm.on = false; goal.on = fresh = false; now.r.set(0, 0, 0); now.p.set(0, 0, 0); was.k = 0; give.t = 9; bracing = holding = tBrace = tHold = 0; off = 9; },
    /** After the actions of this tick (action seconds). */
    tick(dtA) {
      if (goal.on && !fresh) api.drop();
      fresh = false;
      if (was.hold > 0) was.hold -= dtA; else if (was.k > 0) was.k = Math.max(0, was.k - dtA / was.out);
      give.t += dtA;
      tBrace += clamp(bracing - tBrace, -dtA / 0.2, dtA / 0.3);
    },
    /** Once per frame, when motion and arms have drawn the clip. */
    frame(dt) {
      life += dt;                                             // breath and tremor go on in slow motion and through a hit-stop
      tHold += clamp(holding - tHold, -dt / 0.09, dt / 0.09);
      const arms = duel.arms, A = arms.anchors, M = duel.motion, pose = M.pose, R = pose.R;
      const k = smooth(was.k), g = goal.on && goal.w > 0 && solve(want) ? goal.w : 0;
      now.r.copy(was.r).multiplyScalar(k * (1 - g)); now.p.copy(was.p).multiplyScalar(k * (1 - g));
      if (g > 0) { now.r.addScaledVector(want.r, g); now.p.addScaledVector(want.p, g); }
      const x = give.t, spring = x < 0.6 ? (x < 0.014 ? x / 0.014 : Math.exp(-(x - 0.014) * 24) * Math.cos((x - 0.014) * 38)) : 0;
      const still = bracing <= 0 && now.r.lengthSq() + now.p.lengthSq() < 1e-9 && Math.abs(spring) < 1e-3 && tBrace < 1e-3 && tHold < 1e-3;
      if (!still) {
        p0.copy(R.p); q0.copy(R.q);
        R.q.premultiply(axisQ(now.r, _q)); R.p.add(now.p); R.elbow.addScaledVector(now.p, 0.7);
        if (tBrace > 1e-3) {
          // the forte in front of the breast; the beam shakes it evenly, a centimetre and a half at the most
          const w = smooth(tBrace), n = life * Math.PI * 2;
          e.subVectors(BRACE.p, R.p).multiplyScalar(w); R.p.add(e); R.elbow.addScaledVector(e, 0.5);
          R.q.slerp(BRACE.q, w);
          a.set(Math.sin(n * 17) + 0.6 * Math.sin(n * 26.3 + 1), Math.sin(n * 21 + 2) + 0.6 * Math.sin(n * 29.7), 0.7 * Math.sin(n * 15 + 4)).multiplyScalar(0.0034 * w);
          R.p.add(a); pose.L.p.addScaledVector(a, 0.8);
          R.q.premultiply(axisQ(b.set(a.y, -a.x, a.z).multiplyScalar(1.6), _q));
        }
        if (bracing > 0 && calm.on) {                           // the weight of the beam: nothing on this arm is quick any more
          const ang = calm.q.angleTo(R.q), most = STIFF.turn * dt, l = e.subVectors(R.p, calm.p).length();
          if (ang > most) R.q.slerp(calm.q, 1 - most / ang);
          if (l > STIFF.hand * dt) R.p.copy(calm.p).addScaledVector(e, (STIFF.hand * dt) / l);
        }
        if (tHold > 1e-3) {
          const w = smooth(tHold), n = life * Math.PI * 2;
          a.set(Math.sin(n * 0.9) * 0.0022, Math.sin(n * 0.62 + 1) * 0.004, Math.sin(n * 0.62 + 0.4) * 0.004).multiplyScalar(w);           // breath
          R.p.add(a); pose.L.p.addScaledVector(a, 0.6);
          // the strain of a stretched arm: a few pixels at the point, never quite the same
          const s = w * (0.75 + 0.25 * Math.sin(n * 1.3));
          R.q.premultiply(axisQ(b.set(a.y * 1.3 + (Math.sin(n * 7.3) + 0.45 * Math.sin(n * 11.7 + 1)) * 0.019 * s, -a.x * 1.6 + (Math.sin(n * 8.9 + 2) + 0.4 * Math.sin(n * 13.1)) * 0.014 * s, 0), _q));
        }
        if (Math.abs(spring) >= 1e-3) {
          e.set(0, give.y * spring, give.z * spring); R.p.add(e); R.elbow.add(e); pose.L.p.addScaledVector(e, 0.35);
          R.q.premultiply(axisQ(b.set(give.a * spring, 0, 0), _q));
        }
        // a sword on its way round the fingers has a place of its own (pose.sword): it goes where the fist goes
        if (pose.sword && pose.sword.free > 0) {
          _q.copy(R.q).multiply(q0.invert());
          pose.sword.p.sub(p0).applyQuaternion(_q).add(R.p); pose.sword.q.premultiply(_q);
        }
        arms.apply(pose);
        arms.rig.updateMatrixWorld(true);
        for (const n of KEYS) arms.viewToWorld(arms.anchorsView[n], A[n]);
        off = 0;
      } else off++;
      calm.on = true; calm.p.copy(R.p); calm.q.copy(R.q);
      // the speed of the point belongs to the sword as it is drawn
      if (off < 2) { if (dt > 0) A.tipVel.subVectors(A.tip, last).multiplyScalar(1 / dt); else A.tipVel.set(0, 0, 0); }
      last.copy(A.tip);
    },
  };
  return api;
}
