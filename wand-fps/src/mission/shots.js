// OWNER: mission. Critique shots for item "mission": each stage is entered
// through ctx.mission.start()/skipTo() and run on the engine clock with the
// HUD on (banner, objective, subtitles, ritual / escape bars, results screen).
// Camera work is scripted (fixed feet + look) so every capture frame lands on
// a set-piece beat; the "player" fires with a tiny auto-aim (aimFire) so the
// fights read as fights.
import * as THREE from 'three';

const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const _t = new THREE.Vector3();
const wrap = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

/** Feet at `feet`, eye looking at `look`. */
function place(ctx, feet, look) {
  ctx.player.teleport(feet.clone(), 0, 0);
  lookAt(ctx, look, 1);
}

/** Turn the view toward `point` (k = blend per tick, 1 = snap). */
function lookAt(ctx, point, k = 1) {
  const p = ctx.player, eye = p.eye;
  const dx = point.x - eye.x, dy = point.y - eye.y, dz = point.z - eye.z;
  const yaw = Math.atan2(-dx, -dz), pitch = Math.atan2(dy, Math.hypot(dx, dz));
  p.setLook(p.yaw + wrap(yaw - p.yaw) * k, p.pitch + (pitch - p.pitch) * k);
}

/**
 * Aim at the nearest enemy matching `filter` and fire in short bursts (so the
 * wand is not mid-reload on the capture frame). `los`: only targets in line of
 * sight; otherwise suppress the nearest one behind its cover. Returns the target.
 */
function aimFire(ctx, s, tick, filter, { k = 0.18, los = true } = {}) {
  const p = ctx.player;
  let best = null, bd = Infinity;
  for (const e of ctx.ai.enemies) {
    if (!e.alive || (filter && !filter(e))) continue;
    const d = e.position.distanceTo(p.position);
    if (d < bd && (!los || ctx.physics.lineOfSight(p.eye, e.getAimPoint(_t)))) { bd = d; best = e; }
  }
  s.release('fire');
  if (!best) return null;
  best.getAimPoint(_t);
  lookAt(ctx, _t, k);
  if (p.canFire && p.canFire() && tick % 120 < 36) s.hold('fire');
  return best;
}

export default [
  {
    name: 'mission_infiltrate',
    items: ['mission'],
    desc: '작전 1 잠입: (a) 시작 — 다리 위 성문 앞, 작전 배너 + 에블린의 첫 대사 + 목표; (b) 안뜰 경보 — 족쇄가 끊긴 받침대 위에서 깨어난 석상 파수병의 포효(룬 충격파), 전투술사의 경보 대사.',
    frames: 450,
    renderFrames: 1,
    captureFrames: [170, 446],
    setup(ctx) {
      ctx.flags.godMode = true;
      ctx.mission.start();
    },
    script(tick, s, ctx) {
      // (b) step up to the pedestal and raise the alarm next to the dormant guardian
      if (tick === 2 * 300) {
        place(ctx, v3(-2.3, 0, 2.6), v3(0, 2.2, -3.6));
        const g = ctx.ai.enemies.find((e) => e.alive && e.tag === 'inf_guardian');
        if (g) ctx.ai.alarm(g.position, 0.6);
      }
      if (tick > 2 * 300) {
        const g = ctx.ai.enemies.find((e) => e.tag === 'inf_guardian');
        if (g) lookAt(ctx, v3(g.position.x + 0.2, g.position.y + 1.9, g.position.z), 0.25);
      }
    },
  },
  {
    name: 'mission_defend',
    items: ['mission'],
    desc: '작전 2 방어: 천구의 봉인 의식 — (a) 작전 배너, 의식 진행 막대, 의식 분위기 조명 속 천구의 제단; (b) 제단에서 돌아서 신랑을 따라 밀려오는 첫 파도(정문)에 반딧불로 응사, 맹약 지휘관의 도발.',
    frames: 520,
    renderFrames: 1,
    captureFrames: [200, 519],
    setup(ctx) {
      ctx.flags.godMode = true;
      ctx.mission.skipTo('defend', { beat: 'ritual', at: 1.0 });
      // inside the ritual circle (defend_area), at the foot of the dais
      place(ctx, v3(-1.6, 0.6, -83.6), v3(0, 2.4, -92.6));
    },
    script(tick, s, ctx) {
      if (tick < 2 * 250) return;
      // turn from the orrery to the nave: the first wave comes through the great doors
      if (tick < 2 * 300) { lookAt(ctx, v3(-1, 1.6, -60), 0.05); return; }
      aimFire(ctx, s, tick, (e) => !!e.tag && e.tag.startsWith('def_') && e.position.z > -84, { k: 0.06 });
    },
  },
  {
    name: 'mission_escape',
    items: ['mission'],
    desc: '작전 3 탈출: (a) 경보 — 붉은 조명과 종소리 속 작전 배너, 부서진 서쪽 문 너머 탈출로; (b) 성문 폐쇄 60초 경고, 안뜰을 가로질러 성문으로 달리며 성문 양옆 매복 전투술사와 교전.',
    frames: 560,
    renderFrames: 1,
    captureFrames: [150, 559],
    setup(ctx) {
      ctx.flags.godMode = true;
      ctx.mission.skipTo('escape', { at: 84 });
      place(ctx, v3(-5.2, 0.6, -66.5), v3(-16.3, 2.2, -59));
    },
    script(tick, s, ctx) {
      // through the cloister (spawns the courtyard ambush) into the courtyard
      if (tick === 2 * 220) place(ctx, v3(0, 0, -12.5), v3(0, 1.6, 0));
      if (tick === 2 * 224) place(ctx, v3(-4.6, 0, 3.0), v3(-1, 2.2, 30));
      if (tick > 2 * 224) {
        s.hold('forward', tick < 2 * 300);
        // the gate ambush is behind cover: suppress it
        if (tick > 2 * 300) aimFire(ctx, s, tick, (e) => e.tag === 'esc_court' && e.position.z > ctx.player.position.z, { k: 0.08, los: false });
        else lookAt(ctx, v3(-1, 2.2, 30), 0.1);
      }
    },
  },
  {
    name: 'mission_complete',
    items: ['mission'],
    desc: '작전 완료: 성문을 빠져나와 다리 위에서 성을 돌아봄 — 결과 화면(시간, 처치, 명중률, 헤드샷).',
    frames: 200,
    renderFrames: 1,
    setup(ctx) {
      ctx.flags.godMode = true;
      ctx.mission.skipTo('escape', { at: 96 });
      ctx.mission.debugStats({ elapsed: 512.4, kills: 34, shots: 402, pellets: 618, hits: 254, headshots: 9 });
      place(ctx, v3(0.8, 0, 49.5), v3(0, 14, 20));
    },
  },
];
