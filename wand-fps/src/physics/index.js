// OWNER: core (physics). STUB — axis-aligned box world, ray casts, a simple
// capsule-as-box mover and hitbox registry. Contract: ARCHITECTURE.md §3.physics.
import * as THREE from 'three';

const _v = new THREE.Vector3();

export default function createPhysics(ctx) {
  const statics = [];   // {min:Vector3, max:Vector3, surface, id}
  const hitboxes = [];  // {actor, part, object, radius, offset(Vector3)}
  let nextId = 1;

  function rayBox(o, d, b, maxDist) {
    let tmin = 0, tmax = maxDist, nAxis = -1, nSign = 0;
    for (let a = 0; a < 3; a++) {
      const k = a === 0 ? 'x' : a === 1 ? 'y' : 'z';
      if (Math.abs(d[k]) < 1e-9) { if (o[k] < b.min[k] || o[k] > b.max[k]) return null; continue; }
      let t1 = (b.min[k] - o[k]) / d[k], t2 = (b.max[k] - o[k]) / d[k], s = -1;
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; s = 1; }
      if (t1 > tmin) { tmin = t1; nAxis = a; nSign = s; }
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return null;
    }
    if (nAxis < 0) return null;
    const normal = new THREE.Vector3(); normal.setComponent(nAxis, nSign);
    return { distance: tmin, normal };
  }

  const api = {
    statics, hitboxes,
    addBox(min, max, surface = 'stone') {
      const b = { min: min.clone(), max: max.clone(), surface, id: nextId++ };
      statics.push(b); return b;
    },
    /** Add an Object3D's world AABB as a static collider. */
    addObjectBox(object, surface = 'stone') {
      const box = new THREE.Box3().setFromObject(object);
      return api.addBox(box.min, box.max, surface);
    },
    removeStatic(b) { const i = statics.indexOf(b); if (i >= 0) statics.splice(i, 1); },
    addHitbox(h) { hitboxes.push(h); return h; },
    removeHitbox(h) { const i = hitboxes.indexOf(h); if (i >= 0) hitboxes.splice(i, 1); },
    /**
     * raycast(origin, dir(normalized), maxDist, {hitboxes:true, statics:true, ignore:actor})
     * -> {point, normal, distance, surface, static?, actor?, part?} | null
     */
    raycast(origin, dir, maxDist = 1000, opts = {}) {
      let best = null;
      if (opts.statics !== false) {
        for (const b of statics) {
          const h = rayBox(origin, dir, b, best ? best.distance : maxDist);
          if (h && (!best || h.distance < best.distance)) best = { distance: h.distance, normal: h.normal, surface: b.surface, static: b };
        }
      }
      if (opts.hitboxes !== false) {
        for (const hb of hitboxes) {
          if (opts.ignore && hb.actor === opts.ignore) continue;
          if (hb.actor && hb.actor.alive === false) continue;
          hb.object.getWorldPosition(_v); if (hb.offset) _v.add(hb.offset);
          const oc = _v.clone().sub(origin);
          const tca = oc.dot(dir);
          const d2 = oc.lengthSq() - tca * tca;
          const r2 = hb.radius * hb.radius;
          if (d2 > r2) continue;
          const t = tca - Math.sqrt(r2 - d2);
          if (t < 0 || t > (best ? best.distance : maxDist)) continue;
          const p = origin.clone().addScaledVector(dir, t);
          best = { distance: t, normal: p.clone().sub(_v).normalize(), surface: hb.surface || 'flesh', actor: hb.actor, part: hb.part };
        }
      }
      if (best) best.point = origin.clone().addScaledVector(dir, best.distance);
      return best;
    },
    /** Move a vertical capsule (feet position, radius, height) by delta with slide. */
    moveCapsule(pos, radius, height, delta) {
      const out = { position: pos.clone(), grounded: false, hitCeiling: false, hitWall: false };
      for (const axis of ['y', 'x', 'z']) {
        out.position[axis] += delta[axis];
        for (const b of statics) {
          const p = out.position;
          if (p.x + radius <= b.min.x || p.x - radius >= b.max.x) continue;
          if (p.z + radius <= b.min.z || p.z - radius >= b.max.z) continue;
          if (p.y + height <= b.min.y || p.y >= b.max.y) continue;
          if (axis === 'y') {
            if (delta.y <= 0) { p.y = b.max.y; out.grounded = true; } else { p.y = b.min.y - height; out.hitCeiling = true; }
          } else {
            const step = b.max.y - p.y;
            if (step > 0 && step <= 0.45 && delta.y <= 0.001) { p.y = b.max.y; continue; }
            out.hitWall = true;
            if (delta[axis] > 0) p[axis] = b.min[axis] - radius - 1e-4; else p[axis] = b.max[axis] + radius + 1e-4;
          }
        }
      }
      return out;
    },
    /** Verlet ragdoll factory — STUB returns null (AI falls back to canned death). */
    createRagdoll() { return null; },
  };
  return api;
}
