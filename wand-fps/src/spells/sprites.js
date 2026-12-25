// OWNER: weapons (spells). Dynamic additive sprite batch: any number of
// camera-facing or axis-aligned quads in ONE draw call (one BufferGeometry
// rewritten on the CPU each frame, one MeshBasicMaterial created at boot).
// Used by the fallback projectile visuals (world scene) and by the viewmodel
// glows / runes (viewmodel scene). Also builds the shared glow atlas.
import * as THREE from 'three';
import { rngFor } from '../engine/rng.js';

const CELL = 128, GRID = 4;
/** Atlas cell ids. */
export const SPR = {
  glow: 0, core: 1, streak: 2, star: 3, ring: 4,
  rune0: 5, rune1: 6, rune2: 7, rune3: 8, rune4: 9, rune5: 10, rune6: 11, rune7: 12,
  spark: 13, flare: 14, mote: 15,
};
export const RUNE_COUNT = 8;

let _atlas = null;
/** Shared 512² intensity atlas (linear). Built once per page. */
export function glowAtlas(size = 512) {
  if (_atlas) return _atlas;
  const S = size, C = S / GRID;
  const cv = document.createElement('canvas'); cv.width = S; cv.height = S;
  const g = cv.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
  const cell = (i, fn) => {
    const x = (i % GRID) * C, y = Math.floor(i / GRID) * C;
    g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, C, C); g.clip(); fn(C); g.restore();
  };
  const radial = (c, stops) => {
    const gr = g.createRadialGradient(c / 2, c / 2, 0, c / 2, c / 2, c / 2);
    for (const [o, v] of stops) gr.addColorStop(o, `rgba(255,255,255,${v})`);
    g.fillStyle = gr; g.fillRect(0, 0, c, c);
  };
  // gaussian-ish glow
  cell(SPR.glow, (c) => radial(c, [[0, 1], [0.12, 0.72], [0.3, 0.34], [0.55, 0.1], [0.8, 0.025], [1, 0]]));
  // hot core: tight centre + halo
  cell(SPR.core, (c) => { radial(c, [[0, 1], [0.08, 1], [0.18, 0.55], [0.4, 0.16], [0.7, 0.04], [1, 0]]); });
  // streak: head at u=1, tail at u=0, soft across v
  cell(SPR.streak, (c) => {
    for (let y = 0; y < c; y++) {
      const v = (y + 0.5) / c * 2 - 1;
      const across = Math.exp(-v * v * 9);
      const gr = g.createLinearGradient(0, 0, c, 0);
      gr.addColorStop(0, 'rgba(255,255,255,0)');
      gr.addColorStop(0.55, `rgba(255,255,255,${(0.35 * across).toFixed(3)})`);
      gr.addColorStop(0.92, `rgba(255,255,255,${(0.95 * across).toFixed(3)})`);
      gr.addColorStop(1, `rgba(255,255,255,${(0.6 * across).toFixed(3)})`);
      g.fillStyle = gr; g.fillRect(0, y, c, 1);
    }
  });
  // four-point star flare
  cell(SPR.star, (c) => {
    radial(c, [[0, 0.9], [0.1, 0.5], [0.3, 0.1], [1, 0]]);
    g.globalCompositeOperation = 'lighter';
    for (const [w, a] of [[c * 0.5, 0.0], [c * 0.5, Math.PI / 2], [c * 0.3, Math.PI / 4], [c * 0.3, -Math.PI / 4]]) {
      g.save(); g.translate(c / 2, c / 2); g.rotate(a);
      const gr = g.createLinearGradient(-w, 0, w, 0);
      gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.85)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(-w, -c * 0.012, 2 * w, c * 0.024);
      g.restore();
    }
    g.globalCompositeOperation = 'source-over';
  });
  // soft ring
  cell(SPR.ring, (c) => {
    const gr = g.createRadialGradient(c / 2, c / 2, 0, c / 2, c / 2, c / 2);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.66, 'rgba(255,255,255,0.0)');
    gr.addColorStop(0.8, 'rgba(255,255,255,0.95)'); gr.addColorStop(0.9, 'rgba(255,255,255,0.25)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, c, c);
  });
  // runes: original procedural glyphs (circle + strokes + dots), soft glow
  for (let k = 0; k < RUNE_COUNT; k++) {
    cell(SPR.rune0 + k, (c) => {
      const r = rngFor('weapons:rune:' + k);
      g.translate(c / 2, c / 2);
      g.strokeStyle = 'rgba(255,255,255,0.95)';
      g.lineCap = 'round'; g.lineJoin = 'round';
      g.shadowColor = 'rgba(255,255,255,0.9)'; g.shadowBlur = c * 0.06;
      g.lineWidth = c * 0.045;
      const R = c * 0.3;
      // spine
      g.beginPath(); g.moveTo(0, -R); g.lineTo(0, R); g.stroke();
      const n = r.int(2, 4);
      for (let i = 0; i < n; i++) {
        const y = -R + (2 * R * (i + 0.5)) / n + r.float(-0.06, 0.06) * c;
        const side = r.sign();
        const len = r.float(0.35, 0.8) * R;
        const ang = r.float(-0.7, 0.7);
        g.beginPath(); g.moveTo(0, y); g.lineTo(side * len * Math.cos(ang), y + len * Math.sin(ang)); g.stroke();
        if (r.chance(0.5)) { g.beginPath(); g.arc(side * len * Math.cos(ang), y + len * Math.sin(ang), c * 0.03, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill(); }
      }
      if (r.chance(0.6)) { g.beginPath(); g.arc(0, r.sign() * R * 0.55, R * r.float(0.22, 0.35), 0, Math.PI * 2); g.stroke(); }
      if (r.chance(0.5)) { g.beginPath(); g.moveTo(-R * 0.6, R); g.lineTo(R * 0.6, R); g.stroke(); }
    });
  }
  // spark: elongated hot dot
  cell(SPR.spark, (c) => { g.translate(c / 2, c / 2); g.scale(1, 0.25); g.translate(-c / 2, -c / 2); radial(c, [[0, 1], [0.25, 0.7], [0.6, 0.12], [1, 0]]); });
  // flare: wide soft lens bloom
  cell(SPR.flare, (c) => radial(c, [[0, 0.55], [0.25, 0.3], [0.6, 0.08], [1, 0]]));
  // mote: small round particle with slight edge
  cell(SPR.mote, (c) => radial(c, [[0, 1], [0.3, 0.9], [0.45, 0.4], [0.7, 0.05], [1, 0]]));

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  const rects = [];
  const pad = 1.5 / S;
  for (let i = 0; i < GRID * GRID; i++) {
    const u0 = (i % GRID) / GRID, v1 = 1 - Math.floor(i / GRID) / GRID;
    rects.push([u0 + pad, v1 - 1 / GRID + pad, u0 + 1 / GRID - pad, v1 - pad]);
  }
  _atlas = { texture: tex, rects, canvas: cv };
  return _atlas;
}

/** Additive material for sprite batches (create at boot only). */
export function spriteMaterial(name, opts = {}) {
  const m = new THREE.MeshBasicMaterial({
    map: glowAtlas().texture, vertexColors: true, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, depthTest: opts.depthTest !== false,
    fog: false, side: THREE.DoubleSide, toneMapped: true,
  });
  m.name = name;
  return m;
}

const _s = new THREE.Vector3(), _u = new THREE.Vector3(), _n = new THREE.Vector3(), _a = new THREE.Vector3();

export class SpriteBatch {
  constructor(capacity, material, name = 'sprites') {
    this.cap = capacity;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(capacity * 12);
    this.uv = new Float32Array(capacity * 8);
    this.col = new Float32Array(capacity * 16);
    const idx = new Uint16Array(capacity * 6);
    for (let i = 0; i < capacity; i++) idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.setDrawRange(0, 0);
    // a tiny valid quad so the program has something to draw during prewarm
    this.geometry = g;
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.name = name;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
    this.rects = glowAtlas().rects;
    this.n = 0;
  }
  begin() { this.n = 0; }
  /** Raw quad (4 corners CCW), atlas cell, colour (HDR) and alpha. */
  quad(p0, p1, p2, p3, cell, r, g, b, a) {
    if (this.n >= this.cap) return;
    const i = this.n++;
    const P = this.pos, o = i * 12;
    P[o] = p0.x; P[o + 1] = p0.y; P[o + 2] = p0.z;
    P[o + 3] = p1.x; P[o + 4] = p1.y; P[o + 5] = p1.z;
    P[o + 6] = p2.x; P[o + 7] = p2.y; P[o + 8] = p2.z;
    P[o + 9] = p3.x; P[o + 10] = p3.y; P[o + 11] = p3.z;
    const R = this.rects[cell], U = this.uv, q = i * 8;
    U[q] = R[0]; U[q + 1] = R[1]; U[q + 2] = R[2]; U[q + 3] = R[1];
    U[q + 4] = R[2]; U[q + 5] = R[3]; U[q + 6] = R[0]; U[q + 7] = R[3];
    const C = this.col, c = i * 16;
    for (let k = 0; k < 4; k++) { C[c + k * 4] = r; C[c + k * 4 + 1] = g; C[c + k * 4 + 2] = b; C[c + k * 4 + 3] = a; }
  }
  /** Camera-facing quad. right/up: unit camera axes. */
  billboard(c, right, up, sx, sy, rot, cell, r, g, b, a) {
    const cs = Math.cos(rot), sn = Math.sin(rot);
    // rotated axes
    _s.copy(right).multiplyScalar(cs * sx).addScaledVector(up, sn * sx);
    _u.copy(up).multiplyScalar(cs * sy).addScaledVector(right, -sn * sy);
    const p0 = _q0.copy(c).sub(_s).sub(_u), p1 = _q1.copy(c).add(_s).sub(_u);
    const p2 = _q2.copy(c).add(_s).add(_u), p3 = _q3.copy(c).sub(_s).add(_u);
    this.quad(p0, p1, p2, p3, cell, r, g, b, a);
  }
  /** Quad from tail to head along an axis, rotated about it to face the viewer. */
  axial(tail, head, viewPos, width, cell, r, g, b, a) {
    _a.subVectors(head, tail);
    const len = _a.length();
    if (len < 1e-6) return;
    _a.multiplyScalar(1 / len);
    _n.addVectors(tail, head).multiplyScalar(0.5).sub(viewPos);
    _s.crossVectors(_a, _n);
    if (_s.lengthSq() < 1e-12) _s.set(0, 1, 0).cross(_a);
    _s.normalize().multiplyScalar(width);
    const p0 = _q0.copy(tail).sub(_s), p1 = _q1.copy(head).sub(_s);
    const p2 = _q2.copy(head).add(_s), p3 = _q3.copy(tail).add(_s);
    this.quad(p0, p1, p2, p3, cell, r, g, b, a);
  }
  end() {
    const g = this.geometry;
    g.setDrawRange(0, this.n * 6);
    if (this.n > 0) {
      for (const k of ['position', 'uv', 'color']) {
        const at = g.attributes[k];
        at.clearUpdateRanges();
        at.addUpdateRange(0, this.n * (k === 'position' ? 12 : k === 'uv' ? 8 : 16));
        at.needsUpdate = true;
      }
    }
  }
}
const _q0 = new THREE.Vector3(), _q1 = new THREE.Vector3(), _q2 = new THREE.Vector3(), _q3 = new THREE.Vector3();
