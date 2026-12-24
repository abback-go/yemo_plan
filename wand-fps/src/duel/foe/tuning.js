// OWNER: duel/foe. Numbers of the duellist (DUEL.md §8). Seconds and metres. The timelines in
// attacks.js and the poses in anims.js are cut to these; the playtests measure against them.

export const FOE = {
  health: 1500, poise: 100, poiseRegen: 12, poiseDelay: 2, stagger: 1.4,
  approach: 5.5, stalk: 2.5, back: 2.6, accel: 26, turn: 6, turnAttack: 2,
  near: 2.4, far: 9, bodies: 1.32,                // closest he steps to the player himself
  gap: [0.5, 1.3], gapPressed: [0.3, 0.8],        // rest between two attacks; below 45 % health
  idleMax: 2.2,                                   // never longer than this without the next one starting
  armour: 1.8,                                    // after being driven back he cannot be driven back again for this long
  partMul: { head: 1.5, weak: 2, body: 1, limb: 0.85 },
};

export const ATTACKS = {
  dash: { id: 'dash', range: [4.4, 14], tell: 0.55, reach: 0.45, speed: 14, top: 29, amount: [26], at: [0], source: 'melee', window: 0.09 },
  combo: { id: 'combo', range: [0, 4.4], tell: 0.42, at: [0, 0.4, 0.92], amount: [14, 14, 24], source: 'melee', window: 0.09 },
  shards: { id: 'shards', range: [6, 30], tell: 0.6, at: [0, 0.16, 0.32], amount: [10, 10, 10], source: 'shard', speed: 38, returned: 60, returnedPoise: 25 },
  beam: { id: 'beam', range: [8, 30], tell: 0.9, at: [0], hold: 1.5, turn: 0.7, dps: 22, packet: 0.25, source: 'beam', lock: 0.25 },
};
export const ATTACK_IDS = Object.keys(ATTACKS);
