// World grime map (materials-r1). One RGBA half-float 2D texture, 0.5 m texels
// in XZ, built once in start() from data the world already has (nav nodes,
// light anchors, static colliders) — no extra geometry, no new programs.
// The triplanar shader (shaders.js) reads it to place world-space aging:
//
//   block A  r = floor height under this XZ (lowest walkable level, m)
//            g = sky exposure 0..1 (nav nodes ray-cast upward)
//            b = soot amount 0..1 (wall torches / sconces, plume footprint)
//            a = soot source height (flame y, m)
//   block B  r = foot traffic 0..1 (nav paths between the mission's key points)
//            g = wall proximity 0..1 (floor/wall junction grime)
//            b = lawn coverage 0..1 (grass / moss meshes, 3x3 supersampled)
//            a = lawn top height (m), so only surfaces at that level take the spill
//
// Two regions live in the same texture: the level (world.minimap bounds) and
// the private materials showcase at x = -600 (filled by fillShowcase()).
// Everything is deterministic (no rng needed: pure geometry queries).
import * as THREE from 'three';

const RES = 0.5;                     // metres per texel
const SHOW = { x0: -8, z0: -11, x1: 11, z1: 11 };   // showcase region, local to its origin

const toHalf = THREE.DataUtils.toHalfFloat;

/**
 * Rasterise the up-facing triangles of the given meshes into a coverage grid
 * (3x3 samples per texel) and keep the highest top per texel.
 * grid: { x0, z0, nx, nz } (texel centres at x0 + (i + 0.5) * RES), offset: world -> grid space.
 */
function rasterLawn(meshes, grid, cov, top, ox = 0, oz = 0) {
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const SS = 3, inv = 1 / (SS * SS);
  const hit = new Uint8Array(SS * SS);
  for (const mesh of meshes) {
    const g = mesh.geometry, pos = g && g.attributes.position;
    if (!pos) continue;
    mesh.updateMatrixWorld(true);
    const idx = g.index, triCount = idx ? idx.count / 3 : pos.count / 3;
    for (let t = 0; t < triCount; t++) {
      const i0 = idx ? idx.getX(t * 3) : t * 3, i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
      a.fromBufferAttribute(pos, i0).applyMatrix4(mesh.matrixWorld); b.fromBufferAttribute(pos, i1).applyMatrix4(mesh.matrixWorld); c.fromBufferAttribute(pos, i2).applyMatrix4(mesh.matrixWorld);
      // up-facing only (normal.y > 0.7, either winding)
      const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
      const nx_ = uy * vz - uz * vy, ny_ = uz * vx - ux * vz, nz_ = ux * vy - uy * vx, nl = Math.hypot(nx_, ny_, nz_);
      if (nl < 1e-9 || Math.abs(ny_) / nl < 0.7) continue;
      const ax = a.x - ox, az = a.z - oz, bx = b.x - ox, bz = b.z - oz, cx_ = c.x - ox, cz_ = c.z - oz;
      const ty = Math.max(a.y, b.y, c.y);
      const i0r = Math.max(0, Math.floor((Math.min(ax, bx, cx_) - grid.x0) / RES)), i1r = Math.min(grid.nx - 1, Math.floor((Math.max(ax, bx, cx_) - grid.x0) / RES));
      const j0r = Math.max(0, Math.floor((Math.min(az, bz, cz_) - grid.z0) / RES)), j1r = Math.min(grid.nz - 1, Math.floor((Math.max(az, bz, cz_) - grid.z0) / RES));
      const d = (bz - cz_) * (ax - cx_) + (cx_ - bx) * (az - cz_);
      if (Math.abs(d) < 1e-12) continue;
      for (let j = j0r; j <= j1r; j++) for (let i = i0r; i <= i1r; i++) {
        let n = 0;
        for (let sj = 0; sj < SS; sj++) for (let si = 0; si < SS; si++) {
          const px = grid.x0 + (i + (si + 0.5) / SS) * RES, pz = grid.z0 + (j + (sj + 0.5) / SS) * RES;
          const l1 = ((bz - cz_) * (px - cx_) + (cx_ - bx) * (pz - cz_)) / d, l2 = ((cz_ - az) * (px - cx_) + (ax - cx_) * (pz - cz_)) / d;
          if (l1 >= 0 && l2 >= 0 && l1 + l2 <= 1) n++;
        }
        if (!n) continue;
        const k = j * grid.nx + i;
        cov[k] = Math.min(1, cov[k] + n * inv);
        if (ty > top[k] || top[k] === -1000) top[k] = ty;
      }
    }
  }
}

/** Meshes of the given materials under root (whole scene by default). */
function meshesOf(root, mats) {
  const out = [];
  if (!root || !mats || !mats.length) return out;
  root.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && mats.includes(o.material)) out.push(o); });
  return out;
}

export function createGrimeMap() {
  // texture is allocated lazily (size depends on world bounds) but the uniform
  // objects exist from the start so materials can share them.
  const uniforms = {
    tpGrimeMap: { value: null },
    tpGrimeW: { value: new THREE.Vector4(0, 0, 1 / RES, 0) },        // world: minX, minZ, 1/res, enabled
    tpGrimeT: { value: new THREE.Vector4(1, 1, 1, 1) },               // 1/TW, 1/TH, nx, nz
    tpGrimeS: { value: new THREE.Vector4(0, 0, 0, 0) },               // showcase: minX, minZ, enabled, rowOffset
    tpGrimeS2: { value: new THREE.Vector4(1, 1, 0, 0) },              // showcase: sx, sz
  };
  // placeholder 1x1 so the sampler is valid before start()
  const ph = new Uint16Array([toHalf(-1000), toHalf(1), 0, toHalf(-1000)]);
  const placeholder = new THREE.DataTexture(ph, 1, 1, THREE.RGBAFormat, THREE.HalfFloatType);
  placeholder.needsUpdate = true;
  uniforms.tpGrimeMap.value = placeholder;

  let tex = null, data = null, TW = 1, TH = 1, nx = 0, nz = 0, sx = 0, sz = 0;
  const stats = { ms: 0, texels: 0, nodes: 0, torches: 0, paths: 0, solidQueries: 0 };

  function put(block, i, j, A, B) {
    // block 0 = world, 1 = showcase
    const ox = 0, oy = block === 0 ? 0 : nz + 2;
    const bw = block === 0 ? nx : sx;
    const pa = ((oy + j) * TW + ox + i) * 4, pb = ((oy + j) * TW + ox + bw + 2 + i) * 4;
    data[pa] = toHalf(A[0]); data[pa + 1] = toHalf(A[1]); data[pa + 2] = toHalf(A[2]); data[pa + 3] = toHalf(A[3]);
    data[pb] = toHalf(B[0]); data[pb + 1] = toHalf(B[1]); data[pb + 2] = toHalf(B[2]); data[pb + 3] = toHalf(B[3]);
  }

  function allocate(bounds) {
    nx = Math.ceil((bounds.maxX - bounds.minX) / RES);
    nz = Math.ceil((bounds.maxZ - bounds.minZ) / RES);
    sx = Math.ceil((SHOW.x1 - SHOW.x0) / RES);
    sz = Math.ceil((SHOW.z1 - SHOW.z0) / RES);
    TW = Math.max(2 * nx + 2, 2 * sx + 2);
    TH = nz + 2 + sz;
    data = new Uint16Array(TW * TH * 4);
    // defaults: open ground at y 0 (A), nothing in B
    const dA = [toHalf(-1000), toHalf(1), 0, toHalf(-1000)];
    for (let i = 0; i < TW * TH; i++) { data[i * 4] = dA[0]; data[i * 4 + 1] = dA[1]; data[i * 4 + 2] = dA[2]; data[i * 4 + 3] = dA[3]; }
    tex = new THREE.DataTexture(data, TW, TH, THREE.RGBAFormat, THREE.HalfFloatType);
    tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = false; tex.flipY = false; tex.unpackAlignment = 8;
    tex.name = 'materials:grime';
    uniforms.tpGrimeMap.value = tex;
    uniforms.tpGrimeW.value.set(bounds.minX, bounds.minZ, 1 / RES, 1);
    uniforms.tpGrimeT.value.set(1 / TW, 1 / TH, nx, nz);
    uniforms.tpGrimeS2.value.set(sx, sz, 0, 0);
  }

  /** Build the level block from ctx.world / ctx.physics. Safe without a world. */
  function build(ctx, { lawn = [] } = {}, now = () => 0) {
    const W = ctx.world;
    const t0 = now();
    const b0 = W?.minimap?.bounds || { minX: -34, maxX: 34, minZ: -102, maxZ: 58 };
    const bounds = { minX: b0.minX - 4, maxX: b0.maxX + 4, minZ: b0.minZ - 4, maxZ: b0.maxZ + 4 };
    allocate(bounds);
    if (!W || !W.nav || !W.nav.nodes || !W.nav.nodes.length) { tex.needsUpdate = true; return; }
    const N = nx * nz;
    stats.texels = N;
    const cx = (i) => bounds.minX + (i + 0.5) * RES, cz = (j) => bounds.minZ + (j + 0.5) * RES;

    // ---- nav node hash (2 m cells)
    const nodes = W.nav.nodes;
    stats.nodes = nodes.length;
    const HC = 2, hx0 = bounds.minX, hz0 = bounds.minZ;
    const hnx = Math.ceil((bounds.maxX - bounds.minX) / HC), hnz = Math.ceil((bounds.maxZ - bounds.minZ) / HC);
    const cells = new Array(hnx * hnz);
    for (const n of nodes) {
      const i = Math.floor((n.position.x - hx0) / HC), j = Math.floor((n.position.z - hz0) / HC);
      if (i < 0 || j < 0 || i >= hnx || j >= hnz) continue;
      const k = j * hnx + i; (cells[k] || (cells[k] = [])).push(n);
    }
    const near = (x, z, r, fn) => {
      const i0 = Math.max(0, Math.floor((x - r - hx0) / HC)), i1 = Math.min(hnx - 1, Math.floor((x + r - hx0) / HC));
      const j0 = Math.max(0, Math.floor((z - r - hz0) / HC)), j1 = Math.min(hnz - 1, Math.floor((z + r - hz0) / HC));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const c = cells[j * hnx + i]; if (!c) continue;
        for (const n of c) { const dx = n.position.x - x, dz = n.position.z - z, d2 = dx * dx + dz * dz; if (d2 <= r * r) fn(n, d2); }
      }
    };

    // ---- sky exposure per node (one upward ray each)
    const P = ctx.physics;
    const up = new THREE.Vector3(0, 1, 0), o = new THREE.Vector3();
    const expo = new Float32Array(nodes.length).fill(1);
    if (P && P.raycast) {
      for (const n of nodes) {
        o.set(n.position.x, n.position.y + 1.2, n.position.z);
        const hit = P.raycast(o, up, 90, { statics: true, hitboxes: false });
        expo[n.id] = hit ? 0 : 1;
      }
    }

    // ---- floor height + exposure per texel
    const floor = new Float32Array(N).fill(NaN), ex = new Float32Array(N).fill(NaN);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x = cx(i), z = cz(j), k = j * nx + i;
      let mn = Infinity, ws = 0, es = 0;
      near(x, z, 1.4, (n, d2) => { if (n.position.y < mn) mn = n.position.y; const w = Math.exp(-d2 / (2 * 0.8 * 0.8)); ws += w; es += w * expo[n.id]; });
      if (mn === Infinity) near(x, z, 2.6, (n, d2) => { if (n.position.y < mn) mn = n.position.y; const w = Math.exp(-d2 / 2); ws += w; es += w * expo[n.id]; });
      if (mn !== Infinity) { floor[k] = mn; ex[k] = es / Math.max(ws, 1e-6); }
    }
    // dilate known values into walls (3 texels), then default the rest to open ground
    for (let it = 0; it < 3; it++) {
      const f2 = Float32Array.from(floor), e2 = Float32Array.from(ex);
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const k = j * nx + i; if (!Number.isNaN(floor[k])) continue;
        let mn = Infinity, es = 0, c = 0;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
          const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue;
          const kk = jj * nx + ii; if (Number.isNaN(floor[kk])) continue;
          if (floor[kk] < mn) mn = floor[kk]; es += ex[kk]; c++;
        }
        if (c) { f2[k] = mn; e2[k] = es / c; }
      }
      floor.set(f2); ex.set(e2);
    }
    for (let k = 0; k < N; k++) if (Number.isNaN(floor[k])) { floor[k] = 0; ex[k] = 1; }

    // ---- soot from wall-mounted fire (plume footprint around the flame)
    const soot = new Float32Array(N), sootY = new Float32Array(N).fill(-1000), sootD = new Float32Array(N).fill(1e9);
    const fires = (W.lightAnchors || []).filter((a) => a.type === 'torch' || a.type === 'sconce');
    stats.torches = fires.length;
    for (const a of fires) {
      const nn = a.normal ? (Array.isArray(a.normal) ? a.normal : [a.normal.x, a.normal.y, a.normal.z]) : [0, 0, 0];
      const fx = a.position.x + nn[0] * 0.1, fz = a.position.z + nn[2] * 0.1;
      const R = 1.8, i0 = Math.max(0, Math.floor((fx - R - bounds.minX) / RES)), i1 = Math.min(nx - 1, Math.floor((fx + R - bounds.minX) / RES));
      const j0 = Math.max(0, Math.floor((fz - R - bounds.minZ) / RES)), j1 = Math.min(nz - 1, Math.floor((fz + R - bounds.minZ) / RES));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const k = j * nx + i, dx = cx(i) - fx, dz = cz(j) - fz, d2 = dx * dx + dz * dz;
        const s = Math.exp(-d2 / (2 * 0.38 * 0.38));
        if (d2 < sootD[k]) { sootD[k] = d2; sootY[k] = a.position.y; }
        if (s > soot[k]) soot[k] = s;
      }
    }

    // ---- foot traffic: nav paths along the mission route + cross links
    const traffic = new Float32Array(N);
    const sp = W.spawns || {};
    const route = ['escape_bridge', 'courtyard_gate', 'courtyard_patrol_4', 'courtyard_portal', 'cloister_walk_s', 'cloister_walk_e',
      'library_main_doors', 'library_main_inside', 'library_dais', 'player_escape', 'library_west_inside', 'library_west_door',
      'escape_passage_north', 'escape_scriptorium', 'escape_passage_ambush', 'escape_cloister_sw', 'cloister_walk_w', 'escape_courtyard_nw',
      'escape_courtyard_gate_w', 'courtyard_gate'];
    const links = [['courtyard_patrol_1', 'courtyard_patrol_2'], ['courtyard_loggia', 'courtyard_portal'], ['escape_courtyard_gate_e', 'courtyard_patrol_3'],
      ['cloister_walk_n', 'cloister_walk_e'], ['cloister_walk_n', 'cloister_walk_w'], ['library_stairs_east', 'library_main_inside'],
      ['library_stairs_west', 'library_dais'], ['library_gallery_east', 'library_gallery_west']];
    const pairs = [];
    for (let i = 0; i + 1 < route.length; i++) pairs.push([route[i], route[i + 1]]);
    pairs.push(...links);
    const seg = (a, b) => {
      const fy = Math.min(a.y, b.y), R = 1.5;
      const x0 = Math.min(a.x, b.x) - R, x1 = Math.max(a.x, b.x) + R, z0 = Math.min(a.z, b.z) - R, z1 = Math.max(a.z, b.z) + R;
      const i0 = Math.max(0, Math.floor((x0 - bounds.minX) / RES)), i1 = Math.min(nx - 1, Math.floor((x1 - bounds.minX) / RES));
      const j0 = Math.max(0, Math.floor((z0 - bounds.minZ) / RES)), j1 = Math.min(nz - 1, Math.floor((z1 - bounds.minZ) / RES));
      const dx = b.x - a.x, dz = b.z - a.z, ll = dx * dx + dz * dz || 1e-9;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const k = j * nx + i;
        if (Math.abs(floor[k] - fy) > 1.2) continue;      // other storey
        const px = cx(i) - a.x, pz = cz(j) - a.z;
        let t = (px * dx + pz * dz) / ll; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex_ = px - dx * t, ez = pz - dz * t, d2 = ex_ * ex_ + ez * ez;
        const v = Math.exp(-d2 / (2 * 0.6 * 0.6));
        if (v > 0.01) traffic[k] = Math.max(traffic[k], traffic[k] * 0.6 + v);
      }
    };
    if (W.nav.findPath) {
      for (const [an, bn] of pairs) {
        const A = sp[an], B = sp[bn];
        if (!A || !B) continue;
        const path = W.nav.findPath(A.position, B.position, { ignoreDoors: true, smooth: true });
        if (!path || path.length < 2) continue;
        stats.paths++;
        for (let i = 0; i + 1 < path.length; i++) seg(path[i], path[i + 1]);
      }
    }
    for (let k = 0; k < N; k++) traffic[k] = 1 - Math.exp(-traffic[k] * 1.3);

    // ---- wall proximity: solid test just above the floor, then a distance transform
    const solid = new Uint8Array(N);
    if (P && P.overlapStatics) {
      const c = new THREE.Vector3();
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        c.set(cx(i), floor[k] + 0.4, cz(j));
        stats.solidQueries++;
        const hits = P.overlapStatics(c, 0.12);
        for (const h of hits) if (h.enabled !== false && h.surface !== 'grass' && h.surface !== 'water') { solid[k] = 1; break; }
      }
    }
    const dist = new Float32Array(N);
    for (let k = 0; k < N; k++) dist[k] = solid[k] ? 0 : 1e6;
    const D1 = 1, D2 = Math.SQRT2;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i; let d = dist[k];
      if (i > 0) d = Math.min(d, dist[k - 1] + D1);
      if (j > 0) { d = Math.min(d, dist[k - nx] + D1); if (i > 0) d = Math.min(d, dist[k - nx - 1] + D2); if (i < nx - 1) d = Math.min(d, dist[k - nx + 1] + D2); }
      dist[k] = d;
    }
    for (let j = nz - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) {
      const k = j * nx + i; let d = dist[k];
      if (i < nx - 1) d = Math.min(d, dist[k + 1] + D1);
      if (j < nz - 1) { d = Math.min(d, dist[k + nx] + D1); if (i < nx - 1) d = Math.min(d, dist[k + nx + 1] + D2); if (i > 0) d = Math.min(d, dist[k + nx - 1] + D2); }
      dist[k] = d;
    }

    // ---- lawn coverage (grass / moss meshes) and their top height
    const lawnC = new Float32Array(N), lawnY = new Float32Array(N).fill(-1000);
    rasterLawn(meshesOf(ctx.render?.scene, lawn), { x0: bounds.minX, z0: bounds.minZ, nx, nz }, lawnC, lawnY);
    for (let k = 0; k < N; k++) if (lawnC[k] > 0) stats.lawnTexels = (stats.lawnTexels || 0) + 1;

    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      const wallP = Math.max(0, 1 - (dist[k] * RES - 0.25) / 0.9);
      put(0, i, j, [floor[k], Math.min(1, Math.max(0, ex[k])), soot[k], sootY[k]], [traffic[k], Math.min(1, wallP), lawnC[k], lawnY[k] === -1000 ? 0 : lawnY[k]]);
    }
    tex.needsUpdate = true;
    stats.ms = Math.round(now() - t0);
  }

  /**
   * Showcase block: flat open ground at its origin's y, soot above the given
   * torches, wall proximity along the given wall segments, a worn path.
   * spec: { origin: Vector3, torches: [{x,y,z}] (local), walls: [[x0,z0,x1,z1]] (local), paths: [[x0,z0,x1,z1]],
   *         lawn: [Mesh] (grass / moss meshes, world space) }
   */
  function fillShowcase(spec) {
    if (!tex) return;
    const O = spec.origin;
    const lawnC = new Float32Array(sx * sz), lawnY = new Float32Array(sx * sz).fill(-1000);
    rasterLawn(spec.lawn || [], { x0: SHOW.x0, z0: SHOW.z0, nx: sx, nz: sz }, lawnC, lawnY, O.x, O.z);
    for (let j = 0; j < sz; j++) for (let i = 0; i < sx; i++) {
      const x = SHOW.x0 + (i + 0.5) * RES, z = SHOW.z0 + (j + 0.5) * RES;
      let soot = 0, sy = -1000, sd = 1e9;
      for (const t of spec.torches || []) {
        const dx = x - t.x, dz = z - t.z, d2 = dx * dx + dz * dz;
        soot = Math.max(soot, Math.exp(-d2 / (2 * 0.38 * 0.38)));
        if (d2 < sd) { sd = d2; sy = O.y + t.y; }
      }
      let wd = 1e9;
      for (const [x0, z0, x1, z1] of spec.walls || []) {
        const dx = Math.max(x0 - x, 0, x - x1), dz = Math.max(z0 - z, 0, z - z1);
        wd = Math.min(wd, Math.hypot(dx, dz));
      }
      let tr = 0;
      for (const [x0, z0, x1, z1, w = 0.7] of spec.paths || []) {
        const dx = x1 - x0, dz = z1 - z0, ll = dx * dx + dz * dz || 1e-9;
        let t = ((x - x0) * dx + (z - z0) * dz) / ll; t = Math.max(0, Math.min(1, t));
        const ex_ = x - x0 - dx * t, ez = z - z0 - dz * t;
        tr = Math.max(tr, Math.exp(-(ex_ * ex_ + ez * ez) / (2 * w * w)));
      }
      const k = j * sx + i;
      put(1, i, j, [O.y, 1, soot, sy], [tr, Math.max(0, Math.min(1, 1 - (wd - 0.05) / 0.9)), lawnC[k], lawnY[k] === -1000 ? 0 : lawnY[k]]);
    }
    uniforms.tpGrimeS.value.set(O.x + SHOW.x0, O.z + SHOW.z0, 1, nz + 2);
    tex.needsUpdate = true;
  }

  return { uniforms, build, fillShowcase, stats, get texture() { return tex; } };
}
