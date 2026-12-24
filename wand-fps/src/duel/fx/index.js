// OWNER: duel/fx (stub by core: no effects yet). Blade trails, sparks, sword-light and lance
// looks, light on the world, screen effects. The ONLY duel module that writes ctx.render.fx;
// everything it writes is multiplied by duel.opts.flash / .shake.
export function createFx(ctx, duel) {
  const R = ctx.render.fx;
  /** Screen effects back to nothing; frame() adds what is alive. */
  function clear() { R.radial = R.chroma = R.edgeDark = R.desat = R.focus = R.scopeBlur = 0; R.exposureBias = 0; }
  return {
    clear,
    reset: clear,
    update(dtA, dt) {},
    frame(frameDt) { clear(); },
    stop: clear,
  };
}
