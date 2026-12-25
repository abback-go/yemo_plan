// OWNER: duel/foe. What the duellist promises (DUEL.md §8), measured on the running game.
import * as THREE from 'three';
import { DEV } from '../events.js';
import { ATTACKS, FOE } from './tuning.js';

const ok = (name, pass, detail = '') => ({ name, pass: !!pass, detail: String(detail) });
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const HZ = 120, f1 = (x) => x.toFixed(1), f2 = (x) => x.toFixed(2);
const at = (z, yaw) => ({ position: V(0, 0.6, z), yaw });
let R = {};
const PACKET = ATTACKS.beam.dps * ATTACKS.beam.packet;

/** Everything the foe announced, with the tick. */
function log(ctx) {
  const L = [];
  ctx.events.on(DEV.FOE, (p) => { if (R.log === L) L.push({ n: ctx.time.tick, ...p }); });
  return L;
}
const near = (a, b, tol = 1) => Math.abs(a - b) <= tol;

export default [
  {
    name: 'duel_foe_tells',
    desc: '네 공격을 하나씩 강제로: 예고 길이·타격 시각이 DUEL.md §8 과 ±1틱, 실제로 맞은 틱도 타격 창 안',
    maxTicks: 2600,
    setup(ctx) {
      const plan = [['combo', 3.6], ['dash', 5.2], ['dash', 13.5], ['shards', 12], ['beam', 13]];
      R = { i: -1, plan, t0: ctx.time.tick + 1, runs: [], hits: [] };
      R.log = log(ctx);
      ctx.events.on(DEV.PLAYER_HIT, (p) => R.hits.push({ n: ctx.time.tick, attack: p.attack, amount: p.amount }));
    },
    script(tick, s, ctx) {
      const n = tick - R.t0, i = Math.floor(n / 500); s.clear();
      if (n % 500 === 0 && i < R.plan.length) {
        const [id, d] = R.plan[i];
        ctx.duel.start({ ready: 999, playerAt: at(-50, 0), foeAt: at(-50 - d, Math.PI) });
        R.i = i; R.runs[i] = { id, d, from: R.log.length, h0: R.hits.length };
      }
      if (n % 500 === 40 && i < R.plan.length) { R.runs[i].t = ctx.time.tick; ctx.duel.foe.force(R.plan[i][0]); }
      ctx.player.health = ctx.player.maxHealth || 100;
    },
    until(ctx) {
      if (R.i >= 0) { const r = R.runs[R.i]; r.to = R.log.length; r.h1 = R.hits.length; }
      return ctx.time.tick - R.t0 >= 500 * R.plan.length - 5;
    },
    assert() {
      const out = [];
      for (const r of R.runs) {
        const A = ATTACKS[r.id], ev = R.log.slice(r.from, r.to).filter((e) => e.attack === r.id), tell = ev.find((e) => e.phase === 'tell'), st = ev.filter((e) => e.phase === 'strike'), end = ev.find((e) => e.phase === 'end'), hits = R.hits.slice(r.h0, r.h1);
        const ticks = st.map((e) => e.n - tell.n), name = `${r.id} ${r.d} m`;
        if (r.id === 'dash') out.push(ok(`${name}: 예고 0.55 s 뒤 0.45 s 안에 타격`, st.length === 1 && ticks[0] >= 0.55 * HZ - 1 && ticks[0] <= 1.0 * HZ + 1, `타격 ${f2(ticks[0] / HZ)} s`));
        else { const want = A.at.map((x) => Math.round((A.tell + x) * HZ)); out.push(ok(`${name}: 예고·타격 시각`, ticks.length === want.length && ticks.every((t, k) => near(t, want[k])), `${ticks.map((t) => f2(t / HZ)).join(' / ')} (기준 ${want.map((t) => f2(t / HZ)).join(' / ')})`)); }
        if (r.id === 'beam') out.push(ok(`${name}: 1.5 s 지속, 초당 22 이하로 나눠 들어온다`, near(end.n - st[0].n, 1.5 * HZ, 2) && hits.length >= 5 && hits.reduce((q, h) => q + h.amount, 0) <= 34, `${f2((end.n - st[0].n) / HZ)} s, ${hits.length}번 ${f1(hits.reduce((q, h) => q + h.amount, 0))}`));
        else if (r.id === 'shards') out.push(ok(`${name}: 세 발 모두 10씩`, hits.length === 3 && hits.every((h) => h.amount === 10), hits.map((h) => h.amount).join(' ')));
        else out.push(ok(`${name}: 타격마다 한 번, 창 안에서 맞는다`, hits.length === st.length && hits.every((h, k) => h.amount === A.amount[k] && h.n >= st[k].n && h.n - st[k].n <= (A.window + 0.03) * HZ), hits.map((h, k) => `${h.amount}@+${h.n - st[k].n}틱`).join(' ')));
        out.push(ok(`${name}: 시작을 알리고 끝을 알린다`, ev.filter((e) => e.phase === 'tell').length === 1 && end && !end.cut, `duration ${tell.duration}`));
      }
      return out;
    },
  },
  {
    name: 'duel_foe_reach',
    desc: '공격마다 두뇌가 쓰는 거리 전체를 훑는다: 서 있는 상대에게 모두 닿고(3연격 세 타, 파편 세 발, 광선 5묶음 이상), 돌진은 0.45초 안에 도달하고, 몸이 겹치지 않는다',
    maxTicks: 28 * 460 + 60,
    renderEvery: 0,
    setup(ctx) {
      const plan = [...[5, 6, 7, 8, 9, 9.5, 10, 11, 12.5, 14].map((d) => ['dash', d]), ...[1.6, 2, 2.5, 3, 3.5, 4, 4.5].map((d) => ['combo', d]), ...[6, 8, 11, 15, 20, 26].map((d) => ['shards', d]), ...[8, 11, 15, 20, 26].map((d) => ['beam', d])];
      R = { t0: ctx.time.tick + 1, plan, runs: [], want: { dash: 1, combo: 3, shards: 3, beam: 5 } };
      R.log = log(ctx);
      ctx.events.on(DEV.PLAYER_HIT, (p) => { const r = R.runs[R.runs.length - 1]; if (r) r.hits.push(p.amount); });
    },
    script(tick, s, ctx) {
      const n = tick - R.t0, i = Math.floor(n / 460), p = ctx.player; s.clear(); p.health = p.maxHealth || 100;
      if (n < 0 || i >= R.plan.length) return;
      if (n % 460 === 0) { const [id, d] = R.plan[i]; ctx.duel.start({ ready: 999, playerAt: at(-45, 0), foeAt: at(-45 - d, Math.PI) }); R.runs[i] = { id, d, from: R.log.length, near: 99, hits: [], gap: [] }; }
      if (n % 460 === 40) ctx.duel.foe.force(R.plan[i][0]);
    },
    until(ctx) {
      const r = R.runs[R.runs.length - 1], e = ctx.duel.foe.enemy, p = ctx.player;
      if (r && e) {
        const d = Math.hypot(e.position.x - p.position.x, e.position.z - p.position.z); r.near = Math.min(r.near, d); r.to = R.log.length;
        if (r.start === undefined) r.start = d;
        const k = R.log.slice(r.from).filter((x) => x.phase === 'strike').length; if (k > r.gap.length) r.gap.push(d);
      }
      return ctx.time.tick - R.t0 >= 460 * R.plan.length - 2;
    },
    assert() {
      return R.runs.map((r) => {
        const ev = R.log.slice(r.from, r.to), tell = ev.find((x) => x.phase === 'tell'), st = ev.find((x) => x.phase === 'strike'), t = tell && st ? (st.n - tell.n) / HZ : 9;
        return ok(`${r.id} ${r.d} m: 닿는다`, Math.abs(r.start - r.d) < 0.1 && r.hits.length >= R.want[r.id] && (r.id !== 'dash' || t <= 1.0 + 1 / HZ) && r.near >= 1.2,
          `${r.hits.length}/${R.want[r.id]} (${r.hits.join(' ')}), 타격 ${f2(t)} s, 그때 거리 ${r.gap.map(f2).join(' ')}, 가장 가까이 ${f2(r.near)} m, 시작 ${f2(r.start)}`);
      });
    },
  },
  {
    name: 'duel_foe_pressure',
    desc: '180초: 공격하지 않고 옆걸음·뒷걸음·순보로 피하기만 하는 상대에게 압박이 비지 않고, 섞어 쓰고, 거리를 지킨다',
    maxTicks: 180 * HZ + 60,
    renderEvery: 0,
    setup(ctx) {
      ctx.duel.start({ ready: 0, playerAt: at(-52, 0), foeAt: at(-62, Math.PI) });
      R = { t0: ctx.time.tick + 1, d: [], free: [], face: 0, n: 0, clip: 0, stray: 0, far: 0 };
      R.log = log(ctx);
      R.rng = ctx.rngFor ? ctx.rngFor('duel_foe_pressure') : ctx.rng('duel:foe_pressure');
      R.move = { until: 0 };
    },
    script(tick, s, ctx) {
      const n = tick - R.t0, m = R.move, p = ctx.player, e = ctx.duel.foe.enemy; s.clear();
      p.health = p.maxHealth || 100;
      if (n >= m.until) { const q = R.rng.float(0, 1), dd = e ? Math.hypot(e.position.x - p.position.x, e.position.z - p.position.z) : 9; Object.assign(m, { until: n + Math.round(R.rng.float(0.5, 1.8) * HZ), x: q < 0.35 ? 1 : q < 0.7 ? -1 : 0, z: dd < 5 ? (R.rng.float(0, 1) < 0.45 ? -1 : 0) : dd > 8 ? (R.rng.float(0, 1) < 0.5 ? 1 : 0) : 0, dash: R.rng.float(0, 1) < 0.3 }); }
      s.hold('right', m.x > 0); s.hold('left', m.x < 0); s.hold('forward', m.z > 0); s.hold('back', m.z < 0);
      if (m.dash) { s.tap('d_dash'); m.dash = false; }
      if (e) { const d = V().subVectors(e.position, p.position); p.yaw = Math.atan2(-d.x, -d.z); p.pitch = 0; }
    },
    until(ctx) {
      const p = ctx.player, F = ctx.duel.foe, e = F.enemy, n = ctx.time.tick - R.t0;
      if (e && n % 12 === 0) {
        const d = Math.hypot(e.position.x - p.position.x, e.position.z - p.position.z);
        R.d.push(d); if (F.body && !F.body.act) R.free.push(d); if (!ctx.duel.arena.contains(e.position, -0.05)) R.stray++;
        if (d < 0.9 && !p.dashing) R.clip++;
        R.slow = Math.min(R.slow === undefined ? 99 : R.slow, p.dashing ? 99 : d);
      }
      return n >= 180 * HZ;
    },
    assert(ctx) {
      const tells = R.log.filter((x) => x.phase === 'tell'), ends = R.log.filter((x) => x.phase === 'end'), n = {};
      for (const t of tells) n[t.attack] = (n[t.attack] || 0) + 1;
      let three = 0, gapMax = 0, pressMax = 0, overlap = 0; const gaps = [];
      tells.forEach((t, i) => {
        if (i > 1 && t.attack === tells[i - 1].attack && t.attack === tells[i - 2].attack) three++;
        if (i) { const e = ends.filter((x) => x.n <= t.n && x.n >= tells[i - 1].n).pop(); if (!e) overlap++; else { const g = (t.n - e.n) / HZ; gaps.push(g); gapMax = Math.max(gapMax, g); } }
      });
      pressMax = gapMax;
      const total = tells.length, share = Object.fromEntries(Object.entries(n).map(([k, v]) => [k, `${v}(${Math.round(v / total * 100)}%)`])), sorted = gaps.slice().sort((a, b) => a - b);
      // his own footwork is judged while he is free to walk; during a blow the player decides how close they are
      const inBand = R.free.filter((d) => d >= 2 && d <= 10).length / R.free.length, share10 = (L) => [1.6, 2.4, 5, 9, 10, 99].map((hi, i, a) => `<${hi}: ${Math.round(L.filter((d) => d < hi && d >= (a[i - 1] || 0)).length / L.length * 100)}%`).join(' ');
      return [
        ok('네 공격을 모두 섞어 쓴다', Object.keys(ATTACKS).every((k) => (n[k] || 0) >= Math.max(3, total * 0.06)), JSON.stringify(share)),
        ok('같은 공격을 세 번 연속 쓰지 않는다', three === 0, three),
        ok('공격이 겹치지 않는다', overlap === 0, overlap),
        ok('압박이 3초 이상 비지 않는다', pressMax <= 3.0, `최대 ${f2(pressMax)} s`),
        ok('공격 사이 빈틈: 중앙값 0.5~1.3 s', sorted[sorted.length >> 1] >= 0.5 && sorted[sorted.length >> 1] <= 1.3, `중앙 ${f2(sorted[sorted.length >> 1])}, 최소 ${f2(sorted[0])}, 90% ${f2(sorted[Math.floor(sorted.length * 0.9)])}`),
        ok('자유로울 때 거리 2~10 m 를 85% 이상 지킨다', inBand >= 0.85, `${f1(inBand * 100)}%, 자유 ${share10(R.free)} | 전체 ${share10(R.d)}`),
        ok('결투장을 벗어나거나 몸이 겹치지 않는다', R.stray === 0 && R.clip === 0, `${R.stray}/${R.clip}, 최소 ${f2(R.slow)} m`),
        ok('3분 동안 공격 횟수', total >= 60, total),
      ];
    },
  },
  {
    name: 'duel_foe_feet',
    desc: '걷기·달리기·옆걸음·모든 공격·밀려남·비틀거림 동안 디딘 발볼이 3 cm 넘게 움직이지 않고, 발이 바닥에 박히거나 뜨지 않는다',
    maxTicks: 4300,
    renderEvery: 0,
    setup(ctx) {
      ctx.duel.start({ ready: 0, playerAt: at(-50, 0), foeAt: at(-66, Math.PI) });
      R = { t0: ctx.time.tick + 1, prev: [null, null], drift: 0, where: '', sink: 0, float: 0, planted: 0, bad: [], both: 0, n: 0 };
      R.log = log(ctx);
    },
    script(tick, s, ctx) {
      const n = tick - R.t0, F = ctx.duel.foe, p = ctx.player; s.clear();
      p.health = p.maxHealth || 100;
      if (F.brain) { const b = F.brain.state; b.rest = 99; b.since = 0; b.want = n < 900 ? 5 : 3.2; }
      s.hold('right', n > 500 && n < 700); s.hold('left', n > 760 && n < 1000); s.hold('back', n > 1050 && n < 1150);
      const e = F.enemy, to = V().subVectors(e.position, p.position); p.yaw = Math.atan2(-to.x, -to.z);
      const put = (d) => { ctx.duel.restart({ ready: 0, playerAt: at(-50, 0), foeAt: at(-50 - d, Math.PI) }); R.prev = [null, null]; };
      const PLAN = [[1300, 'combo', 3.8], [1700, 'dash', 9], [2050, 'shards', 11], [2350, 'beam', 12], [2850, 'recoil', 3], [3050, 'reel', 3], [3250, 'stagger', 3], [3550, 'combo', 2.2], [3950, 'dash', 13]];
      for (const [k, id, d] of PLAN) {
        if (n === k) put(d);
        if (n === k + 30) { if (ATTACKS[id]) F.force(id); else F.react(id, V(0.2, 0, -1)); }
      }
    },
    until(ctx) {
      const F = ctx.duel.foe, B = F.body, n = ctx.time.tick - R.t0;
      if (B && B.e.alive) {
        R.n++;
        for (let i = 0; i < 2; i++) {
          const o = B.feet.f[i], side = i ? 'r' : 'l', ball = B.rig.localToWorld('foot_' + side, 0, -0.14, -0.2, V()); let bad = false;
          const planted = o.planted, q = R.prev[i];
          if (planted) {
            R.planted++;
            if (q && q.planted) {
              const d = Math.hypot(ball.x - q.x0.x, ball.z - q.x0.z);
              if (d > R.drift) { R.drift = d; R.where = `${n}틱 ${B.act ? B.act.id : 'move'} ${side}`; }
              if (d > 0.03 && !q.bad) { q.bad = true; R.bad.push(`${n} ${B.act ? B.act.id + '@' + B.act.t.toFixed(2) : 'move'} ${side} v${Math.hypot(B.vel.x, B.vel.z).toFixed(1)} ${B.feet.moving ? 'gait' : 'stand'} over${o.over.toFixed(2)} (${rel(B, o)}) since${o.since.toFixed(2)}`); }
              bad = q.bad;
            }
            const dy = ball.y - B.e.position.y; R.sink = Math.min(R.sink, dy); R.float = Math.max(R.float, dy);
          }
          R.prev[i] = { planted, bad, x0: planted && q && q.planted ? q.x0 : ball };
        }
        if (!B.feet.f[0].planted && !B.feet.f[1].planted) R.both++;
      }
      return n >= 4250;
    },
    assert() {
      const steps = R.log.filter((x) => x.phase === 'footfall').length;
      return [
        ok('디딘 발볼의 이동 ≤ 3 cm', R.drift <= 0.03, `최대 ${f2(R.drift * 100)} cm (${R.where}) ${R.bad.length}회: ${R.bad.slice(0, 12).join(' | ')}`),
        ok('디딘 발이 바닥에서 뜨거나 박히지 않는다(±3 cm)', R.sink >= -0.03 && R.float <= 0.03, `${f2(R.sink * 100)} … ${f2(R.float * 100)} cm`),
        ok('발소리 이벤트가 걸음마다 난다', steps > 40, steps),
        ok('두 발이 다 뜬 시간은 달릴 때뿐(20% 이하)', R.both / R.n < 0.2, `${f1(R.both / R.n * 100)}%`),
      ];
    },
  },
  {
    name: 'duel_foe_flinch_tick',
    desc: '네 방향에서 친 타격: 같은 틱에 상체가 맞은 쪽으로 꺾이고 맞은 자리가 밝아지며, 0.3초 안에 돌아오고, 공격은 끊기지 않는다. 찌르기와 정확한 쳐내기는 끊는다',
    maxTicks: 2000,
    setup(ctx) {
      ctx.duel.start({ ready: 999, playerAt: at(-50, 0), foeAt: at(-53, Math.PI) });
      R = { t0: ctx.time.tick + 1, hits: [], pend: null };
      R.log = log(ctx);
    },
    script(tick, s, ctx) {
      const n = tick - R.t0, F = ctx.duel.foe; s.clear();
      ctx.player.health = ctx.player.maxHealth || 100;
      const blows = { 200: ['정면', 0, -1], 320: ['등', 0, 1], 440: ['왼쪽', 1, 0], 560: ['오른쪽', -1, 0], 725: ['공격 중', 0.3, -1] };
      if (n === 690) F.force('combo');
      if (n === 1100) F.force('combo');
      if (n === 1125) R.thrust = hit(ctx, 0, -1, 'thrust', 0.9);
      if (n === 1500) F.force('combo');
      if (n === 1551) { R.before = F.attack; F.parried({ attack: 'combo', perfect: true, poise: 40, position: F.anchors.tip.clone(), direction: V(0, 0, -1) }); }
      const b = blows[n];
      if (b) {
        const head = F.enemy.rig.worldPos('head', V()), chest = chestDir(F);
        const r = hit(ctx, b[1], b[2], 'slash1', 0.55);
        R.pend = { name: b[0], dir: V(b[1], 0, b[2]).normalize(), head, chest, n, applied: r.applied, busy: F.attack };
      }
    },
    until(ctx) {
      const n = ctx.time.tick - R.t0, F = ctx.duel.foe, P = R.pend;
      if (P && !P.moved) {
        // the bones after the very tick of the blow
        const h = F.enemy.rig.worldPos('head', V()); P.moved = h.clone().sub(P.head).dot(P.dir); P.turn = chestDir(F).angleTo(P.chest); P.heat = F.skin.heat; P.peak = 0; R.hits.push(P);
      } else if (P) { const h = F.enemy.rig.worldPos('head', V()); P.peak = Math.max(P.peak, h.clone().sub(P.head).dot(P.dir)); if (F.body.flinching > 0.03 && n - P.n < 60) P.home = n - P.n + 1; }
      return n >= 1900;
    },
    assert() {
      const out = R.hits.map((h) => ok(`${h.name}: 맞은 틱에 반응`, h.applied > 0 && h.heat > 0.9 && (h.busy ? h.turn > 0.02 : h.moved > 0.02), `머리 ${f1(h.moved * 100)} cm (최대 ${f1(h.peak * 100)}), 상체 ${f1(h.turn * 57.3)}°, 균열 ${f2(h.heat)}, 복귀 ${f2((h.home || 999) / HZ)} s`));
      out.push(ok('모두 0.3 s 안에 가라앉는다', R.hits.every((h) => h.home <= 0.31 * HZ), R.hits.map((h) => h.home).join(' ')));
      const ph = R.log, cut = (a, b) => ph.filter((e) => e.phase === 'end' && e.n - R.t0 >= a && e.n - R.t0 < b), hitN = ph.filter((e) => e.phase === 'strike' && e.n - R.t0 >= 690 && e.n - R.t0 < 1090).length;
      out.push(ok('베기는 공격을 끊지 못한다', hitN === 3 && cut(690, 1090).every((e) => !e.cut), `타격 ${hitN}회`));
      out.push(ok('찌르기는 예고를 끊는다', cut(1125, 1128).some((e) => e.cut), cut(1125, 1128).length));
      out.push(ok('정확한 쳐내기는 그 틱에 끊는다', R.before === 'combo' && cut(1551, 1553).some((e) => e.cut), R.before));
      return out;
    },
  },
  {
    name: 'duel_foe_blade_volume',
    desc: '타격 판정은 보이는 돌날을 따라간다: 판정이 난 자리는 그 틱에 날이 지나간 면 위, 날이 닿지 않는 자리에서는 맞지 않는다. 쳐내기·파편 되돌리기도 그 위에서',
    maxTicks: 3000,
    setup(ctx) {
      R = { t0: ctx.time.tick + 1, cases: [['맞는 자리', 'combo', 3.4, 0], ['날보다 먼 자리', 'combo', 5.6, 0], ['등 뒤', 'combo', 2.0, Math.PI], ['돌진', 'dash', 8, 0], ['파편 되돌리기', 'shards', 12, 0]], i: -1, runs: [], dist: [], prev: null };
      R.log = log(ctx);
    },
    script(tick, s, ctx) {
      const n = tick - R.t0, i = Math.floor(n / 560), k = n % 560, F = ctx.duel.foe; s.clear();
      if (i >= R.cases.length) return;
      const [name, id, d, turn] = R.cases[i];
      if (k === 0) { ctx.duel.start({ ready: 999, playerAt: at(-52, 0), foeAt: at(-52 - d, Math.PI + turn) }); R.i = i; R.runs[i] = { name, id, from: 0, offers: null }; }
      ctx.player.health = ctx.player.maxHealth || 100;
      if (k === 40) { if (turn) F.body.state.face = null; F.force(id); }
      if (turn && F.body && F.body.act) F.body.act.turn = 0;
      if (i === 4 && F.shards && F.shards.list.some((q) => q.state === 'fly' && q.position.distanceTo(ctx.player.eye) < 2.4) && !R.par) { R.par = true; R.hp0 = F.enemy.health; s.tap('d_parry'); }
    },
    until(ctx) {
      const F = ctx.duel.foe, b = F.body;
      if (R.i >= 0 && F.stats) {
        const r = R.runs[R.i]; r.offers = F.stats.offers; r.health = F.enemy ? F.enemy.health : 0;
        const A = F.anchors, cur = [A.blade.clone(), A.tip.clone()], o = r.offers[r.offers.length - 1];
        if (o && o.tick === ctx.time.tick && r.id !== 'shards' && R.prev) {
          // distance of the reported contact from the stone at this tick or the one before (and the patch between them)
          let best = 9; for (let u = 0; u <= 1.0001; u += 0.01) for (let k = 0; k <= 1.0001; k += 0.02) best = Math.min(best, V().lerpVectors(R.prev[0], cur[0], u).lerp(V().lerpVectors(R.prev[1], cur[1], u), k).distanceTo(o.position));
          const p = ctx.player, dy = Math.max(p.position.y + p.radius - o.position.y, 0, o.position.y - (p.position.y + p.height - p.radius)), dxz = Math.hypot(o.position.x - p.position.x, o.position.z - p.position.z);
          R.dist.push({ name: r.name, stone: best, body: Math.hypot(dxz, dy) - p.radius });
        }
        R.prev = cur;
      }
      return ctx.time.tick - R.t0 >= 560 * R.cases.length - 5;
    },
    assert() {
      const n = (k) => R.runs[k].offers.length, res = (k) => R.runs[k].offers.map((o) => o.result).join(' ');
      return [
        ok('거리 안: 세 타 모두 판정', n(0) === 3, res(0)),
        ok('판정점은 돌날 위 2 cm, 몸에서 10 cm 안', R.dist.length >= 4 && R.dist.every((d) => d.stone <= 0.02 && d.body <= 0.1), R.dist.map((d) => `${f1(d.stone * 100)}/${f1(d.body * 100)}`).join(' ')),
        ok('날이 닿지 않는 거리에서 시작한 1타는 빗나간다', R.runs[1].offers.every((o) => o.index > 0), res(1) || '판정 없음'),
        ok('등지고 휘두르면 아무도 맞지 않는다', n(2) === 0, res(2)),
        ok('돌진은 한 번만 판정', n(3) === 1, res(3)),
        ok('정확히 쳐낸 파편은 되돌아가 상처를 낸다', R.runs[4].offers.some((o) => o.result === 'perfect') && R.runs[4].health < FOE.health, `${res(4)}, 체력 ${R.runs[4].health}`),
      ];
    },
  },
  {
    name: 'duel_foe_beam_walk',
    desc: '광선은 걸어서 벗어난다: 8·13·20·28 m에서 발사와 함께 옆걸음을 계속하면 한 묶음 이하, 가만히 서면 여섯 묶음, 걷다가 서면 다시 붙잡힌다. 끝점은 초속 5 m 넘게 움직이지 않는다',
    maxTicks: 12 * 420 + 60,
    renderEvery: 0,
    setup(ctx) {
      R = { t0: ctx.time.tick + 1, runs: [], plan: [8, 13, 20, 28].flatMap((d) => [['stand', d], ['walk', d], ['stop', d]]) };
      ctx.events.on(DEV.PLAYER_HIT, (p) => { const r = R.runs[R.runs.length - 1]; if (r && r.fire && p.attack === 'beam') { const n = r.pain / PACKET; r.pain += p.amount; if (Math.ceil(r.pain / PACKET - 1e-6) > Math.ceil(n - 1e-6)) r.hits.push((ctx.time.tick - r.fire) / HZ); } });      // combat spreads a packet over several sips
      ctx.events.on(DEV.FOE, (p) => { const r = R.runs[R.runs.length - 1]; if (r && p.phase === 'strike' && p.attack === 'beam') r.fire = ctx.time.tick; });
    },
    script(tick, s, ctx) {
      const n = tick - R.t0, i = Math.floor(n / 420), p = ctx.player; s.clear(); p.health = p.maxHealth || 100;
      if (n < 0 || i >= R.plan.length) return;
      const [mode, d] = R.plan[i], side = i % 2 ? 'left' : 'right';
      if (n % 420 === 0) { ctx.duel.start({ ready: 999, playerAt: at(-45, 0), foeAt: at(-45 - d, Math.PI) }); R.runs[i] = { mode, d, hits: [], pain: 0, fire: 0, sweep: 0, prev: null }; }
      if (n % 420 === 40) ctx.duel.foe.force('beam');
      const r = R.runs[i], t = r.fire ? (tick - r.fire) / HZ : -1;
      s.hold(side, t >= 0 && t < 1.5 && (mode === 'walk' || (mode === 'stop' && t < 0.45)));
    },
    until(ctx) {
      const r = R.runs[R.runs.length - 1], F = ctx.duel.foe, b = F.beamState();
      if (r && r.fire && F.attack === 'beam' && b && b.on > 0) { if (r.prev && ctx.time.tick - r.fire > 40) { const S = F.attacks.state, y = S.aimYaw; r.sweep = Math.max(r.sweep, Math.abs(y - r.prev) * S.aimDist * HZ); } r.prev = F.attacks.state.aimYaw; } else if (r) r.prev = null;
      return ctx.time.tick - R.t0 >= 420 * R.plan.length - 2;
    },
    assert() {
      return R.runs.map((r) => ok(`${r.d} m ${{ stand: '선 채로', walk: '옆걸음을 계속', stop: '0.45초 걷다 섬' }[r.mode]}`, (r.mode === 'stand' ? r.hits.length === 6 : r.mode === 'walk' ? r.hits.length <= 1 : r.hits.length >= 2 && r.hits.length < 6) && r.sweep <= 5, `${r.hits.length}묶음 (${r.hits.map(f2).join(' ')}), 끝점 최고 ${f1(r.sweep)} m/s`));
    },
  },
  {
    name: 'duel_foe_parry_lock',
    desc: '쳐낸 돌검은 세검을 넘어가지 않는다: 맞닿은 틱에 별 8 cm 안, 멎은 동안 그 자리, 풀리면 온 쪽으로 25도 이상, 보통 쳐내기에도 다음 타격 시각은 그대로, 쳐낸 3타는 바닥을 찍지 않는다',
    maxTicks: 8 * 480 + 40,
    renderEvery: 0,
    setup(ctx) {
      // [공격, 쳐낼 타, 예고 뒤 누르는 틱들, 정확한가]
      R = { t0: ctx.time.tick + 1, runs: [], plan: [['combo', 0, [33], 0], ['combo', 1, [33, 81], 0], ['combo', 2, [33, 81, 143], 0], ['dash', 0, [101], 0], ['combo', 0, [45], 1], ['combo', 1, [33, 93], 1], ['combo', 2, [33, 81, 155], 1], ['dash', 0, [113], 1]] };
      R.log = log(ctx);
      ctx.events.on(DEV.PARRY, (p) => { const r = R.runs[R.runs.length - 1]; if (r && ++r.met === r.i + 1) Object.assign(r, { star: p.position.clone(), n: ctx.time.tick, was: p.perfect }); });
    },
    script(tick, s, ctx) {
      const n = tick - R.t0, i = Math.floor(n / 480), k = n % 480, p = ctx.player; s.clear(); p.health = p.maxHealth || 100;
      if (n < 0 || i >= R.plan.length) return;
      const [id, blow, taps, perfect] = R.plan[i];
      if (k === 0) { ctx.duel.start({ ready: 999, playerAt: at(-50, 0), foeAt: at(-50 - (id === 'dash' ? 10 : 3.4), Math.PI) }); R.runs[i] = { id, i: blow, perfect, from: R.log.length, met: 0, past: 0, back: 0, still: 0, jump: 0, first: 9, trail: [] }; }
      if (k === 40) ctx.duel.foe.force(id);
      if (taps.includes(k - 40)) s.tap('d_parry');
    },
    until(ctx) {
      const r = R.runs[R.runs.length - 1], A = ctx.duel.foe.anchors;
      if (r) r.to = R.log.length;
      if (r && r.star && A) {
        const n = ctx.time.tick - r.n, d = A.tip.clone().sub(A.blade), L = d.length(), u = d.divideScalar(L), q = r.star.clone().sub(A.blade), t = q.dot(u) / L, across = q.sub(u.clone().multiplyScalar(t * L)), held = r.was ? ctx.time.dt * HZ < 0.05 : n <= 3;
        if (n === 0) { r.first = across.length(); r.u = u.clone(); const [b0, t0] = r.trail[0], w = b0.clone().lerp(t0, t).sub(A.blade.clone().lerp(A.tip, t)); r.side = w.sub(u.clone().multiplyScalar(w.dot(u))).normalize(); }  // side: from the blade back towards where it was six ticks ago
        else if (n <= (r.was ? 60 : 24)) {
          const turn = u.angleTo(r.last) * 57.3;
          if (t > 0.05 && t < 1 && -across.dot(r.side) < -0.03) r.past++;                                                                                       // the star lies between him and me again: he is through
          if (held) r.still = Math.max(r.still, u.angleTo(r.u) * 57.3); else r.jump = Math.max(r.jump, turn);
          r.back = Math.max(r.back, u.angleTo(r.u) * 57.3);
        }
      }
      if (r && A) { r.last = A.tip.clone().sub(A.blade).normalize(); r.trail.push([A.blade.clone(), A.tip.clone()]); if (r.trail.length > 6) r.trail.shift(); }
      return ctx.time.tick - R.t0 >= 480 * R.plan.length - 2;
    },
    assert() {
      return R.runs.map((r) => {
        const ev = R.log.slice(r.from, r.to), tell = ev.find((e) => e.phase === 'tell'), st = ev.filter((e) => e.phase === 'strike').map((e) => (e.n - tell.n) / HZ), slam = ev.some((e) => e.phase === 'impact' && e.index === 2), name = `${r.id === 'dash' ? '돌진' : r.i + 1 + '타'} ${r.perfect ? '정확' : '보통'}`;
        const rhythm = r.perfect || r.id === 'dash' ? st.length === r.i + 1 : st.length === 3 && st.every((t, k) => near(t * HZ, (ATTACKS.combo.tell + ATTACKS.combo.at[k]) * HZ));
        return ok(name, r.star && !!r.was === !!r.perfect && r.first <= 0.08 && r.past === 0 && r.still <= 8 && r.jump <= 15 && r.back >= 25 && rhythm && !(r.i === 2 && slam), `별까지 ${f1(r.first * 100)} cm, 넘어간 틱 ${r.past}, 멎은 동안 ${f1(r.still)}°, 풀린 뒤 틱당 최고 ${f1(r.jump)}°, ${f1(r.back)}° 되튐, 타격 ${st.map(f2).join(' / ')}${slam ? ', 바닥 충돌' : ''}${!!r.was === !!r.perfect ? '' : ', 판정이 다르다'}`);
      });
    },
  },
  {
    name: 'duel_foe_bound',
    desc: '묶이면 몸에 보인다: 감기는 순간 머리가 10 cm 이상 흔들리고, 묶인 돌진은 초속 12 m를 넘지 못하지만(맨몸 16 이상) 여전히 닿고, 묶인 3연격의 타격 시각은 그대로',
    maxTicks: 4 * 480 + 40,
    renderEvery: 0,
    setup(ctx) {
      R = { t0: ctx.time.tick + 1, runs: [], plan: [['dash', 0], ['dash', 1], ['combo', 1]] };
      R.log = log(ctx);
      const last = () => R.runs[R.runs.length - 1];
      ctx.events.on(DEV.TETHER, (p) => { const r = last(); if (r && p.phase === 'latch') { r.latch = ctx.time.tick; r.h0 = r.head.clone(); } });
      ctx.events.on(DEV.PLAYER_HIT, (p) => { const r = last(); if (r) r.hits.push(p.attack); });
    },
    script(tick, s, ctx) {
      const n = tick - R.t0, i = Math.floor(n / 480), k = n % 480, p = ctx.player; s.clear(); p.health = p.maxHealth || 100;
      if (n < 0 || i >= R.plan.length) return;
      const [id, tied] = R.plan[i];
      if (k === 0) { ctx.duel.start({ ready: 999, playerAt: at(-50, 0), foeAt: at(-50 - (id === 'dash' ? 11 : 3.8), Math.PI) }); R.runs[i] = { id, tied, from: R.log.length, hits: [], fast: 0, sway: 0, head: V() }; }
      if (tied && k === 40) s.tap('d_tether');
      if (k === 100) ctx.duel.foe.force(id);
    },
    until(ctx) {
      const r = R.runs[R.runs.length - 1], F = ctx.duel.foe;
      if (r && F.anchors && F.anchors.head) {
        const v = F.enemy.velocity; r.to = R.log.length; r.head.copy(F.anchors.head);
        r.fast = Math.max(r.fast, Math.hypot(v.x, v.z));
        if (r.latch) { let n = ctx.time.tick - r.latch; if (ctx.time.dt * HZ < 0.05) r.latch++, n = 0; if (n <= 14) r.sway = Math.max(r.sway, r.head.distanceTo(r.h0)); }
      }
      return ctx.time.tick - R.t0 >= 480 * R.plan.length - 2;
    },
    assert() {
      return R.runs.map((r) => {
        const ev = R.log.slice(r.from, r.to), tell = ev.find((e) => e.phase === 'tell'), st = ev.filter((e) => e.phase === 'strike').map((e) => (e.n - tell.n) / HZ);
        const good = r.id === 'dash' ? (r.tied ? r.fast <= 12 : r.fast >= 16) && r.hits.length === 1 : st.length === 3 && st.every((t, k) => near(t * HZ, (ATTACKS.combo.tell + ATTACKS.combo.at[k]) * HZ)) && r.hits.length === 3;
        return ok(`${r.tied ? '묶인' : '맨몸'} ${r.id}`, good && (!r.tied || (r.latch && r.sway >= 0.1)), `최고 ${f1(r.fast)} m/s, 타격 ${st.map(f2).join(' / ')}, 맞음 ${r.hits.length}${r.tied ? `, 감길 때 머리 ${f1(r.sway * 100)} cm` : ''}`);
      });
    },
  },
  {
    name: 'duel_foe_driven',
    desc: '깊은 찌르기는 무엇을 하던 그를 0.25 m 이상 밀고 0.4초 동안 새 예고를 막는다. 가득 찬 별창은 두 걸음(0.6~0.95 m) 밀고 상체를 12도 이상 젖히며 0.5초 넘게 붙잡는다. 체력이 절반 아래면 찌르기가 3연격을 끊지 못한다',
    maxTicks: 6 * 420 + 40,
    renderEvery: 0,
    setup(ctx) {
      R = { t0: ctx.time.tick + 1, runs: [], plan: [['쉬는 중', null, 'thrust', 0.85], ['방금 밀린 뒤', 'again', 'thrust', 0.85], ['3연격 타격 중', 'combo', 'thrust', 0.85], ['반피 아래 3연격 예고', 'late', 'thrust', 0.85], ['별창, 쉬는 중', null, 'lance_fire', 1], ['별창, 돌진 베기 뒤', 'dash', 'lance_fire', 1]] };
      R.log = log(ctx);
    },
    script(tick, s, ctx) {
      const n = tick - R.t0, i = Math.floor(n / 420), k = n % 420, p = ctx.player; s.clear(); p.health = p.maxHealth || 100;
      if (n < 0 || i >= R.plan.length) return;
      const [name, how, kind, strength] = R.plan[i], F = ctx.duel.foe;
      if (k === 0) { ctx.duel.start({ ready: 0, playerAt: at(-50, 0), foeAt: at(-50 - (how === 'dash' ? 8 : 3), Math.PI) }); R.runs[i] = { name, kind, how, from: R.log.length }; }
      if (F.brain && k < 160) { F.brain.state.rest = Math.max(F.brain.state.rest, 0.3); F.brain.state.quiet = 0; F.brain.state.hop = 0; F.brain.state.want = 3; }
      if (how === 'late' && k === 30) F.enemy.health = FOE.health * 0.45;
      if (how === 'again' && k === 110) hit(ctx, 0, -1, 'thrust', 0.85);
      if (how === 'combo' && k === 110) F.force('combo');
      if (how === 'late' && k === 140) F.force('combo');
      if (how === 'dash' && k === 40) F.force('dash');
      const go = how === 'dash' ? 165 : 162;
      if (k === go) {
        const e = F.enemy, r = R.runs[i], q = V(), c = e.rig.b('chest');
        Object.assign(r, { n: tick, p0: e.position.clone(), up0: V(0, 1, 0).applyQuaternion(c.getWorldQuaternion(new THREE.Quaternion())), q0: c.getWorldQuaternion(new THREE.Quaternion()), was: F.attack, push: 0, bend: 0, mark: R.log.length });
        hit(ctx, 0, -1, kind, strength, 0);
      }
    },
    until(ctx) {
      const r = R.runs[R.runs.length - 1], F = ctx.duel.foe;
      if (r && r.n && F.enemy) {
        const n = ctx.time.tick - r.n, e = F.enemy, c = e.rig.b('chest');
        r.to = R.log.length;
        if (n === 1) r.bend = c.getWorldQuaternion(new THREE.Quaternion()).angleTo(r.q0) * 57.3;
        if (n === 18) r.push150 = Math.hypot(e.position.x - r.p0.x, e.position.z - r.p0.z);
        if (n === 60) r.push500 = Math.hypot(e.position.x - r.p0.x, e.position.z - r.p0.z);
        if (F.body.act && F.body.act.id === 'reel') r.down = n;
      }
      return ctx.time.tick - R.t0 >= 420 * R.plan.length - 2;
    },
    assert() {
      return R.runs.map((r) => {
        const ev = R.log.slice(r.mark, r.to), tell = ev.find((e) => e.phase === 'tell'), quiet = tell ? (tell.n - r.n) / HZ : 9, lance = r.kind === 'lance_fire', cut = ev.some((e) => e.phase === 'end' && e.cut);
        return ok(r.name, (lance ? r.bend >= 12 && r.push500 >= 0.6 && r.push500 <= 0.95 && r.down >= 60 : r.push150 >= 0.25) && quiet >= 0.4 - 1 / HZ && (r.how !== 'late' || (r.was === 'combo' && !cut)),
          `${r.was || '쉼'}, 첫 틱 상체 ${f1(r.bend)}°, 0.15 s ${f2(r.push150)} m, 0.5 s ${f2(r.push500)} m, 다음 예고 ${quiet > 8 ? '없음' : f2(quiet) + ' s'}${lance ? `, 다시 서기까지 ${f2((r.down || 0) / HZ)} s` : ''}${cut ? ', 끊김' : ''}`);
      });
    },
  },
];

/** A foot seen from the body: right / forward (m), hip height. */
function rel(B, o) { const e = B.e, x = o.x - e.position.x, z = o.z - e.position.z, c = Math.cos(e.yaw), s = Math.sin(e.yaw); return `${f2(x * c - z * s)}, ${f2(-x * s - z * c)}, 골반 ${f2(B.rig.worldPos('hips', V()).y - e.position.y)}`; }
function chestDir(F) { return V(0, 0, -1).applyQuaternion(F.enemy.rig.b('chest').getWorldQuaternion(new THREE.Quaternion())); }
function hit(ctx, dx, dz, kind, strength, poise = 8) {
  const e = ctx.duel.foe.enemy, dir = V(dx, 0, dz).normalize(), c = e.rig.localToWorld('chest', 0, 0.14, 0, V());
  const h = ctx.physics.sphereCast(c.clone().addScaledVector(dir, -2), dir, 0.05, 3, { team: 'player', statics: false });
  const position = h ? h.point.clone() : c;
  return ctx.spells.dealDamage(e, 40, { part: h ? h.part : 'body', kind, position, direction: dir, normal: dir.clone().negate(), attacker: ctx.player, multiplied: true, poise, strength });
}
