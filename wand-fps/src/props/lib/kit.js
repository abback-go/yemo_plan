// OWNER: props. Geometry kit for procedural props.
//
//   Acc   growable indexed triangle buffer (position / normal / uv).
//   Kit   multi-material builder with a transform stack. Prop builders emit
//         primitives (boxes, chamfered boxes, lathes, tubes, tori, ellipsoids,
//         parametric surfaces, extruded outlines) in LOCAL prop space plus
//         gameplay/FX side data (colliders, flames, fx quads, book instances,
//         dynamic parts). finish() returns a Part that the placer stamps into
//         world-space batches (one merged mesh per (cell, material)).
//
// Winding: every primitive emits CCW triangles seen from the outside; a
// mirroring transform (negative determinant) flips winding automatically.
// UVs: metres by default (triplanar materials ignore them); UV-mapped
// materials (candle_wax, parchment, leather, velvet, rug, banners) get the
// conventions from src/materials/NOTES.md via per-primitive options.
import * as THREE from 'three';

export const TAU = Math.PI * 2;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();

export class Acc {
  constructor(cap = 256) {
    this.pos = new Float32Array(cap * 3);
    this.nrm = new Float32Array(cap * 3);
    this.uv = new Float32Array(cap * 2);
    this.idx = new Uint32Array(cap * 6);
    this.nv = 0; this.ni = 0;
  }
  get tris() { return this.ni / 3; }
  reserve(nv, ni) {
    const needV = this.nv + nv;
    if (needV * 3 > this.pos.length) {
      let c = this.pos.length / 3; while (c < needV) c *= 2;
      const p = new Float32Array(c * 3); p.set(this.pos.subarray(0, this.nv * 3)); this.pos = p;
      const n = new Float32Array(c * 3); n.set(this.nrm.subarray(0, this.nv * 3)); this.nrm = n;
      const u = new Float32Array(c * 2); u.set(this.uv.subarray(0, this.nv * 2)); this.uv = u;
    }
    const needI = this.ni + ni;
    if (needI > this.idx.length) {
      let c = this.idx.length; while (c < needI) c *= 2;
      const i = new Uint32Array(c); i.set(this.idx.subarray(0, this.ni)); this.idx = i;
    }
  }
  /** Append src transformed by matrix m (THREE.Matrix4). */
  append(src, m) {
    if (!src.nv) return;
    this.reserve(src.nv, src.ni);
    const e = m.elements, base = this.nv;
    const flip = m.determinant() < 0;
    // normal matrix (inverse transpose of upper 3x3)
    const n3 = _n3.getNormalMatrix(m).elements;
    const P = src.pos, N = src.nrm, U = src.uv, dp = this.pos, dn = this.nrm, du = this.uv;
    for (let i = 0; i < src.nv; i++) {
      const o = i * 3, d = (base + i) * 3;
      const x = P[o], y = P[o + 1], z = P[o + 2];
      dp[d] = e[0] * x + e[4] * y + e[8] * z + e[12];
      dp[d + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      dp[d + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      const nx = N[o], ny = N[o + 1], nz = N[o + 2];
      let a = n3[0] * nx + n3[3] * ny + n3[6] * nz, b = n3[1] * nx + n3[4] * ny + n3[7] * nz, c = n3[2] * nx + n3[5] * ny + n3[8] * nz;
      const l = Math.hypot(a, b, c) || 1;
      dn[d] = a / l; dn[d + 1] = b / l; dn[d + 2] = c / l;
      du[(base + i) * 2] = U[i * 2]; du[(base + i) * 2 + 1] = U[i * 2 + 1];
    }
    const I = src.idx, di = this.idx;
    let k = this.ni;
    if (flip) for (let i = 0; i < src.ni; i += 3) { di[k++] = I[i] + base; di[k++] = I[i + 2] + base; di[k++] = I[i + 1] + base; }
    else for (let i = 0; i < src.ni; i++) di[k++] = I[i] + base;
    this.ni = k;
    this.nv += src.nv;
  }
  /** Bake into a BufferGeometry (trimmed copies). */
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos.slice(0, this.nv * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nrm.slice(0, this.nv * 3), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv.slice(0, this.nv * 2), 2));
    const idx = this.nv < 65536 ? new Uint16Array(this.idx.subarray(0, this.ni)) : this.idx.slice(0, this.ni);
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}
const _n3 = new THREE.Matrix3();

/** Kit: multi-material builder with a transform stack (local prop space). */
export class Kit {
  constructor() {
    this.accs = new Map();
    this.m = new THREE.Matrix4();
    this.n3 = new THREE.Matrix3();
    this.flip = false;
    this.stack = [];
    this.colliders = [];   // { center:[], half:[], quat:[x,y,z,w], surface, cover }
    this.flames = [];      // { p:[x,y,z], w, h, kind, phase, gain }
    this.fx = [];          // { m: Matrix4 (unit quad, base at origin), kind, gain, tint:[r,g,b], seed }
    this.books = [];       // { m: Matrix4 (unit book), tint: Color index or [r,g,b] }
    this.tinted = [];      // { key, m: Matrix4, color:[r,g,b] } extra instanced UV parts
    this.dyn = [];         // (root, api) => updater | null
    this.meta = {};
    this.nc = false;       // detail mode: geometry goes to '<mat>~' batches that never cast shadows
  }
  /** Build fine detail (mouldings, nails, finials...) that is drawn but kept out of shadow passes. */
  detail(fn) { const prev = this.nc; this.nc = true; try { fn(); } finally { this.nc = prev; } return this; }
  acc(mat) {
    if (this.nc) mat += '~';
    let a = this.accs.get(mat);
    if (!a) { a = new Acc(256); this.accs.set(mat, a); }
    return a;
  }
  _upd() { this.n3.getNormalMatrix(this.m); this.flip = this.m.determinant() < 0; }
  push(m4) { this.stack.push(this.m.clone()); this.m.multiply(m4); this._upd(); return this; }
  /** push translate · rotY · rotX · rotZ · uniform/vec scale */
  pushT(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, s = 1) {
    _e.set(rx, ry, rz, 'YXZ');
    _q.setFromEuler(_e);
    if (Array.isArray(s)) _s.set(s[0], s[1], s[2]); else _s.set(s, s, s);
    _m.compose(_p.set(x, y, z), _q, _s);
    return this.push(_m);
  }
  pop() { this.m.copy(this.stack.pop()); this._upd(); return this; }
  at(x, y, z, ry, fn, rx = 0, rz = 0, s = 1) { this.pushT(x, y, z, ry, rx, rz, s); fn(); this.pop(); return this; }

  /** current matrix applied to a local point -> [x,y,z] */
  P(x, y, z) {
    const e = this.m.elements;
    return [e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]];
  }
  /** emit a vertex (local coords through the current matrix) */
  V(a, x, y, z, nx, ny, nz, u, v) {
    const e = this.m.elements, n = this.n3.elements;
    const i = a.nv++, o = i * 3;
    a.pos[o] = e[0] * x + e[4] * y + e[8] * z + e[12];
    a.pos[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
    a.pos[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    let p = n[0] * nx + n[3] * ny + n[6] * nz, q = n[1] * nx + n[4] * ny + n[7] * nz, r = n[2] * nx + n[5] * ny + n[8] * nz;
    const l = Math.hypot(p, q, r) || 1;
    a.nrm[o] = p / l; a.nrm[o + 1] = q / l; a.nrm[o + 2] = r / l;
    a.uv[i * 2] = u; a.uv[i * 2 + 1] = v;
    return i;
  }
  T(a, i0, i1, i2) {
    const d = a.idx;
    if (this.flip) { d[a.ni++] = i0; d[a.ni++] = i2; d[a.ni++] = i1; } else { d[a.ni++] = i0; d[a.ni++] = i1; d[a.ni++] = i2; }
  }

  // ------------------------------------------------------------ primitives
  /** Quad from origin o with edge vectors U, V (CCW, normal = U×V). uv: [u0,v0,u1,v1] or 'm' (metres) */
  face(mat, ox, oy, oz, ux, uy, uz, vx, vy, vz, uv = null, uvS = 1) {
    const a = this.acc(mat); a.reserve(4, 6);
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz); if (l < 1e-14) return;
    nx /= l; ny /= l; nz /= l;
    let u0 = 0, v0 = 0, u1, v1;
    if (uv) { [u0, v0, u1, v1] = uv; } else { u1 = Math.hypot(ux, uy, uz) * uvS; v1 = Math.hypot(vx, vy, vz) * uvS; }
    const i0 = this.V(a, ox, oy, oz, nx, ny, nz, u0, v0);
    const i1 = this.V(a, ox + ux, oy + uy, oz + uz, nx, ny, nz, u1, v0);
    this.V(a, ox + ux + vx, oy + uy + vy, oz + uz + vz, nx, ny, nz, u1, v1);
    this.V(a, ox + vx, oy + vy, oz + vz, nx, ny, nz, u0, v1);
    this.T(a, i0, i1, i0 + 2); this.T(a, i0, i0 + 2, i0 + 3);
  }
  /** Free quad p0..p3 (CCW seen from the front), optional uvs [[u,v]x4] */
  quad(mat, p0, p1, p2, p3, uvs = null, nrm = null) {
    const a = this.acc(mat); a.reserve(4, 6);
    let n = nrm;
    if (!n) {
      const ux = p2[0] - p0[0], uy = p2[1] - p0[1], uz = p2[2] - p0[2];
      const vx = p3[0] - p1[0], vy = p3[1] - p1[1], vz = p3[2] - p1[2];
      n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    }
    const U = uvs || [[0, 0], [1, 0], [1, 1], [0, 1]];
    const i0 = this.V(a, p0[0], p0[1], p0[2], n[0], n[1], n[2], U[0][0], U[0][1]);
    this.V(a, p1[0], p1[1], p1[2], n[0], n[1], n[2], U[1][0], U[1][1]);
    this.V(a, p2[0], p2[1], p2[2], n[0], n[1], n[2], U[2][0], U[2][1]);
    this.V(a, p3[0], p3[1], p3[2], n[0], n[1], n[2], U[3][0], U[3][1]);
    this.T(a, i0, i0 + 1, i0 + 2); this.T(a, i0, i0 + 2, i0 + 3);
  }
  /** Convex planar polygon with a desired outward normal (winding auto-oriented). */
  poly(mat, pts, n) {
    const a = this.acc(mat); a.reserve(pts.length, (pts.length - 2) * 3);
    // orientation check
    const p0 = pts[0], p1 = pts[1], p2 = pts[2];
    const cx = (p1[1] - p0[1]) * (p2[2] - p0[2]) - (p1[2] - p0[2]) * (p2[1] - p0[1]);
    const cy = (p1[2] - p0[2]) * (p2[0] - p0[0]) - (p1[0] - p0[0]) * (p2[2] - p0[2]);
    const cz = (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0]);
    const rev = cx * n[0] + cy * n[1] + cz * n[2] < 0;
    const b = a.nv;
    for (const p of pts) this.V(a, p[0], p[1], p[2], n[0], n[1], n[2], p[0] + p[2], p[1]);
    for (let i = 1; i + 1 < pts.length; i++) {
      if (rev) this.T(a, b, b + i + 1, b + i); else this.T(a, b, b + i, b + i + 1);
    }
  }

  /** Axis-aligned box. o: { skip:'nx py ...', uvS, unit:true, uvFn(face,u0,v0,u1,v1) } */
  box(mat, x0, y0, z0, x1, y1, z1, o = {}) {
    if (x0 > x1) [x0, x1] = [x1, x0];
    if (y0 > y1) [y0, y1] = [y1, y0];
    if (z0 > z1) [z0, z1] = [z1, z0];
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, sk = o.skip || '', S = o.uvS ?? 1;
    const uv = (f, a, b) => (o.uvFn ? o.uvFn(f, a, b) : o.unit ? [0, 0, 1, 1] : null);
    if (!sk.includes('px')) this.face(mat, x1, y0, z1, 0, 0, -dz, 0, dy, 0, uv('px', dz, dy), S);
    if (!sk.includes('nx')) this.face(mat, x0, y0, z0, 0, 0, dz, 0, dy, 0, uv('nx', dz, dy), S);
    if (!sk.includes('py')) this.face(mat, x0, y1, z1, dx, 0, 0, 0, 0, -dz, uv('py', dx, dz), S);
    if (!sk.includes('ny')) this.face(mat, x0, y0, z0, dx, 0, 0, 0, 0, dz, uv('ny', dx, dz), S);
    if (!sk.includes('pz')) this.face(mat, x0, y0, z1, dx, 0, 0, 0, dy, 0, uv('pz', dx, dy), S);
    if (!sk.includes('nz')) this.face(mat, x1, y0, z0, -dx, 0, 0, 0, dy, 0, uv('nz', dx, dy), S);
  }
  /** centred box */
  cbox(mat, cx, cy, cz, sx, sy, sz, o) { this.box(mat, cx - sx / 2, cy - sy / 2, cz - sz / 2, cx + sx / 2, cy + sy / 2, cz + sz / 2, o); }

  /** Chamfered box (bevel b on all edges): crisp highlights on furniture edges. */
  bbox(mat, x0, y0, z0, x1, y1, z1, b = 0.01, skip = '') {
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
    const h = [Math.abs(x1 - x0) / 2, Math.abs(y1 - y0) / 2, Math.abs(z1 - z0) / 2];
    b = Math.min(b, h[0] * 0.9, h[1] * 0.9, h[2] * 0.9);
    const c = [cx, cy, cz];
    const pt = (a0, s0, v0, a1, s1, v1, a2, s2, v2) => { const p = [0, 0, 0]; p[a0] = c[a0] + s0 * v0; p[a1] = c[a1] + s1 * v1; p[a2] = c[a2] + s2 * v2; return p; };
    const names = [['nx', 'px'], ['ny', 'py'], ['nz', 'pz']];
    // faces
    for (let a = 0; a < 3; a++) for (const s of [-1, 1]) {
      if (skip.includes(names[a][s > 0 ? 1 : 0])) continue;
      const a1 = (a + 1) % 3, a2 = (a + 2) % 3, n = [0, 0, 0]; n[a] = s;
      this.poly(mat, [pt(a, s, h[a], a1, -1, h[a1] - b, a2, -1, h[a2] - b), pt(a, s, h[a], a1, 1, h[a1] - b, a2, -1, h[a2] - b),
        pt(a, s, h[a], a1, 1, h[a1] - b, a2, 1, h[a2] - b), pt(a, s, h[a], a1, -1, h[a1] - b, a2, 1, h[a2] - b)], n);
    }
    // edges
    for (let a = 0; a < 3; a++) {
      const a1 = (a + 1) % 3, a2 = (a + 2) % 3;
      for (const s1 of [-1, 1]) for (const s2 of [-1, 1]) {
        const n = [0, 0, 0]; n[a1] = s1 * 0.7071; n[a2] = s2 * 0.7071;
        this.poly(mat, [pt(a1, s1, h[a1], a2, s2, h[a2] - b, a, -1, h[a] - b), pt(a1, s1, h[a1], a2, s2, h[a2] - b, a, 1, h[a] - b),
          pt(a1, s1, h[a1] - b, a2, s2, h[a2], a, 1, h[a] - b), pt(a1, s1, h[a1] - b, a2, s2, h[a2], a, -1, h[a] - b)], n);
      }
    }
    // corners
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      const s = [sx, sy, sz];
      const p0 = [cx + sx * h[0], cy + sy * (h[1] - b), cz + sz * (h[2] - b)];
      const p1 = [cx + sx * (h[0] - b), cy + sy * h[1], cz + sz * (h[2] - b)];
      const p2 = [cx + sx * (h[0] - b), cy + sy * (h[1] - b), cz + sz * h[2]];
      this.poly(mat, [p0, p1, p2], [s[0] * 0.577, s[1] * 0.577, s[2] * 0.577]);
    }
  }
  cbbox(mat, cx, cy, cz, sx, sy, sz, b = 0.01, skip = '') { this.bbox(mat, cx - sx / 2, cy - sy / 2, cz - sz / 2, cx + sx / 2, cy + sy / 2, cz + sz / 2, b, skip); }

  /**
   * Lathe around local +Y. prof: [[r, y], ...] bottom->top for outward faces.
   * o: { seg, a0, a1, crease(deg), facets(bool: flat around), uRep, vScale|vNorm, cx, cz, phase }
   */
  lathe(mat, prof, o = {}) {
    const seg = Math.max(3, o.seg || 16), a0 = (o.a0 ?? 0) + (o.phase || 0), a1 = (o.a1 ?? TAU) + (o.phase || 0);
    const cx = o.cx || 0, cz = o.cz || 0, crease = Math.cos(((o.crease ?? 40) * Math.PI) / 180);
    const uRep = o.uRep ?? 1, n = prof.length;
    if (n < 2) return;
    // segment normals in profile plane (nr, ny)
    const sn = [], len = [0];
    for (let j = 0; j < n - 1; j++) {
      const dr = prof[j + 1][0] - prof[j][0], dy = prof[j + 1][1] - prof[j][1];
      const l = Math.hypot(dr, dy) || 1e-9;
      sn.push([dy / l, -dr / l]);
      len.push(len[j] + l);
    }
    const total = len[n - 1] || 1;
    const vOf = (j) => (o.vNorm ? len[j] / total : len[j] * (o.vScale ?? 1));
    const a = this.acc(mat);
    const facets = !!o.facets;
    for (let j = 0; j < n - 1; j++) {
      // normals at both ends of this profile segment (smooth when the joint angle is small)
      const end = (k, side) => {
        const nb = side < 0 ? j - 1 : j + 1;
        if (nb < 0 || nb >= n - 1) return sn[j];
        const d = sn[j][0] * sn[nb][0] + sn[j][1] * sn[nb][1];
        if (d < crease) return sn[j];
        const x = sn[j][0] + sn[nb][0], y = sn[j][1] + sn[nb][1], l = Math.hypot(x, y) || 1;
        return [x / l, y / l];
      };
      const nA = end(j, -1), nB = end(j + 1, 1);
      const rA = prof[j][0], yA = prof[j][1], rB = prof[j + 1][0], yB = prof[j + 1][1];
      const vA = vOf(j), vB = vOf(j + 1);
      if (!facets) {
        a.reserve((seg + 1) * 2, seg * 6);
        const base = a.nv;
        for (let i = 0; i <= seg; i++) {
          const t = a0 + ((a1 - a0) * i) / seg, s = Math.sin(t), c = Math.cos(t), u = (i / seg) * uRep;
          this.V(a, cx + rA * s, yA, cz + rA * c, nA[0] * s, nA[1], nA[0] * c, u, vA);
          this.V(a, cx + rB * s, yB, cz + rB * c, nB[0] * s, nB[1], nB[0] * c, u, vB);
        }
        for (let i = 0; i < seg; i++) {
          const p = base + i * 2;
          this.T(a, p, p + 2, p + 3); this.T(a, p, p + 3, p + 1);
        }
      } else {
        a.reserve(seg * 4, seg * 6);
        for (let i = 0; i < seg; i++) {
          const t0 = a0 + ((a1 - a0) * i) / seg, t1 = a0 + ((a1 - a0) * (i + 1)) / seg, tm = (t0 + t1) / 2;
          const s0 = Math.sin(t0), c0 = Math.cos(t0), s1 = Math.sin(t1), c1 = Math.cos(t1), sm = Math.sin(tm), cm = Math.cos(tm);
          const p = a.nv, u0 = (i / seg) * uRep, u1 = ((i + 1) / seg) * uRep;
          const fx = sn[j][0] * sm, fy = sn[j][1], fz = sn[j][0] * cm;
          this.V(a, cx + rA * s0, yA, cz + rA * c0, fx, fy, fz, u0, vA);
          this.V(a, cx + rB * s0, yB, cz + rB * c0, fx, fy, fz, u0, vB);
          this.V(a, cx + rA * s1, yA, cz + rA * c1, fx, fy, fz, u1, vA);
          this.V(a, cx + rB * s1, yB, cz + rB * c1, fx, fy, fz, u1, vB);
          this.T(a, p, p + 2, p + 3); this.T(a, p, p + 3, p + 1);
        }
      }
    }
  }
  /** Solid cylinder / frustum with caps. */
  cyl(mat, x, y0, z, r0, y1, r1 = r0, seg = 12, o = {}) {
    const prof = [];
    if (!o.noBottom) prof.push([0, y0]);
    prof.push([r0, y0], [r1, y1]);
    if (!o.noTop) prof.push([0, y1]);
    this.lathe(mat, prof, { seg, cx: x, cz: z, crease: 30, ...o });
  }

  /** Tube along a polyline pts [[x,y,z]...]; r number | array | fn(t). o: { seg, caps, closed, uRep, vScale } */
  tube(mat, pts, r, o = {}) {
    const seg = Math.max(3, o.seg || 6), n = pts.length, closed = !!o.closed;
    if (n < 2) return;
    const rad = (i) => (typeof r === 'function' ? r(i / (n - 1)) : Array.isArray(r) ? r[i] : r);
    // tangents
    const T = [];
    for (let i = 0; i < n; i++) {
      const a = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], b = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
      let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2];
      const l = Math.hypot(tx, ty, tz) || 1; T.push([tx / l, ty / l, tz / l]);
    }
    // initial normal: any vector not parallel to T0
    let t0 = T[0], ref = Math.abs(t0[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let N = cross(ref, t0); N = norm(N);
    const frames = [];
    for (let i = 0; i < n; i++) {
      if (i > 0) {
        // parallel transport: remove tangent component
        const t = T[i], d = N[0] * t[0] + N[1] * t[1] + N[2] * t[2];
        N = norm([N[0] - t[0] * d, N[1] - t[1] * d, N[2] - t[2] * d]);
      }
      const B = cross(T[i], N);
      frames.push([N, B]);
    }
    const a = this.acc(mat), rings = closed ? n + 1 : n;
    a.reserve(rings * (seg + 1) + (o.caps ? 2 * (seg + 1) : 0), rings * seg * 6 + (o.caps ? seg * 6 : 0));
    let vAcc = 0;
    const base = a.nv;
    for (let k = 0; k < rings; k++) {
      const i = k % n, p = pts[i], [Nn, Bn] = frames[i], rr = rad(i);
      if (k > 0) { const q = pts[(k - 1) % n]; vAcc += Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); }
      for (let s = 0; s <= seg; s++) {
        const ang = (s / seg) * TAU, cs = Math.cos(ang), sn = Math.sin(ang);
        const nx = Nn[0] * cs + Bn[0] * sn, ny = Nn[1] * cs + Bn[1] * sn, nz = Nn[2] * cs + Bn[2] * sn;
        this.V(a, p[0] + nx * rr, p[1] + ny * rr, p[2] + nz * rr, nx, ny, nz, (s / seg) * (o.uRep ?? 1), vAcc * (o.vScale ?? 1));
      }
    }
    for (let k = 0; k < rings - 1; k++) for (let s = 0; s < seg; s++) {
      const p = base + k * (seg + 1) + s, q = p + seg + 1;
      this.T(a, p, q + 1, q); this.T(a, p, p + 1, q + 1);
    }
    if (o.caps && !closed) {
      const ends = o.caps === 'end' ? [[n - 1, 1]] : o.caps === 'start' ? [[0, -1]] : [[0, -1], [n - 1, 1]];
      for (const [i, sgn] of ends) {
        const p = pts[i], [Nn, Bn] = frames[i], rr = rad(i), t = T[i];
        const c = a.nv;
        this.V(a, p[0], p[1], p[2], t[0] * sgn, t[1] * sgn, t[2] * sgn, 0.5, 0.5);
        for (let s = 0; s <= seg; s++) {
          const ang = (s / seg) * TAU, cs = Math.cos(ang), sn = Math.sin(ang);
          this.V(a, p[0] + (Nn[0] * cs + Bn[0] * sn) * rr, p[1] + (Nn[1] * cs + Bn[1] * sn) * rr, p[2] + (Nn[2] * cs + Bn[2] * sn) * rr, t[0] * sgn, t[1] * sgn, t[2] * sgn, 0.5 + cs * 0.5, 0.5 + sn * 0.5);
        }
        for (let s = 0; s < seg; s++) { if (sgn > 0) this.T(a, c, c + 1 + s, c + 2 + s); else this.T(a, c, c + 2 + s, c + 1 + s); }
      }
    }
  }
  /** Torus in local XZ plane (axis +Y), optional arc. */
  torus(mat, R, r, segR = 24, segr = 6, o = {}) {
    const arc = o.arc ?? TAU, a0 = o.a0 || 0, n = segR;
    const pts = [];
    const full = arc >= TAU - 1e-6;
    const cnt = full ? n : n + 1;
    for (let i = 0; i < cnt; i++) { const t = a0 + (arc * i) / n; pts.push([Math.sin(t) * R + (o.cx || 0), o.y || 0, Math.cos(t) * R + (o.cz || 0)]); }
    this.tube(mat, pts, r, { seg: segr, closed: full, caps: !full && o.caps, uRep: o.uRep, vScale: o.vScale });
  }
  /** Ellipsoid (centre, radii). */
  ell(mat, cx, cy, cz, rx, ry, rz, nu = 12, nv = 8, o = {}) {
    const a = this.acc(mat);
    const v0 = o.v0 ?? 0, v1 = o.v1 ?? 1;   // latitude range 0 = bottom pole, 1 = top pole
    a.reserve((nu + 1) * (nv + 1), nu * nv * 6);
    const base = a.nv;
    for (let j = 0; j <= nv; j++) {
      const lat = -Math.PI / 2 + Math.PI * (v0 + ((v1 - v0) * j) / nv), cl = Math.cos(lat), sl = Math.sin(lat);
      for (let i = 0; i <= nu; i++) {
        const t = (i / nu) * TAU, s = Math.sin(t), c = Math.cos(t);
        const x = cl * s, y = sl, z = cl * c;
        this.V(a, cx + x * rx, cy + y * ry, cz + z * rz, x / rx, y / ry, z / rz, i / nu, v0 + ((v1 - v0) * j) / nv);
      }
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const p = base + j * (nu + 1) + i, q = p + nu + 1;
      this.T(a, p, p + 1, q + 1); this.T(a, p, q + 1, q);
    }
  }
  /**
   * Parametric surface fn(u,v) -> [x,y,z] on a (nu x nv) grid, u,v in [0,1].
   * Normal = dP/du × dP/dv. o: { uvFn(u,v)->[s,t], double(bool) }
   */
  surf(mat, nu, nv, fn, o = {}) {
    const a = this.acc(mat), W = nu + 1;
    const P = new Array(W * (nv + 1));
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) P[j * W + i] = fn(i / nu, j / nv);
    const sides = o.double ? [1, -1] : [1];
    for (const sd of sides) {
      a.reserve(W * (nv + 1), nu * nv * 6);
      const base = a.nv;
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
        const pu0 = P[j * W + Math.max(0, i - 1)], pu1 = P[j * W + Math.min(nu, i + 1)];
        const pv0 = P[Math.max(0, j - 1) * W + i], pv1 = P[Math.min(nv, j + 1) * W + i];
        const du = [pu1[0] - pu0[0], pu1[1] - pu0[1], pu1[2] - pu0[2]], dv = [pv1[0] - pv0[0], pv1[1] - pv0[1], pv1[2] - pv0[2]];
        let n = cross(du, dv); n = norm(n);
        if (o.normalFn) n = o.normalFn(i / nu, j / nv, n);
        const p = P[j * W + i], uv = o.uvFn ? o.uvFn(i / nu, j / nv) : [i / nu, j / nv];
        this.V(a, p[0], p[1], p[2], n[0] * sd, n[1] * sd, n[2] * sd, uv[0], uv[1]);
      }
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
        const p = base + j * W + i, q = p + W;
        if (sd > 0) { this.T(a, p, p + 1, q + 1); this.T(a, p, q + 1, q); } else { this.T(a, p, q + 1, p + 1); this.T(a, p, q, q + 1); }
      }
    }
  }
  /**
   * Extrude a 2D outline (local XY, any winding, may be concave; holes allowed)
   * along local Z from z0 to z1. o: { holes:[[...]], noBack, noFront, smoothSides }
   */
  prism(mat, outline, z0, z1, o = {}) {
    const holes = o.holes || [];
    const V2 = (p) => new THREE.Vector2(p[0], p[1]);
    let outer = outline.map(V2);
    if (THREE.ShapeUtils.isClockWise(outer)) outer = outer.reverse();
    const hs = holes.map((h) => { let H = h.map(V2); if (!THREE.ShapeUtils.isClockWise(H)) H = H.reverse(); return H; });
    const tris = THREE.ShapeUtils.triangulateShape(outer, hs);
    const all = outer.concat(...hs);
    const a = this.acc(mat);
    const S = o.uvS ?? 1;
    if (!o.noFront) {
      a.reserve(all.length, tris.length * 3);
      const b = a.nv;
      for (const p of all) this.V(a, p.x, p.y, z1, 0, 0, 1, p.x * S, p.y * S);
      for (const t of tris) this.T(a, b + t[0], b + t[1], b + t[2]);
    }
    if (!o.noBack) {
      a.reserve(all.length, tris.length * 3);
      const b = a.nv;
      for (const p of all) this.V(a, p.x, p.y, z0, 0, 0, -1, -p.x * S, p.y * S);
      for (const t of tris) this.T(a, b + t[0], b + t[2], b + t[1]);
    }
    // side walls: outer is CCW, holes CW -> edge normal = (dy, -dx)
    const wall = (loop) => {
      const m = loop.length;
      let acc = 0;
      for (let i = 0; i < m; i++) {
        const p = loop[i], q = loop[(i + 1) % m];
        const dx = q.x - p.x, dy = q.y - p.y, l = Math.hypot(dx, dy) || 1;
        const nx = dy / l, ny = -dx / l;
        a.reserve(4, 6);
        const b = a.nv;
        this.V(a, p.x, p.y, z0, nx, ny, 0, acc * S, z0 * S);
        this.V(a, q.x, q.y, z0, nx, ny, 0, (acc + l) * S, z0 * S);
        this.V(a, q.x, q.y, z1, nx, ny, 0, (acc + l) * S, z1 * S);
        this.V(a, p.x, p.y, z1, nx, ny, 0, acc * S, z1 * S);
        this.T(a, b, b + 1, b + 2); this.T(a, b, b + 2, b + 3);
        acc += l;
      }
    };
    wall(outer); for (const h of hs) wall(h);
  }
  /** Append a THREE.BufferGeometry (position/normal/uv) through the current matrix. */
  geom(mat, g) {
    const a = this.acc(mat);
    const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, I = g.index;
    a.reserve(P.count, I ? I.count : P.count);
    const b = a.nv;
    for (let i = 0; i < P.count; i++) this.V(a, P.getX(i), P.getY(i), P.getZ(i), N ? N.getX(i) : 0, N ? N.getY(i) : 1, N ? N.getZ(i) : 0, U ? U.getX(i) : 0, U ? U.getY(i) : 0);
    if (I) for (let i = 0; i < I.count; i += 3) this.T(a, b + I.getX(i), b + I.getX(i + 1), b + I.getX(i + 2));
    else for (let i = 0; i < P.count; i += 3) this.T(a, b + i, b + i + 1, b + i + 2);
  }

  // ------------------------------------------------------------ side data
  /** Collider: local AABB through the current matrix (becomes an OBB when rotated). */
  col(x0, y0, z0, x1, y1, z1, surface = 'stone', cover = null) {
    const e = this.m.elements;
    const c = this.P((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    const sx = Math.hypot(e[0], e[1], e[2]), sy = Math.hypot(e[4], e[5], e[6]), sz = Math.hypot(e[8], e[9], e[10]);
    this.m.decompose(_p, _q, _s);
    this.colliders.push({ center: c, half: [Math.abs(x1 - x0) / 2 * sx, Math.abs(y1 - y0) / 2 * sy, Math.abs(z1 - z0) / 2 * sz], quat: [_q.x, _q.y, _q.z, _q.w], surface, cover });
  }
  /** Flame billboard at a local point. kind: 'candle' | 'torch' | 'brazier' | 'lantern' */
  flame(x, y, z, kind = 'candle', w = 0.035, h = 0.09, gain = 1) {
    const e = this.m.elements, s = Math.hypot(e[4], e[5], e[6]);
    this.flames.push({ p: this.P(x, y, z), w: w * s, h: h * s, kind, gain });
  }
  /** Oriented FX quad: unit quad (x -0.5..0.5, y 0..1) placed by local matrix m4 (relative to current). */
  fxQuad(kind, m4, gain = 1, tint = [1, 1, 1]) {
    this.fx.push({ m: this.m.clone().multiply(m4), kind, gain, tint });
  }
  /** Book instance: unit book (depth x height x thickness = 1) at local transform. */
  book(x, y, z, ry, rx, rz, depth, height, thick, tint) {
    _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e);
    _m.compose(_p.set(x, y, z), _q, _s.set(depth, height, thick));
    this.books.push({ m: this.m.clone().multiply(_m), tint });
  }
  /**
   * Dynamic (animated) sub-part. build(kit) emits geometry in the pivot frame;
   * at runtime the pivot spins about `axis` (pivot-local) by rate*t + phase
   * (t = ctx.time.t, deterministic). Nested dynParts inside build() become
   * children of this pivot.
   */
  dynPart(pivot, build, o = {}) {
    const sub = new Kit();
    build(sub);
    this.dyn.push({ m: this.m.clone().multiply(pivot || new THREE.Matrix4()), part: sub.finish(), axis: o.axis || [0, 1, 0], rate: o.rate || 0, phase: o.phase || 0, name: o.name || 'dyn' });
  }
  /** Extra tinted instanced UV part (shared geometry key). */
  tint(key, m4, color) { this.tinted.push({ key, m: this.m.clone().multiply(m4), color }); }

  finish() {
    let tris = 0;
    for (const a of this.accs.values()) tris += a.tris;
    return { accs: this.accs, colliders: this.colliders, flames: this.flames, fx: this.fx, books: this.books, tinted: this.tinted, dyn: this.dyn, meta: this.meta, tris };
  }
}

export function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
export function norm(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const smooth = (t) => t * t * (3 - 2 * t);

/** Quadratic/cubic bezier sampling helpers -> point arrays */
export function bezier(p0, p1, p2, p3, n) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
    out.push([a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1], a * p0[2] + b * p1[2] + c * p2[2] + d * p3[2]]);
  }
  return out;
}
/** Scroll / volute spiral in a plane: centre (cx,cy) in local XY, from radius r0 to r1 over turns. */
export function spiral(cx, cy, r0, r1, turns, n, a0 = 0, z = 0) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, a = a0 + t * turns * TAU, r = r0 + (r1 - r0) * t;
    out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r, z]);
  }
  return out;
}
