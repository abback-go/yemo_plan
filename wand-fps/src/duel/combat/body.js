// OWNER: duel/combat. The player's body around the foe: steps into and out of reach, the path of
// the dash, and the rule that two bodies never share a place. Moves the feet only; the view is
// never turned.
import * as THREE from 'three';
import { MELEE, MOVES } from '../moves.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const RAD = Math.PI / 180;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const ease = (x) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };

export function createBody(ctx, duel, foeOf) {
  const P = ctx.player;
  const _d = V(), _e = V(), _was = V(), _s = V();
  let glide = null;                 // { dir, dist, time, t, done, chase }
  let keep = 0;                     // spacing the running action wants (0 = just the bodies)

  /** Displace the player through the world, eyes included (the camera sits on eye - position). */
  function shift(delta) {
    const from = _was.copy(P.position);
    const r = ctx.physics.moveCapsule(P.position, P.radius, P.height, delta, { stepHeight: P.grounded ? 0.45 : 0, snap: P.grounded ? 0.45 : 0 });
    P.position.copy(r.position);
    P.eye.add(_s.subVectors(P.position, from));
    return _s.length();
  }
  /** Flat vector player -> foe, null without a living foe. */
  function toFoe(out = V()) {
    const e = foeOf();
    return e ? out.subVectors(e.position, P.position).setY(0) : null;
  }
  /**
   * How close a blow may carry the player to the foe's axis: MELEE.gap, and as much more as he hangs over
   * toward him. On his knees he bends half a metre forward; from 1.7 m one would only look down on his back.
   */
  function gap() {
    const e = foeOf(), h = e && duel.foe && duel.foe.enemy === e && duel.foe.anchors ? duel.foe.anchors.head : null;
    if (!h) return MELEE.gap;
    const x = P.position.x - e.position.x, z = P.position.z - e.position.z, d = Math.hypot(x, z) || 1;
    return MELEE.gap + clamp(((h.x - e.position.x) * x + (h.z - e.position.z) * z) / d - 0.3, 0, 0.6);
  }
  /** Where the movement keys point in the world (flat unit vector), null when none is held. */
  function wish(out = V()) {
    const I = ctx.input;
    const x = (I.held('right') ? 1 : 0) - (I.held('left') ? 1 : 0), z = (I.held('forward') ? 1 : 0) - (I.held('back') ? 1 : 0);
    if (!x && !z) return null;
    const s = Math.sin(P.yaw), c = Math.cos(P.yaw);
    return out.set(-s * z + c * x, 0, -c * z - s * x).normalize();
  }

  /** Slide the feet `dist` metres along dir within `time` seconds (one at a time, the latest wins). */
  function push(dir, dist, time) { glide = dist > 0.02 ? { dir: dir.clone().setY(0).normalize(), dist, time, t: 0, done: 0, chase: false } : null; }

  /**
   * Step into the target: only toward one that is in front (within fanDeg), in reach, and not while
   * the player is backing off. Stops gap() in front of it.
   */
  function stepIn(def) {
    const d = toFoe(_d);
    if (!d || !def.lunge) return false;
    const dist = d.length(), f = P.forward(_e).setY(0).normalize(), w = wish(V());
    const near = gap();
    if (dist > def.reach + 0.25 || dist - near < 0.03) return false;
    d.multiplyScalar(1 / dist);
    if (d.dot(f) < Math.cos((def.fanDeg + 12) * RAD) || (w && w.dot(d) < -0.3)) return false;
    glide = { dir: d.clone(), dist: Math.min(def.lunge, dist - near), time: MELEE.lungeTime, t: 0, done: 0, chase: true };
    return true;
  }

  function stepGlide(dt) {
    const g = glide;
    if (!g) return;
    g.t += dt;
    const want = g.dist * ease(g.t / g.time);
    let step = want - g.done;
    g.done = want;
    if (g.t >= g.time) glide = null;
    if (g.chase) {
      const d = toFoe(_d);
      if (!d) { glide = null; return; }
      const dist = d.length();
      step = Math.min(step, dist - gap());
      if (step <= 0) { glide = null; return; }
      g.dir.copy(d).multiplyScalar(1 / dist);                       // he moves, the step follows
    }
    if (step > 0) shift(_e.copy(g.dir).multiplyScalar(step));
  }

  /**
   * Runs right after the player's own movement of this tick. The player cannot walk closer than the
   * spacing of the running action, nobody gets closer than MELEE.bodies: the player is pushed out
   * along the line between the two (sliding past stays free); cornered against a wall, the foe yields.
   */
  function separate() {
    const e = foeOf();
    if (!e || !P.alive) return;
    const d = _d.subVectors(P.position, e.position).setY(0);
    let dist = d.length();
    if (dist > Math.max(MELEE.gap, keep)) return;
    const before = Math.hypot(P.prevPosition.x - e.position.x, P.prevPosition.z - e.position.z);
    const least = Math.max(MELEE.bodies, Math.min(keep, before));   // a wider spacing only stops the approach
    if (dist >= least) return;
    if (dist < 0.05) { P.forward(d).setY(0).negate(); dist = 0; }
    d.normalize();
    const n = V().copy(d), over = least - dist;
    const moved = shift(d.multiplyScalar(over));
    if (moved < over - 0.005) {
      const r = ctx.physics.moveCapsule(e.position, 0.55, 1.9, _e.copy(n).multiplyScalar(moved - over), { stepHeight: 0.45, snap: 0.45 });
      e.position.copy(r.position);
    }
    const inward = P.velocity.x * n.x + P.velocity.z * n.z;         // stop running against him
    if (inward < 0) { P.velocity.x -= n.x * inward; P.velocity.z -= n.z * inward; }
  }

  /**
   * Path of a dash that wants to go along `dir`. Aimed at the foe from afar it is a charge: it ends in
   * striking distance in front of him. Otherwise, where the straight path would touch him, it bends to
   * pass beside. While he strikes it always passes: a dash into a blow is a dodge.
   * -> { dir, distance, mode, along: m until he is abeam (charge: until contact), side: +1 he is on the right }
   */
  function planDash(dir, striking) {
    const def = MOVES.dash, out = { dir: dir.clone(), distance: def.distance, mode: 'free', along: 0, side: 0 };
    const d = toFoe(V());
    if (!d) return out;
    const D = d.length();
    if (D < 0.05) return out;
    const n = d.clone().multiplyScalar(1 / D), along = dir.dot(d);
    if (along <= 0) return out;
    const f = P.forward(V()).setY(0).normalize();
    const ang = Math.acos(clamp(dir.dot(n), -1, 1));
    const cross = dir.x * n.z - dir.z * n.x;                        // > 0: he stands to the right of the path
    if (!striking && ang <= def.chargeDeg * RAD && f.dot(n) > Math.cos(20 * RAD) && D >= def.chargeMin && D - MELEE.gap <= def.distance + 0.4) {
      out.dir = n; out.distance = Math.min(def.distance, D - MELEE.gap); out.mode = 'charge'; out.along = D;
      return out;
    }
    const side = Math.sin(ang) * D;
    const reachEnd = Math.hypot(d.x - dir.x * def.distance, d.z - dir.z * def.distance);
    if (side >= def.clear || (along > def.distance && reachEnd >= def.clear)) return out;
    // tangent to a circle of radius `clear` around him, on the side the path already leans to; dead
    // centre: he stays on the right, where the blade is. Very close the bend is capped and separate()
    // carries the player around him.
    const need = Math.min(42 * RAD, Math.asin(clamp(def.clear / Math.max(D, def.clear), 0, 1)));
    const bend = (sgn) => { const a = need * sgn; return V(n.x * Math.cos(a) - n.z * Math.sin(a), 0, n.x * Math.sin(a) + n.z * Math.cos(a)); };
    const onRight = Math.abs(cross) < 0.02 ? true : cross > 0;
    let best = bend(onRight ? -1 : 1);                              // turn left to keep him on the right
    if (duel.arena.room(P.position, best.x, best.z) < Math.min(def.distance, D + 0.8)) {
      const other = bend(onRight ? 1 : -1);
      if (duel.arena.room(P.position, other.x, other.z) > duel.arena.room(P.position, best.x, best.z)) best = other;
    }
    out.dir = best; out.mode = 'pass'; out.along = best.dot(d); out.side = best.x * d.z - best.z * d.x > 0 ? 1 : -1;
    return out;
  }

  return {
    shift, toFoe, wish, push, stepIn, stepGlide, separate, planDash,
    gap,
    /** Spacing the running action keeps from the foe (0 = none). */
    set spacing(v) { keep = v; },
    get gliding() { return !!glide; },
    stopGlide() { glide = null; },
    reset() { glide = null; keep = 0; },
  };
}
