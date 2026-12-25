// OWNER: duel/arms. Geometry toolkit of the rapier: tubes swept along curves, plaits and ropes of
// wire, leaf nodes, and a collector that packs everything into ONE skinned mesh (one draw call).
//
// Every part carries per-vertex material data, so silver, gold leaf and leather share a program:
//   color   linear albedo          aMat   (roughness, metalness, cavity 0 = deep .. 1 = open, gem 0..1)
//   aRune   (mm across the fuller, mm along the blade from the first rune); x = 90 on the rest of the blade,
//           99 on the hilt, 200 +- mm on the rune band (y: degrees from its foot), 300..301 on cut crystal
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** Linear albedo and finish of each material. */
export const FINISH = {
  blade: { color: [0.84, 0.88, 0.94], rough: 0.2, metal: 1 },
  bevel: { color: [0.95, 0.97, 1.0], rough: 0.11, metal: 1 },
  fuller: { color: [0.62, 0.66, 0.72], rough: 0.34, metal: 1 },
  silver: { color: [0.80, 0.81, 0.84], rough: 0.17, metal: 1 },
  wire: { color: [0.66, 0.67, 0.71], rough: 0.3, metal: 1 },
  plate: { color: [0.62, 0.66, 0.72], rough: 0.36, metal: 1 },        // the runes' ground: the shader blackens it round the signs
  gold: { color: [1.0, 0.68, 0.28], rough: 0.27, metal: 1 },
  leather: { color: [0.02, 0.024, 0.042], rough: 0.55, metal: 0 },
  gem: { color: [0.05, 0.07, 0.1], rough: 0.06, metal: 0, gem: 1 },
  crystal: { color: [0.02, 0.024, 0.032], rough: 0.05, metal: 0, gem: 0.45 },
};

/**
 * Tube along a path. path(t 0..1) -> Vector3 (fresh or reused), n segments, radius: number or
 * (t) -> r | [ra, rb] (ra along `side`, rb across it), ref: vector that fixes the roll of the section.
 * opts: { radial 8, closed, caps (round ends), cav(t, angle) -> 0..1, twist(t) -> rad }
 */
export function sweep(path, n, radius, { radial = 8, closed = false, caps = !closed, ref = V(0, 0, 1), cav = null, twist = null } = {}) {
  const P = [];
  for (let i = 0; i <= n; i++) P.push(path(i / n).clone());
  const pos = [], nor = [], uv = [], cv = [], idx = [];
  const T = V(), S = V(), U = V(), N = V();
  const rows = [];
  const at = (t) => { const r = typeof radius === 'function' ? radius(t) : radius; return Array.isArray(r) ? r : [r, r]; };
  for (let i = 0; i <= n; i++) {
    const a = closed ? P[(i - 1 + n) % n] : P[Math.max(0, i - 1)], b = closed ? P[(i + 1) % n] : P[Math.min(n, i + 1)];
    T.subVectors(b, a).normalize();
    S.crossVectors(ref, T); if (S.lengthSq() < 1e-8) S.set(1, 0, 0); S.normalize(); U.crossVectors(T, S);
    rows.push({ p: P[i], T: T.clone(), S: S.clone(), U: U.clone(), t: i / n });
  }
  let len = 0;
  const lens = rows.map((r, i) => (i ? (len += r.p.distanceTo(rows[i - 1].p)) : 0));
  const ring = (row, ra, rb, dz, k, u, nT) => {
    const tw = twist ? twist(row.t) : 0;
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * TAU, c = Math.cos(a + tw), s = Math.sin(a + tw);
      const p = row.p.clone().addScaledVector(row.T, dz).addScaledVector(row.S, c * ra * k).addScaledVector(row.U, s * rb * k);
      N.set(0, 0, 0).addScaledVector(row.S, c / Math.max(ra, 1e-6)).addScaledVector(row.U, s / Math.max(rb, 1e-6)).normalize();
      if (nT) N.multiplyScalar(Math.sqrt(Math.max(0, 1 - nT * nT))).addScaledVector(row.T, nT).normalize();
      pos.push(p.x, p.y, p.z); nor.push(N.x, N.y, N.z);
      uv.push(u / 0.05, (j / radial) * (TAU * Math.max(ra, rb)) / 0.05);
      cv.push(cav ? cav(row.t, a + tw) : 1);
    }
  };
  let m = 0;
  if (caps) for (const [k, z] of [[0.02, -1], [0.55, -0.83], [0.87, -0.5]]) { const [ra, rb] = at(0), r = Math.min(ra, rb); ring(rows[0], ra, rb, z * r, k, 0, z); m++; }
  for (let i = 0; i <= n; i++) { const [ra, rb] = at(i / n); ring(rows[i], ra, rb, 0, 1, lens[i], 0); m++; }
  if (caps) for (const [k, z] of [[0.87, 0.5], [0.55, 0.83], [0.02, 1]]) { const [ra, rb] = at(1), r = Math.min(ra, rb); ring(rows[n], ra, rb, z * r, k, len, z); m++; }
  const w = radial + 1;
  // S x U = T: columns turn counter-clockwise seen from the end of the path
  for (let i = 0; i < m - 1; i++) for (let j = 0; j < radial; j++) { const a = i * w + j, b = a + 1, c = a + w, d = c + 1; idx.push(a, b, c, b, d, c); }
  return geometry(pos, nor, uv, idx, cv);
}

function geometry(pos, nor, uv, idx, cv) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (cv) g.setAttribute('cav', new THREE.Float32BufferAttribute(cv, 1));
  g.setIndex(idx);
  return g;
}

/** Point on a circle of radius R in the XY plane, angle in radians from +X. */
export const circle = (R, a0 = 0, a1 = TAU, c = [0, 0, 0]) => { const p = V(); return (t) => { const a = a0 + (a1 - a0) * t; return p.set(c[0] + Math.cos(a) * R, c[1] + Math.sin(a) * R, c[2]); }; };

/**
 * Strands wound along a path. kind 'plait': three strands woven flat (over, under, over), wide side
 * across `ref`; 'rope': `strands` wires twisted round each other. pitch = metres per full turn.
 */
export function strands(path, length, { kind = 'rope', strands: K = 2, r = 0.001, a = 0.0015, b = 0.0008, pitch = 0.012, closed = false, seg = 9, radial = 6, ref = V(0, 0, 1), taper = null } = {}) {
  const periods = closed ? Math.max(1, Math.round(length / pitch)) : length / pitch;
  const n = Math.max(8, Math.round(periods * seg));
  const T = V(), S = V(), U = V(), p0 = V(), q = V();
  const frame = (t) => {
    const e = 1e-3, lo = closed ? ((t - e) % 1 + 1) % 1 : Math.max(0, t - e), hi = closed ? (t + e) % 1 : Math.min(1, t + e);
    p0.copy(path(lo)); T.copy(path(hi)).sub(p0).normalize();
    S.crossVectors(ref, T).normalize(); U.crossVectors(T, S);
    return path(t);
  };
  const out = [];
  for (let k = 0; k < K; k++) {
    const off = V();
    const offset = (t) => {
      const h = periods * TAU * t + (k / K) * TAU, f = taper ? taper(t) : 1;
      const x = kind === 'plait' ? a * Math.sin(h) : a * Math.cos(h), y = kind === 'plait' ? b * Math.sin(2 * h) : a * Math.sin(h);
      return off.set(0, 0, 0).addScaledVector(S, x * f).addScaledVector(U, y * f);
    };
    const line = (t) => { const c = frame(t); q.copy(c); return q.add(offset(t)); };
    out.push(sweep(line, n, taper ? (t) => r * Math.max(0.35, taper(t)) : r, {
      radial, closed, caps: false, ref,
      // the side of a wire that faces the middle of the braid lies in shade
      cav: (t, ang) => {
        const c = frame(t); void c; offset(t);
        const l = off.length() || 1, d = (Math.cos(ang) * off.dot(S) + Math.sin(ang) * off.dot(U)) / l;
        return 0.22 + 0.78 * ss(-0.75, 0.35, d);
      },
    }));
  }
  return out;
}

/** A pointed leaf lying along +Y from the origin, back rib along the middle, tip lifted by `curl`. */
export function leaf(L = 0.009, W = 0.0024, { curl = 0.0012, thick = 0.0005, wrap = 0 } = {}) {
  const N = 7, pos = [], idx = [], uv = [], cv = [];
  const sec = [-1, -0.55, 0, 0.55, 1];
  for (const face of [1, -1]) for (let i = 0; i <= N; i++) {
    const t = i / N, w = W * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.62)), 0.8) * (t < 1 ? 1 : 0) + 1e-6;
    for (const s of sec) {
      const x = s * w, z = curl * (t * t * 2.2 - t * 0.9) - wrap * s * s * w + face * thick * (1 - 0.75 * s * s) * (1 - 0.6 * t) + 0.00035 * (1 - Math.abs(s)) * face;
      pos.push(x, t * L, z); uv.push(x / 0.05, t * L / 0.05); cv.push(face > 0 ? 0.55 + 0.45 * Math.abs(s) : 0.6);
    }
  }
  const w = sec.length, half = (N + 1) * w;
  for (const [o, f] of [[0, false], [half, true]]) for (let i = 0; i < N; i++) for (let j = 0; j < w - 1; j++) {
    const a = o + i * w + j, b = a + 1, c = a + w, d = c + 1;
    if (f) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('cav', new THREE.Float32BufferAttribute(cv, 1));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion();
/** Basis with +Y along `along` and +Z as close to `out` as possible. */
export function basisYZ(p, along, out, m = new THREE.Matrix4()) {
  const y = along.clone().normalize(), z = out.clone().addScaledVector(y, -out.dot(y)).normalize();
  return m.makeBasis(V().crossVectors(y, z), y, z).setPosition(p);
}

/** Collects parts into one skinned geometry. */
export class Forge {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.col = []; this.mat = []; this.rune = []; this.si = []; this.sw = []; this.idx = []; this.n = 0; }
  /** g: geometry (optional attributes cav, aRune), finish: key of FINISH, bone index, m: matrix. */
  add(g, finish, bone = 0, m = null) {
    if (Array.isArray(g)) { for (const x of g) this.add(x, finish, bone, m); return this; }
    if (m) g.applyMatrix4(m);
    const F = FINISH[finish], P = g.attributes.position, N = g.attributes.normal, UV = g.attributes.uv, C = g.attributes.cav, R = g.attributes.aRune;
    for (let i = 0; i < P.count; i++) {
      this.pos.push(P.getX(i), P.getY(i), P.getZ(i)); this.nor.push(N.getX(i), N.getY(i), N.getZ(i));
      this.uv.push(UV ? UV.getX(i) : 0, UV ? UV.getY(i) : 0);
      this.col.push(...F.color); this.mat.push(F.rough, F.metal, C ? C.getX(i) : 1, F.gem || 0);
      if (R) this.rune.push(R.getX(i), R.getY(i)); else this.rune.push(99, 0);
      this.si.push(bone, 0, 0, 0); this.sw.push(1, 0, 0, 0);
    }
    const I = g.index;
    if (I) for (let i = 0; i < I.count; i++) this.idx.push(this.n + I.getX(i)); else for (let i = 0; i < P.count; i++) this.idx.push(this.n + i);
    this.n += P.count;
    g.dispose();
    return this;
  }
  build() {
    const g = new THREE.BufferGeometry();
    const f = (name, a, k) => g.setAttribute(name, new THREE.Float32BufferAttribute(a, k));
    f('position', this.pos, 3); f('normal', this.nor, 3); f('uv', this.uv, 2); f('color', this.col, 3); f('aMat', this.mat, 4); f('aRune', this.rune, 2);
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4)); f('skinWeight', this.sw, 4);
    g.setIndex(this.idx);
    return g;
  }
}
/** Flat-shaded copy of an indexed geometry (jewel cuts). */
export function facet(g) { const n = g.index ? g.toNonIndexed() : g; n.computeVertexNormals(); return n; }
export function mat(p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
  return _m.clone().compose(V(...p), _q.setFromEuler(new THREE.Euler(...r)).clone(), V(...s));
}
