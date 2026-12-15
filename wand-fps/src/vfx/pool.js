// OWNER: vfx. GPU particle pools. Every pool is one draw call: a base quad
// (or a debris-chunk mesh) instanced over a fixed-capacity set of per-instance
// attributes, all created at boot. Particles are evaluated entirely on the
// GPU from their spawn data (see shaders.js), so a live particle costs the
// CPU nothing after spawn; dead ones are swap-removed so the instance count
// stays tight. 'sorted' pools are re-ordered back-to-front each rendered
// frame (alpha-blended smoke); 'dynamic' pools are rebuilt every frame (cores,
// ribbon segments, CPU-simulated debris); 'ring' pools overwrite the oldest
// slot (decals).
import * as THREE from 'three';

export const ATTRS = ['aPosT', 'aVelL', 'aPhys', 'aSize', 'aCol', 'aMisc', 'aAxis', 'aTan', 'aPlane', 'aExtra'];
const NA = ATTRS.length;

// flags (aMisc.z)
export const F = {
  BILL: 0, STRETCH: 1, PLANAR: 2, SEGMENT: 3,
  LIT: 4, LOOP: 8, GLOW_INDEP: 16, VEL_ROT: 32, COLLIDE: 64, TWINKLE: 128,
};

export function quadGeometry() {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

/** Low-poly rock chunk (flat shaded, slightly irregular). */
export function chunkGeometry(rng) {
  const base = new THREE.IcosahedronGeometry(1, 0);
  const pos = base.getAttribute('position');
  // jitter shared vertices consistently (by rounded position key)
  const offs = new Map();
  for (let i = 0; i < pos.count; i++) {
    const k = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    if (!offs.has(k)) offs.set(k, 0.7 + rng.float(0, 0.45));
    const s = offs.get(k);
    pos.setXYZ(i, pos.getX(i) * s, pos.getY(i) * s * 0.8, pos.getZ(i) * s);
  }
  const ng = base.index ? base.toNonIndexed() : base.clone();
  ng.computeVertexNormals();
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', ng.getAttribute('position'));
  g.setAttribute('normal', ng.getAttribute('normal'));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(ng.getAttribute('position').count * 2), 2));
  base.dispose(); ng.dispose();
  return g;
}

export class Pool {
  /**
   * @param name      debug name
   * @param cap       fixed capacity
   * @param geometry  InstancedBufferGeometry (quad or chunk)
   * @param material  RawShaderMaterial (shared program)
   * @param kind      'gpu' | 'sorted' | 'dynamic' | 'ring' | 'static'
   */
  constructor(name, cap, geometry, material, kind = 'gpu') {
    this.name = name;
    this.cap = cap;
    this.kind = kind;
    this.n = 0;
    this.total = 0;     // ring: total writes
    this.head = 0;      // ring: next slot
    this.arr = [];
    this.attr = [];
    for (const a of ATTRS) {
      const arr = new Float32Array(cap * 4);
      const at = new THREE.InstancedBufferAttribute(arr, 4).setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute(a, at);
      this.arr.push(arr); this.attr.push(at);
    }
    this.death = new Float32Array(cap);
    this.depth = kind === 'sorted' ? new Float32Array(cap) : null;
    this.order = kind === 'sorted' ? new Uint32Array(cap) : null;
    this.scratch = kind === 'sorted' ? ATTRS.map(() => new Float32Array(cap * 4)) : null;
    geometry.instanceCount = 0;
    this.geometry = geometry;
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.name = 'vfx:' + name;
    this.mesh.frustumCulled = false;
    this.dirtyLo = Infinity; this.dirtyHi = -1;
    this.i = -1;          // slot being written
    this.dropped = 0;
  }

  // ------------------------------------------------------------ allocation
  /** Start a new particle; returns this (chainable writer) or null when full. */
  begin(t) {
    let i;
    if (this.kind === 'ring') {
      i = this.head; this.head = (this.head + 1) % this.cap; this.total++;
      this.n = Math.min(this.cap, this.total);
    } else {
      if (this.n >= this.cap) { this.dropped++; return null; }
      i = this.n++;
    }
    this.i = i;
    const o = i * 4;
    const A = this.arr;
    for (let k = 0; k < NA; k++) { const a = A[k]; a[o] = 0; a[o + 1] = 0; a[o + 2] = 0; a[o + 3] = 0; }
    // defaults
    A[0][o + 3] = t;                  // birth
    A[1][o + 3] = 1;                  // life
    A[3][o] = 0.1; A[3][o + 1] = 0.1; // size
    A[4][o] = 1; A[4][o + 1] = 1; A[4][o + 2] = 1; A[4][o + 3] = 1;
    A[7][o + 3] = 1;                  // aspect
    A[8][o + 1] = 1; A[8][o + 3] = 1e5;   // plane far below everything
    A[9][o + 1] = 1;                  // frames
    this.death[i] = t + 1;
    if (i < this.dirtyLo) this.dirtyLo = i;
    if (i > this.dirtyHi) this.dirtyHi = i;
    return this;
  }
  _s(k, x, y, z, w) { const a = this.arr[k], o = this.i * 4; a[o] = x; a[o + 1] = y; a[o + 2] = z; a[o + 3] = w; return this; }
  _s3(k, x, y, z) { const a = this.arr[k], o = this.i * 4; a[o] = x; a[o + 1] = y; a[o + 2] = z; return this; }
  pos(x, y, z) { return this._s3(0, x, y, z); }
  posV(v) { return this._s3(0, v.x, v.y, v.z); }
  vel(x, y, z) { return this._s3(1, x, y, z); }
  life(l) { this.arr[1][this.i * 4 + 3] = l; this.death[this.i] = this.arr[0][this.i * 4 + 3] + l; return this; }
  /** gravity (m/s², negative = buoyant), linear drag (1/s), flow amplitude (m/s), flow frequency (1/m) */
  phys(g, drag = 0, flow = 0, freq = 1) { return this._s(2, g, drag, flow, freq); }
  size(s0, s1 = s0, rot = 0, rotVel = 0) { return this._s(3, s0, s1, rot, rotVel); }
  col(r, g, b, a = 1) { return this._s(4, r, g, b, a); }
  tex(cell, curve, flags = 0, seed = 0) { return this._s(5, cell, curve, flags, seed); }
  axis(x, y, z, w = 0) { return this._s(6, x, y, z, w); }
  tan(x, y, z, w = 1) { return this._s(7, x, y, z, w); }
  plane(nx, ny, nz, d) { return this._s(8, nx, ny, nz, d); }
  /** opacity (0 additive .. 1 alpha over), flipbook frames, soft-plane distance, near-fade distance */
  extra(opaq = 0, frames = 1, soft = 0, near = 0) { return this._s(9, opaq, frames, soft, near); }

  // ------------------------------------------------------------ per frame
  /** Swap-remove dead particles (gpu / sorted). */
  cull(t) {
    if (this.kind !== 'gpu' && this.kind !== 'sorted') return;
    const D = this.death, A = this.arr;
    for (let i = 0; i < this.n; i++) {
      if (D[i] > t) continue;
      const last = this.n - 1;
      if (i !== last) {
        const oi = i * 4, ol = last * 4;
        for (let k = 0; k < NA; k++) { const a = A[k]; a[oi] = a[ol]; a[oi + 1] = a[ol + 1]; a[oi + 2] = a[ol + 2]; a[oi + 3] = a[ol + 3]; }
        D[i] = D[last];
        if (i < this.dirtyLo) this.dirtyLo = i;
        if (i > this.dirtyHi) this.dirtyHi = i;
        i--;
      }
      this.n = last;
    }
  }
  clear() { this.n = 0; this.total = 0; this.head = 0; this.dirtyLo = 0; this.dirtyHi = this.cap - 1; }
  /** Back-to-front sort by approximate (drag-free) position. */
  sort(t, camPos, camFwd) {
    const n = this.n;
    if (n < 2) return;
    const A = this.arr, d = this.depth, ord = this.order;
    const P = A[0], Vl = A[1], Ph = A[2];
    for (let i = 0; i < n; i++) {
      const o = i * 4;
      const age = Math.max(0, t - P[o + 3]);
      const k = Ph[o + 1], damp = k > 1e-3 ? (1 - Math.exp(-k * age)) / k : age;
      const x = P[o] + Vl[o] * damp, y = P[o + 1] + Vl[o + 1] * damp, z = P[o + 2] + Vl[o + 2] * damp;
      d[i] = (x - camPos.x) * camFwd.x + (y - camPos.y) * camFwd.y + (z - camPos.z) * camFwd.z;
      ord[i] = i;
    }
    const sub = ord.subarray(0, n);
    sub.sort((a, b) => d[b] - d[a]);
    let moved = false;
    for (let i = 0; i < n; i++) if (sub[i] !== i) { moved = true; break; }
    if (!moved) return;
    const S = this.scratch;
    for (let k = 0; k < NA; k++) {
      const src = A[k], dst = S[k];
      for (let i = 0; i < n; i++) { const s = sub[i] * 4, o = i * 4; dst[o] = src[s]; dst[o + 1] = src[s + 1]; dst[o + 2] = src[s + 2]; dst[o + 3] = src[s + 3]; }
      src.set(dst.subarray(0, n * 4));
    }
    const De = this.death;
    for (let i = 0; i < n; i++) d[i] = De[sub[i]];
    De.set(d.subarray(0, n));
    this.dirtyLo = 0; this.dirtyHi = Math.max(this.dirtyHi, n - 1);
  }
  /** Dynamic pools: start the frame empty. */
  reset() { this.n = 0; this.dirtyLo = 0; this.dirtyHi = -1; }
  /** Push instance count + dirty ranges to the GPU. */
  flush() {
    const n = this.kind === 'ring' ? Math.min(this.total, this.cap) : this.n;
    this.geometry.instanceCount = n;
    if (this.kind === 'dynamic') { this.dirtyLo = 0; this.dirtyHi = n - 1; }
    if (this.dirtyHi >= this.dirtyLo && n > 0) {
      const lo = this.dirtyLo, hi = Math.min(this.dirtyHi, (this.kind === 'ring' ? this.cap : n) - 1);
      if (hi >= lo) {
        // merge with a range not uploaded yet (frames that were simulated but not
        // rendered: three only clears updateRanges after it uploads them)
        for (const at of this.attr) {
          let s = lo * 4, e = (hi + 1) * 4;
          const r = at.updateRanges;
          if (r.length) {
            for (const q of r) { if (q.start < s) s = q.start; if (q.start + q.count > e) e = q.start + q.count; }
            at.clearUpdateRanges();
          }
          at.addUpdateRange(s, e - s);
          at.needsUpdate = true;
        }
      }
    }
    this.dirtyLo = Infinity; this.dirtyHi = -1;
  }
}
