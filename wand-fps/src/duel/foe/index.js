// OWNER: duel/foe (stub by core, to be replaced). The sentinel duelist: a body from
// ctx.ai.spawn('sentinel') driven by an injected controller instead of the campaign brain.
// This version walks up to the player, faces him, takes damage and falls. It never attacks.
//
// Controller contract (ai/index.js): e.ctrl = { tick(e, dt), damage(e, amount, info) -> { applied, killed },
// settle?(e, steps) }: settle poses the body once at spawn (without it the campaign animator does).
// dt is action time (slow and hit-stop included). info from combat carries, besides the
// usual fields: poise, strength (0..1), normal; set info.weak = true when a weak spot was struck.
import * as THREE from 'three';
import { DEV } from '../events.js';
import { FOE_START } from '../arena/boot.js';
import { locomote } from '../../ai/brain.js';
import { animateHumanoid, hitReact } from '../../ai/anim.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const FOE = { health: 1500, poise: 100, poiseRegen: 12, poiseDelay: 2, approach: 5.5, near: 2.6, turn: 6 };

export function createFoe(ctx, duel) {
  const api = { enemy: null, poise: FOE.poise, maxPoise: FOE.poise, attack: null };
  let S = null, poiseT = 0;
  const partMul = { head: 1.5, limb: 0.85 };

  const ctrl = {
    tick(e, dt) {
      const p = ctx.player, d = V().subVectors(p.position, e.position).setY(0), dist = d.length();
      poiseT += dt;
      if (poiseT > FOE.poiseDelay) api.poise = Math.min(FOE.poise, api.poise + FOE.poiseRegen * dt);
      e.faceYaw = Math.atan2(-d.x, -d.z);
      const go = duel.foeAwake && p.alive && dist > FOE.near;
      e.wantDir = dist > 1e-3 ? d.multiplyScalar(1 / dist) : null;
      e.moveSpeed = go ? FOE.approach * Math.min(1, (dist - FOE.near) / 0.8 + 0.15) : 0;
      if (dt > 0) locomote(S, e, dt);
      const A = e.anim;
      A.aimW = 0; A.aim = 0;
      A.lookTarget = p.getAimPoint(V());
      animateHumanoid(ctx, e, dt);
    },
    damage(e, amount, info = {}) {
      if (!e.alive || amount <= 0) return { applied: 0, killed: false };
      const dmg = amount * (partMul[info.part] || 1), applied = Math.min(e.health, dmg);
      e.health -= applied;
      api.poise = Math.max(0, api.poise - (info.poise || 0)); poiseT = 0;
      e.shared.aiDissolve.value.w = Math.min(0.2, 0.05 + dmg / 900);         // a breath of light over the whole body, never a white-out
      const dir = (info.direction ? info.direction.clone() : V(0, 0, 1)).setY(0).normalize();
      if (e.health <= 0) { ctx.ai.kill(e, { ...info, amount: dmg, dir }); return { applied, killed: true }; }
      hitReact(e, dir, info.part || 'body', dmg);
      ctx.events.emit(DEV.FOE, { phase: 'flinch', attack: null, position: e.position.clone(), duration: 0.25, level: info.strength || 0 });
      if (api.poise <= 0) { api.poise = FOE.poise; e.staggerT = e.staggerDur = 1.4; e.anim.staggerDir.copy(dir); ctx.events.emit(DEV.FOE, { phase: 'stagger', attack: null, position: e.position.clone(), duration: 1.4, level: 1 }); }
      return { applied, killed: false };
    },
  };

  Object.assign(api, {
    FOE, ctrl,
    reset() {
      api.enemy = null; api.poise = FOE.poise; api.attack = null; poiseT = 0;
      if (!duel.withFoe) return;
      const at = duel.foeAt || FOE_START;
      S = S || { ctx, enemies: ctx.ai.enemies, tactics: ctx.ai.tactics, time: () => ctx.time.t };
      const e = ctx.ai.spawn('sentinel', at.position, { yaw: at.yaw, ctrl, tag: 'duel' });
      if (!e) throw new Error('duel: no sentinel body');
      e.T = { ...e.T, turn: FOE.turn, accel: 26 };
      e.health = e.maxHealth = FOE.health;
      e.hudReveal = false;
      api.enemy = e;
    },
    /** The player's blade met a blow of ours: { attack, perfect, poise, position, direction }. */
    parried(p) { api.poise = Math.max(0, api.poise - (p.poise || 0)); poiseT = 0; },
    stop() { api.enemy = null; },
  });
  return api;
}
