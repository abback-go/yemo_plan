// OWNER: vfx. Spell / combat / ambient visual effects (ARCHITECTURE §3.vfx).
//
//   spawn(name, params)            'impact' | 'cast' | 'explosion' | 'shockwave' | 'debris' |
//                                  'blink' | 'death' | 'embers' | 'sparks' | 'dust' | 'decal'
//   decal(position, normal, kind, surface)
//   createProjectileVisual(kind) → { update(position, velocity, dt, projectile), impact(info), dispose() }
//   features                       { projectiles: true, ward: true, ... } — spells / weapons switch
//                                  their built-in fallback visuals off when these are true
//   stats()                        pool usage / counters (playtests, HUD debug)
//   clear()                        drop every live effect (no events)
//
// Everything GPU-side (2 raw shader programs, the atlas / curve textures,
// every particle pool, shell meshes) is created at boot with fixed capacities
// (core.js). Effects subscribe to the §4 events and draw only from
// ctx.rng('vfx…') streams and the engine clock (deterministic).
import * as THREE from 'three';
import { createCore, CAPS } from './core.js';
import { createFx } from './fx.js';
import { createProjectiles } from './projectiles.js';
import { createWards } from './ward.js';
import { createAmbient } from './ambient.js';
import { CELL, CURVES } from './atlas.js';
import { pal, surf } from './palette.js';

const WEAPON_KIND = { firefly: 'firefly_bolt', starlance: 'starlance_bolt', hailstone: 'hail_shard' };
const EXPLOSIVE = new Set(['shockwave_orb', 'mage_orb']);
const DECAL_SIZE = { scorch: 0.14, blast: 1.4, runeBurn: 0.24, arcaneBurn: 0.9, frost: 0.18, crater: 0.12, cracks: 1.0, molten: 0.22 };

export default function createVfx(ctx) {
  const EV = ctx.EV;
  const core = createCore(ctx);
  const fx = createFx(ctx, core);
  const proj = createProjectiles(ctx, core, fx);
  const wards = createWards(ctx, core, fx);
  const ambient = createAmbient(ctx, core);
  const counters = { fire: 0, cast: 0, impact: 0, explosion: 0, death: 0, blink: 0, land: 0, events: 0, errors: 0 };
  let lastEnemyCastLight = -9;
  const _c = new THREE.Color();
  const _fwd = new THREE.Vector3();
  const _v = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);

  function colorArr(c, scale = 1, fallback = [3, 1.2, 0.35]) {
    if (Array.isArray(c)) return [c[0] * scale, c[1] * scale, c[2] * scale];
    if (c === undefined || c === null) return fallback.map((x) => x * scale);
    _c.set(c);
    return [_c.r * scale, _c.g * scale, _c.b * scale];
  }
  const safe = (fn) => (e) => {
    counters.events++;
    try { fn(e || {}); } catch (err) { counters.errors++; console.error('[vfx]', err); }
  };

  // ------------------------------------------------------------ public spawn API
  function spawn(name, p = {}) {
    const pos = p.position ? p.position : null;
    switch (name) {
      case 'impact':
        if (!pos) return false;
        fx.impact(pos, p.normal || UP, p.surface || 'stone', p.kind || 'firefly_bolt', p);
        return true;
      case 'cast':
        if (!pos) return false;
        fx.cast(pos, p.direction || _v.set(0, 0, -1), p.kind || 'firefly_bolt', p);
        return true;
      case 'explosion':
        if (!pos) return false;
        fx.explosion(pos, p.radius || 4, p.kind || 'shockwave_orb', p);
        return true;
      case 'shockwave': {
        if (!pos) return false;
        const c = colorArr(p.color, 3.2);
        const r = p.radius || 4;
        fx.glow('add', pos, 0.5, r * 0.6, 0.22, [c[0] * 0.5, c[1] * 0.5, c[2] * 0.5]);
        fx.shockwave(pos, r, c, { decalKind: p.decal || 'cracks', decalGlow: [c[0] * 0.35, c[1] * 0.35, c[2] * 0.35], dust: p.dust, warm: p.warm ?? true });
        core.flash(_v.copy(pos).add(UP), [Math.min(1, c[0] / 3), Math.min(1, c[1] / 3), Math.min(1, c[2] / 3)], 10, r * 2.4, 0.4);
        return true;
      }
      case 'debris':
        if (!pos) return false;
        fx.debris(pos, p);
        return true;
      case 'blink':
        if (!pos) return false;
        fx.blinkStart(pos, p.direction || _v.set(0, 0, -1));
        return true;
      case 'death':
        fx.death(p.enemy || null, pos || (p.enemy && p.enemy.position), p);
        return true;
      case 'embers':
        if (!pos) return false;
        fx.motes(pos, p.count ?? 16, { color: colorArr(p.color, 1, [5.5, 1.9, 0.42]), speed: [0.3, p.speed ?? 1.5], spread: p.spread ?? 0.15, size: [0.008, 0.02], life: [0.8, 1.8], gravity: -0.6, drag: 1, cell: CELL.ember, curve: CURVES.ember, flow: 0.4, twinkle: true });
        return true;
      case 'sparks':
        if (!pos) return false;
        fx.sparks(pos, p.normal || UP, p.count ?? 12, { color: colorArr(p.color, 1, [6, 3.2, 1.1]), speed: [2, p.speed ?? 8], life: [0.15, 0.5], gravity: 9, drag: 1.5, cone: p.cone ?? 1.2, width: 0.005, stretch: 0.025, maxLen: 0.3 });
        return true;
      case 'dust':
        if (!pos) return false;
        fx.smoke(pos, p.count ?? 4, { albedo: p.albedo || [0.4, 0.38, 0.35], speed: [0.2, p.speed ?? 1], dir: p.normal || UP, cone: 1.2, size0: [0.1, 0.18], size1: [0.4, (p.size ?? 0.7)], life: [0.9, 1.6], alpha: 0.6 });
        return true;
      case 'decal':
        return decal(pos, p.normal, p.kind, p.surface, p);
      default:
        return false;
    }
  }

  /** Projected decal (pooled ring of CAPS.decal, oldest recycled; fades out over its life). */
  function decal(position, normal, kind = 'scorch', surface = 'stone', o = {}) {
    if (!position || !normal) return false;
    if (surface && !surf(surface).decal) return false;
    const k = DECAL_SIZE[kind] !== undefined ? kind : 'scorch';
    const glow = k === 'frost' ? null : (o.glow ? colorArr(o.glow) : (k === 'runeBurn' ? [0.7, 1.3, 3.4] : k === 'molten' ? [2.4, 0.8, 0.18] : k === 'arcaneBurn' ? [0.8, 1.1, 3.2] : [1.6, 0.7, 0.18]));
    const glowy = k === 'runeBurn' || k === 'molten' || k === 'arcaneBurn' || k === 'cracks';
    return fx.decal(position, normal, k, { size: o.size ?? DECAL_SIZE[k], glow, life: o.life ?? (k === 'frost' ? 9 : 24), alpha: o.alpha, curve: glowy ? CURVES.decalGlow : CURVES.decalHot });
  }

  // ------------------------------------------------------------ events
  const on = (type, fn) => ctx.events.on(type, safe(fn));
  on(EV.WEAPON_FIRE, (e) => {
    counters.fire++;
    const kind = WEAPON_KIND[e.id] || 'firefly_bolt';
    const at = e.muzzle || e.origin;
    if (!at) return;
    fx.cast(at, e.direction || _v.set(0, 0, -1), kind, { ads: e.ads ? 1 : 0 });
  });
  on(EV.SPELL_CAST, (e) => {
    const kind = e.kind;
    const p = e.projectile;
    const at = (p && p.renderPosition) || e.origin;
    if (!at || !e.direction) return;
    if (e.team === 'enemy') {
      counters.cast++;
      const light = ctx.time.t - lastEnemyCastLight > 0.12;
      if (light) lastEnemyCastLight = ctx.time.t;
      fx.cast(at, e.direction, kind, { scale: kind === 'sentinel_shard' ? 0.75 : kind === 'mage_orb' ? 1.3 : 1, light });
    } else if (kind === 'shockwave_orb') {
      counters.cast++;
      fx.cast(at, e.direction, 'shockwave_orb', { scale: 0.8, light: false });
    }
  });
  on(EV.SPELL_IMPACT, (e) => {
    if (!e.position) return;
    if (EXPLOSIVE.has(e.kind)) return;                // EXPLOSION draws these
    if (e.surface === 'air' || e.fuse) return;
    counters.impact++;
    fx.impact(e.position, e.normal || UP, e.surface || 'stone', e.kind || 'firefly_bolt', { target: e.target || null, scale: e.pierce ? 0.75 : 1 });
  });
  on(EV.EXPLOSION, (e) => {
    if (!e.position) return;
    if (e.kind === 'sentinel_slam') return;             // ai spawns 'shockwave' + 'debris' itself
    counters.explosion++;
    fx.explosion(e.position, e.radius || 4, e.kind || 'shockwave_orb', e);
  });
  on(EV.EQUIP_USE, (e) => {
    if (e.kind === 'blink') { counters.blink++; wards.blinkUse(e); }
  });
  on(EV.ENEMY_DEATH, (e) => {
    counters.death++;
    fx.death(e.enemy || null, e.position || (e.enemy && e.enemy.position), e);
  });
  on(EV.PLAYER_LAND, (e) => {
    if (!e.position || !(e.impactSpeed > 5)) return;
    counters.land++;
    const S = surf(e.surface);
    const k = Math.min(1, (e.impactSpeed - 5) / 7);
    fx.smoke(_v.copy(e.position).add(_fwd.set(0, 0.06, 0)), Math.round(3 + 5 * k), { albedo: S.dust, speed: [0.6, 1.6 + k], dir: UP, cone: 1.5, size0: [0.08, 0.14], size1: [0.35, 0.6 + 0.3 * k], life: [0.7, 1.2], alpha: 0.45, gravity: 0.1, drag: 3, soft: { n: UP, d: -e.position.y } });
  });
  on(EV.PLAYER_SLIDE, (e) => {
    if (!e.start || !e.position) return;
    const S = surf(e.surface || 'stone');
    fx.smoke(_v.copy(e.position).add(_fwd.set(0, 0.06, 0)), 4, { albedo: S.dust, speed: [0.4, 1.2], dir: UP, cone: 1.4, size0: [0.08, 0.12], size1: [0.3, 0.5], life: [0.6, 1.0], alpha: 0.4, gravity: 0.05, drag: 3, soft: { n: UP, d: -e.position.y } });
  });

  // ------------------------------------------------------------ system hooks
  function renderTime() { return ctx.time.t - (1 - (ctx.time.alpha ?? 1)) * (ctx.time.dt || 1 / 120); }

  function update(dt) { fx.tick(dt); }

  function preRender() {
    const t = renderTime();
    core.beginFrame(t);
    proj.frame(t);
    wards.frame(t);
    wards.blinkFrame(t);
    fx.frame(t);
    for (const s of core.shells) if (!s.busy && s.mesh.visible) { s.mesh.visible = false; s.mesh.position.set(0, -4000, 0); }
    const cam = ctx.render.camera;
    cam.getWorldDirection(_fwd);
    core.endFrame(cam.position, _fwd);
  }

  function clear() {
    proj.clear();
    wards.clear();
    fx.clear();
    for (const k of ['add', 'smoke', 'decal', 'dyn', 'chunk']) { const p = core.pools[k]; p.clear(); p.n = 0; }
  }

  function stats() {
    const pools = {};
    for (const [k, p] of Object.entries(core.pools)) pools[k] = { live: k === 'decal' ? Math.min(p.total, p.cap) : p.n, cap: p.cap, dropped: p.dropped };
    return {
      pools, caps: CAPS, counters: { ...counters }, fx: { ...fx.stats }, projectiles: { ...proj.stats },
      wards: { ...wards.stats, live: wards.tracked.length }, ambient: { ...ambient.stats },
      heldLights: core.heldLights, chunks: fx.chunks.length, shellsBusy: core.shells.filter((s) => s.busy).length,
      materials: core.materials.length,
    };
  }

  return {
    name: 'vfx',
    features: { projectiles: true, ward: true, impacts: true, explosions: true, decals: true, blink: true, deaths: true, ambient: true },
    spawn, decal,
    createProjectileVisual: (kind) => proj.create(kind),
    stats, clear,
    palette: pal,
    start() { ambient.start(); },
    update, preRender,
    /** internals for shots / playtests */
    _debug: { core, fx, proj, wards, ambient },
  };
}
