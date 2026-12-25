// OWNER: duel/combat. The flash step: how fast, which way, and where on it the blade cuts.
//
//   speed   6.5 m in 0.16 s, not at one speed: the body is thrown (top speed within 40 ms), and the last
//           45 ms are a brake that hands over to the run. player.dash() knows constant speeds only, so it is
//           given the piece of every tick anew.
//   way     free ground: straight on. Where the foe, his arms or his blade are nearer to the line than a
//           head's breadth and a half (CLEAR), the shortest way round all of it: out to the side at once, along him, then
//           on where the keys point. He is looked at anew every tick, and where he will be when passed.
//   cut     the tick at which his flank slides through the reach of the blade, still well inside the picture
//           (found by running the way ahead when the dash starts). duel.act.cutT and act.dir tell motion.
//   charge  aimed at him from afar: straight at him, no brake to speak of; it ends on the tick he is touched.
import * as THREE from 'three';
import { MOVES, MELEE } from '../moves.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const RAD = Math.PI / 180, HZ = 120;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (x) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };

export const CLEAR = 0.88;              // m from the eye to his stone (0.6 is the promise, the rest is for what he does meanwhile)
const BLADE = 0.22;                     // m kept round his blade: it is flung out when the cut makes him start
const FLUNG = [0.8, 0.05, 1.12, 1.15, -0.25];   // hand and point of the flung blade: m to his right, m before him, twice; radius (the promise only, no more)
const LOOK = 0.055;                     // s his movement is carried on
export const STOP = MELEE.gap + 0.14;            // m between the two when a charge ends: his sword points at you
const MOST = 60;                        // m/s: the fastest a body is ever carried
const TOP = 0.2;                        // share of the time after which the dash is at its fastest

/** Way covered 0..1 after the share u 0..1 of the time, from a speed curve. */
function table(speed, n = 190) {
  const S = [0]; for (let i = 0; i < n; i++) S.push(S[i] + speed((i + 0.5) / n));
  const all = S[n];
  return (u) => { const x = clamp(u, 0, 1) * n, i = Math.min(n - 1, Math.floor(x)); return (S[i] + (S[i + 1] - S[i]) * (x - i)) / all; };
}
// m/s before scaling; the whole is scaled to 6.5 m in 19 ticks. The brake halves the speed every 1/60 s.
const free = table((u) => {
  const t = u * 19 / HZ, up = TOP * 0.158, brake = 0.12;
  if (t < brake) return t < up ? 38 + 22 * Math.sin((Math.PI / 2) * (t / up)) : 60 - 20 * smooth((t - 0.04) / (brake - 0.03));
  return Math.max(9.2, 40 * Math.exp(-(t - brake) / 0.017));
});
const charge = table((u) => (u < 0.2 ? 46 + 10 * Math.sin((Math.PI / 2) * (u / 0.2)) : u < 0.62 ? 56 : 56 - 30 * smooth((u - 0.62) / 0.38)));

export function createDash(ctx, duel, foeOf, body) {
  const P = ctx.player, def = MOVES.dash;
  const balls = [];                     // his body, arms, legs and blade as spheres: x y z, r, vx vy vz
  let sensed = -9;
  const R = { on: false, mode: 'free', wish: V(), side: 0, t: 0, time: 0.16, distance: 6.5, turn: 0, cut: null, wide: true, ended: -1 };
  const _d = V(), _e = V();

  // ------------------------------------------------------------------ what is in the way
  /** Spheres along every capsule of his body and along the blade. Their speed is the way since the last tick. */
  function sense() {
    const e = foeOf(), F = duel.foe, T = ctx.time.tick;
    if (!e || !F.bodyVolumes) { balls.length = 0; sensed = -9; return; }
    if (sensed === T) return;
    const dt = T - sensed === 1 ? Math.max(ctx.time.dt, 1e-4) : 0; sensed = T;
    let n = 0;
    const line = (a, b, r, m, top) => {
      for (let i = 0; i <= m; i++) {
        const u = i / m, x = a.x + (b.x - a.x) * u, y = a.y + (b.y - a.y) * u, z = a.z + (b.z - a.z) * u, o = balls[n];
        if (!o) balls[n] = { x, y, z, r, vx: 0, vy: 0, vz: 0 };
        else {
          if (dt > 0) { o.vx = clamp((x - o.x) / dt, -top, top); o.vy = clamp((y - o.y) / dt, -top, top); o.vz = clamp((z - o.z) / dt, -top, top); } else o.vx = o.vy = o.vz = 0;
          o.x = x; o.y = y; o.z = z; o.r = r;
        }
        n++;
      }
    };
    for (const v of F.bodyVolumes()) line(v.a, v.b, Math.max(v.rx || 0, v.rz || 0), 3, 14);
    const A = F.anchors;
    if (A && A.blade && A.tip) {
      line(A.blade, A.tip, BLADE, 6, 42);
      // cut in passing he starts, and his sword arm flies open to his right within a few ticks: that place is kept free as well
      const y = e.yaw || 0, fx = -Math.sin(y), fz = -Math.cos(y);
      const at = (o, right, on) => o.set(e.position.x - fz * right + fx * on, e.position.y + 1.15, e.position.z + fx * right + fz * on);
      line(at(_d, FLUNG[0], FLUNG[1]), at(_e, FLUNG[2], FLUNG[3]), FLUNG[4], 5, 0);
    }
    balls.length = n;
    for (let i = 0; i < n; i++) balls[i].flung = !!A && i >= n - 6;
  }
  /** m from a point to the nearest of his stone, `ahead` seconds from now. */
  function clearance(at, ahead = 0) {
    let best = 99;
    for (const o of balls) { if (o.flung) continue; const x = at.x - o.x - o.vx * ahead, y = at.y - o.y - o.vy * ahead, z = at.z - o.z - o.vz * ahead; best = Math.min(best, Math.sqrt(x * x + y * y + z * z) - o.r); }
    return best;
  }
  /**
   * Smallest turn (rad, + = to the left) off `w` to the side s (+1 left, -1 right) on which a straight line of
   * `len` metres from the eye at p stays clear of him. 0 = straight on; null = no way on this side.
   */
  function around(p, w, s, len, dt0 = 0) {
    const shut = [], h = Math.atan2(-w.x, -w.z);
    for (const o of balls) {
      if (o.flung && !R.wide) continue;
      let x = o.x - p.x, z = o.z - p.z;
      const near = Math.max(0, Math.hypot(x, z) - o.r - CLEAR), t = Math.min(LOOK, dt0 + near / 55);
      x += o.vx * t; z += o.vz * t;
      const y = o.y + o.vy * t - p.y, R2 = (o.r + CLEAR) ** 2 - y * y;
      if (R2 <= 0) continue;
      const d = Math.hypot(x, z), r = Math.sqrt(R2);
      if (d - r > len) continue;
      let b = Math.atan2(-x, -z) - h; b = Math.atan2(Math.sin(b), Math.cos(b));
      const half = d <= r ? Math.PI / 2 : Math.asin(r / d);
      shut.push([b - half, b + half]);
    }
    let a = 0;
    for (let i = 0; i < 40; i++) {
      let moved = false;
      for (const [lo, hi] of shut) for (const full of [0, Math.PI * 2, -Math.PI * 2]) if (a > lo + full + 1e-4 && a < hi + full - 1e-4) { a = s > 0 ? hi + full : lo + full; moved = true; }
      if (!moved) return Math.abs(a) < 150 * RAD ? a : null;
    }
    return null;
  }
  const turned = (w, a, out = V()) => out.set(w.x * Math.cos(a) + w.z * Math.sin(a), 0, w.z * Math.cos(a) - w.x * Math.sin(a));

  // ------------------------------------------------------------------ the cut in passing
  /**
   * Where the blade touches him from an eye at `eye`: the first of him between the middle of the picture and his
   * chest, a little way in from the rim. -> hit with .off (rad off the view, + right) or null
   */
  function flank(eye) {
    const e = foeOf();
    if (!e) return null;
    const f = P.forward(V()), chest = e.getAimPoint(V()).sub(eye), dir = V(), only = { team: 'player', statics: false };
    if (chest.length() > 2.6) return null;
    chest.normalize();
    const all = f.angleTo(chest), stepOf = Math.max(1, Math.ceil(all / (6 * RAD)));
    if (all > 100 * RAD) return null;
    let h = null;
    for (let i = 0; i <= stepOf; i++) {
      const at = (k) => ctx.physics.sphereCast(eye, dir.lerpVectors(f, chest, Math.min(1, k / stepOf)).normalize(), 0.05, 2.4, only);
      h = at(i);
      if (h && h.actor === e) { const in1 = at(i + 1); if (in1 && in1.actor === e) h = in1; break; }
      h = null;
    }
    if (!h) return null;
    const x = h.point.x - eye.x, z = h.point.z - eye.z, s = Math.sin(P.yaw), c = Math.cos(P.yaw);
    h.off = Math.atan2(x * c - z * s, -(x * s + z * c));
    h.angle = _d.subVectors(h.point, eye).angleTo(f);
    return h;
  }

  /** The same with .cost: how good a cut it is `j` moves into the dash, when the eye goes on to `then`. null: out of the picture or out of reach. */
  function rate(eye, then, j) {
    const h = flank(eye);
    if (!h || h.distance > 2.05) return null;
    const next = _d.subVectors(h.point, then).angleTo(P.forward(_e)) / RAD;            // the picture may be drawn a tick later: he must still be inside it
    if (next > 51 || h.angle > 44 * RAD) return null;
    h.cost = Math.abs(next - 33) / 14 + Math.max(0, 6 - j) * 0.6 + Math.max(0, j - 7) * 0.12 + Math.max(0, h.distance - 1.35) * 2.5;
    return h;
  }
  /** Is this the tick to cut? He moves too: up to three ticks before the planned one it is struck if the next would be worse; `due`: now, whatever there is. */
  function cutNow(due) {
    const j = Math.round(R.t * HZ) - 1, l = (free((R.t + 1 / HZ) / R.time) - free(R.t / R.time)) * R.distance, d = R.dir || R.wish;
    const then = V(P.eye.x + d.x * l, P.eye.y, P.eye.z + d.z * l), now = rate(P.eye, then, j);
    if (due) {
      if (now) return now;
      const h = flank(P.eye);                               // a little late: still good if the next picture has him in it. A cut nobody sees is none.
      return h && h.distance < 2.1 && _d.subVectors(h.point, then).angleTo(P.forward(_e)) < 58 * RAD ? h : null;
    }
    if (!now || R.t < 0.02) return null;
    const later = rate(then, V(then.x + d.x * l, then.y, then.z + d.z * l), j + 1);
    return !later || later.cost > now.cost + 0.05 ? now : null;
  }

  // ------------------------------------------------------------------ plan
  const ticksOf = (time) => Math.max(5, Math.round(time * HZ));
  /** Run the way ahead on side s: { eyes[], turns[], clear } (tick j = after j moves). */
  function rollOut(wish, s, n) {
    const eyes = [P.eye.clone()], turns = [];
    let least = 9, first = clearance(P.eye), rising = true;
    for (let j = 0; j < n; j++) {
      const p = eyes[j], done = free(j / n), a = around(p, wish, s, (1 - done) * def.distance + 0.3, 0);
      if (a === null) return null;
      turns.push(a);
      const d = turned(wish, a, _e), l = (free((j + 1) / n) - done) * def.distance;
      eyes.push(V(p.x + d.x * l, p.y, p.z + d.z * l));
      const c = clearance(eyes[j + 1], Math.min(LOOK, (j + 1) / HZ));
      if (c < 0.6 && c < first - 0.02) rising = false; first = Math.max(first, c);
      least = Math.min(least, c);
    }
    return { side: s, eyes, turns, least, rising };
  }
  /**
   * wish: flat unit vector where the keys point. straight: body.planCharge's verdict { dir, distance } or null.
   * swing: his blow is about to fall.
   * -> { mode, dir, distance, time, side, cutT, look } side +1 he goes by on the right; look = act.dir
   */
  function plan(wish, straight, swing = false) {
    sense();
    const P0 = P.position, tip = duel.foe.anchors && duel.foe.anchors.tip;
    // his blade is drawn back on one side and about to cross to the other: the side it leaves is the free one
    const leaves = swing && tip ? Math.sign(wish.x * (tip.z - P0.z) - wish.z * (tip.x - P0.x)) * -1 : 0;
    Object.assign(R, { mode: 'free', side: 0, cut: null, wide: true, wish: wish.clone(), distance: def.distance, time: ticksOf(def.time) / HZ, turn: 0 });
    if (straight) {
      Object.assign(R, { mode: 'charge', wish: straight.dir.clone(), distance: straight.distance, time: Math.max(5, Math.round((def.time * straight.distance / def.distance) * HZ)) / HZ });
      return { mode: 'charge', dir: straight.dir.clone(), distance: straight.distance, time: R.time, side: 0, cutT: R.time, look: straight.dir.clone(), to: P0.clone().addScaledVector(straight.dir, straight.distance) };
    }
    const n = Math.round(R.time * HZ), e = foeOf(), out = { mode: 'free', dir: wish.clone(), distance: R.distance, time: R.time, side: 0, cutT: -1, look: wish.clone(), to: P0.clone().addScaledVector(wish, R.distance) };
    if (!e || body.toFoe(_d).length() > R.distance + 2.5) return out;
    // he belongs on the right, where the blade is: the way round on the left may be a little longer; a wall decides otherwise
    const cost = (r) => {
      if (!r) return 1e9;
      const dir = turned(wish, r.turns[0], V()), room = r.turns[0] === 0 ? 9 : duel.arena.room(P0, dir.x, dir.z);
      return Math.max(...r.turns.map(Math.abs)) + (leaves ? (r.side === leaves ? -3 : 0) : r.side < 0 ? 14 * RAD : 0) + (r.rising ? 0 : 0.8) + Math.max(0, 0.62 - r.least) * 2.5 + (room < 2.2 ? (2.2 - room) * 1.5 : 0);
    };
    // wide enough for the arm he flings out; where that would take him out of reach, only round what is there
    let r = null, best = null;
    for (const wide of [true, false]) {
      R.wide = wide;
      const L = rollOut(wish, 1, n), K = rollOut(wish, -1, n);
      if (!L && !K) continue;
      r = cost(L) <= cost(K) ? L : K;
      // the tick of the cut: his flank inside the picture and within the blade; late enough for the arm to get there
      let least = 1e9;
      for (let j = 2; j < n - 2; j++) {
        const h = rate(r.eyes[j], r.eyes[j + 1], j);
        if (h && h.cost < least) { least = h.cost; best = { j, h }; }
      }
      if (best) break;
    }
    if (!r) return out;
    R.side = r.side;
    out.dir = turned(wish, r.turns[0], V());
    out.to.copy(r.eyes[n]).setY(P0.y);
    if (best) {
      out.mode = 'pass'; out.side = best.h.off >= 0 ? 1 : -1;
      out.cutT = (best.j + 1) / HZ;                             // the action is one tick old when the body first moves
      R.cut = { eye: r.eyes[best.j].clone(), at: best.h.point.clone(), t: out.cutT };
      // motion reads the bearing of the cut from act.dir (+ side · atan2(clear, cutAhead)): make it the true one
      const go = best.h.off - out.side * Math.atan2(def.clear, def.cutAhead), s = Math.sin(P.yaw), c = Math.cos(P.yaw);
      out.look = V(-s * Math.cos(go) + c * Math.sin(go), 0, -c * Math.cos(go) - s * Math.sin(go));
    } else if (r.turns.some((a) => a !== 0)) out.side = 0;
    R.mode = out.mode === 'pass' ? 'pass' : 'free';
    return out;
  }

  // ------------------------------------------------------------------ run
  /** Give player.dash its piece for the next tick. */
  function piece() {
    const dt = ctx.time.slow / HZ, u0 = R.t / R.time, u1 = Math.min(1, (R.t + dt) / R.time), S = R.mode === 'charge' ? charge : free;
    let left = 1 - S(u0), l = (S(u1) - S(u0)) * R.distance, dir = R.wish;
    if (R.mode === 'charge') {
      const d = body.toFoe(_d);
      if (d) { const far = d.length() - STOP; dir = d.normalize().clone(); l = left > 1e-6 ? Math.min(Math.max(0, far) * (S(u1) - S(u0)) / left, MOST * dt) : 0; }      // he moves: the rest of the way is shared out anew, but nobody jumps after him
    } else if (R.side) {
      sense();
      const a = around(P.eye, R.wish, R.side, left * R.distance + 0.3);
      R.turn = a === null ? R.side * 90 * RAD : a;
      dir = turned(R.wish, R.turn, V());
    }
    const last = u1 >= 1 - 1e-6;
    // brushing the edge of the floor he glides along it: pushed into it at this speed he would catch on the pier behind
    _d.copy(P.position).addScaledVector(dir, l); duel.arena.clamp(_d).sub(P.position).setY(0);
    const offX = Math.abs(dir.x * l - _d.x) > 1e-6, offZ = Math.abs(dir.z * l - _d.z) > 1e-6;
    if ((offX || offZ) && (!offX || Math.abs(dir.x) < 0.5) && (!offZ || Math.abs(dir.z) < 0.5) && _d.length() > 1e-4) { l = _d.length(); dir = _d.clone().divideScalar(l); }
    R.t += dt; R.dir = dir.clone();
    const dur = Math.max(1 / HZ, (last ? 1 : 2) * dt);
    P.dash(dir, Math.max(1e-4, (l / dt) * dur), dur);
    if (last) R.on = false;
  }

  return {
    run: R, balls, sense, clearance, flank, cutNow, plan,
    /** Speed (m/s) at the share u of a full dash, for the tests. */
    speed: (u) => ((free(Math.min(1, u + 0.004)) - free(Math.max(0, u - 0.004))) / (Math.min(1, u + 0.004) - Math.max(0, u - 0.004))) * def.distance / (ticksOf(def.time) / HZ),
    start() { R.on = true; R.t = 0; R.ended = -1; piece(); return P.dashing; },
    /** Every tick while the dash runs, after the player has moved. True on the tick the body has come to its end, or against something. */
    step() {
      if (R.ended >= 0) return false;
      if (R.on && !P.dashing) { R.on = false; R.ended = ctx.time.tick; return true; }           // a wall
      if (R.on && R.mode === 'charge') {
        const d = body.toFoe(_d);
        if (d && d.length() <= STOP + 0.03) { R.on = false; R.ended = ctx.time.tick; P.dash(R.dir, 1e-4, 1 / HZ); return true; }
      }
      if (R.on) { piece(); return false; }
      if (!P.dashing) { R.ended = ctx.time.tick; return true; }
      return false;
    },
    stop() { R.on = false; if (R.ended < 0) R.ended = ctx.time.tick; },
    reset() { R.on = false; R.ended = 0; R.cut = null; balls.length = 0; sensed = -9; },
  };
}
