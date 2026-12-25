// OWNER: props. Procedural set dressing for the whole castle.
//
// Everything is generated in code at create() time (before lighting.start()
// and the engine prewarm, so no program compiles late — R4):
//   * every ctx.world.propAnchors entry is built by its catalogue builder in
//     local space (Kit), then stamped in WORLD space into per-cell batches:
//     one merged mesh per (zone, material, castShadow) -> few draw calls;
//   * books are two InstancedMeshes per zone (leather + page block, colour
//     from materials.bookTints via instanceColor);
//   * all flames / embers / water streams / arcane glows of the placed props
//     are ONE InstancedMesh with ONE shader (lib/fx.js);
//   * animated parts (orrery) are real Object3Ds spun from ctx.time.t;
//   * colliders go to ctx.physics as oriented boxes (cover tags kept).
// Public API: types, create(type, params, opts), place(anchor), flames,
// cover, colliders, stats, setFireGain(), preRender.
import * as THREE from 'three';
import { Kit, Acc } from './lib/kit.js';
import { createPropMaterials } from './lib/mats.js';
import { createFxMaterial, buildFxMesh } from './lib/fx.js';
import { bookGeometries, buildBookMeshes } from './lib/books.js';
import { CATALOGUE, castable } from './catalogue/index.js';
import { grassTuft } from './catalogue/court.js';
import { rngFor } from '../engine/rng.js';
import { stage } from '../duel/arena/loading.js';

const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const IDENT = new THREE.Matrix4();
/** Kit batch key -> [material key, detail(no-cast) flag]. */
const splitKey = (k) => (k.endsWith('~') ? [k.slice(0, -1), true] : [k, false]);
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** Zones whose furniture may not cast (upper gallery: shadow budget). */
const NO_CAST_ZONES = new Set(['gallery']);
/** Detail cull distance (m) from the camera to a batch's bounding box. */
const CULL_DIST = 46;
/** Zones that never see each other (enclosed halls vs. the outer yards). */
const INTERIOR = new Set(['library', 'gallery', 'scriptorium']);
const EXTERIOR = new Set(['courtyard', 'gatehouse', 'bridge']);
/** The walled great hall: visible from outside only through its doors. */
const HALL = new Set(['library', 'gallery']);
const _frustum = new THREE.Frustum(), _pm = new THREE.Matrix4();

/** Unit sphere with UVs squeezed into the plain leather zone (tinted globe). */
function leatherSphere() {
  const g = new THREE.SphereGeometry(1, 28, 18);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.07 + uv.getX(i) * 0.2, 0.418 + uv.getY(i) * 0.04);
  return g;
}

function tintedMeshes(tintGeo, mat, list, name, cast) {
  const byKey = new Map();
  for (const t of list) { if (!byKey.has(t.key)) byKey.set(t.key, []); byKey.get(t.key).push(t); }
  const out = [];
  const col = new THREE.Color();
  for (const [key, items] of byKey) {
    const im = new THREE.InstancedMesh(tintGeo[key], mat, items.length);
    items.forEach((t, i) => { im.setMatrixAt(i, t.m); im.setColorAt(i, col.setRGB(t.color[0], t.color[1], t.color[2])); });
    im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    im.castShadow = cast; im.receiveShadow = true;
    im.name = name + ':tint:' + key;
    out.push(im);
  }
  return out;
}

export default async function createProps(ctx) {
  await stage('props');
  const scene = ctx.render.scene;
  const root = new THREE.Group(); root.name = 'props'; scene.add(root);
  const M = ctx.materials;
  const PM = createPropMaterials(ctx);
  const fxMat = createFxMaterial();
  const bookGeo = bookGeometries();
  const tintGeo = { globe: leatherSphere() };
  const tints = M.bookTints;
  const leather = M.get('leather_book'), pages = M.get('paper_parchment');

  const types = Object.keys(CATALOGUE);
  const flames = [];          // world: { position, kind, gain, w, h, anchor, type }
  const cover = [];           // world: { id, type, cover, center, half, quaternion }
  const colliderList = [];    // physics colliders registered by props
  const dynamics = [];        // { spin: Object3D, axis: Vector3, rate, phase }
  const byType = {};
  const stats = { anchors: 0, placed: 0, unknown: 0, triangles: 0, books: 0, flames: 0, fx: 0, colliders: 0, cover: 0, meshes: 0, dynamic: 0, grass: 0, byType };
  let fireGain = 1;

  // ------------------------------------------------------------- batches
  const cullList = [];
  // door portals of the great hall (box around each opening, 1 m margin)
  let portalCache = null;
  function portals() {
    if (portalCache) return portalCache;
    portalCache = [];
    const D = ctx.world && ctx.world.doors;
    for (const id of ['library_main', 'library_west']) {
      const d = D && D[id];
      if (!d || !d.position) continue;
      const n = d.normal || v3(0, 0, 1), t = v3(-n.z, 0, n.x);
      const hw = (d.width || 3) / 2 + 1, h = (d.height || 4) + 1;
      const box = new THREE.Box3();
      for (const sx of [-1, 1]) for (const sn of [-1, 1]) for (const y of [-0.5, h]) {
        box.expandByPoint(v3(d.position.x + t.x * hw * sx + n.x * 1.0 * sn, d.position.y + y, d.position.z + t.z * hw * sx + n.z * 1.0 * sn));
      }
      portalCache.push({ get open01() { return d.open01 ?? 1; }, box });
    }
    return portalCache;
  }
  const cells = new Map();    // zone -> { zone, accs: Map('key|cast' -> Acc), books: [], tinted: [] }
  const worldFx = { flames: [], fx: [] };
  function cell(zone) {
    let c = cells.get(zone);
    if (!c) { c = { zone, accs: new Map(), books: [], tinted: [] }; cells.set(zone, c); }
    return c;
  }
  const objMat = (key) => (PM.has(key) ? PM.get(key) : M.variant(key, { space: 'object' }));

  // ----------------------------------------------------- per-anchor env
  const anchors = (ctx.world && ctx.world.propAnchors) || [];
  const desks = anchors.filter((a) => a.type === 'reading_desk');
  const clutter = anchors.filter((a) => a.type === 'candles' || a.type === 'book_pile');
  const _inv = new THREE.Matrix4();
  function anchorMatrix(a, out = new THREE.Matrix4()) {
    _q.setFromAxisAngle(UP, a.rotationY || 0);
    const s = a.scale || 1;
    return out.compose(_p.set(a.position.x, a.position.y, a.position.z), _q, _s.set(s, s, s));
  }
  function envFor(a) {
    const env = { scale: a.scale || 1, zone: a.zone, id: a.id };
    const p = a.position, ry = a.rotationY || 0;
    if (a.type === 'chair') {
      // face the nearest desk (some authored aisle chairs face away from theirs)
      let best = null, bd = 2.4;
      for (const d of desks) {
        if (Math.abs(d.position.y - p.y) > 0.5) continue;
        const dist = Math.hypot(d.position.x - p.x, d.position.z - p.z);
        if (dist < bd) { bd = dist; best = d; }
      }
      if (best) {
        // aim at the closest point of the desk's long axis, not its centre
        const dp = best.position, dry = best.rotationY || 0, long = best.params && best.params.long;
        const ax = long ? [Math.sin(dry), Math.cos(dry)] : [Math.cos(dry), -Math.sin(dry)];
        const half = Math.max(0, ((best.params && best.params.length) || 1.8) / 2 - 0.3);
        const t = Math.max(-half, Math.min(half, (p.x - dp.x) * ax[0] + (p.z - dp.z) * ax[1]));
        const tx = dp.x + ax[0] * t - p.x, tz = dp.z + ax[1] * t - p.z;
        env.face = Math.atan2(tx, tz) - ry;
      }
    }
    if (a.type === 'reading_desk') {
      // keep desk clutter away from the candles / book piles world put on it
      anchorMatrix(a, _m); _inv.copy(_m).invert();
      env.keepOut = [];
      for (const c of clutter) {
        if (Math.abs(c.position.y - (p.y + 0.82)) > 0.3) continue;
        if (Math.hypot(c.position.x - p.x, c.position.z - p.z) > 2.6) continue;
        const l = c.position.clone().applyMatrix4(_inv);
        env.keepOut.push([l.x, l.z, c.type === 'book_pile' ? 0.32 : 0.2]);
      }
    }
    if ((a.type === 'bookshelf_tall' && !(a.params && a.params.double)) || a.type === 'bookshelf_low' || a.type === 'scroll_rack') {
      // snap the back against the wall behind (local -z)
      const ph = ctx.physics;
      if (ph && ph.raycast) {
        const dir = v3(-Math.sin(ry), 0, -Math.cos(ry));
        let best = null;
        for (const h of [0.6, 1.4]) {
          const hit = ph.raycast(v3(p.x, p.y + h, p.z), dir.clone(), 1.2, { hitboxes: false });
          if (hit && (best === null || hit.distance < best)) best = hit.distance;
        }
        if (best !== null) env.wallBack = -best;
      }
    }
    return env;
  }

  // ------------------------------------------------------------- build
  function buildPart(type, params, rng, env) {
    const k = new Kit();
    CATALOGUE[type].build(k, params || {}, rng, env || {});
    return k.finish();
  }

  /** Object3D tree for a dynamic part: pivot (fixed matrix) -> spin -> meshes (+ nested). */
  function dynObject(d, matrix, type, cast = true) {
    const pivot = new THREE.Group();
    pivot.name = 'props:dyn:' + d.name;
    pivot.matrixAutoUpdate = false;
    pivot.matrix.copy(matrix);
    const spin = new THREE.Group();
    spin.name = 'spin';
    pivot.add(spin);
    for (const [rawKey, acc] of d.part.accs) {
      if (!acc.ni) continue;
      const [key, nc] = splitKey(rawKey);
      const mesh = new THREE.Mesh(acc.geometry(), objMat(key));
      mesh.name = pivot.name + ':' + key;
      mesh.castShadow = cast && !nc && castable(key, type);
      mesh.receiveShadow = true;
      spin.add(mesh);
      stats.meshes++;
    }
    if (d.part.flames.length || d.part.fx.length) {
      const fm = buildFxMesh(fxMat, d.part.flames, d.part.fx, rngFor('props:dynfx:' + d.name), { name: pivot.name + ':fx' });
      if (fm) spin.add(fm);
    }
    for (const c of d.part.dyn) spin.add(dynObject(c, c.m, type, cast));
    dynamics.push({ spin, axis: v3(d.axis[0], d.axis[1], d.axis[2]).normalize(), rate: d.rate, phase: d.phase });
    stats.dynamic++;
    return pivot;
  }

  /** Stamp a built part into the world batches with matrix Mw. Returns local collider entries. */
  function stamp(part, Mw, type, zone, anchorId) {
    const entry = CATALOGUE[type];
    const z = zone || 'misc';
    const cl = cell(z);
    const canCast = entry.cast && !NO_CAST_ZONES.has(z);
    for (const [rawKey, acc] of part.accs) {
      if (!acc.ni) continue;
      const [key, nc] = splitKey(rawKey);
      const cast = canCast && !nc && castable(key, type);
      const bk = key + '|' + (cast ? 1 : 0);
      let dst = cl.accs.get(bk);
      if (!dst) { dst = new Acc(4096); cl.accs.set(bk, dst); }
      dst.append(acc, Mw);
    }
    for (const b of part.books) cl.books.push({ m: Mw.clone().multiply(b.m), tint: b.tint });
    for (const t of part.tinted) cl.tinted.push({ key: t.key, m: Mw.clone().multiply(t.m), color: t.color });
    const sc = Mw.getMaxScaleOnAxis();
    for (const f of part.flames) {
      const wp = v3(f.p[0], f.p[1], f.p[2]).applyMatrix4(Mw);
      const rec = { p: [wp.x, wp.y, wp.z], w: f.w * sc, h: f.h * sc, kind: f.kind, gain: f.gain };
      worldFx.flames.push(rec);
      flames.push({ position: wp, kind: f.kind, gain: f.gain, w: rec.w, h: rec.h, anchor: anchorId, type });
    }
    for (const f of part.fx) worldFx.fx.push({ m: Mw.clone().multiply(f.m), kind: f.kind, gain: f.gain, tint: f.tint });
    // colliders -> physics (oriented boxes)
    const local = [];
    const wq = new THREE.Quaternion(), ws = new THREE.Vector3(), wpos = new THREE.Vector3();
    Mw.decompose(wpos, wq, ws);
    for (const c of part.colliders) {
      const lq = new THREE.Quaternion(c.quat[0], c.quat[1], c.quat[2], c.quat[3]);
      const center = v3(c.center[0], c.center[1], c.center[2]).applyMatrix4(Mw);
      const half = v3(c.half[0] * ws.x, c.half[1] * ws.y, c.half[2] * ws.z);
      const quat = wq.clone().multiply(lq);
      local.push({ center: c.center, half: c.half, quaternion: lq, surface: c.surface, cover: c.cover });
      if (ctx.physics && ctx.physics.addOrientedBox) {
        const col = ctx.physics.addOrientedBox(center, half, quat, c.surface || 'stone');
        if (col) { col.userData = col.userData || {}; col.userData.prop = { type, id: anchorId, cover: c.cover || null }; colliderList.push(col); }
      }
      if (c.cover) cover.push({ id: anchorId, type, cover: c.cover, center, half, quaternion: quat });
    }
    // spinning parts never cast: each is its own mesh, and shadow passes would multiply the draw calls
    for (const d of part.dyn) { const o = dynObject(d, Mw.clone().multiply(d.m), type, false); o.userData.zone = z; root.add(o); }
    stats.triangles += part.tris;
    stats.books += part.books.length;
    return local;
  }

  // ------------------------------------------------------------- create
  /** Standalone prop (own meshes, local-space colliders in userData.colliders). */
  function create(type, params = {}, opts = {}) {
    const g = new THREE.Group();
    g.name = 'prop:' + type;
    const entry = CATALOGUE[type];
    if (!entry) { console.warn('[props] unknown prop type', type); return g; }
    const seed = opts.seed ?? 0;
    const rng = opts.rng || rngFor('props:create:' + type + ':' + seed);
    const env = { scale: opts.scale || 1, zone: opts.zone || null, ...(opts.env || {}) };
    const part = buildPart(type, params, rng, env);
    const cast = opts.cast ?? entry.cast;
    // standalone: merge detail batches back into their material (one mesh per material)
    const byMat = new Map();
    for (const [rawKey, acc] of part.accs) {
      if (!acc.ni) continue;
      const [key, nc] = splitKey(rawKey);
      const bk = key + (cast && !nc && castable(key, type) ? '|1' : '|0');
      if (!byMat.has(bk)) byMat.set(bk, new Acc(1024));
      byMat.get(bk).append(acc, IDENT);
    }
    for (const [bk, acc] of byMat) {
      const [key, c1] = bk.split('|');
      const mesh = new THREE.Mesh(acc.geometry(), PM.get(key));
      mesh.name = g.name + ':' + key;
      mesh.castShadow = c1 === '1';
      mesh.receiveShadow = true;
      g.add(mesh);
    }
    if (part.books.length) for (const m of buildBookMeshes(bookGeo, leather, pages, part.books, tints, g.name + ':books')) g.add(m);
    for (const im of tintedMeshes(tintGeo, leather, part.tinted, g.name, cast)) g.add(im);
    const fx = buildFxMesh(fxMat, part.flames, part.fx, rngFor('props:cfx:' + type + ':' + seed), { name: g.name + ':fx' });
    if (fx) g.add(fx);
    for (const d of part.dyn) g.add(dynObject(d, d.m, type, cast));
    g.userData = {
      type,
      label: entry.label,
      colliders: part.colliders.map((c) => ({ center: c.center, half: c.half, quaternion: new THREE.Quaternion(c.quat[0], c.quat[1], c.quat[2], c.quat[3]), surface: c.surface, cover: c.cover })),
      flames: part.flames.map((f) => ({ position: v3(f.p[0], f.p[1], f.p[2]), kind: f.kind, w: f.w, h: f.h })),
      triangles: part.tris,
      books: part.books.length,
    };
    return g;
  }

  // ------------------------------------------------------------- place
  let finalized = false;
  function place(a) {
    const entry = CATALOGUE[a.type];
    stats.anchors++;
    if (!entry) { stats.unknown++; console.warn('[props] unknown prop type', a.type); return new THREE.Group(); }
    if (finalized) {
      // late placement: standalone object (shared materials => no new programs)
      const g = create(a.type, a.params, { seed: a.id, scale: a.scale });
      anchorMatrix(a, _m); _m.decompose(g.position, g.quaternion, g.scale);
      root.add(g);
      if (ctx.physics && ctx.physics.addObjectColliders) colliderList.push(...ctx.physics.addObjectColliders(g));
      return g;
    }
    const rng = rngFor('props:' + (a.id || a.type));
    const part = buildPart(a.type, a.params, rng, envFor(a));
    const Mw = anchorMatrix(a);
    const local = stamp(part, Mw, a.type, a.zone, a.id);
    byType[a.type] = (byType[a.type] || 0) + 1;
    stats.placed++;
    const marker = new THREE.Group();
    marker.name = 'prop:' + a.type + ':' + (a.id || '');
    Mw.decompose(marker.position, marker.quaternion, marker.scale);
    marker.userData = { anchor: a, type: a.type, colliders: local };
    return marker;
  }

  // ------------------------------------------------------ grass (garth lawn)
  function scatterGrass() {
    const ph = ctx.physics, W = ctx.world;
    if (!ph || !ph.raycast || !W || !W.zones) return;
    const garth = W.zones.find((z) => z.id === 'garth');
    if (!garth) return;
    const wellA = anchors.find((a) => a.type === 'well');
    const yewA = anchors.find((a) => a.type === 'tree_yew');
    const wx = wellA ? wellA.position.x : 0, wz = wellA ? wellA.position.z : (garth.min.z + garth.max.z) / 2;
    const rng = rngFor('props:grass:garth');
    const k = new Kit();
    const step = 0.34;
    let n = 0;
    for (let x = garth.min.x + 0.1; x < garth.max.x - 0.1; x += step) {
      for (let z = garth.min.z + 0.1; z < garth.max.z - 0.1; z += step) {
        const px = x + rng.float(0, step), pz = z + rng.float(0, step);
        // cross paths and the round well plaza are paved
        if (Math.abs(px - wx) < 1.55 || Math.abs(pz - wz) < 1.55 || Math.hypot(px - wx, pz - wz) < 3.8) continue;
        if (yewA && Math.hypot(px - yewA.position.x, pz - yewA.position.z) < 2.2 && rng.chance(0.75)) continue;
        const hit = ph.raycast(v3(px, 3, pz), v3(0, -1, 0), 4, { hitboxes: false });
        if (!hit || hit.surface !== 'grass' || hit.point.y > 0.1) continue;
        grassTuft(k, px, hit.point.y, pz, rng.float(0.14, 0.3), rng);
        n++;
      }
    }
    stamp(k.finish(), new THREE.Matrix4(), 'grass', 'garth', 'grass_garth');
    stats.grass = n;
  }

  // ------------------------------------------------------------- finalize
  function finalize() {
    for (const c of cells.values()) {
      for (const [bk, acc] of c.accs) {
        if (!acc.ni) continue;
        const [key, cast] = bk.split('|');
        const mesh = new THREE.Mesh(acc.geometry(), PM.get(key));
        mesh.name = 'props:' + c.zone + ':' + key + (cast === '1' ? ':cast' : '');
        mesh.castShadow = cast === '1';
        mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false;
        mesh.userData.zone = c.zone;
        root.add(mesh);
        stats.meshes++;
      }
      if (c.books.length) for (const m of buildBookMeshes(bookGeo, leather, pages, c.books, tints, 'props:' + c.zone + ':books')) { m.userData.zone = c.zone; root.add(m); stats.meshes++; }
      // instanced tinted parts do not cast (an instanced depth program for a handful of globes is not worth it)
      for (const im of tintedMeshes(tintGeo, leather, c.tinted, 'props:' + c.zone, false)) { im.userData.zone = c.zone; root.add(im); stats.meshes++; }
    }
    // detail-distance culling list: every placed child of root except the (unculled) global fx mesh
    // and the alpha-tested shadow casters (their depth program must stay warm).
    for (const o of root.children) {
      if (o.userData.noCull) continue;
      if (o.isMesh && o.castShadow && o.material && o.material.alphaTest > 0) continue;
      const box = new THREE.Box3();
      if (o.isInstancedMesh) { o.computeBoundingBox(); box.copy(o.boundingBox); }
      else if (o.isMesh) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); box.copy(o.geometry.boundingBox); }
      else { o.updateMatrixWorld(true); box.setFromObject(o); }
      if (box.isEmpty()) continue;
      // book page blocks only show their heads from above: hidden while the camera is below them
      cullList.push({ o, box, zone: o.userData.zone || null, below: /:books:pages$/.test(o.name) ? box.min.y : -Infinity });
    }
    const fx = buildFxMesh(fxMat, worldFx.flames, worldFx.fx, rngFor('props:fx'), { name: 'props:fx' });
    if (fx) { root.add(fx); stats.meshes++; }
    stats.flames = worldFx.flames.length;
    stats.fx = worldFx.fx.length;
    stats.colliders = colliderList.length;
    stats.cover = cover.length;
    cells.clear();
    finalized = true;
  }

  // ------------------------------------------------------------- boot
  for (const a of anchors) place(a);
  scatterGrass();
  finalize();

  return {
    name: 'props',
    root,
    types,
    labels: Object.fromEntries(types.map((t) => [t, CATALOGUE[t].label])),
    create,
    place,
    /** World-space flame billboards of the placed props (lighting / audio / vfx may align to these). */
    flames,
    /** Blocking props that give cover: { id, type, cover:'low'|'high', center, half, quaternion }. */
    cover,
    colliders: colliderList,
    stats,
    materials: PM,
    fxMaterial: fxMat,
    /** Brightness multiplier for every prop flame (moods). */
    setFireGain(v) { fireGain = v; fxMat.uniforms.uGain.value.x = v; },
    get fireGain() { return fireGain; },
    preRender() {
      const t = ctx.time.t;
      // props further than CULL_DIST from the camera (box distance) are hidden in every pass:
      // interiors are walled off, and outdoors they are a few pixels at that range.
      const camera = ctx.render.camera;
      const cam = camera.getWorldPosition(_p);
      // interior <-> exterior: walls and stained glass separate them, so the other side never shows
      const cz = ctx.world && ctx.world.getZone ? ctx.world.getZone(cam) : null;
      const hide = INTERIOR.has(cz) ? EXTERIOR : EXTERIOR.has(cz) ? INTERIOR : null;
      // the walled hall (library + gallery) seen from anywhere else: only through an open door in view
      let hallSeen = true;
      if (!HALL.has(cz)) {
        hallSeen = false;
        camera.updateMatrixWorld();
        _frustum.setFromProjectionMatrix(_pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
        for (const d of portals()) if (d.open01 > 0.02 && _frustum.intersectsBox(d.box)) { hallSeen = true; break; }
      }
      for (const c of cullList) {
        c.o.visible = !(hide && hide.has(c.zone)) && (hallSeen || !HALL.has(c.zone)) && cam.y >= c.below && c.box.distanceToPoint(cam) < CULL_DIST;
      }
      PM.update(t);
      fxMat.uniforms.uTime.value = t;
      for (const d of dynamics) d.spin.quaternion.setFromAxisAngle(d.axis, d.rate * t + d.phase);
    },
  };
}
