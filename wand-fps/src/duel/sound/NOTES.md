# duel/sound

결투의 모든 소리. `index.js`가 `duel:*` 사건을 같은 틱에 큐로 바꾸고, 소리 자체는 `recipes/`의 절차 합성(이름은 모두 `duel_`)이다.

## 파일
- `index.js` 사건 → 큐, 비행 소리(반복), 뒤늦은 소리의 시간표, 느린 시간의 음높이.
- `recipes/kit.js` 재료: `swish`(바람), `stone`·`grit`·`pebbles`(돌), `steel`(쇠), `string`(현), `glue`(부드러운 포화). 나머지 파일은 묶음별 소리.
- `sounds.js` 표(`src/audio/sounds/index.js`가 합친다). `mixdown.js`는 도구 전용(게임이 부르지 않는다).
- `playtest.js` `duel_audio_cues`(사건 72건이 같은 틱에 제 큐), `duel_audio_slow`.

## 정한 것
- 내 칼 소리는 위치 없이 스테레오(휘두르는 방향으로 이동), 석상·날아가는 것·먼 충돌은 홀 안 제자리.
- 적중이 휘두름을 이긴다: 맞는 순간 휘두름을 3분의 1로 낮추고 음악·환경음을 잠깐 누른다(`engine.duck`).
- 별창: 딱(잔향 없음) → 0.18~0.25초 빈틈(음악도 눌림) → 굉음. 충전 25 % 미만은 빠른 사격 소리.
- 느린 시간: 음높이 = `time.slow` ^ 0.55, 매 틱 매끄럽게. 멈칫(hit-stop)은 건드리지 않는다. `steady: true`인 소리(충전·눈금·만충·별창·완벽한 쳐내기의 종·무너짐)는 제 속도를 지킨다.
- `WHIFF`는 소리가 없다(휘두름 자체가 그 소리).
- 음악은 기존 전투 층(`setMood('combat')`). 이기면 음악이 빠지고 검례와 룬 허밍만 남는다. 심장 소리는 기존 `pl_heartbeat`(체력 40 % 미만).

## 요청에 대한 답
- [core → sound] 이름은 `duel_`, 끌 사건은 `sound.muted`(Set), `engine.setRate`는 이 모듈이 부른다.
- [tools → sound] `node tools/soundtrack.mjs --clip 이름 --out x.wav`의 0초 = 클립 0틱(누름은 61틱 = 0.508초). `record.mjs --wav`에 그대로 넣으면 된다(`--from`이면 record가 소리도 같은 만큼 자른다).

## 도구
- `tools/soundtrack.mjs --clip|--shot … --out x.wav [--sheet]`: 그리지 않는 같은 클립을 돌려 테이프(`src/audio/tape.js`)를 받고, 게임의 `AudioEngine`을 `OfflineAudioContext` 위에서 돌려 섞는다(HRTF·거리·가림·잔향·버스·더킹·음악 포함).
- `tools/soundtrack.mjs --sounds 'duel_hit*' --out 폴더 [--vars all] [--like] [--wav]`: 게임을 띄우지 않고 소리만 구워 스펙트로그램과 수치를 낸다(64개 약 5초).
