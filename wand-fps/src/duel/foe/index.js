// OWNER: duel/foe. The stone sentinel as a duellist (DUEL.md §8): the contract with the rest of the
// duel, and the glue between his parts.
//
//   model.js  body, blade, bones      skin.js    light in the stone       pose.js / anims.js  poses
//   feet.js   planted steps           skeleton.js pose -> bones           body.js  travel, actions, flinches
//   attacks.js  timelines, blows      shards.js / beam.js                 brain.js  what he wants
//   guard.js  the blade in the way (ward)
//
// Contract (ai/index.js, core): e.ctrl = { tick, damage, settle }. info from combat carries poise,
// strength 0..1, normal; info.weak is set to true when the weak spot was struck (stage 2).
//
// For other modules:
//   enemy, poise, maxPoise, attack (id | null), parried(p), FOE, ATTACKS
//   anchors       { tip, blade (its root), handL, handR, head, visor, chest, core } world Vector3, fresh every tick
//   bodyVolumes() capsules / ellipses per bone in world space, see volumes()
//   surface(name, u, angle, lift, out)   point on the real stone of a volume: u 0 .. 1 along it
//   force(id)     start an attack now (clips, playtests); react(kind, dir)   recoil | reel | speared | stagger
//   setBound(level)   0 loose, 0 .. 0.5 the streams are winding round him, 0.55 .. 1 drawn tight (tether, every tick)
//   A blow he wards: info.blocked = true and info.at (point on his blade) go back to combat, DEV.FOE 'block'.
//   A full lance that lands: react 'speared'. A stab always moves him (FOE.thrust), even when it cannot break his blow.
//   DEV.FOE 'launch': the tick the dash leaves the ground (duration: s to the cut).
//   DEV.FOE 'scrape': the point of a parried third blow drags over the paving (no impact follows).
//   DEV.FOE has two more phases, 'grab' (hand into the floor) and 'impact' (blade or stone meets
//   something: { surface, direction, index }), and more fields: index, offscreen, bearing (rad,
//   + = to the player's right), cut (attack broken off)
import * as THREE from 'three';
import { DEV } from '../events.js';
import { FOE_START } from '../arena/boot.js';
import { clamp } from '../../ai/kit/rig.js';
import { FOE, ATTACKS, ATTACK_IDS } from './tuning.js';
import { refit, buildFoeModel, BLADE } from './model.js';
import { createSkin } from './skin.js';
import { createBody } from './body.js';
import { createBeam } from './beam.js';
import { createShards } from './shards.js';
import { createAttacks } from './attacks.js';
import { createBrain } from './brain.js';
import { createGuard } from './guard.js';

export { FOE };
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/** Volumes for the tether: [name, bone, radii x / z, part]. y extent and true surface come from the model's profile. */
const VOLUMES = [
  ['chest', 'chest', 'trunk'], ['spine', 'spine', 'trunk'], ['hips', 'hips', 'trunk'], ['head', 'head', 'head'],
  ['upperarm_l', 'upperarm_l', 'arm'], ['forearm_l', 'forearm_l', 'arm'], ['upperarm_r', 'upperarm_r', 'arm'], ['forearm_r', 'forearm_r', 'arm'],
  ['thigh_l', 'thigh_l', 'leg'], ['shin_l', 'shin_l', 'leg'], ['thigh_r', 'thigh_r', 'leg'], ['shin_r', 'shin_r', 'leg'],
];

export function createFoe(ctx, duel) {
  const rng = ctx.rng('duel:foe');
  const api = { enemy: null, poise: FOE.poise, maxPoise: FOE.poise, attack: null, FOE, ATTACKS, stats: null };
  const skins = new Map();                       // body instance -> skin
  let beam = null, B = null, poiseT = 0, armourT = 0, openT = 0, firmT = 0, cutT = 9, dying = null, bound = 0;
  const anchors = api.anchors = { tip: V(), blade: V(), handL: V(), handR: V(), head: V(), visor: V(), chest: V(), core: V() };
  const freshStats = () => ({ attacks: [], offers: [], interrupts: 0, reels: 0, staggers: 0, wards: 0, torn: 0 });
  const guard = createGuard(ctx, duel, api);

  function emit(phase, extra = {}) {
    const e = api.enemy, p = ctx.player;
    const pos = extra.position || (e ? e.getAimPoint(V()) : V());
    const f = p.forward(V()).setY(0).normalize(), d = V().subVectors(pos, p.position).setY(0).normalize();
    const bearing = Math.atan2(d.x * -f.z + d.z * f.x, d.dot(f));
    ctx.events.emit(DEV.FOE, { attack: null, duration: 0, level: 0, ...extra, phase, position: pos.clone ? pos.clone() : pos, bearing, offscreen: Math.abs(bearing) > 0.78 });
    stoneOnStone(phase, pos, extra.level || 0, extra.normal, extra.surface);
  }
  /** Paving gives way under him (blows on the player and on him are fx's own business). */
  const UP = V(0, 1, 0);
  function stoneOnStone(phase, pos, k, normal, surface) {
    const X = ctx.vfx;
    if (!X || !X.spawn || !api.enemy) return;
    const at = V(pos.x, api.enemy.position.y + 0.02, pos.z);
    // a stone that bursts on him or on his blade: no dust in the player's eyes, fx shows the blow itself
    if (phase === 'impact' && (surface === 'flesh' || surface === 'steel')) X.spawn('sparks', { position: pos.clone(), normal: normal || UP, count: 7, speed: 5, color: [2.4, 0.8, 0.2] });
    else if (phase === 'impact' && normal) duel.fx.rubble({ position: pos, normal, level: 0.4, hot: 0.5 });       // a thrown stone bursts
    else if (phase === 'impact') {
      duel.fx.rubble({ position: at, level: k, hot: 0.6 });
      X.spawn('decal', { position: at, normal: UP, kind: 'cracks', surface: 'stone', size: 0.35 + 0.3 * k, life: 9, glow: [1.3, 0.42, 0.09] });
    } else if (phase === 'grab') duel.fx.rubble({ position: at, level: 0.35, hot: 0.3 });
    else if (phase === 'footfall' && k > 0.7) duel.fx.rubble({ position: at, level: 0, chips: 0 });
  }

  /** One blow for combat to judge. Returns 'perfect' | 'parry' | 'dodge' | 'hit' | 'none'. */
  function offer(blow) {
    const C = duel.combat, b = { attacker: api.enemy, ...blow, damage: blow.amount };
    const r = C.incoming ? C.incoming(b) : null, result = r ? r.result : C.receive(b);
    api.stats.offers.push({ tick: ctx.time.tick, attack: b.attack, index: b.index, result, position: b.position.clone(), t: B.body.act ? B.body.act.t : 0 });
    return result;
  }

  const flat = (d) => { const v = (d ? d.clone() : V(0, 0, 1)).setY(0); return v.lengthSq() < 1e-6 ? V(Math.sin(api.enemy.yaw), 0, Math.cos(api.enemy.yaw)) : v.normalize(); };

  // ------------------------------------------------------------------ the controller
  const ctrl = {
    settle(e) { attach(e); B.body.tick(1 / 120); B.body.tick(1 / 120); read(true); },
    tick(e, dt) {
      if (!B || B.e !== e) return;
      const { body, attacks, brain } = B, p = ctx.player;
      poiseT += dt; armourT = Math.max(0, armourT - dt); openT = Math.max(0, openT - dt); firmT = Math.max(0, firmT - dt); cutT += dt;
      if (!dying && poiseT > FOE.poiseDelay && api.poise < FOE.poise) api.poise = Math.min(FOE.poise, api.poise + FOE.poiseRegen * dt);
      if (!dying) {
        const d = V().subVectors(p.position, e.position);
        B.bound = body.state.bound = bound;
        guard.tick(dt); brain.clock(dt);
        if (body.act && body.act.id === 'ward' && body.act.t > 0.16 && guard.since > 0.16) brain.answer();
        // left without a blow for long: he does not finish getting up first, he rises into the next one
        else if (body.act && body.act.free !== undefined && body.act.t > body.act.free && !attacks.id && brain.state.quiet > FOE.press.late) { body.act.turn = Math.max(body.act.turn || 0, FOE.turn); brain.strike(0.7); }
        if (!body.act) brain.tick(dt); else if (attacks.id !== 'beam') {
          // he strikes where the player will be: walking sideways is no way out of a dash
          const lead = attacks.lead; d.x += p.velocity.x * lead; d.z += p.velocity.z * lead;
          body.state.face = Math.atan2(-d.x, -d.z);
        }
      }
      if (B.lookAt) body.look.copy(B.lookAt); else p.getAimPoint(body.look).setY(p.eye.y - 0.1);
      body.tick(dt);
      read(false); body.remember(B.blade.a, B.blade.b);
      B.shards.tick(dt, B.handAbove, e);
      B.shards.pose(e.rig, e.object3d);
      attacks.tick(dt);
      beam.tick(dt);
      e.shared.aiGlowCh.value.x = dying ? 1.6 : B.visor || 1;
      e.shared.aiGlowCh.value.y = e.shared.aiGlowCh.value.x;
      api.attack = attacks.id;
      volumes();
    },
    damage(e, amount, info = {}) {
      if (!e.alive || amount <= 0 || dying || !B) return { applied: 0, killed: false };
      const { body, attacks } = B, part = info.part || 'body', strength = clamp(info.strength === undefined ? amount / 120 : info.strength, 0.1, 1);
      if (part === 'weak') info.weak = true;
      if (guard.takes(info)) return warded(amount, info);
      const dmg = amount * (FOE.partMul[part] || 1) * pace(), applied = Math.min(e.health, dmg), dir = flat(info.direction), at = info.position ? info.position.clone() : e.getAimPoint(V());
      e.health -= applied;
      strain(info.poise || 0);
      // tick 0: the stone opens where it was struck, the body gives way around that point
      const w = crack(at, dir, strength);
      body.flinch(w, dir, part, strength * (e.health <= 0 ? 1.4 : 1), info.kind);
      if (e.health <= 0) { die(e, dmg, dir, at, strength, info); return { applied, killed: true }; }
      emit('flinch', { attack: attacks.id, position: at, duration: 0.25, level: strength, direction: dir.clone(), part });
      const kind = info.kind || '', loosened = kind === 'thrust' && cutT < 0.8, spear = kind === 'lance_fire' && strength >= FOE.spear, heavy = kind === 'thrust' || spear;
      cutT = kind.startsWith('slash') ? 0 : 9;
      if (api.poise <= 0) stagger(dir);
      else if (heavy || (openT > 0 && strength >= 0.35)) driveBack(dir, spear);
      if (kind === 'thrust' || spear) driven(dir, spear ? 0.4 : FOE.thrust.shove, spear, loosened);
      return { applied, killed: false };
    },
  };

  /** Where the bout is against where it should be by now. */
  function pace() {
    const P = FOE.pace, e = api.enemy;
    if (!duel.foeAwake || (duel.lastOpts && duel.lastOpts.foe === 'idle')) return 1;
    return clamp(1 + P.k * (duel.fightT / P.length - (1 - e.health / FOE.health)), P.min, P.max);
  }

  /** The blade was in the way: it rings, he is pushed half a step, and what it cost him is poise. */
  function warded(amount, info) {
    const e = api.enemy, { body } = B, dir = flat(info.direction), s = clamp(info.strength || 0.4, 0.1, 1);
    const applied = Math.min(e.health - 1, amount * FOE.ward.damage);
    info.blocked = true; info.at = guard.meet(info.sourcePosition || ctx.player.eye, info.position || B.blade.b);
    e.health -= applied; api.stats.wards++;
    strain((info.poise || 0) * FOE.ward.poise);
    body.clank(0.9 + 0.9 * s); body.thud(0.35 + 0.5 * s);
    const m = info.kind === 'thrust' ? FOE.thrust.shove : 0.1 + 0.16 * s; body.push(body.act.t, body.act.t + 0.12, dir.x * m, dir.z * m, 'brake');
    emit('block', { attack: null, position: info.at.clone(), duration: 0.25, level: s, direction: dir.clone() });
    if (api.poise <= 0) stagger(dir); else B.brain.warded();
    return { applied, killed: false };
  }

  /** What a blow takes from his poise. Once he has been left without an attack for a while he hardens: he comes back before he breaks again. */
  const hard = () => B.brain.state.quiet > FOE.press.hard;
  function strain(x) { api.poise = Math.max(hard() || dogged() ? 1 : 0, api.poise - x * (firmT > 0 ? FOE.firm.share : 1)); poiseT = 0; }
  /** Half dead he finishes the string he has begun: only a perfect parry breaks it off. */
  const dogged = () => B.attacks.id === 'combo' && api.enemy.health < FOE.health * FOE.dogged;

  /** A stab or a full spear moves three hundred kilos of stone, whatever else he is doing: ground lost at once, and no new threat until he has it under him again. */
  function driven(dir, m, spear, loosened) {
    const { body, attacks } = B, id = body.act && body.act.id;
    body.rattle(spear ? 0.02 : 0.012, spear ? 14 : 10);
    B.brain.hush(FOE.thrust.hush);
    if (id === 'stagger' || (id === 'dash_run' && !spear)) return;       // on his knee, or a landslide at eighteen metres a second
    if (!duel.foeAwake && !spear && !loosened) return;                    // a statue on its plinth gives ground to the end of a string, not to a single stab
    if (!attacks.id && body.act && id !== 'ward' && body.act.t < 0.02) return;   // driven back this very tick: that carries him already
    body.shove(dir.x * m, dir.z * m, 0.15); body.balk(dir, 0.08);
  }

  /** The streams bite: his shoulders are thrown back before he knows what holds him. */
  function caught() {
    const id = B.body.act && B.body.act.id;
    if (id === 'stagger') return;
    B.body.jerk(id && id !== 'ward' ? 0.45 : 0.5, 0.07); B.body.thud(0.5); B.body.rattle(0.01, 8);
  }

  function driveBack(dir, spear = false) {
    const a = B.body.act, id = a && a.id;
    if (!spear && !duel.foeAwake && !B.attacks.id) return;   // before the bout he is a statue on its plinth: he rocks, he does not step
    // while the stone is already falling it falls; after one shove he is braced for a while
    if (id === 'stagger' || id === 'dash_run' || id === 'recoil' || dogged()) return;
    if (!spear && (armourT > 0 || hard() || B.attacks.state.swing)) return;
    armourT = FOE.armour; openT = 0; api.stats.reels++;
    if (B.attacks.id) api.stats.interrupts++;
    B.attacks.react[spear ? 'speared' : 'reel'](dir);
    B.brain.wait(spear ? 0.8 : 0.62);
  }
  function stagger(dir) {
    api.poise = FOE.poise; api.stats.staggers++; openT = 0; armourT = FOE.stagger + 0.4; firmT = FOE.stagger + FOE.firm.time;
    if (B.attacks.id) api.stats.interrupts++;
    B.attacks.react.stagger(dir); B.body.soften(0.7);
    B.brain.wait(FOE.stagger);
    emit('stagger', { duration: FOE.stagger, level: 1 });
  }
  /** Bring the world point onto the shell and into the rest pose of the bone it belongs to, and light the cracks there. */
  const _m = new THREE.Matrix4();
  function crack(at, dir, strength) {
    const e = api.enemy, rig = e.rig;
    let best = null, bd = Infinity;
    for (const v of VOL) {
      const a = v.a, ab = V().subVectors(v.b, a), k = clamp(V().subVectors(at, a).dot(ab) / Math.max(1e-6, ab.lengthSq()), 0, 1), d = at.distanceTo(V().copy(a).addScaledVector(ab, k)) - v.rx;
      if (d < bd) { bd = d; best = v; }
    }
    const bone = rig.b(best ? best.bone : 'chest'), rest = e.tpl.tpl.rest(bone.name);
    const p = at.clone().applyMatrix4(_m.copy(bone.matrixWorld).invert());
    // sword-light and spears report the centre of their own body: pull the point to the surface
    if (best && bd > 0) { const y = clamp(p.y, best.y0, best.y1), r = Math.hypot(p.x, p.z) || 1, k = Math.min(1, best.rx / r); p.set(p.x * k, y, p.z * k); }
    B.skin.hit(p.clone().add(rest), strength);
    return at;
  }

  function die(e, dmg, dir, at, strength, info) {
    dying = { dmg, dir, at, info };
    e.dying = true; e.health = 0; api.poise = 0;
    emit('death', { attack: null, position: at, duration: 0.6, level: 1, direction: dir.clone() });
    B.attacks.react.collapse(dir, strength, () => {
      const k = 1 + strength;
      dying.gone = ctx.time.t;
      B.attacks.drop(); B.shards.clear(); B.shards.pose(e.rig, e.object3d);
      e.velocity.copy(dir).multiplyScalar(1.1 * k);
      e.tpl = killTemplate(e.tpl);
      for (const m of e.inst.meshes) m.frustumCulled = false;
      const heart = e.rig.localToWorld('chest', 0, 0.11, 0.1, V());
      e.ownDeathLight = true;
      ctx.ai.kill(e, { ...info, amount: dmg, dir, position: at });
      scatter(e, dir, at, k);
      duel.fx.burst('shatter', { position: heart, direction: dir, strength });
      api.attack = null;
    });
  }
  /** The blast follows the last blow: what was struck flies, what stood below falls where it stood. */
  function scatter(e, dir, at, k) {
    const rd = e.ragdoll;
    if (!rd || !rd.particles) return;
    const dt = 1 / 120, c = e.position, w = V(), out = V(), mid = V();
    for (let i = 0; i + 2 < rd.particles.length; i += 3) {           // three particles per piece of stone
      const P = rd.particles.slice(i, i + 3);
      mid.copy(P[0].position).add(P[1].position).add(P[2].position).multiplyScalar(1 / 3);
      const r = mid.distanceTo(at), near = Math.exp(-r * r / 0.45), blast = Math.exp(-r * r / 1.3), high = clamp((mid.y - c.y) / 2, 0, 1);
      out.subVectors(mid, at).setY(Math.max(0.15, mid.y - at.y)).normalize();
      w.copy(dir).multiplyScalar(k * (0.4 + 3 * near + 1.5 * high * high)).addScaledVector(out, k * 1.9 * blast); w.y += k * (0.9 * high + 0.8 * near);
      for (const p of P) p.prev.addScaledVector(w, -dt * (1 + 0.12 * rng.float(-1, 1)));       // uneven: it tumbles
    }
  }
  /** ai/death.js finds the middle of a piece from its only child: hide the helper bones from it. */
  let killTpl = null;
  function killTemplate(tpl) {
    if (killTpl) return killTpl;
    const T = tpl.tpl, helper = /^(twist|pauld|shard|f\d|th_)/, parent = T.parent.map((p, i) => (helper.test(T.names[i]) || T.names[i] === 'blade0' ? -1 : p));
    return (killTpl = { ...tpl, tpl: { names: T.names, index: T.index, abs: T.abs, local: T.local, parent } });
  }

  // ------------------------------------------------------------------ per-body setup
  function attach(e) {
    const skin = skins.get(e.inst);
    dying = null; e.dying = false; api.enemy = e; poiseT = 0; armourT = 0; openT = 0; firmT = 0; cutT = 9; api.poise = FOE.poise; api.attack = null; api.stats = freshStats();
    e.T = { ...e.T, turn: FOE.turn };
    skin.reset();
    const body = createBody(ctx, e, skin);
    B = {
      ctx, duel, e, body, skin, beam, rng, emit, offer, bound: 0, open: () => openT, torn() { api.stats.torn++; if (duel.tether.snap) duel.tether.snap(); }, lookAt: null, visor: null, tmp: V(), handAbove: V(),
      blade: { a: V(), b: V(), pa: V(), pb: V() },
      sockets: { eyes: V(), core: V(), handL: V(), handR: V(), elbowR: V() },
      opening(s) { openT = s; },
      begin(id) { api.stats.attacks.push({ id, tick: ctx.time.tick, dist: Math.hypot(ctx.player.position.x - e.position.x, ctx.player.position.z - e.position.z) }); B.brain.note(id); B.attacks.start(id); },
    };
    B.shards = createShards(ctx, duel, offer, ({ phase, ...x }) => emit(phase, x));
    B.attacks = createAttacks(B);
    B.brain = createBrain(ctx, duel, B);
    body.reset(); B.attacks.reset(); B.brain.reset(); guard.attach(B); bound = 0;
    body.onStep = (f, w, i) => emit('footfall', { position: V(f.x, f.y, f.z), level: w, foot: i });
    VOL = makeVolumes(e);
  }
  /** World points everybody reads. */
  function read(first) {
    const r = B.e.rig, b = B.blade, s = B.sockets;
    if (!first) { b.pa.copy(b.a); b.pb.copy(b.b); }
    r.localToWorld('hand_r', 0, -BLADE.from, 0, b.a); r.localToWorld('blade2', 0, -(BLADE.length - 1.02), -0.04, b.b);
    if (first) { b.pa.copy(b.a); b.pb.copy(b.b); }
    r.localToWorld('head', 0, 0.13, -0.21, s.eyes); r.localToWorld('chest', 0, 0.16, -0.3, s.core); r.localToWorld('hand_l', 0.05, -0.16, 0, s.handL); r.worldPos('hand_r', s.handR); r.worldPos('forearm_r', s.elbowR);
    r.localToWorld('hand_l', 0.12, -0.3, 0, B.handAbove);
    anchors.tip.copy(b.b); anchors.blade.copy(b.a); anchors.handL.copy(s.handL); anchors.handR.copy(s.handR); r.worldPos('head', anchors.head); anchors.visor.copy(s.eyes); r.worldPos('chest', anchors.chest); anchors.core.copy(s.core);
    if (first) volumes();
  }

  // ------------------------------------------------------------------ volumes
  let VOL = [];
  function makeVolumes(e) {
    const prof = e.tpl.profile;
    return VOLUMES.map(([name, bone, part]) => {
      const p = prof[bone], mid = p.r.slice(1, -1), at = (c) => { const v = mid.map((r) => r[c]).filter((x) => x > 0).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length * 0.6)] : 0.15; };
      return {
        name, part, bone, object: e.rig.b(bone),            // THREE.Bone: matrixWorld is current after every tick
        y0: p.y0, y1: p.y1, ax: p.ax, az: p.az,             // local axis: (ax * y, y, az * y), y from y0 to y1
        rx: (at(6) + at(18)) / 2, rz: (at(0) + at(12)) / 2, // radii of the ellipse across it (local x / z)
        a: V(), b: V(), profile: p,                         // world end points of the axis; measured radii [row][angle]
      };
    });
  }
  function volumes() {
    for (const v of VOL) { v.a.set(v.ax * v.y0, v.y0, v.az * v.y0).applyMatrix4(v.object.matrixWorld); v.b.set(v.ax * v.y1, v.y1, v.az * v.y1).applyMatrix4(v.object.matrixWorld); }
  }

  Object.assign(api, {
    ctrl, ATTACK_IDS,
    boot() {
      // both pooled bodies get the duellist's skeleton, blade and skin before anything is compiled
      const idle = { settle() {}, tick() {}, damage: () => ({ applied: 0, killed: false }) };
      const list = [ctx.ai.spawn('sentinel', FOE_START.position, { ctrl: idle }), ctx.ai.spawn('sentinel', FOE_START.position, { ctrl: idle })];
      for (const e of list) { refit(e.inst); skins.set(e.inst, createSkin(e.inst.mats[0])); }
      ctx.ai.clear();
      beam = createBeam(ctx);
      ctx.events.on(DEV.TETHER, (p) => { if (B && duel.active && p.phase === 'latch' && !dying) caught(); });
      ctx.events.on(DEV.RELEASE, (p) => { if (B && duel.active && p.ranged) B.brain.heardShot(); });
    },
    reset() {
      api.enemy = null; api.poise = FOE.poise; api.attack = null; api.stats = freshStats(); B = null; dying = null;
      if (beam) beam.clear();
      if (!duel.withFoe) return;
      const at = duel.foeAt || FOE_START;
      const e = ctx.ai.spawn('sentinel', at.position, { yaw: at.yaw, ctrl, tag: 'duel' });
      if (!e) throw new Error('duel: no sentinel body');
      e.health = e.maxHealth = FOE.health;
      e.hudReveal = false;
      // stage 2: a weak spot on the breast, not live yet
      api.weak = ctx.physics.addHitbox({ actor: e, part: 'weak', object: e.rig.b('chest'), radius: 0.17, height: 0, offset: V(0, 0.16, -0.28), surface: 'stone', enabled: false });
      e.hitboxes.push(api.weak);
      api.enemy = e;
    },
    /** The player's blade met a blow of ours: { attack, perfect, poise, position, direction }. */
    parried(p) {
      if (!B || dying) return;
      const dir = flat(V().subVectors(B.e.position, ctx.player.position));
      // whatever the tick has already shown of the swing, the steel was in the way: stone on steel, now
      if (p.position && B.attacks.id) { B.body.lock(p.position, B.attacks.early); read(false); B.blade.pa.copy(B.blade.a); B.blade.pb.copy(B.blade.b); volumes(); }
      api.poise = Math.max(0, api.poise - (p.poise || 0) * (firmT > 0 ? FOE.firm.share : 1)); poiseT = 0;
      if (api.poise <= 0) { stagger(dir); return; }
      if (!p.perfect) { B.attacks.react.parry(dir); return; }
      api.stats.interrupts++;
      B.attacks.react.recoil(dir); armourT = 0; openT = 0.8; B.brain.wait(0.95);
    },
    setBound(level) { bound = clamp(level || 0, 0, 1); },
    /** Start an attack at once, whatever the brain thinks. */
    force(id) { if (B && !dying) { B.body.end(); B.begin(id); } },
    react(kind, dir) { if (!B || dying) return; const d = flat(dir); if (kind === 'stagger') stagger(d); else B.attacks.react[kind](d); },
    /** Live capsules / ellipses, updated every tick (the same array and objects for the whole life of a body). */
    bodyVolumes() { return VOL; },
    /** Point on the stone: name of a volume, u 0 .. 1 from its lower to its upper end, angle round the axis (0 = front, + = his right), lift above the surface (m). */
    surface(name, u, angle, lift = 0, out = V()) {
      const v = VOL.find((x) => x.name === name); if (!v) return null;
      const p = v.profile, y = v.y0 + (v.y1 - v.y0) * u, row = clamp(u, 0, 1) * (p.rows - 1), r0 = Math.floor(row), r1 = Math.min(p.rows - 1, r0 + 1), fr = row - r0;
      const ca = (((angle / (Math.PI * 2)) % 1) + 1) % 1 * p.cols, c0 = Math.floor(ca) % p.cols, c1 = (c0 + 1) % p.cols, fc = ca - Math.floor(ca);
      const at = (r) => p.r[r][c0] * (1 - fc) + p.r[r][c1] * fc, R = at(r0) * (1 - fr) + at(r1) * fr + lift;
      return out.set(v.ax * y + Math.sin(angle) * R, y, v.az * y - Math.cos(angle) * R).applyMatrix4(v.object.matrixWorld);
    },
    beamState: () => beam && beam.state,
    frame() { if (dying && dying.gone !== undefined && B) B.skin.cool(ctx.time.t - dying.gone); if (beam) beam.frame(ctx.time.t); },
    stop() { if (B) { B.attacks.drop(); } if (beam) beam.clear(); api.enemy = null; B = null; },
    dispose() { if (beam) beam.dispose(); },
  });
  // live parts of the present body (null before the first start)
  for (const k of ['body', 'brain', 'attacks', 'shards', 'skin']) Object.defineProperty(api, k, { get: () => (B ? B[k] : null), enumerable: true });
  Object.defineProperty(api, 'dying', { get: () => !!dying, enumerable: true });
  return api;
}
export { buildFoeModel };
