// Game: owns ctx, the ordered subsystem list, the fixed-step clock and the
// live loop. Simulation advances ONLY through tick(); rendering only through
// frame(). Capture/playtest runners call these directly (engine clock), the
// live loop calls them from requestAnimationFrame (accumulator).

import { EventBus, EV } from './events.js';
import { createRngFactory } from './rng.js';
import { Input } from './input.js';
import { SYSTEMS } from './systems.js';
import { isDuelBoot } from '../duel/flag.js';

export const SIM_HZ = 120;
export const SIM_DT = 1 / SIM_HZ;
export const FRAME_DT = 1 / 60;            // fixed render frame for capture/playtest
export const TICKS_PER_FRAME = 2;          // FRAME_DT / SIM_DT

export class Game {
  constructor({ mode = 'play', seed = 1, params = new URLSearchParams() } = {}) {
    this.mode = mode;
    this.deterministic = mode !== 'play';
    this.seed = seed;
    this.params = params;
    this.systems = [];
    this.status = 'booting';
    this.paused = false;
    this._raf = 0;
  }

  async boot() {
    const container = document.getElementById('app');
    const hudRoot = document.getElementById('hud');
    const uiRoot = document.getElementById('ui');
    const events = new EventBus();
    const input = new Input(container, { live: this.mode === 'play' });
    // alpha: fraction of a tick elapsed since the last tick (live loop only;
    // always 1 in deterministic modes = render the latest simulated state).
    // slow / stop: time scales written by the duel (1 = untouched, never 0); lag:
    // simulated seconds lost to them so far (t = tick * SIM_DT - lag).
    const time = { tick: 0, t: 0, dt: SIM_DT, frame: 0, frameDt: FRAME_DT, frameT: 0, alpha: 1, slow: 1, stop: 1, lag: 0 };
    const ctx = {
      game: this,
      mode: this.mode,
      deterministic: this.deterministic,
      params: this.params,
      duelBoot: isDuelBoot(this.params),
      container, hudRoot, uiRoot,
      events, input, time,
      rng: createRngFactory(this.seed),
      /** Global toggles shots/playtests flip. Owners must honour them. */
      flags: {
        hud: true,               // HUD visible
        viewmodel: true,         // first-person hands/weapon visible
        ai: true,                // AI thinks/moves
        mission: this.mode === 'play', // mission script auto-runs
        audio: this.mode === 'play',   // realtime audio output
        godMode: false,          // player takes no damage
        menus: this.mode === 'play',   // title/pause menus
      },
      EV,
    };
    input.ctx = ctx;
    this.ctx = ctx;

    for (const [name, factory] of SYSTEMS) {
      const api = await factory(ctx);
      if (!api) throw new Error(`system ${name} returned nothing`);
      api.name = api.name || name;
      ctx[name] = api;
      this.systems.push(api);
    }
    for (const s of this.systems) if (s.start) await s.start();
    await ctx.render.prewarm();
    this.status = 'ready';
    events.emit(EV.GAME_READY, {});
    return ctx;
  }

  /**
   * Advance simulation by exactly one fixed tick. The tick rate never changes;
   * slow motion and hit-stop shrink the dt a system receives, by its timeDomain:
   * 'real' = SIM_DT, 'view' = slow only, default = slow * stop (= time.dt).
   */
  tick() {
    const ctx = this.ctx, time = ctx.time;
    const slow = time.slow, k = slow * time.stop;
    time.tick++;
    time.dt = SIM_DT * k;
    time.lag += (1 - k) * SIM_DT;
    time.t = time.tick * SIM_DT - time.lag;
    if (this.deterministic) window.__wandClockMs = time.t * 1000;
    ctx.input.beginTick(time.tick);
    const list = this.systems;
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      if (s.update && !s.disabled) s.update(s.timeDomain === 'real' ? SIM_DT : s.timeDomain === 'view' ? SIM_DT * slow : time.dt);
    }
  }

  /** Per-render-frame work (camera, viewmodel, HUD drawing) and optional render. */
  frame(frameDt, doRender = true) {
    const ctx = this.ctx, time = ctx.time;
    time.frame++;
    time.frameDt = frameDt;
    time.frameT += frameDt;
    const list = this.systems;
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      if (s.preRender && !s.disabled) s.preRender(frameDt);
    }
    if (doRender) {
      const info = ctx.render.renderer.info;
      info.autoReset = false;
      info.reset();
      ctx.render.render(frameDt);
      for (let i = 0; i < list.length; i++) {
        const s = list[i];
        if (s.postRender && !s.disabled) s.postRender(frameDt);
      }
    }
  }

  startLive() {
    let last = performance.now();
    let acc = 0;
    const loop = (now) => {
      this._raf = requestAnimationFrame(loop);
      let dt = (now - last) / 1000;
      last = now;
      if (dt > 0.1) dt = 0.1;              // tab switch / hitch clamp
      if (!this.paused) {
        acc += dt;
        let n = 0;
        while (acc >= SIM_DT && n < 12) { this.tick(); acc -= SIM_DT; n++; }
        if (n === 12) acc = 0;
        this.ctx.time.alpha = Math.min(1, Math.max(0, acc / SIM_DT));
      }
      this.frame(dt, true);
    };
    this._raf = requestAnimationFrame(loop);
  }

  setPaused(p) {
    if (this.paused === p) return;
    this.paused = p;
    this.ctx.events.emit(p ? EV.GAME_PAUSE : EV.GAME_RESUME, {});
  }
}
