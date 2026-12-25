// OWNER: weapons. Procedural PBR texture sets for the viewmodel (implements,
// glove, robe sleeve). Pure JS, deterministic (rngFor + hashed value noise),
// generated once at boot. Each set: map (sRGB albedo), normalMap (from a
// height field), rm (linear: G = roughness, B = metalness) and optionally an
// emissive mask. Sizes drop to 1/4 in playtest mode (nothing is rendered).
import * as THREE from 'three';
import { rngFor } from '../engine/rng.js';
import { FINGERS, FINGER_S0, THUMB, CUFF, GLOVE_ATLAS, fingerSpan, thumbSpan, palmPoint } from './anatomy.js';

// ---------------------------------------------------------------- noise
function hash3(x, y, s) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
/** Tileable value noise on a period (px, py) lattice. */
function vnoise(x, y, px, py, s) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const x0 = ((xi % px) + px) % px, x1 = (x0 + 1) % px, y0 = ((yi % py) + py) % py, y1 = (y0 + 1) % py;
  const a = hash3(x0, y0, s), b = hash3(x1, y0, s), c = hash3(x0, y1, s), d = hash3(x1, y1, s);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
/** Tileable fbm in [0,1]: u,v in [0,1), base frequency fx,fy (integers). */
function fbm(u, v, fx, fy, oct, s, gain = 0.5) {
  let sum = 0, amp = 1, norm = 0;
  for (let o = 0; o < oct; o++) {
    const m = 1 << o;
    sum += amp * vnoise(u * fx * m, v * fy * m, fx * m, fy * m, s + o * 17);
    norm += amp; amp *= gain;
  }
  return sum / norm;
}
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

// ---------------------------------------------------------------- builder
/**
 * paint(u, v, out) fills out = { r,g,b (albedo 0..1 linear-ish sRGB), h (height 0..1),
 * rough, metal, e (emissive mask 0..1) } for u,v in [0,1).
 */
function buildSet(name, W, H, paint, { normalStrength = 2.0, emissive = false } = {}) {
  const N = W * H;
  const alb = new Uint8Array(N * 4), rm = new Uint8Array(N * 4), hgt = new Float32Array(N);
  const em = emissive ? new Uint8Array(N * 4) : null;
  const o = { r: 0, g: 0, b: 0, h: 0, rough: 0.5, metal: 0, e: 0 };
  for (let y = 0; y < H; y++) {
    const v = (y + 0.5) / H;
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W;
      o.e = 0;
      paint(u, v, o);
      const i = y * W + x;
      alb[i * 4] = clamp(o.r) * 255; alb[i * 4 + 1] = clamp(o.g) * 255; alb[i * 4 + 2] = clamp(o.b) * 255; alb[i * 4 + 3] = 255;
      rm[i * 4] = 255; rm[i * 4 + 1] = clamp(o.rough) * 255; rm[i * 4 + 2] = clamp(o.metal) * 255; rm[i * 4 + 3] = 255;
      hgt[i] = o.h;
      if (em) { const e = clamp(o.e) * 255; em[i * 4] = e; em[i * 4 + 1] = e; em[i * 4 + 2] = e; em[i * 4 + 3] = 255; }
    }
  }
  // normal map from the (tiling) height field
  const nrm = new Uint8Array(N * 4);
  const k = normalStrength * (W / 256);
  for (let y = 0; y < H; y++) {
    const ym = ((y - 1 + H) % H) * W, yp = ((y + 1) % H) * W, y0 = y * W;
    for (let x = 0; x < W; x++) {
      const xm = (x - 1 + W) % W, xp = (x + 1) % W;
      const dx = (hgt[y0 + xp] - hgt[y0 + xm]) * k;
      const dy = (hgt[yp + x] - hgt[ym + x]) * k;
      const l = Math.hypot(dx, dy, 1);
      const i = (y0 + x) * 4;
      nrm[i] = (-dx / l * 0.5 + 0.5) * 255; nrm[i + 1] = (-dy / l * 0.5 + 0.5) * 255; nrm[i + 2] = (1 / l * 0.5 + 0.5) * 255; nrm[i + 3] = 255;
    }
  }
  const tex = (data, srgb) => {
    const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = 8;
    t.needsUpdate = true;
    t.name = name;
    return t;
  };
  return { name, map: tex(alb, true), normalMap: tex(nrm, false), rm: tex(rm, false), emissiveMap: em ? tex(em, true) : null, W, H };
}

// ---------------------------------------------------------------- painters
// All painters take (u, v, o). Colours are authored in sRGB 0..1.

/** Warm walnut for the wand: fine straight grain along u, varnish. */
function paintWandWood(seed) {
  return (u, v, o) => {
    const warp = fbm(u, v, 2, 6, 3, seed) * 0.35;
    const grain = Math.sin((v * 22 + warp * 6) * Math.PI * 2) * 0.5 + 0.5;
    const fine = fbm(u, v, 24, 96, 2, seed + 3);
    const pores = fbm(u, v, 64, 192, 1, seed + 9);
    const g = 0.55 * grain + 0.45 * fine;
    const dark = smooth(0.62, 0.9, pores) * 0.25;
    o.r = mix(0.20, 0.34, g) * (1 - dark); o.g = mix(0.105, 0.19, g) * (1 - dark); o.b = mix(0.06, 0.1, g) * (1 - dark);
    o.h = g * 0.25 - dark * 0.6;
    o.rough = 0.34 + 0.18 * fine + dark * 0.2;
    o.metal = 0;
  };
}

/** Ebony with silver filigree inlay (staff). u along the staff, v around. */
function paintEbonyFiligree(seed) {
  return (u, v, o) => {
    const warp = fbm(u, v, 3, 4, 3, seed) * 0.4;
    const grain = Math.sin((v * 9 + warp * 4) * Math.PI * 2) * 0.5 + 0.5;
    const fine = fbm(u, v, 12, 48, 3, seed + 5);
    const g = 0.5 * grain + 0.5 * fine;
    let r = mix(0.035, 0.075, g), gg = mix(0.03, 0.06, g), b = mix(0.032, 0.058, g);
    let h = g * 0.2, rough = 0.32 + 0.16 * fine, metal = 0;
    // filigree: interlaced double helix + scrolls, repeat 2 per tile along u
    const U = u * 2, Vv = v;
    const s1 = Math.abs(((U + Vv) % 1 + 1) % 1 - 0.5), s2 = Math.abs(((U - Vv) % 1 + 1) % 1 - 0.5);
    let line = Math.min(Math.abs(s1 - 0.25), Math.abs(s2 - 0.25));
    // small scroll curls at crossings
    const cx = (U * 2 % 1) - 0.5, cy = (Vv * 2 % 1) - 0.5;
    const rr = Math.hypot(cx, cy);
    const curl = Math.abs(rr - 0.16 - 0.04 * Math.sin(Math.atan2(cy, cx) * 3 + rr * 18));
    line = Math.min(line, curl * 0.9);
    // border lines near v edges of each band (two thin rings per tile)
    const ring = Math.abs((U % 0.5) - 0.02);
    line = Math.min(line, ring * 0.7);
    const inlay = smooth(0.016, 0.009, line);
    if (inlay > 0) {
      const tarn = fbm(u, v, 20, 20, 2, seed + 11);
      r = mix(r, 0.78 - 0.18 * tarn, inlay); gg = mix(gg, 0.79 - 0.18 * tarn, inlay); b = mix(b, 0.82 - 0.16 * tarn, inlay);
      metal = inlay; rough = mix(rough, 0.22 + 0.15 * tarn, inlay); h -= inlay * 0.25;
    }
    o.r = r; o.g = gg; o.b = b; o.h = h; o.rough = rough; o.metal = metal;
  };
}

/** Brushed / aged metal (brass, silver, blued steel). */
function paintMetal(seed, base, { tarnish = [0.3, 0.25, 0.15], brushed = 1, rough = 0.28, engrave = 0 } = {}) {
  return (u, v, o) => {
    const brush = fbm(u, v, 2, 160, 2, seed) * brushed;
    const blot = fbm(u, v, 4, 4, 4, seed + 3);
    const scratch = smooth(0.82, 0.95, fbm(u, v, 3, 90, 2, seed + 7));
    let t = smooth(0.55, 0.85, blot) * 0.6;
    let h = brush * 0.12 - scratch * 0.1;
    let e = 0;
    if (engrave > 0) {
      // engraved acanthus-like scroll band
      const U = u * 4, Vv = v * 2;
      const w = Math.sin((U + 0.25 * Math.sin(Vv * Math.PI * 4)) * Math.PI * 2) * 0.5 + 0.5;
      const groove = smooth(0.08, 0.0, Math.abs(w - 0.5) - 0.02) * engrave;
      h -= groove * 0.6; t = Math.max(t, groove * 0.85);
      e = groove;
    }
    o.r = mix(base[0], tarnish[0], t) * (1 - 0.15 * scratch); o.g = mix(base[1], tarnish[1], t) * (1 - 0.15 * scratch); o.b = mix(base[2], tarnish[2], t) * (1 - 0.15 * scratch);
    o.h = h; o.rough = rough + 0.22 * t + 0.08 * brush - 0.06 * scratch + 0.1 * e; o.metal = 1 - 0.25 * t;
  };
}

/** Braided leather wrap (grips): diagonal straps along u. */
function paintWrap(seed) {
  return (u, v, o) => {
    const s = ((u * 8 + v * 2) % 1 + 1) % 1;
    const strap = Math.sin(s * Math.PI);
    const grain = fbm(u, v, 24, 24, 3, seed);
    const edge = smooth(0.0, 0.25, strap);
    o.r = (0.16 + 0.07 * grain) * (0.55 + 0.45 * edge); o.g = (0.09 + 0.04 * grain) * (0.55 + 0.45 * edge); o.b = (0.055 + 0.03 * grain) * (0.55 + 0.45 * edge);
    o.h = strap * 0.7 + grain * 0.1; o.rough = 0.55 + 0.2 * grain - 0.12 * edge; o.metal = 0;
  };
}

// ---------------------------------------------------------------- glove atlas
/** Cellular noise (cell units): distances to the two nearest jittered points; x periodic over px cells (0 = none). */
const _cell = { f1: 0, f2: 0 };
function cell2(x, y, px, s) {
  const xi = Math.floor(x), yi = Math.floor(y);
  let f1 = 9, f2 = 9;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = xi + i, cy = yi + j;
    const wx = px > 0 ? ((cx % px) + px) % px : cx;
    let hh = Math.imul(wx, 374761393) ^ Math.imul(cy, 668265263) ^ Math.imul(s, 2246822519);
    hh = Math.imul(hh ^ (hh >>> 13), 1274126177); hh ^= hh >>> 16;
    const dx = cx + 0.12 + 0.76 * ((hh & 0xffff) / 65535) - x, dy = cy + 0.12 + 0.76 * ((hh >>> 16) / 65535) - y;
    const d = dx * dx + dy * dy;
    if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
  }
  _cell.f1 = Math.sqrt(f1); _cell.f2 = Math.sqrt(f2);
  return _cell;
}
const TAU = Math.PI * 2;
const g2 = (d, w) => Math.exp(-(d * d) / (w * w));
const wrapA = (a) => { a %= TAU; if (a > Math.PI) a -= TAU; else if (a < -Math.PI) a += TAU; return a; };
/** Lock stitch across-distance d / along t (mm): { thread 0..1, hole 0..1, twist }. */
const _st = { thread: 0, hole: 0, twist: 1 };
function stitch(d, t, P = 2.5, Ls = 1.75, w = 0.36) {
  const ph = ((t % P) + P) % P, c = ph - P / 2;
  const along = 1 - smooth(Ls / 2 - 0.3, Ls / 2, Math.abs(c));
  _st.thread = along * g2(d, w);
  _st.hole = g2(Math.hypot(P / 2 - Math.abs(c), d), 0.26) * (1 - _st.thread);
  _st.twist = 0.82 + 0.18 * Math.sin((c * 3.2 + d * 5) * Math.PI);
  return _st;
}
/** Seam groove profile (mm): sunk line with puffed leather either side. */
const seamH = (d) => -0.34 * g2(d, 0.32) + 0.1 * g2(Math.abs(d) - 1.0, 0.55);

/** Per-pixel accumulators of the glove painter (shared, reset per pixel). */
const A = { h: 0, crease: 0, wear: 0, burn: 0, thread: 0, hole: 0, twist: 1 };
function aStitch(d, t, k = 1, P2, L2) {
  if (Math.abs(d) > 1.6) return;
  const S = stitch(d, t, P2, L2);
  if (S.thread * k > A.thread) A.thread = S.thread * k;
  if (S.hole * k > A.hole) A.hole = S.hole * k;
  if (S.thread * k > 0.05) A.twist = S.twist;
}
function aSeam(d, k = 1) { if (Math.abs(d) > 3) return; A.h += seamH(d) * k; const c = g2(d, 0.4) * 0.55 * k; if (c > A.crease) A.crease = c; }
/** Wobble (mm) of a wrinkle line around a tube. */
const wob = (th, X, k, s) => 0.45 * Math.sin(th * 2.3 + k * 1.7) + 0.35 * (vnoise(X * 0.35, k * 3.1, 1 << 20, 1 << 20, s + 40) - 0.5);
function aCrease(d, w, k) { if (k <= 0 || Math.abs(d) > w * 3.5) return; A.h -= 0.3 * k * g2(d, w); const c = k * g2(d, w * 1.2); if (c > A.crease) A.crease = c; }

/** Inverse of the palm atlas parametrisation: (a, zn) -> rest-space point (m) on the palm. */
function palmInverse() {
  const NT = 200, NP = 96;
  const q = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } };
  const zn = new Float32Array(NT + 1), arcs = [new Float32Array((NT + 1) * (NP + 1)), new Float32Array((NT + 1) * (NP + 1))];
  for (let i = 0; i <= NT; i++) {
    const t = i / NT;
    for (const half of [0, 1]) {
      let px = 0, py = 0, pz = 0, arc = 0;
      const A = arcs[half];
      for (let j = 0; j <= NP; j++) {
        const z = palmPoint(t, half * Math.PI + (j / NP) * Math.PI, q);
        if (j === 0 && half === 0) zn[i] = z;
        if (j > 0) arc += Math.hypot(q.x - px, q.y - py, q.z - pz);
        px = q.x; py = q.y; pz = q.z; A[i * (NP + 1) + j] = arc;
      }
      for (let j = 0; j <= NP; j++) A[i * (NP + 1) + j] = arc > 1e-9 ? A[i * (NP + 1) + j] / arc : j / NP;
    }
  }
  const exact = (a, v, out) => {
    let lo = 0, hi = NT;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (zn[m] <= v) lo = m; else hi = m; }
    const f = clamp((v - zn[lo]) / Math.max(1e-6, zn[hi] - zn[lo]));
    const t = (lo + f) / NT;
    const half = a < 0.5 ? 0 : 1, w = clamp((a - half * 0.5) * 2);
    const A = arcs[half], row = (f < 0.5 ? lo : hi) * (NP + 1);
    let j0 = 0, j1 = NP;
    while (j1 - j0 > 1) { const m = (j0 + j1) >> 1; if (A[row + m] <= w) j0 = m; else j1 = m; }
    const g = clamp((w - A[row + j0]) / Math.max(1e-6, A[row + j1] - A[row + j0]));
    out.zn = palmPoint(t, half * Math.PI + ((j0 + g) / NP) * Math.PI, q);
    out.x = q.x; out.y = q.y; out.z = q.z;
    return out;
  };
  // tabulate (x, y, z, zn) on a 2 mm-ish grid per half, bilinear lookup
  const GU = 160, GV = 120, tab = new Float32Array((GU + 1) * (GV + 1) * 4), e = { x: 0, y: 0, z: 0, zn: 0 };
  for (let j = 0; j <= GV; j++) for (let i = 0; i <= GU; i++) {
    exact(Math.min(0.99999, i / GU), j / GV, e);
    const k = (j * (GU + 1) + i) * 4; tab[k] = e.x; tab[k + 1] = e.y; tab[k + 2] = e.z; tab[k + 3] = e.zn;
  }
  return (a, v, out) => {
    const fu = clamp(a) * GU, fv = clamp(v) * GV;
    const i = Math.min(GU - 1, Math.floor(fu)), j = Math.min(GV - 1, Math.floor(fv)), du = fu - i, dv = fv - j;
    const k00 = (j * (GU + 1) + i) * 4, k10 = k00 + 4, k01 = k00 + (GU + 1) * 4, k11 = k01 + 4;
    const L = (c) => (tab[k00 + c] * (1 - du) + tab[k10 + c] * du) * (1 - dv) + (tab[k01 + c] * (1 - du) + tab[k11 + c] * du) * dv;
    out.x = L(0); out.y = L(1); out.z = L(2); out.zn = L(3);
    return out;
  };
}

/**
 * Glove atlas painter (layout: anatomy.js GLOVE_ATLAS). Every region is painted in
 * millimetres of its own surface so the grain is the same size everywhere:
 *  - pebbled cow-hide grain (cellular), soft mottling, hairline cracks
 *  - panel seams with lock stitching: finger / thumb side seams (fourchettes),
 *    Bolton thumb ring, palm patch outline, pinky- and index-edge seams,
 *    three "points" on the back, cuff welt + inner wrist seam + hem binding, strap
 *  - flexion creases at every joint (palmar folds, dorsal wrinkle sets) and the
 *    palmar creases of the palm
 *  - wear: scuffed knuckles, burnished finger pads, worn tips and hem
 *  - brass press stud (metal region)
 */
function paintGloveAtlas(seed) {
  const W = GLOVE_ATLAS.W, H = GLOVE_ATLAS.H;
  const inv = palmInverse();
  const P = { x: 0, y: 0, z: 0, zn: 0 };
  const tube = (R, sp, s0, r, thumb) => ({
    R, thumb, s0: s0 * 1000, rm: r * 1000, T: sp.T * 1000, rt: sp.rt * 1000,
    joints: thumb ? [[sp.J1 * 1000, 3, 0.8], [sp.J2 * 1000, 4, 1]] : [[2.5, 3, 0.25], [sp.J1 * 1000, 4, 1], [sp.J2 * 1000, 3, 0.8]],
  });
  const TUBES = FINGERS.map((F, i) => tube(GLOVE_ATLAS.fingers[i], fingerSpan(F), FINGER_S0, F.r, false)).concat([tube(GLOVE_ATLAS.thumb, thumbSpan(), THUMB.s0, THUMB.r[1], true)]);
  const cz0 = CUFF[0][0], cz1 = CUFF[CUFF.length - 1][0];
  const inRect = (R, px, py) => px >= R[0] && px < R[0] + R[2] && py >= R[1] && py < R[1] + R[3];
  // leather tones (sRGB)
  // leather tones (sRGB): oiled brown cow-hide, a duller suede-finished palm patch, darker gauntlet / strap
  const BASE = [0.27, 0.165, 0.1], PATCH = [0.215, 0.14, 0.092], CUFFC = [0.225, 0.133, 0.082], STRAPC = [0.14, 0.086, 0.056];
  const WEAR = [0.46, 0.345, 0.24], THREAD = [0.6, 0.5, 0.36];
  return (u, v, o) => {
    const px = u * W, py = v * H;
    // ---------------- region -> surface millimetres + features
    // grain: cell size (mm) and anisotropy per panel (ax across / ay along the panel), so palm,
    // back, fingers and cuff read as differently cut pieces of hide
    let X = 0, Y = 0, C = 0, cellMM = 0.95, ax = 1, ay = 1, grainAmp = 1, col = BASE;
    let rough0 = 0.7, metal = 0, brass = -1, binding = 0, pole = 0;
    A.h = 0; A.crease = 0; A.wear = 0; A.burn = 0; A.thread = 0; A.hole = 0; A.twist = 1;
    let reg = -1;
    if (inRect(GLOVE_ATLAS.palm, px, py)) reg = 0;
    else if (inRect(GLOVE_ATLAS.thumb, px, py)) reg = 5;
    else if (inRect(GLOVE_ATLAS.metal, px, py)) reg = 8;
    else if (inRect(GLOVE_ATLAS.cuff, px, py)) reg = 6;
    else if (inRect(GLOVE_ATLAS.strap, px, py)) reg = 7;
    else for (let i = 0; i < 4; i++) if (inRect(GLOVE_ATLAS.fingers[i], px, py)) reg = 1 + i;

    if (reg >= 1 && reg <= 5) {
      // ---- tubes: fingers / thumb (th: 0 = +X side, PI/2 = back, -PI/2 = palm)
      const tb = TUBES[reg - 1], R = tb.R;
      const a = (px - R[0]) / R[2], b = (py - R[1]) / R[3];
      const thumb = tb.thumb, rm = tb.rm, T = tb.T, rt = tb.rt;
      const sm = tb.s0 + b * (T - tb.s0);
      const th = a * TAU, sn = Math.sin(th);
      C = TAU * rm; X = a * C; Y = sm;
      // the tube UVs converge at the fingertip apex: fade the (fixed-count) grain there so it
      // does not pinch into a radial star
      pole = smooth(T - 0.62 * rt, T - 0.08 * rt, sm);
      // side seams (fourchettes), stitched on the back panel, running out over the tip
      const sStart = thumb ? 26 + 5 * sn : 4;
      const seamFade = smooth(sStart - 1, sStart + 1, sm) * (1 - smooth(T - 2.2, T - 0.6, sm));
      if (seamFade > 0) {
        const rr = rm * (sm > T - rt ? Math.max(0.15, Math.sqrt(Math.max(0, 1 - ((sm - (T - rt)) / rt) ** 2))) : 1);
        let d = wrapA(th + 0.17) * rr; aSeam(d, seamFade); aStitch(d - 1.05, sm, seamFade);
        d = wrapA(th - Math.PI - 0.17) * rr; aSeam(d, seamFade); aStitch(d + 1.05, sm, seamFade);
      }
      if (thumb) {
        // Bolton thumb: oval seam ring where the thumb piece is set into the palm
        const d = sm - (26 + 5 * sn);
        aSeam(d); aStitch(d - 1.1, th * rm * 0.92);
      }
      // joints: palmar folds + dorsal wrinkle sets (wobbly, broken by noise)
      const dorsW = smooth(0.1, 0.55, sn), palmW = smooth(0.05, 0.5, -sn);
      for (const J of tb.joints) {
        const Jm = J[0], n = J[1] + 1, k = J[2];
        if (Math.abs(sm - Jm) > 10) continue;
        // leather stretched along the finger over the knuckle: grain elongates there
        ay = Math.max(ay, 1 + 0.55 * g2(sm - Jm, 3.5) * dorsW);
        if (dorsW > 0) for (let q = 0; q < n; q++) {
          const off = (q - (n - 1) / 2) * 1.9;
          const len = smooth(0.2, 0.7, sn + 0.3 * (vnoise(X * 0.4, q * 3.7 + Jm, 1 << 20, 1 << 20, seed + 41) - 0.5));
          aCrease(sm - (Jm + off + 1.3 * wob(th, X, q + Jm, seed)), 0.62, 0.55 * k * dorsW * len * (1 - 0.3 * Math.abs(off) / 4));
        }
        if (palmW > 0) {
          const pc = Jm - (thumb ? 1.2 : 1.6);
          aCrease(sm - (pc + 0.4 * wob(th, X, 9, seed)), 0.6, 1.0 * k * palmW);
          aCrease(sm - (pc - 1.8 + 0.4 * wob(th, X, 11, seed)), 0.5, 0.7 * k * palmW);
          aCrease(sm - (pc + 1.7 + 0.4 * wob(th, X, 13, seed)), 0.45, 0.5 * k * palmW);
        }
        // knuckle scuffing (crown of the joint, back of the finger)
        A.wear = Math.max(A.wear, 0.85 * k * g2(sm - (Jm - 1), 4.6) * smooth(0.3, 0.9, sn));
      }
      if (!thumb && palmW > 0) {   // finger-base crease where the finger meets the palm
        aCrease(sm - 12.5, 0.45, 0.8 * palmW);
        aCrease(sm - 14.0, 0.35, 0.5 * palmW);
      }
      // tips: burnished pads, worn apex
      const tipZ = smooth(T - rt - 7, T - rt, sm);
      A.burn = Math.max(A.burn, 0.6 * tipZ * smooth(-0.1, -0.7, sn));
      A.wear = Math.max(A.wear, 0.8 * smooth(T - 6.5, T - 0.8, sm) * (0.55 + 0.45 * smooth(-0.6, 0.4, sn)));
      // the thumb rubs the index's radial side; the thumb's own radial edge scuffs on the shaft
      if (!thumb && reg === 1) A.wear = Math.max(A.wear, 0.45 * g2(wrapA(th - Math.PI), 0.7) * smooth(tb.T * 0.35, tb.T * 0.6, sm));
      if (thumb) A.wear = Math.max(A.wear, 0.4 * g2(wrapA(th - Math.PI), 0.8) * smooth(30, 55, sm));
      cellMM = thumb ? 0.88 : 0.82; ay = Math.max(ay, 1.3);
    } else if (reg === 0) {
      // ---- palm (u: 0 = pinky edge, 0.25 = back, 0.5 = index edge, 0.75 = palm)
      const R = GLOVE_ATLAS.palm;
      const a = (px - R[0]) / R[2], b = (py - R[1]) / R[3];
      inv(a, b, P);
      const x = P.x * 1000, z = P.z * 1000, zn = P.zn;
      C = 190; X = a * C; Y = b * 104;
      if (a < 0.5) {
        // back: three points (stitched cords between the metacarpals), knuckle A.wear + stretch wrinkles
        for (let k = 0; k < 3; k++) {
          const xk = (FINGERS[k].base[0] + FINGERS[k + 1].base[0]) * 500 * (0.55 + 0.45 * zn);
          const on = smooth(0.32, 0.37, zn) * (1 - smooth(0.71, 0.76, zn));
          if (on <= 0) continue;
          const d = x - xk;
          if (Math.abs(d) > 3) continue;
          A.h += 0.16 * on * g2(d, 0.55);
          aStitch(d - 1.05, z, on, 2.0, 1.4); aStitch(d + 1.05, z, on, 2.0, 1.4);
        }
        for (const F of FINGERS) {
          const dk = Math.hypot(x - F.base[0] * 1000, z - (F.base[2] * 1000 + 1));
          if (dk < 18) A.wear = Math.max(A.wear, 0.85 * g2(dk, 6.5));
        }
        cellMM = 1.0; ax = 1.25;
        // stretch folds fanning back from the knuckles between the tendons
        for (let k = 0; k < 3; k++) {
          const xm = (FINGERS[k].base[0] + FINGERS[k + 1].base[0]) * 500, zm = (FINGERS[k].base[2] + FINGERS[k + 1].base[2]) * 500;
          const dz = z - zm;
          if (dz > 2 && dz < 22) aCrease((x - xm) - 0.25 * (dz - 2) * Math.sign(x - xm + 0.01), 0.7, 0.35 * smooth(2, 6, dz) * (1 - smooth(14, 22, dz)));
        }
        const kz = smooth(0.78, 0.84, zn) * (1 - smooth(0.92, 0.97, zn));
        if (kz > 0) for (let q = 0; q < 4; q++) {
          const zc = -(76 + q * 2.6) + 0.8 * Math.sin(x * 0.21 + q * 2.1);
          if (Math.abs(z - zc) < 1.6) aCrease(z - zc, 0.6, 0.32 * kz * smooth(0.2, 0.6, vnoise(x * 0.2, q * 5.3, 1 << 20, 1 << 20, seed + 60)) * smooth(0.04, 0.12, a) * (1 - smooth(0.38, 0.46, a)));
        }
      } else {
        // palm: grip patch (stitched overlay), palmar creases, burnished pads
        const cx = 4, cz = -57, hx = 31, hz = 26;
        const ex = Math.abs(x - cx) / hx, ez = Math.abs(z - cz) / hz;
        const e = Math.pow(ex ** 4 + ez ** 4, 0.25);
        const dEdge = (1 - e) * Math.min(hx, hz);
        if (dEdge > -3) {
          const tp = Math.atan2((z - cz) / hz, (x - cx) / hx) * (hx + hz) / 2;
          if (dEdge > 0) { col = PATCH; A.h += 0.12 * smooth(0, 0.8, dEdge); cellMM = 0.62; grainAmp = 0.55; rough0 = 0.8; }
          aSeam(dEdge, 0.8);
          aStitch(dEdge - 1.35, tp, 1);
          if (Math.abs(dEdge - 0.6) < 3) A.wear = Math.max(A.wear, 0.35 * g2(dEdge - 0.6, 1.2) * vnoise(tp * 0.25, 0.5, 1 << 20, 1 << 20, seed + 70));
        }
        // creases: distal transverse, proximal transverse, thenar
        if (x > -14 && x < 42) aCrease(z - (-71 - 10 * Math.pow(clamp((40 - x) / 54), 1.5)), 0.5, 0.9);
        if (x > -38 && x < 26) aCrease(z - (-68 + ((x + 38) / 63) * 12), 0.45, 0.8);
        { const rr = Math.hypot(x + 30, z + 30); if (x > -32 && z < -10 && z > -70) aCrease(rr - 22, 0.5, 0.85 * smooth(-32, -26, x)); }
        for (const F of FINGERS) A.burn = Math.max(A.burn, 0.45 * g2(Math.hypot(x - F.base[0] * 1000, z - (F.base[2] * 1000 + 8)), 7));
        // pinky-edge and index-edge panel seams (stitched on the palm side)
        { const d = (a - 0.985) * C, on = smooth(0.08, 0.14, zn) * (1 - smooth(0.82, 0.88, zn)); if (on > 0 && Math.abs(d) < 3) { aSeam(d, on); aStitch(d + 1.05, z, on); } }
        { const d = (a - 0.515) * C, on = smooth(0.55, 0.6, zn) * (1 - smooth(0.9, 0.95, zn)); if (on > 0 && Math.abs(d) < 3) { aSeam(d, on); aStitch(d - 1.05, z, on); } }
      }
    } else if (reg === 6) {
      // ---- cuff gauntlet (u around from +X, v: hand end 0 .. hem 1)
      const R = GLOVE_ATLAS.cuff;
      const a = (px - R[0]) / R[2], b = (py - R[1]) / R[3];
      const th = a * TAU, sn = Math.sin(th);
      C = 222; X = a * C; Y = b * (cz1 - cz0) * 1000;
      col = CUFFC; cellMM = 1.1; ax = 1.15;
      const Yw = 0.13 * (cz1 - cz0) * 1000;
      { const d = Y - Yw; if (Math.abs(d) < 3) { aSeam(d); aStitch(d - 1.25, X); } }
      if (Y > Yw) {
        const d = (a - 0.75) * C;
        if (Math.abs(d) < 4) { aSeam(d); aStitch(d - 1.4, Y); aStitch(d + 1.4, Y); }
        // wrist folds on the palm side
        const fw = smooth(0.1, 0.6, -sn) * (1 - smooth(Yw + 14, Yw + 22, Y));
        if (fw > 0) for (let q = 0; q < 3; q++) aCrease(Y - (Yw + 4 + q * 4.2 + 1.2 * Math.sin(th * 3 + q)), 0.6, 0.7 * fw);
      }
      // tooled band: running lozenge chain (Lantern Oath) between two tooled lines
      const Yb0 = 0.64 * (cz1 - cz0) * 1000, Yb1 = 0.86 * (cz1 - cz0) * 1000;
      if (Y > Yb0 - 1 && Y < Yb1 + 1) {
        const w = (Y - (Yb0 + Yb1) / 2) / ((Yb1 - Yb0) / 2);
        const cu = ((X / 9) % 1 + 1) % 1, fx = (cu - 0.5) * 2;
        const loz = g2(Math.abs(fx) + Math.abs(w) * 1.15 - 0.62, 0.07);
        const dot = g2(Math.hypot(fx, w * 1.2), 0.12);
        const edge = g2(Math.abs(w) - 1, 0.09);
        const tool = Math.max(loz, dot, edge);
        A.h -= 0.2 * tool; A.crease = Math.max(A.crease, 0.45 * tool);
      }
      // hem: binding + stitch row
      const Yh = (cz1 - cz0) * 1000;
      binding = smooth(Yh - 4.2, Yh - 3.6, Y);
      { const d = Y - (Yh - 5.6); if (Math.abs(d) < 2) aStitch(d, X); }
      if (Y > Yh - 12) A.wear = Math.max(A.wear, 0.5 * binding * smooth(0.45, 0.8, vnoise(X * 0.12, 0.5, Math.round(C * 0.12), 1 << 20, seed + 80)) + 0.25 * smooth(0.2, 0.9, sn) * smooth(Yh - 12, Yh, Y));
    } else if (reg === 7) {
      // ---- strap: burnished edges, two stitch rows
      const R = GLOVE_ATLAS.strap;
      const a = (px - R[0]) / R[2], b = (py - R[1]) / R[3];
      C = 236; X = a * C; Y = b * 17;
      col = STRAPC; cellMM = 0.7; grainAmp = 0.6; rough0 = 0.55;
      const e = Math.min(b, 1 - b);
      A.h -= 0.5 * (1 - smooth(0, 0.14, e));
      A.burn = Math.max(A.burn, 0.8 * (1 - smooth(0.04, 0.12, e)));
      aStitch(Y - 2.3, X); aStitch(Y - 14.7, X);
    } else if (reg === 8) {
      // ---- brass press stud (dome UVs: centre 0.5, rim radius 0.45); leather outside
      const R = GLOVE_ATLAS.metal;
      const a = (px - R[0]) / R[2], b = (py - R[1]) / R[3];
      const rr = Math.hypot(a - 0.5, b - 0.5) / 0.45;
      if (rr <= 1.04) brass = rr;
      col = STRAPC; C = 0; X = a * 40; Y = b * 40;
    }

    // ---------------- leather base (shared)
    let r, g, bl, rough;
    if (brass >= 0) {
      const rr = brass;
      const tarn = smooth(0.7, 1.0, rr) * 0.7 + 0.25 * fbm(u, v, 60, 60, 2, seed + 90);
      const ringG = g2(rr - 0.7, 0.05);
      r = mix(0.8, 0.34, tarn) * (1 - 0.35 * ringG); g = mix(0.6, 0.25, tarn) * (1 - 0.35 * ringG); bl = mix(0.3, 0.11, tarn) * (1 - 0.35 * ringG);
      A.h = -0.35 * ringG + 0.1 * (1 - rr * rr);
      rough = 0.22 + 0.25 * tarn; metal = 1;
    } else {
      const nx = C > 0 ? Math.max(1, Math.round(C / (cellMM * ax))) : 0;
      const sx = C > 0 ? nx / C : 1 / (cellMM * ax);
      const cl = cell2(X * sx, Y / (cellMM * ay), nx, seed + 3);
      const edge = cl.f2 - cl.f1;
      const pebble = smooth(0.0, 0.3, edge);
      const crown = 1 - smooth(0.05, 0.75, cl.f1);
      const flow = vnoise(X / 6, Y / 6, C > 0 ? Math.max(1, Math.round(C / 6)) : 1 << 20, 1 << 20, seed + 5);
      const mott = vnoise(X / 22, Y / 22, C > 0 ? Math.max(1, Math.round(C / 22)) : 1 << 20, 1 << 20, seed + 7);
      const crack = flow > 0.55 ? smooth(0.045, 0.0, Math.abs(vnoise(X / 2.2, Y / 2.2, C > 0 ? Math.max(1, Math.round(C / 2.2)) : 1 << 20, 1 << 20, seed + 9) - 0.5)) * smooth(0.55, 0.8, flow) : 0;
      const gp = grainAmp * (1 - pole);
      A.h += gp * (0.05 * pebble + 0.028 * crown - 0.025 * crack) + 0.035 * flow * (1 - pole);
      const lum = (1 - 0.14 * (1 - pebble) * (1 - pole)) * (0.88 + 0.24 * mott) * (1 - 0.1 * crack * (1 - pole));
      r = col[0] * lum; g = col[1] * lum; bl = col[2] * lum;
      rough = rough0 + 0.08 * (1 - pebble) + 0.08 * (mott - 0.5) + 0.06 * crack;
      // binding on the cuff hem: darker, smoother, slightly raised
      if (binding > 0) { r = mix(r, 0.085, binding); g = mix(g, 0.05, binding); bl = mix(bl, 0.035, binding); rough = mix(rough, 0.36, binding); A.h += 0.08 * binding; }
      // A.wear (scuffed, lighter, matte) and burnish (darker, smoother)
      // wear: the top finish rubbed off the crowns (lighter, polished, grain flattened), broken up by noise
      const wn = A.wear > 0.01 ? Math.min(1, A.wear * (0.5 + 0.5 * smooth(0.25, 0.75, 0.7 * vnoise(X / 2.4, Y / 2.4, C > 0 ? Math.max(1, Math.round(C / 2.4)) : 1 << 20, 1 << 20, seed + 11) + 0.3 * pebble))) : 0;
      r = mix(r, WEAR[0], wn); g = mix(g, WEAR[1], wn); bl = mix(bl, WEAR[2], wn); rough -= 0.13 * wn; A.h -= 0.02 * wn * pebble;
      r *= 1 - 0.2 * A.burn; g *= 1 - 0.22 * A.burn; bl *= 1 - 0.22 * A.burn; rough -= 0.07 * A.burn;
      // creases / seams darken
      const cd = clamp(A.crease);
      r *= 1 - 0.5 * cd; g *= 1 - 0.53 * cd; bl *= 1 - 0.53 * cd; rough += 0.08 * cd;
      // stitch holes + waxed thread
      r *= 1 - 0.6 * A.hole; g *= 1 - 0.6 * A.hole; bl *= 1 - 0.6 * A.hole; A.h -= 0.12 * A.hole;
      if (A.thread > 0.01) {
        const tw = A.thread * A.twist;
        r = mix(r, THREAD[0] * A.twist, A.thread); g = mix(g, THREAD[1] * A.twist, A.thread); bl = mix(bl, THREAD[2] * A.twist, A.thread);
        A.h += 0.26 * tw; rough = mix(rough, 0.7, A.thread);
      }
    }
    o.r = r; o.g = g; o.b = bl; o.h = A.h; o.rough = clamp(rough, brass >= 0 ? 0.2 : 0.42, 0.95); o.metal = metal;
  };
}

/**
 * Robe sleeve: u around (tiles), v along from the hem (0) to the elbow (1, ~0.42 m).
 * Bands: lining (inside), silver piping hem roll, embroidered trim, navy wool.
 */
export const SLEEVE_BANDS = { lining: 0.13, hem: 0.18, trim0: 0.185, trim1: 0.3, length: 0.46 };
function paintSleeve(seed) {
  const B = SLEEVE_BANDS;
  return (u, v, o) => {
    const weave = (Math.sin(u * Math.PI * 2 * 180) * Math.sin(v * Math.PI * 2 * 200) * 0.5 + 0.5);
    const twill = (((u * 160 + v * 200) % 1) + 1) % 1;
    const fiber = fbm(u, v, 40, 80, 3, seed);
    const fold = fbm(u, v, 3, 2, 3, seed + 6);
    let r, g, b, h, rough, metal = 0;
    if (v < B.lining) {
      // satin lining (deep blue-black)
      const sat = fbm(u, v, 8, 6, 2, seed + 13);
      r = 0.03 + 0.02 * sat; g = 0.035 + 0.02 * sat; b = 0.065 + 0.03 * sat; h = sat * 0.1; rough = 0.42;
    } else if (v < B.hem) {
      // rolled hem with twisted silver piping
      const p = (v - B.lining) / (B.hem - B.lining);
      const twist = Math.sin((u * 64 + p * 2) * Math.PI * 2) * 0.5 + 0.5;
      const silver = smooth(0.25, 0.4, p) * smooth(0.95, 0.75, p);
      r = mix(0.05, 0.72, silver * (0.6 + 0.4 * twist)); g = mix(0.06, 0.74, silver * (0.6 + 0.4 * twist)); b = mix(0.12, 0.8, silver * (0.6 + 0.4 * twist));
      h = Math.sin(p * Math.PI) * 0.6 + twist * 0.2 * silver; rough = mix(0.7, 0.3, silver); metal = silver * 0.9;
    } else {
      // navy wool body
      const wool = 0.65 * fiber + 0.2 * weave + 0.15 * twill;
      r = 0.045 + 0.035 * wool; g = 0.06 + 0.04 * wool; b = 0.135 + 0.07 * wool;
      const dusty = smooth(0.62, 0.86, fold) * 0.18;
      r += dusty * 0.08; g += dusty * 0.08; b += dusty * 0.07;
      h = wool * 0.35 + fold * 0.2; rough = 0.86 - 0.08 * fiber;
      if (v >= B.trim0 && v < B.trim1) {
        // embroidered trim: two silver bands framing a running lantern-flame motif (Lantern Oath)
        const w = (v - B.trim0) / (B.trim1 - B.trim0);
        const edge = smooth(0.05, 0.0, Math.abs(w - 0.1)) + smooth(0.05, 0.0, Math.abs(w - 0.9));
        // lozenge chain with a lantern dot in each link
        const cu = (u * 18) % 1, cw = (w - 0.5) / 0.3;
        const fx = (cu - 0.5) * 2, fy = cw;
        const loz = smooth(0.11, 0.035, Math.abs(Math.abs(fx) + Math.abs(fy) * 1.1 - 0.66));
        const dot = smooth(0.17, 0.09, Math.hypot(fx, fy * 1.2));
        const flame = Math.max(loz, dot);
        const dots = 0;
        const thread = Math.max(edge, flame * 0.95, dots);
        const stitch = 0.75 + 0.25 * Math.sin((u * 900 + w * 40) * Math.PI);
        if (thread > 0.01) {
          const gold = flame > edge ? 1 : 0;
          const sr = gold ? 0.82 : 0.74, sg = gold ? 0.66 : 0.76, sb = gold ? 0.36 : 0.82;
          r = mix(r, sr * stitch, thread); g = mix(g, sg * stitch, thread); b = mix(b, sb * stitch, thread);
          h += thread * 0.5 * stitch; rough = mix(rough, 0.38, thread); metal = thread * 0.75;
        } else {
          // deeper navy ground under the embroidery
          r *= 0.75; g *= 0.75; b *= 0.85;
        }
      }
    }
    o.r = r; o.g = g; o.b = b; o.h = h; o.rough = rough; o.metal = metal;
  };
}

/** Crystal facets: subtle internal veils + emissive mask for the glowing core. */
function paintCrystal(seed) {
  return (u, v, o) => {
    const veil = fbm(u, v, 4, 4, 4, seed);
    const sp = smooth(0.7, 0.95, fbm(u, v, 30, 30, 1, seed + 2));
    o.r = 0.85 + 0.15 * veil; o.g = 0.85 + 0.15 * veil; o.b = 0.85 + 0.15 * veil;
    o.h = veil * 0.15; o.rough = 0.04 + 0.1 * veil; o.metal = 0;
    o.e = 0.55 + 0.45 * veil + sp * 0.5;
  };
}

/** All viewmodel texture sets. Sizes scale with q (1 = capture/play). */
export function buildViewmodelTextures(ctx) {
  const q = ctx.mode === 'playtest' ? 0.25 : 1;
  const S = (n) => Math.max(32, Math.round(n * q));
  const seed = (k) => (rngFor('weapons:tex:' + k).int(1, 1e6));
  return {
    wandWood: buildSet('vm_wand_wood', S(256), S(512), paintWandWood(seed('wand')), { normalStrength: 1.6 }),
    ebony: buildSet('vm_ebony', S(512), S(256), paintEbonyFiligree(seed('ebony')), { normalStrength: 1.8 }),
    brass: buildSet('vm_brass', S(256), S(256), paintMetal(seed('brass'), [0.78, 0.58, 0.3], { tarnish: [0.36, 0.27, 0.13], rough: 0.26, engrave: 0.6 })),
    silver: buildSet('vm_silver', S(256), S(256), paintMetal(seed('silver'), [0.86, 0.87, 0.9], { tarnish: [0.42, 0.4, 0.38], rough: 0.2, engrave: 0.7 })),
    steel: buildSet('vm_steel', S(256), S(256), paintMetal(seed('steel'), [0.36, 0.4, 0.47], { tarnish: [0.16, 0.17, 0.2], rough: 0.32, engrave: 1.0 })),
    wrap: buildSet('vm_wrap', S(256), S(256), paintWrap(seed('wrap')), { normalStrength: 3.0 }),
    glove: buildSet('vm_glove', S(GLOVE_ATLAS.W * 1.5), S(GLOVE_ATLAS.H * 1.5), paintGloveAtlas(seed('glove')), { normalStrength: 0.75 }),
    sleeve: buildSet('vm_sleeve', S(512), S(1024), paintSleeve(seed('sleeve')), { normalStrength: 1.4 }),
    crystal: buildSet('vm_crystal', S(128), S(128), paintCrystal(seed('crystal')), { normalStrength: 1.0, emissive: true }),
  };
}
