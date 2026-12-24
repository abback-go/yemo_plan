// OWNER: duel/motion. Parry: the hand snaps up to the height of the eye and the forte is pushed out to
// meet the blow; the blade closes the upper left and stays clear of the crosshair. Struck: it gives under
// the weight, then throws it off over the right shoulder and the point drops back on the line.
export default [
  {
    name: 'parry', dur: 0.36, out: [0.2, 0.44], in: { t: 0.055, snap: 0.45, carry: 0.4 },
    R: [
      { t: 0, p: [0.17, -0.134, -0.41], to: [-5, 19, 58], f: 'grip' },
      { t: 0.018, p: [0.178, -0.044, -0.434], to: [-19, 27, 64], f: 'grip' },
      { t: 0.036, p: [0.182, 0.022, -0.468], to: [-32, 31, 70], f: 'grip' },
      { t: 0.06, p: [0.18, 0.012, -0.452], to: [-29.5, 29, 66], f: 'grip' },
      { t: 0.18, p: [0.182, -0.006, -0.434], to: [-26, 26.5, 63], f: 'grip' },
      { t: 0.36, p: [0.168, -0.152, -0.406], to: [-4, 16.5, 55], f: 'soft' },
    ],
    L: [
      { t: 0, p: [-0.16, -0.17, -0.42], d: [28, 42, 44], f: 'ready' },
      { t: 0.034, p: [-0.128, -0.142, -0.44], d: [32, 62, 24], f: 'flat' },
      { t: 0.18, p: [-0.134, -0.15, -0.436], d: [32, 58, 26], f: 'flat' },
      { t: 0.36, p: [-0.176, -0.182, -0.41], d: [25, 26, 60], f: 'ready' },
    ],
  },
  {
    name: 'parry_hit', dur: 0.4, linkAt: 0.3, out: [0.25, 0.56], in: { t: 0.05, snap: 0.6, carry: 0.3 },
    R: [
      { t: 0, p: [0.172, -0.012, -0.422], to: [-33, 22, 66], f: 'grip' },
      { t: 0.02, p: [0.166, -0.046, -0.37], to: [-36, 13, 62], f: 'grip', k: 0.3 },
      { t: 0.05, p: [0.19, -0.012, -0.41], to: [-13, 27, 54], f: 'grip' },
      { t: 0.088, p: [0.222, 0.002, -0.446], to: [21, 30, 42], f: 'grip', k: 0.8 },
      { t: 0.14, p: [0.228, -0.046, -0.43], to: [31, 22, 38], f: 'whip' },
      { t: 0.23, p: [0.2, -0.132, -0.412], to: [13, 14, 46], f: 'grip' },
      { t: 0.4, p: [0.166, -0.17, -0.404], to: [1, 14, 54], f: 'soft' },
    ],
    L: [
      { t: 0, p: [-0.14, -0.15, -0.43], d: [30, 58, 26], f: 'flat' },
      { t: 0.03, p: [-0.17, -0.17, -0.39], d: [18, 50, 40], f: 'release' },
      { t: 0.12, p: [-0.236, -0.186, -0.36], d: [-10, 32, 66], f: 'release' },
      { t: 0.4, p: [-0.18, -0.182, -0.408], d: [22, 24, 62], f: 'ready' },
    ],
  },
];
