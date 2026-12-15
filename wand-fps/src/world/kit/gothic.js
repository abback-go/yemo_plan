// OWNER: world. Reusable procedural gothic architecture kit. Every function
// returns a Part (multi-material template in LOCAL space) or emits straight
// into an Acc. Templates are cached by parameter key so repeated elements
// (bays, windows, columns) are generated once and stamped many times.
//
// Local conventions:
//   wall-like parts: x along the wall (0..w or centred), y up, z = face normal
//   (+z is the "front" face). Thickness centred on z = 0 unless noted.
//   columns / pinnacles / towers: centred on the origin, y up from 0.
import * as THREE from 'three';
import { Acc, Part, M, fine } from './mesher.js';
import {
  archParams, archY, archPts, archPtsOffset, vaultG, foilPts, circlePts,
  stringCourse, cornice, plinth, hood, rib, archRoll, rail,
} from './curves.js';

const cache = new Map();
export function cached(key, fn) {
  let p = cache.get(key);
  if (!p) { p = fn(); p.key = key; cache.set(key, p); }
  return p;
}
export function clearKitCache() { cache.clear(); }

const V2 = (p) => new THREE.Vector2(p[0], p[1]);

/** Extrude a 2D outline (+holes) along +z from z0 to z0+depth into acc. */
export function extrude(acc, outline, holes, depth, z0 = 0, matrix = null) {
  const shape = new THREE.Shape(outline.map(V2));
  for (const h of holes || []) shape.holes.push(new THREE.Path(h.map(V2)));
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 1, steps: 1 });
  const m = new THREE.Matrix4().makeTranslation(0, 0, z0);
  if (matrix) m.premultiply(matrix);
  acc.stamp(g, m);
  g.dispose();
}

/** Flat 2D shape (one-sided, facing +z) with custom UV function into acc. */
export function flatShape(acc, outline, holes, z, uvFn, facing = 1) {
  const contour = outline.map(V2);
  const hs = (holes || []).map((h) => h.map(V2));
  if (THREE.ShapeUtils.isClockWise(contour)) contour.reverse();
  for (const h of hs) if (!THREE.ShapeUtils.isClockWise(h)) h.reverse();
  const tris = THREE.ShapeUtils.triangulateShape(contour, hs);
  const all = contour.concat(...hs);
  const base = acc.nv;
  for (const p of all) {
    const [u, v] = uvFn ? uvFn(p.x, p.y) : [p.x, p.y];
    acc.vert(p.x, p.y, z, 0, 0, facing, u, v);
  }
  for (const t of tris) {
    if (facing > 0) acc.tri(base + t[0], base + t[1], base + t[2]);
    else acc.tri(base + t[0], base + t[2], base + t[1]);
  }
}

/** Pointed-arch opening outline: rectangle (x0..x1, y0..ys) + arch of rise r. CCW. */
export function lancetOutline(xc, y0, w, hs, r, n = 8) {
  const pts = [[xc - w / 2, y0]];
  pts.push([xc + w / 2, y0]);
  const a = archPts(w, r, n);   // left → right; we need right → left going CCW
  for (let i = a.length - 1; i >= 0; i--) pts.push([xc + a[i][0], y0 + hs + a[i][1]]);
  return pts;
}

/**
 * Wall panel with openings. Local x 0..w, y 0..h, z -t/2..t/2.
 * doors: [{x (centre), w, hs, r}]   (open to the bottom edge)
 * windows: [{x, y (sill), w, hs, r}]  lancet holes
 * rects: [{x, y, w, h}]   circles: [{x, y, r, n}]   foils: [{x,y,a,d,lobes}]
 * top: optional outline override: array of [x,y] from (w,h) back to (0,h) (gables)
 */
export function wallPanel({ w, h, t, mat = 'stone_ashlar', doors = [], windows = [], rects = [], circles = [], foils = [], top = null, n = 8 }) {
  const key = 'wall:' + JSON.stringify([w, h, t, mat, doors, windows, rects, circles, foils, top, n]);
  return cached(key, () => {
    const part = new Part();
    const outline = [[0, 0]];
    const ds = doors.slice().sort((a, b) => a.x - b.x);
    for (const d of ds) {
      const a = archPts(d.w, d.r, n);
      outline.push([d.x - d.w / 2, 0]);
      for (const p of a) outline.push([d.x + p[0], d.hs + p[1]]);
      outline.push([d.x + d.w / 2, 0]);
    }
    outline.push([w, 0]);
    if (top) for (const p of top) outline.push(p);
    else { outline.push([w, h]); outline.push([0, h]); }
    const holes = [];
    for (const o of windows) {
      const pts = lancetOutline(o.x, o.y, o.w, o.hs, o.r, n);
      holes.push(pts);
    }
    for (const r of rects) holes.push([[r.x - r.w / 2, r.y], [r.x + r.w / 2, r.y], [r.x + r.w / 2, r.y + r.h], [r.x - r.w / 2, r.y + r.h]]);
    for (const c of circles) holes.push(circlePts(c.x, c.y, c.r, c.n || 32));
    for (const f of foils) holes.push(foilPts(f.x, f.y, f.a, f.d, f.lobes || 4, 64, f.rot ?? Math.PI / 4));
    extrude(part.acc(mat), outline, holes, t, -t / 2);
    return part;
  });
}

/**
 * Light layout for a tracery window inside opening (w, hs, r): border b,
 * mullion m, light width wl, light rise rl, light springing hsl, light
 * centres xs, transom count / bar, head foil radius rq at yc.
 */
export function traceryLayout(w, hs, r, lights = 2, transoms = null) {
  const big = w >= 1.9;
  const b = big ? 0.12 : 0.09, m = big ? 0.13 : 0.1;
  const wl = (w - 2 * b - (lights - 1) * m) / lights;
  const rl = wl * 0.95;
  const hsl = hs - 0.05;
  const xs = [];
  for (let i = 0; i < lights; i++) xs.push(-w / 2 + b + wl / 2 + i * (wl + m));
  const lightApex = hsl + rl;
  // largest foil centred at x=0 between light apexes and the outer arch
  const { c, R } = archParams(w, r);
  let rq = Math.min(w * (lights >= 3 ? 0.2 : 0.24), (hs + r - lightApex) * 0.5);
  let yc = 0;
  for (let k = 0; k < 40; k++) {
    yc = lightApex + 0.05 + rq;
    const dCenter = Math.hypot(c, yc - hs);
    if (dCenter + rq <= R - b - 0.02) break;
    rq *= 0.93;
  }
  // transoms: tall lights are cut into tiers of ~2.7 m (each lower tier has its own cusped head)
  const nT = transoms ?? (hsl > 4.2 ? Math.max(1, Math.round(hsl / 2.7) - 1) : 0);
  const tb = big ? 0.13 : 0.1;
  const tiers = [];
  const y0 = 0.04;
  for (let k = 0; k <= nT; k++) tiers.push(y0 + ((hsl - y0) * k) / (nT + 1));
  return { b, m, wl, rl, hsl, xs, rq, yc, lightApex, nT, tb, tiers };
}

/**
 * Cusped (trefoil-headed) pointed arch: points left springing → apex → right
 * springing like archPts, pulled toward the opening by scalloped lobes that
 * meet in sharp cusps. lobes = 3 → trefoil head. depth = cusp tip offset.
 */
export function cuspedArchPts(s, r, { lobes = 3, depth = 0.1, n = 24 } = {}) {
  const base = archPts(s, r, Math.max(6, Math.round(n / 2)));
  // resample by arc length
  const L = [0];
  for (let i = 1; i < base.length; i++) L.push(L[i - 1] + Math.hypot(base[i][0] - base[i - 1][0], base[i][1] - base[i - 1][1]));
  const tot = L[L.length - 1];
  const at = (d) => {
    let i = 1; while (i < L.length - 1 && L[i] < d) i++;
    const t = (d - L[i - 1]) / Math.max(1e-9, L[i] - L[i - 1]);
    return [base[i - 1][0] + (base[i][0] - base[i - 1][0]) * t, base[i - 1][1] + (base[i][1] - base[i - 1][1]) * t];
  };
  const N = Math.max(n, lobes * 8);
  const pts = [];
  for (let i = 0; i <= N; i++) pts.push(at((i / N) * tot));
  const out = [];
  for (let i = 0; i <= N; i++) {
    const sN = i / N;
    // lobe profile f: 0 at a lobe's middle, 1 at a cusp; the end lobes are halves
    // whose "middle" is the springing (tangent to the jamb, no cusp there)
    const k = Math.min(lobes - 1, Math.floor(sN * lobes));
    let u;
    if (k === 0) u = sN * lobes;
    else if (k === lobes - 1) u = (1 - sN) * lobes;
    else u = Math.abs(sN * lobes - k - 0.5) * 2;
    u = Math.min(1, u);
    const f = 1 - Math.sqrt(Math.max(0, 1 - u * u));
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[Math.min(N, i + 1)];
    let tx = p1[0] - p0[0], ty = p1[1] - p0[1];
    const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
    // left → right along the top: the opening lies on the right of travel
    out.push([pts[i][0] + ty * depth * f, pts[i][1] - tx * depth * f]);
  }
  out[0] = [-s / 2, 0]; out[N] = [s / 2, 0];
  return out;
}

/** Light outline (CCW): rectangle y0..y0+hs then a (cusped) pointed head of rise r. */
function lightOutline(xc, y0, w, hs, r, cusp, n) {
  const pts = [[xc - w / 2, y0], [xc + w / 2, y0]];
  const a = cusp ? cuspedArchPts(w, r, { lobes: 3, depth: Math.min(0.16, w * 0.13), n: 20 }) : archPts(w, r, n);
  for (let i = a.length - 1; i >= 0; i--) pts.push([xc + a[i][0], y0 + hs + a[i][1]]);
  return pts;
}

/** Inside test for a pointed opening (w, hs, r) with margin. */
function insideArch(x, y, w, hs, r, margin) {
  if (Math.abs(x) > w / 2 - margin) return false;
  if (y <= hs) return y >= margin;
  return y - hs <= archY(Math.min(w / 2, Math.abs(x) + margin), w, r) - margin;
}

/**
 * Tracery window insert for an opening of width w, spring hs (from sill),
 * rise r. Local: x centred, y from sill (0), z centred plate of depth d.
 * Lights get cusped (trefoil) heads; tall lights are divided by transoms
 * into tiers, each with its own cusped head; the window head carries a
 * quatrefoil (2 lights), a sexfoil oculus + trefoils (3+ lights). A second,
 * narrower order (fillet) projects from mullions, transoms and jambs on both
 * faces (fine, non-casting). Stained glass both sides (UV: one unit per
 * light across, per light width up; rows continue through the transoms).
 */
export function traceryWindow({ w, hs, r, lights = 2, d = 0.16, glass = 'glass_stained', frame = 'stone_trim', foil = 4, n = 7, transoms = null, cusp = true, fillet = true }) {
  const key = 'tracery:' + [w, hs, r, lights, d, glass, frame, foil, n, transoms, cusp, fillet].join(',');
  return cached(key, () => {
    const part = new Part();
    const L = traceryLayout(w, hs, r, lights, transoms);
    const outer = lancetOutline(0, 0, w, hs, r, n + 2);
    const holes = [];
    const cuspOK = cusp && L.wl >= 0.42;
    for (const x of L.xs) {
      // lower tiers: short lights with small cusped heads under each transom
      for (let k = 0; k < L.nT; k++) {
        const yb = L.tiers[k] + (k > 0 ? L.tb / 2 : 0), yt = L.tiers[k + 1] - L.tb / 2;
        const rr = Math.min(L.wl * 0.55, (yt - yb) * 0.3);
        holes.push(lightOutline(x, yb, L.wl, yt - yb - rr, rr, cuspOK, n));
      }
      const yb = L.tiers[L.nT] + (L.nT > 0 ? L.tb / 2 : 0);
      holes.push(lightOutline(x, yb, L.wl, L.hsl - yb, L.rl, cuspOK, n));
    }
    if (foil && L.rq > 0.08) {
      if (lights === 2) holes.push(foilPts(0, L.yc, L.rq * 0.52, L.rq * 0.48, foil, 40, foil === 3 ? Math.PI / 2 : Math.PI / 4));
      else if (lights >= 3) {
        holes.push(foilPts(0, L.yc, L.rq * 0.5, L.rq * 0.5, 6, 54, Math.PI / 2));
        // trefoils over the outer lights where they fit under the arch
        for (const sx of [-1, 1]) {
          let rt = L.rq * 0.55;
          const xt = sx * (L.rq + rt * 0.9 + 0.08);
          let yt = L.lightApex + rt * 0.75;
          for (let it = 0; it < 30 && rt > 0.07; it++) {
            const ok = [0, 1, 2, 3, 4, 5].every((j) => { const a = (j / 6) * Math.PI * 2; return insideArch(xt + Math.cos(a) * rt, yt + Math.sin(a) * rt, w, hs, r, L.b + 0.03); });
            if (ok) break;
            rt *= 0.92; yt = L.lightApex + rt * 0.75;
          }
          if (rt > 0.07) holes.push(foilPts(xt, yt, rt * 0.55, rt * 0.45, 3, 30, Math.PI / 2));
        }
      } else if (lights === 1 && L.rq > 0.12 && hs + r - L.lightApex > 0.5) holes.push(foilPts(0, L.yc, L.rq * 0.5, L.rq * 0.45, 3, 30, Math.PI / 2));
    }
    extrude(part.acc(frame), outer, holes, d, -d / 2);
    if (fillet) {
      // second order: narrow fillets on mullions, transoms and jambs, both faces
      const F = part.acc(frame + '~f');
      const fw = L.m * 0.42, fd = 0.045, ytop = L.hsl;
      for (const zs of [1, -1]) {
        const z0 = zs * d / 2, z1 = zs * (d / 2 + fd);
        for (let i = 0; i + 1 < L.xs.length; i++) {
          const xm = (L.xs[i] + L.xs[i + 1]) / 2;
          F.box(xm - fw / 2, 0.02, z0, xm + fw / 2, ytop, z1);
        }
        for (let k = 1; k <= L.nT; k++) {
          const y = L.tiers[k];
          F.box(-w / 2 + L.b * 0.5, y - fw / 2, z0, w / 2 - L.b * 0.5, y + fw / 2, z1);
        }
        for (const sx of [-1, 1]) F.box(sx * (w / 2 - L.b * 0.55) - fw / 2, 0.02, z0, sx * (w / 2 - L.b * 0.55) + fw / 2, hs, z1);
      }
    }
    if (glass) {
      const g = part.acc(glass);
      const pitch = (w - 2 * L.b) / lights;
      const uv = (x, y) => [(x + w / 2 - L.b) / pitch, y / Math.max(0.6, L.wl)];
      flatShape(g, outer, null, -0.012, uv, -1);
      flatShape(g, outer, null, 0.012, uv, 1);
    }
    return part;
  });
}

/** Hood mould along the extrados of an arch (span s, rise r) at wall face z=0, projecting +z. */
export function hoodMould({ s, r, off = 0.14, w = 0.14, p = 0.11, stop = 0.26, mat = 'stone_trim', n = 7 }) {
  const key = 'hood:' + [s, r, off, w, p, stop, mat, n].join(',');
  return cached(key, () => {
    const part = new Part();
    const a = part.acc(fine(mat));
    const pts = archPtsOffset(s, r, off, n).map(([x, y]) => [x, y, 0]);
    const prof = hood(w, p).map(([pa, pb]) => [pb, pa]);   // a=radial(width), b=+z (projection)
    a.sweep(prof, pts, [0, 0, 1], { capStart: true, capEnd: true });
    // label stops
    const { c, R } = archParams(s, r);
    void c; void R;
    const x0 = pts[0][0], x1 = pts[pts.length - 1][0];
    a.box(x0 - w * 0.6, -stop, -0.0, x0 + w * 0.6, 0.02, p * 1.1);
    a.box(x1 - w * 0.6, -stop, -0.0, x1 + w * 0.6, 0.02, p * 1.1);
    return part;
  });
}

/** Stepped archivolt (orders) for a doorway / portal: rolls around arch at increasing offsets. Projecting +z. */
export function archivolt({ s, r, orders = 3, step = 0.22, roll = 0.24, depth = 0.22, mat = 'stone_trim', jamb = 0, n = 8 }) {
  const key = 'archivolt:' + [s, r, orders, step, roll, depth, mat, jamb, n].join(',');
  return cached(key, () => {
    const part = new Part();
    const a = part.acc(fine(mat));
    for (let k = 0; k < orders; k++) {
      const off = 0.06 + k * step;
      const pts = archPtsOffset(s, r, off, n).map(([x, y]) => [x, y + jamb, -k * depth * 0.5]);
      const prof = archRoll(roll, depth).map(([pa, pb]) => [pb, pa]);
      a.sweep(prof, pts, [0, 0, 1], { capStart: true, capEnd: true });
      if (jamb > 0) {
        // jamb shafts down to the ground for this order
        const xs = [pts[0][0], pts[pts.length - 1][0]];
        for (const x of xs) {
          a.lathe([[0, 0], [roll * 0.62, 0], [roll * 0.62, 0.25], [roll * 0.45, 0.32], [roll * 0.45, jamb - 0.3], [roll * 0.62, jamb - 0.2], [roll * 0.62, jamb], [0, jamb]], 7,
            { cx: x, cz: -k * depth * 0.5 + depth * 0.15 });
        }
      }
    }
    return part;
  });
}

/** Moulded course along a straight run: profile swept from x0 to x1 at y, on face z=0 projecting +z. */
export function course(acc, profile, x0, x1, y, { z = 0, capStart = true, capEnd = true } = {}) {
  const prof = profile.map(([pa, pb]) => [pb, pa]);        // a = up (N), b = +z
  // path along x: T = +x, B = +z, N = B x T = (0,0,1)x(1,0,0) = (0,1,0) up ✓
  acc.sweep(prof, [[x0, y, z], [x1, y, z]], [0, 0, 1], { capStart, capEnd });
}

/** Run of a moulding along a polyline in XZ (closed loop optional) at height y, projecting to the RIGHT of travel (outward for CW loops seen from above). */
export function courseXZ(acc, profile, pts, y, { closed = false } = {}) {
  const n = pts.length;
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const dx = b[0] - a[0], dz = b[1] - a[1]; const L = Math.hypot(dx, dz); if (L < 1e-6) continue;
    const ry = Math.atan2(-dz, dx);       // local +x → segment direction
    const m = M(a[0], 0, a[1], ry);
    const tmp = new Acc(64);
    // extend slightly to overlap corners
    course(tmp, profile, -0.0, L, y, { capStart: !closed && i === 0, capEnd: !closed && i === segs - 1 });
    acc.stamp(tmp, m);
  }
}

/**
 * Clustered column / pier. Height h (floor → top of abacus). core radius r.
 * shafts: number of attached shafts (0, 4, 8). Returns Part.
 * mats: { shaft, trim }
 */
export function column({ h, r = 0.3, shafts = 4, shaftR = 0.4, baseH = 0.55, capH = 0.6, octBase = true, mat = 'stone_column', trim = 'stone_trim', foliate = true, segs = 10 }) {
  const key = 'col:' + [h, r, shafts, shaftR, baseH, capH, octBase, mat, trim, foliate, segs].join(',');
  return cached(key, () => {
    const part = new Part();
    const A = part.acc(mat), T = part.acc(trim);
    const R = r * (shafts ? 1.35 : 1.0);             // overall radius
    // plinth (octagonal)
    const pr = R * 1.32;
    if (octBase) T.lathe([[0, 0], [pr, 0], [pr, baseH * 0.45], [pr * 0.92, baseH * 0.55], [0, baseH * 0.55]], 8, { flat: true, phase: Math.PI / 8 });
    // moulded base: torus - scotia - torus
    const b0 = octBase ? baseH * 0.55 : 0;
    const bh = baseH - b0;
    T.lathe([[0, b0], [R * 1.18, b0], [R * 1.22, b0 + bh * 0.15], [R * 1.18, b0 + bh * 0.35], [R * 1.05, b0 + bh * 0.45], [R * 1.02, b0 + bh * 0.6], [R * 1.1, b0 + bh * 0.72], [R * 1.08, b0 + bh * 0.88], [R, b0 + bh]], segs);
    // shaft(s)
    const s0 = baseH, s1 = h - capH;
    A.lathe([[r, s0], [r, s1]], segs);
    if (shafts) {
      for (let k = 0; k < shafts; k++) {
        const t = (k / shafts) * Math.PI * 2 + (shafts === 4 ? 0 : Math.PI / 8);
        const sr = r * shaftR;
        A.lathe([[sr, s0], [sr, s1]], 8, { cx: Math.cos(t) * (r * 0.98), cz: Math.sin(t) * (r * 0.98), flat: false });
        // shaft ring mid-height
        T.lathe([[sr * 1.0, (s0 + s1) / 2 - 0.05], [sr * 1.35, (s0 + s1) / 2 - 0.02], [sr * 1.35, (s0 + s1) / 2 + 0.03], [sr * 1.0, (s0 + s1) / 2 + 0.06]], 8, { cx: Math.cos(t) * (r * 0.98), cz: Math.sin(t) * (r * 0.98), flat: false });
      }
    }
    // capital: necking + bell + foliage + abacus
    const c0 = s1;
    T.lathe([[R * 0.98, c0], [R * 1.06, c0 + 0.04], [R * 1.06, c0 + 0.08], [R * 0.98, c0 + 0.1]], segs);
    T.lathe([[R * 0.98, c0 + 0.1], [R * 1.08, c0 + capH * 0.45], [R * 1.3, c0 + capH * 0.75], [R * 1.42, c0 + capH * 0.8]], segs);
    if (foliate) capitalLeaves(part.acc(fine(trim)), R, c0 + 0.1, capH * 0.7, shafts ? 8 : 6);
    // abacus (octagonal, two steps)
    const ab = R * 1.5;
    T.lathe([[0, c0 + capH * 0.78], [ab, c0 + capH * 0.78], [ab, c0 + capH * 0.9], [ab * 1.04, c0 + capH * 0.93], [ab * 1.04, h], [0, h]], 8, { flat: true, phase: Math.PI / 8 });
    return part;
  });
}

/** Ring of stiff-leaf foliage lobes around a bell: curled leaves (parametric). */
export function capitalLeaves(acc, R, y0, h, count = 8) {
  for (let k = 0; k < count; k++) {
    const t0 = (k / count) * Math.PI * 2;
    const half = (Math.PI / count) * 0.8;
    // leaf: surface over (u across, v up). Bulges out and curls at the top.
    const P = (u, v) => {
      const ang = t0 + (u - 0.5) * 2 * half * (1 - 0.35 * v);
      const bulge = Math.sin(Math.PI * u) * (0.06 + 0.1 * v);
      const curl = v > 0.7 ? (v - 0.7) / 0.3 : 0;
      const rad = R * (1.0 + 0.32 * v) + bulge + curl * 0.06;
      const y = y0 + h * (v - 0.25 * curl * curl);
      return [Math.cos(ang) * rad, y, Math.sin(ang) * rad];
    };
    surface(acc, P, 3, 3, 1);
  }
}

/**
 * Parametric surface patch: P(u,v) → [x,y,z], u,v ∈ [0,1].
 * Normal = sgn · (dP/du × dP/dv). Smooth normals by central differences.
 */
export function surface(acc, P, nu, nv, sgn = 1) {
  const base = acc.nv;
  const e = 1e-3;
  for (let j = 0; j <= nv; j++) {
    const v = j / nv;
    for (let i = 0; i <= nu; i++) {
      const u = i / nu;
      const p = P(u, v);
      let nx = 0, ny = 0, nz = 0, l = 0;
      // degenerate rows (patch collapsed to a point): sample slightly inside
      for (let k = 0; k < 4 && l < 1e-12; k++) {
        const vv = k === 0 ? v : Math.min(1 - e, Math.max(e, v + (v > 0.5 ? -1 : 1) * e * 20 * k));
        const uu = k === 0 ? u : Math.min(1 - e, Math.max(e, u));
        const pu0 = P(Math.max(0, uu - e), vv), pu1 = P(Math.min(1, uu + e), vv);
        const pv0 = P(uu, Math.max(0, vv - e)), pv1 = P(uu, Math.min(1, vv + e));
        const du = [pu1[0] - pu0[0], pu1[1] - pu0[1], pu1[2] - pu0[2]];
        const dv = [pv1[0] - pv0[0], pv1[1] - pv0[1], pv1[2] - pv0[2]];
        nx = du[1] * dv[2] - du[2] * dv[1]; ny = du[2] * dv[0] - du[0] * dv[2]; nz = du[0] * dv[1] - du[1] * dv[0];
        l = Math.hypot(nx, ny, nz);
      }
      if (l < 1e-12) { nx = 0; ny = 1; nz = 0; l = 1; }
      acc.vert(p[0], p[1], p[2], sgn * nx / l, sgn * ny / l, sgn * nz / l);
    }
  }
  const row = nu + 1;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = base + j * row + i, b = a + 1, c = a + row + 1, d = a + row;
    // orientation from the analytic normal at a
    const N = [acc.nrm[a * 3], acc.nrm[a * 3 + 1], acc.nrm[a * 3 + 2]];
    acc._orientQuad(a, b, c, d, N);
  }
}

/**
 * Quadripartite rib vault over the rectangle [x0,x1]×[z0,z1], springing at
 * ys, apex ys+rise. Emits web (webMat, facing down), diagonal ribs and
 * optional transverse/wall ribs (ribMat), boss (bossMat) into part.
 * ribs: { tz0, tz1 (transverse along x at z0/z1), wx0, wx1 (wall ribs along z at x0/x1) }
 */
export function ribVault(part, { x0, x1, z0, z1, ys, rise, webMat = 'plaster_wall', ribMat = 'stone_trim', bossMat = 'stone_trim', ribs = {}, n = 7, ribW = 0.24, ribD = 0.22, boss = 0.32 }) {
  const W = part.acc(webMat), Rb = part.acc(ribMat);
  const xc = (x0 + x1) / 2, zc = (z0 + z1) / 2, hx = (x1 - x0) / 2, hz = (z1 - z0) / 2;
  const Y = (x, z) => ys + rise * Math.max(vaultG((x - xc) / hx), vaultG((z - zc) / hz));
  // four sectors: each between a side and the centre
  const sides = [
    [[x0, z0], [x1, z0]], [[x1, z0], [x1, z1]], [[x1, z1], [x0, z1]], [[x0, z1], [x0, z0]],
  ];
  for (const [a, b] of sides) {
    const P = (u, v) => {
      // u along the side, v from side (0) to centre (1)
      const sx = a[0] + (b[0] - a[0]) * u, sz = a[1] + (b[1] - a[1]) * u;
      const x = sx + (xc - sx) * v, z = sz + (zc - sz) * v;
      return [x, Y(x, z), z];
    };
    // faces must point DOWN
    const base = W.nv;
    surface(W, P, n, Math.max(3, Math.round(n * 0.7)), 1);
    // fix orientation: ensure normals point down
    let flip = W.nrm[base * 3 + 1] > 0;
    if (flip) {
      for (let i = base; i < W.nv; i++) { W.nrm[i * 3] *= -1; W.nrm[i * 3 + 1] *= -1; W.nrm[i * 3 + 2] *= -1; }
      for (let k = W.ni - n * Math.max(3, Math.round(n * 0.7)) * 6; k < W.ni; k += 3) { const t = W.idx[k + 1]; W.idx[k + 1] = W.idx[k + 2]; W.idx[k + 2] = t; }
    }
  }
  const prof = rib(ribW, ribD);
  const ribAlong = (pts, B) => Rb.sweep(prof, pts, B, { nDown: true, capStart: true, capEnd: true });
  // diagonal ribs
  const m = 8;
  for (const [cx0, cz0] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) {
    const pts = [];
    for (let i = 0; i <= m; i++) {
      const t = i / m; const x = cx0 + (xc - cx0) * t, z = cz0 + (zc - cz0) * t;
      pts.push([x, Y(x, z) - 0.02, z]);
    }
    const dx = xc - cx0, dz = zc - cz0, l = Math.hypot(dx, dz);
    ribAlong(pts, [-dz / l, 0, dx / l]);
  }
  const line = (fx, fz, B) => {
    const pts = [];
    for (let i = 0; i <= m * 2; i++) { const t = i / (m * 2); const [x, z] = [fx(t), fz(t)]; pts.push([x, Y(x, z) - 0.02, z]); }
    ribAlong(pts, B);
  };
  if (ribs.tz0) line((t) => x0 + (x1 - x0) * t, () => z0, [0, 0, 1]);
  if (ribs.tz1) line((t) => x0 + (x1 - x0) * t, () => z1, [0, 0, 1]);
  if (ribs.wx0) line(() => x0, (t) => z0 + (z1 - z0) * t, [1, 0, 0]);
  if (ribs.wx1) line(() => x1, (t) => z0 + (z1 - z0) * t, [1, 0, 0]);
  if (boss) {
    const B = part.acc(bossMat);
    const yb = ys + rise;
    B.lathe([[0, yb - boss * 0.9], [boss * 0.55, yb - boss * 0.75], [boss * 0.85, yb - boss * 0.4], [boss, yb - boss * 0.1], [boss * 0.7, yb + 0.02], [0, yb + 0.02]], 10, { cx: xc, cz: zc, flat: false });
    capitalLeaves(part.acc(fine(bossMat)), boss * 0.5, yb - boss * 0.85, boss * 0.6, 6);
  }
  return { Y };
}

/** Pinnacle: square shaft with gablets, pyramidal spire with crockets and a finial. Base at y=0. */
export function pinnacle({ w = 0.6, h = 3.2, mat = 'stone_trim' }) {
  const key = 'pinnacle:' + [w, h, mat].join(',');
  return cached(key, () => {
    const part = new Part();
    const a = part.acc(mat);
    const sh = h * 0.38, hw = w / 2;
    a.box(-hw, 0, -hw, hw, sh, hw);
    // little gablets on four faces
    for (let k = 0; k < 4; k++) {
      const ry = k * Math.PI / 2;
      const tmp = new Acc(32);
      tmp.hexa([[-hw, sh, hw - 0.02], [hw, sh, hw - 0.02], [hw, sh, hw + 0.05], [-hw, sh, hw + 0.05], [0, sh + w * 0.6, hw - 0.02], [0, sh + w * 0.6, hw - 0.02], [0, sh + w * 0.6, hw + 0.05], [0, sh + w * 0.6, hw + 0.05]]);
      a.stamp(tmp, M(0, 0, 0, ry));
    }
    // spire
    const s0 = sh, s1 = h * 0.92;
    a.lathe([[hw * 1.05, s0], [hw * 1.05, s0 + 0.08], [hw * 0.8, s0 + 0.1], [0.02, s1]], 4, { flat: true, phase: Math.PI / 4, sx: 1.414, sz: 1.414 });
    // crockets along the 4 arrises
    for (let k = 0; k < 4; k++) {
      const t = Math.PI / 4 + k * Math.PI / 2;
      for (let i = 1; i <= 3; i++) {
        const f = i / 4.2; const y = s0 + 0.1 + (s1 - s0 - 0.1) * f; const r = hw * 1.13 * (1 - f) + 0.04;
        a.obox(Math.cos(t) * r * 1.414 * 0.72, y, Math.sin(t) * r * 1.414 * 0.72, 0.09, 0.13, 0.09, -t);
      }
    }
    // finial
    a.lathe([[0, s1 - 0.02], [0.07, s1 + 0.02], [0.11, s1 + 0.1], [0.05, s1 + 0.16], [0.08, h - 0.08], [0, h]], 6, { flat: false });
    return part;
  });
}

/**
 * Buttress: tapering stages with sloped set-offs, against a wall face at
 * z = 0 projecting toward +z. stages: [[depth, height], ...] bottom→top.
 */
export function buttress({ w = 0.9, stages = [[1.4, 4], [1.0, 4], [0.7, 3.5]], mat = 'stone_ashlar', trim = 'stone_trim', pin = true, pinH = 3.2, gable = true }) {
  const key = 'buttress:' + JSON.stringify([w, stages, mat, trim, pin, pinH, gable]);
  return cached(key, () => {
    const part = new Part();
    const A = part.acc(mat), T = part.acc(trim);
    const hw = w / 2;
    let y = 0;
    for (let i = 0; i < stages.length; i++) {
      const [d, h] = stages[i];
      const next = stages[i + 1] ? stages[i + 1][0] : 0;
      A.box(-hw, y, -0.05, hw, y + h, d);
      // plinth on the first stage
      if (i === 0) T.box(-hw - 0.1, 0, -0.05, hw + 0.1, 0.6, d + 0.12);
      // weathering (sloped set-off) from depth d down to next at top
      const sy = y + h, wh = (d - next) * 0.7 + 0.12;
      T.hexa([[-hw - 0.04, sy, next - 0.02], [hw + 0.04, sy, next - 0.02], [hw + 0.04, sy, d + 0.06], [-hw - 0.04, sy, d + 0.06],
        [-hw - 0.04, sy + wh, next - 0.02], [hw + 0.04, sy + wh, next - 0.02], [hw + 0.04, sy + 0.05, d + 0.06], [-hw - 0.04, sy + 0.05, d + 0.06]]);
      y += h;
    }
    const topD = stages[stages.length - 1][0];
    if (gable) {
      // gabled cap with a blind trefoil panel
      const gy = y + 0.1;
      T.hexa([[-hw, gy, 0], [hw, gy, 0], [hw, gy, topD], [-hw, gy, topD], [0, gy + w * 0.75, 0], [0, gy + w * 0.75, 0], [0, gy + w * 0.75, topD], [0, gy + w * 0.75, topD]]);
    }
    if (pin) part.add(pinnacle({ w: Math.min(w, topD) * 0.7, h: pinH, mat: trim }), M(0, y + (gable ? w * 0.45 : 0.1), topD * 0.5));
    return part;
  });
}

/** Crenellated parapet along local x (0..len), sitting at y=0, thickness t centred on z=0. */
export function parapet({ len, h = 1.3, t = 0.55, merlon = 1.0, crenel = 0.7, crenelH = 0.6, mat = 'stone_ashlar', trim = 'stone_trim', corbel = true }) {
  const key = 'parapet:' + [len, h, t, merlon, crenel, crenelH, mat, trim, corbel].join(',');
  return cached(key, () => {
    const part = new Part();
    const A = part.acc(mat), T = part.acc(trim);
    const pitch = merlon + crenel;
    const nM = Math.max(1, Math.floor((len - merlon) / pitch) + 1);
    const used = nM * merlon + (nM - 1) * crenel;
    const off = (len - used) / 2;
    const outline = [[0, 0], [len, 0], [len, h]];
    for (let i = nM - 1; i >= 0; i--) {
      const x1 = off + i * pitch + merlon, x0 = off + i * pitch;
      if (i === nM - 1) outline.push([x1 + off, h]);
      outline.push([x1, h]);
      outline.push([x0, h]);
      if (i > 0) { outline.push([x0, h - crenelH]); outline.push([x0 - crenel, h - crenelH]); }
    }
    outline.push([0, h]);
    // de-duplicate consecutive points
    const clean = outline.filter((p, i) => i === 0 || Math.abs(p[0] - outline[i - 1][0]) + Math.abs(p[1] - outline[i - 1][1]) > 1e-4);
    extrude(A, clean, null, t, -t / 2);
    // coping on merlons
    for (let i = 0; i < nM; i++) {
      const x0 = off + i * pitch;
      T.box(x0 - 0.04, h, -t / 2 - 0.05, x0 + merlon + 0.04, h + 0.1, t / 2 + 0.05);
      if (i > 0) T.box(x0 - crenel, h - crenelH, -t / 2 - 0.04, x0, h - crenelH + 0.07, t / 2 + 0.04);
    }
    if (corbel) {
      // corbel table below (machicolation-like brackets) on the front (+z)
      T.box(0, -0.18, t / 2 - 0.05, len, 0.0, t / 2 + 0.18);
      for (let x = 0.4; x < len - 0.2; x += 0.8) {
        T.hexa([[x - 0.14, -0.62, t / 2 - 0.02], [x + 0.14, -0.62, t / 2 - 0.02], [x + 0.14, -0.62, t / 2 + 0.02], [x - 0.14, -0.62, t / 2 + 0.02],
          [x - 0.14, -0.18, t / 2 - 0.02], [x + 0.14, -0.18, t / 2 - 0.02], [x + 0.14, -0.18, t / 2 + 0.17], [x - 0.14, -0.18, t / 2 + 0.17]]);
      }
    }
    return part;
  });
}

/** Gothic pierced balustrade (quatrefoil panels) along x 0..len, base at y=0, height h. */
export function balustrade({ len, h = 1.05, t = 0.18, mat = 'stone_trim', foils = true }) {
  const key = 'balus:' + [len, h, t, mat, foils].join(',');
  return cached(key, () => {
    const part = new Part();
    const A = part.acc(fine(mat));
    const n = Math.max(1, Math.round(len / 0.9));
    const pw = len / n;
    const circles = [];
    const fl = [];
    for (let i = 0; i < n; i++) {
      const cx = pw * (i + 0.5), cy = 0.16 + (h - 0.36) / 2;
      const rr = Math.min(pw, h - 0.36) * 0.42;
      if (foils) fl.push({ x: cx, y: cy, a: rr * 0.52, d: rr * 0.48, lobes: 4 });
      else circles.push({ x: cx, y: cy, r: rr });
    }
    const holes = fl.map((f) => foilPts(f.x, f.y, f.a, f.d, 4, 20)).concat(circles.map((c) => circlePts(c.x, c.y, c.r, 16)));
    extrude(A, [[0, 0.12], [len, 0.12], [len, h - 0.12], [0, h - 0.12]], holes, t, -t / 2);
    // rails
    A.box(-0.02, 0, -t / 2 - 0.04, len + 0.02, 0.12, t / 2 + 0.04);
    A.hexa([[-0.02, h - 0.12, -t / 2 - 0.06], [len + 0.02, h - 0.12, -t / 2 - 0.06], [len + 0.02, h - 0.12, t / 2 + 0.06], [-0.02, h - 0.12, t / 2 + 0.06],
      [-0.02, h, -t / 2 - 0.02], [len + 0.02, h, -t / 2 - 0.02], [len + 0.02, h, t / 2 + 0.02], [-0.02, h, t / 2 + 0.02]]);
    return part;
  });
}

/** Straight run of steps. Local: start at origin, climbing along -z (north), width w along x (centred). */
export function stairFlight({ w, rise, run, steps, mat = 'stone_trim', side = 'stone_ashlar', solid = true }) {
  const key = 'stairs:' + [w, rise, run, steps, mat, side, solid].join(',');
  return cached(key, () => {
    const part = new Part();
    const S = part.acc(mat), D = part.acc(side);
    const rh = rise / steps, tr = run / steps;
    for (let i = 0; i < steps; i++) {
      const y1 = (i + 1) * rh, z0 = -i * tr, z1 = -(i + 1) * tr;
      // tread with nosing
      S.box(-w / 2, y1 - 0.06, z0 + 0.03, w / 2, y1, z1);
      if (solid) D.box(-w / 2 + 0.01, 0, z0, w / 2 - 0.01, y1 - 0.06, z1, 1);
      else D.box(-w / 2 + 0.01, y1 - rh, z0, w / 2 - 0.01, y1 - 0.06, z1 + tr * 0.4);
    }
    return part;
  });
}

/**
 * Slate roof slab between an eave edge (lo0 → lo1) and a ridge/high edge
 * (hi0 → hi1), thickness t, laid in courses: every course is lifted by `lip`
 * at its lower edge so the moon draws a fine shadow line under each one.
 */
export function slateSlab(acc, lo0, lo1, hi0, hi1, t = 0.22, { course = 0.42, lip = 0.035 } = {}) {
  const ux = lo1[0] - lo0[0], uy = lo1[1] - lo0[1], uz = lo1[2] - lo0[2];
  const vx = hi0[0] - lo0[0], vy = hi0[1] - lo0[1], vz = hi0[2] - lo0[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
  if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
  const K = Math.max(1, Math.round(Math.hypot(vx, vy, vz) / course));
  const L = (a, b, s) => [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s];
  const up = (p, d) => [p[0] + nx * d, p[1] + ny * d, p[2] + nz * d];
  for (let j = 0; j < K; j++) {
    const s0 = j / K, s1 = (j + 1) / K;
    const A0 = L(lo0, hi0, s0), A1 = L(lo1, hi1, s0), B0 = L(lo0, hi0, s1), B1 = L(lo1, hi1, s1);
    acc.hexa([A0, A1, B1, B0, up(A0, t + lip), up(A1, t + lip), up(B1, t), up(B0, t)]);
  }
}

/** Gable roof along local x: width (z) span, ridge height rh, eave overhang; slate courses + iron cresting. */
export function gableRoof({ len, span, rh, t = 0.25, over = 0.35, mat = 'stone_roof_slate', ridge = 'metal_iron', cresting = true }) {
  const key = 'groof:' + [len, span, rh, t, over, mat, ridge, cresting].join(',');
  return cached(key, () => {
    const part = new Part();
    const A = part.acc(mat);
    const hz = span / 2 + over;
    const slope = rh / (span / 2);
    const yE = -over * slope;
    for (const s of [-1, 1]) slateSlab(A, [0, yE, s * hz], [len, yE, s * hz], [0, rh, 0], [len, rh, 0], t);
    if (cresting) {
      const R = part.acc(ridge);
      R.box(0, rh + t - 0.02, -0.08, len, rh + t + 0.1, 0.08);
      const Rf = part.acc(fine(ridge));
      for (let x = 0.3; x < len; x += 0.6) Rf.obox(x, rh + t + 0.24, 0, 0.05, 0.3, 0.05, 0);
      for (let x = 0.6; x < len; x += 1.2) Rf.lathe([[0, rh + t + 0.3], [0.09, rh + t + 0.37], [0, rh + t + 0.52]], 4, { cx: x, flat: true });
      Rf.box(0, rh + t + 0.36, -0.02, len, rh + t + 0.39, 0.02);
    }
    return part;
  });
}

/** Lean-to roof slab from (x 0..len) high edge at z=0,y=hi down to z=d,y=lo (slate courses). */
export function leanRoof(acc, len, d, hi, lo, t = 0.22, over = 0.3) {
  const slope = (hi - lo) / d;
  const z1 = d + over, y1 = lo - over * slope;
  slateSlab(acc, [0, y1, z1], [len, y1, z1], [0, hi, 0], [len, hi, 0], t);
}

/** Round tower body via lathe, with string courses and a corbelled crenellated top. */
export function roundTower({ r, h, segs = 24, mat = 'stone_ashlar', trim = 'stone_trim', batter = 0.5, merlons = 12, roof = true, roofH = null, slate = 'stone_roof_slate', slits = true }) {
  const key = 'rtower:' + [r, h, segs, mat, trim, batter, merlons, roof, roofH, slate, slits].join(',');
  return cached(key, () => {
    const part = new Part();
    const A = part.acc(mat), T = part.acc(trim), S = part.acc(slate);
    const rb = r + batter;
    A.lathe([[rb, 0], [r, 3.2], [r, h]], segs, { flat: false });
    T.lathe([[rb + 0.05, 2.9], [rb * 0.5 + r * 0.5 + 0.18, 3.1], [r + 0.16, 3.3], [r, 3.45]], segs, { flat: false });
    for (const y of [h * 0.42, h * 0.72]) T.lathe([[r - 0.02, y], [r + 0.16, y + 0.05], [r + 0.16, y + 0.15], [r - 0.02, y + 0.24]], segs, { flat: false });
    // corbel ring + parapet
    const rc = r + 0.45;
    T.lathe([[r - 0.02, h], [rc, h + 0.25], [rc, h + 0.45], [r - 0.02, h + 0.45]], segs, { flat: false });
    const nC = segs;
    for (let i = 0; i < nC; i++) {
      const t = (i + 0.5) / nC * Math.PI * 2;
      T.obox(Math.cos(t) * (r + 0.22), h - 0.35, Math.sin(t) * (r + 0.22), 0.28, 0.7, 0.42, -t + Math.PI / 2);
    }
    const ph = 1.4, pt = 0.45;
    A.lathe([[rc, h + 0.45], [rc, h + 0.45 + ph - 0.6], [rc - pt, h + 0.45 + ph - 0.6], [rc - pt, h + 0.45]], segs, { flat: false });
    const mw = (Math.PI * 2 * (rc - pt / 2) / merlons) * 0.55;
    for (let i = 0; i < merlons; i++) {
      const t = (i / merlons) * Math.PI * 2;
      A.obox(Math.cos(t) * (rc - pt / 2), h + 0.45 + ph - 0.3, Math.sin(t) * (rc - pt / 2), mw, 0.6, pt, -t + Math.PI / 2);
      T.obox(Math.cos(t) * (rc - pt / 2), h + 0.45 + ph + 0.04, Math.sin(t) * (rc - pt / 2), mw + 0.08, 0.08, pt + 0.1, -t + Math.PI / 2);
    }
    if (slits) {
      // cross-shaped arrow loops in moulded surrounds, three staggered tiers
      const loop = crossLoop({ trim });
      const tiers = [h * 0.26, h * 0.5, h * 0.74];
      for (let j = 0; j < tiers.length; j++) {
        for (let i = 0; i < 6; i++) {
          const t = (i / 6) * Math.PI * 2 + (j % 2 ? Math.PI / 6 : 0);
          part.add(loop, M(Math.cos(t) * (r - 0.005), tiers[j], Math.sin(t) * (r - 0.005), Math.PI / 2 - t));
        }
      }
    }
    if (roof) {
      const rh = roofH ?? r * 2.6;
      const y0 = h + 0.45;
      part.add(coneRoof({ r: rc + 0.5, h: rh, segs, slate, trim }), M(0, y0 + 0.4, 0));
      S.lathe([[0, y0 + 0.4], [rc + 0.5, y0 + 0.4]], segs, { flat: false });
    }
    return part;
  });
}

/**
 * Conical tower roof, base at y=0 (eave radius r), apex at h: bell-cast eave,
 * slate courses (lip lines every ~0.5 m), a lead collar, three gabled
 * lucarnes at a third of the height and a lead cap + iron finial.
 */
export function coneRoof({ r, h, segs = 24, slate = 'stone_roof_slate', trim = 'stone_trim', lead = 'metal_iron', dormers = 3 }) {
  const key = 'cone:' + [r, h, segs, slate, trim, lead, dormers].join(',');
  return cached(key, () => {
    const part = new Part();
    const S = part.acc(slate), Ld = part.acc(lead);
    const rb = r - 0.6;                                   // cone radius just above the bell-cast eave
    const R = (y) => rb * (1 - (y - 0.6) / (h - 0.6));     // straight cone above y = 0.6
    const prof = [[r, 0], [r - 0.12, 0.12], [rb + 0.04, 0.6]];
    const course = 0.48, lip = 0.04;
    let y = 0.6;
    while (y + course < h * 0.86) {
      const y1 = y + course;
      prof.push([R(y1), y1 - 0.001]);
      prof.push([R(y1) + lip, y1]);
      y = y1;
    }
    prof.push([R(h * 0.86), h * 0.86]);
    S.lathe(prof, segs, { flat: false });
    S.lathe([[R(h * 0.86), h * 0.86], [0.05, h]], segs, { flat: false });
    // lead collar + cap
    const yc = h * 0.62;
    Ld.lathe([[R(yc) - 0.01, yc - 0.06], [R(yc) + 0.06, yc - 0.03], [R(yc + 0.12) + 0.06, yc + 0.12], [R(yc + 0.16) - 0.01, yc + 0.16]], segs, { flat: false });
    Ld.lathe([[R(h * 0.86) + 0.05, h * 0.86 - 0.04], [R(h * 0.86) + 0.08, h * 0.86 + 0.05], [0.05, h]], Math.max(8, segs >> 1), { flat: false });
    Ld.lathe([[0, h - 0.2], [0.12, h], [0.06, h + 0.3], [0.16, h + 0.55], [0.03, h + 0.8], [0.03, h + 1.6], [0, h + 1.7]], 6, { flat: false });
    Ld.obox(0, h + 1.3, 0, 0.6, 0.04, 0.04, 0);
    // lucarnes
    for (let k = 0; k < dormers; k++) {
      const t = (k / dormers) * Math.PI * 2 + Math.PI / 2 + 0.35;
      const yd = h * 0.24, rr = R(yd) - 0.15;
      const m = M(Math.cos(t) * rr, yd, Math.sin(t) * rr, Math.PI / 2 - t);
      const tmp = new Part();
      const a = tmp.acc(slate), tr = tmp.acc(fine(trim));
      a.box(-0.38, 0, -0.9, 0.38, 1.0, 0.25);
      a.hexa([[-0.48, 1.0, -0.9], [0.48, 1.0, -0.9], [0.48, 1.0, 0.36], [-0.48, 1.0, 0.36], [0, 1.6, -0.9], [0, 1.6, -0.9], [0, 1.6, 0.36], [0, 1.6, 0.36]]);
      tr.box(-0.4, -0.05, 0.22, 0.4, 0.05, 0.32);
      tr.box(-0.4, 0.0, 0.22, -0.3, 1.0, 0.3); tr.box(0.3, 0.0, 0.22, 0.4, 1.0, 0.3);
      tmp.acc('stone_ashlar_dark~f').box(-0.3, 0.05, 0.2, 0.3, 0.95, 0.24);
      tmp.acc(fine(lead)).lathe([[0, 1.55], [0.05, 1.6], [0.02, 1.95], [0, 2.0]], 4, { flat: true, cz: 0.3 });
      part.add(tmp, m);
    }
    return part;
  });
}

/** Cross-shaped arrow loop (balistraria) in a moulded surround; wall face at z=0, +z out, base at y=0. */
export function crossLoop({ h = 1.5, trim = 'stone_trim', dark = 'stone_ashlar_dark' } = {}) {
  const key = 'loop:' + [h, trim, dark].join(',');
  return cached(key, () => {
    const part = new Part();
    const T = part.acc(fine(trim)), D = part.acc(fine(dark));
    const sw = 0.06, ya = h * 0.62;
    D.box(-sw, 0, -0.03, sw, h, 0.025);
    D.box(-0.32, ya - sw, -0.03, 0.32, ya + sw, 0.025);
    // surround: jambs, sill, head, arm caps
    T.box(-sw - 0.1, 0.05, 0, -sw, ya - sw, 0.08); T.box(sw, 0.05, 0, sw + 0.1, ya - sw, 0.08);
    T.box(-sw - 0.1, ya + sw, 0, -sw, h, 0.08); T.box(sw, ya + sw, 0, sw + 0.1, h, 0.08);
    T.box(-0.42, ya - sw - 0.1, 0, -sw - 0.1, ya - sw, 0.08); T.box(sw + 0.1, ya - sw - 0.1, 0, 0.42, ya - sw, 0.08);
    T.box(-0.42, ya + sw, 0, -sw - 0.1, ya + sw + 0.1, 0.08); T.box(sw + 0.1, ya + sw, 0, 0.42, ya + sw + 0.1, 0.08);
    T.box(-0.42, ya - sw - 0.1, 0, -0.32, ya + sw + 0.1, 0.09); T.box(0.32, ya - sw - 0.1, 0, 0.42, ya + sw + 0.1, 0.09);
    T.box(-0.24, -0.16, 0, 0.24, 0.05, 0.12);
    T.box(-0.22, h, 0, 0.22, h + 0.14, 0.11);
    return part;
  });
}

/** Octagonal spire (slate) with lucarnes, base at y=0. */
export function spire({ r, h, mat = 'stone_roof_slate', trim = 'stone_trim', finial = 'metal_iron', segs = 8 }) {
  const key = 'spire:' + [r, h, mat, trim, finial, segs].join(',');
  return cached(key, () => {
    const part = new Part();
    const S = part.acc(mat), T = part.acc(trim), F = part.acc(finial);
    {
      // slate courses up to 85 % of the height, then a smooth lead-capped tip
      const R = (y) => r * (1 - (y - 0.4) / (h - 0.4)) + 0.06 * ((y - 0.4) / (h - 0.4));
      const prof = [[r * 1.08, 0], [r, 0.4]];
      for (let y = 0.4 + 0.5; y < h * 0.85; y += 0.5) { prof.push([R(y), y - 0.001]); prof.push([R(y) + 0.035, y]); }
      prof.push([0.06, h]);
      S.lathe(prof, segs, { flat: true, phase: Math.PI / segs });
    }
    T.lathe([[r * 1.12, -0.25], [r * 1.12, 0.05], [0, 0.05]], segs, { flat: true, phase: Math.PI / segs });
    // bands
    for (const f of [0.33, 0.62]) T.lathe([[r * (1 - f) + 0.08, h * f], [r * (1 - f) + 0.1, h * f + 0.12], [r * (1 - f) - 0.0, h * f + 0.2]], segs, { flat: true, phase: Math.PI / segs });
    // lucarnes on alternate faces
    for (let k = 0; k < segs; k += 2) {
      const t = (k / segs) * Math.PI * 2 + Math.PI / segs + Math.PI / segs;
      const rr = r * 0.78, y = h * 0.16;
      const m = M(Math.cos(t) * rr, y, Math.sin(t) * rr, -t + Math.PI / 2);
      const tmp = new Part();
      const a = tmp.acc(trim);
      a.box(-0.35, 0, -0.3, 0.35, 1.2, 0.3);
      a.hexa([[-0.42, 1.2, -0.35], [0.42, 1.2, -0.35], [0.42, 1.2, 0.35], [-0.42, 1.2, 0.35], [0, 1.75, -0.35], [0, 1.75, -0.35], [0, 1.75, 0.35], [0, 1.75, 0.35]]);
      tmp.acc('metal_iron').box(-0.18, 0.1, 0.28, 0.18, 0.95, 0.33);
      part.add(tmp, m);
    }
    F.lathe([[0, h - 0.3], [0.1, h], [0.05, h + 0.4], [0.18, h + 0.7], [0.04, h + 1.0], [0.035, h + 2.4], [0, h + 2.5]], 6, { flat: false });
    F.obox(0, h + 1.9, 0, 0.9, 0.05, 0.05, 0);
    F.obox(0, h + 1.9, 0, 0.05, 0.05, 0.9, 0);
    return part;
  });
}

/** Iron strap hinge + studs decoration for a door leaf of width w, height h (local face at z=0, +z). */
export function doorIron(acc, w, h, side = 1, z = 0.02) {
  const ys = [h * 0.18, h * 0.5, h * 0.8].filter((y) => y < h - 0.2);
  for (const y of ys) {
    const x0 = side > 0 ? 0.04 : w - 0.04;
    const x1 = side > 0 ? w * 0.78 : w * 0.22;
    acc.box(Math.min(x0, x1), y - 0.045, z, Math.max(x0, x1), y + 0.045, z + 0.025);
    // fleur end
    const xe = x1;
    acc.obox(xe, y, z + 0.012, 0.12, 0.12, 0.025, 0);
    acc.obox(xe + side * 0.07, y + 0.06, z + 0.012, 0.09, 0.05, 0.025, 0);
    acc.obox(xe + side * 0.07, y - 0.06, z + 0.012, 0.09, 0.05, 0.025, 0);
    // studs
    for (let x = Math.min(x0, x1) + 0.12; x < Math.max(x0, x1) - 0.05; x += 0.22) acc.obox(x, y, z + 0.03, 0.035, 0.035, 0.02, 0);
  }
}

/**
 * Left door leaf of a pointed opening (W wide, springing HS, rise R): hinge
 * at local x=0, leaf spans x 0..W/2, y 0..apex, thickness t centred on z=0.
 * The right leaf is the same part placed with a mirrored (sx=-1) matrix.
 */
export function doorLeaf({ W, HS, R, t = 0.12, wood = 'wood_door', iron = 'metal_iron', gap = 0.01 }) {
  const key = 'leaf:' + [W, HS, R, t, wood, iron, gap].join(',');
  return cached(key, () => {
    const part = new Part();
    const A = part.acc(wood), I = part.acc(iron);
    const half = W / 2 - gap;
    const a = archPts(W, R, 10);
    const n2 = Math.floor(a.length / 2);
    const outline = [[0, 0], [half, 0]];
    // from apex (x≈0 in opening coords → local half) down to the left springing (local 0)
    for (let i = n2; i >= 0; i--) outline.push([Math.min(half, a[i][0] + W / 2), HS + a[i][1]]);
    const clean = outline.filter((p, i) => i === 0 || Math.abs(p[0] - outline[i - 1][0]) + Math.abs(p[1] - outline[i - 1][1]) > 1e-4);
    extrude(A, clean, null, t, -t / 2);
    for (const zf of [1, -1]) {
      for (const y of [0.35, HS * 0.5, HS - 0.25]) A.box(0.06, y - 0.08, zf * t / 2, half - 0.06, y + 0.08, zf * (t / 2 + 0.035));
      const ir = new Acc(256);
      doorIron(ir, half, HS, 1, 0);
      I.stamp(ir, zf > 0 ? M(0, 0, t / 2 + 0.035) : M(0, 0, -t / 2 - 0.035, 0, 1, 1, -1));
    }
    // ring pull near the meeting stile
    const rx = half - 0.28;
    const ring = new Acc(128);
    ring.lathe([[0.1, -0.016], [0.118, 0], [0.1, 0.016], [0.082, 0], [0.1, -0.016]], 12, { flat: false });
    I.stamp(ring, M(rx, 1.0, t / 2 + 0.09, 0, 1, 1, 1, Math.PI / 2));
    I.box(rx - 0.07, 1.06, t / 2 + 0.03, rx + 0.07, 1.2, t / 2 + 0.07);
    return part;
  });
}

export { archParams, archY, archPts, archPtsOffset, vaultG, foilPts, circlePts, stringCourse, cornice, plinth, hood, rib, archRoll, rail };

/**
 * Rose window plate: radius R, depth d centred on z = 0, in the XY plane.
 * Central hexafoil, N radiating petals with pointed tips, N small oculi
 * between the tips. Stained glass both sides (one UV cell across the disc).
 */
export function roseWindow({ R, N = 12, d = 0.24, glass = 'glass_stained', frame = 'stone_trim' }) {
  const key = 'rose:' + [R, N, d, glass, frame].join(',');
  return cached(key, () => {
    const part = new Part();
    const holes = [foilPts(0, 0, R * 0.17, R * 0.12, 6, 72, 0)];
    const ri = R * 0.36, rs = R * 0.66, rt = R * 0.86, al = (Math.PI / N) * 0.66;
    const P = (r, a) => [Math.cos(a) * r, Math.sin(a) * r];
    for (let k = 0; k < N; k++) {
      const th = (k / N) * Math.PI * 2 + Math.PI / 2;
      // right flank → tip → left flank (quadratic bezier per side)
      const side = (s) => {
        const out = [];
        const p0 = P(rs, th + s * al), c = P(rt * 0.97, th + s * al * 0.75), p2 = P(rt, th);
        for (let i = 0; i <= 6; i++) {
          const t = i / 6, u = 1 - t;
          out.push([u * u * p0[0] + 2 * u * t * c[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * c[1] + t * t * p2[1]]);
        }
        return out;
      };
      const right = side(-1), left = side(1).reverse();
      const outline = [P(ri, th - al * 0.55)].concat(right, left.slice(1), [P(ri, th + al * 0.55)]);
      holes.push(outline);
      const ta = th + Math.PI / N;
      const c = P(R * 0.87, ta);
      holes.push(circlePts(c[0], c[1], R * 0.07, 16));
      const c2 = P(R * 0.5, ta);
      holes.push(foilPts(c2[0], c2[1], R * 0.06, R * 0.05, 3, 30, ta));
    }
    extrude(part.acc(frame), circlePts(0, 0, R, 72), holes, d, -d / 2);
    // rim moulding (both faces)
    const rim = new Acc(1024);
    rim.lathe([[R, d / 2 + 0.06], [R - 0.12, d / 2 + 0.06], [R - 0.16, d / 2], [R - 0.16, -d / 2], [R - 0.12, -d / 2 - 0.06], [R, -d / 2 - 0.06]], 48);
    part.acc(frame).stamp(rim, M(0, 0, 0, 0, 1, 1, 1, Math.PI / 2));
    if (glass) {
      const g = part.acc(glass);
      // one UV cell over the whole disc, in the first medallion row (v 1..2):
      // a single radial figure behind the stone petals instead of a grid of
      // repeated panels (stained-glass atlas: one design per UV cell)
      const uv = (x, y) => [(x / R + 1) * 0.5, (y / R + 1) * 0.5 + 1];
      flatShape(g, circlePts(0, 0, R - 0.02, 48), null, -0.014, uv, -1);
      flatShape(g, circlePts(0, 0, R - 0.02, 48), null, 0.014, uv, 1);
    }
    return part;
  });
}

/**
 * Flying buttress in the local XY plane, thickness t along z (centred):
 * springs from the outer pier top at (0, 0) and leans onto the wall at
 * (-L, H). Arched intrados (quarter ellipse), straight sloped coping.
 */
export function flyingButtress({ L, H, depth = 1.5, foot = 2.6, t = 0.6, mat = 'stone_ashlar', trim = 'stone_trim' }) {
  const key = 'flyer:' + [L, H, depth, foot, t, mat, trim].join(',');
  return cached(key, () => {
    const part = new Part();
    const out = [[0, 0], [-L, H], [-L, H - depth]];
    const yD = -foot, yC = H - depth;
    for (let i = 1; i < 14; i++) {
      const ph = (Math.PI / 2) * (1 - i / 14);
      out.push([-L + L * Math.cos(ph), yD + (yC - yD) * Math.sin(ph)]);
    }
    out.push([0, yD]);
    extrude(part.acc(mat), out, null, t, -t / 2);
    // coping along the top
    const w = t / 2 + 0.07, h = 0.18;
    part.acc(trim).hexa([[0.05, -0.02, -w], [-L, H - 0.02, -w], [-L, H - 0.02, w], [0.05, -0.02, w],
      [0.05, h, -w], [-L, H + h, -w], [-L, H + h, w], [0.05, h, w]]);
    return part;
  });
}
