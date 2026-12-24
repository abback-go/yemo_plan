// OWNER: vfx. Effect recipes: cast/muzzle, surface impacts, explosions and
// ground shockwaves, debris (sprite chips + CPU-simulated 3D chunks), deaths,
// blink, generic sparks/dust/embers. Every recipe only writes spawn data into
// the fixed pools (no allocation of GPU resources) and draws randomness from
// ctx.rng('vfx…') streams (deterministic).
import * as THREE from 'three';
import { CELL, CURVES } from './atlas.js';
import { F } from './pool.js';
import { pal, surf } from './palette.js';

const V = () => new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

export function createFx(ctx, core) {
  const { pools, lightAt, flash } = core;
  const R = ctx.rng('vfx');
  const RC = ctx.rng('vfx:chunks');
  const _a = V(), _b = V(), _c = V(), _d = V(), _t = V(), _u = V(), _p = V(), _n = V(), _g = V();
  const LT = { amb: [0, 0, 0], key: [0, 0, 0], dir: V() };
  const LT2 = { amb: [0, 0, 0], key: [0, 0, 0], dir: V() };
  /** Lit colours for an albedo at p (shared result object: copy before the next call). */
  const lightProbe = (p, albedo) => lightAt(p, albedo, LT2);
  const stats = { impacts: 0, explosions: 0, decals: 0, chunks: 0, casts: 0, deaths: 0 };

  // ------------------------------------------------------------ math helpers
  const _qa = V(), _qb = V(), _qp = V(), _qt = V(), _qu = V(), _fg = V(), _fd = V();
  function basis(n, t, b) {
    if (Math.abs(n.y) < 0.92) t.set(0, 1, 0).cross(n).normalize(); else t.set(1, 0, 0).cross(n).normalize();
    b.crossVectors(n, t);
  }
  /** Random unit vector within a cone of half-angle `ang` (rad) around n. */
  function cone(n, ang, out) {
    basis(n, _qt, _qu);
    const ca = Math.cos(ang);
    const z = ca + (1 - ca) * R.next();
    const s = Math.sqrt(Math.max(0, 1 - z * z)), ph = R.float(0, Math.PI * 2);
    return out.copy(n).multiplyScalar(z).addScaledVector(_qt, s * Math.cos(ph)).addScaledVector(_qu, s * Math.sin(ph));
  }
  function sphere(out) {
    const z = R.float(-1, 1), s = Math.sqrt(1 - z * z), ph = R.float(0, Math.PI * 2);
    return out.set(s * Math.cos(ph), z, s * Math.sin(ph));
  }
  /** Floor plane under p (within maxD): { y, n, point } or null. */
  function floorUnder(p, maxD = 4) {
    const ph = ctx.physics;
    if (!ph || !ph.raycast) return null;
    _fg.copy(p); _fg.y += 0.05;
    let h = null;
    try { h = ph.raycast(_fg, _fd.set(0, -1, 0), maxD, { hitboxes: false }); } catch (e) { h = null; }
    if (!h) return null;
    return { point: h.point.clone(), n: (h.normal && h.normal.y > 0.3 ? h.normal.clone() : UP.clone()), surface: h.surface || 'stone' };
  }
  const planeD = (n, p) => -(n.x * p.x + n.y * p.y + n.z * p.z);

  // ------------------------------------------------------------ primitive spawners
  const T = () => ctx.time.t;
  /** Camera-facing glow/flash. */
  let softP = null;           // optional soft plane {n, d, dist} applied to glows / flipbooks
  function glow(pool, pos, size0, size1, life, c, cell = CELL.glow, curve = CURVES.flash, rot = 0, t = T(), extraNear = 0) {
    const w = pools[pool].begin(t);
    if (!w) return;
    w.posV(pos).life(life).size(size0, size1, rot, 0).col(c[0], c[1], c[2], 1).tex(cell, curve, F.BILL, R.next()).extra(0, 1, softP ? softP.dist : 0, extraNear);
    if (softP) w.plane(softP.n.x, softP.n.y, softP.n.z, softP.d);
  }
  /** Planar (oriented) quad, e.g. rings on a surface, rune circles. */
  function planar(pool, pos, n, size0, size1, life, c, cell, curve, rot = 0, rotVel = 0, t = T(), opaq = 0) {
    const w = pools[pool].begin(t);
    if (!w) return;
    basis(n, _qt, _qu);
    w.posV(pos).life(life).size(size0, size1, rot, rotVel).col(c[0], c[1], c[2], 1).tex(cell, curve, F.PLANAR, R.next())
      .axis(n.x, n.y, n.z, 0).tan(_qt.x, _qt.y, _qt.z, 1).extra(opaq, 1, 0, 0);
  }
  /** Stretched sparks in a cone around n. */
  function sparks(pos, n, count, o) {
    const c = o.color, plane = o.plane;
    for (let i = 0; i < count; i++) {
      cone(n, o.cone ?? 1.1, _qa);
      const sp = R.float(o.speed[0], o.speed[1]);
      const w = pools.add.begin(o.t ?? T());
      if (!w) return;
      const k = R.float(0.7, 1.25);
      w.posV(pos).vel(_qa.x * sp, _qa.y * sp, _qa.z * sp).life(R.float(o.life[0], o.life[1]))
        .phys(o.gravity ?? 9, o.drag ?? 2, o.flow ?? 0, 2)
        .size(o.width ?? 0.006, (o.width ?? 0.006) * 0.4, 0, 0)
        .col(c[0] * k, c[1] * k, c[2] * k, 1)
        .tex(CELL.spark, o.curve ?? CURVES.spark, F.STRETCH | (plane ? F.COLLIDE : 0), R.next())
        .axis(o.stretch ?? 0.028, o.maxLen ?? 0.6, o.minLen ?? 0.02, 0)
        .extra(0, 1, 0, 0);
      if (plane) w.plane(plane.n.x, plane.n.y, plane.n.z, plane.d);
    }
  }
  /** Lit smoke / dust puffs (sorted alpha pool). */
  function smoke(pos, count, o) {
    lightAt(pos, o.albedo, LT);
    for (let i = 0; i < count; i++) {
      const w = pools.smoke.begin(o.t ?? T());
      if (!w) return;
      if (o.dir) cone(o.dir, o.cone ?? 0.9, _qa); else sphere(_qa);
      const sp = R.float(o.speed[0], o.speed[1]);
      const s0 = R.float(o.size0[0], o.size0[1]), s1 = R.float(o.size1[0], o.size1[1]);
      _qp.copy(pos);
      if (o.spread) _qp.addScaledVector(sphere(_qb), o.spread * R.next());
      const sh = R.float(0.8, 1.1);
      w.posV(_qp).vel(_qa.x * sp, _qa.y * sp, _qa.z * sp).life(R.float(o.life[0], o.life[1]))
        .phys(o.gravity ?? -0.15, o.drag ?? 2.5, o.flow ?? 0.12, o.freq ?? 1.1)
        .size(s0, s1, R.float(0, 6.283), R.float(-0.6, 0.6))
        .col(LT.amb[0] * sh, LT.amb[1] * sh, LT.amb[2] * sh, o.alpha ?? 0.8)
        .tex(CELL.smoke0 + R.int(0, 3), o.curve ?? CURVES.smoke, F.BILL | F.LIT, R.next())
        .axis(LT.dir.x, LT.dir.y, LT.dir.z, 0)
        .tan(LT.key[0] * sh, LT.key[1] * sh, LT.key[2] * sh, 1)
        .extra(1, 1, o.soft ? (o.softDist ?? 0.25) : 0, 0.4);
      if (o.soft) w.plane(o.soft.n.x, o.soft.n.y, o.soft.n.z, o.soft.d);
    }
  }
  /** Lit debris sprites (chips / splinters / ash / fibers). */
  function chips(pos, n, count, o) {
    lightAt(pos, o.albedo, LT);
    for (let i = 0; i < count; i++) {
      const w = pools.add.begin(o.t ?? T());
      if (!w) return;
      cone(n, o.cone ?? 1.0, _qa);
      const sp = R.float(o.speed[0], o.speed[1]);
      const s = R.float(o.size[0], o.size[1]);
      const cell = o.cells[R.int(0, o.cells.length - 1)];
      const sh = R.float(0.7, 1.15);
      w.posV(pos).vel(_qa.x * sp, _qa.y * sp, _qa.z * sp).life(R.float(o.life[0], o.life[1]))
        .phys(o.gravity ?? 9.8, o.drag ?? 0.4, o.flow ?? 0, 1)
        .size(s, s * (o.shrink ?? 0.9), R.float(0, 6.283), R.float(-14, 14))
        .col(LT.amb[0] * sh, LT.amb[1] * sh, LT.amb[2] * sh, 1)
        .tex(cell, o.curve ?? CURVES.debris, F.BILL | F.LIT | (o.plane ? F.COLLIDE : 0) | (o.velRot ? F.VEL_ROT : 0), R.next())
        .axis(LT.dir.x, LT.dir.y, LT.dir.z, 0)
        .tan(LT.key[0] * sh, LT.key[1] * sh, LT.key[2] * sh, o.aspect ?? 1)
        .extra(1, 1, 0, 0.1);
      if (o.plane) w.plane(o.plane.n.x, o.plane.n.y, o.plane.n.z, o.plane.d);
    }
  }
  /** Emissive motes / embers / wisps (additive, drifting). */
  function motes(pos, count, o) {
    const c = o.color;
    for (let i = 0; i < count; i++) {
      const w = pools.add.begin(o.t ?? T());
      if (!w) return;
      if (o.dir) cone(o.dir, o.cone ?? 1.2, _qa); else sphere(_qa);
      const sp = R.float(o.speed[0], o.speed[1]);
      _qp.copy(pos);
      if (o.spread) _qp.addScaledVector(sphere(_qb), o.spread * Math.cbrt(R.next()));
      if (o.box) _qp.x += R.float(-o.box.x, o.box.x), _qp.y += R.float(0, o.box.y), _qp.z += R.float(-o.box.z, o.box.z);
      const s = R.float(o.size[0], o.size[1]);
      const k = R.float(0.6, 1.2);
      w.posV(_qp).vel(_qa.x * sp + (o.vel ? o.vel.x : 0), _qa.y * sp + (o.vel ? o.vel.y : 0), _qa.z * sp + (o.vel ? o.vel.z : 0)).life(R.float(o.life[0], o.life[1]))
        .phys(o.gravity ?? -0.3, o.drag ?? 1.5, o.flow ?? 0.3, o.freq ?? 1.4)
        .size(s, s * (o.shrink ?? 0.4), R.float(0, 6.283), R.float(-3, 3))
        .col(c[0] * k, c[1] * k, c[2] * k, o.alpha ?? 1)
        .tex(o.cell ?? CELL.mote, o.curve ?? CURVES.ember, F.BILL | (o.twinkle ? F.TWINKLE : 0) | (o.plane ? F.COLLIDE : 0), R.next())
        .extra(0, 1, 0, 0.15);
      if (o.plane) w.plane(o.plane.n.x, o.plane.n.y, o.plane.n.z, o.plane.d);
    }
  }
  function flipbook(pos, cell, size0, size1, life, c, curve = CURVES.burst, opaq = 0, t = T()) {
    const w = pools.add.begin(t);
    if (!w) return;
    w.posV(pos).life(life).size(size0, size1, R.float(0, 6.283), R.float(-0.8, 0.8)).col(c[0], c[1], c[2], 1)
      .tex(cell, curve, F.BILL, R.next()).extra(opaq, 8, softP ? softP.dist : 0, 0.3);
    if (softP) w.plane(softP.n.x, softP.n.y, softP.n.z, softP.d);
  }

  // ------------------------------------------------------------ CPU debris chunks
  const chunks = [];
  const MAXC = 48;
  function spawnChunks(pos, n, count, o) {
    lightAt(pos, o.albedo, LT);
    const fl = o.floor || floorUnder(pos, 6);
    for (let i = 0; i < count; i++) {
      if (chunks.length >= MAXC) chunks.shift();
      cone(n, o.cone ?? 1.0, _a);
      const sp = RC.float(o.speed[0], o.speed[1]);
      const s = RC.float(o.size[0], o.size[1]);
      chunks.push({
        p: pos.clone().addScaledVector(_a, 0.05), v: _a.clone().multiplyScalar(sp), born: T(), life: RC.float(o.life[0], o.life[1]),
        size: s, ys: RC.float(0.6, 1.2), zs: RC.float(0.7, 1.3), rot: RC.float(0, 6), rotVel: RC.float(-14, 14), seed: RC.next(),
        floorY: fl ? fl.point.y : -1e9, amb: LT.amb.slice(), key: LT.key.slice(), dir: LT.dir.clone(),
        heat: o.hot && RC.chance(o.hot) ? RC.float(0.8, 1.6) : 0, curve: o.hot ? CURVES.chunkHot : CURVES.chunk, rest: false,
      });
      stats.chunks++;
    }
  }
  function tickChunks(dt) {
    const t = T();
    for (let i = chunks.length - 1; i >= 0; i--) {
      const c = chunks[i];
      if (t - c.born > c.life) { chunks.splice(i, 1); continue; }
      if (c.rest) continue;
      c.v.y -= 9.8 * dt;
      c.v.multiplyScalar(Math.exp(-0.25 * dt));
      c.p.addScaledVector(c.v, dt);
      c.rot += c.rotVel * dt;
      const bottom = c.floorY + c.size * 0.55;
      if (c.p.y < bottom) {
        c.p.y = bottom;
        if (Math.abs(c.v.y) < 1.2) { c.v.set(0, 0, 0); c.rest = true; }
        else { c.v.y = -c.v.y * 0.32; c.v.x *= 0.55; c.v.z *= 0.55; c.rotVel *= 0.5; }
      }
    }
  }
  function drawChunks() {
    const P = pools.chunk;
    for (const c of chunks) {
      const w = P.begin(c.born);
      if (!w) return;
      w.posV(c.p).life(c.life).size(c.size, c.size, c.rot, 0).col(c.amb[0], c.amb[1], c.amb[2], 1)
        .tex(0, c.curve, 0, c.seed).axis(c.dir.x, c.dir.y, c.dir.z, c.zs).tan(c.key[0], c.key[1], c.key[2], c.ys).extra(1, 1, 0, c.heat);
    }
  }

  // ------------------------------------------------------------ decals
  const PROBE = [[0.72, 0.72], [-0.72, 0.72], [0.72, -0.72], [-0.72, -0.72]];
  function probeFits(pos, n, size) {
    const ph = ctx.physics;
    if (!ph || !ph.raycast) return true;
    basis(n, _qt, _qu);
    for (const [x, y] of PROBE) {
      _qp.copy(pos).addScaledVector(_qt, x * size).addScaledVector(_qu, y * size).addScaledVector(n, 0.1);
      _qa.copy(n).negate();
      let h = null;
      try { h = ph.raycast(_qp, _qa, 0.22, { hitboxes: false }); } catch (e) { h = null; }
      if (!h || Math.abs(h.distance - 0.1) > 0.045 || (h.normal && h.normal.dot(n) < 0.85)) return false;
    }
    return true;
  }
  /**
   * Projected decal: quad on the surface plane, corners probed against the
   * collision world so it does not overhang edges (shrinks, then gives up).
   * kind: scorch | blast | runeBurn | arcaneBurn | frost | crater | cracks | molten
   */
  function decal(pos, normal, kind, o = {}) {
    if (!normal) return false;
    _n.copy(normal);
    if (_n.lengthSq() < 1e-6) return false;
    _n.normalize();
    let size = o.size ?? 0.15;
    let ok = probeFits(pos, _n, size);
    if (!ok) { size *= 0.6; ok = probeFits(pos, _n, size); }
    if (!ok) { size *= 0.6; ok = probeFits(pos, _n, size); }
    if (!ok) return false;
    const cellMap = { scorch: CELL.scorch, blast: CELL.blast, runeBurn: CELL.runeBurn, arcaneBurn: CELL.arcaneBurn, frost: CELL.frost, crater: CELL.crater, cracks: CELL.cracks, molten: CELL.molten };
    const cell = cellMap[kind] ?? CELL.scorch;
    const w = pools.decal.begin(T());
    basis(_n, _t, _u);
    const rot = o.rot ?? R.float(0, Math.PI * 2);
    w.pos(pos.x + _n.x * 0.008, pos.y + _n.y * 0.008, pos.z + _n.z * 0.008).life(o.life ?? 24).size(size, size, rot, 0)
      .axis(_n.x, _n.y, _n.z, 0).tan(_t.x, _t.y, _t.z, 1);
    if (kind === 'frost') {
      lightAt(_p.copy(pos).addScaledVector(_n, 0.1), [0.78, 0.9, 1.0], LT);
      const kd = Math.max(0, LT.dir.dot(_n)) * 0.8 + 0.2;
      w.col(LT.amb[0] + LT.key[0] * kd + 0.02, LT.amb[1] + LT.key[1] * kd + 0.03, LT.amb[2] + LT.key[2] * kd + 0.045, o.alpha ?? 0.85)
        .tex(cell, CURVES.frostDecal, F.PLANAR, R.next()).extra(1, 1, 0, 0);
    } else {
      const g = o.glow || [0, 0, 0];
      w.col(g[0], g[1], g[2], o.alpha ?? 0.85).tex(cell, o.curve ?? CURVES.decalHot, F.PLANAR | F.GLOW_INDEP, R.next()).extra(1, 1, 0, 0);
    }
    stats.decals++;
    return true;
  }

  // ------------------------------------------------------------ cast / muzzle
  const WEAPON_KIND = { firefly: 'firefly_bolt', starlance: 'starlance_bolt', hailstone: 'hail_shard' };
  /** Rune-circle flash + sparks at the casting focus. dir = cast direction. */
  function cast(pos, dir, kind, o = {}) {
    stats.casts++;
    const P = pal(kind);
    const s = o.scale ?? 1;
    const ads = o.ads ?? 0;
    const k = 1 - 0.65 * ads;
    _n.copy(dir).normalize();
    _p.copy(pos).addScaledVector(_n, 0.02);
    const cc = [P.spark[0] * 0.55 * k, P.spark[1] * 0.55 * k, P.spark[2] * 0.55 * k];
    if (kind === 'starlance_bolt') {
      planar('add', _p, _n, 0.05 * s, 0.2 * s, 0.14, cc, CELL.circleCast, CURVES.circle, R.float(0, 6), 7);
      planar('add', _c.copy(_p).addScaledVector(_n, 0.12), _n, 0.03 * s, 0.32 * s, 0.11, [P.spark[0] * 0.35 * k, P.spark[1] * 0.35 * k, P.spark[2] * 0.35 * k], CELL.ring, CURVES.ring);
      glow('add', _c.copy(_p).addScaledVector(_n, 0.05), 0.12 * s * k, 0.2 * s * k, 0.06, P.core, CELL.flare, CURVES.flash);
      sparks(_p, _n, 7, { color: P.spark, speed: [4, 10], life: [0.08, 0.22], gravity: 2, drag: 4, cone: 0.35, width: 0.004, stretch: 0.02, maxLen: 0.25 });
    } else if (kind === 'hail_shard') {
      planar('add', _p, _n, 0.04 * s, 0.16 * s, 0.13, cc, CELL.circleCast, CURVES.circle, R.float(0, 6), -6);
      motes(_c.copy(_p).addScaledVector(_n, 0.06), 7, { color: [1.6, 2.4, 3.2], speed: [1.5, 4], dir: _n, cone: 0.6, size: [0.012, 0.028], life: [0.18, 0.4], gravity: 3, drag: 3, cell: CELL.ice, curve: CURVES.sparkCool, flow: 0 });
      smoke(_c.copy(_p).addScaledVector(_n, 0.1), 2, { albedo: [0.75, 0.86, 1.0], speed: [0.6, 1.6], dir: _n, cone: 0.5, size0: [0.03, 0.05], size1: [0.18, 0.3], life: [0.35, 0.6], alpha: 0.35, gravity: 0.2, drag: 4 });
      sparks(_p, _n, 5, { color: [2.2, 3.6, 5], speed: [3, 8], life: [0.08, 0.2], gravity: 4, drag: 4, cone: 0.55, width: 0.004, stretch: 0.02, maxLen: 0.2, curve: CURVES.sparkCool });
    } else if (kind === 'firefly_bolt') {
      planar('add', _p, _n, 0.035 * s, 0.11 * s, 0.09, cc, CELL.circleCast, CURVES.circle, R.float(0, 6), 9);
      sparks(_p, _n, 3, { color: P.spark, speed: [3, 7], life: [0.06, 0.16], gravity: 3, drag: 4, cone: 0.5, width: 0.0035, stretch: 0.02, maxLen: 0.16 });
    } else if (kind === 'shockwave_orb') {
      // equipment throw: small rune flash at the casting hand
      planar('add', _p, _n, 0.03 * s, 0.14 * s, 0.16, [P.spark[0] * 0.3, P.spark[1] * 0.3, P.spark[2] * 0.3], CELL.circleCast, CURVES.circle, R.float(0, 6), 6);
      motes(_p, 8, { color: P.spark, speed: [0.5, 1.6], dir: _n, cone: 1.2, size: [0.004, 0.009], life: [0.2, 0.45], gravity: -0.2, drag: 3, cell: CELL.diamond, curve: CURVES.mote, twinkle: true, flow: 0.2 });
    } else {
      // enemy casts: rune circle in the spell colour + sparks + glow
      planar('add', _p, _n, 0.08 * s, 0.42 * s, 0.22, [P.spark[0] * 0.6, P.spark[1] * 0.6, P.spark[2] * 0.6], CELL.circleSigil, CURVES.circle, R.float(0, 6), 5);
      glow('add', _p, 0.15 * s, 0.45 * s, 0.14, P.glow, CELL.glow, CURVES.flash);
      sparks(_p, _n, 8, { color: P.spark, speed: [2, 6], life: [0.1, 0.3], gravity: 3, drag: 3, cone: 0.7, width: 0.006, stretch: 0.03, maxLen: 0.3 });
      if (o.light !== false) flash(_p, P.light, P.lightI * 0.8, P.lightD, 0.12);
    }
  }

  // ------------------------------------------------------------ impacts
  /** Surface-aware impact. kind = spell kind (palette), surface = physics surface or 'ward'. */
  function impact(pos, normal, surface, kind, o = {}) {
    stats.impacts++;
    const P = pal(kind);
    // ward hits land ~1 m from the eye: the bubble shader carries the ripple,
    // so the sprite flash stays small and fades out right at the camera
    const onWard = surface === 'ward';
    const s = (o.scale ?? 1) * P.impact * (onWard ? 0.4 : 1);
    const nearF = onWard ? 1.1 : 0;
    _n.copy(normal && normal.lengthSq() > 1e-6 ? normal : UP).normalize();
    const at = _c.copy(pos).addScaledVector(_n, 0.03).clone();
    const n = _n.clone();
    const t = T();
    // element flash: star + glow + surface ring
    const cs = onWard ? 0.45 : 1;
    glow('add', at, 0.1 * s, 0.32 * s, 0.07, [P.core[0] * cs, P.core[1] * cs, P.core[2] * cs], CELL.star, CURVES.flash, R.float(0, 6), t, nearF);
    glow('add', at, 0.25 * s, 0.7 * s, 0.14, P.glow, CELL.glow, CURVES.flash, 0, t, nearF);
    if (surface !== 'flesh' && surface !== 'ethereal' && surface !== 'air') {
      planar('add', _p.copy(at).addScaledVector(n, 0.01), n, 0.04 * s, 0.34 * s, 0.2, [P.spark[0] * 0.4, P.spark[1] * 0.4, P.spark[2] * 0.4], CELL.ring, CURVES.ring);
    }
    // floor plane for falling debris (impact surface itself when it is a floor)
    let floor = null;
    if (n.y > 0.7) floor = { n: n.clone(), d: planeD(n, pos) };
    else {
      const fl = o.floor !== undefined ? o.floor : floorUnder(at, 3.5);
      if (fl) floor = { n: fl.n, d: planeD(fl.n, fl.point) };
    }
    const wall = { n: n.clone(), d: planeD(n, pos) };
    // elemental sparks
    const nSp = onWard ? 0 : Math.round((kind === 'hail_shard' ? 3 : 7) * s + 1);
    sparks(at, n, nSp, { color: P.spark, speed: [2.5 * s, 7 * s], life: [0.12, 0.35], gravity: 7, drag: 2.5, cone: 1.15, width: 0.006, stretch: 0.03, maxLen: 0.35, plane: floor });
    if (kind === 'hail_shard') {
      motes(at, 5, { color: [1.4, 2.2, 3.0], speed: [1.2, 3.5], dir: n, cone: 1.1, size: [0.01, 0.024], life: [0.4, 0.9], gravity: 6, drag: 1.2, cell: CELL.ice, curve: CURVES.debris, flow: 0, plane: floor, twinkle: true });
      smoke(_p.copy(at).addScaledVector(n, 0.05), 2, { albedo: [0.78, 0.88, 1], speed: [0.3, 0.9], dir: n, cone: 0.9, size0: [0.04, 0.08], size1: [0.22, 0.38], life: [0.5, 0.9], alpha: 0.45, soft: wall });
    }
    if (kind === 'starlance_bolt') {
      glow('add', at, 0.3 * s / P.impact, 1.2 * s / P.impact, 0.12, [P.glow[0] * 0.6, P.glow[1] * 0.6, P.glow[2] * 0.6], CELL.flare, CURVES.flash, 0, t, nearF);
      motes(at, 10, { color: P.spark, speed: [0.5, 2.5], dir: n, cone: 1.3, size: [0.008, 0.02], life: [0.4, 1.0], gravity: -0.2, drag: 2, cell: CELL.diamond, curve: CURVES.mote, twinkle: true, flow: 0.4 });
    }
    if (kind === 'mage_bolt' || kind === 'mage_orb') {
      smoke(_p.copy(at).addScaledVector(n, 0.05), 2, { albedo: [0.16, 0.24, 0.1], speed: [0.3, 1.0], dir: n, cone: 0.9, size0: [0.06, 0.1], size1: [0.3, 0.55], life: [0.7, 1.3], alpha: 0.6, soft: wall, curve: CURVES.smoke });
      motes(at, 6, { color: P.spark, speed: [0.5, 2], dir: n, cone: 1.2, size: [0.02, 0.05], life: [0.3, 0.7], gravity: -0.4, cell: CELL.wisp, curve: CURVES.wisp, flow: 0.6 });
    }
    if (kind === 'sentinel_shard') {
      motes(at, 10, { color: [5, 1.6, 0.35], speed: [1.5, 4.5], dir: n, cone: 1.1, size: [0.012, 0.028], life: [0.5, 1.2], gravity: 6, drag: 1, cell: CELL.ember, curve: CURVES.ember, flow: 0.1, plane: floor });
      smoke(_p.copy(at).addScaledVector(n, 0.05), 2, { albedo: [0.12, 0.11, 0.1], speed: [0.3, 0.9], dir: n, cone: 0.9, size0: [0.06, 0.1], size1: [0.3, 0.5], life: [0.8, 1.5], alpha: 0.7, soft: wall, curve: CURVES.smokeHot });
    }
    // surface response
    const S = surf(surface);
    switch (surface === 'ward' ? 'ward' : S.debris) {
      case 'chip':
        chips(at, n, Math.round(7 * s + 3), { albedo: S.albedo, speed: [1.5 * s, 4.5 * s], size: [0.014, 0.034], life: [0.7, 1.3], cells: [CELL.chip0, CELL.chip1], plane: floor, cone: 1.0 });
        smoke(_p.copy(at).addScaledVector(n, 0.04), Math.round(2 + s * 2), { albedo: S.dust, speed: [0.4, 1.3], dir: n, cone: 0.6, size0: [0.04, 0.07], size1: [0.22 * s + 0.12, 0.42 * s + 0.15], life: [0.9, 1.6], alpha: 0.55, soft: wall, gravity: -0.12, drag: 3 });
        break;
      case 'splinter':
        chips(at, n, Math.round(7 * s + 3), { albedo: S.albedo, speed: [2 * s, 5 * s], size: [0.022, 0.05], life: [0.7, 1.2], cells: [CELL.splinter], plane: floor, cone: 1.0, velRot: true, aspect: 1 });
        smoke(_p.copy(at).addScaledVector(n, 0.04), 2, { albedo: S.dust, speed: [0.2, 0.8], dir: n, cone: 0.8, size0: [0.04, 0.07], size1: [0.2, 0.36], life: [0.8, 1.3], alpha: 0.55, soft: wall });
        motes(at, 3, { color: [3, 1.2, 0.3], speed: [0.5, 1.5], dir: n, size: [0.006, 0.012], life: [0.4, 0.9], gravity: -0.2, cell: CELL.ember, curve: CURVES.ember, twinkle: true });
        break;
      case 'sparks':
        sparks(at, n, Math.round(12 * s + 4), { color: [6, 3.2, 1.1], speed: [3, 10], life: [0.25, 0.7], gravity: 9.8, drag: 1.0, cone: 1.25, width: 0.005, stretch: 0.022, maxLen: 0.3, plane: floor });
        glow('add', at, 0.06, 0.12, 0.05, [8, 7, 6], CELL.star, CURVES.flash);
        smoke(_p.copy(at).addScaledVector(n, 0.04), 1, { albedo: S.dust, speed: [0.2, 0.5], dir: n, size0: [0.04, 0.06], size1: [0.18, 0.3], life: [0.7, 1.1], alpha: 0.45, soft: wall });
        break;
      case 'glass':
        motes(at, Math.round(8 * s + 3), { color: [3, 3.4, 4], speed: [1.5, 4], dir: n, cone: 1.2, size: [0.012, 0.03], life: [0.6, 1.2], gravity: 9.8, drag: 0.6, cell: CELL.diamond, curve: CURVES.debris, twinkle: true, plane: floor, flow: 0 });
        motes(at, Math.round(5 * s + 2), { color: [0.9, 1.0, 1.15], speed: [1.5, 3.5], dir: n, cone: 1.1, size: [0.015, 0.035], life: [0.6, 1.1], gravity: 9.8, drag: 0.5, cell: CELL.glass, curve: CURVES.debris, plane: floor, flow: 0, shrink: 0.9 });
        break;
      case 'fiber':
        chips(at, n, Math.round(5 * s + 2), { albedo: S.albedo, speed: [0.8, 2.5], size: [0.01, 0.022], life: [0.9, 1.6], cells: [CELL.ash], plane: floor, gravity: 3, drag: 2, flow: 0.4 });
        smoke(_p.copy(at).addScaledVector(n, 0.04), 2, { albedo: S.dust, speed: [0.2, 0.7], dir: n, size0: [0.04, 0.07], size1: [0.2, 0.34], life: [0.8, 1.3], alpha: 0.5, soft: wall });
        break;
      case 'droplet':
        motes(at, 12, { color: [0.6, 0.7, 0.8], speed: [1.5, 4], dir: n, cone: 0.7, size: [0.008, 0.016], life: [0.4, 0.8], gravity: 9.8, drag: 0.3, cell: CELL.mote, curve: CURVES.debris, flow: 0 });
        smoke(at, 2, { albedo: S.dust, speed: [0.3, 0.8], dir: n, size0: [0.05, 0.08], size1: [0.3, 0.45], life: [0.6, 1.0], alpha: 0.4 });
        break;
      case 'wisp':
        motes(at, Math.round(7 * s + 3), { color: [1.0, 1.35, 1.9], speed: [0.4, 1.6], dir: n, cone: 1.4, size: [0.05, 0.12], life: [0.6, 1.2], gravity: -0.6, drag: 1.2, cell: CELL.wisp, curve: CURVES.wisp, flow: 0.7, freq: 1.3 });
        glow('add', at, 0.2, 0.5, 0.25, [0.5, 0.7, 1.0], CELL.glow, CURVES.flash);
        break;
      case 'arcane':
        flipbook(at, CELL.burst0, 0.12 * s, 0.38 * s, 0.24, P.core, CURVES.burst);
        motes(at, Math.round(8 * s + 3), { color: P.spark, speed: [0.8, 3], size: [0.01, 0.026], life: [0.35, 0.8], gravity: -0.2, drag: 2.5, cell: CELL.diamond, curve: CURVES.mote, twinkle: true, flow: 0.5 });
        break;
      case 'ward':
        sparks(at, n, 7, { color: [2.4, 1.7, 0.7], speed: [1.5, 4.5], life: [0.12, 0.3], gravity: 4, drag: 2.5, cone: 1.3, width: 0.004, stretch: 0.02, maxLen: 0.2 });
        motes(at, 8, { color: [0.9, 1.3, 2.2], speed: [0.4, 1.6], dir: n, size: [0.01, 0.02], life: [0.3, 0.7], cell: CELL.diamond, curve: CURVES.mote, twinkle: true });
        break;
      default: break;
    }
    // light
    if (o.light !== false) flash(_p.copy(at).addScaledVector(n, 0.25), P.light, P.lightI * Math.min(1.6, s), P.lightD, kind === 'starlance_bolt' ? 0.12 : 0.08);
    // decal
    if (o.decal !== false && !o.target && P.decal && S.decal && surface !== 'ward') {
      let dk = P.decal, size = P.decalSize * (0.85 + 0.3 * R.next());
      if (surface === 'glass') { dk = 'crater'; size *= 0.7; }
      decal(pos, n, dk, { size, glow: P.decalGlow, curve: dk === 'runeBurn' || dk === 'molten' ? CURVES.decalGlow : CURVES.decalHot, life: dk === 'frost' ? 9 : 24, alpha: dk === 'frost' ? 0.8 : 0.82 });
    }
  }

  // ------------------------------------------------------------ ground shockwave (ring + dust wave + cracks)
  function shockwave(pos, radius, color, o = {}) {
    const fl = o.floor !== undefined ? o.floor : floorUnder(pos, radius + 1.5);
    const gp = fl ? fl.point.clone() : pos.clone();
    const gn = fl ? fl.n : UP.clone();
    const c = color;
    const g = _p.copy(gp).addScaledVector(gn, 0.04).clone();
    planar('add', g, gn, 0.3, radius * 1.15, 0.55, [c[0] * 0.55, c[1] * 0.55, c[2] * 0.55], CELL.shockRing, CURVES.shockwave, R.float(0, 6), 0.6);
    planar('add', g, gn, 0.2, radius * 1.35, 0.32, [c[0] * 0.5, c[1] * 0.5, c[2] * 0.5], CELL.ring, CURVES.ring, 0, 0);
    // dust wave: lit puffs riding outward along the ground
    const soft = { n: gn, d: planeD(gn, gp) };
    lightAt(_a.copy(gp).addScaledVector(gn, 0.5), o.dust || [0.4, 0.38, 0.35], LT);
    basis(gn, _t, _u);
    const nDust = o.dustCount ?? 26;
    for (let i = 0; i < nDust; i++) {
      const w = pools.smoke.begin(T());
      if (!w) break;
      const ang = (i / nDust) * Math.PI * 2 + R.float(-0.12, 0.12);
      _d.copy(_t).multiplyScalar(Math.cos(ang)).addScaledVector(_u, Math.sin(ang));
      const sp = R.float(7, 12) * (radius / 4.6);
      const r0 = R.float(0.2, 0.5);
      const sh = R.float(0.85, 1.1);
      w.pos(gp.x + _d.x * r0 + gn.x * 0.25, gp.y + _d.y * r0 + gn.y * 0.25, gp.z + _d.z * r0 + gn.z * 0.25)
        .vel(_d.x * sp + gn.x * 0.6, _d.y * sp + gn.y * 0.6, _d.z * sp + gn.z * 0.6).life(R.float(1.2, 2.2))
        .phys(-0.1, 3.0, 0.15, 0.7).size(R.float(0.22, 0.36), R.float(0.9, 1.4) * (radius / 4.6 + 0.3), R.float(0, 6), R.float(-0.4, 0.4))
        .col(LT.amb[0] * sh, LT.amb[1] * sh, LT.amb[2] * sh, 0.85)
        .tex(CELL.smoke0 + R.int(0, 3), o.warm ? CURVES.dustFlashWarm : CURVES.dustFlash, F.BILL | F.LIT, R.next())
        .axis(LT.dir.x, LT.dir.y, LT.dir.z, 0).tan(LT.key[0] * sh, LT.key[1] * sh, LT.key[2] * sh, 1)
        .plane(soft.n.x, soft.n.y, soft.n.z, soft.d).extra(1, 1, 0.35, 0.5);
    }
    // ground skimming sparks
    sparks(g, gn, o.sparks ?? 18, { color: c, speed: [6, 13], life: [0.2, 0.5], gravity: 6, drag: 2.2, cone: 1.45, width: 0.007, stretch: 0.03, maxLen: 0.5, plane: soft });
    if (o.decal !== false && fl) decal(gp, gn, o.decalKind || 'cracks', { size: o.decalSize ?? radius * 0.38, glow: o.decalGlow || [c[0] * 0.3, c[1] * 0.3, c[2] * 0.3], curve: CURVES.decalGlow, life: 35, alpha: 0.9 });
    return { gp, gn, fl };
  }

  // ------------------------------------------------------------ explosions
  const anims = [];      // timed per-frame animations (shells, distortions)
  function explosion(pos, radius, kind, o = {}) {
    stats.explosions++;
    const P = pal(kind);
    const ember = kind === 'mage_orb';
    const R0 = radius || 4;
    const fl = floorUnder(pos, R0 + 1.5);
    const t = T();
    const ground = fl && pos.y - fl.point.y < R0 * 0.9;
    softP = fl ? { n: fl.n, d: planeD(fl.n, fl.point), dist: 0.9 } : null;
    // flash core (brief), flare, lingering glow
    glow('add', pos, 0.4, 1.3, 0.09, ember ? [5, 2.6, 1.0] : [3.0, 3.6, 6.5], CELL.star, CURVES.flash, R.float(0, 6));
    glow('add', pos, 0.8, 2.8, 0.12, ember ? [1.1, 0.45, 0.1] : [0.42, 0.55, 1.4], CELL.flare, CURVES.flash);
    glow('add', pos, 1.0, 3.2, 0.4, ember ? [0.5, 0.18, 0.04] : [0.18, 0.24, 0.62], CELL.glow, CURVES.flash);
    if (ember) {
      for (let i = 0; i < 4; i++) flipbook(_p.copy(pos).addScaledVector(sphere(_a), 0.35), CELL.fire0, 0.4, R.float(1.3, 2.0), R.float(0.45, 0.7), [1.2, 0.85, 0.65], CURVES.fire, 0.3);
      motes(pos, 12, { color: [P.accent[0] * 0.4, P.accent[1] * 0.4, P.accent[2] * 0.4], speed: [0.5, 2.5], size: [0.12, 0.25], life: [0.6, 1.2], gravity: -0.6, drag: 2, cell: CELL.wisp, curve: CURVES.wisp, flow: 0.6 });
    } else {
      flipbook(pos, CELL.burst0, 0.4, 2.2, 0.3, [0.32, 0.45, 1.2], CURVES.burst);
      flipbook(pos, CELL.burst0, 0.3, 1.3, 0.22, [0.5, 0.58, 1.05], CURVES.burst);
      // runes flung outward
      for (let i = 0; i < 12; i++) {
        const w = pools.add.begin(t);
        if (!w) break;
        sphere(_a); _a.y = Math.abs(_a.y) * 0.6 + 0.2; _a.normalize();
        const sp = R.float(1.8, 4.2);
        w.posV(pos).vel(_a.x * sp, _a.y * sp, _a.z * sp).life(R.float(0.6, 1.0)).phys(-0.3, 1.8, 0.2, 1)
          .size(0.06, 0.13, R.float(-0.4, 0.4), R.float(-1, 1)).col(P.accent[0] * 0.3, P.accent[1] * 0.3, P.accent[2] * 0.3, 1)
          .tex(CELL.glyph0 + R.int(0, 4), CURVES.mote, F.BILL, R.next()).extra(0, 1, 0, 0.3);
      }
    }
    softP = null;
    // blast dome shell (fast shock front)
    const sh = core.acquireShell('explosion');
    if (sh) {
      sh.U.uMode.value = 2;
      sh.U.uColA.value.setRGB(...(ember ? [1.6, 0.6, 0.15] : [0.9, 1.05, 2.4]));
      sh.U.uColB.value.setRGB(...(ember ? [0.8, 0.3, 0.07] : [0.32, 0.42, 1.05]));
      sh.U.uDissolve.value = 0; sh.U.uGrow.value = 1; sh.U.uAlpha.value = 0;
      sh.mesh.position.copy(ground ? fl.point : pos);
      sh.mesh.quaternion.identity();
      sh.mesh.scale.setScalar(0.01);
      sh.mesh.visible = true;
      anims.push({ type: 'dome', t0: t, dur: 0.32, shell: sh, pos: pos.clone(), R: R0 * (ember ? 0.5 : 0.62) });
    }
    anims.push({ type: 'distort', t0: t, dur: 0.5, pos: pos.clone(), R: R0 * 1.2, s: 1 });
    // sparks (radial)
    for (let i = 0; i < (ember ? 34 : 46); i++) {
      const w = pools.add.begin(t);
      if (!w) break;
      sphere(_a); if (fl && _a.y < -0.2) _a.y = -_a.y;
      const sp = R.float(6, 17);
      const c = ember ? [6.5, 2.6, 0.6] : (R.chance(0.3) ? P.accent : P.spark);
      w.posV(pos).vel(_a.x * sp, _a.y * sp, _a.z * sp).life(R.float(0.3, 0.8)).phys(5, 2, 0, 1)
        .size(0.009, 0.004, 0, 0).col(c[0], c[1], c[2], 1)
        .tex(CELL.spark, CURVES.spark, F.STRETCH | (fl ? F.COLLIDE : 0), R.next()).axis(0.03, 0.9, 0.03, 0).extra(0, 1, 0, 0);
      if (fl) w.plane(fl.n.x, fl.n.y, fl.n.z, planeD(fl.n, fl.point));
    }
    // ground: ring + dust wave + decals + chips + chunks
    if (ground) {
      const gp = fl.point;
      const S = surf(fl.surface);
      shockwave(pos, R0, ember ? [2.4, 0.9, 0.22] : [1.1, 1.35, 3.2], { floor: fl, dust: S.dust, decal: false, sparks: 14, dustCount: 34, warm: ember });
      decal(gp, fl.n, 'blast', { size: R0 * 0.36, glow: ember ? [1.4, 0.5, 0.12] : [0.6, 0.7, 1.6], curve: CURVES.decalHot, life: 38, alpha: 0.92 });
      decal(gp, fl.n, ember ? 'molten' : 'arcaneBurn', { size: R0 * (ember ? 0.2 : 0.2), glow: ember ? [2.0, 0.7, 0.16] : [0.45, 0.6, 1.7], curve: CURVES.decalGlow, life: 30, alpha: 0.6 });
      const up = fl.n;
      chips(_p.copy(gp).addScaledVector(up, 0.1), up, 34, { albedo: S.albedo, speed: [3, 9], size: [0.02, 0.05], life: [1.0, 1.8], cells: [CELL.chip0, CELL.chip1], plane: { n: up, d: planeD(up, gp) }, cone: 0.9 });
      spawnChunks(_p.copy(gp).addScaledVector(up, 0.15), up, ember ? 7 : 10, { albedo: S.albedo, speed: [3, 8], size: [0.045, 0.1], life: [2.4, 3.6], cone: 0.8, hot: ember ? 0.5 : 0.3, floor: fl });
    }
    // rising smoke column (lit, sorted)
    const soft = fl ? { n: fl.n, d: planeD(fl.n, fl.point) } : null;
    smoke(pos, ember ? 14 : 12, { albedo: ember ? [0.1, 0.09, 0.085] : [0.3, 0.31, 0.34], speed: [0.4, 1.6], dir: UP, cone: 1.2, spread: R0 * 0.2, size0: [0.45, 0.7], size1: [1.5, 2.4], life: [2.4, 3.8], alpha: ember ? 0.85 : 0.7, gravity: -0.45, drag: 1.4, flow: 0.25, freq: 0.6, curve: CURVES.smokeHot, soft, softDist: 0.6 });
    // lingering motes / embers
    motes(pos, ember ? 28 : 26, { color: ember ? [5, 1.8, 0.4] : [P.spark[0] * 0.6, P.spark[1] * 0.6, P.spark[2] * 0.6], speed: [0.5, 3.5], spread: R0 * 0.2, size: [0.01, 0.026], life: [1.2, 2.8], gravity: ember ? -0.7 : -0.25, drag: 1.4, cell: ember ? CELL.ember : CELL.diamond, curve: CURVES.ember, flow: 0.45, freq: 0.8, twinkle: true });
    // light: spells already fires the hot flash; add a lingering fill
    flash(_p.copy(pos).add(_a.set(0, 0.4, 0)), P.light, 7, R0 * 2.4, 0.9);
  }

  // ------------------------------------------------------------ debris (generic, used by ai slam)
  function debris(pos, o = {}) {
    const S = surf(o.surface || 'stone');
    const n = o.normal || UP;
    const fl = floorUnder(pos, 3);
    const plane = fl ? { n: fl.n, d: planeD(fl.n, fl.point) } : null;
    const count = o.count ?? 12;
    chips(_p.copy(pos).addScaledVector(n, 0.1), n, Math.round(count * 1.6), { albedo: S.albedo, speed: [2, (o.speed ?? 6)], size: [0.012, 0.035], life: [0.9, 1.6], cells: [CELL.chip0, CELL.chip1], plane, cone: 1.0 });
    spawnChunks(_p.copy(pos).addScaledVector(n, 0.15), n, Math.max(2, Math.round(count * 0.5)), { albedo: S.albedo, speed: [2.5, o.speed ?? 6], size: [0.035, 0.08], life: [2, 3.2], cone: 0.9, hot: o.hot ?? 0, floor: fl });
    smoke(pos, Math.round(count * 0.4) + 2, { albedo: S.dust, speed: [0.5, 1.8], dir: n, cone: 1.2, spread: 0.3, size0: [0.15, 0.25], size1: [0.6, 1.1], life: [1.2, 2.2], alpha: 0.7, soft: plane, softDist: 0.4 });
  }

  // ------------------------------------------------------------ deaths
  function death(enemy, pos, o = {}) {
    stats.deaths++;
    const type = enemy ? enemy.type : o.type;
    const base = (pos || (enemy && enemy.position) || V()).clone();
    const fl = floorUnder(_p.copy(base).add(_a.set(0, 0.4, 0)), 2);
    const plane = fl ? { n: fl.n, d: planeD(fl.n, fl.point) } : null;
    if (type === 'sentinel') {
      const chest = base.clone().add(_a.set(0, 1.4, 0));
      const lit = !(enemy && enemy.ownDeathLight);        // the duel lights its own ending
      if (lit) glow('add', chest, 0.6, 2.4, 0.3, [3.5, 1.2, 0.25], CELL.glow, CURVES.flash);
      // dust is lit from the probe at spawn: sample before the death flash exists
      smoke(chest, 12, { albedo: [0.2, 0.19, 0.18], speed: [0.6, 2.2], cone: 1.4, dir: UP, spread: 0.7, size0: [0.25, 0.4], size1: [0.8, 1.4], life: [1.6, 2.8], alpha: 0.55, gravity: 0.15, drag: 1.8, soft: plane, softDist: 0.45, flow: 0.2 });
      chips(chest, UP, 34, { albedo: [0.34, 0.32, 0.3], speed: [2, 6], size: [0.015, 0.045], life: [1, 1.8], cells: [CELL.chip0, CELL.chip1], plane, cone: 1.5 });
      spawnChunks(chest, UP, 12, { albedo: [0.34, 0.32, 0.3], speed: [2, 5.5], size: [0.05, 0.12], life: [2.6, 4], cone: 1.4, hot: 0.55, floor: fl });
      motes(chest, 34, { color: [6, 2, 0.45], speed: [1, 4.5], spread: 0.5, size: [0.012, 0.03], life: [0.8, 2.0], gravity: 1.5, drag: 1.2, cell: CELL.ember, curve: CURVES.ember, flow: 0.4, twinkle: true, plane });
      if (fl) decal(fl.point, fl.n, 'cracks', { size: 1.1, glow: [1.6, 0.55, 0.12], curve: CURVES.decalGlow, life: 30, alpha: 0.85 });
      if (lit) flash(chest, [1, 0.45, 0.14], 14, 8, 0.6);
    } else if (type === 'wraith') {
      const chest = base.clone().add(_a.set(0, 1.2, 0));
      glow('add', chest, 0.4, 1.6, 0.5, [0.9, 1.2, 1.8], CELL.glow, CURVES.flash);
      planar('add', chest, _d.copy(ctx.player.eye).sub(chest).normalize(), 0.2, 1.4, 0.45, [0.8, 1.1, 1.6], CELL.ring, CURVES.ring);
      motes(chest, 18, { color: [1.6, 2.1, 3.0], speed: [0.4, 1.8], spread: 0.4, size: [0.01, 0.025], life: [0.8, 1.6], gravity: -0.6, cell: CELL.diamond, curve: CURVES.mote, flow: 0.5, twinkle: true });
      flash(chest, [0.62, 0.78, 1.0], 6, 5, 0.5);
      anims.push({ type: 'wraithDissolve', t0: T(), dur: 1.35, enemy, pos: base.clone(), acc: 0 });
    } else {
      // battle-mage: arcane burst now, ash burn when the corpse dissolves
      const chest = base.clone().add(_a.set(0, 1.1, 0));
      motes(chest, 14, { color: [2.4, 4.2, 1.2], speed: [0.6, 2.4], spread: 0.3, size: [0.012, 0.03], life: [0.5, 1.1], gravity: -0.3, cell: CELL.diamond, curve: CURVES.mote, flow: 0.4, twinkle: true });
      glow('add', chest, 0.3, 1.0, 0.25, [0.7, 1.3, 0.35], CELL.glow, CURVES.flash);
      const hold = (enemy && enemy.T && typeof enemy.T.corpse === 'number') ? enemy.T.corpse : 6.5;
      anims.push({ type: 'ashBurn', t0: T() + hold, dur: 1.7, enemy, pos: base.clone(), acc: 0, plane });
    }
  }

  // ------------------------------------------------------------ blink
  const BODY_GLOW = [ // [side offset, height, size, aspect, intensity]
    [0, 1.63, 0.15, 0.85, 0.3], [0, 1.4, 0.3, 1.5, 0.16], [0, 1.15, 0.36, 0.62, 0.24], [0, 0.88, 0.26, 0.85, 0.2],
    [-0.11, 0.5, 0.3, 0.3, 0.2], [0.11, 0.5, 0.3, 0.3, 0.2], [-0.12, 0.16, 0.2, 0.35, 0.16], [0.12, 0.16, 0.2, 0.35, 0.16],
  ];
  function blinkStart(from, dir) {
    const fl = floorUnder(_p.copy(from).add(_a.set(0, 0.3, 0)), 1.5);
    const gp = fl ? fl.point : from;
    const gn = fl ? fl.n : UP;
    const C = [1.4, 1.9, 3.2], G = [3.2, 2.2, 0.9];
    planar('add', _p.copy(gp).addScaledVector(gn, 0.03), gn, 0.25, 0.95, 0.6, [C[0] * 0.6, C[1] * 0.6, C[2] * 0.6], CELL.circleSigil, CURVES.circle, R.float(0, 6), 3);
    planar('add', _p.copy(gp).addScaledVector(gn, 0.035), gn, 0.2, 1.4, 0.32, [G[0] * 0.4, G[1] * 0.4, G[2] * 0.4], CELL.ring, CURVES.ring);
    // afterimage: a body-shaped silhouette of light motes left behind, drifting back
    const back = _b.copy(dir).multiplyScalar(-0.5);
    _t.set(-dir.z, 0, dir.x).normalize();               // body's side axis
    const BODY = [ // [height, radius, weight]
      [1.62, 0.11, 10], [1.42, 0.07, 3], [1.25, 0.21, 14], [1.0, 0.19, 12], [0.8, 0.17, 9], [0.5, 0.12, 9], [0.2, 0.1, 8],
    ];
    const tot = BODY.reduce((q, x) => q + x[2], 0);
    for (let i = 0; i < 120; i++) {
      const w = pools.add.begin(T());
      if (!w) break;
      let r = R.next() * tot, seg = BODY[0];
      for (const bseg of BODY) { r -= bseg[2]; if (r <= 0) { seg = bseg; break; } }
      const h = seg[0] + R.float(-0.12, 0.12);
      const ang = R.float(0, Math.PI * 2), rad = seg[1] * Math.sqrt(R.next());
      // legs split left / right below the hips
      const leg = h < 0.75 ? (R.chance(0.5) ? -0.11 : 0.11) : 0;
      const c = R.chance(0.25) ? G : C;
      w.pos(from.x + Math.cos(ang) * rad + _t.x * leg, from.y + h, from.z + Math.sin(ang) * rad * 0.6 + _t.z * leg)
        .vel(back.x + R.float(-0.12, 0.12), R.float(0.0, 0.25), back.z + R.float(-0.12, 0.12))
        .life(R.float(0.6, 1.0)).phys(-0.2, 2, 0.3, 1.6).size(R.float(0.012, 0.03), 0.005, 0, 0).col(c[0] * 1.2, c[1] * 1.2, c[2] * 1.2, 1)
        .tex(CELL.diamond, CURVES.afterimage, F.BILL | F.TWINKLE, R.next()).extra(0, 1, 0, 0.25);
    }
    // soft volumes give the mote cloud a readable figure: head, shoulders, torso, hips, legs
    for (const [sx, h, sz, asp, k] of BODY_GLOW) {
      const w = pools.add.begin(T());
      if (!w) break;
      w.pos(from.x + _t.x * sx, from.y + h, from.z + _t.z * sx).vel(back.x * 0.5, 0.05, back.z * 0.5).life(0.75).size(sz, sz * 1.1, 0, 0)
        .col(C[0] * k, C[1] * k, C[2] * k, 1).tex(CELL.glow, CURVES.afterimage, F.BILL, R.next()).tan(0, 0, 0, asp).extra(0, 1, 0, 0.6);
    }
    motes(_p.copy(from).add(_a.set(0, 0.9, 0)), 6, { color: C, speed: [0.3, 1], box: new THREE.Vector3(0.2, 0.9, 0.2), size: [0.08, 0.15], life: [0.5, 0.8], gravity: -0.5, cell: CELL.wisp, curve: CURVES.wisp, flow: 0.5, alpha: 0.7 });
    if (fl) smoke(_p.copy(gp).addScaledVector(gn, 0.1), 4, { albedo: surf(fl.surface).dust, speed: [0.5, 1.5], dir: gn, cone: 1.4, size0: [0.12, 0.2], size1: [0.4, 0.7], life: [0.8, 1.3], alpha: 0.45, soft: { n: gn, d: planeD(gn, gp) } });
    flash(_p.copy(from).add(_a.set(0, 1.0, 0)), [0.6, 0.75, 1.0], 5, 5, 0.25);
    anims.push({ type: 'distort', t0: T(), dur: 0.3, pos: from.clone().add(_a.set(0, 1.2, 0)), R: 1.6, s: 0.8 });
  }
  function blinkEnd(at) {
    const fl = floorUnder(_p.copy(at).add(_a.set(0, 0.3, 0)), 1.5);
    const gp = fl ? fl.point : at;
    const gn = fl ? fl.n : UP;
    planar('add', _p.copy(gp).addScaledVector(gn, 0.03), gn, 0.2, 1.3, 0.35, [0.7, 0.95, 1.6], CELL.ring, CURVES.ring);
    motes(_p.copy(at).add(_a.set(0, 1.0, 0)), 18, { color: [1.6, 2.1, 3.4], speed: [1, 3], size: [0.01, 0.022], life: [0.35, 0.7], gravity: 0, drag: 3, cell: CELL.diamond, curve: CURVES.mote, twinkle: true });
    if (fl) smoke(_p.copy(gp).addScaledVector(gn, 0.08), 4, { albedo: surf(fl.surface).dust, speed: [0.6, 1.6], dir: gn, cone: 1.45, size0: [0.12, 0.2], size1: [0.4, 0.75], life: [0.8, 1.3], alpha: 0.5, soft: { n: gn, d: planeD(gn, gp) } });
  }

  // ------------------------------------------------------------ per tick / per frame anims
  function tick(dt) {
    tickChunks(dt);
    const t = T();
    for (let i = anims.length - 1; i >= 0; i--) {
      const a = anims[i];
      const u = (t - a.t0) / a.dur;
      if (a.type === 'wraithDissolve' && u >= 0 && u <= 1) {
        const e = a.enemy;
        const at = e && e.object3d ? e.object3d.position : a.pos;
        a.acc += dt * 34 * (1 - u * 0.6);
        while (a.acc >= 1) {
          a.acc -= 1;
          motes(_p.copy(at).add(_a.set(0, R.float(0.3, 1.8), 0)), 1, { color: [0.9, 1.25, 1.8], speed: [0.2, 0.7], spread: 0.32, size: [0.08, 0.2], life: [0.8, 1.4], gravity: -1.0, drag: 1.2, cell: CELL.wisp, curve: CURVES.wisp, flow: 0.6, freq: 1.2, alpha: 0.85 });
          if (R.chance(0.35)) motes(_p.copy(at).add(_a.set(0, R.float(0.3, 1.8), 0)), 1, { color: [1.6, 2.1, 3.0], speed: [0.2, 0.8], spread: 0.3, size: [0.008, 0.018], life: [0.6, 1.2], gravity: -0.8, cell: CELL.diamond, curve: CURVES.mote, twinkle: true, flow: 0.4 });
        }
      } else if (a.type === 'ashBurn' && u >= 0 && u <= 1) {
        const e = a.enemy;
        const rd = e && e.ragdoll && e.ragdoll.particles;
        a.acc += dt * 46 * Math.sin(Math.PI * Math.min(1, u * 1.2));
        while (a.acc >= 1) {
          a.acc -= 1;
          if (rd && rd.length) _p.copy(rd[R.int(0, rd.length - 1)].position);
          else _p.copy(a.pos).add(_a.set(R.float(-0.4, 0.4), R.float(0.05, 0.5), R.float(-0.4, 0.4)));
          if (R.chance(0.55)) chips(_p, UP, 1, { albedo: [0.09, 0.085, 0.08], speed: [0.2, 0.9], size: [0.012, 0.03], life: [1.6, 2.6], cells: [CELL.ash], gravity: -0.6, drag: 1.5, flow: 0.5, cone: 0.8, curve: CURVES.ash, shrink: 0.6 });
          else motes(_p, 1, { color: [5.5, 1.9, 0.4], speed: [0.2, 0.8], dir: UP, size: [0.008, 0.018], life: [0.8, 1.6], gravity: -0.8, drag: 1, cell: CELL.ember, curve: CURVES.ember, flow: 0.5, twinkle: true });
          if (R.chance(0.08)) smoke(_p, 1, { albedo: [0.12, 0.11, 0.1], speed: [0.2, 0.6], dir: UP, size0: [0.1, 0.18], size1: [0.5, 0.8], life: [1.4, 2.2], alpha: 0.4, gravity: -0.4, drag: 1, flow: 0.25 });
        }
      }
      if (u > 1.05) {
        if (a.shell) core.releaseShell(a.shell);
        anims.splice(i, 1);
      }
    }
  }
  function frame(t) {
    drawChunks();
    for (const a of anims) {
      const u = (t - a.t0) / a.dur;
      if (u < 0 || u > 1) { if (a.shell && u > 1) a.shell.U.uAlpha.value = 0; continue; }
      if (a.type === 'dome' && a.shell) {
        const e = 1 - Math.pow(1 - u, 2.4);
        a.shell.mesh.scale.setScalar(0.3 + a.R * e);
        a.shell.U.uAlpha.value = Math.pow(1 - u, 2.0) * Math.min(1, u * 12);
        a.shell.U.uSpin.value = u * 0.4;
        a.shell.U.uTime.value = t;
      } else if (a.type === 'distort') {
        core.distortion(a.pos, a.R * (0.3 + 0.7 * Math.sqrt(u)), a.s * (1 - u));
      }
    }
  }

  function clear() { chunks.length = 0; for (const a of anims) if (a.shell) core.releaseShell(a.shell); anims.length = 0; }

  return {
    stats, R, basis, cone, sphere, floorUnder, planeD, lightProbe,
    glow, planar, sparks, smoke, chips, motes, flipbook, spawnChunks,
    decal, cast, impact, shockwave, explosion, debris, death, blinkStart, blinkEnd,
    tick, frame, clear, anims, chunks, WEAPON_KIND,
  };
}
