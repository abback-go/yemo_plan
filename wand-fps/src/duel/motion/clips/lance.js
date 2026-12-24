// OWNER: duel/motion. Star lance: the hilt comes up to the eye until its ring stands on the view axis
// (that point is taken from BLADE.scopeCenter, so the sight is centred whatever the guard looks like),
// the charge trembles, the shot throws point and hand up and back; the fingers seat the grip again.
import { RAD, clamp } from '../math.js';
import { CH } from '../clip.js';

const SIGHT = 0.42;                 // m, eye to ring

export default ({ BLADE }) => {
  const c = BLADE.scopeCenter;
  /** Grip position that puts the ring centre at [x, y, -z] with the blade tilted up by a and turned by b (degrees). */
  const ringAt = (x, y, z, a = 0, b = 0) => {
    const ca = Math.cos(a * RAD), sa = Math.sin(a * RAD), cb = Math.cos(b * RAD), sb = Math.sin(b * RAD);
    // rotate the offset (0, cy, cz) by pitch a then yaw b (+ = right)
    const y1 = c.y * ca - c.z * sa, z1 = c.y * sa + c.z * ca;
    return [x + z1 * sb, y - y1, -z - z1 * cb];
  };
  const HOLD = ringAt(0, 0, SIGHT);
  /** The held breath: a tremble that grows with the charge, around the ring so that the sight stays on the axis. */
  function tremble(o, t, env) {
    const a = env.duel.act, ch = a.id === 'lance_aim' ? a.charge : 0, on = clamp((t - 0.16) / 0.1, 0, 1);
    const g = on * (0.1 + 0.9 * ch * ch), r = t;
    const n1 = Math.sin(r * 71) * 0.6 + Math.sin(r * 113 + 1.3) * 0.4, n2 = Math.sin(r * 83 + 0.7) * 0.6 + Math.sin(r * 131) * 0.4;
    o.x[CH.Rp] += 0.0005 * g * n1; o.x[CH.Rp + 1] += 0.0006 * g * n2 + 0.0007 * on * Math.sin(r * 1.6); o.x[CH.Rp + 2] += 0.006 * ch * on;
    o.x[CH.Lp] += 0.0012 * g * n2; o.x[CH.Lp + 1] += 0.0014 * g * n1;
    o.x[CH.strain] = 0.55 * ch * on;
  }
  return [
    {
      name: 'lance_aim', dur: Infinity, out: [Infinity, Infinity], in: { t: 0.09, snap: 0.45, carry: 0.6 }, mod: tremble,
      R: [
        { t: 0, p: [0.15, -0.162, -0.395], d: [-13, 31, 84], f: 'soft' },
        { t: 0.05, p: [0.096, -0.112, -0.372], d: [-8, 17, 48], f: 'grip' },
        { t: 0.11, p: ringAt(0.012, -0.006, SIGHT, 4, -1.5), d: [-1.5, 4, 10], f: 'grip' },
        { t: 0.16, p: ringAt(0, 0.004, SIGHT - 0.008, -0.6), d: [0, -0.6, -1.5], f: 'grip' },
        { t: 0.22, p: HOLD, d: [0, 0, 0], f: 'point' },
      ],
      L: [
        { t: 0, p: [-0.178, -0.18, -0.41], d: [26, 24, 58], f: 'ready' },
        { t: 0.1, p: [-0.16, -0.2, -0.39], d: [50, 14, 40], f: 'lead' },
        { t: 0.22, p: [-0.135, -0.262, -0.36], d: [66, 14, 30], f: 'lead' },
      ],
    },
    {
      name: 'lance_fire', dur: 0.62, out: [0.42, 0.86], in: { t: 0.045, snap: 0.8, carry: 0.2 },
      R: [
        { t: 0, p: ringAt(0, 0.004, SIGHT - 0.03, 2), d: [0, 3, 0], f: 'grip' },
        { t: 0.016, p: ringAt(0.004, 0.02, SIGHT - 0.1, 14), d: [0.6, 14, 2], f: 'grip' },
        { t: 0.045, p: ringAt(0.018, 0.03, SIGHT - 0.128, 33, 2), d: [4, 34, 8], f: 'grip', k: 0.35 },
        { t: 0.11, p: ringAt(0.035, 0.012, SIGHT - 0.11, 30, 5), d: [7, 27, 16], f: 'grip' },
        { t: 0.21, p: [0.088, -0.128, -0.33], d: [2, 12, 34], f: 'grip' },
        { t: 0.33, p: [0.14, -0.168, -0.392], d: [-9, 25, 72], f: 'loose' },
        { t: 0.42, p: [0.158, -0.174, -0.398], d: [-13, 35, 104], f: 'loose' },
        { t: 0.52, p: [0.166, -0.178, -0.4], d: [-15, 33, 97], f: 'grip' },
        { t: 0.62, p: [0.168, -0.178, -0.4], d: [-15, 34, 100], f: 'soft' },
      ],
      L: [
        { t: 0, p: [-0.15, -0.25, -0.355], d: [50, 20, 34], f: 'lead' },
        { t: 0.045, p: [-0.226, -0.2, -0.33], d: [4, 42, 58], f: 'splay' },
        { t: 0.16, p: [-0.24, -0.19, -0.345], d: [-4, 38, 64], f: 'splay' },
        { t: 0.42, p: [-0.19, -0.186, -0.4], d: [20, 24, 62], f: 'ready' },
        { t: 0.62, p: [-0.178, -0.182, -0.41], d: [24, 24, 62], f: 'ready' },
      ],
    },
  ];
};
