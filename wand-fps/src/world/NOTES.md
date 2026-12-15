# world — 잿빛 첨탑 성채 (world-v1 + architecture-r1)

소유: world. ARCHITECTURE §3.world 구현. 성 전체를 부팅 시 절차 생성한다.
모든 형상은 `src/world/kit/*` 고딕 키트 템플릿을 지역 빌더(`src/world/regions/*`)가
찍어 내고, (머티리얼 × 지역) 버킷별로 하나의 메시로 병합한다. 충돌·내비·존·트리거·
앵커·카메라도 같은 레이아웃 데이터(`layout.js`)에서 파생된다. 결정론: `Math.random`/
`Date.now`/`performance.now` 미사용, 라이트를 만들지 않음(앵커만 제공).

## 파일 구조

| 파일 | 역할 |
| --- | --- |
| `index.js` | `createWorld(ctx)` — W 컨텍스트(mesh/solids/light/prop/navBlock), 지역 빌드, 문, 메시 병합, 메타·내비, 런타임 `update()`(ZONE_ENTER / TRIGGER_ENTER) |
| `layout.js` | 모든 치수 상수 `FL, COURT, GATE, CLOISTER, LIB, SCRIPT` |
| `kit/mesher.js` | `Part`/`Acc`(박스 UV 누적기), `Mesher`(머티리얼별 병합, castShadow/receiveShadow). 머티리얼 키 접미사 `~f`(`fine()`) = 그림자 비투사 세부 버킷 |
| `kit/curves.js` | 첨두 아치·프로파일·스윕 곡선 |
| `kit/gothic.js` | 벽 패널(창·문 구멍), 트레이서리 창(첨두 커스프·횡창·포일 헤드), 장미창, 후드 몰딩, 아치볼트, 다발 기둥·주두, 리브 볼트, 버트레스·플라잉 버트레스, 파라펫·흉벽, 발루스트레이드, 슬레이트 단 박공/편경사 지붕, 원뿔 지붕(도머·납 칼라·피니얼), 십자 총안, 첨탑, 문짝(철 경첩), 계단, 바닥 패턴 등. `cached()` 템플릿 캐시 |
| `kit/ornament.js` | 2차 장식: 캐노피 석상 벽감, 크로켓 박공, 블라인드 아케이드 좌석, 바닥 메달리온·묘석판, 벽 명판, 석관, 학회 등불 문장, 돌출 총안(bretèche) |
| `kit/frame.js` | `Frame(x,y,z,ry)` 로컬 좌표계, `Solids`(box/obox/fbox/tris/mesh 충돌체 + 메타 태그) |
| `kit/facade.js` | 베이 단위 외벽(창·문·버트레스·코스·파라펫·지붕 + 충돌체) |
| `regions/courtyard.js` | 안뜰: 서쪽 동(버트레스 횃불), 동쪽 로지아, 북쪽 동(관문·탈출 터널), 분수·화단, 장미창 관문(크로켓 박공·석상 벽감), 모서리 탑 |
| `regions/gate.js` | 남쪽 성문루(안뜰 면: 돌출 총안·등불 문장·후드·십자 총안·석상 벽감, 원탑 2, 내리닫이 쇠창살), 성문 통로, 바깥 다리 |
| `regions/cloister.js` | 회랑 4면(트레이서리 아케이드, 리브 볼트 보랑·보스, 베이별 등롱, 모서리 다발 기둥, 명판·석관·묘석판), 정원(우물·등주 4·주목·약초 화단), 외벽 3면, 경사 지붕 |
| `regions/library.js` | 대도서관: 신랑 16 m + 측랑, 다발 기둥 아케이드, 회랑층(6.4 m 위, 개구부 측벽 쌍기둥), 3연 클리어스토리, 20 m 리브 볼트, 앱스 5면 랜싯 창 + 블라인드 아케이드 좌석 + 석상 벽감 4, 대리석 4단 원형 제단(메달리온), 판석 바닥 + 마름모 대리석 상감·메달리온·묘석판, 장미창 남쪽 정면(설립자 석상 2), 플라잉 버트레스 14, 플레슈 |
| `regions/scriptorium.js` | 탈출로: 서쪽 문 → 필사실 통로(첨두 배럴 볼트) → 필사실 → 회랑 서쪽 문 |
| `doors.js` | 움직이는 문 3개(`library_main`, `library_west`, `gate_portcullis`) |
| `nav.js` | 내비 그래프 + A* |
| `meta.js` | 존(+잔향)·트리거·스폰·카메라·playerStart·미니맵·엄폐점 |
| `shots.js` / `playtest.js` | 환경 샷 7종 / 월드 플레이테스트 5종 |

## 레이아웃 (월드 좌표, m; −Z = 북쪽 = 진행 방향)

- 바깥 다리 z ≈ +46 → 성문루 z +30~+38 → **안뜰** z +29.5 ~ −10 (x ±22) → 장미창 관문(첨두 대문) z −10 ~ −14
  → **회랑** z −14 ~ −42 (x ±16, 보랑 바닥 0.3, 정원 0) → 대문 `library_main` z −43
  → **대도서관** z −44 ~ −100 (바닥 0.6, 신랑 x ±7.7, 측랑 ~ x ±15.4, 회랑층 바닥 7.0, 볼트 기점 20 / 정점 26, 앱스 중심 z −92, 제단 꼭대기 1.8)
- 계단: 측랑 x ±14.2, z −70.4 → −80 (0.6 → 7.0, 32단, 충돌은 경사 삼각형 메시).
- **탈출로**: 도서관 서쪽 문 `library_west`(x −17.2, z −59) → 필사실 통로(x −21.6 ~ −17.2, z −28 ~ −66) / 필사실(x −30 ~ −21.6, z −44 ~ −62)
  → 회랑 서쪽 문(z −30.4) → 회랑 서쪽·남쪽 보랑 → 북쪽 동 탈출 터널(x −14.5) → 안뜰 → 성문.
- 미니맵 bounds: x −34 ~ 34, z −102 ~ 58.

## 공개 API (`ctx.world`)

- `root` THREE.Group, `stats` {triangles, meshes, colliders, navNodes, lightAnchors, propAnchors}, `solids` (정적 충돌 AABB + 태그, 디버그용)
- `playerStart` {position, yaw, pitch} = (−6, 0, 9) — 기존 `harness_walk` 호환을 위해 안뜰 안. **미션은 `spawns.player_infiltrate`(다리, 0,0,47) 사용 권장.**
- `zones[]` {id, name(한국어), reverb('open'|'arcade'|'hall'|'passage'), min, max} — 우선순위 순(첫 매치):
  `gallery 도서관 회랑층 / library 대도서관 / scriptorium 필사실 통로 / garth 회랑 정원 / cloister 회랑 / gatehouse 성문 / bridge 바깥 다리 / courtyard 달빛 안뜰`
- `getZone(pos)`, `currentZone`(마지막 update 기준)
- `triggers[]` {id, min, max}: `infiltrate_start, courtyard_mid, cloister_enter, library_door, library_inside, defend_area, escape_passage, extraction_gate`
- `spawns` {이름: {position, yaw}} 33개. 플레이어: `player_infiltrate`, `player_defend`, `player_escape`. 도서관 진입부 ≥3:
  `library_main_doors/inside`, `library_gallery_east/west`, `library_stairs_east/west`, `library_west_door/inside`, `library_dais`.
  안뜰 `courtyard_*`, 회랑 `cloister_*`, 탈출 매복 `escape_*`.
- `coverPoints[]` {position(바닥), normal(엄폐물 반대쪽 = 서 있는 쪽 바깥), height 'low'|'high', zone} — 622개, 내비 노드 1.6 m 이내만.
- `lightAnchors[]` {id, type, position, normal?, zone} — type: `torch sconce candles chandelier brazier window lantern`.
  벽걸이는 normal = 벽 바깥(방 안쪽). `window`는 스테인드글라스 발광 위치, normal은 실내 쪽. 166개(창 55, 촛불 34, 벽등 30, 횃불 18, 등롱 13, 샹들리에 12(신랑 7), 화로 4).
- `propAnchors[]` {id, type, position, rotationY, zone, params?, scale?} — type은 props 카탈로그 이름만 사용(검증함).
  rotationY 규약: 0 → 프롭 로컬 +z가 월드 +Z, π → −Z, π/2 → +X, −π/2 → −X. 벽 부착물은 +z가 방 안쪽.
  사용한 params 예: chandelier `{size:'small', tiers, chain, style}`, ivy `{width,height}`, banner_* `{width,length,drape}`,
  statue_scholar `{pose}`, fountain/well `{radius}`, bookshelf_* `{length,height,double}`, reading_desk `{length,width,long}`, lectern `{grand}`, planter `{kind}`.
  큰 프롭(서가·책상·수레·상자·분수·천구의 등)은 월드가 `navBlock`으로 내비·엄폐에 이미 반영했다 — props는 같은 footprint로 충돌체만 추가하면 된다.
- `cameras` {이름: {position, yaw, pitch}}: `test_overview, hud_combat, courtyard_hero, courtyard_gate, cloister_walk, cloister_garth, library_nave, library_gallery, library_dais, bridge_approach`
- `minimap` {bounds{minX,maxX,minZ,maxZ}, walls[[x0,z0,x1,z1]...], zones[{id,name,min{x,z},max{x,z}}]}
- `nav`: `nodes[]` {id, position, zone, neighbors[], doors[]}, `findPath(from, to, {ignoreDoors, raw, smooth, avoidZone})`,
  `nearestNode(pos, maxR)`, `randomNode(rng, zone)`, `clear(a, b, r)` (정적 장애물 2D 통과 검사), `agentRadius` 0.38.
  닫힌 문을 지나는 간선은 `ignoreDoors` 없으면 건너뜀. 노드 1764개(1.5 m 격자 + 링크 + 계단/제단 체인).
- `doors` {library_main, library_west, gate_portcullis}: `setOpen(v, instant=false)`, `toggle()`, `isOpen`, `open01`, `target`,
  `position`, `normal`, `width`, `height`, `navRect`, `collider`. (`update`/`all`은 비열거 헬퍼)
  기본값: library_main 닫힘, library_west 닫힘, gate_portcullis 열림. 문짝은 `materials.variant(name,{space:'object'})`.
- `update(dt)`: 문 애니메이션 + 이벤트.

### 이벤트
- `EV.ZONE_ENTER` {zone, previous} — 시작 존에서도 첫 update에 1회(previous=null).
- `EV.TRIGGER_ENTER` {id, trigger} — 진입 시 1회(이탈 후 재진입 시 다시).
- `'world:door'` {id, open:boolean, position} — 문이 움직이기 시작할 때.

## 충돌 규약
- 정적 충돌은 AABB/OBB/삼각형 메시(`physics.addBox/addOrientedBox/addMesh`). 표면 문자열: `stone wood metal grass dirt`.
- 계단·경사는 `addMesh` 경사 삼각형(46° 미만) + 측면 레일 평면. 단 높이 0.2 m(문턱 0.16, 제단 0.3) — 플레이어 step ≤0.45 m 내.
- 맨틀 후보(플레이테스트 미검증): 회랑 아케이드 난간벽 1.05 m — 위쪽 트레이서리 개구부 폭이 캡슐 통과에 충분한지는 확인하지 않았다.
- 회랑층 바닥은 'wood', 회랑층 난간은 `cover:'low'` 충돌체.

## 샷 (`shots.js`)
`env_courtyard_hero, env_courtyard_gate, env_cloister_walk, env_cloister_garth, env_library_nave, env_library_gallery, env_library_dais`
(items: architecture, materials, lighting, sky, post, props). 스테이징: `ctx.lighting.usesWorldAnchors`가 참이 아니면
기존 풀 포인트 라이트 8개(라이트 수 불변)를 시야 앞 불꽃 앵커(샹들리에 우선, 높이² 비례 강도)에 배치하고 달 그림자 프러스텀을
초점 주변으로 옮긴다. lighting이 앵커를 직접 소비하게 되면 `usesWorldAnchors = true`로 이 스테이징을 끈다.
`env_library_nave`는 대문을 열고 찍는다.

## 플레이테스트 (`playtest.js`)
- `world_nav_routes` — 다리→제단(대문 열림) 경로 존 순서, 제단→성문 탈출(대문 닫힘·서쪽 문 열림)이 필사실·회랑·안뜰·성문 경유, 문 게이팅, 회랑층 경로, 노드 수.
- `world_triggers_reachable` — playerStart 지면·캡슐, 트리거 8개 내비 도달, 모든 스폰 2.5 m 이내 노드.
- `world_walk_to_dais`, `world_walk_escape` — 실제 플레이어 컨트롤러로 경로 추종 보행(정체 6 s 금지), 트리거 통과 확인.
- `world_gallery_stairs` — 동쪽 계단으로 회랑층(7.0) 도달.

## 수치 (1280×720 SwiftShader 캡처)
월드 정적 삼각형 435,945 / 병합 메시 62 / 충돌체 422. 샷별 draw calls 50–111, 삼각형(그림자 패스 포함) 575k–872k,
programs 41, lateProgramCompiles 0. 빌드 시간(node 하네스) ≈ 0.45 s.

## 결정 사항
- 지역별 머티리얼 버킷 병합(프러스텀 컬링 단위 = 지역) — draw call 예산 450 대비 여유.
- 볼트/트레이서리 분할 수를 낮춰(LOD 단일) 60만 → 44만 삼각형.
- 내비는 격자 + 링크 + 체인 방식(결정론적, 0.5 s 내 생성). 노드 캡슐 검사는 바닥 +0.2 m부터(낮은 단 허용).
- `library_dais` 스폰은 천구의(navBlock 반경 1.6) 바로 앞 (0, 1.8, −90.2), 신랑 쪽을 봄.
- 안뜰 로지아 등롱은 카탈로그에 'lantern' 프롭이 없어 `chandelier {size:'small', style:'lantern'}` + light type 'lantern'.

## 다른 시스템에 요청
- lighting: `lightAnchors` 소비(창 55개는 낮은 강도 색광/라이트맵 후보), 도서관(z −44 ~ −100) 그림자 범위, 활성화 시 `usesWorldAnchors = true`.
- sky: 현재 달 방향(−0.35, 0.62, −0.7)은 북서쪽 → 안뜰 북쪽 정면·회랑 전체가 도서관 그림자에 들어가 역광. 서/남서쪽(예: (−0.6, 0.55, 0.3)) 검토 요청. 성벽 밖은 빈 공간이므로 원경(산·숲) 필요.
- props: `propAnchors` type/params/scale/rotationY 규약 준수, 소형 샹들리에(`size:'small'`, `style:'lantern'`) 변형, 풀잎 카드(materials 노트 참고).
- mission: 스폰 이름과 문 제어(`doors.library_main.setOpen(1)` 등), 시작 위치 `spawns.player_infiltrate`.
- ai: `nav.findPath(..., {smooth:true})`, `coverPoints`, `nav.clear()`.

## 알려진 문제
- 조명은 스텁 상태라 안뜰 영웅 샷·회랑 정원 샷이 어둡다(달 역광). 실내 샷은 스테이징 라이트로 읽힌다.
- 성벽 밖 지형 없음(외곽 잔디 박스만). 공중 시점에서 성채가 빈 공간에 떠 보인다.
- 프롭은 앵커만 제공(배치·충돌은 props 몫). 제단 위 천구의 없음.
- LOD 없음. 내비 격자 1.5 m — 0.76 m 미만 틈은 통과 불가로 처리된다.

## architecture-r1 (비평 1회차 개선, 5/10 → 목표 상향)

### 무엇을 바꿨나
- **세부 버킷(`~f`)**: 머티리얼 키 끝에 `~f`를 붙이면(`fine('stone_trim')`) 같은 머티리얼의 `region~f` 버킷으로 병합되고
  `castShadow = false`. 아치볼트·후드·발루스트레이드·주두 잎·보스 잎·바닥 상감·벽감·명판·문장 등 작은 장식과,
  슬레이트 지붕 아래에 있는 볼트 웹·리브·보스(도서관 신랑/측랑/앱스, 회랑 보랑, 안뜰 로지아)를 여기로 옮겼다.
  그림자 패스 삼각형이 줄어 장식을 늘리고도 샷별 삼각형이 r1 대비 감소(신랑 2.46M → 2.25M, 회랑층 2.49M → 2.31M).
- **트레이서리 창**: 각 라이트 머리를 3엽 커스프 첨두로, 높은 창은 횡창(transom) 자동 분할 + 하단 단마다 작은 커스프 머리,
  헤드는 2연 = 사엽, 3연 이상 = 육엽 + 양옆 삼엽, 1연 = 삼엽. 멀리언·횡창·문설주 양면에 가는 필렛. 클리어스토리는 3연.
  유리 UV 규약은 유지(라이트마다 u 0..1, v = y / max(0.6, 라이트 폭)).
- **장미창 유리 UV**: 원판 전체를 UV 셀 하나(v 1..2 = 메달리온 행)로 바꿈 → 패널 격자가 반복돼 체커처럼 보이던 문제 제거.
- **안뜰 영웅 샷**: 관문 시계판(stone_marble_checker 원판 = 비평의 "체커 장미창")을 R 1.85 8엽 장미창으로 교체.
  대문 위 박공에 크로켓 코핑·삼엽 원판·피니얼·샤프트 위 피너클, 관문 모서리 버트레스 전면에 캐노피 벽감 + 학자 석상 2.
  서쪽 동 버트레스 전면 5곳에 횃불(light 'torch' + 'sconce_torch').
- **성문루 안뜰 면**: 돌출 총안(bretèche) + 학회 등불 문장, 창 후드 몰딩 2, 십자 총안 2, 대문 양옆 캐노피 벽감 + 석상 2.
  원탑(성문 원탑 2·모서리 탑 2): 3단 엇갈림 십자 총안 18개, 원뿔 지붕은 벨캐스트 처마 + 슬레이트 단 + 납 칼라 + 도머 3 + 철 피니얼.
- **지붕**: 박공/편경사 지붕을 0.42 m 슬레이트 단(단마다 립), 용마루 크레스팅(피니얼·기둥·상단 레일), 첨탑에도 슬레이트 단.
- **도서관 바닥**: 체커 전면 → 판석 바닥 + 피어 선 트림 띠, 베이마다 트림 테두리·검은 대리석 띠·황동 선 안에
  마름모 대리석 상감(트림 테)과 검은 원판(황동 링). 문 베이 나침 메달리온, 제단 주변 반원 링·룬 대시, 측면 묘석판 6.
- **앱스·제단**: 참나무 징두리 → 3연 블라인드 아케이드 석조 좌석(충돌체 포함), 랜싯 사이 샤프트 위 캐노피 벽감 + 석상 4,
  그 아래 횃불 4. 제단은 대리석(stone_column) 챌판 + 황동 필렛 + 트림 불노즈 + 판석 디딤 + 황동 링·룬, 꼭대기 금박 별 메달리온.
  바닥에 있던 석상 2개(와 navBlock)는 벽감으로 옮겨 제거.
- **회랑**: 리브 0.26×0.34, 보스 0.42(모서리·축 베이는 금박), 베이마다 걸린 등롱 18(light 'lantern' + 소형 샹들리에 lantern 스타일),
  모서리 피어에 주두 달린 부착 기둥 4 + 임포스트 띠(충돌체 확장), 외벽 명판 5, 동쪽 보랑 벽 아치 아래 석관(충돌 + navBlock),
  보랑 묘석판 4, 정원 우물 광장 등주 4. 도서관 남쪽 박공 장미창 양옆에 설립자 석상 벽감 2.
- **회랑층**: 회랑층 개구부 측벽마다 잎 주두 쌍기둥(64개).
- **카메라**: `cloister_garth`를 정원 남동쪽(7.6, 1.65, −19.9, yaw 0.62)으로 옮김 → 주목은 왼쪽 가장자리 프레임,
  북·서쪽 아케이드 두 면 + 도서관 박공·장미창이 보임. `library_gallery`는 z −53.4 → −52.7(근경 측벽 비중 축소).

### 수치 (architecture-r1 최종 캡처, 1280×720 SwiftShader)
월드 정적 삼각형 587,131(r0 435,945) / 병합 메시 78 / 충돌체 428 / 라이트 앵커 197 / 프롭 앵커 376.

| 샷 | draw calls | 삼각형(그림자 포함) |
| --- | --- | --- |
| env_courtyard_hero | 292 | 1.96M |
| env_courtyard_gate | 240 | 1.72M |
| env_cloister_walk | 304 | 1.95M |
| env_cloister_garth | 314 | 1.97M |
| env_library_nave | 287 | 2.25M |
| env_library_gallery | 283 | 2.31M |
| env_library_dais | 238 | 2.04M |

programs 50, lateProgramCompiles 0 (예산 ≤ 450 calls, ≤ 2.5M, ≤ 90 programs 안).

### 결정
- 시계판 대신 장미창: 비평이 지목한 "체커 장미창"이 실제로는 시계판 대리석 체커였다. 관문 정면은 장미창이 고딕 어휘에 더 맞고,
  유리 앵커 없이도 유리 머티리얼 자체 발광으로 읽힌다.
- 석상은 바닥에서 벽감으로: 제단 앞 동선이 넓어지고, 앱스 벽 하단이 장식 밀도를 갖는다.
- 그림자: 볼트는 위 지붕이 달 그림자를 이미 드리우므로 비투사로 둬도 결과가 같다. 조명 점유 베이크는 castShadow와 무관하게
  모든 월드 메시를 쓰므로 간접광 차폐도 유지된다.
- 등롱·횃불 앵커 추가는 실제 라이트 수를 바꾸지 않는다(lgrid 베이크 + 헤일로). 영웅 라이트 매칭 타입(chandelier·candles·
  brazier·torch near 통로)과 겹치지 않게 회랑은 'lantern', 앱스는 'sconce', 안뜰 서쪽은 'torch'(통로 영웅 앵커 near 점에서 39 m 이상).

### 다른 시스템에 요청 (r1)
- materials: 마름돌 블록별 색·그라임·모서리 마모·이끼, 자갈 높이(POM), 체커 대비 완화, 유리 반복(아틀라스)·납 띠·밝기 —
  materials-r1에서 진행 중. world는 형상(상감 패턴, 트레이서리, 유리 UV 셀 규약)만 맡는다.
- vfx: 회랑 정원 위습 34개 + 티끌 150개가 `env_cloister_garth` 중앙을 파란 낙서처럼 덮는다(`src/vfx/ambient.js buildGarth`).
  개수·밝기 축소 또는 정원 가장자리/우물 위로 한정 요청.
- sky: 안뜰·성문 외부 샷의 대기 원근(거리 안개 층, 지면 안개) 강화 요청 — 안개는 sky `ZONE_FOG` 소관.
- lighting: 안뜰 서쪽 동 정면이 달 역광으로 거의 검다. 달 방향/림 또는 정면 보조광 검토 요청.

### 알려진 문제 (r1)
- 스테인드글라스 반복·밝기·납 띠는 materials-r1 병합 전까지 그대로(현재 main 유리는 UV 셀마다 같은 메달리온). world 쪽 트레이서리·횡창·커스프 머리는 반영됨.
- `env_cloister_garth` 중앙의 파란 위습(vfx)이 여전히 화면을 가린다 — world 소관 밖.
- 안뜰 서쪽 동 상부·성문루 상부 벽면은 달 역광으로 어둡고 넓은 평면이 남아 있다(횃불은 하부만 밝힘). 커튼월 면도 버트레스 외 장식 없음.
- 마름돌 블록 질감(블록별 변화·그라임·이끼)과 자갈 입체감은 materials 소관이라 형상 변경 없음.
