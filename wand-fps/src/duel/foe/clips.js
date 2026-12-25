// OWNER: duel/foe. Clips for tools/strip.mjs: every attack, reaction and gait of the sentinel, forced
// at the press tick (100 ms = frame 6). The player stands still unless a clip says otherwise.
import * as THREE from 'three';
import { FOE } from './tuning.js';

const PRESS = 61;
const foe = (ctx) => ctx.duel.foe;
const track = (ctx) => { const a = foe(ctx).anchors; return { 'foe.tip': a.tip, 'foe.handL': a.handL, 'foe.head': a.head }; };
const attack = (id, dist, ms, desc, extra = {}) => ({ name: 'foe_' + id, desc, dist, foe: 'idle', ms, pre: 50, track, script(t, s, ctx) { if (t === PRESS) foe(ctx).force(id); }, ...extra });
/** A blow from the player: dir given in the foe's own frame [right, back], at height h, side offset x. */
function strikeAt(ctx, { dir, h, x = 0, z = -0.35, part = 'body', kind = 'slash1', strength = 0.6, poise = 0, amount = 60 }) {
  const e = foe(ctx).enemy, c = Math.cos(e.yaw), s = Math.sin(e.yaw), w = (a, b) => new THREE.Vector3(a * c + b * s, 0, -a * s + b * c);
  const position = e.position.clone().add(w(x, z)); position.y += h;
  const direction = w(dir[0], dir[1]).normalize();
  const hit = ctx.physics.sphereCast(position.clone().addScaledVector(direction, -1.6), direction, 0.03, 3, { team: 'player', statics: false });
  if (hit) position.copy(hit.point);
  ctx.spells.dealDamage(e, amount, { part: hit ? hit.part : part, kind, position, direction, normal: direction.clone().negate(), attacker: ctx.player, multiplied: true, poise, strength });
}
/** A blow met with the rapier: combo from 3.4 m or dash from 10 m, forced on tick 61; `taps` = the presses, the last one is 0 ms. The next blows go past an invulnerable player. */
const met = (name, desc, id, taps, ms = 900) => ({ name: 'foe_parry' + name, desc: '쳐냄: ' + desc, dist: id === 'dash' ? 10 : 3.4, foe: 'idle', pressTick: taps[taps.length - 1], pre: 200, ms, track, script(t, s, ctx) { ctx.flags.godMode = true; if (t === PRESS) foe(ctx).force(id); if (taps.includes(t)) s.tap('d_parry'); } });
const stroll = (name, desc, dist, set, ms = 1600) => ({ name, desc, dist, foe: 'fight', ms, pre: 50, track, script(t, s, ctx) { const b = foe(ctx).brain; b.state.rest = 99; b.state.since = 0; set(ctx, b.state, t, s); } });

export default [
  attack('combo', 3.6, 2500, '3연격: 예고 0.42, 타격 0 / 0.40 / 0.92'),
  attack('dash', 10, 1900, '돌진 베기: 예고 0.55, 0.45초 안에 도달'),
  attack('shards', 12, 1700, '파편 투척: 예고 0.60, 0.16초 간격 3발'),
  attack('beam', 13, 3300, '광선: 예고 0.90, 1.5초 지속', { script(t, s, ctx) { if (t === PRESS) foe(ctx).force('beam'); s.hold('right', t > PRESS + 100 && t < PRESS + 230); } }),
  { name: 'foe_idle', desc: '경계 자세: 숨, 무게 이동', dist: 3, foe: 'idle', ms: 1200, pre: 50, track, script() {} },
  stroll('foe_circle', '옆으로 도는 걸음', 5, (ctx, b) => { b.want = 5; b.dir = 1; b.dirT = 9; }),
  stroll('foe_run', '멀리서 달려오는 걸음 5.5 m/s', 18, () => {}),
  stroll('foe_back', '붙으면 물러나는 걸음', 1.6, (ctx, b) => { b.dir = 1; b.dirT = 9; }),
  {
    name: 'foe_flinch', desc: '네 방향 움찔임(정면 가슴, 오른쪽 팔, 왼쪽 머리, 뒤 허리), 0.45초 간격', dist: 3, foe: 'idle', ms: 1900, pre: 50, track,
    script(t, s, ctx) {
      const n = t - PRESS;
      if (n === 0) strikeAt(ctx, { dir: [0, 1], h: 1.75, x: 0.15 });
      if (n === 54) strikeAt(ctx, { dir: [-1, 0.2], h: 1.55, x: 0.6 });
      if (n === 108) strikeAt(ctx, { dir: [1, 0.3], h: 2.2, x: 0, part: 'head' });
      if (n === 162) strikeAt(ctx, { dir: [0.2, -1], h: 1.2, x: -0.1, z: 0.3 });
    },
  },
  { name: 'foe_reel', desc: '찌르기에 밀려남: 두 걸음 물러섬', dist: 2.4, foe: 'fight', ms: 900, pre: 50, track, script(t, s, ctx) { const b = foe(ctx).brain; b.state.rest = 99; b.state.since = 0; b.state.want = 2.6; if (t === PRESS) strikeAt(ctx, { dir: [0, 1], h: 1.6, x: 0.05, kind: 'thrust', strength: 0.8 }); } },
  {
    name: 'foe_ward', desc: '돌 검으로 막기: 왼쪽 베기, 오른쪽 베기, 찌르기를 차례로 받아 낸다', dist: 2.5, foe: 'fight', ms: 1200, pre: 50, track,
    script(t, s, ctx) { const b = foe(ctx).brain; b.state.rest = 99; b.state.quiet = 0; b.state.want = 2.6; const n = t - PRESS; if ([0, 22, 44].includes(n)) s.tap('d_attack'); },
  },
  {
    name: 'foe_ward_answer', desc: '막은 뒤의 응수: 쉬는 시간이 끝나면 막은 자세에서 바로 친다', dist: 2.5, foe: 'fight', ms: 2300, pre: 50, track,
    script(t, s, ctx) { const b = foe(ctx).brain; ctx.flags.godMode = true; if (t < PRESS) { b.state.rest = 0.75; b.state.quiet = 0; } b.state.next = 'combo'; const n = t - PRESS; if ([0, 22, 44, 95, 117, 139].includes(n)) s.tap('d_attack'); },
  },
  {
    name: 'foe_bound', desc: '두 줄기에 묶임: 팔이 끌려가고 몸을 뒤로 버티다가 뜯어내며 되친다', dist: 6, foe: 'fight', ms: 2600, pre: 50, track,
    script(t, s, ctx) { const b = foe(ctx).brain; ctx.flags.godMode = true; if (t < PRESS + 20) { b.state.rest = 99; b.state.quiet = 0; } if (t === PRESS) s.tap('d_tether'); s.hold('back', t > PRESS + 60 && t < PRESS + 170); },
  },
  { name: 'foe_stagger', desc: '체간 붕괴 1.4초', dist: 2.6, foe: 'idle', ms: 1700, pre: 50, track, script(t, s, ctx) { if (t === PRESS) strikeAt(ctx, { dir: [0.3, 1], h: 1.8, x: 0.1, kind: 'slash2', strength: 0.8, poise: FOE.poise * 1.05 }); } },
  { name: 'foe_death', desc: '마지막 일격: 무너지며 산산조각', dist: 3, foe: 'idle', ms: 2200, pre: 50, track, script(t, s, ctx) { if (t === PRESS) strikeAt(ctx, { dir: [0.5, 1], h: 1.75, x: 0.2, kind: 'slash2', strength: 0.6, amount: 9999 }); } },
  ...[0, 1, 2].map((i) => ({
    name: 'foe_recoil' + (i + 1), desc: `정확한 쳐내기: ${i + 1}타가 튕겨 나감`, dist: 3.2, foe: 'idle', ms: [1500, 1900, 2400][i], pre: 0, track,
    script(t, s, ctx) {
      const F = foe(ctx), at = PRESS + Math.round([0.42, 0.82, 1.34][i] * 120);
      ctx.flags.godMode = true;
      if (t === PRESS) F.force('combo');
      if (t === at + 1) F.parried({ attack: 'combo', perfect: true, poise: 40, position: F.anchors.tip.clone(), direction: ctx.player.forward(new THREE.Vector3()) });
    },
  })),
  met('1', '1타, 보통', 'combo', [94], 1700), met('2', '2타, 보통', 'combo', [94, 142], 1300), met('3', '3타, 보통', 'combo', [94, 142, 204], 1200), met('_dash', '돌진 베기, 보통', 'dash', [162], 1200),
  met('1_perfect', '1타, 정확', 'combo', [106], 1300), met('2_perfect', '2타, 정확', 'combo', [94, 154], 1300), met('3_perfect', '3타, 정확', 'combo', [94, 142, 216], 1300), met('_dash_perfect', '돌진 베기, 정확', 'dash', [174], 1300),
  { name: 'foe_fight', desc: '두뇌가 고른 결투 6초(플레이어는 옆걸음)', dist: 9, foe: 'fight', ms: 6000, pre: 0, track, script(t, s, ctx) { ctx.flags.godMode = true; s.hold('right', t % 300 < 130); s.hold('left', t % 300 >= 150 && t % 300 < 280); } },
];
