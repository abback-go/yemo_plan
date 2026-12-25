// OWNER: duel/motion. The two cuts of the dance, written as moves.js wants them seen (sweep: blade from
// high right to low left, then back across to the right). They lie in planes of their own: the first falls
// at 36 degrees over the shoulder, the second comes back almost level. The wrist never waits for the next
// beat to turn over: palm up through the first cut, it begins to roll as soon as the blade has passed the
// middle, is palm down when the point stands on the left, keeps rolling through the way back and comes out
// of it with the forearm upright and the blade over the shoulder. The forearm stays low on the right.

export default [
  {
    name: 'slash1', dur: 0.46, out: [0.26, 0.6], in: { t: 0.06, snap: 0.45, carry: 0.6 },
    R: [
      { t: 0, p: [0.176, -0.164, -0.39], to: [7, 21, 52], f: 'soft' },
      { t: 0.02, p: [0.2, -0.12, -0.364], to: [26, 33, 48], f: 'whip' },
      { t: 0.038, p: [0.203, -0.09, -0.362], to: [36, 36, 44], f: 'whip' },
      { t: 0.055, p: [0.17, -0.1, -0.412], to: [23.6, 23.2, 38], f: 'grip' },
      { t: 0.075, p: [0.1, -0.13, -0.468], to: [2, 3, 32], f: 'grip' },
      { t: 0.1, p: [0.04, -0.168, -0.45], to: [-33, -22, 34], f: 'grip' },
      { t: 0.117, p: [0.02, -0.174, -0.43], to: [-42.5, -26, 38] },
      { t: 0.138, p: [0.01, -0.166, -0.418], to: [-49, -9, 64] },
      { t: 0.155, p: [0.008, -0.158, -0.413], to: [-49, 2, 102] },
      { t: 0.17, p: [0.01, -0.154, -0.412], to: [-46, 7, 134], f: 'grip' },
      { t: 0.205, p: [0.02, -0.152, -0.408], to: [-42, 9, 150], f: 'grip' },
      { t: 0.28, p: [0.066, -0.154, -0.404], to: [-31, 21, 112], f: 'soft' },
      { t: 0.46, p: [0.156, -0.17, -0.404], to: [4, 16, 54], f: 'soft' },
    ],
    L: [
      { t: 0, p: [-0.182, -0.18, -0.408], d: [22, 26, 64], f: 'ready' },
      { t: 0.045, p: [-0.178, -0.168, -0.42], d: [30, 24, 56], f: 'guide' },
      { t: 0.095, p: [-0.24, -0.196, -0.352], d: [-10, 32, 72], f: 'balance' },
      { t: 0.17, p: [-0.24, -0.2, -0.352], d: [-14, 30, 70], f: 'balance' },
      { t: 0.46, p: [-0.19, -0.184, -0.4], d: [20, 24, 62], f: 'ready' },
    ],
  },
  {
    name: 'slash2', dur: 0.42, out: [0.24, 0.56], in: { t: 0.055, snap: 0.45, carry: 0.6 },
    R: [
      { t: 0, p: [0.012, -0.152, -0.412], to: [-46, 6, 150], f: 'grip' },
      { t: 0.018, p: [0.01, -0.146, -0.414], to: [-46.5, 3, 180], f: 'whip' },
      { t: 0.036, p: [0.02, -0.14, -0.428], to: [-42, -3.8, 206], f: 'whip' },
      { t: 0.053, p: [0.052, -0.134, -0.456], to: [-23, -4.2, 222], f: 'grip' },
      { t: 0.07, p: [0.1, -0.126, -0.468], to: [-1, -3.4, 234], f: 'grip' },
      { t: 0.097, p: [0.17, -0.112, -0.448], to: [38.3, 6.1, 252], f: 'grip' },
      { t: 0.115, p: [0.19, -0.108, -0.428], to: [47, 14, 264], f: 'grip' },
      { t: 0.14, p: [0.197, -0.112, -0.408], to: [43, 29, 283] },
      { t: 0.17, p: [0.2, -0.122, -0.39], to: [28, 40, 316], f: 'whip' },
      { t: 0.215, p: [0.196, -0.136, -0.385], to: [11, 37, 364], f: 'whip' },
      { t: 0.28, p: [0.186, -0.152, -0.392], to: [2, 26, 403] },
      { t: 0.42, p: [0.167, -0.17, -0.404], to: [9.5, 16.5, 413], f: 'soft' },
    ],
    L: [
      { t: 0, p: [-0.24, -0.2, -0.352], d: [-10, 28, 70], f: 'balance' },
      { t: 0.04, p: [-0.208, -0.194, -0.38], d: [16, 26, 58], f: 'ready' },
      { t: 0.1, p: [-0.144, -0.182, -0.42], d: [46, 22, 42], f: 'guide' },
      { t: 0.19, p: [-0.142, -0.184, -0.417], d: [46, 24, 42], f: 'guide' },
      { t: 0.42, p: [-0.178, -0.184, -0.408], d: [26, 24, 60], f: 'ready' },
    ],
  },
];
