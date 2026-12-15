// OWNER: core (player). Movement playtests on the private test course.
// Each scenario runs in a fresh page on the engine clock (tools/playtest.mjs).
import * as THREE from 'three';
import { buildCourse, SPOTS, FACTS } from './course.js';

const EVN = {
  slide: 'player:slide', mantle: 'player:mantle', land: 'player:land', jump: 'player:jump',
  sprint: 'player:sprint', step: 'player:footstep', dmg: 'player:damaged', heal: 'player:heal',
  death: 'player:death', respawn: 'player:respawn',
};
const f2 = (x) => (typeof x === 'number' ? x.toFixed(2) : String(x));

/** Small helper: records events with tick + payload. */
function recorder(ctx, types) {
  const log = [];
  for (const t of types) ctx.events.on(t, (p) => log.push({ type: t, tick: ctx.time.tick, t: ctx.time.t, p }));
  return { log, of: (t) => log.filter((e) => e.type === t) };
}
function place(ctx, spot, yaw = 0) {
  buildCourse(ctx);
  ctx.flags.ai = false;
  ctx.player.teleport(spot.clone(), yaw, 0);
}

// Each scenario keeps its own closure state (fresh page per scenario).
function scenarioSpeeds() {
  let rec, t0, st = { walk: [], sprint: [], crouch: [], fireBreak: null, canFireSprint: null, sprintStart: 0 };
  return {
    name: 'move_speeds', desc: '걷기 4.6 / 질주 6.6 / 앉아 걷기 2.6 m/s, 질주는 시전·조준으로 끊김', maxTicks: 900,
    setup(ctx) { place(ctx, SPOTS.sprintStart); rec = recorder(ctx, [EVN.sprint]); t0 = ctx.time.tick; },
    script(tick, s, ctx) {
      const k = tick - t0, p = ctx.player;
      s.clear();
      if (k < 180) { s.hold('forward'); if (k > 120) st.walk.push(p.moveSpeed); }
      else if (k < 400) { s.hold('forward'); s.hold('sprint', k < 200); if (k > 330) { st.sprint.push(p.moveSpeed); if (st.canFireSprint === null) st.canFireSprint = p.canFire(); } }
      else if (k === 400) { s.hold('forward'); s.hold('fire'); }
      else if (k === 401) { s.hold('forward'); st.fireBreak = !p.sprinting; }
      else if (k < 420) { s.hold('forward'); }
      else if (k === 420) { s.hold('forward'); s.tap('crouch'); }
      else if (k < 640) { s.hold('forward'); if (k > 560) st.crouch.push(p.moveSpeed); }
    },
    assert(ctx) {
      const avg = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
      const w = avg(st.walk), sp = avg(st.sprint), c = avg(st.crouch);
      return [
        { name: '걷기 속도 4.6±0.1', pass: Math.abs(w - 4.6) < 0.1, detail: `${f2(w)} m/s` },
        { name: '질주 속도 6.6±0.15 (래치)', pass: Math.abs(sp - 6.6) < 0.15, detail: `${f2(sp)} m/s` },
        { name: '앉아 걷기 2.6±0.1', pass: Math.abs(c - 2.6) < 0.1, detail: `${f2(c)} m/s` },
        { name: '질주 중 canFire()=false', pass: st.canFireSprint === false, detail: String(st.canFireSprint) },
        { name: '시전 입력 즉시 질주 해제', pass: st.fireBreak === true, detail: String(st.fireBreak) },
        { name: 'PLAYER_SPRINT start/stop 발행', pass: rec.of(EVN.sprint).some((e) => e.p.start) && rec.of(EVN.sprint).some((e) => !e.p.start), detail: `${rec.of(EVN.sprint).length}건` },
      ];
    },
    trace: [EVN.sprint],
  };
}

function scenarioSlide() {
  let rec, t0, startPos = null, endPos = null, minEye = 9, maxRoll = 0, maxSpeed = 0, crouchedAfter = null, startT = 0, endT = 0, passedLintel = false;
  return {
    name: 'move_slide', desc: '질주 중 앉기 → 슬라이드 0.9 s, 4–6.5 m, 눈높이 하강, 상인방 아래 통과', maxTicks: 600,
    setup(ctx) { place(ctx, SPOTS.slideStart); rec = recorder(ctx, [EVN.slide]); t0 = ctx.time.tick; },
    script(tick, s, ctx) {
      const k = tick - t0, p = ctx.player;
      s.clear();
      s.hold('forward', k < 300);
      s.hold('sprint', k < 20);
      if (k === 100) s.tap('crouch');
      if (p.state === 'slide') {
        if (!startPos) { startPos = p.position.clone(); startT = ctx.time.t; }
        minEye = Math.min(minEye, p.eye.y - p.position.y);
        maxRoll = Math.max(maxRoll, Math.abs(ctx.render.camera.rotation.z));
        maxSpeed = Math.max(maxSpeed, p.moveSpeed);
        if (p.position.z < 0.55) passedLintel = true;
      } else if (startPos && !endPos) { endPos = p.position.clone(); endT = ctx.time.t; crouchedAfter = p.crouched; }
    },
    assert(ctx) {
      const ev = rec.of(EVN.slide);
      const dur = endT - startT, dist = startPos && endPos ? Math.hypot(endPos.x - startPos.x, endPos.z - startPos.z) : 0;
      return [
        { name: 'PLAYER_SLIDE start/end', pass: ev.length >= 2 && ev[0].p.start === true && ev[1].p.start === false, detail: ev.map((e) => e.p.start).join(',') },
        { name: '슬라이드 시간 0.75–1.0 s', pass: dur >= 0.75 && dur <= 1.0, detail: `${f2(dur)} s` },
        { name: '슬라이드 거리 4.0–6.5 m', pass: dist >= 4 && dist <= 6.5, detail: `${f2(dist)} m` },
        { name: '진입 속도 부스트 ≥ 8 m/s', pass: maxSpeed >= 8, detail: `${f2(maxSpeed)} m/s` },
        { name: '눈높이 ≤ 1.0 m', pass: minEye <= 1.0, detail: `${f2(minEye)} m` },
        { name: '카메라 롤 존재(1.5–6°)', pass: maxRoll > 0.026 && maxRoll < 0.11, detail: `${f2(maxRoll * 57.3)}°` },
        { name: '1.32 m 상인방 아래 통과', pass: passedLintel, detail: String(passedLintel) },
        { name: '종료 후 앉은 자세', pass: crouchedAfter === true, detail: String(crouchedAfter) },
      ];
    },
    trace: [EVN.slide],
  };
}

function scenarioSlideJump() {
  let t0, jumpSpeed = 0, airborne = false, slideCancelSpeed = 0, phase = 0;
  return {
    name: 'move_slide_jump', desc: '슬라이드 점프(관성 유지)와 슬라이드 캔슬', maxTicks: 700,
    setup(ctx) { place(ctx, SPOTS.sprintStart); t0 = ctx.time.tick; },
    script(tick, s, ctx) {
      const k = tick - t0, p = ctx.player;
      s.clear();
      s.hold('forward', true);
      s.hold('sprint', k < 10 || (k > 300 && k < 310));
      if (k === 90 || k === 390) s.tap('crouch');
      if (k === 130) s.tap('jump');                     // slide jump
      if (k > 130 && k < 140 && p.state === 'air') { airborne = true; jumpSpeed = Math.max(jumpSpeed, Math.hypot(p.velocity.x, p.velocity.z)); }
      if (k === 430) { s.tap('crouch'); phase = 1; }    // slide cancel
      if (k === 432) slideCancelSpeed = { speed: p.moveSpeed, state: p.state, crouched: p.crouched };
    },
    assert() {
      return [
        { name: '슬라이드 점프로 공중 진입', pass: airborne, detail: String(airborne) },
        { name: '슬라이드 점프 수평 속도 ≥ 6.5 m/s', pass: jumpSpeed >= 6.5, detail: `${f2(jumpSpeed)} m/s` },
        { name: '슬라이드 캔슬 → 서서 관성 유지', pass: slideCancelSpeed && slideCancelSpeed.state === 'ground' && !slideCancelSpeed.crouched && slideCancelSpeed.speed > 5, detail: JSON.stringify(slideCancelSpeed) },
      ];
    },
  };
}

function scenarioMantle(name, spot, ledgeH, expect, opts = {}) {
  let rec, t0, mantleStart = null, mantleEnd = null, maxY = 0, jumped = false;
  return {
    name, desc: `${ledgeH} m 턱 ${expect ? '맨틀 성공' : '맨틀 불가'}${opts.air ? ' (공중에서 전진 유지)' : ''}`, maxTicks: 420,
    setup(ctx) { place(ctx, spot); rec = recorder(ctx, [EVN.mantle, EVN.jump, EVN.land]); t0 = ctx.time.tick; },
    script(tick, s, ctx) {
      const k = tick - t0, p = ctx.player;
      s.clear();
      s.hold('forward', k < 300 && !mantleEnd);
      if (opts.air) { if (k === 78) s.tap('jump'); }
      else if (!jumped && p.position.z < -5.2) { s.tap('jump'); jumped = true; }
      if (p.state === 'mantle' && !mantleStart) mantleStart = ctx.time.t;
      if (mantleStart && !mantleEnd && p.state !== 'mantle') mantleEnd = ctx.time.t;
      maxY = Math.max(maxY, p.position.y);
    },
    assert(ctx) {
      const p = ctx.player, m = rec.of(EVN.mantle);
      if (!expect) {
        return [
          { name: '맨틀 이벤트 없음', pass: m.length === 0, detail: `${m.length}건` },
          { name: '턱 위로 올라가지 못함', pass: p.position.y < 0.2 && maxY < 1.3, detail: `y=${f2(p.position.y)} maxY=${f2(maxY)}` },
          { name: '점프는 수행됨', pass: rec.of(EVN.jump).length >= 1, detail: `${rec.of(EVN.jump).length}건` },
        ];
      }
      const dur = mantleEnd && mantleStart ? mantleEnd - mantleStart : 0;
      return [
        { name: 'PLAYER_MANTLE 발행', pass: m.length === 1 && Math.abs(m[0].p.height - ledgeH) < 0.08, detail: m.length ? `height=${f2(m[0].p.height)}` : '없음' },
        { name: '턱 위에 서 있음', pass: Math.abs(p.position.y - ledgeH) < 0.05 && p.grounded, detail: `y=${f2(p.position.y)} grounded=${p.grounded}` },
        { name: '턱 안쪽으로 이동', pass: p.position.z < -6.3, detail: `z=${f2(p.position.z)}` },
        { name: '맨틀 시간 0.35–0.65 s', pass: dur >= 0.35 && dur <= 0.65, detail: `${f2(dur)} s` },
      ];
    },
    trace: [EVN.mantle, EVN.jump, EVN.land],
  };
}

function scenarioVault() {
  let rec, t0, maxY = 0, kind = null, jumped = false, exitSpeed = null;
  return {
    name: 'move_vault', desc: '질주로 0.9 m × 0.3 m 낮은 벽 뛰어넘기', maxTicks: 300,
    setup(ctx) { place(ctx, SPOTS.vault); rec = recorder(ctx, [EVN.mantle, EVN.land]); t0 = ctx.time.tick; },
    script(tick, s, ctx) {
      const k = tick - t0, p = ctx.player;
      s.clear();
      s.hold('forward', k < 200); s.hold('sprint', k < 10);
      if (!jumped && p.position.z < -5.2) { s.tap('jump'); jumped = true; }
      if (p.state === 'mantle') kind = p.mantleKind;
      else if (kind && exitSpeed === null) exitSpeed = Math.hypot(p.velocity.x, p.velocity.z);
      maxY = Math.max(maxY, p.position.y);
    },
    assert(ctx) {
      const p = ctx.player;
      return [
        { name: '뛰어넘기(vault) 수행', pass: kind === 'vault', detail: String(kind) },
        { name: '벽 반대편 바닥 도달', pass: p.position.z < FACTS.vaultFar && p.position.y < 0.05 && p.grounded, detail: `z=${f2(p.position.z)} y=${f2(p.position.y)}` },
        { name: '벽 위를 넘는 궤적', pass: maxY > 0.9 && maxY < 1.3, detail: `maxY=${f2(maxY)}` },
        { name: '관성 유지 (≥ 4.5 m/s)', pass: exitSpeed > 4.5, detail: `${f2(exitSpeed)} m/s` },
      ];
    },
    trace: [EVN.mantle],
  };
}

function scenarioStairs() {
  let t0, maxY = 0, groundTicks = 0, ticks = 0, hardLandings = 0, reachedTop = false, rec;
  return {
    name: 'move_stairs', desc: '삼각형 메시 계단(0.18 m) 오르기 → 상자 계단(0.27 m) 내려가기, 접지 유지', maxTicks: 900,
    setup(ctx) { place(ctx, SPOTS.stairs); rec = recorder(ctx, [EVN.land, EVN.step]); t0 = ctx.time.tick; },
    script(tick, s, ctx) {
      const k = tick - t0, p = ctx.player;
      s.clear();
      s.hold('forward', p.position.z > -13.5);
      maxY = Math.max(maxY, p.position.y);
      if (p.position.y > 1.6 && p.position.z < -7) reachedTop = true;
      if (k > 5 && p.position.z > -13) { ticks++; if (p.grounded) groundTicks++; }
    },
    until(ctx) { return ctx.player.position.z < -13.5; },
    assert(ctx) {
      const p = ctx.player;
      hardLandings = rec.of(EVN.land).filter((e) => e.p.impactSpeed > 2.5).length;
      const steps = rec.of(EVN.step);
      const wood = steps.filter((e) => e.p.surface === 'wood').length;
      return [
        { name: '계단 꼭대기(1.62 m) 도달', pass: reachedTop && maxY > 1.6 && maxY < 1.7, detail: `maxY=${f2(maxY)}` },
        { name: '내려와 바닥 도착', pass: p.position.y < 0.02 && p.position.z < -13.4, detail: `y=${f2(p.position.y)} z=${f2(p.position.z)}` },
        { name: '접지 비율 ≥ 97%', pass: groundTicks / ticks >= 0.97, detail: `${((100 * groundTicks) / ticks).toFixed(1)}%` },
        { name: '내려갈 때 강한 착지 없음', pass: hardLandings === 0, detail: `${hardLandings}건` },
        { name: '발소리 표면 = 나무(계단)', pass: wood >= 2, detail: `wood ${wood}/${steps.length}` },
      ];
    },
    trace: [EVN.land],
  };
}

function scenarioStepUp() {
  let t0, phase = 0, y1 = 0, z2 = 0, y2 = 0, stepEye = [];
  return {
    name: 'move_step_up', desc: '0.42 m 단차는 자동으로 오르고 0.52 m 단차는 막힘', maxTicks: 500,
    setup(ctx) { place(ctx, SPOTS.step042); t0 = ctx.time.tick; },
    script(tick, s, ctx) {
      const k = tick - t0, p = ctx.player;
      s.clear();
      if (k < 150) { s.hold('forward', p.position.z > -6.0); stepEye.push(p.eye.y); }
      else if (k === 150) { y1 = p.position.y; p.teleport(SPOTS.step052.clone(), 0, 0); }
      else if (k < 330) s.hold('forward');
      else if (k === 330) { y2 = p.position.y; z2 = p.position.z; }
    },
    assert() {
      let maxJump = 0;
      for (let i = 1; i < stepEye.length; i++) maxJump = Math.max(maxJump, Math.abs(stepEye[i] - stepEye[i - 1]));
      return [
        { name: '0.42 m 단차 위로 올라섬', pass: Math.abs(y1 - 0.42) < 0.02, detail: `y=${f2(y1)}` },
        { name: '0.52 m 단차에서 막힘', pass: y2 < 0.02 && z2 > -5.0, detail: `y=${f2(y2)} z=${f2(z2)}` },
        { name: '눈높이 보간(틱당 ≤ 0.12 m)', pass: maxJump < 0.12, detail: `${f2(maxJump)} m` },
      ];
    },
  };
}

function scenarioRamps() {
  let t0, y20 = 0, y50 = 0, max50 = 0;
  return {
    name: 'move_ramps', desc: '20° 경사로는 오르고 50° 급경사는 미끄러져 못 오름', maxTicks: 700,
    setup(ctx) { place(ctx, SPOTS.ramp20); t0 = ctx.time.tick; },
    script(tick, s, ctx) {
      const k = tick - t0, p = ctx.player;
      s.clear();
      if (k < 240) s.hold('forward', p.position.z > -9.5);
      else if (k === 240) { y20 = p.position.y; p.teleport(SPOTS.ramp50.clone(), 0, 0); }
      else if (k < 600) { s.hold('forward'); s.hold('sprint', k < 250); max50 = Math.max(max50, p.position.y); }
      else if (k === 600) y50 = p.position.y;
    },
    assert() {
      return [
        { name: '20° 경사로 정상 도달', pass: y20 > 1.75, detail: `y=${f2(y20)}` },
        { name: '50° 경사 오르지 못함', pass: max50 < 0.9 && y50 < 0.6, detail: `max=${f2(max50)} end=${f2(y50)}` },
      ];
    },
  };
}

function scenarioTunnel() {
  let t0, minZ = 99, minZdash = 99, obbOk = true, phase = 0;
  return {
    name: 'move_no_tunnel', desc: '질주·순보로 5 cm 얇은 벽 / 회전 상자를 뚫지 못함', maxTicks: 700,
    setup(ctx) { place(ctx, SPOTS.thinWall); t0 = ctx.time.tick; },
    script(tick, s, ctx) {
      const k = tick - t0, p = ctx.player;
      s.clear();
      if (k < 240) { s.hold('forward'); s.hold('sprint', k < 10); minZ = Math.min(minZ, p.position.z); }
      else if (k === 240) { p.teleport(new THREE.Vector3(SPOTS.thinWall.x, 0, -4), 0, 0); }
      else if (k === 245) p.dash(new THREE.Vector3(0, 0, -1), 10, 0.12);
      else if (k > 245 && k < 300) minZdash = Math.min(minZdash, p.position.z);
      else if (k === 300) p.teleport(new THREE.Vector3(SPOTS.thinWall.x + 3.5, 0, -5), 0, 0);
      else if (k > 300 && k < 600) {
        s.hold('forward'); s.hold('sprint', k < 310);
        // rotated baffle (30°): capsule must stay outside its +n face while within its extent
        const cx = p.position.x - (SPOTS.thinWall.x + 3.5), cz = p.position.z + 9;
        const along = cx * 0.866 - cz * 0.5, across = cx * 0.5 + cz * 0.866;
        if (Math.abs(along) < 1.4 && across < 0.1 + 0.34 - 0.02 && across > -0.5) obbOk = false;
      }
    },
    assert(ctx) {
      return [
        { name: '질주로 얇은 벽 미통과', pass: minZ > -6.0 + 0.32, detail: `minZ=${f2(minZ)}` },
        { name: '순보(83 m/s)로 미통과', pass: minZdash > -6.0 + 0.32, detail: `minZ=${f2(minZdash)}` },
        { name: '회전 상자(OBB) 미통과', pass: obbOk, detail: `z=${f2(ctx.player.position.z)}` },
      ];
    },
  };
}

function scenarioLean() {
  let t0, blocked = 0, openL = 0, peek = 0, peekRoll = 0, offWall = 0, los0 = null, los1 = null;
  return {
    name: 'move_lean', desc: '기울이기 0.45 m + 9° 롤, 벽에 막히면 제한', maxTicks: 600,
    setup(ctx) { place(ctx, SPOTS.leanWall); t0 = ctx.time.tick; },
    script(tick, s, ctx) {
      const k = tick - t0, p = ctx.player;
      s.clear();
      if (k < 120) s.hold('leanRight');
      else if (k === 120) { blocked = p.lean; offWall = p.eye.x - p.position.x; }
      else if (k < 240) s.hold('leanLeft');
      else if (k === 240) { openL = p.lean; }
      else if (k === 250) p.teleport(SPOTS.leanPeek.clone(), 0, 0);
      else if (k === 252) los0 = ctx.physics.lineOfSight(p.eye, FACTS.dummy.clone().setY(1.3));
      else if (k > 250 && k < 400) s.hold('leanRight');
      else if (k === 400) { peek = p.lean; peekRoll = ctx.render.camera.rotation.z; los1 = ctx.physics.lineOfSight(p.eye, FACTS.dummy.clone().setY(1.3)); }
    },
    assert(ctx) {
      return [
        { name: '오른쪽 벽 때문에 기울이기 제한', pass: blocked < 0.4 && offWall < 0.2, detail: `lean=${f2(blocked)} offset=${f2(offWall)} m` },
        { name: '왼쪽(열림) 최대 기울이기', pass: openL < -0.97, detail: `lean=${f2(openL)}` },
        { name: '기둥 옆 오른쪽 엿보기', pass: peek > 0.97, detail: `lean=${f2(peek)}` },
        { name: '롤 ≈ −9°', pass: Math.abs(peekRoll * 57.2958 + 9) < 1.2, detail: `${f2(peekRoll * 57.2958)}°` },
        { name: '기울이기 전엔 기둥에 가려짐', pass: los0 === false, detail: String(los0) },
        { name: '엿보기 시 표적 가시선 확보', pass: los1 === true, detail: String(los1) },
      ];
    },
  };
}

function scenarioCrouch() {
  let t0, standZ = 0, underCrouched = null, underHeight = 0, exitStand = null, passed = false;
  return {
    name: 'move_crouch_ceiling', desc: '1.4 m 천장: 서서는 막히고 앉아서 통과, 천장 아래서 일어서지 못함', maxTicks: 1000,
    setup(ctx) { place(ctx, SPOTS.corridor); t0 = ctx.time.tick; },
    script(tick, s, ctx) {
      const k = tick - t0, p = ctx.player;
      s.clear();
      if (k < 200) s.hold('forward');
      else if (k === 200) { standZ = p.position.z; s.tap('crouch'); }
      else if (k < 330) s.hold('forward');
      else if (k === 330) { s.tap('crouch'); }                 // try to stand under the ceiling
      else if (k === 345) { underCrouched = p.crouched; underHeight = p.height; }
      else if (k < 800) { s.hold('forward'); if (p.position.z < -10.6) passed = true; }
      else if (k === 800) exitStand = !p.crouched;
    },
    assert() {
      return [
        { name: '서서는 천장 앞에서 막힘', pass: standZ > -6 + 0.3 && standZ < -5, detail: `z=${f2(standZ)}` },
        { name: '천장 아래에서 일어서기 차단', pass: underCrouched === true && underHeight < 1.4, detail: `crouched=${underCrouched} h=${f2(underHeight)}` },
        { name: '앉아서 통과', pass: passed, detail: String(passed) },
        { name: '빠져나오면 자동으로 일어섬', pass: exitStand === true, detail: String(exitStand) },
      ];
    },
  };
}

function scenarioHealth() {
  let rec, t0, r1, r2, r3, h35 = 0, h45 = 0, h60 = 0, aliveAfter = null;
  return {
    name: 'player_health', desc: '피해/사망/리스폰, 4 s 후 체력 재생', maxTicks: 1300,
    setup(ctx) { place(ctx, SPOTS.ragdoll); rec = recorder(ctx, [EVN.dmg, EVN.heal, EVN.death, EVN.respawn]); t0 = ctx.time.tick; },
    script(tick, s, ctx) {
      const k = tick - t0, p = ctx.player;
      if (k === 1) r1 = p.damage(60, { kind: 'test', position: p.eye.clone(), direction: new THREE.Vector3(0, 0, 1) });
      if (k === 1 + 420) h35 = p.health;                     // 3.5 s
      if (k === 1 + 540) h45 = p.health;                     // 4.5 s
      if (k === 1 + 720) h60 = p.health;                     // 6.0 s
      if (k === 800) { ctx.flags.godMode = true; r2 = p.damage(50, {}); ctx.flags.godMode = false; }
      if (k === 810) r3 = p.damage(500, { kind: 'test' });
      if (k === 900) p.respawn(SPOTS.ragdoll.clone(), 0);
      if (k === 905) aliveAfter = { alive: p.alive, health: p.health };
    },
    assert() {
      const d = rec.of(EVN.dmg)[0];
      return [
        { name: 'damage() → {applied:60, killed:false}', pass: r1 && r1.applied === 60 && r1.killed === false, detail: JSON.stringify(r1) },
        { name: 'PLAYER_DAMAGED payload', pass: d && d.p.health === 40 && d.p.sourcePosition && d.p.direction, detail: d ? `health=${d.p.health}` : '없음' },
        { name: '3.5 s까지 재생 없음', pass: Math.abs(h35 - 40) < 1e-6, detail: `${f2(h35)}` },
        { name: '4.5 s에 재생 중', pass: h45 > 40 && h45 < 100, detail: `${f2(h45)}` },
        { name: '6 s에 완전 회복', pass: h60 === 100, detail: `${f2(h60)}` },
        { name: 'PLAYER_HEAL 발행', pass: rec.of(EVN.heal).length >= 2, detail: `${rec.of(EVN.heal).length}건` },
        { name: 'godMode 피해 0', pass: r2 && r2.applied === 0, detail: JSON.stringify(r2) },
        { name: '치명상 → killed + PLAYER_DEATH', pass: r3 && r3.killed && rec.of(EVN.death).length === 1, detail: JSON.stringify(r3) },
        { name: '리스폰 → 생존·체력 100', pass: aliveAfter && aliveAfter.alive && aliveAfter.health === 100 && rec.of(EVN.respawn).length === 1, detail: JSON.stringify(aliveAfter) },
      ];
    },
    trace: [EVN.dmg, EVN.heal, EVN.death, EVN.respawn],
  };
}

function scenarioFootsteps() {
  let rec, t0;
  return {
    name: 'move_footsteps', desc: '발 디딤마다 PLAYER_FOOTSTEP (걷기 ≈ 3/s, 질주 ≈ 3.2/s)', maxTicks: 600,
    setup(ctx) { place(ctx, SPOTS.sprintStart); rec = recorder(ctx, [EVN.step]); t0 = ctx.time.tick; },
    script(tick, s) {
      const k = tick - t0;
      s.clear();
      s.hold('forward', k < 480);
      s.hold('sprint', k >= 240 && k < 250);
    },
    assert() {
      const st = rec.of(EVN.step);
      const walk = st.filter((e) => e.tick - t0 > 60 && e.tick - t0 <= 240).length / 1.5;
      const sprint = st.filter((e) => e.tick - t0 > 300 && e.tick - t0 <= 480).length / 1.5;
      const ok = st.every((e) => e.p.position && e.p.surface && typeof e.p.speed === 'number' && typeof e.p.crouched === 'boolean');
      return [
        { name: '걷기 보폭 2.6–3.4 걸음/s', pass: walk >= 2.6 && walk <= 3.4, detail: `${f2(walk)}/s` },
        { name: '질주 보폭 2.8–3.6 걸음/s', pass: sprint >= 2.8 && sprint <= 3.6, detail: `${f2(sprint)}/s` },
        { name: 'payload {position, surface, speed, crouched}', pass: ok && st.length > 0, detail: st.length ? st[0].p.surface : '없음' },
      ];
    },
  };
}

export default [
  scenarioSpeeds(), scenarioSlide(), scenarioSlideJump(),
  scenarioMantle('move_mantle_10', SPOTS.mantle10, 1.0, true),
  scenarioMantle('move_mantle_18', SPOTS.mantle18, 1.8, true),
  scenarioMantle('move_mantle_18_air', SPOTS.mantle18.clone().setZ(-1.2), 1.8, true, { air: true }),
  scenarioMantle('move_mantle_26_fail', SPOTS.mantle26, 2.6, false),
  scenarioVault(), scenarioStairs(), scenarioStepUp(), scenarioRamps(), scenarioTunnel(),
  scenarioLean(), scenarioCrouch(), scenarioHealth(), scenarioFootsteps(),
];
