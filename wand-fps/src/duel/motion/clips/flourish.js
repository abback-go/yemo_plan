// OWNER: duel/motion. The four flourishes of stage 1 and what grows out of an attack by itself. Format: ../clip.js,
// tools: ./flourish-kit.js, automatic links: ../links.js, reasons: ../NOTES.md.
import { V, RAD, clamp, smooth, swordAt } from '../math.js';
import { CH } from '../clip.js';
import { GUARD } from '../poses.js';
import { PINCH, seen, pointing, curve, dense, fingersOf, inHand, reversal, aim, cone, swordDir, turning, heldReversed } from './flourish-kit.js';

const G = swordAt(GUARD.R.d), HOME = { t: 0.08, snap: 0.45 };
const REST_L = { p: GUARD.L.p, d: GUARD.L.d, f: 'ready' };

export default function flourishes(lib) {
  const fingers = fingersOf(lib.resolve);

  // ------------------------------------------------------------------ 1. wrist roll
  /**
   * One gathering half turn, then one and a half fast rounds beside the hand. The hand draws a smaller cone and runs
   * ahead of the steel; what is missing passes between thumb and index, the last fingers let the pommel swing out of
   * the palm and close on it again in every round.
   * The stop goes through the arm from the inside out: hand (STOP[0] before t1), wrist (STOP[1]), then the point at t1; it
   * runs on by `over` pixels, swings back within a tenth of a second, once more a little, and only then the fingers
   * seat the grip again, one after the other.
   * turn = rounds from the guard, clockwise on the screen; open = how wide, by the turn (or openT, by the time).
   */
  const STOP = [0.05, 0.028];
  function roll({ axis, turn, open, openT, hand, share = 0.55, lead = 0.07, t0, t1, end, over = 34 }) {
    const C = cone(aim(...axis), G), n = turn.length, N = turn[n - 1][1], dir = Math.sign(N - turn[n - 2][1]), o = (dir * over) / (2 * Math.PI * 677 * Math.tan(C.wide));
    const phi = curve([...turn, [t1 + 0.034, N + o, 0], [t1 + 0.125, N - 0.24 * o, 0], [t1 + 0.19, N + 0.05 * o, 0], [end, N, 0]]);
    const own = curve([...turn.slice(0, n - 1), [t1 - STOP[1], N, 0.35], [t1 + 0.03, N, 0], [end, N, 0]]);                                          // the wrist by itself
    const byTurn = open && curve(open), byTime = openT && curve(openT), wide = (t) => (byTime ? byTime(t) : byTurn(phi(t))), hx = curve(hand.x), hy = curve(hand.y), hz = curve(hand.z);
    const early = (t) => (t < t1 - STOP[0] ? (t * t1) / (t1 - STOP[0]) : t + STOP[0]);
    const busy = (t) => smooth((t - t0) / 0.12) * smooth((t1 - t) / 0.07);
    const steel = (t) => C.at(phi(t), wide(t));
    const fist = (t) => { const b = busy(t), way = Math.sign(phi(t + 0.004) - phi(t)) || 1, a = own(t) + way * lead * b; return C.at(a, wide(t), 1 - (1 - share) * b); };
    const pommel = (r) => V(0, 0, 0.06).applyQuaternion(r);                 // +y out of the palm, -y against it, -x against the fingers
    const rel = (t) => { const q = fist(t).invert().multiply(steel(t)), { y } = pommel(q); return inHand(q, PINCH, y > 0 ? -0.1 * y : -1.1 * y); };   // the hilt gives way to the heel of the thumb
    const place = (t) => { const b = busy(t), a = phi(t) * 2 * Math.PI - 2.4, e = early(t); return [GUARD.R.p[0] + hx(e) - 0.014 * b * Math.sin(a), GUARD.R.p[1] + hy(e) - 0.012 * b * Math.cos(a), GUARD.R.p[2] + hz(e)]; };
    const F = dense(t0, t1 + 0.04, (t) => {
      const d = pommel(rel(t).q), o1 = clamp((Math.max(0, d.y) + Math.max(0, -d.x)) / 0.016, 0, 1), th = clamp((Math.max(0, -d.x) + 1.4 * Math.max(0, -d.y)) / 0.012, 0, 1), side = clamp(d.length() ? Math.hypot(d.x, d.y) / 0.02 : 0, 0, 1);
      return { f: fingers([0.1 * side + 0.2 * th, 0.15 * side + 0.35 * o1, 0.2 * side + 0.6 * o1, 0.25 * side + 0.7 * o1, 0.1 * side + 0.8 * th], 'open', 'open') };
    }, 2);
    return { R: dense(0, end, (t) => ({ p: place(t), q: fist(t) })), S: dense(0, end, rel), F: [{ t: 0, f: 'soft' }, ...F.slice(1), ...seat(t1 + 0.07, end)] };
  }
  /** The grip is seated again: from the middle finger to the little one, each a frame and a half after the other. */
  const seat = (t, end) => [
    { t, f: fingers([0.04, 0.16, 0.3, 0.4, 0.06], 'open', 'open') }, { t: t + 0.03, f: fingers([0, 0.02, 0.22, 0.36, 0.02], 'open', 'open') }, { t: t + 0.055, f: fingers([0, 0, 0.02, 0.24, 0], 'open', 'open') },
    { t: Math.min(t + 0.085, end - 0.01), f: 'grip' }, { t: end, f: 'soft' },
  ];
  /**
   * The left hand answers the wheel on the other side: a circle against it, fingers a little behind one another, and it is
   * gathered in a moment after the steel has stopped. way = 1 clockwise on the screen.
   */
  const wheel = ({ way, rounds = 1, r = 0.03, t0 = 0.02, t1, end, from = 100, at = [-0.202, -0.158, -0.39], turn = 1, f = ['ready', 'release', 0.75] }) => {
    const keys = [{ t: 0, p: [-0.18, -0.18, -0.408], d: [23, 26, 62], f: 'ready' }], n = Math.round(rounds * 7);
    for (let i = 1; i <= n; i++) {
      const u = i / n, a = (from - way * 360 * rounds * u) * RAD, k = smooth(Math.min(1, u * 2.2)) * (1 - 0.35 * u), c = Math.cos(a), h = Math.sin(a);
      keys.push({ t: t0 + (t1 - t0) * u, p: [at[0] + r * c * (0.45 + 0.55 * k), at[1] + r * 0.8 * h, at[2] + 0.014 * c], d: [12 + 13 * c, 30 + 12 * h, 66 + turn * (18 * c - 10 * h)], f: i % 2 ? f : ['ready', 'open', 0.5] });
    }
    keys.push({ t: t1 + 0.055, p: [-0.172, -0.168, -0.418], d: [30, 34, 54], f: ['ready', 'clench', 0.3], k: 0.4 }, { t: t1 + 0.13, p: [-0.181, -0.184, -0.408], d: [22, 22, 63], f: ['ready', 'open', 0.3] }, { t: end, ...REST_L });
    return keys;
  };

  const wrist = {
    name: 'wrist', flourish: true, order: 1, dur: 0.68, out: [0.6, 0.82], in: HOME, lag: 0.012, beats: [[0.03, 'gather'], [0.17, 'whirl'], [0.42, 'stop'], [0.52, 'settle']],
    cam: { roll: [[0, 0], [0.12, -0.12], [0.38, 0.3], [0.46, 0.2], [0.55, -0.05], [0.68, 0]], yaw: [[0, 0], [0.3, -0.08], [0.6, 0]] },
    ...roll({
      axis: [25, 17], t0: 0.03, t1: 0.42, end: 0.68,
      turn: [[0, 0, 0.55], [0.17, 0.4], [0.42, 2]],
      open: [[0, 1], [0.35, 0.62], [0.7, 0.5], [1.5, 0.48], [1.82, 0.62], [2, 1]],
      hand: { x: [[0, 0], [0.2, -0.022], [0.42, -0.004], [0.52, 0]], y: [[0, 0.003], [0.18, 0.004], [0.42, 0.004], [0.5, 0]], z: [[0, 0], [0.2, -0.05], [0.42, -0.006], [0.5, 0]] },
    }),
    L: wheel({ way: -1, t1: 0.42, end: 0.68 }),
  };

  /** The other way round: the point drops out to the right, turns on its heel and comes back against the clock. */
  const wrist_b = {
    name: 'wrist_b', family: 'wrist', flourish: true, hidden: true, dur: 0.7, out: [0.62, 0.84], in: HOME, lag: 0.012, beats: [[0.03, 'gather'], [0.17, 'whirl'], [0.43, 'stop'], [0.53, 'settle']],
    cam: { roll: [[0, 0], [0.14, 0.14], [0.39, -0.28], [0.47, -0.2], [0.56, 0.05], [0.7, 0]] },
    ...roll({
      axis: [25, 16], t0: 0.03, t1: 0.43, end: 0.7, share: 0.6,
      turn: [[0, 0, 0.3], [0.14, 0.35, 0.5], [0.175, 0.36, 0.4], [0.43, -1]],
      openT: [[0, 1], [0.13, 0.6], [0.2, 0.46], [0.36, 0.56], [0.43, 1], [0.44, 1, 0]],
      hand: { x: [[0, 0], [0.16, -0.004], [0.3, -0.026], [0.43, -0.004], [0.52, 0]], y: [[0, 0.003], [0.15, -0.012], [0.3, 0.02], [0.43, 0.004], [0.52, 0]], z: [[0, 0], [0.2, -0.04], [0.43, -0.006], [0.51, 0]] },
    }),
    L: wheel({ way: 1, t1: 0.43, end: 0.7, from: 60, turn: -1, at: [-0.198, -0.162, -0.394] }),
  };
  /** Quicker and tighter, with the arm further out: the cone closes like a screw and flings open at the end. */
  const wrist_c = {
    name: 'wrist_c', family: 'wrist', flourish: true, hidden: true, dur: 0.62, out: [0.54, 0.76], in: HOME, lag: 0.012, beats: [[0.02, 'gather'], [0.13, 'whirl'], [0.36, 'stop'], [0.46, 'settle']],
    cam: { roll: [[0, 0], [0.1, -0.14], [0.32, 0.34], [0.4, 0.22], [0.49, -0.06], [0.62, 0]] },
    ...roll({
      axis: [22.5, 17], t0: 0.03, t1: 0.36, end: 0.62, share: 0.5, lead: 0.09, over: 40,
      turn: [[0, 0, 0.4], [0.13, 0.36], [0.36, 2]],
      open: [[0, 1], [0.35, 0.7], [0.8, 0.56], [1.55, 0.42], [1.84, 0.58], [2, 1]],
      hand: { x: [[0, 0], [0.14, -0.03], [0.36, -0.006], [0.46, 0]], y: [[0, 0.004], [0.16, 0.028], [0.36, 0.006], [0.45, 0]], z: [[0, 0], [0.15, -0.085], [0.32, -0.05], [0.4, -0.004], [0.46, 0]] },
    }),
    L: wheel({ way: -1, rounds: 1.4, r: 0.026, t1: 0.36, end: 0.62, at: [-0.212, -0.16, -0.38], from: 130 }),
  };

  // ------------------------------------------------------------------ 2. a circle of light
  /**
   * The arm goes half out and the point writes one small circle above and beside the line of sight, faster and faster until
   * it closes; there it darts into the middle of what it has drawn, springs back and is home first, the left hand after it.
   * Hand and fingers share the round: the fist describes the smaller part, the grip rolls the rest over the thumb.
   * ring = { at: [az, el], r, from (degrees, 0 = right, 90 = up), way (1 = clockwise), rounds, t0, t1 }; rush 0 = even, 1 = from nothing.
   */
  function write({ ring, hand, roll, share = 0.5, end, rush = 0.7, grow = 0 }) {
    const { at, r, from, way, rounds, t0, t1 } = ring, hx = curve(hand.x), hy = curve(hand.y), hz = curve(hand.z), ro = curve(roll);
    const place = (t) => [hx(t), hy(t), hz(t)], REACH = lib.BLADE.gripToTip, home = seen(GUARD.R.p, G, REACH);
    const pen = (t) => { const u = clamp((t - t0) / (t1 - t0), 0, 1), a = (from - way * 360 * rounds * ((1 - rush) * u + rush * u ** 2.2)) * RAD, q = r * (1 - grow + grow * u); return [at[0] + q * Math.cos(a), at[1] + q * Math.sin(a)]; };
    const pts = [[0, home[0] + 0.4, home[1] + 0.4]];
    for (let t = t0; t < t1 - 1e-6; t += 2 / 120) pts.push([t, ...pen(t)]);
    const shut = pen(t1), a1 = Math.atan2(shut[1] - at[1], shut[0] - at[0]);
    pts.push([t1, ...shut, 0.8], [t1 + 0.042, at[0] - 0.9 * Math.cos(a1), at[1] - 0.9 * Math.sin(a1), 0.2], [t1 + 0.075, at[0] + 2.6 * Math.cos(a1), at[1] + 2.6 * Math.sin(a1) - 0.4, 0.6]);
    pts.push([t1 + 0.2, home[0] - 1.5, home[1] - 3.4, 0], [t1 + 0.275, home[0] + 0.2, home[1] + 0.7, 0], [end, ...home, 0]);
    const az = curve(pts.map((p) => [p[0], p[1], p[3]])), el = curve(pts.map((p) => [p[0], p[2], p[3]]));
    const mine = (t) => smooth((t - t0 + 0.05) / 0.08) * smooth((t1 + 0.07 - t) / 0.08);
    const steel = (t) => pointing(place(t), az(t), el(t), ro(t), REACH);
    const fist = (t) => { const b = mine(t) * (1 - share); return pointing(place(t), az(t) + (at[0] - az(t)) * b, el(t) + (at[1] - el(t)) * b, ro(t), REACH); };
    const F = dense(Math.max(0, t0 - 0.05), t1 + 0.08, (t) => {
      const d = V(0, 0, 0.06).applyQuaternion(fist(t).invert().multiply(steel(t))), o = clamp((Math.max(0, d.y) + Math.max(0, -d.x)) / 0.009, 0, 1), b = mine(t);
      return { f: fingers([0.1 * b, 0.12 * b + 0.2 * o, 0.3 * b + 0.45 * o, 0.42 * b + 0.5 * o, 0.12 * b + 0.2 * o], 'open', 'gripLoose') };
    }, 2);
    return {
      R: dense(0, end, (t) => ({ p: place(t), q: fist(t) })), S: dense(0, end, (t) => inHand(fist(t).invert().multiply(steel(t)))),
      F: [{ t: 0, f: 'soft' }, ...F.slice(1), ...seat(t1 + 0.16, end)],
    };
  }
  /** Where the hand goes while the point writes: half out, a short jab as the figure closes, and home. */
  const reach = (t1, end, x, y, z) => ({
    x: [[0, 0.162], [0.12, x], [t1, x - 0.004], [t1 + 0.09, x + 0.008], [t1 + 0.24, 0.163], [end, 0.164]], y: [[0, -0.17], [0.12, y], [t1, y + 0.004], [t1 + 0.09, y - 0.006], [t1 + 0.21, -0.177], [end, -0.172]],
    z: [[0, -0.412], [0.13, z], [t1, z - 0.012], [t1 + 0.042, z - 0.046, 0.2], [t1 + 0.1, z - 0.002], [t1 + 0.23, -0.398], [end, -0.404]],
  });
  /** Hand of a conductor: index and middle finger together and a little bent, the last two folded under the thumb. */
  const LEAD = { f: [[0.1, 0.32, 0.16, -0.03], [0.16, 0.34, 0.17, 0.03], [1.22, 1.44, 0.74, 0], [1.34, 1.42, 0.72, -0.02]], t: [0.5, -0.2, 0.25, 0.4, 0.45], c: 0.22 };
  const LED = { f: [[-0.05, 0.12, 0.05, -0.03], [0.0, 0.14, 0.06, 0.03], [1.1, 1.36, 0.7, 0], [1.24, 1.36, 0.7, -0.02]], t: [0.46, -0.2, 0.25, 0.36, 0.4], c: 0.2 };
  /** The left hand beside the figure: `path` while it is written, then two fingers are laid toward it, and home a moment after the steel. */
  const conduct = (t1, end, path, back = 100) => [
    { t: 0, p: [-0.176, -0.176, -0.412], d: [25, 28, 60], f: 'ready' }, ...path,
    { t: t1 + 0.05, p: [-0.116, -0.124, -0.478], d: [34, 26, back + 6], f: LED, k: 0.25 },
    { t: t1 + 0.11, p: [-0.128, -0.134, -0.462], d: [30, 34, back], f: LEAD, k: 0.5 },
    { t: t1 + 0.18, p: [-0.136, -0.142, -0.45], d: [27, 34, back - 8], f: LEAD, k: 0.8 },
    { t: t1 + 0.3, p: [-0.176, -0.186, -0.406], d: [22, 20, 66], f: ['ready', 'open', 0.4] }, { t: end, ...REST_L },
  ];
  /** A small round of the two fingers, way as in `write`. */
  const beatRound = (t0, t1, way, r, back) => [0, 1, 2, 3, 4, 5].map((i) => { const a = (150 - way * 72 * i) * RAD, c = Math.cos(a), h = Math.sin(a); return { t: t0 + ((t1 - t0) * i) / 5, p: [-0.146 + r * c, -0.13 + r * h, -0.436 + 0.012 * c], d: [16 + 9 * c, 44 + 12 * h, back + 6 * c], f: LEAD }; });

  const circle = {
    name: 'circle', flourish: true, order: 2, dur: 0.78, out: [0.7, 0.92], in: HOME, lag: 0.01,
    rounds: 1.06, beats: [[0.12, 'write'], [0.36, 'close'], [0.42, 'answer'], [0.66, 'settle']],
    cam: { yaw: [[0, 0], [0.2, -0.1], [0.38, 0.1], [0.55, 0]], roll: [[0, 0], [0.3, 0.12], [0.4, -0.06], [0.6, 0]] },
    ...write({ ring: { at: [17, 12.5], r: 9.4, from: 118, way: 1, rounds: 1.06, t0: 0.1, t1: 0.36 }, hand: reach(0.36, 0.78, 0.13, -0.127, -0.55), roll: [[0, 54], [0.16, 44], [0.36, 40], [0.6, 54], [0.78, 54]], end: 0.78 }),
    L: conduct(0.36, 0.78, beatRound(0.1, 0.35, 1, 0.022, 100)),
  };

  /** Against the clock, entered from the left, the arm a little further out; the left palm turns up and goes the other way. */
  const circle_b = {
    name: 'circle_b', family: 'circle', flourish: true, hidden: true, dur: 0.76, out: [0.68, 0.9], in: HOME, lag: 0.01,
    rounds: 1.06, beats: [[0.1, 'write'], [0.34, 'close'], [0.4, 'answer'], [0.64, 'settle']],
    cam: { yaw: [[0, 0], [0.18, 0.1], [0.36, -0.1], [0.55, 0]], roll: [[0, 0], [0.28, -0.12], [0.38, 0.06], [0.6, 0]] },
    ...write({ ring: { at: [18, 13], r: 9, from: 150, way: -1, rounds: 1.06, t0: 0.09, t1: 0.34 }, hand: reach(0.34, 0.76, 0.136, -0.128, -0.575), roll: [[0, 54], [0.16, 46], [0.34, 46], [0.58, 54], [0.76, 54]], end: 0.76 }),
    L: conduct(0.34, 0.76, beatRound(0.1, 0.33, 1, 0.022, 188), 170),
  };
  /** Two rounds, the second wider than the first: a small coil of light, and two flicks of the left hand, one for each. */
  const circle_c = {
    name: 'circle_c', family: 'circle', flourish: true, hidden: true, dur: 0.84, out: [0.76, 0.98], in: HOME, lag: 0.01,
    rounds: 2.04, beats: [[0.11, 'write'], [0.43, 'close'], [0.49, 'answer'], [0.74, 'settle']],
    cam: { yaw: [[0, 0], [0.14, -0.08], [0.26, 0.05], [0.4, -0.1], [0.5, 0.06], [0.65, 0]] },
    ...write({ ring: { at: [17.5, 13], r: 9.6, from: 120, way: 1, rounds: 2.04, t0: 0.1, t1: 0.43 }, hand: reach(0.43, 0.84, 0.128, -0.124, -0.545), roll: [[0, 54], [0.16, 42], [0.43, 40], [0.68, 54], [0.84, 54]], end: 0.84, rush: 0.5, grow: 0.62, share: 0.42 }),
    L: conduct(0.43, 0.84, [
      { t: 0.1, p: [-0.158, -0.13, -0.42], d: [10, 58, 96], f: LEAD, k: 0.4 }, { t: 0.18, p: [-0.128, -0.142, -0.466], d: [26, 26, 102], f: LED, k: 0.3 }, { t: 0.25, p: [-0.146, -0.13, -0.436], d: [16, 46, 98], f: LEAD },
      { t: 0.31, p: [-0.166, -0.118, -0.414], d: [6, 64, 94], f: LEAD, k: 0.4 },
    ]),
  };

  // ------------------------------------------------------------------ 3. reversed grip
  /**
   * The steel hardly turns in the air, the hand does: it opens little finger first, the hilt rolls over palm and thumb
   * while the wrist comes up and round, and closes again on the other side of the guard. steel = attitude of the sword
   * as it is seen; u = how far the hilt has turned end for end in the hand; the hand follows from both.
   */
  function reversed({ steel, at, u, lift, runs, L, dur }) {
    const turn = curve(u), W = turning(steel), px = curve(at.x), py = curve(at.y), pz = curve(at.z), rel = (t) => reversal(turn(t), lift);
    return { dur, out: [dur - 0.12, dur + 0.12], in: HOME, F: along(rel, ...runs, dur), L, lag: 0,
      R: dense(0, dur, (t) => ({ p: [px(t), py(t), pz(t)], q: W(t).multiply(rel(t).q.invert()) })), S: dense(0, dur, rel) };
  }
  /**
   * Fingers of the passages out [a, b] and back [c, d]. Thumb and at least one finger tip never leave the hilt (hold.js):
   * the little finger is pushed open first, the others follow as the hilt comes over them, each closes behind it.
   */
  const HALF = { f: [[0.42, 0.72, 0.42, 0.08], [0.46, 0.8, 0.46, 0], [0.5, 0.86, 0.48, -0.06], [0.52, 0.84, 0.46, -0.14]], t: [0.1, 0.08, 0.4, 0.22, 0.18], c: 0.16 };
  const FAST = 26;                                           // rad/s a finger joint may move
  const along = (rel, [a, b], [c, d], end) => {
    const shut = fingers([0, 0, 0, 0, 0]), keys = [{ t: 0, f: 'soft' }], h = 1 / 120, seenAt = [], turn = (t) => 2 * Math.acos(Math.min(1, Math.abs(rel(t).q.w)));
    // on the way back the thumb goes over the hilt by the way it came, a little ahead of it: it would lose it on the other side
    const thumb = (a) => seenAt.reduce((best, k) => (Math.abs(k[0] - a) < Math.abs(best[0] - a) ? k : best), seenAt[0])[1];
    const pass = (p, q, back) => {
      let f = shut;
      for (let t = p - (back ? 6 : 2) * h, i = 0; t < q + 0.012; t += h, i++) {
        const end = smooth((t - (q - 0.045)) / 0.05) > 0.5;
        if (i) f = lib.hold.solve(rel(t), f, FAST * h, end ? shut : back ? { ...HALF, t: thumb(turn(t + 3 * h)) } : HALF, back && !end ? 0.6 : undefined);
        if (i && !back) seenAt.push([turn(t), f.t]);
        keys.push({ t, f });
      }
      keys.push({ t: q + 0.055, f: 'grip' });
    };
    pass(a, b, false); pass(c, d, true);
    keys.push({ t: end, f: 'soft' });
    return keys;
  };
  /**
   * The left hand turns its palm over while the hilt runs round the other one, closes with the catch, breathes through the rest and
   * turns back, closing again. b = first catch, c = second release, d = second catch; at = where it waits, way = which way it turns over.
   */
  const counter = (b, c, d, end, at, way) => {
    const [x, y, z] = at, m = (b + c) / 2, R = way > 0 ? 150 : -8;
    return [
      { t: 0, p: [-0.18, -0.18, -0.408], d: [24, 26, 62], f: 'ready' },
      { t: b * 0.55, p: [x - 0.016, y + 0.024, z + 0.012], d: [4, 40, (62 + R) / 2], f: 'release' },
      { t: b, p: [x + 0.004, y + 0.008, z - 0.012], d: [18, 24, R], f: ['ready', 'open', 0.6] },
      { t: b + 0.045, p: [x + 0.012, y - 0.004, z - 0.02], d: [26, 18, R + 6 * way], f: ['ready', 'clench', 0.62], k: 0.3 },
      { t: m + 0.03, p: [x + 0.002, y + 0.007, z - 0.008], d: [20, 26, R - 4 * way], f: ['ready', 'clench', 0.3] },
      { t: c - 0.005, p: [x + 0.007, y - 0.004, z - 0.012], d: [22, 20, R], f: ['ready', 'open', 0.5] },
      { t: c + (d - c) * 0.6, p: [x - 0.012, y + 0.022, z + 0.01], d: [6, 38, (62 + R) / 2], f: ['release', 'open', 0.3] },
      { t: d + 0.045, p: [-0.176, -0.168, -0.416], d: [28, 26, 58], f: ['ready', 'clench', 0.55], k: 0.4 },
      { t: end, ...REST_L },
    ];
  };
  const BELOW = [0.283, -0.943, -0.146];
  const reverse = {
    name: 'reverse', flourish: true, order: 3, beats: [[0.045, 'release'], [0.2, 'catch'], [0.43, 'release'], [0.6, 'catch'], [0.7, 'settle']],
    ...reversed({
      dur: 0.76, lift: 0.023,
      u: [[0, 0, 0], [0.045, 0, 0], [0.125, 0.5], [0.2, 1, 0], [0.43, 1, 0], [0.51, 0.5], [0.59, 0, 0]],
      steel: [
        [0, swordAt([1, 38, 52])], [0.06, swordAt([6, 39, 50])], [0.125, swordDir([0.17, 0.05, -1], [0.93, 0.35, 0.1])], [0.2, heldReversed([-0.33, -0.6, -0.76], BELOW), 0.4], [0.232, heldReversed([-0.35, -0.5, -0.8], BELOW), 0],
        [0.33, heldReversed([-0.38, -0.55, -0.76], BELOW), 0.6], [0.41, heldReversed([-0.44, -0.53, -0.76], BELOW)], [0.51, swordDir([0.3, 0.05, -0.95], [0.9, 0.4, 0.2])], [0.6, swordAt([4, 41, 54])], [0.76, G],
      ],
      at: {
        x: [[0, 0.164], [0.2, 0.15], [0.33, 0.152], [0.41, 0.146], [0.6, 0.168], [0.76, 0.164]],
        y: [[0, -0.166], [0.06, -0.12], [0.18, -0.03], [0.23, -0.05], [0.33, -0.036], [0.41, -0.03], [0.6, -0.15], [0.67, -0.18], [0.76, -0.172]],
        z: [[0, -0.404], [0.12, -0.43], [0.23, -0.418], [0.41, -0.43], [0.76, -0.404]],
      },
      runs: [[0.045, 0.2], [0.43, 0.59]], L: counter(0.2, 0.43, 0.59, 0.76, [-0.19, -0.166, -0.404], 1),
    }),
    cam: { roll: [[0, 0], [0.12, 0.2], [0.3, 0.08], [0.41, 0.1], [0.52, -0.16], [0.72, 0]] },
  };
  /** The other rest: caught further right, the steel lies level across the lower screen like a bar; back sooner. */
  const ACROSS = [0.62, -0.78, 0.05];
  const reverse_b = {
    name: 'reverse_b', family: 'reverse', flourish: true, hidden: true, beats: [[0.045, 'release'], [0.19, 'catch'], [0.36, 'release'], [0.51, 'catch'], [0.62, 'settle']],
    ...reversed({
      dur: 0.68, lift: 0.023,
      u: [[0, 0, 0], [0.045, 0, 0], [0.12, 0.5], [0.19, 1, 0], [0.36, 1, 0], [0.435, 0.5], [0.51, 0, 0]],
      steel: [
        [0, swordAt([2, 38, 52])], [0.06, swordAt([10, 37, 48])], [0.12, swordDir([0.3, -0.1, -0.95], [0.9, 0.4, 0.24])], [0.19, heldReversed([-0.66, -0.36, -0.68], ACROSS), 0.4], [0.222, heldReversed([-0.72, -0.21, -0.68], ACROSS), 0],
        [0.29, heldReversed([-0.71, -0.27, -0.67], ACROSS), 0.6], [0.35, heldReversed([-0.67, -0.31, -0.69], ACROSS)], [0.435, swordDir([0.2, -0.12, -0.97], [0.9, 0.42, 0.13])], [0.52, swordAt([5, 43, 54])], [0.68, G],
      ],
      at: {
        x: [[0, 0.164], [0.19, 0.2], [0.29, 0.196], [0.35, 0.192], [0.52, 0.17], [0.68, 0.164]],
        y: [[0, -0.166], [0.06, -0.13], [0.175, -0.088], [0.22, -0.11], [0.29, -0.1], [0.35, -0.094], [0.52, -0.148], [0.59, -0.18], [0.68, -0.172]],
        z: [[0, -0.404], [0.12, -0.43], [0.22, -0.42], [0.35, -0.43], [0.68, -0.404]],
      },
      runs: [[0.045, 0.19], [0.36, 0.51]], L: counter(0.19, 0.36, 0.51, 0.68, [-0.186, -0.17, -0.41], -1),
    }),
    cam: { roll: [[0, 0], [0.12, -0.2], [0.27, -0.08], [0.35, -0.1], [0.45, 0.16], [0.64, 0]] },
  };

  // ------------------------------------------------------------------ 4. the end of the fight
  /** Direction of a blade held at p whose point is seen at pixel [x, y] of a 1280 x 720 picture. */
  const toPixel = (p, x, y) => {
    const a = (x - 640) / 677, b = (360 - y) / 677, n = a * a + b * b + 1, m = p[0] * a + p[1] * b - p[2], D = (m + Math.sqrt(m * m - n * (p[0] ** 2 + p[1] ** 2 + p[2] ** 2 - lib.BLADE.gripToTip ** 2))) / n;
    return [a * D - p[0], b * D - p[1], -D - p[2]];
  };
  /**
   * He has fallen. The blade is drawn back over the left and cracked out to the right: it stops dead and what was on it flies on (light and
   * stone dust, flourish-light.js). Then the guard rises before the breast and the blade stands beside the line of sight, the whole
   * of it in the picture, while the left hand is laid across the heart; one breath, and both go down, the left palm open.
   * After a victory the pose stays.
   */
  const UPRIGHT = [0.092, -0.196, -0.53];
  const up = (x, y, dx = 0, dy = 0, dz = 0) => { const p = [UPRIGHT[0] + dx, UPRIGHT[1] + dy, UPRIGHT[2] + dz]; return { p, dir: [toPixel(p, x, y), [1, -0.03, 0.14]] }; };
  /** The laid-on hand: 0 = the finger is still straight, 1 = it lies. */
  const fold = (k) => ({ f: k.map((v, i) => [0.06 + (0.3 + 0.05 * i) * v, 0.1 + (0.34 + 0.05 * i) * v, 0.05 + 0.2 * v, 0.06 - 0.045 * i]), t: [0.06, -0.1, 0.1, 0.16, 0.12], c: 0.08 });
  const salute = {
    name: 'salute', dur: 1.7, out: [1.62, 2.1], stay: 'won', in: { t: 0.12, snap: 0.25, flow: 0.5 }, lag: 0.02,
    mod(o, t) { const w = smooth((t - 1.55) / 0.6), b = Math.sin((t - 1.55) * 1.9); o.x[CH.Rp + 1] += 0.0035 * w * b; o.x[CH.Lp + 1] += 0.0045 * w * Math.sin((t - 1.8) * 1.9); o.x[CH.Rp + 2] += 0.002 * w * b; },
    beats: [[0.13, 'whirl'], [0.232, 'shed'], [0.44, 'raise'], [0.78, 'salute'], [1.2, 'lower'], [1.5, 'settle']],
    cam: { pitch: [[0, 0], [0.42, 0], [0.8, -0.85], [1.0, -0.95], [1.2, -0.85], [1.55, 0]], roll: [[0, 0], [0.13, 0.1], [0.42, 0], [0.8, 0.1], [1.2, 0.1], [1.5, 0]] },
    // the whole way the flat of the blade faces the eye: it turns like a hand of a clock, edge first
    R: [
      { t: 0, p: [0.168, -0.17, -0.4], d: [-2, 36, 50], f: 'soft' },
      { t: 0.135, p: [0.158, -0.138, -0.372], d: [-24, 38, 42], f: 'whip', k: 0.3 },
      { t: 0.185, p: [0.162, -0.124, -0.42], dir: [[0.18, 0.56, -0.8], [0.93, -0.36, -0.04]], f: 'grip' },
      { t: 0.232, p: [0.176, -0.14, -0.45], dir: [[0.74, -0.06, -0.66], [-0.1, -0.99, -0.02]], f: 'grip', k: 0.6 },
      { t: 0.25, p: [0.178, -0.148, -0.446], dir: [[0.765, -0.16, -0.62], [-0.2, -0.97, 0]], f: 'grip', k: 0 },
      { t: 0.3, p: [0.176, -0.147, -0.436], dir: [[0.74, -0.1, -0.66], [-0.15, -0.98, 0]], f: 'grip', k: 0.5 },
      { t: 0.42, p: [0.18, -0.15, -0.428], dir: [[0.745, -0.11, -0.65], [-0.16, -0.98, 0]], f: ['grip', 'soft', 0.6] },
      { t: 0.56, p: [0.16, -0.178, -0.462], dir: [toPixel([0.16, -0.178, -0.462], 1050, 205), [0.6, -0.8, 0.03]], f: 'grip' },
      { t: 0.68, p: [0.114, -0.192, -0.51], dir: [toPixel([0.114, -0.192, -0.51], 838, 62), [0.94, -0.33, 0.1]], f: 'grip' },
      { t: 0.78, ...up(742, 36), f: 'grip', k: 0.3 },
      { t: 0.86, ...up(748, 31, 0.0, 0.003, 0.002), f: 'grip', k: 0.4 },
      { t: 1.0, ...up(746, 40, 0, 0.007, 0.006), f: 'grip', k: 0.6 },
      { t: 1.17, ...up(744, 34, 0, 0.001, 0), f: 'grip', k: 0.5 },
      { t: 1.32, p: [0.15, -0.166, -0.46], dir: [toPixel([0.15, -0.166, -0.46], 985, 140), [0.72, -0.68, 0.04]], f: 'grip' },
      { t: 1.41, p: [0.174, -0.156, -0.436], dir: [toPixel([0.174, -0.156, -0.436], 1150, 345), [0.28, -0.96, 0.04]], f: 'grip' },
      { t: 1.5, p: [0.188, -0.152, -0.418], dir: [toPixel([0.188, -0.152, -0.418], 1190, 582), [-0.26, -0.96, 0.04]], f: ['grip', 'soft', 0.5], k: 0.4 },
      { t: 1.7, p: [0.188, -0.158, -0.41], dir: [toPixel([0.188, -0.158, -0.41], 1180, 612), [-0.28, -0.95, 0.05]], f: 'soft' },
    ],
    L: [
      { t: 0, p: [-0.18, -0.184, -0.408], d: [24, 22, 60], f: 'ready' },
      { t: 0.16, p: [-0.16, -0.17, -0.42], d: [34, 28, 48], f: ['ready', 'clench', 0.3] },
      { t: 0.27, p: [-0.24, -0.172, -0.37], d: [-8, 30, 64], f: 'release' },
      { t: 0.44, p: [-0.216, -0.17, -0.39], d: [14, 34, 62], f: ['release', 'ready', 0.5] },
      { t: 0.6, p: [-0.206, -0.148, -0.42], d: [34, 34, 74], f: 'open' },
      { t: 0.76, p: [-0.176, -0.142, -0.42], d: [60, 14, 84], f: ['open', 'flat', 0.5] },
      // on the heart: the palm to himself, and the fingers lie down one after the other, from the index on
      { t: 0.86, p: [-0.17, -0.146, -0.412], d: [66, 10, 86], f: fold([1, 0.45, 0.1, 0]) },
      { t: 0.95, p: [-0.171, -0.148, -0.411], d: [67, 9, 86], f: fold([1, 1, 0.6, 0.2]) },
      { t: 1.05, p: [-0.172, -0.144, -0.412], d: [66, 10, 85], f: fold([0.8, 1, 1, 0.9]) },
      { t: 1.18, p: [-0.174, -0.146, -0.414], d: [62, 12, 84], f: fold([0.5, 0.7, 0.9, 1]) },
      { t: 1.32, p: [-0.196, -0.15, -0.43], d: [30, 28, 80], f: 'open' },
      { t: 1.48, p: [-0.202, -0.158, -0.424], d: [8, 22, 150], f: 'flat' },
      { t: 1.7, p: [-0.2, -0.166, -0.418], d: [4, 18, 154], f: ['flat', 'open', 0.5] },
    ],
  };

  // ------------------------------------------------------------------ what grows out of an attack by itself (links.js)
  // Three figures that cannot be taken for one another: a tall wheel in front of the body, a flat sweep of the whole arm out to
  // the side, a hard shake off the blade. Written with `to` (where the outer third of the blade is seen); each sets off where and as
  // fast as its attack lets go, and the point runs a little past the guard before it stays.
  const REST = seen(GUARD.R.p, G, lib.outer), rest = (da, de, droll, dp = [0, 0, 0]) => ({ p: GUARD.R.p.map((v, i) => v + dp[i]), to: [REST[0] + da, REST[1] + de, GUARD.R.d[2] + droll] });
  const LOOSE = (t) => ({ t, f: fingers([0.04, 0.14, 0.34, 0.5, 0.05], 'open', 'gripLoose') });
  const link = (name, after, t1, beats, R, L, cam, more = {}) => ({
    name, flourish: true, hidden: true, link: after, dur: t1 + 0.13, out: [t1 + 0.07, t1 + 0.27], in: { t: 0.1, snap: 0.1, flow: 1, carry: 1 }, lag: 0.012, beats, cam, L, ...more,
    R: [...R, { t: t1, ...rest(-0.6, -3.6, 3, [0.001, -0.006, 0.004]), k: 0 }, { t: t1 + 0.075, ...rest(0.2, 0.8, -1), k: 0 }, { t: t1 + 0.13, ...rest(0, 0, 0) }],
    F: more.F || [{ t: 0, f: 'soft' }, LOOSE(t1 * 0.4), LOOSE(t1 * 0.75), ...seat(t1 + 0.01, t1 + 0.13)],
  });
  /** The left hand swings out against it and comes home behind it. */
  const against = (t1, [x, y], turn) => [
    { t: 0, p: [-0.216, -0.184, -0.382], d: [2, 28, 66], f: ['ready', 'balance', 0.6] },
    { t: t1 * 0.35, p: [-0.216 + x, -0.176 + y, -0.386], d: [4 + turn * 14, 36, 66 + turn * 16], f: 'release' },
    { t: t1 * 0.75, p: [-0.2 - x * 0.4, -0.164 - y * 0.5, -0.404], d: [20 - turn * 6, 34, 60 - turn * 10], f: ['ready', 'release', 0.6] },
    { t: t1 + 0.05, p: [-0.172, -0.172, -0.416], d: [30, 32, 56], f: ['ready', 'clench', 0.25], k: 0.5 },
    { t: t1 + 0.13, ...REST_L },
  ];
  const links = [
    // out of the thrust: drawn back, the point drops, runs up in front of the shoulder and over the top: a standing wheel
    link('roll', ['thrust'], 0.32, [[0.04, 'whirl'], [0.32, 'settle']], [
      { t: 0, p: [0.12, -0.153, -0.55], to: [11.5, -6.5, 16] },
      { t: 0.04, p: [0.146, -0.16, -0.485], to: [19.5, -10.5, 28] },
      { t: 0.076, p: [0.16, -0.16, -0.446], to: [21.5, -21, 48] },
      { t: 0.11, p: [0.15, -0.152, -0.45], to: [11.5, -20, 72] },
      { t: 0.154, p: [0.14, -0.142, -0.46], to: [8.5, 0, 86] },
      { t: 0.2, p: [0.146, -0.14, -0.452], to: [9, 19, 78] },
      { t: 0.24, p: [0.156, -0.148, -0.43], to: [10, 27, 66] },
      { t: 0.28, p: [0.162, -0.162, -0.412], to: [5.5, 21, 58] },
    ], against(0.32, [-0.018, 0.026], 1), { pitch: [[0, 0], [0.096, -0.14], [0.24, 0.13], [0.336, 0]] }),
    // the same wheel run backwards: up on the outside, down on the inside
    link('roll_b', ['thrust'], 0.32, [[0.038, 'whirl'], [0.32, 'settle']], [
      { t: 0, p: [0.12, -0.153, -0.55], to: [11.5, -6.5, 16] },
      { t: 0.034, p: [0.146, -0.157, -0.488], to: [19, -6, 20] },
      { t: 0.072, p: [0.16, -0.146, -0.452], to: [23, 8, 28] },
      { t: 0.11, p: [0.158, -0.138, -0.45], to: [18, 24, 42] },
      { t: 0.149, p: [0.15, -0.14, -0.45], to: [11, 25, 58] },
      { t: 0.187, p: [0.146, -0.15, -0.452], to: [8, 8, 72] },
      { t: 0.225, p: [0.152, -0.158, -0.44], to: [9.5, -9, 70] },
      { t: 0.259, p: [0.16, -0.16, -0.424], to: [11.5, -5, 58] },
      { t: 0.29, p: [0.164, -0.166, -0.41], to: [6.5, 8, 53] },
    ], against(0.32, [-0.014, -0.02], -1), { pitch: [[0, 0], [0.107, 0.13], [0.229, -0.13], [0.335, 0]] }),
    // out of the lance: the whole arm swings the hot ring out to the side, level, and brings it back low
    link('arc', ['lance_fire'], 0.32, [[0.036, 'whirl'], [0.32, 'settle']], [
      { t: 0, p: [0.098, -0.134, -0.36], to: [2.5, 13.5, 38] },
      { t: 0.04, p: [0.146, -0.15, -0.412], to: [13.5, 12.5, 33] },
      { t: 0.08, p: [0.178, -0.146, -0.438], to: [29, 9, 22] },
      { t: 0.116, p: [0.198, -0.15, -0.426], to: [38.5, 4.5, 15] },
      { t: 0.149, p: [0.204, -0.158, -0.418], to: [42, -1.5, 18], k: 0.7 },
      { t: 0.185, p: [0.198, -0.164, -0.424], to: [36, -5, 30] },
      { t: 0.233, p: [0.18, -0.166, -0.414], to: [20, 0, 46] },
      { t: 0.28, p: [0.166, -0.168, -0.408], to: [4.5, 9.5, 55] },
    ], against(0.32, [-0.03, 0.004], 1), { yaw: [[0, 0], [0.116, -0.14], [0.262, 0.1], [0.349, 0]], roll: [[0, 0], [0.131, -0.1], [0.32, 0]] }),
    // the other plane: out low, home over the top of the shoulder
    link('arc_b', ['lance_fire'], 0.31, [[0.037, 'whirl'], [0.31, 'settle']], [
      { t: 0, p: [0.098, -0.134, -0.36], to: [2.5, 12.5, 40] },
      { t: 0.037, p: [0.142, -0.158, -0.41], to: [11.5, 3.5, 46] },
      { t: 0.077, p: [0.172, -0.162, -0.432], to: [28, -5, 44] },
      { t: 0.114, p: [0.196, -0.158, -0.436], to: [39.5, -3, 36] },
      { t: 0.148, p: [0.202, -0.148, -0.428], to: [43, 3.5, 28], k: 0.7 },
      { t: 0.185, p: [0.194, -0.144, -0.422], to: [36, 11, 28] },
      { t: 0.229, p: [0.178, -0.152, -0.414], to: [20, 17, 40] },
      { t: 0.273, p: [0.166, -0.164, -0.408], to: [4, 17, 51] },
    ], against(0.31, [-0.026, -0.018], -1), { yaw: [[0, 0], [0.111, -0.14], [0.251, 0.1], [0.34, 0]], roll: [[0, 0], [0.133, 0.1], [0.31, 0]] }),
    // after the perfect parry the guard is turned up, the blade stands, and the blow is shaken out of it, down and away
    link('snap', ['parry_hit'], 0.31, [[0.086, 'flick'], [0.142, 'shake'], [0.31, 'settle']], [
      { t: 0, p: [0.186, -0.146, -0.414], to: [13, 19, 48] },
      { t: 0.039, p: [0.18, -0.134, -0.41], to: [15.5, 22, 66] },
      { t: 0.073, p: [0.176, -0.132, -0.408], to: [17.5, 22.5, 73], k: 0.4 },
      { t: 0.108, p: [0.182, -0.142, -0.424], to: [28, 9, 44] },
      { t: 0.131, p: [0.19, -0.156, -0.432], to: [37.5, -8.5, 26], k: 0.5 },
      { t: 0.146, p: [0.19, -0.158, -0.43], to: [38, -11, 26], k: 0 },
      { t: 0.172, p: [0.188, -0.156, -0.426], to: [35, -7, 28], k: 0.5 },
      { t: 0.233, p: [0.176, -0.162, -0.414], to: [20, 1.5, 44] },
      { t: 0.276, p: [0.167, -0.168, -0.407], to: [6, 9.5, 53] },
    ], against(0.31, [-0.02, -0.03], 1), { roll: [[0, 0], [0.077, -0.14], [0.146, 0.3], [0.258, 0]] }, { F: [{ t: 0, f: 'whip' }, { t: 0.069, f: fingers([0.1, 0.36, 0.6, 0.78, 0.08], 'open', 'gripLoose') }, { t: 0.121, f: 'grip' }, { t: 0.172, f: 'grip' }, LOOSE(0.25), ...seat(0.320, 0.440)] }),
    // the short one: shaken upward and out
    link('snap_b', ['parry_hit'], 0.29, [[0.068, 'flick'], [0.124, 'shake'], [0.29, 'settle']], [
      { t: 0, p: [0.186, -0.146, -0.414], to: [14, 13, 46] },
      { t: 0.034, p: [0.18, -0.158, -0.402], to: [19, 0, 56] },
      { t: 0.064, p: [0.178, -0.162, -0.398], to: [19.5, -7, 62], k: 0.4 },
      { t: 0.094, p: [0.182, -0.146, -0.424], to: [27, 9, 38] },
      { t: 0.117, p: [0.186, -0.132, -0.434], to: [34, 20, 20], k: 0.5 },
      { t: 0.131, p: [0.186, -0.13, -0.432], to: [34.5, 22.5, 18], k: 0 },
      { t: 0.158, p: [0.182, -0.136, -0.426], to: [31.5, 20, 24], k: 0.5 },
      { t: 0.213, p: [0.172, -0.156, -0.412], to: [17, 17.5, 42] },
      { t: 0.256, p: [0.166, -0.167, -0.406], to: [5, 17, 52] },
    ], against(0.29, [-0.02, 0.026], -1), { roll: [[0, 0], [0.068, 0.14], [0.128, -0.3], [0.239, 0]] }, { F: [{ t: 0, f: 'whip' }, { t: 0.06, f: fingers([0.1, 0.36, 0.6, 0.78, 0.08], 'open', 'gripLoose') }, { t: 0.107, f: 'grip' }, { t: 0.154, f: 'grip' }, LOOSE(0.23), ...seat(0.300, 0.420)] }),
  ];

  return [wrist, wrist_b, wrist_c, circle, circle_b, circle_c, reverse, reverse_b, salute, ...links];
}
