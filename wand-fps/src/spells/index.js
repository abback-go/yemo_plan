// OWNER: weapons (spells). Projectile simulation with travel time and per-tick
// continuous collision (segment ray / sphere casts through ctx.physics), team
// filtering, wards (hemispherical shields that stop hostile projectiles),
// damage (range falloff, weapon head multiplier via hitbox part, piercing),
// radial damage + knockback for explosive orbs, and the shared combat events.
// Contract: ARCHITECTURE.md §3.spells. Notes: ../weapons/NOTES.md.
import * as THREE from 'three';
import { KINDS, falloffFactor } from './kinds.js';
import { createFallbackVisuals } from './visuals.js';

const V = () => new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export default function createSpells(ctx) {
  const EV = ctx.EV;
  const emit = (t, p) => ctx.events.emit(t, p);
  const projectiles = [];
  const wards = [];
  let nextId = 1;
  let fallback = null;      // fallback visuals (when vfx is a stub)
  let useVfx = false;
  const stats = { cast: 0, impacts: 0, expired: 0, blocked: 0, hits: 0, kills: 0 };

  // scratch
  const _d = V(), _n = V(), _p = V(), _o = V(), _q = V(), _t = V();

  function isPlayerSide(actor) { return !!actor && (actor === ctx.player || actor.team === 'player'); }

  // ------------------------------------------------------------------ visuals
  function makeVisual(kind) {
    if (useVfx && ctx.vfx && ctx.vfx.createProjectileVisual) {
      try { const v = ctx.vfx.createProjectileVisual(kind); if (v) return v; } catch (e) { /* fall through */ }
    }
    return fallback ? fallback.create(kind) : null;
  }

  // ------------------------------------------------------------------ cast
  /**
   * cast({ kind, origin, direction, team?, owner?, speed?, damage?, gravity?, radius?,
   *        headMul?, visualOrigin?, target?, weaponId?, fuse?, velocity?, pierce?, maxRange? })
   * -> projectile
   */
  function cast(o) {
    const def = KINDS[o.kind];
    if (!def) { console.warn(`spells: unknown kind "${o.kind}"`); return null; }
    const dir = _d.copy(o.direction || new THREE.Vector3(0, 0, -1));
    if (dir.lengthSq() < 1e-12) dir.set(0, 0, -1);
    dir.normalize();
    const speed = o.speed ?? def.speed;
    const team = o.team || (o.owner && o.owner.team) || def.team || 'enemy';
    const p = {
      id: nextId++, kind: o.kind, def, team, owner: o.owner || null, alive: true, age: 0,
      position: o.origin.clone(), prev: o.origin.clone(), origin: o.origin.clone(),
      velocity: dir.clone().multiplyScalar(speed),
      speed, damage: o.damage ?? def.damage, gravity: o.gravity ?? def.gravity ?? 0,
      radius: o.radius ?? def.radius ?? 0, headMul: o.headMul ?? def.headMul ?? 1,
      maxRange: o.maxRange ?? def.maxRange ?? 200, fuse: o.fuse ?? def.fuse ?? 0,
      pierce: o.pierce ?? def.pierce ?? 0, weaponId: o.weaponId || def.weaponId || null,
      target: o.target || null, traveled: 0, hitActors: new Set(),
      visualOffset: new THREE.Vector3(), converge: (def.visual && def.visual.converge) || 6,
      renderPosition: o.origin.clone(), visual: null, castTick: ctx.time.tick, impactTick: -1,
    };
    if (o.velocity) p.velocity.add(o.velocity);
    if (p.owner) p.hitActors.add(p.owner);
    if (o.visualOrigin) { p.visualOffset.subVectors(o.visualOrigin, p.origin); p.renderPosition.copy(o.visualOrigin); }
    p.visual = makeVisual(o.kind);
    if (p.visual && p.visual.update) p.visual.update(p.renderPosition, p.velocity, 0, p);
    projectiles.push(p);
    stats.cast++;
    emit(EV.SPELL_CAST, { projectile: p, kind: p.kind, origin: p.origin.clone(), direction: dir.clone(), team, owner: p.owner });
    return p;
  }

  // ------------------------------------------------------------------ wards
  /** Register a ward: { team, center, axis(unit, faces the threat), radius, active }. */
  function addWard(w) {
    const ward = Object.assign({ team: 'player', center: V(), axis: new THREE.Vector3(0, 0, -1), radius: 1.25, active: true, hits: 0, lastHitT: -9, lastHit: V() }, w);
    wards.push(ward);
    return ward;
  }
  function removeWard(w) { const i = wards.indexOf(w); if (i >= 0) wards.splice(i, 1); }
  /**
   * Segment vs every active hostile ward (frontal hemispherical shell).
   * Returns { t, point, normal, ward } | null. dir must be unit.
   */
  function testWards(origin, dir, maxDist, team) {
    let best = null;
    for (const w of wards) {
      if (!w.active || w.team === team) continue;
      // |o + t d - c|^2 = R^2
      _o.subVectors(origin, w.center);
      const b = _o.dot(dir), c = _o.lengthSq() - w.radius * w.radius;
      const disc = b * b - c;
      if (disc < 0) continue;
      const s = Math.sqrt(disc);
      for (const t of [-b - s, -b + s]) {
        if (t < 0 || t > maxDist || (best && t >= best.t)) continue;
        _q.copy(origin).addScaledVector(dir, t);
        _n.subVectors(_q, w.center);
        if (_n.dot(w.axis) < -0.02 * w.radius) continue;           // only the front half exists
        best = { t, point: _q.clone(), normal: _n.clone().normalize(), ward: w };
        break;
      }
    }
    return best;
  }

  // ------------------------------------------------------------------ damage
  /** Apply damage + emit DAMAGE / HIT_CONFIRM / KILL. info as ARCHITECTURE §3.ai. */
  function dealDamage(target, amount, info) {
    if (!target || typeof target.damage !== 'function' || amount <= 0 || target.alive === false) return { applied: 0, killed: false };
    let res = null;
    try { res = target.damage(amount, info); } catch (e) { console.error(e); res = null; }
    const applied = res && typeof res.applied === 'number' ? res.applied : amount;
    const killed = !!(res && res.killed);
    if (applied <= 0 && !killed) return { applied: 0, killed: false };
    const headshot = info.part === 'head';
    emit(EV.DAMAGE, { target, amount: applied, part: info.part, kind: info.kind, position: info.position, direction: info.direction, attacker: info.attacker, killed, headshot });
    if (isPlayerSide(info.attacker) && target !== ctx.player) {
      stats.hits++;
      emit(EV.HIT_CONFIRM, { target, part: info.part, headshot, killed, amount: applied });
    }
    if (killed) {
      stats.kills++;
      if (info.attacker === ctx.player && target !== ctx.player) ctx.player.kills = (ctx.player.kills || 0) + 1;
      emit(EV.KILL, { victim: target, victimType: target.type || (target === ctx.player ? 'player' : 'unknown'), killer: info.attacker || null, weaponId: info.weaponId || null, headshot, position: (info.position || target.position || V()).clone() });
    }
    return { applied, killed };
  }

  function hitActor(p, hit, dir) {
    const part = hit.part || 'body';
    const dist = p.traveled + hit.distance;
    let amount = p.damage * falloffFactor(p.def, dist);
    if (part === 'head') amount *= p.headMul;
    else if (part === 'limb') amount *= p.def.limbMul ?? 0.9;
    if (p.pierced) amount *= 0.65;
    return dealDamage(hit.actor, amount, {
      part, kind: p.kind, position: hit.point.clone(), direction: dir.clone(), attacker: p.owner,
      sourcePosition: p.origin.clone(), weaponId: p.weaponId, headMul: p.headMul, multiplied: true,
      projectile: p, distance: dist,
    });
  }

  /**
   * radialDamage(position, radius, damage, { team, owner, kind, impulse, minFactor, weaponId })
   * Damages every actor hostile to info.team whose hitboxes overlap the sphere and that
   * has line of sight to the centre. Linear falloff to minFactor at the edge. Knockback
   * via actor.impulse(vec) when available (else adds to actor.velocity). The player's
   * own knockback comes from EV.EXPLOSION (player system). Returns [{actor, amount, killed}].
   */
  function radialDamage(position, radius, damage, info = {}) {
    const team = info.team || (info.owner && info.owner.team) || null;
    const actors = ctx.physics.overlapSphere(position, radius, team ? { team } : {});
    const out = [];
    _p.copy(position).addScaledVector(UP, 0.08);
    for (const a of actors) {
      if (!a || a.alive === false) continue;
      const aim = typeof a.getAimPoint === 'function' ? a.getAimPoint(V()) : (a.position ? a.position.clone().add(new THREE.Vector3(0, 1, 0)) : null);
      if (!aim) continue;
      const feet = a.position ? a.position.clone().addScaledVector(UP, 0.4) : aim;
      const seen = ctx.physics.lineOfSight(_p, aim) || ctx.physics.lineOfSight(_p, feet);
      if (!seen) continue;
      const d = Math.min(aim.distanceTo(position), feet.distanceTo(position));
      const k = Math.max(0, 1 - d / radius);
      const minF = info.minFactor ?? 0.2;
      const amount = damage * (minF + (1 - minF) * k);
      const dir = _t.subVectors(aim, position);
      if (dir.lengthSq() < 1e-6) dir.set(0, 1, 0);
      dir.normalize();
      const res = dealDamage(a, amount, { part: 'body', kind: info.kind || 'explosion', position: aim.clone(), direction: dir.clone(), attacker: info.owner || null, sourcePosition: position.clone(), weaponId: info.weaponId || null, explosion: true });
      if (info.impulse && a !== ctx.player) {
        const imp = dir.clone().multiplyScalar(info.impulse * (0.35 + 0.65 * k));
        imp.y += info.impulse * 0.35 * k;
        if (typeof a.impulse === 'function') a.impulse(imp);
        else if (a.velocity && a.velocity.isVector3) a.velocity.add(imp);
      }
      out.push({ actor: a, amount: res.applied, killed: res.killed });
    }
    return out;
  }

  function explode(p, at) {
    const ex = p.def.explode;
    if (!ex) return;
    const pos = at.clone();
    emit(EV.EXPLOSION, { position: pos, radius: ex.radius, kind: p.kind, team: p.team, owner: p.owner });
    if (ctx.lighting && ctx.lighting.flash) {
      const c = p.def.visual ? p.def.visual.flashColor : [3, 3, 3];
      const m = Math.max(c[0], c[1], c[2]);
      ctx.lighting.flash(pos, new THREE.Color(c[0] / m, c[1] / m, c[2] / m), 30, ex.radius * 3.2, 0.32);
    }
    radialDamage(pos, ex.radius, ex.damage, { team: p.team, owner: p.owner, kind: p.kind, impulse: ex.impulse, minFactor: ex.minFactor, weaponId: p.weaponId });
    if (fallback) fallback.explosion(pos, p.def);
  }

  function kill(p, reason, info) {
    p.alive = false;
    if (reason === 'impact') {
      p.impactTick = ctx.time.tick;
      stats.impacts++;
      if (p.visual && p.visual.impact) p.visual.impact(info);
      emit(EV.SPELL_IMPACT, info);
    } else {
      stats.expired++;
      emit(EV.SPELL_EXPIRE, { projectile: p, kind: p.kind, position: p.position.clone() });
    }
    if (p.visual && p.visual.dispose) p.visual.dispose();
    p.visual = null;
  }

  // ------------------------------------------------------------------ simulation
  function step(p, dt) {
    p.age += dt;
    p.prev.copy(p.position);
    if (p.fuse > 0 && p.age >= p.fuse) {
      if (p.def.explosive) explode(p, p.position);
      kill(p, 'impact', { projectile: p, kind: p.kind, position: p.position.clone(), normal: UP.clone(), surface: 'air', fuse: true, target: null });
      return;
    }
    // homing (wraith bolts)
    if (p.def.homing && p.target && p.target.alive !== false) {
      const tp = typeof p.target.getAimPoint === 'function' ? p.target.getAimPoint(V()) : p.target.position;
      if (tp) {
        _t.subVectors(tp, p.position).normalize();
        const sp = p.velocity.length();
        _d.copy(p.velocity).multiplyScalar(1 / sp);
        const ang = Math.acos(Math.min(1, Math.max(-1, _d.dot(_t))));
        const maxA = p.def.homing * dt;
        if (ang > 1e-5) { const k = Math.min(1, maxA / ang); _d.lerp(_t, k).normalize(); p.velocity.copy(_d).multiplyScalar(sp); }
      }
    }
    if (p.gravity) p.velocity.y -= p.gravity * dt;
    const speed = p.velocity.length();
    let remaining = speed * dt;
    const dir = V().copy(p.velocity).multiplyScalar(1 / Math.max(1e-9, speed));
    const phys = ctx.physics;
    for (let guard = 0; guard < 4 && remaining > 1e-6; guard++) {
      const opts = { ignore: p.hitActors, team: p.team };
      const hit = p.radius > 0 ? phys.sphereCast(p.position, dir, p.radius, remaining, opts) : phys.raycast(p.position, dir, remaining, opts);
      const wh = testWards(p.position, dir, hit ? hit.distance : remaining, p.team);
      if (wh) {
        stats.blocked++;
        wh.ward.hits++; wh.ward.lastHitT = ctx.time.t; wh.ward.lastHit.copy(wh.point);
        p.position.copy(wh.point);
        p.traveled += wh.t;
        if (p.def.explosive) explode(p, _o.copy(wh.point).addScaledVector(wh.normal, 0.2));
        else if (fallback) fallback.impact(wh.point, p.def, 1.2);
        kill(p, 'impact', { projectile: p, kind: p.kind, position: wh.point.clone(), normal: wh.normal.clone(), surface: 'ward', ward: true, target: null });
        return;
      }
      if (!hit) { p.position.addScaledVector(dir, remaining); p.traveled += remaining; remaining = 0; break; }
      p.position.copy(hit.center || hit.point);
      p.traveled += hit.distance;
      remaining -= hit.distance;
      if (hit.actor) {
        const res = hitActor(p, hit, dir);
        p.hitActors.add(hit.actor);
        const info = { projectile: p, kind: p.kind, position: hit.point.clone(), normal: hit.normal.clone(), surface: hit.surface || 'flesh', target: hit.actor, part: hit.part || 'body', killed: res.killed, amount: res.applied };
        if (p.def.explosive) { explode(p, hit.point); kill(p, 'impact', info); return; }
        if (p.pierce > 0) {
          p.pierce--; p.pierced = true;
          stats.impacts++;
          emit(EV.SPELL_IMPACT, Object.assign(info, { pierce: true }));
          if (fallback) fallback.impact(info.position, p.def, 0.6);
          continue;
        }
        if (fallback) fallback.impact(info.position, p.def, 1);
        kill(p, 'impact', info);
        return;
      }
      // static surface
      const info = { projectile: p, kind: p.kind, position: hit.point.clone(), normal: hit.normal.clone(), surface: hit.surface || 'stone', target: null };
      if (p.def.explosive) explode(p, _o.copy(hit.point).addScaledVector(hit.normal, 0.18));
      else if (fallback) fallback.impact(info.position, p.def, 1, info.normal);
      kill(p, 'impact', info);
      return;
    }
    if (p.traveled >= p.maxRange) kill(p, 'expire');
  }

  function update(dt) {
    for (let i = 0; i < projectiles.length; i++) {
      const p = projectiles[i];
      if (p.alive) step(p, dt);
    }
    // compact (stable order)
    let w = 0;
    for (let i = 0; i < projectiles.length; i++) if (projectiles[i].alive) projectiles[w++] = projectiles[i];
    projectiles.length = w;
    if (fallback) fallback.tick(dt);
  }

  function preRender(frameDt) {
    const alpha = ctx.time.alpha ?? 1;
    for (const p of projectiles) {
      // the projectile flies from the eye; its visual starts at the casting focus and
      // converges onto the true path over the first metres
      const k = Math.max(0, 1 - p.traveled / p.converge);
      p.renderPosition.lerpVectors(p.prev, p.position, alpha).addScaledVector(p.visualOffset, k * k);
      if (p.visual && p.visual.update) p.visual.update(p.renderPosition, p.velocity, frameDt, p);
    }
    if (fallback) fallback.render(frameDt);
  }

  const api = {
    name: 'spells',
    projectiles, wards, kinds: KINDS, stats,
    cast, radialDamage, addWard, removeWard, testWards, dealDamage,
    /** Remove every projectile (no events). */
    clear() { for (const p of projectiles) { p.alive = false; if (p.visual && p.visual.dispose) p.visual.dispose(); p.visual = null; } projectiles.length = 0; },
    /** True while the built-in fallback projectile visuals are used (vfx still a stub). */
    get fallbackVisuals() { return !useVfx; },
    start() {
      // vfx provides projectile visuals once it is real. While it returns its no-op stub
      // (the same object on every call) or declares features.projectiles === false, the
      // built-in fallback glow is used. Impact/explosion flashes follow the same switch.
      const vfx = ctx.vfx;
      const feat = vfx && vfx.features;
      if (feat && typeof feat.projectiles === 'boolean') useVfx = feat.projectiles;
      else if (vfx && vfx.createProjectileVisual) {
        const a = vfx.createProjectileVisual('firefly_bolt'), b = vfx.createProjectileVisual('firefly_bolt');
        useVfx = !!a && a !== b;
        if (useVfx) for (const v of [a, b]) if (v && v.dispose) v.dispose();
      }
      if (!useVfx) fallback = createFallbackVisuals(ctx);
    },
    update, preRender,
  };
  return api;
}
