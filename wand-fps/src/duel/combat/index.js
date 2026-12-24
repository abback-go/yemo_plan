// OWNER: duel/combat (first working version by core). The action state machine: one action at a
// time in duel.act, driven by moves.js; presses are buffered, dash and parry interrupt anything.
//
// Everything that hurts goes through two doors:
//   strike(hit...)      player -> foe: ctx.spells.dealDamage + DEV.HIT in the same tick
//   receive(blow)       foe -> player: parry / dodge / hurt is decided here, the foe only asks
//
// receive({ attack, source:'melee'|'shard'|'beam', amount, position, direction, attacker, parryable })
//   -> 'perfect' | 'parry' | 'dodge' | 'hit' | 'none'
//   direction = the way the blow travels (world). 'perfect' means: send the shard back, break the
//   combo (the foe also gets duel.foe.parried(...) in the same tick).
import * as THREE from 'three';
import { DEV } from '../events.js';
import { MOVES, COMBO, MELEE, SWORDLIGHT, SLOWMO } from '../moves.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const RAD = Math.PI / 180;
const ATTACKS = new Set(COMBO);
const COMBO_KEEP = 0.45;                    // s after an attack ends in which the dance goes on where it was

export function createCombat(ctx, duel) {
  const { act, clock, input } = duel;
  const P = () => ctx.player;
  const emit = (t, p) => ctx.events.emit(t, p);

  const S = {
    dashReady: 0,                           // real tick at which the dash is back
    dashEnd: -1e9,                          // real tick the last dash ended
    slowSpent: false,                       // one slow motion per dash / jump
    combo: 0, comboT: 99,                   // next index of the dance, real seconds since the last attack
    lunge: null, fired: false, dashFrom: V(), grazed: false, aimDrop: 0, pips: 0, full: false, wantFire: false,
    parryHit: 0, flourishI: 0,
  };
  const lights = [];                        // sword-light projectiles in flight
  const api = {};

  // ------------------------------------------------------------------ aiming
  /** Eye ray without camera recoil: what the crosshair meant when the key went down. */
  function aimRay() { const p = P(); return { origin: p.eye.clone(), direction: p.forward(V()) }; }
  const RAY = { team: 'player' };
  const foeOf = () => (duel.foe.enemy && duel.foe.enemy.alive ? duel.foe.enemy : null);
  function toFoe(out = V()) {
    const e = foeOf();
    return e ? out.subVectors(e.position, P().position).setY(0) : null;
  }

  // ------------------------------------------------------------------ actions
  function begin(id, extra = null) {
    const def = MOVES[id];
    act.id = id; act.def = def; act.serial++; act.t = 0; act.phase = def.windup > 0 ? 'windup' : 'active';
    act.hitDone = false; act.queued = null; act.dir = null; act.name = null;
    S.fired = false; S.lunge = null; S.wantFire = false;
    if (id !== 'lance_aim' && id !== 'lance_fire') act.charge = 0;
    if (extra) Object.assign(act, extra);
    emit(DEV.ACTION, { id, serial: act.serial, def, combo: act.combo });
    return act;
  }
  const idle = () => { if (act.id !== 'idle') begin('idle'); act.phase = 'idle'; };

  function startAttack() {
    input.consume('d_attack');
    const i = S.comboT <= COMBO_KEEP ? S.combo : 0;
    act.combo = i;
    begin(COMBO[i]);
    S.combo = (i + 1) % 3; S.comboT = 0;
    // step into the target if it is in front and just out of reach
    const d = toFoe();
    if (d) {
      const dist = d.length(), f = P().forward(V()).setY(0).normalize();
      if (dist < act.def.reach + act.def.lunge && dist > MELEE.gap && d.normalize().dot(f) > 0.72) {
        S.lunge = { dir: d, left: clamp(dist - MELEE.gap, 0, act.def.lunge), speed: act.def.lunge / MELEE.lungeTime };
      }
    }
  }
  function startParry() {
    input.consume('d_parry');
    begin('parry');
    emit(DEV.RELEASE, { id: 'parry', serial: act.serial, position: duel.arms.anchors.guard.clone(), direction: P().forward(V()), charge: 0, ranged: false });
  }
  function startDash() {
    input.consume('d_dash');
    const p = P(), I = ctx.input, def = MOVES.dash;
    const fx = (I.held('right') ? 1 : 0) - (I.held('left') ? 1 : 0), fz = (I.held('forward') ? 1 : 0) - (I.held('back') ? 1 : 0);
    const f = V(-Math.sin(p.yaw), 0, -Math.cos(p.yaw)), r = V(Math.cos(p.yaw), 0, -Math.sin(p.yaw));
    const dir = V().addScaledVector(f, fz).addScaledVector(r, fx);
    if (dir.lengthSq() < 0.01) dir.copy(f);
    dir.normalize();
    S.dashFrom.copy(p.position);
    if (!p.dash(dir, def.distance, def.time)) return;
    S.dashReady = ctx.time.tick + Math.round(def.cooldown * 120);
    S.slowSpent = false; S.grazed = false;
    begin('dash', { dir: dir.clone() });
    const to = V().copy(p.position).addScaledVector(dir, def.distance);
    emit(DEV.DASH, { from: p.position.clone(), to, direction: dir.clone() });
    emit(DEV.RELEASE, { id: 'dash', serial: act.serial, position: p.position.clone(), direction: dir.clone(), charge: 0, ranged: false });
  }
  function startAim() {
    input.consume('d_aim');
    begin('lance_aim', { phase: 'hold', charge: 0 });
    S.pips = 0; S.full = false;
    emit(DEV.LANCE, { phase: 'aim', charge: 0, from: duel.arms.anchors.tip.clone(), to: null, hits: [] });
    const since = (ctx.time.tick - S.dashEnd) / 120;
    if (!S.slowSpent && (since <= SLOWMO.lanceWindow || !P().grounded)) {
      S.slowSpent = true;
      clock.slow(SLOWMO.lanceK, SLOWMO.lanceTime, 'lance');
    }
  }
  function fireLance() {
    const c = act.charge, def = MOVES.lance_fire, ray = aimRay();
    begin('lance_fire', { charge: c });
    act.dir = ray.direction.clone();
    // pierce: every body along the ray, stopped by stone
    const wall = ctx.physics.raycast(ray.origin, ray.direction, def.range, { hitboxes: false });
    const end = wall ? wall.distance : def.range;
    const to = ray.origin.clone().addScaledVector(ray.direction, end);
    const from = duel.arms.anchors.tip.clone(), hits = [], seen = [P()];
    emit(DEV.RELEASE, { id: 'lance_fire', serial: act.serial, position: from.clone(), direction: ray.direction.clone(), charge: c, ranged: true });
    for (let g = 0; g < 4; g++) {
      const h = ctx.physics.sphereCast(ray.origin, ray.direction, def.radius, end, { ...RAY, statics: false, ignore: seen });
      if (!h) break;
      seen.push(h.actor);
      hits.push(h);
      strike(h.actor, h, ray.direction, { id: 'lance_fire', amount: lerp(def.dmg, def.dmgFull, c), poise: lerp(def.poise, def.poiseFull, c), strength: 0.6 + 0.4 * c, ranged: true });
    }
    if (hits.length && c >= 0.99) clock.stop(def.stopFull);
    if (wall) emit(DEV.WALL, { id: 'lance_fire', position: wall.point.clone(), normal: wall.normal.clone(), surface: wall.surface });
    emit(DEV.LANCE, { phase: 'fire', charge: c, from, to, hits: hits.map((h) => h.point.clone()) });
  }
  function startTether() { input.consume('d_tether'); begin('tether'); }
  function startFlourish(auto = false) {
    input.consume('d_flourish');
    const names = duel.motion.FLOURISHES || ['wrist'];
    const name = names[S.flourishI++ % names.length];
    begin('flourish', { name });
    emit(DEV.FLOURISH, { name, serial: act.serial, auto });
  }

  // ------------------------------------------------------------------ blows
  /** Damage the foe and tell everyone in the same tick. */
  function strike(target, h, dir, { id, amount, poise, strength, ranged = false }) {
    const position = h.point.clone(), direction = dir.clone(), part = h.part || 'body';
    const info = { part, kind: id, position, direction, normal: h.normal.clone(), attacker: P(), sourcePosition: P().eye.clone(), multiplied: true, poise, strength };
    const r = ctx.spells.dealDamage(target, amount, info);
    if (r.applied > 0 || r.killed) {
      emit(DEV.HIT, { id, target, part, position: position.clone(), normal: info.normal.clone(), direction: direction.clone(), amount: r.applied, strength, weak: !!info.weak, killed: r.killed, ranged });
    }
    return r;
  }
  /** Sweep of rays across the fan, centre first. */
  function meleeQuery(def) {
    const ray = aimRay(), q = new THREE.Quaternion(), up = V(0, 1, 0), right = V().crossVectors(ray.direction, up).normalize();
    for (const a of [0, 0.3, -0.3, 0.6, -0.6, 1, -1]) for (const b of [0, -9, 9, -20]) {
      if (Math.abs(b) > 9 && def.fanDeg < 20) continue;
      const d = ray.direction.clone().applyQuaternion(q.setFromAxisAngle(right, b * RAD)).applyQuaternion(q.setFromAxisAngle(up, a * def.fanDeg * RAD));
      const h = ctx.physics.raycast(ray.origin, d, def.reach, RAY);
      if (h && h.actor) return { h, d: ray.direction };
    }
    return null;
  }
  function swordLight(def) {
    const ray = aimRay(), from = duel.arms.anchors.tip.clone();
    const l = {
      id: act.id, serial: act.serial, combo: act.combo, position: ray.origin.clone(), origin: ray.origin.clone(), from,
      direction: ray.direction.clone(), speed: SWORDLIGHT.speed, travelled: 0, alive: true, def,
    };
    lights.push(l);
    return l;
  }
  function stepLights(dt) {
    for (const l of lights) {
      if (!l.alive) continue;
      const step = l.speed * dt;
      const h = ctx.physics.sphereCast(l.position, l.direction, SWORDLIGHT.radius, step, RAY);
      if (h) {
        l.alive = false;
        l.position.copy(h.center);
        if (h.actor) strike(h.actor, h, l.direction, { id: l.id, amount: l.def.dmg * SWORDLIGHT.dmgMul, poise: l.def.poise * SWORDLIGHT.poiseMul, strength: l.def.heavy * 0.7, ranged: true });
        else emit(DEV.WALL, { id: l.id, position: h.point.clone(), normal: h.normal.clone(), surface: h.surface });
        continue;
      }
      l.position.addScaledVector(l.direction, step); l.travelled += step;
      if (l.travelled >= SWORDLIGHT.range) l.alive = false;
    }
    let w = 0; for (const l of lights) if (l.alive) lights[w++] = l; lights.length = w;
  }

  // ------------------------------------------------------------------ the running action
  function stepLunge(dt) {
    const L = S.lunge;
    if (!L || L.left <= 0) return;
    const p = P(), step = Math.min(L.left, L.speed * dt);
    const d = toFoe();
    if (d && d.length() - step < MELEE.gap) { S.lunge = null; return; }
    L.left -= step;
    p.position.copy(ctx.physics.moveCapsule(p.position, p.radius, p.height, V().copy(L.dir).multiplyScalar(step), { stepHeight: 0.45, snap: 0.45 }).position);
  }
  /** Two bodies never share a place: whoever walks (or dashes) into the foe slides off him. */
  function keepApart(dt) {
    const p = P(), e = foeOf();
    if (!e || !p.alive || p.dashing) return;
    const d = V().subVectors(p.position, e.position).setY(0), dist = d.length(), over = MELEE.bodies - dist;
    if (over <= 0) return;
    if (dist < 0.05) d.copy(p.forward(V())).negate().setY(0);
    d.normalize().multiplyScalar(Math.min(over, 9 * dt));
    p.position.copy(ctx.physics.moveCapsule(p.position, p.radius, p.height, d, { stepHeight: 0.45, snap: 0.45 }).position);
  }
  function run(dtA, dt) {
    const def = act.def, was = act.t;
    act.t += dtA;
    const t = act.t;
    if (ATTACKS.has(act.id)) {
      S.comboT = 0;
      stepLunge(dtA);
      const [a, b] = def.active;
      act.phase = t < a ? 'windup' : t <= b ? 'active' : 'recover';
      if (was < a && t >= a) {
        const d = toFoe(), near = d && d.length() <= def.reach + 0.4 && d.normalize().dot(P().forward(V()).setY(0).normalize()) > Math.cos((def.fanDeg + 12) * RAD);
        act.ranged = !near && !!foeOf();
        emit(DEV.RELEASE, { id: act.id, serial: act.serial, position: duel.arms.anchors.tip.clone(), direction: P().forward(V()), charge: 0, ranged: act.ranged });
        if (act.ranged) { swordLight(def); act.hitDone = true; }
      }
      if (t >= a && was <= b && !act.hitDone) {
        const m = meleeQuery(def);
        if (m) {
          act.hitDone = true;
          strike(m.h.actor, m.h, m.d, { id: act.id, amount: def.dmg, poise: def.poise, strength: def.heavy });
          clock.stop(def.stop);
        } else if (t > b) {
          act.hitDone = true;
          const ray = aimRay(), w = ctx.physics.raycast(ray.origin, ray.direction, def.reach, { hitboxes: false });
          emit(w ? DEV.WALL : DEV.WHIFF, { id: act.id, position: w ? w.point.clone() : ray.origin.addScaledVector(ray.direction, def.reach), normal: w ? w.normal.clone() : null, surface: w ? w.surface : null });
        }
      }
    } else if (act.id === 'dash') {
      act.phase = t <= def.active[1] ? 'active' : 'recover';
      if (P().dashing || t <= def.active[1]) {
        S.dashEnd = ctx.time.tick;
        const e = foeOf();
        if (e && !S.grazed) {
          const c = e.getAimPoint(V()), p = P().position;
          const near = Math.hypot(c.x - p.x, c.z - p.z);
          if (near < def.graze) {
            S.grazed = true;
            const dir = act.dir.clone();
            strike(e, { point: c, normal: dir.clone().negate(), part: 'body' }, dir, { id: 'dash', amount: def.dmg, poise: def.poise, strength: def.heavy });
          }
        }
      }
    } else if (act.id === 'lance_aim') {
      act.phase = 'hold';
      if (input.held('d_attack') && act.aim01 >= def_minAim()) {
        const c0 = act.charge;
        if (c0 === 0) emit(DEV.LANCE, { phase: 'charge', charge: 0, from: duel.arms.anchors.tip.clone(), to: null, hits: [] });
        act.charge = Math.min(1, c0 + dt / def.chargeTime);
        const pip = Math.floor(act.charge * def.pips + 1e-6);
        if (pip > S.pips) { S.pips = pip; emit(DEV.LANCE, { phase: 'pip', charge: act.charge, from: duel.arms.anchors.base.clone(), to: null, hits: [] }); }
        if (act.charge >= 1 && !S.full) { S.full = true; emit(DEV.LANCE, { phase: 'full', charge: 1, from: duel.arms.anchors.tip.clone(), to: null, hits: [] }); }
      } else if (act.charge > 0 && !input.held('d_attack')) S.wantFire = true;
      if (input.buffered('d_attack')) { input.consume('d_attack'); S.pressed = true; }
      if (S.pressed && !input.held('d_attack')) { S.pressed = false; S.wantFire = true; }
      if (S.wantFire && act.aim01 >= def_minAim()) { fireLance(); return; }
      if (!input.held('d_aim')) {
        emit(DEV.LANCE, { phase: 'cancel', charge: act.charge, from: duel.arms.anchors.tip.clone(), to: null, hits: [] });
        idle();
        return;
      }
    } else if (act.id === 'tether') {
      if (was < def.windup && t >= def.windup) {
        act.phase = 'active';
        const ray = aimRay();
        emit(DEV.RELEASE, { id: 'tether', serial: act.serial, position: duel.arms.anchors.palmL.clone(), direction: ray.direction.clone(), charge: 0, ranged: true });
        duel.tether.cast(ray.origin, ray.direction, foeOf());
      }
    } else act.phase = act.id === 'idle' ? 'idle' : t < (def.next || 0) ? 'active' : 'recover';
    if (act.t >= def.total && act.id !== 'idle' && act.id !== 'lance_aim') {
      if (act.id === 'lance_fire' && input.held('d_aim')) { startAim(); return; }
      idle();
    }
  }
  const def_minAim = () => MOVES.lance_fire.minAim;

  /** What a press may start right now. Dash, then parry, always; attacks wait for `next`. */
  function takeInput() {
    const free = act.id === 'idle' || act.id === 'flourish' || act.id === 'salute';
    const chain = free || act.t >= act.def.next;
    if (input.buffered('d_dash') && ctx.time.tick >= S.dashReady && !(act.id === 'dash' && act.phase === 'active')) { startDash(); return; }
    if (input.buffered('d_parry') && !(act.id === 'parry' && act.t < act.def.next)) { startParry(); return; }
    if (act.id === 'lance_aim') return;
    if (chain && input.held('d_aim') && act.id !== 'lance_aim') { startAim(); return; }
    if (chain && input.buffered('d_tether')) { startTether(); return; }
    if (chain && (input.buffered('d_attack') || (input.held('d_attack') && !free))) { startAttack(); return; }
    if (input.buffered('d_flourish') && free) startFlourish(false);
  }

  Object.assign(api, {
    aimRay, lights,
    get dashCooldown() { return Math.max(0, (S.dashReady - ctx.time.tick) / 120); },
    get dash01() { return 1 - clamp((S.dashReady - ctx.time.tick) / (MOVES.dash.cooldown * 120), 0, 1); },
    reset() {
      Object.assign(S, { dashReady: 0, dashEnd: -1e9, slowSpent: false, combo: 0, comboT: 99, lunge: null, fired: false, grazed: false, pips: 0, full: false, wantFire: false, pressed: false, flourishI: 0 });
      act.aim01 = 0; act.charge = 0; lights.length = 0;
    },
    /** Start an action from code (shots, playtests, bot): same rules as the key, no buffer needed. */
    force(id) {
      if (id === 'dash') startDash(); else if (id === 'parry') startParry(); else if (id === 'tether') startTether();
      else if (id === 'flourish') startFlourish(false); else if (id === 'salute') begin('salute');
      else if (ATTACKS.has(id)) { S.combo = COMBO.indexOf(id); S.comboT = 0; startAttack(); } else begin(id);
    },
    update(dtA, dt) {
      S.comboT += dt;
      if (P().grounded && !P().dashing && act.id !== 'lance_aim') S.slowSpent = S.slowSpent && (ctx.time.tick - S.dashEnd) / 120 <= SLOWMO.lanceWindow;
      if (duel.canAct) takeInput(); else if (act.id !== 'idle' && act.id !== 'salute') idle();
      const aimGoal = act.id === 'lance_aim' ? 1 : 0;
      act.aim01 = clamp(act.aim01 + (aimGoal ? dt : -dt) / MOVES.lance_aim.ready, 0, 1);
      run(dtA, dt);
      stepLights(dtA);
      keepApart(dt);
      if (duel.state === 'won' && act.id === 'idle' && duel.stateT > 0.7 && !S.saluted) { S.saluted = true; begin('salute'); }
      if (duel.state !== 'won') S.saluted = false;
    },
    receive(b) {
      const p = P();
      if (!duel.active || !p.alive || duel.state === 'won') return 'none';
      const face = p.forward(V()).setY(0).normalize(), from = V().copy(b.direction).setY(0).negate();
      const inCone = from.lengthSq() < 1e-6 || from.normalize().dot(face) >= Math.cos(MOVES.parry.coneDeg * RAD);
      if (act.id === 'parry' && act.t <= MOVES.parry.active[1] && b.parryable !== false && inCone) {
        const perfect = act.t <= MOVES.parry.perfect;
        const position = duel.arms.anchors.base.clone(), direction = face.clone();
        emit(DEV.PARRY, { perfect, position, direction, source: b.source, attack: b.attack });
        if (perfect) {
          clock.stop(MOVES.parry.perfectStop);
          clock.slow(SLOWMO.parryK, SLOWMO.parryTime, 'parry', { afterStop: true });
        }
        if (b.source !== 'shard' && duel.foe.parried) duel.foe.parried({ attack: b.attack, perfect, poise: perfect ? MOVES.parry.perfectPoise : 0, position: position.clone(), direction: direction.clone() });
        begin('parry_hit');
        return perfect ? 'perfect' : 'parry';
      }
      if (p.invulnerable) return 'dodge';
      const r = p.damage(b.amount, { kind: b.attack, position: b.position, direction: b.direction, attacker: b.attacker });
      if (!(r.applied > 0)) return 'none';
      emit(DEV.PLAYER_HIT, { amount: r.applied, attack: b.attack, direction: b.direction.clone(), position: b.position.clone() });
      if (act.id === 'idle' || act.id === 'flourish') begin('hurt');
      return 'hit';
    },
  });
  return api;
}
