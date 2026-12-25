// OWNER: duel/fx. Clips for tools/strip.mjs: every effect from the player's eyes, driven by real keys
// where the key exists and by a scripted blow where the foe would have to deliver it.
import * as THREE from 'three';
import { DEV } from '../events.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
/** The foe's blow meets the player now (what combat.receive gets from the foe). */
const blow = (ctx, source = 'melee') => {
  const P = ctx.player, e = ctx.duel.foe.enemy, d = P.position.clone().sub(e.position).setY(0).normalize();
  ctx.duel.combat.receive({ attack: 'combo', source, amount: 14, position: P.eye.clone().addScaledVector(d, -0.6), direction: d, attacker: e });
};
const keys = (list) => (t, s, ctx) => { for (const [at, k] of list) if (t === at) { if (typeof k === 'function') k(ctx); else s.tap(k); } };

export default [
  { name: 'fx_slash1', desc: '이펙트: 첫 베기 적중', dist: 2.6, press: 'd_attack', ms: 420 },
  { name: 'fx_slash2', desc: '이펙트: 되베기 적중', dist: 2.6, pressTick: 82, script: keys([[61, 'd_attack'], [82, 'd_attack']]), ms: 420 },
  { name: 'fx_thrust', desc: '이펙트: 3타 찌르기 적중(관통)', dist: 2.6, pressTick: 103, script: keys([[61, 'd_attack'], [82, 'd_attack'], [103, 'd_attack']]), ms: 700 },
  { name: 'fx_ranged', desc: '이펙트: 먼 상대에게 검기 셋(초승달 둘, 찌르기 빛살)', dist: 14, script: keys([[61, 'd_attack'], [82, 'd_attack'], [103, 'd_attack']]), ms: 800 },
  { name: 'fx_ranged_wall', desc: '이펙트: 검기가 기둥에 부딪힘', foe: false,
    setup(ctx) { ctx.player.teleport(V(-1.5, 0.6, -56), Math.PI * 0.36, 0.0); }, script: keys([[61, 'd_attack'], [82, 'd_attack'], [103, 'd_attack']]), ms: 700 },
  { name: 'fx_wall', desc: '이펙트: 기둥을 직접 벰, 찌름', foe: false,
    setup(ctx) { ctx.player.teleport(V(-6.6, 0.6, -56), Math.PI * 0.36, 0.0); }, script: keys([[61, 'd_attack'], [82, 'd_attack'], [103, 'd_attack']]), ms: 800 },
  { name: 'fx_parry', desc: '이펙트: 쳐내기(보통)', dist: 2.4, script: keys([[61, 'd_parry'], [79, (c) => blow(c)]]), ms: 500 },
  { name: 'fx_parry_perfect', desc: '이펙트: 정확한 쳐내기', dist: 2.4, script: keys([[61, 'd_parry'], [67, (c) => blow(c)]]), ms: 700 },
  { name: 'fx_floor', desc: '이펙트: 바닥을 벰, 찌름', foe: false, setup(ctx) { ctx.player.teleport(V(1.4, 0.6, -56), 0.4, -0.75); }, script: keys([[61, 'd_attack'], [82, 'd_attack'], [103, 'd_attack']]), ms: 800 },
  { name: 'fx_shard_return', desc: '이펙트: 날아온 파편을 쳐서 돌려보냄(파편 3발 묶음)', dist: 11, script: keys([[61, 'd_parry'], [67, (c) => blow(c, 'shard')], [86, (c) => blow(c, 'shard')], [105, (c) => blow(c, 'shard')]]), ms: 900 },
  { name: 'fx_dash', desc: '이펙트: 순보 앞으로', dist: 14, script(t, s) { s.hold('forward', t >= 50 && t < 90); if (t === 61) s.tap('d_dash'); }, ms: 450 },
  { name: 'fx_dash_side', desc: '이펙트: 순보 옆으로(지나온 자취)', dist: 8, script(t, s) { s.hold('right', t >= 60 && t < 90); if (t === 61) s.tap('d_dash'); }, ms: 450 },
  { name: 'fx_dash_back', desc: '이펙트: 순보 뒤로(가운데로 모여드는 선, 멈춘 자리의 먼지)', dist: 4, script(t, s) { s.hold('back', t >= 58 && t < 80); if (t === 61) s.tap('d_dash'); }, ms: 600 },
  { name: 'fx_dash_wall', desc: '이펙트: 순보가 기둥에 막힘(돌먼지, 부스러기, 어깨의 충격)', foe: false,
    setup(ctx) { ctx.player.teleport(V(4.4, 0.6, -55), -Math.PI / 2, 0); }, script(t, s) { s.hold('forward', t >= 58 && t < 80); if (t === 61) s.tap('d_dash'); }, ms: 600 },
  { name: 'fx_foe_blade', desc: '이펙트: 적의 3연격을 그대로 서서 봄(주황 호: 비스듬히, 가로로, 세로로)', foe: 'dummy', dist: 5.5, script(t, s, ctx) { if (t === 61) ctx.duel.foe.force('combo'); }, ms: 1500 },
  { name: 'fx_lance_quick', desc: '이펙트: 별창 즉발', dist: 12, pressTick: 100, script(t, s) { s.hold('d_aim', t >= 61 && t < 150); if (t === 100) s.tap('d_attack'); }, ms: 900 },
  { name: 'fx_lance_full', desc: '이펙트: 별창 충전 발사', dist: 12, pressTick: 215, script(t, s) { s.hold('d_aim', t >= 61 && t < 240); s.hold('d_attack', t >= 95 && t < 215); }, ms: 1500 },
  { name: 'fx_lance_charge', desc: '이펙트: 별창 충전', dist: 12, pressTick: 95, script(t, s) { s.hold('d_aim', t >= 61); s.hold('d_attack', t >= 95); }, ms: 1000 },
  { name: 'fx_lance_miss', desc: '이펙트: 충전한 별창이 벽에 닿음', foe: false, pressTick: 215,
    setup(ctx) { ctx.player.teleport(V(-2, 0.6, -56), Math.PI * 0.36, 0.0); }, script(t, s) { s.hold('d_aim', t >= 61 && t < 240); s.hold('d_attack', t >= 95 && t < 215); }, ms: 900 },
  { name: 'fx_strengths', desc: '이펙트: 같은 자리의 약한 베기, 강한 베기, 약점 적중을 한 줄에', dist: 3.2,
    script(t, s, ctx) {
      const at = [61, 121, 181].indexOf(t); if (at < 0) return;
      const e = ctx.duel.foe.enemy, p = e.getAimPoint(), d = p.clone().sub(ctx.player.eye).normalize(), h = ctx.physics.raycast(ctx.player.eye, d, 8, { team: 'player' });
      if (!h) return;
      ctx.events.emit(DEV.HIT, { id: 'slash1', target: e, part: h.part, position: h.point.clone(), normal: h.normal.clone(), direction: d, amount: 34, strength: [0.25, 1, 0.5][at], weak: at === 2, killed: false, ranged: false });
    }, ms: 1300 },
  { name: 'fx_flourish', desc: '이펙트: 묘기 때의 옅은 자취', foe: false, script: keys([[61, 'd_flourish'], [161, 'd_flourish']]), ms: 1500 },
];
