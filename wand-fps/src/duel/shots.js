// OWNER: duel/core. Collects src/duel/<module>/shots.js for the shot registry
// (debug/runner.js only globs one folder deep). Do not edit: add a shots.js to
// your own module folder. Every shot name must start with "duel_".
const mods = import.meta.glob('./*/shots.js', { eager: true });
export default Object.values(mods).flatMap((m) => m.default || []);
