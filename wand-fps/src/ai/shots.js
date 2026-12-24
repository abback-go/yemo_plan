// OWNER: ai. Enemy close-ups (posed, in the level) and combat sequences.
import * as THREE from 'three';
import { beautyMode, lookAt, v3 } from '../debug/helpers.js';

/** Put the player camera at an eye position looking at a target. */
function camAt(ctx, eye, target) {
  const feet = eye.clone(); feet.y -= ctx.player.eyeHeight;
  ctx.player.teleport(feet, 0, 0);
  lookAt(ctx, target);
}
const yawFace = (from, to) => Math.atan2(-(to.x - from.x), -(to.z - from.z));
function nearestAnchor(ctx, type, p) {
  let best = null, bd = Infinity;
  for (const a of ctx.world.lightAnchors || []) {
    if (a.type !== type) continue;
    const d = a.position.distanceTo(p);
    if (d < bd) { bd = d; best = a; }
  }
  return best;
}
function snapMood(ctx) { if (ctx.lighting && ctx.lighting.snapMood) ctx.lighting.snapMood(); }

let SEQ = null;

export default [
  {
    name: 'ai_sentinel_closeup',
    items: ['ai'],
    desc: '석상 파수병 근접: 안뜰 화로 옆, 내려찍기 직전 자세. 갑주 판·용암빛 균열·투구 T자 시야창·등의 핵',
    frames: 6,
    setup(ctx) {
      beautyMode(ctx);
      snapMood(ctx);
      const br = nearestAnchor(ctx, 'brazier', v3(-6, 0, 8));
      const base = br ? br.position.clone().setY(0) : v3(-6, 0, 8);
      const pos = base.clone().add(v3(2.3, 0, -2.6));
      const cam = pos.clone().add(v3(1.05, 1.45, 2.35));
      const e = ctx.ai.spawn('sentinel', pos, { yaw: yawFace(pos, cam), tag: 'shot' });
      ctx.ai.pose(e, { aim: cam.clone(), look: cam.clone(), speed: 0.9, phase: 0.3, gesture: { kind: 'slam', u: 0.42, dur: 1.25 } });
      camAt(ctx, cam, pos.clone().add(v3(0, 1.35, 0)));
    },
  },
  {
    name: 'ai_wraith_closeup',
    items: ['ai'],
    desc: '창백한 망령 근접: 달빛 회랑, 떠 있는 두건 망령이 발톱을 뻗는다. 프레넬 반투명·리본·눈빛',
    frames: 8,
    setup(ctx) {
      beautyMode(ctx);
      snapMood(ctx);
      const c = ctx.world.cameras.cloister_walk;
      const floor = c.position.y - 1.65;
      const pos = v3(c.position.x - 0.15, floor, c.position.z - 3.0);
      const cam = v3(c.position.x + 0.5, floor + 1.55, c.position.z - 0.6);
      const e = ctx.ai.spawn('wraith', pos, { yaw: yawFace(pos, cam) + 0.25, tag: 'shot' });
      e.velocity.set(0.6, 0, 1.2);
      ctx.ai.pose(e, { aim: cam.clone(), look: cam.clone(), speed: 1.4, moveYaw: -0.5 });
      e.anim.aim = 1;
      camAt(ctx, cam, pos.clone().add(v3(0, 1.35, 0)));
    },
  },
  {
    name: 'ai_battlemage_closeup',
    items: ['ai'],
    desc: '잿빛 맹약 전투술사 근접: 대도서관 신랑, 지팡이를 겨누고 왼손에 잿불을 모으는 시전 자세',
    frames: 6,
    setup(ctx) {
      beautyMode(ctx);
      snapMood(ctx);
      // between the reading desks, lit by the desk candles at (3.8, -53) / (3.8, -59)
      const c = ctx.world.cameras.library_nave;
      const floor = c.position.y - 1.65;
      const pos = v3(2.3, floor, -56.2);
      const cam = v3(1.45, floor + 1.5, -54.5);
      // three-quarter view: aims past the camera's right so the wand arm reads in silhouette
      const e = ctx.ai.spawn('battlemage', pos, { yaw: yawFace(pos, cam) - 0.55, tag: 'shot' });
      ctx.ai.pose(e, { aim: cam.clone().add(v3(1.9, -0.25, 0.4)), look: cam.clone(), crouch: 0.15, glow: [1, 1.6, 1, 0.9] });
      camAt(ctx, cam, pos.clone().add(v3(0, 1.15, 0)));
    },
  },
  {
    name: 'ai_firefight_seq',
    items: ['ai'],
    desc: '안뜰 교전: 전투술사 2(엄폐·측면), 망령 1(선회·돌진), 파수병 1(전진·파편 투척). 플레이어는 반딧불로 응사(무적)',
    frames: 260,
    captureFrames: [40, 110, 180, 259],
    setup(ctx) {
      ctx.flags.hud = true; ctx.flags.viewmodel = true; ctx.flags.ai = true; ctx.flags.godMode = true; ctx.flags.mission = false;
      snapMood(ctx);
      const P = ctx.player;
      P.teleport(v3(-2, 0, 21), 0, 0.02);
      if (ctx.weapons && ctx.weapons.equip) ctx.weapons.equip('firefly', { instant: true });
      SEQ = { list: [] };
      const sp = [['battlemage', v3(-7, 0, 5)], ['battlemage', v3(6, 0, 3)], ['wraith', v3(1, 0, 6)], ['sentinel', v3(-1, 0, -4)]];
      for (const [type, p] of sp) SEQ.list.push(ctx.ai.spawn(type, p, { yaw: yawFace(p, P.position), alerted: true, tag: 'seq' }));
    },
    script(tick, s, ctx) {
      s.clear();
      if (!SEQ) return;
      const P = ctx.player;
      // track the nearest living enemy and fire in bursts
      let best = null, bd = Infinity;
      for (const e of SEQ.list) if (e && e.alive) { const d = e.position.distanceTo(P.position); if (d < bd) { bd = d; best = e; } }
      if (ctx.weapons && ctx.weapons.refill && tick % 60 === 0) ctx.weapons.refill();
      if (best) {
        const aim = best.getAimPoint(new THREE.Vector3());
        const d = aim.sub(P.eye).normalize();
        const yaw = Math.atan2(-d.x, -d.z), pitch = Math.asin(d.y);
        P.setLook(P.yaw + Math.atan2(Math.sin(yaw - P.yaw), Math.cos(yaw - P.yaw)) * 0.25, P.pitch + (pitch - P.pitch) * 0.25);
        if (tick > 60 && (tick % 70) < 34) s.hold('fire');
      }
      if (tick > 120 && tick < 170) s.hold('left');
    },
  },
  {
    name: 'ai_ragdoll_seq',
    items: ['ai'],
    desc: '사망 연출: 전투술사 머리 명중(별창) → 랙돌, 파수병 파쇄 → 갑주 조각·잔해 낙하',
    frames: 150,
    captureFrames: [6, 22, 50, 149],
    setup(ctx) {
      ctx.flags.hud = false; ctx.flags.viewmodel = false; ctx.flags.ai = true; ctx.flags.godMode = true; ctx.flags.mission = false;
      snapMood(ctx);
      const P = ctx.player;
      P.teleport(v3(-3, 0, 19), 0, -0.05);
      // both on open flagstones west of the fountain (basin r 3.4 m around (0, 12)) so the fall and the shatter read
      const m = v3(-3.6, 0, 14.6), st = v3(-6.8, 0, 12.0);
      SEQ = { mage: ctx.ai.spawn('battlemage', m, { yaw: yawFace(m, P.position), tag: 'seq' }), sent: ctx.ai.spawn('sentinel', st, { yaw: yawFace(st, P.position) - 0.4, tag: 'seq' }) };
      ctx.ai.pose(SEQ.mage, { aim: P.eye.clone(), crouch: 0.1 });
      lookAt(ctx, v3(-4.7, 1.0, 13.3));
    },
    script(tick, s, ctx) {
      s.clear();
      if (!SEQ || !ctx.spells) return;
      const P = ctx.player;
      if (tick === 4 && SEQ.mage.alive) {
        const head = new THREE.Vector3(0, 0.09, 0).applyMatrix4(SEQ.mage.rig.b('head').matrixWorld);
        const dir = head.clone().sub(P.eye).normalize();
        ctx.spells.cast({ kind: 'starlance_bolt', origin: P.eye.clone(), direction: dir, team: 'player', owner: P, weaponId: 'starlance' });
      }
      if (tick === 14 && SEQ.sent.alive) {
        const core = SEQ.sent.getAimPoint(new THREE.Vector3());
        const dir = core.clone().sub(P.eye).normalize();
        ctx.spells.dealDamage(SEQ.sent, 5000, { part: 'body', kind: 'shockwave_orb', position: core, direction: dir, attacker: P, explosion: true });
      }
    },
  },
];
