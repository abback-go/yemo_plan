// OWNER: duel/motion. Flash step. Forward (and sideways, turned toward the travel): the arm is already
// out, the blade a long line low on the right, the left arm streams behind. Backward: the hand is
// drawn in, the point stays on the enemy. The start pulls the hands back a little, the stop throws them on.
import { V, Q, RAD, clamp } from '../math.js';
import { CH } from '../clip.js';

const _q = Q(), UP = V(0, 1, 0), _v = V();
/** Turn the whole reach toward where the body goes (never more than the wrist and the screen allow). */
function lean(o, t, env) {
  const { dash } = env, a = clamp(Math.atan2(dash.x, Math.max(0.25, dash.z)), -1.2, 1.2);
  if (Math.abs(a) < 0.02) return;
  const yaw = -a * 0.42;
  _q.setFromAxisAngle(UP, yaw); o.qR.premultiply(_q);
  _v.fromArray(o.x, CH.Rp).applyAxisAngle(UP, yaw * 0.32).toArray(o.x, CH.Rp);
  o.qL.premultiply(_q.setFromAxisAngle(UP, yaw * 0.6));
  o.x[CH.Rp + 1] += 0.012 * Math.abs(a);
}

export default [
  {
    name: 'dash', dur: 0.3, out: [0.17, 0.46], in: { t: 0.06, snap: 0.5, carry: 0.5 }, mod: lean,
    R: [
      { t: 0, p: [0.158, -0.166, -0.41], d: [-10, 25, 54], f: 'grip' },
      { t: 0.018, p: [0.158, -0.156, -0.48], d: [-9, 15, 42], f: 'point' },
      { t: 0.045, p: [0.156, -0.148, -0.548], d: [-11, 10, 28], f: 'point' },
      { t: 0.095, p: [0.166, -0.152, -0.512], d: [-9, 13, 33], f: 'grip' },
      { t: 0.15, p: [0.144, -0.156, -0.584], d: [-8, 5, 14], f: 'point' },
      { t: 0.3, p: [0.162, -0.174, -0.415], d: [-13, 27, 55], f: 'soft' },
    ],
    L: [
      { t: 0, p: [-0.2, -0.19, -0.38], d: [6, 16, 70], f: 'ready' },
      { t: 0.035, p: [-0.248, -0.162, -0.358], d: [-24, 16, 56], f: 'release' },
      { t: 0.105, p: [-0.276, -0.146, -0.328], d: [-50, 2, 44], f: 'release' },
      { t: 0.16, p: [-0.256, -0.17, -0.352], d: [-26, 12, 54], f: 'balance' },
      { t: 0.3, p: [-0.19, -0.184, -0.4], d: [18, 20, 60], f: 'ready' },
    ],
  },
  {
    name: 'dash_back', dur: 0.3, out: [0.17, 0.46], in: { t: 0.06, snap: 0.5, carry: 0.5 },
    R: [
      { t: 0, p: [0.17, -0.164, -0.385], d: [-9, 25, 55], f: 'grip' },
      { t: 0.03, p: [0.186, -0.142, -0.335], d: [-5, 10, 50], f: 'grip' },
      { t: 0.1, p: [0.176, -0.14, -0.362], d: [-6, 6, 46], f: 'grip' },
      { t: 0.155, p: [0.184, -0.15, -0.336], d: [-6, 14, 54], f: 'grip' },
      { t: 0.3, p: [0.168, -0.174, -0.398], d: [-14, 32, 55], f: 'soft' },
    ],
    L: [
      { t: 0, p: [-0.176, -0.17, -0.43], d: [22, 34, 50], f: 'ready' },
      { t: 0.035, p: [-0.15, -0.13, -0.5], d: [12, 60, 14], f: 'open' },
      { t: 0.15, p: [-0.152, -0.136, -0.49], d: [12, 56, 16], f: 'open' },
      { t: 0.3, p: [-0.178, -0.18, -0.415], d: [24, 26, 60], f: 'ready' },
    ],
  },
];
