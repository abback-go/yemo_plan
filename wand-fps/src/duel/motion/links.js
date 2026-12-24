// OWNER: duel/motion. When a flourish plays by itself, and which one the key plays next.
//
// Auto link: after the third beat of the dance, after a lance shot and after a perfect parry, if
// nothing is pressed, a short flourish carries the hand home. It starts when the act ends, or already
// inside its recovery when that clip has `linkAt`. duel.act is not touched, so every key works as it
// would without the flourish and cuts it through the ordinary inertial transition. Announced as
// DEV.FLOURISH { name, serial, auto: true }.
// Which clips: every flourish whose `link` lists the act (motion/clips/flourish*.js), never the
// same one twice in a row.
//
// The key: combat steps through `names` (a family each); which of the clips of that family plays is
// drawn here, never the one that was seen last.
import { DEV } from '../events.js';

/**
 * Moments inside a flourish or the salute, for sound and effects: { name (family), clip, phase, serial, auto, position }.
 * phase: gather whirl stop | write close answer | release catch | whirl shed raise salute lower | flick | settle.
 * An event of its own: DEV.FLOURISH means "one begins" and starts a whole line of cues in duel/sound.
 */
export const BEAT = 'duel:flourish_beat';

const LINK_AFTER = new Set(['thrust', 'lance_fire', 'parry_hit']);
const KEYS = ['d_attack', 'd_aim', 'd_parry', 'd_dash', 'd_tether', 'd_ember', 'd_quake', 'd_flourish'];

export function createLinks(ctx, duel, clips) {
  const rng = ctx.rng('duel:motion');
  const names = [...clips.values()].filter((c) => c.flourish).sort((a, b) => (a.order ?? 50) - (b.order ?? 50) || (a.name < b.name ? -1 : 1));
  let last = null, perfect = false;
  const shown = Object.create(null);                  // family -> variant seen last
  ctx.events.on(DEV.PARRY, (p) => { perfect = !!p.perfect; });

  const quiet = () => duel.canAct && !KEYS.some((k) => duel.input.held(k) || duel.input.buffered(k));
  return {
    /** Order of the flourish key (combat steps through it). Clips with `hidden` are left out. */
    names: names.filter((c) => !c.hidden).map((c) => c.name),
    /** One of the clips of a family (`family: name`, and the clip of that name itself), never the same twice in a row. */
    variant(name) {
      const all = names.filter((c) => c.name === name || c.family === name);
      if (all.length < 2) return name;
      const pick = all.filter((c) => c.name !== shown[name]);
      // the first time it is the plain one: the figure has to be known before it is varied
      const c = shown[name] === undefined ? all.find((x) => x.name === name) : pick[Math.min(pick.length - 1, Math.floor(rng.float(0, 1) * pick.length))];
      return (shown[name] = c.name);
    },
    /** Called on the tick an action gives way to idle (or its clip reaches linkAt): the clip to go on with, or null. */
    after(id) {
      if (!LINK_AFTER.has(id) || !quiet() || duel.state === 'won') return null;
      if (id === 'parry_hit' && !perfect) return null;
      perfect = false;
      const pool = names.filter((c) => c.link && c.link.includes(id));
      if (!pool.length) return null;
      const pick = pool.length > 1 ? pool.filter((c) => c.name !== last) : pool;
      const c = pick[Math.min(pick.length - 1, Math.floor(rng.float(0, 1) * pick.length))];
      last = c.name;
      ctx.events.emit(DEV.FLOURISH, { name: c.name, serial: duel.act.serial, auto: true, phase: 'start', beats: c.beats || null });
      return c.name;
    },
    reset() { last = null; perfect = false; for (const k in shown) delete shown[k]; },
  };
}
