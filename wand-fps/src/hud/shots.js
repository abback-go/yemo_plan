// OWNER: hud. Critique shots for item "hud". Each shot stages a combat
// situation on the engine clock. Where a producing system is still a stub
// (weapons / ai / world.minimap) the shot feeds the HUD synthetic state
// through ctx.hud.debug and synthetic events; once the real system exists
// the same shot uses it instead (see stage()).
import * as THREE from 'three';

const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const CAMERAS = ['hud_combat', 'courtyard_hero', 'courtyard_gate', 'test_overview'];

/** World point relative to the player's feet/yaw: right, up, forward (metres). */
function rel(ctx, right, up, fwd) {
  const p = ctx.player, y = p.yaw;
  return v3(p.position.x + Math.cos(y) * right - Math.sin(y) * fwd, p.position.y + up, p.position.z - Math.sin(y) * right - Math.cos(y) * fwd);
}

/** Synthetic castle outline (courtyard → cloister → library) used only while world.minimap is missing. */
function syntheticMinimap() {
  const W = [];
  const seg = (x1, z1, x2, z2) => W.push([x1, z1, x2, z2]);
  const rect = (x0, z0, x1, z1) => { seg(x0, z0, x1, z0); seg(x1, z0, x1, z1); seg(x1, z1, x0, z1); seg(x0, z1, x0, z0); };
  const poly = (cx, cz, r, n) => { for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2; seg(cx + Math.cos(a) * r, cz + Math.sin(a) * r, cx + Math.cos(b) * r, cz + Math.sin(b) * r); } };
  // courtyard
  seg(-22, 30, -4, 30); seg(4, 30, 22, 30); seg(-22, 30, -22, -10); seg(22, 30, 22, -10);
  seg(-22, -10, -5, -10); seg(5, -10, 22, -10);
  seg(-4, 30, -4, 34); seg(4, 30, 4, 34);
  poly(0, 4, 3.2, 10); poly(0, 4, 1.2, 6);
  for (let z = 24; z >= -4; z -= 6) { rect(16.5, z - 0.5, 17.5, z + 0.5); rect(-17.5, z - 0.5, -16.5, z + 0.5); }
  rect(-12, 14, -8, 18); rect(8, 14, 12, 18); rect(-13, -5, -9, -2);
  // cloister
  seg(-20, -10, -20, -42); seg(20, -10, 20, -42);
  seg(-11, -16, -2, -16); seg(2, -16, 11, -16); seg(-11, -36, -2, -36); seg(2, -36, 11, -36);
  seg(-11, -16, -11, -24); seg(-11, -28, -11, -36); seg(11, -16, 11, -24); seg(11, -28, 11, -36);
  for (let z = -18; z >= -34; z -= 4) { rect(-11.4, z - 0.4, -10.6, z + 0.4); rect(10.6, z - 0.4, 11.4, z + 0.4); }
  // library
  seg(-20, -42, -3, -42); seg(3, -42, 20, -42); seg(-16, -42, -16, -100); seg(16, -42, 16, -100); seg(-16, -100, 16, -100);
  for (let z = -50; z >= -90; z -= 6) { seg(-14, z, -6, z); seg(6, z, 14, z); }
  poly(0, -94, 2.5, 8);
  return {
    bounds: { minX: -22, maxX: 22, minZ: -100, maxZ: 34 }, walls: W,
    zones: [
      { id: 'courtyard', min: { x: -22, z: -10 }, max: { x: 22, z: 30 } },
      { id: 'cloister', min: { x: -20, z: -42 }, max: { x: 20, z: -10 } },
      { id: 'library', min: { x: -16, z: -100 }, max: { x: 16, z: -42 } },
    ],
  };
}

function useBestCamera(ctx) {
  const cams = ctx.world.cameras || {};
  const name = CAMERAS.find((n) => cams[n]);
  if (name) {
    const c = cams[name];
    const feet = c.position.clone(); feet.y -= ctx.player.eyeHeight;
    ctx.player.teleport(feet, c.yaw, c.pitch);
  } else {
    const s = ctx.world.playerStart;
    ctx.player.teleport(s.position.clone(), s.yaw || 0, s.pitch || 0);
  }
}

/**
 * Common staging. Returns handles the script uses for synthetic events.
 * opts: { weapon, charges, health, enemies: [[type, right, fwd, revealed]], equipment }
 */
function stage(ctx, opts = {}) {
  const hud = ctx.hud;
  ctx.flags.hud = true; ctx.flags.viewmodel = true; ctx.flags.ai = false; ctx.flags.mission = false; ctx.flags.menus = false;
  useBestCamera(ctx);
  const st = { enemies: [] };
  // weapon
  const wid = opts.weapon || 'firefly';
  const W = ctx.weapons;
  const realWeapons = W && Array.isArray(W.list) && W.list.includes(wid) && typeof W.equip === 'function';
  if (realWeapons) {
    W.equip(wid);
    if (W.current && opts.charges != null) W.current.charges = opts.charges;
  } else {
    const max = { firefly: 32, starlance: 6, hailstone: 8 }[wid];
    hud.debug.weapon = { id: wid, charges: opts.charges ?? max, maxCharges: max, reloading: false, ads01: 0 };
  }
  st.realWeapons = realWeapons;
  // equipment (only faked while weapons is a stub)
  if (!realWeapons) hud.debug.equipment = opts.equipment || {
    shockwave: { charges: 0, cooldown: 4.6, cooldownMax: 12 },
    ward: { charges: 1, cooldown: 0, active: false },
    blink: { charges: 2, cooldown: 0 },
  };
  // enemies
  const AI = ctx.ai;
  for (const [type, right, fwd, revealed] of opts.enemies || []) {
    const pos = rel(ctx, right, 0, fwd);
    let e = null;
    if (AI && typeof AI.spawn === 'function') {
      const yaw = Math.atan2(ctx.player.position.x - pos.x, ctx.player.position.z - pos.z);
      try { e = AI.spawn(type, pos, { yaw, alerted: true, tag: 'hudshot' }); } catch (err) { e = null; }
    }
    if (!e) e = { type, position: pos, alive: true, team: 'enemy', hudReveal: !!revealed, fake: true };
    st.enemies.push(e);
  }
  if (st.enemies.some((e) => e.fake)) hud.debug.enemies = st.enemies.filter((e) => e.fake);
  if (!ctx.world.minimap) hud.debug.minimap = syntheticMinimap();
  if (opts.health != null) ctx.player.health = opts.health;
  return st;
}

let ST = null;
const player = (ctx) => ctx.player;
const kill = (ctx, victimType, weaponId, headshot, victim) => {
  const E = ctx.EV;
  const v = victim || { type: victimType, position: rel(ctx, 0, 0, 20), alive: false, team: 'enemy' };
  ctx.events.emit(E.HIT_CONFIRM, { target: v, part: headshot ? 'head' : 'body', headshot, killed: true, amount: 40 });
  ctx.events.emit(E.KILL, { victim: v, victimType, killer: player(ctx), weaponId, headshot, position: v.position });
};
const hit = (ctx, headshot = false) => {
  ctx.events.emit(ctx.EV.HIT_CONFIRM, { target: { type: 'battlemage' }, part: headshot ? 'head' : 'body', headshot, killed: false, amount: 14 });
};

export default [
  {
    name: 'hud_combat',
    items: ['hud'],
    desc: '전투 중 전체 HUD: 반딧불 장착, 이동 중 조준선 확산, 적 표식(미니맵·나침반), 목표 웨이포인트, 장비 쿨다운, 자막, 히트마커',
    frames: 96,
    setup(ctx) {
      ST = stage(ctx, {
        weapon: 'firefly', charges: 19,
        enemies: [['battlemage', -7, 16, true], ['sentinel', 9, 22, true], ['wraith', 4, 34, false]],
      });
      ctx.hud.objective('회랑을 지나 대도서관 정문에 도달하라', rel(ctx, -12, 1.6, 40), 0.4);
      ctx.hud.setStageLabel('작전 1 — 잠입');
    },
    script(tick, s, ctx) {
      s.clear();
      s.hold('left', tick > 120 && tick < 200);
      if (tick === 30) kill(ctx, 'sentinel', 'firefly', false);
      if (tick === 60 && ST.enemies[2]) ctx.events.emit(ctx.EV.ENEMY_CAST, { enemy: ST.enemies[2], kind: 'wraith_bolt' });
      if (tick === 70) ctx.hud.subtitle('에블린 바스', '등지기, 회랑 위쪽에 술사 둘. 기둥을 끼고 움직여.', 4);
      if (tick === 100) ctx.player.damage(36, { sourcePosition: ST.enemies[0].position.clone().setY(ST.enemies[0].position.y + 1.4), kind: 'mage_bolt' });
      if (!ST.realWeapons && tick > 150 && tick < 186 && tick % 7 === 0) ctx.events.emit(ctx.EV.WEAPON_FIRE, { id: 'firefly' });
      if (tick === 184) hit(ctx, false);
    },
  },
  {
    name: 'hud_killfeed_hitmarker',
    items: ['hud'],
    desc: '킬피드 4줄(무기 아이콘·헤드샷 표시)과 헤드샷 처치 히트마커(금색, 팝 스케일)',
    frames: 84,
    setup(ctx) {
      ST = stage(ctx, { weapon: 'starlance', charges: 1, enemies: [['battlemage', 3, 18, true]] });
      ctx.hud.objective('대도서관 정문 앞 술사들을 제압하라', rel(ctx, 3, 1.6, 30), null);
    },
    script(tick, s, ctx) {
      s.clear();
      if (tick === 12) kill(ctx, 'wraith', 'firefly', false);
      if (tick === 52) kill(ctx, 'battlemage', 'starlance', true);
      if (tick === 96) kill(ctx, 'sentinel', 'hailstone', false);
      if (tick === 150) hit(ctx, true);
      if (tick === 158) kill(ctx, 'battlemage', 'starlance', true);
    },
  },
  {
    name: 'hud_damage_dir',
    items: ['hud'],
    desc: '세 방향(좌후방·우측·전방 좌측)에서 피격: 피격 방향 호, 체력 바 감소(잔상), 저체력 붉은 가장자리, 근처 적 룬 구체 경고',
    frames: 96,
    setup(ctx) {
      ST = stage(ctx, { weapon: 'hailstone', charges: 5, enemies: [['battlemage', -14, -8, true], ['battlemage', 16, 3, true], ['wraith', -6, 18, true]] });
      ctx.hud.objective('회랑 동쪽 계단으로 후퇴하라', rel(ctx, 18, 1.6, 6), null);
    },
    script(tick, s, ctx) {
      s.clear();
      const dmg = (amount, src) => ctx.player.damage(amount, { sourcePosition: src, kind: 'mage_bolt' });
      if (tick === 110) dmg(24, rel(ctx, -14, 1.4, -8));
      if (tick === 150) dmg(22, rel(ctx, 16, 1.4, 3));
      if (tick === 176) dmg(20, rel(ctx, -6, 1.4, 18));
      // an enemy rune orb lands close on the right (grenade-style danger marker)
      // (HUD-only synthetic marker so the shot does not depend on spell fuse/physics timing)
      if (tick === 160) ctx.hud.debug.projectiles = [{ kind: 'mage_orb', team: 'enemy', alive: true, position: rel(ctx, 4.5, 0.2, -2.5) }];
    },
  },
  {
    name: 'hud_title_menu',
    items: ['hud'],
    desc: '타이틀 화면: 학원 문장, 잿빛 첨탑, 아스크레일 비전학원, 표어, 클릭하여 시작, 조작법',
    frames: 100,
    setup(ctx) {
      ctx.flags.hud = true; ctx.flags.ai = false; ctx.flags.mission = false;
      useBestCamera(ctx);
      ctx.player.setLook(ctx.player.yaw, ctx.player.pitch + 0.12);
      ctx.flags.menus = true;
    },
  },
  {
    name: 'hud_banner_objective',
    items: ['hud'],
    desc: '작전 시작 배너(작전 2 — 방어), 새 목표 패널(진행 막대), 상호작용 프롬프트, 알림, 자막 2줄',
    frames: 110,
    setup(ctx) {
      ST = stage(ctx, { weapon: 'firefly', charges: 6, enemies: [] });
    },
    script(tick, s, ctx) {
      s.clear();
      if (tick === 4) {
        ctx.events.emit(ctx.EV.MISSION_STAGE, { id: 'defend', index: 1, title: '방어', subtitle: '천구의 봉인 의식이 끝날 때까지 대도서관을 지켜라' });
        ctx.hud.objective('봉인 의식이 끝날 때까지 천구의 제단을 지켜라', rel(ctx, 2, 1.5, 26), 0.35);
        ctx.hud.notify('체크포인트');
      }
      if (tick === 60) ctx.hud.prompt('[F] 봉인 의식 시작');
      if (tick === 150) {
        if (ST.realWeapons) s.tap('reload');
        else { ctx.hud.debug.weapon.reloading = true; ctx.events.emit(ctx.EV.WEAPON_RELOAD, { id: 'firefly', phase: 'start', duration: 1.8 }); }
      }
      if (tick === 90) ctx.hud.subtitle('에블린 바스', '봉인이 시작되면 맹약이 몰려올 거야. 서가 사이를 지켜.', 5);
      if (tick === 150) ctx.hud.subtitle('잿빛 맹약 전투술사', '색인은 우리 것이다. 문을 부숴라!', 4);
    },
  },
  {
    name: 'hud_results',
    items: ['hud'],
    desc: '임무 완료 결과 화면: 시간·처치·정확도·헤드샷 카운트업 완료 상태',
    frames: 150,
    setup(ctx) {
      ctx.flags.hud = true; ctx.flags.ai = false; ctx.flags.mission = false; ctx.flags.menus = true; ctx.flags.viewmodel = false;
      useBestCamera(ctx);
      ctx.hud.showResults({ time: 754, kills: 38, accuracy: 0.47, headshots: 12 });
    },
  },
  {
    name: 'hud_menu_states',
    items: ['hud'],
    desc: '메뉴 상태 연속 캡처: 일시정지 → 조작법 → 사망(체크포인트 재시작 안내)',
    frames: 220,
    captureFrames: [40, 90, 218],
    setup(ctx) {
      ST = stage(ctx, { weapon: 'firefly', charges: 24, enemies: [['battlemage', -7, 16, true]] });
      ctx.hud.objective('회랑을 지나 대도서관 정문에 도달하라', rel(ctx, -12, 1.6, 40), 0.4);
      ctx.hud.setStageLabel('작전 1 — 잠입');
      ctx.flags.menus = true;
      ctx.hud.menu('pause');
    },
    script(tick, s, ctx) {
      if (tick === 100) ctx.hud.menu('controls');
      if (tick === 200) ctx.hud.menu('death');
    },
  },
];
