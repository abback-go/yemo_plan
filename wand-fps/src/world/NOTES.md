# world — 잿빛 첨탑 성채 (world-v1)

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
| `kit/mesher.js` | `Part`/`Acc`(박스 UV 누적기), `Mesher`(머티리얼별 병합, castShadow/receiveShadow) |
| `kit/curves.js` | 첨두 아치·프로파일·스윕 곡선 |
| `kit/gothic.js` | 벽 패널(창·문 구멍), 트레이서리 창, 장미창, 후드 몰딩, 아치볼트, 다발 기둥·주두, 리브 볼트, 버트레스·플라잉 버트레스, 파라펫·흉벽, 발루스트레이드, 박공 지붕, 첨탑, 문짝(철 경첩), 계단, 바닥 패턴 등. `cached()` 템플릿 캐시 |
| `kit/frame.js` | `Frame(x,y,z,ry)` 로컬 좌표계, `Solids`(box/obox/fbox/tris/mesh 충돌체 + 메타 태그) |
| `kit/facade.js` | 베이 단위 외벽(창·문·버트레스·코스·파라펫·지붕 + 충돌체) |
| `regions/courtyard.js` | 안뜰: 서쪽 동, 동쪽 로지아, 북쪽 동(관문·탈출 터널), 분수·화단, 시계탑 관문, 모서리 탑 |
| `regions/gate.js` | 남쪽 성문루(원탑 2, 내리닫이 쇠창살), 성문 통로, 바깥 다리 |
| `regions/cloister.js` | 회랑 4면(트레이서리 아케이드, 리브 볼트 보랑), 정원(우물·주목·약초 화단), 외벽 3면, 경사 지붕 |
| `regions/library.js` | 대도서관: 신랑 16 m + 측랑, 다발 기둥 아케이드, 회랑층(6.4 m 위), 클리어스토리, 20 m 리브 볼트, 앱스 5면 랜싯 창, 4단 원형 제단, 장미창 남쪽 정면, 플라잉 버트레스 14, 플레슈 |
| `regions/scriptorium.js` | 탈출로: 서쪽 문 → 필사실 통로(첨두 배럴 볼트) → 필사실 → 회랑 서쪽 문 |
| `doors.js` | 움직이는 문 3개(`library_main`, `library_west`, `gate_portcullis`) |
| `nav.js` | 내비 그래프 + A* |
| `meta.js` | 존(+잔향)·트리거·스폰·카메라·playerStart·미니맵·엄폐점 |
| `shots.js` / `playtest.js` | 환경 샷 7종 / 월드 플레이테스트 5종 |

## 레이아웃 (월드 좌표, m; −Z = 북쪽 = 진행 방향)

- 바깥 다리 z ≈ +46 → 성문루 z +30~+38 → **안뜰** z +29.5 ~ −10 (x ±22) → 시계탑 관문(첨두 대문) z −10 ~ −14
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
