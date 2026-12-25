// OWNER: duel/sound. Every event of the duel has its cue in the same tick; slow motion bends, hit-stop does not.
import * as THREE from 'three';
import { EV } from '../../engine/events.js';
import { DEV } from '../events.js';
import { DUEL_SOUNDS } from './sounds.js';

const ok = (name, pass, detail = '') => ({ name, pass: !!pass, detail: String(detail) });
const V = (x, y, z) => new THREE.Vector3(x, y, z);
let R = {};

/** The contacts of every family of flourishes: no two families share one, except what a wrist does in all of them. */
const CONTACT = {
  wrist: { gather: 'duel_wrist_set', whirl: 'duel_wrist_ring', stop: 'duel_wrist_stop' },
  circle: { write: 'duel_circle_write', close: 'duel_circle_close', answer: 'duel_circle_answer' },
  reverse: { release: 'duel_reverse_roll', catch: 'duel_reverse_catch' },
  salute: { whirl: 'duel_wrist_set', shed: 'duel_finish', raise: 'duel_salute_raise', salute: 'duel_salute', lower: 'duel_salute_lower' },
  roll: { whirl: 'duel_wrist_set' }, roll_b: { whirl: 'duel_wrist_set' }, arc: { whirl: 'duel_wrist_ring' }, arc_b: { whirl: 'duel_wrist_ring' },
  snap: { flick: 'duel_flick', shake: 'duel_shake' }, snap_b: { flick: 'duel_flick', shake: 'duel_shake' },
};
/** What an event must sound like: name of the cue, or null when the rule is silence. */
function expected(type, p) {
  const quick = (p.charge || 0) < 0.25;
  switch (type) {
    case DEV.ACTION: return { slash1: 'duel_slash1', slash2: 'duel_slash2', thrust: 'duel_thrust', parry: 'duel_guard', lance_aim: p.prev === 'lance_fire' ? null : 'duel_ring_open' }[p.id] || null;
    case DEV.RELEASE: return p.id === 'tether' ? 'duel_tether_cast' : p.ranged && p.id !== 'lance_fire' ? 'duel_crescent' : null;
    case DEV.HIT:
      if (p.blocked) return p.ranged ? 'duel_light_break' : 'duel_parry';           // steel on his stone blade
      if (p.id === 'lance_fire') return quick ? 'duel_quick_hit' : 'duel_lance_hit';
      if (p.id === 'dash') return 'duel_hit_dash';
      if (p.id === 'shard_return' || p.ranged) return 'duel_hit_light';
      return { slash1: 'duel_hit', slash2: 'duel_hit_heavy', thrust: 'duel_hit_thrust' }[p.id];
    case DEV.WALL: return !p.ranged ? 'duel_wall' : p.id === 'lance_fire' && !quick ? 'duel_lance_hit' : 'duel_light_break';
    case DEV.PARRY: return p.source === 'shard' ? 'duel_deflect' : p.perfect ? 'duel_parry_perfect' : 'duel_parry';
    case DEV.DASH: return 'duel_dash';
    case DEV.LANCE: return { charge: 'duel_charge', pip: 'duel_pip', full: 'duel_full', fire: quick ? 'duel_quickshot' : 'duel_lance' }[p.phase] || null;
    case DEV.TETHER: return { latch: 'duel_tether_latch', taut: 'duel_tether_lock', strain: 'duel_tether_strain', release: 'duel_tether_release', break: 'duel_tether_break' }[p.phase] || null;
    case DEV.FOE:
      if (p.phase === 'tell') return 'duel_tell_' + p.attack;
      if (p.phase === 'strike') return { dash: 'duel_foe_swing', combo: 'duel_foe_swing', shards: 'duel_foe_throw', beam: 'duel_foe_beam' }[p.attack];
      if (p.phase === 'impact') return p.attack === 'shards' ? 'duel_shard_break' : 'duel_foe_slam';
      return { launch: 'duel_foe_rush', grab: 'duel_foe_rip', footfall: 'duel_foe_step', stagger: 'duel_foe_stagger', rise: 'duel_foe_rise', death: 'duel_foe_break' }[p.phase] || null;
    case DEV.PLAYER_HIT: return p.killed || p.amount >= 24 ? 'duel_hurt_heavy' : 'duel_hurt';
    case EV.ENEMY_DEATH: return 'duel_foe_collapse';
    case DEV.FLOURISH_BEAT: return (CONTACT[p.name] || {})[p.phase] || null;
    case DEV.DENY: return 'duel_deny';
    case DEV.DODGE: return 'duel_dodge';
    default: return null;
  }
}
const TYPES = [DEV.ACTION, DEV.RELEASE, DEV.HIT, DEV.WALL, DEV.PARRY, DEV.DASH, DEV.LANCE, DEV.TETHER, DEV.FOE, DEV.PLAYER_HIT, EV.ENEMY_DEATH, DEV.DENY, DEV.DODGE, DEV.FLOURISH_BEAT];

const RUSH = 0.1;                                // s: one stage event after its tell
/** Everything the keys cannot bring about on demand, one event every 12 ticks. */
function staged(at) {
  const base = { position: at, direction: V(0, 0, -1), normal: V(0, 0, 1) }, foe = (phase, attack, more) => [DEV.FOE, { ...base, phase, attack, duration: 0.5, level: 1, bearing: 0, offscreen: false, ...more }];
  const hit = (id, more) => [DEV.HIT, { ...base, id, serial: 1, target: null, part: 'body', amount: 10, strength: 0.6, weak: false, killed: false, ranged: false, charge: 0, exit: null, variant: null, ...more }];
  return [
    hit('slash1'), hit('slash2'), hit('thrust'), hit('slash1', { ranged: true }), hit('dash'), hit('lance_fire', { ranged: true, charge: 0 }), hit('lance_fire', { ranged: true, charge: 1 }), hit('shard_return', { ranged: true }), hit('slash1', { blocked: true, part: 'blade' }), hit('thrust', { blocked: true, part: 'blade', ranged: true }),
    ...Object.entries(CONTACT).flatMap(([name, beats]) => Object.keys(beats).map((phase) => [DEV.FLOURISH_BEAT, { name, clip: 'staged', phase, serial: 1, auto: false, position: at }])),
    [DEV.WALL, { ...base, id: 'slash1', surface: 'stone', ranged: false, charge: 0 }], [DEV.WALL, { ...base, id: 'slash1', surface: 'stone', ranged: true, charge: 0 }], [DEV.WALL, { ...base, id: 'lance_fire', surface: 'stone', ranged: true, charge: 1 }],
    [DEV.PARRY, { ...base, perfect: false, source: 'melee', attack: 'combo', chain: false }], [DEV.PARRY, { ...base, perfect: true, source: 'melee', attack: 'combo', chain: false }], [DEV.PARRY, { ...base, perfect: true, source: 'shard', attack: 'shards', chain: true }],
    [DEV.TETHER, { phase: 'latch', position: at }], [DEV.TETHER, { phase: 'taut', position: at }], [DEV.TETHER, { phase: 'strain', position: at }], [DEV.TETHER, { phase: 'release', position: at }],
    [DEV.TETHER, { phase: 'taut', position: at }], [DEV.TETHER, { phase: 'break', position: at }],
    ...['dash', 'combo', 'shards', 'beam'].flatMap((a) => [foe('tell', a), foe('strike', a, { index: 0 }), foe('end', a, { cut: false })]),
    foe('tell', 'dash', { duration: RUSH }), foe('launch', 'dash'), foe('strike', 'dash', { index: 0 }), foe('end', 'dash', { cut: false }),       // a tell that runs out: the charge itself
    foe('grab', 'shards'), foe('impact', 'shards'), foe('impact', 'combo'), foe('footfall', null), foe('stagger', null), foe('rise', null),
    [DEV.PLAYER_HIT, { ...base, amount: 12, attack: 'combo', killed: false }], [DEV.PLAYER_HIT, { ...base, amount: 30, attack: 'dash', killed: false }],
    [DEV.DENY, { action: 'dash', left: 1 }], [DEV.DODGE, { attack: 'combo', source: 'melee', position: at }], foe('death', null),
  ];
}

export default [
  {
    name: 'duel_audio_cues',
    desc: '소리: 결투의 모든 사건이 같은 틱에 제 큐를 내고, 옛 완드·적중 표시 소리는 나지 않으며, 도는 소리는 남지 않는다',
    maxTicks: 2600,
    setup(ctx) {
      R = { log: [], late: [], t0: 0 };
      R.tape = ctx.audio.director.startTape();
      for (const type of TYPES) ctx.events.on(type, (p) => { if (R.done) return; R.log.push({ type, p, tick: ctx.time.tick, want: expected(type, p) }); });
      ctx.duel.start({ ready: 0, foe: 'idle' });
      R.t0 = ctx.time.tick; R.stage = null; R.i = 0;
    },
    script(tick, s, ctx) {
      const n = tick - R.t0; s.clear();
      for (const t of [30, 60, 95]) if (n === t) s.tap('d_attack');
      if (n === 200) s.tap('d_parry');
      if (n === 270) s.tap('d_dash');
      if (n === 280) s.tap('d_dash');                                       // too soon: refused
      s.hold('d_aim', (n > 330 && n < 560) || (n > 640 && n < 720));
      s.hold('d_attack', (n > 372 && n < 540) || (n > 680 && n < 686));     // full charge, then a quick shot
      if (n === 800) s.tap('d_tether');
      if (n === 960) s.tap('d_flourish');
      if (n > 1100 && n % 12 === 0) {
        if (!R.stage) R.stage = staged(ctx.player.eye.clone().addScaledVector(ctx.player.forward(V(0, 0, 0)), 4));
        const e = R.stage[R.i++];
        if (e) ctx.events.emit(e[0], e[1]); else if (!R.end) R.end = n;
      }
      if (R.end && n === R.end + 60) { R.done = true; ctx.duel.stop(); }
    },
    until(ctx) { return R.end && ctx.time.tick - R.t0 >= R.end + 90; },
    assert(ctx) {
      const D = ctx.audio.director, E = R.tape.events; D.stopTape();
      const at = (tick, name) => E.some((e) => e.name === name && e.tick === tick);
      const wanted = R.log.filter((l) => l.want), missing = wanted.filter((l) => !at(l.tick, l.want));
      const kinds = new Set(wanted.map((l) => l.want)), names = new Set(E.map((e) => e.name));
      const old = E.filter((e) => /^(wpn_|imp_|ui_|eq_|en_|pl_hurt|exp_)/.test(e.name)).map((e) => e.name);
      const shot = E.find((e) => e.name === 'duel_lance'), boom = E.find((e) => e.name === 'duel_lance_boom'), gap = shot && boom ? boom.t - shot.t : 0;
      const rush = E.find((e) => e.name === 'duel_foe_rush'), told = rush && R.log.filter((l) => l.p.phase === 'tell' && l.p.attack === 'dash' && l.tick <= rush.tick).pop();
      // the hole: from the shot to the boom every other voice lies at the bottom and nothing loud begins
      const inHole = shot && boom ? E.filter((e) => e !== shot && e !== boom && e.t < boom.t && !/^duel_lance_/.test(e.name) && !/^amb_/.test(e.name) && (!e.stop || e.stop.t > shot.t) && (e.loop || e.t + (DUEL_SOUNDS[e.name] ? DUEL_SOUNDS[e.name].dur : 0.5) > shot.t + 0.03)) : [];
      const loudIn = inHole.filter((e) => { const v = [[e.t, e.volume], ...e.env].filter((x) => x[0] <= shot.t + 0.02 || (x[0] < boom.t && x[0] >= shot.t)); return v[v.length - 1][1] > 0.1; });
      const late = shot && boom ? E.filter((e) => e.t > shot.t + 0.02 && e.t < boom.t && e.volume > 0.1 && !/^amb_/.test(e.name)) : [];
      const bed = shot && R.tape.mix.some((m) => m[1] === 'duck' && Math.abs(m[0] - shot.t) < 0.02 && m[2] >= 24 && m[3] >= gap - 0.01);        // music and ambience
      const wind = E.find((e) => e.name === 'duel_tether_wind' && e.bend.length > 10), lock = wind && E.find((e) => e.name === 'duel_tether_lock' && e.t > wind.t), up = (L) => L.every((x, i) => !i || x[1] >= L[i - 1][1] - 1e-6);
      const pips = E.filter((e) => e.name === 'duel_pip').map((e) => e.variation);
      const open = E.filter((e) => e.loop && !e.stop && /^duel_/.test(e.name)).map((e) => e.name);
      const never = Object.keys(DUEL_SOUNDS).filter((n) => !names.has(n));
      const foeCues = E.filter((e) => /^duel_(foe|tell|shard)_/.test(e.name));
      return [
        ok('모든 사건이 같은 틱에 제 소리를 낸다', wanted.length > 60 && !missing.length, `${wanted.length}건 중 빠짐 ${missing.length} ${missing.slice(0, 6).map((l) => `${l.type}:${l.p.id || l.p.phase || ''}→${l.want}`).join(' ')}`),
        ok('사건 종류', kinds.size >= 40, `${kinds.size}종`),
        ok('옛 완드·적중 표시·옛 적 소리 없음', !old.length, [...new Set(old)].join(' ')),
        ok('충전 눈금 일곱이 차례로 오른다', pips.join(' ') === '0 1 2 3 4 5 6', pips.join(' ')),
        ok('별창: 딱 하고 0.25~0.32초 뒤 굉음', gap >= 0.245 && gap <= 0.325, `${gap.toFixed(3)} s`),
        ok('별창: 딱과 굉음 사이에는 다른 소리가 모두 눌려 있고 새로 크게 시작하는 것이 없다', bed && !loudIn.length && !late.length, `${inHole.length}개 중 남은 것 ${loudIn.map((e) => e.name).join(' ') || '없음'}, 새로 난 것 ${late.map((e) => e.name).join(' ') || '없음'}`),
        ok('속박: 감기는 소리는 갈수록 촘촘하고 크다가 팽팽해지는 틱에 끊기고 꽉', lock && wind.stop && Math.abs(wind.stop.t - lock.t) < 0.005 && up(wind.bend) && up(wind.env) && wind.bend[wind.bend.length - 1][1] > 1.8 * wind.pitch, wind ? `높이 ${wind.pitch}→${wind.bend[wind.bend.length - 1][1]}, 크기 ${wind.volume}→${wind.env[wind.env.length - 1][1]}, 감김 ${(lock ? lock.t - wind.t : 0).toFixed(3)} s` : '없음'),
        ok('묘기 가족마다 제 접촉음', new Set(['wrist', 'circle', 'reverse'].flatMap((f) => Object.values(CONTACT[f]))).size === 8 && ['wrist', 'circle', 'reverse', 'salute'].every((f) => Object.values(CONTACT[f]).every((n) => names.has(n)))),
        ok('돌진: 예고가 끝나는 틱에 박차고 나온다', told && Math.abs(rush.tick - told.tick - RUSH * 120) <= 1, told ? `${rush.tick - told.tick}틱` : '없음'),
        ok('석상의 소리는 모두 홀 안 제자리에', foeCues.length && foeCues.every((e) => e.position), foeCues.length),
        ok('끝나면 도는 소리가 남지 않는다', !open.length, open.join(' ')),
        ok('모르는 이름·오류 없음', !D.stats.unknown.length && !D.stats.errors.length, [...D.stats.unknown, ...D.stats.errors].join(' ')),
        ok('쓰이지 않는 소리 목록(정보)', true, never.join(' ')),
      ];
    },
  },
  {
    name: 'duel_audio_fight',
    desc: '소리: 진짜 결투(공격 네 가지, 베기·쳐내기·순보, 무너짐, 죽음)에서 석상과 검의 모든 사건이 같은 틱에 소리 난다',
    maxTicks: 4200,
    setup(ctx) {
      R = { log: [], t0: 0, order: ['combo', 'dash', 'shards', 'beam', 'combo', 'shards'], k: 0, next: 60 };
      R.tape = ctx.audio.director.startTape();
      for (const type of TYPES) ctx.events.on(type, (p) => { if (!R.done) R.log.push({ type, p: { ...p }, tick: ctx.time.tick, want: expected(type, p) }); });
      ctx.flags.godMode = true;
      ctx.duel.start({ ready: 0, foe: 'idle' });
      R.t0 = ctx.time.tick;
    },
    script(tick, s, ctx) {
      const n = tick - R.t0, F = ctx.duel.foe, e = F.enemy; s.clear();
      if (e && e.alive) { const a = e.getAimPoint(V(0, 0, 0)), E = ctx.player.eye; ctx.player.yaw = Math.atan2(-(a.x - E.x), -(a.z - E.z)); ctx.player.pitch = Math.atan2(a.y - E.y, Math.hypot(a.x - E.x, a.z - E.z)); }
      if (n >= R.next && R.k < R.order.length && !F.attack) { F.force(R.order[R.k++]); R.next = n + 420; R.at = n; }
      const since = n - R.at;
      if (R.k === 1 && since === 47) s.tap('d_parry');                       // the first blow of the string, about on time
      if (R.k === 2 && since === 100) s.tap('d_dash');
      if (R.k === 3 && (since === 72 || since === 100)) s.tap('d_parry');
      if (R.k >= 5 || since > 200) s.hold('d_attack', n % 60 < 5);
      if (R.k === R.order.length && since > 300 && !R.fell) { R.fell = n; ctx.spells.dealDamage(e, 1, { part: 'body', kind: 'slash2', position: e.getAimPoint(V(0, 0, 0)), direction: V(0, 0, -1), normal: V(0, 0, 1), attacker: ctx.player, multiplied: true, poise: 200, strength: 0.8 }); }
      if (R.fell && n === R.fell + 200) ctx.spells.dealDamage(e, 9999, { part: 'body', kind: 'slash2', position: e.getAimPoint(V(0, 0, 0)), direction: V(0, 0, -1), normal: V(0, 0, 1), attacker: ctx.player, multiplied: true, strength: 1 });
      if (R.fell && n === R.fell + 420) { R.done = true; ctx.duel.stop(); R.end = tick; }
    },
    until(ctx) { return R.end && ctx.time.tick > R.end + 30; },
    assert(ctx) {
      const D = ctx.audio.director, E = R.tape.events; D.stopTape();
      const SPACED = new Set(['duel_hurt', 'duel_dodge', 'duel_deny', 'duel_shard_break']);       // at most a few per second by design
      const wanted = R.log.filter((l) => l.want), heard = (l) => E.some((e) => e.name === l.want && (e.tick === l.tick || (SPACED.has(l.want) && e.tick < l.tick && l.tick - e.tick <= 36)));
      const missing = wanted.filter((l) => !heard(l)), tells = R.log.filter((l) => l.p.phase === 'tell').map((l) => l.p.attack), phases = [...new Set(R.log.filter((l) => l.type === DEV.FOE).map((l) => l.p.phase))];
      const open = E.filter((e) => e.loop && !e.stop && /^duel_/.test(e.name)).map((e) => e.name), count = {}; for (const e of E) count[e.name] = (count[e.name] || 0) + 1;
      return [
        ok('네 공격이 모두 나왔다', ['combo', 'dash', 'shards', 'beam'].every((a) => tells.includes(a)), tells.join(' ')),
        ok('석상의 국면', ['tell', 'strike', 'end', 'grab', 'impact', 'footfall', 'stagger', 'death'].every((x) => phases.includes(x)), phases.join(' ')),
        ok('모든 사건이 같은 틱에 제 소리를 낸다', wanted.length > 40 && !missing.length, `${wanted.length}건 중 빠짐 ${missing.length} ${missing.slice(0, 6).map((l) => `${l.type}:${l.p.id || l.p.phase || ''}@${l.tick}→${l.want}`).join(' ')}`),
        ok('돌진의 바람, 날아오는 파편, 광선, 떨어지는 덩어리가 들린다', ['duel_foe_rush', 'duel_shard_fly', 'duel_foe_beam', 'duel_foe_chunk'].every((n) => count[n]), ['duel_foe_rush', 'duel_shard_fly', 'duel_foe_beam', 'duel_foe_chunk'].map((n) => `${n} ${count[n] || 0}`).join(', ')),
        ok('끝나면 도는 소리가 남지 않는다', !open.length, open.join(' ')),
        ok('모르는 이름·오류 없음', !D.stats.unknown.length && !D.stats.errors.length, [...D.stats.unknown, ...D.stats.errors].join(' ')),
        ok('낸 소리(정보)', true, Object.entries(count).filter(([n]) => /^duel_/.test(n)).map(([n, c]) => `${n.slice(5)} ${c}`).join(', ')),
      ];
    },
  },
  {
    name: 'duel_audio_whistle',
    desc: '소리: 묘기의 휘파람은 칼끝의 속도를 따른다 — 빠를 때 크고, 멈추면 없고, 고리는 한 바퀴에 한 번, 닫히기 전에 끝난다',
    maxTicks: 200,
    setup(ctx) { R = { rows: [] }; R.tape = ctx.audio.director.startTape(); ctx.duel.start({ ready: 99, foe: false }); R.t0 = ctx.time.tick; },
    script(tick, s, ctx) {
      const n = tick - R.t0; s.clear();
      if (n === 20) s.tap('d_flourish');
      const a = ctx.duel.sound.air.live, p = ctx.duel.motion.playing;
      if (n > 20 && p) R.rows.push({ t: p.t, name: p.name, level: a ? a.level : 0 });
    },
    until(ctx) { return ctx.time.tick - R.t0 >= 170; },
    assert(ctx) {
      ctx.audio.director.stopTape();
      const { motion, sound } = ctx.duel, bad = { still: [], far: [], rounds: [], close: [] }, said = [];
      const clips = [...motion.clips.values()].filter((c) => c.flourish);
      const tops = (v) => v.map((x, i) => i).filter((i) => v[i] > 8 && v[i] >= Math.max(...v.slice(Math.max(0, i - 3), i + 4)));
      for (const c of clips) {
        const sc = sound.air.of(c.name); if (!sc) { said.push(`${c.name} 없음`); continue; }
        const peak = tops(sc.px), at = (t) => sc.level[Math.round(t * 120)] || 0, beat = (n) => (c.beats.find((b) => b[1] === n) || [])[0];
        if (sc.level.some((l, i) => l > 0.03 && sc.px[i] < 5)) bad.still.push(c.name);
        const ring = beat('write') !== undefined && beat('close') !== undefined;
        for (const w of sc.swings) if ((!ring || w === sc.swings[sc.swings.length - 1]) && !peak.some((i) => Math.abs(i / 120 - w.t) <= 0.035)) bad.far.push(`${c.name}@${Math.round(w.t * 1000)}`);
        if (ring) {
          const n = Math.round(c.rounds || 1), W = sc.swings.filter((w) => w.t > beat('write') && w.t < beat('close'));
          if (W.length !== n || W.some((w, i) => i && (w.level <= W[i - 1].level || sc.rate[Math.round(w.t * 120)] <= sc.rate[Math.round(W[i - 1].t * 120)]))) bad.rounds.push(`${c.name} ${W.length}/${n}`);
          if (at(beat('close')) > 0.02 || at(beat('close') - 0.01) > 0.06) bad.close.push(c.name);
        }
        said.push(`${c.name} ${sc.swings.map((w) => Math.round(w.t * 1000)).join('·')}`);
      }
      const sc = R.rows.length && sound.air.of(R.rows[0].name), mine = R.rows.filter((r) => sc && r.name === R.rows[0].name), off = mine.filter((r) => { const x = (r.t + 0.014) * 120, near = [0, 1].map((k) => sc.level[Math.min(sc.level.length - 1, Math.floor(x) + k)]); return r.level > Math.max(...near) + 0.02 || r.level < Math.min(...near) - 0.02; });
      return [
        ok('모든 묘기에 제 바람이 있다', clips.length >= 12 && clips.every((c) => sound.air.of(c.name)), said.join(', ')),
        ok('칼끝이 5 px보다 느리면 소리가 없다', !bad.still.length, bad.still.join(' ')),
        ok('휘파람의 꼭대기는 칼끝 속도의 꼭대기에서 35 ms 안', !bad.far.length, bad.far.join(' ')),
        ok('고리는 한 바퀴에 한 번, 뒤의 것이 더 크고 높다', !bad.rounds.length, bad.rounds.join(', ')),
        ok('고리가 닫히기 전에 끝난다', !bad.close.length, bad.close.join(' ')),
        ok('게임에서도 그 곡선대로 난다', mine.length > 40 && !off.length && mine.some((r) => r.level > 0.8), `${mine.length}틱, 어긋남 ${off.length}`),
      ];
    },
  },
  {
    name: 'duel_audio_slow',
    desc: '소리: 느린 시간은 음높이를 매끄럽게 낮췄다가 되돌리고, 멈칫(hit-stop)은 건드리지 않는다. 충전과 종소리는 제 속도를 지킨다',
    maxTicks: 400,
    setup(ctx) { R = {}; R.tape = ctx.audio.director.startTape(); ctx.duel.start({ ready: 99, foe: false }); R.t0 = ctx.time.tick; },
    script(tick, s, ctx) {
      const n = tick - R.t0; s.clear();
      if (n === 30) ctx.duel.clock.stop(0.1);
      if (n === 60) { R.mark = R.tape.mix.length; ctx.duel.clock.slow(0.35, 0.3, 'test'); }
    },
    until(ctx) { return ctx.time.tick - R.t0 >= 200; },
    assert(ctx) {
      ctx.audio.director.stopTape();
      const rate = R.tape.mix.filter((m) => m[1] === 'rate'), t60 = 60 / 120, before = rate.filter((m) => m[0] < t60 - 0.01), bend = rate.filter((m) => m[0] >= t60 - 0.01).map((m) => m[2]);
      const low = Math.min(...bend), i = bend.indexOf(low), steps = bend.map((v, k) => Math.abs(v - (k ? bend[k - 1] : 1)));
      const down = bend.slice(0, i + 1).every((v, k, a) => !k || v <= a[k - 1] + 1e-6), up = bend.slice(i).every((v, k, a) => !k || v >= a[k - 1] - 1e-6);
      return [
        ok('멈칫은 음높이를 바꾸지 않는다', !before.length, before.length),
        ok('가장 낮은 음높이', Math.abs(low - Math.pow(0.35, 0.55)) < 0.02, low),
        ok('한 번 내려가고 한 번 올라온다', down && up && bend[bend.length - 1] === 1, `${bend.length}단계, 끝 ${bend[bend.length - 1]}`),
        ok('계단 없이(한 틱에 0.25 이하)', Math.max(...steps) <= 0.25, Math.max(...steps).toFixed(3)),
        ok('충전·눈금·종은 제 속도', ['duel_charge', 'duel_pip', 'duel_full', 'duel_parry_perfect'].every((n) => DUEL_SOUNDS[n].steady)),
      ];
    },
  },
];
