// OWNER: duel/motion (stub by core, to be replaced). Turns duel.act into a viewmodel pose and
// camera recoil: keyed clips (monotone cubic through the keys), offsets carried across every change of action so
// nothing pops, a little sway and stride. Reads duel.act, ctx.player; writes only its own pose,
// player.viewPunch and player.fovScale.
import * as THREE from 'three';
import { DEV } from '../events.js';
import { MOVES, TINT } from '../moves.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Q = () => new THREE.Quaternion();
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (x) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
const TAU = Math.PI * 2;

/** Sword attitude from where the tip and the knuckle-side edge (-X of the sword frame) point. */
export function swordQuat(tip, edge, out = Q()) {
  const z = V(...tip).normalize().negate(), x = V(...edge).negate();
  x.addScaledVector(z, -x.dot(z)).normalize();
  return out.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, V().crossVectors(z, x), z));
}
/** Hand attitude from where the fingers and the back of the hand point. */
export function handQuat(fingers, back, out = Q()) {
  const z = V(...fingers).normalize().negate(), y = V(...back);
  y.addScaledVector(z, -y.dot(z)).normalize();
  return out.setFromRotationMatrix(new THREE.Matrix4().makeBasis(V().crossVectors(y, z), y, z));
}

// key: [t, grip centre, tip direction, direction of the knuckles (the -X edge)]
// The grip is oblique in the fist, so the attitude of the sword fixes where the arm comes from:
//   forearm = -0.77 * tip - 0.64 * knuckles (then the wrist may bend up to 43 degrees toward the elbow).
// Blade ahead: knuckles toward the lower left (palm half up) bring the arm in from the lower right.
// Knuckles to the right would lay the sleeve across the picture from the left. LEVEL keeps the sight
// ring (+Y) exactly upright.
const AHEAD = [-0.85, -0.5, 0], LEVEL = [-1, 0, 0];
const IDLE_R = [[0.165, -0.185, -0.41], [-0.24, 0.55, -0.8], [0.25, -0.8, -0.55]];
const R_KEYS = {
  idle: [[0, ...IDLE_R]],
  slash1: [[0, [0.18, -0.13, -0.39], [0.22, 0.8, -0.55], [-0.3, -0.5, -0.8]], [0.036, [0.2, -0.095, -0.36], [0.55, 0.78, -0.3], [-0.7, 0.1, -0.7]],
    [0.075, [0.085, -0.135, -0.49], [0.02, 0.16, -1], [-0.8, -0.55, -0.1]], [0.108, [-0.035, -0.2, -0.45], [-0.78, -0.2, -0.6], [-0.45, -0.75, 0.4]],
    [0.19, [-0.085, -0.225, -0.4], [-0.93, -0.16, -0.32], [-0.2, -0.8, 0.5]], [0.42, ...IDLE_R]],
  slash2: [[0, [-0.075, -0.215, -0.41], [-0.9, -0.12, -0.42], [0.2, 0.7, -0.6]], [0.032, [-0.09, -0.2, -0.38], [-0.95, 0.02, -0.25], [0.2, 0.8, -0.6]],
    [0.07, [0.04, -0.145, -0.49], [0, 0.1, -1], [0.8, 0.6, 0.05]], [0.102, [0.165, -0.1, -0.44], [0.72, 0.42, -0.55], [0.55, 0.55, 0.6]],
    [0.19, [0.2, -0.085, -0.38], [0.86, 0.5, -0.12], [0.2, 0.5, 0.85]], [0.42, ...IDLE_R]],
  thrust: [[0, [0.15, -0.14, -0.34], [-0.1, 0.12, -1], [-0.6, -0.75, 0]], [0.055, [0.165, -0.125, -0.25], [-0.13, 0.05, -1], AHEAD],
    [0.1, [0.05, -0.105, -0.6], [-0.045, 0.045, -1], AHEAD], [0.2, [0.045, -0.105, -0.62], [-0.04, 0.035, -1], AHEAD],
    [0.34, [0.12, -0.15, -0.46], [-0.16, 0.24, -0.95], [-0.5, -0.8, 0]], [0.55, ...IDLE_R]],
  parry: [[0, [0.09, -0.14, -0.41], [-0.6, 0.65, -0.5], [0.2, -0.2, -0.9]], [0.035, [0.05, -0.125, -0.43], [-0.82, 0.56, -0.2], [0, -0.3, -0.95]],
    [0.2, [0.055, -0.13, -0.42], [-0.8, 0.58, -0.22], [0, -0.3, -0.95]], [0.36, ...IDLE_R]],
  parry_hit: [[0, [0.06, -0.11, -0.4], [-0.72, 0.69, -0.12], [0, -0.1, -1]], [0.045, [0.115, -0.07, -0.33], [-0.42, 0.9, 0.12], [0.2, 0.1, -1]],
    [0.16, [0.12, -0.09, -0.35], [-0.4, 0.88, -0.1], [0.2, -0.1, -1]], [0.4, ...IDLE_R]],
  dash: [[0, [0.11, -0.14, -0.42], [-0.1, 0.12, -1], AHEAD], [0.05, [0.055, -0.12, -0.56], [-0.05, 0.05, -1], AHEAD],
    [0.17, [0.06, -0.125, -0.55], [-0.06, 0.05, -1], AHEAD], [0.3, ...IDLE_R]],
  lance_aim: [[0, [0.06, -0.1, -0.35], [-0.06, 0.16, -1], LEVEL], [0.14, [0, -0.06, -0.325], [0, 0.012, -1], LEVEL], [0.22, [0, -0.062, -0.32], [0, 0, -1], LEVEL]],
  lance_fire: [[0, [0, -0.052, -0.26], [0, 0.1, -1], LEVEL], [0.045, [0.012, -0.05, -0.2], [0.02, 0.32, -0.95], LEVEL],
    [0.2, [0.03, -0.08, -0.27], [-0.02, 0.2, -1], LEVEL], [0.45, [0.1, -0.14, -0.36], [-0.14, 0.36, -0.93], [-0.3, -0.9, -0.3]], [0.62, ...IDLE_R]],
  tether: [[0, [0.17, -0.16, -0.36], [-0.05, 0.3, -1], [-0.5, -0.8, 0]], [0.06, [0.18, -0.15, -0.3], [-0.05, 0.22, -1], AHEAD],
    [0.12, [0.15, -0.12, -0.47], [-0.12, 0.06, -1], AHEAD], [0.5, [0.155, -0.13, -0.45], [-0.12, 0.1, -1], AHEAD]],
  hurt: [[0, [0.18, -0.2, -0.37], [-0.1, 0.72, -0.6], [0.3, -0.6, -0.7]], [0.06, [0.2, -0.215, -0.34], [0.05, 0.85, -0.45], [0.3, -0.5, -0.8]], [0.32, ...IDLE_R]],
  salute: [[0, [0.12, -0.18, -0.4], [-0.2, 0.7, -0.6], [0.3, -0.7, -0.6]], [0.22, [0.2, -0.17, -0.42], [0.75, -0.25, -0.6], [-0.3, -0.9, 0]],
    [0.42, [0.21, -0.18, -0.4], [0.8, -0.35, -0.45], [-0.3, -0.9, 0]], [0.75, [0.035, -0.19, -0.36], [0.0, 1, -0.06], [-0.2, 0, -1]],
    [1.2, [0.035, -0.185, -0.36], [0.0, 1, -0.05], [-0.2, 0, -1]], [1.6, ...IDLE_R]],
};
// left hand: [t, palm centre, fingers, back, finger pose]
const IDLE_L = [[-0.19, -0.215, -0.42], [0.45, 0.35, -0.8], [-0.75, 0.55, 0.1], 'cast'];
const L_KEYS = {
  idle: [[0, ...IDLE_L]],
  slash1: [[0, [-0.2, -0.2, -0.4], [0.4, 0.4, -0.8], [-0.8, 0.45, 0], 'cast'], [0.09, [-0.245, -0.2, -0.33], [0.1, 0.55, -0.75], [-0.95, 0.2, 0], 'release'], [0.42, ...IDLE_L]],
  slash2: [[0, [-0.235, -0.2, -0.35], [0.15, 0.5, -0.8], [-0.9, 0.3, 0], 'release'], [0.09, [-0.17, -0.23, -0.44], [0.6, 0.25, -0.75], [-0.6, 0.75, 0], 'cast'], [0.42, ...IDLE_L]],
  thrust: [[0, [-0.19, -0.2, -0.42], [0.4, 0.4, -0.8], [-0.8, 0.5, 0], 'cast'], [0.055, [-0.15, -0.17, -0.47], [0.4, 0.3, -0.85], [-0.6, 0.7, 0], 'flat'],
    [0.11, [-0.27, -0.24, -0.27], [-0.3, 0.45, -0.75], [-0.85, 0.35, 0.3], 'release'], [0.22, [-0.265, -0.245, -0.28], [-0.25, 0.45, -0.8], [-0.85, 0.35, 0.3], 'release'], [0.55, ...IDLE_L]],
  parry: [[0, [-0.16, -0.17, -0.43], [0.5, 0.6, -0.6], [-0.7, 0.4, 0.5], 'cast'], [0.05, [-0.14, -0.15, -0.43], [0.45, 0.75, -0.45], [-0.6, 0.3, 0.7], 'flat'], [0.2, [-0.145, -0.155, -0.43], [0.45, 0.7, -0.5], [-0.6, 0.3, 0.7], 'flat'], [0.36, ...IDLE_L]],
  dash: [[0, [-0.2, -0.23, -0.38], [0.2, 0.2, -0.95], [-0.9, 0.3, 0], 'flat'], [0.06, [-0.26, -0.27, -0.26], [-0.2, -0.2, -0.95], [-0.9, 0.35, 0], 'release'], [0.3, ...IDLE_L]],
  lance_aim: [[0, [-0.2, -0.2, -0.41], [0.5, 0.4, -0.8], [-0.7, 0.6, 0.1], 'cast'], [0.2, [-0.21, -0.2, -0.36], [0.55, 0.35, -0.75], [-0.6, 0.75, 0.1], 'claw']],
  lance_fire: [[0, [-0.22, -0.21, -0.35], [0.3, 0.45, -0.8], [-0.8, 0.5, 0], 'claw'], [0.06, [-0.265, -0.235, -0.29], [-0.1, 0.5, -0.8], [-0.95, 0.2, 0], 'release'], [0.62, ...IDLE_L]],
  tether: [[0, [-0.17, -0.18, -0.4], [0.3, 0.6, -0.7], [-0.6, 0.4, 0.6], 'claw'], [0.06, [-0.16, -0.17, -0.36], [0.3, 0.8, -0.5], [-0.5, 0.4, 0.75], 'claw'],
    [0.12, [-0.115, -0.1, -0.5], [0.2, 0.95, -0.25], [-0.2, 0.2, 0.95], 'release'], [0.5, [-0.12, -0.105, -0.49], [0.2, 0.93, -0.3], [-0.2, 0.25, 0.93], 'claw']],
  hurt: [[0, [-0.18, -0.2, -0.4], [0.4, 0.5, -0.7], [-0.7, 0.5, 0.3], 'claw'], [0.32, ...IDLE_L]],
  salute: [[0, ...IDLE_L], [0.75, [-0.2, -0.27, -0.38], [0.5, 0.05, -0.85], [-0.4, 0.9, 0], 'relaxed'], [1.6, ...IDLE_L]],
};
L_KEYS.parry_hit = L_KEYS.parry;

/**
 * Clips run through their keys without stopping: nine numbers per key (position and two unit
 * directions), monotone cubic in time (Fritsch-Carlson: speed is continuous, nothing overshoots
 * a held key). The first key is already moving, the last one arrives at rest.
 */
const unit = (a) => { const l = Math.hypot(...a); return a.map((x) => x / l); };
function bake(list, quat) {
  const K = list.map(([t, p, a, b, name]) => ({ t, x: [...p, ...unit(a), ...unit(b)], m: new Array(9).fill(0), name }));
  for (let c = 0; c < 9; c++) {
    const d = (i) => (K[i + 1].x[c] - K[i].x[c]) / (K[i + 1].t - K[i].t);
    for (let i = 0; i < K.length - 1; i++) {
      if (i === 0) { K[0].m[c] = d(0); continue; }
      const a = d(i - 1), b = d(i);
      if (a * b > 0) { const h0 = K[i].t - K[i - 1].t, h1 = K[i + 1].t - K[i].t, w0 = 2 * h1 + h0, w1 = h1 + 2 * h0; K[i].m[c] = (w0 + w1) / (w0 / a + w1 / b); }
    }
  }
  return { keys: K, quat };
}
const bakeR = (list) => bake(list, swordQuat), bakeL = (list) => bake(list, handQuat);
const _n = new Array(9);

export function createMotion(ctx, duel) {
  const { arms, act } = duel;
  const clipsR = {}, clipsL = {};
  for (const k in R_KEYS) clipsR[k] = bakeR(R_KEYS[k]);
  for (const k in L_KEYS) clipsL[k] = bakeL(L_KEYS[k]);

  const pose = {
    R: { p: V(), q: Q(), fingers: arms.POSES.grip, flip: 0, elbow: V(0.33, -0.5, 0.08) },
    L: { p: V(), q: Q(), fingers: arms.copyPose(arms.POSES.cast), elbow: V(-0.34, -0.52, 0.1) },
    sword: { free: 0, p: V(), q: Q() },
    scope01: 0, strain01: 0, runes: { lit: 0, color: new THREE.Color(...TINT.steel), power: 1 }, vmFov: 56,
  };

  const S1 = () => ({ x: 0, v: 0 });
  const st = {
    serial: -1, blendT: 1, dpR: V(), dqR: Q(), dpL: V(), dqL: Q(), init: false,
    kick: { p: S1(), y: S1(), r: S1(), f: S1() }, sway: { x: S1(), y: S1() }, yaw: 0, pitch: 0, lit: 0, fov: 1,
  };
  const outR = { p: V(), q: Q() }, outL = { p: V(), q: Q() }, lastR = { p: V(), q: Q() }, lastL = { p: V(), q: Q() };
  const _v = V(), _q = Q(), ID = Q();
  const BLEND = 0.08;                         // s of real time to absorb the pose left behind

  function spring(s, k, z, dt, target = 0) { const n = 3, h = dt / n; for (let i = 0; i < n; i++) { s.v += (k * (target - s.x) - 2 * z * Math.sqrt(k) * s.v) * h; s.x += s.v * h; } return s.x; }

  function sample(clip, t, out) {
    const K = clip.keys;
    let i = 0;
    while (i < K.length - 1 && t >= K[i + 1].t) i++;
    const a = K[i], b = K[Math.min(i + 1, K.length - 1)], h = b.t - a.t;
    const u = h > 0 ? clamp((t - a.t) / h, 0, 1) : 0, u2 = u * u, u3 = u2 * u;
    for (let c = 0; c < 9; c++) {
      _n[c] = (2 * u3 - 3 * u2 + 1) * a.x[c] + (u3 - 2 * u2 + u) * h * a.m[c] + (3 * u2 - 2 * u3) * b.x[c] + (u3 - u2) * h * b.m[c];
    }
    out.p.set(_n[0], _n[1], _n[2]);
    clip.quat([_n[3], _n[4], _n[5]], [_n[6], _n[7], _n[8]], out.q);
    return { a, b, u: smooth(u) };
  }
  /** One turn of the wrist: the tip draws a circle around the resting line. */
  function flourish(t, dur) {
    const u = clamp(t / dur, 0, 1), a = TAU * smooth(u), w = Math.sin(Math.PI * Math.min(1, u * 1.15));
    sample(clipsR.idle, 0, outR);
    outR.p.x -= 0.05 * w; outR.p.y += 0.03 * w;
    outR.q.multiply(_q.setFromAxisAngle(_v.set(1, 0, 0), 0.9 * w)).premultiply(_q.setFromAxisAngle(_v.set(0.15, 0.1, -1).normalize(), a));
  }

  ctx.events.on(DEV.RELEASE, (p) => {
    if (!duel.active) return;
    const d = MOVES[p.id];
    if (!d || !d.recoil) return;
    const c = p.charge || 0, k = duel.opts.shake, r = d.recoilFull ? d.recoil.map((x, i) => x + (d.recoilFull[i] - x) * c) : d.recoil;
    const g = (Math.PI / 180) * 22 * k;       // peak of the damped spring below ~ v / 22
    st.kick.p.v += r[0] * g * 2.2; st.kick.y.v += r[1] * g * 2.2; st.kick.r.v += r[2] * g * 2.2;
    st.kick.f.v += (d.fov || 0) * 22 * 2.2 / 72;
  });

  const api = {
    pose,
    /** Names the flourish key steps through (stage 1). */
    FLOURISHES: ['wrist', 'circle', 'reverse', 'finish'],
    reset() { st.serial = -1; st.init = false; for (const k in st.kick) { st.kick[k].x = st.kick[k].v = 0; } st.lit = 0; st.fov = 1; },
    frame(dt) {
      const P = ctx.player, alpha = ctx.time.alpha;
      const t = Math.max(0, act.t - (1 - alpha) * ctx.time.dt);
      const id = clipsR[act.id] ? act.id : 'idle';
      if (st.init) { lastR.p.copy(pose.R.p); lastR.q.copy(pose.R.q); lastL.p.copy(pose.L.p); lastL.q.copy(pose.L.q); }

      // ---- clips
      if (act.id === 'flourish') flourish(t, act.def.total); else sample(clipsR[id], t, outR);
      const lk = sample(clipsL[act.id] || clipsL.idle, t, outL);
      arms.lerpPose(arms.POSES[lk.a.name], arms.POSES[lk.b.name], lk.u, pose.L.fingers);

      // ---- carry the old pose across a change of action, fading out
      if (act.serial !== st.serial) {
        st.serial = act.serial;
        if (st.init) {
          st.dpR.subVectors(lastR.p, outR.p); st.dqR.copy(lastR.q).multiply(_q.copy(outR.q).invert());
          st.dpL.subVectors(lastL.p, outL.p); st.dqL.copy(lastL.q).multiply(_q.copy(outL.q).invert());
          st.blendT = 0;
        }
      } else st.blendT += dt;
      const w = (1 - clamp(st.blendT / BLEND, 0, 1)) ** 3;
      if (w > 0 && st.init) {
        // on the frame of the change the new action already shows: keep at most 70 % of the old pose
        const m = Math.min(0.7, w);
        outR.p.addScaledVector(st.dpR, m); outR.q.premultiply(_q.slerpQuaternions(ID, st.dqR, m));
        outL.p.addScaledVector(st.dpL, m); outL.q.premultiply(_q.slerpQuaternions(ID, st.dqL, m));
      }
      st.init = true;

      // ---- weight: sway behind the view, breathing, stride
      let dy = P.yaw - st.yaw, dp = P.pitch - st.pitch;
      st.yaw = P.yaw; st.pitch = P.pitch;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      if (dt > 0 && Math.abs(dy) < 0.5 && Math.abs(dp) < 0.5) {
        const calm = 1 - 0.85 * act.aim01;
        spring(st.sway.x, 130, 0.62, dt, clamp(dy / dt, -5, 5) * 0.011 * calm);
        spring(st.sway.y, 130, 0.62, dt, clamp(-dp / dt, -5, 5) * 0.009 * calm);
      }
      const calm = 1 - 0.9 * act.aim01, br = Math.sin(ctx.time.t * 1.9) * 0.0028 * calm, b = P.bob;
      _v.set(st.sway.x.x + b.x * 0.35 * calm, st.sway.y.x + br - Math.abs(b.y) * 0.3 * calm, 0);
      outR.p.add(_v); outL.p.addScaledVector(_v, 1.25); outL.p.y += Math.sin(ctx.time.t * 1.9 + 0.9) * 0.002;
      outR.q.premultiply(_q.setFromAxisAngle(_v.set(0, 1, 0), st.sway.x.x * -2.2));

      pose.R.p.copy(outR.p); pose.R.q.copy(outR.q); pose.L.p.copy(outL.p); pose.L.q.copy(outL.q);
      pose.scope01 = smooth(act.aim01);
      pose.strain01 = act.id === 'tether' ? 1 : 0;
      const tint = act.def.tint || TINT.steel, want = act.id === 'lance_aim' ? 0.12 + 0.88 * act.charge : act.id === 'idle' ? 0.0 : 1;
      st.lit += (want - st.lit) * (1 - Math.exp(-18 * dt));
      pose.runes.lit = st.lit; pose.runes.power = 1;
      pose.runes.color.lerp(_c.setRGB(...tint), 1 - Math.exp(-20 * dt));
      pose.vmFov = 56 - 4 * pose.scope01;

      // ---- camera: recoil springs and zoom (combat reads the aim ray without viewPunch)
      if (dt > 0) {
        const K = 480, Z = 0.72;
        P.viewPunch.pitch = spring(st.kick.p, K, Z, dt); P.viewPunch.yaw = spring(st.kick.y, K, Z, dt); P.viewPunch.roll = spring(st.kick.r, K, Z, dt);
        spring(st.kick.f, K, Z, dt);
      }
      P.fovScale = (1 + (MOVES.lance_aim.fovScale - 1) * pose.scope01) * (1 + st.kick.f.x);
    },
    stop() { ctx.player.viewPunch.pitch = ctx.player.viewPunch.yaw = ctx.player.viewPunch.roll = 0; ctx.player.fovScale = 1; },
  };
  const _c = new THREE.Color();
  return api;
}
