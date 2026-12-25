// OWNER: duel/foe. The four attacks and the reactions as timelines on body.js: which clip, which
// steps, when the heat runs up the blade, when a blow can land. Every blow is swept with the very
// segment of stone that is on screen and offered to combat once (index.js: offer).
//
// Announcements (DEV.FOE): 'tell' on the first tick, 'strike' (index i) on the tick a blow can first
// land, 'end' when the last one is over or the attack was broken off (cut: true).
import * as THREE from 'three';
import { clamp, lerp, smoothstep, wrapA } from '../../ai/kit/rig.js';
import { ATTACKS, FOE } from './tuning.js';
import { DASH_TELL, DASH_SLASH, DASH_PARRIED, STRING, PARRIED, SHARDS, BEAM, RECOIL, REEL, SPEARED, STAGGER, COLLAPSE, chargePose } from './anims.js';
import { CH } from './pose.js';
import { sweepCapsule } from './shards.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const GUARD_L = { r: -0.27, f: 0.42, yaw: 0.06 }, GUARD_R = { r: 0.31, f: -0.1, yaw: -0.6 };
const WIDE = [{ r: -0.42, f: 0.2, yaw: 0.35 }, { r: 0.46, f: -0.04, yaw: -0.6 }];
const HEAT = new THREE.Color(1, 0.4, 0.1);

/** B: { ctx, duel, e, body, skin, beam, shards, blade: {a,b,pa,pb}, sockets, emit, offer, rng } */
export function createAttacks(B) {
  const { ctx, body, skin, beam, shards, emit } = B;
  const P = () => ctx.player;
  const S = { id: null, t: 0, i: 0, offered: [], open: -1, swing: null, light: null, aimYaw: 0, aimPitch: 0, packet: 0, raked: false, glow: 0, coolT: 9, coolFrom: 0, contact: null, fly: 0, beaten: -1 };
  const dist = () => Math.hypot(P().position.x - B.e.position.x, P().position.z - B.e.position.z);
  const heading = () => V(-Math.sin(B.e.yaw), 0, -Math.cos(B.e.yaw));

  /** He has the player before him (footwork toward someone behind his back would carry him the wrong way). */
  const facing = () => { const h = heading(), p = P().position, e = B.e.position; return (p.x - e.x) * h.x + (p.z - e.z) * h.z > 0.4 * dist(); };

  // ------------------------------------------------------------------ the light that travels up the blade
  function light(pos, k) {
    const L = ctx.lighting;
    if (!L || !L.flash) return;
    if (k <= 0) { if (S.light) { S.light.userData.ttl = 0.12; S.light.userData.life = 0.12; S.light.userData.age = 0; S.light = null; } return; }
    if (!S.light) S.light = L.flash(pos, HEAT, k, 7, 1e9);
    S.light.position.copy(pos); S.light.userData.peak = k;
  }
  /** Heat front on the sword arm: s 0 shoulder .. 1 tip. */
  const front = (s, gain) => skin.front(0, s, gain);

  function tell(id, ms) { S.id = id; S.t = 0; S.i = 0; S.open = -1; S.offered.length = 0; S.contact = null; S.coolT = 9; S.beaten = -1; emit('tell', { attack: id, duration: ms, level: 1 }); }
  function strike(i, dur, amount, extra) { S.i = i; emit('strike', { attack: S.id, duration: dur, level: clamp(amount / 26, 0.3, 1), index: i, position: B.blade.b.clone(), ...extra }); }
  /** The threat is over: the rest is recovery. */
  function over(cut = false, rest = 0) {
    if (!S.id) return;
    const id = S.id;
    S.id = null; S.open = -1; S.swing = null;
    S.coolT = 0; S.coolFrom = S.glow; S.coolId = id;
    beam.stop(); shards.drop(); light(null, 0);
    emit('end', { attack: id, duration: rest, level: 0, cut });
    if (!cut) B.brain.onAttackEnd();
  }

  // ------------------------------------------------------------------ melee: a window during which the stone itself can hit
  function swing(i, amount, window, tangential) { S.open = 0; S.swing = { i, amount, window, tan: tangential, done: false }; strike(i, window, amount); }
  function sweep(dt) {
    const w = S.swing;
    if (!w || w.done) return;
    const p = P(), b = B.blade, N = 6;
    S.open += dt;
    let best = null;
    for (let k = 1; k <= N && !best; k++) {
      const u = k / N, a = V().lerpVectors(b.pa, b.a, u), t = V().lerpVectors(b.pb, b.b, u), d = t.clone().sub(a), len = d.length(); d.multiplyScalar(1 / len);
      const at = sweepCapsule(a, d, len, p.position, p.radius, p.position.y + p.height - p.radius, 0.09);
      if (at >= 0) best = a.addScaledVector(d, at);
    }
    if (best) {
      w.done = true; S.contact = best.clone();
      const to = V().subVectors(p.position, B.e.position).setY(0).normalize(), vel = V().subVectors(b.b, b.pb).normalize();
      const dir = to.multiplyScalar(0.85).addScaledVector(vel, 0.45).normalize();
      B.offer({ attack: S.id, index: w.i, source: 'melee', amount: w.amount, position: best, direction: dir, attacker: B.e });
    }
    if (S.open >= w.window) S.swing = null;
  }

  /** The point of the turned blade drags across the paving: no blow, a line of grit and sparks. */
  function scrape(n) {
    const p = B.blade.b.clone().setY(B.e.position.y + 0.02), d = V().subVectors(B.blade.b, B.blade.pb).setY(0);
    if (d.lengthSq() < 1e-8) d.copy(heading()); d.normalize();
    if (ctx.vfx && ctx.vfx.spawn) ctx.vfx.spawn('sparks', { position: p, normal: d.clone().setY(0.5).normalize(), count: 5, speed: 4, color: [2.4, 0.8, 0.2] });
    if (n === 1) { B.duel.fx.rubble({ position: p, level: 0, chips: 2, hot: 0.4 }); emit('scrape', { attack: null, position: p, duration: 0.12, level: 0.35, direction: d }); }
  }

  function dig(n) {
    const o = body.feet.f[1], h = heading(), p = V(o.x, B.e.position.y + 0.04, o.z).addScaledVector(h, -0.12), d = h.clone().negate().addScaledVector(V(h.z, 0, -h.x), 0.5 - 0.5 * n).setY(0.55).normalize();
    ctx.vfx.spawn('sparks', { position: p, normal: d, count: 12 + 6 * n, speed: 5 + 1.5 * n, color: [2.4, 0.8, 0.2] });
    B.duel.fx.rubble({ position: p, normal: d, level: 0.45 + 0.2 * n, hot: 0.9 });
    body.rattle(0.006, 6);
  }
  /** A foot under load gives way: a few centimetres, low over the stone, grit behind it. */
  function scuff(foot, at, k = 1) {
    const o = body.feet.f[foot], h = heading();
    if (!o.planted) return;
    body.feet.step(foot, 0.09, at, 0.015);
    B.duel.fx.dust(V(o.x, B.e.position.y + 0.05, o.z).addScaledVector(h, -0.1), Math.round(3 * k), h.clone().negate().setY(0.35).normalize(), { albedo: [0.3, 0.28, 0.26], speed: [0.8, 2.2], cone: 0.5, size0: [0.05, 0.09], size1: [0.24, 0.42], life: [0.35, 0.7], alpha: 0.34 });
  }
  /** What is left when the light is out: vapour from breast and visor. */
  function steam() {
    const h = heading();
    for (const [p, n] of [[B.sockets.core, 4], [B.sockets.eyes, 3]]) B.duel.fx.dust(p.clone().addScaledVector(h, 0.06), n, h.clone().setY(1.2).normalize(), { albedo: [0.55, 0.52, 0.5], speed: [0.3, 1.1], cone: 0.5, size0: [0.05, 0.08], size1: [0.24, 0.4], life: [0.6, 1.1], alpha: 0.2, gravity: -0.4 });
  }

  /** Step toward the player so that the blow lands at `ideal` metres. */
  function close(t0, t1, ideal, max, kind = 'lunge') {
    const h = heading(), d = facing() ? clamp(dist() - ideal, -0.5, max) : 0;      // too close: he gives the ground the blade needs
    body.push(t0, t1, h.x * d, h.z * d, kind);
    return d;
  }

  /** Drawn tight in the streams a blow does not simply start: hips first, arms and shoulders held back, then it tears free (body.js, jerk). */
  const tight = () => B.bound >= 0.55;
  function hitch(k = 1) { if (B.bound > 0.3) body.jerk(k * (0.45 + 0.4 * B.bound), FOE.bound.hitch); }
  /** The named step of the running clip, if a parry has not taken it away: moved to clip time t. */
  function sooner(id, t) { const s = body.act.steps.find((x) => x.id === id); if (s) s.t = t; }

  // ------------------------------------------------------------------ attacks
  const start = {
    dash() {
      const A = ATTACKS.dash;
      tell('dash', A.tell); S.fly = clamp((dist() - 3.9) / 14 + 0.12, 0.12, 0.42);
      body.run({
        id: 'dash_tell', swift: true, clip: DASH_TELL, dur: A.tell, turn: 6, blend: 0.1, onEnd: travel,
        steps: [{ t: 0.03, foot: 1, dur: 0.17, at: { r: 0.36, f: -0.52, yaw: -0.85 }, lift: 0.1 }, { t: 0.2, foot: 0, dur: 0.15, at: { r: -0.24, f: 0.5, yaw: 0 }, lift: 0.07 }],
      });
      // the hind foot digs itself in: sparks and grit fly out behind him, three times, harder each time
      body.act.cues = [0.22, 0.34, 0.46].map((t, n) => [t, () => dig(n)]);
      const h = heading(); body.push(0.04, 0.3, -h.x * 0.16, -h.z * 0.16);
      // from far away the last instant of the tell already throws him forward
      const far = 1.25 * smoothstep(8.5, 13, dist()); if (far > 0.05) { body.push(A.tell - 0.12, A.tell, h.x * far, h.z * far, 'launch'); body.act.steps.push({ t: A.tell - 0.07, foot: 1, dur: 0.16, at: { r: 0.18, f: 0.3, yaw: -0.2 }, lift: 0.16 }); }
    },
    combo() {
      const A = ATTACKS.combo, T = A.tell;
      tell('combo', T);
      const d = dist(), creep = facing() ? clamp(d - 3.4, -0.55, 0.7) * (d < 2.4 || d > 3.4 ? 1 : 0) : 0, h = heading();
      body.run({
        id: 'combo', swift: true, clip: STRING, dur: STRING.dur, blend: 0.1, free: 2.38, turn: 3.2,
        steps: [
          { t: 0.03, foot: 1, dur: 0.18, at: { r: 0.34, f: -0.36, yaw: -0.8 }, lift: 0.1 },
          { t: T - 0.19, foot: 0, dur: 0.19, at: { r: -0.26, f: 0.56, yaw: 0.08 }, lift: 0.16 },
          { id: 'follow1', t: T + 0.01, foot: 1, dur: 0.17, at: { r: 0.34, f: -0.3, yaw: -0.6 }, lift: 0.07 },       // the rear leg follows the weight
          { t: T + 0.22, foot: 1, dur: 0.18, at: { r: 0.31, f: 0.62, yaw: -0.12 }, lift: 0.13 },         // and steps through for the second
          { id: 'brace', t: T + 0.45, foot: 0, dur: 0.18, at: { r: -0.32, f: -0.44, yaw: 0.6 }, lift: 0.08 },       // the left goes far back: wide and low under the raised blade
          { id: 'stamp', t: T + 0.785, foot: 1, dur: 0.13, at: { r: 0.3, f: 0.66, yaw: -0.1 }, lift: 0.24 },         // the stamp under the late third
          { id: 'drag', t: T + 1.02, foot: 0, dur: 0.16, at: { r: -0.34, f: -0.3, yaw: 0.55 }, lift: 0.06 },
          { t: T + 1.44, foot: 1, dur: 0.24, at: { r: 0.33, f: -0.12, yaw: -0.6 }, lift: 0.09 },         // back into his stance, one foot after the other
          { t: T + 1.7, foot: 0, dur: 0.22, at: { r: -0.27, f: 0.42, yaw: 0.06 }, lift: 0.09 },
        ],
        cues: [
          [T - 0.2, () => { body.act.turn = 2; hitch(); const lag = tight() ? 0.07 : 0, m = close(T - 0.2 + lag, T + 0.02, 2.15, 1.7); sooner('follow1', T + 0.01 - 0.14 * smoothstep(0.45, 1.1, m)); }],
          [T, () => swing(0, A.amount[0], A.window, 'left')],
          [T + 0.17, () => { body.act.turn = 4; }],
          [T + 0.21, () => { body.act.turn = 2; hitch(0.7); if (close(T + 0.21, T + 0.42, 2.15, 1.3) > 0.5) sooner('brace', T + 0.43); }],
          [T + A.at[1], () => swing(1, A.amount[1], A.window, 'right')],
          [T + 0.55, () => { body.act.turn = 4; }],
          [T + 0.7, () => { body.act.turn = 2; hitch(0.8); const m = close(T + 0.7, T + 0.93, 2.4, 1.3); if (m > 0.6) sooner('stamp', T + 0.75); if (m > 0.25) sooner('drag', T + 0.76); }],
          [T + A.at[2], () => swing(2, A.amount[2], A.window, 'down')],
          [T + A.at[2] + 0.045, () => { if (S.beaten === 2) return; body.plant(1.8); body.thud(1.1); body.clank(1.2); emit('impact', { attack: 'combo', position: B.blade.b.clone().setY(B.e.position.y), surface: 'stone', level: 1, index: 2, direction: V(0, -1, 0) }); }],
          [T + A.at[2] + A.window + 0.01, () => { over(false, STRING.dur - 1.45); B.opening(0.7); }],
          ...[1.66, 1.7, 1.74].map((t, n) => [t, () => { if (S.beaten === 2) scrape(n); }]),
        ],
      });
      if (creep) body.push(0.05, 0.24, h.x * creep, h.z * creep);
    },
    shards() {
      const A = ATTACKS.shards, T = A.tell;
      tell('shards', T);
      body.run({
        id: 'shards', clip: SHARDS, dur: SHARDS.dur, blend: 0.1, free: 1.1, turn: 5,
        steps: [
          { t: 0.02, foot: 0, dur: 0.14, at: { r: -0.44, f: 0.34, yaw: 0.3 }, lift: 0.08 }, { t: 0.1, foot: 1, dur: 0.12, at: { r: 0.36, f: -0.26, yaw: -0.7 }, lift: 0.06 },
          { t: 0.36, foot: 0, dur: 0.17, at: { r: -0.3, f: 0.4, yaw: 0.1 }, lift: 0.09 },
        ],
        cues: [
          [0.165, () => { const at = B.sockets.handL.clone(); emit('grab', { attack: 'shards', position: at.setY(B.e.position.y), surface: 'stone', level: 0.8 }); body.thud(0.7); }],
          [0.25, () => shards.rip(B.sockets.handL, B.e.position.y, B.rng)],
          ...A.at.map((dt, i) => [T + dt, () => {
            const p = P(), s = shards.list[i], to = p.getAimPoint(V());
            const fly = to.distanceTo(s.position) / A.speed, lead = [0, 0.55, 1][i];
            to.x += p.velocity.x * fly * lead; to.z += p.velocity.z * fly * lead; to.y += [0.12, 0.0, -0.12][i];
            if (shards.launch(i, to)) strike(i, 0.05, A.amount[i], { position: s.position.clone(), direction: s.vel.clone().normalize() });
          }]),
          [T + A.at[2] + 0.06, () => over(false, SHARDS.dur - T - 0.38)],
        ],
      });
    },
    beam() {
      const A = ATTACKS.beam, T = A.tell;
      tell('beam', T);
      S.packet = 0; S.raked = false;
      const to = aimPoint(), o = B.sockets.eyes;
      S.aimYaw = Math.atan2(-(to.x - o.x), -(to.z - o.z)); S.aimDist = Math.hypot(to.x - o.x, to.z - o.z);
      body.run({
        id: 'beam', clip: BEAM, dur: BEAM.dur, blend: 0.12, free: 0.45, turn: 3, home: WIDE,
        steps: [{ t: 0.03, foot: 1, dur: 0.16, at: WIDE[1], lift: 0.1 }, { t: 0.18, foot: 0, dur: 0.15, at: WIDE[0], lift: 0.09 }],
        cues: [
          [0.25, () => { body.plant(2.84); body.thud(0.6); body.clank(0.7); emit('impact', { attack: 'beam', position: B.blade.b.clone().setY(B.e.position.y), surface: 'stone', level: 0.7, index: -1, direction: V(0, -1, 0) }); }],
          [0.34, () => { body.state.tremble = 0.7; }], [0.6, () => { body.state.tremble = 1.4; }],
          [T, () => { body.act.turn = 1.2; body.state.tremble = 2.4; body.clank(0.8); body.rattle(0.012, 12); strike(0, A.hold, 26, { position: B.sockets.eyes.clone() }); }],
          // it pushes him: the rear foot gives, three short scuffs
          ...[0.05, 0.42, 0.88].map((u, n) => [T + u, () => scuff(1, { r: 0.46, f: -0.04 - 0.07 * (n + 1), yaw: -0.6 }, n ? 0.6 : 1)]),
          [T + A.hold, () => { body.state.tremble = 0; steam(); over(false, BEAM.dur - T - A.hold); B.opening(0.55); }],
        ],
      });
    },
  };

  /** Second part of the dash: the ground between them, then the cut. */
  function travel() {
    const A = ATTACKS.dash, brake = 0.2, stop = 1.85, slide = 2.1, d = dist();      // three quarters of the brake is over when the blade comes round (lead): the cut lands at ~2.4 m
    // fast enough to be there within `reach`, never slower than the dash speed
    // who walks backwards is caught all the same; only a dash or a parry is an answer
    const flee = () => { const h = heading(), p = P(); return p.dashing ? 0 : clamp(p.velocity.x * h.x + p.velocity.z * h.z, 0, 6.5); };
    const held = tight(), lead = 0.1, v = held ? FOE.bound.dash : clamp((d - stop - slide) / (A.reach - 0.03 - lead) + flee(), A.speed, A.top), late = held ? FOE.bound.hitch + clamp((d - stop - slide) / v - A.reach + lead + 0.1, 0, 0.45) : 0;
    let done = false;
    S.fly = clamp((d - stop - slide) / v + lead + (held ? FOE.bound.hitch : 0), lead, A.reach + late);
    emit('launch', { attack: 'dash', duration: A.reach + late, level: 1 });
    const cap = A.reach - lead - 0.01 + late;
    // in the streams: off he goes, is held, tears free and runs on against them, bent into the pull
    const pull = (t) => (held ? 0.3 * (1 - smoothstep(0, 0.05, t)) + 0.12 + 0.88 * smoothstep(FOE.bound.hitch - 0.01, FOE.bound.hitch + 0.09, t) : 1);
    if (held) hitch(1.1);
    body.run({
      id: 'dash_run', swift: true, pose: (t, out) => chargePose(body.feet.phase, t, out), dur: 1, coast: true, haste: 0.6, accel: 260, blend: 0.14, turn: 3.4, onEnd: () => cut(v),
      every(act) {
        const h = heading(), w = v * pull(act.t); body.drive(h.x * w, h.z * w);
        if (!done && (dist() <= stop + Math.min(slide, v * brake * 0.5) || act.t >= cap)) { done = true; cut(v); }
      },
    });
    const h = heading(); const v0 = v * (held ? 0.4 : lerp(0.55, 0.8, smoothstep(8.5, 13, d))); body.vel.set(h.x * v0, 0, h.z * v0); body.drive(h.x * v, h.z * v);
    function cut(speed) {
      const c = heading(), more = flee() * 0.12, D = Math.min(slide, speed * brake * 0.5, Math.max(0.3, dist() - 1.85)) + more;
      body.run({
        id: 'dash_slash', swift: true, clip: DASH_SLASH, dur: DASH_SLASH.dur, blend: 0.07, free: 0.62, turn: 2,
        steps: [{ t: 0, foot: 0, dur: 0.145, at: { r: -0.3, f: 0.64, yaw: 0.05 }, lift: 0.12 }, { t: 0.05, foot: 1, dur: 0.17, at: { r: 0.36, f: -0.12, yaw: -0.75 }, lift: 0.12 }, { t: 0.32, foot: 0, dur: 0.16, at: { r: -0.4, f: 0.4, yaw: 0.2 }, lift: 0.08 }],
        cues: [
          [lead, () => { swing(0, A.amount[0], A.window + 0.02, 'left'); body.thud(0.8); }],
          [lead + A.window + 0.03, () => { over(false, DASH_SLASH.dur - 0.22); B.opening(0.65); }],
        ],
      });
      body.vel.set(0, 0, 0); body.drive(0, 0);
      body.push(0, brake, c.x * D, c.z * D, 'brake');
    }
  }

  // ------------------------------------------------------------------ reactions
  /** dir: world direction he is thrown. */
  function stepBack(metres, t0, t1, dir) { body.push(t0, t1, dir.x * metres, dir.z * metres, 'lunge'); }
  /** s more for the seam: struck while bowed over or deep in a lunge he has further to come up than from his guard (0 … 0.05). */
  const bent = () => { const o = body.blend.out; return clamp(0.02 * (o[CH.hipR] + o[CH.sp] + o[CH.chR]) - 0.08 * o[CH.hip + 1] - 0.02, 0, 0.05); };
  const back2 = (t = 0.02) => [{ t, foot: 1, dur: 0.17, at: { r: 0.36, f: -0.42, yaw: -0.65 }, lift: 0.1 }, { t: t + 0.17, foot: 0, dur: 0.17, at: { r: -0.28, f: 0.3, yaw: 0.05 }, lift: 0.09 }];
  const react = {
    /** Perfect parry: which way the blade was going decides which way it flies. */
    recoil(dir) {
      const id = S.id, i = S.i, way = id === 'combo' ? ['right', 'left', 'up'][i] : id === 'dash' ? 'dash' : 'right';
      over(true, 0.95);
      body.halt(); body.run({ id: 'recoil', way, clip: RECOIL[way], dur: 0.95, bounce: { hold: 0.004, dur: 0.2, pow: 4 }, swift: true, free: 0.5, steps: back2(0.03), turn: 1.5 });
      stepBack(way === 'dash' ? 0.75 : 0.6, 0.0, 0.36, dir);
    },
    /**
     * A plain parry: the blow is stopped, he is not. Two pictures stone on steel, then it springs back the
     * way it came, arm and trunk after it, and the front foot has to step again. The string keeps its clock.
     */
    parry(dir) {
      const a = body.act, i = S.beaten = S.id === 'dash' ? 0 : S.i;
      if (!a || !S.id) return;
      const dash = S.id === 'dash', t = a.t, hold = 0.03;
      body.halt();
      body.rebound({ hold, dur: dash ? 0.135 : 0.115, pow: 3 }, dash ? DASH_PARRIED : PARRIED[i]);
      // which foot stands in front: that one gives ground
      const F = dash ? { foot: 0, at: { r: -0.32, f: 0.36, yaw: 0.12 }, t: 0.27, skip: 0.31 } : [{ foot: 0, at: { r: -0.28, f: 0.36, yaw: 0.12 }, skip: 0.6 }, { foot: 1, at: { r: 0.32, f: 0.36, yaw: -0.2 }, skip: 0.86 }, { foot: 1, at: { r: 0.34, f: 0.4, yaw: -0.2 }, skip: 1.4 }][i];
      body.reStep(F.foot, F.t || t + hold + 0.015, 0.13, F.at, F.skip);
      if (!dash && i === 1) sooner('brace', t + 0.21);
      const m = dash ? 0.16 : 0.13; body.push(t + hold, t + hold + 0.16, dir.x * m, dir.z * m, 'brake');
      body.rattle(0.008, 5);
    },
    reel(dir) {
      over(true, 0.62);
      body.halt(); body.run({ id: 'reel', clip: REEL, dur: 0.62, blend: 0.11, keep: 0.2, free: 0.42, steps: back2(0.01), turn: 3 });
      stepBack(0.75, 0.0, 0.31, dir);
    },
    speared(dir) {
      over(true, 0.8);
      body.halt(); body.run({ id: 'reel', clip: SPEARED, dur: SPEARED.dur, blend: 0.13 + bent(), keep: 0, free: 0.6, turn: 2, steps: [{ t: 0.01, foot: 1, dur: 0.17, at: { r: 0.38, f: -0.5, yaw: -0.7 }, lift: 0.12 }, { t: 0.19, foot: 0, dur: 0.17, at: { r: -0.32, f: 0.28, yaw: 0.1 }, lift: 0.1 }, { t: 0.37, foot: 1, dur: 0.13, at: { r: 0.36, f: -0.5, yaw: -0.7 }, lift: 0.06 }], cues: [[0.36, () => body.thud(0.9)]] });
      stepBack(0.8, 0.0, 0.42, dir);
    },
    stagger(dir) {
      over(true, FOE.stagger);
      body.halt(); body.run({ id: 'stagger', clip: STAGGER, dur: FOE.stagger, blend: 0.1 + bent(), keep: 0.1, free: 1.18, turn: 0.6, steps: [{ t: 0.02, foot: 1, dur: 0.17, at: { r: 0.36, f: -0.36, yaw: -0.4 }, lift: 0.08 }, { t: 0.2, foot: 0, dur: 0.14, at: { r: -0.34, f: 0.34, yaw: 0.2 }, lift: 0.07 }, { t: 1.04, foot: 1, dur: 0.2, at: { r: 0.33, f: -0.14, yaw: -0.6 }, lift: 0.08 }],
        cues: [[0.29, () => { body.plant(1.08); body.thud(1.2); emit('kneel', { duration: 0.7, level: 1, attack: null }); emit('impact', { attack: null, position: B.blade.b.clone().setY(B.e.position.y), surface: 'stone', level: 0.8, index: -1, direction: V(0, -1, 0) }); }], [1.05, () => emit('rise', { duration: 0.35, level: 0.6, attack: null })]] });
      body.clank(1); stepBack(0.7, 0.0, 0.28, dir);
    },
    collapse(dir, strength, done) {
      over(true, 0);
      const T = lerp(0.62, 0.38, smoothstep(0.7, 1, strength));
      body.halt(); body.run({ id: 'collapse', clip: COLLAPSE, dur: 9, blend: 0.1 + bent(), keep: 0, turn: 0, steps: [{ t: 0.0, foot: 1, dur: 0.12, at: { r: 0.4, f: -0.3, yaw: -0.7 }, lift: 0.05 }], cues: [[0.1, () => body.thud(0.8)], [T, done]], every: (a) => skin.shatter(a.t) });
      body.rattle(0.012, 18);
      stepBack(0.22 + 0.2 * strength, 0, 0.1, dir);
    },
  };

  // ------------------------------------------------------------------ the beam's aim
  function aimPoint() { const p = P(); return V(p.position.x, p.position.y + 0.24, p.position.z); }          // low: it ploughs the floor at his feet
  const eye = V(), dirv = V(), hitp = V();
  function runBeam(act, dt) {
    const A = ATTACKS.beam, t = act.t, T = A.tell, p = P();
    eye.copy(B.sockets.eyes);
    const to = aimPoint(), wy = Math.atan2(-(to.x - eye.x), -(to.z - eye.z)), wd = clamp(Math.hypot(to.x - eye.x, to.z - eye.z), 2.5, 40);
    const firing = t >= T && t < T + A.hold, rate = t < T - A.lock ? 5 : firing ? Math.min(A.turn, A.sweep / wd) * smoothstep(-0.05, 0.3, t - T) : 0;      // three hundred kilos of stone on the end of it: it starts to follow him slowly
    S.aimYaw = wrapA(S.aimYaw + clamp(wrapA(wy - S.aimYaw), -rate * dt, rate * dt));
    // it opens on the floor short of him and rakes in: a furrow he can see coming, not a line that is simply there
    if (firing && !S.raked) { S.raked = true; S.aimDist = Math.max(3, wd - 3.2); }
    if (rate) { const v = firing && t < T + 0.22 ? 30 : 9; S.aimDist += clamp(wd - S.aimDist, -v * dt, v * dt); }
    dirv.set(-Math.sin(S.aimYaw) * S.aimDist, to.y - eye.y, -Math.cos(S.aimYaw) * S.aimDist).normalize();
    body.state.face = S.aimYaw;
    const wall = ctx.physics.raycast(eye, dirv, 60, { hitboxes: false }), D = wall ? wall.distance : 60;
    hitp.copy(eye).addScaledVector(dirv, D);
    B.lookAt = t > T - 0.1 && t < T + A.hold ? hitp : null;
    if (t < T) {
      const k = smoothstep(0.12, 0.5, t) * (0.55 + 0.45 * smoothstep(T - A.lock, T - 0.03, t));
      beam.aim(V(B.e.position.x + dirv.x * 0.6, B.e.position.y, B.e.position.z + dirv.z * 0.6), hitp, k);
    } else if (firing) {
      const u = t - T, k = Math.min(1, 0.55 + u * 9) * (1 - 0.75 * smoothstep(A.hold - 0.12, A.hold, u)) * (1 + 0.35 * Math.exp(-u * 16));
      beam.aim(B.e.position, hitp, 0);
      beam.fire(eye, hitp, k, !!wall && wall.normal.y > 0.7, B.e.position.y);
      light(V().copy(hitp).addScaledVector(dirv, -0.5).setY(hitp.y + 0.7), 10 * k);
      // damage in packets for as long as he stands in it
      S.packet -= dt;
      const at = sweepCapsule(eye, dirv, D, p.position, p.radius, p.position.y + p.height - p.radius, 0.1);
      if (at >= 0 && S.packet <= 0) { S.packet = A.packet; B.offer({ attack: 'beam', index: 0, source: 'beam', amount: A.dps * A.packet, position: eye.clone().addScaledVector(dirv, at), direction: dirv.clone(), attacker: B.e, parryable: false }); }
      S.beamEnd = hitp;
    }
  }

  // ------------------------------------------------------------------ heat in the stone
  function heat(act, dt) {
    const id = S.id;
    skin.stones(shards.flying ? 2.6 : shards.held ? 1.5 : 0);
    for (const q of shards.list) { const hot = q.state === 'fly' || q.state === 'back'; beam.spark(hot ? q.position : null, 0.42, 0.5, q.i + 1); }
    if (!id) {
      // cools from the tip back, the vein last
      S.coolT += dt;
      const k = S.glow = S.coolFrom * Math.exp(-S.coolT * 4.5);
      skin.rim(0); front(1.12, k); skin.front(1, 1.12, S.coolId === 'shards' || S.coolId === 'beam' ? k * 0.5 : 0); skin.front(2, 1.12, k * (S.coolId === 'beam' ? 1.5 : 0.55)); skin.base(0.36, 1 + k * 0.6);
      return;
    }
    const t = act ? act.t : 0;
    if (id === 'dash' || id === 'combo') {
      const T = ATTACKS[id].tell, telling = act && (act.id === 'dash_tell' || (act.id === 'combo' && t < T));
      // the string lights the whole arm; the dash starts at the root of the blade and burns up it to the point, all the way through the crouch
      const u = telling ? t / T : 1, s = id === 'dash' ? lerp(0.36, 1.1, clamp(u * 1.04, 0, 1)) : lerp(-0.02, 1.1, Math.pow(clamp(u, 0, 1), 0.85));
      // between the blows of the string the heat dips, and climbs again before the late one
      let g = telling ? 0.5 + 0.9 * u : 1.25;
      if (act && act.id === 'combo' && !telling) g = 1.0 + 0.5 * Math.max(Math.exp(-(((t - 0.44) / 0.09) ** 2)), Math.exp(-(((t - 0.83) / 0.09) ** 2)), 1.3 * smoothstep(0.98, 1.3, t));
      S.glow = g; front(s, g); skin.front(1, -1, 0); skin.front(2, 0.45 * u, 0.5 * u); skin.base(0.42 + (id === 'dash' && telling ? 0.35 * u : 0), 1 + 0.7 * u);
      const run = act && act.id === 'dash_run';
      if (id === 'dash') { skin.rim(telling ? 1.15 * smoothstep(0.1, 0.55, u) : run ? 1 : 0.4 * Math.exp(-t * 6)); B.visor = telling ? 1 + 1.6 * smoothstep(0.05, 0.4, u) : run ? 2.2 : 1.2; }
      const q = clamp(s, 0, 1);
      const L = V().copy(q < 0.4 ? B.sockets.elbowR : B.blade.a).lerp(B.blade.b, q < 0.4 ? 0 : (q - 0.4) / 0.6);
      if (telling && u > 0.12) beam.spark(L, 0.16 + 0.3 * u * u, 0.35 + 0.9 * u * u); else beam.spark(null);
      // the lamp hangs between blade and body, never on the blade: a light inside the stone burns its faces flat
      light(L.lerp(B.sockets.core, 0.3).addScaledVector(heading(), 0.5), telling ? 0.2 + 1.7 * u * (1 - smoothstep(0.8, 1, u)) + 0.25 * u : 0.45);
    } else if (id === 'shards') {
      const u = clamp(t / 0.3, 0, 1), rest = 1 - smoothstep(0.95, 1.1, t);
      S.glow = 1.1 * rest; skin.front(1, lerp(0, 1.1, u), 1.2 * rest); front(-1, 0); skin.front(2, 0.4 * u, 0.4); skin.base(0.4, 0.9);
      light(V().copy(B.handAbove).addScaledVector(heading(), 0.35).setY(Math.max(B.handAbove.y, B.e.position.y + 0.7)), (0.6 + 1.3 * u) * rest);
    } else if (id === 'beam') {
      const T = ATTACKS.beam.tell, u = clamp(t / T, 0, 1), on = t >= T;
      S.glow = on ? 1.5 : 1.3 * u;
      // everything he has drains inward: arms go dark, breast and visor fill
      const gone = 1.12 * (1 - Math.pow(u, 1.3)), left = 1.15 * (1 - smoothstep(0.8, 1, u)); front(gone, left); skin.front(1, gone, left); skin.front(2, 0.12 + 0.95 * smoothstep(0.25, 1, u), on ? 1.5 + 0.25 * Math.sin(t * 47) : 0.3 + 1.3 * u);
      skin.base(0.42 * (1 - 0.6 * u), 1 - 0.6 * u);
      B.visor = on ? 3.2 : 0.8 + 2.0 * u * u;
      if (!on) light(V().copy(B.sockets.eyes).lerp(B.sockets.core, 0.4).addScaledVector(heading(), 0.6), 0.35 + 0.9 * u * u);
    }
  }

  return {
    state: S,
    get id() { return S.id; },
    /** s from now to the blow, as far as he can still turn for it (0: he looks at the player himself). */
    get lead() {
      const a = body.act;
      if (!a || !S.id || P().dashing) return 0;
      if (a.id === 'dash_tell') return clamp(a.dur - a.t + S.fly, 0, 0.55);
      if (a.id === 'dash_run') return clamp(S.fly - a.t, 0.08, 0.45);
      return a.id === 'combo' ? 0.1 : 0;
    },
    /** Ticks a parried blow is taken back beyond the touch (body.js, lock): the rising second one would lie on the steel pointing at the player's eye. */
    get early() { return S.id === 'combo' && S.i === 1 ? 2.5 : 0; },
    /** Attack or recovery still running. */
    get busy() { return !!S.id || !!body.act; },
    start(id) { start[id](); },
    react, over,
    /** After the body moved: blows, beam, heat. */
    tick(dt) {
      const act = body.act;
      B.visor = null; if (S.id !== 'beam') B.lookAt = null;
      if (act && act.every) act.every(act);
      if (S.id === 'beam' && act) runBeam(act, dt);
      sweep(dt);
      heat(body.act, dt);
    },
    reset() { S.id = null; S.open = -1; S.swing = null; S.glow = 0; S.coolFrom = 0; S.coolT = 9; S.light = null; beam.clear(); shards.clear(); },
    drop() { light(null, 0); },
  };
}
export { GUARD_L, GUARD_R };
