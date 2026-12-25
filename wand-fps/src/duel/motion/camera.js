// OWNER: duel/motion. What the player's head does: short kicks along the blow, a push behind the
// thrust, the lance's recoil. Runs as a player.frameHook, after the player has composed its camera,
// so it never touches yaw / pitch (look input stays free, combat aims without it).
//
// Two speeds: pitch and yaw move the crosshair, so they are back within 0.12 s (critically damped,
// 46 rad/s: at 0.12 s 6 % of the peak is left). Weight lives in what does not move the aim: roll,
// the head's own travel (dolly) and the field of view, which settle three times slower.
//
// Besides the kicks (springs) there are: HOLD, a grip of the picture that lasts as long as the hit-stop and is then
// handed to the springs, so that it rebounds; `after`, kicks that wait for the end of the hit-stop; the dash's own lens
// (WIDE); and the slow leaning a flourish writes into its clip (`cam`, clip.js), gone 0.08 s after it is cut.
import { DEV } from '../events.js';
import { V, RAD, clamp, spring, ramp } from './math.js';
import { trackAt } from './clip.js';

const AIM = { k: 46 * 46, z: 1 }, ROLL = { k: 330, z: 0.5 }, MOVE = { k: 420, z: 0.62 }, FOV = { k: 520, z: 0.72 }, NOD = { k: 22 * 22, z: 0.8 };
/** Degrees the lens opens during a dash, by seconds since it began: open at once, closed again when the feet brake. */
const WIDE = [[0, 0], [0.024, 5.2], [0.05, 7.2], [0.085, 7], [0.13, 5.4], [0.17, 2.2], [0.21, 0.1], [0.25, -0.5], [0.34, 0]];
const wide = (t) => { let i = 0; while (i < WIDE.length - 2 && t > WIDE[i + 1][0]) i++; const [a, u] = WIDE[i], [b, v] = WIDE[i + 1], w = clamp((t - a) / (b - a), 0, 1); return u + (v - u) * w; };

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
 * `hit` is added when the blade really meets something, `hold` grips the picture until the hit-stop lets go, `after` follows then.
 */
export const KICK = {
  slash1: { on: { yaw: -0.22, pitch: 0.15, roll: -0.35 }, go: { yaw: 0.85, pitch: -0.42, roll: 0.9, x: -0.006, z: -0.01 }, hit: { yaw: 0.35, pitch: -0.25, roll: 0.5, z: 0.006 } },
  slash2: { on: { yaw: 0.2, pitch: -0.12, roll: 0.35 }, go: { yaw: -0.95, pitch: 0.45, roll: -1.0, x: 0.007, z: -0.01 }, hit: { yaw: -0.35, pitch: 0.3, roll: -0.5, z: 0.006 } },
  thrust: { on: { pitch: 0.2, fov: 0.9, z: 0.012 }, go: { pitch: -0.45, roll: 0.5, fov: -1.6, z: -0.03, y: -0.012 }, hit: { roll: 0.5 }, hold: { pitch: -1.15, fov: -2.7, z: -0.052, y: -0.016 }, after: { pitch: 0.9, roll: -0.9, fov: 0.8, z: 0.02 } },
  parry: { on: { yaw: 0.3, pitch: 0.35, roll: 0.6, z: -0.006 } },
  parry_hit: { on: { pitch: -1.3, yaw: 0.55, roll: 1.5, fov: 1.4, z: 0.03, y: -0.006 } },
  dash: { on: { pitch: -0.25, z: 0.02 }, hit: { yaw: 0.3, roll: 0.9, z: 0.012 }, brake: { nod: -1.25, y: -0.055, z: -0.018, roll: 3.4 } },
  lance_fire: { on: { pitch: 2, yaw: 0.35, roll: 0.7, fov: 2.4, z: 0.03 }, full: { pitch: 4.2, yaw: 0.6, roll: 2.2, fov: 5.2, z: 0.085 }, hit: { roll: -0.5, fov: -1.2, z: -0.012 } },
  far: { hit: { roll: 0.28, fov: -0.45, z: -0.004 } },          // sword-light or a returned stone lands across the hall: a nod, not a shove
  tether: { on: { fov: 0.8, z: 0.01 }, go: { pitch: 0.35, fov: -1.8, z: -0.026 } },
  latch: { on: { pitch: -0.5, fov: -0.8, z: -0.02 } },
  snap: { on: { pitch: 0.7, roll: 0.4, z: 0.03 } },
  catch: { on: { pitch: -0.28, y: -0.004 } },                   // the sword comes back into the palm
  stop: { on: { roll: 0.16 } },
  shake: { on: { roll: 0.75, pitch: -0.2 } },                   // the blade is shaken off, hard
};
/**
 * A blow taken: the whole picture goes with it (degrees and metres per point of damage), stays there for as long as a
 * hit-stop would (REST, s), then lets go. Time itself does not stop: his next blow would come late, and the guard is learned
 * on that rhythm; and the legs, which no stop holds, would carry the eye through a blade that stands still in the air.
 * Right / down for a cut from the left, the other way for the next one, straight down under the third.
 */
const TAKEN = { deg: 0.128, dip: 0.0029, back: 0.0016, most: 30, rest: [[8, 0.03], [14, 0.045], [24, 0.082], [26, 0.088], [40, 0.095]] };
const WAY = { a: { yaw: -0.62, pitch: -0.42, roll: -0.66 }, b: { yaw: 0.66, pitch: -0.2, roll: 0.72 }, c: { yaw: -0.08, pitch: -0.94, roll: -0.34 }, d: { yaw: -0.6, pitch: 0.3, roll: -0.74 } };
export const REST = (n) => byAmount(TAKEN.rest, n);
const byAmount = (t, x) => { let i = 0; while (i < t.length - 2 && x > t[i + 1][0]) i++; const w = clamp((x - t[i][0]) / (t[i + 1][0] - t[i][0]), 0, 1); return t[i][1] + (t[i + 1][1] - t[i][1]) * w; };

export function createCameraReaction(ctx, duel) {
  const S = () => ({ x: 0, v: 0 });
  const st = { pitch: S(), yaw: S(), roll: S(), fov: S(), x: S(), y: S(), z: S(), nod: S() };
  const kind = { pitch: AIM, yaw: AIM, roll: ROLL, fov: FOV, x: MOVE, y: MOVE, z: MOVE, nod: NOD };
  const unit = { pitch: RAD, yaw: RAD, roll: RAD, fov: 1, x: 1, y: 1, z: 1, nod: RAD };
  const grip = { on: false, t: 0, least: 0, v: {}, w: 0 };       // HOLD
  let after = null, afterG = 0;
  const lens = { t: 9, r: 0 };                                  // the dash's lens, and what the player's own fov filter already does of it
  const lean = { roll: 0, pitch: 0, yaw: 0, fov: 0 };           // a flourish's own camera, degrees
  const _r = V(), _u = V(), _f = V();
  let rumble = 0, rumbleT = 0, load = 0;

  /** Add a kick (peaks, see KICK) scaled by g. */
  function kick(k, g = 1) {
    if (!k) return;
    const s = duel.opts.shake * g;
    for (const c in k) st[c].v += kickFor(k[c] * unit[c], kind[c]) * s;
  }
  /** Take hold of the picture: there within a frame and a half, kept until the hit-stop is over, then left to the springs. */
  function hold(k, g = 1, least = 0.03) {
    for (const c in st) grip.v[c] = (grip.on ? grip.v[c] * grip.w : 0) + (k[c] || 0) * unit[c] * duel.opts.shake * g;
    grip.on = true; grip.t = 0; grip.least = least; grip.w = 0;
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
      lens.t = 0;
    } else { st.nod.x *= 0.25; st.nod.v = 0; }                 // whatever comes next does not wait for the feet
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
    const g = p.weak ? 1.25 : p.blocked ? 1.15 : 1;
    kick(k.hit, g);
    if (k.hold) hold(k.hold, g);
    if (k.after) { after = k.after; afterG = g; }
    if (p.id === 'thrust') { rumble = 0.45; rumbleT = 0; }
  });
  on(DEV.PARRY, (p) => { if (p.perfect) { rumble = 0.6; rumbleT = 0; } });
  on(DEV.TETHER, (p) => { if (p.phase === 'latch') kick(KICK.latch.on); else if (p.phase === 'break') kick(KICK.snap.on); });
  on(DEV.PLAYER_HIT, (p) => {
    // the head goes with the blow, and for a moment stays there
    const P = ctx.player, d = p.direction, n = clamp(p.amount || 10, 4, TAKEN.most), melee = p.attack === 'combo' || p.attack === 'dash';
    if (p.attack === 'beam') { kick({ pitch: 0.9, roll: 0.7, z: 0.02 }, clamp(n / 10, 0.4, 1)); return; }
    const side = d.x * Math.cos(P.yaw) - d.z * Math.sin(P.yaw), back = d.x * Math.sin(P.yaw) + d.z * Math.cos(P.yaw);
    const w = melee ? WAY[duel.motion.blows.from] : { yaw: -0.5 * side, pitch: 0.75 * back, roll: -0.8 * side };
    const deg = n * TAKEN.deg;
    hold({ yaw: w.yaw * deg, pitch: w.pitch * deg, roll: w.roll * deg, x: 0.03 * side * (n / 24), y: -TAKEN.dip * n * (w.pitch < -0.6 ? 1.15 : 0.9), z: TAKEN.back * n * back, fov: 0.05 * n }, 1, REST(n));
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
    if (grip.on) {
      grip.t += dt; grip.w = ramp(-0.012, 0.026, grip.t);
      if (grip.t > grip.least && ctx.time.stop > 0.2) { for (const c in st) st[c].x += grip.v[c]; grip.on = false; }
    }
    if (after && ctx.time.stop > 0.2 && !grip.on) { kick(after, afterG); after = null; }
    for (const c in st) spring(st[c], 0, kind[c].k, kind[c].z, dt);
    const g = (c) => st[c].x + (grip.on ? grip.v[c] * grip.w : 0);
    // the player's own filter opens and closes the dash's fov in half a second: replaced by the curve above
    const P = ctx.player, D = P.tuning && P.tuning.camera ? P.tuning.camera.dashFov : 9;
    lens.r += ((P.dashing ? D : 0) - lens.r) * (1 - Math.exp(-(P.dashing ? 8 : 5) * dt)); lens.t += dt;
    const open = (lens.t < 0.34 ? wide(lens.t) * duel.opts.shake : 0) - lens.r * (P.fovScale === undefined ? 1 : clamp(P.fovScale, 0, 1));
    rumbleT += dt;
    // aftershock: a fast shiver in roll only, 0.2 s
    const sh = rumble * Math.exp(-rumbleT * 16) * Math.sin(rumbleT * 190) * 0.5 * RAD * duel.opts.shake;
    if (rumbleT > 0.4) rumble = 0;
    // a body leaning into the pull of the binding, or holding its breath behind the sight
    const want = duel.motion && duel.motion.strain ? duel.motion.strain : 0;
    load += (want - load) * (1 - Math.exp(-7 * dt));
    let used = Math.abs(sh) + load + Math.abs(open) + (grip.on ? 1 : 0);
    for (const c in st) used += Math.abs(st[c].x);
    for (const c in lean) used += Math.abs(lean[c]);
    if (used < 1e-6) return;
    const L = RAD * duel.opts.shake;
    const C = ctx.render.camera;
    C.rotation.x += g('pitch') + g('nod') + lean.pitch * L; C.rotation.y += g('yaw') + lean.yaw * L; C.rotation.z += g('roll') + sh + lean.roll * L;
    _r.setFromMatrixColumn(C.matrixWorld, 0); _u.setFromMatrixColumn(C.matrixWorld, 1); _f.setFromMatrixColumn(C.matrixWorld, 2);
    C.position.addScaledVector(_r, g('x')).addScaledVector(_u, g('y')).addScaledVector(_f, g('z') - 0.02 * load * duel.opts.shake);
    const fov = g('fov') - 1.4 * load + open + lean.fov * duel.opts.shake;
    if (Math.abs(fov) > 1e-4) { C.fov += fov; C.updateProjectionMatrix(); }
    C.updateMatrixWorld(true);
  }

  /** Each tick: what the running clip wants of the head (`cam` tracks, degrees). Without one the lean is gone in 0.08 s. */
  function follow(clip, t, dt) {
    const c = clip && clip.cam;
    for (const k in lean) lean[k] += ((c && c[k] ? trackAt(c[k], 0, t) : 0) - lean[k]) * (1 - Math.exp(-(c ? 70 : 42) * dt));
  }

  const P = ctx.player;
  (P.frameHooks = P.frameHooks || []).push(apply);

  return {
    state: st, kick, follow,
    /** What a moment of a flourish does to the head (KICK by beat name). */
    beat(phase) { const k = { shed: KICK.shake, shake: KICK.shake, stop: KICK.stop, catch: KICK.catch }[phase]; if (k) kick(k.on); },
    /** The feet brake at the end of a dash: side = -1 .. 1, the way it went. */
    brake(side, ahead) { const b = KICK.dash.brake; kick({ nod: b.nod * (ahead < -0.4 ? -0.7 : 1), y: b.y, z: b.z * ahead, roll: b.roll * side }); },
    reset() { for (const c in st) { st[c].x = 0; st[c].v = 0; } for (const c in lean) lean[c] = 0; rumble = 0; load = 0; grip.on = false; after = null; lens.t = 9; lens.r = 0; },
    dispose() { const i = P.frameHooks.indexOf(apply); if (i >= 0) P.frameHooks.splice(i, 1); },
  };
}
