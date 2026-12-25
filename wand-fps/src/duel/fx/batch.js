// OWNER: duel/fx. One dynamic mesh for everything made of light: quads are written from scratch
// every frame (reset -> write -> flush) and drawn in one call. Two instances share one program:
// 'world' (depth-tested against the hall and the foe) and 'vm' (on top, with hands and sword;
// the viewmodel scene is in world coordinates too, only its fov differs).
import * as THREE from 'three';
import { SHEET_VERT, SHEET_FRAG, KIND } from './shaders.js';

const F = 13;                               // floats per vertex: position 3, uv 2, misc 4, colour 4
const V = () => new THREE.Vector3();

export function sheetMaterial(core, name, soft) {
  const m = new THREE.RawShaderMaterial({
    name, glslVersion: THREE.GLSL3, vertexShader: SHEET_VERT, fragmentShader: SHEET_FRAG,
    uniforms: { uTime: core.U.uTime, uSoft: soft ? core.U.uSoft : { value: 0 }, uDepth: core.U.uDepth, uDepthInfo: core.U.uDepthInfo },
    ...core.premul,
  });
  m.toneMapped = false;
  return m;
}

export class Batch {
  constructor(name, cap, material, onBeforeRender = null) {
    this.cap = cap; this.n = 0; this.peak = 0; this.dropped = 0;
    this.data = new Float32Array(cap * 4 * F);
    const ib = new THREE.InterleavedBuffer(this.data, F).setUsage(THREE.DynamicDrawUsage);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(ib, 3, 0));
    g.setAttribute('aUv', new THREE.InterleavedBufferAttribute(ib, 2, 3));
    g.setAttribute('aMisc', new THREE.InterleavedBufferAttribute(ib, 4, 5));
    g.setAttribute('aCol', new THREE.InterleavedBufferAttribute(ib, 4, 9));
    const idx = new Uint16Array(cap * 6);
    for (let q = 0; q < cap; q++) idx.set([q * 4, q * 4 + 1, q * 4 + 2, q * 4, q * 4 + 2, q * 4 + 3], q * 6);
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.setDrawRange(0, 6);
    this.ib = ib; this.geometry = g;
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.name = name; this.mesh.frustumCulled = false; this.mesh.renderOrder = 7;
    if (onBeforeRender) this.mesh.onBeforeRender = onBeforeRender;
    // camera of the frame being written
    this.eye = V(); this.right = V(); this.up = V(); this.fwd = V(); this.px = 0.002;
    this._s = V(); this._t = V(); this._a = V(); this._b = V(); this._c = V(); this._d = V();
  }
  /** Camera of this frame: billboards face it, and nothing gets thinner than a pixel. */
  begin(camera, height) {
    const e = camera.matrixWorld.elements;
    this.eye.set(e[12], e[13], e[14]); this.right.set(e[0], e[1], e[2]).normalize(); this.up.set(e[4], e[5], e[6]).normalize(); this.fwd.set(-e[8], -e[9], -e[10]).normalize();
    this.px = 2 * Math.tan((camera.fov * Math.PI) / 360) / Math.max(1, height);
    this.n = 0;
  }
  /** Four corners in order (a b c d around the quad); uv per corner; strength per corner. */
  quad(a, b, c, d, kind, col, sa, sb, sc, sd, ua, va, ub, vb, uc, vc, ud, vd, p = 0, seed = 0, soft = 0) {
    if (this.n >= this.cap) { this.dropped++; return; }
    const D = this.data; let o = this.n++ * 4 * F;
    const put = (q, s, u, v) => {
      D[o] = q.x; D[o + 1] = q.y; D[o + 2] = q.z; D[o + 3] = u; D[o + 4] = v;
      D[o + 5] = kind; D[o + 6] = p; D[o + 7] = seed; D[o + 8] = soft;
      D[o + 9] = col[0]; D[o + 10] = col[1]; D[o + 11] = col[2]; D[o + 12] = s; o += F;
    };
    put(a, sa, ua, va); put(b, sb, ub, vb); put(c, sc, uc, vc); put(d, sd, ud, vd);
  }
  /** Unit vector across a line that runs along `dir` at `at`, facing the camera. */
  side(at, dir, out) {
    out.crossVectors(dir, this._t.subVectors(this.eye, at));
    const l = out.length();
    return l > 1e-6 ? out.multiplyScalar(1 / l) : out.copy(this.right);
  }
  /**
   * Camera-facing strip piece from a to b (half widths wa, wb; strengths sa, sb; u from ua to ub;
   * v runs -1..1 across). Thinner than a pixel becomes a pixel at lower strength. ta / tb:
   * tangents at the ends for curved strips (default: a -> b).
   */
  seg(a, b, wa, wb, kind, col, sa, sb, ua = 0, ub = 1, p = 0, seed = 0, soft = 0, ta = null, tb = null) {
    const s = this._s, A = this._a, B = this._b, C = this._c, D = this._d, dir = this._dir || (this._dir = V());
    dir.subVectors(b, a);
    const ma = a.distanceTo(this.eye) * this.px * 0.75, mb = b.distanceTo(this.eye) * this.px * 0.75;
    if (wa < ma) { sa *= wa / ma; wa = ma; }
    if (wb < mb) { sb *= wb / mb; wb = mb; }
    this.side(a, ta || dir, s); A.copy(a).addScaledVector(s, -wa); B.copy(a).addScaledVector(s, wa);
    this.side(b, tb || dir, s); C.copy(b).addScaledVector(s, wb); D.copy(b).addScaledVector(s, -wb);
    this.quad(A, B, C, D, kind, col, sa, sa, sb, sb, ua, -1, ua, 1, ub, 1, ub, -1, p, seed, soft);
  }
  /** Billboard with half sizes hx, hy; ax = world direction its long side follows on screen (or an angle). */
  bill(at, hx, hy, ax, kind, col, s, p = 0, seed = 0, soft = 0) {
    let cx = 1, cy = 0;
    if (typeof ax === 'number') { cx = Math.cos(ax); cy = Math.sin(ax); } else if (ax) {
      cx = ax.dot(this.right); cy = ax.dot(this.up);
      const l = Math.hypot(cx, cy); if (l > 1e-4) { cx /= l; cy /= l; } else { cx = 1; cy = 0; }
    }
    const X = this._s.copy(this.right).multiplyScalar(cx).addScaledVector(this.up, cy), Y = this._t.copy(this.right).multiplyScalar(-cy).addScaledVector(this.up, cx);
    const A = this._a.copy(at).addScaledVector(X, -hx).addScaledVector(Y, -hy), B = this._b.copy(at).addScaledVector(X, hx).addScaledVector(Y, -hy);
    const C = this._c.copy(at).addScaledVector(X, hx).addScaledVector(Y, hy), D = this._d.copy(at).addScaledVector(X, -hx).addScaledVector(Y, hy);
    this.quad(A, B, C, D, kind, col, s, s, s, s, -1, -1, 1, -1, 1, 1, -1, 1, p, seed, soft);
  }
  /** Flat quad in the plane of the unit vectors X, Y (rings across a beam, shock discs). */
  flat(at, X, Y, h, kind, col, s, p = 0, seed = 0, soft = 0) {
    const A = this._a.copy(at).addScaledVector(X, -h).addScaledVector(Y, -h), B = this._b.copy(at).addScaledVector(X, h).addScaledVector(Y, -h);
    const C = this._c.copy(at).addScaledVector(X, h).addScaledVector(Y, h), D = this._d.copy(at).addScaledVector(X, -h).addScaledVector(Y, h);
    this.quad(A, B, C, D, kind, col, s, s, s, s, -1, -1, 1, -1, 1, 1, -1, 1, p, seed, soft);
  }
  /**
   * Smooth ribbon through n points (tether strands, spear trail). width, strength: number or
   * (i, n) => number. u runs in metres from u0.
   */
  ribbon(pts, n, { width = 0.02, color, strength = 1, kind = KIND.STRAND, p = 0, seed = 0, u0 = 0, soft = 0, along = 1 }) {
    const W = typeof width === 'function' ? width : () => width, S = typeof strength === 'function' ? strength : () => strength;
    const t0 = this._t0 || (this._t0 = V()), t1 = this._t1 || (this._t1 = V());
    let u = u0;
    for (let i = 0; i < n - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      t0.subVectors(b, pts[Math.max(0, i - 1)]); t1.subVectors(pts[Math.min(n - 1, i + 2)], a);
      const L = a.distanceTo(b) * along;
      this.seg(a, b, W(i, n), W(i + 1, n), kind, color, S(i, n), S(i + 1, n), u, u + L, p, seed, soft, t0, t1);
      u += L;
    }
    return u;
  }
  flush() {
    const n = this.n;
    this.peak = Math.max(this.peak, n);
    this.mesh.visible = n > 0;
    this.geometry.setDrawRange(0, n * 6);
    if (n > 0) { this.ib.clearUpdateRanges(); this.ib.addUpdateRange(0, n * 4 * F); this.ib.needsUpdate = true; }
  }
}
export { KIND };
