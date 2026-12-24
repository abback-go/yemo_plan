// OWNER: duel/sound (stub by core: silent). Plays DUEL_SOUNDS on the DEV events.
import { EV } from '../../engine/events.js';

export function createSound(ctx, duel) {
  return {
    /** Shared events whose campaign sounds stay off during a duel (ctx.audio.director.mute). */
    muted: new Set([EV.SPELL_CAST, EV.SPELL_IMPACT, EV.EXPLOSION, EV.HIT_CONFIRM, EV.KILL, EV.WEAPON_FIRE, EV.WEAPON_EQUIP, EV.WEAPON_DRY, EV.WEAPON_RELOAD, EV.WEAPON_ADS, EV.EQUIP_USE, EV.EQUIP_READY, EV.ENEMY_CAST, EV.ENEMY_ALERT]),
    update(dtA, dt) {},
    frame(frameDt) {},
  };
}
