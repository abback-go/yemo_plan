// OWNER: mission. Scripted playtests: API / checkpoint restart, and the
// autopilot bot (bot.js) playing each stage and the whole mission.
import * as THREE from 'three';
import { createBot } from './bot.js';

const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const r1 = (x) => Math.round(x * 10) / 10;
const HZ = 120;

/** Record would-be damage under godMode (player.damage returns 0 then). */
function damageMeter(ctx) {
  const p = ctx.player;
  const orig = p.damage;
  const m = { would: 0, hits: 0 };
  p.damage = function (amount, info) {
    if (p.alive && amount > 0) { m.would += amount; m.hits++; }
    return orig.call(this, amount, info);
  };
  return m;
}

/** Common bot setup: god mode, bot drives the input. */
function botSetup(ctx, run) {
  ctx.flags.godMode = true;
  const meter = damageMeter(ctx);
  const bot = createBot(ctx);
  ctx.input.setScript((tick, s) => bot.drive(tick, s));
  const T = { bot, meter, t0: ctx.time.t, stageT: {}, stages: [], kills0: 0 };
  ctx.events.on(ctx.EV.MISSION_STAGE, (p) => { T.stages.push(p.id); T.stageT[p.id] = ctx.time.t; });
  run();
  T.t0 = ctx.time.t;
  return T;
}

function botDetail(ctx, T) {
  const M = ctx.mission, st = M.stats, b = T.bot.stats;
  return `t=${r1(ctx.time.t - T.t0)}s stage=${M.stage}/${M.beat} state=${M.state} kills=${st.kills} shots=${st.shots} pellets=${st.pellets} hits=${st.hits} ` +
    `acc=${st.pellets ? Math.round((100 * st.hits) / st.pellets) : 0}% wouldDmg=${Math.round(T.meter.would)} (${T.meter.hits} hits) ` +
    `switch=${b.switches} reload=${b.reloads} eq=${JSON.stringify(b.equipment)} stuck=${b.stuck} maxStall=${r1(b.maxStall)}s travelled=${Math.round(b.travelled)}m pos=${ctx.player.position.toArray().map(r1).join(',')} it=${JSON.stringify(M.interaction && { id: M.interaction.id, inRange: M.interaction.inRange, p: r1(M.interaction.progress) })} goal=${JSON.stringify(M.goal() && { p: M.goal().position.toArray().map(r1), m: M.goal().mode })}`;
}

const stageSeconds = (ctx) => JSON.stringify(ctx.mission.stats.stageTimes);

export default [
  // ------------------------------------------------------------------ API + flags
  {
    name: 'mission_api',
    desc: 'Boot does not start the mission (flags.mission off); skipTo each stage emits MISSION_STAGE + OBJECTIVE, sets doors and checkpoints.',
    maxTicks: 900,
    setup(ctx) {
      const M = ctx.mission;
      const T = (this.T = { stageEv: [], objEv: 0, bootState: M.state, keys: ['start', 'skipTo', 'restartFromCheckpoint', 'stages', 'goal'].filter((k) => !(k in M)) });
      ctx.events.on(ctx.EV.MISSION_STAGE, (p) => T.stageEv.push(p));
      ctx.events.on(ctx.EV.OBJECTIVE, () => T.objEv++);
      T.stagesOk = Array.isArray(M.stages) && M.stages.map((s) => s.id).join() === 'infiltrate,defend,escape';
      ctx.input.setScript((tick) => {
        const D = ctx.world.doors;
        if (tick === 200) { T.idleAfter = M.state; M.skipTo('defend'); T.defend = { stage: M.stage, beat: M.beat, main: D.library_main.target, west: D.library_west.target }; }
        if (tick === 400) { M.skipTo('escape'); T.escape = { stage: M.stage, main: D.library_main.target, west: D.library_west.target, left: M.timeLeft }; }
        if (tick === 600) { M.skipTo('infiltrate'); T.inf = { stage: M.stage, beat: M.beat, main: D.library_main.target, cp: M.checkpoint, alive: ctx.ai.aliveCount('inf_court'), guardian: ctx.ai.aliveCount('inf_guardian') }; }
      });
    },
    assert(ctx) {
      const T = this.T, M = ctx.mission;
      return [
        { name: 'API surface', pass: T.keys.length === 0 && T.stagesOk, detail: `missing=${T.keys.join(',') || '-'} stages=${M.stages.map((s) => s.title).join('/')}` },
        { name: 'boot leaves mission idle (flags.mission off)', pass: T.bootState === 'idle' && T.idleAfter === 'idle', detail: `boot=${T.bootState} t200=${T.idleAfter}` },
        { name: 'skipTo defend', pass: T.defend.stage === 'defend' && T.defend.beat === 'approach' && T.defend.main > 0.5 && T.defend.west < 0.5, detail: JSON.stringify(T.defend) },
        { name: 'skipTo escape (west door open, timer)', pass: T.escape.stage === 'escape' && T.escape.west > 0.5 && T.escape.main < 0.5 && T.escape.left > 140, detail: JSON.stringify(T.escape) },
        { name: 'skipTo infiltrate (patrols + dormant guardian)', pass: T.inf.stage === 'infiltrate' && T.inf.main < 0.5 && T.inf.alive === 3 && T.inf.guardian === 1 && T.inf.cp && T.inf.cp.beat === 'gate', detail: JSON.stringify(T.inf) },
        { name: 'MISSION_STAGE + OBJECTIVE events', pass: T.stageEv.length === 3 && T.stageEv[0].title === '방어' && T.objEv >= 3, detail: `stages=${T.stageEv.map((s) => `${s.index}:${s.title}`).join(',')} objectives=${T.objEv}` },
      ];
    },
  },

  // ------------------------------------------------------------------ death -> checkpoint restart
  {
    name: 'mission_checkpoint_restart',
    desc: 'Die in the cloister beat (no god mode, menus off): mission pauses, restarts from the cloister checkpoint after ~3.5 s, enemies cleared and re-spawned.',
    maxTicks: HZ * 14,
    setup(ctx) {
      const M = ctx.mission;
      const T = (this.T = { deaths: 0, restarts: [], respawn: null });
      ctx.events.on(ctx.EV.PLAYER_DEATH, () => { T.deaths++; T.deathT = ctx.time.t; T.aliveAtDeath = ctx.ai.aliveCount(); });
      ctx.events.on('mission:restart', (p) => { T.restarts.push(p); T.restartT = ctx.time.t; });
      ctx.events.on(ctx.EV.PLAYER_RESPAWN, (p) => { T.respawn = p.position.clone(); });
      M.skipTo('infiltrate', { beat: 'cloister' });
      T.cp = M.checkpoint;
      ctx.input.setScript((tick) => {
        if (tick === HZ * 3) { T.preKill = ctx.ai.aliveCount(); ctx.player.damage(9999, { kind: 'test' }); T.pausedAfterDeath = M.paused; }
        if (tick === HZ * 3 + 60) { T.beatWhileDead = M.beat; T.timersFrozen = M.paused; }
        if (T.restartT && !T.post && ctx.time.t - T.restartT > 1.0) T.post = { alive: ctx.player.alive, hp: ctx.player.health, stage: M.stage, beat: M.beat, enemies: ctx.ai.aliveCount('inf_cloister'), total: ctx.ai.aliveCount() };
      });
    },
    until(ctx) { return !!this.T.post && ctx.time.t - this.T.restartT > 4; },
    assert(ctx) {
      const T = this.T, M = ctx.mission;
      const cpPos = v3(0, 0, -9.2);
      const dt = T.restartT != null ? T.restartT - T.deathT : null;
      return [
        { name: 'checkpoint = cloister', pass: !!T.cp && T.cp.stage === 'infiltrate' && T.cp.beat === 'cloister', detail: JSON.stringify(T.cp) },
        { name: 'death pauses the beat', pass: T.deaths === 1 && T.pausedAfterDeath === true && T.timersFrozen === true, detail: `deaths=${T.deaths} paused=${T.pausedAfterDeath}/${T.timersFrozen}` },
        { name: 'auto restart after ~3.5 s', pass: T.restarts.length === 1 && dt != null && dt > 3.3 && dt < 4.2, detail: `restarts=${T.restarts.length} after=${dt != null ? dt.toFixed(2) : '-'}s` },
        { name: 'respawned at checkpoint, full health', pass: !!T.respawn && T.respawn.distanceTo(cpPos) < 1.5 && T.post && T.post.alive && T.post.hp >= 99, detail: `pos=${T.respawn ? T.respawn.toArray().map(r1).join(',') : '-'} post=${JSON.stringify(T.post)}` },
        { name: 'enemies cleared + beat re-run', pass: !!T.post && T.post.beat === 'cloister' && T.post.total <= 6 && T.post.enemies >= 2 && M.stats.restarts === 1, detail: `preKill=${T.preKill} post=${T.post ? T.post.total : '-'} restarts=${M.stats.restarts}` },
      ];
    },
  },

  // ------------------------------------------------------------------ bot per stage
  {
    name: 'mission_bot_infiltrate',
    desc: 'Autopilot (god mode) plays the infiltrate stage from the gate until the library (defend stage).',
    maxTicks: HZ * 240,
    setup(ctx) { this.T = botSetup(ctx, () => ctx.mission.start()); },
    until(ctx) { return ctx.mission.stage === 'defend'; },
    assert(ctx) {
      const T = this.T, M = ctx.mission;
      return [
        { name: 'reached the library (defend)', pass: M.stage === 'defend', detail: botDetail(ctx, T) },
        { name: 'doors unsealed', pass: ctx.world.doors.library_main.open01 > 0.2 || ctx.world.doors.library_main.target > 0.5, detail: `beats=${M.stats.beats.map((b) => `${b.beat}@${b.t}`).join(' ')}` },
        { name: 'bot fought', pass: M.stats.shots > 10, detail: `kills=${M.stats.kills} shots=${M.stats.shots} guardian=${M.debug().script.guardian}` },
      ];
    },
  },
  {
    name: 'mission_bot_defend',
    desc: 'Autopilot (god mode) starts the orrery ritual and holds the dais through every wave until the escape stage.',
    maxTicks: HZ * 200,
    setup(ctx) { this.T = botSetup(ctx, () => ctx.mission.skipTo('defend')); },
    until(ctx) { return ctx.mission.stage === 'escape'; },
    assert(ctx) {
      const T = this.T, M = ctx.mission;
      const st = M.stats;
      return [
        { name: 'ritual completed -> escape', pass: M.stage === 'escape', detail: botDetail(ctx, T) },
        { name: 'ritual took ~80 s of hold', pass: st.stageTimes.defend > 78 && st.stageTimes.defend < 150, detail: `defend=${st.stageTimes.defend}s beats=${st.beats.map((b) => `${b.beat}@${b.t}`).join(' ')}` },
        { name: 'waves spawned and fought', pass: st.spawned >= 12 && st.kills >= 6, detail: `spawned=${st.spawned} kills=${st.kills}` },
      ];
    },
  },
  {
    name: 'mission_bot_escape',
    desc: 'Autopilot (god mode) runs the escape route through ambushes to the gate before the timer ends.',
    maxTicks: HZ * 200,
    setup(ctx) { this.T = botSetup(ctx, () => ctx.mission.skipTo('escape')); },
    until(ctx) { return ctx.mission.state === 'complete'; },
    assert(ctx) {
      const T = this.T, M = ctx.mission;
      return [
        { name: 'extracted (complete)', pass: M.state === 'complete', detail: botDetail(ctx, T) },
        { name: 'inside the timer', pass: M.state === 'complete' && M.stats.stageTimes.escape < 150, detail: `escape=${M.stats.stageTimes.escape}s restarts=${M.stats.restarts}` },
      ];
    },
  },

  // ------------------------------------------------------------------ the whole mission
  {
    name: 'mission_full_bot',
    desc: 'Autopilot (god mode) plays the whole mission from the gate to extraction; records per-stage seconds, kills, shots, hits and would-be damage.',
    maxTicks: HZ * 600,
    setup(ctx) {
      const T = (this.T = botSetup(ctx, () => ctx.mission.start()));
      T.complete = null;
      ctx.events.on(ctx.EV.MISSION_COMPLETE, (p) => { T.complete = p; });
    },
    until(ctx) { return ctx.mission.state === 'complete' && ctx.time.t - (this.T.complete ? 0 : 1e9) > 0; },
    assert(ctx) {
      const T = this.T, M = ctx.mission, st = M.stats;
      return [
        { name: 'mission complete', pass: M.state === 'complete' && !!T.complete, detail: `stages=${T.stages.join('>')} complete=${T.complete ? `time=${r1(T.complete.time)} kills=${T.complete.kills}` : '-'}` },
        { name: 'stats', pass: st.shots > 0 && st.kills > 0, detail: botDetail(ctx, T) },
        { name: 'seconds per stage', pass: ['infiltrate', 'defend', 'escape'].every((k) => st.stageTimes[k] > 0), detail: stageSeconds(ctx) },
        { name: 'damage taken (god mode, would-be)', pass: true, detail: `would=${Math.round(T.meter.would)} over ${T.meter.hits} hits; deaths=${st.deaths} restarts=${st.restarts}` },
        { name: 'bot navigation', pass: true, detail: `stuck=${T.bot.stats.stuck} ${T.bot.stats.stuckAt.join(' ')} beats=${st.beats.map((b) => `${b.beat}@${b.t}`).join(' ')}` },
      ];
    },
  },
];
