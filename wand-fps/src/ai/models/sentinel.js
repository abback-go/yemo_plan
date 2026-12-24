// OWNER: ai. 석상 파수병 (stone sentinel): a 2.4 m hunched guardian statue of
// the Academy, corrupted by the Ashen Covenant.
//
// r1 remodel: every limb segment is a lumpy molten core (dark basalt veined
// with the crack mask) clad in 2-3 chiselled, FBM-displaced boulder chunks
// (kit/geo.js rock(): icosphere + planar cuts + displacement + cavity). The
// gaps between chunks expose the glowing core, so there are no capped tubes
// and no flat emissive discs. Chunk tint carries cavity AO (dark in hollows)
// and edge wear (pale on ridges); the crack mask scale differs per part
// (aCloth.z: fine on the hands and helm, coarse on the chest).
// Keeps the T-visor helm and the molten back core (weakpoint, 'head').
// Every vertex is RIGIDLY bound to one bone so the statue shatters along its
// chunks: limb bones plus the separate pec / pauldron chunk bones become
// ragdoll pieces (21 large), with 12 hidden rubble chunks (bone scale 0) that
// appear on death.
import * as THREE from 'three';
import { RigTemplate } from '../kit/rig.js';
import { Builder, loft, shell, ellipsoid, box, tube, lathe, M, fbm, jitter, rock, along } from '../kit/geo.js';
import { ringsAlong, v3 } from './common.js';
import { glowTag, GLOWM } from './common.js';

export const BONES = [
  ['root', null, [0, 0, 0]],
  ['hips', 'root', [0, 1.12, 0.02]],
  ['spine', 'hips', [0, 1.38, 0.02]],
  ['chest', 'spine', [0, 1.62, 0.0]],
  ['neck', 'chest', [0, 1.98, -0.08]],
  ['head', 'neck', [0, 2.06, -0.12]],
  ['upperarm_l', 'chest', [-0.56, 1.9, 0.02]],
  ['forearm_l', 'upperarm_l', [-0.66, 1.38, 0.04]],
  ['hand_l', 'forearm_l', [-0.7, 0.94, 0.02]],
  ['upperarm_r', 'chest', [0.56, 1.9, 0.02]],
  ['forearm_r', 'upperarm_r', [0.66, 1.38, 0.04]],
  ['hand_r', 'forearm_r', [0.7, 0.94, 0.02]],
  ['thigh_l', 'hips', [-0.24, 1.06, 0.02]],
  ['shin_l', 'thigh_l', [-0.27, 0.6, -0.02]],
  ['foot_l', 'shin_l', [-0.28, 0.14, 0.04]],
  ['thigh_r', 'hips', [0.24, 1.06, 0.02]],
  ['shin_r', 'thigh_r', [0.27, 0.6, -0.02]],
  ['foot_r', 'shin_r', [0.28, 0.14, 0.04]],
  // separable armour boulders (own shatter pieces; bone origin = chunk centre)
  ['pec_l', 'chest', [-0.2, 1.73, -0.16]],
  ['pec_r', 'chest', [0.2, 1.73, -0.16]],
  ['pauld_l', 'upperarm_l', [-0.62, 2.0, 0.02]],
  ['pauld_r', 'upperarm_r', [0.6, 1.99, 0.02]],
];
// rubble chunks hidden inside the body (bone scale 0) until the statue shatters: [x, y, z, size]
const CHUNKS = [
  [-0.18, 1.7, -0.1, 0.11], [0.2, 1.65, 0.05, 0.13], [0.0, 1.45, 0.0, 0.1], [-0.25, 1.85, 0.08, 0.09], [0.27, 1.82, -0.05, 0.1],
  [0.05, 1.2, 0.08, 0.12], [-0.1, 1.05, -0.05, 0.09], [0.12, 1.95, 0.1, 0.08], [-0.05, 1.6, 0.18, 0.11], [0.15, 1.35, -0.12, 0.08],
  [-0.2, 1.3, 0.1, 0.1], [0.0, 1.9, -0.15, 0.09],
];
CHUNKS.forEach(([x, y, z], k) => BONES.push(['chunk' + k, 'root', [x, y, z]]));

// aMat presets: [roughness, metalness, emissive, mode(1 = glow only inside the crack mask)]
const PLATE = [0.86, 0, 0.12, 1];        // carved boulder: faint glow only inside deep cracks
const BODY = [0.62, 0, 1.45, 1];         // molten core between the boulders: cracks glow hard
const TRIM = [0.66, 0, 0.0, 0];          // polished trim bands
const RUNE = [0.78, 0, 1.6, 1];          // rune-carved chunks (mask runes glow)

/** Weathered granite tint: lighter upper chunks, grime toward the feet, mottling. */
function weatherK(p, base) {
  const n = fbm(p.x * 2.6, p.y * 2.6, p.z * 2.6, 5, 3);
  const grime = 0.7 + 0.3 * Math.min(1, Math.max(0, (p.y - 0.15) / 1.4));
  return base * 0.62 * grime * (0.78 + 0.44 * n);
}
function weather(base = 1) {
  return (p) => { const k = weatherK(p, base); return [k * 0.96, k * 0.95, k * 0.97]; };
}
/** Rock tint with cavity AO (dark hollows) and edge wear (pale chipped ridges), slight grime low. */
function rockTint(base = 1) {
  return (p, n, k, g) => {
    const cav = g && g.userData.cav ? g.userData.cav[k] : 0;
    let c = weatherK(p, base);
    c *= cav > 0 ? 1 - 0.68 * Math.min(1, cav) : 1 + 0.55 * Math.min(1, -cav);
    const low = Math.max(0, 1 - p.y / 0.9) * 0.25;
    return [c * (0.97 - low * 0.12), c * (0.95 + low * 0.05), c * (0.95 - low * 0.15)];
  };
}
const CORE = (p) => { const n = fbm(p.x * 5, p.y * 5, p.z * 5, 19, 2); const k = 0.09 + 0.05 * n; return [k * 1.15, k * 0.82, k * 0.7]; };
const SEAMC = [0.08, 0.05, 0.04];
/** aCloth for surface vertices: z = crack-mask scale for this part. */
const MS = (scale) => () => [0, 0, scale, 0];

export function buildSentinel() {
  const tpl = new RigTemplate(BONES);
  const R = (n) => tpl.rest(n).clone();
  const b = new Builder(tpl.names);
  const chip = (g, a = 0.008, f = 9, s = 1) => jitter(g, a, f, s);
  let seed = 100;
  /** One boulder on `bone`, centred at c; its Y axis along `axis` (segment direction) if given. */
  const stone = (bone, c, rx, ry, rz, o = {}) => {
    const g = rock(rx, ry, rz, { detail: o.detail ?? 2, seed: seed++, cuts: o.cuts ?? 7, flat: 1, disp: o.disp ?? Math.min(0.045, 0.12 * Math.min(rx, ry, rz)), cutMin: o.cutMin ?? 0.56, cutVar: 0.22, flatBottom: o.flatBottom, flatTop: o.flatTop });
    if (o.rot) g.applyMatrix4(M(0, 0, 0, o.rot[0], o.rot[1], o.rot[2]));
    if (o.axis) g.applyMatrix4(along(v3(0, 0, 0), o.axis));
    g.applyMatrix4(M(c.x, c.y, c.z));
    b.add('stone', g, { bone, color: rockTint(o.tint ?? 1), mat: o.mat || PLATE, cloth: MS(o.ms ?? 1) });
    return g;
  };
  /** Lumpy molten core along a segment a->c. */
  const coreLimb = (bone, a, c, r0, r1, ms = 1) => {
    const rings = [];
    const N = 6, sd = seed++;
    for (let k = 0; k <= N; k++) {
      const t = k / N;
      const lump = (th) => 1 + 0.12 * (fbm(Math.cos(th) * 1.3 + t * 2.7, Math.sin(th) * 1.3, sd * 0.37, 23, 2) - 0.5) * 2;
      const r = (r0 + (r1 - r0) * t) * (k === 0 || k === N ? 0.82 : 1);
      rings.push([t, r, r, lump]);
    }
    const g = loft(ringsAlong(a, c, rings), { segs: 14, capTop: true, capBottom: true });
    b.add('stone', g, { bone, color: CORE, mat: BODY, cloth: MS(ms) });
  };
  const dirOf = (a, c) => c.clone().sub(a).normalize();

  // ---------------------------------------------------------------- pelvis (hips)
  {
    const pel = loft([
      { y: 0.96, rx: 0.26, rz: 0.2 }, { y: 1.04, rx: 0.32, rz: 0.24 }, { y: 1.16, rx: 0.33, rz: 0.245 }, { y: 1.27, rx: 0.29, rz: 0.22 },
    ], { segs: 20, capBottom: true });
    b.add('stone', pel, { bone: 'hips', color: CORE, mat: BODY, cloth: MS(0.9) });
    // girdle boulder and a carved rune boss
    stone('hips', v3(0, 1.17, 0.0), 0.37, 0.13, 0.28, { detail: 3, flatTop: 0.7, flatBottom: 0.72, cutMin: 0.7, ms: 0.85 });
    const boss = lathe([[0.0, -0.03], [0.085, -0.03], [0.095, 0.0], [0.065, 0.03], [0.0, 0.04]], { segs: 16 });
    boss.applyMatrix4(new THREE.Matrix4().makeRotationX(-Math.PI / 2));
    boss.applyMatrix4(M(0, 1.17, -0.3));
    b.add('stone', chip(boss, 0.006, 14, 3), { bone: 'hips', color: weather(1.1), mat: RUNE, cloth: MS(1.5) });
    // faulds: front pair follow the thighs, the back and sides hang from the pelvis
    stone('thigh_l', v3(-0.2, 0.95, -0.17), 0.15, 0.14, 0.08, { rot: [0.25, 0.2, 0.08], ms: 1.1 });
    stone('thigh_r', v3(0.2, 0.95, -0.17), 0.15, 0.14, 0.08, { rot: [0.25, -0.2, -0.08], ms: 1.1 });
    stone('hips', v3(0.0, 0.98, 0.21), 0.24, 0.15, 0.09, { rot: [-0.25, 0, 0], ms: 1.1 });
    stone('hips', v3(-0.31, 0.99, 0.02), 0.08, 0.14, 0.15, { rot: [0, 0, 0.2], ms: 1.1 });
    stone('hips', v3(0.31, 0.99, 0.02), 0.08, 0.14, 0.15, { rot: [0, 0, -0.2], ms: 1.1 });
  }

  // ---------------------------------------------------------------- abdomen (spine): core + stacked boulders
  {
    const core = loft([{ y: 1.22, rx: 0.26, rz: 0.19 }, { y: 1.4, rx: 0.29, rz: 0.21 }, { y: 1.58, rx: 0.35, rz: 0.24 }], { segs: 20 });
    b.add('stone', core, { bone: 'spine', color: CORE, mat: BODY, cloth: MS(0.8) });
    stone('spine', v3(0.02, 1.33, -0.08), 0.27, 0.085, 0.16, { rot: [0.08, 0.05, 0.04], flatTop: 0.72, flatBottom: 0.72, ms: 0.9 });
    stone('spine', v3(-0.02, 1.46, -0.1), 0.3, 0.08, 0.17, { rot: [0.12, -0.06, -0.05], flatTop: 0.72, flatBottom: 0.72, ms: 0.9 });
    stone('spine', v3(0.0, 1.42, 0.14), 0.26, 0.12, 0.1, { rot: [-0.1, 0, 0], ms: 0.9 });
  }

  // ---------------------------------------------------------------- chest: core, pec boulders, back boulders, core crystal, collar
  {
    const bodyR = [
      { y: 1.5, rx: 0.33, rz: 0.22 }, { y: 1.62, rx: 0.4, rz: 0.26 }, { y: 1.75, rx: 0.44, rz: 0.28 }, { y: 1.87, rx: 0.43, rz: 0.27 }, { y: 1.96, rx: 0.34, rz: 0.22 }, { y: 2.02, rx: 0.2, rz: 0.15 },
    ];
    b.add('stone', loft(bodyR, { segs: 22, capTop: true }), { bone: 'chest', color: CORE, mat: BODY, cloth: MS(0.75) });
    // pectoral boulders (separate pieces); the left one bears the defaced Academy rune
    stone('pec_l', R('pec_l'), 0.25, 0.23, 0.16, { detail: 3, rot: [0.15, 0.3, 0.12], cutMin: 0.66, mat: RUNE, ms: 0.7 });
    stone('pec_r', R('pec_r'), 0.24, 0.22, 0.16, { detail: 3, rot: [0.18, -0.28, -0.1], cutMin: 0.64, ms: 0.75 });
    // sternum chunk
    stone('chest', v3(0.0, 1.92, -0.12), 0.2, 0.1, 0.12, { rot: [0.3, 0, 0], ms: 0.9 });
    // back boulders leave a vertical slot for the molten core
    stone('chest', v3(-0.22, 1.76, 0.16), 0.22, 0.24, 0.13, { detail: 3, rot: [-0.12, -0.35, 0.08], ms: 0.75 });
    stone('chest', v3(0.22, 1.76, 0.16), 0.22, 0.24, 0.13, { detail: 3, rot: [-0.12, 0.35, -0.08], ms: 0.75 });
    stone('chest', v3(0.0, 1.55, 0.17), 0.24, 0.09, 0.1, { rot: [-0.2, 0, 0], ms: 0.9 });
    // core crystal in the slot (weakpoint) and its cage ribs
    const core = lathe([[0.0, -0.17], [0.06, -0.1], [0.085, 0.0], [0.06, 0.1], [0.0, 0.17]], { segs: 8 });
    core.applyMatrix4(M(0, 1.73, 0.3, 0.25, 0, 0));
    b.add('stone', core, { bone: 'chest', color: [5.2, 1.7, 0.35], mat: GLOWM, cloth: glowTag(0, 0.12) });
    const coreIn = ellipsoid(0.1, 0.2, 0.08, { ws: 10, hs: 8 });
    coreIn.applyMatrix4(M(0, 1.73, 0.26));
    b.add('stone', coreIn, { bone: 'chest', color: SEAMC, mat: [0.4, 0, 3.0, 0] });
    for (const y of [1.6, 1.73, 1.86]) {
      b.add('stone', tube([v3(-0.09, y, 0.3), v3(0, y + 0.015, 0.35), v3(0.09, y, 0.3)], 0.014, { segs: 5 }), { bone: 'chest', color: weather(0.8), mat: TRIM });
    }
    // gorget: broken collar ring
    const g = chip(shell([{ y: 1.95, rx: 0.3, rz: 0.23, cz: -0.04 }, { y: 2.02, rx: 0.24, rz: 0.2, cz: -0.06 }], { segs: 22, thick: 0.045, t0: -2.6, t1: 2.6 }), 0.01, 9, 9);
    b.add('stone', g, { bone: 'chest', color: weather(0.88), mat: PLATE, cloth: MS(1.2) });
  }

  // ---------------------------------------------------------------- head: T-visor helm, rock-shard crown
  {
    const neck = loft([{ y: 1.94, rx: 0.12, rz: 0.11, cz: -0.08 }, { y: 2.08, rx: 0.11, rz: 0.1, cz: -0.1 }], { segs: 12 });
    b.add('stone', neck, { bone: 'neck', color: CORE, mat: BODY, cloth: MS(1.4) });
    const face = (th) => 1 - 0.1 * Math.exp(-((th / 0.5) ** 2));     // flattened face plane
    const helmR = [
      { y: 2.0, rx: 0.15, rz: 0.16, cz: -0.12 }, { y: 2.08, rx: 0.17, rz: 0.18, cz: -0.12, f: face }, { y: 2.18, rx: 0.175, rz: 0.19, cz: -0.12, f: face },
      { y: 2.28, rx: 0.165, rz: 0.18, cz: -0.115, f: face }, { y: 2.35, rx: 0.13, rz: 0.15, cz: -0.11 }, { y: 2.39, rx: 0.07, rz: 0.09, cz: -0.1 },
    ];
    const helm = chip(loft(helmR, { segs: 26, capTop: true, capBottom: true }), 0.009, 11, 12);
    b.add('stone', helm, {
      bone: 'head',
      color: (p) => (Math.abs(p.y - 2.19) < 0.022 && p.z < -0.2 && Math.abs(p.x) < 0.13) || (Math.abs(p.x) < 0.022 && p.z < -0.2 && p.y < 2.19 && p.y > 2.08) ? SEAMC : weather(1.05)(p),
      mat: PLATE, cloth: MS(1.6),
    });
    // visor glow (T slit) - channel 0 'core'
    const slit = box(0.24, 0.026, 0.03, 0.008, 1);
    slit.applyMatrix4(M(0, 2.19, -0.3));
    b.add('stone', slit, { bone: 'head', color: [5.5, 1.9, 0.4], mat: GLOWM, cloth: glowTag(0, 0.08) });
    const slitV = box(0.03, 0.1, 0.03, 0.008, 1);
    slitV.applyMatrix4(M(0, 2.13, -0.3));
    b.add('stone', slitV, { bone: 'head', color: [3.2, 1.0, 0.22], mat: GLOWM, cloth: glowTag(0, 0.08) });
    // brow ridge boulder + cheek guards
    stone('head', v3(0, 2.25, -0.25), 0.19, 0.045, 0.07, { rot: [0.15, 0, 0], cutMin: 0.7, tint: 1.12, ms: 1.6 });
    stone('head', v3(-0.15, 2.12, -0.2), 0.05, 0.09, 0.08, { rot: [0, 0.3, 0.1], ms: 1.6 });
    stone('head', v3(0.15, 2.12, -0.2), 0.05, 0.09, 0.08, { rot: [0, -0.3, -0.1], ms: 1.6 });
    // crown of broken shards (back half arc, uneven)
    const LEN = [0.16, 0.26, 0.12, 0.32, 0.1, 0.24, 0.15];
    for (let k = 0; k < 7; k++) {
      const a = Math.PI * (0.5 + (k / 6));
      const base = v3(Math.sin(a) * 0.14, 2.3, -0.11 - Math.cos(a) * 0.15);
      const out = v3(Math.sin(a) * 0.5, 1, -Math.cos(a) * 0.5).normalize();
      const len = LEN[k];
      const g = rock(0.03 + len * 0.08, len * 0.5, 0.025 + len * 0.06, { detail: 1, seed: 300 + k, cuts: 3, disp: 0.008, cutMin: 0.5 });
      g.applyMatrix4(along(v3(0, 0, 0), out));
      const c = base.clone().addScaledVector(out, len * 0.45);
      g.applyMatrix4(M(c.x, c.y, c.z));
      b.add('stone', g, { bone: 'head', color: rockTint(1.0), mat: PLATE, cloth: MS(1.6) });
    }
  }

  // ---------------------------------------------------------------- arms
  for (const s of [-1, 1]) {
    const side = s < 0 ? 'l' : 'r';
    const sh = R('upperarm_' + side), el = R('forearm_' + side), wr = R('hand_' + side);
    const ua = dirOf(sh, el), fa = dirOf(el, wr);
    // molten upper arm + two boulder sleeves
    coreLimb('upperarm_' + side, sh.clone().add(v3(0, 0.04, 0)), el, 0.135, 0.115, 1);
    stone('upperarm_' + side, sh.clone().lerp(el, 0.36), 0.16, 0.14, 0.15, { axis: ua, ms: 1 });
    stone('upperarm_' + side, sh.clone().lerp(el, 0.76), 0.14, 0.11, 0.14, { axis: ua, ms: 1.05, tint: 0.92 });
    // pauldron: a big boulder dome (left one heavier and rune-cut: asymmetric silhouette)
    const pd = R('pauld_' + side);
    stone('pauld_' + side, pd, s < 0 ? 0.29 : 0.25, s < 0 ? 0.2 : 0.17, s < 0 ? 0.27 : 0.24, { detail: 3, flatBottom: 0.38, rot: [0.1 * s, 0.4 * s, -0.22 * s], mat: s < 0 ? RUNE : PLATE, tint: 1.08, ms: 0.8 });
    stone('pauld_' + side, pd.clone().add(v3(0.12 * s, -0.12, 0.02)), 0.13, 0.1, 0.18, { rot: [0, 0, -0.6 * s], ms: 0.9 });
    // forearm: elbow cop, molten core, flared vambrace boulder
    coreLimb('forearm_' + side, el, wr.clone().add(v3(0, 0.02, 0)), 0.115, 0.1, 1.1);
    stone('forearm_' + side, el.clone().add(v3(0, -0.02, 0.07)), 0.12, 0.11, 0.1, { rot: [0.4, 0, 0], ms: 1.2, tint: 0.95 });
    stone('forearm_' + side, el.clone().lerp(wr, 0.58), 0.165, 0.2, 0.16, { axis: fa, detail: 3, ms: 1.1 });
    // massive fist: palm boulder, knuckle stones, thumb, molten wrist
    const hc = wr.clone().add(v3(0, -0.15, 0));
    stone('hand_' + side, hc, 0.1, 0.125, 0.13, { detail: 3, ms: 1.8, tint: 0.95 });
    for (let k = 0; k < 4; k++) {
      stone('hand_' + side, v3(wr.x - 0.045 * s, wr.y - 0.25, wr.z - 0.085 + k * 0.057), 0.042, 0.045, 0.032, { detail: 1, rot: [0, 0, 0.15 * s], ms: 2.2 });
    }
    stone('hand_' + side, v3(wr.x - 0.08 * s, wr.y - 0.14, wr.z - 0.115), 0.035, 0.065, 0.035, { detail: 1, rot: [0.3, 0, -0.3 * s], ms: 2.2 });
    coreLimb('hand_' + side, wr.clone().add(v3(0, 0.02, 0)), wr.clone().add(v3(0, -0.12, 0)), 0.09, 0.09, 1.6);
  }

  // ---------------------------------------------------------------- legs
  for (const s of [-1, 1]) {
    const side = s < 0 ? 'l' : 'r';
    const hp = R('thigh_' + side), kn = R('shin_' + side), an = R('foot_' + side);
    const td = dirOf(hp, kn), sd = dirOf(kn, an);
    coreLimb('thigh_' + side, hp.clone().add(v3(0, 0.08, 0)), kn, 0.18, 0.14, 0.95);
    stone('thigh_' + side, hp.clone().lerp(kn, 0.32).add(v3(0, 0, -0.02)), 0.2, 0.15, 0.2, { axis: td, ms: 0.95 });
    stone('thigh_' + side, hp.clone().lerp(kn, 0.74).add(v3(0, 0, -0.03)), 0.18, 0.12, 0.18, { axis: td, ms: 1, tint: 0.93 });
    // knee: rune-cut poleyn boulder
    stone('shin_' + side, kn.clone().add(v3(0, 0.0, -0.08)), 0.14, 0.12, 0.1, { rot: [0.2, 0, 0], mat: RUNE, ms: 1.2, tint: 1.05 });
    coreLimb('shin_' + side, kn, an.clone().add(v3(0, 0.02, 0)), 0.14, 0.11, 1);
    stone('shin_' + side, kn.clone().lerp(an, 0.55).add(v3(0, 0, -0.02)), 0.16, 0.22, 0.155, { axis: sd, detail: 3, ms: 1.05, tint: 0.88 });
    // sabaton: wedge boulder with a flat sole, separate toe stone
    stone('foot_' + side, v3(an.x, an.y - 0.06, an.z - 0.06), 0.14, 0.09, 0.2, { detail: 3, flatBottom: 0.55, ms: 1.3, tint: 0.78 });
    stone('foot_' + side, v3(an.x + 0.01 * s, an.y - 0.09, an.z - 0.27), 0.1, 0.06, 0.08, { flatBottom: 0.4, ms: 1.4, tint: 0.74 });
    coreLimb('foot_' + side, an.clone().add(v3(0, 0.06, 0)), an.clone().add(v3(0, -0.04, -0.03)), 0.1, 0.1, 1.2);
  }

  // ---------------------------------------------------------------- rubble chunks (collapsed until the statue shatters)
  CHUNKS.forEach(([x, y, z, r], k) => {
    const g = rock(r * 1.2, r, r * 1.05, { detail: 1, seed: 500 + k, cuts: 4, disp: r * 0.15, cutMin: 0.5 });
    g.applyMatrix4(M(x, y, z, k * 0.7, k * 1.3, k * 0.4));
    b.add('stone', g, { bone: 'chunk' + k, color: k % 4 === 1 ? CORE : rockTint(0.9), mat: k % 4 === 1 ? BODY : PLATE, cloth: MS(1.4) });
  });

  const built = b.build(['stone']);
  return {
    type: 'sentinel',
    tpl,
    meshes: [{ ...built, shadow: true }],
    tris: built.tris,
    chunks: CHUNKS.map((c, k) => ({ bone: 'chunk' + k, r: c[3] })),
    height: 2.4,
    radius: 0.55,
    hitboxes: [
      { part: 'head', bone: 'head', radius: 0.19, offset: [0, 0.14, -0.12] },
      { part: 'head', bone: 'chest', radius: 0.15, offset: [0, 0.11, 0.33], core: true },
      { part: 'body', bone: 'chest', radius: 0.36, height: 0.82, offset: [0, 0.12, -0.02] },
      { part: 'body', bone: 'hips', radius: 0.33, offset: [0, 0.0, 0.0] },
      { part: 'limb', bone: 'upperarm_l', radius: 0.19, height: 0.62, offset: [-0.04, -0.22, 0.01] },
      { part: 'limb', bone: 'upperarm_r', radius: 0.19, height: 0.62, offset: [0.04, -0.22, 0.01] },
      { part: 'limb', bone: 'forearm_l', radius: 0.16, height: 0.66, offset: [-0.02, -0.28, -0.01] },
      { part: 'limb', bone: 'forearm_r', radius: 0.16, height: 0.66, offset: [0.02, -0.28, -0.01] },
      { part: 'limb', bone: 'thigh_l', radius: 0.19, height: 0.6, offset: [-0.01, -0.22, -0.01] },
      { part: 'limb', bone: 'thigh_r', radius: 0.19, height: 0.6, offset: [0.01, -0.22, -0.01] },
      { part: 'limb', bone: 'shin_l', radius: 0.16, height: 0.56, offset: [0, -0.2, -0.02] },
      { part: 'limb', bone: 'shin_r', radius: 0.16, height: 0.56, offset: [0, -0.2, -0.02] },
    ],
    sockets: {
      handL: { bone: 'hand_l', offset: [0, -0.18, -0.02] },
      handR: { bone: 'hand_r', offset: [0, -0.18, -0.02] },
      eyes: { bone: 'head', offset: [0, 0.13, -0.2] },
      core: { bone: 'chest', offset: [0, 0.11, 0.33] },
      aim: { bone: 'chest', offset: [0, 0.05, 0] },
    },
    // shatter pieces: bone -> { r: particle radius, c: centre in bone-local space }
    pieces: {
      hips: { r: 0.3, c: [0, 0.0, 0] }, spine: { r: 0.27, c: [0, 0.08, -0.02] }, chest: { r: 0.36, c: [0, 0.14, 0.05] }, head: { r: 0.18, c: [0, 0.14, -0.08] },
      pec_l: { r: 0.2, c: [0, 0, 0] }, pec_r: { r: 0.2, c: [0, 0, 0] }, pauld_l: { r: 0.22, c: [0, 0, 0] }, pauld_r: { r: 0.2, c: [0, 0, 0] },
      upperarm_l: { r: 0.17, c: [-0.05, -0.26, 0.01] }, forearm_l: { r: 0.16, c: [-0.02, -0.22, -0.01] }, hand_l: { r: 0.13, c: [0, -0.16, -0.02] },
      upperarm_r: { r: 0.17, c: [0.05, -0.26, 0.01] }, forearm_r: { r: 0.16, c: [0.02, -0.22, -0.01] }, hand_r: { r: 0.13, c: [0, -0.16, -0.02] },
      thigh_l: { r: 0.18, c: [-0.015, -0.23, -0.02] }, shin_l: { r: 0.15, c: [0, -0.23, 0.0] }, foot_l: { r: 0.12, c: [0, -0.06, -0.1] },
      thigh_r: { r: 0.18, c: [0.015, -0.23, -0.02] }, shin_r: { r: 0.15, c: [0, -0.23, 0.0] }, foot_r: { r: 0.12, c: [0, -0.06, -0.1] },
    },
  };
}
