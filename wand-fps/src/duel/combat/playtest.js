// OWNER: duel/combat. The owner's numbers for the hands (DUEL.md §10), measured on the engine clock.
// Every scenario is a generator: each `yield` is one tick; what follows it sees the state after that tick.
// ctx.time.tick read there is already the number of the tick about to run: a key tapped now is sampled on it,
// so `event.tick - ctx.time.tick at the tap` is the latency (0 = the same tick).
import * as THREE from 'three';
import { DEV } from '../events.js';
import { FOE } from '../foe/tuning.js';
import { MOVES, COMBO, MELEE, SWORDLIGHT, RETURN, SLOWMO } from '../moves.js';
import contact from './playtest-contact.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const ok = (name, pass, detail = '') => ({ name, pass: !!pass, detail: String(detail) });
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const deg = 180 / Math.PI, f1 = (x) => x.toFixed(1), f2 = (x) => x.toFixed(2);
const FLOOR = 0.6, CX = 0, CZ = -64;

/** (also used by ../bot/playtest.js) One scenario from a generator body(ctx, k, checks). k: tap/hold/look for the coming tick, on(event), helpers. */
export function play(name, desc, maxTicks, start, body) {
  let gen, done, checks, io, keys;
  return {
    name, desc, maxTicks,
    setup(ctx) {
      done = false; checks = []; keys = {};
      ctx.duel.start({ ready: 99, ...start });
      const d = ctx.duel, P = ctx.player;
      io = {
        taps: [], looks: null, ev: [],
        tap(...a) { io.taps.push(...a); },
        hold(a, v = true) { keys[a] = v; },
        free() { keys = {}; },
        look(dx, dy = 0) { io.looks = [dx, dy]; },
        /** Record events of a type: returns the growing list, each with .tick */
        on(type) { const l = []; ctx.events.on(type, (p) => l.push(Object.assign({ tick: ctx.time.tick }, p))); return l; },
        get foe() { return d.foe.enemy; },
        /** Everything back to rest: action idle, clocks 1, keys up, recharged. Player at `at` (default centre) facing yaw. */
        rest(at = null, yaw = 0, pitch = 0) {
          keys = {}; io.taps.length = 0;
          d.clock.reset(); d.input.flush(); d.combat.reset(); d.combat.force('idle'); d.combat.refresh();
          P.health = P.maxHealth; P.invulnerable = false;
          if (d.foe.enemy) { d.foe.enemy.health = d.foe.enemy.maxHealth; d.foe.poise = d.foe.maxPoise; }
          if (at) P.teleport(at, yaw, pitch);
        },
        /** Stand `dist` from the sandbag, crosshair `off` degrees to the left of its axis (it stands to the right), at chest height. */
        face(dist, off = 0, pitch = null) {
          const e = d.foe.enemy.position, at = V(e.x, FLOOR, e.z + dist), c = d.foe.enemy.getAimPoint(V());
          P.teleport(at, off / deg, pitch === null ? Math.atan2(c.y - (FLOOR + 1.62), dist) : pitch);
        },
        blow(o = {}) { return d.combat.incoming({ attack: 'test', source: 'melee', damage: 10, position: P.eye.clone(), direction: P.forward(V()).setY(0).normalize().negate(), attacker: d.foe.enemy, ...o }); },
      };
      gen = body(ctx, io, checks);
    },
    script(tick, s, ctx) {
      s.clear();
      if (!done && gen.next().done) done = true;
      for (const a in keys) if (keys[a]) s.hold(a);
      for (const a of io.taps) s.tap(a);
      io.taps.length = 0;
      if (io.looks) { s.look(...io.looks); io.looks = null; }
    },
    until() { return done; },
    assert() { if (!done) checks.push(ok('시나리오가 끝까지 돌았다', false, `${maxTicks}틱 초과`)); return checks; },
  };
}
export const wait = function* (n) { for (let i = 0; i < n; i++) yield; };
export const sandbag = (z = CZ) => ({ foeAt: { position: V(CX, FLOOR, z), yaw: Math.PI }, playerAt: { position: V(CX, FLOOR, z + 6), yaw: 0 } });

export default [
  play('duel_time_to_hit', '누른 틱부터 적중까지: 거리 1.4~3.6 m, 좌우로 벗어난 조준, 세 타 모두, 달리면서', 9000, sandbag(), function* (ctx, k, out) {
    const hits = k.on(DEV.HIT), P = ctx.player, d = ctx.duel, A = d.arms.anchors;
    const worst = { slash1: 0, slash2: 0, thrust: 0 }, sum = {}, miss = [], ranged = [], parts = {}, slowest = [], blade = [], centre = [], runs = [];
    // angle between a direction and the stretch the drawn blade sweeps from the last frame to this one, seen from the eye
    const last = { tip: V(), base: V(), eye: V() }, keep = () => { last.tip.copy(A.tip).sub(P.eye); last.base.copy(A.base).sub(P.eye); };
    const seg = (dir) => {
      let best = 180; const a = A.tip.clone().sub(P.eye), b = A.base.clone().sub(P.eye), p = V(), q = V(), w = V();
      for (let j = 0; j <= 12; j++) { p.lerpVectors(last.base, b, j / 12); q.lerpVectors(last.tip, a, j / 12); for (let i = 0; i <= 16; i++) best = Math.min(best, w.lerpVectors(p, q, i / 16).angleTo(dir) * deg); }
      return best;
    };
    yield* wait(30);
    for (const dist of [1.4, 1.8, 2.2, 2.6, 3.0, 3.3, 3.6]) for (const off of [0, -24, 24, -8, 8]) {
      k.rest(); yield* wait(3);
      for (let i = 0; i < 3; i++) {
        const id = COMBO[i];
        k.face(dist, i === 2 && Math.abs(off) > 10 ? off / 3 : off);
        hits.length = 0; k.tap('d_attack');
        const t0 = ctx.time.tick;                                   // the tick that samples the press
        let n = 0;
        while (!hits.length && n < 21) { if (ctx.time.tick % 2 === 0) keep(); yield; n++; }
        if (!hits.length) { miss.push(`${id}@${dist}/${off}`); continue; }
        const h = hits[0], dt = h.tick - t0;
        worst[id] = Math.max(worst[id], dt); if (dt > 11) slowest.push(`${id}@${dist}/${off}:${dt}(${h.part} ${f2(h.position.distanceTo(P.eye))} m, 간격 ${f2(flat(P.position, k.foe.position))})`); (sum[id] = sum[id] || []).push(dt);
        if (h.ranged || h.id !== id) ranged.push(`${h.id}@${dist}/${off}`);
        parts[h.part] = (parts[h.part] || 0) + 1;
        const dir = h.position.clone().sub(P.eye).normalize();
        if (off === 0) centre.push(dir.angleTo(P.forward(V())) * deg);
        // the next rendered frame shows the blade at the contact
        if (ctx.time.tick % 2) yield;
        if (off === 0) blade.push([id, seg(h.position.clone().sub(P.eye).normalize())]);
        while (ctx.time.tick < t0 + 22) yield;                       // the next press comes when the dance allows it (0.175 s)
      }
      yield* wait(40);
    }
    // running at him from 5.2 m, pressing as he comes into reach
    for (const at of [3.6, 3.0, 2.4]) {
      k.rest(); k.face(8); k.hold('forward');
      let n = 0;
      while (flat(P.position, k.foe.position) > at && n++ < 200) yield;
      hits.length = 0; k.tap('d_attack'); const t0 = ctx.time.tick;
      yield* wait(16);
      runs.push(hits.length ? hits[0].tick - t0 : 99);
      k.free(); yield* wait(60);
    }
    const avg = (l) => l.reduce((a, b) => a + b, 0) / l.length, side = {};
    for (const [id, a] of blade) side[id] = Math.max(side[id] || 0, a);
    out.push(
      ok('모든 거리·각도에서 적중', miss.length === 0, miss.join(' ') || `${Object.values(sum).flat().length}회`),
      ok('검으로 직접 맞힘(검기 아님)', ranged.length === 0, ranged.join(' ')),
      ...COMBO.map((id) => ok(`${id} 최악 ≤ 12틱(0.1 s)`, worst[id] > 0 && worst[id] <= 12, `최악 ${worst[id]}틱 = ${f1(worst[id] / 0.12)} ms, 평균 ${f1(avg(sum[id] || [99]))}틱 ${slowest.filter((x) => x.startsWith(id)).join(' ')}`)),
      ok('달려들며 눌러도 ≤ 12틱', runs.every((x) => x <= 12), runs.join(' ')),
      ok('정면으로 겨눈 타격의 접점은 조준점 가까이(≤ 8도)', Math.max(...centre) <= 8, `최대 ${f1(Math.max(...centre))}도, 부위 ${JSON.stringify(parts)}`),
      ok('접점이 그 프레임에 그려진 검신 위에 있다(≤ 14도)', Object.values(side).every((x) => x <= 14), Object.entries(side).map(([i, a]) => `${i} ${f1(a)}도`).join(', ')),
    );
  }),

  play('duel_cancel_matrix', '모든 행동 × 모든 입력: 순보·쳐내기는 즉시, 나머지는 next 부터, 묘기·예는 0틱', 40000, { foe: false }, function* (ctx, k, out) {
    const d = ctx.duel, act = d.act, at = V(0, FLOOR, -60);
    const FREE = ['idle', 'flourish', 'salute', 'hurt'];
    const enter = {
      parry_hit: function* () { d.combat.force('parry'); yield* wait(17); k.blow(); },
      hurt: function* () { k.blow({ damage: 1 }); },
      lance_aim: function* () { k.hold('d_aim'); k.tap('d_aim'); yield; },
    };
    const goal = { dash: ['dash'], parry: ['parry'], attack: COMBO, aim: ['lance_aim'], tether: ['tether'], flourish: ['flourish'] };
    const bad = [], late = [], rows = {};
    let n = 0;
    for (const from of ['idle', 'slash1', 'slash2', 'thrust', 'parry', 'parry_hit', 'dash', 'lance_aim', 'lance_fire', 'tether', 'flourish', 'hurt', 'salute']) {
      const def = MOVES[from], next = Math.ceil((def.next || 0) * 120 - 1e-6);
      for (const to of ['dash', 'parry', 'attack', 'aim', 'tether', 'flourish']) {
        if (from === 'lance_aim' && (to === 'aim' || to === 'attack' || to === 'flourish')) continue;      // aim + attack = charge (duel_lance)
        if (from === 'tether' && to === 'tether') continue;                                                  // second press: pull (stage 2)
        for (const age of [1, 5, 10, Math.max(12, next - 8), next + 3]) {
          k.rest(at, 0); yield* wait(2);
          if (enter[from]) yield* enter[from](); else d.combat.force(from);
          if (act.id !== from) { bad.push(`${from} 시작 실패(${act.id})`); break; }
          const s0 = act.serial, base = Math.round(act.t * 120);
          while (Math.round(act.t * 120) < age && act.id === from) yield;
          if (act.id !== from) continue;                                                                       // it was over before
          d.combat.refresh();
          const t = Math.round(act.t * 120), always = to === 'dash' || to === 'parry', free = FREE.includes(from) || always;
          let want = free ? 0 : Math.max(0, next - t);
          if (from === 'parry' && to === 'parry') want = t < next ? -1 : 0;                                    // hammering is ignored
          if (to !== 'aim' && want > 21) want = -1;                                                            // older than the buffer: forgotten
          k.tap('d_' + to); if (to === 'aim') k.hold('d_aim');
          let got = -1;
          for (let i = 0; i < 40 && got < 0; i++) { yield; if (act.serial !== s0 && goal[to].includes(act.id)) got = i; }
          n++;
          const row = rows[from] = rows[from] || {};
          if (t <= 5 && want >= 0) row[to] = Math.max(row[to] || 0, got);
          if (got !== want && !(want < 0 && got < 0)) (got > want ? late : bad).push(`${from}(${t}틱)→${to}: ${got}틱, 기대 ${want}`);
          void base;
        }
      }
    }
    k.rest(at, 0);
    const zero = (to) => Object.entries(rows).every(([, r]) => r[to] === undefined || r[to] === 0);
    out.push(
      ok('순보는 모든 행동을 0틱에 끊는다', zero('dash'), JSON.stringify(Object.fromEntries(Object.entries(rows).map(([a, r]) => [a, r.dash])))),
      ok('쳐내기는 모든 행동을 0틱에 끊는다', zero('parry')),
      ok('묘기·예·피격은 무엇에든 0틱에 끊긴다', ['flourish', 'salute', 'hurt'].every((f) => rows[f] && Object.values(rows[f]).every((x) => x === 0))),
      ok('다른 입력은 정확히 next 틱에 이어진다', late.length + bad.length === 0, [...bad, ...late].slice(0, 8).join(' | ') || `${n}가지 조합`),
    );
  }),

  play('duel_combo_chain', '검무 연결: 누르고 있기, 두드리기, 0.6초 기억, 순보·쳐내기 뒤 이어짐과 찌르기 마무리', 6000, sandbag(), function* (ctx, k, out) {
    const d = ctx.duel, all = k.on(DEV.ACTION), hits = k.on(DEV.HIT);
    const act = () => all.filter((a) => COMBO.includes(a.id));
    const near = () => { k.rest(); k.face(2.4); all.length = hits.length = 0; };
    yield* wait(20);
    near(); k.hold('d_attack'); yield* wait(330); k.free();
    const held = act().map((a) => a.id), gaps = act().map((a, i, l) => (i ? a.tick - l[i - 1].tick : 0)).slice(1), hh = hits.length;
    yield* wait(80);
    near();
    for (let i = 0; i < 40; i++) { if (i % 9 === 0) k.tap('d_attack'); yield; }                      // hammering: buffered, not lost
    yield* wait(40);
    const tapped = act().map((a) => a.id);
    const pause = function* (ticks, mid) {
      near(); k.tap('d_attack'); yield; while (d.act.id !== 'idle') yield;
      if (mid) yield* mid();
      yield* wait(ticks); k.tap('d_attack'); yield* wait(2); return act().map((a) => `${a.id}${a.variant ? ':' + a.variant : ''}`).join(' ');
    };
    const p1 = yield* pause(60), p2 = yield* pause(80);
    const dashSoon = yield* pause(4, function* () { k.hold('back'); k.tap('d_dash'); yield* wait(24); k.free(); });
    const dashLate = yield* pause(50, function* () { k.hold('back'); k.tap('d_dash'); yield* wait(38); k.free(); });
    const perfect = yield* pause(20, function* () { k.tap('d_parry'); yield* wait(3); k.blow(); yield* wait(24); });
    const normal = yield* pause(4, function* () { k.tap('d_parry'); yield* wait(18); k.blow(); yield* wait(8); });
    const after = yield* (function* () { near(); k.tap('d_dash'); yield* wait(14); k.tap('d_attack'); yield* wait(60); k.tap('d_attack'); yield* wait(2); return act().map((a) => a.id).join(' '); })();
    out.push(
      ok('누르고 있으면 베기→되베기→찌르기가 끝없이 돈다', held.length >= 12 && held.every((id, i) => id === COMBO[i % 3]), `${held.length}타 / 2.75 s`),
      ok('이어지는 간격 = next(0.175 / 0.175 / 0.30 s, 찌르기는 히트스톱만큼 더)', gaps.every((g, i) => { const n = [21, 21, 36][i % 3]; return g >= n && g <= n + (i % 3 === 2 ? 11 : 1); }), gaps.join(' ')),
      ok('모든 타가 맞는다', hh >= held.length - 1, `${hh}/${held.length}`),
      ok('두드려도 순서대로 이어진다', tapped.slice(0, 3).join(' ') === 'slash1 slash2 thrust', tapped.join(' ')),
      ok('0.5초 쉬면 이어지고 0.67초 쉬면 처음부터', p1 === 'slash1 slash2' && p2 === 'slash1 slash1', `${p1} / ${p2}`),
      ok('순보 직후 공격은 곧바로 찌르기', dashSoon === 'slash1 thrust:lunge', dashSoon),
      ok('순보 뒤 늦은 공격은 콤보를 이어 간다', dashLate === 'slash1 slash2', dashLate),
      ok('정확한 쳐내기 뒤 공격은 되찌르기, 보통 쳐내기 뒤에는 콤보 계속', perfect === 'slash1 thrust:riposte' && normal === 'slash1 slash2', `${perfect} / ${normal}`),
      ok('마무리 찌르기 뒤에는 처음부터', after === 'thrust slash1', after),
    );
  }),

  play('duel_parry_windows', '쳐내기 창: 누른 뒤 k 틱에 온 공격을 종류마다 한 틱씩 훑는다. 두드리기, 헛친 비용, 파편 되돌리기', 26000, sandbag(), function* (ctx, k, out) {
    const d = ctx.duel, P = ctx.player, hits = k.on(DEV.HIT), pev = k.on(DEV.PARRY), slow = k.on(DEV.SLOW);
    const turn = (a) => V(Math.sin(P.yaw + a), 0, Math.cos(P.yaw + a));      // a blow travelling toward the player from `a` rad off the front
    const kinds = {
      '근접 정면': { source: 'melee' }, '근접 60도 옆': { source: 'melee', a: 60 / deg }, 파편: { source: 'shard' },
      '등 뒤': { source: 'melee', a: Math.PI }, 광선: { source: 'beam' },
    };
    const res = {};
    yield* wait(20);
    for (const name in kinds) {
      const c = kinds[name]; let perfect = 0, normal = 0, order = true, last = 0;
      for (let at = 0; at <= 27; at++) {
        k.rest(); k.face(4); yield* wait(2);
        k.tap('d_parry'); yield* wait(at + 1);
        const r = k.blow({ source: c.source, direction: turn(c.a || 0) }), rank = r.perfect ? 0 : r.parried ? 1 : 2;
        if (rank < last) order = false; last = rank;
        if (r.perfect) perfect++; else if (r.parried) normal++;
        if (r.parried === r.hit) order = false;
      }
      res[name] = { perfect, normal, order };
    }
    const win = (n) => { const r = res[n]; return r.order && r.perfect === 13 && r.normal === 11; };
    // mistimed: what it costs
    k.rest(); k.face(2.4); yield* wait(2); k.tap('d_parry'); yield; let cost = 0; while (d.act.id === 'parry') { yield; cost++; }
    k.rest(); k.face(2.4); yield* wait(2); k.tap('d_parry'); yield* wait(3); k.tap('d_attack'); let cut = 3; while (d.act.id === 'parry') { yield; cut++; }
    // hammering the key every 5 ticks: never a perfect one, and holes in the guard
    let hammer = { perfect: 0, parry: 0, hit: 0 };
    for (let phase = 0; phase < 17; phase++) {
      k.rest(); k.face(4); yield* wait(2);
      for (let i = 0; i < 60 + phase; i++) { if (i % 5 === 0) k.tap('d_parry'); yield; }
      hammer[k.blow().result]++;
    }
    // well timed again and again (0.4 s apart, the foe's three-hit string)
    k.rest(); k.face(4); yield* wait(2); const string = [];
    for (const gap of [0, 48, 62]) { yield* wait(Math.max(0, gap - 4)); k.tap('d_parry'); yield* wait(4); string.push(k.blow().result); d.clock.reset(); }
    // perfect: stop, then slow motion, in real time; the foe loses poise
    k.rest(); k.face(4); yield* wait(30); slow.length = 0;
    const poise0 = d.foe.poise; k.tap('d_parry'); yield* wait(3); k.blow(); const poise1 = d.foe.poise;
    let stopped = 0, total = 0;
    for (let i = 0; i < 90; i++) { yield; if (ctx.time.dt * 120 < 0.05) stopped++; if (ctx.time.slow < 0.999) total++; }
    const sl = slow.slice();
    // the answer: pressed on the parry itself (buffered through the stop) and in the middle of the slow motion
    const answer = [], acts = k.on(DEV.ACTION);
    for (const late of [2, 16]) {
      k.rest(); k.face(2.6); yield* wait(30); hits.length = 0; k.tap('d_parry'); yield* wait(3); k.blow(); yield* wait(late); k.tap('d_attack');
      const t0 = ctx.time.tick; acts.length = 0;
      for (let i = 0; i < 60 && !hits.length; i++) yield;
      const a = acts.find((x) => x.id === 'thrust'), start = a ? a.tick - t0 : 99;
      answer.push({ start, hit: hits.length ? hits[0].tick - t0 : 99, variant: d.act.variant, dmg: hits[0] && Math.round(hits[0].amount) });
    }
    // a volley of three shards, one press; each stone flies back and lands
    k.rest(); k.face(9); yield* wait(4); hits.length = pev.length = 0;
    const stones = [0, 1, 2].map(() => ({ position: V() })), way = []; let far = 0, jump = 0; const prev = [null, null, null];
    k.tap('d_parry'); yield* wait(4);
    const tv = ctx.time.t;
    for (let i = 0, shot = 0; i < 150; i++) {
      if (shot < 3 && ctx.time.t - tv >= shot * 0.16) {                          // 0.16 s of slowed time apart
        stones[shot].position.copy(P.eye).addScaledVector(P.forward(V()), 0.8); k.blow({ source: 'shard', shard: stones[shot], position: stones[shot].position.clone() }); shot++;
      }
      yield;
      stones.forEach((s, j) => { if (s.returned && !s.spent) { if (prev[j]) jump = Math.max(jump, prev[j].distanceTo(s.position)); prev[j] = s.position.clone(); far = Math.max(far, s.position.y); } });
    }
    way.push(...stones.map((s) => !!s.spent));
    const back = hits.filter((h) => h.id === 'shard_return');
    out.push(
      ok('정확 0~12틱(0.11 s), 보통 13~23틱(0.20 s), 그 뒤 피격: 근접·파편', win('근접 정면') && win('근접 60도 옆') && win('파편'), JSON.stringify(res)),
      ok('등 뒤 공격과 광선은 막지 못한다', res['등 뒤'].perfect + res['등 뒤'].normal + res['광선'].perfect + res['광선'].normal === 0),
      ok('헛친 쳐내기의 비용 ≤ 0.36 s, 다음 공격은 0.14 s 부터', cost <= 44 && cut <= 18, `${cost}틱, 공격 ${cut}틱`),
      ok('두드리면 정확한 쳐내기는 없고 빈틈이 생긴다', hammer.perfect === 0 && hammer.hit >= 4, JSON.stringify(hammer)),
      ok('제때 누르면 세 번 연속 정확(0.4 s 간격)', string.every((r) => r === 'perfect'), string.join(' ')),
      ok('정확: 히트스톱 0.08 s → 슬로 0.22 s(실제 시간, 앞뒤 완화 별도), 체간 -40', stopped >= 9 && stopped <= 11 && sl.length === 2 && sl[1].tick - sl[0].tick >= 24 && sl[1].tick - sl[0].tick <= 29 && poise0 - poise1 === MOVES.parry.perfectPoise,
        `정지 ${stopped}틱, 슬로 ${sl.length === 2 ? sl[1].tick - sl[0].tick : '-'}틱(완화 포함 ${total}), 체간 ${poise0}→${poise1}`),
      ok('되찌르기: 슬로 중에 누르면 바로 시작하고 0.15 s 안에 닿는다, 멈춤 중에 누르면 풀리자마자', answer[1].start === 0 && answer[1].hit <= 18 && answer[0].start <= 16 && answer[0].hit - answer[0].start <= 18 && answer.every((a) => a.variant === 'riposte'), JSON.stringify(answer)),
      ok('파편 세 발을 한 번에 걷어 내 모두 되돌려 맞힌다', way.every(Boolean) && back.length === 3 && pev.length === 3 && pev[1].chain, `${back.length}발 적중, 피해 ${back.map((h) => h.amount.toFixed(0)).join(' ')}`),
      ok('되돌아가는 궤적은 휘고 튀지 않는다', far > FLOOR + 1.9 && jump <= (RETURN.speed / 120) * 2.4, `최고 ${f2(far - FLOOR)} m, 틱당 최대 ${f2(jump)} m`),
    );
  }),

  play('duel_parry_live', '파수병의 진짜 공격마다 누르는 틱을 하나씩 옮겨 쳐내기 창을 잰다. 연속 막기, 파편 묶음, 광선, 순보로 피하기', 24000, sandbag(), function* (ctx, k, out) {
    const d = ctx.duel, P = ctx.player, hits = k.on(DEV.HIT), taken = k.on(DEV.PLAYER_HIT), res = {}, bad = [];
    const met = [], seg = (a, z, q) => { const o = V().subVectors(z, a), u = Math.max(0, Math.min(1, V().subVectors(q, a).dot(o) / o.dot(o))); return a.clone().addScaledVector(o, u).distanceTo(q); };
    ctx.events.on(DEV.PARRY, (p) => {                                                            // own: meeting point to the blade, gap: to his; best: the smallest gap anywhere on the blade
      const A = d.arms.anchors, F = d.foe.anchors, gap = p.source === 'melee' ? seg(F.blade, F.tip, p.position) : 0; let best = 9;
      for (let u = 0.18; u <= 0.8001; u += 0.01) best = Math.min(best, seg(F.blade, F.tip, V().lerpVectors(A.base, A.tip, u)));
      met.push({ own: seg(A.base, A.tip, p.position), src: p.source, attack: p.attack, gap, best });
    });
    const RANGE = { combo: 3.4, dash: 9.5, shards: 12, beam: 12 }, first = {};
    const begin = function* (id) {
      d.start({ ready: 99, foeAt: { position: V(CX, FLOOR, CZ - 8), yaw: Math.PI }, playerAt: { position: V(CX, FLOOR, CZ - 8 + RANGE[id]), yaw: 0 } });
      yield* wait(4); d.combat.refresh(); P.health = P.maxHealth; hits.length = taken.length = 0; d.foe.force(id);
      return ctx.time.tick;
    };
    const offers = () => d.foe.stats.offers;
    for (const id of ['combo', 'dash', 'shards']) {
      const t0 = yield* begin(id); let n = 0; while (!offers().length && n++ < 260) yield;       // left alone: when does it arrive
      first[id] = offers().length ? offers()[0].tick - t0 : -1;
      if (first[id] < 0) { bad.push(`${id}: 닿지 않음 ${JSON.stringify(d.foe.stats.attacks)} ${k.foe.position.toArray().map(f1)} ${P.position.toArray().map(f1)} ${d.foe.attack} ${d.state}`); continue; }
      const by = {};
      for (let lead = -1; lead <= 27; lead++) {
        const at = yield* begin(id); let pressed = -1;
        for (let i = 0; i < first[id] + 12 && !offers().length; i++) { if (ctx.time.tick - at === first[id] - lead) { k.tap('d_parry'); pressed = ctx.time.tick; } yield; }
        if (offers().length) by[pressed < 0 ? -1 : offers()[0].tick - pressed] = offers()[0].result; else bad.push(`${id}: 빗나감(${lead})`);
      }
      const ages = Object.keys(by).map(Number).filter((a) => a >= 0).sort((a, b) => a - b), rank = { perfect: 0, parry: 1, hit: 2 };
      res[id] = { perfect: ages.filter((a) => by[a] === 'perfect').length, parry: ages.filter((a) => by[a] === 'parry').length, order: ages.every((a, i) => !i || rank[by[a]] >= rank[by[ages[i - 1]]]), late: by[-1] };
    }
    // the three-blow string, held off with ordinary parries, then the first one perfectly
    const Tc = yield* begin('combo'); yield* wait(240); const lands = offers().map((o) => o.tick - Tc);
    yield* begin('combo'); const string = [], T0 = ctx.time.tick; let seen = 0;
    const press = lands.map((x) => x - 18);
    for (let i = 0; i < 260; i++) { if (press.includes(ctx.time.tick - T0)) k.tap('d_parry'); yield; while (seen < offers().length) string.push(offers()[seen++].result); }
    const lost = P.maxHealth - P.health;
    yield* begin('combo'); let brokeOff = false; const T1 = ctx.time.tick;
    for (let i = 0; i < 240; i++) { if (ctx.time.tick - T1 === first.combo - 6) k.tap('d_parry'); yield; }
    brokeOff = offers().length === 1 && offers()[0].result === 'perfect'; const poise = d.foe.poise;
    // a volley of three stones with one press
    const melee = met.slice(); yield* begin('shards'); met.length = 0; const T2 = ctx.time.tick;
    for (let i = 0; i < 330; i++) { if (ctx.time.tick - T2 === first.shards - 5) k.tap('d_parry'); yield; }
    const steel = met.slice();
    const volley = offers().map((o) => o.result), back = hits.filter((h) => h.id === 'shard_return').length;
    // the beam cannot be parried
    yield* begin('beam'); for (let i = 0; i < 330; i++) { if (i % 40 === 0) k.tap('d_parry'); yield; } const beam = offers().map((o) => o.result);
    // the dash: into the blow, back and to the side
    const dodge = {};
    for (const id of ['combo', 'dash', 'shards']) for (const way of ['forward', 'back', 'right']) {
      yield* begin(id); const t = ctx.time.tick; let near = 99;
      for (let i = 0; i < first[id] + 24; i++) {
        const n = ctx.time.tick - t; if (n === first[id] - 4) { k.hold(way); k.tap('d_dash'); } if (n === first[id] + 4) k.free();
        yield; near = Math.min(near, flat(P.position, k.foe.position));
      }
      dodge[`${id}/${way}`] = { hurt: taken.filter((h) => h.tick - t < first[id] + 18).length, near: +near.toFixed(2) };
    }
    const w = (id) => res[id] && res[id].order && Math.abs(res[id].perfect - 13) <= 1 && Math.abs(res[id].parry - 11) <= 1 && res[id].late === 'hit';
    out.push(
      ok('3연격·돌진·파편: 정확 0.11 s, 보통 0.20 s, 늦으면 피격', ['combo', 'dash', 'shards'].every(w) && !bad.length, JSON.stringify(res) + bad.join(' ')),
      ok('3연격을 타마다 막으면 피해 없음', string.join() === 'parry,parry,parry' && lost === 0, `${string.join(' ')}, 피해 ${lost}, 닿는 틱 ${lands.join(' ')}`),
      ok('첫 타를 정확히 쳐내면 연격이 끊긴다', brokeOff && poise <= FOE.poise - MOVES.parry.perfectPoise + 5, `체간 ${poise.toFixed(0)} / ${FOE.poise}`),
      ok('파편 묶음은 한 번 눌러 모두 되돌린다', volley.join() === 'perfect,perfect,perfect' && back === 3, `${volley.join(' ')}, 되돌려 맞힘 ${back}`),
ok('불꽃은 검 위에서, 근접은 돌검과 가장 가까운 점에서 튄다', melee.length > 20 && [...melee, ...steel].every((m) => m.own <= 0.01) && melee.every((m) => m.src !== 'melee' || m.gap <= m.best + 0.01), ['combo', 'dash'].map((id) => `${id}: 두 날의 축 사이 ${f2(Math.min(...melee.filter((m) => m.attack === id).map((m) => m.gap)))}~${f2(Math.max(...melee.filter((m) => m.attack === id).map((m) => m.gap)))} m`).join(', ')),
      ok('광선은 쳐내지 못한다', beam.length >= 4 && beam.every((r) => r === 'hit'), beam.join(' ')),
      ok('닿기 직전의 순보는 어느 쪽으로든 피해 없이 빠져나간다', Object.values(dodge).every((x) => x.hurt === 0 && x.near >= 1.15), JSON.stringify(dodge)),
    );
  }),

  play('duel_dash', '순보: 거리·시간·재사용·무적, 적 옆을 스쳐 지나기, 겨눈 순보는 앞에서 멈춤, 질주로 이어지는 속도', 9000, sandbag(), function* (ctx, k, out) {
    const d = ctx.duel, P = ctx.player, hits = k.on(DEV.HIT), dashes = k.on(DEV.DASH), A = d.arena;
    const free = V(0, FLOOR, -50), dirs = { 앞: [['forward'], 0], 뒤: [['back'], 0], 오른쪽: [['right'], 0], 왼쪽: [['left'], 0], 대각: [['forward', 'right'], 0], '입력 없음': [[], 0] };
    yield* wait(20);
    const dist = {}, time = {}; let wrong = [];
    for (const name in dirs) {
      k.rest(name === '앞' || name === '대각' || name === '입력 없음' ? free : V(0, FLOOR, -56), name === '오른쪽' || name === '왼쪽' ? Math.PI / 2 : 0); yield* wait(4);
      const from = P.position.clone(); k.tap('d_dash'); for (const a of dirs[name][0]) k.hold(a);
      let n = 0; yield; while (P.dashing || n === 0) { yield; n++; }
      dist[name] = flat(from, P.position); time[name] = n;
      if (dashes[dashes.length - 1].mode !== 'free') wrong.push(name);
    }
    // cooldown: hammer the key for 5 s
    k.rest(free, Math.PI / 2); yield* wait(4); dashes.length = 0;
    for (let i = 0; i < 560; i++) { if (i % 6 === 0) k.tap('d_dash'); yield; }
    const cool = dashes.slice(1).map((x, i) => (x.tick - dashes[i].tick) / 120);
    // invulnerability, one blow per tick after the press
    const seen = [];
    for (let at = 0; at < 34; at++) { k.rest(free, Math.PI / 2); yield* wait(2); k.tap('d_dash'); yield* wait(at + 1); seen.push(k.blow().result === 'dodge' ? 1 : 0); }
    const safe = seen.indexOf(0);
    // beside the foe: straight through from close range and slightly off centre from afar
    const pass = [];
    for (const [dd, off] of [[2.2, 0], [2.6, 0], [1.6, 0], [4.5, 15], [4.5, -15], [5.2, 14]]) {
      k.rest(); k.face(dd, off, 0); yield* wait(3); hits.length = dashes.length = 0;
      k.hold('forward'); k.tap('d_dash'); let near = 99; yield;
      const cutT = d.act.cutT, side = d.act.side, way = d.act.dir.clone(); let cut = null;          // side: seen along the path, not the gaze
      for (let i = 0; i < 24; i++) {
        yield; near = Math.min(near, flat(P.position, k.foe.position)); if (!P.dashing) k.free();
        if (hits.length && !cut) { const to = hits[0].position.clone().sub(P.eye), fw = P.forward(V()); cut = { off: +(to.angleTo(fw) * deg).toFixed(0), at: Math.round((d.act.hitT - cutT) * 120), right: Math.sign(way.x * to.z - way.z * to.x) === side }; }
      }
      const f = V(-Math.sin(P.yaw), 0, -Math.cos(P.yaw)), behind = V().subVectors(k.foe.position, P.position).dot(f) < 0;
      pass.push({ dd, off, mode: dashes[0] && dashes[0].mode, near: +near.toFixed(2), graze: hits.filter((h) => h.id === 'dash').length, behind, dmg: hits[0] && Math.round(hits[0].amount), cut });
    }
    // aimed at him from afar: stops in striking distance, the attack goes straight into a thrust
    const charge = [];
    for (const [dd, off] of [[7.5, 0], [6, 6], [5, -9], [3.4, 0]]) {
      k.rest(); k.face(dd, off, 0); yield* wait(3); hits.length = dashes.length = 0;
      k.hold('forward'); k.tap('d_dash'); yield* wait(9); k.tap('d_attack'); const t0 = ctx.time.tick; yield* wait(1); k.hold('forward', false);
      let near = 99; for (let i = 0; i < 40; i++) { yield; near = Math.min(near, flat(P.position, k.foe.position)); }
      const th = hits.find((h) => h.id === 'thrust');
      charge.push({ dd, off, mode: dashes[0] && dashes[0].mode, end: +flat(P.position, k.foe.position).toFixed(2), near: +near.toFixed(2), thrust: th ? th.tick - t0 : -1 });
    }
    // momentum
    k.rest(V(0, FLOOR, -47), 0); k.foe.position.z = -80; k.hold('forward'); yield* wait(60); k.tap('d_dash'); yield; while (P.dashing) yield;
    let slowest = 99; for (let i = 0; i < 30; i++) { yield; slowest = Math.min(slowest, P.moveSpeed); }
    const D = Object.values(dist), Tm = Object.values(time);
    out.push(
      ok('6.5 m ± 0.1, 어느 방향으로든', D.every((x) => Math.abs(x - 6.5) <= 0.1) && !wrong.length, JSON.stringify(Object.fromEntries(Object.entries(dist).map(([a, b]) => [a, +b.toFixed(2)]))) + wrong.join()),
      ok('이동 0.16 s(19~20틱)', Tm.every((x) => x >= 18 && x <= 21), Tm.join(' ')),
      ok('재사용 2.0 s (≤ 2.5)', cool.length >= 2 && cool.every((c) => c >= 1.98 && c <= 2.06), cool.map(f2).join(' ')),
      ok('움직이는 동안 내내 무적, 끝나고 0.1 s 안에 풀린다', safe >= 20 && safe <= 32 && seen.slice(safe).every((x) => !x), `무적 ${safe}틱 = ${f2(safe / 120)} s`),
      ok('가까이서·비껴 겨눈 순보는 겹치지 않고 옆을 스쳐 지나며 벤다', pass.every((p) => p.mode === 'pass' && p.near >= 1.15 && p.behind && p.graze === 1), JSON.stringify(pass)),
      ok('스치는 베기는 화면 안(시선에서 ≤ 45도)에서, 알려 준 쪽·시각(±2틱)에 닿는다', pass.every((p) => p.cut && p.cut.off <= 45 && p.cut.right && Math.abs(p.cut.at) <= 2), pass.map((p) => JSON.stringify(p.cut)).join(' ')),
      ok('멀리서 겨눈 순보는 앞에서 멈추고 곧바로 찌르기가 닿는다(≤ 12틱)', charge.every((c) => c.mode === 'charge' && Math.abs(c.end - MELEE.gap) < 0.25 && c.near >= 1.5 && c.thrust >= 0 && c.thrust <= 12), JSON.stringify(charge)),
      ok('순보 뒤 질주 속도가 끊기지 않는다', slowest >= 8.2, `최저 ${f2(slowest)} m/s`),
    );
    void A;
  }),

  play('duel_dash_bearings', '겨눈 순보: 석상이 어느 쪽에 있든 곧장 그에게 가서 그 앞에서 멈춘다', 4000, sandbag(), function* (ctx, k, out) {
    const d = ctx.duel, P = ctx.player, dashes = k.on(DEV.DASH), rows = [];
    yield* wait(20);
    for (const dd of [4, 6]) for (let i = 0; i < 8; i++) {
      const e = k.foe.position, yaw = i * Math.PI / 4, at = V(e.x + Math.sin(yaw) * dd, FLOOR, e.z + Math.cos(yaw) * dd);
      if (d.arena.clamp(at.clone()).distanceTo(at) > 1e-6) continue;          // no floor there
      k.rest(at, yaw); yield* wait(3); dashes.length = 0;
      const from = P.position.clone(), to = V().subVectors(e, from).setY(0).normalize(); let off = 0, way = 0; const last = from.clone();
      k.hold('forward'); k.tap('d_dash'); yield; k.free();
      for (let n = 0; n < 40; n++) {
        yield;
        const g = V().subVectors(P.position, from).setY(0); off = Math.max(off, g.addScaledVector(to, -g.dot(to)).length());
        way += flat(last, P.position); last.copy(P.position); if (!P.dashing) break;
      }
      rows.push({ dd, deg: i * 45, mode: dashes[0] && dashes[0].mode, off: +off.toFixed(2), way: +way.toFixed(2), end: +flat(P.position, e).toFixed(2) });
    }
    const bad = rows.filter((r) => r.mode !== 'charge' || r.off > 0.15 || r.way > r.dd || Math.abs(r.end - MELEE.gap) > 0.25);
    out.push(ok('여덟 방향에서 겨눴다', new Set(rows.map((r) => r.deg)).size === 8, `${rows.length}번`));
    out.push(ok('곧은 길에서 ≤ 0.15 m, 석상 앞(간격 ± 0.25 m)에서 멈춘다', !bad.length, JSON.stringify(bad.length ? bad : rows)));
  }),

  play('duel_lance', '별창: 조준 시간, 빠른 사격, 충전 곡선, 룬 점등, 관통과 비행 시간, 슬로 조건과 길이(실제 시간), 감도', 14000, { foeAt: { position: V(0, FLOOR, -74), yaw: Math.PI }, playerAt: { position: V(0, FLOOR, -56), yaw: 0 } }, function* (ctx, k, out) {
    const d = ctx.duel, P = ctx.player, act = d.act, hits = k.on(DEV.HIT), ev = k.on(DEV.LANCE), wall = k.on(DEV.WALL), slow = k.on(DEV.SLOW);
    const s0 = ctx.input.sensitivity;
    yield* wait(20);
    k.rest(); k.face(18); yield* wait(3); k.hold('d_aim'); k.tap('d_aim'); yield; let aim = 0; const id0 = act.id; while (act.aim01 < 1 && aim < 60) { yield; aim++; }
    const sAim = ctx.input.sensitivity / s0;
    ctx.game.setPaused(true); const sPause = ctx.input.sensitivity / s0; ctx.game.setPaused(false); yield; const sAgain = ctx.input.sensitivity / s0;
    k.free(); yield* wait(60); const sBack = ctx.input.sensitivity / s0;
    // both buttons at once, one click: how long until the shot is out
    k.rest(); k.face(18); yield* wait(3); ev.length = 0; k.hold('d_aim'); k.tap('d_aim', 'd_attack'); const t0 = ctx.time.tick; yield* wait(40);
    const quick = ev.find((e) => e.phase === 'fire'), quickT = quick ? quick.tick - t0 : 99; k.free();
    // fully aimed, a click of 1 tick
    k.rest(); k.face(18); yield* wait(3); k.hold('d_aim'); yield* wait(40); ev.length = 0; k.tap('d_attack'); const t1 = ctx.time.tick; yield* wait(5); const snap = ev.find((e) => e.phase === 'fire'); const snapT = snap ? snap.tick - t1 : 99; k.free();
    // charge curve
    const curve = []; let pips = null, travel = [], hole = null;
    for (const c of [0, 0.25, 0.5, 0.75, 1]) {
      k.rest(); k.face(18); k.foe.health = 1500; yield* wait(3); k.hold('d_aim'); yield* wait(40); ev.length = hits.length = wall.length = 0;
      const p0 = d.foe.poise = d.foe.maxPoise; void p0;
      k.hold('d_attack'); k.tap('d_attack'); yield* wait(c === 0 ? 1 : Math.round(c * 0.9 * 120) + (c === 1 ? 6 : 0)); k.hold('d_attack', false);
      let n = 0, q = null; const before = d.foe.poise; while (!hits.length && n < 30) { yield; n++; if (q === null && hits.length) q = d.foe.poise; }
      const fire = ev.find((e) => e.phase === 'fire'), h = hits[0]; yield* wait(30);
      curve.push({ c: fire ? +fire.charge.toFixed(2) : -1, dmg: h ? +h.amount.toFixed(0) : 0, part: h && h.part, poise: Math.round(before - (q === null ? before : q)) });
      if (h && fire) travel.push(h.tick - fire.tick);
      if (c === 1) { pips = ev.filter((e) => e.phase === 'pip').map((e) => e.tick); hole = { wall: wall.length, exit: h && h.exit ? h.exit.distanceTo(h.position) : 0, full: ev.some((e) => e.phase === 'full') }; }
      k.free(); yield* wait(20);
    }
    // slow motion: after a dash, in the air, only once each, never on the ground alone
    const slows = function* (prep, settle = 200) {
      k.rest(V(0, FLOOR, -56), Math.PI / 2); yield* wait(4); slow.length = 0; yield* prep(); yield* wait(settle);
      const on = slow.filter((e) => e.on), off = slow.filter((e) => !e.on); k.free();
      return { n: on.length, k: on[0] && on[0].k, real: on.length && off.length ? (off[0].tick - on[0].tick) / 120 : 0 };
    };
    const aimFor = function* (n) { k.hold('d_aim'); k.tap('d_aim'); yield* wait(n); k.hold('d_aim', false); };
    const dash = yield* slows(function* () { k.tap('d_dash'); yield* wait(26); yield* aimFor(90); });
    const twice = yield* slows(function* () { k.tap('d_dash'); yield* wait(26); yield* aimFor(4); yield* wait(6); yield* aimFor(40); });
    const late = yield* slows(function* () { k.tap('d_dash'); yield* wait(20 + 48); yield* aimFor(60); });
    const air = yield* slows(function* () { k.tap('jump'); yield* wait(14); yield* aimFor(80); }, 300);
    const ground = yield* slows(function* () { yield* aimFor(80); });
    const cancel = yield* slows(function* () { k.tap('d_dash'); yield* wait(26); yield* aimFor(10); });
    const poise = curve.map((c) => c.poise), dm = curve.map((c) => c.dmg / (c.part === 'head' ? 1.5 : c.part === 'limb' ? 0.85 : 1));
    const gap = pips.slice(1).map((t, i) => t - pips[i]);
    out.push(
      ok('누른 틱에 조준 시작, 완성 ≤ 0.25 s', id0 === 'lance_aim' && aim + 1 <= 30, `${aim + 1}틱 = ${f1((aim + 1) / 0.12)} ms`),
      ok('언제든 바로 쏠 수 있다: 동시에 눌러도 ≤ 0.15 s, 조준된 뒤에는 떼는 즉시', quickT <= 18 && snapT <= 1, `${quickT}틱 / ${snapT}틱`),
      ok('충전 곡선: 피해 90 → 240, 체간 25 → 90, 계속 커진다', Math.abs(dm[0] - 90) < 4 && Math.abs(dm[4] - 240) < 1 && dm.every((x, i) => !i || x > dm[i - 1] + 10) && poise.every((x, i) => !i || x > poise[i - 1]), JSON.stringify(curve)),
      ok('룬 7개가 고르게 켜지고 0.9 s 에 가득', pips.length === 7 && Math.max(...gap) - Math.min(...gap) <= 1 && hole.full, `간격 ${gap.join(' ')}틱`),
      ok('비행 시간이 보인다: 18 m 에 1~4틱(≤ 0.035 s)', travel.length === 5 && travel.every((t) => t >= 1 && t <= 4), travel.join(' ')),
      ok('관통: 몸을 지나 뒤쪽 벽까지', hole.wall === 1 && hole.exit > 0.3, `두께 ${f2(hole.exit)} m`),
      ok('순보 뒤 0.35 s 안의 조준: 0.3배, 실제 0.5 s', dash.n === 1 && dash.k === SLOWMO.lanceK && Math.abs(dash.real - 0.5) <= 0.02, JSON.stringify(dash)),
      ok('공중에서 조준해도 같다', air.n === 1 && Math.abs(air.real - 0.5) <= 0.02, JSON.stringify(air)),
      ok('한 번만: 다시 겨누기·늦은 조준·지상에서는 없다', twice.n === 1 && late.n === 0 && ground.n === 0, `${twice.n} ${late.n} ${ground.n}`),
      ok('조준을 풀면 슬로도 바로 끝난다', cancel.n === 1 && cancel.real < 0.15, f2(cancel.real)),
      ok('조준 중 감도는 확대만큼 느려지고 돌아온다', Math.abs(sAim - 0.565) < 0.03 && sBack === 1, `${f2(sAim)} → ${f2(sBack)}`),
      ok('조준 중에 멈춤 메뉴를 열면 플레이어가 정한 감도가 보인다', sPause === 1 && Math.abs(sAgain - sAim) < 1e-6, `${f2(sPause)}, 다시 ${f2(sAgain)}`),
    );
  }),

  play('duel_hitstop', '히트스톱은 강한 적중과 정확한 쳐내기에만 0.04~0.09 s, 멈춘 동안에도 시점은 입력을 따라 돈다', 6000, sandbag(), function* (ctx, k, out) {
    const d = ctx.duel, P = ctx.player, hits = k.on(DEV.HIT), rows = {};
    const run = function* (name, dist, prep) {
      k.rest(); k.face(dist); if (k.foe) { k.foe.health = 1500; d.foe.poise = 100; } yield* wait(4); hits.length = 0;
      let stop = 0, stuck = 0, turned = 0, cam0 = ctx.render.camera.rotation.y, ended = false;
      const g = prep();
      for (let i = 0; i < 230; i++) {
        if (!ended) ended = g.next().done;
        k.look(i % 16 < 8 ? 1 : -1);                                 // the hand on the mouse never rests
        yield;
        if (ctx.time.dt * 120 < 0.05) { stop++; if (ctx.time.tick % 2 === 0) { const c = ctx.render.camera.rotation.y; if (Math.abs(c - cam0) < 1e-5) stuck++; else turned++; } }
        if (ctx.time.tick % 2 === 0) cam0 = ctx.render.camera.rotation.y;
      }
      rows[name] = { s: +(stop / 120).toFixed(3), hit: hits.length, stuck, turned };
      k.free(); yield* wait(4);
    };
    yield* wait(20);
    const tap = (a, n = 1) => function* () { for (let i = 0; i < n; i++) { k.tap(a); yield* wait(22); } };
    yield* run('베기', 2.4, tap('d_attack'));
    yield* run('되베기', 2.4, tap('d_attack', 2));
    yield* run('찌르기', 2.4, function* () { k.tap('d_dash'); k.hold('back'); yield* wait(2); d.combat.reset(); k.free(); k.face(2.4); d.combat.force('thrust'); });
    yield* run('검기', 12, tap('d_attack', 3));
    yield* run('순보 스침', 2.4, function* () { k.hold('forward'); k.tap('d_dash'); yield* wait(20); k.free(); });
    yield* run('별창 즉발', 12, function* () { k.hold('d_aim'); yield* wait(40); k.tap('d_attack'); yield* wait(8); k.free(); });
    yield* run('별창 충전', 12, function* () { k.hold('d_aim'); yield* wait(30); k.hold('d_attack'); yield* wait(125); k.hold('d_attack', false); yield* wait(8); k.free(); });
    yield* run('쳐내기 보통', 3, function* () { k.tap('d_parry'); yield* wait(19); k.blow(); });
    yield* run('쳐내기 정확', 3, function* () { k.tap('d_parry'); yield* wait(4); k.blow(); });
    const none = ['베기', '되베기', '검기', '순보 스침', '별창 즉발', '쳐내기 보통'], strong = { 찌르기: 0.055, '별창 충전': 0.09, '쳐내기 정확': 0.08 };
    out.push(
      ok('가벼운 적중에는 멈춤 없음', none.every((n) => rows[n].s === 0) && ['베기', '되베기', '검기', '순보 스침', '별창 즉발'].every((n) => rows[n].hit > 0), JSON.stringify(rows)),
      ok('강한 적중과 정확한 쳐내기: 0.04~0.09 s', Object.keys(strong).every((n) => rows[n].s >= 0.04 && rows[n].s <= 0.09 && Math.abs(rows[n].s - strong[n]) <= 0.01), Object.keys(strong).map((n) => `${n} ${rows[n].s}`).join(', ')),
      ok('멈춘 동안에도 모든 프레임에서 시점이 돈다', Object.keys(strong).every((n) => rows[n].stuck === 0 && rows[n].turned >= 2), Object.keys(strong).map((n) => `${rows[n].turned}/${rows[n].stuck}`).join(' ')),
    );
    void P;
  }),

  play('duel_ranged_crescent', '검기: 사거리 밖이면 날아가 맞는다(속도, 피해, 베는 면의 기울기, 2도 이내 보정, 관통하는 찌르기 빛)', 6000, sandbag(-72), function* (ctx, k, out) {
    const d = ctx.duel, P = ctx.player, hits = k.on(DEV.HIT), wall = k.on(DEV.WALL), rel = k.on(DEV.RELEASE), rows = [];
    yield* wait(20);
    const throwAt = function* (dist, off, n) {
      k.rest(); k.face(dist, off); yield* wait(3); hits.length = wall.length = rel.length = 0;
      for (let i = 0; i < n - 1; i++) { d.combat.force(COMBO[i]); yield* wait(21); }
      k.rest(); k.face(dist, off); d.combat.force(COMBO[n - 1]); hits.length = wall.length = rel.length = 0;
      let shot = null, bend = 0, v = 0, off0 = 0;
      for (let i = 0; i < 90; i++) {
        yield;
        if (!shot && d.combat.shots.length) { shot = d.combat.shots[0]; bend = shot.direction.angleTo(P.forward(V())) * deg; off0 = shot.visual.distanceTo(P.eye); }
        if (shot && shot.alive && shot.age > 0) v = shot.prev.distanceTo(shot.position) * 120;
      }
      return { id: COMBO[n - 1], shot, bend, v, off0, hit: hits[0], hits: hits.length, wall: wall[0], ranged: rel.length && rel[0].ranged };
    };
    for (let n = 1; n <= 3; n++) rows.push(yield* throwAt(16, 0, n));
    const slight = yield* throwAt(16, 3.4, 1), wide = yield* throwAt(16, 9, 1), edge = yield* throwAt(3.9, 0, 1), close = yield* throwAt(3.5, 0, 1);
    const [a, b, c] = rows;
    out.push(
      ok('세 타 모두 날아가 한 번씩 맞는다', rows.every((r) => r.ranged && r.hits === 1 && r.hit.ranged && r.hit.id === r.id), rows.map((r) => `${r.id} ${r.hit ? r.hit.amount.toFixed(0) : '-'}`).join(', ')),
      ok('속도 70 m/s, 찌르기는 더 빠른 관통 빛', Math.abs(a.v - SWORDLIGHT.speed) < 1 && Math.abs(b.v - SWORDLIGHT.speed) < 1 && Math.abs(c.v - SWORDLIGHT.bolt.speed) < 1.5, rows.map((r) => f1(r.v)).join(' ')),
      ok('초승달은 베는 면에 눕는다(두 베기가 서로 반대로 지나감)', a.shot.kind === 'crescent' && c.shot.kind === 'bolt' && Math.cos(a.shot.roll) < -0.8 && Math.cos(b.shot.roll) > 0.8, `${f1(a.shot.roll * deg)}도 / ${f1(b.shot.roll * deg)}도`),
      ok('찌르기 빛은 몸을 뚫고 뒤쪽 돌에 닿거나 끝까지 난다, 베기 빛은 멈춘다', c.hit.exit && (c.wall || c.shot.travelled > 30) && !a.wall, `${f1(c.shot.travelled)} m`),
      ok('조준 보정 ≤ 2도, 6도 밖에서는 없음', slight.bend > 0.5 && slight.bend <= 2.01 && slight.hits === 1 && wide.bend < 0.01 && wide.hits === 0, `3.4도 벗어남 → ${f2(slight.bend)}도, 9도 → ${f2(wide.bend)}도`),
      ok('3.6 m 를 경계로 검과 검기가 갈린다', edge.ranged && !close.ranged && close.hits === 1, `${edge.ranged} ${close.ranged}`),
      ok('빛은 검이 지나는 앞쪽에서 태어난다(눈에서 0.8~2 m)', rows.every((r) => r.off0 > 0.8 && r.off0 < 2.4), rows.map((r) => f2(r.off0)).join(' ')),
    );
  }),

  play('duel_move_while_attacking', '움직이며 공격: 질주·슬라이드·공중·순보 끝자락, 속도를 잃지 않고 적과 겹치지 않는다', 6000, sandbag(-80), function* (ctx, k, out) {
    const d = ctx.duel, P = ctx.player, act = d.act, all = k.on(DEV.ACTION), swings = () => all.filter((a) => COMBO.includes(a.id)).length;
    yield* wait(20);
    k.rest(V(0, FLOOR, -46), 0); k.hold('forward'); yield* wait(90); all.length = 0; k.hold('d_attack');
    let slowest = 99; for (let i = 0; i < 200; i++) { yield; slowest = Math.min(slowest, P.moveSpeed); }
    const runN = swings(); k.free(); yield* wait(40);
    k.rest(V(0, FLOOR, -46), 0); k.hold('forward'); yield* wait(60); k.tap('crouch'); yield* wait(4); all.length = 0; k.tap('d_attack'); yield;
    const slide = { state: P.state, act: act.id }; let top = 0; for (let i = 0; i < 40; i++) { yield; top = Math.max(top, P.moveSpeed); } k.free(); yield* wait(60);
    k.rest(V(0, FLOOR, -46), 0); yield* wait(6); k.tap('jump'); yield* wait(16); k.tap('d_attack'); yield; const air = { grounded: P.grounded, act: act.id }; yield* wait(80);
    k.rest(V(0, FLOOR, -46), 0); yield* wait(6); k.tap('d_dash'); yield* wait(6); k.tap('d_attack'); let tail = null; for (let i = 0; i < 12; i++) { yield; if (act.id === 'thrust' && !tail) tail = { dashing: P.dashing, at: i + 7 }; } yield* wait(60);
    // strafe and back off while cutting: no step toward him against the keys
    k.rest(); k.foe.position.set(0, FLOOR, -70); k.face(3); yield* wait(4); k.hold('back'); yield* wait(12); const d0 = flat(P.position, k.foe.position); k.tap('d_attack'); yield* wait(12); const d1 = flat(P.position, k.foe.position); k.free(); yield* wait(50);
    // run against him for two seconds, attack held: never closer than the bodies allow, spacing kept while cutting
    k.rest(); k.face(6); k.hold('forward'); k.hold('d_attack'); let near = 99, jitter = 0, last = 0;
    for (let i = 0; i < 240; i++) { yield; const x = flat(P.position, k.foe.position); near = Math.min(near, x); if (i > 120) jitter = Math.max(jitter, Math.abs(x - last)); last = x; }
    k.free(); yield* wait(30); k.rest(); k.face(4); k.hold('forward'); let body = 99; for (let i = 0; i < 160; i++) { yield; body = Math.min(body, flat(P.position, k.foe.position)); } k.free();
    // he walks into the player
    k.rest(); k.face(1.6); let shoved = 99; for (let i = 0; i < 60; i++) { k.foe.position.z += 5.5 / 120; yield; shoved = Math.min(shoved, flat(P.position, k.foe.position)); }
    out.push(
      ok('질주하며 휘둘러도 8.5 ± 0.3 m/s', slowest >= 8.2 && runN >= 6, `최저 ${f2(slowest)} m/s, ${runN}타`),
      ok('슬라이드 중 공격, 속도 유지', slide.state === 'slide' && COMBO.includes(slide.act) && top > 8.5, `${JSON.stringify(slide)} ${f2(top)} m/s`),
      ok('공중에서 공격', !air.grounded && COMBO.includes(air.act), JSON.stringify(air)),
      ok('순보가 끝나기 전에 찌르기가 이어진다', tail && tail.dashing && tail.at <= 13, JSON.stringify(tail)),
      ok('물러나며 베면 끌려가지 않는다', d1 > d0, `${f2(d0)} → ${f2(d1)} m`),
      ok('공격 중에는 1.7 m 간격, 떨림 없음', near >= MELEE.gap - 0.12 && jitter < 0.03, `최소 ${f2(near)} m, 틱당 흔들림 ${jitter.toFixed(3)} m`),
      ok('몸은 겹치지 않는다(1.3 m)', body >= MELEE.bodies - 0.02 && shoved >= MELEE.bodies - 0.08, `밀고 들어감 ${f2(body)}, 밀려남 ${f2(shoved)}`),
    );
  }),

  play('duel_combat_fuzz', '아무 키나 60초: 살아 있는 파수병 앞에서 상태·간격·시계·감도가 끝까지 온전하다', 8400, { ready: 0.2 }, function* (ctx, k, out) {
    const d = ctx.duel, P = ctx.player, act = d.act, dice = ctx.rng('duel:fuzz'), rng = () => dice.next(), s0 = ctx.input.sensitivity;
    const bad = [], seen = {}, taps = ['d_attack', 'd_attack', 'd_attack', 'd_parry', 'd_dash', 'd_tether', 'd_flourish', 'd_aim', 'jump', 'crouch'], held = ['d_attack', 'd_aim', 'forward', 'back', 'left', 'right'];
    const note = (what) => { if (bad.length < 12 && !bad.some((b) => b.startsWith(what))) bad.push(`${what}@${ctx.time.tick} ${act.id}`); };
    let near = 99, jump = 0, most = 0, slowRun = 0, longest = 0, same = 0, id = '', serial = -1, turns = 0;
    const last = P.position.clone();
    yield* wait(40);
    for (let i = 0; i < 7200; i++) {
      if (rng() < 0.09) k.tap(taps[(rng() * taps.length) | 0]);
      if (rng() < 0.03) k.hold(held[(rng() * held.length) | 0], rng() < 0.6);
      const e = k.foe;
      if (e && rng() < 0.5) {                                                                  // keep him roughly in view, like a player
        const want = Math.atan2(P.position.x - e.position.x, P.position.z - e.position.z); let da = ((want - P.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        da = Math.max(-0.05, Math.min(0.05, da + (rng() - 0.5) * 0.1)); k.look(-da / ctx.input.sensitivity, (rng() - 0.5) * 6);
      }
      P.health = P.maxHealth; if (e) e.health = e.maxHealth;
      last.copy(P.position);
      yield;
      if (act.serial !== serial) { if (act.serial < serial || act.serial > serial + 3 && serial >= 0) note('serial'); serial = act.serial; seen[act.id] = (seen[act.id] || 0) + 1; turns++; }
      if (!MOVES[act.id] || act.def !== MOVES[act.id] || !['idle', 'windup', 'active', 'recover', 'hold'].includes(act.phase)) note('행동 상태');
      if (![P.position.x, P.position.y, P.position.z, P.eye.y, P.yaw, act.t, act.charge, act.aim01, ctx.input.sensitivity].every(Number.isFinite)) note('NaN');
      if (Math.abs(P.eye.x - P.position.x) + Math.abs(P.eye.z - P.position.z) > 0.35) note('눈이 몸에서 떨어짐');
      if (k.foe) near = Math.min(near, flat(P.position, k.foe.position));
      jump = Math.max(jump, P.position.distanceTo(last)); most = Math.max(most, d.combat.shots.length);
      if (d.combat.shots.some((x) => !Number.isFinite(x.position.x) || !x.alive && x.age > 1)) note('투사체');
      slowRun = ctx.time.slow < 0.999 ? slowRun + 1 : 0; longest = Math.max(longest, slowRun);
      same = act.id === id && act.id !== 'idle' && act.id !== 'lance_aim' ? same + 1 : 0; id = act.id;
      if (same > 480) note('행동에 갇힘');
      if (P.position.y < FLOOR - 0.6 || P.position.y > FLOOR + 3) note('바닥을 벗어남');
    }
    // hands off. His brain stops choosing, but what he has begun runs out, and a blow that lands is a new reason to
    // move: the 280 ticks count from the release or the last blow, whichever is later.
    k.free(); d.lastOpts = { ...d.lastOpts, foe: 'idle' };
    const blows = k.on(DEV.PLAYER_HIT); let from = ctx.time.tick, n = 0;
    do { yield; if (blows.length) from = Math.max(from, blows[blows.length - 1].tick); } while (n++ < 900 && (ctx.time.tick - from < 280 || d.foe.attacks && d.foe.attacks.id));
    const kinds = Object.keys(seen).length;
    out.push(
      ok('상태가 깨지지 않는다', bad.length === 0, bad.join(', ') || `행동 ${turns}번`),
      ok('모든 행동이 나왔다', ['slash1', 'slash2', 'thrust', 'parry', 'dash', 'lance_aim', 'lance_fire', 'tether', 'flourish'].every((x) => seen[x] > 0), `${kinds}종 ${JSON.stringify(seen)}`),
      ok('몸이 겹치지 않고 순간이동하지 않는다', near >= MELEE.bodies - 0.12 && jump <= 0.62, `최소 간격 ${f2(near)} m, 틱당 최대 이동 ${f2(jump)} m`),
      ok('투사체가 쌓이지 않고 슬로가 이어 붙지 않는다', most <= 12 && longest <= 260, `동시에 ${most}개, 가장 긴 슬로 ${f2(longest / 120)} s`),
      ok('손을 떼면 제자리로: 쉬는 자세, 시계 1, 감도 원래대로', n < 900 && act.id === 'idle' && ctx.time.slow === 1 && ctx.input.sensitivity === s0 && act.aim01 === 0, `${act.id} ${ctx.time.slow} ${ctx.input.sensitivity / s0}, 손을 뗀 뒤 맞은 횟수 ${blows.length}, 그 뒤 ${ctx.time.tick - from}틱`),
    );
  }),

  ...contact(),
];
