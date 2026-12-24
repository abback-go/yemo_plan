// OWNER: duel/foe. The duellist's body: the campaign sentinel's stone (src/ai/models/sentinel.js,
// taken as built, never edited) re-rigged and re-dressed for a fight at arm's length.
//   - extra bones: shoulder girdle, pauldrons that lag the arm, a forearm that twists, a blade in
//     three segments, a left hand with jointed fingers, three loose floor stones
//   - block fists out; the right hand has been swallowed by the STONE BLADE that grew from the
//     forearm; the left is an open, armoured hand that can grip, point and hold stones in the air
//   - per-vertex glow map (aFoe) read by skin.js: where along the energy route a vertex lies and how
//     hot its region may get, so joints stop being flat orange bands
// Everything is one skinned mesh with the body's own material: no extra draw call, no extra program.
import * as THREE from 'three';
import { RigTemplate, Rig } from '../../ai/kit/rig.js';
import { Builder, box, merge, M, vnoise, fbm, toIndexed } from '../../ai/kit/geo.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const BLADE = { length: 1.46, from: 0.12 };           // m beyond the wrist; the strike volume starts at `from`
/** Lengths along the sword-arm energy route (shoulder 0 .. blade tip 1). */
const ROUTE = { upper: 0.53, fore: 0.442 };
ROUTE.total = ROUTE.upper + ROUTE.fore + BLADE.length;
const SHARDS = 3;

// ------------------------------------------------------------------ bones
const WR = V(0.7, 0.94, 0.02), WL = V(-0.7, 0.94, 0.02);     // wrists at rest
const FINGERS = [['f1', -0.078, 0.098, 0.1], ['f2', -0.022, 0.108, 0.112], ['f3', 0.036, 0.1, 0.1], ['f4', 0.088, 0.082, 0.082]];   // z offset, two phalanx lengths
const PALM = 0.165;                                          // wrist to knuckles
const EXTRA = [
  ['clav_l', 'chest', [-0.17, 1.9, 0.02]], ['clav_r', 'chest', [0.17, 1.9, 0.02]],
  ['pauld_l', 'clav_l', [-0.56, 1.9, 0.02]], ['pauld_r', 'clav_r', [0.56, 1.9, 0.02]],
  ['twist_l', 'forearm_l', [-0.677, 1.19, 0.03]], ['twist_r', 'forearm_r', [0.677, 1.19, 0.03]],
  ['blade0', 'hand_r', [WR.x, WR.y, WR.z]], ['blade1', 'blade0', [WR.x, WR.y - 0.52, WR.z]], ['blade2', 'blade1', [WR.x, WR.y - 1.02, WR.z]],
  ['th_a', 'hand_l', [WL.x + 0.03, WL.y - 0.05, WL.z - 0.09]], ['th_b', 'th_a', [WL.x + 0.052, WL.y - 0.125, WL.z - 0.135]],
];
for (const [n, dz, l1] of FINGERS) EXTRA.push([n + '_a', 'hand_l', [WL.x, WL.y - PALM, WL.z + dz]], [n + '_b', n + '_a', [WL.x, WL.y - PALM - l1, WL.z + dz * 1.12]]);
for (let i = 0; i < SHARDS; i++) EXTRA.push(['shard' + i, 'root', [0, 1.4, 0]]);

// ------------------------------------------------------------------ stone solids (flat facets: this blade was knapped, not forged)
/** Closed solid through point rings of equal count, flat shaded, facets outward from the ring centres. */
function solid(rings, { capA = true, capB = true } = {}) {
  const pos = [], nrm = [], a = V(), b = V(), n = V(), mid = V(), c = V();
  const cen = rings.map((r) => r.reduce((s, p) => s.add(p), V()).multiplyScalar(1 / r.length));
  const tri = (p, q, r, inside) => {
    a.subVectors(q, p); b.subVectors(r, p); n.crossVectors(a, b);
    if (n.lengthSq() < 1e-14) return;
    n.normalize(); mid.copy(p).add(q).add(r).multiplyScalar(1 / 3);
    const flip = n.dot(c.subVectors(mid, inside)) < 0;
    if (flip) n.negate();
    for (const v of flip ? [p, r, q] : [p, q, r]) { pos.push(v.x, v.y, v.z); nrm.push(n.x, n.y, n.z); }
  };
  for (let k = 0; k < rings.length - 1; k++) {
    const A = rings[k], B = rings[k + 1], m = A.length, inside = cen[k].clone().lerp(cen[k + 1], 0.5);
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m;
      if ((i + k) & 1) { tri(A[i], A[j], B[i], inside); tri(A[j], B[j], B[i], inside); } else { tri(A[i], A[j], B[j], inside); tri(A[i], B[j], B[i], inside); }
    }
  }
  const cap = (r, ce, other) => { for (let i = 0; i < r.length; i++) tri(ce, r[i], r[(i + 1) % r.length], other); };
  if (capA) cap(rings[0], cen[0], cen[1]);
  if (capB) cap(rings[rings.length - 1], cen[rings.length - 1], cen[rings.length - 2]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  return toIndexed(g);
}
/** Broken lump of stone. */
function rock(rx, ry, rz, seed, detail = 1, rough = 0.34) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, a = V(), b = V(), c = V(), n = V(), nr = [];
  for (let i = 0; i < p.count; i++) {
    a.fromBufferAttribute(p, i).normalize();
    const k = 1 + (vnoise(a.x * 1.7 + 5, a.y * 1.7 + 5, a.z * 1.7 + 5, seed) - 0.5) * 2 * rough;
    p.setXYZ(i, a.x * rx * k, a.y * ry * k, a.z * rz * k);
  }
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    n.crossVectors(b.sub(a), c.sub(a)).normalize();
    for (let k = 0; k < 3; k++) nr.push(n.x, n.y, n.z);
  }
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', new THREE.Float32BufferAttribute(Array.from(p.array), 3));
  o.setAttribute('normal', new THREE.Float32BufferAttribute(nr, 3));
  return toIndexed(o);
}
/** Slab of shale: a tapering plate from a to b, `wide` across, `thick` through, broken end. */
function slab(a, b, wideDir, w0, w1, t0, t1, seed) {
  const d = V().subVectors(b, a), len = d.length(); d.normalize();
  const w = wideDir.clone().addScaledVector(d, -wideDir.dot(d)).normalize(), t = V().crossVectors(d, w);
  const rings = [];
  for (let k = 0; k <= 4; k++) {
    const u = k / 4, wd = (w0 + (w1 - w0) * u) * (k === 4 ? 0.72 : 1), th = t0 + (t1 - t0) * u, h = (s) => (vnoise(u * 6 + 3, s * 3.1, seed, 11) - 0.5) * 0.035;
    const c = a.clone().addScaledVector(d, len * u);
    const at = (x, y, s) => c.clone().addScaledVector(w, x + h(s)).addScaledVector(t, y).addScaledVector(d, k === 4 ? (x > 0 ? -0.05 : 0.03) : 0);
    rings.push([at(-wd, 0, 1), at(-wd * 0.55, th, 2), at(wd * 0.5, th * 0.9, 3), at(wd, 0, 4), at(wd * 0.5, -th * 0.9, 5), at(-wd * 0.55, -th, 6)]);
  }
  return solid(rings);
}

// ------------------------------------------------------------------ the blade
// b along the blade (m from the wrist), back / edge = chord extents, t = half thickness at the ridge
const OUTLINE = [
  [-0.1, 0.07, 0.075, 0.05], [0.06, 0.085, 0.105, 0.052], [0.17, 0.09, 0.14, 0.05], [0.3, 0.086, 0.158, 0.047], [0.42, 0.08, 0.15, 0.045],
  [0.52, 0.084, 0.138, 0.044], [0.6, 0.112, 0.13, 0.043], [0.625, 0.068, 0.128, 0.041], [0.74, 0.062, 0.122, 0.039], [0.88, 0.058, 0.12, 0.037],
  [1.02, 0.058, 0.128, 0.035], [1.12, 0.076, 0.142, 0.034], [1.15, 0.05, 0.146, 0.032], [1.26, 0.03, 0.152, 0.029], [1.36, -0.03, 0.15, 0.022], [1.46, -0.105, 0.128, 0.008],
];
const outlineAt = (b) => {
  let k = 0; while (k < OUTLINE.length - 2 && b > OUTLINE[k + 1][0]) k++;
  const A = OUTLINE[k], B = OUTLINE[k + 1], u = Math.min(1, Math.max(0, (b - A[0]) / (B[0] - A[0])));
  return [A[1] + (B[1] - A[1]) * u, A[2] + (B[2] - A[2]) * u, A[3] + (B[3] - A[3]) * u];
};
function bladeSegment(b0, b1, first, last) {
  const bs = [b0];
  for (const o of OUTLINE) if (o[0] > b0 + 1e-3 && o[0] < b1 - 1e-3) bs.push(o[0]);
  for (let b = b0 + 0.045; b < b1 - 0.02; b += 0.055) if (!bs.some((x) => Math.abs(x - b) < 0.024)) bs.push(b);
  bs.push(b1); bs.sort((x, y) => x - y);
  const rings = bs.map((b) => {
    const [back, edge, t] = outlineAt(b), seam = b === b0 && !first || b === b1 && !last;
    const j = (s, a) => (seam ? 0 : (vnoise(b * 9 + 2, s * 4.7, 1.5, 23) - 0.5) * 2 * a);
    // chips along the cutting edge: long shallow scallops with sharp shoulders between them
    const chip = seam ? 0 : Math.abs(((b * 7.3 + 0.2 * Math.sin(b * 9)) % 1) - 0.5) * 0.03;
    const pt = (c, n) => V(WR.x + n, WR.y - b, WR.z - c);
    return [
      pt(-back + j(1, 0.006), t * 0.55), pt(-back * 0.35 + j(2, 0.012), t + j(3, 0.005)), pt(edge * 0.5 + j(4, 0.02), t * 0.62 + j(5, 0.005)),
      pt(edge - chip, 0),
      pt(edge * 0.5 + j(6, 0.02), -t * 0.62 + j(7, 0.005)), pt(-back * 0.35 + j(8, 0.012), -t + j(9, 0.005)), pt(-back + j(1, 0.006), -t * 0.55),
    ];
  });
  return solid(rings, { capA: true, capB: true });
}

// ------------------------------------------------------------------ tints
const grain = (p, k, seed = 3) => k * (0.72 + 0.56 * fbm(p.x * 3.1, p.y * 3.1, p.z * 3.1, seed, 3));
const stone = (k) => (p) => { const v = grain(p, 0.6 * k); return [v * 0.97, v * 0.96, v]; };
/** Blade: dark slate body, pale where flakes were struck off along the edge. */
const slate = (p) => {
  const b = WR.y - p.y, edge = outlineAt(b)[1], c = WR.z - p.z, e = Math.min(1, Math.max(0, (c - edge * 0.45) / (edge * 0.5)));
  const v = grain(p, 0.32 + 0.62 * e * e, 9);
  return [v * 0.95, v * 0.97, v * 1.04];
};
const DARK = [0.1, 0.082, 0.075];

/** Extra pieces, in the character's rest pose. Returns a Builder; `meta` collects aFoe per added vertex. */
function dress(names) {
  const b = new Builder(names), foe = [];
  const add = (g, bone, color, mat, f) => {
    const n = g.attributes.position.count, p = V();
    for (let i = 0; i < n; i++) foe.push(...(typeof f === 'function' ? f(p.fromBufferAttribute(g.attributes.position, i)) : f));
    b.add('stone', g, { bone, color, mat });
  };
  const armRoute = (p) => (ROUTE.upper + ROUTE.fore + (WR.y - p.y)) / ROUTE.total;

  // ---- blade: three segments that only part when the statue does
  const bl = (p) => [armRoute(p), WR.z - p.z - 0.012, 1, 1];
  for (const [bone, b0, b1] of [['blade0', -0.1, 0.52], ['blade1', 0.52, 1.02], ['blade2', 1.02, 1.46]]) add(bladeSegment(b0, b1, bone === 'blade0', bone === 'blade2'), bone, slate, [0.55, 0, 1.2, 1], bl);
  // ---- shale that climbed over the blade's root and back up the forearm: a stepped, broken ridge
  const S = [
    // from (b, back), to (b, back), width, thickness, side offset, bone
    [[-0.3, -0.12], [0.36, -0.075], 0.075, 0.045, 0.024, 0.02, 'twist_r'],
    [[-0.22, -0.02], [0.46, 0.0], 0.085, 0.05, 0.062, 0.026, 'twist_r'],
    [[-0.24, -0.03], [0.3, 0.02], 0.09, 0.055, -0.06, 0.026, 'twist_r'],
  ];
  S.forEach(([a, c, w0, w1, side, th], k) => {
    const g = slab(V(WR.x + side, WR.y - a[0], WR.z - a[1]), V(WR.x + side * 0.62, WR.y - c[0], WR.z - c[1]), V(0, 0, 1), w0, w1, th, th * 0.45, 40 + k);
    add(g, 'blade0', stone(0.92 - k * 0.06), [0.72, 0, 0.7, 1], (p) => [armRoute(p), 9, 0.55, 1]);
  });
  // spurs raking back toward the elbow: the heavy arm must read at a glance
  [[-0.05, 0.13, 0.05, 0.3, 0.2, 0.05], [-0.14, 0.13, -0.02, 0.24, 0.22, 0.042], [-0.21, 0.12, 0.05, 0.17, 0.2, 0.036], [0.05, 0.09, 0.07, 0.17, 0.13, 0.034]].forEach(([y, x, z, len, out, w], k) => {
    const a = V(WR.x + x * 0.7, WR.y - y, WR.z + z), e = V(WR.x + x * 0.7 + out, WR.y - y + len, WR.z + z + 0.12);
    add(slab(a, e, V(0, 0, 1), w, w * 0.25, w * 0.62, w * 0.12, 60 + k), k === 3 ? 'blade0' : 'twist_r', stone(1.0), [0.75, 0, 0.5, 1], (p) => [armRoute(p), 9, 0.4, 1]);
  });
  // the fist that was: knuckles still visible under the crust
  add(rock(0.098, 0.13, 0.128, 7, 1, 0.24).applyMatrix4(M(WR.x, WR.y - 0.07, WR.z)), 'blade0', stone(0.75), [0.8, 0, 1.0, 1], (p) => [armRoute(p), 9, 0.8, 1]);
  for (let k = 0; k < 4; k++) add(rock(0.036, 0.042, 0.03, 20 + k, 1, 0.2).applyMatrix4(M(WR.x - 0.082, WR.y - 0.1 - k * 0.012, WR.z - 0.075 + k * 0.047)), 'blade0', stone(0.95), [0.78, 0, 0.2, 1], [0.44, 9, 0.3, 1]);

  // ---- elbows: the campaign body's elbow guard is an empty bowl. A knuckle of stone fills it, with a blunt spur behind
  for (const sd of [-1, 1]) {
    const E = V(0.66 * sd, 1.38, 0.04), side = sd < 0 ? 'l' : 'r', at = sd < 0 ? (p) => [(ROUTE.upper + (1.38 - p.y)) / 1.36, 9, 0.35, 2] : (p) => [(ROUTE.upper + (1.38 - p.y)) / ROUTE.total, 9, 0.35, 1];
    add(rock(0.138, 0.142, 0.142, 31 + sd, 2, 0.1).applyMatrix4(M(E.x, E.y - 0.005, E.z)), 'forearm_' + side, stone(0.82), [0.76, 0, 0.7, 1], at);
    add(slab(V(E.x + 0.02 * sd, E.y + 0.035, E.z + 0.05), V(E.x + 0.075 * sd, E.y + 0.13, E.z + 0.235), V(sd * 0.9, 0.2, 0), 0.085, 0.03, 0.05, 0.014, 34 + sd), 'forearm_' + side, stone(1.0), [0.74, 0, 0.3, 1], at);
  }

  // ---- left hand: open gauntlet, two phalanges per finger, palm facing the body at rest
  const lf = (p) => [Math.min(1, (ROUTE.upper + ROUTE.fore + (WL.y - p.y)) / 1.36), 9, 0.8, 2];
  const bev = (w, h, d, r = 0.014) => box(w, h, d, r, 1);
  add(bev(0.085, PALM + 0.02, 0.2, 0.026).applyMatrix4(M(WL.x, WL.y - 0.085, WL.z)), 'hand_l', DARK, [0.62, 0, 1.2, 1], lf);
  add(merge([bev(0.05, PALM - 0.02, 0.225, 0.02).applyMatrix4(M(WL.x - 0.036, WL.y - 0.075, WL.z)), bev(0.055, 0.052, 0.235, 0.02).applyMatrix4(M(WL.x - 0.034, WL.y - PALM + 0.012, WL.z + 0.004))]), 'hand_l', stone(0.98), [0.8, 0, 0.12, 1], lf);
  add(bev(0.15, 0.07, 0.17, 0.03).applyMatrix4(M(WL.x, WL.y - 0.0, WL.z)), 'hand_l', DARK, [0.62, 0, 1.0, 1], lf);
  FINGERS.forEach(([n, dz, l1, l2], k) => {
    const y0 = WL.y - PALM, y1 = y0 - l1, z1 = WL.z + dz * 1.12, w = k === 3 ? 0.84 : 1;
    const seg = (bone, y, z, l, s) => {
      add(bev(0.036 * s, l * 1.02, 0.038 * s, 0.012).applyMatrix4(M(WL.x + 0.002, y - l / 2, z)), bone, DARK, [0.6, 0, 1.3, 1], lf);
      const plate = [bev(0.034 * s, l * 0.8, 0.049 * s, 0.013).applyMatrix4(M(WL.x - 0.012 * s, y - l * 0.52, z)), bev(0.03 * s, 0.03, 0.054 * s, 0.012).applyMatrix4(M(WL.x - 0.017 * s, y - 0.008, z))];
      add(merge(plate), bone, stone(1.02), [0.78, 0, 0.1, 1], lf);
    };
    seg(n + '_a', y0, WL.z + dz * 1.06, l1, w);
    seg(n + '_b', y1, z1, l2 * 0.72, w * 0.9);
    // blunt, chipped fingertip
    add(solid([0, 1, 2].map((r) => [0, 1, 2, 3, 4].map((i) => { const a = i / 5 * Math.PI * 2, q = [0.021, 0.018, 0.004][r] * w; return V(WL.x - 0.004 + Math.cos(a) * q + (r === 2 ? 0.012 : 0), y1 - l2 * 0.66 - [0, 0.028, 0.05][r], z1 + Math.sin(a) * q * 1.15); }))), n + '_b', stone(1.1), [0.72, 0, 0.1, 1], lf);
  });
  const t0 = V(...EXTRA.find((e) => e[0] === 'th_a')[2]), t1 = V(...EXTRA.find((e) => e[0] === 'th_b')[2]), t2 = t1.clone().add(V(0.012, -0.085, -0.03));
  add(slab(t0.clone().lerp(t1, -0.25), t1, V(-0.4, 0, 1), 0.032, 0.026, 0.024, 0.02, 81), 'th_a', stone(0.95), [0.78, 0, 0.3, 1], lf);
  add(slab(t1, t2, V(-0.4, 0, 1), 0.026, 0.017, 0.02, 0.011, 82), 'th_b', stone(1.05), [0.75, 0, 0.2, 1], lf);

  // ---- floor stones for the throw, modelled around their own bone (a paving corner each)
  for (let i = 0; i < SHARDS; i++) {
    const g = rock(0.1, 0.085, 0.19 + i * 0.012, 90 + i, 1, 0.42).applyMatrix4(M(0, 1.4, 0, 0.2 * i, 0, 0.3 * i));
    add(g, 'shard' + i, (p) => { const v = grain(p, 0.8, 12); return [v, v * 0.93, v * 0.86]; }, [0.85, 0, 2.2, 1], [0, 9, 1.6, 3]);
  }
  return { built: b.build(['stone']), foe };
}

/** Groups of vertices connected by triangles: the primitives the body was assembled from. */
function components(index, n) {
  const up = new Int32Array(n); for (let i = 0; i < n; i++) up[i] = i;
  const find = (i) => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
  for (let k = 0; k < index.length; k += 3) { const a = find(index[k]); up[find(index[k + 1])] = a; up[find(index[k + 2])] = a; }
  const id = new Int32Array(n); for (let i = 0; i < n; i++) id[i] = find(i);
  return id;
}

let cached = null;
/** Build once (boot): { tpl } a model description in the shape ai/ expects, from the campaign one. */
export function buildFoeModel(old) {
  if (cached) return cached;
  const T0 = old.tpl, defs = [];
  // bones: insert the shoulder girdle above the upper arms, append the rest
  T0.names.forEach((n, i) => { const p = T0.parent[i]; if (n.startsWith('chunk')) return; defs.push([n, n === 'upperarm_l' ? 'clav_l' : n === 'upperarm_r' ? 'clav_r' : p >= 0 ? T0.names[p] : null, T0.abs[i].toArray()]); });
  const at = defs.findIndex((d) => d[0] === 'upperarm_l');
  defs.splice(at, 0, ...EXTRA.slice(0, 2));
  defs.push(...EXTRA.slice(2));
  T0.names.forEach((n, i) => { if (n.startsWith('chunk')) defs.push([n, 'root', T0.abs[i].toArray()]); });
  const tpl = new RigTemplate(defs), names = tpl.names;

  // body: drop the fists, hand some plates to the new bones, set the glow map
  const G = old.meshes[0].geometry, A = (k) => G.attributes[k].array, pos = A('position'), n = pos.length / 3, ix = G.index.array;
  const si = A('skinIndex'), mat = Float32Array.from(A('aMat')), col = Float32Array.from(A('color')), cloth = Float32Array.from(A('aCloth'));
  const comp = components(ix, n), sum = new Map();
  for (let i = 0; i < n; i++) { const c = comp[i], s = sum.get(c) || { n: 0, y: 0 }; s.n++; s.y += pos[i * 3 + 1]; sum.set(c, s); }
  const nb = new Uint16Array(n), foe = new Float32Array(n * 4), gone = new Uint8Array(n);
  const REGION = { hips: 0.28, spine: 0.55, chest: 0.55, neck: 0.5, head: 0.4, thigh: 0.2, shin: 0.2, foot: 0.14, upperarm: 0.5, forearm: 0.46 };
  for (let i = 0; i < n; i++) {
    const bone = T0.names[si[i * 4]], [part, side] = bone.split('_'), y = pos[i * 3 + 1], my = sum.get(comp[i]).y / sum.get(comp[i]).n;
    let to = bone;
    if (part === 'hand') gone[i] = 1;
    const flat = mat[i * 4 + 3] < 0.5 && mat[i * 4 + 2] > 0;          // the old uniform-glow joint bands (and the core's bed)
    if (part === 'upperarm' && my > 1.73 && !flat) to = 'pauld_' + side;
    if (part === 'forearm' && my < 1.27) to = 'twist_' + side;
    nb[i] = tpl.index.get(to);
    let gain = to.startsWith('pauld') ? 0.2 : REGION[part] || 0.4, code = 0, s = 0;
    if (part === 'upperarm') { s = Math.max(0, (1.96 - y)) / ROUTE.total; code = side === 'r' ? 1 : 2; if (code === 2) s *= ROUTE.total / 1.36; }
    if (part === 'forearm') { s = (ROUTE.upper + (1.38 - y)) / (side === 'r' ? ROUTE.total : 1.36); code = side === 'r' ? 1 : 2; }
    if (part === 'chest') { s = Math.min(1, Math.hypot(pos[i * 3], y - 1.76, (pos[i * 3 + 2] + 0.36) * 0.6) / 0.6); code = 3; }
    const spineLight = part === 'chest' && pos[i * 3 + 2] > 0.1;       // the crystal between his shoulder blades and its bed
    if (spineLight && col[i * 3] > 2) {                                // an ember in a slot, not a lamp: glassy black, alight along its cracks
      for (let c = 0; c < 4; c++) cloth[i * 4 + c] = 0;
      for (let c = 0; c < 3; c++) col[i * 3 + c] = DARK[c] * 1.4;
      mat[i * 4] = 0.3; mat[i * 4 + 2] = 1.6; mat[i * 4 + 3] = 1; gain = 1.25;
    } else if (flat && (part !== 'chest' || spineLight)) {
      // cooled crust with cracks in it instead of a band of light
      mat[i * 4] = 0.86; mat[i * 4 + 2] = 1.5; mat[i * 4 + 3] = 1;
      for (let c = 0; c < 3; c++) col[i * 3 + c] = DARK[c];
      gain *= 0.95;
    } else if (mat[i * 4 + 2] > 1.5 && mat[i * 4 + 3] > 0.5) mat[i * 4 + 2] = 0.8;            // rune plates: no blotches on knees and shoulders
    foe.set([s, 9, gain, code], i * 4);
  }
  const keep = [];
  for (let k = 0; k < ix.length; k += 3) if (!gone[ix[k]]) keep.push(ix[k], ix[k + 1], ix[k + 2]);

  const D = dress(names), d = D.built.geometry, dn = d.attributes.position.count;
  const cat = (k, a = A(k)) => { const b = d.attributes[k].array, o = new a.constructor(a.length + b.length); o.set(a, 0); o.set(b, a.length); return o; };
  const g = new THREE.BufferGeometry(), F = (k, arr, s) => g.setAttribute(k, new THREE.Float32BufferAttribute(arr, s));
  F('position', cat('position'), 3); F('normal', cat('normal'), 3); F('color', cat('color', col), 3); F('aMat', cat('aMat', mat), 4); F('aCloth', cat('aCloth', cloth), 4); F('skinWeight', cat('skinWeight'), 4);
  const sk = new Uint16Array((n + dn) * 4);
  for (let i = 0; i < n; i++) sk[i * 4] = nb[i];
  sk.set(d.attributes.skinIndex.array, n * 4);
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(sk, 4));
  const fo = new Float32Array((n + dn) * 4); fo.set(foe, 0); fo.set(D.foe, n * 4);
  F('aFoe', fo, 4);
  const idx = keep.concat(Array.from(d.index.array, (i) => i + n));
  g.setIndex(new THREE.Uint32BufferAttribute(idx, 1));
  g.addGroup(0, idx.length, 0);
  g.computeBoundingSphere(); g.computeBoundingBox();

  const pieces = { ...old.pieces, blade0: 0.24, blade1: 0.2, blade2: 0.18, pauld_l: 0.22, pauld_r: 0.22 };
  const model = {
    ...old, tpl, meshes: [{ ...old.meshes[0], geometry: g }], tris: idx.length / 3, pieces,
    chunks: old.chunks.slice(),
    sockets: { ...old.sockets, handL: { bone: 'hand_l', offset: [0.06, -0.14, 0] }, handR: { bone: 'hand_r', offset: [0, -0.3, 0] } },
    profile: profiles(g, names, tpl),
  };
  return (cached = model);
}

/** Radius of the real surface around each limb and trunk bone: bone -> { y0, y1, rows, r[row][angle] } (bone-local, metres). */
function profiles(g, names, tpl) {
  const PARTS = { chest: ['chest'], spine: ['spine'], hips: ['hips'], head: ['head'] };
  for (const s of ['l', 'r']) { PARTS['upperarm_' + s] = ['upperarm_' + s]; PARTS['forearm_' + s] = ['forearm_' + s, 'twist_' + s]; PARTS['thigh_' + s] = ['thigh_' + s]; PARTS['shin_' + s] = ['shin_' + s]; }
  const pos = g.attributes.position.array, sk = g.attributes.skinIndex.array, out = {}, ROWS = 10, COLS = 24;
  for (const bone in PARTS) {
    const o = tpl.rest(bone), ids = new Set(PARTS[bone].map((n) => tpl.index.get(n))), pts = [];
    for (let i = 0; i < pos.length / 3; i++) if (ids.has(sk[i * 4])) pts.push([pos[i * 3] - o.x, pos[i * 3 + 1] - o.y, pos[i * 3 + 2] - o.z]);
    // limbs lean a little away from the bone's own Y: measure around the line to the next joint
    const limb = /_/.test(bone), next = { upperarm: 'forearm', forearm: 'hand', thigh: 'shin', shin: 'foot' }[bone.split('_')[0]];
    const axis = limb ? V().subVectors(tpl.rest(next + '_' + bone.split('_')[1]), o) : V(0, 0, 0);
    let y0 = limb ? axis.y : 1e9, y1 = limb ? 0 : -1e9;
    if (!limb) for (const p of pts) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    const cx = (y) => (limb ? axis.x * (y / axis.y) : 0), cz = (y) => (limb ? axis.z * (y / axis.y) : 0);
    const r = Array.from({ length: ROWS }, () => new Float32Array(COLS));
    for (const [x, y, z] of pts) {
      const v = (y - y0) / (y1 - y0) * (ROWS - 1);
      if (v < -0.5 || v > ROWS - 0.5) continue;
      const row = Math.min(ROWS - 1, Math.max(0, Math.round(v))), a = Math.atan2(x - cx(y), -(z - cz(y))), c = ((Math.round(a / (Math.PI * 2) * COLS) % COLS) + COLS) % COLS;
      r[row][c] = Math.max(r[row][c], Math.hypot(x - cx(y), z - cz(y)));
    }
    // fill gaps from neighbours, then round off single-vertex spikes
    for (const R of r) for (let pass = 0; pass < COLS; pass++) for (let c = 0; c < COLS; c++) if (!R[c]) { const a = R[(c + 1) % COLS], b = R[(c + COLS - 1) % COLS]; if (a || b) R[c] = a && b ? (a + b) / 2 : a || b; }
    for (let k = 0; k < ROWS; k++) if (!r[k][0]) r[k].set(r[Math.max(0, k - 1)][0] ? r[k - 1] : r[Math.min(ROWS - 1, k + 1)]);
    out[bone] = { y0, y1, rows: ROWS, cols: COLS, r, ax: limb ? axis.x / axis.y : 0, az: limb ? axis.z / axis.y : 0 };
  }
  return out;
}

/** Give a pooled body (ai/assets.js instance) the duellist's skeleton and skin. Boot only. */
export function refit(inst) {
  if (inst.duelFoe) return inst;
  const model = buildFoeModel(inst.tpl), rig = new Rig(model.tpl);
  rig.collapsed = new Set(model.chunks.map((c) => model.tpl.index.get(c.bone)));
  inst.group.remove(inst.rig.root);
  inst.group.add(rig.root);
  inst.rig = rig; inst.tpl = model; inst.duelFoe = true;
  for (const m of inst.meshes) { m.geometry = model.meshes[0].geometry; m.bind(rig.skeleton, new THREE.Matrix4()); }
  return inst;
}
export const SHARD_COUNT = SHARDS;
