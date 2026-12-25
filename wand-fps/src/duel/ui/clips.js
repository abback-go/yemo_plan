// OWNER: duel/ui. What the HUD must not get in the way of (docs/DUEL.md, critic round 1): the hint
// against hands and sword, the mark against the point in the stone, the red against the victory, the
// title against the blade. Every clip teaches from the start again, so that the lines do come up.
import * as THREE from 'three';

const V = (x, y, z) => new THREE.Vector3(x, y, z), RAD = Math.PI / 180;
const learn = (ctx) => ctx.duel.ui.hints.forget();
/** The very first fight again: with the title card. */
const first = (o) => (ctx) => { learn(ctx); ctx.duel.stop(); ctx.duel.start(o); };
const facing = (dist) => ({ playerAt: { position: V(0, 0.6, -60), yaw: 0 }, foeAt: { position: V(0, 0.6, -60 - dist), yaw: Math.PI } });

export default [
  { name: 'ui_idle_slash', desc: '안내 한 줄이 떠 있을 때 베기: 0.1초 안에 비킨다', dist: 2, setup: learn, press: 'd_attack', pressTick: 121, pre: 100, ms: 400 },
  { name: 'ui_thrust', desc: '3타 찌르기, 2 m: 표식이 칼끝을 비운다', dist: 2, setup: learn, pressTick: 103, ms: 450, script(t, s) { if (t === 61 || t === 82 || t === 103) s.tap('d_attack'); } },
  { name: 'ui_slash_marks', desc: '첫 베기와 되베기의 표식', dist: 2, setup: learn, ms: 450, script(t, s) { if (t === 61 || t === 82) s.tap('d_attack'); } },
  { name: 'ui_dark_aim', desc: '어두운 서가 칸: 안내, 조준, 충전', foe: false, start: { playerAt: { position: V(-6.9, 0.6, -57), yaw: 83.08 * RAD, pitch: 2.86 * RAD } }, setup: learn, pressTick: 121, pre: 60, ms: 1300, script(t, s) { s.hold('d_aim', t >= 121); s.hold('d_attack', t >= 181); } },
  { name: 'ui_lance_charge', desc: '별창: 겨누자마자 충전 안내, 충전, 발사', dist: 12, setup: learn, pressTick: 121, pre: 60, ms: 1700, script(t, s) { s.hold('d_aim', t >= 121 && t < 310); s.hold('d_attack', t >= 161 && t < 280); } },
  { name: 'ui_lance_fight', desc: '움직이는 석상 앞에서 겨누기', foe: 'fight', dist: 8, setup: learn, pressTick: 121, pre: 60, ms: 1200, script(t, s) { s.hold('d_aim', t >= 121); } },
  { name: 'ui_run', desc: '달리는 동안의 안내와 상태줄', dist: 30, setup: learn, pressTick: 91, ms: 900, script(t, s) { s.hold('forward', t >= 91); } },
  { name: 'ui_card', desc: '첫 싸움의 제목: 가만히 서 있을 때', setup: first({ foe: 'idle' }), pressTick: 1, pre: 0, ms: 2700 },
  { name: 'ui_card_aim', desc: '제목이 떠 있을 때 겨누기: 제목은 비키고 충전 안내', setup: first({ foe: 'idle', ...facing(12) }), pressTick: 73, ms: 500, script(t, s) { s.hold('d_aim', t >= 73); } },
  { name: 'ui_kill', desc: '맞은 직후의 마지막 일격: 붉은 것이 바로 지워진다', dist: 2, setup: learn, pressTick: 103, pre: 220, ms: 900,
    script(t, s, ctx) {
      const d = ctx.duel;
      if (t === 80) d.combat.incoming({ attack: 'combo', source: 'melee', damage: 30, position: ctx.player.position.clone().setY(1.7), direction: V(0, 0, 1), attacker: d.foe.enemy });
      if (t === 95) d.foe.enemy.health = 5;
      if (t === 103) d.combat.force('thrust');
    } },
];
