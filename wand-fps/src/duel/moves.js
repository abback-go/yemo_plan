// OWNER: duel/core (first version), then duel/combat. The numbers of every
// duel action (DUEL.md §6). combat runs them; motion, fx, sound, foe and bot
// only read them. Seconds are action-clock seconds (they stretch with slow
// motion and hit-stop); metres, m/s, degrees where named *Deg.
//
//   windup    anticipation: how long the pose loads before the blow lets go. The
//             hand already moves on the frame of the press; never a dead wait.
//   active    [from, to] hit window. Melee queries run every tick inside it until
//             something is struck (hitDone).
//   next      earliest time the following attack may start (buffered input fires here)
//   total     back to idle when nothing follows
//   dmg       health damage        poise    guard damage (0 health = shatter, 0 poise = stagger)
//   stop      hit-stop on contact (s, real time). Only heavy blows and perfect parries.
//   reach     melee reach from the eye, m      fanDeg    half angle of the melee fan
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
  bodies: 1.2,                    // m: the two bodies are pushed apart below this distance
  slashFanDeg: 38, thrustFanDeg: 14,
  lungeTime: 0.09,                // s: the step in is over before the blow lands its follow-through
});

/** Sword-light thrown by an attack that starts out of reach. */
export const SWORDLIGHT = Object.freeze({
  speed: 70, range: 34, radius: 0.22,
  dmgMul: 0.62, poiseMul: 0.5,    // of the melee numbers
});

export const SLOWMO = Object.freeze({
  lanceWindow: 0.35,              // s after a dash ends in which aiming still slows time
  lanceK: 0.3, lanceTime: 0.5,    // aiming out of a dash or in the air (real s)
  parryK: 0.35, parryTime: 0.22,  // after the hit-stop of a perfect parry (real s)
});

export const DASH_COOLDOWN = 2.0; // s, real time of the fight clock

/**
 * cancel: what may interrupt the action at any moment besides dash and parry (which
 * always may). 'attack' waits for `next`; flourish yields to everything at once.
 */
export const MOVES = {
  idle: { id: 'idle', windup: 0, active: null, next: 0, total: 0, dmg: 0, poise: 0, stop: 0 },

  slash1: {                       // falls from high right to low left
    id: 'slash1', windup: 0.045, active: [0.05, 0.11], next: 0.17, total: 0.42,
    dmg: 34, poise: 10, stop: 0, heavy: 0.35,
    reach: MELEE.reach, fanDeg: MELEE.slashFanDeg, lunge: 1.2,
    recoil: [-0.5, 0.9, -0.5], fov: 0, tint: TINT.steel, chain: 'slash2',
  },
  slash2: {                       // returns from low left to high right
    id: 'slash2', windup: 0.04, active: [0.045, 0.105], next: 0.17, total: 0.42,
    dmg: 36, poise: 10, stop: 0, heavy: 0.4,
    reach: MELEE.reach, fanDeg: MELEE.slashFanDeg, lunge: 1.2,
    recoil: [0.6, -1.0, 0.6], fov: 0, tint: TINT.steel, chain: 'thrust',
  },
  thrust: {                       // the third beat: straight through
    id: 'thrust', windup: 0.065, active: [0.07, 0.15], next: 0.3, total: 0.55,
    dmg: 78, poise: 28, stop: 0.055, heavy: 0.85,
    reach: MELEE.reach + 0.3, fanDeg: MELEE.thrustFanDeg, lunge: 1.6,
    recoil: [0.35, 0, 0], fov: -2, tint: TINT.steel, chain: 'slash1',
  },

  parry: {
    id: 'parry', windup: 0, active: [0, 0.2], perfect: 0.11, next: 0.14, total: 0.36,
    dmg: 0, poise: 0, perfectPoise: 40, stop: 0, perfectStop: 0.08, heavy: 0,
    coneDeg: 75,                  // blows from outside this half angle get through
    recoil: [0.25, 0.5, 0.4], fov: 0, tint: TINT.parry,
  },
  parry_hit: {                    // the blade rings: replaces parry when a blow lands on it
    id: 'parry_hit', windup: 0, active: null, next: 0.06, total: 0.4,
    dmg: 0, poise: 0, stop: 0, heavy: 0.6,
    recoil: [1.4, -0.9, 0.9], fov: 1.5, tint: TINT.parry,
  },

  dash: {
    id: 'dash', windup: 0, active: [0, 0.16], next: 0.1, total: 0.3,
    distance: 6.5, time: 0.16, cooldown: DASH_COOLDOWN,
    dmg: 40, poise: 12, stop: 0, heavy: 0.5, graze: 1.1,   // m: passing this close cuts
    recoil: [0, 0, 0], fov: 9, tint: TINT.dash,
  },

  lance_aim: {
    id: 'lance_aim', windup: 0, active: null, ready: 0.22, next: 0, total: Infinity,
    chargeTime: 0.9, pips: 7,     // blade runes that light one after another
    dmg: 0, poise: 0, stop: 0, fovScale: 0.62, tint: TINT.lance,
  },
  lance_fire: {
    id: 'lance_fire', windup: 0, active: [0, 0], next: 0.28, total: 0.62,
    dmg: 90, dmgFull: 240, poise: 25, poiseFull: 90, stop: 0, stopFull: 0.09, heavy: 1,
    minAim: 0.6,                  // aim01 at which it may already fire
    range: 80, radius: 0.12, pierce: true,
    recoil: [2.5, 0.4, 0.3], recoilFull: [4, 0.8, 0.6], fov: 4, tint: TINT.lance,
  },

  tether: {
    id: 'tether', windup: 0.07, active: null, next: 0.3, total: 0.5,
    speed: 60, wrap: 0.35, hold: 3, range: 30, latchStop: 0.04,
    dmg: 0, poise: 0, stop: 0, heavy: 0.2,
    recoil: [0.4, 0, 0], fov: 0, tint: TINT.tetherL,
  },

  flourish: { id: 'flourish', windup: 0, active: null, next: 0, total: 0.7, dmg: 0, poise: 0, stop: 0, tint: TINT.steel },
  hurt: { id: 'hurt', windup: 0, active: null, next: 0.12, total: 0.32, dmg: 0, poise: 0, stop: 0, recoil: [-1.2, 0, 1.2], fov: 0 },
  salute: { id: 'salute', windup: 0, active: null, next: 0.1, total: 1.6, dmg: 0, poise: 0, stop: 0, tint: TINT.steel },
};

/** Stage 2 ids, reserved so nobody reuses the names: no numbers, no behaviour yet. */
export const RESERVED = Object.freeze(['ember', 'quake', 'pull', 'clash']);

/** The dance: combo index -> action id. */
export const COMBO = Object.freeze(['slash1', 'slash2', 'thrust']);
