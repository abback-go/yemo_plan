// OWNER: duel/motion. Film strips of every movement (tools/strip.mjs --owner motion). Format: src/debug/clips.js.
import * as THREE from 'three';
import { DEV } from '../events.js';

const taps = (...at) => (t, s) => { for (const [k, a] of at) if (t === k) s.tap(a); };
/** A blow that lands on the player k ticks into the clip (needs no foe attack). */
const blow = (ctx, amount = 14, dir = [0.55, 0, 0.83]) => ctx.duel.combat.receive({
  attack: 'test', source: 'melee', amount, position: ctx.player.eye.clone(), direction: new THREE.Vector3(...dir), attacker: ctx.duel.foe.enemy,
});

export default [
  { name: 'm_idle', desc: '대기: 숨쉬기와 살아 있는 손가락', foe: false, pre: 0, ms: 4200 },
  { name: 'm_slash1', desc: '1타만: 예비, 타격, 여운, 되돌아옴', dist: 2.6, press: 'd_attack', ms: 700 },
  { name: 'm_dance', desc: '검무 3타를 가장 빠르게', dist: 2.6, ms: 1250, script: taps([61, 'd_attack'], [82, 'd_attack'], [103, 'd_attack']) },
  { name: 'm_dance_air', desc: '맞을 것이 없는 검무 3타(히트스톱 없음)', foe: false, ms: 1250, script: taps([61, 'd_attack'], [82, 'd_attack'], [103, 'd_attack']) },
  { name: 'm_dance_loop', desc: '누르고 있는 검무 두 바퀴', dist: 2.6, press: 'd_attack', holdMs: 1500, ms: 1900 },
  { name: 'm_parry', desc: '쳐내기(빈 곳)', dist: 2.6, press: 'd_parry', ms: 520 },
  { name: 'm_parry_hit', desc: '정확한 쳐내기: 받아서 흘려 던짐', dist: 2.6, ms: 900, script(t, s, ctx) { if (t === 61) s.tap('d_parry'); if (t === 67) blow(ctx); } },
  { name: 'm_dash', desc: '순보 앞으로', foe: false, press: 'd_dash', ms: 560 },
  { name: 'm_dash_pass', desc: '순보로 스쳐 지나가며 베기(적은 오른쪽)', dist: 2.6, ms: 420, script(t, s) { s.hold('forward', t >= 58 && t < 90); if (t === 61) s.tap('d_dash'); } },
  { name: 'm_dash_pass_l', desc: '순보로 스쳐 지나가며 베기(적은 왼쪽)', dist: 2.6, ms: 420, script(t, s, ctx) { if (t === 40) ctx.player.yaw -= 0.16; s.hold('forward', t >= 58 && t < 90); if (t === 61) s.tap('d_dash'); } },
  { name: 'm_dash_charge', desc: '겨눈 순보: 칼끝을 내민 채 앞에서 멈추고, 이어 찌르기', dist: 5.5, ms: 620, script(t, s) { s.hold('forward', t >= 58 && t < 90); if (t === 61) s.tap('d_dash'); if (t === 84) s.tap('d_attack'); } },
  { name: 'm_dash_left', desc: '순보 왼쪽으로', foe: false, ms: 560, script(t, s) { s.hold('left', t >= 58 && t < 90); if (t === 61) s.tap('d_dash'); } },
  { name: 'm_dash_right', desc: '순보 오른쪽으로', foe: false, ms: 560, script(t, s) { s.hold('right', t >= 58 && t < 90); if (t === 61) s.tap('d_dash'); } },
  { name: 'm_dash_back', desc: '순보 뒤로', foe: false, ms: 560, start: { playerAt: { position: new THREE.Vector3(0, 0.6, -60), yaw: 0 } }, script(t, s) { s.hold('back', t >= 58 && t < 90); if (t === 61) s.tap('d_dash'); } },
  { name: 'm_lance', desc: '별창: 조준, 충전, 발사, 쥐기 다시 잡기', dist: 12, ms: 2300, script(t, s) { s.hold('d_aim', t >= 61 && t < 232); s.hold('d_attack', t >= 95 && t < 228); } },
  { name: 'm_lance_quick', desc: '별창: 조준하자마자 발사, 다시 조준', dist: 12, ms: 1300, script(t, s) { s.hold('d_aim', t >= 61 && t < 200); if (t === 90) s.tap('d_attack'); } },
  { name: 'm_lance_cancel', desc: '별창: 조준했다가 내림', dist: 12, press: 'd_aim', holdMs: 420, ms: 900 },
  { name: 'm_tether', desc: '속박: 내밀기, 감긴 뒤 버티기, 풀림', dist: 6, ms: 1900,
    script(t, s, ctx) {
      if (t === 61) s.tap('d_tether');
      const e = (phase) => ctx.events.emit(DEV.TETHER, { phase, position: ctx.duel.foe.enemy.position.clone() });
      if (t === 84) e('latch'); if (t === 126) e('taut'); if (t === 240) e('release');
    } },
  { name: 'm_hurt', desc: '맞음', dist: 2.6, ms: 600, script(t, s, ctx) { if (t === 61) blow(ctx); } },
  { name: 'm_run', desc: '멈춘 자세에서 질주', foe: false, ms: 1500, script(t, s) { s.hold('forward', t >= 61); } },
  { name: 'm_run_dance', desc: '질주하며 검무 3타', foe: false, ms: 1500, pre: 100, script(t, s) { s.hold('forward', t > 5); taps([61, 'd_attack'], [82, 'd_attack'], [103, 'd_attack'])(t, s); } },
  { name: 'm_slide', desc: '질주 → 슬라이드', foe: false, ms: 1200, pre: 100, script(t, s) { s.hold('forward', t > 5); if (t === 61) s.tap('crouch'); } },
  { name: 'm_jump', desc: '뛰었다가 내려섬', foe: false, press: 'jump', ms: 1000 },
  { name: 'm_strafe', desc: '옆걸음 방향 바꾸기', foe: false, ms: 1100, script(t, s) { s.hold('left', t >= 61 && t < 120); s.hold('right', t >= 120); } },
  { name: 'm_look', desc: '시점을 빠르게 돌렸다 멈춤', foe: false, ms: 700, script(t, s) { if (t >= 61 && t < 85) s.look(16, 0); } },
  // the key's own flourishes, each variant by name (motion/clips/flourish.js)
  ...[['1', 'wrist', '손목 회전', 900], ['1b', 'wrist_b', '손목 회전, 거꾸로', 900], ['1c', 'wrist_c', '손목 회전, 빠르게 죄어', 850], ['2', 'circle', '검끝으로 원 그리기', 1250], ['2b', 'circle_b', '원 그리기, 거꾸로', 1200],
    ['2c', 'circle_c', '원 그리기, 두 겹', 1300], ['3', 'reverse', '역수 전환', 1000], ['3b', 'reverse_b', '역수 전환, 오른쪽으로', 950]]
    .map(([n, name, ko, ms]) => ({ name: `m_flourish${n}`, desc: `묘기 ${ko}`, foe: false, ms, script(t, s, ctx) { if (t === 61) ctx.duel.combat.force('flourish', { name }); } })),
  // the small ones that grow out of an attack, from rest, one after the other
  { name: 'm_links_all', desc: '저절로 이어지는 묘기 여섯을 하나씩: 돌리기 둘, 반원 둘, 떨치기 둘', foe: false, ms: 4400, script(t, s, ctx) { const n = (t - 61) / 88; if (n >= 0 && n < 6 && Number.isInteger(n)) ctx.duel.motion.show(['roll', 'roll_b', 'arc', 'arc_b', 'snap', 'snap_b'][n]); } },
  { name: 'm_flourish_key', desc: '묘기 키를 여섯 번: 차례대로, 두 번째는 다른 모양', foe: false, ms: 5600, script(t, s) { if (t >= 61 && (t - 61) % 108 === 0 && t < 61 + 648) s.tap('d_flourish'); } },
  { name: 'm_links', desc: '저절로 이어지는 묘기: 검무 3타 뒤, 별창 뒤, 완벽한 쳐내기 뒤', dist: 2.6, ms: 4600,
    script(t, s, ctx) { taps([61, 'd_attack'], [82, 'd_attack'], [103, 'd_attack'])(t, s); s.hold('d_aim', t >= 270 && t < 312); if (t === 306) s.tap('d_attack'); if (t === 440) s.tap('d_parry'); if (t === 446) blow(ctx); } },
  { name: 'm_cancel', desc: '끊기: 베기 도중 순보, 순보 도중 쳐내기, 쳐내기 도중 조준, 조준 중 순보', foe: false, ms: 1100,
    script(t, s) { if (t === 61) s.tap('d_attack'); if (t === 68) s.tap('d_dash'); if (t === 78) s.tap('d_parry'); s.hold('d_aim', t >= 92); } },
  { name: 'm_fall', desc: '쓰러짐: 검을 놓침', dist: 2.6, ms: 1500, script(t, s, ctx) { if (t === 61) ctx.player.damage(500, { kind: 'melee' }); } },
  { name: 'm_salute', desc: '승리: 털고 예를 갖춤', foe: false, ms: 1900, script(t, s, ctx) { if (t === 61) ctx.duel.combat.force('salute'); } },
];
