// OWNER: ai. Enemy system (ARCHITECTURE §3.ai).
//
//   spawn(type, position, { yaw, alerted, patrol:[Vector3], zone, tag }) -> enemy
//   enemies[]   aliveCount(tag?)   clear()   alarm(position)
//   extra: pose(enemy, opts) (shots), kill(enemy, info), stats, TYPES
//
// Bodies are pooled (created + prewarmed at boot). Each tick: perception ->
// brain -> locomotion -> procedural animation (bones drive the hitboxes, so
// they are current for the spells raycasts of the same tick). ctx.flags.ai =
// false freezes thinking/moving/animating but keeps the posed bodies.
import * as THREE from 'three';
import { createAssets } from './assets.js';
import { createTactics } from './tactics.js';
import { TYPES, SQUAD } from './tuning.js';
import { AI_TIME } from './kit/shader.js';
import { ease, lerp, clamp } from './kit/rig.js';
import { createAnimState, animateHumanoid, animateWraith, hitReact } from './anim.js';
import { perceive, think, locomote, enterCombat, hear, dropToken } from './brain.js';
import { ragdollBattlemage, shatterSentinel, updateCorpse } from './death.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export default function createAI(ctx) {
  const EV = ctx.EV;
  const rng = ctx.rng('ai');
  const assets = createAssets(ctx);
  const tactics = createTactics(ctx);
  const enemies = [];
  let nextId = 1;
  const stats = { spawned: 0, killed: 0, tickMs: 0, tickMsMax: 0, tickMsSum: 0, ticks: 0, flanks: [], coverReached: [] };

  const S = {
    ctx, EV, enemies, tactics, rng,
    get player() { return ctx.player; },
    tokens: new Set(),
    squad: { lastKnown: V(), lastSeenT: -99, flankT: 0, orbT: -99 },
    squadCfg: SQUAD,
    lastCallout: {},
    time: () => ctx.time.t,
    orbBusy() { if (ctx.time.t - S.squad.orbT < 3.5) return true; S.squad.orbT = ctx.time.t; return false; },
    fx: {
      ring(pos, color, radius) {
        const vfx = ctx.vfx;
        if (vfx && typeof vfx.spawn === 'function') {
          try { vfx.spawn('shockwave', { position: pos.clone(), radius, color, team: 'enemy' }); vfx.spawn('debris', { position: pos.clone(), count: 14, surface: 'stone' }); } catch (err) { /* vfx is optional */ }
        }
      },
    },
  };

  // ------------------------------------------------------------------ enemy actor
  function makeEnemy(inst, type, position, opts) {
    const T = TYPES[type];
    const e = {
      id: nextId++, type, team: 'enemy', alive: true, health: T.health, maxHealth: T.health,
      position: position.clone(), velocity: V(), yaw: opts.yaw || 0, object3d: inst.group,
      tag: opts.tag || null, zone: opts.zone || null,
      state: 'idle', T, tpl: inst.tpl, rig: inst.rig, inst, shared: inst.shared,
      anim: createAnimState(type), hitboxes: [],
      aware: 0, canSee: false, seeDist: 99, losT: 0, lastKnown: position.clone(), lastSeenT: -99, lastHeardT: -99,
      reactT: 0, mode: null, modeT: 0, phase: null, phaseT: 0, path: null, pathI: 0, pathGoal: null, stuckT: 0, stuckP: position.clone(),
      moveSpeed: 0, faceYaw: null, wantDir: null, rawSpeed: false, token: false, tokenCooldown: 0, burst: null, firstBurst: true,
      cover: null, role: 'normal', staggerT: 0, staggerDur: 1, dmgWin: [], push: V(), grounded: true,
      ctrl: opts.ctrl || null,               // external controller (duel): replaces brain, locomotion, animation and damage
      capH: Math.min(1.9, T.height), deadT: 0, ragdoll: null, patrol: opts.patrol || null, patrolI: -1, pendingAlert: null,
      damage(amount, info = {}) { return damageEnemy(e, amount, info); },
      getAimPoint(out = V()) {
        if (!e.alive) return out.copy(e.position).setY(e.position.y + 0.6);
        const s = e.tpl.sockets.aim;
        return out.set(s.offset[0], s.offset[1], s.offset[2]).applyMatrix4(e.rig.b(s.bone).matrixWorld);
      },
      impulse(vec) {
        const k = type === 'sentinel' ? 0.12 : type === 'wraith' ? 0.9 : 0.55;
        e.push.addScaledVector(vec, k);
        e.lastImpulse = vec.clone();
      },
    };
    e.anim.aimW = 0; e.anim.aim = 0; e.anim.aimTarget = V(); e.anim.hover = 0.3;
    e.anim.lastYaw = e.yaw;
    return e;
  }

  function addHitboxes(e) {
    for (const h of e.tpl.hitboxes) {
      e.hitboxes.push(ctx.physics.addHitbox({
        actor: e, part: h.part, object: e.rig.b(h.bone), radius: h.radius, height: h.height || 0,
        offset: V(...h.offset), surface: e.type === 'sentinel' ? 'stone' : e.type === 'wraith' ? 'spirit' : 'flesh', core: !!h.core,
      }));
    }
  }

  function groundY(p) {
    const hit = ctx.physics.groundAt(V(p.x, p.y + 1.2, p.z), 4);
    return hit ? hit.point.y : p.y;
  }

  function acquire(type) {
    const pool = assets.pools[type];
    if (!pool) return null;                   // type trimmed from this boot (duel)
    let inst = pool.find((i) => !i.enemy);
    if (!inst) {
      // recycle the oldest corpse of this type
      let old = null;
      for (const e of enemies) if (e.type === type && !e.alive && (!old || e.deadT > old.deadT)) old = e;
      if (old) { releaseBody(old); inst = old.inst; }
    }
    return inst || null;
  }

  // ------------------------------------------------------------------ spawn
  function spawn(type, position, opts = {}) {
    if (!TYPES[type]) { console.warn(`ai: unknown enemy type "${type}"`); return null; }
    const inst = acquire(type);
    if (!inst) { console.warn(`ai: no free ${type} body`); return null; }
    const pos = position.clone();
    pos.y = groundY(pos);
    const e = makeEnemy(inst, type, pos, opts);
    inst.enemy = e;
    resetBody(inst);
    inst.group.visible = true;
    e.state = opts.patrol && opts.patrol.length ? 'patrol' : 'idle';
    enemies.push(e);
    // initial pose (settled) so frozen shots and hitboxes are valid immediately
    if (opts.alerted && ctx.player) {
      e.anim.aimW = e.anim.aim = 1;
      e.anim.aimTarget.copy(ctx.player.getAimPoint(V()));
      e.lastKnown.copy(ctx.player.position);
    }
    settle(e, 24);
    addHitboxes(e);
    stats.spawned++;
    ctx.events.emit(EV.ENEMY_SPAWN, { enemy: e });
    if (opts.alerted && ctx.player) enterCombat(S, e, ctx.player.position.clone(), 'alarm');
    return e;
  }

  function resetBody(inst) {
    const U = inst.shared;
    U.aiDissolve.value.set(0, inst.type === 'wraith' ? 0.1 : 0.06, inst.type === 'wraith' ? 0.05 : 0.16, 0);
    U.aiGlowCh.value.set(1, 1, 1, 0);
    U.aiDrift.value.set(0, 0, 0, 1);
    for (const m of inst.mats) m.userData.ai.aiGlow.value.x = 1;
    if (inst.tpl.chunks) inst.rig.collapsed = new Set(inst.tpl.chunks.map((c) => inst.tpl.tpl.index.get(c.bone)));
    inst.rig.reset();
    for (const m of inst.meshes) m.frustumCulled = true;
  }

  /** Run the animation a few steps without moving (springs settle). */
  function settle(e, steps = 20) {
    if (e.ctrl && e.ctrl.settle) { e.ctrl.settle(e, steps); return; }
    const dt = 1 / 120;
    for (let i = 0; i < steps; i++) animate(e, dt);
  }
  function animate(e, dt) {
    const A = e.anim;
    A.aim = lerp(A.aim, A.aimW, ease(9, dt));
    if (e.type === 'wraith') animateWraith(ctx, e, dt); else animateHumanoid(ctx, e, dt);
  }

  // ------------------------------------------------------------------ damage
  function damageEnemy(e, amount, info) {
    if (e.ctrl) return e.ctrl.damage(e, amount, info);
    if (!e.alive || amount <= 0) return { applied: 0, killed: false };
    const T = e.T, t = ctx.time.t;
    const part = info.part || 'body';
    let k = T.takeMul[part] ?? 1;
    if (part === 'head' && !info.multiplied) k *= T.headMul;
    const dmg = amount * k;
    const applied = Math.min(e.health, dmg);
    e.health -= applied;
    e.shared.aiDissolve.value.w = Math.min(0.8, 0.3 + dmg / 80);
    // knowledge: being hit reveals the shooter
    const P = ctx.player;
    if (P && info.attacker === P) {
      e.lastKnown.copy(P.position); e.lastSeenT = Math.max(e.lastSeenT, t - 0.4);
      if (e.state !== 'combat') enterCombat(S, e, P.position.clone(), 'damage');
    }
    const dir = info.direction ? info.direction.clone().setY(0) : V(0, 0, 1);
    if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
    dir.normalize();
    if (e.health <= 0) {
      kill(e, { ...info, amount: dmg, dir });
      return { applied, killed: true };
    }
    hitReact(e, dir, part, dmg);
    // stagger
    e.dmgWin.push([t, dmg]);
    const win = T.staggerWindow ? T.staggerWindow[1] : 1;
    while (e.dmgWin.length && t - e.dmgWin[0][0] > win) e.dmgWin.shift();
    const winSum = e.dmgWin.reduce((s, x) => s + x[1], 0);
    const heavy = dmg >= T.staggerHit || info.explosion || (T.staggerWindow && winSum >= T.staggerWindow[0]);
    if (heavy && e.staggerT <= 0 && (e.type !== 'sentinel' || t > (e.staggerCool ?? 0))) {
      e.staggerT = e.staggerDur = T.staggerTime;
      e.anim.staggerDir.copy(dir);
      e.dmgWin.length = 0;
      e.staggerCool = t + 4;
      if (e.type === 'wraith') e.push.addScaledVector(dir, 4);
    }
    // a battle-mage under fire in cover ducks
    if (e.type === 'battlemage' && e.mode === 'cover' && (e.phase === 'peek' || e.phase === 'hold') && rng.chance(0.5)) {
      e.phase = 'hide'; e.phaseT = t; e.hideFor = rng.float(0.5, 1.0); dropToken(S, e);
    }
    return { applied, killed: false };
  }

  function kill(e, info = {}) {
    if (!e.alive) return;
    e.alive = false;
    e.state = 'dead';
    e.health = 0;
    e.deadT = 0;
    stats.killed++;
    dropToken(S, e);
    tactics.release(e);
    ctx.physics.removeActorHitboxes(e);
    e.hitboxes.length = 0;
    const dir = info.dir || V(0, 0, 1);
    const amount = info.amount || 30;
    const impulseV = dir.clone().multiplyScalar(clamp(amount * 0.6, 8, 40));
    if (e.lastImpulse && info.explosion) impulseV.addScaledVector(e.lastImpulse, 6);
    if (info.explosion) impulseV.y += 10;
    const hit = { point: info.position ? info.position.clone() : null, vector: impulseV };
    let rd = null;
    if (e.type === 'battlemage') rd = ragdollBattlemage(ctx, e, hit);
    else if (e.type === 'sentinel') {
      rd = shatterSentinel(ctx, e, hit, rng);
      if (ctx.lighting && ctx.lighting.flash && !e.ownDeathLight) ctx.lighting.flash(e.position.clone().setY(e.position.y + 1.7), new THREE.Color(1, 0.42, 0.12), 26, 10, 0.4);
      const P = ctx.player;
      if (P && P.addShake) P.addShake(clamp(0.5 - P.position.distanceTo(e.position) * 0.03, 0.05, 0.4));
    } else if (ctx.lighting && ctx.lighting.flash) ctx.lighting.flash(e.position.clone().setY(e.position.y + 1.4), new THREE.Color(0.55, 0.75, 1), 10, 7, 0.3);
    e.ragdoll = rd;
    e.velocity.set(0, 0, 0);
    ctx.events.emit(EV.ENEMY_DEATH, { enemy: e, position: e.position.clone(), ragdoll: rd, killer: info.attacker || null, part: info.part || 'body', kind: info.kind || null });
    if (e.type === 'battlemage') ctx.events.emit('ai:callout', { enemy: e, kind: 'death', text: '맹약이여…', position: e.position.clone() });
  }

  function releaseBody(e) {
    if (e.ragdoll && e.ragdoll.dispose) e.ragdoll.dispose();
    e.ragdoll = null;
    const inst = e.inst;
    inst.group.visible = false;
    inst.enemy = null;
    if (e.alive) { e.alive = false; ctx.physics.removeActorHitboxes(e); dropToken(S, e); tactics.release(e); }
    const i = enemies.indexOf(e);
    if (i >= 0) enemies.splice(i, 1);
  }

  // ------------------------------------------------------------------ hearing
  const on = (type, fn) => ctx.events.on(type, fn);
  function hearAll(pos, radius, blindRadius, loud) {
    for (const e of enemies) {
      if (!e.alive || e.ctrl) continue;
      const d = e.position.distanceTo(pos);
      if (d > radius) continue;
      if (e.state === 'combat' && ctx.time.t - e.lastSeenT < 1) continue;
      if (d > blindRadius) {
        const eye = e.getAimPoint(V()); eye.y += 0.4;
        if (!ctx.physics.lineOfSight(eye, pos)) continue;
      }
      hear(S, e, pos, loud);
    }
  }
  on(EV.SPELL_CAST, (p) => {
    if (!enemies.length || p.team === 'enemy' || !p.origin) return;
    const H = SQUAD.hearing;
    hearAll(p.origin, H.cast, H.castBlind, 2);
  });
  on(EV.EXPLOSION, (p) => {
    if (!enemies.length || !p.position || p.team === 'enemy') return;
    hearAll(p.position, SQUAD.hearing.explosion, SQUAD.hearing.explosion * 0.6, 2);
  });
  on(EV.PLAYER_FOOTSTEP, (p) => {
    if (!enemies.length || !p.position) return;
    const H = SQUAD.hearing;
    const r = p.sprinting ? H.sprint : p.crouched ? H.crouch : H.walk;
    hearAll(p.position, r, r * 0.6, p.sprinting ? 1.5 : 1);
  });

  // ------------------------------------------------------------------ squad roles
  function updateRoles(t) {
    const mages = enemies.filter((e) => e.alive && e.type === 'battlemage' && e.state === 'combat');
    for (const e of mages) {
      if (e.role !== 'flanker' || e.mode !== 'cover') continue;
      const a = tactics.angleOffFacing(ctx.player, e.position);
      if (a > 1.05) { e.role = 'normal'; S.squad.flankT = t + 10; stats.flanks.push({ id: e.id, t, deg: a * 180 / Math.PI }); }
    }
    if (mages.length < 2 || t < S.squad.flankT || mages.some((e) => e.role === 'flanker')) return;
    // the most frontal mage holding cover becomes the flanker
    let best = null, bestA = Infinity;
    for (const e of mages) {
      if (e.mode !== 'cover' || t - e.modeT < 2.5) continue;
      const a = tactics.angleOffFacing(ctx.player, e.position);
      if (a < bestA) { bestA = a; best = e; }
    }
    if (best && bestA < 1.05) { best.role = 'flanker'; S.squad.flankT = t + 6; }
  }

  // ------------------------------------------------------------------ warm-up (material + shadow-depth programs at boot)
  const warm = [];
  function startWarmup() {
    for (const type of Object.keys(assets.pools)) {
      const inst = assets.pools[type][0];
      inst.group.visible = true;
      inst.group.position.set(0, -40, 0);
      for (const m of inst.meshes) m.frustumCulled = false;
      inst.rig.reset();
      inst.group.updateMatrixWorld(true);
      warm.push(inst);
    }
  }
  function endWarmup() {
    for (const inst of warm) {
      if (!inst.enemy) inst.group.visible = false;
      for (const m of inst.meshes) m.frustumCulled = true;
    }
    warm.length = 0;
  }
  on(EV.GAME_READY, endWarmup);

  // ------------------------------------------------------------------ API
  const _bs = V();
  const api = {
    name: 'ai',
    enemies,
    TYPES,
    stats,
    tactics,
    spawn,
    kill(e, info = {}) { if (e && e.alive) kill(e, info); },
    aliveCount(tag) { let n = 0; for (const e of enemies) if (e.alive && (tag === undefined || tag === null || e.tag === tag)) n++; return n; },
    clear() {
      for (const e of enemies.slice()) releaseBody(e);
      S.tokens.clear();
      for (const k of [...tactics.reserved.keys()]) tactics.reserved.delete(k);
    },
    /** Alert every living enemy (within radius) to a position: mission scripting / alarms. */
    alarm(position, radius = Infinity) {
      const p = position ? position.clone() : (ctx.player ? ctx.player.position.clone() : V());
      for (const e of enemies) {
        if (!e.alive || e.ctrl || e.position.distanceTo(p) > radius) continue;
        if (e.state === 'combat') { if (ctx.time.t - e.lastSeenT > 1) e.lastKnown.copy(p); } else enterCombat(S, e, p, 'alarm');
      }
    },
    /**
     * Pose an enemy for shots (works with flags.ai = false).
     * opts: { yaw, aim: Vector3, look: Vector3, crouch, rise, lean, speed, moveYaw, phase, dash, gesture:{kind,u,dur,side}, steps }
     */
    pose(e, opts = {}) {
      const A = e.anim;
      if (opts.yaw !== undefined) { e.yaw = opts.yaw; A.lastYaw = e.yaw; }
      A.aimW = A.aim = opts.aim ? 1 : 0;
      if (opts.aim) A.aimTarget.copy(opts.aim);
      A.lookTarget = opts.look || null;
      A.crouchTarget = opts.crouch ?? 0; A.riseTarget = opts.rise ?? 1; A.leanTarget = opts.lean ?? 0;
      const my = e.yaw + (opts.moveYaw || 0);
      if (opts.speed) e.velocity.set(-Math.sin(my) * opts.speed, 0, -Math.cos(my) * opts.speed); else e.velocity.set(0, 0, 0);
      A.gesture = null;
      A.dash = opts.dash || 0;
      settle(e, opts.steps ?? 90);
      if (opts.phase !== undefined) A.phase = opts.phase;
      if (opts.gesture) { const g = opts.gesture; A.gesture = { kind: g.kind, t: g.u * (g.dur || 1), dur: g.dur || 1, side: g.side || 1, released: true }; }
      if (opts.glow) e.shared.aiGlowCh.value.set(...opts.glow);
      animate(e, 1e-4);
      e.velocity.set(0, 0, 0);
    },
    start() { startWarmup(); },
    update(dt) {
      AI_TIME.value = ctx.time.t;
      if (!enemies.length) return;
      const t0 = new Event('t').timeStamp;
      const t = ctx.time.t;
      const live = ctx.flags.ai;
      if (live) updateRoles(t);
      for (let i = enemies.length - 1; i >= 0; i--) {
        const e = enemies[i];
        if (e.type !== 'wraith') {                          // hit flash decay (the wraith's dissolve drives its own)
          const U = e.shared.aiDissolve.value;
          if (U.w > 0) U.w = Math.max(0, U.w - dt * 9);
        }
        if (!e.alive) {
          if (live && updateCorpse(ctx, e, dt)) releaseBody(e);
          continue;
        }
        if (!live) continue;
        if (e.ctrl) { e.ctrl.tick(e, dt); continue; }
        perceive(S, e, dt);
        think(S, e, dt);
        locomote(S, e, dt);
        glowChannels(e, dt);
        animate(e, dt);
        footfalls(e);
        if (e.position.y < -60) kill(e, {});
      }
      const ms = new Event('t').timeStamp - t0;
      stats.tickMs = ms; stats.tickMsMax = Math.max(stats.tickMsMax, ms); stats.ticks++; stats.tickMsSum += ms;
    },
    preRender() {
      for (const e of enemies) {
        const hips = e.rig.b('hips');
        hips.updateWorldMatrix(true, false);
        _bs.setFromMatrixPosition(hips.matrixWorld);
        e.object3d.worldToLocal(_bs);
        const spread = !e.alive && e.type === 'sentinel' ? 3.5 : !e.alive ? 1.5 : 0;
        for (const m of e.inst.meshes) {
          m.boundingSphere.center.copy(_bs);
          m.boundingSphere.radius = e.tpl.height * 0.8 + 0.3 + spread;
        }
      }
    },
  };

  function glowChannels(e, dt) {
    const ch = e.shared.aiGlowCh.value, g = e.anim.gesture;
    if (e.type === 'battlemage') {
      ch.w = g && g.kind === 'orb' && !g.released ? Math.sin(Math.min(1, g.t / (g.dur * 0.5)) * Math.PI * 0.5) : 0;
      ch.y = 1 + (e.castFlash || 0) * 2.5;
    } else if (e.type === 'sentinel') {
      ch.x = 1 + (g && g.kind === 'slam' && !g.released ? (g.t / g.dur) * 3 : 0) + (e.castFlash || 0);
    } else ch.y = 1 + (e.castFlash || 0) * 2;
    if (e.castFlash) e.castFlash = Math.max(0, e.castFlash - dt * 6);
  }
  function footfalls(e) {
    if (e.type !== 'sentinel' || !ctx.player || !ctx.player.addShake) return;
    const ph = e.anim.phase, prev = e.prevPhase ?? ph;
    if ((prev < 0.05 && ph >= 0.05) || (prev < 0.55 && ph >= 0.55)) {
      const d = ctx.player.position.distanceTo(e.position);
      if (d < 14 && e.anim.speed > 0.4) ctx.player.addShake(0.07 * (1 - d / 14));
    }
    e.prevPhase = ph;
  }

  return api;
}
