// OWNER: duel/bot (stub by core). The demonstration player: drives the same actions as the
// keyboard through ctx.input.setScript, for the recorded fight and the measurements.
export function createBot(ctx, duel) {
  const api = {
    enabled: false,
    /** Take over the controls until disable(). The stub only walks forward. */
    enable() { api.enabled = true; ctx.input.setScript((tick, s) => { s.clear(); s.hold('forward'); }); },
    disable() { api.enabled = false; ctx.input.setScript(null); },
    update(dtA, dt) {},
  };
  return api;
}
