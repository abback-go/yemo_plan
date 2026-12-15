// OWNER: ai. 석상 파수병 (stone sentinel): a 2.4 m hunched guardian statue of
// the Academy, corrupted by the Ashen Covenant. Segmented carved-stone armour
// plates over a dark molten body; glowing seams at every joint; a T-visor
// helm with a crown of broken spikes; a molten core crystal exposed between
// the back plates (weakpoint, hit as 'head' together with the helm).
// Every vertex is RIGIDLY bound to one bone so the statue can shatter along
// its plates on death (each bone becomes a separate ragdoll piece).
import * as THREE from 'three';
import { RigTemplate } from '../kit/rig.js';
import { Builder, loft, shell, ellipsoid, box, tube, lathe, merge, M, TAU, fbm, jitter } from '../kit/geo.js';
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
];
// rubble chunks hidden inside the body (bone scale 0) until the statue shatters: [x, y, z, size]
const CHUNKS = [
  [-0.18, 1.7, -0.1, 0.09], [0.2, 1.65, 0.05, 0.11], [0.0, 1.45, 0.0, 0.08], [-0.25, 1.85, 0.08, 0.07], [0.27, 1.82, -0.05, 0.08],
  [0.05, 1.2, 0.08, 0.1], [-0.1, 1.05, -0.05, 0.07], [0.12, 1.95, 0.1, 0.06], [-0.05, 1.6, 0.18, 0.09], [0.15, 1.35, -0.12, 0.06],
  [-0.2, 1.3, 0.1, 0.08], [0.0, 1.9, -0.15, 0.07],
];
CHUNKS.forEach(([x, y, z], k) => BONES.push(['chunk' + k, 'root', [x, y, z]]));

// vertex tints (multiply the stone_statue albedo) and aMat presets
const PLATE = [0.82, 0, 0.1, 1];         // carved plate: faint glow only inside deep cracks
const BODY = [0.7, 0, 1.3, 1];           // molten body under the plates: cracks glow hard
const SEAM = [0.45, 0, 0.25, 0];         // joint seams: uniform glow
const TRIM = [0.62, 0, 0.0, 0];          // polished trim bands
const RUNE = [0.75, 0, 1.6, 1];          // rune-carved plates (mask runes glow)

/** Weathered stone tint: lighter upper plates, grime toward the feet, mottling. */
function weather(base = 1) {
  return (p) => {
    const n = fbm(p.x * 2.6, p.y * 2.6, p.z * 2.6, 5, 3);
    const grime = 0.72 + 0.28 * Math.min(1, Math.max(0, (p.y - 0.15) / 1.4));
    const k = base * 0.6 * grime * (0.8 + 0.4 * n);   // dark weathered granite, so the molten seams carry the read
    return [k * 0.96, k * 0.96, k * 0.98];
  };
}
const DARK = [0.16, 0.13, 0.12];
const SEAMC = [0.08, 0.05, 0.04];

export function buildSentinel() {
  const tpl = new RigTemplate(BONES);
  const R = (n) => tpl.rest(n).clone();
  const b = new Builder(tpl.names);
  const chip = (g, a = 0.008, f = 9, s = 1) => jitter(g, a, f, s);
  const seam = (bone, c, rx, rz, h = 0.06) => {
    const g = loft([{ y: c.y - h / 2, rx, rz, cx: c.x, cz: c.z }, { y: c.y, rx: rx * 1.06, rz: rz * 1.06, cx: c.x, cz: c.z }, { y: c.y + h / 2, rx, rz, cx: c.x, cz: c.z }], { segs: 14 });
    b.add('stone', g, { bone, color: SEAMC, mat: SEAM });
  };

  // ---------------------------------------------------------------- pelvis + faulds
  {
    const pel = loft([
      { y: 0.96, rx: 0.26, rz: 0.2 }, { y: 1.04, rx: 0.32, rz: 0.24 }, { y: 1.16, rx: 0.34, rz: 0.25 }, { y: 1.27, rx: 0.3, rz: 0.23 },
    ], { segs: 20, capBottom: true });
    b.add('stone', pel, { bone: 'hips', color: DARK, mat: BODY });
    // heavy belt with a carved boss
    const belt = chip(shell([{ y: 1.13, rx: 0.36, rz: 0.27 }, { y: 1.25, rx: 0.35, rz: 0.265 }], { segs: 28, thick: 0.05 }));
    b.add('stone', belt, { bone: 'hips', color: weather(0.86), mat: TRIM });
    const boss = lathe([[0.0, -0.03], [0.09, -0.03], [0.1, 0.0], [0.07, 0.03], [0.0, 0.04]], { segs: 16 });
    boss.applyMatrix4(new THREE.Matrix4().makeRotationX(-Math.PI / 2));
    boss.applyMatrix4(M(0, 1.19, -0.285));
    b.add('stone', boss, { bone: 'hips', color: weather(1.05), mat: RUNE });
    // faulds: front pair follows the thighs, sides/back stay on the pelvis
    const fauld = (t0, t1, bone, len, rows = 3) => {
      for (let k = 0; k < rows; k++) {
        const y1 = 1.13 - k * (len / rows) * 0.82, y0 = y1 - len / rows;
        const rx = 0.36 + k * 0.025, rz = 0.27 + k * 0.022;
        const g = chip(shell([{ y: y0, rx: rx + 0.02, rz: rz + 0.02 }, { y: y1, rx, rz }], { segs: 8, t0, t1, thick: 0.035 }), 0.006, 11, k + 3);
        b.add('stone', g, { bone, color: weather(0.95 - k * 0.04), mat: PLATE });
      }
    };
    fauld(-0.95, -0.12, 'thigh_l', 0.42);
    fauld(0.12, 0.95, 'thigh_r', 0.42);
    fauld(1.05, 2.0, 'hips', 0.33, 2);
    fauld(-2.0, -1.05, 'hips', 0.33, 2);
    fauld(2.2, TAU - 2.2, 'hips', 0.36, 2);
    seam('spine', v3(0, 1.3, 0.02), 0.27, 0.21, 0.07);
  }

  // ---------------------------------------------------------------- abdomen lames (spine)
  {
    const core = loft([{ y: 1.24, rx: 0.27, rz: 0.2 }, { y: 1.4, rx: 0.3, rz: 0.22 }, { y: 1.56, rx: 0.36, rz: 0.25 }], { segs: 20 });
    b.add('stone', core, { bone: 'spine', color: DARK, mat: BODY });
    for (let k = 0; k < 3; k++) {
      const y0 = 1.27 + k * 0.095, y1 = y0 + 0.11;
      const g = chip(shell([{ y: y0, rx: 0.3 + k * 0.025, rz: 0.235 + k * 0.012 }, { y: y1, rx: 0.33 + k * 0.03, rz: 0.25 + k * 0.012 }], { segs: 24, t0: -2.3, t1: 2.3, thick: 0.035 }), 0.005, 10, 7 + k);
      b.add('stone', g, { bone: 'spine', color: weather(0.92), mat: PLATE });
    }
  }

  // ---------------------------------------------------------------- breastplate, back plates, core, gorget (chest)
  {
    const pecs = (th) => 1 + 0.05 * Math.cos(th * 2) * Math.max(0, Math.cos(th)) + 0.035 * Math.exp(-((th / 0.12) ** 2));
    const bodyR = [
      { y: 1.5, rx: 0.36, rz: 0.25 }, { y: 1.62, rx: 0.44, rz: 0.29 }, { y: 1.75, rx: 0.48, rz: 0.31 }, { y: 1.87, rx: 0.47, rz: 0.3 }, { y: 1.96, rx: 0.38, rz: 0.25 }, { y: 2.02, rx: 0.22, rz: 0.17 },
    ];
    b.add('stone', loft(bodyR.map((r) => ({ ...r, rx: r.rx - 0.04, rz: r.rz - 0.04 })), { segs: 22 }), { bone: 'chest', color: DARK, mat: BODY });
    // breastplate (front, sculpted pectorals + keel)
    const bp = chip(shell([
      { y: 1.48, rx: 0.39, rz: 0.27, cz: -0.01, f: pecs }, { y: 1.6, rx: 0.46, rz: 0.31, cz: -0.02, f: pecs }, { y: 1.74, rx: 0.5, rz: 0.335, cz: -0.02, f: pecs },
      { y: 1.86, rx: 0.49, rz: 0.32, cz: -0.015, f: pecs }, { y: 1.95, rx: 0.41, rz: 0.27 }, { y: 2.0, rx: 0.3, rz: 0.21 },
    ], { segs: 24, t0: -1.75, t1: 1.75, thick: 0.055 }), 0.007, 7, 2);
    b.add('stone', bp, { bone: 'chest', color: weather(1.0), mat: PLATE });
    // carved sunburst sigil on the breastplate (the Academy's mark, defaced by cracks)
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * TAU;
      const p0 = v3(Math.sin(a) * 0.045, 1.76 + Math.cos(a) * 0.045, -0.37);
      const p1 = v3(Math.sin(a) * 0.1, 1.76 + Math.cos(a) * 0.1, -0.355);
      b.add('stone', tube([p0, p1], [0.012, 0.004], { segs: 4 }), { bone: 'chest', color: weather(1.1), mat: RUNE });
    }
    const sun = ellipsoid(0.04, 0.04, 0.018, { ws: 12, hs: 6 });
    sun.applyMatrix4(M(0, 1.76, -0.372));
    b.add('stone', sun, { bone: 'chest', color: weather(1.1), mat: RUNE });
    // back plates (two halves leaving a vertical slot for the core)
    for (const [t0, t1] of [[1.8, Math.PI - 0.22], [Math.PI + 0.22, TAU - 1.8]]) {
      const g = chip(shell([
        { y: 1.5, rx: 0.39, rz: 0.27 }, { y: 1.63, rx: 0.46, rz: 0.31 }, { y: 1.76, rx: 0.5, rz: 0.33, cz: 0.01 }, { y: 1.88, rx: 0.49, rz: 0.32, cz: 0.015 }, { y: 1.97, rx: 0.4, rz: 0.27 },
      ], { segs: 10, t0, t1, thick: 0.05 }), 0.007, 7, 4);
      b.add('stone', g, { bone: 'chest', color: weather(0.95), mat: PLATE });
    }
    // core crystal in the slot (weakpoint) and its cage ribs
    const core = lathe([[0.0, -0.17], [0.06, -0.1], [0.085, 0.0], [0.06, 0.1], [0.0, 0.17]], { segs: 8 });
    core.applyMatrix4(M(0, 1.73, 0.3, 0.25, 0, 0));
    b.add('stone', core, { bone: 'chest', color: [5.2, 1.7, 0.35], mat: GLOWM, cloth: glowTag(0, 0.12) });
    const coreIn = ellipsoid(0.1, 0.2, 0.08, { ws: 10, hs: 8 });
    coreIn.applyMatrix4(M(0, 1.73, 0.26));
    b.add('stone', coreIn, { bone: 'chest', color: SEAMC, mat: [0.4, 0, 3.0, 0] });
    for (const y of [1.6, 1.73, 1.86]) {
      b.add('stone', tube([v3(-0.09, y, 0.31), v3(0, y + 0.015, 0.36), v3(0.09, y, 0.31)], 0.014, { segs: 5 }), { bone: 'chest', color: weather(0.8), mat: TRIM });
    }
    // gorget: stacked collar rings
    for (let k = 0; k < 2; k++) {
      const y0 = 1.94 + k * 0.05;
      const g = chip(shell([{ y: y0, rx: 0.33 - k * 0.07, rz: 0.25 - k * 0.04, cz: -0.03 }, { y: y0 + 0.07, rx: 0.27 - k * 0.07, rz: 0.22 - k * 0.04, cz: -0.05 }], { segs: 22, thick: 0.04 }), 0.005, 12, 9 + k);
      b.add('stone', g, { bone: 'chest', color: weather(0.9), mat: TRIM });
    }
  }

  // ---------------------------------------------------------------- head: T-visor helm with a crown of broken spikes
  {
    const neck = loft([{ y: 1.94, rx: 0.12, rz: 0.11, cz: -0.08 }, { y: 2.08, rx: 0.11, rz: 0.1, cz: -0.1 }], { segs: 12 });
    b.add('stone', neck, { bone: 'neck', color: SEAMC, mat: SEAM });
    const face = (th) => 1 - 0.1 * Math.exp(-((th / 0.5) ** 2));     // flattened face plane
    const helmR = [
      { y: 2.0, rx: 0.15, rz: 0.16, cz: -0.12 }, { y: 2.08, rx: 0.17, rz: 0.18, cz: -0.12, f: face }, { y: 2.18, rx: 0.175, rz: 0.19, cz: -0.12, f: face },
      { y: 2.28, rx: 0.165, rz: 0.18, cz: -0.115, f: face }, { y: 2.35, rx: 0.13, rz: 0.15, cz: -0.11 }, { y: 2.39, rx: 0.07, rz: 0.09, cz: -0.1 },
    ];
    const helm = chip(loft(helmR, { segs: 22, capTop: true, capBottom: true }), 0.005, 10, 12);
    b.add('stone', helm, {
      bone: 'head',
      color: (p) => (Math.abs(p.y - 2.19) < 0.022 && p.z < -0.2 && Math.abs(p.x) < 0.13) || (Math.abs(p.x) < 0.022 && p.z < -0.2 && p.y < 2.19 && p.y > 2.08) ? SEAMC : weather(1.05)(p),
      mat: PLATE,
    });
    // visor glow (T slit) - channel 0 'core'
    const slit = box(0.24, 0.026, 0.03, 0.008, 1);
    slit.applyMatrix4(M(0, 2.19, -0.3));
    b.add('stone', slit, { bone: 'head', color: [5.5, 1.9, 0.4], mat: GLOWM, cloth: glowTag(0, 0.08) });
    const slitV = box(0.03, 0.1, 0.03, 0.008, 1);
    slitV.applyMatrix4(M(0, 2.13, -0.3));
    b.add('stone', slitV, { bone: 'head', color: [3.2, 1.0, 0.22], mat: GLOWM, cloth: glowTag(0, 0.08) });
    // brow ridge + cheek guards
    const brow = chip(shell([{ y: 2.21, rx: 0.185, rz: 0.2, cz: -0.12, f: face }, { y: 2.255, rx: 0.18, rz: 0.195, cz: -0.12, f: face }], { segs: 14, t0: -1.4, t1: 1.4, thick: 0.03 }), 0.004, 12, 13);
    b.add('stone', brow, { bone: 'head', color: weather(1.12), mat: TRIM });
    // crown of spikes (some broken)
    for (let k = 0; k < 7; k++) {
      const a = Math.PI * (0.5 + (k / 6)) ;               // back half arc
      const base = v3(Math.sin(a) * 0.15, 2.3, -0.11 - Math.cos(a) * 0.16);
      const out = v3(Math.sin(a) * 0.5, 1, -Math.cos(a) * 0.5).normalize();
      const len = [0.16, 0.24, 0.12, 0.3, 0.1, 0.22, 0.15][k];
      const tip = base.clone().addScaledVector(out, len);
      const sp = tube([base, base.clone().lerp(tip, 0.5), tip], [0.035, 0.024, k % 2 ? 0.004 : 0.012], { segs: 5, capEnd: true });
      b.add('stone', sp, { bone: 'head', color: weather(1.0), mat: PLATE });
    }
  }

  // ---------------------------------------------------------------- arms
  for (const s of [-1, 1]) {
    const side = s < 0 ? 'l' : 'r';
    const sh = R('upperarm_' + side), el = R('forearm_' + side), wr = R('hand_' + side);
    // upper arm body + seams
    b.add('stone', loft(ringsAlong(sh, el, [[0, 0.15, 0.15], [0.5, 0.14, 0.14], [1, 0.12, 0.12]]), { segs: 14 }), { bone: 'upperarm_' + side, color: DARK, mat: BODY });
    seam('upperarm_' + side, sh.clone().add(v3(-0.03 * s, -0.08, 0)), 0.16, 0.16, 0.08);
    // rerebrace bands
    for (let k = 0; k < 2; k++) {
      const c0 = sh.clone().lerp(el, 0.3 + k * 0.28), c1 = sh.clone().lerp(el, 0.52 + k * 0.28);
      const g = chip(shell(ringsAlong(c0, c1, [[0, 0.17, 0.17], [1, 0.16, 0.16]]), { segs: 16, thick: 0.035 }), 0.005, 12, 20 + k);
      b.add('stone', g, { bone: 'upperarm_' + side, color: weather(0.95), mat: PLATE });
    }
    // pauldron: three stacked layered shells
    for (let k = 0; k < 3; k++) {
      const cy = sh.y + 0.07 - k * 0.1;
      const rings = [
        { y: cy - 0.12, rx: 0.25 + k * 0.01, rz: 0.24 + k * 0.01 },
        { y: cy, rx: 0.24, rz: 0.23 },
        { y: cy + 0.08, rx: 0.19 - k * 0.03, rz: 0.19 - k * 0.03 },
        { y: cy + 0.13, rx: 0.1 - k * 0.03, rz: 0.11 - k * 0.03 },
      ].map((r) => ({ ...r, cx: sh.x + 0.03 * s, cz: sh.z }));
      const out = s > 0 ? Math.PI / 2 : Math.PI * 1.5;
      const g = chip(shell(rings, { segs: 14, t0: out - 2.1, t1: out + 2.1, thick: 0.045 }), 0.007, 8, 30 + k);
      b.add('stone', g, { bone: 'upperarm_' + side, color: weather(1.05 - k * 0.04), mat: k === 0 ? RUNE : PLATE });
    }
    // pauldron top dome
    const dome = chip(ellipsoid(0.23, 0.14, 0.22, { ws: 16, hs: 8, thLen: Math.PI * 0.5 }), 0.006, 9, 33);
    dome.applyMatrix4(M(sh.x + 0.04 * s, sh.y + 0.08, sh.z));
    b.add('stone', dome, { bone: 'upperarm_' + side, color: weather(1.1), mat: RUNE });
    // elbow cop
    seam('forearm_' + side, el, 0.13, 0.13, 0.08);
    const cop = chip(ellipsoid(0.15, 0.13, 0.15, { ws: 12, hs: 8, thLen: Math.PI * 0.62 }), 0.005, 10, 40);
    cop.applyMatrix4(M(el.x, el.y - 0.02, el.z + 0.02, -1.9, 0, 0));
    b.add('stone', cop, { bone: 'forearm_' + side, color: weather(0.95), mat: PLATE });
    // forearm + flared vambrace
    b.add('stone', loft(ringsAlong(el, wr, [[0, 0.12, 0.12], [1, 0.1, 0.1]]), { segs: 14 }), { bone: 'forearm_' + side, color: DARK, mat: BODY });
    const vb = chip(shell(ringsAlong(el.clone().lerp(wr, 0.12), wr.clone().add(v3(0, 0.02, 0)), [[0, 0.155, 0.15], [0.6, 0.15, 0.145], [1, 0.175, 0.17]]), { segs: 16, thick: 0.04 }), 0.006, 9, 41);
    b.add('stone', vb, { bone: 'forearm_' + side, color: weather(0.98), mat: PLATE });
    const vbr = shell(ringsAlong(el.clone().lerp(wr, 0.45), el.clone().lerp(wr, 0.53), [[0, 0.162, 0.157], [1, 0.162, 0.157]]), { segs: 16, thick: 0.02 });
    b.add('stone', vbr, { bone: 'forearm_' + side, color: weather(0.8), mat: TRIM });
    seam('hand_' + side, wr.clone().add(v3(0, -0.02, 0)), 0.1, 0.1, 0.06);
    // massive fist (knuckles forward/down)
    const fist = [];
    const palm = box(0.17, 0.2, 0.22, 0.04, 2); palm.applyMatrix4(M(wr.x + 0.0 * s, wr.y - 0.14, wr.z)); fist.push(palm);
    for (let k = 0; k < 4; k++) {
      const kn = box(0.075, 0.08, 0.06, 0.02, 1);
      kn.applyMatrix4(M(wr.x - 0.045 * s, wr.y - 0.25, wr.z - 0.08 + k * 0.055, 0, 0, 0.15 * s));
      fist.push(kn);
    }
    const th = box(0.07, 0.12, 0.07, 0.025, 1); th.applyMatrix4(M(wr.x - 0.07 * s, wr.y - 0.14, wr.z - 0.11, 0.3, 0, -0.3 * s)); fist.push(th);
    b.add('stone', chip(merge(fist), 0.006, 12, 44), { bone: 'hand_' + side, color: weather(0.9), mat: PLATE });
    const gaunt = chip(shell(ringsAlong(wr.clone().add(v3(0, -0.13, 0)), wr.clone().add(v3(0, 0.02, 0)), [[0, 0.13, 0.15], [1, 0.12, 0.14]]), { segs: 14, thick: 0.03 }), 0.005, 10, 45);
    b.add('stone', gaunt, { bone: 'hand_' + side, color: weather(1.0), mat: PLATE });
  }

  // ---------------------------------------------------------------- legs
  for (const s of [-1, 1]) {
    const side = s < 0 ? 'l' : 'r';
    const hp = R('thigh_' + side), kn = R('shin_' + side), an = R('foot_' + side);
    b.add('stone', loft(ringsAlong(hp.clone().add(v3(0, 0.08, 0)), kn, [[0, 0.19, 0.19], [0.5, 0.17, 0.18], [1, 0.14, 0.15]]), { segs: 14 }), { bone: 'thigh_' + side, color: DARK, mat: BODY });
    // cuisse (front thigh plate)
    const cu = chip(shell(ringsAlong(hp.clone().lerp(kn, 0.15), kn.clone().add(v3(0, 0.06, 0)), [[0, 0.21, 0.21], [0.55, 0.2, 0.205], [1, 0.17, 0.18]]), { segs: 12, t0: -1.9, t1: 1.9, thick: 0.04 }), 0.006, 9, 50 + s);
    b.add('stone', cu, { bone: 'thigh_' + side, color: weather(0.95), mat: PLATE });
    seam('shin_' + side, kn, 0.15, 0.15, 0.08);
    // poleyn (knee cop) with a fan
    const pol = chip(ellipsoid(0.16, 0.14, 0.13, { ws: 12, hs: 8, thLen: Math.PI * 0.6 }), 0.005, 11, 52);
    pol.applyMatrix4(M(kn.x, kn.y + 0.01, kn.z - 0.04, -1.55, 0, 0));
    b.add('stone', pol, { bone: 'shin_' + side, color: weather(1.05), mat: RUNE });
    // shin + greave with a front ridge
    b.add('stone', loft(ringsAlong(kn, an, [[0, 0.14, 0.14], [1, 0.11, 0.11]]), { segs: 14 }), { bone: 'shin_' + side, color: DARK, mat: BODY });
    const ridge = (th) => 1 + 0.12 * Math.exp(-((th / 0.22) ** 2));
    const gr = chip(shell(ringsAlong(kn.clone().add(v3(0, -0.08, 0)), an.clone().add(v3(0, 0.08, 0)), [[0, 0.165, 0.17, ridge], [0.5, 0.15, 0.155, ridge], [1, 0.15, 0.16, ridge]]), { segs: 16, thick: 0.04 }), 0.006, 9, 54 + s);
    b.add('stone', gr, { bone: 'shin_' + side, color: weather(0.88), mat: PLATE });
    seam('foot_' + side, an.clone().add(v3(0, 0.04, 0)), 0.12, 0.12, 0.06);
    // sabaton: layered toe plates + heavy sole
    const sole = box(0.26, 0.09, 0.42, 0.03, 2); sole.applyMatrix4(M(an.x, an.y - 0.1, an.z - 0.08));
    b.add('stone', chip(sole, 0.006, 9, 56), { bone: 'foot_' + side, color: weather(0.7), mat: PLATE });
    for (let k = 0; k < 3; k++) {
      const pl = shell([{ y: -0.06, rx: 0.13 - k * 0.012, rz: 0.1 }, { y: 0.06, rx: 0.12 - k * 0.012, rz: 0.08 }], { segs: 10, t0: -1.6, t1: 1.6, thick: 0.03 });
      pl.applyMatrix4(new THREE.Matrix4().makeRotationX(-1.25));
      pl.applyMatrix4(M(an.x, an.y - 0.02 - k * 0.012, an.z - 0.02 - k * 0.1));
      b.add('stone', chip(pl, 0.004, 12, 57 + k), { bone: 'foot_' + side, color: weather(0.78), mat: PLATE });
    }
  }

  // ---------------------------------------------------------------- rubble chunks (collapsed until the statue shatters)
  CHUNKS.forEach(([x, y, z, r], k) => {
    const g = chip(k % 3 === 0 ? ellipsoid(r, r * 0.8, r * 0.9, { ws: 7, hs: 5 }) : box(r * 1.6, r * 1.2, r * 1.4, r * 0.25, 1), r * 0.18, 14, 70 + k);
    g.applyMatrix4(M(x, y, z, k * 0.7, k * 1.3, k * 0.4));
    b.add('stone', g, { bone: 'chunk' + k, color: k % 4 === 1 ? SEAMC : weather(0.9), mat: k % 4 === 1 ? BODY : PLATE });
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
    // shatter pieces: bone -> approximate radius for the ragdoll particles
    pieces: {
      hips: 0.3, spine: 0.28, chest: 0.42, neck: 0.1, head: 0.2,
      upperarm_l: 0.2, forearm_l: 0.16, hand_l: 0.14, upperarm_r: 0.2, forearm_r: 0.16, hand_r: 0.14,
      thigh_l: 0.19, shin_l: 0.16, foot_l: 0.14, thigh_r: 0.19, shin_r: 0.16, foot_r: 0.14,
    },
  };
}
