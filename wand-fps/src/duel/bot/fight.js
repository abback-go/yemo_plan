// OWNER: duel/bot. A whole fight in numbers: watch() listens to one duel of the demonstration player
// and says how it went. Shared by the playtests, the clips and the tuning runs.
import { DEV } from '../events.js';

const HZ = 120;

/** When a filmed or measured fight is over: the salute has been given (won) or he lies there (lost). */
export const FIGHT_LIMIT = 150;                // s: give up
export const over = (duel) => (duel.state === 'won' && duel.stateT > 4.8) || (duel.state === 'lost' && duel.stateT > 2);

const sum = (o, re) => Object.entries(o).reduce((a, [k, v]) => a + (re.test(k) ? v : 0), 0);
/** Everything stage 1 has to show in the filmed fight, counted in a report: no zero is allowed there. */
export const inventory = (a) => ({ 근접: sum(a.hits, /^(slash1|slash2|thrust)(:lunge|:riposte)?$/), 검기: sum(a.hits, /:ranged/), 순보공격: sum(a.hits, /^dash|:lunge/), 되찌르기: sum(a.hits, /:riposte/), '빠른 별창': sum(a.hits, /:quick/), '충전 별창': sum(a.hits, /:full|:half/), '순보 뒤 슬로': a.slows['slow:lance:dash'] || 0, '공중 슬로': a.slows['slow:lance:air'] || 0, '정확한 쳐내기': a.parry.perfect, '되돌린 파편': a.returned, 속박: a.wraps, 묘기: sum(a.flourishes, /./), 슬라이드: a.slides, 도약: a.jumps, 예: a.salute ? 1 : 0 });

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
  /** Once per tick, after the tick. */
  W.step = () => {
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
    W.live = false;
    const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0), s = W.dist.slice().sort((a, b) => a - b), q = (k) => +(s[Math.floor((s.length - 1) * k)] || 0).toFixed(1);
    return {
      state: duel.state, seconds: +duel.fightT.toFixed(1), won: duel.state === 'won', tells: W.tells, attacksPerMin: +((sum(W.tells) / Math.max(1, duel.fightT)) * 60).toFixed(1),
      quiet: +W.quietMax.toFixed(2), quietAt: +W.quietAt.toFixed(1), parry: W.parry, returned: W.returned, hits: W.hits, dmg: Object.fromEntries(Object.entries(W.dmg).map(([k, v]) => [k, Math.round(v)])), hurt: Math.round(W.hurt), taken: W.taken, low: Math.round(W.low),
      near: +W.near.toFixed(2), dist: [q(0.1), q(0.5), q(0.9)], passes: W.passes, charges: W.charges, slows: W.shown, slow: +(W.slow / HZ).toFixed(1), wraps: W.wraps, slides: W.slides, jumps: W.jumps, speed: +W.speed.toFixed(1),
      flourishes: W.flourishes, salute: W.salute, staggers: duel.foe.stats ? duel.foe.stats.staggers : 0, reels: duel.foe.stats ? duel.foe.stats.reels : 0, blocked: W.blocked, hp: W.hp, actions: W.actions,
    };
  };
  return W;
}
