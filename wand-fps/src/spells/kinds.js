// OWNER: weapons (spells). Projectile kinds (ARCHITECTURE §3.spells).
// Units: m, s, m/s. damage = base per projectile, headMul = head multiplier
// applied by spells (weapon-side crit, CoD style), falloff = [fullUntil m,
// minAt m, minFactor]. radius 0 = thin ray (segment raycast); > 0 = sphere cast.
// explode: { radius, damage, impulse, minFactor } -> radialDamage + EXPLOSION.
// visual: fallback look (used only while vfx returns its no-op stub):
//   core = billboard size (m), trail = streak length factor (s of travel),
//   color = linear HDR rgb, flash = impact flash size.

export const KINDS = {
  // ---------------------------------------------------------------- player
  firefly_bolt: {
    team: 'player', weaponId: 'firefly', speed: 220, damage: 24, headMul: 1.4, limbMul: 0.9,
    gravity: 0, radius: 0, maxRange: 170, falloff: [18, 48, 0.62],
    visual: { core: 0.075, width: 0.03, trail: 0.022, trailMax: 4.5, color: [6.0, 3.4, 0.9], flash: 0.42, flashColor: [5, 2.8, 0.8], converge: 9 },
  },
  starlance_bolt: {
    team: 'player', weaponId: 'starlance', speed: 450, damage: 75, headMul: 2.0, limbMul: 0.9,
    gravity: 0, radius: 0, maxRange: 320, falloff: [45, 130, 0.8],
    visual: { core: 0.12, width: 0.05, trail: 0.03, trailMax: 13, color: [2.6, 4.4, 9.0], flash: 0.8, flashColor: [2.4, 3.8, 8], converge: 14 },
  },
  hail_shard: {
    team: 'player', weaponId: 'hailstone', speed: 165, damage: 16, headMul: 1.25, limbMul: 0.9,
    gravity: 3, radius: 0, maxRange: 60, falloff: [7, 24, 0.22],
    visual: { core: 0.05, width: 0.022, trail: 0.02, trailMax: 2.6, color: [2.4, 4.6, 6.4], flash: 0.26, flashColor: [2.2, 4, 5.5], converge: 6 },
  },
  shockwave_orb: {
    team: 'player', weaponId: 'shockwave', speed: 17, damage: 0, headMul: 1, gravity: 14, radius: 0.11,
    maxRange: 200, fuse: 1.1, explosive: true,
    explode: { radius: 4.6, damage: 115, impulse: 9.5, minFactor: 0.22 },
    visual: { core: 0.34, width: 0.12, trail: 0.05, trailMax: 0.9, color: [3.2, 4.0, 9.5], flash: 4.2, flashColor: [3, 3.8, 9], converge: 3, orb: true },
  },
  // ----------------------------------------------------------------- enemy
  mage_bolt: {
    team: 'enemy', speed: 38, damage: 14, headMul: 1, gravity: 0, radius: 0.06,
    maxRange: 140, falloff: [30, 90, 0.7],
    visual: { core: 0.16, width: 0.06, trail: 0.06, trailMax: 2.2, color: [1.6, 5.2, 0.9], flash: 0.5, flashColor: [1.4, 4.5, 0.8], converge: 4 },
  },
  mage_orb: {
    team: 'enemy', speed: 18, damage: 0, headMul: 1, gravity: 12, radius: 0.12,
    maxRange: 200, fuse: 1.6, explosive: true,
    explode: { radius: 3.6, damage: 60, impulse: 7, minFactor: 0.25 },
    visual: { core: 0.3, width: 0.1, trail: 0.05, trailMax: 0.8, color: [1.4, 4.8, 0.7], flash: 3.2, flashColor: [1.4, 4.4, 0.6], converge: 3, orb: true },
  },
  wraith_bolt: {
    team: 'enemy', speed: 28, damage: 12, headMul: 1, gravity: 0, radius: 0.07,
    maxRange: 110, falloff: [25, 80, 0.7], homing: 1.4,
    visual: { core: 0.18, width: 0.07, trail: 0.08, trailMax: 2.4, color: [3.0, 3.8, 5.2], flash: 0.5, flashColor: [2.6, 3.4, 5], converge: 4 },
  },
  sentinel_shard: {
    team: 'enemy', speed: 55, damage: 18, headMul: 1, gravity: 3, radius: 0.05,
    maxRange: 120, falloff: [25, 80, 0.7],
    visual: { core: 0.14, width: 0.05, trail: 0.04, trailMax: 2.6, color: [6.5, 2.4, 0.6], flash: 0.55, flashColor: [6, 2.2, 0.5], converge: 4 },
  },
};

/** Damage factor for a travelled distance. */
export function falloffFactor(def, dist) {
  const f = def.falloff;
  if (!f) return 1;
  const [a, b, m] = f;
  if (dist <= a) return 1;
  if (dist >= b) return m;
  const u = (dist - a) / (b - a);
  return 1 + (m - 1) * u * u * (3 - 2 * u);
}
