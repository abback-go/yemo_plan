// OWNER: lighting. Boot-time CPU bake of the light grid ("lgrid").
//
// Pure JS, deterministic, no THREE dependency. Pipeline:
//   1. occupancy: rasterise every static world triangle (no glass, no doors)
//      into a 0.5 m voxel grid (Uint8), plus a 1 m max-pooled copy.
//   2. fixtures: for every baked fixture (all anchors that are not a real
//      light) accumulate, per FINE cell (0.5 x 1 x 0.5 m), its irradiance with
//      a voxel-DDA visibility ray, plus a luminance-weighted direction.
//   3. coarse cells (1 x 2 x 1 m): sky visibility (16 cosine-weighted rays),
//      moon visibility (1 ray), and an occlusion-aware diffusion of ALL fire
//      light (baked + real) = warm bounce.
//   4. upsample coarse -> fine, add per-zone ambient floor, pack.
// Result arrays stay on the CPU for sampleAt().

const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

export class Occupancy {
  constructor(min, max, vox) {
    this.min = min; this.vox = vox; this.inv = 1 / vox;
    this.nx = Math.ceil((max[0] - min[0]) / vox);
    this.ny = Math.ceil((max[1] - min[1]) / vox);
    this.nz = Math.ceil((max[2] - min[2]) / vox);
    this.data = new Uint8Array(this.nx * this.ny * this.nz);
  }
  mark(x, y, z) {
    const i = Math.floor((x - this.min[0]) * this.inv), j = Math.floor((y - this.min[1]) * this.inv), k = Math.floor((z - this.min[2]) * this.inv);
    if (i < 0 || j < 0 || k < 0 || i >= this.nx || j >= this.ny || k >= this.nz) return;
    this.data[i + this.nx * (j + this.ny * k)] = 1;
  }
  at(i, j, k) {
    if (i < 0 || j < 0 || k < 0 || i >= this.nx || j >= this.ny || k >= this.nz) return 0;
    return this.data[i + this.nx * (j + this.ny * k)];
  }
  solidAt(x, y, z) {
    return this.at(Math.floor((x - this.min[0]) * this.inv), Math.floor((y - this.min[1]) * this.inv), Math.floor((z - this.min[2]) * this.inv));
  }
  /** Rasterise one triangle by dense barycentric sampling (spacing <= vox * 0.4). */
  triangle(ax, ay, az, bx, by, bz, cx, cy, cz) {
    const e1 = Math.hypot(bx - ax, by - ay, bz - az), e2 = Math.hypot(cx - ax, cy - ay, cz - az), e3 = Math.hypot(cx - bx, cy - by, cz - bz);
    const n = Math.max(1, Math.ceil(Math.max(e1, e2, e3) / (this.vox * 0.4)));
    const inv = 1 / n;
    for (let i = 0; i <= n; i++) {
      const u = i * inv;
      for (let j = 0; j <= n - i; j++) {
        const v = j * inv;
        this.mark(ax + (bx - ax) * u + (cx - ax) * v, ay + (by - ay) * u + (cy - ay) * v, az + (bz - az) * u + (cz - az) * v);
      }
    }
  }
  /** Max-pooled copy with voxels `f` times larger. */
  pooled(f) {
    const o = new Occupancy(this.min, [this.min[0] + this.nx * this.vox, this.min[1] + this.ny * this.vox, this.min[2] + this.nz * this.vox], this.vox * f);
    const { nx, ny, nz, data } = this;
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      if (!data[i + nx * (j + ny * k)]) continue;
      o.data[((i / f) | 0) + o.nx * (((j / f) | 0) + o.ny * ((k / f) | 0))] = 1;
    }
    return o;
  }
  /**
   * Visibility of segment a -> b (world). Voxel DDA. Occupied voxels within
   * `skip0` of a (start buried in a wall) and within `skip1` of b are ignored.
   * Returns 1 (clear) or 0 (blocked). maxLen caps the march (rays leaving the
   * grid are clear).
   */
  clear(ax, ay, az, bx, by, bz, skip0, skip1) {
    const inv = this.inv;
    let x = (ax - this.min[0]) * inv, y = (ay - this.min[1]) * inv, z = (az - this.min[2]) * inv;
    const dx = (bx - ax) * inv, dy = (by - ay) * inv, dz = (bz - az) * inv;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-6) return 1;
    const t0 = skip0 * inv / len, t1 = 1 - skip1 * inv / len;
    if (t1 <= t0) return 1;
    let i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
    const si = dx > 0 ? 1 : dx < 0 ? -1 : 0, sj = dy > 0 ? 1 : dy < 0 ? -1 : 0, sk = dz > 0 ? 1 : dz < 0 ? -1 : 0;
    const tdx = si ? Math.abs(1 / dx) : Infinity, tdy = sj ? Math.abs(1 / dy) : Infinity, tdz = sk ? Math.abs(1 / dz) : Infinity;
    let tmx = si > 0 ? (i + 1 - x) * tdx : si < 0 ? (x - i) * tdx : Infinity;
    let tmy = sj > 0 ? (j + 1 - y) * tdy : sj < 0 ? (y - j) * tdy : Infinity;
    let tmz = sk > 0 ? (k + 1 - z) * tdz : sk < 0 ? (z - k) * tdz : Infinity;
    const { nx, ny, nz, data } = this;
    let t = 0;
    // a start buried in geometry may tunnel out (up to skip0); once in free
    // space every occupied voxel blocks
    let buried = true;
    for (;;) {
      if (t >= t1) return 1;
      if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) {
        // outside: only clear if moving away from the grid on that axis
        if ((i < 0 && si <= 0) || (i >= nx && si >= 0) || (j < 0 && sj <= 0) || (j >= ny && sj >= 0) || (k < 0 && sk <= 0) || (k >= nz && sk >= 0)) return 1;
        buried = false;
      } else if (data[i + nx * (j + ny * k)]) {
        if (!buried || t >= t0) return 0;
      } else buried = false;
      if (tmx < tmy) {
        if (tmx < tmz) { t = tmx; tmx += tdx; i += si; } else { t = tmz; tmz += tdz; k += sk; }
      } else if (tmy < tmz) { t = tmy; tmy += tdy; j += sj; } else { t = tmz; tmz += tdz; k += sk; }
    }
  }
}

/** Grid description: min corner, cell size, counts. Cell centres at min + (i + .5) * cell. */
export function makeGrid(min, cell, n) {
  return { min, cell, n, count: n[0] * n[1] * n[2], size: [cell[0] * n[0], cell[1] * n[1], cell[2] * n[2]] };
}

/** Light attenuation used by the bake (matches three's punctual window). */
function atten(d, range, dmin) {
  const r = d / range;
  if (r >= 1) return 0;
  const w = 1 - r * r * r * r;
  const dd = Math.max(d, dmin);
  return (w * w) / (dd * dd);
}

/**
 * Fixture irradiance on the fine grid.
 * lights: [{ p:[x,y,z], c:[r,g,b] (colour * candela), range, dmin?, lobe?:[nx,ny,nz] }]
 */
export function bakeFixtures(occ, grid, lights) {
  const { min, cell, n } = grid;
  const N = grid.count;
  const E = new Float32Array(N * 3);
  const D = new Float32Array(N * 3);
  const W = new Float32Array(N);
  let rays = 0;
  for (const L of lights) {
    const [lx, ly, lz] = L.p, R = L.range, dmin = L.dmin ?? 0.6;
    const i0 = Math.max(0, Math.floor((lx - R - min[0]) / cell[0])), i1 = Math.min(n[0] - 1, Math.floor((lx + R - min[0]) / cell[0]));
    const j0 = Math.max(0, Math.floor((ly - R - min[1]) / cell[1])), j1 = Math.min(n[1] - 1, Math.floor((ly + R - min[1]) / cell[1]));
    const k0 = Math.max(0, Math.floor((lz - R - min[2]) / cell[2])), k1 = Math.min(n[2] - 1, Math.floor((lz + R - min[2]) / cell[2]));
    const lobe = L.lobe;
    const skipEnd = L.skipEnd ?? 0.45;
    for (let k = k0; k <= k1; k++) {
      const cz = min[2] + (k + 0.5) * cell[2];
      for (let j = j0; j <= j1; j++) {
        const cy = min[1] + (j + 0.5) * cell[1];
        for (let i = i0; i <= i1; i++) {
          const cx = min[0] + (i + 0.5) * cell[0];
          const dx = lx - cx, dy = ly - cy, dz = lz - cz;
          const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (d >= R) continue;
          let a = atten(d, R, dmin);
          if (lobe) {
            const cosv = -(lobe[0] * dx + lobe[1] * dy + lobe[2] * dz) / Math.max(d, 1e-4);
            if (cosv <= 0) continue;
            a *= cosv;
          }
          if (a < 1e-5) continue;
          rays++;
          if (!occ.clear(cx, cy, cz, lx, ly, lz, 0.6, skipEnd)) continue;
          const o = i + n[0] * (j + n[1] * k);
          const r = L.c[0] * a, g = L.c[1] * a, b = L.c[2] * a;
          E[o * 3] += r; E[o * 3 + 1] += g; E[o * 3 + 2] += b;
          const w = lum(r, g, b), id = w / Math.max(d, 1e-4);
          D[o * 3] += dx * id; D[o * 3 + 1] += dy * id; D[o * 3 + 2] += dz * id;
          W[o] += w;
        }
      }
    }
  }
  for (let o = 0; o < N; o++) {
    const w = W[o];
    if (w > 1e-6) { D[o * 3] /= w; D[o * 3 + 1] /= w; D[o * 3 + 2] /= w; }
  }
  return { E, D, rays };
}

/** Deterministic cosine-weighted hemisphere directions (golden spiral). */
function hemiDirs(count) {
  const out = [];
  const ga = Math.PI * (3 - Math.sqrt(5));
  for (let s = 0; s < count; s++) {
    const u = (s + 0.5) / count;
    const r = Math.sqrt(u), y = Math.sqrt(1 - u);
    const a = s * ga;
    out.push([Math.cos(a) * r, y, Math.sin(a) * r]);
  }
  return out;
}

/**
 * Coarse pass: sky visibility, moon visibility, and the source term for the
 * bounce (fine fixture irradiance averaged + real lights).
 */
export function bakeCoarse(occ1, coarse, { moonDir, skyRays = 16, skyLen = 40, realLights = [], fineE = null, fine = null }) {
  const { min, cell, n } = coarse;
  const N = coarse.count;
  const sky = new Float32Array(N), moon = new Float32Array(N), src = new Float32Array(N);
  const dirs = hemiDirs(skyRays);
  const mx = moonDir[0] * 90, my = moonDir[1] * 90, mz = moonDir[2] * 90;
  for (let k = 0; k < n[2]; k++) {
    const cz = min[2] + (k + 0.5) * cell[2];
    for (let j = 0; j < n[1]; j++) {
      const cy = min[1] + (j + 0.5) * cell[1];
      for (let i = 0; i < n[0]; i++) {
        const cx = min[0] + (i + 0.5) * cell[0];
        const o = i + n[0] * (j + n[1] * k);
        let v = 0;
        for (let s = 0; s < dirs.length; s++) {
          const d = dirs[s];
          v += occ1.clear(cx, cy, cz, cx + d[0] * skyLen, cy + d[1] * skyLen, cz + d[2] * skyLen, 0.9, 0);
        }
        sky[o] = v / dirs.length;
        moon[o] = occ1.clear(cx, cy, cz, cx + mx, cy + my, cz + mz, 0.9, 0);
        // real lights (full irradiance, visibility on the coarse occupancy)
        let s = 0;
        for (const L of realLights) {
          const dx = L.p[0] - cx, dy = L.p[1] - cy, dz = L.p[2] - cz;
          const dd = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (dd >= L.range) continue;
          const a = atten(dd, L.range, 1.0);
          if (a < 1e-5) continue;
          if (!occ1.clear(cx, cy, cz, L.p[0], L.p[1], L.p[2], 0.9, 0.9)) continue;
          s += lum(L.c[0], L.c[1], L.c[2]) * a;
        }
        src[o] = s;
      }
    }
  }
  // add the averaged fine fixture irradiance (fine cells nest 2 x 2 x 2 in a coarse cell)
  if (fineE && fine) {
    const fx = fine.n[0], fy = fine.n[1];
    for (let k = 0; k < fine.n[2]; k++) for (let j = 0; j < fine.n[1]; j++) for (let i = 0; i < fine.n[0]; i++) {
      const f = i + fx * (j + fy * k);
      const ci = i >> 1, cj = j >> 1, ck = k >> 1;
      if (ci >= n[0] || cj >= n[1] || ck >= n[2]) continue;
      src[ci + n[0] * (cj + n[1] * ck)] += lum(fineE[f * 3], fineE[f * 3 + 1], fineE[f * 3 + 2]) * 0.125;
    }
  }
  return { sky, moon, src };
}

/** Occlusion-aware diffusion (Jacobi) of a scalar field on the coarse grid. */
export function diffuse(field, coarse, solid, iterations = 6) {
  const { n } = coarse;
  const N = coarse.count;
  let a = Float32Array.from(field), b = new Float32Array(N);
  const sx = 1, sy = n[0], sz = n[0] * n[1];
  for (let it = 0; it < iterations; it++) {
    for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) {
      const o = i + n[0] * (j + n[1] * k);
      if (solid[o]) { b[o] = a[o]; continue; }
      let s = a[o] * 2, w = 2;
      if (i > 0 && !solid[o - sx]) { s += a[o - sx]; w++; }
      if (i < n[0] - 1 && !solid[o + sx]) { s += a[o + sx]; w++; }
      if (j > 0 && !solid[o - sy]) { s += a[o - sy]; w++; }
      if (j < n[1] - 1 && !solid[o + sy]) { s += a[o + sy]; w++; }
      if (k > 0 && !solid[o - sz]) { s += a[o - sz]; w++; }
      if (k < n[2] - 1 && !solid[o + sz]) { s += a[o + sz]; w++; }
      b[o] = s / w;
    }
    const t = a; a = b; b = t;
  }
  return a;
}

/** Trilinear sample of a scalar coarse field at world position (x,y,z). */
export function sampleScalar(field, g, x, y, z) {
  const fx = (x - g.min[0]) / g.cell[0] - 0.5, fy = (y - g.min[1]) / g.cell[1] - 0.5, fz = (z - g.min[2]) / g.cell[2] - 0.5;
  const i0 = Math.max(0, Math.min(g.n[0] - 1, Math.floor(fx))), j0 = Math.max(0, Math.min(g.n[1] - 1, Math.floor(fy))), k0 = Math.max(0, Math.min(g.n[2] - 1, Math.floor(fz)));
  const i1 = Math.min(g.n[0] - 1, i0 + 1), j1 = Math.min(g.n[1] - 1, j0 + 1), k1 = Math.min(g.n[2] - 1, k0 + 1);
  const tx = Math.max(0, Math.min(1, fx - i0)), ty = Math.max(0, Math.min(1, fy - j0)), tz = Math.max(0, Math.min(1, fz - k0));
  const at = (i, j, k) => field[i + g.n[0] * (j + g.n[1] * k)];
  const c00 = at(i0, j0, k0) * (1 - tx) + at(i1, j0, k0) * tx;
  const c10 = at(i0, j1, k0) * (1 - tx) + at(i1, j1, k0) * tx;
  const c01 = at(i0, j0, k1) * (1 - tx) + at(i1, j0, k1) * tx;
  const c11 = at(i0, j1, k1) * (1 - tx) + at(i1, j1, k1) * tx;
  return (c00 * (1 - ty) + c10 * ty) * (1 - tz) + (c01 * (1 - ty) + c11 * ty) * tz;
}

/** Trilinear sample of a vec-N interleaved field (writes into out[0..comp-1]). */
export function sampleVec(field, comp, g, x, y, z, out) {
  const fx = (x - g.min[0]) / g.cell[0] - 0.5, fy = (y - g.min[1]) / g.cell[1] - 0.5, fz = (z - g.min[2]) / g.cell[2] - 0.5;
  const i0 = Math.max(0, Math.min(g.n[0] - 1, Math.floor(fx))), j0 = Math.max(0, Math.min(g.n[1] - 1, Math.floor(fy))), k0 = Math.max(0, Math.min(g.n[2] - 1, Math.floor(fz)));
  const i1 = Math.min(g.n[0] - 1, i0 + 1), j1 = Math.min(g.n[1] - 1, j0 + 1), k1 = Math.min(g.n[2] - 1, k0 + 1);
  const tx = Math.max(0, Math.min(1, fx - i0)), ty = Math.max(0, Math.min(1, fy - j0)), tz = Math.max(0, Math.min(1, fz - k0));
  for (let c = 0; c < comp; c++) out[c] = 0;
  const corners = [[i0, j0, k0, (1 - tx) * (1 - ty) * (1 - tz)], [i1, j0, k0, tx * (1 - ty) * (1 - tz)], [i0, j1, k0, (1 - tx) * ty * (1 - tz)], [i1, j1, k0, tx * ty * (1 - tz)],
    [i0, j0, k1, (1 - tx) * (1 - ty) * tz], [i1, j0, k1, tx * (1 - ty) * tz], [i0, j1, k1, (1 - tx) * ty * tz], [i1, j1, k1, tx * ty * tz]];
  for (const [i, j, k, w] of corners) {
    if (w <= 0) continue;
    const o = (i + g.n[0] * (j + g.n[1] * k)) * comp;
    for (let c = 0; c < comp; c++) out[c] += field[o + c] * w;
  }
  return out;
}

export function insideGrid(g, x, y, z) {
  return x >= g.min[0] && y >= g.min[1] && z >= g.min[2] && x <= g.min[0] + g.size[0] && y <= g.min[1] + g.size[1] && z <= g.min[2] + g.size[2];
}
