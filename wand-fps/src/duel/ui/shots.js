// OWNER: duel/ui. Every state of the duel's HUD and of its layers, each group in one boot.
import * as THREE from 'three';
import { DEV } from '../events.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
let t0 = 0, keys = {};
/** cues: { frame: (ctx, tap) => ... }; `keys` holds what stays pressed. */
const film = (cues) => (tick, s, ctx) => {
  s.clear();
  for (const k in keys) s.hold(k, keys[k]);
  const n = tick - t0;
  if (n % 2 === 0 && cues[n / 2]) cues[n / 2](ctx, s.tap);
};
const face = (ctx, yaw) => ctx.player.setLook(yaw, 0);
const post = (ctx, dist) => ctx.duel.start({ ready: 0, foe: 'idle', playerAt: { position: V(0, 0.6, -60), yaw: 0 }, foeAt: { position: V(0, 0.6, -60 - dist), yaw: Math.PI } });
const blow = (ctx, damage = 24) => ctx.duel.combat.incoming({ attack: 'combo', source: 'melee', damage, position: ctx.player.position.clone().setY(1.7), direction: V(0, 0, 1), attacker: ctx.duel.foe.enemy });
const hurtFoe = (ctx, amount, poise) => ctx.spells.dealDamage(ctx.duel.foe.enemy, amount, { part: 'body', kind: 'slash2', poise, position: ctx.duel.foe.enemy.position.clone().setY(1.8), direction: V(0, 0, -1), attacker: ctx.player });

export default [
  {
    name: 'duel_ui_fight',
    items: ['duel'],
    desc: '결투 HUD: 베기 둘, 찌르기, 보통·정확한 쳐내기, 피격 방향, 낮은 체력과 재사용, 조준, 등 뒤의 공격, 흐트러짐, 안내 한 줄',
    frames: 560,
    captureFrames: [38, 66, 98, 144, 200, 246, 300, 345, 392, 460, 520],
    setup(ctx) { keys = {}; post(ctx, 2.7); ctx.duel.ui.hints.forget(); for (const id of ['attack', 'dash']) ctx.duel.ui.hints.done(id); t0 = ctx.time.tick; },
    script: film({
      31: (c, tap) => tap('d_attack'), 59: (c, tap) => tap('d_attack'), 90: (c, tap) => tap('d_attack'),
      130: (c, tap) => { post(c, 2.7); tap('d_parry'); }, 140: (c) => blow(c),
      194: (c, tap) => tap('d_parry'), 196: (c) => blow(c),
      236: (c) => face(c, 0.7), 240: (c) => blow(c),
      280: (c) => { c.player.health = 40; face(c, 0); }, 285: (c) => blow(c), 290: (c, tap) => { keys.back = true; tap('d_dash'); }, 292: () => { keys = {}; },
      320: (c) => { c.player.health = 100; keys.d_aim = true; }, 350: () => { keys = {}; },
      374: (c) => face(c, Math.PI * 0.8), 378: (c) => c.duel.foe.force('combo'),
      440: (c) => { post(c, 3); }, 450: (c) => { hurtFoe(c, 260, 200); },
      500: (c) => { c.duel.ui.hints.forget(); post(c, 3); }, 512: (c) => c.events.emit(DEV.FOE, { phase: 'tell', attack: 'combo', duration: 0.6, position: c.duel.foe.enemy.position.clone(), level: 1 }),
    }),
  },
  {
    name: 'duel_ui_screens',
    items: ['duel'],
    desc: '결투 화면들: 제목 카드, 카드가 막대로 바뀌는 사이, 싸움 첫 순간, 일시정지와 설정, 쓰러짐, 기록',
    frames: 720,
    captureFrames: [40, 122, 170, 230, 330, 700],
    setup(ctx) { keys = {}; ctx.duel.start(); ctx.duel.ui.hints.forget(); t0 = ctx.time.tick; },
    script: film({
      180: (c) => { c.flags.menus = true; }, 200: (c) => c.hud.menu('pause'),
      240: (c) => { c.hud.menu(null); post(c, 3); }, 250: (c) => { hurtFoe(c, 480, 0); }, 255: (c) => c.player.damage(500, { kind: 'combo', attacker: c.duel.foe.enemy, direction: V(0, 0, 1) }),
      340: (c) => { c.hud.menu(null); post(c, 3); },
      350: () => { keys.d_attack = true; }, 415: () => { keys = {}; }, 420: (c, tap) => tap('d_parry'), 422: (c) => blow(c),
      460: (c) => hurtFoe(c, 99999, 0),
    }),
  },
];
