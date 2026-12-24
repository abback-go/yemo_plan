// OWNER: duel/ui (stub by core). While a duel runs the campaign's HUD parts that mean nothing
// here are hidden with one class on ctx.hudRoot; the duel's own HUD comes from this module.
const CSS = `
.duel .wh-mm, .duel .wh-wpn, .duel .wh-cmp, .duel .wh-warn, .duel .wh-hm, .duel .wh-obj, .duel .wh-eq, .duel .wh-feed { display: none !important; }
`;

export function createUi(ctx, duel) {
  let style = null;
  return {
    boot() { style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style); },
    start() { ctx.hudRoot.classList.add('duel'); },
    stop() { ctx.hudRoot.classList.remove('duel'); },
    dispose() { if (style) style.remove(); },
    update(dtA, dt) {},
    frame(frameDt) {},
  };
}
