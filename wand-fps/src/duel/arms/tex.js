// OWNER: duel/arms. Texture toolkit (value noise, height -> normal, data textures). Copied from
// src/weapons/textures.js, where these helpers are private and must stay untouched (DUEL.md D2).
import * as THREE from 'three';

// ---------------------------------------------------------------- noise
export function hash3(x, y, s) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
/** Tileable value noise on a period (px, py) lattice. */
export function vnoise(x, y, px, py, s) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const x0 = ((xi % px) + px) % px, x1 = (x0 + 1) % px, y0 = ((yi % py) + py) % py, y1 = (y0 + 1) % py;
  const a = hash3(x0, y0, s), b = hash3(x1, y0, s), c = hash3(x0, y1, s), d = hash3(x1, y1, s);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
/** Tileable fbm in [0,1]: u,v in [0,1), base frequency fx,fy (integers). */
export function fbm(u, v, fx, fy, oct, s, gain = 0.5) {
  let sum = 0, amp = 1, norm = 0;
  for (let o = 0; o < oct; o++) {
    const m = 1 << o;
    sum += amp * vnoise(u * fx * m, v * fy * m, fx * m, fy * m, s + o * 17);
    norm += amp; amp *= gain;
  }
  return sum / norm;
}
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mix = (a, b, t) => a + (b - a) * t;

// ---------------------------------------------------------------- builder
/**
 * paint(u, v, out) fills out = { r,g,b (albedo 0..1 linear-ish sRGB), h (height 0..1),
 * rough, metal, e (emissive mask 0..1, also in the red channel of rm) } for u,v in [0,1).
 */
export function buildSet(name, W, H, paint, { normalStrength = 2.0, emissive = false } = {}) {
  const N = W * H;
  const alb = new Uint8Array(N * 4), rm = new Uint8Array(N * 4), hgt = new Float32Array(N);
  const em = emissive ? new Uint8Array(N * 4) : null;
  const o = { r: 0, g: 0, b: 0, h: 0, rough: 0.5, metal: 0, e: 0 };
  for (let y = 0; y < H; y++) {
    const v = (y + 0.5) / H;
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W;
      o.e = 0;
      paint(u, v, o);
      const i = y * W + x;
      alb[i * 4] = clamp(o.r) * 255; alb[i * 4 + 1] = clamp(o.g) * 255; alb[i * 4 + 2] = clamp(o.b) * 255; alb[i * 4 + 3] = 255;
      rm[i * 4] = clamp(o.e) * 255; rm[i * 4 + 1] = clamp(o.rough) * 255; rm[i * 4 + 2] = clamp(o.metal) * 255; rm[i * 4 + 3] = 255;
      hgt[i] = o.h;
      if (em) { const e = clamp(o.e) * 255; em[i * 4] = e; em[i * 4 + 1] = e; em[i * 4 + 2] = e; em[i * 4 + 3] = 255; }
    }
  }
  // normal map from the (tiling) height field
  const nrm = new Uint8Array(N * 4);
  const k = normalStrength * (W / 256);
  for (let y = 0; y < H; y++) {
    const ym = ((y - 1 + H) % H) * W, yp = ((y + 1) % H) * W, y0 = y * W;
    for (let x = 0; x < W; x++) {
      const xm = (x - 1 + W) % W, xp = (x + 1) % W;
      const dx = (hgt[y0 + xp] - hgt[y0 + xm]) * k;
      const dy = (hgt[yp + x] - hgt[ym + x]) * k;
      const l = Math.hypot(dx, dy, 1);
      const i = (y0 + x) * 4;
      nrm[i] = (-dx / l * 0.5 + 0.5) * 255; nrm[i + 1] = (-dy / l * 0.5 + 0.5) * 255; nrm[i + 2] = (1 / l * 0.5 + 0.5) * 255; nrm[i + 3] = 255;
    }
  }
  const tex = (data, srgb) => {
    const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = 8;
    t.needsUpdate = true;
    t.name = name;
    return t;
  };
  return { name, map: tex(alb, true), normalMap: tex(nrm, false), rm: tex(rm, false), emissiveMap: em ? tex(em, true) : null, W, H };
}

