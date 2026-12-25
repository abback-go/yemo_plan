// OWNER: duel/arms. The seven runes of the sword: our own signs, built from rings, crescents and staves
// (the same linked rings as the guard and the gloves). Each exists twice in one strip of distances
// (R8, 0.5 = edge, +-2 mm): long, 36 mm for the fuller of the blade, and as a squat seal for the ring sight.
// They are few and bold because they must be told apart from a fighting pose: strokes 1.5 mm wide are two
// pixels in a 720 line picture at the root of the blade.
import * as THREE from 'three';

export const RUNES = 7;
/** Cells in mm: blade sign (across, along), seal (round the ring, out from its middle). */
export const SIGN = { w: 8, h: 36 }, SEAL = { w: 9.6, h: 5.6 };
const PX = 64, SIGN_PX = 208, GAP_PX = 8, SEAL_PX = 40;
/** Rows of the strip: signs from v 0 to SIGN_V, seals from SEAL_V to 1. */
export const SHEET = { h: SIGN_PX + GAP_PX + SEAL_PX, signV: SIGN_PX / (SIGN_PX + GAP_PX + SEAL_PX), sealV: (SIGN_PX + GAP_PX) / (SIGN_PX + GAP_PX + SEAL_PX) };

const oval = (cx, cy, rx, ry, a0 = 0, a1 = 360, n = 22) => Array.from({ length: n + 1 }, (_, i) => { const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180; return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]; });
const dot = (x, y) => [[x - 0.01, y], [x + 0.01, y]];

// strokes in millimetres, x -2.8..2.8, y 1.5..34.5 (from the guard toward the tip)
const SIGNS = [
  [oval(0, 9, 2.7, 6.6), [[0, 15.6], [0, 34.4]]],                                                      // ring on a staff
  [oval(-3.4, 18, 3.0, 17, -72, 72), oval(3.4, 18, 3.0, 17, 108, 252)],                                // two crescents back to back
  [[[0, 1.6], [0, 15]], [[-2.8, 34.2], [-2.5, 22], [0, 15], [2.5, 22], [2.8, 34.2]], dot(0, 27)],     // fork that holds a spark
  [oval(0, 11.6, 2.7, 9.6), oval(0, 24.4, 2.7, 9.6)],                                                  // linked rings
  [[[2.7, 1.8], [-2.7, 12.4], [2.7, 23], [-2.7, 34.2]]],                                               // the stream
  [[[-2.8, 34.2], [-2.8, 9]], oval(0, 9, 2.8, 7.2, 180, 360), [[2.8, 9], [2.8, 34.2]], [[0, 16], [0, 34.2]]],   // gate
  [oval(0, 18, 2.8, 16.4), dot(0, 18)],                                                                // the eye
];
// the same signs squat: x -4..4 round the ring, y -2..2 outward
const SEALS = [
  [oval(-1.9, 0, 1.7, 1.7), [[-0.2, 0], [3.9, 0]]],
  [oval(-3.3, 0, 2.7, 3.2, -40, 40), oval(3.3, 0, 2.7, 3.2, 140, 220)],
  [[[-3.8, 0], [-0.6, 0]], [[3.4, -1.8], [0.9, -1.4], [-0.6, 0], [0.9, 1.4], [3.4, 1.8]]],
  [oval(-1.35, 0, 1.9, 1.75), oval(1.35, 0, 1.9, 1.75)],
  [[[-3.6, -1.7], [-1.2, 1.7], [1.2, -1.7], [3.6, 1.7]]],
  [[[3.6, -1.7], [-1.4, -1.7]], oval(-1.4, 0, 1.7, 1.7, 90, 270), [[-1.4, 1.7], [3.6, 1.7]], [[0.2, 0], [3.6, 0]]],
  [oval(0, 0, 3.7, 1.8), dot(0, 0)],
];

export function runeTexture() {
  const TW = PX * RUNES, d = new Uint8Array(TW * SHEET.h).fill(255);
  const seg = (px, py, a, b) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.min(1, Math.max(0, ((px - a[0]) * dx + (py - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(a[0] + dx * t - px, a[1] + dy * t - py);
  };
  const draw = (set, row, rows, w, h, y0, half) => {
    for (let g = 0; g < RUNES; g++) for (let y = 0; y < rows; y++) for (let x = 0; x < PX; x++) {
      const px = ((x + 0.5) / PX - 0.5) * w, py = ((y + 0.5) / rows) * h + y0;
      let m = 9;
      for (const s of set[g]) for (let i = 0; i < s.length - 1; i++) m = Math.min(m, seg(px, py, s[i], s[i + 1]));
      d[(row + y) * TW + g * PX + x] = Math.max(0, Math.min(255, Math.round(((m - half) / 4 + 0.5) * 255)));
    }
  };
  draw(SIGNS, 0, SIGN_PX, SIGN.w, SIGN.h, 0, 0.78);
  draw(SEALS, SIGN_PX + GAP_PX, SEAL_PX, SEAL.w, SEAL.h, -SEAL.h / 2, 0.52);
  const t = new THREE.DataTexture(d, TW, SHEET.h, THREE.RedFormat, THREE.UnsignedByteType);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.unpackAlignment = 1; t.anisotropy = 8; t.name = 'duel_runes'; t.needsUpdate = true;
  return t;
}
