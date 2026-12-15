// OWNER: hud. Screen-centre elements: dynamic crosshair, hitmarker, damage
// direction arcs, low-mana warning, interaction prompt, and the health edge
// (ctx.render.fx.damage / lowHealth + DOM fallback vignette).
import * as THREE from 'three';
import { el, svg, svgIcon, css, txt, attr, fade, keycap, r2 } from './dom.js';
import { EQUIP_ICON } from './icons.js';
import { C, STRINGS, clamp, smooth, easeOutCubic, wrapDeg } from './theme.js';

const DEG = 180 / Math.PI;
const XH = 150;               // crosshair svg centre
const HM = 60;                // hitmarker svg centre
const DC = 260;               // damage svg centre

/** Crescent (lens) centred on "up": outer arc radius r1, inner edge bulges to r0 at the middle. */
function crescentPath(cx, cy, r0, r1, halfDeg, n = 24) {
  const a = halfDeg / DEG;
  const pt = (r, t) => `${r2(cx + r * Math.sin(t))},${r2(cy - r * Math.cos(t))}`;
  let d = '';
  for (let i = 0; i <= n; i++) { const t = -a + (2 * a * i) / n; d += (i ? ' L' : 'M') + pt(r1, t); }
  for (let i = n; i >= 0; i--) {
    const u = i / n, t = -a + 2 * a * u;
    const k = Math.sin(Math.PI * u);
    d += ' L' + pt(r1 - (r1 - r0) * Math.pow(k, 0.8), t);
  }
  return d + ' Z';
}
function arcPath(cx, cy, r, halfDeg) {
  const a = halfDeg / DEG;
  const p = (t) => `${r2(cx + r * Math.sin(t))},${r2(cy - r * Math.cos(t))}`;
  return `M${p(-a)} A${r},${r} 0 0 1 ${p(a)}`;
}

export function createCenter(S, A) {
  const { ctx } = S;
  const cc = A.cc;

  // ------------------------------------------------------------ crosshair
  const xh = svg('svg', { class: 'wh-xh', viewBox: '0 0 300 300' }, cc);
  const xhG = svg('g', {}, xh);
  const ticksBack = [], ticks = [];
  for (let i = 0; i < 4; i++) ticksBack.push(svg('rect', { fill: 'rgba(0,0,0,0.42)' }, xhG));
  const ring0 = svg('circle', { cx: XH, cy: XH, r: 20, fill: 'none', stroke: 'rgba(0,0,0,0.38)', 'stroke-width': 3.4 }, xhG);
  const ring1 = svg('circle', { cx: XH, cy: XH, r: 20, fill: 'none', stroke: '#f6f1e6', 'stroke-width': 1.4 }, xhG);
  for (let i = 0; i < 4; i++) ticks.push(svg('rect', { fill: '#f6f1e6' }, xhG));
  const dotB = svg('rect', { x: XH - 2, y: XH - 2, width: 4, height: 4, fill: 'rgba(0,0,0,0.45)' }, xhG);
  const dot = svg('rect', { x: XH - 1, y: XH - 1, width: 2, height: 2, fill: '#f6f1e6' }, xhG);

  // ------------------------------------------------------------ hitmarker
  const hm = svg('svg', { class: 'wh-hm', viewBox: '0 0 120 120' }, cc);
  const hmBack = [], hmFront = [];
  for (let i = 0; i < 4; i++) hmBack.push(svg('line', { stroke: 'rgba(0,0,0,0.55)', 'stroke-linecap': 'square' }, hm));
  for (let i = 0; i < 4; i++) hmFront.push(svg('line', { 'stroke-linecap': 'square' }, hm));
  let hmVariant = '';
  function setHitmarker(variant) {
    if (variant === hmVariant) return;
    hmVariant = variant;
    const big = variant === 'head' ? 1.3 : variant === 'kill' ? 1.12 : 1;
    const r0 = 7 * big, r1 = 15.5 * big;
    const col = variant === 'head' ? '#ffd47a' : variant === 'kill' ? '#ff3b2c' : '#ffffff';
    const w = variant === 'hit' ? 2.1 : 2.7;
    for (let i = 0; i < 4; i++) {
      const a = (45 + i * 90) / DEG;
      const sx = Math.sin(a), sy = -Math.cos(a);
      const pts = { x1: r2(HM + sx * r0), y1: r2(HM + sy * r0), x2: r2(HM + sx * r1), y2: r2(HM + sy * r1) };
      for (const n of [hmBack[i], hmFront[i]]) for (const k in pts) n.setAttribute(k, pts[k]);
      hmBack[i].setAttribute('stroke-width', w + 2.2);
      hmFront[i].setAttribute('stroke', col);
      hmFront[i].setAttribute('stroke-width', w);
    }
  }
  setHitmarker('hit');
  const hit = { t0: -99, variant: 'hit' };

  // ------------------------------------------------------------ damage arcs
  const dmg = svg('svg', { class: 'wh-dmg', viewBox: '0 0 520 520' }, cc);
  const defs = svg('defs', {}, dmg);
  defs.innerHTML = `
    <linearGradient id="whDmgG" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#ff2a14" stop-opacity="0"/>
      <stop offset="0.5" stop-color="#ff2a14" stop-opacity="0.92"/>
      <stop offset="1" stop-color="#ff2a14" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="whDmgL" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#ffb39a" stop-opacity="0"/>
      <stop offset="0.5" stop-color="#ffd2c2" stop-opacity="1"/>
      <stop offset="1" stop-color="#ffb39a" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="whDmgR" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#c4100a" stop-opacity="0"/>
      <stop offset="0.5" stop-color="#c4100a" stop-opacity="0.6"/>
      <stop offset="1" stop-color="#c4100a" stop-opacity="0"/>
    </linearGradient>`;
  const ARCS = 6;
  const arcs = [];
  for (let i = 0; i < ARCS; i++) {
    const g = svg('g', { style: 'display:none' }, dmg);
    svg('path', { d: crescentPath(DC, DC, 112, 140, 30), fill: 'url(#whDmgR)', opacity: 0.55 }, g);
    svg('path', { d: crescentPath(DC, DC, 118, 129, 25), fill: 'url(#whDmgG)' }, g);
    svg('path', { d: arcPath(DC, DC, 129, 19), fill: 'none', stroke: 'url(#whDmgL)', 'stroke-width': 1.4 }, g);
    svg('path', { d: `M${DC - 6},${DC - 131} L${DC},${DC - 139} L${DC + 6},${DC - 131} Z`, fill: '#ff6a52' }, g);
    arcs.push({ g, active: false, t0: 0, strength: 0, src: new THREE.Vector3(), attacker: null });
  }

  // ------------------------------------------------------------ warning + prompt
  const warn = el('div', 'wh-warn', cc);
  const warnKey = keycap('R', warn);
  const warnText = el('span', '', warn, STRINGS.reloadNeeded);
  const prompt = el('div', 'wh-prompt', cc);
  const promptKey = keycap('F', prompt);
  const promptText = el('span', '', prompt, '');
  let promptValue = null, promptT0 = -99;

  // ------------------------------------------------------------ danger (enemy explosive orb nearby)
  const danger = el('div', 'wh-danger', cc);
  const dangerIc = svgIcon('0 0 48 48', EQUIP_ICON.shockwave, 'ic', danger);
  dangerIc.setAttribute('fill', 'none'); dangerIc.setAttribute('stroke', 'currentColor');
  const dangerArrow = svgIcon('0 0 18 11', '<path d="M9,0 L18,11 L9,7.5 L0,11 Z" fill="currentColor"/>', 'ar', danger);
  const DANGER_R = 96, DANGER_DIST = 9;
  const _dp = new THREE.Vector3();
  function dangerSource() {
    const list = S.debug.projectiles || (ctx.spells && ctx.spells.projectiles) || [];
    const kinds = (ctx.spells && ctx.spells.kinds) || {};
    let best = null, bd = DANGER_DIST;
    for (const p of list) {
      if (!p || p.alive === false || !p.position) continue;
      if (S.isPlayer(p.owner) || p.team === 'player') continue;
      const def = kinds[p.kind];
      const explosive = p.kind === 'mage_orb' || p.kind === 'shockwave_orb' || (def && (def.explosive || def.radius > 0));
      if (!explosive) continue;
      const d = _dp.copy(p.position).distanceTo(ctx.player.position);
      if (d < bd) { bd = d; best = p; }
    }
    return best ? { p: best, d: bd } : null;
  }
  function updateDanger() {
    const src = ctx.player.alive ? dangerSource() : null;
    if (!src) { fade(danger, 0); return; }
    const ang = S.relBearing(src.p.position) / DEG;
    const x = Math.sin(ang) * DANGER_R, y = -Math.cos(ang) * DANGER_R;
    const pulse = 0.88 + 0.12 * Math.cos(ctx.time.t * 14);
    fade(danger, (0.78 + 0.22 * (1 - src.d / DANGER_DIST)) * pulse);
    css(danger, 'transform', `translate(${r2(x)}px, ${r2(y)}px)`);
    css(dangerArrow, 'transform', `rotate(${r2(ang * DEG)}deg) translateY(-38px)`);
    css(dangerIc, 'transform', `scale(${r2(1 + 0.08 * Math.cos(ctx.time.t * 14))})`);
  }

  // ------------------------------------------------------------ fallback vignette
  const vig = el('div', 'wh-vig', S.root);
  S.root.insertBefore(vig, S.root.firstChild);

  // ------------------------------------------------------------ events
  const E = ctx.EV;
  ctx.events.on(E.HIT_CONFIRM, (p) => {
    hit.t0 = ctx.time.t;
    const v = p.headshot ? 'head' : p.killed ? 'kill' : 'hit';
    // a kill/headshot upgrade within the same pop keeps the stronger variant
    hit.variant = v;
  });
  ctx.events.on(E.KILL, (p) => {
    if (!S.isPlayer(p.killer)) return;
    if (ctx.time.t - hit.t0 < 0.05) { hit.variant = p.headshot ? 'head' : 'kill'; }
    else { hit.t0 = ctx.time.t; hit.variant = p.headshot ? 'head' : 'kill'; }
  });
  const _v = new THREE.Vector3();
  ctx.events.on(E.PLAYER_DAMAGED, (p) => {
    const t = ctx.time.t;
    S.damagePulse = Math.min(1, S.damagePulse + 0.35 + Math.min(0.65, (p.amount || 0) / 40));
    let src = p.sourcePosition || null;
    if (!src && p.direction) src = _v.copy(ctx.player.position).addScaledVector(p.direction, -6);
    if (!src) return;
    const ang = S.relBearing(src);
    let slot = null;
    for (const a of arcs) if (a.active && Math.abs(wrapDeg(S.relBearing(a.src) - ang)) < 22) { slot = a; break; }
    if (!slot) {
      slot = arcs.find((a) => !a.active) || arcs.reduce((m, a) => (a.t0 < m.t0 ? a : m), arcs[0]);
    }
    slot.active = true; slot.t0 = t;
    slot.src.copy(src);
    slot.attacker = p.attacker && p.attacker.position ? p.attacker : null;
    slot.strength = clamp(0.55 + (p.amount || 10) / 40, 0.55, 1);
  });
  ctx.events.on(E.PLAYER_RESPAWN, () => { for (const a of arcs) a.active = false; S.damagePulse = 0; });

  // ------------------------------------------------------------ crosshair state
  const XS = { gap: 12, bloom: 0, alpha: 1, red: 0, lastFireT: -9 };
  ctx.events.on(E.WEAPON_FIRE, () => { XS.bloom = Math.min(1, XS.bloom + 0.32); XS.lastFireT = ctx.time.t; });
  const _ray = { o: new THREE.Vector3(), d: new THREE.Vector3() };
  let rayFrame = 0;

  function targetUnderCrosshair() {
    const ph = ctx.physics, pl = ctx.player;
    if (!ph || !ph.raycast || !pl.getAimRay) return false;
    const r = pl.getAimRay();
    const h = ph.raycast(r.origin, r.direction, 140, { statics: true, hitboxes: true, ignore: pl });
    return !!(h && h.actor && h.actor !== pl && h.actor.team === 'enemy' && h.actor.alive !== false);
  }

  function spreadRadians(w) {
    const wpn = ctx.weapons;
    if (wpn && typeof wpn.spread === 'number' && isFinite(wpn.spread)) return wpn.spread;
    // fallback model (until weapons publishes .spread): base + movement + air + bloom, shrinks with ADS
    const info = w.info, pl = ctx.player;
    const sp = pl.velocity ? Math.hypot(pl.velocity.x, pl.velocity.z) : 0;
    const move = clamp(sp / 6.6, 0, 1.2);
    let s = info.baseSpread + info.moveSpread * move + (pl.grounded === false ? 0.03 : 0) + (pl.crouched ? -info.baseSpread * 0.25 : 0);
    s += XS.bloom * info.baseSpread * 1.4;
    return s * (1 - w.ads) + info.adsSpread * w.ads;
  }

  function updateCrosshair(dt, w) {
    const pl = ctx.player;
    XS.bloom *= Math.exp(-dt * 6.5);
    const vfov = (ctx.render.camera.fov || 72) / DEG;
    let gap = 10;
    if (w) gap = Math.tan(spreadRadians(w)) / Math.tan(vfov / 2) * 360;   // logical px at 720 design height
    gap = clamp(gap, 4.5, 120);
    XS.gap += (gap - XS.gap) * (1 - Math.exp(-dt * 28));
    // visibility: hidden while sprinting / mantling / dead / ADS (starlance fully)
    let a = 1;
    if (!w) a = 0;
    if (!pl.alive) a = 0;
    a *= 1 - clamp(pl.sprintBlend != null ? pl.sprintBlend * 1.4 : (pl.sprinting ? 1 : 0), 0, 1);
    if (pl.state === 'mantle') a *= 0.0;
    if (pl.dashing) a *= 0.3;
    const ads = w ? w.ads : 0;
    const isLance = w && w.id === 'starlance';
    const ticksA = a * (1 - smooth(0.05, 0.6, ads));
    const dotA = isLance ? a * (1 - smooth(0.05, 0.45, ads)) : a * (1 - 0.35 * ads);
    // red tint when an enemy is under the reticle (checked every 3rd frame)
    if (++rayFrame % 3 === 0) XS.red = (a > 0.1 && targetUnderCrosshair()) ? 1 : 0;
    const col = XS.red ? '#ff5a46' : '#f6f1e6';
    const isHail = w && w.id === 'hailstone';
    const g = Math.round(XS.gap);
    const L = isHail ? 6 : isLance ? 10 : 9;
    const T = 2;
    const set = (n, x, y, wd, ht) => { attr(n, 'x', x); attr(n, 'y', y); attr(n, 'width', wd); attr(n, 'height', ht); };
    // tick geometry: top, right, bottom, left
    const off = isHail ? g + 1 : g;
    const geo = [
      [XH - T / 2, XH - off - L, T, L], [XH + off, XH - T / 2, L, T],
      [XH - T / 2, XH + off, T, L], [XH - off - L, XH - T / 2, L, T],
    ];
    for (let i = 0; i < 4; i++) {
      const [x, y, wd, ht] = geo[i];
      set(ticks[i], x, y, wd, ht); attr(ticks[i], 'fill', col);
      set(ticksBack[i], x - 1, y - 1, wd + 2, ht + 2);
      fade(ticks[i], ticksA); fade(ticksBack[i], ticksA);
    }
    if (isHail) {
      attr(ring0, 'r', g); attr(ring1, 'r', g); attr(ring1, 'stroke', col);
      fade(ring0, ticksA); fade(ring1, ticksA * 0.9);
    } else { fade(ring0, 0); fade(ring1, 0); }
    attr(dot, 'fill', col);
    fade(dot, dotA); fade(dotB, dotA * 0.9);
    fade(xh, Math.max(ticksA, dotA));
    XS.ticksA = ticksA; XS.dotA = dotA;
  }

  function updateHitmarker() {
    const age = ctx.time.t - hit.t0;
    const strong = hit.variant !== 'hit';
    const hold = strong ? 0.26 : 0.14, end = strong ? 0.52 : 0.3;
    if (age < 0 || age > end) { fade(hm, 0); return; }
    setHitmarker(hit.variant);
    const pop = 1 + (strong ? 0.6 : 0.42) * (1 - easeOutCubic(age / 0.085));
    css(hm, 'transform', `scale(${r2(pop)})`);
    fade(hm, age < hold ? 1 : 1 - (age - hold) / (end - hold));
  }

  function updateArcs() {
    const t = ctx.time.t;
    for (const a of arcs) {
      if (!a.active) { css(a.g, 'display', 'none'); continue; }
      const age = t - a.t0;
      if (age > 2.1 || !ctx.player.alive) { a.active = false; css(a.g, 'display', 'none'); continue; }
      if (a.attacker && a.attacker.alive !== false) a.src.copy(a.attacker.position);
      const ang = S.relBearing(a.src);
      const alpha = a.strength * smooth(0, 0.05, age) * (1 - smooth(0.85, 2.1, age));
      css(a.g, 'display', '');
      attr(a.g, 'transform', `rotate(${r2(ang)} ${DC} ${DC})`);
      attr(a.g, 'opacity', r2(alpha));
    }
  }

  function updateWarn(w) {
    if (!w || !ctx.player.alive || w.reloading || w.max <= 0) { fade(warn, 0); return; }
    const frac = w.charges / w.max;
    if (frac > 0.25) { fade(warn, 0); return; }
    const emptyNow = w.charges <= 0;
    txt(warnText, emptyNow ? STRINGS.empty : STRINGS.reloadNeeded);
    css(warn, 'color', emptyNow ? C.blood : C.ember);
    const pulse = 0.62 + 0.38 * (0.5 + 0.5 * Math.cos(ctx.time.t * (emptyNow ? 9 : 6)));
    fade(warn, pulse);
  }

  function updatePrompt() {
    if (!promptValue || !ctx.player.alive) { fade(prompt, 0); return; }
    const age = ctx.time.t - promptT0;
    fade(prompt, smooth(0, 0.12, age));
  }

  function updateHealthFx(dt) {
    const pl = ctx.player;
    S.damagePulse *= Math.exp(-dt * 2.2);
    const hp = pl.maxHealth > 0 ? pl.health / pl.maxHealth : 1;
    const low = pl.alive ? 1 - smooth(0.18, 0.55, hp) : 1;
    const fx = ctx.render.fx;
    if (fx) { fx.damage = clamp(S.damagePulse, 0, 1); fx.lowHealth = clamp(low, 0, 1); }
    const native = ctx.render.features && ctx.render.features.damageVignette;
    const pulse = low > 0.4 ? 0.85 + 0.15 * Math.cos(ctx.time.t * 5.2) : 1;
    const a = native || !S.hudOn() ? 0 : clamp(low * 0.78 * pulse + S.damagePulse * 0.5, 0, 1);
    fade(vig, a);
  }

  return {
    setPrompt(text) {
      if (!text) { promptValue = null; return; }
      if (text === promptValue) return;
      promptValue = text; promptT0 = ctx.time.t;
      const m = /^\s*\[([^\]]+)\]\s*(.*)$/.exec(text);
      if (m) { txt(promptKey, m[1]); css(promptKey, 'display', ''); txt(promptText, m[2]); }
      else { css(promptKey, 'display', 'none'); txt(promptText, text); }
    },
    update(dt) {
      const w = S.weapon();
      updateCrosshair(dt, w);
      updateHitmarker();
      updateArcs();
      updateWarn(w);
      updatePrompt();
      updateDanger();
    },
    updateFx(dt) { updateHealthFx(dt); },
    debug() {
      return {
        crosshairGap: XS.gap, crosshairRed: XS.red, crosshairTicks: XS.ticksA, crosshairDot: XS.dotA,
        hitmarker: { age: ctx.time.t - hit.t0, variant: hit.variant },
        arcs: arcs.filter((a) => a.active).map((a) => ({ angle: S.relBearing(a.src), age: ctx.time.t - a.t0 })),
        prompt: promptValue,
      };
    },
  };
}
