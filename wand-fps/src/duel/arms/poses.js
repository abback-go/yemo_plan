// OWNER: duel/arms. Finger poses of the duel.
// Pose = { f: [[mcp, pip, dip, spread] x4 index..pinky], t: [flex0, yaw, roll, flex1, flex2], c: cup },
// radians, flexion positive toward the palm, spread positive toward the thumb side. Values are shared by both
// hands. `grip`, `gripReverse`, `gripLoose`, `gripOpen` are filled in at boot by the grip solver.
export const POSES = {
  // ---- at rest: every finger a little more curled than its neighbour, the little finger trails
  relaxed: { f: [[0.26, 0.34, 0.16, 0.0], [0.38, 0.44, 0.22, 0.0], [0.5, 0.54, 0.28, 0.0], [0.58, 0.6, 0.34, -0.03]], t: [0.12, -0.24, 0.1, 0.26, 0.18], c: 0.1 },
  // ---- casting hand
  /** Open toward the enemy: index and middle lead, ring and little finger fold away; the palm shows. */
  open: { f: [[-0.12, 0.2, 0.1, 0.12], [0.06, 0.3, 0.14, 0.02], [0.3, 0.46, 0.22, -0.06], [0.44, 0.52, 0.28, -0.2]], t: [-0.14, 0.1, 0.06, 0.06, 0.04], c: 0.06 },
  /** Index out, the others curled under the thumb. */
  point: { f: [[0.05, 0.1, 0.05, 0.02], [1.28, 1.52, 0.78, 0], [1.4, 1.58, 0.82, 0], [1.46, 1.52, 0.8, -0.02]], t: [0.35, -0.15, 0.05, 0.25, 0.4], c: 0.22 },
  /** Claw under load: knuckles bent back, last joints hooked, everything spread and hard. */
  claw: { f: [[-0.16, 1.02, 0.72, 0.17], [-0.06, 1.08, 0.74, 0.03], [0.02, 1.1, 0.76, -0.08], [0.1, 1.04, 0.74, -0.24]], t: [0.06, 0.16, 0.12, 0.46, 0.62], c: 0.02 },
  /** Two fingers lead the line (index and middle together), ring and little finger fold, thumb rests on them. */
  guide: { f: [[0.02, 0.12, 0.06, -0.03], [0.08, 0.16, 0.08, 0.03], [1.3, 1.52, 0.78, 0], [1.4, 1.48, 0.76, -0.02]], t: [0.5, -0.24, 0.25, 0.33, 0.4], c: 0.24 },
  /** Cupped round something that pushes back: a hollow, all tips the same distance from its middle. */
  compress: { f: [[0.62, 0.74, 0.4, 0.13], [0.6, 0.8, 0.44, 0.02], [0.64, 0.8, 0.44, -0.08], [0.72, 0.76, 0.4, -0.2]], t: [0.2, 0.16, 0.06, 0.32, 0.26], c: 0.3 },
  /** Arm thrown back to balance a lunge: fingers fanned, wrist alive, little finger high. */
  balance: { f: [[0.34, 0.3, 0.14, 0.07], [0.2, 0.28, 0.14, 0.02], [0.08, 0.26, 0.12, -0.07], [-0.1, 0.24, 0.12, -0.22]], t: [-0.04, 0.02, 0.04, 0.1, 0.1], c: 0 },
  /** Fist. */
  clench: { f: [[1.42, 1.66, 0.92, 0], [1.48, 1.68, 0.95, 0], [1.52, 1.66, 0.95, 0], [1.56, 1.62, 0.92, 0]], t: [0.4, 0.46, 0.77, 0.7, 0.93], c: 0.3 },
  /** Supporting the sword hand from below: a shallow shelf, thumb along the side. */
  steady: { f: [[0.5, 0.56, 0.3, 0.03], [0.56, 0.62, 0.34, 0], [0.62, 0.66, 0.36, -0.02], [0.7, 0.7, 0.4, -0.06]], t: [0.16, -0.14, 0.06, 0.2, 0.16], c: 0.18 },
  // ---- in between
  cast: { f: [[0.1, 0.32, 0.15, 0.09], [0.24, 0.4, 0.18, 0.02], [0.42, 0.52, 0.24, -0.05], [0.56, 0.58, 0.3, -0.15]], t: [-0.02, -0.04, 0.06, 0.14, 0.1], c: 0.1 },
  flat: { f: [[0.02, 0.05, 0.02, 0.04], [0.0, 0.04, 0.02, 0], [0.03, 0.06, 0.03, -0.02], [0.08, 0.1, 0.05, -0.06]], t: [-0.1, -0.16, 0, 0.04, 0.02], c: 0.02 },
  /** Everything flung open at the end of a throw. */
  release: { f: [[-0.2, 0.08, 0.02, 0.17], [-0.24, 0.06, 0.02, 0.04], [-0.18, 0.1, 0.04, -0.09], [-0.1, 0.14, 0.06, -0.26]], t: [-0.26, 0.26, 0.04, -0.06, -0.1], c: -0.02 },
};

export function lerpPose(a, b, t, out) {
  out = out || { f: [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], t: [0, 0, 0, 0, 0], c: 0 };
  for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) out.f[i][k] = a.f[i][k] + (b.f[i][k] - a.f[i][k]) * t;
  for (let k = 0; k < 5; k++) out.t[k] = a.t[k] + (b.t[k] - a.t[k]) * t;
  const ca = a.c || 0, cb = b.c || 0;
  out.c = ca + (cb - ca) * t;
  return out;
}
export function copyPose(a, out) { return lerpPose(a, a, 0, out); }
