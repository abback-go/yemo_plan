// OWNER: duel/arena. What a duel boot leaves out of the
// castle, as plain data + pure functions. Imported by the boot hooks in
// world/, lighting/ and ai/ in EVERY boot, so this file must stay free of
// side effects: no three objects created outside a function that a duel boot
// calls (the two Vector3 of DUEL_START are inert data).
import * as THREE from 'three';

/** Play space (DUEL.md §2): between the two pier rows of the great nave. */
export const ARENA = {
  floorY: 0.6,
  minX: -7.2, maxX: 7.2, minZ: -84, maxZ: -45,      // (a body of 0.34 m there clears the piers by 4 cm: a flat edge)
  pierX: 8.2,
  center: [0, 0.6, -64.5],
};

export const DUEL_START = { position: new THREE.Vector3(0, ARENA.floorY, -50), yaw: 0, pitch: 0 };
export const FOE_START = { position: new THREE.Vector3(0, ARENA.floorY, -72), yaw: Math.PI };

/** Bodies built in a duel boot: { type: pool size }. Two, so a rematch never waits for the rubble. */
export const DUEL_POOLS = { sentinel: 2 };

/** Horizontal bounds of the only region that exists (the moon shadow is fitted to it). */
export const DUEL_BOUNDS = { minX: -19, maxX: 19, minZ: -102, maxZ: -40 };

/** Hero lights that belong to regions a duel boot does not build. */
const FAR_LIGHTS = new Set([
  'brazier_gate_w', 'brazier_gate_e', 'brazier_fountain_w', 'brazier_fountain_e',
  'cloister_ne', 'cloister_sw', 'scriptorium', 'passage_torch',
  'altar_candles',                 // behind the north limit: baked like every other candle instead
]);
export function inDuelBoot(lightKey) { return !FAR_LIGHTS.has(lightKey); }

/** Light grid of a duel boot: the great library alone, on the lattice of the castle grid. */
export const DUEL_GRID = { min: [-20, -1, -104], fineN: [80, 28, 128], coarseN: [40, 14, 64], occMax: [20, 39, -40] };

/**
 * Baked-only fill (costs nothing per frame).
 *  aisles: moonlight standing low between the shelves, one source per bay on each side. The nave is
 *          lit warm from above, so a dark stone body in front of the arcade reads as a silhouette
 *          against cool haze instead of black on black.
 *  nave:   a breath of warm light at chest height along the middle, so that the front of the foe
 *          keeps its shape between two chandeliers.
 */
export const DUEL_FILLS = [];
for (let k = 0; k < 8; k++) for (const s of [-1, 1]) {
  DUEL_FILLS.push({ p: [s * 12.5, 2.8, -47 - 6 * k], c: [2.1, 3.2, 6.1], range: 9.5, dmin: 1.8, skipEnd: 0.4 });
}
for (let k = 0; k < 6; k++) DUEL_FILLS.push({ p: [0, 2.9, -47 - 7.4 * k], c: [2.3, 1.9, 1.55], range: 9, dmin: 2.4, skipEnd: 0.4 });

/**
 * Texture sets nothing in the hall shows (gardens, cobbles, roofs, ivy). A duel boot
 * still generates them, at 1/8 size, so any material name keeps working.
 */
const FAR_SETS = new Set([
  'grass', 'moss', 'dirt', 'water', 'stone_cobble', 'stone_roof_slate', 'foliage_ivy',
]);
export const FAR_SET_Q = 1 / 8;
export function duelSetQuality(name) { return FAR_SETS.has(name) ? FAR_SET_Q : 1; }

/** Shading terms that are always zero under a roof (moss, rain, lawn edges): not evaluated in a duel. */
export const INDOOR_PARAMS = { tpMoss: [0, null, null, null], tpWet: [0, 0, null, null], tpSpill: [0, 0, null, null] };

const onFloor = (p) => Math.abs(p.x) < 7 && p.z > -86 && p.z < -44 && p.y < 2;

/** Clear the nave floor: desks, chairs, candles, book piles, lectern, candelabra. In place. */
export function filterArena({ lightAnchors, propAnchors, navBlocks }) {
  const keep = (list, test) => { let w = 0; for (const a of list) if (test(a)) list[w++] = a; list.length = w; };
  keep(propAnchors, (a) => !onFloor(a.position) || a.type === 'sconce_torch' || a.type === 'rug');
  keep(lightAnchors, (a) => a.type !== 'candles' || !onFloor(a.position));
  keep(navBlocks, (b) => !(b.min[0] > -7 && b.max[0] < 7 && b.min[2] > -86 && b.max[2] < -44));
}
