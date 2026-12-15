// Synchronous event bus + the shared event catalogue.
// Payload shapes are documented in ARCHITECTURE.md §4. Subsystem-private
// events must be namespaced "<system>:<name>" and documented by the owner.

export const EV = Object.freeze({
  // lifecycle
  GAME_READY: 'game:ready',
  GAME_PAUSE: 'game:pause',
  GAME_RESUME: 'game:resume',
  // player movement / state
  PLAYER_FOOTSTEP: 'player:footstep',     // {position, surface, speed, crouched}
  PLAYER_JUMP: 'player:jump',             // {position}
  PLAYER_LAND: 'player:land',             // {position, surface, impactSpeed}
  PLAYER_SLIDE: 'player:slide',           // {position, start:boolean}
  PLAYER_MANTLE: 'player:mantle',         // {position, height}
  PLAYER_SPRINT: 'player:sprint',         // {start:boolean}
  PLAYER_DAMAGED: 'player:damaged',       // {amount, health, sourcePosition, type, direction}
  PLAYER_HEAL: 'player:heal',             // {health}
  PLAYER_DEATH: 'player:death',           // {killer}
  PLAYER_RESPAWN: 'player:respawn',       // {position}
  // weapons & equipment
  WEAPON_EQUIP: 'weapon:equip',           // {id, def}
  WEAPON_FIRE: 'weapon:fire',             // {id, origin, direction, ads, charges, maxCharges}
  WEAPON_DRY: 'weapon:dry',               // {id}
  WEAPON_RELOAD: 'weapon:reload',         // {id, phase:'start'|'end'|'cancel', duration}
  WEAPON_ADS: 'weapon:ads',               // {id, active:boolean}
  EQUIP_USE: 'equip:use',                 // {kind:'shockwave'|'ward'|'blink', position, direction}
  EQUIP_READY: 'equip:ready',             // {kind}
  // spells / combat
  SPELL_CAST: 'spell:cast',               // {projectile, kind, origin, direction, team, owner}
  SPELL_IMPACT: 'spell:impact',           // {projectile, kind, position, normal, surface, target?, part?}
  SPELL_EXPIRE: 'spell:expire',           // {projectile, kind, position}
  EXPLOSION: 'combat:explosion',          // {position, radius, kind, team, owner}
  DAMAGE: 'combat:damage',                // {target, amount, part, kind, position, direction, attacker, killed, headshot}
  HIT_CONFIRM: 'combat:hit',              // {target, part, headshot, killed, amount} (player-dealt only)
  KILL: 'combat:kill',                    // {victim, victimType, killer, weaponId, headshot, position}
  // AI
  ENEMY_SPAWN: 'ai:spawn',                // {enemy}
  ENEMY_ALERT: 'ai:alert',                // {enemy, position}
  ENEMY_CAST: 'ai:cast',                  // {enemy, kind, origin, direction}
  ENEMY_DEATH: 'ai:death',                // {enemy, position, ragdoll}
  // world / mission
  ZONE_ENTER: 'world:zone',               // {zone, previous}
  TRIGGER_ENTER: 'world:trigger',         // {id, trigger}
  MISSION_STAGE: 'mission:stage',         // {id, index, title, subtitle}
  OBJECTIVE: 'mission:objective',         // {text, target?(Vector3), progress?(0..1)}
  MISSION_COMPLETE: 'mission:complete',   // {time, kills}
  MISSION_FAIL: 'mission:fail',           // {reason}
  SUBTITLE: 'mission:subtitle',           // {speaker, text, duration}
  // audio cues not tied to another event
  SOUND: 'audio:cue',                     // {name, position?, volume?}
});

export class EventBus {
  constructor() { this.map = new Map(); this.trace = null; }
  on(type, fn) {
    let list = this.map.get(type);
    if (!list) { list = []; this.map.set(type, list); }
    list.push(fn);
    return () => this.off(type, fn);
  }
  once(type, fn) { const off = this.on(type, (p) => { off(); fn(p); }); return off; }
  off(type, fn) {
    const list = this.map.get(type);
    if (!list) return;
    const i = list.indexOf(fn);
    if (i >= 0) list.splice(i, 1);
  }
  emit(type, payload = {}) {
    if (this.trace) this.trace(type, payload);
    const list = this.map.get(type);
    if (!list || list.length === 0) return;
    // copy: handlers may unsubscribe while iterating
    const copy = list.slice();
    for (let i = 0; i < copy.length; i++) copy[i](payload);
  }
}
