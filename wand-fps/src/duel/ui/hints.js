// OWNER: duel/ui. One line of help the first time a situation comes up. It is gone for good as soon
// as the player has done the thing (or has seen it a few times), and never shown during the title card.
// Defence comes first: a hint about a blow in the air replaces any other at once; the quiet ones wait
// for a quiet moment and never follow each other without a pause.
import { el, css, txt, fade, keycap } from '../../hud/dom.js';
import { smooth } from '../../hud/theme.js';
import { DEV } from '../events.js';
import { HINTS } from './text.js';

const FADE = 0.14, REST = 2.5;                 // s in and out; pause between two quiet lines
/** seen: how often it may come up unused.  long: s it stays at most.  now: may interrupt the quiet ones. */
const RULES = {
  parry: { now: true, seen: 4, long: 1.6 }, shards: { now: true, seen: 3, long: 1.8 }, beam: { now: true, seen: 3, long: 2.6 },
  charge: { now: true, seen: 3, long: 3 },
  attack: { seen: 2, long: 6 }, dash: { seen: 2, long: 4.5 }, aim: { seen: 2, long: 5 }, tether: { seen: 2, long: 5 }, flourish: { seen: 1, long: 4 },
};
const DEFENCE = { dash: 'parry', combo: 'parry', shards: 'shards', beam: 'beam' };

export function createHints(U, A) {
  const { ctx, duel } = U;
  const box = el('div', 'wd-hint', A.bc), keys = el('span', 'wd-hint-k', box), text = el('span', '', box, '');
  const learned = new Set(), seen = {};          // kept while the page lives: a second fight does not teach again
  let cur = null, t0 = 0, until = 0, rest = 0, tell = null, aimT = 0, shotsShort = 0;

  function show(id, long = RULES[id].long) {
    if (learned.has(id) || (seen[id] || 0) >= RULES[id].seen) return false;
    if (cur && cur.id === id) { until = Math.max(until, U.now + long); return true; }
    seen[id] = (seen[id] || 0) + 1;
    cur = { id }; t0 = U.now; until = U.now + long;
    const [caps, words] = HINTS[id];
    keys.textContent = '';
    for (const c of caps) keycap(c, keys);
    txt(text, words);
    return true;
  }
  /** The player has done it. */
  function done(id) {
    learned.add(id);
    if (cur && cur.id === id) until = Math.min(until, U.now + 0.12);
  }

  const on = (t, fn) => ctx.events.on(t, (p) => { if (duel.active) fn(p || {}); });
  on(DEV.ACTION, (p) => { if (p.id === 'slash1' || p.id === 'thrust') done('attack'); if (p.id === 'lance_aim') { done('aim'); aimT = 0; } if (p.id === 'tether') done('tether'); if (p.id === 'flourish') done('flourish'); });
  on(DEV.DASH, () => { done('dash'); if (tell === 'beam') done('beam'); });
  on(DEV.PARRY, (p) => { if (p.source === 'shard') done('shards'); done('parry'); });
  on(DEV.LANCE, (p) => { if (p.phase === 'fire') { if (p.charge > 0.3 || ++shotsShort >= 2) done('charge'); } });
  on(DEV.FOE, (p) => {
    if (p.phase === 'tell') { tell = p.attack; const id = DEFENCE[p.attack]; if (id && U.near(20)) show(id, (p.duration || 0.5) + 0.7); }
    else if (p.phase === 'end' || p.phase === 'stagger' || p.phase === 'death') { tell = null; if (cur && RULES[cur.id].now && cur.id !== 'charge') until = Math.min(until, U.now + 0.2); }
  });

  /** A quiet line for this moment, or null. */
  function quiet() {
    if (tell || U.now < rest || duel.act.id === 'lance_aim' || duel.act.id === 'lance_fire') return null;
    const d = U.foeDistance(), t = duel.fightT;
    if (!learned.has('attack')) return duel.state === 'ready' || t < 8 || d < 5 ? 'attack' : null;
    if (d === Infinity) return null;
    if (d > 7 && t > 1.5 && show.ok('dash') && duel.combat.dash01 >= 1) return 'dash';
    if (d > 8 && t > 5 && show.ok('aim')) return 'aim';
    if (d > 4 && d < 20 && t > 14 && show.ok('tether')) return 'tether';
    if (d > 9 && t > 24 && show.ok('flourish')) return 'flourish';
    return null;
  }
  show.ok = (id) => !learned.has(id) && (seen[id] || 0) < RULES[id].seen;

  return {
    learned,
    reset() { cur = null; tell = null; aimT = 0; rest = U.now + 0.4; fade(box, 0); },
    /** Teach from the start again (playtests, shots). */
    forget() { learned.clear(); for (const k in seen) delete seen[k]; shotsShort = 0; cur = null; },
    show, done,
    draw(dt) {
      if (duel.act.id === 'lance_aim') { aimT += dt; if (aimT > 0.3 && duel.act.charge < 0.3 && !cur) show('charge'); if (cur && cur.id === 'charge' && duel.act.charge > 0.3) until = Math.min(until, U.now + 0.1); }
      else { aimT = 0; if (cur && cur.id === 'charge') until = Math.min(until, U.now); }        // the sight is down: nothing to charge
      const playing = (duel.state === 'ready' || duel.state === 'fight') && ctx.player.alive;
      if (cur && (U.now > until + FADE || !playing)) { if (!RULES[cur.id].now) rest = U.now + REST; cur = null; }
      if (!cur && playing && !U.cardUp()) { const id = quiet(); if (id) show(id); }
      if (!cur || U.blind) { fade(box, 0); return; }
      const a = smooth(0, FADE, U.now - t0) * (1 - smooth(until, until + FADE, U.now));
      fade(box, a);
      css(box, 'transform', `translateY(${(5 * (1 - smooth(0, FADE, U.now - t0))).toFixed(2)}px)`);
    },
    state: () => ({ id: cur && U.now <= until ? cur.id : null, learned: [...learned] }),
  };
}
