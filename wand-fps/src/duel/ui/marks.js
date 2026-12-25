// OWNER: duel/ui. What appears around the middle of the picture, all of it thin and gone within a
// quarter of a second:
//   dot      where the point of the sword goes; nothing while the ring sight is up, nor while a
//            thrust stands in the stone
//   cuts     the blow landed: a stroke broken around the middle, lying in the plane of the cut and
//            running out the way the blade went. A thrust throws the four corners of a lozenge apart,
//            the lance opens the segments of a ring. (No diagonal cross: that is a gun's hit marker.)
//            All of them keep CLEAR px around the middle free: there the steel goes into the stone,
//            and that is what the hit-stop is held for.
//   guards   the blow was stopped: a silver bow that gives way, or, struck at the right moment, a
//            golden ring that springs open
//   wounds   crescents on the side the blow came from, far enough out to leave the foe free; the
//            last blow of the fight wipes them away: the picture is the victor's
//   edge     the foe is out of sight: a small mark at the edge to turn to; it catches fire and grows
//            until the blow falls when he attacks from there
//
// Drawn as SVG in design pixels (1280 x 720), moved by the real clock U.now: hit-stop and slow
// motion never hold them up.
import * as THREE from 'three';
import { el, svg, css, attr, fade, r2 } from '../../hud/dom.js';
import { clamp, smooth, easeOutCubic, wrapDeg } from '../../hud/theme.js';
import { MOVES, cutRoll } from '../moves.js';

const DEG = 180 / Math.PI;
const STEEL = '#f3f7ff', WARM = '#ffe0a0', ICE = '#c4dcff', EMBER = '#ff8a52', GOLD = '#ffd98a';

/** A blade-shaped stroke along +x: pointed at both ends, thickest at `belly` of its length. */
function blade(x0, x1, w, belly = 0.4) {
  const b = x0 + (x1 - x0) * belly;
  return `M${r2(x0)},0 Q${r2(b)},${r2(-w)} ${r2(x1)},0 Q${r2(b)},${r2(w)} ${r2(x0)},0 Z`;
}
/** Tapered arc around the origin, centred on "up": radius r, thickness t in the middle. */
function bow(r, half, t, n = 20) {
  const a = half / DEG, p = (q, u) => `${r2(q * Math.sin(u))},${r2(-q * Math.cos(u))}`;
  let d = '';
  for (let i = 0; i <= n; i++) d += (i ? 'L' : 'M') + p(r, -a + (2 * a * i) / n);
  for (let i = n; i >= 0; i--) d += 'L' + p(r - t * Math.sin((Math.PI * i) / n) ** 0.8, -a + (2 * a * i) / n);
  return d + 'Z';
}
/** The outline three times: a wide faint and a narrow dark one below, so that it reads in a white flash and on black stone. */
function stroke(parent, d, dark = 1.8) {
  const g = svg('g', {}, parent);
  svg('path', { d, fill: 'none', stroke: 'rgba(4,6,12,0.2)', 'stroke-width': dark * 3, 'stroke-linejoin': 'round' }, g);
  svg('path', { d, fill: 'none', stroke: 'rgba(4,6,12,0.5)', 'stroke-width': dark, 'stroke-linejoin': 'round' }, g);
  const f = svg('path', { d }, g);
  return { g, f };
}
/** Nothing of a hit mark is drawn within this radius (design px). RIM adds the dark outline and a hair of air. */
export const CLEAR = 24;
const RIM = CLEAR + 4;
const put = (g, x, y, rot = 0, s = 1) => attr(g, 'transform', `translate(${r2(x)} ${r2(y)}) rotate(${r2(rot)}) scale(${r2(s)})`);

export function createMarks(U, A) {
  const { ctx, duel } = U;
  const pic = svg('svg', { class: 'wd-mid', viewBox: '-320 -320 640 640' }, A.cc);

  // ------------------------------------------------------------------ dot
  const dot = svg('g', {}, pic);
  svg('circle', { r: 4.6, fill: 'rgba(4,6,12,0.16)' }, dot);
  svg('circle', { r: 3.1, fill: 'rgba(4,6,12,0.55)' }, dot);
  svg('circle', { r: 1.9, fill: '#fffaf0' }, dot);

  // ------------------------------------------------------------------ cuts
  const CUT = { life: 0.24, hold: 0.07 }, SPLIT = { life: 0.28, hold: 0.09 }, RING = { life: 0.36, hold: 0.1 };
  // corner of the lozenge, its point at the origin and pointing up: thin arms that run out to nothing
  const ARM = { x: 14, y: 11.5 }, CORNER = `M${-ARM.x},${ARM.y} L0,0 L${ARM.x},${ARM.y} L0,4.6 Z`;
  const cuts = [];
  for (let i = 0; i < 4; i++) {
    const g = svg('g', { style: 'display:none' }, pic);
    const cut = svg('g', {}, g), lead = stroke(cut, blade(0, 46, 5.4, 0.26)), trail = stroke(cut, blade(0, -23, 4.2, 0.3));
    const split = svg('g', {}, g), sides = [];
    for (let k = 0; k < 4; k++) sides.push(stroke(split, CORNER, 1.5));
    const ring = svg('g', {}, g), arcs = [];
    for (let k = 0; k < 3; k++) arcs.push(stroke(ring, bow(24, 40, 3.6)));
    cuts.push({ g, cut, lead, trail, split, sides, ring, arcs, t0: -9, on: false, kind: '', rot: 0, size: 1, life: 0.24, hold: 0.07 });
  }
  let nextCut = 0, hush = -9;        // hush: until when the dot leaves the middle to the steel
  function mark(kind, { rot = 0, size = 1, colour = STEEL, slow = 1 } = {}) {
    const c = cuts[nextCut]; nextCut = (nextCut + 1) % cuts.length;
    const L = kind === 'cut' ? CUT : kind === 'split' ? SPLIT : RING;
    Object.assign(c, { on: true, t0: U.now, kind, rot, size, life: L.life * slow, hold: L.hold * slow });
    if (kind !== 'cut') hush = U.now + 0.16;
    css(c.cut, 'display', kind === 'cut' ? '' : 'none');
    css(c.split, 'display', kind === 'split' || kind === 'kill' ? '' : 'none');
    css(c.ring, 'display', kind === 'ring' ? '' : 'none');
    for (const s of [c.lead, c.trail, ...c.sides, ...c.arcs]) attr(s.f, 'fill', colour);
    U.last = { mark: kind, colour, rot, t: U.now };
  }
  function drawCuts() {
    for (const c of cuts) {
      if (!c.on) continue;
      const age = U.now - c.t0;
      if (age > c.life) { c.on = false; css(c.g, 'display', 'none'); continue; }
      css(c.g, 'display', '');
      attr(c.g, 'opacity', r2(age < c.hold ? 1 : 1 - smooth(c.hold, c.life, age)));
      const out = easeOutCubic(age / 0.12), late = easeOutCubic(age / c.life), z = c.size;
      if (c.kind === 'cut') {
        put(c.cut, 0, 0, c.rot);
        put(c.lead.g, RIM + 10 * out + 5 * late, 0, 0, z); put(c.trail.g, -RIM - 5 * out, 0, 0, z);
      } else if (c.kind === 'ring') {
        // the band of a bow lies inside its radius (24, 3.6 thick)
        const s = Math.max(RIM / 20.4, z * (0.95 + 0.3 * out + 0.12 * late));
        for (let k = 0; k < 3; k++) put(c.arcs[k].g, 0, 0, 120 * k + 26 * late, s);
      } else {
        const R = RIM + ARM.y * z + (c.kind === 'kill' ? 26 : 9) * out + (c.kind === 'kill' ? 14 : 5) * late;
        for (let k = 0; k < 4; k++) { const a = (90 * k) / DEG; put(c.sides[k].g, Math.sin(a) * R, -Math.cos(a) * R, 90 * k, z); }
      }
    }
  }
  /** Which mark a landed blow gets. */
  function hit(p) {
    const s = p.strength === undefined ? 0.5 : p.strength, far = p.ranged ? 0.8 : 1, act = duel.act;
    if (p.blocked) return mark('cut', { rot: 90 - cutRoll(MOVES[p.id] || MOVES.slash1) * DEG, size: 0.62 * far, colour: STEEL, slow: 0.6 });        // turned aside: a small bar across, not a wound
    if (p.killed) { calm = U.now; return mark('kill', { size: 1.35, colour: WARM, slow: 1.7 }); }
    if (p.id === 'lance_fire') return mark('ring', { size: 0.85 + 0.55 * (p.charge || 0), colour: (p.charge || 0) >= 1 ? WARM : ICE, slow: 0.8 + 0.5 * (p.charge || 0) });
    if (p.id === 'shard_return') return mark('split', { size: 0.95, colour: GOLD });
    if (p.id === 'thrust') return mark('split', { size: (0.85 + 0.4 * s) * far, colour: p.weak || s > 0.7 ? WARM : STEEL, slow: p.ranged ? 0.85 : 1.1 });
    const roll = p.id === 'dash' ? (act.side >= 0 ? 0 : Math.PI) : cutRoll(MOVES[p.id] || MOVES.slash1);
    mark('cut', { rot: -roll * DEG, size: (0.86 + 0.4 * s) * far, colour: p.weak ? WARM : STEEL });
  }

  // ------------------------------------------------------------------ guards
  const guards = [];
  for (let i = 0; i < 2; i++) {
    const g = svg('g', { style: 'display:none' }, pic);
    const plain = svg('g', {}, g), one = stroke(plain, bow(46, 46, 3.2));
    attr(one.f, 'fill', STEEL);
    const perfect = svg('g', {}, g), halves = [];
    for (let k = 0; k < 2; k++) { const h = stroke(perfect, bow(46, 76, 3.4)); attr(h.f, 'fill', GOLD); halves.push(h); }
    const tips = [];
    for (let k = 0; k < 2; k++) { const h = stroke(perfect, 'M0,-5 L3.4,0 L0,5 L-3.4,0 Z', 1.8); attr(h.f, 'fill', GOLD); tips.push(h); }
    guards.push({ g, plain, one, perfect, halves, tips, t0: -9, on: false, good: false, rot: 0, soft: 1 });
  }
  let nextGuard = 0;
  function parry(p) {
    const c = guards[nextGuard]; nextGuard = (nextGuard + 1) % guards.length;
    Object.assign(c, { on: true, t0: U.now, good: !!p.perfect, rot: clamp(foeBearing() || 0, -60, 60), soft: 0.45 + 0.55 * duel.opts.flash });
    css(c.plain, 'display', p.perfect ? 'none' : ''); css(c.perfect, 'display', p.perfect ? '' : 'none');
    U.last = { mark: p.perfect ? 'perfect' : 'parry', t: U.now };
  }
  function drawGuards() {
    for (const c of guards) {
      if (!c.on) continue;
      const age = U.now - c.t0, life = c.good ? 0.46 : 0.24;
      if (age > life) { c.on = false; css(c.g, 'display', 'none'); continue; }
      css(c.g, 'display', '');
      if (c.good) {
        const o = easeOutCubic(age / 0.2), late = age / life, r = 0.62 + 0.62 * o + 0.18 * late;
        attr(c.g, 'opacity', r2(c.soft * (1 - smooth(0.16, life, age))));
        for (let k = 0; k < 2; k++) {
          const s = k ? 1 : -1;
          put(c.halves[k].g, s * (1 + 5 * o), 0, s * 90, r);
          put(c.tips[k].g, 0, s * (46 * r + 3), 0, 1.25 - 0.4 * late);
        }
      } else {
        // the bow is pushed in by the blow and lets go
        attr(c.g, 'opacity', r2(1 - smooth(0.08, life, age)));
        put(c.one.g, 0, 7 * easeOutCubic(age / 0.07) - 4 * smooth(0.07, life, age), c.rot, 1);
      }
    }
  }

  // ------------------------------------------------------------------ wounds
  const WIPE = 0.08;                 // s: the last blow takes every trace of the player's own wounds away
  const wounds = [];
  let calm = -1;                     // when the last blow fell
  for (let i = 0; i < 4; i++) {
    const g = svg('g', { style: 'display:none' }, pic);
    svg('path', { d: bow(252, 27, 20), fill: '#b0140a', opacity: 0.42 }, g);
    svg('path', { d: bow(252, 24, 9), fill: '#ff3a20', opacity: 0.95 }, g);
    svg('path', { d: bow(252, 17, 3), fill: '#ffd0bd' }, g);
    wounds.push({ g, on: false, t0: -9, k: 1, src: new THREE.Vector3(), of: null });
  }
  const bearingOf = (v) => U.S.relBearing(v);
  function wound(p) {
    if (calm >= 0) return;
    const P = ctx.player, src = new THREE.Vector3();
    if (p.attacker && p.attacker.position) src.copy(p.attacker.position);
    else if (p.sourcePosition) src.copy(p.sourcePosition);
    else if (p.direction) src.copy(P.position).addScaledVector(p.direction, -6);
    else return;
    const a = bearingOf(src);
    let w = wounds.find((x) => x.on && Math.abs(wrapDeg(bearingOf(x.src) - a)) < 25);
    const again = !!w;
    if (!w) w = wounds.find((x) => !x.on) || wounds.reduce((m, x) => (x.t0 < m.t0 ? x : m));
    // a beam wounds every tick: the crescent stays lit instead of starting over
    Object.assign(w, { on: true, t0: again ? Math.max(w.t0, U.now - 0.05) : U.now, k: clamp(0.6 + (p.amount || 10) / 45, 0.6, 1), of: p.attacker && p.attacker.position ? p.attacker : null });
    w.src.copy(src);
  }
  function drawWounds() {
    const wiped = calm < 0 ? 1 : 1 - smooth(0, WIPE, U.now - calm);
    // the red rim of the picture is the campaign's pulse (hud/center.js): it goes the same way
    if (calm >= 0) U.S.damagePulse *= wiped;
    for (const w of wounds) {
      if (!w.on) continue;
      const age = U.now - w.t0;
      if (age > 1.3 || wiped <= 0) { w.on = false; css(w.g, 'display', 'none'); continue; }
      if (w.of && w.of.alive !== false) w.src.copy(w.of.position);
      css(w.g, 'display', '');
      attr(w.g, 'opacity', r2(w.k * (1 - smooth(0.4, 1.3, age)) * wiped));
      put(w.g, 0, 0, bearingOf(w.src), 1 + 0.06 * (1 - easeOutCubic(age / 0.12)));
    }
  }

  // ------------------------------------------------------------------ edge
  const edge = el('div', 'wd-edge', U.root);
  const pe = svg('svg', { viewBox: '-90 -110 100 220' }, edge);
  const halo = svg('path', { d: 'M8,-116 Q-84,0 8,116 Z', fill: 'url(#wdEdge)' }, pe);
  const fire = svg('g', {}, pe);
  const flame = stroke(fire, 'M4,-100 Q-19,0 4,100 Q-4,0 4,-100 Z', 2);
  const arrow = stroke(pe, 'M-21,-13 L-6,0 L-21,13 L-15.5,0 Z', 2.4);
  svg('defs', {}, pe).innerHTML = '<radialGradient id="wdEdge" gradientUnits="userSpaceOnUse" cx="10" cy="0" r="80" gradientTransform="translate(10 0) scale(1 1.7) translate(-10 0)">'
    + '<stop offset="0" stop-color="#ff5a1e" stop-opacity="0.85"/><stop offset="0.5" stop-color="#ff4a18" stop-opacity="0.28"/><stop offset="1" stop-color="#ff4a18" stop-opacity="0"/></radialGradient>';
  const E = { a: 0, heat: 0, side: 1, out: 0, tell: null };
  function foeBearing() { const e = duel.foe.enemy; return e ? bearingOf(e.position) : null; }
  /** Is any of the foe's body inside the picture? */
  function inSight(e) {
    const c = ctx.render.camera, b = bearingOf(e.position), d = Math.max(0.5, U.S.distanceTo(e.position));
    const half = Math.atan(Math.tan((c.fov / DEG) / 2) * c.aspect) * DEG;
    return Math.abs(b) < half + Math.atan(0.45 / d) * DEG;
  }
  function tell(p) {
    if (p.phase === 'tell') E.tell = { id: p.attack, t0: U.now, dur: Math.max(0.1, p.duration || 0.5), strike: -1, until: Infinity };
    else if (p.phase === 'strike' && E.tell) { E.tell.strike = U.now; E.tell.until = U.now + Math.max(0.35, p.duration || 0); }
    else if (p.phase === 'end' || p.phase === 'stagger' || p.phase === 'death') { if (E.tell) E.tell.until = Math.min(E.tell.until, U.now + (E.tell.strike >= 0 ? 0.12 : 0)); }
  }
  function drawEdge(dt) {
    const e = duel.foe.enemy, live = e && e.alive && !e.dying && ctx.player.alive && duel.state === 'fight';
    if (E.tell && U.now > E.tell.until) E.tell = null;
    const away = live && !inSight(e);
    E.out = away ? E.out + dt : 0;
    const hot = away && !!E.tell;
    // the plain mark waits a moment (every dash passes him); an attack from behind shows at once
    const want = calm >= 0 ? 0 : hot ? 1 : away && E.out > 0.3 ? 0.62 : 0;
    E.a += (want - E.a) * (1 - Math.exp(-dt * (want > E.a ? 30 : calm >= 0 ? 40 : 12)));
    E.heat += ((hot ? 1 : 0) - E.heat) * (1 - Math.exp(-dt * (hot ? 34 : 9)));
    fade(edge, E.a < 0.02 ? 0 : E.a);
    if (E.a < 0.02) return;
    const b = foeBearing() || 0, ab = Math.abs(b);
    if (ab < 168 || E.out <= dt) E.side = b < 0 ? -1 : 1;            // straight behind: keep the side it chose
    const S = U.S, k = S.scale;
    // beside him: half way up. Further round: lower down the edge
    const y = S.H * 0.5 + smooth(75, 180, ab) * S.H * 0.27;
    css(edge, 'transform', `translate(${r2(E.side > 0 ? S.W : 0)}px, ${r2(y)}px) scale(${r2(E.side * k)}, ${r2(k)})`);
    const T = E.tell, grow = T ? (T.strike >= 0 ? 1 : clamp((U.now - T.t0) / T.dur, 0, 1)) : 1;
    const white = T && T.strike >= 0 ? 1 - smooth(0, 0.3, U.now - T.strike) : 0;
    const mix = (from, to, t) => `rgb(${from.map((x, i) => Math.round(x + (to[i] - x) * t)).join(',')})`;
    const colour = mix(E.heat > 0.5 ? [255, 112, 48] : [226, 218, 200], [255, 246, 226], white);
    attr(flame.f, 'fill', colour); attr(arrow.f, 'fill', colour);
    attr(fire, 'opacity', r2(E.heat)); attr(halo, 'opacity', r2(E.heat * (0.35 + 0.65 * grow * grow)));
    put(fire, 0, 0, 0, 1); attr(fire, 'transform', `scale(${r2(0.8 + 0.2 * grow)} ${r2(0.12 + 0.88 * grow)})`);
    put(arrow.g, -E.heat * (6 + 8 * grow - 6 * white), 0, 0, 0.9 + E.heat * (0.45 + 0.35 * grow));       // comes forward as the blow comes nearer
  }

  // ------------------------------------------------------------------ frame
  let dotA = 0;
  return {
    hit, parry, wound, tell,
    reset() {
      for (const c of [...cuts, ...guards, ...wounds]) { c.on = false; css(c.g, 'display', 'none'); }
      Object.assign(E, { a: 0, heat: 0, out: 0, tell: null });
      calm = -1; hush = -9;
      fade(edge, 0);
    },
    draw(dt) {
      const scope = duel.motion.pose ? duel.motion.pose.scope01 : duel.act.aim01;
      const still = duel.state === 'won' ? 1 - smooth(0.2, 0.7, duel.stateT) : ctx.player.alive ? 1 : 0;
      dotA = still * (1 - smooth(0.04, 0.42, scope)) * smooth(hush, hush + 0.12, U.now);
      attr(dot, 'opacity', r2(dotA)); css(dot, 'display', dotA < 0.01 ? 'none' : '');
      drawCuts(); drawGuards(); drawWounds(); drawEdge(dt);
    },
    state: () => ({ dot: dotA, edge: { alpha: E.a, heat: E.heat, side: E.side }, wounds: wounds.filter((w) => w.on).map((w) => bearingOf(w.src)), cuts: cuts.filter((c) => c.on).map((c) => c.kind), guards: guards.filter((c) => c.on).map((c) => (c.good ? 'perfect' : 'parry')) }),
  };
}
