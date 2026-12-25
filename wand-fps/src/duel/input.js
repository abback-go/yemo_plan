// OWNER: duel/core. Duel controls on top of engine/input.js: swaps the key map
// while a duel runs, and buffers presses (a key hit up to BUFFER s too early
// still counts). Counts real ticks, so a buffer never stretches in slow motion.

import { SIM_HZ } from '../engine/game.js';
import { DUEL_BINDINGS } from './controls.js';

export const BUFFER = 0.18;         // s
export const D_ACTIONS = ['d_attack', 'd_aim', 'd_parry', 'd_dash', 'd_tether', 'd_ember', 'd_quake', 'd_flourish'];

export function createDuelInput(ctx) {
  const I = ctx.input;
  const at = Object.create(null);           // action -> tick of the last unconsumed press
  const downAt = Object.create(null);       // action -> tick it went down
  let saved = null;                         // the campaign's bindings while ours are installed
  const lastPress = Object.create(null);    // action -> tick of the last press (consumed or not)

  /** Forget everything held or pending (keys pressed in a menu must not act in the arena). */
  function flush() {
    for (const a in I.raw) { I.raw[a] = false; I.pendingPress[a] = false; }
    for (const a of D_ACTIONS) { at[a] = -1; downAt[a] = -1; lastPress[a] = -1; }
    I.wheel = 0;
  }
  // side buttons navigate the browser on mouse-up unless the default is prevented
  const noNav = (e) => { if (e.button === 3 || e.button === 4) e.preventDefault(); };

  const api = {
    flush,
    bind() {
      if (saved) return;
      saved = I.bindings;
      I.bindings = { ...DUEL_BINDINGS };
      if (ctx.mode === 'play') for (const t of ['mousedown', 'mouseup', 'auxclick']) window.addEventListener(t, noNav);
      flush();
    },
    unbind() {
      if (!saved) return;
      I.bindings = saved; saved = null;
      for (const t of ['mousedown', 'mouseup', 'auxclick']) window.removeEventListener(t, noNav);
      flush();
    },
    get bound() { return !!saved; },
    /** Once per tick, before combat reads anything. */
    tick() {
      const n = ctx.time.tick;
      for (const a of D_ACTIONS) {
        if (I.pressed(a)) { at[a] = n; downAt[a] = n; lastPress[a] = n; } else if (!I.held(a)) downAt[a] = -1;
      }
    },
    held(a) { return I.held(a); },
    /** Went down this very tick. */
    pressed(a) { return I.pressed(a); },
    released(a) { return I.released(a); },
    /** Seconds since an unconsumed press, or -1 when there is none within the buffer window. */
    age(a, window = BUFFER) {
      if (at[a] < 0) return -1;
      const s = (ctx.time.tick - at[a]) / SIM_HZ;
      return s <= window + 1e-9 ? s : -1;
    },
    buffered(a, window = BUFFER) { return api.age(a, window) >= 0; },
    /** The buffered press has been turned into an action. */
    consume(a) { at[a] = -1; },
    /** Most recent buffered action out of a list (null when none). */
    latest(list) {
      let best = null, bt = -1;
      for (const a of list) if (api.buffered(a) && at[a] > bt) { bt = at[a]; best = a; }
      return best;
    },
    /** Seconds the key has been down (0 when it is up). */
    heldFor(a) { return I.held(a) && downAt[a] >= 0 ? (ctx.time.tick - downAt[a]) / SIM_HZ : 0; },
    /** Tick of the last press (latency measurements), -1 = never. */
    pressTick(a) { return lastPress[a]; },
  };
  for (const a of D_ACTIONS) { at[a] = -1; downAt[a] = -1; lastPress[a] = -1; }
  return api;
}
