// OWNER: duel/bot. The acceptance of stage 1 (DUEL.md §10) as numbers. Rows another module already
// measures stay there (tools/acceptance.mjs knows which scenario answers for which row); here is what
// needs everything at once: every key in every posture, one blow through every module, whole fights.
import * as THREE from 'three';
import { rewindStreams } from '../../debug/clips.js';
import { DEV } from '../events.js';
import { play, wait, sandbag } from '../combat/playtest.js';
import { CH } from '../motion/clip.js';
import { over, inventory, film, FILM } from './fight.js';
import { SEED } from './index.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const ok = (name, pass, detail = '') => ({ name, pass: !!pass, detail: String(detail) });
const ALONE = { ready: 1e6, foe: false, playerAt: { position: V(0, 0.6, -56), yaw: 0 } };
const DEG = 180 / Math.PI;
let R = {};

/** Where the point of the sword and the left hand stand on a 1280 x 720 picture, drawn now. */
function shown(ctx) {
  ctx.duel.preRender(1 / 60);
  const A = ctx.duel.arms.anchorsView, m = ctx.render.viewmodel.camera.projectionMatrix;
  const px = (v) => { const p = v.clone().applyMatrix4(m); return [640 + 640 * p.x, 360 - 360 * p.y]; };
  return [px(A.tip), px(A.palmL)];
}
const moved = (a, b) => Math.max(...a.map((p, i) => Math.hypot(p[0] - b[i][0], p[1] - b[i][1])));

/** One fight of the bot from the title card to the end of the salute, watched. Also: does anything jump. */
class Bout {
  constructor(ctx, seed) { this.ctx = ctx; this.seed = seed; this.last = null; this.worst = { hand: [0], sword: [0], foe: [0], struck: [0] }; this.blow = -9; ctx.events.on(DEV.HIT, () => { this.blow = ctx.time.tick; }); ctx.events.on(DEV.PARRY, () => { this.blow = ctx.time.tick; }); }
  /** From rewound dice, like the clip on a fresh page: the fight of a seed does not depend on what was played before. */
  begin() { rewindStreams(); this.ctx.duel.start({ ready: 1.4 }); this.ctx.duel.bot.restart({ seed: this.seed }); this.W = this.ctx.duel.bot.fight.watch(this.ctx); this.t0 = this.ctx.time.tick; }
  step() {
    const d = this.ctx.duel, o = d.motion.tickPose, F = d.foe, L = this.last, T = this.ctx.time.tick;
    this.W.step();
    const q = new THREE.Quaternion().copy(o.qR).multiply(o.qS), p = V(o.x[CH.Rp], o.x[CH.Rp + 1], o.x[CH.Rp + 2]), at = `${d.act.id}@${d.act.t.toFixed(2)}, ${d.fightT.toFixed(1)} s`;
    const e = F.enemy && F.enemy.alive ? F.enemy : null, body = e ? ['head', 'chest', 'handL', 'handR'].map((k) => F.anchors[k].clone().sub(e.position)) : null;
    if (L) {
      const note = (k, v) => { if (v > this.worst[k][0]) this.worst[k] = [v, at]; };
      note('hand', p.distanceTo(L.p)); note('sword', q.angleTo(L.q) * DEG);
      if (body && L.body) note(T - this.blow <= 4 ? 'struck' : 'foe', Math.max(body[0].distanceTo(L.body[0]), body[1].distanceTo(L.body[1])));
    }
    this.last = { p, q, body };
    return over(d) || this.ctx.time.tick - this.t0 > 150 * 120;
  }
  end() { const r = this.W.report(); this.ctx.duel.bot.stop(); return { seed: this.seed, ticks: this.ctx.time.tick - this.t0, ...r, worst: this.worst }; }
}
const line = (r) => `#${r.seed} ${r.won ? '승' : '패'} ${r.seconds}s 공백 ${r.quiet}s 정확 ${r.parry.perfect} 파편 ${r.returned} 속박 ${r.wraps} 체력 ${r.low} 간격 ${r.near}m`;

const SEEDS = [SEED, 1, 2, 3, 4, 5, 6, 7, 8];

export default [
  play('duel_accept_first_frame', '완료 기준: 서서·달리며·공중에서·미끄러지며 누른 모든 키에 다음 화면에서 검이나 손이 8 px 넘게 움직인다', 24000, ALONE, function* (ctx, k, out) {
    const d = ctx.duel, KEYS = [['공격', 'd_attack'], ['쳐내기', 'd_parry'], ['순보', 'd_dash'], ['조준', 'd_aim'], ['속박', 'd_tether'], ['묘기', 'd_flourish'], ['별창 발사', null]];
    const POSTURE = { 서서: function* () { yield* wait(12); }, 달리며: function* () { k.hold('forward'); yield* wait(72); }, 공중: function* () { k.tap('jump'); yield* wait(16); }, 미끄러지며: function* () { k.hold('forward'); yield* wait(66); k.tap('crouch'); yield* wait(14); } };
    const rows = [], states = {};
    for (const [where, get] of Object.entries(POSTURE)) for (const [name, key] of KEYS) {
      const seen = [];
      for (const press of [false, true]) {
        k.free(); d.restart(ALONE); yield* wait(90);
        if (!key) { k.hold('d_aim'); yield* wait(40); }
        yield* get();
        if (!key) { k.hold('d_attack'); yield* wait(6); if (press) k.hold('d_attack', false); }
        else if (press) { if (key === 'd_aim') k.hold(key); else k.tap(key); }
        states[where] = ctx.player.state;
        yield;                                                  // the tick that reads the key; the picture drawn right after it
        seen.push(shown(ctx)); if (press) rows.push([where, name, moved(seen[0], seen[1]), d.act.id]);
      }
    }
    k.free();
    const low = rows.reduce((a, b) => (b[2] < a[2] ? b : a));
    out.push(ok('네 자세가 모두 나왔다', states['공중'] === 'air' && states['미끄러지며'] === 'slide', JSON.stringify(states)));
    for (const [n] of KEYS) { const l = rows.filter((r) => r[1] === n); out.push(ok(`${n}: 첫 화면 이동 ≥ 8 px`, l.length === 4 && l.every((r) => r[2] >= 8), l.map((r) => `${r[0]} ${r[2].toFixed(0)}`).join(', ') + ` px (${l[0][3]})`)); }
    out.push(ok('가장 작은 반응', low[2] >= 8, `${low[2].toFixed(1)} px (${low[0]} ${low[1]})`));
  }),

  play('duel_accept_sync', '완료 기준: 적중 틱에 움찔임·파편·불꽃·섬광·소리·카메라 반동이 모두 시작한다(타격 여덟 가지와 쳐내기 두 가지)', 6000, sandbag(), function* (ctx, k, out) {
    const d = ctx.duel, tape = ctx.audio.director.startTape(), hits = k.on(DEV.HIT), blows = k.on(DEV.PARRY), says = k.on(DEV.FOE), st = d.motion.camera.state, F = d.fx;
    const HEARD = /^duel_(hit|quick_hit|lance_hit|parry|deflect|light_break)/, rows = [], bad = [];
    const cam = () => Object.fromEntries(Object.entries(st).map(([c, s]) => [c, s.v]));
    let before = null, head = V(), drift = 0;
    /** `act` (press or blow), then until the n-th new event of the list (or `most` ticks): what every module did in its very tick. */
    const land = function* (list, n, name, act = null, most = 90) {
      const from = list.length;
      for (let i = 0; i < most && list.length < from + n; i++) {
        before = cam(); head.copy(d.foe.anchors.head); const count = list.length;
        if (act) { act(); act = null; }
        yield;
        const now = d.foe.anchors.head.distanceTo(head);
        if (list.length === count) { drift = now; continue; }
        const e = list[list.length - 1], t = e.tick, after = cam(), kick = Object.keys(after).reduce((a, c) => a + Math.abs(after[c] - before[c]), 0), fx = list === hits ? F.last.hit : F.last.parry;
        const sound = tape.events.filter((x) => x.tick === t && HEARD.test(x.name)).map((x) => x.name.slice(5));
        const r = { name, id: e.id || (e.perfect ? 'perfect' : 'normal'), fx: fx && fx.tick === t, sound, kick, rock: now - drift };
        if (list === hits) Object.assign(r, { sparks: fx.sparks, stones: fx.stones, flash: fx.flash, light: fx.light, flinch: says.some((x) => x.tick === t && (x.phase === 'flinch' || x.phase === 'reel' || x.phase === 'stagger')) || now > drift + 0.004 });
        rows.push(r);
        const lack = [!r.fx && '섬광', list === hits && !(r.sparks > 0) && '불꽃', list === hits && !(r.stones > 0) && '파편', !sound.length && '소리', !(kick > 0.02) && '카메라', list === hits && !r.flinch && '움찔임'].filter(Boolean);
        if (lack.length) bad.push(`${r.name}: ${lack.join('·')} 없음`);
      }
      if (list.length < from + n) bad.push(`${name}: 닿지 않음`);
    };
    const near = function* (dist) { k.rest(); k.face(dist); yield* wait(40); k.rest(); yield* wait(3); };
    yield* near(2.4);
    for (const name of ['베기', '되베기', '찌르기']) { k.tap('d_attack'); yield* land(hits, 1, name); yield* wait(name === '찌르기' ? 40 : 11); }
    yield* near(9); k.tap('d_attack'); yield* land(hits, 1, '검기');
    yield* near(2.6); k.tap('d_dash'); k.hold('forward'); yield* land(hits, 1, '순보 스침'); k.free(); yield* wait(60);
    yield* near(9); k.hold('d_aim'); yield* wait(40); k.tap('d_attack'); yield* land(hits, 1, '빠른 별창'); k.free(); yield* wait(60);
    yield* near(9); k.hold('d_aim'); yield* wait(40); k.hold('d_attack'); yield* wait(125); k.hold('d_attack', false); yield* land(hits, 1, '충전 별창'); k.free(); yield* wait(90);
    yield* near(2.4); k.tap('d_parry'); yield* wait(5); yield* land(blows, 1, '정확한 쳐내기', () => k.blow(), 4); yield* wait(90);
    yield* near(2.4); k.tap('d_parry'); yield* wait(18); yield* land(blows, 1, '보통 쳐내기', () => k.blow(), 4); yield* wait(60);
    ctx.audio.director.stopTape();
    out.push(ok('타격 일곱과 쳐내기 둘을 모두 쟀다', rows.length === 9, rows.map((r) => r.id).join(' ')));
    out.push(ok('모두 적중 틱에 시작한다(어긋남 0틱)', bad.length === 0, bad.join(' | ') || rows.map((r) => `${r.name}: ${r.sparks ? `불꽃 ${r.sparks} 파편 ${r.stones} 빛 ${r.light.toFixed(1)} 머리 ${(r.rock * 100).toFixed(1)}cm ` : ''}소리 ${r.sound.join('+')} 카메라 ${r.kick.toFixed(1)}`).join(' | ')));
  }),

  {
    name: 'duel_accept_fight', desc: `완료 기준: 시연 봇이 씨앗 ${SEEDS.length}개에서 모두 60~90초 안에 이기고, 압박이 3초 넘게 비지 않고, 겹치거나 튀는 것이 없다`, maxTicks: 160000,
    setup(ctx) { R = { i: 0, out: [], bout: null, again: null }; R.bout = new Bout(ctx, SEEDS[0]); R.bout.begin(); },
    script(tick, s, ctx) { ctx.duel.bot.drive(s); },
    until(ctx, t) {
      if (R.bout.over || !R.bout.step()) { if (!R.bout.over) return false; } else R.bout.over = true;
      if (t % 2 === 0) return false;                       // a bout opens on the tick after a picture, like the first one: the hand is read once per picture
      R.out.push(R.bout.end()); R.i++;
      // the last one repeats the first: the same seed must be the same fight, whatever was played in between
      const seed = SEEDS[R.i] ?? (R.i === SEEDS.length ? SEED : null);
      if (seed === null) return true;
      R.bout = new Bout(ctx, seed); R.bout.begin();
      return false;
    },
    assert() {
      const again = R.out.length > SEEDS.length ? R.out.pop() : null, l = R.out, a = l[0], secs = l.map((r) => r.seconds), W = (k) => l.reduce((x, r) => (r.worst[k][0] > x[0] ? [...r.worst[k], r.seed] : x), [0]);
      const all = (f) => l.length === SEEDS.length && l.every(f), hand = W('hand'), sword = W('sword'), foe = W('foe'), struck = W('struck');
      const saw = inventory(a);
      return [
        ok(`씨앗 ${SEEDS.length}개 모두 승리`, all((r) => r.won), l.map(line).join(' | ')),
        ok('전투 길이 60~90 s', all((r) => r.seconds >= 60 && r.seconds <= 90), `${Math.min(...secs)}~${Math.max(...secs)} s: ${secs.join(' ')}`),
        ok('압박 공백 ≤ 3 s', all((r) => r.quiet <= 3), `최대 ${Math.max(...l.map((r) => r.quiet))} s: ${l.map((r) => r.quiet).join(' ')}`),
        ok('두 몸이 겹치지 않는다(축 사이 ≥ 1.25 m)', all((r) => r.near >= 1.25), `최소 ${Math.min(...l.map((r) => r.near))} m`),
        ok('시연 씨앗의 싸움에 1단계의 모든 것이 나온다', Object.values(saw).every((n) => n > 0), JSON.stringify(saw)),
        ok('이기고 나서 예를 갖춘다', all((r) => r.salute)),
        ok('전투 내내 손 ≤ 0.09 m/틱, 검 ≤ 45°/틱', hand[0] <= 0.09 && sword[0] <= 45, `손 ${hand[0].toFixed(3)} (${hand[1]}, #${hand[2]}), 검 ${sword[0].toFixed(1)}° (${sword[1]}, #${sword[2]})`),
        ok('석상의 머리와 가슴이 튀지 않는다(몸에 대해 ≤ 0.3 m/틱, 맞은 직후 네 틱은 ≤ 0.4)', foe[0] <= 0.3 && struck[0] <= 0.4, `${foe[0].toFixed(3)} (${foe[1]}, #${foe[2]}), 맞을 때 ${struck[0].toFixed(3)} (${struck[1]}, #${struck[2]})`),
        ok('같은 씨앗은 같은 싸움', again && again.ticks === a.ticks && again.seconds === a.seconds && JSON.stringify(again.dmg) === JSON.stringify(a.dmg), again ? `${a.ticks}/${again.ticks}틱` : '다시 하지 못함'),
      ];
    },
  },

  {
    name: 'duel_accept_film', desc: '시연 영상의 전투가 보기에 편하다: 시점이 되튀지 않고, 별창은 조준해서 맞히고, 광선을 한 번 온전히 피해 되갚고, 손이 놀지 않고, 깨끗한 막타로 끝난다', maxTicks: 18600,
    setup(ctx) { R = { bout: new Bout(ctx, SEED) }; R.bout.begin(); },
    script(tick, s, ctx) { ctx.duel.bot.drive(s); },
    until() { return R.bout.step(); },
    assert() {
      const r = R.bout.end(), c = r.film, e = c.end || {}, F = FILM, whole = c.beams.filter((b) => b.burn >= F.beam && b.dash && b.answer);
      return [
        ok(`0.5초 안에 좌우로 10° 넘게 되튀는 시점 ≤ ${F.swings}번`, c.swings.length <= F.swings, `${c.swings.length}번 ${c.swings.join(' ')}`),
        ok(`시점 회전 p95 ≤ ${F.yaw95}°/s`, c.yaw95 > 5 && c.yaw95 <= F.yaw95, `${c.yaw95}°/s (최대 ${c.yawMax})`),
        ok(`석상의 가슴이 화면 가운데에서 20° 넘게 벗어난 시간 ≤ ${F.astray * 100} %, 화면 밖 ≤ ${F.gone} s`, c.astray <= F.astray && c.gone <= F.gone, `${(c.astray * 100).toFixed(1)} %, ${c.gone} s`),
        ok(`별창은 모두 맞고, 나가는 순간 가슴에서 ≤ ${F.aim}°`, c.shots.length > 0 && c.shots.every((s) => s.hit && s.off <= F.aim), c.shots.map((s) => `${s.t}s 충전 ${s.charge} ${s.off}° ${s.hit ? '적중' : '빗나감'}`).join(' | ')),
        ok(`광선: ${F.beam}초 넘게 내뿜는 동안 순보로 피하고 바로 반격한다`, whole.length > 0, c.beams.map((b) => `${b.at}s ${b.burn}초${b.dash ? ' 순보' : ''}${b.answer ? ' 반격' : ''}`).join(' | ')),
        ok(`행동이 없는 구간 ≤ ${F.idle} s`, c.idle <= F.idle, `가장 긴 ${c.idle} s, 모두 ${(c.still * 100).toFixed(1)} %`),
        ok(`무릎을 꿇으면 ≤ ${F.kneel} s 안에 때린다`, c.knees > 0 && c.kneel <= F.kneel, `${c.knees}번, 가장 늦게 ${c.kneel} s`),
        ok('막타는 끝까지 충전한 별창이나 쳐내고 되찌르기, 그 앞 1.5초 동안 맞지 않았다', /^(riposte|spear)$/.test(e.with) && e.clean >= F.clean, `${e.with}, 마지막 피격 ${e.clean} s 전`),
        ok(`막타에 가슴이 가운데에서 ≤ ${F.killAim}°, 부서질 때까지 ≤ ${F.killHold}°, 시점이 되돌지 않는다`, e.off <= F.killAim && e.most <= F.killHold && e.swings === 0, `${e.off}°, 최대 ${e.most}°, 되돌림 ${e.swings}번, ${e.seconds} s`),
        ok('이 기준이 씨앗을 고를 때의 기준과 같다', film(r).why.length === 0, film(r).why.join(', ')),
      ];
    },
  },

  {
    name: 'duel_accept_budget', desc: '완료 기준: 시연 봇의 전투 전체를 그리면서 draw call·삼각형·프로그램 상한과 부트 뒤 새 프로그램 0', maxTicks: 18600, renderEvery: 41,
    setup(ctx) {
      const lights = () => { let n = 0; ctx.render.scene.traverseVisible((o) => { if (o.isLight) n++; }); return n; };
      ctx.render.setQuality({ scale: 0.3 });                // counts do not depend on the resolution, the time of this test does
      const i = ctx.render.renderer.info;
      R = { bout: new Bout(ctx, SEED), progs: i.programs.length, most: i.programs.length, calls: [0], tris: [0], frames: 0, lights, l0: null, l1: 0, drawn: -1 };
      R.bout.begin(); R.l0 = lights();
    },
    script(tick, s, ctx) { ctx.duel.bot.drive(s); },
    until(ctx) {
      const i = ctx.render.renderer.info, at = `${ctx.duel.act.id}, ${ctx.duel.fightT.toFixed(1)} s`;
      if (i.render.frame !== R.drawn) { R.drawn = i.render.frame; R.frames++; }
      if (i.render.calls > R.calls[0]) R.calls = [i.render.calls, at];
      if (i.render.triangles > R.tris[0]) R.tris = [i.render.triangles, at];
      R.most = Math.max(R.most, i.programs.length); if (R.frames % 20 === 0) R.l1 = Math.max(R.l1, R.lights());
      return R.bout.step();
    },
    assert(ctx) {
      const r = R.bout.end(), l = R.lights();
      ctx.render.setQuality({ scale: 1 });
      return [
        ok('싸움 전체를 그렸다', r.won && R.frames > 100, `${R.frames}장, ${r.seconds} s`),
        ok('draw call ≤ 450', R.calls[0] > 40 && R.calls[0] <= 450, `${R.calls[0]} (${R.calls[1]})`),
        ok('삼각형 ≤ 2.5M', R.tris[0] <= 2.5e6, `${(R.tris[0] / 1e6).toFixed(2)}M (${R.tris[1]})`),
        ok('프로그램 ≤ 90', R.most <= 90, R.most),
        ok('부트 뒤 새 프로그램 0', R.most === R.progs, `${R.progs} → ${R.most}`),
        ok('조명 수 불변', l === R.l0 && R.l1 <= R.l0, `${R.l0} → ${l}`),
      ];
    },
  },
];
