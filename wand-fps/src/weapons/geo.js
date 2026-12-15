// OWNER: weapons. Small procedural geometry toolkit for the viewmodel:
// lathe tubes along -Z with per-vertex radius modulation (carvings, wraps,
// folds), faceted crystals, and merge helpers. UVs are in metres / tile.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Lathe along the local Z axis.
 * rings: [{ z, r, rx?, ry? }] (rx/ry scale an ellipse; r is the base radius)
 * opts: { radial=24, mod(theta, z, r, ringIndex) -> r, uTile (m per u along), vTile (m per v around),
 *         capStart, capEnd (close ends with a fan), thetaOffset, flipNormals }
 * u = arc length along / uTile, v = theta / 2pi * (2 pi r_ref) / vTile.
 * Rings are listed from +Z (back) to -Z (tip); faces point outward.
 */
export function lathe(rings, opts = {}) {
  const radial = opts.radial ?? 24;
  const mod = opts.mod || null;
  const uTile = opts.uTile ?? 0.1, vTile = opts.vTile ?? 0.1;
  const rRef = opts.rRef ?? rings.reduce((m, q) => Math.max(m, q.r), 0);
  const circ = 2 * Math.PI * rRef;
  const pos = [], uv = [], idx = [];
  let arc = 0;
  for (let i = 0; i < rings.length; i++) {
    const q = rings[i];
    if (i > 0) { const p = rings[i - 1]; arc += Math.hypot(q.z - p.z, q.r - p.r); }
    for (let j = 0; j <= radial; j++) {
      const th = (j / radial) * Math.PI * 2 + (opts.thetaOffset || 0);
      let r = q.r;
      if (mod) r = mod(th, q.z, r, i);
      const x = Math.cos(th) * r * (q.rx ?? 1), y = Math.sin(th) * r * (q.ry ?? 1);
      pos.push(x, y, q.z + (q.dz ? q.dz(th) : 0));
      uv.push(arc / uTile, (j / radial) * circ / vTile);
    }
  }
  const row = radial + 1;
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * row + j, b = a + 1, c = a + row, d = c + 1;
      // outward-facing when the ring list runs from +Z (back) toward -Z (tip)
      if (opts.flip) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // fix the seam normals (first/last column share positions)
  const n = g.attributes.normal;
  for (let i = 0; i < rings.length; i++) {
    const a = i * row, b = a + radial;
    const x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b);
    const l = Math.hypot(x, y, z) || 1;
    n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l);
  }
  const parts = [g];
  if (opts.capStart || opts.capEnd) {
    for (const [on, q, sign] of [[opts.capStart, rings[0], 1], [opts.capEnd, rings[rings.length - 1], -1]]) {
      if (!on) continue;
      const c = new THREE.CircleGeometry(q.r * Math.max(q.rx ?? 1, q.ry ?? 1), radial);
      if ((sign < 0) !== !!opts.flip) c.rotateY(Math.PI);
      c.translate(0, 0, q.z);
      c.deleteAttribute('uv'); c.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(c.attributes.position.count * 2), 2));
      parts.push(c);
    }
  }
  return parts.length > 1 ? merge(parts) : g;
}

/** Faceted (flat-shaded) copy: non-indexed with per-face normals. */
export function faceted(g) {
  const n = g.index ? g.toNonIndexed() : g;
  n.computeVertexNormals();
  return n;
}

/** Hexagonal / n-gonal bipyramid crystal along -Z: base at z0, tip at z1 (< z0). */
export function crystalGeo({ sides = 6, r = 0.01, z0 = 0, zMid = -0.01, z1 = -0.03, back = 0.006, twist = 0.2, jag = 0 } = {}, rng = null) {
  const pos = [];
  const ring = (z, rr, tw) => Array.from({ length: sides }, (_, i) => {
    const a = (i / sides) * Math.PI * 2 + tw;
    const k = jag && rng ? 1 + rng.float(-jag, jag) : 1;
    return new THREE.Vector3(Math.cos(a) * rr * k, Math.sin(a) * rr * k, z);
  });
  const A = ring(z0, r * 0.82, 0), B = ring(zMid, r, twist * 0.5);
  const tip = new THREE.Vector3(0, 0, z1), tail = new THREE.Vector3(0, 0, z0 + back);
  const tri = (a, b, c) => pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    tri(A[i], A[j], B[j]); tri(A[i], B[j], B[i]);      // prism band
    tri(B[i], B[j], tip);                               // point
    tri(A[j], A[i], tail);                              // back point
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const uv = new Float32Array((pos.length / 3) * 2);
  for (let i = 0; i < pos.length / 3; i++) { uv[i * 2] = pos[i * 3] * 20 + 0.5; uv[i * 2 + 1] = pos[i * 3 + 2] * 20; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** Merge (drops groups), normalising attribute sets (uv required). */
export function merge(list) {
  const prepared = list.map((g) => {
    let x = g.index ? g : g;
    if (!x.attributes.uv) x.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(x.attributes.position.count * 2), 2));
    for (const k of Object.keys(x.attributes)) if (!['position', 'normal', 'uv'].includes(k)) x.deleteAttribute(k);
    return x;
  });
  const anyIndexed = prepared.some((g) => g.index);
  const norm = anyIndexed ? prepared.map((g) => (g.index ? g : indexify(g))) : prepared;
  const m = mergeGeometries(norm, false);
  if (!m) throw new Error('weapons/geo: merge failed');
  return m;
}
function indexify(g) {
  const n = g.attributes.position.count;
  const idx = new (n > 65535 ? Uint32Array : Uint16Array)(n);
  for (let i = 0; i < n; i++) idx[i] = i;
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

/** Transform a geometry by position / euler / scale in place and return it. */
export function place(g, { p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1] } = {}) {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...s));
  g.applyMatrix4(m);
  return g;
}

/** Scale UVs in place. */
export function uvScale(g, su, sv = su) {
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  return g;
}

/** Torus arc (for cage ribs / rings) with metre UVs. */
export function torusArc(R, r, arc, tubular = 24, radial = 8) {
  const g = new THREE.TorusGeometry(R, r, radial, tubular, arc);
  return uvScale(g, (R * arc) / 0.05, (2 * Math.PI * r) / 0.05);
}

export const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
