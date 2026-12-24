// OWNER: audio. Fully procedural WebAudio sound design + mix for 잿빛 첨탑.
// Contract: ARCHITECTURE.md §3.audio. Design notes, sound list, added API: ./NOTES.md.
//
//   play(name, { position?, volume?, pitch?, loop?, pan?, follow?, fadeIn? }) -> handle | null
//   listSounds() -> string[]
//   async renderOffline(name, { variation? }) -> { sampleRate: 48000, channels: [L, R] }
//   setMood(name)  'explore'|'combat'|'ritual'|'alarm'|'victory'|'death'|'silent'
//                  (aliases: 'night', 'infiltrate', 'defend', 'escape', 'fail', 'complete')
//
// Mode safety: the realtime AudioContext exists ONLY in play mode, only while
// ctx.flags.audio is true, and only after a user gesture (pointer/key/menu
// start). In capture / playtest / audio modes cues are counted in `stats` and
// dropped; the offline renderer (OfflineAudioContext) works in every mode.

import { SOUNDS, CATEGORY_ORDER } from './sounds/index.js';
import { bakeChannels, bakePreview, BakeCache } from './bake.js';
import { AudioEngine } from './engine.js';
import { irBufferFor } from './dsp.js';
import { Music } from './music.js';
import { Director } from './director.js';

const OFFLINE_RATE = 48000;
const GESTURES = ['pointerdown', 'mousedown', 'keydown', 'touchend'];
// background bake order (play mode): what the first seconds of play need first
const PREBAKE = [
  ['wpn_firefly_fire', 'wpn_starlance_fire', 'wpn_hailstone_fire', 'wpn_equip', 'wpn_dry', 'wpn_ads_in', 'wpn_ads_out', 'ui_hitmarker', 'ui_headshot', 'ui_kill'],
  ['fs_stone_walk', 'fs_stone_sprint', 'fs_stone_crouch', 'mv_jump', 'mv_land_soft', 'mv_land_hard', 'mv_slide', 'mv_mantle', 'imp_stone', 'imp_flesh', 'imp_ethereal'],
  ['amb_wind', 'amb_torch', 'mus_bed'],
  null, // everything else, catalogue order
];
// duel boots: the duel's own sounds first, then what its hall and legs need; wands and other enemies are never heard there
const PREBAKE_DUEL = [
  // what can be heard in the first second of a fight: the loading screen waits for these
  ['duel_slash1', 'duel_dash', 'duel_guard', 'duel_ring_open', 'duel_slash2', 'duel_thrust', 'duel_crescent', 'duel_hit', 'duel_hit_heavy', 'duel_hit_thrust', 'duel_hit_light', 'duel_tether_cast', 'duel_charge', 'duel_quickshot', 'duel_quick_hit', 'duel_foe_flinch', 'duel_foe_step', 'fs_stone_walk'],
  Object.keys(SOUNDS).filter((n) => n.startsWith('duel_')),
  ['fs_stone_walk', 'fs_stone_sprint', 'mus_combat', 'mus_bed', 'mv_jump', 'mv_land_soft', 'mv_land_hard', 'mv_slide', 'pl_heartbeat', 'pl_death', 'mus_fail', 'amb_library', 'amb_torch'],
];

export default function createAudio(ctx) {
  const live = ctx.mode === 'play';
  const warn = (m) => { if (live) console.warn(`audio: ${m}`); };
  const cache = live ? new BakeCache(SOUNDS, { sampleRate: OFFLINE_RATE, warn }) : null;
  let engine = null, music = null, gestureSeen = false, disposed = false, resuming = false;
  const listener = { position: { x: 0, y: 1.6, z: 0 }, forward: { x: 0, y: 0, z: -1 }, up: { x: 0, y: 1, z: 0 } };

  const director = new Director(ctx, SOUNDS, () => engine, () => music);
  director.subscribe();

  // ---------------------------------------------------------------- engine
  const canRun = () => live && !!ctx.flags.audio && !disposed;

  /** The seeded choice, or any variation that is ready: a cue is never late because its third take still bakes. */
  function bakedVariation(name, def) {
    const v = director.pickVariation(name, def);
    if (!cache.has(name, v)) for (let k = 0; k < (def.vars || 1); k++) if (cache.has(name, k)) return k;
    return v;
  }

  /** Create (first time) and resume the realtime context. Call from a user gesture. */
  function unlock() {
    if (!canRun()) return false;
    gestureSeen = true;
    if (!engine) {
      try {
        engine = new AudioEngine(SOUNDS, cache, { pickVariation: bakedVariation, occluded, warn });
        music = new Music(engine);
        music.setMood(director.mood);
        director.onEngineStart();
      } catch (e) { warn(`engine start failed: ${e && e.message}`); engine = null; music = null; return false; }
    }
    engine.resume();
    return true;
  }
  function onGesture() { if (canRun() && (!engine || !engine.running)) unlock(); }
  if (live && typeof window !== 'undefined') {
    for (const t of GESTURES) window.addEventListener(t, onGesture, { capture: true });
    ctx.events.on('hud:start', onGesture);
  }
  ctx.events.on(ctx.EV.GAME_PAUSE, () => { if (engine) engine.setPaused(true); });
  ctx.events.on(ctx.EV.GAME_RESUME, () => { if (engine) engine.setPaused(false); });

  // occlusion: physics line of sight from the listener to the source
  let _a = null, _b = null;
  function occluded(pos) {
    const ph = ctx.physics;
    if (!ph || !ph.lineOfSight || !pos) return false;
    if (!_a) { const V = ctx.player && ctx.player.eye && ctx.player.eye.constructor; if (!V) return false; _a = new V(); _b = new V(); }
    _a.set(listener.position.x, listener.position.y, listener.position.z);
    _b.set(pos.x, pos.y + 0.25, pos.z);
    if (_a.distanceToSquared(_b) < 0.36) return false;
    try { return !ph.lineOfSight(_a, _b); } catch (e) { return false; }
  }

  director.occluded = occluded;

  /** Resolves when the first group is there. */
  function startPrebake() {
    if (!cache || !ctx.flags.audio) return null;
    // pass 1: one variation of everything (priority groups first); pass 2: the rest
    const seen = new Set(), first = [], pass1 = [];
    let prio = -1;
    for (const group of ctx.duelBoot ? PREBAKE_DUEL : PREBAKE) {
      const names = (group || listSounds()).filter((n) => !seen.has(n) && SOUNDS[n] && (ctx.duelBoot || !n.startsWith('duel_')));
      names.forEach((n) => seen.add(n));
      for (const n of names) for (let v = 0; v < (SOUNDS[n].early || 1); v++) { const b = cache.bake(n, v, prio).catch(() => {}); pass1.push(b); if (prio === -1) first.push(b); }
      prio--;
    }
    for (const n of seen) for (let v = 1; v < (SOUNDS[n].vars || 1); v++) cache.bake(n, v, prio).catch(() => {});
    if (!ctx.duelBoot) return null;
    // many side by side while the screen is still loading, a few on the title, one from then on
    let ready = false, whole = false;
    const lanes = () => cache.setLanes(!ready ? 6 : whole ? 1 : 3);
    lanes();
    ctx.events.once(ctx.EV.GAME_READY, () => { ready = true; lanes(); });
    Promise.all(pass1).then(() => { whole = true; lanes(); });
    return Promise.all(first);
  }

  function updateListener() {
    const cam = ctx.render && ctx.render.camera;
    if (cam && cam.matrixWorld) {
      const e = cam.matrixWorld.elements;   // player.preRender already refreshed it
      listener.position.x = e[12]; listener.position.y = e[13]; listener.position.z = e[14];
      listener.forward.x = -e[8]; listener.forward.y = -e[9]; listener.forward.z = -e[10];
      listener.up.x = e[4]; listener.up.y = e[5]; listener.up.z = e[6];
    } else if (ctx.player && ctx.player.eye) {
      const p = ctx.player.eye, yaw = ctx.player.yaw || 0;
      listener.position.x = p.x; listener.position.y = p.y; listener.position.z = p.z;
      listener.forward.x = -Math.sin(yaw); listener.forward.y = 0; listener.forward.z = -Math.cos(yaw);
    }
  }

  function listSounds() {
    const rank = (n) => { const i = CATEGORY_ORDER.indexOf(SOUNDS[n].cat); return i < 0 ? 99 : i; };
    return Object.keys(SOUNDS).map((n, i) => [n, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map((x) => x[0]);
  }

  return {
    name: 'audio',
    sounds: SOUNDS,
    /** cue counters, all modes: { requested, played, byName, recent[], unknown[], errors[] } */
    stats: director.stats,
    director,

    play(name, opts = {}) { return director.cue(name, opts); },
    stop(handle, fade = 0.1) { if (handle && handle.stop) handle.stop(fade); },
    listSounds,
    describe(name) { const d = SOUNDS[name]; return d ? { name, cat: d.cat, bus: d.bus, dur: d.dur, vars: d.vars || 1, loop: !!d.loop, desc: d.desc || '' } : null; },

    async renderOffline(name, opts = {}) {
      const def = SOUNDS[name];
      if (!def) throw new Error(`audio: unknown sound "${name}"`);
      const ch = opts.variation != null ? await bakeChannels(name, def, opts.variation, OFFLINE_RATE) : await bakePreview(name, def, OFFLINE_RATE);
      return { sampleRate: OFFLINE_RATE, channels: ch.length === 1 ? [ch[0], ch[0].slice()] : ch };
    },

    setMood(name) { director.setMood(name); },
    get mood() { return director.mood; },
    get zone() { return director.zone ? director.zone.id : null; },
    get reverb() { return director.reverb; },
    /** Is this variation rendered already? (play mode only) */
    baked(name, v = 0) { return !!cache && cache.has(name, v); },
    /** true once the realtime context is running (play mode only). */
    get ready() { return !!(engine && engine.running); },
    get context() { return engine ? engine.ac : null; },
    unlock,
    /** Options hook: bus = 'master'|'sfx'|'music'|'ambience'|'ui', linear gain multiplier. */
    setVolume(bus, v) {
      if (!engine) return;
      if (bus === 'master') engine.master.gain.setTargetAtTime(Math.max(0, v), engine.now, 0.05);
      else engine.setBusLevel(bus, Math.max(0, v));
    },
    debug() {
      return {
        mode: ctx.mode, flag: !!ctx.flags.audio, gestureSeen, engine: !!engine, state: engine ? engine.ac.state : 'none',
        voices: engine ? engine.activeVoices() : 0, baked: cache ? cache.buffers.size : 0, bakeQueue: cache ? cache.queue.length : 0,
        mood: director.mood, intensity: +director.intensity.toFixed(2), zone: director.zone && director.zone.id, reverb: director.reverb,
        lowHealth: +director.lowHealth.toFixed(2), requested: director.stats.requested, errors: director.stats.errors.slice(),
      };
    },

    start() {
      if (live && ctx.duelBoot) {        // behind the loading screen, which waits (3 s at most) for the first group
        const first = startPrebake();
        irBufferFor('hall', OFFLINE_RATE);
        return Promise.race([first, new Promise((r) => setTimeout(r, 3000))]);
      }
      if (live) ctx.events.once(ctx.EV.GAME_READY, () => setTimeout(startPrebake, 50));
    },
    update() { director.update(); },
    preRender() {
      if (director.tape) { updateListener(); director.tape.frame(listener); }
      if (!engine) return;
      if (!ctx.flags.audio) { if (engine.running) engine.suspend(); return; }
      if (!engine.running) {
        if (gestureSeen && engine.ac.state === 'suspended' && !resuming) { resuming = true; engine.resume().finally(() => { resuming = false; }); }
        return;
      }
      updateListener();
      engine.update(listener);
      if (music) music.update();
    },
    dispose() {
      disposed = true;
      if (typeof window !== 'undefined') for (const t of GESTURES) window.removeEventListener(t, onGesture, { capture: true });
      if (engine) engine.close();
      engine = null; music = null;
    },
  };
}
