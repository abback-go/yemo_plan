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

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const UP = V(0, 1, 0);
const NOT_ME = { team: 'player' };                 // rays that see walls and the foe, not the player
const WHITE = [1, 1, 1];
const EMBER = [1.0, 0.30, 0.05];

/** Way of the edge on screen (view x right, y up) when the measured path is not usable. */
const CUT = { slash1: [-0.86, -0.5], slash2: [0.86, 0.5], thrust: [0.25, 0.97], parry: [-0.6, 0.8] };
/** Depth of the foe's body when the blow does not say where it came out. */
const THICK = 0.72;

/** Spell colours as drawn: a breath deeper than the runes, or bloom bleaches them all to the same white. */
const DRAWN = { steel: [0.60, 0.82, 1.0], lance: [0.30, 0.60, 1.0], parry: [1.0, 0.78, 0.36], dash: [0.62, 0.46, 1.0], gold: [1.0, 0.62, 0.16] };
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
  const spears = [];                         // lingering lance trails
  const palm = { c: [...TINT.tetherL], i: 0 };
  const tintNow = new THREE.Color(...DRAWN.steel);
  const last = {};                           // what the latest event of each kind set off, for the playtests
  let dashT = 9, floorY = 0.6, sheetT = 0, lastT = 0;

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
      alpha: o.alpha ?? 0.32, gravity: o.gravity ?? 0.15, drag: o.drag ?? 3.6, curve: CURVES.dust, soft: { n: UP, d: -floorY }, softDist: 0.2,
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
      stone(P.clone().addScaledVector(N, 0.05), V().copy(C).multiplyScalar(0.8).addScaledVector(N, 0.62).addScaledVector(UP, 0.22).normalize(), Math.round((4 + 11 * s) * (thrown ? 2 : 1)), { size: [0.006, 0.018 + 0.062 * s], speed: [1.6, 4 + 4 * s], cone: 0.55, spread: 0.05 + 0.1 * s, hot: 0.12, life: 1.1 });
      dust(P.clone().addScaledVector(N, 0.08).addScaledVector(C, 0.14), Math.round(1 + 2.4 * s), V().copy(C).multiplyScalar(0.9).addScaledVector(N, 0.5).normalize(), { speed: [0.8, 2.2], size0: [0.04, 0.07], size1: [0.2, 0.26 + 0.2 * s], alpha: 0.16 + 0.2 * s });
      marks.add({ kind: thrown ? MARK.CRATER : MARK.CUT, at: P, normal: N, along: C, half: 0.17 + (thrown ? 0 : 0.3 * s), wide: thrown ? 0.17 : 0.045 + 0.05 * s, tint: hot, t, seed: rng.next(), actor: e.target, part: e.part, cover: 0.9 }); st.mark = true;
      const i = (0.4 + 3.2 * s * s) * (id === 'dash' ? 0.3 : 1) * flash();      // he passes within an arm's length of the lit stone
      lights.flash(V().copy(P).addScaledVector(N, 0.55).addScaledVector(C, 0.42).addScaledVector(UP, 0.1), mixc(tint, WHITE, 0.1), i, 3.5 + 5 * s, 0.01, 0.022 + 0.03 * s); st.light = i;
    } else {
      // ---- driven through: a round wound in front, the burst leaves on the far side
      const k = id === 'thrust' ? 0.55 + 0.25 * s : 0.8 + 0.9 * charge;
      const out = e.exit ? e.exit.clone() : P.clone().addScaledVector(D, THICK), deep = out.distanceTo(P);
      // sizes are set for a foe across the hall; point-blank the same burst would be the whole screen
      const dist = P.distanceTo(eye), near = id === 'lance_fire' ? clamp(dist / 9, 0.35, 1) : 1;
      star(front, C, (0.7 * k + 0.12) * (0.4 + 0.6 * near), mul(hot, 2.4), 1, 0.055 + 0.03 * charge, 1); st.flash++;
      glow(P.clone().addScaledVector(D, deep + 0.35), Math.min(2.3 * k, 1.2 + 0.2 * dist), mul(tint, 2.4), 0.25 + 0.75 * near, 0.12);
      pop(0.075, (u) => { const w = 0.03 * k * (1 - u), a = V().copy(P).addScaledVector(D, -0.5), b = V().copy(out).addScaledVector(D, 1.9 * k); world.seg(a, out, w * 0.4, w, KIND.BEAM, mul(hot, 6), 0, flash(), 0, 0.5, 0.35); world.seg(out, b, w, w * 0.2, KIND.BEAM, mul(hot, 6), flash() * (1 - u), 0, 0.5, 1, 0.35); });
      // thrown back at the entry: a flat crown around the wound
      spark(front, N, Math.round(7 + 8 * k), { cone: 1.3, speed: [2.5, 8 + 4 * k], life: [0.12, 0.34], width: 0.0045, color: mul(hot, 5), end: mul(tint, 2), pre: 0.02 });
      // out of the back, wide enough to clear the silhouette
      spark(out, D, Math.round(34 + 34 * k * (0.5 + charge)), { cone: 1.12, ring: 0.5, speed: [14, 22 + 8 * k], life: [0.2, 0.5 + 0.2 * charge], width: 0.011 + 0.003 * charge, color: mul(hot, 7), end: mul(tint, 2.5), pre: 0.085, drag: 4.2 });
      spark(out, D, Math.round(8 + 12 * k), { cone: 1.25, ring: 0.4, speed: [7, 13], life: [0.35, 0.9], width: 0.0055, color: ember, end: mul(EMBER, 2), pre: 0.085, drag: 2.0 });
      stone(P.clone().addScaledVector(N, 0.06), V().copy(N).multiplyScalar(0.8).addScaledVector(UP, 0.3).normalize(), Math.round(5 + 7 * k), { size: [0.008, 0.045 + 0.03 * k], speed: [1.5, 4.5], cone: 0.95, spread: 0.08, hot: 0.2 + 0.3 * charge });
      stone(out, V().copy(D).addScaledVector(UP, 0.18).normalize(), Math.round(8 + 18 * k * (0.4 + charge)), { size: [0.012, 0.08 + 0.075 * k], speed: [3, 8 + 4 * k], cone: 0.55, spread: 0.12, hot: 0.25 + 0.35 * charge, life: 1.7 });
      dust(out.clone().addScaledVector(D, 0.15), Math.round(3 + 5 * k), D, { speed: [1.5, 4 + 2 * k], cone: 0.7, size0: [0.08, 0.14], size1: [0.4, 0.55 + 0.35 * k], life: [0.5, 0.9 + 0.5 * charge], alpha: 0.4 });
      dust(P.clone().addScaledVector(N, 0.1).addScaledVector(UP, -0.12), 2, V().copy(N).addScaledVector(UP, -0.6).normalize(), { speed: [0.6, 1.4], size0: [0.05, 0.08], size1: [0.2, 0.32], alpha: 0.26 });
      marks.add({ kind: id === 'thrust' ? MARK.PIERCE : MARK.CRATER, at: P, normal: N, along: C, half: 0.17 + 0.17 * charge + (id === 'thrust' ? 0 : 0.06), wide: 0.17 + 0.17 * charge + (id === 'thrust' ? 0 : 0.06), tint: hot, t, seed: rng.next(), actor: e.target, part: e.part }); st.mark = true;
      const i = (1.0 + 2.7 * k * k) * (0.3 + 0.7 * near) * flash();
      lights.flash(V().copy(P).addScaledVector(N, 0.7).addScaledVector(UP, 0.35).addScaledVector(camR, -0.3), mixc(tint, WHITE, 0.1), i, 6 + 5 * k, 0.016, 0.04 + 0.05 * charge); st.light = i;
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
  /** The sight ring while aiming: on the view axis, z ahead of the eye, inner radius r. */
  const ring = () => ({ z: (arms.AIM && arms.AIM.eyeToRing) || 0.44, r: (arms.BLADE && arms.BLADE.scopeRadius) || 0.034 });
  const CROSS = 0.3;
  const viewPoint = (v, out) => out.copy(v).applyMatrix4(vmCam.matrixWorld);
  const crossV = V(), crossW = V();
  /** Where the two blades met, a good half up our own (view space). */
  const crossing = () => { const a = arms.anchorsView; return crossV.copy(a.base).lerp(a.tip, CROSS); };
  function parry(e) {
    readCam();
    const perfect = !!e.perfect, tint = DRAWN.parry, hot = mixc(tint, WHITE, 0.12), k = (perfect ? 1 : 0.5) * (e.chain ? 0.6 : 1);
    const a = arms.anchors, at = V().copy(a.base).lerp(a.tip, CROSS), along = V().subVectors(a.tip, a.base).normalize();
    const pin = crossing().clone(), atV = () => viewPoint(pin, crossW);      // the flash stays where steel met steel
    const fwd = V().copy(camB).negate(), ax = along.clone();
    star(atV, ax, perfect ? 0.19 : 0.11, mul(hot, perfect ? 4 : 2.6), 1, perfect ? 0.1 : 0.06, 1, null, 'vm');
    glow(atV, perfect ? 0.10 : 0.06, mul(tint, 1.2), 1, 0.06, 'vm');
    // the other blade slides off along ours and away: the spray shows where the blow went
    const spray = V().copy(along).addScaledVector(fwd, -along.dot(fwd) + 0.22).normalize();
    sparks.spawn(at, spray, Math.round(16 + 26 * k), { cone: 0.62, flat: 0.35, plane: V().crossVectors(spray, fwd).normalize(), speed: [2, 9 + 7 * k], life: [0.14, 0.36 + 0.22 * k], width: 0.0035 + 0.0015 * k, color: mul(hot, 5.5), end: mul([1, 0.55, 0.14], 2.6), floor: floorY, pre: 0.045, drag: 3.2 });
    sparks.spawn(at, V().copy(fwd).multiplyScalar(0.7).addScaledVector(UP, 0.4).normalize(), Math.round(6 + 14 * k), { cone: 1.2, speed: [1.5, 6], life: [0.3, 0.8], width: 0.003, color: mul(tint, 7), end: [2.4, 0.9, 0.2], floor: floorY, pre: 0.02, drag: 1.3 });
    if (perfect && !e.chain) {
      const seed = rng.next() * 9;
      pop(0.15, (u) => { const r = 0.045 + 0.12 * (1 - (1 - u) * (1 - u) * (1 - u)); vm.bill(atV(), r, r, 0, KIND.RING, mul(hot, 2.6), (1 - u) * flash(), u, seed); }, { vm: true });
      pop(0.16, () => {}, { screen: (u) => { R.exposureBias += 0.42 * (1 - u) * (1 - u) * flash(); } });
    }
    const i = (perfect ? 3.6 : 1.5) * flash();
    // a stone he threw is itself where the light would stand: it would burn out to a white lump. So the light comes from our side then, and weaker
    const stone = e.source === 'shard', from = stone ? at.clone().addScaledVector(fwd, -0.12).addScaledVector(UP, 0.5) : at.clone().addScaledVector(fwd, 0.55).addScaledVector(UP, 0.12);
    lights.flash(from, mixc(tint, WHITE, 0.1), i * (stone ? 0.2 : 1), perfect ? 11 : 7, perfect ? 0.03 : 0.016, perfect ? 0.05 : 0.04);
    last.parry = { tick: ctx.time.tick, perfect, light: i };
  }

  // ------------------------------------------------------------------ the statue breaks apart
  /** What burned inside the stone gets out: splinters of light through the opening shell, embers after the last blow. No round ball of glow. */
  function shatter(e) {
    readCam();
    const P = e.position, D = V().copy(e.direction).setY(0).normalize(), s = clamp(e.strength ?? 0.6, 0.2, 1), hot = mixc(EMBER, WHITE, 0.35), rays = [];
    for (let i = 0; i < 11; i++) {
      const a = (i + rng.float(-0.3, 0.3)) * 0.571, up = rng.float(-0.15, 1.1), r = V(Math.cos(a), up, Math.sin(a)).normalize().addScaledVector(D, 0.35).normalize();
      rays.push({ d: r, len: rng.float(0.7, 1.7) * (0.8 + 0.5 * s), w: rng.float(0.012, 0.034), t: rng.float(0, 0.05), life: rng.float(0.12, 0.26) });
    }
    const a = V(), b = V(), col = mul(hot, 6);
    pop(0.32, (u, age) => {
      for (const l of rays) {
        const x = (age - l.t) / l.life; if (x <= 0 || x >= 1) continue;
        const out = 1 - (1 - x) * (1 - x) * (1 - x), k = (1 - x) * (1 - x) * flash();
        a.copy(P).addScaledVector(l.d, 0.22 + l.len * 0.75 * out * x); b.copy(P).addScaledVector(l.d, 0.22 + l.len * out);
        world.seg(a, b, l.w * (1 - 0.5 * x), l.w * 0.15, KIND.BEAM, col, k, k * 0.4, 0.5, 1, 0.2);
      }
    }, { clock: 'mix' });
    star(V().copy(P).addScaledVector(UP, 0.1), D, 0.5 + 0.2 * s, mul(hot, 2.2), 0.9, 0.08, 1);
    const fly = V().copy(D).multiplyScalar(0.8).addScaledVector(UP, 0.6).normalize();
    sparks.spawn(P, fly, Math.round(50 + 40 * s), { cone: 1.25, ring: 0.25, speed: [2.5, 9 + 5 * s], life: [0.4, 1.3], width: 0.007, color: mul(EMBER, 12), end: mul(EMBER, 2), floor: floorY, pre: 0.04, drag: 1.3 });
    lights.quiet(() => stones.spawn(P, fly, Math.round(16 + 12 * s), { size: [0.01, 0.06], speed: [2, 6 + 3 * s], cone: 1.2, floor: floorY, spread: 0.35, hot: 0.5, life: 1.6 }));
    lights.flash(V().copy(P).addScaledVector(camB, 0.5).addScaledVector(UP, 0.5), [1, 0.46, 0.16], 5.5 * flash(), 9, 0.03, 0.14);
    last.shatter = { tick: ctx.time.tick };
  }

  // ------------------------------------------------------------------ dash
  function dash(e) {
    readCam();
    const D = e.direction.clone().setY(0).normalize(), S = V().crossVectors(D, UP).normalize(), F = e.from.clone();
    dashT = 0;
    const L = e.from.distanceTo(e.to), lines = [];
    for (let i = 0; i < 64; i++) {
      // a tunnel of standing lines around the path; the player's own speed makes them rush
      const a = rng.float(0, Math.PI * 2), r = rng.float(0.75, 2.7), h = 1.45 + Math.sin(a) * r * 0.8;
      if (h < 0.05 || h > 3.6) continue;
      const s = rng.float(-0.5, L + 5), len = rng.float(0.9, 2.6);
      lines.push({ a: F.clone().addScaledVector(D, s).addScaledVector(S, Math.cos(a) * r).add(V(0, h, 0)), len, w: rng.float(0.004, 0.017), t: rng.float(-0.03, 0.05), k: rng.float(0.35, 1) });
    }
    const col = mul(DRAWN.dash, 3.4), q = V();
    pop(0.27, (u, age) => {
      for (const l of lines) {
        const x = clamp((age - l.t) / 0.2, 0, 1); if (x <= 0 || x >= 1) continue;
        q.copy(l.a).addScaledVector(D, l.len);
        const near = smooth(0.45, 1.4, Math.min(l.a.distanceTo(eye), q.distanceTo(eye)));
        world.seg(l.a, q, l.w, l.w, KIND.STREAK, col, 1 * l.k * near * Math.sin(Math.PI * Math.sqrt(x)) * flash(), l.k * near * Math.sin(Math.PI * Math.sqrt(x)) * flash());
      }
    });
    // the line the sword leaves behind: seen when the dash goes sideways or back
    const from = F.clone().add(V(0, 1.18, 0)).addScaledVector(S, 0.22), seed = rng.next() * 30;
    pop(0.36, (u) => {
      const p = ctx.player.position, tip = V(p.x, p.y + 1.18, p.z).addScaledVector(S, 0.22).addScaledVector(D, -0.55);
      if (tip.clone().sub(from).dot(D) < 0.2) return;
      const line = [0, 0.2, 0.4, 0.6, 0.8, 1].map((x) => V().lerpVectors(from, tip, x));
      world.ribbon(line, 6, { kind: KIND.LINGER, width: (i) => 0.05 + 0.016 * i * (1 - u), color: mul(DRAWN.dash, 3.8), strength: (i) => (0.5 + 0.1 * i) * (1 - u) * smooth(1.2, 4, line[i].distanceTo(eye)) * flash(), p: 0.1 + 0.8 * u, seed });
    });
    dust(F.clone().add(V(0, 0.08, 0)).addScaledVector(D, -0.3), 4, V().copy(D).multiplyScalar(-1).addScaledVector(UP, 0.35).normalize(), { speed: [1, 3], cone: 0.8, size0: [0.08, 0.14], size1: [0.35, 0.6], life: [0.4, 0.8], alpha: 0.35 });
    last.dash = { tick: ctx.time.tick };
  }

  // ------------------------------------------------------------------ star lance
  function lance(e) {
    readCam();
    if (e.phase === 'pip' || e.phase === 'full') {
      const full = e.phase === 'full', f = clamp(e.charge, 0, 1);
      const at = () => viewPoint(crossV.copy(arms.anchorsView.base).lerp(arms.anchorsView.tip, 0.12 + 0.62 * f), crossW);
      star(at, 0, full ? 0.05 : 0.02, mul(mixc(DRAWN.lance, WHITE, 0.4), full ? 6 : 4), 1, full ? 0.16 : 0.09, 1, null, 'vm');
      return;
    }
    if (e.phase !== 'fire' || !e.to) return;
    const c = clamp(e.charge, 0, 1), A = e.from.clone(), B = e.to.clone(), D = V().subVectors(B, A), L = D.length(); D.multiplyScalar(1 / L);
    const X = V().crossVectors(D, UP).normalize(), Y = V().crossVectors(X, D), tint = DRAWN.lance, hot = mixc(tint, WHITE, 0.18), seed = rng.next() * 40;
    const w = 0.028 + 0.05 * c, steps = clamp(Math.ceil(L / 2.2), 3, 18), pts = [];
    for (let i = 0; i <= steps; i++) { const u = i / steps; pts.push(V().lerpVectors(A, B, u * u * 0.6 + u * 0.4)); }
    // ---- the spear itself: it is as long as the shot has flown, two frames of full light, then it thins out
    const shot = duel.combat.shots && duel.combat.shots.find((x) => x.kind === 'lance' && x.serial === e.serial), beam = pts.map((p) => p.clone());
    pop(0.13 + 0.05 * c, (u) => {
      const run = shot && shot.alive ? clamp(shot.travelled / L, 0.05, 1) : 1;
      for (let i = 0; i <= steps; i++) beam[i].lerpVectors(A, pts[i], run);
      const f = (u < 0.2 ? 1 : 1 - (u - 0.2) / 0.8), k = f * f * flash();
      world.ribbon(beam, beam.length, { kind: KIND.BEAM, width: (i) => w * 4.5 * (0.35 + 0.65 * f), color: mul(hot, 5 + 5 * c), strength: (i) => k * smooth(0.5, 2.5, beam[i].distanceTo(eye) + 0.35), p: 0.2, soft: 0.02 });
    }, { clock: 'mix' });
    // ---- rings it punches in the air: seen from behind they open around the aim point, never on it
    const rings = c > 0.3 ? 5 : 2, rl = 0.09 + 0.11 * c;
    for (let i = 0; i < rings; i++) {
      const d = 1.9 + Math.pow(i, 1.5) * 1.9; if (d > L - 0.5) break;
      const at = V().copy(A).addScaledVector(D, d), t0 = d / 420, r1 = 0.42 + 0.55 * c + i * 0.09, s = rng.next() * 20;
      pop(rl + t0, (u, age) => { const x = clamp((age - t0) / rl, 0, 1); if (age < t0) return; const g = 1 - (1 - x) * (1 - x) * (1 - x), r = 0.16 + r1 * g; world.flat(at, X, Y, r, KIND.RING, mul(tint, 1.7 + 1.4 * c), (1 - x) * flash(), Math.min(1, 0.12 + 1.1 * x), s, 0.05); });
    }
    // ---- muzzle: light through the sight ring
    const ringAt = () => crossW.set(0, 0, -ring().z).applyMatrix4(vmCam.matrixWorld);
    const rr = ring().r * 1.15;
    pop(0.075, (u) => { vm.bill(ringAt(), rr * (1.15 + 1.1 * u), rr * (1.15 + 1.1 * u), 0, KIND.RING, mul(hot, 1.7 + 0.8 * c), (1 - u) * (1 - u) * flash(), 0.15 + 0.5 * u, seed); }, { vm: true });
    star(() => viewPoint(arms.anchorsView.tip, crossW), 0.6, 0.05 + 0.06 * c, mul(hot, 3), 1, 0.05, 1, null, 'vm');
    // ---- the trail that stays in the air and breaks into motes. On the line of aim the shooter would see it as a
    // point; it hangs from beside the sword hand to the place it hit, so it reads as a line that left the blade.
    const H = A.clone().addScaledVector(X, 0.5).addScaledVector(Y, -0.34), HD = V().subVectors(B, H), HL = HD.length(); HD.multiplyScalar(1 / HL);
    const hang = pts.map((p) => V().copy(H).addScaledVector(HD, p.distanceTo(A) * HL / L));
    const wisps = [];
    for (let i = 0; i < (c < 0.3 ? 0 : 8); i++) {
      const d = rng.float(0.9, 3.6), n = Math.min(12, Math.floor((HL - d - 0.6) / 0.7)); if (n < 4) continue;
      wisps.push({ a: i * 0.785 + rng.float(-0.3, 0.3), r: 0.07 + 0.22 * rng.next() * c, d, turn: rng.next() < 0.7 ? 1 : -1, k: rng.float(0.5, 1.1), P: Array.from({ length: Math.max(5, n - (rng.next() * 4 | 0)) }, () => V()) });
    }
    spears.push({ pts: hang, L: HL, t0: ctx.time.t, life: 0.7 + 0.5 * c, w, c, seed, A: H, D: HD, X, Y, wisps });
    if (spears.length > 4) spears.shift();
    const nm = Math.round(10 + 26 * c);
    for (let i = 0; i < nm; i++) {
      const u = Math.pow(rng.next(), 1.5), p = V().lerpVectors(H, B, u * Math.min(1, 22 / L)).addScaledVector(X, rng.float(-1, 1) * (0.05 + 0.2 * c)).addScaledVector(Y, rng.float(-1, 1) * (0.05 + 0.2 * c));
      if (p.distanceTo(eye) < 1.4) continue;
      VF.motes(p, 1, { t: ctx.time.t + 0.12 + rng.float(0, 0.5), color: mul(tint, 3.5), speed: [0.05, 0.35], size: [0.008, 0.014 + 0.012 * c], life: [0.5, 1.1], gravity: 0.12, drag: 1.2, cell: CELL.diamond, curve: CURVES.mote, twinkle: true, flow: 0.35 });
    }
    // ---- the air it drags along: threads beside the shaft, all running to the point it hit
    const threads = [], nt = Math.round(10 + 34 * c);
    for (let i = 0; i < nt; i++) {
      const a = rng.float(0, 6.283), r = (0.2 + 0.9 * rng.next()) * (0.5 + 0.7 * c), d = 1.6 + Math.min(L * 0.8, 24) * Math.pow(rng.next(), 1.6), len = rng.float(1.2, 4.5);
      if (d + len > L) continue;
      threads.push({ a: V().copy(A).addScaledVector(D, d).addScaledVector(X, Math.cos(a) * r).addScaledVector(Y, Math.sin(a) * r), len, w: rng.float(0.005, 0.016), t: d / 600, k: rng.float(0.35, 1) });
    }
    const tcol = mul(hot, 4 + 2.5 * c), q = V();
    pop(0.2 + 0.08 * c, (u, age) => {
      for (const l of threads) {
        const x = clamp((age - l.t) / (0.15 + 0.08 * c), 0, 1); if (age < l.t || x >= 1) continue;
        const f = (1 - x) * (1 - x) * l.k * flash(), go = 5 * x;
        q.copy(l.a).addScaledVector(D, go); _q.copy(q).addScaledVector(D, l.len * (1 - 0.5 * x));
        world.seg(q, _q, l.w, l.w, KIND.STREAK, tcol, f * 0.7, f);
      }
    });
    // ---- light that runs down the nave with it, pillar after pillar
    const lp = V(), far = Math.min(L - 0.8, 6 + 18 * c), shotD = e.hits && e.hits.length ? e.hits[0].distanceTo(eye) : L, near = clamp(shotD / 9, 0.3, 1), li = (5 + 13 * c) * near;
    pop(0.34, () => {}, { screen: (u) => { lp.copy(A).addScaledVector(D, Math.min(far, 1.6 + far * (1 - (1 - u) * (1 - u)))).addScaledVector(UP, 0.25); mover.lance = { p: lp, i: li * (u < 0.3 ? 1 : 1 - (u - 0.3) / 0.7) * flash(), c: tint, d: 14 + 6 * c }; } });
    if (c >= 0.5) {
      const k = (c - 0.4) / 0.6, end = e.hits && e.hits.length ? e.hits[0].clone() : B;
      pop(0.3, () => {}, { screen: (u) => {
        const f = (1 - u) * (1 - u) * flash() * k;
        R.radial = Math.max(R.radial, 0.85 * f * (0.5 + 0.5 * near)); R.chroma = Math.max(R.chroma, 0.42 * f * near); R.radialInner = 0.10 + 0.05 * u; centerOn(B);
        R.exposureBias += 0.22 * f * f * near;
      } });
      pop(0.28, () => {}, { screen: (u) => { const f = (1 - u) * k * near, ahead = 3.2 + 20 * u; distort(end, Math.min(1.5 * (0.35 + u), 0.12 * shotD), 0.9 * f); if (ahead < shotD - 1.5) distort(V().copy(A).addScaledVector(D, ahead), 0.7 + 0.7 * u, 0.55 * f); } });
    }
    last.lance = { tick: ctx.time.tick, charge: c };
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
      bolts.push({ src: l, id: l.id, dir, cut, bow, pos: l.visual.clone(), path: [l.visual.clone()], dead: false, deadT: 0, seed: rng.next() * 50, roll: rng.float(0, 6.28) });
    }
    for (const b of bolts) {
      if (b.dead) continue;
      b.pos.copy(b.src.visual); b.dir.copy(b.src.direction);
      if (b.src.kind === 'shard') { b.path.push(b.pos.clone()); if (b.path.length > 9) b.path.shift(); }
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
  function drawBolt(b, at, scale, k) {
    // a thrust thrown: a needle with three swept vanes, so it reads as a point flying away and not as a dot
    const { a, b: q, c, d, e } = tmp, col = mul(mixc(DRAWN.steel, WHITE, 0.3), 5), spin = b.roll + b.src.travelled * 0.5;
    a.copy(at).addScaledVector(b.dir, 0.5 * scale); q.copy(at).addScaledVector(b.dir, -Math.min(2.8, b.src.travelled) * scale);
    world.seg(q, a, 0.004, 0.035 * scale, KIND.SPARK, col, 0.1 * k, k, 0, 1);
    for (let i = 0; i < 3; i++) {
      const th = spin + (i * Math.PI * 2) / 3;
      e.copy(b.cut).multiplyScalar(Math.cos(th)).addScaledVector(b.bow, Math.sin(th));
      c.copy(at).addScaledVector(b.dir, -1.0 * scale).addScaledVector(e, 0.40 * scale);
      d.copy(at).addScaledVector(b.dir, -0.35 * scale).addScaledVector(e, 0.03 * scale);
      world.quad(d, a, a, c, KIND.CRESCENT, col, 0.7 * k, 0.9 * k, 0.9 * k, 0.5 * k, 0.5, 0, 0.5, 1, 0.5, 1, 0.8, 1, 0, b.seed + i, 0.03);
      world.seg(a, c, 0.012 * scale, 0.003, KIND.STREAK, col, k, k * 0.7, 0.25, 0.8);
    }
    world.bill(at, 0.16 * scale, 0.16 * scale, spin, KIND.STAR, col, 0.55 * k, 1, b.seed, 0.05);
  }
  /** A stone sent home: gold thread along the way it came, the stone itself is the foe's (or a point of light). */
  function drawReturned(b, at, k) {
    const n = b.path.length, W = (i) => 0.012 + 0.07 * (i / n);
    if (n > 1) world.ribbon(b.path, n, { kind: KIND.BEAM, width: W, color: mul(DRAWN.parry, 5), strength: (i) => k * Math.pow((i + 1) / n, 1.2), p: 0.4, soft: 0.03 });
    const h = Math.min(0.26, 0.035 + 0.05 * at.distanceTo(eye));
    world.bill(at, h, h, b.roll + b.src.age * 9, KIND.STAR, mul(DRAWN.parry, 3), 0.8 * k, 1, b.seed, 0.05);
  }
  function drawBolts(alpha) {
    let lead = null;
    for (let i = bolts.length - 1; i >= 0; i--) {
      const b = bolts[i], l = b.src, fade = b.dead ? 1 - b.deadT / 0.05 : 1;
      if (fade <= 0) { bolts.splice(i, 1); continue; }
      const at = tmp.o.copy(b.pos).addScaledVector(b.dir, b.dead ? 0 : -l.speed * ctx.time.dt * (1 - alpha));
      const end = l.kind === 'shard' ? 1 : 1 - smooth(l.range * 0.6, l.range, l.travelled), k = fade * end * flash(), open = clamp(0.45 + l.travelled / 5, 0, 1);
      if (l.kind === 'shard') drawReturned(b, at, k);
      else if (l.kind === 'bolt') drawBolt(b, at, 0.55 + 0.6 * open, k);
      else drawCrescent(b, at, (l.width * 1.2 / CHORD) * open, k);
      // the light of a stone sent home hangs over the thread behind it: any nearer and the stone burns out to a white lump
      if (!lead) lead = l.kind === 'shard' ? { p: at.clone().addScaledVector(b.dir, -0.8).addScaledVector(UP, 0.7), i: 1.1 * k, c: DRAWN.parry, d: 9 }
        : { p: at.clone().addScaledVector(b.dir, -0.3), i: (l.kind === 'bolt' ? 14 : 8) * k, c: DRAWN.steel, d: 9 };
    }
    return lead;
  }

  function drawSpears(t) {
    for (let i = spears.length - 1; i >= 0; i--) {
      const s = spears[i], u = (t - s.t0) / s.life;
      if (u >= 1) { spears.splice(i, 1); continue; }
      const x = clamp(u, 0, 1), k = (0.55 + 0.75 * s.c) * Math.pow(1 - x, 1.3) * flash();
      // a strip seen along its own length folds into a flat plate of light in front of the foe: fade it by the view angle
      const off = _q.subVectors(eye, s.A).cross(s.D).length();
      world.ribbon(s.pts, s.pts.length, { kind: KIND.LINGER, /* seen almost end-on: long patches, or they look like ribs */ along: 0.2, width: (j) => (s.w * 1.8 + 0.25 * Math.sqrt(x)) * clamp(0.3 + s.pts[j].distanceTo(eye) * 0.09, 0, 1), color: mul(DRAWN.lance, 2.6), strength: (j) => { const d = s.pts[j].distanceTo(eye); return k * smooth(1.7, 4, d) * smooth(0.05, 0.22, off / Math.max(d, 0.01)); }, p: 0.06 + 0.86 * x, seed: s.seed, soft: 0.05 });
      // a charged shot leaves the air torn along its way: a few long wisps beside the shaft, brightest near the
      // shooter and out well before the far end, so they never tangle around a distant foe.
      const open = 1 - (1 - x) * (1 - x);
      for (const w of s.wisps) {
        const P = w.P, n = P.length;
        for (let j = 0; j < n; j++) {
          const d = w.d + j * 0.7, a = w.a + 0.07 * w.turn * (d - w.d) + 0.3 * w.turn * open, r = w.r * (1 + 0.3 * open) + (0.02 + 0.07 * open) * Math.sin(d * 1.1 + w.a * 5);
          P[j].copy(s.A).addScaledVector(s.D, d + 0.5 * open).addScaledVector(s.X, Math.cos(a) * r).addScaledVector(s.Y, Math.sin(a) * r);
        }
        world.ribbon(P, n, { kind: KIND.LINGER, along: 0.3, width: 0.016 + 0.034 * open, color: mul(DRAWN.lance, 4.6), strength: (j) => w.k * k * Math.sin(Math.PI * Math.pow(j / (n - 1), 0.5)) * smooth(0.9, 2, P[j].distanceTo(eye)), p: 0.03 + 0.85 * x, seed: s.seed + w.a, soft: 0.05 });
      }
    }
  }
  /** Threads of light drawn into the sight ring while the lance charges: outside the ring, so the target stays clear. */
  function drawCharge(rt) {
    const a = act.aim01, c = act.id === 'lance_aim' ? act.charge : 0;
    if (c <= 0.01 || a < 0.6) return;
    const r0 = ring().r, z = -ring().z, col = mul(mixc(DRAWN.lance, WHITE, 0.25), 2.6), n = 8 + Math.round(16 * c);
    // each runs a curved way in, faster and brighter the nearer it gets, and goes out on the rim
    const at = (x, th, o) => { const r = r0 * (1.14 + 2.5 * (1 - x * x)), a = th + 0.9 * x; return o.set(Math.cos(a) * r, Math.sin(a) * r, z).applyMatrix4(vmCam.matrixWorld); };
    for (let i = 0; i < n; i++) {
      const run = rt * (1.7 + 1.5 * c) + i * 0.618, ph = run % 1, th = (i * 2.39996 + Math.floor(run) * 1.7) % 6.283, w = 0.0011 + 0.0011 * c;
      let k = (0.35 + 1.1 * c) * smooth(0.05, 0.75, ph) * flash();
      at(ph, th, tmp.a);
      for (let j = 1; j <= 3; j++) {
        at(Math.max(0, ph - 0.085 * j), th, tmp.b);
        vm.seg(tmp.b, tmp.a, w * (1 - j / 3.2), w * (1 - (j - 1) / 3.2), KIND.STREAK, col, k * (1 - j / 3), k * (1 - (j - 1) / 3), 0.5, 0.5);
        tmp.a.copy(tmp.b);
      }
    }
  }

  // ------------------------------------------------------------------ events
  const on = (t, fn) => ctx.events.on(t, (p) => { if (duel.active && core) fn(p || {}); });
  on(DEV.HIT, hit); on(DEV.WALL, wall); on(DEV.PARRY, parry); on(DEV.DASH, dash); on(DEV.LANCE, lance);

  const api = {
    clear, KIND, MARK, cutDir, trail, lights, sparks, last, rubble,
    /** dust(at, count, direction, { speed, size0, size1, life, alpha, albedo, cone, gravity, drag }): lit by the hall, never by a flash beside it. */
    dust: (...x) => { readCam(); dust(...x); },
    get batches() { return { world, vm }; }, get marks() { return marks; }, get stones() { return stones; }, pops, bolts, spears,
    boot() {
      core = ctx.vfx._debug.core; VF = ctx.vfx._debug.fx;
      const toWorld = (r, s, c) => core.setOut(r, c);
      world = new Batch('duel:light', 1400, sheetMaterial(core, 'duel:sheet', true), toWorld);
      vm = new Batch('duel:light:vm', 160, sheetMaterial(core, 'duel:sheet:vm', false));
      marks = createMarks(core);
      stones = createStones(ctx, core, ctx.rng('duel:stones'));
      ctx.render.scene.add(world.mesh, marks.mesh, stones.mesh);
      ctx.render.viewmodel.scene.add(vm.mesh);
    },
    reset() {
      pops.length = bolts.length = spears.length = 0; mover.lance = null; palm.i = 0; dashT = 9;
      trail.clear(); sparks.clear(); stones.clear(); marks.clear(); lights.clear(); clear();
      for (const k in last) delete last[k];
      const f = ctx.physics.groundAt(ctx.player.position.clone().add(V(0, 1, 0)), 4); floorY = f ? f.point.y : ctx.player.position.y;
    },
    update(dtA, dt) {
      sparks.tick(dtA); stones.tick(dtA); lights.tick(dt);
      for (const b of bolts) if (b.dead) b.deadT += dt;
      trackBolts();
      for (let i = pops.length - 1; i >= 0; i--) {
        const p = pops[i];
        if (p.fresh === undefined) { p.fresh = false; continue; }          // born this tick: shown at age 0
        p.age += p.clock === 'real' ? dt : p.clock === 'act' ? dtA : dtA * 0.75 + dt * 0.25;
        if (p.age >= p.dur) pops.splice(i, 1);
      }
      dashT += dt;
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
      trail.sample(a.base, a.tip, av.base, av.tip, eye, sheetT, frameDt, tintNow, sheetGain());
      trail.draw(world, eye, sheetT, 0.25 + 0.75 * F);
      // ---- everything else
      mover.lance = null;
      for (const p of pops) { const u = clamp(p.age / p.dur, 0, 1); p.draw(u, p.age); if (p.screen) p.screen(u); }
      const lead = drawBolts(alpha);
      drawSpears(t); drawCharge(ctx.time.tick / 120);
      sparks.draw(world, eye, F);
      // ---- light on the hall and on the hands
      const sp = trail.state.speed01, lit = runeLit(), charge = act.id === 'lance_aim' ? act.charge : 0;
      const swing = Math.pow(sp, 1.4), dashing = dashT < 0.2 ? Math.sin(Math.PI * Math.min(1, dashT / 0.2 + 0.25)) : 0;
      _p.copy(a.base).lerp(a.tip, 0.6);
      // a lamp pressed against stone burns a white hole in it: near a wall it steps back and dims
      _q.subVectors(_p, eye); const reach = _q.length(), wall = ctx.physics.raycast(eye, _q.multiplyScalar(1 / reach), 1.9, NOT_ME);
      let near = 1;
      if (wall) { near = clamp((wall.distance - 0.3) / 1.3, wall.actor ? 0.45 : 0.12, 1); _p.copy(eye).addScaledVector(_q, clamp(wall.distance - 0.55, 0.1, reach)); }
      const ci = [tintNow.r, tintNow.g, tintNow.b], cd = near * (0.08 + 0.18 * lit + 1.0 * swing + 1.6 * charge * charge + 2.6 * dashing) * F;
      lights.set('blade', _p, ci, cd, 4 + 3.5 * Math.max(swing, dashing, charge));
      arms.glow('blade', tintNow, (0.03 + 0.05 * lit + 0.06 * swing + 0.2 * charge) * F);
      lights.set('palm', a.palmL, palm.c, palm.i * F, 5);
      arms.glow('left', _c.setRGB(palm.c[0], palm.c[1], palm.c[2]), palm.i * 0.16 * F);
      const m = mover.lance || lead;
      if (m) lights.set('mover', m.p, m.c, m.i, m.d); else lights.set('mover', null, null, 0);
      lights.frame();
      // ---- screen: charging closes the edges in, slow motion drains a little colour
      if (act.id === 'lance_aim') { R.edgeDark = Math.max(R.edgeDark, (0.12 * act.aim01 + 0.4 * charge * charge) * (0.4 + 0.6 * F)); }
      if (clock.slowing && clock.reason === 'lance') R.desat = Math.max(R.desat, 0.22 * F * (1 - ctx.time.slow));
      marks.frame(t, F); stones.draw(stoneLights());
      world.flush(); vm.flush();
    },
    stop() { api.reset(); if (world) { world.n = vm.n = 0; world.flush(); vm.flush(); marks.frame(0, 0); stones.draw([]); } clear(); },
    // ---------------------------------------------------------------- for other modules
    /** Strand of light through `points` this frame (world). opts: width, color [r,g,b] HDR, strength, p (tension 0..1), seed, u0, kind, soft. */
    ribbon(points, n, opts) { return world ? world.ribbon(points, n, opts) : 0; },
    /** Steady light in the left palm (cd, 0 = off); also lights the hand. */
    palm(color, cd) { if (color) { palm.c[0] = color.r ?? color[0]; palm.c[1] = color.g ?? color[1]; palm.c[2] = color.b ?? color[2]; } palm.i = cd; },
    burst(kind, e) { ({ hit, wall, parry, lance, dash, shatter })[kind](e); },
    stats() {
      return {
        world: world ? world.n : 0, worldPeak: world ? world.peak : 0, vm: vm ? vm.n : 0, vmPeak: vm ? vm.peak : 0, dropped: world ? world.dropped + vm.dropped : 0,
        sparks: sparks.live, sparksPeak: sparks.peak, stones: stones ? stones.list.length : 0, stonesPeak: stones ? stones.peak : 0, marks: marks ? marks.list.length : 0, lights: lights.held, pops: pops.length,
      };
    },
  };
  const _c = new THREE.Color();
  /** The sheet belongs to the blow: the raise before it and the drift after it only leave a breath. */
  const sheetGain = () => (act.id === 'lance_aim' ? 0 : act.id === 'flourish' || act.id === 'salute' ? 0.8 : act.phase === 'windup' ? 0.16 : act.phase === 'active' ? 1 : 0.5);
  const runeLit = () => { const r = duel.motion && duel.motion.pose && duel.motion.pose.runes; return r ? clamp(r.lit * (r.power ?? 1), 0, 1.5) : 0; };
  const stoneLights = () => { const out = []; for (const k of ['blow', 'mover', 'blade']) { const s = lights.slots[k]; if (s.i > 0.5) out.push({ p: s.p, c: s.c, i: s.i }); } return out; };
  return api;
}
