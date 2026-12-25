// OWNER: duel/motion. The promises of the flourishes: any key cuts them on the tick it is pressed and nothing jumps when it
// does, wherever the steel is on its way round the hand; by themselves they only appear when nobody asks for anything.
// Collected by playtest.js.
import { DEV } from '../events.js';
import { V, Q, logQ } from './math.js';
import { CH, FN } from './clip.js';
import { BEAT } from './links.js';

const ok = (name, pass, detail = '') => ({ name, pass: !!pass, detail: String(detail) });
const DEG = 180 / Math.PI, FAR = 1e6;

/** A scenario as a generator body(ctx, k, checks): each `yield` is one tick. k.tap / k.hold / k.free for the coming tick. */
export function play(name, desc, maxTicks, body) {
  let gen, done, checks, taps, keys, offs;
  return {
    name, desc, maxTicks, renderEvery: 0,
    setup(ctx) {
      done = false; checks = []; taps = []; keys = {}; offs = [];
      ctx.duel.start({ ready: FAR, foe: false });
      gen = body(ctx, {
        tap: (a) => taps.push(a), hold: (a, v = true) => { keys[a] = v; }, free() { keys = {}; },
        on(type) { const l = []; offs.push(ctx.events.on(type, (p) => l.push({ tick: ctx.time.tick, ...p }))); return l; },
      }, checks);
    },
    script(tick, s) {
      s.clear();
      if (!done && gen.next().done) done = true;
      for (const a in keys) if (keys[a]) s.hold(a);
      for (const a of taps) s.tap(a);
      taps.length = 0;
    },
    until: () => done,
    assert() { for (const f of offs) if (typeof f === 'function') f(); if (!done) checks.push(ok('시나리오가 끝까지 돌았다', false, `${maxTicks}틱 초과`)); return checks; },
  };
}
export const wait = function* (n) { for (let i = 0; i < n; i++) yield; };

/** What is in the hands on a tick: joints and the sword as it is seen (fist and finger play together). */
export function meter(ctx) {
  const D = ctx.duel, reach = D.arms.BLADE.gripToTip, a = { x: null, tip: V(), sword: Q(), qL: Q() }, v = V(), q = Q();
  return {
    sword: q, tip: v,
    /** Steps since the last call: hand and point in m, sword in degrees, fingers in degrees. */
    step() {
      const o = D.motion.tickPose, x = o.x;
      q.copy(o.qR).multiply(o.qS);
      v.set(0, 0, -reach).applyQuaternion(q); const g = V(x[CH.Sp], x[CH.Sp + 1], x[CH.Sp + 2]).applyQuaternion(o.qR).add(V(x[CH.Rp], x[CH.Rp + 1], x[CH.Rp + 2])); v.add(g);
      const r = { hand: 0, off: 0, tip: 0, blade: 0, finger: 0, palm: 0, bad: 0 };
      for (let i = 0; i < x.length; i++) if (!Number.isFinite(x[i])) r.bad++;
      if (a.x) {
        r.hand = Math.hypot(x[CH.Rp] - a.x[CH.Rp], x[CH.Rp + 1] - a.x[CH.Rp + 1], x[CH.Rp + 2] - a.x[CH.Rp + 2]);
        r.off = Math.hypot(x[CH.Lp] - a.x[CH.Lp], x[CH.Lp + 1] - a.x[CH.Lp + 1], x[CH.Lp + 2] - a.x[CH.Lp + 2]);
        r.tip = v.distanceTo(a.tip); r.blade = logQ(Q().copy(q).multiply(a.sword.clone().invert()), V()).length() * DEG;
        r.palm = logQ(Q().copy(o.qL).multiply(a.qL.clone().invert()), V()).length() * DEG;
        for (let i = 0; i < x.length; i++) if ((i >= CH.Rf && i < CH.Rf + FN) || (i >= CH.Lf && i < CH.Lf + FN)) r.finger = Math.max(r.finger, Math.abs(x[i] - a.x[i]) * DEG);
      } else a.x = new Float64Array(x.length);
      a.x.set(x); a.tip.copy(v); a.sword.copy(q); a.qL.copy(o.qL);
      return r;
    },
    /** How far the sword is from lying closed in the fist, degrees. */
    loose: () => logQ(Q().copy(D.motion.tickPose.qS), V()).length() * DEG,
  };
}

export default [
  play('duel_flourish_cancel', '묘기마다 모든 틱에서 베기·쳐내기·순보·조준으로 끊는다: 누른 그 틱에 넘어가고, 검도 손가락도 튀지 않으며, 베기가 닿기 전에 검은 다시 손안에 있다', 60000, function* (ctx, k, out) {
    const d = ctx.duel, m = meter(ctx), rest = () => { k.free(); d.clock.reset(); d.input.flush(); d.combat.reset(); d.combat.force('idle'); d.combat.refresh(); d.motion.reset(); };
    const KEYS = [['d_attack', 'slash1'], ['d_parry', 'parry'], ['d_dash', 'dash'], ['d_aim', 'lance_aim']];
    const press = (a) => { k.tap(a); if (a === 'd_aim') k.hold(a); };
    // the pace these moves have on purpose, from rest: a cut out of a flourish may not look faster than the fastest of them
    const pace = { tip: 0, blade: 0 }, lands = d.motion.clips.get('slash1').lands, end = d.MOVES.slash1.sweep[2][0], line = [];
    for (const [a] of KEYS) { rest(); yield* wait(6); m.step(); press(a); for (let i = 0; i < 26; i++) { yield; const r = m.step(); pace.tip = Math.max(pace.tip, r.tip); pace.blade = Math.max(pace.blade, r.blade); if (a === 'd_attack') line[i] = m.sword.clone(); } }
    const top = { hand: [0], off: [0], tip: [0], blade: [0], palm: [0], finger: [0] }, late = [], seen = {};
    let cuts = 0, bad = 0, held = [0], off = [0];
    const cut = function* (name, at, [a, goal]) {
      m.step(); press(a);
      const t0 = ctx.time.tick, s0 = d.act.serial;
      for (let i = 0; i < 16; i++) {
        yield; const r = m.step(); bad += r.bad;
        for (const c in top) if (r[c] > top[c][0]) top[c] = [r[c], `${name}@${at}>${goal}+${i}`];
        if (i === 0 && (d.act.serial === s0 || d.act.id !== goal)) late.push(`${name}@${at}>${goal}(${d.act.id})`);
        if (goal === 'slash1' && d.act.t >= lands && d.act.t <= end) {
          // while the sweep crosses a body: the steel is where an undisturbed cut has it, and the fist is closing on it
          const e = logQ(Q().copy(m.sword).multiply(line[i].clone().invert()), V()).length() * DEG;
          if (e > off[0]) off = [e, `${name}@${at}`]; if (m.loose() > held[0]) held = [m.loose(), `${name}@${at}`];
        }
      }
      void t0; cuts++; seen[name] = (seen[name] || 0) + 1;
    };
    const own = [...d.motion.clips.values()].filter((c) => c.flourish && !c.link), auto = [...d.motion.clips.values()].filter((c) => c.link);
    let turn = 0;
    for (const c of own) for (let at = 1; at < Math.round(c.dur * 120); at++) {
      rest(); yield* wait(3); d.combat.force('flourish', { name: c.name });
      yield* wait(at);
      yield* cut(c.name, at, KEYS[turn++ % KEYS.length]);
    }
    for (const c of auto) for (let at = 1; at < Math.round(c.dur * 120); at++) {
      rest(); yield* wait(3); d.motion.show(c.name);
      yield* wait(at);
      yield* cut(c.name, at, KEYS[turn++ % KEYS.length]);
    }
    rest();
    const f = (a, n) => `${a[0].toFixed(n)} (${a[1] || '-'})`;
    out.push(
      ok('묘기 14가지를 모두 모든 틱에서 끊었다', own.length + auto.length >= 14 && own.concat(auto).every((c) => seen[c.name] === Math.round(c.dur * 120) - 1), `${cuts}번: ${Object.entries(seen).map(([n, x]) => `${n} ${x}`).join(', ')}`),
      ok('누른 그 틱에 넘어간다', late.length === 0, late.slice(0, 6).join(' ') || `${cuts}번 모두 0틱`),
      ok('NaN 0', bad === 0, bad),
      ok('손 ≤ 0.09 m/틱', top.hand[0] <= 0.09 && top.off[0] <= 0.09, `오른손 ${f(top.hand, 3)}, 왼손 ${f(top.off, 3)}`),
      ok('보이는 검의 회전 ≤ 45°/틱', top.blade[0] <= 45, `${f(top.blade, 1)}, 일부러 가장 빠른 동작 ${pace.blade.toFixed(1)}`),
      ok('칼끝이 일부러 가장 빠른 동작의 1.35배보다 빨리 움직이지 않는다', top.tip[0] <= pace.tip * 1.35, `${f(top.tip, 3)} m/틱, 기준 ${pace.tip.toFixed(3)}`),
      ok('왼손 회전 ≤ 45°/틱, 손가락 관절 ≤ 40°/틱', top.palm[0] <= 45 && top.finger[0] <= 40, `${f(top.palm, 1)}, ${f(top.finger, 1)}`),
      ok('베기가 몸통 폭을 지나는 동안 검은 제 길 위에 있고(≤ 9°, duel_blade_follows_sweep 와 같은 기준) 손이 그것을 쥐어 가고 있다(≤ 25°)', off[0] <= 9 && held[0] <= 25, `길에서 ${f(off, 1)}°, 손안에서 ${f(held, 1)}°`),
    );
  }),

  play('duel_flourish_auto', '저절로 이어지는 묘기: 아무것도 누르지 않을 때만 나오고, 미리 눌러 둔 베기를 한 틱도 늦추지 않으며, 키는 셋을 차례로 돌되 같은 모양을 거듭하지 않는다', 64000, function* (ctx, k, out) {
    const d = ctx.duel, act = d.act, shown = k.on(DEV.FLOURISH), beats = k.on(BEAT), autos = () => shown.filter((e) => e.auto);
    const rest = function* () { k.free(); d.clock.reset(); d.input.flush(); d.combat.reset(); d.combat.force('idle'); d.combat.refresh(); yield* wait(40); shown.length = beats.length = 0; };
    const blow = () => d.combat.incoming({ attack: 'test', source: 'melee', damage: 1, position: ctx.player.eye.clone(), direction: ctx.player.forward(V()).setY(0).normalize().negate(), attacker: null });
    const enter = {
      thrust: function* () { d.combat.force('thrust'); yield; },
      lance_fire: function* () { d.combat.force('lance_fire'); yield; },
      parry_hit: function* () { k.tap('d_parry'); yield; yield; yield; blow(); yield; },
    };
    // ---- 1. nothing pressed: each of the three grows its own small flourish, and it is over quickly
    const free = {}, order = {};
    for (const from of Object.keys(enter)) for (let i = 0; i < 6; i++) {
      yield* rest(); yield* enter[from]();
      const t0 = ctx.time.tick; let from0 = -1, to = -1, name = '';
      for (let n = 0; n < 150; n++) { yield; const p = d.motion.playing; if (p && p.link) { if (from0 < 0) { from0 = ctx.time.tick - t0; name = p.name; } to = ctx.time.tick - t0; } }
      (free[from] = free[from] || []).push({ name, events: autos().length, from: from0, dur: name ? d.motion.clips.get(name).dur : 0 }); (order[from] = order[from] || []).push(name);
      void to;
    }
    const all = Object.values(free).flat();
    out.push(
      ok('찌르기·별창·완벽한 쳐내기 뒤에 언제나 한 번 나온다', all.every((e) => e.name && e.events === 1), Object.entries(free).map(([n, l]) => `${n}: ${l.map((e) => e.name || '없음').join(' ')}`).join(' | ')),
      ok('0.25~0.45초로 짧다', all.every((e) => e.dur >= 0.25 && e.dur <= 0.45), [...new Set(all.map((e) => `${e.name} ${e.dur}`))].join(', ')),
      ok('같은 것이 거듭 나오지 않는다', Object.values(order).every((l) => l.every((n, i) => !i || n !== l[i - 1]))),
    );
    // ---- 2. nothing else brings one out
    const none = [];
    const quiet = {
      slash1: function* () { d.combat.force('slash1'); yield; }, slash2: function* () { d.combat.force('slash2'); yield; }, parry: function* () { k.tap('d_parry'); yield; }, dash: function* () { k.tap('d_dash'); yield; },
      late_parry: function* () { k.tap('d_parry'); yield* wait(17); blow(); yield; },
    };
    for (const from of Object.keys(quiet)) { yield* rest(); yield* quiet[from](); yield* wait(110); if (autos().length) none.push(from); }
    out.push(ok('베기 하나, 빈 쳐내기, 늦은 쳐내기, 순보 뒤에는 나오지 않는다', none.length === 0, none.join(' ') || '0번'));
    // ---- 3. a press at any tick: the next cut starts on the tick the rules of combat give it, flourish or not
    const late = [], over = [], COMBO = ['slash1', 'slash2', 'thrust']; let n = 0, during = 0, forgotten = 0;
    for (const from of Object.keys(enter)) for (let at = 1; at < 100; at++) {
      yield* rest(); yield* enter[from]();
      const s0 = act.serial;
      for (let i = 0; i < at; i++) yield;
      const same = act.serial === s0 && act.id === from, link = !!(d.motion.playing && d.motion.playing.link), before = autos().length;
      const next = same ? (from === 'parry_hit' ? act.def.nextPerfect : act.def.next) : 0;
      k.tap('d_attack');
      // on the clock of the action (it stands still in a hit-stop and runs slowly after a parry): a tick that finds the
      // old action free to give way must begin the cut
      const open = () => act.serial !== s0 || act.t >= next - 1e-6;
      let got = -1, idle = 0, free = open();
      for (let i = 0; i < 40 && got < 0; i++) { yield; if (act.serial !== s0 && COMBO.includes(act.id)) got = i; else { if (free) idle++; free = open(); } }
      if (got < 0 && at < 99 && same) { forgotten++; continue; }                              // pressed earlier than the buffer of the keys remembers (0.18 s)
      n++; if (link) during++;
      if (got < 0 || idle > 0) late.push(`${from}+${at}: ${idle}틱`);
      if (autos().length > before) over.push(`${from}+${at}`);
      const p = d.motion.playing; if (p && p.link) over.push(`${from}+${at} 계속 ${p.name}`);
    }
    out.push(
      ok('언제 누르든 다음 베기는 전투 규칙이 정한 틱에 시작한다', late.length === 0, late.slice(0, 8).join(' ') || `${n}번 모두 0틱, 그중 ${during}번은 묘기 도중 (${forgotten}번은 0.18초보다 일러 입력이 잊힌다)`),
      ok('잊히는 입력은 찌르기·별창의 앞부분뿐이다', forgotten <= 30, forgotten),
      ok('눌러 둔 뒤에는 묘기가 새로 나오지 않고 하던 것은 끊긴다', over.length === 0 && during > 30, over.slice(0, 8).join(' ') || `${during}번 끊음`),
    );
    // ---- 4. a held key is a request too
    const held = [];
    for (const key of ['d_attack', 'd_aim']) for (const from of ['thrust', 'lance_fire']) { yield* rest(); yield* enter[from](); k.hold(key); yield* wait(100); if (autos().length) held.push(`${from}/${key}`); }
    out.push(ok('누르고 있는 동안에도 나오지 않는다', held.length === 0, held.join(' ') || '0번'));
    // ---- 5. the key: one, two, three, and never the same figure as last time
    yield* rest(); d.motion.reset();
    const got = [], phases = {};
    for (let i = 0; i < 18; i++) {
      beats.length = 0; k.tap('d_flourish'); yield; yield; const p = d.motion.playing, c = p && d.motion.clips.get(p.name); got.push(c ? [c.family || c.name, c.name] : ['-', '-']);
      yield* wait(104); phases[p && p.name] = beats.map((b) => b.phase).join(' ');
      if (c && beats.length !== c.beats.length) phases.bad = p.name;
    }
    const fam = d.motion.FLOURISHES;
    out.push(
      ok('키는 손목·원·역수를 차례로 돈다', fam.length === 3 && got.every(([f], i) => f === fam[i % 3]), got.map(([, c]) => c).join(' ')),
      ok('같은 묘기가 돌아올 때마다 다른 모양이다', got.every(([, c], i) => i < 3 || c !== got[i - 3][1]) && new Set(got.map(([, c]) => c)).size >= 8, `${new Set(got.map(([, c]) => c)).size}가지`),
      ok('박자 사건이 빠짐없이 나온다', !phases.bad, phases.bad || Object.entries(phases).map(([a, b]) => `${a}: ${b}`).join(' | ')),
    );
  }),
];
