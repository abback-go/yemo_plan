// OWNER: duel/fx. One contact sheet of the first frames of every effect, from the player's eyes.
let t0 = 0;
const blow = (ctx) => {
  const P = ctx.player, e = ctx.duel.foe.enemy, d = P.position.clone().sub(e.position).setY(0).normalize();
  ctx.duel.combat.receive({ attack: 'combo', source: 'melee', amount: 14, position: P.eye.clone().addScaledVector(d, -0.6), direction: d, attacker: e });
};

export default [
  {
    name: 'duel_fx_sheet',
    items: ['duel'],
    desc: '이펙트 첫 프레임 모음: 1타 적중(3장), 찌르기 관통(3장), 정확한 쳐내기(3장), 순보(2장), 충전 별창(4장)',
    frames: 420,
    captureFrames: [34, 35, 37, 55, 57, 61, 124, 126, 131, 172, 176, 336, 337, 341, 352],
    setup(ctx) { ctx.duel.start({ ready: 0, foe: 'idle', foeAt: { position: ctx.duel.arena.clamp(ctx.player.position.clone().set(0, 0.6, -53.4)), yaw: Math.PI } }); t0 = ctx.time.tick; },
    script(tick, s, ctx) {
      const n = tick - t0; s.clear();
      for (const k of [61, 82, 103]) if (n === k) s.tap('d_attack');
      if (n === 240) s.tap('d_parry');
      if (n === 246) blow(ctx);
      if (n === 340) s.tap('d_dash');
      s.hold('back', n > 330 && n < 350);   // the dash goes straight back, so the lance that follows meets the foe
      s.hold('d_aim', n > 500 && n < 700);
      s.hold('d_attack', n > 550 && n < 671);
    },
  },
];
