// OWNER: world. Second-layer ornament kit: the small carved pieces that give
// the castle its density at close range — canopied statue niches, crocketed
// gables, blind (cusped) arcades with stone benches, floor inlays (compass
// medallions, brass-bordered ledger stones, framed marble panels), wall
// plaques, tomb chests under wall arches, the collegium's lantern emblem and
// a box machicolation. All templates are cached; small pieces go to the fine
// (non shadow-casting) buckets via the '~f' material suffix.
import { Acc, Part, M, fine } from './mesher.js';
import { cached, extrude, cuspedArchPts, pinnacle, foilPts, circlePts, archPts } from './gothic.js';

const PI = Math.PI;

/** Leafy crocket block (a small curled lump) centred at (x,y,z), oriented by ry. */
function crocket(acc, x, y, z, s = 0.12, ry = 0) {
  acc.obox(x, y, z, s, s * 0.8, s * 1.1, ry);
  acc.obox(x, y + s * 0.45, z + s * 0.25, s * 0.7, s * 0.5, s * 0.7, ry + 0.4);
}

/**
 * Canopied statue niche on a wall face (z = 0, +z out). The statue stands
 * at y = 0 on a moulded corbel; slender shafts carry a cusped canopy with a
 * crocketed gablet and two pinnacles. back: dark recess panel behind the figure.
 */
export function canopyNiche({ w = 0.9, h = 2.3, depth = 0.5, mat = 'stone_trim', back = true }) {
  const key = 'niche:' + [w, h, depth, mat, back].join(',');
  return cached(key, () => {
    const part = new Part();
    const T = part.acc(mat), F = part.acc(fine(mat));
    const hw = w / 2, W = hw + 0.16;
    // corbel (tapered bracket) + lip
    T.hexa([[-hw * 0.55, -0.6, 0], [hw * 0.55, -0.6, 0], [hw * 0.55, -0.6, 0.16], [-hw * 0.55, -0.6, 0.16],
      [-W + 0.04, -0.08, 0], [W - 0.04, -0.08, 0], [W - 0.04, -0.08, depth], [-W + 0.04, -0.08, depth]]);
    T.box(-W, -0.08, 0, W, 0.02, depth + 0.05);
    F.box(-W * 0.4, -0.74, 0, W * 0.4, -0.6, 0.1);
    if (back) part.acc('stone_ashlar_dark~f').box(-hw, 0.02, 0, hw, h, 0.035);
    // shafts with tiny bases and capitals
    for (const s of [-1, 1]) {
      const cx = s * (hw + 0.07), cz = depth * 0.72;
      F.lathe([[0.075, 0.02], [0.075, 0.1], [0.05, 0.14], [0.05, h - 0.16], [0.08, h - 0.08], [0.08, h], [0, h]], 6, { cx, cz, flat: true });
    }
    // canopy soffit + cusped valance
    T.box(-W, h, 0, W, h + 0.12, depth + 0.08);
    const arch = cuspedArchPts(w, 0.42, { lobes: 3, depth: w * 0.11, n: 18 });
    const val = [[W, h + 0.12], [-W, h + 0.12], [-W, h - 0.62]];
    for (const [x, y] of arch) val.push([x, h - 0.62 + y]);
    val.push([W, h - 0.62]);
    extrude(F, val, null, 0.07, depth + 0.01);
    // crocketed gablet + finial
    const gh = w * 0.85, g0 = h + 0.12;
    T.hexa([[-W, g0, depth * 0.35], [W, g0, depth * 0.35], [W, g0, depth + 0.08], [-W, g0, depth + 0.08],
      [0, g0 + gh, depth * 0.35], [0, g0 + gh, depth * 0.35], [0, g0 + gh, depth + 0.08], [0, g0 + gh, depth + 0.08]]);
    for (const s of [-1, 1]) for (let i = 1; i <= 3; i++) {
      const f = i / 4;
      crocket(F, s * W * (1 - f), g0 + gh * f + 0.05, depth + 0.07, 0.1, -s * 0.7);
    }
    F.lathe([[0, g0 + gh - 0.04], [0.07, g0 + gh + 0.04], [0.09, g0 + gh + 0.14], [0.03, g0 + gh + 0.24], [0, g0 + gh + 0.3]], 6, { cz: depth * 0.7, flat: false });
    for (const s of [-1, 1]) part.add(pinnacle({ w: 0.17, h: 0.95, mat: fine(mat) }), M(s * (hw + 0.07), g0, depth * 0.72));
    return part;
  });
}

/**
 * Crocketed gable frame in the XY plane (z = 0 face, +z out): span w at
 * y = 0, apex at h. Raking copings with crockets, a blind trefoil roundel
 * in the field and a finial. The solid gable field itself is supplied by
 * the caller (it is usually part of a wall).
 */
export function crocketGable({ w, h, mat = 'stone_trim', crockets = 6, roundel = true }) {
  const key = 'cgable:' + [w, h, mat, crockets, roundel].join(',');
  return cached(key, () => {
    const part = new Part();
    const T = part.acc(mat), F = part.acc(fine(mat));
    const hw = w / 2, cw = 0.26, cp = 0.16;
    for (const s of [-1, 1]) {
      // coping: a slab along the rake (a = foot, b = apex), cw wide on the upper side, cp proud
      const a = [s * (hw + 0.1), -0.05], b = [0, h + 0.1];
      const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
      const tx = dx / l, ty = dy / l;
      const n = s < 0 ? [-ty, tx] : [ty, -tx];
      const a1 = [a[0] + n[0] * cw, a[1] + n[1] * cw], b1 = [b[0] + n[0] * cw, b[1] + n[1] * cw];
      T.hexa([[a[0], a[1], 0], [b[0], b[1], 0], [b1[0], b1[1], 0], [a1[0], a1[1], 0],
        [a[0], a[1], cp], [b[0], b[1], cp], [b1[0], b1[1], cp], [a1[0], a1[1], cp]]);
      for (let i = 1; i <= crockets; i++) {
        const f = i / (crockets + 1);
        crocket(F, a[0] + dx * f + n[0] * cw * 1.25, a[1] + dy * f + n[1] * cw * 1.25, cp * 0.55, 0.22, -s * 0.5);
      }
    }
    if (roundel) {
      const rr = Math.min(hw * 0.42, h * 0.26), yc = h * 0.42;
      const ring = circlePts(0, yc, rr, 40);
      extrude(F, ring, [foilPts(0, yc, rr * 0.42, rr * 0.4, 3, 42, PI / 2)], 0.09, 0.0);
    }
    return part;
  });
}

/**
 * Blind arcade with a stone bench (sedilia) along local x (0..len), wall at
 * z = 0, +z out. n cusped arches on slender shafts over a dark recess,
 * cornice on top. Height h above the bench seat (seat at y = seatH).
 */
export function blindArcade({ len, h = 2.6, n = 3, seatH = 0.46, seatD = 0.5, mat = 'stone_trim', depth = 0.12 }) {
  const key = 'blindarc:' + [len, h, n, seatH, seatD, mat, depth].join(',');
  return cached(key, () => {
    const part = new Part();
    const T = part.acc(mat), F = part.acc(fine(mat));
    // bench: plinth + seat slab with a rounded nosing
    T.box(0, 0, 0, len, seatH - 0.08, seatD - 0.06);
    T.box(-0.02, seatH - 0.08, 0, len + 0.02, seatH, seatD);
    F.box(0, 0.02, seatD - 0.06, len, 0.12, seatD + 0.01);
    // arcade plate with cusped arches
    const pitch = len / n, aw = pitch - 0.22, rise = Math.min(aw * 0.75, h * 0.32);
    const y0 = seatH, top = seatH + h;
    const holes = [];
    for (let i = 0; i < n; i++) {
      const xc = pitch * (i + 0.5);
      const pts = [[xc - aw / 2, y0 + 0.08], [xc + aw / 2, y0 + 0.08]];
      const a = cuspedArchPts(aw, rise, { lobes: 3, depth: aw * 0.12, n: 24 });
      for (let k = a.length - 1; k >= 0; k--) pts.push([xc + a[k][0], top - 0.3 - rise + a[k][1]]);
      holes.push(pts);
    }
    extrude(T, [[0, y0], [len, y0], [len, top], [0, top]], holes, depth, 0.0);
    // dark recess backs
    const D = part.acc('stone_ashlar_dark~f');
    for (let i = 0; i < n; i++) { const xc = pitch * (i + 0.5); D.box(xc - aw / 2, y0 + 0.08, 0.0, xc + aw / 2, top - 0.3, 0.02); }
    // shafts in front of the piers + cornice
    for (let i = 0; i <= n; i++) {
      const x = Math.min(len - 0.08, Math.max(0.08, i * pitch));
      F.lathe([[0.07, y0], [0.07, y0 + 0.08], [0.045, y0 + 0.12], [0.045, top - 0.42], [0.075, top - 0.36], [0.075, top - 0.3], [0, top - 0.3]], 6, { cx: x, cz: depth + 0.05, flat: true });
    }
    T.hexa([[-0.04, top - 0.02, 0], [len + 0.04, top - 0.02, 0], [len + 0.04, top - 0.02, depth + 0.06], [-0.04, top - 0.02, depth + 0.06],
      [-0.06, top + 0.2, 0], [len + 0.06, top + 0.2, 0], [len + 0.06, top + 0.2, depth + 0.16], [-0.06, top + 0.2, depth + 0.16]]);
    // little quatrefoils in the spandrels
    for (let i = 0; i <= n; i++) {
      const x = i * pitch;
      if (x < 0.25 || x > len - 0.25) continue;
      extrude(F, foilPts(x, top - 0.3 - rise * 0.35, 0.07, 0.065, 4, 24), null, 0.04, depth);
    }
    return part;
  });
}

/**
 * Floor compass medallion (top at y = 0.012): stone band, brass rings, an
 * eight-point star with brass rays, dark marble centre with a brass
 * quatrefoil. r = outer radius.
 */
export function floorMedallion({ r = 2.2, band = 'stone_trim', brass = 'metal_brass', dark = 'stone_ashlar_dark', star = 'stone_column' }) {
  const key = 'medal:' + [r, band, brass, dark, star].join(',');
  return cached(key, () => {
    const part = new Part();
    const B = part.acc(fine(band)), Br = part.acc(fine(brass)), D = part.acc(fine(dark)), S = part.acc(fine(star));
    const y = 0.008, yb = 0.012;
    B.lathe([[r, y], [r * 0.84, y]], 64, { flat: false });
    D.lathe([[r * 0.84, y], [r * 0.2, y]], 64, { flat: false });
    for (const rr of [r, r * 0.84, r * 0.8, r * 0.22]) Br.lathe([[rr + 0.022, yb], [rr - 0.022, yb]], 64, { flat: false });
    // star: 8 long + 8 short points (flat prisms 1 cm thick)
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * PI * 2, long = k % 2 === 0;
      const R = (long ? 0.8 : 0.52) * r, wr = 0.2 * r;
      const a0 = a - PI / 16, a1 = a + PI / 16;
      const tip = [Math.cos(a) * R, Math.sin(a) * R];
      const l = [Math.cos(a0) * wr, Math.sin(a0) * wr], rr = [Math.cos(a1) * wr, Math.sin(a1) * wr];
      const acc = long ? S : Br;
      const yy = long ? 0.01 : 0.011;
      acc.hexa([[l[0], 0, l[1]], [tip[0], 0, tip[1]], [rr[0], 0, rr[1]], [0, 0, 0], [l[0], yy, l[1]], [tip[0], yy, tip[1]], [rr[0], yy, rr[1]], [0, yy, 0]], 1);
      // brass ray splitting each long point
      if (long) Br.hexa([[Math.cos(a) * wr, 0, Math.sin(a) * wr], [tip[0], 0, tip[1]], [tip[0], 0, tip[1]], [Math.cos(a) * wr, 0, Math.sin(a) * wr],
        [Math.cos(a) * wr - Math.sin(a) * 0.015, yb, Math.sin(a) * wr + Math.cos(a) * 0.015], [tip[0], yb, tip[1]], [tip[0], yb, tip[1]], [Math.cos(a) * wr + Math.sin(a) * 0.015, yb, Math.sin(a) * wr - Math.cos(a) * 0.015]], 1);
    }
    // centre: brass quatrefoil on dark disc
    const q = foilPts(0, 0, r * 0.07, r * 0.065, 4, 32);
    const qa = new Acc(256);
    extrude(qa, q, null, 0.006, 0);
    Br.stamp(qa, M(0, 0.006, 0, 0, 1, 1, 1, -PI / 2));
    return part;
  });
}

/** Ledger stone: dark slab (w × l, along z) with a brass border, cross-bars and a quatrefoil, top ~1 cm above y = 0. */
export function ledgerStone({ w = 0.95, l = 2.0, dark = 'stone_ashlar_dark', brass = 'metal_brass' }) {
  const key = 'ledger:' + [w, l, dark, brass].join(',');
  return cached(key, () => {
    const part = new Part();
    const D = part.acc(fine(dark)), Br = part.acc(fine(brass));
    D.box(-w / 2, -0.02, -l / 2, w / 2, 0.006, l / 2, 1);
    const b = 0.03, y1 = 0.01, i = 0.08;
    Br.box(-w / 2 + i, 0, -l / 2 + i, w / 2 - i, y1, -l / 2 + i + b, 1);
    Br.box(-w / 2 + i, 0, l / 2 - i - b, w / 2 - i, y1, l / 2 - i, 1);
    Br.box(-w / 2 + i, 0, -l / 2 + i, -w / 2 + i + b, y1, l / 2 - i, 1);
    Br.box(w / 2 - i - b, 0, -l / 2 + i, w / 2 - i, y1, l / 2 - i, 1);
    Br.box(-0.015, 0, -l * 0.32, 0.015, y1, l * 0.18, 1);
    Br.box(-w * 0.22, 0, -l * 0.2, w * 0.22, y1, -l * 0.2 + 0.03, 1);
    const qa = new Acc(256);
    extrude(qa, foilPts(0, 0, 0.09, 0.08, 4, 28), null, 0.008, 0);
    Br.stamp(qa, M(0, 0.0, l * 0.3, 0, 1, 1, 1, -PI / 2));
    return part;
  });
}

/** Wall plaque / memorial tablet (wall face z = 0, +z out), centred on x, bottom at y = 0. */
export function wallPlaque({ w = 0.9, h = 1.15, mat = 'stone_trim', slab = 'stone_ashlar_dark', boss = 'metal_brass' }) {
  const key = 'plaque:' + [w, h, mat, slab, boss].join(',');
  return cached(key, () => {
    const part = new Part();
    const T = part.acc(fine(mat)), S = part.acc(fine(slab)), B = part.acc(fine(boss));
    const hw = w / 2;
    S.box(-hw + 0.08, 0.1, 0, hw - 0.08, h - 0.05, 0.05);
    T.box(-hw, 0, 0, hw, 0.1, 0.1); T.box(-hw, h - 0.06, 0, hw, h + 0.02, 0.1);
    T.box(-hw, 0.1, 0, -hw + 0.08, h - 0.06, 0.09); T.box(hw - 0.08, 0.1, 0, hw, h - 0.06, 0.09);
    // pointed head with a trefoil
    T.hexa([[-hw - 0.04, h + 0.02, 0], [hw + 0.04, h + 0.02, 0], [hw + 0.04, h + 0.02, 0.12], [-hw - 0.04, h + 0.02, 0.12],
      [0, h + 0.02 + w * 0.45, 0], [0, h + 0.02 + w * 0.45, 0], [0, h + 0.02 + w * 0.45, 0.12], [0, h + 0.02 + w * 0.45, 0.12]]);
    // corbel under
    T.hexa([[-hw * 0.5, -0.28, 0], [hw * 0.5, -0.28, 0], [hw * 0.5, -0.28, 0.04], [-hw * 0.5, -0.28, 0.04],
      [-hw * 0.8, 0, 0], [hw * 0.8, 0, 0], [hw * 0.8, 0, 0.12], [-hw * 0.8, 0, 0.12]]);
    // incised lines (raised fillets) + brass boss
    for (let k = 0; k < 4; k++) T.box(-hw + 0.18, 0.3 + k * 0.16, 0.05, hw - 0.18, 0.3 + k * 0.16 + 0.025, 0.06);
    const bossAcc = new Acc(64);
    bossAcc.lathe([[0, 0], [0.07, 0], [0.09, 0.02], [0.06, 0.05], [0, 0.06]], 8, { flat: false });
    B.stamp(bossAcc, M(0, h - 0.22, 0.05, 0, 1, 1, 1, PI / 2));
    return part;
  });
}

/**
 * Tomb chest under a wall arch (arcosolium): chest along local x (len),
 * back against the wall at z = 0; quatrefoil roundels on the front panel,
 * moulded plinth and chamfered lid with a carved staff-and-book.
 */
export function tombChest({ len = 2.2, w = 0.95, h = 0.92, mat = 'stone_trim', dark = 'stone_ashlar_dark', brass = 'metal_brass' }) {
  const key = 'tomb:' + [len, w, h, mat, dark, brass].join(',');
  return cached(key, () => {
    const part = new Part();
    const T = part.acc(mat), F = part.acc(fine(mat)), D = part.acc(fine(dark)), Br = part.acc(fine(brass));
    const hl = len / 2;
    T.box(-hl - 0.06, 0, 0, hl + 0.06, 0.16, w + 0.06);
    T.box(-hl, 0.16, 0, hl, h - 0.14, w);
    // lid: chamfered slab
    T.hexa([[-hl - 0.07, h - 0.14, 0], [hl + 0.07, h - 0.14, 0], [hl + 0.07, h - 0.14, w + 0.07], [-hl - 0.07, h - 0.14, w + 0.07],
      [-hl, h, 0], [hl, h, 0], [hl, h, w], [-hl, h, w]]);
    // front: panels with quatrefoil roundels
    const n = Math.max(2, Math.round(len / 0.62));
    const pw = len / n;
    for (let i = 0; i < n; i++) {
      const xc = -hl + pw * (i + 0.5), yc = 0.16 + (h - 0.3) / 2, rr = Math.min(pw, h - 0.3) * 0.38;
      D.box(xc - pw / 2 + 0.06, 0.22, w, xc + pw / 2 - 0.06, h - 0.2, w + 0.01);
      extrude(F, circlePts(xc, yc, rr, 28), [foilPts(xc, yc, rr * 0.42, rr * 0.4, 4, 32)], 0.05, w + 0.005);
      F.box(xc + pw / 2 - 0.04, 0.18, w, xc + pw / 2 + 0.04, h - 0.16, w + 0.05);
    }
    // lid carving: staff + open book in brass
    Br.box(-hl * 0.7, h, w / 2 - 0.02, hl * 0.55, h + 0.03, w / 2 + 0.02);
    Br.box(hl * 0.45, h, w / 2 - 0.09, hl * 0.62, h + 0.03, w / 2 + 0.09);
    Br.hexa([[hl * 0.58, h, w / 2 - 0.22], [hl * 0.82, h, w / 2 - 0.22], [hl * 0.82, h, w / 2 + 0.22], [hl * 0.58, h, w / 2 + 0.22],
      [hl * 0.58, h + 0.04, w / 2 - 0.22], [hl * 0.82, h + 0.06, w / 2 - 0.22], [hl * 0.82, h + 0.06, w / 2 + 0.22], [hl * 0.58, h + 0.04, w / 2 + 0.22]]);
    return part;
  });
}

/** The collegium's emblem: a three-flame lantern in a quatrefoil frame (wall face z = 0, +z out, centred at y = 0). */
export function lanternEmblem({ s = 1.0, frame = 'stone_trim', gilt = 'metal_gold_leaf', dark = 'stone_ashlar_dark' }) {
  const key = 'emblem:' + [s, frame, gilt, dark].join(',');
  return cached(key, () => {
    const part = new Part();
    const F = part.acc(fine(frame)), G = part.acc(fine(gilt)), D = part.acc(fine(dark));
    const R = 1.0 * s;
    const outer = foilPts(0, 0, R * 0.5, R * 0.52, 4, 72, PI / 4);
    const inner = foilPts(0, 0, R * 0.42, R * 0.46, 4, 72, PI / 4);
    extrude(F, outer, [inner], 0.16, 0);
    const da = new Acc(256);
    extrude(da, inner, null, 0.04, 0);
    D.stamp(da, null);
    // lantern body (hexagonal), cap, ring, base — lathe around a vertical axis, half sunk in the panel
    const g = new Acc(512);
    g.lathe([[0, -0.5 * s], [0.16 * s, -0.5 * s], [0.2 * s, -0.42 * s], [0.12 * s, -0.36 * s], [0.24 * s, -0.3 * s], [0.24 * s, 0.12 * s], [0.3 * s, 0.16 * s], [0.06 * s, 0.38 * s], [0.08 * s, 0.44 * s], [0, 0.46 * s]], 6, { flat: true });
    G.stamp(g, M(0, 0, 0.04, 0, 1, 1, 0.35));
    G.lathe([[0.085 * s, 0.5 * s], [0.11 * s, 0.53 * s], [0.085 * s, 0.56 * s], [0.06 * s, 0.53 * s], [0.085 * s, 0.5 * s]], 10, { flat: false, cz: 0.08 });
    // three flames (gilt tongues) inside the cage
    for (const [x, hgt] of [[-0.1, 0.26], [0, 0.34], [0.1, 0.26]]) {
      const fl = new Acc(64);
      fl.lathe([[0, -0.2 * s], [0.05 * s, -0.14 * s], [0.035 * s, (-0.2 + hgt * 0.6) * s], [0, (-0.2 + hgt) * s]], 5, { flat: true });
      G.stamp(fl, M(x * s, 0, 0.13, 0, 1, 1, 0.5));
    }
    return part;
  });
}

/** Box machicolation (bretèche) on a wall face (z = 0, +z out), centred on x, sill at y = 0. */
export function breteche({ w = 3.2, h = 2.2, d = 1.1, mat = 'stone_ashlar', trim = 'stone_trim', dark = 'stone_ashlar_dark' }) {
  const key = 'bret:' + [w, h, d, mat, trim, dark].join(',');
  return cached(key, () => {
    const part = new Part();
    const A = part.acc(mat), T = part.acc(trim), F = part.acc(fine(trim)), D = part.acc(fine(dark));
    const hw = w / 2;
    A.box(-hw, 0, 0, hw, h, d);
    // corbels (three-stepped) under the box
    const nC = Math.max(3, Math.round(w / 0.7));
    for (let i = 0; i < nC; i++) {
      const x = -hw + 0.18 + (i * (w - 0.36)) / (nC - 1);
      T.hexa([[x - 0.15, -1.1, 0], [x + 0.15, -1.1, 0], [x + 0.15, -1.1, 0.12], [x - 0.15, -1.1, 0.12],
        [x - 0.15, 0, 0], [x + 0.15, 0, 0], [x + 0.15, 0, d], [x - 0.15, 0, d]]);
    }
    // murder slots between corbels
    for (let i = 0; i + 1 < nC; i++) {
      const x = -hw + 0.18 + ((i + 0.5) * (w - 0.36)) / (nC - 1);
      D.box(x - 0.12, -0.02, 0.25, x + 0.12, 0.005, d - 0.12);
    }
    // two loops on the front, coping + little merlons
    for (const x of [-hw * 0.5, hw * 0.5]) {
      D.box(x - 0.06, 0.45, d, x + 0.06, 1.55, d + 0.02);
      F.box(x - 0.18, 0.35, d, x + 0.18, 0.45, d + 0.08); F.box(x - 0.18, 1.55, d, x + 0.18, 1.65, d + 0.08);
    }
    T.box(-hw - 0.08, h, -0.05, hw + 0.08, h + 0.14, d + 0.1);
    for (let x = -hw + 0.3; x <= hw - 0.3 + 1e-6; x += (w - 0.6) / 3) T.box(x - 0.25, h + 0.14, d - 0.35, x + 0.25, h + 0.75, d + 0.05);
    F.box(-hw - 0.06, -0.1, d - 0.02, hw + 0.06, 0.04, d + 0.08);
    return part;
  });
}

export { archPts };
