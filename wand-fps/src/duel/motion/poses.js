// OWNER: duel/motion. Shared poses: finger shapes (joint angles, see weapons/hands.js: per finger
// [knuckle, middle, end, spread], thumb [flex, yaw, roll, flex1, flex2], cup) and the key poses every
// clip leaves from and comes home to.

export const FINGERS = {
  // ---- left hand
  /** Off hand in guard: alive, half open, fingers fanned from almost straight to curled. */
  ready: { f: [[0.16, 0.26, 0.14, 0.08], [0.3, 0.42, 0.22, 0.02], [0.46, 0.58, 0.32, -0.05], [0.6, 0.7, 0.38, -0.12]], t: [0.06, 0.3, 0.1, 0.16, 0.12], c: 0.12 },
  /** Two fingers lead, the others fold under the thumb: pointing, balancing, steadying. */
  lead: { f: [[0.06, 0.1, 0.05, 0.02], [0.1, 0.12, 0.06, 0.0], [1.12, 1.35, 0.7, -0.02], [1.2, 1.38, 0.72, -0.05]], t: [0.62, 0.3, 0.3, 0.5, 0.35], c: 0.24 },
  /** Flung open: the moment the weight goes the other way. */
  splay: { f: [[-0.12, 0.08, 0.05, 0.2], [-0.06, 0.1, 0.06, 0.05], [0.0, 0.16, 0.08, -0.1], [0.06, 0.2, 0.1, -0.26]], t: [-0.22, 0.52, 0.1, 0.02, 0.0], c: 0.0 },
  /** Palm thrust out, fingers bent back: the binding leaves the hand here. */
  palm: { f: [[-0.24, 0.1, 0.06, 0.2], [-0.26, 0.12, 0.07, 0.05], [-0.18, 0.16, 0.09, -0.1], [-0.08, 0.2, 0.12, -0.24]], t: [-0.2, 0.56, 0.1, 0.04, 0.02], c: 0.0 },
  /** Hooked fingers holding a load that pulls away. */
  strain: { f: [[0.12, 0.72, 0.5, 0.2], [0.1, 0.78, 0.54, 0.05], [0.16, 0.82, 0.56, -0.09], [0.24, 0.86, 0.56, -0.22]], t: [0.0, 0.52, 0.12, 0.42, 0.34], c: 0.06 },
  /** Loose swinging hand of a runner. */
  runner: { f: [[0.62, 0.9, 0.5, 0.02], [0.74, 1.0, 0.55, 0.0], [0.84, 1.05, 0.58, -0.02], [0.92, 1.08, 0.58, -0.05]], t: [0.35, 0.2, 0.2, 0.35, 0.28], c: 0.2 },
  /** Braced flat hand (slide, landing). */
  brace: { f: [[0.02, 0.14, 0.08, 0.14], [0.04, 0.14, 0.08, 0.03], [0.08, 0.18, 0.1, -0.08], [0.14, 0.22, 0.12, -0.2]], t: [-0.12, 0.5, 0.05, 0.06, 0.04], c: 0.02 },
  fistL: { f: [[1.3, 1.5, 0.85, 0], [1.36, 1.52, 0.86, 0], [1.4, 1.52, 0.86, 0], [1.44, 1.5, 0.84, 0]], t: [0.72, 0.42, 0.3, 0.52, 0.46], c: 0.28 },
  limp: { f: [[0.34, 0.46, 0.28, 0.02], [0.42, 0.54, 0.32, 0.0], [0.5, 0.6, 0.34, -0.02], [0.56, 0.64, 0.36, -0.04]], t: [0.12, 0.08, 0.05, 0.22, 0.16], c: 0.1 },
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
export const GRIP_OPEN = { f: [[0.3, 0.42, 0.26, 0.06], [0.34, 0.46, 0.28, 0], [0.4, 0.5, 0.3, -0.05], [0.46, 0.54, 0.32, -0.12]], t: [0.0, 0.36, 0.1, 0.12, 0.08], c: 0.05 };

/** The guard: where everything starts and ends. Hand low right, blade rising across to the upper middle. */
export const GUARD = {
  R: { p: [0.168, -0.178, -0.4], d: [-15, 34, 100], f: 'soft' },
  L: { p: [-0.178, -0.182, -0.41], d: [24, 24, 62], f: 'ready' },
};
/** Full sprint: the fist turns over, the point trails low across the path, arms drive (base.js adds the stride). */
export const RUN = {
  R: { p: [0.198, -0.166, -0.392], d: [-39, -5, 196], f: 'grip', e: [0.5, -0.6, 0.25] },
  L: { p: [-0.222, -0.192, -0.375], d: [16, 26, 78], f: 'runner' },
};
export const AIR = {
  R: { p: [0.2, -0.158, -0.4], d: [-8, 39, 92], f: 'grip' },
  L: { p: [-0.25, -0.15, -0.4], d: [-14, 22, 40], f: 'splay' },
};
/** Slide: low and long, the point skims the flagstones, the open left hand balances. */
export const SLIDE = {
  R: { p: [0.206, -0.142, -0.42], d: [-27, -9, 190], f: 'grip', e: [0.5, -0.6, 0.25] },
  L: { p: [-0.232, -0.152, -0.42], d: [-16, 20, 26], f: 'brace' },
};
