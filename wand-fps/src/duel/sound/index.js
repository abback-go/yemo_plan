// OWNER: duel/sound. Turns what happens in the duel into cues, in the tick it happens.
// Recipes: ./recipes/ (names "duel_…", table in sounds.js). Notes: ./NOTES.md.
//
// Own blade: not placed, stereo, panned by the stroke. Foe, flying things and far impacts: placed in
// the hall. Cues that belong to a later moment of an action (a flourish's catch) are announced by motion
// (DEV.FLOURISH_BEAT), its whistle follows the tip of the blade (air.js); what the hall answers later sits
// on a small real-time list. Every voice runs through desk.js, which can press all the others down around
// one that matters: before the charged shot, in the hole after it, before the last blow.
import { EV } from '../../engine/events.js';
import { DEV } from '../events.js';
import { MOVES } from '../moves.js';
import { createDesk } from './desk.js';
import { createAir } from './air.js';

/** The old game's reactions that stay silent during a duel (director.js skips them; core hands the set over). */
const MUTED = [
  EV.SPELL_CAST, EV.SPELL_IMPACT, EV.EXPLOSION, EV.HIT_CONFIRM, EV.KILL, EV.WEAPON_FIRE, EV.WEAPON_EQUIP, EV.WEAPON_DRY, EV.WEAPON_RELOAD,
  EV.WEAPON_ADS, EV.EQUIP_USE, EV.EQUIP_READY, EV.ENEMY_CAST, EV.ENEMY_ALERT, EV.ENEMY_DEATH, EV.PLAYER_DAMAGED, 'physics:impact',
  EV.PLAYER_FOOTSTEP,                              // walked on below, under the fight instead of in front of it
];

const SLOW_BEND = 0.55;                          // pitch = slow ^ this: 0.35 speed sounds 0.56, still the same sound
const BOOM = [0.25, 0.015];                      // s after the shot: least + share of the charge
const HOLE = 30;                                 // dB everything else is pressed down between the shot and the boom
const QUICK = 0.25;                              // charge below which the lance is a quick shot
const WIND = { vol: [0.22, 1.2], rate: [0.72, 1.95] };       // the coils of the binding: loudness and turn of the loop, first ring … last
const STEPS = 0.5;                               // own footsteps, against the old game's
const PRESS = 0.6;                               // share of his health below which the score stops holding back
const TELLS = { dash: 1, combo: 1, shards: 1, beam: 1 };

/**
 * Contacts of a flourish by family and moment (DEV.FLOURISH_BEAT): cue, volume, pan, pitch. motion decides when; a figure
 * that is broken off simply has no more of them. The air between them is air.js. The same word means another thing in each
 * family: a wrist stops as damped steel, a ring closes as a hollow tap, a handle is caught in the palm.
 */
export const BEATS = {
  wrist: { gather: ['duel_wrist_set', 1, 0.1, 1], whirl: ['duel_wrist_ring', 0.5, 0.25, 0.8], stop: ['duel_wrist_stop', 1, 0.2, 1] },
  circle: { write: ['duel_circle_write', 1, 0, 1], close: ['duel_circle_close', 1, 0.05, 1], answer: ['duel_circle_answer', 1, 0, 1] },
  reverse: { release: ['duel_reverse_roll', 1, 0.1, 1], catch: ['duel_reverse_catch', 1, 0.1, 1] },
  salute: { whirl: ['duel_wrist_set', 1, 0.1, 0.9], shed: ['duel_finish', 1, 0, 1], raise: ['duel_salute_raise', 1, 0, 1], salute: ['duel_salute', 1, 0, 1], lower: ['duel_salute_lower', 1, 0, 1] },
  roll: { whirl: ['duel_wrist_set', 0.9, 0.2, 1.12] },
  arc: { whirl: ['duel_wrist_ring', 0.6, 0.1, 0.62] },
  snap: { flick: ['duel_flick', 1, 0.2, 1], shake: ['duel_shake', 1, 0.2, 1] },
};
/** The contact of a beat, whatever family a new clip brings: its own, else the first that knows the word. */
export const beatCue = (p) => {
  const own = BEATS[p.name] || BEATS[String(p.name || '').split('_')[0]];
  if (own && own[p.phase]) return own[p.phase];
  for (const f in BEATS) if (BEATS[f][p.phase]) return BEATS[f][p.phase];
  return null;
};
const LINK = 0.62;                               // the short ones that carry the hand home stay under the fight

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

export function createSound(ctx, duel) {
  const T = ctx.time, rng = ctx.rng('duel:sound');
  const muted = new Set(MUTED);
  const director = () => ctx.audio && ctx.audio.director;
  const engine = () => { const d = director(); return d ? d.getEngine() : null; };
  const desk = createDesk(ctx), cue = desk.cue;
  const air = createAir(duel, (name, o) => cue(name, o));
  const j = (p) => 1 + rng.float(-p, p);
  const fresh = () => ({
    swing: null, charge: null, ready: null, taut: null, tell: null, beam: null, hum: null,
    wind: null, rush: null, crumble: null, burst: false, later: [], fly: new Map(), rate: 1, dead: false, last: {}, strain: -1, bells: [], hole: -1, held: 0, linked: false, pressed: false,
  });
  let S = fresh();

  // ------------------------------------------------------------------ helpers
  const stop = (key, fade = 0.08) => { if (S[key]) { S[key].stop(fade); S[key] = null; } };
  /** At most one per `s` seconds of real time. */
  const every = (key, s) => { const now = T.tick; if (S.last[key] !== undefined && now - S.last[key] < s * 120) return false; S.last[key] = now; return true; };
  const later = (seconds, fn) => S.later.push({ tick: T.tick + Math.round(seconds * 120), fn });
  /** Now, or with the boom while the hole behind a lance is open: his answer belongs to the stone, not to the silence. */
  const answer = (fn) => { if (T.tick < S.hole) S.later.push({ tick: S.hole, fn }); else fn(); };
  const right = (v) => { const y = ctx.player.yaw; return v.x * Math.cos(y) - v.z * Math.sin(y); };
  /** Where a point lies on the stereo stage, -1 left … 1 right (for things too near to be placed). */
  const side = (p) => { if (!p) return 0; const dx = p.x - ctx.player.eye.x, dz = p.z - ctx.player.eye.z, d = Math.hypot(dx, dz) || 1; return clamp(right({ x: dx / d, z: dz / d }), -1, 1); };
  const duck = (dB, hold, rel) => { const e = engine(); if (e) e.duck(dB, hold, rel); };
  /** The blow is louder than the stroke that carried it. */
  const under = (k = 0.35) => { if (S.swing) S.swing.setVolume(k, 0.015); };
  const foePos = () => { const e = duel.foe.enemy; return e ? { x: e.position.x, y: e.position.y + 1.4, z: e.position.z } : null; };

  // ------------------------------------------------------------------ what the player does
  /** Loudness of a blow inside the combo, against the same sound alone. */
  const COMBO = { slash1: 0.75, slash2: 0.78, thrust: 0.6 }, KILL = 3;
  const LANCE = new Set(['lance_aim', 'lance_fire']);
  const breath = () => { desk.hush(16, 0.12, 0.25, true); duck(20, 0.12, 0.25); };
  /** Would this blow be his last? Then the world holds its breath while the blade is on its way (75 ms). */
  const last = (id) => { const e = duel.foe.enemy, m = MOVES[id]; return !!e && e.alive && m && m.dmg > 0 && e.health <= m.dmg * 1.35; };
  function onAction(p) {
    if (p.id !== 'lance_aim') { stop('charge', 0.05); stop('ready', 0.06); if (p.id !== 'lance_fire') lean(0, 0.2); }
    if (p.id === 'lance_aim' && p.prev !== 'lance_fire') cue('duel_ring_open', { volume: 1 });
    else if (LANCE.has(p.prev) && !LANCE.has(p.id) && every('close', 0.2)) cue('duel_ring_close', { volume: p.id === 'idle' ? 1 : 0.6 });
    switch (p.id) {
      case 'slash1': case 'slash2': S.swing = cue('duel_' + p.id, { pitch: j(0.025), volume: j(0.06) }); if (last(p.id)) breath(); break;
      case 'thrust': S.swing = cue('duel_thrust', { pitch: p.variant === 'riposte' ? 0.94 : j(0.02), volume: p.variant === 'riposte' ? 1.12 : 1 }); if (last(p.id)) breath(); break;
      case 'parry': S.swing = cue('duel_guard', { pitch: j(0.03) }); break;
      default:
    }
  }
  function onRelease(p) {
    if (p.id === 'tether') cue('duel_tether_cast', { pan: -0.15 });
    else if (p.ranged && p.id !== 'lance_fire') { cue('duel_crescent', { pitch: (p.id === 'thrust' ? 1.12 : 1) * j(0.02), volume: 1, pan: p.id === 'slash1' ? -0.12 : p.id === 'slash2' ? 0.12 : 0 }); duck(3, 0.05, 0.3); }
  }
  /** A stone breaks: the foe reports the end of it, combat the hit it made; one sound for the two. */
  const shatter = (at, volume = 1) => { if (every('shatter', 0.02)) cue('duel_shard_break', { position: at, volume, pitch: j(0.07) }); };
  /** What the lance pierced falls apart with the boom, not in the hole before it. */
  const burst = (at, volume, pitch) => { const pos = at && { x: at.x, y: at.y, z: at.z }; answer(() => { if (every('burst', 0.05)) cue('duel_lance_burst', { position: pos, volume, pitch, keep: true }); }); };
  function onHit(p) {
    if (p.blocked) { onWard(p); return; }
    const s = p.strength === undefined ? 0.5 : p.strength, at = p.position;
    under(p.id === 'thrust' ? 0.5 : 0.3);
    if (p.id === 'shard_return') { cue('duel_hit_light', { position: at, pitch: 0.92, volume: 0.9 }); shatter(at, 1.1); duck(6, 0.1, 0.5); return; }
    if (p.id === 'lance_fire') {
      const c = p.charge || 0;
      if (c < QUICK) { cue('duel_quick_hit', { position: at, pitch: j(0.03) }); duck(5, 0.12, 0.6); return; }
      cue('duel_lance_hit', { position: at, volume: 0.6 + 0.4 * c, pitch: 1.12 - 0.12 * c, keep: true });
      burst(at, 0.55 + 0.45 * c, 1.1 - 0.1 * c);
      return;
    }
    if (p.id === 'dash') { cue('duel_hit_dash', { pan: side(at) * 0.7, pitch: j(0.03) }); duck(3, 0.05, 0.3); return; }
    if (p.ranged) { cue('duel_hit_light', { position: at, volume: 0.85 + 0.2 * s, pitch: (p.id === 'thrust' ? 0.9 : 1) * j(0.03) }); duck(4, 0.08, 0.4); return; }
    const name = p.id === 'thrust' ? 'duel_hit_thrust' : p.id === 'slash2' ? 'duel_hit_heavy' : 'duel_hit';
    // a hundred blows a fight: the ordinary ones leave room above them for the answer to a parry and for the last one
    const v = p.killed ? KILL : p.variant === 'riposte' ? 1.25 : COMBO[p.id] || 0.8;
    cue(name, { pan: side(at) * 0.45, pitch: j(0.025) * (p.killed ? 0.92 : p.weak ? 1.04 : 1), volume: v * (p.weak && !p.killed ? 1.08 : 1), keep: !!p.killed });
    duck(p.id === 'thrust' ? 8 : 5, 0.09, 0.45);
  }
  /** Steel on his stone blade: the ring of ours, the weight of his. */
  function onWard(p) {
    const s = p.strength === undefined ? 0.5 : p.strength, at = p.position, pan = side(at) * 0.4;
    under(0.3);
    if (p.ranged) { cue('duel_light_break', { position: at, pitch: 0.94 * j(0.04), volume: 1.1 }); return; }
    cue('duel_parry', { pan, volume: 0.62 + 0.2 * s, pitch: (p.id === 'thrust' ? 0.78 : p.id === 'slash2' ? 0.9 : 0.84) * j(0.025) });
    cue('duel_wall', { pan, volume: 0.7 + 0.35 * s, pitch: 0.8 * j(0.03) });
    duck(4 + 3 * s, 0.07, 0.35);
  }
  function onBeat(p) {
    const b = beatCue(p);
    if (!b) return;
    const k = p.auto ? LINK : 1;
    cue(b[0], { volume: b[1] * k * j(0.06), pan: b[2], pitch: b[3] * j(0.02) });
  }
  function onWall(p) {
    const at = p.position;
    if (!p.ranged) { under(0.45); cue('duel_wall', { pan: side(at) * 0.5, pitch: j(0.04) }); return; }
    if (p.id === 'lance_fire' && (p.charge || 0) >= QUICK) { cue('duel_lance_hit', { position: at, volume: T.tick < S.hole ? 0.05 : 0.3 + 0.25 * p.charge, pitch: 1.08, keep: true }); burst(at, 0.35 + 0.3 * p.charge, 1.08); }      // the wall behind him must not talk into the hole
    else cue('duel_light_break', { position: at, pitch: (p.id === 'thrust' ? 0.92 : 1) * j(0.05) });
  }
  function onParry(p) {
    const pan = side(p.position) * 0.4;
    under(0.2);
    if (p.source === 'shard') cue('duel_deflect', { pan, volume: p.chain ? 0.85 : 1, pitch: p.chain ? 1.12 * j(0.04) : j(0.02) });
    if (p.chain) return;
    if (p.perfect) { desk.hush(12, 0.22, 0.3); cue('duel_parry_perfect', { pan: pan * 0.5, keep: true }); duck(16, 0.4, 1.1); }
    else if (p.source !== 'shard') { cue('duel_parry', { pan, pitch: j(0.03) }); duck(5, 0.08, 0.4); }
  }
  function onDash(p) {
    const r = p.direction ? right(p.direction) : 0;
    cue('duel_dash', { variation: 2 * rng.int(0, 1) + (r > 0 ? 1 : 0), pan: clamp(r * 0.2, -0.3, 0.3), pitch: j(0.03) });
  }
  /** The fuller the charge, the further the hall steps back: the shot goes off into a silence that is already waiting. */
  const lean = (dB, tau) => { if (S.held !== dB) { S.held = dB; desk.press(dB, tau); } };
  /** Bells of the charge: they ring over each other while it fills and are cut off by the shot. */
  const chime = (name, o) => { S.bells = S.bells.filter((h) => h.alive).concat(cue(name, o) || []).slice(-8); };
  function onLance(p) {
    const c = p.charge || 0;
    if (p.phase === 'charge') { stop('charge', 0.03); S.charge = cue('duel_charge', { fadeIn: 0.05, keep: true }); lean(2, 0.2); }
    else if (p.phase === 'pip') { chime('duel_pip', { variation: clamp((p.pip || 1) - 1, 0, 6), volume: 0.8 + 0.03 * (p.pip || 1), keep: true }); lean(2 + (p.pip || 1), 0.12); }
    else if (p.phase === 'full') { stop('charge', 0.1); chime('duel_full', { keep: true }); S.ready = cue('duel_ready', { fadeIn: 0.3, keep: true }); lean(12, 0.07); }
    else if (p.phase === 'cancel') { stop('charge', 0.12); stop('ready', 0.12); lean(0, 0.25); }
    else if (p.phase === 'fire') {
      stop('charge', 0.02); stop('ready', 0.02); for (const h of S.bells) h.stop(0.03); S.bells = [];
      const k = Math.max(0, (c - QUICK) / (1 - QUICK)), gap = BOOM[0] + BOOM[1] * c;
      if (c < QUICK) { cue('duel_quickshot', { pitch: j(0.02), keep: true }); duck(4, 0.06, 0.35); }
      else {
        // the crack, then a hole, then the hall: nothing but the shot and its puncture is heard until the boom
        S.hole = T.tick + Math.round(gap * 120); desk.hush(HOLE, gap, 0.35, true); duck(HOLE, gap, 1.1);
        cue('duel_lance', { volume: 0.7 + 0.3 * k, pitch: 1.1 - 0.1 * k, keep: true });
      }
      lean(0, 0.25);
      later(gap, () => cue('duel_lance_boom', { volume: c < QUICK ? 0.14 : 0.45 + 0.55 * k, pitch: c < QUICK ? 1.24 : 1.16 - 0.16 * k, keep: true }));
    }
  }
  function onTether(p) {
    const follow = () => (duel.tether.state === 'idle' ? null : foePos()), at = p.position || foePos();
    if (!every('tether ' + p.phase, 0.08)) return;
    if (p.phase === 'latch') {
      cue('duel_tether_latch', { position: at, pitch: j(0.03) }); duck(5, 0.1, 0.5);
      stop('wind', 0.02); S.wind = cue('duel_tether_wind', { position: at, follow, fadeIn: 0.03, volume: WIND.vol[0], pitch: WIND.rate[0] });
    } else if (p.phase === 'taut') {
      stop('wind', 0.02); stop('taut'); S.strain = -1;
      cue('duel_tether_lock', { position: at }); duck(9, 0.12, 0.5);
      S.taut = cue('duel_tether_taut', { position: at, follow, fadeIn: 0.25, volume: 0.7 });          // the tremble grows out of the blow
    } else if (p.phase === 'strain') { if (every('strain', 0.35)) cue('duel_tether_strain', { position: at, pitch: j(0.06) }); }
    else if (p.phase === 'release' || p.phase === 'break') { stop('wind', 0.03); stop('taut', 0.05); cue('duel_tether_' + p.phase, p.phase === 'break' ? { position: at } : { pan: -0.1 }); }
  }

  // ------------------------------------------------------------------ what the foe does
  function onFoe(p) {
    const at = p.position, lv = p.level || 0;
    switch (p.phase) {
      case 'tell':
        stop('tell', 0.05);
        // a tell behind the player's back has to be louder than one he can see
        S.tell = cue('duel_tell_' + (TELLS[p.attack] ? p.attack : 'combo'), { position: at, follow: foePos, volume: p.offscreen ? 1.35 : 1 });
        break;
      case 'launch': stop('tell', 0.1); S.rush = cue('duel_foe_rush', { position: foePos(), follow: foePos }); break;
      case 'strike':
        stop('tell', 0.1); stop('rush', 0.12);
        if (p.attack === 'beam') { cue('duel_foe_beam_fire', { position: at }); stop('beam'); S.beam = cue('duel_foe_beam', { position: at, follow: foePos, fadeIn: 0.06 }); }
        else if (p.attack === 'shards') cue('duel_foe_throw', { position: at, pitch: j(0.05) });
        else if (p.attack === 'dash') cue('duel_foe_swing', { position: at, follow: foePos, volume: 1.15, pitch: 0.88 * j(0.03) });
        else cue('duel_foe_swing', { position: at, follow: foePos, volume: 0.75 + 0.35 * lv, pitch: ((p.index || 0) === 2 ? 0.84 : 1) * j(0.03) });
        break;
      case 'end':
        if (p.cut) { stop('tell', 0.06); stop('rush', 0.08); }
        if (S.beam) { stop('beam', 0.12); cue('duel_foe_beam_end', { position: at }); }
        break;
      case 'grab': cue('duel_foe_rip', { position: at }); break;
      case 'impact':
        if (p.attack === 'shards') shatter(at);
        else cue('duel_foe_slam', { position: at, volume: 0.45 + 0.55 * lv, pitch: j(0.04) + 0.1 * (1 - lv) });
        break;
      case 'footfall': cue('duel_foe_step', { position: at, volume: (0.2 + 0.55 * lv) * (duel.foe.attack ? 0.7 : 1), pitch: j(0.05) }); break;     // under his own tells and blows
      case 'flinch': if (every('flinch', 0.12)) answer(() => cue('duel_foe_flinch', { position: at, volume: 0.6 + 0.5 * lv, pitch: j(0.06) })); break;
      case 'stagger': stop('tell', 0.05); if (S.beam) stop('beam', 0.08); answer(() => { cue('duel_foe_stagger', { position: at, follow: foePos }); duck(5, 0.3, 0.8); }); break;
      case 'rise': cue('duel_foe_rise', { position: at }); break;
      case 'death': fallen(at); break;
      default:
    }
  }
  function fallen(at) {
    if (S.dead) return;
    S.dead = true;
    for (const k of ['tell', 'rush', 'beam', 'wind', 'taut']) stop(k, 0.08);
    answer(() => { if (!S.burst) S.crumble = cue('duel_foe_break', { position: at || foePos(), keep: true }); desk.hush(9, 0.45, 0.5); duck(10, 0.5, 1); });
  }
  /** Some tenths later (the foe decides when) the body bursts; its pieces land when they land. */
  function shattered(at) {
    fallen(at);
    S.burst = true; stop('crumble', 0.06);
    cue('duel_foe_collapse', { position: at, keep: true });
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
    if (p.state === 'won') { for (const k of ['charge', 'ready']) stop(k); lean(0, 0.3); if (d) d.setMood('victory'); }
    if (p.state === 'lost') { for (const k of ['charge', 'ready', 'wind', 'taut']) stop(k); lean(0, 0.3); air.stop(0.1); stop('hum', 0.8); }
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
  on(DEV.FLOURISH_BEAT, onBeat);
  on(DEV.DENY, () => { if (every('deny', 0.25)) cue('duel_deny'); });
  on(DEV.DODGE, (p) => { if (every('dodge', 0.25)) cue('duel_dodge', { variation: side(p.position && p.position.distanceToSquared(ctx.player.position) > 0.01 ? p.position : foePos()) > 0 ? 1 : 0 }); });
  on(EV.ENEMY_DEATH, (p) => { if (p.enemy && p.enemy === duel.foe.enemy) shattered(foePos()); });
  on('physics:impact', onPiece);
  on(EV.PLAYER_FOOTSTEP, (p) => {
    const v = p.speed || 4, gait = p.crouched ? 'crouch' : p.sprinting || v > 5.6 ? 'sprint' : 'walk';
    cue('fs_stone_' + gait, { volume: STEPS * (0.8 + 0.2 * Math.min(1, v / 5.6)) * j(0.08), pitch: j(0.03), pan: p.foot === 'left' ? -0.12 : p.foot === 'right' ? 0.12 : 0 });
  });
  on(DEV.FLOURISH, (p) => { S.linked = !!p.auto; });

  function silence(fade = 0.1) {
    air.stop(fade);
    for (const k of ['swing', 'charge', 'ready', 'wind', 'taut', 'tell', 'rush', 'beam', 'crumble', 'hum']) stop(k, fade);
    for (const h of S.fly.values()) if (h) h.stop(fade);
    const e = engine(); if (e && e.setRate) e.setRate(1, 0.05);
  }

  return {
    muted,
    /** Playtests: what is running. */
    get state() { return S; },
    get gain() { return desk.gain; },
    air,
    reset() {
      silence(); desk.clear();
      S = fresh();
      const d = director(); if (d) d.setMood('ritual');
      S.hum = cue('duel_hum', { fadeIn: 1.2 });
    },
    stop() {
      silence(0.3); desk.clear(); S = fresh();
      const d = director(); if (d) d.setMood('explore');
    },
    update(dtA) {
      for (let i = 0; i < S.later.length; i++) if (T.tick >= S.later[i].tick) { const e = S.later.splice(i--, 1)[0]; e.fn(); }
      desk.update();
      flights();
      air.update(S.linked ? LINK : 1);
      // the score has two halves too: it waits with him at first and drives once he is losing
      const foe = duel.foe.enemy;
      if (!S.pressed && foe && foe.alive && foe.health < foe.maxHealth * PRESS) { S.pressed = true; const d = director(); if (d) d.setMood('combat'); }
      if (S.ready && every('held breath', 0.4)) duck(12, 0.5, 0.4);
      if (S.wind && duel.tether.state === 'wrap') {
        const u = clamp(duel.tether.t / MOVES.tether.wrap, 0, 1), at = (r, k) => r[0] + (r[1] - r[0]) * Math.pow(u, k);
        S.wind.setVolume(at(WIND.vol, 1.3), 0.015); S.wind.setPitch(at(WIND.rate, 1.2), 0.015);
      }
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
