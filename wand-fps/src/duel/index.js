// OWNER: duel/core. The duel mode 「전투 시연」 (docs/DUEL.md): two systems, 'duel' (between
// weapons and spells) and 'duelPost' (between vfx and hud), that own the ten duel modules, the
// life cycle, and the borrowed parts of the old game (weapons off, input map, movement tuning).
//
// Outside a duel boot both factories return inert objects: no module is created, so there is no
// mesh, material, light, collider or listener (checked by the playtest duel_oldmode_inert).
//
// Life cycle:   off ──start()──> ready ──(READY s)──> fight ──> won | lost
//                                  ^────────restart()────────────┘      stop() ──> off
//   start(opts)   take over the player and begin. opts: { ready (s until the foe acts, default
//                 READY), foe: false = no opponent, playerAt / foeAt: {position, yaw} }
//   restart(opts) same fight again from the opening positions (opts default to the last start)
//   stop()        give everything back
//
// Module contract: create<Name>(ctx, duel) -> { boot?, start?, reset?, update?, frame?, post?, stop?, dispose? }
//   boot()              once, all systems exist, before the boot prewarm. Create nothing after this.
//   start() / stop()    a duel begins / ends          reset()   opening state (every start and restart)
//   update(dtA, dt)     per tick; dtA = action time (slow * stop), dt = real SIM_DT
//   frame(frameDt)      per rendered frame (0 while paused), order below
//   post(frameDt)       per rendered frame after vfx, before tether / fx / ui frames

import * as THREE from 'three';
import { DEV } from './events.js';
import { MOVES } from './moves.js';
import { createClock } from './clock.js';
import { createDuelInput } from './input.js';
import { DUEL_START, FOE_START, ARENA } from './arena/boot.js';
import { createArena } from './arena/index.js';
import { createArms } from './arms/index.js';
import { createMotion } from './motion/index.js';
import { createCombat } from './combat/index.js';
import { createFoe } from './foe/index.js';
import { createTether } from './tether/index.js';
import { createFx } from './fx/index.js';
import { createSound } from './sound/index.js';
import { createUi } from './ui/index.js';
import { createBot } from './bot/index.js';

const READY = 1.4;                  // s between the opening and the foe's first move

/** Movement while a duel runs (ctx.player.tuning is patched on start and restored on stop). */
const TUNE = {
  walkSpeed: 6.2, sprintSpeed: 8.5, crouchSpeed: 3.2, backMul: 0.86, strafeMul: 0.95, adsMul: 1,
  groundAccel: 78, groundDecel: 58, sprintAccel: 34,
  airAccel: 16, jumpApex: 1.15,
  slide: { boost: 2.8, maxEntry: 11.6, minEntry: 4.5, duration: 0.8, endSpeed: 5.2, decel0: 2.2, decel1: 9, cooldown: 0.35 },
  mantle: { min: 9, max: -1, vaultMin: 9, vaultMax: -1 },          // nothing to climb: jump always jumps
  camera: { sprintStep: 2.55, sprintFov: 5, dashFov: 9, bobSprint: 0.034, landGain: 0.16 },
  health: { regenDelay: 5, regenRate: 12 },
  dash: { exitSpeedMax: 8.5, invulnTail: 0.06 },
};

function patch(target, values, undo) {
  for (const k in values) {
    if (values[k] !== null && typeof values[k] === 'object') patch(target[k], values[k], undo);
    else { undo.push([target, k, target[k]]); target[k] = values[k]; }
  }
}

export default function createDuel(ctx) {
  if (!ctx.duelBoot) return { name: 'duel', active: false, state: 'off', disabled: true, start() {}, stop() {}, restart() {} };

  ctx.flags.mission = false;
  const EV = ctx.EV;
  const DT = 1 / 120;

  const duel = {
    name: 'duel',
    timeDomain: 'real',
    active: false,
    state: 'off',                    // off | ready | fight | won | lost
    /** Seconds of real time in the current state / in the fight (stops at win or loss). */
    stateT: 0, fightT: 0, simT: 0, tick0: 0,      // simT: action time since the opening, summed from zero (the engine clock rounds differently in every bout); tick0: engine tick of the opening
    /** 0..1 multipliers every shake / every flash must honour (D5). Change through setOpts(). */
    opts: { shake: 1, flash: 1 },
    MOVES, ARENA,
    /** Action state: combat writes, everyone reads (DUEL.md §6). */
    act: {
      id: 'idle', serial: 0, t: 0, def: MOVES.idle, phase: 'idle', combo: 0, charge: 0, aim01: 0,
      dir: null, hitDone: false, queued: null,
    },
    /** Running totals of this fight (results screen, bot measurements). */
    tally: null,
    lastOpts: {},
  };

  const clock = duel.clock = createClock(ctx, duel);
  const input = duel.input = createDuelInput(ctx, duel);
  const mods = [];
  for (const [key, make] of [
    ['arena', createArena], ['arms', createArms], ['motion', createMotion], ['combat', createCombat], ['foe', createFoe],
    ['tether', createTether], ['fx', createFx], ['sound', createSound], ['ui', createUi], ['bot', createBot],
  ]) {
    const m = make(ctx, duel) || {};
    m.name = m.name || key;
    duel[key] = m;
    mods.push(m);
  }
  const all = (fn, ...a) => { for (const m of mods) if (m[fn]) m[fn](...a); };
  const { arena, arms, motion, combat, foe, tether, fx, sound, ui, bot } = duel;

  // ------------------------------------------------------------------ state
  const freshTally = () => ({ hits: 0, damage: 0, parries: 0, perfect: 0, dashes: 0, lances: 0, tethers: 0, hurt: 0, taken: 0 });
  duel.tally = freshTally();

  function setState(s) {
    const prev = duel.state;
    if (prev === s) return;
    duel.state = s; duel.stateT = 0;
    ctx.events.emit(DEV.STATE, { state: s, prev });
  }

  // ------------------------------------------------------------------ borrowed parts of the old game
  let undo = null, camBase = null;
  const oldVm = [];                  // hidden viewmodel objects of the wand game

  /** Wands and old hands off. Runs at boot (so they are never even compiled); stop() turns them back on. */
  function weaponsOff() {
    const W = ctx.weapons, P = ctx.player;
    if (!W || W.disabled) return;
    W.disabled = true;
    const vm = W.viewmodel;
    const hide = (o) => { if (!o.isLight && o.visible) { o.visible = false; oldVm.push(o); } };
    // the rig group itself stays: it holds the fixed vm:tip light (R3)
    for (const c of vm.rig.children) hide(c);
    for (const c of ctx.render.viewmodel.scene.children) if (c.name === 'vm:sprites') hide(c);
    P.viewPunch.pitch = P.viewPunch.yaw = P.viewPunch.roll = 0;
    P.fovScale = 1; P.speedScale = 1; W.ads = 0;
    const f = ctx.render.fx;
    f.ads = 0; f.flash = 0; f.blink = 0; f.ward = 0;
  }
  /**
   * Alpha of the hand pass = how much of a pixel is hand or sword (render/shaders.js: no occlusion, scope blur,
   * refraction or colour fringe there). Light drawn over the picture covers nothing: without this the square the
   * reticle is drawn on counted as hand from corner to corner.
   */
  function lightCoversNothing() {
    ctx.render.viewmodel.scene.traverse((o) => {
      for (const m of [].concat(o.material || [])) if (/^duel/.test(m.name) && m.blending === THREE.AdditiveBlending) {
        Object.assign(m, { blending: THREE.CustomBlending, blendSrc: m.premultipliedAlpha ? THREE.OneFactor : THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
      }
    });
  }
  function weaponsOn() {
    const W = ctx.weapons, P = ctx.player;
    if (!W || !W.disabled) return;
    W.disabled = false;
    for (const o of oldVm) o.visible = true;
    oldVm.length = 0;
    P.viewPunch.pitch = P.viewPunch.yaw = P.viewPunch.roll = 0;
    P.fovScale = 1; P.speedScale = 1;
    W.viewmodel.setWeapon(W.id, true);
    W.refill();
  }

  function applyOpts() {
    if (!undo) return;
    const C = ctx.player.tuning.camera, k = duel.opts.shake;
    for (const n in camBase) C[n] = camBase[n] * k;
  }
  duel.setOpts = (o) => { Object.assign(duel.opts, o); applyOpts(); };

  function takeOver() {
    const P = ctx.player;
    weaponsOff();
    input.bind();
    undo = [];
    patch(P.tuning, TUNE, undo);
    const C = P.tuning.camera;
    camBase = { shakeYaw: C.shakeYaw, shakePitch: C.shakePitch, shakeRoll: C.shakeRoll, shakePos: C.shakePos };
    for (const n in camBase) undo.push([C, n, camBase[n]]);
    applyOpts();
    P.freeAttack = true; P.autoSprint = true; P.adsSlow = false;
    P.timeDomain = 'view';           // hit-stop never freezes the view or the legs
    if (ctx.audio && ctx.audio.director) ctx.audio.director.mute = sound.muted || null;
  }
  function giveBack() {
    const P = ctx.player;
    for (let i = undo.length - 1; i >= 0; i--) { const [o, k, v] = undo[i]; o[k] = v; }
    undo = null; camBase = null;
    P.freeAttack = false; P.autoSprint = false; P.adsSlow = true;
    delete P.timeDomain; P.shakeT = null;
    P.viewPunch.pitch = P.viewPunch.yaw = P.viewPunch.roll = 0;
    P.fovScale = 1; P.speedScale = 1;
    if (ctx.audio && ctx.audio.director) ctx.audio.director.mute = null;
    input.unbind();
    weaponsOn();
  }

  // ------------------------------------------------------------------ life cycle
  function opening(opts) {
    const at = opts.playerAt || DUEL_START;
    clock.reset();
    input.flush();
    ctx.spells.clear();
    ctx.ai.clear();
    ctx.physics.clearRagdolls();
    ctx.player.respawn(at.position.clone(), at.yaw || 0, at.pitch || 0);
    ctx.player.viewPunch.pitch = ctx.player.viewPunch.yaw = ctx.player.viewPunch.roll = 0;
    ctx.player.fovScale = 1; ctx.render.camera.fov = ctx.player.baseFov; ctx.render.camera.updateProjectionMatrix();
    ctx.player.bob.phase = 0; ctx.player.sinceSprint = 99; ctx.player.shakeT = 0; duel.simT = 0; duel.tick0 = ctx.time.tick;       // the same duel again: not one step of the last one is left in the hands
    Object.assign(duel.act, { id: 'idle', serial: duel.act.serial + 1, t: 0, def: MOVES.idle, phase: 'idle', combo: 0, charge: 0, aim01: 0, dir: null, hitDone: false, queued: null });
    duel.tally = freshTally();
    duel.fightT = 0;
    duel.readyFor = opts.ready !== undefined ? opts.ready : READY;
    duel.foeAt = opts.foeAt || FOE_START;
    duel.withFoe = opts.foe !== false;
    all('reset');
    setState('ready');
    if (duel.readyFor <= 0) setState('fight');
  }

  function begin(opts = {}) {
    if (duel.active) { api.restart(opts); return; }
    duel.active = true;
    duel.lastOpts = opts;
    takeOver();
    all('start');
    opening(opts);
  }

  const api = duel;
  api.start = (opts) => {
    // Game.boot() calls every system's start() once: that is the modules' boot(), not a duel
    if (ctx.game && ctx.game.status === 'booting') { weaponsOff(); all('boot'); lightCoversNothing(); subscribe(); return; }
    begin(opts);
  };
  api.restart = (opts) => {
    if (!duel.active) { begin(opts); return; }
    if (opts) duel.lastOpts = opts;
    opening(duel.lastOpts);
  };
  api.stop = () => {
    if (!duel.active) return;
    setState('off');
    for (let i = mods.length - 1; i >= 0; i--) if (mods[i].stop) mods[i].stop();
    clock.reset();
    ctx.spells.clear();
    ctx.ai.clear();
    giveBack();
    duel.active = false;
  };
  api.win = () => { if (duel.state === 'fight' || duel.state === 'ready') setState('won'); };
  api.lose = () => { if (duel.state === 'fight' || duel.state === 'ready') setState('lost'); };
  /** The player may act (not dead, not in a menu, duel running). */
  Object.defineProperty(api, 'canAct', { get: () => duel.active && duel.state !== 'lost' && ctx.player.alive, enumerable: true });
  /** The foe may act. */
  Object.defineProperty(api, 'foeAwake', { get: () => duel.active && duel.state === 'fight', enumerable: true });

  function subscribe() {
    const on = (t, fn) => ctx.events.on(t, (p) => { if (duel.active) fn(p || {}); });
    on(EV.ENEMY_DEATH, (p) => { if (foe.enemy && p.enemy === foe.enemy) api.win(); });
    on(EV.PLAYER_DEATH, () => api.lose());
    on(DEV.HIT, (p) => { duel.tally.hits++; duel.tally.damage += p.amount || 0; });
    on(DEV.PARRY, (p) => { duel.tally.parries++; if (p.perfect) duel.tally.perfect++; });
    on(DEV.DASH, () => { duel.tally.dashes++; });
    on(DEV.LANCE, (p) => { if (p.phase === 'fire') duel.tally.lances++; });
    on(DEV.TETHER, (p) => { if (p.phase === 'latch') duel.tally.tethers++; });
    on(EV.PLAYER_DAMAGED, (p) => { duel.tally.hurt++; duel.tally.taken += p.amount || 0; });
  }

  // ------------------------------------------------------------------ per tick (real-time domain)
  api.update = (dt) => {
    if (!duel.active) return;
    clock.tick();
    input.tick();
    const dtA = clock.dtA;
    duel.stateT += dt; duel.simT += dtA; ctx.player.shakeT = duel.simT;
    if (duel.state === 'fight') duel.fightT += dt;
    if (duel.state === 'ready' && duel.stateT >= duel.readyFor) setState('fight');
    if (arena.update) arena.update(dtA, dt);
    if (combat.update) combat.update(dtA, dt);
    if (tether.update) tether.update(dtA, dt);
    if (motion.update) motion.update(dtA, dt);
    if (arms.update) arms.update(dtA, dt);
    if (foe.update) foe.update(dtA, dt);       // after-tick bookkeeping; its brain runs in the ai system
    if (fx.update) fx.update(dtA, dt);
    if (sound.update) sound.update(dtA, dt);
    if (ui.update) ui.update(dtA, dt);
    if (bot.update) bot.update(dtA, dt);
  };

  // ------------------------------------------------------------------ per frame, after player.preRender (camera final)
  const frameDtOf = (f) => (ctx.game.paused ? 0 : f);
  api.preRender = (frameDt) => {
    if (!duel.active) return;
    const f = frameDtOf(frameDt);
    if (arena.frame) arena.frame(f);
    if (motion.frame) motion.frame(f);
    if (arms.apply) arms.apply(motion.pose);
    if (arms.frame) arms.frame(f);
    if (combat.frame) combat.frame(f);
    if (foe.frame) foe.frame(f);
  };
  /** Called by the duelPost system: after vfx.preRender, before hud. Only fx writes ctx.render.fx. */
  api.postRenderSetup = (frameDt) => {
    if (!duel.active) return;
    const f = frameDtOf(frameDt);
    all('post', f);
    if (tether.frame) tether.frame(f);
    if (fx.frame) fx.frame(f);
    if (sound.frame) sound.frame(f);
    if (ui.frame) ui.frame(f);
    if (bot.frame) bot.frame(f);
  };
  api.dispose = () => { api.stop(); all('dispose'); };
  return api;
}

/** Second system: the frame work that has to follow vfx (its pools and fx.distortions are reset there). */
export function duelPost(ctx) {
  if (!ctx.duelBoot) return { name: 'duelPost', disabled: true };
  return { name: 'duelPost', preRender(frameDt) { ctx.duel.postRenderSetup(frameDt); } };
}
