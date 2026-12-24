// OWNER: duel/sound. Every duel sound by name ("duel_…"), merged into the game's table by
// src/audio/sounds/index.js. Recipes: ./recipes/. Must not import src/audio/sounds/index.js (cycle).
import blade from './recipes/blade.js';
import hits from './recipes/hits.js';
import parry from './recipes/parry.js';
import lance from './recipes/lance.js';
import tether from './recipes/tether.js';
import foe from './recipes/foe.js';

export const DUEL_SOUNDS = { ...blade, ...hits, ...parry, ...lance, ...tether, ...foe };
