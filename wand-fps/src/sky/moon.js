// OWNER: sky. Procedural moon surface, baked once at boot on the CPU.
//
// Near-side disc in orthographic projection (u, v ∈ [-1, 1]). The sphere
// point P = (u, v, √(1-u²-v²)) drives everything, so features foreshorten
// correctly toward the limb:
//   - highlands with 3D value-noise albedo variation
//   - maria: 17 noisy-edged basins laid out like the real near side (dark, smooth)
//   - ~1300 craters (steep power law, mostly rejected on maria): bowl + rim + apron,
//     bright rims, flooded floors inside maria, central peaks on the big ones
//   - four young ray craters with long bright ejecta rays
//   - shading: waxing-gibbous sun (phase angle ~27°), Lommel-Seeliger + Lambert
//     mix, 2D horizon march for crater shadows near the terminator, faint
//     earthshine on the night side, mild limb darkening
// Output: RGBA8, r = sqrt(radiance / RMAX), g = mare mask, b = 0, a = disc
// coverage. Mipmapped (the disc is drawn at ~40-90 px).
import * as THREE from 'three';
import { rngFor } from '../engine/rng.js';

const RMAX = 1.25;

function makeNoise3(rng) {
  const P = new Uint8Array(512);
  const perm = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
  for (let i = 0; i < 512; i++) P[i] = perm[i & 255];
  const V = new Float32Array(256);
  for (let i = 0; i < 256; i++) V[i] = rng.next();
  const h = (x, y, z) => V[P[P[P[x & 255] + (y & 255)] + (z & 255)]];
  const s = (t) => t * t * (3 - 2 * t);
  return function n3(x, y, z) {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const xf = s(x - xi), yf = s(y - yi), zf = s(z - zi);
    const l = (a, b, t) => a + (b - a) * t;
    return l(
      l(l(h(xi, yi, zi), h(xi + 1, yi, zi), xf), l(h(xi, yi + 1, zi), h(xi + 1, yi + 1, zi), xf), yf),
      l(l(h(xi, yi, zi + 1), h(xi + 1, yi, zi + 1), xf), l(h(xi, yi + 1, zi + 1), h(xi + 1, yi + 1, zi + 1), xf), yf),
      zf,
    );
  };
}

function randomOnHemisphere(rng, zMin) {
  for (;;) {
    const x = rng.next() * 2 - 1, y = rng.next() * 2 - 1, z = rng.next() * 2 - 1;
    const l = Math.hypot(x, y, z);
    if (l < 0.05 || l > 1) continue;
    if (z / l < zMin) continue;
    return [x / l, y / l, z / l];
  }
}

/**
 * Bake the moon texture. Returns { texture, size }.
 * @param {number} N texture size (power of two)
 */
export function bakeMoon(N = 512) {
  const rng = rngFor('sky:moon');
  const n3 = makeNoise3(rng);
  const fbm = (x, y, z, o = 4) => { let s = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { s += a * n3(x * f, y * f, z * f); f *= 2.03; a *= 0.5; } return s / (1 - Math.pow(0.5, o)); };
  const NN = N * N;
  const H = new Float32Array(NN);     // relief height (sphere radius units)
  const A = new Float32Array(NN);     // albedo
  const M = new Float32Array(NN);     // mare mask
  const PX = new Float32Array(NN * 3);
  const inside = new Uint8Array(NN);
  const step = 2 / N;
  // ---------------------------------------------------------------- maria + highlands
  // Layout loosely follows the real near side (a natural object, so the familiar
  // "face" is what makes it read as *the* moon): big dark plains on the left half,
  // a chain of round basins across the top-right, bright cratered southern uplands.
  const basins = [
    // [u, v, angular radius, strength, albedo tint]
    [-0.58, 0.10, 0.34, 1.0, 1.0],   // western ocean (three blobs)
    [-0.62, -0.18, 0.24, 0.95, 1.02],
    [-0.45, 0.38, 0.22, 0.95, 1.0],
    [-0.30, 0.52, 0.30, 1.0, 0.97],  // big northern basin
    [-0.02, 0.80, 0.12, 0.8, 1.05],  // northern band
    [0.22, 0.82, 0.10, 0.75, 1.05],
    [-0.28, 0.80, 0.10, 0.75, 1.05],
    [0.26, 0.45, 0.17, 1.0, 1.08],   // serene basin (lighter)
    [0.42, 0.14, 0.21, 1.0, 0.9],    // tranquil basin (darkest)
    [0.76, 0.30, 0.11, 1.0, 0.94],   // crisis basin (isolated)
    [0.62, -0.16, 0.14, 0.9, 1.0],
    [0.42, -0.30, 0.09, 0.85, 1.0],
    [-0.16, -0.34, 0.17, 0.9, 1.04],
    [-0.30, -0.12, 0.12, 0.85, 1.02],
    [-0.54, -0.42, 0.09, 0.9, 1.0],
    [0.06, 0.20, 0.07, 0.75, 1.0],
    [0.12, 0.34, 0.06, 0.7, 1.0],
  ].map(([u, v, r, s, t]) => { const z = Math.sqrt(Math.max(0.02, 1 - u * u - v * v)); const l = Math.hypot(u, v, z); return [[u / l, v / l, z / l], r, s, t]; });
  function mareAt(u, v, z) {
    const edge = (fbm(u * 6 + 11, v * 6, z * 6, 4) - 0.5) * 0.55 + (fbm(u * 19, v * 19 + 3, z * 19, 2) - 0.5) * 0.18;
    let m = 0, tint = 1;
    for (const [c, rad, s, t] of basins) {
      const ang = Math.acos(Math.min(1, u * c[0] + v * c[1] + z * c[2]));
      const k = (1 - smooth(rad * 0.7, rad * 1.1, ang + edge * rad)) * s;
      if (k > m) { m = k; tint = t; }
    }
    return [m, tint];
  }
  for (let j = 0; j < N; j++) {
    const v = (j + 0.5) * step - 1;
    for (let i = 0; i < N; i++) {
      const u = (i + 0.5) * step - 1;
      const o = j * N + i;
      const r2 = u * u + v * v;
      if (r2 >= 1.0) continue;
      inside[o] = 1;
      const z = Math.sqrt(1 - r2);
      PX[o * 3] = u; PX[o * 3 + 1] = v; PX[o * 3 + 2] = z;
      const [mare, tint] = mareAt(u, v, z);
      M[o] = mare;
      const hl = 0.80 + 0.22 * (fbm(u * 7, v * 7, z * 7, 4) - 0.5) + 0.12 * (fbm(u * 27, v * 27, z * 27, 3) - 0.5);
      const ml = (0.40 + 0.10 * (fbm(u * 5 + 4, v * 5, z * 5, 3) - 0.5) + 0.05 * (fbm(u * 21, v * 21 + 9, z * 21, 2) - 0.5)) * tint;
      A[o] = hl + (ml - hl) * mare;
      H[o] = 0.003 * (fbm(u * 12, v * 12, z * 12, 4) - 0.5) * (1 - 0.85 * mare) - 0.0015 * mare;
    }
  }
  // ---------------------------------------------------------------- craters
  // Steep power law: a carpet of tiny pits (mottling at display size), a few
  // dozen medium walled plains, a handful of big ones. Maria are young and
  // smooth, so most craters landing there are rejected.
  const craters = [];
  for (let k = 0; k < 2200 && craters.length < 1300; k++) {
    const d = randomOnHemisphere(rng, -0.05);
    const t = rng.next();
    const rad = 0.0035 + 0.085 * Math.pow(t, 7);
    const [m] = mareAt(d[0], d[1], d[2]);
    if (rng.next() < m * 0.85) continue;
    const age = rng.next();
    craters.push({ d, rad, age, peak: rad > 0.04 });
  }
  // young ray craters (southern upland "bullseye", western ocean pair, eastern one)
  const rays = [
    { d: [-0.14, -0.70, 0.70], rad: 0.026, age: 0, peak: true, rays: 1.0 },
    { d: [-0.33, 0.17, 0.93], rad: 0.028, age: 0.05, peak: true, rays: 0.55 },
    { d: [-0.60, 0.13, 0.79], rad: 0.014, age: 0, peak: false, rays: 0.4 },
    { d: [0.66, 0.05, 0.75], rad: 0.012, age: 0, peak: false, rays: 0.3 },
  ].map((c) => { const l = Math.hypot(...c.d); c.d = c.d.map((x) => x / l); return c; });
  craters.push(...rays);
  for (const c of craters) {
    const [cx, cy, cz] = c.d;
    const reach = c.rays ? 0.95 : c.rad * 2.6;
    const r0 = Math.min(1, reach * 1.15);
    const i0 = Math.max(0, Math.floor(((cx - r0) + 1) / step)), i1 = Math.min(N - 1, Math.ceil(((cx + r0) + 1) / step));
    const j0 = Math.max(0, Math.floor(((cy - r0) + 1) / step)), j1 = Math.min(N - 1, Math.ceil(((cy + r0) + 1) / step));
    const depth = c.rad * (0.16 + 0.06 * (1 - c.age));
    const fresh = Math.max(0, 1 - c.age * 1.6);
    const rayN = 12 + Math.floor(rng.next() * 8);
    const rayPh = Array.from({ length: rayN }, () => [rng.next() * Math.PI * 2, 0.35 + rng.next() * 0.9, 0.025 + rng.next() * 0.04]);
    let tx = -cy, ty = cx, tz = 0;
    const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
    const bx = cy * tz - cz * ty, by = cz * tx - cx * tz, bz = cx * ty - cy * tx;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const o = j * N + i;
        if (!inside[o]) continue;
        const px = PX[o * 3], py = PX[o * 3 + 1], pz = PX[o * 3 + 2];
        const dot = px * cx + py * cy + pz * cz;
        if (dot < 0.2) continue;
        const ang = Math.acos(Math.min(1, dot));
        const s = ang / c.rad;
        if (!c.rays && s > 2.6) continue;
        let h = 0, al = 0;
        if (s < 1) {
          // flat-ish floor, steep inner wall
          let bowl = -depth * (1 - Math.pow(s, 2.6));
          bowl *= 1 - 0.6 * M[o] * c.age;          // flooded floors
          h += bowl;
          if (c.peak && s < 0.2) h += depth * 0.3 * (1 - s / 0.2);
          al += -0.06 * (1 - fresh) * (1 - s * s) + 0.10 * fresh * smooth(0.5, 0.95, s);
        }
        // asymmetric rim: steep inside, long gentle apron outside
        const rim = s < 1 ? Math.exp(-(((1 - s) / 0.13) ** 2)) : Math.exp(-(s - 1) / 0.28);
        h += depth * 0.32 * rim;
        al += rim * (0.02 + 0.07 * fresh);
        if (s > 1) al += 0.07 * fresh * Math.exp(-(s - 1) * 1.6);
        if (c.rays && s > 0.9) {
          const qx = px - cx * dot, qy = py - cy * dot, qz = pz - cz * dot;
          const az = Math.atan2(qx * bx + qy * by + qz * bz, qx * tx + qy * ty + qz * tz);
          let ray = 0;
          for (const [ph, len, w] of rayPh) {
            const da = Math.abs(((az - ph + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
            ray = Math.max(ray, Math.exp(-((da / (w * (1 + s * 0.03))) ** 2)) * Math.exp(-ang / (len * 0.6)));
          }
          al += ray * 0.28 * c.rays * smooth(0.9, 1.8, s);
          al += 0.16 * c.rays * Math.exp(-(s - 1) * 0.9);   // bright halo
        }
        H[o] += h;
        A[o] += al;
      }
    }
  }
  // ---------------------------------------------------------------- shading
  // sun direction in the moon frame (+z toward the viewer): waxing gibbous lit from +u
  const phase = 0.48;          // rad (~27°)
  const L = [Math.sin(phase), 0.12, Math.cos(phase)];
  { const l = Math.hypot(...L); L[0] /= l; L[1] /= l; L[2] /= l; }
  const data = new Uint8Array(NN * 4);
  const hAt = (i, j) => H[Math.min(N - 1, Math.max(0, j)) * N + Math.min(N - 1, Math.max(0, i))];
  // shadow march direction in texture space = sun projected on the disc
  const sl = Math.hypot(L[0], L[1]);
  const sdx = L[0] / sl, sdy = L[1] / sl;
  const kN = 1 / step;     // height gradient scale (heights are in radius units, texel = step)
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const o = j * N + i;
      if (!inside[o]) continue;
      const px = PX[o * 3], py = PX[o * 3 + 1], pz = PX[o * 3 + 2];
      // perturbed normal: sphere normal minus height gradient (in the disc plane, foreshortening-aware)
      const gx = (hAt(i + 1, j) - hAt(i - 1, j)) * 0.5 * kN;
      const gy = (hAt(i, j + 1) - hAt(i, j - 1)) * 0.5 * kN;
      let nx = px - gx * pz * 1.3, ny = py - gy * pz * 1.3, nz = pz;
      const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
      const mu0 = nx * L[0] + ny * L[1] + nz * L[2];
      const mu = Math.max(nz, 1e-3);
      let lit = 0;
      if (mu0 > 0) {
        const ls = mu0 / (mu0 + mu);
        lit = ls * 1.55 * 0.72 + mu0 * 0.28;
        // crater shadows near the terminator: march toward the sun across the height field
        const sphereMu0 = px * L[0] + py * L[1] + pz * L[2];
        if (sphereMu0 < 0.3) {
          const tanE = Math.max(0.02, sphereMu0) / Math.sqrt(Math.max(1e-4, 1 - sphereMu0 * sphereMu0));
          const h0 = H[o];
          let shade = 1;
          for (let s = 1; s <= 16; s++) {
            const di = Math.round(i + sdx * s * 1.5), dj = Math.round(j + sdy * s * 1.5);
            if (di < 0 || dj < 0 || di >= N || dj >= N || !inside[dj * N + di]) break;
            const rise = H[dj * N + di] - h0 - tanE * s * 1.5 * step;
            if (rise > 0) { shade = Math.min(shade, Math.max(0, 1 - rise / (step * 0.6))); if (shade <= 0) break; }
          }
          lit *= shade;
        }
      }
      // limb darkening (artistic, the request asks for it) + earthshine on the night side
      const limb = 0.72 + 0.28 * Math.pow(mu, 0.55);
      const earth = 0.035 * (0.55 + 0.45 * mu);
      const rad = Math.max(0, A[o]) * (lit * limb + earth);
      // anti-aliased disc edge
      const rr = Math.hypot(px, py);
      const cov = Math.min(1, Math.max(0, (1 - rr) / (step * 1.2)));
      data[o * 4] = Math.round(255 * Math.sqrt(Math.min(1, rad / RMAX)));
      data[o * 4 + 1] = Math.round(255 * M[o]);
      data[o * 4 + 2] = 0;
      data[o * 4 + 3] = Math.round(255 * cov);
    }
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 1;
  tex.needsUpdate = true;
  return { texture: tex, size: N, rmax: RMAX };
}

function smooth(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
