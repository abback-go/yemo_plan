# hud — 설계 메모 (소유: hud)

현대 CoD식 HUD와 메뉴를 고딕 마법학원 톤(가는 금빛 헤어라인, 넓은 자간, 양피지색 텍스트, 세리프 제목)으로 옮겼다. WebGL 캔버스 위의 DOM/SVG/Canvas2D로 그리며 셰이더 프로그램·드로우콜을 하나도 늘리지 않는다. 모든 움직임은 `ctx.time` 기반 JS(R6)이고 CSS 애니메이션·트랜지션은 없다. 화면 텍스트는 전부 한국어(R7)이고 이름은 ARCHITECTURE §7 설정집만 쓴다(R8).

## 파일
| 파일 | 내용 |
|---|---|
| `index.js` | 오케스트레이터: 앵커 레이아웃·스케일, 이벤트 구독, 메뉴 상태 머신, 공개 API |
| `theme.js` | 팔레트, 폰트 스택, 한국어 문자열(무기·적·장비·화자·조작법), 수학 헬퍼 |
| `style.js` | 정적 CSS 한 장(애니메이션/트랜지션 없음) |
| `dom.js` | 쓰기 캐시 DOM 헬퍼(`css/txt/attr/fade`) — 값이 바뀔 때만 DOM을 건드림 |
| `icons.js` | 손으로 설계한 SVG 경로: 무기 실루엣 3종, 장비 3종, 헤드샷, 목표 마름모, 생명 불꽃, 마나 결정, 학원 문장(첨탑·초승달·안개바다) |
| `center.js` | 조준선, 히트마커, 피격 방향 호, 재충전 경고, 상호작용 프롬프트, 근접 룬 구체 경고, 체력 피드백(fx + DOM 대체 비네트) |
| `top.js` | 목표 패널+알림(좌상), 나침반(상단 중앙, Canvas2D), 킬피드(우상) |
| `bottom.js` | 회전 미니맵+존 이름+체력 바(좌하), 장비 슬롯+무기 패널(우하) |
| `overlay.js` | 작전 배너, 자막, 화면 투영 목표 웨이포인트 |
| `menus.js` | 타이틀 / 일시정지(+조작법) / 사망 / 임무 결과 (ctx.uiRoot) |
| `shots.js` | 비평 샷 7종 |
| `playtest.js` | 헤드리스 시나리오 5종 |

## 레이아웃과 스케일
- 1280×720 기준으로 9개 앵커(tl, tc, tr, cl, cc, cr, bl, bc, br)에 배치한다. 각 앵커는 크기 0인 div이고 `scale(s)`, `s = max(0.5, min(W/1280, H/720))`. 1280×720에서는 픽셀 정확, 더 큰 창에서는 벡터/텍스트가 다시 래스터화되어 선명하다.
- Canvas(나침반 600×74, 미니맵 212×212)는 백버퍼를 `논리 크기 × s × devicePixelRatio`로 잡아 스케일 후에도 1:1 픽셀.
- 배치(1280×720): 목표 패널 (30, 24) · 나침반 상단 중앙 폭 600 · 킬피드 우상 (28, 24) · 미니맵 좌하 212px(여백 28/26) · 무기 패널 우하(30/24) · 자막 하단 중앙 132px 위 · 배너 중심 −228px.

## 요소별 동작
- **조준선**: 4틱 + 중앙 점. 간격 px = `tan(spread) / tan(vfov/2) × 360`(논리 px, 720 기준). `spread`는 `ctx.weapons.spread`(라디안)가 있으면 그대로, 없으면 대체 모델(무기별 기본 + 이동 속도/6.6 + 공중 0.03 + 연사 블룸, ADS 보간). 간격은 지수 스무딩(28/s). 질주(`sprintBlend`)·맨틀·사망 시 숨김, 순보 중 30%. ADS: 틱은 페이드, 별창은 점까지 완전히 숨김(수정 조준경), 반딧불·우박은 점 유지. 우박은 확산 원 + 바깥 틱. 조준선 아래 적이 있으면(3프레임마다 `physics.raycast`) 붉게.
- **히트마커**: 대각선 4획(검은 테두리). 일반 흰색 0.3 s, 처치 붉은색(#ff3b2c) 0.52 s, 헤드샷 금색(#ffd47a)·1.3배. 팝 스케일 1.42–1.6 → 1(0.085 s, ease-out). KILL이 0.05 s 안에 오면 같은 팝을 처치 색으로 승격.
- **킬피드**: 최신이 맨 위, 최대 5줄, 5.5 s 유지(마지막 0.6 s 페이드), 오른쪽에서 0.2 s 슬라이드 인, 줄 이동 지수 스무딩. `공격자 [무기 실루엣+이름] (헤드샷 아이콘) 피해자`. 플레이어는 "등지기"(금색), 적은 붉은 계열. 무기 ID가 없으면 "주문"/"충격파".
- **피격 방향**: 초승달(렌즈) 호 6개 풀, 반지름 118–140, ±25°, 붉은 그라데이션 + 밝은 안쪽 선 + 바깥 화살촉. 공격자 액터가 살아 있으면 매 프레임 현재 위치를 따라 회전. 0.05 s 페이드인, 0.85–2.1 s 페이드아웃. 22° 이내 같은 방향 피격은 기존 호를 갱신.
- **체력 피드백**: `ctx.render.fx.damage`(피격 시 +0.35+피해/40, 2.2/s 감쇠)와 `fx.lowHealth`(= 1 − smoothstep(0.18, 0.55, hp))를 매 프레임 쓴다. post가 `ctx.render.features.damageVignette = true`를 선언하기 전까지는 DOM 붉은 가장자리 비네트를 대신 그린다(저체력 시 맥동). 체력 바: 10칸, 피해 잔상(0.45 s 유지 후 감쇠), 50%/25% 색 단계, 재생 중 푸른 기.
- **무기 패널**: 「이름」+ 분류, 무기 실루엣, 큰 숫자(≤25% 잿불색, 0 붉은색), `/ 최대`, 마나 표식, 충전 핍(반딧불 가는 막대·별창 창촉·우박 다이아, 40개 초과 시 묶음). 재충전(채널링) 중 핍이 청백색으로 차오르고 진행 막대 표시(레이아웃 자리는 항상 유지). 교체 시 이름 금빛 글로우 + 숫자 슬라이드.
- **재충전 경고**: 25% 이하에서 조준선 아래 "[R] 재충전 필요"(맥동), 0이면 "마나 고갈".
- **장비**: G 충격파 / X 결계 / V 순보. 원형 쿨다운 링(stroke-dashoffset), 남은 초, 충전 수(>1), 준비 완료 플래시(0.55 s 링 확장), 사용 시 팝, 결계 활성 시 청백색.
- **미니맵**: 시점과 함께 회전(위 = 전방), 2.75 px/m(반경 ≈ 38 m). 월드 정렬 8 m 격자, 존 바닥(현재 존 밝게), 벽(검은 언더레이 + 양피지 선), 시야 원뿔, 적(시전 시 2.0 s 표시 후 0.8 s 페이드 / 시야+가시선 확인 시 0.6–1.6 s), 목표 마름모(밖이면 가장자리 고정), 테두리의 "북" 표식.
- **나침반**: ±80°, 5° 틱, 15° 숫자, 북/동/남/서(북은 금색), 북동/남동/남서/북서. 위쪽 방위 숫자 000–359, 적 시전 위치 붉은 삼각형, 목표 마름모 + 거리(m), 범위 밖이면 가장자리 화살표.
- **웨이포인트**: 목표 지점을 카메라로 투영. 화면 밖/뒤면 가장자리(±0.9, ±0.8 NDC)에 고정하고 방향 화살표. 화면 중앙 근처(36–130 px)에서는 30%로 흐려지고 ADS 시 60% 감소.
- **배너/자막/알림/프롬프트**: 배너는 자간 수축 + 장식선 확장 인트로, 4.8 s. 자막 최대 2줄(화자 색: 에블린 바스 금색, 맹약 잿불색, 등지기 청백). 알림은 목표 패널 아래 3개까지 3.6 s. 프롬프트 `"[F] 문 열기"` 형식은 키캡 + 텍스트로 분리.
- **근접 룬 구체 경고**(CoD 수류탄 표시): `ctx.spells.projectiles` 중 적 소유 폭발형(`mage_orb`/`shockwave_orb`/def.radius>0)이 9 m 안에 있으면 조준선 둘레 96 px에 아이콘 + 방향 화살표.

## 메뉴 (ctx.flags.menus가 true일 때만)
- **타이틀**: 학원 문장, 「잿빛 첨탑」(금빛 그라데이션 세리프 84px), 아스크레일 비전학원, 표어, "클릭하여 시작"(맥동), 조작법 15항목. 타이틀 동안 HUD 숨김, `flags.viewmodel`을 잠시 false로 두었다가 닫힐 때 복원. play 모드에서는 `game.setPaused(true)`.
- **일시정지**: 포인터 잠금이 풀리면(Esc) 열림. 계속하기(재잠금) / 조작법(오른쪽 패널) / 처음부터(`location.reload()`). 현재 목표 요약. Esc로 닫기.
- **사망**: `PLAYER_DEATH` 1.4 s 후. "쓰러졌다" + "<적 이름>에게 쓰러졌다" + "클릭하여 마지막 체크포인트에서 다시 시작". 클릭 → `hud:restart {mode:'checkpoint'}` 발행 → `ctx.mission.restartFromCheckpoint()`(있으면) → 아직 죽어 있으면 `player.respawn(world.playerStart)`.
- **결과**: `MISSION_COMPLETE` 또는 `showResults(stats)`. 시간·처치·정확도·헤드샷 카운트업(0.7 s부터 0.15 s 간격, 0.9 s). 메뉴 플래그가 켜져 있으면 "클릭하여 계속"(play: 새로고침). 결과 화면은 menus 플래그와 무관하게 API로 열 수 있다.
- 메뉴 애니메이션은 `ctx.time.frameT`(일시정지 중에도 흐르는 렌더 시계)를 쓴다.

## 공개 API (§3.hud 계약 + 추가)
| 이름 | 의미 |
|---|---|
| `visible` | false면 HUD 숨김(`flags.hud`와 AND) |
| `banner(title, subtitle, seconds)` | 중앙 배너. 상단 소제목은 "별의 색인" |
| `objective(text, targetVector3\|null, progress01\|null)` | 목표 패널·나침반·미니맵·웨이포인트. 텍스트가 같으면 진행률만 갱신(새 목표 강조 없음), `text` 없으면 지움 |
| `prompt(text\|null)` | 상호작용 프롬프트. `"[F] 문 열기"` → 키캡 F + "문 열기" |
| `subtitle(speaker, text, seconds?)` | 자막(생략 시 글자 수로 2.2–7 s) |
| `notify(text)` | 알림(목표 패널 아래) |
| `showResults(stats)` | 결과 화면. `stats {time, kills, accuracy, headshots, failed}` 중 없는 값은 HUD 집계로 채움 |
| **추가** `setStageLabel(text)` | 목표 패널 소제목(보통 `MISSION_STAGE`가 "작전 N — 제목"으로 설정) |
| **추가** `menu(name)` | 메뉴 직접 열기: `'title'\|'pause'\|'controls'\|'death'\|'results'\|null` |
| **추가** `menuState` | 현재 메뉴 이름 또는 null |
| **추가** `stats` | 세션 집계 `{fires, pellets, hits, kills, headshots, t0}` |
| **추가** `state()` | 플레이테스트용 스냅샷(조준선 간격/알파, 히트마커, 피격 호 각도, 킬피드·알림·자막 텍스트, fx 값, 방위 …) |
| **추가** `debug` | 샷 전용 대체 데이터: `{weapon, enemies, minimap, equipment, projectiles}`. 값이 있으면 실제 시스템보다 우선. 샷은 생산 시스템이 스텁일 때만 채운다 |

## 구독 이벤트
`WEAPON_FIRE`(블룸·통계), `WEAPON_RELOAD`(채널링 진행 대체 계산), `WEAPON_EQUIP`, `EQUIP_USE/READY`, `HIT_CONFIRM`, `KILL`, `PLAYER_DAMAGED`, `PLAYER_DEATH/RESPAWN`, `ENEMY_CAST/DEATH`, `ZONE_ENTER`(이전 존이 있을 때만 존 이름 알림), `MISSION_STAGE/OBJECTIVE/COMPLETE/FAIL/SUBTITLE`.

## HUD 전용 이벤트
| 이벤트 | payload | 의미 |
|---|---|---|
| `hud:start` | `{}` | 타이틀에서 클릭하여 시작(게임 재개) |
| `hud:restart` | `{mode:'checkpoint'}` | 사망 화면에서 체크포인트 재시작 요청 |

## 다른 시스템에서 읽는 값(없으면 대체 동작)
- weapons: `current {id, charges, maxCharges, reloading, def}`, `ads`, `spread`(없으면 대체 모델), `current.reloadProgress`(없으면 `WEAPON_RELOAD.duration`으로 계산), `equipment[kind] {charges, cooldown, cooldownMax?, active}`(cooldownMax 없으면 관측된 최대 쿨다운), `defs[id].pellets`(정확도 집계).
- ai: `enemies[] {type, position, alive, getAimPoint()}`, `ENEMY_CAST {enemy}`.
- world: `minimap {walls, zones}`, `zones[{id, name, min, max}]`, `getZone()`, `playerStart`.
- spells: `projectiles[] {kind, position, team, owner, alive}`, `kinds[kind].radius`.
- render: `camera.fov/aspect`, `fx`, `features.damageVignette`(선택).

## 샷 (item: hud)
`hud_combat`, `hud_killfeed_hitmarker`, `hud_damage_dir`, `hud_title_menu`, `hud_banner_objective`, `hud_results`, `hud_menu_states`(3프레임 시퀀스). 카메라는 `hud_combat → courtyard_hero → courtyard_gate → test_overview → playerStart` 순으로 있는 것을 쓰고, 적·목표 위치는 플레이어 기준 상대 좌표라 월드가 바뀌어도 구도가 유지된다. `world.minimap`이 없으면 샷 전용 합성 성곽 외곽선(안뜰→회랑→도서관)을 쓴다.

## 결정 기록
- 피격 방향 호와 웨이포인트는 CoD처럼 공격자/목표의 **현재** 위치를 따라간다.
- 일시정지 중에는 HUD를 숨긴다(배경 장면만 어둡게).
- 킬피드는 상단 오른쪽, 최신이 위(과업 명세). 알림은 배너와 겹치지 않도록 목표 패널 아래로 옮겼다.
- 미니맵은 원형 대신 둥근 사각형(정보 밀도, CoD MW2 계열).
