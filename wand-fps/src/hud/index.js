// OWNER: hud. Modern-CoD-style HUD for 잿빛 첨탑, rendered as DOM/SVG/Canvas
// over the WebGL canvas (ctx.hudRoot) plus menus (ctx.uiRoot).
// Contract: ARCHITECTURE.md §3.hud. Design notes + added API: ./NOTES.md.
//
// Everything animates from ctx.time (R6). Layout is authored at 1280×720 in
// nine anchor groups (corners/edges/centre) that scale uniformly with the
// window, so the HUD is pixel-exact at 1280×720 and stays crisp when larger.
import * as THREE from 'three';
import { CSS } from './style.js';
import { el, css } from './dom.js';
import { DESIGN_W, DESIGN_H, WEAPONS, ENEMIES, STRINGS, clamp, wrapDeg, smooth } from './theme.js';
import { createCenter } from './center.js';
import { createTop } from './top.js';
import { createBottom } from './bottom.js';
import { createOverlay } from './overlay.js';
import { createMenus } from './menus.js';

const DEG = 180 / Math.PI;
const ANCHORS = { tl: [0, 0], tc: [50, 0], tr: [100, 0], cl: [0, 50], cc: [50, 50], cr: [100, 50], bl: [0, 100], bc: [50, 100], br: [100, 100] };

export default function createHud(ctx) {
  const EV = ctx.EV;
  const live = ctx.mode === 'play';
  if (!document.getElementById('wh-style')) {
    const st = document.createElement('style');
    st.id = 'wh-style'; st.textContent = CSS;
    document.head.appendChild(st);
  }
  const root = el('div', 'wh-root', ctx.hudRoot);
  const mroot = el('div', 'wm-root', ctx.uiRoot);
  const allAnchors = [];
  function makeAnchors(parent) {
    const A = {};
    for (const k in ANCHORS) {
      const a = el('div', 'wh-anchor', parent);
      a.style.left = ANCHORS[k][0] + '%'; a.style.top = ANCHORS[k][1] + '%';
      A[k] = a; allAnchors.push(a);
    }
    return A;
  }

  /** Overrides used by shots/playtests while a producing system is still a stub (see NOTES.md). */
  const debug = { weapon: null, enemies: null, minimap: null, equipment: null, projectiles: null };

  const _w = new THREE.Vector3();
  const S = {
    ctx, root, mroot, makeAnchors, debug,
    scale: 1, dpr: 1, W: DESIGN_W, H: DESIGN_H,
    objective: null, stageLabel: '', zoneId: null,
    damagePulse: 0,
    menu: null, menuT0: 0, lockError: false, deathCause: '', results: null,
    started: false, titleShown: false, pendingDeath: 0, wasLocked: false, savedViewmodel: null,
    stats: { fires: 0, pellets: 0, hits: 0, kills: 0, headshots: 0, t0: 0 },
    reload: { active: false, t0: 0, dur: 1 },
    reveal: new Map(), seen: new Map(),
    frameWeapon: null,
    isPlayer(a) { return !!a && (a === ctx.player || a.team === 'player'); },
    heading() { return (((-ctx.player.yaw * DEG) % 360) + 360) % 360; },
    bearing(v) { const p = ctx.player.position; return Math.atan2(v.x - p.x, -(v.z - p.z)) * DEG; },
    relBearing(v) { return wrapDeg(S.bearing(v) - S.heading()); },
    distanceTo(v) { return _w.copy(v).distanceTo(ctx.player.eye || ctx.player.position); },
    weapon() { return S.frameWeapon; },
    equipment(kind) {
      const d = debug.equipment && debug.equipment[kind];
      if (d) return d;
      const e = ctx.weapons && ctx.weapons.equipment;
      return e ? e[kind] || null : null;
    },
    enemyList() {
      const l = debug.enemies || (ctx.ai && ctx.ai.enemies) || [];
      return l.filter((e) => e && e.position && e.alive !== false);
    },
    revealAlpha(e, t) {
      if (e.hudReveal) return 1;
      const c = S.reveal.get(e);
      if (c == null) return 0;
      return 1 - smooth(2.0, 2.8, t - c);
    },
    visibleAlpha(e) {
      const c = S.seen.get(e);
      if (c == null) return 0;
      return 1 - smooth(0.6, 1.6, ctx.time.t - c);
    },
    minimap() { return debug.minimap || (ctx.world && ctx.world.minimap) || null; },
    hudOn() { return api.visible && ctx.flags.hud && S.menu === null; },
  };

  // ------------------------------------------------------------------ weapon snapshot
  function readWeapon() {
    const w = ctx.weapons;
    const cur = debug.weapon || (w && w.current) || null;
    if (!cur || !cur.id) return null;
    const def = cur.def || (w && w.defs && w.defs[cur.id]) || {};
    const base = WEAPONS[cur.id];
    const info = base || { name: def.name || cur.id, cls: def.cls || '', pips: 'slim', baseSpread: 0.02, moveSpread: 0.03, adsSpread: 0.005 };
    const max = Math.max(0, Math.round(+(cur.maxCharges ?? def.maxCharges ?? def.charges ?? 0)));
    const charges = clamp(+(cur.charges ?? max), 0, max || 1e9);
    let reloading = !!cur.reloading;
    let reload01 = 0;
    if (typeof cur.reloadProgress === 'number') reload01 = cur.reloadProgress;
    else if (typeof cur.reload01 === 'number') reload01 = cur.reload01;
    else if (typeof cur.reloading === 'number') { reload01 = cur.reloading; reloading = cur.reloading > 0 && cur.reloading < 1; }
    else if (S.reload.active) reload01 = (ctx.time.t - S.reload.t0) / Math.max(0.05, S.reload.dur);
    let ads = 0;
    if (debug.weapon && typeof debug.weapon.ads01 === 'number') ads = debug.weapon.ads01;
    else if (w && typeof w.ads === 'number') ads = w.ads;
    else if (typeof cur.ads01 === 'number') ads = cur.ads01;
    return { id: cur.id, info, def, charges, max, reloading, reload01: clamp(reload01, 0, 1), ads: clamp(ads, 0, 1) };
  }

  // ------------------------------------------------------------------ modules
  const A = makeAnchors(root);
  const center = createCenter(S, A);
  const top = createTop(S, A);
  const bottom = createBottom(S, A);
  const overlay = createOverlay(S, A);
  const duelUi = ctx.duelBoot && ctx.duel.ui && ctx.duel.ui.attach ? ctx.duel.ui : null;   // a duel boot: src/duel/ui draws its own HUD and layers
  if (duelUi) { S.lock = lock; duelUi.attach(S); }
  const menus = createMenus(S);

  // ------------------------------------------------------------------ menus
  function setMenu(name) {
    const prev = S.menu;
    S.menu = name;
    S.menuT0 = ctx.time.frameT;
    S.lockError = false;
    if (S.onMenu) S.onMenu(name, prev);
    if (name === 'title' && prev !== 'title') { S.savedViewmodel = ctx.flags.viewmodel; ctx.flags.viewmodel = false; }
    if (prev === 'title' && name !== 'title' && S.savedViewmodel != null) { ctx.flags.viewmodel = S.savedViewmodel; S.savedViewmodel = null; }
  }
  function lock() {
    if (!live) return;
    const elm = ctx.container;
    try {
      const r = elm.requestPointerLock && elm.requestPointerLock();
      if (r && r.catch) r.catch(() => { S.lockError = true; });
    } catch (e) { S.lockError = true; }
  }
  function unlock() { if (live && document.pointerLockElement && document.exitPointerLock) document.exitPointerLock(); }
  function setPaused(p) { if (live && ctx.game && ctx.game.setPaused) ctx.game.setPaused(p); }
  function restartCheckpoint() {
    ctx.events.emit('hud:restart', { mode: 'checkpoint' });
    const m = ctx.mission;
    if (m && typeof m.restartFromCheckpoint === 'function') m.restartFromCheckpoint();
    else if (m && typeof m.respawn === 'function') m.respawn();
    if (!ctx.player.alive && ctx.player.respawn) {
      const st = ctx.world && ctx.world.playerStart;
      if (st) ctx.player.respawn(st.position.clone(), st.yaw || 0, st.pitch || 0);
    }
  }

  /** Reload the page into the other mode (the campaign and the duel boot different worlds). */
  function gotoMode(duelOn) {
    if (!live) return;
    const q = new URLSearchParams(location.search);
    q.set('duel', duelOn ? '1' : '0');
    location.search = q.toString();
  }

  S.menuAction = (action) => {
    // a duel boot routes the shared menus to the duel
    if (ctx.duelBoot) {
      if (action === 'start') action = 'duel';
      else if (action === 'restart' || action === 'checkpoint' || action === 'continue') {
        if (S.menu === null || S.menu === 'title') return;
        setMenu(null); setPaused(false);
        if (!ctx.input.locked) { S.resumed = true; lock(); }
        ctx.duel.restart(duelUi ? duelUi.again() : undefined);
        return;
      } else if (action === 'title') {
        if (S.menu === null || S.menu === 'title') return;
        ctx.duel.stop();
        S.started = false; S.pendingDeath = 0;
        const st = ctx.world.playerStart;
        if (st) ctx.player.respawn(st.position.clone(), st.yaw || 0, st.pitch || 0);
        setMenu('title'); setPaused(true); unlock();
        return;
      } else if (action === 'resume') S.resumed = true;
    }
    switch (action) {
      case 'duel':
        if (!ctx.duelBoot) { gotoMode(true); return; }
        if (S.menu !== 'title') return;
        setMenu(null); S.started = true; S.stats.t0 = ctx.time.t;
        setPaused(false); lock();
        ctx.events.emit('hud:start', { mode: 'duel' });
        ctx.duel.start();
        break;
      case 'mission':
        if (ctx.duelBoot) { gotoMode(false); return; }
        // falls through
      case 'start':
        if (S.menu !== 'title') return;
        setMenu(null); S.started = true; S.stats.t0 = ctx.time.t;
        setPaused(false); lock();
        ctx.events.emit('hud:start', {});
        break;
      case 'resume':
        if (S.menu !== 'pause' && S.menu !== 'controls') return;
        setMenu(null); setPaused(false); lock();
        break;
      case 'controls':
        if (S.menu === 'pause') S.menu = 'controls'; else if (S.menu === 'controls') S.menu = 'pause';
        break;
      case 'restart':
        if (live) location.reload();
        break;
      case 'checkpoint':
        if (S.menu !== 'death') return;
        setMenu(null); restartCheckpoint(); setPaused(false); lock();
        break;
      case 'continue':
        if (S.menu !== 'results') return;
        if (live && ctx.flags.menus) location.reload(); else setMenu(null);
        break;
      default: break;
    }
  };

  function menuLogic() {
    const menusOn = ctx.flags.menus;
    if (!menusOn && S.menu && S.menu !== 'results') setMenu(null);
    if (menusOn && !S.titleShown && S.menu === null && !S.started) {
      S.titleShown = true; setMenu('title'); setPaused(true);
    }
    if (S.pendingDeath && ctx.time.frameT >= S.pendingDeath) {
      S.pendingDeath = 0;
      if (menusOn && !ctx.player.alive) { setMenu('death'); if (!duelUi) unlock(); }
    }
    if (live) {
      const locked = !!ctx.input.locked;
      if (menusOn && S.menu === null && S.started && S.wasLocked && !locked && ctx.player.alive) { setMenu('pause'); setPaused(true); }
      S.wasLocked = locked;
    }
  }
  if (live) {
    ctx.container.addEventListener('click', () => { if (S.menu === null && S.started && !ctx.input.locked) lock(); });
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && (S.menu === 'pause' || S.menu === 'controls') && !document.pointerLockElement) S.menuAction('resume');
    });
  }

  // ------------------------------------------------------------------ events
  const on = (t, f) => ctx.events.on(t, f);
  on(EV.WEAPON_FIRE, (p) => {
    S.stats.fires++;
    const d = (p && p.id && ctx.weapons && ctx.weapons.defs && ctx.weapons.defs[p.id]) || {};
    S.stats.pellets += Math.max(1, d.pellets || d.projectiles || 1);
  });
  on(EV.WEAPON_RELOAD, (p) => {
    if (p.phase === 'start') { S.reload.active = true; S.reload.t0 = ctx.time.t; S.reload.dur = p.duration || 1.5; }
    else S.reload.active = false;
  });
  on(EV.WEAPON_EQUIP, () => { S.reload.active = false; });
  on(EV.HIT_CONFIRM, () => { S.stats.hits++; });
  on(EV.KILL, (p) => {
    if (S.isPlayer(p.killer)) { S.stats.kills++; if (p.headshot) S.stats.headshots++; }
    top.addKill(p);
  });
  on(EV.ENEMY_CAST, (p) => { if (p.enemy) S.reveal.set(p.enemy, ctx.time.t); });
  on(EV.ENEMY_DEATH, (p) => { if (p.enemy) { S.reveal.delete(p.enemy); S.seen.delete(p.enemy); } });
  on(EV.PLAYER_DEATH, (p) => {
    S.deathCause = menus.killerName(p.killer);
    S.pendingDeath = ctx.time.frameT + (duelUi ? duelUi.fallDelay : 1.4);
  });
  on(EV.PLAYER_RESPAWN, () => { S.pendingDeath = 0; if (S.menu === 'death') setMenu(null); });
  on(EV.ZONE_ENTER, (p) => {
    const id = p.zone && p.zone.id ? p.zone.id : p.zone;
    S.zoneId = id;
    if (p.previous) {
      const z = ((ctx.world && ctx.world.zones) || []).find((q) => q.id === id);
      if (z && z.name) top.addNote(z.name);
    }
  });
  on(EV.MISSION_STAGE, (p) => {
    const idx = (p.index ?? 0) + 1;
    S.stageLabel = `작전 ${idx} — ${p.title || ''}`;
    overlay.setBanner(S.stageLabel, p.subtitle || '', 4.8);
  });
  on(EV.OBJECTIVE, (p) => api.objective(p.text, p.target || null, p.progress ?? null));
  on(EV.MISSION_COMPLETE, (p) => api.showResults({ time: p.time, kills: p.kills }));
  on(EV.MISSION_FAIL, (p) => overlay.setBanner(STRINGS.missionFailed, p.reason || '', 5));
  on(EV.SUBTITLE, (p) => api.subtitle(p.speaker, p.text, p.duration));

  // ------------------------------------------------------------------ enemy visibility (minimap)
  const _eye = new THREE.Vector3(), _ep = new THREE.Vector3(), _fw = new THREE.Vector3();
  let visFrame = 0;
  function updateVisibility() {
    if (++visFrame % 6 !== 0) return;
    const pl = ctx.player, ph = ctx.physics;
    if (!ph || !ph.lineOfSight) return;
    _eye.copy(pl.eye);
    _fw.set(-Math.sin(pl.yaw), 0, -Math.cos(pl.yaw));
    const cam = ctx.render.camera;
    const hf = Math.atan(Math.tan((cam.fov || 72) / DEG / 2) * (cam.aspect || 16 / 9)) + 0.08;
    const cosLim = Math.cos(hf);
    for (const e of S.enemyList()) {
      if (e.hudReveal) continue;
      if (e.getAimPoint) e.getAimPoint(_ep); else _ep.copy(e.position).setY(e.position.y + 1.2);
      const dx = _ep.x - _eye.x, dz = _ep.z - _eye.z, d = Math.hypot(dx, dz);
      if (d > 55 || d < 0.01) continue;
      if ((dx * _fw.x + dz * _fw.z) / d < cosLim) continue;
      if (ph.lineOfSight(_eye, _ep)) S.seen.set(e, ctx.time.t);
    }
  }

  // ------------------------------------------------------------------ layout
  function layout() {
    const W = Math.max(1, window.innerWidth), H = Math.max(1, window.innerHeight);
    const s = Math.max(0.5, Math.min(W / DESIGN_W, H / DESIGN_H));
    S.W = W; S.H = H; S.dpr = window.devicePixelRatio || 1;
    if (s !== S.scale || !S._laid) {
      S.scale = s; S._laid = true;
      const tr = `scale(${s})`;
      for (const a of allAnchors) css(a, 'transform', tr);
    }
  }

  // ------------------------------------------------------------------ API (ARCHITECTURE §3.hud)
  const api = {
    name: 'hud',
    visible: true,
    debug,
    banner(title, subtitle, seconds) { overlay.setBanner(title, subtitle, seconds); },
    /** Stage kicker shown above the objective (normally set from MISSION_STAGE). */
    setStageLabel(text) { S.stageLabel = text || ''; },
    objective(text, target = null, progress = null) {
      if (!text) { S.objective = null; return; }
      const prev = S.objective;
      const same = prev && prev.text === text;
      S.objective = {
        text,
        target: target ? new THREE.Vector3(target.x, target.y, target.z) : null,
        progress: progress == null ? null : +progress,
        t0: same ? prev.t0 : ctx.time.t,
        lift: 0,
      };
    },
    prompt(text) { center.setPrompt(text || null); },
    subtitle(speaker, text, seconds) { overlay.addSubtitle(speaker, text, seconds); },
    notify(text) { if (text) top.addNote(text); },
    showResults(stats = {}) {
      const st = S.stats;
      const acc = stats.accuracy != null ? stats.accuracy : (st.pellets > 0 ? Math.min(1, st.hits / st.pellets) : 0);
      S.results = {
        time: stats.time != null ? stats.time : ctx.time.t - st.t0,
        kills: stats.kills != null ? stats.kills : st.kills,
        accuracy: acc,
        headshots: stats.headshots != null ? stats.headshots : st.headshots,
        failed: !!stats.failed,
      };
      S.titleShown = true;
      setMenu('results');
      unlock();
    },
    /** Open a menu directly: 'title' | 'pause' | 'controls' | 'death' | 'results' | null. */
    menu(name) {
      if (name === 'title') S.titleShown = true;
      if (name === 'death' && !S.deathCause) S.deathCause = ENEMIES.battlemage;
      setMenu(name || null);
    },
    get menuState() { return S.menu; },
    /** Session stats (fires, pellets, hits, kills, headshots). */
    get stats() { return { ...S.stats }; },
    /** Snapshot for playtests. */
    state() {
      return {
        menu: S.menu, hudOn: S.hudOn(), heading: S.heading(), scale: S.scale,
        weapon: S.frameWeapon ? { id: S.frameWeapon.id, charges: S.frameWeapon.charges, max: S.frameWeapon.max, ads: S.frameWeapon.ads } : null,
        fx: { damage: ctx.render.fx ? ctx.render.fx.damage : 0, lowHealth: ctx.render.fx ? ctx.render.fx.lowHealth : 0 },
        stats: { ...S.stats },
        ...center.debug(), ...top.debug(), ...overlay.debug(),
      };
    },
    update() {
      if (live && S.started && S.menu === null && ctx.input.pressed('pause') && !ctx.input.locked) { setMenu('pause'); setPaused(true); }
    },
    preRender(frameDt) {
      const dt = Math.min(0.1, Math.max(0, frameDt || 0));
      layout();
      S.frameWeapon = readWeapon();
      menuLogic();
      const onHud = S.hudOn();
      css(root, 'display', onHud ? '' : 'none');
      center.updateFx(dt);
      if (duelUi && ctx.duel.active) {
        ctx.render.fx.damage *= 0.3 + 0.7 * ctx.duel.opts.flash;      // the red pulse is a flash too (DUEL.md D5)
        if (onHud) overlay.update(dt);
      } else if (onHud) {
        updateVisibility();
        center.update(dt);
        top.update(dt);
        bottom.update(dt);
        overlay.update(dt);
        if (ctx.mode !== 'playtest') { top.draw(); bottom.draw(); }
      }
      menus.update();
    },
  };
  return api;
}
