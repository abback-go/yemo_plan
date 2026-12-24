// OWNER: duel/motion. Twin binding: both hands draw in, then the left palm and the point go out side by
// side. Bound, the arms are held forward against a load that pulls away and shakes them; let go, they
// spring back.
import { V, Q, RAD, clamp, expQ } from '../math.js';
import { CH } from '../clip.js';

const _d = V(), _q = Q(), _w = V();
/** Turn both hands toward the bound enemy and let the load shake them. */
function pull(o, t, env) {
  const { ctx, duel } = env, e = duel.foe && duel.foe.enemy, x = o.x;
  let yaw = 0, pitch = 0;
  if (e) {
    e.getAimPoint(_d); _d.sub(ctx.player.eye).applyAxisAngle(_w.set(0, 1, 0), -ctx.player.yaw);
    yaw = clamp(-Math.atan2(_d.x, -_d.z), -0.5, 0.5); pitch = clamp(Math.atan2(_d.y, Math.hypot(_d.x, _d.z)) - ctx.player.pitch, -0.35, 0.35);
  }
  env.pullYaw = (env.pullYaw || 0) + (yaw - (env.pullYaw || 0)) * 0.08; env.pullPitch = (env.pullPitch || 0) + (pitch - (env.pullPitch || 0)) * 0.08;
  const on = clamp(t / 0.12, 0, 1), s = on * (0.6 + 0.4 * Math.sin(t * 2.3) ** 2);
  const n1 = Math.sin(t * 62) * 0.6 + Math.sin(t * 97 + 1) * 0.4, n2 = Math.sin(t * 71 + 2) * 0.6 + Math.sin(t * 109) * 0.4;
  o.qR.premultiply(expQ(_w.set(env.pullPitch * 0.8 + 0.006 * n1 * s, env.pullYaw * 0.8 + 0.007 * n2 * s, 0), _q));
  o.qL.premultiply(expQ(_w.set(env.pullPitch * 0.6 + 0.012 * n2 * s, env.pullYaw * 0.6 + 0.01 * n1 * s, 0), _q));
  x[CH.Rp] += -0.05 * env.pullYaw + 0.0009 * n1 * s; x[CH.Rp + 1] += 0.05 * env.pullPitch + 0.0011 * n2 * s;
  x[CH.Lp] += -0.05 * env.pullYaw + 0.0013 * n2 * s; x[CH.Lp + 1] += 0.05 * env.pullPitch + 0.0014 * n1 * s;
  // the pull comes in slow surges
  const surge = Math.sin(t * 3.1) * 0.5 + Math.sin(t * 5.3 + 1) * 0.3;
  x[CH.Rp + 2] -= 0.007 * surge * on; x[CH.Lp + 2] -= 0.01 * surge * on;
  x[CH.strain] = Math.max(x[CH.strain], s);
}

export default [
  {
    name: 'tether', dur: 0.5, out: [0.46, 0.8], in: { t: 0.06, snap: 0.45, carry: 0.6 },
    R: [
      { t: 0, p: [0.174, -0.168, -0.39], d: [-12, 28, 53], f: 'grip' },
      { t: 0.05, p: [0.196, -0.142, -0.335], d: [-2, 13, 48], f: 'whip', k: 0.4 },
      { t: 0.075, p: [0.176, -0.126, -0.43], d: [-6, 6, 38], f: 'point' },
      { t: 0.105, p: [0.158, -0.118, -0.52], d: [-8.5, 4, 30], f: 'point' },
      { t: 0.15, p: [0.163, -0.127, -0.492], d: [-8.8, 6.5, 35], f: 'point' },
      { t: 0.3, p: [0.157, -0.12, -0.512], d: [-8.2, 3.6, 31], f: 'point' },
      { t: 0.5, p: [0.162, -0.13, -0.48], d: [-9, 8, 38], f: 'grip' },
    ],
    L: [
      { t: 0, p: [-0.166, -0.168, -0.392], d: [20, 42, 44], f: ['ready', 'claw', 0.4] },
      { t: 0.05, p: [-0.146, -0.138, -0.345], d: [14, 66, 16], f: 'claw', k: 0.4 },
      { t: 0.075, p: [-0.134, -0.106, -0.45], d: [8, 72, 8], f: 'open' },
      { t: 0.105, p: [-0.124, -0.09, -0.535], d: [4, 74, 4], f: 'open' },
      { t: 0.155, p: [-0.132, -0.104, -0.492], d: [6, 66, 8], f: ['open', 'claw', 0.15] },
      { t: 0.3, p: [-0.126, -0.094, -0.524], d: [3, 73, 4], f: ['open', 'claw', 0.4] },
      { t: 0.5, p: [-0.136, -0.108, -0.5], d: [6, 66, 8], f: ['open', 'claw', 0.5] },
    ],
  },
  {
    name: 'tether_hold', dur: Infinity, out: [Infinity, Infinity], in: { t: 0.09, snap: 0.2, flow: 1 }, mod: pull,
    R: [{ t: 0, p: [0.152, -0.124, -0.525], d: [-8, 3, 34], f: 'grip' }, { t: 0.18, p: [0.146, -0.132, -0.548], d: [-7.5, 1, 30], f: 'grip' }],
    L: [{ t: 0, p: [-0.126, -0.096, -0.53], d: [4, 70, 4], f: 'claw' }, { t: 0.18, p: [-0.118, -0.108, -0.556], d: [6, 60, 6], f: 'claw' }],
  },
  {
    name: 'tether_slack', dur: 0.34, out: [0.12, 0.42], in: { t: 0.06, snap: 0.5, flow: 0 },
    R: [
      { t: 0, p: [0.16, -0.13, -0.5], d: [-8, 5, 40], f: 'grip' },
      { t: 0.06, p: [0.184, -0.132, -0.36], d: [-4, 24, 52], f: 'grip' },
      { t: 0.34, p: [0.168, -0.178, -0.4], d: [-14, 34, 54], f: 'soft' },
    ],
    L: [
      { t: 0, p: [-0.13, -0.105, -0.5], d: [4, 66, 8], f: 'open' },
      { t: 0.06, p: [-0.19, -0.14, -0.36], d: [0, 60, 40], f: 'release' },
      { t: 0.34, p: [-0.178, -0.182, -0.41], d: [24, 24, 62], f: 'ready' },
    ],
  },
];
