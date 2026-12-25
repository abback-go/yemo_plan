// OWNER: duel/motion. Flash step. Forward (and sideways, turned toward the travel): the arm is already
// out, the blade a long line low on the right (its point 7 to 9 degrees off the crosshair), the left arm streams behind. Backward: the hand is
// drawn in, the point stays on the enemy. The start pulls the hands back a little, the stop throws them on.
// Going past the enemy the blade is laid out to his side, edge first, and his own way past it does the
// cutting: it is dragged outward and swings free behind him. Going at him the point is held out at his
// chest, and the arm gives when it lands. `meet` ties the frame of contact to the tick combat cuts at.
import { V, Q, RAD, clamp, smooth } from '../math.js';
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

/** Bearing (degrees off the view) at which the passing cuts meet the enemy as written. */
export const MEET_AT = 16;
/** Turn the cut to where he really is; the drag never goes further out than written, and the way home is the way home. */
function toward(o, t, env) {
  const yaw = env.meetYaw * (1 - (env.meetOut ? smooth((t - 0.055) / 0.06) : smooth((t - 0.09) / 0.12)));
  if (Math.abs(yaw) < 0.01) return;
  _q.setFromAxisAngle(UP, yaw); o.qR.premultiply(_q);
  _v.fromArray(o.x, CH.Rp).applyAxisAngle(UP, yaw * 0.3).toArray(o.x, CH.Rp);
}

export default [
  {
    name: 'dash', dur: 0.3, out: [0.17, 0.46], in: { t: 0.06, snap: 0.5, carry: 0.5, point: 0.6 }, mod: lean,
    R: [
      { t: 0, p: [0.158, -0.166, -0.41], d: [-10, 25, 54], f: 'grip' },
      { t: 0.018, p: [0.166, -0.158, -0.475], to: [6.5, 3, 44], f: 'point' },
      { t: 0.045, p: [0.168, -0.152, -0.54], to: [8, -6, 30], f: 'point' },
      { t: 0.095, p: [0.176, -0.156, -0.505], to: [9.5, -6.5, 35], f: 'grip' },
      { t: 0.15, p: [0.16, -0.162, -0.578], to: [8, -9.5, 19], f: 'point' },
      { t: 0.3, p: [0.166, -0.174, -0.415], d: [1, 29, 53], f: 'soft' },
    ],
    L: [
      { t: 0, p: [-0.2, -0.19, -0.38], d: [6, 16, 70], f: 'ready' },
      { t: 0.035, p: [-0.248, -0.162, -0.358], d: [-24, 16, 56], f: 'release' },
      { t: 0.105, p: [-0.276, -0.146, -0.328], d: [-50, 2, 44], f: 'release' },
      { t: 0.155, p: [-0.258, -0.164, -0.346], d: [-28, 10, 52], f: 'balance' },
      { t: 0.2, p: [-0.196, -0.176, -0.432], d: [14, 34, 50], f: ['balance', 'open', 0.6] },
      { t: 0.3, p: [-0.186, -0.184, -0.4], d: [18, 20, 60], f: 'ready' },
    ],
  },
  {
    name: 'dash_pass_r', dur: 0.32, out: [0.19, 0.48], in: { t: 0.055, snap: 0.5, carry: 0.5, point: 0.6 }, mod: toward, meet: { hold: 0.025, at: 0.055 },
    R: [
      { t: 0, p: [0.168, -0.166, -0.42], to: [0, 9, 48], f: 'grip' },
      { t: 0.025, p: [0.152, -0.156, -0.48], to: [3.5, 4, 36], f: 'grip', k: 0.7 },
      { t: 0.055, p: [0.164, -0.144, -0.525], to: [16, 0, 22], f: 'point' },
      { t: 0.075, p: [0.188, -0.143, -0.49], to: [34, -2, 14], f: 'grip' },
      { t: 0.095, p: [0.205, -0.148, -0.446], to: [47, -4, 12], f: 'grip' },
      { t: 0.125, p: [0.21, -0.156, -0.41], to: [50.5, -3, 16], f: 'grip' },
      { t: 0.17, p: [0.2, -0.165, -0.394], to: [39, 5, 32], f: 'grip' },
      { t: 0.32, p: [0.168, -0.174, -0.405], to: [11, 16.5, 52], f: 'soft' },
    ],
    L: [
      { t: 0, p: [-0.2, -0.19, -0.38], d: [6, 16, 70], f: 'ready' },
      { t: 0.03, p: [-0.216, -0.168, -0.388], d: [4, 22, 58], f: 'guide' },
      { t: 0.085, p: [-0.27, -0.15, -0.332], d: [-44, 8, 48], f: 'release' },
      { t: 0.16, p: [-0.262, -0.17, -0.34], d: [-30, 12, 54], f: 'balance' },
      { t: 0.32, p: [-0.19, -0.184, -0.4], d: [18, 20, 60], f: 'ready' },
    ],
  },
  {
    name: 'dash_pass_l', dur: 0.34, out: [0.2, 0.5], in: { t: 0.055, snap: 0.5, carry: 0.5, point: 0.6 }, mod: toward, meet: { hold: 0.025, at: 0.055 },
    R: [
      { t: 0, p: [0.15, -0.166, -0.418], to: [-5, 11, 49], f: 'grip' },
      { t: 0.025, p: [0.128, -0.158, -0.468], to: [-6.5, 5, 40], f: 'grip', k: 0.7 },
      { t: 0.055, p: [0.094, -0.15, -0.505], to: [-17, 0, 30], f: 'point' },
      { t: 0.075, p: [0.056, -0.153, -0.478], to: [-34, -3, 25], f: 'grip' },
      { t: 0.095, p: [0.03, -0.158, -0.45], to: [-47, -5, 23], f: 'grip' },
      { t: 0.125, p: [0.016, -0.164, -0.424], to: [-52, -4, 26], f: 'grip' },
      { t: 0.18, p: [0.044, -0.167, -0.412], to: [-42, 2, 38], f: 'grip' },
      { t: 0.34, p: [0.158, -0.172, -0.404], to: [6, 16, 52], f: 'soft' },
    ],
    L: [
      { t: 0, p: [-0.2, -0.19, -0.38], d: [6, 16, 70], f: 'ready' },
      { t: 0.05, p: [-0.25, -0.202, -0.345], d: [-8, 28, 72], f: 'balance' },
      { t: 0.115, p: [-0.274, -0.212, -0.322], d: [-20, 24, 72], f: 'balance' },
      { t: 0.18, p: [-0.262, -0.206, -0.335], d: [-10, 26, 70], f: 'balance' },
      { t: 0.34, p: [-0.19, -0.184, -0.4], d: [18, 20, 60], f: 'ready' },
    ],
  },
  {
    name: 'dash_charge', dur: 0.32, out: [0.18, 0.46], in: { t: 0.055, snap: 0.5, carry: 0.5, point: 0.6 }, mod: toward, meet: { hold: 0.06, at: 0.08 },
    R: [
      { t: 0, p: [0.164, -0.166, -0.415], to: [-1, 10, 48], f: 'grip' },
      { t: 0.022, p: [0.154, -0.152, -0.5], to: [1, 1.5, 34], f: 'point' },
      { t: 0.06, p: [0.134, -0.146, -0.578], to: [2.5, -6, 20], f: 'point', k: 0.5 },
      { t: 0.08, p: [0.13, -0.146, -0.594], to: [2.5, -7, 17], f: 'point' },
      { t: 0.102, p: [0.14, -0.14, -0.54], to: [4.5, -5, 22], f: 'grip' },
      { t: 0.15, p: [0.15, -0.15, -0.488], to: [7, 0, 33], f: 'grip' },
      { t: 0.32, p: [0.166, -0.174, -0.405], to: [10, 16.5, 52], f: 'soft' },
    ],
    L: [
      { t: 0, p: [-0.2, -0.19, -0.38], d: [6, 16, 70], f: 'ready' },
      { t: 0.035, p: [-0.25, -0.164, -0.355], d: [-24, 18, 58], f: 'release' },
      { t: 0.08, p: [-0.274, -0.15, -0.328], d: [-46, 6, 46], f: 'release' },
      { t: 0.14, p: [-0.24, -0.172, -0.365], d: [-14, 16, 58], f: 'balance' },
      { t: 0.32, p: [-0.19, -0.184, -0.4], d: [18, 20, 60], f: 'ready' },
    ],
  },
  {
    name: 'dash_back', dur: 0.3, out: [0.17, 0.46], lag: 0.014, in: { t: 0.06, snap: 0.5, carry: 0.5, point: 0.6 },
    R: [
      { t: 0, p: [0.17, -0.164, -0.385], d: [-9, 25, 55], f: 'grip' },
      { t: 0.03, p: [0.186, -0.142, -0.335], d: [-5, 10, 50], f: 'grip' },
      { t: 0.1, p: [0.176, -0.14, -0.362], d: [-6, 6, 46], f: 'grip' },
      { t: 0.155, p: [0.184, -0.15, -0.336], d: [-6, 14, 54], f: 'grip' },
      { t: 0.3, p: [0.168, -0.174, -0.398], d: [0, 34, 53], f: 'soft' },
    ],
    L: [
      { t: 0, p: [-0.176, -0.17, -0.43], d: [22, 34, 50], f: 'ready' },
      { t: 0.03, p: [-0.153, -0.127, -0.5], d: [13, 60, 14], f: 'open' },
      { t: 0.055, p: [-0.147, -0.139, -0.486], d: [11, 57, 17], f: 'open' },
      { t: 0.09, p: [-0.158, -0.144, -0.47], d: [9, 53, 22], f: ['open', 'claw', 0.35] },
      { t: 0.15, p: [-0.172, -0.158, -0.442], d: [6, 47, 31], f: ['open', 'claw', 0.6] },
      { t: 0.2, p: [-0.168, -0.15, -0.462], d: [14, 44, 38], f: 'open' },
      { t: 0.3, p: [-0.178, -0.18, -0.415], d: [24, 26, 60], f: 'ready' },
    ],
  },
];
