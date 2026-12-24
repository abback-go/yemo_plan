// OWNER: ai. Gameplay tuning for the three enemy types (one place to balance).
//
// Damage taken: spells already applied the weapon's head multiplier when
// info.multiplied === true, so `takeMul` is RELATIVE to that (armour / weak
// points per type). Without info.multiplied (e.g. scripted damage) `headMul`
// is applied as well.

export const TYPES = {
  battlemage: {
    name: '잿빛 맹약 전투술사',
    health: 140, pool: 8,
    radius: 0.34, height: 1.8,
    walk: 1.55, run: 4.3, strafe: 2.6, turn: 7.5, accel: 18,
    vision: { fov: 120, range: 36, nearRange: 7 },
    reaction: [0.6, 1.0],    // r1: read-able beat between being spotted and the first (warning) bolt
    headMul: 2.0, takeMul: { head: 1.0, body: 1.0, limb: 0.8 },
    staggerHit: 45, staggerTime: 0.75,
    burst: { count: [3, 4], interval: 0.13, pause: [0.55, 0.95], cover: [0.6, 1.3] },
    spread: 0.0125,          // radians (1 sigma) at 0 m for a still target; grows with distance / target speed
    lead: 0.6,
    orb: { cooldown: [9, 14], chance: 0.35, minDist: 7, maxDist: 26 },
    coverBand: [9, 20],
    corpse: 6.5,
  },
  wraith: {
    name: '창백한 망령',
    health: 90, pool: 6,
    radius: 0.34, height: 1.9,
    walk: 2.2, run: 5.6, strafe: 4.6, turn: 10, accel: 26,
    vision: { fov: 150, range: 32, nearRange: 9 },
    reaction: [0.45, 0.75],
    headMul: 1.8, takeMul: { head: 1.2, body: 1.0, limb: 0.6 },
    staggerHit: 35, staggerTime: 0.45,
    bolt: { cooldown: [1.3, 2.2] },
    dash: { speed: 15, time: 0.42, damage: 16, range: 7.2, cooldown: [3.5, 5.5], reach: 1.5 },   // range < speed*time + reach
    spread: 0.02,
    lead: 0.2,
    orbit: [7.5, 13],
    corpse: 0,
  },
  sentinel: {
    name: '석상 파수병',
    health: 900, pool: 4,
    radius: 0.5, height: 2.4,
    walk: 1.35, run: 1.9, strafe: 1.1, turn: 2.4, accel: 6,
    vision: { fov: 100, range: 30, nearRange: 8 },
    reaction: [0.5, 0.75],
    headMul: 2.0, takeMul: { head: 1.6, body: 0.7, limb: 0.55 },
    staggerHit: 70, staggerWindow: [130, 1.0], staggerTime: 1.15,
    shard: { count: 3, interval: 0.24, cooldown: [2.6, 3.6], minDist: 6, maxDist: 38 },
    slam: { range: 3.7, radius: 4.2, damage: 42, impulse: 9, windup: 0.78, recover: 0.9, cooldown: [3.2, 4.2] },
    spread: 0.011,
    lead: 0.75,
    keep: [5, 14],
    corpse: 5.5,
  },
};

export const SQUAD = {
  tokens: 2,              // simultaneous shooters
  tokensLowHealth: 1,     // player below 35 HP: CoD-style mercy
  alertShareLOS: 25,      // m: allies with line of sight to the caller join in
  alertShareBlind: 12,    // m: allies without line of sight still hear the call
  hearing: { cast: 30, castBlind: 18, explosion: 42, sprint: 13, walk: 5.5, crouch: 2.2 },
};

/** Korean call-outs (ai:callout payload text). */
export const CALLOUTS = {
  battlemage: {
    alert: ['침입자다! 별의 색인을 지켜라!', '저기다! 포위해!', '학원의 개가 들어왔다!'],
    flank: ['측면으로 돈다!', '내가 돌아간다, 붙잡아 둬!'],
    orb: ['잿불 구체 간다!', '숨어도 소용없다!'],
    cover: ['엄폐!', '자리 옮긴다!'],
    lost: ['어디 갔지?', '흩어져서 찾아라!'],
    death: ['맹약이여…'],
  },
  wraith: { alert: ['(망령의 비명)'], flank: ['(속삭임이 등 뒤로 번진다)'] },
  sentinel: { alert: ['(석상이 삐걱이며 깨어난다)'], slam: ['(바닥을 내려친다)'] },
};
