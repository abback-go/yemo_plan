// OWNER: duel/bot. A whole fight in numbers: watch() listens to one duel of the demonstration player
// and says how it went. Shared by the playtests, the clips and the tuning runs.
import * as THREE from 'three';
import { DEV } from '../events.js';
import { wrapA } from '../../ai/kit/rig.js';

const HZ = 120;

/** When a filmed or measured fight is over: the salute has been given (won) or he lies there (lost). */
export const FIGHT_LIMIT = 150;                // s: give up
export const over = (duel) => (duel.state === 'won' && duel.stateT > 4.8) || (duel.state === 'lost' && duel.stateT > 2);

const sum = (o, re) => Object.entries(o).reduce((a, [k, v]) => a + (re.test(k) ? v : 0), 0);
/** Everything stage 1 has to show in the filmed fight, counted in a report, and how it has to look (film below): no zero is allowed there. */
export const inventory = (a) => ({ 근접: sum(a.hits, /^(slash1|slash2|thrust)(:lunge|:riposte)?$/), 검기: sum(a.hits, /:ranged/), 순보공격: sum(a.hits, /^dash|:lunge/), 되찌르기: sum(a.hits, /:riposte/), '빠른 별창': sum(a.hits, /:quick/), '충전 별창': sum(a.hits, /:full|:half/), '순보 뒤 슬로': a.slows['slow:lance:dash'] || 0, '공중 슬로': a.slows['slow:lance:air'] || 0, '정확한 쳐내기': a.parry.perfect, '되돌린 파편': a.returned, 속박: a.wraps, 묘기: sum(a.flourishes, /./), 슬라이드: a.slides, 도약: a.jumps, 예: a.salute ? 1 : 0, ...film(a) });

/**
 * What a spectator of the filmed fight has to put up with, and what he is owed (critic round 1). Limits, not wishes:
 * a fight outside them is not filmed (tools/pickseed.mjs asks inventory()) and duel_accept_film measures the chosen one.
 */
export const FILM = {
  swings: 3,            // times the picture is thrown one way and back again (10 degrees each) within half a second
  yaw95: 150,           // deg/s: 95 % of the pictures turn slower than this
  astray: 0.05,         // share of the fight in which his breast is more than 20 degrees from the middle
  gone: 0.2,            // s he may be out of the picture at a stretch
  idle: 0.6,            // s without an action
  kneel: 1,             // s from his knee touching the floor to the next blow
  aim: 3,               // degrees off his breast when a shot leaves
  beam: 1,              // s the furnace burns at least, once
  mid: [40, 55],        // s: when that should be, the turn of the fight
  clean: 1.5,           // s before the last blow in which the player is not struck
  killAim: 6, killHold: 8,   // degrees: his breast from the middle when he is struck down / until he breaks apart
};
/** In the middle of the fight the furnace burnt long enough, he left its line with one step, unhurt, and answered at once. */
export const whole = (b) => b.at >= FILM.mid[0] && b.at <= FILM.mid[1] && b.burn >= FILM.beam && b.dash && b.answer && !b.hurt;
/** Marks of a report, 0 (outside the limit) or 1 .. 4 (the farther inside the better): the seed with the calmest picture wins. */
export function film(r) {
  const c = r.film, e = c.end, F = FILM, mark = (ok, good) => (ok ? 1 + Math.round(3 * Math.min(1, Math.max(0, good))) : 0);
  return {
    '되튀지 않는 시점': mark(c.swings.length <= F.swings, 1 - c.swings.length / F.swings),
    '차분한 회전': mark(c.yaw95 <= F.yaw95, (F.yaw95 - c.yaw95) / 50),
    '석상을 놓치지 않는 눈': mark(c.astray <= F.astray && c.gone <= F.gone, 1 - c.astray / F.astray),
    '놀지 않는 손': mark(c.idle <= F.idle, 1 - c.still * 10),
    '무너지면 때린다': mark(c.kneel <= F.kneel, 1 - c.kneel),
    '조준한 별창': mark(c.shots.length && c.shots.every((s) => s.hit && s.off <= F.aim), 1),
    '온전한 광선': mark(c.beams.some(whole), c.beams.length ? (c.beams[0].at > 20 ? 1 : 0.4) - 0.34 * (c.beams.length - 1) : 0),        // best if nobody has seen it before, and it is not shown again and again
    '깨끗한 막타': mark(e && /^(riposte|spear)$/.test(e.with) && e.clean >= F.clean && e.off <= F.killAim && e.most <= F.killHold && e.swings === 0, 1),
  };
}

export function watch(ctx) {
  const duel = ctx.duel, W = {
    t0: ctx.time.tick, n: 0, hits: {}, dmg: {}, shown: {}, tells: {}, parry: { perfect: 0, normal: 0, chain: 0 }, taken: {}, hurt: 0,
    quiet: 0, quietMax: 0, quietAt: 0, near: 99, dist: [], actions: {}, slow: 0, slows: 0, wraps: 0, returned: 0, passes: 0, charges: 0, flourishes: {}, salute: false,
    speed: 0, slides: 0, jumps: 0, low: 100, hp: [], wins: false, press: 0, blocked: 0,
  };
  let last = ctx.time.tick, busy = null;
  const on = (type, fn) => ctx.events.on(type, (p) => { if (W.live) fn(p || {}); });
  W.live = true;
  const add = (o, k, v = 1) => { o[k] = (o[k] || 0) + v; };
  on(DEV.HIT, (p) => { const k = p.id + (p.ranged && !p.id.startsWith('lance') ? ':ranged' : '') + (p.id === 'lance_fire' ? (p.charge >= 0.99 ? ':full' : p.charge > 0.3 ? ':half' : ':quick') : '') + (p.variant && p.id === 'thrust' ? ':' + p.variant : ''); add(W.hits, k); add(W.dmg, k, p.amount); if (p.id === 'shard_return') W.returned++; });
  on(DEV.PARRY, (p) => { if (p.chain) W.parry.chain++; else if (p.perfect) W.parry.perfect++; else W.parry.normal++; });
  on(DEV.PLAYER_HIT, (p) => { add(W.taken, p.attack, p.amount); W.hurt += p.amount; });
  on(DEV.ACTION, (p) => { if (p.id !== 'idle') add(W.actions, p.id); });
  on(DEV.DASH, (p) => { if (p.mode === 'pass') W.passes++; else if (p.mode === 'charge') W.charges++; });
  on(DEV.FLOURISH, (p) => add(W.flourishes, (p.auto ? 'auto:' : '') + p.name));
  on(DEV.TETHER, (p) => { if (p.phase === 'taut') W.wraps++; });
  on(DEV.SLOW, (p) => { if (p.on) add(W.shown, 'slow:' + p.reason + (p.reason === 'lance' ? (ctx.player.grounded ? ':dash' : ':air') : '')); });
  on(DEV.FOE, (p) => {
    if (p.phase === 'tell') { add(W.tells, p.attack); busy = p.attack; }
    if (p.phase === 'block') W.blocked++;
    if (p.phase === 'end') { busy = null; last = ctx.time.tick; }
  });
  // ---- what the spectator sees, picture by picture
  const cam = [], shots = [], beams = [], knees = [], idles = [], _f = new THREE.Vector3(), _c = new THREE.Vector3();
  let struck = -1e9, end = null, idle0 = -1, fire = null, still = 0;
  const now = () => ctx.time.tick / HZ, lost = () => { const e = duel.foe.enemy; if (!e) return 0; _c.copy(e.dying || !e.alive ? duel.foe.anchors.chest : e.getAimPoint(_c)).sub(ctx.player.eye); return _c.angleTo(ctx.player.forward(_f)) * 180 / Math.PI; };
  W.frame = () => {
    const C = ctx.render.camera, e = duel.foe.enemy;
    if (!e || (duel.state !== 'fight' && !(end && now() - end.t < 3))) return;
    C.getWorldDirection(_f); _c.copy(duel.foe.anchors.chest).sub(C.position);
    const a = _c.angleTo(_f) * 180 / Math.PI, p = _c.clone().applyQuaternion(C.quaternion.clone().invert()), half = Math.tan((C.fov * Math.PI) / 360);
    cam.push({ t: now(), yaw: Math.atan2(-_f.x, -_f.z), a, out: p.z >= 0 || Math.abs(p.x / -p.z) > half * 16 / 9 || Math.abs(p.y / -p.z) > half, fight: duel.state === 'fight' && !e.dying });
  };
  duel.bot.eyes.add(W.frame);
  on(DEV.LANCE, (p) => { if (p.phase === 'fire') { fire = { t: +duel.fightT.toFixed(2), charge: +p.charge.toFixed(2), off: +lost().toFixed(1), hit: false, serial: p.serial }; shots.push(fire); } });
  on(DEV.HIT, (p) => {
    if (p.id === 'lance_fire' && fire) fire.hit = true;
    for (const k of knees) if (k.after === null && p.id) k.after = now() - k.t;
    const b = beams[beams.length - 1]; if (b && now() - b.t < 2.2) b.answer = true;
    if (p.killed) end = { t: now(), with: p.id === 'lance_fire' && p.charge >= 0.99 ? 'spear' : p.id === 'thrust' && p.variant === 'riposte' ? 'riposte' : p.id, clean: +Math.min(99, now() - struck).toFixed(2), off: +lost().toFixed(1) };
  });
  on(DEV.PLAYER_HIT, (p) => { struck = now(); if (p.attack === 'beam' && beams.length) beams[beams.length - 1].hurt++; });
  on(DEV.DASH, () => { const b = beams[beams.length - 1]; if (b && b.burn === 0 && now() - b.t < 1) b.dash = true; });
  on(DEV.FOE, (p) => {
    const b = beams[beams.length - 1];
    if (p.attack === 'beam') { if (p.phase === 'strike') beams.push({ t: now(), at: +duel.fightT.toFixed(1), burn: 0, dash: false, answer: false, hurt: 0 }); else if (p.phase === 'end' && b && b.burn === 0) b.burn = +(now() - b.t).toFixed(2); }
    if (p.phase === 'kneel') knees.push({ t: now(), at: +duel.fightT.toFixed(1), after: null });
  });
  function spectator() {
    const l = cam.filter((c) => c.fight), yaw = []; let y = 0;
    for (let i = 0; i < cam.length; i++) { if (i) y += wrapA(cam[i].yaw - cam[i - 1].yaw) * 180 / Math.PI; yaw.push(y); }
    /** Pictures from which on it goes `a` degrees one way and `a` back within half a second. */
    const swings = (from, to, a) => { const out = []; for (let k = from; k < to; k++) { let hi = 0, lo = 0, hit = false; for (let i = 1; i <= 30 && k + i < to && !hit; i++) { const d = yaw[k + i] - yaw[k]; hi = Math.max(hi, d); lo = Math.min(lo, d); hit = (hi > a && hi - d > a) || (lo < -a && d - lo > a); } if (hit) { out.push(+(cam[k].t - W.t0 / HZ).toFixed(1)); k += 30; } } return out; };
    const v = []; let run = 0, gone = 0, astray = 0;
    l.forEach((c, i) => { if (i) v.push(Math.abs(wrapA(c.yaw - l[i - 1].yaw)) * 60 * 180 / Math.PI); if (c.a > 20) astray++; run = c.out ? run + 1 / 60 : 0; gone = Math.max(gone, run); });
    v.sort((a, b) => a - b);
    const from = end ? cam.findIndex((c) => c.t >= end.t - 1e-6) : -1, tail = from < 0 ? [] : cam.slice(from).filter((c) => c.t <= (end.gone || end.t + 0.9));
    return {
      swings: swings(0, l.length, 10), yaw95: +(v[Math.floor(v.length * 0.95)] || 0).toFixed(0), yawMax: +(v[v.length - 1] || 0).toFixed(0), astray: +(astray / Math.max(1, l.length)).toFixed(3), gone: +gone.toFixed(2),
      idle: +Math.max(0, ...idles.map((i) => i[1])).toFixed(2), idles: idles.filter((i) => i[1] > FILM.idle), still: +(still / Math.max(1, l.length * 2)).toFixed(3),
      kneel: +Math.max(0, ...knees.map((k) => (k.after === null ? 9 : k.after))).toFixed(2), knees: knees.length, shots, beams,
      end: end && { with: end.with, clean: end.clean, off: end.off, most: +Math.max(0, ...tail.map((c) => c.a)).toFixed(1), swings: from < 0 ? 0 : swings(Math.max(0, from - 1), from + tail.length, 3).length, seconds: +((end.gone || 0) - end.t).toFixed(2) },
    };
  }
  /** Once per tick, after the tick. */
  W.step = () => {
    if (end && !end.gone && duel.state === 'won') end.gone = now();       // he has broken apart
    const lazy = duel.state === 'fight' && duel.act.id === 'idle' && !(duel.foe.enemy && duel.foe.enemy.dying);
    if (lazy) { still++; if (idle0 < 0) idle0 = ctx.time.tick; } else if (idle0 >= 0) { idles.push([+duel.fightT.toFixed(1), +((ctx.time.tick - idle0) / HZ).toFixed(2)]); idle0 = -1; }
    if (duel.state !== 'fight') { last = ctx.time.tick; busy = null; } else {
      W.n++;
      const P = ctx.player, e = duel.foe.enemy;
      if (e) { const d = Math.hypot(e.position.x - P.position.x, e.position.z - P.position.z); W.near = Math.min(W.near, d); if (W.n % 12 === 0) W.dist.push(d); if (W.n % 120 === 0) W.hp.push(Math.round(e.health)); }
      if (busy || (e && e.dying)) last = ctx.time.tick;          // struck down he owes no more pressure
      const q = (ctx.time.tick - last) / HZ; if (q > W.quietMax) { W.quietMax = q; W.quietAt = duel.fightT; }
      W.speed = Math.max(W.speed, P.dashing ? 0 : P.moveSpeed); W.low = Math.min(W.low, P.health);
      if (P.state === 'slide' && !W.sliding) W.slides++; W.sliding = P.state === 'slide';
      if (W.floor && !P.grounded) W.jumps++; W.floor = P.grounded;
      if (ctx.time.slow < 0.999) W.slow++;
    }
    if (duel.act.id === 'salute') W.salute = true;
  };
  W.report = () => {
    W.live = false; duel.bot.eyes.delete(W.frame);
    const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0), s = W.dist.slice().sort((a, b) => a - b), q = (k) => +(s[Math.floor((s.length - 1) * k)] || 0).toFixed(1);
    return {
      state: duel.state, seconds: +duel.fightT.toFixed(1), won: duel.state === 'won', tells: W.tells, attacksPerMin: +((sum(W.tells) / Math.max(1, duel.fightT)) * 60).toFixed(1),
      quiet: +W.quietMax.toFixed(2), quietAt: +W.quietAt.toFixed(1), parry: W.parry, returned: W.returned, hits: W.hits, dmg: Object.fromEntries(Object.entries(W.dmg).map(([k, v]) => [k, Math.round(v)])), hurt: Math.round(W.hurt), taken: W.taken, low: Math.round(W.low),
      near: +W.near.toFixed(2), dist: [q(0.1), q(0.5), q(0.9)], passes: W.passes, charges: W.charges, slows: W.shown, slow: +(W.slow / HZ).toFixed(1), wraps: W.wraps, slides: W.slides, jumps: W.jumps, speed: +W.speed.toFixed(1),
      flourishes: W.flourishes, salute: W.salute, staggers: duel.foe.stats ? duel.foe.stats.staggers : 0, reels: duel.foe.stats ? duel.foe.stats.reels : 0, blocked: W.blocked, hp: W.hp, actions: W.actions,
      film: spectator(),
    };
  };
  return W;
}
