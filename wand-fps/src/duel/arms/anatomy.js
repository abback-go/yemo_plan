// OWNER: duel/arms (grown from src/weapons/anatomy.js). Shared hand anatomy (RIGHT hand, metres) and the glove
// texture atlas layout. Used by hands.js (geometry, skinning, grip solver) and
// glove.js (painter), so UVs and painted details line up.
//
// Hand frame: wrist joint at the origin, fingers toward -Z, back of the hand
// +Y, thumb side -X (the left hand is the mirror image, thumb side +X).

/**
 * Fingers. base = MCP joint centre, lens = phalanx lengths (proximal, middle,
 * distal incl. the rounded tip), r = gloved radius at the knuckle, spread =
 * rest abduction (rad, about +Y). Ring / pinky ride the palm-cupping bones.
 */
export const FINGERS = [
  { name: 'index', base: [-0.0284, -0.0012, -0.0875], lens: [0.0405, 0.0238, 0.0196], r: 0.0093, spread: 0.06 },
  { name: 'middle', base: [-0.0093, 0.0, -0.0912], lens: [0.0445, 0.0274, 0.0206], r: 0.0096, spread: 0.0 },
  { name: 'ring', base: [0.0104, -0.0008, -0.0882], lens: [0.0414, 0.026, 0.0199], r: 0.009, spread: -0.05 },
  { name: 'pinky', base: [0.0283, -0.0036, -0.0802], lens: [0.033, 0.0198, 0.0181], r: 0.0078, spread: -0.12 },
];
/** Finger tubes start this far (s < 0) inside the palm. */
export const FINGER_S0 = -0.016;

/** Thumb: carpometacarpal base, rest direction, nail (dorsal) direction, metacarpal + 2 phalanges. */
export const THUMB = {
  base: [-0.0215, -0.0085, -0.0195], dir: [-0.55, -0.34, -0.77], nail: [-0.72, 0.66, 0.1],
  lens: [0.0445, 0.0335, 0.0265], r: [0.0128, 0.0111, 0.0104], s0: -0.014,
};

/** Palm cupping (4th / 5th metacarpal arch): roll about `axis` through `pivot`; ring gets half. */
/** counter: share of that roll the ring / pinky undo about their own axis, so their flexion planes stay side by side. */
export const CUP = { pivot: [0.002, 0.004, -0.04], axis: [0.12, 0, -1], ring: 0.5, pinky: 1, counter: 0.65 };

/** Palm superellipsoid extent along Z (wrist end .. distal end). */
export const PALM = { zWrist: 0.006, zDistal: -0.098, perimeter: 0.19 };

/** Glove cuff rings: z (toward the elbow), half width, half height, centre y. */
export const CUFF = [
  [-0.008, 0.0300, 0.0184], [-0.002, 0.0312, 0.0194], [0.010, 0.0322, 0.0209], [0.030, 0.0337, 0.0227],
  [0.050, 0.0362, 0.0249], [0.066, 0.0391, 0.0272], [0.0745, 0.0406, 0.0283], [0.0775, 0.0409, 0.0286],
];
export const CUFF_CY = -0.0015;
/** Strap band around the cuff (z range) and the press-stud on it. */
export const STRAP = { z0: 0.015, z1: 0.032, lift: 0.0016, stud: { x: 0.013, z: 0.0235, r: 0.0042 } };

/** Joint positions along a finger tube (s from the MCP); cached per finger (read-only). */
export function fingerSpan(F) {
  if (F._span) return F._span;
  const J1 = F.lens[0], J2 = J1 + F.lens[1], T = J2 + F.lens[2];
  return (F._span = Object.freeze({ J1, J2, T, rt: F.r * 0.8, circ: 2 * Math.PI * F.r }));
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

// ---------------------------------------------------------------- palm surface
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const ss = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const g2 = (d, s) => Math.exp(-(d * d) / (s * s));
const se = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);
/** Palm surface at (t: wrist 0 .. distal 1, ph: angle about Z, 0 = +X, PI/2 = dorsal). Returns zn. */
export function palmPoint(t, ph, out) {
  const lat = (t - 0.5) * Math.PI;
  const zc = (PALM.zWrist + PALM.zDistal) / 2, D = (PALM.zWrist - PALM.zDistal) / 2;
  const z = zc - D * se(Math.sin(lat), 0.42);
  const ring = Math.pow(Math.max(0, Math.cos(lat)), 0.42);
  const zn = (PALM.zWrist - z) / (PALM.zWrist - PALM.zDistal);
  const W = 0.0312 + (0.0425 - 0.0312) * ss(0.0, 0.72, zn) - 0.0012 * ss(0.85, 1, zn);
  const Hd = 0.0112 - 0.0024 * ss(0.3, 1, zn), Hp = 0.0125 - 0.0004 * ss(0.3, 1, zn);
  const c = Math.cos(ph), s = Math.sin(ph);
  const x = W * se(c, 0.5) * ring;
  let y = (s >= 0 ? Hd : Hp) * se(s, 0.62) * ring;
  const xn = x / W;
  if (y > 0) y *= 1 + 0.2 * (1 - xn * xn);
  const md = s > 0 ? Math.pow(s, 0.6) : 0, mp = s < 0 ? Math.pow(-s, 0.7) : 0;
  const mr = c < 0 ? -c : 0, mu = c > 0 ? c : 0;
  let dx = 0, dy = 0;
  // thenar (thumb ball) + radial edge fullness
  dy -= 0.0088 * g2(x + 0.0245, 0.0135) * g2(z + 0.034, 0.022) * mp;
  dx -= 0.0038 * mr * mr * g2(z + 0.036, 0.024) * ring;
  // hypothenar
  dy -= 0.0058 * g2(x - 0.029, 0.011) * g2(z + 0.038, 0.026) * mp;
  dx += 0.002 * mu * mu * g2(z + 0.04, 0.028) * ring;
  // distal palm pads under the knuckles, central hollow
  for (const F of FINGERS) dy -= 0.0032 * g2(x - F.base[0], 0.0085) * g2(z - (F.base[2] + 0.008), 0.0085) * mp;
  dy += 0.0022 * g2(x + 0.004, 0.016) * g2(z + 0.056, 0.018) * mp;
  // dorsal: metacarpal heads (knuckles) with valleys between them, extensor tendons fanning
  // from the knuckles toward the wrist, first dorsal interosseous
  const kh = [0.0072, 0.0078, 0.0065, 0.0052];
  FINGERS.forEach((F, i) => {
    dy += kh[i] * g2(x - F.base[0], 0.0058) * g2(z - (F.base[2] + 0.001), 0.0064) * md;
    dy += 0.0012 * g2(x - F.base[0] * (0.5 + 0.5 * zn), 0.0024) * ss(0.15, 0.45, zn) * (1 - ss(0.82, 0.9, zn)) * md;
    if (i < 3) {
      const G = FINGERS[i + 1];
      dy -= 0.0015 * g2(x - (F.base[0] + G.base[0]) / 2, 0.0042) * g2(z - ((F.base[2] + G.base[2]) / 2 + 0.003), 0.009) * md;
    }
  });
  dy += 0.0016 * g2(x + 0.034, 0.01) * g2(z + 0.055, 0.014) * md;
  out.set(x + dx, y + dy, z);
  return zn;
}
