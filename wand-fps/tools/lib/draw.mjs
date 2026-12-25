// Tiny software drawing on pngjs images: 5x7 bitmap text, lines, discs, boxes.
// ASCII only (identifiers, numbers); other characters are drawn as a small box.
import { blank } from './png.mjs';

// 5 column bytes per glyph, bit 0 = top row, ASCII 0x20..0x7e
const FONT = Buffer.from((
  '0000000000' + '00005f0000' + '0007000700' + '147f147f14' + '242a7f2a12' + '2313086462' + '3649562050' + '0008070300' + '001c224100' + '0041221c00' + '2a1c7f1c2a' + '08083e0808' + '0080703000' + '0808080808' + '0000606000' + '2010080402' +
  '3e5149453e' + '00427f4000' + '7249494946' + '2141494d33' + '1814127f10' + '2745454539' + '3c4a494931' + '4121110907' + '3649494936' + '464949291e' + '0000140000' + '0040340000' + '0008142241' + '1414141414' + '0041221408' + '0201590906' +
  '3e415d594e' + '7c1211127c' + '7f49494936' + '3e41414122' + '7f4141413e' + '7f49494941' + '7f09090901' + '3e41415173' + '7f0808087f' + '00417f4100' + '2040413f01' + '7f08142241' + '7f40404040' + '7f021c027f' + '7f0408107f' + '3e4141413e' +
  '7f09090906' + '3e4151215e' + '7f09192946' + '2649494932' + '03017f0103' + '3f4040403f' + '1f2040201f' + '3f4038403f' + '6314081463' + '0304780403' + '6159494d43' + '007f414141' + '0204081020' + '004141417f' + '0402010204' + '4040404040' +
  '0003070800' + '2054547840' + '7f28444438' + '3844444428' + '384444287f' + '3854545418' + '00087e0902' + '18a4a49c78' + '7f08040478' + '00447d4000' + '2040403d00' + '7f10284400' + '00417f4000' + '7c04780478' + '7c08040478' + '3844444438' +
  'fc18242418' + '18242418fc' + '7c08040408' + '4854545424' + '04043f4424' + '3c4040207c' + '1c2040201c' + '3c4030403c' + '4428102844' + '4c9090907c' + '4464544c44' + '0008364100' + '0000770000' + '0041360800' + '0201020402'
), 'hex');

export const CHAR_W = 6, CHAR_H = 8;
export const textWidth = (s, scale = 2) => String(s).length * CHAR_W * scale;

export function px(img, x, y, c, a = 1) {
  x |= 0; y |= 0;
  if (x < 0 || y < 0 || x >= img.width || y >= img.height) return;
  const o = (y * img.width + x) * 4, d = img.data;
  if (a >= 1) { d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; } else {
    d[o] += (c[0] - d[o]) * a; d[o + 1] += (c[1] - d[o + 1]) * a; d[o + 2] += (c[2] - d[o + 2]) * a;
  }
  d[o + 3] = 255;
}

export function box(img, x, y, w, h, c, a = 1) {
  const x0 = Math.max(0, x | 0), y0 = Math.max(0, y | 0), x1 = Math.min(img.width, (x + w) | 0), y1 = Math.min(img.height, (y + h) | 0);
  for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) px(img, xx, yy, c, a);
}

export function text(img, s, x, y, c = [235, 235, 235], scale = 2) {
  s = String(s);
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i), ox = x + i * CHAR_W * scale;
    if (code < 0x20 || code > 0x7e) { box(img, ox, y + 2 * scale, 4 * scale, 4 * scale, c, 0.5); continue; }
    const g = (code - 0x20) * 5;
    for (let cx = 0; cx < 5; cx++) {
      const bits = FONT[g + cx];
      for (let cy = 0; cy < 8; cy++) if (bits & (1 << cy)) box(img, ox + cx * scale, y + cy * scale, scale, scale, c);
    }
  }
  return x + textWidth(s, scale);
}

/** Anti-aliased disc (or ring when `inner` > 0). */
export function disc(img, x, y, r, c, a = 1, inner = 0) {
  for (let yy = Math.floor(y - r - 1); yy <= y + r + 1; yy++) for (let xx = Math.floor(x - r - 1); xx <= x + r + 1; xx++) {
    const d = Math.hypot(xx + 0.5 - x, yy + 0.5 - y);
    let v = Math.min(1, Math.max(0, r + 0.5 - d));
    if (inner > 0) v *= Math.min(1, Math.max(0, d - inner + 0.5));
    if (v > 0) px(img, xx, yy, c, v * a);
  }
}

export function line(img, x0, y0, x1, y1, c, w = 1.5, a = 1) {
  const L = Math.hypot(x1 - x0, y1 - y0);
  if (!(L < 1e5)) return;
  const nx = L ? (x1 - x0) / L : 0, ny = L ? (y1 - y0) / L : 0, h = w / 2;
  const ax = Math.max(0, Math.floor(Math.min(x0, x1) - h - 1)), bx = Math.min(img.width - 1, Math.ceil(Math.max(x0, x1) + h + 1));
  const ay = Math.max(0, Math.floor(Math.min(y0, y1) - h - 1)), by = Math.min(img.height - 1, Math.ceil(Math.max(y0, y1) + h + 1));
  for (let y = ay; y <= by; y++) for (let x = ax; x <= bx; x++) {
    const dx = x + 0.5 - x0, dy = y + 0.5 - y0, u = Math.min(L, Math.max(0, dx * nx + dy * ny));
    const d = Math.hypot(dx - nx * u, dy - ny * u), v = Math.min(1, Math.max(0, h + 0.5 - d));
    if (v > 0) px(img, x, y, c, v * a);
  }
}

/** Greedy word wrap for the bitmap font. */
export function wrap(words, sep, width, scale = 2) {
  const max = Math.max(8, Math.floor(width / (CHAR_W * scale))), out = [];
  let cur = '';
  for (let w of words) {
    if (w.length > max) w = w.slice(0, max);
    if (!cur) cur = w; else if (cur.length + sep.length + w.length <= max) cur += sep + w; else { out.push(cur); cur = w; }
  }
  if (cur) out.push(cur);
  return out;
}

export function crop(src, x, y, w, h) {
  const out = blank(w, h, [0, 0, 0, 255]);
  for (let yy = 0; yy < h; yy++) {
    const sy = yy + y; if (sy < 0 || sy >= src.height) continue;
    const x0 = Math.max(0, -x), x1 = Math.min(w, src.width - x);
    if (x1 > x0) src.data.copy(out.data, (yy * w + x0) * 4, (sy * src.width + x + x0) * 4, (sy * src.width + x + x1) * 4);
  }
  return out;
}

/** Speed ramp for motion paths: 0 blue → green → yellow → red 1. */
export function ramp(u) {
  const S = [[70, 130, 255], [60, 220, 200], [120, 235, 80], [255, 220, 50], [255, 90, 40]];
  const x = Math.min(1, Math.max(0, u)) * (S.length - 1), i = Math.min(S.length - 2, Math.floor(x)), f = x - i;
  return S[i].map((v, k) => Math.round(v + (S[i + 1][k] - v) * f));
}
