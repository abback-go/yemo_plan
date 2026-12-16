// OWNER: ai. Navigation and tactical queries: path following, cover scoring,
// flank routes (own A* over world.nav.nodes with a cost field that avoids the
// player's frontal cone), and line-of-sight helpers.
import * as THREE from 'three';

const V = () => new THREE.Vector3();
const _a = V(), _b = V(), _c = V(), _d = V();

/** Horizontal angle (radians, 0..PI) between the player's facing and the direction player -> p. */
export function angleOffFacing(player, p) {
  const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
  const dx = p.x - player.position.x, dz = p.z - player.position.z;
  const l = Math.hypot(dx, dz) || 1;
  return Math.acos(Math.max(-1, Math.min(1, (fx * dx + fz * dz) / l)));
}

/** Simple binary heap keyed by f (node ids). */
class Heap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(id, f) {
    const k = this.k, v = this.v; let i = k.length; k.push(id); v.push(f);
    while (i > 0) { const p = (i - 1) >> 1; if (v[p] <= v[i]) break; [k[p], k[i]] = [k[i], k[p]]; [v[p], v[i]] = [v[i], v[p]]; i = p; }
  }
  pop() {
    const k = this.k, v = this.v; const top = k[0]; const lk = k.pop(), lv = v.pop();
    if (k.length) {
      k[0] = lk; v[0] = lv; let i = 0;
      for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < k.length && v[l] < v[m]) m = l; if (r < k.length && v[r] < v[m]) m = r; if (m === i) break; [k[m], k[i]] = [k[i], k[m]]; [v[m], v[i]] = [v[i], v[m]]; i = m; }
    }
    return top;
  }
}

export function createTactics(ctx) {
  const world = ctx.world, nav = world && world.nav, physics = ctx.physics;
  const nodes = nav ? nav.nodes : [];
  const N = nodes.length;
  const g = new Float64Array(N), came = new Int32Array(N), closed = new Uint8Array(N);
  const doorOpen = (id) => { const d = world.doors && world.doors[id]; return !d || d.open01 === undefined || d.open01 >= 0.6; };

  /**
   * A* with an extra cost per node: cost(node) -> metres of penalty (Infinity = forbidden).
   * Returns world points (start excluded, `to` appended) or [].
   */
  function costPath(from, to, cost, smooth = true) {
    if (!nav) return [];
    const a = nav.nearestNode(from), b = nav.nearestNode(to);
    if (!a || !b) return [];
    g.fill(Infinity); came.fill(-1); closed.fill(0);
    const heap = new Heap();
    g[a.id] = 0; heap.push(a.id, a.position.distanceTo(b.position));
    let it = 0;
    while (heap.size && it++ < 6000) {
      const i = heap.pop();
      if (i === b.id) break;
      if (closed[i]) continue; closed[i] = 1;
      const n = nodes[i];
      for (let k = 0; k < n.neighbors.length; k++) {
        const j = n.neighbors[k];
        if (closed[j]) continue;
        const dr = n.doors && n.doors[k];
        if (dr && !doorOpen(dr)) continue;
        const m = nodes[j];
        const pen = cost ? cost(m) : 0;
        if (pen === Infinity) continue;
        const ng = g[i] + n.position.distanceTo(m.position) + pen;
        if (ng < g[j]) { g[j] = ng; came[j] = i; heap.push(j, ng + m.position.distanceTo(b.position)); }
      }
    }
    if (a !== b && came[b.id] < 0) return [];
    const ids = [];
    for (let i = b.id; i >= 0; i = came[i]) { ids.push(i); if (i === a.id) break; }
    ids.reverse();
    let pts = ids.map((i) => nodes[i].position.clone());
    if (smooth) pts = smoothPts(pts);
    pts.push(to.clone());
    return pts;
  }
  function smoothPts(pts) {
    if (pts.length < 3) return pts;
    const out = [pts[0]];
    let i = 0;
    while (i < pts.length - 1) {
      let j = Math.min(pts.length - 1, i + 12);
      for (; j > i + 1; j--) {
        const p = pts[i], q = pts[j];
        let level = true;
        for (let k = i; k <= j; k++) if (Math.abs(pts[k].y - p.y) > 0.05) { level = false; break; }
        if (level && nav.clear(p, q, nav.agentRadius + 0.05)) break;
      }
      out.push(pts[j]); i = j;
    }
    return out;
  }

  /** Path for normal movement (world nav, smoothed). */
  function path(from, to) {
    if (!nav) return [to.clone()];
    const p = nav.findPath(from, to, { smooth: true });
    return p.length ? p : [];
  }

  /** Flank route: avoid the player's frontal cone and the area right in front of the muzzle. */
  function flankPath(from, to, player) {
    const pp = player.position;
    const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
    return costPath(from, to, (n) => {
      const dx = n.position.x - pp.x, dz = n.position.z - pp.z;
      const d = Math.hypot(dx, dz);
      if (d < 3) return 40;
      const c = (fx * dx + fz * dz) / (d || 1);
      let pen = 0;
      if (c > 0.6 && d < 28) pen += 14 * (c - 0.6) / 0.4 * (1 - d / 28) + 3;
      if (d < 6) pen += (6 - d) * 2;
      return pen;
    });
  }

  /** Move along a path; returns desired horizontal velocity (out) and progress state. */
  function follow(e, speed, out) {
    out.set(0, 0, 0);
    const P = e.path;
    if (!P || e.pathI >= P.length) return false;
    let tgt = P[e.pathI];
    // advance past reached points
    while (tgt && Math.hypot(tgt.x - e.position.x, tgt.z - e.position.z) < (e.pathI === P.length - 1 ? 0.25 : 0.55)) {
      e.pathI++;
      tgt = P[e.pathI];
    }
    if (!tgt) return false;
    // look-ahead: skip to the next point when it is directly reachable
    const nxt = P[e.pathI + 1];
    if (nxt && (e.lookT = (e.lookT || 0) + 1) % 15 === 0 && Math.abs(nxt.y - e.position.y) < 0.3 && nav && nav.clear(e.position, nxt, nav.agentRadius)) { e.pathI++; tgt = nxt; }
    out.set(tgt.x - e.position.x, 0, tgt.z - e.position.z);
    const dist = out.length();
    const remain = dist + (e.pathI < P.length - 1 ? 2 : 0);
    const sp = Math.min(speed, Math.max(0.6, remain * 2.2));
    if (dist > 1e-4) out.multiplyScalar(sp / dist);
    return true;
  }

  // ---------------------------------------------------------------- cover
  const reserved = new Map();      // cover point -> enemy
  function release(e) { if (e.cover) { if (reserved.get(e.cover) === e) reserved.delete(e.cover); e.cover = null; } }
  function reserve(e, cp) { release(e); e.cover = cp; reserved.set(cp, e); }
  function isReserved(cp, e) { const o = reserved.get(cp); return o && o !== e && o.alive; }

  /**
   * Test heights for "is this cover hiding me": low cover (0.7–1.35 m planters,
   * balustrades) is judged at a kneeling mage's chest (0.62 m) leaning 0.15 m into
   * the obstacle; the head may still show over the lowest planters (a headshot
   * window, as in CoD). High cover is judged at standing head height.
   */
  const hideH = (cp) => (cp.height === 'low' ? 0.62 : 1.45);
  const peekPos = (cp, out, side = 0) => {
    if (cp.height === 'low') return out.set(cp.position.x, cp.position.y + 1.5, cp.position.z);
    // lean out sideways from high cover
    const s = side || 1;
    return out.set(cp.position.x - cp.normal.z * 0.75 * s, cp.position.y + 1.5, cp.position.z + cp.normal.x * 0.75 * s);
  };
  /** Does this cover still protect from `threat` (feet position + eye)? */
  function protects(cp, threatEye, strict = true) {
    _a.set(threatEye.x - cp.position.x, 0, threatEye.z - cp.position.z);
    const d = _a.length();
    if (d < 2.5) return false;
    _a.multiplyScalar(1 / d);
    const dot = cp.normal.x * _a.x + cp.normal.z * _a.z;
    if (dot < (strict ? 0.35 : 0.15)) return false;
    _b.set(cp.position.x + cp.normal.x * 0.15, cp.position.y + hideH(cp), cp.position.z + cp.normal.z * 0.15);
    return !physics.lineOfSight(_b, threatEye);
  }
  /** Peek side for high cover that has a clear line to the threat (0 = none). */
  function peekSide(cp, threatEye) {
    if (cp.height === 'low') { peekPos(cp, _c); return physics.lineOfSight(_c, threatEye) ? 1 : 0; }
    for (const s of [1, -1]) { peekPos(cp, _c, s); if (nav.clear(cp.position, _c.clone().setY(cp.position.y), 0.2) && physics.lineOfSight(_c, threatEye)) return s; }
    return 0;
  }

  /**
   * Choose a cover point. opts: { band:[min,max], maxTravel, flank:boolean, player, allies }
   * Returns { cp, side } or null. Cheap scoring first; LOS tests on the best few.
   */
  function chooseCover(e, threatPos, threatEye, opts = {}) {
    const cps = world.coverPoints || [];
    const band = opts.band || [8, 20];
    const maxTravel = opts.maxTravel ?? 20;
    const cands = [];
    for (const cp of cps) {
      const p = cp.position;
      if (Math.abs(p.y - e.position.y) > 2.6) continue;
      const dSelf = Math.hypot(p.x - e.position.x, p.z - e.position.z);
      if (dSelf > maxTravel) continue;
      const dT = Math.hypot(p.x - threatPos.x, p.z - threatPos.z);
      if (dT < band[0] * 0.7 || dT > band[1] * 1.35) continue;
      if (isReserved(cp, e)) continue;
      _a.set(threatPos.x - p.x, 0, threatPos.z - p.z).normalize();
      const dot = cp.normal.x * _a.x + cp.normal.z * _a.z;
      if (dot < 0.35) continue;
      let s = dot * 2.2;
      s -= dSelf * 0.09;
      s -= dT < band[0] ? (band[0] - dT) * 0.35 : dT > band[1] ? (dT - band[1]) * 0.2 : 0;
      if (cp.height === 'low') s += 0.25;
      if (opts.flank && opts.player) { const off = angleOffFacing(opts.player, p); s += off > 1.2 ? 2.5 + (off - 1.2) * 1.5 : -3; }
      // keep spacing from allies (and their covers)
      if (opts.allies) for (const o of opts.allies) {
        if (o === e || !o.alive) continue;
        const q = o.cover ? o.cover.position : o.position;
        const dd = Math.hypot(q.x - p.x, q.z - p.z);
        if (dd < 3) s -= (3 - dd) * 1.2;
      }
      cands.push([s, cp]);
    }
    cands.sort((x, y) => y[0] - x[0]);
    let best = null, bestS = -Infinity;
    for (let i = 0; i < Math.min(7, cands.length); i++) {
      const [s0, cp] = cands[i];
      if (s0 < bestS - 2) break;
      if (!protects(cp, threatEye)) continue;
      const side = peekSide(cp, threatEye);
      const s = s0 + (side ? 1.5 : -1.0);
      if (s > bestS) { bestS = s; best = { cp, side }; }
    }
    return best;
  }

  return { costPath, path, flankPath, follow, chooseCover, protects, peekSide, peekPos, hideH, reserve, release, reserved, angleOffFacing };
}
void _d;
