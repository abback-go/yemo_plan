// OWNER: duel/sound. Every duel sound by name ("duel_…"), merged into the game's table by
// src/audio/sounds/index.js. Recipes: ./recipes/. Must not import src/audio/sounds/index.js (cycle).
import blade from './recipes/blade.js';
import hits from './recipes/hits.js';
import parry from './recipes/parry.js';
import lance from './recipes/lance.js';
import tether from './recipes/tether.js';
import foe from './recipes/foe.js';

/**
 * dB on the sounds of the duel. A fight is fifteen sounds a second, and what every one of them has in common is lost:
 * the mix is squeezed above -14 dB (engine.js, glue and limiter), so the ordinary has to stay below that for the great
 * moments to be louder at all. Hence floors: what happens every second, what answers it, what happens a few times.
 */
const LEVEL = -13;
const FLOORS = {
  // moves of the body and the blade: heard when nothing else is
  [-16]: ['duel_slash1', 'duel_slash2', 'duel_thrust', 'duel_guard', 'duel_foe_step', 'duel_foe_flinch', 'duel_foe_rise', 'duel_ring_close'],
  // a figure is alone on the stage; what the hand is told while it aims and binds
  [-3]: ['duel_air_', 'duel_wrist_', 'duel_circle_', 'duel_reverse_', 'duel_salute', 'duel_finish', 'duel_flick', 'duel_shake', 'duel_hum', 'duel_drop', 'duel_ring_open', 'duel_charge', 'duel_pip', 'duel_full', 'duel_ready', 'duel_tether_', 'duel_deny'],
  [-7]: ['duel_tell_', 'duel_hurt', 'duel_foe_beam'],
  [-10.5]: ['duel_parry'],
  // the great moments: the clean parry and how he reels, the full lance and its answer, the last blow and the fall
  [0]: ['duel_parry_perfect', 'duel_foe_stagger', 'duel_lance', 'duel_foe_break', 'duel_foe_collapse'],
};
const floor = (name) => { for (const dB in FLOORS) if (FLOORS[dB].some((n) => name === n || (n.endsWith('_') ? name.startsWith(n) : name.startsWith(n + '_') && n === 'duel_lance'))) return +dB; return LEVEL; };

export const DUEL_SOUNDS = Object.fromEntries(Object.entries({ ...blade, ...hits, ...parry, ...lance, ...tether, ...foe })
  .map(([name, d]) => [name, { ...d, vol: (d.vol || 0) + floor(name) }]));
