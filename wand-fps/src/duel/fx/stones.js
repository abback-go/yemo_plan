// OWNER: duel/fx. Stone thrown off by a blow: 3D chunks from a hand-sized shard down to grit, thrown
// along the cut, tumbling, bouncing, coming to rest. Own pool (the shared chunk pool is rebuilt inside
// vfx.preRender), same program as the vfx chunks. Lit by the place they were born in plus the flash of
// the blow that threw them. Clock: action time.
import * as THREE from 'three';
import { Pool, chunkGeometry } from '../../vfx/pool.js';
import { CURVES } from '../../vfx/atlas.js';

const CAP = 96;
const V = () => new THREE.Vector3();
const ALBEDO = [0.36, 0.335, 0.31];

export function createStones(ctx, core, rng) {
  const mat = core.particleMaterial('duel:stones', 1, { transparent: false, depthWrite: true, depthTest: true, side: THREE.FrontSide, blending: THREE.NormalBlending });
  const pool = new Pool('duel:stones', CAP, chunkGeometry(rng), mat, 'dynamic');
  pool.mesh.name = 'duel:stones';
  pool.mesh.onBeforeRender = (r, s, c) => core.setOut(r, c);
  const list = [];
  const _d = V(), _u = V(), _w = V(), _k = V();
  const LT = { amb: [0, 0, 0], key: [0, 0, 0], dir: V() };
  let peak = 0;

  /**
   * n pieces from `at` around `dir`. o: size [smallest, biggest] (m; small ones are common: power law),
   * speed [lo, hi] (big ones are slower), cone, floor (y), hot 0..1 (share with glowing cracks), life, spread (m)
   */
  function spawn(at, dir, n, o) {
    core.lightAt(at, o.albedo || ALBEDO, LT);
    _u.set(dir.y, dir.z, dir.x); _u.addScaledVector(dir, -_u.dot(dir)).normalize(); _w.crossVectors(dir, _u);
    const T = ctx.time.t;
    for (let i = 0; i < n; i++) {
      if (list.length >= CAP) list.shift();
      // the first piece of a blow is its biggest, the rest fall off fast
      const f = i === 0 ? 1 : Math.pow(rng.next(), 2.6) * 0.8;
      const s = o.size[0] + (o.size[1] - o.size[0]) * f;
      const cone = (o.cone ?? 0.6) * (0.55 + 0.45 * (1 - f)), a = rng.float(0, Math.PI * 2), r = Math.tan(cone * Math.sqrt(rng.next()));
      _d.copy(dir).addScaledVector(_u, Math.cos(a) * r).addScaledVector(_w, Math.sin(a) * r).normalize();
      const sp = (o.speed[0] + (o.speed[1] - o.speed[0]) * Math.pow(rng.next(), 0.7)) * (1 - 0.45 * f);
      list.push({
        p: at.clone().addScaledVector(_u, rng.float(-1, 1) * (o.spread ?? 0.05)).addScaledVector(_w, rng.float(-1, 1) * (o.spread ?? 0.05)).addScaledVector(_d, sp * 0.012),
        v: _d.clone().multiplyScalar(sp), born: T, life: (o.life ?? 1.5) * rng.float(0.65, 1.1) * (0.8 + 0.5 * f), size: s,
        ys: rng.float(0.42, 0.95), zs: rng.float(0.65, 1.7), rot: rng.float(0, 6.28), rv: rng.float(9, 26) * (rng.chance(0.5) ? 1 : -1) * (1 - 0.5 * f),
        seed: rng.next(), floor: o.floor ?? -1e9, amb: LT.amb.slice(), key: LT.key.slice(), dir: LT.dir.clone(),
        heat: rng.next() < (o.hot ?? 0) ? rng.float(0.7, 1.5) : 0, rest: false,
      });
    }
    if (list.length > peak) peak = list.length;
  }
  function tick(dt) {
    const T = ctx.time.t;
    for (let i = list.length - 1; i >= 0; i--) {
      const c = list[i];
      if (T - c.born > c.life) { list.splice(i, 1); continue; }
      if (c.rest) continue;
      c.v.y -= 11.5 * dt;
      c.v.multiplyScalar(Math.exp(-0.35 * dt));
      c.p.addScaledVector(c.v, dt); c.rot += c.rv * dt;
      const lo = c.floor + c.size * 0.42;
      if (c.p.y < lo) {
        c.p.y = lo;
        if (Math.abs(c.v.y) < 0.9) { c.v.set(0, 0, 0); c.rest = true; }
        else { c.v.y *= -0.34; c.v.x *= 0.6; c.v.z *= 0.6; c.rv *= -0.55; }
      }
    }
  }
  /** lights: [{ p, c:[r,g,b], i (cd) }] = the flashes alive this frame. */
  function draw(lights) {
    pool.reset();
    for (const c of list) {
      const w = pool.begin(c.born);
      if (!w) break;
      let kr = c.key[0], kg = c.key[1], kb = c.key[2], lum = kr + kg + kb;
      _d.copy(c.dir);
      for (const L of lights) {
        if (!(L.i > 0.01)) continue;
        _k.subVectors(L.p, c.p); const d2 = Math.max(0.12, _k.lengthSq()), e = L.i / d2 * 0.05;
        kr += L.c[0] * e; kg += L.c[1] * e; kb += L.c[2] * e;
        const l = (L.c[0] + L.c[1] + L.c[2]) * e;
        _d.multiplyScalar(lum).addScaledVector(_k.multiplyScalar(1 / Math.sqrt(d2)), l); lum += l;
        if (_d.lengthSq() > 1e-9) _d.normalize(); else _d.set(0, 1, 0);
      }
      const m = 0.85;                                    // flash light never burns a chip to white
      w.posV(c.p).life(c.life).size(c.size, c.size, c.rot, 0).col(c.amb[0], c.amb[1], c.amb[2], 1)
        .tex(0, c.heat ? CURVES.chunkHot : CURVES.chunk, 0, c.seed).axis(_d.x, _d.y, _d.z, c.zs).tan(Math.min(m, kr), Math.min(m, kg), Math.min(m, kb), c.ys).extra(1, 1, 0, c.heat);
    }
    pool.flush();
    pool.mesh.visible = pool.n > 0;
  }
  return { mesh: pool.mesh, spawn, tick, draw, list, CAP, get peak() { return peak; }, clear() { list.length = 0; } };
}
