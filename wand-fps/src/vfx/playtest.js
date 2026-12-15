// OWNER: vfx. Playtests (engine clock, no rendering — preRender still runs every
// frame): API contract, fixed-capacity pools under stress, light-count / held
// light hygiene, and the real gameplay event flow (weapons → spells → vfx).
import * as THREE from 'three';
import { lightRange, RANGE_SPOTS } from '../weapons/range.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const f2 = (x) => (typeof x === 'number' ? x.toFixed(2) : String(x));

function stage(ctx) {
  ctx.flags.ai = false;
  lightRange(ctx);
  const s = RANGE_SPOTS.lane;
  ctx.player.teleport(s.pos.clone(), s.yaw, 0);
  return ctx.time.tick;
}
/** Lights in the world scene (R3: never changes after boot). */
function countLights(ctx) {
  let n = 0;
  const sc = ctx.render && ctx.render.scene;
  if (sc) sc.traverse((o) => { if (o.isLight) n++; });
  return n;
}
/** Range point in front of the lane spot (lane yaw = PI faces +Z, floor y = 0). */
const lane = (x, y, z) => V(RANGE_SPOTS.lane.pos.x + x, y, RANGE_SPOTS.lane.pos.z + z);

// ------------------------------------------------------------------ contract
function scenarioContract() {
  let t0, lights0 = 0;
  const visuals = [];
  const errors = [];
  let shapeOk = true, spawnOk = true, missingOk = true, decalOk = true, unknownOk = true;
  return {
    name: 'vfx_contract',
    desc: 'API 계약: features 선언·spells 폴백 해제, 모든 투사체 종류의 {update, impact, dispose}, spawn 이름 전부, 누락 인자 무해, 표면별 데칼 거부, 조명 수 불변',
    maxTicks: 260,
    setup(ctx) { t0 = stage(ctx); lights0 = countLights(ctx); },
    script(tick, s, ctx) {
      s.clear();
      const k = ctx.time.tick - t0;
      const vfx = ctx.vfx;
      try {
        if (k === 2) {
          for (const kind of [...Object.keys(ctx.spells.kinds), 'no_such_kind']) {
            const v = vfx.createProjectileVisual(kind);
            const ok = !!v && typeof v.update === 'function' && typeof v.impact === 'function' && typeof v.dispose === 'function';
            if (kind === 'no_such_kind') unknownOk = ok; else if (!ok) shapeOk = false;
            visuals.push({ kind, v, p: lane(-2 + visuals.length * 0.5, 1.4, 3), vel: V(0, 0, 20) });
          }
        }
        if (k > 2 && k < 60) for (const e of visuals) { e.p.addScaledVector(e.vel, ctx.time.dt); e.v.update(e.p, e.vel, ctx.time.dt, null); }
        if (k === 60) for (const e of visuals) { e.v.impact({ position: e.p.clone(), normal: V(0, 0, -1), surface: 'stone', kind: e.kind }); e.v.dispose(); }
        if (k === 62) for (const e of visuals) e.v.dispose();     // double dispose must be harmless
        if (k === 70) {
          const P = lane(0, 0, 6), N = V(0, 1, 0);
          const calls = [
            ['impact', { position: P, normal: N, surface: 'wood', kind: 'hail_shard' }],
            ['cast', { position: lane(0, 1.4, 1), direction: V(0, 0, 1), kind: 'mage_bolt' }],
            ['explosion', { position: P, radius: 3.6, kind: 'mage_orb' }],
            ['shockwave', { position: P, radius: 3, color: 0xff7a2a, team: 'enemy' }],
            ['debris', { position: P, count: 14, surface: 'stone' }],
            ['blink', { position: lane(0, 0, 2), direction: V(0, 0, 1) }],
            ['death', { position: P }],
            ['embers', { position: P }],
            ['sparks', { position: P, normal: N }],
            ['dust', { position: P }],
            ['decal', { position: P, normal: N, kind: 'scorch', surface: 'stone' }],
          ];
          for (const [name, p] of calls) if (vfx.spawn(name, p) !== true) { spawnOk = false; errors.push(name); }
          for (const name of ['impact', 'cast', 'explosion', 'shockwave', 'debris', 'blink', 'embers', 'sparks', 'dust', 'decal']) {
            if (vfx.spawn(name, {}) !== false) missingOk = false;
          }
          if (vfx.spawn('no_such_effect', { position: P }) !== false) missingOk = false;
          if (!vfx.decal(lane(1, 0, 5), N, 'runeBurn', 'stone')) decalOk = false;
          if (vfx.decal(lane(1, 0, 5), N, 'scorch', 'flesh')) decalOk = false;      // flesh / water / ethereal take no decals
          if (vfx.decal(lane(1, 0, 5), N, 'scorch', 'water')) decalOk = false;
          if (vfx.decal(null, N, 'scorch', 'stone')) decalOk = false;
          ctx.events.emit(ctx.EV.SPELL_IMPACT, { position: lane(0, 0, 4), normal: N, surface: 'stone', kind: 'starlance_bolt', projectile: null });
          ctx.events.emit(ctx.EV.SPELL_IMPACT, { kind: 'firefly_bolt' });             // no position: ignored
          ctx.events.emit(ctx.EV.EXPLOSION, { position: lane(0, 0, 8), radius: 4.6, kind: 'shockwave_orb' });
          ctx.events.emit(ctx.EV.ENEMY_DEATH, { enemy: null, position: lane(0, 0, 7) });
        }
      } catch (err) { errors.push(String(err && err.message || err)); }
    },
    assert(ctx) {
      const st = ctx.vfx.stats();
      const f = ctx.vfx.features || {};
      return [
        { name: 'features.projectiles / ward === true', pass: f.projectiles === true && f.ward === true, detail: JSON.stringify({ projectiles: f.projectiles, ward: f.ward }) },
        { name: 'spells 폴백 비주얼 해제', pass: ctx.spells.fallbackVisuals === false, detail: String(ctx.spells.fallbackVisuals) },
        { name: '모든 kind → {update, impact, dispose}', pass: shapeOk && visuals.length === Object.keys(ctx.spells.kinds).length + 1, detail: `${visuals.length - 1}종 + 미지 kind(${unknownOk ? '기본 비주얼' : '실패'})` },
        { name: '미지 kind 도 안전한 기본 비주얼', pass: unknownOk },
        { name: 'spawn 이름 11종 true', pass: spawnOk, detail: errors.length ? errors.join(', ') : 'ok' },
        { name: '누락 인자 / 미지 이름 → false (무해)', pass: missingOk },
        { name: '데칼: 돌 OK, 살·물·null 거부', pass: decalOk },
        { name: '이벤트 처리 예외 0', pass: st.counters.errors === 0 && errors.length === 0, detail: `errors=${st.counters.errors} ${errors.join('; ')}` },
        { name: '씬 조명 수 불변 (R3)', pass: countLights(ctx) === lights0, detail: `${lights0} → ${countLights(ctx)}` },
        { name: '보유 조명 반납 (heldLights 0)', pass: st.heldLights === 0, detail: String(st.heldLights) },
        { name: '머티리얼 수 = 부팅 시 고정', pass: st.materials === ctx.vfx._debug.core.materials.length && st.materials > 0, detail: String(st.materials) },
      ];
    },
  };
}

// ------------------------------------------------------------------ pool stress
function scenarioStress() {
  let t0, lights0 = 0, maxHeld = 0, maxActive = 0, mats0 = 0;
  let over = [];
  const live = [], late = [];
  const SURF = ['stone', 'wood', 'metal', 'glass', 'flesh', 'ethereal', 'cloth', 'water'];
  const KIND = ['firefly_bolt', 'starlance_bolt', 'hail_shard', 'mage_bolt', 'wraith_bolt', 'sentinel_shard'];
  return {
    name: 'vfx_pool_stress',
    desc: '고정 용량 풀 스트레스: 5초간 착탄 3/틱·데칼 2/틱·폭발 0.25초마다·비주얼 90개 동시(72 초과 → 오래된 것 회수). 용량 초과 0, 데칼 ≤96, 종료 후 풀·셸·보유 조명 0으로 복귀, 조명 수 불변',
    maxTicks: 1000,
    setup(ctx) { t0 = stage(ctx); lights0 = countLights(ctx); mats0 = ctx.vfx._debug.core.materials.length; },
    script(tick, s, ctx) {
      s.clear();
      const k = ctx.time.tick - t0;
      const vfx = ctx.vfx, dt = ctx.time.dt;
      if (k < 600) {
        for (let i = 0; i < 3; i++) {
          const j = k * 3 + i;
          vfx.spawn('impact', { position: lane(((j * 37) % 13) - 6, 0, 3 + ((j * 11) % 17)), normal: V(0, 1, 0), surface: SURF[j % SURF.length], kind: KIND[j % KIND.length] });
        }
        for (let i = 0; i < 2; i++) { const j = k * 2 + i; vfx.decal(lane(((j * 7) % 11) - 5, 0, 2 + ((j * 13) % 19)), V(0, 1, 0), j % 2 ? 'scorch' : 'runeBurn', 'stone'); }
        if (k % 30 === 0) ctx.events.emit(ctx.EV.EXPLOSION, { position: lane(((k / 30) % 5) * 2 - 4, 0, 10), radius: 4.6, kind: k % 60 ? 'mage_orb' : 'shockwave_orb' });
        if (k % 8 === 0 && live.length < 90) {
          const kind = [...KIND, 'shockwave_orb', 'mage_orb'][live.length % 8];
          live.push({ v: vfx.createProjectileVisual(kind), p: lane(-4 + (live.length % 9), 1.2, 2), vel: V(0, 0, 6 + (live.length % 5)), born: k });
        }
        for (const e of live) { if (e.v) { e.p.addScaledVector(e.vel, dt); e.v.update(e.p, e.vel, dt, null); } }
      }
      if (k === 600) for (const e of live) { e.v.impact({ position: e.p.clone(), surface: 'air' }); e.v.dispose(); }
      // every visual is now fading: new ones must steal the oldest fading ones
      if (k === 601) for (let i = 0; i < 10; i++) late.push({ v: vfx.createProjectileVisual('firefly_bolt'), p: lane(i - 5, 1.5, 3), vel: V(0, 0, 30) });
      if (k > 601 && k < 620) for (const e of late) { e.p.addScaledVector(e.vel, dt); e.v.update(e.p, e.vel, dt, null); }
      if (k === 620) for (const e of late) e.v.dispose();
      const st = vfx.stats();
      maxHeld = Math.max(maxHeld, st.heldLights);
      maxActive = Math.max(maxActive, st.projectiles.active);
      for (const [name, p] of Object.entries(st.pools)) if (p.live > p.cap) over.push(`${name}@${k}`);
    },
    assert(ctx) {
      const st = ctx.vfx.stats();
      const P = st.pools;
      const dropped = Object.entries(P).map(([n, p]) => `${n}:${p.dropped}`).join(' ');
      return [
        { name: '풀 용량 초과 0 (fixed caps)', pass: over.length === 0, detail: over.slice(0, 4).join(', ') || `add≤${P.add.cap} smoke≤${P.smoke.cap} dyn≤${P.dyn.cap}` },
        { name: '데칼 링 ≤ 96, 가장 오래된 것 재사용', pass: P.decal.live <= 96 && P.decal.cap === 96, detail: `live=${P.decal.live} (총 ${st.fx.decals}회 요청)` },
        { name: '비주얼 72개 고정: 초과 요청은 무해한 no-op, 사라지는 것부터 회수', pass: maxActive === 72 && live.length > 72 && live.every((e) => e.v && typeof e.v.update === 'function') && st.projectiles.stolen >= 10, detail: `요청 ${live.length} peak=${maxActive} stolen=${st.projectiles.stolen}` },
        { name: '투사체 보유 조명 ≤ 3', pass: maxHeld <= 3, detail: `max=${maxHeld}` },
        { name: '종료 후 dyn/chunk/셸/보유 조명 0', pass: P.dyn.live === 0 && st.chunks === 0 && st.shellsBusy === 0 && st.heldLights === 0 && st.projectiles.active === 0, detail: `dyn=${P.dyn.live} chunks=${st.chunks} shells=${st.shellsBusy} held=${st.heldLights} active=${st.projectiles.active}` },
        { name: '종료 후 GPU 입자 풀 비움', pass: P.add.live === 0 && P.smoke.live === 0, detail: `add=${P.add.live} smoke=${P.smoke.live} (dropped ${dropped})` },
        { name: '런타임 머티리얼 생성 0 (R4)', pass: ctx.vfx._debug.core.materials.length === mats0, detail: `${mats0} → ${ctx.vfx._debug.core.materials.length}` },
        { name: '씬 조명 수 불변 (R3)', pass: countLights(ctx) === lights0, detail: `${lights0} → ${countLights(ctx)}` },
        { name: '예외 0', pass: st.counters.errors === 0, detail: String(st.counters.errors) },
      ];
    },
  };
}

// ------------------------------------------------------------------ gameplay flow
function scenarioFlow() {
  let t0, lights0 = 0, shellPeak = 0, wardSeen = false, blinkSeen = false, holdPeak = 0;
  return {
    name: 'vfx_gameplay_flow',
    desc: '실제 흐름: 반딧불 연사→별창→우박→충격파 구슬→수호 결계(적 볼트 피격)→순보. 이벤트별 vfx 카운터, 결계 셸·피격 파문, 종료 후 셸·조명 반납',
    maxTicks: 1500,
    setup(ctx) {
      t0 = stage(ctx);
      lights0 = countLights(ctx);
      ctx.weapons.refill();
      ctx.weapons.equip('firefly', { instant: true });
    },
    script(tick, s, ctx) {
      s.clear();
      const k = ctx.time.tick - t0;
      const W = ctx.weapons;
      ctx.player.setLook(RANGE_SPOTS.lane.yaw, -0.03);
      if (k >= 10 && k < 70) s.hold('fire');
      if (k === 80) W.equip('starlance', { instant: true });
      if (k >= 90 && k < 150 && k % 20 === 0) s.tap('fire');
      if (k === 160) W.equip('hailstone', { instant: true });
      if (k >= 170 && k < 200) s.hold('fire');
      if (k === 260) s.tap('shockwave');
      if (k === 460) s.tap('ward');
      if (k === 520 || k === 560) {
        const o = lane(1.2, 1.5, 14);
        const d = ctx.player.eye.clone().add(V(0, -0.3, 0)).sub(o).normalize();
        ctx.spells.cast({ kind: k === 520 ? 'mage_bolt' : 'wraith_bolt', origin: o, direction: d, team: 'enemy' });
      }
      if (k === 1300) s.tap('blink');
      const st = ctx.vfx.stats();
      shellPeak = Math.max(shellPeak, st.shellsBusy);
      holdPeak = Math.max(holdPeak, st.heldLights);
      if (st.wards.live > 0) wardSeen = true;
      if (ctx.vfx._debug.wards.blink.active) blinkSeen = true;
    },
    assert(ctx) {
      const st = ctx.vfx.stats();
      const c = st.counters;
      return [
        { name: 'WEAPON_FIRE → 시전 섬광', pass: c.fire >= 10, detail: `fire=${c.fire}` },
        { name: 'SPELL_IMPACT → 착탄 효과', pass: c.impact >= 10 && st.fx.impacts >= 10, detail: `impact=${c.impact} fx=${st.fx.impacts}` },
        { name: 'EXPLOSION(충격파 구슬) → 폭발', pass: c.explosion >= 1 && st.fx.explosions >= 1, detail: `explosion=${c.explosion}` },
        { name: '투사체 비주얼 생성(spells 경유)', pass: st.projectiles.created >= 12, detail: `created=${st.projectiles.created} peak=${st.projectiles.peak}` },
        { name: '수호 결계 셸 + 피격 파문', pass: wardSeen && st.wards.started >= 1 && st.wards.hits >= 1 && st.wards.ended >= 1, detail: JSON.stringify(st.wards) },
        { name: '순보 잔상/속도선 활성 → 종료', pass: blinkSeen && c.blink === 1 && !ctx.vfx._debug.wards.blink.active, detail: `blink=${c.blink}` },
        { name: '셸 반납 · 보유 조명 0', pass: st.shellsBusy === 0 && st.heldLights === 0 && shellPeak >= 1, detail: `shellsBusy=${st.shellsBusy} peak=${shellPeak} held=${st.heldLights} heldPeak=${holdPeak}` },
        { name: '씬 조명 수 불변 (R3)', pass: countLights(ctx) === lights0, detail: `${lights0} → ${countLights(ctx)}` },
        { name: '예외 0', pass: c.errors === 0, detail: `errors=${c.errors} events=${c.events}` },
      ];
    },
  };
}

export default [scenarioContract(), scenarioStress(), scenarioFlow()];
