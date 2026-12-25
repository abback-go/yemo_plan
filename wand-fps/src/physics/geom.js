// OWNER: core (physics). Exact closest-point / intersection primitives used by
// the collision world. Everything works on plain numbers or preallocated
// THREE.Vector3 temporaries — no allocation in hot paths.
import * as THREE from 'three';

export const EPS = 1e-9;

/** Squared distance + closest point on AABB [min,max] to point p. */
export function closestPointAABB(p, min, max, out) {
  out.set(
    p.x < min.x ? min.x : p.x > max.x ? max.x : p.x,
    p.y < min.y ? min.y : p.y > max.y ? max.y : p.y,
    p.z < min.z ? min.z : p.z > max.z ? max.z : p.z,
  );
  return out.distanceToSquared(p);
}

const _bp = new Float64Array(8);
/**
 * Closest points between segment [p,q] and AABB [min,max]. Exact: the squared
 * distance is piecewise quadratic in the segment parameter with at most six
 * breakpoints (slab entry/exit per axis); minimise each piece analytically.
 * Writes oS (on segment) and oB (on box), returns squared distance.
 */
export function segmentAABB(p, q, min, max, oS, oB) {
  const px = p.x, py = p.y, pz = p.z;
  const dx = q.x - px, dy = q.y - py, dz = q.z - pz;
  let n = 0;
  _bp[n++] = 0; _bp[n++] = 1;
  const add = (t) => { if (t > 0 && t < 1) _bp[n++] = t; };
  if (Math.abs(dx) > EPS) { add((min.x - px) / dx); add((max.x - px) / dx); }
  if (Math.abs(dy) > EPS) { add((min.y - py) / dy); add((max.y - py) / dy); }
  if (Math.abs(dz) > EPS) { add((min.z - pz) / dz); add((max.z - pz) / dz); }
  // insertion sort (n <= 8)
  for (let i = 1; i < n; i++) { const v = _bp[i]; let j = i - 1; while (j >= 0 && _bp[j] > v) { _bp[j + 1] = _bp[j]; j--; } _bp[j + 1] = v; }
  let best = Infinity, bestT = 0;
  for (let i = 0; i < n - 1; i++) {
    const t0 = _bp[i], t1 = _bp[i + 1];
    if (t1 - t0 < 1e-12 && n > 2) continue;
    const tm = (t0 + t1) * 0.5;
    let A = 0, B = 0, C = 0;
    // x
    let x = px + tm * dx;
    if (x < min.x) { const c = px - min.x; A += dx * dx; B += c * dx; C += c * c; }
    else if (x > max.x) { const c = px - max.x; A += dx * dx; B += c * dx; C += c * c; }
    x = py + tm * dy;
    if (x < min.y) { const c = py - min.y; A += dy * dy; B += c * dy; C += c * c; }
    else if (x > max.y) { const c = py - max.y; A += dy * dy; B += c * dy; C += c * c; }
    x = pz + tm * dz;
    if (x < min.z) { const c = pz - min.z; A += dz * dz; B += c * dz; C += c * c; }
    else if (x > max.z) { const c = pz - max.z; A += dz * dz; B += c * dz; C += c * c; }
    let t = A > EPS ? -B / A : t0;
    if (t < t0) t = t0; else if (t > t1) t = t1;
    const f = A * t * t + 2 * B * t + C;
    if (f < best) { best = f; bestT = t; }
  }
  oS.set(px + bestT * dx, py + bestT * dy, pz + bestT * dz);
  closestPointAABB(oS, min, max, oB);
  return best < 0 ? 0 : best;
}

/** Closest point on triangle (a,b,c) to p (Ericson RTCD 5.1.5). Returns squared distance. */
export function closestPointTriangle(p, a, b, c, out) {
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
  const acx = c.x - a.x, acy = c.y - a.y, acz = c.z - a.z;
  const apx = p.x - a.x, apy = p.y - a.y, apz = p.z - a.z;
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) { out.copy(a); return out.distanceToSquared(p); }
  const bpx = p.x - b.x, bpy = p.y - b.y, bpz = p.z - b.z;
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) { out.copy(b); return out.distanceToSquared(p); }
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    out.set(a.x + v * abx, a.y + v * aby, a.z + v * abz); return out.distanceToSquared(p);
  }
  const cpx = p.x - c.x, cpy = p.y - c.y, cpz = p.z - c.z;
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) { out.copy(c); return out.distanceToSquared(p); }
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    out.set(a.x + w * acx, a.y + w * acy, a.z + w * acz); return out.distanceToSquared(p);
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && (d4 - d3) >= 0 && (d5 - d6) >= 0) {
    const w = (d4 - d3) / ((d4 - d3) + (d5 - d6));
    out.set(b.x + w * (c.x - b.x), b.y + w * (c.y - b.y), b.z + w * (c.z - b.z)); return out.distanceToSquared(p);
  }
  const denom = 1 / (va + vb + vc);
  const v = vb * denom, w = vc * denom;
  out.set(a.x + abx * v + acx * w, a.y + aby * v + acy * w, a.z + abz * v + acz * w);
  return out.distanceToSquared(p);
}

/** Closest points between segments [p1,q1] and [p2,q2] (Ericson 5.1.9). Returns squared distance. */
export function closestSegmentSegment(p1, q1, p2, q2, c1, c2) {
  const d1x = q1.x - p1.x, d1y = q1.y - p1.y, d1z = q1.z - p1.z;
  const d2x = q2.x - p2.x, d2y = q2.y - p2.y, d2z = q2.z - p2.z;
  const rx = p1.x - p2.x, ry = p1.y - p2.y, rz = p1.z - p2.z;
  const a = d1x * d1x + d1y * d1y + d1z * d1z;
  const e = d2x * d2x + d2y * d2y + d2z * d2z;
  const f = d2x * rx + d2y * ry + d2z * rz;
  let s, t;
  if (a <= EPS && e <= EPS) { s = 0; t = 0; }
  else if (a <= EPS) { s = 0; t = Math.min(1, Math.max(0, f / e)); }
  else {
    const c = d1x * rx + d1y * ry + d1z * rz;
    if (e <= EPS) { t = 0; s = Math.min(1, Math.max(0, -c / a)); }
    else {
      const b = d1x * d2x + d1y * d2y + d1z * d2z;
      const denom = a * e - b * b;
      s = denom !== 0 ? Math.min(1, Math.max(0, (b * f - c * e) / denom)) : 0;
      t = (b * s + f) / e;
      if (t < 0) { t = 0; s = Math.min(1, Math.max(0, -c / a)); }
      else if (t > 1) { t = 1; s = Math.min(1, Math.max(0, (b - c) / a)); }
    }
  }
  c1.set(p1.x + d1x * s, p1.y + d1y * s, p1.z + d1z * s);
  c2.set(p2.x + d2x * t, p2.y + d2y * t, p2.z + d2z * t);
  return c1.distanceToSquared(c2);
}

/**
 * Segment [p,q] vs triangle t ({a,b,c,n}) intersection parameter in [0,1] or -1
 * (two-sided Möller–Trumbore on the segment).
 */
export function segmentTriangleT(p, q, tri) {
  const dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z;
  return rayTriangle(p.x, p.y, p.z, dx, dy, dz, tri, 1);
}

/** Ray (o + t d) vs triangle, two-sided. Returns t in [0,tMax] or -1. */
export function rayTriangle(ox, oy, oz, dx, dy, dz, tri, tMax) {
  const a = tri.a, b = tri.b, c = tri.c;
  const e1x = b.x - a.x, e1y = b.y - a.y, e1z = b.z - a.z;
  const e2x = c.x - a.x, e2y = c.y - a.y, e2z = c.z - a.z;
  const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
  const det = e1x * px + e1y * py + e1z * pz;
  if (det > -1e-12 && det < 1e-12) return -1;
  const inv = 1 / det;
  const tx = ox - a.x, ty = oy - a.y, tz = oz - a.z;
  const u = (tx * px + ty * py + tz * pz) * inv;
  if (u < -1e-7 || u > 1 + 1e-7) return -1;
  const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
  const v = (dx * qx + dy * qy + dz * qz) * inv;
  if (v < -1e-7 || u + v > 1 + 1e-7) return -1;
  const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
  if (t < 0 || t > tMax) return -1;
  return t;
}

const _c1 = new THREE.Vector3(), _c2 = new THREE.Vector3();
/** Closest points between segment [p,q] and triangle. Returns squared distance. */
export function segmentTriangle(p, q, tri, oS, oT) {
  const t = segmentTriangleT(p, q, tri);
  if (t >= 0) { oS.lerpVectors(p, q, t); oT.copy(oS); return 0; }
  let best = closestPointTriangle(p, tri.a, tri.b, tri.c, oT); oS.copy(p);
  let d = closestPointTriangle(q, tri.a, tri.b, tri.c, _c2);
  if (d < best) { best = d; oS.copy(q); oT.copy(_c2); }
  d = closestSegmentSegment(p, q, tri.a, tri.b, _c1, _c2);
  if (d < best) { best = d; oS.copy(_c1); oT.copy(_c2); }
  d = closestSegmentSegment(p, q, tri.b, tri.c, _c1, _c2);
  if (d < best) { best = d; oS.copy(_c1); oT.copy(_c2); }
  d = closestSegmentSegment(p, q, tri.c, tri.a, _c1, _c2);
  if (d < best) { best = d; oS.copy(_c1); oT.copy(_c2); }
  return best;
}

/**
 * Slab test: ray o + t*d (d need not be unit) vs AABB. Returns entry t (>= tMin)
 * or -1. Writes the entry axis into slabOut.axis (0..2, -1 if origin inside)
 * and the sign of the face normal into slabOut.sign.
 */
export const slabOut = { axis: -1, sign: 0, tExit: 0 };
export function raySlab(ox, oy, oz, dx, dy, dz, minx, miny, minz, maxx, maxy, maxz, tMax) {
  let tmin = 0, tmax = tMax, axis = -1, sign = 0;
  // x
  if (Math.abs(dx) < 1e-12) { if (ox < minx || ox > maxx) return -1; }
  else {
    const inv = 1 / dx; let t1 = (minx - ox) * inv, t2 = (maxx - ox) * inv, s = -1;
    if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; s = 1; }
    if (t1 > tmin) { tmin = t1; axis = 0; sign = s; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return -1;
  }
  if (Math.abs(dy) < 1e-12) { if (oy < miny || oy > maxy) return -1; }
  else {
    const inv = 1 / dy; let t1 = (miny - oy) * inv, t2 = (maxy - oy) * inv, s = -1;
    if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; s = 1; }
    if (t1 > tmin) { tmin = t1; axis = 1; sign = s; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return -1;
  }
  if (Math.abs(dz) < 1e-12) { if (oz < minz || oz > maxz) return -1; }
  else {
    const inv = 1 / dz; let t1 = (minz - oz) * inv, t2 = (maxz - oz) * inv, s = -1;
    if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; s = 1; }
    if (t1 > tmin) { tmin = t1; axis = 2; sign = s; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return -1;
  }
  slabOut.axis = axis; slabOut.sign = sign; slabOut.tExit = tmax;
  return tmin;
}

/** Ray vs sphere. Returns t >= 0 (0 if origin inside) or -1. d must be unit. */
export function raySphere(o, d, c, r, tMax) {
  const mx = o.x - c.x, my = o.y - c.y, mz = o.z - c.z;
  const b = mx * d.x + my * d.y + mz * d.z;
  const cc = mx * mx + my * my + mz * mz - r * r;
  if (cc <= 0) return 0;
  if (b > 0) return -1;
  const disc = b * b - cc;
  if (disc < 0) return -1;
  const t = -b - Math.sqrt(disc);
  return t <= tMax ? t : -1;
}

const _ab = new THREE.Vector3(), _ao = new THREE.Vector3();
/** Ray vs capsule (segment a-b, radius r). d unit. Returns t >= 0 or -1. */
export function rayCapsule(o, d, a, b, r, tMax) {
  _ab.subVectors(b, a);
  const L2 = _ab.lengthSq();
  if (L2 < 1e-12) return raySphere(o, d, a, r, tMax);
  // inside test
  {
    _ao.subVectors(o, a);
    let s = _ao.dot(_ab) / L2; s = s < 0 ? 0 : s > 1 ? 1 : s;
    const qx = a.x + _ab.x * s - o.x, qy = a.y + _ab.y * s - o.y, qz = a.z + _ab.z * s - o.z;
    if (qx * qx + qy * qy + qz * qz <= r * r) return 0;
  }
  let best = -1;
  // infinite cylinder
  _ao.subVectors(o, a);
  const abd = _ab.dot(d), abao = _ab.dot(_ao);
  const dd = 1, dao = d.dot(_ao), aoao = _ao.dot(_ao);
  const A = L2 * dd - abd * abd;
  const B = L2 * dao - abao * abd;
  const C = L2 * aoao - abao * abao - r * r * L2;
  if (Math.abs(A) > 1e-12) {
    const disc = B * B - A * C;
    if (disc >= 0) {
      const t = (-B - Math.sqrt(disc)) / A;
      if (t >= 0 && t <= tMax) {
        const s = (abao + t * abd) / L2;
        if (s >= 0 && s <= 1) best = t;
      }
    }
  }
  const t1 = raySphere(o, d, a, r, tMax);
  if (t1 >= 0 && (best < 0 || t1 < best)) best = t1;
  const t2 = raySphere(o, d, b, r, tMax);
  if (t2 >= 0 && (best < 0 || t2 < best)) best = t2;
  return best;
}

/** Closest point on segment [a,b] to p; returns parameter s in [0,1], writes out. */
export function closestPointSegment(p, a, b, out) {
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
  const L2 = abx * abx + aby * aby + abz * abz;
  let s = L2 > 1e-12 ? ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / L2 : 0;
  s = s < 0 ? 0 : s > 1 ? 1 : s;
  out.set(a.x + abx * s, a.y + aby * s, a.z + abz * s);
  return s;
}
