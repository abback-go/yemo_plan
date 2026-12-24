# ARCHITECTURE — 잿빛 첨탑 (wand-fps)

고딕 마법학교를 배경으로 한 1인칭 슈터. Three.js(0.187.0) + WebGL2 + Vite. **런타임 의존성은 `three` 하나**이고, 모든 텍스처·메시·애니메이션·사운드는 코드로 절차 생성한다. 외부 에셋 파일은 0개.

이 문서는 서브에이전트가 병렬로 작업하기 위한 **계약서**다. 여기 적힌 인터페이스·이벤트·소유권을 어기면 다른 서브시스템이 깨진다. 계약 변경이 필요하면 직접 고치지 말고 작업 결과의 `requests`로 요청한다(§8).

---

## 0. 불변 규칙 (모든 소유자 공통)

| # | 규칙 | 이유 |
|---|---|---|
| R1 | 시뮬레이션 시간은 `ctx.time`만 쓴다. `performance.now`, `Date.now`, `requestAnimationFrame` 타임스탬프 금지 | 결정론적 캡처 |
| R2 | 난수는 `ctx.rng('<system>[:sub]')`(런타임) 또는 `rngFor(key)`(`src/engine/rng.js`, 절차 생성)만 쓴다. `Math.random` 금지 | 결정론, 다른 시스템의 난수열 보호 |
| R3 | 부팅 이후 **씬의 라이트 개수를 바꾸지 않는다**. 순간광은 `ctx.lighting.flash()` 풀을 쓴다 | 라이트 수 변화 = 셰이더 재컴파일(히칭) |
| R4 | 머티리얼·셰이더는 부팅(`create`/`start`) 때 만든다. 런타임에 새 프로그램을 만드는 머티리얼 생성 금지. 풀링·재사용 | `lateProgramCompiles`는 항상 0이어야 함 |
| R5 | `ctx.flags`를 존중한다: `hud`, `viewmodel`, `ai`, `mission`, `audio`, `godMode`, `menus` | 샷·플레이테스트가 상태를 고정 |
| R6 | CSS 애니메이션·트랜지션 금지. HUD 애니메이션은 `ctx.time` 기반 JS로 | DOM도 캡처에 포함됨 |
| R7 | 화면 텍스트는 **모두 한국어**. 폰트 스택: `"Noto Sans CJK KR", "Noto Sans KR", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif` (제목용 세리프: `"Noto Serif CJK KR", "Noto Serif KR", "Batang", serif`) | 사용자 결정 |
| R8 | **원작 IP만**. 해리 포터/위저딩 월드의 이름·용어·주문어·기숙사·문장·장소·캐릭터 금지. 다른 상업 게임의 이름·캐릭터·로고 금지 | 사용자 결정 |
| R9 | 단위: 미터, Y-up. yaw 0 = −Z 방향(북). 진행 방향은 남(+Z) → 북(−Z) | 레이아웃 공유 |
| R10 | 자기 디렉터리만 수정한다(§2). 공유 파일(§2 하단)은 core 소유 | 병렬 작업 충돌 방지 |
| R11 | 새 npm 패키지 추가 금지 | 런타임 의존성 = three |
| R12 | `three/addons/*`(examples/jsm) 사용은 허용 — three 패키지의 일부 | |

---

## 1. 실행 모델

```
main.js ─ Game.boot()
   ├─ SYSTEMS 순서대로 create(ctx) → ctx[name] = api      (src/engine/systems.js)
   ├─ 각 api.start()                                       (교차 연결은 여기서)
   └─ ctx.render.prewarm()                                 (모든 셰이더 사전 컴파일)

Game.tick()   : 120Hz 고정 틱. input.beginTick → 각 시스템 update(SIM_DT)
Game.frame()  : 렌더 프레임. 각 시스템 preRender(frameDt) → render.render() → postRender
```

- **생성·업데이트 순서**: `render, materials, sky, lighting, physics, world, props, player, weapons, spells, ai, mission, vfx, hud, audio`
- 실시간 플레이: rAF 누산기로 `tick()`을 0~12회, 이후 `frame(dt)` 1회.
- 캡처/플레이테스트: 하네스가 `tick()`을 프레임당 정확히 2회(`TICKS_PER_FRAME`) 호출, 프레임 간격은 1/60초 고정. 벽시계와 무관.
- 마우스 시점은 `preRender`에서 `input.consumeLook()`으로 적용(고주사율 모니터에서도 부드럽게). 이동·전투 판정은 `update`(틱)에서.

### ctx (모든 create가 받는 객체)

| 키 | 내용 |
|---|---|
| `ctx.game` | `Game` 인스턴스 (`setPaused(bool)`) |
| `ctx.mode` | `'play' \| 'capture' \| 'playtest' \| 'audio'` |
| `ctx.deterministic` | play가 아니면 true |
| `ctx.params` | `URLSearchParams` |
| `ctx.container / hudRoot / uiRoot` | 캔버스 / HUD / 메뉴용 DOM 루트 |
| `ctx.events`, `ctx.EV` | 이벤트 버스와 이벤트 카탈로그(§4) |
| `ctx.input` | `held(a)`, `pressed(a)`, `released(a)`, `consumeLook()`, `setScript(fn)`, `requestLock()`, `locked` |
| `ctx.time` | `{tick, t, dt, frame, frameDt, frameT}` |
| `ctx.rng(stream)` | 시드 고정 `Rng` (`float, int, pick, chance, sign, gauss`) |
| `ctx.flags` | R5 참고 |
| `ctx.<system>` | 각 서브시스템 API(§3) |

입력 액션: `forward back left right jump crouch crouchHold sprint fire ads reload leanLeft leanRight weapon1 weapon2 weapon3 weaponNext weaponPrev shockwave ward blink interact scoreboard pause`
기본 키: WASD 이동, Space 점프/맨틀, Shift 질주, C 앉기 토글, 왼쪽 Ctrl 앉기 유지(질주 중 앉기 = 슬라이드), 좌클릭 시전, 우클릭 조준(ADS), R 재충전(채널링), 1/2/3·휠 무기 교체, Q/E 기울이기, G 비전 충격파, X 수호 결계, V 순보, F 상호작용, Esc 일시정지.

---

## 2. 디렉터리 소유권

| 디렉터리 | 소유자(아이템) | 내용 |
|---|---|---|
| `src/engine/`, `src/main.js`, `src/debug/`, `tools/`, `index.html`, `vite.config.js`, `package.json` | **core** | 엔진 루프, 하네스. 공유 파일 |
| `src/physics/` | **core** (movement) | 충돌 월드, 레이캐스트, 캡슐 이동, 히트박스, 베를레 랙돌 |
| `src/player/` | **core** (movement) | 이동(질주·슬라이드·맨틀·앉기·기울이기·점프), 카메라, 체력 |
| `src/world/` | **world** (architecture) | 레이아웃, 고딕 건축 메시, 충돌, 내비, 존, 트리거, 앵커, 문 |
| `src/props/` | **props** | 절차적 소품(책장, 촛대, 샹들리에, 석상, 분수, 나무, 깃발…) |
| `src/materials/` | **materials** ⟂ | 절차 텍스처와 머티리얼 라이브러리 |
| `src/lighting/` | **lighting** ⟂ | 달빛, 그림자, 횃불/촛불, 환경광, 순간광 풀, 분위기 |
| `src/sky/` | **sky** ⟂ | 밤하늘, 달, 별, 구름, 원경, 안개 |
| `src/render/` | **post** ⟂ | 렌더러 생성, 렌더 파이프라인, 후처리, 톤매핑, 뷰모델 패스 |
| `src/weapons/`, `src/spells/` | **weapons** | 완드·지팡이·포커스, 뷰모델과 손, ADS, 반동, 마나, 재충전, 장비, 투사체 |
| `src/vfx/` | **vfx** | 파티클, 궤적, 충돌 이펙트, 데칼, 왜곡, 결계/순보 연출 |
| `src/ai/` | **ai** | 적 3종, 인지, 엄폐, 측면 공격, 시전, 절차 애니메이션, 랙돌 사망 |
| `src/hud/` | **hud** | 조준선, 히트마커, 킬피드, 미니맵, 나침반, 피격 방향, 마나·체력, 목표, 메뉴 |
| `src/audio/` | **audio** | WebAudio 절차 합성, 공간 음향, 잔향, 음악 |
| `src/mission/` | **mission** | 임무 스크립트(잠입→방어→탈출), 웨이브, 대사, 체크포인트, 자동 플레이 봇 |
| `src/duel/` | **duel** | 전투 시연(마법 레이피어 1:1 결투). 계약서는 `docs/DUEL.md` |

⟂ = **결합된 시각 시스템**. 한 번에 한 소유자만 작업한다(순차). 나머지는 병렬.

각 소유자는 자기 디렉터리 안에 `NOTES.md`(설계 메모, 튜닝 값, 공개 API 추가분)를 둔다. `shots.js`, `playtest.js`도 자기 디렉터리에 둔다(§5).

---

## 3. 서브시스템 인터페이스

표기: `→`는 반환값. 모든 벡터는 `THREE.Vector3`. "필수"는 다른 시스템이 의존하므로 반드시 제공해야 하는 항목. 소유자는 항목을 **추가**할 수 있지만 필수 항목의 의미를 바꾸면 안 된다.

### 3.render (post)
```
renderer: THREE.WebGLRenderer          scene: THREE.Scene (월드)
camera: THREE.PerspectiveCamera        viewmodel: { scene, camera }  // 손·무기 전용, 월드 뒤에 깊이 초기화 후 합성
fx: {                                  // 다른 시스템이 매 프레임 쓰는 화면 효과 입력
  damage 0..1, lowHealth 0..1, blink 0..1, ward 0..1, ads 0..1, flash 0..1,
  hitFlash 0..1, exposureBias(EV), shake 0..1,
  distortions: [{ position: Vector3, radius, strength }]   // vfx가 매 프레임 채움
}
render(frameDt)   resize()   async prewarm()   width   height
```
- 캡처 모드에서는 `preserveDrawingBuffer: true`, `pixelRatio 1`.
- `prewarm()`은 월드·뷰모델·후처리 패스·그림자 프로그램까지 모두 컴파일해야 한다(오프스크린 1회 렌더 포함).
- 후처리의 시간 의존 상태(노이즈 시드 등)는 `ctx.time`에서 파생.

### 3.materials
```
get(name) → THREE.Material (공유 인스턴스, 캐시)      names: string[]
texture(name) → THREE.Texture | null                 // 원시 텍스처가 필요한 경우
```
카탈로그 이름(필수, 스텁에 모두 있음):
`stone_ashlar stone_ashlar_dark stone_trim stone_column stone_floor_flag stone_cobble stone_marble_checker stone_roof_slate stone_statue plaster_wall wood_dark wood_oak_carved wood_floor_plank wood_door metal_iron metal_brass metal_gold_leaf glass_stained glass_clear fabric_banner_lantern fabric_banner_thorn fabric_banner_deep fabric_rug fabric_velvet leather_book paper_parchment candle_wax foliage_ivy grass moss dirt water emissive_flame emissive_arcane`
- 월드 좌표 기반(트라이플래너/월드 UV) 머티리얼을 우선 고려: 절차 메시의 UV 품질과 무관하게 텍스처 밀도 유지.
- 같은 머티리얼의 변형(책 표지 색 등)은 `instanceColor`/버텍스 컬러로 처리하고 머티리얼 수를 늘리지 않는다.

### 3.sky
```
moonDirection: Vector3 (단위)    moonColor: THREE.Color    setMood(name)   // 'night' | 'alarm' | 'ritual'
```

### 3.lighting
```
moon: THREE.DirectionalLight
flash(position, color, intensity, distance, duration) → light   // 고정 풀, 라이트 추가 없음
sampleAt(position) → { ambient: Color, ambientIntensity, key: Color, keyIntensity, keyDirection: Vector3 }
setMood(name)                                                     // 'night' | 'alarm' | 'ritual'
```
- 고정 라이트(횃불·촛불·샹들리에·창문 빛줄기)는 `ctx.world.lightAnchors`를 읽어 배치한다. 화염 메시는 props, 빛은 lighting.

### 3.physics (core)
```
addBox(min, max, surface) → collider
addOrientedBox(center, halfExtents, quaternion, surface) → collider
addMesh(geometry, matrixWorld, surface) → collider        // 정적 삼각형 메시(계단·경사로·아치)
addObjectBox(object3d, surface) → collider
removeStatic(collider)          setEnabled(collider, bool) // 문 개폐
raycast(origin, dir, maxDist, { statics=true, hitboxes=true, ignore=actor, team }) →
   { point, normal, distance, surface, static?, actor?, part? } | null
sphereCast(origin, dir, radius, maxDist, opts) → 동일 형식 | null
overlapSphere(center, radius) → actors[]
moveCapsule(feetPos, radius, height, delta, { stepHeight }) → { position, grounded, groundNormal, hitWall, hitCeiling, wallNormal }
addHitbox({ actor, part:'head'|'body'|'limb', object: Object3D, radius, offset?, height?(캡슐), surface? }) → hitbox
removeHitbox(hitbox)
createRagdoll(def) → ragdoll | null      // 베를레 파티클 + 거리 제약, 정적 월드와 충돌
lineOfSight(a, b) → bool
```
surface 값: `stone wood metal glass cloth paper grass dirt water flesh ethereal rock`.

### 3.world (architecture)
```
root: THREE.Group
playerStart: { position(발 위치), yaw, pitch }
zones: [{ id, name(한국어), min, max, reverb:'open'|'arcade'|'hall'|'passage' }]
getZone(position) → zoneId
triggers: [{ id, min, max }]            // 플레이어 진입 시 world가 EV.TRIGGER_ENTER 발행
spawns: { [name]: { position, yaw } }    // 미션·AI용 이름 있는 스폰 지점
coverPoints: [{ position, normal, height:'low'|'high', zone }]   // normal = 엄폐물에서 위협 쪽으로 향하는 방향
lightAnchors: [{ id, type, position, normal?, zone }]   // type: 'torch'|'sconce'|'candles'|'chandelier'|'brazier'|'window'|'lantern'
propAnchors: [{ id, type, position, rotationY, scale?, zone, params? }]   // type은 props 카탈로그 이름
cameras: { [name]: { position(눈 위치), yaw, pitch } }   // 샷용 이름 있는 시점
nav: { nodes:[{ id, position, zone, neighbors:[id] }], findPath(from, to) → Vector3[], nearestNode(pos), randomNode(rng, zone) }
doors: { [id]: { open01, setOpen(v) } }  // library_main 등. 충돌체 토글 포함
minimap: { bounds:{minX,maxX,minZ,maxZ}, walls:[[x1,z1,x2,z2]], zones }   // HUD 미니맵 외곽선
```
레이아웃(초안, world 소유자가 확정): 남쪽 **성문 안뜰**(z +30 → −10) → 북쪽 대형 아치 → **회랑**(정원 가운데, 사면 아케이드, z −10 → −42) → 대형 문 → **대도서관**(신랑 16m + 양쪽 측랑 서가, 2층 갤러리, 리브 볼트 천장 높이 20m 이상, 북쪽 끝 천구의 제단, z −42 → −100). 탈출 경로는 도서관 서측 문 → 필사실 통로 → 회랑 서측 → 안뜰 → 성문.

### 3.props
```
types: string[]
create(type, params?) → THREE.Object3D         // 충돌이 필요하면 userData.colliders 로 상자 정보 제공
place(anchor) → Object3D                        // propAnchors 항목 배치(인스턴싱 우선)
```
카탈로그(최소): `bookshelf_tall bookshelf_low reading_desk lectern chair candelabra candles chandelier sconce_torch brazier banner_lantern banner_thorn banner_deep statue_scholar gargoyle fountain well bench crate barrel cart book_pile scroll_rack globe orrery tree_yew ivy cobweb rug lantern_post iron_gate planter rubble`

### 3.player (core)
```
team='player'  alive  health  maxHealth  position(발)  velocity  yaw  pitch  eye  eyeHeight
state: 'ground'|'air'|'slide'|'mantle'      sprinting  crouched  lean(-1..1)  grounded  moveSpeed
viewPunch {pitch,yaw,roll}   // weapons가 매 프레임 기록하는 일시적 화면 반동
fovScale                     // weapons가 기록(ADS 줌), 1 = 지향 사격
baseFov                      // 수직 FOV(도)
teleport(pos, yaw, pitch)  setLook(yaw, pitch)  addLook(dyaw, dpitch)  // addLook = 영구 반동(조준점 상승)
addShake(trauma)  impulse(vec)  dash(dir, distance, duration)  damage(amount, info) → {applied, killed}
heal(n)  forward(out)  getAimRay() → {origin, direction}   getAimPoint() → Vector3
canFire() → bool            // 질주·슬라이드·맨틀 중 false(무기 소유자가 sprint-out 시간 처리)
```

### 3.weapons (weapons)
```
current: { id, def, charges, maxCharges, reloading, ads01 }
list: [ids]    defs: { [id]: def }    equip(id)    ads (0..1)
equipment: { shockwave:{charges, cooldown}, ward:{charges, cooldown, active}, blink:{charges, cooldown} }
```
무기 ID: `firefly`(연사 완드, SMG), `starlance`(장거리 지팡이, 라이플), `hailstone`(산탄 포커스, 샷건). 장비: `shockwave`, `ward`, `blink`.

### 3.spells (weapons)
```
cast({ kind, origin, direction, team, owner, speed?, damage?, gravity?, radius? }) → projectile
projectiles: projectile[]   // { id, kind, position, velocity, team, owner, alive, age }
radialDamage(position, radius, damage, info)
kinds: { [kind]: def }
```
투사체 kind: `firefly_bolt starlance_bolt hail_shard shockwave_orb mage_bolt mage_orb wraith_bolt sentinel_shard`.
피해 처리 책임: spells가 `target.damage()`를 호출하고 `DAMAGE`를 발행, 공격자가 플레이어면 `HIT_CONFIRM`, 처치 시 `KILL`. 이동은 틱마다 선분 레이캐스트(연속 충돌).

### 3.ai
```
spawn(type, position, { yaw, alerted, patrol:[Vector3], zone, tag }) → enemy
enemies: enemy[]    aliveCount(tag?)    clear()    alarm(position)
enemy (actor): { id, type, team:'enemy', alive, health, maxHealth, position, object3d,
                 damage(amount, info) → {applied, killed}, getAimPoint() }
```
타입: `sentinel`(석상 파수병), `wraith`(창백한 망령), `battlemage`(잿빛 맹약 전투술사).
- 피해 info: `{ part, kind, position, direction, attacker }`. 머리 판정 배수는 ai가 결정.
- 사망 시 `ENEMY_DEATH` 발행, 랙돌은 `ctx.physics.createRagdoll`.

### 3.vfx
```
spawn(name, params)                 // 'impact'|'cast'|'explosion'|'shockwave'|'ward'|'blink'|'death'|'debris'|'embers'|...
decal(position, normal, kind, surface)
createProjectileVisual(kind) → { update(position, velocity, dt), impact(info), dispose() }
```
vfx는 이벤트(§4)를 구독해 대부분 스스로 연출하고, `ctx.render.fx.distortions`를 매 프레임 채운다.

### 3.hud
```
visible   banner(title, subtitle, seconds)   objective(text, targetVector3|null, progress01|null)
prompt(text|null)   subtitle(speaker, text, seconds)   notify(text)   showResults(stats)
```
- 이벤트 구독으로 히트마커, 킬피드, 피격 방향, 마나·체력, 장비 쿨다운을 그린다.
- 미니맵은 `ctx.world.minimap`, 나침반은 플레이어 yaw와 현재 목표 지점 사용.
- 타이틀/일시정지 메뉴도 hud 소유(`ctx.flags.menus`가 true일 때만).

### 3.audio
```
play(name, { position?, volume?, pitch? })   listSounds() → string[]
async renderOffline(name) → { sampleRate, channels: Float32Array[] }   // tools/audio.mjs 용
setMood(name)
```
- 실시간 출력은 `ctx.flags.audio`가 true이고 사용자 제스처로 잠금 해제된 뒤에만.
- 이벤트(§4)를 구독해 대부분 스스로 재생. 존의 `reverb` 값으로 잔향 전환.

### 3.mission
```
stages: [{ id, title, subtitle }]   stage   start()   skipTo(stageId)   state: 'idle'|'running'|'complete'|'failed'
```
단계 ID: `infiltrate`(잠입), `defend`(방어), `escape`(탈출).
- `ctx.flags.mission`이 false면 스스로 시작하지 않는다(샷·플레이테스트는 `skipTo`로 구성).
- 자동 플레이 봇(`src/mission/bot.js`)으로 전체 임무 플레이테스트를 제공한다.

---

## 4. 공유 이벤트

카탈로그와 payload 형태는 `src/engine/events.js`의 `EV`가 원본이다(주석 참고). 요약:

| 이벤트 | 발행자 | 주요 구독자 |
|---|---|---|
| `player:footstep / jump / land / slide / mantle / sprint` | player | audio, vfx(먼지), weapons(흔들림) |
| `player:damaged / death / respawn / heal` | player | hud, audio, render.fx, mission |
| `weapon:equip / fire / dry / reload / ads` | weapons | audio, hud, vfx |
| `equip:use / ready` | weapons | vfx, audio, hud |
| `spell:cast / impact / expire` | spells | vfx, audio, ai(소리 인지) |
| `combat:explosion` | spells | vfx, audio, ai, player(넉백) |
| `combat:damage / hit / kill` | spells | hud(히트마커·킬피드), audio, mission |
| `ai:spawn / alert / cast / death` | ai | audio, hud(미니맵), mission, vfx |
| `world:zone / trigger` | world | audio(잔향), mission, hud |
| `mission:stage / objective / complete / fail / subtitle` | mission | hud, audio(음악), lighting/sky(분위기) |
| `audio:cue` | 누구나 | audio |

서브시스템 전용 이벤트는 `"<system>:<name>"`으로 이름 짓고 자기 `NOTES.md`에 적는다.

---

## 5. 검증 하네스

| 도구 | 용도 |
|---|---|
| `node tools/capture.mjs [--shots a,b] [--items x] [--out DIR]` | 이름 있는 샷을 **샷마다 새 브라우저 컨텍스트**에서, 엔진 클럭으로 고정 프레임 수만큼 진행 후 캡처. `metrics.json`(draw call, 삼각형, 셰이더 프로그램 수, `lateProgramCompiles`) 기록. 콘솔 에러 = 실패 |
| `node tools/diff.mjs A B [--out D]` | 픽셀 단위 diff. 하나라도 다르면 exit 1 |
| `node tools/playtest.mjs [--owner x]` | 모든 `playtest.js` 시나리오를 새 페이지에서 실행, 단언 결과 출력 |
| `node tools/review.mjs --item X --round N --swap 0/1` | 비평 라운드 캡처 + 이전 라운드와의 **블라인드 A/B** 이미지 생성(`review/X/rN/<shot>/A.png,B.png,pair.png`). 매핑은 `shots/X/rN/.blind.json`에만 저장. 오래된 라운드 자동 삭제 |
| `node tools/audio.mjs [--sounds a,b]` | 절차 사운드 오프라인 렌더 → WAV, 스펙트로그램 PNG, 지표(피크·RMS·크레스트·어택·중심 주파수·클리핑). `review.mjs --item audio`는 스펙트로그램·WAV·지표로 블라인드 A/B 생성 |

- 스크린샷 디렉터리 `shots/`, `review/`는 git 제외. 모든 worktree가 **메인 체크아웃의** `wand-fps/shots`, `wand-fps/review`를 공유한다.
- 캡처: 1280×720, SwiftShader(소프트웨어 WebGL2). 절대 FPS는 의미 없음 → draw call·삼각형·프로그램 수만 추적.

### 샷 정의 (`src/<system>/shots.js`)
```js
import { useCamera, beautyMode, lookAt, v3 } from '../debug/helpers.js';
export default [{
  name: 'env_courtyard_hero',          // 전역 유일, 소문자_스네이크
  items: ['architecture', 'materials', 'lighting', 'sky', 'post'],   // 이 샷을 보는 비평 아이템
  desc: '안뜰 전경, 성문 쪽에서 북쪽 회랑 아치를 바라봄',
  frames: 60,                          // 렌더 프레임 수(각 2틱)
  renderFrames: 1,                     // 마지막 N프레임 렌더(시간 누적 효과가 있으면 늘림)
  captureFrames: [59],                 // 여러 개면 시퀀스 + 콘택트 시트
  setup(ctx) { beautyMode(ctx); useCamera(ctx, 'courtyard_hero'); },
  script(tick, s, ctx) { /* s.hold('fire', tick > 30); s.tap('reload'); s.look(dx, dy) */ },
}];
```
### 플레이테스트 정의 (`src/<system>/playtest.js`)
```js
export default [{
  name: 'move_slide', desc: '...', maxTicks: 600, renderEvery: 0,
  setup(ctx) {}, script(tick, s, ctx) {}, until(ctx, tick) { return false; },
  assert(ctx, ticks) { return [{ name: '슬라이드 진입', pass: true, detail: '...' }]; },
  trace: ['player:slide'],             // 결과에 기록할 이벤트(선택)
}];
```

### 비평 아이템과 대표 샷
| 아이템 | 샷 소유 | 필수 샷(최소) |
|---|---|---|
| movement | core | `move_slide_seq`, `move_mantle_seq`, `move_lean_peek`, `move_sprint_seq` |
| architecture | world | `env_courtyard_hero`, `env_courtyard_gate`, `env_cloister_walk`, `env_cloister_garth`, `env_library_nave`, `env_library_gallery`, `env_library_dais` |
| props | props | `props_library_closeup`, `props_courtyard_closeup`, `props_lineup` |
| materials ⟂ | materials | `mat_closeup_wall`, `mat_closeup_floor`, `mat_lineup` + env 샷 |
| lighting ⟂ | lighting | `light_torch_pool`, `light_stained_glass` + env 샷 |
| sky ⟂ | sky | `sky_moon_up`, `sky_horizon` + env 샷 |
| post ⟂ | post | `post_combat_glow`, `post_ads` + env 샷 |
| weapons | weapons | `wpn_firefly_idle`, `wpn_firefly_fire_seq`, `wpn_starlance_ads`, `wpn_hailstone_fire_seq`, `wpn_reload_seq`, `wpn_equipment_seq` |
| vfx | vfx | `vfx_projectiles`, `vfx_impacts`, `vfx_shockwave_seq`, `vfx_ward`, `vfx_blink_seq`, `vfx_decals` |
| ai | ai | `ai_sentinel_closeup`, `ai_wraith_closeup`, `ai_battlemage_closeup`, `ai_firefight_seq`, `ai_ragdoll_seq` |
| hud | hud | `hud_combat`, `hud_killfeed_hitmarker`, `hud_damage_dir`, `hud_title_menu` |
| audio | audio | `tools/audio.mjs` 스펙트로그램 + 지표 |
| mission | mission | `mission_infiltrate`, `mission_defend`, `mission_escape`, `mission_complete` + 전체 임무 봇 플레이테스트 |

env 샷(`env_*`)은 architecture가 만들고 `items`에 materials·lighting·sky·post·props를 함께 태그한다.

---

## 6. 예산과 성능 지표 (캡처 기준)

| 지표 | 목표 |
|---|---|
| draw call (월드+뷰모델+후처리, 프레임당) | ≤ 450 |
| 삼각형 | ≤ 2.5M |
| 셰이더 프로그램(누적) | ≤ 90 |
| `lateProgramCompiles` | **항상 0** |
| 동적 라이트 수 | 부팅 후 고정 |
| 그림자 | 달빛(캐스케이드 허용) + 그림자 스포트 최대 2 |

반복 메시는 `InstancedMesh` 또는 `BufferGeometryUtils.mergeGeometries`로 묶는다. 마지막 성능 패스는 **픽셀 변화 0**(diff로 강제)이어야 하므로, 시각에 영향을 주는 최적화는 각 소유자가 자기 패스에서 미리 반영한다.

---

## 7. 원작 IP 설정집 (모든 텍스트의 기준)

- **학원**: 아스크레일 비전학원(Ashcrail Collegium) — 안개바다 위 고원에 선 고딕 학원. 표어: "등불은 어둠을 세지 않는다."
- **서약단(기숙 단위, 3개)**
  - 등불 서약단 — 남청·은, 문장: 세 갈래 불꽃의 등불 (`fabric_banner_lantern`)
  - 가시 서약단 — 진홍·청동, 문장: 가시덩굴 고리 (`fabric_banner_thorn`)
  - 심연 서약단 — 청록·흑철, 문장: 닻과 눈 (`fabric_banner_deep`)
- **주인공**: 등불 서약단의 수호 견습생(이름 없음, 호출명 "등지기"). 무전 역할은 **기록관장 에블린 바스**(속삭임 인장으로 교신).
- **적 세력**: 잿빛 맹약 — 학원의 금서 "별의 색인"을 노리는 이탈 전투술사 집단. 학원의 석상 수호자를 오염시키고 망령을 부린다.
- **적**: 석상 파수병(갑주를 두른 석상, 균열 사이 용암빛), 창백한 망령(반투명 영체, 벽을 끼고 측면 침투), 잿빛 맹약 전투술사(엄폐·측면·반격하는 인간 술사).
- **무기(시전구)**: 연사 완드 「반딧불」(금빛 연사 탄), 장거리 지팡이 「별창」(청백색 관통 창, 수정 조준경), 산탄 포커스 「우박」(서리 수정 파편 산탄).
- **장비**: 비전 충격파(던지는 룬 구체, 폭발·넉백), 수호 결계(전방 투사체 차단 반구), 순보(짧은 순간이동 대시).
- **임무 "별의 색인"**: ① 잠입 — 달빛 안뜰을 건너 회랑으로, 대도서관 문을 연다 ② 방어 — 천구의 봉인 의식이 끝날 때까지 도서관을 지킨다 ③ 탈출 — 경보가 울린 성을 거슬러 성문까지 달아난다.
- **아트 디렉션**: 차가운 청색 달빛(7000~9000K 느낌) 대 따뜻한 촛불·횃불(1900~2400K)의 대비. 젖은 듯한 자갈의 달빛 반사, 공기 중 안개와 먼지, 스테인드글라스의 색 빛줄기. 플레이어 주문은 금빛·청백색, 적 주문은 병든 녹색·잿불 주황, 망령은 창백한 청백.

---

## 8. 서브에이전트 작업 규칙

1. **worktree에서 작업**: 메인 체크아웃(`/home/user/yemo_plan`)을 직접 수정하지 않는다.
   ```bash
   T=<item>-<pass>                       # 예: lighting-r3
   cd /home/user/yemo_plan
   flock /home/user/wt/.git.lock git worktree add -b wt/$T /home/user/wt/$T cc/sleepy-meitner-qywu0l
   ln -s /home/user/yemo_plan/wand-fps/node_modules /home/user/wt/$T/wand-fps/node_modules
   cd /home/user/wt/$T/wand-fps
   ```
2. 자기 소유 디렉터리만 수정(§2). 다른 시스템의 API가 부족하면 자기 쪽에서 안전하게 우회하고, 결과의 `requests`에 `{to, request}`로 남긴다.
3. 병합 전 필수 검증: `npx vite build` 성공, `node tools/playtest.mjs` 전부 통과, 자기 아이템 샷 캡처 에러 0, `lateProgramCompiles` 0.
4. 커밋·병합·푸시(잠금 필수):
   ```bash
   git -C /home/user/wt/$T add -A wand-fps && git -C /home/user/wt/$T commit -m "<한국어 요약>"   # 트레일러 포함
   flock /home/user/wt/.git.lock sh -c 'cd /home/user/yemo_plan && git merge --no-ff --no-edit wt/'$T' && git push origin cc/sleepy-meitner-qywu0l'
   cd /home/user/yemo_plan && flock /home/user/wt/.git.lock sh -c 'git worktree remove /home/user/wt/'$T' && git branch -d wt/'$T
   ```
   병합 충돌이 나면 자기 소유 파일만 자기 쪽으로 해결한다. 강제 옵션(`--force`, `reset --hard`, `branch -D`) 금지.
5. 스크린샷은 git에 넣지 않는다(`shots/`, `review/`는 제외 목록). 임시 캡처는 `shots/<item>/tmp-*`에 두고 끝나면 지운다.
6. 성능: 반복 소품은 인스턴싱, 텍스처는 2048 이하 권장, 프로그램 수를 늘리는 머티리얼 변형 자제.

---

## 9. 레퍼런스 이미지 (`reference/`, git 제외)

`wand-fps/reference/`에는 사용자가 제공한 공식 마케팅 이미지 6장이 있다. **절대 커밋하지 않는다**(`.gitignore`에 등록). 메인 체크아웃에만 있으므로 절대 경로 `/home/user/yemo_plan/wand-fps/reference/`로 읽는다.

| 파일 | 출처 | 비교 용도 |
|---|---|---|
| `hl_grand_staircase_interior__1000058040.jpg` | Hogwarts Legacy | 실내 고딕 건축, 석재·장식 밀도, 따뜻한 화염광과 창문 빛줄기 |
| `hl_night_fog_forest_creature__1000058039.jpg` | Hogwarts Legacy | 밤 안개·대기 원근, 청록 밤 색조, 크리처 실루엣 |
| `hl_dungeon_creature_combat__1000058038.jpg` | Hogwarts Legacy | 크리처 전투, 석재 바닥 디테일, 어두운 실내 조명 |
| `cod_fog_exterior_silhouettes__1000058037.jpg` | Call of Duty: Modern Warfare 4 | 볼류메트릭 안개, 역광 실루엣, 대기 산란 |
| `cod_night_fire_soldier__1000058036.jpg` | Call of Duty: Modern Warfare 4 | 화염·불티 VFX, 야간 대비, 장비 재질 디테일 |
| `cod_dark_interior_material_detail__1000058035.jpg` | Call of Duty: Modern Warfare 4 | 어두운 실내 조명, 천·금속 재질 디테일 |

규칙:
1. **품질 기준선일 뿐, 블라인드 페어가 아니다.** 우리 라운드 간 A/B만 블라인드로 비교한다.
2. 이미지들은 3인칭·시네마틱 카메라다. **카메라 각도, 구도, 피사계 심도, 시간대, 등장인물은 무시**하고, 비슷한 거리에서의 재질 풍부함·조명·안개·VFX·디테일 밀도만 비교한다.
3. 우리 1인칭 카메라를 바꾸거나 플레이어 몸을 보이게 추가하지 않는다.
4. 레퍼런스의 문장(crest)·문장학(heraldry)·건축 디자인·캐릭터를 재현하지 않는다. 텍스처로 쓰지 않는다(픽셀 샘플링·트레이싱 포함 금지).
5. 1인칭 뷰모델·손·반동·HUD는 이미지가 아니라 최신 Call of Duty에 대한 지식과 비교한다.
6. 파일이 없으면 비평가는 결과에 `referencesMissing: true`로 보고한다(오케스트레이터가 사용자에게 재첨부 요청).
