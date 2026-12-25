// OWNER: duel/arms. The leather gloves of the duel, painted into the atlas of anatomy.js (GLOVE_ATLAS).
//
// Everything is painted in millimetres of the REST POSE of the hand (sculpt.js gives the point behind
// every texel): the grain is a pattern in space, so it neither pinches at the finger tips nor breaks
// where two pieces meet. Fine, close kidskin; tonal seams on the fingers; on the back three corded
// points in silver thread that end in two linked rings, the sign of the sword's guard.
import { FINGERS, CUFF, GLOVE_ATLAS, fingerSpan, thumbSpan } from './anatomy.js';
import { chartPoint, foldEdge, FINGER_START, THUMB_START } from './sculpt.js';
import { vnoise, clamp, smooth, mix } from './tex.js';

const TAU = Math.PI * 2, BIG = 1 << 20;
const g2 = (d, s) => Math.exp(-(d * d) / (s * s));
const wrapA = (a) => { a %= TAU; return a > Math.PI ? a - TAU : a < -Math.PI ? a + TAU : a; };
const n2 = (x, y, s) => vnoise(x, y, BIG, BIG, s);

/** Cells in space: distances to the two nearest jittered points (cell units). */
const cell = { f1: 0, f2: 0 };
function cells(x, y, z, s) {
  const xi = Math.floor(x - 0.5), yi = Math.floor(y - 0.5), zi = Math.floor(z - 0.5);
  let f1 = 9, f2 = 9;
  for (let k = 0; k < 2; k++) for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
    const cx = xi + i, cy = yi + j, cz = zi + k;
    let h = Math.imul(cx, 374761393) ^ Math.imul(cy, 668265263) ^ Math.imul(cz, 1274126177) ^ s;
    h = Math.imul(h ^ (h >>> 13), 1103515245); h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13;
    const dx = cx + 0.15 + 0.7 * ((h & 1023) / 1023) - x, dy = cy + 0.15 + 0.7 * (((h >>> 10) & 1023) / 1023) - y, dz = cz + 0.15 + 0.7 * (((h >>> 20) & 1023) / 1023) - z;
    const d = dx * dx + dy * dy + dz * dz;
    if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
  }
  cell.f1 = Math.sqrt(f1); cell.f2 = Math.sqrt(f2);
  return cell;
}

// ---- marks collected per texel
const A = { h: 0, crease: 0, wear: 0, burn: 0, thread: 0, silver: 0, hole: 0, twist: 1, sign: 0 };
/** Row of stitches: d = mm from the row, t = mm along it. */
function stitch(d, t, { k = 1, pitch = 1.9, len = 1.35, w = 0.24, silver = 0 } = {}) {
  if (Math.abs(d) > 1.2 || k <= 0) return;
  const q = ((t / pitch) % 1 + 1) % 1, x = (q - 0.5) * pitch, e = Math.max(0, Math.abs(x) - (len / 2 - w));
  const r = Math.hypot(e, d), th = (1 - smooth(w * 0.7, w * 1.25, r)) * k, hole = g2(Math.hypot(Math.abs(x) - pitch / 2, d), 0.24) * k;
  if (th > A.thread) { A.thread = th; A.silver = silver; A.twist = 0.8 + 0.2 * Math.sin((x * 1.2 + d * 2.2) * 5.2); }
  if (hole > A.hole) A.hole = hole;
}
/** Two edges of leather sewn together: a groove between two soft lips. */
function seam(d, k = 1) {
  if (Math.abs(d) > 2.6 || k <= 0) return;
  A.h += k * (0.1 * g2(Math.abs(d) - 0.85, 0.6) - 0.2 * g2(d, 0.3));
  A.crease = Math.max(A.crease, 0.6 * k * g2(d, 0.34));
}
function fold(d, w, k) { if (k <= 0.01 || Math.abs(d) > w * 3.2) return; const c = k * g2(d, w); A.h -= 0.2 * c; A.crease = Math.max(A.crease, 0.75 * c); }
/** Laid silver cord: width w, d = distance to its middle, t = along. */
function cord(d, t, w, k = 1) {
  if (Math.abs(d) > w * 1.6 || k <= 0) return;
  const c = (1 - smooth(w * 0.72, w * 1.08, Math.abs(d))) * k;
  if (c > A.thread) { A.thread = c; A.silver = 1; A.twist = 0.7 + 0.3 * Math.sin((t * 1.0 + d * 1.5) * 6.2); }
}

/** Table of rest points (mm) of a chart: x, y, z, g (own ground), s, y of the normal. */
function table(chart, U, W) {
  const T = new Float32Array((U + 1) * (W + 1) * 6), o = { p: [0, 0, 0], n: [0, 0, 0], g: 0, s: 0 };
  for (let j = 0; j <= W; j++) for (let i = 0; i <= U; i++) {
    chartPoint(chart, Math.min(i / U, 0.999999), j / W, o);
    const k = (j * (U + 1) + i) * 6; T[k] = o.p[0]; T[k + 1] = o.p[1]; T[k + 2] = o.p[2]; T[k + 3] = o.g; T[k + 4] = o.s; T[k + 5] = o.n[1];
  }
  return (a, b, out) => {
    const fu = clamp(a) * U, fv = clamp(b) * W, i = Math.min(U - 1, fu | 0), j = Math.min(W - 1, fv | 0), du = fu - i, dv = fv - j;
    const k0 = (j * (U + 1) + i) * 6, k1 = k0 + (U + 1) * 6;
    for (let c = 0; c < 6; c++) out[c] = (T[k0 + c] * (1 - du) + T[k0 + 6 + c] * du) * (1 - dv) + (T[k1 + c] * (1 - du) + T[k1 + 6 + c] * du) * dv;
    return out;
  };
}

export function paintGloveAtlas(seed, detail = 1) {
  const W = GLOVE_ATLAS.W, H = GLOVE_ATLAS.H, D = (n) => Math.max(12, Math.round(n * detail));
  const palmT = table('palm', D(120), D(90));
  const digits = FINGERS.map((F, i) => { const S = fingerSpan(F); return { rect: GLOVE_ATLAS.fingers[i], tab: table(i, D(48), D(80)), r: F.r * 1000, s0: FINGER_START, J: [S.J1 * 1000, S.J2 * 1000], T: S.T * 1000, i }; });
  { const S = thumbSpan(); digits.push({ rect: GLOVE_ATLAS.thumb, tab: table('thumb', D(60), D(80)), r: 10.6, s0: THUMB_START, J: [S.J1 * 1000, S.J2 * 1000], T: S.T * 1000, i: 4 }); }
  const KN = FINGERS.map((F) => [F.base[0] * 1000, F.base[2] * 1000]), MID = [0, 1, 2].map((k) => [(KN[k][0] + KN[k + 1][0]) / 2, (KN[k][1] + KN[k + 1][1]) / 2]);
  const cz0 = CUFF[0][0] * 1000, cz1 = CUFF[CUFF.length - 1][0] * 1000;
  // regions reach 2 px into the gutter, tubes wrap round there: no ridge where a tube closes
  const inRect = (R, x, y) => x >= R[0] - 2 && x < R[0] + R[2] + 2 && y >= R[1] - 2 && y < R[1] + R[3] + 2;
  // sRGB tones: smoke-grey kidskin, its rubbed crowns, near-black palm and finger sides, gauntlet and strap
  const HIDE = [0.250, 0.238, 0.236], PALM = [0.182, 0.176, 0.180], CUFFC = [0.206, 0.190, 0.186], STRAPC = [0.13, 0.108, 0.1];
  const RUB = [0.42, 0.385, 0.36], TONAL = [0.6, 0.6, 0.62], SILVER = [0.8, 0.82, 0.86];
  const P = [0, 0, 0, 0, 0, 0];
  /** The dark leather begins where the hand turns to its palm side. */
  const under = (ny, y) => smooth(-0.04, -0.2, ny + 0.03 * n2(y * 0.2, 1.5, seed + 90));

  return (u, v, o) => {
    const px = u * W, py = v * H;
    A.h = 0; A.crease = 0; A.wear = 0; A.burn = 0; A.thread = 0; A.silver = 0; A.hole = 0; A.twist = 1; A.sign = 0;
    let col = HIDE, rough = 0.56, metal = 0, grain = 1, size = 0.72, stud = -1, shade = 1, tone = 0, gloss = 0;

    let dg = null; for (const q of digits) if (inRect(q.rect, px, py)) { dg = q; break; }
    if (dg) {
      const R = dg.rect, a = ((px - R[0]) / R[2] + 1) % 1, b = (py - R[1]) / R[3];
      dg.tab(a, b, P);
      const thumb = dg.i === 4, th = a * TAU, sn = Math.sin(th), s = P[4], T = dg.T, r = dg.r;
      const back = smooth(0.0, 0.6, sn), front = smooth(0.0, 0.6, -sn);
      // side seams, turned to the back, closing over the tip
      const on = smooth(thumb ? 50 : 21, thumb ? 56 : 25, s) * (1 - smooth(T - 3.5, T - 1.5, s));
      // seam, a strip of the dark leather down the side of the finger, seam
      if (on > 0) for (const side of [0.3, Math.PI - 0.3]) {
        const k = side < 1 ? 1 : -1, w = r * Math.sqrt(clamp((T - s) / 9)), d = wrapA(th - side) * w * k, e = d + 0.95 * w;
        seam(d, on); stitch(d - 0.95, s, { k: on, pitch: 1.75, len: 1.1, w: 0.2 }); seam(e, 0.7 * on);
        tone = Math.max(tone, on * smooth(0.15, -0.15, d) * smooth(-0.15, 0.15, e));
      }
      if (thumb) seam(P[3], 0.8);                       // turned seam: the thread stays inside
      else if (front > 0) { fold(P[3] - 0.3, 0.7, front * 0.9); fold(P[3] - 2.6 - 0.8 * n2(P[0] * 0.3, 3, seed), 0.45, front * 0.45); }
      // joints: two or three soft folds on the back, one sharp and two faint ones in the palm
      dg.J.forEach((J, k) => {
        const d = s - J; if (Math.abs(d) > 9) return;
        const amp = (k ? 0.7 : 1), wob = 0.9 * (n2(P[0] * 0.28 + k * 7, P[1] * 0.28, seed + 41) - 0.5);
        for (let q = -1; q <= 1; q++) fold(d - q * (2.3 + 0.3 * wob) - wob + 0.5 * (1 - sn), 0.55, back * amp * (q ? 0.34 : 0.5) * smooth(0.12, 0.5, sn + 0.4 * (n2(P[0] * 0.5, q * 5 + k, seed + 43) - 0.5)));
        fold(d + 1.0 - 0.5 * wob, 0.55, front * amp * 1.5); fold(d + 3.2 - wob, 0.45, front * amp * 0.85); fold(d - 1.6 + wob, 0.42, front * amp * 0.8);
        gloss = Math.max(gloss, (k ? 0.7 : 1) * g2(d + 0.6, 3.4) * smooth(0.45, 0.95, sn));            // drawn tight over the bone
        A.wear = Math.max(A.wear, 0.62 * amp * g2(d + 1, 4.4) * smooth(0.35, 0.95, sn));
      });
      A.burn = Math.max(A.burn, 0.75 * smooth(T - 20, T - 9, s) * smooth(0.1, 0.8, -sn));
      A.wear = Math.max(A.wear, 0.42 * smooth(T - 8, T - 1.5, s) * smooth(-0.7, 0.3, sn));
      if (!thumb) {
        const kd = Math.hypot(P[0] - KN[dg.i][0], P[2] - KN[dg.i][1]);
        A.wear = Math.max(A.wear, 0.6 * g2(kd, 7) * back);
        // dimmer down between the fingers
        shade = 1 - 0.5 * smooth(0.55, 1, Math.abs(Math.cos(th))) * (1 - smooth(20, 40, s)) * smooth(2, 12, s);
      }
      tone = Math.max(tone, thumb ? mix(under(P[5], P[2]), smooth(-0.42, -0.5, sn), smooth(38, 54, s)) : smooth(-0.42, -0.5, sn));
    } else if (inRect(GLOVE_ATLAS.palm, px, py)) {
      const R = GLOVE_ATLAS.palm, a = (px - R[0]) / R[2], b = (py - R[1]) / R[3];
      palmT(a, b, P);
      const x = P[0], y = P[1], z = P[2], sk = P[4];
      const tg = P[3];
      // the seam round the thumb (own ground of the palm counts from the same line); not at the finger end
      if (x < -8 && sk < 4) seam(tg, 0.8);
      if (a < 0.5) {
        if (x < 0) tone = under(P[5], z);
        for (const k of KN) A.wear = Math.max(A.wear, 0.6 * g2(Math.hypot(x - k[0], z - k[1]), 7));
        // three points: cords that run up between the knuckles, drawn together toward the wrist
        for (let k = 0; k < 3; k++) {
          const f = smooth(-34, -84, z), xk = mix(MID[k][0] * 0.32 - 15.5, MID[k][0], f), on = smooth(-79, -76.5, z) * (1 - smooth(-51.5, -48, z));
          const d = x - xk; if (Math.abs(d) > 3) continue;
          A.h += 0.16 * on * g2(d, 0.8); cord(d, z, 0.42, on); stitch(Math.abs(d) - 1.0, z, { k: on * 0.8, pitch: 1.6, len: 1.0, w: 0.17 });
          // a small leaf closes each cord at the knuckles
          const lz = (z + 80.5) / 4.6, lw = Math.abs(lz) < 1 ? 1.5 * Math.pow(1 - lz * lz, 0.8) * (1 - 0.35 * lz) : 0;
          if (lw > 0 && Math.abs(d) < lw + 0.3) { const c = 1 - smooth(lw - 0.25, lw + 0.1, Math.abs(d)); if (c > A.thread) { A.thread = c; A.silver = 1; A.twist = 0.62 + 0.38 * Math.abs(Math.sin((z * 1.4 + Math.abs(d) * 2.6) * 2.4)); } }
        }
        // two linked rings where the cords meet, on the thumb side: that is the side the eye sees of an idle left hand
        for (const [cx, cz, rr] of [[-22.2, -39.5, 6.0], [-14.6, -39.5, 6.0]]) { const q = Math.hypot(x - cx, z - cz) - rr; cord(q, Math.atan2(z - cz, x - cx) * rr, 0.6); A.h += 0.12 * g2(q, 0.7); A.sign = Math.max(A.sign, g2(q, 0.7)); }
        // fine stretch folds between the knuckles and across the wrist
        for (const m of MID) { const dz = z - m[1]; if (dz > 1 && dz < 18) for (const sg of [-1, 1]) fold(x - m[0] - sg * 0.24 * dz, 0.6, 0.35 * smooth(1, 5, dz) * (1 - smooth(9, 18, dz))); }
        for (let q = 0; q < 3; q++) fold(z + 3 + q * 4.4 - 1.6 * n2(x * 0.09, q * 7.7, seed + 60), 0.75, 0.34 * smooth(0.25, 0.6, n2(x * 0.12, q * 3.1, seed + 61)));
      } else {
        tone = x > 20 ? smooth(-3.1, -3.6, y) : under(P[5], z);
        // the lines of the palm, long and shallow
        if (x > -12) fold(z - (-72 - 9 * Math.pow(clamp((38 - x) / 52), 1.5)), 0.6, 0.7 * smooth(-12, -4, x));
        if (x > -36 && x < 24) fold(z - (-69 + ((x + 38) / 62) * 13), 0.55, 0.6 * (1 - smooth(12, 24, x)));
        if (x < 4) fold(Math.hypot(x + 31, (z + 34) * 0.9) - 24, 0.6, 0.75 * smooth(-30, -20, x) * smooth(-72, -60, z) * (1 - smooth(-16, -6, z)));
        for (const k of KN) A.burn = Math.max(A.burn, 0.6 * g2(Math.hypot(x - k[0], z - k[1] + 6), 8));
        A.burn = Math.max(A.burn, 0.5 * g2(Math.hypot(x - 24, z + 34), 16));
        if (sk > 8) fold(P[3] - 0.3, 0.7, 0.9);
        for (let q = 0; q < 3; q++) fold(z - 2 - q * 4.6 - 1.4 * n2(x * 0.1, q * 5.1, seed + 63), 0.7, 0.5);
      }
      // side seam on the little-finger edge
      if (x > 20) { const on = smooth(-2, -8, z) * (1 - smooth(-2, 3, sk)), d = y + 3.5; seam(d, on); stitch(d - 1.0, z, { k: on }); }
    } else if (inRect(GLOVE_ATLAS.cuff, px, py)) {
      const R = GLOVE_ATLAS.cuff, a = (px - R[0]) / R[2], b = (py - R[1]) / R[3], th = a * TAU, C = 212, X = a * C, Y = b * (cz1 - cz0), Yh = cz1 - cz0;
      P[0] = Math.cos(th) * 34; P[1] = Math.sin(th) * 26; P[2] = Y; col = CUFFC; size = 0.8;
      stitch(Y - 2.0, X, { silver: 1, pitch: 2.06, len: 1.35, w: 0.22 });
      { const d = (a - 0.75) * C; if (Y > 4) { seam(d); stitch(Math.abs(d) - 1.2, Y, {}); } }
      const fw = smooth(0.1, 0.6, -Math.sin(th)); for (let q = 0; q < 3; q++) fold(Y - 6 - q * 4 - 1.4 * Math.sin(th * 3 + q), 0.7, 0.5 * fw);
      // blind-tooled band of linked rings between two lines
      const y = (Y - 0.76 * Yh) / 6.2;
      if (Math.abs(y) < 1.15) {
        const n = 22, per = C / n, q0 = (((X / per) % 1) + 1) % 1, q1 = (q0 + 0.5) % 1;
        const ring = (q) => g2(Math.hypot((q - 0.5) * per, y * 6.2 * 0.92) - 4.2, 0.42);
        const t = Math.max(ring(q0), ring(q1), g2((Math.abs(y) - 1) * 6.2, 0.4)); A.h -= 0.17 * t; A.crease = Math.max(A.crease, 0.5 * t);
      }
      const bind = smooth(Yh - 3.6, Yh - 3.1, Y); stitch(Y - (Yh - 4.8), X, { silver: 1, pitch: 2.06, len: 1.35, w: 0.22 });
      if (bind > 0) { tone = 0; shade = mix(1, 0.62, bind); A.h += 0.1 * bind; rough = mix(rough, 0.42, bind); }
      A.wear = Math.max(A.wear, 0.4 * smooth(Yh - 9, Yh, Y) * n2(X * 0.1, 0.5, seed + 80));
    } else if (inRect(GLOVE_ATLAS.strap, px, py)) {
      const R = GLOVE_ATLAS.strap, a = (px - R[0]) / R[2], b = (py - R[1]) / R[3], X = a * 212, Y = b * 17, th = a * TAU, e = Math.min(b, 1 - b);
      P[0] = Math.cos(th) * 34; P[1] = Math.sin(th) * 26; P[2] = 200 + Y; col = STRAPC; size = 0.62; grain = 0.6; rough = 0.46;
      A.h -= 0.4 * (1 - smooth(0, 0.13, e)); A.burn = Math.max(A.burn, 0.7 * (1 - smooth(0.04, 0.12, e)));
      stitch(Y - 2.3, X, { pitch: 2.06 }); stitch(Y - 14.7, X, { pitch: 2.06 });
    } else if (inRect(GLOVE_ATLAS.metal, px, py)) {
      const R = GLOVE_ATLAS.metal, a = (px - R[0]) / R[2], b = (py - R[1]) / R[3];
      stud = Math.hypot(a - 0.5, b - 0.5) / 0.45; P[0] = a * 40; P[1] = b * 40; P[2] = 300; col = STRAPC;
    } else { P[0] = P[1] = P[2] = 0; }

    // ---------------- silver press stud
    if (stud >= 0 && stud <= 1.04) {
      const groove = g2(stud - 0.68, 0.05), petal = 0.5 + 0.5 * Math.cos(Math.atan2(P[1] - 20, P[0] - 20) * 6), t = smooth(0.6, 1, stud) * 0.5 + 0.35 * groove;
      o.r = mix(0.84, 0.36, t); o.g = mix(0.84, 0.36, t); o.b = mix(0.87, 0.4, t);
      o.h = -0.35 * groove + 0.12 * petal * (stud < 0.6 ? 1 - stud : 0); o.rough = 0.26 + 0.2 * t; o.metal = 1; return;
    }
    // ---------------- leather
    // the fold between thumb and index is stretched and creased by every pose: matt, and a little darker
    if (P[2] < -20 && P[2] > -90) { const e = foldEdge(P[0], P[1], P[2]); shade *= 1 - 0.28 * g2(e, 7); rough += 0.3 * g2(e, 8); A.wear *= 1 - g2(e, 9); }
    const x = P[0], y = P[1], z = P[2], c = cells(x / size, y / size, z / size, seed);
    const plate = smooth(0.02, 0.32, c.f2 - c.f1), soft = n2(x / 9 + y / 11, z / 9 - y / 13, seed + 5), broad = n2(x / 26 + y / 21, z / 26 + 5, seed + 7);
    const pore = smooth(0.62, 0.8, n2(x * 1.9 + y, z * 1.9 - y, seed + 9));
    const lum = shade * (0.93 + 0.07 * plate) * (0.9 + 0.13 * soft + 0.1 * broad) * (1 - 0.07 * pore);
    let r = mix(col[0], PALM[0], tone) * lum, g = mix(col[1], PALM[1], tone) * lum, bl = mix(col[2], PALM[2], tone) * lum;
    A.h += grain * (0.042 * plate - 0.02 * pore) + 0.05 * soft;
    rough += 0.05 * (1 - plate) + 0.07 * (soft - 0.5) + 0.05 * tone;
    // rubbed crowns: lighter and smoother, never a clean stripe
    if (A.wear > 0.01) { const w = Math.min(1, A.wear * smooth(0.12, 0.85, 0.75 * n2(x / 3.1 + y / 4, z / 3.1 - y / 5, seed + 11) + 0.3 * plate)); r = mix(r, RUB[0] * shade, w); g = mix(g, RUB[1] * shade, w); bl = mix(bl, RUB[2] * shade, w); rough -= 0.1 * w; }
    if (A.burn > 0.01) { r *= 1 - 0.2 * A.burn; g *= 1 - 0.22 * A.burn; bl *= 1 - 0.22 * A.burn; rough -= 0.12 * A.burn; }
    rough -= 0.2 * gloss; A.h *= 1 - 0.5 * gloss;
    const cd = clamp(A.crease); r *= 1 - 0.46 * cd; g *= 1 - 0.5 * cd; bl *= 1 - 0.5 * cd; rough += 0.1 * cd;
    if (A.hole > 0) { const k = 1 - 0.55 * A.hole; r *= k; g *= k; bl *= k; A.h -= 0.1 * A.hole; }
    if (A.thread > 0.01) {
      const C = A.silver ? SILVER : TONAL, k = A.twist;
      r = mix(r, C[0] * k, A.thread); g = mix(g, C[1] * k, A.thread); bl = mix(bl, C[2] * k, A.thread);
      A.h += (A.silver ? 0.3 : 0.14) * A.thread * k; rough = mix(rough, A.silver ? 0.4 : 0.62, A.thread); if (A.silver) metal = 0.75 * A.thread;
    }
    o.r = r; o.g = g; o.b = bl; o.h = A.h; o.rough = clamp(rough, 0.3, 0.95); o.metal = metal; o.e = A.sign;
  };
}
