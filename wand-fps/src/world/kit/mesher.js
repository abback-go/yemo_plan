// OWNER: world. Geometry accumulation for the procedural architecture kit.
//
//   Acc    growable indexed triangle buffer (position / normal / uv) with
//          emitters for quads, boxes, hexahedra, lathes, sweeps and template
//          stamping. Used both for templates (local space) and final buckets.
//   Part   a multi-material template: Map<materialName, Acc>. Kit functions
//          build Parts in local space; the Mesher stamps them into the world.
//   Mesher world buckets keyed by (material, region). build() turns every
//          bucket into ONE merged BufferGeometry + Mesh (draw calls = number of
//          buckets). This is the same result as BufferGeometryUtils
//          .mergeGeometries, without allocating a BufferGeometry per piece.
//
// UV policy: every vertex gets a box-projected UV in metres (1 UV = 1 m)
// computed from its WORLD position/normal at stamp time, except materials in
// KEEP_UV whose UVs are authored (stained glass panels, ivy cards, banners).
//
// Fine detail: a material key with the suffix FINE ('stone_trim~f') uses the
// same material but lands in a separate (material, region~f) bucket that does
// NOT cast shadows. Small ornament (foliage, mouldings, vault webs under a
// roof, inlays) goes there so it costs one main-pass draw instead of a draw
// in every shadow pass (the moon map covers the whole castle).
import * as THREE from 'three';

export const KEEP_UV = new Set([
  'glass_stained', 'glass_clear', 'foliage_ivy', 'fabric_banner_lantern', 'fabric_banner_thorn',
  'fabric_banner_deep', 'fabric_rug', 'fabric_velvet', 'leather_book', 'paper_parchment',
  'candle_wax', 'emissive_flame', 'emissive_arcane',
]);

export const FINE = '~f';
/** Base material name of a (possibly fine-suffixed) key. */
export const baseMat = (k) => (k.endsWith(FINE) ? k.slice(0, -FINE.length) : k);
/** Fine (non shadow-casting) variant of a material key. */
export const fine = (k) => (k.endsWith(FINE) ? k : k + FINE);

const _v = new THREE.Vector3(), _n = new THREE.Vector3();
const _nm = new THREE.Matrix3();

/** Box projection (metres). Stable orientation per dominant axis. */
function boxUV(nx, ny, nz, x, y, z, out, o) {
  const ax = nx < 0 ? -nx : nx, ay = ny < 0 ? -ny : ny, az = nz < 0 ? -nz : nz;
  if (ay >= ax && ay >= az) { out[o] = x; out[o + 1] = ny > 0 ? -z : z; }
  else if (ax >= az) { out[o] = nx > 0 ? -z : z; out[o + 1] = y; }
  else { out[o] = nz > 0 ? x : -x; out[o + 1] = y; }
}

export class Acc {
  constructor(cap = 256) {
    this.pos = new Float32Array(cap * 3);
    this.nrm = new Float32Array(cap * 3);
    this.uv = new Float32Array(cap * 2);
    this.idx = new Uint32Array(cap * 3);
    this.nv = 0; this.ni = 0;
    this.boxUV = true;      // compute box UVs when emitting (local) — overwritten at stamp
  }
  get triangles() { return this.ni / 3; }
  reserve(nv, ni) {
    if ((this.nv + nv) * 3 > this.pos.length) {
      let c = this.pos.length / 3; while (c < this.nv + nv) c *= 2;
      const p = new Float32Array(c * 3); p.set(this.pos.subarray(0, this.nv * 3)); this.pos = p;
      const n = new Float32Array(c * 3); n.set(this.nrm.subarray(0, this.nv * 3)); this.nrm = n;
      const u = new Float32Array(c * 2); u.set(this.uv.subarray(0, this.nv * 2)); this.uv = u;
    }
    if (this.ni + ni > this.idx.length) {
      let c = this.idx.length; while (c < this.ni + ni) c *= 2;
      const i = new Uint32Array(c); i.set(this.idx.subarray(0, this.ni)); this.idx = i;
    }
  }
  vert(x, y, z, nx, ny, nz, u, v) {
    if (this.nv * 3 + 3 > this.pos.length) this.reserve(64, 0);
    const i = this.nv++, o = i * 3;
    this.pos[o] = x; this.pos[o + 1] = y; this.pos[o + 2] = z;
    this.nrm[o] = nx; this.nrm[o + 1] = ny; this.nrm[o + 2] = nz;
    if (u === undefined) boxUV(nx, ny, nz, x, y, z, this.uv, i * 2);
    else { this.uv[i * 2] = u; this.uv[i * 2 + 1] = v; }
    return i;
  }
  tri(a, b, c) {
    if (this.ni + 3 > this.idx.length) this.reserve(0, 192);
    this.idx[this.ni++] = a; this.idx[this.ni++] = b; this.idx[this.ni++] = c;
  }

  /**
   * Flat quad p0..p3 (arrays [x,y,z]) in CCW order seen from the front.
   * uvs: optional [[u,v] x4]. If `toward` (point) is given, winding is
   * flipped when needed so the normal points AWAY from it.
   */
  quad(p0, p1, p2, p3, uvs, away) {
    let ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
    let vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    // add second triangle contribution (Newell-ish) for slightly non-planar quads
    const wx = p3[0] - p0[0], wy = p3[1] - p0[1], wz = p3[2] - p0[2];
    nx += vy * wz - vz * wy; ny += vz * wx - vx * wz; nz += vx * wy - vy * wx;
    let l = Math.hypot(nx, ny, nz);
    if (l < 1e-12) return;
    nx /= l; ny /= l; nz /= l;
    let flip = false;
    if (away) {
      const cx = (p0[0] + p2[0]) * 0.5 - away[0], cy = (p0[1] + p2[1]) * 0.5 - away[1], cz = (p0[2] + p2[2]) * 0.5 - away[2];
      if (cx * nx + cy * ny + cz * nz < 0) { flip = true; nx = -nx; ny = -ny; nz = -nz; }
    }
    const a = uvs ? this.vert(p0[0], p0[1], p0[2], nx, ny, nz, uvs[0][0], uvs[0][1]) : this.vert(p0[0], p0[1], p0[2], nx, ny, nz);
    const b = uvs ? this.vert(p1[0], p1[1], p1[2], nx, ny, nz, uvs[1][0], uvs[1][1]) : this.vert(p1[0], p1[1], p1[2], nx, ny, nz);
    const c = uvs ? this.vert(p2[0], p2[1], p2[2], nx, ny, nz, uvs[2][0], uvs[2][1]) : this.vert(p2[0], p2[1], p2[2], nx, ny, nz);
    const d = uvs ? this.vert(p3[0], p3[1], p3[2], nx, ny, nz, uvs[3][0], uvs[3][1]) : this.vert(p3[0], p3[1], p3[2], nx, ny, nz);
    if (flip) { this.tri(a, c, b); this.tri(a, d, c); } else { this.tri(a, b, c); this.tri(a, c, d); }
  }

  /** Flat triangle, optional `away` point for orientation. */
  triFlat(p0, p1, p2, away) {
    let ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
    let vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz); if (l < 1e-12) return;
    nx /= l; ny /= l; nz /= l;
    let flip = false;
    if (away) {
      const cx = (p0[0] + p1[0] + p2[0]) / 3 - away[0], cy = (p0[1] + p1[1] + p2[1]) / 3 - away[1], cz = (p0[2] + p1[2] + p2[2]) / 3 - away[2];
      if (cx * nx + cy * ny + cz * nz < 0) { flip = true; nx = -nx; ny = -ny; nz = -nz; }
    }
    const a = this.vert(p0[0], p0[1], p0[2], nx, ny, nz), b = this.vert(p1[0], p1[1], p1[2], nx, ny, nz), c = this.vert(p2[0], p2[1], p2[2], nx, ny, nz);
    if (flip) this.tri(a, c, b); else this.tri(a, b, c);
  }

  /** Convex planar polygon (fan), normal away from `away` if given. */
  poly(pts, away) {
    for (let i = 1; i + 1 < pts.length; i++) this.triFlat(pts[0], pts[i], pts[i + 1], away || null);
  }

  /**
   * Hexahedron from 8 corners: c[0..3] bottom ring, c[4..7] top ring (same
   * order). Faces oriented outward from the centroid. mask skips faces:
   * bit0 bottom, bit1 top, bit2..5 sides (0-1, 1-2, 2-3, 3-0).
   */
  hexa(c, mask = 0) {
    const cx = (c[0][0] + c[1][0] + c[2][0] + c[3][0] + c[4][0] + c[5][0] + c[6][0] + c[7][0]) / 8;
    const cy = (c[0][1] + c[1][1] + c[2][1] + c[3][1] + c[4][1] + c[5][1] + c[6][1] + c[7][1]) / 8;
    const cz = (c[0][2] + c[1][2] + c[2][2] + c[3][2] + c[4][2] + c[5][2] + c[6][2] + c[7][2]) / 8;
    const C = [cx, cy, cz];
    if (!(mask & 1)) this.quad(c[0], c[3], c[2], c[1], null, C);
    if (!(mask & 2)) this.quad(c[4], c[5], c[6], c[7], null, C);
    for (let i = 0; i < 4; i++) {
      if (mask & (4 << i)) continue;
      const j = (i + 1) & 3;
      this.quad(c[i], c[j], c[j + 4], c[i + 4], null, C);
    }
  }

  /** Axis-aligned box. mask as hexa(). */
  box(x0, y0, z0, x1, y1, z1, mask = 0) {
    if (x1 < x0) [x0, x1] = [x1, x0];
    if (y1 < y0) [y0, y1] = [y1, y0];
    if (z1 < z0) [z0, z1] = [z1, z0];
    this.hexa([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], mask);
  }

  /** Box centred at (cx,cy,cz), size (sx,sy,sz), rotated by ry about Y. */
  obox(cx, cy, cz, sx, sy, sz, ry = 0, mask = 0) {
    const c = Math.cos(ry), s = Math.sin(ry), hx = sx / 2, hz = sz / 2;
    const P = (x, y, z) => [cx + x * c + z * s, cy + y, cz - x * s + z * c];
    const y0 = -sy / 2, y1 = sy / 2;
    this.hexa([P(-hx, y0, -hz), P(hx, y0, -hz), P(hx, y0, hz), P(-hx, y0, hz), P(-hx, y1, -hz), P(hx, y1, -hz), P(hx, y1, hz), P(-hx, y1, hz)], mask);
  }

  /**
   * Lathe around +Y. profile: [[r, y], ...] bottom→top. segs around.
   * flat: facetted around (true for low segment counts); phase in radians.
   * Normals per profile edge (crisp mouldings).
   */
  lathe(profile, segs, { flat = segs <= 8, phase = 0, cx = 0, cy = 0, cz = 0, a0 = 0, a1 = Math.PI * 2, sx = 1, sz = 1 } = {}) {
    for (let e = 0; e + 1 < profile.length; e++) {
      const [r0, y0] = profile[e], [r1, y1] = profile[e + 1];
      let er = r1 - r0, ey = y1 - y0;
      const el = Math.hypot(er, ey); if (el < 1e-9) continue;
      // outward 2D normal for upward-going profile
      const nr = ey / el, ny = -er / el;
      if (r0 < 1e-6 && r1 < 1e-6) continue;
      const base = this.nv;
      this.reserve((flat ? segs * 4 : (segs + 1) * 2), segs * 6);
      if (flat) {
        for (let s = 0; s < segs; s++) {
          const ta = a0 + phase + (s / segs) * (a1 - a0), tb = a0 + phase + ((s + 1) / segs) * (a1 - a0), tm = (ta + tb) * 0.5;
          const ca = Math.cos(ta), sa = Math.sin(ta), cb = Math.cos(tb), sb = Math.sin(tb);
          const nx = Math.cos(tm) * nr * sz, nz = Math.sin(tm) * nr * sx;
          const nl = Math.hypot(nx, ny, nz) || 1;
          const N = [nx / nl, ny / nl, nz / nl];
          const p00 = [cx + ca * r0 * sx, cy + y0, cz + sa * r0 * sz], p01 = [cx + cb * r0 * sx, cy + y0, cz + sb * r0 * sz];
          const p10 = [cx + ca * r1 * sx, cy + y1, cz + sa * r1 * sz], p11 = [cx + cb * r1 * sx, cy + y1, cz + sb * r1 * sz];
          const a = this.vert(...p00, ...N), b = this.vert(...p01, ...N), c = this.vert(...p11, ...N), d = this.vert(...p10, ...N);
          // orientation: outward normal; (a,b,c) winding with angle increasing => check sign
          this._orientQuad(a, b, c, d, N);
        }
      } else {
        for (let s = 0; s <= segs; s++) {
          const t = a0 + phase + (s / segs) * (a1 - a0);
          const ct = Math.cos(t), st = Math.sin(t);
          let nx = ct * nr * sz, nz = st * nr * sx; const nl = Math.hypot(nx, ny, nz) || 1;
          this.vert(cx + ct * r0 * sx, cy + y0, cz + st * r0 * sz, nx / nl, ny / nl, nz / nl);
          this.vert(cx + ct * r1 * sx, cy + y1, cz + st * r1 * sz, nx / nl, ny / nl, nz / nl);
        }
        for (let s = 0; s < segs; s++) {
          const a = base + s * 2, b = base + (s + 1) * 2, c = b + 1, d = a + 1;
          const t = a0 + phase + ((s + 0.5) / segs) * (a1 - a0);
          this._orientQuad(a, b, c, d, [Math.cos(t) * nr, ny, Math.sin(t) * nr]);
        }
      }
    }
  }

  /** Emit quad (a,b,c,d) choosing winding so the geometric normal matches N. */
  _orientQuad(a, b, c, d, N) {
    const P = this.pos;
    const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
    const ux = P[b * 3] - ax, uy = P[b * 3 + 1] - ay, uz = P[b * 3 + 2] - az;
    let vx = P[c * 3] - ax, vy = P[c * 3 + 1] - ay, vz = P[c * 3 + 2] - az;
    if (Math.abs(vx) + Math.abs(vy) + Math.abs(vz) < 1e-9) { vx = P[d * 3] - ax; vy = P[d * 3 + 1] - ay; vz = P[d * 3 + 2] - az; }
    const gx = uy * vz - uz * vy, gy = uz * vx - ux * vz, gz = ux * vy - uy * vx;
    if (gx * N[0] + gy * N[1] + gz * N[2] >= 0) { this.tri(a, b, c); this.tri(a, c, d); }
    else { this.tri(a, c, b); this.tri(a, d, c); }
  }

  /** Disc cap (polygon) at height y, radius r, facing up (dir=1) or down (-1). */
  disc(r, y, segs, dir = 1, { cx = 0, cz = 0, phase = 0 } = {}) {
    const c = this.vert(cx, y, cz, 0, dir, 0);
    const ring = [];
    for (let s = 0; s <= segs; s++) {
      const t = phase + (s / segs) * Math.PI * 2;
      ring.push(this.vert(cx + Math.cos(t) * r, y, cz + Math.sin(t) * r, 0, dir, 0));
    }
    for (let s = 0; s < segs; s++) { if (dir > 0) this.tri(c, ring[s + 1], ring[s]); else this.tri(c, ring[s], ring[s + 1]); }
  }

  /**
   * Sweep a 2D profile along a 3D polyline. profile [[a,b],...] where a is
   * along N (= B x T, flipped so it points toward `nRef` side if given) and
   * b along the fixed binormal B (unit [x,y,z]). closed: profile loop.
   * Normals per profile edge (crisp), smooth along the path.
   */
  sweep(profile, path, B, { closed = true, nDown = false, capStart = false, capEnd = false } = {}) {
    const n = path.length; if (n < 2) return;
    const T = [], N = [];
    for (let i = 0; i < n; i++) {
      const p0 = path[Math.max(0, i - 1)], p1 = path[Math.min(n - 1, i + 1)];
      let tx = p1[0] - p0[0], ty = p1[1] - p0[1], tz = p1[2] - p0[2];
      const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      // N = B x T
      let nx = B[1] * tz - B[2] * ty, ny = B[2] * tx - B[0] * tz, nz = B[0] * ty - B[1] * tx;
      const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
      if (nDown && ny > 0) { nx = -nx; ny = -ny; nz = -nz; }
      T.push([tx, ty, tz]); N.push([nx, ny, nz]);
    }
    if (nDown) {
      // keep N continuous (avoid flips where the path is horizontal)
      for (let i = 1; i < n; i++) if (N[i][0] * N[i - 1][0] + N[i][1] * N[i - 1][1] + N[i][2] * N[i - 1][2] < 0) N[i] = N[i].map((v) => -v);
    }
    const m = profile.length, edges = closed ? m : m - 1;
    // profile signed area → outward normal sign
    let area = 0; for (let j = 0; j < m; j++) { const a = profile[j], b = profile[(j + 1) % m]; area += a[0] * b[1] - b[0] * a[1]; }
    const sgn = area >= 0 ? 1 : -1;
    for (let e = 0; e < edges; e++) {
      const q0 = profile[e], q1 = profile[(e + 1) % m];
      let da = q1[0] - q0[0], db = q1[1] - q0[1]; const dl = Math.hypot(da, db) || 1;
      // outward normal in (a,b) plane for CCW profile: (db, -da)
      const na = sgn * db / dl, nb = -sgn * da / dl;
      const base = this.nv;
      for (let i = 0; i < n; i++) {
        const P = path[i], Ni = N[i];
        const nx = Ni[0] * na + B[0] * nb, ny = Ni[1] * na + B[1] * nb, nz = Ni[2] * na + B[2] * nb;
        this.vert(P[0] + Ni[0] * q0[0] + B[0] * q0[1], P[1] + Ni[1] * q0[0] + B[1] * q0[1], P[2] + Ni[2] * q0[0] + B[2] * q0[1], nx, ny, nz);
        this.vert(P[0] + Ni[0] * q1[0] + B[0] * q1[1], P[1] + Ni[1] * q1[0] + B[1] * q1[1], P[2] + Ni[2] * q1[0] + B[2] * q1[1], nx, ny, nz);
      }
      for (let i = 0; i + 1 < n; i++) {
        const a = base + i * 2, b = a + 1, c = base + (i + 1) * 2 + 1, d = base + (i + 1) * 2;
        const Ni = N[i];
        this._orientQuad(a, b, c, d, [Ni[0] * na + B[0] * nb, Ni[1] * na + B[1] * nb, Ni[2] * na + B[2] * nb]);
      }
    }
    const cap = (i, s) => {
      const P = path[i], Ni = N[i], Ti = T[i];
      const pts = profile.map((q) => [P[0] + Ni[0] * q[0] + B[0] * q[1], P[1] + Ni[1] * q[0] + B[1] * q[1], P[2] + Ni[2] * q[0] + B[2] * q[1]]);
      const away = [P[0] - Ti[0] * s, P[1] - Ti[1] * s, P[2] - Ti[2] * s];
      this.poly(pts, away);
    };
    if (capStart) cap(0, -1);
    if (capEnd) cap(n - 1, 1);
  }

  /** Append geometry (BufferGeometry or Acc) transformed by matrix (Matrix4|null). */
  stamp(src, matrix, keepUV = false) {
    const isAcc = src instanceof Acc;
    const P = isAcc ? src.pos : src.getAttribute('position').array;
    const N = isAcc ? src.nrm : (src.getAttribute('normal') && src.getAttribute('normal').array);
    const U = isAcc ? src.uv : (src.getAttribute('uv') && src.getAttribute('uv').array);
    const nv = isAcc ? src.nv : src.getAttribute('position').count;
    const I = isAcc ? src.idx : (src.index && src.index.array);
    const ni = isAcc ? src.ni : (I ? I.length : nv);
    this.reserve(nv, ni);
    const base = this.nv;
    const e = matrix ? matrix.elements : null;
    let flip = false;
    if (e) { _nm.getNormalMatrix(matrix); flip = matrix.determinant() < 0; }
    const ne = _nm.elements;
    const pos = this.pos, nrm = this.nrm, uv = this.uv;
    for (let i = 0; i < nv; i++) {
      let x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
      let nx = N ? N[i * 3] : 0, ny = N ? N[i * 3 + 1] : 1, nz = N ? N[i * 3 + 2] : 0;
      if (e) {
        const X = e[0] * x + e[4] * y + e[8] * z + e[12], Y = e[1] * x + e[5] * y + e[9] * z + e[13], Z = e[2] * x + e[6] * y + e[10] * z + e[14];
        x = X; y = Y; z = Z;
        const NX = ne[0] * nx + ne[3] * ny + ne[6] * nz, NY = ne[1] * nx + ne[4] * ny + ne[7] * nz, NZ = ne[2] * nx + ne[5] * ny + ne[8] * nz;
        const l = Math.hypot(NX, NY, NZ) || 1; nx = NX / l; ny = NY / l; nz = NZ / l;
      }
      const o = (base + i) * 3;
      pos[o] = x; pos[o + 1] = y; pos[o + 2] = z;
      nrm[o] = nx; nrm[o + 1] = ny; nrm[o + 2] = nz;
      if (keepUV && U) { uv[(base + i) * 2] = U[i * 2]; uv[(base + i) * 2 + 1] = U[i * 2 + 1]; }
      else boxUV(nx, ny, nz, x, y, z, uv, (base + i) * 2);
    }
    this.nv += nv;
    const idx = this.idx;
    let o = this.ni;
    if (I) {
      for (let k = 0; k < ni; k += 3) {
        const a = I[k] + base, b = I[k + 1] + base, c = I[k + 2] + base;
        if (flip) { idx[o++] = a; idx[o++] = c; idx[o++] = b; } else { idx[o++] = a; idx[o++] = b; idx[o++] = c; }
      }
    } else {
      for (let k = 0; k < ni; k += 3) {
        const a = k + base, b = k + 1 + base, c = k + 2 + base;
        if (flip) { idx[o++] = a; idx[o++] = c; idx[o++] = b; } else { idx[o++] = a; idx[o++] = b; idx[o++] = c; }
      }
    }
    this.ni = o;
  }

  toGeometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos.slice(0, this.nv * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nrm.slice(0, this.nv * 3), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv.slice(0, this.nv * 2), 2));
    const big = this.nv > 65535;
    g.setIndex(new THREE.BufferAttribute(big ? this.idx.slice(0, this.ni) : Uint16Array.from(this.idx.subarray(0, this.ni)), 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

/** Multi-material local-space template. */
export class Part {
  constructor() { this.m = new Map(); }
  acc(mat) { let a = this.m.get(mat); if (!a) { a = new Acc(512); this.m.set(mat, a); } return a; }
  /** Merge another part into this one with a local matrix. */
  add(part, matrix = null) {
    for (const [mat, a] of part.m) this.acc(mat).stamp(a, matrix, KEEP_UV.has(baseMat(mat)));
    return this;
  }
  get triangles() { let t = 0; for (const a of this.m.values()) t += a.triangles; return t; }
}

const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler();
/** Matrix: translate (x,y,z), rotate ry about Y (then rx about X), scale. */
export function M(x = 0, y = 0, z = 0, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) {
  _e.set(rx, ry, rz, 'YXZ');
  _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
}

/**
 * World buckets: (material, region) → Acc. place() stamps parts; build()
 * produces merged meshes. shadow flags per material (glass etc. never cast).
 */
export class Mesher {
  constructor() { this.buckets = new Map(); this.region = 'main'; }
  setRegion(r) { this.region = r; }
  acc(mat, region = this.region) {
    const isFine = mat.endsWith(FINE);
    const m0 = baseMat(mat), r = isFine ? region + FINE : region;
    const k = m0 + '|' + r;
    let b = this.buckets.get(k);
    if (!b) { b = { mat: m0, region: r, fine: isFine, acc: new Acc(4096) }; this.buckets.set(k, b); }
    return b.acc;
  }
  place(part, matrix = null) {
    for (const [mat, a] of part.m) if (a.ni) this.acc(mat).stamp(a, matrix, KEEP_UV.has(baseMat(mat)));
  }
  get triangles() { let t = 0; for (const b of this.buckets.values()) t += b.acc.triangles; return t; }
  build(materials, parent, { noCast = new Set(), noReceive = new Set() } = {}) {
    const meshes = [];
    const keys = [...this.buckets.keys()].sort();
    for (const k of keys) {
      const b = this.buckets.get(k);
      if (!b.acc.ni) continue;
      const g = b.acc.toGeometry();
      const mesh = new THREE.Mesh(g, materials.get(b.mat));
      mesh.name = 'world:' + k;
      mesh.castShadow = !noCast.has(b.mat) && !b.fine;
      mesh.receiveShadow = !noReceive.has(b.mat);
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      mesh.userData.region = b.region;
      parent.add(mesh);
      meshes.push(mesh);
      b.acc = null;
    }
    this.buckets.clear();
    return meshes;
  }
}
