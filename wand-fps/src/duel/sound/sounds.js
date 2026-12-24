// OWNER: duel/sound. Every duel sound by name ("duel_…"), merged into the game's table by
// src/audio/sounds/index.js. Recipes: ./recipes/. Must not import src/audio/sounds/index.js (cycle).
import blade from './recipes/blade.js';
import hits from './recipes/hits.js';
import parry from './recipes/parry.js';
import lance from './recipes/lance.js';
import tether from './recipes/tether.js';
import foe from './recipes/foe.js';

/** dB on everything of the duel. The recipes are levelled against each other one at a time; in a fight
 *  fifteen of them sound every second, and at full level the limiter flattened all of it to one loudness. */
const LEVEL = -3;

export const DUEL_SOUNDS = Object.fromEntries(Object.entries({ ...blade, ...hits, ...parry, ...lance, ...tether, ...foe })
  .map(([name, d]) => [name, { ...d, vol: (d.vol || 0) + LEVEL }]));
