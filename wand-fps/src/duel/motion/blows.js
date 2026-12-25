// OWNER: duel/motion. What is coming at the player, read from the stone's announcements (DEV.FOE): from which side the
// next blow falls, and when each stone of a volley arrives. Clocks run on action time, like everything of his.
import { DEV } from '../events.js';
import { V } from './math.js';

/** His timelines (foe/attacks.js): the first cut comes from my left, the second back from my right, the third from above; the dash cuts low. */
const SIDE = { combo: ['a', 'b', 'c'], dash: ['d'] };
const OPEN = 0.1;                                         // s a blow can still land after its strike was announced
const SHARD = 0.15;                                       // m: radius of a flying stone (foe/shards.js)

export function createBlows(ctx, duel) {
  const st = { attack: null, last: null, i: -1, t: 9 }, stones = [];
  ctx.events.on(DEV.FOE, (p) => {
    if (!duel.active) return;
    if (p.phase === 'tell') { st.attack = st.last = p.attack; st.i = -1; st.t = 9; if (p.attack === 'shards') stones.length = 0; }
    else if (p.phase === 'strike' && p.attack === 'shards') {
      const s = { i: p.index, p: V().copy(p.position), v: V().copy(p.direction).multiplyScalar(duel.foe.ATTACKS.shards.speed), eta: 9 };
      time(s); stones.push(s);
    } else if (p.phase === 'strike') { st.i = p.index; st.t = 0; }
    else if (p.phase === 'end' || p.phase === 'death') { st.attack = null; if (p.phase === 'death') stones.length = 0; }
  });
  /** Seconds until the stone touches the upright cylinder of the body (or is nearest to it, when it will miss). */
  function time(s) {
    const P = ctx.player, x = s.p.x - P.position.x, z = s.p.z - P.position.z, a = s.v.x ** 2 + s.v.z ** 2, b = x * s.v.x + z * s.v.z, c = x * x + z * z - (P.radius + SHARD) ** 2;
    s.eta = (-b - Math.sqrt(Math.max(0, b * b - a * c))) / Math.max(a, 1e-6);
  }
  return {
    /** The guard for the next blow: 'a' | 'b' | 'c' | 'd' (a when nothing is known). */
    get side() { const s = SIDE[st.attack]; return (s && s[Math.min(s.length - 1, st.t < OPEN ? st.i : st.i + 1)]) || 'a'; },
    /** From where the blow that is landing (or was the last to land) comes. */
    get from() { const s = SIDE[st.last]; return (s && s[Math.max(0, Math.min(s.length - 1, st.i))]) || 'a'; },
    /** Stones in the air, soonest first: [{ i, eta (s of action time) }]. */
    stones,
    /** He is winding up or striking. */
    get busy() { return st.attack !== null || stones.length > 0; },
    tick(dtA) { st.t += dtA; for (const s of stones) { s.p.addScaledVector(s.v, dtA); time(s); } while (stones.length && stones[0].eta < -0.03) stones.shift(); },
    reset() { st.attack = null; st.i = -1; st.t = 9; stones.length = 0; },
  };
}
