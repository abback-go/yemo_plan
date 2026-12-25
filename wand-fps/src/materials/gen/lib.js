// Procedural texture toolkit (pure JS, typed arrays, no DOM, no three).
// Runs in the main thread, in Web Workers and in node (dev previews).
// Conventions:
//   * Fields are Float32Array(w*h), row-major, ROW 0 = BOTTOM (v = 0), so a
//     generated array can be uploaded as a DataTexture with flipY = false.
//   * Every generator is tileable: all noise is periodic over the texture.
//   * Heights are in METRES; albedo is sRGB-encoded 0..1; roughness 0..1.
//   * Randomness only through rngFor(key) (ARCHITECTURE R2).
import { rngFor } from '../../engine/rng.js';

export { rngFor };

export const TAU = Math.PI * 2;
export const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export function sstep(a, b, x) {
  let t = (x - a) / (b - a);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
}
export const fract = (x) => x - Math.floor(x);
export const wrapi = (i, n) => ((i % n) + n) % n;

/** '#rrggbb' or 0xrrggbb -> [r,g,b] in 0..1 (sRGB). */
export function hex(c) {
  const v = typeof c === 'string' ? parseInt(c.replace('#', ''), 16) : c;
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}
export function mix3(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }

/** Texture size for a quality factor (1 = full). Power of two, >= 16. */
export function texSize(base, q) {
  let n = Math.max(16, Math.round(base * q));
  return 1 << Math.round(Math.log2(n));
}

/** Integer hash -> [0,1). Stateless, for per-cell lookups. */
export function hash2(x, y, s = 0) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 2246822519)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

// ---------------------------------------------------------------- noise

const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);

/**
 * One octave of tileable gradient noise added into `out` (scaled by amp).
 * cx, cy = lattice cells across the whole texture (integers => periodic).
 * Output range ~[-1, 1].
 */
export function gradNoiseAdd(out, w, h, cx, cy, rng, amp = 1, absMode = false) {
  cx = Math.max(1, cx | 0); cy = Math.max(1, cy | 0);
  const n = cx * cy;
  const gx = new Float32Array(n), gy = new Float32Array(n);
  for (let i = 0; i < n; i++) { const a = rng.next() * TAU; gx[i] = Math.cos(a) * 1.414; gy[i] = Math.sin(a) * 1.414; }
  const sx = cx / w, sy = cy / h;
  const X0 = new Int32Array(w), X1 = new Int32Array(w), TX = new Float32Array(w), FX = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    const f = x * sx; const i = Math.floor(f); const t = f - i;
    X0[x] = i % cx; X1[x] = (i + 1) % cx; TX[x] = t; FX[x] = fade(t);
  }
  // Bilinear blend is separable: per row, fold the Y interpolation into two
  // coefficients per lattice column (v_i(tx) = tx * P_i + Q_i), then lerp in X.
  const P = new Float32Array(cx), Q = new Float32Array(cx);
  for (let y = 0; y < h; y++) {
    const f = y * sy; const j = Math.floor(f); const ty = f - j; const fy = fade(ty);
    const r0 = (j % cy) * cx, r1 = ((j + 1) % cy) * cx;
    const ty1 = ty - 1, fy0 = 1 - fy;
    for (let i = 0; i < cx; i++) {
      P[i] = gx[r0 + i] * fy0 + gx[r1 + i] * fy;
      Q[i] = gy[r0 + i] * ty * fy0 + gy[r1 + i] * ty1 * fy;
    }
    let o = y * w;
    if (absMode) {
      for (let x = 0; x < w; x++, o++) {
        const tx = TX[x], a = X0[x], b = X1[x];
        const va = tx * P[a] + Q[a], vb = (tx - 1) * P[b] + Q[b];
        const v = va + (vb - va) * FX[x];
        out[o] += (1 - Math.abs(v)) * amp;
      }
    } else {
      for (let x = 0; x < w; x++, o++) {
        const tx = TX[x], a = X0[x], b = X1[x];
        const va = tx * P[a] + Q[a], vb = (tx - 1) * P[b] + Q[b];
        out[o] += (va + (vb - va) * FX[x]) * amp;
      }
    }
  }
  return out;
}

/**
 * Tileable fBm. cells = base lattice cells across X (Y follows aspect * ay).
 * opts: { octaves=5, gain=0.5, lac=2, ridged=false, ay=1 (cell aspect: >1 = features stretched along Y) }
 * Returns Float32Array normalised to ~[-1,1] (ridged: ~[0,1]).
 */
export function fbm(w, h, cells, key, opts = {}) {
  const { octaves = 5, gain = 0.5, lac = 2, ridged = false, ay = 1 } = opts;
  const out = new Float32Array(w * h);
  const rng = typeof key === 'object' ? key : rngFor('fbm:' + key);
  let amp = 1, sum = 0, c = cells;
  for (let o = 0; o < octaves; o++) {
    const cx = Math.round(c), cy = Math.max(1, Math.round((c * h) / w / ay));
    if (cx > w / 2) break;
    gradNoiseAdd(out, w, h, cx, cy, rng, amp, ridged);
    sum += amp; amp *= gain; c *= lac;
  }
  const inv = 1 / sum;
  for (let i = 0; i < out.length; i++) out[i] *= inv;
  return out;
}

/** Remap a field in place to [0,1] using its own min/max. */
export function normalize01(f) {
  let mn = Infinity, mx = -Infinity;
  for (let i = 0; i < f.length; i++) { const v = f[i]; if (v < mn) mn = v; if (v > mx) mx = v; }
  const s = mx > mn ? 1 / (mx - mn) : 0;
  for (let i = 0; i < f.length; i++) f[i] = (f[i] - mn) * s;
  return f;
}

/** Bilinear sample with wrap (x,y in pixels). */
export function sample(f, w, h, x, y) {
  const fx = Math.floor(x), fy = Math.floor(y);
  const tx = x - fx, ty = y - fy;
  const x0 = wrapi(fx, w), x1 = (x0 + 1) % w, y0 = wrapi(fy, h), y1 = (y0 + 1) % h;
  const a = f[y0 * w + x0], b = f[y0 * w + x1], c = f[y1 * w + x0], d = f[y1 * w + x1];
  return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
}

/** Domain-warp a field: out(x,y) = f(x + ax*wx(x,y), y + ay*wy(x,y)) (pixels). */
export function warp(f, w, h, wx, wy, ax, ay = ax) {
  const out = new Float32Array(w * h);
  for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o++) out[o] = sample(f, w, h, x + wx[o] * ax, y + wy[o] * ay);
  return out;
}

/** Separable wrap-around box blur (radius in px). Repeat for gaussian-ish. */
export function boxBlur(src, w, h, r, passes = 2) {
  r = Math.max(1, Math.min(Math.round(r), (Math.min(w, h) >> 1) - 1));
  const inv = 1 / (2 * r + 1);
  const a = Float32Array.from(src), b = new Float32Array(w * h);
  const addX = new Int32Array(w), subX = new Int32Array(w), addY = new Int32Array(h), subY = new Int32Array(h);
  for (let x = 0; x < w; x++) { addX[x] = (x + r + 1) % w; subX[x] = wrapi(x - r, w); }
  for (let y = 0; y < h; y++) { addY[y] = ((y + r + 1) % h) * w; subY[y] = wrapi(y - r, h) * w; }
  const col = new Float32Array(w);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) {
      const row = y * w;
      let s = 0;
      for (let k = -r; k <= r; k++) s += a[row + wrapi(k, w)];
      for (let x = 0; x < w; x++) { b[row + x] = s * inv; s += a[row + addX[x]] - a[row + subX[x]]; }
    }
    col.fill(0);
    for (let k = -r; k <= r; k++) { const rr = wrapi(k, h) * w; for (let x = 0; x < w; x++) col[x] += b[rr + x]; }
    for (let y = 0; y < h; y++) {
      const row = y * w, ra = addY[y], rs = subY[y];
      for (let x = 0; x < w; x++) { a[row + x] = col[x] * inv; col[x] += b[ra + x] - b[rs + x]; }
    }
  }
  return a;
}

/**
 * Tileable Voronoi over cx*cy jittered cells. Distances in CELL units.
 * Returns { f1, edge, id, ox, oy } where edge = distance to the nearest
 * cell border, (ox, oy) = pixel - site vector, id = site index.
 */
export function voronoi(w, h, cx, cy, key, jitter = 0.85, wx = null, wy = null, wamp = 0) {
  const rng = typeof key === 'object' ? key : rngFor('vor:' + key);
  const n = cx * cy;
  const sx = new Float32Array(n), sy = new Float32Array(n);
  for (let i = 0; i < n; i++) { sx[i] = 0.5 + (rng.next() - 0.5) * jitter; sy[i] = 0.5 + (rng.next() - 0.5) * jitter; }
  const f1 = new Float32Array(w * h), edge = new Float32Array(w * h), id = new Int32Array(w * h);
  const ox = new Float32Array(w * h), oy = new Float32Array(w * h);
  const kx = cx / w, ky = cy / h;
  const NX = new Float32Array(9), NY = new Float32Array(9);
  for (let y = 0, o = 0; y < h; y++) {
    const fy0 = (y + 0.5) * ky;
    for (let x = 0; x < w; x++, o++) {
      let fx = (x + 0.5) * kx, fy = fy0;
      if (wx) { fx += wx[o] * wamp; fy += wy[o] * wamp; }
      const ix = Math.floor(fx), iy = Math.floor(fy);
      let best = 1e9, bx = 0, by = 0, bid = 0, m = 0;
      for (let j = -1; j <= 1; j++) {
        const cyy = iy + j, wyy = wrapi(cyy, cy);
        for (let i = -1; i <= 1; i++, m++) {
          const cxx = ix + i, k = wyy * cx + wrapi(cxx, cx);
          const px = cxx + sx[k], py = cyy + sy[k];
          NX[m] = px; NY[m] = py;
          const dx = px - fx, dy = py - fy, d = dx * dx + dy * dy;
          if (d < best) { best = d; bx = px; by = py; bid = k; }
        }
      }
      let e = 1e9;
      for (let k = 0; k < 9; k++) {
        const px = NX[k], py = NY[k];
        let nx = px - bx, ny = py - by;
        const l2 = nx * nx + ny * ny;
        if (l2 < 1e-10) continue;
        const il = 1 / Math.sqrt(l2); nx *= il; ny *= il;
        const dd = ((px + bx) * 0.5 - fx) * nx + ((py + by) * 0.5 - fy) * ny;
        if (dd < e) e = dd;
      }
      f1[o] = Math.sqrt(best); edge[o] = e; id[o] = bid; ox[o] = fx - bx; oy[o] = fy - by;
    }
  }
  return { f1, edge, id, ox, oy, n };
}

/** Sparse random dots (pits, specks): returns field 0..1 with soft discs. */
export function dots(w, h, count, rMin, rMax, key, out = new Float32Array(w * h), mode = 'max') {
  const rng = rngFor('dots:' + key);
  for (let k = 0; k < count; k++) {
    const cx = rng.next() * w, cy = rng.next() * h, r = rMin + (rMax - rMin) * rng.next() * rng.next();
    const v = 0.5 + 0.5 * rng.next();
    const R = Math.ceil(r + 1);
    for (let j = -R; j <= R; j++) {
      const yy = wrapi(Math.floor(cy) + j, h);
      for (let i = -R; i <= R; i++) {
        const xx = wrapi(Math.floor(cx) + i, w);
        const dx = Math.floor(cx) + i + 0.5 - cx, dy = Math.floor(cy) + j + 0.5 - cy;
        const d = Math.sqrt(dx * dx + dy * dy);
        const a = clamp01(r - d + 0.5) * v;
        if (a <= 0) continue;
        const o = yy * w + xx;
        if (mode === 'max') { if (a > out[o]) out[o] = a; } else out[o] += a;
      }
    }
  }
  return out;
}

/** Draw an anti-aliased capsule stroke into a field (max blend). Coordinates in px, wraps. */
export function stroke(f, w, h, x0, y0, x1, y1, r, v = 1, mode = 'max') {
  const minx = Math.floor(Math.min(x0, x1) - r - 1), maxx = Math.ceil(Math.max(x0, x1) + r + 1);
  const miny = Math.floor(Math.min(y0, y1) - r - 1), maxy = Math.ceil(Math.max(y0, y1) + r + 1);
  const dx = x1 - x0, dy = y1 - y0, ll = dx * dx + dy * dy || 1e-9;
  for (let y = miny; y <= maxy; y++) {
    const yy = wrapi(y, h);
    for (let x = minx; x <= maxx; x++) {
      const px = x + 0.5 - x0, py = y + 0.5 - y0;
      let t = (px * dx + py * dy) / ll; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = px - dx * t, ey = py - dy * t;
      const d = Math.sqrt(ex * ex + ey * ey);
      const a = clamp01(r - d + 0.5);
      if (a <= 0) continue;
      const o = yy * w + wrapi(x, w);
      const val = a * v;
      if (mode === 'max') { if (val > f[o]) f[o] = val; }
      else if (mode === 'add') f[o] += val;
      else if (mode === 'min') { const m = 1 - val; if (m < f[o]) f[o] = m; }
    }
  }
}

// ------------------------------------------------------------ surfaces

/** A material surface under construction (all fields per pixel). */
export function surface(w, h) {
  const n = w * h;
  return {
    w, h,
    H: new Float32Array(n),            // height (m)
    R: new Float32Array(n), G: new Float32Array(n), B: new Float32Array(n), // sRGB albedo
    Ro: new Float32Array(n).fill(0.8), // roughness
    Me: new Float32Array(n),           // metalness
    AO: null,                          // optional explicit AO (else from height)
    A: null,                           // optional alpha (replaces AO in albedo.a)
  };
}

/** Cavity / ambient occlusion from a height field (m). 1 = open, 0 = deep. */
export function cavityAO(H, w, h, pxSize, radii = [0.01, 0.04], weights = [60, 18]) {
  const ao = new Float32Array(w * h).fill(1);
  for (let k = 0; k < radii.length; k++) {
    const b = boxBlur(H, w, h, radii[k] / pxSize, 2);
    const s = weights[k];
    for (let i = 0; i < ao.length; i++) { const d = b[i] - H[i]; if (d > 0) ao[i] -= d * s; }
  }
  for (let i = 0; i < ao.length; i++) ao[i] = clamp(ao[i], 0.05, 1);
  return ao;
}

/**
 * Pack a surface into the two RGBA8 maps the shaders expect:
 *   alb: rgb = sRGB albedo, a = AO/cavity (or alpha when s.A is set)
 *   nrm: rg = tangent normal xy (0.5 bias), b = roughness, a = metalness
 * opts: { tileX, tileY (metres covered), normalScale=1, aoRadii, aoWeights,
 *         aoAlbedo = fraction of AO baked into albedo (0..1) }
 */
export function pack(s, opts = {}) {
  const { w, h } = s;
  const pxX = (opts.tileX || 1) / w, pxY = (opts.tileY || opts.tileX || 1) / h;
  const ns = opts.normalScale ?? 1;
  const H = s.H;
  const ao = s.AO || cavityAO(H, w, h, Math.min(pxX, pxY), opts.aoRadii, opts.aoWeights);
  const aoAlb = opts.aoAlbedo ?? 0.35;
  // Uint8ClampedArray clamps + rounds on store; exported as Uint8Array views (no copy)
  const alb = new Uint8ClampedArray(w * h * 4), nrm = new Uint8ClampedArray(w * h * 4);
  const ix = ns / (2 * pxX), iy = ns / (2 * pxY);
  const XM = new Int32Array(w), XP = new Int32Array(w);
  for (let x = 0; x < w; x++) { XM[x] = (x - 1 + w) % w; XP[x] = (x + 1) % w; }
  const { R, G, B, Ro, Me } = s, A = s.A;
  for (let y = 0, o = 0; y < h; y++) {
    const ym = ((y - 1 + h) % h) * w, yp = ((y + 1) % h) * w, row = y * w;
    for (let x = 0; x < w; x++, o++) {
      const dx = (H[row + XP[x]] - H[row + XM[x]]) * ix;
      const dy = (H[yp + x] - H[ym + x]) * iy;
      const inv = 127.5 / Math.sqrt(dx * dx + dy * dy + 1);
      const p = o * 4;
      nrm[p] = 127.5 - dx * inv;
      nrm[p + 1] = 127.5 - dy * inv;
      nrm[p + 2] = Ro[o] * 255;
      nrm[p + 3] = Me[o] * 255;
      const d = (1 - aoAlb * (1 - ao[o])) * 255;
      alb[p] = R[o] * d;
      alb[p + 1] = G[o] * d;
      alb[p + 2] = B[o] * d;
      alb[p + 3] = (A ? A[o] : ao[o]) * 255;
    }
  }
  return { w, h, alb: new Uint8Array(alb.buffer), nrm: new Uint8Array(nrm.buffer) };
}

export function setRGB(s, o, c, k = 1) { s.R[o] = c[0] * k; s.G[o] = c[1] * k; s.B[o] = c[2] * k; }

/**
 * Authored mip chain for a CX x CY atlas of n x n cells: 2x2 box filter that
 * never crosses a cell (no bleeding between panels), normals flattened with
 * distance, and (pullContrast) the colour contrast of the smallest levels
 * pulled toward each cell's mean (kills shimmer). Returns [{ w, h, alb, nrm }].
 */
export function atlasMips(r, n, CX, CY, pullContrast = false) {
  const mips = [];
  let W = r.w, H = r.h, A = r.alb, B = r.nrm;
  // per-cell mean colour of the base level
  const mean = [];
  for (let c = 0; c < CX * CY; c++) {
    const ox = (c % CX) * n, oy = Math.floor(c / CX) * n; let sr = 0, sg = 0, sb = 0;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const p = ((oy + y) * W + ox + x) * 4; sr += A[p]; sg += A[p + 1]; sb += A[p + 2]; }
    mean.push([sr / (n * n), sg / (n * n), sb / (n * n)]);
  }
  const levels = Math.round(Math.log2(Math.max(W, H)));
  for (let l = 1; l <= levels; l++) {
    const w2 = Math.max(1, W >> 1), h2 = Math.max(1, H >> 1);
    const a2 = new Uint8Array(w2 * h2 * 4), b2 = new Uint8Array(w2 * h2 * 4);
    const cell = n >> l;
    const flat = Math.pow(0.8, l);
    const pull = !pullContrast ? 0 : cell <= 1 ? 0.85 : cell <= 2 ? 0.65 : cell <= 4 ? 0.45 : cell <= 8 ? 0.25 : 0;
    for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) {
      const x0 = Math.min(W - 1, x * 2), x1 = Math.min(W - 1, x * 2 + 1), y0 = Math.min(H - 1, y * 2), y1 = Math.min(H - 1, y * 2 + 1);
      const p = (y * w2 + x) * 4, q0 = (y0 * W + x0) * 4, q1 = (y0 * W + x1) * 4, q2 = (y1 * W + x0) * 4, q3 = (y1 * W + x1) * 4;
      for (let ch = 0; ch < 4; ch++) {
        a2[p + ch] = (A[q0 + ch] + A[q1 + ch] + A[q2 + ch] + A[q3 + ch] + 2) >> 2;
        b2[p + ch] = (B[q0 + ch] + B[q1 + ch] + B[q2 + ch] + B[q3 + ch] + 2) >> 2;
      }
      if (pull > 0 && cell >= 1) {
        const c = Math.min(CY - 1, Math.floor(y / cell)) * CX + Math.min(CX - 1, Math.floor(x / cell)), m = mean[c];
        for (let ch = 0; ch < 3; ch++) a2[p + ch] = Math.round(a2[p + ch] + (m[ch] - a2[p + ch]) * pull);
      }
    }
    // flatten normals relative to this level's own average (output only, keep the box chain unflattened)
    const out = new Uint8Array(b2);
    for (let i = 0; i < w2 * h2; i++) { const p = i * 4; out[p] = Math.round(127.5 + (b2[p] - 127.5) * flat); out[p + 1] = Math.round(127.5 + (b2[p + 1] - 127.5) * flat); }
    mips.push({ w: w2, h: h2, alb: a2, nrm: out });
    W = w2; H = h2; A = a2; B = b2;
  }
  return mips;
}
