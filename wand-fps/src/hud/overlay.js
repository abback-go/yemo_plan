// OWNER: hud. Centre stage banners, subtitles and the projected objective
// waypoint (diamond + distance, clamped to the screen edge when off-screen).
import * as THREE from 'three';
import { el, svgIcon, css, txt, fade, r2 } from './dom.js';
import { STRINGS, SPEAKERS, C, clamp, smooth, easeOutCubic } from './theme.js';
import { OBJECTIVE_ICON } from './icons.js';

export function createOverlay(S, A) {
  const { ctx } = S;

  // =================================================================== banner
  const ban = el('div', 'wh-ban', A.cc);
  const banK = el('div', 'wh-ban-k', ban);
  el('span', 'wh-rule', banK);
  const banKText = el('span', '', banK, STRINGS.missionName);
  el('span', 'wh-rule r', banK);
  const banT = el('div', 'wh-ban-t', ban, '');
  const banO = el('div', 'wh-ban-o', ban);
  const banRL = el('span', 'wh-rule', banO);
  el('i', '', banO);
  const banRR = el('span', 'wh-rule r', banO);
  const banS = el('div', 'wh-ban-s', ban, '');
  let banner = null;

  function setBanner(title, subtitle, seconds = 4.6, kicker = STRINGS.missionName) {
    banner = { t0: ctx.time.t, dur: Math.max(1.5, seconds || 4.6) };
    txt(banT, title || '');
    txt(banS, subtitle || '');
    txt(banKText, kicker || '');
    fade(banS, subtitle ? 1 : 0);
  }

  function updateBanner() {
    if (!banner) { fade(ban, 0); return; }
    const age = ctx.time.t - banner.t0;
    if (age > banner.dur) { banner = null; fade(ban, 0); return; }
    const inA = easeOutCubic(age / 0.7);
    const outA = 1 - smooth(banner.dur - 0.9, banner.dur, age);
    fade(ban, smooth(0, 0.45, age) * outA);
    css(banT, 'letterSpacing', `${r2(0.14 + 0.2 * (1 - inA))}em`);
    css(banT, 'transform', `translateY(${r2(6 * (1 - inA))}px)`);
    const rw = r2(170 * easeOutCubic((age - 0.15) / 0.8));
    css(banRL, 'width', `${Math.max(0, rw)}px`); css(banRR, 'width', `${Math.max(0, rw)}px`);
    css(banS, 'opacity', String(r2(smooth(0.35, 0.9, age))));
  }

  // =================================================================== subtitles
  const sub = el('div', 'wh-sub', A.bc);
  const lines = [];
  function addSubtitle(speaker, text, seconds) {
    const dur = seconds || clamp(1.6 + (text || '').length * 0.075, 2.2, 7);
    const n = el('div', 'wh-sub-l', sub);
    if (speaker) {
      const b = el('b', '', n, speaker);
      b.style.color = SPEAKERS[speaker] || C.goldHi;
    }
    n.appendChild(document.createTextNode(text || ''));
    lines.push({ n, t0: ctx.time.t, dur });
    while (lines.length > 2) lines.shift().n.remove();
  }
  function updateSubs() {
    const t = ctx.time.t;
    for (let i = lines.length - 1; i >= 0; i--) {
      const l = lines[i], age = t - l.t0;
      if (age > l.dur) { l.n.remove(); lines.splice(i, 1); continue; }
      fade(l.n, smooth(0, 0.12, age) * (1 - smooth(l.dur - 0.3, l.dur, age)));
    }
  }

  // =================================================================== waypoint
  const wp = el('div', 'wh-wp', S.root);
  const wpIn = el('div', 'wh-wp-in', wp);
  const arrow = svgIcon('0 0 14 10', '<path d="M7,0 L14,10 L0,10 Z" fill="currentColor"/>', 'wh-wp-arrow', wpIn);
  svgIcon('0 0 24 24', OBJECTIVE_ICON, '', wpIn);
  const wpD = el('div', 'wh-wp-d', wpIn, '');
  const _p = new THREE.Vector3(), _f = new THREE.Vector3(), _d = new THREE.Vector3();

  function updateWaypoint() {
    const o = S.objective;
    const cam = ctx.render.camera;
    if (!o || !o.target || !ctx.player.alive) { fade(wp, 0); return; }
    const dist = S.distanceTo(o.target);
    _p.copy(o.target);
    if (o.lift) _p.y += o.lift;
    _d.subVectors(_p, cam.position);
    cam.getWorldDirection(_f);
    const behind = _d.dot(_f) < 0;
    _p.project(cam);
    let nx = _p.x, ny = _p.y;
    if (behind) { nx = -nx; ny = -ny; }
    const W = S.W, H = S.H;
    const mx = 0.9, my = 0.8;
    let off = behind || Math.abs(nx) > mx || Math.abs(ny) > my;
    if (off) {
      if (behind && Math.abs(nx) < 1e-3 && Math.abs(ny) < 1e-3) ny = -1;
      const k = 1 / Math.max(Math.abs(nx) / mx, Math.abs(ny) / my, 1e-6);
      nx *= k; ny *= k;
    }
    const sx = (nx + 1) / 2 * W, sy = (1 - ny) / 2 * H;
    const fromC = Math.hypot(sx - W / 2, sy - H / 2) / S.scale;
    const ads = S.weapon() ? S.weapon().ads : 0;
    let a = off ? 1 : 0.3 + 0.7 * smooth(36, 130, fromC);
    a *= dist < 2 ? smooth(0.8, 2, dist) : 1;
    a *= 1 - 0.6 * ads;
    fade(wp, a);
    css(wp, 'transform', `translate(${r2(sx)}px, ${r2(sy)}px)`);
    css(wpIn, 'transform', `scale(${r2(S.scale)})`);
    txt(wpD, `${Math.round(dist)}${STRINGS.metres}`);
    if (off) {
      const ang = Math.atan2(nx * W, -ny * H) * 180 / Math.PI;
      fade(arrow, 1);
      css(arrow, 'transform', `rotate(${r2(ang)}deg) translateY(-14px)`);
      css(arrow, 'transformOrigin', '7px 25px');
    } else fade(arrow, 0);
  }

  return {
    setBanner, addSubtitle,
    update() { updateBanner(); updateSubs(); updateWaypoint(); },
    debug() { return { banner: banner ? banT.textContent : null, subtitles: lines.map((l) => l.n.textContent.replace(/\s+/g, ' ').trim()) }; },
  };
}
