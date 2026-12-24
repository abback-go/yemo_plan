// OWNER: duel/motion. The two cuts of the dance, written as moves.js wants them seen (sweep: blade from
// high right to low left, then from low left to high right). The wrist goes with the arm: palm up while
// the blade is on the right and through the first cut, thumb up as the point is caught on the left and
// lifted over a small loop, palm down for the way back, and home again over the top. The wrist only turns
// over while the blade stands up, as a wrist can. No stop between beats.

export default [
  {
    name: 'slash1', dur: 0.42, out: [0.22, 0.56], in: { t: 0.06, snap: 0.45, carry: 0.6 },
    R: [
      { t: 0, p: [0.176, -0.164, -0.39], to: [7, 18, 52], f: 'soft' },
      { t: 0.02, p: [0.2, -0.126, -0.364], to: [27, 26, 48], f: 'whip' },
      { t: 0.038, p: [0.207, -0.1, -0.36], to: [41.5, 26.5, 44], f: 'whip' },
      { t: 0.055, p: [0.172, -0.108, -0.412], to: [28, 17.5, 38], f: 'grip' },
      { t: 0.075, p: [0.092, -0.133, -0.468], to: [2, 1, 29], f: 'grip' },
      { t: 0.1, p: [0.022, -0.163, -0.45], to: [-38, -14.5, 22], f: 'grip' },
      { t: 0.124, p: [0.001, -0.17, -0.428], to: [-47, -14.5, 24] },
      { t: 0.17, p: [-0.004, -0.168, -0.415], to: [-49.5, -7, 38] },
      { t: 0.22, p: [0.004, -0.166, -0.41], to: [-47, 0, 46], f: 'grip' },
      { t: 0.42, p: [0.14, -0.17, -0.404], to: [-8, 14, 53], f: 'soft' },
    ],
    L: [
      { t: 0, p: [-0.182, -0.18, -0.408], d: [22, 26, 64], f: 'ready' },
      { t: 0.045, p: [-0.178, -0.168, -0.42], d: [30, 24, 56], f: 'guide' },
      { t: 0.095, p: [-0.258, -0.2, -0.34], d: [-10, 32, 72], f: 'balance' },
      { t: 0.17, p: [-0.268, -0.208, -0.33], d: [-14, 28, 70], f: 'balance' },
      { t: 0.42, p: [-0.19, -0.184, -0.4], d: [20, 24, 62], f: 'ready' },
    ],
  },
  {
    name: 'slash2', dur: 0.42, out: [0.24, 0.56], in: { t: 0.055, snap: 0.45, carry: 0.6 },
    R: [
      { t: 0, p: [-0.003, -0.168, -0.41], to: [-47, 5, 62], f: 'grip' },
      { t: 0.018, p: [0.0, -0.166, -0.408], to: [-43, 17, 122], f: 'whip' },
      { t: 0.036, p: [0.012, -0.156, -0.424], to: [-41, -2, 186], f: 'whip' },
      { t: 0.053, p: [0.044, -0.137, -0.456], to: [-23.5, -6.5, 199], f: 'grip' },
      { t: 0.07, p: [0.09, -0.12, -0.47], to: [-1, -1, 200], f: 'grip' },
      { t: 0.097, p: [0.158, -0.095, -0.45], to: [38, 15, 212], f: 'grip' },
      { t: 0.12, p: [0.176, -0.088, -0.43], to: [45.5, 20.5, 208], f: 'grip' },
      { t: 0.145, p: [0.183, -0.088, -0.416], to: [42, 25.5, 196] },
      { t: 0.17, p: [0.188, -0.092, -0.402], to: [34, 28.5, 178], f: 'whip' },
      { t: 0.215, p: [0.194, -0.108, -0.388], to: [16, 29.5, 136], f: 'whip' },
      { t: 0.27, p: [0.188, -0.132, -0.392], to: [3, 26, 96] },
      { t: 0.42, p: [0.167, -0.168, -0.404], to: [0, 16, 58], f: 'soft' },
    ],
    L: [
      { t: 0, p: [-0.262, -0.206, -0.335], d: [-10, 28, 70], f: 'balance' },
      { t: 0.04, p: [-0.214, -0.194, -0.375], d: [16, 26, 58], f: 'ready' },
      { t: 0.1, p: [-0.144, -0.182, -0.42], d: [46, 22, 42], f: 'guide' },
      { t: 0.19, p: [-0.142, -0.184, -0.417], d: [46, 24, 42], f: 'guide' },
      { t: 0.42, p: [-0.178, -0.184, -0.408], d: [26, 24, 60], f: 'ready' },
    ],
  },
];
