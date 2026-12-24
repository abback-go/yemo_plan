// OWNER: ai. 창백한 망령 (pale wraith): a floating hooded spectre bound by the
// Ashen Covenant. Translucent fresnel robe whose hem and sleeves fray into
// drifting tatters, long ribbons that trail behind its motion (vertex flutter
// in the ghost shader driven by aCloth + aiDrift), a deep empty cowl with two
// cold eyes, spectral hooked claws and a broken shackle on the left wrist.
//
// r1: the cowl interior is a depth-faded void (ghost mode 2: inward-facing
// lining + a recessed core, black where you look straight in, melting at
// grazing angles) with the eyes ~9 cm behind the rim; the hands are ghost
// material (40-60 % alpha, fresnel, cold tint) joined to the sleeves by
// tapered wisps (no wrist cylinders); drooping sleeve drapes; 26 mist wisps
// (ghost mode 3) peel off the hem.
import * as THREE from 'three';
import { RigTemplate } from '../kit/rig.js';
import { Builder, loft, ellipsoid, tube, sheet, merge, M, TAU, smooth01, fbm } from '../kit/geo.js';
import { byY, ringsAlong, clawGeo, v3 } from './common.js';
import { glowTag, GLOWM } from './common.js';

export const BONES = [
  ['root', null, [0, 0, 0]],
  ['hips', 'root', [0, 0.95, 0]],
  ['spine', 'hips', [0, 1.25, 0]],
  ['chest', 'spine', [0, 1.5, 0]],
  ['neck', 'chest', [0, 1.72, -0.01]],
  ['head', 'neck', [0, 1.82, -0.03]],
  ['upperarm_l', 'chest', [-0.2, 1.62, 0]],
  ['forearm_l', 'upperarm_l', [-0.26, 1.33, 0.0]],
  ['hand_l', 'forearm_l', [-0.29, 1.05, 0.0]],
  ['upperarm_r', 'chest', [0.2, 1.62, 0]],
  ['forearm_r', 'upperarm_r', [0.26, 1.33, 0.0]],
  ['hand_r', 'forearm_r', [0.29, 1.05, 0.0]],
  ['tail1', 'hips', [0, 0.62, 0.03]],
  ['tail2', 'tail1', [0, 0.3, 0.08]],
];

const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const ROBE = [0.22, 0.27, 0.36], HOOD = [0.15, 0.18, 0.25], VOID = [0.0, 0.0, 0.004], IRON = [0.12, 0.12, 0.13];
// ghost aMat: x roughness, y opacity multiplier, z extra rim emission, w tatter/inner-dark enable
// w: 0 plain fresnel, 1 tattered/eroding, 2 void (black, inverse fresnel), 3 mist wisp
const G_ROBE = [0.7, 0.95, 0.0, 1], G_HOOD = [0.7, 1.25, 0.05, 0], G_RIB = [0.7, 0.8, 0.12, 1];
const G_RIM = [0.7, 2.2, 0.08, 0], G_HAND = [0.6, 4.0, 0.0, 0], G_WRIST = [0.7, 2.2, 0.0, 0], G_MIST = [0.7, 0.9, 0.0, 3];
const HAND = [0.24, 0.3, 0.42];
const flip = (g) => { const ix = g.index.array; for (let k = 0; k < ix.length; k += 3) { const t = ix[k + 1]; ix[k + 1] = ix[k + 2]; ix[k + 2] = t; } const n = g.attributes.normal.array; for (let k = 0; k < n.length; k++) n[k] = -n[k]; return g; };

export function buildWraith() {
  const tpl = new RigTemplate(BONES);
  const R = (n) => tpl.rest(n).clone();
  const b = new Builder(tpl.names);
  const bodyW = byY([[0.12, 'tail2'], [0.38, 'tail2'], [0.66, 'tail1'], [0.92, 'hips'], [1.2, 'spine'], [1.46, 'chest'], [1.7, 'chest'], [1.8, 'neck']]);

  // ---------------------------------------------------------------- robe (single translucent layer, frays at the hem)
  {
    const rows = [
      [1.66, 0.13, 0.11, 0], [1.6, 0.21, 0.15, 0], [1.5, 0.235, 0.17, 0], [1.36, 0.225, 0.17, 0], [1.2, 0.215, 0.165, 0.01],
      [1.04, 0.225, 0.175, 0.02], [0.88, 0.25, 0.2, 0.03], [0.72, 0.28, 0.225, 0.05], [0.56, 0.31, 0.25, 0.07], [0.4, 0.33, 0.27, 0.09],
      [0.26, 0.35, 0.29, 0.11], [0.13, 0.37, 0.3, 0.13], [0.02, 0.38, 0.31, 0.15],
    ];
    const rings = rows.reverse().map(([y, rx, rz, cz]) => {
      const depth = smooth01(1.5, 0.1, y);
      return { y, rx, rz, cz, f: (th) => 1 + depth * (0.07 * Math.sin(th * 7 + y * 3) + 0.04 * Math.sin(th * 13 - y * 5)) };
    });
    const robe = loft(rings, { segs: 30 });
    b.add('ghost', robe, {
      weights: bodyW, color: (p) => { const k = 0.75 + 0.35 * fbm(p.x * 3, p.y * 2, p.z * 3, 61, 2); return [ROBE[0] * k, ROBE[1] * k, ROBE[2] * k]; },
      mat: G_ROBE,
      cloth: (p) => { const th = Math.atan2(p.x, -p.z); return [(th / TAU + 1) % 1, smooth01(1.05, 0.0, p.y), th * 1.7, 1.0]; },
    });
  }

  // ---------------------------------------------------------------- hood + empty face
  {
    const hoodW = byY([[1.6, 'chest'], [1.72, 'neck'], [1.82, 'head']]);
    // [y, rx, rz, cz, half-opening]: a deep cowl that rises into a peak and droops forward over the face
    const HR = [
      [1.56, 0.23, 0.2, 0.04, 1.15], [1.65, 0.22, 0.21, 0.03, 0.8], [1.76, 0.205, 0.215, 0.0, 0.68], [1.87, 0.19, 0.215, -0.03, 0.62],
      [1.97, 0.17, 0.205, -0.06, 0.5], [2.05, 0.14, 0.185, -0.09, 0.32], [2.12, 0.1, 0.15, -0.12, 0.14], [2.18, 0.055, 0.1, -0.15, 0.0],
      [2.22, 0.02, 0.05, -0.2, 0.0],
    ];
    const fold = (y) => (th) => 1 + 0.04 * Math.sin(th * 5 + y * 6) + 0.02 * Math.sin(th * 9 - y * 4 + 1.3);
    // void first (drawn first inside the transparent mesh), then the lining, then the cowl over them
    const vd = ellipsoid(0.11, 0.14, 0.09, { ws: 14, hs: 10 });
    vd.applyMatrix4(M(0, 1.83, 0.045));
    b.add('ghost', vd, { bone: 'head', color: VOID, mat: [1, 3.0, 0, 2] });
    const lining = flip(loft(HR.slice(0, 8).map(([y, rx, rz, cz, h]) => ({ y, rx: rx - 0.018, rz: rz - 0.018, cz: cz + 0.004, ta: h + 0.05, tb: TAU - h - 0.05, f: fold(y) })), { segs: 22, t0: 0, t1: TAU - 1e-3 }));
    // depth fade: nearly clear at the rim, opaque black at the back of the cowl
    b.add('ghost', lining, { weights: hoodW, color: VOID, mat: (p) => [1, (0.25 + 2.6 * smooth01(-0.16, 0.06, p.z)) * smooth01(1.57, 1.72, p.y), 0, 2] });
    const hood = loft(HR.map(([y, rx, rz, cz, h]) => ({ y, rx, rz, cz, ta: h, tb: TAU - h, f: fold(y) })), { segs: 26, t0: 0, t1: TAU - 1e-3 });
    b.add('ghost', hood, { weights: hoodW, color: HOOD, mat: G_HOOD });
    // heavier rolled rim around the face opening (catches the rim light, frames the void)
    const pts = [];
    const edge = (k, sgn) => { const [y, rx, rz, cz, h] = HR[k]; const f = fold(y)(sgn * h); return v3(sgn * rx * f * Math.sin(h), y, cz - rz * f * Math.cos(h) - 0.006); };
    for (let k = 1; k <= 6; k++) pts.push(edge(k, -1));
    for (let k = 6; k >= 1; k--) pts.push(edge(k, 1));
    b.add('ghost', tube(pts, (t) => 0.016 + 0.01 * Math.sin(t * Math.PI), { segs: 8 }), { weights: hoodW, color: mul(HOOD, 1.3), mat: G_RIM });
    // eyes (channel 0), deep inside the cowl
    for (const sx of [-1, 1]) {
      const e = ellipsoid(0.021, 0.0095, 0.008, { ws: 8, hs: 6 });
      e.applyMatrix4(M(sx * 0.034, 1.83, -0.062, 0, sx * 0.3, sx * 0.25));
      b.add('bone', e, { bone: 'head', color: [1.6, 2.6, 4.2], mat: GLOWM, cloth: glowTag(0, 0.1) });
    }
  }

  // ---------------------------------------------------------------- sleeves + claws + shackle
  for (const s of [-1, 1]) {
    const side = s < 0 ? 'l' : 'r';
    const sh = R('upperarm_' + side), el = R('forearm_' + side), wr = R('hand_' + side);
    const armW = (p) => {
      const t = (sh.y - p.y) / (sh.y - wr.y);
      const te = (sh.y - el.y) / (sh.y - wr.y);
      if (t < 0.1) { const k = smooth01(-0.1, 0.1, t); return [['chest', 1 - k], ['upperarm_' + side, k]]; }
      const k = smooth01(te - 0.08, te + 0.08, t);
      return [['upperarm_' + side, 1 - k], ['forearm_' + side, k]];
    };
    const top = sh.clone().add(v3(0.02 * s, 0.04, 0));
    const cuff = wr.clone().add(v3(0.01 * s, -0.04, 0));
    const sleeve = loft(ringsAlong(top, cuff, [[0, 0.085, 0.09], [0.3, 0.08, 0.085], [0.55, 0.085, 0.09], [0.8, 0.11, 0.115], [1, 0.15, 0.15, (th) => 1 + 0.1 * Math.sin(th * 6)]]), { segs: 16 });
    b.add('ghost', sleeve, {
      weights: armW, color: ROBE, mat: G_ROBE,
      cloth: (p) => { const t = (sh.y - p.y) / (sh.y - cuff.y); const th = Math.atan2(p.x - sh.x, -p.z); return [(th / TAU + 1) % 1, smooth01(0.55, 1.05, t), th * 2 + s, 0.6]; },
    });
    // drooping under-sleeve drape (tattered, hangs from the forearm)
    {
      const rows = 7, cols = 5, grid = [];
      for (let j = 0; j < rows; j++) {
        const v = j / (rows - 1);
        const row = [];
        for (let i = 0; i < cols; i++) {
          const u = i / (cols - 1);
          const a = el.clone().lerp(cuff, 0.15 + 0.85 * u);
          const hang = (0.05 + 0.26 * v) * (0.35 + 0.65 * u);
          row.push(v3(a.x + s * 0.02 * v, a.y - hang, a.z + 0.06 + 0.05 * v - 0.02 * Math.sin(u * 3 + v)));
        }
        grid.push(row);
      }
      b.add('ghost', sheet(grid, { thick: 0.006 }), {
        weights: (p) => [['forearm_' + side, 1]], color: mul(ROBE, 0.9), mat: G_ROBE,
        cloth: (p, c) => [c[0], 0.35 + 0.65 * c[1], s * 2.3 + c[0], 0.9],
      });
    }
    // spectral wrist: a tapered wisp from inside the cuff to the hand (no hard cylinder)
    const wp = [wr.clone().add(v3(0, 0.15, 0.005)), wr.clone().add(v3(0.004 * s, 0.08, 0.004)), wr.clone().add(v3(0.002 * s, 0.02, 0)), wr.clone().add(v3(0, -0.012, 0))];
    b.add('ghost', tube(wp, [0.034, 0.026, 0.019, 0.017], { segs: 8 }), { bone: 'hand_' + side, color: mul(HAND, 0.8), mat: G_WRIST });
    const claw = clawGeo(s, 1.35);
    claw.applyMatrix4(M(wr.x, wr.y, wr.z));
    b.add('ghost', claw, { bone: 'hand_' + side, color: HAND, mat: G_HAND });
    if (s < 0) {
      const ring = loft([{ y: wr.y + 0.035, rx: 0.034, rz: 0.034, cx: wr.x, cz: wr.z }, { y: wr.y + 0.075, rx: 0.034, rz: 0.034, cx: wr.x, cz: wr.z }], { segs: 10 });
      b.add('bone', ring, { bone: 'hand_' + side, color: IRON, mat: [0.4, 0.9, 0, 0] });
      const links = [];
      for (let k = 0; k < 4; k++) {
        const c = v3(wr.x - 0.03 - k * 0.012, wr.y + 0.02 - k * 0.045, wr.z + 0.02 + k * 0.01);
        const lk = loft([{ y: -0.004, rx: 0.016, rz: 0.008 }, { y: 0.004, rx: 0.016, rz: 0.008 }], { segs: 8 });
        lk.applyMatrix4(M(c.x, c.y, c.z, Math.PI / 2, k % 2 ? Math.PI / 2 : 0, 0.3));
        links.push(lk);
      }
      b.add('bone', merge(links), { bone: 'hand_' + side, color: IRON, mat: [0.4, 0.9, 0, 0] });
    }
  }

  // ---------------------------------------------------------------- trailing ribbons
  {
    const RIBS = [
      // [root x, root y, root z, length, width, drift x, phase]
      [-0.17, 1.6, 0.08, 1.35, 0.07, -0.08, 0.3], [0.16, 1.58, 0.1, 1.5, 0.08, 0.07, 1.7], [-0.06, 1.62, 0.14, 1.65, 0.09, -0.02, 2.9],
      [0.07, 1.55, 0.15, 1.2, 0.06, 0.03, 4.1], [-0.23, 1.45, 0.02, 1.0, 0.06, -0.12, 5.3], [0.24, 1.42, 0.0, 1.1, 0.06, 0.12, 0.9],
      [-0.12, 1.2, 0.17, 0.95, 0.07, -0.06, 3.6], [0.12, 1.15, 0.17, 1.05, 0.07, 0.07, 2.2],
    ];
    for (const [x, y, z, len, w, dx, ph] of RIBS) {
      const rows = 12, cols = 3, grid = [];
      for (let j = 0; j < rows; j++) {
        const t = j / (rows - 1);
        const cy = y - len * t, cz = z + 0.06 + t * 0.32 + t * t * 0.1, cx = x + dx * t;
        const ww = w * (1 - 0.55 * t);
        const tw = t * 1.2 + ph;                              // gentle twist
        const row = [];
        for (let i = 0; i < cols; i++) { const u = i / (cols - 1) - 0.5; row.push(v3(cx + u * ww * Math.cos(tw), cy, cz + u * ww * Math.sin(tw) * 0.6)); }
        grid.push(row);
      }
      const g = sheet(grid, { thick: 0.006 });
      b.add('ghost', g, {
        weights: bodyW, color: (p) => { const k = 0.8 + 0.3 * fbm(p.x * 4, p.y * 3, p.z * 4, 71, 2); return [ROBE[0] * k, ROBE[1] * k, ROBE[2] * k]; },
        mat: G_RIB,
        cloth: (p, c) => [c[0], c[1], ph, 1.7],
      });
    }
  }

  // ---------------------------------------------------------------- hem mist wisps (ghost mode 3)
  {
    const N = 26;
    const up = v3(0, 1, 0), back = v3(0, 0, 1);
    for (let k = 0; k < N; k++) {
      const h = fbm(k * 1.37, 0.3, 0.7, 83, 1);
      const th = (k / N) * TAU + (h - 0.5) * 0.4;
      const y0 = 0.04 + 0.26 * fbm(k * 0.91, 1.7, 0.2, 84, 1);
      const rx = 0.375 - y0 * 0.08, rz = 0.305 - y0 * 0.06, cz = 0.15 - y0 * 0.15;
      const root = v3(Math.sin(th) * rx * 0.96, y0, -Math.cos(th) * rz * 0.96 + cz);
      const len = 0.3 + 0.4 * fbm(k * 2.3, 0.1, 1.1, 85, 1), w = 0.1 + 0.09 * h;
      const out = v3(Math.sin(th), 0, -Math.cos(th)), tg = v3(Math.cos(th), 0, Math.sin(th));
      const rows = 6, cols = 3, grid = [];
      for (let j = 0; j < rows; j++) {
        const t = j / (rows - 1);
        // peels off the hem, drifts outward, then lifts and trails back
        const c = root.clone().addScaledVector(out, 0.03 + len * 0.5 * t).addScaledVector(up, len * 0.45 * t * t - 0.05 * t).addScaledVector(back, 0.16 * t * t);
        const row = [];
        for (let i = 0; i < cols; i++) { const u = i / (cols - 1) - 0.5; row.push(c.clone().addScaledVector(tg, u * w * (1 - 0.3 * t)).addScaledVector(up, u * 0.02)); }
        grid.push(row);
      }
      b.add('ghost', sheet(grid, { thick: 0.004 }), {
        weights: bodyW, color: [0.2, 0.25, 0.34], mat: G_MIST,
        cloth: (p, c) => [c[0], c[1], k * 0.77, 1.2],
      });
    }
  }

  const body = b.build(['bone']), fx = b.build(['ghost']);
  return {
    type: 'wraith',
    tpl,
    meshes: [{ ...body, shadow: true }, { ...fx, shadow: false }],
    tris: body.tris + fx.tris,
    height: 2.1,
    radius: 0.36,
    hitboxes: [
      { part: 'head', bone: 'head', radius: 0.14, offset: [0, 0.03, -0.03] },
      { part: 'body', bone: 'spine', radius: 0.24, height: 0.78, offset: [0, 0.05, 0.0] },
      { part: 'limb', bone: 'tail1', radius: 0.26, height: 0.7, offset: [0, 0.05, 0.03] },
      { part: 'limb', bone: 'upperarm_l', radius: 0.08, height: 0.32, offset: [-0.02, -0.14, 0] },
      { part: 'limb', bone: 'upperarm_r', radius: 0.08, height: 0.32, offset: [0.02, -0.14, 0] },
      { part: 'limb', bone: 'forearm_l', radius: 0.08, height: 0.34, offset: [-0.02, -0.14, 0] },
      { part: 'limb', bone: 'forearm_r', radius: 0.08, height: 0.34, offset: [0.02, -0.14, 0] },
    ],
    sockets: {
      eyes: { bone: 'head', offset: [0, 0.005, -0.1] },
      handL: { bone: 'hand_l', offset: [0, -0.12, -0.02] },
      handR: { bone: 'hand_r', offset: [0, -0.12, -0.02] },
      aim: { bone: 'chest', offset: [0, -0.05, 0] },
    },
  };
}
void THREE;
