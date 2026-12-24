// OWNER: duel/arena (first version by core). What a duel boot leaves out of the
// castle, as plain data + pure functions. Imported by the boot hooks in
// world/, lighting/ and ai/ in EVERY boot, so this file must stay free of
// side effects: no three objects created outside a function that a duel boot
// calls (the two Vector3 of DUEL_START are inert data).
import * as THREE from 'three';

/** Play space (DUEL.md §2): between the two pier rows of the great nave. */
export const ARENA = {
  floorY: 0.6,
  minX: -7.3, maxX: 7.3, minZ: -84, maxZ: -45,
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
]);
export function inDuelBoot(lightKey) { return !FAR_LIGHTS.has(lightKey); }

const onFloor = (p) => Math.abs(p.x) < 7 && p.z > -86 && p.z < -44 && p.y < 2;

/** Clear the nave floor: desks, chairs, candles, book piles, lectern, candelabra. In place. */
export function filterArena({ lightAnchors, propAnchors, navBlocks }) {
  const keep = (list, test) => { let w = 0; for (const a of list) if (test(a)) list[w++] = a; list.length = w; };
  keep(propAnchors, (a) => !onFloor(a.position) || a.type === 'sconce_torch' || a.type === 'rug');
  keep(lightAnchors, (a) => a.type !== 'candles' || !onFloor(a.position));
  keep(navBlocks, (b) => !(b.min[0] > -7 && b.max[0] < 7 && b.min[2] > -86 && b.max[2] < -44));
}
