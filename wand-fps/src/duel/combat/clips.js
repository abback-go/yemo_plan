// OWNER: duel/combat. Strips for judging the moment of contact and the travel of the body
// (tools/strip.mjs --clips <name> --fast | --vm --path). Local tick 61 = the press = 0 ms.
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
let last = null;
/** Extra tracked point: where the last blow landed. */
const contact = { setup(ctx) { last = null; ctx.events.on('duel:hit', (p) => { last = p.position.clone(); }); }, track() { return last ? { hit: last } : {}; } };
const blow = (ctx, o = {}) => { const P = ctx.player; return ctx.duel.combat.incoming({ attack: 'test', source: 'melee', damage: 10, position: P.eye.clone(), direction: P.forward(V()).setY(0).normalize().negate(), attacker: ctx.duel.foe.enemy, ...o }); };

export default [
  { name: 'combat_combo', desc: '검무 3타 연속, 3.4 m 앞의 석상: 파고들기와 접점', dist: 3.4, ms: 900, ...contact, script(t, s) { s.hold('d_attack', t >= 61 && t < 110); } },
  { name: 'combat_combo_run', desc: '7 m 에서 달려들며 누르고 있기: 검기에서 검으로', dist: 7, ms: 1500, ...contact, script(t, s) { s.hold('forward', t >= 40 && t < 160); s.hold('d_attack', t >= 61 && t < 190); } },
  { name: 'combat_charge', desc: '6 m 에서 겨눈 순보 → 찌르기 마무리', dist: 6, ms: 700, ...contact, script(t, s) { s.hold('forward', t >= 61 && t < 82); if (t === 61) s.tap('d_dash'); if (t === 70) s.tap('d_attack'); } },
  { name: 'combat_pass', desc: '2.4 m 에서 순보로 옆을 스쳐 지나가며 베기', dist: 2.4, ms: 500, ...contact, script(t, s) { s.hold('forward', t >= 61 && t < 82); if (t === 61) s.tap('d_dash'); } },
  { name: 'combat_riposte', desc: '3연격의 첫 타를 정확히 쳐내고 되찌르기', dist: 3.4, ms: 900, setup: contact.setup, track: contact.track, script(t, s, ctx) { if (t === 17) ctx.duel.foe.force('combo'); if (t === 61) s.tap('d_parry'); if (t === 88) s.tap('d_attack'); } },
  { name: 'combat_hold_string', desc: '3연격을 타마다 막아 내기(보통 쳐내기)', dist: 3.4, ms: 1300, pre: 0, script(t, s, ctx) { if (t === 29) ctx.duel.foe.force('combo'); if (t === 61 || t === 109 || t === 171) s.tap('d_parry'); } },
  { name: 'combat_volley', desc: '파편 세 발을 한 번에 걷어 내 되돌리기', dist: 7, ms: 1300, pre: 0, script(t, s, ctx) { if (t === 1) ctx.duel.foe.force('shards'); if (t === 84) s.tap('d_parry'); } },
  { name: 'combat_through', desc: '내리치는 첫 타 속으로 순보: 옆을 스치며 피하고 돌아서 베기', dist: 3.4, ms: 700, ...contact, script(t, s, ctx) { if (t === 15) ctx.duel.foe.force('combo'); s.hold('forward', t >= 61 && t < 80); if (t === 61) s.tap('d_dash'); } },
  { name: 'combat_lance_dash', desc: '순보 뒤 조준(슬로) → 충전 → 관통', dist: 14, ms: 2200, script(t, s) { if (t === 61) s.tap('d_dash'); s.hold('right', t >= 61 && t < 82); s.hold('d_aim', t >= 84 && t < 240); s.hold('d_attack', t >= 100 && t < 225); } },
  { name: 'combat_hurt', desc: '맞는 순간: 짧은 움찔임, 곧바로 반격', dist: 2.4, ms: 500, script(t, s, ctx) { if (t === 61) blow(ctx, { damage: 24 }); if (t === 72) s.tap('d_attack'); } },
];
