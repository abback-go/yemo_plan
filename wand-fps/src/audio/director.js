// Game-side sound logic (owner: audio): turns §4 events and polled game state
// into cues. Runs in EVERY mode on the simulation clock (ctx.time) and seeded
// streams (ctx.rng('audio'), ctx.rng('audio:amb')). When no realtime engine
// exists (capture / playtest / audio modes, flags.audio off, or before the
// first user gesture) cues are only counted in `stats` — nothing is created
// and nothing throws.

import { normMood } from './music.js';

const FOOT_SURFACE = { stone: 'stone', rock: 'stone', metal: 'stone', glass: 'stone', wood: 'wood', paper: 'wood', grass: 'grass', dirt: 'grass', cloth: 'grass', water: 'grass' };
const IMPACT_SURFACE = { stone: 'imp_stone', rock: 'imp_stone', wood: 'imp_wood', paper: 'imp_wood', metal: 'imp_metal', glass: 'imp_glass', ethereal: 'imp_ethereal', flesh: 'imp_flesh', grass: 'imp_soft', dirt: 'imp_soft', cloth: 'imp_soft', water: 'imp_water' };
const ENEMY_IMPACT = { sentinel: 'imp_stone', wraith: 'imp_ethereal', battlemage: 'imp_flesh' };
const WEAPON_FIRE = { firefly: 'wpn_firefly_fire', starlance: 'wpn_starlance_fire', hailstone: 'wpn_hailstone_fire' };
const IMPACT_GAIN = { firefly_bolt: 0.8, starlance_bolt: 1.15, hail_shard: 0.55, mage_bolt: 0.9, wraith_bolt: 0.8, sentinel_shard: 1, shockwave_orb: 1, mage_orb: 1 };
const TORCH_TYPES = new Set(['torch', 'brazier', 'sconce', 'lantern']);

// Ambience presets per zone reverb type (garth = the cloister's open garden).
// beds: looping 2D layers {name: volume}; emitters: spatial one-shots around the listener.
const AMBIENCE = {
  open: {
    beds: { amb_wind: 1 },
    emitters: [
      { name: 'amb_owl', every: [14, 32], dist: [18, 40], up: [4, 14], vol: 0.9 },
      { name: 'amb_bells', every: [45, 90], fixed: { x: 0, y: 40, z: -160 }, vol: 1 },
    ],
  },
  garth: {
    beds: { amb_crickets: 1, amb_wind: 0.45 },
    emitters: [
      { name: 'amb_owl', every: [16, 36], dist: [14, 30], up: [5, 12], vol: 0.8 },
      { name: 'amb_bells', every: [60, 110], fixed: { x: 0, y: 40, z: -160 }, vol: 0.8 },
    ],
  },
  arcade: {
    beds: { amb_crickets: 0.55, amb_wind: 0.5 },
    emitters: [
      { name: 'amb_owl', every: [20, 40], dist: [14, 30], up: [5, 12], vol: 0.6 },
      { name: 'amb_drip', every: [6, 14], dist: [3, 9], up: [-1, 1.5], vol: 0.6 },
    ],
  },
  hall: {
    beds: { amb_library: 1, amb_wind: 0.18 },
    emitters: [
      { name: 'amb_creak', every: [5, 13], dist: [6, 22], up: [1, 12], vol: 1 },
      { name: 'amb_bells', every: [70, 130], fixed: { x: 0, y: 40, z: -160 }, vol: 0.45 },
    ],
  },
  passage: {
    beds: { amb_draft: 1 },
    emitters: [
      { name: 'amb_drip', every: [3, 8], dist: [2, 7], up: [-1, 2], vol: 0.9 },
      { name: 'amb_creak', every: [12, 25], dist: [4, 10], up: [0, 3], vol: 0.6 },
    ],
  },
};

export class Director {
  constructor(ctx, sounds, getEngine, getMusic) {
    this.ctx = ctx;
    this.sounds = sounds;
    this.getEngine = getEngine;
    this.getMusic = getMusic;
    this.rng = ctx.rng('audio');
    this.ambRng = ctx.rng('audio:amb');
    this.stats = { requested: 0, played: 0, byName: {}, recent: [], unknown: [], errors: [] };
    this.lastVar = new Map();
    this.rate = new Map();          // rate limit key -> sim time
    this.handles = {};              // persistent loops: reload, ward, slide, beds...
    this.beds = new Map();          // name -> {handle, vol}
    this.torches = new Map();       // anchor id -> handle
    this.enemyState = new Map();    // enemy id -> {x, z, acc, loop}
    this.projectiles = [];          // enemy projectiles for fly-by tests
    this.zone = null; this.zonePreset = 'open'; this.reverb = 'open';
    this.mood = 'explore'; this.moodLocked = false;
    this.intensity = 0; this.lastCombat = -1e9;
    this.nextHeart = 0; this.lowHealth = 0;
    this.emitterT = new Map();
    this.wardActive = false; this.wardT = 0;
    this._tick = 0;
    this.mute = null;               // Set of event names whose built-in reactions stay silent (duel mode)
    this.tape = null;               // recording: see startTape()
  }

  // ------------------------------------------------------------- cue
  cue(name, opts = {}) {
    const st = this.stats;
    st.requested++;
    st.byName[name] = (st.byName[name] || 0) + 1;
    st.recent.push({ name, t: +this.ctx.time.t.toFixed(3) });
    if (st.recent.length > 64) st.recent.shift();
    if (!this.sounds[name]) { if (st.unknown.length < 16) st.unknown.push(name); return null; }
    const rec = this.tape ? this.record(name, opts) : null;
    const e = this.getEngine();
    if (!e) return rec;
    st.played++;
    return e.play(name, opts);
  }

  // ------------------------------------------------------------- tape (offline soundtrack of a deterministic run)
  /**
   * Record every cue from now on, in any mode. Entry: { t (s of real time since the tape
   * started), name, variation, volume, pitch, pan, send, bus, loop, fadeIn, position:{x,y,z}|null,
   * track:[[t,x,y,z]] (followed / moved voices), env:[[t, volume, tau]], stop:{ t, fade }|null }.
   * cue() then returns a handle with the engine's methods even when no engine runs.
   */
  startTape() { this.tape = { t0: this.ctx.time.tick, events: [], moving: [] }; return this.tape; }
  stopTape() { const tp = this.tape; this.tape = null; return tp; }
  record(name, o) {
    const tape = this.tape, time = this.ctx.time;
    const now = () => (time.tick - tape.t0) / 120;
    const P = (p) => (p ? { x: p.x, y: p.y, z: p.z } : null);
    const ev = {
      t: now(), name, variation: o.variation != null ? o.variation : this.pickVariation(name, this.sounds[name]),
      volume: o.volume != null ? o.volume : 1, pitch: o.pitch || 1, pan: o.pan || 0, send: o.send != null ? o.send : null, bus: o.bus || null,
      loop: !!(o.loop || this.sounds[name].loop), fadeIn: o.fadeIn || 0, position: P(o.position || (o.follow && o.follow())), track: [], env: [], stop: null,
    };
    tape.events.push(ev);
    const h = {
      name, alive: true, started: true, position: ev.position, follow: o.follow || null,
      stop(fade = 0.05) { if (!h.alive) return; h.alive = false; ev.stop = { t: now(), fade }; },
      setVolume(x, tau = 0.05) { if (h.alive) ev.env.push([now(), x, tau]); },
      setPosition(p) { if (h.alive) ev.track.push([now(), p.x, p.y, p.z]); },
    };
    if (h.follow) tape.moving.push(h);
    return h;
  }
  sampleTape() {
    for (const h of this.tape.moving) if (h.alive) { const p = h.follow(); if (p) h.setPosition(p); }
  }
  limit(key, seconds) {
    const t = this.ctx.time.t, last = this.rate.get(key);
    if (last != null && t - last < seconds) return false;
    this.rate.set(key, t);
    return true;
  }
  /** Variation picker for the engine: seeded, never the same twice in a row. */
  pickVariation(name, def) {
    const n = def.vars || 1;
    if (n <= 1) return 0;
    const last = this.lastVar.get(name);
    let v = this.rng.int(0, n - 1);
    if (v === last) v = (v + 1 + this.rng.int(0, n - 2)) % n;
    this.lastVar.set(name, v);
    return v;
  }
  jitter(p) { return 1 + this.rng.float(-p, p); }

  // ------------------------------------------------------------- events
  subscribe() {
    const { events, EV } = this.ctx;
    const on = (type, fn) => events.on(type, (p) => { if (!this.mute || !this.mute.has(type)) this.guard(type, fn, p || {}); });
    on(EV.PLAYER_FOOTSTEP, (p) => this.onFootstep(p));
    on(EV.PLAYER_JUMP, () => this.cue('mv_jump', { volume: this.jitter(0.1) }));
    on(EV.PLAYER_LAND, (p) => this.onLand(p));
    on(EV.PLAYER_SLIDE, (p) => this.onSlide(p));
    on(EV.PLAYER_MANTLE, (p) => this.cue('mv_mantle', { volume: Math.min(1.1, 0.75 + 0.2 * (p.height || 1)) }));
    on(EV.PLAYER_DAMAGED, (p) => this.onDamaged(p));
    on(EV.PLAYER_DEATH, () => this.onDeath());
    on(EV.PLAYER_RESPAWN, () => this.onRespawn());
    on(EV.WEAPON_EQUIP, () => { if (this.limit('equip', 0.15)) this.cue('wpn_equip'); });
    on(EV.WEAPON_FIRE, (p) => this.onFire(p));
    on(EV.WEAPON_DRY, () => { if (this.limit('dry', 0.12)) this.cue('wpn_dry'); });
    on(EV.WEAPON_RELOAD, (p) => this.onReload(p));
    on(EV.WEAPON_ADS, (p) => { if (this.limit('ads', 0.08)) this.cue(p.active ? 'wpn_ads_in' : 'wpn_ads_out'); });
    on(EV.EQUIP_USE, (p) => this.onEquip(p));
    on(EV.EQUIP_READY, () => { if (this.limit('ready', 0.3)) this.cue('ui_ready'); });
    on(EV.SPELL_CAST, (p) => this.onSpellCast(p));
    on(EV.SPELL_IMPACT, (p) => this.onImpact(p));
    on(EV.EXPLOSION, (p) => this.onExplosion(p));
    on(EV.DAMAGE, (p) => this.onDamage(p));
    on(EV.HIT_CONFIRM, (p) => this.onHitConfirm(p));
    on(EV.KILL, (p) => this.onKill(p));
    on(EV.ENEMY_SPAWN, (p) => this.onEnemySpawn(p));
    on(EV.ENEMY_ALERT, (p) => this.onEnemyAlert(p));
    on(EV.ENEMY_CAST, (p) => this.onEnemyCast(p));
    on(EV.ENEMY_DEATH, (p) => this.onEnemyDeath(p));
    on(EV.ZONE_ENTER, (p) => { this.zoneEvents = true; this.applyZone(p.zone); });
    on(EV.MISSION_STAGE, (p) => this.onStage(p));
    on(EV.OBJECTIVE, () => { if (this.limit('objective', 2)) this.cue('ui_objective'); });
    on(EV.MISSION_COMPLETE, () => this.onComplete());
    on(EV.MISSION_FAIL, () => this.onFail());
    on(EV.SUBTITLE, (p) => this.onSubtitle(p));
    on(EV.SOUND, (p) => { if (p.name) this.cue(p.name, { position: p.position, volume: p.volume, pitch: p.pitch }); });
    on('physics:impact', (p) => this.onBodyImpact(p));
  }
  guard(type, fn, p) {
    try { fn(p); } catch (err) {
      const msg = `audio: ${type} handler: ${err && err.message}`;
      if (this.stats.errors.length < 16) this.stats.errors.push(msg);
      if (this.ctx.mode === 'play') console.warn(msg);
    }
  }

  // ---- player
  onFootstep(p) {
    const surf = FOOT_SURFACE[p.surface] || 'stone';
    const pl = this.ctx.player || {};
    const gait = p.crouched ? 'crouch' : (p.sprinting || (p.speed || 0) > 5.6) ? 'sprint' : 'walk';
    const sp = p.speed || 4;
    const vol = gait === 'crouch' ? 0.8 + 0.1 * Math.min(1, sp / 2.6) : 0.8 + 0.2 * Math.min(1, sp / (gait === 'sprint' ? 6.6 : 4.6));
    this.cue(`fs_${surf}_${gait}`, { volume: vol * this.jitter(0.08), pitch: this.jitter(0.03), pan: p.foot === 'left' ? -0.12 : p.foot === 'right' ? 0.12 : 0 });
    if (p.surface === 'water' && this.limit('splash', 0.2)) this.cue('imp_water', { volume: 0.35 });
    void pl;
  }
  onLand(p) {
    const v = p.impactSpeed || 0;
    const surf = FOOT_SURFACE[p.surface] || 'stone';
    if (v > 6.5) this.cue('mv_land_hard', { volume: Math.min(1.2, 0.7 + v / 20) });
    else this.cue('mv_land_soft', { volume: Math.min(1, 0.45 + v / 9) });
    this.cue(`fs_${surf}_walk`, { volume: 0.55 + Math.min(0.4, v / 15), pitch: 0.92 });
  }
  onSlide(p) {
    if (p.start) {
      if (this.handles.slide) this.handles.slide.stop(0.05);
      this.handles.slide = this.cue('mv_slide');
    } else if (this.handles.slide) { this.handles.slide.stop(0.18); this.handles.slide = null; }
  }
  onDamaged(p) {
    const pl = this.ctx.player;
    let pan = 0;
    if (p.sourcePosition && pl && pl.position) {
      const dx = p.sourcePosition.x - pl.position.x, dz = p.sourcePosition.z - pl.position.z;
      const ang = Math.atan2(-dx, -dz) - (pl.yaw || 0);   // 0 = ahead, +left
      pan = Math.max(-0.7, Math.min(0.7, -Math.sin(ang) * 0.7));
    }
    if (this.limit('hurt', 0.22)) this.cue('pl_hurt', { volume: Math.min(1.1, 0.6 + (p.amount || 10) / 50), pan });
    this.markCombat();
  }
  onDeath() {
    this.cue('pl_death');
    this.stopLoop('reload'); this.stopLoop('ward'); this.stopLoop('slide');
    this.setMood('death', true);
    const m = this.getMusic(); if (m) m.cue('mus_fail');
  }
  onRespawn() {
    this.moodLocked = false;
    this.setMood(this.stageMood || 'explore');
    const e = this.getEngine(); if (e) { e.concussUntil = 0; e.setLowHealth(0); }
  }

  // ---- weapons
  onFire(p) {
    const name = WEAPON_FIRE[p.id] || 'wpn_firefly_fire';
    this.cue(name, { volume: p.ads ? 0.97 : 1, pitch: this.jitter(0.015) });
    const e = this.getEngine();
    if (e) e.duck(p.id === 'firefly' ? 2.5 : 4.5, 0.06, p.id === 'firefly' ? 0.25 : 0.5);
    if (p.maxCharges && p.charges != null && p.charges > 0 && p.charges / p.maxCharges <= 0.2 && this.limit('lowcharge', 0.6)) this.cue('wpn_low_charge');
    this.markCombat();
  }
  onReload(p) {
    if (p.phase === 'start') {
      this.cue('wpn_reload_start');
      this.stopLoop('reload');
      this.handles.reload = this.cue('wpn_reload_loop', { fadeIn: 0.35, loop: true });
    } else if (p.phase === 'end') {
      this.stopLoop('reload', 0.08);
      this.cue('wpn_reload_end');
    } else {
      this.stopLoop('reload', 0.1);
      this.cue('wpn_reload_cancel');
    }
  }
  onEquip(p) {
    if (p.kind === 'shockwave') this.cue('eq_throw');
    else if (p.kind === 'ward') {
      this.cue('eq_ward_up');
      this.stopLoop('ward');
      this.handles.ward = this.cue('eq_ward_loop', { fadeIn: 0.4, loop: true });
      this.wardActive = true; this.wardT = this.ctx.time.t;
    } else if (p.kind === 'blink') this.cue('eq_blink');
  }
  stopLoop(key, fade = 0.12) { const h = this.handles[key]; if (h) { h.stop(fade); this.handles[key] = null; } }

  // ---- spells & combat
  onSpellCast(p) {
    if (p.team === 'player') return;
    const pr = p.projectile;
    if (pr && this.projectiles.length < 24) this.projectiles.push({ pr, best: 1e9, done: false });
  }
  onImpact(p) {
    if (!p.position) return;
    const pl = this.ctx.player;
    if (p.target && p.target === pl) return;              // player hurt covers it
    const ward = p.surface === 'ward' || p.ward || (p.target && p.target.kind === 'ward');
    if (ward) { this.cue('eq_ward_hit', { volume: 0.9 }); this.markCombat(); return; }
    let name = null;
    if (p.target && p.target.type) name = ENEMY_IMPACT[p.target.type];
    if (!name) name = IMPACT_SURFACE[p.surface] || 'imp_stone';
    const g = IMPACT_GAIN[p.kind] || 0.9;
    if (p.kind === 'hail_shard' && !this.limit('hailimp', 0.025)) return;   // pellets: thin the burst
    this.cue(name, { position: p.position, volume: g * this.jitter(0.1), pitch: this.jitter(0.05) });
  }
  onExplosion(p) {
    if (!p.position) return;
    const big = p.kind === 'shockwave' || p.kind === 'shockwave_orb' || (!p.kind && (p.radius || 0) >= 5);
    this.cue(big ? 'exp_shockwave' : 'exp_orb_small', { position: p.position, pitch: this.jitter(0.03) });
    const pl = this.ctx.player;
    const e = this.getEngine();
    let d = 1e9;
    if (pl && pl.position) d = Math.hypot(p.position.x - pl.position.x, p.position.y - pl.position.y, p.position.z - pl.position.z);
    const r = p.radius || 4;
    if (e) e.duck(big ? 9 : 6, 0.25, big ? 1.1 : 0.7);
    if (d < r * 1.1 && pl && pl.alive !== false) {
      const amt = Math.max(0.35, 1 - d / (r * 1.1));
      if (e) e.concuss(amt, 1.2 + 2.2 * amt);
      if (this.limit('tinnitus', 2)) this.cue('pl_tinnitus', { volume: 0.5 + 0.5 * amt });
    }
    this.markCombat();
  }
  onDamage(p) {
    const tgt = p.target;
    if (!tgt || tgt === this.ctx.player || p.killed || !tgt.type) return;
    const id = tgt.id != null ? tgt.id : tgt.type;
    if (!this.limit(`pain:${id}`, tgt.type === 'battlemage' ? 0.9 : 1.4)) return;
    const name = tgt.type === 'battlemage' ? 'en_mage_pain' : tgt.type === 'wraith' ? 'en_wraith_phase' : null;
    if (name && this.rng.chance(tgt.type === 'battlemage' ? 0.8 : 0.4)) this.cue(name, { position: tgt.position || p.position, volume: 0.85 });
  }
  onHitConfirm(p) {
    if (p.killed) return;                  // KILL plays the kill confirm
    if (!this.limit(p.headshot ? 'headshot' : 'hitmarker', 0.035)) return;   // pellets: one tick per burst
    this.cue(p.headshot ? 'ui_headshot' : 'ui_hitmarker', { volume: p.headshot ? 1 : 0.9 });
  }
  onKill(p) {
    const pl = this.ctx.player;
    if (p.killer && pl && p.killer !== pl) return;
    this.cue('ui_kill');
    if (p.headshot) this.cue('ui_headshot', { volume: 0.85 });
    this.markCombat();
  }

  // ---- enemies
  onEnemySpawn(p) {
    const en = p.enemy; if (!en) return;
    if (en.type === 'wraith' && en.position) this.cue('en_wraith_phase', { position: en.position, volume: 0.8 });
  }
  onEnemyAlert(p) {
    const en = p.enemy; if (!en || !en.type) return;
    const name = { sentinel: 'en_sentinel_roar', wraith: 'en_wraith_wail', battlemage: 'en_mage_alert' }[en.type];
    if (name && this.limit(`alert:${en.type}`, 1.6)) this.cue(name, { position: en.position || p.position });
    this.markCombat(0.6);
  }
  onEnemyCast(p) {
    const en = p.enemy; if (!en) return;
    const pos = p.origin || en.position;
    if (en.type === 'battlemage') {
      if (this.limit(`incant:${en.id}`, 2.2) && this.rng.chance(0.75)) this.cue('en_mage_incant', { position: en.position || pos });
      this.cue('en_mage_cast', { position: pos, volume: p.kind === 'mage_orb' ? 1.1 : 0.95 });
    } else if (en.type === 'sentinel') this.cue('en_sentinel_slam', { position: en.position || pos });
    else if (en.type === 'wraith') this.cue('en_wraith_cast', { position: pos });
    this.markCombat(0.5);
  }
  onEnemyDeath(p) {
    const en = p.enemy || {};
    const pos = p.position || en.position; if (!pos) return;
    const name = { sentinel: 'en_sentinel_death', wraith: 'en_wraith_death', battlemage: 'en_mage_death' }[en.type];
    if (name) this.cue(name, { position: pos });
    const st = this.enemyState.get(en.id);
    if (st && st.loop) { st.loop.stop(0.6); st.loop = null; }
  }
  onBodyImpact(p) {
    if (!p.position || (p.speed || 0) < 3) return;
    if (!this.limit('bodyfall', 0.09)) return;
    this.cue('imp_bodyfall', { position: p.position, volume: Math.min(1.1, 0.35 + p.speed / 12) });
  }

  // ---- mission / ui
  onStage(p) {
    const mood = { infiltrate: 'explore', defend: 'ritual', escape: 'alarm' }[p.id];
    if (mood) { this.stageMood = mood; if (!this.moodLocked) this.setMood(mood); }
    if (p.index > 0 || p.id) { const m = this.getMusic(); if (m) m.cue('mus_stinger'); else this.cue('mus_stinger'); }
  }
  onComplete() {
    this.setMood('victory', true);
    const m = this.getMusic(); if (m) m.cue('mus_complete'); else this.cue('mus_complete');
  }
  onFail() {
    this.setMood('death', true);
    const m = this.getMusic(); if (m) m.cue('mus_fail'); else this.cue('mus_fail');
  }
  onSubtitle(p) {
    if (this.limit('seal', 1.2)) this.cue('ui_seal');
    const e = this.getEngine();
    if (e) e.duck(4, Math.min(8, p.duration || 3), 0.6);
  }

  setMood(name, lock = false) {
    this.mood = normMood(name);
    if (lock) this.moodLocked = true;
    const m = this.getMusic(); if (m) m.setMood(this.mood);
  }
  markCombat(w = 1) { this.lastCombat = this.ctx.time.t - (1 - w) * 4; }

  // ------------------------------------------------------------- zones / ambience
  zoneInfo(z) {
    const W = this.ctx.world;
    if (z && typeof z === 'object') return z;
    const zones = (W && W.zones) || [];
    return zones.find((q) => q.id === z) || (z ? { id: z, reverb: 'open' } : null);
  }
  applyZone(z) {
    const info = this.zoneInfo(z);
    if (!info) return;
    if (this.zone && this.zone.id === info.id) return;
    this.zone = info;
    this.reverb = info.reverb || 'open';
    const id = String(info.id || '');
    this.zonePreset = /garth|garden/.test(id) ? 'garth' : (AMBIENCE[this.reverb] ? this.reverb : 'open');
    const e = this.getEngine();
    if (e) { e.setReverb(this.reverb, 1.5); this.syncBeds(); }
  }
  syncBeds() {
    const e = this.getEngine(); if (!e) return;
    const want = AMBIENCE[this.zonePreset].beds;
    for (const [name, b] of this.beds) {
      if (!(name in want)) { b.handle && b.handle.stop(2.5); this.beds.delete(name); }
    }
    for (const [name, vol] of Object.entries(want)) {
      const b = this.beds.get(name);
      if (b && b.handle && b.handle.alive) { if (Math.abs(b.vol - vol) > 0.01) { b.vol = vol; b.handle.setVolume(vol, 0.8); } continue; }
      this.beds.set(name, { vol, handle: e.play(name, { loop: true, volume: vol, fadeIn: 2.5 }) });
    }
  }
  updateEmitters(t) {
    const preset = AMBIENCE[this.zonePreset] || AMBIENCE.open;
    const pl = this.ctx.player; if (!pl || !pl.position) return;
    const R = this.ambRng;
    for (const em of preset.emitters) {
      const key = `${this.zonePreset}:${em.name}`;
      let due = this.emitterT.get(key);
      if (due == null) { due = t + R.float(em.every[0] * 0.3, em.every[1] * 0.6); this.emitterT.set(key, due); }
      if (t < due) continue;
      this.emitterT.set(key, t + R.float(em.every[0], em.every[1]));
      let pos;
      if (em.fixed) pos = { x: em.fixed.x, y: em.fixed.y, z: em.fixed.z };
      else {
        const a = R.float(0, Math.PI * 2), d = R.float(em.dist[0], em.dist[1]);
        pos = { x: pl.position.x + Math.cos(a) * d, y: pl.position.y + 1.6 + R.float(em.up[0], em.up[1]), z: pl.position.z + Math.sin(a) * d };
      }
      this.cue(em.name, { position: pos, volume: em.vol * R.float(0.75, 1), pitch: R.float(0.95, 1.05) });
    }
  }
  updateTorches() {
    const W = this.ctx.world, pl = this.ctx.player, e = this.getEngine();
    if (!e || !W || !pl || !pl.position) return;
    const list = (W.lightAnchors || []).filter((a) => TORCH_TYPES.has(a.type) && a.position);
    const p = pl.position;
    const near = list.map((a) => ({ a, d: Math.hypot(a.position.x - p.x, a.position.y - p.y - 1.5, a.position.z - p.z) }))
      .filter((x) => x.d < 13).sort((x, y) => x.d - y.d).slice(0, 3);
    const keep = new Set(near.map((x) => x.a.id));
    for (const [id, h] of this.torches) if (!keep.has(id)) { h.stop(0.8); this.torches.delete(id); }
    for (const { a } of near) {
      if (this.torches.has(a.id)) continue;
      const vol = a.type === 'brazier' ? 1.2 : a.type === 'lantern' ? 0.5 : 0.85;
      this.torches.set(a.id, e.play('amb_torch', { position: a.position, loop: true, volume: vol, fadeIn: 1.2 }));
    }
    // fountain(s): nearest within 22 m
    const fountains = (W.propAnchors || []).filter((a) => a.type === 'fountain' && a.position);
    const f = fountains.map((a) => ({ a, d: Math.hypot(a.position.x - p.x, a.position.z - p.z) })).sort((x, y) => x.d - y.d)[0];
    if (f && f.d < 22) {
      if (!this.handles.fountain) this.handles.fountain = e.play('amb_fountain', { position: f.a.position, loop: true, fadeIn: 1.5 });
      else this.handles.fountain.setPosition(f.a.position);
    } else this.stopLoop('fountain', 1.2);
  }

  // ------------------------------------------------------------- polled state
  update() {
    const ctx = this.ctx, t = ctx.time.t;
    this._tick++;
    if (this.tape && this._tick % 4 === 0) this.sampleTape();
    const pl = ctx.player;
    // zone fallback polling (world may not emit ZONE_ENTER for the start zone)
    if (!this.zoneEvents && this._tick % 30 === 1 && ctx.world && ctx.world.getZone && pl && pl.position) {
      const id = ctx.world.getZone(pl.position);
      if (id != null && (!this.zone || this.zone.id !== id)) this.applyZone(id);
    }
    // low health heartbeat
    if (pl && pl.maxHealth) {
      const h = pl.alive === false ? 1 : pl.health / pl.maxHealth;
      this.lowHealth = h < 0.4 && pl.alive !== false ? Math.min(1, (0.4 - h) / 0.3) : 0;
      if (this.lowHealth > 0 && t >= this.nextHeart) {
        const bpm = 72 + 58 * this.lowHealth;
        this.nextHeart = t + 60 / bpm;
        this.cue('pl_heartbeat', { volume: 0.55 + 0.45 * this.lowHealth });
      } else if (this.lowHealth === 0) this.nextHeart = t;
      const e = this.getEngine(); if (e) e.setLowHealth(this.lowHealth * 0.85);
    }
    // ward lifetime
    if (this.wardActive) {
      const eq = ctx.weapons && ctx.weapons.equipment && ctx.weapons.equipment.ward;
      const active = eq && typeof eq.active === 'boolean' ? eq.active : (t - this.wardT < 5);
      if (!active && t - this.wardT > 0.2) { this.wardActive = false; this.stopLoop('ward', 0.25); this.cue('eq_ward_down'); }
    }
    if (this._tick % 4 === 0) this.updateEnemies(t);
    if (this._tick % 2 === 0) this.updateProjectiles();
    if (this._tick % 60 === 0) { this.updateTorches(); this.updateEmitters(t); }
    // combat intensity for the music
    const since = t - this.lastCombat;
    const target = since < 6 ? 1 : since < 14 ? 1 - (since - 6) / 8 : 0;
    this.intensity += (target - this.intensity) * 0.02;
    const m = this.getMusic(); if (m) m.setIntensity(this.intensity);
  }
  updateEnemies() {
    const ai = this.ctx.ai, pl = this.ctx.player;
    const list = ai && Array.isArray(ai.enemies) ? ai.enemies : null;
    if (!list || !pl || !pl.position) return;
    const seen = new Set();
    for (const en of list) {
      if (!en || !en.position || en.ctrl) continue;       // (a controlled duelist sounds its own steps)
      const id = en.id != null ? en.id : en;
      seen.add(id);
      let st = this.enemyState.get(id);
      if (!st) { st = { x: en.position.x, z: en.position.z, acc: 0, loop: null }; this.enemyState.set(id, st); }
      const dx = en.position.x - st.x, dz = en.position.z - st.z;
      st.x = en.position.x; st.z = en.position.z;
      const d = Math.hypot(en.position.x - pl.position.x, en.position.z - pl.position.z);
      const alive = en.alive !== false;
      if (alive) st.acc += Math.min(2, Math.hypot(dx, dz));
      if (en.type === 'sentinel' && st.acc > 1.7) { st.acc = 0; if (d < 40) this.cue('en_sentinel_step', { position: en.position, volume: this.jitter(0.1) }); }
      else if (en.type === 'battlemage' && st.acc > 1.45) { st.acc = 0; if (d < 26) this.cue('fs_stone_walk', { position: en.position, volume: 0.9 }); }
      else if (en.type !== 'sentinel' && en.type !== 'battlemage') st.acc = 0;
      if (en.type === 'wraith') {
        const want = alive && d < 30;
        if (want && (!st.loop || (st.loop.virtual && this.getEngine()))) { const pos = en.position; st.loop = this.cue('en_wraith_whisper', { follow: () => pos, loop: true, fadeIn: 1.5 }); if (!st.loop) st.loop = { stop() {}, alive: true, virtual: true }; }
        else if (!want && st.loop) { st.loop.stop(1.2); st.loop = null; }
      }
    }
    for (const [id, st] of this.enemyState) if (!seen.has(id)) { if (st.loop) st.loop.stop(0.8); this.enemyState.delete(id); }
  }
  updateProjectiles() {
    const pl = this.ctx.player;
    if (!pl || !pl.eye) return;
    const eye = pl.eye;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const q = this.projectiles[i], pr = q.pr;
      if (!pr || pr.alive === false || !pr.position) { this.projectiles.splice(i, 1); continue; }
      const d = Math.hypot(pr.position.x - eye.x, pr.position.y - eye.y, pr.position.z - eye.z);
      if (d < q.best) q.best = d;
      else if (q.best < 3.2 && d > q.best + 0.05) {
        this.cue('proj_flyby', { position: pr.position, volume: Math.min(1.1, 1.2 - q.best / 4), pitch: this.jitter(0.06) });
        this.projectiles.splice(i, 1);
      } else if (d > q.best + 12) this.projectiles.splice(i, 1);
    }
  }

  /** Called once when the realtime engine comes up: start beds/music for the current state. */
  onEngineStart() {
    const e = this.getEngine(); if (!e) return;
    e.setReverb(this.reverb, 0);
    this.syncBeds();
    this.updateTorches();
    const m = this.getMusic(); if (m) m.setMood(this.mood);
  }
}
