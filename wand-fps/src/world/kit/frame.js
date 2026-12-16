// OWNER: world. Local placement frames + the static-collision registry.
//
// Frame: origin + yaw (multiples of 90° for facades so local boxes map to
// exact world AABBs). f.m(x,y,z,ry,...) → Matrix4 for stamping parts,
// f.p(x,y,z) → world [x,y,z], f.box(...) → world AABB.
//
// Solids: wraps ctx.physics. Every collider is also recorded as an AABB with
// tags so the nav builder / cover generator can reason about obstacles
// without touching the physics broadphase.
import * as THREE from 'three';
import { M } from './mesher.js';

export class Frame {
  constructor(x = 0, y = 0, z = 0, ry = 0) {
    this.o = [x, y, z]; this.ry = ry;
    this.c = Math.cos(ry); this.s = Math.sin(ry);
    this.base = M(x, y, z, ry);
  }
  /** local → world point */
  p(x, y, z) { return [this.o[0] + x * this.c + z * this.s, this.o[1] + y, this.o[2] - x * this.s + z * this.c]; }
  /** local direction → world */
  d(x, y, z) { return [x * this.c + z * this.s, y, -x * this.s + z * this.c]; }
  /** Matrix for a part placed at local (x,y,z) with extra yaw and scale. */
  m(x = 0, y = 0, z = 0, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0) {
    return this.base.clone().multiply(M(x, y, z, ry, sx, sy, sz, rx));
  }
  /** local AABB → world AABB [x0,y0,z0,x1,y1,z1] */
  box(x0, y0, z0, x1, y1, z1) {
    const a = this.p(x0, y0, z0), b = this.p(x1, y1, z1), c = this.p(x0, y0, z1), d = this.p(x1, y1, z0);
    return [Math.min(a[0], b[0], c[0], d[0]), Math.min(y0, y1) + this.o[1], Math.min(a[2], b[2], c[2], d[2]),
      Math.max(a[0], b[0], c[0], d[0]), Math.max(y0, y1) + this.o[1], Math.max(a[2], b[2], c[2], d[2])];
  }
  /** world yaw of a local yaw */
  yaw(ry = 0) { return this.ry + ry; }
}

export class Solids {
  constructor(physics) {
    this.physics = physics;
    this.list = [];        // { min:[3], max:[3], surface, tags:Set, collider }
  }
  /** World AABB collider. opts: { nav=true (blocks nav), cover:'low'|'high'|null, tag } */
  box(x0, y0, z0, x1, y1, z1, surface = 'stone', opts = {}) {
    const min = new THREE.Vector3(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1));
    const max = new THREE.Vector3(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1));
    const collider = opts.noPhysics ? null : this.physics.addBox(min, max, surface);
    const rec = { min: [min.x, min.y, min.z], max: [max.x, max.y, max.z], surface, nav: opts.nav !== false, cover: opts.cover || null, tag: opts.tag || null, collider, zone: opts.zone || null };
    this.list.push(rec);
    return rec;
  }
  /** Local-frame box. */
  fbox(f, x0, y0, z0, x1, y1, z1, surface = 'stone', opts = {}) {
    const b = f.box(x0, y0, z0, x1, y1, z1);
    return this.box(b[0], b[1], b[2], b[3], b[4], b[5], surface, opts);
  }
  /** Oriented box (any yaw); recorded with its conservative AABB. */
  obox(cx, cy, cz, sx, sy, sz, ry, surface = 'stone', opts = {}) {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry);
    const collider = this.physics.addOrientedBox(new THREE.Vector3(cx, cy, cz), new THREE.Vector3(sx / 2, sy / 2, sz / 2), q, surface);
    const c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry));
    const ex = (sx * c + sz * s) / 2, ez = (sx * s + sz * c) / 2;
    const rec = { min: [cx - ex, cy - sy / 2, cz - ez], max: [cx + ex, cy + sy / 2, cz + ez], surface, nav: opts.nav !== false, cover: opts.cover || null, tag: opts.tag || null, collider, obb: { cx, cz, sx, sz, ry } };
    this.list.push(rec);
    return rec;
  }
  /** Triangle-list collider (world space): tris = [[a,b,c], ...] with a,b,c = [x,y,z]. */
  tris(list, surface = 'stone', opts = {}) {
    const arr = new Float32Array(list.length * 9);
    let o = 0;
    for (const t of list) for (const p of t) { arr[o++] = p[0]; arr[o++] = p[1]; arr[o++] = p[2]; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const c = this.mesh(g, surface, opts);
    g.dispose();
    return c;
  }
  /** Triangle mesh collider from an Acc / BufferGeometry already in world space. */
  mesh(geometry, surface = 'stone', opts = {}) {
    if (geometry.toGeometry) { const g = geometry.toGeometry(); const c = this.mesh(g, surface, opts); g.dispose(); return c; }
    const collider = this.physics.addMesh(geometry, null, surface);
    if (opts.record) this.list.push({ min: [collider.min.x, collider.min.y, collider.min.z], max: [collider.max.x, collider.max.y, collider.max.z], surface, nav: opts.nav !== false, cover: opts.cover || null, tag: opts.tag || null, collider });
    return collider;
  }
}
