// OWNER: duel/fx. Everything that flashes, flies or glows in the duel: swept blade sheet, hit bursts,
// marks, sword-light, the star lance, parry, dash, the light all of it casts on the hall, and the
// screen effects. The ONLY duel module that writes ctx.render.fx; all of it scaled by duel.opts.flash.
//
// Clocks. Matter (sparks, stones, the blade sheet) lives on action time and hangs in the air during a
// hit-stop. Flashes, lights and screen effects ("pops") live on real time: they strike and are gone,
// so a held frame shows the wound and the flying stone, not a white blob.
//
// For other modules (details in NOTES.md):
//   fx.ribbon(points, n, opts)      soft strand of light in the world this frame (tether.frame runs before fx.frame)
//   fx.light(k, p, color, cd, d)    'palm' light from the tether (kept until set again)
//   fx.burst(kind, params)          the recipes, by hand: 'hit' 'wall' 'parry' 'lance' 'dash'
//   fx.clear()                      screen effects to zero
import * as THREE from 'three';
import { DEV } from '../events.js';
import { MOVES, TINT } from '../moves.js';
import { CURVES, CELL } from '../../vfx/atlas.js';
import { Batch, sheetMaterial, KIND } from './batch.js';
import { MARK } from './shaders.js';
import { createMarks } from './marks.js';
import { createSparks } from './sparks.js';
import { createStones } from './stones.js';
import { createTrail } from './trail.js';
import { createLights } from './lights.js';
import { createLance } from './lance.js';
import { createDash } from './dash.js';
import { createFoeFx } from './foe.js';
import { V, UP, WHITE, EMBER, DRAWN, clamp, smooth, mul, mixc } from './kit.js';

const NOT_ME = { team: 'player' };                 // rays that see walls and the foe, not the player

/** Way of the edge on screen (view x right, y up) when the measured path is not usable. */
const CUT = { slash1: [-0.86, -0.5], slash2: [0.86, 0.5], thrust: [0.25, 0.97], parry: [-0.6, 0.8] };
/** Depth of the foe's body when the blow does not say where it came out. */
const THICK = 0.72;
/** cd per square metre his stone takes from a flash before its colour and its cracks are gone. */
const LUX = 5;
/**
 * What the blade leaves in the air, by what it is doing (trail.js): gain, body 0..1 (width of the crescent; 0 = only the
 * line of the point), life (s), streak (thrust). The full sheet belongs to the blow alone: the raise and the way back
 * are a thread of it, so the picture tells when the blow lands.
 */
const SHEET = {
  none: { gain: 0, body: 0, life: 0.05 }, raise: { gain: 0.10, body: 0, life: 0.045 }, cut: { gain: 1, body: 1, life: 0.12 }, after: { gain: 0.10, body: 0, life: 0.05 },
  thrust: { gain: 0, body: 0, life: 0.075, streak: 1 }, parry: { gain: 0.42, body: 0.26, life: 0.07 }, dash: { gain: 0.26, body: 0, life: 0.06 }, pass: { gain: 0.6, body: 0.55, life: 0.08 }, play: { gain: 0.7, body: 0.55, life: 0.085 },
};

const tintOf = (id) => (id === 'dash' ? DRAWN.dash : /^lance/.test(id) ? DRAWN.lance : /^parry|^shard/.test(id) ? DRAWN.parry : id === 'tether' ? DRAWN.gold : DRAWN.steel);

export function createFx(ctx, duel) {
  const R = ctx.render.fx;
  const rng = ctx.rng('duel:fx');
  const cam = ctx.render.camera, vmCam = ctx.render.viewmodel.camera;
  const { act, arms, clock } = duel;
  const trail = createTrail(), lights = createLights(ctx), sparks = createSparks(ctx.rng('duel:sparks'));
  let core = null, VF = null, world = null, vm = null, marks = null, stones = null;
  const pops = [];                           // { age, dur, clock, draw(u, age) , screen(u) }
  const bolts = [];                          // sword-light in flight
  const palm = { c: [...TINT.tetherL], i: 0 };
  const tintNow = new THREE.Color(...DRAWN.steel);
  const last = {};                           // what the latest event of each kind set off, for the playtests
  let floorY = 0.6, sheetT = 0, lastT = 0;

  const flash = () => duel.opts.flash;
  const camR = V(), camU = V(), camB = V(), eye = V();
  function readCam() { cam.updateMatrixWorld(); const e = cam.matrixWorld.elements; camR.set(e[0], e[1], e[2]).normalize(); camU.set(e[4], e[5], e[6]).normalize(); camB.set(e[8], e[9], e[10]).normalize(); eye.set(e[12], e[13], e[14]); }
  /** World direction the edge travels for action `id`: measured from the drawn blade if it is fast, else the table. */
  function cutDir(id, fwd) {
    if (id === 'dash' && act.dir) return act.dir.clone();
    const c = trail.state, t = CUT[id] || CUT.slash1;
    const fast = (id === 'slash1' || id === 'slash2') && c.cutSpeed > 10 && c.cut.x * t[0] > 0;
    const x = fast ? c.cut.x : t[0], y = fast ? c.cut.y : t[1];
    const d = V().addScaledVector(camR, x).addScaledVector(camU, y);
    if (fwd) d.addScaledVector(fwd, -d.dot(fwd));
    return d.normalize();
  }
  const pop = (dur, draw, o = {}) => { const p = { age: 0, dur, draw, clock: o.clock || 'real', screen: o.screen || null, vm: !!o.vm }; pops.push(p); return p; };
  const _q = V();
  const towardEye = (p, m) => V().subVectors(eye, p).normalize().multiplyScalar(m).add(p);

  // ------------------------------------------------------------------ screen effects
  /** Screen effects back to nothing; frame() adds what is alive. Also called from outside (shots). */
  function clear() { R.radial = R.chroma = R.edgeDark = R.desat = R.focus = R.scopeBlur = 0; R.exposureBias = 0; R.centerX = R.centerY = 0.5; R.radialInner = 0.08; }
  const _p = V();
  function centerOn(p) {
    _p.copy(p).project(cam);
    if (_p.z < 1) { R.centerX = clamp(_p.x * 0.5 + 0.5, 0.1, 0.9); R.centerY = clamp(_p.y * 0.5 + 0.5, 0.1, 0.9); }
  }

  // ------------------------------------------------------------------ building blocks
  function dust(at, n, dir, o) {
    lights.quiet(() => VF.smoke(at, n, {
      albedo: o.albedo ?? [0.42, 0.4, 0.37], speed: o.speed, dir, cone: o.cone ?? 0.6, size0: o.size0, size1: o.size1, life: o.life ?? [0.35, 0.7],
      alpha: o.alpha ?? 0.32, gravity: o.gravity ?? 0.15, drag: o.drag ?? 3.6, curve: CURVES.dust, soft: { n: UP, d: -floorY }, softDist: o.low ? 0.05 : 0.2,      // low: a puff that rolls over the paving is all within a hand of it
    }));
  }
  /** Directional flash: long ray along `ax`, gone in `dur` real seconds; full size on its very first frame. */
  function star(at, ax, size, color, k, dur, p = 0, drift = null, layer = 'world') {
    const s = rng.next();
    pop(dur, (u) => {
      const B = layer === 'vm' ? vm : world, f = (1 - u) * (1 - u), g = 1 + 0.35 * Math.sqrt(u);
      const q = _q.copy(typeof at === 'function' ? at() : at);
      if (drift) q.addScaledVector(drift, u);
      // sizes are for a blow at arm's length and beyond: when the player flies through his own flash it must not fill the screen
      const c = layer === 'vm' ? 1 : clamp(q.distanceTo(eye) / 1.5, 0.12, 1);
      B.bill(q, size * g * c, size * c * (p > 0.4 ? g : 0.62 * (1 - 0.6 * u)), ax, KIND.STAR, color, k * f * c * flash(), p, s, layer === 'vm' ? 0 : 0.05);
    }, { vm: layer === 'vm' });
  }
  function glow(at, size, color, k, dur, layer = 'world') {
    pop(dur, (u) => { const q = typeof at === 'function' ? at() : at; (layer === 'vm' ? vm : world).bill(q, size * (0.8 + 0.4 * u), size * (0.8 + 0.4 * u), null, KIND.GLOW, color, k * (1 - u) * (1 - u) * flash(), 0, 0, layer === 'vm' ? 0 : 0.25); }, { vm: layer === 'vm' });
  }

  /** Metres from p to the nearest stone of his body. */
  function toStone(p) {
    let best = 9;
    for (const v of (duel.foe && duel.foe.enemy && duel.foe.bodyVolumes && duel.foe.bodyVolumes()) || []) {
      _p.subVectors(v.b, v.a); const k = clamp(_q.subVectors(p, v.a).dot(_p) / Math.max(1e-6, _p.lengthSq()), 0, 1);
      best = Math.min(best, _q.copy(v.a).addScaledVector(_p, k).distanceTo(p) - Math.min(v.rx, v.rz));
    }
    return Math.max(0.12, best);
  }
  /** 0..1: what is left of a light of i cd at p so that the nearest stone stays stone and not white paper. */
  const spare = (p, i, lux = LUX) => { const d = toStone(p); return Math.min(1, (lux * d * d) / Math.max(i, 1e-3)); };
  /** The same lamp, drawn back toward the eye until it hangs clear of every part of him: beside a pauldron it burns a white hole in the stone. */
  const clearOf = (p, gap = 0.62) => { for (let i = 0; i < 6 && toStone(p) < gap; i++) p.addScaledVector(camB, 0.12).addScaledVector(UP, 0.04); return p; };

  // ------------------------------------------------------------------ blows on the foe
  /** Steel on his stone blade: a bright bite where they meet, sparks thrown along both edges, chips; no wound. */
  function ward(e) {
    readCam();
    const s = clamp(e.strength ?? 0.4, 0.05, 1), P = e.position, F = duel.foe.anchors, hot = mixc(DRAWN.steel, WHITE, 0.25), ranged = !!e.ranged, far = P.distanceTo(eye);
    const theirs = V().subVectors(F.tip, F.blade).normalize(), D = V().subVectors(P, eye).normalize(), C = cutDir(e.id, D), at = towardEye(P, 0.12);
    star(at, C, 0.36 + 0.3 * s, mul(hot, 2.8), 1, 0.055 + 0.02 * s, 0.75);
    glow(at, 0.2 + 0.12 * s, mul([1, 0.72, 0.42], 1.3), 0.8, 0.07);
    // the cut slides off along his blade, the rest comes back at the hand
    const slide = V().copy(theirs).multiplyScalar(theirs.dot(C) < 0 ? -1 : 1).addScaledVector(C, 0.35).addScaledVector(D, -0.25).normalize();
    sparks.spawn(at, slide, Math.round(12 + 14 * s), { cone: 0.42, speed: [4, 11 + 5 * s], life: [0.14, 0.4], width: 0.0048, color: mul(hot, 6), end: [2.6, 1.1, 0.3], floor: floorY, pre: 0.03, drag: 2.4 });
    sparks.spawn(at, V().copy(D).multiplyScalar(-0.6).addScaledVector(UP, 0.45).normalize(), Math.round(6 + 9 * s), { cone: 1.2, speed: [1.5, 6], life: [0.25, 0.7], width: 0.0036, color: mul(EMBER, 11), end: mul(EMBER, 2.4), floor: floorY, pre: 0.015, drag: 1.4 });
    lights.quiet(() => stones.spawn(P, V().copy(C).addScaledVector(D, -0.5).normalize(), Math.round(2 + 5 * s), { size: [0.006, 0.02 + 0.022 * s], speed: [1.5, 4.5], cone: 0.7, floor: floorY, spread: 0.05, hot: 0.2, life: 1 }));
    dust(P.clone(), 1 + Math.round(s), V().copy(D).negate(), { speed: [0.4, 1.4], size0: [0.04, 0.06], size1: [0.16, 0.28], alpha: 0.22 });
    const i = (0.7 + 1.1 * s) * flash() * (ranged ? 0.8 : 1);
    lights.flash(V().copy(P).addScaledVector(D, -0.4).addScaledVector(UP, 0.15), mixc([1, 0.8, 0.55], WHITE, 0.2), i, 5 + 2 * s, 0.012, 0.035);
    last.ward = last.hit = { tick: ctx.time.tick, id: e.id, strength: s, sparks: 24, stones: 4, flash: 1, light: i, mark: false, ward: true, far };
  }
  function hit(e) {
    if (e.blocked) { ward(e); return; }
    readCam();
    const id = e.id, s = clamp(e.strength ?? 0.4, 0.05, 1), charge = id === 'lance_fire' ? clamp(e.charge ?? (s - 0.6) / 0.4, 0, 1) : 0, thrown = id === 'shard_return';
    const tint = tintOf(id);
    const through = id === 'thrust' || id === 'lance_fire';
    const P = e.position, N = e.normal.clone().normalize(), D = through ? e.direction.clone().normalize() : V().subVectors(P, eye).normalize();
    if (N.dot(D) > -0.1) N.copy(D).negate();
    // a cut carries its own way (direction of the blow, seen in the plane across our line of sight)
    const C = V().copy(e.direction).addScaledVector(D, -e.direction.dot(D)), t = ctx.time.t;
    if (through || C.lengthSq() < 0.09) C.copy(cutDir(id, D)); C.normalize();
    const front = towardEye(P, 0.2);
    const st = last.hit = { tick: ctx.time.tick, id, strength: s, sparks: 0, stones: 0, flash: 0, light: 0, mark: false };
    const spark = (at, dir, n, o) => { sparks.spawn(at, dir, n, { floor: floorY, ...o }); st.sparks += n; };
    const stone = (at, dir, n, o) => { lights.quiet(() => stones.spawn(at, dir, n, { floor: floorY, ...o })); st.stones += n; };
    const hot = mixc(tint, WHITE, 0.2), ember = mul(EMBER, 9);

    if (!through) {
      // ---- a cut: everything leaves along the edge
      const size = 0.42 + 0.75 * s;
      star(front, C, size, mul(hot, 2.7), 1, 0.055 + 0.03 * s, thrown ? 0.8 : 0, thrown ? null : C.clone().multiplyScalar(0.12)); st.flash++;
      const out = V().copy(C).multiplyScalar(0.95).addScaledVector(N, 0.42).normalize();
      spark(front, out, Math.round(9 + 16 * s), { cone: 0.5, flat: 0.55, plane: N, speed: [3.5, 9 + 9 * s], life: [0.12, 0.34 + 0.12 * s], width: 0.0045 + 0.003 * s, color: mul(hot, 7), end: mul(tint, 2), pre: 0.02 });
      spark(front, V().copy(N).multiplyScalar(0.7).addScaledVector(C, 0.5).normalize(), Math.round(3 + 6 * s), { cone: 1.1, speed: [2, 6], life: [0.25, 0.6], width: 0.004, color: ember, end: mul(EMBER, 2), pre: 0.015, drag: 1.4 });
      stone(P.clone().addScaledVector(N, 0.05), V().copy(C).multiplyScalar(0.8).addScaledVector(N, 0.62).addScaledVector(UP, 0.22).normalize(), Math.round((4 + 11 * s) * (thrown ? 2 : 1)), { size: [0.006, 0.018 + 0.062 * s], speed: [1.6, 4 + 4 * s], cone: 0.55, spread: 0.05 + 0.1 * s, hot: thrown ? 0.8 : 0.12, life: 1.1 });
      // a stone sent home bursts on him: pieces of gold fly off to every side
      if (thrown) spark(front, V().copy(N).addScaledVector(UP, 0.35).normalize(), 16, { cone: 1.35, ring: 0.35, speed: [3, 9], life: [0.35, 0.8], width: 0.013, color: mul(DRAWN.parry, 8), end: mul(DRAWN.gold, 2.4), pre: 0.03, drag: 1.6 });
      dust(P.clone().addScaledVector(N, 0.08).addScaledVector(C, 0.14), Math.round(1 + 2.4 * s), V().copy(C).multiplyScalar(0.9).addScaledVector(N, 0.5).normalize(), { speed: [0.8, 2.2], size0: [0.04, 0.07], size1: [0.2, 0.26 + 0.2 * s], alpha: 0.16 + 0.2 * s });
      marks.add({ kind: thrown ? MARK.CRATER : MARK.CUT, at: P, normal: N, along: C, half: 0.17 + (thrown ? 0 : 0.3 * s), wide: thrown ? 0.17 : 0.045 + 0.05 * s, tint: hot, t, seed: rng.next(), actor: e.target, part: e.part, cover: 0.9 }); st.mark = true;
      const i = (0.4 + 3.2 * s * s) * (id === 'dash' ? 0.55 : 1) * flash();      // he passes within an arm's length of the lit stone
      lights.flash(clearOf(V().copy(P).addScaledVector(N, 0.55).addScaledVector(C, 0.42).addScaledVector(UP, 0.1)), mixc(tint, WHITE, 0.1), i, 3.5 + 5 * s, 0.01, 0.022 + 0.03 * s); st.light = i;
    } else {
      // ---- driven through: a round wound in front, the burst leaves on the far side
      const k = id === 'thrust' ? 0.55 + 0.25 * s : 0.8 + 0.9 * charge;
      const out = e.exit ? e.exit.clone() : P.clone().addScaledVector(D, THICK), deep = out.distanceTo(P);
      // sizes are set for a foe across the hall; point-blank the same burst would be the whole screen
      const dist = P.distanceTo(eye), near = id === 'lance_fire' ? clamp(dist / 9, 0.35, 1) : 1;
      const lance = id === 'lance_fire';
      // the spear goes on behind him: a slit of light along its own way on the picture, never a ball that swallows his outline
      const way = V().subVectors(P, arms.anchors.tip); way.addScaledVector(D, -way.dot(D)); if (way.lengthSq() < 1e-4) way.copy(camU); way.normalize();
      star(front, lance ? way : C, (0.7 * k + 0.12) * (0.4 + 0.6 * near), mul(hot, lance ? 2.8 : 2.4), 1, lance ? 0.03 : 0.055, 1); st.flash++;
      star(out.clone().addScaledVector(D, 0.45), way, Math.min(0.9 * k + 0.25, 0.5 + 0.13 * dist), mul(mixc(tint, WHITE, 0.1), 2.6), 0.4 + 0.6 * near, lance ? 0.13 : 0.08, 0);
      if (!lance) pop(0.07, (u) => { const w = 0.03 * k * (1 - u), a = V().copy(P).addScaledVector(D, -0.5), b = V().copy(out).addScaledVector(D, 1.9 * k); world.seg(a, out, w * 0.4, w, KIND.BEAM, mul(hot, 6), 0, flash(), 0, 0.5, 0.35); world.seg(out, b, w, w * 0.2, KIND.BEAM, mul(hot, 6), flash() * (1 - u), 0, 0.5, 1, 0.35); });
      // thrown back at the entry: a flat crown around the wound
      spark(front, N, Math.round(7 + 8 * k), { cone: 1.3, speed: [2.5, 8 + 4 * k], life: [0.12, 0.34], width: 0.0045, color: mul(hot, 5), end: mul(tint, 2), pre: 0.02 });
      // out of the back, wide enough to clear the silhouette
      spark(out, D, Math.round(34 + 34 * k * (0.5 + charge)), { cone: 1.12, ring: 0.5, speed: [14, 22 + 8 * k], life: [0.2, 0.5 + 0.2 * charge], width: 0.011 + 0.003 * charge, color: mul(hot, 7), end: mul(tint, 2.5), pre: 0.085, drag: 4.2 });
      spark(out, D, Math.round(8 + 12 * k), { cone: 1.25, ring: 0.4, speed: [7, 13], life: [0.35, 0.9], width: 0.0055, color: ember, end: mul(EMBER, 2), pre: 0.085, drag: 2.0 });
      stone(P.clone().addScaledVector(N, 0.06), V().copy(N).multiplyScalar(0.8).addScaledVector(UP, 0.3).normalize(), Math.round(5 + 7 * k), { size: [0.008, 0.045 + 0.03 * k], speed: [1.5, 4.5], cone: 0.95, spread: 0.08, hot: 0.2 + 0.3 * charge });
      stone(out, V().copy(D).addScaledVector(UP, 0.18).normalize(), Math.round(8 + 18 * k * (0.4 + charge)), { size: [0.012, 0.08 + 0.075 * k], speed: [3, 8 + 4 * k], cone: 0.55, spread: 0.12, hot: 0.25 + 0.35 * charge, life: 1.7 });
      dust(out.clone().addScaledVector(D, 0.15), Math.round(3 + 5 * k), D, { speed: [1.5, 4 + 2 * k], cone: 0.7, size0: [0.08, 0.14], size1: [0.4, 0.55 + 0.35 * k], life: [0.5, 0.9 + 0.5 * charge], alpha: 0.4 });
      dust(P.clone().addScaledVector(N, 0.1).addScaledVector(UP, -0.12), 2, V().copy(N).addScaledVector(UP, -0.6).normalize(), { speed: [0.6, 1.4], size0: [0.05, 0.08], size1: [0.2, 0.32], alpha: 0.26 });
      marks.add({ kind: id === 'thrust' ? MARK.PIERCE : MARK.CRATER, at: P, normal: N, along: C, half: 0.17 + 0.13 * charge + (lance ? 0.05 : 0), wide: 0.17 + 0.13 * charge + (lance ? 0.05 : 0), tint: lance ? mixc(tint, WHITE, 0.05) : hot, heat: lance ? 0.62 : 1, t, seed: rng.next(), actor: e.target, part: e.part }); st.mark = true;
      const i = (1.0 + 2.7 * k * k) * (0.3 + 0.7 * near) * flash();
      // one picture of full light; after that the wound is what one sees
      lights.flash(clearOf(V().copy(P).addScaledVector(N, lance ? 1.15 : 0.7).addScaledVector(UP, lance ? 0.6 : 0.35).addScaledVector(camR, -0.3)), mixc(tint, WHITE, 0.1), i, 6 + 5 * k, lance ? 0.008 : 0.016, lance ? 0.026 : 0.04); st.light = i;
      if (charge > 0.5) VF.motes(out, Math.round(14 * charge), { color: mul(tint, 4), dir: D, cone: 0.9, speed: [1, 5], size: [0.008, 0.02], life: [0.5, 1.2], gravity: -0.1, drag: 2.4, cell: CELL.diamond, curve: CURVES.mote, twinkle: true, flow: 0.4 });
    }
    if (e.weak) {
      // the molten seam opened: unmistakably hotter, on top of whatever struck it
      star(front, null, 0.34 + 0.3 * s, [5.5, 2.3, 0.5], 1, 0.08, 0.8);
      spark(front, N, Math.round(12 + 14 * s), { cone: 0.95, speed: [2.5, 9], life: [0.3, 0.85], width: 0.007, color: mul(EMBER, 13), end: mul(EMBER, 3), pre: 0.02, drag: 1.2 });
    }
  }

  // ------------------------------------------------------------------ stone on stone: his blade, his hand and his feet on the paving, a thrown block that bursts
  /** { position, normal, level 0..1, hot 0..1 (molten grit), chips (0: dust only) }. The dust is low, dark and gone within a second: it must never hang between the two. */
  function rubble(e) {
    readCam();
    const k = clamp(e.level ?? 0.5, 0, 1), N = (e.normal || UP).clone().normalize(), at = e.position.clone().addScaledVector(N, 0.03), hot = e.hot ?? 0, chips = e.chips ?? 1;
    if (chips) {
      lights.quiet(() => stones.spawn(at, N, Math.round((5 + 9 * k) * chips), { size: [0.01, 0.03 + 0.05 * k], speed: [1.4, 3 + 3 * k], cone: 1.05, floor: floorY, spread: 0.08 + 0.1 * k, hot: 0.12 + 0.3 * hot, life: 1.4 }));
      sparks.spawn(at, N, Math.round(4 + 14 * k * (0.4 + hot)), { cone: 1.2, speed: [1.5, 4 + 4 * k], life: [0.2, 0.55], width: 0.004, color: mul(EMBER, 8), end: mul(EMBER, 1.8), floor: floorY, pre: 0.012, drag: 1.6 });
    }
    // it is pushed out along the floor, not up
    const n = Math.round(2 + 4 * k), turn = rng.float(0, 6.283);
    for (let i = 0; i < n; i++) {
      const g = turn + i / n * 6.283, out = V(Math.cos(g), 0, Math.sin(g)); out.addScaledVector(N, -out.dot(N)).normalize().addScaledVector(N, 0.28);
      dust(at.clone().addScaledVector(out, 0.1), 1, out.normalize(), { albedo: [0.3, 0.28, 0.26], speed: [0.8, 1.6 + 1.6 * k], cone: 0.35, size0: [0.05, 0.09], size1: [0.24, 0.32 + 0.26 * k], life: [0.4, 0.65 + 0.35 * k], alpha: 0.3 });
    }
  }

  // ------------------------------------------------------------------ blade, sword-light or lance on wall and floor
  function wall(e) {
    if (!e.normal) return;
    readCam();
    const id = e.id, P = e.position, N = e.normal.clone().normalize(), tint = tintOf(id), hot = mixc(tint, WHITE, 0.2);
    const D = V().subVectors(P, eye).normalize(), b = e.ranged && bolts.find((x) => x.src.serial === e.serial);
    const C = b ? b.cut.clone() : cutDir(id), t = ctx.time.t, lance = id === 'lance_fire', c = lance ? clamp(e.charge ?? act.charge, 0, 1) : 0, thrust = id === 'thrust';
    C.addScaledVector(N, -C.dot(N)); if (C.lengthSq() < 0.02) C.set(N.y, N.z, N.x); C.normalize();
    const k = lance ? 0.8 + 0.8 * c : thrust ? 0.7 : 0.42, plane = { n: N, d: -N.dot(P) };
    const at = P.clone().addScaledVector(N, 0.03);
    const refl = V().copy(D).addScaledVector(N, -2 * D.dot(N)).normalize();
    star(at.clone().addScaledVector(N, 0.05), C, 0.3 + 0.45 * k, mul(hot, 2.8), 1, 0.06 + 0.03 * k, lance || thrust ? 1 : 0.1);
    sparks.spawn(at, V().copy(C).multiplyScalar(lance || thrust ? 0 : 0.8).addScaledVector(refl, 0.7).addScaledVector(N, 0.35).normalize(), Math.round(10 + 22 * k), { cone: lance ? 1.1 : 0.7, speed: [3, 9 + 6 * k], life: [0.15, 0.5], width: 0.0055, color: mul(hot, 6), end: [2.2, 1.1, 0.4], floor: floorY, wall: N.y > 0.7 ? null : plane, pre: 0.015 });
    lights.quiet(() => stones.spawn(at, V().copy(N).addScaledVector(C, thrust || lance ? 0 : 0.7).normalize(), Math.round(4 + 15 * k * (lance ? 1.2 : 0.5)), { size: [0.006, 0.02 + 0.055 * k * (lance ? 1.2 : 0.7)], speed: [1.5, 3.5 + 4 * k], cone: 0.8, floor: floorY, spread: 0.05, hot: lance ? 0.3 : 0 }));
    dust(at.clone().addScaledVector(N, 0.05), Math.round(2 + 5 * k), N, { speed: [0.6, 2 + 2 * k], cone: 0.8, size0: [0.05, 0.1], size1: [0.25, 0.35 + 0.6 * k], life: [0.5, 0.9 + 0.8 * c], alpha: 0.42 });
    const m = lance ? { kind: MARK.CRATER, half: 0.24 + 0.2 * c, wide: 0.24 + 0.2 * c } : thrust ? { kind: MARK.PIERCE, half: 0.15, wide: 0.15 } : { kind: MARK.SCRATCH, half: 0.34, wide: 0.05 };
    marks.add({ ...m, at: P, normal: N, along: C, tint: hot, t, seed: rng.next(), cover: 0.85, depth: 0.12 });
    const i = (0.8 + 6 * k * k) * flash();
    lights.flash(at.clone().addScaledVector(N, 0.4), mixc(tint, WHITE, 0.15), i, 5 + 6 * k, 0.016, 0.05 + 0.04 * k);
    last.wall = { tick: ctx.time.tick, id, light: i };
  }

  // ------------------------------------------------------------------ parry
  const viewPoint = (v, out) => out.copy(v).applyMatrix4(vmCam.matrixWorld);
  const crossV = V(), crossW = V(), q0 = V(), q1 = V(), q2 = V(), q3 = V();
  /**
   * Share of our blade (0 hilt .. 1 point) where the two drawn blades cross on the picture; where they do not cross,
   * where they come nearest to each other. f: what combat measured, used when his blade is not there to be seen.
   */
  function crossing(f) {
    const a = arms.anchors, F = duel.foe && duel.foe.enemy && duel.foe.anchors; if (!F) return f;
    const eyeOf = (p, o) => o.copy(p).applyMatrix4(cam.matrixWorldInverse), ahead = (p, q) => { if (p.z > -0.06) p.lerp(q, clamp((p.z + 0.06) / Math.max(1e-6, p.z - q.z), 0, 1)); };
    eyeOf(a.base, q0); eyeOf(a.tip, q1); eyeOf(F.blade, q2); eyeOf(F.tip, q3);
    if (q2.z > -0.06 && q3.z > -0.06) return f;
    ahead(q2, q3); ahead(q3, q2); ahead(q0, q1);
    const z0 = -q0.z, z1 = -q1.z, real = (x) => x * z0 / (z1 + x * (z0 - z1));      // a share of the drawn line is not the same share of the blade: the far end is drawn shorter
    for (const p of [q0, q1, q2, q3]) p.set(p.x / -p.z, p.y / -p.z, 0);
    const ux = q1.x - q0.x, uy = q1.y - q0.y, vx = q3.x - q2.x, vy = q3.y - q2.y, wx = q2.x - q0.x, wy = q2.y - q0.y, den = ux * vy - uy * vx, uu = ux * ux + uy * uy, vv = vx * vx + vy * vy;
    if (uu < 1e-8 || vv < 1e-8) return f;
    const s = Math.abs(den) > 1e-7 ? (wx * vy - wy * vx) / den : -1, r = Math.abs(den) > 1e-7 ? (wx * uy - wy * ux) / den : -1;
    if (s >= 0.06 && s <= 0.97 && r >= 0 && r <= 1) return real(s);
    let best = 1e9, at = f;                                                  // no crossing: the nearest pair of points has an end in it
    const to = (x) => { const k = clamp(x, 0.06, 0.97), px = q0.x + ux * k - q2.x, py = q0.y + uy * k - q2.y, m = clamp((px * vx + py * vy) / vv, 0, 1), d = Math.hypot(px - vx * m, py - vy * m); if (d < best) { best = d; at = k; } };
    to((wx * ux + wy * uy) / uu); to(((q3.x - q0.x) * ux + (q3.y - q0.y) * uy) / uu); to(0.06); to(0.97); to(s);
    return best < 1e9 ? real(at) : f;
  }
  function parry(e) {
    readCam();
    const perfect = !!e.perfect, tint = DRAWN.parry, hot = mixc(tint, WHITE, 0.12), k = (perfect ? 1 : 0.5) * (e.chain ? 0.6 : 1), melee = e.source === 'melee';
    const a = arms.anchors, own = V().subVectors(a.tip, a.base), along = own.clone().normalize(), fwd = V().copy(camB).negate(), F = duel.foe.anchors;
    const f0 = e.position ? clamp(V().subVectors(e.position, a.base).dot(own) / own.lengthSq(), 0.06, 0.97) : 0.45;
    // his blade has to be there: a blow called by hand (clips, playtests) has none near ours
    const near = V().subVectors(F.tip, F.blade), gap = V().copy(a.base).addScaledVector(own, f0); gap.sub(q0.copy(F.blade).addScaledVector(near, clamp(q1.subVectors(gap, F.blade).dot(near) / Math.max(1e-6, near.lengthSq()), 0, 1)));
    const cross = melee && (gap.length() < 0.95 || (!!duel.foe.attack && gap.length() < 2.2));      // in the middle of his own blow it is there, wherever the judged point lies
    // the light sits where the two blades touch and goes with them while they do: through the hit-stop and the first pictures. Then it stays where it was in the air
    const t0 = ctx.time.tick, pin = { s: cross ? crossing(f0) : f0, w: V(), set: false, at: -1 }, flying = [];
    const atV = () => {
      const n = ctx.time.tick - t0, held = n <= 7 || clock.stopping;
      if (held && cross && pin.at !== n) {
        // the pose of the first picture is newer than the tick that judged: take the meeting point from the picture, and the sparks with it. Then the steel keeps its bite and only gives where the stone slides on
        pin.at = n; const was = pin.s, now = crossing(was); pin.s = pin.set ? was + clamp((now - was) * 0.35, -0.03, 0.03) : now;
        if (!pin.set) { q0.copy(arms.anchors.base).lerp(arms.anchors.tip, pin.s).sub(at); for (const x of flying) { x.p.add(q0); x.q.add(q0); } }
        pin.set = true;
      }
      if (held || n <= 13) viewPoint(crossV.copy(arms.anchorsView.base).lerp(arms.anchorsView.tip, pin.s), pin.w);
      return crossW.copy(pin.w);
    };
    last.meet = { pin, tick: t0 };
    trail.cut(sheetT, 0.012);                                                 // the stroke has arrived: nothing of the raise hangs over the meeting
    const at = V().copy(a.base).addScaledVector(own, pin.s);
    star(atV, along.clone(), perfect ? 0.17 : 0.10, mul(hot, perfect ? 4 : 2.6), 1, perfect ? 0.1 : 0.065, 1, null, 'vm');
    glow(atV, perfect ? 0.085 : 0.05, mul(tint, 1.1), 1, 0.055, 'vm');
    // stone rubs along steel: the sparks fly the way his blade is going, in a fan of sixty degrees on the picture, in front of both blades
    const rub = melee ? foeFx.travel(V()) : e.direction ? e.direction.clone() : along.clone();
    rub.addScaledVector(fwd, -rub.dot(fwd)); if (rub.lengthSq() < 0.02) rub.copy(along).addScaledVector(fwd, -along.dot(fwd)); rub.normalize();
    const fan = V().crossVectors(rub, fwd).normalize(), spray = V().copy(rub).addScaledVector(fwd, -0.12).normalize();
    sparks.spawn(at, spray, Math.round(8 + 26 * k), { cone: 0.52, flat: 0.55, plane: fan, speed: [3 + 2 * k, 9 + 8 * k], group: flying, life: [0.16, 0.34 + 0.24 * k], width: 0.0034 + 0.0016 * k, thick: 0.0022 + 0.0014 * k, front: 0.42, tone: 0.55, color: mul([1, 0.70, 0.26], 5.5), end: mul([1, 0.55, 0.14], 2.6), floor: floorY, pre: 0.02 + 0.022 * k, drag: 3 });
    // and a few come back off the steel, the other way
    sparks.spawn(at, V().copy(rub).multiplyScalar(-0.55).addScaledVector(UP, 0.6).addScaledVector(fwd, 0.2).normalize(), Math.round(4 + 12 * k), { group: flying, cone: 1.0, speed: [1.5, 7], life: [0.3, 0.8], width: 0.0034, thick: 0.0026, front: 0.5, tone: 0.6, color: mul([1, 0.66, 0.22], 6), end: [2.4, 0.9, 0.2], floor: floorY, pre: 0.02 + 0.015 * k, drag: 1.5 });
    if (perfect && !e.chain) {
      const seed = rng.next() * 9;
      pop(0.15, (u) => { const r = 0.045 + 0.12 * (1 - (1 - u) * (1 - u) * (1 - u)); vm.bill(atV(), r, r, 0, KIND.RING, mul(hot, 2.6), (1 - u) * flash(), u, seed); }, { vm: true });
      pop(0.16, () => {}, { screen: (u) => { R.exposureBias += 0.42 * (1 - u) * (1 - u) * flash(); } });
    }
    // the light stands on our side of the blades, over the hands: his shoulder is an arm's length from the steel, a lamp between them would burn it to paper
    const stone = e.source === 'shard', from = at.clone().addScaledVector(camB, 0.28).addScaledVector(UP, stone ? 0.5 : 0.42), full = 3.6, i = (perfect ? full : 1.5) * (stone ? 0.35 : spare(from, full, 2.7)) * flash();
    lights.flash(from, mixc(tint, WHITE, 0.1), i, perfect ? 11 : 7, perfect ? 0.03 : 0.016, perfect ? 0.05 : 0.04);
    last.parry = { tick: ctx.time.tick, perfect, light: i };
  }

  const distort = (p, radius, strength) => { if (R.distortions && strength > 0.01) R.distortions.push({ position: p.clone ? p.clone() : p, radius, strength: strength * (0.4 + 0.6 * flash()) }); };

  // ------------------------------------------------------------------ sword-light in flight
  const mover = { lance: null };
  const SHOWN = { crescent: 1, bolt: 1, shard: 1 };           // the lance is drawn whole from its own event
  function trackBolts() {
    for (const l of duel.combat.shots) {
      if (!SHOWN[l.kind] || bolts.some((b) => b.src === l)) continue;
      readCam();
      const dir = l.direction.clone().normalize(), cut = l.right.clone().addScaledVector(dir, -l.right.dot(dir)).normalize();
      // the arc bows away from the hand that threw it (lower right)
      const bow = V().crossVectors(dir, cut); if (bow.dot(camU) - 0.35 * bow.dot(camR) < 0) bow.negate();
      bolts.push({ src: l, id: l.id, dir, cut, bow, pos: l.visual.clone(), path: [l.visual.clone()], dead: false, deadT: 0, age: 0, tail: arms.anchors.tip.clone(), seed: rng.next() * 50, roll: rng.float(0, 6.28) });
      if (l.kind === 'bolt') star(() => viewPoint(arms.anchorsView.tip, crossW), 0.7, 0.15, mul(mixc(DRAWN.steel, WHITE, 0.3), 3.4), 1, 0.075, 0.7, null, 'vm');      // it leaves the point with a flash of its own; a slash has none
    }
    for (const b of bolts) {
      if (b.dead) continue;
      b.pos.copy(b.src.visual); b.dir.copy(b.src.direction);
      if (b.src.kind === 'shard') { if (b.path[b.path.length - 1].distanceTo(b.pos) > 0.3) b.path.push(b.pos.clone()); if (b.path.length > 40) b.path.shift(); }      // by distance, not by time: the thread reaches back to the blade that sent it, in slow motion too
      if (!b.src.alive) { b.dead = true; b.deadT = 0; }
    }
  }
  const tmp = { a: V(), b: V(), c: V(), d: V(), e: V(), f: V(), o: V() };
  const N_ARC = 14, HALF = 1.02, CHORD = 2 * 1.12 * Math.sin(HALF);
  function drawCrescent(b, at, scale, k) {
    // an arc in the plane across the flight, horns swept back: from the player's eye a bow of light, from the side a blade
    const { a, b: q, c, d } = tmp, R0 = 1.12 * scale, half = HALF, W = 0.2 * scale, col = mul(DRAWN.steel, 4.6), wake = mul(DRAWN.steel, 1.0);
    const put = (th, r, back, out) => out.copy(at).addScaledVector(b.cut, Math.sin(th) * r).addScaledVector(b.bow, Math.cos(th) * r - R0 * 0.72).addScaledVector(b.dir, -back);
    for (let i = 0; i < N_ARC; i++) {
      const u0 = i / N_ARC, u1 = (i + 1) / N_ARC, t0 = (u0 * 2 - 1) * half, t1 = (u1 * 2 - 1) * half;
      const w0 = W * Math.pow(Math.max(0, Math.cos(t0 * 1.5)), 0.8), w1 = W * Math.pow(Math.max(0, Math.cos(t1 * 1.5)), 0.8);
      const s0 = (1 - Math.cos(t0)) * 1.5 * scale, s1 = (1 - Math.cos(t1)) * 1.5 * scale;
      put(t0, R0 - w0, s0 + 0.05 * scale, a); put(t0, R0, s0, q); put(t1, R0, s1, c); put(t1, R0 - w1, s1 + 0.05 * scale, d);
      world.quad(a, q, c, d, KIND.CRESCENT, col, k, k, k, k, u0, 0, u0, 1, u1, 1, u1, 0, 0, b.seed, 0.03);
      const L = Math.min(2.4, b.src.travelled * 0.8) * scale;
      put(t0, R0 * 0.99, s0, a); put(t1, R0 * 0.99, s1, q); put(t1, R0 * 1.02, s1 + L, c); put(t0, R0 * 1.02, s0 + L, d);
      world.quad(a, q, c, d, KIND.WAKE, wake, k, k, k * 0.6, k * 0.6, 0, u0, 0, u1, 1, u1, 1, u0, 0, b.seed + 9, 0.03);
    }
  }
  const SPEAR = 14, shaft = Array.from({ length: SPEAR + 1 }, () => V());
  /**
   * A thrust thrown: a spear. For the first pictures it reaches from the point of the sword to its head, then it lets
   * go and flies; its way glows on for a tenth of a second. Points are spaced and widths are set by the picture (angles
   * from the eye), so it is a long line for the one who threw it and a straight line, not a bow, for the one it is thrown at.
   */
  function drawBolt(b, at, k) {
    const { a, d, e } = tmp, hot = mixc(DRAWN.steel, WHITE, 0.35), go = smooth(0.055, 0.17, b.age);
    if (b.age < 0.055 && !b.dead) b.tail.copy(arms.anchors.base);       // from the guard: the steel is the root of the spear, and when it is drawn back the line stays where it was
    a.copy(at).addScaledVector(b.dir, b.dead ? 0 : 0.55);
    e.subVectors(a, b.tail); const L = e.length(); if (L < 0.05) return; e.multiplyScalar(1 / L);
    const d0 = Math.max(0.35, b.tail.distanceTo(eye)), top = 1 - d0 / (d0 + L);
    for (let j = 0; j <= SPEAR; j++) { const f = (j / SPEAR) * top; shaft[j].copy(b.tail).addScaledVector(e, Math.min(L, d0 / (1 - f) - d0)); }
    const x = (j) => j / SPEAR, form = (v) => (v < 0.82 ? 0.12 + 0.88 * Math.pow(v / 0.82, 1.1) : 1 - 0.75 * Math.pow((v - 0.82) / 0.18, 1.6)), wide = (j) => shaft[j].distanceTo(eye) * form(x(j));
    if (!b.dead) {
      world.ribbon(shaft, SPEAR + 1, { kind: KIND.BEAM, p: 0.26, soft: 0.02, color: mul(hot, 8), width: (j) => 0.0125 * wide(j), strength: (j) => k * smooth(go - 0.02, go + 0.3, x(j) + 0.02) });
      // its head: a long narrow leaf
      const l = at.distanceTo(eye), h = 0.012 + 0.0062 * l; d.copy(a).addScaledVector(b.dir, -1.5);
      world.seg(d, a, h * 0.15, h, KIND.SPARK, mul(hot, 9), 0.2 * k, k, 0, 1); world.seg(a, d.copy(a).addScaledVector(b.dir, 0.4), h, h * 0.05, KIND.BEAM, mul(hot, 8), k, k * 0.2, 0, 1, 0.4);
      world.bill(at, h * 4.5, h * 4.5, b.roll, KIND.STAR, mul(hot, 4), 0.6 * k, 0.6, b.seed, 0.05);
    }
    const after = k * 0.95 * (b.dead ? 1 : smooth(0.03, 0.08, b.age));
    world.ribbon(shaft, SPEAR + 1, { kind: KIND.LINGER, along: 0.25, p: b.dead ? 0.15 + 0.5 * (b.deadT / FADE) : 0.12, seed: b.seed, soft: 0.05, color: mul(DRAWN.steel, 3), width: (j) => 0.010 * wide(j), strength: (j) => after * smooth(0, 0.3, x(j)) });
    // the first two pictures it is still coming off the steel: the whole blade lights up toward the point
    const lit = k * (1 - smooth(0.045, 0.1, b.age));
    if (lit > 0.01) { viewPoint(arms.anchorsView.base, d); viewPoint(arms.anchorsView.tip, crossV); vm.seg(d, crossV, 0.021, 0.013, KIND.BEAM, mul(hot, 7), 0.7 * lit, lit, 0, 1, 0.24); }
    // the air it pulls along closes in on it from around the hand: seen from behind, long lines that run to the one it is meant for
    if (!b.lines) b.lines = [0.55, 2.4, 3.45, 5.0, 5.75].map((g) => { const r = 0.46 + 0.1 * rng.next(); return { a: V().copy(eye).addScaledVector(b.dir, 0.95).addScaledVector(camR, Math.cos(g) * r).addScaledVector(camU, Math.sin(g) * r * 0.7), k: (0.75 + 0.35 * rng.next()) * (g > 5 ? 1.5 : 1), g }; });
    const f = 1.3 * k * (1 - smooth(0.05, 0.15, b.age)) * smooth(0, 0.012, b.age);
    if (f > 0.01) for (const w of b.lines) {
      const s = smooth(0.0, 0.16, b.age) * 0.8, q = tmp.b.copy(w.a).lerp(at, s), m = tmp.c.copy(w.a).lerp(at, s + (1 - s) * 0.5), l = Math.max(0.5, m.distanceTo(eye));
      world.seg(q, m, 0.0004, 0.005 * l, KIND.BEAM, mul(DRAWN.steel, 3.8), 0, f * w.k, 0, 0.5, 0.35); world.seg(m, at, 0.005 * l, 0.001 * at.distanceTo(eye), KIND.BEAM, mul(DRAWN.steel, 3.8), f * w.k, f * w.k * 0.35, 0.5, 1, 0.35);
    }
  }
  const FADE = 0.1;
  /** A stone sent home: gold thread along the way it came, the stone itself is the foe's (or a point of light). */
  function drawReturned(b, at, k) {
    const n = b.path.length + 1, l = at.distanceTo(eye), P = b.line || (b.line = []);
    P.length = 0; for (const p of b.path) P.push(p); P.push(at);
    const x = (i) => (i + 1) / n, wide = (i) => P[i].distanceTo(eye) * (0.12 + 0.88 * Math.pow(x(i), 0.8)), near = (i) => smooth(0.25, 0.8, P[i].distanceTo(eye));
    if (n > 2) {
      world.ribbon(P, n, { kind: KIND.BEAM, width: (i) => 0.0135 * wide(i), color: mul(DRAWN.parry, 7), strength: (i) => k * (0.10 + 0.90 * Math.pow(x(i), 1.3)) * near(i), p: 0.26, soft: 0.02 });
      world.ribbon(P, n, { kind: KIND.LINGER, along: 0.4, width: (i) => 0.021 * wide(i), color: mul(DRAWN.gold, 3.4), strength: (i) => 0.7 * k * (0.25 + 0.75 * smooth(0, 0.5, x(i))) * near(i), p: 0.25, seed: b.seed, soft: 0.05 });
    }
    // the stone itself burns gold-white
    const h = clamp(0.03 + 0.026 * l, 0.05, 0.4);
    world.bill(at, h * 1.1, h * 1.1, null, KIND.GLOW, mul(mixc(DRAWN.parry, WHITE, 0.2), 3), 0.9 * k, 0, 0, 0.1);
    world.bill(at, h * 1.6, h * 1.6, b.roll + b.src.age * 9, KIND.STAR, mul(mixc(DRAWN.parry, WHITE, 0.15), 3.4), 0.9 * k, 1, b.seed, 0.05);
  }
  function drawBolts(alpha) {
    let lead = null;
    for (let i = bolts.length - 1; i >= 0; i--) {
      const b = bolts[i], l = b.src, fade = b.dead ? 1 - b.deadT / (l.kind === 'crescent' ? 0.05 : FADE) : 1;
      if (fade <= 0) { bolts.splice(i, 1); continue; }
      const at = tmp.o.copy(b.pos).addScaledVector(b.dir, b.dead ? 0 : -l.speed * ctx.time.dt * (1 - alpha));
      const end = l.kind === 'shard' ? 1 : 1 - smooth(l.range * 0.6, l.range, l.travelled), k = fade * end * flash(), open = clamp(0.45 + l.travelled / 5, 0, 1);
      if (l.kind === 'shard') drawReturned(b, at, k);
      else if (l.kind === 'bolt') drawBolt(b, at, k);
      else drawCrescent(b, at, (l.width * 1.2 / CHORD) * open, k);
      // the light of a stone sent home hangs over the thread behind it: any nearer and the stone burns out to a white lump
      if (!lead) lead = l.kind === 'shard' ? { p: at.clone().addScaledVector(b.dir, -0.8).addScaledVector(UP, 0.7), i: 1.1 * k, c: DRAWN.parry, d: 9 }
        : { p: at.clone().addScaledVector(b.dir, -0.3), i: (l.kind === 'bolt' ? 6 : 8) * k, c: DRAWN.steel, d: 9 };
      if (lead && lead.of === undefined) { lead.of = l.kind; if (l.kind !== 'shard') lead.i *= spare(lead.p, lead.i, 7); }
    }
    return lead;
  }

  /** The last flick of a flourish: what is still on the steel falls in a fan to the floor ahead, rolls, cools and leaves a warm spot where it first touched. */
  function shed() {
    readCam();
    const a = arms.anchors, f = V(-camB.x, 0, -camB.z).normalize(), r = V(camR.x, 0, camR.z).normalize();
    // stone that melted on the steel: gold and ember, thrown inward across the floor ahead, never out of the picture at the hand's side
    for (let i = 0; i < 26; i++) {
      const u = 0.45 + 0.55 * rng.next(), g = (i / 25 - 0.86) * 1.35 + rng.float(-0.07, 0.07), d = V().copy(f).multiplyScalar(Math.cos(g)).addScaledVector(r, Math.sin(g)).addScaledVector(UP, rng.float(-0.05, 0.35)).normalize(), sp = rng.float(2.8, 5.2), warm = i % 3 ? DRAWN.gold : mixc(DRAWN.gold, WHITE, 0.4);
      sparks.spawn(V().copy(a.base).lerp(a.tip, u), d, 1, { cone: 0.02, speed: [sp, sp * 1.06], life: [0.75, 1.25], width: rng.float(0.008, 0.014), thick: 0.0034, tone: 0.6, color: mul(warm, 9), end: mul(EMBER, 6), floor: floorY, pre: 0.012, drag: 0.6, gravity: 8, stain: true });
    }
    for (let i = 0; i < 4; i++) dust(V().copy(a.base).lerp(a.tip, 0.5 + 0.15 * i), 1, V().copy(f).addScaledVector(r, rng.float(-0.9, 0)).addScaledVector(UP, -0.7).normalize(), { albedo: [0.44, 0.42, 0.39], cone: 0.4, speed: [1.2, 2.6], size0: [0.02, 0.035], size1: [0.08, 0.15], life: [0.35, 0.6], alpha: 0.26, gravity: 3, drag: 3 });
  }

  // ------------------------------------------------------------------ the parts that live in their own files
  const K = {
    ctx, duel, rng, R, cam, vmCam, eye, camR, camU, camB, lights, sparks, last, mover, pop, star, glow, dust, flash, readCam, viewPoint, towardEye, centerOn, distort, toStone, spare,
    get world() { return world; }, get vm() { return vm; }, get marks() { return marks; }, get VF() { return VF; }, get floorY() { return floorY; },
    /** Stones that fall on this floor, lit by the hall. */
    stone: (at, dir, n, o) => lights.quiet(() => stones.spawn(at, dir, n, { floor: floorY, ...o })),
  };
  const lance = createLance(K), dash = createDash(K), foeFx = createFoeFx(K), spears = lance.spears;

  // ------------------------------------------------------------------ events
  const on = (t, fn) => ctx.events.on(t, (p) => { if (duel.active && core) fn(p || {}); });
  on(DEV.HIT, hit); on(DEV.WALL, wall); on(DEV.PARRY, parry); on(DEV.DASH, dash.start); on(DEV.LANCE, lance.event); on(DEV.FOE, foeFx.event);
  on(DEV.FLOURISH_BEAT, (e) => { if (e.phase === 'shed') shed(); });

  const api = {
    clear, KIND, MARK, cutDir, trail, lights, sparks, last, rubble,
    /** dust(at, count, direction, { speed, size0, size1, life, alpha, albedo, cone, gravity, drag }): lit by the hall, never by a flash beside it. */
    dust: (...x) => { readCam(); dust(...x); },
    get batches() { return { world, vm }; }, get marks() { return marks; }, get stones() { return stones; }, pops, bolts, spears, foe: foeFx, dash,
    boot() {
      core = ctx.vfx._debug.core; VF = ctx.vfx._debug.fx;
      const toWorld = (r, s, c) => core.setOut(r, c);
      world = new Batch('duel:light', 1400, sheetMaterial(core, 'duel:sheet', true), toWorld);
      vm = new Batch('duel:light:vm', 460, sheetMaterial(core, 'duel:sheet:vm', false));
      marks = createMarks(core);
      stones = createStones(ctx, core, ctx.rng('duel:stones'));
      ctx.render.scene.add(world.mesh, marks.mesh, stones.mesh);
      ctx.render.viewmodel.scene.add(vm.mesh);
    },
    reset() {
      pops.length = bolts.length = 0; mover.lance = null; palm.i = 0; lance.clear(); dash.clear(); foeFx.clear();
      trail.clear(); sparks.clear(); stones.clear(); marks.clear(); lights.clear(); clear();
      for (const k in last) delete last[k];
      const f = ctx.physics.groundAt(ctx.player.position.clone().add(V(0, 1, 0)), 4); floorY = f ? f.point.y : ctx.player.position.y;
    },
    update(dtA, dt) {
      sparks.tick(dtA); stones.tick(dtA); lights.tick(dt);
      for (const b of bolts) { b.age += dt; if (b.dead) b.deadT += dt; }
      trackBolts();
      for (let i = pops.length - 1; i >= 0; i--) {
        const p = pops[i];
        if (p.fresh === undefined) { p.fresh = false; continue; }          // born this tick: shown at age 0
        p.age += p.clock === 'real' ? dt : p.clock === 'act' ? dtA : dtA * 0.75 + dt * 0.25;
        if (p.age >= p.dur) pops.splice(i, 1);
      }
      dash.tick(dt, dtA); foeFx.tick(dtA, dt);
    },
    /** Before tether.frame: the batches are empty and know the camera, others may add strands. */
    post() {
      readCam();
      world.begin(cam, ctx.render.height || 720); vm.begin(vmCam, ctx.render.height || 720);
    },
    frame(frameDt) {
      clear();
      readCam();
      const t = core.U.uTime.value, a = arms.anchors, av = arms.anchorsView, alpha = ctx.time.alpha ?? 1, F = flash();
      // ---- colour of the spell in hand
      const tint = tintOf(act.id);
      tintNow.lerp(_c.setRGB(tint[0], tint[1], tint[2]), act.id === 'idle' ? 1 - Math.exp(-8 * frameDt) : 1 - Math.exp(-60 * frameDt));
      // ---- blade sheet
      // its own clock: it hangs in a hit-stop too, but never so long that an old stroke stands there like glass
      sheetT += Math.max(clamp(t - lastT, 0, 0.1), frameDt * 0.45); lastT = t;
      trail.sample(av.base, av.tip, vmCam.quaternion, sheetT, frameDt, tintNow, sheetOf());
      trail.draw(vm, eye, sheetT, 0.25 + 0.75 * F);
      // ---- everything else
      mover.lance = null;
      for (const p of pops) { const u = clamp(p.age / p.dur, 0, 1); p.draw(u, p.age); if (p.screen) p.screen(u); }
      const lead = drawBolts(alpha);
      lance.frame(ctx.time.tick / 120, frameDt); foeFx.draw();
      sparks.draw(world, eye, F);
      // ---- light on the hall and on the hands
      const sp = trail.state.speed01, lit = runeLit(), charge = act.id === 'lance_aim' ? act.charge : 0;
      const swing = Math.pow(sp, 1.4), dashing = dash.glow;
      _p.copy(a.base).lerp(a.tip, 0.6);
      // a lamp pressed against stone burns a white hole in it: near a wall it steps back and dims
      _q.subVectors(_p, eye); const reach = _q.length(), wall = ctx.physics.raycast(eye, _q.multiplyScalar(1 / reach), 1.9, NOT_ME);
      let near = 1;
      if (wall) { near = clamp((wall.distance - 0.3) / 1.3, wall.actor ? 0.45 : 0.12, 1); _p.copy(eye).addScaledVector(_q, clamp(wall.distance - 0.55, 0.1, reach)); }
      const ci = [tintNow.r, tintNow.g, tintNow.b]; let cd = near * (0.08 + 0.18 * lit + 0.6 * swing * (1 - dashing) + 1.6 * charge * charge + 0.45 * dashing) * F;
      // a rim of light within reach of the steel: what it is about to strike is lit by the blow, not by the way there
      cd *= spare(V().copy(_p), cd, 0.55);
      lights.set('blade', _p, ci, cd, 2.4 + 1.2 * swing * (1 - dashing) + 4.5 * charge);
      arms.glow('blade', tintNow, (0.03 + 0.05 * lit + 0.06 * swing + 0.2 * charge) * F);
      lights.set('palm', a.palmL, palm.c, palm.i * F, 5);
      arms.glow('left', _c.setRGB(palm.c[0], palm.c[1], palm.c[2]), palm.i * 0.16 * F);
      const m = mover.lance || lead;
      if (m) lights.set('mover', m.p, m.c, m.i, m.d); else lights.set('mover', null, null, 0);
      lights.frame();
      // ---- screen: charging closes the edges in (the colour that drains in slow motion: lance.js)
      if (act.id === 'lance_aim') { R.edgeDark = Math.max(R.edgeDark, (0.12 * act.aim01 + 0.4 * charge * charge) * (0.4 + 0.6 * F)); }
      marks.frame(t, F, frameDt); stones.draw(stoneLights());
      world.flush(); vm.flush();
    },
    stop() { api.reset(); if (world) { world.n = vm.n = 0; world.flush(); vm.flush(); marks.frame(0, 0); stones.draw([]); } clear(); },
    // ---------------------------------------------------------------- for other modules
    /** Strand of light through `points` this frame (world). opts: width, color [r,g,b] HDR, strength, p (tension 0..1), seed, u0, kind, soft. */
    ribbon(points, n, opts) { return world ? world.ribbon(points, n, opts) : 0; },
    /** Steady light in the left palm (cd, 0 = off); also lights the hand. */
    palm(color, cd) { if (color) { palm.c[0] = color.r ?? color[0]; palm.c[1] = color.g ?? color[1]; palm.c[2] = color.b ?? color[2]; } palm.i = cd; },
    burst(kind, e) { ({ hit, wall, parry, lance: lance.event, dash: dash.start, shatter: foeFx.shatter })[kind](e); },
    stats() {
      return {
        world: world ? world.n : 0, worldPeak: world ? world.peak : 0, vm: vm ? vm.n : 0, vmPeak: vm ? vm.peak : 0, dropped: world ? world.dropped + vm.dropped : 0,
        sparks: sparks.live, sparksPeak: sparks.peak, stones: stones ? stones.list.length : 0, stonesPeak: stones ? stones.peak : 0, marks: marks ? marks.list.length : 0, lights: lights.held, pops: pops.length,
      };
    },
  };
  const _c = new THREE.Color();
  function sheetOf() {
    const id = act.id, ph = act.phase;
    if (id === 'slash1' || id === 'slash2') return ph === 'active' ? SHEET.cut : ph === 'windup' ? SHEET.raise : SHEET.after;
    if (id === 'thrust') return ph === 'active' || (ph === 'windup' && act.t > MOVES.thrust.windup * 0.6) ? SHEET.thrust : SHEET.none;
    if (id === 'parry') return SHEET.parry;
    if (id === 'dash') return act.variant === 'pass' && dash.state.t < 0.2 ? SHEET.pass : dash.state.t < 0.14 ? SHEET.dash : SHEET.none;
    if (id === 'flourish' || id === 'salute') return SHEET.play;
    if (id === 'idle' || id === 'tether') return SHEET.after;
    return SHEET.none;                                  // hurt, aiming, the blade thrown back by his: the star of the moment is another one
  }
  const runeLit = () => { const r = duel.motion && duel.motion.pose && duel.motion.pose.runes; return r ? clamp(r.lit * (r.power ?? 1), 0, 1.5) : 0; };
  const stoneLights = () => { const out = []; for (const k of ['blow', 'mover', 'blade']) { const s = lights.slots[k]; if (s.i > 0.5) out.push({ p: s.p, c: s.c, i: s.i }); } return out; };
  return api;
}
