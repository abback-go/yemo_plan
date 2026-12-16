// OWNER: lighting. Fixture photometry and the fixed hero-light plan.
//
// Units: three.js physical lights (decay 2). `cd` = PointLight intensity in
// candela, colour is LINEAR rgb (1900–2400 K flame), `range` = light.distance
// (smooth cutoff), `lift` = offset of the flame from the anchor (m, along
// +Y), `out` = offset along the anchor normal (wall mounts), `halo` = glow
// sprite size (m), `flick` = flicker depth.

export const FIX = {
  torch:      { color: [1.0, 0.40, 0.11], cd: 7, range: 11, lift: 0.28, out: 0.24, halo: 0.95, flick: 0.20, rate: 1.0 },
  sconce:     { color: [1.0, 0.46, 0.15], cd: 4,  range: 9,  lift: 0.18, out: 0.22, halo: 0.62, flick: 0.11, rate: 0.8 },
  candles:    { color: [1.0, 0.52, 0.20], cd: 1.5, range: 4.8, lift: 0.14, out: 0, halo: 0.42, flick: 0.08, rate: 0.7 },
  chandelier: { color: [1.0, 0.48, 0.17], cd: 14, range: 12, lift: -0.35, out: 0, halo: 1.25, flick: 0.06, rate: 0.6 },
  brazier:    { color: [1.0, 0.36, 0.08], cd: 30, range: 17, lift: 0.62, out: 0, halo: 0.85, flick: 0.24, rate: 1.1 },
  lantern:    { color: [1.0, 0.50, 0.19], cd: 3.5, range: 8.5, lift: -0.12, out: 0, halo: 0.5, flick: 0.07, rate: 0.6 },
  window:     { color: [0.55, 0.62, 0.95], cd: 2.2, range: 9, lift: 0, out: 0.3, halo: 0, flick: 0, rate: 0 },
};

/** Chandeliers hung high (library nave, 12 m above the floor) are bigger rings of candles. */
export function chandelierScale(heightAboveFloor) {
  const h = Math.max(3, heightAboveFloor);
  return { cd: 14 * Math.pow(h / 4.2, 1.1), range: Math.max(12, h * 2.1), halo: 1.25 * Math.min(2.2, h / 5) };
}

// Hero lights: real three.js lights on the most important fixtures. Matched
// to the nearest anchor of the type (robust to anchor id changes). `merge`
// collapses N anchors around `near` into one light at their centroid.
export const HERO_POINTS = [
  { key: 'brazier_gate_w', type: 'brazier', near: [-4.6, 1.4, 23.5] },
  { key: 'brazier_gate_e', type: 'brazier', near: [4.6, 1.4, 23.5] },
  { key: 'brazier_fountain_w', type: 'brazier', near: [-4.6, 1.4, -1.5] },
  { key: 'brazier_fountain_e', type: 'brazier', near: [4.6, 1.4, -1.5] },
  { key: 'cloister_ne', type: 'chandelier', near: [13.8, 4.7, -16.3] },
  { key: 'cloister_sw', type: 'chandelier', near: [-13.8, 4.7, -39.8] },
  { key: 'nave_door', type: 'chandelier', near: [0, 12.6, -47] },
  { key: 'nave_dais', type: 'chandelier', near: [0, 12.6, -83] },
  { key: 'altar_candles', type: 'candles', near: [0, 2.9, -90], merge: 6.5 },
  { key: 'scriptorium', type: 'chandelier', near: [-26.4, 4.6, -53] },
];

// Shadow-casting spots (max 2, ARCHITECTURE §6).
export const HERO_SPOTS = [
  // centre nave chandelier: wide downward cone, shadows of columns, shelves, desks
  { key: 'nave_center', type: 'chandelier', near: [0, 12.6, -65], drop: 1.1, dir: [0, -1, 0], angle: 64, penumbra: 0.8, cdScale: 1.15, upFill: 0.45 },
  // escape-passage torch: down-and-out cone across the passage
  { key: 'passage_torch', type: 'torch', near: [-21.3, 2.9, -40.5], drop: -0.25, out: 0.35, dirOut: 0.62, dirDown: -0.78, angle: 72, penumbra: 0.7, cdScale: 2.0, upFill: 0.35 },
];

// Mood-only light (fixed count: exists from boot, intensity 0 at night).
export const RITUAL = { key: 'ritual', near: [0, 2.7, -89.4], color: [0.30, 0.60, 1.0], cd: 80, range: 22, halo: 2.2 };

export const FLASH_POOL = 6;

export const MOODS = {
  night: { fire: [1, 1, 1], fireGain: 1, moon: 1, amb: 1, ritual: 0, alarm: 0, glass: [0.85, 0.85, 0.85], flick: 1 },
  alarm: { fire: [1.0, 0.52, 0.34], fireGain: 1.7, moon: 0.6, amb: 1.15, ritual: 0, alarm: 1, glass: [1.2, 0.55, 0.45], flick: 1.7 },
  ritual: { fire: [0.85, 0.85, 1.0], fireGain: 0.6, moon: 1.15, amb: 0.9, ritual: 1, alarm: 0, glass: [0.7, 1.0, 1.9], flick: 0.7 },
};
