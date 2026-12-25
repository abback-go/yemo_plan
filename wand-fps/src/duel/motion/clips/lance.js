// OWNER: duel/motion. Star lance: the hilt comes up to the eye until its ring stands on the view axis
// (that point is taken from BLADE.scopeCenter, so the sight is centred whatever the guard looks like),
// the charge trembles. Two shots: a tap kicks the wrist and is over in a tenth of a second (lance_fire); from FULL of the
// charge the whole arm goes back, the blade stands on end while the thunder rolls away, and comes down slowly (lance_full).
// While the aim key stays down the ring never closes: lance_kick / lance_kick_full come back to it (index.js `sight`).
import * as THREE from 'three';
import { Q, RAD, clamp, smooth } from '../math.js';
import { CH } from '../clip.js';

/** Share of the charge from which the shot is the big one. */
export const FULL = 0.6;

export default ({ BLADE, AIM }) => {
  const c = BLADE.scopeCenter, SIGHT = AIM.eyeToRing;
  /** Grip position that puts the ring centre at [x, y, -z] with the blade tilted up by a and turned by b (degrees). */
  const ringAt = (x, y, z, a = 0, b = 0) => {
    const ca = Math.cos(a * RAD), sa = Math.sin(a * RAD), cb = Math.cos(b * RAD), sb = Math.sin(b * RAD);
    // rotate the offset (0, cy, cz) by pitch a then yaw b (+ = right)
    const y1 = c.y * ca - c.z * sa, z1 = c.y * sa + c.z * ca;
    return [x + z1 * sb, y - y1, -z - z1 * cb];
  };
  const HOLD = ringAt(0, 0, SIGHT);
  /** Seconds after which the sight stands (a sight that was never lowered starts here). */
  const UP = 0.2;
  const _q = Q(), _e = new THREE.Euler();
  /** The held breath: a slow swell, and from two thirds of the charge a tremble of the point that ends at 2 to 3 pixels. */
  function tremble(o, t, env) {
    const a = env.duel.act, ch = a.id === 'lance_aim' ? a.charge : 0, on = clamp((t - 0.17) / 0.12, 0, 1);
    const g = on * (0.12 * ch + 0.88 * smooth((ch - 0.62) / 0.38)), b = on * (1 - 0.7 * smooth((ch - 0.5) / 0.4)), r = t;
    const n1 = Math.sin(r * 71) * 0.6 + Math.sin(r * 113 + 1.3) * 0.4, n2 = Math.sin(r * 83 + 0.7) * 0.6 + Math.sin(r * 131) * 0.4;
    o.x[CH.Rp] += 0.0006 * g * n1 + 0.0013 * b * Math.sin(r * 1.15 + 0.6); o.x[CH.Rp + 1] += 0.0007 * g * n2 + 0.0019 * b * Math.sin(r * 1.9); o.x[CH.Rp + 2] += 0.008 * ch * on;
    o.qR.premultiply(_q.setFromEuler(_e.set((0.2 * g * n2 + 0.14 * b * Math.sin(r * 1.9 - 0.6)) * RAD, (0.17 * g * n1 + 0.1 * b * Math.sin(r * 1.15)) * RAD, 0)));
    // the left hand bears the lance from below; the fuller the charge, the more it closes round nothing
    o.x[CH.Lp + 1] += 0.0032 * b * Math.sin(r * 1.9 - 0.9) + 0.0014 * g * n1 + 0.012 * ch * on; o.x[CH.Lp] += 0.0012 * g * n2 + 0.014 * ch * on;
    const c = on * smooth((ch - 0.35) / 0.6);
    for (let i = 0; i < 4; i++) { o.x[CH.Lf + i * 4] += (0.34 - 0.03 * i) * c + 0.03 * g * n1; o.x[CH.Lf + i * 4 + 1] += 0.5 * c; o.x[CH.Lf + i * 4 + 2] += 0.26 * c; }
    o.x[CH.strain] = 0.55 * ch * on;
  }
  const BEAR = { p: [-0.176, -0.176, -0.405], d: [50, 26, 36], f: 'guide' };      // left hand under the lance, low at the edge of the picture
  // ---- the shot: small and quick, or the whole arm
  const quick = [
    { t: 0, p: ringAt(0, 0.002, SIGHT - 0.004, 3), d: [0, 3, 0], f: 'grip' },
    { t: 0.014, p: ringAt(0.002, 0.008, SIGHT - 0.026, 11), d: [0.4, 11, 1.5], f: 'grip' },
    { t: 0.034, p: ringAt(0.005, 0.01, SIGHT - 0.036, 17, 0.6), d: [1, 17.5, 4], f: 'grip', k: 0.4 },
  ];
  // pressed forward for a tick, thrown back past the ear with the blade on end; the wrist gives a second time and holds
  const full = [
    { t: 0, p: ringAt(0, 0, SIGHT + 0.014, -0.8), d: [0, -0.8, -1], f: 'grip' },
    { t: 0.009, p: ringAt(0, 0.002, SIGHT + 0.01, 3), d: [0, 3, 0], f: 'grip' },
    { t: 0.024, p: [0.012, -0.098, -0.262], d: [2, 34, 4], f: 'grip' },
    { t: 0.045, p: [0.036, -0.098, -0.216], d: [6, 63, 10], f: 'grip', k: 0.35 },
    { t: 0.074, p: [0.038, -0.116, -0.232], d: [6, 50, 13], f: 'grip', k: 0.5 },
    { t: 0.104, p: [0.041, -0.106, -0.224], d: [8, 58, 15], f: 'grip', k: 0.4 },
  ];
  const flung = [
    { t: 0, p: [-0.176, -0.172, -0.4], d: [48, 28, 36], f: 'guide' },
    { t: 0.045, p: [-0.236, -0.142, -0.35], d: [2, 48, 58], f: 'release' },
  ];
  const HOLDL = { ...BEAR };
  return [
    {
      name: 'lance_aim', dur: Infinity, out: [Infinity, Infinity], in: { t: 0.09, snap: 0.45, carry: 0.6 }, mod: tremble, up: UP,
      R: [
        { t: 0, p: [0.15, -0.162, -0.395], d: [-12, 30, 50], f: 'soft' },
        { t: 0.05, p: [0.096, -0.112, -0.372], d: [-8, 17, 30], f: 'grip' },
        { t: 0.1, p: ringAt(0.012, -0.006, SIGHT, 4, -1.5), d: [-1.5, 4, 10], f: 'grip' },
        { t: 0.141, p: ringAt(-0.0012, 0.0012, SIGHT - 0.012, -0.5, 0.2), d: [0.2, -0.5, -2.2], f: 'grip', k: 0 },
        { t: UP, p: HOLD, d: [0, 0, 0], f: 'point' },
      ],
      L: [
        { t: 0, p: [-0.178, -0.18, -0.41], d: [26, 24, 58], f: 'ready' },
        { t: 0.1, p: [-0.166, -0.166, -0.408], d: [44, 32, 42], f: 'open' },
        { t: 0.2, ...BEAR },
      ],
    },
    // ---- the aim key is still down: the ring stays where it is, only the kick goes through it
    {
      name: 'lance_kick', dur: Infinity, out: [Infinity, Infinity], in: { t: 0.02, snap: 0.9, carry: 0 }, sight: true,
      R: [...quick, { t: 0.085, p: ringAt(0.001, -0.002, SIGHT - 0.012, 3), d: [0, 3, 1], f: 'grip' }, { t: 0.125, p: HOLD, d: [0, 0, 0], f: 'point' }],
      L: [{ t: 0, ...BEAR }, { t: 0.034, p: [-0.196, -0.166, -0.385], d: [36, 36, 44], f: 'open', k: 0.4 }, { t: 0.14, ...HOLDL }],
    },
    {
      name: 'lance_kick_full', dur: Infinity, out: [Infinity, Infinity], in: { t: 0.02, snap: 0.9, carry: 0 }, sight: true,
      R: [...full, { t: 0.15, p: ringAt(0.012, 0.004, SIGHT - 0.07, 26, 1), d: [2, 26, 8], f: 'grip' }, { t: 0.182, p: ringAt(0, -0.002, SIGHT - 0.016, 2), d: [0, 2, 1], f: 'grip' }, { t: 0.215, p: HOLD, d: [0, 0, 0], f: 'point' }],
      L: [...flung, { t: 0.12, p: [-0.24, -0.15, -0.36], d: [2, 44, 60], f: 'release' }, { t: 0.24, ...HOLDL }],
    },
    // ---- the key is up
    {
      name: 'lance_fire', dur: 0.6, linkAt: 0.17, out: [0.36, 0.72], in: { t: 0.045, snap: 0.8, carry: 0.2 },
      R: [
        ...quick,
        { t: 0.1, p: [0.02, -0.098, -0.306], d: [1, 7, 10], f: 'grip' },
        { t: 0.2, p: [0.1, -0.135, -0.36], d: [-4, 15, 36], f: 'grip' },
        { t: 0.32, p: [0.15, -0.166, -0.396], d: [-11, 27, 54], f: 'loose' },
        { t: 0.44, p: [0.163, -0.175, -0.4], d: [-15, 35, 58], f: 'grip' },
        { t: 0.6, p: [0.168, -0.178, -0.4], d: [-14, 34, 54], f: 'soft' },
      ],
      L: [
        { t: 0, ...BEAR },
        { t: 0.034, p: [-0.2, -0.162, -0.38], d: [32, 38, 46], f: 'open', k: 0.4 },
        { t: 0.16, p: [-0.206, -0.172, -0.39], d: [24, 34, 56], f: 'open' },
        { t: 0.4, p: [-0.184, -0.184, -0.405], d: [22, 24, 62], f: 'ready' },
      ],
    },
    {
      // the thunder rolls away over a blade held on end; only then does it come down, slowly
      name: 'lance_full', dur: 0.92, linkAt: 0.38, out: [0.62, 1.02], in: { t: 0.02, snap: 0.9, carry: 0 },
      R: [
        ...full,
        { t: 0.2, p: [0.056, -0.118, -0.25], d: [7, 55, 20], f: 'grip', k: 0.6 },
        { t: 0.33, p: [0.074, -0.126, -0.268], d: [4, 52, 24], f: 'grip', k: 0.8 },
        { t: 0.47, p: [0.112, -0.142, -0.32], d: [-3, 44, 36], f: 'grip' },
        { t: 0.64, p: [0.152, -0.166, -0.388], d: [-12, 32, 55], f: 'loose' },
        { t: 0.78, p: [0.165, -0.177, -0.4], d: [-15, 32, 57], f: 'grip' },
        { t: 0.92, p: [0.168, -0.178, -0.4], d: [-14, 34, 54], f: 'soft' },
      ],
      L: [
        ...flung,
        { t: 0.12, p: [-0.244, -0.152, -0.36], d: [2, 42, 60], f: 'release' },
        { t: 0.33, p: [-0.236, -0.162, -0.37], d: [6, 36, 60], f: 'balance' },
        { t: 0.62, p: [-0.196, -0.18, -0.4], d: [18, 26, 62], f: 'open' },
        { t: 0.86, p: [-0.178, -0.182, -0.41], d: [24, 24, 62], f: 'ready' },
      ],
    },
    // ---- the key was let go with the ring at the eye after a shot
    {
      name: 'lance_lower', dur: 0.4, linkAt: 0.02, own: true, out: [0.2, 0.5], in: { t: 0.16, snap: 0.15, flow: 1, carry: 1 },
      R: [
        { t: 0, p: HOLD, d: [0, 1, 2], f: 'grip' },
        { t: 0.12, p: [0.076, -0.124, -0.345], d: [-3, 14, 28], f: 'grip' },
        { t: 0.25, p: [0.144, -0.164, -0.392], d: [-11, 28, 52], f: 'loose' },
        { t: 0.4, p: [0.168, -0.178, -0.4], d: [-14, 34, 54], f: 'soft' },
      ],
      L: [{ t: 0, ...BEAR }, { t: 0.16, p: [-0.2, -0.176, -0.395], d: [26, 32, 54], f: 'open' }, { t: 0.4, p: [-0.178, -0.182, -0.41], d: [24, 24, 62], f: 'ready' }],
    },
  ];
};
