// OWNER: duel/bot. The demonstration player (mind.js: what he wants; hand.js: mouse and keys). He
// plays through ctx.input's script, the same door as the shots and playtests: no shortcut into
// combat, no aim help, no knowledge that is not on the screen, only later.
//
//   bot.enable({ seed })   take over keyboard and mouse        bot.disable()
//   bot.reset({ seed }), bot.drive(s)   the same from someone else's input script (clips.js)
//   ?duel=1&bot=1          plays by itself in the ordinary game (watching, frame-rate measurements)
//   bot.log                what he saw and did: [{ t (ticks), what, ... }]
import { rngFor } from '../../engine/rng.js';
import { createMind } from './mind.js';
import { watch, over, inventory, film } from './fight.js';

export const SEED = 4;                        // the fight of the video

export function createBot(ctx, duel) {
  const rng = rngFor('duel:bot');
  const api = { enabled: false, log: [], seed: SEED, fights: 0 };
  const note = (what, o) => { api.log.push({ t: ctx.time.tick, what, ...o }); if (api.log.length > 2000) api.log.shift(); };
  const mind = createMind(ctx, duel, rng, note);
  const seedWith = (seed) => { api.seed = seed; rng.next = rngFor('duel:bot', seed).next; };
  Object.assign(api, {
    mind,
    /** Measuring a fight (tuning runs, playtests). */
    fight: { watch, over, inventory, film },
    /** Called once per picture, when the camera stands: whoever watches a fight reads it there. */
    eyes: new Set(),
    frame() { for (const f of api.eyes) f(); },
    /** Forget everything and start as the player number `seed`. */
    restart({ seed = SEED } = {}) { seedWith(seed); api.log.length = 0; mind.reset(); mind.on = true; },
    drive(s) { mind.tick(s); },
    enable(o) { api.restart(o); api.enabled = true; ctx.input.setScript((tick, s) => { if (duel.active) mind.tick(s); }); },
    disable() { api.enabled = false; mind.on = false; ctx.input.setScript(null); },
    /** Every start of a duel: a new fight for the same player. */
    reset() { if (mind.on) { const s = api.seed; if (api.enabled) seedWith(s + 1000 * api.fights++); api.log.length = 0; mind.reset(); } },
    start() { if (ctx.mode === 'play' && ctx.params.get('bot') === '1' && !api.enabled) api.enable({ seed: +(ctx.params.get('seed') || SEED) }); },
    stop() { if (api.enabled) api.disable(); mind.on = false; },
  });
  return api;
}
