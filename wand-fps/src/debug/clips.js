// Clip registry + in-page clip runner (owner: harness). Used by tools/strip.mjs
// (consecutive-frame film strips) and tools/record.mjs (video). Nothing here
// runs unless the page was opened with ?mode=capture&clips=1.
//
// A clip is one named action, defined in src/duel/<module>/clips.js:
//   export default [{
//     name: 'slash1', desc: '첫 베기, 제자리',
//     dist: 2.4,                     // optional: the foe stands this far in front (default: 22 m, the opening)
//     foe: 'idle',                   // 'idle' (default) sandbag | 'fight' its brain runs | false nobody
//     start: {},                     // optional extra options for ctx.duel.restart()
//     setup(ctx) {},                 // optional, may be async; the duel has just been (re)started
//     press: 'd_attack',             // optional: action(s) pressed on pressTick…
//     holdMs: 0,                     // …and held this long (0 = one-tick tap)
//     script(tick, s, ctx) {},       // optional input script; tick is LOCAL (1 = first tick of the clip)
//     pressTick: 61,                 // the tick that counts as 0 ms (default 61 = half a second to settle)
//     pre: 50, ms: 600,              // shown range: ms before / after the press
//     until(ctx, tick) {},           // optional: true ends the clip early (long fights)
//     cam: 'side:5', stage: true,    // optional defaults for --cam / --stage
//     track(ctx) {},                 // optional extra points for --path: { name: worldVector3 }
//     duel: true,                    // false = boot the old mode instead of the duel
//   }]
// Every frame is 2 ticks (1/60 s). Local tick t is at (t − pressTick)·8.333 ms;
// slow motion and hit-stop stretch the action, never this axis (it is real time).

import * as THREE from 'three';
import { SHOTS, collect } from './runner.js';
import { TICKS_PER_FRAME, FRAME_DT, SIM_DT, SIM_HZ } from '../engine/game.js';
import { ACTIONS } from '../engine/input.js';
import { hashString, mulberry32 } from '../engine/rng.js';
import { DUEL_START } from '../duel/arena/boot.js';

const clipModules = import.meta.glob('/src/duel/*/clips.js', { eager: true });

/** Self-test clips of the tools themselves (not part of `--clips all`); also examples of the format. */
const HARNESS = [
  {
    name: 'harness_combo', owner: 'harness', desc: '도구 자체 점검: 검무 3타, 2.6 m 앞의 석상', dist: 2.6,
    script(t, s) { if (t === 61 || t === 82 || t === 103) s.tap('d_attack'); }, ms: 1000,
  },
  {
    name: 'harness_lance', owner: 'harness', desc: '도구 자체 점검: 별창 조준, 충전, 발사', dist: 12,
    script(t, s) { s.hold('d_aim', t >= 61 && t < 230); s.hold('d_attack', t >= 95 && t < 215); }, ms: 1700,
  },
  {
    name: 'harness_bolt', owner: 'harness', duel: false, desc: '도구 자체 점검(옛 모드): 완드 한 발',
    setup(ctx) { const c = ctx.world.cameras.test_overview; ctx.player.teleport(c.position.clone().setY(0), c.yaw, 0); },
    press: 'fire', ms: 400,
  },
  {
    name: 'harness_turn', owner: 'harness', duel: false, desc: '도구 자체 점검(옛 모드): 걸으며 시점 회전, 조준',
    setup(ctx) { const c = ctx.world.cameras.test_overview; ctx.player.teleport(c.position.clone().setY(0), c.yaw, 0); },
    script(t, s) { s.hold('left', t > 40); if (t >= 61 && t < 90) s.look(6, -2); s.hold('ads', t >= 61); },
    ms: 500,
  },
];

let registry = null;
function clips() {
  if (!registry) {
    registry = collect(clipModules, 'clip', 3);
    for (const c of HARNESS) registry.set(c.name, c);
  }
  return registry;
}

const streams = new Map();
let streamSeed = 1;
/** Before game.boot(): remember every ctx.rng() stream the systems take, so that open() can rewind them all. */
export function trackStreams(game, seed) {
  let ctx = null;
  streamSeed = seed;
  Object.defineProperty(game, 'ctx', {
    configurable: true,
    get: () => ctx,
    set(c) {
      const rng = c.rng;
      c.rng = (name = 'default') => { const r = rng(name); streams.set(name, r); return r; };
      ctx = c;
    },
  });
}
/** No script, no key held, no edge pending. */
export function releaseInput(inp) {
  inp.setScript(() => {});
  for (const a of ACTIONS) { inp.down[a] = inp.prev[a] = inp.raw[a] = false; inp.pressedFlags[a] = inp.releasedFlags[a] = inp.pendingPress[a] = false; }
  inp.lookX = inp.lookY = 0;
}
/** A clip (or shared-page scenario) must not depend on what ran before it on this page. */
export function rewindStreams() {
  for (const [name, r] of streams) r.next = mulberry32((streamSeed ^ hashString(name)) >>> 0 || 1);
}

const DEF = { pressTick: 61, pre: 50, ms: 600 };
const norm = (c) => ({ ...DEF, duel: true, ...c });

/** `name` is a clip, or `shot:<name>` for any existing capture shot. */
function resolve(name) {
  if (name.startsWith('shot:')) {
    const s = SHOTS.get(name.slice(5));
    if (!s) throw new Error(`unknown shot "${name.slice(5)}"`);
    const frames = s.frames ?? 60;
    return norm({
      name, owner: s.owner, desc: s.desc || '', setup: s.setup, script: s.script, shot: true,
      duel: /^duel_/.test(s.name), pressTick: 1, pre: 0, ms: (frames * TICKS_PER_FRAME - 1) * 1000 / SIM_HZ,
    });
  }
  const c = clips().get(name);
  if (!c) throw new Error(`unknown clip "${name}" (have: ${[...clips().keys()].join(', ')})`);
  return norm(c);
}

export function describeClip(name) {
  const c = resolve(name);
  return {
    name: c.name, owner: c.owner, desc: c.desc || '', duel: c.duel !== false, pressTick: c.pressTick, pre: c.pre, ms: c.ms,
    press: c.press || null, open: !!c.until, shot: !!c.shot, stage: !!c.stage, cam: c.cam || null,
  };
}
export function listClips() { return [...clips().keys()].map(describeClip); }

// ------------------------------------------------------------------ helpers
const r1 = (x) => Math.round(x * 10) / 10, r2 = (x) => Math.round(x * 100) / 100, r3 = (x) => Math.round(x * 1000) / 1000;
const isV3 = (v) => !!v && typeof v === 'object' && v.isVector3;
/** Event payload → small JSON: primitives and vectors only. */
function brief(p) {
  const o = {};
  for (const k in p || {}) {
    const v = p[k];
    if (v === null || v === undefined || typeof v === 'function') continue;
    if (typeof v === 'number') o[k] = Number.isInteger(v) ? v : r3(v);
    else if (typeof v === 'string' || typeof v === 'boolean') o[k] = v;
    else if (isV3(v)) o[k] = [r3(v.x), r3(v.y), r3(v.z)];
    else if (typeof v.type === 'string') o[k] = v.type;        // enemies, actors
  }
  return o;
}

/** Scene roots that make up the static place (they hold no lights: hiding them changes no program). */
const PLACE = /^(world|props|mission:.*|materials:prewarm|weapons:range|sky:.*|lighting:(halos|shafts)|vfx:amb:.*)$/;
const GREY = [0.038, 0.0355, 0.0345];               // linear backdrop, neutral dark grey (~48/255) after exposure and grade

/** Neutral 1 m grid floor for the stage view. */
function gridFloor() {
  const n = 128, d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const line = x < 2 || y < 2, half = !line && (Math.abs(x - n / 2) < 1 || Math.abs(y - n / 2) < 1);
    const v = line ? 150 : half ? 98 : 84;
    d.set([v, v, v + 3, 255], (y * n + x) * 4);
  }
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.repeat.set(60, 60); t.needsUpdate = true;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: t, roughness: 0.95, metalness: 0 }));
  m.receiveShadow = true; m.name = 'debug:stage';
  return m;
}

/** Options of duel.restart() for a clip. Always complete: the duel would reuse the previous clip's otherwise. */
function startOptions(c) {
  const o = { ready: c.foe === 'fight' ? 0 : 1e6, foe: c.foe !== false };
  if (c.dist) {
    const y = DUEL_START.yaw, p = DUEL_START.position;
    o.foeAt = { position: new THREE.Vector3(p.x - Math.sin(y) * c.dist, p.y, p.z - Math.cos(y) * c.dist), yaw: y + Math.PI };
  }
  return { ...o, ...c.start };
}

/** "side:5:fixed:mid" → camera description; null for the player's own eye. */
function parseCam(spec) {
  if (!spec || spec === 'eye' || typeof spec === 'function') return typeof spec === 'function' ? { fn: spec } : null;
  const c = { from: 'side', dist: 4.5, target: null, fixed: false, height: 1.45, aim: 1.15, fov: 42 };
  for (const p of String(spec).split(':')) {
    if (/^[\d.]+$/.test(p)) c.dist = +p;
    else if (p === 'fixed') c.fixed = true;
    else if (p === 'foe' || p === 'player' || p === 'mid') c.target = p;
    else if (['side', 'side2', 'front', 'back', 'quarter', 'top'].includes(p)) c.from = p;
    else throw new Error(`--cam: "${p}"? use side|side2|front|back|quarter|top [:distance] [:foe|player|mid] [:fixed]`);
  }
  return c;
}

// ------------------------------------------------------------------- runner
export class ClipRunner {
  constructor(game) {
    this.game = game;
    this.ctx = game.ctx;
    this.flags = { ...this.ctx.flags };
    this.clip = null;
    this.opened = 0;
    this.view = { vm: false, stage: false, cam: null };
    this.programs0 = this.ctx.render.renderer.info.programs.length;
    this._saved = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov: 0 };
    this._v = new THREE.Vector3();
  }

  /** Several clips can share this page (the duel can be restarted). */
  get reusable() { return !!(this.ctx.duelBoot && this.ctx.duel && typeof this.ctx.duel.restart === 'function'); }

  get foe() {
    const d = this.ctx.duel, f = d && d.foe;
    const e = (f && (f.enemy || f.actor || f.body)) || (this.ctx.ai && this.ctx.ai.enemies && this.ctx.ai.enemies[0]) || null;
    return e && isV3(e.position) ? e : null;
  }

  /** Choose what is drawn. vm = viewmodel only; stage = everything except the place, on a grid floor. */
  setView({ vm = false, stage = false } = {}) {
    const R = this.ctx.render, scene = R.scene;
    if (stage && !this.floor) {
      this.floor = gridFloor();
      scene.add(this.floor);
      this._compileFloor = true;                  // one throw-away draw before late programs are counted
    }
    if (!this._bg && (vm || stage)) this._bg = new THREE.Color(...GREY);
    if (this._bg0 === undefined) this._bg0 = scene.background;
    scene.visible = !vm;
    scene.background = vm || stage ? this._bg : this._bg0;
    if (this.floor) this.floor.visible = stage;
    R.enabled.ao = !vm; R.enabled.softDepth = !vm;
    this.view.vm = vm; this.view.stage = stage;
  }

  /**
   * Start a clip: reset, setup, input script. Leaves the clip at local tick 0.
   * opts: { vm, stage, cam, hud (default: off for vm and debug cameras), events: [prefix…] }
   */
  async open(name, opts = {}) {
    const ctx = this.ctx, clip = resolve(name);
    if (this.opened && !this.reusable) throw new Error('this page cannot be reused: no ctx.duel.restart()');
    // ---- reset
    ctx.events.trace = null;
    const inp = ctx.input;
    releaseInput(inp);
    Object.assign(ctx.flags, this.flags);
    if (!clip.shot) rewindStreams();
    if (clip.duel) {
      if (!this.reusable) throw new Error('this page has no duel (ctx.duel.restart missing): open it with duel=1');
      await ctx.duel.restart(startOptions(clip));
    }
    this.opened++;
    // ---- setup
    this.clip = clip;
    this.opts = opts;
    this.t = 0; this.k = 0; this.ended = false;
    this.timeline = [];
    this._act = null;
    const prefixes = opts.events && opts.events.length ? opts.events : clip.duel ? ['duel:'] : ['weapon:', 'spell:', 'combat:', 'player:'];
    const t0 = ctx.time.tick;
    this.t0 = t0;
    ctx.events.trace = (type, p) => {
      if (!prefixes.some((x) => x === '*' || type.startsWith(x))) return;
      const t = ctx.time.tick - t0;
      this.timeline.push({ t, ms: this.ms(t), type, d: brief(p) });
    };
    const press = clip.press ? [].concat(clip.press) : [], holdT = Math.round((clip.holdMs || 0) * SIM_HZ / 1000);
    inp.setScript((tick, s, c) => {
      const t = tick - t0;
      if (t === clip.pressTick) for (const a of press) if (holdT > 1) s.hold(a, true); else s.tap(a);
      if (holdT > 1 && t === clip.pressTick + holdT) for (const a of press) s.hold(a, false);
      if (clip.script) clip.script(t, s, c);
    });
    if (clip.setup) await clip.setup(ctx);
    if (clip.shot) { await ctx.render.prewarm(); this.programs0 = ctx.render.renderer.info.programs.length; }
    // ---- view
    const cam = opts.cam ?? (opts.vm ? null : clip.cam) ?? null;      // the viewmodel alone has nothing to show from outside
    this.view.cam = parseCam(cam);
    if (!(opts.hud ?? !(opts.vm || this.view.cam))) ctx.flags.hud = false;
    this._camBasis = null;
    const vm = !!opts.vm, stage = !vm && (opts.stage ?? !!clip.stage);
    this.setView({ vm, stage });
    if (this.floor && ctx.player) this.floor.position.set(Math.round(ctx.player.position.x), ctx.player.position.y - 0.002, Math.round(ctx.player.position.z));
    if (this._compileFloor) {
      this._compileFloor = false;
      const before = ctx.render.renderer.info.programs.length;
      await ctx.render.prewarm();
      this.programs0 += ctx.render.renderer.info.programs.length - before;
    }
    return { ...describeClip(name), width: ctx.render.cssWidth, height: ctx.render.cssHeight, fast: !!window.__wandFast, vm, stage, cam: this.view.cam ? String(cam) : 'eye' };
  }

  ms(t) { return r1((t - this.clip.pressTick) * 1000 / SIM_HZ); }

  /** Advance n frames (2 ticks each); the last one is drawn when `draw`. Returns one record per frame. */
  step(n = 1, draw = true) {
    const out = [], g = this.game, clip = this.clip;
    for (let i = 0; i < n && !this.ended; i++) {
      for (let k = 0; k < TICKS_PER_FRAME; k++) {
        g.tick();
        this.t++;
        this._watchAct();
        if (clip.until && !this.ended && clip.until(this.ctx, this.t)) this.ended = true;
      }
      const d = draw && i === n - 1;
      this._frame(d);
      out.push(this._record(d));
      this.k++;
    }
    return out;
  }

  /** Timeline entries added since index `from`. */
  events(from = 0) { return this.timeline.slice(from); }

  // -- internals ------------------------------------------------------------
  _watchAct() {
    const a = this.ctx.duel && this.ctx.duel.act;
    if (!a || !a.id) return;
    const key = `${a.serial}|${a.id}|${a.phase}`;
    if (key === this._act) return;
    this._act = key;
    this.timeline.push({ t: this.t, ms: this.ms(this.t), type: 'act', d: { id: a.id, name: a.name || undefined, phase: a.phase, serial: a.serial } });
  }

  _frame(draw) {
    const g = this.game, R = this.ctx.render, v = this.view;
    if (!draw || (!v.cam && !v.stage)) { g.frame(FRAME_DT, draw); if (v.cam) this._withCam(() => {}); return; }
    // overrides live between preRender (the game's own camera and visibility) and the end of the draw
    const render = R.render;
    R.render = (dt) => {
      R.render = render;
      // children too: the sky switches its terrain group back on in scene.onBeforeRender
      const hidden = v.stage ? R.scene.children.filter((o) => PLACE.test(o.name)).flatMap((o) => [o, ...o.children]).filter((o) => o.visible) : [];
      for (const o of hidden) o.visible = false;
      if (v.cam) this._withCam(() => render.call(R, dt)); else render.call(R, dt);
      for (const o of hidden) o.visible = true;
    };
    g.frame(FRAME_DT, true);
    R.render = render;
  }

  /** Run fn with the debug camera in place of the player's, then put everything back. */
  _withCam(fn) {
    const ctx = this.ctx, C = ctx.render.camera, S = this._saved, c = this.view.cam, vm = ctx.flags.viewmodel;
    S.pos.copy(C.position); S.quat.copy(C.quaternion); S.fov = C.fov;
    if (c.fn) c.fn(C, ctx, this.t); else this._aimCam(C, c);
    C.updateProjectionMatrix(); C.updateMatrixWorld(true);
    ctx.flags.viewmodel = false;
    this._proj = C.projectionMatrix.clone().multiply(C.matrixWorldInverse);
    fn();
    ctx.flags.viewmodel = vm;
    C.position.copy(S.pos); C.quaternion.copy(S.quat); C.fov = S.fov;
    C.updateProjectionMatrix(); C.updateMatrixWorld(true);
  }

  _aimCam(C, c) {
    const p = this.ctx.player.position, foe = this.foe, f = foe ? foe.position : null;
    const want = c.target || (f ? 'foe' : 'player');
    const at = this._v.copy(want === 'foe' && f ? f : p);
    if (want === 'mid' && f) at.lerp(f, 0.5);
    if (!this._camBasis) {
      const d = f ? new THREE.Vector3(f.x - p.x, 0, f.z - p.z) : new THREE.Vector3(0, 0, -1).applyQuaternion(C.quaternion).setY(0);
      if (d.lengthSq() < 1e-6) d.set(0, 0, -1);
      this._camBasis = { d: d.normalize(), at: at.clone() };
    }
    if (c.fixed) at.copy(this._camBasis.at);
    const d = this._camBasis.d, right = new THREE.Vector3(-d.z, 0, d.x);
    // d points from the player to the foe: front = seen from the player's side
    const o = {
      side: right, side2: right.clone().negate(), front: d.clone().negate(), back: d.clone(),
      quarter: right.clone().sub(d).normalize(), top: d.clone().multiplyScalar(-0.08),
    }[c.from];
    const y = c.from === 'top' ? c.dist : c.height;
    C.position.set(at.x + o.x * c.dist, at.y + y, at.z + o.z * c.dist);
    C.fov = c.fov;
    C.up.set(0, 1, 0);
    C.lookAt(at.x, at.y + c.aim, at.z);
  }

  _tracks() {
    const ctx = this.ctx, d = ctx.duel, out = {};
    const a = d && ((d.arms && d.arms.anchors) || d.anchors);
    if (a) for (const k of ['tip', 'base', 'guard', 'palmL', 'palmR']) if (isV3(a[k])) out[k] = a[k];
    const fa = d && d.foe && d.foe.anchors;
    if (fa) for (const k in fa) if (isV3(fa[k])) out['foe.' + k] = fa[k];
    if (this.clip.track) Object.assign(out, this.clip.track(ctx) || {});
    return out;
  }

  _record(drawn) {
    const ctx = this.ctx, C = ctx.render.camera, W = ctx.render.cssWidth, H = ctx.render.cssHeight;
    const e = new THREE.Euler().setFromQuaternion(C.quaternion, 'YXZ'), deg = 180 / Math.PI;
    if (!this.view.cam) { C.updateMatrixWorld(); this._proj = C.projectionMatrix.clone().multiply(C.matrixWorldInverse); }
    // positions in a 720-high frame, so numbers do not depend on --size
    const s = 720 / H, pts = {}, v4 = new THREE.Vector4();
    const put = (k, P, v) => {
      v4.set(v.x, v.y, v.z, 1).applyMatrix4(P);
      if (v4.w <= 1e-4) { pts[k] = null; return; }
      pts[k] = [r1((v4.x / v4.w * 0.5 + 0.5) * W * s), r1((0.5 - v4.y / v4.w * 0.5) * H * s)];
    };
    const tr = this._tracks();
    for (const k in tr) if (isV3(tr[k])) put(k, this._proj, tr[k]);
    if (!pts.tip && !ctx.duelBoot && !this.view.cam && ctx.flags.viewmodel) {
      // old mode: the implement's tip light, in the viewmodel scene
      const vm = ctx.render.viewmodel, o = this._tip || (this._tip = vm.scene.getObjectByName('vm:tip'));
      if (o) {
        o.updateWorldMatrix(true, false); vm.camera.updateMatrixWorld();
        put('tip', vm.camera.projectionMatrix.clone().multiply(vm.camera.matrixWorldInverse), this._v.setFromMatrixPosition(o.matrixWorld));
      }
    }
    const a = ctx.duel && ctx.duel.act, p = ctx.player, foe = this.foe, fx = ctx.render.fx;
    const rec = {
      k: this.k, t: this.t, ms: this.ms(this.t), scale: r3(ctx.time.dt / SIM_DT),
      act: a && a.id ? { id: a.id, name: a.name || undefined, phase: a.phase, serial: a.serial, t: r3(a.t || 0), combo: a.combo, charge: r2(a.charge || 0), aim01: r2(a.aim01 || 0) } : null,
      cam: { yaw: r2(e.y * deg), pitch: r2(e.x * deg), roll: r2(e.z * deg), fov: r2(C.fov) },
      pts, drawn,
      player: p ? { p: [r3(p.position.x), r3(p.position.y), r3(p.position.z)], speed: r2(p.moveSpeed || 0), hp: r1(p.health ?? 0) } : null,
      foe: foe ? { p: [r3(foe.position.x), r3(foe.position.y), r3(foe.position.z)], hp: r1(foe.health ?? foe.hp ?? 0) } : null,
    };
    const f = {};
    for (const k in fx) if (typeof fx[k] === 'number' && Math.abs(fx[k]) > 0.001) f[k] = r3(fx[k]);
    if (Object.keys(f).length) rec.fx = f;
    if (drawn) {
      const info = ctx.render.renderer.info;
      rec.gpu = { calls: info.render.calls, tris: info.render.triangles, late: info.programs.length - this.programs0 };
    }
    if (this.ended) rec.ended = true;
    return rec;
  }
}
