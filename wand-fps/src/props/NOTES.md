# props — 소품 카탈로그 (props-v1)

OWNER: props. 성 전체의 세트 드레싱을 코드만으로 만든다. 에셋 파일은 쓰지 않는다
(텍스처·메시·애니메이션 모두 절차 생성, 사운드 없음).

## 구성

| 파일 | 역할 |
| --- | --- |
| `index.js` | 시스템 본체: 앵커 배치, 셀 병합, 책 인스턴싱, FX, 콜라이더/엄폐, 컬링, `preRender` |
| `catalogue/index.js` | 타입 → 빌더 + 그림자 정책(`castable`) + 한국어 라벨 |
| `catalogue/library.js` | 서가(높은/낮은/양면), 열람 책상(단/장), 독서대, 의자, 책 더미, 두루마리 선반, 천구의 |
| `catalogue/fire.js` | 양초, 촛대, 샹들리에(대/소/랜턴), 벽 횃불, 화로, 등주 |
| `catalogue/court.js` | 분수, 우물, 벤치, 상자, 통, 수레, 화단, 잔해, 철문, 주목, 담쟁이, 풀숲 |
| `catalogue/deco.js` | 깃발 3종(흔들림), 양탄자, 거미줄, 학자 석상, 가고일, 태양계의(오러리, 회전) |
| `catalogue/common.js` | 공용 부품(양초, 촛대 컵, 첨탑 장식 등) |
| `lib/kit.js` | 로컬 공간 지오메트리 키트(`Kit`/`Acc`): box/bbox/lathe/tube/torus/surf/quad, 콜라이더, 화염, 동적 파트 |
| `lib/books.js` | 책 지오메트리(가죽 + 페이지 블록) 및 InstancedMesh 생성 |
| `lib/fx.js` | 화염·불씨·물줄기·물결·마력광 — 셰이더 1개, InstancedMesh 1개 |
| `lib/mats.js` | 공용 재질 위에 올린 props 전용 변형(텍스처 교체, 깃발 흔들림) |
| `lib/textures.js` | 잎 아틀라스(주목/풀/허브/담쟁이), 거미줄, 주목 껍질, 숯 텍스처 |
| `shots.js` | `props_library_closeup`, `props_courtyard_closeup`, `props_lineup` |
| `playtest.js` | 시나리오 `props_catalogue` |

## 공개 API (`ctx.props`)

- `types`, `labels` — 카탈로그 34종과 한국어 이름.
- `create(type, params, opts)` — 독립 Object3D(자체 메시, 로컬 콜라이더는 `userData.colliders`). 라인업 샷용.
- `place(anchor)` — `ctx.world.propAnchors` 형식 앵커 하나를 월드 배치(부팅 시 전 앵커 자동 배치).
- `flames` — `{ position, kind, gain, w, h, anchor, type }[]` 월드 좌표 화염 목록. 조명/오디오/VFX가 정렬용으로 읽는다.
  props는 **조명을 만들지 않는다**(R3, 조명은 lighting 소유).
- `cover` — `{ id, type, cover:'low'|'high', center, half, quaternion }[]`.
- `colliders` — props가 `ctx.physics`에 등록한 콜라이더(`userData.prop = {type,id,cover}`).
- `stats` — anchors/placed/unknown/triangles/books/flames/fx/colliders/cover/meshes/dynamic/grass/byType.
- `setFireGain(v)` / `fireGain` — 무드용 화염 밝기 배율.
- `materials`, `fxMaterial`, `root`, `preRender()`.

## 결정 사항

1. **모든 생성은 `create()`(부팅) 안에서** 끝낸다. 재질·셰이더도 이때 만들어 씬에 넣으므로 엔진 prewarm이
   전부 컴파일한다 → `lateProgramCompiles` 0 (R4).
2. **셀 병합**: 앵커를 로컬 공간에서 빌드한 뒤 월드 공간으로 찍어, `(zone, material, castShadow)` 당 메시 1개로 병합.
   Kit의 `detail()` 블록은 `'<mat>~'` 배치로 가서 **그림자를 드리우지 않는다**(몰딩·덴틸·피니얼·사다리 등 잔디테일).
   그림자 패스는 몸체(측판·뒷판·상판·다리)만 그린다.
3. **그림자 정책** (`castable`): 트림 재질(`candle_wax, metal_brass, metal_gold_leaf, paper_parchment, fabric_velvet,
   leather_book, glass_stained`), 유리·거미줄·물·흔들리는 깃발·담쟁이 잎은 그림자 없음. 잎(`foliage`)은 주목만 그림자.
   샹들리에·양초·벽 횃불·책·동적 파트·틴트 인스턴스는 그림자 없음. gallery 존 가구도 그림자 없음.
4. **책**: 존마다 InstancedMesh 2개(가죽 + 페이지). 가죽은 책등·앞·뒤 면만(뒤판에 가려지는 면 생략), 색은
   `materials.bookTints`를 instanceColor로. 페이지 메시는 카메라가 그 아래(min.y 미만)에 있으면 숨긴다.
5. **FX**: 모든 화염·불씨·물·마력광은 `lib/fx.js` 인스턴스 1개(프로그램 1개, 드로우콜 1개). 시간은 `ctx.time.t`만(R1),
   위상·시드는 `rngFor()`(R2).
6. **컬링** (`preRender`): 배치 박스까지 거리 46 m 초과 시 숨김 + 내부(library/gallery/scriptorium)와
   외부(courtyard/gatehouse/bridge)는 서로 숨김 + 대도서관(library/gallery)은 밖에서 볼 때 `library_main`/`library_west`
   문 포털(1 m 여유 박스)이 열려 있고 시야 절두체 안일 때만 보임. 주목 잎(알파 테스트 캐스터)은 컬링 제외.
7. **잎 밉맵**: alphaTest 카드가 멀리서 사라지지 않도록 아틀라스 사분면별로 커버리지 보존 밉 체인을 CPU에서 생성
   (`alphaMips`, 알파 가중 색 + 이진 탐색 알파 스케일). 투명 텍셀은 `dilate`로 색 번짐.
8. **담쟁이**는 `foliage_ivy` 공용 재질(그림자 없음), 주목·풀·화단은 props 잎 아틀라스(`props:foliage`, 같은 프로그램).
9. **주목 셰이딩 노멀**은 카드 노멀에서 30° 이내로만 크라운 바깥쪽으로 굽힌다. 크게 굽히면 수관 아래 시점에서
   N·V<0가 되어 역광 스프레이가 GGX 그레이징 항으로 하얗게 뜬다(env_cloister_garth에서 확인 후 수정).
10. **배치 규약**:
    - 의자는 반경 2.4 m 안 가장 가까운 책상의 긴 축 위 최근접점을 향해 자동 회전(월드 앵커 일부가 반대를 봄).
    - 양면 서가(`params.double`)와 긴 책상(`params.long`)은 로컬 z를 긴 축으로 본다.
    - 단면 서가·낮은 서가·두루마리 선반은 뒤쪽(-z) 벽으로 레이캐스트해 등판을 벽에 붙인다(최대 1.2 m).
    - 책상 위 소품 배치는 월드가 놓은 양초/책 더미 앵커 주변을 피한다(`keepOut`).
    - 샹들리에 `params.chain`은 월드 미터 기준(스케일 보정), 길이에 따라 고리 크기 조정.
11. **콜라이더**: 빌더가 `k.col()`로 낸 박스를 앵커 변환 그대로 OBB로 `ctx.physics`에 등록하고 엄폐 태그(low/high)를 유지.
    의자·촛대·등주·석상 몸체·분수 수반 바닥처럼 몸을 숨길 수 없는 박스는 엄폐 태그 없음(null).
    양초·책 더미·샹들리에·벽 횃불·풀·담쟁이·거미줄·깃발·양탄자·화단·잔해·가고일은 콜라이더 없음(이동 방해 방지, 가고일은 손 닿지 않는 높이).
    **분수 중간 수반(높이 1.5–1.96 m 돌출부)은 콜라이더를 두지 않는다.** ai-v1 병합 후 `ai_ragdoll`이 파수병을
    분수 안 (-0.6, 0, 11)에 세우고 파쇄하는데, 조각이 수반 슬래브 안에서 시작해 침투 해소로 23 m/s로 튕겨 실패했다
    (수반 콜라이더만 빼면 통과 확인). 테두리·바닥·중앙 기둥(엄폐 high) 콜라이더는 유지. 대가: 수반 높이로 쏜 주문이
    수반을 통과하고, 분수 안에 들어간 플레이어가 수반과 겹칠 수 있다.
12. **애니메이션**: 오러리는 실제 Object3D 계층을 `ctx.time.t`로 회전. 깃발은 정점 흔들림 패치 1개 프로그램을 3종이 공유.
13. 레퍼런스 이미지는 텍스처로 쓰지 않았고 커밋하지 않는다(R8).

## 측정 (capture `--items props`, 1280×720)

최종 캡처(10/10 OK, 오류 0, `lateProgramCompiles` 0 전부):

| 샷 | 드로우콜 | 삼각형 | 프로그램 |
| --- | --- | --- | --- |
| props_library_closeup | 274 | 2.38M | 96 |
| props_courtyard_closeup | 214 | 1.70M | 96 |
| props_lineup | 131 | 0.83M | 97 |
| env_courtyard_hero | 259 | 2.02M | 96 |
| env_courtyard_gate | 216 | 1.96M | 96 |
| env_cloister_walk | 271 | 2.02M | 96 |
| env_cloister_garth | 281 | 2.04M | 96 |
| env_library_nave | 272 | 2.45M | 96 |
| env_library_dais | 235 | 2.30M | 96 |
| env_library_gallery | 270 | 2.48M | 96 |

- 비교: props 스텁 기준선 캡처는 프로그램 84.
- ai-v1 병합 후 같은 props 코드로 다시 캡처하면 드로우콜·삼각형은 동일하고 프로그램만 100–101(+4, ai 재질 prewarm분).

- 독립 빌드 합계 약 85k 삼각형(34종), 배치 후 책 17,185권, 화염 417개, 콜라이더 188, 엄폐 112.
- 삼각형은 프레임 내 모든 패스(달 그림자 + 스폿 그림자 2 + 메인) 누적. 월드 그림자 패스만 약 1.25M.

## 알려진 문제

- **프로그램 96–97(ai-v1 병합 후 100–101) > 예산 90.** props 고유 프로그램은 FX 1, 깃발 흔들림 1, 알파 테스트 깊이 1 수준이며,
  나머지 초과분은 render 쪽 이중 세트 때문(아래 요청). props만으로 해결 불가.
- env_library_nave / env_library_gallery 삼각형이 2.45–2.48M으로 2.5M 예산에 근접.
- 부팅 시간 증가(지오메트리 병합 + 잎 밉 CPU 생성). 캡처 샷 시간 48–156 s(병렬 4).

## 다른 소유자에게 요청

- **render**: three r187은 `PCFSoftShadowMap`을 `PCFShadowMap`으로 바꾸므로 부팅 compileAsync가 쓰이지 않는 프로그램을
  만든다 → `PCFShadowMap`으로 지정. prewarm을 64×36 RT(srgb-linear, toneMapping 0) 대신 캔버스 출력 설정으로 해서
  중복 프로그램 세트를 없앨 것. 프로그램 예산 90을 맞추려면 필요.
- **lighting**: `ctx.props.flames`에 화염 조명 위치를 맞출 것. 월드 그림자 패스 비용(~1.25M 삼각형) 점검.
- **materials**: `gen/lib.js`(`surface`/`pack`/`texSize`)와 `pickQuality` 시그니처 유지(props 텍스처가 사용).
- **world**: 양면 서가·긴 책상의 로컬 z 긴 축 규약, 의자 방향(책상을 향하도록) 확인.
- **ai**: `ai_ragdoll`의 파수병 스폰 (-0.6, 0, 11)은 분수(중심 (0, 0, 12), 반경 3.4) 수반 안이다. 분수 밖
  (예: (-0.6, 0, 7))으로 옮겨 주면 props가 수반 콜라이더를 되살릴 수 있다. 적 이동이 props 콜라이더(분수 수반 등)를
  피하도록 nav/스폰에서 고려할 것.
