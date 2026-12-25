// OWNER: duel/motion. The promises of the hand animation: nothing ever pops, every key answers on the
// first frame, the hilt stays on screen, the sight stands on the axis, the drawn blade goes where combat looks for contact.
import * as THREE from 'three';
import { sweepAt } from '../moves.js';
import { DEV } from '../events.js';
import { logQ, V, Q, RAD } from './math.js';
import { CH, FN, WIDEN } from './clip.js';
import { outerThird } from './index.js';
import flourish from './playtest-flourish.js';
import arm, { armMeter } from './playtest-arm.js';

const ok = (name, pass, detail = '') => ({ name, pass: !!pass, detail: String(detail) });
const DEG = 180 / Math.PI;
const FAR = { ready: 1e6 };                      // the stone never acts, so only the script moves the hands
const ALONE = { ready: 1e6, foe: false };
let R = {};

/** Screen position (1280 x 720) of an anchor of the arms. */
function toPx(ctx, v) {
  const p = _p.copy(v).applyMatrix4(ctx.render.viewmodel.camera.projectionMatrix);
  return [640 + 640 * p.x, 360 - 360 * p.y, v.z];
}
const _p = new THREE.Vector3(), _r = new THREE.Vector3();
const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** Dashes at the stone: [m from his axis, degrees the view is off him (+ = he is on the right), key]. */
const PASSES = [[2.2, 0, 'forward'], [2.6, 9, 'forward'], [2.6, -9, 'forward'], [4.6, 15, 'forward'], [4.6, -15, 'forward'], [3.4, 0, 'forward'], [6, 0, 'forward'], [1.9, 40, 'right'], [1.9, -40, 'left']];
const press = { slash1: 'd_attack', slash2: 'd_attack', thrust: 'd_attack', parry: 'd_parry', dash: 'd_dash', tether: 'd_tether', flourish: 'd_flourish' };

export default [
  {
    name: 'duel_motion_continuity',
    desc: '모든 동작을 아무 순간에나 다른 동작으로 끊는다: 어떤 채널도 한 틱에 튀지 않고 NaN 도 없다',
    maxTicks: 9500, renderEvery: 0,
    setup(ctx) {
      R = {
        rng: ctx.rng('duel:motion-test'), last: null, next: 0, bad: 0, cuts: 0, pairs: new Set(), from: 'idle', holdAim: false,
        worst: { hand: [0], off: [0], blade: [0], palm: [0], finger: [0], elbow: [0], fore: [0] }, bind: -99, binds: 0, arm: armMeter(ctx),
      };
      ctx.duel.start(ALONE);
      R.t0 = ctx.time.tick;
    },
    script(tick, s, ctx) {
      const D = ctx.duel, r = R.rng, n = tick - R.t0;
      s.hold('d_aim', R.holdAim);
      s.hold('forward', (n >> 8) % 4 === 1); s.hold('left', (n >> 7) % 5 === 2);
      if (n % 331 === 330) s.tap('jump');
      if (n % 577 === 576) s.tap('crouch');
      // the strands bite, draw tight and let go whenever they like, also while something else is going on
      const b = n - R.bind, say = (phase) => ctx.events.emit(DEV.TETHER, { phase, position: ctx.player.eye.clone().add(V(0, 0, -5)) });
      if (b === 12) say('latch'); else if (b === 29) say('taut'); else if (b === 58) { say('release'); R.binds++; }
      if (n < 60 || n < R.next || n > 9000) return;
      const ids = ['slash1', 'slash2', 'thrust', 'parry', 'parry_hit', 'dash', 'lance_aim', 'lance_fire', 'tether', 'hurt', 'flourish', 'salute'];
      const id = r.pick(ids), u = r.next();
      if (id === 'tether' && b > 58) R.bind = n;
      R.next = n + 1 + Math.floor(u * u * 70);                 // mostly early interruptions, some late ones
      R.holdAim = id === 'lance_aim';
      if (R.holdAim) s.hold('d_aim', true);
      R.pairs.add(`${D.act.id}>${id}`); R.cuts++;
      if (id === 'dash') { const k = ['forward', 'back', 'left', 'right'][R.cuts & 3]; for (const j of ['forward', 'back', 'left', 'right']) s.hold(j, j === k); }
      if (id === 'flourish' || id === 'salute' || id === 'lance_fire' || id === 'hurt' || id === 'parry_hit' || id === 'lance_aim') D.combat.force(id);
      else if (id === 'slash2' || id === 'thrust' || id === 'slash1') D.combat.force(id);
      else s.tap(press[id]);
    },
    until(ctx) {
      const o = ctx.duel.motion.tickPose, x = o.x, L = R.last;
      for (let i = 0; i < x.length; i++) if (!Number.isFinite(x[i])) R.bad++;
      for (const q of [o.qR, o.qL, o.qS]) if (![q.x, q.y, q.z, q.w].every(Number.isFinite)) R.bad++;
      if (L) {
        const id = `${ctx.duel.act.id}@${ctx.duel.act.t.toFixed(3)}`;
        const dist = (a) => Math.hypot(x[a] - L.x[a], x[a + 1] - L.x[a + 1], x[a + 2] - L.x[a + 2]);
        const turn = (a, b) => logQ(new THREE.Quaternion().copy(a).multiply(b.clone().invert()), V()).length() * DEG;
        const note = (k, v) => { if (v > R.worst[k][0]) R.worst[k] = [v, id, R.lastId]; };
        note('hand', dist(CH.Rp)); note('off', dist(CH.Lp)); note('palm', turn(o.qL, L.qL));
        note('blade', Math.max(turn(o.qR, L.qR), turn(o.qR.clone().multiply(o.qS), L.seen)));          // the fist, and the sword in it
        const arm = R.arm(); if (arm) { note('elbow', arm.elbow); note('fore', arm.fore); }                // the arm behind it, as drawn
        for (let i = 0; i < x.length; i++) if ((i >= CH.Rf && i < CH.Rf + FN) || (i >= CH.Lf && i < CH.Lf + FN)) note('finger', Math.abs(x[i] - L.x[i]) * DEG);
      } else R.last = { x: new Float64Array(x.length), qR: Q(), qL: Q(), seen: Q() };
      R.last.x.set(x); R.last.qR.copy(o.qR); R.last.seen.copy(o.qR).multiply(o.qS); R.last.qL.copy(o.qL); R.lastId = ctx.duel.act.id;
      return ctx.time.tick - R.t0 >= 9200;
    },
    assert(ctx) {
      const w = R.worst, f = (a, d) => `${a[0].toFixed(d)} (${a[1]} ← ${a[2]})`;
      // What the fastest intended move needs in one tick (8.3 ms): the thrust takes the hand 0.25 m out in
      // four ticks, a cut turns the blade 120 degrees in five; a transition may not be steeper than that.
      return [
        ok('200번 넘게, 100가지 넘는 짝으로 끊었다', R.cuts > 200 && R.pairs.size > 100, `${R.cuts}회 / ${R.pairs.size}짝`),
        ok('속박이 물리고 당겨지고 풀리는 것을 8번 넘게 지났다', R.binds >= 8, R.binds),
        ok('NaN 0', R.bad === 0, R.bad),
        ok('오른손 이동 ≤ 0.09 m/틱', w.hand[0] <= 0.09, f(w.hand, 3)),
        ok('왼손 이동 ≤ 0.09 m/틱', w.off[0] <= 0.09, f(w.off, 3)),
        ok('검 회전 ≤ 45°/틱', w.blade[0] <= 45, f(w.blade, 1)),
        ok('왼손 회전 ≤ 45°/틱', w.palm[0] <= 45, f(w.palm, 1)),
        ok('손가락 관절 ≤ 40°/틱', w.finger[0] <= 40, f(w.finger, 1)),
        ok('팔꿈치 이동 ≤ 0.09 m/틱', w.elbow[0] <= 0.09, f(w.elbow, 3)),
        ok('팔뚝 방향 ≤ 30°/틱', w.fore[0] <= 30, f(w.fore, 1)),
      ];
    },
  },
  {
    name: 'duel_first_frame',
    desc: '키를 누른 다음 첫 화면에서 칼끝이 8 px 넘게 움직여 있다(누르지 않은 같은 순간과 비교)',
    maxTicks: 6000, renderEvery: 0,
    setup(ctx) {
      // each case runs twice from the same opening: without the last key and with it
      const cut = [[0, 'd_attack']], two = [[0, 'd_attack'], [21, 'd_attack']];
      R = {
        cases: [
          ['slash1', [], 'd_attack', 0], ['slash2', cut, 'd_attack', 21], ['thrust', two, 'd_attack', 42], ['parry', [], 'd_parry', 0],
          ['dash', [], 'd_dash', 0], ['lance_aim', [], 'd_aim', 0], ['tether', [], 'd_tether', 0], ['flourish', [], 'd_flourish', 0],
          ['parry(베기 중)', cut, 'd_parry', 8], ['dash(찌르기 중)', two.concat([[42, 'd_attack']]), 'd_dash', 52], ['parry(순보 중)', [[0, 'd_dash']], 'd_parry', 6],
        ],
        i: 0, pass: 0, t0: 0, out: [], tip: null, SETTLE: 90,
      };
      ctx.duel.start(ALONE); R.t0 = ctx.time.tick;
    },
    script(tick, s) {
      const c = R.cases[R.i], n = tick - R.t0 - R.SETTLE;
      if (!c) return;
      s.hold('d_aim', false);
      for (const [at, a] of c[1]) if (n === at) s.tap(a);
      if (R.pass && n === c[3]) { if (c[2] === 'd_aim') s.hold('d_aim', true); else s.tap(c[2]); }
    },
    until(ctx, t) {
      const c = R.cases[R.i];
      if (!c) return true;
      const n = ctx.time.tick - R.t0 - R.SETTLE;
      if (n < c[3]) return false;
      // the frame drawn right after the tick that saw the key
      ctx.duel.preRender(1 / 60);
      const tip = toPx(ctx, ctx.duel.arms.anchorsView.tip);
      if (!R.pass) { R.control = tip; R.pass = 1; }
      else { R.out.push([c[0], gap(tip, R.control), ctx.duel.act.id]); R.pass = 0; R.i++; }
      if (R.cases[R.i]) { ctx.duel.restart(ALONE); R.t0 = ctx.time.tick; }
      return false;
    },
    assert() {
      return [ok('11가지를 모두 쟀다', R.out.length === 11, R.out.length), ...R.out.map(([n, px, id]) => ok(`${n}: 첫 화면 이동 ≥ 8 px`, px >= 8, `${px.toFixed(1)} px (${id})`))];
    },
  },
  {
    name: 'duel_guard_on_screen',
    desc: '어떤 동작에서도 가드가 화면을 0.1초 넘게 벗어나지 않고 손은 0.25 m 안에서 움직이며, 별창 고리는 화면 중심에, 찌르기 칼끝은 0.12초 안에 조준점을 비운다',
    maxTicks: 3600, renderEvery: 0,
    setup(ctx) {
      R = { off: 0, worstOff: 0, offIn: '', reach: 0, reachIn: '', near: 0, ring: 99, ringMax: 0, kick: null, back: 0, base: null };
      ctx.duel.start(FAR); R.t0 = ctx.time.tick;
    },
    script(tick, s) {
      const n = tick - R.t0; s.clear();
      const at = (k, a) => { if (n === k) s.tap(a); };
      at(100, 'd_attack'); at(121, 'd_attack'); at(142, 'd_attack');            // the dance
      at(330, 'd_parry'); at(420, 'd_dash');
      s.hold('d_aim', n > 520 && n < 760); s.hold('d_attack', n > 560 && n < 740);
      at(900, 'd_tether'); at(1050, 'd_flourish');
      s.hold('back', n > 1150 && n < 1190); if (n === 1170) s.tap('d_dash');
      s.hold('forward', n > 1300 && n < 1700); at(1450, 'd_attack'); at(1471, 'd_attack'); at(1492, 'd_attack'); at(1600, 'crouch');
      at(1800, 'jump'); at(1900, 'd_flourish'); at(2020, 'd_flourish'); at(2140, 'd_flourish');
    },
    until(ctx) {
      const n = ctx.time.tick - R.t0, D = ctx.duel;
      if (n < 60) return false;
      const A = D.arms.anchorsView, g = toPx(ctx, A.guard), on = g[2] < 0 && g[0] > 0 && g[0] < 1280 && g[1] > 0 && g[1] < 720;
      const id = (D.motion.playing && D.motion.playing.name) || D.act.id;
      R.off = on ? 0 : R.off + 1;
      if (R.off > R.worstOff) { R.worstOff = R.off; R.offIn = `${id}@${n}`; }
      const p = D.motion.pose.R.p;
      if (!R.base) R.base = p.clone();
      const d = p.distanceTo(R.base);
      if (d > R.reach) { R.reach = d; R.reachIn = `${id}@${n}`; }
      if (id === 'thrust' && n < 330) { const t = toPx(ctx, A.tip); if (Math.hypot(t[0] - 640, t[1] - 360) < 52) R.near++; }
      if (D.act.id === 'lance_aim' && D.act.t > 0.25) { const P = D.motion.pose.R, r = toPx(ctx, _r.copy(D.arms.BLADE.scopeCenter).applyQuaternion(P.q).add(P.p)); R.ringMax = Math.max(R.ringMax, Math.hypot(r[0] - 640, r[1] - 360)); R.ring = 0; }
      return n >= 2300;
    },
    assert() {
      return [
        ok('가드가 화면 밖에 있는 시간 ≤ 0.1초', R.worstOff <= 12, `${(R.worstOff / 0.12).toFixed(0)} ms ${R.offIn}`),
        ok('손 이동 ≤ 0.25 m', R.reach <= 0.25, `${R.reach.toFixed(3)} m ${R.reachIn}`),
        ok('찌른 칼끝이 조준점 6° 안에 머무는 시간 < 0.12초', R.near < 14.4, `${(R.near / 0.12).toFixed(0)} ms`),
        ok('별창 고리 중심이 화면 중심에서 8 px 안(떨림 포함)', R.ring === 0 && R.ringMax <= 8, `${R.ringMax.toFixed(1)} px`),
      ];
    },
  },
  {
    name: 'duel_blade_follows_sweep',
    desc: '그려진 검(바깥 1/3)이 판정이 훑는 화면 경로(moves.js sweep)를 9도 안에서 따라가고, 찌르기는 다 뻗었을 때 조준점 3도 안에 있다',
    maxTicks: 1200, renderEvery: 0,
    setup(ctx) { R = { off: {}, seen: {}, thrust: 0, stabs: 0 }; ctx.duel.start(FAR); R.t0 = ctx.time.tick; },
    script(tick, s) {
      const n = tick - R.t0; s.clear();
      for (const k of [100, 121, 142, 400, 421, 442]) if (n === k) s.tap('d_attack');       // the dance from rest, twice
      s.hold('forward', n > 620 && n < 900); for (const k of [760, 781, 802]) if (n === k) s.tap('d_attack');   // and out of a sprint
    },
    until(ctx) {
      const n = ctx.time.tick - R.t0, D = ctx.duel, a = D.act, def = a.def;
      if (n < 60) return false;
      if (def.sweep || def.stab) ctx.duel.preRender(1 / 120);
      const A = D.arms.anchorsView, k = outerThird(D.arms.BLADE) / D.arms.BLADE.gripToTip;
      _r.copy(D.motion.pose.R.p).lerp(A.tip, k);
      const az = Math.atan2(_r.x * WIDEN, -_r.z) / RAD, el = Math.atan2(_r.y * WIDEN, Math.hypot(_r.x * WIDEN, _r.z)) / RAD;
      if (def.sweep && a.t >= def.sweep[0][0] && a.t <= def.sweep[2][0]) {
        const w = sweepAt(def, a.t), e = Math.hypot(az - w[0], el - w[1]);
        R.seen[a.id] = (R.seen[a.id] || 0) + 1;
        if (e > (R.off[a.id] || [0])[0]) R.off[a.id] = [e, `${(a.t * 1000).toFixed(0)} ms, 검 ${az.toFixed(0)}/${el.toFixed(0)} 판정 ${w.map((v) => v.toFixed(0)).join('/')}`];
      }
      if (def.stab && Math.abs(a.t - def.stab[1]) < 0.005) { R.thrust = Math.max(R.thrust, Math.hypot(az, el)); R.stabs++; }
      return n >= 1000;
    },
    assert() {
      return [
        ...['slash1', 'slash2'].map((id) => ok(`${id}: 판정 경로와의 차이 ≤ 9°`, (R.seen[id] || 0) >= 18 && R.off[id][0] <= 9, `${R.off[id] && R.off[id][0].toFixed(1)}° (${R.off[id] && R.off[id][1]}), ${R.seen[id]}틱`)),
        ok('thrust: 다 뻗은 검이 조준점에서 ≤ 3°', R.stabs > 0 && R.thrust <= 3, `${R.thrust.toFixed(1)}°, ${R.stabs}틱`),
      ];
    },
  },
  {
    name: 'duel_dash_blade_meets',
    desc: '순보로 스치거나 겨눠 멈출 때, 피해가 들어가는 순간(앞뒤 3틱) 그려진 검이 화면에서 적의 몸통 위에 있다',
    maxTicks: 3000, renderEvery: 0,
    setup(ctx) { R = { i: -1, n: 0, rows: [], cur: null }; ctx.duel.start(FAR); if (!R.off) R.off = ctx.events.on(DEV.HIT, (p) => { if (R.cur && p.id === 'dash') R.cur.hit = ctx.time.tick; }); },
    script(tick, s, ctx) {
      s.clear();
      const n = R.n++, k = n % 160;
      if (k === 100) {                                                      // [m from his axis, degrees off him, key, mode]
        const c = PASSES[++R.i]; if (!c) { R.cur = null; return; }
        const P = ctx.player, f = ctx.duel.foe.enemy.position, a = f.x > 0 ? 1 : -1;
        P.teleport(new THREE.Vector3(f.x - a * 0.01, 0.6, f.z + c[0]), c[1] * RAD); ctx.duel.combat.refresh();
        R.cur = { c, hit: -1, best: 99, tip: 0 }; R.rows.push(R.cur);
      }
      if (R.i < 0) return;
      const c = PASSES[R.i]; if (!c) return;
      s.hold(c[2], k >= 110 && k < 122); if (k === 112) s.tap('d_dash');
    },
    until(ctx) {
      const D = ctx.duel, c = R.cur;
      if (R.i >= PASSES.length) return true;
      if (!c || D.act.id !== 'dash') return false;
      D.preRender(1 / 120); c.mode = D.act.variant; c.clip = D.motion.playing && D.motion.playing.name;
      // how far (degrees, sideways) the outer half of the blade is from the edge of his chest
      const P = ctx.player, f = D.foe.enemy.position, dx = f.x - P.eye.x, dz = f.z - P.eye.z, d = Math.hypot(dx, dz), sin = Math.sin(P.yaw), cos = Math.cos(P.yaw);
      const foe = Math.atan2(dx * cos - dz * sin, -(dx * sin + dz * cos)) / RAD, half = Math.asin(Math.min(1, 0.45 / d)) / RAD;
      let e = 99;
      for (let k = 0.5; k <= 1; k += 0.1) { _r.copy(D.motion.pose.R.p).lerp(D.arms.anchorsView.tip, k); e = Math.min(e, Math.abs(Math.atan2(_r.x * WIDEN, -_r.z) / RAD - foe) - half); }
      c.path = c.path || []; c.path.push([ctx.time.tick, e]);
      return false;
    },
    assert() {
      const rows = R.rows.map((c) => ({ name: `${c.c[0]} m ${c.c[1]}도 ${c.c[2]}`, mode: c.mode, clip: c.clip, hit: c.hit, off: Math.min(...(c.path || []).filter(([t]) => Math.abs(t - c.hit) <= 3).map(([, e]) => e)) }));
      return [
        ...rows.map((r) => ok(`${r.name}: 검이 적의 몸 위에 있다`, r.hit > 0 && r.off <= 0, `${r.mode} ${r.clip} ${r.hit > 0 ? `${r.off.toFixed(1)}°` : '닿지 않음'}`)),
        ok('스침과 멈춤이 모두 나왔다', ['dash_pass_r', 'dash_pass_l', 'dash_charge'].every((n) => rows.some((r) => r.clip === n)), rows.map((r) => r.clip).join(' ')),
      ];
    },
  },
  ...flourish,
  ...arm,
];
