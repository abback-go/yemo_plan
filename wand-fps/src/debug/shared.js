// Shared-page playtests (owner: harness). A duel scenario needs a few seconds, its page boot
// about half a minute, so tools/playtest.mjs runs the ones that draw nothing one after another on
// one page (?mode=playtest&shared=1&duel=1). Between two scenarios the page is brought back to
// the state after boot: no duel, no script, the boot's event listeners, flags and options, every
// random stream rewound. What a scenario changes beyond that would leak into the next one, so a
// failure here is never final: the tool repeats it on a fresh page, and a full run (no filter)
// uses fresh pages only.
import { runScenario } from './runner.js';
import { releaseInput, rewindStreams } from './clips.js';

export class SharedScenarios {
  constructor(game) {
    const ctx = game.ctx;
    this.game = game;
    this.flags = { ...ctx.flags };
    this.opts = { ...ctx.duel.opts };
    this.listeners = new Map([...ctx.events.map].map(([type, list]) => [type, list.slice()]));
  }

  _reset() {
    const ctx = this.game.ctx;
    ctx.events.trace = null;
    releaseInput(ctx.input);
    ctx.duel.stop();
    this.game.setPaused(false);
    ctx.duel.setOpts(this.opts);
    Object.assign(ctx.flags, this.flags);
    for (const [type, list] of ctx.events.map) list.splice(0, list.length, ...(this.listeners.get(type) || []));
    rewindStreams();
  }

  async run(name) {
    try {
      this._reset();
      return await runScenario(this.game, name);
    } catch (e) {
      return { name, owner: 'duel', pass: false, checks: [], error: String((e && e.stack) || e) };
    }
  }
}
