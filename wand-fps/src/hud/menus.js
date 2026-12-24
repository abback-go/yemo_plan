// OWNER: hud. Title screen, pause menu (+ controls), death screen and the
// mission results screen, all inside ctx.uiRoot. Menus only open when
// ctx.flags.menus is true (results can always be shown through the API).
// Animation is driven by ctx.time.frameT (render clock, keeps running while
// the simulation is paused) — no CSS animation (R6).
import { el, svgIcon, css, txt, fade, keycap, r2 } from './dom.js';
import { STRINGS, CONTROLS, ENEMIES, PLAYER_NAME, smooth, easeOutCubic, fmtTime, clamp } from './theme.js';
import { CREST } from './icons.js';
import { DUEL_CONTROLS } from '../duel/controls.js';

function controlsGrid(parent, list) {
  const grid = el('div', 'wm-grid', parent);
  for (const [keys, label] of list) {
    const c = el('div', 'wm-c', grid);
    const k = el('span', 'keys', c);
    for (const key of keys) keycap(key, k);
    el('span', '', c, label);
  }
  return grid;
}

export function createMenus(S) {
  const { ctx } = S;
  const live = ctx.mode === 'play';
  const layers = {};
  // a duel boot only plays the duel: its controls and wording replace the campaign's
  const duel = !!ctx.duelBoot;
  const controls = duel ? DUEL_CONTROLS : CONTROLS;

  // =================================================================== title
  {
    const L = el('div', 'wm-layer', S.mroot);
    el('div', 'wm-title-bg', L);
    const A = S.makeAnchors(L);
    const col = el('div', 'wm-col', A.cc);
    const crest = svgIcon('0 0 200 240', CREST, 'wm-crest', col);
    const name = el('div', 'wm-name', col, STRINGS.gameTitle);
    const orn = el('div', 'wm-orn', col);
    el('span', 'wh-rule', orn); el('i', 's', orn); el('i', '', orn); el('i', 's', orn); el('span', 'wh-rule r', orn);
    const sub = el('div', 'wm-sub', col, STRINGS.academy);
    const motto = el('div', 'wm-motto', col, `“${STRINGS.motto}”`);
    // two modes; the highlighted one is what a click anywhere on the title starts
    const modes = el('div', 'wm-modes', col);
    const mkMode = (label, action, on) => {
      const m = el('div', 'wm-start wm-mode' + (on ? ' on' : ''), modes);
      el('span', 'br l', m); const msg = el('span', 'msg', m, label); el('span', 'br r', m);
      m.addEventListener('click', (e) => { e.stopPropagation(); S.menuAction(action); });
      return msg;
    };
    const mMission = mkMode(STRINGS.startMission, 'mission', !duel), mDuel = mkMode(STRINGS.startDuel, 'duel', duel);
    const start = el('div', 'wm-hint', col, STRINGS.clickToStart);
    const startMsg = duel ? mDuel : mMission;
    const err = el('div', 'wm-err', col, '');
    const ctl = el('div', 'wm-ctl', A.bc);
    const ctlH = el('div', 'wm-ctl-h', ctl);
    el('span', 'wh-rule', ctlH); el('span', '', ctlH, STRINGS.controls); el('span', 'wh-rule r', ctlH);
    controlsGrid(ctl, controls);
    const foot = el('div', 'wm-foot', A.br, STRINGS.build);
    layers.title = {
      L, update(age) {
        fade(crest, smooth(0.0, 0.6, age));
        css(crest, 'transform', `translateY(${r2(10 * (1 - easeOutCubic(age / 0.9)))}px)`);
        fade(name, smooth(0.12, 0.8, age));
        css(name, 'letterSpacing', `${r2(0.2 + 0.16 * (1 - easeOutCubic((age - 0.12) / 1.0)))}em`);
        fade(orn, smooth(0.35, 0.9, age));
        fade(sub, smooth(0.4, 1.0, age));
        fade(motto, smooth(0.55, 1.1, age));
        const pulse = 0.6 + 0.4 * (0.5 + 0.5 * Math.cos(ctx.time.frameT * 2.4));
        fade(modes, smooth(0.7, 1.2, age));
        fade(start, smooth(0.9, 1.4, age));
        css(startMsg, 'opacity', String(r2(pulse)));
        fade(ctl, smooth(0.8, 1.3, age));
        fade(foot, smooth(0.8, 1.3, age));
        txt(err, S.lockError ? STRINGS.lockFailed : '');
      },
    };
    L.addEventListener('click', () => S.menuAction('start'));
  }

  // =================================================================== pause (+ controls)
  {
    const L = el('div', 'wm-layer', S.mroot);
    el('div', 'wm-dim', L);
    const A = S.makeAnchors(L);
    const box = el('div', 'wm-pause', A.tl);
    const k = el('div', 'wm-pause-k', box);
    el('span', 'wh-rule', k); el('span', '', k, STRINGS.academy);
    el('div', 'wm-pause-t', box, STRINGS.paused);
    const items = el('div', 'wm-items', box);
    const mk = (label, action) => {
      const it = el('div', 'wm-item', items, label);
      it.addEventListener('click', (e) => { e.stopPropagation(); S.menuAction(action); });
      return it;
    };
    const iResume = mk(STRINGS.resume, 'resume');
    const iCtl = mk(STRINGS.controls, 'controls');
    mk(duel ? STRINGS.duelRestart : STRINGS.restart, 'restart');
    if (duel) mk(STRINGS.startMission, 'mission');
    const recap = el('div', 'wm-recap', A.tr);
    const rk = el('div', 'k', recap, '');
    const rt = el('div', 't', recap, '');
    el('div', 'm', recap, `“${STRINGS.motto}”`);
    const ctlBox = el('div', 'wm-ctlbox', A.tr);
    const ch = el('div', 'wm-ctl-h', ctlBox);
    css(ch, 'justifyContent', 'flex-start');
    el('span', '', ch, STRINGS.controls); el('span', 'wh-rule r', ch);
    controlsGrid(ctlBox, controls);
    const err = el('div', 'wm-err', box, '');
    layers.pause = {
      L, update(age) {
        const a = smooth(0, 0.18, age);
        fade(L, a);
        css(box, 'transform', `translateX(${r2(-18 * (1 - easeOutCubic(age / 0.3)))}px)`);
        const ctlOn = S.menu === 'controls';
        fade(ctlBox, ctlOn ? 1 : 0);
        fade(recap, ctlOn ? 0 : 1);
        iCtl.classList.toggle('on', ctlOn);
        iResume.classList.toggle('on', !ctlOn);
        const o = S.objective;
        txt(rk, S.stageLabel ? `${S.stageLabel}` : duel ? STRINGS.startDuel : '현재 목표');
        txt(rt, o && o.text ? o.text : duel ? STRINGS.duelSubtitle : '');
        txt(err, S.lockError ? STRINGS.lockFailed : '');
      },
    };
  }

  // =================================================================== death
  {
    const L = el('div', 'wm-layer', S.mroot);
    const bg = el('div', 'wm-death-bg', L);
    const A = S.makeAnchors(L);
    const box = el('div', 'wm-death', A.cc);
    const t = el('div', 'wm-death-t', box, STRINGS.died);
    const orn = el('div', 'wm-orn wm-death-o', box);
    const oL = el('span', 'wh-rule', orn); el('i', '', orn); const oR = el('span', 'wh-rule r', orn);
    const cause = el('div', 'wm-death-c', box, '');
    const p = el('div', 'wm-death-p', box);
    const pm = el('span', '', p, duel ? STRINGS.duelRetry : STRINGS.checkpoint);
    layers.death = {
      L, update(age) {
        fade(bg, smooth(0, 1.2, age));
        fade(t, smooth(0.3, 1.1, age));
        css(t, 'letterSpacing', `${r2(0.3 + 0.18 * (1 - easeOutCubic((age - 0.3) / 1.2)))}em`);
        fade(orn, smooth(0.6, 1.2, age));
        const ow = `${r2(180 * easeOutCubic((age - 0.6) / 1.0))}px`;
        css(oL, 'width', ow); css(oR, 'width', ow);
        const k = S.deathCause;
        txt(cause, k ? `${k}에게 쓰러졌다` : '');
        fade(cause, smooth(0.8, 1.4, age));
        fade(p, smooth(1.2, 1.8, age));
        css(pm, 'opacity', String(r2(0.6 + 0.4 * (0.5 + 0.5 * Math.cos(ctx.time.frameT * 2.4)))));
      },
    };
    L.addEventListener('click', () => S.menuAction('checkpoint'));
  }

  // =================================================================== results
  {
    const L = el('div', 'wm-layer', S.mroot);
    const bg = el('div', 'wm-res-bg', L);
    const A = S.makeAnchors(L);
    const box = el('div', 'wm-res', A.cc);
    const crest = svgIcon('0 0 200 240', CREST.replace(/whCrest/g, 'whCrestR'), 'wm-res-crest', box);
    const k = el('div', 'wm-res-k', box);
    el('span', 'wh-rule', k); el('span', '', k, '작전 보고'); el('span', 'wh-rule r', k);
    const title = el('div', 'wm-res-t', box, STRINGS.missionComplete);
    const sub = el('div', 'wm-res-s', box, STRINGS.missionName);
    const stats = el('div', 'wm-stats', box);
    const mkStat = (label) => { const s = el('div', 'wm-st', stats); el('div', 'l', s, label); return el('div', 'v', s, ''); };
    const vTime = mkStat(STRINGS.statTime), vKills = mkStat(STRINGS.statKills), vAcc = mkStat(STRINGS.statAccuracy), vHs = mkStat(STRINGS.statHeadshots);
    const motto = el('div', 'wm-res-m', box, `“${STRINGS.motto}”`);
    const prompt = el('div', 'wm-res-p', box, STRINGS.clickToContinue);
    layers.results = {
      L, update(age) {
        const r = S.results || {};
        fade(bg, smooth(0, 0.5, age));
        fade(crest, smooth(0, 0.6, age));
        fade(motto, smooth(1.4, 2.0, age));
        fade(k, smooth(0.1, 0.6, age));
        fade(title, smooth(0.2, 0.8, age));
        css(title, 'letterSpacing', `${r2(0.24 + 0.14 * (1 - easeOutCubic((age - 0.2) / 1.0)))}em`);
        txt(title, r.failed ? STRINGS.missionFailed : STRINGS.missionComplete);
        fade(sub, smooth(0.4, 0.9, age));
        fade(stats, smooth(0.5, 0.9, age));
        const cnt = (i) => easeOutCubic((age - 0.7 - i * 0.15) / 0.9);
        txt(vTime, fmtTime((r.time || 0) * cnt(0)));
        txt(vKills, String(Math.round((r.kills || 0) * cnt(1))));
        txt(vAcc, `${Math.round(clamp(r.accuracy || 0, 0, 1) * 100 * cnt(2))}%`);
        txt(vHs, String(Math.round((r.headshots || 0) * cnt(3))));
        fade(prompt, ctx.flags.menus ? smooth(1.6, 2.1, age) * (0.6 + 0.4 * (0.5 + 0.5 * Math.cos(ctx.time.frameT * 2.4))) : 0);
      },
    };
    L.addEventListener('click', () => S.menuAction('continue'));
  }

  // a duel boot brings its own pause, death and results layers (src/duel/ui/menus.js)
  if (duel && ctx.duel.ui && ctx.duel.ui.layers) {
    const own = ctx.duel.ui.layers(S);
    for (const k in own) { if (layers[k]) layers[k].L.remove(); layers[k] = own[k]; }
  }

  for (const k in layers) fade(layers[k].L, 0);

  return {
    update() {
      const cur = S.menu === 'controls' ? 'pause' : S.menu;
      const age = ctx.time.frameT - S.menuT0;
      for (const k in layers) {
        const on = k === cur;
        if (!on) { fade(layers[k].L, 0); continue; }
        if (k !== 'pause') fade(layers[k].L, 1);
        layers[k].update(age);
      }
    },
    killerName(killer) {
      if (!killer) return '';
      if (S.isPlayer(killer)) return PLAYER_NAME;
      return ENEMIES[killer.type] || '';
    },
    live,
  };
}
