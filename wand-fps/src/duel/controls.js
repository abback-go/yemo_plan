// OWNER: duel/core. Key map of the duel and its control list (title and pause
// screens). Pure data: hud/menus.js imports it in every boot.

/** code -> action, installed on ctx.input.bindings while a duel runs (left Ctrl stays unbound: Ctrl+W closes the tab). */
export const DUEL_BINDINGS = {
  KeyW: 'forward', KeyS: 'back', KeyA: 'left', KeyD: 'right',
  ArrowUp: 'forward', ArrowDown: 'back', ArrowLeft: 'left', ArrowRight: 'right',
  Space: 'jump', KeyC: 'crouch', Escape: 'pause',
  Mouse0: 'd_attack', Mouse2: 'd_aim',
  KeyF: 'd_parry', Mouse4: 'd_parry',              // Mouse4 = forward side button
  ShiftLeft: 'd_dash', ShiftRight: 'd_dash', Mouse3: 'd_dash',   // Mouse3 = back side button
  KeyE: 'd_tether', KeyG: 'd_flourish',
  KeyQ: 'd_ember', KeyR: 'd_quake',                // reserved: stage 2, nothing listens yet
};

/** [key caps, label] rows, same shape as hud/theme.js CONTROLS. Stage 1 keys only. */
export const DUEL_CONTROLS = [
  [['W', 'A', 'S', 'D'], '이동 · 자동 질주'],
  [['좌클릭'], '검무'],
  [['우클릭'], '별창 조준'],
  [['우클릭', '좌클릭'], '별창 충전'],
  [['F'], '쳐내기'],
  [['Shift'], '순보'],
  [['E'], '쌍류 속박'],
  [['G'], '검 묘기'],
  [['Space'], '점프'],
  [['C'], '슬라이드'],
  [['Esc'], '일시정지'],
];
