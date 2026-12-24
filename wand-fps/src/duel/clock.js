// OWNER: duel/core. Slow motion and hit-stop.
//
// Two independent scales on ctx.time, read by Game.tick() at the START of the
// next tick (engine/game.js):
//   time.slow  slow motion. Everything slows, the player's own body included.
//   time.stop  hit-stop. The duelists and the effects freeze, the player's
//              camera and legs do not (player runs in the 'view' time domain).
// Both count REAL ticks (time.tick), never simulated time, so a slow motion
// cannot stretch itself. Neither ever reaches 0: STOP_K keeps a trickle of
// motion alive (a frozen frame reads as a hitch, a crawling one as weight).

import { SIM_HZ } from '../engine/game.js';
import { DEV } from './events.js';

export const STOP_K = 0.03;         // time scale while a hit-stop holds
const MIN_K = 0.05;                 // slowest slow motion anyone may ask for
const RELEASE = [0.3, 0.7];         // hit-stop lets go over two ticks (17 ms), then full speed
const SLOW_IN = 0.045;              // s, ease into a slow motion
const SLOW_OUT = 0.16;              // s, ease back to full speed after the hold

const ticks = (s) => Math.max(1, Math.round(s * SIM_HZ));
const smooth = (x) => { const t = x < 0 ? 0 : x > 1 ? 1 : x; return t * t * (3 - 2 * t); };

export function createClock(ctx) {
  const T = ctx.time;
  let stopEnd = -1;                 // last tick that runs stopped
  let slow = null;                  // { k, from, t0, hold (ticks), reason, wait }
  let outT0 = -1, outFrom = 1, outLen = SLOW_OUT;      // easing back to 1
  const stats = { stops: 0, slows: 0 };

  const endSlow = (seconds = SLOW_OUT) => {
    if (!slow) return;
    const r = slow;
    slow = null;
    outT0 = T.tick; outFrom = T.slow; outLen = seconds;
    if (!r.wait) ctx.events.emit(DEV.SLOW, { on: false, k: 1, reason: r.reason });
  };

  const api = {
    stats,
    /** Scales in force for the running tick. */
    get k() { return T.dt * SIM_HZ; },
    /** Simulated seconds of the running tick (slow * stop): what the action world advances by. */
    get dtA() { return T.dt; },
    get stopping() { return T.tick <= stopEnd; },
    get slowing() { return !!slow && !slow.wait; },
    get reason() { return slow ? slow.reason : null; },

    /** Hit-stop for `seconds` of real time, from the next tick on. A longer one wins, they never add up. */
    stop(seconds) {
      if (!(seconds > 0)) return;
      stats.stops++;
      stopEnd = Math.max(stopEnd, T.tick + ticks(seconds));
      T.stop = STOP_K;
    },
    /**
     * Slow motion at scale k for `seconds` of real time (easing in and out on top).
     * afterStop: start counting when the hit-stop in progress has ended.
     */
    slow(k, seconds, reason = '', { afterStop = false } = {}) {
      const wait = afterStop && T.tick <= stopEnd;
      if (slow && !slow.wait) ctx.events.emit(DEV.SLOW, { on: false, k: 1, reason: slow.reason });
      slow = { k: Math.max(MIN_K, k), from: T.slow, t0: T.tick, hold: ticks(seconds), reason, wait };
      outT0 = -1;
      if (!wait) begin();
    },
    /** Let time go now, back at full speed after `seconds` (default 0.16). */
    cancelSlow: endSlow,
    /** First thing in duel.update: writes the scales of the NEXT tick. */
    tick() {
      const n = T.tick;
      // ---- hit-stop
      if (stopEnd >= 0) {
        const past = n - stopEnd;                 // 0 on the last stopped tick
        if (past < 0) T.stop = STOP_K;
        else if (past < RELEASE.length) T.stop = RELEASE[past];
        else { T.stop = 1; stopEnd = -1; }
      }
      // ---- slow motion
      if (slow) {
        if (slow.wait) { if (n >= stopEnd) { slow.wait = false; slow.t0 = n; slow.from = T.slow; begin(); } }
        else {
          const a = n - slow.t0;
          if (a >= slow.hold) endSlow();
          else T.slow = slow.from + (slow.k - slow.from) * smooth(a / ticks(SLOW_IN));
        }
      }
      if (!slow && outT0 >= 0) {
        const u = (n - outT0) / ticks(outLen);
        if (u >= 1) { T.slow = 1; outT0 = -1; } else T.slow = outFrom + (1 - outFrom) * smooth(u);
      }
    },
    reset() {
      if (slow && !slow.wait) ctx.events.emit(DEV.SLOW, { on: false, k: 1, reason: slow.reason });
      slow = null; stopEnd = -1; outT0 = -1;
      T.slow = 1; T.stop = 1;
    },
  };
  function begin() {
    stats.slows++;
    ctx.events.emit(DEV.SLOW, { on: true, k: slow.k, reason: slow.reason });
  }
  return api;
}
