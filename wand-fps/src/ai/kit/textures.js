// OWNER: ai. Procedural tileable textures for the enemies (boot time, pure JS).
//
//   mask   RGBA8 linear  r = molten crack glow, g = crack cavity, b = rune strokes, a = fbm noise
//                        (sentinel cracks/runes, dissolve noise, wraith wisps/tatters)
//   cloth  T0/T1 pair    coarse twill wool (battlemage coat, hood, trousers)
//   leather T0/T1 pair   pebbled leather with creases (harness, gloves, boots)
// T0: rgb = albedo MULTIPLIER / 2 (0.5 = x1), a = AO.   T1: rg = normal xy (0.5 bias), b = roughness, a = metalness.
// Same packing as the materials library, so stone/metal sets can be shared.
import * as THREE from 'three';
import { rngFor } from '../../engine/rng.js';

function tex(data, size, srgb = false) {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

/** Periodic 2D value noise on an n x n lattice (wraps). */
function makeNoise2(seed, n) {
  const r = rngFor('ai:tex:' + seed);
  const g = new Float32Array(n * n);
  for (let i = 0; i < g.length; i++) g[i] = r.float();
  return (u, v) => {   // u,v in lattice units
    const x = Math.floor(u), y = Math.floor(v);
    let fx = u - x, fy = v - y;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const x0 = ((x % n) + n) % n, y0 = ((y % n) + n) % n, x1 = (x0 + 1) % n, y1 = (y0 + 1) % n;
    const a = g[y0 * n + x0], b = g[y0 * n + x1], c = g[y1 * n + x0], d = g[y1 * n + x1];
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
}
/** Periodic fbm in [0,1] at texture coords (s,t) in [0,1). */
function makeFbm(seed, base = 4, oct = 5) {
  const ns = []; for (let o = 0; o < oct; o++) ns.push(makeNoise2(seed + ':' + o, base << o));
  return (s, t) => { let a = 0.5, sum = 0, nrm = 0; for (let o = 0; o < oct; o++) { const f = base << o; sum += a * ns[o](s * f, t * f); nrm += a; a *= 0.5; } return sum / nrm; };
}

/** Periodic Voronoi: returns [F1, F2, cellId] for (s,t) in [0,1). */
function makeVoronoi(seed, n) {
  const r = rngFor('ai:vor:' + seed);
  const px = new Float32Array(n * n), py = new Float32Array(n * n), id = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) { px[i] = 0.12 + 0.76 * r.float(); py[i] = 0.12 + 0.76 * r.float(); id[i] = r.float(); }
  const out = [0, 0, 0];
  return (s, t) => {
    const u = s * n, v = t * n;
    const cx = Math.floor(u), cy = Math.floor(v);
    let f1 = 9, f2 = 9, c1 = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const gx = cx + i, gy = cy + j;
      const k = (((gy % n) + n) % n) * n + (((gx % n) + n) % n);
      const dx = gx + px[k] - u, dy = gy + py[k] - v;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < f1) { f2 = f1; f1 = d; c1 = id[k]; } else if (d < f2) f2 = d;
    }
    out[0] = f1; out[1] = f2; out[2] = c1;
    return out;
  };
}

function heightToNormal(h, size, strength) {
  const nx = new Float32Array(size * size), ny = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const xm = (x - 1 + size) % size, xp = (x + 1) % size, ym = (y - 1 + size) % size, yp = (y + 1) % size;
    const dx = (h[y * size + xp] - h[y * size + xm]) * strength;
    const dy = (h[yp * size + x] - h[ym * size + x]) * strength;
    const l = Math.hypot(dx, dy, 1);
    nx[y * size + x] = -dx / l; ny[y * size + x] = -dy / l;
  }
  return [nx, ny];
}
const b8 = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));

/** Crack / rune / noise mask. */
function buildMask(size) {
  const vor = makeVoronoi('crack', 7);
  const vor2 = makeVoronoi('crack2', 15);
  const fb = makeFbm('maskfbm', 4, 5);
  const warp = makeFbm('maskwarp', 3, 3);
  const sel = makeNoise2('crackSel', 3);
  const runeR = rngFor('ai:runes');
  // rune glyph strokes on a 6x6 grid of cells, ~45% of cells carry a glyph
  const RN = 6, glyphs = [];
  for (let j = 0; j < RN; j++) for (let i = 0; i < RN; i++) {
    if (!runeR.chance(0.45)) continue;
    const segs = [];
    const cx = (i + 0.5) / RN, cy = (j + 0.5) / RN, h = 0.36 / RN, w = 0.2 / RN;
    segs.push([cx, cy - h, cx, cy + h]);                                   // stave
    const k = runeR.int(1, 3);
    for (let q = 0; q < k; q++) {
      const y0 = cy + (runeR.float(-0.8, 0.8)) * h, side = runeR.sign();
      segs.push([cx, y0, cx + side * w, y0 + runeR.float(-0.7, 0.7) * h]);
    }
    if (runeR.chance(0.4)) { const y0 = cy + runeR.float(-0.5, 0.5) * h; segs.push([cx - w * 0.8, y0, cx + w * 0.8, y0 + w * 0.5]); }
    glyphs.push(segs);
  }
  const segDist = (px, py, s) => {
    const [ax, ay, bx, by] = s; const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(px - ax - dx * t, py - ay - dy * t);
  };
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const s = (x + 0.5) / size, t = (y + 0.5) / size;
    const ws = s + (warp(s, t) - 0.5) * 0.06, wt = t + (warp(t + 0.37, s + 0.11) - 0.5) * 0.06;
    const v = vor(ws, wt);
    const e = v[1] - v[0];                     // distance to cell edge (lattice units)
    const v2 = vor2(ws + 0.013, wt);
    const e2 = v2[1] - v2[0];
    const n = fb(s, t);
    const molten = smooth(0.72, 0.92, sel(s * 3, t * 3));            // only some edges are molten (the rest stay cold fissures)
    const width = 0.03 + 0.04 * n;
    const crack = (Math.exp(-(e * e) / (width * width)) + Math.exp(-(e2 * e2) / 0.0010) * 0.3) * molten;
    const cavity = Math.min(1, Math.exp(-(e * e) / (width * width * 4)) * 0.9 + Math.exp(-(e2 * e2) / 0.004) * 0.35);
    // runes
    let rd = 9;
    const gi = Math.floor(s * RN), gj = Math.floor(t * RN);
    for (const g of glyphs) for (const sg of g) {
      const mx = Math.floor(sg[0] * RN), my = Math.floor(sg[1] * RN);
      if (mx !== gi || my !== gj) continue;
      rd = Math.min(rd, segDist(s, t, sg));
    }
    const rune = Math.exp(-(rd * rd) / (0.0045 * 0.0045 * 4)) * 0.9;
    const o = (y * size + x) * 4;
    data[o] = b8(Math.min(1, crack)); data[o + 1] = b8(cavity); data[o + 2] = b8(rune); data[o + 3] = b8(n);
  }
  return tex(data, size, false);
}
function smooth(e0, e1, x) { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); }

/** Twill wool: returns [T0, T1]. */
function buildCloth(size) {
  const fb = makeFbm('cloth', 8, 4);
  const fib = makeNoise2('fiber', 64);
  const h = new Float32Array(size * size);
  const alb = new Float32Array(size * size);
  const T = 24;  // threads per tile
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const s = x / size, t = y / size;
    const u = s * T, v = t * T;
    // 2/2 twill: diagonal ribs + over/under thread bumps
    const diag = Math.sin((u + v) * Math.PI) * 0.5 + 0.5;
    const warpT = Math.abs(Math.sin(u * Math.PI)), weftT = Math.abs(Math.sin(v * Math.PI));
    const over = ((Math.floor(u) + Math.floor(v) * 1) >> 1) & 1;
    const thread = over ? warpT : weftT;
    const fz = fib(s * 64 * 2, t * 64 * 0.5);
    h[y * size + x] = diag * 0.45 + thread * 0.45 + fz * 0.1;
    alb[y * size + x] = 0.86 + 0.14 * thread + (fb(s, t) - 0.5) * 0.35 + (fz - 0.5) * 0.08;
  }
  const [nx, ny] = heightToNormal(h, size, 2.4);
  const d0 = new Uint8Array(size * size * 4), d1 = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const a = alb[i] * 0.5;
    d0[i * 4] = b8(a); d0[i * 4 + 1] = b8(a); d0[i * 4 + 2] = b8(a); d0[i * 4 + 3] = b8(0.75 + 0.25 * h[i]);
    d1[i * 4] = b8(nx[i] * 0.5 + 0.5); d1[i * 4 + 1] = b8(ny[i] * 0.5 + 0.5); d1[i * 4 + 2] = b8(0.8 + 0.12 * (1 - h[i])); d1[i * 4 + 3] = 0;
  }
  return [tex(d0, size), tex(d1, size)];
}

/** Pebbled leather with creases: returns [T0, T1]. */
function buildLeather(size) {
  const vor = makeVoronoi('leather', 22);
  const fb = makeFbm('leatherfbm', 4, 5);
  const cr = makeFbm('crease', 3, 4);
  const h = new Float32Array(size * size), alb = new Float32Array(size * size), rough = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const s = x / size, t = y / size;
    const v = vor(s, t);
    const peb = Math.min(1, (v[1] - v[0]) * 3.2);
    const crease = Math.abs(cr(s, t) - 0.5) < 0.018 ? 1 : 0;
    const n = fb(s, t);
    h[y * size + x] = peb * 0.6 + n * 0.4 - crease * 0.5;
    alb[y * size + x] = 0.82 + 0.25 * (n - 0.5) + 0.12 * peb - 0.25 * crease;
    rough[y * size + x] = 0.52 + 0.2 * (1 - peb) + 0.15 * n + crease * 0.1;
  }
  const [nx, ny] = heightToNormal(h, size, 3.2);
  const d0 = new Uint8Array(size * size * 4), d1 = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const a = alb[i] * 0.5;
    d0[i * 4] = b8(a); d0[i * 4 + 1] = b8(a); d0[i * 4 + 2] = b8(a); d0[i * 4 + 3] = b8(0.8 + 0.2 * h[i]);
    d1[i * 4] = b8(nx[i] * 0.5 + 0.5); d1[i * 4 + 1] = b8(ny[i] * 0.5 + 0.5); d1[i * 4 + 2] = b8(rough[i]); d1[i * 4 + 3] = 0;
  }
  return [tex(d0, size), tex(d1, size)];
}

/** Worn metal: brushed streaks, pitting, edge scratches. Returns [T0, T1]. */
function buildMetal(size) {
  const fb = makeFbm('metalfbm', 4, 5);
  const st = makeNoise2('brush', 128);
  const pit = makeVoronoi('pits', 40);
  const scr = makeFbm('scratch', 6, 3);
  const h = new Float32Array(size * size), alb = new Float32Array(size * size), rough = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const s = x / size, t = y / size;
    const brush = st(s * 128, t * 4);
    const pv = pit(s, t);
    const p = Math.exp(-(pv[0] * pv[0]) / 0.004) * (pv[2] > 0.72 ? 1 : 0);
    const n = fb(s, t);
    const sc = Math.abs(scr(s, t) - 0.5) < 0.006 ? 1 : 0;
    h[y * size + x] = brush * 0.25 - p * 0.8 - sc * 0.3 + n * 0.2;
    alb[y * size + x] = 0.9 + 0.18 * (n - 0.5) + 0.08 * brush - 0.4 * p + 0.25 * sc;
    rough[y * size + x] = 0.32 + 0.22 * n + 0.08 * brush + 0.3 * p - 0.12 * sc;
  }
  const [nx, ny] = heightToNormal(h, size, 1.6);
  const d0 = new Uint8Array(size * size * 4), d1 = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const a = alb[i] * 0.5;
    d0[i * 4] = b8(a); d0[i * 4 + 1] = b8(a); d0[i * 4 + 2] = b8(a); d0[i * 4 + 3] = b8(1 - Math.max(0, -h[i]) * 0.5);
    d1[i * 4] = b8(nx[i] * 0.5 + 0.5); d1[i * 4 + 1] = b8(ny[i] * 0.5 + 0.5); d1[i * 4 + 2] = b8(rough[i]); d1[i * 4 + 3] = 255;
  }
  return [tex(d0, size), tex(d1, size)];
}

/** All enemy textures. q: quality (playtest uses small textures). */
export function buildEnemyTextures(q = 1) {
  const big = q >= 0.5 ? 512 : 128, mid = q >= 0.5 ? 256 : 64;
  const mask = buildMask(big);
  const [clothT0, clothT1] = buildCloth(mid);
  const [leatherT0, leatherT1] = buildLeather(mid);
  const [metalT0, metalT1] = buildMetal(mid);
  return { mask, cloth: { t0: clothT0, t1: clothT1 }, leather: { t0: leatherT0, t1: leatherT1 }, metal: { t0: metalT0, t1: metalT1 } };
}
