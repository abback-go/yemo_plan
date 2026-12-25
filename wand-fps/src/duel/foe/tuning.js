// OWNER: duel/foe. Numbers of the duellist (DUEL.md §8). Seconds and metres. The timelines in
// attacks.js and the poses in anims.js are cut to these; the playtests measure against them.

export const FOE = {
  health: 5900, poise: 265, poiseRegen: 12, poiseDelay: 2, stagger: 1.4,
  approach: 5.5, stalk: 2.5, sidle: 1.75, back: 2.6, weave: 4.6, accel: 26, turn: 6, turnAttack: 2,
  // sidle: pace round the player when nothing hurries him; faster than that he would have to cross his legs
  near: 2.4, far: 9, bodies: 1.32,                // closest he steps to the player himself
  gap: [0.5, 1.3], gapPressed: [0.3, 0.8],        // rest between two attacks; below 45 % health
  idleMax: 2.2,                                   // never longer than this without the next one starting
  press: { hard: 1.1, late: 1.8, out: 2.2, bound: 2.5, due: 2.5 },  // s since his last attack ended (the player's clock, slow motion included): nothing breaks his guard or drives him back any more / he takes the first chance / he strikes out of a spring, without landing first / not even the streams hold him / not even a stab keeps him quiet
  armour: 1.8,                                    // after being driven back he cannot be driven back again for this long
  spear: 0.84,                                     // strength of a lance from which it is a spear and not a dart: charge 0.6 and more
  thrust: { shove: 0.35, hush: 0.42 },            // a stab that lands: m he loses within 0.15 s whatever he is doing, s in which he announces nothing new
  firm: { time: 3, share: 0.5 },                  // up from his knee he takes only this share of poise damage for this long
  dogged: 0.5,                                    // below this share of health only a perfect parry breaks his string off
  ward: { damage: 0.12, poise: 1.2, cos: 0.42, answer: 0.16 },   // a blow taken on the blade: share of the damage, factor on the poise, how far round he sees (cos), s off his rest per warded blow
  bound: { move: 0.3, turn: 0.35, hold: 1.0, dash: 11.5, hitch: 0.1 },    // drawn tight by the streams: share of his pace and turning left, s before he tears loose, m/s his dash still makes, s a blow of his hangs in them before it comes free
  pace: { length: 68, k: 1, min: 0.85, max: 1.3 },   // the bout keeps its length: his stone gives a little more when it drags, a little less when it runs ahead of `length` s
  partMul: { head: 1.5, weak: 2, body: 1, limb: 0.85 },
};

// sweep: m/s the burning end of the beam moves at most while it follows him. Who walks (5.9 m/s) leaves it behind at any range; who stops is caught again.
export const ATTACKS = {
  dash: { id: 'dash', range: [4.4, 14], tell: 0.55, reach: 0.45, speed: 14, top: 29, amount: [26], at: [0], source: 'melee', window: 0.09 },
  combo: { id: 'combo', range: [0, 4.4], tell: 0.42, at: [0, 0.4, 0.92], amount: [14, 14, 24], source: 'melee', window: 0.09 },
  shards: { id: 'shards', range: [6, 30], tell: 0.6, at: [0, 0.16, 0.32], amount: [10, 10, 10], source: 'shard', speed: 38 },
  beam: { id: 'beam', range: [8, 30], tell: 0.9, at: [0], hold: 1.5, turn: 0.7, sweep: 4.2, dps: 22, packet: 0.25, source: 'beam', lock: 0.25 },
};
export const ATTACK_IDS = Object.keys(ATTACKS);
