// OWNER: duel/core. Duel event names (payloads: DUEL.md §6). Emit through
// ctx.events; vectors in payloads are always fresh clones (listeners keep them).
//
// Not to be emitted while a duel runs: WEAPON_FIRE, WEAPON_EQUIP, EQUIP_USE,
// EXPLOSION (they drag in the old wand sounds and the blue blast dome).

export const DEV = {
  STATE: 'duel:state',           // { state, prev }                       off | ready | fight | won | lost
  ACTION: 'duel:action',         // { id, serial, def, combo }            an action started (same tick as the key)
  RELEASE: 'duel:release',       // { id, serial, position, direction, charge, ranged }   the blow / shot lets go
  HIT: 'duel:hit',               // { id, target, part, position, normal, direction, amount, strength, weak, killed, ranged, blocked }   blocked: his blade was in the way (part 'blade', position on it)
  WHIFF: 'duel:whiff',           // { id, position, normal, surface }     melee swing met nothing (surface null)
  WALL: 'duel:wall',             // { id, position, normal, surface }     blade / sword-light met stone
  PARRY: 'duel:parry',           // { perfect, position, direction, source:'melee'|'shard'|'beam', attack }
  DASH: 'duel:dash',             // { from, to, direction }
  LANCE: 'duel:lance',           // { phase:'aim'|'charge'|'pip'|'full'|'fire'|'cancel', charge, from, to, hits }
  TETHER: 'duel:tether',         // { phase:'cast'|'latch'|'taut'|'strain'|'release'|'break', position }
  FLOURISH: 'duel:flourish',     // { name, serial, auto }                one begins
  FLOURISH_BEAT: 'duel:flourish_beat', // { name (family), clip, phase, serial, auto, position }   its moments: gather whirl stop | write close answer | release catch | shed raise salute lower | flick | settle
  SLOW: 'duel:slow',             // { on, k, reason }
  FOE: 'duel:foe',               // { phase:'tell'|'launch'|'strike'|'end'|'block'|'flinch'|'stagger'|'kneel'|'rise'|'footfall'|'grab'|'impact'|'death', attack, position, duration, level }
  PLAYER_HIT: 'duel:player_hit', // { amount, attack, direction, position }
  DENY: 'duel:deny',             // { action, left }                      a key whose move is still recharging (left: s)
  DODGE: 'duel:dodge',           // { attack, source, position }          a blow went through thin air: the dash was in time
};
