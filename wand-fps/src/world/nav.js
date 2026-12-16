// OWNER: world. Navigation graph covering every walkable area (courtyard,
// gate + bridge, portal, cloister walks + garth, library floor, dais,
// galleries + stairs, scriptorium passage + room).
//
// Construction (deterministic, at create time):
//   1. sample authored floor regions on a 1.5 m grid + explicit link nodes
//      (doorways, arcade openings) + trusted chains (stairs, dais steps);
//   2. a node is kept if there is floor under it (physics.groundAt, within
//      ±0.3 m of the region height) and a 0.34 m capsule fits from 0.2 m
//      above the floor (physics.testCapsule; low steps/kerbs < 0.45 m are
//      climbable, so they must not reject a node);
//   3. edges join nodes ≤ 2.3 m apart (3.2 m for link nodes) when |Δy| ≤ 0.45,
//      the 2D segment (inflated by the agent radius) misses every static
//      obstacle that intersects the body height band of that level, and the
//      midpoint has floor;
//   4. edges crossing a door's doorway rectangle are gated by that door
//      (closed doors are skipped by findPath unless opts.ignoreDoors);
//   5. everything outside the largest connected component is pruned.
import * as THREE from 'three';
import { FL, LIB, CLOISTER, SCRIPT, GATE, COURT } from './layout.js';
import { ZONES } from './meta.js';

const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const AGENT_R = 0.38;

export function buildNav(W, { navBlocks, doors }) {
  const physics = W.ctx.physics;
  const obstacles = W.solids.list.filter((s) => s.nav !== false).concat(navBlocks);

  // ---------------------------------------------------- obstacle buckets (2D)
  const CELL = 4;
  const buckets = new Map();
  const bkey = (i, j) => i * 100003 + j;
  obstacles.forEach((o, idx) => {
    const i0 = Math.floor(o.min[0] / CELL), i1 = Math.floor(o.max[0] / CELL);
    const j0 = Math.floor(o.min[2] / CELL), j1 = Math.floor(o.max[2] / CELL);
    if ((i1 - i0 + 1) * (j1 - j0 + 1) > 4000) return;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const k = bkey(i, j); let l = buckets.get(k); if (!l) buckets.set(k, l = []); l.push(idx);
    }
  });
  let stamp = 0; const seen = new Int32Array(obstacles.length);
  const blocksLevel = (o, y) => o.min[1] < y + 1.7 && o.max[1] > y + 0.4;

  /** 2D segment (inflated by r) vs obstacle test at a floor level y. */
  function segClear(ax, az, bx, bz, y, r = AGENT_R) {
    stamp++;
    const i0 = Math.floor((Math.min(ax, bx) - r) / CELL), i1 = Math.floor((Math.max(ax, bx) + r) / CELL);
    const j0 = Math.floor((Math.min(az, bz) - r) / CELL), j1 = Math.floor((Math.max(az, bz) + r) / CELL);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const l = buckets.get(bkey(i, j)); if (!l) continue;
      for (const idx of l) {
        if (seen[idx] === stamp) continue; seen[idx] = stamp;
        const o = obstacles[idx];
        if (!blocksLevel(o, y)) continue;
        if (o.obb) { if (segHitsOBB(ax, az, bx, bz, o.obb, r)) return false; }
        else if (o.round) { if (segDist2(ax, az, bx, bz, (o.min[0] + o.max[0]) / 2, (o.min[2] + o.max[2]) / 2) < (o.round + r) ** 2) return false; }
        else if (segHitsBox(ax, az, bx, bz, o.min[0] - r, o.min[2] - r, o.max[0] + r, o.max[2] + r)) return false;
      }
    }
    return true;
  }

  // ------------------------------------------------------------ floor regions
  const R = (zone, x0, z0, x1, z1, y, mask) => ({ zone, x0, z0, x1, z1, y, mask });
  const gx = COURT.fountain[0], gz = COURT.fountain[1];
  void gx; void gz;
  const inGarth = (x, z) => Math.abs(x) < CLOISTER.ax - 0.35 && z < CLOISTER.az0 - 0.35 && z > CLOISTER.az1 + 0.35;
  const inApse = (x, z) => z > LIB.apseZ || Math.hypot(x, z - LIB.apseZ) < LIB.apseR * Math.cos(Math.PI / 10) - 0.45;
  const regions = [
    R('courtyard', -21.5, -8.3, 21.6, 29.2, FL.court),
    R('gatehouse', -2.3, 29.6, 2.3, GATE.bridgeZ1 - 0.2, FL.court),
    R('bridge', -8.0, GATE.bridgeZ1 + 0.25, 8.0, GATE.bridgeZ1 + 1.1, FL.court),
    R('cloister', -1.9, -13.9, 1.9, -8.8, FL.court),
    R('cloister', -15.4, -13.9, -13.6, -10.3, FL.court),
    R('cloister', CLOISTER.x0 + 0.3, CLOISTER.z1 + 0.3, CLOISTER.x1 - 0.3, CLOISTER.z0 - 0.3, FL.walk, (x, z) => !inGarth(x, z)),
    R('garth', -CLOISTER.ax + 0.6, CLOISTER.az1 + 0.6, CLOISTER.ax - 0.6, CLOISTER.az0 - 0.6, FL.court),
    R('library', -LIB.x + 0.3, -99.7, LIB.x - 0.3, LIB.z0 - 0.3, FL.lib, (x, z) => (z > LIB.apseZ ? true : (Math.abs(x) < LIB.nave && inApse(x, z)))),
    R('library', -2.4, LIB.dais.z - 2.4, 2.4, LIB.dais.z + 2.4, FL.lib + LIB.dais.step * 4, (x, z) => Math.hypot(x, z - LIB.dais.z) < LIB.dais.r[3] - 0.45),
    R('gallery', LIB.nave + 0.6, LIB.z1 + 0.3, LIB.x - 0.3, LIB.z0 - 0.3, FL.gal),
    R('gallery', -LIB.x + 0.3, LIB.z1 + 0.3, -LIB.nave - 0.6, LIB.z0 - 0.3, FL.gal),
    R('scriptorium', SCRIPT.x0 + 0.3, SCRIPT.z1 + 0.3, SCRIPT.x1 - 0.3, SCRIPT.z0 - 0.3, FL.walk),
    R('scriptorium', SCRIPT.roomX0 + 0.3, SCRIPT.roomZ1 + 0.3, SCRIPT.x0 - 0.5, SCRIPT.roomZ0 - 0.3, FL.walk),
  ];
  const STEP = 1.5;
  const links = [
    [0, FL.court, GATE.z0], [0, FL.court, GATE.z1], [0, FL.court, -9.0], [0, FL.walk, -13.7], [0, FL.court, -11.0],
    [-14.5, FL.court, -10.4], [-14.5, FL.court, -11.6], [-14.5, FL.walk, -13.6],
    [0, FL.walk, -17.6], [0, FL.court, -19.4], [0, FL.walk, -38.4], [0, FL.court, -36.6],
    [-12.4, FL.walk, -25.6], [-10.6, FL.court, -25.6], [12.4, FL.walk, -25.6], [10.6, FL.court, -25.6],
    [0, FL.walk, -41.6], [0, FL.lib, -43.0], [0, FL.lib, -44.7],
    [-17.9, FL.walk, LIB.westDoorZ], [-16.3, FL.lib, LIB.westDoorZ], [-14.8, FL.lib, LIB.westDoorZ],
    [-15.4, FL.walk, CLOISTER.westDoorZ], [-16.6, FL.walk, CLOISTER.westDoorZ], [-17.8, FL.walk, CLOISTER.westDoorZ],
    [-21.6, FL.walk, -47.0], [-21.6, FL.walk, -53.0], [-21.6, FL.walk, -59.0],
    [0, FL.court, GATE.bridgeZ1 - 0.6], [0, FL.court, GATE.bridgeZ1 + 0.6],
  ];
  const chains = [];
  for (const s of [-1, 1]) {
    const x = s * 14.2, c = [[x, FL.lib, LIB.stairZ0 + 0.9]];
    const n = 10;
    for (let i = 0; i <= n; i++) { const t = i / n; c.push([x, FL.lib + (FL.gal - FL.lib) * t + 0.02, LIB.stairZ0 - (LIB.stairZ0 - LIB.stairZ1) * t]); }
    c.push([x, FL.gal, LIB.stairZ1 - 1.0]);
    chains.push(c);
  }
  {
    const d = LIB.dais, cz = d.z;
    for (const [dx, dz] of [[0, 1], [1, 0], [-1, 0]]) {
      const c = [];
      const rs = [d.r[0] + 0.7, (d.r[0] + d.r[1]) / 2, (d.r[1] + d.r[2]) / 2, (d.r[2] + d.r[3]) / 2, d.r[3] - 0.5];
      rs.forEach((r, i) => c.push([dx * r, FL.lib + d.step * i + 0.01, cz + dz * r]));
      chains.push(c);
    }
  }

  // --------------------------------------------------------------- nodes
  const nodes = [];
  const _p = v3(0, 0, 0);
  const tryNode = (x, y, z, zone, kind) => {
    _p.set(x, y + 0.9, z);
    const hit = physics.groundAt(_p, 2.2);
    if (!hit || hit.normal.y < 0.6 || Math.abs(hit.point.y - y) > 0.32) return null;
    const fy = hit.point.y;
    if (physics.testCapsule(v3(x, fy + 0.2, z), AGENT_R - 0.04, 1.6)) return null; // feet +0.2: low steps (<0.45) do not reject nodes
    for (const b of navBlocks) if (blocksLevel(b, fy) && x > b.min[0] - 0.25 && x < b.max[0] + 0.25 && z > b.min[2] - 0.25 && z < b.max[2] + 0.25) {
      if (!b.round || Math.hypot(x - (b.min[0] + b.max[0]) / 2, z - (b.min[2] + b.max[2]) / 2) < b.round + 0.3) return null;
    }
    const n = { id: nodes.length, position: v3(x, fy, z), zone: zone || zoneOf(x, fy, z), neighbors: [], doors: [], kind };
    nodes.push(n);
    return n;
  };
  for (const r of regions) {
    const nx = Math.max(1, Math.round((r.x1 - r.x0) / STEP)), nz = Math.max(1, Math.round((r.z1 - r.z0) / STEP));
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
      const x = r.x0 + ((r.x1 - r.x0) * i) / nx, z = r.z0 + ((r.z1 - r.z0) * j) / nz;
      if (r.mask && !r.mask(x, z)) continue;
      tryNode(x, r.y, z, null, 'grid');
    }
  }
  const linkNodes = [];
  for (const [x, y, z] of links) { const n = tryNode(x, y, z, null, 'link'); if (n) linkNodes.push(n); }
  const chainNodes = chains.map((c) => c.map(([x, y, z]) => {
    const n = { id: nodes.length, position: v3(x, y, z), zone: zoneOf(x, y, z), neighbors: [], doors: [], kind: 'chain' };
    nodes.push(n); return n;
  }));

  // --------------------------------------------------------------- edges
  const NC = 3;
  const hash = new Map();
  const hk = (x, z) => Math.floor(x / NC) * 100003 + Math.floor(z / NC);
  for (const n of nodes) { const k = hk(n.position.x, n.position.z); let l = hash.get(k); if (!l) hash.set(k, l = []); l.push(n); }
  const near = (p, r, out) => {
    out.length = 0;
    const i0 = Math.floor((p.x - r) / NC), i1 = Math.floor((p.x + r) / NC), j0 = Math.floor((p.z - r) / NC), j1 = Math.floor((p.z + r) / NC);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const l = hash.get(i * 100003 + j); if (l) for (const n of l) out.push(n); }
    return out;
  };
  const doorList = Object.values(doors.all || {});
  const doorOf = (a, b) => {
    for (const d of doorList) {
      const r = d.navRect; if (!r) continue;
      if (segHitsBox(a.x, a.z, b.x, b.z, r.min[0], r.min[1], r.max[0], r.max[1])) return d.id;
    }
    return null;
  };
  const link = (a, b) => {
    if (a.neighbors.includes(b.id)) return;
    const d = doorOf(a.position, b.position);
    a.neighbors.push(b.id); a.doors.push(d);
    b.neighbors.push(a.id); b.doors.push(d);
  };
  const tmp = [];
  const _m = v3(0, 0, 0);
  for (const a of nodes) {
    if (a.kind === 'chain') continue;
    const rad = a.kind === 'link' ? 3.2 : STEP * 1.5;
    for (const b of near(a.position, rad, tmp)) {
      if (b === a || b.kind === 'chain' || a.neighbors.includes(b.id)) continue;
      const pa = a.position, pb = b.position;
      const dist = Math.hypot(pa.x - pb.x, pa.z - pb.z);
      const rr = (a.kind === 'link' || b.kind === 'link') ? 3.2 : STEP * 1.5;
      if (dist > rr || dist < 1e-3) continue;
      if (Math.abs(pa.y - pb.y) > 0.45) continue;
      const y = Math.min(pa.y, pb.y);
      if (!segClear(pa.x, pa.z, pb.x, pb.z, y)) continue;
      _m.set((pa.x + pb.x) / 2, Math.max(pa.y, pb.y) + 0.9, (pa.z + pb.z) / 2);
      const hit = physics.groundAt(_m, 2.0);
      if (!hit || Math.abs(hit.point.y - (pa.y + pb.y) / 2) > 0.36) continue;
      link(a, b);
    }
  }
  // chains: consecutive nodes trusted; ends attach to the nearest walkable nodes on their level
  for (const c of chainNodes) {
    for (let i = 0; i + 1 < c.length; i++) link(c[i], c[i + 1]);
    for (const end of [c[0], c[c.length - 1]]) {
      const cands = near(end.position, 2.6, tmp).filter((n) => n.kind !== 'chain' && Math.abs(n.position.y - end.position.y) < 0.4);
      cands.sort((p, q) => p.position.distanceTo(end.position) - q.position.distanceTo(end.position));
      let k = 0;
      for (const n of cands) {
        if (k >= 3) break;
        if (segClear(end.position.x, end.position.z, n.position.x, n.position.z, Math.min(end.position.y, n.position.y), 0.25)) { link(end, n); k++; }
      }
    }
  }

  // ------------------------------------------------------ prune components
  const comp = new Int32Array(nodes.length).fill(-1);
  let best = -1, bestSize = 0, cid = 0;
  for (const n of nodes) {
    if (comp[n.id] >= 0) continue;
    let size = 0; const stack = [n.id]; comp[n.id] = cid;
    while (stack.length) { const i = stack.pop(); size++; for (const j of nodes[i].neighbors) if (comp[j] < 0) { comp[j] = cid; stack.push(j); } }
    if (size > bestSize) { bestSize = size; best = cid; }
    cid++;
  }
  const keep = nodes.filter((n) => comp[n.id] === best);
  const remap = new Map(keep.map((n, i) => [n.id, i]));
  for (const n of keep) {
    const nb = [], dr = [];
    n.neighbors.forEach((j, k) => { if (remap.has(j)) { nb.push(remap.get(j)); dr.push(n.doors[k]); } });
    n.id = remap.get(n.id); n.neighbors = nb; n.doors = dr;
  }
  const finalNodes = keep;
  for (const n of finalNodes) { delete n.kind; }

  // spatial hash for queries
  const qhash = new Map();
  for (const n of finalNodes) { const k = hk(n.position.x, n.position.z); let l = qhash.get(k); if (!l) qhash.set(k, l = []); l.push(n); }

  function nearestNode(pos, maxR = 12) {
    let best = null, bd = Infinity;
    for (let r = 3; r <= maxR; r *= 2) {
      const i0 = Math.floor((pos.x - r) / NC), i1 = Math.floor((pos.x + r) / NC), j0 = Math.floor((pos.z - r) / NC), j1 = Math.floor((pos.z + r) / NC);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const l = qhash.get(i * 100003 + j); if (!l) continue;
        for (const n of l) {
          const dy = n.position.y - pos.y;
          const d = (n.position.x - pos.x) ** 2 + (n.position.z - pos.z) ** 2 + (dy * 4) ** 2;
          if (d < bd) { bd = d; best = n; }
        }
      }
      if (best) return best;
    }
    for (const n of finalNodes) { const d = n.position.distanceToSquared(pos); if (d < bd) { bd = d; best = n; } }
    return best;
  }

  const doorOpen = (id) => { const d = doors.all && doors.all[id]; return !d || d.open01 >= 0.6; };

  /** A* over the graph. opts: { ignoreDoors, raw (no start/end points), smooth } */
  function findPath(from, to, opts = {}) {
    const a = nearestNode(from), b = nearestNode(to);
    if (!a || !b) return [];
    const N = finalNodes.length;
    const g = new Float64Array(N).fill(Infinity), came = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
    const heap = new MinHeap();
    g[a.id] = 0; heap.push(a.id, a.position.distanceTo(b.position));
    while (heap.size) {
      const i = heap.pop();
      if (i === b.id) break;
      if (closed[i]) continue; closed[i] = 1;
      const n = finalNodes[i];
      for (let k = 0; k < n.neighbors.length; k++) {
        const j = n.neighbors[k];
        if (closed[j]) continue;
        const d = n.doors[k];
        if (d && !opts.ignoreDoors && !doorOpen(d)) continue;
        const m = finalNodes[j];
        const ng = g[i] + n.position.distanceTo(m.position) + (opts.avoidZone && m.zone === opts.avoidZone ? 30 : 0);
        if (ng < g[j]) { g[j] = ng; came[j] = i; heap.push(j, ng + m.position.distanceTo(b.position)); }
      }
    }
    if (a !== b && came[b.id] < 0) return [];
    const ids = [];
    for (let i = b.id; i >= 0; i = came[i]) { ids.push(i); if (i === a.id) break; }
    ids.reverse();
    let pts = ids.map((i) => finalNodes[i].position.clone());
    if (opts.smooth) pts = smoothPath(pts);
    if (!opts.raw) { pts.push(to.clone()); }
    return pts;
  }

  function smoothPath(pts) {
    if (pts.length < 3) return pts;
    const out = [pts[0]];
    let i = 0;
    while (i < pts.length - 1) {
      let j = pts.length - 1;
      for (; j > i + 1; j--) {
        const p = pts[i], q = pts[j];
        let level = true;
        for (let k = i; k <= j; k++) if (Math.abs(pts[k].y - p.y) > 0.05) { level = false; break; }
        if (level && segClear(p.x, p.z, q.x, q.z, p.y, AGENT_R + 0.05)) break;
      }
      out.push(pts[j]); i = j;
    }
    return out;
  }

  function randomNode(rng, zone) {
    const list = zone ? finalNodes.filter((n) => n.zone === zone) : finalNodes;
    if (!list.length) return null;
    return list[Math.floor((rng && rng.float ? rng.float() : rng.next()) * list.length) % list.length];
  }

  return {
    nodes: finalNodes, findPath, nearestNode, randomNode,
    /** 2D clearance test on the static obstacle set (AI steering / path smoothing). */
    clear(a, b, r = AGENT_R) { return segClear(a.x, a.z, b.x, b.z, Math.min(a.y, b.y), r); },
    agentRadius: AGENT_R,
  };
}

function zoneOf(x, y, z) {
  for (const zn of ZONES) if (x >= zn.min.x && x <= zn.max.x && y + 0.5 >= zn.min.y && y + 0.5 <= zn.max.y && z >= zn.min.z && z <= zn.max.z) return zn.id;
  return null;
}

// ------------------------------------------------------------- 2D helpers
function segHitsBox(ax, az, bx, bz, x0, z0, x1, z1) {
  let t0 = 0, t1 = 1;
  const dx = bx - ax, dz = bz - az;
  const clip = (p, q) => {
    if (Math.abs(p) < 1e-12) return q >= 0;
    const r = q / p;
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
    else { if (r < t0) return false; if (r < t1) t1 = r; }
    return true;
  };
  return clip(-dx, ax - x0) && clip(dx, x1 - ax) && clip(-dz, az - z0) && clip(dz, z1 - az) && t0 <= t1;
}
function segHitsOBB(ax, az, bx, bz, o, r) {
  const c = Math.cos(o.ry), s = Math.sin(o.ry);
  // world → box local (inverse of Y rotation by ry): lx = dx*c - dz*s, lz = dx*s + dz*c
  const L = (x, z) => { const dx = x - o.cx, dz = z - o.cz; return [dx * c - dz * s, dx * s + dz * c]; };
  const [lax, laz] = L(ax, az), [lbx, lbz] = L(bx, bz);
  return segHitsBox(lax, laz, lbx, lbz, -o.sx / 2 - r, -o.sz / 2 - r, o.sx / 2 + r, o.sz / 2 + r);
}
function segDist2(ax, az, bx, bz, px, pz) {
  const dx = bx - ax, dz = bz - az; const l2 = dx * dx + dz * dz;
  let t = l2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0; t = Math.max(0, Math.min(1, t));
  const qx = ax + dx * t - px, qz = az + dz * t - pz; return qx * qx + qz * qz;
}

class MinHeap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(k, v) {
    const K = this.k, V = this.v; let i = K.length; K.push(k); V.push(v);
    while (i > 0) { const p = (i - 1) >> 1; if (V[p] <= v) break; K[i] = K[p]; V[i] = V[p]; i = p; }
    K[i] = k; V[i] = v;
  }
  pop() {
    const K = this.k, V = this.v; const top = K[0]; const lk = K.pop(), lv = V.pop();
    if (K.length) {
      let i = 0; const n = K.length;
      for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && V[c + 1] < V[c]) c++; if (V[c] >= lv) break; K[i] = K[c]; V[i] = V[c]; i = c; }
      K[i] = lk; V[i] = lv;
    }
    return top;
  }
}
