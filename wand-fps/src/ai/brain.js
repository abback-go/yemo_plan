// OWNER: ai. Perception, state machine and per-type combat behaviour.
//
//   idle / patrol --(sight meter, hearing, ally call-out, alarm)--> investigate --> combat --> dead
//
// Perception: vision cone + physics.lineOfSight (staggered 10 Hz), an
// awareness meter (distance / stance / movement), hearing via SPELL_CAST,
// EXPLOSION and PLAYER_FOOTSTEP (sprinting is loud), ally call-outs.
// Combat:
//   battlemage  cover selection (protection / distance band / flank angle),
//               peek-and-burst with attack tokens, orb lobs over cover,
//               relocation when flanked, flank routes around the player's view.
//   wraith      erratic orbit, wide flanks through the nav graph, homing bolts,
//               dash-in claw strikes and retreat.
//   sentinel    slow advance, shard volleys at range, ground slam up close,
//               staggers under heavy damage.
import * as THREE from 'three';
import { clamp, lerp, wrapA } from './kit/rig.js';
import { CALLOUTS } from './tuning.js';

const V = () => new THREE.Vector3();
const _a = V(), _b = V(), _c = V(), _d = V(), _e = V(), _f = V();
const UP = new THREE.Vector3(0, 1, 0);

// ---------------------------------------------------------------------------- helpers
export function eyeOf(e, out) {
  const s = e.tpl.sockets.eyes;
  return e.rig.localToWorld(s.bone, s.offset[0], s.offset[1], s.offset[2], out);
}
export function socket(e, name, out) {
  const s = e.tpl.sockets[name];
  const b = e.rig.b(s.bone);
  return out.set(s.offset[0], s.offset[1], s.offset[2]).applyMatrix4(b.matrixWorld);
}
const yawTo = (from, to) => Math.atan2(-(to.x - from.x), -(to.z - from.z));
const hdist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

function say(S, e, kind) {
  const list = CALLOUTS[e.type] && CALLOUTS[e.type][kind];
  if (!list || !list.length) return;
  if (S.time() - (S.lastCallout[kind] ?? -99) < 3.5) return;
  S.lastCallout[kind] = S.time();
  S.ctx.events.emit('ai:callout', { enemy: e, kind, text: list[Math.floor(S.rng.next() * list.length) % list.length], position: e.position.clone() });
}

// ---------------------------------------------------------------------------- tokens
function wantToken(S, e) {
  if (e.token) return true;
  const max = S.player.health < 35 ? S.squadCfg.tokensLowHealth : S.squadCfg.tokens;
  if (S.tokens.size >= max) return false;
  if (S.time() < e.tokenCooldown) return false;
  S.tokens.add(e); e.token = true;
  return true;
}
export function dropToken(S, e, cool = 0.35) {
  if (e.token) { S.tokens.delete(e); e.token = false; e.tokenCooldown = S.time() + cool; }
}

// ---------------------------------------------------------------------------- alerting
export function enterCombat(S, e, pos, reason = 'sight') {
  if (!e.alive) return;
  if (pos) e.lastKnown.copy(pos);
  if (e.state === 'combat') return;
  const t = S.time();
  e.state = 'combat';
  e.mode = null; e.modeT = t;
  e.combatT = t; e.coverT = null;      // alert time / first arrival in cover (playtest metric)
  e.aware = 1;
  if (reason === 'sight') e.lastSeenT = t; else e.lastSeenT = Math.max(e.lastSeenT, t - 2.5);
  e.reactT = t + S.rng.float(e.T.reaction[0], e.T.reaction[1]);
  e.firstBurst = true;
  // pacing: the first battle-mage bolts of an engagement are deliberate near misses (a
  // warning the player can read), and accuracy ramps with continuous line of sight
  e.warn = e.type === 'battlemage' ? (S.rng.chance(0.5) ? 2 : 1) : 0;
  e.acc = 0; e.blindT = 0;
  // the wraith's first bolt comes a beat after its reaction (it shrieks / raises the claw first)
  if (e.type === 'wraith') e.boltT = Math.max(e.boltT ?? 0, e.reactT + 0.5);
  e.path = null;
  S.ctx.events.emit(S.EV.ENEMY_ALERT, { enemy: e, position: e.lastKnown.clone(), reason });
  say(S, e, 'alert');
  // call out to allies
  for (const o of S.enemies) {
    if (o === e || !o.alive || o.state === 'combat' || o.pendingAlert) continue;
    const d = o.position.distanceTo(e.position);
    if (d > S.squadCfg.alertShareLOS) continue;
    if (d > S.squadCfg.alertShareBlind && !S.ctx.physics.lineOfSight(eyeOf(e, _a), eyeOf(o, _b))) continue;
    o.pendingAlert = { t: t + S.rng.float(0.3, 0.8), pos: e.lastKnown.clone() };
  }
}

export function hear(S, e, pos, loudness) {
  if (!e.alive) return;
  const t = S.time();
  if (e.state === 'combat') {
    if (t - e.lastSeenT > 1.2) { e.lastKnown.copy(pos); e.lastHeardT = t; }
    return;
  }
  const d = hdist(e.position, pos);
  if (loudness >= 2 && d < 16) { enterCombat(S, e, pos, 'sound'); return; }
  e.aware = Math.max(e.aware, loudness >= 2 ? 0.75 : 0.45);
  investigate(S, e, pos);
}

function investigate(S, e, pos) {
  e.state = 'investigate';
  e.investPos = (e.investPos || V()).copy(pos);
  e.investPos.x += S.rng.float(-1.2, 1.2); e.investPos.z += S.rng.float(-1.2, 1.2);
  e.investT = S.time();
  e.lookAround = 0;
  setPath(S, e, e.investPos);
}

function setPath(S, e, goal, flank = false) {
  e.path = flank ? S.tactics.flankPath(e.position, goal, S.player) : S.tactics.path(e.position, goal);
  e.pathI = 0;
  e.pathGoal = goal.clone();
  e.stuckT = S.time(); e.stuckP = e.position.clone();
  return e.path.length > 0;
}

// ---------------------------------------------------------------------------- perception
export function perceive(S, e, dt) {
  const P = S.player, t = S.time();
  if (e.pendingAlert && t >= e.pendingAlert.t) { const pa = e.pendingAlert; e.pendingAlert = null; if (e.state !== 'combat') enterCombat(S, e, pa.pos, 'ally'); }
  if (!P.alive) { e.canSee = false; return; }
  if (t >= e.losT) {
    e.losT = t + 0.1;
    const eye = eyeOf(e, _a);
    const d = eye.distanceTo(P.eye);
    const V0 = e.T.vision;
    let vis = false;
    if (d < V0.range) {
      const look = e.yaw + (e.anim.aimYaw || 0);
      const dy = wrapA(yawTo(eye, P.eye) - look);
      const inCone = Math.abs(dy) < (V0.fov * Math.PI / 360);
      const near = d < V0.nearRange && (e.state === 'combat' || e.state === 'investigate');
      if (inCone || near || d < 2.2) vis = S.ctx.physics.lineOfSight(eye, P.eye);
    }
    e.canSee = vis;
    e.seeDist = d;
  }
  // accuracy ramp: ~25 % -> full over 1.8 s of continuous sight; decays while hidden, resets after 2.5 s
  if (e.state === 'combat') {
    if (e.canSee) { e.acc = Math.min(1, (e.acc ?? 0) + dt / 1.8); e.blindT = 0; }
    else { e.blindT = (e.blindT ?? 0) + dt; e.acc = e.blindT > 2.5 ? 0 : Math.max(0, (e.acc ?? 0) - dt / 3); }
  }
  if (e.canSee) {
    if (e.state === 'combat') {
      e.lastKnown.copy(P.position); e.lastSeenT = t;
      S.squad.lastKnown.copy(P.position); S.squad.lastSeenT = t;
    } else {
      const d = e.seeDist;
      const V0 = e.T.vision;
      const distK = d < 6 ? 1.6 : lerp(1.2, 0.3, clamp((d - 6) / (V0.range - 6), 0, 1));
      const stance = P.crouched ? 0.55 : 1;
      const motion = Math.hypot(P.velocity.x, P.velocity.z) > 3 ? 1.35 : 1;
      const k = e.state === 'investigate' ? 1.6 : 1;
      e.aware += dt * distK * stance * motion * k / 0.6;
      if (e.aware >= 1 || d < 3) enterCombat(S, e, P.position, 'sight');
      else if (e.aware > 0.4 && e.state !== 'investigate') investigate(S, e, P.position);
      e.anim.lookTarget = P.eye;
    }
  } else if (e.state !== 'combat') {
    e.aware = Math.max(0, e.aware - dt * 0.12);
  } else {
    // squad knowledge: allies that still see the player keep everyone updated
    if (t - S.squad.lastSeenT < 0.6 && t - e.lastSeenT > 1.0) e.lastKnown.copy(S.squad.lastKnown);
  }
}

// ---------------------------------------------------------------------------- shooting
/** Aimed direction with distance / target-motion spread and lead. */
function aimDir(S, e, origin, target, speed, spreadK = 1) {
  const P = S.player, T = e.T;
  if (e.warn > 0 && spreadK <= 1.01) {
    // warning shot: passes 0.55-0.95 m beside / above the player's eye (no spread, no lead)
    e.warn--;
    const fwd = _f.subVectors(P.eye, origin).normalize();
    const right = _e.crossVectors(fwd, UP).normalize();
    _b.copy(P.eye).addScaledVector(right, S.rng.sign() * S.rng.float(0.55, 0.95)).addScaledVector(UP, S.rng.float(0.1, 0.4));
    return _d.subVectors(_b, origin).normalize();
  }
  _b.copy(target);
  const dist = origin.distanceTo(_b);
  const tFlight = dist / speed;
  _b.addScaledVector(_c.set(P.velocity.x, 0, P.velocity.z), tFlight * T.lead);
  const dir = _d.subVectors(_b, origin).normalize();
  const pv = Math.hypot(P.velocity.x, P.velocity.z);
  let sig = T.spread * (1 + dist / 25) * (1 + Math.min(2, (pv / 4) * 0.8)) * spreadK;
  sig *= lerp(3.2, 1, clamp(e.acc ?? 1, 0, 1));
  if (Math.hypot(e.velocity.x, e.velocity.z) > 1) sig *= 1.4;
  const right = _e.crossVectors(dir, UP).normalize();
  const up2 = _f.crossVectors(right, dir).normalize();
  dir.addScaledVector(right, S.rng.gauss() * sig).addScaledVector(up2, S.rng.gauss() * sig * 0.6).normalize();
  return dir;
}

function cast(S, e, kind, origin, dir, extra = {}) {
  S.ctx.events.emit(S.EV.ENEMY_CAST, { enemy: e, kind, origin: origin.clone(), direction: dir.clone() });
  if (S.ctx.spells && S.ctx.spells.cast) S.ctx.spells.cast({ kind, origin: origin.clone(), direction: dir.clone(), team: 'enemy', owner: e, target: S.player, ...extra });
  e.castFlash = 1;
}

function lobOrb(S, e) {
  const P = S.player;
  const origin = socket(e, 'castHand', V());
  const tgt = (e.canSee ? P.position : e.lastKnown).clone();
  tgt.x += S.rng.gauss() * 0.8; tgt.z += S.rng.gauss() * 0.8; tgt.y += 0.2;
  const dx = tgt.x - origin.x, dz = tgt.z - origin.z, R = Math.hypot(dx, dz);
  const T = clamp(R / 16, 0.75, 1.4), g = 12;
  const vx = R / T, vy = (tgt.y - origin.y + 0.5 * g * T * T) / T;
  const v = new THREE.Vector3(dx / R * vx, vy, dz / R * vx);
  const speed = v.length();
  cast(S, e, 'mage_orb', origin, v.normalize(), { speed });
  say(S, e, 'orb');
}

// ---------------------------------------------------------------------------- idle / patrol / investigate
function nonCombat(S, e, dt) {
  const t = S.time(), A = e.anim;
  A.aimW = 0; A.crouchTarget = 0; A.riseTarget = 1; A.leanTarget = 0;
  if (e.state === 'investigate') {
    e.moveSpeed = e.T.walk * 1.35;
    const moving = e.path && e.pathI < e.path.length;
    if (!moving) {
      e.lookAround += dt;
      e.faceYaw = e.yaw + Math.sin(e.lookAround * 1.3) * 0.9 * dt * 2;
      A.lookTarget = null;
      if (e.lookAround > 4.5) { e.state = e.patrol ? 'patrol' : 'idle'; e.aware = Math.min(e.aware, 0.3); e.path = null; }
    } else e.faceYaw = null;
    if (t - e.investT > 16) { e.state = e.patrol ? 'patrol' : 'idle'; e.path = null; }
    return;
  }
  if (e.state === 'patrol' && e.patrol && e.patrol.length) {
    e.moveSpeed = e.T.walk;
    const moving = e.path && e.pathI < e.path.length;
    if (!moving) {
      if (e.waitT === undefined || e.waitT < 0) e.waitT = S.rng.float(1.5, 3.5);
      e.waitT -= dt;
      if (e.waitT <= 0) { e.patrolI = ((e.patrolI ?? -1) + 1) % e.patrol.length; setPath(S, e, e.patrol[e.patrolI]); e.waitT = -1; }
    }
    A.lookTarget = null;
    return;
  }
  // idle: stand, occasionally look around
  e.moveSpeed = 0;
  e.path = null;
}

// ---------------------------------------------------------------------------- battle-mage
function battlemage(S, e, dt) {
  const t = S.time(), P = S.player, A = e.anim, T = e.T;
  const tac = S.tactics;
  const knowsNow = t - e.lastSeenT < 1.5;
  const dPl = hdist(e.position, P.position);
  A.aimTarget.copy(knowsNow ? P.getAimPoint(_a) : _a.copy(e.lastKnown).setY(e.lastKnown.y + 1.2));
  A.lookTarget = null;
  if (!e.mode) e.mode = 'react';
  // every mode change finishes any half-fired burst and frees the attack token
  const setMode = (m) => { e.mode = m; e.modeT = t; e.phase = null; e.phaseT = t; e.burst = null; e.blind = false; e.snapDone = false; dropToken(S, e, 0.2); };
  // lost contact -> search -> give up
  if (t - e.lastSeenT > 7 && e.mode !== 'search' && e.mode !== 'orb') { dropToken(S, e); tac.release(e); setMode('search'); setPath(S, e, e.lastKnown); say(S, e, 'lost'); }
  switch (e.mode) {
    case 'react': {
      e.moveSpeed = 0; e.faceYaw = yawTo(e.position, e.lastKnown);
      A.aimW = 0.6; A.crouchTarget = 0.2;
      if (t >= e.reactT) pickCover(S, e, setMode);
      break;
    }
    case 'tocover':
    case 'flank': {
      e.moveSpeed = e.mode === 'flank' ? T.run * 1.25 : T.run;     // flankers sprint
      A.aimW = 0; A.crouchTarget = 0;
      e.faceYaw = null;
      const arrived = !e.path || e.pathI >= e.path.length || (e.cover && hdist(e.position, e.cover.position) < 0.35);
      if (arrived) { if (e.cover) { setMode('cover'); if (e.coverT == null) e.coverT = t; } else setMode('open'); break; }
      // validate the target cover at 2 Hz
      if (e.cover && (e.validT ?? 0) < t && S.heavyLeft > 0) {
        e.validT = t + 0.5;
        if (knowsNow && !tac.protects(e.cover, P.eye, false)) { tac.release(e); pickCover(S, e, setMode); }
      }
      // run-and-gun: one short snap burst per move when the player is close and in view
      if (!e.snapDone && e.canSee && dPl < 14 && e.mode === 'tocover' && (e.burst || wantToken(S, e))) {
        A.aimW = 0.8; e.faceYaw = yawTo(e.position, P.position);
        if (fireBurst(S, e, dt, 2)) { e.snapDone = true; dropToken(S, e, 0.4); }
      } else if (e.token && !e.burst) dropToken(S, e);
      break;
    }
    case 'cover': coverLoop(S, e, dt, setMode, knowsNow, dPl); break;
    case 'open': {
      // no usable cover: strafe and fire, keep trying to find cover
      if (!e.strafeT || t > e.strafeT) { e.strafeT = t + S.rng.float(0.9, 1.8); e.strafeDir = S.rng.sign(); }
      const toP = _b.set(P.position.x - e.position.x, 0, P.position.z - e.position.z);
      const d = toP.length() || 1; toP.multiplyScalar(1 / d);
      const side = _c.set(-toP.z, 0, toP.x).multiplyScalar(e.strafeDir);
      const radial = d < T.coverBand[0] ? -0.6 : d > T.coverBand[1] ? 0.7 : 0;
      e.wantDir = side.addScaledVector(toP, radial).normalize();
      e.moveSpeed = T.strafe; e.path = null;
      e.faceYaw = yawTo(e.position, e.lastKnown);
      A.aimW = 1; A.crouchTarget = 0;
      if (e.canSee && (e.burst || wantToken(S, e))) fireBurst(S, e, dt);
      else if (e.token && !e.burst) dropToken(S, e);
      if (t - e.modeT > 2.2 && pickCover(S, e, setMode, true) === false) e.modeT = t;
      break;
    }
    case 'orb': {
      e.moveSpeed = 0; A.aimW = 0.3;
      const g = A.gesture;
      A.riseTarget = 1; A.leanTarget = 0;
      if (g && !g.released && g.t >= g.dur * 0.52) { g.released = true; lobOrb(S, e); e.orbT = t + S.rng.float(T.orb.cooldown[0], T.orb.cooldown[1]); }
      if (!g || g.t >= g.dur) { A.gesture = null; setMode(e.cover ? 'cover' : 'open'); }
      break;
    }
    case 'search': {
      e.moveSpeed = T.walk * 1.5;
      A.aimW = 0.5; A.crouchTarget = 0;
      const moving = e.path && e.pathI < e.path.length;
      if (!moving) {
        e.faceYaw = e.yaw + dt * 1.2 * Math.sin(t * 0.7);
        if (t - e.modeT > 12) { e.state = 'investigate'; investigate(S, e, e.lastKnown); }
      }
      if (knowsNow) pickCover(S, e, setMode);
      break;
    }
    default: setMode('react');
  }
}

/**
 * Cover search + path. Expensive (cover scoring, LOS probes, A*), so it is time-sliced:
 * at most S.heavyLeft calls per AI tick; returns null when deferred (caller retries).
 */
function pickCover(S, e, setMode, quiet = false) {
  if (S.heavyLeft <= 0) return null;
  S.heavyLeft--;
  const P = S.player, T = e.T;
  const threat = e.canSee ? P.position : e.lastKnown;
  const threatEye = _e.set(threat.x, threat.y + 1.6, threat.z);
  if (e.canSee) threatEye.copy(P.eye);
  const flank = e.role === 'flanker';
  // flank: prefer a short swing (<= 14 m of travel) that ends > 60° off the player's facing
  let res = S.tactics.chooseCover(e, threat, threatEye, { band: T.coverBand, maxTravel: flank ? 14 : 18, flank, player: P, allies: S.enemies });
  if (flank && (!res || S.tactics.angleOffFacing(P, res.cp.position) < 1.05)) {
    const wide = S.tactics.chooseCover(e, threat, threatEye, { band: T.coverBand, maxTravel: 30, flank, player: P, allies: S.enemies });
    if (wide) res = wide;
  }
  if (res) {
    S.tactics.reserve(e, res.cp);
    e.peekSideV = res.side || 1;
    const ok = setPath(S, e, res.cp.position, flank);
    if (ok) { setMode(flank ? 'flank' : 'tocover'); if (flank) say(S, e, 'flank'); else if (!quiet) say(S, e, 'cover'); return true; }
    S.tactics.release(e);
  }
  if (e.mode !== 'open') setMode('open');
  return false;
}

function coverLoop(S, e, dt, setMode, knowsNow, dPl) {
  const t = S.time(), P = S.player, A = e.anim, T = e.T, cp = e.cover;
  if (!cp) { setMode('open'); return; }
  e.moveSpeed = 0; e.path = null;
  // stand on the point facing the threat side
  const off = hdist(e.position, cp.position);
  if (off > 0.25) { e.wantDir = _b.set(cp.position.x - e.position.x, 0, cp.position.z - e.position.z).normalize(); e.moveSpeed = Math.min(1.5, off * 3); }
  e.faceYaw = yawTo(e.position, knowsNow ? P.position : e.lastKnown);
  const low = cp.height === 'low';
  // validate at 2 Hz: flanked / too close -> relocate
  if ((e.validT ?? 0) < t && S.heavyLeft > 0) {
    e.validT = t + 0.5;
    const flanked = knowsNow && !S.tactics.protects(cp, P.eye, false);
    if (flanked || dPl < 4.5) { dropToken(S, e); S.tactics.release(e); say(S, e, 'cover'); pickCover(S, e, setMode, true); return; }
    // flanker role: after holding a while, swing around
    if (e.role === 'flanker' && t - e.modeT > 0.8 && S.tactics.angleOffFacing(P, e.position) < 1.05) { dropToken(S, e); pickCover(S, e, setMode); return; }
  }
  if (!e.phase) { e.phase = 'hide'; e.phaseT = t; e.hideFor = S.rng.float(0.4, 0.9); }
  const ph = e.phase, inPh = t - e.phaseT;
  const go = (p, extra = {}) => { e.phase = p; e.phaseT = t; Object.assign(e, extra); };
  switch (ph) {
    case 'hide':
      A.aimW = 0.25; A.crouchTarget = low ? 1 : 0.25; A.riseTarget = 0; A.leanTarget = 0;
      if (e.token || e.burst) { e.burst = null; e.blind = false; dropToken(S, e); }
      if (inPh > e.hideFor && (knowsNow || t - e.lastSeenT < 6)) {
        // orb lob from cover when the player hides or stays put
        const O = T.orb;
        if (t > (e.orbT ?? 4) && dPl > O.minDist && dPl < O.maxDist && S.rng.chance(O.chance) && !S.orbBusy(e)) {
          A.gesture = { kind: 'orb', t: 0, dur: 1.05, released: false };
          setMode('orb'); return;
        }
        if (wantToken(S, e)) go('peek');
        else e.phaseT = t - e.hideFor + 0.3;     // retry soon
      }
      break;
    case 'peek':
      A.aimW = 1; A.crouchTarget = low ? 1 : 0.2; A.riseTarget = low ? 1 : 0; A.leanTarget = low ? 0 : e.peekSideV;
      if (inPh > 0.28) go('fire', { burst: null });
      break;
    case 'fire': {
      A.aimW = 1; A.crouchTarget = low ? 1 : 0.2; A.riseTarget = low ? 1 : 0; A.leanTarget = low ? 0 : e.peekSideV;
      if (!e.canSee && !e.burst && inPh > 0.45) {
        // nothing to shoot: blind fire at the last known spot sometimes, else duck
        if (S.rng.chance(0.3) && t - e.lastSeenT < 4) { e.blind = true; fireBurst(S, e, dt, 2); }
        else { dropToken(S, e); go('hide', { hideFor: S.rng.float(0.8, 1.6) }); }
        break;
      }
      if (e.canSee || e.burst) {
        const done = fireBurst(S, e, dt);
        if (done) go('hold');
      }
      break;
    }
    case 'hold':
      A.aimW = 1;
      if (inPh > S.rng.float(0.18, 0.3)) {
        dropToken(S, e, 0.25);
        // stay up for a second burst when the player is exposed, else duck. While an ally
        // flanks, the frontal mages keep up the pressure (more second bursts, shorter hides).
        const press = S.enemies.some((o) => o !== e && o.alive && o.mode === 'flank');
        if (e.canSee && S.rng.chance(press ? 0.75 : 0.4) && wantToken(S, e)) go('fire', { burst: null });
        else go('hide', { hideFor: S.rng.float(T.burst.cover[0], T.burst.cover[1]) * (press ? 0.6 : 1) });
      }
      break;
    default: go('hide');
  }
}

/** Fire a burst over several ticks. Returns true when the burst has finished. */
function fireBurst(S, e, dt, countOverride) {
  const t = S.time(), T = e.T, P = S.player, A = e.anim;
  if (!e.burst) {
    const n = countOverride || S.rng.int(T.burst.count[0], T.burst.count[1]);
    e.burst = { left: n, next: t + 0.05, pauseUntil: 0 };
  }
  const B = e.burst;
  if (B.left > 0 && t >= B.next) {
    const origin = socket(e, 'wandTip', V());
    const target = e.blind ? _a.copy(e.lastKnown).setY(e.lastKnown.y + 1.1) : P.getAimPoint(_a);
    const dir = aimDir(S, e, origin, target, 38, e.blind ? 2.5 : 1);
    cast(S, e, 'mage_bolt', origin, dir);
    A.recoil.kick(9);
    B.left--; B.next = t + T.burst.interval;
    if (B.left === 0) B.pauseUntil = t + S.rng.float(T.burst.pause[0], T.burst.pause[1]);
  }
  if (B.left === 0 && t >= B.pauseUntil) { e.burst = null; e.firstBurst = false; e.blind = false; return true; }
  return false;
}

// ---------------------------------------------------------------------------- wraith
function wraith(S, e, dt) {
  const t = S.time(), P = S.player, A = e.anim, T = e.T;
  const knowsNow = t - e.lastSeenT < 1.5;
  const dPl = hdist(e.position, P.position);
  A.aimTarget.copy(P.getAimPoint(_a)); A.aimW = 1; A.lookTarget = knowsNow ? P.eye : null;
  if (!e.mode) { e.mode = 'react'; e.modeT = t; }
  const setMode = (m) => { e.mode = m; e.modeT = t; };
  switch (e.mode) {
    case 'react':
      e.moveSpeed = 0; e.faceYaw = yawTo(e.position, e.lastKnown);
      if (t >= e.reactT) setMode('orbit');
      break;
    case 'hunt': {
      e.moveSpeed = T.run; e.faceYaw = null;
      if (!e.path || e.pathI >= e.path.length || t - e.modeT > 6) setPath(S, e, e.lastKnown);
      if (knowsNow) setMode('orbit');
      break;
    }
    case 'orbit': {
      if (!knowsNow && t - e.lastSeenT > 2.5) { setMode('hunt'); setPath(S, e, e.lastKnown); break; }
      if (!e.strafeT || t > e.strafeT) { e.strafeT = t + S.rng.float(0.55, 1.3); e.strafeDir = S.rng.sign(); e.radialBias = S.rng.float(-0.4, 0.4); }
      const toP = _b.set(P.position.x - e.position.x, 0, P.position.z - e.position.z);
      const d = toP.length() || 1; toP.multiplyScalar(1 / d);
      const side = _c.set(-toP.z, 0, toP.x).multiplyScalar(e.strafeDir);
      const radial = d < T.orbit[0] ? -0.8 : d > T.orbit[1] ? 0.9 : e.radialBias;
      e.wantDir = side.addScaledVector(toP, radial).normalize();
      // blocked sideways? flip
      if (S.ctx.world.nav && (e.blockT ?? 0) < t) { e.blockT = t + 0.25; _d.copy(e.position).addScaledVector(e.wantDir, 1.2); if (!S.ctx.world.nav.clear(e.position, _d, 0.36)) e.strafeDir *= -1; }
      e.path = null; e.moveSpeed = T.strafe; e.faceYaw = yawTo(e.position, P.position);
      // wide flank through the nav graph
      if (t - e.modeT > 2.5 && (e.flankT ?? 0) < t && S.tactics.angleOffFacing(P, e.position) < 1.4) {
        e.flankT = t + S.rng.float(5, 8);
        const goal = flankGoal(S, e, S.rng.float(T.orbit[0], T.orbit[1]));
        if (goal && setPath(S, e, goal, true)) { setMode('flank'); say(S, e, 'flank'); break; }
      }
      wraithAttack(S, e, dt, dPl);
      break;
    }
    case 'flank': {
      e.moveSpeed = T.run; e.faceYaw = null;
      if (!e.path || e.pathI >= e.path.length || t - e.modeT > 7) setMode('orbit');
      if (e.canSee && dPl < 16) wraithAttack(S, e, dt, dPl, true);
      break;
    }
    case 'dash': {
      const k = (t - e.modeT) / T.dash.time;
      A.dash = Math.sin(clamp(k, 0, 1) * Math.PI);
      e.path = null; e.faceYaw = yawTo(e.position, P.position);
      e.wantDir = _b.set(P.position.x - e.position.x, 0, P.position.z - e.position.z).normalize();
      e.moveSpeed = T.dash.speed; e.rawSpeed = true;
      if (!e.dashHit && P.alive && P.position.distanceTo(e.position) < T.dash.reach + 0.4) {
        e.dashHit = true;
        const dir = _c.subVectors(P.position, e.position).setY(0.2).normalize();
        if (S.ctx.spells && S.ctx.spells.dealDamage) S.ctx.spells.dealDamage(P, T.dash.damage, { part: 'body', kind: 'wraith_dash', position: P.getAimPoint(V()), direction: dir.clone(), attacker: e, sourcePosition: e.position.clone() });
        if (P.addShake) P.addShake(0.25);
      }
      if (k >= 1 || e.dashHit) { e.rawSpeed = false; A.dash = 0; dropToken(S, e, 0.6); setMode('retreat'); e.retreatDir = S.rng.sign(); }
      break;
    }
    case 'retreat': {
      const toP = _b.set(P.position.x - e.position.x, 0, P.position.z - e.position.z).normalize();
      e.wantDir = _c.set(-toP.z * e.retreatDir, 0, toP.x * e.retreatDir).addScaledVector(toP, -1.1).normalize();
      e.moveSpeed = T.run; e.path = null; e.faceYaw = yawTo(e.position, P.position);
      if (t - e.modeT > 0.9) setMode('orbit');
      break;
    }
    default: setMode('orbit');
  }
}

function wraithAttack(S, e, dt, dPl, boltOnly = false) {
  const t = S.time(), T = e.T, A = e.anim, P = S.player;
  if (!e.canSee || t < e.reactT) return;
  if (A.gesture && A.gesture.kind === 'bolt') {
    const g = A.gesture;
    if (!g.released && g.t > g.dur * 0.45) {
      g.released = true;
      const origin = socket(e, 'handR', V());
      cast(S, e, 'wraith_bolt', origin, aimDir(S, e, origin, P.getAimPoint(_a), 28));
      e.firstBurst = false;
    }
    if (g.t >= g.dur) { A.gesture = null; dropToken(S, e, 0.3); }
    return;
  }
  if (!boltOnly && dPl < T.dash.range && dPl > 2.5 && t > (e.dashT ?? 0) && wantToken(S, e)) {
    e.dashT = t + S.rng.float(T.dash.cooldown[0], T.dash.cooldown[1]);
    e.dashHit = false; e.mode = 'dash'; e.modeT = t;
    return;
  }
  if (t > (e.boltT ?? 0) && wantToken(S, e)) {
    e.boltT = t + S.rng.float(T.bolt.cooldown[0], T.bolt.cooldown[1]);
    A.gesture = { kind: 'bolt', t: 0, dur: 0.5, released: false };
  }
}

function flankGoal(S, e, radius) {
  const P = S.player, nav = S.ctx.world.nav;
  if (!nav) return null;
  let best = null, bestS = -Infinity;
  for (let k = 0; k < 10; k++) {
    const side = k % 2 ? 1 : -1;
    const ang = P.yaw + Math.PI + side * S.rng.float(0.5, 1.3);   // behind-ish, either side
    const p = _a.set(P.position.x - Math.sin(ang) * radius, P.position.y, P.position.z - Math.cos(ang) * radius);
    const n = nav.nearestNode(p, 6);
    if (!n || Math.abs(n.position.y - P.position.y) > 2) continue;
    const off = S.tactics.angleOffFacing(P, n.position);
    const s = off - n.position.distanceTo(p) * 0.2 - n.position.distanceTo(e.position) * 0.03;
    if (s > bestS) { bestS = s; best = n.position.clone(); }
  }
  return best;
}

// ---------------------------------------------------------------------------- sentinel
function sentinel(S, e, dt) {
  const t = S.time(), P = S.player, A = e.anim, T = e.T;
  const knowsNow = t - e.lastSeenT < 2;
  const dPl = hdist(e.position, P.position);
  A.aimTarget.copy(P.getAimPoint(_a)); A.lookTarget = knowsNow ? P.eye : null;
  A.aimW = 0.6;
  if (!e.mode) { e.mode = 'react'; e.modeT = t; }
  const g = A.gesture;
  // gestures in progress own the body
  if (g && g.kind === 'slam') {
    e.moveSpeed = 0; e.path = null;
    if (g.t < g.dur * 0.55) e.faceYaw = yawTo(e.position, P.position);
    if (!g.released && g.t >= g.dur * 0.64) { g.released = true; slam(S, e); }
    if (g.t >= g.dur) { A.gesture = null; dropToken(S, e, 0.8); }
    return;
  }
  if (g && g.kind === 'throw') {
    e.moveSpeed = 0; e.faceYaw = yawTo(e.position, P.position);
    if (!g.released && g.t >= g.dur * 0.56) {
      g.released = true;
      const origin = socket(e, g.side > 0 ? 'handR' : 'handL', V());
      const dir = aimDir(S, e, origin, P.getAimPoint(_a), 55);
      dir.y += 0.012 * origin.distanceTo(P.position) / 10;     // shard gravity compensation
      dir.normalize();
      if (e.volley === T.shard.count) S.ctx.events.emit(S.EV.ENEMY_CAST, { enemy: e, kind: 'sentinel_shard', origin: origin.clone(), direction: dir.clone() });
      if (S.ctx.spells && S.ctx.spells.cast) S.ctx.spells.cast({ kind: 'sentinel_shard', origin, direction: dir, team: 'enemy', owner: e, target: P });
      e.volley--;
    }
    if (g.t >= g.dur) {
      A.gesture = null;
      if (e.volley > 0 && e.canSee) A.gesture = { kind: 'throw', t: 0, dur: 0.48, side: -g.side, released: false };
      else { dropToken(S, e, 0.5); e.shardT = t + S.rng.float(T.shard.cooldown[0], T.shard.cooldown[1]); e.firstBurst = false; }
    }
    return;
  }
  if (e.mode === 'react') { e.moveSpeed = 0; e.faceYaw = yawTo(e.position, e.lastKnown); if (t >= e.reactT) e.mode = 'advance'; return; }
  // slam when close
  if (dPl < T.slam.range && t > (e.slamT ?? 0) && P.alive) {
    e.slamT = t + S.rng.float(T.slam.cooldown[0], T.slam.cooldown[1]);
    A.gesture = { kind: 'slam', t: 0, dur: T.slam.windup / 0.62, released: false };
    if (S.ctx.lighting && S.ctx.lighting.flash) S.ctx.lighting.flash(e.position.clone().setY(e.position.y + 1.2), new THREE.Color(1, 0.4, 0.12), 6, 7, T.slam.windup);
    say(S, e, 'slam');
    return;
  }
  // advance / hold distance
  const want = !e.canSee || dPl > T.keep[1];
  if (want) {
    e.moveSpeed = dPl > 18 ? T.run : T.walk;
    if (!e.path || e.pathI >= e.path.length || (e.repathT ?? 0) < t) { e.repathT = t + 1.5; setPath(S, e, e.canSee ? P.position : e.lastKnown); }
    e.faceYaw = e.canSee ? yawTo(e.position, P.position) : null;
  } else if (dPl < T.keep[0] && dPl > T.slam.range) {
    // close the last metres to slam
    e.moveSpeed = T.walk; e.path = null; e.wantDir = _b.set(P.position.x - e.position.x, 0, P.position.z - e.position.z).normalize();
    e.faceYaw = yawTo(e.position, P.position);
  } else { e.moveSpeed = 0; e.path = null; e.faceYaw = yawTo(e.position, P.position); }
  // shard volley
  const SH = T.shard;
  if (e.canSee && dPl > SH.minDist && dPl < SH.maxDist && t > (e.shardT ?? 0) && t >= e.reactT && wantToken(S, e)) {
    e.volley = SH.count;
    A.gesture = { kind: 'throw', t: 0, dur: 0.5, side: 1, released: false };
  }
}

function slam(S, e) {
  const T = e.T.slam;
  const fw = _a.set(-Math.sin(e.yaw), 0, -Math.cos(e.yaw));
  const pos = e.position.clone().addScaledVector(fw, 1.3);
  const ctx = S.ctx;
  ctx.events.emit(S.EV.ENEMY_CAST, { enemy: e, kind: 'sentinel_slam', origin: pos.clone(), direction: new THREE.Vector3(0, -1, 0) });
  ctx.events.emit(S.EV.EXPLOSION, { position: pos.clone(), radius: T.radius, kind: 'sentinel_slam', team: 'enemy', owner: e });
  if (ctx.spells && ctx.spells.radialDamage) ctx.spells.radialDamage(pos, T.radius, T.damage, { team: 'enemy', owner: e, kind: 'sentinel_slam', impulse: T.impulse, minFactor: 0.35 });
  if (ctx.lighting && ctx.lighting.flash) ctx.lighting.flash(pos.clone().setY(pos.y + 0.4), new THREE.Color(1, 0.45, 0.15), 22, 9, 0.35);
  const P = S.player;
  if (P.addShake) { const d = P.position.distanceTo(pos); P.addShake(clamp(0.55 - d * 0.04, 0.05, 0.55)); }
  S.fx.ring(pos, 0xff7a2a, T.radius);
}

// ---------------------------------------------------------------------------- dispatcher
export function think(S, e, dt) {
  const A = e.anim;
  e.rawSpeed = false;
  e.wantDir = null;
  if (A.gesture) A.gesture.t += dt;
  // stagger owns the body
  if (e.staggerT > 0) {
    e.staggerT -= dt;
    A.stagger = 1 - Math.max(0, e.staggerT) / e.staggerDur;
    if (e.staggerT <= 0) A.stagger = 0;
    e.moveSpeed = 0; e.path = null;
    if (A.gesture && A.gesture.kind !== 'orb') A.gesture = null;
    if (e.burst) { e.burst = null; dropToken(S, e); }
    return;
  }
  if (e.state === 'combat') {
    if (e.type === 'battlemage') battlemage(S, e, dt);
    else if (e.type === 'wraith') wraith(S, e, dt);
    else sentinel(S, e, dt);
  } else nonCombat(S, e, dt);
}

/** Integrate motion: path / wanted direction -> velocity -> moveCapsule. */
export function locomote(S, e, dt) {
  const T = e.T, ph = S.ctx.physics;
  const want = _a.set(0, 0, 0);
  if (e.wantDir) want.copy(e.wantDir).multiplyScalar(e.moveSpeed || 0);
  else if (e.path && e.pathI < e.path.length && e.moveSpeed > 0) S.tactics.follow(e, e.moveSpeed, want);
  // separation from allies
  for (const o of S.enemies) {
    if (o === e || !o.alive) continue;
    const dx = e.position.x - o.position.x, dz = e.position.z - o.position.z;
    const d2 = dx * dx + dz * dz, r = e.T.radius + o.T.radius + 0.25;
    if (d2 < r * r && d2 > 1e-6) { const d = Math.sqrt(d2); want.x += (dx / d) * (r - d) * 3; want.z += (dz / d) * (r - d) * 3; }
  }
  // accelerate toward the wanted velocity
  const acc = e.rawSpeed ? 80 : T.accel;
  const k = Math.min(1, acc * dt / Math.max(0.01, Math.hypot(want.x - e.velocity.x, want.z - e.velocity.z)));
  e.velocity.x += (want.x - e.velocity.x) * k;
  e.velocity.z += (want.z - e.velocity.z) * k;
  // knockback impulse
  if (e.push.lengthSq() > 1e-4) { e.velocity.add(e.push); e.push.set(0, 0, 0); }
  e.velocity.y = e.grounded ? Math.min(0, e.velocity.y) : e.velocity.y - 16 * dt;
  const delta = _b.copy(e.velocity).multiplyScalar(dt);
  if (delta.lengthSq() > 1e-10 || !e.grounded) {
    const r = ph.moveCapsule(e.position, Math.min(0.42, T.radius), e.capH, delta, { stepHeight: 0.45, snap: 0.35 });
    const moved = r.position.distanceTo(e.position);
    e.position.copy(r.position);
    e.grounded = r.grounded;
    if (r.grounded && e.velocity.y < 0) e.velocity.y = 0;
    if (r.hitWall) { const n = r.wallNormal; const vn = e.velocity.x * n.x + e.velocity.z * n.z; if (vn < 0) { e.velocity.x -= n.x * vn; e.velocity.z -= n.z * vn; } }
    void moved;
  }
  // stuck detection -> repath
  const t = S.time();
  if (e.path && e.pathI < e.path.length && t - e.stuckT > 1.6) {
    if (e.position.distanceTo(e.stuckP) < 0.35) { const goal = e.pathGoal; if (goal) setPath(S, e, goal); e.stuckCount = (e.stuckCount || 0) + 1; if (e.stuckCount > 3) { e.path = null; e.stuckCount = 0; } }
    e.stuckT = t; e.stuckP.copy(e.position);
  }
  // facing
  const sp = Math.hypot(e.velocity.x, e.velocity.z);
  let target = e.faceYaw;
  if (target === null || target === undefined) target = sp > 0.4 ? Math.atan2(-e.velocity.x, -e.velocity.z) : e.yaw;
  const dy = wrapA(target - e.yaw);
  const maxT = T.turn * dt * (sp > 3 ? 1.3 : 1);
  e.yaw = wrapA(e.yaw + clamp(dy, -maxT, maxT));
}
