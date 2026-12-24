# 도구 안내

모든 도구는 `node tools/<이름>.mjs`로 실행하고 `--help`(strip, record, single)나 `--list`(capture, strip)를 지원한다. 게임은 엔진 시계로만 전진한다(1틱 = 1/120초, 1프레임 = 2틱 = 16.667 ms). 그래서 결과는 컴퓨터 속도와 무관하고, 같은 명령은 같은 그림을 낸다. `npm`이나 Vite를 따로 부를 필요는 없다. 도구가 알아서 빌드한다(`--dist DIR`을 받는 도구는 이미 만든 빌드를 쓴다).

| 도구 | 용도 |
|---|---|
| `strip.mjs` | **연속 프레임 띠.** 동작 하나를 매 프레임 찍어 시각과 이벤트를 새긴다. 손맛 작업의 기본 도구 |
| `record.mjs` | 결정론 영상(mp4). 브라우저 여러 개로 나눠 그리고, 끊기면 이어서 한다 |
| `single.mjs` | 더블클릭으로 켜지는 단일 HTML 빌드와 `file://` 점검 |
| `acceptance.mjs` | 전투 시연 완료 기준(DUEL.md §10) 전체를 한 명령으로 재고 `docs/duel/measurements-stage1.md`를 쓴다 |
| `pickseed.mjs` | 시연 전투의 씨앗을 다시 고른다(40판 1분 안쪽). 전투 수치·석상·봇을 바꾼 뒤 `--write`로 돌린다 |
| `capture.mjs` | 이름 붙은 샷의 정지 화면. 비평과 회귀 비교의 기준 |
| `diff.mjs` | 두 캡처 폴더의 픽셀 단위 비교 |
| `playtest.mjs` | 시나리오 자동 시험(그리지 않음) |
| `review.mjs` | 비평 라운드 캡처와 눈가림 A/B 쌍 |
| `audio.mjs` | 소리를 WAV, 스펙트로그램, 수치로 |

---

## strip.mjs: 연속 프레임 띠

```
node tools/strip.mjs --list                                        # 동작 목록
node tools/strip.mjs --clips slash1,slash2 --vm --path --out DIR   # 손과 검만, 궤적 분석 (가장 빠르다)
node tools/strip.mjs --clips 'slash*' --fast --every 2 --dense 200 --out DIR   # 도서관에서, 처음 0.2초는 모든 프레임
node tools/strip.mjs --clips foe_smash --stage --cam side --every 2 --out DIR  # 적의 몸짓을 옆에서
node tools/strip.mjs --clips all --owner motion --vm --out DIR     # 담당 모듈의 동작 전부
node tools/strip.mjs --clips shot:duel_moves_sheet --fast --out DIR            # 기존 샷도 띠로
```

브라우저를 한 번만 부트하고 동작마다 `ctx.duel.restart()`로 되돌린다. 동작 하나에 부트 하나가 드는 `capture.mjs`보다 훨씬 싸다.

### 무엇을 그릴까
| 옵션 | 그리는 것 | 프레임당 (640×360) |
|---|---|---|
| `--vm` | 손과 검, 진회색 배경. `--fast`를 포함한다(`--no-fast`로 해제) | 약 0.07초 |
| `--stage` | 도서관을 숨기고 격자 바닥에 적, 이펙트, 손 | 약 0.12초 |
| `--fast` | 전부. 이방성 필터와 MSAA를 끄고 640×360 | 약 0.9초 |
| (없음) | 전부, 실제 화질, 1280×720 | 약 8초 (640×360이면 약 3초) |

`--vm`과 `--stage`는 조명까지 실제 게임과 같다. 배경이 없으므로 노출과 가독성은 `--fast`나 실제 화질로 확인한다. `--fast`에서는 계단 현상, 바닥 선명도를 평가하지 않는다.

- 동작이 `stage`나 `cam`을 기본으로 정했을 때 되돌리려면 `--no-stage`, `--cam eye`. `--vm`은 동작의 기본 카메라를 무시한다.
- `--cam side|side2|front|back|quarter|top[:거리][:foe|player|mid][:fixed]`: 3인칭 확인 카메라. 예: `side:5:foe`, `front:3:foe:fixed`. `fixed`는 시작 위치에 멈춰 있어 발 미끄러짐이 보인다. 1인칭 손과 검은 이 카메라에 나오지 않는다(궤적 표시는 나온다).
- `--size WxH`, `--no-hud`/`--hud`, `--texq 0..1`(텍스처 해상도. `--vm`과 `--stage`의 기본은 0.125라 손의 재질이 흐리다. 재질을 볼 때는 `--texq 1`).

### 어느 프레임을
- `--from ms --to ms`: 누른 순간이 0 ms. 기본은 동작이 정한 구간.
- `--every N`: N프레임마다. `--dense ms`: 누르기 직전부터 이 시간까지는 모든 프레임.
- `--crop x,y,w,h` 또는 `--crop @guard,w,h`(따라가며 자르기: `tip base guard palmL palmR`). 단위는 찍은 화면의 픽셀(640×360이면 그 안에서).
- `--cols K --cell 폭 --rows N`: 배치. 칸이 많으면 `__p1.png`, `__p2.png`로 나뉜다.

### 칸 읽는 법
- 위 왼쪽 `f+03 +58.3ms`: 누른 프레임에서 3프레임 뒤, 그 프레임을 그린 시점이 누른 뒤 58.3 ms. **실제 시간**이다. 슬로 모션과 히트스톱이 있어도 이 축은 늘어나지 않는다(대신 `x0.03`처럼 배율이 표시된다). 첫 프레임이 `+8.3ms`인 것은 누른 틱과 다음 틱을 묶어 그리기 때문이다.
- 위 오른쪽: 행동과 단계(파랑 준비, 빨강 판정, 회색 회수, 초록 유지).
- 아래 왼쪽: 이번 칸까지 새로 일어난 이벤트. 아래 오른쪽: 검끝이 한 프레임에 움직인 거리(px, 화면 높이 720 기준).
- 제목 아래: 전체 이벤트 시각, 단계 시각, 궤적 요약.

### `--path [tip,palmL,...]`
검끝 궤적을 칸마다 겹쳐 그리고(색 = 속도), `<동작>__path.png`에 전체 궤적, 속도 그래프, 카메라 변화 그래프를 낸다. 요약의 뜻:
`first` 누른 뒤 첫 프레임의 이동량(손맛의 첫 반응), `idle` 누르기 직전의 이동량, `peak` 최고 속도와 시각, `path` 총 이동량, `off` 화면 밖에 있던 시간, `<6deg` 조준점 6도 안에 머문 시간(시야 가림).

### 출력
`<동작>[.vm|.stage|.side].png`, `<동작>.json`, `index.json`(목록과 요약), 선택으로 `--frames`(프레임별 PNG), `--mp4`(60 fps 영상과 4배 느린 영상).
JSON의 `frames[]`: `ms`, `scale`(시간 배율), `act`(id, phase, t, combo, charge …), `cam`(yaw, pitch, roll, fov), `pts`(추적점의 화면 좌표, 높이 720 기준), `speed`(px/프레임), `player`, `foe`, `fx`, `gpu`.
오류가 있거나 부트 뒤에 셰이더가 새로 컴파일되면(`late>0`) 종료 코드 1.

### 동작 추가: `src/duel/<모듈>/clips.js`
```js
export default [
  { name: 'slash1', desc: '첫 베기', dist: 2.6, press: 'd_attack', ms: 500 },
  { name: 'dance', desc: '검무 3타', dist: 2.6, ms: 1100,
    script(t, s) { if (t === 61 || t === 82 || t === 103) s.tap('d_attack'); } },
  { name: 'foe_smash', desc: '석상의 내려치기', foe: 'fight', dist: 3, stage: true, cam: 'side:5:mid', ms: 2500 },
];
```
이름은 전체에서 하나뿐이어야 한다. `foe`: `'idle'`(기본, 가만히 선 석상), `'fight'`(두뇌 작동), `false`(없음). `dist`: 앞에 선 거리(m). `script(t)`의 `t`는 동작 안의 틱이고 기본 누름 시각은 61틱이다(그 전 0.5초는 자세가 가라앉는 시간). `setup(ctx)`, `until(ctx, t)`, `track(ctx)`(추적점 추가), `holdMs` 등 전체 형식은 `src/debug/clips.js` 머리 주석에 있다. `harness_*`는 도구 자체 점검용이며 `all`에 들지 않는다.

### 순서에 대해
동작 사이에 결투 상태, 입력, 난수열을 모두 되돌린다. 하나 남는 것이 `ctx.time.t`다. 숨쉬기나 불꽃처럼 절대 시각을 쓰는 움직임은 앞에 무엇을 돌렸느냐에 따라 위상이 다르다. 같은 명령을 반복하면 같은 결과가 나온다. 서로 다른 목록으로 찍은 띠를 픽셀로 비교하려면 `--isolate`(동작마다 새 페이지)를 쓴다.

---

## record.mjs: 결정론 영상

```
node tools/record.mjs --clip duel_fight --fast --fps 30 --size 640x360 --jobs 2 --sheet 0.25 --out DIR/fight.mp4
node tools/record.mjs --clip duel_fight --fps 60 --wav fight.wav --out DIR/fight.mp4     # 1280x720 실제 화질
```

1. 그리지 않고 끝까지 한 번 시뮬레이션해 길이, 이벤트 시각, 프레임별 기준 상태를 얻는다.
2. 브라우저 `--jobs`개가 각자 0틱부터 빨리 감아(프레임당 약 1 ms) 10~60프레임씩 맡아 그린다.
3. 이웃 구간의 경계 프레임을 두 번 그려 픽셀까지 같은지, 그린 실행과 1의 기준 상태가 같은지 확인한다. 다르면 경고하고 종료 코드 1.
4. H.264(yuv420p, BT.709)로 묶는다. `--wav`의 0초는 동작의 0초이며 `--from`을 주면 소리도 그만큼 잘린다.

- 프레임은 `<out>.work/`에 쌓인다. 중단되면 **같은 명령을 다시 주면** 이어서 그린다. 게임 코드가 바뀌었으면 자동으로 처음부터 다시 한다. 코드가 바뀌어도 예전 빌드로 마저 그리려면 `--resume`, 무조건 새로 하려면 `--fresh`.
- `--from 초 --to 초`, `--fps 60|30|20|15`, `--crf 17`, `--quality 93`, `--keep`(프레임 보관), `--chunk N`. `--vm --stage --cam`은 strip과 같다. `--shot 이름`으로 기존 샷도 녹화한다.
- `--sheet 0.25`: 그 간격으로 뽑은 대조표 `__sheet.png`(칸마다 영상 시각). `.timeline.json`에 영상 시각 기준 이벤트가 들어 있다.
- `--jobs`는 혼자 쓸 때 3이 가장 빠르다. 다른 작업과 함께 돌면 1이나 2가 낫다(기본 2).

---

## acceptance.mjs: 완료 기준 표

```
node tools/acceptance.mjs --jobs 3          # 모든 플레이테스트 + 옛 모드 샷 비교 + 단일 HTML
node tools/acceptance.mjs --quick           # 결투 시나리오만 (재지 않은 줄은 '재지 않음')
```

옛 모드 비교 기준은 `--base`(기본 `shots/_oldmode_base`)의 사진들이고 픽셀이 하나라도 다르면 실패다. 모든 줄이 통과해야 종료 코드 0. 표를 손으로 고치지 않는다.

## single.mjs: 단일 HTML

```
node tools/single.mjs                       # dist-single/duel.html (VITE_DUEL=1, 전투 시연)
node tools/single.mjs --no-duel --name wand # 옛 모드
node tools/single.mjs --screenshot          # 타이틀과 시작 직후 화면도 저장
```
JS, CSS, 텍스처 워커를 모두 한 파일에 넣는다(약 2 MB, 외부 파일이나 네트워크 요청 없음). 빌드 뒤 Chromium으로 `file://`을 열어 타이틀, 메뉴 클릭, 시뮬레이션 진행, 워커 동작을 확인하고 콘솔 오류가 하나라도 있으면 실패한다. `--no-check`로 생략. 점검은 소프트웨어 렌더러에서 하므로 실제 그래픽카드의 속도와 화면은 확인하지 못한다.
`dist-single/`은 git에 올리지 않는다.

---

## capture.mjs / diff.mjs / playtest.mjs / review.mjs / audio.mjs

```
node tools/capture.mjs --list
node tools/capture.mjs --shots duel_opening --out DIR            # 실제 화질 1280x720
node tools/capture.mjs --shots duel_opening --fast --out DIR     # 빠른 확인 640x360 (--size WxH로 변경)
node tools/diff.mjs DIR_A DIR_B --out DIFF
node tools/playtest.mjs --owner duel --jobs 2 --out report.json
node tools/playtest.mjs --scenarios duel_clock
node tools/review.mjs --item weapons --round 3 --swap 1
node tools/audio.mjs --sounds duel_parry --out DIR
```
- `capture.mjs`: `DIR/<샷>.png`, `metrics.json`, `log.json`. `lateProgramCompiles`는 0이어야 한다. **비평과 회귀 비교에는 `--fast`를 쓰지 않는다.** `--fast` 결과와 보통 결과를 섞어 비교하지도 않는다.
- `playtest.mjs`: 결투 시나리오는 `duel_`로 시작한다. 벽시계 시간을 재는 시나리오는 마지막에 혼자 돈다.
  - `--owner`나 `--scenarios`로 골라 돌리면, 그리지 않는 결투 시나리오는 **한 페이지에서 이어서** 돈다(부팅 약 33초를 한 번만 치른다). 사이마다 결투·입력·이벤트 구독·플래그·난수를 부팅 직후로 되돌린다. 거기서 실패한 것은 새 페이지에서 다시 돌려 그 결과를 쓰고 `! 공유 페이지에서는 실패`를 남긴다. 그 줄이 보이면 `duel.restart()`나 `stop()`이 무언가를 되돌리지 못한 것일 수 있다.
  - 거르지 않은 전체 실행과 `--fresh`는 항상 시나리오마다 새 페이지다. **라운드 끝의 판정은 이쪽으로 한다.**
  - 다른 시나리오와 페이지를 나눠 쓰면 안 되는 시나리오에는 `fresh: true`를 적는다.
- 두 도구가 동시에 빌드하면 Vite의 잠금 때문에 한쪽이 잠깐 기다린다(자동).

---

## 빠른 프로필(`--fast`)이 하는 일
게임 설정은 건드리지 않고 WebGL 호출만 바꾼다(`tools/lib/browser.mjs`의 `fastProfile`).
1. 이방성 필터 확장을 숨긴다.
2. 멀티샘플 버퍼를 0샘플로 만든다. `MAX_SAMPLES`를 0으로 속이면 파이프라인이 다른 경로를 타서, 손 패스가 자기가 읽는 텍스처에 그리게 되고 화면이 검게 나온다. 그래서 그 방법은 쓰지 않는다.
3. 삼선형 밉맵을 가까운 밉 하나로 바꾼다.

## 측정한 비용
CPU 4개, SwiftShader, 결투 부트(대도서관). 왼쪽은 컴퓨터가 한가할 때, 오른쪽은 다른 작업과 함께 돌 때(부하 7~11).

| 무엇 | 한가할 때 | 붐빌 때 |
|---|---|---|
| 빌드 | 2~3초 | 2~5초 |
| 결투 부트 `--vm`, `--stage` | 8~10초 | 12~18초 |
| 결투 부트 `--fast`, 실제 화질 | 20초 안팎 | 24~33초 |
| strip `--vm` 640×360, 프레임당 | 65~74 ms | 120~210 ms |
| strip `--vm --no-fast --size 1280x720` | 207 ms | |
| strip `--stage` 640×360 | 117 ms | 240~260 ms |
| strip `--fast` 640×360 | 0.8~0.9초 | 0.9~1.07초 |
| strip 실제 화질 640×360 | 2.8초 | 3.1초 |
| strip 실제 화질 1280×720 | 7.7초 | 7.8초 |
| 그리지 않는 시뮬레이션 | 약 1 ms | |
| record `--fast` 640×360, 브라우저 1 / 2 / 3 / 4개 | 0.90 / 0.54 / 0.40 / 0.45초 | 1개 1.24초, 2개 3.0초 |
| single 빌드와 점검 | 약 1.5분 | 약 2분 |

위 값으로 셈하면, 0.6초짜리 동작을 `--vm --path`로 매 프레임(39장) 찍으면 부트 포함 15초쯤, 같은 부트에서 다음 동작은 3초쯤이다. 40초 결투를 `--fast` 30 fps로 녹화하면(1,200장) 한가할 때 `--jobs 3`으로 8분, `--jobs 2`로 11분쯤이다.
