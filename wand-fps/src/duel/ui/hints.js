// OWNER: duel/ui. One line of help the first time a situation comes up. It is gone for good as soon
// as the player has done the thing (or has seen it a few times), and never shown during the title card.
// Defence comes first: a hint about a blow in the air replaces any other at once; the quiet ones wait
// for a quiet moment, never follow each other without a pause, and leave the picture within a tenth
// of a second when the player does anything at all: a line about the dance has no business beside the sight.
import { el, css, txt, fade, keycap } from '../../hud/dom.js';
import { smooth } from '../../hud/theme.js';
import { DEV } from '../events.js';
import { HINTS } from './text.js';

const IN = 0.08, OUT = 0.08;                   // s
const REST = 2.5, STILL = 0.35;                // s between two quiet lines; s without an action before one comes up
const GLIMPSE = 0.6;                           // s: a line that stood for less was not read and does not count
/** seen: how often it may come up unused.  long: s it stays at most.  now: may interrupt the quiet ones. */
const RULES = {
  parry: { now: true, seen: 4, long: 1.6 }, shards: { now: true, seen: 3, long: 1.8 }, beam: { now: true, seen: 3, long: 2.6 },
  charge: { now: true, seen: 3, long: 6 },
  attack: { seen: 2, long: 6 }, dash: { seen: 2, long: 4.5 }, aim: { seen: 2, long: 5 }, tether: { seen: 2, long: 5 }, flourish: { seen: 1, long: 4 },
};
const DEFENCE = { dash: 'parry', combo: 'parry', shards: 'shards', beam: 'beam' };

export function createHints(U, A) {
  const { ctx, duel } = U;
  const box = el('div', 'wd-hint', A.cc), keys = el('span', 'wd-hint-k', box), text = el('span', '', box, '');
  const learned = new Set(), seen = {};          // kept while the page lives: a second fight does not teach again
  let cur = null, t0 = 0, until = 0, rest = 0, tell = null, stillT = 0, shotsShort = 0, aimed = -1;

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
  /** The line goes out now. */
  function leave() { until = Math.min(until, U.now); }
  /** The player has done it. */
  function done(id) {
    learned.add(id);
    if (cur && cur.id === id) leave();
  }
  const isQuiet = () => cur && !RULES[cur.id].now;
  /** The line is gone from the picture. */
  function drop() {
    if (U.now - t0 < GLIMPSE) seen[cur.id]--;
    if (isQuiet()) rest = U.now + REST;
    cur = null;
  }

  const on = (t, fn) => ctx.events.on(t, (p) => { if (duel.active) fn(p || {}); });
  on(DEV.ACTION, (p) => {
    if (p.id === 'slash1' || p.id === 'thrust') done('attack');
    if (p.id === 'lance_aim') done('aim');
    if (p.id === 'tether') done('tether');
    if (p.id === 'flourish') done('flourish');
    stillT = 0;
    if (isQuiet()) { if (p.id === 'lance_aim' && show.ok('charge')) drop(); else leave(); }        // the line of the sight takes its place at once
  });
  on(DEV.FLOURISH, (p) => { if (p.auto) stillT = -0.5; });       // a link of its own accord: the hands are busy
  on(DEV.DASH, () => { done('dash'); if (tell === 'beam') done('beam'); });
  on(DEV.PARRY, (p) => { if (p.source === 'shard') done('shards'); done('parry'); });
  on(DEV.LANCE, (p) => { if (p.phase === 'fire') { if (p.charge > 0.3 || ++shotsShort >= 2) done('charge'); } });
  on(DEV.FOE, (p) => {
    if (p.phase === 'tell') { tell = p.attack; const id = DEFENCE[p.attack]; if (id && U.near(20)) show(id, (p.duration || 0.5) + 0.7); }
    else if (p.phase === 'end' || p.phase === 'stagger' || p.phase === 'death') { tell = null; if (cur && RULES[cur.id].now && cur.id !== 'charge') leave(); }
  });

  /** A quiet line for this moment, or null. */
  function quiet() {
    if (tell || U.now < rest || stillT < STILL) return null;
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
    reset() { cur = null; tell = null; stillT = 0; rest = U.now + 0.4; fade(box, 0); },
    /** Teach from the start again (playtests, shots). */
    forget() { learned.clear(); for (const k in seen) delete seen[k]; shotsShort = 0; cur = null; },
    show, done,
    draw(dt) {
      const act = duel.act, playing = (duel.state === 'ready' || duel.state === 'fight') && ctx.player.alive;
      stillT = act.id === 'idle' ? stillT + dt : 0;
      if (cur && (!playing || (isQuiet() ? stillT <= 0 : cur.id === 'charge' && act.id !== 'lance_aim'))) leave();        // the sight is down: nothing to charge
      if (cur && U.now >= until + OUT) drop();
      if (!cur && playing && act.id === 'lance_aim' && aimed !== act.serial) { aimed = act.serial; show('charge'); }      // once for every time he takes aim
      if (!cur && playing && !U.cardUp()) { const id = quiet(); if (id) show(id); }
      if (!cur || U.blind) { fade(box, 0); return; }
      const come = smooth(0, IN, U.now - t0);
      fade(box, come * (1 - smooth(until, until + OUT, U.now)));
      css(box, 'transform', `translateX(${(-6 * (1 - come)).toFixed(2)}px)`);
    },
    state: () => ({ id: cur && U.now <= until ? cur.id : null, learned: [...learned] }),
  };
}
