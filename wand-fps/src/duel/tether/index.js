// OWNER: duel/tether (stub by core: nothing is drawn yet). Twin binding: two strands from
// anchors.palmL (blue) and anchors.tip (gold) that wind around the foe.
export function createTether(ctx, duel) {
  const api = {
    /** 'idle' | 'reach' | 'wrap' | 'taut' */
    state: 'idle',
    /** Called by combat when the casting hand lets go: eye ray + the living foe (or null). */
    cast(origin, direction, target) {},
    /** Let go early (dash away, second press in stage 2, foe dead). */
    release() { api.state = 'idle'; },
    reset() { api.state = 'idle'; },
    update(dtA, dt) {},
    frame(frameDt) {},
  };
  return api;
}
