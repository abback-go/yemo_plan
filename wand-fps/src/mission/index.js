// OWNER: mission. The single campaign mission "별의 색인" (ARCHITECTURE §3.mission,
// lore §7): ① 잠입 infiltrate → ② 방어 defend → ③ 탈출 escape.
//
//   ctx.mission = { stages, stage, stageIndex, beat, state, start(), skipTo(id, opts),
//                   restartFromCheckpoint(), checkpoint, objective, interaction,
//                   goal(), stats, elapsed, ritual01, timeLeft, debugStats(), debug() }
//
// Structure: each stage is a list of beats (script.js). A beat owns its own
// timers / event listeners; leaving or restarting a beat drops all of them.
// Checkpoints are beats: on PLAYER_DEATH the HUD death screen calls
// restartFromCheckpoint() (with menus off the mission does it itself after a
// short delay): enemies cleared, player respawned + refilled, doors / moods
// restored and the beat's script re-run from the top.
//
// NOTE start(): the engine also calls every system's start() once at boot
// (Game.boot). That call (ctx.game.status === 'booting') is the boot hook and
// never starts the mission; afterwards start() begins the mission (contract).
//
// Determinism: ctx.time + ctx.rng('mission') only (R1/R2). No lights (R3):
// flashes go through lighting.flash. The only scene objects (the guardian's
// pedestal) are built at create() from catalogue materials (R4, no new programs).
import * as THREE from 'three';
import { STAGES, LINES, NOTE } from './lines.js';
import { buildScript } from './script.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

export default function createMission(ctx) {
  const EV = ctx.EV;
  const rng = ctx.rng('mission');
  const emit = (t, p) => ctx.events.emit(t, p);

  // ------------------------------------------------------------------ state
  const S = {
    state: 'idle',
    stageIdx: -1, beatIdx: -1,
    t0: null,            // mission start (sim seconds)
    stageT0: 0, beatT0: 0,
    stageStart: {},      // stage id -> sim time entered (latest)
    timers: [],          // { t, fn } (beat scoped)
    offs: [],            // event unsubscribers (beat scoped)
    paused: false,       // player dead -> beat frozen
    deadT: null,
    failing: false, failRestartT: null,
    subQ: [], subBusyUntil: 0,
    pending: [],         // spawn retries { type, pos, opts, until, next }
    interaction: null,
    objective: { text: null, target: null, progress: null },
    promptShown: null,
    checkpoint: null,    // { stage, beat }
    completeT: null,
    autoStart: false,
    debugElapsed: 0,
  };
  const stats = {
    kills: 0, headshots: 0, shots: 0, pellets: 0, hits: 0, deaths: 0, restarts: 0,
    damageTaken: 0, spawned: 0, stageTimes: {}, beats: [],
  };

  // ------------------------------------------------------------------ helpers shared with the script
  const H = {
    ctx, rng, V, clamp, emit, EV,
    get t() { return ctx.time.t; },
    get beatTime() { return ctx.time.t - S.beatT0; },
    get stageTime() { return ctx.time.t - S.stageT0; },
    spawnPoint(name) {
      const s = ctx.world && ctx.world.spawns && ctx.world.spawns[name];
      return s ? { position: s.position.clone(), yaw: s.yaw || 0 } : null;
    },
    trigger(id) { return (ctx.world.triggers || []).find((t) => t.id === id) || null; },
    triggerCenter(id) {
      const t = H.trigger(id);
      return t ? V((t.min.x + t.max.x) / 2, t.min.y + 1, (t.min.z + t.max.z) / 2) : null;
    },
    inTrigger(id, p = ctx.player.position) {
      const t = H.trigger(id);
      return !!t && p.x >= t.min.x && p.x <= t.max.x && p.y >= t.min.y && p.y <= t.max.y && p.z >= t.min.z && p.z <= t.max.z;
    },
    zoneOf(p) { return ctx.world.getZone ? ctx.world.getZone(V(p.x, p.y + 0.5, p.z)) : null; },
    /** Snap a point onto the nav graph (kept if a node is within `r` metres). */
    navSnap(p, r = 1.2) {
      const nav = ctx.world && ctx.world.nav;
      if (!nav) return p.clone();
      const n = nav.nearestNode(p, 8);
      if (!n) return p.clone();
      const d = Math.hypot(n.position.x - p.x, n.position.z - p.z);
      if (d <= r && Math.abs(n.position.y - p.y) < 1.0) return p.clone().setY(n.position.y);
      return n.position.clone();
    },
    /** Schedule fn after `sec` seconds (beat scoped; frozen while the player is dead). */
    after(sec, fn) { S.timers.push({ t: ctx.time.t + Math.max(0, sec), fn }); },
    /** Beat-scoped event listener. */
    on(type, fn) { S.offs.push(ctx.events.on(type, fn)); },
    /** One-shot trigger listener (beat scoped). Fires next tick if the player is already inside. */
    onTrigger(id, fn, { now = true } = {}) {
      let done = false;
      const fire = () => { if (done) return; done = true; fn(); };
      H.on(EV.TRIGGER_ENTER, (p) => { if (p && p.id === id) fire(); });
      if (now && H.inTrigger(id)) H.after(0, fire);
    },
    /** One-shot zone listener (beat scoped). */
    onZone(zone, fn) {
      let done = false;
      const fire = () => { if (done) return; done = true; fn(); };
      H.on(EV.ZONE_ENTER, (p) => { const z = p && (p.zone && p.zone.id ? p.zone.id : p.zone); if (z === zone) fire(); });
      if (H.zoneOf(ctx.player.position) === zone) H.after(0, fire);
    },
    say(key) { queueLines(LINES[key] || []); },
    sayNow(key) { S.subQ.length = 0; S.subBusyUntil = 0; queueLines(LINES[key] || []); },
    get talking() { return S.subQ.length > 0 || ctx.time.t < S.subBusyUntil; },
    notify(text) { if (ctx.hud && ctx.hud.notify) ctx.hud.notify(text); },
    objective: setObjective,
    progress: setProgress,
    interact: setInteraction,
    clearInteraction() { setInteraction(null); },
    get interaction() { return S.interaction; },
    spawn: spawnEnemy,
    /** list: [type, spawnName|Vector3, opts?][] */
    wave(list, tag) { const out = []; for (const w of list) out.push(spawnEnemy(w[0], w[1], { ...(w[2] || {}), tag: (w[2] && w[2].tag) || tag })); return out; },
    alive(tag) { return ctx.ai ? ctx.ai.aliveCount(tag) : 0; },
    aliveWithPrefix(prefix) { let n = 0; if (ctx.ai) for (const e of ctx.ai.enemies) if (e.alive && e.tag && e.tag.startsWith(prefix)) n++; return n; },
    enemies(filter) { return ctx.ai ? ctx.ai.enemies.filter((e) => e.alive && (!filter || filter(e))) : []; },
    nextBeat: () => advanceBeat(),
    nextStage: () => advanceStage(),
    complete: () => completeMission(),
    fail: (reason) => failMission(reason),
    setDoors(map, instant = false) {
      const d = ctx.world && ctx.world.doors;
      if (!d) return;
      for (const id in map) if (d[id]) d[id].setOpen(map[id], instant);
    },
    /** Mood for lighting / sky / prop fires / music. name: explore | combat | ritual | alarm */
    mood(name, { music = true, snap = false } = {}) {
      const lit = { ritual: 'ritual', alarm: 'alarm' }[name] || 'night';
      if (ctx.lighting && ctx.lighting.setMood) { ctx.lighting.setMood(lit); if (snap && ctx.lighting.snapMood) ctx.lighting.snapMood(); }
      if (ctx.sky && typeof ctx.sky.setMood === 'function') ctx.sky.setMood(lit);
      if (music) H.music(name);
    },
    music(name) { if (ctx.audio && ctx.audio.setMood) ctx.audio.setMood(name); },
    sound(name, position = null, volume = 1) { emit(EV.SOUND, { name, position: position ? position.clone() : null, volume }); },
    flash(pos, color, intensity = 20, distance = 12, duration = 0.35) {
      if (ctx.lighting && ctx.lighting.flash) ctx.lighting.flash(pos.clone(), color instanceof THREE.Color ? color : new THREE.Color(color[0], color[1], color[2]), intensity, distance, duration);
    },
    vfx(name, params) {
      if (ctx.vfx && ctx.vfx.spawn) { try { return ctx.vfx.spawn(name, params); } catch (e) { console.warn('[mission] vfx', name, e); } }
      return false;
    },
    shake(v) { if (ctx.player && ctx.player.addShake) ctx.player.addShake(v); },
    stats,
  };

  // ------------------------------------------------------------------ subtitles (queued, never overlap)
  function queueLines(list) {
    for (const [speaker, text, dur] of list) S.subQ.push({ speaker, text, duration: dur || Math.min(6.5, 1.6 + text.length * 0.075) });
  }
  function pumpSubtitles() {
    if (!S.subQ.length || ctx.time.t < S.subBusyUntil) return;
    const s = S.subQ.shift();
    emit(EV.SUBTITLE, { speaker: s.speaker, text: s.text, duration: s.duration });
    S.subBusyUntil = ctx.time.t + s.duration + 0.3;
  }

  // ------------------------------------------------------------------ objective / prompt
  /** New objective (emits OBJECTIVE -> HUD panel + chime). */
  function setObjective(text, target = null, progress = null) {
    const o = S.objective;
    o.text = text || null;
    o.target = target ? target.clone() : null;
    o.progress = progress;
    emit(EV.OBJECTIVE, { text: o.text, target: o.target ? o.target.clone() : null, progress });
  }
  /** Progress / target refresh for the current objective (HUD API; no OBJECTIVE event, no chime). */
  function setProgress(progress, target) {
    const o = S.objective;
    if (target !== undefined) o.target = target ? target.clone() : null;
    o.progress = progress;
    if (ctx.hud && ctx.hud.objective && o.text) ctx.hud.objective(o.text, o.target, progress);
  }
  function setPrompt(text) {
    if (S.promptShown === text) return;
    S.promptShown = text;
    if (ctx.hud && ctx.hud.prompt) ctx.hud.prompt(text);
  }

  // ------------------------------------------------------------------ interactions (hold F)
  function setInteraction(def) {
    if (!def) { S.interaction = null; setPrompt(null); return; }
    S.interaction = {
      id: def.id, position: def.position.clone(), radius: def.radius || 2.5, height: def.height || 2.5, hold: def.hold || 2.5,
      label: def.label, showProgress: def.showProgress !== false, progress: 0, started: false, inRange: false,
      onStart: def.onStart || null, onDone: def.onDone || null,
    };
  }
  function updateInteraction(dt) {
    const it = S.interaction;
    if (!it) return;
    const p = ctx.player;
    const dx = p.position.x - it.position.x, dz = p.position.z - it.position.z;
    const inRange = p.alive && Math.hypot(dx, dz) < it.radius && Math.abs(p.position.y - it.position.y) < it.height;
    it.inRange = inRange;
    const holding = inRange && ctx.input.held('interact');
    const before = it.progress;
    if (holding) {
      if (!it.started) { it.started = true; emit('mission:interact', { id: it.id, phase: 'start', position: it.position.clone() }); if (it.onStart) it.onStart(); }
      it.progress = Math.min(1, it.progress + dt / it.hold);
    } else it.progress = Math.max(0, it.progress - dt * 0.9);
    setPrompt(inRange ? it.label : null);
    if (it.showProgress && it.progress !== before) setProgress(it.progress > 0.002 ? it.progress : null);
    if (it.progress >= 1) {
      const done = it.onDone;
      emit('mission:interact', { id: it.id, phase: 'complete', position: it.position.clone() });
      setInteraction(null);
      if (it.showProgress) setProgress(null);
      if (done) done();
    }
  }

  // ------------------------------------------------------------------ enemies
  /**
   * Spawn through ctx.ai. pos: world spawn name | Vector3. opts: { yaw, alerted, patrol, tag,
   * offset:[dx,dz], delay, fx:'mist'|'rift'|'door'|null, face:Vector3 }.
   * Pool exhaustion (ai.spawn -> null) queues a retry (1 Hz, up to 40 s).
   */
  function spawnEnemy(type, pos, opts = {}) {
    if (opts.delay) { const o = { ...opts, delay: 0 }; H.after(opts.delay, () => spawnEnemy(type, pos, o)); return null; }
    let p, yaw = opts.yaw;
    if (typeof pos === 'string') {
      const s = H.spawnPoint(pos);
      if (!s) { console.warn(`[mission] unknown spawn "${pos}"`); return null; }
      p = s.position; if (yaw === undefined) yaw = s.yaw;
    } else p = pos.clone();
    if (opts.offset) { p.x += opts.offset[0]; p.z += opts.offset[1]; p = H.navSnap(p); }
    if (opts.face) yaw = Math.atan2(-(opts.face.x - p.x), -(opts.face.z - p.z));
    if (yaw === undefined) yaw = Math.atan2(-(ctx.player.position.x - p.x), -(ctx.player.position.z - p.z));
    if (!ctx.ai || !ctx.ai.spawn) return null;
    if (opts.fx) arrivalFx(opts.fx, p);
    const e = ctx.ai.spawn(type, p, { yaw, alerted: !!opts.alerted, patrol: opts.patrol || undefined, tag: opts.tag || null });
    if (!e) {
      S.pending.push({ type, pos: p, opts: { ...opts, fx: null, yaw }, until: ctx.time.t + 40, next: ctx.time.t + 1 });
      return null;
    }
    stats.spawned++;
    return e;
  }
  function pumpPending() {
    if (!S.pending.length || !ctx.ai) return;
    const t = ctx.time.t;
    for (let i = S.pending.length - 1; i >= 0; i--) {
      const q = S.pending[i];
      if (t > q.until) { S.pending.splice(i, 1); continue; }
      if (t < q.next) continue;
      q.next = t + 1;
      const e = ctx.ai.spawn(q.type, q.pos, { yaw: q.opts.yaw, alerted: !!q.opts.alerted, patrol: q.opts.patrol, tag: q.opts.tag || null });
      if (e) { S.pending.splice(i, 1); stats.spawned++; }
    }
  }
  const C_MIST = new THREE.Color(0.55, 0.75, 1.0), C_EMBER = new THREE.Color(1.0, 0.5, 0.2), C_RIFT = new THREE.Color(0.45, 1.0, 0.55);
  function arrivalFx(kind, p) {
    const up = V(p.x, p.y + 1.0, p.z);
    if (kind === 'mist') {
      H.vfx('dust', { position: V(p.x, p.y + 0.2, p.z), count: 6, albedo: [0.55, 0.62, 0.72], size: 1.4, speed: 0.6 });
      H.vfx('embers', { position: up, count: 18, color: [1.2, 2.2, 4.0], spread: 0.6, speed: 1.2 });
      H.flash(up, C_MIST, 6, 7, 0.5);
    } else if (kind === 'rift') {
      H.vfx('embers', { position: up, count: 16, color: [1.2, 3.6, 1.4], spread: 0.5, speed: 1.6 });
      H.vfx('dust', { position: V(p.x, p.y + 0.15, p.z), count: 4, albedo: [0.3, 0.32, 0.3], size: 1.0 });
      H.flash(up, C_RIFT, 5, 6, 0.35);
    } else if (kind === 'door') {
      H.vfx('dust', { position: V(p.x, p.y + 0.6, p.z), count: 5, size: 1.2 });
      H.flash(up, C_EMBER, 4, 6, 0.25);
    }
  }

  // ------------------------------------------------------------------ stats (player side)
  const running = () => S.state === 'running';
  ctx.events.on(EV.WEAPON_FIRE, (p) => {
    if (!running()) return;
    stats.shots++;
    const d = (p && p.id && ctx.weapons && ctx.weapons.defs && ctx.weapons.defs[p.id]) || {};
    stats.pellets += Math.max(1, p.pellets || d.pellets || 1);
  });
  ctx.events.on(EV.HIT_CONFIRM, () => { if (running()) stats.hits++; });
  ctx.events.on(EV.KILL, (p) => {
    if (!running()) return;
    if (p.killer && (p.killer === ctx.player || p.killer.team === 'player')) { stats.kills++; if (p.headshot) stats.headshots++; }
  });
  ctx.events.on(EV.PLAYER_DAMAGED, (p) => { if (running()) stats.damageTaken += p.amount || 0; });
  ctx.events.on(EV.PLAYER_DEATH, () => {
    if (!running()) return;
    stats.deaths++;
    S.paused = true; S.deadT = ctx.time.t;
    setInteraction(null);
    emit('mission:death', { stage: api.stage, beat: api.beat });
  });

  // ------------------------------------------------------------------ stages / beats
  const script = buildScript(H);   // { stages:{id:[beats]}, stageEnter, checkpointFor, goal, ... }
  const curStage = () => (S.stageIdx >= 0 ? STAGES[S.stageIdx] : null);
  const beatsOf = (i) => script.stages[STAGES[i].id];
  const curBeat = () => (S.stageIdx >= 0 && S.beatIdx >= 0 ? beatsOf(S.stageIdx)[S.beatIdx] : null);

  function dropBeatScope() {
    S.timers.length = 0;
    for (const off of S.offs) off();
    S.offs.length = 0;
    setInteraction(null);
  }

  function enterBeat(i, opts = {}) {
    dropBeatScope();
    S.beatIdx = i;
    S.beatT0 = ctx.time.t;
    const b = curBeat();
    stats.beats.push({ stage: curStage().id, beat: b.id, t: +elapsed().toFixed(2) });
    if (b.checkpoint) {
      const prev = S.checkpoint;
      S.checkpoint = { stage: curStage().id, beat: b.id };
      if (prev && !opts.restart && !opts.skip && (prev.stage !== S.checkpoint.stage || prev.beat !== S.checkpoint.beat)) H.notify(NOTE.saved);
      emit('mission:checkpoint', { ...S.checkpoint });
    }
    emit('mission:beat', { stage: curStage().id, beat: b.id });
    if (b.enter) b.enter(opts);
  }

  function closeStageTime() {
    const prev = curStage();
    if (prev && S.stageStart[prev.id] != null && stats.stageTimes[prev.id] == null) stats.stageTimes[prev.id] = +(ctx.time.t - S.stageStart[prev.id]).toFixed(2);
  }

  function enterStage(i, opts = {}) {
    closeStageTime();
    S.stageIdx = i;
    S.stageT0 = ctx.time.t;
    const st = STAGES[i];
    S.stageStart[st.id] = ctx.time.t;
    emit(EV.MISSION_STAGE, { id: st.id, index: i, title: st.title, subtitle: st.subtitle });
    script.stageEnter(st.id, opts);   // refines moods etc. (after lighting/audio reacted to MISSION_STAGE)
    let bi = 0;
    if (opts.beat) { const k = beatsOf(i).findIndex((b) => b.id === opts.beat); if (k >= 0) bi = k; }
    enterBeat(bi, opts);
  }

  function advanceBeat() {
    const list = beatsOf(S.stageIdx);
    if (S.beatIdx + 1 < list.length) enterBeat(S.beatIdx + 1);
    else advanceStage();
  }
  function advanceStage() {
    if (S.stageIdx + 1 < STAGES.length) enterStage(S.stageIdx + 1);
    else completeMission();
  }

  function completeMission() {
    if (S.state !== 'running') return;
    closeStageTime();
    dropBeatScope();
    S.state = 'complete';
    S.completeT = ctx.time.t;
    const time = elapsed();
    emit(EV.MISSION_COMPLETE, { time, kills: stats.kills });
    if (ctx.hud && ctx.hud.showResults) {
      ctx.hud.showResults({ time, kills: stats.kills, accuracy: stats.pellets > 0 ? Math.min(1, stats.hits / stats.pellets) : 0, headshots: stats.headshots });
    }
    setPrompt(null);
    if (script.onComplete) script.onComplete();
  }

  /** Mission failure (escape timer): fail banner, then restart from the checkpoint. */
  function failMission(reason) {
    if (S.state !== 'running' || S.failing) return;
    S.failing = true;
    dropBeatScope();
    emit(EV.MISSION_FAIL, { reason });
    S.failRestartT = ctx.time.t + 4.5;
  }

  // ------------------------------------------------------------------ reset to a checkpoint / skip
  function resetWorldTo(stageId, beatId) {
    if (ctx.ai && ctx.ai.clear) ctx.ai.clear();
    if (ctx.spells && ctx.spells.clear) ctx.spells.clear();
    if (ctx.physics && ctx.physics.clearRagdolls) ctx.physics.clearRagdolls();
    S.pending.length = 0;
    S.subQ.length = 0; S.subBusyUntil = 0;
    const cp = script.checkpointFor(stageId, beatId);
    const p = ctx.player;
    if (cp) {
      if (p.respawn && !p.alive) p.respawn(cp.position.clone(), cp.yaw, cp.pitch || 0);
      else if (p.respawn) { p.respawn(cp.position.clone(), cp.yaw, cp.pitch || 0); }
      else p.teleport(cp.position.clone(), cp.yaw, cp.pitch || 0);
    }
    if (ctx.weapons) {
      if (ctx.weapons.refill) ctx.weapons.refill();
      if (ctx.weapons.equip && ctx.weapons.current && ctx.weapons.current.id !== 'firefly') ctx.weapons.equip('firefly', { instant: true });
    }
    script.resetWorld(stageId, beatId);
  }

  function restartFromCheckpoint() {
    if (S.state === 'idle' || S.state === 'complete') {
      const st = ctx.world.playerStart;
      if (!ctx.player.alive && st) ctx.player.respawn(st.position.clone(), st.yaw || 0, st.pitch || 0);
      return false;
    }
    const cp = S.checkpoint || { stage: STAGES[Math.max(0, S.stageIdx)].id, beat: null };
    const si = STAGES.findIndex((s) => s.id === cp.stage);
    stats.restarts++;
    S.state = 'running';
    S.paused = false; S.deadT = null; S.failing = false; S.failRestartT = null;
    dropBeatScope();
    resetWorldTo(cp.stage, cp.beat);
    S.stageIdx = si; S.stageT0 = ctx.time.t;
    if (S.stageStart[cp.stage] == null) S.stageStart[cp.stage] = ctx.time.t;
    script.stageEnter(cp.stage, { restart: true });
    const bi = Math.max(0, beatsOf(si).findIndex((b) => b.id === cp.beat));
    H.notify(NOTE.checkpoint);
    emit('mission:restart', { ...cp });
    enterBeat(bi, { restart: true });
    H.say('restart');
    return true;
  }

  /**
   * Jump to a stage at its checkpoint (shots / playtests / dev).
   * opts: { beat, at (seconds into a timed beat: ritual, escape timer), keepPlayer }.
   */
  function skipTo(stageId, opts = {}) {
    const si = STAGES.findIndex((s) => s.id === stageId);
    if (si < 0) throw new Error(`mission: unknown stage "${stageId}"`);
    if (S.t0 == null) S.t0 = ctx.time.t;
    S.state = 'running';
    S.paused = false; S.deadT = null; S.failing = false; S.failRestartT = null; S.completeT = null;
    dropBeatScope();
    const beats = beatsOf(si);
    const beatId = opts.beat || beats[0].id;
    const cpBeat = beats.find((b) => b.id === beatId && b.checkpoint) ? beatId : (beats.find((b) => b.checkpoint) || beats[0]).id;
    S.checkpoint = { stage: stageId, beat: cpBeat };
    if (!opts.keepPlayer) resetWorldTo(stageId, beatId);
    else { if (ctx.ai && ctx.ai.clear) ctx.ai.clear(); S.pending.length = 0; script.resetWorld(stageId, beatId); }
    S.stageIdx = -1;
    enterStage(si, { beat: beatId, at: opts.at, skip: true });
  }

  function start() {
    // boot hook (Game.boot calls every system's start()) — never starts the mission
    if (ctx.game && ctx.game.status === 'booting') { if (script.boot) script.boot(); return; }
    if (S.state === 'running') return;
    for (const k of Object.keys(stats)) if (typeof stats[k] === 'number') stats[k] = 0;
    stats.beats.length = 0;
    for (const k of Object.keys(stats.stageTimes)) delete stats.stageTimes[k];
    S.t0 = ctx.time.t; S.debugElapsed = 0;
    skipTo('infiltrate');
  }

  const elapsed = () => (S.t0 == null ? 0 : (S.completeT ?? ctx.time.t) - S.t0 + S.debugElapsed);

  // flags.mission + menus: the title screen click ('hud:start') begins the mission
  ctx.events.on('hud:start', () => { if (ctx.flags.mission && S.state === 'idle') S.autoStart = true; });

  // ------------------------------------------------------------------ API
  const api = {
    name: 'mission',
    stages: STAGES.map((s) => ({ ...s })),
    get stage() { const s = curStage(); return s ? s.id : null; },
    get stageIndex() { return S.stageIdx; },
    get beat() { const b = curBeat(); return b ? b.id : null; },
    get state() { return S.state; },
    get checkpoint() { return S.checkpoint ? { ...S.checkpoint } : null; },
    get objective() { return { ...S.objective, target: S.objective.target ? S.objective.target.clone() : null }; },
    get interaction() {
      const it = S.interaction;
      return it ? { id: it.id, position: it.position.clone(), radius: it.radius, hold: it.hold, progress: it.progress, inRange: it.inRange, label: it.label } : null;
    },
    get elapsed() { return elapsed(); },
    get ritual01() { return script.ritual01 ? script.ritual01() : 0; },
    get timeLeft() { return script.timeLeft ? script.timeLeft() : null; },
    get paused() { return S.paused; },
    stats,
    start,
    skipTo,
    restartFromCheckpoint,
    /** Autopilot hint: { position, radius, mode:'push'|'hold'|'interact', interact? } (bot.js). */
    goal() { return script.goal ? script.goal() : null; },
    /** Shot helper: pretend the mission has been running (results screen numbers). */
    debugStats(o = {}) {
      if (o.elapsed != null) S.debugElapsed = o.elapsed - (S.t0 == null ? 0 : (S.completeT ?? ctx.time.t) - S.t0);
      for (const k of ['kills', 'headshots', 'shots', 'pellets', 'hits', 'deaths']) if (o[k] != null) stats[k] = o[k];
    },
    debug() {
      return {
        state: S.state, stage: api.stage, beat: api.beat, checkpoint: api.checkpoint, paused: S.paused,
        elapsed: +elapsed().toFixed(2), objective: S.objective.text, interaction: api.interaction,
        ritual01: +api.ritual01.toFixed(3), timeLeft: api.timeLeft, pending: S.pending.length, timers: S.timers.length,
        script: script.debug ? script.debug() : null,
      };
    },
    update(dt) {
      if (S.state === 'idle') {
        if (ctx.flags.mission && (S.autoStart || !ctx.flags.menus)) { S.autoStart = false; start(); }
        return;
      }
      if (S.state !== 'running') { if (script.update) script.update(dt, true); return; }
      const t = ctx.time.t;
      if (S.failing) {
        if (S.failRestartT != null && t >= S.failRestartT) restartFromCheckpoint();
        return;
      }
      if (S.paused) {
        // dead: the HUD death screen restarts (menus on); otherwise restart ourselves
        if (!ctx.player.alive && !ctx.flags.menus && S.deadT != null && t - S.deadT > 3.5) restartFromCheckpoint();
        else if (ctx.player.alive) { S.paused = false; S.deadT = null; }   // respawned by someone else
        return;
      }
      if (S.timers.length) {
        const due = [];
        for (let i = S.timers.length - 1; i >= 0; i--) if (S.timers[i].t <= t) { due.push(S.timers[i]); S.timers.splice(i, 1); }
        due.sort((a, b) => a.t - b.t);
        const beatAtStart = S.beatIdx, stageAtStart = S.stageIdx;
        for (const d of due) {
          d.fn();
          if (S.state !== 'running' || S.paused || S.beatIdx !== beatAtStart || S.stageIdx !== stageAtStart) break;
        }
      }
      if (S.state !== 'running') return;
      pumpPending();
      updateInteraction(dt);
      const b = curBeat();
      if (b && b.update) b.update(dt);
      if (script.update) script.update(dt, false);
      pumpSubtitles();
    },
    preRender(dt) { if (script.preRender) script.preRender(dt); },
  };

  // scene objects that must exist before the engine prewarm (pedestal, etc.)
  if (script.build) script.build();
  void rng; void clamp;
  return api;
}
