// OWNER: mission. Every piece of on-screen mission text (Korean, original IP —
// ARCHITECTURE §7). Speakers must match hud/theme.js SPEAKERS for colouring.

export const EVELYN = '에블린 바스';
export const COMMANDER = '맹약 지휘관';

export const STAGES = [
  { id: 'infiltrate', title: '잠입', subtitle: '달빛 안뜰을 건너 대도서관의 문을 열어라' },
  { id: 'defend', title: '방어', subtitle: '천구의 봉인 의식이 끝날 때까지 제단을 사수하라' },
  { id: 'escape', title: '탈출', subtitle: '경보가 울린 성을 거슬러 성문까지 달아나라' },
];

export const OBJ = {
  courtyard: '안뜰을 건너 시계탑 관문으로',
  cloister: '회랑을 지나 대도서관 대문으로',
  doors: '대도서관 대문의 서약 봉인을 풀어라',
  enter: '대도서관 안으로 들어가라',
  dais: '천구의 제단으로 가라',
  ritualStart: '천구의에 손을 얹어 봉인 의식을 시작하라',
  ritual: '봉인 의식이 끝날 때까지 제단을 지켜라',
  ritualPaused: '제단으로 돌아가라 — 의식이 멈췄다',
  escape: '경보를 뚫고 성문까지 탈출하라',
};

export const PROMPT = {
  doors: '[F] 길게 눌러 봉인 해제',
  orrery: '[F] 길게 눌러 의식 시작',
};

export const NOTE = {
  checkpoint: '체크포인트 — 다시 시작',
  saved: '체크포인트 저장됨',
  sentinel: '석상 파수병 — 등의 핵이 약점',
  sealed: '별의 색인 봉인 완료',
  time60: '성문 폐쇄까지 60초',
  time30: '성문 폐쇄까지 30초',
  time10: '성문 폐쇄까지 10초',
  ritualHalf: '봉인 의식 50%',
  ritualPaused: '의식 중단 — 제단에서 벗어났다',
};

export const FAIL = {
  gate: '성문의 쇠창살이 내려갔다',
};

/** Dialogue. Each entry: [speaker, text, seconds?]. */
export const LINES = {
  intro: [
    [EVELYN, '등지기, 인장 너머로 들리나? 다리를 건너면 달빛 안뜰이다.', 4.2],
    [EVELYN, '잿빛 맹약이 먼저 들어와 있다. 순찰조가 안뜰을 돌고 있어.', 4.2],
    [EVELYN, '관문 앞 파수병은 아직 잠들어 있다. 경보가 울리면 그것부터 깨어날 거야.', 4.8],
    [EVELYN, '조용히 지나가도 좋고, 네 방식대로 해도 좋아. 별의 색인만 지키면 된다.', 4.6],
  ],
  spotted: [
    [EVELYN, '들켰다! 파수병이 깨어나기 전에 길을 뚫어!', 3.4],
  ],
  sentinelWake: [
    [EVELYN, '석상이 깨어난다… 등 뒤의 균열, 거기 핵이 있다. 그걸 노려!', 4.4],
  ],
  courtyardClear: [
    [EVELYN, '안뜰이 조용해졌다. 시계탑 관문을 지나 회랑으로.', 3.8],
  ],
  stealthPass: [
    [EVELYN, '깔끔했어. 맹약은 아직 네가 들어온 줄도 몰라.', 3.6],
  ],
  cloister: [
    [EVELYN, '회랑이다. 정원의 안개가… 움직인다. 망령이야, 조심해.', 4.2],
    [EVELYN, '망령은 벽을 끼고 돌아. 등을 보이지 마.', 3.4],
  ],
  cloisterPush: [
    [EVELYN, '북쪽 보랑 끝이 도서관 대문이다. 밀고 나가!', 3.6],
  ],
  doors: [
    [EVELYN, '대문에 서약 봉인이 걸려 있다. 손을 대고 버텨. 몇 초면 풀려.', 4.4],
  ],
  doorsHold: [
    [EVELYN, '놈들이 몰려온다. 조금만 더!', 2.8],
  ],
  doorsOpen: [
    [EVELYN, '열렸다. 대도서관이다— 안으로!', 3.2],
  ],
  library: [
    [EVELYN, '제단 위의 천구의가 보이나? 저것이 별의 색인을 잠그는 열쇠야.', 4.4],
    [EVELYN, '의식을 시작하면 성 전체가 울린다. 맹약이 모든 문으로 몰려올 거야.', 4.4],
  ],
  orreryReady: [
    [EVELYN, '준비되면 천구의에 손을 얹어.', 2.8],
  ],
  ritualStart: [
    [EVELYN, '의식이 시작됐다. 별자리가 다 맞춰질 때까지 제단을 지켜!', 4.0],
  ],
  wave1: [
    [EVELYN, '정문 쪽! 첫 무리가 들어온다!', 3.0],
  ],
  taunt1: [
    [COMMANDER, '색인을 내놓아라, 등불의 개야. 그러면 네 학원의 탑 하나쯤은 남겨 주지.', 4.8],
  ],
  wave2: [
    [EVELYN, '회랑층이다! 계단 위에서 내려온다!', 3.2],
  ],
  half: [
    [EVELYN, '좋아, 별자리 절반이 맞춰졌다. 숨 돌려.', 3.4],
  ],
  westStrain: [
    [EVELYN, '서쪽 문… 뭔가 문을 두드리고 있어.', 3.2],
  ],
  westBurst: [
    [EVELYN, '파수병이 문을 부쉈다! 등 뒤의 핵을 쏴!', 3.6],
  ],
  final: [
    [EVELYN, '마지막 별이다! 모든 문에서 온다— 버텨!', 3.4],
    [COMMANDER, '의식을 멈춰라! 전원, 제단으로!', 3.2],
  ],
  ritualPaused: [
    [EVELYN, '제단에서 너무 멀어! 의식이 멈췄다, 돌아와!', 3.4],
  ],
  ritualDone: [
    [EVELYN, '봉인 완료! 별의 색인이 잠겼다—', 3.0],
  ],
  escape: [
    [EVELYN, '경보다, 종탑이 울린다! 정문은 놈들이 막았어. 서쪽 문, 필사실 통로로!', 4.6],
    [EVELYN, '성문 쇠창살이 내려가기 전에 빠져나와야 해. 시간이 없어!', 4.0],
  ],
  ambush: [
    [EVELYN, '통로 끝에 매복이다! 엄폐해!', 3.0],
  ],
  pursuit: [
    [EVELYN, '망령들이 뒤를 쫓는다. 멈추지 마!', 3.0],
  ],
  cloisterOut: [
    [EVELYN, '회랑 서쪽이다. 안뜰 터널로 빠져나가!', 3.4],
  ],
  courtyardOut: [
    [EVELYN, '성문이 보인다! 달려, 등지기!', 3.0],
  ],
  extracted: [
    [EVELYN, '다리를 건넜다… 해냈어, 등지기. 등불은 꺼지지 않았다.', 4.6],
  ],
  restart: [
    [EVELYN, '정신 차려, 등지기. 다시 간다.', 2.8],
  ],
};
