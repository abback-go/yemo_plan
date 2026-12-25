# audio — 절차적 사운드 디자인 + 믹스 (owner: audio, audio-v1)

에셋 파일 0개. 모든 소리는 WebAudio 그래프(FM/AM 오실레이터, 시드 노이즈, 필터, 엔벨로프,
웨이브셰이핑, 그레인 레이어, 모달 합성, 절차적 컨볼루션 IR)로 `OfflineAudioContext`에서 구워진다.
런타임 의존성은 `three`뿐이며, 오디오 코드는 three를 import하지 않는다(벡터는 duck-typing).

## 파일 구성

| 파일 | 역할 |
|---|---|
| `index.js` | `createAudio(ctx)` — 시스템 진입점, 공개 API, 제스처 언락, 프리베이크 순서 |
| `dsp.js` | 합성 툴킷 `Synth`(osc/fm/am/noise/burst/thump/modal/grains/crackle/creak/voice/reverb/echo…), 노이즈 테이블, 절차적 IR(`IR_TYPES`), `finish()`(루프 이음새·DC 제거·정규화), `transientGuard` |
| `bake.js` | `bakeChannels`(OfflineAudioContext 렌더 → finish), `bakePreview`(음악 진행 미리듣기), `BakeCache`(우선순위 단일 큐) |
| `engine.js` | 실시간 그래프 `AudioEngine`(play 모드 전용): 보이스·버스·HRTF·오클루전·덕킹·존 잔향·리미터 |
| `music.js` | `Music` — 90 BPM, 4마디 프레이즈(10.67초), Dm–B♭–Gm–A, bed/combat 레이어 스케줄링, 분위기(mood) 크로스페이드 |
| `director.js` | `Director` — §4 이벤트 → 사운드 큐 매핑(모든 모드에서 동작, 시뮬 시계·시드 rng만 사용). play 외 모드에서는 `stats`에 집계만 |
| `sounds/*.js` | 레시피 정의(weapons, impacts, movement, ui, enemies, ambience, score) + 악기 헬퍼 `inst.js`(합창·현·타악·종·가짜 주문 음소) |
| `playtest.js` | audio 소유 시나리오 3종 |

레시피 정의 형식: `{ cat, bus, dur, ch, vars, norm, vol(dB), ref, rolloff, send, prio, poly, loop?, preview?, fadeOut?, hrtf?, transient?, rate?, desc, recipe(S, variation) }`.
변형(variation)은 `rngFor('audio:<name>:<v>')` 시드로 결정되어 같은 (이름, 변형)은 항상 같은 파형을 만든다.

## 사운드 목록 (83종, `listSounds()` 순서)

- **weapon**: `wpn_firefly_fire`(연사 완드: 크랙+FM 지직+톱니 바이트+불티), `wpn_starlance_fire`(장거리: N파 크랙+금속 막대 공명+서브+먼 반향 `vista` IR+굴러가는 잔향), `wpn_hailstone_fire`(산탄: 크랙+얼음 파편 그레인 L/R+서리 쉭), `wpn_dry`, `wpn_low_charge`, `wpn_reload_start/loop/end/cancel`, `wpn_ads_in/out`, `wpn_equip`, `proj_flyby`
- **equipment**: `eq_throw`, `eq_ward_up/loop/hit/down`, `eq_blink`
- **explosion**: `exp_shockwave`(충격파 웜프+서브+FM+잔해), `exp_orb_small`
- **impact**: `imp_stone/wood/metal/glass/ethereal/flesh/soft/water/bodyfall`
- **foley**: `fs_{stone,wood,grass}_{walk,sprint,crouch}`, `mv_jump`, `mv_land_soft/hard`, `mv_slide`, `mv_mantle`
- **player**: `pl_hurt`, `pl_heartbeat`, `pl_tinnitus`, `pl_death`
- **ui**: `ui_hitmarker`, `ui_headshot`(딩), `ui_kill`(처치 확인), `ui_seal`(자막·교신), `ui_objective`, `ui_ready`
- **enemy**: 석상 파수병 `en_sentinel_step/roar/slam/death`, 망령 `en_wraith_whisper(루프)/wail/phase/cast/death`, 전투마법사 `en_mage_incant/cast/alert/pain/death`
  - 전투마법사 주문은 `inst.js gibberish()`가 만든 **창작 음소열**(포먼트 합성). 실존 단어 없음.
- **ambience**: 베드 `amb_wind`(안뜰), `amb_crickets`(회랑 정원), `amb_library`, `amb_draft`(통로), `amb_torch`(위치 루프), `amb_fountain`(위치 루프) / 이미터 `amb_owl`, `amb_bells`, `amb_creak`, `amb_drip`
- **music**: `mus_bed`(어두운 합창 패드+저현 베드, 코드별 4변형), `mus_combat`(타악+스피카토+브라스, 코드별 4변형), `mus_stinger`, `mus_complete`, `mus_fail`

`renderOffline(name)`은 변형 0(음악 bed/combat은 4코드 진행 미리듣기)을 48 kHz 스테레오로 돌려준다.
`renderOffline(name, { variation })`로 특정 변형만 렌더할 수도 있다.

## 믹스

- 버스: `sfx −1 dB`, `music −9 dB`, `ambience −4 dB`, `ui −3 dB` → master → 일시정지 LP → 글루 컴프(−14 dB, 2.5:1) → 리미터(−2.5 dB, 20:1, 1 ms) → trim.
- 덕킹(music·ambience 버스): 발사 시 firefly −2.5 dB / 그 외 −4.5 dB, 폭발 −6 dB(대형 −9 dB, 1.1초 복귀), 자막 재생 중 −4 dB.
- 저체력(<40%): 심장 박동(72→130 bpm) + sfx/ambience 버스 LP. 폭발 근접 시 이명 + 진탕 LP(`concuss`).
- 공간화: 레시피별 `HRTF` PannerNode(`inverse` 거리 모델, `ref`/`rolloff`는 레시피 값), 먼 종은 equalpower. 플레이어 자신의 소리는 StereoPanner.
- 오클루전: `ctx.physics.lineOfSight(listener, source)`가 false면 900 Hz LP + −5 dB. 프레임당 최대 6회, 보이스당 0.12초 간격 라운드로빈.
- 존 잔향: `ctx.world.zones[].reverb`(open/arcade/hall/passage)에 맞춰 컨볼버 A/B 크로스페이드(1.5초). IR은 절차 생성.
- 보이스 제한: 이름별 `poly`, 전체 56. 초과 시 우선순위·음량이 가장 낮은 보이스를 스틸.
- 레벨 목표(오프라인 렌더 기준): 원샷 피크 −1..−3 dBFS, 앰비언스 베드 RMS −34..−39 dBFS, 음악 RMS 약 −18 dBFS. 총성·피격은 `transientGuard`로 첫 12 ms가 최고점(어택 < 15 ms).

## 분위기(mood)

`setMood(name)`: `explore`(bed만), `combat`(bed+combat), `ritual`, `alarm`, `victory`, `death`, `silent`.
별칭: `night`/`infiltrate`/`stealth`→explore, `defend`→ritual, `escape`→alarm, `fail`→death, `complete`→victory.
`MISSION_STAGE`는 스팅어+분위기 전환, `MISSION_COMPLETE`→victory(이후 고정), `MISSION_FAIL`→death.
전투 강도는 최근 교전(발사·피격·적 경보)에서 자동 산출해 combat 레이어에 반영.

## 구독하는 이벤트

§4: `PLAYER_FOOTSTEP/JUMP/LAND/SLIDE/MANTLE/DAMAGED/DEATH/RESPAWN`, `WEAPON_FIRE/DRY/RELOAD/EQUIP/ADS`,
`EQUIP_USE/READY`, `SPELL_CAST/IMPACT`, `EXPLOSION`, `DAMAGE`, `HIT_CONFIRM`, `KILL`,
`ENEMY_SPAWN/ALERT/CAST/DEATH`, `MISSION_STAGE/COMPLETE/FAIL`, `OBJECTIVE`, `SUBTITLE`, `ZONE_ENTER`,
`SOUND`(`{name, position?, volume?}` → 그대로 재생, 모르는 이름은 기록만), `GAME_READY/PAUSE/RESUME`.
비공개 이벤트(다른 시스템 NOTES에 문서화된 것): `'physics:impact'`(래그돌·잔해 충돌음), `'hud:start'`(메뉴 시작 = 사용자 제스처).

## 모드 안전성 (결정 사항)

- 실시간 `AudioContext`는 **play 모드 + `ctx.flags.audio === true` + 사용자 제스처 이후**에만 생성/resume. 제스처: `pointerdown/mousedown/keydown/touchend`(capture) 또는 `'hud:start'`.
- capture/playtest/audio 모드: 컨텍스트 0개. 디렉터는 그대로 돌며 큐를 `stats`에 집계(플레이테스트가 이를 검사). 모든 핸들러는 `guard()`로 감싸 예외를 기록만 한다.
- `ctx.flags.audio`가 꺼지면 `preRender`에서 suspend, 다시 켜지고 제스처가 오면 resume.
- 시뮬레이션 쪽 무작위는 `ctx.rng('audio')`/`ctx.rng('audio:amb')`, 합성 쪽은 `rngFor('audio:<name>:<v>')`만 사용. `Math.random`/`Date.now` 미사용(R1/R2).
- 라이트 수 변경 없음(R3) — 오디오는 씬에 아무것도 추가하지 않는다.

## 추가 API (§3.audio 계약 외)

- `stop(handle)`, `describe(name)` → `{name, cat, bus, dur, vars, loop, desc}`, `unlock()`(제스처 핸들러에서 직접 호출 가능), `setVolume(bus, v)`(`'master'|'sfx'|'music'|'ambience'|'ui'`, 선형 배율, 엔진 생성 전 호출은 무시)
- 게터: `mood`, `zone`, `reverb`, `ready`(엔진 running), `context`(AudioContext | null)
- `stats` `{requested, played, byName, recent, unknown, errors}`, `debug()`(상태 스냅샷), `director`, `sounds`
- `play()` 옵션 확장: `{position, follow, volume, pitch, loop, bus, send, pan, at, variation, fadeIn, maxLate}` → 핸들 `{stop(fade), setVolume, setPosition, alive}`. 아직 구워지지 않은 소리는 null을 반환하고 백그라운드로 굽는다(지연 0.12초 초과 원샷은 버림).

## 메모리·베이크

- 런타임은 소리를 처음 필요할 때 `OfflineAudioContext`로 구워 `AudioBuffer`로 캐시(83종, 변형 약 300개).
- GAME_READY 직후 2단계 프리베이크: ① 무기·UI·발소리·피격·기본 앰비언스·음악 bed의 변형 0, ② 나머지 변형. 원하는 변형이 아직 없으면 구워진 다른 변형으로 대체 재생.
- 음악·어두운 앰비언스는 레시피 `rate`(24/32 kHz)로 구워 메모리를 절반 가까이 줄인다(대역이 이미 LP 7.5 kHz 이하). 오프라인 렌더(`renderOffline`)는 항상 48 kHz.
- 전부 구웠을 때 float32 상한 추정 약 117 MB(루프 트림 전 기준).

## 알려진 이슈

- 헤드리스 SwiftShader 환경에서는 메인 스레드가 렌더링에 묶여 베이크가 느리다(시작 16초 동안 약 11개). 실제 GPU 브라우저에서는 더 빠를 것으로 예상되나 실측하지 않았다. 구워지지 않은 소리는 조용히 건너뛴다.
- 전부 구우면 메모리가 약 100 MB대. 필요 시 변형 수(`vars`) 축소 또는 사용 빈도 낮은 소리의 지연 해제(LRU)를 추가할 것.
- `tools/audio.mjs` 스펙트로그램은 색상 맵이 매우 밝아(−48 dBFS 이상이 흰색) 음악·앰비언스가 흰 벽처럼 보인다. 판단은 메트릭과 별도 고해상도 분석으로 보완했다.
- 다른 시스템 스텁(world/weapons/ai/spells/mission)이 아직 이벤트를 다 내보내지 않아, 실제 게임플레이 연동은 플레이테스트의 가짜 이벤트로만 검증했다.

## 다른 소유자에게 바라는 것

- world: 시작 존에서도 `ZONE_ENTER`를 1회 내보내기(없으면 `getZone` 폴링으로 대체 중), `zones[].reverb` 채우기, 횃불·화로는 `lightAnchors.type`, 분수는 `propAnchors.type='fountain'`.
- weapons: `equipment.ward.active`를 실제 상태로 유지(없으면 5초 수명으로 추정).
- spells/vfx: `SPELL_CAST.projectile`에 살아있는 `position`/`alive` 유지(근접 통과음), 결계에 막힌 충돌은 `SPELL_IMPACT.surface = 'ward'`.
- ai: `ENEMY_*` 페이로드의 `enemy.type`(`sentinel|wraith|battlemage`)과 `enemy.position` 유지.
- hud: 설정 메뉴에서 `ctx.audio.setVolume(bus, v)` 호출(선택).
- mission: 단계 분위기는 `ctx.audio.setMood()`로 직접 지정 가능.
