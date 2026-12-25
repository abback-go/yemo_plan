// OWNER: duel/arms. Slim forearm sleeve: a fitted midnight-blue doublet sleeve with silver piping and
// a narrow embroidered band of linked rings. Frame: hem opening at z = 0, +Z toward the elbow, +Y =
// back of the hand (it rolls with the wrist, so its oval section hugs the glove cuff).
import * as THREE from 'three';
import { rngFor } from '../../engine/rng.js';
import { fbm, vnoise, clamp, smooth, mix } from './tex.js';

const TAU = Math.PI * 2;
const L = 0.42;
/** Half width / half height of the forearm at z (m from the hem). */
const SHAPE = [[0, 0.0432, 0.0318], [0.012, 0.0428, 0.0316], [0.05, 0.0432, 0.0335], [0.12, 0.0462, 0.0385], [0.2, 0.0492, 0.0432], [0.3, 0.0512, 0.0465], [0.42, 0.054, 0.0505]];
function shape(z) {
  for (let i = 1; i < SHAPE.length; i++) if (z <= SHAPE[i][0]) { const a = SHAPE[i - 1], b = SHAPE[i], t = smooth(a[0], b[0], z); return [mix(a[1], b[1], t), mix(a[2], b[2], t)]; }
  return SHAPE[SHAPE.length - 1].slice(1);
}
/** Texture v bands: lining, rolled hem, embroidered band, cloth. */
export const BANDS = { lining: 0.06, hem: 0.085, trim0: 0.094, trim1: 0.142 };
const VLEN = 0.47;                                   // metres of profile per texture v

/** side: 'right' | 'left' (mirrored). */
export function buildSleeve(side, material) {
  const s = side === 'left' ? -1 : 1, rng = rngFor('duel:sleeve:' + side);
  const RAD = 48, prof = [];
  for (let i = 0; i <= 5; i++) prof.push({ z: 0.028 * (1 - i / 5), off: -0.0032, arc: 0 });                                  // lining, inside -> hem
  for (let i = 1; i <= 6; i++) { const a = (i / 6) * Math.PI; prof.push({ z: -0.0021 * Math.sin(a), off: -0.0032 + 0.0021 * (1 - Math.cos(a)), arc: 0 }); }   // rolled hem
  for (let i = 1; i <= 34; i++) { const u = i / 34; prof.push({ z: L * Math.pow(u, 1.25), off: 0.001, arc: 0 }); }
  let arc = 0;
  prof.forEach((p, i) => { if (i) arc += Math.hypot(p.z - prof[i - 1].z, p.off - prof[i - 1].off); p.arc = arc; });
  // cloth pulled round a forearm: a few soft spiral folds, pressed flat at the hem, deeper toward the elbow
  const folds = Array.from({ length: 5 }, () => ({ k: rng.int(1, 3), ph: rng.float(0, TAU), z: rng.float(38, 74), a: rng.float(0.0008, 0.0021), tw: rng.sign() }));
  const pos = [], uv = [], idx = [];
  for (const p of prof) {
    const zc = Math.max(0, p.z), [rx, ry] = shape(zc), loose = smooth(0.03, 0.14, zc);
    for (let j = 0; j <= RAD; j++) {
      const th = (j / RAD) * TAU;
      let f = 0;
      for (const w of folds) { const h = Math.sin(w.k * th * w.tw + w.ph + zc * w.z); f += w.a * (h > 0 ? h : h * 0.45); }
      f = f * loose + 0.0007 * Math.sin(th * 5 + 1.3) * (1 - loose) * smooth(0, 0.02, zc);
      const c = Math.cos(th), n = Math.sin(th), e = 0.92;
      const x = Math.sign(c) * Math.pow(Math.abs(c), e) * (rx + p.off + f), y = Math.sign(n) * Math.pow(Math.abs(n), e) * (ry + p.off + f) - 0.0015;
      pos.push(x * s, y, p.z); uv.push((j / RAD) * 2, p.arc / VLEN);
    }
  }
  const w = RAD + 1;
  for (let i = 0; i < prof.length - 1; i++) for (let j = 0; j < RAD; j++) {
    const a = i * w + j, b = a + 1, c = a + w, d = c + 1;
    if (s > 0) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const N = g.attributes.normal;                      // close the seam
  for (let i = 0; i < prof.length; i++) {
    const a = i * w, b = a + RAD, v = new THREE.Vector3(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize();
    N.setXYZ(a, v.x, v.y, v.z); N.setXYZ(b, v.x, v.y, v.z);
  }
  const mesh = new THREE.Mesh(g, material);
  mesh.name = 'duel:sleeve:' + side; mesh.frustumCulled = false;
  return mesh;
}

export function paintSleeve(seed) {
  const B = BANDS;
  return (u, v, o) => {
    const fiber = fbm(u, v, 60, 120, 2, seed), cloud = fbm(u, v, 3, 3, 3, seed + 6);
    let r, g, b, h, rough, metal = 0;
    if (v < B.lining) {
      r = 0.05; g = 0.055; b = 0.085; h = 0; rough = 0.5;
    } else if (v < B.hem) {                                            // twisted silver cord
      const p = (v - B.lining) / (B.hem - B.lining), tw = Math.sin((u * 27 + p * 0.9) * TAU) * 0.5 + 0.5;
      const k = 0.55 + 0.45 * tw;                                      // (a finer twist is as wide as a pixel and flickers in rainbow colours)
      r = 0.62 * k; g = 0.64 * k; b = 0.68 * k; h = 0.9 * Math.pow(tw, 0.7); rough = 0.44; metal = 0.75;
    } else {
      // close-napped wool, a fine diagonal twill you only see near by
      const tw = Math.sin((u * 150 + v * 260) * TAU) * 0.5 + 0.5, wool = 0.6 * fiber + 0.4 * tw;
      r = 0.075 + 0.03 * wool; g = 0.088 + 0.034 * wool; b = 0.155 + 0.05 * wool;
      const worn = smooth(0.55, 0.85, cloud) * 0.22;
      r = mix(r, 0.15, worn); g = mix(g, 0.16, worn); b = mix(b, 0.22, worn);
      h = wool * 0.16 + cloud * 0.15; rough = 0.84;
      if (v > B.trim0 && v < B.trim1) {
        // two fine cords, between them rings linked like the guard of the sword, a gold seed in every link
        const w = (v - B.trim0) / (B.trim1 - B.trim0), y = (w - 0.5) * 2;           // -1..1
        const cu = (u * 11) % 1, X = 2.32;                                            // band is X wide per link at height 2
        const x1 = (cu - 0.5) * X, x2 = (((u * 11 + 0.5) % 1) - 0.5) * X;
        const ring = (x) => smooth(0.12, 0.045, Math.abs(Math.hypot(x, y * 1.45) - 0.86));
        const e = Math.max(smooth(0.1, 0.03, Math.abs(Math.abs(y) - 0.9)), ring(x1), ring(x2));
        const seedDot = smooth(0.2, 0.12, Math.hypot(x1, y * 1.45)) + smooth(0.2, 0.12, Math.hypot(x2, y * 1.45));
        const st = 0.72 + 0.28 * Math.sin((u * 1200 + w * 60) * Math.PI);
        r *= 0.7; g *= 0.7; b *= 0.75;
        if (e > 0.01) { r = mix(r, 0.74 * st, e); g = mix(g, 0.77 * st, e); b = mix(b, 0.84 * st, e); h += 0.5 * e * st; rough = mix(rough, 0.42, e); metal = 0.7 * e; }
        if (seedDot > 0.01) { const k = clamp(seedDot); r = mix(r, 0.85 * st, k); g = mix(g, 0.62 * st, k); b = mix(b, 0.3 * st, k); h += 0.4 * k; rough = mix(rough, 0.4, k); metal = Math.max(metal, 0.75 * k); }
      }
      // tailor's seam along the little-finger side
      const d = Math.abs(((u * 0.5 + 0.0) % 1 + 1) % 1 - 0.5) ; void d;
      const sd = Math.min(u % 1, 1 - (u % 1)) * 135;                                  // mm from the seam (u = 0 / 1)
      if (v > B.trim1 && sd < 3) { h -= 0.5 * Math.exp(-sd * sd * 1.6); const k = 1 - 0.45 * Math.exp(-sd * sd * 1.2); r *= k; g *= k; b *= k; }
      h += 0.05 * vnoise(u * 30, v * 40, 30, 40, seed + 9);
    }
    o.r = r; o.g = g; o.b = b; o.h = h; o.rough = rough; o.metal = metal;
  };
}
