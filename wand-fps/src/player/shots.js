// OWNER: core (player). Movement critique shots (item: movement) on the
// private test course near x = +600 (src/player/course.js). Every shot is a
// multi-frame sequence driven by scripted input on the engine clock; a small
// Korean telemetry panel (src/player/telemetry.js) shows state/speed/eye/FOV.
import { buildCourse, SPOTS } from './course.js';
import { attachTelemetry } from './telemetry.js';

function stage(ctx, spot, yaw, pitch, title) {
  buildCourse(ctx);
  ctx.flags.hud = false;
  ctx.flags.viewmodel = true;
  ctx.flags.ai = false;
  ctx.player.teleport(spot.clone(), yaw, pitch);
  attachTelemetry(ctx, { title });
  return ctx.time.tick;
}

let t0 = 0;
const k = (tick) => tick - t0;

export default [
  {
    name: 'move_sprint_seq',
    items: ['movement'],
    desc: '수련장 열주 통로: 걷기 → 질주 진입(시야각 +6°, 보폭 흔들림) → 최고 속도',
    frames: 100,
    captureFrames: [16, 40, 66, 96],
    setup(ctx) { t0 = stage(ctx, SPOTS.sprintStart.clone().setZ(-3.5), 0, -0.05, '이동 계측 · 질주'); },
    script(tick, s) {
      const n = k(tick);
      s.clear();
      s.hold('forward');
      s.hold('sprint', n > 40 && n < 60);
    },
  },
  {
    name: 'move_slide_seq',
    items: ['movement'],
    desc: '질주 → 앉기로 슬라이드 진입(카메라 하강·롤·시야각) → 1.32 m 상인방 아래 통과 → 일어서기',
    frames: 128,
    captureFrames: [44, 60, 78, 100, 126],
    setup(ctx) { t0 = stage(ctx, SPOTS.slideStart, 0, -0.04, '이동 계측 · 슬라이드'); },
    script(tick, s) {
      const n = k(tick);
      s.clear();
      s.hold('forward', n < 300);
      s.hold('sprint', n < 20);
      if (n === 100) s.tap('crouch');
    },
  },
  {
    name: 'move_mantle_seq',
    items: ['movement'],
    desc: '1.8 m 턱으로 달려가 점프 → 맨틀(손 짚기 하강·롤·호 궤적) → 턱 위에 섬',
    frames: 124,
    captureFrames: [40, 66, 78, 90, 122],
    setup(ctx) { t0 = stage(ctx, SPOTS.mantle18.clone().setZ(-0.6), 0, 0.02, '이동 계측 · 맨틀'); },
    script(tick, s, ctx) {
      const p = ctx.player;
      s.clear();
      if (p.__shotMantled && p.state !== 'mantle') { if (k(tick) > 200 && k(tick) < 236) s.look(7, 0.5); return; }
      if (p.state === 'mantle') p.__shotMantled = true;
      s.hold('forward');
      if (!p.__shotJumped && p.position.z < -5.2) { s.tap('jump'); p.__shotJumped = true; }
    },
  },
  {
    name: 'move_lean_peek',
    items: ['movement'],
    desc: '기둥 뒤에서 오른쪽으로 기울여(0.45 m, 9°) 허수아비 확인 → 복귀 → 왼쪽 기울이기',
    frames: 130,
    captureFrames: [14, 34, 62, 128],
    setup(ctx) { t0 = stage(ctx, SPOTS.leanPeek, -0.1, -0.02, '이동 계측 · 기울이기'); },
    script(tick, s) {
      const n = k(tick);
      s.clear();
      s.hold('leanRight', n > 30 && n < 150);
      s.hold('leanLeft', n > 180);
    },
  },
];
