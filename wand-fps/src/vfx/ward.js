// OWNER: vfx. Ward shield bubble (수호 결계) and blink (점멸) continuous
// effects. The ward look follows every ward registered in ctx.spells.wards:
// a frontal hemisphere shell (fresnel rim, hex lattice, rune band, grow-in from
// the centre, hit ripples from ward.hits / lastHit, hex-cell dissolve on
// despawn), a rune circle on the floor, drifting glints and a held fill light.
// Blink: departure afterimage / sigil (fx.blinkStart), speed lines streaming
// past the camera while player.dashing, arrival burst when the dash ends.
import * as THREE from 'three';
import { CELL, CURVES } from './atlas.js';
import { F } from './pool.js';

const Z = new THREE.Vector3(0, 0, 1);
const GROW = 0.3, END = 0.5;
const COL_LATTICE = [0.55, 0.85, 1.9];
const COL_RIM = [1.5, 1.05, 0.42];

export function createWards(ctx, core, fx) {
  const { pools } = core;
  const R = ctx.rng('vfx:ward');
  const tracked = [];
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion();
  const stats = { started: 0, ended: 0, hits: 0 };

  function start(w, t) {
    const sh = core.acquireShell('ward');
    const fl = fx.floorUnder(w.center, 3);
    const s = {
      w, shell: sh, born: t, endT: -1, hitsSeen: w.hits || 0, hits: [], acc: 0,
      floor: fl ? { p: fl.point.clone(), n: fl.n.clone() } : null,
      light: core.holdLight(w.center, [0.6, 0.72, 1.0], 1.6, 4.5),
      center: w.center.clone(), axis: (w.axis || Z).clone().normalize(), radius: w.radius || 1.25,
    };
    if (sh) {
      sh.U.uMode.value = 0; sh.U.uGrow.value = 0; sh.U.uAlpha.value = 1; sh.U.uDissolve.value = 0; sh.U.uSpin.value = 0;
      sh.U.uColA.value.setRGB(...COL_LATTICE); sh.U.uColB.value.setRGB(...COL_RIM);
      for (const h of sh.U.uHits.value) h.set(0, 0, 0, -1);
    }
    tracked.push(s);
    stats.started++;
    // spawn burst
    const c = s.center, n = s.axis;
    fx.glow('add', c, 0.3, 1.8, 0.3, [0.9, 1.2, 2.4], CELL.glow, CURVES.flash);
    for (let i = 0; i < 36; i++) {
      fx.cone(n, 1.5, _a);
      _b.copy(c).addScaledVector(_a, s.radius);
      fx.motes(_b, 1, { color: R.chance(0.4) ? [3.2, 2.2, 0.8] : [1.4, 1.9, 3.8], speed: [0.3, 1.2], dir: _a, cone: 0.4, size: [0.01, 0.024], life: [0.5, 1.0], gravity: -0.2, drag: 2, cell: CELL.diamond, curve: CURVES.mote, twinkle: true, flow: 0.3 });
    }
    if (s.floor) {
      fx.planar('add', _b.copy(s.floor.p).addScaledVector(s.floor.n, 0.03), s.floor.n, 0.2, s.radius * 1.6, 0.45, [1.4, 1.0, 0.4], CELL.ring, CURVES.ring);
    }
    core.flash(c, [0.65, 0.78, 1.0], 6, 5, 0.3);
  }

  function end(s, t) {
    s.endT = t;
    stats.ended++;
    if (s.light) { core.releaseLight(s.light); s.light = null; }
    // shatter into glints and rune shards
    const c = s.center, n = s.axis;
    for (let i = 0; i < 46; i++) {
      fx.cone(n, 1.5, _a);
      _b.copy(c).addScaledVector(_a, s.radius);
      fx.motes(_b, 1, { color: R.chance(0.35) ? [3.2, 2.2, 0.8] : [1.3, 1.8, 3.6], speed: [0.6, 2.2], dir: _a, cone: 0.6, size: [0.01, 0.026], life: [0.5, 1.1], gravity: 1.5, drag: 1.5, cell: CELL.diamond, curve: CURVES.mote, twinkle: true, flow: 0.2 });
    }
    for (let i = 0; i < 8; i++) {
      fx.cone(n, 1.4, _a);
      _b.copy(c).addScaledVector(_a, s.radius);
      const w = pools.add.begin(ctx.time.t);
      if (!w) break;
      w.posV(_b).vel(_a.x * 0.8, _a.y * 0.8 + 0.3, _a.z * 0.8).life(R.float(0.6, 0.9)).phys(0.5, 1.5, 0.2, 1)
        .size(0.06, 0.1, R.float(-0.5, 0.5), R.float(-2, 2)).col(1.4, 1.0, 0.4, 1).tex(CELL.glyph0 + R.int(0, 4), CURVES.mote, F.BILL, R.next()).extra(0, 1, 0, 0.2);
    }
    core.flash(c, [0.65, 0.78, 1.0], 4, 4.5, 0.25);
  }

  function frame(t) {
    const list = (ctx.spells && ctx.spells.wards) || [];
    for (const w of list) if (w.active !== false && !tracked.some((s) => s.w === w)) start(w, t);
    for (const s of tracked) if (s.endT < 0 && (!list.includes(s.w) || s.w.active === false)) end(s, t);
    for (let i = tracked.length - 1; i >= 0; i--) {
      const s = tracked[i];
      const w = s.w;
      const ending = s.endT >= 0;
      const ue = ending ? (t - s.endT) / END : 0;
      if (ue >= 1) {
        core.releaseShell(s.shell);
        tracked.splice(i, 1);
        continue;
      }
      if (!ending) { s.center.copy(w.center); s.axis.copy(w.axis || Z).normalize(); s.radius = w.radius || s.radius; }
      const ug = Math.min(1, (t - s.born) / GROW);
      const grow = 1 - Math.pow(1 - ug, 3);
      // hits
      if ((w.hits || 0) > s.hitsSeen) {
        s.hitsSeen = w.hits;
        s.hits.unshift({ p: w.lastHit ? w.lastHit.clone() : s.center.clone(), t: w.lastHitT ?? t });
        if (s.hits.length > 4) s.hits.length = 4;
        stats.hits++;
      }
      const sh = s.shell;
      if (sh) {
        sh.mesh.visible = true;
        sh.mesh.position.copy(s.center);
        sh.mesh.quaternion.copy(_q.setFromUnitVectors(Z, s.axis));
        sh.mesh.scale.setScalar(s.radius * (0.92 + 0.08 * grow));
        sh.U.uGrow.value = grow;
        sh.U.uDissolve.value = ending ? Math.min(1, ue * 1.15) : 0;
        sh.U.uAlpha.value = ending ? (1 - ue) * (1 + 1.5 * Math.exp(-ue * 8)) : 1 + 0.8 * Math.exp(-(t - s.born) * 6);
        sh.U.uTime.value = t;
        const H = sh.U.uHits.value;
        for (let k = 0; k < 4; k++) {
          const h = s.hits[k];
          if (h) H[k].set(h.p.x, h.p.y, h.p.z, t - h.t); else H[k].set(0, 0, 0, -1);
        }
      }
      const vis = ending ? 1 - ue : grow;
      // floor rune circle
      if (s.floor) {
        const w2 = pools.dyn.begin(t - 1e-3);
        if (w2) {
          fx.basis(s.floor.n, _a, _b);
          const fp = s.floor.p;
          w2.pos(fp.x + s.floor.n.x * 0.025, fp.y + s.floor.n.y * 0.025, fp.z + s.floor.n.z * 0.025).life(1e5)
            .size(s.radius * 1.05 * (0.6 + 0.4 * grow), s.radius, t * 0.25, 0).col(COL_RIM[0] * 0.4 * vis, COL_RIM[1] * 0.4 * vis, COL_RIM[2] * 0.4 * vis, 1)
            .tex(CELL.circleWard, CURVES.flat, F.PLANAR, 0).axis(s.floor.n.x, s.floor.n.y, s.floor.n.z, 0).tan(_a.x, _a.y, _a.z, 1).extra(0, 1, 0, 0);
        }
      }
      if (s.light) core.moveLight(s.light, s.center, 1.6 + 2.5 * Math.exp(-(t - (s.hits[0] ? s.hits[0].t : -9)) * 6));
      // drifting glints off the shell
      if (!ending) {
        s.acc += ctx.time.frameDt * 26;
        while (s.acc >= 1) {
          s.acc -= 1;
          fx.cone(s.axis, 1.45, _a);
          if (_a.dot(s.axis) > 1 - grow * 1.03) {
            _b.copy(s.center).addScaledVector(_a, s.radius);
            fx.motes(_b, 1, { t, color: R.chance(0.3) ? [2.6, 1.8, 0.65] : [1.1, 1.5, 3.0], speed: [0.05, 0.3], dir: _a, size: [0.006, 0.014], life: [0.6, 1.2], gravity: -0.25, drag: 1.5, cell: CELL.diamond, curve: CURVES.mote, twinkle: true, flow: 0.25 });
          }
        }
      }
    }
  }
  function clear() {
    for (const s of tracked) { core.releaseShell(s.shell); if (s.light) core.releaseLight(s.light); }
    tracked.length = 0;
  }

  // ------------------------------------------------------------ blink
  const _up = new THREE.Vector3(), _fw = new THREE.Vector3();
  const blink = { active: false, from: new THREE.Vector3(), dir: new THREE.Vector3(), t0: 0, acc: 0, last: new THREE.Vector3() };
  function blinkUse(e) {
    const from = e.position || (ctx.player && ctx.player.position);
    if (!from) return;
    const dir = e.direction || new THREE.Vector3(0, 0, -1);
    fx.blinkStart(from, dir);
    blink.active = true; blink.from.copy(from); blink.dir.copy(dir).normalize(); blink.t0 = ctx.time.t; blink.acc = 0;
    blink.last.copy(from);
  }
  function blinkFrame(t) {
    if (!blink.active) return;
    const pl = ctx.player;
    const cam = ctx.render.camera;
    const dashing = pl && pl.dashing;
    const age = ctx.time.t - blink.t0;
    if (!dashing && age > 0.05) {
      blink.active = false;
      fx.blinkEnd(pl ? pl.position : blink.last);
      return;
    }
    if (age > 1.0) { blink.active = false; return; }
    // path sparkles (a continuous body streak read as smeared blobs from first person: dropped)
    if (pl) {
      // sparkles shed along the path
      blink.acc += _a.copy(pl.position).sub(blink.last).length() / 0.12;
      while (blink.acc >= 1) {
        blink.acc -= 1;
        _b.copy(blink.last).lerp(pl.position, R.next()); _b.y += R.float(0.2, 1.7);
        fx.motes(_b, 1, { t, color: R.chance(0.3) ? [3.2, 2.2, 0.8] : [1.4, 1.9, 3.4], speed: [0.1, 0.5], size: [0.008, 0.02], life: [0.35, 0.7], gravity: -0.2, drag: 2, cell: CELL.diamond, curve: CURVES.mote, twinkle: true, flow: 0.3 });
      }
      blink.last.copy(pl.position);
    }
    // speed lines streaming past the camera
    if (cam) {
      const m = cam.matrixWorld.elements;
      const right = _a.set(m[0], m[1], m[2]).normalize();
      const up = _up.set(m[4], m[5], m[6]).normalize();
      const fwd = _fw.set(-m[8], -m[9], -m[10]).normalize();
      const d = blink.dir;
      for (let i = 0; i < 10; i++) {
        const ang = R.float(0, Math.PI * 2), rad = R.float(0.45, 0.95);
        const ahead = R.float(1.0, 3.0);
        _b.copy(cam.position).addScaledVector(fwd, ahead).addScaledVector(right, Math.cos(ang) * rad * ahead * 0.75).addScaledVector(up, Math.sin(ang) * rad * ahead * 0.42);
        const w = pools.add.begin(t);
        if (!w) break;
        const sp = R.float(28, 45);
        w.posV(_b).vel(-d.x * sp, -d.y * sp, -d.z * sp).life(R.float(0.06, 0.12)).phys(0, 0, 0, 1).size(0.004, 0.003, 0, 0)
          .col(0.7, 0.9, 1.6, 1).tex(CELL.speedLine, CURVES.spark, F.STRETCH, R.next()).axis(0.04, 1.8, 0.25, 0).extra(0, 1, 0, 0.3);
      }
    }
  }

  return { frame, clear, stats, tracked, blinkUse, blinkFrame, blink };
}
