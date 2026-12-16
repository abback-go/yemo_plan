// OWNER: props. Library furniture: book stacks, reading desks (aisle / long
// refectory / slanted scribe), lecterns (and the grand lectern), gothic
// chairs, book piles, scroll racks, the celestial globe.
//
// Axis conventions (ARCHITECTURE §3.world propAnchors): local +z = front
// (into the room). Double-sided pieces (bookshelf_tall {double}, the long
// nave tables {long}) run their LONG axis along local z — world authors them
// as free-standing runs that project from the wall along the anchor's +z.
import { TAU, lerp, clamp } from '../lib/kit.js';
import { fillRow } from '../lib/books.js';
import { mat, runX, ringMould, PROF, turned, finial, pinnacle, pointedArch, openBook, inkwell, quill, sheet, hourglass, lens, candle } from './common.js';

const PI = Math.PI;
const WD = 'wood_dark', WO = 'wood_oak_carved', BR = 'metal_brass', IR = 'metal_iron', GL = 'metal_gold_leaf';

/** Valance board with a pointed-arch underside spanning a bay (local XY, front at z). */
function valance(k, m, x0, x1, y0, y1, z0, z1, rng) {
  const s = x1 - x0, rise = Math.min(y1 - y0 - 0.035, s * 0.42);
  const arch = pointedArch(s, rise, 7, x0).map(([x, y]) => [x, y0 + y]);
  const outline = [...arch, [x1, y1], [x0, y1]];
  k.prism(m, outline, z0, z1, { noBack: true });
  // roll moulding following the arch intrados
  const roll = arch.map(([x, y]) => [x, y - 0.004, z1 + 0.004]);
  k.tube(m, roll, 0.009, { seg: 3 });
  // carved trefoil boss in each spandrel
  for (const sx of [x0 + s * 0.13, x1 - s * 0.13]) k.ell(m, sx, y1 - (y1 - y0) * 0.32, z1, 0.022, 0.022, 0.012, 5, 3);
}

/** Raised & fielded end panel with a pointed head on an end face at +z of the frame (local XY). */
function raisedPanel(k, m, x0, x1, y0, y1, z) {
  const w = x1 - x0;
  k.box(m, x0, y0, z, x1, y1, z + 0.012, { skip: 'nz' });
  const ys = y1 - w * 0.55;
  const arch = pointedArch(w - 0.06, w * 0.45, 6, x0 + 0.03).map(([x, y]) => [x, ys + y]);
  const outline = [[x0 + 0.03, y0 + 0.03], [x1 - 0.03, y0 + 0.03], ...arch.reverse()];
  k.prism(m, outline.reverse(), z + 0.012, z + 0.024, { noBack: true });
}

// =============================================================== shelves
export function bookshelf(k, p, rng, env, low = false) {
  const L = p.length || (low ? 3.0 : 2.6), H = p.height || (low ? 1.1 : 3.0), dbl = !!p.double && !low;
  const D = dbl ? 0.8 : (p.depth || (low ? 0.5 : 0.48));
  if (dbl) k.pushT(0, 0, 0, PI / 2);
  // single shelves: back against the wall if the placer found one
  const back = !dbl && env.wallBack != null ? clamp(env.wallBack + D / 2 + 0.01, -0.6, 0.25) : 0;
  if (back) k.pushT(0, 0, back);
  const W = L, x0 = -W / 2, x1 = W / 2, zb = -D / 2, zf = D / 2;
  const plH = low ? 0.11 : 0.13, sideT = 0.065, crownH = low ? 0.06 : 0.3;
  const bodyTop = H - crownH;
  const faceD = dbl ? D / 2 : D;
  const faces = dbl ? [0, PI] : [0];
  // ---------------------------------------------------------- carcass
  k.box(WD, x0 + 0.02, 0, zb + 0.02, x1 - 0.02, plH, zf - 0.02, { skip: 'ny' });
  for (const s of [-1, 1]) {
    const xc = s * (W / 2 - sideT / 2);
    k.bbox(WD, xc - sideT / 2, plH - 0.002, zb, xc + sideT / 2, bodyTop, zf, 0.009);
    // carved end face (detail: drawn, not in shadow passes)
    k.nc = true;
    k.pushT(s * W / 2, 0, 0, s * PI / 2);
    const z0e = 0;
    if (!low) {
      const ph = bodyTop - plH;
      raisedPanel(k, WD, -D / 2 + 0.07, D / 2 - 0.07, plH + 0.08, plH + ph * 0.3, z0e);
      raisedPanel(k, WD, -D / 2 + 0.07, D / 2 - 0.07, plH + ph * 0.36, bodyTop - 0.08, z0e);
      // brass shelf-mark plate
      k.cbbox(BR, 0, plH + ph * 0.33, z0e + 0.012, 0.12, 0.05, 0.006, 0.002);
    } else {
      raisedPanel(k, WD, -D / 2 + 0.06, D / 2 - 0.06, plH + 0.06, bodyTop - 0.06, z0e);
    }
    k.pop();
    k.nc = false;
  }
  k.detail(() => ringMould(k, WD, PROF.plinth(1), x0 + 0.02, x1 - 0.02, zb + (dbl ? 0.02 : 0.02), zf - 0.02, dbl ? 'fblr' : 'flr'));
  if (dbl) k.box(WD, x0 + sideT, plH, -0.012, x1 - sideT, bodyTop, 0.012, { skip: 'ny py' });
  else k.box(WD, x0 + sideT, plH, zb, x1 - sideT, bodyTop, zb + 0.018, { skip: 'ny' });
  // bays
  const inner = W - 2 * sideT;
  const nb = Math.max(1, Math.round(inner / (low ? 0.9 : 0.95)));
  const bw = inner / nb;
  const divT = 0.035;
  const divX = [];
  for (let i = 1; i < nb; i++) {
    const x = x0 + sideT + i * bw;
    divX.push(x);
    // inner dividers and boards sit inside the case silhouette: drawn, not cast
    k.detail(() => k.box(WD, x - divT / 2, plH, zb + (dbl ? 0 : 0.018), x + divT / 2, bodyTop, zf - 0.008, { skip: 'ny py' }));
  }
  // shelves
  const valH = low ? 0 : 0.24;
  const usable = bodyTop - valH - plH;
  const ns = low ? 2 : Math.max(3, Math.round(usable / 0.4));
  const sp = usable / ns;
  const boards = [];
  for (let j = 0; j <= ns; j++) boards.push(plH + j * sp);
  if (low) boards[ns] = bodyTop - 0.03;
  k.detail(() => { for (const y of boards) k.box(WD, x0 + sideT, y - 0.022, zb + (dbl ? 0 : 0.018), x1 - sideT, y, zf - 0.03, { skip: 'ny' }); });
  // ---------------------------------------------------------- per face
  for (const rf of faces) {
    k.pushT(0, 0, 0, rf);
    k.nc = true;   // lips, pilasters, valances, frieze, dentils: detail
    // shelf lips
    for (const y of boards.slice(0, low ? ns : ns + 1)) k.box(WD, x0 + sideT, y - 0.026, zf - 0.03, x1 - sideT, y + 0.012, zf - 0.004, { skip: 'nz' });
    // pilasters at the bay divisions and ends
    for (const x of [x0 + sideT / 2, ...divX, x1 - sideT / 2]) {
      const pw = x === x0 + sideT / 2 || x === x1 - sideT / 2 ? 0.075 : 0.06;
      k.box(WO, x - pw / 2, plH, zf - 0.004, x + pw / 2, bodyTop - (low ? 0 : 0.02), zf + 0.018, { skip: 'nz' });
      k.box(WO, x - pw / 2 - 0.008, plH, zf - 0.004, x + pw / 2 + 0.008, plH + 0.09, zf + 0.026, { skip: 'nz ny' });
      if (!low) {
        k.box(WO, x - pw / 2 - 0.01, bodyTop - valH - 0.06, zf - 0.004, x + pw / 2 + 0.01, bodyTop - valH, zf + 0.03, { skip: 'nz' });
        // shallow flutes
        for (const fx of [-pw * 0.22, 0, pw * 0.22]) k.box(WD, x + fx - 0.004, plH + 0.14, zf + 0.018, x + fx + 0.004, bodyTop - valH - 0.1, zf + 0.0195, { skip: 'nz' });
      }
    }
    // valance arches over each bay
    if (!low) {
      for (let i = 0; i < nb; i++) {
        const bx0 = x0 + sideT + i * bw + (i > 0 ? divT / 2 : 0), bx1 = x0 + sideT + (i + 1) * bw - (i < nb - 1 ? divT / 2 : 0);
        valance(k, WO, bx0, bx1, bodyTop - valH, bodyTop, zf - 0.03, zf - 0.008, rng);
      }
      // frieze + dentils + cornice
      k.box(WD, x0, bodyTop, zf - 0.03, x1, bodyTop + 0.13, zf, { skip: 'ny nz' });
      const nd = Math.floor(W / 0.085);
      for (let i = 0; i < nd; i++) {
        const x = x0 + 0.03 + (i + 0.5) * ((W - 0.06) / nd);
        k.box(WO, x - 0.018, bodyTop + 0.1, zf, x + 0.018, bodyTop + 0.13, zf + 0.026, { skip: 'nz py' });
      }
    } else {
      // low case: thick moulded top
    }
    k.nc = false;
    // books
    const zFront = zf - 0.034;
    for (let i = 0; i < nb; i++) {
      const bx0 = x0 + sideT + i * bw + (i > 0 ? divT / 2 : 0) + 0.006, bx1 = x0 + sideT + (i + 1) * bw - (i < nb - 1 ? divT / 2 : 0) - 0.006;
      for (let j = 0; j < ns; j++) {
        const y = boards[j], top = boards[j + 1] - 0.022;
        if (top - y < 0.15) continue;
        fillRow(k, rng, bx0, bx1, y, zFront, top - y - 0.012, faceD - 0.07, { fill: p.fill ?? (low ? 0.86 : 0.9) });
      }
    }
    k.nc = true;
    // rolling ladder + brass rail (tall single or double, some)
    if (!low && rng.chance(dbl ? 0.35 : 0.5) && H > 2.6) {
      const ry = bodyTop - valH - 0.05;
      k.tube(BR, [[x0 + 0.05, ry, zf + 0.09], [x1 - 0.05, ry, zf + 0.09]], 0.012, { seg: 8 });
      for (const x of [x0 + 0.05, ...divX, x1 - 0.05]) k.tube(BR, [[x, ry, zf + 0.0], [x, ry, zf + 0.09]], 0.008, { seg: 5 });
      const lx = lerp(x0 + 0.4, x1 - 0.4, rng.next()), lean = 0.2, lh = ry + 0.04;
      const foot = zf + 0.09 + Math.tan(lean) * lh;
      for (const sx of [-0.2, 0.2]) {
        k.pushT(lx + sx, 0, foot, 0, -lean);
        k.cbbox(WD, 0, lh / Math.cos(lean) / 2, 0, 0.045, lh / Math.cos(lean), 0.028, 0.006);
        k.pop();
      }
      k.pushT(lx, 0, foot, 0, -lean);
      for (let y = 0.3; y < lh / Math.cos(lean) - 0.1; y += 0.3) k.tube(WD, [[-0.2, y, 0], [0.2, y, 0]], 0.014, { seg: 6 });
      k.tube(BR, [[-0.2, lh / Math.cos(lean) - 0.02, -0.03], [-0.2, lh / Math.cos(lean) + 0.04, -0.1]], 0.01, { seg: 5 });
      k.tube(BR, [[0.2, lh / Math.cos(lean) - 0.02, -0.03], [0.2, lh / Math.cos(lean) + 0.04, -0.1]], 0.01, { seg: 5 });
      k.pop();
    }
    k.nc = false;
    k.pop();
  }
  // ---------------------------------------------------------- crown
  if (!low) {
    k.nc = true;
    ringMould(k, WD, PROF.cornice(1.25), x0, x1, zb + (dbl ? 0.0 : 0.0), zf, dbl ? 'fblr' : 'flr');
    k.pushT(0, bodyTop + 0.13, 0);
    ringMould(k, WD, PROF.cornice(1.25), x0, x1, zb + (dbl ? 0 : 0.0), zf, dbl ? 'fblr' : 'flr');
    k.pop();
    k.nc = false;
    k.box(WD, x0, bodyTop + 0.13 + 0.135, zb, x1, bodyTop + 0.14 + 0.13, zf, { skip: 'ny' });
    k.nc = true;
    // cresting: pinnacles over the pilasters, small finials between
    const zc = dbl ? 0 : zf - 0.06;
    const top = bodyTop + 0.275;
    for (const x of [x0 + 0.04, ...divX, x1 - 0.04]) pinnacle(k, WO, x, top, zc, 0.075, 0.34);
    for (let i = 0; i < nb; i++) {
      const xm = x0 + sideT + (i + 0.5) * bw;
      finial(k, WO, xm, top, zc, 1.1, 6);
      // pierced gable over the bay centre
      const ga = [[xm - bw * 0.32, top], [xm + bw * 0.32, top], [xm, top + 0.2]];
      k.pushT(0, 0, zc);
      k.prism(WO, ga, -0.012, 0.012);
      k.pop();
    }
    k.nc = false;
  } else {
    // thick top with thumbnail edge
    k.box(WD, x0 - 0.02, bodyTop, zb, x1 + 0.02, bodyTop + 0.045, zf + 0.025, { skip: 'ny' });
    k.pushT(0, bodyTop, 0);
    k.detail(() => ringMould(k, WD, PROF.edge(0.045), x0 - 0.02, x1 + 0.02, zb, zf + 0.025, 'flr'));
    k.pop();
    // clutter on the top: a book stack and maybe an open book
    const ty = bodyTop + 0.045;
    const n = rng.int(1, 3);
    for (let i = 0; i < n; i++) {
      const sx = lerp(x0 + 0.35, x1 - 0.35, (i + rng.next() * 0.6) / n);
      if (rng.chance(0.35)) openBook(k, sx, ty, rng.float(-0.05, 0.08), rng.float(-0.3, 0.3), 0.36, 0.25, 0.03, rng);
      else stackBooks(k, rng, sx, ty, rng.float(-0.05, 0.08), rng.int(2, 5));
    }
  }
  // collider (whole case)
  k.col(x0, 0, dbl ? zb : zb, x1, H, zf + 0.02, 'wood', H > 1.5 ? 'high' : 'low');
  if (back) k.pop();
  if (dbl) k.pop();
}

/** A stack of lying books (instanced), returns top height. */
export function stackBooks(k, rng, x, y, z, n, o = {}) {
  let yy = y;
  let ry = rng.float(0, TAU);
  const big = o.big ?? rng.float(0.26, 0.36);
  for (let i = 0; i < n; i++) {
    const t = rng.float(0.025, 0.07), h = big * rng.float(0.72, 1.0) * (1 - i * 0.04), d = h * rng.float(0.66, 0.8);
    ry += rng.float(-0.35, 0.35);
    // lying book centred near (x, z): unit book origin = spine bottom centre
    const c = Math.cos(ry), s = Math.sin(ry);
    // centre offset: depth along local x -> rotated
    const ox = -d / 2, oz = h / 2;
    const px = x + ox * c + oz * s, pz = z - ox * s + oz * c;
    k.book(px, yy + t / 2, pz, ry, -PI / 2, 0, d, h, t, [rng.int(0, 8), rng.float(0.6, 1.05)]);
    yy += t;
  }
  return yy;
}

// ================================================================ desks
function freeAt(env, x, z, r) {
  for (const [kx, kz, kr] of env.keepOut || []) if (Math.hypot(x - kx, z - kz) < r + kr) return false;
  return true;
}

function deskClutter(k, rng, env, xs, zs, y, seats = null) {
  // seats: [[x, z, ry]] reading positions (book faces the reader)
  const spots = seats || [[lerp(xs[0], xs[1], rng.float(0.3, 0.7)), lerp(zs[0], zs[1], 0.62), 0]];
  for (const [sx, sz, sry] of spots) {
    if (!freeAt(env, sx, sz, 0.22)) continue;
    const r = rng.next();
    if (r < 0.6) openBook(k, sx, y, sz, sry + rng.float(-0.18, 0.18), rng.float(0.34, 0.44), rng.float(0.22, 0.28), rng.float(0.02, 0.05), rng, { lean: rng.float(0.3, 0.7) });
    else if (r < 0.85) sheet(k, sx, y, sz, sry + rng.float(-0.4, 0.4), 0.21, 0.29, rng);
  }
  // book stacks, papers, ink, oddments
  const tries = 6 + rng.int(0, 4);
  let placed = 0;
  for (let i = 0; i < tries && placed < 5; i++) {
    const x = lerp(xs[0] + 0.12, xs[1] - 0.12, rng.next()), z = lerp(zs[0] + 0.1, zs[1] - 0.1, rng.next());
    if (!freeAt(env, x, z, 0.16)) continue;
    if (seats && seats.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 0.3)) continue;
    const r = rng.next();
    if (r < 0.34) stackBooks(k, rng, x, y, z, rng.int(2, 6));
    else if (r < 0.55) sheet(k, x, y, z, rng.float(0, TAU), 0.21, 0.29, rng);
    else if (r < 0.75) inkwell(k, x, y, z, rng);
    else if (r < 0.85) hourglass(k, x, y, z, rng.float(0.9, 1.1));
    else if (r < 0.93) lens(k, x, y, z, rng.float(0, TAU));
    else { const h = rng.float(0.04, 0.09); candle(k, x, y, z, h, 0.02, rng, { flame: false }); }
    (env.keepOut = env.keepOut || []).push([x, z, 0.14]);
    placed++;
  }
}

export function readingDesk(k, p, rng, env) {
  if (p.long) return longTable(k, p, rng, env);
  if (p.slanted) return scribeDesk(k, p, rng, env);
  const L = p.length || 1.8, D = p.width || 0.85, H = 0.82, T = 0.055;
  // top
  k.bbox(WO, -L / 2, H - T, -D / 2, L / 2, H, D / 2, 0.014);
  k.detail(() => k.box(WO, -L / 2 + 0.03, H - T - 0.012, -D / 2 + 0.03, L / 2 - 0.03, H - T, D / 2 - 0.03, { skip: 'py' }));
  // apron with blind arcade on the front and back
  const ax = L / 2 - 0.08, az = D / 2 - 0.08, aH = 0.13, ay = H - T - 0.012 - aH;
  k.box(WD, -ax, ay, -az, ax, ay + aH, az, { skip: 'py ny' });
  k.nc = true;
  for (const rf of [0, PI]) {
    k.pushT(0, 0, 0, rf);
    const n = Math.max(3, Math.round((2 * ax) / 0.22));
    for (let i = 0; i < n; i++) {
      const xa = -ax + 0.03 + (i * (2 * ax - 0.06)) / n, xb = xa + (2 * ax - 0.06) / n;
      const arch = pointedArch(xb - xa - 0.02, aH * 0.55, 5, xa + 0.01).map(([x, y]) => [x, ay + 0.02 + y]);
      k.prism(WO, [[xa + 0.01, ay + 0.02], ...arch.slice(1, -1), [xb - 0.01, ay + 0.02]].reverse().reverse(), az, az + 0.008, { noBack: true });
    }
    k.pop();
  }
  // drawers on the front (+z)
  const nd = L > 1.5 ? 2 : 1;
  for (let i = 0; i < nd; i++) {
    const cx = nd === 1 ? 0 : (i ? 1 : -1) * L * 0.22;
    k.cbbox(WD, cx, ay + aH / 2, az + 0.012, Math.min(0.5, L * 0.32), aH * 0.72, 0.016, 0.004);
    k.pushT(cx, ay + aH / 2, az + 0.03, 0, PI / 2);
    k.torus(BR, 0.022, 0.004, 10, 4);
    k.pop();
    k.cbbox(BR, cx, ay + aH / 2 + 0.024, az + 0.022, 0.03, 0.02, 0.006, 0.002);
  }
  k.nc = false;
  // legs (turned) + stretchers
  const lx = L / 2 - 0.1, lz = D / 2 - 0.09;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    k.cbbox(WD, sx * lx, ay + aH / 2, sz * lz, 0.07, aH, 0.07, 0.008);
    turned(k, WD, sx * lx, 0, sz * lz, ay, 0.042, 0, 10);
  }
  k.detail(() => {
    for (const sx of [-1, 1]) k.cbbox(WD, sx * lx, 0.13, 0, 0.045, 0.05, 2 * lz, 0.006);
    k.cbbox(WD, 0, 0.13, 0, 2 * lx, 0.05, 0.045, 0.006);
  });
  deskClutter(k, rng, env, [-L / 2 + 0.05, L / 2 - 0.05], [-D / 2 + 0.05, D / 2 - 0.05], H);
  k.col(-L / 2, 0, -D / 2, L / 2, H, D / 2, 'wood', 'low');
}

function longTable(k, p, rng, env) {
  const L = p.length || 4.0, W = p.width || 1.1, H = 0.82, T = 0.08;
  // long axis along local z
  k.bbox(WO, -W / 2, H - T, -L / 2, W / 2, H, L / 2, 0.016);
  k.pushT(0, H - T, 0);
  k.detail(() => ringMould(k, WO, [[0, -0.03], [0.012, -0.02], [0.016, 0], [0, 0]], -W / 2 + 0.02, W / 2 - 0.02, -L / 2 + 0.02, L / 2 - 0.02));
  k.pop();
  // carved trestles
  const tz = [-L / 2 + 0.38, 0, L / 2 - 0.38];
  const tw = W - 0.24;
  for (const z of tz) {
    const half = tw / 2;
    const outline = [[-half - 0.05, 0.12], [-half * 0.42, 0.2], [-half * 0.3, 0.52], [-half * 0.55, H - T - 0.1], [-half - 0.02, H - T - 0.04], [-half - 0.02, H - T],
      [half + 0.02, H - T], [half + 0.02, H - T - 0.04], [half * 0.55, H - T - 0.1], [half * 0.3, 0.52], [half * 0.42, 0.2], [half + 0.05, 0.12]];
    // pointed-arch piercing through the trestle
    const arch = pointedArch(half * 0.42, 0.16, 5, -half * 0.21).map(([x, y]) => [x, 0.42 + y]);
    const hole = [[-half * 0.21, 0.3], [half * 0.21, 0.3], ...arch.slice().reverse()];
    k.pushT(0, 0, z, PI / 2);
    k.prism(WD, outline, -0.035, 0.035, { holes: [hole] });
    k.pop();
    // foot runner
    k.cbbox(WD, 0, 0.06, z, tw + 0.16, 0.12, 0.11, 0.02);
  }
  // central stretcher with pegged tenons
  k.cbbox(WD, 0, 0.36, 0, 0.09, 0.11, L - 0.6, 0.01);
  k.detail(() => { for (const z of [tz[0], tz[2]]) k.cbbox(WD, 0, 0.36, z + Math.sign(z) * -0.07, 0.03, 0.06, 0.06, 0.004); });
  // seats: chairs sit at x = ±0.95, z = ±1.2 (world layout) -> books at x = ±0.3
  const seats = [];
  for (const sz of [-1.2, 1.2]) for (const sx of [-1, 1]) seats.push([sx * 0.3, sz, sx > 0 ? PI / 2 : -PI / 2]);
  deskClutter(k, rng, env, [-W / 2 + 0.05, W / 2 - 0.05], [-L / 2 + 0.05, L / 2 - 0.05], H, seats);
  k.col(-W / 2, 0, -L / 2, W / 2, H, L / 2, 'wood', 'low');
}

function scribeDesk(k, p, rng, env) {
  const L = p.length || 1.6, D = 0.7, hb = 0.86, hf = 0.72, zs = -0.08;
  // legs (chamfered square) + stretchers
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const h = sz < 0 ? hb : hf;
    k.cbbox(WD, sx * (L / 2 - 0.06), h / 2 - 0.02, sz * (D / 2 - 0.06), 0.06, h - 0.04, 0.06, 0.008);
  }
  for (const sx of [-1, 1]) k.cbbox(WD, sx * (L / 2 - 0.06), 0.14, 0, 0.04, 0.05, D - 0.12, 0.006);
  k.cbbox(WD, 0, 0.14, -D / 2 + 0.06, L - 0.12, 0.05, 0.04, 0.006);
  // side cheeks under the slope
  for (const sx of [-1, 1]) {
    k.pushT(sx * (L / 2 - 0.03), 0, 0, PI / 2);
    k.prism(WD, [[D / 2 - 0.03, hf - 0.16], [-D / 2 + 0.03, hf - 0.16], [-D / 2 + 0.03, hb - 0.04], [-zs, hb - 0.04], [D / 2 - 0.03, hf - 0.04]], -0.012, 0.012);
    k.pop();
  }
  // flat back strip (candles stand here)
  k.bbox(WO, -L / 2, hb - 0.035, -D / 2, L / 2, hb, zs, 0.01);
  // a little pigeon-hole gallery along the back
  k.box(WD, -L / 2 + 0.02, hb, -D / 2, L / 2 - 0.02, hb + 0.18, -D / 2 + 0.02, { skip: 'ny' });
  for (let i = 0; i <= 5; i++) { const x = -L / 2 + 0.02 + (i * (L - 0.04)) / 5; k.box(WD, x - 0.008, hb, -D / 2 + 0.02, x + 0.008, hb + 0.18, -D / 2 + 0.11, { skip: 'ny' }); }
  k.box(WD, -L / 2 + 0.02, hb + 0.18, -D / 2, L / 2 - 0.02, hb + 0.195, -D / 2 + 0.12);
  for (let i = 0; i < 5; i++) {
    const x = -L / 2 + 0.02 + ((i + 0.5) * (L - 0.04)) / 5;
    if (rng.chance(0.6)) for (let j = 0; j < rng.int(1, 3); j++) k.tube('paper_parchment', [[x - 0.05 + j * 0.03, hb + 0.03 + j * 0.035, -D / 2 + 0.03], [x - 0.05 + j * 0.03, hb + 0.03 + j * 0.035, -D / 2 + 0.115]], 0.016, { seg: 7, caps: true, vScale: 0.1, uRep: 0.05 });
  }
  // sloped board
  const ang = Math.atan2(hb - hf, D / 2 - zs);
  const len = Math.hypot(hb - hf, D / 2 - zs);
  k.pushT(0, hb - 0.03, zs, 0, ang);
  k.bbox(WO, -L / 2, -0.03, 0, L / 2, 0, len, 0.008);
  k.cbbox(WO, 0, 0.012, len - 0.012, L - 0.06, 0.03, 0.022, 0.005);
  // parchment pinned to the slope + a ruler + quill
  sheet(k, rng.float(-0.15, 0.15), 0.001, len * 0.5, rng.float(-0.08, 0.08), 0.3, 0.38, rng, { curl: 0.004 });
  k.cbbox(WO, rng.float(-0.35, 0.35), 0.004, len * 0.48, 0.03, 0.006, 0.32, 0.002);
  quill(k, rng.float(0.2, 0.45), 0.004, len * 0.55, rng.float(-0.4, 0.4) + PI / 2, PI / 2 - 0.03, rng);
  k.pop();
  // pots on the back strip
  let x = -L / 2 + 0.12;
  while (x < L / 2 - 0.12) {
    if (freeAt(env, x, -0.22, 0.08)) {
      const r = rng.next();
      if (r < 0.4) inkwell(k, x, hb, -0.22 + rng.float(-0.04, 0.04), rng, { quill: rng.chance(0.4) });
      else if (r < 0.65) k.lathe(rng.chance(0.5) ? BR : 'glass_clear', [[0, hb], [0.022, hb], [0.026, hb + 0.03], [0.012, hb + 0.05], [0.014, hb + 0.06], [0, hb + 0.06]], { seg: 8, cx: x, cz: -0.22 });
    }
    x += rng.float(0.12, 0.22);
  }
  k.col(-L / 2, 0, -D / 2, L / 2, hb + 0.2, D / 2, 'wood', 'low');
}

// ============================================================== lectern
export function lectern(k, p, rng, env) {
  if (p.grand) return grandLectern(k, p, rng, env);
  // cross base with scrolled toes
  for (const a of [PI / 4, -PI / 4]) {
    k.pushT(0, 0, 0, a);
    k.cbbox(WD, 0, 0.045, 0, 0.62, 0.09, 0.08, 0.012);
    for (const s of [-1, 1]) k.lathe(WD, [[0, 0], [0.05, 0], [0.05, 0.02], [0.035, 0.05], [0, 0.06]], { seg: 8, cx: s * 0.3, cz: 0 });
    k.pop();
  }
  // column
  k.lathe(WD, [[0, 0.09], [0.08, 0.09], [0.08, 0.12], [0.055, 0.15], [0.045, 0.3], [0.07, 0.36], [0.045, 0.42], [0.04, 0.85], [0.065, 0.9], [0.06, 0.96], [0.075, 1.0], [0.075, 1.04], [0, 1.04]], { seg: 10, crease: 45 });
  // head + candle platform at y 1.25 (world places a candles prop at +1.25)
  k.cbbox(WD, 0, 1.08, 0.02, 0.14, 0.1, 0.16, 0.01);
  k.lathe(WD, [[0, 1.13], [0.05, 1.13], [0.04, 1.2], [0.11, 1.225], [0.115, 1.25], [0, 1.25]], { seg: 12, crease: 40 });
  // slanted reading board
  const tilt = 0.5;
  k.pushT(0, 1.2, 0.1, 0, tilt);
  k.bbox(WO, -0.3, -0.03, 0, 0.3, 0, 0.42, 0.006);
  k.cbbox(WO, 0, 0.012, 0.41, 0.58, 0.035, 0.025, 0.006);
  for (const s of [-1, 1]) k.cbbox(BR, s * 0.29, 0.002, 0.4, 0.035, 0.008, 0.035, 0.002);
  openBook(k, 0, 0.0, 0.2, 0, 0.5, 0.32, 0.05, rng, { lean: rng.float(0.35, 0.65) });
  k.pop();
  // bracket under the board
  k.pushT(0, 1.05, 0.12, 0, -0.6);
  k.cbbox(WD, 0, 0.0, 0.08, 0.06, 0.04, 0.2, 0.006);
  k.pop();
  k.col(-0.32, 0, -0.32, 0.32, 1.25, 0.5, 'wood', 'low');
}

function grandLectern(k, p, rng, env) {
  // octagonal stone base, two steps
  k.lathe('stone_trim', [[0, 0], [0.62, 0], [0.62, 0.12], [0.5, 0.12], [0.5, 0.22], [0.36, 0.22], [0.3, 0.26], [0, 0.26]], { seg: 8, facets: true, phase: PI / 8, crease: 30 });
  // brass column
  k.lathe(BR, [[0, 0.26], [0.2, 0.26], [0.2, 0.3], [0.13, 0.36], [0.09, 0.42], [0.07, 0.55], [0.12, 0.6], [0.07, 0.65], [0.06, 0.78], [0, 0.78]], { seg: 14, crease: 40 });
  // the lantern emblem: a cage with a gilt triple flame
  const ly = 0.78;
  k.lathe(BR, [[0, ly], [0.13, ly], [0.15, ly + 0.03], [0.12, ly + 0.05], [0, ly + 0.05]], { seg: 14 });
  k.lathe(BR, [[0, ly + 0.33], [0.12, ly + 0.33], [0.15, ly + 0.35], [0.1, ly + 0.4], [0.06, ly + 0.43], [0, ly + 0.44]], { seg: 14 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    k.tube(BR, [[Math.sin(a) * 0.125, ly + 0.05, Math.cos(a) * 0.125], [Math.sin(a) * 0.14, ly + 0.19, Math.cos(a) * 0.14], [Math.sin(a) * 0.12, ly + 0.33, Math.cos(a) * 0.12]], 0.008, { seg: 5 });
  }
  for (const [ox, h, s] of [[0, 0.24, 1], [-0.045, 0.16, 0.75], [0.045, 0.16, 0.75]]) {
    k.lathe(GL, [[0, ly + 0.06], [0.035 * s, ly + 0.08], [0.03 * s, ly + 0.06 + h * 0.6], [0, ly + 0.06 + h]], { seg: 8, cx: ox });
  }
  k.flame(0, ly + 0.07, 0, 'lantern', 0.05, 0.13, 0.8);
  // book board (oak, brass corners)
  const tilt = 0.42;
  k.lathe(BR, [[0, ly + 0.44], [0.08, ly + 0.44], [0.06, ly + 0.5], [0.0, ly + 0.5]], { seg: 10 });
  k.pushT(0, ly + 0.5, 0.0, 0, tilt);
  k.bbox(WO, -0.45, -0.04, -0.18, 0.45, 0, 0.42, 0.01);
  for (const [cx, cz] of [[-0.44, -0.17], [0.44, -0.17], [-0.44, 0.41], [0.44, 0.41]]) k.cbbox(BR, cx, -0.012, cz, 0.06, 0.05, 0.06, 0.006);
  k.cbbox(WO, 0, 0.016, 0.41, 0.88, 0.04, 0.03, 0.008);
  openBook(k, 0, 0.0, 0.12, 0, 0.74, 0.5, 0.12, rng, { lean: 0.45, ribbon: false });
  // two hanging ribbons over the front edge
  for (const rx of [-0.08, 0.12]) k.surf('fabric_velvet', 1, 5, (u, v) => [rx + (u - 0.5) * 0.02, 0.07 - v * 0.05 - (v > 0.45 ? (v - 0.45) * 0.4 : 0), 0.36 + Math.min(v, 0.45) * 0.14], { double: true, uvFn: (u, v) => [u * 0.03, v * 0.4] });
  k.pop();
  // candle arms either side
  for (const s of [-1, 1]) {
    const pts = [[s * 0.07, ly + 0.58, -0.05], [s * 0.3, ly + 0.62, -0.12], [s * 0.5, ly + 0.66, -0.12]];
    k.tube(BR, pts, 0.01, { seg: 6 });
    k.lathe(BR, [[0, ly + 0.64], [0.05, ly + 0.645], [0.045, ly + 0.66], [0.016, ly + 0.66], [0.016, ly + 0.69], [0, ly + 0.69]], { seg: 10, cx: s * 0.5, cz: -0.12 });
    candle(k, s * 0.5, ly + 0.69, -0.12, rng.float(0.12, 0.2), 0.022, rng);
  }
  k.col(-0.62, 0, -0.62, 0.62, 1.4, 0.62, 'stone', 'low');
}

// ================================================================ chair
export function chair(k, p, rng, env) {
  // optional orientation fix from the placer (face the desk) and a little disorder
  const sh = 0.46, sw = 0.5, sd = 0.46, arms = p.arms ?? rng.chance(0.25);
  k.pushT(rng.float(-0.03, 0.03), 0, env.pull ?? rng.float(-0.04, 0.08), (env.face ?? 0) + rng.float(-0.12, 0.12));
  // front legs, back legs/stiles (raked)
  for (const s of [-1, 1]) {
    k.cbbox(WD, s * (sw / 2 - 0.03), sh / 2, sd / 2 - 0.03, 0.045, sh, 0.045, 0.007);
    k.cbbox(WD, s * (sw / 2 - 0.03), sh / 2, -sd / 2 + 0.03, 0.045, sh, 0.045, 0.007);
  }
  // stretchers (detail)
  k.detail(() => {
    for (const s of [-1, 1]) k.cbbox(WD, s * (sw / 2 - 0.03), 0.12, 0, 0.026, 0.035, sd - 0.06, 0.004);
    k.cbbox(WD, 0, 0.16, sd / 2 - 0.03, sw - 0.06, 0.03, 0.026, 0.004);
    k.cbbox(WD, 0, 0.18, -sd / 2 + 0.03, sw - 0.06, 0.03, 0.026, 0.004);
  });
  // seat frame + cushion with brass nails
  k.bbox(WD, -sw / 2, sh - 0.04, -sd / 2, sw / 2, sh, sd / 2, 0.008);
  const cu = 'fabric_velvet';
  k.pushT(0, sh, 0.005);
  k.surf(cu, 6, 6, (u, v) => {
    const x = (u - 0.5) * (sw - 0.04), z = (0.5 - v) * (sd - 0.04);
    const dome = Math.sin(u * PI) * Math.sin(v * PI);
    return [x, 0.012 + 0.045 * Math.pow(dome, 0.6), z];
  }, { uvFn: (u, v) => [u * (sw / 0.6), v * (sd / 0.6)] });
  for (let i = 0; i < 7; i++) {
    const x = (i / 6 - 0.5) * (sw - 0.06);
    k.ell(BR, x, 0.012, sd / 2 - 0.018, 0.006, 0.006, 0.006, 4, 2);
  }
  k.pop();
  // back: raked assembly from the seat
  const bh = p.backHeight || rng.float(0.66, 0.8);
  k.pushT(0, sh - 0.04, -sd / 2 + 0.03, 0, -0.12);
  for (const s of [-1, 1]) {
    k.cbbox(WD, s * (sw / 2 - 0.03), bh / 2, 0, 0.045, bh, 0.045, 0.007);
    k.detail(() => finial(k, WO, s * (sw / 2 - 0.03), bh, 0, 0.8, 6));
  }
  // crest rail with a pointed gable
  const cw = sw - 0.06;
  k.pushT(0, 0, 0);
  k.prism(WO, [[-cw / 2, bh - 0.12], [cw / 2, bh - 0.12], [cw / 2, bh - 0.03], [0.06, bh - 0.02], [0, bh + 0.06], [-0.06, bh - 0.02], [-cw / 2, bh - 0.03]], -0.016, 0.016);
  k.pop();
  k.detail(() => k.ell(WO, 0, bh + 0.065, 0, 0.018, 0.018, 0.018, 5, 3));
  if (rng.chance(0.55)) {
    // pierced splat with a pointed arch + quatrefoil
    const ys = 0.1, ye = bh - 0.14;
    const hole = pointedArch(cw - 0.12, 0.18, 6, -cw / 2 + 0.06).map(([x, y]) => [x, ye - 0.2 + y]);
    k.prism(WD, [[-cw / 2, ys], [cw / 2, ys], [cw / 2, ye], [-cw / 2, ye]], -0.01, 0.01, { holes: [[[-cw / 2 + 0.06, ys + 0.06], [cw / 2 - 0.06, ys + 0.06], ...hole.slice().reverse()]] });
    k.cbbox(WD, 0, (ys + ye) / 2 - 0.05, 0, 0.03, ye - ys - 0.2, 0.012, 0.004);
  } else {
    // upholstered back
    k.bbox(WD, -cw / 2, 0.09, -0.012, cw / 2, bh - 0.12, 0.012, 0.005);
    k.surf(cu, 5, 6, (u, v) => {
      const x = (u - 0.5) * (cw - 0.04), y = 0.11 + v * (bh - 0.25);
      return [x, y, 0.012 + 0.03 * Math.pow(Math.sin(u * PI) * Math.sin(v * PI), 0.7)];
    }, { uvFn: (u, v) => [u * (cw / 0.6), v * ((bh - 0.25) / 0.6)] });
    for (let i = 0; i < 5; i++) { const x = (i / 4 - 0.5) * (cw - 0.06); k.ell(BR, x, 0.105, 0.018, 0.006, 0.006, 0.006, 4, 2); }
  }
  k.pop();
  if (arms) {
    for (const s of [-1, 1]) {
      k.cbbox(WD, s * (sw / 2 - 0.02), sh + 0.2, 0.02, 0.05, 0.03, sd - 0.02, 0.008);
      k.cbbox(WD, s * (sw / 2 - 0.03), sh + 0.1, sd / 2 - 0.06, 0.035, 0.2, 0.035, 0.006);
    }
  }
  k.col(-sw / 2, 0, -sd / 2, sw / 2, sh, sd / 2, 'wood', null);
  k.pop();
}

// =========================================================== book pile
export function bookPile(k, p, rng, env) {
  const n = rng.int(4, 9);
  const top = stackBooks(k, rng, 0, 0, 0, n, { big: rng.float(0.3, 0.42) });
  if (rng.chance(0.5)) stackBooks(k, rng, rng.float(0.28, 0.36) * (rng.chance(0.5) ? 1 : -1), 0, rng.float(-0.08, 0.08), rng.int(2, 4));
  if (rng.chance(0.35)) openBook(k, rng.float(-0.05, 0.05), top, rng.float(-0.05, 0.05), rng.float(0, TAU), 0.32, 0.22, 0.025, rng);
}

// ========================================================= scroll rack
export function scrollRack(k, p, rng, env) {
  const L = p.length || 2.4, H = p.height || 2.0, D = 0.46;
  const back = env.wallBack != null ? clamp(env.wallBack + D / 2 + 0.01, -0.6, 0.25) : 0;
  if (back) k.pushT(0, 0, back);
  const x0 = -L / 2, x1 = L / 2, zb = -D / 2, zf = D / 2;
  // frame
  for (const s of [-1, 1]) k.bbox(WD, s * L / 2 - 0.04, 0, zb, s * L / 2 + 0.04, H, zf, 0.008);
  k.box(WD, x0, 0, zb, x1, 0.1, zf - 0.02, { skip: 'ny' });
  k.box(WD, x0 + 0.04, 0.1, zb, x1 - 0.04, H - 0.06, zb + 0.015);
  k.bbox(WD, x0 - 0.04, H - 0.06, zb - 0.01, x1 + 0.04, H, zf + 0.03, 0.01);
  k.pushT(0, H, 0);
  ringMould(k, WD, PROF.cornice(0.7), x0 - 0.04, x1 + 0.04, zb - 0.01, zf + 0.03, 'flr');
  k.pop();
  // lattice of pigeonholes
  const cw = 0.2, nx = Math.max(2, Math.round((L - 0.08) / cw)), ny = Math.max(2, Math.round((H - 0.2) / cw));
  const gx = (L - 0.08) / nx, gy = (H - 0.18) / ny;
  for (let i = 1; i < nx; i++) { const x = x0 + 0.04 + i * gx; k.box(WD, x - 0.009, 0.1, zb + 0.015, x + 0.009, H - 0.06, zf - 0.01, { skip: 'ny py' }); }
  for (let j = 0; j <= ny; j++) { const y = 0.1 + j * gy; k.box(WD, x0 + 0.04, y - 0.009, zb + 0.015, x1 - 0.04, y + 0.009, zf - 0.01, { skip: 'nz' }); }
  // scrolls
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    if (rng.chance(0.12)) continue;
    const cx = x0 + 0.04 + (i + 0.5) * gx, cy = 0.1 + j * gy + 0.009;
    const n = rng.int(1, 4);
    for (let s = 0; s < n; s++) {
      const r = rng.float(0.022, 0.04), len = rng.float(0.32, D + 0.04);
      const x = cx + rng.float(-gx * 0.3, gx * 0.3), y = cy + r + (s >= 2 ? r * 1.6 : 0);
      const zA = zb + 0.02, zB = Math.min(zA + len, zf + 0.05);
      const ang = rng.float(-0.08, 0.08);
      const pts = [[x, y, zA], [x + ang * 0.2, y, zB]];
      k.tube('paper_parchment', pts, r, { seg: 6, caps: 'end', uRep: 0.04, vScale: 0.06 });
      if (rng.chance(0.2)) { // wooden roller knobs
        k.cyl(WD, x + ang * 0.2, y - r * 1.2, zB + 0.012, r * 0.55, y + r * 1.2, r * 0.55, 5);
      }
      if (rng.chance(0.25)) { // seal ribbon (red velvet band)
        k.pushT(x, y, (zA + zB) / 2 + rng.float(-0.05, 0.05), 0, PI / 2);
        k.torus('fabric_velvet', r + 0.002, 0.004, 7, 3);
        k.pop();
      }
    }
  }
  // a couple of loose scrolls on top
  for (let s = 0; s < rng.int(1, 3); s++) {
    const r = 0.03, x = rng.float(x0 + 0.3, x1 - 0.3);
    k.tube('paper_parchment', [[x - 0.2, H + 0.04 + r, rng.float(-0.1, 0.1)], [x + 0.2, H + 0.04 + r, rng.float(-0.1, 0.1)]], r, { seg: 7, caps: true, uRep: 0.04, vScale: 0.06 });
  }
  k.col(x0 - 0.04, 0, zb, x1 + 0.04, H, zf, 'wood', 'high');
  if (back) k.pop();
}

// ======================================================== celestial globe
export function globe(k, p, rng, env) {
  const R = 0.3, cy = 0.98;
  // stand: four curved legs, stretchers, central finial
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + PI / 4, c = Math.cos(a), s = Math.sin(a);
    const pts = [];
    for (let j = 0; j <= 8; j++) {
      const t = j / 8;
      const r = 0.3 + 0.12 * Math.sin(t * PI) - t * 0.06;
      pts.push([s * r, t * 0.78, c * r]);
    }
    k.tube(WD, pts, (t) => 0.028 - t * 0.008, { seg: 6 });
    k.ell(WD, s * 0.3, 0.02, c * 0.3, 0.04, 0.025, 0.04, 6, 4);
  }
  k.pushT(0, 0.2, 0, PI / 4);
  k.cbbox(WD, 0, 0, 0, 0.62, 0.035, 0.035, 0.005);
  k.cbbox(WD, 0, 0, 0, 0.035, 0.035, 0.62, 0.005);
  k.pop();
  finial(k, WD, 0, 0.2, 0, 1.4, 8);
  // horizon ring
  k.lathe(WO, [[0.33, 0.78], [0.42, 0.78], [0.42, 0.81], [0.33, 0.81], [0.33, 0.78]], { seg: 32, crease: 30 });
  k.lathe(GL, [[0.35, 0.8105], [0.4, 0.8105]], { seg: 32 });
  // meridian ring (brass) tilted with the axis
  const tilt = 0.41;
  k.pushT(0, cy - 0.17, 0);
  k.pushT(0, 0.17, 0, 0, 0, tilt);
  k.pushT(0, 0, 0, 0, PI / 2);
  k.torus(BR, R + 0.03, 0.012, 32, 5);
  k.pop();
  // axis pins
  k.cyl(BR, 0, R - 0.01, 0, 0.008, R + 0.06, 0.008, 6);
  k.cyl(BR, 0, -R - 0.06, 0, 0.008, -R + 0.01, 0.008, 6);
  // the sphere (tinted instanced UV part) + gilt stars, ecliptic, constellations
  k.tint('globe', mat(0, 0, 0, rng.float(0, TAU), 0, 0, R, R, R), [0.25, 0.42, 0.95]);
  k.pushT(0, 0, 0, 0, 0.41);
  k.torus(GL, R + 0.002, 0.004, 40, 3);
  k.pop();
  k.torus(GL, R + 0.001, 0.0025, 40, 3);
  const star = (lat, lon, s) => {
    const x = Math.cos(lat) * Math.sin(lon), y = Math.sin(lat), z = Math.cos(lat) * Math.cos(lon);
    k.ell(GL, x * (R + 0.002), y * (R + 0.002), z * (R + 0.002), s, s, s, 5, 3);
    return [x * (R + 0.003), y * (R + 0.003), z * (R + 0.003)];
  };
  for (let c = 0; c < 9; c++) {
    let lat = rng.float(-1.1, 1.1), lon = rng.float(0, TAU);
    let prev = star(lat, lon, 0.008);
    const n = rng.int(3, 6);
    for (let i = 0; i < n; i++) {
      lat = clamp(lat + rng.float(-0.25, 0.25), -1.3, 1.3); lon += rng.float(-0.3, 0.3);
      const pt = star(lat, lon, rng.float(0.004, 0.008));
      const mid = [(prev[0] + pt[0]) / 2, (prev[1] + pt[1]) / 2, (prev[2] + pt[2]) / 2];
      const ml = Math.hypot(...mid);
      k.tube(GL, [prev, [mid[0] / ml * (R + 0.003), mid[1] / ml * (R + 0.003), mid[2] / ml * (R + 0.003)], pt], 0.0016, { seg: 3 });
      prev = pt;
    }
  }
  for (let i = 0; i < 40; i++) star(Math.asin(rng.float(-1, 1)), rng.float(0, TAU), rng.float(0.003, 0.005));
  k.pop();
  k.pop();
  k.col(-0.45, 0, -0.45, 0.45, 1.3, 0.45, 'wood', 'low');
}
