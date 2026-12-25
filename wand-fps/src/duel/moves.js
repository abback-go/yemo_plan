// OWNER: duel/combat (first version by core). The numbers of every duel action
// (DUEL.md §6). combat runs them; motion, fx, sound, foe and bot only read them.
// Seconds are action-clock seconds (they stretch with slow motion and hit-stop);
// metres, m/s, degrees where named *Deg.
//
//   windup    anticipation: how long the pose loads before the blow lets go. The
//             hand already moves on the frame of the press; never a dead wait.
//   active    [from, to] hit window. Melee queries run every tick inside it until
//             something is struck (hitDone).
//   sweep     where the blade is on screen during the window: keys [t, az, el], degrees
//             from the crosshair (right / up positive) of the direction eye -> outer
//             third of the blade. THE contract between combat (contact is looked for on
//             this path) and motion (the drawn blade follows it): read it with sweepAt().
//   stab      thrust instead of sweep: [t0, t1] the point runs out along the crosshair
//   next      earliest time the following attack or spell may start (a buffered press fires here)
//   heldNext  the same for a key that is merely still held down (default: next)
//   total     back to idle when nothing follows
//   dmg       health damage        poise    guard damage (0 health = shatter, 0 poise = stagger)
//   stop      hit-stop on contact (s, real time). Only heavy blows and perfect parries.
//   reach     melee reach (player axis to foe axis), m      fanDeg    half angle of the melee fan
//   lunge     longest step into the target, m (never closer than MELEE.gap)
//   recoil    camera kick in degrees: [pitch up, yaw toward the swing, roll], fov = degrees added
//   heavy     0..1 how hard the blow lands (flinch, sparks, shake, sound pick this up)

const V = (r, g, b) => Object.freeze([r, g, b]);

/** Rune / light colours, linear HDR base (DUEL.md §7 table). Multiply for intensity. */
export const TINT = Object.freeze({
  steel: V(0.75, 0.88, 1.0),      // sword dance: silver white with a breath of blue
  lance: V(0.45, 0.72, 1.0),      // star lance: blue white
  parry: V(1.0, 0.86, 0.55),      // parry: gold white
  dash: V(0.72, 0.6, 1.0),        // flash step: pale violet
  tetherL: V(0.25, 0.55, 1.0),    // twin binding, left palm: blue
  tetherR: V(1.0, 0.72, 0.25),    // twin binding, blade tip: gold
  lava: V(1.0, 0.42, 0.1),        // the sentinel
});

/** Shared rules of the sword's reach. */
export const MELEE = Object.freeze({
  reach: 3.6,                     // m: beyond this a swing sends sword-light instead
  gap: 1.7,                       // m: a lunge stops this far from the target's axis
  bodies: 1.3,                    // m: the two bodies never get closer than this
  slashFanDeg: 38, thrustFanDeg: 12,   // no wider than the arm can carry the point to what it strikes (combat/reach.js)
  lungeTime: 0.085,               // s: the step in has arrived when the blade does
  tip: [1.4, 1.65],              // m from the eye: how far the point of a thrust is, coiled / run out
  blade: 1.55,                    // m from the eye: longest visible reach (blade against stone)
  tiltDeg: 16,                    // the sweep may tip this much up or down to stay on the target's body
});

/** Sword-light thrown by an attack that starts out of reach. */
export const SWORDLIGHT = Object.freeze({
  speed: 70, range: 34, radius: 0.16, width: 1.3,   // slashes: a crescent lying in the plane of the cut
  dmgMul: 0.62, poiseMul: 0.5,    // of the melee numbers
  bolt: Object.freeze({ speed: 95, range: 44, radius: 0.14, length: 2.4 }),   // thrust: a long piercing bolt
  assistDeg: 2, assistCone: 6,    // the direction bends at most 2 deg, only toward a target within 6
});

/** A perfectly parried stone shard flies back on a corrected arc. */
export const RETURN = Object.freeze({ speed: 46, arc: 0.85, dmg: 46, poise: 16, strength: 0.55 });

export const SLOWMO = Object.freeze({
  lanceWindow: 0.35,              // s after a dash ends in which aiming still slows time
  lanceK: 0.3, lanceTime: 0.5,    // aiming out of a dash or in the air (real s)
  parryK: 0.35, parryTime: 0.22,  // after the hit-stop of a perfect parry (real s)
  killK: 0.32, killTime: 0.5,     // the last blow: he is seen to break (real s, its hit-stop included)
});

export const DASH_COOLDOWN = 2.0;   // s, real time of the fight clock
export const TETHER_COOLDOWN = 2.5; // s, from the moment the streams let go

export const COMBO_MEMORY = 0.6;    // s after an attack is over in which the dance goes on where it was
export const FINISHER = Object.freeze({
  dash: 0.35,                       // s after a dash ends: attack = lunge (straight to the thrust)
  parry: 0.75,                      // s after a perfect parry: attack = riposte (same)
});

/**
 * Cancel rules (measured by the playtest duel_cancel_matrix):
 *   dash and parry interrupt anything at any time (dash: when recharged; parry: its own
 *   repeat waits for parry.next). Every other press waits for `next` of the running action.
 *   idle, flourish, salute and hurt yield to everything on the tick of the press.
 */
export const MOVES = {
  idle: { id: 'idle', windup: 0, active: null, next: 0, total: 0, dmg: 0, poise: 0, stop: 0 },

  slash1: {                       // falls from high right to low left
    id: 'slash1', windup: 0.045, active: [0.05, 0.11], next: 0.17, total: 0.42,
    sweep: [[0.045, 40, 25], [0.075, 2, 1], [0.1, -38, -15]],
    dmg: 34, poise: 10, stop: 0, heavy: 0.35,
    reach: MELEE.reach, fanDeg: MELEE.slashFanDeg, lunge: 1.6,
    recoil: [-0.5, 0.9, -0.5], fov: 0, tint: TINT.steel, chain: 'slash2',
  },
  slash2: {                       // returns from low left to high right
    id: 'slash2', windup: 0.04, active: [0.045, 0.105], next: 0.17, total: 0.42,
    sweep: [[0.04, -40, -12], [0.07, -1, -1], [0.097, 38, 15]],
    dmg: 36, poise: 10, stop: 0, heavy: 0.4,
    reach: MELEE.reach, fanDeg: MELEE.slashFanDeg, lunge: 1.6,
    recoil: [0.6, -1.0, 0.6], fov: 0, tint: TINT.steel, chain: 'thrust',
  },
  thrust: {                       // the third beat: straight through
    id: 'thrust', windup: 0.065, active: [0.07, 0.15], next: 0.3, total: 0.55,
    stab: [0.056, 0.088],
    dmg: 78, poise: 28, stop: 0.055, heavy: 0.85,
    reach: MELEE.reach, fanDeg: MELEE.thrustFanDeg, lunge: 1.6,
    recoil: [0.35, 0, 0], fov: -2, tint: TINT.steel, chain: 'slash1',
  },

  parry: {
    id: 'parry', windup: 0, active: [0, 0.2], perfect: 0.11, next: 0.14, heldNext: 0.2, total: 0.36,
    dmg: 0, poise: 0, perfectPoise: 40, stop: 0, perfectStop: 0.08, heavy: 0,
    coneDeg: 75,                  // blows from outside this half angle get through
    fresh: 0.3,                   // s of real time since the last press of the key for a full guard...
    stale: 0.09,                  // ...otherwise (hammering) no perfect window and only this much guard
    volley: 0.4,                  // s (action time) after a parry in which the rest of the same shard volley is swept away too
    shove: 0.35,                  // m: a blow that is only just stopped pushes the player back
    recoil: [0.25, 0.5, 0.4], fov: 0, tint: TINT.parry,
  },
  parry_hit: {                    // the blade rings: replaces parry when a blow lands on it
    id: 'parry_hit', windup: 0, active: null, next: 0.06, nextPerfect: 0.011, total: 0.4,  // action time: the perfect one runs slowed (0.011 = 4 ticks after the hit-stop lets go)
    dmg: 0, poise: 0, stop: 0, heavy: 0.6,
    recoil: [1.4, -0.9, 0.9], fov: 1.5, tint: TINT.parry,
  },

  dash: {
    id: 'dash', windup: 0, active: [0, 0.16], next: 0.1, heldNext: 0.16, total: 0.3,
    distance: 6.5, time: 0.16, cooldown: DASH_COOLDOWN,
    dmg: 40, poise: 12, stop: 0, heavy: 0.5,
    graze: 1.5,                   // m: passing the target's axis this close cuts it on the way
    cutAhead: 1.35,               // m: the cut lands when he is this far ahead of the shoulder
    clear: 1.3,                   // m: the path bends so far beside the target's axis
    chargeDeg: 13, chargeMin: 2.9, // aimed this well at a target at least this far: stop in front of it instead
    recoil: [0, 0, 0], fov: 9, tint: TINT.dash,
  },

  lance_aim: {
    id: 'lance_aim', windup: 0, active: null, ready: 0.22, next: 0, total: Infinity,
    chargeTime: 0.9, pips: 7,     // blade runes that light one after another
    dmg: 0, poise: 0, stop: 0, fovScale: 0.62, tint: TINT.lance,
  },
  lance_fire: {
    id: 'lance_fire', windup: 0, active: [0, 0], next: 0.28, total: 0.62,
    dmg: 90, dmgHigh: 200, dmgFull: 240,        // no charge -> just short of full -> all runes lit
    poise: 25, poiseHigh: 70, poiseFull: 90,
    stop: 0, stopFrom: 0.5, stopMid: 0.045, stopFull: 0.087, heavy: 1,   // hit-stop only from half a charge up
    minAim: 0.6,                  // aim01 at which it may already fire
    range: 80, radius: 0.12, pierce: true,
    speed: 800,                   // m/s: crosses the hall in about 0.03 s, visibly but faster than a dodge
    recoil: [2.5, 0.4, 0.3], recoilFull: [4, 0.8, 0.6], fov: 4, tint: TINT.lance,
  },

  tether: {
    id: 'tether', windup: 0.07, active: null, next: 0.3, total: 0.5,
    speed: 60, wrap: 0.35, hold: 3, range: 30, latchStop: 0.04, coneDeg: 13, cooldown: TETHER_COOLDOWN,
    dmg: 0, poise: 0, stop: 0, heavy: 0.2,
    recoil: [0.4, 0, 0], fov: 0, tint: TINT.tetherL,
  },

  flourish: { id: 'flourish', windup: 0, active: null, next: 0, total: 0.7, dmg: 0, poise: 0, stop: 0, tint: TINT.steel },
  hurt: { id: 'hurt', windup: 0, active: null, next: 0, total: 0.32, dmg: 0, poise: 0, stop: 0, recoil: [-1.2, 0, 1.2], fov: 0 },
  salute: { id: 'salute', windup: 0, active: null, next: 0, total: 1.6, dmg: 0, poise: 0, stop: 0, tint: TINT.steel },
};

/** Stage 2 ids, reserved so nobody reuses the names: no numbers, no behaviour yet. */
export const RESERVED = Object.freeze(['ember', 'quake', 'pull', 'clash']);

/** The dance: combo index -> action id. */
export const COMBO = Object.freeze(['slash1', 'slash2', 'thrust']);

/** Screen direction of the outer blade at time t of a swing: out = [azimuth, elevation] in degrees, null without a sweep. */
export function sweepAt(def, t, out = [0, 0]) {
  const K = def.sweep;
  if (!K) return null;
  let i = 0;
  while (i < K.length - 2 && t > K[i + 1][0]) i++;
  const a = K[i], b = K[i + 1], u = Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0])));
  out[0] = a[1] + (b[1] - a[1]) * u; out[1] = a[2] + (b[2] - a[2]) * u;
  return out;
}
/** Roll of the cutting plane on screen, radians: angle of the blade's travel where it passes the crosshair (0 = to the right, counter-clockwise). */
export function cutRoll(def) {
  const K = def.sweep;
  return K ? Math.atan2(K[2][2] - K[0][2], K[2][1] - K[0][1]) : 0;
}
