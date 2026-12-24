// OWNER: duel/core. The single test for "does this page boot the duel?"
// (DUEL.md §2). Read once by Game.boot() into ctx.duelBoot before any system
// is created. Pure: imports nothing, touches nothing.

/** Scenarios that are about the duel but must run in an ordinary boot. */
const OLD_BOOT = /^duel_oldmode/;

/**
 * True when: URL has duel=1; or a shot / scenario name starts with "duel_"
 * (except duel_oldmode_*); or the bundle was built with VITE_DUEL=1 and the
 * URL does not opt out with duel=0.
 */
export function isDuelBoot(params) {
  const v = params.get('duel');
  if (v === '1') return true;
  if (v === '0') return false;
  const name = params.get('shot') || params.get('scenario') || '';
  if (OLD_BOOT.test(name)) return false;
  if (name.startsWith('duel_')) return true;
  return import.meta.env.VITE_DUEL === '1';
}
