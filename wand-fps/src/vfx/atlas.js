// OWNER: vfx. Procedural texture atlas (2048², 8×8 cells of 256 px, RGBA8,
// mipmapped) and the colour/size-over-life curve texture. Everything is
// generated at boot from seeded noise and canvas vector drawing — no asset
// files. Cell encodings:
//   emissive cells : rgb = colour/intensity detail, a = coverage
//   lit cells      : rgb = sprite-space normal (0.5 + 0.5 n), a = density
//   decal cells    : rgb = glow mask (emissive heat), a = soot cover
//                    (frost: rgb = sparkle detail, a = coverage, lit by CPU)
//   ribbon cells   : u = along the trail (0 tail .. 1 head), v = across
import * as THREE from 'three';
import { rngFor } from '../engine/rng.js';

export const CELL = {
  glow: 0, core: 1, star: 2, flare: 3, spark: 4, ring: 5, shockRing: 6, mote: 7,
  smoke0: 8, smoke1: 9, smoke2: 10, smoke3: 11, dust: 12, wisp: 13, ember: 14, mist: 15,
  chip0: 16, chip1: 17, splinter: 18, glass: 19, ash: 20, snow: 21, ice: 22, diamond: 23,
  circleCast: 24, circleWard: 25, circleSigil: 26, glyph0: 27, // 27..31
  scorch: 32, blast: 33, runeBurn: 34, frost: 35, crater: 36, cracks: 37, molten: 38, arcaneBurn: 39,
  ribEnergy: 40, ribSmoke: 41, ribSpectral: 42, speedLine: 43, arc: 44, ribSparkle: 45, ribFire: 46, ribFrost: 47,
  burst0: 48,   // 48..55 arcane burst flipbook (8)
  fire0: 56,    // 56..63 fireball flipbook (8)
};
export const GLYPHS = 5;

const N = 256, G = 8, SIZE = N * G;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sat = (x) => clamp(x, 0, 1);
const ss = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

// ------------------------------------------------------------ value noise
function makeNoise(key) {
  const r = rngFor('vfx:noise:' + key);
  const perm = new Uint8Array(512);
  const vals = new Float32Array(256);
  for (let i = 0; i < 256; i++) { perm[i] = i; vals[i] = r.next(); }
  for (let i = 255; i > 0; i--) { const j = r.int(0, i); const t = perm[i]; perm[i] = perm[j]; perm[j] = t; }
  for (let i = 0; i < 256; i++) perm[256 + i] = perm[i];
  const h = (x, y) => vals[perm[(perm[x & 255] + y) & 511] & 255];
  function n2(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    let fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }
  function fbm(x, y, oct = 4, lac = 2.03, gain = 0.5) {
    let s = 0, a = 0.5, norm = 0;
    for (let o = 0; o < oct; o++) { s += a * n2(x, y); norm += a; x *= lac; y *= lac; a *= gain; }
    return s / norm;
  }
  return { n2, fbm };
}

export function buildAtlas() {
  const data = new Uint8Array(SIZE * SIZE * 4);
  const buf = new Float32Array(N * N * 4);
  const H = new Float32Array(N * N);

  function commit(cell) {
    const cx = (cell % G) * N, cy = Math.floor(cell / G) * N;
    for (let y = 0; y < N; y++) {
      let o = ((cy + y) * SIZE + cx) * 4, i = y * N * 4;
      for (let x = 0; x < N * 4; x++) data[o++] = Math.round(sat(buf[i++]) * 255);
    }
  }
  /** fn(u, v, out) with u,v in 0..1 (v up); out = [r,g,b,a]. */
  function put(cell, fn) {
    const o = [0, 0, 0, 0];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      o[0] = o[1] = o[2] = 1; o[3] = 0;
      fn((x + 0.5) / N, (y + 0.5) / N, o);
      const i = (y * N + x) * 4;
      buf[i] = o[0]; buf[i + 1] = o[1]; buf[i + 2] = o[2]; buf[i + 3] = o[3];
    }
    commit(cell);
  }
  /** Lit cell: density fn(u,v)->[density, height]; normal from the height gradient blended with a dome normal. */
  function putLit(cell, fn, { dome = 0.65, bump = 6 } = {}) {
    const D = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const r = fn((x + 0.5) / N, (y + 0.5) / N);
      D[y * N + x] = r[0]; H[y * N + x] = r[1];
    }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x;
      const hx = H[y * N + Math.min(N - 1, x + 1)] - H[y * N + Math.max(0, x - 1)];
      const hy = H[Math.min(N - 1, y + 1) * N + x] - H[Math.max(0, y - 1) * N + x];
      const u = (x + 0.5) / N * 2 - 1, v = (y + 0.5) / N * 2 - 1;
      const rr = Math.min(0.999, u * u + v * v);
      let nx = -hx * bump * N / 64 + u * dome, ny = -hy * bump * N / 64 + v * dome, nz = Math.sqrt(1 - rr) * dome + (1 - dome);
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      const k = i * 4;
      buf[k] = nx * 0.5 + 0.5; buf[k + 1] = ny * 0.5 + 0.5; buf[k + 2] = nz * 0.5 + 0.5; buf[k + 3] = D[i];
    }
    commit(cell);
  }
  // scratch canvas for vector work (white on black, read back as luminance)
  const cv = document.createElement('canvas'); cv.width = N; cv.height = N;
  const g = cv.getContext('2d', { willReadFrequently: true });
  function canvasLum(draw) {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.shadowBlur = 0;
    g.fillStyle = '#000'; g.fillRect(0, 0, N, N);
    g.strokeStyle = '#fff'; g.fillStyle = '#fff';
    g.lineCap = 'round'; g.lineJoin = 'round';
    draw(g);
    const img = g.getImageData(0, 0, N, N).data;
    const L = new Float32Array(N * N);
    // canvas rows are top-down; atlas rows are bottom-up (v up)
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) L[(N - 1 - y) * N + x] = img[(y * N + x) * 4] / 255;
    return L;
  }
  const sample = (L, u, v) => {
    const x = clamp(Math.floor(u * N), 0, N - 1), y = clamp(Math.floor(v * N), 0, N - 1);
    return L[y * N + x];
  };

  const nz = makeNoise('a'), nz2 = makeNoise('b'), nz3 = makeNoise('c');

  // ============================================================ row 0: glows
  put(CELL.glow, (u, v, o) => { const r = Math.hypot(u - 0.5, v - 0.5) * 2; o[3] = (Math.exp(-r * r * 12) * 0.7 + Math.exp(-r * r * 3.5) * 0.3) * ss(1, 0.82, r); });
  put(CELL.core, (u, v, o) => { const r = Math.hypot(u - 0.5, v - 0.5) * 2; o[3] = sat(Math.exp(-r * r * 70) + Math.exp(-r * r * 12) * 0.35 + Math.exp(-r * r * 3) * 0.1) * ss(1, 0.85, r); });
  put(CELL.star, (u, v, o) => {
    const x = u - 0.5, y = v - 0.5, r = Math.hypot(x, y) * 2;
    const ray = (a, b, w) => Math.exp(-Math.abs(b) * w) * Math.pow(sat(1 - Math.abs(a) * 2), 2.2);
    const d1 = (x + y) * 0.7071, d2 = (x - y) * 0.7071;
    o[3] = sat(ray(x, y, 90) + ray(y, x, 90) + 0.45 * (ray(d1, d2, 120) + ray(d2, d1, 120)) * ss(0.7, 0, r) + Math.exp(-r * r * 40)) * ss(1, 0.9, r);
  });
  put(CELL.flare, (u, v, o) => {
    const x = (u - 0.5) * 2, y = (v - 0.5) * 2;
    o[3] = sat(Math.exp(-y * y * 700) * Math.pow(sat(1 - Math.abs(x)), 2.5) + Math.exp(-y * y * 60) * Math.pow(sat(1 - Math.abs(x)), 6) * 0.3 + Math.exp(-(x * x + y * y) * 40) * 0.6);
  });
  put(CELL.spark, (u, v, o) => {
    const y = (v - 0.5) * 2;
    const along = ss(0.0, 0.8, u) * ss(1.0, 0.9, u);
    o[3] = sat(along * (Math.exp(-y * y * 30) * 0.9 + Math.exp(-y * y * 4) * 0.15));
    const hot = Math.exp(-y * y * 80) * ss(0.4, 0.95, u);
    o[0] = o[1] = o[2] = 0.75 + 0.25 * hot;
  });
  put(CELL.ring, (u, v, o) => { const r = Math.hypot(u - 0.5, v - 0.5) * 2; o[3] = Math.exp(-Math.pow((r - 0.84) / 0.03, 2)) + Math.exp(-Math.pow((r - 0.84) / 0.12, 2)) * 0.25; });
  put(CELL.shockRing, (u, v, o) => {
    const x = u - 0.5, y = v - 0.5, r = Math.hypot(x, y) * 2, a = Math.atan2(y, x);
    const n = nz.fbm(Math.cos(a) * 3 + 5, Math.sin(a) * 3 + r * 4, 4);
    const ring = Math.exp(-Math.pow((r - 0.74) / (0.1 + 0.06 * n), 2));
    const inner = ss(0.74, 0.2, r) * 0.18 * ss(0, 0.5, r);
    o[3] = sat((ring * (0.45 + 0.75 * n) + inner) * ss(1, 0.9, r));
  });
  put(CELL.mote, (u, v, o) => { const r = Math.hypot(u - 0.5, v - 0.5) * 2; o[3] = Math.pow(ss(1, 0.2, r), 1.6); });

  // ============================================================ row 1: smoke / dust / wisps
  for (let k = 0; k < 4; k++) {
    const sx = k * 17.3 + 3, sy = k * 9.1 + 7;
    putLit(CELL.smoke0 + k, (u, v) => {
      const x = u - 0.5, y = v - 0.5, r = Math.hypot(x, y) * 2;
      const n = nz.fbm(u * 3.2 + sx, v * 3.2 + sy, 5);
      const n2 = nz2.fbm(u * 7 + sy, v * 7 + sx, 3);
      const base = 1 - ss(0.25, 1.0, r + (n - 0.5) * 0.5);
      const d = sat((base * 1.35 - 0.3) + (n - 0.5) * 0.9 * base + (n2 - 0.5) * 0.25 * base);
      return [ss(0, 1, d) * ss(1, 0.92, r), d * 0.6 + n * 0.4 + n2 * 0.15];
    }, { dome: 0.6, bump: 9 });
  }
  putLit(CELL.dust, (u, v) => {
    const x = u - 0.5, y = v - 0.5, r = Math.hypot(x * 0.8, y * 1.25) * 2;
    const n = nz3.fbm(u * 2.2 + 11, v * 6 + 3, 5);
    const base = 1 - ss(0.1, 1.0, r);
    const d = sat(base * 1.1 * (0.25 + n * 1.2) - 0.18);
    return [ss(0, 1, d) * ss(1, 0.9, Math.hypot(x, y) * 2), d * 0.5 + n * 0.5];
  }, { dome: 0.45, bump: 6 });
  {
    const L = canvasLum((c) => {
      const r = rngFor('vfx:wisp');
      c.shadowColor = '#fff';
      for (let i = 0; i < 4; i++) {
        c.lineWidth = r.float(3, 7); c.shadowBlur = r.float(8, 18);
        c.globalAlpha = r.float(0.5, 0.95);
        c.beginPath();
        let x = r.float(70, 186), y = 236;
        c.moveTo(x, y);
        for (let s = 0; s < 4; s++) {
          const nx = x + r.float(-70, 70), ny = y - r.float(40, 60);
          c.bezierCurveTo(x + r.float(-60, 60), y - 20, nx + r.float(-60, 60), ny + 20, nx, ny);
          x = clamp(nx, 40, 216); y = ny;
        }
        c.stroke();
      }
    });
    put(CELL.wisp, (u, v, o) => { const r = Math.hypot(u - 0.5, v - 0.5) * 2; o[3] = sat(sample(L, u, v) * 1.3) * ss(1, 0.75, r); });
  }
  put(CELL.ember, (u, v, o) => {
    const x = u - 0.5, y = v - 0.5, a = Math.atan2(y, x);
    const r = Math.hypot(x, y) * 2 / (0.7 + 0.5 * nz.fbm(Math.cos(a) * 2 + 9, Math.sin(a) * 2 + 1, 3));
    const c = Math.exp(-r * r * 9);
    o[3] = sat(c * 1.4 + Math.exp(-r * r * 2) * 0.15) * ss(1, 0.85, Math.hypot(x, y) * 2);
    o[0] = 1; o[1] = 0.7 + 0.3 * c; o[2] = 0.45 + 0.55 * c * c;
  });
  put(CELL.mist, (u, v, o) => {
    const r = Math.hypot(u - 0.5, v - 0.5) * 2;
    const n = nz2.fbm(u * 3 + 21, v * 3 + 4, 5);
    o[3] = sat((1 - ss(0.1, 1, r)) * (0.2 + n * 1.1) - 0.1) * ss(1, 0.88, r);
  });

  // ============================================================ row 2: debris sprites
  function polyMask(key, verts, rx, ry, jitter) {
    const r = rngFor('vfx:poly:' + key);
    const pts = [];
    for (let i = 0; i < verts; i++) {
      const a = (i / verts) * Math.PI * 2 + r.float(-0.3, 0.3);
      const rr = 1 - r.float(0, jitter);
      pts.push([0.5 + Math.cos(a) * rx * rr, 0.5 + Math.sin(a) * ry * rr]);
    }
    const tilt = pts.map(() => [r.float(-0.8, 0.8), r.float(-0.8, 0.8)]);
    return (u, v) => {
      // inside test + nearest edge facet index for faceted normals
      let inside = true, minD = 1e9, fi = 0;
      for (let i = 0; i < pts.length; i++) {
        const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
        const ex = bx - ax, ey = by - ay;
        const cr = ex * (v - ay) - ey * (u - ax);
        const d = cr / Math.hypot(ex, ey);
        if (d < 0) inside = false;
        if (d < minD) { minD = d; fi = i; }
      }
      return { inside, edge: minD, tilt: tilt[fi] };
    };
  }
  for (let k = 0; k < 2; k++) {
    const m = polyMask('chip' + k, 6 + k, 0.42, 0.36 - k * 0.06, 0.35);
    putLit(CELL.chip0 + k, (u, v) => {
      const p = m(u, v);
      const a = p.inside ? ss(0, 0.02, p.edge) : 0;
      const n = nz.fbm(u * 9 + k * 5, v * 9, 3);
      return [a, a * (0.3 + Math.min(p.edge, 0.15) * 3 + p.tilt[0] * (u - 0.5) + p.tilt[1] * (v - 0.5)) + n * 0.08];
    }, { dome: 0.35, bump: 5 });
  }
  {
    const m = polyMask('splinter', 5, 0.47, 0.09, 0.25);
    putLit(CELL.splinter, (u, v) => {
      const p = m(u, v);
      const a = p.inside ? ss(0, 0.012, p.edge) : 0;
      const grain = Math.sin(v * 140 + nz.fbm(u * 3, v * 20, 2) * 9) * 0.5 + 0.5;
      return [a, a * (0.4 + grain * 0.2)];
    }, { dome: 0.2, bump: 7 });
  }
  {
    const m = polyMask('glass', 3, 0.44, 0.4, 0.2);
    put(CELL.glass, (u, v, o) => {
      const p = m(u, v);
      if (!p.inside) { o[3] = 0; return; }
      const edge = Math.exp(-p.edge * 60);
      const glint = Math.exp(-Math.pow((u - v) * 9, 2)) * 0.6;
      o[3] = sat(0.18 + edge * 0.9 + glint) * ss(0, 0.01, p.edge);
    });
  }
  {
    const m = polyMask('ash', 7, 0.42, 0.33, 0.45);
    putLit(CELL.ash, (u, v) => {
      const p = m(u, v);
      const hole = nz3.fbm(u * 8 + 2, v * 8 + 7, 3);
      const a = p.inside ? ss(0, 0.03, p.edge) * ss(0.62, 0.52, hole) : 0;
      return [a, a * (0.5 + Math.sin(u * 7 + v * 3) * 0.25)];
    }, { dome: 0.25, bump: 8 });
  }
  {
    const L = canvasLum((c) => {
      const r = rngFor('vfx:snow');
      c.translate(128, 128);
      c.shadowColor = '#fff'; c.shadowBlur = 6;
      for (let i = 0; i < 6; i++) {
        c.save(); c.rotate((i / 6) * Math.PI * 2);
        c.lineWidth = 5; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -104); c.stroke();
        for (let b = 0; b < 3; b++) {
          const y = -30 - b * 24, l = 26 - b * 6 + r.float(-3, 3);
          c.lineWidth = 3;
          c.beginPath(); c.moveTo(0, y); c.lineTo(-l * 0.7, y - l); c.moveTo(0, y); c.lineTo(l * 0.7, y - l); c.stroke();
        }
        c.restore();
      }
      c.beginPath(); c.arc(0, 0, 14, 0, Math.PI * 2); c.fill();
    });
    put(CELL.snow, (u, v, o) => { o[3] = sample(L, u, v); });
  }
  put(CELL.ice, (u, v, o) => {
    const x = (u - 0.5) * 2, y = (v - 0.5) * 2;
    const w = 0.28 * (1 - Math.pow(Math.abs(x), 3)) * ss(1, 0.85, Math.abs(x));
    const inside = Math.abs(y) < w;
    if (!inside) { o[3] = Math.exp(-Math.pow((Math.abs(y) - w) * 30, 2)) * 0.4 * ss(1, 0.8, Math.abs(x)); return; }
    const facet = Math.abs(y) / Math.max(w, 1e-3);
    const edge = Math.exp(-(1 - facet) * 9);
    const mid = Math.exp(-Math.pow(y / Math.max(w, 1e-3) * 4, 2)) * 0.6;
    o[3] = sat(0.35 + edge * 0.6 + mid);
    o[0] = 0.75 + 0.25 * edge; o[1] = 0.9 + 0.1 * edge; o[2] = 1;
  });
  put(CELL.diamond, (u, v, o) => {
    const x = Math.abs(u - 0.5) * 2, y = Math.abs(v - 0.5) * 2;
    const d = x + y, r = Math.hypot(x, y);
    o[3] = sat(Math.exp(-d * d * 10) + Math.exp(-x * 40) * ss(1, 0, y) * 0.5 + Math.exp(-y * 40) * ss(1, 0, x) * 0.5 + Math.exp(-r * r * 60)) * ss(1, 0.9, r);
  });

  // ============================================================ row 3: rune circles + glyphs
  function glyphPath(c, key, R) {
    // original procedural glyph: spine + 2-4 branches + optional loop / bar / dots
    const r = rngFor('vfx:glyph:' + key);
    c.beginPath(); c.moveTo(0, -R); c.lineTo(0, R); c.stroke();
    const n = r.int(2, 4);
    for (let i = 0; i < n; i++) {
      const y = -R + (2 * R * (i + 0.5)) / n + r.float(-0.1, 0.1) * R;
      const side = r.sign(), len = r.float(0.4, 0.85) * R, ang = r.float(-0.8, 0.8);
      const ex = side * len * Math.cos(ang), ey = y + len * Math.sin(ang);
      c.beginPath(); c.moveTo(0, y); c.lineTo(ex, ey); c.stroke();
      if (r.chance(0.4)) { c.beginPath(); c.moveTo(ex, ey); c.lineTo(ex + side * len * 0.35, ey - len * 0.4); c.stroke(); }
      if (r.chance(0.35)) { c.beginPath(); c.arc(ex, ey, R * 0.09, 0, Math.PI * 2); c.fill(); }
    }
    if (r.chance(0.55)) { c.beginPath(); c.arc(0, r.sign() * R * 0.5, R * r.float(0.2, 0.32), 0, Math.PI * 2); c.stroke(); }
    if (r.chance(0.5)) { c.beginPath(); c.moveTo(-R * 0.55, R); c.lineTo(R * 0.55, R); c.stroke(); }
  }
  function circleCell(cell, key, drawFn) {
    const L = canvasLum((c) => { c.translate(128, 128); c.shadowColor = '#fff'; drawFn(c, rngFor('vfx:circle:' + key)); });
    put(cell, (u, v, o) => { o[3] = sat(sample(L, u, v) * 1.15); });
  }
  circleCell(CELL.circleCast, 'cast', (c, r) => {
    c.shadowBlur = 5;
    c.lineWidth = 4; c.beginPath(); c.arc(0, 0, 118, 0, Math.PI * 2); c.stroke();
    c.lineWidth = 2; c.beginPath(); c.arc(0, 0, 106, 0, Math.PI * 2); c.stroke();
    c.lineWidth = 3; c.beginPath(); c.arc(0, 0, 66, 0, Math.PI * 2); c.stroke();
    // ring of tick runes between the outer rings
    for (let i = 0; i < 24; i++) {
      c.save(); c.rotate((i / 24) * Math.PI * 2);
      c.lineWidth = 2.2;
      c.beginPath(); c.moveTo(0, -100); c.lineTo(0, -88 + (i % 3 === 0 ? -4 : 4)); c.stroke();
      if (i % 2 === 0) { c.beginPath(); c.moveTo(-4, -80); c.lineTo(4, -74); c.stroke(); }
      c.restore();
    }
    // seven-pointed star polygon {7/3}
    c.lineWidth = 3; c.beginPath();
    for (let i = 0; i <= 7; i++) { const a = (i * 3 / 7) * Math.PI * 2 - Math.PI / 2; const p = [Math.cos(a) * 64, Math.sin(a) * 64]; if (i) c.lineTo(...p); else c.moveTo(...p); }
    c.stroke();
    c.lineWidth = 2; c.beginPath(); c.arc(0, 0, 22, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.arc(0, 0, 7, 0, Math.PI * 2); c.fill();
  });
  circleCell(CELL.circleWard, 'ward', (c, r) => {
    c.shadowBlur = 4;
    c.lineWidth = 5; c.beginPath(); c.arc(0, 0, 120, 0, Math.PI * 2); c.stroke();
    c.lineWidth = 2; c.beginPath(); c.arc(0, 0, 110, 0, Math.PI * 2); c.stroke();
    c.lineWidth = 2; c.beginPath(); c.arc(0, 0, 80, 0, Math.PI * 2); c.stroke();
    for (let i = 0; i < 12; i++) {
      c.save(); c.rotate((i / 12) * Math.PI * 2); c.translate(0, -95); c.lineWidth = 2.2; glyphPath(c, 'w' + (i % 6), 9); c.restore();
    }
    // three interlaced triangles (nonagram outline)
    c.lineWidth = 2.5;
    for (let k = 0; k < 3; k++) {
      c.beginPath();
      for (let i = 0; i <= 3; i++) { const a = (i / 3 + k / 9) * Math.PI * 2 - Math.PI / 2; const p = [Math.cos(a) * 78, Math.sin(a) * 78]; if (i) c.lineTo(...p); else c.moveTo(...p); }
      c.stroke();
    }
    c.lineWidth = 3; c.beginPath(); c.arc(0, 0, 30, 0, Math.PI * 2); c.stroke();
  });
  circleCell(CELL.circleSigil, 'sigil', (c, r) => {
    c.shadowBlur = 6;
    c.lineWidth = 3; c.beginPath(); c.arc(0, 0, 116, 0, Math.PI * 2); c.stroke();
    c.lineWidth = 6; c.setLineDash([14, 10]); c.beginPath(); c.arc(0, 0, 100, 0, Math.PI * 2); c.stroke(); c.setLineDash([]);
    c.lineWidth = 2.5;
    for (let i = 0; i < 8; i++) {
      c.save(); c.rotate((i / 8) * Math.PI * 2);
      c.beginPath(); c.moveTo(0, -30); c.quadraticCurveTo(28, -60, 0, -88); c.stroke();
      c.beginPath(); c.arc(0, -88, 4, 0, Math.PI * 2); c.fill();
      c.restore();
    }
    c.lineWidth = 3; c.beginPath(); c.arc(0, 0, 30, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.arc(0, 0, 12, 0, Math.PI * 2); c.fill();
  });
  for (let k = 0; k < GLYPHS; k++) {
    const L = canvasLum((c) => { c.translate(128, 128); c.shadowColor = '#fff'; c.shadowBlur = 8; c.lineWidth = 14; c.fillStyle = '#fff'; glyphPath(c, 'g' + k, 86); });
    put(CELL.glyph0 + k, (u, v, o) => { o[3] = sat(sample(L, u, v) * 1.1); });
  }

  // ============================================================ row 4: decals (rgb glow, a soot)
  put(CELL.scorch, (u, v, o) => {
    const x = u - 0.5, y = v - 0.5, r = Math.hypot(x, y) * 2, a = Math.atan2(y, x);
    const n = nz.fbm(u * 6 + 3, v * 6 + 1, 5);
    const streak = nz2.fbm(Math.cos(a) * 2.5 + 7, Math.sin(a) * 2.5 + 3, 3);
    const rr = r + (n - 0.5) * 0.45 - (streak - 0.5) * 0.3;
    o[3] = sat(ss(1.0, 0.25, rr) * 0.9 + ss(0.5, 0.0, r) * 0.1);
    const ember = Math.exp(-r * r * 22) * (0.55 + 0.45 * n) + ss(0.62, 0.7, nz3.fbm(u * 26, v * 26, 2)) * ss(0.55, 0.1, r) * 0.6;
    o[0] = o[1] = o[2] = sat(ember);
  });
  put(CELL.blast, (u, v, o) => {
    const x = u - 0.5, y = v - 0.5, r = Math.hypot(x, y) * 2, a = Math.atan2(y, x);
    const n = nz.fbm(u * 5 + 13, v * 5 + 2, 5);
    const rays = Math.pow(nz2.fbm(Math.cos(a) * 4 + 1, Math.sin(a) * 4 + 9, 4), 1.5);
    const reach = 0.55 + rays * 0.7;
    const soot = ss(reach, reach * 0.35, r + (n - 0.5) * 0.25);
    const rim = Math.exp(-Math.pow((r - 0.32) * 6, 2)) * 0.25;
    o[3] = sat(soot * 0.92 + rim);
    const speck = ss(0.64, 0.72, nz3.fbm(u * 30 + 3, v * 30, 2)) * ss(0.75, 0.15, r);
    o[0] = o[1] = o[2] = sat(Math.exp(-r * r * 9) * (0.4 + 0.6 * n) + speck * 0.8);
  });
  {
    const L = canvasLum((c) => {
      c.translate(128, 128);
      c.lineWidth = 4; c.beginPath(); c.arc(0, 0, 104, 0, Math.PI * 2); c.stroke();
      c.lineWidth = 2; c.beginPath(); c.arc(0, 0, 90, 0, Math.PI * 2); c.stroke();
      for (let i = 0; i < 8; i++) { c.save(); c.rotate((i / 8) * Math.PI * 2); c.translate(0, -62); c.lineWidth = 3.5; glyphPath(c, 'b' + (i % 5), 16); c.restore(); }
      c.lineWidth = 3; c.beginPath(); c.arc(0, 0, 30, 0, Math.PI * 2); c.stroke();
    });
    const B = canvasLum((c) => {
      c.translate(128, 128); c.filter = 'blur(7px)';
      c.lineWidth = 16; c.beginPath(); c.arc(0, 0, 100, 0, Math.PI * 2); c.stroke();
      for (let i = 0; i < 8; i++) { c.save(); c.rotate((i / 8) * Math.PI * 2); c.translate(0, -62); c.lineWidth = 12; glyphPath(c, 'b' + (i % 5), 16); c.restore(); }
      c.beginPath(); c.arc(0, 0, 40, 0, Math.PI * 2); c.fill();
      c.filter = 'none';
    });
    put(CELL.runeBurn, (u, v, o) => {
      const r = Math.hypot(u - 0.5, v - 0.5) * 2;
      const n = nz.fbm(u * 7 + 5, v * 7, 4);
      o[3] = sat(sample(B, u, v) * 0.75 + ss(1, 0.4, r + (n - 0.5) * 0.3) * 0.35);
      o[0] = o[1] = o[2] = sat(sample(L, u, v));
    });
  }
  put(CELL.frost, (u, v, o) => {
    const x = u - 0.5, y = v - 0.5, r = Math.hypot(x, y) * 2, a = Math.atan2(y, x);
    const den = nz3.fbm(Math.cos(a * 3) * 2 + r * 5, Math.sin(a * 3) * 2 + r * 2, 5);
    const branches = Math.pow(Math.abs(Math.sin(a * 6 + den * 4)), 8) * ss(1, 0.2, r);
    const cov = sat(ss(0.95, 0.3, r + (den - 0.5) * 0.6) * (0.55 + 0.45 * den) + branches * 0.5);
    o[3] = cov * 0.95;
    const spark = ss(0.78, 0.85, nz.fbm(u * 40 + 3, v * 40 + 1, 2));
    o[0] = o[1] = o[2] = 0.7 + 0.3 * den + spark * 1.0;
  });
  put(CELL.crater, (u, v, o) => {
    const x = u - 0.5, y = v - 0.5, a = Math.atan2(y, x);
    const r = Math.hypot(x, y) * 2 / (0.75 + 0.35 * nz.fbm(Math.cos(a) * 1.5 + 4, Math.sin(a) * 1.5 + 2, 3));
    const pit = ss(0.55, 0.1, r);
    const chips = ss(0.55, 0.62, nz2.fbm(u * 18, v * 18, 3)) * ss(1.0, 0.5, r);
    o[3] = sat(pit * 0.9 + chips * 0.5 + ss(1, 0.4, r) * 0.25);
    o[0] = o[1] = o[2] = sat(Math.exp(-r * r * 30));
  });
  {
    const L = canvasLum((c) => {
      const r = rngFor('vfx:cracks');
      c.translate(128, 128);
      for (let i = 0; i < 9; i++) {
        let a = (i / 9) * Math.PI * 2 + r.float(-0.25, 0.25), x = 0, y = 0;
        let w = 5;
        c.beginPath(); c.moveTo(0, 0);
        while (Math.hypot(x, y) < 118 && w > 0.6) {
          a += r.float(-0.45, 0.45);
          const s = r.float(8, 16);
          x += Math.cos(a) * s; y += Math.sin(a) * s;
          c.lineWidth = w; c.lineTo(x, y); c.stroke(); c.beginPath(); c.moveTo(x, y);
          w *= 0.9;
          if (r.chance(0.18)) {
            let bx = x, by = y, ba = a + r.sign() * r.float(0.5, 1.0), bw = w * 0.6;
            c.save(); c.beginPath(); c.moveTo(bx, by);
            for (let k = 0; k < 4; k++) { ba += r.float(-0.4, 0.4); bx += Math.cos(ba) * 10; by += Math.sin(ba) * 10; c.lineWidth = bw; c.lineTo(bx, by); bw *= 0.8; }
            c.stroke(); c.restore(); c.beginPath(); c.moveTo(x, y);
          }
        }
      }
    });
    put(CELL.cracks, (u, v, o) => {
      const r = Math.hypot(u - 0.5, v - 0.5) * 2;
      const l = sample(L, u, v);
      o[3] = sat(l * 0.95 + ss(0.5, 0.0, r) * 0.35);
      o[0] = o[1] = o[2] = sat(l * (1.2 - r));
    });
  }
  put(CELL.molten, (u, v, o) => {
    const x = u - 0.5, y = v - 0.5, r = Math.hypot(x, y) * 2;
    const blob = nz.fbm(u * 9 + 31, v * 9 + 17, 4);
    const drops = ss(0.6, 0.66, blob) * ss(1.0, 0.3, r) + ss(0.45, 0.2, r + (blob - 0.5) * 0.5);
    o[3] = sat(drops * 0.9);
    o[0] = o[1] = o[2] = sat(drops * (0.6 + 0.4 * blob) * ss(1, 0.2, r));
  });
  {
    const L = canvasLum((c) => {
      c.translate(128, 128); c.shadowColor = '#fff'; c.shadowBlur = 4;
      c.lineWidth = 3;
      c.beginPath();
      for (let t = 0; t < 1; t += 0.004) { const a = t * Math.PI * 6, rr = 14 + t * 96; const p = [Math.cos(a) * rr, Math.sin(a) * rr]; if (t) c.lineTo(...p); else c.moveTo(...p); }
      c.stroke();
      c.lineWidth = 2; c.beginPath(); c.arc(0, 0, 112, 0, Math.PI * 2); c.stroke();
    });
    put(CELL.arcaneBurn, (u, v, o) => {
      const r = Math.hypot(u - 0.5, v - 0.5) * 2;
      const n = nz2.fbm(u * 6, v * 6 + 9, 4);
      o[3] = sat(ss(1, 0.3, r + (n - 0.5) * 0.4) * 0.6 + sample(L, u, v) * 0.3);
      o[0] = o[1] = o[2] = sat(sample(L, u, v));
    });
  }

  // ============================================================ row 5: ribbons (u along, v across)
  put(CELL.ribEnergy, (u, v, o) => {
    const y = (v - 0.5) * 2;
    const n = nz.fbm(u * 10 + 3, v * 3, 4);
    const core = Math.exp(-y * y * 40), body = Math.exp(-y * y * 5);
    o[3] = sat(core + body * (0.25 + 0.6 * n));
    o[0] = o[1] = o[2] = 0.8 + 0.2 * core;
  });
  put(CELL.ribSmoke, (u, v, o) => {
    const y = (v - 0.5) * 2;
    const n = nz2.fbm(u * 6 + 1, v * 2.5 + 5, 5);
    o[3] = sat(Math.exp(-y * y * (2.5 + n * 3)) * (0.2 + n * 0.9) - 0.05);
  });
  put(CELL.ribSpectral, (u, v, o) => {
    const y = (v - 0.5) * 2;
    let a = 0;
    for (let k = 0; k < 3; k++) {
      const c = Math.sin(u * Math.PI * (4 + k * 3) + k * 2.1) * 0.45 * (0.4 + 0.6 * u);
      a += Math.exp(-Math.pow((y - c) * (14 - k * 3), 2)) * (0.8 - k * 0.2);
    }
    o[3] = sat(a + Math.exp(-y * y * 4) * 0.12);
  });
  put(CELL.speedLine, (u, v, o) => {
    const y = (v - 0.5) * 2;
    o[3] = sat(Math.exp(-y * y * 60) * ss(0, 0.6, u) * ss(1, 0.85, u) + Math.exp(-y * y * 8) * 0.1 * ss(0, 0.8, u));
  });
  {
    const L = canvasLum((c) => {
      const r = rngFor('vfx:arc');
      c.shadowColor = '#fff'; c.shadowBlur = 10;
      for (let s = 0; s < 2; s++) {
        c.lineWidth = s ? 1.5 : 3.5;
        c.beginPath(); c.moveTo(0, 128);
        let y = 128;
        for (let x = 8; x <= 256; x += 8) { y = clamp(y + r.float(-18, 18), 60, 196) * 0.8 + 128 * 0.2; c.lineTo(x, y); }
        c.stroke();
      }
    });
    put(CELL.arc, (u, v, o) => { o[3] = sat(sample(L, u, v) * 1.2); });
  }
  put(CELL.ribSparkle, (u, v, o) => {
    const y = (v - 0.5) * 2;
    const n = nz3.fbm(u * 24 + 7, v * 4, 3);
    const dots = ss(0.66, 0.74, n);
    o[3] = sat(dots * Math.exp(-y * y * 3) * 1.2 + Math.exp(-y * y * 20) * 0.25);
  });
  put(CELL.ribFire, (u, v, o) => {
    const y = (v - 0.5) * 2;
    const n = nz.fbm(u * 8 + 11, v * 4 + 2, 5);
    const a = Math.exp(-y * y * (3 + (1 - n) * 6)) * (0.35 + n * 0.9);
    o[3] = sat(a);
    const hot = Math.exp(-y * y * 30) * n;
    o[0] = 1; o[1] = 0.55 + 0.45 * hot; o[2] = 0.25 + 0.75 * hot * hot;
  });
  put(CELL.ribFrost, (u, v, o) => {
    const y = (v - 0.5) * 2;
    const n = nz2.fbm(u * 5 + 3, v * 3 + 8, 5);
    const glint = ss(0.7, 0.78, nz3.fbm(u * 30, v * 6, 2));
    o[3] = sat(Math.exp(-y * y * 4) * (0.2 + n * 0.7) + glint * Math.exp(-y * y * 6));
  });

  // ============================================================ row 6: arcane burst flipbook
  for (let f = 0; f < 8; f++) {
    const t = (f + 0.5) / 8;
    put(CELL.burst0 + f, (u, v, o) => {
      const x = u - 0.5, y = v - 0.5, r = Math.hypot(x, y) * 2, a = Math.atan2(y, x);
      const ang = nz.fbm(Math.cos(a) * 2.2 + 3, Math.sin(a) * 2.2 + 1 + t * 0.8, 4);
      const tendril = Math.pow(nz2.fbm(Math.cos(a) * 6 + 9, Math.sin(a) * 6 + r * 3 - t * 2, 3), 2.2);
      const front = 0.25 + t * 0.7;
      const ring = Math.exp(-Math.pow((r - front * (0.85 + 0.3 * ang)) / (0.08 + t * 0.12), 2));
      const fill = ss(front, front * 0.3, r) * (1 - t) * (0.4 + 0.6 * tendril);
      const core = Math.exp(-r * r * (30 + t * 60)) * (1 - t) * 1.4;
      const fade = 1 - t * 0.75;
      o[3] = sat((ring * (0.4 + 0.8 * tendril) + fill + core) * fade) * ss(1, 0.9, r);
      o[0] = o[1] = o[2] = sat(0.8 + core);
    });
  }
  // ============================================================ row 7: fireball flipbook (baked heat gradient)
  for (let f = 0; f < 8; f++) {
    const t = (f + 0.5) / 8;
    put(CELL.fire0 + f, (u, v, o) => {
      const x = u - 0.5, y = v - 0.5;
      const r = Math.hypot(x, y) * 2;
      const n = nz3.fbm(u * 3.5 + 17, v * 3.5 - t * 1.4 + 2, 5);
      const n2 = nz.fbm(u * 8 - 3, v * 8 - t * 3, 3);
      const R = 0.45 + 0.4 * t;
      const d = sat((R - r) / R + (n - 0.5) * 1.1 + (n2 - 0.5) * 0.3);
      const den = ss(0.0, 0.6, d) * ss(1, 0.9, r);
      const heat = sat(d * 1.6 - t * 0.9 + (n2 - 0.5) * 0.3);
      o[3] = sat(den * (1 - t * 0.55));
      // white -> yellow -> orange -> deep red / soot
      o[0] = sat(0.35 + heat * 1.4);
      o[1] = sat(0.08 + heat * heat * 1.1);
      o[2] = sat(0.03 + Math.pow(heat, 3) * 0.9);
    });
  }

  const tex = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.name = 'vfx:atlas';
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.flipY = false;
  tex.needsUpdate = true;
  return tex;
}

// ================================================================ curves
// Each curve = 2 texture rows sampled over normalised life u (0..1):
//   row A: rgb colour multiplier (HDR ok), a = alpha
//   row B: r = size blend (size0 -> size1), g = white-hot add, b = chunk heat
const SAMPLES = 64;
export const CURVES = {};
const curveDefs = [];
function curve(name, c, s) { CURVES[name] = curveDefs.length; curveDefs.push({ c, s }); }
// keys: [u, r, g, b, a]  /  [u, size, hot, heat]
curve('flat', [[0, 1, 1, 1, 1], [1, 1, 1, 1, 1]], [[0, 0, 0, 0], [1, 1, 0, 0]]);
curve('flash', [[0, 1, 1, 1, 1], [0.15, 1, 1, 1, 0.9], [1, 1, 1, 1, 0]], [[0, 0, 0.6, 0], [0.3, 0.6, 0, 0], [1, 1, 0, 0]]);
curve('pop', [[0, 1, 1, 1, 0], [0.08, 1, 1, 1, 1], [0.5, 1, 1, 1, 0.5], [1, 1, 1, 1, 0]], [[0, 0, 0.4, 0], [0.5, 0.75, 0, 0], [1, 1, 0, 0]]);
curve('spark', [[0, 1, 1, 1, 1], [0.6, 1, 0.8, 0.6, 0.85], [1, 0.7, 0.3, 0.15, 0]], [[0, 0, 1.6, 0], [0.25, 0.3, 0.4, 0], [1, 1, 0, 0]]);
curve('sparkCool', [[0, 1, 1, 1, 1], [0.5, 1, 1, 1, 0.8], [1, 0.8, 0.8, 0.9, 0]], [[0, 0, 1.2, 0], [0.3, 0.4, 0.2, 0], [1, 1, 0, 0]]);
curve('ember', [[0, 1, 1, 1, 0], [0.1, 1, 1, 1, 1], [0.6, 1, 0.7, 0.45, 0.8], [1, 0.6, 0.25, 0.1, 0]], [[0, 0, 0.6, 0], [0.3, 0.4, 0.1, 0], [1, 1, 0, 0]]);
curve('mote', [[0, 1, 1, 1, 0], [0.2, 1, 1, 1, 1], [0.7, 1, 1, 1, 0.7], [1, 1, 1, 1, 0]], [[0, 0, 0.3, 0], [1, 1, 0, 0]]);
curve('smoke', [[0, 1, 1, 1, 0], [0.08, 1, 1, 1, 0.75], [0.4, 1, 1, 1, 0.45], [1, 1, 1, 1, 0]], [[0, 0, 0, 0], [0.25, 0.55, 0, 0], [1, 1, 0, 0]]);
curve('smokeHot', [[0, 2.6, 1.6, 0.9, 0], [0.06, 1.8, 1.2, 0.8, 0.8], [0.3, 1, 1, 1, 0.5], [1, 1, 1, 1, 0]], [[0, 0, 0, 0], [0.25, 0.55, 0, 0], [1, 1, 0, 0]]);
curve('dust', [[0, 1, 1, 1, 0], [0.05, 1, 1, 1, 0.9], [0.35, 1, 1, 1, 0.5], [1, 1, 1, 1, 0]], [[0, 0, 0, 0], [0.2, 0.6, 0, 0], [1, 1, 0, 0]]);
curve('ring', [[0, 1, 1, 1, 1], [0.4, 1, 1, 1, 0.7], [1, 1, 1, 1, 0]], [[0, 0, 0.5, 0], [0.3, 0.6, 0, 0], [1, 1, 0, 0]]);
curve('ringSlow', [[0, 1, 1, 1, 0], [0.05, 1, 1, 1, 1], [0.5, 1, 1, 1, 0.6], [1, 1, 1, 1, 0]], [[0, 0, 0.3, 0], [0.5, 0.9, 0, 0], [1, 1, 0, 0]]);
curve('circle', [[0, 1, 1, 1, 0], [0.1, 1, 1, 1, 1], [0.5, 1, 1, 1, 0.6], [1, 1, 1, 1, 0]], [[0, 0, 0.6, 0], [0.2, 0.7, 0, 0], [1, 1, 0, 0]]);
curve('debris', [[0, 1, 1, 1, 1], [0.85, 1, 1, 1, 1], [1, 1, 1, 1, 0]], [[0, 0, 0, 0], [1, 0, 0, 0]]);
curve('chunk', [[0, 1, 1, 1, 1], [1, 1, 1, 1, 1]], [[0, 1, 0, 0], [0.88, 1, 0, 0], [1, 0, 0, 0]]);
curve('chunkHot', [[0, 1, 1, 1, 1], [1, 1, 1, 1, 1]], [[0, 1, 0, 1], [0.35, 1, 0, 0.35], [0.88, 1, 0, 0.02], [1, 0, 0, 0]]);
curve('decal', [[0, 1, 1, 1, 0.95], [0.03, 1, 1, 1, 1], [0.8, 0, 0, 0, 1], [1, 0, 0, 0, 0]], [[0, 1, 0, 0], [1, 1, 0, 0]]);
curve('decalHot', [[0, 3, 3, 3, 1], [0.02, 2.2, 2.2, 2.2, 1], [0.08, 0.6, 0.6, 0.6, 1], [0.2, 0, 0, 0, 1], [0.85, 0, 0, 0, 1], [1, 0, 0, 0, 0]], [[0, 1, 0, 0], [1, 1, 0, 0]]);
curve('decalGlow', [[0, 2.5, 2.5, 2.5, 1], [0.05, 1.6, 1.6, 1.6, 1], [0.4, 0.5, 0.5, 0.5, 1], [0.75, 0, 0, 0, 1], [1, 0, 0, 0, 0]], [[0, 1, 0, 0], [1, 1, 0, 0]]);
curve('frostDecal', [[0, 1, 1, 1, 0], [0.04, 1, 1, 1, 1], [0.7, 1, 1, 1, 0.8], [1, 1, 1, 1, 0]], [[0, 0.7, 0, 0], [0.06, 1, 0, 0], [1, 1, 0, 0]]);
curve('wisp', [[0, 1, 1, 1, 0], [0.25, 1, 1, 1, 0.8], [0.7, 1, 1, 1, 0.5], [1, 1, 1, 1, 0]], [[0, 0, 0, 0], [1, 1, 0, 0]]);
curve('afterimage', [[0, 1, 1, 1, 0.9], [0.4, 1, 1, 1, 0.6], [1, 1, 1, 1, 0]], [[0, 0, 0.3, 0], [1, 1, 0, 0]]);
curve('burst', [[0, 1, 1, 1, 1], [0.7, 1, 1, 1, 0.8], [1, 1, 1, 1, 0]], [[0, 0, 0.8, 0], [0.4, 0.8, 0, 0], [1, 1, 0, 0]]);
curve('fire', [[0, 1.6, 1.6, 1.6, 1], [0.5, 1, 1, 1, 0.8], [1, 0.6, 0.6, 0.6, 0]], [[0, 0, 0.3, 0], [0.35, 0.7, 0, 0], [1, 1, 0, 0]]);
curve('loop', [[0, 1, 1, 1, 0], [0.2, 1, 1, 1, 1], [0.8, 1, 1, 1, 1], [1, 1, 1, 1, 0]], [[0, 0.5, 0, 0], [0.5, 1, 0, 0], [1, 0.6, 0, 0]]);
curve('emberLoop', [[0, 1.4, 1.2, 1, 0], [0.08, 1.3, 1.1, 0.9, 1], [0.5, 1, 0.75, 0.5, 0.85], [1, 0.6, 0.25, 0.1, 0]], [[0, 1, 0.4, 0], [1, 0.4, 0, 0]]);
curve('ash', [[0, 1, 1, 1, 0], [0.15, 1, 1, 1, 1], [0.75, 1, 1, 1, 0.8], [1, 1, 1, 1, 0]], [[0, 1, 0, 0], [1, 0.7, 0, 0]]);
curve('trailMist', [[0, 1, 1, 1, 0], [0.1, 1, 1, 1, 0.7], [1, 1, 1, 1, 0]], [[0, 0, 0, 0], [1, 1, 0, 0]]);
curve('dustFlash', [[0, 2.4, 2.6, 3.2, 0], [0.04, 2.0, 2.2, 2.7, 0.9], [0.22, 1, 1, 1, 0.65], [1, 1, 1, 1, 0]], [[0, 0, 0, 0], [0.2, 0.6, 0, 0], [1, 1, 0, 0]]);
curve('dustFlashWarm', [[0, 3.0, 1.9, 1.0, 0], [0.04, 2.4, 1.6, 0.9, 0.9], [0.22, 1, 1, 1, 0.65], [1, 1, 1, 1, 0]], [[0, 0, 0, 0], [0.2, 0.6, 0, 0], [1, 1, 0, 0]]);
curve('shockwave', [[0, 1, 1, 1, 1], [0.3, 1, 1, 1, 0.75], [1, 1, 1, 1, 0]], [[0, 0, 0.6, 0], [0.4, 0.75, 0, 0], [1, 1, 0, 0]]);

function evalKeys(keys, u, out) {
  let i = 0;
  while (i < keys.length - 2 && u > keys[i + 1][0]) i++;
  const a = keys[i], b = keys[Math.min(i + 1, keys.length - 1)];
  const span = b[0] - a[0];
  let t = span > 1e-6 ? clamp((u - a[0]) / span, 0, 1) : 0;
  t = t * t * (3 - 2 * t);
  for (let k = 1; k < a.length; k++) out[k - 1] = mix(a[k], b[k], t);
  return out;
}

export function buildCurves() {
  const rows = curveDefs.length * 2;
  const H = Math.max(2, rows);
  const f = new Float32Array(SAMPLES * H * 4);
  const tmp = [0, 0, 0, 0];
  curveDefs.forEach((cd, ci) => {
    for (let x = 0; x < SAMPLES; x++) {
      const u = x / (SAMPLES - 1);
      evalKeys(cd.c, u, tmp);
      f.set([tmp[0], tmp[1], tmp[2], tmp[3]], ((ci * 2) * SAMPLES + x) * 4);
      tmp[3] = 0;
      evalKeys(cd.s, u, tmp);
      f.set([tmp[0], tmp[1], tmp[2], 0], ((ci * 2 + 1) * SAMPLES + x) * 4);
    }
  });
  const half = new Uint16Array(f.length);
  for (let i = 0; i < f.length; i++) half[i] = THREE.DataUtils.toHalfFloat(f[i]);
  const tex = new THREE.DataTexture(half, SAMPLES, H, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.name = 'vfx:curves';
  tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.flipY = false;
  tex.needsUpdate = true;
  return { texture: tex, samples: SAMPLES, rows: H };
}
