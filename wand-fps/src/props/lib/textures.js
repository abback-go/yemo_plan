// OWNER: props. Procedural textures for props-only surfaces that have no
// catalogue material: a foliage atlas (yew sprays, grass tufts, boxwood,
// herbs), a cobweb sheet, yew bark and glowing brazier coals. Packed with the
// materials system's T0/T1 convention (src/materials/gen/lib.js pack()) so the
// derived materials can SHARE the existing shader programs (see mats.js).
import * as THREE from 'three';
import { surface, pack, fbm, voronoi, hex, clamp01, lerp, sstep, texSize, rngFor } from '../../materials/gen/lib.js';

const TAU = Math.PI * 2;

/** Composite an anti-aliased capsule (x0,y0)-(x1,y1) radius r0->r1 into s ('over'). */
function paint(s, x0, y0, x1, y1, r0, r1, col, hgt, ridge = 0, clip = null) {
  const { w, h } = s;
  const r = Math.max(r0, r1);
  const minx = Math.max(clip ? clip[0] : 0, Math.floor(Math.min(x0, x1) - r - 1)), maxx = Math.min(clip ? clip[2] - 1 : w - 1, Math.ceil(Math.max(x0, x1) + r + 1));
  const miny = Math.max(clip ? clip[1] : 0, Math.floor(Math.min(y0, y1) - r - 1)), maxy = Math.min(clip ? clip[3] - 1 : h - 1, Math.ceil(Math.max(y0, y1) + r + 1));
  const dx = x1 - x0, dy = y1 - y0, ll = dx * dx + dy * dy || 1e-9;
  for (let y = miny; y <= maxy; y++) for (let x = minx; x <= maxx; x++) {
    const px = x + 0.5 - x0, py = y + 0.5 - y0;
    let t = (px * dx + py * dy) / ll; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = px - dx * t, ey = py - dy * t, d = Math.sqrt(ex * ex + ey * ey);
    const rr = r0 + (r1 - r0) * t;
    const a = clamp01(rr - d + 0.5);
    if (a <= 0) continue;
    const o = y * w + x;
    const prof = rr > 0 ? 1 - (d / (rr + 0.5)) ** 2 : 0;
    s.R[o] = s.R[o] * (1 - a) + col[0] * a;
    s.G[o] = s.G[o] * (1 - a) + col[1] * a;
    s.B[o] = s.B[o] * (1 - a) + col[2] * a;
    s.H[o] = s.H[o] * (1 - a) + (hgt + ridge * Math.max(0, prof)) * a;
    if (s.A[o] < a) s.A[o] = a;
  }
}
/** Ellipse leaf (centre, half length/width, angle) with a midrib. */
function leaf(s, cx, cy, hl, hw, ang, col, hgt, clip) {
  const { w } = s;
  const c = Math.cos(ang), sn = Math.sin(ang), R = Math.max(hl, hw) + 1.5;
  const x0 = Math.max(clip[0], Math.floor(cx - R)), x1 = Math.min(clip[2] - 1, Math.ceil(cx + R));
  const y0 = Math.max(clip[1], Math.floor(cy - R)), y1 = Math.min(clip[3] - 1, Math.ceil(cy + R));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const px = x + 0.5 - cx, py = y + 0.5 - cy;
    const u = (px * c + py * sn) / hl, v = (-px * sn + py * c) / hw;
    // pointed tip: width shrinks toward +u
    const wq = 1 - Math.max(0, u) * 0.35;
    const d = u * u + (v / wq) * (v / wq);
    const a = clamp01((1 - d) * Math.min(hl, hw) * 0.9 + 0.5);
    if (a <= 0) continue;
    const o = y * w + x;
    const rib = Math.exp(-(v * v) * 60) * 0.6;
    const k = 1 - rib * 0.25;
    s.R[o] = s.R[o] * (1 - a) + col[0] * k * a;
    s.G[o] = s.G[o] * (1 - a) + col[1] * k * a;
    s.B[o] = s.B[o] * (1 - a) + col[2] * k * a;
    s.H[o] = s.H[o] * (1 - a) + (hgt + (1 - d) * 0.0012 - rib * 0.0006) * a;
    if (s.A[o] < a) s.A[o] = a;
  }
}
const jit = (c, rng, k) => [c[0] * (1 + (rng.next() - 0.5) * k), c[1] * (1 + (rng.next() - 0.5) * k), c[2] * (1 + (rng.next() - 0.5) * k)];

/**
 * Foliage atlas, 4 quadrants (u,v in [0,0.5) / [0.5,1)):
 *   Q00 yew sprays (u 0-.5, v 0-.5)   Q10 grass tuft (u .5-1, v 0-.5)
 *   Q01 boxwood    (u 0-.5, v .5-1)   Q11 herbs / lavender (u .5-1, v .5-1)
 */
export function foliageAtlas(q) {
  const N = texSize(1024, q), w = N, h = N, Hq = N / 2, k = N / 1024;
  const s = surface(w, h);
  s.A = new Float32Array(w * h);
  s.Ro.fill(0.55);
  // ---------------------------------------------------------- yew sprays
  {
    const rng = rngFor('props:tex:yew');
    const clip = [0, 0, Hq, Hq];
    const dark = hex('#1d3a1f'), mid = hex('#2d5530'), lite = hex('#4a7038'), twig = hex('#4a3626');
    for (let sp = 0; sp < 30; sp++) {
      let x = Hq * (0.18 + rng.next() * 0.64), y = Hq * (0.05 + rng.next() * 0.4);
      let a = Math.PI / 2 + (rng.next() - 0.5) * 2.0;
      const L = Hq * (0.3 + rng.next() * 0.4), steps = Math.round(L / (3 * k + 1));
      const base = [dark, mid, mid, lite][Math.floor(rng.next() * 4)];
      for (let i = 0; i < steps; i++) {
        a += (rng.next() - 0.5) * 0.12;
        const nx = x + Math.cos(a) * 3 * k, ny = y + Math.sin(a) * 3 * k;
        paint(s, x, y, nx, ny, 1.4 * k, 1.2 * k, twig, 0.001, 0.0005, clip);
        const t = i / steps, nl = (15 - 6 * t) * k;
        for (const sd of [-1, 1]) {
          const na = a + sd * (1.0 + (rng.next() - 0.5) * 0.35);
          const col = jit(base, rng, 0.3);
          paint(s, x, y, x + Math.cos(na) * nl, y + Math.sin(na) * nl, 2.9 * k, 1.3 * k, col, 0.0016, 0.0008, clip);
        }
        x = nx; y = ny;
        if (x < 8 || y < 8 || x > Hq - 8 || y > Hq - 8) break;
      }
    }
  }
  // ----------------------------------------------------------- grass tuft
  {
    const rng = rngFor('props:tex:grass');
    const clip = [Hq, 0, w, Hq];
    const baseC = hex('#2c3a1c'), midC = hex('#4c6a2c'), tipC = hex('#9a9a58'), dry = hex('#8a7a4a');
    for (let b = 0; b < 72; b++) {
      const x0 = Hq + Hq * (0.25 + rng.next() * 0.5), y0 = 1;
      let a = Math.PI / 2 + (rng.next() - 0.5) * 1.1;
      const L = Hq * (0.45 + rng.next() * 0.5), n = 14, wd = (5.5 + rng.next() * 3.5) * k;
      const bend = (rng.next() - 0.5) * 0.09;
      const isDry = rng.next() < 0.18;
      let x = x0, y = y0;
      for (let i = 0; i < n; i++) {
        const t = i / n, t1 = (i + 1) / n;
        a += bend * (1 + t * 2);
        const nx = x + Math.cos(a) * L / n, ny = y + Math.sin(a) * L / n;
        const c = t < 0.5 ? lerp3(baseC, midC, t * 2) : lerp3(midC, isDry ? dry : tipC, (t - 0.5) * 2);
        paint(s, x, y, nx, ny, wd * (1 - t * 0.75), wd * (1 - t1 * 0.75), jit(c, rng, 0.12), 0.001 + t * 0.002, 0.0006, clip);
        x = nx; y = ny;
      }
    }
  }
  // -------------------------------------------------------------- boxwood
  {
    const rng = rngFor('props:tex:box');
    const clip = [0, Hq, Hq, h];
    const cols = [hex('#1d3a1e'), hex('#2a4d25'), hex('#3a6030'), hex('#4b6e34')];
    const cx = Hq / 2, cy = Hq + Hq / 2;
    for (let i = 0; i < 26; i++) {   // twigs
      const a = rng.next() * TAU, r = Hq * 0.42 * Math.sqrt(rng.next());
      paint(s, cx, cy - Hq * 0.3, cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.9, 1.5 * k, 0.8 * k, hex('#3a2a1c'), 0.0008, 0.0003, clip);
    }
    for (let i = 0; i < 900; i++) {
      const a = rng.next() * TAU, r = Hq * 0.45 * Math.sqrt(rng.next());
      const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r * 0.92;
      const shade = clamp01(0.55 + (y - cy) / Hq * 0.6 + (rng.next() - 0.5) * 0.4);
      const col = jit(cols[Math.min(3, Math.floor(shade * 4))], rng, 0.2);
      leaf(s, x, y, (9 + rng.next() * 5) * k, (5 + rng.next() * 2) * k, rng.next() * TAU, col, 0.002 + shade * 0.002, clip);
    }
  }
  // ---------------------------------------------------------------- herbs
  {
    const rng = rngFor('props:tex:herb');
    const clip = [Hq, Hq, w, h];
    const stem = hex('#5b6a48'), flw = [hex('#5d4c8a'), hex('#6f5aa0'), hex('#8a74b8')];
    for (let b = 0; b < 44; b++) {
      let x = Hq + Hq * (0.2 + rng.next() * 0.6), y = Hq + 2;
      let a = Math.PI / 2 + (rng.next() - 0.5) * 0.9;
      const L = Hq * (0.55 + rng.next() * 0.38), n = 12;
      for (let i = 0; i < n; i++) {
        const t = i / n;
        const nx = x + Math.cos(a) * L / n, ny = y + Math.sin(a) * L / n;
        paint(s, x, y, nx, ny, 2.6 * k, 2.1 * k, jit(stem, rng, 0.15), 0.001, 0.0004, clip);
        if (t < 0.62 && rng.next() < 0.75) {   // grey-green needle leaves
          const sd = rng.next() < 0.5 ? -1 : 1, la = a + sd * (0.6 + rng.next() * 0.4);
          paint(s, x, y, x + Math.cos(la) * 22 * k, y + Math.sin(la) * 22 * k, 3.6 * k, 1.2 * k, jit(hex('#6a7a5a'), rng, 0.15), 0.0012, 0.0006, clip);
        }
        if (t > 0.6) {                        // flower spike
          for (let f = 0; f < 4; f++) {
            const fx = x + (rng.next() - 0.5) * 9 * k, fy = y + (rng.next() - 0.5) * 7 * k;
            leaf(s, fx, fy, 5.5 * k, 4 * k, rng.next() * TAU, jit(flw[Math.floor(rng.next() * 3)], rng, 0.2), 0.003, clip);
          }
        }
        a += (rng.next() - 0.5) * 0.08;
        x = nx; y = ny;
      }
    }
  }
  // roughness: waxy yew/boxwood, matte grass
  for (let o = 0; o < w * h; o++) {
    const x = o % w, y = (o / w) | 0;
    s.Ro[o] = x < Hq ? (y < Hq ? 0.88 : 0.8) : (y < Hq ? 0.9 : 0.85);
  }
  dilate(s, 6);
  for (let o = 0; o < w * h; o++) if (s.A[o] < 0.02 && s.R[o] === 0 && s.G[o] === 0) { s.R[o] = 0.12; s.G[o] = 0.18; s.B[o] = 0.1; }
  return pack(s, { tileX: 1.0, aoRadii: [0.003, 0.01], aoWeights: [40, 12], aoAlbedo: 0.5 });
}
/** Bleed opaque colours into transparent texels (passes) so filtering never pulls in a fill colour. */
function dilate(s, passes) {
  const { w, h } = s;
  let filled = new Uint8Array(w * h);
  for (let o = 0; o < w * h; o++) filled[o] = s.A[o] >= 0.02 ? 1 : 0;
  for (let p = 0; p < passes; p++) {
    const next = filled.slice();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const o = y * w + x;
      if (filled[o]) continue;
      let r = 0, g = 0, b = 0, n = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const q = yy * w + xx;
        if (!filled[q]) continue;
        r += s.R[q]; g += s.G[q]; b += s.B[q]; n++;
      }
      if (n) { s.R[o] = r / n; s.G[o] = g / n; s.B[o] = b / n; next[o] = 1; }
    }
    filled = next;
  }
}

/**
 * Coverage-preserving mip chain for an alpha-tested RGBA8 atlas: box-filtered
 * colour (alpha weighted), and per region a scale on alpha so the fraction of
 * texels passing alphaTest (0.5) matches level 0 — cards keep their density
 * with distance instead of dissolving. regions: [[u0,v0,u1,v1],...] in 0..1.
 */
export function alphaMips(data, w, h, regions = [[0, 0, 1, 1]]) {
  const levels = [{ data, width: w, height: h }];
  const cover = (d, W, H, r, sc) => {
    const x0 = Math.floor(r[0] * W), x1 = Math.max(x0 + 1, Math.floor(r[2] * W)), y0 = Math.floor(r[1] * H), y1 = Math.max(y0 + 1, Math.floor(r[3] * H));
    let c = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (d[(y * W + x) * 4 + 3] * sc >= 127.5) c++;
    return c / ((x1 - x0) * (y1 - y0));
  };
  const target = regions.map((r) => cover(data, w, h, r, 1));
  let src = data, sw = w, sh = h;
  while (sw > 1 || sh > 1) {
    const dw = Math.max(1, sw >> 1), dh = Math.max(1, sh >> 1);
    const raw = new Float32Array(dw * dh * 4);
    for (let y = 0; y < dh; y++) for (let x = 0; x < dw; x++) {
      let r = 0, g = 0, b = 0, a = 0, rr = 0, gg = 0, bb = 0;
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
        const o = ((Math.min(sh - 1, y * 2 + j)) * sw + Math.min(sw - 1, x * 2 + i)) * 4;
        const al = src[o + 3] / 255;
        r += src[o] * al; g += src[o + 1] * al; b += src[o + 2] * al; a += al;
        rr += src[o]; gg += src[o + 1]; bb += src[o + 2];
      }
      const o = (y * dw + x) * 4;
      if (a > 1e-4) { raw[o] = r / a; raw[o + 1] = g / a; raw[o + 2] = b / a; } else { raw[o] = rr / 4; raw[o + 1] = gg / 4; raw[o + 2] = bb / 4; }
      raw[o + 3] = (a / 4) * 255;
    }
    const out = new Uint8Array(dw * dh * 4);
    for (let o = 0; o < dw * dh * 4; o++) out[o] = Math.max(0, Math.min(255, Math.round(raw[o])));
    // per region: find the alpha scale whose alphaTest coverage matches level 0
    regions.forEach((r, ri) => {
      let lo = 0.5, hi = 4;
      for (let it = 0; it < 14; it++) { const mid = (lo + hi) / 2; if (cover(out, dw, dh, r, mid) < target[ri]) lo = mid; else hi = mid; }
      const sc = (lo + hi) / 2;
      const x0 = Math.floor(r[0] * dw), x1 = Math.max(x0 + 1, Math.floor(r[2] * dw)), y0 = Math.floor(r[1] * dh), y1 = Math.max(y0 + 1, Math.floor(r[3] * dh));
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const o = (y * dw + x) * 4 + 3; out[o] = Math.min(255, Math.round(raw[o] * sc)); }
    });
    // the next level filters the unscaled alpha so the scale does not compound
    const next = new Uint8Array(dw * dh * 4);
    for (let o = 0; o < dw * dh * 4; o++) next[o] = Math.max(0, Math.min(255, Math.round(raw[o])));
    levels.push({ data: out, width: dw, height: dh });
    src = next; sw = dw; sh = dh;
  }
  return levels;
}
function lerp3(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }

/** Cobweb sheet: hub at (0.42, 0.62), radial spokes + capture spiral, torn strands, dust. */
export function cobweb(q) {
  const N = texSize(512, q), w = N, h = N, k = N / 512;
  const s = surface(w, h);
  s.A = new Float32Array(w * h);
  const rng = rngFor('props:tex:web');
  const cx = w * 0.42, cy = h * 0.62;
  const silk = [0.86, 0.87, 0.88];
  const spokes = 17;
  const ends = [];
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * TAU + (rng.next() - 0.5) * 0.25;
    // to the square edge
    const dx = Math.cos(a), dy = Math.sin(a);
    const tx = dx > 0 ? (w - 2 - cx) / dx : (2 - cx) / dx, ty = dy > 0 ? (h - 2 - cy) / dy : (2 - cy) / dy;
    const L = Math.min(tx, ty);
    ends.push([a, L]);
    paint(s, cx, cy, cx + dx * L, cy + dy * L, 0.75 * k, 0.6 * k, silk, 0.0002, 0);
  }
  // spiral capture threads (sag between spokes)
  let r = 10 * k;
  while (r < w * 0.62) {
    for (let i = 0; i < spokes; i++) {
      const [a0, L0] = ends[i], [a1, L1] = ends[(i + 1) % spokes];
      const r0 = Math.min(r, L0), r1 = Math.min(r + 3 * k, L1);
      if (r0 >= L0 - 1 && r1 >= L1 - 1) continue;
      if (rng.next() < 0.08) continue;   // torn
      const p0 = [cx + Math.cos(a0) * r0, cy + Math.sin(a0) * r0], p1 = [cx + Math.cos(a1) * r1, cy + Math.sin(a1) * r1];
      const sag = 0.08;
      const m = [(p0[0] + p1[0]) / 2 - (p0[0] + p1[0] - 2 * cx) * sag * 0.5, (p0[1] + p1[1]) / 2 - (p0[1] + p1[1] - 2 * cy) * sag * 0.5 - 1.5 * k];
      paint(s, p0[0], p0[1], m[0], m[1], 0.55 * k, 0.55 * k, silk, 0.0001, 0);
      paint(s, m[0], m[1], p1[0], p1[1], 0.55 * k, 0.55 * k, silk, 0.0001, 0);
    }
    r += (7 + rng.next() * 5) * k * (1 + r / (w * 0.5));
  }
  // loose strands and dust clumps
  for (let i = 0; i < 9; i++) {
    const x0 = rng.next() * w, y0 = rng.next() * h, a = rng.next() * TAU, L = (60 + rng.next() * 160) * k;
    paint(s, x0, y0, x0 + Math.cos(a) * L, y0 + Math.sin(a) * L, 0.5 * k, 0.5 * k, silk, 0.0001, 0);
  }
  const dust = fbm(w, h, 6, rngFor('props:tex:webdust'), { octaves: 4 });
  for (let o = 0; o < w * h; o++) {
    const d = clamp01(dust[o] * 1.6 - 0.35);
    s.A[o] = clamp01(s.A[o] * 0.9 + d * 0.16 * clamp01(s.A[o] * 4 + 0.15));
    const g = 0.8 - d * 0.25;
    s.R[o] = g; s.G[o] = g; s.B[o] = g * 1.02;
    s.Ro[o] = 0.55;
  }
  return pack(s, { tileX: 1.0, normalScale: 0.2, aoAlbedo: 0 });
}

/** Yew bark: reddish flaking strips with dark fissures, a little moss. 0.8 x 1.6 m. */
export function bark(q) {
  const w = texSize(256, q), h = texSize(512, q);
  const s = surface(w, h);
  const fiss = fbm(w, h, 10, rngFor('props:tex:bark1'), { octaves: 4, ay: 6, ridged: true });
  const flake = fbm(w, h, 6, rngFor('props:tex:bark2'), { octaves: 5, ay: 2.5 });
  const moss = fbm(w, h, 3, rngFor('props:tex:bark3'), { octaves: 4 });
  const red = hex('#6a3a26'), grey = hex('#6e6156'), dk = hex('#24160f'), mo = hex('#3c4a26');
  for (let o = 0; o < w * h; o++) {
    const f = fiss[o], fl = flake[o];
    const ridge = sstep(0.25, 0.7, f);
    let c = lerp3(red, grey, clamp01(0.5 + fl * 0.9));
    c = lerp3(dk, c, 0.25 + 0.75 * ridge);
    const m = sstep(0.15, 0.55, moss[o]) * 0.7;
    c = lerp3(c, mo, m * ridge);
    s.R[o] = c[0]; s.G[o] = c[1]; s.B[o] = c[2];
    s.H[o] = ridge * 0.006 + fl * 0.0025;
    s.Ro[o] = 0.85 - ridge * 0.1;
  }
  return pack(s, { tileX: 0.8, tileY: 1.6, aoRadii: [0.004, 0.015], aoWeights: [50, 15], aoAlbedo: 0.45 });
}

/** Brazier coals: charred lumps with orange-hot cracks (albedo drives emissive). 0.6 m tile. */
export function coals(q) {
  const N = texSize(256, q), w = N, h = N;
  const s = surface(w, h);
  const v = voronoi(w, h, 9, 9, rngFor('props:tex:coal'), 0.9);
  const n = fbm(w, h, 8, rngFor('props:tex:coal2'), { octaves: 4 });
  const char = hex('#16110e'), ash = hex('#5c5650'), hot = [1.0, 0.42, 0.1], white = [1.0, 0.78, 0.45];
  for (let o = 0; o < w * h; o++) {
    const e = v.edge[o];
    const crack = 1 - sstep(0.0, 0.09, e);
    const dome = Math.sqrt(clamp01(1 - v.f1[o] * 1.4));
    const glow = clamp01(crack * (0.65 + n[o] * 0.7));
    let c = lerp3(char, ash, clamp01(dome * 0.5 + n[o] * 0.6 - 0.1) * 0.55);
    c = lerp3(c, glow > 0.7 ? white : hot, glow);
    s.R[o] = c[0]; s.G[o] = c[1]; s.B[o] = c[2];
    s.H[o] = dome * 0.012 - crack * 0.004;
    s.Ro[o] = 0.9;
  }
  return pack(s, { tileX: 0.6, aoAlbedo: 0.2 });
}

function finish(t, aniso) {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = aniso;
  t.flipY = false;
  t.needsUpdate = true;
  t.onUpdate = () => { t.image.data = null; t.onUpdate = null; };
  return t;
}
/** packed {w,h,alb,nrm} -> { t0, t1 } DataTextures. */
export function toTextures(p, name, aniso = 8, clampEdges = false, regions = null) {
  const t0 = new THREE.DataTexture(p.alb, p.w, p.h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t0.colorSpace = THREE.SRGBColorSpace; t0.name = name + ':t0';
  const t1 = new THREE.DataTexture(p.nrm, p.w, p.h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t1.colorSpace = THREE.NoColorSpace; t1.name = name + ':t1';
  finish(t0, aniso); finish(t1, aniso);
  if (regions) {
    // alpha-tested atlas: hand-built coverage-preserving mips instead of GPU box mips
    t0.mipmaps = alphaMips(p.alb, p.w, p.h, regions);
    t0.generateMipmaps = false;
    t0.onUpdate = () => { t0.image.data = null; t0.mipmaps = []; t0.onUpdate = null; };
  }
  if (clampEdges) for (const t of [t0, t1]) t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return { t0, t1, w: p.w, h: p.h };
}
