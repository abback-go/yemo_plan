// PNG helpers: read/write, exact per-pixel diff, downscale, side-by-side, contact sheet.
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
export const { PNG } = require('pngjs');

export function readPng(file) { return PNG.sync.read(fs.readFileSync(file)); }
export function writePng(file, png) { fs.writeFileSync(file, PNG.sync.write(png)); }
export function blank(w, h, rgba = [0, 0, 0, 255]) {
  const p = new PNG({ width: w, height: h });
  for (let i = 0; i < w * h; i++) p.data.set(rgba, i * 4);
  return p;
}

/** Exact per-pixel comparison. Returns stats and an optional diff image. */
export function diffPng(a, b, { makeImage = true } = {}) {
  if (a.width !== b.width || a.height !== b.height) {
    return { sizeMismatch: true, differing: Infinity, total: a.width * a.height, maxDelta: 255, image: null };
  }
  const n = a.width * a.height;
  let differing = 0, maxDelta = 0, sumDelta = 0;
  const img = makeImage ? new PNG({ width: a.width, height: a.height }) : null;
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const d = Math.max(Math.abs(a.data[o] - b.data[o]), Math.abs(a.data[o + 1] - b.data[o + 1]), Math.abs(a.data[o + 2] - b.data[o + 2]), Math.abs(a.data[o + 3] - b.data[o + 3]));
    if (d) { differing++; sumDelta += d; if (d > maxDelta) maxDelta = d; }
    if (img) {
      const g = (a.data[o] * 0.3 + a.data[o + 1] * 0.59 + a.data[o + 2] * 0.11) * 0.25;
      if (d) { img.data[o] = 255; img.data[o + 1] = Math.max(0, 255 - d * 4); img.data[o + 2] = 0; }
      else { img.data[o] = g; img.data[o + 1] = g; img.data[o + 2] = g; }
      img.data[o + 3] = 255;
    }
  }
  return { differing, total: n, maxDelta, meanDelta: differing ? sumDelta / differing : 0, image: img };
}

/** Box-filter downscale to (w,h). */
export function resize(src, w, h) {
  const dst = new PNG({ width: w, height: h });
  const sx = src.width / w, sy = src.height / h;
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * sy), y1 = Math.max(y0 + 1, Math.floor((y + 1) * sy));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * sx), x1 = Math.max(x0 + 1, Math.floor((x + 1) * sx));
      let r = 0, g = 0, b = 0, a = 0, c = 0;
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) {
        const o = (yy * src.width + xx) * 4;
        r += src.data[o]; g += src.data[o + 1]; b += src.data[o + 2]; a += src.data[o + 3]; c++;
      }
      const o = (y * w + x) * 4;
      dst.data[o] = r / c; dst.data[o + 1] = g / c; dst.data[o + 2] = b / c; dst.data[o + 3] = a / c;
    }
  }
  return dst;
}

export function blit(dst, src, dx, dy) {
  for (let y = 0; y < src.height; y++) {
    const ty = y + dy; if (ty < 0 || ty >= dst.height) continue;
    for (let x = 0; x < src.width; x++) {
      const tx = x + dx; if (tx < 0 || tx >= dst.width) continue;
      const s = (y * src.width + x) * 4, d = (ty * dst.width + tx) * 4;
      dst.data[d] = src.data[s]; dst.data[d + 1] = src.data[s + 1]; dst.data[d + 2] = src.data[s + 2]; dst.data[d + 3] = 255;
    }
  }
}

/** Two images side by side (each scaled to cellW), separated by a gap. */
export function sideBySide(a, b, cellW = 960, gap = 12) {
  const cellH = Math.round(a.height * (cellW / a.width));
  const out = blank(cellW * 2 + gap, cellH, [255, 255, 255, 255]);
  blit(out, resize(a, cellW, cellH), 0, 0);
  blit(out, resize(b, cellW, cellH), cellW + gap, 0);
  return out;
}

/** Grid of frames (row-major), each scaled to cellW. */
export function contactSheet(images, cols = 3, cellW = 640, gap = 6) {
  const cellH = Math.round(images[0].height * (cellW / images[0].width));
  const rows = Math.ceil(images.length / cols);
  const out = blank(cols * cellW + (cols - 1) * gap, rows * cellH + (rows - 1) * gap, [255, 255, 255, 255]);
  images.forEach((im, i) => blit(out, resize(im, cellW, cellH), (i % cols) * (cellW + gap), Math.floor(i / cols) * (cellH + gap)));
  return out;
}
