// OWNER: duel/arms. The shape of the gloved hand (RIGHT hand, rest pose, millimetres).
//
// The hand is ONE body: a distance field melted together from the palm slab, four finger tubes, the
// webs between them, the ball of the thumb, the thumb and the fold between thumb and index. Three
// kinds of charts (palm, fingers, thumb) are cast onto that body from the inside, each with its own
// piece of the glove atlas. Where two charts meet, the one that does not own the place dives 0.6 mm
// under the other, so there is one clean seam and nothing to flicker. Normals and skin weights are
// functions of the POSITION alone, therefore shading and bending run through every seam.
//
// Frame as in anatomy.js: wrist at the origin, fingers -Z, back +Y, thumb -X.
import * as THREE from 'three';
import { FINGERS, THUMB, fingerSpan, thumbSpan } from './anatomy.js';

const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const g2 = (d, s) => Math.exp(-(d * d) / (s * s));
const mix = (a, b, t) => a + (b - a) * t;
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const smax = (a, b, k) => -smin(-a, -b, k);
const keyed = (K) => (x) => {                         // [[x, y], ...] descending x, smooth between keys
  if (x >= K[0][0]) return K[0][1];
  for (let i = 1; i < K.length; i++) if (x >= K[i][0]) return mix(K[i - 1][1], K[i][1], ss(0, 1, (K[i - 1][0] - x) / (K[i - 1][0] - K[i][0])));
  return K[K.length - 1][1];
};

// ------------------------------------------------------------------ digits
/** Section of a finger at s (mm from the knuckle joint): half width, half heights back / palm, squareness, centre. */
const F_MM = FINGERS.map((F) => {
  const S = fingerSpan(F);
  return { bx: F.base[0] * 1000, by: F.base[1] * 1000, bz: F.base[2] * 1000, r: F.r * 1000, J1: S.J1 * 1000, J2: S.J2 * 1000, T: S.T * 1000, L: F.lens.map((l) => l * 1000), lean: F.lean * 1000 };
});
const sec = { rx: 0, rd: 0, rp: 0, ed: 2, ep: 2, x0: 0, y0: 0 };
/** Length of the rounded end of a digit of end radius r. */
const CAP = 1.34;
export function fingerSection(i, s, o = sec) {
  const F = F_MM[i], { J1, J2, T, L } = F, rt = F.r * 0.84, tc = rt * CAP;
  const u = clamp(s / (T - tc), 0, 1);
  let r = F.r * (1.03 - 0.2 * u);                    // 19 % slimmer at the tip than at the root
  const waist = (a, b, k) => { const q = (s - a) / (b - a); if (q > 0 && q < 1) r *= 1 - k * Math.sin(Math.PI * q) ** 2; };
  waist(6, J1 - 1, 0.075); waist(J1 + 1, J2, 0.07);
  const kP = g2(s - (J1 - 0.8), 0.62 * F.r), kD = g2(s - (J2 - 0.6), 0.5 * F.r);
  const nail = ss(J2 + 0.18 * L[2], J2 + 0.5 * L[2], s);
  o.rx = r * (1 + 0.1 * kP + 0.07 * kD);
  o.rd = r * (0.9 + 0.17 * kP + 0.1 * kD - 0.13 * nail);
  // soft pads between the folds
  o.rp = r * (0.93 + 0.1 * g2(s - 0.56 * L[0], 0.2 * L[0]) + 0.1 * g2(s - (J1 + 0.52 * L[1]), 0.24 * L[1]) + 0.14 * g2(s - (J2 + 0.46 * L[2]), 0.3 * L[2])
    - 0.075 * g2(s - (J1 - 0.6), 0.24 * F.r) - 0.07 * g2(s - (J2 - 0.5), 0.22 * F.r));
  o.ed = 2 + Math.max(1.3 * kP, 0.7 * kD) + 0.45 * nail;         // the knuckle is a box under the leather, not a bead o.ep = 2.08;
  o.x0 = F.lean * (s > 0 ? (s / T) ** 2 : 0); o.y0 = 0;
  const q = (s - (T - tc)) / tc;
  if (q > 0) {
    const k = q >= 1 ? 0 : Math.pow(1 - Math.pow(q, 2.15), 0.5);
    o.rx *= k; o.rd *= k; o.rp *= k; o.y0 = -0.16 * rt * q * q; o.ed = mix(o.ed, 2, q); o.ep = 2;
  }
  return o;
}
const T_MM = (() => { const S = thumbSpan(); return { J1: S.J1 * 1000, J2: S.J2 * 1000, T: S.T * 1000, r: THUMB.r.map((r) => r * 1000) }; })();
export function thumbSection(s, o = sec) {
  const { J1, J2, T, r: R } = T_MM, tc = 14.5;
  const q0 = ss(0, J1, s), q1 = clamp((s - J1) / (J2 - J1), 0, 1), q2 = clamp((s - J2) / (T - J2), 0, 1);
  let r = s < J1 ? mix(R[0], R[1], q0) : s < J2 ? mix(R[1], R[2], q1) : R[2] * (1 - 0.03 * q2);
  if (s > J1 && s < J2) r *= 1 - 0.085 * Math.sin(Math.PI * q1) ** 2;
  const kM = g2(s - (J1 - 1.2), 7), kI = g2(s - (J2 - 0.8), 5.4);
  const pad = g2(s - (J2 + 0.42 * (T - J2)), 9.5);
  const nail = ss(J2 + 4, J2 + 12, s);
  o.rx = r * (1 + 0.05 * kM + 0.07 * kI + 0.05 * pad);
  o.rd = r * (0.87 + 0.12 * kM + 0.1 * kI - 0.12 * nail);
  o.rp = r * (0.9 + 0.08 * g2(s - (J1 + 0.5 * (J2 - J1)), 8) + 0.16 * pad - 0.05 * g2(s - J2, 2.4) - 0.05 * g2(s - J1, 2.6));
  o.ed = 2 + 0.4 * Math.max(kM, kI) + 0.5 * nail; o.ep = 2.1;
  o.x0 = 0; o.y0 = 2.6 * q2 * q2;                    // the last joint leans back a little
  const q = (s - (T - tc)) / tc;
  if (q > 0) {
    const k = q >= 1 ? 0 : Math.pow(1 - Math.pow(q, 2.0), 0.52);
    o.rx *= k; o.rd *= k; o.rp *= k; o.y0 -= 1.7 * q * q; o.ed = mix(o.ed, 2, q); o.ep = 2;
  }
  return o;
}
/** Skin point of a section in direction th (0 = +X, PI/2 = back). */
function onSection(S, th, out) {
  const c = Math.cos(th), n = Math.sin(th), ry = n >= 0 ? S.rd : S.rp, e = n >= 0 ? S.ed : S.ep;
  const k = Math.pow(Math.pow(Math.abs(c), e) + Math.pow(Math.abs(n), e), -1 / e);
  out[0] = S.x0 + c * k * S.rx; out[1] = S.y0 + n * k * ry;
  return out;
}
/** Distance (along the ray from the axis) to a section; negative inside. */
function toSection(S, x, y) {
  x -= S.x0; y -= S.y0;
  const ry = y >= 0 ? S.rd : S.rp, e = y >= 0 ? S.ed : S.ep, l = Math.hypot(x, y);
  if (l < 1e-3) return -Math.min(S.rx, ry);
  const rho = Math.pow(Math.pow(Math.abs(x) / S.rx, e) + Math.pow(Math.abs(y) / ry, e), 1 / e);
  return l * (1 - 1 / rho);
}
/** Contact radius (m) of the digits for the grip solver: the palm side of the glove. */
export function fingerRadius(F, sm) { const S = fingerSection(FINGERS.indexOf(F), Math.max(0, sm * 1000)); return (S.rp * 0.75 + S.rx * 0.25) / 1000; }
export function thumbRadius(sm) { const S = thumbSection(Math.max(0, sm * 1000)); return (S.rp * 0.75 + S.rx * 0.25) / 1000; }

// ------------------------------------------------------------------ thumb frame
export const THUMB_REST = (() => {
  const zt = new THREE.Vector3(...THUMB.dir).normalize().negate(), nail = new THREE.Vector3(...THUMB.nail);
  const yt = nail.addScaledVector(zt, -nail.dot(zt)).normalize(), xt = new THREE.Vector3().crossVectors(yt, zt);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(xt, yt, zt));
})();
const TB = THUMB.base.map((v) => v * 1000);
const [TX, TY, TZ] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((v) => new THREE.Vector3(...v).applyQuaternion(THUMB_REST).toArray());
const toThumb = (x, y, z, o) => { x -= TB[0]; y -= TB[1]; z -= TB[2]; o[0] = x * TX[0] + y * TX[1] + z * TX[2]; o[1] = x * TY[0] + y * TY[1] + z * TY[2]; o[2] = -(x * TZ[0] + y * TZ[1] + z * TZ[2]); return o; };
const fromThumb = (x, y, s, o) => { for (let i = 0; i < 3; i++) o[i] = TB[i] + TX[i] * x + TY[i] * y - TZ[i] * s; return o; };

// ------------------------------------------------------------------ palm
/** Line of the knuckle joints and the transverse arch of the hand. */
export const knuckleZ = (x) => -91 + 0.0085 * (x + 6) ** 2;
const archY = (x, z) => -0.0026 * (x + 9) ** 2 * ss(-5, -60, z);
const HALF_W = keyed([[34, 30], [8, 29.6], [-4, 30.4], [-30, 35], [-58, 38.6], [-86, 39.8], [-104, 39.4]]);
const TOP = keyed([[34, 18.6], [8, 17.6], [-6, 16], [-30, 14], [-60, 12.4], [-88, 10.4]]);
const BOTTOM = keyed([[34, 18.8], [8, 18], [-6, 17], [-28, 14.4], [-56, 12.6], [-84, 12.4]]);
const MID = [0, 1, 2].map((i) => (F_MM[i].bx + F_MM[i + 1].bx) / 2);
function palmDist(x, y, z) {
  const w = HALF_W(z), yc = archY(x, z);
  let h;
  if (y >= yc) {
    h = TOP(z);
    if (z < -20) for (let i = 0; i < 4; i++) {
      const F = F_MM[i];
      h += [2.6, 2.9, 2.5, 2.1][i] * g2(x - F.bx, 7) * g2(z - F.bz - 1, 9);                        // knuckle
      h += 0.8 * g2(x - F.bx * (0.55 + 0.45 * ss(-20, -86, z)), 2.8) * ss(-26, -46, z) * (1 - ss(-76, -84, z));   // tendon
      if (i < 3) h -= 1.5 * g2(x - MID[i], 4.6) * g2(z - (F.bz + F_MM[i + 1].bz) / 2 - 1, 11);     // valley between knuckles
    }
    h += 1.2 * g2(x + 34, 10) * g2(z + 56, 15);                                                    // first interosseous
  } else {
    h = BOTTOM(z) + 5.2 * g2(x - 26, 13) * g2(z + 32, 28) - 2.4 * g2(x - 1, 14) * g2(z + 52, 20);     // heel, hollow
    for (const F of F_MM) h += 1.7 * g2(x - F.bx, 9) * g2(z - F.bz + 5, 9);                       // pads under the fingers
  }
  const n = 2.7, px = Math.abs(x) / w, py = Math.abs(y - yc) / h;
  const sx = Math.pow(px, n), sy = Math.pow(py, n), rho = Math.pow(sx + sy, 1 / n);
  if (rho < 1e-4) return -h;
  const gx = Math.pow(px / rho, n - 1) / w, gy = Math.pow(py / rho, n - 1) / h;
  const d = (rho - 1) / Math.hypot(gx, gy);
  return smax(d, knuckleZ(x) - 9 - z, 9);
}

// ------------------------------------------------------------------ the body
const _t = [0, 0, 0], _s1 = { ...sec }, WEB_END = 19;
const seg = (x, y, z, A, B) => {
  const bx = B[0] - A[0], by = B[1] - A[1], bz = B[2] - A[2], px = x - A[0], py = y - A[1], pz = z - A[2];
  const t = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz), 0, 1);
  return Math.hypot(px - bx * t, py - by * t, pz - bz * t);
};
/** Distance to a triangle (plane distance inside, edge distance outside). */
function triangle(A, B, C) {
  const v = (P) => new THREE.Vector3(...P), n = v(B).sub(v(A)).cross(v(C).sub(v(A))).normalize();
  const e = [[A, B], [B, C], [C, A]].map(([P, Q]) => { const d = v(Q).sub(v(P)), m = new THREE.Vector3().crossVectors(n, d).normalize(); return { P, m: m.toArray() }; });
  const N = n.toArray();
  return (x, y, z) => {
    let inside = true;
    for (const { P, m } of e) if ((x - P[0]) * m[0] + (y - P[1]) * m[1] + (z - P[2]) * m[2] < 0) { inside = false; break; }
    if (inside) return Math.abs((x - A[0]) * N[0] + (y - A[1]) * N[1] + (z - A[2]) * N[2]);
    return Math.min(seg(x, y, z, A, B), seg(x, y, z, B, C), seg(x, y, z, C, A));
  };
}
const thumbAt = (s) => fromThumb(0, 0, s, [0, 0, 0]);
const EDGE_T = thumbAt(T_MM.J1 * 0.8), EDGE_I = [-29, -4, -77];
const FOLD = triangle([-18, -5, -22], EDGE_T, EDGE_I);
/** Distance (rest pose, mm) to the free edge of the fold between thumb and index. */
export const foldEdge = (x, y, z) => seg(x, y, z, EDGE_T, EDGE_I);
/** Points just outside the free edge of the fold: 0 = at the thumb .. 1 = at the index knuckle. */
const beyondFold = (() => {
  const t = new THREE.Vector3(...EDGE_T), i = new THREE.Vector3(...EDGE_I), e = i.clone().sub(t), l = e.clone().normalize();
  const m = new THREE.Vector3().addVectors(t, i).multiplyScalar(0.5).sub(new THREE.Vector3(-18, -5, -22)); m.addScaledVector(l, -m.dot(l)).normalize();
  return (q, o) => { for (let k = 0; k < 3; k++) o[k] = EDGE_T[k] + (EDGE_I[k] - EDGE_T[k]) * q + m.getComponent(k) * 9; return o; };
})();
/** Direction of the fold seen from the thumb axis (angle in the thumb's section). */
const FOLD_TH = (() => { const o = toThumb(-24, -3, -66, [0, 0, 0]); return Math.atan2(o[1], o[0]); })();
const BALL = { c: [-25, -12.5, -39], d: new THREE.Vector3(-0.42, -0.26, -0.87).normalize().toArray(), a: 27, b: 14.5 };
function ellipsoid(x, y, z, rx, ry, rz) { const k = Math.hypot(x / rx, y / ry, z / rz), l = Math.hypot(x, y, z); return l < 1e-3 ? -Math.min(rx, ry, rz) : l * (1 - 1 / k); }

/** Signed distance (approximate, mm) to the glove in the region up to the webs. Melting of finger with finger ends at WEB_END. */
export function body(x, y, z) {
  let d = palmDist(x, y, z);
  const sk = knuckleZ(x) - z, kf = mix(5, 0.05, ss(WEB_END - 2, WEB_END + 9, sk));
  if (sk > -26) {
    for (let i = 0; i < 4; i++) {
      const F = F_MM[i]; if (Math.abs(x - F.bx) > 22) continue;
      const s = F.bz - z, a = smax(toSection(fingerSection(i, s, _s1), x - F.bx, y - F.by), -13 - s, 6);
      d = smin(d, a, kf);
    }
    for (let i = 0; i < 3; i++) {
      const A = F_MM[i], B = F_MM[i + 1], yc = (A.by + B.by) / 2 - 2, zc = (A.bz + B.bz) / 2 - 8.5;
      if (Math.abs(x - MID[i]) > 20) continue;
      d = smin(d, ellipsoid(x - MID[i], y - yc, z - zc - 0.5 * (y - yc), 6.6, 7.4, 10), Math.max(kf, 0.5));
    }
  }
  if (x < 6) {
    const c = BALL.c, px = x - c[0], py = y - c[1], pz = z - c[2], l = px * BALL.d[0] + py * BALL.d[1] + pz * BALL.d[2];
    const rr = Math.sqrt(Math.max(0, px * px + py * py + pz * pz - l * l));
    d = smin(d, ellipsoid(rr, 0, l, BALL.b, BALL.b, BALL.a), 9);
    toThumb(x, y, z, _t);
    const th = smax(toSection(thumbSection(_t[2], _s1), _t[0], _t[1]), -12 - _t[2], 6);
    // the fold is thin at its free edge and melts softly into both sides
    d = smin(d, FOLD(x, y, z) - 4.4, 8);
    d = smin(d, th, 7);
  }
  return d;
}
export function bodyNormal(x, y, z, out) {
  const e = 0.25;
  out[0] = body(x + e, y, z) - body(x - e, y, z); out[1] = body(x, y + e, z) - body(x, y - e, z); out[2] = body(x, y, z + e) - body(x, y, z - e);
  const l = Math.hypot(out[0], out[1], out[2]) || 1; out[0] /= l; out[1] /= l; out[2] /= l;
  return out;
}
/** First way out of the body from an inner point; true = found before `max`. Result in o. */
function cast(ox, oy, oz, dx, dy, dz, max, o, stop = null) {
  let a = 0, b = 0, hit = false;
  for (let r = 1.2; r <= max; r += 1.2) {
    const x = ox + dx * r, y = oy + dy * r, z = oz + dz * r;
    b = r;
    if (body(x, y, z) > 0) { hit = true; break; }
    a = r;
    if (stop && stop(x, y, z)) break;
  }
  if (hit) for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if (body(ox + dx * m, oy + dy * m, oz + dz * m) > 0) b = m; else a = m; } else b = a;
  o[0] = ox + dx * b; o[1] = oy + dy * b; o[2] = oz + dz * b;
  return hit;
}

// ------------------------------------------------------------------ who owns what
const METAC = { index: [[-14, 0, -20], [F_MM[0].bx, -1, F_MM[0].bz]], middle: [[-4, -5, -20], [F_MM[1].bx, -4, F_MM[1].bz]], thumb: [thumbAt(12), thumbAt(T_MM.J1)] };
/** 0 = the palm's, 1 = the thumb's. */
export function thumbShare(x, y, z) {
  const t = Math.max(0, seg(x, y, z, ...METAC.thumb) - 6), p = Math.max(0, Math.min(seg(x, y, z, ...METAC.index) - 4, seg(x, y, z, ...METAC.middle) - 4));
  return (p + 0.01) / (t + p + 0.02);
}
/** Where the palm piece ends on the fingers: past the knuckles on the back, at the root crease on the palm side. */
const seamS = (dors) => mix(16.5, 5, ss(0.3, 0.72, dors));
const dors01 = (x, y, z) => clamp(0.5 + (y - archY(x, z)) / 18, 0, 1);
const HIDE = 0.8;
/** g > 0: this chart's own ground. */
const dive = (g) => HIDE * clamp((0.9 - g) / 2.7, 0, 1);

// ------------------------------------------------------------------ skin weights (functions of the position)
/** B: bone index table { wrist, cuff, metaRing, metaPinky, finger(i,k), fingerH(i,k), thumb(k), thumbH(k) }. */
export function bodyWeights(x, y, z, B, w = []) {
  w.length = 0;
  const kc = ss(-4, 26, z);
  if (kc > 0) w.push([B.cuff, kc]);
  // thumb ball and fold
  const u = thumbShare(x, y, z), near = ss(4, -14, z);
  const ta = ss(0.16, 0.56, u) * near * (1 - kc), tb = ss(0.46, 0.84, u) * near * (1 - kc);
  if (ta > 0) w.push([B.thumbH(0), ta - tb], [B.thumb(0), tb]);
  const rest = 1 - kc - ta;
  if (rest <= 0) return w;
  // cupping: wrist -> 4th -> 5th metacarpal
  const c = ss(-9, 28, x) * ss(4, -46, z), r1 = clamp(c * 2, 0, 1), r2 = clamp(c * 2 - 1, 0, 1);
  // between two fingers the skin belongs to both
  const sk = knuckleZ(x) - z, hw = mix(6, 3, ss(4, 17, sk)), D = dors01(x, y, z);
  let left = 1;
  const base = [1 - r1, r1 - r2, r2];
  let par = 0;
  for (let i = 0; i < 4; i++) {
    const m = i < 3 ? left * (1 - ss(MID[i] - hw, MID[i] + hw, x)) : left;
    left -= m; if (m <= 1e-4) continue;
    const F = F_MM[i], h = F.r * mix(0.62, 1.0, D), s = F.bz - z - mix(1.5, 0, D);
    const a = ss(-h, h * 0.35, s), b = ss(-h * 0.35, h, s);
    w.push([B.fingerH(i, 0), rest * m * (a - b)], [B.finger(i, 0), rest * m * b]);
    par += m * (1 - a);
  }
  w.push([B.wrist, rest * par * base[0]], [B.metaRing, rest * par * base[1]], [B.metaPinky, rest * par * base[2]]);
  return w;
}
/** Weights along a digit past its first joint: joints c[], reach of the bend on the back hd[] and in the palm hp[]. */
function digitWeights(s, D, chain, c, hd, hp) {
  const w = []; let prev = 1;
  for (let k = 0; k < c.length; k++) {
    const h = hp[k] + (hd[k] - hp[k]) * D;
    const a = ss(c[k] - h, c[k] + h * 0.35, s), b = ss(c[k] - h * 0.35, c[k] + h, s);
    w.push([chain[2 * k], prev - a], [chain[2 * k + 1], a - b]); prev = b;
  }
  w.push([chain[2 * c.length], prev]);
  return w;
}
function blendWeights(A, Bw, t) { return A.map((e) => [e[0], e[1] * (1 - t)]).concat(Bw.map((e) => [e[0], e[1] * t])); }

// ------------------------------------------------------------------ charts
export const FINGER_START = -5, THUMB_START = -9;   // mm, first station of the tubes (atlas v = 0)
const PALM_Z0 = 24;                                  // the palm piece starts under the cuff
const _o = [0, 0, 0], _n = [0, 0, 0], _xy = [0, 0];

/** Point of a chart in atlas coordinates (a round, b along), rest pose, mm. Info for the painter: s, th. */
export function chartPoint(chart, a, b, out) {
  if (chart === 'palm') return palmPoint(a, b, out);
  const th = a * TAU;
  if (chart === 'thumb') { const s = mix(THUMB_START, T_MM.T, b); return thumbPoint(s, th, out); }
  const F = F_MM[chart]; return fingerPoint(chart, mix(FINGER_START, F.T, b), th, out);
}
/** The pieces of two neighbours overlap by this much (mm) in the web: a column of a tube is 4 mm wide there, with less the skin gapes when the fist closes. */
const OVER = 4.6;
/** out = { p[3], n[3], g: own ground (mm), s, u } */
function fingerPoint(i, s, th, out) {
  const F = F_MM[i]; out.s = s; out.g = 9;
  const zone = s < WEB_END + 12;
  onSection(fingerSection(i, s), th, _xy);
  out.p[0] = F.bx + _xy[0]; out.p[1] = F.by + _xy[1]; out.p[2] = F.bz - s;
  if (zone) {
    const c = Math.cos(th), n = Math.sin(th), hi = i < 3 ? MID[i] + OVER : 99, lo = i > 0 ? MID[i - 1] - OVER : -99;
    // room to the middle between two fingers along this ray
    const room = Math.min(20, c > 1e-3 ? (hi - F.bx) / c : c < -1e-3 ? (lo - F.bx) / c : 20);
    cast(F.bx, F.by, F.bz - s, c, n, 0, room, out.p);
    const [x, y, z] = out.p, sk = knuckleZ(x) - z;
    out.g = Math.min(sk - seamS(dors01(x, y, z)), sk < WEB_END + 4 ? Math.min(hi - OVER - x, x - lo - OVER) : 9);
    bodyNormal(x, y, z, out.n);
  } else sectionNormal((q) => fingerSection(i, q), s, th, F.T, out.n);
  return out;
}
/** Normal of a free digit from its own section (local axes x, y, -s). */
const _a = [0, 0], _b = [0, 0];
function sectionNormal(at, s, th, T, n) {
  const e = 0.03, ds = 0.12, s0 = Math.min(s, T - 0.02);
  onSection(at(s0), th + e, _a); onSection(at(s0), th - e, _b);
  const tx = _a[0] - _b[0], ty = _a[1] - _b[1];
  onSection(at(Math.min(T - 0.001, s0 + ds)), th, _a); onSection(at(s0 - ds), th, _b);
  const ux = _a[0] - _b[0], uy = _a[1] - _b[1], us = Math.min(T - 0.001, s0 + ds) - (s0 - ds);
  // t x u with u = (ux, uy, -us)
  n[0] = -ty * us; n[1] = tx * us; n[2] = tx * uy - ty * ux;
  // outward: along the section direction
  if (n[0] * Math.cos(th) + n[1] * Math.sin(th) < 0) { n[0] = -n[0]; n[1] = -n[1]; n[2] = -n[2]; }
  const l = Math.hypot(n[0], n[1], n[2]) || 1; n[0] /= l; n[1] /= l; n[2] /= l;
  if (s >= T - 0.05) { n[0] = 0; n[1] = 0; n[2] = -1; }
}
const _e = [0, 0, 0];
/** Turns the ray d from O toward the free edge of the fold, by weight w. */
function aimAtFold(O, d, q, w) {
  if (w <= 0) return;
  beyondFold(q, _e); const v = [0, 1, 2].map((k) => _e[k] - O[k]), l = Math.hypot(...v);
  for (let k = 0; k < 3; k++) d[k] = mix(d[k], v[k] / l, w);
  const n = Math.hypot(...d); for (let k = 0; k < 3; k++) d[k] /= n;
}
function thumbPoint(s, th, out) {
  out.s = s; out.g = 9;
  onSection(thumbSection(s), th, _xy);
  if (s < T_MM.J1 + 12) {
    const c = Math.cos(th), n = Math.sin(th), O = thumbAt(s), d = [0, 1, 2].map((k) => TX[k] * c + TY[k] * n);
    const q = (T_MM.J1 * 0.8 + 7 - s) / 26;
    if (q > 0) aimAtFold(O, d, q * 0.62, ss(0.25, 0.9, Math.cos(th - FOLD_TH)) * ss(0, 0.32, q) * (1 - ss(1, 1.5, q)));
    cast(O[0], O[1], O[2], d[0], d[1], d[2], 26, out.p, (x, y, z) => thumbShare(x, y, z) < 0.36);
    out.g = (thumbShare(...out.p) - 0.5) * 22;
    bodyNormal(out.p[0], out.p[1], out.p[2], out.n);
  } else {
    fromThumb(_xy[0], _xy[1], s, out.p);
    sectionNormal(thumbSection, s, th, T_MM.T, _n);
    for (let k = 0; k < 3; k++) out.n[k] = TX[k] * _n[0] + TY[k] * _n[1] + TZ[k] * _n[2];
  }
  return out;
}
/** Palm piece: a 0..0.5 = back (from the little-finger side), 0.5..1 = palm. b 0 = wrist, 1 = fingers. */
function palmPoint(a, b, out) {
  const ph = a * TAU, c = Math.cos(ph), n = Math.sin(ph);
  const cx = Math.sign(c) * Math.pow(Math.abs(c), 0.8);
  const xe = cx * 39.6;
  let reach = n >= 0 ? mix(14, 9.5, ss(0, 0.6, n)) : mix(14, 20.5, ss(0, 0.6, -n));
  if (n < 0) for (const m of MID) reach -= 2.5 * g2(xe - m, 3.6) * ss(0, 0.6, -n);      // scalloped round the roots of the fingers
  // rows follow the arc of the knuckles toward the fingers
  const zEnd = knuckleZ(xe) - reach, bb = b * (0.86 + 0.14 * b);
  const z = mix(PALM_Z0, zEnd, bb);
  const w = HALF_W(z), x0 = cx * (w - 11), y0 = archY(x0, z);
  // aim: straight up / down over the slab, round the edges
  let dx = c * Math.pow(Math.abs(c), 2.2), dy = n * Math.max(Math.abs(n), 0.02) ** 0.2; const l = Math.hypot(dx, dy); dx /= l; dy /= l;
  const O = [x0, y0, z], d = [dx, dy, 0], q = (z + 96) / 32;
  if (q > 0) aimAtFold(O, d, 1 - 0.62 * q, ss(0.55, 0.97, -c) * ss(0, 0.25, q) * (1 - ss(1, 1.5, q)));
  cast(x0, y0, z, d[0], d[1], d[2], 34, out.p, (x, y, r) => x < -14 && thumbShare(x, y, r) > 0.64);
  const [x, y, zz] = out.p, sk = knuckleZ(x) - zz;
  out.s = sk; out.g = Math.min(seamS(dors01(x, y, zz)) - sk, (0.5 - thumbShare(x, y, zz)) * 22);
  bodyNormal(x, y, zz, out.n);
  return out;
}

// ------------------------------------------------------------------ mesh
/** Stations: even steps, tighter where the digit bends, then the rounded end. */
function stations(s0, T, tc, joints, step) {
  const S = [s0], end = T - tc;
  for (let s = s0; s < end - 0.3;) {
    let k = 1; for (const j of joints) k = Math.min(k, mix(0.52, 1, ss(3, 9, Math.abs(s - j))));
    s = Math.min(end, s + step * k); S.push(s);
  }
  for (let k = 1; k <= 7; k++) S.push(end + tc * Math.sin((k / 7) * Math.PI / 2));
  return S;
}
/**
 * Emits all charts: emit(chart, rows, cols, at(row, col) -> { p (mm), n, a, b, w, g: mm inside its own ground }).
 * B = bone table of hands.js.
 */
export function sculpt(B, emit) {
  const Q = () => ({ p: [0, 0, 0], n: [0, 0, 0], g: 0, s: 0 }), q = Q();
  const put = (a, b, w) => { const h = dive(q.g); return { p: [q.p[0] - q.n[0] * h, q.p[1] - q.n[1] * h, q.p[2] - q.n[2] * h], n: q.n.slice(), a, b, w, g: q.g }; };
  // ---- palm: two halves
  const NT = 40, NP = 25;
  for (const half of [0, 1]) emit(half ? 'palm' : 'back', NT + 1, NP + 1, (i, j) => {
    const a = (half + j / NP) * 0.5, b = i / NT;
    palmPoint(a, b, q);
    return put(a, b, bodyWeights(q.p[0], q.p[1], q.p[2], B).slice());
  });
  // ---- fingers
  const NR = 22;
  for (let i = 0; i < 4; i++) {
    const F = F_MM[i], S = stations(FINGER_START, F.T, F.r * 0.84 * CAP, [F.J1, F.J2], 2.7);
    const chain = [B.finger(i, 0), B.fingerH(i, 1), B.finger(i, 1), B.fingerH(i, 2), B.finger(i, 2)];
    emit('finger' + i, S.length, NR + 1, (r, j) => {
      const th = (j / NR) * TAU, D = (Math.sin(th) + 1) / 2;
      // the first rows slant: they start later on the palm side, where the palm piece reaches further
      const lag = 11 * (1 - ss(0.3, 0.72, D)), s = S[r] + lag * (1 - ss(0, 1, (S[r] - S[0]) / 26));
      fingerPoint(i, s, th, q);
      const own = digitWeights(s, D, chain, [F.J1, F.J2], [0.92 * F.r, 0.8 * F.r], [0.34 * F.r, 0.3 * F.r]);
      const t = ss(WEB_END - 4, WEB_END + 7, s);
      const w = t >= 1 ? own : blendWeights(bodyWeights(q.p[0], q.p[1], q.p[2], B), own, t);
      return put(j / NR, (s - FINGER_START) / (F.T - FINGER_START), w);
    });
  }
  // ---- thumb
  {
    const N = 24, { J1, J2, T, r } = T_MM, S = stations(THUMB_START, T, 14.5, [J1, J2], 2.8);
    const chain = [B.thumb(0), B.thumbH(1), B.thumb(1), B.thumbH(2), B.thumb(2)];
    emit('thumb', S.length, N + 1, (k, j) => {
      const th = (j / N) * TAU, D = (Math.sin(th) + 1) / 2, s = S[k];
      thumbPoint(s, th, q);
      // where the charts lean over the fold a row leaves its station: bend by the place, not by the row
      const at = s < J1 + 12 ? toThumb(...q.p, _t)[2] : s;
      const own = digitWeights(at, D, chain, [J1, J2], [0.95 * r[1], 0.8 * r[2]], [0.4 * r[1], 0.32 * r[2]]);
      // the fold belongs to both sides wherever it lies; only the thumb itself follows its own joints
      const t = Math.max(ss(J1 - 16, J1 - 4, at) * ss(0.62, 0.8, thumbShare(...q.p)), ss(J1, J1 + 7, at));
      const w = t >= 1 ? own : blendWeights(bodyWeights(q.p[0], q.p[1], q.p[2], B), own, t);
      return put(j / N, (s - THUMB_START) / (T - THUMB_START), w);
    });
  }
}
