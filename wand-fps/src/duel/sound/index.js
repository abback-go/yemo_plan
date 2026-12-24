// OWNER: duel/sound. Turns what happens in the duel into cues, in the tick it happens.
// Recipes: ./recipes/ (names "duel_…", table in sounds.js). Notes: ./NOTES.md.
//
// Own blade: not placed, stereo, panned by the stroke. Foe, flying things and far impacts: placed in
// the hall. Cues that belong to a later moment of an action (a flourish's catch, the late boom) sit
// on a small timeline: action time for what the hands do, real time for what the hall does.
import { EV } from '../../engine/events.js';
import { DEV } from '../events.js';
import { EXTRA } from '../combat/index.js';

/** The old game's reactions that stay silent during a duel (director.js skips them; core hands the set over). */
const MUTED = [
  EV.SPELL_CAST, EV.SPELL_IMPACT, EV.EXPLOSION, EV.HIT_CONFIRM, EV.KILL, EV.WEAPON_FIRE, EV.WEAPON_EQUIP, EV.WEAPON_DRY, EV.WEAPON_RELOAD,
  EV.WEAPON_ADS, EV.EQUIP_USE, EV.EQUIP_READY, EV.ENEMY_CAST, EV.ENEMY_ALERT, EV.ENEMY_DEATH, EV.PLAYER_DAMAGED, 'physics:impact',
];

const SLOW_BEND = 0.55;                          // pitch = slow ^ this: 0.35 speed sounds 0.56, still the same sound
const BOOM = [0.18, 0.07];                       // s after the shot: least + share of the charge
const QUICK = 0.25;                              // charge below which the lance is a quick shot
const TELLS = { dash: 1, combo: 1, shards: 1, beam: 1 };

/** Flourishes: [s into the clip, cue, volume, pan, pitch]. Times follow the clips in duel/motion/clips/. */
const FLOURISH = {
  wrist: [[0.03, 'duel_flick', 0.8, 0.25, 0.92], [0.2, 'duel_flick', 1, 0.45, 1.06], [0.47, 'duel_catch', 0.7, 0.2]],
  circle: [[0, 'duel_circle', 1, 0.05], [0.52, 'duel_catch', 0.6, 0.15]],
  reverse: [[0.05, 'duel_flick', 0.9, 0.2, 0.96], [0.19, 'duel_catch', 1, 0.2], [0.4, 'duel_flick', 1, 0.2, 1.1], [0.56, 'duel_catch', 0.85, 0.2, 1.08]],
  finish: [[0.05, 'duel_finish', 1, 0], [0.42, 'duel_flick', 0.4, 0, 0.72], [0.56, 'duel_catch', 0.7, 0]],
  salute: [[0.12, 'duel_finish', 1, 0], [0.5, 'duel_salute', 1, 0], [1.2, 'duel_flick', 0.6, 0.1, 0.8], [1.5, 'duel_catch', 0.7, 0.1]],
};
const ANY_FLOURISH = [[0.04, 'duel_flick', 0.9, 0.2], [0.24, 'duel_flick', 0.8, 0.3, 1.08], [0.5, 'duel_catch', 0.8, 0.2]];

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

export function createSound(ctx, duel) {
  const T = ctx.time, rng = ctx.rng('duel:sound');
  const muted = new Set(MUTED);
  const director = () => ctx.audio && ctx.audio.director;
  const engine = () => { const d = director(); return d ? d.getEngine() : null; };
  const cue = (name, o) => (ctx.audio ? ctx.audio.play(name, o) : null);
  const j = (p) => 1 + rng.float(-p, p);
  const fresh = () => ({
    swing: null, charge: null, ready: null, taut: null, tell: null, beam: null, hum: null,
    rush: null, launch: 0, crumble: null, line: [], act: 0, later: [], fly: new Map(), rate: 1, dead: false, last: {}, strain: -1,
  });
  let S = fresh();

  // ------------------------------------------------------------------ helpers
  const stop = (key, fade = 0.08) => { if (S[key]) { S[key].stop(fade); S[key] = null; } };
  /** At most one per `s` seconds of real time. */
  const every = (key, s) => { const now = T.tick; if (S.last[key] !== undefined && now - S.last[key] < s * 120) return false; S.last[key] = now; return true; };
  const line = (steps) => { S.line = steps.map((e) => [...e]); S.act = 0; runLine(0); };
  function runLine(dtA) {
    S.act += dtA;
    while (S.line.length && S.line[0][0] <= S.act + 1e-6) { const [, name, volume = 1, pan = 0, pitch = 1] = S.line.shift(); cue(name, { volume: volume * j(0.06), pan, pitch: pitch * j(0.02) }); }
  }
  const later = (seconds, fn) => S.later.push({ tick: T.tick + Math.round(seconds * 120), fn });
  const right = (v) => { const y = ctx.player.yaw; return v.x * Math.cos(y) - v.z * Math.sin(y); };
  /** Where a point lies on the stereo stage, -1 left … 1 right (for things too near to be placed). */
  const side = (p) => { if (!p) return 0; const dx = p.x - ctx.player.eye.x, dz = p.z - ctx.player.eye.z, d = Math.hypot(dx, dz) || 1; return clamp(right({ x: dx / d, z: dz / d }), -1, 1); };
  const duck = (dB, hold, rel) => { const e = engine(); if (e) e.duck(dB, hold, rel); };
  /** The blow is louder than the stroke that carried it. */
  const under = (k = 0.35) => { if (S.swing) S.swing.setVolume(k, 0.015); };
  const foePos = () => { const e = duel.foe.enemy; return e ? { x: e.position.x, y: e.position.y + 1.4, z: e.position.z } : null; };

  // ------------------------------------------------------------------ what the player does
  const LANCE = new Set(['lance_aim', 'lance_fire']);
  function onAction(p) {
    if (p.id !== 'flourish' && p.id !== 'salute') S.line.length = 0;
    if (p.id !== 'lance_aim') { stop('charge', 0.05); stop('ready', 0.06); }
    if (p.id === 'lance_aim' && p.prev !== 'lance_fire') cue('duel_ring_open', { volume: 1 });
    else if (LANCE.has(p.prev) && !LANCE.has(p.id) && every('close', 0.2)) cue('duel_ring_close', { volume: p.id === 'idle' ? 1 : 0.6 });
    switch (p.id) {
      case 'slash1': case 'slash2': S.swing = cue('duel_' + p.id, { pitch: j(0.025), volume: j(0.06) }); break;
      case 'thrust': S.swing = cue('duel_thrust', { pitch: p.variant === 'riposte' ? 0.94 : j(0.02), volume: p.variant === 'riposte' ? 1.12 : 1 }); break;
      case 'parry': S.swing = cue('duel_guard', { pitch: j(0.03) }); break;
      case 'salute': line(FLOURISH.salute); break;
      default:
    }
  }
  function onRelease(p) {
    if (p.id === 'tether') cue('duel_tether_cast', { pan: -0.15 });
    else if (p.ranged && p.id !== 'lance_fire') { cue('duel_crescent', { pitch: (p.id === 'thrust' ? 1.12 : 1) * j(0.02), volume: 1, pan: p.id === 'slash1' ? -0.12 : p.id === 'slash2' ? 0.12 : 0 }); duck(3, 0.05, 0.3); }
  }
  /** A stone breaks: the foe reports the end of it, combat the hit it made; one sound for the two. */
  const shatter = (at, volume = 1) => { if (every('shatter', 0.02)) cue('duel_shard_break', { position: at, volume, pitch: j(0.07) }); };
  function onHit(p) {
    const s = p.strength === undefined ? 0.5 : p.strength, at = p.position;
    under(p.id === 'thrust' ? 0.5 : 0.3);
    if (p.id === 'shard_return') { cue('duel_hit_light', { position: at, pitch: 0.92, volume: 0.9 }); shatter(at, 1.1); duck(6, 0.1, 0.5); return; }
    if (p.id === 'lance_fire') {
      const c = p.charge || 0;
      if (c >= QUICK) cue('duel_lance_hit', { position: at, volume: 0.6 + 0.4 * c, pitch: 1.12 - 0.12 * c }); else cue('duel_quick_hit', { position: at, pitch: j(0.03) });
      duck(5 + 5 * c, 0.12, 0.6);
      return;
    }
    if (p.id === 'dash') { cue('duel_hit_dash', { pan: side(at) * 0.7, pitch: j(0.03) }); duck(3, 0.05, 0.3); return; }
    if (p.ranged) { cue('duel_hit_light', { position: at, volume: 0.85 + 0.2 * s, pitch: (p.id === 'thrust' ? 0.9 : 1) * j(0.03) }); duck(4, 0.08, 0.4); return; }
    const name = p.id === 'thrust' ? 'duel_hit_thrust' : p.id === 'slash2' ? 'duel_hit_heavy' : 'duel_hit';
    cue(name, { pan: side(at) * 0.45, pitch: j(0.025) * (p.weak ? 1.04 : 1), volume: (p.weak ? 1.08 : 1) * (p.killed ? 1.1 : 1) });
    duck(p.id === 'thrust' ? 8 : 5, 0.09, 0.45);
  }
  function onWall(p) {
    const at = p.position;
    if (!p.ranged) { under(0.45); cue('duel_wall', { pan: side(at) * 0.5, pitch: j(0.04) }); return; }
    if (p.id === 'lance_fire' && (p.charge || 0) >= QUICK) cue('duel_lance_hit', { position: at, volume: 0.3 + 0.25 * p.charge, pitch: 1.08 });      // often behind a foe it went through: the gap before the boom stays open
    else cue('duel_light_break', { position: at, pitch: (p.id === 'thrust' ? 0.92 : 1) * j(0.05) });
  }
  function onParry(p) {
    const pan = side(p.position) * 0.4;
    under(0.2);
    if (p.source === 'shard') cue('duel_deflect', { pan, volume: p.chain ? 0.85 : 1, pitch: p.chain ? 1.12 * j(0.04) : j(0.02) });
    if (p.chain) return;
    if (p.perfect) { cue('duel_parry_perfect', { pan: pan * 0.5 }); duck(14, 0.35, 1.1); }
    else if (p.source !== 'shard') { cue('duel_parry', { pan, pitch: j(0.03) }); duck(5, 0.08, 0.4); }
  }
  function onDash(p) {
    const r = p.direction ? right(p.direction) : 0;
    cue('duel_dash', { variation: 2 * rng.int(0, 1) + (r > 0 ? 1 : 0), pan: clamp(r * 0.2, -0.3, 0.3), pitch: j(0.03) });
  }
  function onLance(p) {
    const c = p.charge || 0;
    if (p.phase === 'charge') { stop('charge', 0.03); S.charge = cue('duel_charge', { fadeIn: 0.05 }); }
    else if (p.phase === 'pip') cue('duel_pip', { variation: clamp((p.pip || 1) - 1, 0, 6), volume: 0.8 + 0.03 * (p.pip || 1) });
    else if (p.phase === 'full') { cue('duel_full'); S.ready = cue('duel_ready', { fadeIn: 0.3 }); }
    else if (p.phase === 'cancel') { stop('charge', 0.12); stop('ready', 0.12); }
    else if (p.phase === 'fire') {
      stop('charge', 0.02); stop('ready', 0.02);
      if (c < QUICK) { cue('duel_quickshot', { pitch: j(0.02) }); duck(4, 0.06, 0.35); return; }
      const k = (c - QUICK) / (1 - QUICK);
      cue('duel_lance', { volume: 0.7 + 0.3 * k, pitch: 1.1 - 0.1 * k });
      duck(10 + 6 * k, BOOM[0] + BOOM[1] * c, 1.2);              // the crack, then a hole, then the hall
      later(BOOM[0] + BOOM[1] * c, () => cue('duel_lance_boom', { volume: 0.4 + 0.6 * k, pitch: 1.16 - 0.16 * k }));
    }
  }
  function onTether(p) {
    const follow = () => (duel.tether.state === 'idle' ? null : foePos());
    if (p.phase === 'latch') { cue('duel_tether_latch', { position: p.position || foePos() }); duck(5, 0.1, 0.5); }
    else if (p.phase === 'taut') { stop('taut'); S.strain = -1; S.taut = cue('duel_tether_taut', { position: p.position || foePos(), follow, fadeIn: 0.12, volume: 0.7 }); }
    else if (p.phase === 'strain') { if (every('strain', 0.35)) cue('duel_tether_strain', { position: p.position || foePos(), pitch: j(0.06) }); }
    else if (p.phase === 'release' || p.phase === 'break') { stop('taut', 0.05); cue('duel_tether_' + p.phase, p.phase === 'break' ? { position: p.position || foePos() } : { pan: -0.1 }); }
  }

  // ------------------------------------------------------------------ what the foe does
  function onFoe(p) {
    const at = p.position, lv = p.level || 0;
    switch (p.phase) {
      case 'tell':
        stop('tell', 0.05);
        // a tell behind the player's back has to be louder than one he can see
        S.tell = cue('duel_tell_' + (TELLS[p.attack] ? p.attack : 'combo'), { position: at, follow: foePos, volume: p.offscreen ? 1.35 : 1 });
        S.launch = p.attack === 'dash' ? p.duration || 0 : 0;                 // the charge itself has no event: it starts when the tell is over
        break;
      case 'strike':
        stop('tell', 0.1); stop('rush', 0.12); S.launch = 0;
        if (p.attack === 'beam') { cue('duel_foe_beam_fire', { position: at }); stop('beam'); S.beam = cue('duel_foe_beam', { position: at, follow: foePos, fadeIn: 0.06 }); }
        else if (p.attack === 'shards') cue('duel_foe_throw', { position: at, pitch: j(0.05) });
        else if (p.attack === 'dash') cue('duel_foe_swing', { position: at, follow: foePos, volume: 1.15, pitch: 0.88 * j(0.03) });
        else cue('duel_foe_swing', { position: at, follow: foePos, volume: 0.75 + 0.35 * lv, pitch: ((p.index || 0) === 2 ? 0.84 : 1) * j(0.03) });
        break;
      case 'end':
        if (p.cut) { stop('tell', 0.06); stop('rush', 0.08); }
        S.launch = 0;
        if (S.beam) { stop('beam', 0.12); cue('duel_foe_beam_end', { position: at }); }
        break;
      case 'grab': cue('duel_foe_rip', { position: at }); break;
      case 'impact':
        if (p.attack === 'shards') shatter(at);
        else cue('duel_foe_slam', { position: at, volume: 0.45 + 0.55 * lv, pitch: j(0.04) + 0.1 * (1 - lv) });
        break;
      case 'footfall': cue('duel_foe_step', { position: at, volume: (0.2 + 0.55 * lv) * (duel.foe.attack ? 0.7 : 1), pitch: j(0.05) }); break;     // under his own tells and blows
      case 'flinch': if (every('flinch', 0.12)) cue('duel_foe_flinch', { position: at, volume: 0.6 + 0.5 * lv, pitch: j(0.06) }); break;
      case 'stagger': stop('tell', 0.05); if (S.beam) stop('beam', 0.08); cue('duel_foe_stagger', { position: at, follow: foePos }); duck(5, 0.3, 0.8); break;
      case 'rise': cue('duel_foe_rise', { position: at }); break;
      case 'death': fallen(at); break;
      default:
    }
  }
  function fallen(at) {
    if (S.dead) return;
    S.dead = true;
    for (const k of ['tell', 'rush', 'beam', 'taut']) stop(k, 0.08);
    S.launch = 0;
    S.crumble = cue('duel_foe_break', { position: at || foePos() });
    duck(8, 0.5, 1);
  }
  /** Some tenths later (the foe decides when) the body bursts; its pieces land when they land. */
  function shattered(at) {
    fallen(at);
    stop('crumble', 0.06);
    cue('duel_foe_collapse', { position: at });
    duck(12, 0.9, 1.6);
  }
  function onPiece(p) {
    if (!S.dead || !p.position || (p.speed || 0) < 2 || !every('piece', 0.06)) return;
    cue('duel_foe_chunk', { position: p.position, volume: clamp(0.2 + p.speed / 10, 0.3, 1), pitch: j(0.08) * (1.12 - clamp(p.speed / 60, 0, 0.12)) });
  }
  function onPlayerHit(p) {
    const e = engine(), heavy = p.killed || p.amount >= 24;
    if (!heavy && !every('hurt', 0.2)) return;
    if (p.attack === 'beam' && !p.killed && !every('burn', 0.3)) return;
    cue(heavy ? 'duel_hurt_heavy' : 'duel_hurt', { pan: p.direction ? clamp(-right(p.direction), -1, 1) * 0.5 : 0, volume: clamp(0.72 + (p.amount || 10) / 70, 0.7, 1.15), pitch: j(0.03) });
    duck(6, 0.12, 0.6);
    if (e && heavy) e.concuss(0.45, 0.9);
    if (p.killed) later(0.2, () => cue('duel_drop'));
  }
  function onState(p) {
    const d = director();
    if (p.state === 'won') { for (const k of ['charge', 'ready']) stop(k); if (d) d.setMood('victory'); }
    if (p.state === 'lost') { for (const k of ['charge', 'ready', 'taut']) stop(k); stop('hum', 0.8); S.line.length = 0; }
  }

  // ------------------------------------------------------------------ things in flight
  /** A loop for everything that flies, silent the tick it is gone. */
  function flights() {
    const seen = new Set();
    const keep = (o, name, pos, opts) => { seen.add(o); if (!S.fly.has(o)) S.fly.set(o, cue(name, { position: pos(), follow: pos, fadeIn: 0.02, ...opts })); };
    for (const s of duel.combat.shots || []) {
      if (!s.alive) continue;
      if (s.kind === 'crescent' || s.kind === 'bolt') keep(s, 'duel_crescent_fly', () => s.position, { pitch: s.kind === 'bolt' ? 1.3 : 1 });
      else if (s.kind === 'shard' && !s.object) keep(s, 'duel_shard_fly', () => s.position, { pitch: 1.2 });
    }
    const stones = duel.foe.shards && duel.foe.shards.list;
    if (stones) for (const s of stones) if (s.state === 'fly' || s.state === 'back' || s.state === 'theirs') keep(s, 'duel_shard_fly', () => s.position, { pitch: s.state === 'fly' ? 1 : 1.25 });
    for (const [o, h] of S.fly) if (!seen.has(o)) { if (h) h.stop(0.03); S.fly.delete(o); }
  }

  // ------------------------------------------------------------------ module
  const on = (type, fn) => ctx.events.on(type, (p) => { if (duel.active) fn(p || {}); });
  on(DEV.ACTION, onAction); on(DEV.RELEASE, onRelease); on(DEV.HIT, onHit); on(DEV.WALL, onWall); on(DEV.PARRY, onParry); on(DEV.DASH, onDash);
  on(DEV.LANCE, onLance); on(DEV.TETHER, onTether); on(DEV.FOE, onFoe); on(DEV.PLAYER_HIT, onPlayerHit); on(DEV.STATE, onState);
  on(DEV.FLOURISH, (p) => line(FLOURISH[p.name] || ANY_FLOURISH));
  on(EXTRA.DENY, () => { if (every('deny', 0.25)) cue('duel_deny'); });
  on(EXTRA.DODGE, (p) => { if (every('dodge', 0.25)) cue('duel_dodge', { variation: side(p.position && p.position.distanceToSquared(ctx.player.position) > 0.01 ? p.position : foePos()) > 0 ? 1 : 0 }); });
  on(EV.ENEMY_DEATH, (p) => { if (p.enemy && p.enemy === duel.foe.enemy) shattered(foePos()); });
  on('physics:impact', onPiece);

  function silence(fade = 0.1) {
    for (const k of ['swing', 'charge', 'ready', 'taut', 'tell', 'rush', 'beam', 'crumble', 'hum']) stop(k, fade);
    for (const h of S.fly.values()) if (h) h.stop(fade);
    const e = engine(); if (e && e.setRate) e.setRate(1, 0.05);
  }

  return {
    muted,
    /** Playtests: what is running. */
    get state() { return S; },
    reset() {
      silence();
      S = fresh();
      const d = director(); if (d) d.setMood('combat');
      S.hum = cue('duel_hum', { fadeIn: 1.2 });
    },
    stop() {
      silence(0.3); S = fresh();
      const d = director(); if (d) d.setMood('explore');
    },
    update(dtA) {
      if (S.line.length) runLine(dtA);
      if (S.launch > 0 && (S.launch -= dtA) <= 1e-6) { S.launch = 0; S.rush = cue('duel_foe_rush', { position: foePos(), follow: foePos }); }
      for (let i = 0; i < S.later.length; i++) if (T.tick >= S.later[i].tick) { const e = S.later.splice(i--, 1)[0]; e.fn(); }
      flights();
      // slow motion bends every world sound; a hit-stop does not (it would only sound broken)
      const r = T.slow >= 0.999 ? 1 : Math.pow(T.slow, SLOW_BEND);
      if (Math.abs(r - S.rate) > 0.004 || (r === 1 && S.rate !== 1)) { S.rate = r; const e = engine(); if (e && e.setRate) e.setRate(r, 0.02); }
      if (S.taut && T.tick % 8 === 0) {
        const s = Math.round((duel.act.strain || 0) * 20) / 20;
        if (s !== S.strain) { S.strain = s; S.taut.setVolume(0.7 + 0.5 * s, 0.06); if (S.taut.setPitch) S.taut.setPitch(1 + 0.14 * s, 0.06); }
      }
    },
  };
}
