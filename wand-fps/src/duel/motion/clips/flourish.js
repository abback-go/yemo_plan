// OWNER: duel/motion (first set; the flourish pass replaces and extends it). Format: ../clip.js,
// automatic links: ../links.js. Every flourish leaves from the guard and comes home to it, yields at
// once to any key, and keeps the point away from the crosshair for all but an instant.
import { V, Q, RAD, swordAt } from '../math.js';
import { GRIP } from '../../arms/index.js';

const X = V(1, 0, 0);
/** Key parts for a sword that has turned end for end by u (0..1) inside a hand that stays where [p, q] puts it (use with x.flip = u). */
export function turned(p, q, u) {
  const r = Q().setFromAxisAngle(X, -Math.PI * u), o = V(0, 0, GRIP.flipAt).sub(V(0, 0, GRIP.flipAt).applyQuaternion(r)).applyQuaternion(q);
  return { p: [p[0] + o.x, p[1] + o.y, p[2] + o.z], q: q.clone().multiply(r) };
}

/** The blade runs `turns` rounds of an ellipse on the screen, radii r0 -> r1 about `at` (key field `to`: degrees from the crosshair); the forearm rolls with it. */
function circle({ t0, t1, n, at, r0, r1, from, turns, p0, p1, sway = [0.012, 0.01], roll, rollBy = 0 }) {
  const keys = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n, a = (from + 360 * turns * u) * RAD, x = Math.cos(a), y = Math.sin(a);
    const r = (k) => r0[k] + (r1[k] - r0[k]) * u, p = p0.map((v, k) => v + (p1[k] - v) * u);
    keys.push({ t: t0 + (t1 - t0) * u, p: [p[0] + sway[0] * x, p[1] + sway[1] * y, p[2]], to: [at[0] + r(0) * x, at[1] + r(1) * y, roll - rollBy * x], f: i % 2 ? 'whip' : 'grip' });
  }
  return keys;
}

const G = swordAt([-14, 34, 54]), HI = swordAt([-10, 42, 58]);

export default [
  {
    // the forearm turns out and back: the point runs one wide round over the sword shoulder
    name: 'wrist', flourish: true, order: 1, link: ['thrust', 'parry_hit'], dur: 0.62, out: [0.5, 0.74], in: { t: 0.08, snap: 0.45 },
    R: [
      { t: 0, p: [0.166, -0.172, -0.4], to: [-5, 15.5, 54], f: 'soft' },
      ...circle({ t0: 0.08, t1: 0.46, n: 12, at: [19, 8.5], r0: [23, 18], r1: [21, 14], from: 172, turns: -1, p0: [0.182, -0.165, -0.4], p1: [0.18, -0.17, -0.4], sway: [0.016, 0.018], roll: 48, rollBy: 34 }),
      { t: 0.62, p: [0.168, -0.178, -0.4], d: [-14, 34, 54], f: 'soft' },
    ],
    L: [{ t: 0, p: [-0.18, -0.18, -0.408], d: [24, 26, 62], f: 'ready' }, { t: 0.22, p: [-0.172, -0.168, -0.42], d: [32, 30, 48], f: 'guide' }, { t: 0.6, p: [-0.178, -0.182, -0.41], d: [24, 24, 62], f: 'ready' }],
  },
  {
    // the point writes two closing circles in the air above the line
    name: 'circle', flourish: true, order: 2, link: ['lance_fire', 'thrust'], dur: 0.66, out: [0.54, 0.76], in: { t: 0.08, snap: 0.45 },
    R: [
      { t: 0, p: [0.162, -0.168, -0.41], d: [-12, 32, 52], f: 'grip' },
      ...circle({ t0: 0.07, t1: 0.5, n: 12, at: [-3, 13], r0: [13, 13], r1: [5, 5], from: 75, turns: -1.7, p0: [0.15, -0.15, -0.45], p1: [0.158, -0.166, -0.42], roll: 54 }),
      { t: 0.66, p: [0.168, -0.178, -0.4], d: [-14, 34, 54], f: 'soft' },
    ],
    L: [{ t: 0, p: [-0.18, -0.18, -0.408], d: [22, 26, 62], f: 'ready' }, { t: 0.25, p: [-0.2, -0.176, -0.4], d: [10, 32, 66], f: 'release' }, { t: 0.66, p: [-0.178, -0.182, -0.41], d: [24, 24, 62], f: 'ready' }],
  },
  {
    // the hilt turns in the fingers: blade down along the arm, a beat, and back
    name: 'reverse', flourish: true, order: 3, dur: 0.7, out: [0.62, 0.8], in: { t: 0.08, snap: 0.45 },
    x: { flip: [[0, 0, 0], [0.06, 0.04], [0.13, 0.5], [0.2, 1, 0], [0.42, 1, 0], [0.49, 0.5], [0.56, 0, 0]] },
    R: [
      { t: 0, ...turned([0.166, -0.164, -0.402], swordAt([-15, 37, 55]), 0), f: 'whip' },
      { t: 0.06, ...turned([0.166, -0.146, -0.405], HI, 0.04), f: 'gripLoose' },
      { t: 0.13, ...turned([0.164, -0.128, -0.41], HI, 0.5), f: 'gripOpen' },
      { t: 0.2, ...turned([0.17, -0.12, -0.41], HI, 1), f: 'gripReverse' },
      { t: 0.42, ...turned([0.174, -0.117, -0.405], HI, 1), f: 'gripReverse' },
      { t: 0.49, ...turned([0.17, -0.128, -0.41], HI, 0.5), f: 'gripOpen' },
      { t: 0.56, ...turned([0.168, -0.148, -0.405], HI, 0), f: 'gripLoose' },
      { t: 0.7, p: [0.166, -0.172, -0.403], q: G, f: 'soft' },
    ],
    L: [{ t: 0, p: [-0.18, -0.18, -0.408], d: [24, 26, 62], f: 'ready' }, { t: 0.2, p: [-0.2, -0.182, -0.39], d: [10, 30, 70], f: 'release' }, { t: 0.7, p: [-0.178, -0.182, -0.41], d: [24, 24, 62], f: 'ready' }],
  },
  {
    // a snap to the side clears the steel, the hilt touches the brow
    name: 'finish', flourish: true, order: 4, dur: 0.9, out: [0.76, 1.05], in: { t: 0.08, snap: 0.45 },
    R: [
      { t: 0, p: [0.166, -0.17, -0.402], d: [-17, 37, 56], f: 'grip' },
      { t: 0.09, p: [0.116, -0.13, -0.418], to: [-25, 15, 66], f: 'whip', k: 0.5 },
      { t: 0.165, p: [0.142, -0.13, -0.45], to: [5, 4, 34], f: 'grip' },
      { t: 0.215, p: [0.176, -0.138, -0.44], to: [34, -10, 16], f: 'grip', k: 0.3 },
      { t: 0.31, p: [0.182, -0.142, -0.432], to: [35, -8, 18], f: 'grip' },
      { t: 0.54, p: [0.066, -0.15, -0.36], dir: [[-0.06, 1, -0.14], [0.14, 0.14, 1]], f: 'grip' },
      { t: 0.66, p: [0.064, -0.146, -0.356], dir: [[-0.05, 1, -0.12], [0.13, 0.12, 1]], f: 'grip' },
      { t: 0.9, p: [0.166, -0.178, -0.4], d: [-13, 30, 54], f: 'soft' },
    ],
    L: [{ t: 0, p: [-0.18, -0.18, -0.408], d: [24, 26, 62], f: 'ready' }, { t: 0.2, p: [-0.23, -0.19, -0.36], d: [-4, 26, 60], f: 'release' }, { t: 0.56, p: [-0.17, -0.215, -0.395], d: [52, 10, 24], f: 'guide' }, { t: 0.9, p: [-0.178, -0.182, -0.41], d: [24, 24, 62], f: 'ready' }],
  },
];
