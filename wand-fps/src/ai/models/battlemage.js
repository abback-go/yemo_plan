// OWNER: ai. 잿빛 맹약 전투술사 (Ashen Covenant battle-mage): 1.8 m human in a
// hooded ash-grey war coat with split skirt panels, short shoulder capelet,
// leather harness, bracers and boots, an expressionless pale metal mask with
// ember-green eye slits, and a bone-capped dark wand in the right hand.
// Built once at boot into one skinned geometry with 4 material slots.
import * as THREE from 'three';
import { RigTemplate } from '../kit/rig.js';
import { Builder, loft, shell, ellipsoid, box, tube, sheet, lathe, merge, M, TAU, smooth01, fbm } from '../kit/geo.js';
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
  coat: [0.15, 0.145, 0.14], coatDark: [0.07, 0.067, 0.064], lining: [0.1, 0.028, 0.022], trim: [0.15, 0.05, 0.028],
  trouser: [0.04, 0.038, 0.036], leather: [0.075, 0.045, 0.028], leatherDark: [0.04, 0.026, 0.018],
  mask: [0.5, 0.47, 0.42], iron: [0.2, 0.19, 0.18], brass: [0.5, 0.34, 0.13], wand: [0.045, 0.028, 0.02], bone: [0.52, 0.47, 0.38],
  hoodIn: [0.016, 0.014, 0.013], skin: [0.03, 0.025, 0.022],
};
const CLOTH = [0.86, 0, 0, 0], LEATHER = [0.6, 0, 0, 0], METAL = [0.36, 0.85, 0, 0], BRASS = [0.32, 1, 0, 0];

/** Build the template (geometry + rig template + metadata). */
export function buildBattlemage() {
  const tpl = new RigTemplate(BONES);
  const R = (n) => tpl.rest(n);
  const b = new Builder(tpl.names);
  const pos = (n) => R(n).clone();

  // ---------------------------------------------------------------- torso coat
  const torsoW = byY([[0.9, 'hips'], [1.02, 'hips'], [1.16, 'spine'], [1.3, 'chest'], [1.47, 'chest'], [1.56, 'neck']]);
  const chestF = (th) => 1 + 0.06 * Math.exp(-((Math.sin(th / 2)) ** 2) / 0.04);     // fuller chest front
  const torso = loft([
    { y: 0.86, rx: 0.19, rz: 0.142 },
    { y: 0.95, rx: 0.178, rz: 0.13 },
    { y: 1.04, rx: 0.158, rz: 0.112 },
    { y: 1.16, rx: 0.168, rz: 0.118, f: chestF },
    { y: 1.28, rx: 0.19, rz: 0.132, cz: -0.006, f: chestF },
    { y: 1.37, rx: 0.205, rz: 0.13, cz: -0.004, f: chestF },
    { y: 1.43, rx: 0.2, rz: 0.118 },
    { y: 1.475, rx: 0.15, rz: 0.1 },
    { y: 1.51, rx: 0.07, rz: 0.062 },
  ], { segs: 24 });
  b.add('cloth', torso, { weights: torsoW, color: C.coat, mat: CLOTH });
  // wrap-coat front overlap flap (diagonal), with ember trim edge
  {
    const flap = shell([
      { y: 0.9, rx: 0.197, rz: 0.149 },
      { y: 1.04, rx: 0.165, rz: 0.12 },
      { y: 1.16, rx: 0.176, rz: 0.127, f: chestF },
      { y: 1.28, rx: 0.198, rz: 0.141, cz: -0.006, f: chestF },
      { y: 1.4, rx: 0.208, rz: 0.132, cz: -0.004 },
    ], { segs: 10, t0: -0.75, t1: 0.42, thick: 0.012 });
    b.add('cloth', flap, { weights: torsoW, color: (p) => (p.x > 0.06 ? C.trim : C.coat), mat: CLOTH });
  }
  // chest sigil of the Covenant: broken ring with a rising ember (raised embroidery)
  {
    const ring = [];
    for (let k = 0; k <= 20; k++) { const a = 0.5 + (k / 20) * (TAU - 1.0); ring.push(v3(Math.sin(a) * 0.04, Math.cos(a) * 0.04, 0)); }
    const g = tube(ring, 0.0045, { segs: 5, capStart: true, capEnd: true });
    const flame = tube([v3(0, -0.03, 0), v3(0.006, -0.005, 0), v3(-0.004, 0.02, 0), v3(0, 0.045, 0)], [0.009, 0.008, 0.005, 0.001], { segs: 5, capStart: true });
    const sig = merge([g, flame]);
    sig.applyMatrix4(M(-0.085, 1.29, -0.145, 0, -0.42, 0));
    b.add('cloth', sig, { bone: 'chest', color: C.trim, mat: [0.6, 0, 0.0, 0] });
  }

  // ---------------------------------------------------------------- capelet + high collar
  {
    const scallop = (th) => 1 + 0.035 * Math.cos(th * 9);
    const cape = shell([
      { y: 1.2, rx: 0.275, rz: 0.2, f: scallop },
      { y: 1.3, rx: 0.268, rz: 0.19 },
      { y: 1.4, rx: 0.25, rz: 0.165 },
      { y: 1.47, rx: 0.19, rz: 0.13 },
      { y: 1.52, rx: 0.1, rz: 0.088 },
    ], { segs: 26, t0: 0.55, t1: TAU - 0.55, thick: 0.018 });
    b.add('cloth', cape, { weights: byY([[1.18, 'chest'], [1.45, 'chest'], [1.55, 'neck']]), color: (p, n) => (n.y < -0.3 || (p.z < 0 && n.z > 0.5) ? C.lining : C.coatDark), mat: CLOTH });
    // trim band along the capelet hem
    const hem = shell([{ y: 1.195, rx: 0.279, rz: 0.204, f: scallop }, { y: 1.225, rx: 0.277, rz: 0.201, f: scallop }], { segs: 26, t0: 0.55, t1: TAU - 0.55, thick: 0.022 });
    b.add('cloth', hem, { bone: 'chest', color: C.trim, mat: CLOTH });
  }

  // ---------------------------------------------------------------- hood
  {
    const hoodW = byY([[1.45, 'chest'], [1.53, 'neck'], [1.6, 'head']]);
    // per-ring face opening (half angle), closing over the brow into a peaked crown
    const HR = [
      [1.46, 0.165, 0.15, 0.025, 0.98],
      [1.54, 0.152, 0.152, 0.02, 0.64],
      [1.63, 0.143, 0.152, 0.012, 0.6],
      [1.71, 0.136, 0.148, 0.012, 0.52],
      [1.77, 0.122, 0.138, 0.018, 0.36],
      [1.82, 0.098, 0.12, 0.03, 0.16],
      [1.86, 0.062, 0.09, 0.055, 0.02],
      [1.888, 0.018, 0.035, 0.088, 0.0],
    ];
    const hoodRings = HR.map(([y, rx, rz, cz, h]) => ({ y, rx, rz, cz, ta: h, tb: TAU - h }));
    const hood = shell(hoodRings, { segs: 26, thick: 0.02, t0: 0, t1: TAU - 1e-3 });
    b.add('cloth', hood, { weights: hoodW, color: (p, n) => {
      const out = p.x * n.x + (p.z - 0.02) * n.z + (p.y - 1.66) * n.y;
      return out < 0 ? C.hoodIn : C.coat;
    }, mat: CLOTH });
    // cowl wrapping the neck below the face opening
    const cowl = loft([
      { y: 1.43, rx: 0.15, rz: 0.13, cz: 0.0 },
      { y: 1.5, rx: 0.125, rz: 0.12, cz: -0.004 },
      { y: 1.555, rx: 0.112, rz: 0.118, cz: -0.006, f: (th) => 1 + 0.08 * Math.cos(th) },
    ], { segs: 22 });
    b.add('cloth', cowl, { weights: hoodW, color: C.coatDark, mat: CLOTH });
    // rolled rim along the face opening (follows the per-ring opening edge)
    const pts = [];
    const edge = (k, sgn) => { const [y, rx, rz, cz, h] = HR[k]; return v3(sgn * rx * Math.sin(h), y, cz - rz * Math.cos(h)); };
    for (let k = 1; k <= 6; k++) pts.push(edge(k, -1));
    for (let k = 6; k >= 1; k--) pts.push(edge(k, 1));
    // remove the duplicate apex and pull the rim slightly forward/outward
    pts.splice(6, 1);
    for (const p of pts) p.z -= 0.006;
    b.add('cloth', tube(pts, 0.017, { segs: 7, sx: 1.25 }), { weights: hoodW, color: C.coatDark, mat: CLOTH });
  }

  // ---------------------------------------------------------------- head + mask
  {
    const head = ellipsoid(0.082, 0.105, 0.098, { ws: 14, hs: 10 });
    head.applyMatrix4(M(0, 1.665, 0.005));
    b.add('cloth', head, { bone: 'head', color: C.hoodIn, mat: CLOTH });
    const keel = (y) => (th) => 1 + (y > 1.6 && y < 1.7 ? 0.11 * Math.exp(-((th / 0.16) ** 2)) * Math.sin(((y - 1.6) / 0.1) * Math.PI) : 0);
    const maskRings = [];
    const ys = [1.565, 1.59, 1.615, 1.64, 1.665, 1.69, 1.715, 1.74, 1.765];
    for (const y of ys) {
      const u = (y - 1.565) / 0.2;
      const rx = 0.07 + 0.03 * Math.sin(Math.min(1, u * 1.2) * Math.PI * 0.62);
      const rz = 0.092 + 0.012 * Math.sin(u * Math.PI);
      maskRings.push({ y, rx, rz, cz: 0.0, f: keel(y) });
    }
    const mask = shell(maskRings, { segs: 16, t0: -1.25, t1: 1.25, thick: 0.008 });
    b.add('metal', mask, { bone: 'head', color: (p) => {
      // eye-slit recesses: dark bands
      const eye = Math.abs(p.y - 1.686) < 0.007 && Math.abs(Math.abs(p.x) - 0.036) < 0.024 ? 1 : 0;
      const mouth = Math.abs(p.y - 1.598) < 0.003 && Math.abs(p.x) < 0.03 ? 1 : 0;
      return eye || mouth ? [0.01, 0.01, 0.01] : C.mask;
    }, mat: (p) => (Math.abs(p.y - 1.686) < 0.007 && Math.abs(Math.abs(p.x) - 0.036) < 0.024 ? [0.9, 0, 0, 0] : [0.34, 0.9, 0, 0]) });
    // brow ridge band and rivets
    const brow = shell([{ y: 1.7, rx: 0.098, rz: 0.104 }, { y: 1.712, rx: 0.098, rz: 0.104 }], { segs: 14, t0: -1.1, t1: 1.1, thick: 0.01 });
    b.add('metal', brow, { bone: 'head', color: C.iron, mat: [0.42, 0.9, 0, 0] });
    for (const sx of [-1, 1]) {
      const rv = ellipsoid(0.006, 0.006, 0.004, { ws: 6, hs: 4 });
      rv.applyMatrix4(M(sx * 0.075, 1.655, -0.072, 0, sx * 0.9, 0));
      b.add('metal', rv, { bone: 'head', color: C.brass, mat: BRASS });
    }
    // ember-green eye slits (glow, channel 0)
    for (const sx of [-1, 1]) {
      const sl = box(0.038, 0.0055, 0.004, 0.0015, 1);
      sl.applyMatrix4(M(sx * 0.036, 1.686, -0.1, 0, sx * 0.42, sx * -0.12));
      b.add('metal', sl, { bone: 'head', color: [0.5, 2.6, 0.45], mat: GLOWM, cloth: glowTag(0, 0) });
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
    const top = sh.clone().add(v3(0.01 * s, 0.05, 0));
    const upper = loft(ringsAlong(top, el, [[0, 0.07, 0.075], [0.25, 0.068, 0.07], [0.6, 0.062, 0.062], [1, 0.058, 0.058]]), { segs: 14 });
    b.add('cloth', upper, { weights: armW, color: C.coat, mat: CLOTH });
    // shoulder roll (cloth bunching)
    const roll = ellipsoid(0.085, 0.07, 0.088, { ws: 14, hs: 8 });
    roll.applyMatrix4(M(sh.x + 0.012 * s, sh.y + 0.01, sh.z));
    b.add('cloth', roll, { weights: (p) => [['chest', 0.5], ['upperarm_' + side, 0.5]], color: C.coat, mat: CLOTH });
    // lower sleeve with flared cuff
    const cuffEnd = wr.clone().add(v3(0, 0.02, 0));
    const lower = loft(ringsAlong(el.clone().add(v3(0, 0.02, 0)), cuffEnd, [[0, 0.06, 0.06], [0.45, 0.056, 0.056], [0.8, 0.064, 0.066], [1, 0.078, 0.082]]), { segs: 14 });
    b.add('cloth', lower, { weights: armW, color: C.coat, mat: CLOTH });
    const cuffIn = loft(ringsAlong(cuffEnd.clone().add(v3(0, 0.002, 0)), wr.clone().add(v3(0, 0.07, 0)), [[0, 0.074, 0.078], [1, 0.05, 0.05]]), { segs: 14 });
    // flip inner cuff
    { const ix = cuffIn.index.array; for (let k = 0; k < ix.length; k += 3) { const t = ix[k + 1]; ix[k + 1] = ix[k + 2]; ix[k + 2] = t; } const nn = cuffIn.attributes.normal.array; for (let k = 0; k < nn.length; k++) nn[k] = -nn[k]; }
    b.add('cloth', cuffIn, { bone: 'forearm_' + side, color: C.lining, mat: CLOTH });
    // leather bracer with two straps (only partly visible above the cuff on the casting arm)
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
    // glove
    const hand = handGeo(s, s > 0 ? 'fist' : 'open', 1.0);
    hand.applyMatrix4(M(wr.x, wr.y, wr.z));
    b.add('leather', hand, { bone: 'hand_' + side, color: C.leatherDark, mat: [0.55, 0, 0, 0] });
  }

  // ---------------------------------------------------------------- wand (right hand, points forward -Z at rest)
  {
    const wr = pos('hand_r');
    const c = v3(wr.x - 0.012, wr.y - 0.105, wr.z);
    const prof = [[0.0, 0.11], [0.0145, 0.105], [0.016, 0.085], [0.0135, 0.07], [0.0155, 0.05], [0.0125, 0.03], [0.011, 0.0], [0.0105, -0.06], [0.009, -0.12], [0.0075, -0.18], [0.0062, -0.22], [0.0055, -0.245]];
    const shaft = lathe(prof.map(([r, y]) => [r, y]).reverse().reverse(), { segs: 10 });
    // lathe expects ascending y
    const shaftG = lathe([...prof].sort((p, q) => p[1] - q[1]), { segs: 10, capBottom: true, capTop: true });
    void shaft;
    shaftG.applyMatrix4(new THREE.Matrix4().makeRotationX(-Math.PI / 2));   // +Y -> -Z
    shaftG.applyMatrix4(M(c.x, c.y, c.z));
    b.add('leather', shaftG, { bone: 'hand_r', color: (p) => (p.z > c.z + 0.03 ? C.leatherDark : C.wand), mat: [0.42, 0, 0, 0] });
    // bone pommel ring + tip cage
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
  // left-hand casting glow (channel 3; invisible unless lobbing an orb)
  {
    const wr = pos('hand_l');
    const g = ellipsoid(0.05, 0.05, 0.05, { ws: 10, hs: 8 });
    g.applyMatrix4(M(wr.x + 0.035, wr.y - 0.09, wr.z));
    b.add('metal', g, { bone: 'hand_l', color: [0.45, 2.2, 0.35], mat: GLOWM, cloth: glowTag(3, 0.2) });
  }

  // ---------------------------------------------------------------- belt, harness, pouches, grimoire, vials
  {
    const beltW = byY([[0.9, 'hips'], [1.06, 'hips'], [1.12, 'spine']]);
    const belt = shell([{ y: 0.955, rx: 0.2, rz: 0.152 }, { y: 1.015, rx: 0.188, rz: 0.142 }], { segs: 26, thick: 0.014 });
    b.add('leather', belt, { weights: beltW, color: C.leather, mat: LEATHER });
    const buckle = box(0.05, 0.046, 0.012, 0.004, 1);
    buckle.applyMatrix4(M(0.0, 0.985, -0.158));
    b.add('metal', buckle, { bone: 'hips', color: C.brass, mat: BRASS });
    // pouches
    for (const [x, z, ry] of [[0.16, -0.08, 0.9], [0.19, 0.04, 1.5], [-0.16, -0.09, -0.85]]) {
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
      const th = -0.9 + t * 0.0;
      void th;
      const y = 1.46 - t * 0.5;
      const x = 0.14 - t * 0.3;
      const rz = 0.14 + 0.02 * Math.sin(t * Math.PI);
      const z = -Math.sqrt(Math.max(0, 1 - (x / 0.215) ** 2)) * rz - 0.012;
      band.push(v3(x, y, z));
    }
    const bandG = tube(band, 0.022, { segs: 6, sx: 0.28 });
    b.add('leather', bandG, { weights: torsoW, color: C.leatherDark, mat: LEATHER });
    for (let k = 3; k <= 9; k += 2) {
      const p = band[k];
      const vial = lathe([[0.0, -0.028], [0.009, -0.026], [0.01, 0.012], [0.005, 0.018], [0.006, 0.028], [0.0, 0.03]], { segs: 8 });
      vial.applyMatrix4(M(p.x, p.y, p.z - 0.012, 0, 0, 0.55));
      b.add('metal', vial, { weights: torsoW, color: [0.22, 0.95, 0.18], mat: GLOWM, cloth: glowTag(2, 0.1) });
      const cap = lathe([[0.0, 0.028], [0.0065, 0.028], [0.0065, 0.036], [0.0, 0.036]], { segs: 8 });
      cap.applyMatrix4(M(p.x, p.y, p.z - 0.012, 0, 0, 0.55));
      b.add('metal', cap, { weights: torsoW, color: C.brass, mat: BRASS });
    }
    // grimoire on chain at left hip
    const book = box(0.15, 0.2, 0.05, 0.008, 2);
    book.applyMatrix4(M(-0.225, 0.8, 0.03, 0.05, -1.35, 0.08));
    b.add('leather', book, { bone: 'hips', color: [0.06, 0.02, 0.016], mat: [0.5, 0, 0, 0] });
    for (const [dy, dz] of [[0.09, -0.065], [-0.09, -0.065], [0.09, 0.065], [-0.09, 0.065]]) {
      const cn = box(0.026, 0.026, 0.056, 0.004, 1);
      cn.applyMatrix4(M(-0.225 + 0.005, 0.8 + dy, 0.03 + dz, 0.05, -1.35, 0.08));
      b.add('metal', cn, { bone: 'hips', color: C.brass, mat: BRASS });
    }
    const chain = [];
    for (let k = 0; k <= 6; k++) chain.push(v3(-0.19 - k * 0.006, 0.97 - k * 0.012 - Math.sin(k / 6 * Math.PI) * 0.02, -0.06 + k * 0.012));
    b.add('metal', tube(chain, 0.005, { segs: 4 }), { bone: 'hips', color: C.iron, mat: METAL });
  }

  // ---------------------------------------------------------------- coat skirt panels (split coat)
  {
    const panels = [
      { bone: 'coat_fl', t0: -1.5, t1: -0.07, len: 0.6 },
      { bone: 'coat_fr', t0: 0.07, t1: 1.5, len: 0.6 },
      { bone: 'coat_br', t0: 1.58, t1: Math.PI - 0.03, len: 0.66 },
      { bone: 'coat_bl', t0: Math.PI + 0.03, t1: TAU - 1.58, len: 0.66 },
    ];
    const rows = 9, cols = 9;
    for (const pn of panels) {
      const grid = [];
      for (let j = 0; j < rows; j++) {
        const v = j / (rows - 1);
        const y = 0.985 - v * pn.len;
        const rx = 0.192 + v * 0.11 + v * v * 0.03, rz = 0.146 + v * 0.085 + v * v * 0.02;
        const row = [];
        for (let i = 0; i < cols; i++) {
          const u = i / (cols - 1);
          const th = pn.t0 + (pn.t1 - pn.t0) * u;
          // singed, uneven hem: shorten the lower edge with noise
          const ragged = j === rows - 1 ? (fbm(th * 3.1, 0.5, 0.2, 41, 2) - 0.5) * 0.09 : 0;
          row.push(v3(Math.sin(th) * rx, y + ragged + (v > 0 ? 0.008 * Math.sin(u * Math.PI * 3 + th) * v : 0), -Math.cos(th) * rz));
        }
        grid.push(row);
      }
      const g = sheet(grid, { thick: 0.014 });
      b.add('cloth', g, {
        weights: (p) => { const v = smooth01(0.98, 0.84, p.y); return [['hips', 1 - v], [pn.bone, v]]; },
        color: (p, n) => {
          const outward = p.x * n.x + p.z * n.z;
          const hem = p.y < 0.985 - pn.len + 0.06;
          return outward < 0 ? C.lining : hem ? C.trim : C.coat;
        },
        mat: CLOTH,
      });
    }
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
    // foot
    const foot = loft([
      { y: -0.135, rx: 0.045, rz: 0.06, cz: 0 },
      { y: -0.09, rx: 0.05, rz: 0.075 },
      { y: -0.03, rx: 0.048, rz: 0.07 },
      { y: 0.03, rx: 0.038, rz: 0.05 },
      { y: 0.08, rx: 0.025, rz: 0.03 },
    ], { segs: 12, capTop: true, capBottom: true });
    // lay the foot loft along -Z (toe forward): +Y axis -> -Z
    foot.applyMatrix4(new THREE.Matrix4().makeRotationX(-Math.PI / 2));
    foot.applyMatrix4(M(an.x, an.y - 0.035, an.z - 0.055, 0, 0, 0, [1, 0.62, 1]));
    b.add('leather', foot, { bone: 'foot_' + side, color: C.leather, mat: LEATHER });
    const sole = box(0.1, 0.022, 0.27, 0.008, 2);
    sole.applyMatrix4(M(an.x, an.y - 0.078, an.z - 0.05));
    b.add('leather', sole, { bone: 'foot_' + side, color: [0.02, 0.016, 0.012], mat: [0.8, 0, 0, 0] });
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
      castHand: { bone: 'hand_l', offset: [0.035, -0.09, 0] },
      eyes: { bone: 'head', offset: [0, 0.1, -0.09] },
      aim: { bone: 'chest', offset: [0, 0.02, 0] },
    },
  };
}
