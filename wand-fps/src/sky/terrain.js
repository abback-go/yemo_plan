// OWNER: sky. The plateau the collegium stands on: a non-uniform heightfield
// around the castle (dense near the walls, coarse toward the rim), the ravine
// under the south bridge continuing east and west to the plateau's edge, a
// dirt road from the barbican, and jagged cliffs that plunge into the sea of
// fog. Visual only (no colliders — the player never leaves the castle).
//
// Everything the world already builds is masked out: world collision boxes at
// ground level are rasterised into a 1 m footprint; inside it the terrain
// sinks 5 cm under the world's ground slabs (never z-fights, never pokes
// through), and it blends up to natural ground over a few metres outside.
//
// Materials are the shared triplanar world families (grass / moss / dirt) →
// no new shader programs; triangles are bucketed by slope, height and road
// distance (3 draw calls). Conifer clumps on the plateau are ONE merged static
// mesh with the grass material (1 draw call). No shadow casting. The whole
// group is hidden while the camera is deep inside the halls (see index.js).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rngFor } from '../engine/rng.js';

const CENTER = [0, -28];            // castle centre (x, z)
const RAVINE_Z = 44.95;             // centre line of the ravine under the bridge
const BRIDGE = { z0: 37.5, z1: 52 };

function makeNoise2(seed) {
  const rng = rngFor(seed);
  const perm = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
  const P = new Uint8Array(512); for (let i = 0; i < 512; i++) P[i] = perm[i & 255];
  const V = new Float32Array(256); for (let i = 0; i < 256; i++) V[i] = rng.next();
  const h = (x, y) => V[P[P[x & 255] + (y & 255)]];
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    let xf = x - xi, yf = y - yi;
    xf = xf * xf * (3 - 2 * xf); yf = yf * yf * (3 - 2 * yf);
    const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
    return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
  };
}

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Build the plateau. Returns { group, stats, heightAt(x, z) }. */
export function buildTerrain(ctx) {
  const n2 = makeNoise2('sky:terrain');
  const fbm = (x, y, o = 4) => { let s = 0, a = 0.5, f = 1, t = 0; for (let i = 0; i < o; i++) { s += a * n2(x * f + i * 17.3, y * f - i * 9.1); t += a; f *= 2.07; a *= 0.5; } return s / t; };
  const ridged = (x, y, o = 4) => { let s = 0, a = 0.5, f = 1, t = 0; for (let i = 0; i < o; i++) { const v = 1 - Math.abs(n2(x * f + i * 5.3, y * f + i * 3.7) * 2 - 1); s += a * v * v; t += a; f *= 2.1; a *= 0.5; } return s / t; };

  // ------------------------------------------------------------ footprint (1 m)
  const FX0 = -70, FZ0 = -135, FW = 140, FH = 215;
  const foot = new Uint8Array(FW * FH);
  const solids = (ctx.world && ctx.world.solids) || [];
  for (const s of solids) {
    if (s.max[1] < -0.2 || s.min[1] > 2.5) continue;
    const x0 = Math.max(0, Math.floor(s.min[0] - FX0)), x1 = Math.min(FW - 1, Math.ceil(s.max[0] - FX0) - 1);
    const z0 = Math.max(0, Math.floor(s.min[2] - FZ0)), z1 = Math.min(FH - 1, Math.ceil(s.max[2] - FZ0) - 1);
    for (let z = z0; z <= z1; z++) {
      const wz = z + FZ0 + 0.5;
      if (wz > BRIDGE.z0 + 0.6 && wz < BRIDGE.z1 - 0.4) continue;   // the ravine under the bridge stays open
      for (let x = x0; x <= x1; x++) foot[z * FW + x] = 1;
    }
  }
  // chamfer distance (m) to the footprint
  const dist = new Float32Array(FW * FH).fill(1e4);
  for (let i = 0; i < dist.length; i++) if (foot[i]) dist[i] = 0;
  const pass = (x, z, dx, dz, w) => { const xx = x + dx, zz = z + dz; if (xx < 0 || zz < 0 || xx >= FW || zz >= FH) return; const v = dist[zz * FW + xx] + w; if (v < dist[z * FW + x]) dist[z * FW + x] = v; };
  for (let z = 0; z < FH; z++) for (let x = 0; x < FW; x++) { pass(x, z, -1, 0, 1); pass(x, z, 0, -1, 1); pass(x, z, -1, -1, 1.414); pass(x, z, 1, -1, 1.414); }
  for (let z = FH - 1; z >= 0; z--) for (let x = FW - 1; x >= 0; x--) { pass(x, z, 1, 0, 1); pass(x, z, 0, 1, 1); pass(x, z, 1, 1, 1.414); pass(x, z, -1, 1, 1.414); }
  const footDist = (x, z) => {
    const fx = x - FX0 - 0.5, fz = z - FZ0 - 0.5;
    if (fx < 0 || fz < 0 || fx > FW - 1 || fz > FH - 1) {
      // outside the raster: distance to the raster box + its edge value (generous)
      const cx = Math.min(FW - 1, Math.max(0, fx)), cz = Math.min(FH - 1, Math.max(0, fz));
      return dist[Math.round(cz) * FW + Math.round(cx)] + Math.hypot(fx - cx, fz - cz);
    }
    const i0 = Math.floor(fx), j0 = Math.floor(fz), i1 = Math.min(FW - 1, i0 + 1), j1 = Math.min(FH - 1, j0 + 1);
    const tx = fx - i0, tz = fz - j0;
    const a = dist[j0 * FW + i0], b = dist[j0 * FW + i1], c = dist[j1 * FW + i0], d = dist[j1 * FW + i1];
    return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
  };

  // ------------------------------------------------------------ height function
  const rimR = (x, z) => {
    const a = Math.atan2(z - CENTER[1], x - CENTER[0]);
    const cx = Math.cos(a), cz = Math.sin(a);
    return 175 + 55 * (fbm(cx * 1.6 + 4, cz * 1.6 - 2, 3) - 0.5) * 2 + 18 * (fbm(cx * 6 + 1, cz * 6 + 8, 2) - 0.5);
  };
  const ravineZ = (x) => RAVINE_Z + 9 * (fbm(x / 140 + 3.3, 0.7, 2) - 0.5) * sstep(38, 90, Math.abs(x));
  const ravineW = (x) => {
    const ax = Math.abs(x);
    // wider than the world's own ravine faces where they exist (stay hidden behind them),
    // narrower where they end (swallow their end caps), then free and widening toward the rim
    const inner = 7.75, outer = 6.6;
    const w = ax < 33 ? inner : ax < 44 ? inner + (outer - inner) * sstep(33, 44, ax) : outer + (ax - 44) * 0.08 + 3.5 * (fbm(x / 60, 9.1, 3) - 0.5);
    return w;
  };
  const roadDist = (x, z) => {
    if (z < BRIDGE.z1 + 2) return 1e4;
    const cx = 6 * (fbm(z / 90, 2.2, 2) - 0.5) * sstep(70, 120, z);
    return Math.abs(x - cx);
  };
  function heightAt(x, z) {
    const fd = footDist(x, z);
    const r = Math.hypot(x - CENTER[0], (z - CENTER[1]) * 0.92);
    // plateau top: hugs the walls at +4 cm, rolls up gently with distance
    const w = sstep(1.5, 28, fd);
    let h = 0.04 + w * (2.2 * (fbm(x / 52, z / 52, 4) - 0.45) + 4.5 * Math.pow(Math.max(0, fbm(x / 110 + 7, z / 110 - 3, 3) - 0.48), 1.5) * 4);
    h += w * 9 * sstep(70, 170, r) * ridged(x / 70, z / 70, 3);
    h += w * sstep(40, 120, fd) * 14 * Math.pow(fbm(x / 95 - 4, z / 95 + 6, 3), 2.2);   // rolling highland
    // road from the barbican: flatten
    const rd = roadDist(x, z);
    if (rd < 10) h = h * sstep(3.0, 10, rd) + (0.02 + 0.15 * sstep(60, 200, z)) * (1 - sstep(3.0, 10, rd));
    // rim cliffs into the fog
    const R = rimR(x, z);
    const jag = 7 * (ridged(x / 31, z / 31, 3) - 0.5) + 3 * (fbm(x / 9, z / 9, 2) - 0.5);
    const shoulder = sstep(R - 45, R - 2, r + jag);
    h -= shoulder * shoulder * 7;                                   // the plateau rolls off before the drop
    const c = sstep(R - 2, R + 34, r + jag);
    // stepped rock face: a couple of ledges, then talus into the fog
    const cc = c + 0.25 * c * (1 - c) * Math.sin(c * 9.0 + fbm(x / 20, z / 20, 2) * 4);
    h = h * (1 - c) - 165 * Math.pow(Math.max(0, cc), 0.8) - 25 * c * fbm(x / 15, z / 15, 2);
    // the ravine (overrides the footprint so the gorge under the bridge stays open)
    const e = Math.abs(z - ravineZ(x)) + 1.4 * (fbm(x / 9 + 2, z / 9, 3) - 0.5) + 0.8 * (fbm(x / 3.5, z / 3.5 + 5, 2) - 0.5);
    const wt = ravineW(x);
    if (e < wt) {
      // near the bridge the world's own gorge faces are vertical; away from it the walls lay back
      const k = 7.4 - 4.6 * sstep(40, 90, Math.abs(x));
      h = Math.min(h, Math.max(-80, -(wt - e) * k));
    }
    // inside the world's footprint: just under its ground slabs
    if (fd < 0.75 && h > -0.05 && !(z > BRIDGE.z0 + 0.6 && z < BRIDGE.z1 - 0.4 && Math.abs(x) < 46)) h = Math.min(h, fd < 0.25 ? -0.35 : -0.05);
    return h;
  }

  // ------------------------------------------------------------ grid
  const NX = 220, NZ = 220;
  const HX = 340, Z0 = -380, Z1 = 330;
  const mapS = (s) => 0.6 * s + 0.4 * s * s * s;
  const xs = new Float32Array(NX + 1), zs = new Float32Array(NZ + 1);
  for (let i = 0; i <= NX; i++) xs[i] = HX * mapS(i / NX * 2 - 1);
  const zMid = CENTER[1] + 30, zHalfN = zMid - Z0, zHalfS = Z1 - zMid;
  for (let j = 0; j <= NZ; j++) { const s = j / NZ * 2 - 1; zs[j] = zMid + (s < 0 ? zHalfN : zHalfS) * mapS(s); }
  const V = (NX + 1) * (NZ + 1);
  const pos = new Float32Array(V * 3);
  const hid = new Uint8Array(V);
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
    const o = j * (NX + 1) + i;
    const x = xs[i], z = zs[j];
    const y = heightAt(x, z);
    pos[o * 3] = x; pos[o * 3 + 1] = y; pos[o * 3 + 2] = z;
    hid[o] = footDist(x, z) < 0.25 && y < -0.3 ? 1 : 0;
  }
  // normals (central differences on the irregular grid)
  const nrm = new Float32Array(V * 3);
  const P = (i, j) => { i = Math.max(0, Math.min(NX, i)); j = Math.max(0, Math.min(NZ, j)); const o = (j * (NX + 1) + i) * 3; return [pos[o], pos[o + 1], pos[o + 2]]; };
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
    const a = P(i - 1, j), b = P(i + 1, j), c = P(i, j - 1), d = P(i, j + 1);
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = d[0] - c[0], vy = d[1] - c[1], vz = d[2] - c[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
    const l = Math.hypot(nx, ny, nz) || 1;
    const o = (j * (NX + 1) + i) * 3;
    nrm[o] = nx / l; nrm[o + 1] = ny / l; nrm[o + 2] = nz / l;
  }
  // ------------------------------------------------------------ bucket triangles by material
  const buckets = { grass: [], moss: [], dirt: [] };
  let tris = 0, skipped = 0;
  const addTri = (a, b, c) => {
    if (hid[a] && hid[b] && hid[c]) { skipped++; return; }
    const cx = (pos[a * 3] + pos[b * 3] + pos[c * 3]) / 3, cy = (pos[a * 3 + 1] + pos[b * 3 + 1] + pos[c * 3 + 1]) / 3, cz = (pos[a * 3 + 2] + pos[b * 3 + 2] + pos[c * 3 + 2]) / 3;
    if (cy < -150) { skipped++; return; }        // deep in the fog: never visible
    const ny = (nrm[a * 3 + 1] + nrm[b * 3 + 1] + nrm[c * 3 + 1]) / 3;
    let m;
    if (ny < 0.6 || cy < -8) m = 'dirt';
    else if (roadDist(cx, cz) < 3.2) m = 'dirt';
    else if (ny < 0.82) m = 'moss';
    else m = 'grass';
    buckets[m].push(a, b, c);
    tris++;
  };
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const a = j * (NX + 1) + i, b = a + 1, c = a + (NX + 1), d = c + 1;
    // split along the shorter diagonal (follows ridges / gorges better)
    const d1 = Math.abs(pos[a * 3 + 1] - pos[d * 3 + 1]), d2 = Math.abs(pos[b * 3 + 1] - pos[c * 3 + 1]);
    if (d1 < d2) { addTri(a, c, d); addTri(a, d, b); } else { addTri(a, c, b); addTri(b, c, d); }
  }
  const group = new THREE.Group();
  group.name = 'sky:terrain';
  const posAttr = new THREE.BufferAttribute(pos, 3);
  const nrmAttr = new THREE.BufferAttribute(nrm, 3);
  for (const [name, idx] of Object.entries(buckets)) {
    if (!idx.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', posAttr);
    g.setAttribute('normal', nrmAttr);
    g.setIndex(V > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    const mat = ctx.materials ? ctx.materials.get(name) : new THREE.MeshStandardMaterial({ color: 0x334433 });
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = 'sky:terrain|' + name;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    group.add(mesh);
  }
  // ------------------------------------------------------------ conifer forest (one InstancedMesh)
  const forest = buildForest(ctx, { heightAt, footDist, roadDist, ravineZ, ravineW, rimR, fbm });
  if (forest) group.add(forest);
  return { group, heightAt, stats: { triangles: tris, skipped, grid: [NX, NZ], trees: forest ? forest.userData.trees : 0 } };
}

/** Stacked-cone conifers in clumps on the plateau, kept off the castle, road, gorge and rim (one merged mesh). */
function buildForest(ctx, T) {
  const rng = rngFor('sky:forest');
  const tiers = [];
  // [base y, top y, radius] of a unit-height tree (silhouette: drooping tiers + spike)
  const spec = [[0.12, 0.55, 0.36], [0.36, 0.78, 0.27], [0.58, 1.0, 0.17]];
  for (const [y0, y1, r] of spec) {
    const g = new THREE.ConeGeometry(r, y1 - y0, 7, 1, true);
    g.translate(0, (y0 + y1) / 2, 0);
    g.deleteAttribute('uv');
    tiers.push(g);
  }
  const trunk = new THREE.CylinderGeometry(0.03, 0.045, 0.2, 5, 1, true);
  trunk.translate(0, 0.08, 0);
  trunk.deleteAttribute('uv');
  tiers.push(trunk);
  const geo = mergeGeometries(tiers, false);
  const M = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), p = new THREE.Vector3();
  const CELL = 5;
  for (let z = -330; z < 300; z += CELL) {
    for (let x = -300; x < 300; x += CELL) {
      const px = x + rng.next() * CELL, pz = z + rng.next() * CELL;
      const u1 = rng.next(), u2 = rng.next(), u3 = rng.next(), u4 = rng.next();
      const fd = T.footDist(px, pz);
      if (fd < 20) continue;
      if (T.roadDist(px, pz) < 9) continue;
      if (Math.abs(pz - T.ravineZ(px)) < T.ravineW(px) + 5) continue;
      const r = Math.hypot(px, (pz + 28) * 0.92);
      if (r > T.rimR(px, pz) - 24) continue;
      const clump = T.fbm(px / 75 + 13, pz / 75 - 7, 3);
      const p0 = Math.min(1, Math.max(0, (clump - 0.42) / 0.12)) * Math.min(1, (fd - 20) / 30) + 0.05;
      if (u1 > p0) continue;
      const h = T.heightAt(px, pz);
      const hx = T.heightAt(px + 2, pz) - h, hz = T.heightAt(px, pz + 2) - h;
      if (Math.hypot(hx, hz) > 1.2 || h < -4) continue;
      const H = 8 + 10 * u2 * u2 + 4 * clump;
      const W = H * (0.55 + 0.2 * u3);
      e.set((u4 - 0.5) * 0.06, u3 * Math.PI * 2, (u2 - 0.5) * 0.06);
      q.setFromEuler(e);
      sc.set(W, H, W);
      p.set(px, h - 0.4, pz);
      M.push(m4.compose(p, q, sc).clone());
    }
  }
  if (!M.length) return null;
  // one merged static mesh: same program as the ground (no instancing variant), one draw call.
  // Normals are bent down/outward: a needle canopy self-shadows, so conifers read as
  // dark silhouettes with a faint moonlit flank instead of bright green cones.
  const parts = M.map((m) => geo.clone().applyMatrix4(m));
  const merged = mergeGeometries(parts, false);
  const nA = merged.attributes.normal;
  for (let i = 0; i < nA.count; i++) {
    const nx = nA.getX(i), ny = nA.getY(i) * 0.3 - 0.3, nz = nA.getZ(i);
    const l = Math.hypot(nx, ny, nz) || 1;
    nA.setXYZ(i, nx / l, ny / l, nz / l);
  }
  merged.computeBoundingSphere();
  const mat = ctx.materials ? ctx.materials.get('grass') : new THREE.MeshStandardMaterial({ color: 0x223322 });
  const mesh = new THREE.Mesh(merged, mat);
  mesh.name = 'sky:forest';
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  mesh.userData.trees = M.length;
  return mesh;
}
