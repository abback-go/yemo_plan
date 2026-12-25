// OWNER: core (physics). Uniform 3D hash grid broadphase for static
// primitives (boxes, oriented boxes, triangles). Items carry a world AABB
// (min/max Vector3). Items spanning very many cells go into an always-tested
// "large" list instead of being stamped into thousands of cells.

const OFF = 32768;
const key = (ix, iy, iz) => ((ix + OFF) * 65536 + (iz + OFF)) * 1024 + (iy + 512);

export class Grid {
  constructor(cellSize = 2, maxCellsPerItem = 4096) {
    this.cell = cellSize;
    this.inv = 1 / cellSize;
    this.map = new Map();
    this.large = [];
    this.maxCells = maxCellsPerItem;
    this.stamp = 1;
    this.count = 0;
    // world bounds of everything inserted (for ray clipping)
    this.bmin = [Infinity, Infinity, Infinity];
    this.bmax = [-Infinity, -Infinity, -Infinity];
  }

  _range(min, max) {
    const inv = this.inv;
    return [
      Math.floor(min.x * inv), Math.floor(min.y * inv), Math.floor(min.z * inv),
      Math.floor(max.x * inv), Math.floor(max.y * inv), Math.floor(max.z * inv),
    ];
  }

  insert(item) {
    const [x0, y0, z0, x1, y1, z1] = this._range(item.min, item.max);
    const n = (x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1);
    item._stamp = 0;
    item._cells = null;
    this.count++;
    const b0 = this.bmin, b1 = this.bmax;
    if (item.min.x < b0[0]) b0[0] = item.min.x; if (item.min.y < b0[1]) b0[1] = item.min.y; if (item.min.z < b0[2]) b0[2] = item.min.z;
    if (item.max.x > b1[0]) b1[0] = item.max.x; if (item.max.y > b1[1]) b1[1] = item.max.y; if (item.max.z > b1[2]) b1[2] = item.max.z;
    if (n > this.maxCells) { this.large.push(item); item._large = true; return; }
    const cells = [];
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) {
      const k = key(x, y, z);
      let list = this.map.get(k);
      if (!list) { list = []; this.map.set(k, list); }
      list.push(item);
      cells.push(k);
    }
    item._cells = cells;
  }

  remove(item) {
    this.count--;
    if (item._large) { const i = this.large.indexOf(item); if (i >= 0) this.large.splice(i, 1); return; }
    if (!item._cells) return;
    for (const k of item._cells) {
      const list = this.map.get(k);
      if (!list) continue;
      const i = list.indexOf(item);
      if (i >= 0) { list[i] = list[list.length - 1]; list.pop(); }
      if (!list.length) this.map.delete(k);
    }
    item._cells = null;
  }

  /** New dedupe stamp for a query. */
  nextStamp() { return ++this.stamp; }

  /**
   * Collect unique items whose cells overlap the AABB [min,max] into out (array).
   * AABB overlap of the item itself is also checked.
   */
  query(min, max, out) {
    const stamp = ++this.stamp;
    out.length = 0;
    for (const it of this.large) {
      if (it.max.x < min.x || it.min.x > max.x || it.max.y < min.y || it.min.y > max.y || it.max.z < min.z || it.min.z > max.z) continue;
      it._stamp = stamp; out.push(it);
    }
    const [x0, y0, z0, x1, y1, z1] = this._range(min, max);
    const n = (x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1);
    if (n > 20000) {
      // pathological query: scan every cell list instead
      for (const list of this.map.values()) for (const it of list) this._consider(it, min, max, stamp, out);
      return out;
    }
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) {
      const list = this.map.get(key(x, y, z));
      if (!list) continue;
      for (let i = 0; i < list.length; i++) this._consider(list[i], min, max, stamp, out);
    }
    return out;
  }

  _consider(it, min, max, stamp, out) {
    if (it._stamp === stamp) return;
    it._stamp = stamp;
    if (it.max.x < min.x || it.min.x > max.x || it.max.y < min.y || it.min.y > max.y || it.max.z < min.z || it.min.z > max.z) return;
    out.push(it);
  }

  /**
   * Walk the cells pierced by the ray o + t*d (d unit), t in [0,tMax], in order
   * (3D DDA, Amanatides–Woo). visit(list, tEnter, tExit, stamp) returns true to
   * stop. Large items are passed first as one list with tEnter = 0.
   */
  walkRay(o, d, tMax, visit) {
    const stamp = ++this.stamp;
    if (this.large.length && visit(this.large, 0, tMax, stamp)) return;
    // clip to world bounds
    const b0 = this.bmin, b1 = this.bmax;
    if (!(b0[0] <= b1[0])) return;
    let t0 = 0, t1 = tMax;
    const O = [o.x, o.y, o.z], D = [d.x, d.y, d.z];
    for (let a = 0; a < 3; a++) {
      if (Math.abs(D[a]) < 1e-12) { if (O[a] < b0[a] - 1e-6 || O[a] > b1[a] + 1e-6) return; continue; }
      let ta = (b0[a] - O[a]) / D[a], tb = (b1[a] - O[a]) / D[a];
      if (ta > tb) { const t = ta; ta = tb; tb = t; }
      if (ta > t0) t0 = ta;
      if (tb < t1) t1 = tb;
      if (t0 > t1) return;
    }
    const cs = this.cell, inv = this.inv;
    const sx = O[0] + D[0] * t0, sy = O[1] + D[1] * t0, sz = O[2] + D[2] * t0;
    let ix = Math.floor(sx * inv), iy = Math.floor(sy * inv), iz = Math.floor(sz * inv);
    const stepX = D[0] > 0 ? 1 : -1, stepY = D[1] > 0 ? 1 : -1, stepZ = D[2] > 0 ? 1 : -1;
    const nextB = (i, s) => (s > 0 ? (i + 1) * cs : i * cs);
    let tMaxX = Math.abs(D[0]) < 1e-12 ? Infinity : t0 + (nextB(ix, stepX) - sx) / D[0];
    let tMaxY = Math.abs(D[1]) < 1e-12 ? Infinity : t0 + (nextB(iy, stepY) - sy) / D[1];
    let tMaxZ = Math.abs(D[2]) < 1e-12 ? Infinity : t0 + (nextB(iz, stepZ) - sz) / D[2];
    const dtX = Math.abs(D[0]) < 1e-12 ? Infinity : cs / Math.abs(D[0]);
    const dtY = Math.abs(D[1]) < 1e-12 ? Infinity : cs / Math.abs(D[1]);
    const dtZ = Math.abs(D[2]) < 1e-12 ? Infinity : cs / Math.abs(D[2]);
    let tEnter = t0;
    for (let guard = 0; guard < 100000; guard++) {
      const tExit = Math.min(tMaxX, tMaxY, tMaxZ, t1);
      const list = this.map.get(key(ix, iy, iz));
      if (list && visit(list, tEnter, tExit, stamp)) return;
      if (tExit >= t1) return;
      tEnter = tExit;
      if (tMaxX <= tMaxY && tMaxX <= tMaxZ) { ix += stepX; tMaxX += dtX; }
      else if (tMaxY <= tMaxZ) { iy += stepY; tMaxY += dtY; }
      else { iz += stepZ; tMaxZ += dtZ; }
    }
  }
}
