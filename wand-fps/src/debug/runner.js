// Shot / playtest / audio runners. Driven entirely by the engine clock:
// a shot is N render frames of TICKS_PER_FRAME fixed ticks each; only the
// frames listed in captureFrames (and the trailing renderFrames) are drawn.
//
// Shots are collected from every src/<system>/shots.js and scenarios from
// every src/<system>/playtest.js (Vite glob import) so owners never edit a
// shared registry.

import { TICKS_PER_FRAME, FRAME_DT } from '../engine/game.js';
import { snapshotMetrics } from '../engine/metrics.js';

const shotModules = import.meta.glob('/src/*/shots.js', { eager: true });
const playtestModules = import.meta.glob('/src/*/playtest.js', { eager: true });

export function collect(mods, kind, ownerAt = 2) {
  const out = new Map();
  for (const [path, mod] of Object.entries(mods)) {
    const owner = path.split('/')[ownerAt];
    const list = mod.default || [];
    for (const def of list) {
      if (!def || !def.name) continue;
      if (out.has(def.name)) throw new Error(`duplicate ${kind} name "${def.name}" (${path})`);
      out.set(def.name, { owner, ...def });
    }
  }
  return out;
}

export const SHOTS = collect(shotModules, 'shot');
export const SCENARIOS = collect(playtestModules, 'scenario');

export function listShots() {
  return [...SHOTS.values()].map((s) => ({
    name: s.name, owner: s.owner, items: s.items || [s.owner], desc: s.desc || '',
    frames: s.frames ?? 60, captureFrames: s.captureFrames || null,
  }));
}

export function listScenarios() {
  return [...SCENARIOS.values()].map((s) => ({ name: s.name, owner: s.owner, desc: s.desc || '', shareable: shareable(s) }));
}
/** Duel scenarios that draw nothing may share one booted page; `fresh: true` on a scenario opts out. */
function shareable(s) { return s.owner === 'duel' && !s.renderEvery && !s.fresh && !/^duel_oldmode_/.test(s.name); }

/**
 * Run a shot. hooks.capture(frameIndex, metrics) is awaited at every capture
 * frame (the harness screenshots then resolves).
 */
export async function runShot(game, name, hooks) {
  const shot = SHOTS.get(name);
  if (!shot) throw new Error(`unknown shot "${name}"`);
  const ctx = game.ctx;
  if (shot.script) ctx.input.setScript((tick, s, c) => shot.script(tick, s, c));
  if (shot.setup) await shot.setup(ctx);
  await ctx.render.prewarm();
  const programsAfterPrewarm = ctx.render.renderer.info.programs.length;
  const frames = shot.frames ?? 60;
  const renderFrames = shot.renderFrames ?? 1;
  const captureFrames = (shot.captureFrames && shot.captureFrames.length) ? shot.captureFrames : [frames - 1];
  const capSet = new Set(captureFrames);
  const metrics = [];
  for (let f = 0; f < frames; f++) {
    for (let k = 0; k < TICKS_PER_FRAME; k++) game.tick();
    const draw = capSet.has(f) || f >= frames - renderFrames;
    game.frame(FRAME_DT, draw);
    if (capSet.has(f)) {
      const m = snapshotMetrics(ctx);
      m.frame = f;
      m.lateProgramCompiles = ctx.render.renderer.info.programs.length - programsAfterPrewarm;
      metrics.push(m);
      await hooks.capture(f, m);
    }
  }
  return { metrics };
}

export async function runScenario(game, name) {
  const sc = SCENARIOS.get(name);
  if (!sc) throw new Error(`unknown scenario "${name}"`);
  const ctx = game.ctx;
  const log = [];
  const trace = sc.trace ? new Set(sc.trace) : null;
  if (trace) ctx.events.trace = (type, p) => { if (trace.has(type)) log.push({ tick: ctx.time.tick, type }); };
  if (sc.script) ctx.input.setScript((tick, s, c) => sc.script(tick, s, c));
  if (sc.setup) await sc.setup(ctx);
  const maxTicks = sc.maxTicks ?? 1200;
  const renderEvery = sc.renderEvery ?? 0;   // 0 = never render (fast)
  let t = 0;
  for (; t < maxTicks; t++) {
    game.tick();
    if (t % TICKS_PER_FRAME === TICKS_PER_FRAME - 1) {
      const draw = renderEvery > 0 && ((t + 1) / TICKS_PER_FRAME) % renderEvery === 0;
      game.frame(FRAME_DT, draw);
    }
    if (sc.until && sc.until(ctx, t)) { t++; break; }
  }
  const checks = sc.assert ? await sc.assert(ctx, t) : [];
  const pass = checks.length > 0 && checks.every((c) => c.pass);
  return { name, owner: sc.owner, ticks: t, simSeconds: t * ctx.time.dt, pass, checks, events: log.slice(0, 400) };
}
