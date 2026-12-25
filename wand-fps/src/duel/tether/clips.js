// OWNER: duel/tether. Clips for tools/strip.mjs: E pressed on tick 61 (0 ms).
import * as THREE from 'three';

const E = 61;
const foe = (ctx) => ctx.duel.foe;
const track = (ctx) => { const T = ctx.duel.tether; return { 'tether.blue': T.sides[0].tip, 'tether.gold': T.sides[1].tip }; };
/** The brain is awake but its hands are tied: legs only. want: distance he keeps, dir: way round. */
const legs = (ctx, want, dir = 1) => { const b = foe(ctx).brain.state; b.rest = 99; b.since = 0; b.want = want; b.dir = dir; b.dirT = 9; };
/** The eye stays on him. */
const watch = (ctx) => { const e = foe(ctx).enemy, p = ctx.player; if (e) p.yaw = Math.atan2(p.position.x - e.position.x, p.position.z - e.position.z); };
const clip = (name, desc, o) => ({ name: 'tether_' + name, desc: '속박: ' + desc, foe: 'idle', ms: 1000, pre: 50, track, press: 'd_tether', ...o });

export default [
  clip('still', '가만히 선 석상, 6 m', { dist: 6 }),
  clip('near', '코앞의 석상, 2.6 m', { dist: 2.6 }),
  clip('far', '먼 석상, 15 m', { dist: 15 }),
  clip('circle', '옆으로 도는 석상, 5 m', { dist: 5, foe: 'fight', script(t, s, ctx) { legs(ctx, 5); if (t === E) s.tap('d_tether'); }, press: undefined }),
  clip('run', '달려드는 석상, 16 m', { dist: 16, foe: 'fight', ms: 1500, script(t, s, ctx) { legs(ctx, 3); if (t === E) s.tap('d_tether'); }, press: undefined }),
  clip('track', '옆으로 도는 석상을 눈으로 따라가며, 5 m', { dist: 5, foe: 'fight', ms: 1300, press: undefined, script(t, s, ctx) { legs(ctx, 5); watch(ctx); if (t === E) s.tap('d_tether'); } }),
  clip('run9', '달려드는 석상, 9 m', { dist: 9, foe: 'fight', ms: 1300, press: undefined, script(t, s, ctx) { legs(ctx, 3); watch(ctx); if (t === E) s.tap('d_tether'); } }),
  clip('combo', '감기는 동안 시작한 3연격, 5 m', { dist: 5, foe: 'fight', ms: 1500, press: undefined, script(t, s, ctx) { ctx.flags.godMode = true; watch(ctx); if (t < E + 20) legs(ctx, 3.6); if (t === E) s.tap('d_tether'); if (t === E + 24) foe(ctx).force('combo'); } }),
  clip('slash', '감긴 채 3연격', { dist: 3.8, ms: 2300, press: undefined, script(t, s, ctx) { ctx.flags.godMode = true; if (t === E) s.tap('d_tether'); if (t === E + 50) foe(ctx).force('combo'); } }),
  clip('charge', '감긴 채 돌진 베기', { dist: 11, ms: 2000, press: undefined, script(t, s, ctx) { ctx.flags.godMode = true; if (t === E) s.tap('d_tether'); if (t === E + 50) foe(ctx).force('dash'); } }),
  clip('strafe', '플레이어가 옆으로 달리며 버티기', { dist: 5, foe: 'fight', ms: 1700, press: undefined, script(t, s, ctx) { legs(ctx, 5, -1); s.hold('right', t > 30); if (t > 30) s.look(-5, 0); if (t === E) s.tap('d_tether'); } }),
  clip('slow', '느린 시간(0.15배) 속의 감김, 석상은 3연격', { dist: 5, ms: 2600, press: undefined, script(t, s, ctx) { ctx.flags.godMode = true; if (t === E) { s.tap('d_tether'); foe(ctx).force('combo'); } if (t === E + 9) ctx.duel.clock.slow(0.15, 1.6, 'clip'); } }),
  clip('miss', '허공에 던짐', { foe: false, ms: 700 }),
  clip('release', '한 번 더 눌러 놓기', { dist: 5, ms: 1500, pre: 0, press: undefined, script(t, s) { if (t === E || t === E + 110) s.tap('d_tether'); } }),
  clip('cancel', '순보로 끊기', { dist: 5, ms: 1300, press: undefined, script(t, s) { if (t === E) s.tap('d_tether'); s.hold('right', t > E + 85); if (t === E + 90) s.tap('d_dash'); } }),
  clip('death', '감긴 채 쓰러짐', { dist: 4, ms: 1500, press: undefined, script(t, s, ctx) {
    if (t === E) s.tap('d_tether');
    if (t === E + 80) { const e = foe(ctx).enemy, d = new THREE.Vector3().subVectors(e.position, ctx.player.position).setY(0).normalize(); ctx.spells.dealDamage(e, 9999, { part: 'body', kind: 'slash1', position: e.getAimPoint(new THREE.Vector3()), direction: d, normal: d.clone().negate(), attacker: ctx.player, multiplied: true, strength: 0.6 }); }
  } }),
];
