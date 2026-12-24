// OWNER: duel/motion. What the player's head does: short kicks along the blow, a push behind the
// thrust, the lance's recoil. Runs as a player.frameHook, after the player has composed its camera,
// so it never touches yaw / pitch (look input stays free, combat aims without it).
//
// Two speeds: pitch and yaw move the crosshair, so they are back within 0.12 s (critically damped,
// 46 rad/s: at 0.12 s 6 % of the peak is left). Weight lives in what does not move the aim: roll,
// the head's own travel (dolly) and the field of view, which settle three times slower.
import { DEV } from '../events.js';
import { V, RAD, clamp, spring } from './math.js';

const AIM = { k: 46 * 46, z: 1 }, ROLL = { k: 330, z: 0.5 }, MOVE = { k: 420, z: 0.62 }, FOV = { k: 520, z: 0.72 };

/** Speed that makes a spring at rest swing out to `peak`. */
function kickFor(peak, { k, z }) {
  const w = Math.sqrt(k);
  if (z >= 0.999) return peak * w * Math.E;
  const r = Math.sqrt(1 - z * z);
  return peak * w * Math.exp((z / r) * Math.acos(z));
}

/**
 * Peaks. pitch (+ up), yaw (+ left), roll (+ counter-clockwise) in degrees, fov in degrees,
 * x / y / z = travel of the head in metres (+z = back).
 * Each action has an entry for its start (`on`) and for the instant the blow lets go (`go`);
 * `hit` is added when the blade really meets something.
 */
export const KICK = {
  slash1: { on: { yaw: -0.22, pitch: 0.15, roll: -0.35 }, go: { yaw: 0.85, pitch: -0.42, roll: 0.9, x: -0.006, z: -0.01 }, hit: { yaw: 0.35, pitch: -0.25, roll: 0.5, z: 0.006 } },
  slash2: { on: { yaw: 0.2, pitch: -0.12, roll: 0.35 }, go: { yaw: -0.95, pitch: 0.45, roll: -1.0, x: 0.007, z: -0.01 }, hit: { yaw: -0.35, pitch: 0.3, roll: -0.5, z: 0.006 } },
  thrust: { on: { pitch: 0.2, fov: 0.9, z: 0.012 }, go: { pitch: -0.3, roll: 0.5, fov: -2.6, z: -0.034, y: -0.012 }, hit: { pitch: 0.95, roll: -0.7, fov: 1.6, z: 0.02 } },
  parry: { on: { yaw: 0.3, pitch: 0.35, roll: 0.6, z: -0.006 } },
  parry_hit: { on: { pitch: -1.3, yaw: 0.55, roll: 1.5, fov: 1.4, z: 0.03, y: -0.006 } },
  dash: { on: { pitch: -0.25, z: 0.02 }, hit: { yaw: 0.3, roll: 0.9, z: 0.012 } },
  lance_fire: { on: { pitch: 2.5, yaw: 0.35, roll: 0.8, fov: 3, z: 0.035 }, full: { pitch: 4, yaw: 0.6, roll: 2, fov: 6, z: 0.07 }, hit: { roll: -0.5, fov: -1.2, z: -0.012 } },
  far: { hit: { roll: 0.28, fov: -0.45, z: -0.004 } },          // sword-light or a returned stone lands across the hall: a nod, not a shove
  tether: { on: { fov: 0.8, z: 0.01 }, go: { pitch: 0.35, fov: -1.8, z: -0.026 } },
  latch: { on: { pitch: -0.5, fov: -0.8, z: -0.02 } },
  snap: { on: { pitch: 0.7, roll: 0.4, z: 0.03 } },
};

export function createCameraReaction(ctx, duel) {
  const S = () => ({ x: 0, v: 0 });
  const st = { pitch: S(), yaw: S(), roll: S(), fov: S(), x: S(), y: S(), z: S() };
  const kind = { pitch: AIM, yaw: AIM, roll: ROLL, fov: FOV, x: MOVE, y: MOVE, z: MOVE };
  const unit = { pitch: RAD, yaw: RAD, roll: RAD, fov: 1, x: 1, y: 1, z: 1 };
  const _r = V(), _u = V(), _f = V();
  let rumble = 0, rumbleT = 0, load = 0;

  /** Add a kick (peaks, see KICK) scaled by g. */
  function kick(k, g = 1) {
    if (!k) return;
    const s = duel.opts.shake * g;
    for (const c in k) st[c].v += kickFor(k[c] * unit[c], kind[c]) * s;
  }
  const mixKick = (a, b, w) => { const o = {}; for (const c in b) o[c] = (a[c] || 0) + (b[c] - (a[c] || 0)) * w; return o; };

  const on = (t, fn) => ctx.events.on(t, (p) => { if (duel.active) fn(p); });
  on(DEV.ACTION, (p) => {
    const k = KICK[p.id];
    if (!k || p.id === 'lance_fire') return;                 // the shot kicks with its charge, on RELEASE
    if (p.id === 'dash' && duel.act.dir) {
      // the body tips into the dash: roll toward the side it leaves for
      const P = ctx.player, side = duel.act.dir.x * Math.cos(P.yaw) - duel.act.dir.z * Math.sin(P.yaw);
      kick({ roll: -2.6 * side, x: -0.02 * side });
    }
    kick(k.on);
  });
  on(DEV.RELEASE, (p) => {
    const k = KICK[p.id];
    if (!k) return;
    if (p.id === 'lance_fire') { kick(mixKick(k.on, k.full, p.charge || 0)); rumble = 0.35 + 0.65 * (p.charge || 0); rumbleT = 0; } else kick(k.go);
  });
  on(DEV.HIT, (p) => {
    const k = KICK[p.id];
    if (p.id === 'lance_fire') { kick(k.hit, 0.5 + 0.5 * (p.charge || 0)); return; }
    if (p.ranged || !k || !k.hit) { kick(KICK.far.hit, p.id === 'slash2' ? -1 : 1); return; }
    kick(k.hit, p.weak ? 1.25 : p.blocked ? 1.15 : 1);
    if (p.id === 'thrust') { rumble = 0.45; rumbleT = 0; }
  });
  on(DEV.PARRY, (p) => { if (p.perfect) { rumble = 0.6; rumbleT = 0; } });
  on(DEV.TETHER, (p) => { if (p.phase === 'latch') kick(KICK.latch.on); else if (p.phase === 'break') kick(KICK.snap.on); });
  on(DEV.PLAYER_HIT, (p) => {
    // the head gives way along the blow
    const P = ctx.player, d = p.direction, g = clamp((p.amount || 10) / 24, 0.35, 1.3);
    const side = d.x * Math.cos(P.yaw) - d.z * Math.sin(P.yaw), back = d.x * Math.sin(P.yaw) + d.z * Math.cos(P.yaw);
    kick({ yaw: -1.6 * side, roll: -3.4 * side, pitch: 1.5 * back - 0.5, x: 0.03 * side, z: 0.035 * back, y: -0.012, fov: 1.2 }, g);
  });
  on(DEV.FOE, (p) => {
    // two tonnes of stone set down a foot (or a fist) nearby
    if (p.phase !== 'footfall' || !p.position) return;
    const d = p.position.distanceTo(ctx.player.position), g = clamp(1 - d / 11, 0, 1);
    if (g > 0) kick({ y: -0.006, pitch: -0.12 }, g * g * (p.level || 1));
  });

  function apply() {
    if (!duel.active) return;
    const dt = ctx.game.paused ? 0 : Math.min(ctx.time.frameDt || 1 / 60, 0.05);
    for (const c in st) spring(st[c], 0, kind[c].k, kind[c].z, dt);
    rumbleT += dt;
    // aftershock: a fast shiver in roll only, 0.2 s
    const sh = rumble * Math.exp(-rumbleT * 16) * Math.sin(rumbleT * 190) * 0.5 * RAD * duel.opts.shake;
    if (rumbleT > 0.4) rumble = 0;
    // a body leaning into the pull of the binding, or holding its breath behind the sight
    const want = duel.motion && duel.motion.strain ? duel.motion.strain : 0;
    load += (want - load) * (1 - Math.exp(-7 * dt));
    let used = Math.abs(sh) + load;
    for (const c in st) used += Math.abs(st[c].x);
    if (used < 1e-6) return;
    const C = ctx.render.camera;
    C.rotation.x += st.pitch.x; C.rotation.y += st.yaw.x; C.rotation.z += st.roll.x + sh;
    _r.setFromMatrixColumn(C.matrixWorld, 0); _u.setFromMatrixColumn(C.matrixWorld, 1); _f.setFromMatrixColumn(C.matrixWorld, 2);
    C.position.addScaledVector(_r, st.x.x).addScaledVector(_u, st.y.x).addScaledVector(_f, st.z.x - 0.02 * load * duel.opts.shake);
    const fov = st.fov.x - 1.4 * load;
    if (Math.abs(fov) > 1e-4) { C.fov += fov; C.updateProjectionMatrix(); }
    C.updateMatrixWorld(true);
  }

  const P = ctx.player;
  (P.frameHooks = P.frameHooks || []).push(apply);

  return {
    state: st, kick,
    reset() { for (const c in st) { st[c].x = 0; st[c].v = 0; } rumble = 0; load = 0; },
    dispose() { const i = P.frameHooks.indexOf(apply); if (i >= 0) P.frameHooks.splice(i, 1); },
  };
}
