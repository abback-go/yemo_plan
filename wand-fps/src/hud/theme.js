// OWNER: hud. Shared palette, fonts and every Korean string the HUD shows
// (R7: all on-screen text is Korean; R8: original IP only — names come from
// ARCHITECTURE §7).

export const FONT = '"Noto Sans CJK KR", "Noto Sans KR", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
export const SERIF = '"Noto Serif CJK KR", "Noto Serif KR", "Batang", serif';

/** Logical design resolution. Every anchor group is laid out at this size and scaled. */
export const DESIGN_W = 1280;
export const DESIGN_H = 720;

export const C = {
  parch: '#efe7d3',
  parchDim: 'rgba(239,231,211,0.62)',
  parchFaint: 'rgba(239,231,211,0.22)',
  gold: '#dcbc78',
  goldHi: '#f3d99a',
  goldDim: 'rgba(220,188,120,0.55)',
  goldFaint: 'rgba(220,188,120,0.28)',
  arcane: '#b8d4ff',
  arcaneDim: 'rgba(184,212,255,0.55)',
  ember: '#ff6a45',
  blood: '#e2392c',
  bloodDeep: '#8e0f0a',
  ink: 'rgba(7,9,15,0.62)',
  shadow: 'rgba(0,0,0,0.85)',
};

/** Local player's callsign (§7). */
export const PLAYER_NAME = '등지기';

export const WEAPONS = {
  firefly: { name: '반딧불', cls: '연사 완드', pips: 'slim', baseSpread: 0.020, moveSpread: 0.030, adsSpread: 0.004 },
  starlance: { name: '별창', cls: '장거리 지팡이', pips: 'lance', baseSpread: 0.010, moveSpread: 0.045, adsSpread: 0.0 },
  hailstone: { name: '우박', cls: '산탄 포커스', pips: 'shard', baseSpread: 0.070, moveSpread: 0.025, adsSpread: 0.045 },
};

export const ENEMIES = {
  sentinel: '석상 파수병',
  wraith: '창백한 망령',
  battlemage: '잿빛 맹약 전투술사',
};

export const EQUIPMENT = [
  { kind: 'shockwave', key: 'G', label: '충격파', full: '비전 충격파' },
  { kind: 'ward', key: 'X', label: '결계', full: '수호 결계' },
  { kind: 'blink', key: 'V', label: '순보', full: '순보' },
];

/** Speaker name colours for subtitles. Unknown speakers fall back to parchment. */
export const SPEAKERS = {
  '에블린 바스': '#ecc777',
  '기록관장 에블린 바스': '#ecc777',
  [PLAYER_NAME]: '#b8d4ff',
  '잿빛 맹약 전투술사': '#ff7a52',
  '잿빛 맹약': '#ff7a52',
  '맹약 지휘관': '#ff7a52',
};

export const STRINGS = {
  gameTitle: '잿빛 첨탑',
  academy: '아스크레일 비전학원',
  motto: '등불은 어둠을 세지 않는다.',
  clickToStart: '클릭하여 시작',
  startMission: '임무 시작',
  startDuel: '전투 시연',
  duelRestart: '처음부터 다시 겨루기',
  duelRetry: '클릭하여 다시 도전',
  duelSubtitle: '대도서관 · 석상 파수병과의 일대일 결투',
  paused: '일시정지',
  resume: '계속하기',
  controls: '조작법',
  restart: '처음부터',
  back: '돌아가기',
  died: '쓰러졌다',
  checkpoint: '클릭하여 마지막 체크포인트에서 다시 시작',
  lockFailed: '마우스 잠금에 실패했습니다 — 다시 클릭하세요',
  missionComplete: '임무 완료',
  missionFailed: '임무 실패',
  missionName: '별의 색인',
  clickToContinue: '클릭하여 계속',
  reloadNeeded: '재충전 필요',
  reloading: '재충전 중',
  empty: '마나 고갈',
  mana: '마나',
  health: '체력',
  newObjective: '새 목표',
  statTime: '시간',
  statKills: '처치',
  statAccuracy: '정확도',
  statHeadshots: '헤드샷',
  ready: '준비',
  active: '활성',
  north: '북', east: '동', south: '남', west: '서',
  northEast: '북동', southEast: '남동', southWest: '남서', northWest: '북서',
  metres: 'm',
  build: '프로토타입 빌드 0.1',
};

/** Controls list shown on the title screen and pause menu (key caps, label). */
export const CONTROLS = [
  [['W', 'A', 'S', 'D'], '이동'],
  [['Shift'], '질주'],
  [['Space'], '점프 · 넘기'],
  [['C'], '앉기 (질주 중: 슬라이드)'],
  [['Ctrl'], '앉기 유지'],
  [['Q', 'E'], '기울이기'],
  [['좌클릭'], '시전'],
  [['우클릭'], '조준'],
  [['R'], '재충전'],
  [['1', '2', '3'], '무기 교체 · 휠'],
  [['G'], '비전 충격파'],
  [['X'], '수호 결계'],
  [['V'], '순보'],
  [['F'], '상호작용'],
  [['Esc'], '일시정지'],
];

export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const lerp = (a, b, t) => a + (b - a) * t;
export const easeOutCubic = (x) => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
export const easeOutBack = (x) => { const c1 = 1.70158, c3 = c1 + 1; const t = clamp(x, 0, 1) - 1; return 1 + c3 * t * t * t + c1 * t * t; };
/** Wrap degrees into (-180, 180]. */
export const wrapDeg = (d) => { d = ((d + 180) % 360 + 360) % 360 - 180; return d === -180 ? 180 : d; };
export const fmtTime = (s) => {
  s = Math.max(0, Math.floor(s || 0));
  const m = Math.floor(s / 60), r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
};
