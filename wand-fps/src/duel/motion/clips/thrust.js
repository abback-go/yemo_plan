// OWNER: duel/motion. Third beat: from high on the right the point falls over the top onto the line while
// the hand coils back beside the ribs, then body, shoulder, elbow and wrist go out in one line and the
// palm turns up on the way in; the left hand is thrown back against it. The point leaves by turning out
// low to the right while the arm is still long, so the crosshair is free again within 0.12 s.
//
// thrust_lunge: out of a dash the point is already on him. It stays there; only elbow and hand coil back
// behind it, and everything goes out along the one line.

/** From the first inch of the blow on, both are the same. */
const OUT = [
  { t: 0.07, p: [0.115, -0.13, -0.565], to: [0.5, 2.2, 20], f: 'point' },
  { t: 0.087, p: [0.094, -0.134, -0.631], to: [0.2, 0.3, 10], f: 'point' },
  { t: 0.11, p: [0.094, -0.137, -0.632], to: [0.5, -0.6, 7], f: 'point' },
  { t: 0.142, p: [0.104, -0.145, -0.604], to: [6.5, -6, 9], f: 'grip' },
  { t: 0.18, p: [0.124, -0.155, -0.54], to: [13, -7, 18], f: 'grip' },
  { t: 0.235, p: [0.146, -0.165, -0.468], to: [15, 0, 34], f: 'grip' },
  { t: 0.29, p: [0.158, -0.17, -0.426], to: [14, 8.5, 45], f: 'grip' },
  { t: 0.42, p: [0.167, -0.173, -0.404], to: [10, 16, 52], f: 'soft' },
];
const LEFT = [
  { t: 0, p: [-0.148, -0.18, -0.416], d: [42, 26, 42], f: 'guide' },
  { t: 0.042, p: [-0.12, -0.16, -0.452], d: [32, 32, 34], f: 'guide' },
  { t: 0.085, p: [-0.24, -0.176, -0.356], d: [-24, 36, 62], f: 'balance' },
  { t: 0.17, p: [-0.246, -0.168, -0.358], d: [-28, 34, 62], f: 'balance' },
  { t: 0.46, p: [-0.184, -0.184, -0.405], d: [20, 24, 62], f: 'ready' },
];

export default [
  {
    name: 'thrust', dur: 0.55, linkAt: 0.165, stand: 0.142, out: [0.3, 0.66], in: { t: 0.055, snap: 0.45, carry: 0.5, point: 0.6 },
    R: [
      { t: 0, p: [0.201, -0.123, -0.386], to: [25, 40, -40], f: 'whip' },
      { t: 0.018, p: [0.205, -0.13, -0.35], to: [11, 31, -4], f: 'whip' },
      { t: 0.036, p: [0.2, -0.128, -0.338], to: [2.5, 17.5, 24], f: 'whip', kp: 0.7 },
      { t: 0.053, p: [0.167, -0.124, -0.43], to: [0.3, 7, 28], f: 'point' },
      ...OUT,
    ],
    L: LEFT,
  },
  {
    name: 'thrust_lunge', act: 'thrust', dur: 0.55, linkAt: 0.165, stand: 0.142, out: [0.3, 0.66], in: { t: 0.05, snap: 0.5, carry: 0.3, point: 0.6 },
    R: [
      { t: 0, p: [0.158, -0.146, -0.44], to: [4.2, 1.2, 27], f: 'point' },
      { t: 0.016, p: [0.168, -0.142, -0.385], to: [4.6, 1.6, 28], f: 'whip' },
      { t: 0.036, p: [0.172, -0.138, -0.352], to: [3.8, 1.8, 28], f: 'whip', kp: 0.3 },
      { t: 0.053, p: [0.152, -0.132, -0.43], to: [2, 1.2, 25], f: 'point' },
      { ...OUT[0], to: [0.8, 0.6, 18] },
      ...OUT.slice(1),
    ],
    L: LEFT,
  },
];
