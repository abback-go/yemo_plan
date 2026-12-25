# vfx — 주문 이펙트·탄흔·결계·순보·사망·환경 입자 (vfx-v1)

소유: vfx (`src/vfx/`). ARCHITECTURE §3.vfx 구현. 외부 에셋 없이 전부 절차 생성한다
(아틀라스 텍스처·곡선 텍스처·셰이더). 런타임 의존성은 `three`뿐이다.
결정론: `ctx.rng('vfx…')`와 `ctx.time`만 쓴다. `Math.random` / `Date.now` / `performance.now` 사용 0건(grep 확인).
R3: 조명 수를 바꾸지 않는다(lighting의 섬광 풀 6개만 빌려 씀). R4: 머티리얼·프로그램은 부팅 때 전부 만든다
(풀마다 머티리얼 인스턴스 1개, 프로그램은 입자 우버셰이더 1 + 셸 1 = **2개**). 런타임 생성 0.

## 파일 구조

| 파일 | 역할 |
| --- | --- |
| `index.js` | `createVfx(ctx)`: 공개 API(`spawn`, `decal`, `createProjectileVisual`, `stats`, `clear`), §4 이벤트 구독, 프레임 순서 |
| `core.js` | 풀·셸·아틀라스·곡선 텍스처 생성, 출력(톤매핑/sRGB) 유니폼, 섬광 조명 대여(`flash/holdLight/moveLight/releaseLight`), 조명 샘플(`lightAt`), 왜곡 피드 |
| `pool.js` | `Pool`: 고정 용량 인스턴스 입자 버퍼(gpu / sorted / ring / dynamic), 미업로드 갱신 범위 병합, 쿼드·파편 지오메트리 |
| `shaders.js` | 입자 우버셰이더(빌보드·늘인 불꽃·평면·리본 세그먼트·3D 파편, 플립북, 소프트 평면, 근접 페이드, 조명형 연기, 데칼 노이즈 분해), 셸 셰이더(결계/룬 구체/폭발 돔) |
| `atlas.js` | 2048² 절차 아틀라스 64칸(글로우·별·불꽃·연기 4·먼지·혼령·잿불·파편·룬 원 3·글리프 5·데칼 9·리본 8·플립북 2×8) + 곡선 텍스처(색/알파/크기 행) |
| `palette.js` | kind별 색(HDR 선형)·조명·데칼, 표면별 파편/먼지/데칼 허용 표 |
| `fx.js` | 효과 조립: 시전, 착탄(표면 반응), 지면 충격파, 폭발, 파편, 데칼, 사망 3종, 순보 시작/도착, CPU 파편 |
| `projectiles.js` | 투사체 비주얼 72개 고정 풀(이력 링 32), kind별 궤적·리본·코어·셸·보유 조명 |
| `ward.js` | 수호 결계 셸(성장·피격 파문·헥스 셀 붕괴)과 순보 연속 효과(경로 반짝임, 속도선) |
| `ambient.js` | 정적 LOOP 풀 3개: 도서관 달빛 기둥 먼지, 안뜰 화로·횃불 잿불, 회랑 정원 혼령·먼지 |
| `shots.js` / `playtest.js` | 샷 6종(item `vfx`) / 플레이테스트 3종 |

## 공개 API (§3.vfx)

- `features = { projectiles: true, ward: true, impacts, explosions, decals, blink, deaths, ambient }`
  → spells는 대체 비주얼을 끄고(`spells.fallbackVisuals === false`), weapons는 자체 결계 돔을 끈다.
- `createProjectileVisual(kind) → { update(position, velocity, dt, projectile), impact(info), dispose() }`
  8종 전부 + 미지 kind(기본 비주얼). 72개를 넘으면 사라지는 중인 것부터 회수, 전부 비행 중이면 무해한 no-op 반환.
  `dispose()` 두 번 호출해도 안전.
- `spawn(name, params) → boolean`: `impact`, `cast`, `explosion`, `shockwave`(ai 내려찍기: `{position, radius, color, team}`),
  `debris`(`{position, count, surface}`), `blink`, `death`, `embers`, `sparks`, `dust`, `decal`. 위치 누락·미지 이름은 `false`.
- `decal(position, normal, kind, surface, o?)`: kind `scorch | runeBurn | frost | molten | blast | arcaneBurn | cracks | crater`.
  `flesh / water / ethereal` 표면은 거부. 96칸 링 버퍼(가장 오래된 것 덮어씀), 갓 생긴 것은 달아오르고 식으며 그을음만 남고 사라짐.
- `stats()`: 풀별 live/cap/dropped, 이벤트 카운터, 보유 조명, 셸 사용, 머티리얼 수 등. `clear()`: 전부 비움.

## 이벤트 → 효과

| 이벤트 | 효과 |
| --- | --- |
| `WEAPON_FIRE` | 총구 시전 섬광(무기별: 반딧불 금빛 / 별창 청백 + 렌즈 플레어 / 우박 서리 안개) |
| `SPELL_CAST` | 적: 마법진 + 섬광(조명은 0.12 s 간격 제한) / 플레이어 충격파 구슬: 손 섬광 |
| `SPELL_IMPACT` | 원소 섬광·고리·불꽃 + 표면 반응(돌 파편·먼지 / 나무 조각 / 금속 불꽃 / 유리 반짝임 / 천 섬유 / 물방울 / 영체 혼령 / 살 비전 폭발 / 결계 금빛 불꽃) + 데칼. 관통은 0.75배. 폭발형 kind·`air`·`fuse`는 건너뜀(EXPLOSION이 그림). `projectile: null` 허용 |
| `EXPLOSION` | 충격파 구슬(비전 청색 플립북·룬 글리프·돔·지면 고리·먼지 파도·균열/화상 데칼·연기 기둥) / 마법사 구슬(불꽃 플립북·초록 혼령). `sentinel_slam`은 ai가 `spawn('shockwave')`로 직접 그림 |
| `EQUIP_USE` blink | 출발점 인장·사람 형태 잔상·먼지, 이동 중 속도선·경로 반짝임, 종료 시 도착 파문 |
| `ENEMY_DEATH` | 파수병: 석재 파편·먼지·용암 잔불 / 망령: 혼령 소멸(위로 흩어지는 입자) / 전투술사: `enemy.T.corpse` 시점에 재로 타 들어감 |
| `PLAYER_LAND`(>5 m/s), `PLAYER_SLIDE` 시작 | 발밑 먼지 |

## 풀과 용량 (부팅 시 고정, `CAPS`)

| 풀 | 용량 | 종류 | 용도 |
| --- | --- | --- | --- |
| add | 3072 | GPU 평가(탄도+선형 저항+컬 흐름+평면 충돌) | 섬광·불꽃·먼지 반짝임·플립북. 프리멀티플라이 블렌딩이라 가산(a=0)과 알파를 한 draw로 |
| smoke | 640 | 뒤→앞 정렬 | 조명 받는 연기·먼지(키 방향 + 앰비언트, `lighting.sampleAt`) |
| dyn | 3072 | 매 프레임 재작성 | 투사체 코어·리본·결계 바닥 룬·반짝임 |
| decal | 96 | 링 | 투영 데칼(4모서리 표면 확인, 벗어나면 축소) |
| chunk | 64(CPU 48) | 3D 파편 | 돌·나무 조각(바닥 튕김) |
| shells | 8 | 구 메시 | 결계, 충격파 구슬 룬 구체, 폭발 돔 |
| heldLights | 3 | 섬광 풀 대여 | 비행 중 투사체 조명 |
| distortions | 16 | `ctx.render.fx.distortions` 피드 | 폭발·순보 열기 왜곡(현재 render 미소비 — 요청 참고) |

환경 입자(ambient): 900 + 520 + 260, 전부 LOOP(부팅 때 한 번 기록, 이후 CPU 0), 구역별 경계 구로 절두체 컬링.

## 결정 사항

- **프로그램 2개만**: RawShaderMaterial(GLSL3)에 톤매핑/sRGB를 유니폼(`uOutMode`)으로 넣어 화면·RT 렌더가 같은 프로그램을 쓴다.
  `onBeforeRender`에서 렌더 타깃 여부로 모드를 정한다. 프리워밍 이후 지연 컴파일 0.
- **캡처 프레임 누락 대비**: three는 업로드한 뒤에만 `updateRanges`를 지운다. 그려지지 않는 프레임의 갱신 범위를 잃지 않도록 `Pool.flush`가 대기 중 범위를 병합한다.
- **소프트 파티클**: 장면 깊이 텍스처가 없어서 입자마다 "소프트 평면"(바닥/벽 평면)을 주고 평면 거리로 페이드한다. 바닥에 잘린 원반 같은 경계가 사라진다.
- **HDR 합산 과노출 대책**: RT에 HDR로 더해진 뒤 한꺼번에 톤매핑되므로 큰 글로우는 0.1–0.6 수준으로 낮게 두고, 가까운 큰 글로우는 근접 페이드(`size×1.6`)한다.
  궤적 리본은 정면에서 볼 때 세그먼트가 겹쳐 덩어리가 되므로 CPU에서 궤적 전체(투영 길이/폭)와 세그먼트별(시선각) 두 단계로 페이드한다.
- **결계 피격**: 셸 셰이더의 파문(`uHits[4]`)이 주 표현이고 스프라이트 섬광은 0.4배·근접 페이드. 눈앞 1–2 m에서 화면을 덮지 않게 했다.
- **순보 잔상**: 몸 비율(머리·어깨·몸통·골반·다리 좌우) 글로우 8개 + 다이아몬드 반짝임 120개. 출발점→현재 위치를 잇는 연속 띠는 1인칭에서 바닥의 얼룩처럼 보여 빼고, 경로 반짝임과 속도선으로 대신했다.
- **보유 조명**: lighting 섬광 풀(6개)에서 `dur ≥ 1e8`로 빌리고 `userData.peak/ttl`을 직접 갱신한다(공식 API 없음 — 요청 참고). 동시 3개 제한, `dispose`/회수 시 반납.
- **사망 시점**: 전투술사 재 연소는 `enemy.T.corpse`(없으면 6.5 s)를 읽어 맞춘다.

## 샷 (item `vfx`)

| 샷 | 내용 |
| --- | --- |
| `vfx_projectiles` | 8종 비행 정지 장면(별창 긴 궤적+이온 잔광, 반딧불, 우박, 충격파 구슬 룬 구체, 마법사 볼트·구슬, 망령 나선, 파수병 용암 암석) |
| `vfx_impacts` | 표면별 착탄 직후→흩어짐→먼지 잔류 |
| `vfx_shockwave_seq` | 충격파 구슬 투척→비행→폭발(돔·지면 고리·먼지 파도)→연기·균열 데칼 |
| `vfx_ward` | 결계 전개→적 볼트 3종 피격 파문→해제 셀 붕괴 |
| `vfx_blink_seq` | 뒤로 순보: 출발 인장·잔상, 속도선, 도착 |
| `vfx_decals` | 데칼 9종(갓 생긴 것/식은 것) |

## 플레이테스트

- `vfx_contract`: features, 폴백 해제, 모든 kind 비주얼 계약, spawn 11종, 누락 인자 무해, 표면별 데칼 거부, 조명 수 불변, 보유 조명 0.
- `vfx_pool_stress`: 5 s 동안 착탄 360/s·데칼 240/s·폭발 4/s·비주얼 74개. 용량 초과 0, 데칼 ≤ 96, 비주얼 72 고정·회수, 종료 후 풀/셸/조명 0, 머티리얼 생성 0.
- `vfx_gameplay_flow`: 실제 입력으로 3무기 사격·충격파·결계(적 볼트 피격)·순보. 이벤트별 카운터, 결계 시작/피격/종료, 셸·조명 반납.

## 지표 (사격장 샷, SwiftShader 1280×720)

draw calls 100–129, 삼각형 0.80–0.92 M, programs 85, lateProgramCompiles 0 (6샷 전부).
다른 소유자 샷(vfx 적용 후): `ai_firefight_seq` calls 226 / 1.82 M / programs 84(이전 88), `wpn_equipment_seq` calls 128 / 0.91 M / programs 85(이전 89), late 0.
spells 대체 비주얼과 weapons 결계 돔이 꺼지면서 프로그램 수가 오히려 줄었다.
vfx 자체 draw: 풀 5 + 활성 셸 + 환경 3(구역 컬링) — 효과가 많아도 draw 수가 늘지 않는다.

## 알려진 한계

- 깊이 기반 소프트 파티클 대신 평면 근사. 경사면·소품 가장자리에서는 경계가 보일 수 있다.
- 열기 왜곡(`fx.distortions`)은 피드만 채우고, render가 아직 소비하지 않아 화면에 나타나지 않는다.
- 데칼은 투영 쿼드(4모서리 표면 검사)라 굴곡이 심한 표면이나 모서리에서는 축소되거나 생략된다.
- 사망 효과 3종(사격장에서 ai.spawn → ai.kill)과 환경 입자(도서관·안뜰)는 전용 샷 없이 임시 디버그 캡처로만 눈으로 확인했다. 회랑 정원 혼령은 캡처로 확인하지 못했다. 도서관 먼지는 의도적으로 은은하다.
