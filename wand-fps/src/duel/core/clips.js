// OWNER: duel/core. Strips for judging the clock (hit-stop, slow motion) and the lens on real blows.
// The number under test is the time scale printed in every cell (JSON: frames[].scale).
const foe = (ctx) => ctx.duel.foe;
const god = (ctx) => { ctx.flags.godMode = true; };

export default [
  {
    name: 'core_parry_second', desc: '시계: 3연격 2타를 정확히 쳐냄(1타는 보통). 정지 → 느린 구간 → 되돌아옴', dist: 3.4, pressTick: 154, pre: 0, ms: 620,
    script(t, s, ctx) { god(ctx); if (t === 61) foe(ctx).force('combo'); if (t === 94 || t === 154) s.tap('d_parry'); },
  },
  {
    name: 'core_parry_riposte', desc: '시계: 정확히 쳐내고 멈춘 동안 되찌르기를 누름. 느린 구간이 물러나고 찌르기의 정지로', dist: 3.4, pressTick: 154, pre: 0, ms: 620,
    script(t, s, ctx) { god(ctx); if (t === 61) foe(ctx).force('combo'); if (t === 94 || t === 154) s.tap('d_parry'); if (t === 166) s.tap('d_attack'); },
  },
  {
    name: 'core_thrust_stop', desc: '시계: 검무 3타 찌르기의 정지와 해제(느린 구간 없음)', dist: 2.6, pressTick: 103, pre: 0, ms: 320,
    script(t, s) { if (t === 61 || t === 82 || t === 103) s.tap('d_attack'); },
  },
];
