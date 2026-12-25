// OWNER: duel/ui. Everything of the duel that is drawn as DOM over the picture. The fight is the show:
// what stands is thin and at the rim, what appears in the middle is gone within a quarter of a second.
//
//   marks.js    dot, blows given and taken, attack from out of sight     bars.js   foe, player, title card
//   hints.js    one line of help per new situation                       menus.js  pause, fall, record
//   options.js  what the player may set                                  text.js   every word
//
// The campaign's HUD (src/hud) stays the host: it gives the scaled anchors, hides everything when
// flags.hud is off, and runs the menus. It calls attach(S) once while it is being created.
//
// Time: U.now is real time while the game is not paused. Hit-stop and slow motion do not touch it.
//
// For other modules:
//   duel.ui.record()       { time, hits, perfect, combo, taken } of the running or finished fight
//   duel.ui.showResults()  open the record panel now (it opens by itself only when flags.menus is on)
//   duel.ui.hud            false hides the duel's HUD (menus stay)
//   duel.ui.options        see options.js      duel.ui.state()   snapshot for playtests
import { el, css, fade, keycap } from '../../hud/dom.js';
import { smooth } from '../../hud/theme.js';
import { DEV } from '../events.js';
import { CSS } from './style.js';
import { createMarks } from './marks.js';
import { createFoeBar, createPlayerBar, CARD } from './bars.js';
import { createHints } from './hints.js';
import { createOptions } from './options.js';
import { createMenus } from './menus.js';
import { TEXT } from './text.js';

const COMBO_GAP = 2;                // s without a hit after which a string of hits is over
const FALL = 0.3;                   // s from the last blow taken to the retry screen
const AGAIN = 0.8;                  // s until the foe acts in every fight after the first
const NOTHING = Object.freeze({});  // key map while the record or the fall is on the screen
const STRIKES = new Set(['slash1', 'slash2', 'thrust', 'lance_aim', 'lance_fire', 'tether']);     // the title card makes way at once
const LEGS = new Set(['forward', 'back', 'left', 'right']);

export function createUi(ctx, duel) {
  const U = { ctx, duel, S: null, root: null, now: 0, last: null, options: null };
  let marks = null, foe = null, me = null, hints = null, menus = null, style = null;
  let fresh = true;                 // the next fight opens with the title card
  let run = null, held = null, wonAt = -1, bow = -1;                  // bow: U.now when the salute of the victory began
  let free = null, freeT = 0, caught = false;       // line for a mouse that is not caught; it has been caught before
  const fingers = new Set();        // keys that are down (play mode)

  const alive = () => (duel.foe.enemy && duel.foe.enemy.alive ? duel.foe.enemy : null);
  U.foeDistance = () => { const e = alive(); return e ? Math.hypot(e.position.x - ctx.player.position.x, e.position.z - ctx.player.position.z) : Infinity; };
  U.near = (m) => U.foeDistance() <= m;
  U.cardUp = () => foe.cardUp;
  U.cardGone = () => me.arrive();
  /** How far the instruments have left after the last blow, 0..1. The blade raised in the salute passes over both of them: they make way as it starts. */
  U.curtain = () => (duel.state !== 'won' ? 0 : Math.max(smooth(1.0, 1.7, duel.stateT), bow < 0 ? 0 : smooth(0.02, 0.16, U.now - bow)));
  U.record = () => ({ time: duel.fightT, hits: run.hits, perfect: run.perfect, combo: run.best, taken: Math.round(run.taken) });
  const freshRun = () => ({ hits: 0, perfect: 0, combo: 0, best: 0, taken: 0, lastHit: -9 });
  run = freshRun();

  // ------------------------------------------------------------------ what happens in the fight
  const on = (t, fn) => ctx.events.on(t, (p) => { if (duel.active && U.S) fn(p || {}); });
  on(DEV.HIT, (p) => {
    run.hits++;
    run.combo = U.now - run.lastHit <= COMBO_GAP ? run.combo + 1 : 1;
    run.lastHit = U.now; run.best = Math.max(run.best, run.combo);
    marks.hit(p); if (!p.blocked) foe.hit();
  });
  on(DEV.ACTION, (p) => { if (STRIKES.has(p.id)) foe.clear(CARD.quick); });
  on(DEV.PARRY, (p) => { if (p.chain) return; if (p.perfect) run.perfect++; marks.parry(p); });
  on(ctx.EV.PLAYER_DAMAGED, (p) => { run.taken += p.amount || 0; run.combo = 0; run.lastHit = -9; marks.wound(p); me.hurt(); });
  on(DEV.FOE, (p) => { marks.tell(p); if (p.phase === 'stagger') foe.stagger(p.duration || 1.4); });
  on(DEV.DENY, (p) => me.deny(p.action));

  // ------------------------------------------------------------------ menus
  /** The keys of the fight mean nothing on the last two screens (combat and legs would still obey them). */
  function hold(yes) {
    const I = ctx.input;
    if (yes && I.bindings !== NOTHING) { held = I.bindings; duel.input.flush(); I.bindings = NOTHING; } else if (!yes && held) { if (I.bindings === NOTHING) I.bindings = held; held = null; }
  }
  /** A walking key held through a menu goes on walking: the browser reports no second press. */
  function walkOn() { for (const c of fingers) { const a = ctx.input.bindings[c]; if (LEGS.has(a)) ctx.input.raw[a] = true; } }
  function listen() {
    if (ctx.mode !== 'play') return;
    const S = U.S, over = () => S.menu === 'death' || S.menu === 'results';
    window.addEventListener('keydown', (e) => { fingers.add(e.code); });
    window.addEventListener('keyup', (e) => { fingers.delete(e.code); });
    window.addEventListener('blur', () => fingers.clear());
    document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) caught = true; });
    window.addEventListener('mousedown', () => { if (duel.active && S.menu === null && !document.pointerLockElement) S.lock(); });
    // with the mouse still locked, presses arrive at the canvas and not at the layer
    window.addEventListener('mousedown', (e) => { if (over() && !e.button && document.pointerLockElement) menus.answer(); });
    window.addEventListener('keydown', (e) => { if (!e.repeat || /^Arrow/.test(e.code)) { if (S.menu && menus.key(e.code)) e.preventDefault(); } });
  }

  const api = {
    hud: true,
    get options() { return U.options; },
    record: () => U.record(),
    /** hud/index.js, while it is being created: S is its shared state (anchors, scale, menus). */
    attach(S) {
      U.S = S;
      style = document.createElement('style'); style.id = 'wd-style'; style.textContent = CSS; document.head.appendChild(style);
      U.root = el('div', 'wd-root', S.root);
      const A = S.makeAnchors(U.root);
      marks = createMarks(U, A); foe = createFoeBar(U, A); me = createPlayerBar(U, A); hints = createHints(U, A);
      U.options = createOptions(ctx, duel);
      U.options.apply();
      S.onMenu = (name) => { hold(name === 'death' || name === 'results'); if (name === null && duel.active) walkOn(); if (menus) menus.opened(name); };
      free = el('div', 'wd-hint', A.cc);
      keycap('클릭', el('span', 'wd-hint-k', free)); el('span', '', free, TEXT.unlocked); fade(free, 0);
      css(U.root, 'display', 'none');
      listen();
    },
    /** hud/menus.js: the layers that take the place of the campaign's. */
    layers(S) { menus = createMenus(U, S); return menus.layers; },
    /** How "again" starts: straight into it, no card. */
    again() { const o = { ...duel.lastOpts }; if (o.ready === undefined) o.ready = AGAIN; return o; },
    showResults() { if (U.S.menu !== 'results') ctx.hud.menu('results'); },

    start() { ctx.hudRoot.classList.add('duel'); fresh = true; },
    reset() {
      if (U.S.menu === 'results') ctx.hud.menu(null);  // a new fight never starts under the record of the last
      hold(false);
      U.now += 1;                                    // nothing of the last fight is still "a moment ago"
      run = freshRun(); wonAt = bow = -1;
      const card = fresh && duel.withFoe; fresh = false;
      marks.reset(); foe.reset(card); me.reset(card); hints.reset(); walkOn();
      css(U.root, 'display', api.hud ? '' : 'none');
    },
    stop() { hold(false); ctx.hudRoot.classList.remove('duel'); css(U.root, 'display', 'none'); },
    dispose() { if (style) style.remove(); },

    frame(dt) {
      const S = U.S;
      if (!S) return;
      U.options.tick();
      U.now += dt;
      // ---- the end of the fight
      if (ctx.flags.menus && S.menu === null) {
        if (duel.state === 'won' && dt > 0) {
          // his fall, then the salute, then the record
          if (duel.act.id === 'salute') wonAt = duel.stateT;
          if (duel.stateT > 0.9 + (duel.motion.SALUTE_TIME || 1.6) + 1 || (wonAt > 0 && duel.act.id !== 'salute' && duel.stateT > wonAt + 0.15)) api.showResults();
        }
        // the browser refused the mouse after a pause: back to the menu instead of a blind fight
        if (S.lockError && S.resumed && caught && !ctx.input.locked) { ctx.hud.menu('pause'); ctx.game.setPaused(true); S.lockError = true; S.resumed = false; }
      }
      if (bow < 0 && duel.state === 'won' && duel.act.id === 'salute') bow = U.now;
      css(U.root, 'display', api.hud ? '' : 'none');
      if (!api.hud || !S.hudOn()) return;
      freeT = ctx.mode === 'play' && !ctx.input.locked ? freeT + dt : 0;
      U.blind = freeT > 0.6;
      fade(free, U.blind ? 1 : 0);
      marks.draw(dt); foe.draw(dt); me.draw(dt); hints.draw(dt);
    },
    get fallDelay() { return FALL; },
    hints: { forget: () => hints.forget(), show: (id) => hints.show(id), done: (id) => hints.done(id) },
    key: (code) => menus.key(code),
    state: () => ({ now: U.now, last: U.last, run: { ...run }, menu: U.S ? U.S.menu : null, ...marks.state(), foe: foe.state(), me: me.state(), hint: hints.state(), card: foe.cardUp }),
  };
  return api;
}
