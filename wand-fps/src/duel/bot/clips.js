// OWNER: duel/bot. The whole fight as one clip: tools/record.mjs --clip duel_fight. Tick 1 is the
// opening; after the salute the record of the fight comes up as it does in the game, and the clip ends
// when its figures have counted up (or after a defeat, which the chosen seed does not have).
import { over, FIGHT_LIMIT } from './fight.js';
import { SEED } from './index.js';

const RECORD = 2.6;                            // seconds the record stays in the picture

/** The record screen opens by itself only where the menus are live; a filmed fight asks for it. */
function record(ctx) {
  const D = ctx.duel;
  if (D.state === 'won' && D.stateT > 1.2 && D.act.id === 'idle' && ctx.hud.menuState === null) { D.bot.recordAt = D.stateT; D.ui.showResults(); }
}

const fight = (name, desc, seed) => ({
  name, desc, foe: 'fight', start: { ready: 1.4 }, pressTick: 1, pre: 0, ms: FIGHT_LIMIT * 1000,
  setup(ctx) { ctx.duel.bot.restart({ seed }); ctx.duel.bot.recordAt = Infinity; },
  script(t, s, ctx) { ctx.duel.bot.drive(s); record(ctx); },
  until(ctx) { const D = ctx.duel; return D.state === 'won' ? D.stateT > D.bot.recordAt + RECORD : over(D); },
});

export default [
  fight('duel_fight', '시연 봇의 전투 전체: 첫 자세에서 승리의 예까지', SEED),
];
