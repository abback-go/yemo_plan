# duel/sound

결투의 모든 소리. `index.js`가 `duel:*` 사건을 같은 틱에 큐로 바꾸고, 소리 자체는 `recipes/`의 절차 합성(이름은 모두 `duel_`)이다.

## 파일
- `index.js` 사건 → 큐, 비행 소리(반복), 뒤늦은 소리의 시간표, 느린 시간의 음높이. 묘기의 접촉음은 표 `BEATS`(가족 × 박자).
- `air.js` 묘기의 휘파람. 클립의 곡선에서 칼끝의 화면 속도(60 Hz 그림 한 장에 몇 px)를 재어 틱마다 크기와 음높이를 정한다. 시간표가 없으므로 motion이 클립을 고치면 따라간다. `sound.air.of('circle')` → `{ level, rate, px, swings }`.
- `desk.js` 페이더를 잡은 손. 결투의 모든 소리가 여기서 시작하므로 한 소리 앞에서 나머지를 한꺼번에 누를 수 있다: `hush(dB, 초, 되돌아옴, all)`, `press(dB)`(지속), `keep: true`(눌리지 않음). `engine.duck`은 음악과 환경음만 누른다.
- `recipes/kit.js` 재료: `swish`(바람), `stone`·`grit`·`pebbles`(돌), `steel`(쇠), `string`(현), `glue`(부드러운 포화). 나머지 파일은 묶음별 소리.
- `sounds.js` 표(`src/audio/sounds/index.js`가 합친다). `mixdown.js`는 도구 전용(게임이 부르지 않는다).
- `playtest.js` `duel_audio_cues`(연출한 사건 108건이 같은 틱에 제 큐, 별창의 정적, 속박의 감김과 조임), `duel_audio_fight`(진짜 결투 24초), `duel_audio_whistle`(묘기의 휘파람이 칼끝 속도를 따르는지 모든 클립에서), `duel_audio_slow`.
- `src/audio`에 더한 것(기존 동작은 그대로): `tape.js`, `director.startTape()/stopTape()`, `engine`의 `ac` 주입·`handle.setPitch`·`def.steady`, `BakeCache.setLanes(n)`, `ctx.audio.baked(name, v)`.

## 정한 것
- 내 칼 소리는 위치 없이 스테레오(휘두르는 방향으로 이동), 석상·날아가는 것·먼 충돌은 홀 안 제자리.
- 적중이 휘두름을 이긴다: 맞는 순간 휘두름을 3분의 1로 낮추고 음악·환경음을 잠깐 누른다(`engine.duck`).
- 별창은 딱 → 정적 → 굉음. 쏜 순간부터 굉음(0.25~0.265초 뒤)까지 별창이 아닌 모든 소리를 30 dB 누르고, 벽의 구멍은 5 %, 석상의 대답(움찔·비틀·무너짐)과 돌이 깨지는 `duel_lance_burst`는 굉음의 틱으로 미룬다(`answer`). 굉음은 낮은 쿵이 아니라 200~900 Hz의 돌 갈라짐과 대성당 잔향이 몸이다. 충전 눈금마다 다른 소리를 1 dB씩, 만충에 12 dB 눌러 쏘기 전에 이미 조용하다. 충전 25 % 미만은 빠른 사격 소리와 14 %의 굉음.
- 속박은 세 박자: 걸림 `duel_tether_latch`(착) → 감김 `duel_tether_wind`(한 반복음을 `duel.tether.t`에 따라 0.72배속에서 1.95배속으로, 크기 0.22→1.2로: 고리가 촘촘해지고 높아진다) → `taut` 틱의 `duel_tether_lock`(꽉) + 낮은 떨림 `duel_tether_taut`.
- 묘기: 가족마다 재료가 다르다. 손목 = 2.5 kHz의 가는 휘파람과 날의 울음(두 번째가 더 크다), 고리 = 600 Hz~1.2 kHz의 둥근 소리(한 바퀴에 한 번, 닫히기 10 ms 전에 끝나고 `close`의 툭만 남음), 바로잡기 = 휘파람 없이 손가락 마디를 넘는 가죽과 가드 고리, 검례 = 1.76 + 2.64 kHz의 긴 울음. 이음 동작은 0.62배.
- 마지막 타격이 될 베기가 시작되면(`last`: 남은 체력 ≤ 피해 × 1.35) 다른 소리를 16 dB, 음악을 20 dB 누르고 숨을 멈춘다. 그 앞의 쳐내기 종소리도 비켜선다.
- 발소리는 옛 게임의 0.5배로 직접 낸다(`EV.PLAYER_FOOTSTEP`은 결투 동안 director가 건너뜀).
- 느린 시간: 음높이 = `time.slow` ^ 0.55, 매 틱 매끄럽게. 멈칫(hit-stop)은 건드리지 않는다. `steady: true`인 소리(충전·눈금·만충·별창·완벽한 쳐내기의 종·무너짐)는 제 속도를 지킨다.
- 돌진: `strike`는 베는 순간에 오고 달려오는 동안에는 사건이 없다. 예고의 `duration`이 (행동 시간으로) 다하면 `duel_foe_rush`가 시작되고 타격에서 끊긴다.
- 무너짐은 셋: 마지막 타격 `duel_foe_break`(금, 신음) → `ENEMY_DEATH`에 `duel_foe_collapse`(산산조각) → `physics:impact`마다 `duel_foe_chunk`.
- 석상의 발소리는 예고·공격 중에 30 % 줄인다(예고가 이겨야 한다). 화면 밖의 예고(`offscreen`)는 35 % 크게.
- 예고는 네 가지 모두 첫 50 ms 안에 저만의 첫소리를 낸다(발 구름 / 쇳돌 긁힘 / 돌판이 두 번 튐 / 등불이 켜지는 빈 음). 그 뒤에 커지며 오른다. 전에는 파편·광선 예고가 약 0.2초 동안 환경음에 묻혔다.
- `WHIFF`는 소리가 없다(휘두름 자체가 그 소리).
- 음악은 기존 층만 쓴다: 처음에는 `setMood('ritual')`, 석상의 체력이 60 % 아래로 가면 `'combat'`. 이기면 음악이 빠지고 검례와 룬 허밍만 남는다. 심장 소리는 기존 `pl_heartbeat`(체력 40 % 미만).

## 굽기
- 결투 부팅에서는 로딩 화면이 첫 묶음(싸움의 첫 1초에 날 수 있는 18개, 최대 3초)을 기다리고, 나머지 `duel_*`의 첫 변주는 타이틀에서 셋씩, 남은 변주는 하나씩 굽는다. 아직 없는 변주는 이미 구운 변주로 대신한다.
- 크로미엄은 HRTF 머리 모형을 첫 `PannerNode`와 함께 다른 스레드에서 읽는다. 그동안 실시간 패너는 소리가 없고 오프라인 렌더는 멈춰 버릴 수 있다 → 엔진은 켜질 때 미리 부르고, `mixdown.js`는 모형이 올 때까지 기다린다.

## 크기
마스터의 압축은 −14 dB 위를 모두 눌러 버린다. 그래서 늘 나는 소리를 그 아래에 두어야 큰 순간이 크게 들린다. `sounds.js`의 `FLOORS`가 정한다: 몸과 칼의 움직임 −14 dB, 보통(적중·돌·쳐내기) −11, 예고·맞음 −6, 혼자 있는 묘기와 겨눔·속박 −3, 비틀거림 −2, 정확한 쳐내기·별창·무너짐 0. 새 소리는 표에 없으면 −11이다.

시연 전투에서 사건 뒤 50 ms RMS의 중앙값(dB), 비평 라운드 1 → 지금(씨앗 @SEED@):
@TABLE@

잴 때는 `node tools/soundtrack.mjs --clip duel_fight --out x.wav`에 ffmpeg `ebur128`.

## 요청에 대한 답
- [core → sound] 이름은 `duel_`, 끌 사건은 `sound.muted`(Set), `engine.setRate`는 이 모듈이 부른다.
- [tools → sound] `node tools/soundtrack.mjs --clip 이름 --out x.wav`의 0초 = 클립 0틱(누름은 61틱 = 0.508초). `record.mjs --wav`에 그대로 넣으면 된다(`--from`이면 record가 소리도 같은 만큼 자른다).

## 도구
- `tools/soundtrack.mjs --clip|--shot … --out x.wav [--sheet]`: 그리지 않는 같은 클립을 돌려 테이프(`src/audio/tape.js`)를 받고, 게임의 `AudioEngine`을 `OfflineAudioContext` 위에서 돌려 섞는다(HRTF·거리·가림·잔향·버스·더킹·음악 포함).
- `tools/soundtrack.mjs --sounds 'duel_hit*' --out 폴더 [--vars all] [--like] [--wav]`: 게임을 띄우지 않고 소리만 구워 스펙트로그램과 수치를 낸다(66개 약 5초). `small`은 300 Hz 아래를 잘라 낸 크기(노트북·전화 스피커에서 남는 것).
- 섞은 결과를 mp4에 넣고 다시 꺼내 비교: 어긋남 0 ms.

## 남은 것
- 두 바퀴 고리(`circle_c`)는 바퀴마다 칼끝이 빨라지는 곳이 없어(속도의 봉우리가 하나) 첫 휘파람의 꼭대기가 속도의 꼭대기와 맞을 수 없다. motion이 바퀴마다 속도를 주면 저절로 맞는다.
- 막힌 타격은 쳐내기 종소리를 낮춰 돌 소리와 겹친다. 돌진은 `launch`에서 소리가 난다.
- 사람의 귀로 듣지 않았다. 스펙트로그램과 수치로만 다듬었다(반복음 이음매는 파형의 튐이 보통 표본 간격 이하, 서로 닮은 정도는 `--like`). 가장 닮은 쌍은 돌진 예고와 파편 예고(0.92)로, 첫소리와 리듬이 다르지만 귀로 확인할 것.
- 별창의 굉음, 줄기의 팽팽한 떨림(`duel.tether.load`)과 배경음의 균형은 사람의 귀로 확인해야 한다.
