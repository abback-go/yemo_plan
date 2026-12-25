// OWNER: duel/combat. The stones he throws, from the hand to the steel.
//
// foe/shards.js flies them; this module gives them their line and says where the sword meets them. A stone
// comes at the face, not at the belt: it grows in the middle of the picture instead of sinking to the
// carpet. AT metres before the eye the forte takes it; that place is known while the stone is still under
// way, the arm goes there (reach.js), and on the tick of the parry stone, steel and flash are one point.
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

export const AT = 0.74;                     // m before the eye
export const FORTE = 0.3;                   // of the blade (0 guard, 1 tip): where a blow is taken
const TOUCH = 0.4;                          // m from the player's axis: inside the reach of foe/shards.js sweep
const HEIGHT = [0.035, -0.02, 0.01], SIDE = [-0.05, 0.045, 0];      // m off the eye, stone by stone

export function createStones(ctx, duel) {
  const P = ctx.player, seen = [false, false, false];
  const _a = V(), _b = V(), _c = V(), _r = V();
  const list = () => (duel.foe.shards ? duel.foe.shards.list : []);

  /** The line of a stone that has just left the hand: same way over the ground (he leads the runner), but at eye height. */
  function line(s) {
    const dx = P.position.x - s.position.x, dz = P.position.z - s.position.z, h = Math.hypot(s.vel.x, s.vel.z), v = s.vel.length();
    if (h < 1e-3) return;
    const ux = s.vel.x / h, uz = s.vel.z / h, run = dx * ux + dz * uz;
    if (run < AT + 1.2) return;
    const go = run - AT, k = s.i % 3;                       // right of his way = (-uz, ux) turned round: seen from the player
    _a.set(s.position.x + ux * go + uz * SIDE[k], P.eye.y + HEIGHT[k], s.position.z + uz * go - ux * SIDE[k]);
    s.vel.subVectors(_a, s.position).setLength(v);
  }
  return {
    AT, FORTE,
    reset() { seen.fill(false); },
    /** Once per tick, before he moves them: new stones get their line. */
    tick() {
      for (const s of list()) {
        const fly = s.state === 'fly';
        if (fly && !seen[s.i]) line(s);
        seen[s.i] = fly;
      }
    },
    /**
     * The next stone the steel can meet: { shard, t: s (action time) until it is there, at: where (world, as seen
     * from where the eye is now), hit: the same place in the world } or null.
     */
    next(within) {
      let best = null;
      for (const s of list()) {
        if (s.state !== 'fly' || s.passed) continue;
        _a.subVectors(s.position, P.eye); _b.copy(s.vel).sub(_c.set(P.velocity.x, 0, P.velocity.z));
        const vv = _b.lengthSq(), ad = _a.dot(_b); if (ad >= 0) continue;                        // going away
        const near = Math.sqrt(Math.max(0, _a.lengthSq() - (ad * ad) / vv));
        if (near > 0.5) continue;                                                             // it goes by
        const r = Math.max(AT, near), t = Math.max(0, (-ad - Math.sqrt(Math.max(0, ad * ad - vv * (_a.lengthSq() - r * r)))) / vv);
        if (t > within || (best && best.t <= t)) continue;
        best = { shard: s, t, at: V().copy(P.eye).add(_a).addScaledVector(_b, t), hit: V().copy(s.position).addScaledVector(s.vel, t) };
      }
      return best;
    },
    /** Bring the stone into his sweep on this very tick (combat has decided that the steel takes it now). */
    offer(s) {
      _r.set(s.vel.x, 0, s.vel.z).normalize();
      s.position.set(P.position.x - _r.x * TOUCH, clamp(s.position.y, P.position.y + 0.4, P.eye.y + 0.06), P.position.z - _r.z * TOUCH);
    },
    /** A stone that is only stopped breaks on the edge: two halves, one to each side, and grit. */
    split(at, vel) {
      const F = duel.fx; if (!F || !F.stones) return;
      const back = _a.copy(vel).setY(0).normalize().clone().negate(), right = V(-back.z, 0, back.x), floor = P.position.y;
      const go = () => {
        for (const s of [1, -1]) {
          const dir = right.clone().multiplyScalar(s).addScaledVector(back, 0.3).add(V(0, s > 0 ? 0.5 : 0.22, 0)).normalize();
          F.stones.spawn(at.clone().addScaledVector(right, s * 0.03), dir, 1, { size: [0.075, 0.085], speed: [9, 11], cone: 0.05, spread: 0, floor, hot: 1, life: 1.5 });
          F.stones.spawn(at, dir, 5, { size: [0.008, 0.03], speed: [3, 8], cone: 0.7, spread: 0.03, floor, hot: 0.4, life: 1.1 });
        }
      };
      if (F.lights && F.lights.quiet) F.lights.quiet(go); else go();
    },
  };
}
