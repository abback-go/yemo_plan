// OWNER: weapons (wands/staff/focus, viewmodel + hands, ADS, recoil, mana,
// reload channel, equipment). STUB. Contract: ARCHITECTURE.md §3.weapons.
export default function createWeapons(ctx) {
  return {
    current: null, ads: 0, list: [],
    equip() {}, defs: {},
    equipment: { shockwave: { ready: true, cooldown: 0 }, ward: { ready: true, cooldown: 0 }, blink: { ready: true, cooldown: 0 } },
  };
}
