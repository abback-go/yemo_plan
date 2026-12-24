# RESUME: 비평·수정 루프 진행 상태와 재개 방법

이 파일과 `docs/workflows/`만 있으면 컨테이너가 회수된 뒤에도 이어서 작업할 수 있다.
"1. 진행 상태"는 `docs/workflows/sync-state.mjs`가 라운드마다 자동으로 다시 쓴다. 손으로 고치지 않는다.

- 브랜치: `cc/sleepy-meitner-qywu0l`(초안 PR #8)
- 1라운드는 2026-12-15 사용량 한도로 중단했고, 2026-12-24 사용자 지시로 재개했다.
- 매시간 이 세션을 깨우는 예약이 걸려 있다(이름: "wand-fps 매시간 재개 점검"). 모든 작업이 끝나면 삭제한다.

## 1. 진행 상태

<!-- AUTO:BEGIN -->
### 점수표

| 항목 | 레인 | 점수 변화(라운드별) | 결함(치명/주요/경미) | 체크리스트 실패 | 상태 | 다음 |
|---|---|---|---|---|---|---|
| 양손 그립 | - | 4 | 2/6/4 | 5/6 | 진행 중 | 2회차 수정 |
| materials | V | 4.5 | 2/7/3 | 5/9 | 진행 중 | 2라운드 비평 |
| lighting | V | 4.5 | 2/8/3 | 9/11 | 진행 중 | 1라운드 수정 |
| sky | V | 4 | 2/6/3 | 7/9 | 진행 중 | 1라운드 수정 |
| post | V | 5.5 | 1/8/4 | 6/10 | 진행 중 | 1라운드 수정 |
| architecture | S | 5 | 2/7/3 | 4/9 | 진행 중 | 1라운드 수정 |
| ai | S | 4 | 2/8/3 | 4/10 | 진행 중 | 1라운드 수정 |
| props | S | 4.5 | 1/7/5 | 3/8 | 진행 중 | 1라운드 수정 |
| vfx | S | 5 | 2/6/6 | 5/10 | 진행 중 | 1라운드 수정 |
| movement | S | 5 | 1/6/6 | 6/13 | 진행 중 | 1라운드 수정 |
| mission | S | 5 | 2/7/5 | 7/13 | 진행 중 | 1라운드 수정 |
| hud | S | 6.5 | 0/7/7 | 3/10 | 진행 중 | 1라운드 수정 |
| audio | S | 3.5 | 2/8/3 | 5/11 | 진행 중 | 1라운드 수정 |
| weapons | W | - | - | - | 미시작 | 1라운드 비평 |

점수는 매 라운드 새 비평가가 이전 버전과 현재 버전을 순서를 모른 채 비교해 매긴 "현재 버전" 점수다. 비평 원문은 `docs/workflows/state/<항목>.json`에 있다.

### 항목별 남은 결함

#### 양손 그립 (1라운드 비평 4점)
- [치명] wpn_grip_closeup__f035.png: 손가락이 반구 캡이 달린 일정 굵기 원기둥(알약)이라 PIP/DIP 너클 돌출, 끝 가늘어짐, 굴곡 주름이 없음
- [치명] wpn_grip_closeup__f028.png: 손등 쪽 주먹이 벙어리장갑 덩어리임. MCP 너클 4개가 돌출되지 않고 얕은 주름선 하나뿐
- [주요] wpn_grip_closeup__f021.png: 검지 끝과 엄지 사이로 하늘이 비침(주먹이 닫히지 않음). 엄지가 거의 직선으로 서서 샤프트 축에서 ≈40° 벗어나 있음
- [주요] wpn_grip_closeup__f035.png: 검지 안쪽 곡면에 스티치로 테두리진 마름모 '창'이 생기고, 그 안으로 하늘이 비침(검지 안쪽과 샤프트 사이 틈). 엄지는 샤프트 아래에 따로 떨어진 덩어리
- [주요] wpn_grip_closeup__f014.png: 검지가 경첩 하나에서 급하게 꺾인 호스처럼 보이고, 접힌 부분에 세로 핀치 주름 아티팩트가 있음
- [주요] wpn_grip_closeup__f035.png: 그레인 거칠기가 너무 낮아 정반사 글린트가 생김. 가죽보다 해머톤 금속이나 젖은 고무처럼 보이고, 패널별 그레인 크기·방향 차이가 없음
- [주요] wpn_grip_closeup__f028.png: 너클·손끝 마모와 관절 주름이 없음(R4 필수 항목 누락)
- [주요] wpn_starlance_ads__f095.png: ADS에서 오른손이 화면 아래에 근평면에 닿을 듯한 검은 덩어리 두 개로만 보여 손가락·그립 판독이 불가능함. 왼손 서포트 손가락도 구분이 없음

#### materials (1라운드 비평 4.5점)
아래 결함에 대한 수정이 병합됐다(b4ef476). 다음 비평에서 확인한다.

수정자가 남긴 미해결:
- 풀·이끼는 여전히 평면 텍스처다. 풀잎 카드 지오메트리는 props/world 범위라 materials만으로는 불가.
- 근접 역광 샷(mat_closeup_floor)에서 자갈 윗면에 젖은 반사 하이라이트가 남아 아직 약간 매끈해 보인다.
- 대리석 맥이 원거리에서 여전히 가는 어두운 선으로 읽혀 균열처럼 보일 여지가 있다.
- 높은 창에서는 같은 계열 패널이 행마다 번갈아 반복된다. 창마다 다르지만 한 랜싯 안의 반복은 남아 있다.
- 회반죽·슬레이트·이끼 텍스처 자체는 손대지 않았다.

- [치명] mat_closeup_wall, env_cloister_walk, env_library_gallery, e…: Ashlar stone has almost no block-to-block albedo or roughness variation and no macro grime. Walls read as one uniform repeated texture, with no ground-contact dirt, water streaks under ledges, or soot above torches.
- [치명] mat_closeup_floor, env_courtyard_gate, env_courtyard_hero: Cobblestones read as cel-shaded cartoon. Every Voronoi cell has a uniform black outline, the stones are tinted saturated periwinkle, every stone has the same dome profile, there is no parallax, and at grazing angles they look painted on.
- [주요] env_library_dais, env_courtyard_hero, env_library_gallery, …: The stained glass is a single lantern-medallion tile stamped in a grid on a near-white background, identical on every window. At distance it aliases into shimmering RGB noise.
- [주요] env_library_dais, env_library_nave, env_library_gallery: Checker marble veins look like electric lightning: thin, uniform-width, high-contrast lines at the same density on every dark tile. There are no grout joints and no traffic wear along the aisle.
- [주요] mat_closeup_floor, env_cloister_garth: Grass and moss patches are flat cards with hard polygonal outlines. They have no height blend, no fuzz/sheen shading, and the moss simply tints the cobble pattern underneath.
- [주요] env_courtyard_gate, mat_lineup: Rusted iron (lamp posts, brazier legs) uses a Voronoi crackle pattern that reads as giraffe or lizard skin, not rust. There is no bare-metal edge wear and no rust streaking.
- [주요] mat_closeup_wall, env_library_gallery, env_cloister_walk: The mortar chip and spall pattern and the horizontal 'tooling ripple' normal are the same on every block, so the procedural repetition is obvious at 1-3 m.
- [주요] env_library_nave, env_library_gallery, env_library_dais: Clustered pillars and column shafts are smooth and untextured, so they read as plaster or plastic. This clashes with the coursed ashlar walls right next to them.
- [주요] mat_lineup, env_courtyard_hero, env_courtyard_gate, env_clo…: Flagstone slabs are clean, uniform plates: no edge wear or chipping, no dirt in the joints, hairline joints, and a night exterior with no wetness or roughness breakup.

#### lighting (1라운드 비평 4.5점)
- [치명] 횃불 빛 웅덩이가 없다. 횃불 1 m 아래 벽(L 0.138)이 불 없는 벽(L 0.166)보다 어둡고, 평평한 앰비언트가 모든 것을 덮는다.
- [치명] 불·촛불에 HDR 여유가 없다. 상위 0.5% 휘도가 0.50, 클립 0%다. CoD 레퍼런스는 0.998, 클립 4.1%다.
- [주요] 실내가 단색 세피아다. 쿨톤 보조광이 없다.
- [주요] 달빛 샤프트가 고주파 줄무늬 오버레이다. 무지개 프린지가 생기고, 창 위치와 무관하게 상단 전체를 덮는다.
- [주요] 샤프트가 바닥에 색 빛을 남기지 않는다.
- [주요] 소품에 달·국소광 그림자가 없어서 소품이 떠 보인다.
- [주요] 랜턴·촛대가 주변을 밝히지 않는다.
- [주요] 외부에 공기 원근·안개가 없다. 50 m 탑과 15 m 파사드의 휘도가 같다.
- [주요] 실내 측랑과 정원이 검게 뭉개진다. 회랑 정원 프레임의 11.6%가 L<0.02다.
- [주요] 경보 분위기가 위험이 아니라 탁한 황혼으로 읽힌다.

#### sky (1라운드 비평 4점)
- [치명] 게임 중 보이는 하늘이 구조 없는 단색 남색 판이다. 구름·달빛 번짐·지평선 밝아짐·별이 없다.
- [치명] 안개 바다가 반사 줄무늬가 있는 평평한 호수처럼 보인다.
- [주요] 원경 산맥이 하늘과 밝기 차 0.7레벨이라 보이지 않는다. 레이어도 하나뿐이다.
- [주요] 진짜 별밭이 없다. 보이는 점은 4~5 px 부유 입자뿐이다.
- [주요] 달 원반이 블룸에 녹고, 터미네이터가 계단형이다.
- [주요] 달 아래 구름이 내부 구조 없는 검은 덩어리다.
- [주요] 상층 구름이 흐린 2D 붓질이다.
- [주요] 원경 첨탑이 대비 0의 바늘이고 창문 점이 한 줄로 늘어서 있다.

#### post (1라운드 비평 5.5점)
- [치명] 갓레이가 경계가 딱딱한 평행 사선 줄무늬다. ADS 조준선 뒤 시야를 어지럽힌다.
- [주요] 블룸에 넓은 반경 성분이 없다.
- [주요] 하이라이트 다이내믹 레인지가 눌려 있다(백열 코어가 없다).
- [주요] 스테인드글라스가 톤매핑 뒤 거의 흰색이 된다.
- [주요] 화면 가장자리 색수차가 과하다.
- [주요] 모션·줌 블러에 계단식 고스트가 생긴다.
- [주요] 회랑 정원 암부가 진흙빛으로 뭉개진다.
- [주요] 대기 원근이 없다.
- [주요] 피격 비네트가 단색 빨간 그라데이션이다.

#### architecture (1라운드 비평 5점)
- [치명] 스테인드글라스가 단일 메달리온 타일의 반복이다. 트레이서리가 0개이고, 장미창은 체커보드다.
- [치명] 회랑 정원(`env_cloister_garth`) 샷이 붕괴했다. 파란 낙서 스프라이트 9개가 떠 있고, 나무 기둥이 화면 중앙을 막고, 프레임의 74%가 L<25다.
- [주요] 깨끗한 카툰 애슐러다(materials r1에서 일부 해결됐을 수 있으니 재확인 필요).
- [주요] 장식 밀도가 부족하다. 마치콜레이션·코벨·화살 구멍·니치가 없고, 원통 탑에 개구부가 0개다.
- [주요] 외부 깊이 레이어가 없다.
- [주요] 체커 대리석이 체스판처럼 읽힌다.
- [주요] 조약돌이 납작한 데칼이다.
- [주요] 제단이 무재질 원통 4단이다.
- [주요] 장미창과 문 위 캐노피가 플레이스홀더처럼 보인다.

#### ai (1라운드 비평 4점)
- [치명] 전투술사 얼굴이 무텍스처 상자 가면에 초록 슬릿 두 개다.
- [치명] 중거리에서 적이 보이지 않는다(대비 1.2:1, 림·프레넬 없음). 그런데 TTK는 1.45 s다.
- [주요] 전투술사 로브가 원뿔 하나다. 주름·층·밑단 해짐이 없고, 발은 상자다.
- [주요] 망령 머리가 불투명 검은 구다. 뼈손이 소매에서 떨어져 떠 있다.
- [주요] 망령에 영체 VFX(프레넬·해체되는 밑단·꼬리)가 없고 T포즈 소매다.
- [주요] 파수병이 매끈한 원기둥·상자 적층이고, 끝단 캡이 통째로 발광한다.
- [주요] 사망 랙돌이 제자리에 무너져 덩어리가 되고, 헤드샷 임펄스 효과가 없다.
- [주요] 파수병이 87조각으로 부서지지만 화면에는 4조각 이하만 보인다.
- [주요] AI 틱 스파이크가 최대 15.5 ms다(6마리 기준).
- [주요] 피해 페이싱이 가혹하다. 경고성 빗맞음 없이 정지한 플레이어가 2.34 s 만에 죽는다.

#### props (1라운드 비평 4.5점)
- [치명] 도서관에 책장 열이 보이지 않는다. 측랑이 비어 있고 바닥 잡동사니가 0개다.
- [주요] 목재가 균일 줄무늬라 코르덴처럼 보이고, 근접에서 반짝인다.
- [주요] 책이 무텍스처 상자다.
- [주요] 화로 장작이 같은 오각기둥 8개다.
- [주요] 화단 흙이 눈이나 콘크리트처럼 보이고, 덤불은 노이즈 구체다.
- [주요] 테이블 세팅·의자 각도·러그가 반복된다.
- [주요] 석상이 이목구비 없는 덩어리다.
- [주요] 분수 물이 직선 흰 줄이고, 물결은 과녁 모양 고리다.

#### vfx (1라운드 비평 5점)
- [치명] VFX가 월드를 밝히지 않는다. 충격파·착탄 섬광이 있어도 주변 석재가 그대로다.
- [치명] 화로 불이 정적인 주황 원뿔 3개다. 깜빡임·불씨·연기·열 왜곡이 없다.
- [주요] 착탄 섬광이 경계가 딱딱한 흰 원판이다.
- [주요] 착탄에 먼지·파편 같은 2차 요소가 없고, 서리 착탄은 와이어프레임 주사위처럼 보인다.
- [주요] 투사체 궤적이 굵기·밝기가 일정한 레이저 선이다.
- [주요] 결계(ward)가 SF 육각 방패다(장르 불일치). 시야도 거의 다 덮는다.
- [주요] 그을음 데칼이 석재보다 밝게 빛난다.
- [주요] 충격파 돔에 비눗방울 무지개 프린지가 생긴다.

#### movement (1라운드 비평 5점)
- [치명] 질주 중 뷰모델이 화면 밖으로 완전히 사라진다.
- [주요] 슬라이드가 거리상 손해다. 끝 속도가 앉아 걷기보다 느리다.
- [주요] 전술 질주 단계가 없다.
- [주요] 맨틀 중 손이 턱을 짚지 않는다.
- [주요] 맨틀 진입 때 수평 관성이 0이 된다. vault와 일관성이 없다.
- [주요] 질주 카메라에 발걸음 전달이 없다.
- [주요] 슬라이드 전용 뷰모델 포즈가 없다.

#### mission (1라운드 비평 5점)
- [치명] 전투 프레임에서 적이 거의 보이지 않는다(미니맵에는 3~6명이 표시된다).
- [치명] 미션 분량·비트 밀도가 부족하다. 6비트뿐이고 셋피스·보스가 없다.
- [주요] 긴장 곡선이 역전돼 있다. 방어 단계가 가장 안전하다.
- [주요] 탈출 타이머가 압박을 만들지 못한다.
- [주요] 탈출 오프닝 경보 셋피스가 연출되지 않는다.
- [주요] 스테이지 타이틀 부제가 배경에 묻힌다.
- [주요] 방어 오브젝트(제단·오러리)가 초점이 되지 못한다.
- [주요] 잠입 메카닉(탐지·은신 처치)이 없다.
- [주요] 디브리프가 빈약하고, 손·지팡이가 비친다.

#### hud (1라운드 비평 6.5점)
- [주요] 월드 목표 마커가 뷰모델 아래에 그려져 지팡이가 거리 숫자를 가린다.
- [주요] 작전 배너 부제에 받침판이 없다. 텍스트 블록 6개가 동시에 뜬다.
- [주요] 상호작용 프롬프트 본문이 받침 없이 맨글자다.
- [주요] 저체력 피드백이 약하다(HP 34/100).
- [주요] 방향성 피격 표시가 광택 3D 칼날 형태다.
- [주요] 미니맵이 CAD 청사진처럼 무겁다.
- [주요] 정보 밀도가 CoD 대비 과다하다.

#### audio (1라운드 비평 3.5점)
- [치명] 무기 3종의 에너지가 서브베이스 사인 하나에 몰려 있다. 120~500 Hz 몸통과 2~5 kHz 크랙이 없다.
- [치명] 전투 음악이 44 s 동안 한 화음이고, 16 s 루프에 고역이 없다.
- [주요] 파수병 포효가 32 Hz 사인과 정적 그르렁이다.
- [주요] 음량 위계가 깨졌다. 폴리·이동·장비 소리가 주무기보다 크다.
- [주요] 망령 울음이 테레민 같은 순음이다.
- [주요] 헤드샷·히트마커가 순수 사인음이다.
- [주요] 금속 착탄이 종소리처럼 들린다.
- [주요] 폭발 고역 파편층이 중간에 하드 게이트된다.
- [주요] 돌 발소리가 돌 착탄의 축소 복사본이다.
- [주요] 재장전 시작음이 느린 사인 스윕이다.

### 소유자 간 요청(열린 것)

- `seed-1` post → lighting: 샤프트·후광 출력을 선형으로 바꾸고 render의 compat.js 심이 필요 없게 한다.
- `seed-2` post → vfx: ctx.render.sceneDepth를 써서 깊이 기반 소프트 파티클로 바꾼다.
- `seed-3` post → hud: 비네트가 이중으로 걸리지 않는지 확인한다(ctx.render.features.damageVignette).
- `seed-4` materials → lighting: 창 빛 패턴(glass map)이 glass_stained를 원 UV로 샘플한다. 스테인드글라스 4×2 아틀라스의 패널 키 로직(src/materials/NOTES.md r1 절)을 반영한다.
- `seed-5` sky → lighting: glass.js 광선과 halos.js의 안개 계산을 sky 규약(선형 σ·d, 1.0 - exp(-fogDensity * vFogDepth) 또는 #include <fog_fragment>)에 맞춘다.
- `seed-6` sky → props: lib/fx.js의 안개 계산을 sky 규약(1.0 - exp(-fogDensity * vFogD))에 맞춘다.
- `seed-7` ai → audio: ENEMY_CAST의 sentinel kind를 구분한다: sentinel_shard는 투척음, sentinel_slam은 내려찍기.
- `seed-8` lighting → materials: glass_stained의 상수 발광을 창 방향(외부 법선·달 방향)에 따라 줄이는 옵션을 만든다.
<!-- AUTO:END -->

## 2. 사용자가 정한 규칙 (2026-12-24)

순서:
1. 손: 왼손도 오른손과 같은 품질로 고친다. 마디 굵기 → 관절 굽힘 → 엄지 틈 → 장갑 재질(1회차 검사의 우선순위).
2. 레인 V(materials, lighting, sky, post)와 레인 S(나머지 8개). 1과 동시에 돌려도 된다.
3. 손이 통과하면 무기 비평 루프(레인 W)
4. 성능 패스: 화면 변화 0(`tools/diff.mjs`로 확인)
5. 한국어 README: 실행법, 조작법, 최종 점수, 솔직한 평가

종료 조건:
- 감탄(wowed) 판정, 9점 이상, 체크리스트 실패 0이면 통과. 손은 R1~R7을 모두 통과해야 한다.
- 항목당 최대 8라운드
- 2라운드 연속으로 점수가 오르지 않으면 그 항목을 끝내고 이유를 기록한다.
- 점수를 맞추려고 비평 기준을 낮추거나 테스트를 끄지 않는다.

저장과 보고:
- 수정 하나가 끝날 때마다 빌드와 플레이테스트를 통과시키고 커밋·푸시한다.
- 라운드가 끝날 때마다 이 파일의 점수와 남은 결함을 갱신한다.
- 항목이 끝나면 이전 점수 → 새 점수와 대표 캡처를 사용자에게 보여준다.
- 사용자 확인을 기다리지 않고 계속 진행한다. 참고 이미지는 절대 커밋하지 않는다.

## 3. 재개 방법

### 3-1. 사전 준비 (컨테이너가 새로 만들어졌을 때)
1. 참고 이미지 6장이 `wand-fps/reference/`에 있어야 한다(git 제외). 없으면 사용자에게 다시 첨부를 요청하고 원래 이름으로 넣는다. 품질 기준으로만 쓰고 텍스처로 쓰지 않는다.
   - `cod_dark_interior_material_detail__1000058035.jpg`
   - `cod_fog_exterior_silhouettes__1000058037.jpg`
   - `cod_night_fire_soldier__1000058036.jpg`
   - `hl_dungeon_creature_combat__1000058038.jpg`
   - `hl_grand_staircase_interior__1000058040.jpg`
   - `hl_night_fog_forest_creature__1000058039.jpg`
2. `cd wand-fps && npm ci`. Playwright는 전역 설치본을 쓰고 `playwright install`은 하지 않는다.
3. `mkdir -p /home/user/wt`(에이전트 작업트리와 잠금 파일 `/home/user/wt/.git.lock`이 쓰는 경로)
4. `shots/`와 `review/`는 git 제외라 사라진다. 비평가는 해당 라운드 캡처가 없으면 스스로 다시 캡처한다(이전 버전과의 비교는 그 라운드에 한해 단독 평가가 된다).

### 3-2. 재개 인자 만들기
```
cd /home/user/yemo_plan/wand-fps && node docs/workflows/sync-state.mjs --args
```
끝나지 않은 항목만 레인별로 나온다. 저장된 비평이 있으면(`savedCritic: true`) 비평을 건너뛰고 수정부터 시작한다.

### 3-3. 실행
```
Workflow({scriptPath: "/home/user/yemo_plan/wand-fps/docs/workflows/grip-fix.js",    args: <출력의 grip>})
Workflow({scriptPath: "/home/user/yemo_plan/wand-fps/docs/workflows/critic-loop.js", args: <출력의 V>})
Workflow({scriptPath: "/home/user/yemo_plan/wand-fps/docs/workflows/critic-loop.js", args: <출력의 S>})
Workflow({scriptPath: "/home/user/yemo_plan/wand-fps/docs/workflows/critic-loop.js", args: <출력의 W>})   // 손 통과 뒤
```
이미 돌고 있는 워크플로가 있으면 같은 레인을 또 시작하지 않는다. 워크플로마다 에이전트는 동시에 최대 2개다.

### 3-4. 상태 동기화 감시 (워크플로와 함께 켜 둔다)
```
node docs/workflows/sync-state.mjs --watch 60 --commit --until-done
```
저널을 읽어 `state/*.json`과 이 파일을 갱신하고 커밋·푸시한다. 항목 하나가 끝나면 `ITEM_DONE` 줄을 출력하고 종료하므로, 보고한 뒤 다시 켠다.

## 4. 작업 규칙 (스크립트에 들어 있음)
- 비평가는 A/B 순서를 모른 채 평가한다. 순서는 항목·라운드의 해시로 정하고, 대응표는 `shots/<항목>/rN/.blind.json`에만 둔다. 비평가는 `docs/`와 `shots/`를 읽지 않는다.
- 참고 이미지는 품질 기준이다. 카메라·구도·시간대·캐릭터는 무시하고, 문장·건축·캐릭터를 재현하지 않는다.
- 레인 V의 수정은 한 번에 하나씩 한다(조명·하늘·재질·후처리는 서로 화면을 바꾸기 때문).
- 이동 항목은 예외로 `src/weapons/locomotion.js`(질주·슬라이드·맨틀 자세)를 가진다. 손 모양과 그립은 무기 소유자의 것이다.
- 다른 소유자만 할 수 있는 일은 `state/requests.json`에 쌓이고, 그 소유자의 다음 수정에서 처리한다.
- 예산(ARCHITECTURE §6): draw call 450 이하, 삼각형 2.5M 이하, 프로그램 90 이하, lateProgramCompiles 0.
- 도구: `playtest.mjs --jobs N`과 `capture.mjs --jobs N`은 작업자마다 브라우저를 따로 띄운다. 결과는 N과 무관하다.

## 5. `docs/workflows/` 파일

| 파일 | 내용 |
|---|---|
| `critic-loop.js` | 비평·수정 루프(레인 V/S/W 공용) |
| `grip-fix.js` | 양손 수정과 독립 검사 루프 |
| `sync-state.mjs` | 저널 → 상태 파일 → 이 문서 동기화, 재개 인자 출력 |
| `state/<항목>.json` | 라운드별 점수·수정 기록과 최신 비평 원문 |
| `state/requests.json` | 소유자 간 요청 |
| `build-results.json` | 1차 구현 13개 항목의 결과 |
