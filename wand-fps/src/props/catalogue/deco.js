// OWNER: props. Decorative pieces: oath banners (wall-hung or draped over the
// gallery balustrade, vertex-swayed), the robed scholar statue, the original
// gargoyle ("lantern-drake"), corner cobwebs, rugs and the hero orrery.
import { TAU, lerp, clamp, smooth, norm, cross, spiral } from '../lib/kit.js';
import { mat, flatQuad, pointedArch, finial, pinnacle, openBook, ringMould, PROF, candle } from './common.js';

const PI = Math.PI;
const IR = 'metal_iron', BR = 'metal_brass', GL = 'metal_gold_leaf', SS = 'stone_statue', ST = 'stone_trim';

// ================================================================ banners
/** Oath banner. Anchor = hang point (top); local +z = out of the wall. */
export function banner(k, p, rng, env, oath) {
  const W = p.width || 1.3, L = p.length || 4.0, m = 'sway:' + oath;
  const nu = 6, nv = Math.max(10, Math.round(L * 3));
  const ph = rng.float(0, TAU), nf = rng.int(2, 3);
  const fold = (u, d) => Math.sin(u * PI * nf * 2 + ph) * (0.018 + 0.03 * d);
  if (p.drape === 'balustrade') {
    // over the rail: back flap (gallery side), round the rail, long drop on the nave side
    const rr = 0.09, back = 0.32;
    const Ltot = back + PI * rr + L;
    k.surf(m, nu, nv + 6, (u, v) => {
      const s = (1 - v) * Ltot;   // 0 at the back-flap end, Ltot at the front bottom
      const x = (u - 0.5) * W;
      let y, z;
      if (s < back) { y = -back + s; z = -rr; }
      else if (s < back + PI * rr) { const a = (s - back) / rr; y = Math.sin(a) * rr; z = -Math.cos(a) * rr; }
      else { const d = s - back - PI * rr; y = -d; z = rr + fold(u, d / L) * (d / L); }
      return [x, y + 0.02, z];
    }, { uvFn: (u, v) => [u, v] });
    // gilt tassels at the bottom corners
    for (const sx of [-0.5, 0.5]) k.lathe(GL, [[0, -L - 0.2], [0.03, -L - 0.12], [0.018, -L - 0.04], [0.008, -L], [0, -L]], { seg: 6, cx: sx * W * 0.92, cz: rr + 0.02 });
    return;
  }
  // wall-hung from an iron pole on two brackets
  const z0 = 0.12;
  k.surf(m, nu, nv, (u, v) => {
    const d = 1 - v;   // 0 at top, 1 at bottom
    const x = (u - 0.5) * W * (1 - 0.03 * d);
    return [x, -0.05 - d * L, z0 + fold(u, d) * smooth(Math.min(1, d * 3))];
  }, { uvFn: (u, v) => [u, v] });
  // pole, finials, brackets, hanging loops
  k.tube(IR, [[-W / 2 - 0.12, 0, z0], [W / 2 + 0.12, 0, z0]], 0.02, { seg: 6, caps: true });
  for (const s of [-1, 1]) {
    k.pushT(s * (W / 2 + 0.12), 0, z0, s > 0 ? -PI / 2 : PI / 2, 0, PI / 2);
    finial(k, GL, 0, 0, 0, 1.3, 6);
    k.pop();
    k.tube(IR, [[s * (W / 2 - 0.05), 0.0, z0], [s * (W / 2 - 0.05), 0.08, z0 * 0.4], [s * (W / 2 - 0.05), 0.1, 0]], 0.012, { seg: 4 });
    k.cbbox(IR, s * (W / 2 - 0.05), 0.1, 0.01, 0.06, 0.1, 0.02, 0.004);
  }
  for (let i = 0; i < 5; i++) {
    const x = (i / 4 - 0.5) * W * 0.92;
    k.pushT(x, -0.02, z0, PI / 2);
    k.torus(IR, 0.028, 0.006, 8, 3);
    k.pop();
  }
}

// ================================================================== rug
export function rug(k, p, rng, env) {
  const W = p.width || 2.4, L = p.length || 3.6, t = 0.008;
  const ph = rng.float(0, TAU);
  const lift = (u, v) => t + 0.004 * Math.sin(u * 7 + ph) * Math.sin(v * 5 + ph * 0.7) * Math.sin(u * PI) * Math.sin(v * PI);
  k.surf('fabric_rug', 10, 14, (u, v) => [(u - 0.5) * W, lift(u, v), (0.5 - v) * L], { uvFn: (u, v) => [u, v] });
  // edges (thickness)
  k.box('fabric_rug', -W / 2, 0, -L / 2, W / 2, t, L / 2, { skip: 'py ny', uvFn: () => [0.01, 0.01, 0.02, 0.02] });
  // fringe at the short ends
  const n = Math.round(W / 0.04);
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
    const x = -W / 2 + (i + 0.5) * (W / n), len = rng.float(0.06, 0.1), a = rng.float(-0.25, 0.25);
    const z0 = s * L / 2, z1 = z0 + s * len * Math.cos(a);
    k.quad('paper_parchment', [x - 0.006, 0.003, z0], [x + 0.006, 0.003, z0], [x + 0.006 + len * Math.sin(a), 0.002, z1], [x - 0.006 + len * Math.sin(a), 0.002, z1], [[0.012, 0.012], [0.02, 0.012], [0.02, 0.03], [0.012, 0.03]], [0, 1, 0]);
  }
}

// =============================================================== cobweb
/** Corner cobweb: sagging transparent sheet across a corner (local +z = out of the corner). */
export function cobweb(k, p, rng, env) {
  const W = p.width || rng.float(1.1, 1.5), H = p.height || rng.float(0.9, 1.2), sag = rng.float(0.06, 0.14);
  k.surf('cobweb', 5, 5, (u, v) => {
    const x = (u - 0.5) * W, y = (v - 0.5) * H;
    const d = Math.sin(u * PI) * Math.sin(v * PI);
    return [x, y - d * sag * 0.6, -0.1 + d * sag];
  }, { uvFn: (u, v) => [u, v] });
  if (rng.chance(0.6)) {
    // a second smaller web lower in the corner
    k.pushT(rng.float(-0.2, 0.2), -H * 0.45, -0.05, rng.float(-0.3, 0.3));
    k.surf('cobweb', 3, 3, (u, v) => [(u - 0.5) * W * 0.6, (v - 0.5) * H * 0.5, Math.sin(u * PI) * Math.sin(v * PI) * sag * 0.6], { uvFn: (u, v) => [1 - u, v] });
    k.pop();
  }
}

// ======================================================= statue: scholar
const prof = [
  // y, rx, rz (robe cross-section ellipse radii)
  [0.0, 0.37, 0.33], [0.08, 0.34, 0.29], [0.5, 0.28, 0.22], [0.95, 0.215, 0.16], [1.2, 0.235, 0.165],
  [1.4, 0.25, 0.15], [1.48, 0.2, 0.12], [1.54, 0.1, 0.085], [1.58, 0.075, 0.07],
];
function robeR(y) {
  for (let i = 0; i < prof.length - 1; i++) {
    const [y0, a0, b0] = prof[i], [y1, a1, b1] = prof[i + 1];
    if (y <= y1) { const t = smooth(clamp((y - y0) / (y1 - y0), 0, 1)); return [lerp(a0, a1, t), lerp(b0, b1, t)]; }
  }
  return [prof[prof.length - 1][1], prof[prof.length - 1][2]];
}

export function statueScholar(k, p, rng, env) {
  const plinth = p.plinth || 0;
  if (plinth > 0) {
    const w = 0.9, hb = plinth;
    k.bbox(ST, -w / 2 - 0.08, 0, -w / 2 - 0.08, w / 2 + 0.08, 0.16, w / 2 + 0.08, 0.02);
    k.bbox('stone_ashlar', -w / 2, 0.16, -w / 2, w / 2, hb - 0.12, w / 2, 0.015);
    k.pushT(0, 0.16, 0);
    ringMould(k, ST, PROF.plinth(1.2), -w / 2, w / 2, -w / 2, w / 2);
    k.pop();
    k.bbox(ST, -w / 2 - 0.07, hb - 0.12, -w / 2 - 0.07, w / 2 + 0.07, hb, w / 2 + 0.07, 0.02);
    // inscription panel with a pointed head (blank: in-world text is Korean, carved letters omitted)
    const arch = pointedArch(0.5, 0.18, 6, -0.25).map(([x, y]) => [x, 0.55 + y]);
    k.prism(ST, [[-0.25, 0.3], [0.25, 0.3], ...arch.slice().reverse()], w / 2, w / 2 + 0.015, { noBack: true });
    k.pushT(0, plinth, 0);
  }
  const ph = rng.float(0, TAU);
  const folds = [[7, rng.float(0, TAU), 1], [11, rng.float(0, TAU), 0.55], [17, rng.float(0, TAU), 0.25]];
  // base slab under the feet
  k.lathe(SS, [[0, 0], [0.42, 0], [0.42, 0.06], [0, 0.06]], { seg: 16, crease: 30 });
  // robe
  const Hr = 1.58, y0 = 0.06;
  k.surf(SS, 36, 18, (u, v) => {
    const a = u * TAU, y = v * Hr;
    const [rx, rz] = robeR(y);
    const amp = 0.04 * Math.pow(1 - Math.min(1, y / 1.1), 1.5) + 0.006 * (y < 1.45 ? 1 : 0);
    let f = 0;
    for (const [n, phi, w] of folds) f += Math.sin(a * n + phi + y * 1.2 * w) * w;
    const r = 1 + f * amp / 0.3;
    // slight forward lean + the back drape falls straighter
    return [Math.sin(a) * rx * r, y0 + y, Math.cos(a) * rz * r + (y / Hr) * 0.03];
  }, { uvFn: (u, v) => [u * 2.2, v * 1.6] });
  // toes
  for (const s of [-1, 1]) k.ell(SS, s * 0.09, y0 + 0.03, 0.3, 0.05, 0.035, 0.08, 8, 5);
  // rope belt + hanging ends + a scroll case on the belt
  k.pushT(0, y0 + 1.0, 0.0);
  k.pushT(0, 0, 0, 0, 0, 0, [1, 1, 0.72]);
  k.torus(SS, 0.225, 0.016, 24, 4);
  k.pop();
  k.tube(SS, [[0.05, 0, 0.15], [0.07, -0.2, 0.17], [0.06, -0.45, 0.19]], 0.012, { seg: 4 });
  k.tube(SS, [[0.08, 0, 0.14], [0.11, -0.25, 0.16], [0.12, -0.38, 0.17]], 0.012, { seg: 4 });
  k.cyl(SS, -0.24, -0.3, 0.02, 0.035, 0.05, 0.035, 8);
  k.pop();
  // hood (raised) + face in shadow
  const hy = y0 + 1.68;
  k.ell(SS, 0, hy, 0.03, 0.085, 0.11, 0.095, 12, 8);            // head
  k.ell(SS, 0, hy - 0.01, 0.12, 0.014, 0.03, 0.02, 5, 4);        // nose
  k.ell(SS, 0, hy - 0.08, 0.09, 0.05, 0.035, 0.04, 8, 5);         // beard / chin
  k.surf(SS, 14, 10, (u, v) => {
    const a = lerp(-0.8 * PI, 0.8 * PI, u) + PI;   // open toward +z
    const t = lerp(-0.55, 1.0, v) * PI / 2;
    const rx = 0.15, ry = 0.17, rz = 0.155;
    const pull = v < 0.3 ? (0.3 - v) * 0.5 : 0;
    return [Math.sin(a) * Math.cos(t) * (rx + pull), hy + 0.02 + Math.sin(t) * ry, Math.cos(a) * Math.cos(t) * rz - 0.02 + (v > 0.9 ? -(v - 0.9) * 0.4 : 0)];
  }, { double: true, uvFn: (u, v) => [u, v] });
  // cowl rolling over the shoulders
  k.pushT(0, y0 + 1.5, 0.0);
  k.pushT(0, 0, 0, 0, 0, 0, [1, 0.45, 0.8]);
  k.torus(SS, 0.17, 0.07, 22, 8);
  k.pop();
  k.pop();
  // arms (wide sleeves) + hands
  const sh = y0 + 1.44;
  const arm = (pts, rs) => k.tube(SS, pts, (t) => rs[0] + (rs[1] - rs[0]) * t, { seg: 10, caps: true });
  const hand = (x, y, z, ry, rx) => { k.pushT(x, y, z, ry, rx); k.ell(SS, 0, 0, 0.035, 0.035, 0.022, 0.07, 8, 5); k.ell(SS, 0.03, 0.01, 0.0, 0.014, 0.014, 0.035, 5, 3); k.pop(); };
  if (p.pose === 'lantern') {
    arm([[0.22, sh, 0], [0.33, sh + 0.12, 0.08], [0.36, sh + 0.32, 0.18], [0.3, sh + 0.52, 0.24]], [0.06, 0.1]);
    hand(0.3, sh + 0.58, 0.24, 0, -PI / 2);
    // hanging lantern (iron + glass + flame)
    const lx = 0.3, ly = sh + 0.36, lz = 0.26;
    k.tube(IR, [[lx, sh + 0.58, lz], [lx, ly + 0.2, lz]], 0.006, { seg: 3 });
    k.lathe(IR, [[0, ly - 0.12], [0.07, ly - 0.12], [0.07, ly - 0.1], [0, ly - 0.1]], { seg: 6, cx: lx, cz: lz, facets: true });
    k.lathe('glass_clear', [[0.06, ly - 0.1], [0.07, ly + 0.08]], { seg: 6, cx: lx, cz: lz, facets: true });
    k.lathe(IR, [[0, ly + 0.08], [0.085, ly + 0.08], [0.03, ly + 0.17], [0, ly + 0.2]], { seg: 6, cx: lx, cz: lz, facets: true });
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; k.tube(IR, [[lx + Math.sin(a) * 0.065, ly - 0.1, lz + Math.cos(a) * 0.065], [lx + Math.sin(a) * 0.075, ly + 0.08, lz + Math.cos(a) * 0.075]], 0.005, { seg: 3 }); }
    candle(k, lx, ly - 0.1, lz, 0.07, 0.015, rng, { kind: 'lantern', pool: false, gain: 0.8 });
    // other arm: closed book held against the hip
    arm([[-0.22, sh, 0], [-0.28, sh - 0.25, 0.02], [-0.22, sh - 0.48, 0.12]], [0.06, 0.1]);
    hand(-0.2, sh - 0.52, 0.16, 0.3, 0);
    k.pushT(-0.2, sh - 0.55, 0.12, 0.3, 0, 0.2);
    k.cbbox(SS, 0, 0.12, 0, 0.06, 0.28, 0.2, 0.008);
    k.pop();
  } else {
    for (const s of [-1, 1]) {
      arm([[s * 0.22, sh, 0], [s * 0.27, sh - 0.22, 0.04], [s * 0.22, sh - 0.3, 0.18], [s * 0.15, sh - 0.27, 0.3]], [0.06, 0.1]);
      hand(s * 0.14, sh - 0.25, 0.33, s * -0.4, -0.5);
    }
    // open book held at chest height, tilted toward the face
    openBook(k, 0, sh - 0.2, 0.37, 0, 0.36, 0.25, 0.05, rng, { cover: SS, rx: -0.75, ribbon: false });
  }
  if (plinth > 0) k.pop();
  const top = plinth + 2.0;
  k.col(-0.42, plinth, -0.4, 0.42, top, 0.42, 'stone', null);
  if (plinth > 0) k.col(-0.53, 0, -0.53, 0.53, plinth, 0.53, 'stone', 'high');
}

// ====================================================== gargoyle (original)
/**
 * The "lantern-drake": a crouching, owl-eyed winged drake on a corbel; horned
 * brow, beaked muzzle with a waterspout throat, folded ribbed wings, tail
 * curled down the wall. Anchor = wall edge; it leans out along local +z.
 */
export function gargoyle(k, p, rng, env) {
  const M = 'stone_statue';
  // corbel block (moulded) projecting from the wall
  k.bbox(ST, -0.24, -0.34, -0.2, 0.24, 0.0, 0.62, 0.02);
  for (let i = 0; i < 3; i++) k.bbox(ST, -0.22 + i * 0.02, -0.34 - (i + 1) * 0.08, -0.2, 0.22 - i * 0.02, -0.34 - i * 0.08, 0.5 - i * 0.14, 0.015);
  // haunches + body leaning out
  for (const s of [-1, 1]) {
    k.ell(M, s * 0.13, 0.15, 0.05, 0.1, 0.13, 0.16, 10, 7);
    // hind feet with claws over the corbel edge
    k.ell(M, s * 0.15, 0.03, 0.2, 0.06, 0.035, 0.09, 8, 5);
    for (let c = -1; c <= 1; c++) k.cyl(M, s * 0.15 + c * 0.025, 0.04, 0.29, 0.012, 0.0, 0.003, 5);
  }
  k.pushT(0, 0.26, 0.2, 0, 0.75);
  k.ell(M, 0, 0, 0, 0.15, 0.24, 0.14, 12, 9);           // torso
  k.pop();
  // forelegs gripping the front edge
  for (const s of [-1, 1]) {
    k.tube(M, [[s * 0.1, 0.34, 0.32], [s * 0.12, 0.2, 0.44], [s * 0.1, 0.04, 0.52]], (t) => 0.045 - t * 0.015, { seg: 7 });
    k.ell(M, s * 0.1, 0.02, 0.55, 0.05, 0.025, 0.06, 7, 4);
    for (let c = -1; c <= 1; c++) {
      k.tube(M, [[s * 0.1 + c * 0.02, 0.02, 0.58], [s * 0.1 + c * 0.022, -0.01, 0.62], [s * 0.1 + c * 0.024, -0.05, 0.625]], (t) => 0.01 * (1 - t) + 0.002, { seg: 4 });
    }
  }
  // neck + head thrust forward and down (owl face, beak, horns, ear fins)
  k.tube(M, [[0, 0.44, 0.3], [0, 0.5, 0.42], [0, 0.48, 0.52]], (t) => 0.09 - t * 0.02, { seg: 9 });
  k.pushT(0, 0.47, 0.6, 0, 0.25);
  k.ell(M, 0, 0, 0, 0.12, 0.11, 0.13, 12, 9);              // skull
  for (const s of [-1, 1]) {
    k.ell(M, s * 0.055, 0.02, 0.1, 0.042, 0.042, 0.03, 8, 6);   // great owl eyes (sockets)
    k.ell(M, s * 0.055, 0.02, 0.118, 0.022, 0.022, 0.014, 6, 4);
    k.ell(M, s * 0.06, 0.07, 0.08, 0.06, 0.016, 0.035, 6, 4);    // brow ridge
    // curled horns sweeping back
    const hp = [];
    for (let i = 0; i <= 10; i++) { const t = i / 10, a = t * 2.4; hp.push([s * (0.08 + t * 0.12), 0.07 + Math.sin(a) * 0.12, -0.02 - (1 - Math.cos(a)) * 0.12]); }
    k.tube(M, hp, (t) => 0.03 * (1 - t) + 0.004, { seg: 6 });
    // ear fins
    k.pushT(s * 0.11, 0.02, -0.04, s * 0.6, 0, s * 0.4);
    k.prism(M, [[0, 0], [0.11, 0.05], [0.13, 0.1], [0.02, 0.04]], -0.006, 0.006);
    k.pop();
  }
  // beaked muzzle with open jaws (waterspout)
  k.lathe(M, [[0, -0.02], [0.05, 0.0], [0.045, 0.06], [0.025, 0.12], [0, 0.15]], { seg: 9, cx: 0, cz: 0 });
  k.pushT(0, -0.02, 0.09, 0, PI / 2 - 0.2);
  k.lathe(M, [[0, 0], [0.055, 0], [0.05, 0.06], [0.03, 0.11], [0.005, 0.15], [0, 0.15]], { seg: 9 });   // upper beak
  k.pop();
  k.pushT(0, -0.07, 0.07, 0, PI / 2 + 0.25);
  k.lathe(M, [[0, 0], [0.045, 0], [0.04, 0.05], [0.02, 0.1], [0, 0.11]], { seg: 8 });                // lower jaw
  k.pop();
  k.pop();
  // folded wings: ribbed membranes along the flanks
  for (const s of [-1, 1]) {
    const tip = [s * 0.22, 0.75, -0.12];
    k.surf(M, 5, 4, (u, v) => {
      const a = [s * 0.13, 0.42, 0.22], b = [s * 0.2, 0.06, -0.02];
      const top = [lerp(a[0], tip[0], u), lerp(a[1], tip[1], u), lerp(a[2], tip[2], u)];
      const bot = [lerp(b[0], tip[0], u * u), lerp(b[1], tip[1], u * u), lerp(b[2], tip[2], u * u)];
      const scal = 0.03 * Math.sin(v * PI) * Math.sin(u * PI * 3);
      return [lerp(top[0], bot[0], v) + s * (0.03 + scal), lerp(top[1], bot[1], v), lerp(top[2], bot[2], v)];
    }, { double: true, uvFn: (u, v) => [u, v] });
    k.tube(M, [[s * 0.13, 0.42, 0.22], [s * 0.2, 0.62, 0.05], tip], 0.025, { seg: 6 });
    for (let r = 1; r <= 3; r++) {
      const t = r / 4;
      k.tube(M, [[s * 0.16, 0.5 + t * 0.15, 0.12 - t * 0.12], [s * 0.21, 0.06 + t * 0.4, -0.02 - t * 0.06]], 0.012, { seg: 4 });
    }
  }
  // tail curling down the wall face
  const tp = [];
  for (let i = 0; i <= 14; i++) { const t = i / 14; tp.push([Math.sin(t * 5) * 0.06, 0.1 - t * 0.7, -0.05 - t * 0.12]); }
  k.tube(M, tp, (t) => 0.06 * (1 - t) + 0.008, { seg: 6 });
}

// =================================================================== orrery
/**
 * Hero prop on the library dais: stone drum with scrolled legs, a horizon
 * table, a gilt sun in armillary rings, six planets on arms turning at
 * different rates (ctx.time), a moon on its own arm, a zodiac ring.
 */
export function orrery(k, p, rng, env) {
  const R = Math.min(2.2, p.radius || 2.2);
  // base drum + legs
  k.lathe(ST, [[0, 0], [0.78, 0], [0.78, 0.1], [0.7, 0.14], [0.6, 0.18], [0.55, 0.5], [0.62, 0.54], [0.64, 0.6], [0.4, 0.66], [0, 0.66]], { seg: 8, facets: true, phase: PI / 8, crease: 25 });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + PI / 4;
    k.pushT(0, 0, 0, a);
    k.tube(BR, spiral(0.0, 0.35, 0.22, 0.04, 1.1, 18, -PI / 2, 0).map(([x, y]) => [0, y, 0.6 + x * 0.6 + 0.12]), 0.018, { seg: 5 });
    k.pop();
  }
  // column + horizon table with zodiac plaques
  const yt = 0.98;
  k.lathe(BR, [[0, 0.66], [0.22, 0.66], [0.2, 0.72], [0.1, 0.8], [0.08, yt - 0.04], [0.14, yt], [0, yt]], { seg: 14, crease: 40 });
  k.lathe(BR, [[0.0, yt], [1.0, yt], [1.04, yt + 0.02], [1.04, yt + 0.05], [0.98, yt + 0.06], [0.0, yt + 0.06]], { seg: 40, crease: 30 });
  k.lathe(IR, [[0.94, yt + 0.06], [0.96, yt + 0.065], [0.98, yt + 0.06]], { seg: 40 });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    k.pushT(Math.sin(a) * 0.86, yt + 0.062, Math.cos(a) * 0.86, a);
    k.cbbox(GL, 0, 0.003, 0, 0.12, 0.006, 0.07, 0.002);
    k.pop();
  }
  k.cyl(BR, 0, yt, 0, 0.05, 1.75, 0.035, 10);
  // the sun (gilt) + armillary meridians (turning slowly)
  const ys = 1.75;
  k.ell(GL, 0, ys, 0, 0.24, 0.24, 0.24, 20, 14);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU;
    k.pushT(0, ys, 0, a);
    k.cyl(GL, 0, 0.22, 0, 0.012, 0.36, 0.0, 4, { noBottom: true });
    k.pop();
  }
  k.fxQuad('arcane', mat(0, ys - 0.85, 0, 0, 0, 0, 1.7, 1.7, 1), 1, [1.0, 0.72, 0.36]);
  k.dynPart(mat(0, ys, 0), (d) => {
    for (const [tilt, rr] of [[0.41, 0.46], [0.41 + PI / 2, 0.44]]) {
      d.pushT(0, 0, 0, tilt, 0, 0);
      d.pushT(0, 0, 0, 0, PI / 2);
      d.torus(BR, rr, 0.012, 40, 4);
      d.pop();
      d.pop();
    }
    d.pushT(0, 0, 0, 0, 0, 0.41);
    d.torus(GL, 0.5, 0.009, 40, 3);
    d.pop();
  }, { rate: 0.06, name: 'armillary' });
  // planets
  const planets = [
    { r: 0.62, y: 1.72, s: 0.06, m: BR, rate: 0.42 },
    { r: 0.86, y: 1.78, s: 0.08, m: 'stone_column', rate: 0.31 },
    { r: 1.1, y: 1.7, s: 0.09, m: 'glass_stained', rate: 0.24, moon: true },
    { r: 1.38, y: 1.82, s: 0.07, m: IR, rate: 0.17 },
    { r: 1.66, y: 1.76, s: 0.15, m: GL, rate: 0.11, rings: true },
    { r: Math.min(R - 0.25, 1.94), y: 1.68, s: 0.11, m: 'stone_statue', rate: 0.07 },
  ];
  planets.forEach((pl, i) => {
    const ya = yt + 0.12 + i * 0.07;
    k.dynPart(mat(0, 0, 0), (d) => {
      // collar on the column + arm + upright to the planet
      d.lathe(BR, [[0.045, ya - 0.02], [0.07, ya - 0.015], [0.07, ya + 0.015], [0.045, ya + 0.02]], { seg: 12 });
      d.tube(BR, [[0.06, ya, 0], [pl.r * 0.5, ya + 0.02, 0], [pl.r, ya, 0]], 0.011, { seg: 5 });
      d.tube(BR, [[pl.r, ya, 0], [pl.r, pl.y - pl.s, 0]], 0.008, { seg: 5 });
      d.lathe(BR, [[0, ya - 0.02], [0.02, ya - 0.02], [0.02, ya + 0.02], [0, ya + 0.02]], { seg: 8, cx: pl.r });
      d.ell(pl.m, pl.r, pl.y, 0, pl.s, pl.s, pl.s, 16, 11);
      if (pl.rings) {
        d.pushT(pl.r, pl.y, 0, 0.3, 0.45);
        d.torus(BR, pl.s * 1.7, 0.01, 32, 3);
        d.torus(GL, pl.s * 1.95, 0.006, 32, 3);
        d.pop();
      }
      if (pl.moon) {
        d.dynPart(mat(pl.r, pl.y, 0), (mm) => {
          mm.tube(BR, [[0, 0, 0], [0.2, 0.04, 0]], 0.005, { seg: 4 });
          mm.ell('metal_iron', 0.2, 0.04, 0, 0.03, 0.03, 0.03, 10, 7);
        }, { rate: 1.1, name: 'moon' });
      }
    }, { rate: pl.rate, phase: rng.float(0, TAU), name: 'planet' + i });
  });
  // outer zodiac ring on three gilt struts (static)
  const yz = 1.75, Rz = Math.min(R - 0.1, 2.05);
  k.pushT(0, yz, 0, 0, 0.12);
  k.torus(IR, Rz, 0.022, 64, 5);
  k.torus(BR, Rz - 0.05, 0.01, 64, 3);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    k.pushT(Math.sin(a) * (Rz - 0.025), 0, Math.cos(a) * (Rz - 0.025), a);
    k.cbbox(GL, 0, 0, 0, 0.1, 0.07, 0.01, 0.003);
    k.pop();
  }
  k.pop();
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + PI / 3;
    const pts = [];
    for (let j = 0; j <= 10; j++) { const t = j / 10; pts.push([Math.sin(a) * lerp(0.7, Rz, t), lerp(0.55, yz + Math.sin(a) * 0.12 * 0 - 0.02, Math.pow(t, 0.6)), Math.cos(a) * lerp(0.7, Rz, t)]); }
    k.tube(BR, pts, (t) => 0.025 - t * 0.01, { seg: 6 });
  }
  k.col(-0.78, 0, -0.78, 0.78, 1.8, 0.78, 'stone', 'high');
}
