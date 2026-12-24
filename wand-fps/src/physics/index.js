// OWNER: core (physics). Static collision world (AABB / oriented boxes /
// triangle meshes in a hash-grid broadphase), ray & sphere casts, capsule
// collide-and-slide character mover with step-up / edge support / ground
// snapping, moving hitboxes (spheres + capsules on Object3Ds) and Verlet
// ragdolls. Contract: ARCHITECTURE.md §3.physics. Notes: ./NOTES.md
import * as THREE from 'three';
import { Grid } from './grid.js';
import {
  segmentAABB, closestPointAABB, closestPointTriangle, segmentTriangle, rayTriangle,
  raySlab, slabOut, raySphere, rayCapsule, closestPointSegment,
} from './geom.js';
import { createRagdollSystem, humanoidRagdollDef } from './ragdoll.js';

export const BOX = 0, OBB = 1, TRI = 2;
export const WALKABLE_Y = Math.cos(THREE.MathUtils.degToRad(46));   // slope limit 46°
const V = () => new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const ZERO = new THREE.Vector3();
const RD_STEP = 1 / 120;               // ragdoll step (= engine SIM_DT)

// scratch
const _a = V(), _b = V(), _s = V(), _p = V(), _la = V(), _lb = V(), _ls = V(), _lp = V();
const _n = V(), _t = V(), _o = V(), _d = V(), _q = V(), _m = V();

export default function createPhysics(ctx) {
  const grid = new Grid(2, 4096);
  const colliders = new Set();
  const hitboxes = [];
  const stats = { rays: 0, sphereCasts: 0, moves: 0, narrow: 0, contacts: 0 };
  let nextId = 1;

  // ---------------------------------------------------------------- statics
  function makeCollider(type, surface) {
    const c = { id: nextId++, type, surface: surface || 'stone', enabled: true, prims: [], userData: {} };
    colliders.add(c);
    return c;
  }
  function addPrim(c, prim) { prim.collider = c; c.prims.push(prim); grid.insert(prim); return prim; }

  function boxPrim(min, max) { return { kind: BOX, min: min.clone(), max: max.clone() }; }

  function obbPrim(center, half, quat) {
    const ax = new THREE.Vector3(1, 0, 0).applyQuaternion(quat);
    const ay = new THREE.Vector3(0, 1, 0).applyQuaternion(quat);
    const az = new THREE.Vector3(0, 0, 1).applyQuaternion(quat);
    const ex = Math.abs(ax.x) * half.x + Math.abs(ay.x) * half.y + Math.abs(az.x) * half.z;
    const ey = Math.abs(ax.y) * half.x + Math.abs(ay.y) * half.y + Math.abs(az.y) * half.z;
    const ez = Math.abs(ax.z) * half.x + Math.abs(ay.z) * half.y + Math.abs(az.z) * half.z;
    return {
      kind: OBB, center: center.clone(), half: half.clone(), ax, ay, az,
      lmin: half.clone().negate(), lmax: half.clone(),
      min: new THREE.Vector3(center.x - ex, center.y - ey, center.z - ez),
      max: new THREE.Vector3(center.x + ex, center.y + ey, center.z + ez),
    };
  }
  const _m4 = new THREE.Matrix4();
  const isAxisAligned = (q) => {
    // rotation maps axes onto axes (any 90° multiple) -> treat as AABB
    const m = _m4.makeRotationFromQuaternion(q).elements;
    for (let i = 0; i < 3; i++) {
      let big = 0;
      for (let j = 0; j < 3; j++) { const v = Math.abs(m[i * 4 + j]); if (v > 1e-5 && v < 1 - 1e-5) return false; if (v > 0.5) big++; }
      if (big !== 1) return false;
    }
    return true;
  };

  function toLocal(o, p, out) {
    const x = p.x - o.center.x, y = p.y - o.center.y, z = p.z - o.center.z;
    return out.set(x * o.ax.x + y * o.ax.y + z * o.ax.z, x * o.ay.x + y * o.ay.y + z * o.ay.z, x * o.az.x + y * o.az.y + z * o.az.z);
  }
  function dirToLocal(o, d, out) {
    return out.set(d.x * o.ax.x + d.y * o.ax.y + d.z * o.ax.z, d.x * o.ay.x + d.y * o.ay.y + d.z * o.ay.z, d.x * o.az.x + d.y * o.az.y + d.z * o.az.z);
  }
  function toWorld(o, l, out) {
    const x = l.x, y = l.y, z = l.z;
    return out.set(
      o.center.x + o.ax.x * x + o.ay.x * y + o.az.x * z,
      o.center.y + o.ax.y * x + o.ay.y * y + o.az.y * z,
      o.center.z + o.ax.z * x + o.ay.z * y + o.az.z * z,
    );
  }
  function dirToWorld(o, l, out) {
    const x = l.x, y = l.y, z = l.z;
    return out.set(o.ax.x * x + o.ay.x * y + o.az.x * z, o.ax.y * x + o.ay.y * y + o.az.y * z, o.ax.z * x + o.ay.z * y + o.az.z * z);
  }

  function addBox(min, max, surface = 'stone') {
    const c = makeCollider('box', surface);
    const lo = new THREE.Vector3(Math.min(min.x, max.x), Math.min(min.y, max.y), Math.min(min.z, max.z));
    const hi = new THREE.Vector3(Math.max(min.x, max.x), Math.max(min.y, max.y), Math.max(min.z, max.z));
    addPrim(c, boxPrim(lo, hi));
    c.min = lo; c.max = hi;
    return c;
  }

  function addOrientedBox(center, halfExtents, quaternion, surface = 'stone') {
    const q = quaternion || new THREE.Quaternion();
    if (isAxisAligned(q)) {
      const e = halfExtents;
      const ax = new THREE.Vector3(1, 0, 0).applyQuaternion(q), ay = new THREE.Vector3(0, 1, 0).applyQuaternion(q), az = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
      const ex = Math.abs(ax.x) * e.x + Math.abs(ay.x) * e.y + Math.abs(az.x) * e.z;
      const ey = Math.abs(ax.y) * e.x + Math.abs(ay.y) * e.y + Math.abs(az.y) * e.z;
      const ez = Math.abs(ax.z) * e.x + Math.abs(ay.z) * e.y + Math.abs(az.z) * e.z;
      return addBox(new THREE.Vector3(center.x - ex, center.y - ey, center.z - ez), new THREE.Vector3(center.x + ex, center.y + ey, center.z + ez), surface);
    }
    const c = makeCollider('obb', surface);
    const p = addPrim(c, obbPrim(center, halfExtents, q));
    c.min = p.min; c.max = p.max;
    return c;
  }

  const _e1 = V(), _e2 = V(), _cr = V();
  function addMesh(geometry, matrixWorld, surface = 'stone') {
    const c = makeCollider('mesh', surface);
    const pos = geometry.getAttribute('position');
    if (!pos) return c;
    const index = geometry.getIndex();
    const count = index ? index.count : pos.count;
    const m = matrixWorld || new THREE.Matrix4();
    const verts = new Array(pos.count);
    for (let i = 0; i < pos.count; i++) verts[i] = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m);
    const min = new THREE.Vector3(Infinity, Infinity, Infinity), max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
    for (let i = 0; i + 2 < count; i += 3) {
      const ia = index ? index.getX(i) : i, ib = index ? index.getX(i + 1) : i + 1, ic = index ? index.getX(i + 2) : i + 2;
      const a = verts[ia], b = verts[ib], cc = verts[ic];
      _e1.subVectors(b, a); _e2.subVectors(cc, a); _cr.crossVectors(_e1, _e2);
      const len = _cr.length();
      if (len < 1e-9) continue;                       // degenerate
      const n = _cr.clone().multiplyScalar(1 / len);
      const tmin = new THREE.Vector3(Math.min(a.x, b.x, cc.x), Math.min(a.y, b.y, cc.y), Math.min(a.z, b.z, cc.z));
      const tmax = new THREE.Vector3(Math.max(a.x, b.x, cc.x), Math.max(a.y, b.y, cc.y), Math.max(a.z, b.z, cc.z));
      addPrim(c, { kind: TRI, a, b, c: cc, n, min: tmin, max: tmax });
      min.min(tmin); max.max(tmax);
    }
    c.min = min; c.max = max;
    return c;
  }

  function addObjectBox(object, surface = 'stone') {
    object.updateWorldMatrix(true, false);
    const g = object.isMesh && object.geometry;
    if (g && g.type === 'BoxGeometry' && !object.isInstancedMesh) {
      if (!g.boundingBox) g.computeBoundingBox();
      const bb = g.boundingBox;
      const pos = V(), quat = new THREE.Quaternion(), scl = V();
      object.matrixWorld.decompose(pos, quat, scl);
      const lc = bb.getCenter(V());
      const half = bb.getSize(V()).multiply(scl).multiplyScalar(0.5);
      half.set(Math.abs(half.x), Math.abs(half.y), Math.abs(half.z));
      const center = lc.applyMatrix4(object.matrixWorld);
      return addOrientedBox(center, half, quat, surface);
    }
    const box = new THREE.Box3().setFromObject(object);
    return addBox(box.min, box.max, surface);
  }

  /**
   * Register every `userData.colliders` entry found in object's subtree.
   * Entry (object-local space): {min,max} | {center, half|halfExtents|size},
   * optional quaternion | rotation (Euler or [x,y,z]), surface. Returns collider[].
   */
  function addObjectColliders(object, surface = 'stone') {
    const out = [];
    object.updateWorldMatrix(true, true);
    const toV = (v) => (Array.isArray(v) ? new THREE.Vector3(v[0], v[1], v[2]) : new THREE.Vector3(v.x, v.y, v.z));
    object.traverse((o) => {
      const list = o.userData && o.userData.colliders;
      if (!Array.isArray(list)) return;
      const mw = o.matrixWorld;
      const wpos = V(), wq = new THREE.Quaternion(), ws = V();
      mw.decompose(wpos, wq, ws);
      for (const e of list) {
        let center, half;
        if (e.min && e.max) { const a = toV(e.min), b = toV(e.max); center = a.clone().add(b).multiplyScalar(0.5); half = b.clone().sub(a).multiplyScalar(0.5); }
        else if (e.center) { center = toV(e.center); half = e.half ? toV(e.half) : e.halfExtents ? toV(e.halfExtents) : e.size ? toV(e.size).multiplyScalar(0.5) : new THREE.Vector3(0.5, 0.5, 0.5); }
        else continue;
        const lq = e.quaternion ? e.quaternion.clone()
          : e.rotation ? new THREE.Quaternion().setFromEuler(Array.isArray(e.rotation) ? new THREE.Euler(e.rotation[0], e.rotation[1], e.rotation[2]) : e.rotation)
            : new THREE.Quaternion();
        const wc = center.applyMatrix4(mw);
        const q = wq.clone().multiply(lq);
        const h = new THREE.Vector3(Math.abs(half.x * ws.x), Math.abs(half.y * ws.y), Math.abs(half.z * ws.z));
        out.push(addOrientedBox(wc, h, q, e.surface || surface));
      }
    });
    return out;
  }

  function removeStatic(c) {
    if (!c || !colliders.has(c)) return;
    for (const p of c.prims) grid.remove(p);
    colliders.delete(c);
    c.enabled = false;
  }
  function setEnabled(c, on) { if (c) c.enabled = !!on; }

  // ------------------------------------------------------------- narrowphase
  /**
   * Contact between capsule segment [A,B] (radius r) and prim. Returns depth
   * (<= 0: none); writes normal into cn (pointing from prim to capsule), the
   * prim-side closest point into cp. ref = point on the side we came from.
   */
  function segContact(prim, A, B, r, ref, cn, cp) {
    stats.narrow++;
    let d2;
    if (prim.kind === BOX) d2 = segmentAABB(A, B, prim.min, prim.max, _s, cp);
    else if (prim.kind === OBB) {
      toLocal(prim, A, _la); toLocal(prim, B, _lb);
      d2 = segmentAABB(_la, _lb, prim.lmin, prim.lmax, _ls, _lp);
      toWorld(prim, _ls, _s); toWorld(prim, _lp, cp);
    } else d2 = segmentTriangle(A, B, prim, _s, cp);
    if (d2 >= r * r) return 0;
    if (d2 > 1e-12) {
      const d = Math.sqrt(d2);
      cn.subVectors(_s, cp).multiplyScalar(1 / d);
      return r - d;
    }
    // segment touches / pierces the primitive
    if (prim.kind === TRI) {
      cn.copy(prim.n);
      if (cn.dot(_t.subVectors(ref, prim.a)) < 0) cn.negate();
      const sa = cn.dot(_t.subVectors(A, prim.a)), sb = cn.dot(_t.subVectors(B, prim.a));
      return r - Math.min(sa, sb);
    }
    // box: minimum translation over face normals (local space)
    let la = A, lb = B, lo = prim.min, hi = prim.max;
    if (prim.kind === OBB) { la = _la; lb = _lb; lo = prim.lmin; hi = prim.lmax; }
    let best = Infinity, axis = 0, sign = 1;
    for (let i = 0; i < 3; i++) {
      const k = i === 0 ? 'x' : i === 1 ? 'y' : 'z';
      const segMin = Math.min(la[k], lb[k]), segMax = Math.max(la[k], lb[k]);
      const up = hi[k] - segMin + r, dn = segMax - lo[k] + r;
      if (up < best) { best = up; axis = i; sign = 1; }
      if (dn < best) { best = dn; axis = i; sign = -1; }
    }
    _t.set(0, 0, 0).setComponent(axis, sign);
    if (prim.kind === OBB) dirToWorld(prim, _t, cn); else cn.copy(_t);
    return best;
  }

  /** Sphere (center c, radius r) contact. Same outputs as segContact. */
  function sphereContact(prim, c, r, ref, cn, cp) {
    stats.narrow++;
    let d2;
    if (prim.kind === BOX) d2 = closestPointAABB(c, prim.min, prim.max, cp);
    else if (prim.kind === OBB) { toLocal(prim, c, _la); d2 = closestPointAABB(_la, prim.lmin, prim.lmax, _lp); toWorld(prim, _lp, cp); }
    else d2 = closestPointTriangle(c, prim.a, prim.b, prim.c, cp);
    if (d2 >= r * r) return 0;
    if (d2 > 1e-12) { const d = Math.sqrt(d2); cn.subVectors(c, cp).multiplyScalar(1 / d); return r - d; }
    if (prim.kind === TRI) {
      cn.copy(prim.n); if (cn.dot(_t.subVectors(ref, prim.a)) < 0) cn.negate();
      return r - cn.dot(_t.subVectors(c, prim.a));
    }
    return segContact(prim, c, c, r, ref, cn, cp);
  }

  /** Walkable face normal at a point on the prim surface (y <= 0 if none). */
  function supportNormal(prim, p, out) {
    if (prim.kind === BOX) return p.y >= prim.max.y - 1e-4 ? out.set(0, 1, 0) : out.set(0, 0, 0);
    if (prim.kind === TRI) { out.copy(prim.n); if (out.y < 0) out.negate(); return out; }
    toLocal(prim, p, _lp);
    let by = -2; out.set(0, 0, 0);
    const axes = [prim.ax, prim.ay, prim.az];
    for (let i = 0; i < 3; i++) {
      const k = i === 0 ? 'x' : i === 1 ? 'y' : 'z', h = prim.half[k];
      if (Math.abs(_lp[k] - h) < 2e-3 && axes[i].y > by) { by = axes[i].y; out.copy(axes[i]); }
      if (Math.abs(_lp[k] + h) < 2e-3 && -axes[i].y > by) { by = -axes[i].y; out.copy(axes[i]).negate(); }
    }
    return out;
  }

  // ------------------------------------------------------------ capsule move
  const GROUND = 1, SUPPORT = 2, CEIL = 3, WALL = 4;
  const _cn = V(), _cp = V(), _sn = V(), _ref = V();
  const mc = { r: 0.35, h: 1.8, cands: [], walkY: WALKABLE_Y };
  function newPhase() { return { ground: false, gn: new THREE.Vector3(0, 1, 0), gny: -2, gy: -Infinity, gsurf: null, gcol: null, wall: false, wn: V(), wdepth: 0, block: 1, ceil: false, walls: [] }; }
  function copyGround(dst, src) { dst.ground = src.ground; dst.gn.copy(src.gn); dst.gny = src.gny; dst.gy = src.gy; dst.gsurf = src.gsurf; dst.gcol = src.gcol; }

  function capsuleEnds(pos) {
    const r = mc.r, h = mc.h;
    _a.set(pos.x, pos.y + r, pos.z); _b.set(pos.x, pos.y + h - r, pos.z);
  }
  function classify(prim) {
    // uses _cn (normal), _cp (prim point), _a (bottom sphere centre)
    if (_cn.y >= mc.walkY) return GROUND;
    if (_cp.y < _a.y - 1e-5 && _cn.y > 0.02) {
      supportNormal(prim, _cp, _sn);
      if (_sn.y >= mc.walkY) return SUPPORT;
    }
    if (_cn.y <= -0.5) return CEIL;
    return WALL;
  }
  function overlapsAABB(prim, pos) {
    const r = mc.r;
    return !(prim.max.x < pos.x - r || prim.min.x > pos.x + r || prim.max.z < pos.z - r || prim.min.z > pos.z + r || prim.max.y < pos.y || prim.min.y > pos.y + mc.h);
  }
  /** Depenetrate pos (feet) against mc.cands. ref = capsule centre before the substep. */
  function resolve(pos, ref, ph, moveDir) {
    const cands = mc.cands, r = mc.r;
    for (let iter = 0; iter < 6; iter++) {
      // pass 1: the strongest ground/support contact pushes vertically
      capsuleEnds(pos);
      let bestDy = 0, bestPrim = null, bestNy = 0, bestCy = 0;
      for (let i = 0; i < cands.length; i++) {
        const prim = cands[i];
        if (!prim.collider.enabled || !overlapsAABB(prim, pos)) continue;
        const depth = segContact(prim, _a, _b, r, ref, _cn, _cp);
        if (depth <= 1e-6) continue;
        const cls = classify(prim);
        let dy = 0, gny = 0;
        if (cls === GROUND) {
          dy = depth / _cn.y;
          if (_cp.y < _a.y - 1e-5) {
            const dx = _cp.x - _a.x, dz = _cp.z - _a.z, x2 = dx * dx + dz * dz;
            if (x2 < r * r) { const e = (_cp.y + Math.sqrt(r * r - x2)) - _a.y; if (e > 1e-5 && e < dy) dy = e; }
          }
          gny = _cn.y; _n.copy(_cn);
        } else if (cls === SUPPORT) {
          const dx = _cp.x - _a.x, dz = _cp.z - _a.z, x2 = dx * dx + dz * dz;
          if (x2 >= r * r) continue;
          dy = (_cp.y + Math.sqrt(r * r - x2)) - _a.y;
          gny = _sn.y; _n.copy(_sn);
        } else continue;
        if (dy > bestDy) { bestDy = dy; bestPrim = prim; bestNy = gny; bestCy = _cp.y; _m.copy(_n); }
      }
      if (bestPrim) {
        pos.y += bestDy + 1e-6;
        ph.ground = true;
        if (bestNy > ph.gny) { ph.gny = bestNy; ph.gn.copy(_m); ph.gsurf = bestPrim.collider.surface; ph.gcol = bestPrim.collider; }
        if (bestCy > ph.gy) ph.gy = bestCy;
        stats.contacts++;
        continue;
      }
      // pass 2: walls and ceilings (Gauss–Seidel)
      let moved = false;
      for (let i = 0; i < cands.length; i++) {
        const prim = cands[i];
        if (!prim.collider.enabled || !overlapsAABB(prim, pos)) continue;
        capsuleEnds(pos);
        const depth = segContact(prim, _a, _b, r, ref, _cn, _cp);
        if (depth <= 1e-6) continue;
        const cls = classify(prim);
        if (cls === GROUND || cls === SUPPORT) continue;
        stats.contacts++;
        if (cls === CEIL) {
          pos.addScaledVector(_cn, depth + 1e-6);
          ph.ceil = true;
        } else {
          const L = Math.hypot(_cn.x, _cn.z);
          if (L < 1e-4) pos.addScaledVector(_cn, depth + 1e-6);
          else {
            const nx = _cn.x / L, nz = _cn.z / L;
            const s = (depth + 1e-6) / L;
            pos.x += nx * s; pos.z += nz * s;
            if (depth > ph.wdepth || !ph.wall) { ph.wdepth = depth; ph.wn.set(nx, 0, nz); }
            if (moveDir) { const dd = nx * moveDir.x + nz * moveDir.z; if (dd < ph.block) ph.block = dd; }
            if (ph.walls.length < 4) {
              let dup = false;
              for (const w of ph.walls) if (w.x * nx + w.z * nz > 0.98) { dup = true; break; }
              if (!dup) ph.walls.push(new THREE.Vector3(nx, 0, nz));
            }
          }
          ph.wall = true;
        }
        moved = true;
      }
      if (!moved) break;
    }
  }

  const _hd = V();
  function slide(pos, dx, dz, ph) {
    const len = Math.hypot(dx, dz);
    if (len < 1e-9) return;
    _hd.set(dx / len, 0, dz / len);
    const n = Math.max(1, Math.ceil(len / (mc.r * 0.45)));
    const sx = dx / n, sz = dz / n;
    for (let i = 0; i < n; i++) {
      _ref.set(pos.x, pos.y + mc.h * 0.5, pos.z);
      pos.x += sx; pos.z += sz;
      resolve(pos, _ref, ph, _hd);
    }
  }
  /** Vertical move; stops early on ground (down) / ceiling (up). Returns achieved dy. */
  function vertical(pos, dy, ph) {
    if (Math.abs(dy) < 1e-9) return 0;
    const y0 = pos.y;
    const n = Math.max(1, Math.ceil(Math.abs(dy) / (mc.r * 0.45)));
    const s = dy / n;
    for (let i = 0; i < n; i++) {
      _ref.set(pos.x, pos.y + mc.h * 0.5, pos.z);
      const g0 = ph.ground, c0 = ph.ceil;
      ph.ground = false; ph.ceil = false;
      pos.y += s;
      resolve(pos, _ref, ph, null);
      const hitG = ph.ground, hitC = ph.ceil;
      ph.ground = hitG || g0; ph.ceil = hitC || c0;
      if ((dy < 0 && hitG) || (dy > 0 && hitC)) break;
    }
    return pos.y - y0;
  }

  // Exact downward sweep of the capsule's bottom sphere against mc.cands (used
  // by the step-up pass: substepped depenetration could skip the narrow window
  // in which a rounded bottom rests on a step edge).
  const _sw = V(), _swn = V(), _swcp = V(), _DOWN = new THREE.Vector3(0, -1, 0);
  function stepDown(pos, maxDrop, ph) {
    const r = mc.r;
    _sw.set(pos.x, pos.y + r, pos.z);
    let best = maxDrop, bp = null;
    for (const prim of mc.cands) {
      if (!prim.collider.enabled) continue;
      const t = sphereCastPrim(prim, _sw, _DOWN, r, best, _n);
      if (t >= 0 && t <= best) { best = t; bp = prim; _swn.copy(_n); _swcp.copy(_cp); }
    }
    if (!bp) { pos.y -= maxDrop; return; }
    pos.y -= Math.max(0, best - 1e-4);
    // classify the support
    let gn = null;
    if (_swn.y >= mc.walkY) gn = _swn;
    else if (_swcp.y < pos.y + r - 1e-5 && _swn.y > 0.02) { supportNormal(bp, _swcp, _sn); if (_sn.y >= mc.walkY) gn = _sn; }
    if (!gn) return;
    ph.ground = true; ph.gn.copy(gn); ph.gny = gn.y; ph.gy = _swcp.y; ph.gsurf = bp.collider.surface; ph.gcol = bp.collider;
  }

  const _start = V(), _pa = V(), _pb = V(), _gmin = V(), _gmax = V();
  /**
   * moveCapsule(feet, radius, height, delta, {stepHeight, snap, walkableY})
   * -> {position, grounded, groundNormal, groundSurface, groundCollider,
   *     hitWall, wallNormal, wallNormals[], hitCeiling, stepped, snapped}
   */
  function moveCapsule(feet, radius, height, delta, opts = {}) {
    stats.moves++;
    const stepH = opts.stepHeight ?? (delta.y <= 1e-6 ? 0.45 : 0);
    const snap = opts.snap ?? 0;
    mc.r = radius; mc.h = Math.max(height, 2 * radius + 1e-3); mc.walkY = opts.walkableY ?? WALKABLE_Y;
    const res = {
      position: feet.clone(), grounded: false, groundNormal: new THREE.Vector3(0, 1, 0), groundSurface: null, groundCollider: null,
      hitWall: false, wallNormal: new THREE.Vector3(), wallNormals: [], hitCeiling: false, stepped: 0, snapped: 0,
    };
    const m = radius + 0.1;
    _gmin.set(Math.min(feet.x, feet.x + delta.x) - m, Math.min(feet.y, feet.y + delta.y) - snap - 0.1, Math.min(feet.z, feet.z + delta.z) - m);
    _gmax.set(Math.max(feet.x, feet.x + delta.x) + m, Math.max(feet.y, feet.y + delta.y) + mc.h + stepH + 0.1, Math.max(feet.z, feet.z + delta.z) + m);
    grid.query(_gmin, _gmax, mc.cands);

    const pos = res.position;
    const phA = newPhase();
    // initial depenetration (teleports, closing doors, crouch -> stand)
    _ref.set(pos.x, pos.y + mc.h * 0.5, pos.z);
    resolve(pos, _ref, phA, null);
    _start.copy(pos);
    const hlen = Math.hypot(delta.x, delta.z);
    slide(pos, delta.x, delta.z, phA);
    let used = phA, stepped = false;
    if (stepH > 0 && hlen > 1e-6 && phA.wall && phA.block < -0.2) {
      const hx = delta.x / hlen, hz = delta.z / hlen;
      const progA = (pos.x - _start.x) * hx + (pos.z - _start.z) * hz;
      if (progA < hlen * 0.98) {
        _pb.copy(_start);
        const phB = newPhase();
        const rise = vertical(_pb, stepH, phB);
        if (rise > 0.05) {
          const phB2 = newPhase();
          slide(_pb, delta.x, delta.z, phB2);
          const phB3 = newPhase();
          stepDown(_pb, rise + 0.05 + Math.max(0, -delta.y), phB3);
          const progB = (_pb.x - _start.x) * hx + (_pb.z - _start.z) * hz;
          // the supporting surface (not the rounded capsule bottom) must be within stepHeight
          if (phB3.ground && phB3.gny >= mc.walkY - 1e-4 && phB3.gy - _start.y <= stepH + 1e-3 && _pb.y - _start.y <= stepH + 1e-3 && progB > progA + 1e-4) {
            pos.copy(_pb);
            copyGround(phB2, phB3);
            phB2.ceil = phB2.ceil || phB.ceil;
            used = phB2; stepped = true;
            res.stepped = Math.max(0, pos.y - _start.y);
          }
        }
      }
    }
    const phV = newPhase();
    if (!stepped || delta.y > 0) vertical(pos, delta.y, phV);
    else copyGround(phV, used);
    // ground probe / snap (never while moving up)
    if (!(phV.ground && phV.gny >= mc.walkY - 1e-4) && delta.y <= 1e-6) {
      _pa.copy(pos);
      const phS = newPhase();
      vertical(_pa, -(snap > 0 ? snap : 0.03), phS);
      if (phS.ground && phS.gny >= mc.walkY - 1e-4) {
        res.snapped = pos.y - _pa.y;
        pos.copy(_pa);
        copyGround(phV, phS);
      }
    }
    res.grounded = phV.ground && phV.gny >= mc.walkY - 1e-4;
    if (!res.grounded && used.ground && used.gny >= mc.walkY - 1e-4 && delta.y <= 1e-6) copyGround(phV, used), res.grounded = true;
    if (phV.ground) { res.groundNormal.copy(phV.gn); res.groundSurface = phV.gsurf; res.groundCollider = phV.gcol; }
    res.hitWall = used.wall || phV.wall;
    if (used.wall) res.wallNormal.copy(used.wn); else if (phV.wall) res.wallNormal.copy(phV.wn);
    for (const w of used.walls) res.wallNormals.push(w);
    for (const w of phV.walls) if (res.wallNormals.length < 4) res.wallNormals.push(w);
    res.hitCeiling = used.ceil || phV.ceil || phA.ceil;
    return res;
  }

  /** True if a capsule at feet overlaps static geometry by more than tolerance. */
  function testCapsule(feet, radius, height, opts = {}) {
    const tol = opts.tolerance ?? 0.01;
    mc.r = radius; mc.h = Math.max(height, 2 * radius + 1e-3);
    _gmin.set(feet.x - radius - 0.05, feet.y - 0.05, feet.z - radius - 0.05);
    _gmax.set(feet.x + radius + 0.05, feet.y + mc.h + 0.05, feet.z + radius + 0.05);
    grid.query(_gmin, _gmax, mc.cands);
    capsuleEnds(feet);
    _ref.set(feet.x, feet.y + mc.h * 0.5, feet.z);
    for (const prim of mc.cands) {
      if (!prim.collider.enabled) continue;
      const d = segContact(prim, _a, _b, radius, _ref, _cn, _cp);
      if (d > tol) return true;
    }
    return false;
  }

  // ----------------------------------------------------------------- queries
  function wantStatic(c, opts) {
    if (!c.enabled || c.moveOnly) return false;   // moveOnly: invisible walls stop bodies, never rays
    const ig = opts.ignoreStatic;
    if (ig && (ig === c || (Array.isArray(ig) && ig.includes(c)))) return false;
    return true;
  }
  function ignoredActor(actor, opts) {
    const ig = opts.ignore;
    if (!ig) return false;
    if (ig === actor) return true;
    if (Array.isArray(ig)) return ig.includes(actor);
    if (ig instanceof Set) return ig.has(actor);
    return false;
  }

  // ---- hitboxes
  const _hc = V(), _ha = V(), _hb = V(), _hx = V();
  function hitboxShape(hb) {
    if (hb.object) _hc.copy(hb.offset || ZERO).applyMatrix4(hb.object.matrixWorld);
    else _hc.copy(hb.position || ZERO);
    const r = hb.radius;
    if (hb.height && hb.height > 2 * r) {
      const half = hb.height * 0.5 - r;
      _hx.copy(hb.axis || UP);
      if (hb.object) _hx.transformDirection(hb.object.matrixWorld);
      _ha.copy(_hc).addScaledVector(_hx, -half); _hb.copy(_hc).addScaledVector(_hx, half);
      return true;
    }
    return false;
  }
  function hitboxActive(hb, opts) {
    if (hb.enabled === false) return false;
    if (hb.actor && hb.actor.alive === false) return false;
    if (ignoredActor(hb.actor, opts)) return false;
    if (opts.team && hb.actor && hb.actor.team === opts.team) return false;
    return true;
  }

  function normDir(dir) { _d.copy(dir); const l = _d.length(); if (l < 1e-12) return false; _d.multiplyScalar(1 / l); return true; }

  /** Ray vs one static prim. Returns t or -1; writes normal into _n. */
  function rayPrim(prim, o, d, tMax) {
    stats.narrow++;
    if (prim.kind === BOX) {
      const t = raySlab(o.x, o.y, o.z, d.x, d.y, d.z, prim.min.x, prim.min.y, prim.min.z, prim.max.x, prim.max.y, prim.max.z, tMax);
      if (t < 0) return -1;
      if (slabOut.axis < 0) _n.copy(d).negate(); else _n.set(0, 0, 0).setComponent(slabOut.axis, slabOut.sign);
      return t;
    }
    if (prim.kind === OBB) {
      toLocal(prim, o, _la); dirToLocal(prim, d, _lb);
      const t = raySlab(_la.x, _la.y, _la.z, _lb.x, _lb.y, _lb.z, prim.lmin.x, prim.lmin.y, prim.lmin.z, prim.lmax.x, prim.lmax.y, prim.lmax.z, tMax);
      if (t < 0) return -1;
      if (slabOut.axis < 0) _n.copy(d).negate(); else { _t.set(0, 0, 0).setComponent(slabOut.axis, slabOut.sign); dirToWorld(prim, _t, _n); }
      return t;
    }
    const t = rayTriangle(o.x, o.y, o.z, d.x, d.y, d.z, prim, tMax);
    if (t < 0) return -1;
    _n.copy(prim.n); if (_n.dot(d) > 0) _n.negate();
    return t;
  }

  function raycast(origin, dir, maxDist = 1000, opts = {}) {
    stats.rays++;
    if (!normDir(dir)) return null;
    const d = _d.clone();
    const o = origin.clone();
    let best = maxDist, hit = null;
    const bn = V();
    if (opts.statics !== false) {
      grid.walkRay(o, d, maxDist, (list, tEnter, tExit, stamp) => {
        for (let i = 0; i < list.length; i++) {
          const prim = list[i];
          if (prim._stamp === stamp) continue;
          prim._stamp = stamp;
          if (!wantStatic(prim.collider, opts)) continue;
          const t = rayPrim(prim, o, d, best);
          if (t >= 0 && t < best) { best = t; bn.copy(_n); hit = { surface: prim.collider.surface, static: prim.collider }; }
        }
        return hit !== null && best <= tExit;
      });
    }
    if (opts.hitboxes !== false) {
      for (const hb of hitboxes) {
        if (!hitboxActive(hb, opts)) continue;
        const cap = hitboxShape(hb);
        const t = cap ? rayCapsule(o, d, _ha, _hb, hb.radius, best) : raySphere(o, d, _hc, hb.radius, best);
        if (t < 0 || t >= best) continue;
        best = t;
        _p.copy(o).addScaledVector(d, t);
        if (cap) closestPointSegment(_p, _ha, _hb, _q); else _q.copy(_hc);
        bn.subVectors(_p, _q); if (bn.lengthSq() < 1e-12) bn.copy(d).negate(); bn.normalize();
        hit = { surface: hb.surface || 'flesh', actor: hb.actor, part: hb.part, hitbox: hb };
      }
    }
    if (!hit) return null;
    hit.distance = best;
    hit.point = o.clone().addScaledVector(d, best);
    hit.normal = bn;
    return hit;
  }

  // sphere cast: conservative advancement per candidate
  const _sc = V(), _scands = [];
  function primDistance(prim, p, cp) {
    stats.narrow++;
    if (prim.kind === BOX) return Math.sqrt(closestPointAABB(p, prim.min, prim.max, cp));
    if (prim.kind === OBB) { toLocal(prim, p, _la); const d2 = closestPointAABB(_la, prim.lmin, prim.lmax, _lp); toWorld(prim, _lp, cp); return Math.sqrt(d2); }
    return Math.sqrt(closestPointTriangle(p, prim.a, prim.b, prim.c, cp));
  }
  function sphereCastPrim(prim, o, d, r, tMax, outN) {
    const t0 = raySlab(o.x, o.y, o.z, d.x, d.y, d.z, prim.min.x - r, prim.min.y - r, prim.min.z - r, prim.max.x + r, prim.max.y + r, prim.max.z + r, tMax);
    if (t0 < 0) return -1;
    let t = t0;
    for (let i = 0; i < 64; i++) {
      _sc.copy(o).addScaledVector(d, t);
      const dist = primDistance(prim, _sc, _cp);
      if (dist <= r + 1e-4) {
        if (dist > 1e-6) outN.subVectors(_sc, _cp).multiplyScalar(1 / dist);
        else if (prim.kind === TRI) { outN.copy(prim.n); if (outN.dot(d) > 0) outN.negate(); }
        else outN.copy(d).negate();
        return t;
      }
      t += dist - r;
      if (t > tMax) return -1;
    }
    return -1;
  }

  function sphereCast(origin, dir, radius, maxDist = 100, opts = {}) {
    stats.sphereCasts++;
    if (!normDir(dir)) return null;
    const d = _d.clone(), o = origin.clone();
    let best = maxDist, hit = null;
    const bn = V(), tn = V();
    if (opts.statics !== false) {
      const CH = 6;
      const chunks = Math.max(1, Math.ceil(maxDist / CH));
      const stamp = grid.nextStamp();
      for (let k = 0; k < chunks && (!hit || best > k * CH); k++) {
        const ta = k * CH, tb = Math.min(maxDist, (k + 1) * CH);
        _gmin.set(Math.min(o.x + d.x * ta, o.x + d.x * tb) - radius, Math.min(o.y + d.y * ta, o.y + d.y * tb) - radius, Math.min(o.z + d.z * ta, o.z + d.z * tb) - radius);
        _gmax.set(Math.max(o.x + d.x * ta, o.x + d.x * tb) + radius, Math.max(o.y + d.y * ta, o.y + d.y * tb) + radius, Math.max(o.z + d.z * ta, o.z + d.z * tb) + radius);
        grid.query(_gmin, _gmax, _scands);
        for (const prim of _scands) {
          if (prim._seen === stamp) continue;
          prim._seen = stamp;
          if (!wantStatic(prim.collider, opts)) continue;
          const t = sphereCastPrim(prim, o, d, radius, best, tn);
          if (t >= 0 && t < best) { best = t; bn.copy(tn); hit = { surface: prim.collider.surface, static: prim.collider }; }
        }
      }
    }
    if (opts.hitboxes !== false) {
      for (const hb of hitboxes) {
        if (!hitboxActive(hb, opts)) continue;
        const cap = hitboxShape(hb);
        const R = hb.radius + radius;
        const t = cap ? rayCapsule(o, d, _ha, _hb, R, best) : raySphere(o, d, _hc, R, best);
        if (t < 0 || t >= best) continue;
        best = t;
        _p.copy(o).addScaledVector(d, t);
        if (cap) closestPointSegment(_p, _ha, _hb, _q); else _q.copy(_hc);
        bn.subVectors(_p, _q); if (bn.lengthSq() < 1e-12) bn.copy(d).negate(); bn.normalize();
        hit = { surface: hb.surface || 'flesh', actor: hb.actor, part: hb.part, hitbox: hb };
      }
    }
    if (!hit) return null;
    hit.distance = best;
    const center = o.clone().addScaledVector(d, best);
    hit.center = center;                                     // sphere centre at impact
    hit.point = center.clone().addScaledVector(bn, -radius); // contact point
    hit.normal = bn;
    return hit;
  }

  function overlapSphere(center, radius, opts = {}) {
    const out = [];
    for (const hb of hitboxes) {
      if (!hitboxActive(hb, opts)) continue;
      if (out.includes(hb.actor)) continue;
      const cap = hitboxShape(hb);
      let d2;
      if (cap) { closestPointSegment(center, _ha, _hb, _q); d2 = _q.distanceToSquared(center); }
      else d2 = _hc.distanceToSquared(center);
      const R = radius + hb.radius;
      if (d2 <= R * R) out.push(hb.actor);
    }
    return out;
  }

  /** Static colliders overlapping a sphere. */
  function overlapStatics(center, radius) {
    _gmin.set(center.x - radius, center.y - radius, center.z - radius);
    _gmax.set(center.x + radius, center.y + radius, center.z + radius);
    const list = grid.query(_gmin, _gmax, []);
    const out = new Set();
    for (const prim of list) {
      if (!prim.collider.enabled) continue;
      if (primDistance(prim, center, _cp) <= radius) out.add(prim.collider);
    }
    return [...out];
  }

  function lineOfSight(a, b, opts = {}) {
    const dv = new THREE.Vector3().subVectors(b, a);
    const dist = dv.length();
    if (dist < 1e-6) return true;
    return !raycast(a, dv, dist - 1e-3, { ...opts, hitboxes: false });
  }

  /** Ground directly below a point: hit | null (radius > 0 uses a sphere cast). */
  function groundAt(position, maxDrop = 50, radius = 0) {
    const down = new THREE.Vector3(0, -1, 0);
    return radius > 0 ? sphereCast(position, down, radius, maxDrop, { hitboxes: false }) : raycast(position, down, maxDrop, { hitboxes: false });
  }

  function addHitbox(h) {
    if (h.object && !h.offset) h.offset = new THREE.Vector3();
    if (!h.object && !h.position) h.position = new THREE.Vector3();
    if (h.enabled === undefined) h.enabled = true;
    hitboxes.push(h);
    return h;
  }
  function removeHitbox(h) { const i = hitboxes.indexOf(h); if (i >= 0) hitboxes.splice(i, 1); }
  function removeActorHitboxes(actor) { for (let i = hitboxes.length - 1; i >= 0; i--) if (hitboxes[i].actor === actor) hitboxes.splice(i, 1); }

  // ---------------------------------------------------------------- ragdolls
  const _rcands = [];
  const ragdollSys = createRagdollSystem({
    gather(min, max) { return grid.query(min, max, _rcands); },
    sphereContact,
    raycastStatic(o, d, dist) { return raycast(o, d, dist, { hitboxes: false }); },
    events: ctx.events,
  });

  let rdAcc = 0;                       // slow motion: ragdolls step at the fixed rate, less often
  const api = {
    name: 'physics',
    BOX, OBB, TRI, WALKABLE_Y,
    grid, stats, hitboxes, colliders,
    get statics() { return [...colliders]; },
    addBox, addOrientedBox, addMesh, addObjectBox, addObjectColliders, removeStatic, setEnabled,
    raycast, sphereCast, overlapSphere, overlapStatics, lineOfSight, groundAt,
    moveCapsule, testCapsule,
    addHitbox, removeHitbox, removeActorHitboxes,
    createRagdoll: (def) => ragdollSys.create(def),
    humanoidRagdollDef,
    ragdolls: ragdollSys.list,
    clearRagdolls: () => ragdollSys.clear(),
    update(dt) {
      rdAcc += dt;
      if (rdAcc < RD_STEP - 1e-9) return;
      rdAcc = Math.max(0, rdAcc - RD_STEP);
      ragdollSys.step(RD_STEP);
    },
    preRender() { ragdollSys.sync(); },
  };
  return api;
}
