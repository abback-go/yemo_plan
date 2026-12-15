// OWNER: props. Shared sub-assemblies: mouldings, turned parts, candles,
// open books, inkwells, quills, parchment, gothic tracery outlines.
import * as THREE from 'three';
import { TAU, lerp, clamp } from '../lib/kit.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();

/** Matrix helper: T * R(YXZ) * S */
export function mat(x, y, z, ry = 0, rx = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
}
/** Flat (horizontal) centred FX quad matrix: w (x) by d (z) at height y. */
export function flatQuad(x, y, z, w, d, ry = 0) {
  const m = mat(x, y, z, ry, -Math.PI / 2, 0, w, d, 1);
  return m.multiply(new THREE.Matrix4().makeTranslation(0, -0.5, 0));
}

/**
 * Horizontal moulding run along local +x from x0 to x1. prof: [[d, y], ...]
 * bottom->top, d = projection toward +z from the reference plane z = zf.
 * m0/m1: mitre at the ends (1 = 45° return toward -z, 0 = square end, capped).
 */
export function runX(k, mat_, prof, x0, x1, zf = 0, m0 = 0, m1 = 0, caps = true) {
  const a = k.acc(mat_);
  for (let j = 0; j < prof.length - 1; j++) {
    const [d0, y0] = prof[j], [d1, y1] = prof[j + 1];
    const dd = d1 - d0, dy = y1 - y0, l = Math.hypot(dd, dy) || 1e-9;
    const nz = dy / l, ny = -dd / l;
    a.reserve(4, 6);
    const b = a.nv;
    k.V(a, x0 - m0 * d0, y0, zf + d0, 0, ny, nz, 0, y0);
    k.V(a, x1 + m1 * d0, y0, zf + d0, 0, ny, nz, x1 - x0, y0);
    k.V(a, x1 + m1 * d1, y1, zf + d1, 0, ny, nz, x1 - x0, y1);
    k.V(a, x0 - m0 * d1, y1, zf + d1, 0, ny, nz, 0, y1);
    k.T(a, b, b + 1, b + 2); k.T(a, b, b + 2, b + 3);
  }
  if (!caps) return;
  // end caps (only for square ends)
  const shape = prof.map(([d, y]) => new THREE.Vector2(d, y));
  shape.push(new THREE.Vector2(0, prof[prof.length - 1][1]), new THREE.Vector2(0, prof[0][1]));
  let s2 = shape;
  if (THREE.ShapeUtils.isClockWise(s2)) s2 = s2.slice().reverse();
  const tris = THREE.ShapeUtils.triangulateShape(s2, []);
  for (const [xe, sg, mm] of [[x0, -1, m0], [x1, 1, m1]]) {
    if (mm) continue;
    a.reserve(s2.length, tris.length * 3);
    const b = a.nv;
    for (const p of s2) k.V(a, xe, p.y, zf + p.x, sg, 0, 0, p.x, p.y);
    // shape in (d=z, y): +x normal needs (z,y) CW seen from +x... orient by sign
    for (const t of tris) { if (sg > 0) k.T(a, b + t[0], b + t[2], b + t[1]); else k.T(a, b + t[0], b + t[1], b + t[2]); }
  }
}

/**
 * Moulding around a rectangle footprint (x0..x1, z0..z1) with mitred corners.
 * sides: string of 'f' (+z) 'b' (-z) 'l' (-x) 'r' (+x).
 */
export function ringMould(k, mat_, prof, x0, x1, z0, z1, sides = 'fblr') {
  const W = x1 - x0, D = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const has = (c) => sides.includes(c);
  if (has('f')) k.at(cx, 0, z1, 0, () => runX(k, mat_, prof, -W / 2, W / 2, 0, has('l') ? 1 : 0, has('r') ? 1 : 0));
  if (has('b')) k.at(cx, 0, z0, Math.PI, () => runX(k, mat_, prof, -W / 2, W / 2, 0, has('r') ? 1 : 0, has('l') ? 1 : 0));
  if (has('r')) k.at(x1, 0, cz, Math.PI / 2, () => runX(k, mat_, prof, -D / 2, D / 2, 0, has('f') ? 1 : 0, has('b') ? 1 : 0));
  if (has('l')) k.at(x0, 0, cz, -Math.PI / 2, () => runX(k, mat_, prof, -D / 2, D / 2, 0, has('b') ? 1 : 0, has('f') ? 1 : 0));
}

// Classic profiles ([d, y] in metres, d outward)
export const PROF = {
  /** cornice: fillet, cove, fillet, ovolo, crown */
  cornice: (s = 1) => [[0, 0], [0.012, 0], [0.012, 0.018], [0.03, 0.03], [0.05, 0.05], [0.058, 0.05], [0.058, 0.064], [0.072, 0.075], [0.082, 0.092], [0.09, 0.092], [0.09, 0.11], [0, 0.11]].map(([d, y]) => [d * s, y * s]),
  /** plinth: square base + ogee */
  plinth: (s = 1) => [[0.035, 0], [0.035, 0.06], [0.028, 0.068], [0.018, 0.08], [0.012, 0.095], [0, 0.1]].map(([d, y]) => [d * s, y * s]),
  /** table edge: thumbnail moulding */
  edge: (t = 0.06) => [[0, 0], [0.012, 0.004], [0.02, t * 0.35], [0.022, t * 0.6], [0.016, t * 0.85], [0.006, t], [0, t]],
  /** astragal bead */
  bead: (r = 0.012) => { const o = []; for (let i = 0; i <= 6; i++) { const a = -Math.PI / 2 + (i / 6) * Math.PI; o.push([Math.cos(a) * r, r + Math.sin(a) * r]); } return o; },
};

/** Turned baluster leg profile (lathe) from y0 to y1, radius r. */
export function turned(k, mat_, x, y0, z, h, r, style = 0, seg = 10) {
  const P = style === 0
    ? [[0, 0], [r * 0.9, 0], [r * 0.95, 0.04], [r * 0.7, 0.07], [r * 0.62, 0.12], [r * 1.0, 0.3], [r * 0.9, 0.42], [r * 0.55, 0.5], [r * 0.5, 0.55], [r * 0.8, 0.6], [r * 0.82, 0.64], [r * 0.55, 0.68], [r * 0.6, 0.86], [r * 0.95, 0.9], [r * 1.0, 1.0], [0, 1.0]]
    : [[0, 0], [r, 0], [r, 0.05], [r * 0.75, 0.08], [r * 0.7, 0.4], [r * 0.85, 0.45], [r * 0.85, 0.5], [r * 0.7, 0.55], [r * 0.7, 0.92], [r, 0.95], [r, 1.0], [0, 1.0]];
  k.lathe(mat_, P.map(([rr, t]) => [rr, y0 + t * h]), { seg, cx: x, cz: z, crease: 50 });
}

/** Small turned finial (knob + spike) */
export function finial(k, mat_, x, y, z, s = 1, seg = 8) {
  const P = [[0, 0], [0.025, 0], [0.025, 0.012], [0.012, 0.02], [0.022, 0.045], [0.026, 0.06], [0.018, 0.08], [0.008, 0.09], [0.011, 0.1], [0.003, 0.135], [0, 0.14]];
  k.lathe(mat_, P.map(([r, h]) => [r * s, y + h * s]), { seg, cx: x, cz: z, crease: 55 });
}

/** Square gothic pinnacle: shaft with gablets + crocketed pyramid + knob */
export function pinnacle(k, mat_, x, y, z, w, h, seg = 4) {
  const hs = h * 0.45;
  k.cbbox(mat_, x, y + hs / 2, z, w, hs, w, w * 0.08);
  k.lathe(mat_, [[w * 0.62, y + hs], [w * 0.5, y + hs + h * 0.04], [0.002, y + h * 0.95]], { seg, cx: x, cz: z, phase: Math.PI / 4, facets: true });
  k.ell(mat_, x, y + h * 0.95, z, w * 0.16, w * 0.16, w * 0.16, 5, 3);
}

/** Pointed arch outline (left springing -> apex -> right springing), span s, rise h, springing at y=0. */
export function pointedArch(s, rise = null, n = 10, x0 = -s / 2) {
  const h = rise ?? s * 0.866;
  const R = (s * s / 4 + h * h) / s;
  const ta = Math.acos(clamp((s / 2 - R) / R, -1, 1));
  const out = [];
  for (let i = 0; i <= n; i++) { const t = Math.PI + (ta - Math.PI) * (i / n); out.push([x0 + R + R * Math.cos(t), R * Math.sin(t)]); }
  for (let i = n - 1; i >= 0; i--) { const [x, y] = out[i]; out.push([2 * x0 + s - x, y]); }
  return out;
}

/** Panel with a pointed-arch opening (blind tracery board) in local XY, depth along z. */
export function archPanel(k, mat_, x0, x1, y0, y1, z0, z1, inset = 0.03, spring = 0.6) {
  const s = (x1 - x0) - inset * 2;
  const outer = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const ys = y0 + (y1 - y0) * spring;
  const arch = pointedArch(s, Math.min(y1 - ys - inset, s * 0.866), 8, x0 + inset).map(([x, y]) => [x, ys + y]);
  const H = [[x0 + inset, y0 + inset], [x1 - inset, y0 + inset], ...arch.slice().reverse()];
  k.prism(mat_, outer, z0, z1, { holes: [H] });
  return H;
}

/** Candle (wax lathe with melted crater, drips, wick, flame). UV: u around, v 0..1 up. */
export function candle(k, x, y, z, h, r, rng, o = {}) {
  const wax = o.mat || 'candle_wax';
  const lite = !!o.lite;   // far-away candles (chandeliers): fewer segments, at most one drip, no pool
  const seg = o.seg || (lite ? 6 : 9);
  const lip = r * 0.92, crater = Math.min(0.012, h * 0.08);
  // body with slight irregularity, crater top
  const prof = lite
    ? [[0, y], [r, y], [r * 0.99, y + h - 0.004], [lip, y + h], [0.0, y + h - crater]]
    : [[0, y], [r * 1.02, y], [r, y + h * 0.5], [r * 0.99, y + h - 0.004], [lip, y + h], [r * 0.55, y + h - crater * 0.6], [0.0, y + h - crater]];
  k.lathe(wax, prof, { seg, cx: x, cz: z, vNorm: true, uRep: Math.max(1, Math.round((TAU * r) / 0.08)), crease: 35 });
  // drips running down the side
  const nd = Math.min(lite ? 1 : 4, o.drips ?? rng.int(1, 4));
  for (let i = 0; i < nd; i++) {
    const a = rng.float(0, TAU), L = rng.float(0.2, 0.75) * h, w = rng.float(0.25, 0.5) * r;
    const px = x + Math.sin(a) * r * 0.97, pz = z + Math.cos(a) * r * 0.97;
    const top = y + h - 0.002;
    k.pushT(px, top - L / 2, pz, a);
    k.ell(wax, 0, 0, 0.0, w * 0.5, L / 2, w * 0.35, 5, 4);
    if (!lite) k.ell(wax, 0, -L / 2 + w * 0.3, 0.001, w * 0.62, w * 0.62, w * 0.45, 5, 3);
    k.pop();
  }
  // pooled wax at the foot
  if (o.pool !== false && !lite) k.lathe(wax, [[0, y], [r * 1.45, y], [r * 1.35, y + 0.004], [r * 1.05, y + 0.008], [r, y + 0.01]], { seg, cx: x, cz: z, vNorm: true });
  // wick
  const wt = y + h - crater * 0.8;
  k.cyl('metal_iron', x, wt, z, 0.0014, wt + 0.014, 0.001, 3, { noBottom: true });
  if (o.flame !== false) k.flame(x, wt + 0.004, z, o.kind || 'candle', 0.032 * (o.fs || 1), 0.085 * (o.fs || 1), o.gain ?? 1);
  return wt + 0.004;
}

/** Brass candle cup (drip pan + socket) — returns top y. */
export function candleCup(k, mat_, x, y, z, r = 0.04, seg = 10, lite = false) {
  if (lite) {   // far (hanging) fixtures: pan + socket only
    k.lathe(mat_, [[0, y - 0.012], [r * 0.3, y - 0.012], [r, y], [r * 0.95, y + 0.008], [r * 0.42, y + 0.008], [r * 0.42, y + 0.03], [0, y + 0.03]], { seg, cx: x, cz: z, crease: 45 });
    return y + 0.03;
  }
  k.lathe(mat_, [[0, y - 0.012], [r * 0.25, y - 0.012], [r * 0.3, y - 0.004], [r, y], [r * 1.05, y + 0.006], [r * 0.95, y + 0.008], [r * 0.42, y + 0.006], [r * 0.42, y + 0.03], [r * 0.5, y + 0.034], [r * 0.36, y + 0.036], [0, y + 0.03]], { seg, cx: x, cz: z, crease: 45 });
  return y + 0.03;
}

/**
 * Open book lying on a surface at (x,y,z), rotation ry; spread width w (both
 * pages), depth d (page height), thickness th. Pages arc up from the gutter.
 */
export function openBook(k, x, y, z, ry, w, d, th, rng, o = {}) {
  k.pushT(x, y, z, ry, o.rx || 0);
  const cov = o.cover || 'leather_book', hw = w / 2;
  // covers (boards) slightly larger than pages
  k.bbox(cov, -hw - 0.008, 0, -d / 2 - 0.006, 0.0, 0.006, d / 2 + 0.006, 0.002);
  k.bbox(cov, 0.0, 0, -d / 2 - 0.006, hw + 0.008, 0.006, d / 2 + 0.006, 0.002);
  // page blocks: thickness falls toward the gutter, top surface curls up
  const lean = o.lean ?? 0.5;   // fraction of pages on the left
  for (const side of [-1, 1]) {
    const t = th * (side < 0 ? lean : 1 - lean);
    const curl = 0.006 + t * 0.4;
    const surfFn = (u, v) => {
      // u 0 = gutter, 1 = outer edge; v 0..1 along page height
      const xx = side * (0.004 + u * (hw - 0.006));
      const lift = t * Math.pow(Math.sin(Math.min(1, u * 1.15) * Math.PI * 0.5), 0.7) + curl * Math.sin(u * Math.PI) * 0.6 - u * u * t * 0.25;
      return [xx, 0.006 + Math.max(0.002, lift), (v - 0.5) * d * 0.98];
    };
    // page face: parchment column (left page u .02-.48, right page .52-.98)
    const uA = side < 0 ? 0.48 : 0.52, uB = side < 0 ? 0.02 : 0.98;
    k.surf('paper_parchment', 6, 2, side < 0 ? surfFn : (u, v) => surfFn(u, 1 - v), {
      uvFn: side < 0 ? (u, v) => [lerp(uA, uB, u), lerp(0.98, 0.02, v)] : (u, v) => [lerp(uA, uB, u), lerp(0.02, 0.98, v)],
    });
    // fore-edge and head/tail of the block (blank margin UV)
    const ex = side * (hw - 0.002), top = surfFn(1, 0)[1];
    if (side > 0) k.face('paper_parchment', ex, 0.006, d / 2 * 0.98, 0, 0, -d * 0.98, 0, top - 0.006, 0, [0.01, 0.01, 0.03, 0.03]);
    else k.face('paper_parchment', ex, 0.006, -d / 2 * 0.98, 0, 0, d * 0.98, 0, top - 0.006, 0, [0.01, 0.01, 0.03, 0.03]);
  }
  // ribbon bookmark
  if (o.ribbon !== false && rng.chance(0.7)) {
    const L = rng.float(0.05, 0.12), top = th * 0.5 + 0.006;
    k.surf(o.ribbonMat || 'fabric_velvet', 1, 3, (u, v) => [0.003 + (u - 0.5) * 0.009, Math.max(0.0015, top * (1 - v * 1.7)), d / 2 - 0.01 + v * L], { double: true, uvFn: (u, v) => [u * 0.02, v * 0.2] });
  }
  k.pop();
}

/** Ink pot (brass or glass-dark), optional quill. */
export function inkwell(k, x, y, z, rng, o = {}) {
  const m = o.mat || 'metal_brass';
  k.lathe(m, [[0, y], [0.03, y], [0.034, y + 0.006], [0.034, y + 0.022], [0.022, y + 0.034], [0.012, y + 0.038], [0.013, y + 0.046], [0.0, y + 0.046]], { seg: 10, cx: x, cz: z, crease: 40 });
  k.cyl('metal_iron', x, y + 0.04, z, 0.0105, y + 0.0465, 0.0105, 8, { noBottom: true });
  if (o.quill !== false) quill(k, x, y + 0.03, z, rng.float(0, TAU), rng.float(0.35, 0.6), rng);
}

/** Feather quill: shaft + curved vane strips (parchment margin UV, two-sided). */
export function quill(k, x, y, z, ry, tilt, rng, L = 0.26) {
  k.pushT(x, y, z, ry, 0, tilt);
  const pts = [];
  for (let i = 0; i <= 6; i++) { const t = i / 6; pts.push([Math.sin(t * 0.5) * 0.02, t * L, 0]); }
  k.tube('paper_parchment', pts, (t) => 0.0022 * (1 - t * 0.7), { seg: 4 });
  for (const sd of [-1, 1]) {
    k.surf('paper_parchment', 6, 1, (u, v) => {
      const t = 0.3 + u * 0.7, yy = t * L;
      const wv = (0.004 + 0.016 * Math.sin(Math.min(1, (t - 0.3) / 0.7) * Math.PI * 0.85)) * (sd > 0 ? 1 : 0.7);
      const bend = Math.sin(t * 0.5) * 0.02;
      return [bend + sd * v * wv * 0.25, yy - v * wv * 0.6, sd * v * wv];
    }, { double: true, uvFn: (u, v) => [0.012 + u * 0.02, 0.012 + v * 0.02] });
  }
  k.pop();
}

/** Loose parchment sheet, slightly curled. */
export function sheet(k, x, y, z, ry, w, d, rng, o = {}) {
  const curl = o.curl ?? rng.float(0.004, 0.02);
  k.pushT(x, y, z, ry);
  k.surf('paper_parchment', 4, 3, (u, v) => [(u - 0.5) * w, 0.001 + curl * Math.pow(Math.abs(u - 0.5) * 2, 2.5) + curl * 0.6 * Math.pow(v, 3), (0.5 - v) * d], {
    uvFn: (u, v) => [u, v],
  });
  k.pop();
}

/** Hourglass: brass frame, two glass bulbs, sand. */
export function hourglass(k, x, y, z, s = 1) {
  k.pushT(x, y, z, 0, 0, 0, s);
  for (const yy of [0, 0.15]) k.cbbox('metal_brass', 0, yy + 0.006, 0, 0.08, 0.012, 0.08, 0.003);
  for (const [px, pz] of [[0.032, 0.032], [-0.032, 0.032], [0.032, -0.032], [-0.032, -0.032]]) turned(k, 'wood_dark', px, 0.012, pz, 0.138, 0.006, 1, 6);
  k.lathe('glass_clear', [[0.002, 0.012], [0.026, 0.03], [0.028, 0.05], [0.006, 0.078], [0.006, 0.084], [0.028, 0.112], [0.026, 0.132], [0.002, 0.15]], { seg: 12, vNorm: true });
  k.lathe('paper_parchment', [[0, 0.013], [0.022, 0.03], [0.012, 0.042], [0, 0.046]], { seg: 8 });
  k.pop();
}

/** Brass-bound magnifying glass lying flat */
export function lens(k, x, y, z, ry) {
  k.pushT(x, y + 0.006, z, ry);
  k.torus('metal_brass', 0.04, 0.005, 16, 5);
  k.cyl('glass_clear', 0, -0.002, 0, 0.038, 0.002, 0.038, 14);
  k.tube('wood_dark', [[0, 0, 0.045], [0, 0, 0.13]], 0.007, { seg: 6, caps: true });
  k.pop();
}
