# materials — 설계 메모 (materials-v1)

절차 PBR 머티리얼 라이브러리. 외부 이미지 없음. 모든 텍스처는 부팅 때 `gen/`의 순수 JS 생성기로 만든다.

## 공개 API (`ctx.materials`)

| 항목 | 설명 |
|---|---|
| `names` | 카탈로그 34개 이름 (ARCHITECTURE §3.materials 그대로) |
| `get(name)` | 공유·캐시된 `THREE.Material`. 모르는 이름이면 경고 + 마젠타 |
| `texture(name)` | 해당 머티리얼 텍스처 세트의 T0(알베도+AO/알파). `emissive_arcane`은 화염 세트를 공유 |
| `textureSet(name)` | `{ t0, t1, w, h }` — T1 = 노멀 xy·거칠기·금속도 |
| `variant(name, { space: 'object' })` | 트라이플래너 계열의 **오브젝트 공간** 쌍둥이(움직이는 메시: 문, 잔해, 적, 뷰모델용). 그 외 계열은 `get(name)`을 그대로 반환. **create/start에서만 호출**(프리웜 그룹에 자동 등록) |
| `params(name)` | 머티리얼의 살아있는 uniform 객체(`tpWet`, `tpEmis`, `tpMacroA`, `tpTint`, `tpStr`, `tpPBR`, `tpScale`). 분위기 전환 시 값만 바꾼다(프로그램 불변) |
| `bookTints` | `leather_book`용 `THREE.Color[]` 9종(InstancedMesh `setColorAt`) |
| `programFamilies` | 계열 → `customProgramCacheKey` |
| `stats` | `{ q, workers, sets, families }` |
| `preRender()` | `tpTime = ctx.time.t` (물결·불꽃 애니메이션, 결정론적) |

텍스처 CPU 사본은 GPU 업로드 직후 해제한다(`texture.image.data = null`). 픽셀을 CPU에서 읽어야 하면 요청할 것.

## 프로그램 계열 (= 셰이더 프로그램 수)

같은 계열의 머티리얼은 GLSL이 완전히 같고 uniform만 다르므로 three.js가 프로그램 1개를 공유한다.

| 계열 키 | 베이스 | 머티리얼 |
|---|---|---|
| `tp-tri` | MeshStandard, 월드 트라이플래너 | 석재 8종(마블 제외), 회반죽, wood_door, 금속 3종, grass, moss, dirt |
| `tp-tri-cc` | MeshPhysical + clearcoat | wood_dark(0.5/0.22), wood_oak_carved(0.3/0.32), wood_floor_plank(0.25/0.3), stone_marble_checker(0.55/0.06) |
| `tp-water` | MeshStandard, 상향 투영 + 이중 스크롤 물결 | water |
| `tp-uv` | MeshStandard, 메시 UV | leather_book, paper_parchment, candle_wax, glass_stained |
| `tp-uv-at` | + alphaTest 0.5, 양면 | foliage_ivy |
| `tp-glass` | + transparent, 양면, 단일 패스 | glass_clear |
| `tp-fabric` | MeshPhysical + sheen + alphaTest, 양면 | fabric_banner_* 3종 |
| `tp-cloth` | MeshPhysical + sheen, 불투명 | fabric_rug, fabric_velvet |
| `tp-glow` | MeshBasic 가산 혼합, HDR 색 | emissive_flame, emissive_arcane |

- 기본 9개. `variant(..., {space:'object'})`를 쓰면 `tp-tri-obj`/`tp-tri-cc-obj`가 추가된다.
- three.js가 자동으로 만드는 순열(인스턴싱, instanceColor, 그림자 깊이, `scene.environment` 유무)은 별도로 생긴다. 프리웜 그룹은 계열별로 일반 메시 + 인스턴스 메시(tri, tri-cc, uv+instanceColor, uv-at, glow)를 미리 컴파일한다.
- 측정: 쇼케이스 샷 3종 모두 `programs=36`(부팅 프리웜 + 룩데브 환경맵 변형 포함), `lateProgramCompiles=0`.

## 텍스처 규약

- **T0** RGBA8 sRGB: rgb = 알베도(AO 일부 곱함), a = AO. 알파 계열(배너, 담쟁이, 투명 유리, 불꽃)은 a = 알파.
- **T1** RGBA8 linear: rg = 탄젠트 노멀 xy(0.5 바이어스), b = 거칠기, a = 금속도. `glass_stained`의 a는 납 띠 마스크(금속 + 발광 차단).
- **detail**(stone/wood/metal/organic 4종, 256²): rg 노멀, b 거칠기 오프셋, a 알베도 계수(0.5 = 중립). 트라이플래너의 우세 투영에만 촘촘히 타일링(`textureGrad`로 이음매 없음).
- **macro** 64³ RGBA8 3D 노이즈(재생 q<0.5면 16³): 색조·밝기·거칠기 변화, 수직 얼룩(빗물 자국), 물웅덩이 마스크. 투영 이음매가 없는 월드 공간 3D 샘플이라 반복 타일링을 지운다.
- 모든 텍스처: RepeatWrapping, 밉맵, 이방성 min(8, 하드웨어 최대). 행 0 = v 0(아래), flipY false.

### UV 계열 메시 규약 (props/world 참고)
- **배너**: u 가로, v 위로(v=1 윗단 단). 0.9×1.8 m 기준 텍스처 1장 = 배너 1장. 꼬리 모양은 알파.
- **스테인드글라스**: 패널 1장 = UV 0..1(약 0.7~1 m 폭). 높은 창은 v를 0..N으로 반복. 납 띠 노멀 포함.
- **투명 유리**: UV 0..1 = 0.5 m 다이아몬드 격자.
- **책(leather_book)**: 등(spine) 면 UV 0..1 = 폭 5 cm × 높이 26 cm, 위쪽 v≈0.85에 제목 라벨. 표지·윗면은 무늬 없는 가죽 구역 `u∈[0.05,0.30], v∈[0.41,0.47]`로 UV를 몰아줄 것(쇼케이스 `bookGeo` 참고). 페이지 블록은 별도 메시 + `paper_parchment` 권장. 색 변화는 `bookTints` → `instanceColor`(금박은 금속이라 색이 안 바뀜).
- **양피지**: UV 0..1 = 30 cm 정사각 한 장(두 단 필사본 + 붉은 머리글자).
- **양초(candle_wax)**: 원기둥 UV(u 둘레, v=0 바닥 → 1 윗면). 둘레 8 cm × 높이 16 cm 타일. v≥0.55부터 따뜻한 자체 발광(촛농 투과 느낌).
- **불꽃(emissive_flame)**: 쿼드 UV, v=0 = 불꽃 밑동, v=1 = 끝. 카메라를 향해 Y축 빌보드 권장(쇼케이스 `onBeforeRender` 참고). `emissive_arcane`은 모양 텍스처 없이 단색 + 맥동.
- **러그**: UV 0..1 = 러그 한 장(테두리·메달리온). 정사각 비율 권장.

### 트라이플래너 계열 사용 규칙
- 정적 지오메트리는 UV 없이 그냥 `get(name)`. 텍스처 밀도는 월드 미터 기준 고정(예: ashlar 3.2 m 타일, 블록 높이 0.34~0.46 m).
- 움직이는 메시는 반드시 `variant(name, {space:'object'})` — 월드 공간이면 움직일 때 텍스처가 미끄러진다.
- 비균등 스케일 메시는 오브젝트 공간 변형에서 텍스처가 늘어난다(정점에 스케일을 굽거나 월드 계열 사용).

## 날씨·분위기 조정 (lighting/sky용)
- `params('stone_cobble').tpWet.value` = (웅덩이 양, 젖음, 웅덩이 빈도 1/m, 매크로 빈도 1/m). 위를 향한 면만 적용. 현재 자갈 (0.3, 0.2, 1/7), 슬레이트 젖음 0.25, 흙 (0.25, 0.2), 풀 젖음 0.15.
- `params('glass_stained').tpEmis.value.xyz` = 달빛 투과 색(현재 1.05, 1.1, 1.3). 의식(ritual) 분위기 등에서 바꿀 것.
- `params('candle_wax').tpEmis` = 촛농 발광(0.9, 0.42, 0.14, 시작 v 0.55).

## 생성 시간 (결정론, 워커 풀)
- 워커 최대 4개(`navigator.hardwareConcurrency`), 큰 작업부터 배정, 결과는 transfer. 워커 불가 시 메인 스레드로 대체(`?texworkers=0` 강제, `?texworkers=N` 개수 지정).
- 품질 `q`: play/capture 1.0, playtest 1/8, `?texq=` 로 덮어쓰기.
- 측정(헤드리스 Chromium, 이 4 vCPU 환경, `mat_lineup` 부팅): 텍스처 생성 완료까지 **약 4.3~4.5 s**(워커 4), 워커 1개 9.0 s, `texq=0.125` 0.4 s. node 단일 스레드 합계 약 7.9 s. 목표 ~4 s를 약간 넘는다 — 병렬 효율이 낮다(워커 2개 6.0 s). 추가 단축 후보: 대형 Float32Array 할당 재사용, 저주파 옥타브 저해상도 계산.

## 쇼케이스 (`showcase.js`, 샷 `shots.js`)
- 위치 x = −600(레벨과 무관). 벽(마름돌·몰딩·기둥·스테인드글라스·투명 유리·문·슬레이트 차양·회반죽·담쟁이·배너), 재질 구슬 2줄(21종), 책상 정물(책·양피지·양초·황동·비전 구슬·벨벳 의자), 바닥 샘플(자갈+웅덩이, 수반, 화단, 마루판, 판석, 대리석, 러그).
- 빛: 달(그림자 범위를 쇼케이스로 옮기고 ±15 m로 좁힘, 바이어스가 0이면 설정) + `lighting.flash`(풀 재사용, 수명 1e9) 4개: 횃불, 촛불, 비전, 화로. 라이트 개수 불변(R3).
- `scene.environment`가 없을 때만 밤하늘 룩데브 PMREM(달 원반 포함)을 만든다 → 금속·유리·물 반사 확인용. lighting이 환경맵을 제공하면 그것을 쓴다.
- 샷: `mat_lineup`(전경), `mat_closeup_wall`(달빛이 스치는 벽 + 책상), `mat_closeup_floor`(달을 향한 역광의 젖은 자갈).

## 결정 기록 (질문 없이 결정)
1. 월드 트라이플래너를 기본으로, UV가 의미 있는 물건(책·배너·유리·양초·양피지·러그·벨벳·담쟁이·불꽃)만 UV 계열.
2. ORM 대신 T0/T1 두 장 패킹(샘플 수 절약: 트라이플래너 3투영 × 2장 = 6회 + detail 1 + macro 2).
3. 러그·벨벳은 알파 테스트 없는 `tp-cloth`로 분리(그림자 구멍 방지) — 프로그램 1개 추가를 감수.
4. 투명 유리는 반사광이 커버리지에 묻히지 않도록 출력 알파를 보정(`FRAG_OPAQUE_UV`).
5. 스테인드글라스는 불투명 + 알베도 기반 자체 발광(투과 패스 없음, 정렬 문제 없음).
6. 물은 불투명 + 프레넬 가짜 하늘 반사 + 이중 스크롤 노멀. 진짜 반사(SSR/평면 반사)는 범위 밖.
7. 기하 스페큘러 안티앨리어싱(노멀 분산으로 거칠기 확대)을 모든 계열에 적용 — 원거리 반짝임 억제.

## 알려진 한계
- 풀·이끼는 평면 텍스처라 근접 시 카펫처럼 보인다 → 풀잎 카드(props/world) 필요.
- 자갈의 돔 노멀이 근접에서 약간 고무처럼 보인다. 판석은 근거리에서 평평하다.
- 화염은 스프라이트 1장 + uniform 위상 공유(모든 불꽃이 같은 위상으로 흔들림). 메시별 위상이 필요하면 요청.
- 생성 시간 목표(~4 s) 약간 초과(위 측정).
