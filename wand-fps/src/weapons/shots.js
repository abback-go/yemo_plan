// OWNER: weapons. Viewmodel / gunplay critique shots (item: weapons).
// HUD hidden, viewmodel on, AI frozen. Staged on the private moonlit range
// (src/weapons/range.js, x = -900) so the implements read clearly whatever
// state the level lighting is in. Every sequence is driven by scripted input
// on the engine clock (deterministic).
import { lightRange, RANGE_SPOTS } from './range.js';

function stage(ctx, weapon, spot = 'lane') {
  ctx.flags.hud = false;
  ctx.flags.viewmodel = true;
  ctx.flags.ai = false;
  lightRange(ctx);
  const s = RANGE_SPOTS[spot];
  ctx.player.teleport(s.pos.clone(), s.yaw, s.pitch);
  ctx.weapons.refill();
  ctx.weapons.equip(weapon, { instant: true });
  return ctx.time.tick;
}

let t0 = 0;
const k = (tick) => tick - t0;

const SHOTS = [
  {
    name: 'wpn_firefly_idle',
    items: ['weapons'],
    desc: '반딧불(연사 완드) 정지 자세: 호두나무 조각 손잡이·가죽 감개·황동 발톱 받침의 호박 수정, 충전 보석 8개, 장갑 낀 오른손 그립과 왼손 영창 자세, 로브 소매',
    frames: 70,
    setup(ctx) { t0 = stage(ctx, 'firefly'); },
    script(tick, s) { s.clear(); },
  },
  {
    name: 'wpn_firefly_fire_seq',
    items: ['weapons'],
    desc: '반딧불 연사(750rpm): 총구 섬광·뷰모델 반동(뒤로·위로·롤)·카메라 상승, 볼트가 날아가는 궤적, 충전 보석이 줄어듦',
    frames: 72,
    captureFrames: [36, 40, 47, 70],
    setup(ctx) { t0 = stage(ctx, 'firefly'); },
    script(tick, s) { s.clear(); const n = k(tick); s.hold('fire', n >= 60 && n < 140); },
  },
  {
    name: 'wpn_starlance_ads',
    items: ['weapons'],
    desc: '별창(지팡이) 조준: 수정 렌즈 조준경(2.3배)이 화면 중앙에 정렬, 렌즈 레티클·은 고리, 한 발 발사 후 반동',
    frames: 96,
    captureFrames: [60, 74, 95],
    setup(ctx) { t0 = stage(ctx, 'starlance'); },
    script(tick, s) { s.clear(); const n = k(tick); s.hold('ads', n >= 30); if (n === 140) s.tap('fire'); },
  },
  {
    name: 'wpn_hailstone_fire_seq',
    items: ['weapons'],
    desc: '우박(산탄 포커스): 강철 손등판·황동 새장·서리 구슬, 궤도를 도는 파편 6개(=충전), 발사 시 파편 9개 원뿔 확산과 큰 반동',
    frames: 84,
    captureFrames: [40, 43, 48, 83],
    setup(ctx) { t0 = stage(ctx, 'hailstone'); },
    script(tick, s) { s.clear(); const n = k(tick); if (n === 78) s.tap('fire'); },
  },
  {
    name: 'wpn_reload_seq',
    items: ['weapons'],
    desc: '반딧불 재충전(채널링 1.85초): 완드를 세우고 왼손이 수정 위로 원을 그리며 룬이 궤도를 돈 뒤, 보석이 차례로 다시 빛남',
    frames: 132,
    captureFrames: [24, 50, 78, 98, 131],
    setup(ctx) { t0 = stage(ctx, 'firefly'); ctx.weapons.setCharges('firefly', 0); },
    script(tick, s) { s.clear(); const n = k(tick); if (n === 20) s.tap('reload'); },
  },
  {
    name: 'wpn_equipment_seq',
    items: ['weapons'],
    desc: '장비: 비전 충격파 투척(왼손 장전→투척, 포물선 구슬→폭발), 수호 결계(전방 반구 방벽), 순보(6m 돌진)',
    frames: 190,
    captureFrames: [16, 26, 70, 128, 160],
    setup(ctx) { t0 = stage(ctx, 'firefly', 'laneLeft'); },
    script(tick, s) {
      s.clear();
      const n = k(tick);
      if (n === 20) s.tap('shockwave');
      if (n === 200) s.tap('ward');
      if (n === 300) s.tap('blink');
      s.hold('forward', n >= 298 && n < 330);
    },
  },
];
// ---- grip close-up: lookdev camera parented to the hand (the first-person camera is unchanged).
// Views are authored in the hand's local frame (wrist origin, fingers -Z, back of hand +Y,
// thumb -X for the right hand). Background: the player looks up at the night sky.
// keyDir: key light offset in camera space [right, up, forward] (grazing light for the knuckles).
const FIST = [-0.004, -0.019, -0.063];
const GRIP_VIEWS = [
  { f: 14, desc: '엄지 쪽 측면', solo: 'right', space: 'handR', eye: [-0.19, 0.045, -0.085], target: FIST, up: [0, 1, 0] },
  { f: 21, desc: '손바닥 쪽(아래)', solo: 'right', space: 'handR', eye: [0.012, -0.205, -0.05], target: FIST, up: [0, 0, -1] },
  { f: 28, desc: '손등(손가락 쪽에서 스치는 빛)', solo: 'right', space: 'handR', eye: [0.03, 0.19, -0.02], target: [0, -0.004, -0.068], up: [0, 0, -1], keyDir: [-0.9, 2.2, 0.35] },
  { f: 35, desc: '3/4 정면(손가락 쪽)', solo: 'right', space: 'handR', eye: [0.07, -0.075, -0.2], target: FIST, up: [0, 1, 0] },
  { f: 42, desc: '엄지·검지 고리 3/4 위', solo: 'right', space: 'handR', eye: [-0.12, 0.12, -0.2], target: FIST, up: [0, 1, 0] },
  { f: 49, desc: '별창 그립 3/4', solo: 'right', space: 'handR', eye: [-0.13, 0.085, -0.175], target: [-0.002, -0.02, -0.066], up: [0, 1, 0], weapon: 'starlance' },
  { f: 56, desc: '별창 왼손(받침) 아래', solo: 'left', space: 'handL', eye: [-0.02, -0.21, -0.07], target: [0, -0.02, -0.06], up: [0, 0, -1], weapon: 'starlance' },
  { f: 63, desc: '왼손 영창 자세(반딧불)', solo: 'left', space: 'handL', eye: [0.06, -0.13, -0.19], target: [0, -0.02, -0.065], up: [0, 1, 0] },
];
// first-person tail (normal camera): sprint, then the left-hand shockwave throw
const FP = { look: 64, sprint: [66, 92], throwTap: 96, shots: [88, 102, 106] };
SHOTS.push({
  name: 'wpn_grip_closeup',
  items: ['weapons'],
  desc: '오른손 그립 클로즈업(룩데브 카메라, 손 기준): 반딧불 완드를 쥔 주먹 — ① 엄지 쪽 측면 ② 손바닥 쪽 ③ 손등(스치는 빛) ④ 3/4 정면 ⑤ 엄지·검지 고리, ⑥ 별창 그립, ⑦ 별창 받침 왼손, ⑧ 왼손 영창 자세. 이어서 1인칭 카메라로 ⑨ 질주 ⑩⑪ 충격파 투척(왼손) 중 오른손 그립 유지. 완드가 손바닥 안(엄지·검지 사이로 들어가 새끼 쪽 손바닥 밑동으로 나옴)에 자리 잡고 마디 진 손가락이 감싸는지, 장갑 가죽 결·솔기·스티치·관절 주름·마모·커프',
  frames: 107,
  captureFrames: GRIP_VIEWS.map((v) => v.f).concat(FP.shots),
  setup(ctx) { t0 = stage(ctx, 'firefly'); ctx.player.setLook(RANGE_SPOTS.lane.yaw, 0.95); },
  script(tick, s, ctx) {
    s.clear();
    const f = Math.floor((k(tick) - 1) / 2);
    const vm = ctx.weapons.viewmodel;
    if (f >= FP.look) {
      if (vm.debugView) { vm.debugView = null; ctx.player.setLook(RANGE_SPOTS.lane.yaw, 0); }
      const run = f >= FP.sprint[0] && f < FP.sprint[1];
      s.hold('forward', run); s.hold('sprint', run);
      if (k(tick) === FP.throwTap * 2 + 1) s.tap('shockwave');
      return;
    }
    const v = GRIP_VIEWS.find((q) => f <= q.f) || GRIP_VIEWS[GRIP_VIEWS.length - 1];
    const want = v.weapon || 'firefly';
    if (ctx.weapons.id !== want) ctx.weapons.equip(want, { instant: true });
    vm.debugView = { solo: v.solo, space: v.space, eye: v.eye, target: v.target, up: v.up, fov: 32, light: { key: 2.6, rim: 2.2, fill: 1, dir: v.keyDir } };
  },
});

// ---- extra check (item 'weapons-dbg'): every implement + equipment drawn in one run
// starting from the wand, to prove switching never compiles a program late.
const DBG = [{
  name: 'wpn_switch_check',
  items: ['weapons-dbg'],
  desc: '무기 전환 검사: 반딧불 → 별창(조준·시전) → 우박(시전·재장전) → 충격파·결계, lateProgramCompiles 0 확인용',
  frames: 330,
  captureFrames: [99, 120, 170, 230, 300, 329],
  setup(ctx) { t0 = stage(ctx, 'firefly'); },
  script(tick, s) {
    s.clear();
    const n = k(tick);
    s.hold('fire', n >= 40 && n < 70);
    if (n === 90) s.tap('weapon2');
    s.hold('ads', n >= 200 && n < 290);
    if (n === 260) s.tap('fire');
    if (n === 320) s.tap('weapon3');
    if (n === 420) s.tap('fire');
    if (n === 470) s.tap('reload');
    if (n === 560) s.tap('shockwave');
    if (n === 600) s.tap('ward');
  },
}];

export default SHOTS.concat(DBG);
