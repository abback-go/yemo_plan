// OWNER: props. Fire carriers: desk candles, floor candelabra, chandeliers
// (iron corona, small corona, hanging lantern), wall torches, courtyard
// braziers, lantern posts. Each emits its flame billboards through k.flame()
// so the global FX mesh and ctx.props.flames see them; the LIGHT belongs to
// lighting (flames are placed where lighting's FIX offsets put its lights).
import { TAU, lerp, spiral } from '../lib/kit.js';
import { mat, flatQuad, candle, candleCup, turned, finial, pointedArch } from './common.js';

const PI = Math.PI;
const IR = 'metal_iron', BR = 'metal_brass', GL = 'metal_gold_leaf';

// ================================================================ candles
/** Desk / lectern candle group. Anchor = top of the surface. Flames 0.25-0.37 up. */
export function candles(k, p, rng, env) {
  const style = p.style ?? rng.int(0, 2);
  if (style === 0) {
    // three-branch brass table candelabrum
    k.lathe(BR, [[0, 0], [0.075, 0], [0.078, 0.008], [0.06, 0.016], [0.03, 0.03], [0.016, 0.05], [0.014, 0.1], [0.024, 0.11], [0.014, 0.12], [0.012, 0.17], [0.02, 0.18], [0, 0.185]], { seg: 10, crease: 45 });
    const ry = rng.float(0, PI);
    k.pushT(0, 0, 0, ry);
    for (const s of [-1, 1]) {
      const pts = [];
      for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push([s * t * 0.12, 0.175 + Math.sin(t * PI) * 0.025 - t * t * 0.01, 0]); }
      k.tube(BR, pts, 0.0065, { seg: 5 });
      const cy = candleCup(k, BR, s * 0.12, 0.168, 0, 0.032, 8);
      candle(k, s * 0.12, cy, 0, rng.float(0.09, 0.13), 0.017, rng, { seg: 8, drips: rng.int(0, 2) });
    }
    const cy = candleCup(k, BR, 0, 0.185, 0, 0.036, 8);
    candle(k, 0, cy, 0, rng.float(0.11, 0.15), 0.019, rng, { seg: 8, drips: rng.int(1, 2) });
    k.pop();
  } else if (style === 1) {
    // pillar candles on a pewter tray, puddled wax
    k.lathe(IR, [[0, 0], [0.17, 0], [0.18, 0.01], [0.175, 0.016], [0.16, 0.012], [0, 0.012]], { seg: 14, crease: 40 });
    const n = rng.int(3, 5);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rng.float(-0.3, 0.3), r = i === 0 ? 0 : rng.float(0.07, 0.11);
      const x = Math.sin(a) * r, z = Math.cos(a) * r;
      candle(k, x, 0.012, z, i === 0 ? rng.float(0.22, 0.3) : rng.float(0.1, 0.22), rng.float(0.026, 0.038), rng, { seg: 10, drips: rng.int(1, 3) });
    }
  } else {
    // two chambersticks + a stub
    for (const [x, z, h] of [[-0.07, 0.02, rng.float(0.16, 0.24)], [0.08, -0.03, rng.float(0.12, 0.2)]]) {
      k.lathe(BR, [[0, 0], [0.065, 0], [0.068, 0.012], [0.05, 0.014], [0.014, 0.02], [0.012, 0.06], [0.02, 0.07], [0, 0.072]], { seg: 10, cx: x, cz: z, crease: 45 });
      k.pushT(x, 0.006, z, rng.float(0, TAU));
      k.tube(BR, [[0.06, 0.004, 0], [0.085, 0.02, 0], [0.08, 0.04, 0]], 0.005, { seg: 5 });
      k.pop();
      const cy = candleCup(k, BR, x, 0.07, z, 0.03, 8);
      candle(k, x, cy, z, h, 0.018, rng, { seg: 8, drips: rng.int(1, 2) });
    }
    candle(k, 0.02, 0, 0.1, rng.float(0.04, 0.07), 0.024, rng, { seg: 8, drips: 2 });
  }
}

// ============================================================= candelabra
/** Tall floor-standing iron candle-tree (height param, default 2.2). */
export function candelabra(k, p, rng, env) {
  const H = p.height || 2.2;
  // tripod feet with scrolled toes
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU;
    k.pushT(0, 0, 0, a);
    const pts = [[0, 0.28, 0], [0, 0.2, 0.08], [0, 0.1, 0.2], [0, 0.05, 0.3], [0, 0.04, 0.36]];
    k.tube(IR, pts, (t) => 0.024 - t * 0.008, { seg: 6 });
    k.tube(IR, spiral(0, 0.06, 0.04, 0.012, 1.4, 14, -PI / 2, 0).map(([x, y]) => [0, y, 0.36 + x]), 0.01, { seg: 5 });
    k.ell(IR, 0, 0.02, 0.35, 0.035, 0.02, 0.05, 6, 4);
    k.pop();
  }
  // shaft with knops and a twisted section
  k.lathe(IR, [[0, 0.24], [0.07, 0.24], [0.08, 0.27], [0.05, 0.32], [0.032, 0.36], [0.03, 0.5], [0.05, 0.54], [0.03, 0.58]], { seg: 10, crease: 45 });
  const tw0 = 0.58, tw1 = H * 0.62;
  for (let s = 0; s < 4; s++) {
    const pts = [];
    for (let i = 0; i <= 20; i++) { const t = i / 20, a = s * (TAU / 4) + t * 4 * TAU; pts.push([Math.sin(a) * 0.017, lerp(tw0, tw1, t), Math.cos(a) * 0.017]); }
    k.tube(IR, pts, 0.009, { seg: 3 });
  }
  k.lathe(IR, [[0, tw1], [0.05, tw1], [0.06, tw1 + 0.04], [0.035, tw1 + 0.08], [0.028, tw1 + 0.12], [0.026, H - 0.3], [0.045, H - 0.27], [0.03, H - 0.23], [0, H - 0.23]], { seg: 10, crease: 45 });
  // drip pan + crown of arms
  const yA = H - 0.2;
  k.lathe(IR, [[0, yA - 0.03], [0.04, yA - 0.03], [0.2, yA], [0.21, yA + 0.012], [0.19, yA + 0.008], [0.04, yA - 0.012], [0, yA - 0.012]], { seg: 16, crease: 35 });
  const n = p.arms || 6;
  const R = 0.3;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + PI / n;
    k.pushT(0, 0, 0, a);
    const pts = [];
    for (let j = 0; j <= 10; j++) { const t = j / 10; pts.push([0, yA + 0.02 - Math.sin(t * PI) * 0.09 + t * 0.06, 0.03 + t * (R - 0.03)]); }
    k.tube(IR, pts, 0.011, { seg: 5 });
    // little scroll under each arm
    k.tube(IR, spiral(0.16, yA - 0.03, 0.035, 0.008, 1.2, 12, 0, 0).map(([x, y]) => [0, y, x]), 0.006, { seg: 4 });
    const cy = candleCup(k, IR, 0, yA + 0.08, R, 0.045, 10);
    candle(k, 0, cy, R, rng.float(0.12, 0.2), 0.024, rng, { seg: 7, drips: rng.int(1, 2) });
    k.pop();
  }
  // centre candle on a pricket
  k.lathe(IR, [[0, yA], [0.022, yA], [0.02, yA + 0.12], [0.03, yA + 0.14], [0, yA + 0.15]], { seg: 8 });
  const cy = candleCup(k, IR, 0, yA + 0.15, 0, 0.05, 10);
  candle(k, 0, cy, 0, rng.float(0.18, 0.24), 0.03, rng, { drips: 4 });
  k.col(-0.3, 0, -0.3, 0.3, H, 0.3, 'metal', null);
}

// ============================================================= chandelier
function chain(k, y0, y1, link = 0.11, r = 0.012) {
  const n = Math.max(1, Math.floor((y1 - y0) / (link * 0.8)));
  const step = (y1 - y0) / n, sx = link / (2 * (0.04 + r));
  for (let i = 0; i < n; i++) {
    // elongated ring in a vertical plane, alternate links turned 90°
    k.pushT(0, y0 + (i + 0.5) * step, 0, (i % 2) * PI / 2, 0, PI / 2, [sx, 1, 1]);
    k.torus(IR, 0.04, r, 5, 3);
    k.pop();
  }
}

/**
 * Chandelier. The anchor is the hub hook; the body hangs below it and the
 * chain rises `chain` WORLD metres (divided by the anchor scale). Flames are
 * placed so they land 0.35 world m below the anchor (lighting FIX lift) —
 * or 0.12 m for the hanging-lantern style.
 */
export function chandelier(k, p, rng, env) {
  const s = env.scale || 1;
  const chainL = (p.chain ?? 1.5) / s;
  // long chains use heavier, longer links (fewer of them)
  if (chainL > 0.05) chain(k, 0.12, 0.12 + chainL, chainL > 8 ? 0.3 : chainL > 4 ? 0.19 : 0.11, chainL > 8 ? 0.026 : chainL > 4 ? 0.02 : 0.014);
  if (p.style === 'lantern') return hangingLantern(k, p, rng, s);
  const small = p.size === 'small';
  const tiers = p.tiers ?? (small ? 1 : 2);
  const flameY = -0.35 / s;
  const R = small ? 0.95 : tiers > 1 ? 1.65 : 1.2;
  const nC = small ? 8 : tiers > 1 ? 16 : 10;
  const cH = small ? 0.16 : 0.2, cupH = 0.03;
  const yR = flameY - cH - cupH - 0.004;
  // hub: hook, crown boss, shaft, pendant with finial
  k.torus(IR, 0.05, 0.012, 10, 4, { y: 0.1 });
  k.lathe(IR, [[0, 0.04], [0.06, 0.04], [0.09, 0.0], [0.07, -0.06], [0.045, -0.08], [0.04, yR + 0.2], [0.08, yR + 0.12], [0.11, yR + 0.04], [0.11, yR - 0.02], [0.07, yR - 0.1], [0.05, yR - 0.22], [0.08, yR - 0.3], [0.04, yR - 0.4], [0.015, yR - 0.55], [0, yR - 0.62]], { seg: 9, crease: 40 });
  // main ring with gothic cresting (fleur spikes between the candles)
  k.torus(IR, R, 0.028, 32, 4, { y: yR });
  k.torus(IR, R * 0.96, 0.014, 28, 3, { y: yR - 0.08 });
  for (let i = 0; i < nC; i++) {
    const a = (i / nC) * TAU;
    // vertical bars binding both hoops + trefoil spikes between candles
    k.pushT(0, 0, 0, a);
    k.tube(IR, [[0, yR - 0.08, R * 0.96], [0, yR, R]], 0.01, { seg: 4 });
    const cy = candleCup(k, IR, 0, yR + 0.012, R, 0.05, 6, true);
    candle(k, 0, cy, R, cH * rng.float(0.8, 1.1), 0.022, rng, { lite: true, drips: rng.int(0, 1) });
    k.pushT(0, 0, 0, PI / nC);
    k.cyl(IR, 0, yR, R, 0.009, yR + 0.16, 0.002, 4, { noBottom: true });
    if (small) k.ell(IR, 0, yR + 0.07, R, 0.03, 0.02, 0.006, 5, 3);
    k.pop();
    k.pop();
  }
  // suspension arms: curved S-arms from the shaft to the ring, and rods to the hook
  const nArm = small ? 4 : 6;
  for (let i = 0; i < nArm; i++) {
    const a = (i / nArm) * TAU + PI / nC;
    k.pushT(0, 0, 0, a);
    const pts = [];
    for (let j = 0; j <= 9; j++) { const t = j / 9; pts.push([0, yR - 0.12 + Math.sin(t * PI) * -0.14 + t * 0.12, 0.08 + t * (R * 0.96 - 0.08)]); }
    k.tube(IR, pts, 0.016, { seg: 4 });
    k.tube(IR, spiral(R * 0.45, yR - 0.06, 0.07, 0.012, 1.25, 10, PI, 0).map(([x, y]) => [0, y, x]), 0.008, { seg: 3 });
    k.tube(IR, [[0, -0.03, 0.04], [0, yR + 0.02, R * 0.98]], 0.007, { seg: 4 });
    k.pop();
  }
  // upper tier
  if (tiers > 1) {
    const R2 = R * 0.52, y2 = yR + 0.55, n2 = 8;
    k.torus(IR, R2, 0.022, 24, 4, { y: y2 });
    for (let i = 0; i < n2; i++) {
      const a = (i / n2) * TAU + PI / n2;
      k.pushT(0, 0, 0, a);
      k.tube(IR, [[0, y2 - 0.22, 0.05], [0, y2 - 0.1, R2 * 0.6], [0, y2, R2]], 0.012, { seg: 4 });
      const cy = candleCup(k, IR, 0, y2 + 0.01, R2, 0.045, 6, true);
      candle(k, 0, cy, R2, cH * rng.float(0.8, 1.05), 0.02, rng, { lite: true, drips: rng.int(0, 1) });
      k.pop();
    }
  }
}

function hangingLantern(k, p, rng, s) {
  // hexagonal iron lantern with glass panes and a pointed cap; flame at -0.12 world
  const fy = -0.12 / s;
  const y0 = fy - 0.36, y1 = fy + 0.3, R = 0.27, n = 6;
  k.torus(IR, 0.06, 0.014, 10, 4, { y: 0.1 });
  k.lathe(IR, [[0, y0 - 0.1], [0.03, y0 - 0.1], [0.1, y0 - 0.04], [R + 0.04, y0], [R + 0.04, y0 + 0.04], [R, y0 + 0.05], [0, y0 + 0.05]], { seg: n, facets: true, phase: PI / n, crease: 20 });
  k.lathe(IR, [[0, y1 - 0.02], [R + 0.05, y1 - 0.02], [R + 0.06, y1 + 0.03], [R * 0.6, y1 + 0.16], [0.07, y1 + 0.3], [0.04, y1 + 0.36], [0.06, y1 + 0.4], [0, y1 + 0.44]], { seg: n, facets: true, phase: PI / n, crease: 20 });
  finial(k, IR, 0, y1 + 0.42, 0, 2.2, 6);
  k.lathe('glass_clear', [[R * 0.97, y0 + 0.05], [R * 0.97, y1 - 0.02]], { seg: n, facets: true, phase: PI / n, uRep: 2, vScale: 2 });
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    k.tube(IR, [[Math.sin(a) * R, y0 + 0.04, Math.cos(a) * R], [Math.sin(a) * R, y1, Math.cos(a) * R]], 0.016, { seg: 4 });
    // pointed-arch tracery on each pane
    k.pushT(Math.sin(a + PI / n) * R * 0.98, 0, Math.cos(a + PI / n) * R * 0.98, a + PI / n);
    const w = 2 * R * Math.sin(PI / n) * 0.9;
    const arch = pointedArch(w * 0.8, w * 0.5, 6, -w * 0.4).map(([x, y]) => [x, y1 - 0.2 + y * 0.6, 0.004]);
    k.tube(IR, arch, 0.006, { seg: 3 });
    k.pop();
  }
  // candle inside
  k.lathe(IR, [[0, y0 + 0.05], [0.05, y0 + 0.05], [0.05, y0 + 0.08], [0.03, y0 + 0.08], [0.02, y0 + 0.12], [0, y0 + 0.12]], { seg: 8 });
  candle(k, 0, y0 + 0.12, 0, fy - (y0 + 0.12) - 0.012, 0.024, rng, { kind: 'lantern', fs: 1.3 });
  // chains to the corners of the cap
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU;
    k.tube(IR, [[0, 0.08, 0], [Math.sin(a) * 0.08, y1 + 0.34, Math.cos(a) * 0.08]], 0.006, { seg: 3 });
  }
}

// ============================================================ wall torch
/** Wall torch in an iron bracket. Anchor = wall face, local +z out of the wall. */
export function sconceTorch(k, p, rng, env) {
  // gothic back plate (shield with pointed head)
  const plate = [[-0.075, -0.22], [0.075, -0.22], [0.075, 0.08], [0, 0.2], [-0.075, 0.08]];
  k.prism(IR, plate, 0.0, 0.018, { noBack: true });
  k.prism(IR, plate.map(([x, y]) => [x * 0.7, y * 0.8 + 0.01]), 0.018, 0.026, { noBack: true });
  for (const y of [-0.16, 0.06]) k.ell(IR, 0, y, 0.028, 0.012, 0.012, 0.008, 6, 3);
  // bracket: arm out, ring, and a scroll brace below
  const ringZ = 0.36, ringY = -0.02;
  k.tube(IR, [[0, -0.05, 0.02], [0, -0.06, 0.15], [0, -0.04, 0.28], [0, ringY - 0.05, ringZ - 0.05]], 0.014, { seg: 5 });
  k.tube(IR, spiral(0, -0.12, 0.08, 0.015, 1.1, 14, PI * 0.5, 0).map(([x, y]) => [0, y, 0.04 + Math.abs(x) * 1.6 + (y + 0.12) * 0.3]), 0.009, { seg: 4 });
  k.pushT(0, ringY, ringZ, 0, 0.26);
  k.torus(IR, 0.05, 0.011, 12, 4);
  k.torus(IR, 0.055, 0.008, 12, 3, { y: -0.12 });
  for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + PI / 4; k.tube(IR, [[Math.sin(a) * 0.05, 0, Math.cos(a) * 0.05], [Math.sin(a) * 0.055, -0.12, Math.cos(a) * 0.055]], 0.006, { seg: 3 }); }
  // the torch: tapered shaft, bound head
  k.cyl('wood_dark', 0, -0.42, 0, 0.022, 0.02, 0.034, 7);
  k.lathe('wood_door', [[0.034, 0.02], [0.05, 0.03], [0.056, 0.08], [0.052, 0.14], [0.04, 0.17], [0, 0.175]], { seg: 9, crease: 50 });
  k.lathe('coals', [[0.045, 0.15], [0.03, 0.18], [0, 0.185]], { seg: 9 });
  for (const y of [0.04, 0.12]) k.torus(IR, 0.055, 0.006, 10, 3, { y });
  k.flame(0, 0.15, 0, 'torch', 0.2, 0.46, 1);
  k.pop();
}

// ================================================================ brazier
/** Courtyard brazier: tripod legs, iron bowl, glowing coal bed, flames. */
export function brazier(k, p, rng, env) {
  const yB = 0.72, R = 0.44;
  // legs with claw feet and a stretcher ring
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + PI / 6;
    k.pushT(0, 0, 0, a);
    const pts = [[0, yB + 0.04, 0.3], [0, yB - 0.15, 0.36], [0, 0.4, 0.38], [0, 0.16, 0.42], [0, 0.04, 0.47]];
    k.tube(IR, pts, (t) => 0.032 - t * 0.01, { seg: 6 });
    for (const da of [-0.35, 0, 0.35]) k.pushT(0, 0.02, 0.47, da), k.ell(IR, 0, 0, 0.04, 0.016, 0.014, 0.045, 5, 3), k.pop();
    k.tube(IR, spiral(0.0, 0.5, 0.07, 0.015, 1.3, 14, PI, 0).map(([x, y]) => [0, y, 0.37 - x]), 0.01, { seg: 4 });
    k.pop();
  }
  k.torus(IR, 0.33, 0.016, 24, 4, { y: 0.34 });
  // bowl with rolled rim and crenellated cresting
  k.lathe(IR, [[0, yB - 0.08], [0.16, yB - 0.08], [0.3, yB - 0.02], [R, yB + 0.12], [R + 0.03, yB + 0.24], [R + 0.05, yB + 0.26], [R + 0.03, yB + 0.28], [R - 0.02, yB + 0.26], [R - 0.05, yB + 0.14], [0.2, yB + 0.02], [0, yB + 0.0]], { seg: 20, crease: 45 });
  const nC = 12;
  for (let i = 0; i < nC; i++) {
    const a = (i / nC) * TAU;
    k.pushT(Math.sin(a) * (R + 0.035), yB + 0.27, Math.cos(a) * (R + 0.035), a);
    k.prism(IR, [[-0.04, 0], [0.04, 0], [0.04, 0.05], [0, 0.1], [-0.04, 0.05]], -0.008, 0.008);
    k.pop();
  }
  // band of studs
  for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU; k.ell(IR, Math.sin(a) * (R + 0.012), yB + 0.15, Math.cos(a) * (R + 0.012), 0.012, 0.012, 0.012, 5, 3); }
  // coal mound + charred logs
  const top = yB + 0.24;
  const coal = [];
  for (let i = 0; i <= 8; i++) { const t = i / 8; coal.push([R - 0.04 - t * (R - 0.04), yB + 0.15 + Math.sin(t * PI * 0.5) * 0.12]); }
  k.lathe('coals', [...coal], { seg: 18 });
  for (let i = 0; i < 4; i++) {
    const a = rng.float(0, TAU), r = rng.float(0.05, 0.2);
    k.pushT(Math.sin(a) * r, top - 0.03, Math.cos(a) * r, rng.float(0, TAU), 0, rng.float(-0.3, 0.3));
    k.cyl('coals', -0.16, 0, 0, 0.035, 0.16, 0.03, 6);
    k.pop();
  }
  k.fxQuad('ember', flatQuad(0, top - 0.02, 0, R * 1.7, R * 1.7), 1.2);
  // flames: a central tall tongue + smaller ones around it
  k.flame(0, top - 0.06, 0, 'brazier', 0.5, 1.0, 1.1);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + rng.float(-0.4, 0.4), r = rng.float(0.14, 0.22);
    k.flame(Math.sin(a) * r, top - 0.06, Math.cos(a) * r, 'brazier', rng.float(0.26, 0.36), rng.float(0.5, 0.75), 0.8);
  }
  k.col(-0.45, 0, -0.45, 0.45, yB + 0.28, 0.45, 'metal', 'low');
}

// =========================================================== lantern post
/** Courtyard lantern post (iron, 3.3 m); flame at 2.98 m (lighting anchor 3.1 - 0.12). */
export function lanternPost(k, p, rng, env) {
  // stone footing + iron base
  k.lathe('stone_trim', [[0, 0], [0.32, 0], [0.32, 0.18], [0.26, 0.22], [0.22, 0.24], [0, 0.24]], { seg: 8, facets: true, phase: PI / 8, crease: 20 });
  k.lathe(IR, [[0, 0.24], [0.17, 0.24], [0.17, 0.3], [0.12, 0.36], [0.1, 0.5], [0.075, 0.56], [0.07, 0.62]], { seg: 8, facets: true, phase: PI / 8, crease: 30 });
  // fluted shaft (facets) with collars
  k.lathe(IR, [[0.065, 0.62], [0.06, 1.4], [0.055, 2.3], [0.05, 2.6]], { seg: 8, facets: true, phase: PI / 8 });
  for (const y of [0.62, 1.4, 2.3]) k.lathe(IR, [[0.065, y - 0.03], [0.085, y - 0.02], [0.085, y + 0.02], [0.065, y + 0.03]], { seg: 8, facets: true, phase: PI / 8 });
  k.lathe(IR, [[0.05, 2.6], [0.1, 2.66], [0.12, 2.7], [0.06, 2.74], [0, 2.75]], { seg: 10 });
  // scroll brackets under the lantern
  for (let i = 0; i < 4; i++) {
    k.pushT(0, 0, 0, (i / 4) * TAU + PI / 4);
    k.tube(IR, spiral(0, 2.55, 0.09, 0.015, 1.1, 14, -PI / 2, 0).map(([x, y]) => [0, y, 0.05 + Math.abs(x)]), 0.01, { seg: 4 });
    k.pop();
  }
  // lantern (square, tapered) with glass, flame at 2.98
  const y0 = 2.75, y1 = 3.2, rb = 0.15, rt = 0.19;
  k.lathe(IR, [[0, y0], [rb + 0.03, y0], [rb + 0.03, y0 + 0.05], [0, y0 + 0.05]], { seg: 4, facets: true, phase: PI / 4, crease: 20 });
  k.lathe('glass_clear', [[rb, y0 + 0.05], [rt, y1]], { seg: 4, facets: true, phase: PI / 4, uRep: 1.4, vScale: 2 });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + PI / 4, c = Math.cos(a), s = Math.sin(a);
    k.tube(IR, [[s * rb * 1.41, y0 + 0.05, c * rb * 1.41], [s * rt * 1.41, y1, c * rt * 1.41]], 0.012, { seg: 4 });
  }
  k.lathe(IR, [[0, y1], [rt + 0.05, y1], [rt + 0.06, y1 + 0.04], [0.1, y1 + 0.16], [0.03, y1 + 0.26], [0, y1 + 0.27]], { seg: 4, facets: true, phase: PI / 4, crease: 20 });
  finial(k, IR, 0, y1 + 0.25, 0, 1.4, 6);
  k.lathe(IR, [[0, y0 + 0.05], [0.04, y0 + 0.05], [0.03, y0 + 0.09], [0, y0 + 0.09]], { seg: 8 });
  candle(k, 0, y0 + 0.09, 0, 2.98 - 0.075 - (y0 + 0.09), 0.026, rng, { kind: 'lantern', fs: 1.4, pool: false });
  k.col(-0.2, 0, -0.2, 0.2, 3.3, 0.2, 'metal', null);
}
