// OWNER: ai. Procedural geometry kit for the enemy models.
//
// Every primitive returns an INDEXED BufferGeometry with position + normal in
// a local frame (Y up, character forward = -Z). The Builder bakes primitives
// into per-material "slots" with the per-vertex attributes the enemy shaders
// need:
//   color  (vec3)  albedo tint (linear)
//   aMat   (vec4)  x roughness, y metalness, z emissive strength, w emissive mode
//                  (0 = uniform glow, 1 = glow only inside the crack/rune mask)
//   aCloth (vec4)  wraith ribbons: x across (0..1), y along (0 root .. 1 tip), z phase, w flutter amount
//   skinIndex / skinWeight  (rigid or blended weights from a bone resolver)
// Everything is deterministic (hash noise, no Math.random).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const TAU = Math.PI * 2;
const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _m3 = new THREE.Matrix3();

// ------------------------------------------------------------------ noise
function hash3(x, y, z, s) {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647 + s * 1274126177) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const fade = (t) => t * t * (3 - 2 * t);
/** Smooth 3D value noise in [0,1]. */
export function vnoise(x, y, z, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = fade(x - xi), yf = fade(y - yi), zf = fade(z - zi);
  let r = 0;
  for (let k = 0; k < 8; k++) {
    const dx = k & 1, dy = (k >> 1) & 1, dz = (k >> 2) & 1;
    const w = (dx ? xf : 1 - xf) * (dy ? yf : 1 - yf) * (dz ? zf : 1 - zf);
    r += w * hash3(xi + dx, yi + dy, zi + dz, seed);
  }
  return r;
}
/** Fractal value noise in roughly [0,1]. */
export function fbm(x, y, z, seed = 0, oct = 3) {
  let a = 0.5, f = 1, s = 0, n = 0;
  for (let i = 0; i < oct; i++) { s += a * vnoise(x * f, y * f, z * f, seed + i * 17); n += a; a *= 0.5; f *= 2.03; }
  return s / n;
}

// ------------------------------------------------------------------ primitives
function finish(pos, nrm, idx) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setIndex(idx);
  return g;
}

/**
 * Loft through elliptical rings stacked along +Y.
 * rings: [{ y, rx, rz, cx=0, cz=0, f?:(theta)=>radius multiplier }]
 * theta 0 = front (-Z), PI/2 = right (+X). opts: { segs=16, t0=0, t1=TAU, capTop, capBottom }
 * Normals come from the grid (central differences, wrapped when closed).
 */
export function loft(rings, opts = {}) {
  const segs = opts.segs || 16;
  const t0 = opts.t0 ?? 0, t1 = opts.t1 ?? TAU;
  const closed = Math.abs(t1 - t0 - TAU) < 1e-6;
  const cols = segs + 1, rows = rings.length;
  const P = [];
  for (let j = 0; j < rows; j++) {
    const r = rings[j];
    const ta = r.ta ?? t0, tb = r.tb ?? t1;
    for (let i = 0; i < cols; i++) {
      const th = ta + (tb - ta) * (i / segs);
      const m = r.f ? r.f(th) : 1;
      P.push(new THREE.Vector3((r.cx || 0) + r.rx * m * Math.sin(th), r.y, (r.cz || 0) - r.rz * m * Math.cos(th)));
    }
  }
  const pos = [], nrm = [], idx = [];
  const at = (i, j) => P[j * cols + i];
  const tu = new THREE.Vector3(), tv = new THREE.Vector3(), nn = new THREE.Vector3();
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      let ia = i - 1, ib = i + 1;
      if (closed) { if (ia < 0) ia = segs - 1; if (ib > segs) ib = 1; } else { ia = Math.max(0, ia); ib = Math.min(segs, ib); }
      const ja = Math.max(0, j - 1), jb = Math.min(rows - 1, j + 1);
      tu.subVectors(at(ib, j), at(ia, j));
      tv.subVectors(at(i, jb), at(i, ja));
      nn.crossVectors(tv, tu);
      if (nn.lengthSq() < 1e-14) { const r = rings[j]; nn.set(Math.sin(t0 + (t1 - t0) * i / segs) * (r.rz || 1), 0, -Math.cos(t0 + (t1 - t0) * i / segs) * (r.rx || 1)); }
      nn.normalize();
      const p = at(i, j);
      pos.push(p.x, p.y, p.z); nrm.push(nn.x, nn.y, nn.z);
    }
  }
  for (let j = 0; j < rows - 1; j++) for (let i = 0; i < segs; i++) {
    const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const cap = (j, up) => {
    const r = rings[j];
    const base = pos.length / 3;
    pos.push(r.cx || 0, r.y, r.cz || 0); nrm.push(0, up ? 1 : -1, 0);
    for (let i = 0; i <= segs; i++) { const p = at(i, j); pos.push(p.x, p.y, p.z); nrm.push(0, up ? 1 : -1, 0); }
    for (let i = 0; i < segs; i++) { if (up) idx.push(base, base + 1 + i + 1, base + 1 + i); else idx.push(base, base + 1 + i, base + 1 + i + 1); }
  };
  if (opts.capTop) cap(rows - 1, true);
  if (opts.capBottom) cap(0, false);
  return finish(pos, nrm, idx);
}

/** Lathe = loft with circular rings. profile: [[r, y], ...] bottom -> top. */
export function lathe(profile, opts = {}) {
  const sx = opts.sx ?? 1, sz = opts.sz ?? 1;
  return loft(profile.map(([r, y]) => ({ y, rx: r * sx, rz: r * sz })), opts);
}

/**
 * Armour plate: a partial loft surface with thickness, chamfered rims and
 * hard edges. rings define the OUTER surface. opts: { segs, t0, t1, thick=0.04 }
 */
export function shell(rings, opts = {}) {
  const thick = opts.thick ?? 0.04;
  const segs = opts.segs || 12;
  const outer = loft(rings, { ...opts, segs, capTop: false, capBottom: false });
  const innerRings = rings.map((r) => ({ ...r, rx: Math.max(0.005, r.rx - thick), rz: Math.max(0.005, r.rz - thick) }));
  const inner = loft(innerRings, { ...opts, segs, capTop: false, capBottom: false });
  // flip inner
  const ii = inner.index.array;
  for (let k = 0; k < ii.length; k += 3) { const t = ii[k + 1]; ii[k + 1] = ii[k + 2]; ii[k + 2] = t; }
  const inN = inner.attributes.normal.array;
  for (let k = 0; k < inN.length; k++) inN[k] = -inN[k];
  const cols = segs + 1, rows = rings.length;
  const oP = outer.attributes.position.array, iP = inner.attributes.position.array;
  const rim = { pos: [], nrm: [], idx: [] };
  const quad = (a, b, c, d) => {   // a,b outer edge ; c,d inner edge (same order)
    const base = rim.pos.length / 3;
    const pa = new THREE.Vector3(...a), pb = new THREE.Vector3(...b), pc = new THREE.Vector3(...c);
    const n = new THREE.Vector3().subVectors(pc, pa).cross(new THREE.Vector3().subVectors(pb, pa)).normalize();
    for (const p of [a, b, c, d]) { rim.pos.push(...p); rim.nrm.push(n.x, n.y, n.z); }
    rim.idx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
  };
  const vo = (k) => [oP[k * 3], oP[k * 3 + 1], oP[k * 3 + 2]];
  const vi = (k) => [iP[k * 3], iP[k * 3 + 1], iP[k * 3 + 2]];
  const closed = Math.abs((opts.t1 ?? TAU) - (opts.t0 ?? 0) - TAU) < 1e-6;
  // bottom & top edges
  for (let i = 0; i < segs; i++) {
    quad(vo(i + 1), vo(i), vi(i + 1), vi(i));
    const t = (rows - 1) * cols;
    quad(vo(t + i), vo(t + i + 1), vi(t + i), vi(t + i + 1));
  }
  if (!closed) for (let j = 0; j < rows - 1; j++) {
    quad(vo(j * cols), vo((j + 1) * cols), vi(j * cols), vi((j + 1) * cols));
    const e = segs;
    quad(vo((j + 1) * cols + e), vo(j * cols + e), vi((j + 1) * cols + e), vi(j * cols + e));
  }
  return merge([outer, inner, finish(rim.pos, rim.nrm, rim.idx)]);
}

/** Ellipsoid (analytic normals). opts: { ws=16, hs=12, phi0, phiLen, th0, thLen } */
export function ellipsoid(rx, ry, rz, opts = {}) {
  const g = new THREE.SphereGeometry(1, opts.ws || 16, opts.hs || 12, opts.phi0 ?? 0, opts.phiLen ?? TAU, opts.th0 ?? 0, opts.thLen ?? Math.PI);
  g.deleteAttribute('uv');
  const p = g.attributes.position, n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    p.setXYZ(i, x * rx, y * ry, z * rz);
    _n.set(x / rx, y / ry, z / rz).normalize();
    n.setXYZ(i, _n.x, _n.y, _n.z);
  }
  return g;
}

/** Rounded box centred at the origin. */
export function box(w, h, d, r = 0.015, seg = 2) {
  const g = new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4));
  g.deleteAttribute('uv');
  if (!g.index) return toIndexed(g);
  return g;
}

/**
 * Tube along a polyline (parallel-transport frames).
 * pts: Vector3[], radius: number | number[] | (t)=>r, opts: { segs=8, capStart, capEnd, sx=1 (radius scale on frame N) }
 */
export function tube(pts, radius, opts = {}) {
  const segs = opts.segs || 8, n = pts.length;
  const R = (k) => (typeof radius === 'function' ? radius(k / (n - 1)) : Array.isArray(radius) ? radius[k] : radius);
  const T = [], N = [], B = [];
  for (let k = 0; k < n; k++) {
    const t = new THREE.Vector3();
    if (k === 0) t.subVectors(pts[1], pts[0]); else if (k === n - 1) t.subVectors(pts[n - 1], pts[n - 2]); else t.subVectors(pts[k + 1], pts[k - 1]);
    T.push(t.normalize());
  }
  let nn = Math.abs(T[0].y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  nn = new THREE.Vector3().crossVectors(T[0], nn).normalize();
  for (let k = 0; k < n; k++) {
    if (k > 0) { const ax = new THREE.Vector3().crossVectors(T[k - 1], T[k]); const s = ax.length(); if (s > 1e-6) { const ang = Math.asin(Math.min(1, s)); nn.applyAxisAngle(ax.normalize(), T[k - 1].dot(T[k]) < 0 ? Math.PI - ang : ang); } }
    N.push(nn.clone()); B.push(new THREE.Vector3().crossVectors(T[k], nn).normalize());
  }
  const sx = opts.sx ?? 1;
  const pos = [], nrm = [], idx = [];
  for (let k = 0; k < n; k++) {
    const r = R(k);
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * TAU, c = Math.cos(a), s = Math.sin(a);
      _n.copy(N[k]).multiplyScalar(c * sx).addScaledVector(B[k], s);
      const p = _v.copy(pts[k]).addScaledVector(N[k], c * r * sx).addScaledVector(B[k], s * r);
      _n.copy(N[k]).multiplyScalar(c / sx).addScaledVector(B[k], s).normalize();
      pos.push(p.x, p.y, p.z); nrm.push(_n.x, _n.y, _n.z);
    }
  }
  const cols = segs + 1;
  for (let k = 0; k < n - 1; k++) for (let i = 0; i < segs; i++) {
    const a = k * cols + i, b = a + 1, c = a + cols, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  const cap = (k, dir) => {
    const base = pos.length / 3;
    const t = T[k].clone().multiplyScalar(dir);
    pos.push(pts[k].x, pts[k].y, pts[k].z); nrm.push(t.x, t.y, t.z);
    for (let i = 0; i <= segs; i++) { const q = k * cols + i; pos.push(pos[q * 3], pos[q * 3 + 1], pos[q * 3 + 2]); nrm.push(t.x, t.y, t.z); }
    for (let i = 0; i < segs; i++) { if (dir > 0) idx.push(base, base + 1 + i, base + 2 + i); else idx.push(base, base + 2 + i, base + 1 + i); }
  };
  if (opts.capStart) cap(0, -1);
  if (opts.capEnd) cap(n - 1, 1);
  return finish(pos, nrm, idx);
}

/**
 * Double-sided thin sheet (cloth panel / ribbon) given as a grid of points
 * grid[row][col] (row 0 = root). Back face is a flipped copy offset by thick.
 * Writes per-vertex cloth params into geometry.userData.cloth (x across, y along).
 */
export function sheet(grid, opts = {}) {
  const thick = opts.thick ?? 0.012;
  const rows = grid.length, cols = grid[0].length;
  const pos = [], nrm = [], idx = [], cloth = [];
  const N = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = grid[j][Math.max(0, i - 1)], b = grid[j][Math.min(cols - 1, i + 1)];
    const c = grid[Math.max(0, j - 1)][i], d = grid[Math.min(rows - 1, j + 1)][i];
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(d, c));
    if (n.lengthSq() < 1e-14) n.set(0, 0, 1);
    N.push(n.normalize());
  }
  for (const side of [1, -1]) {
    const base = pos.length / 3;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const p = grid[j][i], n = N[j * cols + i];
      pos.push(p.x + n.x * thick * 0.5 * side, p.y + n.y * thick * 0.5 * side, p.z + n.z * thick * 0.5 * side);
      nrm.push(n.x * side, n.y * side, n.z * side);
      cloth.push(cols > 1 ? i / (cols - 1) : 0.5, rows > 1 ? j / (rows - 1) : 0);
    }
    for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
      const a = base + j * cols + i, b = a + 1, c = a + cols, d = c + 1;
      if (side > 0) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
    }
  }
  const g = finish(pos, nrm, idx);
  g.userData.cloth = cloth;
  return g;
}

/** Convert a non-indexed geometry to indexed (no welding). */
export function toIndexed(g) {
  const n = g.attributes.position.count;
  const idx = []; for (let i = 0; i < n; i++) idx.push(i);
  g.setIndex(idx);
  return g;
}

/** Merge indexed geometries (position + normal only, plus userData.cloth if all have it). */
export function merge(list) {
  const pos = [], nrm = [], idx = [];
  let cloth = list.every((g) => g.userData.cloth) ? [] : null;
  for (const g of list) {
    const base = pos.length / 3;
    const p = g.attributes.position.array, n = g.attributes.normal.array;
    for (let k = 0; k < p.length; k++) { pos.push(p[k]); nrm.push(n[k]); }
    const ix = g.index ? g.index.array : null;
    if (ix) for (let k = 0; k < ix.length; k++) idx.push(ix[k] + base);
    else for (let k = 0; k < p.length / 3; k++) idx.push(k + base);
    if (cloth) cloth.push(...g.userData.cloth);
  }
  const out = finish(pos, nrm, idx);
  if (cloth) out.userData.cloth = cloth;
  return out;
}

/** Apply a matrix (positions + normals) in place. Returns g. */
export function xf(g, m) {
  g.applyMatrix4(m);
  return g;
}

/** Matrix helper: translate + euler rotation (XYZ, radians) + scale. */
export function M(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'XYZ'));
  const sc = typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s);
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, sc);
}

/** Matrix that maps local +Y onto the segment a->b (origin at a, length kept). */
export function along(a, b, roll = 0) {
  const d = new THREE.Vector3().subVectors(b, a);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
  if (roll) q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), roll));
  return new THREE.Matrix4().compose(a.clone(), q, new THREE.Vector3(1, 1, 1));
}

/** Noise displacement field (same offset for coincident vertices -> no cracks). Recomputes nothing. */
export function jitter(g, amp, freq, seed = 1) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) * freq, y = p.getY(i) * freq, z = p.getZ(i) * freq;
    p.setXYZ(i,
      p.getX(i) + (vnoise(x, y, z, seed) - 0.5) * 2 * amp,
      p.getY(i) + (vnoise(x, y, z, seed + 7) - 0.5) * 2 * amp,
      p.getZ(i) + (vnoise(x, y, z, seed + 13) - 0.5) * 2 * amp);
  }
  return g;
}

/** Push vertices along their normal by amp*(noise-0.5)*2 (chipped stone). Normals then recomputed (smooth groups kept). */
export function erode(g, amp, freq, seed = 3) {
  const p = g.attributes.position, n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = (fbm(x * freq, y * freq, z * freq, seed, 3) - 0.5) * 2 * amp;
    p.setXYZ(i, x + n.getX(i) * k, y + n.getY(i) * k, z + n.getZ(i) * k);
  }
  g.computeVertexNormals();
  return g;
}


// ------------------------------------------------------------------ sculpting (r1)
/** Deterministic hash rng (seeded, no Math.random). */
export function hrng(seed) {
  let i = 0;
  return () => hash3(i++, seed, 977, 31);
}

/** Indexed unit icosphere (positions only). */
function icoData(detail) {
  const t = (1 + Math.sqrt(5)) / 2;
  const P = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]]
    .map((v) => new THREE.Vector3(...v).normalize());
  let F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let d = 0; d < detail; d++) {
    const cache = new Map();
    const mid = (a, b) => {
      const key = a < b ? a * 65536 + b : b * 65536 + a;
      let m = cache.get(key);
      if (m === undefined) { m = P.length; P.push(P[a].clone().add(P[b]).normalize()); cache.set(key, m); }
      return m;
    };
    const nf = [];
    for (const [a, b, c] of F) { const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); nf.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); }
    F = nf;
  }
  return { P, F };
}

/** Per-vertex concavity of an indexed geometry: > 0 in cavities, < 0 on ridges (≈ -1..1). */
export function cavity(g, gain = 6) {
  const p = g.attributes.position, n = g.attributes.normal, ix = g.index.array;
  const cnt = p.count, acc = new Float32Array(cnt), num = new Float32Array(cnt);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), nn = new THREE.Vector3();
  for (let k = 0; k < ix.length; k += 3) {
    for (let e = 0; e < 3; e++) {
      const i = ix[k + e], j = ix[k + (e + 1) % 3];
      for (const [u, v] of [[i, j], [j, i]]) {
        a.fromBufferAttribute(p, u); b.fromBufferAttribute(p, v); nn.fromBufferAttribute(n, u);
        const d = b.sub(a); const l = d.length() || 1;
        acc[u] += d.dot(nn) / l; num[u]++;
      }
    }
  }
  const out = new Float32Array(cnt);
  for (let i = 0; i < cnt; i++) out[i] = Math.max(-1, Math.min(1, (num[i] ? acc[i] / num[i] : 0) * gain));
  return out;
}

/**
 * Carved / broken stone chunk: icosphere -> ellipsoid, chiselled by random
 * planar cuts, FBM-displaced (disp metres), smooth normals, per-vertex cavity in
 * userData.cav (for cavity AO / edge-wear tinting).
 * o: { detail=2, seed=1, cuts=5, cutMin=0.6, cutVar=0.25, flat=0.9, disp=0.04, freq=2.4, flatBottom }
 */
export function rock(rx, ry, rz, o = {}) {
  const { P, F } = icoData(o.detail ?? 2);
  const seed = o.seed ?? 1, R = hrng(seed * 7 + 3);
  const cuts = [];
  for (let k = 0; k < (o.cuts ?? 5); k++) {
    const z = R() * 2 - 1, a = R() * TAU, s = Math.sqrt(1 - z * z);
    cuts.push([new THREE.Vector3(s * Math.cos(a), z, s * Math.sin(a)), (o.cutMin ?? 0.6) + R() * (o.cutVar ?? 0.25)]);
  }
  if (o.flatBottom) cuts.push([new THREE.Vector3(0, -1, 0), o.flatBottom]);
  if (o.flatTop) cuts.push([new THREE.Vector3(0, 1, 0), o.flatTop]);
  const flat = o.flat ?? 0.9, disp = o.disp ?? 0.04, freq = o.freq ?? 2.4;
  const pos = [], q = new THREE.Vector3(), nr = new THREE.Vector3();
  for (const u of P) {
    q.copy(u);
    for (const [n, d] of cuts) { const k = q.dot(n); if (k > d) q.addScaledVector(n, -(k - d) * flat); }
    const X = q.x * rx, Y = q.y * ry, Z = q.z * rz;
    nr.set(X / (rx * rx), Y / (ry * ry), Z / (rz * rz)).normalize();
    const f = freq / Math.max(rx, ry, rz) * 0.25;
    const nd = (fbm(X * f * 4 + seed * 1.7, Y * f * 4, Z * f * 4, seed, 3) - 0.5) * 2;
    pos.push(X + nr.x * nd * disp, Y + nr.y * nd * disp, Z + nr.z * nd * disp);
  }
  const idx = [];
  for (const [a, b, c] of F) idx.push(a, c, b);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // outward winding check (three expects CCW seen from outside)
  const n0 = new THREE.Vector3().fromBufferAttribute(g.attributes.normal, 0), p0 = new THREE.Vector3().fromBufferAttribute(g.attributes.position, 0);
  if (n0.dot(p0) < 0) {
    const ix = g.index.array; for (let k = 0; k < ix.length; k += 3) { const t = ix[k + 1]; ix[k + 1] = ix[k + 2]; ix[k + 2] = t; }
    g.computeVertexNormals();
  }
  g.userData.cav = cavity(g, o.cavGain ?? 5);
  return g;
}

/** Transform a geometry that carries userData (cav etc.) and keep it. */
export function place(g, m) { const ud = g.userData; g.applyMatrix4(m); g.userData = ud; return g; }

/**
 * Sculpt by gaussian bumps along the vertex normal. bumps: [{ x, y, z?, sx, sy, sz?, h }]
 * (h metres, negative = dent; z omitted = ignore depth). Stores the displacement in
 * userData.disp and recomputes normals (indexed geometry keeps them smooth).
 */
export function sculpt(g, bumps, opts = {}) {
  const p = g.attributes.position, n = g.attributes.normal;
  const d = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (opts.front !== undefined && z > opts.front) continue;
    let h = 0;
    for (const b of bumps) {
      const dx = (x - b.x) / b.sx, dy = (y - b.y) / b.sy, dz = b.z !== undefined ? (z - b.z) / (b.sz || 1) : 0;
      h += b.h * Math.exp(-(dx * dx + dy * dy + dz * dz));
    }
    d[i] = h;
    p.setXYZ(i, x + n.getX(i) * h, y + n.getY(i) * h, z + n.getZ(i) * h);
  }
  g.computeVertexNormals();
  g.userData.disp = d;
  return g;
}

// ------------------------------------------------------------------ builder
/**
 * Accumulates primitives into material slots.
 *   b.add(slot, geo, { m, bone | weights, color, mat, cloth })
 * bone: bone name (rigid). weights: (p:Vector3 rest, n) => [[name, w], ...] (normalized, top 4 kept).
 * color: [r,g,b] (linear) or (p, n, k, geo) => [r,g,b]. mat: [rough, metal, emis, emode] or (p, n, k, geo) => [...].
 * (k = vertex index inside `geo`, so callbacks can read per-vertex userData such as rock cavity.)
 */
export class Builder {
  constructor(boneNames) {
    this.boneIndex = new Map(boneNames.map((n, i) => [n, i]));
    this.slots = new Map();
    this.tris = 0;
  }
  slot(name) {
    let s = this.slots.get(name);
    if (!s) { s = { pos: [], nrm: [], col: [], mat: [], si: [], sw: [], cloth: [], idx: [] }; this.slots.set(name, s); }
    return s;
  }
  bi(name) {
    const i = this.boneIndex.get(name);
    if (i === undefined) throw new Error(`ai/geo: unknown bone ${name}`);
    return i;
  }
  add(slotName, g, o = {}) {
    if (o.m) g.applyMatrix4(o.m);
    const s = this.slot(slotName);
    const base = s.pos.length / 3;
    const p = g.attributes.position.array, n = g.attributes.normal.array;
    const cl = g.userData.cloth;
    const P = new THREE.Vector3(), Nn = new THREE.Vector3();
    const rigid = o.bone ? this.bi(o.bone) : -1;
    for (let k = 0; k < p.length / 3; k++) {
      P.set(p[k * 3], p[k * 3 + 1], p[k * 3 + 2]);
      Nn.set(n[k * 3], n[k * 3 + 1], n[k * 3 + 2]);
      s.pos.push(P.x, P.y, P.z); s.nrm.push(Nn.x, Nn.y, Nn.z);
      const c = typeof o.color === 'function' ? o.color(P, Nn, k, g) : (o.color || [1, 1, 1]);
      s.col.push(c[0], c[1], c[2]);
      const m = typeof o.mat === 'function' ? o.mat(P, Nn, k, g) : (o.mat || [0.8, 0, 0, 0]);
      s.mat.push(m[0], m[1], m[2] ?? 0, m[3] ?? 0);
      if (o.cloth) { const cc = o.cloth(P, cl ? [cl[k * 2], cl[k * 2 + 1]] : [0, 0], k); s.cloth.push(cc[0], cc[1], cc[2] ?? 0, cc[3] ?? 0); }
      else s.cloth.push(0, 0, 0, 0);
      if (rigid >= 0) { s.si.push(rigid, 0, 0, 0); s.sw.push(1, 0, 0, 0); }
      else {
        const ws = (o.weights ? o.weights(P, Nn) : [['root', 1]]).filter((w) => w[1] > 1e-4).sort((a, b) => b[1] - a[1]).slice(0, 4);
        let tot = 0; for (const w of ws) tot += w[1];
        for (let q = 0; q < 4; q++) {
          if (q < ws.length) { s.si.push(this.bi(ws[q][0])); s.sw.push(ws[q][1] / tot); } else { s.si.push(0); s.sw.push(0); }
        }
      }
    }
    const ix = g.index.array;
    for (let k = 0; k < ix.length; k++) s.idx.push(ix[k] + base);
    this.tris += ix.length / 3;
    return this;
  }
  /** One geometry, one group per slot (in `order`). Returns { geometry, slots:[name] }. */
  build(order) {
    const names = order || [...this.slots.keys()];
    const pos = [], nrm = [], col = [], mat = [], si = [], sw = [], cloth = [], idx = [];
    const groups = [];
    for (const name of names) {
      const s = this.slots.get(name);
      if (!s) continue;
      const base = pos.length / 3;
      const start = idx.length;
      pos.push(...s.pos); nrm.push(...s.nrm); col.push(...s.col); mat.push(...s.mat); si.push(...s.si); sw.push(...s.sw); cloth.push(...s.cloth);
      for (const i of s.idx) idx.push(i + base);
      groups.push({ name, start, count: idx.length - start });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('aMat', new THREE.Float32BufferAttribute(mat, 4));
    g.setAttribute('aCloth', new THREE.Float32BufferAttribute(cloth, 4));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    g.setIndex(pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
    groups.forEach((gr, i) => g.addGroup(gr.start, gr.count, i));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return { geometry: g, slots: groups.map((gr) => gr.name), tris: idx.length / 3 };
  }
}

/** Weight helper: blend bone a -> b across t in [0,1] given by f(p). */
export function blend2(a, b, f) {
  return (p) => { const t = Math.min(1, Math.max(0, f(p))); const s = t * t * (3 - 2 * t); return [[a, 1 - s], [b, s]]; };
}
export const smooth01 = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
export { TAU };
void _m3;
