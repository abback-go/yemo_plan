// OWNER: duel/motion. Third beat: from high on the right the point falls over the top onto the line while
// the hand coils back beside the ribs, then body, shoulder, elbow and wrist go out in one line and the
// palm turns up on the way in; the left hand is thrown back against it. The point leaves by turning out
// low to the right while the arm is still long, so the crosshair is free again within 0.12 s.
export default [
  {
    name: 'thrust', dur: 0.55, linkAt: 0.3, out: [0.3, 0.66], in: { t: 0.055, snap: 0.45, carry: 0.5 },
    R: [
      { t: 0, p: [0.194, -0.1, -0.386], to: [25, 30, 156], f: 'whip' },
      { t: 0.018, p: [0.204, -0.11, -0.352], to: [10, 29, 116], f: 'whip' },
      { t: 0.036, p: [0.203, -0.118, -0.335], to: [1.5, 18, 76], f: 'whip', kp: 0.7 },
      { t: 0.053, p: [0.167, -0.124, -0.43], to: [0, 7.5, 46], f: 'point' },
      { t: 0.07, p: [0.115, -0.13, -0.565], to: [0.5, 2.2, 24], f: 'point' },
      { t: 0.087, p: [0.094, -0.134, -0.631], to: [0.2, 0.3, 10], f: 'point' },
      { t: 0.11, p: [0.094, -0.137, -0.632], to: [0.5, -0.6, 7], f: 'point' },
      { t: 0.148, p: [0.103, -0.145, -0.604], to: [5.5, -6, 9], f: 'grip' },
      { t: 0.19, p: [0.122, -0.155, -0.54], to: [10.5, -7, 18], f: 'grip' },
      { t: 0.24, p: [0.143, -0.165, -0.468], to: [12.5, 0, 34], f: 'grip' },
      { t: 0.29, p: [0.156, -0.17, -0.426], to: [9.5, 7.5, 46], f: 'grip' },
      { t: 0.42, p: [0.164, -0.173, -0.404], to: [0.5, 14.5, 54], f: 'soft' },
    ],
    L: [
      { t: 0, p: [-0.148, -0.18, -0.416], d: [42, 26, 42], f: 'guide' },
      { t: 0.042, p: [-0.12, -0.16, -0.452], d: [32, 32, 34], f: 'guide' },
      { t: 0.085, p: [-0.25, -0.184, -0.35], d: [-24, 36, 62], f: 'balance' },
      { t: 0.17, p: [-0.27, -0.196, -0.33], d: [-32, 32, 60], f: 'balance' },
      { t: 0.46, p: [-0.184, -0.184, -0.405], d: [20, 24, 62], f: 'ready' },
    ],
  },
];
