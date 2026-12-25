# mission — 설계 메모 (소유: mission)

단일 임무 「별의 색인」(ARCHITECTURE §7)을 CoD 캠페인식 호흡으로 짠다: 조용한 접근 → 교전 → 숨 돌리기 → 연출 비트 → 거점 사수 → 시간 제한 탈출. 화면 텍스트(대사·목표·프롬프트·알림)는 모두 한국어 원작 설정이고 `lines.js` 한 곳에만 있다. 결정론: `ctx.time` + `ctx.rng('mission')`, 봇은 `ctx.rng('mission:bot')`(R1/R2). 라이트를 추가하지 않는다(순간광은 `lighting.flash`, R3). 장면 오브젝트는 수호상 받침대 하나이고 부팅 때 카탈로그 머티리얼로 만든다(새 프로그램 없음, R4).

## 파일
| 파일 | 내용 |
|---|---|
| `index.js` | 런타임: 단계/비트 상태 머신, 비트 범위 타이머·리스너, 자막 큐, 목표·프롬프트, 길게 누르기 상호작용, 스폰(풀 소진 시 재시도), 통계, 체크포인트 재시작, 공개 API |
| `script.js` | 비트 스크립트(잠입·방어·탈출), 웨이브 표, 연출(수호상 각성, 서쪽 문 폭파, 의식 펄스, 종소리), 체크포인트 위치, 봇 목표(`goal()`) |
| `lines.js` | 단계 제목, 목표, 프롬프트, 알림, 실패 사유, 대사(에블린 바스 / 맹약 지휘관) |
| `pedestal.js` | 안뜰 수호상의 팔각 받침대(석재 몰딩, 황동 명판, 쇠사슬 족쇄, 룬 띠) + 상자 충돌체 |
| `bot.js` | 자동 플레이 봇(`createBot`) |
| `playtest.js` | 시나리오 6종 |
| `shots.js` | 비평 샷 4종 |

## 공개 API (`ctx.mission`)
- 계약(§3.mission): `stages`([{id,title,subtitle}]), `stage`(id), `start()`, `skipTo(stageId, opts)`, `state`('idle'|'running'|'complete'|'failed' — 실패 후에는 자동으로 체크포인트 재시작이라 'failed'에 머물지 않는다).
- 추가:
  - `restartFromCheckpoint()` — HUD 사망 화면이 호출. 적·투사체·랙돌 정리, 체크포인트에서 `player.respawn`(체력 회복), `weapons.refill()` + 반딧불 장착, 문·분위기 복원 후 그 비트 스크립트를 처음부터 다시 실행. 반환값 true/false.
  - `skipTo(id, { beat, at, keepPlayer })` — `beat`로 단계 안의 비트 지정, `at`은 시간형 비트의 경과 초(의식 진행 초, 탈출 경과 초).
  - `stageIndex`, `beat`, `checkpoint`({stage,beat}), `objective`({text,target,progress}), `interaction`({id,position,radius,hold,progress,inRange,label}|null), `elapsed`(임무 경과 초), `ritual01`(0..1), `timeLeft`(탈출 남은 초 | null), `paused`(사망 중).
  - `goal()` → `{position, radius, mode:'push'|'hold'|'interact', interact?, sprint?}` — 봇·디버그용 현재 목표 지점.
  - `stats` {kills, headshots, shots, pellets, hits, deaths, restarts, damageTaken, spawned, stageTimes{id:초}, beats[{stage,beat,t}]}.
  - `debugStats({elapsed,kills,shots,pellets,hits,headshots})` — 샷 전용(결과 화면 숫자).
  - `debug()` — 상태 스냅샷.
- 시작 규칙: 엔진이 부팅 중(`ctx.game.status === 'booting'`)에 부르는 `start()`는 부팅 훅일 뿐 임무를 시작하지 않는다. `flags.mission`이 true이면 `flags.menus`가 false일 때 첫 틱에, true일 때 `'hud:start'`(타이틀 클릭) 후에 시작한다. `flags.mission`이 false면 스스로 시작하지 않는다(샷·플레이테스트는 `start()`/`skipTo()`).

## 이벤트
- 발행(§4): `MISSION_STAGE {id,index,title,subtitle}`, `OBJECTIVE {text,target,progress}`(목표가 바뀔 때만 — 진행률은 `hud.objective()` 직접 호출로 갱신해 차임이 반복되지 않음), `SUBTITLE {speaker,text,duration}`(큐로 겹치지 않게), `MISSION_COMPLETE {time,kills}`, `MISSION_FAIL {reason}`, `SOUND {name,position,volume}`.
- 미션 전용: `mission:interact {id,phase:'start'|'complete',position}`, `mission:checkpoint {stage,beat}`, `mission:beat {stage,beat}`, `mission:death {stage,beat}`, `mission:restart {stage,beat}`, `mission:ritual {phase:'start'|'pulse'|'complete',progress}`.
- 구독: `WEAPON_FIRE`/`HIT_CONFIRM`/`KILL`/`PLAYER_DAMAGED`(통계), `PLAYER_DEATH`(비트 정지), `TRIGGER_ENTER`/`ZONE_ENTER`(비트 진행), `ENEMY_ALERT`(안뜰 경보), `'hud:start'`.

## 임무 흐름과 튜닝 값
### ① 잠입 `infiltrate`
- **gate**(체크포인트: `spawns.player_infiltrate` 다리 위): 전투술사 3(순찰 2 + 회랑 아케이드 1, `inf_court`) + 받침대 위 잠든 석상 파수병(`inf_guardian`). 에블린 소개 대사 4줄. 잠든 동안 파수병은 시야가 꺼져 있고(`losT`), 조사 상태로 들어가면 되돌린다.
  - 경보(전투술사 `ENEMY_ALERT`) → "들켰다!" + 전투 음악 → 1.6 s 뒤 파수병만 `ai.alarm(pos, 0.6)`. 파수병이 피격·소리·호출로 전투 상태가 되면 바로 각성.
  - 각성 연출 2.6 s: 0 s 먼지·삐걱임 → 1.1 s 족쇄 파단(사슬 고정쇠 4곳에서 불꽃·잿불·달군 쇳조각, 금속음, 섬광, 흔들림, 족쇄·룬 숨김) → 2.3 s 포효 + 룬 충격파 + "등의 핵이 약점" 알림. 각성 중에는 받침대 위에 머문다(`reactT`), 핵 발광을 0.06 → 1까지 올림.
  - 조용히 `cloister_enter`에 닿으면 "깔끔했어" 대사(잠입 성공 분기).
- **cloister**(체크포인트 (0,0,−9.2)): 북쪽 보랑의 전투술사 2 + 2.2 s 뒤 정원 안개에서 망령 3(0.9 s 간격, 안개 등장 FX). 9 s 뒤 남아 있으면 독려 대사.
- **doors**: 대문 앞에서 F 길게 2.5 s(`DOOR_HOLD`). 누르기 시작하면 망령 2 + 전투술사 1이 몰려온다. 떼면 진행률이 0.9/s로 줄어든다. 완료 → `doors.library_main.setOpen(1)`, 먼지·푸른 잿불·섬광·흔들림 → `library_inside` 트리거에서 방어 단계.
### ② 방어 `defend`
- **approach**(체크포인트: `spawns.player_defend`): 제단 앞에서 F 1.2 s로 의식 시작.
- **ritual**: 80 s(`RITUAL_SECONDS`), `defend_area` 안에 있을 때만 진행(벗어나면 목표가 "제단으로 돌아가라"로 바뀌고 경고, 8 s 쿨다운). 분위기 `ritual`. 웨이브는 의식 시간 기준:
  | 의식 초 | 내용 |
  |---|---|
  | 2.5 | 1파: 정문 안쪽 전투술사 2 + 망령 1 |
  | 9 | 맹약 지휘관 도발 |
  | 18 | 2파: 회랑층 동·서 전투술사 2 + 계단 동·서 망령 2(1파가 3명 이상 살아 있으면 최대 6 s 지연) |
  | 36 | 2명 이하 남으면 "절반" 숨 돌리기 대사 |
  | 40 / 41.4 / 42.6 | 서쪽 문 두드림(소리·먼지·섬광·거리 비례 흔들림) |
  | 44 | 서쪽 문 폭파 — 석상 파수병 + 전투술사 2(미니 클라이맥스) |
  | 60 | 마지막 파도: 정문·회랑층 전투술사 2 + 서쪽·정문 망령 2, 지휘관 대사 |
  | 70 | 3명 미만이면 계단 망령 2 추가 |
  | 80 | 봉인 완료 — 펄스가 도서관·회랑층의 적을 모두 쓰러뜨림, 3.2 s 뒤 탈출 |
  - 진입로 3곳 이상: 정문, 회랑층 계단(동·서), 서쪽 문. 20 s마다 천구의 룬 펄스(충격파 + 섬광), 진행에 따라 잿불 빈도 증가. HUD 진행 막대 = `ritual01`.
### ③ 탈출 `escape`
- **run**(체크포인트: `spawns.player_escape`): 150 s(`ESCAPE_SECONDS`). 분위기 `alarm`, 정문 닫힘·서쪽 문 열림. 종소리: 3.2 s 간격 4번 뒤 11 s 간격. 60/30/10 s 경고(10 s에 종). 시간이 다하면 `MISSION_FAIL`("성문의 쇠창살이 내려갔다") → 4.5 s 뒤 체크포인트 재시작.
- 매복: 필사실 통로·필사실·회랑 남서 전투술사 3 + 정원 망령 1. 회랑 진입 시 안뜰 전투술사 3(북서, 성문 서·동), 안뜰 진입 시 추격 망령 2. 실내에 있는 동안 22 s마다 추격 망령을 2마리까지 보충(경로상 16 m 뒤에서 안개 등장).
- 목표 지점은 탈출 경로(nav) 14 m 앞을 따라가고, 진행 막대는 남은 시간 비율.
- `extraction_gate` → 에블린 마무리 대사, 0.8 s 뒤 성문 쇠창살 하강, `MISSION_COMPLETE` + `hud.showResults`.

### 사망과 체크포인트
`PLAYER_DEATH` → 비트 정지(타이머·상호작용 동결). 메뉴가 켜져 있으면 HUD 사망 화면이 `restartFromCheckpoint()`를 부르고, 꺼져 있으면 3.5 s 뒤 스스로 재시작. 체크포인트는 gate / cloister / approach / run 네 곳이다. 의식 도중 사망하면 approach부터(의식 0초부터) 다시 한다.

## 자동 플레이 봇 (`bot.js`)
```js
const bot = createBot(ctx, { equipment: true });
ctx.input.setScript((tick, s) => bot.drive(tick, s));
bot.stats  // { shots, switches, reloads, equipment{shockwave,ward,blink}, engaged, stuck, maxStall, travelled, interacts, jumps, stuckAt[] }
```
- 사람과 같은 입력 인터페이스(`ctx.input` 스크립트)로만 조작한다. 시점은 `player.setLook` 지수 스무딩(14/s, 최대 7 rad/s).
- 이동: `mission.goal()`까지 `nav.findPath`(1.2 s마다 재계획), 웨이포인트 0.6 m 도달 판정, 적이 없을 때만 질주. 정지 1.6 s → 점프, 3.2 s → 재계획 + 순보.
- 표적: 10 Hz로 55 m 안의 가시 적 중 최단(근접 망령 가중, 현재 표적 유지 가중), 잠든 수호상은 무시. 탄속 리드 보정.
- 무기: 24 m 초과 별창(조준), 6.5 m 미만 우박, 그 사이 반딧불. 파수병은 16 m 초과 별창. 교체는 0.45 s 의도 유지 + 2.2 s 쿨다운. 조준 오차가 허용각 안일 때만 발사(반딧불 연사, 별창 0.42 s, 우박 0.9 s 간격). 0발이거나 교전이 끊기고 45% 미만이면 재충전.
- 장비: 무리(4.5 m 안 2명 이상) 또는 파수병에 충격파(9 s 간격), 교전 중 적 3명 이상이면 결계(22 s), 망령·파수병 3.6 m 안이면 뒤로 빠지며 순보.
- 상호작용: 목표가 `interact`이고 범위 안이면 F를 누르고 있는다.

## 플레이테스트 (`playtest.js`)
| 이름 | 내용 |
|---|---|
| `mission_api` | API 표면, 부팅 시 idle(flags.mission off), skipTo 3단계의 문·체크포인트·스폰, MISSION_STAGE/OBJECTIVE |
| `mission_checkpoint_restart` | 회랑 비트에서 사망 → 정지 → 3.5 s 뒤 재시작, 체크포인트 위치·체력·적 재배치 |
| `mission_bot_infiltrate` / `_defend` / `_escape` | 단계별 봇 플레이(godMode) |
| `mission_full_bot` | 전체 임무를 봇이 완주(godMode, maxTicks 600 s). 단계별 초, 처치, 발사, 명중, 받을 뻔한 피해 기록 |

최근 결과(mission-v1, SwiftShader 헤드리스): 전체 162.3 s(잠입 29.9 / 방어 97.2 / 탈출 35.1), 처치 29, 발사 355(탄 419), 명중 201(48%), 받을 뻔한 피해 733(53회), 사망 0, 정지 0. 봇은 사람보다 빠르다(질주·즉시 조준) — 사람 기준 예상 플레이 시간은 측정하지 않았다.

## 샷 (`shots.js`, items ['mission'])
- `mission_infiltrate` [170, 446]: 다리 위 작전 배너·첫 대사 / 안뜰 경보 속 수호상 각성 포효(룬 충격파).
- `mission_defend` [200, 519]: 의식 분위기의 천구의 제단 + 배너 / 돌아서서 신랑으로 밀려오는 1파에 응사, 지휘관 도발 자막.
- `mission_escape` [150, 559]: 경보 조명의 도서관 측랑 + 배너 / 안뜰에서 성문 매복을 제압 사격, 60초 경고.
- `mission_complete`: 다리 위 결과 화면(`debugStats`로 8:32, 34킬, 41%, 헤드샷 9).
샷의 카메라는 고정 위치 + 스크립트 시선이고, `aimFire`(가장 가까운 적 조준, 120틱 중 36틱 점사)로 교전을 만든다.

## 결정 기록
- 비트는 각자 타이머·리스너를 소유하고, 비트를 떠나거나 재시작하면 전부 버린다(재시작 시 유령 타이머 없음).
- 체크포인트는 단계 단위 + 회랑 1곳. 의식 중간 체크포인트는 두지 않았다(80 s 사수가 한 덩어리의 도전).
- 웨이브는 벽시계가 아니라 의식 진행 시간에 묶었다 — 제단을 비우면 웨이브도 멈춘다.
- 서쪽 문 폭파 지점은 문 양쪽 책장 사이 통로라 `defend_area`에서 문 자체는 보이지 않는다. 그래서 두드림 대사·흔들림·섬광으로 시선을 끌고, 폭파 연기·잿불·두 번째 섬광을 통로 입구(신랑 쪽)까지 뿜게 했다.
- 수호상 각성은 AI의 전투 진입(경보·피격·호출)을 감지해 연출로 덮는다(ai 내부 필드 `losT`/`reactT`/`lastKnown`, 머티리얼 `aiGlowCh`를 직접 만짐 — ai 쪽 공식 API가 없어서).
- 스폰이 null(풀 소진)이면 1 Hz로 최대 40 s 재시도한다.
