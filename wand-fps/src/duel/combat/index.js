// OWNER: duel/combat. The action state machine: one action at a time in duel.act, driven by the
// numbers of moves.js. A press changes duel.act on the tick it is sampled whenever the cancel rules
// allow it, otherwise it waits in the input buffer (0.18 s) and fires on the first tick that does.
//
//   index.js  input -> actions, parry, lance aim and charge, tether, blows given and taken
//   sweep.js  where a melee blow lands          body.js   steps, bodies never overlap
//   dash.js   speed and way of the flash step, where it cuts
//   shots.js  sword-light, lance, returned stones          stones.js   the line of his stones, where steel takes them
//   reach.js  per frame: the drawn blade is brought onto the contact (arm and sword only)
//
// Everything that hurts goes through two doors:
//   strike(...)      player -> foe: ctx.spells.dealDamage, then DEV.HIT in the same tick
//   incoming(blow)   foe -> player: { parried, perfect, dodged, hit, applied, result, chain }
//                    blow = { attack, source: 'melee'|'shard'|'beam', damage, position, direction (the way
//                    it travels), attacker?, parryable?, shard?: { position: Vector3 } }
//                    A perfect parry of a shard sends it back: with `shard` given this module moves that
//                    very object (shard.returned, then shard.spent), otherwise fx draws the record in `shots`.
//   receive(blow)    the same, answering only with result: 'perfect' | 'parry' | 'dodge' | 'hit' | 'none'
//
// duel.act beside the contract (DUEL.md §6): variant 'lunge' | 'riposte' (thrust out of a dash / a perfect
// parry), 'pass' | 'charge' (dash), side (dash: +1 he goes by on the right, -1 on the left, 0 nobody) and
// cutT (dash: action time at which the blade reaches him), ranged (sword-light instead of the blade), hitT (action time of the contact), name
// (flourish), perfect (parry_hit), total (when an action has its own length), strain (tether writes it), fatal (the last blow).
import * as THREE from 'three';
import { EV } from '../../engine/events.js';
import { DEV } from '../events.js';
import { MOVES, COMBO, MELEE, SLOWMO, COMBO_MEMORY, FINISHER, cutRoll } from '../moves.js';
import { createBody } from './body.js';
import { createSweep } from './sweep.js';
import { createShots } from './shots.js';
import { createDash, STOP } from './dash.js';
import { createStones } from './stones.js';
import { createReach } from './reach.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const RAD = Math.PI / 180, HZ = 120;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (x) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
const ATTACKS = new Set(COMBO);
const FREE = new Set(['idle', 'flourish', 'salute', 'hurt']);      // yield to every press at tick 0
const GUARD = new Set(['parry', 'parry_hit', 'dash']);             // the dance is held in mind while these run
const EPS = 1e-9;
/** s of action time at which each last blow is held, stretched out, until he has fallen apart (before motion's `linkAt`). */
const STAND = { slash1: 0.19, slash2: 0.19, thrust: 0.125, lance_fire: 0.2, parry_hit: 0.2, dash: 0.2 };
const BEAM = { hold: 0.04, slow: 0.27, gap: 0.3, parts: 3 };               // s of the hurt pose kept while the beam lasts; longest pause between its packets; a packet hurts in this many parts
const LEAD = 0.062;                                                // s before a contact in which the arm goes to it

export function createCombat(ctx, duel) {
  const { act, clock, input } = duel;
  const P = ctx.player, T = ctx.time;
  const emit = (t, p) => ctx.events.emit(t, p);
  const anchors = () => duel.arms.anchors;
  const foeOf = () => (duel.foe.enemy && duel.foe.enemy.alive ? duel.foe.enemy : null);
  const secs = (ticks) => ticks / HZ;
  const NEVER = -1e9;

  const body = createBody(ctx, duel, foeOf);
  const sweep = createSweep(ctx, foeOf);
  const shots = createShots(ctx, duel, foeOf, strike);
  const dash = createDash(ctx, duel, foeOf, body);
  const stones = createStones(ctx, duel);
  const reach = createReach(ctx, duel);

  const fresh = () => ({
    combo: 0, comboT: 99,                    // next step of the dance, action seconds since the last one was over
    dashReady: 0, dashEnd: NEVER, lunged: true, grazed: false, dashMode: 'free', rush: 1,   // real ticks; rush: length of the running dash / a full one
    parryPress: NEVER, freshPress: true, full01: true, guard: 0,   // full01: the running guard has its perfect window
    volleyUntil: NEVER, volleyPerfect: false, riposteUntil: NEVER,
    slowDash: true, slowAir: false,          // slow motion already spent on this dash / this jump
    pips: 0, full: false, armed: false, wantFire: false, fromCharge: false,
    tetherReady: 0, tetherT: 0, bound: false,
    walled: false, closed: false, flourishI: 0, saluted: false, thrown: false,
    halt: -1,                                // action time at which the running dash came to its end early
    touch: null,                             // the contact the steel is on: { at, left (s), aim }
    last: null,                              // serial of the act that killed him: held until he has fallen apart
    meet: null,                              // the stone taken on this tick: { shard, at }
    beam: { left: 0, dot: null, on: false }, // he stands in the beam
    foe: { phase: null, t: 0, duration: 0 },
  });
  let S = fresh();
  let sens = { base: 0, wrote: -1 };         // mouse sensitivity as the player set it / as we last wrote it

  // ------------------------------------------------------------------ aiming
  /** Eye ray without camera recoil: what the crosshair meant when the key went down. */
  function aimRay() { return { origin: P.eye.clone(), direction: P.forward(V()) }; }
  const slowOf = (reason) => clock.slowing && clock.reason === reason;

  // ------------------------------------------------------------------ actions
  function begin(id, extra = null) {
    const prev = act.id, def = MOVES[id];
    if (prev === 'lance_aim' && id !== 'lance_fire') {
      emit(DEV.LANCE, { phase: 'cancel', charge: act.charge, from: anchors().tip.clone(), to: null, hits: [] });
      if (slowOf('lance')) clock.cancelSlow();
    }
    if (prev === 'tether') letGo();
    act.id = id; act.def = def; act.serial++; act.t = 0; act.phase = id === 'idle' ? 'idle' : def.windup > 0 ? 'windup' : 'active';
    act.hitDone = false; act.hitT = -1; act.queued = null; act.dir = null; act.name = null;
    act.variant = null; act.ranged = false; act.perfect = false; act.total = undefined; act.strain = 0; act.fatal = false; act.side = 0; act.cutT = -1;
    S.walled = S.closed = S.thrown = false; S.halt = -1;
    if (id !== 'lance_aim' && id !== 'lance_fire') act.charge = 0;
    if (extra) Object.assign(act, extra);
    emit(DEV.ACTION, { id, serial: act.serial, def, combo: act.combo, variant: act.variant, prev });
  }
  const idle = () => { if (act.id !== 'idle') begin('idle'); act.phase = 'idle'; };
  const release = (id, position, direction, charge = 0, ranged = false) =>
    emit(DEV.RELEASE, { id, serial: act.serial, position: position.clone(), direction: direction.clone(), charge, ranged, variant: act.variant });

  function startAttack() {
    input.consume('d_attack');
    let i = S.comboT <= COMBO_MEMORY ? S.combo : 0, variant = null;
    if (T.tick <= S.riposteUntil) { i = 2; variant = 'riposte'; }
    else if (!S.lunged && secs(T.tick - S.dashEnd) <= FINISHER.dash) { i = 2; variant = 'lunge'; }
    S.riposteUntil = NEVER; S.lunged = true;
    act.combo = i;
    if (variant === 'riposte' && slowOf('parry')) clock.cancelSlow(0.08);     // the answer lets time go again: slow draw, fast thrust
    begin(COMBO[i], { variant });
    S.combo = (i + 1) % COMBO.length; S.comboT = 0;
    if (!P.dashing) body.stepIn(act.def);
  }

  function startParry(full = true) {
    input.consume('d_parry');
    begin('parry');
    S.full01 = full; S.guard = full ? MOVES.parry.active[1] : MOVES.parry.stale;
    release('parry', anchors().guard, P.forward(V()));
  }

  /** The foe's blow is in the air, or about to be. */
  function striking() {
    const f = S.foe, age = T.t - f.t;
    return f.phase === 'strike' ? age < Math.max(0.6, f.duration || 0) : f.phase === 'tell' && age < f.duration + 0.1 && age > f.duration - 0.22;
  }
  function startDash() {
    input.consume('d_dash');
    const def = MOVES.dash, wish = body.wish() || P.forward(V()).setY(0).normalize();
    const swing = striking(), plan = dash.plan(wish, body.planCharge(wish, swing), swing), from = P.position.clone();
    if (clock.slowing) clock.cancelSlow();                          // a dash is never slow
    if (!dash.start()) return false;
    body.stopGlide();
    S.dashReady = T.tick + Math.round(def.cooldown * HZ);
    S.dashEnd = T.tick; S.lunged = false; S.slowDash = false; S.grazed = false; S.dashMode = plan.mode; S.rush = Math.min(1, plan.time / def.time);
    begin('dash', { dir: plan.look, variant: plan.mode === 'free' ? null : plan.mode, side: plan.side, cutT: plan.cutT });
    emit(DEV.DASH, { from, to: plan.to, direction: plan.dir.clone(), mode: plan.mode });
    release('dash', from, plan.dir);
    return true;
  }

  function startAim() {
    input.consume('d_aim');
    if (!input.held('d_attack')) input.consume('d_attack');         // an older click meant the sword, not a shot
    begin('lance_aim', { phase: 'hold', charge: 0 });
    S.pips = 0; S.full = false; S.armed = input.held('d_attack'); S.wantFire = false;
    emit(DEV.LANCE, { phase: 'aim', charge: 0, from: anchors().tip.clone(), to: null, hits: [] });
    const dashed = !S.slowDash && secs(T.tick - S.dashEnd) <= SLOWMO.lanceWindow, flying = !P.grounded && !S.slowAir;
    if (dashed || flying) {
      S.slowDash = true; if (!P.grounded) S.slowAir = true;
      clock.slow(SLOWMO.lanceK, SLOWMO.lanceTime, 'lance');
    }
  }

  function fireLance() {
    const c = act.charge, def = MOVES.lance_fire, ray = aimRay(), from = anchors().tip.clone();
    begin('lance_fire', { charge: c, dir: ray.direction.clone() });
    S.wantFire = S.armed = false;
    const s = shots.lance(act, ray.direction, c, from);
    const h = ctx.physics.sphereCast(ray.origin, ray.direction, def.radius, s.range, { team: 'player', statics: false });
    release('lance_fire', from, ray.direction, c, true);
    emit(DEV.LANCE, { phase: 'fire', charge: c, from, to: s.to.clone(), hits: h ? [h.point.clone()] : [], serial: act.serial, direction: ray.direction.clone() });
  }

  function startTether() { input.consume('d_tether'); begin('tether'); S.tetherT = 0; S.bound = false; }
  /** The streams end when the hands do something else. */
  function letGo() {
    if (duel.tether.state !== 'idle') duel.tether.release();
    S.tetherReady = T.tick + Math.round(MOVES.tether.cooldown * HZ); S.bound = false;
  }
  /** Who the streams go for: the living foe near enough to the crosshair, in range and in sight. */
  function tetherTarget(ray) {
    const e = foeOf(), def = MOVES.tether;
    if (!e) return null;
    const to = e.getAimPoint(V()).sub(ray.origin), d = to.length();
    const wide = def.coneDeg * RAD + Math.atan2(0.5, d);            // his own width counts as being on him
    return d <= def.range && to.angleTo(ray.direction) <= wide && ctx.physics.lineOfSight(ray.origin, e.getAimPoint(V())) ? e : null;
  }

  /** The key's own flourishes. Those that grow out of an attack by themselves are motion's (motion/links.js), not actions. */
  function startFlourish(pick = null) {
    input.consume('d_flourish');
    const M = duel.motion, names = M.FLOURISHES || ['wrist'], name = pick || names[S.flourishI++ % names.length];
    begin('flourish', { name, total: M.FLOURISH_TIME && M.FLOURISH_TIME[name] });
    emit(DEV.FLOURISH, { name, serial: act.serial, auto: false });
  }

  // ------------------------------------------------------------------ blows given
  /** Damage the foe and tell everyone in the same tick. */
  function strike(target, h, dir, { id, serial = act.serial, amount, poise, strength, ranged = false, charge = 0, exit = null, variant = null }) {
    const position = h.point.clone(), direction = dir.clone(), normal = h.normal.clone(), part = h.part || 'body';
    S.met = null;
    const info = { part, kind: id, position, direction, normal, attacker: P, sourcePosition: P.eye.clone(), multiplied: true, poise, strength, hitbox: h.hitbox || null, charge, variant };
    const r = ctx.spells.dealDamage(target, amount, info);
    if (r.applied > 0 || r.killed) {
      const blocked = !!info.blocked;                              // his blade was in the way (foe/guard.js): the blow is met there
      // a thrust is met on his blade only where the arm can take the point to; is that blade somewhere else, on what the point has struck
      if (blocked && (id !== 'thrust' || ranged || info.at.clone().sub(P.eye).angleTo(P.forward(V())) < STAB.turn)) position.copy(info.at);
      S.met = position.clone();
      emit(DEV.HIT, {
        id, serial, target, part: blocked ? 'blade' : part, blocked, position: position.clone(), normal: normal.clone(), direction: direction.clone(), amount: r.applied,
        strength, weak: !!info.weak, killed: r.killed, ranged, charge, exit: exit ? exit.clone() : null, variant,
      });
    }
    if (r.killed) { clock.slow(SLOWMO.killK, SLOWMO.killTime, 'kill'); S.last = act.serial; }
    return r;
  }

  function runAttack(was, t) {
    const def = act.def, [a, b] = def.active;
    S.comboT = 0;
    act.phase = t < a ? 'windup' : t <= b ? 'active' : 'recover';
    if (t < a - EPS) return;
    const first = was < a - EPS;
    if (first) {
      act.ranged = !sweep.reaches(def);
      act.dir = P.forward(V());
      if (!act.ranged || !def.sweep) release(act.id, anchors().tip, act.dir, 0, act.ranged);
      if (act.ranged && !def.sweep && sweep.clear(1.8)) shots.swordLight(act, sweep.basis());
    }
    if (act.ranged && def.sweep && !S.thrown && t >= def.sweep[1][0] - EPS) {      // the light of a cut comes off the edge where it crosses the middle, not before
      S.thrown = true; act.dir = P.forward(V());
      release(act.id, anchors().tip, act.dir, 0, true);
      if (sweep.clear(1.8)) shots.swordLight(act, sweep.basis());
    }
    if (was <= b && !act.ranged && !act.hitDone) {
      const m = sweep.query(def, first ? 0 : was, t);
      if (m) {
        act.hitDone = true; act.hitT = t;
        const r = strike(m.h.actor, m.h, m.dir, { id: act.id, amount: def.dmg, poise: def.poise, strength: def.heavy, variant: act.variant });
        if (def.stab) touch(S.met || m.h.point, 0.05, { u: 1, turn: STAB.turn, hand: STAB.hand, whole: true });
        if (r.applied > 0) clock.stop(r.killed ? Math.max(def.stop, MOVES.lance_fire.stopFull) : def.stop);
      }
    }
    if (was <= b && !S.walled) {
      const w = sweep.wall(def, first ? 0 : was, t);
      if (w) { S.walled = true; emit(DEV.WALL, { id: act.id, serial: act.serial, position: w.point.clone(), normal: w.normal.clone(), direction: P.forward(V()), surface: w.surface, ranged: false, charge: 0 }); }
    }
    if (t > b && !S.closed) {
      S.closed = true;
      if (!act.ranged && !act.hitDone && !S.walled) {
        const ray = aimRay();
        emit(DEV.WHIFF, { id: act.id, serial: act.serial, position: ray.origin.addScaledVector(ray.direction, MELEE.blade), normal: null, surface: null });
      }
    }
  }

  /**
   * Dashing beside him the blade is drawn across his near side as he slides through its reach; dashing at him
   * the point is held out and meets him where the dash ends. `ended`: the body stopped on this tick.
   */
  function runDash(t, ended) {
    const def = act.def, charge = S.dashMode === 'charge', e = foeOf();
    if (P.dashing) S.dashEnd = T.tick;
    if (ended && t < def.active[1] - 0.02) {                        // against him, or against a wall: the rush is over here
      S.halt = t; S.rush = Math.min(S.rush, t / def.time); act.total = t + 0.2;
      if (charge) reach.kick(0.05, -0.012, 0.1); else reach.kick(0.045, 0.006, 0.12);
    }
    act.phase = t <= def.active[1] && S.halt < 0 ? 'active' : 'recover';
    // the reaching arm has nothing left to reach for; stopped at the very start it first has to get out of whatever it was doing
    if (!charge && S.halt >= 0 && act.t < def.active[1]) act.t = Math.min(def.active[1], act.t + 0.02 * Math.min(1, act.t / 0.05));
    if (!e || S.grazed || !dash.run.cut && !charge) return;
    let h = null;
    if (charge) { if (ended || (S.halt < 0 && t > act.cutT + 0.02)) h = pointed(MELEE.gap + 0.35); if (h && h.point.clone().sub(P.eye).angleTo(P.forward(V())) > POINT.turn) h = null; } else if (t >= act.cutT - 0.026 && t <= act.cutT + 0.035) { h = dash.cutNow(t >= act.cutT - EPS); if (h && t < act.cutT - EPS && reach.away(h.point, CUT.lo, CUT.hi) > CUT.turn * 0.8) h = null; }     // early: only when the arm is there
    if (!h) return;
    S.grazed = true; act.hitDone = true; act.hitT = t;
    const way = V().copy(charge ? act.dir : dash.run.dir || act.dir);
    strike(e, h, way, { id: 'dash', amount: def.dmg, poise: def.poise, strength: def.heavy, variant: act.variant });
    touch(S.met || h.point, charge ? 0.03 : 0.018, charge ? POINT : CUT);
  }
  /** What the point of a charge meets: him, on the line from the eye to his breast, no farther than `most` from the eye. */
  function pointed(most, eye = P.eye) {
    const e = foeOf(); if (!e) return null;
    const to = e.getAimPoint(V()).sub(eye), h = to.length() < most + 0.6 ? ctx.physics.sphereCast(eye, to.normalize(), 0.05, most + 0.4, { team: 'player', statics: false }) : null;
    return h && h.actor === e ? h : null;
  }

  function runAim(dt) {
    const def = act.def, ready = act.aim01 >= MOVES.lance_fire.minAim - EPS;
    act.phase = 'hold';
    if (input.buffered('d_attack')) { input.consume('d_attack'); S.armed = true; }
    if (S.armed && input.held('d_attack')) {
      if (ready) {
        const c0 = act.charge, tell = (phase, from) => emit(DEV.LANCE, { phase, charge: act.charge, from: from.clone(), to: null, hits: [], pip: S.pips });
        if (c0 === 0) tell('charge', anchors().base);
        act.charge = Math.min(1, c0 + dt / def.chargeTime);
        const pip = Math.floor(act.charge * def.pips + 1e-6);
        while (pip > S.pips) { S.pips++; tell('pip', V().lerpVectors(anchors().base, anchors().tip, S.pips / (def.pips + 1))); }
        if (act.charge >= 1 && !S.full) { S.full = true; tell('full', anchors().tip); }
      }
    } else if (S.armed) S.wantFire = true;
    if (S.wantFire && ready) { fireLance(); return; }
    if (!input.held('d_aim') && !S.wantFire) idle();
  }

  function runTether(was, t, dtA) {
    const def = act.def, X = duel.tether;
    if (was < def.windup && t >= def.windup) {
      const ray = aimRay();
      act.dir = ray.direction.clone();
      release('tether', anchors().palmL, ray.direction, 0, true);
      X.cast(ray.origin, ray.direction, tetherTarget(ray));
    }
    if (t < def.windup) { act.phase = 'windup'; return; }
    if (X.state === 'idle') {                                       // not cast yet, missed, or over
      if (S.bound) { S.bound = false; idle(); return; }
      act.phase = 'recover';
      if (t >= def.total) idle();
      return;
    }
    S.bound = true;
    act.phase = X.state === 'reach' ? 'active' : 'hold';
    if (act.phase === 'hold') { S.tetherT += dtA; if (S.tetherT >= def.hold) X.release(); }
  }

  // ------------------------------------------------------------------ the steel goes to the contact (reach.js)
  const STAB = { turn: 15 * RAD, hand: 0.05 }, POINT = { u: 1, turn: 24 * RAD, hand: 0.06, whole: true }, CUT = { lo: 0.35, hi: 0.92, turn: 60 * RAD, hand: 0.05, out: 0.055 }, FORTE = { u: stones.FORTE, turn: 58 * RAD, hand: 0.27, depth: true };
  const ASIDE = { lo: 0.18, hi: 0.8, turn: 42 * RAD, hand: 0.12 };            // a stone that comes during a blow: whatever part of the steel is nearest goes there
  /** The steel is on `at`: it stays there for `left` seconds of action time, then goes back to the clip. */
  function touch(at, left, aim) { S.touch = { at: at.clone(), left, aim }; reach.aim({ at, w: 1, ...aim }); }
  /** Every tick, last: name the place the blade has to be, if there is one. */
  function place(dtA) {
    const t = act.t, near = (at) => smooth((t - (at - LEAD)) / (LEAD - 0.017));             // all of the way two ticks before
    if (S.touch) {
      reach.aim({ at: S.touch.at, w: 1, ...S.touch.aim });
      if ((S.touch.left -= dtA) <= 0) S.touch = null;
      return;
    }
    const guard = act.id === 'parry' && t <= S.guard + EPS;
    if (guard || T.t <= S.volleyUntil) {
      const n = stones.next(LEAD);
      if (n && (!guard || t + n.t <= S.guard + 0.02)) { reach.aim({ at: n.at, w: smooth((LEAD - n.t) / (LEAD - 0.017)) * (guard ? smooth(t / 0.025) : 1), ...(ATTACKS.has(act.id) ? ASIDE : FORTE) }); return; }
    }
    if (act.id === 'thrust' && !act.hitDone && !act.ranged && t < act.def.active[1]) {
      const m = sweep.find(act.def);
      if (m) reach.aim({ at: m.h.point, w: near(act.def.active[0]), u: 1, whole: true, ...STAB });
    } else if (act.id === 'dash' && !S.grazed && S.halt < 0 && act.cutT > 0 && t <= act.cutT + 0.03) {
      if (S.dashMode === 'charge') {
        const e = foeOf(), eye = e ? V().subVectors(P.eye, e.position).setY(0).setLength(MELEE.gap).add(e.position).setY(P.eye.y) : null, h = e && pointed(MELEE.gap + 0.35, eye);
        if (h) reach.aim({ at: h.point, w: near(act.cutT), ...POINT });
      } else if (dash.run.cut) {
        const h = dash.flank(dash.run.cut.eye);
        if (h) dash.run.cut.at.copy(h.point);
        reach.aim({ at: dash.run.cut.at, w: near(act.cutT), ...CUT });
      }
    }
  }

  // ------------------------------------------------------------------ standing: in the beam, and after the last blow
  /** He stands in the beam: one flinch, then the forte before the breast for as long as it lasts, then out of it within 0.2 s. */
  function runBeam(dtA) {
    const B = S.beam;
    if (B.dot) {                                                    // the rest of the packet, evenly
      B.dot.t += dtA;
      while (B.dot && B.dot.t >= B.dot.every - EPS) {
        B.dot.t -= B.dot.every; const { b, part } = B.dot;
        if (--B.dot.n <= 0) B.dot = null;
        if (B.left > 0 && P.alive && !P.invulnerable && duel.state !== 'won') wound({ ...b, position: P.getAimPoint(V()) }, part);
      }
    }
    if (B.left > 0) { B.left -= dtA; P.shake = Math.max(P.shake, 0.2); }
    B.on = B.left > 0 && act.id === 'hurt' && !act.fatal;
    reach.brace(B.on ? 1 : 0);
  }
  /** The last blow has landed: the arm stays where it is until he has fallen apart. */
  const standing = () => S.last !== null && act.serial === S.last && STAND[act.id] !== undefined && (duel.state === 'fight' || duel.state === 'ready');

  function run(dtA, dt, ended) {
    const was = act.t;
    act.t += dtA;
    if (act.id === 'hurt' && S.beam.left > 0 && !act.fatal) act.t = Math.min(was + dtA * BEAM.slow, Math.max(was, BEAM.hold));
    if (standing()) act.t = Math.min(act.t, Math.max(was, STAND[act.id]));
    reach.hold(standing() ? 1 : 0);
    const t = act.t, def = act.def;
    if (ATTACKS.has(act.id)) runAttack(was, t);
    else if (act.id === 'dash') runDash(t, ended);
    else if (act.id === 'lance_aim') { runAim(dt); return; }
    else if (act.id === 'tether') { runTether(was, t, dtA); return; }
    else if (act.id !== 'idle') act.phase = t < (act.id === 'parry' ? S.guard : def.next || 0) ? 'active' : 'recover';
    if (act.id === 'idle' || act.fatal || standing()) return;
    if (t >= (act.total !== undefined ? act.total : def.total)) idle();
  }
  // ------------------------------------------------------------------ input
  const deny = (action, ready) => emit(DEV.DENY, { action, left: Math.max(0, secs(ready - T.tick)) });

  /** What the keys may start this tick. */
  function takeInput() {
    if (input.pressed('d_parry')) {
      const since = secs(T.tick - S.parryPress);
      S.parryPress = T.tick;
      if (act.id === 'parry' && act.t < MOVES.parry.next - EPS) input.consume('d_parry');            // hammering: not even remembered
      else S.freshPress = since >= MOVES.parry.fresh - EPS;
    }
    if (input.pressed('d_dash') && T.tick < S.dashReady) deny('dash', S.dashReady);
    if (input.pressed('d_tether') && T.tick < S.tetherReady) deny('tether', S.tetherReady);

    if (input.buffered('d_dash') && T.tick >= S.dashReady && startDash()) return;
    if (input.buffered('d_parry')) {
      startParry(S.freshPress);
      return;
    }
    const free = FREE.has(act.id) || (standing() && act.t >= STAND[act.id] - EPS), def = act.def;
    const k = act.id === 'dash' ? S.rush : 1, next = (act.perfect ? def.nextPerfect : def.next) * k;        // a short charge is over sooner
    const now = free || act.t >= next - EPS;                                                    // a fresh press may start
    const still = free || act.t >= (def.heldNext !== undefined ? def.heldNext * k : next) - EPS;    // a key held since before may
    if (act.id !== 'lance_aim' && input.held('d_aim') && (input.buffered('d_aim') ? now : still)) { startAim(); return; }
    if (now) {
      const want = input.latest(act.id === 'lance_aim' ? ['d_tether'] : ['d_attack', 'd_tether', 'd_flourish']);
      if (want === 'd_tether') {
        if (act.id === 'tether') { input.consume('d_tether'); duel.tether.release(); return; }      // stage 2: pull
        if (T.tick >= S.tetherReady) { startTether(); return; }
      }
      if (want === 'd_attack') { startAttack(); return; }
      if (want === 'd_flourish') { startFlourish(); return; }
    }
    if (still && !free && act.id !== 'lance_aim' && act.id !== 'tether' && input.held('d_attack')) startAttack();
  }

  // ------------------------------------------------------------------ blows taken
  const BLADE_FROM = 0.18, BLADE_TO = 0.8;                          // stretch of the blade that may take a blow (0 guard, 1 tip)
  /** Where the blow meets the steel: the point of the blade nearest to the foe's own blade, or to the stone that came. */
  function onBlade(b) {
    const A = anchors(), own = V().subVectors(A.tip, A.base), F = duel.foe.anchors;
    let q = b.shard && S.meet && S.meet.shard === b.shard ? S.meet.at : b.position || A.guard;
    if (b.source === 'melee' && F && F.blade && F.tip) {            // nearest points of two segments
      const theirs = V().subVectors(F.tip, F.blade), w = V().subVectors(A.base, F.blade);
      const a = own.dot(own), k = own.dot(theirs), c = theirs.dot(theirs), d = own.dot(w), e = theirs.dot(w), den = a * c - k * k;
      const u = den > 1e-6 * a * c ? clamp((k * e - c * d) / den, BLADE_FROM, BLADE_TO) : 0.35;
      q = F.blade.clone().addScaledVector(theirs, clamp((e + k * u) / Math.max(c, 1e-6), 0, 1));
    }
    return A.base.clone().addScaledVector(own, clamp(V().subVectors(q, A.base).dot(own) / own.dot(own), BLADE_FROM, BLADE_TO));
  }
  function incoming(b) {
    const none = { parried: false, perfect: false, dodged: false, hit: false, chain: false, applied: 0, result: 'none' };
    if (!duel.active || !P.alive || duel.state === 'won') return none;
    const def = MOVES.parry, amount = b.damage !== undefined ? b.damage : b.amount;
    const face = P.forward(V()).setY(0).normalize(), way = V().copy(b.direction || face.clone().negate());
    const flat = way.clone().setY(0), inFront = flat.lengthSq() < 1e-6 || -flat.normalize().dot(face) >= Math.cos(def.coneDeg * RAD);
    const canParry = b.parryable !== false && b.source !== 'beam' && inFront;
    const guard = act.id === 'parry' && act.t <= S.guard + EPS;
    const chain = !guard && b.source === 'shard' && sweeping(b.shard ? b.shard.position : P.eye);      // the rest of the same volley
    if (canParry && (guard || chain)) {
      const perfect = guard ? S.full01 && act.t <= def.perfect + EPS : S.volleyPerfect;
      const position = onBlade(b);
      if (b.source === 'shard') {                                    // stone, steel and spark are one point, from this tick on
        if (b.shard && b.shard.position) b.shard.position.copy(position);
        const A = anchors(), own = V().subVectors(A.tip, A.base);
        touch(position, 0.03, ATTACKS.has(act.id) ? ASIDE : { ...FORTE, u: V().subVectors(position, A.base).dot(own) / own.lengthSq() });
      }
      const n = face.clone(), direction = way.clone().addScaledVector(n, -2 * way.dot(n)).normalize();       // thrown off the blade
      if (!chain) {
        if (perfect) { clock.stop(def.perfectStop); clock.slow(SLOWMO.parryK, SLOWMO.parryTime, 'parry', { afterStop: true }); S.riposteUntil = T.tick + Math.round(FINISHER.parry * HZ); }
        else if (b.source === 'melee') body.push(way, def.shove, 0.12);
        S.volleyUntil = T.t + def.volley; S.volleyPerfect = perfect;
        S.parryPress = NEVER;                                       // well timed: the next blow may be parried just as well
      }
      emit(DEV.PARRY, { perfect, position: position.clone(), direction: direction.clone(), source: b.source, attack: b.attack, chain });
      if (b.source === 'shard') {
        if (perfect) {
          const kick = V(-Math.cos(P.yaw), 0, Math.sin(P.yaw)).multiplyScalar(0.55 - ((shots.list.length * 0.37) % 1) * 1.1).setY(0.9);
          shots.sendBack(position.clone(), b.shard, kick);
        } else stones.split(position, way);
      } else if (duel.foe.parried) duel.foe.parried({ attack: b.attack, perfect, poise: perfect ? def.perfectPoise : 0, position: position.clone(), direction: direction.clone() });
      if (guard || act.id === 'parry_hit') begin('parry_hit', { perfect });
      return { ...none, parried: true, perfect, chain, result: perfect ? 'perfect' : 'parry' };
    }
    if (P.invulnerable) { emit(DEV.DODGE, { attack: b.attack, source: b.source, position: P.position.clone() }); return { ...none, dodged: true, result: 'dodge' }; }
    const at = (b.position || P.getAimPoint(V())).clone();
    const beam = b.source === 'beam', r = wound({ ...b, position: at, direction: way }, beam ? amount / BEAM.parts : amount);
    if (!(r.applied > 0)) return none;
    if (!r.killed) {
      if (b.source === 'melee' && !P.dashing) body.push(way, 0.2 + 0.018 * amount, 0.14);
      const again = beam && S.beam.left > 0;                        // still in the same beam
      if (beam) { S.beam.left = BEAM.gap; S.beam.dot = { b: { ...b, direction: way }, part: amount / BEAM.parts, n: BEAM.parts - 1, every: 0.25 / BEAM.parts, t: 0 }; }
      if (FREE.has(act.id) && !(again && act.id === 'hurt')) { begin('hurt'); if (again) act.t = 0.035; }        // a running action is never broken off
    }
    return { ...none, hit: true, applied: beam ? amount : r.applied, result: 'hit' };
  }
  function wound(b, amount) {
    const r = P.damage(amount, { kind: b.attack, position: b.position, direction: b.direction, attacker: b.attacker || duel.foe.enemy || null });
    if (!(r.applied > 0)) return r;
    emit(DEV.PLAYER_HIT, { amount: r.applied, attack: b.attack, direction: b.direction.clone(), position: b.position, killed: r.killed });
    if (r.killed) { S.beam.left = 0; S.beam.dot = null; begin('hurt', { fatal: true }); }
    return r;
  }

  /** The rest of a volley is swept aside whatever the hands do, as long as the sword can be where the stone is: in the picture, and not out in a dash. */
  function sweeping(at) {
    if (T.t > S.volleyUntil || act.id === 'dash') return false;
    const to = V().subVectors(at, P.eye);
    return to.length() < 0.35 || to.angleTo(P.forward(V())) < 40 * RAD;
  }
  /** The guard is up and a stone reaches the steel within this tick: it is taken there, not on the chest behind it. */
  function take(dtA) {
    const guard = act.id === 'parry' && act.t <= S.guard + EPS;
    if (!guard && T.t > S.volleyUntil) return;
    const n = stones.next(dtA);
    if (!n || (!guard && !sweeping(n.hit))) return;
    const f = P.forward(V()).setY(0).normalize(), w = V().copy(n.shard.vel).setY(0).normalize();
    if (-w.dot(f) >= Math.cos(MOVES.parry.coneDeg * RAD)) { S.meet = { shard: n.shard, at: n.hit }; stones.offer(n.shard); }
  }

  // ------------------------------------------------------------------ mouse while aiming
  /** Turning slows with the zoom so that the picture moves by the same amount per count (times the player's own factor). */
  function sensitivity() {
    const I = ctx.input;
    if (I.sensitivity !== sens.wrote) sens.base = I.sensitivity;    // someone else (options) set it: that is the new base
    const half = (P.baseFov * RAD) / 2, z = Math.tan(half * MOVES.lance_aim.fovScale) / Math.tan(half);
    const own = duel.opts.aimSensitivity !== undefined ? duel.opts.aimSensitivity : 1;
    const k = smooth(act.aim01);
    sens.wrote = I.sensitivity = k > 0 ? sens.base * (1 + (z * own - 1) * k) : sens.base;
  }

  // options opened in the middle of aiming must show and store the player's own value (re-scaled on the next tick)
  ctx.events.on(EV.GAME_PAUSE, () => { if (duel.active && ctx.input.sensitivity === sens.wrote) sens.wrote = ctx.input.sensitivity = sens.base; });
  ctx.events.on(DEV.FOE, (p) => { if (duel.active && (p.phase === 'tell' || p.phase === 'strike' || p.phase === 'end' || p.phase === 'stagger')) S.foe = { phase: p.phase, t: T.t, duration: p.duration || 0 }; });
  ctx.events.on(DEV.FOE, (p) => { if (duel.active && (p.phase === 'end' || p.phase === 'stagger')) { S.beam.left = 0; S.beam.dot = null; } });
  ctx.events.on(DEV.TETHER, (p) => { if (duel.active && p.phase === 'latch') clock.stop(MOVES.tether.latchStop); });

  const left = (ready, total) => ({ left: Math.max(0, secs(ready - T.tick)), total, k: 1 - clamp(secs(ready - T.tick) / total, 0, 1) });
  return {
    aimRay, incoming, body, sweep, dash, reach, stones,
    receive: (b) => incoming(b).result,
    /** Everything in flight (records: shots.js). `lights` is the same list under its first name. */
    shots: shots.list, lights: shots.list,
    /** Recharge: { left (s), total, k 0..1 }. */
    get cooldowns() { return { dash: left(S.dashReady, MOVES.dash.cooldown), tether: left(S.tetherReady, MOVES.tether.cooldown) }; },
    get dashCooldown() { return Math.max(0, secs(S.dashReady - T.tick)); },
    get dash01() { return left(S.dashReady, MOVES.dash.cooldown).k; },
    /** An attack pressed now would be: 0 slash1, 1 slash2, 2 thrust. */
    get nextCombo() { return T.tick <= S.riposteUntil || (!S.lunged && secs(T.tick - S.dashEnd) <= FINISHER.dash) ? 2 : S.comboT <= COMBO_MEMORY ? S.combo : 0; },
    /** Roll of the running cut on screen (rad), for trails and crescents. */
    get cutRoll() { return cutRoll(act.def); },
    start() { sens = { base: ctx.input.sensitivity, wrote: ctx.input.sensitivity }; },
    stop() { shots.clear(); if (ctx.input.sensitivity === sens.wrote) ctx.input.sensitivity = sens.base; },
    reset() {
      S = fresh(); body.reset(); shots.clear(); dash.reset(); stones.reset(); reach.reset();
      Object.assign(act, { aim01: 0, charge: 0, perfect: false, side: 0, cutT: -1, strain: 0, variant: null, ranged: false, total: undefined, fatal: false, hitT: -1, name: null });
      if (sens.wrote >= 0) sensitivity();
    },
    /** Everything recharged (playtests, bot). */
    refresh() { S.dashReady = 0; S.tetherReady = 0; },
    /** Start an action from code (shots, playtests, bot): the same as the key at a moment when it is allowed. */
    force(id, opts = {}) {
      if (id === 'dash') { S.dashReady = 0; startDash(); } else if (id === 'parry') startParry();
      else if (id === 'tether') startTether(); else if (id === 'flourish') startFlourish(opts.name);
      else if (id === 'lance_fire') { act.charge = opts.charge || 0; fireLance(); }
      else if (ATTACKS.has(id)) { S.combo = COMBO.indexOf(id); S.comboT = 0; S.riposteUntil = NEVER; S.lunged = true; startAttack(); } else begin(id, opts);
    },
    update(dtA, dt) {
      const live = duel.canAct;
      if (!GUARD.has(act.id)) S.comboT += dtA;
      if (P.grounded) S.slowAir = false;
      body.spacing = ATTACKS.has(act.id) ? body.gap() : act.id === 'dash' && S.dashMode === 'charge' ? STOP : 0;
      body.separate();
      dash.sense();
      const ended = dash.step();
      stones.tick();
      runBeam(dtA);
      if (live) takeInput(); else if (!act.fatal && act.id !== 'idle' && act.id !== 'salute') idle();
      // the sight stays up while the shot leaves it, sinks with the recoil, and only half when the key is still held
      const aim = act.id === 'lance_aim' ? 1 : act.id !== 'lance_fire' ? 0 : act.t < 0.06 ? act.aim01 : input.held('d_aim') ? 0.35 : 0;
      const rate = dt / MOVES.lance_aim.ready;
      act.aim01 = aim > act.aim01 ? Math.min(aim, act.aim01 + rate) : Math.max(aim, act.aim01 - rate);
      run(dtA, dt, ended);
      body.stepGlide(dtA);
      take(dtA);
      place(dtA);
      reach.tick(dtA);
      shots.step(dtA);
      sensitivity();
      if (duel.state !== 'won') S.saluted = false;
      else if (!S.saluted && (FREE.has(act.id) && act.id !== 'salute' || act.serial === S.last || act.t > 0.25)) { S.saluted = true; S.last = null; begin('salute', { total: duel.motion.SALUTE_TIME }); }        // he falls apart: that is the cue
    },
    /** Per frame, after motion and arms have drawn the clip (duel/index.js). */
    frame(dt) { reach.frame(dt); shots.frame(); },
  };
}
