#!/usr/bin/env node
// Dev-only: run texture generators in node, time them and write preview
// sheets (albedo | normal | roughness/metal | AO | lit | 2x2 tiling).
//   node src/materials/dev/preview.mjs [names,comma] [--q 1] [--out DIR]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { GENERATORS, generate } from '../gen/index.js';

const require = createRequire(import.meta.url);
const { PNG } = require('pngjs');

const args = process.argv.slice(2);
const names = (args.find((a) => !a.startsWith('--')) || Object.keys(GENERATORS).join(',')).split(',');
const qi = args.indexOf('--q'); const q = qi >= 0 ? +args[qi + 1] : 1;
const oi = args.indexOf('--out'); const out = oi >= 0 ? args[oi + 1] : '.tmp/matprev';
fs.mkdirSync(out, { recursive: true });

const toLin = (c) => Math.pow(c / 255, 2.2);
const toS = (c) => Math.round(255 * Math.pow(Math.max(0, Math.min(1, c)), 1 / 2.2));

let total = 0;
for (const name of names) {
  const t0 = performance.now();
  const r = generate(name, q);
  const dt = performance.now() - t0; total += dt;
  const { w, h, alb, nrm } = r;
  const P = 6; // panels
  const S = Math.min(512, w); const sc = w / S; const SH = Math.round(h / sc);
  const png = new PNG({ width: S * P, height: SH });
  const L = [-0.55, 0.45, 0.70]; const ll = Math.hypot(...L); L[0] /= ll; L[1] /= ll; L[2] /= ll;
  for (let y = 0; y < SH; y++) for (let x = 0; x < S; x++) {
    const sx = Math.floor(x * sc), sy = h - 1 - Math.floor(y * sc); // flip: row0 = bottom
    const i = (sy * w + sx) * 4;
    const nx = nrm[i] / 127.5 - 1, ny = nrm[i + 1] / 127.5 - 1, nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
    const put = (panel, r_, g_, b_) => { const o = (y * S * P + panel * S + x) * 4; png.data[o] = r_; png.data[o + 1] = g_; png.data[o + 2] = b_; png.data[o + 3] = 255; };
    put(0, alb[i], alb[i + 1], alb[i + 2]);
    put(1, (nx * 0.5 + 0.5) * 255, (ny * 0.5 + 0.5) * 255, nz * 255);
    put(2, nrm[i + 2], nrm[i + 2], Math.max(nrm[i + 2], nrm[i + 3]));
    put(3, alb[i + 3], alb[i + 3], alb[i + 3]);
    const nl = Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]);
    const ao = alb[i + 3] / 255;
    const rough = nrm[i + 2] / 255, metal = nrm[i + 3] / 255;
    // crude spec: blinn with view = +z
    const hx = L[0], hy = L[1], hz = L[2] + 1; const hl = Math.hypot(hx, hy, hz);
    const nh = Math.max(0, (nx * hx + ny * hy + nz * hz) / hl);
    const a2 = Math.max(0.002, rough * rough * rough * rough);
    const d = a2 / (Math.PI * Math.pow(nh * nh * (a2 - 1) + 1, 2));
    const f0 = metal > 0.5 ? 1 : 0.04;
    const spec = Math.min(4, d * 0.25) * nl;
    const lit = (c) => { const al = toLin(c); return toS(al * (1 - metal) * (0.06 * ao + nl * 0.9) + spec * (metal > 0.5 ? al : f0)); };
    put(4, lit(alb[i]), lit(alb[i + 1]), lit(alb[i + 2]));
    // 2x2 tiling (half res)
    const tx = Math.floor((x * 2 * sc) % w), ty = h - 1 - Math.floor((y * 2 * sc) % h);
    const j = (ty * w + tx) * 4;
    put(5, alb[j], alb[j + 1], alb[j + 2]);
  }
  // 1:1 crop (top-left 384px): albedo | lit
  const C = Math.min(384, w, h);
  const crop = new PNG({ width: C * 2, height: C });
  for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) {
    const i = ((h - 1 - y) * w + x) * 4;
    const nx = nrm[i] / 127.5 - 1, ny = nrm[i + 1] / 127.5 - 1, nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
    const nl = Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]);
    const ao = alb[i + 3] / 255, metal = nrm[i + 3] / 255;
    const o1 = (y * C * 2 + x) * 4, o2 = o1 + C * 4;
    for (let c = 0; c < 3; c++) {
      crop.data[o1 + c] = alb[i + c];
      crop.data[o2 + c] = toS(toLin(alb[i + c]) * (metal > 0.5 ? 0.6 : 1) * (0.06 * ao + nl * 0.9));
    }
    crop.data[o1 + 3] = 255; crop.data[o2 + 3] = 255;
  }
  fs.writeFileSync(path.join(out, `${name}_crop.png`), PNG.sync.write(crop));
  const f = path.join(out, `${name}.png`);
  fs.writeFileSync(f, PNG.sync.write(png));
  console.log(`${name.padEnd(24)} ${w}x${h} ${dt.toFixed(0).padStart(6)} ms -> ${f}`);
}
console.log(`total ${total.toFixed(0)} ms`);
