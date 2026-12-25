// OWNER: duel/arms. What the sword mirrors: a black hall with tall violet windows and two rows of
// torches, authored for polished metal. Silver is only what it mirrors, so the picture needs both ends:
// nearly nothing in the vault and between the piers, and narrow, strong lights that run along the steel
// as streaks when it turns. One small PMREM, made once at boot.
import * as THREE from 'three';
import { fbm, vnoise, clamp, smooth, mix } from './tex.js';

const TAU = Math.PI * 2;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function buildHallEnvironment(renderer) {
  const W = 512, H = 256, data = new Uint16Array(W * H * 4), half = THREE.DataUtils.toHalfFloat;
  // windows: [azimuth, half width, elevation from, to, strength] (rad)
  const WIN = [];
  for (let i = 0; i < 5; i++) WIN.push([-Math.PI / 2 + (i - 2) * 0.17, 0.045, 0.16, 0.95 - 0.13 * Math.abs(i - 2), 5]);           // north end, five lancets
  for (const s of [0, Math.PI]) for (let i = 0; i < 6; i++) WIN.push([s + (i - 2.5) * 0.36, 0.05, 0.42, 0.86, 2.4]);                   // clerestory both sides
  const LAMP = [];
  for (const a of [-Math.PI / 2, Math.PI / 2]) for (let i = 0; i < 4; i++) LAMP.push([a + (i % 2 ? 0.05 : -0.05) * i, 0.38 + 0.2 * i, 0.055 + 0.03 * i, 13]);
  for (let i = 0; i < 10; i++) LAMP.push([(i / 10) * TAU + 0.2, 0.06 + 0.03 * (i % 3), 0.03, 13]);                                    // wall torches
  for (let j = 0; j < H; j++) {
    const lat = ((j + 0.5) / H - 0.5) * Math.PI, sy = Math.sin(lat);
    for (let i = 0; i < W; i++) {
      const phi = ((i + 0.5) / W - 0.5) * TAU;
      let r, g, b;
      if (sy >= 0) { const k = Math.pow(sy, 0.6); r = mix(0.022, 0.003, k); g = mix(0.022, 0.004, k); b = mix(0.032, 0.010, k); }
      else { const k = clamp(-sy * 2.4); r = mix(0.034, 0.005, k); g = mix(0.022, 0.004, k); b = mix(0.017, 0.005, k); }
      // piers and arches: slow light and dark round the hall
      const pier = smooth(0.35, 0.8, Math.abs(Math.sin(phi * 7))) * smooth(0.95, 0.2, Math.abs(lat));
      r *= 1 - 0.55 * pier; g *= 1 - 0.55 * pier; b *= 1 - 0.5 * pier;
      for (const [a, w, e0, e1, s] of WIN) {
        const d = Math.abs(wrap(phi - a)); if (d > w * 1.6) continue;
        const k = s * smooth(w, w * 0.8, d) * smooth(e0 - 0.02, e0 + 0.02, lat) * smooth(e1 + 0.03, e1 - 0.05, lat);
        r += k * 0.50; g += k * 0.58; b += k * 1.1;
      }
      for (const [a, e, rad, s] of LAMP) {
        const da = wrap(phi - a) * Math.cos(e), de = lat - e, d2 = da * da * 0.35 + de * de * 3.2, q = rad * rad;
        const k = s * Math.exp(-d2 / q) + s * 0.010 * Math.exp(-d2 / (q * 14));
        r += k; g += k * 0.6; b += k * 0.27;
      }
      const o = (j * W + i) * 4;
      data[o] = half(r); data[o + 1] = half(g); data[o + 2] = half(b); data[o + 3] = half(1);
    }
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.mapping = THREE.EquirectangularReflectionMapping; tex.colorSpace = THREE.LinearSRGBColorSpace;
  tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
  const pm = new THREE.PMREMGenerator(renderer), rt = pm.fromEquirectangular(tex);
  pm.dispose(); tex.dispose();
  return rt.texture;
}

/** Fine wear for the metal: G = roughness multiplier (hairline polish marks along v, soft patches). */
export function buildWear(seed, size = 256) {
  const d = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + 0.5) / size, v = (y + 0.5) / size;
    const hair = fbm(u, v, 72, 3, 2, seed), patch = fbm(u, v, 5, 5, 3, seed + 5), nick = smooth(0.8, 0.95, vnoise(u * 40, v * 9, 40, 9, seed + 11));
    const w = clamp(0.36 + 0.2 * (hair - 0.5) + 0.34 * (patch - 0.5) + 0.25 * nick);
    d.set([255, Math.round(w * 255), 255, 255], (y * size + x) * 4);
  }
  const t = new THREE.DataTexture(d, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.name = 'duel_wear'; t.needsUpdate = true;
  return t;
}
