// OWNER: duel/arena. What a blade, a light or a splinter meets is the stone in the picture.
//
// The castle's colliders are boxes made for bodies: the box round a pier stands up to 28 cm outside the
// round shafts at its corners, one box fills the pointed arches, the vault has none. A blow that met such a box
// broke stone out of thin air. In a duel boot every ray and sphere cast against the static world
// (ctx.physics.raycast / sphereCast) is answered from the triangles that are drawn instead. Bodies, rubble and
// line of sight (moveCapsule, ragdolls, lineOfSight, groundAt) keep the boxes: nothing moves differently.
//
//   what is solid   the hall itself (world:, door:, mission:), and of the furniture only what had a collider
//                   (a blade goes past a sconce, a light goes past a chandelier, as before)
//   where it is     the triangles the optimizer found drawable, front faces only
//   the rim         a blow on the outline of a round shaft bites a little way in, and the face it breaks open looks
//                   back at the blow: sparks and dust thrown along the true normal would hang in the air beside the stone
//   thin things     a light or a splinter (radius up to THIN) meets stone with its middle line; brushing past is not a hit
//   bodies          a cast as wide as a body stops where the body stops, at the box; its contact is the drawn stone nearest to it
import * as THREE from 'three';
import { rayTriangle, closestPointTriangle, raySlab, slabOut } from '../../physics/geom.js';
import { DUEL_BOUNDS as B } from './boot.js';

const X0 = B.minX, Y0 = -1, Z0 = B.minZ, NX = Math.ceil(B.maxX - X0), NY = 30, NZ = Math.ceil(B.maxZ - Z0);      // cells of 1 m
const SURFACES = ['stone', 'wood', 'metal', 'glass'];
const surfaceOf = (name) => Math.max(0, SURFACES.findIndex((s) => name.startsWith(s) || (s === 'wood' && /^(leather|paper)/.test(name))));
const THIN = 0.1, SLACK = 0.45, FLASH = [0.06, 0.08, 0.1], DUST = 0.3;      // m: thickest line; how far drawn stone may lie behind its box; how far off the stone the flash stands, and the dust once it has opened
const RIM = 0.06, FACE = Math.cos(0.35);                     // m in from the outline; a face this square to the blow is left alone
const clampI = (v, n) => (v < 0 ? 0 : v >= n ? n - 1 : v);

export function createStone(ctx, optimizer) {
  const P = ctx.physics, V = () => new THREE.Vector3();
  let F = null, S = null, start = null, items = null, seen = null, stamp = 0;      // nine numbers a triangle, its surface, cell -> triangles
  const tri = { a: V(), b: V(), c: V() }, n = V(), side = V(), at = V(), cp = V();
  const stats = { triangles: 0, bytes: 0 };

  // ------------------------------------------------------------------ build
  /** Cells (as a bitmap of 0.5 m) that furniture with a collider stands in. */
  function furniture() {
    const cells = new Set(), k = 2;
    for (const c of ctx.props.colliders) {
      for (let x = Math.floor((c.min.x - 0.1) * k); x <= Math.floor((c.max.x + 0.1) * k); x++) for (let y = Math.floor((c.min.y - 0.1) * k); y <= Math.floor((c.max.y + 0.1) * k); y++)
        for (let z = Math.floor((c.min.z - 0.1) * k); z <= Math.floor((c.max.z + 0.1) * k); z++) cells.add(((x + 500) * 1000 + y + 500) * 1000 + z + 500);
    }
    return (x, y, z) => cells.has(((Math.floor(x * k) + 500) * 1000 + Math.floor(y * k) + 500) * 1000 + Math.floor(z * k) + 500);
  }

  function build() {
    const lean = new Map(optimizer.swaps.map((s) => [s.mesh, s.lean])), solid = furniture(), list = [];
    let most = 0;
    for (const m of optimizer.meshes) {
      const mat = m.material;
      if (Array.isArray(mat) || mat.transparent || mat.alphaTest > 0 || /coals|cobweb|^props:gallery:books/.test(m.name)) continue;      // (single books up there: nobody can see where between them a light went out)
      const g = lean.get(m) || m.geometry, count = g.index ? g.index.count : g.attributes.position.count, copies = m.isInstancedMesh ? m.count : 1;
      list.push({ m, g, count, copies }); most += count / 3 * copies;
    }
    const f = new Float32Array(most * 9), s = new Uint8Array(most), M = new THREE.Matrix4(), I = new THREE.Matrix4();
    let N = 0;
    for (const { m, g, count, copies } of list) {
      const pos = g.attributes.position, idx = g.index, prop = m.name.startsWith('props:'), kind = surfaceOf(m.material.name || ''), W = new Float32Array(pos.count * 3);
      for (let q = 0; q < copies; q++) {
        M.copy(m.matrixWorld);
        if (m.isInstancedMesh) { m.getMatrixAt(q, I); M.multiply(I); if (!solid(M.elements[12], M.elements[13], M.elements[14])) continue; }
        for (let i = 0; i < pos.count; i++) at.fromBufferAttribute(pos, i).applyMatrix4(M).toArray(W, i * 3);
        const flip = M.determinant() < 0 ? 1 : 0;                                      // mirrored door leaves
        for (let i = 0; i < count; i += 3) {
          const a = 3 * (idx ? idx.getX(i) : i), b = 3 * (idx ? idx.getX(i + 1 + flip) : i + 1 + flip), c = 3 * (idx ? idx.getX(i + 2 - flip) : i + 2 - flip), o = N * 9;
          if (prop && !m.isInstancedMesh && !solid((W[a] + W[b] + W[c]) / 3, (W[a + 1] + W[b + 1] + W[c + 1]) / 3, (W[a + 2] + W[b + 2] + W[c + 2]) / 3)) continue;
          for (let k = 0; k < 3; k++) { f[o + k] = W[a + k]; f[o + 3 + k] = W[b + k]; f[o + 6 + k] = W[c + k]; }
          s[N++] = kind;
        }
      }
    }
    F = f.slice(0, N * 9); S = s.slice(0, N); seen = new Uint32Array(N);
    // cell -> triangles, counted first and then filled in
    const r = [0, 0, 0, 0, 0, 0], e = 1e-3;
    const each = (fn) => {
      for (let t = 0, i = 0; t < N; t++, i += 9) {
        const x0 = Math.min(F[i], F[i + 3], F[i + 6]), x1 = Math.max(F[i], F[i + 3], F[i + 6]), y0 = Math.min(F[i + 1], F[i + 4], F[i + 7]), y1 = Math.max(F[i + 1], F[i + 4], F[i + 7]), z0 = Math.min(F[i + 2], F[i + 5], F[i + 8]), z1 = Math.max(F[i + 2], F[i + 5], F[i + 8]);
        if (x1 < X0 || x0 > X0 + NX || y1 < Y0 || y0 > Y0 + NY || z1 < Z0 || z0 > Z0 + NZ) continue;
        cellsOf(x0 - e, y0 - e, z0 - e, x1 + e, y1 + e, z1 + e, r);
        for (let x = r[0]; x <= r[3]; x++) for (let y = r[1]; y <= r[4]; y++) for (let z = r[2]; z <= r[5]; z++) fn((x * NY + y) * NZ + z, t);
      }
    };
    start = new Int32Array(NX * NY * NZ + 1);
    each((c) => { start[c + 1]++; });
    for (let c = 0; c < NX * NY * NZ; c++) start[c + 1] += start[c];
    items = new Int32Array(start[NX * NY * NZ]);
    const fill = start.slice();
    each((c, t) => { items[fill[c]++] = t; });
    Object.assign(stats, { triangles: N, bytes: F.byteLength + S.byteLength + seen.byteLength + start.byteLength + items.byteLength });
  }
  function cellsOf(x0, y0, z0, x1, y1, z1, o) {
    o[0] = clampI(Math.floor(x0 - X0), NX); o[1] = clampI(Math.floor(y0 - Y0), NY); o[2] = clampI(Math.floor(z0 - Z0), NZ);
    o[3] = clampI(Math.floor(x1 - X0), NX); o[4] = clampI(Math.floor(y1 - Y0), NY); o[5] = clampI(Math.floor(z1 - Z0), NZ);
  }

  // ------------------------------------------------------------------ queries
  /** Triangle t into `tri`, its normal into `n`. False if this query had it already or if its back is turned to the way d. */
  function load(t, d) {
    if (seen[t] === stamp) return false;
    seen[t] = stamp;
    tri.a.fromArray(F, t * 9); tri.b.fromArray(F, t * 9 + 3); tri.c.fromArray(F, t * 9 + 6);
    return n.subVectors(tri.b, tri.a).cross(side.subVectors(tri.c, tri.a)) && (!d || n.dot(d) < 0);
  }
  const report = (t, normal, distance) => ({ surface: SURFACES[S[t]], static: api, distance, normal });

  /** First drawn surface on a ray (d: unit), like physics.raycast. */
  function ray(o, d, max) {
    const from = raySlab(o.x, o.y, o.z, d.x, d.y, d.z, X0, Y0, Z0, X0 + NX, Y0 + NY, Z0 + NZ, max);
    if (from < 0) return null;
    const end = Math.min(max, slabOut.tExit); stamp++;
    const O = [o.x - X0, o.y - Y0, o.z - Z0], D = [d.x, d.y, d.z], size = [NX, NY, NZ];
    const c = O.map((v, a) => clampI(Math.floor(v + D[a] * from), size[a])), step = D.map((v) => (v > 0 ? 1 : -1));
    const next = O.map((v, a) => (Math.abs(D[a]) < 1e-12 ? Infinity : (c[a] + (step[a] > 0 ? 1 : 0) - v) / D[a])), delta = D.map((v) => (Math.abs(v) < 1e-12 ? Infinity : 1 / Math.abs(v)));
    let best = end, hit = -1; const normal = V();
    for (;;) {
      const k = (c[0] * NY + c[1]) * NZ + c[2], a = next[0] <= next[1] && next[0] <= next[2] ? 0 : next[1] <= next[2] ? 1 : 2;
      for (let i = start[k]; i < start[k + 1]; i++) {
        if (!load(items[i], d)) continue;
        const t = rayTriangle(o.x, o.y, o.z, d.x, d.y, d.z, tri, best);
        if (t >= 0 && (t < best || hit < 0)) { best = t; hit = items[i]; normal.copy(n); }
      }
      if ((hit >= 0 && best <= next[a]) || next[a] > end) break;
      c[a] += step[a]; next[a] += delta[a];
      if (c[a] < 0 || c[a] >= size[a]) break;
    }
    if (hit < 0) return null;
    const h = report(hit, normal.normalize(), best);
    h.point = o.clone().addScaledVector(d, best);
    return h;
  }

  /** Is there stone behind a place `off` metres along the normal of this hit, seen from where the blow came from? */
  function backed(h, d, square, off) {
    const q = h.point.clone().addScaledVector(h.normal, off), w = q.clone().sub(h.point).addScaledVector(d, Math.max(1.5, h.distance)).normalize();
    const b = ray(q, w, Math.max(0.5, 1.5 * off / Math.max(0.02, square)));
    return !!b && (b.distance < 0.5 || (b.normal.dot(h.normal) > 0.99 && Math.abs(cp.subVectors(b.point, h.point).dot(h.normal)) < 0.02));      // near behind it, or farther along the same flat face
  }
  /** The same for a blow: what it meets, set right where it lands on a rim (see the head of the file). */
  function meet(o, d, max) {
    const h = ray(o, d, max); if (!h) return null;
    const square = -h.normal.dot(d); if (square > FACE) return h;
    const lit = FLASH.every((off) => backed(h, d, square, off)); if (lit && backed(h, d, square, DUST)) return h;
    const inner = lit ? null : ray(o.clone().addScaledVector(h.normal.clone().addScaledVector(d, square).normalize(), -RIM), d, h.distance + 0.1);
    if (inner && inner.distance > h.distance - 0.3) h.point = inner.point;
    h.normal.copy(d).negate();                                                       // (a mark cast along this line runs straight over shafts and grooves, as the blow saw them)
    return h;
  }

  /** Of the drawn surfaces that look the way `facing` (unit) does, the nearest to a point, at most `reach` away. Normal: from it to the point. */
  function near(p, facing, reach) {
    const box = [0, 0, 0, 0, 0, 0], point = V(); let best = reach, hit = -1;
    stamp++;
    cellsOf(p.x - reach, p.y - reach, p.z - reach, p.x + reach, p.y + reach, p.z + reach, box);
    for (let x = box[0]; x <= box[3]; x++) for (let y = box[1]; y <= box[4]; y++) for (let z = box[2]; z <= box[5]; z++) {
      const k = (x * NY + y) * NZ + z;
      for (let i = start[k]; i < start[k + 1]; i++) {
        if (!load(items[i]) || n.dot(facing) < 0.25 * n.length() || at.subVectors(p, tri.a).dot(n) <= 0) continue;
        const gap = Math.sqrt(closestPointTriangle(p, tri.a, tri.b, tri.c, cp));
        if (gap < best) { best = gap; hit = items[i]; point.copy(cp); }
      }
    }
    return hit < 0 || best < 1e-6 ? null : { ...report(hit, V().subVectors(p, point).multiplyScalar(1 / best), best), point };
  }

  /** From now on the physics answers casts against the static world from here. Hitboxes stay its own business. */
  function install() {
    const { raycast, sphereCast } = P, dir = V();
    /** cast: what physics does with the hitboxes, up to `far`. */
    const nearest = (h, opts, max, cast) => (opts.hitboxes === false ? h : cast(h ? h.distance : max, { ...opts, statics: false }) || h);
    P.raycast = (o, d, max = 1000, opts = {}) => {
      if (opts.statics === false || dir.copy(d).lengthSq() < 1e-24) return raycast(o, d, max, opts);
      return nearest(meet(o, dir.normalize(), max), opts, max, (far, q) => raycast(o, d, far, q));
    };
    P.sphereCast = (o, d, r, max = 100, opts = {}) => {
      if (opts.statics === false || dir.copy(d).lengthSq() < 1e-24) return sphereCast(o, d, r, max, opts);
      dir.normalize();
      let h = null;
      if (r > THIN) {
        const body = sphereCast(o, d, r, max, { ...opts, hitboxes: false }), s = body && near(body.center, body.normal, r + SLACK);
        if (s) h = { ...body, point: s.point, normal: s.normal, surface: s.surface, static: api };
      } else if ((h = meet(o, dir, max))) { h.distance = Math.max(0, h.distance - r); h.center = o.clone().addScaledVector(dir, h.distance); }
      return nearest(h, opts, max, (far, q) => sphereCast(o, d, r, far, q));
    };
  }

  const api = { stats, ray, meet, near, start() { build(); install(); } };
  return api;
}
