// OWNER: weapons. Casting implements + equipment tuning (modern CoD gunplay
// translated to magic). Angles in radians, times in seconds, distances in m.
// See NOTES.md for the reasoning behind each number.
const deg = (d) => (d * Math.PI) / 180;

/** fovScale (player.fovScale) for an optical magnification at a vertical base FOV. */
export function fovScaleFor(mag, baseFovDeg = 72) {
  const h = deg(baseFovDeg) / 2;
  return (2 * Math.atan(Math.tan(h) / mag)) / (2 * h);
}

export const WEAPON_ORDER = ['firefly', 'starlance', 'hailstone'];

export const WEAPON_DEFS = {
  // ------------------------------------------------------------ SMG-class wand
  firefly: {
    id: 'firefly', name: '반딧불', cls: '연사 완드', slot: 1,
    projectile: 'firefly_bolt', mode: 'auto', rpm: 750, pellets: 1,
    maxCharges: 32, damage: 24, headMul: 1.4, speed: 220,
    reload: { type: 'channel', time: 1.85, tactical: 1.6, insert: 0.78 },
    equipTime: 0.42, holsterTime: 0.2, sprintOut: 0.15, adsIn: 0.17, adsOut: 0.13,
    zoom: 1.18, speedScale: 1.0,
    spread: { hip: 0.019, ads: 0.0024, move: 0.034, air: 0.055, slide: 0.03, crouch: 0.82, bloom: 0.0034, bloomMax: 0.024, bloomDecay: 6.5, adsBloom: 0.3 },
    recoil: {
      pitch: deg(0.26), yaw: deg(0.10), rand: 0.3, ramp: 0.3, adsMul: 0.68, crouchMul: 0.85,
      pattern: (i) => 0.32 + 0.7 * Math.sin(i * 0.72 + 0.6) + 0.25 * Math.sin(i * 1.93),
      climbRate: 32, recover: 0.72, recoverDelay: 0.1, recoverRate: 9,
      punch: { pitch: deg(0.42), yaw: deg(0.2), roll: deg(0.45) },
      kick: { back: 0.016, up: 0.0035, pitch: deg(2.4), yaw: deg(0.8), roll: deg(1.6) },
      shake: 0.028,
    },
    flash: { color: [1.0, 0.72, 0.32], intensity: 7, distance: 7.5, life: 0.055 },
    vm: { fov: 56, adsFov: 50 },
  },
  // ------------------------------------------------------- marksman staff
  starlance: {
    id: 'starlance', name: '별창', cls: '장거리 지팡이', slot: 2,
    projectile: 'starlance_bolt', mode: 'semi', rpm: 160, pellets: 1,
    maxCharges: 10, damage: 75, headMul: 2.0, speed: 450, pierce: 1,
    reload: { type: 'channel', time: 2.4, tactical: 2.05, insert: 0.76 },
    equipTime: 0.62, holsterTime: 0.24, sprintOut: 0.26, adsIn: 0.3, adsOut: 0.2,
    zoom: 2.3, speedScale: 0.93, scope: true,
    spread: { hip: 0.032, ads: 0.0, move: 0.062, air: 0.09, slide: 0.05, crouch: 0.8, bloom: 0.016, bloomMax: 0.03, bloomDecay: 4.2, adsBloom: 0 },
    recoil: {
      pitch: deg(1.25), yaw: deg(0.32), rand: 0.5, ramp: 0, adsMul: 0.72, crouchMul: 0.85,
      pattern: (i) => 0.25 + 0.5 * Math.sin(i * 1.7),
      climbRate: 26, recover: 0.66, recoverDelay: 0.14, recoverRate: 7,
      punch: { pitch: deg(1.5), yaw: deg(0.4), roll: deg(1.2) },
      kick: { back: 0.05, up: 0.01, pitch: deg(6.5), yaw: deg(1.4), roll: deg(3.2) },
      shake: 0.075,
    },
    flash: { color: [0.62, 0.8, 1.0], intensity: 11, distance: 9, life: 0.07 },
    vm: { fov: 56, adsFov: 46 },
  },
  // ------------------------------------------------------- shotgun-class focus
  hailstone: {
    id: 'hailstone', name: '우박', cls: '산탄 포커스', slot: 3,
    projectile: 'hail_shard', mode: 'auto', rpm: 70, pellets: 9,
    maxCharges: 6, damage: 16, headMul: 1.25, speed: 165,
    reload: { type: 'charge', start: 0.34, per: 0.48, insert: 0.62, end: 0.32 },
    equipTime: 0.5, holsterTime: 0.22, sprintOut: 0.2, adsIn: 0.22, adsOut: 0.16,
    zoom: 1.12, speedScale: 0.96,
    spread: { hip: 0.072, ads: 0.052, move: 0.012, air: 0.02, slide: 0.01, crouch: 0.92, bloom: 0.004, bloomMax: 0.008, bloomDecay: 3, adsBloom: 0.5 },
    recoil: {
      pitch: deg(2.5), yaw: deg(0.65), rand: 0.5, ramp: 0, adsMul: 0.75, crouchMul: 0.85,
      pattern: (i) => (i % 2 ? -0.35 : 0.45),
      climbRate: 24, recover: 0.62, recoverDelay: 0.16, recoverRate: 6,
      punch: { pitch: deg(3.0), yaw: deg(0.8), roll: deg(2.4) },
      kick: { back: 0.075, up: 0.018, pitch: deg(10), yaw: deg(2), roll: deg(5) },
      shake: 0.14,
    },
    flash: { color: [0.6, 0.86, 1.0], intensity: 12, distance: 8, life: 0.08 },
    vm: { fov: 56, adsFov: 52 },
  },
};

export const EQUIPMENT_DEFS = {
  shockwave: { name: '비전 충격파', charges: 2, cooldown: 12, windup: 0.15, speed: 17, lift: deg(7), carry: 0.55 },
  ward: { name: '수호 결계', charges: 1, cooldown: 18, duration: 6, radius: 1.25, distance: 1.15, height: 1.0 },
  blink: { name: '순보', charges: 2, cooldown: 5, distance: 6, duration: 0.18 },
};

/** Shared movement facts used by spread (player walk speed). */
export const WALK_SPEED = 4.6;
