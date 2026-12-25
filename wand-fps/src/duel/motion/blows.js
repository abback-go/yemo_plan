// OWNER: duel/motion. What is coming at the player, read from the stone's announcements (DEV.FOE): from which side the
// next blow falls, and when each stone of a volley arrives. Clocks run on action time, like everything of his.
import { DEV } from '../events.js';
import { V } from './math.js';

/** His timelines (foe/attacks.js): the first cut comes from my left, the second back from my right, the third from above; the dash cuts low. */
const SIDE = { combo: ['a', 'b', 'c'], dash: ['d'] };
const AT = 0.74;                                          // m before the eye: where the steel takes a stone
const OPEN = 0.1;                                         // s a blow can still land after its strike was announced

export function createBlows(ctx, duel) {
  const st = { attack: null, last: null, i: -1, t: 9, dt: 1 / 120 }, stones = [];
  ctx.events.on(DEV.FOE, (p) => {
    if (!duel.active) return;
    if (p.phase === 'tell') { st.attack = st.last = p.attack; st.i = -1; st.t = 9; if (p.attack === 'shards') stones.length = 0; }
    else if (p.phase === 'strike' && p.attack === 'shards') {
      const s = { i: p.index, p: V().copy(p.position), v: V().copy(p.direction).multiplyScalar(duel.foe.ATTACKS.shards.speed), eta: 9, due: 9 };
      time(s); stones.push(s);
    } else if (p.phase === 'strike') { st.i = p.index; st.t = 0; }
    else if (p.phase === 'end' || p.phase === 'death') { st.attack = null; if (p.phase === 'death') stones.length = 0; }
  });
  /** Seconds until the stone is where the steel takes it: AT metres before the eye (or nearest to it, when it will miss). */
  function time(s) {
    const live = duel.foe.shards && duel.foe.shards.list[s.i];                                       // its line may be corrected on the way
    if (live && live.state === 'fly') { s.p.copy(live.position); s.v.copy(live.vel); }
    const P = ctx.player, x = s.p.x - P.position.x, z = s.p.z - P.position.z, u = s.v.x - P.velocity.x, w = s.v.z - P.velocity.z, a = u * u + w * w, b = x * u + z * w, c = x * x + z * z - AT * AT;
    s.eta = (-b - Math.sqrt(Math.max(0, b * b - a * c))) / Math.max(a, 1e-6);
    s.due = (Math.ceil(s.eta / st.dt) - 1) * st.dt;                                                       // combat takes it on the last tick before it is there
  }
  return {
    /** The guard for the next blow: 'a' | 'b' | 'c' | 'd' (a when nothing is known). */
    get side() { const s = SIDE[st.attack]; return (s && s[Math.min(s.length - 1, st.t < OPEN ? st.i : st.i + 1)]) || 'a'; },
    /** From where the blow that is landing (or was the last to land) comes. */
    get from() { const s = SIDE[st.last]; return (s && s[Math.max(0, Math.min(s.length - 1, st.i))]) || 'a'; },
    /** Stones in the air, soonest first: [{ i, eta (s of action time until it is there), due (s until the tick on which the steel takes it) }]. */
    stones,
    /** He is winding up or striking. */
    get busy() { return st.attack !== null || stones.length > 0; },
    tick(dtA) { st.t += dtA; if (dtA > 1e-4) st.dt = dtA; for (const s of stones) { s.p.addScaledVector(s.v, dtA); time(s); } while (stones.length && stones[0].eta < -0.03) stones.shift(); },
    reset() { st.attack = null; st.i = -1; st.t = 9; stones.length = 0; },
  };
}
