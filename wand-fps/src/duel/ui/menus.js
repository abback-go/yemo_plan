// OWNER: duel/ui. The duel's full-screen layers, in place of the campaign's (hud/menus.js swaps them
// in when ctx.duelBoot): pause with controls and settings on one page, the fall, the record of a won
// fight. Buttons act on mouse down, not on release: a retry is a reflex.
//
// Keyboard: up / down choose, left / right change, Enter does it, T goes to the title from the fall and
// the record (the mouse stays locked there, so that the next fight starts without asking for it again).
import { el, css, txt, fade, keycap, r2 } from '../../hud/dom.js';
import { smooth, easeOutCubic, clamp } from '../../hud/theme.js';
import { DUEL_CONTROLS } from '../controls.js';
import { TEXT, OPTION_LABEL } from './text.js';

/** s after a layer has opened in which presses are the last blows of the fight, not an answer. */
export const DEAF = { death: 0.4, results: 0.5 };

const rules = (parent, words, cls) => { const k = el('div', cls, parent); el('span', 'wh-rule', k); const s = el('span', '', k, words); el('span', 'wh-rule r', k); return s; };

export function createMenus(U, S) {
  const { ctx, duel, options } = U;
  const age = () => ctx.time.frameT - S.menuT0;
  /** Large blurred letters are costly to draw: while they come in they are one picture that only moves. */
  const comeIn = (n, s) => { css(n, 'willChange', s < 1.1 ? 'transform, opacity' : 'auto'); css(n, 'transform', `scale(${(1 + 0.06 * (1 - easeOutCubic(s / 0.9))).toFixed(4)})`); };
  const pulse = () => 0.68 + 0.32 * (0.5 + 0.5 * Math.cos(ctx.time.frameT * 2.4));
  const act = (name) => S.menuAction(name);
  /** Mouse down does it. A click without a press before it (detail 0) comes from a script or from assistive software. */
  const press = (n, fn) => {
    n.addEventListener('mousedown', (e) => { if (e.button) return; e.preventDefault(); e.stopPropagation(); fn(e); });
    n.addEventListener('click', (e) => { if (e.detail === 0) { e.stopPropagation(); fn(e); } });
  };

  // =================================================================== pause
  const pause = (() => {
    const L = el('div', 'wm-layer', S.mroot);
    el('div', 'wm-dim', L);
    const A = S.makeAnchors(L);
    const box = el('div', 'wm-pause wd-pause', A.cl);
    const k = el('div', 'wm-pause-k', box);
    el('span', 'wh-rule', k); el('span', '', k, TEXT.where);
    el('div', 'wm-pause-t', box, TEXT.paused);
    const items = el('div', 'wm-items', box);
    const focus = [];
    let at = 0;
    const choose = (i) => { at = (i + focus.length) % focus.length; };
    const add = (n, f) => { const i = focus.length; focus.push({ n, ...f }); n.addEventListener('mouseenter', () => choose(i)); return i; };
    for (const [label, action] of [[TEXT.resume, 'resume'], [TEXT.again, 'restart'], [TEXT.title, 'title']]) {
      const n = el('div', 'wm-item', items, label);
      add(n, { enter: () => act(action) });
      press(n, () => act(action));
    }
    const err = el('div', 'wm-err wd-err', box, '');

    const panel = el('div', 'wd-panel', A.cr);
    const head = el('div', 'wd-panel-h', panel);
    el('span', '', head, TEXT.options); el('span', 'wh-rule r', head);
    const back = el('span', 'wd-reset', head, TEXT.defaults);
    const rows = el('div', 'wd-opts', panel), draw = [];
    for (const key of Object.keys(OPTION_LABEL)) {
      const row = el('div', 'wd-opt', rows);
      el('span', 'wd-opt-l', row, OPTION_LABEL[key]);
      if (key === 'quality') { quality(row); continue; }
      const track = el('div', 'wd-sl', row), rail = el('div', 'wd-sl-r', track), fill = el('div', 'wd-sl-f', rail), knob = el('i', '', rail);
      const val = el('span', 'wd-opt-v', row, '');
      let drag = false;
      const move = (e) => { const b = rail.getBoundingClientRect(); options.setAt(key, (e.clientX - b.left) / Math.max(1, b.width)); };
      track.addEventListener('pointerdown', (e) => { if (e.button) return; e.preventDefault(); drag = true; try { track.setPointerCapture(e.pointerId); } catch { /* made by a script */ } move(e); });
      track.addEventListener('pointermove', (e) => { if (drag) move(e); });
      for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) track.addEventListener(t, () => { drag = false; });
      add(row, { left: () => options.step(key, -1), right: () => options.step(key, 1) });
      draw.push(() => {
        const u = options.at(key);
        css(fill, 'width', `${r2(u * 100)}%`); css(knob, 'left', `${r2(u * 100)}%`);
        txt(val, options.text(key));
      });
    }
    /** The picture quality belongs to the arena: its tiers, its labels, its own memory. */
    function quality(row) {
      const Q = duel.arena.quality, seg = el('div', 'wd-seg', row), info = el('span', 'wd-opt-v wd-q', row, '');
      const cells = Q.tiers.map((t) => { const n = el('span', '', seg, TEXT.tiers[t] || Q.labels[t]); press(n, () => Q.set(t)); return [t, n]; });
      const go = (d) => { const i = Q.tiers.indexOf(Q.setting) + d; if (i >= 0 && i < Q.tiers.length) Q.set(Q.tiers[i]); };
      add(row, { left: () => go(-1), right: () => go(1) });
      draw.push(() => {
        for (const [t, n] of cells) n.classList.toggle('on', t === Q.setting);
        const s = Q.stats, fps = ctx.mode === 'play' && s.fps > 0 ? Math.round(s.fps) : 0;
        txt(info, Q.setting === 'auto' ? TEXT.auto(TEXT.tiers[s.tier] || Q.labels[s.tier], Math.round(s.scale * 100), fps) : '');
      });
    }
    add(back, { enter: defaults });
    press(back, defaults);
    function defaults() { options.reset(); duel.arena.quality.set(ctx.mode === 'play' ? 'auto' : 'high'); }

    const ch = el('div', 'wd-panel-h wd-ctl-h', panel);
    el('span', '', ch, TEXT.controls); el('span', 'wh-rule r', ch);
    const grid = el('div', 'wd-ctls', panel);
    for (const [caps, label] of DUEL_CONTROLS) {
      const c = el('div', 'wm-c', grid), kk = el('span', 'keys', c);
      for (const cap of caps) keycap(cap, kk);
      el('span', '', c, label);
    }
    return {
      L, opened() { at = 0; },
      key(code) {
        const f = focus[at];
        if (code === 'ArrowDown') choose(at + 1); else if (code === 'ArrowUp') choose(at - 1);
        else if (code === 'ArrowLeft' && f.left) f.left(); else if (code === 'ArrowRight' && f.right) f.right();
        else if ((code === 'Enter' || code === 'Space') && f.enter) f.enter(); else return false;
        return true;
      },
      update(t) {
        fade(L, smooth(0, 0.14, t));
        const slide = 1 - easeOutCubic(t / 0.26);
        css(box, 'transform', `translateX(${r2(-18 * slide)}px)`); css(panel, 'transform', `translateX(${r2(18 * slide)}px)`);
        focus.forEach((f, i) => f.n.classList.toggle('on', i === at));
        for (const d of draw) d();
        css(back, 'opacity', options.untouched ? '0.3' : '');
        txt(err, S.lockError ? TEXT.lockFailed : '');
      },
    };
  })();

  // =================================================================== shared foot: again / to the title
  function answers(box, again) {
    const foot = el('div', 'wd-ans', box);
    const mk = (caps, words, action, cls) => {
      const b = el('div', 'wd-btn' + cls, foot);
      keycap(caps, b); el('span', '', b, words);
      press(b, () => { if (ready()) act(action); });
      return b;
    };
    return { foot, a: mk('좌클릭', again, 'restart', ' on'), b: mk('T', TEXT.title, 'title', '') };
  }
  const ready = () => age() >= (DEAF[S.menu] || 0);
  /** Anywhere on the layer means "again". */
  const answer = () => { if (ready()) act('restart'); };

  // =================================================================== the fall
  const death = (() => {
    const L = el('div', 'wm-layer', S.mroot), bg = el('div', 'wm-death-bg', L), A = S.makeAnchors(L);
    const box = el('div', 'wm-death wd-death', A.cc);
    const t = el('div', 'wm-death-t', box, TEXT.lost);
    const orn = el('div', 'wm-orn wm-death-o', box);
    const oL = el('span', 'wh-rule', orn); el('i', '', orn); const oR = el('span', 'wh-rule r', orn);
    const cause = el('div', 'wm-death-c', box, '');
    const ans = answers(box, TEXT.lostRetry);
    press(L, answer);
    return {
      L, update(s) {
        fade(bg, smooth(0, 0.55, s));
        fade(t, smooth(0.02, 0.35, s));
        comeIn(t, s);
        fade(orn, smooth(0.1, 0.45, s));
        const w = `${r2(180 * easeOutCubic((s - 0.1) / 0.6))}px`; css(oL, 'width', w); css(oR, 'width', w);
        const e = duel.foe.enemy;
        txt(cause, e ? TEXT.lostSub(Math.max(1, Math.ceil(clamp(e.health / e.maxHealth, 0, 1) * 100))) : '');
        fade(cause, smooth(0.15, 0.5, s));
        fade(ans.foot, smooth(0.25, DEAF.death + 0.1, s));
        css(ans.a, 'opacity', String(r2(pulse())));
      },
    };
  })();

  // =================================================================== the record
  const results = (() => {
    const L = el('div', 'wm-layer', S.mroot), bg = el('div', 'wm-res-bg wd-res-bg', L), A = S.makeAnchors(L);
    const box = el('div', 'wm-res wd-res', A.cc);
    const k = rules(box, TEXT.wonKicker, 'wm-res-k').parentNode;
    const title = el('div', 'wm-res-t wd-res-t', box, TEXT.won), sub = el('div', 'wm-res-s', box, TEXT.wonSub);
    const stats = el('div', 'wm-stats', box);
    const cells = TEXT.stats.map((label) => { const s = el('div', 'wm-st wd-st', stats); el('div', 'l', s, label); const v = el('div', 'v', s); return { big: el('span', '', v, ''), small: el('small', '', v, '') }; });
    const ans = answers(box, TEXT.retry);
    press(L, answer);
    const count = (s, i, v) => v * easeOutCubic((s - 0.2 - i * 0.08) / 0.55);
    return {
      L, update(s) {
        const r = U.record();
        fade(bg, smooth(0, 0.45, s));
        fade(k, smooth(0.02, 0.35, s));
        fade(title, smooth(0.05, 0.45, s));
        comeIn(title, s);
        fade(sub, smooth(0.15, 0.55, s));
        fade(stats, smooth(0.15, 0.5, s));
        const sec = count(s, 0, r.time), tenth = Math.floor(sec * 10 + 1e-6);
        txt(cells[0].big, `${Math.floor(tenth / 600)}:${String(Math.floor(tenth / 10) % 60).padStart(2, '0')}`); txt(cells[0].small, `.${tenth % 10}`);
        [r.hits, r.perfect, r.combo, r.taken].forEach((v, i) => txt(cells[i + 1].big, String(Math.round(count(s, i + 1, v)))));
        fade(ans.foot, smooth(0.35, DEAF.results + 0.15, s));
        css(ans.a, 'opacity', String(r2(pulse())));
      },
    };
  })();

  const layers = { pause, death, results };
  return {
    layers, answer,
    opened(name) { if (layers[name] && layers[name].opened) layers[name].opened(); },
    /** A key while one of the layers is open. */
    key(code) {
      if (S.menu === 'pause') return pause.key(code);
      if (S.menu !== 'death' && S.menu !== 'results') return false;
      if (!ready()) return true;
      if (code === 'KeyT') { act('title'); return true; }
      if (code === 'Enter') { act('restart'); return true; }
      return false;
    },
  };
}
