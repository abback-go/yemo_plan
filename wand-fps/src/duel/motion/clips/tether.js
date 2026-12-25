// OWNER: duel/motion. Twin binding: both hands draw in, then the left palm and the point go out side by
// side. When the strands bite (latch) the load jerks both arms out, then the point draws a loop to the right of him
// and the left hand one to the lower left; when they draw tight (taut) the fist closes, the blade is laid back to the
// upper right and the left arm hauls from the lower left: two lines that meet in him, with him free between them.
// Both arms are dragged and haul back all the time, not together; when he throws his weight into it they are torn
// toward him and pull back (index.js calls layers.tug). Let go, they fly off empty and are gathered in. The clips after
// the throw run on their own clock (`own`): index.js starts them from DEV.TETHER while combat still holds the act.
import { V, Q, RAD, clamp, expQ } from '../math.js';
import { CH } from '../clip.js';

const _d = V(), _q = Q(), _w = V();
/** Turn both hands toward the bound enemy and let the load work on them; it sets in between t0 and t1. */
const pull = (t0, t1) => (o, t, env) => {
  const { ctx, duel } = env, e = duel.foe && duel.foe.enemy, x = o.x;
  let yaw = 0, pitch = 0, close = 0;
  if (e) {
    e.getAimPoint(_d); _d.sub(ctx.player.eye).applyAxisAngle(_w.set(0, 1, 0), -ctx.player.yaw);
    yaw = clamp(-Math.atan2(_d.x, -_d.z), -0.66, 0.5); pitch = clamp(Math.atan2(_d.y, Math.hypot(_d.x, _d.z)) - ctx.player.pitch, -0.35, 0.35);
    close = clamp(3.2 - Math.hypot(_d.x, _d.z), 0, 1);
  }
  env.pullYaw = (env.pullYaw || 0) + (yaw - (env.pullYaw || 0)) * 0.1; env.pullPitch = (env.pullPitch || 0) + (pitch - (env.pullPitch || 0)) * 0.08; env.pullClose = (env.pullClose || 0) + (close - (env.pullClose || 0)) * 0.08;
  const on = clamp((t - t0) / (t1 - t0), 0, 1), s = on * (0.6 + 0.4 * Math.sin(t * 2.3) ** 2);
  const n1 = Math.sin(t * 62) * 0.6 + Math.sin(t * 97 + 1) * 0.4, n2 = Math.sin(t * 71 + 2) * 0.6 + Math.sin(t * 109) * 0.4;
  // dragged out slowly, hauled in: the left hand leads, the sword answers a third of a turn later
  const swell = (p) => (Math.sin(p) + 0.35 * Math.sin(2 * p + 0.6)) * on, near = env.pullClose * on, gL = swell(t * 4.6) * (1 - 0.7 * near), gR = swell(t * 4.6 - 2.1);
  const blade = env.pullYaw * (env.pullYaw > 0 ? 0.12 : 0.86);                                         // it stays on the right of him, and never comes over the line of sight after him
  o.qR.premultiply(expQ(_w.set(env.pullPitch * 0.8 + 0.006 * n1 * s - 0.028 * gR, blade + 0.007 * n2 * s + 0.022 * gR, 0), _q));
  o.qL.premultiply(expQ(_w.set(env.pullPitch * 0.6 + 0.012 * n2 * s - 0.07 * gL, env.pullYaw * 0.6 + 0.01 * n1 * s - 0.05 * gL, 0.05 * gL), _q));
  x[CH.Rp] += (env.pullYaw > 0 ? -0.01 : -0.05) * env.pullYaw + 0.0009 * n1 * s - 0.005 * gR; x[CH.Rp + 1] += 0.05 * env.pullPitch + 0.0011 * n2 * s + 0.004 * gR; x[CH.Rp + 2] -= 0.013 * gR;
  x[CH.Lp] += -0.05 * env.pullYaw + 0.0013 * n2 * s + 0.011 * gL; x[CH.Lp + 1] += 0.05 * env.pullPitch + 0.0014 * n1 * s + 0.0085 * gL; x[CH.Lp + 2] -= 0.017 * gL;
  x[CH.Lp] += 0.02 * near; x[CH.Lp + 1] += 0.012 * near; x[CH.Lp + 2] -= 0.012 * near;                                   // face to face there is less than a metre of strand: the hand gives it that much, or it would hang in a loop
  for (let i = 0; i < 4; i++) x[CH.Lf + i * 4 + 1] -= 0.09 * gL * (1 - 0.15 * i);                 // the strand slips and is caught again
  x[CH.strain] = Math.max(x[CH.strain], s);
};

export default [
  {
    name: 'tether', dur: 0.5, out: [0.44, 0.78], in: { t: 0.06, snap: 0.45, carry: 0.6 },
    R: [
      { t: 0, p: [0.174, -0.168, -0.39], d: [-12, 28, 53], f: 'grip' },
      { t: 0.05, p: [0.196, -0.142, -0.335], to: [18, 9, 48], f: 'whip', k: 0.4 },
      { t: 0.075, p: [0.18, -0.126, -0.44], to: [10, 1, 38], f: 'point' },
      { t: 0.1, p: [0.166, -0.118, -0.525], to: [5.5, -1, 30], f: 'point' },
      { t: 0.14, p: [0.176, -0.128, -0.48], to: [12, 2.5, 36], f: 'point' },
      { t: 0.3, p: [0.172, -0.124, -0.496], to: [11, 1, 33], f: 'point' },
      { t: 0.5, p: [0.17, -0.134, -0.47], to: [11, 4, 40], f: 'grip' },
    ],
    L: [
      { t: 0, p: [-0.166, -0.168, -0.392], d: [20, 42, 44], f: ['ready', 'claw', 0.4] },
      { t: 0.05, p: [-0.16, -0.144, -0.345], d: [16, 64, 22], f: 'claw', k: 0.4 },
      { t: 0.075, p: [-0.156, -0.116, -0.44], d: [14, 68, 14], f: 'open' },
      { t: 0.105, p: [-0.152, -0.1, -0.525], d: [12, 70, 10], f: 'open' },
      { t: 0.155, p: [-0.158, -0.116, -0.482], d: [12, 62, 14], f: ['open', 'claw', 0.15] },
      { t: 0.3, p: [-0.154, -0.108, -0.505], d: [10, 68, 10], f: ['open', 'claw', 0.4] },
      { t: 0.5, p: [-0.162, -0.124, -0.48], d: [14, 60, 16], f: ['open', 'claw', 0.5] },
    ],
  },
  {
    name: 'tether_hold', own: true, dur: Infinity, out: [Infinity, Infinity], in: { t: 0.045, snap: 0.7, carry: 0.3 }, mod: pull(0.3, 0.6),
    R: [
      { t: 0, p: [0.166, -0.12, -0.53], to: [7.5, 0, 31], f: 'point' },
      { t: 0.04, p: [0.162, -0.116, -0.56], to: [7, -1, 27], f: 'grip', k: 0.3 },
      { t: 0.1, p: [0.18, -0.136, -0.5], to: [17, -4, 38], f: 'grip' },
      { t: 0.17, p: [0.188, -0.13, -0.475], to: [21, 5.5, 50], f: 'grip' },
      { t: 0.24, p: [0.174, -0.12, -0.49], to: [13, 10.5, 47], f: 'grip' },
      { t: 0.3, p: [0.168, -0.126, -0.505], to: [9, 5, 38], f: 'grip' },
      { t: 0.37, p: [0.174, -0.134, -0.49], to: [12.5, 3.5, 40], f: 'grip' },
    ],
    L: [
      { t: 0, p: [-0.152, -0.102, -0.54], d: [12, 66, 10], f: ['open', 'claw', 0.6] },
      { t: 0.04, p: [-0.146, -0.1, -0.57], d: [14, 56, 10], f: 'claw', k: 0.3 },
      { t: 0.11, p: [-0.196, -0.122, -0.475], d: [2, 58, 34], f: 'claw' },
      { t: 0.18, p: [-0.204, -0.152, -0.455], d: [8, 50, 30], f: 'claw' },
      { t: 0.25, p: [-0.17, -0.162, -0.47], d: [22, 46, 12], f: ['claw', 'clench', 0.4] },
      { t: 0.33, p: [-0.162, -0.142, -0.48], d: [18, 48, 20], f: ['claw', 'clench', 0.6] },
    ],
  },
  {
    name: 'tether_taut', own: true, dur: Infinity, out: [Infinity, Infinity], in: { t: 0.055, snap: 0.55, carry: 0.3 }, mod: pull(0.02, 0.2),
    R: [
      { t: 0, p: [0.178, -0.13, -0.475], to: [12.5, 4.5, 42], f: 'grip' },
      { t: 0.055, p: [0.2, -0.148, -0.39], to: [20, 13, 54], f: 'grip', k: 0.25 },
      { t: 0.15, p: [0.184, -0.142, -0.44], to: [12, 6, 47], f: 'grip' },
      { t: 0.28, p: [0.181, -0.14, -0.45], to: [12.2, 5.4, 46], f: 'grip' },
    ],
    L: [
      { t: 0, p: [-0.166, -0.138, -0.465], d: [18, 46, 28], f: ['claw', 'clench', 0.7] },
      { t: 0.055, p: [-0.19, -0.152, -0.36], d: [22, 38, 44], f: 'clench', k: 0.25 },
      { t: 0.15, p: [-0.17, -0.14, -0.432], d: [18, 44, 36], f: 'clench' },
      { t: 0.28, p: [-0.167, -0.138, -0.443], d: [17, 45, 34], f: 'clench' },
    ],
  },
  {
    // nothing at the other end any more: both hands fly on past it, the fingers open, then they are gathered in
    name: 'tether_slack', own: true, dur: 0.4, out: [0.2, 0.48], in: { t: 0.05, snap: 0.75, flow: 0, carry: 0.4 },
    R: [
      { t: 0, p: [0.19, -0.134, -0.425], to: [16, 9, 48], f: 'grip' },
      { t: 0.045, p: [0.208, -0.126, -0.352], to: [25, 19, 56], f: 'loose', k: 0.3 },
      { t: 0.14, p: [0.194, -0.146, -0.366], to: [14, 20, 58], f: 'loose' },
      { t: 0.4, p: [0.168, -0.178, -0.4], d: [0, 36, 52], f: 'soft' },
    ],
    L: [
      { t: 0, p: [-0.176, -0.136, -0.42], d: [12, 50, 40], f: ['clench', 'open', 0.5] },
      { t: 0.045, p: [-0.23, -0.126, -0.35], d: [-10, 58, 54], f: 'release', k: 0.3 },
      { t: 0.14, p: [-0.22, -0.148, -0.362], d: [0, 46, 58], f: 'release' },
      { t: 0.4, p: [-0.178, -0.182, -0.41], d: [24, 24, 62], f: 'ready' },
    ],
  },
  {
    // the throw found nobody: the weight meant for him takes both hands on, then they are pulled in, the left still open
    name: 'tether_miss', own: true, dur: 0.42, out: [0.2, 0.52], in: { t: 0.04, snap: 0.8, flow: 0, carry: 0.6 },
    R: [
      { t: 0, p: [0.162, -0.122, -0.53], to: [8, -3, 32], f: 'point' },
      { t: 0.03, p: [0.156, -0.12, -0.572], to: [7.5, -8, 28], f: 'point', k: 0.3 },
      { t: 0.12, p: [0.186, -0.136, -0.43], to: [16, 5, 46], f: 'loose' },
      { t: 0.42, p: [0.168, -0.178, -0.4], d: [0, 36, 52], f: 'soft' },
    ],
    L: [
      { t: 0, p: [-0.142, -0.1, -0.545], d: [8, 62, 6], f: 'open' },
      { t: 0.03, p: [-0.128, -0.106, -0.59], d: [4, 46, 0], f: 'release', k: 0.3 },
      { t: 0.12, p: [-0.178, -0.126, -0.44], d: [8, 52, 34], f: 'release' },
      { t: 0.24, p: [-0.196, -0.158, -0.395], d: [18, 34, 56], f: 'open' },
      { t: 0.42, p: [-0.178, -0.182, -0.41], d: [24, 24, 62], f: 'ready' },
    ],
  },
];
