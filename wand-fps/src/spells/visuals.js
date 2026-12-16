// OWNER: weapons (spells). Built-in FALLBACK projectile look, used only while
// ctx.vfx still returns its no-op stub: hot core + halo + velocity streak per
// projectile, impact / explosion flashes. Everything is one additive sprite
// batch in the world scene (1 draw call, material created at boot).
import * as THREE from 'three';
import { SpriteBatch, spriteMaterial, SPR } from './sprites.js';

export function createFallbackVisuals(ctx, { enabled = true } = {}) {
  const mat = spriteMaterial('spells:fallback');
  const batch = new SpriteBatch(768, mat, 'spells:fallback');
  ctx.render.scene.add(batch.mesh);
  const live = new Set();
  const flashes = [];
  const camR = new THREE.Vector3(), camU = new THREE.Vector3(), camP = new THREE.Vector3();
  const _t = new THREE.Vector3(), _h = new THREE.Vector3(), _d = new THREE.Vector3();
  const _pr = new THREE.Vector3(), _pu = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);

  function create(kind) {
    const def = ctx.spells.kinds[kind];
    const v = def.visual;
    const e = {
      kind, def, v, pos: new THREE.Vector3(), vel: new THREE.Vector3(), start: null, age: 0, spin: 0,
      update(position, velocity, dt) {
        if (!e.start) e.start = position.clone();
        e.pos.copy(position); e.vel.copy(velocity); e.age += dt;
      },
      impact() {},
      dispose() { live.delete(e); },
    };
    live.add(e);
    return e;
  }

  function addFlash(pos, color, size, life, cell, grow = 0.4, normal = null) {
    if (flashes.length > 96) flashes.shift();
    flashes.push({ pos: pos.clone(), color, size, life, t: 0, cell, grow, normal: normal ? normal.clone() : null });
  }

  return {
    batch,
    create,
    impact(pos, def, scale = 1, normal = null) {
      const v = def.visual || {};
      const c = v.flashColor || [3, 3, 3];
      const at = normal ? _h.copy(pos).addScaledVector(normal, 0.04) : pos;
      addFlash(at, c, (v.flash || 0.4) * scale, 0.11, SPR.star, 0.5);
      addFlash(at, [c[0] * 0.5, c[1] * 0.5, c[2] * 0.5], (v.flash || 0.4) * 2.2 * scale, 0.18, SPR.glow, 0.3);
    },
    explosion(pos, def) {
      const v = def.visual || {};
      const c = v.flashColor || [3, 3, 3];
      const R = (def.explode && def.explode.radius) || 4;
      const s = (v.flash || 3) / 4.2;
      addFlash(pos, [c[0] * 0.55, c[1] * 0.55, c[2] * 0.55], 1.5 * s, 0.34, SPR.flare, 0.8);
      addFlash(pos, [c[0] * 0.35, c[1] * 0.35, c[2] * 0.35], 2.2 * s, 0.45, SPR.glow, 0.5);
      // expanding shock ring lies flat (horizontal) and reaches the blast radius
      addFlash(pos, [c[0] * 0.45, c[1] * 0.45, c[2] * 0.45], R * 0.18, 0.42, SPR.ring, 4.4, UP);
      addFlash(pos, [c[0] * 1.2, c[1] * 1.2, c[2] * 1.2], 0.55 * s, 0.14, SPR.core, 0.6);
    },
    tick(dt) {
      for (let i = flashes.length - 1; i >= 0; i--) { flashes[i].t += dt; if (flashes[i].t >= flashes[i].life) flashes.splice(i, 1); }
    },
    render() {
      batch.begin();
      if (!enabled) { batch.end(); return; }
      const cam = ctx.render.camera;
      const m = cam.matrixWorld.elements;
      camR.set(m[0], m[1], m[2]).normalize();
      camU.set(m[4], m[5], m[6]).normalize();
      camP.setFromMatrixPosition(cam.matrixWorld);
      const T = ctx.time.t;
      for (const e of live) {
        const v = e.v;
        if (!e.start) continue;
        const sp = e.vel.length();
        if (sp < 1e-6) continue;
        _d.copy(e.vel).multiplyScalar(1 / sp);
        const [r, g, b] = v.color;
        const travelled = e.pos.distanceTo(e.start);
        const len = Math.min(v.trailMax, sp * v.trail, travelled + v.core);
        _t.copy(e.pos).addScaledVector(_d, -len);
        _h.copy(e.pos).addScaledVector(_d, v.core * 0.6);
        if (len > 0.02) {
          batch.axial(_t, _h, camP, v.width * 2.2, SPR.streak, r * 0.35, g * 0.35, b * 0.35, 1);
          batch.axial(_t, _h, camP, v.width, SPR.streak, r, g, b, 1);
        }
        if (v.orb) {
          const spin = T * 2.6;
          // swell out of the caster's hand over the first metres so it never fills the screen
          const gs = Math.min(1, 0.3 + travelled / 4);
          const cs = v.core * gs;
          batch.billboard(e.pos, camR, camU, cs * 1.6, cs * 1.6, -spin * 0.5, SPR.glow, r * 0.3, g * 0.3, b * 0.3, 1);
          batch.billboard(e.pos, camR, camU, cs * 0.95, cs * 0.95, spin, SPR.rune0 + 3, r * 0.55, g * 0.55, b * 0.55, 1);
          batch.billboard(e.pos, camR, camU, cs * 1.15, cs * 1.15, -spin, SPR.ring, r * 0.45, g * 0.45, b * 0.45, 1);
          batch.billboard(e.pos, camR, camU, cs * 0.45, cs * 0.45, 0, SPR.core, r * 1.4, g * 1.4, b * 1.4, 1);
        } else {
          batch.billboard(e.pos, camR, camU, v.core * 3.2, v.core * 3.2, 0, SPR.glow, r * 0.16, g * 0.16, b * 0.16, 1);
          batch.billboard(e.pos, camR, camU, v.core, v.core, 0, SPR.core, r, g, b, 1);
        }
      }
      for (const f of flashes) {
        const u = f.t / f.life;
        const a = (1 - u) * (1 - u);
        const s = f.size * (1 + f.grow * u);
        if (f.normal) {
          // planar flash: quad in the plane perpendicular to f.normal
          _pr.set(0, 0, 1); if (Math.abs(f.normal.z) > 0.9) _pr.set(1, 0, 0);
          _pr.cross(f.normal).normalize();
          _pu.crossVectors(f.normal, _pr);
          batch.billboard(f.pos, _pr, _pu, s, s, 0, f.cell, f.color[0], f.color[1], f.color[2], a);
        } else {
          batch.billboard(f.pos, camR, camU, s, s, f.cell === SPR.star ? u * 0.6 : 0, f.cell, f.color[0], f.color[1], f.color[2], a);
        }
      }
      batch.end();
    },
  };
}
