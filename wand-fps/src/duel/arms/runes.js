// OWNER: duel/arms. The fourteen runes of the fuller: our own signs, drawn as strokes in a cell
// 6.8 mm wide and 20 mm tall, stored as one strip of distances (R8, 0.5 = edge, +-2 mm).
import * as THREE from 'three';

export const RUNES = 14;
const W = 48, H = 128, MM_X = 6.8, MM_Y = 20;
const arc = (cx, cy, r, a0, a1, n = 9) => Array.from({ length: n + 1 }, (_, i) => { const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });
const ring = (cx, cy, r) => arc(cx, cy, r, 0, 360, 14);
const dia = (cx, cy, x, y) => [[cx, cy - y], [cx + x, cy], [cx, cy + y], [cx - x, cy], [cx, cy - y]];

// strokes in millimetres: x -2.4..2.4, y 1..19 (from the guard toward the tip)
const G = [
  [[[0, 1.5], [0, 18.5]], dia(0, 7, 2.1, 3.2), [[-1.8, 15.6], [0, 13], [1.8, 15.6]]],
  [[[-1.7, 1.5], [-1.7, 12.5], [1.7, 18.5]], [[1.7, 1.5], [1.7, 9], [-1.7, 5]]],
  [ring(0, 5.4, 2.1), [[0, 7.5], [0, 18.5]], [[-2, 12.2], [2, 14.6]]],
  [[[-2, 1.6], [2, 7.4], [-2, 13.2], [0.6, 17]], [[0, 18.5], [0, 10.6]]],
  [[[0, 1.5], [0, 18.5]], arc(0, 12.6, 2.2, 200, 340), arc(0, 7.2, 2.2, 20, 160)],
  [[[-1.9, 18.4], [-1.9, 7], [0, 1.5], [1.9, 7], [1.9, 18.4]], [[0, 9.5], [0, 14.5]]],
  [dia(0, 14.6, 1.9, 3.6), [[0, 11], [0, 1.5]], [[-2, 5.8], [0, 3.6], [2, 5.8]]],
  [[[1.9, 1.5], [-1.9, 6.4], [1.9, 11.2], [-1.9, 16], [-1.9, 18.5]]],
  [[[-1.6, 1.5], [-1.6, 18.5]], [[1.6, 1.5], [1.6, 18.5]], [[-1.6, 6], [1.6, 9.2]], [[-1.6, 11], [1.6, 14.2]]],
  [arc(0, 5, 2.2, 180, 360), [[-2.2, 5], [-2.2, 9.5], [2.2, 13.4], [2.2, 18.4]], ring(0, 9.9, 0.55)],
  [[[0, 1.5], [0, 18.5]], [[-2.1, 3.4], [0, 6.8], [2.1, 3.4]], [[-2.1, 9.2], [0, 12.6], [2.1, 9.2]]],
  [ring(0, 14.6, 2.1), ring(0, 14.6, 0.5), [[0, 12.5], [0, 1.5]], [[0, 5.2], [2, 2.4]]],
  [[[-2, 1.5], [2, 9.8], [-2, 18.5]], [[2, 1.5], [-2, 9.8], [2, 18.5]]],
  [[[0, 1.5], [0, 7.4]], dia(0, 11.4, 2.3, 4), [[0, 15.4], [0, 18.5]], ring(0, 11.4, 0.7)],
];

export function runeTexture() {
  const TW = W * RUNES, d = new Uint8Array(TW * H);
  const seg = (px, py, a, b) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.min(1, Math.max(0, ((px - a[0]) * dx + (py - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(a[0] + dx * t - px, a[1] + dy * t - py);
  };
  for (let g = 0; g < RUNES; g++) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const px = ((x + 0.5) / W - 0.5) * MM_X, py = ((y + 0.5) / H) * MM_Y;
    let m = 9;
    for (const s of G[g]) for (let i = 0; i < s.length - 1; i++) m = Math.min(m, seg(px, py, s[i], s[i + 1]));
    // chisel cut: strokes widen a little toward the middle of the sign
    const w = 0.3 + 0.1 * Math.sin((Math.PI * py) / MM_Y);
    d[y * TW + g * W + x] = Math.max(0, Math.min(255, Math.round(((m - w) / 4 + 0.5) * 255)));
  }
  const t = new THREE.DataTexture(d, TW, H, THREE.RedFormat, THREE.UnsignedByteType);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.unpackAlignment = 1; t.anisotropy = 8; t.name = 'duel_runes'; t.needsUpdate = true;
  return t;
}
