// OWNER: duel/fx. Real light from the sword, the palm and the blows, out of the fixed flash pool of 6
// (the number of lights in the scene never changes). At most four are ours at a time: blade and palm
// for as long as they glow, one mover (sword-light, lance, returned shard), one for the last blow. The
// envelopes run on real time and are written after lighting.preRender, so a flash lives and dies on the
// frame it should even inside a hit-stop.
import * as THREE from 'three';

export function createLights(ctx) {
  const slots = {};
  const color = new THREE.Color();
  for (const k of ['blade', 'palm', 'mover', 'blow']) slots[k] = { k, l: null, p: new THREE.Vector3(), c: [1, 1, 1], i: 0, d: 7, env: null };

  const mine = (s) => s.l && s.l.userData.duelSlot === s && s.l.userData.life >= 1e8;
  function claim(s) {
    // a free one only: never steal a light somebody else still uses
    if (!ctx.lighting.pool.some((l) => l.userData.ttl <= 0)) return false;
    color.setRGB(s.c[0], s.c[1], s.c[2]);
    s.l = ctx.lighting.flash(s.p, color, s.i, s.d, 1e9);
    s.l.userData.duelSlot = s;
    return true;
  }
  function free(s) {
    if (mine(s)) { const u = s.l.userData; u.ttl = 0; u.life = 1; u.peak = 0; u.duelSlot = null; s.l.intensity = 0; }
    s.l = null;
  }
  function push(s) {
    if (!(s.i > 0.004)) { if (s.k !== 'blade') free(s); else if (mine(s)) { s.l.intensity = 0; s.l.userData.peak = 0; } return; }
    if (!mine(s) && !claim(s)) return;
    s.l.position.copy(s.p); s.l.color.setRGB(s.c[0], s.c[1], s.c[2]); s.l.distance = s.d; s.l.intensity = s.i; s.l.userData.peak = s.i;
  }
  return {
    slots,
    /** Set a steady light for this frame (i = candela; 0 lets it go). */
    set(k, p, c, i, d) { const s = slots[k]; if (p) s.p.copy(p); if (c) { s.c[0] = c[0]; s.c[1] = c[1]; s.c[2] = c[2]; } if (d) s.d = d; s.i = i; },
    /** Flash that starts at full power now and falls off: hold s at the peak, then exponential with time constant tau. */
    flash(p, c, i, d, hold, tau) {
      const s = slots.blow;
      if (s.env && s.i > i * 1.6) return;                 // a bigger blow is still shining
      this.set('blow', p, c, i, d); s.env = { peak: i, age: 0, hold, tau };
      push(s);
    },
    tick(dt) {
      const s = slots.blow, e = s.env;
      if (!e) return;
      e.age += dt;
      s.i = e.peak * (e.age <= e.hold ? 1 : Math.exp(-(e.age - e.hold) / e.tau));
      if (s.i < e.peak * 0.012) { s.i = 0; s.env = null; }
    },
    /** Run fn as if our lights were off: dust and stone take the light of the hall when they are born, not of the flash beside them. */
    quiet(fn) {
      const was = [];
      for (const k in slots) { const l = mine(slots[k]) ? slots[k].l : null; if (l) { was.push([l, l.intensity, l.userData.peak]); l.intensity = 0; l.userData.peak = 0; } }
      try { fn(); } finally { for (const [l, i, p] of was) { l.intensity = i; l.userData.peak = p; } }
    },
    /** Write everything to the scene (after lighting.preRender). */
    frame() { for (const k in slots) push(slots[k]); },
    get held() { let n = 0; for (const k in slots) if (mine(slots[k])) n++; return n; },
    clear() { for (const k in slots) { slots[k].i = 0; slots[k].env = null; free(slots[k]); } },
  };
}
