// OWNER: duel/motion. Shared poses: finger shapes (format: arms/poses.js) and the key poses every clip leaves
// from and comes home to.

/** Left hand, besides the set of arms/poses.js (open point claw guide compress balance clench steady flat release …). */
export const FINGERS = {
  /** Off hand in guard: alive, half open, fingers fanned from almost straight to curled. */
  ready: { f: [[0.16, 0.26, 0.14, 0.08], [0.3, 0.42, 0.22, 0.02], [0.46, 0.58, 0.32, -0.05], [0.6, 0.7, 0.38, -0.12]], t: [0.02, -0.06, 0.08, 0.18, 0.14], c: 0.12 },
  /** Loose swinging hand of a runner. */
  runner: { f: [[0.62, 0.9, 0.5, 0.02], [0.74, 1.0, 0.55, 0.0], [0.84, 1.05, 0.58, -0.02], [0.92, 1.08, 0.58, -0.05]], t: [0.3, -0.14, 0.12, 0.32, 0.28], c: 0.2 },
};

/**
 * How far each finger leaves the solved grip [index, middle, ring, pinky, thumb], 0 = closed.
 * Added to 'grip' towards GRIP_OPEN; small values only relax the pads on the wire.
 */
export const GRIPS = {
  grip: [0, 0, 0, 0, 0],
  soft: [0.03, 0.05, 0.1, 0.16, 0.03],          // resting: the last fingers barely hold
  whip: [0, 0.06, 0.2, 0.3, 0],                 // wound up: the blade hangs on thumb and index, the rest snap shut in the cut
  point: [0.07, 0, 0, 0.05, 0],                 // thrust: index lies along the grip
  loose: [0.12, 0.2, 0.32, 0.42, 0.1],
  drop: [0.75, 0.85, 0.95, 1, 0.8],
};
export const GRIP_OPEN = { f: [[0.3, 0.42, 0.26, 0.06], [0.34, 0.46, 0.28, 0], [0.4, 0.5, 0.3, -0.05], [0.46, 0.54, 0.32, -0.12]], t: [0.0, 0.0, 0.06, 0.12, 0.08], c: 0.05 };

/** The guard: where everything starts and ends. Hand low right, the blade rising past the right of the picture: never nearer
 * than 12 degrees to the line of sight, so that he is always seen whole while nothing is done. */
export const GUARD = {
  R: { p: [0.168, -0.172, -0.404], d: [0, 36, 52], f: 'soft' },
  L: { p: [-0.178, -0.182, -0.41], d: [24, 24, 62], f: 'ready' },
};
/** Full sprint: the point trails low across the path, arms drive (base.js adds the stride). */
export const RUN = {
  R: { p: [0.198, -0.166, -0.392], d: [-40, -7, 34], f: 'grip' },
  L: { p: [-0.222, -0.192, -0.375], d: [16, 26, 78], f: 'runner' },
};
export const AIR = {
  R: { p: [0.2, -0.158, -0.4], d: [-8, 38, 52], f: 'grip' },
  L: { p: [-0.25, -0.15, -0.4], d: [-14, 22, 40], f: 'release' },
};
/** Slide: low and long, the point skims the flagstones, the open left hand balances. */
export const SLIDE = {
  R: { p: [0.206, -0.142, -0.42], d: [-27, -9, 34], f: 'grip' },
  L: { p: [-0.232, -0.152, -0.42], d: [-16, 20, 26], f: 'flat' },
};
