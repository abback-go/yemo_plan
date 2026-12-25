// OWNER: duel/ui. The two standing instruments.
//   foe     top centre: his name, a hair-thin line of health with the lag of the last blows, and ten
//           stone tiles of poise under it that break away one by one. In the opening the name first
//           stands large in the upper left, the side the sword never rests on, beside a rule of gold
//           that runs down; then it goes out and the instrument draws itself from the middle.
//   player  bottom left: health, and one lozenge each for the dash and the binding that fills
//           from below while it recovers.
import { el, svg, svgIcon, css, txt, attr, fade, keycap, r2 } from '../../hud/dom.js';
import { clamp, smooth, easeOutCubic, easeOutBack } from '../../hud/theme.js';
import { FLAME_ICON } from '../../hud/icons.js';
import { TEXT } from './text.js';

const TILES = 10, CARD_H = 150;        // CARD_H: length of the card's rule (style.js)
/** Seconds of the opening: the card stands until `hold`; `settle` later the instrument is in place. It
 *  goes out in `out`, or in `quick` when the player strikes or takes aim: no blade ever crosses it. */
export const CARD = { hold: 1.55, settle: 0.6, out: 0.35, quick: 0.09, skip: 0.1 };        // skip: sent away before this it never comes up

/** Falls behind a dropping value: waits, then follows. */
function lag(wait, rate) {
  return {
    v: 1, last: 1, t: -9,
    step(x, now, dt) {
      if (x < this.last - 1e-4) this.t = now + wait;
      this.last = x;
      if (x >= this.v) this.v = x;
      else if (now > this.t) { this.v += (x - this.v) * (1 - Math.exp(-dt * rate)); if (this.v - x < 0.002) this.v = x; }
      return this.v;
    },
    set(x) { this.v = this.last = x; this.t = -9; },
  };
}

export function createFoeBar(U, A) {
  const { ctx, duel } = U;
  const box = el('div', 'wd-foe', A.tc);
  el('div', 'wd-veil', box);
  const card = el('div', 'wd-card', A.cc);
  const rule = el('i', 'wd-card-r', card), stud = el('i', 'wd-card-d', card);
  const words = [el('div', 'wd-card-k', card, TEXT.place), el('div', 'wd-card-n', card, TEXT.foe), el('div', 'wd-card-s', card, TEXT.card)];
  el('div', 'wd-foe-n', box, TEXT.foe);
  const gauge = el('div', 'wd-gauge', box);
  const bar = el('div', 'wd-fb', gauge);
  const ghost = el('div', 'wd-fb-g', bar), fill = el('div', 'wd-fb-f', bar), edge = el('div', 'wd-fb-e', bar);
  const ends = [el('i', 'wd-fb-end l', gauge), el('i', 'wd-fb-end r', gauge)];
  const row = el('div', 'wd-poise', gauge), tiles = [];
  for (let i = 0; i < TILES; i++) {
    const t = el('div', 'wd-tile', row);
    tiles.push({ f: el('i', '', t), chip: el('b', '', t), v: 1, t0: -9 });
  }
  const L = lag(0.42, 6.5);
  // leave: when the card began to go out (-1: it stands), over `out` seconds
  const st = { t0: -9, card: false, leave: -1, out: CARD.out, hp: 1, hitT: -9, stagger: null, deadT: -1, poise: 1 };
  const cardUp = () => st.card && (st.leave < 0 || U.now - st.leave < CARD.settle);

  return {
    /** card: play the title card (first fight), otherwise the gauge is simply there. */
    reset(withCard) {
      Object.assign(st, { t0: U.now, card: withCard, leave: -1, out: CARD.out, hp: 1, hitT: -9, stagger: null, deadT: -1, poise: 1 });
      L.set(1);
      for (const t of tiles) { t.v = 1; t.t0 = -9; }
    },
    get cardUp() { return cardUp(); },
    hit() { st.hitT = U.now; this.clear(); },
    /** The fight does not wait for the card: it gives way as soon as the two are close or a blade is drawn back. */
    clear(out = CARD.out) {
      if (!st.card) return;
      if (st.leave >= 0) {                         // on its way out already: at most faster, from where it is
        if (out < st.out) { st.leave = U.now - out * clamp((U.now - st.leave) / st.out, 0, 1); st.out = out; }
        return;
      }
      if (U.now - st.t0 < CARD.skip) { st.card = false; st.t0 = U.now; } else { st.leave = U.now; st.out = out; }
      U.cardGone();
    },
    stagger(seconds) { st.stagger = { t0: U.now, dur: Math.max(0.3, seconds) }; for (const t of tiles) t.t0 = U.now; },
    draw(dt) {
      const e = duel.foe.enemy;
      if (!e && st.deadT < 0 && !duel.withFoe) { fade(box, 0); fade(card, 0); return; }
      const age = U.now - st.t0;
      if (st.card && st.leave < 0 && (age >= CARD.hold || U.near(9))) this.clear();
      // ---- values
      if (e) st.hp = clamp(e.health / (e.maxHealth || duel.foe.FOE.health), 0, 1);
      if ((duel.state === 'won' || (e && (!e.alive || e.dying))) && st.deadT < 0) { st.deadT = U.now; st.hp = 0; }
      const dead = st.deadT >= 0, gone = dead ? smooth(1.0, 1.7, U.now - st.deadT) : 0;
      // ---- the card. The words come out of the rule one after the other
      const gone01 = !st.card ? 1 : st.leave < 0 ? 0 : smooth(0, st.out, U.now - st.leave);
      fade(card, st.card ? smooth(0, 0.2, age) * (1 - gone01) : 0);
      if (st.card && gone01 < 1) {
        const r = easeOutCubic((age - 0.05) / 0.55);
        css(rule, 'transform', `scaleY(${r2(r)})`); css(stud, 'transform', `translateY(${r2(CARD_H * r)}px) rotate(45deg)`);
        words.forEach((w, i) => { const u = easeOutCubic((age - [0.22, 0.1, 0.34][i]) / 0.45); css(w, 'opacity', String(r2(u))); css(w, 'transform', `translateX(${r2(-16 * (1 - u))}px)`); });
      }

      // ---- the instrument draws itself from the middle as soon as the card is out of the way
      const draw = st.card ? (st.leave < 0 ? 0 : easeOutCubic((U.now - st.leave - 0.6 * st.out) / 0.45)) : easeOutCubic(age / 0.3);
      fade(box, draw * (1 - gone));
      css(gauge, 'transform', `scaleX(${r2(Math.max(0.02, draw))})`);
      if (gone >= 1 || draw <= 0) return;

      // ---- health
      const g = L.step(st.hp, U.now, dt), flash = 1 - smooth(0, 0.16, U.now - st.hitT);
      css(fill, 'width', `${r2(st.hp * 100)}%`);
      css(ghost, 'width', `${r2(g * 100)}%`);
      css(edge, 'left', `${r2(st.hp * 100)}%`);
      css(edge, 'opacity', String(r2(st.hp > 0.003 && st.hp < 0.999 ? 0.35 + 0.65 * flash : 0)));
      for (const n of ends) css(n, 'opacity', String(r2(0.75 + 0.25 * flash)));

      // ---- poise
      const s = st.stagger, su = s ? (U.now - s.t0) / s.dur : 2;
      if (s && su >= 1) { st.stagger = null; for (const t of tiles) t.v = 0; }
      const open = !!st.stagger;
      const now01 = dead || open ? 0 : clamp((duel.foe.poise || 0) / (duel.foe.maxPoise || 100), 0, 1);
      // back on his feet: the tiles set themselves again quickly instead of all at once
      st.poise = now01 < st.poise ? now01 : Math.min(now01, st.poise + dt * 2.4);
      tiles.forEach((t, i) => {
        const v = clamp(st.poise * TILES - i, 0, 1);
        if (v < 0.02 && t.v >= 0.02) t.t0 = U.now;                 // this one breaks away
        t.v = v;
        css(t.f, 'width', `${r2((open ? clamp((1 - su) * TILES - i, 0, 1) : v) * 100)}%`);
        const a = (U.now - t.t0) / 0.32;
        css(t.chip, 'opacity', String(r2(a < 1 ? 1 - a * a : 0)));
        if (a < 1) css(t.chip, 'transform', `translateY(${r2(7 * a * a)}px) rotate(${r2((i % 2 ? 5 : -4) * a)}deg)`);
      });
      row.classList.toggle('open', open);
    },
    state: () => ({ card: cardUp(), hp: st.hp, ghost: L.v, poise: st.poise, open: !!st.stagger, shown: st.deadT < 0 }),
  };
}

const LOZENGE = 'M10,1 L19,10 L10,19 L1,10 Z', INNER = 'M10,4.2 L15.8,10 L10,15.8 L4.2,10 Z';

function createPip(U, parent, { id, label, key, left, right }) {
  const box = el('div', 'wd-pip', parent);
  const pic = svg('svg', { viewBox: '-4 -4 28 28' }, box);
  const clip = `wdPip-${id}`;
  const defs = svg('defs', {}, pic);
  const cp = svg('clipPath', { id: clip }, defs), level = svg('rect', { x: 0, y: 0, width: 20, height: 20 }, cp);
  const halo = svg('path', { d: LOZENGE, fill: 'none', stroke: left, 'stroke-width': 1.4 }, pic);
  svg('path', { d: LOZENGE, fill: 'rgba(7,9,15,0.66)' }, pic);
  const rim = svg('path', { d: LOZENGE, fill: 'none', stroke: '#efe7d3', 'stroke-width': 1.1 }, pic);
  const full = svg('g', { 'clip-path': `url(#${clip})` }, pic);
  svg('path', { d: INNER, fill: left }, full);
  if (right) svg('path', { d: 'M10,4.2 L15.8,10 L10,15.8 Z', fill: right }, full);
  const text = el('div', 'wd-pip-t', box);
  el('span', '', text, label); keycap(key, text);
  const st = { k: 1, readyT: -9, denyT: -9 };
  return {
    deny() { st.denyT = U.now; },
    reset() { st.k = 1; st.readyT = st.denyT = -9; },
    draw(k, busy) {
      if (k >= 1 && st.k < 1) st.readyT = U.now;
      st.k = k;
      const pop = (U.now - st.readyT) / 0.4, no = (U.now - st.denyT) / 0.28, ready = k >= 1;
      const y = 15.8 - 11.6 * k;
      attr(level, 'y', r2(ready ? 0 : y));
      attr(full, 'opacity', r2(busy ? 1 : ready ? 0.95 : 0.42));
      attr(rim, 'stroke', no < 1 ? '#ff6a45' : '#efe7d3');
      attr(rim, 'opacity', r2(no < 1 ? 1 : ready ? 0.9 : 0.42));
      attr(halo, 'opacity', r2(pop < 1 ? 0.9 * (1 - pop) : 0));
      attr(halo, 'transform', `translate(10 10) scale(${r2(1 + 0.42 * easeOutCubic(pop))}) translate(-10 -10)`);
      css(pic, 'transform', `translateX(${r2(no < 1 ? 3 * Math.sin(no * 19) * (1 - no) : 0)}px) scale(${r2(pop < 1 ? 1 + 0.2 * (1 - easeOutBack(pop)) : 1)})`);
      css(text, 'color', ready ? '#f6f0e0' : '#c6bca6');             // never by opacity: the word has to be read while it recovers
    },
    state: () => ({ k: st.k, denied: U.now - st.denyT < 0.28 }),
  };
}

export function createPlayerBar(U, A) {
  const { ctx, duel } = U;
  const box = el('div', 'wd-me', A.bl);
  const pips = el('div', 'wd-pips', box);
  const dash = createPip(U, pips, { id: 'dash', label: TEXT.dash, key: 'Shift', left: '#cdb8ff' });
  const tether = createPip(U, pips, { id: 'tether', label: TEXT.tether, key: 'E', left: '#7fb0ff', right: '#ffcf7a' });
  const row = el('div', 'wd-hp', box);
  const flame = svgIcon('0 0 16 16', FLAME_ICON, '', row);
  const bar = el('div', 'wd-hp-b', row), ghost = el('div', 'wd-hp-g', bar), fill = el('div', 'wd-hp-f', bar);
  const num = el('span', 'wd-hp-n', row, '100');
  const L = lag(0.4, 6), st = { t0: -9, card: false, hurtT: -9, f: 1 };
  return {
    reset(withCard) { Object.assign(st, { t0: U.now, card: withCard, hurtT: -9, f: 1 }); L.set(1); dash.reset(); tether.reset(); },
    hurt() { st.hurtT = U.now; },
    /** The card gave way early: do not wait for its time. */
    arrive() { if (st.card) st.t0 = Math.min(st.t0, U.now - 0.9); },
    deny(action) { if (action === 'dash') dash.deny(); else if (action === 'tether') tether.deny(); },
    draw(dt) {
      const P = ctx.player, f = clamp(P.health / (P.maxHealth || 100), 0, 1), age = U.now - st.t0;
      const a = st.card ? smooth(0.9, 1.5, age) : smooth(0, 0.2, age);
      fade(box, a * (duel.state === 'won' ? 1 - smooth(1.0, 1.7, duel.stateT) : 1));
      css(box, 'transform', `translateX(${r2(-14 * (1 - easeOutCubic((age - (st.card ? 0.9 : 0)) / 0.5)))}px)`);
      const g = L.step(f, U.now, dt), hurt = 1 - smooth(0, 0.3, U.now - st.hurtT), low = 1 - smooth(0.2, 0.36, f);
      css(fill, 'width', `${r2(f * 100)}%`);
      css(ghost, 'width', `${r2(g * 100)}%`);
      css(fill, 'background', f <= 0.3 ? 'linear-gradient(90deg, #c4361f, #ff8258)' : P.regenerating ? 'linear-gradient(90deg, #c3d3ee, #f4f7ff)' : 'linear-gradient(90deg, #cfc6b0, #f8f3e6)');
      css(ghost, 'background', low > 0.5 ? '#ffe9d6' : '#ff8a66');
      css(flame, 'color', low > 0.5 ? '#ff7a50' : '#efe7d3');
      css(flame, 'opacity', String(r2(low > 0.5 ? 0.72 + 0.28 * Math.cos(U.now * 5.2) : 0.9)));
      css(row, 'transform', `translateX(${r2(hurt > 0 ? 3.5 * Math.sin((U.now - st.hurtT) * 62) * hurt * hurt : 0)}px)`);
      txt(num, String(Math.ceil(f * (P.maxHealth || 100) - 1e-6)));
      css(num, 'color', f <= 0.3 ? '#ff9a74' : '#efe7d3');
      st.f = f;
      const cd = duel.combat.cooldowns;
      if (cd) { dash.draw(cd.dash.k, duel.act.id === 'dash'); tether.draw(duel.act.id === 'tether' ? 1 : cd.tether.k, duel.act.id === 'tether'); }
    },
    state: () => ({ health: st.f, ghost: L.v, dash: dash.state(), tether: tether.state() }),
  };
}
