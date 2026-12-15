// OWNER: props. Courtyard / cloister / garden pieces: fountain, well,
// benches, crates, barrels, the cart, planters (shrub + herb beds), rubble,
// the wrought-iron gate, the garth yew, ivy and grass tufts.
import { TAU, lerp, clamp, spiral, norm, cross } from '../lib/kit.js';
import { mat, flatQuad, pointedArch, finial, pinnacle, turned, PROF, ringMould } from './common.js';

const PI = Math.PI;
const IR = 'metal_iron', ST = 'stone_trim', GLD = 'metal_gold_leaf';

// Foliage atlas quadrants (u0, v0, u1, v1)
export const ATLAS = { yew: [0.0, 0.0, 0.5, 0.5], grass: [0.5, 0.0, 1.0, 0.5], box: [0.0, 0.5, 0.5, 1.0], herb: [0.5, 0.5, 1.0, 1.0] };

/**
 * Foliage card: base point b, "up" direction u (length = height), card width w,
 * facing normal hint n (card plane contains u; front faces along n). Atlas
 * rect r. Optional shading normal sn (e.g. outward from a crown centre).
 */
export function card(k, b, u, n, w, r, sn = null, m = 'foliage') {
  const s = norm(cross(u, n));
  const hx = s[0] * w / 2, hy = s[1] * w / 2, hz = s[2] * w / 2;
  const p0 = [b[0] - hx, b[1] - hy, b[2] - hz], p1 = [b[0] + hx, b[1] + hy, b[2] + hz];
  const p2 = [p1[0] + u[0], p1[1] + u[1], p1[2] + u[2]], p3 = [p0[0] + u[0], p0[1] + u[1], p0[2] + u[2]];
  // winding: (p1-p0) x (p3-p0) = s x u ~ n
  const nn = sn || norm(cross(s, u));
  k.quad(m, p0, p1, p2, p3, [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]], nn);
}

/** Grass tuft: 3 crossed cards, slightly leaning. */
export function grassTuft(k, x, y, z, h, rng, r = ATLAS.grass) {
  const a0 = rng.float(0, PI);
  for (let i = 0; i < 3; i++) {
    const a = a0 + (i / 3) * PI, lean = rng.float(-0.25, 0.25);
    const n = [Math.sin(a), 0, Math.cos(a)];
    const side = [Math.cos(a), 0, -Math.sin(a)];
    const u = norm([side[0] * lean + n[0] * rng.float(-0.15, 0.15), 1, side[2] * lean + n[2] * rng.float(-0.15, 0.15)]);
    const hh = h * rng.float(0.75, 1.15);
    card(k, [x, y - 0.01, z], [u[0] * hh, u[1] * hh, u[2] * hh], n, hh * 1.05, r, [0, 1, 0]);
  }
}

// ================================================================ fountain
export function fountain(k, p, rng, env) {
  const R = p.radius || 3.4, Ri = R - 0.34, wy = 0.48;
  const oct = { seg: 8, facets: true, phase: PI / 8, crease: 20 };
  // lower basin wall with plinth, coping and inner face
  k.lathe(ST, [[R + 0.14, 0], [R + 0.14, 0.12], [R + 0.02, 0.16], [R, 0.18], [R, 0.46], [R + 0.05, 0.49], [R + 0.08, 0.56], [R + 0.03, 0.62], [Ri + 0.02, 0.62], [Ri, 0.6], [Ri, 0.1]], oct);
  // blind arcading on the eight outer faces
  const side = 2 * R * Math.tan(PI / 8);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    k.pushT(Math.sin(a) * R * Math.cos(PI / 8) * 1.0, 0, Math.cos(a) * R * Math.cos(PI / 8), a);
    const n = 3, bw = side * 0.86 / n;
    for (let j = 0; j < n; j++) {
      const x0 = -side * 0.43 + j * bw;
      const arch = pointedArch(bw - 0.06, 0.12, 6, x0 + 0.03).map(([x, y]) => [x, 0.33 + y, 0.012]);
      k.tube(ST, [[x0 + 0.03, 0.2, 0.012], ...arch, [x0 + bw - 0.03, 0.2, 0.012]], 0.016, { seg: 4 });
    }
    k.pop();
  }
  // pool floor + water surface + ripples where the streams land
  k.lathe('stone_cobble', [[Ri, 0.1], [0, 0.1]], { seg: 8, facets: true, phase: PI / 8 });
  k.lathe('water', [[Ri, wy], [0, wy]], { seg: 8, facets: true, phase: PI / 8 });
  // central pier: clustered octagonal shaft with a moulded base
  k.lathe(ST, [[0.62, 0.1], [0.62, 0.62], [0.52, 0.7], [0.48, 0.76], [0.4, 0.8]], oct);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + PI / 4;
    k.cyl(ST, Math.sin(a) * 0.3, 0.78, Math.cos(a) * 0.3, 0.1, 1.48, 0.1, 8);
  }
  k.cyl(ST, 0, 0.78, 0, 0.3, 1.5, 0.3, 8, { facets: true, phase: PI / 8 });
  // middle bowl (gadrooned underside via facets) + water
  const yb = 1.5, Rb = 1.45;
  k.lathe(ST, [[0, yb - 0.02], [0.45, yb], [0.9, yb + 0.1], [1.25, yb + 0.24], [Rb, yb + 0.36], [Rb + 0.05, yb + 0.42], [Rb, yb + 0.46], [Rb - 0.08, yb + 0.46], [Rb - 0.1, yb + 0.4], [0.3, yb + 0.28], [0, yb + 0.28]], { seg: 24, facets: true, crease: 25 });
  k.lathe('water', [[Rb - 0.1, yb + 0.41], [0, yb + 0.41]], { seg: 24 });
  // upper shaft, small bowl, lantern finial
  k.lathe(ST, [[0.22, yb + 0.28], [0.18, yb + 0.5], [0.13, yb + 0.6], [0.12, yb + 1.0], [0.2, yb + 1.06], [0.17, yb + 1.1]], oct);
  const yu = yb + 1.1, Ru = 0.62;
  k.lathe(ST, [[0, yu], [0.3, yu + 0.05], [Ru, yu + 0.2], [Ru + 0.04, yu + 0.25], [Ru - 0.04, yu + 0.27], [0.2, yu + 0.18], [0, yu + 0.18]], { seg: 16, facets: true, crease: 25 });
  k.lathe('water', [[Ru - 0.05, yu + 0.235], [0, yu + 0.235]], { seg: 16 });
  // finial: open pinnacle cage with a stone flame (the Lantern oath)
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + PI / 4;
    k.tube(ST, [[Math.sin(a) * 0.12, yu + 0.2, Math.cos(a) * 0.12], [Math.sin(a) * 0.14, yu + 0.55, Math.cos(a) * 0.14], [Math.sin(a) * 0.06, yu + 0.8, Math.cos(a) * 0.06]], 0.025, { seg: 5 });
  }
  k.lathe(ST, [[0, yu + 0.2], [0.05, yu + 0.26], [0.06, yu + 0.4], [0.02, yu + 0.56], [0, yu + 0.6]], { seg: 8 });
  pinnacle(k, ST, 0, yu + 0.78, 0, 0.12, 0.55);
  // spouts on the middle bowl rim + falling streams + ripples
  const nS = 8;
  for (let i = 0; i < nS; i++) {
    const a = (i / nS) * TAU + PI / 8;
    const sx = Math.sin(a), sz = Math.cos(a);
    k.pushT(sx * (Rb + 0.02), yb + 0.42, sz * (Rb + 0.02), a);
    k.lathe(ST, [[0, -0.02], [0.05, -0.01], [0.05, 0.03], [0, 0.04]], { seg: 6 });
    k.pop();
    const len = yb + 0.42 - wy;
    k.fxQuad('water', mat(sx * (Rb + 0.09), yb + 0.42, sz * (Rb + 0.09), a, 0, PI, 0.12, len, 1), 1);
    k.fxQuad('water', mat(sx * (Rb + 0.09), yb + 0.42, sz * (Rb + 0.09), a + PI / 2, 0, PI, 0.12, len, 1), 0.7);
    k.fxQuad('ripple', flatQuad(sx * (Rb + 0.12), wy + 0.01, sz * (Rb + 0.12), 0.9, 0.9), 1);
  }
  // upper bowl overflow sheet (curtain) on four sides
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU;
    k.fxQuad('water', mat(Math.sin(a) * (Ru + 0.05), yu + 0.25, Math.cos(a) * (Ru + 0.05), a, 0, PI, 0.3, yu + 0.25 - (yb + 0.41), 1), 0.8);
  }
  k.fxQuad('ripple', flatQuad(0, yb + 0.42, 0, 2.2, 2.2), 0.8);
  // colliders: rim as 8 OBB segments + pool floor + central pier.
  // The overhanging middle bowl has NO collider on purpose: anything that ends
  // up inside the basin under it (an enemy shattering there, ragdoll parts)
  // would start inside the slab and be launched by the depenetration.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    k.pushT(0, 0, 0, a);
    k.col(-side / 2 - 0.05, 0, R * Math.cos(PI / 8) - 0.34, side / 2 + 0.05, 0.62, R * Math.cos(PI / 8) + 0.14, 'stone', 'low');
    k.pop();
  }
  k.col(-Ri, 0, -Ri, Ri, 0.1, Ri, 'stone', null);
  k.col(-0.62, 0, -0.62, 0.62, yu + 0.3, 0.62, 'stone', 'high');
}

// ==================================================================== well
export function well(k, p, rng, env) {
  const R = p.radius || 1.3, H = 0.85, T = 0.28;
  // stone ring: coursed outer wall, coping, inner shaft, dark water deep inside
  const n = 18;
  for (let c = 0; c < 4; c++) {
    const y0 = c * (H / 4), y1 = (c + 1) * (H / 4);
    k.lathe('stone_ashlar', [[R, y0], [R + 0.01, y0 + 0.01], [R + 0.01, y1 - 0.01], [R, y1]], { seg: n, facets: true, phase: (c % 2) * PI / n, crease: 20 });
  }
  k.lathe(ST, [[R + 0.08, H], [R + 0.1, H + 0.06], [R + 0.06, H + 0.12], [R - T - 0.02, H + 0.12], [R - T - 0.04, H + 0.06], [R - T, H], [R - T, -1.6]], { seg: n, facets: true, crease: 20 });
  k.lathe('water', [[R - T, -1.2], [0, -1.2]], { seg: n });
  // roof posts + cross beam + shingled pitched roof
  const px = R + 0.02, ph = 2.5, WD = 'wood_dark', WR = 'wood_door';
  for (const s of [-1, 1]) {
    k.cbbox(WD, s * px, (ph + H) / 2, 0, 0.16, ph - H + 0.4, 0.16, 0.02);
    k.cbbox(WD, s * px, H + 0.1, 0, 0.3, 0.2, 0.3, 0.02);
    // braces
    k.tube(WD, [[s * px, ph - 0.5, 0], [s * (px - 0.45), ph - 0.05, 0]], 0.04, { seg: 4 });
  }
  k.cbbox(WD, 0, ph + 0.02, 0, 2 * px + 0.5, 0.16, 0.18, 0.02);
  const rw = 2 * px + 0.9, rd = 1.05, rh = 0.75;
  const L = Math.hypot(rh, rd), ang = Math.atan2(rh, rd);
  for (const s of [-1, 1]) {
    // local +z runs down the slope from the ridge
    k.pushT(0, ph + 0.12 + rh, 0, s > 0 ? 0 : PI, ang);
    k.box(WD, -rw / 2, -0.035, 0, rw / 2, 0, L + 0.05);
    const nc = 8;
    for (let i = 0; i < nc; i++) {
      k.pushT(0, 0, i * (L / nc), 0, 0.06);
      k.box(WR, -rw / 2 - 0.02, 0, 0, rw / 2 + 0.02, 0.028, L / nc + 0.07, { skip: 'nz' });
      k.pop();
    }
    for (const e of [-1, 1]) k.box(WD, e * rw / 2 - 0.025, -0.16, 0, e * rw / 2 + 0.025, 0.03, L + 0.05);
    k.pop();
  }
  k.cbbox(WD, 0, ph + 0.15 + rh, 0, rw + 0.08, 0.1, 0.16, 0.02);
  // winch: drum + crank + rope + bucket
  const wy = ph - 0.35;
  k.pushT(0, wy, 0, 0, 0, PI / 2);
  k.cyl(WD, 0, -px + 0.12, 0, 0.12, px - 0.12, 0.12, 12);
  for (const y of [-px + 0.14, px - 0.14]) k.torus(IR, 0.122, 0.012, 14, 3, { y });
  for (let i = 0; i < 7; i++) k.torus('paper_parchment', 0.128, 0.012, 12, 3, { y: -0.3 + i * 0.024 });
  k.cyl(IR, 0, px - 0.12, 0, 0.022, px + 0.2, 0.022, 6);
  k.pop();
  k.tube(IR, [[-px - 0.2, wy, 0], [-px - 0.2, wy - 0.3, 0], [-px - 0.32, wy - 0.3, 0]], 0.018, { seg: 5 });
  k.cbbox(WD, -px - 0.42, wy - 0.3, 0, 0.18, 0.05, 0.05, 0.01);
  const by = wy - 1.15;
  k.tube('paper_parchment', [[-0.02, wy - 0.12, 0.08], [0, by + 0.32, 0.08]], 0.01, { seg: 4 });
  k.pushT(0, by, 0.08, rng.float(0, TAU));
  k.lathe(WD, [[0, 0], [0.15, 0], [0.18, 0.28], [0.165, 0.28], [0.135, 0.03], [0, 0.03]], { seg: 12, crease: 30 });
  for (const y of [0.05, 0.24]) k.torus(IR, 0.155 + y * 0.1, 0.008, 14, 3, { y });
  k.tube(IR, [[-0.18, 0.27, 0], [0, 0.42, 0], [0.18, 0.27, 0]], 0.007, { seg: 4 });
  k.pop();
  k.col(-R - 0.1, 0, -R - 0.1, R + 0.1, H + 0.12, R + 0.1, 'stone', 'low');
  for (const s of [-1, 1]) k.col(s * px - 0.08, H, -0.08, s * px + 0.08, ph, 0.08, 'wood', null);
}

// =================================================================== bench
export function bench(k, p, rng, env) {
  const L = p.length || 2.0, D = 0.42, H = 0.46, WD = 'wood_dark', WO = 'wood_oak_carved';
  // thick seat with a thumbnail edge
  k.bbox(WO, -L / 2, H - 0.07, -D / 2, L / 2, H, D / 2, 0.015);
  // carved slab ends with a pointed-arch cut-out
  for (const s of [-1, 1]) {
    k.pushT(s * (L / 2 - 0.16), 0, 0, PI / 2);
    const arch = pointedArch(0.2, 0.14, 6, -0.1).map(([x, y]) => [x, 0.12 + y]);
    k.prism(WD, [[-D / 2 + 0.02, 0], [-0.1, 0], ...arch, [0.1, 0], [D / 2 - 0.02, 0], [D / 2 - 0.04, H - 0.07], [-D / 2 + 0.04, H - 0.07]], -0.035, 0.035);
    k.pop();
  }
  // stretcher with through-tenons and pegs
  k.cbbox(WD, 0, 0.22, 0, L - 0.2, 0.08, 0.05, 0.01);
  for (const s of [-1, 1]) { k.cbbox(WD, s * (L / 2 - 0.08), 0.22, 0, 0.06, 0.06, 0.04, 0.008); k.cbbox(WD, s * (L / 2 - 0.1), 0.26, 0, 0.02, 0.03, 0.07, 0.004); }
  // a little clutter sometimes (a book or a candle stub)
  k.col(-L / 2, 0, -D / 2, L / 2, H, D / 2, 'wood', 'low');
}

// =================================================================== crate
export function crate(k, p, rng, env) {
  const S = p.size || rng.float(0.94, 1.02), WR = 'wood_door', WD = 'wood_dark';
  const sx = S, sy = S * rng.float(0.9, 1.0), sz = S * rng.float(0.92, 1.0);
  // body (slightly inset), boards with gaps
  k.box(WR, -sx / 2 + 0.02, 0.02, -sz / 2 + 0.02, sx / 2 - 0.02, sy - 0.02, sz / 2 - 0.02);
  const nb = 5;
  for (const [ax, sgn] of [['z', 1], ['z', -1], ['x', 1], ['x', -1]]) {
    k.pushT(0, 0, 0, ax === 'z' ? (sgn > 0 ? 0 : PI) : (sgn > 0 ? PI / 2 : -PI / 2));
    const w = ax === 'z' ? sx : sz, dz = (ax === 'z' ? sz : sx) / 2;
    for (let i = 0; i < nb; i++) {
      const y0 = 0.07 + i * ((sy - 0.14) / nb), y1 = y0 + (sy - 0.14) / nb - 0.012;
      k.box(WR, -w / 2 + 0.07, y0, dz - 0.02, w / 2 - 0.07, y1, dz + 0.004, { skip: 'nz' });
    }
    // frame
    for (const s of [-1, 1]) k.cbbox(WD, s * (w / 2 - 0.035), sy / 2, dz + 0.012, 0.07, sy, 0.03, 0.008);
    for (const y of [0.035, sy - 0.035]) k.cbbox(WD, 0, y, dz + 0.012, w - 0.14, 0.07, 0.03, 0.008);
    // diagonal brace
    const L = Math.hypot(w - 0.14, sy - 0.14), ang = Math.atan2(sy - 0.14, w - 0.14) * (rng.chance(0.5) ? 1 : -1);
    k.pushT(0, sy / 2, dz + 0.022, 0, 0, ang);
    k.cbbox(WD, 0, 0, 0, L - 0.04, 0.07, 0.022, 0.006);
    k.pop();
    // iron corner straps + nails
    for (const s of [-1, 1]) for (const y of [0.1, sy - 0.1]) { k.cbbox(IR, s * (w / 2 - 0.04), y, dz + 0.03, 0.1, 0.035, 0.006, 0.002); }
    k.pop();
  }
  // lid boards
  for (let i = 0; i < 4; i++) {
    const x0 = -sx / 2 + 0.03 + i * ((sx - 0.06) / 4), x1 = x0 + (sx - 0.06) / 4 - 0.01;
    k.box(WR, x0, sy - 0.03, -sz / 2 + 0.03, x1, sy + 0.005, sz / 2 - 0.03, { skip: 'ny' });
  }
  for (const s of [-1, 1]) k.cbbox(WD, 0, sy + 0.015, s * (sz / 2 - 0.08), sx - 0.04, 0.03, 0.08, 0.008);
  // sometimes a smaller crate or a sack on top
  if (p.stack !== false && rng.chance(0.35)) {
    const s2 = S * 0.5;
    k.pushT(rng.float(-0.15, 0.15), sy + 0.03, rng.float(-0.15, 0.15), rng.float(-0.5, 0.5));
    k.bbox(WR, -s2 / 2, 0, -s2 / 2, s2 / 2, s2 * 0.8, s2 / 2, 0.02);
    for (const z of [-1, 1]) for (const y of [0.04, s2 * 0.8 - 0.04]) k.cbbox(WD, 0, y, z * (s2 / 2 + 0.004), s2, 0.05, 0.012, 0.004);
    k.col(-s2 / 2, 0, -s2 / 2, s2 / 2, s2 * 0.8, s2 / 2, 'wood', null);
    k.pop();
  }
  k.col(-sx / 2, 0, -sz / 2, sx / 2, sy + 0.03, sz / 2, 'wood', 'low');
}

// ================================================================== barrel
export function barrel(k, p, rng, env) {
  const H = rng.float(0.92, 1.0), R = 0.33, Rb = 0.4, WR = 'wood_door';
  const prof = [];
  for (let i = 0; i <= 10; i++) { const t = i / 10; prof.push([R + (Rb - R) * Math.sin(t * PI), 0.01 + t * (H - 0.02)]); }
  // staves: faceted lathe (one facet = one stave)
  k.lathe(WR, prof, { seg: 18, facets: true, crease: 10, uRep: 1, vScale: 1 });
  // chime (head recessed) + heads
  k.lathe(WR, [[R - 0.005, H - 0.01], [R - 0.04, H - 0.04], [0, H - 0.04]], { seg: 18 });
  k.lathe(WR, [[0, 0.04], [R - 0.04, 0.04], [R - 0.005, 0.01]], { seg: 18 });
  // iron hoops
  for (const t of [0.06, 0.2, 0.8, 0.94]) {
    const y = t * H, r = R + (Rb - R) * Math.sin(t * PI) + 0.006;
    k.lathe(IR, [[r - 0.004, y - 0.028], [r, y - 0.024], [r, y + 0.024], [r - 0.004, y + 0.028]], { seg: 24 });
  }
  // bung + a lid plank
  k.cyl(WR, Rb + 0.005, H * 0.5 - 0.03, 0, 0.025, H * 0.5 + 0.03, 0.025, 6);
  if (rng.chance(0.4)) k.cbbox('wood_dark', 0, H - 0.03, 0, 0.5, 0.025, 0.12, 0.006);
  k.col(-Rb, 0, -Rb, Rb, H, Rb, 'wood', 'low');
}

// ==================================================================== cart
export function cart(k, p, rng, env) {
  const WR = 'wood_door', WD = 'wood_dark';
  const L = 2.2, W = 1.3, yb = 0.72, rW = 0.62;
  // bed: floor boards + side rails with stakes
  k.box(WR, -L / 2, yb, -W / 2, L / 2, yb + 0.06, W / 2);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) k.cbbox(WR, 0, yb + 0.16 + i * 0.16, s * (W / 2 - 0.02), L, 0.12, 0.035, 0.008);
    for (let i = 0; i < 5; i++) k.cbbox(WD, -L / 2 + 0.06 + i * ((L - 0.12) / 4), yb + 0.26, s * (W / 2 + 0.01), 0.06, 0.52, 0.05, 0.008);
  }
  for (const s of [-1, 1]) for (let i = 0; i < 2; i++) k.cbbox(WR, s * (L / 2 - 0.02), yb + 0.16 + i * 0.16, 0, 0.035, 0.12, W, 0.008);
  // axle + undercarriage
  k.cbbox(WD, 0, yb - 0.06, 0, L * 0.9, 0.08, 0.1, 0.01);
  for (const s of [-1, 1]) k.cbbox(WD, 0, yb - 0.05, s * 0.4, L, 0.07, 0.08, 0.01);
  k.pushT(0.15, rW, 0, 0, PI / 2);
  k.cyl(WD, 0, -W / 2 - 0.12, 0, 0.04, W / 2 + 0.12, 0.04, 8);
  k.pop();
  // spoked wheels
  for (const s of [-1, 1]) {
    k.pushT(0.15, rW, s * (W / 2 + 0.08), 0, PI / 2);
    k.lathe(WD, [[rW - 0.07, -0.04], [rW, -0.04], [rW, 0.04], [rW - 0.07, 0.04], [rW - 0.07, -0.04]], { seg: 20, facets: true, crease: 20 });
    k.lathe(IR, [[rW + 0.012, -0.035], [rW + 0.012, 0.035]], { seg: 20, facets: true });
    k.lathe(WD, [[0, -0.09], [0.08, -0.09], [0.1, -0.05], [0.1, 0.05], [0.08, 0.09], [0, 0.09]], { seg: 10 });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU;
      k.tube(WD, [[Math.sin(a) * 0.09, 0, Math.cos(a) * 0.09], [Math.sin(a) * (rW - 0.06), 0, Math.cos(a) * (rW - 0.06)]], 0.022, { seg: 5 });
    }
    k.pop();
  }
  // shafts resting on the ground at the front, a prop stick at the back
  for (const s of [-1, 1]) {
    const pts = [[L / 2 - 0.2, yb - 0.02, s * 0.45], [L / 2 + 0.4, yb - 0.15, s * 0.42], [L / 2 + 1.0, 0.25, s * 0.36], [L / 2 + 1.25, 0.06, s * 0.34]];
    k.tube(WD, pts, 0.04, { seg: 6, caps: true });
  }
  k.tube(WD, [[-L / 2 + 0.1, yb - 0.04, 0], [-L / 2 - 0.15, 0.02, 0]], 0.035, { seg: 5, caps: true });
  // load: a couple of sacks (parchment cloth look) and a small crate
  for (let i = 0; i < 3; i++) {
    const x = -L / 2 + 0.45 + i * 0.5, z = rng.float(-0.25, 0.25);
    k.pushT(x, yb + 0.06, z, rng.float(-0.4, 0.4), 0, PI / 2 + rng.float(-0.2, 0.2));
    k.ell('fabric_rug', 0, 0.22, 0, 0.21, 0.36, 0.2, 9, 7);
    k.pop();
  }
  k.pushT(L / 2 - 0.35, yb + 0.06, rng.float(-0.2, 0.2), rng.float(-0.4, 0.4));
  k.bbox(WR, -0.22, 0, -0.22, 0.22, 0.36, 0.22, 0.02);
  k.pop();
  k.col(-L / 2 - 0.1, 0, -W / 2 - 0.15, L / 2 + 0.1, yb + 0.6, W / 2 + 0.15, 'wood', 'low');
  k.col(L / 2, 0, -0.5, L / 2 + 1.3, 0.5, 0.5, 'wood', null);
}

// ================================================================= planter
/** Planter anchor = top of a bed. {kind:'shrub'} boxwood + grass; {herbs, width, depth} herb rows. */
export function planter(k, p, rng, env) {
  if (p.herbs || p.kind === 'herbs') {
    const W = p.width || 4.0, D = p.depth || 2.4;
    const rows = Math.max(2, Math.round(D / 0.5));
    for (let r = 0; r < rows; r++) {
      const z = -D / 2 + (r + 0.5) * (D / rows);
      const n = Math.round(W / 0.32);
      const herb = r % 3 !== 1;
      for (let i = 0; i < n; i++) {
        const x = -W / 2 + (i + 0.5) * (W / n) + rng.float(-0.06, 0.06);
        if (rng.chance(0.08)) continue;
        const h = herb ? rng.float(0.38, 0.55) : rng.float(0.22, 0.3);
        // herb clump: 4 crossed cards
        const a0 = rng.float(0, PI);
        for (let j = 0; j < (herb ? 4 : 3); j++) {
          const a = a0 + (j / 4) * PI, nrm = [Math.sin(a), 0, Math.cos(a)];
          card(k, [x, 0, z + rng.float(-0.05, 0.05)], [rng.float(-0.06, 0.06), h, rng.float(-0.06, 0.06)], nrm, h * 1.1, herb ? ATLAS.herb : ATLAS.grass, [0, 1, 0]);
        }
      }
    }
    // a few stepping slabs + a terracotta-ish watering pot (stone)
    for (let i = 0; i < 3; i++) k.cbbox('stone_floor_flag', -W / 2 + 0.6 + i * (W - 1.2) / 2, 0.01, rng.float(-0.1, 0.1), 0.34, 0.03, 0.3, 0.01);
    return;
  }
  // boxwood shrub: ellipsoidal mass of cards with outward normals
  const R = rng.float(0.5, 0.62), Hs = rng.float(0.8, 1.05);
  const cy = Hs * 0.5;
  const n = 70;
  for (let i = 0; i < n; i++) {
    const u = rng.next(), v = rng.next();
    const th = u * TAU, ph = Math.acos(clamp(1 - 2 * v, -1, 1)) * 0.92;
    const d = [Math.sin(ph) * Math.sin(th), Math.cos(ph), Math.sin(ph) * Math.cos(th)];
    const r = rng.float(0.55, 0.95);
    const c = [d[0] * R * r, cy + d[1] * Hs * 0.5 * r, d[2] * R * r];
    const sz = rng.float(0.42, 0.6);
    const up = norm([rng.float(-1, 1), rng.float(-1, 1), rng.float(-1, 1)]);
    const nn = d;
    const uu = norm(cross(cross(nn, up), nn));
    card(k, [c[0] - uu[0] * sz / 2, c[1] - uu[1] * sz / 2, c[2] - uu[2] * sz / 2], [uu[0] * sz, uu[1] * sz, uu[2] * sz], nn, sz, ATLAS.box, d);
  }
  k.cyl('wood_dark', 0, 0, 0, 0.04, cy, 0.03, 5);
  // grass tufts across this half of the bed
  const gw = p.grassW ?? 2.6, gd = p.grassD ?? 2.3;
  const ng = Math.round(gw * gd * 9);
  for (let i = 0; i < ng; i++) {
    const x = rng.float(-gw / 2, gw / 2), z = rng.float(-gd / 2, gd / 2);
    if (Math.hypot(x / (R * 1.1), z / (R * 1.1)) < 1) continue;
    grassTuft(k, x, 0.05, z, rng.float(0.16, 0.3), rng);
  }
}

// ================================================================== rubble
export function rubble(k, p, rng, env) {
  const S = p.size || 1;
  // fallen ashlar blocks
  const nb = rng.int(3, 5);
  for (let i = 0; i < nb; i++) {
    const w = rng.float(0.35, 0.6) * S, h = rng.float(0.22, 0.34) * S, d = rng.float(0.28, 0.42) * S;
    k.pushT(rng.float(-0.55, 0.55) * S, h * 0.4 + (i > 2 ? 0.2 : 0), rng.float(-0.45, 0.45) * S, rng.float(0, TAU), rng.float(-0.3, 0.3), rng.float(-0.35, 0.35));
    k.cbbox(rng.chance(0.3) ? ST : 'stone_ashlar', 0, 0, 0, w, h, d, 0.03);
    k.pop();
  }
  // a broken column drum or moulded fragment
  k.pushT(rng.float(-0.3, 0.3), 0.16 * S, rng.float(-0.3, 0.3), rng.float(0, TAU), 0, PI / 2 + rng.float(-0.1, 0.1));
  k.lathe(ST, [[0, -0.3], [0.17, -0.3], [0.17, 0.18], [0.2, 0.22], [0.15, 0.26], [0, 0.26]], { seg: 10, crease: 30 });
  k.pop();
  // chips and gravel
  for (let i = 0; i < 26; i++) {
    const s = rng.float(0.04, 0.12) * S;
    k.pushT(rng.float(-0.9, 0.9) * S, s * 0.3, rng.float(-0.7, 0.7) * S, rng.float(0, TAU), rng.float(0, 1), rng.float(0, 1));
    k.cbbox('stone_ashlar', 0, 0, 0, s, s * 0.6, s * 0.8, s * 0.15);
    k.pop();
  }
  // splintered beam
  if (rng.chance(0.6)) {
    k.pushT(rng.float(-0.4, 0.4), 0.12, rng.float(-0.4, 0.4), rng.float(0, TAU), 0, rng.float(0.05, 0.2));
    k.cbbox('wood_dark', 0, 0, 0, 1.3 * S, 0.14, 0.16, 0.015);
    k.pop();
  }
}

// =============================================================== iron gate
export function ironGate(k, p, rng, env) {
  const W = p.width || 3.2, H = p.height || 3.6, hw = W / 2;
  const spring = H - W * 0.45;
  // stone jambs
  for (const s of [-1, 1]) {
    k.cbbox(ST, s * (hw + 0.25), H / 2 + 0.2, 0, 0.5, H + 0.4, 0.6, 0.03);
    pinnacle(k, ST, s * (hw + 0.25), H + 0.4, 0, 0.36, 0.9);
  }
  // two leaves: frame, vertical bars with spear finials, scroll band
  for (const s of [-1, 1]) {
    const x0 = s * 0.01, x1 = s * hw;
    const xa = Math.min(x0, x1), xb = Math.max(x0, x1);
    k.cbbox(IR, (xa + xb) / 2, 0.08, 0, xb - xa, 0.05, 0.05, 0.008);
    k.cbbox(IR, (xa + xb) / 2, 1.1, 0, xb - xa, 0.04, 0.04, 0.006);
    k.cbbox(IR, (xa + xb) / 2, spring, 0, xb - xa, 0.05, 0.05, 0.008);
    k.cbbox(IR, x0 + s * 0.025, spring / 2 + 0.05, 0, 0.05, spring, 0.05, 0.008);
    k.cbbox(IR, x1 - s * 0.025, spring / 2 + 0.05, 0, 0.05, spring, 0.05, 0.008);
    const nBar = 7;
    for (let i = 1; i < nBar; i++) {
      const x = lerp(x0, x1, i / nBar);
      // arched top following the pointed arch
      const tx = Math.abs(x) / hw;
      const top = spring + (H - spring) * Math.sqrt(Math.max(0, 1 - tx * tx)) * 0.92;
      k.cbbox(IR, x, (0.08 + top) / 2, 0, 0.022, top - 0.08, 0.022, 0.004);
      k.lathe(IR, [[0, top], [0.02, top + 0.02], [0.012, top + 0.06], [0, top + 0.12]], { seg: 4, cx: x, facets: true, phase: PI / 4 });
      // C-scrolls in the band between 1.1 and the dog bars
      if (i < nBar) {
        const xm = lerp(x0, x1, (i - 0.5) / nBar);
        k.tube(IR, spiral(xm, 0.72, 0.1, 0.02, 1.1, 14, -PI / 2, 0), 0.009, { seg: 4 });
        k.tube(IR, spiral(xm, 0.42, 0.1, 0.02, 1.1, 14, PI / 2, 0), 0.009, { seg: 4 });
      }
    }
    // central boss: lantern emblem in a quatrefoil
    k.pushT((x0 + x1) / 2, (1.1 + spring) / 2 + 0.3, 0.0);
    for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU; k.pushT(Math.cos(a) * 0.11, Math.sin(a) * 0.11, 0, 0, PI / 2); k.torus(IR, 0.1, 0.01, 14, 3); k.pop(); }
    k.pushT(0, 0, 0, 0, PI / 2); k.torus(GLD, 0.06, 0.012, 12, 3); k.pop();
    k.pop();
  }
  // arch rail (pointed) across both leaves
  const arch = pointedArch(W, H - spring, 12, -hw).map(([x, y]) => [x, spring + y, 0]);
  k.tube(IR, arch, 0.03, { seg: 5 });
  k.col(-hw, 0, -0.05, hw, H, 0.05, 'metal', 'high');
  for (const s of [-1, 1]) k.col(s * (hw + 0.25) - 0.25, 0, -0.3, s * (hw + 0.25) + 0.25, H + 0.4, 0.3, 'stone', 'high');
}

// ================================================================ tree yew
/**
 * Ancient garth yew: buttressed fluted trunk splitting into leaders, layered
 * branch whorls, a dense dark crown of spray cards with outward normals.
 */
export function treeYew(k, p, rng, env) {
  const H = p.height || 9, Rc = p.radius || 3.2;
  const tips = [];
  // trunk: lathe-like fluted surface via surf (radius modulated by flutes)
  const tH = H * 0.3, r0 = 0.62;
  k.surf('bark', 14, 8, (u, v) => {
    const a = u * TAU, y = v * tH;
    const flute = 1 + 0.16 * Math.sin(a * 5 + v * 1.6) + 0.08 * Math.sin(a * 11 + 2.1);
    const base = 1 + 0.6 * Math.pow(1 - v, 4);
    const r = r0 * (1 - v * 0.38) * flute * base;
    return [Math.sin(a) * r, y - 0.05, Math.cos(a) * r];
  }, { uvFn: (u, v) => [u * 3.5, v * tH] });
  // surface roots
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + rng.float(-0.3, 0.3);
    const pts = [];
    for (let j = 0; j <= 5; j++) { const t = j / 5; pts.push([Math.sin(a) * (0.5 + t * 1.1), 0.25 * (1 - t) - 0.05, Math.cos(a) * (0.5 + t * 1.1)]); }
    k.tube('bark', pts, (t) => 0.2 * (1 - t) + 0.03, { seg: 6 });
  }
  // leaders and branches (recursive)
  const branch = (p0, dir, len, rad, depth) => {
    const pts = [p0];
    let d = dir.slice();
    const n = 5;
    for (let i = 1; i <= n; i++) {
      d = norm([d[0] + rng.float(-0.18, 0.18), d[1] + rng.float(-0.12, 0.14), d[2] + rng.float(-0.18, 0.18)]);
      const q = pts[i - 1];
      pts.push([q[0] + d[0] * len / n, q[1] + d[1] * len / n, q[2] + d[2] * len / n]);
    }
    k.tube('bark', pts, (t) => rad * (1 - t * 0.65), { seg: depth === 0 ? 8 : depth === 1 ? 6 : 4 });
    const end = pts[n];
    if (depth >= 2 || rad < 0.04) { tips.push({ p: end, d }); for (let i = 2; i < n; i++) if (rng.chance(0.5)) tips.push({ p: pts[i], d }); return; }
    const nk = depth === 0 ? 5 : 3;
    for (let c = 0; c < nk; c++) {
      const t = 0.35 + (c / nk) * 0.6;
      const idx = Math.min(n, Math.round(t * n));
      const q = pts[idx];
      const a = rng.float(0, TAU);
      const out = norm([Math.sin(a), depth === 0 ? rng.float(-0.05, 0.45) : rng.float(-0.25, 0.35), Math.cos(a)]);
      const nd = norm([out[0] + d[0] * 0.4, out[1] + d[1] * 0.4, out[2] + d[2] * 0.4]);
      branch(q, nd, len * (depth === 0 ? 0.62 : 0.55), rad * 0.5, depth + 1);
    }
    tips.push({ p: end, d });
  };
  const nL = 3;
  for (let i = 0; i < nL; i++) {
    const a = (i / nL) * TAU + rng.float(-0.3, 0.3);
    const lean = rng.float(0.22, 0.4);
    branch([Math.sin(a) * 0.15, tH - 0.2, Math.cos(a) * 0.15], norm([Math.sin(a) * lean, 1, Math.cos(a) * lean]), H * 0.5, 0.32, 0);
  }
  // crown: spray cards around tips, clipped to a broad rounded crown envelope
  const cy = H * 0.55, ry = H * 0.48;
  const inside = (q) => {
    const dx = q[0] / Rc, dz = q[2] / Rc, dy = (q[1] - cy) / ry;
    return dx * dx + dz * dz + dy * dy;
  };
  const nCards = p.cards || 1300;
  for (let i = 0; i < nCards; i++) {
    const t = tips[i % tips.length];
    // jitter around the tip, pushed toward the envelope surface
    let q = [t.p[0] + rng.float(-0.9, 0.9), t.p[1] + rng.float(-0.6, 0.7), t.p[2] + rng.float(-0.9, 0.9)];
    const e = inside(q);
    if (e > 1.15) { const f = 1 / Math.sqrt(e) * rng.float(0.9, 1.05); q = [q[0] * f, cy + (q[1] - cy) * f, q[2] * f]; }
    if (q[1] < tH + 0.4) continue;
    const out = norm([q[0], (q[1] - cy) * (Rc / ry) * 0.8, q[2]]);
    const sz = rng.float(0.75, 1.15);
    // spray hangs outward and slightly down; card plane roughly faces out
    const dir = norm([out[0] * 0.8 + rng.float(-0.3, 0.3), out[1] * 0.4 + rng.float(-0.5, 0.2), out[2] * 0.8 + rng.float(-0.3, 0.3)]);
    const side = norm(cross(dir, [0, 1, 0]));
    let nrm = norm(cross(side, dir));
    if (nrm[0] * out[0] + nrm[1] * out[1] + nrm[2] * out[2] < 0) nrm = [-nrm[0], -nrm[1], -nrm[2]];
    const base = [q[0] - dir[0] * sz * 0.35, q[1] - dir[1] * sz * 0.35, q[2] - dir[2] * sz * 0.35];
    // shading normal stays within ~30 deg of the card normal: a normal bent far
    // toward the crown outside faces away from a viewer under the canopy and
    // the grazing GGX term then paints back-lit sprays moon-white.
    card(k, base, [dir[0] * sz, dir[1] * sz, dir[2] * sz], nrm, sz * 1.05, ATLAS.yew, norm([nrm[0] + out[0] * 0.45, nrm[1] + out[1] * 0.45 + 0.15, nrm[2] + out[2] * 0.45]));
  }
  // fallen needles: a dark ring of litter under the crown
  k.col(-0.6, 0, -0.6, 0.6, tH + 1.0, 0.6, 'wood', 'high');
}

// ===================================================================== ivy
/** Ivy patch on a wall: anchor at the wall foot, local +z out of the wall. */
export function ivy(k, p, rng, env) {
  const W = p.width || 2.5, H = p.height || 5;
  // climbing stems
  const nStem = Math.max(3, Math.round(W * 1.6));
  const leaves = [];
  for (let s = 0; s < nStem; s++) {
    let x = rng.float(-W / 2, W / 2), y = 0, z = 0.04;
    const pts = [[x, y, z]];
    const top = H * rng.float(0.55, 1.0);
    while (y < top) {
      y += rng.float(0.25, 0.4);
      x += rng.float(-0.18, 0.18);
      x = clamp(x, -W / 2 - 0.2, W / 2 + 0.2);
      pts.push([x, y, 0.03 + rng.float(0, 0.03)]);
      leaves.push([x, y]);
      if (rng.chance(0.35)) { const bx = x + rng.float(-0.5, 0.5), by = y + rng.float(-0.2, 0.3); leaves.push([bx, by]); k.tube('wood_dark', [[x, y, 0.04], [bx, by, 0.05]], 0.008, { seg: 3 }); }
    }
    k.tube('wood_dark', pts, (t) => 0.022 * (1 - t * 0.7), { seg: 4 });
  }
  // leaf cards: the catalogue ivy sheet (a climbing vine with palmate leaves, one
  // tile per ~1 m card), mostly upright and layered off the wall for depth
  for (const [lx, ly] of leaves) {
    const n = rng.chance(0.55) ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const hgt = rng.float(0.7, 1.15) * (1 - ly / (H * 2.4));
      const a = rng.float(-0.7, 0.7) + (i ? rng.sign() * 0.9 : 0);
      const tilt = rng.float(0.12, 0.4);
      const up = norm([Math.sin(a), Math.cos(a), tilt]);
      const b = [lx + rng.float(-0.1, 0.1) - up[0] * hgt * 0.35, ly - hgt * 0.4, 0.04 + rng.float(0, 0.1)];
      const v0 = rng.chance(0.5) ? 0 : 0.5;
      card(k, b, [up[0] * hgt, up[1] * hgt, up[2] * hgt], [0, 0, 1], hgt * rng.float(0.7, 0.9), [0, v0, 1, v0 + 0.5 + rng.float(0, 0.5)], norm([up[0] * 0.3, 0.25, 1]), 'foliage_ivy');
    }
  }
  // a skirt of growth at the foot
  for (let i = 0; i < Math.round(W * 4); i++) grassTuft(k, rng.float(-W / 2, W / 2), 0.0, rng.float(0.05, 0.3), rng.float(0.18, 0.35), rng);
}

// ============================================================ grass patch
/** Standalone grass patch (lineup / create): tufts over width x depth. */
export function grassPatch(k, p, rng, env) {
  const W = p.width || 2, D = p.depth || 2;
  const n = Math.round(W * D * (p.density || 10));
  for (let i = 0; i < n; i++) grassTuft(k, rng.float(-W / 2, W / 2), 0, rng.float(-D / 2, D / 2), rng.float(0.15, 0.32), rng);
}
