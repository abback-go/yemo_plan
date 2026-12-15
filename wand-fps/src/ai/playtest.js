// OWNER: ai. Behaviour / combat playtests on the real castle (no rendering).
//   ai_cover        battle-mages alerted in the courtyard reach protected cover fast
//   ai_flank        with two mages holding cover, one swings out > 60° off the player's facing
//   ai_damage_rate  godMode OFF: 2 mages (held out of cover) + 1 wraith: 100 hp of focused fire in 1.2–3 s
//   ai_damage_cover godMode OFF: same squad using courtyard cover: first hit -> death 2–12 s
//   ai_headshot     starlance to the head kills a battle-mage in one shot (KILL.headshot, victimType),
//                   the same bolt to the body does not; sentinel core counts as 'head'
//   ai_ragdoll      ragdoll (battle-mage) and shatter (sentinel) settle on the ground
//   ai_budget       6 active enemies in combat: per-tick ms (informational), no NaN / fall-through
import * as THREE from 'three';

const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const f1 = (x) => (typeof x === 'number' && isFinite(x) ? x.toFixed(1) : String(x));
const f2 = (x) => (typeof x === 'number' && isFinite(x) ? x.toFixed(2) : String(x));
const yawFace = (from, to) => Math.atan2(-(to.x - from.x), -(to.z - from.z));

// courtyard layout used by the firefight shot: player at the south end facing north
const PLAYER = v3(-2, 0, 21);
const MAGES = [v3(-7, 0, 5), v3(6, 0, 3)];

function arena(ctx, { god = true } = {}) {
  ctx.flags.ai = true; ctx.flags.godMode = god; ctx.flags.mission = false;
  ctx.player.teleport(PLAYER.clone(), 0, 0);
}

/**
 * godMode OFF, the player stands still. `window`: seconds the last 100 hp of hits took
 * (focused fire). `total`: first hit -> death.
 */
function damageScenario(o) {
  return {
    name: o.name,
    desc: o.desc,
    maxTicks: 120 * 30,
    setup(ctx) {
      ctx.flags.ai = true; ctx.flags.godMode = false; ctx.flags.mission = false;
      ctx.player.teleport(o.player.clone(), o.yaw, 0);
      const st = ctx.__aiT = { hits: [], deathT: null, firstT: null, byType: {}, casts: {} };
      st.list = o.spawns.map(([type, p]) => ctx.ai.spawn(type, p.clone(), { yaw: yawFace(p, o.player), alerted: true, tag: 'pt' }));
      ctx.events.on(ctx.EV.PLAYER_DAMAGED, (p) => { const t = ctx.time.t; if (st.firstT == null) st.firstT = t; st.hits.push([t, p.amount]); });
      ctx.events.on(ctx.EV.DAMAGE, (p) => { if (p.target === ctx.player && p.attacker && p.attacker.type) st.byType[p.attacker.type] = (st.byType[p.attacker.type] || 0) + p.amount; });
      ctx.events.on(ctx.EV.PLAYER_DEATH, () => { if (st.deathT == null) st.deathT = ctx.time.t; });
      ctx.events.on(ctx.EV.ENEMY_CAST, (p) => { st.casts[p.kind] = (st.casts[p.kind] || 0) + 1; });
    },
    script(tick, s, ctx) {
      s.clear();
      // focused fire: battle-mages are kept out of cover (strafe-and-fire 'open' mode) once they have reacted
      if (o.forceOpen) for (const e of ctx.__aiT.list) if (e.alive && e.type === 'battlemage' && e.mode && e.mode !== 'react') { if (e.mode !== 'open') { e.mode = 'open'; e.phase = null; } e.modeT = ctx.time.t; }
    },
    until(ctx) { return ctx.__aiT.deathT != null; },
    assert(ctx) {
      const st = ctx.__aiT;
      let win = null;
      if (st.deathT != null) {
        let sum = 0;
        for (let i = st.hits.length - 1; i >= 0; i--) { sum += st.hits[i][1]; if (sum >= 100) { win = st.deathT - st.hits[i][0]; break; } }
        if (win == null && st.hits.length) win = st.deathT - st.hits[0][0];
      }
      const total = st.deathT != null && st.firstT != null ? st.deathT - st.firstT : null;
      const info = `death ${f2(st.deathT)} s, first hit ${f2(st.firstT)} s, hits ${st.hits.length}; by type ${Object.entries(st.byType).map(([k, v]) => `${k} ${f1(v)}`).join(', ')}; casts ${JSON.stringify(st.casts)}; modes ${st.list.map((e) => e.mode).join(',')}`;
      const checks = [{ name: '정지한 플레이어 사망 (30 s 이내)', pass: st.deathT != null, detail: info }];
      if (o.window) checks.push({ name: `집중 사격 100 hp 소요 ${o.window[0]}–${o.window[1]} s`, pass: win != null && win >= o.window[0] && win <= o.window[1], detail: `${f2(win)} s` });
      if (o.total) checks.push({ name: `첫 피격 → 사망 ${o.total[0]}–${o.total[1]} s`, pass: total != null && total >= o.total[0] && total <= o.total[1], detail: `${f2(total)} s` });
      const types = new Set(Object.keys(st.byType));
      checks.push({ name: '두 종 이상이 피해에 기여', pass: types.size >= 2, detail: [...types].join(',') });
      return checks;
    },
  };
}

export default [
  {
    name: 'ai_cover',
    desc: '전투술사 2명이 경보 후 N초(6 s) 안에 플레이어 시선을 가리는 엄폐점에 도달',
    maxTicks: 120 * 12,
    setup(ctx) {
      arena(ctx);
      ctx.__aiT = { mages: MAGES.map((p) => ctx.ai.spawn('battlemage', p.clone(), { yaw: yawFace(p, PLAYER), alerted: true, tag: 'pt' })) };
    },
    script(tick, s) { s.clear(); },
    until(ctx) { return ctx.__aiT.mages.every((e) => e.coverT != null); },
    assert(ctx) {
      const st = ctx.__aiT, N = 6;
      const times = st.mages.map((e) => (e.coverT != null ? e.coverT - e.combatT : Infinity));
      const first = Math.min(...times);
      const prot = st.mages.map((e) => (e.cover ? ctx.ai.tactics.protects(e.cover, ctx.player.eye, false) : false));
      return [
        { name: `첫 전투술사 엄폐 도달 ≤ ${N} s`, pass: first <= N, detail: `alert→cover ${times.map(f2).join(' / ')} s` },
        { name: '두 명 모두 12 s 안에 엄폐', pass: times.every((x) => x <= 12), detail: st.mages.map((e) => `${e.mode}`).join(',') },
        { name: '엄폐점이 플레이어 시선을 막음', pass: prot.every(Boolean), detail: prot.join(',') },
      ];
    },
  },
  {
    name: 'ai_flank',
    desc: '엄폐 중인 전투술사 중 하나가 측면 역할을 받아 플레이어 정면에서 60° 넘게 돌아 들어감',
    maxTicks: 120 * 30,
    setup(ctx) {
      arena(ctx);
      ctx.__aiT = { mages: MAGES.map((p) => ctx.ai.spawn('battlemage', p.clone(), { yaw: yawFace(p, PLAYER), alerted: true, tag: 'pt' })), maxDeg: 0, roleSeen: false };
    },
    script(tick, s, ctx) {
      s.clear();
      const st = ctx.__aiT;
      for (const e of st.mages) {
        if (e.role === 'flanker') st.roleSeen = true;
        if (e.alive) st.maxDeg = Math.max(st.maxDeg, ctx.ai.tactics.angleOffFacing(ctx.player, e.position) * 180 / Math.PI);
      }
    },
    until(ctx) { return ctx.ai.stats.flanks.length > 0; },
    assert(ctx) {
      const st = ctx.__aiT, fl = ctx.ai.stats.flanks;
      return [
        { name: '측면 역할 배정', pass: st.roleSeen, detail: st.mages.map((e) => `${e.role}/${e.mode}`).join(', ') },
        { name: '측면 기동 완료: 엄폐 위치가 정면 기준 > 60°', pass: fl.length > 0 && fl[0].deg > 60, detail: fl.length ? `${f1(fl[0].deg)}° @ ${f1(fl[0].t)} s` : `none (max seen ${f1(st.maxDeg)}°)` },
      ];
    },
  },
  damageScenario({
    name: 'ai_damage_rate',
    desc: '무적 해제, 집중 사격: 안뜰에서 엄폐하지 않고 쏘는 전투술사 2 + 망령 1이 정지한 플레이어를 100 hp 소모까지 1.2–3.0 s',
    player: PLAYER, yaw: 0, forceOpen: true,
    spawns: [['battlemage', v3(-5, 0, 10)], ['battlemage', v3(2, 0, 9)], ['wraith', v3(-1, 0, 12)]],
    window: [1.2, 3.0],
  }),
  damageScenario({
    name: 'ai_damage_cover',
    desc: '무적 해제, 엄폐 교전: 안뜰에서 엄폐를 쓰는 전투술사 2 + 망령 1. 첫 피격부터 사망까지 2–12 s (엄폐 주기 포함)',
    player: PLAYER, yaw: 0,
    spawns: [['battlemage', v3(-5, 0, 10)], ['battlemage', v3(2, 0, 9)], ['wraith', v3(-1, 0, 12)]],
    total: [2, 12],
  }),
  {
    name: 'ai_headshot',
    desc: '별창 머리 명중 → 전투술사 1발 사망(KILL.headshot, victimType), 몸통 명중은 생존; 파수병 핵 = 머리 판정',
    maxTicks: 120 * 3,
    setup(ctx) {
      arena(ctx);
      ctx.flags.ai = false;      // frozen in pose: hitboxes stay where they are
      const st = ctx.__aiT = { kills: [], deaths: [], damage: [] };
      const a = ctx.ai.spawn('battlemage', v3(-2, 0, 11), { yaw: yawFace(v3(-2, 0, 11), PLAYER), tag: 'pt' });
      const b = ctx.ai.spawn('battlemage', v3(2.5, 0, 11), { yaw: yawFace(v3(2.5, 0, 11), PLAYER), tag: 'pt' });
      const c = ctx.ai.spawn('sentinel', v3(-6.5, 0, 12), { yaw: yawFace(v3(-6.5, 0, 12), PLAYER) + Math.PI, tag: 'pt' });  // back turned: core exposed
      st.a = a; st.b = b; st.c = c;
      ctx.events.on(ctx.EV.KILL, (p) => st.kills.push({ type: p.victimType, headshot: p.headshot, weapon: p.weaponId }));
      ctx.events.on(ctx.EV.ENEMY_DEATH, (p) => st.deaths.push({ type: p.enemy.type, ragdoll: !!p.ragdoll, alive: p.enemy.alive, pos: !!p.enemy.position }));
      ctx.events.on(ctx.EV.DAMAGE, (p) => { if (p.target && p.target.type) st.damage.push({ type: p.target.type, part: p.part, amount: p.amount }); });
    },
    script(tick, s, ctx) {
      s.clear();
      const st = ctx.__aiT, P = ctx.player;
      const shoot = (pt) => ctx.spells.cast({ kind: 'starlance_bolt', origin: P.eye.clone(), direction: pt.clone().sub(P.eye).normalize(), team: 'player', owner: P, weaponId: 'starlance' });
      if (tick === 10) shoot(new THREE.Vector3(0, 0.08, -0.02).applyMatrix4(st.a.rig.b('head').matrixWorld));
      if (tick === 30) shoot(new THREE.Vector3(0, 0.0, 0).applyMatrix4(st.b.rig.b('spine').matrixWorld));
      if (tick === 50) {
        const hb = st.c.hitboxes.find((h) => h.core);
        const p = hb ? new THREE.Vector3().setFromMatrixPosition(hb.object.matrixWorld) : st.c.getAimPoint(new THREE.Vector3());
        if (hb && hb.offset) p.copy(hb.offset).applyMatrix4(hb.object.matrixWorld);
        shoot(p);
      }
    },
    until(ctx, t) { return t > 120 * 1.5; },
    assert(ctx) {
      const st = ctx.__aiT;
      const k = st.kills.find((x) => x.type === 'battlemage');
      const core = st.damage.find((d) => d.type === 'sentinel');
      return [
        { name: '머리 명중 1발 사망 + KILL.headshot/victimType', pass: !st.a.alive && !!k && k.headshot === true && k.weapon === 'starlance', detail: JSON.stringify(st.kills) },
        { name: 'ENEMY_DEATH: enemy.type/alive=false/position, 랙돌 생성', pass: st.deaths.some((d) => d.type === 'battlemage' && d.alive === false && d.pos && d.ragdoll), detail: JSON.stringify(st.deaths) },
        { name: '몸통 명중은 생존 (140 hp > 75)', pass: st.b.alive && st.b.health > 0, detail: `hp ${f1(st.b.health)}` },
        { name: '파수병 등 핵 = 머리 판정', pass: !!core && core.part === 'head', detail: core ? `${core.part} ${f1(core.amount)}` : 'no hit' },
      ];
    },
  },
  {
    name: 'ai_ragdoll',
    desc: '랙돌(전투술사)·파쇄(파수병)가 3.5 s 안에 바닥에 안착(수면/저속, 바닥 위, 폭주 없음)',
    maxTicks: 120 * 5,
    setup(ctx) {
      arena(ctx);
      const st = ctx.__aiT = {};
      const pm = v3(-4.6, 0, 12.5), ps = v3(-0.6, 0, 11);
      st.mage = ctx.ai.spawn('battlemage', pm, { yaw: yawFace(pm, PLAYER), tag: 'pt' });
      st.sent = ctx.ai.spawn('sentinel', ps, { yaw: yawFace(ps, PLAYER), tag: 'pt' });
      ctx.events.on(ctx.EV.ENEMY_DEATH, (p) => { st[p.enemy.type] = { ragdoll: p.ragdoll || null, pos: p.position.clone() }; });
    },
    script(tick, s, ctx) {
      s.clear();
      const st = ctx.__aiT, P = ctx.player;
      if (tick === 6) {
        const dir = st.mage.getAimPoint(new THREE.Vector3()).sub(P.eye).normalize();
        ctx.spells.dealDamage(st.mage, 500, { part: 'body', kind: 'starlance_bolt', direction: dir, position: st.mage.getAimPoint(new THREE.Vector3()), attacker: P, weaponId: 'starlance' });
      }
      if (tick === 12) {
        const dir = st.sent.getAimPoint(new THREE.Vector3()).sub(P.eye).normalize();
        ctx.spells.dealDamage(st.sent, 5000, { part: 'body', kind: 'shockwave_orb', direction: dir, position: st.sent.getAimPoint(new THREE.Vector3()), attacker: P, explosion: true });
      }
    },
    until(ctx, t) { return t > 120 * 3.5 + 12; },
    assert(ctx) {
      const st = ctx.__aiT, phys = ctx.physics;
      const check = (rec, label) => {
        if (!rec || !rec.ragdoll) return { name: `${label}: 랙돌 생성`, pass: false, detail: 'no ragdoll' };
        const rd = rec.ragdoll;
        let maxSpeed = 0, minClear = Infinity, maxDist = 0, nan = false;
        for (const p of rd.particles) {
          const sp = p.position.distanceTo(p.prev) / ctx.time.dt;
          if (!isFinite(sp)) nan = true;
          maxSpeed = Math.max(maxSpeed, sp);
          const g = phys.groundAt(p.position.clone().setY(p.position.y + 0.6), 4);
          if (g) minClear = Math.min(minClear, p.position.y - g.point.y);
          maxDist = Math.max(maxDist, Math.hypot(p.position.x - rec.pos.x, p.position.z - rec.pos.z));
        }
        const settled = rd.asleep || maxSpeed < 0.25;
        return { name: `${label}: 안착 (수면 또는 < 0.25 m/s, 바닥 위, 8 m 이내)`, pass: !nan && settled && minClear > -0.12 && maxDist < 8, detail: `asleep ${!!rd.asleep}, vmax ${f2(maxSpeed)}, clear ${f2(minClear)} m, spread ${f2(maxDist)} m, n ${rd.particles.length}` };
      };
      return [check(st.battlemage, '전투술사 랙돌'), check(st.sentinel, '파수병 파쇄')];
    },
  },
  {
    name: 'ai_budget',
    desc: '적 6(종류별 2) 전투 6 s: 틱당 AI 비용(ms, 참고값), NaN/추락 없음, 활성 랙돌 한도',
    maxTicks: 120 * 6,
    setup(ctx) {
      arena(ctx);
      const sp = [['battlemage', v3(-7, 0, 5)], ['battlemage', v3(6, 0, 3)], ['wraith', v3(1, 0, 6)], ['wraith', v3(-3, 0, 4)], ['sentinel', v3(-1, 0, -4)], ['sentinel', v3(4, 0, -2)]];
      ctx.__aiT = { list: sp.map(([type, p]) => ctx.ai.spawn(type, p.clone(), { yaw: yawFace(p, PLAYER), alerted: true, tag: 'pt' })) };
      const S = ctx.ai.stats; S.tickMsMax = 0; S.tickMsSum = 0; S.ticks = 0;
    },
    script(tick, s) { s.clear(); },
    assert(ctx) {
      const st = ctx.__aiT, S = ctx.ai.stats;
      const avg = S.tickMsSum / Math.max(1, S.ticks);
      const bad = st.list.filter((e) => !isFinite(e.position.x + e.position.y + e.position.z) || e.position.y < -2);
      return [
        { name: '6적 활성 (참고: AI 틱 비용)', pass: ctx.ai.aliveCount('pt') === 6 || ctx.ai.aliveCount() >= 6, detail: `avg ${f2(avg)} ms, max ${f2(S.tickMsMax)} ms over ${S.ticks} ticks; modes ${st.list.map((e) => e.mode).join(',')}` },
        { name: 'NaN·추락 없음', pass: bad.length === 0, detail: st.list.map((e) => `${e.type[0]}(${f1(e.position.x)},${f1(e.position.y)},${f1(e.position.z)})`).join(' ') },
      ];
    },
  },
];
