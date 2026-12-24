// OWNER: duel/core. Overview shots of the skeleton: the opening, and a contact sheet of every
// action from the player's eyes (scripted keys, engine clock).
let t0 = 0;
const at = (tick) => tick - t0;

export default [
  {
    name: 'duel_opening',
    items: ['duel'],
    desc: '결투 시작: 정리된 대도서관 회랑, 레이피어와 두 손, 맞은편의 석상',
    frames: 40,
    captureFrames: [39],
    setup(ctx) { ctx.duel.start({ ready: 0 }); t0 = ctx.time.tick; },
    script(tick, s) { s.clear(); },
  },
  {
    name: 'duel_moves_sheet',
    items: ['duel'],
    desc: '모든 동작 한 장씩: 대기, 1타(3장), 2타, 3타(찌르기), 쳐내기, 순보, 별창 조준·발사, 속박, 묘기',
    frames: 330,
    captureFrames: [20, 34, 36, 39, 46, 57, 60, 95, 125, 165, 186, 188, 236, 270, 278],
    setup(ctx) { ctx.duel.start({ ready: 99, foeAt: { position: ctx.duel.arena.clamp(ctx.player.position.clone().set(0, 0.6, -52.6)), yaw: Math.PI } }); t0 = ctx.time.tick; },
    script(tick, s) {
      const f = at(tick) / 2; s.clear();                    // render frames (2 ticks each)
      for (const k of [33, 43.5, 54]) if (f === k) s.tap('d_attack');
      if (f === 93) s.tap('d_parry');
      if (f === 122) s.tap('d_dash');
      s.hold('d_aim', f >= 145 && f < 200);
      s.hold('d_attack', f >= 160 && f < 185);
      if (f === 232) s.tap('d_tether');
      if (f === 264) s.tap('d_flourish');
    },
  },
];
