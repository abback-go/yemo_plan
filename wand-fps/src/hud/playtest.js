// OWNER: hud. Headless HUD scenarios: event wiring (kill feed, hitmarker,
// damage direction), compass maths, public API, flags (hud/menus) and the
// health feedback written to ctx.render.fx.
import * as THREE from 'three';

const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const fmt = (x) => (typeof x === 'number' ? x.toFixed(2) : String(x));

function base(ctx) {
  ctx.flags.ai = false; ctx.flags.mission = false; ctx.flags.hud = true; ctx.flags.menus = false;
  ctx.player.teleport(ctx.world.playerStart.position.clone(), 0, 0);
}

export default [
  {
    name: 'hud_feed_hitmarker',
    desc: '합성 KILL/HIT_CONFIRM → 킬피드 3줄(한국어 이름·무기), 헤드샷 히트마커, 처치 통계',
    maxTicks: 60,
    setup(ctx) { base(ctx); },
    script(tick, s, ctx) {
      const E = ctx.EV, pl = ctx.player;
      const k = (type, wid, hs) => {
        const v = { type, position: v3(0, 0, -10), team: 'enemy' };
        ctx.events.emit(E.HIT_CONFIRM, { target: v, part: hs ? 'head' : 'body', headshot: hs, killed: true, amount: 50 });
        ctx.events.emit(E.KILL, { victim: v, victimType: type, killer: pl, weaponId: wid, headshot: hs, position: v.position });
      };
      if (tick === 5) k('sentinel', 'firefly', false);
      if (tick === 15) k('wraith', 'hailstone', false);
      if (tick === 40) k('battlemage', 'starlance', true);
    },
    assert(ctx) {
      const st = ctx.hud.state();
      const feed = st.killfeed || [];
      return [
        { name: '킬피드 3줄', pass: feed.length === 3, detail: JSON.stringify(feed) },
        { name: '최신 항목이 맨 위(전투술사·별창)', pass: /등지기/.test(feed[0] || '') && /별창/.test(feed[0] || '') && /잿빛 맹약 전투술사/.test(feed[0] || ''), detail: feed[0] },
        { name: '석상 파수병·반딧불 표기', pass: feed.some((f) => /석상 파수병/.test(f) && /반딧불/.test(f)), detail: '' },
        { name: '헤드샷 히트마커(금색) 활성', pass: st.hitmarker.variant === 'head' && st.hitmarker.age < 0.3, detail: `${st.hitmarker.variant} age=${fmt(st.hitmarker.age)}` },
        { name: '처치·헤드샷 통계', pass: st.stats.kills === 3 && st.stats.headshots === 1, detail: `kills=${st.stats.kills} hs=${st.stats.headshots}` },
      ];
    },
  },
  {
    name: 'hud_damage_direction',
    desc: '북쪽을 볼 때 동쪽·남쪽에서 피격 → 피격 방향 호 각도(+90°/180°), fx.damage·fx.lowHealth',
    maxTicks: 90,
    setup(ctx) { base(ctx); ctx.flags.godMode = false; },
    script(tick, s, ctx) {
      const pl = ctx.player, p = pl.position;
      if (tick === 10) pl.damage(30, { sourcePosition: v3(p.x + 10, p.y + 1.4, p.z), kind: 'mage_bolt' });
      if (tick === 60) pl.damage(45, { sourcePosition: v3(p.x, p.y + 1.4, p.z + 12), kind: 'mage_bolt' });
    },
    assert(ctx) {
      const st = ctx.hud.state();
      const angs = st.arcs.map((a) => a.angle).sort((a, b) => a - b);
      const east = angs.find((a) => near(a, 90, 4));
      const south = angs.find((a) => near(Math.abs(a), 180, 4));
      return [
        { name: '피격 호 2개', pass: st.arcs.length === 2, detail: JSON.stringify(angs.map(fmt)) },
        { name: '동쪽 피격 = +90°', pass: east != null, detail: fmt(east) },
        { name: '남쪽 피격 = ±180°', pass: south != null, detail: fmt(south) },
        { name: 'fx.damage > 0.2', pass: st.fx.damage > 0.2, detail: fmt(st.fx.damage) },
        { name: '체력 25 → fx.lowHealth > 0.6', pass: ctx.player.health <= 25 && st.fx.lowHealth > 0.6, detail: `hp=${ctx.player.health} low=${fmt(st.fx.lowHealth)}` },
      ];
    },
  },
  {
    name: 'hud_compass_heading',
    desc: 'yaw → 나침반 방위(동 90°, 서 270°, 남 180°)와 목표 방위·거리',
    maxTicks: 30,
    setup(ctx) { base(ctx); },
    script(tick, s, ctx) {
      const pl = ctx.player;
      if (tick === 2) { pl.setLook(-Math.PI / 2, 0); ctx.__h1 = null; }
      if (tick === 8) ctx.__h1 = ctx.hud.state().heading;
      if (tick === 10) pl.setLook(Math.PI / 2, 0);
      if (tick === 16) ctx.__h2 = ctx.hud.state().heading;
      if (tick === 18) pl.setLook(Math.PI, 0);
      if (tick === 24) ctx.__h3 = ctx.hud.state().heading;
    },
    assert(ctx) {
      return [
        { name: '동쪽(yaw −π/2) = 90°', pass: near(ctx.__h1, 90, 0.5), detail: fmt(ctx.__h1) },
        { name: '서쪽(yaw +π/2) = 270°', pass: near(ctx.__h2, 270, 0.5), detail: fmt(ctx.__h2) },
        { name: '남쪽(yaw π) = 180°', pass: near(ctx.__h3, 180, 0.5), detail: fmt(ctx.__h3) },
      ];
    },
  },
  {
    name: 'hud_api_text',
    desc: '공개 API: banner/objective/prompt/subtitle/notify/showResults, flags.hud 숨김',
    maxTicks: 40,
    setup(ctx) { base(ctx); },
    script(tick, s, ctx) {
      const h = ctx.hud;
      if (tick === 2) {
        h.banner('작전 1 — 잠입', '달빛 안뜰을 건너 회랑으로', 4);
        h.objective('대도서관 정문을 열어라', v3(0, 1.5, -40), 0.5);
        h.prompt('[F] 문 열기');
        h.subtitle('에블린 바스', '문장을 확인해, 등지기.', 3);
        h.notify('체크포인트');
      }
      if (tick === 20) ctx.__mid = h.state();
      if (tick === 22) ctx.flags.hud = false;
      if (tick === 26) ctx.__hidden = h.state().hudOn;
      if (tick === 28) { ctx.flags.hud = true; h.showResults({ time: 600, kills: 20, accuracy: 0.5, headshots: 4 }); }
    },
    assert(ctx) {
      const m = ctx.__mid || {};
      const end = ctx.hud.state();
      return [
        { name: '배너 텍스트', pass: m.banner === '작전 1 — 잠입', detail: m.banner },
        { name: '목표 텍스트·진행률', pass: m.objective && m.objective.text === '대도서관 정문을 열어라' && m.objective.progress === 0.5, detail: JSON.stringify(m.objective) },
        { name: '상호작용 프롬프트', pass: m.prompt === '[F] 문 열기', detail: m.prompt },
        { name: '자막(화자+대사)', pass: (m.subtitles || []).some((x) => /에블린 바스/.test(x) && /등지기/.test(x)), detail: JSON.stringify(m.subtitles) },
        { name: '알림', pass: (m.notes || []).some((x) => /체크포인트/.test(x)), detail: JSON.stringify(m.notes) },
        { name: 'flags.hud=false → HUD 숨김', pass: ctx.__hidden === false, detail: String(ctx.__hidden) },
        { name: '결과 화면 열림', pass: end.menu === 'results', detail: String(end.menu) },
      ];
    },
  },
  {
    name: 'hud_menus_flag',
    desc: 'flags.menus=false면 타이틀 없음 → true로 바꾸면 타이틀 화면, menu() API로 일시정지/사망 전환',
    maxTicks: 40,
    setup(ctx) { base(ctx); },
    script(tick, s, ctx) {
      if (tick === 10) ctx.__m0 = ctx.hud.menuState;
      if (tick === 12) ctx.flags.menus = true;
      if (tick === 20) ctx.__m1 = ctx.hud.menuState;
      if (tick === 22) ctx.hud.menu('pause');
      if (tick === 26) ctx.__m2 = [ctx.hud.menuState, ctx.hud.state().hudOn];
      if (tick === 28) ctx.hud.menu(null);
      if (tick === 32) ctx.__m3 = [ctx.hud.menuState, ctx.hud.state().hudOn, ctx.flags.viewmodel];
    },
    assert(ctx) {
      return [
        { name: 'menus=false → 메뉴 없음', pass: ctx.__m0 === null, detail: String(ctx.__m0) },
        { name: 'menus=true → 타이틀', pass: ctx.__m1 === 'title', detail: String(ctx.__m1) },
        { name: '일시정지 중 HUD 숨김', pass: ctx.__m2[0] === 'pause' && ctx.__m2[1] === false, detail: JSON.stringify(ctx.__m2) },
        { name: '메뉴 닫힘 → HUD·뷰모델 복원', pass: ctx.__m3[0] === null && ctx.__m3[1] === true && ctx.__m3[2] === true, detail: JSON.stringify(ctx.__m3) },
      ];
    },
  },
  {
    name: 'hud_crosshair_states',
    desc: '조준선: 이동 시 확산, 별창 ADS 완전 숨김, 반딧불 ADS 점 유지, 질주 숨김',
    maxTicks: 200,
    setup(ctx) {
      base(ctx);
      ctx.hud.debug.weapon = { id: 'firefly', charges: 30, maxCharges: 32, reloading: false, ads01: 0 };
    },
    script(tick, s, ctx) {
      const d = ctx.hud.debug.weapon;
      s.clear();
      if (tick === 20) ctx.__still = ctx.hud.state().crosshairGap;
      s.hold('forward', (tick > 20 && tick < 70) || tick > 130);
      if (tick === 68) ctx.__moving = ctx.hud.state().crosshairGap;
      if (tick === 80) { d.id = 'starlance'; d.maxCharges = 6; d.charges = 6; d.ads01 = 1; }
      if (tick === 100) { const st = ctx.hud.state(); ctx.__lance = [st.crosshairTicks, st.crosshairDot]; }
      if (tick === 102) { d.id = 'firefly'; d.maxCharges = 32; d.charges = 30; }
      if (tick === 120) { const st = ctx.hud.state(); ctx.__fireflyAds = [st.crosshairTicks, st.crosshairDot]; d.ads01 = 0; }
      s.hold('sprint', tick > 130 && tick < 140);
      if (tick === 196) { const st = ctx.hud.state(); ctx.__sprint = [st.crosshairTicks, st.crosshairDot, ctx.player.sprinting]; }
    },
    assert(ctx) {
      return [
        { name: '이동 시 간격 증가', pass: ctx.__moving > ctx.__still + 3, detail: `${fmt(ctx.__still)} → ${fmt(ctx.__moving)} px` },
        { name: '별창 ADS: 틱·점 숨김', pass: ctx.__lance[0] === 0 && ctx.__lance[1] < 0.01, detail: JSON.stringify(ctx.__lance.map(fmt)) },
        { name: '반딧불 ADS: 틱 숨김·점 유지', pass: ctx.__fireflyAds[0] === 0 && ctx.__fireflyAds[1] > 0.5, detail: JSON.stringify(ctx.__fireflyAds.map(fmt)) },
        { name: '질주 중 숨김', pass: ctx.__sprint[2] === true && ctx.__sprint[0] < 0.05 && ctx.__sprint[1] < 0.05, detail: JSON.stringify(ctx.__sprint.map(fmt)) },
      ];
    },
  },
];
