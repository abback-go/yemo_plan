// OWNER: duel/bot. The whole fight as one clip: tools/record.mjs --clip duel_fight. Tick 1 is the
// opening; it ends a moment after the salute (or after a defeat, which the chosen seed does not have).
import { over, FIGHT_LIMIT } from './fight.js';
import { SEED } from './index.js';

const fight = (name, desc, seed) => ({
  name, desc, foe: 'fight', start: { ready: 1.4 }, pressTick: 1, pre: 0, ms: FIGHT_LIMIT * 1000,
  setup(ctx) { ctx.duel.bot.restart({ seed }); },
  script(t, s, ctx) { ctx.duel.bot.drive(s); },
  until(ctx) { return over(ctx.duel); },
});

export default [
  fight('duel_fight', '시연 봇의 전투 전체: 첫 자세에서 승리의 예까지', SEED),
];
