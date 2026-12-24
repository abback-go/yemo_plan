# duel/sound

결투의 모든 소리. `index.js`가 `duel:*` 사건을 같은 틱에 큐로 바꾸고, 소리 자체는 `recipes/`의 절차 합성(이름은 모두 `duel_`)이다.

## 파일
- `index.js` 사건 → 큐, 비행 소리(반복), 뒤늦은 소리의 시간표, 느린 시간의 음높이.
- `recipes/kit.js` 재료: `swish`(바람), `stone`·`grit`·`pebbles`(돌), `steel`(쇠), `string`(현), `glue`(부드러운 포화). 나머지 파일은 묶음별 소리.
- `sounds.js` 표(`src/audio/sounds/index.js`가 합친다). `mixdown.js`는 도구 전용(게임이 부르지 않는다).
- `playtest.js` `duel_audio_cues`(연출한 사건 82건이 같은 틱에 제 큐), `duel_audio_fight`(진짜 결투 24초: 공격 네 가지·무너짐·죽음의 사건 전부), `duel_audio_slow`.
- `src/audio`에 더한 것(기존 동작은 그대로): `tape.js`, `director.startTape()/stopTape()`, `engine`의 `ac` 주입·`handle.setPitch`·`def.steady`, `BakeCache.setLanes(n)`, `ctx.audio.baked(name, v)`.

## 정한 것
- 내 칼 소리는 위치 없이 스테레오(휘두르는 방향으로 이동), 석상·날아가는 것·먼 충돌은 홀 안 제자리.
- 적중이 휘두름을 이긴다: 맞는 순간 휘두름을 3분의 1로 낮추고 음악·환경음을 잠깐 누른다(`engine.duck`).
- 별창: 딱(잔향 없음) → 0.18~0.25초 빈틈(음악도 눌림) → 굉음. 충전 25 % 미만은 빠른 사격 소리.
- 느린 시간: 음높이 = `time.slow` ^ 0.55, 매 틱 매끄럽게. 멈칫(hit-stop)은 건드리지 않는다. `steady: true`인 소리(충전·눈금·만충·별창·완벽한 쳐내기의 종·무너짐)는 제 속도를 지킨다.
- 돌진: `strike`는 베는 순간에 오고 달려오는 동안에는 사건이 없다. 예고의 `duration`이 (행동 시간으로) 다하면 `duel_foe_rush`가 시작되고 타격에서 끊긴다.
- 무너짐은 셋: 마지막 타격 `duel_foe_break`(금, 신음) → `ENEMY_DEATH`에 `duel_foe_collapse`(산산조각) → `physics:impact`마다 `duel_foe_chunk`.
- 석상의 발소리는 예고·공격 중에 30 % 줄인다(예고가 이겨야 한다). 화면 밖의 예고(`offscreen`)는 35 % 크게.
- 예고는 네 가지 모두 첫 50 ms 안에 저만의 첫소리를 낸다(발 구름 / 쇳돌 긁힘 / 돌판이 두 번 튐 / 등불이 켜지는 빈 음). 그 뒤에 커지며 오른다. 전에는 파편·광선 예고가 약 0.2초 동안 환경음에 묻혔다.
- `WHIFF`는 소리가 없다(휘두름 자체가 그 소리).
- 음악은 기존 전투 층(`setMood('combat')`). 이기면 음악이 빠지고 검례와 룬 허밍만 남는다. 심장 소리는 기존 `pl_heartbeat`(체력 40 % 미만).

## 굽기
- 결투 부팅에서는 로딩 화면이 첫 묶음(싸움의 첫 1초에 날 수 있는 18개, 최대 3초)을 기다리고, 나머지 `duel_*`의 첫 변주는 타이틀에서 셋씩, 남은 변주는 하나씩 굽는다. 아직 없는 변주는 이미 구운 변주로 대신한다.
- 크로미엄은 HRTF 머리 모형을 첫 `PannerNode`와 함께 다른 스레드에서 읽는다. 그동안 실시간 패너는 소리가 없고 오프라인 렌더는 멈춰 버릴 수 있다 → 엔진은 켜질 때 미리 부르고, `mixdown.js`는 모형이 올 때까지 기다린다.

## 크기 (가장 큰 100 ms, LUFS 식, `vol` 포함)
베기 −20.5 · 찌르기 −16 · 검광 −16 · 적중 −12 / −9 / −6 · 원거리 적중 −12 · 벽 −16 · 쳐내기 −12, 정확 −9 · 별창 −10.5, 굉음 −9 · 예고 −14…−17 · 돌칼 −13 · 내려침 −9 · 맞음 −12 · 룬 허밍 −44. 기존 소리와 비교: 반딧불 발사 −11, 별창(완드) −9, 석상 내려침 −4. 결투 6초의 평균: 결투음 −15, 음악 −21, 환경음 −31.

## 요청에 대한 답
- [core → sound] 이름은 `duel_`, 끌 사건은 `sound.muted`(Set), `engine.setRate`는 이 모듈이 부른다.
- [tools → sound] `node tools/soundtrack.mjs --clip 이름 --out x.wav`의 0초 = 클립 0틱(누름은 61틱 = 0.508초). `record.mjs --wav`에 그대로 넣으면 된다(`--from`이면 record가 소리도 같은 만큼 자른다).

## 도구
- `tools/soundtrack.mjs --clip|--shot … --out x.wav [--sheet]`: 그리지 않는 같은 클립을 돌려 테이프(`src/audio/tape.js`)를 받고, 게임의 `AudioEngine`을 `OfflineAudioContext` 위에서 돌려 섞는다(HRTF·거리·가림·잔향·버스·더킹·음악 포함).
- `tools/soundtrack.mjs --sounds 'duel_hit*' --out 폴더 [--vars all] [--like] [--wav]`: 게임을 띄우지 않고 소리만 구워 스펙트로그램과 수치를 낸다(66개 약 5초). `small`은 300 Hz 아래를 잘라 낸 크기(노트북·전화 스피커에서 남는 것).
- 섞은 결과를 mp4에 넣고 다시 꺼내 비교: 어긋남 0 ms.

## 남은 것
- 묘기의 소리는 `DEV.FLOURISH_BEAT`의 박자를 따른다(시간표를 따로 두지 않는다). 막힌 타격은 쳐내기 종소리를 낮춰 돌 소리와 겹친다. 돌진은 `launch`에서 소리가 난다.
- 사람의 귀로 듣지 않았다. 스펙트로그램과 수치로만 다듬었다(반복음 이음매는 파형의 튐이 보통 표본 간격 이하, 서로 닮은 정도는 `--like`). 가장 닮은 쌍은 돌진 예고와 파편 예고(0.92)로, 첫소리와 리듬이 다르지만 귀로 확인할 것.
- 별창의 굉음, 줄기의 팽팽한 떨림(`duel.tether.load`)과 배경음의 균형은 사람의 귀로 확인해야 한다.
