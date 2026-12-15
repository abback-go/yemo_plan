// OWNER: vfx. Per-spell colour palettes (linear HDR) and per-surface debris
// response tables. Player spells: gold / blue-white / ice; enemy spells:
// sickly green / ember orange / pale spectral / molten rock (ARCHITECTURE §7).

export const PAL = {
  firefly_bolt: {
    core: [7.0, 4.4, 1.6], glow: [1.5, 0.82, 0.24], spark: [5.0, 2.7, 0.8], trail: [3.0, 1.6, 0.42],
    light: [1.0, 0.62, 0.26], lightI: 2.2, lightD: 3.2, impact: 0.8, decal: 'scorch', decalSize: 0.11, decalGlow: [1.8, 0.85, 0.22],
  },
  starlance_bolt: {
    core: [5.0, 7.5, 14.0], glow: [0.55, 0.95, 2.3], spark: [3.2, 4.8, 9.5], trail: [1.3, 2.3, 5.4],
    light: [0.55, 0.75, 1.0], lightI: 7, lightD: 5, impact: 1.45, decal: 'runeBurn', decalSize: 0.24, decalGlow: [0.7, 1.3, 3.4],
  },
  hail_shard: {
    core: [3.4, 5.6, 8.0], glow: [0.45, 0.85, 1.3], spark: [2.6, 4.2, 6.2], trail: [1.0, 1.8, 2.8],
    light: [0.6, 0.85, 1.0], lightI: 2.5, lightD: 3, impact: 0.55, decal: 'frost', decalSize: 0.16, decalGlow: [0, 0, 0],
  },
  shockwave_orb: {
    core: [5.0, 6.0, 14.0], glow: [0.75, 0.9, 2.6], spark: [3.2, 3.8, 9.5], trail: [1.4, 1.7, 4.6],
    light: [0.55, 0.62, 1.0], lightI: 6, lightD: 6, impact: 1.6, accent: [5.5, 4.0, 1.6],
  },
  mage_bolt: {
    core: [2.6, 7.5, 1.3], glow: [0.38, 1.25, 0.16], spark: [1.6, 5.0, 0.7], trail: [0.7, 2.3, 0.3],
    light: [0.45, 1.0, 0.22], lightI: 4, lightD: 4.5, impact: 1.0, decal: 'scorch', decalSize: 0.16, decalGlow: [0.45, 1.6, 0.18],
  },
  mage_orb: {
    core: [9.0, 3.6, 0.9], glow: [1.7, 0.52, 0.1], spark: [6.5, 2.4, 0.5], trail: [3.0, 0.95, 0.18],
    light: [1.0, 0.45, 0.14], lightI: 7, lightD: 6, impact: 1.5, accent: [1.2, 4.0, 0.6],
  },
  wraith_bolt: {
    core: [4.4, 5.6, 7.8], glow: [0.6, 0.82, 1.25], spark: [2.6, 3.4, 5.0], trail: [1.0, 1.4, 2.2],
    light: [0.62, 0.78, 1.0], lightI: 3.5, lightD: 4.5, impact: 0.9, decal: null,
  },
  sentinel_shard: {
    core: [9.0, 3.4, 0.8], glow: [1.7, 0.55, 0.12], spark: [6.5, 2.4, 0.5], trail: [2.4, 0.8, 0.18],
    light: [1.0, 0.42, 0.12], lightI: 5, lightD: 4.5, impact: 1.2, decal: 'molten', decalSize: 0.22, decalGlow: [2.4, 0.8, 0.18],
  },
};
export const DEFAULT_PAL = PAL.firefly_bolt;
export function pal(kind) { return PAL[kind] || DEFAULT_PAL; }

/** Surface responses: debris albedo, dust albedo, debris type. */
export const SURF = {
  stone: { debris: 'chip', albedo: [0.36, 0.34, 0.31], dust: [0.42, 0.4, 0.37], decal: true },
  rock: { debris: 'chip', albedo: [0.3, 0.28, 0.26], dust: [0.38, 0.35, 0.32], decal: true },
  wood: { debris: 'splinter', albedo: [0.42, 0.27, 0.15], dust: [0.4, 0.3, 0.2], decal: true },
  metal: { debris: 'sparks', albedo: [0.5, 0.5, 0.52], dust: [0.3, 0.3, 0.3], decal: true },
  glass: { debris: 'glass', albedo: [0.7, 0.8, 0.85], dust: [0.5, 0.55, 0.6], decal: true },
  cloth: { debris: 'fiber', albedo: [0.35, 0.3, 0.42], dust: [0.38, 0.35, 0.36], decal: true },
  paper: { debris: 'fiber', albedo: [0.75, 0.68, 0.52], dust: [0.5, 0.46, 0.4], decal: true },
  grass: { debris: 'chip', albedo: [0.2, 0.26, 0.12], dust: [0.3, 0.3, 0.22], decal: true },
  dirt: { debris: 'chip', albedo: [0.28, 0.22, 0.16], dust: [0.36, 0.3, 0.24], decal: true },
  water: { debris: 'droplet', albedo: [0.5, 0.6, 0.7], dust: [0.6, 0.66, 0.72], decal: false },
  flesh: { debris: 'arcane', albedo: [0.4, 0.3, 0.3], dust: [0.4, 0.35, 0.35], decal: false },
  ethereal: { debris: 'wisp', albedo: [0.6, 0.7, 0.8], dust: [0.6, 0.7, 0.8], decal: false },
};
export function surf(name) { return SURF[name] || SURF.stone; }
