// OWNER: duel/combat. The player's body around the foe: steps into and out of reach, the dash
// straight at him, and the rule that two bodies never share a place. Moves the feet only; the view is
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
   * A dash along `dir` that is aimed at the foe from afar: straight at him, ending in striking distance.
   * -> { dir, distance } or null (then dash.js finds the way). While he strikes it is never a charge: a dash
   * into a blow is a dodge.
   */
  function planCharge(dir, striking) {
    const def = MOVES.dash, d = toFoe(V());
    if (!d || striking) return null;
    const D = d.length(), f = P.forward(V()).setY(0).normalize();
    if (D < def.chargeMin || D - MELEE.gap > def.distance + 0.4) return null;
    d.multiplyScalar(1 / D);
    if (dir.dot(d) < Math.cos(def.chargeDeg * RAD) || f.dot(d) <= Math.cos(20 * RAD)) return null;
    return { dir: d, distance: Math.min(def.distance, D - MELEE.gap) };
  }

  return {
    shift, toFoe, wish, push, stepIn, stepGlide, separate, planCharge,
    gap,
    /** Spacing the running action keeps from the foe (0 = none). */
    set spacing(v) { keep = v; },
    get gliding() { return !!glide; },
    stopGlide() { glide = null; },
    reset() { glide = null; keep = 0; },
  };
}
