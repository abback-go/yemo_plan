// OWNER: duel/arms. The magic rapier: silver blade with seven runes in its fuller, a hilt of
// interlaced braided rings, and the ring sight those rings turn into.
//
// SWORD FRAME (metres): origin = grip centre, -Z = tip, -X = edge on the knuckle side (knuckle bow),
// +X = edge on the wrist side, +-Y = flats, +Y = the side the sight stands on.
//
// Two draw calls: one skinned mesh for all metal, leather and gems (rigid parts ride bones, material
// data sits on the vertices, see sweep.js), one additive quad for the light of the sight.
//
// THE SIGHT. A braided ring with a dark band set in its inner side; the band carries the seven runes of
// the blade a second time, as seals. At rest it hangs around the root of the blade as the widest ring of
// the guard. scope01 0 -> 1: the hinge post slides out of the guard, the ring parts at its foot, both
// halves swing up past the sides like wings and clasp above the blade, then the light ring, cross ticks
// and centre mark run in. All of it is a function of scope01 (setScope). While the lance charges the seals
// light from the foot up both sides, one per step, the last one at the crown.
import * as THREE from 'three';
import { lathe } from '../../weapons/geo.js';
import { sweep, strands, circle, leaf, basisYZ, Forge, facet, mat, ss } from './sweep.js';
import { RUNES, SIGN, SEAL, SHEET, runeTexture } from './runes.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2, PI = Math.PI;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const mix = (a, b, t) => a + (b - a) * t;

const TIP = 0.98, ROOT = -0.106;                    // blade leaves the guard at ROOT
const HOOP = 0.0540;                                // radius of the braided ring (wire centres)
const BAND = [0.0452, 0.0510];                      // the rune band inside it: inner and outer radius
const SEAL_R = (BAND[0] + BAND[1]) / 2;
const LIGHT = BAND[0] - 0.0009;                     // the ring of light runs along the inner edge of the band
const PIVOT_Z = -0.1, PIVOT_REST = 0.0145;          // hinge post: height folded
const SIGHT_Y = 0.082;

export const BLADE = {
  length: TIP + ROOT,                               // guard to tip
  gripToTip: TIP, guardZ: -0.086,
  scopeCenter: new THREE.Vector3(0, SIGHT_Y, PIVOT_Z),
  scopeRadius: BAND[0],                             // clear opening of the sight, m (inside the rune band)
  scopeOuter: HOOP + 0.0032,                        // its outline
  runes: RUNES,
};

// ------------------------------------------------------------------ blade
const FULLER_END = 0.62;                            // share of the blade that carries the fuller
const FULLER = 0.0047;                              // its half width at the guard
/** Half width / half thickness / fuller half width / fuller depth at s = 0 (guard) .. 1 (tip), metres. */
export function bladeAt(s) {
  const point = Math.pow(clamp((1 - s) / 0.075, 0, 1), 0.62);
  const root = 1 + 0.10 * (1 - ss(0, 0.035, s));     // a breath wider where it leaves the guard
  return {
    w: (0.0041 + 0.0069 * Math.pow(1 - s, 1.12)) * root * Math.max(point, 0.02),
    h: (0.0017 + 0.0017 * Math.pow(1 - s, 1.0)) * root * Math.max(Math.pow(point, 1.15), 0.02),
    fw: FULLER * (1 - ss(FULLER_END - 0.1, FULLER_END, s)) * (1 - 0.42 * s),
    fd: 0.0014 * (1 - ss(FULLER_END - 0.12, FULLER_END, s)) * ss(0.012, 0.045, s),
  };
}
export const RUNE_Z0 = -0.132, RUNE_PITCH = 58;     // first rune starts here; mm from rune to rune (a sign is 36 long, the rest stays dark)

function bladeParts(F) {
  const N = 72, L = TIP + ROOT;
  // stations: denser at the point
  const S = Array.from({ length: N + 1 }, (_, i) => { const u = i / N; return u < 0.75 ? (u / 0.75) * 0.9 : 0.9 + ((u - 0.75) / 0.25) * 0.1; });
  const strip = (pts, finish, rune) => {             // pts(row) -> [[x, y], ...] counter-clockwise seen from the hand
    const pos = [], uv = [], ru = [], cv = [], idx = [];
    let w = 0;
    for (const s of S) {
      const z = ROOT - L * s, P = pts(bladeAt(s), s);
      w = P.length;
      for (const p of P) { pos.push(p[0], p[1], z); uv.push(p[0] / 0.05, z / 0.05); ru.push(rune ? p[0] * 1000 * rune * (FULLER / Math.max(bladeAt(s).fw, 0.0022)) : 90, (RUNE_Z0 - z) * 1000); cv.push(p[2] ?? 1); }
    }
    for (let i = 0; i < S.length - 1; i++) for (let j = 0; j < w - 1; j++) { const a = i * w + j, b = a + 1, c = a + w, d = c + 1; idx.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('aRune', new THREE.Float32BufferAttribute(ru, 2)); g.setAttribute('cav', new THREE.Float32BufferAttribute(cv, 1));
    g.setIndex(idx); g.computeVertexNormals();
    F.add(g, finish);
  };
  // the ground edge is a narrow bevel, the main face runs to the fuller lip (later to the middle ridge)
  const E = (b) => [b.w, 0], B = (b) => [b.w * 0.8, b.h * 0.3], R = (b) => [Math.max(b.fw, 1e-6), b.h];
  const fl = (b, k) => [Math.cos(k) * b.fw, b.h - b.fd * Math.pow(Math.sin(k), 0.8), 1 - 0.5 * Math.sin(k) * (b.fd / 0.0014)];
  for (const y of [1, -1]) {
    const T = (p, sx) => [p[0] * sx * y, p[1] * y, p[2]];
    strip((b) => [T(E(b), 1), T(B(b), 1)], 'bevel');
    strip((b) => { const p = B(b), r = R(b); return [0, 0.5, 1].map((t) => T([mix(p[0], r[0], t), mix(p[1], r[1], t) + b.h * 0.075 * Math.sin(PI * t)], 1)); }, 'blade');
    strip((b) => Array.from({ length: 9 }, (_, k) => T(fl(b, (k / 8) * PI), 1)), 'fuller', y);
    strip((b) => { const p = B(b), r = R(b); return [1, 0.5, 0].map((t) => T([mix(p[0], r[0], t), mix(p[1], r[1], t) + b.h * 0.075 * Math.sin(PI * t)], -1)); }, 'blade');
    strip((b) => [T(B(b), -1), T(E(b), -1)], 'bevel');
  }
}

// ------------------------------------------------------------------ hilt
/** Closed ring path: radius, centre, tilt of its plane (rad about X, then Y). */
function ringPath(R, c, rx, ry) {
  const m = mat(c, [rx, ry, 0]), p = V(), base = circle(R);
  return (t) => p.copy(base(t)).applyMatrix4(m);
}
const normalOf = (rx, ry) => V(0, 0, 1).applyEuler(new THREE.Euler(rx, ry, 0));

/** Gold node: a knot around the wire with leaves running out along it both ways. out = away from the hand. */
function node(F, p, along, out, { bone = 0, k = 1, leaves = 2, ways = [1, -1] } = {}) {
  const y = along.clone().normalize();
  const knot = new THREE.SphereGeometry(0.0026 * k, 10, 7); knot.scale(1, 1.25, 0.95);
  F.add(knot, 'gold', bone, basisYZ(p, y, out));
  for (const w of ways) for (let i = 0; i < leaves; i++) {
    const a = leaves === 1 ? 0 : (i - (leaves - 1) / 2) * 1.5;
    const o = out.clone().applyAxisAngle(y, a);
    const at = p.clone().addScaledVector(y, w * 0.0012 * k).addScaledVector(o, 0.0019 * k);
    F.add(leaf(0.0092 * k, 0.0021 * k, { curl: 0.0008 * k, wrap: 0.55 }), 'gold', bone, basisYZ(at, y.clone().multiplyScalar(w).addScaledVector(o, 0.05), o));
  }
}
/** Gold bud that closes a wire. */
function bud(F, p, along, { bone = 0, k = 1 } = {}) {
  const g = lathe([{ z: 0.003, r: 0.0015 }, { z: 0.0016, r: 0.0026 }, { z: 0.0004, r: 0.0019 }, { z: -0.001, r: 0.0029 }, { z: -0.0034, r: 0.0031 }, { z: -0.0062, r: 0.0019 }, { z: -0.0086, r: 0.0006 }, { z: -0.0092, r: 0.00005 }], { radial: 10, uTile: 0.05, vTile: 0.05 });
  g.scale(k, k, k);
  g.rotateX(PI / 2);                                 // -Z -> +Y
  F.add(g, 'gold', bone, basisYZ(p, along, V(0.03, 0.02, 1)));
}

/** Turned solids before and behind the handle: rows { z, r, ry } (ry = height / width). Drawn by the hilt, measured by the playtest. */
export const SOLID = {
  collar: [{ z: 0.0665, r: 0.0074 }, { z: 0.063, r: 0.0088 }, { z: 0.0605, r: 0.0102 }, { z: 0.058, r: 0.0088 }, { z: 0.0555, r: 0.0104 }, { z: 0.0525, r: 0.0102 }],
  pommel: [{ z: 0.0935, r: 0.0046 }, { z: 0.0895, r: 0.0088 }, { z: 0.0815, r: 0.0122 }, { z: 0.073, r: 0.0112 }, { z: 0.066, r: 0.0072 }],
  guard: [{ z: -0.063, r: 0.0098 }, { z: -0.0645, r: 0.0112 }, { z: -0.0665, r: 0.0115 }, { z: -0.0685, r: 0.0102 }, { z: -0.0705, r: 0.0098 }, { z: -0.0735, r: 0.0114, ry: 0.93 }, { z: -0.0785, r: 0.0136, ry: 0.86 },
    { z: -0.0845, r: 0.0146, ry: 0.8 }, { z: -0.0905, r: 0.014, ry: 0.76 }, { z: -0.096, r: 0.0126, ry: 0.68 }, { z: -0.1015, r: 0.0128, ry: 0.56 }, { z: -0.1075, r: 0.0131, ry: 0.42 }, { z: -0.1115, r: 0.0126, ry: 0.36 }, { z: -0.1118, r: 0.0002 }],
};
/** Knuckle bow: out of the guard, around the fingers (they reach 49 mm), back into the pommel. */
export const BOW = new THREE.CatmullRomCurve3([[-0.006, -0.002, -0.086], [-0.029, -0.004, -0.0885], [-0.052, -0.007, -0.078], [-0.0640, -0.009, -0.052], [-0.0660, -0.009, -0.018], [-0.0590, -0.007, 0.018], [-0.043, -0.004, 0.046], [-0.022, -0.001, 0.0615], [-0.0055, 0, 0.065]].map((p) => V(...p)), false, 'centripetal');

/**
 * A cut stone: `radial` flat faces per row of { z, r }. Every face carries a little of the round form in
 * its normals (light runs across it) and aRune = (300 at its edges .. 301 in the middle, number of the face).
 */
function cut(rows, radial) {
  const pos = [], nor = [], ru = [], uv = [], a = V(), b = V(), n = V(), m = V();
  const at = (i, j, o = V()) => { const th = ((j + (i % 2) * 0.5) / radial) * TAU; return o.set(Math.cos(th) * rows[i].r, Math.sin(th) * rows[i].r, rows[i].z); };
  const face = (P, id) => {
    m.set(0, 0, 0); for (const p of P) m.addScaledVector(p, 1 / P.length);
    n.crossVectors(a.subVectors(P[1], P[0]), b.subVectors(P[2], P[0])).normalize();
    const put = (p, e) => { a.set(p.x, p.y, 0).normalize().multiplyScalar(0.3).add(n).normalize(); pos.push(p.x, p.y, p.z); nor.push(a.x, a.y, a.z); ru.push(300 + e, id); uv.push(0, 0); };
    for (let k = 0; k < P.length; k++) { put(P[k], 0); put(P[(k + 1) % P.length], 0); put(m, 1); }
  };
  // rows are turned against each other by half a face: triangles like the girdle of a gem
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < radial; j++) {
    const A = at(i, j), B = at(i, j + 1), C = at(i + 1, j), D = at(i + 1, j + 1), id = i * 16 + j;
    if (i % 2) { face([A, D, B], id); face([A, C, D], id + 8); } else { face([A, C, B], id); face([B, C, D], id + 8); }
  }
  const g = new THREE.BufferGeometry(), f = (k, v, c) => g.setAttribute(k, new THREE.Float32BufferAttribute(v, c));
  f('position', pos, 3); f('normal', nor, 3); f('uv', uv, 2); f('aRune', ru, 2);
  return g;
}

function hiltParts(F) {
  // ---- grip: leather over a swelling core, bound with a pair of twisted wires
  const zA = 0.0535, zB = -0.0665, gr = (z) => { const u = (zA - z) / (zA - zB); return 0.00885 + 0.0009 * Math.sin(PI * clamp(u, 0, 1)); };
  const rows = []; for (let i = 0; i <= 40; i++) { const z = mix(zA, zB, i / 40); rows.push({ z, r: gr(z) }); }
  F.add(lathe(rows, { radial: 28, uTile: 0.05, vTile: 0.05 }), 'leather');
  const turns = 13, wire = (o) => { const p = V(); return (t) => { const a = TAU * turns * t, z = mix(zA - 0.002, zB + 0.002, t) + o, r = gr(z) + 0.0001; return p.set(Math.cos(a) * r, Math.sin(a) * r, z); }; };
  for (const o of [-0.00062, 0.00062]) F.add(sweep(wire(o), turns * 14, 0.00066, { radial: 5, caps: false, ref: V(0, 0, 1), cav: (t, a) => 0.6 + 0.4 * Math.abs(Math.cos(a)) }), 'wire');

  // ---- pommel: cut drop held by four gold leaves, a small gem in its foot
  F.add(lathe(SOLID.collar, { radial: 24, uTile: 0.05, vTile: 0.05 }), 'silver');
  F.add(cut(SOLID.pommel, 6), 'crystal');
  for (let i = 0; i < 4; i++) {
    const a = (i + 0.5) * (PI / 2), o = V(Math.cos(a), Math.sin(a), 0);
    F.add(leaf(0.0205, 0.0044, { curl: 0.0016, thick: 0.0007, wrap: 0.3 }), 'gold', 0, basisYZ(V(0, 0, 0.0655).addScaledVector(o, 0.0088), V(0, 0, 1).addScaledVector(o, 0.17), o));
  }
  F.add(sweep(circle(0.0049, 0, TAU, [0, 0, 0.0935]), 24, 0.0009, { radial: 6, closed: true }), 'gold');
  const gem = facet(new THREE.OctahedronGeometry(0.0043, 1)); gem.scale(1, 1, 0.9);
  F.add(gem, 'gem', 0, mat([0, 0, 0.0940]));

  // ---- guard block: collar, waist, the lozenge boss the blade rises from
  F.add(lathe(SOLID.guard, { radial: 32, uTile: 0.05, vTile: 0.05 }), 'silver');
  // two gold beads round the collar, gold chape leaves up both flats of the blade
  for (const [z, r] of [[-0.0697, 0.0102], [-0.0632, 0.0103]]) F.add(sweep(circle(r, 0, TAU, [0, 0, z]), 40, 0.0011, { radial: 7, closed: true }), 'gold');
  for (const s of [1, -1]) {
    F.add(leaf(0.027, 0.0048, { curl: 0.0002, thick: 0.0007, wrap: 0.05 }), 'gold', 0, basisYZ(V(0, 0.0052 * s, -0.1035), V(0, -0.055 * s, -1), V(0, s, 0)));
    for (const x of [1, -1]) F.add(leaf(0.0165, 0.0032, { curl: 0.0008, thick: 0.0006, wrap: 0.2 }), 'gold', 0, basisYZ(V(0.0062 * x, 0.0058 * s, -0.1), V(0.42 * x, -0.06 * s, -1), V(0.25 * x, s, 0)));
    const jewel = facet(new THREE.OctahedronGeometry(0.0034, 1)); jewel.scale(1.25, 0.6, 1);
    F.add(jewel, 'gem', 0, mat([0, 0.0112 * s, -0.0845]));
    F.add(sweep(circle(0.0047, 0, TAU), 26, 0.0008, { radial: 6, closed: true }), 'gold', 0, mat([0, 0.0112 * s, -0.0845], [PI / 2, 0, 0], [1.2, 1, 1]));
  }

  // ---- fixed rings in front of the fist: a rope of two wires and a slim plain ring, linked
  const A = ringPath(0.0375, [0.0055, -0.0112, -0.0835], -0.30, 0.24), nA = normalOf(-0.30, 0.24);
  const B = ringPath(0.0305, [-0.0105, -0.0075, -0.0835], 0.26, -0.36), nB = normalOf(0.26, -0.36);
  F.add(strands(A, TAU * 0.0375, { kind: 'rope', strands: 2, r: 0.00112, a: 0.00098, pitch: 0.0084, closed: true, seg: 8, ref: nA.clone() }), 'silver');
  F.add(sweep(B, 90, () => [0.0013, 0.0019], { radial: 9, closed: true, ref: nB.clone() }), 'silver');
  // where the two pass each other: gold nodes
  const near = [];
  for (let i = 0; i < 240; i++) {
    const p = A(i / 240).clone(); let best = 1, q = null;
    for (let j = 0; j < 240; j++) { const b = B(j / 240), d = p.distanceTo(b); if (d < best) { best = d; q = b.clone(); } }
    near.push({ i, d: best, p: p.lerp(q, 0.5) });
  }
  const mins = near.filter((e, i) => e.d < 0.0065 && e.d <= near[(i + 239) % 240].d && e.d < near[(i + 1) % 240].d);
  const tangentA = (i) => A(((i + 1) % 240) / 240).clone().sub(A(((i + 239) % 240) / 240));
  for (const e of mins) node(F, e.p, tangentA(e.i), V(0, 0, -1), { k: 1.25 });
  // slim arms carry the rings: out of the block, along the ring for a moment, ending in a leaf
  const arm = (path, t, side, z0) => {
    const e = path(t).clone(), n = path((t + 0.03 * side + 1) % 1).clone();
    const o = V(e.x, e.y, 0).normalize(), a = V(0, 0, z0).addScaledVector(o, 0.009);
    const c = new THREE.CatmullRomCurve3([a, a.clone().addScaledVector(o, 0.006).add(V(0, 0, -0.003)), e.clone().lerp(a, 0.35).add(V(0, 0, -0.0035)), e, n], false, 'centripetal');
    F.add(sweep((u) => c.getPoint(u), 22, (u) => mix(0.0023, 0.0011, Math.sqrt(u)), { radial: 8, ref: V(-o.y, o.x, 0) }), 'silver');
    node(F, n, n.clone().sub(e), V(0, 0, -1), { k: 0.8, ways: [1], leaves: 2 });
  };
  arm(A, 0.03, 1, -0.082); arm(A, 0.72, 1, -0.08); arm(B, 0.47, 1, -0.081); arm(B, 0.77, -1, -0.083);

  // ---- knuckle bow (a rope that swells in the middle) and the single quillon opposite
  const bow = (t) => BOW.getPoint(t);
  F.add(strands(bow, BOW.getLength(), { kind: 'plait', strands: 3, r: 0.00108, a: 0.00165, b: 0.0008, pitch: 0.0135, seg: 9, ref: V(0, 1, 0.12), taper: (t) => 0.62 + 0.38 * Math.sin(PI * clamp(t * 1.04, 0, 1)) }), 'silver');
  for (const [t, k] of [[0.17, 1], [0.5, 1.35], [0.84, 1]]) { const p = bow(t).clone(), d = BOW.getTangent(t), o = V(-1, 0, 0).applyQuaternion(new THREE.Quaternion()); node(F, p, d, o.addScaledVector(d, -o.dot(d)).normalize(), { k, leaves: 3 }); }
  const Qn = new THREE.CatmullRomCurve3([[0.009, 0, -0.0855], [0.024, -0.0005, -0.0895], [0.0395, -0.002, -0.088], [0.05, -0.0035, -0.0805], [0.0545, -0.0045, -0.0725]].map((p) => V(...p)), false, 'centripetal');
  F.add(sweep((t) => Qn.getPoint(t), 26, (t) => { const r = mix(0.0033, 0.00175, ss(0, 1, t)); return [r, r * 0.86]; }, { radial: 9, ref: V(0, 1, 0) }), 'silver');
  bud(F, Qn.getPoint(1), Qn.getTangent(1), { k: 1.15 });
  node(F, Qn.getPoint(0.52), Qn.getTangent(0.52), V(0, 0, -1), { k: 1.05 });
}

/**
 * Half of the rune band (s = 1: the right one), set into the braided half (it starts beside the hinge): blackened plate between two
 * silver lips, the same on both faces. aRune = (200 + mm outward from the middle, degrees from the foot x s).
 */
function band(F, s, bone) {
  const N = 48, strip = (pts, finish, rune) => {
    const pos = [], nor = [], ru = [], uv = [], cv = [], idx = [], w = pts.length;
    for (let i = 0; i <= N; i++) {
      const a = mix(0.24, PI, i / N), sn = Math.sin(a) * s, cs = -Math.cos(a);
      for (const [r, z, nr, nz, c] of pts) { pos.push(sn * r, HOOP + cs * r, z); nor.push(sn * nr, cs * nr, nz); ru.push(rune ? 200 + (r - SEAL_R) * 1000 : 99, rune ? (a * 180 / PI) * s : 0); uv.push(r / 0.05, a); cv.push(c ?? 1); }
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < w - 1; j++) { const a = i * w + j, b = a + 1, c = a + w, d = c + 1; if (s > 0) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry(), f = (k, v, c) => g.setAttribute(k, new THREE.Float32BufferAttribute(v, c));
    f('position', pos, 3); f('normal', nor, 3); f('uv', uv, 2); f('aRune', ru, 2); f('cav', cv, 1); g.setIndex(idx);
    F.add(g, finish, bone);
  };
  const [r0, r1] = BAND, h = 0.0006;
  strip([[r1 - 0.0008, h, 0, 1], [r0 + 0.0008, h, 0, 1]], 'plate', true);
  strip([[r0 + 0.0008, -h, 0, -1], [r1 - 0.0008, -h, 0, -1]], 'plate', true);
  strip([[r0 + 0.0009, h, 0.7, 0.7, 0.4], [r0 + 0.0005, 0.001, 0.2, 1], [r0, 0.0004, -1, 0.35], [r0, -0.0004, -1, -0.35], [r0 + 0.0005, -0.001, 0.2, -1], [r0 + 0.0009, -h, 0.7, -0.7, 0.4]], 'silver');
  strip([[r1 - 0.0009, -h, -0.7, -0.7, 0.4], [r1 - 0.0005, -0.001, -0.2, -1], [r1, -0.0004, 1, -0.35], [r1, 0.0004, 1, 0.35], [r1 - 0.0005, 0.001, -0.2, 1], [r1 - 0.0009, h, -0.7, 0.7, 0.4]], 'silver');
}

/** Moving parts, each in the frame of its bone (the bone `ring` carries the light). */
const BONE = { hilt: 0, post: 1, left: 2, right: 3, ring: 4 };
function sightParts(F) {
  // post that slides out of the guard, with the two hinge knuckles on top (origin = hinge axis)
  F.add(lathe([{ z: 0.0205, r: 0.0026 }, { z: 0.003, r: 0.0021 }, { z: 0.0016, r: 0.0031 }, { z: 0, r: 0.0026 }], { radial: 14, uTile: 0.05, vTile: 0.05 }), 'silver', BONE.post, mat([0, 0, 0], [PI / 2, 0, 0]));
  F.add(sweep((t) => V(0, 0, mix(0.0052, -0.0052, t)), 6, 0.0024, { radial: 12, ref: V(0, 1, 0) }), 'gold', BONE.post);
  // braided half rings: hinge at the origin, the ring's centre straight above
  for (const s of [1, -1]) {
    const bone = s > 0 ? BONE.right : BONE.left, arc = circle(HOOP, -PI / 2, PI / 2, [0, HOOP, 0]);
    const p = V(), half = (t) => { const q = arc(t); return p.set(q.x * s, q.y, q.z); };
    F.add(strands(half, PI * HOOP, { kind: 'plait', strands: 3, r: 0.00116, a: 0.00182, b: 0.00088, pitch: 0.0148, seg: 10, ref: V(0, 0, s) }), 'silver', bone);
    band(F, s, bone);
    // an eye round the hinge pin (each half on its own side of the plane), leaves, and half of the clasp
    F.add(sweep(circle(0.0033, 0, TAU), 20, 0.0011, { radial: 7, closed: true }), 'silver', bone, mat([0, 0, 0.0022 * s]));
    for (const [t, k] of [[0.055, 1.0], [0.5, 1.15]]) {
      const q = half(t).clone(), d = half(t + 0.01).clone().sub(q);
      node(F, q, d, V(q.x, q.y - HOOP, 0).normalize(), { bone, k, leaves: 2 });
    }
    const e = half(1).clone(), d = e.clone().sub(half(0.985)).normalize();
    F.add(leaf(0.0125, 0.0034, { curl: 0.0014, thick: 0.0008, wrap: 0.5 }), 'gold', bone, basisYZ(e.clone().addScaledVector(d, -0.0105).add(V(0, 0.0022, 0)), d, V(0, 1, 0)));
    F.add(leaf(0.0105, 0.0026, { curl: 0.0010, thick: 0.0008, wrap: 0.5 }), 'gold', bone, basisYZ(e.clone().addScaledVector(d, -0.0095).add(V(0, -0.0016, 0)), d, V(0, -1, 0)));
  }
}

// ------------------------------------------------------------------ materials
/** Where the seven seals sit on the band: degrees from its foot, + = right half. They light in this order, the last one at the crown. */
export const SEAL_AT = [50, -50, 91, -91, 132, -132, 180];
const PITCH = RUNE_PITCH.toFixed(1), LAST = (RUNES - 1).toFixed(1);
const RUNE_GLSL = `
uniform sampler2D uRuneMap; uniform float uPower, uEmber, uPulse; uniform vec3 uColor; uniform vec2 uRune[ ${RUNES} ];
varying vec4 vMat; varying vec2 vRune;
const float SEALS[ ${RUNES} ] = float[ ${RUNES} ]( ${SEAL_AT.map((a) => a.toFixed(1)).join(', ')} );
float box( vec2 p, vec2 b, float r ) { vec2 q = abs( p ) - b + r; return length( max( q, 0.0 ) ) + min( max( q.x, q.y ), 0.0 ) - r; }
float colourRoof() { return min( 0.34 + 1.05 * dot( uColor, vec3( 0.2126, 0.7152, 0.0722 ) ), 0.78 ); }
// Distance to the engraved strokes in mm (negative = inside); cell = number of the rune, field = distance to its ground.
// Where a pixel covers more than a stroke is wide the sign closes to one solid bar: a row of bars reads, grey mush does not.
float runeDist( vec2 p, float mm, out float cell, out float field ) {
  cell = clamp( floor( p.y / ${PITCH} ), 0.0, ${LAST} );
  vec2 q = vec2( p.x, p.y - cell * ${PITCH} );
  float bar = box( q - vec2( 0.0, 18.0 ), vec2( 2.5, 16.6 ), 2.4 ), d = 9.0;
  field = box( q - vec2( 0.0, 18.0 ), vec2( 4.2, 20.5 ), 3.0 );
  if ( abs( q.x ) < ${(SIGN.w / 2).toFixed(1)} && q.y > 0.0 && q.y < ${SIGN.h.toFixed(1)} )
    d = ( textureGrad( uRuneMap, vec2( ( cell + q.x / ${SIGN.w.toFixed(1)} + 0.5 ) / ${RUNES.toFixed(1)}, q.y * ${(SHEET.signV / SIGN.h).toFixed(6)} ), dFdx( p ) * ${(0.7 / (SIGN.w * RUNES)).toFixed(6)}, dFdy( p ) * ${(0.7 * SHEET.signV / SIGN.h).toFixed(6)} ).r - 0.5 ) * 4.0;
  return mix( d, bar, smoothstep( 0.85, 1.5, mm ) );
}
float sealDist( vec2 p, float mm, out float cell, out float field ) {
  cell = 0.0; float near = 999.0;
  for ( int i = 0; i < ${RUNES}; i ++ ) { float a = p.y - SEALS[ i ]; a -= 360.0 * floor( a / 360.0 + 0.5 ); if ( abs( a ) < abs( near ) ) { near = a; cell = float( i ); } }
  vec2 q = vec2( near * ${((PI / 180) * SEAL_R * 1000).toFixed(4)}, p.x ), g = vec2( 1.32, 0.86 );
  float bar = box( q, vec2( 5.9, 1.7 ), 1.6 ), d = 9.0; vec2 u = q / g;
  field = box( q, vec2( 7.4, 2.6 ), 2.0 );
  if ( abs( u.x ) < ${(SEAL.w / 2).toFixed(1)} && abs( u.y ) < ${(SEAL.h / 2).toFixed(1)} )
    d = ( textureLod( uRuneMap, vec2( ( cell + u.x / ${SEAL.w.toFixed(1)} + 0.5 ) / ${RUNES.toFixed(1)}, ${((SHEET.sealV + 1) / 2).toFixed(6)} + u.y * ${((1 - SHEET.sealV) / SEAL.h).toFixed(6)} ), clamp( log2( mm * 7.0 ), 0.0, 3.0 ) ).r - 0.5 ) * 4.0;
  return mix( d, bar, smoothstep( 0.7, 1.3, mm ) );
}`;

/**
 * One material for blade, metal, leather and stones; what a point is comes from its vertex data (sweep.js).
 * uRune[k] = (alight 0..1, flare 0..1) of rune k, on the blade and on the band of the sight alike.
 */
function metalMaterial(env, detail, runeMap) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, roughnessMap: detail, envMap: env, envMapIntensity: 1 });
  m.name = 'duel_rapier';
  const U = {
    uRuneMap: { value: runeMap }, uPower: { value: 1 }, uColor: { value: new THREE.Color(0.3, 0.6, 1) }, uPulse: { value: 0 },
    uRune: { value: Array.from({ length: RUNES }, () => new THREE.Vector2()) }, uEmber: { value: 0.03 },
  };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aMat; attribute vec2 aRune; varying vec4 vMat; varying vec2 vRune;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMat = aMat; vRune = aRune;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\n' + RUNE_GLSL)
      // the hall seen in one direction (view space), sharp = 0
      .replace('#include <envmap_physical_pars_fragment>', `#include <envmap_physical_pars_fragment>
        vec3 hall( vec3 d, float lod ) {
          #if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM )
            return textureLod( envMap, envMapRotation * transformDirectionByInverseViewMatrix( d, viewMatrix ), lod ).rgb;
          #else
            return vec3( 0.05 );
          #endif
        }`)
      .replace('#include <color_fragment>', `
        // At the rim of a triangle a multisampled pixel is shaded at its centre, OUTSIDE the triangle: on wires thinner than
        // a pixel the vertex data run far past their range there (negative colours, black next to white). Hold them to it.
        vec4 stuff = clamp( vMat, 0.0, 1.0 );
        diffuseColor.rgb *= clamp( vColor.rgb, 0.0, 1.0 );
        float cavity = stuff.z;
        bool onBlade = vRune.x < 95.0, onFuller = vRune.x < 50.0, onBand = vRune.x > 150.0 && vRune.x < 250.0, onStone = vRune.x > 280.0;
        diffuseColor.rgb *= mix( vec3( 0.10, 0.095, 0.10 ), vec3( 1.0 ), cavity * cavity );
        float runeCell = 0.0, runeD = 9.0, ground = 9.0, mmx = onBand ? max( length( dFdx( vRune ) * vec2( 1.0, 0.84 ) ), length( dFdy( vRune ) * vec2( 1.0, 0.84 ) ) ) : length( vec2( dFdx( vRune.x ), dFdy( vRune.x ) ) );   // mm of engraving under one pixel
        if ( onFuller ) runeD = runeDist( vRune, mmx, runeCell, ground );
        else if ( onBand ) runeD = sealDist( vRune - vec2( 200.0, 0.0 ), mmx, runeCell, ground );
        float edge = clamp( 0.55 * fwidth( runeD ), 0.10, 0.9 );
        float runeCut = 1.0 - smoothstep( - edge, edge, runeD ), ink = onFuller || onBand ? 1.0 - 0.75 * ( 1.0 - runeCut ) : 1.0;   // blackening mirrors little
        // the ground of the signs is blackened, the signs are dull silver laid into it: they read lit or unlit
        float channel = onFuller || onBand ? 1.0 : 0.0;
        diffuseColor.rgb *= mix( vec3( 1.0 ), mix( vec3( 0.05, 0.055, 0.07 ), vec3( onBand ? 0.8 : 0.62 ), runeCut ), channel );`)
      .replace('#include <roughnessmap_fragment>', `vec4 wear = texture2D( roughnessMap, vRoughnessMapUv );
        float roughnessFactor = clamp( stuff.x * ( 0.86 + 0.4 * wear.g ) + 0.24 * ( 1.0 - cavity ) * stuff.y + channel * mix( 0.26, 0.06, runeCut ), 0.05, 1.0 );`)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = stuff.y;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if ( runeD < 0.6 && mmx < 0.8 ) {                                        // walls of the engraving
          vec2 g = vec2( dFdx( runeD ), dFdy( runeD ) );
          vec3 sx = dFdx( vViewPosition ), sy = dFdy( vViewPosition );
          vec3 r1 = cross( sy, normal ), r2 = cross( normal, sx );
          float det = dot( sx, r1 );
          vec3 grad = ( r1 * g.x + r2 * g.y ) * sign( det );
          float wall = smoothstep( 0.32, 0.05, abs( runeD ) ) * smoothstep( 0.8, 0.4, mmx );
          float gl = length( grad );
          if ( gl > 1e-9 ) normal = normalize( normal + 0.6 * wall * grad / gl );
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          vec3 V0 = normalize( vViewPosition );
          float ndv = clamp( abs( dot( normal, V0 ) ), 0.0, 1.0 );
          // the outline of polished metal never quite goes out in the dark nave
          totalEmissiveRadiance += diffuseColor.rgb * stuff.y * cavity * ( 0.004 + ( onBlade ? 0.10 : 0.05 ) * pow( 1.0 - ndv, 3.0 ) ) * vec3( 0.62, 0.78, 1.0 );
          if ( channel > 0.5 ) {
            vec2 R = uRune[ int( runeCell + 0.5 ) ];
            float on = R.x, burst = R.y + uPulse, inside = 1.0 - smoothstep( - edge, edge, ground );
            // only the thread in the middle of a stroke goes toward white; its flanks and the ground keep the colour of the spell
            // (from afar the bar IS its middle: there the thread gives way to the colour)
            float core = ( 1.0 - smoothstep( - 0.62, - 0.22, runeD ) ) * ( 1.0 - 0.75 * smoothstep( 0.5, 1.2, mmx ) ), halo = exp( - max( runeD, 0.0 ) * 0.85 ) * inside;
            float k = on * ( 1.0 + 1.1 * burst ) / ( 1.0 + 0.45 * max( uPower - 1.0, 0.0 ) );   // more power widens the glow more than it bleaches the stroke
            vec3 heart = mix( uColor, vec3( 1.0 ), 0.10 + 0.2 * min( burst, 1.0 ) );
            vec3 glow = uPower * ( uColor * uEmber * runeCut + k * ( uColor * ( 0.40 * runeCut + 0.09 * halo + ( onBand ? 0.13 : 0.05 ) * inside ) + heart * 0.42 * core * runeCut ) );
            // blue and violet turn white in the tone curve long before gold does: each colour gets the brightness it can carry
            float top = max( glow.r, max( glow.g, glow.b ) ), cap = colourRoof() * ( 1.0 + 0.9 * min( burst, 1.0 ) );
            totalEmissiveRadiance += glow * cap * ( 1.0 - exp( - top / cap ) ) / max( top, 1e-4 );
          }
          if ( onStone ) {
            // cut crystal: each face looks at another piece of the hall through the stone, bright lines where faces meet
            float e = clamp( vRune.x - 300.0, 0.0, 1.0 ), id = floor( vRune.y + 0.5 );
            vec3 turn = vec3( fract( id * 0.618 ), fract( id * 0.755 ), fract( id * 0.57 ) ) - 0.5;
            vec3 inside = refract( - V0, normalize( normal + 0.35 * turn ), 0.62 );
            vec3 deep = hall( normalize( inside + 0.9 * turn ), 1.5 ) * 0.75 + hall( normalize( reflect( inside, normalize( turn + vec3( 0.0, 0.0, 0.01 ) ) ) ), 1.0 ) * 0.55;
            float fe = clamp( fwidth( e ), 0.005, 0.6 ), arris = ( 1.0 - smoothstep( 0.02, 0.02 + max( 0.03, 0.8 * fe ), e ) ) * clamp( 0.09 / fe, 0.25, 1.0 );
            totalEmissiveRadiance += deep * vec3( 0.78, 0.88, 1.0 ) * ( 0.35 + 0.65 * e ) + arris * ( 0.03 + 0.8 * hall( reflect( - V0, normalize( normal + 0.3 * turn ) ), 2.5 ) );
            totalEmissiveRadiance += uColor * uPower * uRune[ 0 ].x * 0.05 * e * e;
          }
          totalEmissiveRadiance += stuff.w * uColor * uPower * ( 0.03 + 0.42 * uRune[ 0 ].x ) * ( 0.35 + 0.65 * pow( ndv, 2.0 ) );
        }`)
      // point lights (the magic on blade and palm): their glint would stand still on the blade like a sticker, so the blade ignores them
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('getPointLightInfo( pointLight, geometryPosition, directLight );', `getPointLightInfo( pointLight, geometryPosition, directLight );
        directLight.color *= onBlade ? 0.0 : 0.6 * stuff.y + 0.4;`))
      // lamps on polished wire: keep the glint, not a white sausage
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        reflectedLight.directSpecular *= mix( 1.0, onBlade ? 0.10 : 0.16, stuff.y ) * cavity;
        reflectedLight.directSpecular *= ink; reflectedLight.indirectSpecular *= mix( 0.10, 1.0, cavity ) * ink * ( onStone ? 1.3 : 1.0 );`)
      // no lone pixel may outshine its surroundings by an order of magnitude: bloom would turn it into a ball
      .replace('#include <opaque_fragment>', `{
          // the runes light the steel they are cut into: while a spell burns both faces of the blade shine in its colour
          float alight = onBlade && channel < 0.5 ? uRune[ 0 ].x * smoothstep( 0.3, 1.0, uPower ) : 0.0;
          if ( alight > 0.0 ) { vec3 own = 0.10 + 0.8 * uColor; outgoingLight = mix( outgoingLight, dot( outgoingLight, vec3( 0.3, 0.5, 0.2 ) ) * own / dot( own, vec3( 0.3, 0.4, 0.3 ) ), 0.88 * alight ); }
          float peak = max( outgoingLight.r, max( outgoingLight.g, outgoingLight.b ) ), roof = onBlade ? mix( 2.8, 1.2 * colourRoof(), alight ) : 2.6;
          if ( peak > 0.6 * roof ) outgoingLight *= ( 0.6 * roof + 0.4 * roof * ( 1.0 - exp( - ( peak - 0.6 * roof ) / ( 0.4 * roof ) ) ) ) / peak;
        }
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'duel_rapier_2';
  return { material: m, U };
}

/** Light of the sight: ring, four ticks that run in, hour marks, centre mark. Drawn as distances, so crisp and round at any size. */
function reticleMaterial() {
  const uniforms = { uK: { value: 0 }, uColor: { value: new THREE.Color(0.75, 0.88, 1) }, uPower: { value: 1 }, uCharge: { value: 0 }, uFlash: { value: 0 } };
  const m = new THREE.ShaderMaterial({
    name: 'duel_reticle', uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy * 1000.0; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
    fragmentShader: `uniform float uK, uPower, uCharge, uFlash; uniform vec3 uColor; varying vec2 vP;
      float line( float d, float w, float px ) { return clamp( ( w - d ) / px + 0.5, 0.0, 1.0 ) * min( 1.0, 2.0 * w / px + 0.25 ); }
      void main() {
        if ( uK <= 0.001 ) discard;
        float r = length( vP ), a = atan( vP.y, vP.x );
        vec2 g = fwidth( vP ); float px = max( max( g.x, g.y ), 1e-4 );
        const float R = ${(LIGHT * 1000).toFixed(2)};
        float sweep = step( abs( atan( vP.x, vP.y + 1e-5 ) ) / 3.14159265, 1.0 );
        // ring written from the foot upward on both sides
        float from = abs( atan( vP.x, - vP.y ) ) / 3.14159265;
        float drawn = smoothstep( from - 0.02, from + 0.02, uK * 1.35 );
        float ring = line( abs( r - R ), 0.26, px ) * drawn * sweep;
        float ring2 = line( abs( r - ( R - 2.1 ) ), 0.09, px ) * drawn * 0.5;
        // four ticks slide in from the studs
        float in01 = smoothstep( 0.45, 1.0, uK );
        float inner = mix( R, 17.5, in01 );
        vec2 q = abs( vP ); float lo = min( q.x, q.y ), hi = max( q.x, q.y );
        float w = mix( 0.12, 0.34, smoothstep( 17.0, R, hi ) );
        float tick = line( lo, w, px ) * step( inner, hi ) * step( hi, R );
        // hour marks
        float h = abs( mod( a + 0.1309, 0.2618 ) - 0.1309 ) * r;
        float mark = line( h, 0.10, px ) * step( R - 4.6, r ) * step( r, R - 2.1 ) * in01 * 0.55;
        // centre: a hair ring round a point
        float c = ( line( abs( r - 1.75 ), 0.10, px ) * 0.65 + clamp( ( 0.36 - r ) / px + 0.5, 0.0, 1.0 ) * 1.2 ) * in01;
        float glow = ( 0.03 + 0.05 * uCharge ) * exp( - abs( r - R ) * 0.5 ) * drawn;
        float v = ring * ( 0.8 + 0.7 * uCharge ) + ring2 + tick * 1.15 + mark + c + glow;
        vec3 col = mix( uColor, vec3( 1.0 ), 0.12 ) * v * uPower * ( 1.0 + 1.4 * uFlash );
        gl_FragColor = vec4( col * smoothstep( 0.0, 0.12, uK ), 1.0 );
      }`,
  });
  return { material: m, U: uniforms };
}

// ------------------------------------------------------------------ assembly
/** Ease with a small, dying overshoot: lands at 1 at x = 1, first arrival at x = a. */
function clack(x, a, amp) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  if (x < a) { const t = x / a; return t * t * (2.4 - 1.4 * t); }          // accelerates into the stop
  const t = (x - a) / (1 - a);
  return 1 - amp * Math.abs(Math.sin(t * PI * 2)) * (1 - t) * (1 - t);       // bounces off the clasp
}

export function buildRapier({ env, detail }) {
  const F = new Forge();
  bladeParts(F); hiltParts(F); sightParts(F);
  const geo = F.build();
  const metal = metalMaterial(env, detail, runeTexture());
  const group = new THREE.Group(); group.name = 'duel:rapier';
  const bones = ['hilt', 'post', 'left', 'right', 'ring'].map((n) => { const b = new THREE.Bone(); b.name = 'duel:' + n; return b; });
  const mesh = new THREE.SkinnedMesh(geo, metal.material);
  mesh.name = 'duel:sword'; mesh.frustumCulled = false;
  for (const b of bones) mesh.add(b);
  // rigid parts are authored in bone space: bind with identity matrices
  mesh.bind(new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4())), new THREE.Matrix4());
  group.add(mesh);

  const ret = reticleMaterial();
  const light = new THREE.Mesh(new THREE.PlaneGeometry(0.096, 0.096), ret.material);
  light.name = 'duel:reticle'; light.frustumCulled = false; light.renderOrder = 4;
  light.position.set(0, HOOP, 0);
  bones[BONE.ring].add(light);

  const _q = new THREE.Quaternion(), X = V(1, 0, 0), Z = V(0, 0, 1);
  const state = { k: -1, whip: 0, tight: 0 };
  /**
   * 0 = folded guard, 1 = sight. Pure function of its arguments: may be scrubbed either way, stopped anywhere.
   * whip: rad the hanging ring swings past its rest (a fold snapped shut), tight: 0..1 the ring draws in by 3 %.
   */
  function setScope(k, whip = 0, tight = 0) {
    k = clamp(k, 0, 1);
    if (k === state.k && whip === state.whip && tight === state.tight) return;
    state.k = k; state.whip = whip; state.tight = tight;
    const rise = ss(0, 0.42, k), size = 1 - 0.03 * tight;
    const y = mix(PIVOT_REST, SIGHT_Y - HOOP, rise) + HOOP * (1 - size);
    const swing = clack(clamp(k / 0.96, 0, 1), 0.8, 0.045);          // the halves clasp at k ~ 0.77
    const lean = -0.44 * (1 - ss(0, 0.5, k)) + whip;                  // folded: the hanging ring leans to the hand
    for (const b of [BONE.post, BONE.left, BONE.right, BONE.ring]) bones[b].position.set(0, y, PIVOT_Z);
    for (const b of [BONE.left, BONE.right, BONE.ring]) bones[b].scale.setScalar(size);
    const a = PI * (1 - swing);
    bones[BONE.right].quaternion.setFromAxisAngle(X, lean).multiply(_q.setFromAxisAngle(Z, -a));
    bones[BONE.left].quaternion.setFromAxisAngle(X, lean).multiply(_q.setFromAxisAngle(Z, a));
    bones[BONE.right].position.z = PIVOT_Z + 0.0022 * (1 - swing); bones[BONE.left].position.z = PIVOT_Z - 0.0022 * (1 - swing);
    ret.U.uK.value = ss(0.5, 1, k);
  }
  setScope(0);

  return { group, mesh, bones, light, metal, reticle: ret, setScope, get scope01() { return state.k; }, materials: { rapier: metal.material, reticle: ret.material }, triangles: geo.index.count / 3 };
}
