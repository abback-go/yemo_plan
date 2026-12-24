// OWNER: duel/motion. The four flourishes of stage 1 and what grows out of an attack by itself. Format: ../clip.js,
// tools: ./flourish-kit.js, automatic links: ../links.js, reasons: ../NOTES.md.
import { V, RAD, clamp, smooth, swordAt } from '../math.js';
import { CH } from '../clip.js';
import { GUARD } from '../poses.js';
import { PINCH, seen, pointing, swell, curve, dense, fingersOf, inHand, reversal, aim, cone, swordDir, turning, heldReversed } from './flourish-kit.js';

const G = swordAt(GUARD.R.d), HOME = { t: 0.08, snap: 0.45 };
const REST_L = { p: GUARD.L.p, d: GUARD.L.d, f: 'ready' };

export default function flourishes(lib) {
  const fingers = fingersOf(lib.resolve);

  // ------------------------------------------------------------------ 1. wrist roll
  /**
   * One gathering half turn, then one and a half fast rounds beside the hand, dead stop in the guard. The hand draws a
   * smaller cone and runs ahead of the steel; what is missing passes between thumb and index, the last fingers let the
   * pommel swing out of the palm and close on it again in every round.
   * turn = rounds from the guard, clockwise on the screen; open = how wide, by the turn (or openT, by the time).
   */
  function roll({ axis, turn, open, openT, hand, share = 0.55, lead = 0.07, t0, t1, end }) {
    const C = cone(aim(...axis), G), phi = curve(turn), byTurn = open && curve(open), byTime = openT && curve(openT), wide = (t) => (byTime ? byTime(t) : byTurn(phi(t))), hx = curve(hand.x), hy = curve(hand.y), hz = curve(hand.z);
    const busy = (t) => smooth((t - t0) / 0.12) * smooth((t1 + 0.02 - t) / 0.07);
    const steel = (t) => C.at(phi(t), wide(t));
    const fist = (t) => { const b = busy(t), way = Math.sign(phi(t + 0.004) - phi(t)) || 1, a = phi(t) + way * lead * b; return C.at(a, wide(t), 1 - (1 - share) * b); };
    const pommel = (r) => V(0, 0, 0.06).applyQuaternion(r);                 // +y out of the palm, -y against it, -x against the fingers
    const rel = (t) => { const q = fist(t).invert().multiply(steel(t)), { y } = pommel(q); return inHand(q, PINCH, y > 0 ? -0.1 * y : -1.1 * y); };   // the hilt gives way to the heel of the thumb
    const place = (t) => { const b = busy(t), a = phi(t) * 2 * Math.PI - 2.4; return [GUARD.R.p[0] + hx(t) - 0.014 * b * Math.sin(a), GUARD.R.p[1] + hy(t) - 0.012 * b * Math.cos(a), GUARD.R.p[2] + hz(t)]; };
    const F = dense(t0, t1 + 0.06, (t) => {
      const d = pommel(rel(t).q), o = clamp((Math.max(0, d.y) + Math.max(0, -d.x)) / 0.016, 0, 1), th = clamp((Math.max(0, -d.x) + 1.4 * Math.max(0, -d.y)) / 0.012, 0, 1), side = clamp(d.length() ? Math.hypot(d.x, d.y) / 0.02 : 0, 0, 1);
      return { f: fingers([0.1 * side + 0.2 * th, 0.15 * side + 0.35 * o, 0.2 * side + 0.6 * o, 0.25 * side + 0.7 * o, 0.1 * side + 0.8 * th], 'open', 'open') };
    }, 2);
    return { R: dense(0, end, (t) => ({ p: place(t), q: fist(t) })), S: dense(0, end, rel), F: [{ t: 0, f: 'soft' }, ...F.slice(1), { t: end, f: 'soft' }] };
  }

  const wrist = {
    name: 'wrist', flourish: true, order: 1, dur: 0.62, out: [0.5, 0.74], in: HOME, beats: [[0.03, 'gather'], [0.17, 'whirl'], [0.42, 'stop'], [0.5, 'settle']],
    ...roll({
      axis: [25, 17], t0: 0.03, t1: 0.42, end: 0.62,
      turn: [[0, 0, 0.55], [0.17, 0.4], [0.42, 2, 1], [0.43, 2.0, 0], [0.56, 2, 0]],
      open: [[0, 1], [0.35, 0.62], [0.7, 0.5], [1.5, 0.48], [1.82, 0.62], [2, 1]],
      hand: { x: [[0, 0], [0.2, -0.022], [0.42, -0.008], [0.55, 0]], y: [[0, 0.003], [0.18, 0.004], [0.42, 0.012], [0.46, 0.002], [0.56, 0]], z: [[0, 0], [0.2, -0.05], [0.42, -0.02], [0.46, -0.006], [0.56, 0]] },
    }),
    L: [
      { t: 0, p: [-0.18, -0.18, -0.408], d: [23, 26, 62], f: 'ready' },
      { t: 0.18, p: [-0.206, -0.178, -0.392], d: [8, 30, 70], f: 'release' },
      { t: 0.41, p: [-0.2, -0.186, -0.396], d: [12, 24, 66], f: ['ready', 'release', 0.5] },
      { t: 0.46, p: [-0.176, -0.176, -0.414], d: [27, 30, 58], f: ['ready', 'clench', 0.18] },
      { t: 0.6, ...REST_L },
    ],
  };

  /** The other way round: the point drops out to the right, turns on its heel and comes back against the clock. */
  const wrist_b = {
    name: 'wrist_b', family: 'wrist', flourish: true, hidden: true, dur: 0.62, out: [0.5, 0.74], in: HOME, beats: [[0.03, 'gather'], [0.17, 'whirl'], [0.43, 'stop'], [0.5, 'settle']],
    ...roll({
      axis: [25, 16], t0: 0.03, t1: 0.43, end: 0.62, share: 0.6,
      turn: [[0, 0, 0.3], [0.14, 0.35, 0.5], [0.175, 0.36, 0.4], [0.43, -1, 1], [0.44, -1, 0], [0.56, -1, 0]],
      openT: [[0, 1], [0.13, 0.6], [0.2, 0.46], [0.36, 0.56], [0.43, 1], [0.44, 1, 0]],
      hand: { x: [[0, 0], [0.16, -0.004], [0.3, -0.026], [0.43, -0.006], [0.56, 0]], y: [[0, 0.003], [0.15, -0.012], [0.3, 0.02], [0.43, 0.006], [0.56, 0]], z: [[0, 0], [0.2, -0.04], [0.43, -0.012], [0.47, -0.004], [0.56, 0]] },
    }),
    L: [
      { t: 0, p: [-0.18, -0.18, -0.408], d: [23, 26, 62], f: 'ready' },
      { t: 0.16, p: [-0.168, -0.196, -0.4], d: [34, 16, 50], f: ['ready', 'clench', 0.35] },
      { t: 0.41, p: [-0.21, -0.176, -0.392], d: [6, 34, 70], f: 'release' },
      { t: 0.47, p: [-0.204, -0.186, -0.396], d: [10, 26, 68], f: ['ready', 'release', 0.5] },
      { t: 0.62, ...REST_L },
    ],
  };
  /** Quicker and tighter, with the arm further out: the cone closes like a screw and flings open at the end. */
  const wrist_c = {
    name: 'wrist_c', family: 'wrist', flourish: true, hidden: true, dur: 0.56, out: [0.44, 0.68], in: HOME, beats: [[0.02, 'gather'], [0.13, 'whirl'], [0.36, 'stop'], [0.44, 'settle']],
    ...roll({
      axis: [22.5, 17], t0: 0.03, t1: 0.36, end: 0.56, share: 0.5, lead: 0.09,
      turn: [[0, 0, 0.4], [0.13, 0.36], [0.36, 2, 1.25], [0.37, 2, 0], [0.5, 2, 0]],
      open: [[0, 1], [0.35, 0.7], [0.8, 0.56], [1.55, 0.42], [1.84, 0.58], [2, 1]],
      hand: { x: [[0, 0], [0.14, -0.03], [0.36, -0.012], [0.5, 0]], y: [[0, 0.004], [0.16, 0.028], [0.36, 0.014], [0.41, 0], [0.5, 0]], z: [[0, 0], [0.15, -0.085], [0.32, -0.07], [0.38, -0.016], [0.5, 0]] },
    }),
    L: [
      { t: 0, p: [-0.18, -0.18, -0.408], d: [23, 26, 62], f: 'ready' },
      { t: 0.14, p: [-0.22, -0.184, -0.37], d: [-2, 30, 72], f: 'balance' },
      { t: 0.35, p: [-0.216, -0.188, -0.376], d: [2, 26, 70], f: ['balance', 'ready', 0.3] },
      { t: 0.43, p: [-0.184, -0.176, -0.408], d: [23, 31, 59], f: ['ready', 'clench', 0.22] },
      { t: 0.56, ...REST_L },
    ],
  };

  // ------------------------------------------------------------------ 2. a circle of light
  /**
   * The arm goes half out and the point writes one small circle above and beside the line of sight. Hand and fingers
   * share the round: the fist describes the smaller part, the grip rolls the rest over the thumb.
   * ring = { at: [az, el], r, from (degrees, 0 = right, 90 = up), way (1 = clockwise), rounds, t0, t1 }; after t1 the point stands still.
   */
  function write({ ring, hand, roll, share = 0.5, hold, end, k = 0.62, grow = 0 }) {
    const { at, r, from, way, rounds, t0, t1 } = ring, hx = curve(hand.x), hy = curve(hand.y), hz = curve(hand.z), ro = curve(roll);
    const place = (t) => [hx(t), hy(t), hz(t)], REACH = lib.BLADE.gripToTip, home = seen(GUARD.R.p, G, REACH);
    const pen = (t) => { const u = clamp((t - t0) / (t1 - t0), 0, 1), a = (from - way * 360 * rounds * swell(u, k)) * RAD, q = r * (1 - grow + grow * u); return [at[0] + q * Math.cos(a), at[1] + q * Math.sin(a)]; };
    const pts = [[0, home[0] + 0.4, home[1] + 0.4]];
    for (let t = t0; t < t1 - 1e-6; t += 2 / 120) pts.push([t, ...pen(t)]);
    pts.push([t1, ...pen(t1), 0.25], [hold, pen(t1)[0] - 0.25, pen(t1)[1] + 0.3, 0.3], [end - 0.06, home[0] - 0.3, home[1] - 0.4, 0.4], [end, ...home, 0]);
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
      F: [{ t: 0, f: 'soft' }, ...F.slice(1), { t: end, f: 'soft' }],
    };
  }
  const HALF_OUT = { x: [[0, 0.162], [0.16, 0.128], [0.42, 0.124], [0.54, 0.13], [0.76, 0.164]], y: [[0, -0.17], [0.16, -0.128], [0.42, -0.124], [0.54, -0.13], [0.7, -0.178], [0.76, -0.172]], z: [[0, -0.412], [0.17, -0.55], [0.42, -0.566], [0.46, -0.578], [0.54, -0.55], [0.76, -0.404]] };
  /** Two fingers of the left hand point along the line, and close the figure with a flick. */
  /** Index and middle finger a little apart, so that they count as two from behind (in arms/poses.js `guide` they lie closed). */
  const SEAL = { f: [[-0.02, 0.1, 0.05, 0.1], [0.05, 0.13, 0.06, -0.07], [1.3, 1.52, 0.78, 0], [1.4, 1.48, 0.76, -0.02]], t: [0.5, -0.24, 0.25, 0.33, 0.4], c: 0.22 };
  const answer = (t1, end) => [
    { t: 0, p: [-0.176, -0.176, -0.412], d: [25, 28, 60], f: 'ready' },
    { t: t1 - 0.14, p: [-0.146, -0.142, -0.43], d: [16, 44, 100], f: SEAL },
    { t: t1 + 0.02, p: [-0.142, -0.128, -0.432], d: [12, 56, 106], f: SEAL, k: 0.4 },
    { t: t1 + 0.07, p: [-0.118, -0.13, -0.486], d: [30, 28, 108], f: SEAL, k: 0.3 },
    { t: t1 + 0.16, p: [-0.124, -0.137, -0.472], d: [28, 32, 104], f: SEAL },
    { t: end, ...REST_L },
  ];
  const circle = {
    name: 'circle', flourish: true, order: 2, dur: 0.78, out: [0.66, 0.9], in: HOME,
    rounds: 1.06, beats: [[0.12, 'write'], [0.42, 'close'], [0.49, 'answer'], [0.76, 'settle']],
    ...write({ ring: { at: [15, 11.5], r: 7.8, from: 118, way: 1, rounds: 1.06, t0: 0.1, t1: 0.42 }, hand: HALF_OUT, roll: [[0, 54], [0.16, 44], [0.42, 40], [0.76, 54]], hold: 0.53, end: 0.78, k: 0.45 }),
    L: answer(0.42, 0.78),
  };

  /** Against the clock, entered from the left, the arm a little further out. */
  const circle_b = {
    name: 'circle_b', family: 'circle', flourish: true, hidden: true, dur: 0.74, out: [0.62, 0.86], in: HOME,
    rounds: 1.06, beats: [[0.1, 'write'], [0.39, 'close'], [0.46, 'answer'], [0.72, 'settle']],
    ...write({
      ring: { at: [16, 12], r: 7.4, from: 150, way: -1, rounds: 1.06, t0: 0.09, t1: 0.39 }, roll: [[0, 54], [0.16, 46], [0.39, 46], [0.72, 54]], hold: 0.5, end: 0.74, k: 0.5,
      hand: { x: [[0, 0.162], [0.16, 0.134], [0.39, 0.13], [0.5, 0.136], [0.72, 0.164]], y: [[0, -0.17], [0.16, -0.136], [0.39, -0.12], [0.5, -0.128], [0.66, -0.178], [0.72, -0.172]], z: [[0, -0.412], [0.17, -0.575], [0.39, -0.585], [0.43, -0.596], [0.5, -0.565], [0.72, -0.404]] },
    }),
    L: answer(0.39, 0.74),
  };
  /** Two rounds, the second wider than the first: a small coil of light. */
  const circle_c = {
    name: 'circle_c', family: 'circle', flourish: true, hidden: true, dur: 0.82, out: [0.7, 0.94], in: HOME,
    rounds: 2.04, beats: [[0.11, 'write'], [0.47, 'close'], [0.54, 'answer'], [0.8, 'settle']],
    ...write({
      ring: { at: [15.5, 12], r: 8.6, from: 120, way: 1, rounds: 2.04, t0: 0.1, t1: 0.47 }, roll: [[0, 54], [0.16, 42], [0.47, 40], [0.8, 54]], hold: 0.58, end: 0.82, k: 0.4, grow: 0.62, share: 0.42,
      hand: { x: [[0, 0.162], [0.16, 0.122], [0.47, 0.128], [0.58, 0.132], [0.8, 0.164]], y: [[0, -0.17], [0.16, -0.12], [0.47, -0.126], [0.58, -0.13], [0.74, -0.178], [0.8, -0.172]], z: [[0, -0.412], [0.17, -0.53], [0.47, -0.565], [0.51, -0.58], [0.58, -0.55], [0.8, -0.404]] },
    }),
    L: answer(0.47, 0.82),
  };

  // ------------------------------------------------------------------ 3. reversed grip
  /**
   * The steel hardly turns in the air, the hand does: it opens little finger first, the hilt rolls over palm and thumb
   * while the wrist comes up and round, and closes again on the other side of the guard. steel = attitude of the sword
   * as it is seen; u = how far the hilt has turned end for end in the hand; the hand follows from both.
   */
  function reversed({ steel, at, u, lift, F, L, dur }) {
    const turn = curve(u), W = turning(steel), px = curve(at.x), py = curve(at.y), pz = curve(at.z), rel = (t) => reversal(turn(t), lift);
    return { dur, out: [dur - 0.12, dur + 0.12], in: HOME, F, L,
      R: dense(0, dur, (t) => ({ p: [px(t), py(t), pz(t)], q: W(t).multiply(rel(t).q.invert()) })), S: dense(0, dur, rel) };
  }
  /**
   * Fingers of one passage: out [a, b] and back [c, d] are the times the hilt runs. The little finger lets go first and the
   * thumb last; on the other side they close from the index on, and the thumb comes over them. On the way back the thumb goes
   * first: the pommel passes where it lay.
   */
  const ASIDE = { f: [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], t: [-0.4, 0.05, 0.04, -0.06, -0.1], c: 0 };     // the thumb out of the pommel's way
  const regrip = ([a, b], [c, d], end) => {
    const to = (t, w) => ({ t, f: fingers(w, 'release', ASIDE) }), pass = (p, q, thumb) => [to(p - 0.004, [0.12, 0.45, 0.85, 1, thumb]), to(p + 0.035, [0.85, 1, 1, 1, 1]), to(q - 0.034, [1, 1, 1, 1, 1]), to(q - 0.004, [0.3, 0.36, 0.42, 0.5, 1]), to(q + 0.026, [0, 0, 0.04, 0.08, 0.4])];
    return [{ t: 0, f: 'soft' }, ...pass(a, b, 0.55), { t: b + 0.05, f: 'grip' }, { t: c - 0.04, f: 'grip' }, ...pass(c, d, 1), { t: d + 0.05, f: 'grip' }, { t: end, f: 'soft' }];
  };
  /** The left hand gives the balance: it opens away as the hilt runs, and stills with the catch. */
  const counter = (b, d, end) => [
    { t: 0, p: [-0.18, -0.18, -0.408], d: [24, 26, 62], f: 'ready' }, { t: b * 0.6, p: [-0.206, -0.176, -0.386], d: [6, 34, 72], f: 'release' }, { t: b + 0.05, p: [-0.196, -0.192, -0.394], d: [12, 20, 66], f: ['ready', 'relaxed', 0.6] },
    { t: d - 0.09, p: [-0.194, -0.188, -0.396], d: [14, 22, 66], f: 'ready' }, { t: d, p: [-0.202, -0.178, -0.39], d: [8, 32, 70], f: ['ready', 'release', 0.8] }, { t: end, ...REST_L },
  ];
  const BELOW = [0.283, -0.943, -0.146];
  const reverse = {
    name: 'reverse', flourish: true, order: 3, beats: [[0.045, 'release'], [0.2, 'catch'], [0.43, 'release'], [0.6, 'catch'], [0.7, 'settle']],
    ...reversed({
      dur: 0.76, lift: 0.023,
      u: [[0, 0, 0], [0.045, 0, 0], [0.125, 0.5], [0.2, 1, 0], [0.43, 1, 0], [0.51, 0.5], [0.59, 0, 0]],
      steel: [
        [0, swordAt([-13, 36, 54])], [0.06, swordAt([-3, 38, 52])], [0.125, swordDir([0.17, 0.05, -1], [0.93, 0.35, 0.1])], [0.2, heldReversed([-0.33, -0.6, -0.76], BELOW), 0.4], [0.232, heldReversed([-0.35, -0.5, -0.8], BELOW), 0],
        [0.33, heldReversed([-0.38, -0.55, -0.76], BELOW), 0.6], [0.41, heldReversed([-0.44, -0.53, -0.76], BELOW)], [0.51, swordDir([0.3, 0.05, -0.95], [0.9, 0.4, 0.2])], [0.6, swordAt([-9, 39, 56])], [0.76, G],
      ],
      at: {
        x: [[0, 0.164], [0.2, 0.15], [0.33, 0.152], [0.41, 0.146], [0.6, 0.168], [0.76, 0.164]],
        y: [[0, -0.166], [0.06, -0.12], [0.18, -0.03], [0.23, -0.05], [0.33, -0.036], [0.41, -0.03], [0.6, -0.15], [0.67, -0.18], [0.76, -0.172]],
        z: [[0, -0.404], [0.12, -0.43], [0.23, -0.418], [0.41, -0.43], [0.76, -0.404]],
      },
      F: regrip([0.045, 0.2], [0.43, 0.59], 0.76), L: counter(0.2, 0.59, 0.76),
    }),
  };
  /** The other rest: caught further right, the steel lies level across the lower screen like a bar; back sooner. */
  const ACROSS = [0.62, -0.78, 0.05];
  const reverse_b = {
    name: 'reverse_b', family: 'reverse', flourish: true, hidden: true, beats: [[0.045, 'release'], [0.19, 'catch'], [0.36, 'release'], [0.51, 'catch'], [0.62, 'settle']],
    ...reversed({
      dur: 0.68, lift: 0.023,
      u: [[0, 0, 0], [0.045, 0, 0], [0.12, 0.5], [0.19, 1, 0], [0.36, 1, 0], [0.435, 0.5], [0.51, 0, 0]],
      steel: [
        [0, swordAt([-12, 36, 54])], [0.06, swordAt([2, 36, 50])], [0.12, swordDir([0.3, -0.1, -0.95], [0.9, 0.4, 0.24])], [0.19, heldReversed([-0.66, -0.36, -0.68], ACROSS), 0.4], [0.222, heldReversed([-0.72, -0.21, -0.68], ACROSS), 0],
        [0.29, heldReversed([-0.71, -0.27, -0.67], ACROSS), 0.6], [0.35, heldReversed([-0.67, -0.31, -0.69], ACROSS)], [0.435, swordDir([0.2, -0.12, -0.97], [0.9, 0.42, 0.13])], [0.52, swordAt([-8, 41, 56])], [0.68, G],
      ],
      at: {
        x: [[0, 0.164], [0.19, 0.2], [0.29, 0.196], [0.35, 0.192], [0.52, 0.17], [0.68, 0.164]],
        y: [[0, -0.166], [0.06, -0.13], [0.175, -0.088], [0.22, -0.11], [0.29, -0.1], [0.35, -0.094], [0.52, -0.148], [0.59, -0.18], [0.68, -0.172]],
        z: [[0, -0.404], [0.12, -0.43], [0.22, -0.42], [0.35, -0.43], [0.68, -0.404]],
      },
      F: regrip([0.045, 0.19], [0.36, 0.51], 0.68), L: [
        { t: 0, p: [-0.18, -0.18, -0.408], d: [24, 26, 62], f: 'ready' }, { t: 0.11, p: [-0.222, -0.2, -0.368], d: [10, 24, 68], f: 'release' }, { t: 0.24, p: [-0.226, -0.226, -0.366], d: [16, 14, 64], f: ['ready', 'open', 0.7] },
        { t: 0.37, p: [-0.22, -0.22, -0.37], d: [16, 17, 64], f: 'ready' }, { t: 0.51, p: [-0.202, -0.178, -0.39], d: [8, 32, 70], f: ['ready', 'release', 0.8] }, { t: 0.68, ...REST_L },
      ],
    }),
  };

  // ------------------------------------------------------------------ 4. the end of the fight
  /**
   * He has fallen. The blade is drawn back over the left and cracked out to the right: it stops dead and what was on it flies on (light and
   * stone dust, flourish-light.js). Then the guard rises to the chin, the blade stands upright beside the line of
   * sight, one breath, and it goes down to the side while the left hand opens. After a victory the pose stays.
   */
  const salute = {
    name: 'salute', dur: 1.7, out: [1.62, 2.1], stay: 'won', in: { t: 0.12, snap: 0.25, flow: 0.5 },
    mod(o, t) { const w = smooth((t - 1.55) / 0.6), b = Math.sin((t - 1.55) * 1.9); o.x[CH.Rp + 1] += 0.0035 * w * b; o.x[CH.Lp + 1] += 0.0045 * w * Math.sin((t - 1.8) * 1.9); o.x[CH.Rp + 2] += 0.002 * w * b; },
    beats: [[0.13, 'whirl'], [0.232, 'shed'], [0.46, 'raise'], [0.78, 'salute'], [1.2, 'lower'], [1.5, 'settle']],
    // the whole way the flat of the blade faces the eye: it turns like a hand of a clock, edge first
    R: [
      { t: 0, p: [0.166, -0.17, -0.4], d: [-15, 34, 52], f: 'soft' },
      { t: 0.135, p: [0.158, -0.138, -0.372], d: [-24, 38, 42], f: 'whip', k: 0.3 },
      { t: 0.185, p: [0.162, -0.124, -0.42], dir: [[0.18, 0.56, -0.8], [0.93, -0.36, -0.04]], f: 'grip' },
      { t: 0.232, p: [0.176, -0.14, -0.45], dir: [[0.74, -0.06, -0.66], [-0.1, -0.99, -0.02]], f: 'grip', k: 0.6 },
      { t: 0.25, p: [0.178, -0.148, -0.446], dir: [[0.765, -0.16, -0.62], [-0.2, -0.97, 0]], f: 'grip', k: 0 },
      { t: 0.3, p: [0.176, -0.147, -0.436], dir: [[0.74, -0.1, -0.66], [-0.15, -0.98, 0]], f: 'grip', k: 0.5 },
      { t: 0.44, p: [0.18, -0.15, -0.428], dir: [[0.745, -0.11, -0.65], [-0.16, -0.98, 0]], f: ['grip', 'soft', 0.6] },
      { t: 0.6, p: [0.142, -0.15, -0.385], dir: [[0.42, 0.74, -0.52], [0.85, -0.5, 0.05]], f: 'grip' },
      { t: 0.78, p: [0.07, -0.142, -0.336], dir: [[0.02, 1, -0.1], [1, -0.02, 0.12]], f: 'grip', k: 0.35 },
      { t: 1.0, p: [0.068, -0.133, -0.327], dir: [[0.03, 1, -0.06], [1, -0.03, 0.16]], f: 'grip', k: 0.6 },
      { t: 1.16, p: [0.07, -0.142, -0.334], dir: [[0.03, 1, -0.09], [1, -0.03, 0.12]], f: 'grip', k: 0.6 },
      { t: 1.35, p: [0.156, -0.134, -0.4], dir: [[0.56, 0.42, -0.71], [0.62, -0.78, 0.04]], f: 'grip' },
      { t: 1.5, p: [0.192, -0.15, -0.418], dir: [[0.735, -0.25, -0.63], [-0.3, -0.95, 0.04]], f: ['grip', 'soft', 0.5], k: 0.4 },
      { t: 1.7, p: [0.194, -0.158, -0.41], dir: [[0.725, -0.27, -0.63], [-0.32, -0.95, 0.05]], f: 'soft' },
    ],
    L: [
      { t: 0, p: [-0.18, -0.184, -0.408], d: [24, 22, 60], f: 'ready' },
      { t: 0.16, p: [-0.16, -0.17, -0.42], d: [34, 28, 48], f: ['ready', 'clench', 0.3] },
      { t: 0.27, p: [-0.24, -0.182, -0.36], d: [-8, 30, 64], f: 'release' },
      { t: 0.46, p: [-0.236, -0.19, -0.36], d: [-4, 26, 62], f: ['release', 'ready', 0.5] },
      { t: 0.84, p: [-0.176, -0.215, -0.39], d: [44, 12, 34], f: 'relaxed' },
      { t: 1.18, p: [-0.176, -0.212, -0.39], d: [44, 14, 34], f: 'relaxed' },
      { t: 1.46, p: [-0.2, -0.176, -0.42], d: [2, 16, 158], f: 'flat' },
      { t: 1.7, p: [-0.204, -0.18, -0.416], d: [0, 12, 160], f: ['flat', 'open', 0.5] },
    ],
  };

  // ------------------------------------------------------------------ what grows out of an attack by itself (links.js)
  /** A single round on the way home. */
  const link = (name, after, dur, r, L) => ({ name, flourish: true, hidden: true, link: after, dur, out: [dur - 0.1, dur + 0.12], in: { t: 0.14, snap: 0.15, flow: 1, carry: 1 }, beats: [[0.04, 'whirl'], [r.t1, 'settle']], ...roll({ t0: 0.05, end: dur, share: 0.6, lead: 0.05, ...r }), L });
  const still = (dur, k = 0.5) => [{ t: 0, p: [-0.21, -0.186, -0.385], d: [4, 27, 64], f: ['ready', 'balance', k] }, { t: dur * 0.55, p: [-0.192, -0.184, -0.4], d: [16, 26, 64], f: ['ready', 'release', k * 0.6] }, { t: dur, ...REST_L }];
  const links = [
    // out of the thrust: the point is already rising off the line, so it goes on over the top and once round
    link('roll', ['thrust'], 0.42, { axis: [23, 17], t1: 0.31, turn: [[0, -0.1], [0.12, 0.3], [0.31, 1, 1], [0.32, 1, 0], [0.42, 1, 0]], open: [[-0.1, 0.7], [0.2, 0.44], [0.7, 0.36], [0.87, 0.5], [1, 1]],
      hand: { x: [[0, -0.01], [0.16, -0.012], [0.31, -0.004], [0.42, 0]], y: [[0, 0.006], [0.16, 0.008], [0.33, 0], [0.42, 0]], z: [[0, -0.03], [0.18, -0.03], [0.33, -0.004], [0.42, 0]] } }, still(0.42)),
    // the short one: the arm stays out and the fingers do it
    link('roll_b', ['thrust'], 0.36, { axis: [20, 18], t1: 0.25, share: 0.42, lead: 0.08, turn: [[0, -0.12], [0.09, 0.3], [0.25, 1, 1.1], [0.26, 1, 0], [0.36, 1, 0]], open: [[-0.12, 0.7], [0.2, 0.42], [0.7, 0.34], [0.86, 0.58], [1, 1]],
      hand: { x: [[0, -0.012], [0.12, -0.03], [0.25, -0.012], [0.36, 0]], y: [[0, 0.004], [0.12, 0.012], [0.26, 0.004], [0.36, 0]], z: [[0, -0.05], [0.13, -0.075], [0.26, -0.02], [0.36, 0]] } }, still(0.36, 0.8)),
    // out of the lance's recoil: the point is coming down from the kick; it keeps falling, passes under and swings up outside
    link('arc', ['lance_fire'], 0.44, { axis: [20, 16], t1: 0.34, turn: [[0, -0.17], [0.12, -0.44], [0.34, -1, 0.7], [0.355, -1, 0], [0.44, -1, 0]], open: [[-1, 1], [-0.84, 0.7], [-0.6, 0.55], [-0.4, 0.52], [-0.17, 0.5]],
      hand: { x: [[0, -0.08], [0.16, -0.006], [0.34, 0.004], [0.44, 0]], y: [[0, 0.06], [0.17, 0.006], [0.36, 0.005], [0.44, 0]], z: [[0, 0.085], [0.18, 0], [0.37, 0], [0.44, 0]] } }, still(0.44, 0.7)),
    link('arc_b', ['lance_fire'], 0.38, { axis: [18, 19], t1: 0.28, share: 0.5, turn: [[0, -0.16], [0.1, -0.44], [0.28, -1, 0.9], [0.295, -1, 0], [0.38, -1, 0]], open: [[-1, 1], [-0.84, 0.66], [-0.6, 0.46], [-0.4, 0.44], [-0.16, 0.5]],
      hand: { x: [[0, -0.08], [0.14, -0.012], [0.29, 0.002], [0.38, 0]], y: [[0, 0.062], [0.15, 0.012], [0.3, 0.004], [0.38, 0]], z: [[0, 0.08], [0.15, -0.012], [0.3, 0], [0.38, 0]] } }, still(0.38, 0.4)),
  ];
  /** After the perfect parry: the wrist shakes the blow out of the steel, one crack, and the fingers settle one after the other. */
  const shake = (name, side, dur) => ({
    name, flourish: true, hidden: true, link: ['parry_hit'], dur, out: [dur - 0.1, dur + 0.12], in: { t: 0.11, snap: 0.3, flow: 1, carry: 1 }, beats: [[0.05, 'flick'], [0.13, 'settle']],
    R: [
      { t: 0, p: [0.186, -0.15, -0.408], to: [10 + 4 * side, 14, 46] },
      { t: 0.035, p: [0.18, -0.166, -0.4], to: [17 + 8 * side, 9, 40] },
      { t: 0.065, p: [0.172, -0.176, -0.396], to: [14 + 6 * side, 1.5, 38] },
      { t: 0.095, p: [0.166, -0.168, -0.404], to: [1, 4.5, 47] },
      { t: 0.13, p: [0.165, -0.156, -0.412], to: [-7, 16.5, 57], k: 0.3 },
      { t: 0.175, p: [0.166, -0.168, -0.405], to: [-4.2, 15, 53.5], k: 0.4 },
      { t: dur, p: GUARD.R.p, q: G, f: 'soft' },
    ],
    F: [{ t: 0, f: 'whip' }, { t: 0.06, f: fingers([0.15, 0.4, 0.62, 0.8, 0.1], 'open', 'gripLoose') }, { t: 0.115, f: 'grip' }, { t: 0.17, f: fingers([0.3, 0, 0, 0, 0.05], 'open', 'gripLoose') }, { t: 0.2, f: fingers([0, 0.32, 0, 0, 0], 'open', 'gripLoose') }, { t: 0.23, f: fingers([0, 0, 0.34, 0, 0], 'open', 'gripLoose') }, { t: dur, f: 'soft' }],
    L: [{ t: 0, p: [-0.21, -0.184, -0.385], d: [6, 28, 64], f: 'release' }, { t: 0.1, p: [-0.19, -0.176, -0.4], d: [18, 30, 60], f: ['ready', 'release', 0.6] }, { t: dur, ...REST_L }],
  });
  links.push(shake('snap', 1, 0.34), shake('snap_b', -0.6, 0.3));

  return [wrist, wrist_b, wrist_c, circle, circle_b, circle_c, reverse, reverse_b, salute, ...links];
}
