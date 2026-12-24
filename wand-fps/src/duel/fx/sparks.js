// OWNER: duel/fx. Sparks with real flight: drag, gravity, bounces on the floor (and on the plane of
// the wall that was struck). Simulated per tick on the action clock (they hang in the air during a
// hit-stop), drawn as motion-blurred streaks through the light batch.
import * as THREE from 'three';
import { KIND } from './shaders.js';

const CAP = 280;
const SHUTTER = 0.021;                       // s of flight one streak covers

export function createSparks(rng) {
  const pool = [];
  for (let i = 0; i < CAP; i++) pool.push({ on: false, p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Vector3(), age: 0, life: 1, w: 0.004, k: 1, col: [1, 1, 1], hot: [1, 1, 1], drag: 2, g: 9.8, floor: -1e9, wall: null, soft: 0, born: 0 });
  let head = 0, live = 0, peak = 0;
  const _d = new THREE.Vector3(), _u = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Vector3(), _c = [0, 0, 0];

  /**
   * n sparks from `at` around `dir` (unit). o: speed [lo, hi], cone (rad, half angle), flat: 0..1 squeezes the
   * cone into a fan that contains `plane` (unit, second axis of the fan), life [lo, hi], width, color, k (intensity),
   * ring 0..1 (0 = filled cone, near 1 = hollow: only its rim), gravity, drag, floor (y), wall {n, d}, pre (s already flown when born: a burst is never a dot on its first frame)
   */
  function spawn(at, dir, n, o) {
    _u.copy(o.plane || (Math.abs(dir.y) < 0.9 ? _w.set(0, 1, 0) : _w.set(1, 0, 0)));
    _u.addScaledVector(dir, -_u.dot(dir)); if (_u.lengthSq() < 1e-5) _u.set(dir.y, dir.z, dir.x).addScaledVector(dir, -(dir.y * dir.x + dir.z * dir.y + dir.x * dir.z)); _u.normalize();
    _w.crossVectors(dir, _u);
    const cone = o.cone ?? 0.6, flat = o.flat ?? 0;
    for (let i = 0; i < n; i++) {
      const s = pool[head]; head = (head + 1) % CAP;
      let a = rng.float(-1, 1);
      if (o.ring) {
        const th = rng.float(0, Math.PI * 2), rr = Math.tan(cone * (o.ring + (1 - o.ring) * rng.next()));
        _d.copy(dir).addScaledVector(_u, Math.cos(th) * rr).addScaledVector(_w, Math.sin(th) * rr).normalize(); a = 0;
      } else {
        const b = rng.float(-1, 1) * (1 - flat), ang = cone * a * Math.sqrt(Math.abs(a)), ang2 = cone * b * Math.sqrt(Math.abs(b));
        _d.copy(dir).addScaledVector(_u, Math.tan(ang)).addScaledVector(_w, Math.tan(ang2)).normalize();
      }
      const r = rng.next(), sp = o.speed[0] + (o.speed[1] - o.speed[0]) * r * (1 - 0.35 * Math.abs(a));
      s.on = true; s.age = 0; s.life = rng.float(o.life[0], o.life[1]); s.v.copy(_d).multiplyScalar(sp);
      s.p.copy(at).addScaledVector(s.v, (o.pre ?? 0.012) * rng.float(0.4, 1)); s.q.copy(at);
      s.w = (o.width ?? 0.005) * rng.float(0.6, 1.35); s.k = (o.k ?? 1) * rng.float(0.55, 1.25);
      s.col = o.color; s.end = o.end || o.color; s.drag = o.drag ?? 2.2; s.g = o.gravity ?? 9.8;
      s.floor = o.floor ?? -1e9; s.wall = o.wall || null; s.bounce = 0; s.org = o.pin ? null : s.q;
    }
  }
  function tick(dt) {
    live = 0;
    for (const s of pool) {
      if (!s.on) continue;
      s.age += dt;
      if (s.age >= s.life) { s.on = false; continue; }
      live++;
      const e = Math.exp(-s.drag * dt);
      s.v.multiplyScalar(e); s.v.y -= s.g * dt;
      s.p.addScaledVector(s.v, dt);
      if (s.p.y < s.floor + 0.006 && s.v.y < 0) {
        s.p.y = s.floor + 0.006; s.bounce++;
        s.v.y *= -(0.62 - 0.14 * Math.min(3, s.bounce)) * rng.float(0.6, 1); s.v.x *= 0.74; s.v.z *= 0.74;
        s.q.copy(s.p);
      }
      if (s.wall) {
        const d = s.p.dot(s.wall.n) + s.wall.d;
        if (d < 0.006) { s.p.addScaledVector(s.wall.n, 0.006 - d); const vn = s.v.dot(s.wall.n); if (vn < 0) { s.v.addScaledVector(s.wall.n, -1.5 * vn).multiplyScalar(0.7); s.q.copy(s.p); } }
      }
    }
    if (live > peak) peak = live;
  }
  function draw(B, eye, flash) {
    for (const s of pool) {
      if (!s.on) continue;
      const u = s.age / s.life, sp = s.v.length();
      if (sp < 0.02) continue;
      const len = Math.min(0.75, sp * SHUTTER + 0.012);
      _q.copy(s.p).addScaledVector(s.v, -len / sp);
      // never reach back behind the point it came from (birth, last bounce)
      const from = _d.subVectors(s.p, s.q).dot(s.v) / sp;
      if (from < len) _q.copy(s.p).addScaledVector(s.v, -Math.max(0.012, from) / sp);
      const f = (1 - u) * (1 - u * u), h = u * u;
      for (let i = 0; i < 3; i++) _c[i] = s.col[i] + (s.end[i] - s.col[i]) * h;
      const k = s.k * f * (0.35 + 0.65 * flash);
      const w = Math.min(s.w, 0.0021 * s.p.distanceTo(eye));     // a spark by the lens stays a thread
      B.seg(_q, s.p, w * 0.5, w, KIND.SPARK, _c, k * 0.4, k, 0, 1);
    }
  }
  return { spawn, tick, draw, pool, CAP, get live() { return live; }, get peak() { return peak; }, clear() { for (const s of pool) s.on = false; live = 0; } };
}
