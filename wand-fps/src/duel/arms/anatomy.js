// OWNER: duel/arms (grown from src/weapons/anatomy.js). Shared hand anatomy (RIGHT hand, metres) and the glove
// texture atlas layout. Used by hands.js (geometry, skinning, grip solver) and
// glove.js (painter), so UVs and painted details line up.
//
// Hand frame: wrist joint at the origin, fingers toward -Z, back of the hand
// +Y, thumb side -X (the left hand is the mirror image, thumb side +X).

/**
 * Fingers. base = MCP joint centre, lens = phalanx lengths (proximal, middle,
 * distal incl. the rounded tip), r = gloved radius at the knuckle, spread =
 * rest abduction (rad, about +Y), lean = sideways curve of the finger toward the middle one. Ring / pinky ride the palm-cupping bones.
 */
export const FINGERS = [
  { name: 'index', base: [-0.0286, -0.0012, -0.0872], lens: [0.0432, 0.0254, 0.0214], r: 0.0097, spread: 0.06, lean: 0.0008 },
  { name: 'middle', base: [-0.0093, 0.0, -0.0912], lens: [0.0470, 0.0292, 0.0222], r: 0.0099, spread: 0.0, lean: 0 },
  { name: 'ring', base: [0.0104, -0.0008, -0.0884], lens: [0.0438, 0.0276, 0.0217], r: 0.0094, spread: -0.05, lean: -0.0009 },
  { name: 'pinky', base: [0.0287, -0.0036, -0.0806], lens: [0.0345, 0.0206, 0.0194], r: 0.0083, spread: -0.12, lean: -0.0016 },
];
/** Thumb: carpometacarpal base, rest direction, nail (dorsal) direction, metacarpal + 2 phalanges. */
export const THUMB = {
  base: [-0.0215, -0.0085, -0.0195], dir: [-0.55, -0.34, -0.77], nail: [-0.72, 0.66, 0.1],
  lens: [0.0450, 0.0330, 0.0285], r: [0.0116, 0.0112, 0.0104],
};

/** Palm cupping (4th / 5th metacarpal arch): roll about `axis` through `pivot`; ring gets half. */
/** counter: share of that roll the ring / pinky undo about their own axis, so their flexion planes stay side by side. */
export const CUP = { pivot: [0.002, 0.004, -0.04], axis: [0.12, 0, -1], ring: 0.5, pinky: 1, counter: 0.65 };

/** Glove cuff rings: z (toward the elbow), half width, half height, centre y. */
export const CUFF = [
  [0.003, 0.0306, 0.0186], [0.010, 0.0311, 0.0194], [0.030, 0.0327, 0.0214],
  [0.050, 0.0355, 0.0241], [0.066, 0.0386, 0.0267], [0.0745, 0.0402, 0.0279], [0.0775, 0.0405, 0.0282],
];
export const CUFF_CY = -0.0003;
/** Strap band around the cuff (z range) and the press-stud on it. */
export const STRAP = { z0: 0.015, z1: 0.032, lift: 0.0016, stud: { x: 0.013, z: 0.0235, r: 0.0042 } };

/** Joint positions along a finger tube (s from the MCP); cached per finger (read-only). */
export function fingerSpan(F) {
  if (F._span) return F._span;
  const J1 = F.lens[0], J2 = J1 + F.lens[1], T = J2 + F.lens[2];
  return (F._span = Object.freeze({ J1, J2, T, rt: F.r * 0.84, circ: 2 * Math.PI * F.r }));
}
let _thumbSpan = null;
export function thumbSpan() {
  if (_thumbSpan) return _thumbSpan;
  const L = THUMB.lens;
  return (_thumbSpan = Object.freeze({ J1: L[0], J2: L[0] + L[1], T: L[0] + L[1] + L[2], rt: THUMB.r[2] * 0.9, circ: 2 * Math.PI * THUMB.r[1] }));
}

/**
 * Glove atlas (reference size 1024 x 1024 px; regions are [x, y, w, h] in px).
 * Tubes (fingers, thumb, cuff, strap): u = around (0 = +X side, 0.25 = dorsal,
 * 0.5 = -X side, 0.75 = palmar), v = along. Palm: u = arc length around the
 * cross-section with the same convention, v = wrist (0) .. distal end (1).
 */
export const GLOVE_ATLAS = {
  W: 1024, H: 1024,
  palm: [0, 0, 660, 360],
  thumb: [664, 0, 256, 360],
  metal: [924, 0, 100, 100],
  fingers: [[0, 364, 208, 372], [212, 364, 208, 372], [424, 364, 208, 372], [636, 364, 208, 372]],
  cuff: [0, 740, 1024, 240],
  strap: [0, 984, 1024, 40],
};
/** Atlas UV (0..1) for a region-local (a, b) in 0..1. */
export function atlasUV(rect, a, b, out) {
  out[0] = (rect[0] + a * rect[2]) / GLOVE_ATLAS.W;
  out[1] = (rect[1] + b * rect[3]) / GLOVE_ATLAS.H;
  return out;
}
