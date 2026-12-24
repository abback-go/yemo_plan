// Sound catalogue (owner: audio): merges every recipe module into one map.
// Def fields: { cat, bus, dur, ch, vars, norm, vol(dB), ref, rolloff, send,
//   prio, poly, loop?, preview?, fadeOut?, hrtf?, desc, recipe(S, variation) }
import weapons from './weapons.js';
import impacts from './impacts.js';
import movement from './movement.js';
import ui from './ui.js';
import enemies from './enemies.js';
import ambience from './ambience.js';
import score from './score.js';
import { DUEL_SOUNDS } from '../../duel/sound/sounds.js';   // names start with "duel_"

export const SOUNDS = Object.freeze({ ...weapons, ...impacts, ...movement, ...ui, ...enemies, ...ambience, ...score, ...DUEL_SOUNDS });
export const CATEGORY_ORDER = ['weapon', 'equipment', 'explosion', 'impact', 'foley', 'player', 'ui', 'enemy', 'ambience', 'music'];
