// OWNER: duel/ui. Every word the duel puts on the screen (R7 Korean, R8 own setting only).
export const TEXT = {
  foe: '석상 파수병',
  place: '대도서관 중앙 홀',
  card: '문을 지키던 돌이 깨어난다',
  dash: '순보', tether: '속박',
  paused: '일시정지', where: '전투 시연',
  resume: '계속하기', again: '처음부터 다시 겨루기', title: '타이틀로',
  controls: '조작', options: '설정', defaults: '기본값으로',
  lockFailed: '마우스를 아직 잡지 못했습니다. 잠시 뒤 다시 클릭하세요.',
  unlocked: '화면을 눌러 마우스로 시점 돌리기',
  won: '석상이 무너졌다', wonKicker: '결투 기록', wonSub: '대도서관에 다시 고요가 내린다',
  retry: '다시 하기', lost: '쓰러졌다', lostSub: (left) => `석상에게 남은 체력 ${left}%`, lostRetry: '다시 도전',
  stats: ['걸린 시간', '적중', '정확한 쳐내기', '최장 연격', '받은 피해'],
  tiers: { auto: '자동', high: '높음', medium: '중간', low: '낮음' },
  auto: (tier, scale, fps) => `지금 ${tier} · 해상도 ${scale}%${fps ? ` · 초당 ${fps}장` : ''}`,
};

/** One line, shown the first time a situation comes up. [key caps, what to do] */
export const HINTS = {
  attack: [['좌클릭'], '검무 · 누르고 있으면 이어서 벤다'],
  parry: [['F'], '칼이 닿기 직전에 쳐내기'],
  shards: [['F'], '날아오는 돌을 쳐서 되돌리기'],
  beam: [['Shift'], '순보로 빛줄기 벗어나기'],
  dash: [['Shift'], '순보로 단숨에 파고들기'],
  aim: [['우클릭'], '누르고 있으면 별창을 겨눈다'],
  charge: [['좌클릭'], '누르고 있으면 충전, 떼면 발사'],
  tether: [['E'], '두 줄기 빛으로 석상 휘감기'],
  flourish: [['G'], '숨 돌릴 틈에 검 묘기'],
};

/** Names of the option rows (order = order on the screen). */
export const OPTION_LABEL = {
  shake: '화면 흔들림', flash: '번쩍임', sensitivity: '마우스 감도', aimSensitivity: '조준 감도',
  master: '전체 음량', sfx: '효과음', music: '음악', quality: '화질', fov: '시야각',
};
