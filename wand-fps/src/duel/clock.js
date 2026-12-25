// OWNER: duel/core. Slow motion and hit-stop.
//
// Two independent scales on ctx.time, read by Game.tick() at the START of the
// next tick (engine/game.js):
//   time.slow  slow motion. Everything slows, the player's own body included.
//   time.stop  hit-stop. The duelists and the effects freeze, the player's
//              camera and legs do not (player runs in the 'view' time domain).
// A slow motion asked for with `afterStop` follows the hit-stop without a normal frame
// between them: the two scales TOGETHER open from STOP_K to k and never pass it (0.03, 0.1,
// 0.25, 0.35, held). time.slow itself still eases in from 1, so the camera and the legs, which
// never stopped, brake softly instead of in one tick.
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
const SLOW_OUT_STOP = 0.11;         // s, the same after a slow motion that followed a hit-stop

const ticks = (s) => Math.max(1, Math.round(s * SIM_HZ));
const smooth = (x) => { const t = x < 0 ? 0 : x > 1 ? 1 : x; return t * t * (3 - 2 * t); };

export function createClock(ctx) {
  const T = ctx.time;
  let stopEnd = -1;                 // last tick that runs stopped
  let slow = null;                  // { k, from, t0, hold (ticks), out (s), reason, wait }
  let outT0 = -1, outFrom = 1, outLen = SLOW_OUT;      // easing back to 1
  const stats = { stops: 0, slows: 0 };

  const endSlow = (seconds = SLOW_OUT) => {
    if (!slow) return;
    const r = slow;
    slow = null;
    // cancelled while time.stop was still holding the action down to k: go on from what was on screen
    if (stopEnd >= 0 && T.tick - stopEnd >= RELEASE.length) { T.slow *= T.stop; T.stop = 1; stopEnd = -1; }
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
     * afterStop: start counting when the hit-stop in progress has let go.
     */
    slow(k, seconds, reason = '', { afterStop = false } = {}) {
      const wait = afterStop && T.tick <= stopEnd;
      if (slow && !slow.wait) ctx.events.emit(DEV.SLOW, { on: false, k: 1, reason: slow.reason });
      slow = { k: Math.max(MIN_K, k), from: T.slow, t0: T.tick, hold: ticks(seconds) + (wait ? RELEASE.length : 0), out: wait ? SLOW_OUT_STOP : SLOW_OUT, reason, wait };
      outT0 = -1;
      if (!wait) begin();
    },
    /** Let time go now, back at full speed after `seconds` (default 0.16). */
    cancelSlow: endSlow,
    /** First thing in duel.update: writes the scales of the NEXT tick. */
    tick() {
      const n = T.tick;
      // ---- slow motion
      if (slow) {
        if (slow.wait) { if (n >= stopEnd) { slow.wait = false; slow.t0 = n; slow.from = T.slow; begin(); } }
        else {
          const a = n - slow.t0, u = a / ticks(SLOW_IN);
          if (a >= slow.hold) endSlow(slow.out);
          else T.slow = u >= 1 ? slow.k : slow.from + (slow.k - slow.from) * smooth(u);
        }
      }
      if (!slow && outT0 >= 0) {
        const u = (n - outT0) / ticks(outLen);
        if (u >= 1) { T.slow = 1; outT0 = -1; } else T.slow = outFrom + (1 - outFrom) * smooth(u);
      }
      // ---- hit-stop
      if (stopEnd >= 0) {
        const past = n - stopEnd;                 // 0 on the last stopped tick
        if (past < 0) T.stop = STOP_K;
        else {
          const open = past < RELEASE.length ? RELEASE[past] : 1;
          T.stop = slow ? Math.min(1, (open * slow.k) / T.slow) : open;
          if (T.stop === 1) stopEnd = -1;
        }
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
