// OWNER: vfx. Projectile visuals for every spell kind (ARCHITECTURE §3.vfx
// createProjectileVisual). A fixed set of visual objects is allocated at boot;
// spells drives them with update(renderPosition, velocity, dt, projectile) every
// render frame, then impact(info) + dispose(). Each kind = bright core + layered
// glow + streak / ribbon trail (dynamic pool, rebuilt every frame from a short
// position history) + distance-based emission of GPU particles (sparks, motes,
// mist, embers, smoke). Orbs carry a rune-sphere shell, slow projectiles hold a
// pooled flash light. Impact/explosion effects are spawned from the events
// (SPELL_IMPACT / EXPLOSION) so pierce hits and event-only impacts look the same.
import * as THREE from 'three';
import { CELL, CURVES } from './atlas.js';
import { F } from './pool.js';
import { pal } from './palette.js';

const HN = 32;          // history samples per visual
export const MAX_VISUALS = 72;

// per-kind look parameters
const K = {
  firefly_bolt: { streak: 3.6, streakW: 0.02, outerW: 0.075, core: 0.055, glow: 0.3, star: 0.14, fade: 0.07, light: false },
  starlance_bolt: { streak: 12, streakW: 0.03, outerW: 0.16, core: 0.09, glow: 0.55, star: 0.34, fade: 0.1, light: false, linger: 0.5 },
  hail_shard: { streak: 2.0, streakW: 0.011, outerW: 0.045, core: 0.035, glow: 0.16, star: 0, fade: 0.06, light: false },
  shockwave_orb: { ribbon: 1.5, ribbonW: 0.1, core: 0.12, glow: 0.75, star: 0, fade: 0.2, light: true, lightI: 3.2, lightD: 5.5, shell: 0.2 },
  mage_bolt: { ribbon: 2.4, ribbonW: 0.075, core: 0.1, glow: 0.55, star: 0.22, fade: 0.15, light: true, lightI: 2.6, lightD: 4.5 },
  mage_orb: { ribbon: 1.3, ribbonW: 0.15, core: 0.12, glow: 0.8, star: 0, fade: 0.2, light: true, lightI: 3.4, lightD: 5.5 },
  wraith_bolt: { ribbon: 2.6, ribbonW: 0.05, core: 0.085, glow: 0.6, star: 0.2, fade: 0.2, light: true, lightI: 2.2, lightD: 4.5 },
  sentinel_shard: { ribbon: 2.0, ribbonW: 0.09, core: 0.09, glow: 0.55, star: 0, fade: 0.12, light: true, lightI: 2.4, lightD: 4 },
};

export function createProjectiles(ctx, core, fx) {
  const { pools } = core;
  const R = ctx.rng('vfx:projectiles');
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();
  const _s = new THREE.Vector3(), _u = new THREE.Vector3(), _e = new THREE.Vector3(), _f = new THREE.Vector3();
  const _p0 = new THREE.Vector3(), _p1 = new THREE.Vector3(), _t0 = new THREE.Vector3(), _t1 = new THREE.Vector3(), _q0 = new THREE.Vector3();
  const stats = { created: 0, stolen: 0, active: 0, peak: 0 };

  function renderTime() { return ctx.time.t - (1 - (ctx.time.alpha ?? 1)) * (ctx.time.dt || 1 / 120); }

  // ------------------------------------------------------------ visual objects (fixed set)
  const all = [];
  for (let i = 0; i < MAX_VISUALS; i++) {
    const v = {
      id: i, state: 0, kind: null, P: null, C: null, born: 0, dieT: 0, seed: 0,
      head: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, -1), speed: 0, origin: new THREE.Vector3(),
      dist: 0, hist: new Float32Array(HN * 4), hn: 0, hi: 0, acc: [0, 0, 0, 0], light: null, shell: null,
      lastEmit: new THREE.Vector3(), lingerFrom: new THREE.Vector3(), started: false, impacted: false,
    };
    v.api = {
      update: (position, velocity, dt, projectile) => update(v, position, velocity, dt, projectile),
      impact: (info) => impact(v, info),
      dispose: () => dispose(v),
      get kind() { return v.kind; },
    };
    all.push(v);
  }
  const noop = { update() {}, impact() {}, dispose() {} };

  function acquire(kind) {
    let v = null;
    for (const o of all) if (o.state === 0) { v = o; break; }
    if (!v) {
      // steal the oldest fading visual
      let best = null;
      for (const o of all) if (o.state === 2 && (!best || o.dieT < best.dieT)) best = o;
      if (best) { free(best); v = best; stats.stolen++; }
    }
    if (!v) return null;
    v.state = 1; v.kind = kind; v.P = pal(kind); v.C = K[kind] || K.firefly_bolt;
    v.born = renderTime(); v.seed = R.next(); v.hn = 0; v.hi = 0; v.dist = 0; v.started = false; v.impacted = false;
    v.acc[0] = R.next(); v.acc[1] = R.next(); v.acc[2] = R.next(); v.acc[3] = R.next();
    stats.created++;
    return v;
  }
  function free(v) {
    if (v.light) { core.releaseLight(v.light); v.light = null; }
    if (v.shell) { core.releaseShell(v.shell); v.shell = null; }
    v.state = 0;
  }

  function pushHist(v, p, t) {
    const o = v.hi * 4;
    v.hist[o] = p.x; v.hist[o + 1] = p.y; v.hist[o + 2] = p.z; v.hist[o + 3] = t;
    v.hi = (v.hi + 1) % HN; v.hn = Math.min(HN, v.hn + 1);
  }
  /** k-th most recent history sample (0 = newest). */
  function hist(v, k, out) {
    const i = ((v.hi - 1 - k) % HN + HN) % HN, o = i * 4;
    return out.set(v.hist[o], v.hist[o + 1], v.hist[o + 2]);
  }

  // ------------------------------------------------------------ spells interface
  function update(v, position, velocity, dt, projectile) {
    if (v.state !== 1) return;
    const t = renderTime();
    if (velocity && velocity.lengthSq() > 1e-8) { v.speed = velocity.length(); v.dir.copy(velocity).multiplyScalar(1 / v.speed); }
    if (!v.started) {
      v.started = true;
      v.head.copy(position); v.origin.copy(position); v.lastEmit.copy(position); v.lingerFrom.copy(position);
      pushHist(v, position, t);
      const C = v.C;
      if (C.light && !v.light) v.light = core.holdLight(position, v.P.light, C.lightI, C.lightD);
      if (C.shell && !v.shell) {
        const sh = core.acquireShell('orb');
        if (sh) {
          v.shell = sh;
          sh.U.uMode.value = 1; sh.U.uAlpha.value = 1; sh.U.uDissolve.value = 0; sh.U.uGrow.value = 1;
          sh.U.uColA.value.setRGB(v.P.spark[0] * 0.09, v.P.spark[1] * 0.09, v.P.spark[2] * 0.09);
          sh.U.uColB.value.setRGB(v.P.glow[0] * 0.22, v.P.glow[1] * 0.22, v.P.glow[2] * 0.22);
          sh.mesh.scale.setScalar(C.shell);
          sh.mesh.position.copy(position);
        }
      }
      return;
    }
    const step = _a.subVectors(position, v.head).length();
    if (step > 1e-5) {
      emit(v, v.head, position, step, t);
      v.dist += step;
      v.head.copy(position);
      pushHist(v, position, t);
    }
    if (v.light) core.moveLight(v.light, position);
  }
  function impact(v, info) {
    if (v.state !== 1) return;
    v.impacted = true;
    if (info && info.position) {
      const step = _a.subVectors(info.position, v.head).length();
      if (step > 1e-4 && step < 60) { emit(v, v.head, info.position, step, renderTime()); v.dist += step; }
      v.head.copy(info.position);
      pushHist(v, info.position, renderTime());
    }
  }
  function dispose(v) {
    if (v.state !== 1) return;
    v.state = 2; v.dieT = renderTime();
    if (v.light) { core.releaseLight(v.light); v.light = null; }
  }
  function create(kind) {
    const v = acquire(kind);
    return v ? v.api : noop;
  }

  // ------------------------------------------------------------ emission along the travelled segment
  function every(v, ch, spacing, len, fn) {
    // distance-based emitter channel: calls fn(u) at each crossing of `spacing`
    let a = v.acc[ch] + len / spacing;
    let n = 0;
    const max = 24;
    while (a >= 1 && n < max) {
      a -= 1; n++;
      const u = 1 - (a * spacing) / len;          // 0 = segment start, 1 = end
      fn(Math.min(1, Math.max(0, u)));
    }
    v.acc[ch] = a >= 1 ? a % 1 : a;
  }
  function emit(v, from, to, len, t) {
    const P = v.P;
    _d.subVectors(to, from).multiplyScalar(1 / len);
    const at = (u) => _e.copy(from).addScaledVector(_d, len * u);
    switch (v.kind) {
      case 'firefly_bolt':
        every(v, 0, 0.9, len, (u) => fx.motes(at(u), 1, { t, color: P.spark, speed: [0.1, 0.5], size: [0.008, 0.016], life: [0.22, 0.5], gravity: -0.2, drag: 2, cell: CELL.diamond, curve: CURVES.mote, twinkle: true, flow: 0.3 }));
        every(v, 1, 3.2, len, (u) => fx.sparks(at(u), _f.copy(_d).negate(), 1, { t, color: P.spark, speed: [1, 3], life: [0.08, 0.18], gravity: 3, drag: 3, cone: 0.9, width: 0.003, stretch: 0.02, maxLen: 0.12 }));
        break;
      case 'starlance_bolt':
        every(v, 0, 0.55, len, (u) => fx.motes(at(u), 1, { t, color: P.spark, speed: [0.15, 0.9], size: [0.006, 0.016], life: [0.35, 0.9], gravity: -0.05, drag: 2.2, cell: CELL.diamond, curve: CURVES.mote, twinkle: true, flow: 0.25 }));
        every(v, 1, 1.6, len, (u) => fx.motes(at(u), 1, { t, color: [P.glow[0] * 0.28, P.glow[1] * 0.28, P.glow[2] * 0.28], speed: [0.05, 0.25], size: [0.06, 0.1], shrink: 3.5, life: [0.45, 0.8], gravity: -0.1, drag: 1.5, cell: CELL.mist, curve: CURVES.trailMist, flow: 0.2 }));
        break;
      case 'hail_shard':
        every(v, 0, 2.4, len, (u) => fx.motes(at(u), 1, { t, color: [P.glow[0] * 0.3, P.glow[1] * 0.3, P.glow[2] * 0.3], speed: [0.05, 0.3], size: [0.035, 0.06], shrink: 3.5, life: [0.3, 0.5], gravity: 0.2, drag: 2, cell: CELL.mist, curve: CURVES.trailMist, flow: 0.15 }));
        every(v, 1, 2.0, len, (u) => fx.motes(at(u), 1, { t, color: [2.2, 3.4, 4.6], speed: [0.1, 0.5], size: [0.006, 0.012], life: [0.2, 0.4], gravity: 2, drag: 1, cell: CELL.diamond, curve: CURVES.mote, twinkle: true, flow: 0 }));
        break;
      case 'shockwave_orb':
        every(v, 0, 0.12, len, (u) => fx.motes(at(u), 1, { t, color: P.spark, speed: [0.2, 0.9], size: [0.008, 0.02], life: [0.4, 0.9], gravity: -0.15, drag: 2, cell: CELL.diamond, curve: CURVES.mote, twinkle: true, flow: 0.35 }));
        every(v, 1, 0.3, len, (u) => fx.sparks(at(u), fx.sphere(_f), 1, { t, color: R.chance(0.35) ? P.accent : P.spark, speed: [1.5, 3.5], life: [0.1, 0.22], gravity: 1, drag: 4, cone: 3.2, width: 0.004, stretch: 0.03, maxLen: 0.2 }));
        every(v, 2, 0.5, len, (u) => fx.motes(at(u), 1, { t, color: [P.glow[0] * 0.25, P.glow[1] * 0.25, P.glow[2] * 0.25], speed: [0.05, 0.2], size: [0.1, 0.16], shrink: 2.5, life: [0.35, 0.6], gravity: -0.1, drag: 1.5, cell: CELL.mist, curve: CURVES.trailMist, flow: 0.25 }));
        break;
      case 'mage_bolt':
        every(v, 0, 0.3, len, (u) => fx.motes(at(u), 1, { t, color: [P.glow[0] * 0.8, P.glow[1] * 0.8, P.glow[2] * 0.8], speed: [0.1, 0.45], size: [0.05, 0.1], life: [0.35, 0.65], gravity: -0.4, drag: 1.5, cell: CELL.wisp, curve: CURVES.wisp, flow: 0.6, freq: 1.6 }));
        every(v, 1, 0.75, len, (u) => fx.smoke(at(u), 1, { t, albedo: [0.12, 0.2, 0.08], speed: [0.05, 0.25], size0: [0.05, 0.08], size1: [0.22, 0.34], life: [0.6, 0.95], alpha: 0.5, gravity: -0.2, drag: 2, flow: 0.25, freq: 1.4 }));
        every(v, 2, 0.6, len, (u) => fx.motes(at(u), 1, { t, color: P.spark, speed: [0.2, 0.7], size: [0.008, 0.016], life: [0.3, 0.6], gravity: -0.2, cell: CELL.ember, curve: CURVES.ember, twinkle: true, flow: 0.4 }));
        break;
      case 'mage_orb':
        every(v, 0, 0.13, len, (u) => fx.flipbook(at(u), CELL.fire0, 0.14, 0.34, R.float(0.22, 0.34), [1.5, 1.05, 0.8], CURVES.fire, 0.25, t));
        every(v, 1, 0.18, len, (u) => fx.motes(at(u), 1, { t, color: [6, 2.2, 0.45], speed: [0.3, 1.2], size: [0.008, 0.018], life: [0.45, 0.9], gravity: 2.5, drag: 1.2, cell: CELL.ember, curve: CURVES.ember, twinkle: true, flow: 0.3 }));
        every(v, 2, 0.35, len, (u) => fx.smoke(at(u), 1, { t, albedo: [0.07, 0.065, 0.06], speed: [0.05, 0.3], size0: [0.1, 0.14], size1: [0.4, 0.6], life: [0.9, 1.4], alpha: 0.7, gravity: -0.35, drag: 1.6, flow: 0.25, freq: 1.0, curve: CURVES.smokeHot }));
        every(v, 3, 0.45, len, (u) => fx.motes(at(u), 1, { t, color: [P.accent[0] * 0.5, P.accent[1] * 0.5, P.accent[2] * 0.5], speed: [0.1, 0.5], size: [0.06, 0.1], life: [0.3, 0.55], gravity: -0.4, cell: CELL.wisp, curve: CURVES.wisp, flow: 0.5 }));
        break;
      case 'wraith_bolt':
        every(v, 0, 0.26, len, (u) => fx.motes(at(u), 1, { t, color: [0.7, 0.95, 1.4], speed: [0.1, 0.4], size: [0.07, 0.14], life: [0.5, 0.95], gravity: -0.45, drag: 1.4, cell: CELL.wisp, curve: CURVES.wisp, flow: 0.55, freq: 1.3 }));
        every(v, 1, 0.5, len, (u) => fx.motes(at(u), 1, { t, color: P.spark, speed: [0.1, 0.5], size: [0.006, 0.014], life: [0.4, 0.8], gravity: -0.2, cell: CELL.diamond, curve: CURVES.mote, twinkle: true, flow: 0.4 }));
        break;
      case 'sentinel_shard':
        every(v, 0, 0.45, len, (u) => fx.smoke(at(u), 1, { t, albedo: [0.13, 0.12, 0.11], speed: [0.05, 0.3], size0: [0.05, 0.08], size1: [0.25, 0.4], life: [0.7, 1.1], alpha: 0.6, gravity: -0.3, drag: 1.8, flow: 0.25, curve: CURVES.smokeHot }));
        every(v, 1, 0.35, len, (u) => fx.motes(at(u), 1, { t, color: [6, 2.1, 0.45], speed: [0.2, 0.8], size: [0.008, 0.016], life: [0.35, 0.7], gravity: 6, drag: 0.8, cell: CELL.ember, curve: CURVES.ember, flow: 0.1 }));
        break;
      default: break;
    }
    // starlance: lingering ion channel along the whole path (CPU-faded segments)
    if (v.C.linger) linger(v.lingerFrom, to, v.C.linger, t, v.P), v.lingerFrom.copy(to);
  }

  // ------------------------------------------------------------ lingering segments (starlance ion channel)
  const LMAX = 96;
  const lingers = [];
  for (let i = 0; i < LMAX; i++) lingers.push({ a: new THREE.Vector3(), b: new THREE.Vector3(), t0: -1, life: 0, c: [0, 0, 0] });
  let lHead = 0;
  function linger(a, b, life, t, P) {
    const len = a.distanceTo(b);
    if (len < 0.05) return;
    // split long segments so the fade can move along the channel
    const n = Math.min(6, Math.max(1, Math.ceil(len / 8)));
    for (let i = 0; i < n; i++) {
      const L = lingers[lHead]; lHead = (lHead + 1) % LMAX;
      L.a.lerpVectors(a, b, i / n); L.b.lerpVectors(a, b, (i + 1) / n);
      L.t0 = t; L.life = life; L.c[0] = P.trail[0]; L.c[1] = P.trail[1]; L.c[2] = P.trail[2];
    }
  }

  // ------------------------------------------------------------ dyn-pool writers
  function bill(t, pos, size, c, cell, o = {}) {
    const w = pools.dyn.begin(t - 1e-3);
    if (!w) return;
    w.posV(pos).life(1e5).size(size, size, o.rot ?? 0, 0).col(c[0], c[1], c[2], o.alpha ?? 1)
      .tex(cell, CURVES.flat, F.BILL | (o.velRot ? F.VEL_ROT : 0) | (o.twinkle ? F.TWINKLE : 0), o.seed ?? 0).extra(o.opaq ?? 0, 1, 0, o.near ?? Math.max(0.12, size * 1.6)); // big glows fade at the lens
    if (o.velRot) w.vel(o.velRot.x * 1e-3, o.velRot.y * 1e-3, o.velRot.z * 1e-3);
    if (o.aspect) w.tan(0, 0, 0, o.aspect);
  }
  function seg(t, a, b, ta, tb, wa, wb, ua, ub, aa, ab, c, cell, hot = 0, opaq = 0) {
    const w = pools.dyn.begin(t - 1e-3);
    if (!w) return;
    w.posV(a).vel(tb.x, tb.y, tb.z).life(1e5).size(ua, ub, aa, ab).col(c[0], c[1], c[2], 1)
      .tex(cell, CURVES.flat, F.SEGMENT, 0).axis(b.x, b.y, b.z, wb).tan(ta.x, ta.y, ta.z, wa).extra(opaq, 1, 0, hot);
  }
  /** Straight streak from the head back along -dir (clipped at the casting point). */
  function streak(v, t, len, width, c, cell, alphaMul, hot) {
    const L = Math.min(len, v.dist);
    if (L < 0.02) return;
    _p0.copy(v.head); _p1.copy(v.head).addScaledVector(v.dir, -L);
    // split into 2 segments: hot head, fading tail
    const m = _c.copy(v.head).addScaledVector(v.dir, -L * 0.25);
    seg(t, _p0, m, v.dir, v.dir, width, width * 0.8, 0, 0.25, alphaMul, alphaMul * 0.8, c, cell, hot);
    seg(t, m, _p1, v.dir, v.dir, width * 0.8, width * 0.15, 0.25, 1, alphaMul * 0.8, 0, c, cell, hot * 0.4);
  }
  /**
   * Ribbon through the head + history, at most `len` metres long.
   * helix: { r, k, w, phase } offsets every point around the path.
   */
  /** 0.15..1: history ribbons seen nearly end-on (incoming / outgoing along the
   *  view ray) stack their camera-facing segments into one over-bright blob, so
   *  they fade by the trail's projected length-to-width ratio. */
  function endOnFade(v, len, width) {
    const cam = ctx.render && ctx.render.camera;
    if (!cam) return 1;
    _f.subVectors(cam.position, v.head);
    const d = _f.length();
    if (d < 1e-4) return 0.15;
    const sinV = _f.cross(v.dir).length() / d;
    const proj = Math.min(len, v.dist) * sinV / Math.max(width, 1e-3);
    const x = Math.min(1, Math.max(0, (proj - 0.8) / 3.2));
    return 0.15 + 0.85 * x * x * (3 - 2 * x);
  }
  function ribbon(v, t, len, width, c, cell, alphaMul, hot, helix = null, opaq = 0) {
    let s = 0;
    alphaMul *= endOnFade(v, len, width + (helix ? helix.r * 2 : 0));
    const cam = ctx.render && ctx.render.camera;
    _q0.copy(v.head);                                   // previous raw point (head side)
    _p0.copy(v.head);                                   // previous drawn point
    if (helix) offsetHelix(v, _q0, 0, t, helix, _p0);
    _t0.copy(v.dir);
    for (let k = 0; k < v.hn; k++) {
      hist(v, k, _p1);
      const seglen = _q0.distanceTo(_p1);
      if (seglen < 1e-4) continue;
      _t1.subVectors(_q0, _p1).multiplyScalar(1 / seglen);
      let sEnd = s + seglen, clip = 1;
      if (sEnd > len) { clip = (len - s) / seglen; sEnd = len; }
      _u.copy(_q0).lerp(_p1, clip);                     // raw end point
      _q0.copy(_p1);
      if (helix) offsetHelix(v, _u, sEnd, t, helix, _s); else _s.copy(_u);
      const ua = s / len, ub = sEnd / len;
      // per-segment end-on fade: where the trail bends toward the camera its
      // camera-facing quads stack up into a bright knot
      let segF = 1;
      if (cam) {
        _e.copy(_p0).add(_s).multiplyScalar(0.5).sub(cam.position);
        const dd = _e.length();
        if (dd > 1e-4) {
          const sv = _e.cross(_t1).length() / dd;
          const x = Math.min(1, Math.max(0, (sv - 0.12) / 0.33));
          segF = 0.12 + 0.88 * x * x * (3 - 2 * x);
        }
      }
      const aa = Math.pow(1 - ua, 1.3) * alphaMul * segF, ab = Math.pow(1 - ub, 1.3) * alphaMul * segF;
      const wa = width * (1 - ua * 0.75), wb = width * (1 - ub * 0.75);
      seg(t, _p0, _s, _t0, _t1, wa, wb, ua, ub, aa, ab, c, cell, hot, opaq);
      _p0.copy(_s); _t0.copy(_t1);
      s = sEnd;
      if (s >= len - 1e-4) break;
    }
  }
  function offsetHelix(v, p, s, t, h, out) {
    // perpendicular frame around the flight direction
    _b.copy(Math.abs(v.dir.y) < 0.9 ? _f.set(0, 1, 0) : _f.set(1, 0, 0)).cross(v.dir).normalize();
    _c.crossVectors(v.dir, _b);
    const ph = s * h.k - t * h.w + h.phase;
    const r = h.r * Math.min(1, s * 4 + 0.15);
    return out.copy(p).addScaledVector(_b, Math.cos(ph) * r).addScaledVector(_c, Math.sin(ph) * r);
  }

  // ------------------------------------------------------------ per frame draw
  function frame(t) {
    let active = 0;
    // lingering ion channels
    for (const L of lingers) {
      if (L.t0 < 0) continue;
      const u = (t - L.t0) / L.life;
      if (u >= 1 || u < 0) { if (u >= 1) L.t0 = -1; continue; }
      const a = Math.pow(1 - u, 2) * 0.55;
      const wdt = 0.012 + 0.05 * u;
      _t0.subVectors(L.b, L.a).normalize();
      seg(t, L.a, L.b, _t0, _t0, wdt, wdt, 0.1, 0.9, a, a, L.c, CELL.ribSparkle, 0);
    }
    for (const v of all) {
      if (v.state === 0 || !v.started) continue;
      let fadeK = 1;
      if (v.state === 2) {
        const u = (t - v.dieT) / v.C.fade;
        if (u >= 1) { free(v); continue; }
        fadeK = 1 - u;
      }
      active++;
      draw(v, t, fadeK);
    }
    stats.active = active;
    stats.peak = Math.max(stats.peak, active);
  }

  function draw(v, t, k) {
    const P = v.P, C = v.C;
    const live = v.state === 1;
    const age = t - v.born;
    const pulse = 0.85 + 0.15 * Math.sin(t * 40 + v.seed * 50);
    const kk = k * k;
    switch (v.kind) {
      case 'firefly_bolt': {
        streak(v, t, C.streak, C.outerW, [P.glow[0] * 0.55, P.glow[1] * 0.55, P.glow[2] * 0.55], CELL.ribEnergy, kk, 0);
        streak(v, t, C.streak * 0.8, C.streakW, P.trail, CELL.ribEnergy, kk, 0.5);
        if (live) {
          bill(t, v.head, C.glow * pulse, P.glow, CELL.glow);
          bill(t, v.head, C.core, P.core, CELL.core);
          bill(t, v.head, C.star, [P.spark[0] * 0.35, P.spark[1] * 0.35, P.spark[2] * 0.35], CELL.star, { rot: t * 9 + v.seed * 6 });
        }
        break;
      }
      case 'starlance_bolt': {
        streak(v, t, C.streak, C.outerW, [P.glow[0] * 0.6, P.glow[1] * 0.6, P.glow[2] * 0.6], CELL.ribEnergy, kk, 0);
        streak(v, t, C.streak * 0.75, C.streakW, P.trail, CELL.ribEnergy, kk, 0.9);
        if (live) {
          bill(t, v.head, C.glow * pulse, P.glow, CELL.glow);
          bill(t, v.head, C.core, P.core, CELL.core);
          bill(t, v.head, C.star * 2.2, [P.glow[0] * 0.5, P.glow[1] * 0.5, P.glow[2] * 0.5], CELL.flare, { velRot: v.dir, aspect: 1 });
          bill(t, v.head, C.star, [P.spark[0] * 0.45, P.spark[1] * 0.45, P.spark[2] * 0.45], CELL.star, { rot: -t * 6 });
        }
        break;
      }
      case 'hail_shard': {
        streak(v, t, C.streak, C.outerW, [P.glow[0] * 0.5, P.glow[1] * 0.5, P.glow[2] * 0.5], CELL.ribFrost, kk, 0);
        streak(v, t, C.streak * 0.7, C.streakW, P.trail, CELL.ribEnergy, kk, 0.4);
        if (live) {
          bill(t, v.head, C.glow, P.glow, CELL.glow);
          bill(t, v.head, 0.05, [P.core[0] * 0.45, P.core[1] * 0.45, P.core[2] * 0.45], CELL.ice, { velRot: v.dir, aspect: 1.8, rot: Math.PI * 0.5 });
          bill(t, v.head, C.core, P.core, CELL.core);
        }
        break;
      }
      case 'shockwave_orb': {
        ribbon(v, t, C.ribbon, C.ribbonW * 2.2, [P.glow[0] * 0.45, P.glow[1] * 0.45, P.glow[2] * 0.45], CELL.ribEnergy, kk, 0);
        ribbon(v, t, C.ribbon * 0.8, C.ribbonW, P.trail, CELL.ribSparkle, kk, 0.15);
        const grow = Math.min(1, 0.25 + age / 0.25);
        if (v.shell) {
          const sh = v.shell;
          sh.mesh.position.copy(v.head);
          sh.mesh.rotation.set(age * 2.1 + v.seed * 6, age * 3.3, age * 1.2);
          sh.mesh.scale.setScalar(C.shell * (0.4 + 0.6 * grow) * (live ? 1 : 1 + (1 - k) * 0.8));
          sh.U.uSpin.value = age * 0.35;
          sh.U.uTime.value = t;
          sh.U.uAlpha.value = kk * (0.9 + 0.1 * pulse);
        }
        bill(t, v.head, C.glow * pulse * grow, [P.glow[0] * 0.26, P.glow[1] * 0.26, P.glow[2] * 0.26], CELL.glow, { alpha: kk, near: 0.8 });
        bill(t, v.head, C.glow * 2.4 * grow, [P.glow[0] * 0.07, P.glow[1] * 0.07, P.glow[2] * 0.07], CELL.glow, { alpha: kk, near: 1.5 });
        if (live) {
          bill(t, v.head, C.core * 0.7, [P.core[0] * 0.3, P.core[1] * 0.3, P.core[2] * 0.3], CELL.core);
          for (let i = 0; i < 3; i++) {
            const a = age * 5.5 + (i / 3) * Math.PI * 2;
            _a.set(Math.cos(a), Math.sin(a * 0.7 + i) * 0.5, Math.sin(a)).normalize().multiplyScalar(0.33).add(v.head);
            bill(t, _a, 0.065, [P.accent[0] * 0.45, P.accent[1] * 0.45, P.accent[2] * 0.45], CELL.glyph0 + ((i * 2 + v.id) % 5), { rot: -a });
          }
        }
        break;
      }
      case 'mage_bolt': {
        ribbon(v, t, C.ribbon, C.ribbonW * 2.4, [0.05, 0.09, 0.035], CELL.ribSmoke, kk * 0.6, 0, null, 1);
        ribbon(v, t, C.ribbon, C.ribbonW, P.trail, CELL.ribEnergy, kk, 0.3);
        if (live) {
          bill(t, v.head, C.glow * pulse, P.glow, CELL.glow);
          bill(t, v.head, C.core, P.core, CELL.core);
          bill(t, v.head, C.core * 2.6, [P.glow[0] * 0.5, P.glow[1] * 0.5, P.glow[2] * 0.5], CELL.mist, { rot: -t * 3 + v.seed * 6 });
          bill(t, v.head, C.glow * 2.2, [P.glow[0] * 0.1, P.glow[1] * 0.1, P.glow[2] * 0.1], CELL.glow);
        }
        break;
      }
      case 'mage_orb': {
        ribbon(v, t, C.ribbon, C.ribbonW, [P.trail[0] * 0.7, P.trail[1] * 0.7, P.trail[2] * 0.7], CELL.ribFire, kk, 0.2);
        bill(t, v.head, C.glow * pulse, P.glow, CELL.glow, { alpha: kk });
        if (live) {
          bill(t, v.head, 0.28, [1.4, 1.0, 0.8], CELL.fire0 + (Math.floor(age * 24 + v.seed * 8) % 8), { rot: v.seed * 6 });
          bill(t, v.head, C.core, P.core, CELL.core);
          for (let i = 0; i < 2; i++) {
            const a = age * 7 + i * Math.PI;
            _a.set(Math.cos(a) * 0.2, Math.sin(a * 1.3) * 0.08, Math.sin(a) * 0.2).add(v.head);
            bill(t, _a, 0.06, [P.accent[0] * 0.6, P.accent[1] * 0.6, P.accent[2] * 0.6], CELL.wisp, { rot: a });
          }
        }
        break;
      }
      case 'wraith_bolt': {
        ribbon(v, t, C.ribbon, C.ribbonW * 3, [P.glow[0] * 0.35, P.glow[1] * 0.35, P.glow[2] * 0.35], CELL.ribSpectral, kk, 0);
        ribbon(v, t, C.ribbon, C.ribbonW, P.trail, CELL.ribSpectral, kk, 0.25, { r: 0.09, k: 7, w: 9, phase: 0 });
        ribbon(v, t, C.ribbon, C.ribbonW, P.trail, CELL.ribSpectral, kk, 0.25, { r: 0.09, k: 7, w: 9, phase: Math.PI });
        if (live) {
          bill(t, v.head, C.glow * pulse, P.glow, CELL.glow);
          bill(t, v.head, C.core, P.core, CELL.core);
          bill(t, v.head, C.star * 1.3, [P.glow[0] * 0.8, P.glow[1] * 0.8, P.glow[2] * 0.8], CELL.wisp, { rot: t * 2 + v.seed * 6 });
        }
        break;
      }
      case 'sentinel_shard': {
        ribbon(v, t, C.ribbon * 1.2, C.ribbonW * 2.2, [0.05, 0.045, 0.04], CELL.ribSmoke, kk * 0.55, 0, null, 1);
        ribbon(v, t, C.ribbon, C.ribbonW, P.trail, CELL.ribFire, kk, 0.35);
        if (live) {
          bill(t, v.head, C.glow * pulse, P.glow, CELL.glow);
          const w = pools.chunk.begin(t - 1e-3);
          if (w) {
            const L = fx.lightProbe(v.head, [0.3, 0.27, 0.25]);
            w.posV(v.head).life(1e5).size(C.core, C.core, age * 14 + v.seed * 6, 0).col(L.amb[0], L.amb[1], L.amb[2], 1)
              .tex(0, CURVES.chunkHot, 0, v.seed).axis(L.dir.x, L.dir.y, L.dir.z, 1.4).tan(L.key[0], L.key[1], L.key[2], 0.8).extra(1, 1, 0, 1.6);
          }
          bill(t, v.head, C.core * 1.4, [P.core[0] * 0.35, P.core[1] * 0.35, P.core[2] * 0.35], CELL.core);
        }
        break;
      }
      default:
        if (live) { bill(t, v.head, C.glow, P.glow, CELL.glow); bill(t, v.head, C.core, P.core, CELL.core); }
    }
  }

  function clear() {
    for (const v of all) if (v.state !== 0) free(v);
    for (const L of lingers) L.t0 = -1;
  }

  return { create, frame, clear, stats, all, KINDS: Object.keys(K) };
}
