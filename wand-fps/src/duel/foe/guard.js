// OWNER: duel/foe. His defence. Whenever he is free he puts the blade in the way of what he can see
// coming: steel rings on stone, he keeps his feet and loses only some of his poise. So nobody carves him
// down by leaning on the button; the player has to make an opening first:
//   he is striking or recovering       parry, or step aside, then strike
//   thrust out of a dash / a parry     too much weight to be turned
//   star lance, returned stone         nothing of stone stops light at that speed
//   from behind                        dash past him
//   bound by the streams               his arms are not free
//   guard worn out                     every blow he wards takes poise; at zero he goes down on one knee
import * as THREE from 'three';
import { DEV } from '../events.js';
import { FOE } from './tuning.js';
import { SWORDLIGHT, MELEE } from '../moves.js';
import { WARD } from './anims.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const SIDE = { slash1: 'left', slash2: 'right', thrust: 'point' };

export function createGuard(ctx, duel, api) {
  let B = null, plan = null, last = 9;
  const seen = (e, p) => { const dx = p.position.x - e.position.x, dz = p.position.z - e.position.z, d = Math.hypot(dx, dz) || 1; return (-Math.sin(e.yaw) * dx - Math.cos(e.yaw) * dz) / d > FOE.ward.cos; };
  const dist = () => Math.hypot(ctx.player.position.x - B.e.position.x, ctx.player.position.z - B.e.position.z);
  /** Hands free, eyes on the player, and a mind of his own. */
  function able() {
    if (!B || api.dying || !duel.foeAwake || (duel.lastOpts && duel.lastOpts.foe === 'idle')) return false;
    const a = B.body.act;
    return !B.attacks.id && (!a || a.id === 'ward') && B.open() <= 0 && B.bound < 0.5 && seen(B.e, ctx.player);
  }
  function raise(kind) {
    const side = SIDE[kind];
    B.body.run({ id: 'ward', side, clip: WARD[side], dur: WARD[side].dur, blend: 0.05, keep: 0.4, free: 0, turn: FOE.turn, swift: true });
    last = 0;
  }
  // he reads the shoulder, not the blade: the arm starts with the player's
  ctx.events.on(DEV.ACTION, (p) => {
    if (!B || !duel.active || !SIDE[p.id] || p.variant || !able()) return;
    const d = dist(), light = d > MELEE.reach + 0.25, fly = light ? p.def.active[0] + d / (p.id === 'thrust' ? SWORDLIGHT.bolt.speed : SWORDLIGHT.speed) - 0.075 : 0;
    if (light && d > SWORDLIGHT.range) return;
    plan = { kind: p.id, t: Math.max(0, fly) };
    if (plan.t <= 0) { raise(p.id); plan = null; }
  });
  return {
    attach(b) { B = b; plan = null; last = 9; },
    get since() { return last; },
    tick(dt) {
      last += dt;
      if (!plan) return;
      if ((plan.t -= dt) <= 0) { const k = plan.kind; plan = null; if (able()) raise(k); }
    },
    /** Does the stone blade take this blow? */
    takes(info) {
      const a = B && B.body.act;
      return !!a && a.id === 'ward' && a.t >= 0.02 && !!SIDE[info.kind] && !info.variant && seen(B.e, ctx.player);
    },
    /** Where on his blade: nearest point to the line of the blow. */
    meet(from, at) {
      const a = B.blade.a, u = V().subVectors(B.blade.b, a), v = V().subVectors(at, from), w = V().subVectors(a, from);
      const uu = u.dot(u), uv = u.dot(v), vv = v.dot(v), uw = u.dot(w), vw = v.dot(w), D = uu * vv - uv * uv;
      const s = D > 1e-6 ? THREE.MathUtils.clamp((uv * vw - vv * uw) / D, 0.1, 0.95) : 0.5;
      return a.clone().addScaledVector(u, s);
    },
  };
}
