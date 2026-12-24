// Entry point. URL modes:
//   (none) / ?mode=play           live game
//   ?mode=capture&shot=<name>     deterministic capture (driven by tools/capture.mjs)
//   ?mode=capture&clips=1         parked clip runner (driven by tools/strip.mjs, tools/record.mjs)
//   ?mode=playtest&scenario=<n>   headless scripted playtest (tools/playtest.mjs)
//   ?mode=playtest&shared=1&duel=1  parked: several duel scenarios on one page (debug/shared.js)
//   ?mode=audio&sound=<name>      offline audio render (tools/audio.mjs)
//   ?mode=list                    only lists shots/scenarios
// All non-play modes are deterministic: engine clock + seeded RNG only.

import { Game } from './engine/game.js';
import { runShot, runScenario, listShots, listScenarios } from './debug/runner.js';
import { ClipRunner, listClips, trackStreams } from './debug/clips.js';
import { SharedScenarios } from './debug/shared.js';

const params = new URLSearchParams(location.search);
const mode = params.get('mode') || 'play';
const seed = (parseInt(params.get('seed') || '1', 10) >>> 0) || 1;

const W = (window.__wand = {
  status: 'booting',
  error: null,
  mode,
  metrics: [],
  pendingFrame: -1,
  listShots,
  listScenarios,
  listClips,
  _resume: null,
  resume() { const r = this._resume; this._resume = null; if (r) r(); },
});

function fail(err) {
  console.error(err);
  W.status = 'error';
  W.error = String((err && err.stack) || err);
}
window.addEventListener('error', (e) => { if (mode !== 'play') fail(e.error || e.message); });
window.addEventListener('unhandledrejection', (e) => { if (mode !== 'play') fail(e.reason); });

async function main() {
  if (mode === 'list') { W.status = 'done'; return; }
  const game = new Game({ mode, seed, params });
  W.game = game;
  if ((mode === 'capture' && params.has('clips')) || (mode === 'playtest' && params.has('shared'))) trackStreams(game, seed);
  const ctx = await game.boot();
  W.ctx = ctx;

  if (mode === 'capture' && params.has('clips')) {
    W.clips = new ClipRunner(game);          // the tool drives every tick and frame from here on
    W.status = 'clips';
  } else if (mode === 'capture') {
    const shot = params.get('shot');
    const res = await runShot(game, shot, {
      capture: (frame, m) => new Promise((resolve) => {
        W.metrics.push(m);
        W.pendingFrame = frame;
        W._resume = resolve;
        W.status = 'capture';
      }),
    });
    W.metrics = res.metrics;
    W.status = 'done';
  } else if (mode === 'playtest' && params.has('shared')) {
    W.shared = new SharedScenarios(game);    // the tool names one scenario after another
    W.status = 'shared';
  } else if (mode === 'playtest') {
    W.result = await runScenario(game, params.get('scenario'));
    W.status = 'done';
  } else if (mode === 'audio') {
    if (!ctx.audio.renderOffline) throw new Error('audio.renderOffline not implemented');
    W.listSounds = () => ctx.audio.listSounds();
    const name = params.get('sound');
    if (name) {
      const r = await ctx.audio.renderOffline(name);
      W.audio = { sampleRate: r.sampleRate, channels: r.channels.map((c) => Array.from(c)) };
    }
    W.status = 'done';
  } else {
    W.status = 'running';
    game.startLive();
  }
}

main().catch(fail);
