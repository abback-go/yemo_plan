// OWNER: ai. 잿빛 맹약 전투술사 (Ashen Covenant battle-mage): 1.8 m human.
//
// r1 remodel (layered silhouette, readable at range):
//   - charcoal greatcoat skirt, open at the front and vented at the back, built
//     as cloth sheets with 7/12-band vertical folds (noise-phased, 1-4 cm deep,
//     growing toward the hem), valley darkening, ember lining, brass front-edge
//     trim and a singed, tattered hem (shader discard, aCloth.w);
//   - deep-ember tabard hanging between the legs (swallow-tail, brass border,
//     the Covenant's broken-ring sigil);
//   - ash-grey shoulder mantle (lighter layer against the dark coat);
//   - thick hood with a rolled rim and asymmetric fold noise, its inside
//     shaded by depth to near-black;
//   - sculpted pewter mask (brow ridge, sockets, nose bridge, cheekbones,
//     mouth slit by gaussian displacement), eyes glowing 1-2 cm inside the
//     sockets;
//   - boots with a lathe toe cap, heel block and sole.
// Built once at boot into one skinned geometry with 3 material slots.
import * as THREE from 'three';
import { RigTemplate } from '../kit/rig.js';
import { Builder, loft, shell, ellipsoid, box, tube, sheet, lathe, merge, M, TAU, smooth01, fbm, sculpt } from '../kit/geo.js';
import { byY, ringsAlong, handGeo, v3 } from './common.js';
import { glowTag, GLOWM } from './common.js';

export const BONES = [
  ['root', null, [0, 0, 0]],
  ['hips', 'root', [0, 0.98, 0]],
  ['spine', 'hips', [0, 1.10, 0]],
  ['chest', 'spine', [0, 1.30, 0.01]],
  ['neck', 'chest', [0, 1.50, 0]],
  ['head', 'neck', [0, 1.585, -0.005]],
  ['upperarm_l', 'chest', [-0.185, 1.425, 0.01]],
  ['forearm_l', 'upperarm_l', [-0.212, 1.135, 0.03]],
  ['hand_l', 'forearm_l', [-0.232, 0.885, 0.0]],
  ['upperarm_r', 'chest', [0.185, 1.425, 0.01]],
  ['forearm_r', 'upperarm_r', [0.212, 1.135, 0.03]],
  ['hand_r', 'forearm_r', [0.232, 0.885, 0.0]],
  ['thigh_l', 'hips', [-0.1, 0.93, 0]],
  ['shin_l', 'thigh_l', [-0.105, 0.51, -0.012]],
  ['foot_l', 'shin_l', [-0.11, 0.09, 0.02]],
  ['thigh_r', 'hips', [0.1, 0.93, 0]],
  ['shin_r', 'thigh_r', [0.105, 0.51, -0.012]],
  ['foot_r', 'shin_r', [0.11, 0.09, 0.02]],
  ['coat_fl', 'hips', [-0.09, 0.95, -0.14]],
  ['coat_fr', 'hips', [0.09, 0.95, -0.14]],
  ['coat_bl', 'hips', [-0.1, 0.95, 0.15]],
  ['coat_br', 'hips', [0.1, 0.95, 0.15]],
];

// linear albedo
const C = {
  coat: [0.052, 0.05, 0.049], coatHi: [0.085, 0.081, 0.077], tunic: [0.075, 0.07, 0.066], mantle: [0.2, 0.19, 0.176],
  lining: [0.13, 0.03, 0.022], tabard: [0.17, 0.042, 0.026], trim: [0.36, 0.23, 0.1], ember: [0.2, 0.06, 0.03],
  trouser: [0.036, 0.034, 0.032], leather: [0.075, 0.045, 0.028], leatherDark: [0.04, 0.026, 0.018],
  mask: [0.4, 0.38, 0.345], iron: [0.2, 0.19, 0.18], brass: [0.5, 0.34, 0.13], wand: [0.045, 0.028, 0.02], bone: [0.52, 0.47, 0.38],
  hoodIn: [0.02, 0.018, 0.017], skin: [0.03, 0.025, 0.022],
};
const CLOTH = [0.86, 0, 0, 0], LEATHER = [0.6, 0, 0, 0], METAL = [0.36, 0.85, 0, 0], BRASS = [0.32, 1, 0, 0];
const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const wrapA = (a) => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };

// greatcoat skirt folds (shared by geometry and colour so valleys darken where the cloth dips)
const foldF = (th, v) => {
  const n = fbm(Math.cos(th) * 1.6 + 3, Math.sin(th) * 1.6, v * 1.3, 77, 2) - 0.5;
  return 0.62 * Math.sin(th * 7 + n * 2.4) + 0.38 * Math.sin(th * 12.5 + 1.7 + n * 3);
};
const foldA = (v) => 0.008 + 0.032 * v;
const openA = (v) => 0.42 + 0.3 * v;          // half-angle of the front opening

/** Build the template (geometry + rig template + metadata). */
export function buildBattlemage() {
  const tpl = new RigTemplate(BONES);
  const R = (n) => tpl.rest(n);
  const b = new Builder(tpl.names);
  const pos = (n) => R(n).clone();

  // ---------------------------------------------------------------- torso (tunic under the coat) + wrap flap
  const torsoW = byY([[0.9, 'hips'], [1.02, 'hips'], [1.16, 'spine'], [1.3, 'chest'], [1.47, 'chest'], [1.56, 'neck']]);
  const chestF = (th) => 1 + 0.06 * Math.exp(-((Math.sin(th / 2)) ** 2) / 0.04);
  const torsoRings = [
    { y: 0.86, rx: 0.19, rz: 0.142 },
    { y: 0.95, rx: 0.178, rz: 0.13 },
    { y: 1.04, rx: 0.158, rz: 0.112 },
    { y: 1.16, rx: 0.168, rz: 0.118, f: chestF },
    { y: 1.28, rx: 0.19, rz: 0.132, cz: -0.006, f: chestF },
    { y: 1.37, rx: 0.205, rz: 0.13, cz: -0.004, f: chestF },
    { y: 1.43, rx: 0.2, rz: 0.118 },
    { y: 1.475, rx: 0.15, rz: 0.1 },
    { y: 1.51, rx: 0.07, rz: 0.062 },
  ];
  b.add('cloth', loft(torsoRings, { segs: 24 }), { weights: torsoW, color: (p) => (p.z < -0.05 && Math.abs(p.x) < 0.06 ? C.tunic : C.coat), mat: CLOTH });
  // coat lapels: two overlapping front panels with brass edge trim
  for (const s of [-1, 1]) {
    const flap = shell([
      { y: 0.97, rx: 0.192, rz: 0.146 },
      { y: 1.04, rx: 0.166, rz: 0.121 },
      { y: 1.16, rx: 0.177, rz: 0.128, f: chestF },
      { y: 1.28, rx: 0.199, rz: 0.142, cz: -0.006, f: chestF },
      { y: 1.4, rx: 0.209, rz: 0.133, cz: -0.004 },
    ], { segs: 10, t0: s < 0 ? -1.25 : 0.12, t1: s < 0 ? -0.12 : 1.25, thick: 0.012 });
    b.add('cloth', flap, { weights: torsoW, color: (p) => (Math.abs(p.x) < 0.035 ? C.trim : C.coatHi), mat: CLOTH });
  }
  // chest sigil of the Covenant: broken ring with a rising ember (raised embroidery)
  {
    const ring = [];
    for (let k = 0; k <= 20; k++) { const a = 0.5 + (k / 20) * (TAU - 1.0); ring.push(v3(Math.sin(a) * 0.04, Math.cos(a) * 0.04, 0)); }
    const g = tube(ring, 0.0045, { segs: 5, capStart: true, capEnd: true });
    const flame = tube([v3(0, -0.03, 0), v3(0.006, -0.005, 0), v3(-0.004, 0.02, 0), v3(0, 0.045, 0)], [0.009, 0.008, 0.005, 0.001], { segs: 5, capStart: true });
    const sig = merge([g, flame]);
    sig.applyMatrix4(M(-0.088, 1.205, -0.126, 0, 0.5, 0));
    b.add('cloth', sig, { bone: 'chest', color: C.trim, mat: [0.6, 0, 0.0, 0] });
  }

  // ---------------------------------------------------------------- shoulder mantle (ash grey, folded, longer at the back)
  {
    const mf = (y) => (th) => 1 + (0.045 * Math.cos(th * 9 + 0.4) + 0.022 * Math.sin(th * 17 + 1.1)) * smooth01(1.42, 1.18, y);
    const cape = shell([
      { y: 1.14, rx: 0.285, rz: 0.215, cz: 0.03, f: mf(1.14) },
      { y: 1.24, rx: 0.278, rz: 0.2, cz: 0.015, f: mf(1.24) },
      { y: 1.34, rx: 0.268, rz: 0.19, f: mf(1.34) },
      { y: 1.42, rx: 0.25, rz: 0.168 },
      { y: 1.48, rx: 0.19, rz: 0.132 },
      { y: 1.525, rx: 0.1, rz: 0.088 },
    ].map((r) => ({ ...r, ta: r.y < 1.3 ? 0.55 + (1.3 - r.y) * 2.4 : 0.55, tb: TAU - (r.y < 1.3 ? 0.55 + (1.3 - r.y) * 2.4 : 0.55) })), { segs: 30, thick: 0.02, t0: 0, t1: TAU - 1e-3 });
    b.add('cloth', cape, {
      weights: byY([[1.12, 'chest'], [1.45, 'chest'], [1.55, 'neck']]),
      color: (p, n) => {
        if (n.y < -0.35 || p.x * n.x + (p.z - 0.02) * n.z < 0) return C.lining;
        const th = Math.atan2(p.x, -p.z);
        const k = 0.82 + 0.3 * Math.cos(th * 9 + 0.4) * smooth01(1.42, 1.18, p.y);
        return p.y < 1.17 ? mul(C.mantle, 0.55 * k) : mul(C.mantle, k);
      },
      mat: CLOTH,
    });
  }

  // ---------------------------------------------------------------- hood (thick, rolled rim, folds, depth-dark inside)
  const HR = [
    // [y, rx, rz, cz, half-opening]
    [1.46, 0.172, 0.162, 0.025, 1.0],
    [1.54, 0.16, 0.163, 0.018, 0.64],
    [1.62, 0.153, 0.165, 0.01, 0.57],
    [1.69, 0.149, 0.163, 0.004, 0.53],
    [1.755, 0.14, 0.157, -0.002, 0.47],
    [1.805, 0.122, 0.145, -0.002, 0.36],
    [1.845, 0.094, 0.124, 0.008, 0.17],
    [1.872, 0.058, 0.093, 0.03, 0.0],
    [1.888, 0.022, 0.05, 0.065, 0.0],
  ];
  {
    const hoodW = byY([[1.45, 'chest'], [1.53, 'neck'], [1.6, 'head']]);
    const fold = (y) => (th) => 1 + 0.035 * Math.sin(th * 5 + y * 9 + 0.6) + 0.025 * (fbm(Math.cos(th) * 2, Math.sin(th) * 2, y * 4, 91, 2) - 0.5) * 2;
    const hoodRings = HR.map(([y, rx, rz, cz, h]) => ({ y, rx, rz, cz, ta: h, tb: TAU - h, f: fold(y) }));
    const hood = shell(hoodRings, { segs: 30, thick: 0.024, t0: 0, t1: TAU - 1e-3 });
    b.add('cloth', hood, {
      weights: hoodW,
      color: (p, n) => {
        const out = p.x * n.x + (p.z - 0.02) * n.z + (p.y - 1.66) * n.y;
        if (out >= 0) { const k = 0.85 + 0.3 * (fbm(p.x * 9, p.y * 9, p.z * 9, 13, 2) - 0.5); return mul(C.coat, k * 1.15); }
        // inside: darker the deeper it is from the face opening
        const depth = smooth01(-0.13, 0.08, p.z);
        return mul(C.hoodIn, 1 - 0.85 * depth);
      },
      mat: CLOTH,
    });
    // cowl wrapping the neck below the face opening
    const cowl = loft([
      { y: 1.43, rx: 0.15, rz: 0.13, cz: 0.0 },
      { y: 1.5, rx: 0.125, rz: 0.12, cz: -0.004 },
      { y: 1.555, rx: 0.112, rz: 0.118, cz: -0.006, f: (th) => 1 + 0.08 * Math.cos(th) },
    ], { segs: 22 });
    b.add('cloth', cowl, { weights: hoodW, color: C.coat, mat: CLOTH });
    // rolled rim along the face opening (follows the per-ring opening edge), slightly asymmetric
    const pts = [];
    const edge = (k, sgn) => { const [y, rx, rz, cz, h] = HR[k]; const f = fold(y)(sgn * h); return v3(sgn * rx * f * Math.sin(h), y, cz - rz * f * Math.cos(h)); };
    for (let k = 1; k <= 6; k++) pts.push(edge(k, -1));
    for (let k = 6; k >= 1; k--) pts.push(edge(k, 1));
    for (const p of pts) { p.z -= 0.01; p.y += p.x * 0.04; }
    b.add('cloth', tube(pts, (t) => 0.019 + 0.006 * Math.sin(t * Math.PI), { segs: 8, sx: 1.2 }), { weights: hoodW, color: mul(C.coat, 1.2), mat: CLOTH });
  }

  // ---------------------------------------------------------------- head + sculpted mask
  {
    const head = ellipsoid(0.082, 0.105, 0.098, { ws: 14, hs: 10 });
    head.applyMatrix4(M(0, 1.665, 0.005));
    b.add('cloth', head, { bone: 'head', color: C.hoodIn, mat: CLOTH });
    const cy = 1.665, cz = 0.005;
    const mask = ellipsoid(0.088, 0.113, 0.104, { ws: 40, hs: 30, phi0: Math.PI, phiLen: Math.PI, th0: 0.3, thLen: 2.5 });
    mask.applyMatrix4(M(0, cy, cz));
    const EY = 1.69;
    sculpt(mask, [
      { x: -0.034, y: EY, sx: 0.021, sy: 0.015, h: -0.021 }, { x: 0.034, y: EY, sx: 0.021, sy: 0.015, h: -0.021 },  // sockets
      { x: 0, y: EY + 0.024, sx: 0.07, sy: 0.009, h: 0.012 },                                                       // brow ridge
      { x: -0.036, y: EY + 0.02, sx: 0.022, sy: 0.007, h: 0.006 }, { x: 0.036, y: EY + 0.02, sx: 0.022, sy: 0.007, h: 0.006 },
      { x: 0, y: EY - 0.022, sx: 0.0095, sy: 0.03, h: 0.017 },                                                      // nose bridge
      { x: 0, y: EY - 0.05, sx: 0.012, sy: 0.011, h: 0.009 },                                                       // nose tip
      { x: -0.05, y: EY - 0.033, sx: 0.019, sy: 0.013, h: 0.011 }, { x: 0.05, y: EY - 0.033, sx: 0.019, sy: 0.013, h: 0.011 },  // cheekbones
      { x: -0.042, y: EY - 0.064, sx: 0.018, sy: 0.018, h: -0.01 }, { x: 0.042, y: EY - 0.064, sx: 0.018, sy: 0.018, h: -0.01 },  // hollows
      { x: 0, y: EY - 0.088, sx: 0.028, sy: 0.0035, h: -0.01 },                                                     // mouth slit
      { x: 0, y: EY - 0.114, sx: 0.022, sy: 0.012, h: 0.008 },                                                      // chin
      { x: 0, y: EY + 0.055, sx: 0.006, sy: 0.035, h: 0.004 },                                                      // forehead keel
    ]);
    const disp = mask.userData.disp;
    b.add('metal', mask, {
      bone: 'head',
      color: (p, n, k) => {
        const d = disp[k];
        const g = 0.9 + 0.2 * (fbm(p.x * 40, p.y * 40, p.z * 40, 33, 2) - 0.5);
        // baked form shading: recesses go to soot, raised planes polish brighter; ash streaks under the eyes
        let c = d < 0 ? Math.max(0.03, 1 + d * 85) : 1 + d * 28;
        for (const sx of [-1, 1]) { const dx = (p.x - sx * 0.036) / 0.006; if (p.y < EY - 0.012 && p.y > EY - 0.075 && Math.abs(dx) < 1) c *= 0.35 + 0.65 * Math.abs(dx) ** 2; }
        return mul(C.mask, c * g);
      },
      mat: (p, n, k) => (disp[k] < -0.008 ? [0.75, 0.2, 0, 0] : [0.42, 0.55, 0, 0]),
    });
    // rivets at the temples
    for (const sx of [-1, 1]) {
      const rv = ellipsoid(0.006, 0.006, 0.004, { ws: 6, hs: 4 });
      rv.applyMatrix4(M(sx * 0.078, 1.66, -0.06, 0, sx * 0.95, 0));
      b.add('metal', rv, { bone: 'head', color: C.brass, mat: BRASS });
    }
    // ember-green eyes glowing inside the sockets (glow channel 0)
    for (const sx of [-1, 1]) {
      const e = ellipsoid(0.0105, 0.0052, 0.004, { ws: 8, hs: 6 });
      e.applyMatrix4(M(sx * 0.033, EY - 0.001, cz - 0.0855, 0, sx * 0.35, sx * -0.12));
      b.add('metal', e, { bone: 'head', color: [0.5, 2.8, 0.45], mat: GLOWM, cloth: glowTag(0, 0) });
    }
  }

  // ---------------------------------------------------------------- arms (sleeves, bracers, gloves)
  for (const s of [-1, 1]) {
    const side = s < 0 ? 'l' : 'r';
    const sh = pos('upperarm_' + side), el = pos('forearm_' + side), wr = pos('hand_' + side);
    const armW = (p) => {
      const t = (sh.y - p.y) / (sh.y - wr.y);  // 0 shoulder .. 1 wrist
      const te = (sh.y - el.y) / (sh.y - wr.y);
      if (t < 0.12) { const k = smooth01(-0.05, 0.12, t); return [['chest', 1 - k], ['upperarm_' + side, k]]; }
      const k = smooth01(te - 0.07, te + 0.07, t);
      return [['upperarm_' + side, 1 - k], ['forearm_' + side, k]];
    };
    const sleeveF = (th) => 1 + 0.06 * Math.sin(th * 5 + s) + 0.03 * Math.sin(th * 11);
    const top = sh.clone().add(v3(0.01 * s, 0.05, 0));
    const upper = loft(ringsAlong(top, el, [[0, 0.07, 0.075], [0.25, 0.068, 0.07, sleeveF], [0.6, 0.064, 0.064, sleeveF], [1, 0.06, 0.06, sleeveF]]), { segs: 16 });
    b.add('cloth', upper, { weights: armW, color: C.coat, mat: CLOTH });
    const roll = ellipsoid(0.085, 0.07, 0.088, { ws: 14, hs: 8 });
    roll.applyMatrix4(M(sh.x + 0.012 * s, sh.y + 0.01, sh.z));
    b.add('cloth', roll, { weights: () => [['chest', 0.5], ['upperarm_' + side, 0.5]], color: C.coat, mat: CLOTH });
    // lower sleeve with a flared, folded cuff
    const cuffEnd = wr.clone().add(v3(0, 0.02, 0));
    const lower = loft(ringsAlong(el.clone().add(v3(0, 0.02, 0)), cuffEnd, [[0, 0.062, 0.062, sleeveF], [0.45, 0.058, 0.058, sleeveF], [0.8, 0.068, 0.07, sleeveF], [1, 0.084, 0.088, (th) => 1 + 0.12 * Math.sin(th * 6 + s)]]), { segs: 16 });
    b.add('cloth', lower, { weights: armW, color: (p) => (p.y < cuffEnd.y + 0.035 ? C.lining : C.coat), mat: CLOTH });
    const cuffIn = loft(ringsAlong(cuffEnd.clone().add(v3(0, 0.002, 0)), wr.clone().add(v3(0, 0.07, 0)), [[0, 0.078, 0.082], [1, 0.05, 0.05]]), { segs: 14 });
    { const ix = cuffIn.index.array; for (let k = 0; k < ix.length; k += 3) { const t = ix[k + 1]; ix[k + 1] = ix[k + 2]; ix[k + 2] = t; } const nn = cuffIn.attributes.normal.array; for (let k = 0; k < nn.length; k++) nn[k] = -nn[k]; }
    b.add('cloth', cuffIn, { bone: 'forearm_' + side, color: C.lining, mat: CLOTH });
    // leather bracer with two straps
    const br = loft(ringsAlong(el.clone().lerp(wr, 0.35), el.clone().lerp(wr, 0.72), [[0, 0.06, 0.061], [1, 0.064, 0.066]]), { segs: 14 });
    b.add('leather', br, { bone: 'forearm_' + side, color: C.leather, mat: LEATHER });
    for (const t of [0.42, 0.62]) {
      const c = el.clone().lerp(wr, t);
      const st = loft([{ y: c.y - 0.008, rx: 0.066, rz: 0.068, cx: c.x, cz: c.z }, { y: c.y + 0.008, rx: 0.066, rz: 0.068, cx: c.x, cz: c.z }], { segs: 14 });
      b.add('leather', st, { bone: 'forearm_' + side, color: C.leatherDark, mat: LEATHER });
      const bk = box(0.016, 0.02, 0.008, 0.002, 1);
      bk.applyMatrix4(M(c.x + 0.066 * s, c.y, c.z - 0.01, 0, s * 1.4, 0));
      b.add('metal', bk, { bone: 'forearm_' + side, color: C.brass, mat: BRASS });
    }
    const hand = handGeo(s, s > 0 ? 'fist' : 'open', 1.0);
    hand.applyMatrix4(M(wr.x, wr.y, wr.z));
    b.add('leather', hand, { bone: 'hand_' + side, color: C.leatherDark, mat: [0.55, 0, 0, 0] });
  }

  // ---------------------------------------------------------------- wand (right hand, points forward -Z at rest)
  {
    const wr = pos('hand_r');
    const c = v3(wr.x - 0.012, wr.y - 0.105, wr.z);
    const prof = [[0.0, 0.11], [0.0145, 0.105], [0.016, 0.085], [0.0135, 0.07], [0.0155, 0.05], [0.0125, 0.03], [0.011, 0.0], [0.0105, -0.06], [0.009, -0.12], [0.0075, -0.18], [0.0062, -0.22], [0.0055, -0.245]];
    const shaftG = lathe([...prof].sort((p, q) => p[1] - q[1]), { segs: 10, capBottom: true, capTop: true });
    shaftG.applyMatrix4(new THREE.Matrix4().makeRotationX(-Math.PI / 2));   // +Y -> -Z
    shaftG.applyMatrix4(M(c.x, c.y, c.z));
    b.add('leather', shaftG, { bone: 'hand_r', color: (p) => (p.z > c.z + 0.03 ? C.leatherDark : C.wand), mat: [0.42, 0, 0, 0] });
    const pom = ellipsoid(0.018, 0.018, 0.022, { ws: 10, hs: 8 });
    pom.applyMatrix4(M(c.x, c.y, c.z + 0.118));
    b.add('metal', pom, { bone: 'hand_r', color: C.bone, mat: [0.55, 0, 0, 0] });
    const tipZ = c.z - 0.255;
    const cage = [];
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * TAU;
      cage.push(tube([v3(c.x + Math.cos(a) * 0.006, c.y + Math.sin(a) * 0.006, tipZ + 0.03), v3(c.x + Math.cos(a) * 0.014, c.y + Math.sin(a) * 0.014, tipZ - 0.0), v3(c.x + Math.cos(a) * 0.004, c.y + Math.sin(a) * 0.004, tipZ - 0.03)], 0.0022, { segs: 4 }));
    }
    b.add('metal', merge(cage), { bone: 'hand_r', color: C.bone, mat: [0.5, 0, 0, 0] });
    const gem = ellipsoid(0.0085, 0.0085, 0.014, { ws: 8, hs: 6 });
    gem.applyMatrix4(M(c.x, c.y, tipZ));
    b.add('metal', gem, { bone: 'hand_r', color: [0.7, 3.2, 0.5], mat: GLOWM, cloth: glowTag(1, 0.15) });
  }
  // left-hand casting glow (channel 3; invisible unless lobbing an orb). Held in front of the palm, kept small.
  {
    const wr = pos('hand_l');
    const g = ellipsoid(0.034, 0.034, 0.034, { ws: 10, hs: 8 });
    g.applyMatrix4(M(wr.x + 0.06, wr.y - 0.1, wr.z - 0.03));
    b.add('metal', g, { bone: 'hand_l', color: [0.3, 1.5, 0.24], mat: GLOWM, cloth: glowTag(3, 0.2) });
  }

  // ---------------------------------------------------------------- belt, harness, pouches, grimoire, vials
  {
    const beltW = byY([[0.9, 'hips'], [1.06, 'hips'], [1.12, 'spine']]);
    const belt = shell([{ y: 0.955, rx: 0.205, rz: 0.157 }, { y: 1.02, rx: 0.192, rz: 0.146 }], { segs: 26, thick: 0.016 });
    b.add('leather', belt, { weights: beltW, color: C.leather, mat: LEATHER });
    const buckle = box(0.05, 0.048, 0.012, 0.004, 1);
    buckle.applyMatrix4(M(0.0, 0.988, -0.163));
    b.add('metal', buckle, { bone: 'hips', color: C.brass, mat: BRASS });
    for (const [x, z, ry] of [[0.165, -0.08, 0.9], [0.195, 0.04, 1.5], [-0.165, -0.09, -0.85]]) {
      const pch = box(0.06, 0.075, 0.035, 0.01, 2);
      pch.applyMatrix4(M(x, 0.935, z, 0, ry, 0));
      b.add('leather', pch, { bone: 'hips', color: C.leather, mat: LEATHER });
      const flap = box(0.064, 0.03, 0.038, 0.008, 2);
      flap.applyMatrix4(M(x, 0.965, z, 0, ry, 0));
      b.add('leather', flap, { bone: 'hips', color: C.leatherDark, mat: LEATHER });
    }
    // bandolier: right shoulder -> left hip, with glowing vials
    const band = [];
    for (let k = 0; k <= 14; k++) {
      const t = k / 14;
      const y = 1.46 - t * 0.5;
      const x = 0.14 - t * 0.3;
      const rz = 0.145 + 0.02 * Math.sin(t * Math.PI);
      const z = -Math.sqrt(Math.max(0, 1 - (x / 0.215) ** 2)) * rz - 0.018;
      band.push(v3(x, y, z));
    }
    b.add('leather', tube(band, 0.022, { segs: 6, sx: 0.28 }), { weights: torsoW, color: C.leatherDark, mat: LEATHER });
    for (let k = 3; k <= 9; k += 2) {
      const p = band[k];
      const vial = lathe([[0.0, -0.028], [0.009, -0.026], [0.01, 0.012], [0.005, 0.018], [0.006, 0.028], [0.0, 0.03]], { segs: 8 });
      vial.applyMatrix4(M(p.x, p.y, p.z - 0.012, 0, 0, 0.55));
      b.add('metal', vial, { weights: torsoW, color: [0.22, 0.95, 0.18], mat: GLOWM, cloth: glowTag(2, 0.1) });
      const cap = lathe([[0.0, 0.028], [0.0065, 0.028], [0.0065, 0.036], [0.0, 0.036]], { segs: 8 });
      cap.applyMatrix4(M(p.x, p.y, p.z - 0.012, 0, 0, 0.55));
      b.add('metal', cap, { weights: torsoW, color: C.brass, mat: BRASS });
    }
    // grimoire on chain at the left hip
    const book = box(0.15, 0.2, 0.05, 0.008, 2);
    book.applyMatrix4(M(-0.235, 0.8, 0.03, 0.05, -1.35, 0.08));
    b.add('leather', book, { bone: 'hips', color: [0.06, 0.02, 0.016], mat: [0.5, 0, 0, 0] });
    for (const [dy, dz] of [[0.09, -0.065], [-0.09, -0.065], [0.09, 0.065], [-0.09, 0.065]]) {
      const cn = box(0.026, 0.026, 0.056, 0.004, 1);
      cn.applyMatrix4(M(-0.235 + 0.005, 0.8 + dy, 0.03 + dz, 0.05, -1.35, 0.08));
      b.add('metal', cn, { bone: 'hips', color: C.brass, mat: BRASS });
    }
    const chain = [];
    for (let k = 0; k <= 6; k++) chain.push(v3(-0.2 - k * 0.006, 0.97 - k * 0.012 - Math.sin(k / 6 * Math.PI) * 0.02, -0.06 + k * 0.012));
    b.add('metal', tube(chain, 0.005, { segs: 4 }), { bone: 'hips', color: C.iron, mat: METAL });
  }

  // ---------------------------------------------------------------- greatcoat skirt (open front, back vent, deep folds, tattered hem)
  {
    const ANG = [['coat_fr', 0.8], ['coat_br', 2.3], ['coat_bl', -2.3], ['coat_fl', -0.8]];
    const coatW = (p) => {
      const th = Math.atan2(p.x, -p.z);
      const v = smooth01(0.97, 0.8, p.y);
      const ws = ANG.map(([n, a]) => [n, Math.max(0, Math.cos(wrapA(th - a))) ** 2]);
      let sum = 0; for (const w of ws) sum += w[1];
      const out = ws.map(([n, w]) => [n, (w / (sum || 1)) * v]);
      out.push(['hips', 1 - v]);
      return out;
    };
    const rows = 13, cols = 17;
    for (const half of [1, -1]) {
      const grid = [];
      for (let j = 0; j < rows; j++) {
        const v = j / (rows - 1);
        const t0 = openA(v), vent = v > 0.5 ? (v - 0.5) * 0.3 : 0.0;
        const row = [];
        for (let i = 0; i < cols; i++) {
          const u = i / (cols - 1);
          const thR = t0 + (Math.PI - vent - t0) * u;          // right half: front edge -> back
          const th = half > 0 ? thR : -thR;
          const back = (1 - Math.cos(th)) * 0.5;
          const len = 0.66 + 0.07 * back;
          let y = 0.995 - v * len;
          if (j === rows - 1) y += (fbm(th * 2.7, 0.5, 0.2, 41, 2) - 0.5) * 0.08;
          const rx = 0.198 + v * 0.12 + v * v * 0.05, rz = 0.152 + v * 0.088 + v * v * 0.03;
          const f = foldA(v) * foldF(th, v);
          row.push(v3(Math.sin(th) * (rx + f), y, -Math.cos(th) * (rz + f)));
        }
        grid.push(half > 0 ? row : row.reverse());
      }
      const g = sheet(grid, { thick: 0.016 });
      b.add('cloth', g, {
        weights: coatW,
        color: (p, n) => {
          const outward = p.x * n.x + p.z * n.z;
          const v = Math.min(1, Math.max(0, (0.995 - p.y) / 0.7));
          if (outward < 0) return mul(C.lining, 0.8 + 0.2 * v);
          const th = Math.atan2(p.x, -p.z);
          const edge = Math.abs(th) - openA(v);
          if (edge < 0.05) return C.trim;
          if (edge < 0.09) return C.ember;
          const f = foldF(th, v);
          const k = 0.78 + 0.34 * (f * 0.5 + 0.5);                   // fold valleys darker, crests catch light
          const hem = p.y < 0.36 + 0.08 * (1 - Math.cos(th)) * 0.5 ? 0.75 : 1;
          return mul(C.coat, k * hem * (0.9 + 0.2 * fbm(p.x * 6, p.y * 6, p.z * 6, 5, 2)));
        },
        mat: CLOTH,
        cloth: (p, c) => [0, c[1], 0, 0.55],
      });
    }
  }

  // ---------------------------------------------------------------- tabard (deep ember, swallow-tail, brass border, sigil)
  {
    const rows = 11, cols = 13;
    const grid = [];
    for (let j = 0; j < rows; j++) {
      const v = j / (rows - 1);
      const w = 0.17 + v * 0.07;
      const row = [];
      for (let i = 0; i < cols; i++) {
        const u = i / (cols - 1), x = (u - 0.5) * w;
        const fold = (0.004 + 0.012 * v) * Math.sin(u * Math.PI * 4 + 0.5 + v * 0.8);
        const point = j === rows - 1 ? 0.07 * Math.abs(u * 2 - 1) : 0;   // pointed hem
        row.push(v3(x, 0.95 - v * 0.56 + point, -0.172 - v * 0.075 - 0.012 * (1 - (u * 2 - 1) ** 2) + fold));
      }
      grid.push(row);
    }
    const tabW = (p) => { const v = smooth01(0.95, 0.75, p.y); return [['hips', 1 - v], ['coat_fl', v * 0.5], ['coat_fr', v * 0.5]]; };
    const g = sheet(grid, { thick: 0.01 });
    b.add('cloth', g, {
      weights: tabW,
      color: (p, n, k, geo) => {
        const c = geo.userData.cloth;
        const u = c[k * 2], v = c[k * 2 + 1];
        if (u < 0.05 || u > 0.95 || v > 0.94) return C.trim;
        if (u < 0.1 || u > 0.9) return C.ember;
        const f = Math.sin(u * Math.PI * 4 + 0.5 + v * 0.8);
        return mul(C.tabard, (0.8 + 0.3 * (f * 0.5 + 0.5)) * (0.85 + 0.25 * fbm(p.x * 8, p.y * 8, 1, 7, 2)));
      },
      mat: CLOTH,
      cloth: (p, c) => [0, c[1] * 0.85, 0, 0.0],
    });
    // broken-ring sigil on the tabard
    const ring = [];
    for (let k = 0; k <= 18; k++) { const a = 0.6 + (k / 18) * (TAU - 1.2); ring.push(v3(Math.sin(a) * 0.045, Math.cos(a) * 0.045, 0)); }
    const sig = merge([tube(ring, 0.005, { segs: 5, capStart: true, capEnd: true }), tube([v3(0, -0.035, 0), v3(0.007, -0.006, 0), v3(-0.005, 0.022, 0), v3(0, 0.05, 0)], [0.01, 0.009, 0.006, 0.001], { segs: 5, capStart: true })]);
    sig.applyMatrix4(M(0, 0.76, -0.22 - 0.004, 0.12, 0, 0));
    b.add('cloth', sig, { weights: tabW, color: C.trim, mat: [0.5, 0.4, 0, 0] });
  }

  // ---------------------------------------------------------------- legs: trousers + boots
  for (const s of [-1, 1]) {
    const side = s < 0 ? 'l' : 'r';
    const hp = pos('thigh_' + side), kn = pos('shin_' + side), an = pos('foot_' + side);
    const legW = (p) => {
      if (p.y > hp.y - 0.06) { const k = smooth01(hp.y + 0.02, hp.y - 0.08, p.y); return [['hips', 1 - k], ['thigh_' + side, k]]; }
      const k = smooth01(kn.y + 0.06, kn.y - 0.06, p.y);
      return [['thigh_' + side, 1 - k], ['shin_' + side, k]];
    };
    const legTop = hp.clone().add(v3(0.0, 0.06, 0));
    const thigh = loft(ringsAlong(legTop, kn, [[0, 0.09, 0.095], [0.3, 0.082, 0.085], [0.7, 0.066, 0.07], [1, 0.058, 0.062]]), { segs: 14 });
    b.add('cloth', thigh, { weights: legW, color: C.trouser, mat: CLOTH });
    const shin = loft(ringsAlong(kn, an.clone().add(v3(0, 0.2, 0)), [[0, 0.058, 0.062], [0.4, 0.056, 0.06], [1, 0.05, 0.052]]), { segs: 14 });
    b.add('cloth', shin, { weights: legW, color: C.trouser, mat: CLOTH });
    // boot shaft with folded cuff
    const shaft = loft(ringsAlong(an.clone().add(v3(0, -0.04, 0)), kn.clone().add(v3(0, -0.07, 0)), [[0, 0.05, 0.062], [0.25, 0.052, 0.058], [0.7, 0.058, 0.062], [1, 0.064, 0.068]]), { segs: 14 });
    b.add('leather', shaft, { weights: legW, color: C.leather, mat: LEATHER });
    const cuffC = kn.clone().add(v3(0, -0.075, 0));
    const cuff = shell([{ y: cuffC.y - 0.04, rx: 0.07, rz: 0.074, cx: cuffC.x, cz: cuffC.z }, { y: cuffC.y + 0.01, rx: 0.075, rz: 0.079, cx: cuffC.x, cz: cuffC.z }], { segs: 14, thick: 0.01 });
    b.add('leather', cuff, { bone: 'shin_' + side, color: C.leatherDark, mat: LEATHER });
    // foot: lathe-style toe cap lofted heel -> toe (local +Y = forward after the rotation), heel block, sole
    const flatBot = (th) => 1 - 0.18 * Math.max(0, Math.cos(th)) ** 3;
    const foot = loft([
      { y: -0.075, rx: 0.04, rz: 0.05, cz: 0.012, f: flatBot },
      { y: -0.035, rx: 0.046, rz: 0.052, cz: 0.008, f: flatBot },
      { y: 0.02, rx: 0.05, rz: 0.044, cz: -0.002, f: flatBot },
      { y: 0.08, rx: 0.052, rz: 0.036, cz: -0.012, f: flatBot },
      { y: 0.13, rx: 0.047, rz: 0.03, cz: -0.017, f: flatBot },
      { y: 0.165, rx: 0.034, rz: 0.022, cz: -0.021, f: flatBot },
      { y: 0.185, rx: 0.014, rz: 0.012, cz: -0.025 },
    ], { segs: 14, capBottom: true });
    foot.applyMatrix4(new THREE.Matrix4().makeRotationX(-Math.PI / 2));   // local +Y -> -Z (toe forward), local +Z -> +Y
    foot.applyMatrix4(M(an.x, an.y - 0.03, an.z - 0.02));
    b.add('leather', foot, { bone: 'foot_' + side, color: (p) => (p.z < an.z - 0.13 ? mul(C.leather, 1.25) : C.leather), mat: LEATHER });
    const heel = box(0.07, 0.04, 0.07, 0.01, 2);
    heel.applyMatrix4(M(an.x, an.y - 0.068, an.z + 0.03));
    b.add('leather', heel, { bone: 'foot_' + side, color: [0.022, 0.017, 0.013], mat: [0.8, 0, 0, 0] });
    const sole = box(0.096, 0.014, 0.25, 0.006, 2);
    sole.applyMatrix4(M(an.x, an.y - 0.081, an.z - 0.07));
    b.add('leather', sole, { bone: 'foot_' + side, color: [0.022, 0.017, 0.013], mat: [0.8, 0, 0, 0] });
    // knee guard (iron) on the front of the boot top
    const kg = shell([{ y: kn.y - 0.06, rx: 0.07, rz: 0.075, cx: kn.x, cz: kn.z }, { y: kn.y + 0.02, rx: 0.075, rz: 0.08, cx: kn.x, cz: kn.z }, { y: kn.y + 0.06, rx: 0.06, rz: 0.07, cx: kn.x, cz: kn.z + 0.005 }], { segs: 8, t0: -0.85, t1: 0.85, thick: 0.01 });
    b.add('metal', kg, { bone: 'shin_' + side, color: C.iron, mat: METAL });
  }

  const order = ['cloth', 'leather', 'metal'];
  const built = b.build(order);
  return {
    type: 'battlemage',
    tpl,
    meshes: [{ ...built, shadow: true }],
    tris: built.tris,
    height: 1.8,
    radius: 0.32,
    // hitboxes (bone-local offsets from the bone origin)
    hitboxes: [
      { part: 'head', bone: 'head', radius: 0.125, offset: [0, 0.085, -0.008] },
      { part: 'body', bone: 'chest', radius: 0.19, height: 0.5, offset: [0, 0.02, 0] },
      { part: 'body', bone: 'hips', radius: 0.18, offset: [0, -0.01, 0] },
      { part: 'limb', bone: 'upperarm_l', radius: 0.07, height: 0.34, offset: [-0.012, -0.145, 0.01] },
      { part: 'limb', bone: 'upperarm_r', radius: 0.07, height: 0.34, offset: [0.012, -0.145, 0.01] },
      { part: 'limb', bone: 'forearm_l', radius: 0.065, height: 0.32, offset: [-0.01, -0.125, -0.015] },
      { part: 'limb', bone: 'forearm_r', radius: 0.065, height: 0.32, offset: [0.01, -0.125, -0.015] },
      { part: 'limb', bone: 'thigh_l', radius: 0.095, height: 0.48, offset: [-0.002, -0.21, -0.006] },
      { part: 'limb', bone: 'thigh_r', radius: 0.095, height: 0.48, offset: [0.002, -0.21, -0.006] },
      { part: 'limb', bone: 'shin_l', radius: 0.075, height: 0.48, offset: [-0.002, -0.2, 0.015] },
      { part: 'limb', bone: 'shin_r', radius: 0.075, height: 0.48, offset: [0.002, -0.2, 0.015] },
    ],
    sockets: {
      wandTip: { bone: 'hand_r', offset: [0.232 - 0.012 - 0.232, -0.105, -0.27] },   // relative to hand bone origin (wrist)
      castHand: { bone: 'hand_l', offset: [0.06, -0.1, -0.03] },
      eyes: { bone: 'head', offset: [0, 0.1, -0.09] },
      aim: { bone: 'chest', offset: [0, 0.02, 0] },
    },
  };
}
