# ai — 적 3종과 전술 AI (ai-v1)

소유: ai. ARCHITECTURE §3.ai를 구현한다. 모델·텍스처·스켈레톤 애니메이션·랙돌 입력은 모두 절차 생성이다. 에셋 파일과 새 패키지는 쓰지 않는다(`three`, `three/addons/*`만).

결정론:
- 시뮬레이션은 `ctx.time`과 `ctx.rng('ai')`만 쓴다.
- 틱 비용(ms)은 `new Event('t').timeStamp`로 잰다. 이 값은 `ai.stats`에만 기록하고 시뮬레이션에는 영향을 주지 않는다.
- 머티리얼·지오메트리·풀 바디는 모두 부팅 때(`create`/`start`) 만든다(R4). 라이트는 추가하지 않는다. 순간광은 `lighting.flash()`를 쓴다(R3).

## 파일

| 파일 | 역할 |
| --- | --- |
| `index.js` | `createAI(ctx)`. 풀, `spawn`, 피해·사망, 청각 이벤트, 분대 역할(측면), 워밍업, API |
| `brain.js` | 지각(시야 원뿔+LOS 10 Hz, 인지 게이지, 청각), 상태(idle/patrol → investigate → combat → dead), 공격 토큰, 타입별 전투 두뇌, 이동(`moveCapsule`) |
| `tactics.js` | 비용 A*(정면 원뿔 회피 = 측면 경로), `nav.findPath(...,{smooth:true})` 추종, 엄폐 선택·예약·유효성(`lineOfSight`), 엿보기 위치 |
| `anim.js` | 절차 스켈레톤 애니메이션. 보행 위상, 발 IK(지면 탐침), 무릎 꿇기·엎드림, 엿보기(기울기/일어서기), 상체 조준 분배, 피격 스프링, 경직, 망령 부유·꼬리·리본 드리프트 |
| `death.js` | 전투술사 랙돌(`humanoidRagdollDef`), 파수병 파쇄(조각별 강체 삼각형 랙돌), 시체 소멸 일정 |
| `tuning.js` | 타입별 수치(체력, 속도, 반응, 정확도, 버스트, 대시, 내려찍기 등)와 분대 설정, 한국어 콜아웃 |
| `assets.js` | 텍스처·템플릿·머티리얼 사양, 타입별 풀 인스턴스(SkinnedMesh, 공유 유니폼) |
| `models/*.js` | `battlemage.js`, `sentinel.js`, `wraith.js` 모델과 리그·히트박스·소켓. `common.js`는 손·발톱·글로우 태그 |
| `kit/geo.js` | loft/lathe/shell/tube/sheet/RoundedBox, 노이즈, 침식, 다중 본 스키닝 빌더 |
| `kit/rig.js` | 리그 템플릿·인스턴스, 2본 IK, 스프링 |
| `kit/shader.js` | 적 셰이더(아래 "렌더링") |
| `kit/textures.js` | 균열·룬·노이즈 마스크, 능직 모직, 가죽(T0/T1 패킹은 materials와 같음) |
| `shots.js` | `ai_sentinel_closeup`, `ai_wraith_closeup`, `ai_battlemage_closeup`, `ai_firefight_seq`, `ai_ragdoll_seq` |
| `playtest.js` | `ai_cover`, `ai_flank`, `ai_damage_rate`, `ai_damage_cover`, `ai_headshot`, `ai_ragdoll`, `ai_budget` |

## API (ctx.ai)

- `spawn(type, position, { yaw, alerted, patrol:[Vector3], zone, tag })` → enemy.
  - type은 `'battlemage' | 'wraith' | 'sentinel'`. 지면에 스냅한다.
  - 풀이 가득 차면 가장 오래된 시체를 회수한다. 살아 있는 적은 회수하지 않는다. 그래도 자리가 없으면 `null`을 반환한다.
- `enemies[]`, `aliveCount(tag?)`, `clear()`, `alarm(position, radius = Infinity)`.
- 추가 항목:
  - `kill(enemy, info)`.
  - `pose(enemy, opts)`: 샷 전용. `ctx.flags.ai = false`에서도 동작한다. opts는 `{yaw, aim, look, crouch, rise, lean, speed, moveYaw, phase, dash, gesture:{kind,u,dur,side}, glow:[4], steps}`.
  - `stats`: `{spawned, killed, tickMs, tickMsMax, tickMsSum, ticks, flanks:[{id,t,deg}]}`.
  - `tactics`, `TYPES`.
- enemy 필드:
  - 식별·상태: `type`, `alive`, `position`, `velocity`, `yaw`, `health`, `maxHealth`, `team:'enemy'`, `tag`, `state`, `mode`, `role`.
  - 메서드: `getAimPoint(out)`, `damage(amount, info)` → `{applied, killed}`, `impulse(vec)`.
  - 지표: `combatT`/`coverT`(경보 시각, 첫 엄폐 도착 시각).
- `ctx.flags.ai = false`: 생각·이동·애니메이션을 멈춘다. 몸은 현재 포즈로 렌더된다. 피격 섬광 감쇠만 계속된다.

## 이벤트

| 이벤트 | 페이로드 |
| --- | --- |
| `ENEMY_SPAWN` | `{enemy}` |
| `ENEMY_ALERT` | `{enemy, position, reason}`. reason은 `'sight'|'sound'|'ally'|'damage'|'alarm'` |
| `ENEMY_CAST` | `{enemy, kind, origin, direction}`. kind는 `mage_bolt`(발사마다), `mage_orb`, `wraith_bolt`, `sentinel_shard`(볼리 첫 발), `sentinel_slam`. 망령 대시는 ENEMY_CAST를 내지 않는다 |
| `ENEMY_DEATH` | `{enemy, position, ragdoll, killer, part, kind}` |
| `EXPLOSION` | 파수병 내려찍기 때 ai가 직접 발행한다: `{position, radius 4.2, kind:'sentinel_slam', team:'enemy', owner}`. 계약상 폭발은 spells 쪽 사건이지만, 근접 범위 공격도 같은 소리·화면 반응을 받게 하려는 의도적 일탈이다 |
| `ai:callout` (신규) | `{enemy, kind, text, position}`. kind는 `alert|cover|flank|orb|lost|death|slam`. 한국어 대사이며 hud/audio가 자막·음성으로 쓸 수 있다 |

- `enemy`에는 언제나 `type`, `position`, `alive`가 있다. 사망 시 `alive = false`로 바꾼 뒤 발행한다.
- `KILL.victimType`은 spells가 `enemy.type`으로 채운다.

## 피해 규칙

- spells가 이미 headMul을 곱했으면(`info.multiplied`) 다시 곱하지 않는다. 타입별 `takeMul`은 그 결과에 대한 **상대값**이다.
  - 파수병: head(핵) 1.6, body 0.7, limb 0.55.
  - 망령: head 1.2, limb 0.6.
- `info.multiplied`가 없는 스크립트 피해에만 `headMul`을 곱한다. 반환값은 `{applied, killed}`.
- 경직:
  - 한 방 피해 ≥ `staggerHit`, 또는 폭발이면 경직한다.
  - 파수병은 1 s 창에서 누적 130 이상이면 경직하고, 이후 4 s 쿨다운.
  - 엄폐 중 전투술사는 피격되면 50% 확률로 숨는다.
- 히트박스(`physics.addHitbox`)는 본에 붙는다. 애니메이션이 같은 틱에 `updateMatrixWorld`를 하므로 spells 레이캐스트와 어긋나지 않는다.
  - 파수병의 등 핵은 `part:'head'`, `core:true`(약점)다.

## 행동

### 지각
- 시야: 시야각 + 거리, 그리고 `physics.lineOfSight`(정적 지오메트리만)를 10 Hz로 검사한다. 인지 게이지가 거리·움직임·웅크림에 따라 차오른다.
- 청각 반경: 걸음 5.5 m, 달리기 13 m, 웅크림 2.2 m, 플레이어 `SPELL_CAST` 30 m(벽 너머 18 m), `EXPLOSION` 42 m. 소리 크기에 따라 조사(investigate) 또는 즉시 전투로 간다.
- 경보 전파:
  - LOS가 있으면 25 m, 없으면 12 m 안의 아군에게 0.3–0.8 s 뒤 전달한다.
  - `ai.alarm(pos, r)`도 같은 경로를 쓴다.
- 반응 시간은 타입별 0.35–0.7 s.
- 정확도: 산포(1σ)가 거리와 대상 속도에 비례해 커진다. 대상 속도의 일부를 리드한다.

### 공격 토큰
- 동시에 사격하는 적은 최대 2명이다. 플레이어 체력이 35 미만이면 1명으로 줄인다(CoD식 자비).
- 토큰이 없으면 숨거나 재배치한다.

### 전투술사
- 모드: 반응 → 엄폐 이동 → 엄폐 루프(숨기 → 엿보기 → 3–4발 버스트 → 유지/재사격 → 숨기).
- 엄폐 선택 점수:
  - 보호(법선·위협 방향 내적과 LOS 차단).
  - 거리 밴드 9–20 m, 이동 거리, 아군 간격.
  - 측면 역할이면 플레이어 정면 기준 각도 가중.
- 엄폐 중 이벤트 대응:
  - 측면을 잡히거나 4.5 m 안으로 접근당하면 재배치한다.
  - 조건이 맞으면 `mage_orb`를 포물선(탄도 해)으로 투척한다. 한 번에 한 명만, 9–14 s 쿨다운.
- 분대 측면:
  - 엄폐 중인 전투술사가 2명 이상이면 가장 정면에 있는 한 명을 flanker로 지정한다.
  - flanker는 정면 원뿔을 피하는 비용 경로로 60° 바깥의 엄폐점까지 돌아간다. 도착하면 `stats.flanks`에 기록한다.
- 엄폐 판정 높이: 낮은 엄폐는 0.62 m(무릎 꿇은 가슴 높이, 장애물 쪽 0.15 m), 높은 엄폐는 1.45 m.

### 망령
- 반응 후 선회를 한다(7.5–13 m, 0.55–1.3 s마다 좌우 무작위 전환, 막히면 반전). `wraith_bolt`(유도)를 쏘고, 2.5 s 이상 정면에 있으면 내비 그래프로 넓게 측면을 돈다.
- 대시: 15 m/s, 0.42 s, 접촉 시 16 피해. 끝나면 후퇴한다.

### 파수병
- 5–14 m를 유지하며 느리게 전진하고, 3발 `sentinel_shard` 볼리를 던진다.
- 3.7 m 이내면 내려찍기를 한다.
  - 0.78 s 와인드업 동안 주황 섬광이 커진다.
  - 반경 4.2 m 범위 피해 42와 충격량, 화면 흔들림, 바닥 고리(vfx.spawn이 있을 때)가 따른다.

### 이동
- `physics.moveCapsule`(계단 0.45 m), 분리력, 막힘 감지 후 재경로, 회전 속도 제한.
- 문: `nav.findPath`, `nav.clear`가 문 상태를 반영한다.

## 사망

- 전투술사:
  - 사망 직전 관절 위치로 `humanoidRagdollDef`를 만든다. 웅크린 자세는 기본 템플릿을 만든 뒤 입자 위치만 덮어쓴다.
  - 맞은 지점에 충격량을 주고, 세그먼트에 본을 부모 우선으로 `attach`한 뒤 애니메이션을 멈춘다.
  - 6.5 s 뒤 1.6 s 동안 잿불로 타며 사라진다.
- 파수병:
  - 갑주 조각과 잔해 청크마다 입자 3개짜리 강체 삼각형으로 파쇄한다(반복 4회). 바깥 방향 속도를 준다.
  - 균열 빛은 2.2 s에 걸쳐 식는다. 5.5 s 뒤 소멸한다.
- 망령: 랙돌 없이 1.35 s 동안 떠오르며 흩어진다(디졸브 + 청백 가장자리).
- 활성 랙돌 한도는 physics의 MAX_ACTIVE 10이다.

## 렌더링 (셰이더 프로그램 예산)

**적 머티리얼은 프로그램 패밀리 하나(`ai-surf`)를 쓴다.** MeshStandardMaterial에 onBeforeCompile 패치를 했고, `customProgramCacheKey = 'ai-surf'`이다.

- 표면:
  - 바인드 포즈 공간 트라이플래너를 쓴다. 뼈가 움직여도 텍스처가 흐르지 않는다.
  - 정점 aMat 값이 거칠기·금속도·발광을 정한다.
  - 마스크 텍스처의 용암 균열과 룬이 빛난다.
  - 디졸브 가장자리와 피격 섬광을 지원한다.
- 유령(망령 로브·두건·리본):
  - 같은 프로그램에서 `aiGhost.x > 0` 유니폼으로 분기한다.
  - 투명, 프레넬 불투명도, 정점색 밝기에 비례한 림, 해진 가장자리 discard, 단(hem) 쪽 페이드, 정점 단계 천 펄럭임(`aiDrift`).
- 글로우(눈·핵·지팡이 보석·약병):
  - 별도 가산 머티리얼을 두지 않는다. aCloth.x = 채널+1로 태그한 표면 정점이다.
  - 채널 게인이 0이면 정점을 접는다.
- 불투명 표면과 투명 유령이 같은 프로그램 키를 갖게 하는 방법:
  - 표면: `transparent:false` + `CustomBlending(One, Zero)`. 렌더 결과는 불투명과 같지만 키에 OPAQUE가 빠진다.
  - 둘 다 `DoubleSide`(열린 단·두건 안쪽에도 필요).
- 망령은 메시 2개다: 그림자를 드리우는 뼈 메시 + 그림자를 끈 유령 메시. 그림자 패스는 멀티 머티리얼의 투명 그룹도 그리기 때문이다.
- 워밍업:
  - `start()`에서 타입별 풀 바디 하나를 y −40에 보이게 둔다(frustumCulled=false).
  - 부팅 프리웜(컴파일 + 웜 RT 렌더)에서 표면·스킨드 그림자 깊이 프로그램이 컴파일된다.
  - `GAME_READY`에 숨긴다.
- 바운딩 스피어: `preRender`에서 엉덩이 본을 기준으로 수동 설정한다. 스킨드 메시 컬링이 정확해진다.
- 측정: 같은 기준선(환경만 84)에서 적 추가분은 +4다.
  - ai-surf 변형 3개(아래 render 요청 참고), 스킨드 깊이 1개.
  - 처음 구현(표면/유령 별도 패밀리)은 +7(=91, 예산 초과)이었다.

## 측정 (SwiftShader, 1280×720)

| 샷 | calls | tris | programs | late |
| --- | --- | --- | --- | --- |
| ai_sentinel_closeup | 183 | 1.70M | 88 | 0 |
| ai_wraith_closeup | 179 | 1.66M | 88 | 0 |
| ai_battlemage_closeup | 147 | 1.48M | 88 | 0 |
| ai_firefight_seq | 224 | 1.83M | 88 | 0 |
| ai_ragdoll_seq | 198 | 1.76M | 88 | 0 |

- 플레이테스트 `ai_budget`(적 6, 전투 6 s): AI 틱 평균 0.25–0.4 ms, 최대 6–18 ms(경로 탐색이 한 틱에 몰릴 때). 참고값이며 SwiftShader 머신의 벽시계 기준이다.

## 플레이테스트

| 시나리오 | 확인 내용 | 최근 결과 |
| --- | --- | --- |
| `ai_cover` | 경보 후 첫 전투술사가 6 s 안에 보호 엄폐 도착 | 2.46 / 1.99 s |
| `ai_flank` | 측면 역할 배정 후 엄폐 위치가 플레이어 정면 기준 > 60° | 88.9° (13.8 s) |
| `ai_damage_rate` | 무적 해제. 엄폐 없이 쏘는 전투술사 2 + 망령 1의 집중 사격에서 100 hp가 1.2–3 s에 소모 | 1.43 s |
| `ai_damage_cover` | 무적 해제. 엄폐를 쓰는 같은 분대에서 첫 피격부터 사망까지 2–12 s | 5.37 s |
| `ai_headshot` | 별창 머리 1발 사망(KILL.headshot, victimType), 몸통은 생존, 파수병 등 핵 = head | 통과 |
| `ai_ragdoll` | 랙돌·파쇄가 3.5 s 안에 수면, 바닥 위, 8 m 이내 | 둘 다 asleep |
| `ai_budget` | 적 6 전투 6 s, NaN·추락 없음, 틱 비용(참고) | 위 참고 |

`ai_damage_rate`는 스크립트로 전투술사를 'open' 모드에 묶어 둔다(순수 집중 사격 측정). 실제 교전은 엄폐 주기 때문에 더 길고, 그 값은 `ai_damage_cover`가 잰다.

## 개발 중 고친 결함 (기록)

- 이동 중 스냅 사격이 매 틱 토큰을 다시 잡았다. 그 결과 전투술사 둘이 토큰 2개를 수 초씩 독점했고 망령이 한 번도 쏘지 못했다.
  - 고침: 이동당 스냅 버스트는 1회로 제한한다.
  - 고침: 모드 전환 시 미완료 버스트를 정리하고 토큰을 반납한다. 숨기 단계에서는 무조건 반납한다.
- 망령 대시 사거리(9.5 m)가 대시 이동 거리(15 m/s × 0.42 s + 1.5 m)보다 길어서 항상 빗나갔다. 사거리를 7.2 m로 줄였다.
- 시체의 피격 섬광이 감쇠되지 않았다. 감쇠가 살아 있는 적에게만 돌았기 때문이다. 그래서 시체가 주황으로 평평하게 빛났다.

## 다른 소유자에게 요청

- **render(post)**:
  - `renderer.shadowMap.type = PCFSoftShadowMap`은 r187에서 제거됐다. 첫 그림자 렌더 때 PCF로 바뀐다.
    - 그래서 부팅 `compileAsync`가 쓰지 않을 변형(shadowMapType 2)을 모든 머티리얼마다 한 번 더 컴파일한다.
    - `PCFShadowMap`으로 바꾸면 패밀리당 프로그램이 3 → 2가 된다(환경 84 → 약 56).
  - 웜 RT 렌더는 톤매핑 없음/선형 변형을 만든다. 포스트 파이프라인이 RT로 그리지 않는다면 이것도 낭비다.
  - play 모드에서는 화면용 변형(PCF, ACES, sRGB)이 프리웜에서 컴파일되지 않는다. 그래서 첫 프레임에 컴파일된다.
    - capture/playtest는 러너가 두 번째 프리웜을 하므로 드러나지 않는다.
- **audio**:
  - ENEMY_CAST의 sentinel kind를 구분해 주길 바란다. 지금은 모든 파수병 시전에 `en_sentinel_slam`을 재생한다.
    - `sentinel_shard`: 투척음.
    - `sentinel_slam`: 내려찍기.
  - `ai:callout`을 음성/자막에 쓸 수 있다.
- **hud**: `ai:callout`을 자막 혹은 적 머리 위 짧은 텍스트로 표시할 수 있다(선택).
- **world**: 0.7 m 화단도 '낮은 엄폐'로 분류된다. 무릎 꿇은 사람의 머리가 드러난다. 0.9 m 이상만 low로 두거나, 실제 높이 `hh`를 coverPoint에 넣어 주면 판정을 정밀하게 할 수 있다.
- **mission**:
  - 웨이브는 `spawn(type, pos, {alerted, tag})`와 `aliveCount(tag)`로 관리한다.
  - 경보 연출은 `alarm(pos, r)`를 쓴다.
  - 순찰은 `patrol:[Vector3]`로 지정한다.

## 알려진 한계

- 아트 수준:
  - 파수병 갑주가 원통·판재 위주라 실루엣이 단단하다.
  - 전투술사 코트 실루엣이 단순하다.
  - AAA 기준에는 못 미친다. 2차 아트 패스가 필요하다.
- 낮은 엄폐(0.7 m 화단) 뒤에서는 머리가 보인다. 의도된 헤드샷 기회로 남겨 두었다.
- 순찰·조사(investigate) 흐름은 코드로는 있지만 플레이테스트로 검증하지 않았다. 샷과 플레이테스트는 모두 경보 상태로 시작한다.
- 검증은 SwiftShader에서만 했다. 실제 GPU, play 모드 부팅, 미션 연동은 확인하지 않았다.
