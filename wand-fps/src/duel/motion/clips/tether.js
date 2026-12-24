// OWNER: duel/motion. Twin binding: both hands draw in, then the left palm and the point go out side by
// side. When the strands bite (latch) the load jerks both arms out, then hand and point wind them round
// in one turn; when they draw tight (taut) the fist closes and both arms haul back and stay there,
// shaking, against the pull; let go, they spring back. The three clips after the throw run on their own
// clock (`own`): index.js starts them from DEV.TETHER while combat still holds the act.
import { V, Q, RAD, clamp, expQ } from '../math.js';
import { CH } from '../clip.js';

const _d = V(), _q = Q(), _w = V();
/** Turn both hands toward the bound enemy and let the load shake them; the shaking sets in between t0 and t1. */
const pull = (t0, t1) => (o, t, env) => {
  const { ctx, duel } = env, e = duel.foe && duel.foe.enemy, x = o.x;
  let yaw = 0, pitch = 0;
  if (e) {
    e.getAimPoint(_d); _d.sub(ctx.player.eye).applyAxisAngle(_w.set(0, 1, 0), -ctx.player.yaw);
    yaw = clamp(-Math.atan2(_d.x, -_d.z), -0.5, 0.5); pitch = clamp(Math.atan2(_d.y, Math.hypot(_d.x, _d.z)) - ctx.player.pitch, -0.35, 0.35);
  }
  env.pullYaw = (env.pullYaw || 0) + (yaw - (env.pullYaw || 0)) * 0.08; env.pullPitch = (env.pullPitch || 0) + (pitch - (env.pullPitch || 0)) * 0.08;
  const on = clamp((t - t0) / (t1 - t0), 0, 1), s = on * (0.6 + 0.4 * Math.sin(t * 2.3) ** 2);
  const n1 = Math.sin(t * 62) * 0.6 + Math.sin(t * 97 + 1) * 0.4, n2 = Math.sin(t * 71 + 2) * 0.6 + Math.sin(t * 109) * 0.4;
  o.qR.premultiply(expQ(_w.set(env.pullPitch * 0.8 + 0.006 * n1 * s, env.pullYaw * 0.8 + 0.007 * n2 * s, 0), _q));
  o.qL.premultiply(expQ(_w.set(env.pullPitch * 0.6 + 0.012 * n2 * s, env.pullYaw * 0.6 + 0.01 * n1 * s, 0), _q));
  x[CH.Rp] += -0.05 * env.pullYaw + 0.0009 * n1 * s; x[CH.Rp + 1] += 0.05 * env.pullPitch + 0.0011 * n2 * s;
  x[CH.Lp] += -0.05 * env.pullYaw + 0.0013 * n2 * s; x[CH.Lp + 1] += 0.05 * env.pullPitch + 0.0014 * n1 * s;
  // the pull comes in slow surges
  const surge = Math.sin(t * 3.1) * 0.5 + Math.sin(t * 5.3 + 1) * 0.3;
  x[CH.Rp + 2] -= 0.007 * surge * on; x[CH.Lp + 2] -= 0.01 * surge * on;
  x[CH.strain] = Math.max(x[CH.strain], s);
};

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
    name: 'tether_hold', own: true, dur: Infinity, out: [Infinity, Infinity], in: { t: 0.045, snap: 0.7, carry: 0.3 }, mod: pull(0.3, 0.6),
    R: [
      { t: 0, p: [0.152, -0.12, -0.545], d: [-8, 1, 30], f: 'point' },
      { t: 0.04, p: [0.149, -0.118, -0.57], d: [-7, -2, 27], f: 'grip', k: 0.3 },
      { t: 0.11, p: [0.16, -0.136, -0.505], d: [-13, 6, 40], f: 'grip' },
      { t: 0.18, p: [0.158, -0.118, -0.5], d: [-7, 13, 44], f: 'grip' },
      { t: 0.25, p: [0.15, -0.12, -0.52], d: [-2, 5, 34], f: 'grip' },
      { t: 0.33, p: [0.154, -0.13, -0.522], d: [-7, 2, 34], f: 'grip' },
    ],
    L: [
      { t: 0, p: [-0.124, -0.092, -0.55], d: [4, 70, 4], f: ['open', 'claw', 0.6] },
      { t: 0.04, p: [-0.116, -0.092, -0.58], d: [7, 58, 6], f: 'claw', k: 0.3 },
      { t: 0.11, p: [-0.152, -0.112, -0.495], d: [-6, 60, 30], f: 'claw' },
      { t: 0.18, p: [-0.146, -0.072, -0.485], d: [2, 72, -8], f: 'claw' },
      { t: 0.25, p: [-0.106, -0.088, -0.505], d: [16, 60, -14], f: ['claw', 'clench', 0.4] },
      { t: 0.33, p: [-0.12, -0.112, -0.505], d: [10, 54, 12], f: ['claw', 'clench', 0.6] },
    ],
  },
  {
    name: 'tether_taut', own: true, dur: Infinity, out: [Infinity, Infinity], in: { t: 0.055, snap: 0.55, carry: 0.3 }, mod: pull(0.02, 0.2),
    R: [
      { t: 0, p: [0.162, -0.13, -0.49], d: [-7, 7, 40], f: 'grip' },
      { t: 0.055, p: [0.184, -0.15, -0.395], d: [-3, 15, 48], f: 'grip', k: 0.25 },
      { t: 0.15, p: [0.166, -0.142, -0.462], d: [-6, 6, 42], f: 'grip' },
      { t: 0.28, p: [0.162, -0.14, -0.474], d: [-6.5, 5, 42], f: 'grip' },
    ],
    L: [
      { t: 0, p: [-0.134, -0.114, -0.475], d: [12, 48, 26], f: ['claw', 'clench', 0.7] },
      { t: 0.055, p: [-0.166, -0.136, -0.365], d: [18, 40, 44], f: 'clench', k: 0.25 },
      { t: 0.15, p: [-0.144, -0.12, -0.442], d: [13, 46, 34], f: 'clench' },
      { t: 0.28, p: [-0.14, -0.118, -0.454], d: [12, 47, 32], f: 'clench' },
    ],
  },
  {
    name: 'tether_slack', own: true, dur: 0.34, out: [0.12, 0.42], in: { t: 0.06, snap: 0.5, flow: 0 },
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
