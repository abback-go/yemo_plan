// OWNER: duel/fx. What the statue throws: the arc of his sword, the floor under his charge, the stones he sends,
// and the light that gets out of him at the end. Lava orange and dark dust, never the thin silver of the player.
// Read from duel.foe.anchors / shards every tick and from DEV.FOE; nothing here is ever a judgement.
import { V, UP, PALE, WHITE, EMBER, LAVA, clamp, smooth, mul, mixc } from './kit.js';
import { ATTACKS } from '../foe/tuning.js';
import { KIND, MARK } from './shaders.js';

const ARC = 0.11;                            // s a piece of his arc hangs
const N = 30;
const SWING = [5.5, 13];                     // m/s of his point against his own body: arc begins / is full
const MOLTEN = [1, 0.27, 0.045];             // deeper than LAVA: bright enough to glow it still must not turn to gold
const LENS = 0.5;                            // m in front of the eye his arc ends
const TAIL = 9;                              // points of a stone's tail
const DRAG = 0.34;                           // s the line his point draws on the floor glows

export function createFoeFx(K) {
  const { ctx, duel, rng, pop, star, flash, dust, sparks, lights } = K, eye = K.eye;
  const A = () => duel.foe && duel.foe.anchors;
  const S = [];                              // arc samples, oldest first: { t, a, b, w, p }
  const trails = [];                         // per stone: { on, pts, age }
  const line = [];                           // where his point touched the floor
  let t = 0, has = false, step = 0, wide = 0.6, until = -1, seed = 3, grind = 0, prevLine = null;
  const pa = V(), pb = V(), pe = V(), way = V(0, -1, 0), _a = V(), _b = V(), _c = V(), _v = V(), H = V();
  const heading = () => { const e = duel.foe.enemy; return H.set(-Math.sin(e.yaw), 0, -Math.cos(e.yaw)); };
  const speedOf = (e) => (e && e.velocity ? Math.hypot(e.velocity.x, e.velocity.z) : 0);
  const st = { speed: 0, arcs: 0, next: 0, run: false };

  // ------------------------------------------------------------------ announcements
  function event(e) {
    const E = duel.foe && duel.foe.enemy; if (!E) return;
    if (e.phase === 'strike' && (e.attack === 'combo' || e.attack === 'dash')) {
      // the last blow of the string and the cut out of the dash come with the whole blade, the first two with its outer half
      until = t + 0.06; wide = e.attack === 'dash' ? 0.85 : e.index === 2 ? 1 : 0.62; seed = rng.next() * 60;
      const at = e.attack === 'combo' ? ATTACKS.combo.at : []; st.next = t + (e.index + 1 < at.length ? at[e.index + 1] - at[e.index] : 9);
    } else if (e.phase === 'tell') st.next = e.attack === 'combo' ? t + e.duration : t + 9;
    else if (e.phase === 'launch') { st.next = t + 0.5; st.run = true; launch(E); }
    else if (e.phase === 'footfall') footfall(E, e);
    else if (e.phase === 'death') death(E, e);
  }

  /** The dash leaves the ground: paving is thrown back from the foot he pushed with. */
  function launch(E) {
    K.readCam();
    const h = heading().clone(), at = V(E.position.x, K.floorY + 0.1, E.position.z).addScaledVector(h, -0.45), back = V().copy(h).multiplyScalar(-1).addScaledVector(UP, 0.55).normalize();
    K.stone(at, back, 16, { size: [0.015, 0.085], speed: [2.5, 7], cone: 0.62, spread: 0.16, hot: 0.25, life: 1.5 });
    sparks.spawn(at, back, 18, { cone: 0.7, speed: [3, 9], life: [0.25, 0.6], width: 0.006, color: mul(EMBER, 11), end: mul(EMBER, 2.2), floor: K.floorY, pre: 0.03, drag: 1.6 });
    const X = V().crossVectors(h, UP);
    for (let i = 0; i < 7; i++) dust(at.clone().addScaledVector(X, rng.float(-0.35, 0.35)), 1, V().copy(h).multiplyScalar(-1).addScaledVector(X, (i / 6 - 0.5) * 3.4 + rng.float(-0.2, 0.2)).addScaledVector(UP, 0.32).normalize(), { low: true, albedo: PALE, speed: [2.2, 5.2], cone: 0.3, size0: [0.24, 0.36], size1: [0.85, 1.4], life: [0.5, 0.95], alpha: 0.9, drag: 3 });
    K.last.foeLaunch = { tick: ctx.time.tick };
  }

  /** Each step of the charge breaks the paving; a walking step only stirs what lies on it. */
  function footfall(E, e) {
    const v = speedOf(E), run = duel.foe.attack === 'dash' && v > 5, k = run ? 1 : 0.22 * clamp(e.level || 0.4, 0, 1), at = V(e.position.x, K.floorY + 0.1, e.position.z), h = heading().clone();
    if (!run) { dust(at, 1, V(rng.float(-1, 1), 0.3, rng.float(-1, 1)).normalize(), { low: true, albedo: [0.4, 0.37, 0.34], speed: [0.3, 0.8], cone: 0.8, size0: [0.05, 0.08], size1: [0.2, 0.32], life: [0.35, 0.6], alpha: 0.2 + 0.2 * k }); return; }
    const back = V().copy(h).multiplyScalar(-0.8).addScaledVector(UP, 0.7).normalize();
    K.stone(at, back, 5, { size: [0.012, 0.05], speed: [1.8, 4.6], cone: 0.7, spread: 0.1, hot: 0.2, life: 1.1 });
    sparks.spawn(at, back, 6, { cone: 0.9, speed: [2, 6], life: [0.2, 0.45], width: 0.005, color: mul(EMBER, 10), end: mul(EMBER, 2), floor: K.floorY, pre: 0.02, drag: 1.6 });
    for (let i = 0; i < 5; i++) { const g = (i - 2) * 0.72 + rng.float(-0.15, 0.15);      // to both sides as well: coming straight on, his body hides what is behind him
      dust(at, 1, V(-h.x * Math.cos(g) - h.z * Math.sin(g), 0.28, -h.z * Math.cos(g) + h.x * Math.sin(g)).normalize(), { low: true, albedo: PALE, speed: [1.4, 3.2], cone: 0.3, size0: [0.18, 0.28], size1: [0.6, 1.0], life: [0.45, 0.8], alpha: 0.85, drag: 3.2 }); }
    K.last.foeStep = { tick: ctx.time.tick };
    // two tonnes at a run: the head of whoever stands within five metres feels it
    const d = at.distanceTo(ctx.player.position), cam = duel.motion && duel.motion.camera;
    if (d < 5 && cam && cam.kick) cam.kick({ pitch: -0.3 * (1 - 0.5 * d / 5), y: -0.008 });
  }

  /** Before he falls apart the fire runs out from the chest through every joint. */
  function death(E, e) {
    const an = A(), core = an.core.clone(), parts = [];
    const vol = duel.foe.bodyVolumes ? duel.foe.bodyVolumes() : [];
    for (const v of vol) for (const u of v.name === 'chest' || v.name === 'spine' ? [0.2, 0.55, 0.9] : [0.3, 0.75]) parts.push({ v, u });
    let max = 0.1; for (const p of parts) { p.d = _a.lerpVectors(p.v.a, p.v.b, p.u).distanceTo(core); max = Math.max(max, p.d); }
    for (const p of parts) p.at = 0.02 + 0.26 * (p.d / max);
    pop(0.36, (u, age) => {
      for (const p of parts) {
        if (p.done || age < p.at) continue; p.done = true;
        const c = _a.lerpVectors(p.v.a, p.v.b, p.u), n = _b.subVectors(eye, c).setY(0).normalize().clone(), r = p.v.rx || 0.12;
        K.marks.add({ kind: MARK.CRATER, at: c.clone().addScaledVector(n, r * 0.9), normal: n, along: V(rng.float(-1, 1), rng.float(-1, 1), rng.float(-1, 1)).normalize(), half: 0.16 + 0.14 * rng.next(), wide: 0.16 + 0.12 * rng.next(), tint: mixc(EMBER, LAVA, 0.6), t: ctx.time.t, seed: rng.next(), actor: E, part: p.v.part, cover: 0.6, heat: 0.7, depth: r + 0.12 });
      }
    }, { clock: 'mix' });
    K.last.foeDeath = { tick: ctx.time.tick };
  }

  /** What burned inside the stone gets out: splinters of light through the opening shell, blocks thrown wide, embers after them. No round ball of glow. */
  function shatter(e) {
    K.readCam();
    const P = e.position, D = V().copy(e.direction).setY(0).normalize(), s = clamp(e.strength ?? 0.6, 0.2, 1), hot = mixc(EMBER, WHITE, 0.35), rays = [];
    for (let i = 0; i < 16; i++) {
      const a = (i + rng.float(-0.3, 0.3)) * 0.571, up = rng.float(-0.35, 1.1), r = V(Math.cos(a), up, Math.sin(a)).normalize().addScaledVector(D, 0.25).normalize();
      rays.push({ d: r, len: rng.float(0.8, 2.1) * (0.8 + 0.5 * s), w: rng.float(0.014, 0.04), t: rng.float(0, 0.05), life: rng.float(0.14, 0.3) });
    }
    const a = V(), b = V(), col = mul(hot, 6);
    pop(0.36, (u, age) => {
      for (const l of rays) {
        const x = (age - l.t) / l.life; if (x <= 0 || x >= 1) continue;
        const out = 1 - (1 - x) * (1 - x) * (1 - x), k = (1 - x) * (1 - x) * flash();
        a.copy(P).addScaledVector(l.d, 0.22 + l.len * 0.75 * out * x); b.copy(P).addScaledVector(l.d, 0.22 + l.len * out);
        K.world.seg(a, b, l.w * (1 - 0.5 * x), l.w * 0.15, KIND.BEAM, col, k, k * 0.4, 0.5, 1, 0.2);
      }
    }, { clock: 'mix' });
    star(V().copy(P).addScaledVector(UP, 0.1), D, 0.6 + 0.2 * s, mul(hot, 2.2), 0.9, 0.08, 1);
    const fly = V().copy(D).multiplyScalar(0.7).addScaledVector(UP, 0.7).normalize();
    sparks.spawn(P, fly, Math.round(54 + 40 * s), { cone: 1.35, ring: 0.2, speed: [3, 10 + 5 * s], life: [0.4, 1.3], width: 0.007, color: mul(EMBER, 12), end: mul(EMBER, 2), floor: K.floorY, pre: 0.04, drag: 1.3 });
    // big blocks go wide on every side, each its own way; grit follows
    for (let i = 0; i < 11; i++) {
      const g = (i + rng.float(-0.25, 0.25)) * 0.571, r = V(Math.cos(g), rng.float(0.35, 1.1), Math.sin(g)).addScaledVector(D, 0.35).normalize();
      K.stone(P.clone().addScaledVector(r, 0.18), r, 1, { size: [0.07, 0.10 + 0.075 * rng.next()], speed: [3.4, 5.6 + 1.6 * s], cone: 0.1, spread: 0.04, hot: 0.55, life: 2.0 });
    }
    K.stone(P, fly, Math.round(18 + 12 * s), { size: [0.01, 0.06], speed: [2, 6 + 3 * s], cone: 1.2, spread: 0.35, hot: 0.5, life: 1.6 });
    for (let i = 0; i < 8; i++) { const g = i * 0.785 + rng.float(-0.3, 0.3); dust(P.clone(), 1, V(Math.cos(g), 0.15, Math.sin(g)).normalize(), { albedo: [0.36, 0.335, 0.31], speed: [1.6, 4.2], cone: 0.4, size0: [0.12, 0.2], size1: [0.55, 0.95], life: [0.5, 1.0], alpha: 0.42, drag: 3 }); }
    lights.flash(V().copy(P).addScaledVector(K.camB, 1.0).addScaledVector(UP, 0.75), [1, 0.42, 0.13], 4.2 * flash(), 9, 0.02, 0.12);
    K.last.shatter = { tick: ctx.time.tick };
  }

  // ------------------------------------------------------------------ per tick: samples
  function tick(dtA, dt) {
    const E = duel.foe && duel.foe.enemy, an = A(), T = Math.max(dtA, dt * 0.45);
    t += T;
    if (!E || !an || E.alive === false) { has = false; S.length = 0; line.length = 0; return; }
    if (has && dtA > 0.002) {
      const v = _v.subVectors(an.tip, pb).sub(_a.subVectors(E.position, pe)).length() / dtA, att = duel.foe.attack; st.speed = v;
      const on = (att === 'combo' || att === 'dash') && v < 80 ? smooth(SWING[0], SWING[1], v) * Math.max(1 - smooth(until - 0.035, until, t), armed()) : t < until ? smooth(SWING[0], SWING[1], v) : 0;
      if (on > 0 || (S.length && S[S.length - 1].w > 0)) { S.push({ t, a: an.blade.clone(), b: an.tip.clone(), w: on, p: wide }); if (S.length > N) S.shift(); st.arcs++; }
      drag(E, an, dtA);
      // the charge ends when the ground between them does: he brakes at 3.9 m, the blade comes round a tenth of a second later
      if (st.run && att !== 'dash') st.run = false;
      if (st.run) { const d = Math.hypot(ctx.player.position.x - E.position.x, ctx.player.position.z - E.position.z), sp = speedOf(E); if (d > 3.9 && sp > 4) st.next = t + 0.1 + (d - 3.9) / sp; else { st.next = Math.min(st.next, t + 0.1); st.run = false; } }
    }
    // a perfect parry slows him down, not the light he left behind: what hangs goes out by the wall clock, or the arc would stand over the whole answer
    if (duel.clock.slowing && !duel.clock.stopping && dt > T) for (const s of S) s.t -= dt - T;
    while (S.length && t - S[0].t > ARC * 1.3) S.shift();
    while (line.length && t - line[0].t > DRAG) line.shift();
    if (has && dtA > 0.002) { _a.subVectors(an.tip, pb).addScaledVector(_b.subVectors(an.blade, pa), 0.6); if (_a.lengthSq() > 1e-6) way.lerp(_a.multiplyScalar(1 / dtA), 0.5); }
    pa.copy(an.blade); pb.copy(an.tip); pe.copy(E.position); has = true;
    stones(T);
  }
  /** Before the blow can land the arc is only a thread, it swells as the blade comes round: the raise must not look like the cut. */
  const armed = () => 0.03 + 0.97 * smooth(st.next - 0.09, st.next - 0.02, t);
  /** His point trails over the paving during the charge: a line of fire on the floor and what it chips off. */
  function drag(E, an, dtA) {
    const h = an.tip.y - K.floorY, charge = duel.foe.attack === 'dash' && speedOf(E) > 4, run = charge && h < 0.55;
    // carried high the blade still sheds what glows on it: a line of falling embers marks the way he came
    if (charge && !run && (grind += dtA * 120) >= 2) { grind = 0; sparks.spawn(an.tip, _v.set(rng.float(-0.4, 0.4), -0.2, rng.float(-0.4, 0.4)).normalize().clone(), 2, { cone: 0.9, speed: [0.4, 1.8], life: [0.35, 0.8], width: 0.0075, color: mul(LAVA, 9), end: mul(EMBER, 2.6), floor: K.floorY, pre: 0.01, gravity: 7, drag: 0.8 }); }
    if (!run) { prevLine = null; return; }
    const at = V(an.tip.x, K.floorY + 0.015, an.tip.z);
    if (!prevLine || prevLine.distanceTo(at) > 0.09) { line.push({ t, p: at, cut: !prevLine }); if (line.length > 40) line.shift(); prevLine = at; }
    grind += dtA * 120;
    if (grind >= 2) {
      grind = 0; const back = heading().clone().multiplyScalar(-1).addScaledVector(UP, 0.55).normalize();
      sparks.spawn(at, back, 3, { cone: 0.55, speed: [2.5, 8], life: [0.16, 0.42], width: 0.0055, color: mul(LAVA, 9), end: mul(EMBER, 2.2), floor: K.floorY, pre: 0.02, drag: 1.8 });
    }
  }
  /** The stones he throws: where each has been, and embers shed on the way. */
  function stones(T) {
    const list = duel.foe.shards && duel.foe.shards.list; if (!list) return;
    step++;
    for (const s of list) {
      const r = trails[s.i] || (trails[s.i] = { pts: [], age: 9, on: false, at: V(), way: V() }), fly = s.state === 'fly';
      if (fly && !r.on) { r.pts.length = 0; r.age = 0; }
      r.on = fly; r.age += T;
      if (!fly) { r.pts.splice(0, 4); continue; }
      r.at.copy(s.position); r.way.copy(s.vel).normalize();
      if (T > 0.003) { r.pts.push({ p: s.position.clone(), t }); if (r.pts.length > 18) r.pts.shift(); }
      if (step % 2 === s.i % 2 && T > 0.003) sparks.spawn(s.position, V().copy(r.way).multiplyScalar(-0.35).addScaledVector(UP, 0.3).add(V(rng.float(-1, 1), rng.float(-0.4, 1), rng.float(-1, 1)).multiplyScalar(0.55)).normalize(), 1, { cone: 0.5, speed: [0.6, 2.4], life: [0.22, 0.5], width: 0.007, color: mul(LAVA, 8), end: mul(EMBER, 2), floor: K.floorY, pre: 0.01, gravity: 3, drag: 1.5 });
      if (step % 8 === s.i * 2 && T > 0.003) dust(s.position, 1, V().copy(r.way).multiplyScalar(-1), { albedo: [0.32, 0.29, 0.27], speed: [0.2, 0.8], cone: 1, size0: [0.05, 0.09], size1: [0.18, 0.3], life: [0.25, 0.45], alpha: 0.3 });
    }
  }

  /** Way his blade is going, taken between grip and point (unit, world). */
  function travel(out) { return out.copy(way).normalize(); }

  // ------------------------------------------------------------------ per frame
  const cut = [], _p0 = V(), _q0 = V();
  const slot = (i) => cut[i] || (cut[i] = { a: V(), lo: V(), hi: V(), k: 0, w: 0, age: 0 });
  /** Both ends of one cut through the arc: from his guard to his point, or to where the blade comes within half a metre of the lens. */
  function reach(r, along) {
    const z0 = -_c.subVectors(r.a, eye).dot(K.camB), dz = -along.dot(K.camB), v = z0 + dz * 1.03 < LENS && dz < 0 ? (LENS - z0) / dz : 1.03;
    r.k = z0 > LENS * 1.3 ? r.w * smooth(0.2, 0.42, v) : 0;
    r.lo.copy(r.a).addScaledVector(along, Math.min(0.08, v * 0.3)); r.hi.copy(r.a).addScaledVector(along, Math.max(0.05, v));
  }
  function draw() {
    const F = 0.3 + 0.7 * flash(), W = K.world;
    // ---- the arc of his sword
    // A blow that comes at the lens leaves the picture point first: what is drawn ends where the blade passes in front of the eye, so its edge crosses the picture instead of leaving it
    for (let i = S.length - 1; i > 0; i--) {
      const p = S[i - 1], q = S[i]; if ((t - q.t) >= ARC || (p.w <= 0.01 && q.w <= 0.01)) continue;
      _p0.subVectors(p.b, p.a); _q0.subVectors(q.b, q.a);
      const lp = _p0.length(), lq = _q0.length(), turn = Math.acos(clamp(_p0.dot(_q0) / (lp * lq), -1, 1)), n = Math.min(6, 1 + Math.floor(turn / 0.16));
      // seen along its own plane the sheet lies over itself many times: thinner there, so it stays orange
      _c.subVectors(q.b, p.b); const side = _b.crossVectors(_p0, _c).length() > 1e-6 ? Math.abs(_b.normalize().dot(_c.addVectors(p.a, p.b).multiplyScalar(0.5).sub(eye).normalize())) : 1, lean = 0.3 + 0.7 * smooth(0.05, 0.45, side);
      let was = null;
      for (let j = 0; j <= n; j++) {
        const m = j / n, r = slot(i * 8 + j);
        r.a.lerpVectors(p.a, q.a, m); _v.copy(_p0).multiplyScalar(1 / lp).lerp(_c.copy(_q0).multiplyScalar(1 / lq), m).normalize().multiplyScalar(lp + (lq - lp) * m);
        r.age = Math.min(1, (t - (p.t + (q.t - p.t) * m)) / ARC); r.w = (p.w + (q.w - p.w) * m) * lean;
        reach(r, _v);
        if (was && (was.k > 0.004 || r.k > 0.004)) W.quad(r.lo, r.hi, was.hi, was.lo, KIND.STONE, mul(MOLTEN, 3.4 * F), r.k, r.k, was.k, was.k, r.age, 0.08, r.age, 1.03, was.age, 1.03, was.age, 0.08, q.p, seed, 0.06);
        was = r;
      }
    }
    // ---- the line on the floor
    for (let i = 1; i < line.length; i++) {
      const p = line[i - 1], q = line[i]; if (q.cut) continue;
      const kp = 1 - (t - p.t) / DRAG, kq = 1 - (t - q.t) / DRAG; if (kq <= 0) continue;
      W.seg(p.p, q.p, 0.03, 0.03, KIND.BEAM, mul(LAVA, 3.4 * F), Math.max(0, kp) ** 1.5, kq ** 1.5, 0, 1, 0.35);
    }
    // ---- his stones on their way: a coal with a comet's tail. Coming straight at the eye a tail hides behind its head, so it lifts off as it ages
    const list = duel.foe && duel.foe.shards && duel.foe.shards.list;
    for (const r of trails) {
      if (!r || !r.pts.length) continue;
      const s = list[trails.indexOf(r)], head = r.on ? s.position : r.pts[r.pts.length - 1].p, d = head.distanceTo(eye), px = Math.max(0.055, d * 0.0125), n = Math.min(TAIL, r.pts.length), open = smooth(0, 0.03, r.age);
      r.size = 2 * Math.min(px * 3.0, 0.32) * 0.62 / (d * 2 * Math.tan(ctx.render.camera.fov * Math.PI / 360)) * 720;      // what the glowing head measures on a picture 720 high
      const pts = r.line || (r.line = Array.from({ length: TAIL }, () => V())), up = r.up || (r.up = V()); up.set((s.i - 1) * 0.55, 1, 0).applyQuaternion(ctx.render.camera.quaternion).setLength(1);
      for (let j = 0; j < n; j++) { const p = r.pts[r.pts.length - n + Math.floor(j * 1)], a = t - p.t; pts[j].copy(p.p).addScaledVector(up, 2.6 * a * smooth(0, 0.05, a) * clamp(d / 6, 0.25, 1)); }
      // orange all along: a white core would make it one of the player's lines
      const wd = (j) => 0.0125 * pts[j].distanceTo(eye) * (0.2 + 0.8 * (j / (n - 1))), kd = (j) => open * smooth(0.25, 0.8, pts[j].distanceTo(eye));
      for (let j = 1; j < n; j++) W.seg(pts[j - 1], pts[j], wd(j - 1), wd(j), KIND.SPARK, mul(MOLTEN, 5 * F), kd(j - 1), kd(j), (j - 0.6) / n, (j + 0.4) / n, 0.9);
      if (r.on) {
        const k = open * smooth(0.3, 0.9, d) * F, h = Math.min(px * 3.0, 0.32);
        W.bill(_a.copy(head).addScaledVector(r.way, 0.09), h, h, null, KIND.GLOW, mul(MOLTEN, 2.8), 0.7 * k); W.bill(_a, h * 1.25, h * 0.8, r.up, KIND.STAR, mul(LAVA, 3.4), 0.8 * k, 0.2, s.i * 7);
      }
    }
  }
  return {
    event, shatter, travel, tick, draw, samples: S, trails, state: st,
    clear() { S.length = line.length = 0; trails.length = 0; has = false; until = -1; prevLine = null; },
  };
}
