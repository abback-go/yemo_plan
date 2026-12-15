# weapons / spells — 시전구·장비·마법탄 (weapons-v1)

소유: weapons (`src/weapons/`, `src/spells/`). ARCHITECTURE §3.weapons / §3.spells 구현.
현대 CoD식 건플레이를 마법으로 옮겼다. 연사 리듬, 마나 충전을 탄창으로 쓰는 구조, 영창 재장전,
조준(ADS) 광학 줌, 결정론적 반동(카메라 상승과 회복, 뷰 펀치, 뷰모델 킥), 지향 사격 확산 블룸,
질주 후 사격 지연, 무기 전환을 포함한다. 마법탄은 비행시간이 있고 틱마다 연속 충돌(CCD)로 판정한다.
결정론 원칙에 따라 `ctx.time`과 `ctx.rng`만 쓴다. `Math.random`, `performance.now`, `Date.now`는 쓰지 않는다.
모든 머티리얼과 텍스처는 부팅 시 만든다. 외부 에셋 파일은 없고 전부 절차 생성이다.

## 파일 구조

| 파일 | 역할 |
| --- | --- |
| `weapons/index.js` | `createWeapons(ctx)`: 슬롯과 상태 기계(ready/fire/reload/equip/holster), 연사, ADS, 반동, 확산, 재장전, 전환, 장비 3종, HUD용 상태 노출 |
| `weapons/defs.js` | `WEAPON_DEFS`, `EQUIPMENT_DEFS`, `WALK_SPEED`, `fovScaleFor(mag)` (튜닝 수치는 전부 여기) |
| `weapons/viewmodel.js` | 뷰모델: 리그(rig→body→pivot→도구), 손과 팔 배치, 포즈 블렌딩, 애니메이션(호흡·흔들림·보행 흔들림·질주·슬라이드·맨틀·순보·착지·장착·재장전·제스처), 뷰모델 조명, 스프라이트 효과, `buildEnvironment()` |
| `weapons/hands.js` | 스키닝된 장갑 손(손목·커프·손가락 3마디×4·엄지 3마디, 포즈 13종), 로브 소매(`buildSleeve`) |
| `weapons/implements.js` | 반딧불 완드 / 별창 지팡이(수정 렌즈 조준기) / 우박 포커스(손등 케이지와 얼음 구) 지오메트리와 앵커 |
| `weapons/geo.js` | lathe, faceted, crystal, torusArc, merge 등 지오메트리 헬퍼 |
| `weapons/textures.js` | 절차 DataTexture(나무결, 흑단, 금속, 가죽 장갑, 로브 천과 소매 단 문양, 감개) 알베도·노멀·러프니스. 플레이테스트 모드에서는 1/4 크기 |
| `weapons/equipment.js` | 수호 결계 돔(ShaderMaterial: 헥스 격자, 프레넬 림, 피격 파문). vfx가 `features.ward`를 선언하면 꺼진다 |
| `weapons/range.js` | 전용 사격장(x = −900): 바닥·벽·열주·허수아비·과녁·화로·깃발. 샷과 플레이테스트 전용 |
| `weapons/shots.js` / `playtest.js` | 샷 6종(+전환 검사 1종, item `weapons-dbg`) / 플레이테스트 6종 |
| `spells/index.js` | `createSpells(ctx)`: cast, CCD 이동, 팀 필터, 결계, 피해(`dealDamage`), `radialDamage`, 폭발, 이벤트 |
| `spells/kinds.js` | 투사체 kind 8종, `falloffFactor` |
| `spells/sprites.js` | 글로우 아틀라스(절차), `SpriteBatch`(1 draw call 가산 스프라이트) |
| `spells/visuals.js` | vfx가 스텁일 때 쓰는 대체 투사체와 섬광 비주얼 |

## 무기 (ID 고정: `firefly` / `starlance` / `hailstone`)

| | 반딧불 firefly | 별창 starlance | 우박 hailstone |
| --- | --- | --- | --- |
| 계열 | 연사 완드(SMG) | 반자동 지팡이(지정사수) | 산탄 포커스(샷건) |
| 연사 | 750 rpm 자동 | 160 rpm 반자동(입력 버퍼) | 70 rpm |
| 충전(탄창) | 32 | 10 | 6 |
| 피해 | 24 | 75 | 16 × 9 파편 |
| 머리 배수 | ×1.4 | ×2.0 | ×1.25 |
| 탄속 | 220 m/s | 450 m/s(관통 1, ×0.65) | 165 m/s(중력 3) |
| 거리 감쇠 | 18→48 m, ×0.62 | 45→130 m, ×0.8 | 7→24 m, ×0.22 |
| 재장전 | 채널 1.6 s(전술) / 1.85 s(빈 탄창) | 채널 2.05 / 2.4 s | 한 발씩: 시작 0.34 + 0.48/발 + 끝 0.32, 사격 입력 시 중단 |
| ADS | ×1.18 | 수정 렌즈 ×2.3(조준기 정렬, 레티클) | ×1.12 |

- `fovScale`는 광학 배율에서 계산한다: `fovScaleFor(mag) = 2·atan(tan(h)/mag)/(2h)`.
- 반동: 결정론 패턴 `pattern(i)`에 작은 rng를 더한다. 카메라에는 `viewPunch`(스프링)와 `addLook` 상승을 주고, 상승분 일부는 사격을 멈추면 `recover` 비율만큼 되돌린다. 뷰모델 킥은 뒤·위·피치·요·롤 스프링으로 준다.
- 확산 `weapons.spread`(라디안): 지향 기본값 + 이동/공중/슬라이드 가산, 앉으면 배수, 사격 블룸과 감쇠, ADS 보간.
- 질주 해제 후 `sprintOut` 동안 사격을 막는다(`p.sinceSprint`). `p.canFire()`를 존중한다.

## 장비

| 키 | 이름 | 동작 | 충전 / 쿨다운 |
| --- | --- | --- | --- |
| G | 비전 충격파 `shockwave` | 0.15 s 준비 후 왼손에서 포물선 구를 던진다(17 m/s, 7° 들어 올림, 이동 관성 55%). 1.1 s 신관 또는 충돌 시 폭발: 반경 4.6 m, 최대 115 피해, 넉백 9.5, `EXPLOSION` 발행 | 2 / 12 s |
| X | 수호 결계 `ward` | 발밑 + 전방 1.15 m + 위 1.0 m 중심, 반경 1.25 m 전면 반구를 6 s 동안 월드에 고정한다. 적 팀 투사체를 막는다(`SPELL_IMPACT surface:'ward'`) | 1 / 18 s (시전 시 쿨다운 시작) |
| V | 순보 `blink` | `player.dash(dir, 6, 0.18)`. 이동 키가 눌려 있으면 그 방향, 아니면 정면 | 2 / 5 s |

HUD용 노출: `equipment[kind] = { kind, name, charges, maxCharges, cooldown, cooldownMax, ready, active }`, 결계는 `remaining`과 `ward`(객체)도 노출한다.

## 공개 API

### `ctx.weapons`
```
list, defs[id] (pellets, fovScale, interval 포함), slots[id], equipment
current → { id, def, charges, maxCharges, reloading, reloadProgress(0..1), ads01, state }
id, state, ads (0..1), spread (rad)
equip(id, { instant }), reload(), setCharges(id, n), refill(), muzzleWorld(out)
viewmodel (debugView 등 룩데브 훅), debug()
```
### `ctx.spells`
```
cast({ kind, origin, direction, team?, owner?, speed?, damage?, gravity?, radius?, headMul?,
       visualOrigin?, target?, weaponId?, fuse?, velocity?, pierce?, maxRange? }) → projectile
projectiles, wards, kinds, stats, fallbackVisuals
radialDamage(position, radius, damage, { team, owner, kind, impulse, minFactor, weaponId })
addWard / removeWard / testWards, dealDamage(target, amount, info), clear()
```
### 발행 이벤트
`WEAPON_EQUIP`, `WEAPON_FIRE {id, origin, direction, ads, charges, maxCharges, muzzle, pellets}`, `WEAPON_DRY`,
`WEAPON_RELOAD {phase:'start', duration, from, type}` / `'end'` / `'cancel'`, `WEAPON_ADS`, `EQUIP_USE`,
`SPELL_CAST`, `SPELL_IMPACT {surface, target?, part?, pierce?}`, `SPELL_EXPIRE`, `EXPLOSION`, `DAMAGE`, `HIT_CONFIRM`, `KILL`,
내부 `'weapons:charge' {id, charges}`(한 발씩 장전할 때마다).

## 설계 결정

1. **머리 배수는 spells가 적용한다.** ARCHITECTURE §3.ai는 "머리 판정 배수는 ai가 결정"이라고 적었지만, 무기별 배수(×1.4/×2/×1.25)는 CoD처럼 무기 쪽 수치여야 한다.
   그래서 spells가 배수를 곱해 `target.damage(amount, info)`에 넘기고, `info.headMul`과 `info.multiplied: true`를 함께 실어 보낸다.
   **ai는 `info.multiplied`가 true면 머리 배수를 다시 곱하지 않아야 한다**(→ requests).
2. **판정은 눈에서, 비주얼은 총구에서.** 투사체는 `getAimRay()` 원점(눈)에서 날아간다. 비주얼은 총구(`visualOrigin`)에서 출발해 `converge` m 안에 실제 궤적으로 수렴한다. 그래서 조준점과 명중점이 일치하고, 근접 벽 뒤에서 쏘는 문제도 없다.
3. **연속 충돌.** 매 틱 `prev→position` 선분을 레이캐스트한다(radius > 0이면 sphereCast). 그 전에 결계와 교차하는지 먼저 검사한다. `hitActors`로 같은 액터를 두 번 맞히지 않는다.
4. **관통.** 별창은 액터 1명을 관통하고, 관통 후 피해는 ×0.65다.
5. **자기 피해 없음.** 플레이어 폭발은 플레이어에게 피해를 주지 않는다(팀 필터). 넉백은 player가 `EXPLOSION`을 구독해 처리한다.
6. **vfx 연동.** `ctx.vfx.features.projectiles` 또는 `features.ward`가 boolean이면 그 값을 따른다. 선언이 없으면 `createProjectileVisual`을 두 번 호출해 같은 객체가 나오면 스텁으로 본다. 스텁이면 내장 대체 비주얼을 쓴다(가산 스프라이트 1 draw call, 섬광 포함).
7. **조명 규칙.** 월드 총구 섬광은 `ctx.lighting.flash`(풀)만 쓴다. 뷰모델 씬에는 부팅 때 만든 고정 라이트 4개(hemi, key, rim, tip)를 둔다. 프레임마다 `ctx.lighting.sampleAt(eye)`로 색과 방향만 갱신하므로 개수는 바뀌지 않는다.
   `vmScene.environment`가 없으면 절차 PMREM(`buildEnvironment`: 하늘 그라디언트, 달, 횃불, 창)을 넣는다.
8. **프로그램 선컴파일.** 세 도구와 결계, 스프라이트 메시는 부팅 때부터 씬에 있고 보이지 않을 뿐이다. 따라서 `compileAsync`가 모두 미리 컴파일한다.
   `wpn_switch_check`(반딧불 → 별창 ADS·시전 → 우박 시전·재장전 → 충격파·결계)에서 `lateProgramCompiles` = 0을 확인했다.
9. **뷰모델 공간.** vmCamera(FOV 56, ADS 46~52)가 월드 카메라 변환을 그대로 따르고, 리그 자식은 뷰 공간 좌표다. `muzzleWorld`와 `handWorld`는 FOV 차이(tan 비)를 보정해 월드 좌표로 바꾼다.
   손 좌표계: 손목 원점, 손가락 −Z, 손등 +Y, 엄지는 오른손 −X / 왼손 +X(거울 지오메트리). 손가락 굴곡은 X축 −각.
   팔은 커프 뼈를 팔꿈치 힌트 쪽으로 최대 0.75 rad 굽히고, 소매를 그 전완선에 건다.
10. **별창 보조손.** 지향 사격 때는 왼손이 옆에서 쥐고, ADS 때는 손바닥이 위로 향하게 받쳐(`attachAds`) 소매가 조준 화면 밖으로 빠진다.
11. **사격장.** 샷과 플레이테스트는 x = −900의 전용 사격장에서 한다. 레벨 조명 상태와 무관하게 도구가 읽히도록 달 방향과 그림자 카메라만 옮기고, 섬광 풀 라이트는 예약하지 않는다.

## 검증 (이번 패스)

- `npx vite build` 통과.
- `node tools/playtest.mjs`: 42/42 통과. weapons 6종:
  - `wpn_fire_rate`: 748 / 160 / 69.9 rpm.
  - `wpn_charges_reload`: 32→27→32, 우박 2→3→4→5→6, duration 1.60 s.
  - `wpn_travel_time`: 별창 4틱 / 17.7 m, 반딧불 24틱 / 44.4 m.
  - `wpn_headshot`: 75 / 150(×2.0), `multiplied`, HIT_CONFIRM, KILL.
  - `wpn_ward_blocks`: 대조 탄 피격 1, 결계 후 0, `surface: ward`, 6 s 뒤 해제.
  - `wpn_blink`: 대시 구간 6.00 m / 0.18 s. 플레이어의 출구 관성을 포함하면 6.8 m.
- `node tools/capture.mjs --items weapons`: 6/6, late 0, 프로그램 80~84(예산 90), draw call 46~56, 삼각형 52~65k, 라이트 14(고정).

## 알려진 한계 / 다음 패스

- 손바닥은 초타원체, 손가락은 캡슐이다. 클로즈업에서는 관절 주름과 손톱 디테일이 부족하다. 장갑 노멀맵으로만 보완했다.
- 결계 대체 셰이더, 폭발 링, 충격파 구는 vfx가 실제 구현을 넣기 전까지 쓰는 대체 연출이다.
- 사격장 밖 실제 레벨에서는 lighting-v1이 병합되기 전이라 `sampleAt`이 스텁 값을 돌려준다. 뷰모델이 레벨 조명에 맞는지는 lighting 병합 후 재확인이 필요하다.
- 우박 장전 중 사격 입력으로 중단하는 경로는 플레이테스트로 검증하지 않았다(로직만 있음).
