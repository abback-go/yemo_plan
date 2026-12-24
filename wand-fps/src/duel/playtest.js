// OWNER: duel/core. Collects src/duel/<module>/playtest.js (see shots.js). Core's own
// scenarios live in ./core/playtest.js. Names must start with "duel_"; "duel_oldmode_*"
// run in an ordinary boot (flag.js).
const mods = import.meta.glob('./*/playtest.js', { eager: true });
export default Object.values(mods).flatMap((m) => m.default || []);
