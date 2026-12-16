// OWNER: weapons. Gunplay / spell / equipment playtests on the private range
// (src/weapons/range.js, x = -900). Fresh page per scenario, engine clock only.
import * as THREE from 'three';
import { lightRange, RANGE_SPOTS } from './range.js';
import { WEAPON_DEFS, EQUIPMENT_DEFS } from './defs.js';

const f2 = (x) => (typeof x === 'number' ? x.toFixed(2) : String(x));
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

function recorder(ctx, types) {
  const log = [];
  for (const t of types) ctx.events.on(t, (p) => log.push({ type: t, tick: ctx.time.tick, t: ctx.time.t, p }));
  return { log, of: (t) => log.filter((e) => e.type === t) };
}
function stage(ctx, weapon, spot = 'lane') {
  ctx.flags.ai = false;
  lightRange(ctx);
  const s = RANGE_SPOTS[spot];
  ctx.player.teleport(s.pos.clone(), s.yaw, 0);
  ctx.weapons.refill();
  ctx.weapons.equip(weapon, { instant: true });
  return ctx.time.tick;
}
/** yaw / pitch that point the player's eye at a world point. */
function aimAt(ctx, target) {
  const d = target.clone().sub(ctx.player.eye).normalize();
  ctx.player.setLook(Math.atan2(-d.x, -d.z), Math.asin(d.y));
}
function laneForward(dist, y = 1.5, x = 0) {
  const p = RANGE_SPOTS.lane.pos;
  return V(p.x + x, y, p.z + dist);          // lane yaw = PI faces +Z
}
/** Fake hostile actor with a capsule body + head sphere (ctx.physics.addHitbox). */
function fakeActor(ctx, pos, health = 1000) {
  const a = {
    type: 'dummy', team: 'enemy', alive: true, health, position: pos.clone(), hits: [],
    damage(amount, info) {
      a.hits.push({ amount, part: info.part, tick: ctx.time.tick, multiplied: info.multiplied, headMul: info.headMul });
      const applied = Math.min(a.health, amount);
      a.health -= applied;
      const killed = a.health <= 0;
      if (killed) a.alive = false;
      return { applied, killed };
    },
  };
  ctx.physics.addHitbox({ actor: a, part: 'body', position: V(pos.x, pos.y + 0.95, pos.z), radius: 0.28, height: 1.4, surface: 'flesh' });
  ctx.physics.addHitbox({ actor: a, part: 'head', position: V(pos.x, pos.y + 1.8, pos.z), radius: 0.13, surface: 'flesh' });
  return a;
}

// ------------------------------------------------------------------ fire rate
function scenarioFireRate() {
  let rec, t0;
  const P = { firefly: [10, 250], starlance: [280, 700], hailstone: [740, 1200] };
  return {
    name: 'wpn_fire_rate', desc: '연사 속도 ±5%: 반딧불 750 / 별창 160(반자동 연타) / 우박 70 rpm', maxTicks: 1220,
    setup(ctx) { t0 = stage(ctx, 'firefly'); rec = recorder(ctx, [ctx.EV.WEAPON_FIRE]); },
    script(tick, s, ctx) {
      const k = ctx.time.tick - t0, W = ctx.weapons;
      s.clear();
      // never run dry: rate only
      for (const id of W.list) if (W.slots[id].charges < 3) W.setCharges(id, W.slots[id].maxCharges);
      if (k === P.starlance[0] - 20) W.equip('starlance', { instant: true });
      if (k === P.hailstone[0] - 20) W.equip('hailstone', { instant: true });
      ctx.player.setLook(RANGE_SPOTS.lane.yaw, 0);
      if (k >= P.firefly[0] && k < P.firefly[1]) s.hold('fire');
      if (k >= P.starlance[0] && k < P.starlance[1] && k % 3 === 0) s.tap('fire');
      if (k >= P.hailstone[0] && k < P.hailstone[1]) s.hold('fire');
    },
    assert(ctx) {
      const out = [];
      for (const id of ['firefly', 'starlance', 'hailstone']) {
        const ev = rec.of(ctx.EV.WEAPON_FIRE).filter((e) => e.p.id === id);
        const dts = [];
        for (let i = 1; i < ev.length; i++) dts.push(ev[i].t - ev[i - 1].t);
        const avg = dts.reduce((a, b) => a + b, 0) / Math.max(1, dts.length);
        const rpm = dts.length ? 60 / avg : 0;
        const want = WEAPON_DEFS[id].rpm;
        out.push({ name: `${id} ${want} rpm ±5%`, pass: dts.length >= 3 && Math.abs(rpm - want) / want <= 0.05, detail: `${f2(rpm)} rpm (${ev.length}발)` });
      }
      return out;
    },
  };
}

// ------------------------------------------------------------------ charges + reload
function scenarioChargesReload() {
  let rec, t0, st = { fired: 0, after5: null, ffStart: null, ffEnd: null, ffAfter: null, progMid: null, hsStartK: -1, hsEnd: null, hsAfter: null, hsCharges: [] };
  return {
    name: 'wpn_charges_reload', desc: '시전마다 마나 충전 1 감소, 영창 재장전으로 복구(반딧불 채널 / 우박 한 발씩)', maxTicks: 1400,
    setup(ctx) {
      t0 = stage(ctx, 'firefly');
      rec = recorder(ctx, [ctx.EV.WEAPON_FIRE, ctx.EV.WEAPON_RELOAD, 'weapons:charge']);
    },
    script(tick, s, ctx) {
      const k = ctx.time.tick - t0, W = ctx.weapons;
      s.clear();
      ctx.player.setLook(RANGE_SPOTS.lane.yaw, 0);
      const fires = rec.of(ctx.EV.WEAPON_FIRE).length;
      if (k >= 10 && fires < 5 && k < 200) s.hold('fire');
      if (k === 120) st.after5 = W.slots.firefly.charges;
      if (k === 130) s.tap('reload');
      const ffEnd = rec.of(ctx.EV.WEAPON_RELOAD).find((e) => e.p.id === 'firefly' && e.p.phase === 'end');
      const ffStart = rec.of(ctx.EV.WEAPON_RELOAD).find((e) => e.p.id === 'firefly' && e.p.phase === 'start');
      if (ffStart && !ffEnd && st.progMid === null && ctx.time.t - ffStart.t > ffStart.p.duration * 0.5) st.progMid = W.slots.firefly.reloadProgress;
      if (ffEnd && st.ffAfter === null) st.ffAfter = W.slots.firefly.charges;
      if (ffEnd && st.hsStartK < 0 && ctx.time.tick - ffEnd.tick > 30) {
        W.equip('hailstone', { instant: true });
        W.setCharges('hailstone', 2);
        st.hsStartK = k;
      }
      if (st.hsStartK > 0 && k === st.hsStartK + 10) s.tap('reload');
      const hsEnd = rec.of(ctx.EV.WEAPON_RELOAD).find((e) => e.p.id === 'hailstone' && e.p.phase === 'end');
      if (hsEnd && st.hsAfter === null) st.hsAfter = W.slots.hailstone.charges;
    },
    until() { return st.hsAfter !== null; },
    assert(ctx) {
      const R = rec.of(ctx.EV.WEAPON_RELOAD);
      const ffStart = R.find((e) => e.p.id === 'firefly' && e.p.phase === 'start');
      const ffEnd = R.find((e) => e.p.id === 'firefly' && e.p.phase === 'end');
      const hsStart = R.find((e) => e.p.id === 'hailstone' && e.p.phase === 'start');
      const hsCh = rec.of('weapons:charge').filter((e) => e.p.id === 'hailstone').map((e) => e.p.charges);
      const max = WEAPON_DEFS.firefly.maxCharges;
      const realDur = ffStart && ffEnd ? ffEnd.t - ffStart.t : -1;
      return [
        { name: '반딧불 5발 → 충전 32→27', pass: st.after5 === max - 5, detail: `${st.after5}` },
        { name: 'WEAPON_RELOAD start에 duration', pass: !!ffStart && ffStart.p.duration > 0, detail: ffStart ? `${f2(ffStart.p.duration)}s` : '없음' },
        { name: '실제 채널 시간 ≈ duration', pass: !!ffStart && Math.abs(realDur - ffStart.p.duration) < 0.05, detail: `${f2(realDur)}s` },
        { name: '재장전 중 reloadProgress 0..1 진행', pass: st.progMid !== null && st.progMid > 0.3 && st.progMid < 0.9, detail: f2(st.progMid) },
        { name: '반딧불 재장전 후 32', pass: st.ffAfter === max, detail: `${st.ffAfter}` },
        { name: '우박 한 발씩 2→3→4→5→6', pass: hsCh.join(',') === '3,4,5,6' && !!hsStart, detail: hsCh.join(',') },
        { name: '우박 재장전 후 6', pass: st.hsAfter === WEAPON_DEFS.hailstone.maxCharges, detail: `${st.hsAfter}` },
      ];
    },
  };
}

// ------------------------------------------------------------------ travel time
function scenarioTravel() {
  let rec, t0;
  return {
    name: 'wpn_travel_time', desc: '마법탄 비행시간: 명중 틱 > 시전 틱, 거리/속도와 일치(별창 450 / 반딧불 220 m/s)', maxTicks: 360,
    setup(ctx) { t0 = stage(ctx, 'starlance'); rec = recorder(ctx, [ctx.EV.SPELL_CAST, ctx.EV.SPELL_IMPACT]); },
    script(tick, s, ctx) {
      const k = ctx.time.tick - t0;
      s.clear();
      ctx.player.setLook(RANGE_SPOTS.lane.yaw, 0.02);
      if (k === 20) s.tap('fire');
      if (k === 120) ctx.weapons.equip('firefly', { instant: true });
      if (k === 150) s.tap('fire');
    },
    assert(ctx) {
      const out = [];
      for (const kind of ['starlance_bolt', 'firefly_bolt']) {
        const c = rec.of(ctx.EV.SPELL_CAST).find((e) => e.p.kind === kind);
        const i = c && rec.of(ctx.EV.SPELL_IMPACT).find((e) => e.p.projectile === c.p.projectile);
        if (!c || !i) { out.push({ name: `${kind} 시전·명중`, pass: false, detail: `cast ${!!c} impact ${!!i}` }); continue; }
        const dist = i.p.position.distanceTo(c.p.origin);
        const speed = ctx.spells.kinds[kind].speed;
        const expect = dist / speed / ctx.time.dt;
        const got = i.tick - c.tick;
        out.push({ name: `${kind} 명중 틱 > 시전 틱`, pass: i.tick > c.tick, detail: `${c.tick} → ${i.tick} (${f2(dist)} m)` });
        out.push({ name: `${kind} 비행 틱 ≈ 거리/속도 (±1.5)`, pass: Math.abs(got - expect) <= 1.5, detail: `${got} vs ${f2(expect)}` });
      }
      return out;
    },
  };
}

// ------------------------------------------------------------------ headshot
function scenarioHeadshot() {
  let rec, t0, dummy;
  return {
    name: 'wpn_headshot', desc: '가짜 액터(addHitbox 몸통 캡슐+머리 구): 별창 몸통 75 / 머리 ×2 = 150, DAMAGE·HIT_CONFIRM·KILL', maxTicks: 420,
    setup(ctx) {
      t0 = stage(ctx, 'starlance');
      dummy = fakeActor(ctx, V(RANGE_SPOTS.lane.pos.x + 1.4, 0, RANGE_SPOTS.lane.pos.z + 8), 200);
      rec = recorder(ctx, [ctx.EV.DAMAGE, ctx.EV.HIT_CONFIRM, ctx.EV.KILL]);
    },
    script(tick, s, ctx) {
      const k = ctx.time.tick - t0, P = dummy.position;
      s.clear();
      s.hold('ads', k >= 10);
      if (k >= 50 && k <= 72) aimAt(ctx, V(P.x, 0.95, P.z));
      if (k === 72) s.tap('fire');
      if (k >= 200 && k <= 232) aimAt(ctx, V(P.x, 1.8, P.z));
      if (k === 232) s.tap('fire');
    },
    assert(ctx) {
      const body = dummy.hits.find((h) => h.part === 'body'), head = dummy.hits.find((h) => h.part === 'head');
      const hc = rec.of(ctx.EV.HIT_CONFIRM), kill = rec.of(ctx.EV.KILL);
      const ratio = body && head ? head.amount / body.amount : 0;
      return [
        { name: '몸통 명중 75', pass: !!body && Math.abs(body.amount - WEAPON_DEFS.starlance.damage) < 0.5, detail: body ? f2(body.amount) : '빗나감' },
        { name: '머리 명중 ×2.0', pass: !!head && Math.abs(ratio - WEAPON_DEFS.starlance.headMul) < 0.02, detail: head ? `${f2(head.amount)} (×${f2(ratio)})` : '빗나감' },
        { name: 'info.multiplied=true (AI 재적용 금지 표시)', pass: !!head && head.multiplied === true, detail: head ? String(head.multiplied) : '-' },
        { name: 'HIT_CONFIRM 2건, 두 번째 headshot', pass: hc.length === 2 && hc[1].p.headshot === true, detail: hc.map((e) => e.p.part).join(',') },
        { name: 'DAMAGE 2건', pass: rec.of(ctx.EV.DAMAGE).length === 2, detail: `${rec.of(ctx.EV.DAMAGE).length}` },
        { name: 'KILL (헤드샷, starlance)', pass: kill.length === 1 && kill[0].p.headshot === true && kill[0].p.weaponId === 'starlance', detail: kill.length ? `${kill[0].p.weaponId} hs=${kill[0].p.headshot}` : '없음' },
      ];
    },
  };
}

// ------------------------------------------------------------------ ward
function scenarioWard() {
  let rec, t0, enemy;
  const st = { castK: -1, wardActiveAt: null, wardEndActive: null };
  function bolt(ctx) {
    const from = laneForward(12, 1.55);
    const dir = ctx.player.eye.clone().sub(from).normalize();
    return ctx.spells.cast({ kind: 'mage_bolt', origin: from, direction: dir, team: 'enemy', owner: enemy });
  }
  return {
    name: 'wpn_ward_blocks', desc: '수호 결계(X)가 적 마법탄을 막음: 결계 전 탄은 플레이어 피격, 결계 후 탄은 결계에 맞고 소멸, 6초 뒤 해제', maxTicks: 1000,
    setup(ctx) {
      t0 = stage(ctx, 'firefly');
      enemy = { type: 'mage', team: 'enemy', alive: true, position: laneForward(12, 0) };
      rec = recorder(ctx, [ctx.EV.DAMAGE, ctx.EV.SPELL_IMPACT, ctx.EV.EQUIP_USE]);
    },
    script(tick, s, ctx) {
      const k = ctx.time.tick - t0, E = ctx.weapons.equipment;
      s.clear();
      ctx.player.setLook(RANGE_SPOTS.lane.yaw, 0);
      if (k === 20) bolt(ctx);
      if (k === 120) s.tap('ward');
      if (k === 160) { st.wardActiveAt = E.ward.active; bolt(ctx); st.castK = k; }
      if (k === 120 + Math.round((EQUIPMENT_DEFS.ward.duration + 0.5) / ctx.time.dt)) st.wardEndActive = E.ward.active;
    },
    until(ctx) { return st.wardEndActive !== null; },
    assert(ctx) {
      const dmg = rec.of(ctx.EV.DAMAGE).filter((e) => e.p.target === ctx.player);
      const before = dmg.filter((e) => e.tick - t0 < 120), after = dmg.filter((e) => e.tick - t0 >= 120);
      const w = ctx.spells.wards ? [...ctx.spells.wards] : [];
      const imp = rec.of(ctx.EV.SPELL_IMPACT).filter((e) => e.tick - t0 >= 160);
      const E = ctx.weapons.equipment.ward;
      return [
        { name: '결계 전: 적 탄 플레이어 피격(대조군)', pass: before.length === 1, detail: `${before.length}건` },
        { name: '결계 활성', pass: st.wardActiveAt === true, detail: String(st.wardActiveAt) },
        { name: '결계 후: 플레이어 피해 없음', pass: after.length === 0, detail: `${after.length}건` },
        { name: '적 탄이 결계에 충돌(SPELL_IMPACT surface=ward)', pass: imp.some((e) => e.p.surface === 'ward'), detail: imp.map((e) => e.p.surface).join(',') || '없음' },
        { name: '6초 뒤 결계 해제 + 쿨다운 진행', pass: st.wardEndActive === false && E.cooldown > 0 && E.charges === 0, detail: `active=${st.wardEndActive} cd=${f2(E.cooldown)} / ${E.cooldownMax}` },
        { name: '해제 후 결계 목록 비움', pass: w.filter((x) => x.active !== false).length === 0, detail: `${w.length}` },
      ];
    },
  };
}

// ------------------------------------------------------------------ blink
function scenarioBlink() {
  let rec, t0, from = null, to = null, c1 = null, dashEnd = null, dashTicks = 0;
  return {
    name: 'wpn_blink', desc: '순보(V): player.dash로 ~0.18초에 약 6 m 이동(이후 플레이어 쪽 출구 관성은 별도), 충전 2 → 1, 쿨다운 시작', maxTicks: 200,
    setup(ctx) { t0 = stage(ctx, 'firefly'); rec = recorder(ctx, [ctx.EV.EQUIP_USE]); },
    script(tick, s, ctx) {
      const k = ctx.time.tick - t0;
      s.clear();
      ctx.player.setLook(RANGE_SPOTS.lane.yaw, 0);
      if (k === 30) { from = ctx.player.position.clone(); s.tap('blink'); }
      if (k === 31) c1 = ctx.weapons.equipment.blink.charges;
      if (k > 30 && ctx.player.dashing) dashTicks++;
      if (k > 31 && !ctx.player.dashing && dashEnd === null) dashEnd = ctx.player.position.clone();
      if (k === 100) to = ctx.player.position.clone();
    },
    until() { return to !== null; },
    assert(ctx) {
      const d = from && dashEnd ? Math.hypot(dashEnd.x - from.x, dashEnd.z - from.z) : 0;
      const total = from && to ? Math.hypot(to.x - from.x, to.z - from.z) : 0;
      const dashS = dashTicks * ctx.time.dt;
      const use = rec.of(ctx.EV.EQUIP_USE).filter((e) => e.p.kind === 'blink');
      const dur = use.length ? use[0].t : 0;
      const E = ctx.weapons.equipment.blink;
      return [
        { name: '순보 구간 이동 6±0.4 m', pass: Math.abs(d - EQUIPMENT_DEFS.blink.distance) <= 0.4, detail: `${f2(d)} m (출구 관성 포함 ${f2(total)} m)` },
        { name: '순보 시간 ≈ 0.18 s', pass: Math.abs(dashS - EQUIPMENT_DEFS.blink.duration) <= 0.02, detail: `${f2(dashS)} s` },
        { name: 'EQUIP_USE blink 발행', pass: use.length === 1, detail: `${use.length}건 @${f2(dur)}s` },
        { name: '충전 2 → 1, 쿨다운 진행', pass: c1 === EQUIPMENT_DEFS.blink.charges - 1 && E.cooldown > 0, detail: `charges=${c1} cd=${f2(E.cooldown)}` },
      ];
    },
  };
}

// ------------------------------------------------------------------ grip contact
// The viewmodel is evaluated every tick (no rendering in playtests) and the posed,
// CPU-skinned hands are measured against the implement shaft (viewmodel.gripReport).
const GRIP_MM = { pen: 1.5, gap: 2.0 };
function scenarioGrip() {
  let t0;
  const samples = [];
  const take = (ctx, label) => {
    const vm = ctx.weapons.viewmodel;
    const r = vm.gripReport('right');
    if (r) samples.push({ label, hand: '오른손', r });
    if (ctx.weapons.id === 'starlance') { const l = vm.gripReport('left'); if (l) samples.push({ label, hand: '왼손', r: l }); }
  };
  return {
    name: 'wpn_grip_contact',
    desc: `그립 접촉(CPU 스키닝 측정): 대기·연사 반동·재충전·질주·장비 투척(반딧불), 조준·조준 사격(별창, 양손) — 샤프트가 손등 쪽으로 나오지 않음, 관통 ≤ ${GRIP_MM.pen} mm, 손가락·엄지 접촉 간격 ≤ ${GRIP_MM.gap} mm`,
    maxTicks: 520,
    setup(ctx) { t0 = stage(ctx, 'firefly'); },
    script(tick, s, ctx) {
      const k = ctx.time.tick - t0, W = ctx.weapons;
      s.clear();
      ctx.player.setLook(RANGE_SPOTS.lane.yaw, 0);
      if (k >= 30 && k < 60) s.hold('fire');
      if (k === 80) W.setCharges('firefly', 0);
      if (k === 82) s.tap('reload');
      if (k >= 150 && k < 230) { s.hold('forward'); s.hold('sprint'); }
      if (k === 250) s.tap('shockwave');
      if (k === 320) W.equip('starlance', { instant: true });
      if (k >= 340 && k < 440) s.hold('ads');
      if (k === 410) s.tap('fire');
      W.viewmodel.frame(ctx.time.dt);
      if (k === 20) take(ctx, '반딧불 대기');
      if (k === 46) take(ctx, '반딧불 연사(반동)');
      if (k === 120) take(ctx, '반딧불 재충전');
      if (k === 220) take(ctx, '반딧불 질주');
      if (k === 262) take(ctx, '장비 투척(충격파)');
      if (k === 400) take(ctx, '별창 조준');
      if (k === 414) take(ctx, '별창 조준 사격');
    },
    until() { return samples.length >= 9; },
    assert() {
      const out = [];
      for (const { label, hand, r } of samples) {
        const pen = Math.max(r.palmPen, ...r.digits.map((d) => d.pen));
        const gaps = r.digits.map((d) => d.gap);
        const worst = r.digits.reduce((a, d) => (d.gap > a.gap ? d : a), r.digits[0]);
        out.push({
          name: `${label} ${hand}: 샤프트 손바닥 안 + 다섯 손가락 접촉`,
          pass: !r.backHand && pen <= GRIP_MM.pen && Math.max(...gaps) <= GRIP_MM.gap,
          detail: `손등 관통 ${r.backHand ? '있음' : '없음'}, 최대 관통 ${f2(pen)} mm, 간격 ${r.digits.map((d) => d.name + ' ' + f2(d.gap)).join(' / ')} (최대 ${worst.name})`,
        });
      }
      if (samples.length < 9) out.push({ name: '측정 9건', pass: false, detail: `${samples.length}건` });
      return out;
    },
  };
}

export default [scenarioFireRate(), scenarioChargesReload(), scenarioTravel(), scenarioHeadshot(), scenarioWard(), scenarioBlink(), scenarioGrip()];
