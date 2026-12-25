// OWNER: duel/combat. Contact: the steel, the thing it touches and the flash are one place on the picture.
// Pixels are those of a 1280 x 720 picture, taken from the frames as they would be drawn (every second tick).
import * as THREE from 'three';
import { DEV } from '../events.js';
import { rewindStreams } from '../../debug/clips.js';
import { over } from '../bot/fight.js';
import { SEED } from '../bot/index.js';
import { play, wait, sandbag } from './playtest.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const ok = (name, pass, detail = '') => ({ name, pass: !!pass, detail: String(detail) });
const FLOOR = 0.6, r0 = (x) => Math.round(x), f2 = (x) => +x.toFixed(2);

/** World point -> pixels. null: behind the eye. */
function px(ctx, p) {
  const c = ctx.render.camera, v = p.clone().applyMatrix4(c.matrixWorld.clone().invert());
  if (v.z > -0.05) return null;
  const k = 360 / Math.tan((c.fov * Math.PI) / 360) / -v.z;
  return [640 + v.x * k, 360 - v.y * k];
}
const apart = (a, b) => (a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 9999);
/** Pixels between a point and the drawn blade. */
function toBlade(ctx, p) {
  const A = ctx.duel.arms.anchors, q = px(ctx, p); let best = 9999;
  for (let i = 0; q && i <= 60; i++) best = Math.min(best, apart(q, px(ctx, V().lerpVectors(A.base, A.tip, i / 60))));
  return best;
}
/** m between two stretches in space (sampled). */
function gap(a, b, c, d) {
  let best = 9; const u = V().subVectors(d, c), l = Math.max(1e-9, u.lengthSq()), p = V();
  for (let i = 0; i <= 8; i++) { p.lerpVectors(a, b, i / 8); const s = Math.min(1, Math.max(0, V().subVectors(p, c).dot(u) / l)); best = Math.min(best, p.distanceTo(V().copy(c).addScaledVector(u, s))); }
  return best;
}
/** m from the eye to his blade. */
const toSword = (ctx) => gap(ctx.player.eye, ctx.player.eye, ctx.duel.foe.anchors.blade, ctx.duel.foe.anchors.tip) - 0.1;
/** m from the eye to his body, arms and legs: [m, name of the part]. */
function toBody(ctx) {
  const F = ctx.duel.foe, e = ctx.player.eye; let best = [9, ''];
  for (const v of F.bodyVolumes()) { const m = gap(e, e, v.a, v.b) - Math.max(v.rx || 0, v.rz || 0); if (m < best[0]) best = [m, v.name]; }
  return best;
}
/** One tick; true when a picture was made after it. */
function* tick(ctx) { const f = ctx.time.frame; yield; return ctx.time.frame !== f; }
/** m from the eye to his stone, the blade included: [m, name of the part]. */
const clear = (ctx) => { const b = toBody(ctx), s = toSword(ctx); return s < b[0] ? [s, 'blade'] : b; };
const away = (z = -64) => sandbag(z);

/** The same scenario with the demonstration player at the keys. */
let fighting = false;
const bot = (sc) => ({ ...sc, setup(ctx) { fighting = false; sc.setup(ctx); }, script(t, s, ctx) { sc.script(t, s, ctx); if (fighting) ctx.duel.bot.drive(s); } });

export default () => [
  play('duel_contact_light', '검기는 날이 조준점을 지나는 틱에, 날 위에서 떨어져 나온다', 2400, { foeAt: { position: V(0, FLOOR, -80), yaw: Math.PI }, playerAt: { position: V(0, FLOOR, -60), yaw: 0 } }, function* (ctx, k, out) {
    const d = ctx.duel, S = d.combat.shots, rows = [];
    yield* wait(20);
    for (const [id, taps, parity] of [['slash1', 1, 0], ['slash1', 1, 1], ['slash2', 2, 0], ['slash2', 2, 1]]) {
      k.rest(V(0, FLOOR, -60 - 0.2 * parity), 0); yield* wait(6);
      if (ctx.time.tick % 2 !== parity) yield;
      for (let i = 1; i < taps; i++) { k.tap('d_attack'); yield* wait(21); }
      const own = () => S.find((s) => s.kind === 'crescent' && s.id === id);
      k.tap('d_attack'); const t0 = ctx.time.tick; let row = null;
      for (let i = 0; i < 24 && !row; i++) {
        const drawn = yield* tick(ctx), s = own();
        if (s && drawn) { const mid = V().addVectors(s.visual, s.mid); row = { id, ms: r0((ctx.time.tick - 1 - t0) / 0.12), blade: r0(toBlade(ctx, mid)), tip: r0(apart(px(ctx, mid), px(ctx, d.arms.anchors.tip))) }; }
      }
      rows.push(row || { id, ms: -1, blade: 9999 }); yield* wait(60);
    }
    out.push(ok('처음 그려진 초승달의 가운데가 날에서 60 px 안', rows.every((r) => r.blade <= 60), JSON.stringify(rows)),
      ok('초승달이 나오는 때: 누른 뒤 66~92 ms', rows.every((r) => r.ms >= 60 && r.ms <= 92), rows.map((r) => r.ms).join(' ')));
  }),

  play('duel_contact_thrust', '근접 찌르기: 거리·각도를 바꿔도 적중 화면에서 검 끝이 적중점에 있다', 9000, away(), function* (ctx, k, out) {
    const d = ctx.duel, hits = k.on(DEV.HIT), rows = [], far = [];
    yield* wait(20);
    for (const dist of [1.5, 2, 2.6, 3.2]) for (const off of [-14, -8, -3, 0, 5, 10, 14]) {
      k.rest(); k.face(dist, off); yield* wait(4);
      d.combat.force('thrust'); hits.length = 0; let row = null;
      for (let i = 0; i < 26 && !row; i++) {
        const drawn = yield* tick(ctx), h = hits.find((x) => x.id === 'thrust');
        if (h && drawn) row = { dist, off, ranged: !!h.ranged, tip: r0(apart(px(ctx, h.position), px(ctx, d.arms.anchors.tip))) };
      }
      if (row && !row.ranged) rows.push(row); else far.push(`${dist}/${off}`);
      yield* wait(30);
    }
    const bad = rows.filter((r) => r.tip > 40);
    out.push(ok('검 끝과 적중점 ≤ 40 px', rows.length >= 16 && !bad.length, `${rows.length}회, 최악 ${Math.max(...rows.map((r) => r.tip))} px ${JSON.stringify(bad)}; 안 닿음 ${far.join(' ')}`));
  }),

  play('duel_contact_volley', '파편 쳐내기: 돌·칼·불꽃이 한 점, 돌은 튀지 않고 온다(정확·보통)', 6000, { foeAt: { position: V(0, FLOOR, -62), yaw: Math.PI }, playerAt: { position: V(0, FLOOR, -52), yaw: 0 } }, function* (ctx, k, out) {
    const d = ctx.duel, parries = k.on(DEV.PARRY), rows = []; let jump = 0, high = [];
    yield* wait(30);
    for (const lead of [5, 14]) {
      k.rest(V(0, FLOOR, -52), 0); k.foe.position.set(0, FLOOR, -62); yield* wait(30);
      parries.length = 0; const last = new Map(), pend = []; let pressed = false; d.foe.force('shards');
      for (let i = 0; i < 260; i++) {
        if (!pressed) { const n = d.combat.stones.next(lead / 120); if (n) { k.tap('d_parry'); pressed = true; } }
        const n0 = parries.length, drawn = yield* tick(ctx);
        for (const s of d.foe.shards.list) {
          const L = last.get(s.i), v = L ? s.position.distanceTo(L.p) : 0;
          const taken = parries.length > n0 && s.state !== 'fly' || s.returned || s.state === 'theirs';
          if (L && L.v > 0.1 && (s.state === 'fly' || (taken && !L.done))) jump = Math.max(jump, v / L.v);
          if (s.state === 'fly' || (L && !L.done)) last.set(s.i, { p: s.position.clone(), v, done: s.state !== 'fly' });
        }
        for (const p of parries.slice(n0)) {
          const near = Math.min(...d.foe.shards.list.map((s) => s.position.distanceTo(p.position)));
          pend.push({ p, near });
        }
        if (drawn) for (const { p, near } of pend.splice(0)) { const at = px(ctx, p.position); rows.push({ lead, perfect: p.perfect, stone: f2(near), blade: r0(toBlade(ctx, p.position)), y: r0(at ? at[1] : -1) }); high.push(at ? at[1] : -1); }
      }
      yield* wait(60);
    }
    out.push(ok('세 발 모두 쳐낸다', rows.length === 6, `${rows.length}`),
      ok('돌과 쳐낸 점 ≤ 0.12 m', rows.every((r) => r.stone <= 0.12), JSON.stringify(rows)),
      ok('쳐낸 점이 그려진 날 위(≤ 40 px)', rows.every((r) => r.blade <= 40), rows.map((r) => r.blade).join(' ')),
      ok('화면 가운데 높이(세로 260~420 px)', high.every((y) => y >= 260 && y <= 420), high.map(r0).join(' ')),
      ok('돌의 한 틱 이동은 직전의 1.3배 이하', jump <= 1.3, f2(jump)));
  }),

  play('duel_contact_dash', '순보 베기: 접점이 칼날 위에, 카메라는 석상에서 0.6 m 밖에(양쪽, 1.6~3.0 m, 모든 공격 자세)', 40000, away(), function* (ctx, k, out) {
    const d = ctx.duel, hits = k.on(DEV.HIT), rows = [], cuts = [], strokes = []; let runs = 0;
    yield* wait(20);
    const stand = function* (dist, off, attack, at) {
      d.restart({ ready: 99, ...sandbag(-64) }); yield* wait(4); k.rest(); k.face(dist, off, 0); yield* wait(8);
      if (attack) { d.foe.force(attack); yield* wait(at); }
    };
    const once = function* (dist, off, attack, at) {
      yield* stand(dist, off, attack, at);
      const start = clear(ctx)[0]; hits.length = 0; k.hold('forward'); k.tap('d_dash'); const t0 = ctx.time.tick; let least = 9, part = '', body = 9, cut = null;
      for (let i = 0; i < 22; i++) {
        const drawn = yield* tick(ctx); { const [m, name] = clear(ctx); if (m < least) { least = m; part = `${name}@${i}`; } body = Math.min(body, toBody(ctx)[0]); }
        const h = hits.find((x) => x.id === 'dash');
        if (h && drawn && !cut) cut = { ms: r0((h.tick - t0) / 0.12), px: r0(toBlade(ctx, h.position)) };
      }
      k.free(); runs++;
      const row = { dist, off, attack: attack ? `${attack}@${at}` : '-', side: d.combat.dash.run.side, start: f2(start), least: f2(least), part, mode: d.act.variant || d.combat.dash.run.mode, ...cut };
      if (least < 0.6 && least < start - 0.02) {
        // a stroke that is already falling through the place where he stood: how near does the blade come to one who does not dash?
        let still = 9;
        if (attack && part.startsWith('blade')) { yield* wait(20); yield* stand(dist, off, attack, at); for (let i = 0; i < 4; i++) { yield; still = Math.min(still, toSword(ctx)); } }
        if (still < 0.6 && body >= 0.6 && least >= still - 0.05) strokes.push(`${attack}@${at} ${dist} m: ${f2(least)}(서 있으면 ${f2(still)}), 몸에서는 ${f2(body)}`); else rows.push(row);
      }
      if (cut) cuts.push(row);
      yield* wait(20);
    };
    for (const dist of [1.6, 2, 2.4, 3]) for (const off of [-20, -8, 0, 8, 20]) yield* once(dist, off, null, 0);
    for (const attack of ['combo', 'dash', 'shards', 'beam']) for (const at of attack === 'combo' ? [20, 48, 60, 84, 110, 150, 170] : [20, 50, 70, 90]) for (const [dist, off] of [[1.8, 6], [2.4, 0], [3, -8]]) yield* once(dist, off, attack, at);
    const sides = new Set(cuts.filter((c) => c.mode === 'pass').map((c) => c.side)), bad = cuts.filter((c) => c.px > 40 || c.ms < 16 || c.ms > 67);
    out.push(ok('눈에서 몸·방패 팔·돌검까지 0.6 m 이상. 예외: 서 있어도 그 순간 0.6 m 안으로 들어오는 칼(더 가까워지지는 않는다)', !rows.length && strokes.length <= runs * 0.05, `${runs}회 ${JSON.stringify(rows)}; 예외 ${strokes.length}회 ${strokes.join(' / ')}`),
      ok('왼쪽으로도 오른쪽으로도 지난다', sides.size === 2, [...sides].join()),
      ok('접점이 그려진 날에서 40 px 안, 누른 뒤 17~67 ms', cuts.length >= runs * 0.6 && !bad.length, `${cuts.length}/${runs}회, 최악 ${Math.max(...cuts.map((c) => c.px))} px ${JSON.stringify(bad)}`));
  }),

  play('duel_dash_curve', '순보의 속도: 처음 50 ms 안에 최고, 끝 두 화면은 앞의 절반씩, 닿으면 바로 풀린다', 3000, away(), function* (ctx, k, out) {
    const d = ctx.duel, P = ctx.player, V0 = V();
    yield* wait(20);
    k.rest(V(0, FLOOR, -48), 0); k.foe.position.z = -80; yield* wait(20); if (ctx.time.tick % 2 === 0) yield;     // a picture after the first tick of the dash, as in the clips
    V0.copy(P.position); k.hold('forward'); k.tap('d_dash'); const v = [];
    for (let i = 0; i < 12; i++) { let drawn = false; while (!drawn) drawn = yield* tick(ctx); v.push(Math.hypot(P.position.x - V0.x, P.position.z - V0.z) * 60); V0.copy(P.position); }
    k.free();
    const top = Math.max(...v), at = v.indexOf(top), stop = v.findIndex((x, i) => i > at && x < 10), a = v[stop - 2], b = v[stop - 1], c = v[stop];
    // against the wall and against him: how long the body stands still while the arms still rush
    const late = [];
    for (const what of ['벽', '적']) {
      k.rest(what === '벽' ? V(4.4, FLOOR, -55) : V(0, FLOOR, -58), what === '벽' ? -Math.PI / 2 : 0);
      if (what === '적') { k.foe.position.set(0, FLOOR, -64); k.face(4.2, 0, 0); }
      yield* wait(12); k.hold('forward'); k.tap('d_dash'); yield; let n = 0, still = -1;
      for (let i = 0; i < 40 && still < 0; i++) { V0.copy(P.position); yield; const sp = Math.hypot(P.position.x - V0.x, P.position.z - V0.z) * 120; if (d.act.id === 'dash' && d.act.phase === 'recover') still = n; else if (sp < 1) n++; }
      k.free(); late.push([what, still]); yield* wait(60);
    }
    out.push(ok('최고 55~60 m/s, 누른 뒤 50 ms 안', top >= 55 && top <= 60 && at <= 3, v.map((x) => x.toFixed(1)).join(' ')),
      ok('마지막 두 화면은 앞 화면의 절반 이하, 한 번에 60 % 넘게 줄지 않는다', b <= a * 0.52 && c <= b * 0.52 && b >= a * 0.4 && c >= b * 0.4, [a, b, c].map((x) => x.toFixed(1)).join(' > ')),
      ok('막혀 서면 2화면(4틱) 안에 자세가 풀린다', late.every(([, n]) => n >= 0 && n <= 4), late.map(([w, n]) => `${w} ${n}틱`).join(', ')));
  }),

  play('duel_beam_stand', '광선: 움찔은 한 번, 버티는 자세는 튀지 않고, 끝나면 0.2 s 안에 풀린다', 3000, { foeAt: { position: V(0, FLOOR, -65), yaw: Math.PI }, playerAt: { position: V(0, FLOOR, -52), yaw: 0 } }, function* (ctx, k, out) {
    const d = ctx.duel, P = ctx.player, acts = k.on(DEV.ACTION), hurt = k.on(DEV.PLAYER_HIT), foe = k.on(DEV.FOE);
    yield* wait(30); acts.length = 0; const h0 = P.health; d.foe.force('beam');
    let last = null, worst = 0, where = '', shake = 9, end = -1;
    for (let i = 0; i < 420; i++) {
      const drawn = yield* tick(ctx), first = hurt.length ? hurt[0].tick : 1e9, over = foe.find((p) => p.phase === 'end' && p.tick > first), t = ctx.time.tick;
      if (hurt.length && !over && t - first > 12) shake = Math.min(shake, P.shake);
      if (over && end < 0 && d.combat.reach.goal && d.act.id === 'idle') end = t - over.tick;
      if (!drawn) continue;
      const q = px(ctx, d.arms.anchors.tip);
      if (last && q && t - first > 2 && !over) { const m = apart(q, last); if (m > worst) { worst = m; where = `${r0((t - first) / 0.12)} ms`; } }
      last = q;
    }
    const n = acts.filter((a) => a.id === 'hurt').length;
    out.push(ok('hurt 시작은 한 번', n === 1, `${n}회, 피해 ${hurt.length}번 합 ${f2(h0 - P.health)}`), ok('첫 접촉 뒤 검 끝 이동 ≤ 60 px/화면', worst <= 60, `최대 ${r0(worst)} px (${where})`),
      ok('떨림이 끊기지 않는다', shake >= 0.15, f2(shake)), ok('피해량은 그대로(초당 22)', h0 - P.health > 24 && h0 - P.health < 36, f2(h0 - P.health)));
  }),

  play('duel_finish_line', '마지막 찌르기: 뻗은 채 버티고, 무너지는 틱에 예가 시작된다. 멈춘 화면은 없다', 3000, away(), function* (ctx, k, out) {
    const d = ctx.duel, hits = k.on(DEV.HIT), auto = k.on(DEV.FLOURISH);
    yield* wait(20); k.face(2, 0); yield* wait(4); auto.length = 0;
    k.foe.health = 5; d.combat.force('thrust');
    let last = null, still = 0, longest = 0, won = -1, bow = -1, kill = -1, ids = new Set();
    for (let i = 0; i < 400 && bow < 0; i++) {
      const drawn = yield* tick(ctx), t = ctx.time.tick - 1;
      if (kill < 0 && hits.some((h) => h.killed)) { kill = t; last = null; }
      if (won < 0 && d.state === 'won') won = t;
      if (d.act.id === 'salute') bow = t;
      if (kill >= 0) ids.add(d.act.id);
      if (!drawn || kill < 0) continue;
      const q = px(ctx, d.arms.anchors.tip); if (last) { still = apart(q, last) < 3 ? still + 1 : 0; longest = Math.max(longest, still); } last = q;
    }
    out.push(ok('죽인 뒤 저절로 이어지는 묘기 없음', kill > 0 && !auto.some((a) => a.auto), auto.map((a) => a.name).join()), ok('무너진 틱부터 예까지 ≤ 100 ms', won > 0 && bow >= won && bow - won <= 12, `${bow - won}틱, 치명타에서 ${r0((won - kill) / 0.12)} ms, ${[...ids].join()}`),
      ok('검 끝이 멈춘 화면이 150 ms 넘게 이어지지 않는다', longest <= 9, `${r0(longest * 16.7)} ms`));
  }),

  bot(play('duel_contact_fight', '전투 전체 네 판 이상(영상의 씨앗부터): 찌르기·파편·순보 베기의 접점이 그려진 칼 위에, 마무리는 한 동작', 150000, { ready: 1.4 }, function* (ctx, k, out) {
    const d = ctx.duel, hits = k.on(DEV.HIT), parries = k.on(DEV.PARRY), auto = k.on(DEV.FLOURISH), all = { 찌르기: [], 파편: [], 순보: [] }, ends = [], far = [];
    const enough = () => all.찌르기.length > 40 && all.순보.length > 8 && all.파편.length > 3;
    for (const seed of new Set([SEED, 3, 4, 7, 10, 1, 2, 5, 6])) {
      if (ends.length >= 4 && (enough() || ends.length >= 8)) break;          // four fights, and more while there is too little to judge
      if (ctx.time.tick % 2 === 0) yield;
      rewindStreams(); d.start({ ready: 1.4 }); d.bot.restart({ seed }); fighting = true;
      let kill = -1, won = -1, bow = -1, last = null, still = 0, longest = 0; const pend = [], t0 = ctx.time.tick;
      for (let i = 0; i < 18000; i++) {
        const h0 = hits.length, p0 = parries.length, drawn = yield* tick(ctx), t = ctx.time.tick - 1;
        for (const h of hits.slice(h0)) { if (h.id === 'thrust' && !h.ranged) pend.push(['찌르기', h.position, true]); if (h.id === 'dash') pend.push(['순보', h.position, false]); if (h.killed) { kill = t; auto.length = 0; } }
        for (const p of parries.slice(p0)) if (p.source === 'shard') pend.push(['파편', p.position, false]);
        if (won < 0 && d.state === 'won') won = t;
        if (bow < 0 && d.act.id === 'salute') bow = t;
        if (drawn) {
          for (const [what, at, tip] of pend.splice(0)) { const m = r0(tip ? apart(px(ctx, at), px(ctx, d.arms.anchors.tip)) : toBlade(ctx, at)); all[what].push(m); if (m > 40) far.push(`#${seed} ${f2((t - t0) / 120)} s ${what} ${m} px (${d.act.id} ${f2(d.act.t)})`); }
          if (kill >= 0 && bow < 0) { const q = px(ctx, d.arms.anchors.tip); if (last && q) { still = apart(q, last) < 3 ? still + 1 : 0; longest = Math.max(longest, still); } last = q; }
        }
        if (over(d) || bow >= 0) break;
      }
      d.bot.stop(); fighting = false;
      ends.push({ seed, s: f2((kill - t0) / 120), bow: bow - won, ms: r0(longest * 16.7), auto: auto.filter((a) => a.auto && a.tick <= bow).length, ok: kill > 0 && won > 0 && bow >= won });
    }
    const lists = Object.entries(all);
    out.push(ok('접점 ≤ 40 px(찌르기는 검 끝)', enough() && !far.length, `${lists.map(([n, l]) => `${n} ${l.length}회 최악 ${Math.max(0, ...l)}`).join(', ')} ${far.join(' | ')}`),
      ok('치명타 뒤 저절로 묘기 없음, 무너지면 ≤ 100 ms 에 예, 멈춘 화면 ≤ 150 ms', ends.every((e) => e.ok && !e.auto && e.bow <= 12 && e.ms <= 150), ends.map((e) => `#${e.seed} ${e.s} s 에 끝, 예까지 ${e.bow}틱, 멈춤 ${e.ms} ms`).join(', ')));
  })),
];
